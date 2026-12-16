/* ================================================================
   TinyHumanMD | New Ballard Score Calculator
   ================================================================
   Reference: Ballard JL, Khoury JC, Wedig K, Wang L, Eilers-Walsman BL,
   Lipp R. New Ballard Score, expanded to include extremely premature
   infants. J Pediatr 1991;119(3):417-23. Public domain.

   12 criteria (each −1 to +5):
     Neuromuscular: Posture, Square Window, Arm Recoil,
                    Popliteal Angle, Scarf Sign, Heel-to-Ear
     Physical: Skin, Lanugo, Plantar Surface, Breast,
               Eye/Ear, Genitals
   Total score −10 to +50 → estimated GA via published lookup table.
   Accuracy ±2 weeks.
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

  /* ── Published GA lookup table (Ballard 1991, Table 1) ────────
     Each band midpoint is used. Steps of 5 score → 2 weeks GA.
     Extended to −10 for extremely premature infants.
     ──────────────────────────────────────────────────────────── */
  var GA_TABLE = [
    { min: -10, max: -6, ga: 20 },
    { min: -5,  max: -1, ga: 22 },
    { min: 0,   max: 4,  ga: 24 },
    { min: 5,   max: 9,  ga: 26 },
    { min: 10,  max: 14, ga: 28 },
    { min: 15,  max: 19, ga: 30 },
    { min: 20,  max: 24, ga: 32 },
    { min: 25,  max: 29, ga: 34 },
    { min: 30,  max: 34, ga: 36 },
    { min: 35,  max: 39, ga: 38 },
    { min: 40,  max: 44, ga: 40 },
    { min: 45,  max: 49, ga: 42 },
    { min: 50,  max: 55, ga: 44 }
  ];

  var NEUROMUSCULAR_CRITERIA = [
    'posture', 'squareWindow', 'armRecoil', 'poplitealAngle', 'scarfSign', 'heelToEar'
  ];
  var PHYSICAL_CRITERIA = [
    'skin', 'lanugo', 'plantarSurface', 'breast', 'eyeEar', 'genitals'
  ];
  var ALL_CRITERIA = NEUROMUSCULAR_CRITERIA.concat(PHYSICAL_CRITERIA);

  var CRITERION_LABELS = {
    posture: 'Posture',
    squareWindow: 'Square Window',
    armRecoil: 'Arm Recoil',
    poplitealAngle: 'Popliteal Angle',
    scarfSign: 'Scarf Sign',
    heelToEar: 'Heel to Ear',
    skin: 'Skin',
    lanugo: 'Lanugo',
    plantarSurface: 'Plantar Surface',
    breast: 'Breast',
    eyeEar: 'Eye / Ear',
    genitals: 'Genitals'
  };

  /* ── Score → GA lookup ────────────────────────────────────── */
  function scoreToGA(total) {
    for (var i = 0; i < GA_TABLE.length; i++) {
      if (total >= GA_TABLE[i].min && total <= GA_TABLE[i].max) {
        return GA_TABLE[i].ga;
      }
    }
    // Clamp extremes
    if (total < -10) return 20;
    return 44;
  }

  /* ── GA → maturity band ───────────────────────────────────── */
  function gaBand(ga) {
    if (ga < 28) {
      return { level: 'risk-high', label: 'Extremely/Very Preterm', message: 'Estimated GA ' + ga + ' wk. Extremely/Very Preterm: intensive NICU care required' };
    }
    if (ga < 32) {
      return { level: 'risk-high', label: 'Very Preterm', message: 'Estimated GA ' + ga + ' wk. Very Preterm: NICU care required' };
    }
    if (ga < 37) {
      return { level: 'warn', label: 'Preterm', message: 'Estimated GA ' + ga + ' wk. Preterm: observation and monitoring required' };
    }
    if (ga <= 41) {
      return { level: 'ok', label: 'Term', message: 'Estimated GA ' + ga + ' wk. Term: routine newborn care' };
    }
    return { level: 'warn', label: 'Post-term', message: 'Estimated GA ' + ga + ' wk. Post-term: monitor for post-maturity complications' };
  }

  /* ── Sex toggle ───────────────────────────────────────────── */
  var currentSex = 'M';
  function setSex(sex) {
    currentSex = sex;
    $('#sexMaleBtn').classList.toggle('sex-btn-active', sex === 'M');
    $('#sexMaleBtn').setAttribute('aria-pressed', sex === 'M' ? 'true' : 'false');
    $('#sexFemaleBtn').classList.toggle('sex-btn-active', sex === 'F');
    $('#sexFemaleBtn').setAttribute('aria-pressed', sex === 'F' ? 'true' : 'false');
    $('#genitals-male').style.display = sex === 'M' ? '' : 'none';
    $('#genitals-female').style.display = sex === 'F' ? '' : 'none';
    // Clear genitals selection when switching sex
    document.querySelectorAll('input[name="genitals"]').forEach(function (r) { r.checked = false; });
    $('#resultsCard').style.display = 'none';
    setStale(false);
  }

  /* ── Validate ─────────────────────────────────────────────── */
  function validate() {
    var errors = [];
    ALL_CRITERIA.forEach(function (name) {
      var checked = document.querySelector('input[name="' + name + '"]:checked');
      if (!checked) {
        errors.push(CRITERION_LABELS[name] + ' is required.');
      }
    });
    return errors;
  }

  /* ── Display results ─────────────────────────────────────── */
  function displayResults(scores, total, ga, band) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + band.level;
    banner.textContent = band.message;

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item result-item-large">' +
        '<div class="result-value">' + ga + '<span class="result-denom"> wk</span></div>' +
        '<div class="result-label">Estimated Gestational Age</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + ga + ' ± 2</div>' +
        '<div class="result-label">GA Range (±2 wk)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + total + '<span class="result-denom">/50</span></div>' +
        '<div class="result-label">Total NBS Score</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + band.label + '</div>' +
        '<div class="result-label">Maturity Category</div>' +
      '</div>';

    // Score breakdown
    var neuroTotal = NEUROMUSCULAR_CRITERIA.reduce(function (s, k) { return s + scores[k]; }, 0);
    var physicalTotal = PHYSICAL_CRITERIA.reduce(function (s, k) { return s + scores[k]; }, 0);

    var neuroRows = NEUROMUSCULAR_CRITERIA.map(function (k) {
      return '<tr><td>' + CRITERION_LABELS[k] + '</td><td class="score-cell">' + (scores[k] >= 0 ? '+' : '') + scores[k] + '</td></tr>';
    });
    var physRows = PHYSICAL_CRITERIA.map(function (k) {
      return '<tr><td>' + CRITERION_LABELS[k] + '</td><td class="score-cell">' + (scores[k] >= 0 ? '+' : '') + scores[k] + '</td></tr>';
    });

    $('#scoreBreakdown').innerHTML =
      '<div class="breakdown-cols">' +
        '<div class="breakdown-col">' +
          '<h4>Neuromuscular Maturity</h4>' +
          '<table class="breakdown-table">' +
            '<tbody>' + neuroRows.join('') + '</tbody>' +
            '<tfoot><tr><td><strong>Subtotal</strong></td><td class="score-cell"><strong>' + (neuroTotal >= 0 ? '+' : '') + neuroTotal + '</strong></td></tr></tfoot>' +
          '</table>' +
        '</div>' +
        '<div class="breakdown-col">' +
          '<h4>Physical Maturity</h4>' +
          '<table class="breakdown-table">' +
            '<tbody>' + physRows.join('') + '</tbody>' +
            '<tfoot><tr><td><strong>Subtotal</strong></td><td class="score-cell"><strong>' + (physicalTotal >= 0 ? '+' : '') + physicalTotal + '</strong></td></tr></tfoot>' +
          '</table>' +
        '</div>' +
      '</div>' +
      '<p class="accuracy-note">Accuracy ±2 weeks. Optimal timing: 12–96 hours of life. First-trimester ultrasound remains more accurate when available.</p>';

    // PDF
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'New Ballard Score',
          guideline: 'Ballard JL et al. J Pediatr 1991;119(3):417-23',
          inputs: ALL_CRITERIA.map(function (k) {
            return { label: CRITERION_LABELS[k], value: (scores[k] >= 0 ? '+' : '') + scores[k] };
          }),
          outputs: [
            { label: 'Total NBS score', value: total + '/50', emphasis: band.level },
            { label: 'Estimated GA', value: ga + ' weeks (±2)', emphasis: band.level },
            { label: 'Maturity category', value: band.label, emphasis: band.level }
          ],
          summary: band.message + ' (±2 wk accuracy)',
          references: [
            'Ballard JL, Khoury JC, Wedig K, et al. New Ballard Score, expanded to include extremely premature infants. J Pediatr 1991;119(3):417-23.'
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
    ALL_CRITERIA.forEach(function (k) {
      scores[k] = parseInt(document.querySelector('input[name="' + k + '"]:checked').value, 10);
    });

    var total = ALL_CRITERIA.reduce(function (sum, k) { return sum + scores[k]; }, 0);
    var ga = scoreToGA(total);
    var band = gaBand(ga);

    if (window.TinyTrack) window.TinyTrack.calcUsed('ballard', { total: total, ga: ga });

    displayResults(scores, total, ga, band);
  }

  /* ── Clear ────────────────────────────────────────────────── */
  function clearForm() {
    ALL_CRITERIA.forEach(function (k) {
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
    $('#sexMaleBtn').addEventListener('click', function () { setSex('M'); });
    $('#sexFemaleBtn').addEventListener('click', function () { setSex('F'); });

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
