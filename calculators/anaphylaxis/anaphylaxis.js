/* ================================================================
   TinyHumanMD | Anaphylaxis Epinephrine + Broselow Calculator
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

  /* ── Broselow zones (length cm -> weight kg, color) ──────────────
     Bands and centroid weights are the ones listed in
     calculators/_pending/clinical-specs.md §4B (Lubitz DS et al,
     Ann Emerg Med 1988;17(6):576-581): 50–58, 59–66, 67–74, 75–84,
     85–95, 96–107, 108–121, 122–133, 134–143, 144–155 cm.

     Those integer `max` values leave a 1 cm dead zone at every
     boundary (58.5, 66.5, 74.5, 84.5, 95.5, 107.5, 121.5, 133.5,
     143.5 cm), and a tape measurement is routinely fractional. The
     spec is silent on fractional lengths, so the lookup below treats
     each band as [min, next band's min) — i.e. every band's effective
     maximum is the next band's inclusive lower bound — with the last
     band running to the 155 cm input ceiling. `max` is retained as the
     published integer bound for reference. */
  var broselow = [
    { min: 50, max: 58, midpoint: 54, weight: 3, color: '#9ca3af', label: 'Grey' },
    { min: 59, max: 66, midpoint: 62.5, weight: 4.5, color: '#fbcfe8', label: 'Pink' },
    { min: 67, max: 74, midpoint: 70.5, weight: 6.5, color: '#fca5a5', label: 'Red' },
    { min: 75, max: 84, midpoint: 79.5, weight: 8.5, color: '#ddd6fe', label: 'Purple' },
    { min: 85, max: 95, midpoint: 90, weight: 10.5, color: '#fef3c7', label: 'Yellow' },
    { min: 96, max: 107, midpoint: 101.5, weight: 13, color: '#f9fafb', label: 'White' },
    { min: 108, max: 121, midpoint: 114.5, weight: 16.5, color: '#bfdbfe', label: 'Blue' },
    { min: 122, max: 133, midpoint: 127.5, weight: 20.5, color: '#fed7aa', label: 'Orange' },
    { min: 134, max: 143, midpoint: 138.5, weight: 26, color: '#bbf7d0', label: 'Green' },
    { min: 144, max: 155, midpoint: 149.5, weight: 33, color: '#a7f3d0', label: 'Green-ext' }
  ];

  /* ── Auto-injector recommendation by weight ────────────────────
     US labeling bands per clinical-specs.md §4A. `headline` is the
     short value for the 24 px .result-value slot; `rec` is the full
     sentence, which used to be rendered in that slot and wrapped to
     three lines. It now goes in .result-detail and into the PDF. */
  var AUTO_INJECTORS = [
    { under: 7.5,      headline: 'Ampule',  rec: 'Ampule preferred (auto-injector dose may exceed 0.01 mg/kg target)' },
    { under: 15,       headline: '0.1 mg',  rec: '0.1 mg auto-injector (Auvi-Q 0.1 mg or use ampule)' },
    { under: 30,       headline: '0.15 mg', rec: '0.15 mg auto-injector (EpiPen Jr / Auvi-Q 0.15 mg)' },
    { under: Infinity, headline: '0.3 mg',  rec: '0.3 mg auto-injector (EpiPen / Auvi-Q 0.3 mg)' }
  ];

  function getAutoInjector(weight) {
    for (var i = 0; i < AUTO_INJECTORS.length; i++) {
      if (weight < AUTO_INJECTORS[i].under) return AUTO_INJECTORS[i];
    }
    return AUTO_INJECTORS[AUTO_INJECTORS.length - 1];
  }

  function getAutoInjectorRec(weight) {
    return getAutoInjector(weight).rec;
  }

  /* ── Calculate epinephrine dose ────────────────────────────────── */
  function calculateEpinephrine() {
    var weight = parseFloat($('#weight').value);
    var weightError = $('#weightError');
    if (isNaN(weight) || weight < 1 || weight > 150) {
      weightError.textContent = 'Please enter weight between 1 and 150 kg.';
      /* A validation error must never leave the previous dose on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      weightError.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    weightError.textContent = '';

    var dose = 0.01 * weight;
    var dosePedMax = 0.3; // Pediatric max single IM dose (Sicherer & Simons 2017)

    // Headline dose never exceeds the 0.3 mg pediatric max; the raw
    // 0.01 mg/kg value is surfaced separately when it exceeds the cap.
    var displayDose = Math.min(dose, dosePedMax);
    var displayVolume = displayDose;

    if (window.TinyTrack) window.TinyTrack.calcUsed('anaphylaxis-epi', { weight: weight });

    displayEpiResults(weight, displayDose, displayVolume, dose, dosePedMax);
  }

  function displayEpiResults(weight, displayDose, displayVolume, uncappedDose, dosePedMax) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var injector = getAutoInjector(weight);
    var injectorRec = injector.rec;

    /* Risk banner (AGENTS.md .risk-banner.level-*). Anaphylaxis is a
       time-critical emergency, so the epinephrine path is risk-high. */
    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-risk-high';
    banner.textContent = 'ANAPHYLAXIS. Give epinephrine ' + displayDose.toFixed(2) +
      ' mg IM (' + displayVolume.toFixed(2) + ' ml of 1:1000) into the mid-outer thigh now';

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + weight.toFixed(1) + ' kg</div>' +
        '<div class="result-label">Weight</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + displayDose.toFixed(2) + ' mg</div>' +
        '<div class="result-label">IM Epinephrine (0.01 mg/kg, max 0.3 mg)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + displayVolume.toFixed(2) + ' ml</div>' +
        '<div class="result-label">Volume (1:1000)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + injector.headline + '</div>' +
        '<div class="result-label">Recommended Auto-Injector</div>' +
        '<div class="result-detail">' + injectorRec + '</div>' +
      '</div>';

    var noteHtml = '';
    if (uncappedDose > dosePedMax) {
      noteHtml += '<strong>Dose capped at the 0.3 mg pediatric maximum single dose</strong> ' +
        '(weight-based 0.01 mg/kg = ' + uncappedDose.toFixed(2) + ' mg). ' +
        'Adolescents/adults may receive up to 0.5 mg per dose per clinician judgment. ';
    }
    noteHtml += 'Repeat IM every 5–15 min if no improvement. Lay supine with legs elevated after injection.';

    $('#resultNote').innerHTML = noteHtml;

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      $('#downloadPdfBtn').hidden = false;
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Anaphylaxis Epinephrine Dosing',
          guideline: 'Sicherer & Simons, Pediatrics 2017',
          inputs: [
            { label: 'Weight', value: weight.toFixed(1) + ' kg' }
          ],
          outputs: [
            { label: 'IM Epinephrine dose (0.01 mg/kg, max 0.3 mg)', value: displayDose.toFixed(2) + ' mg' },
            { label: 'Volume of 1:1000', value: displayVolume.toFixed(2) + ' ml' },
            { label: 'Recommended auto-injector', value: injectorRec },
            { label: 'Repeat interval', value: '5–15 min if no improvement' }
          ],
          summary: 'IM Epinephrine ' + displayDose.toFixed(2) + ' mg. ' + injectorRec,
          references: [
            'Sicherer SH, Simons FER. Epinephrine for first-aid management of anaphylaxis. Pediatrics. 2017;139(3):e20164006.'
          ]
        };
      });
    }
  }

  /* ── Calculate Broselow weight ──────────────────────────────────── */
  function calculateBroselow() {
    var length = parseFloat($('#length').value);
    var lengthError = $('#lengthError');
    if (isNaN(length) || length < 50 || length > 155) {
      lengthError.textContent = 'Please enter length between 50 and 155 cm.';
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      lengthError.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    lengthError.textContent = '';

    // Contiguous lookup: [min, next band's min). See the broselow[] note.
    var zone = null;
    for (var i = 0; i < broselow.length; i++) {
      var upper = broselow[i + 1] ? broselow[i + 1].min : Infinity;
      if (length >= broselow[i].min && length < upper) {
        zone = broselow[i];
        break;
      }
    }

    if (!zone) {
      lengthError.textContent = 'Could not find zone for this length.';
      $('#resultsCard').style.display = 'none';
      setStale(false);
      lengthError.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    lengthError.textContent = '';

    if (window.TinyTrack) window.TinyTrack.calcUsed('anaphylaxis-broselow', { length: length });

    displayBroselowResults(length, zone);
  }

  function displayBroselowResults(length, zone) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var injector = getAutoInjector(zone.weight);
    var injectorRec = injector.rec;

    /* Risk banner (AGENTS.md .risk-banner.level-*). A length-based
       estimate is an approximation, so this path is level-warn. */
    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-warn';
    banner.textContent = 'ESTIMATE ONLY. Broselow ' + zone.label + ' zone, ~' +
      zone.weight.toFixed(1) + ' kg. Use a measured weight when one is available';

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + length + ' cm</div>' +
        '<div class="result-label">Length</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value" style="color:' + zone.color + '">■</div>' +
        '<div class="result-label">Broselow Zone: ' + zone.label + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + zone.weight.toFixed(1) + ' kg</div>' +
        '<div class="result-label">Estimated Weight (Centroid)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + injector.headline + '</div>' +
        '<div class="result-label">Recommended Auto-Injector</div>' +
        '<div class="result-detail">' + injectorRec + '</div>' +
      '</div>';

    var noteHtml = '<strong>Broselow limitation:</strong> Underestimates weight in older obese children. ';
    noteHtml += 'Use measured weight when available.';

    $('#resultNote').innerHTML = noteHtml;

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      $('#downloadPdfBtn').hidden = false;
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Broselow Length-to-Weight Estimation',
          guideline: 'Broselow Tape (Lubitz et al., Ann Emerg Med 1988)',
          inputs: [
            { label: 'Length/Height', value: length + ' cm' }
          ],
          outputs: [
            { label: 'Broselow zone', value: zone.label + ' (color: ' + zone.color + ')' },
            { label: 'Estimated weight (centroid)', value: zone.weight.toFixed(1) + ' kg' },
            { label: 'Recommended auto-injector', value: injectorRec }
          ],
          summary: 'Broselow zone ' + zone.label + ', estimated ' + zone.weight.toFixed(1) + ' kg',
          references: [
            'Lubitz DS, Seidel JS, Chameides L, et al. A rapid method for estimating weight and resuscitation drug dosages from length in the pediatric age group. Ann Emerg Med. 1988;17(6):576-581.'
          ]
        };
      });
    }
  }

  /* ── Mode switching ──────────────────────────────────────────────── */
  function initModeTabs() {
    $$('.mode-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        $$('.mode-tab').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        $$('.mode-panel').forEach(function (p) { p.style.display = 'none'; });
        $('#mode-' + mode).style.display = '';
        $('#resultsCard').style.display = 'none';
        setStale(false);
        $('#downloadPdfBtn').hidden = true;
      });
    });
  }

  /* ── Event listeners ──────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    initModeTabs();

    $('#calcEpiBtn').addEventListener('click', calculateEpinephrine);
    $('#clearEpiBtn').addEventListener('click', function () {
      $('#weight').value = '';
      $('#weightError').textContent = '';
      $('#resultsCard').style.display = 'none';
      setStale(false);
      $('#downloadPdfBtn').hidden = true;
    });

    $('#weight').addEventListener('input', function () {
      $('#weightError').textContent = '';
    });

    $('#calcBroBtn').addEventListener('click', calculateBroselow);
    $('#clearBroBtn').addEventListener('click', function () {
      $('#length').value = '';
      $('#lengthError').textContent = '';
      $('#resultsCard').style.display = 'none';
      setStale(false);
      $('#downloadPdfBtn').hidden = true;
    });

    $('#length').addEventListener('input', function () {
      $('#lengthError').textContent = '';
    });

    // Allow Enter to calculate
    $('#weight').addEventListener('keypress', function (e) {
      if (e.key === 'Enter') calculateEpinephrine();
    });
    $('#length').addEventListener('keypress', function (e) {
      if (e.key === 'Enter') calculateBroselow();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
