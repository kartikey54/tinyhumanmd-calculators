/* ================================================================
   TinyHumanMD | IV Maintenance Fluids Calculator (Holliday-Segar + AAP 2018)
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

  /* ── Holliday-Segar 4-2-1 maintenance calculation ────────────── */
  function calculateMaintenance(weightKg) {
    var hourlyMl = 0;

    if (weightKg <= 10) {
      hourlyMl = weightKg * 4;
    } else if (weightKg <= 20) {
      hourlyMl = (10 * 4) + ((weightKg - 10) * 2);
    } else {
      hourlyMl = (10 * 4) + (10 * 2) + ((weightKg - 20) * 1);
    }

    var dailyMl = hourlyMl * 24;
    var isCapExceeded = hourlyMl > 125;

    return {
      hourly: hourlyMl,
      daily: dailyMl,
      capExceeded: isCapExceeded,
      cappedHourly: Math.min(hourlyMl, 125),
      cappedDaily: Math.min(dailyMl, 3000)
    };
  }

  /* ── Dehydration deficit calculation ────────────────────────── */
  function calculateDeficit(weightKg, dehydrationPercent) {
    if (dehydrationPercent === 0) return { total: 0, first8hr: 0, next16hr: 0 };

    var deficitMl = weightKg * dehydrationPercent * 10;
    return {
      total: deficitMl,
      first8hr: deficitMl / 2,
      next16hr: deficitMl / 2
    };
  }

  /* ── Bolus recommendation ──────────────────────────────────── */
  function calculateBolus(weightKg) {
    return weightKg * 20;
  }

  /* ── Validate inputs ───────────────────────────────────────── */
  function validate() {
    var weightVal = $('#weight').value.trim();

    if (!weightVal) {
      showValidationError('weight', 'Please enter weight');
      return false;
    }

    var weight = parseFloat(weightVal);
    if (isNaN(weight) || weight < 0.5 || weight > 150) {
      showValidationError('weight', 'Weight must be 0.5–150 kg');
      return false;
    }

    clearValidationErrors();
    return true;
  }

  /* Errors go into the stable #formErrors slot in the markup, which
     already carries role="alert" aria-live="polite" per AGENTS.md. The
     old code created a bare <span> at runtime with neither attribute. */
  function showValidationError(fieldId, message) {
    var el = $('#' + fieldId);
    el.classList.add('input-error');
    var slot = $('#formErrors');
    slot.textContent = message;
    slot.style.display = '';
  }

  function clearValidationErrors() {
    document.querySelectorAll('.input-error').forEach(function (el) {
      el.classList.remove('input-error');
    });
    var slot = $('#formErrors');
    slot.textContent = '';
    slot.style.display = 'none';
  }

  /* ── Calculate ──────────────────────────────────────────────– */
  function calculate() {
    if (!validate()) {
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      $('#formErrors').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    var weight = parseFloat($('#weight').value);
    var dehydrationLevel = document.querySelector('input[name="dehydration"]:checked').value;
    var hasShock = $('#shock').checked;

    var dehydrationMap = { none: 0, mild: 5, moderate: 10, severe: 15 };
    var dehydrationPercent = dehydrationMap[dehydrationLevel] || 0;

    var maintenance = calculateMaintenance(weight);
    var deficit = calculateDeficit(weight, dehydrationPercent);
    var bolus = hasShock ? calculateBolus(weight) : 0;

    if (window.TinyTrack) window.TinyTrack.calcUsed('fluids', {
      weight: weight,
      dehydration: dehydrationLevel,
      hasShock: hasShock
    });

    displayResults(weight, maintenance, deficit, dehydrationLevel, dehydrationPercent, hasShock, bolus);
  }

  function displayResults(weight, maintenance, deficit, dehydrationLevel, dehydrationPercent, hasShock, bolus) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    /* Determine banner level */
    var bannerLevel = 'level-ok';
    var bannerText = 'Calculations complete';
    if (maintenance.capExceeded) {
      bannerLevel = 'level-warn';
      bannerText = 'ADULT CAP EXCEEDED. Maintenance limited to 125 ml/hr (3000 ml/day)';
    }

    var banner = $('#resultsBanner');
    banner.className = 'risk-banner ' + bannerLevel;
    banner.textContent = bannerText;

    /* Build results grid */
    var grid = $('#resultsGrid');
    var html = '';

    /* Maintenance section */
    html += '<div style="grid-column:1/-1; border-bottom:1px solid var(--c-border-light); padding-bottom:var(--s-4); margin-bottom:var(--s-4);">';
    html += '<h4 style="font-size:var(--text-sm); font-weight:600; color:var(--c-text-secondary); margin-bottom:var(--s-3);">Maintenance (4-2-1 Rule)</h4>';
    html += '<div class="result-grid-inner">';
    if (maintenance.capExceeded) {
      html += '<div class="result-item">';
      html += '<div class="result-value">' + maintenance.hourly.toFixed(0) + '</div>';
      html += '<div class="result-label" style="font-size:var(--text-xs); color:var(--c-text-tertiary);">Calculated Hourly (exceeded)</div>';
      html += '</div>';
      html += '<div class="result-item" style="background:rgba(217, 119, 6, 0.1); border-radius:var(--r-sm); padding:var(--s-3);">';
      html += '<div class="result-value" style="color:#d97706;">125</div>';
      html += '<div class="result-label">Hourly (capped)</div>';
      html += '</div>';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + maintenance.cappedDaily.toFixed(0) + '</div>';
      html += '<div class="result-label">24-hr (capped)</div>';
      html += '</div>';
    } else {
      html += '<div class="result-item">';
      html += '<div class="result-value">' + maintenance.hourly.toFixed(1) + '</div>';
      html += '<div class="result-label">Hourly Maintenance (ml/hr)</div>';
      html += '</div>';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + maintenance.daily.toFixed(0) + '</div>';
      html += '<div class="result-label">24-hr Maintenance (ml)</div>';
      html += '</div>';
    }
    html += '</div>';
    html += '</div>';

    /* Deficit section (if present) */
    if (dehydrationPercent > 0) {
      html += '<div style="grid-column:1/-1; border-bottom:1px solid var(--c-border-light); padding-bottom:var(--s-4); margin-bottom:var(--s-4);">';
      html += '<h4 style="font-size:var(--text-sm); font-weight:600; color:var(--c-text-secondary); margin-bottom:var(--s-3);">Dehydration Deficit (' + dehydrationPercent + '%)</h4>';
      html += '<div class="result-grid-inner">';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + deficit.total.toFixed(0) + '</div>';
      html += '<div class="result-label">Total Deficit (ml)</div>';
      html += '</div>';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + (deficit.first8hr / 8).toFixed(1) + '</div>';
      html += '<div class="result-label">First 8 hr Rate (ml/hr)</div>';
      html += '<div class="result-note" style="font-size:var(--text-xs); color:var(--c-text-tertiary); margin-top:var(--s-1);">½ deficit: ' + deficit.first8hr.toFixed(0) + ' ml</div>';
      html += '</div>';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + (deficit.next16hr / 16).toFixed(1) + '</div>';
      html += '<div class="result-label">Next 16 hr Rate (ml/hr)</div>';
      html += '<div class="result-note" style="font-size:var(--text-xs); color:var(--c-text-tertiary); margin-top:var(--s-1);">½ deficit: ' + deficit.next16hr.toFixed(0) + ' ml</div>';
      html += '</div>';
      html += '</div>';
      html += '</div>';

      /* Combined rates */
      html += '<div style="grid-column:1/-1;">';
      html += '<h4 style="font-size:var(--text-sm); font-weight:600; color:var(--c-text-secondary); margin-bottom:var(--s-3);">Total IV Rate (Maintenance + Deficit)</h4>';
      html += '<div class="result-grid-inner">';
      var mainHourly = maintenance.capExceeded ? maintenance.cappedHourly : maintenance.hourly;
      var totalFirst8 = mainHourly + (deficit.first8hr / 8);
      var totalNext16 = mainHourly + (deficit.next16hr / 16);
      html += '<div class="result-item">';
      html += '<div class="result-value">' + totalFirst8.toFixed(1) + '</div>';
      html += '<div class="result-label">First 8 hours (ml/hr)</div>';
      html += '</div>';
      html += '<div class="result-item">';
      html += '<div class="result-value">' + totalNext16.toFixed(1) + '</div>';
      html += '<div class="result-label">Next 16 hours (ml/hr)</div>';
      html += '</div>';
      html += '</div>';
      html += '</div>';
    }

    grid.innerHTML = html;

    /* Bolus note */
    if (hasShock) {
      var bolusNote = $('#bolusNote');
      bolusNote.style.display = '';
      $('#bolusText').textContent = bolus.toFixed(0) + ' ml of isotonic fluid (NS/LR) over 15-30 minutes. Reassess perfusion after bolus before starting deficit replacement.';
    } else {
      $('#bolusNote').style.display = 'none';
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var outputs = [];
        if (maintenance.capExceeded) {
          outputs.push({ label: 'Hourly maintenance (calculated)', value: maintenance.hourly.toFixed(1) + ' ml/hr' });
          outputs.push({ label: 'Hourly maintenance (adult cap)', value: '125 ml/hr', emphasis: 'warn' });
          outputs.push({ label: '24-hr maintenance (capped)', value: '3000 ml' });
        } else {
          outputs.push({ label: 'Hourly maintenance', value: maintenance.hourly.toFixed(1) + ' ml/hr' });
          outputs.push({ label: '24-hr maintenance', value: maintenance.daily.toFixed(0) + ' ml' });
        }
        if (dehydrationPercent > 0) {
          outputs.push({ label: 'Dehydration severity', value: dehydrationLevel + ' (' + dehydrationPercent + '%)' });
          outputs.push({ label: 'Total deficit', value: deficit.total.toFixed(0) + ' ml' });
          outputs.push({ label: 'First 8 hr rate', value: (mainHourly + deficit.first8hr / 8).toFixed(1) + ' ml/hr' });
          outputs.push({ label: 'Next 16 hr rate', value: (mainHourly + deficit.next16hr / 16).toFixed(1) + ' ml/hr' });
        }
        if (hasShock) {
          outputs.push({ label: 'Bolus recommendation', value: bolus.toFixed(0) + ' ml isotonic (NS/LR)', emphasis: 'risk-high' });
        }

        return {
          calculator: 'IV Maintenance Fluids (Holliday-Segar 4-2-1)',
          guideline: 'Holliday-Segar 1957 + AAP 2018',
          inputs: [
            { label: 'Weight', value: weight.toFixed(1) + ' kg' },
            { label: 'Dehydration', value: dehydrationLevel + (dehydrationPercent > 0 ? ' (' + dehydrationPercent + '%)' : '') },
            { label: 'Shock present', value: hasShock ? 'Yes' : 'No' }
          ],
          outputs: outputs,
          summary: 'See above for maintenance, deficit replacement, and rates.',
          references: [
            'Holliday MA, Segar WE. The maintenance need for water in parenteral fluid therapy. Pediatrics. 1957;19(5):823-832.',
            'Feld LG, Corey H, Mattoo TK, et al. Maintenance intravenous fluids in children. Pediatrics. 2018;142(6):e20183083.'
          ]
        };
      });
    }
  }

  /* ── Event listeners ────────────────────────────────────────– */
  function init() {
    watchInputsForStale();
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      $('#weight').value = '';
      document.querySelector('input[name="dehydration"][value="none"]').checked = true;
      $('#shock').checked = false;
      $('#resultsCard').style.display = 'none';
      setStale(false);
      clearValidationErrors();
    });

    /* Allow Enter key to calculate */
    $('#weight').addEventListener('keypress', function (e) {
      if (e.key === 'Enter') calculate();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
