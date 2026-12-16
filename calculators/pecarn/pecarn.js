/* ================================================================
   TinyHumanMD | PECARN Head Injury Rule (Kuppermann 2009)
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return document.querySelectorAll(s); };

  /* ── Stale-result guard (patient safety) ──────────────────────
     A shown result must never sit next to inputs that have changed
     since it was computed. Any edit inside the form dims the result
     card and reveals the "Inputs changed, recalculate" notice; the
     next successful calculate() clears it. */
  function setStale(isStale) {
    var card = document.getElementById('resultsCard');
    if (!card) return;
    if (isStale && card.style.display === 'none') return;
    var notice = document.getElementById('staleNotice');
    if (isStale) card.className += card.className.indexOf('is-stale') === -1 ? ' is-stale' : '';
    else card.className = card.className.replace(/\s*is-stale/g, '');
    if (notice) notice.hidden = !isStale;
  }

  function watchInputsForStale() {
    var scope = document.getElementById('main-content') || document.body;
    ['input', 'change'].forEach(function (type) {
      scope.addEventListener(type, function (e) {
        var t = e.target;
        if (!t || !t.tagName) return;
        if (['INPUT', 'SELECT', 'TEXTAREA'].indexOf(t.tagName) === -1) return;
        if (t.closest && t.closest('#resultsCard')) return;
        setStale(true);
      }, true);
    });
  }

  /* ── Predictor metadata ──────────────────────────────────────── */
  var PREDICTORS = {
    lt2: {
      step1: [
        { id: 'lt2_gcs',         label: 'GCS ≤14 or altered mental status (agitation, somnolence, repetitive questioning, slow response)' },
        { id: 'lt2_skull_fx',    label: 'Palpable skull fracture' }
      ],
      step2: [
        { id: 'lt2_scalp_hematoma', label: 'Occipital, parietal, or temporal scalp hematoma' },
        { id: 'lt2_loc',            label: 'Loss of consciousness ≥5 seconds' },
        { id: 'lt2_severe_mech',    label: 'Severe mechanism (MVC ejection/death/rollover; unhelmeted pedestrian/biker struck by vehicle; fall >3 ft / 0.9 m; high-impact head strike)' },
        { id: 'lt2_not_normal',     label: 'Not acting normally per parent' }
      ]
    },
    gte2: {
      step1: [
        { id: 'gte2_gcs',        label: 'GCS ≤14 or altered mental status' },
        { id: 'gte2_basilar_fx', label: 'Signs of basilar skull fracture (hemotympanum, raccoon eyes, Battle’s sign, CSF otorrhea/rhinorrhea)' }
      ],
      step2: [
        { id: 'gte2_loc',        label: 'History of loss of consciousness' },
        { id: 'gte2_vomiting',   label: 'History of vomiting' },
        { id: 'gte2_severe_mech',label: 'Severe mechanism (MVC ejection/death/rollover; unhelmeted pedestrian/biker struck by vehicle; fall >5 ft / 1.5 m; high-impact head strike)' },
        { id: 'gte2_severe_ha',  label: 'Severe headache' }
      ]
    }
  };

  /* ── Observation guidance for Tier 2 ────────────────────────── */
  var OBSERVATION_FACTORS = [
    'Parental preference after informed discussion of risks and benefits',
    'Prior CT imaging already performed (additional radiation exposure)',
    'Multiple intermediate-risk predictors present (favor CT)',
    'Worsening symptoms during observation period (reassess, consider CT)',
    'Observation period: serial neurological assessments over 4–6 hours'
  ];

  /* ── Stratum switch ──────────────────────────────────────────── */
  function getStratum() {
    var el = $('input[name="ageStratum"]:checked');
    return el ? el.value : 'lt2';
  }

  function switchStratum(stratum) {
    $('#formLt2').style.display = stratum === 'lt2' ? '' : 'none';
    $('#formGte2').style.display = stratum === 'gte2' ? '' : 'none';
    /* Clear the stratum we are leaving. Leaving its boxes checked meant
       the hidden answers and the cleared result card disagreed, and
       switching back showed answers that no result was based on. */
    var leaving = stratum === 'lt2' ? '#formGte2' : '#formLt2';
    $$(leaving + ' input[type="checkbox"]').forEach(function (cb) { cb.checked = false; });
    $('#allAbsent').checked = false;
    clearResults();
  }

  /* ── Collect checked predictors ─────────────────────────────── */
  function getChecked(stratum, step) {
    var name = stratum + '_step' + step;
    var checked = [];
    $$('input[name="' + name + '"]:checked').forEach(function (cb) {
      var data = PREDICTORS[stratum]['step' + step];
      var match = data.find(function (p) { return p.id === cb.closest('label').querySelector('input').id; });
      if (match) checked.push(match.label);
    });
    return checked;
  }

  /* ── Core decision logic ─────────────────────────────────────── */
  function calculate() {
    var stratum = getStratum();
    var step1Checked = getChecked(stratum, 1);
    var step2Checked = getChecked(stratum, 2);

    /* "All predictors absent" is a clinical finding, not a default. */
    var formErrors = $('#formErrors');
    if (step1Checked.length === 0 && step2Checked.length === 0 && !$('#allAbsent').checked) {
      formErrors.style.display = '';
      formErrors.innerHTML = '<p>No predictors are selected. Check the predictors that are present, ' +
        'or tick &ldquo;I assessed every predictor above and all are absent&rdquo; to return the Tier 3 result.</p>';
      clearResults();
      formErrors.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    formErrors.style.display = 'none';
    formErrors.innerHTML = '';

    var tier, emphasis, bannerText, ciTBI;

    if (step1Checked.length > 0) {
      tier = 1;
      emphasis = 'risk-high';
      bannerText = 'CT RECOMMENDED. High-risk predictor present';
      ciTBI = stratum === 'lt2' ? '~4.4%' : '~4.3%';
    } else if (step2Checked.length > 0) {
      tier = 2;
      emphasis = 'warn';
      bannerText = 'OBSERVATION vs CT. Clinical judgment recommended';
      ciTBI = '~0.9%';
    } else {
      tier = 3;
      emphasis = 'ok';
      bannerText = 'NO CT RECOMMENDED. Very low risk';
      ciTBI = stratum === 'lt2' ? '<0.02%' : '<0.05%';
    }

    if (window.TinyTrack) window.TinyTrack.calcUsed('pecarn', { stratum: stratum, tier: tier });

    displayResults(tier, emphasis, bannerText, ciTBI, step1Checked, step2Checked, stratum);
  }

  /* ── Render results ──────────────────────────────────────────── */
  function displayResults(tier, emphasis, bannerText, ciTBI, step1Checked, step2Checked, stratum) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + emphasis;
    banner.textContent = bannerText;

    var allPositive = step1Checked.concat(step2Checked);
    var html = '';

    /* Tier + ciTBI risk row */
    html += '<div class="result-grid">';
    html += '<div class="result-item">';
    html += '<div class="result-value result-tier tier-' + emphasis + '">Tier ' + tier + '</div>';
    html += '<div class="result-label">PECARN Risk Tier</div>';
    html += '</div>';
    html += '<div class="result-item">';
    html += '<div class="result-value">' + ciTBI + '</div>';
    html += '<div class="result-label">Estimated ciTBI Risk</div>';
    html += '</div>';
    html += '</div>';

    /* Positive predictors */
    if (allPositive.length > 0) {
      html += '<div class="result-section">';
      html += '<h4 class="result-section-title">Positive Predictors</h4>';
      html += '<ul class="result-predictor-list">';
      if (step1Checked.length > 0) {
        step1Checked.forEach(function (p) {
          html += '<li class="predictor-positive step1-positive"><span class="predictor-step-badge">Step 1</span> ' + escHtml(p) + '</li>';
        });
      }
      if (step2Checked.length > 0) {
        step2Checked.forEach(function (p) {
          html += '<li class="predictor-positive step2-positive"><span class="predictor-step-badge step2-badge">Step 2</span> ' + escHtml(p) + '</li>';
        });
      }
      html += '</ul>';
      html += '</div>';
    } else {
      html += '<div class="result-section">';
      html += '<p class="no-predictors-note">No positive predictors identified. ciTBI risk is extremely low.</p>';
      html += '</div>';
    }

    /* Tier 2 observation guidance */
    if (tier === 2) {
      html += '<div class="result-section observation-guidance">';
      html += '<h4 class="result-section-title">Observation vs CT. Factors to Consider</h4>';
      html += '<ul class="observation-list">';
      OBSERVATION_FACTORS.forEach(function (f) {
        html += '<li>' + escHtml(f) + '</li>';
      });
      html += '</ul>';
      html += '</div>';
    }

    /* Reference */
    html += '<p class="result-reference">Kuppermann N et al. <em>Lancet</em> 2009;374(9696):1160–1170. Age stratum: ' + (stratum === 'lt2' ? '&lt;2 years' : '2–18 years') + '.</p>';

    $('#resultsBody').innerHTML = html;

    /* PDF */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var inputs = [
          { label: 'Age stratum', value: stratum === 'lt2' ? 'Under 2 years' : '2–18 years' },
          { label: 'Step 1 predictors positive', value: step1Checked.length > 0 ? step1Checked.join('; ') : 'None' },
          { label: 'Step 2 predictors positive', value: step2Checked.length > 0 ? step2Checked.join('; ') : 'None' }
        ];
        var outputs = [
          { label: 'PECARN Risk Tier', value: 'Tier ' + tier, emphasis: emphasis },
          { label: 'Estimated ciTBI Risk', value: ciTBI },
          { label: 'Recommendation', value: bannerText, emphasis: emphasis }
        ];
        if (tier === 2) {
          outputs.push({ label: 'Clinical guidance', value: 'Consider parental preference, prior imaging, number of positive predictors, and symptom trajectory when choosing between observation and CT.' });
        }
        return {
          calculator: 'PECARN Head Injury Rule',
          guideline: 'Kuppermann N et al. Lancet 2009;374(9696):1160–1170',
          inputs: inputs,
          outputs: outputs,
          summary: bannerText + ' (ciTBI risk ' + ciTBI + ')',
          references: [
            'Kuppermann N, Holmes JF, Dayan PS, et al. Identification of children at very low risk of clinically-important brain injuries after head trauma: a prospective cohort study. Lancet. 2009;374(9696):1160-1170.'
          ]
        };
      });
    }
  }

  /* ── Helpers ─────────────────────────────────────────────────── */
  function escHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clearResults() {
    $('#resultsCard').style.display = 'none';
    setStale(false);
    $('#resultsBody').innerHTML = '';
    $('#riskBanner').className = 'risk-banner';
    $('#riskBanner').textContent = '';
  }

  function clearAll() {
    $$('input[type="checkbox"]').forEach(function (cb) { cb.checked = false; });
    $('#formErrors').style.display = 'none';
    $('#formErrors').innerHTML = '';
    clearResults();
  }

  /* ── Init ────────────────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    /* Age stratum toggle */
    $$('input[name="ageStratum"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        switchStratum(radio.value);
      });
    });

    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', clearAll);

  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
