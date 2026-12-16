/* ================================================================
   TinyHumanMD | UTI Pre-Test Probability Calculator (Shaikh 2018)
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

  /* ── Temperature conversion ─────────────────────────────────── */
  var currentTempUnit = 'c'; // default to Celsius

  function celsius2fahrenheit(c) {
    return (c * 9 / 5) + 32;
  }

  function fahrenheit2celsius(f) {
    return (f - 32) * 5 / 9;
  }

  /* ── Unit toggle ───────────────────────────────────────────── */
  function initUnitToggle() {
    var unitBtns = document.querySelectorAll('.unit-btn');
    unitBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var newUnit = this.dataset.unit;
        var tmaxInput = $('#tmax');
        var tempUnitDisplay = $('#tempUnit');

        if (newUnit === currentTempUnit) return;

        var currentVal = parseFloat(tmaxInput.value);
        if (!isNaN(currentVal)) {
          if (newUnit === 'f') {
            tmaxInput.value = celsius2fahrenheit(currentVal).toFixed(1);
          } else {
            tmaxInput.value = fahrenheit2celsius(currentVal).toFixed(1);
          }
        }

        /* Move the HTML bounds with the unit (pattern: eos.js
           setTempDefaults). Leaving 35/42 on the field made the browser
           flag a valid Fahrenheit reading and step the spinner toward
           42. 35–42 °C == 95–108 °F. */
        if (newUnit === 'f') {
          tmaxInput.min = '95';
          tmaxInput.max = '108';
        } else {
          tmaxInput.min = '35';
          tmaxInput.max = '42';
        }

        // Update button states (aria-pressed keeps AT in sync)
        var self = this;
        document.querySelectorAll('.unit-btn').forEach(function (b) {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', b === self ? 'true' : 'false');
        });
        this.classList.add('active');

        currentTempUnit = newUnit;
        tempUnitDisplay.textContent = newUnit === 'c' ? '°C' : '°F';
      });
    });
  }

  /* ── Toggle post-test section ──────────────────────────────── */
  function initPostTestToggle() {
    var toggleBtn = $('#togglePostTest');
    var postTestSection = $('#postTestSection');
    if (!toggleBtn) return;
    toggleBtn.addEventListener('click', function () {
      var isHidden = postTestSection.style.display === 'none';
      postTestSection.style.display = isHidden ? 'block' : 'none';
      toggleBtn.textContent = isHidden ? '- Hide UA Results' : '+ Add UA Results (Optional)';
    });
  }

  /* ── Pre-test scoring logic ────────────────────────────────── */
  function calculatePreTestScore() {
    var score = 0;

    // Sex
    var sex = document.querySelector('input[name="sex"]:checked');
    if (!sex) return null;
    if (sex.value === 'female') score += 2;
    else if (sex.value === 'uncircumcised') score += 2;
    // circumcised = 0

    // Race
    var race = document.querySelector('input[name="race"]:checked');
    if (!race) return null;
    if (race.value === 'nonblack') score += 1;
    // black = 0

    // Age
    var ageMonths = parseFloat($('#ageMonths').value);
    if (isNaN(ageMonths)) return null;
    if (ageMonths < 2 || ageMonths > 24) {
      var errorDiv = $('#preTestErrors');
      errorDiv.textContent = 'Age must be 2–24 months. Calculator validated for febrile infants 2–24 months only.';
      errorDiv.style.display = 'block';
      $('#resultsCard').style.display = 'none';
      setStale(false);
      return null;
    }
    if (ageMonths < 12) score += 1;

    // Temperature (convert to Celsius if needed)
    var tmaxVal = parseFloat($('#tmax').value);
    if (isNaN(tmaxVal)) return null;
    var tmaxC = currentTempUnit === 'f' ? fahrenheit2celsius(tmaxVal) : tmaxVal;
    if (tmaxC >= 39) score += 1;

    // Duration of fever
    var duration = document.querySelector('input[name="duration"]:checked');
    if (!duration) return null;
    if (duration.value === 'long') score += 1;

    // Other source of fever
    var otherSource = document.querySelector('input[name="otherSource"]:checked');
    if (!otherSource) return null;
    if (otherSource.value === 'no') score += 1;

    return score;
  }

  /* ── Pre-test probability bands ────────────────────────────── */
  function getProbabilityBand(score) {
    if (score <= 1) return { min: '<2%', max: 2, level: 'ok', band: '0–1: <2%' };
    if (score <= 3) return { min: '2%', max: 5, level: 'warn', band: '2–3: 2–5%' };
    if (score <= 5) return { min: '5%', max: 10, level: 'warn', band: '4–5: 5–10%' };
    return { min: '>10%', max: null, level: 'risk-high', band: '≥6: >10%' };
  }

  /* `short` is the tile label. The tile used to render
     recommendation.split(' ')[0], which printed "No", "Testing" or
     "Strong" on its own. */
  function getPreTestRecommendation(score) {
    if (score <= 1) return { full: 'No testing recommended', short: 'No testing' };
    if (score <= 5) return { full: 'Testing recommended (urinalysis)', short: 'Urinalysis' };
    return { full: 'Strong recommendation to test', short: 'Urinalysis (strong)' };
  }

  /* Maximum reachable pre-test score (clinical-specs.md §7):
     sex 2 + non-Black race 1 + age <12 mo 1 + Tmax ≥39 °C 1 +
     fever ≥48 h 1 + no other source 1 = 7. */
  var MAX_PRE_TEST_SCORE = 7;

  /* ── Post-test logic ─────────────────────────────────────────
     clinical-specs.md §7 applies the post-test rule only at a pre-test
     score of 2 or more. Entered UA results below that threshold used to
     be dropped with no output at all, so four strongly positive fields
     produced a silent no-op. They are now always acknowledged. */
  function evaluatePostTest(preTestScore) {
    var le = $('#le').value;
    var nitrite = $('#nitrite').value;
    var wbcRaw = $('#wbc').value;
    var wbc = parseFloat(wbcRaw);
    var bacteria = $('#bacteria').value;

    var uaEntered = !!(le || nitrite || wbcRaw || bacteria);
    if (!uaEntered) return null;

    if (preTestScore < 2) {
      return {
        positive: false,
        level: 'warn',
        message: 'Urinalysis results were entered but are not interpreted below a pre-test score of 2. ' +
          'The published post-test model is only applied at a pre-test score of 2 or more. ' +
          'For a post-test probability at this pre-test risk, use the canonical tool at uticalc.pitt.edu.'
      };
    }

    var hasPositiveUA = false;
    if (le === 'plus' || le === 'plusplus' || le === 'plusplusplus') hasPositiveUA = true;
    if (nitrite === 'positive') hasPositiveUA = true;
    if (!isNaN(wbc) && wbc >= 10) hasPositiveUA = true;
    if (bacteria === 'many') hasPositiveUA = true;

    if (!hasPositiveUA) {
      return {
        positive: false,
        level: 'ok',
        message: 'No positive urinalysis findings entered (leukocyte esterase below +, nitrite negative, ' +
          'WBC under 10/HPF, bacteria not "many"). Post-test probability is lower than the pre-test estimate. ' +
          'Culture and clinical judgment still apply.'
      };
    }

    // If any positive UA AND pre-test >= 2, high probability of UTI
    return {
      positive: true,
      message: 'High probability of UTI (>5%) with positive urinalysis findings. Empirical antibiotics consideration with culture pending.',
      level: 'risk-high'
    };
  }

  /* ── Calculate ────────────────────────────────────────────── */
  function calculate() {
    // Validate required inputs
    var preTestScore = calculatePreTestScore();
    if (preTestScore === null) {
      var errorDiv = $('#preTestErrors');
      if (!errorDiv.textContent) {
        errorDiv.textContent = 'Please fill in all required pre-test fields.';
      }
      errorDiv.style.display = 'block';
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      errorDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    // Clear error on successful calculation
    $('#preTestErrors').style.display = 'none';

    var ageMonths = parseFloat($('#ageMonths').value);
    var tmaxVal = parseFloat($('#tmax').value);
    var tmaxC = currentTempUnit === 'f' ? fahrenheit2celsius(tmaxVal) : tmaxVal;

    if (window.TinyTrack) window.TinyTrack.calcUsed('uti', { score: preTestScore });

    displayResults(preTestScore, ageMonths, tmaxC);
  }

  function displayResults(preTestScore, ageMonths, tmaxC) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var probBand = getProbabilityBand(preTestScore);
    var rec = getPreTestRecommendation(preTestScore);
    var recommendation = rec.full;

    // Pre-test banner
    var banner = $('#preTestBanner');
    banner.className = 'risk-banner level-' + probBand.level;
    banner.innerHTML = '<strong>' + probBand.band + '</strong>. ' +
      'Pre-test probability: ' + probBand.min + '. ' +
      '<br />' + recommendation;

    // Results grid
    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + preTestScore + '</div>' +
        '<div class="result-label">Pre-Test Score (0–' + MAX_PRE_TEST_SCORE + ')</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + probBand.min + '</div>' +
        '<div class="result-label">Probability Range</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + rec.short + '</div>' +
        '<div class="result-label">Recommendation</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + ageMonths.toFixed(1) + ' mo</div>' +
        '<div class="result-label">Age</div>' +
      '</div>';

    // Post-test evaluation (if UA filled)
    var postTestResult = evaluatePostTest(preTestScore);
    var postTestBanner = $('#postTestBanner');
    var postTestMsg = $('#postTestMsg');

    if (postTestResult) {
      postTestBanner.style.display = '';
      postTestMsg.className = 'risk-banner level-' + postTestResult.level;
      postTestMsg.textContent = postTestResult.message;
    } else {
      postTestBanner.style.display = 'none';
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // PDF download
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var inputs = [
          { label: 'Age', value: ageMonths.toFixed(1) + ' months' },
          { label: 'Sex', value: document.querySelector('input[name="sex"]:checked').labels[0].textContent },
          { label: 'Race', value: document.querySelector('input[name="race"]:checked').labels[0].textContent },
          { label: 'Max temperature', value: tmaxC.toFixed(1) + ' °C' },
          { label: 'Fever duration', value: document.querySelector('input[name="duration"]:checked').labels[0].textContent },
          { label: 'Other source of fever', value: document.querySelector('input[name="otherSource"]:checked').labels[0].textContent }
        ];

        var le = $('#le').value;
        var nitrite = $('#nitrite').value;
        var wbc = $('#wbc').value;
        var bacteria = $('#bacteria').value;
        if (le || nitrite || wbc || bacteria) {
          inputs.push({ label: 'LE', value: le || '-' });
          inputs.push({ label: 'Nitrite', value: nitrite || '-' });
          inputs.push({ label: 'WBC/HPF', value: wbc || '-' });
          inputs.push({ label: 'Bacteria', value: bacteria || '-' });
        }

        return {
          calculator: 'UTI Pre-Test Probability',
          guideline: 'Shaikh et al. JAMA Pediatr 2018;172(6):550-556 (Simplified Approximation)',
          inputs: inputs,
          outputs: [
            { label: 'Pre-test score', value: preTestScore + ' / ' + MAX_PRE_TEST_SCORE },
            { label: 'Probability band', value: probBand.band },
            { label: 'Recommendation', value: recommendation, emphasis: probBand.level }
          ],
          summary: recommendation + ' Probability: ' + probBand.min,
          references: [
            'Shaikh N, Morone NE, Bost JE, Farrell MH. Development and Validation of a Calculator for Estimating the Probability of Urinary Tract Infection in Young Febrile Children. JAMA Pediatr. 2018;172(6):550-556.',
            'Canonical tool: https://uticalc.pitt.edu'
          ]
        };
      });
    }
  }

  /* ── Event listeners ───────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    var clearErrorOnInput = function () {
      $('#preTestErrors').style.display = 'none';
      $('#preTestErrors').textContent = '';
    };

    $('#calcBtn').addEventListener('click', calculate);
    $('#ageMonths').addEventListener('input', clearErrorOnInput);
    document.querySelectorAll('input[name="sex"]').forEach(function (r) { r.addEventListener('change', clearErrorOnInput); });
    document.querySelectorAll('input[name="race"]').forEach(function (r) { r.addEventListener('change', clearErrorOnInput); });
    $('#tmax').addEventListener('input', clearErrorOnInput);
    document.querySelectorAll('input[name="duration"]').forEach(function (r) { r.addEventListener('change', clearErrorOnInput); });
    document.querySelectorAll('input[name="otherSource"]').forEach(function (r) { r.addEventListener('change', clearErrorOnInput); });

    $('#clearBtn').addEventListener('click', function () {
      $('#ageMonths').value = '';
      document.querySelectorAll('input[name="sex"]').forEach(function (r) { r.checked = false; });
      document.querySelectorAll('input[name="race"]').forEach(function (r) { r.checked = false; });
      $('#tmax').value = '';
      document.querySelectorAll('input[name="duration"]').forEach(function (r) { r.checked = false; });
      document.querySelectorAll('input[name="otherSource"]').forEach(function (r) { r.checked = false; });
      $('#le').value = '';
      $('#nitrite').value = '';
      $('#wbc').value = '';
      $('#bacteria').value = '';
      $('#resultsCard').style.display = 'none';
      $('#preTestErrors').style.display = 'none';
      $('#preTestErrors').textContent = '';
      $('#tmax').min = '35';
      $('#tmax').max = '42';
      currentTempUnit = 'c';
      setStale(false);
      document.querySelectorAll('.unit-btn').forEach(function (b) {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', b.dataset.unit === 'c' ? 'true' : 'false');
      });
      document.querySelector('.unit-btn[data-unit="c"]').classList.add('active');
      $('#tempUnit').textContent = '°C';
    });

    initUnitToggle();
    initPostTestToggle();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
