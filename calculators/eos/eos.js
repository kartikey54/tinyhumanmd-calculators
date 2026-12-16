/* ================================================================
   TinyHumanMD | Kaiser EOS Calculator (Approximate)
   ================================================================
   IMPORTANT. APPROXIMATION NOTICE:
   This implements a simplified multiplicative scoring model.
   It is NOT the proprietary Escobar 2014 logistic regression.
   The qualitative risk direction matches the published framework
   but the exact probability output will differ from the validated
   Kaiser tool. Always link users to the canonical tool at:
   https://neonatalsepsiscalculator.kaiserpermanente.org/

   References:
   - Puopolo KM et al. Pediatrics 2011;128(5):e1155-1163.
   - Escobar GJ et al. Pediatrics 2014;133(1):30-36.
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

  /* ── Temperature unit state ──────────────────────────────── */
  var currentUnit = 'C'; // 'C' or 'F'

  function celsiusToFahr(c) { return Math.round((c * 9 / 5 + 32) * 10) / 10; }
  function fahrenToCelsius(f) { return Math.round((f - 32) * 5 / 9 * 10) / 10; }

  function getTempCelsius() {
    var val = parseFloat($('#tempValue').value);
    if (isNaN(val)) return NaN;
    return currentUnit === 'C' ? val : fahrenToCelsius(val);
  }

  function setTempDefaults(unit) {
    var input = $('#tempValue');
    var helper = $('#tempHelper');
    if (unit === 'C') {
      input.min = '35'; input.max = '42'; input.step = '0.1';
      helper.textContent = 'No fever default: 37.0°C (98.6°F)';
      // Convert current displayed value from F to C if switching
      var currentVal = parseFloat(input.value);
      if (!isNaN(currentVal) && currentUnit === 'F') {
        input.value = fahrenToCelsius(currentVal).toFixed(1);
      }
    } else {
      input.min = '95'; input.max = '108'; input.step = '0.1';
      helper.textContent = 'No fever default: 98.6°F (37.0°C)';
      var currentVal = parseFloat(input.value);
      if (!isNaN(currentVal) && currentUnit === 'C') {
        input.value = celsiusToFahr(currentVal).toFixed(1);
      }
    }
  }

  /* ── Approximate EOS probability calculation ─────────────── */
  /*
   * Model description:
   *
   * Base probability = local incidence per 1000 (default 0.5)
   *
   * Step 1: gestational age modifier
   *   - GA < 37 wk: multiply by 1.3 for each week below 37, capped at ×3.
   *     Rationale: prematurity substantially increases EOS risk per week.
   *   - GA >= 37 wk: no modifier (multiplier = 1.0)
   *
   * Step 2: maternal temperature modifier
   *   - Each whole degree C above 37.5°C: ×1.5 (additive per degree, applied once)
   *   - Temperature below 37.5°C: no modifier
   *   - Example: 38.5°C → +1 degree above 37.5 → ×1.5
   *              39.5°C → +2 degrees above 37.5 → ×(1.5 + 1.5) = ×3.0
   *
   * Step 3: ROM modifier (rupture of membranes duration)
   *   - ROM >= 24 hr: ×2.0 (replaces the 18 hr modifier)
   *   - ROM >= 18 hr: ×1.5 (applied only if < 24 hr)
   *   - ROM < 18 hr: no modifier
   *
   * Step 4: GBS + antibiotic interaction modifier
   *   - GBS positive AND antibiotics are "none" or "gbs_lt2" (inadequate): ×2.0
   *   - Adequate broad-spectrum prophylaxis (broad_ge4): ×0.6 regardless of GBS
   *   - GBS negative: multiplier neutral unless broad prophylaxis given
   *   - GBS unknown: no additional penalty (baseline already accounts for ~30% GBS carriage)
   *   NOTE: modifiers are not double-applied. The GBS/abx modifier takes precedence.
   *
   * Final approximate probability (per 1000 live births):
   *   probability = incidence × ga_mult × temp_mult × rom_mult × gbs_abx_mult
   *   clamped to [0.001, 999] per 1000.
   */
  function calcApproxProbability(inputs) {
    var prob = inputs.incidence; // per 1000

    // GA modifier. Prematurity multiplier (per week below 37, capped at ×3)
    var gaWeeks = inputs.gaWeeks;
    var gaMult = 1.0;
    if (gaWeeks < 37) {
      var weeksBelow37 = 37 - gaWeeks;
      gaMult = Math.min(1 + (weeksBelow37 * 0.3), 3.0);
    }
    prob *= gaMult;

    // Maternal temperature modifier
    var tempC = inputs.tempCelsius;
    var tempMult = 1.0;
    if (tempC > 37.5) {
      var degsAbove = tempC - 37.5;
      tempMult = 1.0 + (degsAbove * 1.5);
    }
    prob *= tempMult;

    // ROM modifier
    var romMult = 1.0;
    if (inputs.romHours >= 24) {
      romMult = 2.0;
    } else if (inputs.romHours >= 18) {
      romMult = 1.5;
    }
    prob *= romMult;

    // GBS + antibiotic interaction modifier
    var gbsAbxMult = 1.0;
    var abx = inputs.abxType;
    var gbs = inputs.gbsStatus;

    if (abx === 'broad_ge4') {
      // Adequate broad-spectrum prophylaxis. Reduces risk regardless of GBS
      gbsAbxMult = 0.6;
    } else if (gbs === 'positive' && (abx === 'gbs_lt2' || abx === 'none')) {
      // GBS-positive with inadequate or no prophylaxis. Doubled risk
      gbsAbxMult = 2.0;
    }
    // broad_2to4_or_gbs_ge2 = partial coverage, neutral modifier (1.0)
    // GBS negative or unknown = neutral unless broad_ge4 given above
    prob *= gbsAbxMult;

    // Clamp to reasonable range
    prob = Math.max(0.001, Math.min(999, prob));

    return {
      probability: prob,
      gaMult: gaMult,
      tempMult: tempMult,
      romMult: romMult,
      gbsAbxMult: gbsAbxMult
    };
  }

  /* ── Validate inputs ─────────────────────────────────────── */
  function validate() {
    var errors = [];
    var gaVal = parseFloat($('#gaInput').value);
    var gaError = $('#gaError');
    gaError.style.display = 'none';

    if (isNaN(gaVal)) {
      errors.push('Gestational age is required.');
    } else if (gaVal < 34) {
      gaError.style.display = '';
      errors.push('Calculator validated for ≥34 weeks gestation only.');
    } else if (gaVal > 43) {
      errors.push('Gestational age must be ≤43 weeks.');
    }

    var incidence = parseFloat($('#incidence').value);
    if (isNaN(incidence) || incidence < 0.1 || incidence > 4) {
      errors.push('Local EOS incidence must be between 0.1 and 4.0 per 1000.');
    }

    var tempCelsius = getTempCelsius();
    if (isNaN(tempCelsius)) {
      errors.push('Maternal temperature is required.');
    } else if (tempCelsius < 35 || tempCelsius > 42) {
      errors.push('Maternal temperature must be between 35°C (95°F) and 42°C (107.6°F).');
    }

    var romVal = parseFloat($('#romHours').value);
    if (isNaN(romVal) || romVal < 0 || romVal > 96) {
      errors.push('ROM duration must be between 0 and 96 hours.');
    }

    var gbs = document.querySelector('input[name="gbs"]:checked');
    if (!gbs) errors.push('Maternal GBS status is required.');

    var abx = document.querySelector('input[name="abx"]:checked');
    if (!abx) errors.push('Maternal antibiotic type is required.');

    var exam = document.querySelector('input[name="exam"]:checked');
    if (!exam) errors.push('Clinical exam finding is required.');

    return errors;
  }

  /* ── Build contributing factors list ────────────────────── */
  function buildFactors(inputs, result) {
    var factors = [];

    if (result.gaMult > 1.0) {
      factors.push('Prematurity (' + inputs.gaWeeks.toFixed(1) + ' wk, ' + (37 - inputs.gaWeeks).toFixed(1) + ' wk below 37): ×' + result.gaMult.toFixed(2) + ' risk multiplier');
    }

    if (result.tempMult > 1.0) {
      factors.push('Maternal fever ' + inputs.tempCelsius.toFixed(1) + '°C (' + celsiusToFahr(inputs.tempCelsius).toFixed(1) + '°F): ×' + result.tempMult.toFixed(2) + ' risk multiplier');
    } else {
      factors.push('No maternal fever (temperature ' + inputs.tempCelsius.toFixed(1) + '°C): no additional risk');
    }

    if (inputs.romHours >= 24) {
      factors.push('ROM duration ≥24 hr (' + inputs.romHours + ' hr): ×2.0 risk multiplier');
    } else if (inputs.romHours >= 18) {
      factors.push('ROM duration ≥18 hr (' + inputs.romHours + ' hr): ×1.5 risk multiplier');
    } else {
      factors.push('ROM duration <18 hr (' + inputs.romHours + ' hr): no additional ROM risk');
    }

    var gbsLabels = { positive: 'GBS-positive', negative: 'GBS-negative', unknown: 'GBS unknown' };
    var abxLabels = {
      broad_ge4: 'Broad-spectrum ≥4 hr before delivery',
      broad_2to4_or_gbs_ge2: 'Broad-spectrum 2–3.9 hr or GBS-specific ≥2 hr',
      gbs_lt2: 'GBS-specific <2 hr before delivery',
      none: 'No antibiotics'
    };

    if (result.gbsAbxMult < 1.0) {
      factors.push(abxLabels[inputs.abxType] + ': ×' + result.gbsAbxMult.toFixed(2) + ' (adequate prophylaxis. Risk reduction)');
    } else if (result.gbsAbxMult > 1.0) {
      factors.push(gbsLabels[inputs.gbsStatus] + ' + ' + abxLabels[inputs.abxType] + ': ×' + result.gbsAbxMult.toFixed(2) + ' (inadequate prophylaxis)');
    } else {
      factors.push(gbsLabels[inputs.gbsStatus] + ' + ' + abxLabels[inputs.abxType] + ': neutral modifier');
    }

    if (inputs.incidence !== 0.5) {
      factors.push('Local incidence adjusted to ' + inputs.incidence + ' per 1000 (default 0.5)');
    }

    return factors;
  }

  /* ── Display results ─────────────────────────────────────── */
  function displayResults(inputs, calcResult) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var exam = inputs.examStatus;
    var prob = calcResult.probability;

    // Risk tier based on clinical exam (dominant factor per Kaiser framework)
    var level, recommendation, examLabel;
    if (exam === 'ill') {
      level = 'risk-high';
      recommendation = 'Clinical illness. Blood culture + empirical antibiotics';
      examLabel = 'Clinical illness (persistent distress / hemodynamic instability)';
    } else if (exam === 'equivocal') {
      level = 'warn';
      recommendation = 'Equivocal exam. Vital signs every 4 hr × 24 hr + reassess';
      examLabel = 'Equivocal (transient distress / abnormal vitals improving)';
    } else {
      // Well-appearing. Tier by probability
      if (prob < 1.0) {
        level = 'ok';
        recommendation = 'Well-appearing + low risk. Routine care, standard monitoring';
      } else {
        level = 'warn';
        recommendation = 'Well-appearing but elevated pre-test risk. Discuss with team; consider enhanced monitoring per institutional protocol';
      }
      examLabel = 'Well-appearing (no signs of distress)';
    }

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + level;
    banner.textContent = recommendation;

    // Probability display
    var probDisplay = prob < 0.1 ? prob.toFixed(3) : prob < 1 ? prob.toFixed(2) : prob.toFixed(1);

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value approx-value">' + probDisplay + '</div>' +
        '<div class="result-label">Approx. EOS per 1000 <em>(approximate)</em></div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + inputs.gaWeeks.toFixed(1) + '</div>' +
        '<div class="result-label">Gestational Age (weeks)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + inputs.tempCelsius.toFixed(1) + '°C</div>' +
        '<div class="result-label">Maternal Temp (highest)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + inputs.romHours + ' hr</div>' +
        '<div class="result-label">ROM Duration</div>' +
      '</div>';

    // Contributing factors
    var factors = buildFactors(inputs, calcResult);
    var factorsSection = $('#factorsSection');
    var factorsList = $('#factorsList');
    factorsSection.style.display = '';
    factorsList.innerHTML = factors.map(function (f) { return '<li>' + f + '</li>'; }).join('');

    // PDF
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Kaiser EOS Calculator (Approximate)',
          guideline: 'Kaiser Permanente EOS Framework. Simplified Approximation',
          inputs: [
            { label: 'Gestational age', value: inputs.gaWeeks.toFixed(1) + ' weeks' },
            { label: 'Local EOS incidence', value: inputs.incidence + ' per 1000' },
            { label: 'Maternal temperature (highest)', value: inputs.tempCelsius.toFixed(1) + '°C (' + celsiusToFahr(inputs.tempCelsius).toFixed(1) + '°F)' },
            { label: 'ROM duration', value: inputs.romHours + ' hours' },
            { label: 'Maternal GBS status', value: inputs.gbsStatus },
            { label: 'Maternal antibiotic type', value: inputs.abxType },
            { label: 'Clinical exam', value: examLabel }
          ],
          outputs: [
            { label: 'Approximate EOS probability', value: probDisplay + ' per 1000 live births (APPROXIMATE. See canonical tool)', emphasis: 'warn' },
            { label: 'Recommended action', value: recommendation, emphasis: level }
          ],
          summary: recommendation + '. APPROXIMATION ONLY. For validated probability use: neonatalsepsiscalculator.kaiserpermanente.org',
          references: [
            'Puopolo KM et al. Estimating the probability of neonatal early-onset infection on the basis of maternal risk factors. Pediatrics 2011;128(5):e1155-1163.',
            'Escobar GJ et al. Stratification of risk of early-onset sepsis in newborns ≥34 weeks\' gestation. Pediatrics 2014;133(1):30-36.'
          ]
        };
      });
    }

    // Scroll results into view
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── Main calculate handler ──────────────────────────────── */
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
    $('#gaError').style.display = 'none';

    var gaVal = parseFloat($('#gaInput').value);
    var incidence = parseFloat($('#incidence').value);
    var tempCelsius = getTempCelsius();
    var romHours = parseFloat($('#romHours').value);
    var gbs = document.querySelector('input[name="gbs"]:checked').value;
    var abx = document.querySelector('input[name="abx"]:checked').value;
    var exam = document.querySelector('input[name="exam"]:checked').value;

    var inputs = {
      gaWeeks: gaVal,
      incidence: incidence,
      tempCelsius: tempCelsius,
      romHours: romHours,
      gbsStatus: gbs,
      abxType: abx,
      examStatus: exam
    };

    var result = calcApproxProbability(inputs);

    if (window.TinyTrack) window.TinyTrack.calcUsed('eos', { ga: gaVal, exam: exam });

    displayResults(inputs, result);
  }

  /* ── Clear handler ───────────────────────────────────────── */
  function clearForm() {
    $('#gaInput').value = '';
    $('#incidence').value = '0.5';

    // Reset temperature to C default
    currentUnit = 'C';
    $('#btnCelsius').classList.add('unit-btn-active');
    $('#btnCelsius').setAttribute('aria-pressed', 'true');
    $('#btnFahrenheit').classList.remove('unit-btn-active');
    $('#btnFahrenheit').setAttribute('aria-pressed', 'false');
    $('#tempValue').value = '37.0';
    $('#tempHelper').textContent = 'No fever default: 37.0°C (98.6°F)';
    $('#tempValue').min = '35'; $('#tempValue').max = '42';

    $('#romHours').value = '0';

    document.querySelectorAll('input[name="gbs"]').forEach(function (r) {
      r.checked = r.value === 'unknown';
    });
    document.querySelectorAll('input[name="abx"]').forEach(function (r) {
      r.checked = r.value === 'none';
    });
    document.querySelectorAll('input[name="exam"]').forEach(function (r) {
      r.checked = false;
    });

    $('#resultsCard').style.display = 'none';
    setStale(false);
    $('#gaError').style.display = 'none';
    $('#formErrors').style.display = 'none';
  }

  /* ── Event listeners ─────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', clearForm);

    // Temperature unit toggle
    $('#btnCelsius').addEventListener('click', function () {
      if (currentUnit === 'C') return;
      setTempDefaults('C');
      currentUnit = 'C';
      $('#btnCelsius').classList.add('unit-btn-active');
      $('#btnCelsius').setAttribute('aria-pressed', 'true');
      $('#btnFahrenheit').classList.remove('unit-btn-active');
      $('#btnFahrenheit').setAttribute('aria-pressed', 'false');
    });

    $('#btnFahrenheit').addEventListener('click', function () {
      if (currentUnit === 'F') return;
      setTempDefaults('F');
      currentUnit = 'F';
      $('#btnFahrenheit').classList.add('unit-btn-active');
      $('#btnFahrenheit').setAttribute('aria-pressed', 'true');
      $('#btnCelsius').classList.remove('unit-btn-active');
      $('#btnCelsius').setAttribute('aria-pressed', 'false');
    });

    // GA field: show/hide population gate error on change
    $('#gaInput').addEventListener('input', function () {
      var v = parseFloat(this.value);
      var gaError = $('#gaError');
      if (!isNaN(v) && v < 34) {
        gaError.style.display = '';
      } else {
        gaError.style.display = 'none';
      }
    });

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
