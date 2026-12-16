/* ================================================================
   TinyHumanMD | Coma Scales: Pediatric GCS + FOUR Score Calculator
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

  /* ── Mode management ────────────────────────────────────────── */
  var currentMode = 'gcs'; // 'gcs' or 'four'
  var ageGroup = 'verbal'; // 'preverbal' or 'verbal' for GCS

  function setMode(mode) {
    currentMode = mode;
    /* Scope to the panels only. `data-mode` also sits on the two toggle
       buttons (index.html), so an unscoped `[data-mode]` query used to
       hide the inactive tab button along with the inactive panel,
       permanently trapping the user in FOUR mode. */
    $$('.tool-card[data-mode]').forEach(function (el) {
      el.style.display = el.getAttribute('data-mode') === mode ? '' : 'none';
    });
    $$('.toggle-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
    });
    $('#resultsCard').style.display = 'none';
    setStale(false);
    /* A GCS error must not linger above the FOUR form (and vice versa). */
    $('#gcsError').style.display = 'none';
    $('#fourError').style.display = 'none';
  }

  function setAgeGroup(age) {
    ageGroup = age;
    var preverbDiv = $('#verbalPreverbal');
    var verbDiv = $('#verbalVerbal');
    if (age === 'preverbal') {
      preverbDiv.style.display = '';
      verbDiv.style.display = 'none';
      $('#gcsVerbalPre').setAttribute('required', '');
      $('#gcsVerbalVerb').removeAttribute('required');
    } else {
      preverbDiv.style.display = 'none';
      verbDiv.style.display = '';
      $('#gcsVerbalVerb').setAttribute('required', '');
      $('#gcsVerbalPre').removeAttribute('required');
    }
    $$('[data-age]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-age') === age);
    });
  }

  /* ── GCS Calculation ────────────────────────────────────────── */
  function calculateGCS() {
    var eye = parseInt($('#gcsEye').value);
    var motor = parseInt($('#gcsMotor').value);
    var verbal = ageGroup === 'preverbal'
      ? parseInt($('#gcsVerbalPre').value)
      : parseInt($('#gcsVerbalVerb').value);

    if (isNaN(eye) || isNaN(motor) || isNaN(verbal)) {
      var gcsErrorEl = document.getElementById('gcsError');
      gcsErrorEl.textContent = 'Please select all components.';
      gcsErrorEl.style.display = '';
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      gcsErrorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    var total = eye + motor + verbal;

    document.getElementById('gcsError').style.display = 'none';

    if (window.TinyTrack) window.TinyTrack.calcUsed('gcs', { total: total, ageGroup: ageGroup });

    displayGCSResult(total, eye, motor, verbal);
  }

  function displayGCSResult(total, eye, motor, verbal) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var level, message;
    if (total >= 13) {
      level = 'ok';
      message = 'MILD. Score ' + total + ' (13–15)';
    } else if (total >= 9) {
      level = 'warn';
      message = 'MODERATE. Score ' + total + ' (9–12)';
    } else {
      level = 'risk-high';
      message = 'SEVERE. Score ' + total + ' (≤8). Consider intubation';
    }

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + level;
    banner.textContent = message;

    var grid = $('#resultsGrid');
    var verbDesc = ageGroup === 'preverbal' ? 'Vocal/Behavioral' : 'Verbal';
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + total + '</div>' +
        '<div class="result-label">Total GCS</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + eye + '</div>' +
        '<div class="result-label">Eye Opening</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + verbal + '</div>' +
        '<div class="result-label">' + verbDesc + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + motor + '</div>' +
        '<div class="result-label">Motor</div>' +
      '</div>';

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var emphasis = level === 'risk-high' ? 'risk-high' : level === 'warn' ? 'warn' : 'ok';
        return {
          calculator: 'Pediatric Glasgow Coma Scale',
          guideline: 'Holmes JF et al. Acad Emerg Med 2005',
          inputs: [
            { label: 'Age group', value: ageGroup === 'preverbal' ? 'Pre-verbal (<2 years)' : '≥2 years' },
            { label: 'Eye opening', value: eye },
            { label: verbDesc, value: verbal },
            { label: 'Motor', value: motor }
          ],
          outputs: [
            { label: 'Total GCS', value: total, emphasis: emphasis },
            { label: 'Severity', value: message, emphasis: emphasis }
          ],
          summary: message,
          references: [
            'Holmes JF, Palchak MJ, MacApline D, et al. Performance of the pediatric Glasgow Coma Scale score in the evaluation of children with blunt head trauma. Acad Emerg Med. 2005;12(9):814-819.'
          ]
        };
      });
    }
  }

  /* ── FOUR Score Calculation ────────────────────────────────── */
  function calculateFOUR() {
    var eye = parseInt($('#fourEye').value);
    var motor = parseInt($('#fourMotor').value);
    var brainstem = parseInt($('#fourBrainstem').value);
    var respiration = parseInt($('#fourRespiration').value);

    if (isNaN(eye) || isNaN(motor) || isNaN(brainstem) || isNaN(respiration)) {
      var fourErrorEl = document.getElementById('fourError');
      fourErrorEl.textContent = 'Please select all four components.';
      fourErrorEl.style.display = '';
      /* A validation error must never leave the previous result on screen. */
      $('#resultsCard').style.display = 'none';
      setStale(false);
      fourErrorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    var total = eye + motor + brainstem + respiration;

    document.getElementById('fourError').style.display = 'none';

    if (window.TinyTrack) window.TinyTrack.calcUsed('four', { total: total });

    displayFOURResult(total, eye, motor, brainstem, respiration);
  }

  function displayFOURResult(total, eye, motor, brainstem, respiration) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var level, message;
    if (total >= 13) {
      level = 'ok';
      message = 'MINIMAL IMPAIRMENT. Score ' + total + ' (13–16)';
    } else if (total >= 9) {
      level = 'warn';
      message = 'MODERATE. Score ' + total + ' (9–12)';
    } else if (total >= 5) {
      level = 'risk-high';
      message = 'SEVERE. Score ' + total + ' (5–8)';
    } else {
      level = 'critical';
      message = 'HIGHLY PREDICTIVE OF MORTALITY. Score ' + total + ' (0–4)';
    }

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + level;
    banner.textContent = message;

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + total + '</div>' +
        '<div class="result-label">Total FOUR Score</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + eye + '</div>' +
        '<div class="result-label">Eye (E)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + motor + '</div>' +
        '<div class="result-label">Motor (M)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + brainstem + '</div>' +
        '<div class="result-label">Brainstem (B)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + respiration + '</div>' +
        '<div class="result-label">Respiration (R)</div>' +
      '</div>';

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var emphasis = total <= 4 ? 'risk-high'
                     : total < 5 ? 'risk-high'
                     : total < 9 ? 'risk-high'
                     : total < 13 ? 'warn'
                     : 'ok';
        return {
          calculator: 'FOUR Score',
          guideline: 'Wijdicks EFM et al. Ann Neurol 2005',
          inputs: [
            { label: 'Eye (E)', value: eye },
            { label: 'Motor (M)', value: motor },
            { label: 'Brainstem (B)', value: brainstem },
            { label: 'Respiration (R)', value: respiration }
          ],
          outputs: [
            { label: 'Total FOUR Score', value: total, emphasis: emphasis },
            { label: 'Severity', value: message, emphasis: emphasis }
          ],
          summary: message,
          references: [
            'Wijdicks EFM, Bamlet WR, Maramattom BV, Manno EM, McClelland RL. Validation of a new coma scale: the FOUR score. Ann Neurol. 2005;58(4):585-593.'
          ]
        };
      });
    }
  }

  /* ── Event listeners ────────────────────────────────────────– */
  function init() {
    watchInputsForStale();
    /* Mode toggle */
    $$('.toggle-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        if (mode) setMode(mode);
      });
    });

    /* Age group toggle (GCS only) */
    $$('[data-age]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var age = btn.getAttribute('data-age');
        setAgeGroup(age);
      });
    });

    /* GCS Calculate & Clear */
    $('#gcsCalcBtn').addEventListener('click', calculateGCS);
    $('#gcsClearBtn').addEventListener('click', function () {
      $('#gcsEye').value = '';
      $('#gcsVerbalPre').value = '';
      $('#gcsVerbalVerb').value = '';
      $('#gcsMotor').value = '';
      $('#resultsCard').style.display = 'none';
      setAgeGroup('verbal');
    });

    /* FOUR Calculate & Clear */
    $('#fourCalcBtn').addEventListener('click', calculateFOUR);
    $('#fourClearBtn').addEventListener('click', function () {
      $('#fourEye').value = '';
      $('#fourMotor').value = '';
      $('#fourBrainstem').value = '';
      $('#fourRespiration').value = '';
      $('#resultsCard').style.display = 'none';
    });

    /* FAQ accordion is owned by shared/seo.js (.is-open on .faq-item).
       The old page-local maxHeight handler measured scrollHeight while
       the answer was still display:none, pinning max-height to 0px and
       leaving the answer invisible once shared/seo.js opened it. */

    setAgeGroup('verbal');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
