/* ================================================================
   TinyHumanMD | APGAR Score Calculator
   ================================================================
   Reference: Apgar V. A proposal for a new method of evaluation
   of the newborn infant. Curr Res Anesth Analg 1953;32(4):260-267.
   Public domain clinical scoring system.

   Components (each 0–2):
     Appearance (skin color)
     Pulse (heart rate)
     Grimace (reflex irritability)
     Activity (muscle tone)
     Respiration (breathing effort)
   Total: 0–10
   Bands: 7–10 normal, 4–6 moderately depressed, 0–3 severely depressed
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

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

  var currentTimepoint = 1; // 1 or 5 minutes

  var COMPONENTS = ['appearance', 'pulse', 'grimace', 'activity', 'respiration'];
  var COMPONENT_LABELS = {
    appearance: 'Appearance (skin color)',
    pulse: 'Pulse (heart rate)',
    grimace: 'Grimace (reflex irritability)',
    activity: 'Activity (muscle tone)',
    respiration: 'Respiration (breathing effort)'
  };
  var SCORE_DESCRIPTORS = {
    appearance: ['Blue/pale all over', 'Blue extremities, pink body', 'Pink all over'],
    pulse: ['Absent', '<100 bpm', '≥100 bpm'],
    grimace: ['No response to stimulation', 'Grimace / feeble cry', 'Vigorous cry / cough / sneeze'],
    activity: ['Limp / no tone', 'Some flexion of extremities', 'Active motion / well flexed'],
    respiration: ['Absent', 'Slow / irregular / weak cry', 'Strong cry / regular']
  };

  /* ── Scoring logic ───────────────────────────────────────────── */
  function apgarTotal(scores) {
    return scores.appearance + scores.pulse + scores.grimace + scores.activity + scores.respiration;
  }

  function apgarBand(total) {
    if (total >= 7) return { level: 'ok', label: 'Normal', message: 'Normal. Score ' + total + '/10 (7–10): Good neonatal transition' };
    if (total >= 4) return { level: 'warn', label: 'Moderately Depressed', message: 'Moderately Depressed. Score ' + total + '/10 (4–6): Stimulation / supplemental oxygen may be needed' };
    return { level: 'risk-high', label: 'Severely Depressed', message: 'Severely Depressed. Score ' + total + '/10 (0–3): Immediate resuscitation required' };
  }

  /* ── Timepoint toggle ────────────────────────────────────────── */
  function setTimepoint(tp) {
    currentTimepoint = tp;
    var btn1 = $('#btn1min');
    var btn5 = $('#btn5min');
    var helper = $('#tpHelper');
    if (tp === 1) {
      btn1.classList.add('tp-btn-active');
      btn1.setAttribute('aria-pressed', 'true');
      btn5.classList.remove('tp-btn-active');
      btn5.setAttribute('aria-pressed', 'false');
      helper.innerHTML = 'Scoring at <strong>1 minute</strong>. Assesses transition from intrauterine to extrauterine life.';
    } else {
      btn5.classList.add('tp-btn-active');
      btn5.setAttribute('aria-pressed', 'true');
      btn1.classList.remove('tp-btn-active');
      btn1.setAttribute('aria-pressed', 'false');
      helper.innerHTML = 'Scoring at <strong>5 minutes</strong>. Assesses effectiveness of resuscitation and extrauterine adaptation.';
    }
    // Hide results on timepoint switch
    $('#resultsCard').style.display = 'none';
    setStale(false);
  }

  /* ── Validate ────────────────────────────────────────────────── */
  function validate() {
    var errors = [];
    COMPONENTS.forEach(function (comp) {
      var checked = document.querySelector('input[name="' + comp + '"]:checked');
      if (!checked) {
        errors.push(COMPONENT_LABELS[comp] + ' is required.');
      }
    });
    return errors;
  }

  /* ── Display results ─────────────────────────────────────────── */
  function displayResults(scores, total, band) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    $('#resultTimepoint').textContent = currentTimepoint + '-Minute APGAR';

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + band.level;
    banner.textContent = band.message;

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item result-item-large">' +
        '<div class="result-value">' + total + '<span class="result-denom">/10</span></div>' +
        '<div class="result-label">Total APGAR Score</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + currentTimepoint + ' min</div>' +
        '<div class="result-label">Timepoint</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + band.label + '</div>' +
        '<div class="result-label">Interpretation</div>' +
      '</div>';

    // Component breakdown
    var breakdown = $('#componentBreakdown');
    var rows = COMPONENTS.map(function (comp) {
      var s = scores[comp];
      var desc = SCORE_DESCRIPTORS[comp][s];
      return '<tr><td>' + COMPONENT_LABELS[comp] + '</td><td class="score-cell">' + s + '/2</td><td class="desc-cell">' + desc + '</td></tr>';
    });
    breakdown.innerHTML =
      '<h4>Component Breakdown</h4>' +
      '<table class="breakdown-table">' +
        '<thead><tr><th>Component</th><th>Score</th><th>Observation</th></tr></thead>' +
        '<tbody>' + rows.join('') + '</tbody>' +
      '</table>';

    // PDF
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'APGAR Score Calculator',
          guideline: 'Apgar V. 1953; AAP/ACOG 2006',
          inputs: COMPONENTS.map(function (comp) {
            return { label: COMPONENT_LABELS[comp], value: scores[comp] + '/2. ' + SCORE_DESCRIPTORS[comp][scores[comp]] };
          }),
          outputs: [
            { label: 'Total APGAR score', value: total + '/10', emphasis: band.level },
            { label: 'Timepoint', value: currentTimepoint + ' minutes' },
            { label: 'Interpretation', value: band.label, emphasis: band.level }
          ],
          summary: band.message,
          references: [
            'Apgar V. A proposal for a new method of evaluation of the newborn infant. Curr Res Anesth Analg 1953;32(4):260-267.',
            'AAP/ACOG Committee. The Apgar Score. Pediatrics 2006;117(4):1444-1447.'
          ]
        };
      });
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── Calculate handler ───────────────────────────────────────── */
  function calculate() {
    var errors = validate();
    var formErrors = $('#formErrors');

    if (errors.length > 0) {
      formErrors.style.display = '';
      formErrors.innerHTML = errors.map(function (e) { return '<p>' + e + '</p>'; }).join('');
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      formErrors.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    formErrors.style.display = 'none';

    var scores = {};
    COMPONENTS.forEach(function (comp) {
      scores[comp] = parseInt(document.querySelector('input[name="' + comp + '"]:checked').value, 10);
    });

    var total = apgarTotal(scores);
    var band = apgarBand(total);

    if (window.TinyTrack) window.TinyTrack.calcUsed('apgar', { total: total, tp: currentTimepoint });

    displayResults(scores, total, band);
  }

  /* ── Clear handler ───────────────────────────────────────────── */
  function clearForm() {
    COMPONENTS.forEach(function (comp) {
      document.querySelectorAll('input[name="' + comp + '"]').forEach(function (r) {
        r.checked = false;
      });
    });
    $('#resultsCard').style.display = 'none';
    setStale(false);
    $('#formErrors').style.display = 'none';
  }

  /* ── Init ────────────────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', clearForm);

    $('#btn1min').addEventListener('click', function () { setTimepoint(1); });
    $('#btn5min').addEventListener('click', function () { setTimepoint(5); });

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
