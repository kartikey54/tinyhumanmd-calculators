/* ================================================================
   TinyHumanMD | RDAI. Respiratory Distress Assessment Instrument
   ================================================================
   Reference: Lowell DI, Lister G, Von Koss H, McCarthy P.
   Wheezing in infants: the response to epinephrine.
   Pediatrics 1987;79(6):939-945. PMID 3588129.

   Canonical Lowell 1987 scoring (total 0–17):

     Wheezing (max 8). Graded 0–4 in two regions:
       Upper lung fields: 0–4
       Lower lung fields: 0–4
         0 = None
         1 = End-expiratory only
         2 = Entire expiration
         3 = Inspiration and expiration
         4 = Audible without stethoscope / silent chest

     Retractions (max 9). Graded 0–3 at four anatomic sites,
     summed and capped at 9:
       Supraclavicular: 0–3
       Intercostal:     0–3
       Substernal:      0–3
       Subcostal:       0–3
         0 = None, 1 = Mild, 2 = Moderate, 3 = Severe

     Total = wheezingSubtotal + min(retractionSiteSum, 9), 0–17.

   Severity bands (commonly cited 0–17 RDAI):
     0–3   Mild
     4–8   Moderate
     9–12  Severe
     ≥13   Impending respiratory failure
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

  var WHEEZING = ['wheezingUpper', 'wheezingLower'];
  var RETRACTIONS = ['supraclavicular', 'intercostal', 'substernal', 'subcostal'];
  var COMPONENTS = WHEEZING.concat(RETRACTIONS);

  var COMPONENT_LABELS = {
    wheezingUpper:    'Wheezing. Upper lung fields',
    wheezingLower:    'Wheezing. Lower lung fields',
    supraclavicular:  'Supraclavicular Retractions',
    intercostal:      'Intercostal Retractions',
    substernal:       'Substernal Retractions',
    subcostal:        'Subcostal Retractions'
  };

  var WHEEZE_DESC = {
    0: 'None',
    1: 'End-expiratory only',
    2: 'Entire expiration',
    3: 'Inspiration and expiration',
    4: 'Audible without stethoscope / silent chest'
  };

  var RETRACTION_DESC = {
    0: 'None',
    1: 'Mild',
    2: 'Moderate',
    3: 'Severe'
  };

  var SCORE_DESCRIPTORS = {
    wheezingUpper:    WHEEZE_DESC,
    wheezingLower:    WHEEZE_DESC,
    supraclavicular:  RETRACTION_DESC,
    intercostal:      RETRACTION_DESC,
    substernal:       RETRACTION_DESC,
    subcostal:        RETRACTION_DESC
  };

  /* ── Severity band ────────────────────────────────────────── */
  function rdaiBand(total) {
    if (total <= 3) {
      return {
        level: 'ok',
        label: 'Mild',
        message: 'RDAI ' + total + '/17. Mild respiratory distress. Supportive care, monitor, consider discharge with return precautions.'
      };
    }
    if (total <= 8) {
      return {
        level: 'warn',
        label: 'Moderate',
        message: 'RDAI ' + total + '/17. Moderate respiratory distress. Further treatment and observation warranted. Assess O₂ saturation, respiratory rate, and feeding.'
      };
    }
    if (total <= 12) {
      return {
        level: 'risk-high',
        label: 'Severe',
        message: 'RDAI ' + total + '/17. Severe respiratory distress. Escalate care, supplemental O₂, consider inpatient admission and PICU consultation.'
      };
    }
    return {
      level: 'risk-high',
      label: 'Impending respiratory failure',
      message: 'RDAI ' + total + '/17. Impending respiratory failure. Immediate stabilization, escalate to high-acuity care / PICU. Prepare for respiratory support.'
    };
  }

  /* ── Validate ─────────────────────────────────────────────── */
  function validate() {
    var errors = [];
    COMPONENTS.forEach(function (name) {
      var checked = document.querySelector('input[name="' + name + '"]:checked');
      if (!checked) {
        errors.push(COMPONENT_LABELS[name] + ' is required.');
      }
    });
    return errors;
  }

  /* ── Display results ─────────────────────────────────────── */
  function displayResults(scores, subtotals, total, band) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + band.level;
    banner.textContent = band.message;

    var wheezTotal = subtotals.wheezing;
    var retractTotal = subtotals.retractions;
    var retractRaw = subtotals.retractionsRaw;
    var retractCapped = retractRaw !== retractTotal;

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item result-item-large">' +
        '<div class="result-value">' + total + '<span class="result-denom">/17</span></div>' +
        '<div class="result-label">Total RDAI Score</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + wheezTotal + '<span class="result-denom">/8</span></div>' +
        '<div class="result-label">Wheezing Subtotal</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + retractTotal + '<span class="result-denom">/9</span></div>' +
        '<div class="result-label">Retraction Subtotal' + (retractCapped ? ' (capped)' : '') + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + band.label + '</div>' +
        '<div class="result-label">Severity</div>' +
      '</div>';

    // Component breakdown
    var rows = COMPONENTS.map(function (k) {
      var s = scores[k];
      var desc = SCORE_DESCRIPTORS[k][s];
      return '<tr><td>' + COMPONENT_LABELS[k] + '</td><td class="score-cell">' + s + '</td><td class="desc-cell">' + desc + '</td></tr>';
    });

    var capNote = retractCapped
      ? '<tr><td>Retractions raw sum</td><td class="score-cell">' + retractRaw + '</td><td class="desc-cell">Capped at 9 per Lowell 1987.</td></tr>'
      : '';

    $('#scoreBreakdown').innerHTML =
      '<h4>Component Breakdown</h4>' +
      '<table class="breakdown-table">' +
        '<thead><tr><th>Component</th><th>Score</th><th>Finding</th></tr></thead>' +
        '<tbody>' + rows.join('') + capNote + '</tbody>' +
        '<tfoot>' +
          '<tr><td colspan="3"></td></tr>' +
          '<tr><td>Wheezing subtotal</td><td class="score-cell">' + wheezTotal + '/8</td><td></td></tr>' +
          '<tr><td>Retractions subtotal</td><td class="score-cell">' + retractTotal + '/9</td><td></td></tr>' +
          '<tr class="total-row"><td><strong>Total RDAI</strong></td><td class="score-cell"><strong>' + total + '/17</strong></td><td></td></tr>' +
        '</tfoot>' +
      '</table>' +
      '<p class="rdai-note">Canonical Lowell 1987 RDAI: wheezing graded 0–4 in upper and lower lung fields (max 8); retractions graded 0–3 at four sites and summed with a 9-point cap. Bands: 0–3 mild · 4–8 moderate · 9–12 severe · ≥13 impending failure. Interpret with O₂ saturation, respiratory rate, and feeding.</p>';

    // PDF
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'RDAI. Respiratory Distress Assessment Instrument',
          guideline: 'Lowell DI et al. Pediatrics 1987;79(6):939-945',
          inputs: COMPONENTS.map(function (k) {
            return { label: COMPONENT_LABELS[k], value: scores[k] + '. ' + SCORE_DESCRIPTORS[k][scores[k]] };
          }),
          outputs: [
            { label: 'Total RDAI score', value: total + '/17', emphasis: band.level },
            { label: 'Wheezing subtotal', value: wheezTotal + '/8' },
            { label: 'Retractions subtotal', value: retractTotal + '/9' + (retractCapped ? ' (raw ' + retractRaw + ', capped at 9)' : '') },
            { label: 'Severity', value: band.label, emphasis: band.level }
          ],
          summary: band.message,
          references: [
            'Lowell DI, Lister G, Von Koss H, McCarthy P. Wheezing in infants: the response to epinephrine. Pediatrics 1987;79(6):939-945.'
          ]
        };
      });
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── Calculate ────────────────────────────────────────────── */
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
    COMPONENTS.forEach(function (k) {
      scores[k] = parseInt(document.querySelector('input[name="' + k + '"]:checked').value, 10);
    });

    var wheezing = WHEEZING.reduce(function (sum, k) { return sum + scores[k]; }, 0);
    var retractionsRaw = RETRACTIONS.reduce(function (sum, k) { return sum + scores[k]; }, 0);
    var retractions = Math.min(retractionsRaw, 9);
    var total = wheezing + retractions;

    var subtotals = {
      wheezing: wheezing,
      retractions: retractions,
      retractionsRaw: retractionsRaw
    };

    var band = rdaiBand(total);

    if (window.TinyTrack) window.TinyTrack.calcUsed('rdai', { total: total });

    displayResults(scores, subtotals, total, band);
  }

  /* ── Clear ────────────────────────────────────────────────── */
  function clearForm() {
    COMPONENTS.forEach(function (k) {
      document.querySelectorAll('input[name="' + k + '"]').forEach(function (r) { r.checked = false; });
    });
    $('#resultsCard').style.display = 'none';
    setStale(false);
    $('#formErrors').style.display = 'none';
  }

  /* ── Init ─────────────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', clearForm);

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
