/* ================================================================
   TinyHumanMD | eGFR Calculator (Bedside Schwartz 2009)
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

  /* ── Validate inputs ────────────────────────────────────────── */
  function validateInputs() {
    var errorEl = $('#inputError');
    errorEl.style.display = 'none';
    errorEl.textContent = '';

    var height = parseFloat($('#height').value);
    var creatinine = parseFloat($('#creatinine').value);
    var useOriginal = $('#useOriginal').checked;
    var age = parseFloat($('#age').value);
    var sex = $('#sex').value;

    if (isNaN(height) || height < 30 || height > 250) {
      errorEl.textContent = 'Height must be between 30 and 250 cm.';
      errorEl.style.display = 'block';
      return false;
    }

    if (isNaN(creatinine) || creatinine < 0.1 || creatinine > 10) {
      errorEl.textContent = 'Serum creatinine must be between 0.1 and 10 mg/dL.';
      errorEl.style.display = 'block';
      return false;
    }

    if (useOriginal) {
      if (isNaN(age) || age < 0 || age > 20) {
        errorEl.textContent = 'Age must be between 0 and 20 years when using original Schwartz equation.';
        errorEl.style.display = 'block';
        return false;
      }
      if (!sex) {
        errorEl.textContent = 'Sex is required when using original Schwartz equation.';
        errorEl.style.display = 'block';
        return false;
      }
    }

    return true;
  }

  /* ── Calculate k for original Schwartz ──────────────────────── */
  function getOriginalSchwarzK(age, sex) {
    if (age < 1) {
      return 0.45; // infants <1 y
    } else if (sex === 'F') {
      return 0.55; // children + adolescent F
    } else if (sex === 'M' && age > 13) {
      return 0.7; // adolescent M >13 y
    } else {
      return 0.55; // children + adolescent M <=13 y (use female k)
    }
  }

  /* ── Determine KDIGO stage ─────────────────────────────────── */
  function getKDIGOStage(egfr) {
    if (egfr >= 90) {
      return { stage: 'G1', label: 'Normal/High', emphasis: 'ok' };
    } else if (egfr >= 60) {
      return { stage: 'G2', label: 'Mild', emphasis: 'warn' };
    } else if (egfr >= 45) {
      return { stage: 'G3a', label: 'Mild–Moderate', emphasis: 'warn' };
    } else if (egfr >= 30) {
      return { stage: 'G3b', label: 'Moderate–Severe', emphasis: 'risk-high' };
    } else if (egfr >= 15) {
      return { stage: 'G4', label: 'Severe', emphasis: 'risk-high' };
    } else {
      return { stage: 'G5', label: 'Kidney Failure', emphasis: 'risk-high' };
    }
  }

  /* ── Calculate eGFR ─────────────────────────────────────────── */
  function calculate() {
    if (!validateInputs()) {
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      $('#inputError').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    var height = parseFloat($('#height').value);
    var creatinine = parseFloat($('#creatinine').value);
    var useOriginal = $('#useOriginal').checked;
    var age = parseFloat($('#age').value);
    var sex = $('#sex').value;

    var egfr, formulaUsed;

    if (useOriginal) {
      var k = getOriginalSchwarzK(age, sex);
      egfr = (k * height) / creatinine;
      formulaUsed = 'Original Schwartz (k=' + k + ')';
    } else {
      egfr = (0.413 * height) / creatinine;
      formulaUsed = 'Bedside Schwartz (2009)';
    }

    egfr = Math.round(egfr * 10) / 10;

    if (window.TinyTrack) window.TinyTrack.calcUsed('egfr', { useOriginal: useOriginal });
    displayResults(egfr, height, creatinine, formulaUsed);
  }

  function displayResults(egfr, height, creatinine, formulaUsed) {
    var kdigo = getKDIGOStage(egfr);
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + kdigo.emphasis;
    banner.textContent = 'KDIGO Stage ' + kdigo.stage + ': ' + kdigo.label + ' kidney function (eGFR = ' + egfr + ' mL/min/1.73 m²)';

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + egfr + '</div>' +
        '<div class="result-label">eGFR (mL/min/1.73 m²)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + kdigo.stage + '</div>' +
        '<div class="result-label">KDIGO Stage</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-label">Formula</div>' +
        '<div class="result-detail">' + formulaUsed + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-label">Inputs</div>' +
        '<div class="result-detail">Height ' + height + ' cm, Scr ' + creatinine + ' mg/dL</div>' +
      '</div>';

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'eGFR (Schwartz)',
          guideline: 'Bedside Schwartz (2009) with KDIGO 2024 staging',
          inputs: [
            { label: 'Height', value: height + ' cm' },
            { label: 'Serum creatinine', value: creatinine + ' mg/dL' }
          ],
          outputs: [
            { label: 'eGFR', value: egfr + ' mL/min/1.73 m²', emphasis: kdigo.emphasis },
            { label: 'KDIGO stage', value: kdigo.stage + ' (' + kdigo.label + ')', emphasis: kdigo.emphasis },
            { label: 'Formula used', value: formulaUsed }
          ],
          summary: 'eGFR ' + egfr + ' mL/min/1.73 m². KDIGO Stage ' + kdigo.stage,
          references: [
            'Schwartz GJ, Muñoz A, Schneider MF, et al. New equations to estimate GFR in children with CKD. J Am Soc Nephrol. 2009;20(3):629-637.'
          ]
        };
      });
    }
  }

  /* ── Toggle original Schwartz fields ────────────────────────── */
  function setupOriginalToggle() {
    $('#useOriginal').addEventListener('change', function () {
      var fields = $('#originalFields');
      if (this.checked) {
        fields.style.display = '';
      } else {
        fields.style.display = 'none';
      }
    });
  }

  /* ── Event listeners ────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    setupOriginalToggle();

    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      $('#height').value = '';
      $('#creatinine').value = '';
      $('#useOriginal').checked = false;
      $('#age').value = '';
      $('#sex').value = '';
      $('#originalFields').style.display = 'none';
      $('#inputError').style.display = 'none';
      $('#resultsCard').style.display = 'none';
      setStale(false);
    });

    /* Allow Enter to calculate */
    ['height', 'creatinine', 'age', 'sex'].forEach(function (id) {
      var el = $('#' + id);
      if (el) {
        el.addEventListener('keypress', function (e) {
          if (e.key === 'Enter') calculate();
        });
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
