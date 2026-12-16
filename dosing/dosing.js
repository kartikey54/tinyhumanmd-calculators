/* ================================================================
   TinyHumanMD | Weight-Based Dosing Calculator
   ================================================================ */
(function () {
  'use strict';

  var dosingData = null;
  var hasResult = false;
  var $ = function (s) { return document.querySelector(s); };

  var LB_PER_KG = 2.20462;
  /* Population gate. 200 kg is the page's own #weight max (dosing/index.html);
     HTML min/max does not stop a pasted value, so it is re-checked here per
     AGENTS.md. */
  var WEIGHT_KG_MAX = 200;
  /* Below this a rounded volume printed as "0 mL", which in a dosing tool
     reads as an instruction. */
  var MIN_SHOWN_VOLUME = 0.1;

  /* Inline validation, per AGENTS.md ("Errors must be inline, never alert()"). */
  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* Changing the weight after a calculation used to leave the old doses on
     screen under the new number. Mark them stale until Calculate re-runs. */
  function markStale(on) {
    if (!hasResult) return;
    var notice = $('#staleNotice');
    if (notice) notice.hidden = !on;
    ['#weightDisplay', '#medsContainer'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.classList.toggle('is-stale', !!on);
    });
  }

  /* ── Load reference data ─────────────────────────────────── */
  fetch('../data/dosing-reference.json')
    .then(function (r) { return r.json(); })
    .then(function (d) { dosingData = d; });

  /* ── Calculate ───────────────────────────────────────────── */
  function calculate() {
    if (!dosingData) { showError('Dosing reference is still loading. Try again in a moment.'); return; }

    var weightInput = parseFloat($('#weight').value);
    var unit = $('#weightUnit').value;

    if (isNaN(weightInput) || weightInput <= 0) {
      showError('Enter a weight greater than 0.');
      return;
    }

    var weightKg = unit === 'lb' ? weightInput / LB_PER_KG : weightInput;
    weightKg = Math.round(weightKg * 100) / 100;

    if (weightKg > WEIGHT_KG_MAX) {
      showError('Enter a weight of no more than ' + WEIGHT_KG_MAX + ' kg (' +
        Math.round(WEIGHT_KG_MAX * LB_PER_KG) + ' lb).');
      return;
    }

    showError('');

    /* Display weight */
    var display = $('#weightDisplay');
    display.style.display = '';
    var lbDisplay = unit === 'kg' ? (weightKg * LB_PER_KG).toFixed(1) + ' lb' : weightInput.toFixed(1) + ' lb';
    display.textContent = 'Weight: ' + weightKg.toFixed(2) + ' kg (' + lbDisplay + ')';

    if (window.TinyTrack) window.TinyTrack.calcUsed('dosing', { weightKg: weightKg });

    /* Calculate all medications */
    var container = $('#medsContainer');
    container.style.display = '';
    $('#disclaimerCard').style.display = '';
    var actionsEl = $('#resultActions');
    if (actionsEl) actionsEl.style.display = '';

    var medRows = [];

    container.innerHTML = dosingData.medications.map(function (med) {
      var rawDose = weightKg * med.dosePerKg;
      var dose = Math.round(rawDose * 10) / 10;
      var isCapped = dose > med.maxSingleDose;
      if (isCapped) dose = med.maxSingleDose;

      /* Volume calculations */
      var volumes = (med.concentrations || []).map(function (c) {
        var vol;
        if (c.mgPerMl) {
          vol = dose / c.mgPerMl;
        } else if (c.mgPerTab) {
          vol = dose / c.mgPerTab;
        }
        return {
          label: c.label,
          volume: vol ? (Math.round(vol * 10) / 10) : null,
          tooSmall: !!vol && vol < MIN_SHOWN_VOLUME,
          unit: c.mgPerTab ? 'tab(s)' : 'mL'
        };
      });

      var anyTooSmall = volumes.some(function (v) { return v.tooSmall; });
      var volumeRows = volumes.map(function (v) {
        var text = v.volume === null ? 'N/A'
          : v.tooSmall ? '&lt;' + MIN_SHOWN_VOLUME + ' ' + v.unit
          : v.volume + ' ' + v.unit;
        return '<tr><td>' + v.label + '</td><td>' + text + '</td></tr>';
      }).join('');
      var tooSmallNote = anyTooSmall
        ? '<div class="med-notes">One or more volumes round below ' + MIN_SHOWN_VOLUME +
          ', which used to print as "0". Confirm an appropriate formulation and ' +
          'concentration with pharmacy before administration.</div>'
        : '';

      medRows.push({
        label: med.name,
        value: dose + ' ' + med.unit + ' ' + med.frequency + (isCapped ? ' (capped)' : ''),
        emphasis: isCapped ? 'warn' : null
      });

      return '<div class="med-card" id="med-' + med.id + '">' +
        '<div class="med-header">' +
          '<span class="med-name">' + med.name + '</span>' +
          '<span class="med-dose-summary">' + dose + ' ' + med.unit + ' <span class="med-freq">' + med.frequency + '</span></span>' +
        '</div>' +
        '<div class="med-body">' +
          '<div class="dose-result-row">' +
            '<span class="dose-result-label">Calculated dose (' + med.dosePerKg + ' ' + med.unit + '/kg)</span>' +
            '<span class="dose-result-value' + (isCapped ? ' is-capped' : '') + '">' + dose + ' ' + med.unit +
              (isCapped ? ' (capped at max ' + med.maxSingleDose + ' ' + med.unit + ')' : '') +
            '</span>' +
          '</div>' +
          '<div class="dose-result-row">' +
            '<span class="dose-result-label">Max single dose</span>' +
            '<span class="dose-result-value">' + med.maxSingleDose + ' ' + med.unit + '</span>' +
          '</div>' +
          '<div class="dose-result-row">' +
            '<span class="dose-result-label">Max daily dose</span>' +
            '<span class="dose-result-value">' + med.maxDailyDose + ' ' + med.maxDailyUnit + ' (absolute max: ' + med.maxDailyAbsolute + ' ' + med.unit + '/day)</span>' +
          '</div>' +
          '<div class="dose-result-row">' +
            '<span class="dose-result-label">Route</span>' +
            '<span class="dose-result-value">' + med.route + '</span>' +
          '</div>' +
          (med.minAge ? '<div class="dose-result-row"><span class="dose-result-label">Minimum age</span><span class="dose-result-value">' + med.minAge + '</span></div>' : '') +
          (volumes.length ? '<table class="volume-table"><thead><tr><th>Formulation</th><th>Volume per dose</th></tr></thead><tbody>' + volumeRows + '</tbody></table>' : '') +
          tooSmallNote +
          (med.notes ? '<div class="med-notes">' + med.notes + '</div>' : '') +
        '</div>' +
      '</div>';
    }).join('');

    hasResult = true;
    markStale(false);
    highlightPendingMed();

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Pediatric Dosing',
          guideline: 'Weight-based dosing with max-dose caps',
          inputs: [
            { label: 'Weight', value: weightKg.toFixed(2) + ' kg (' + (unit === 'kg' ? (weightKg * LB_PER_KG).toFixed(1) + ' lb' : weightInput.toFixed(1) + ' lb') + ')' }
          ],
          outputs: medRows,
          summary: 'For clinical decision support only. Verify each dose with an up-to-date drug reference, check for allergies and contraindications, and confirm with pharmacy before administration. Adjust for renal/hepatic impairment.',
          references: [
            'Lexicomp / Pediatric Drug Information; Harriet Lane Handbook (current edition).'
          ]
        };
      });
    }
  }

  /* Highlight + scroll to a medication requested via ?med= (e.g. a deep link
     from the Rx tab). Runs after results render. */
  function pendingMedId() {
    try { return new URLSearchParams(location.search).get('med') || ''; } catch (e) { return ''; }
  }
  function highlightPendingMed() {
    var id = pendingMedId();
    if (!id) return;
    var card = document.getElementById('med-' + id.replace(/[^a-z0-9-]/gi, ''));
    if (!card) return;
    card.classList.add('med-highlight');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ── Events ──────────────────────────────────────────────── */
  function init() {
    $('#calcBtn').addEventListener('click', calculate);
    $('#weight').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') calculate();
    });
    $('#weight').addEventListener('input', function () { markStale(true); });

    /* Flipping kg <-> lb left the entered number alone, so the form said "lb"
       while every dose on screen was still the kg answer. Convert the value in
       place and re-run, which keeps the number and the unit consistent. */
    var unitSel = $('#weightUnit');
    var lastUnit = unitSel ? unitSel.value : 'kg';
    if (unitSel) {
      unitSel.addEventListener('change', function () {
        var el = $('#weight');
        var v = parseFloat(el.value);
        if (!isNaN(v) && v > 0 && unitSel.value !== lastUnit) {
          var converted = unitSel.value === 'lb' ? v * LB_PER_KG : v / LB_PER_KG;
          el.value = String(Math.round(converted * 100) / 100);
        }
        lastUnit = unitSel.value;
        if (hasResult) calculate(); else markStale(true);
      });
    }
    // If arriving from an Rx drug page, nudge the user to enter a weight.
    if (pendingMedId()) {
      var w = $('#weight');
      if (w) { w.focus(); w.setAttribute('placeholder', 'Enter weight, then Calculate'); }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
