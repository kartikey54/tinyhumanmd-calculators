/* ================================================================
   TinyHumanMD | Westley Croup + PRAM Asthma Severity Calculator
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

  /* ── Scoring data ───────────────────────────────────────────── */
  var scoringRules = {
    westley: {
      bands: [
        { min: 0, max: 2, level: 'ok', label: 'Mild', message: 'Mild croup. Continue observation' },
        { min: 3, max: 7, level: 'warn', label: 'Moderate', message: 'Moderate croup. Monitor closely' },
        { min: 8, max: 11, level: 'risk-high', label: 'Severe', message: 'Severe croup. Consider intervention' },
        { min: 12, max: 17, level: 'risk-high', label: 'Impending Respiratory Failure', message: 'Impending respiratory failure. Immediate intervention required' }
      ]
    },
    pram: {
      bands: [
        { min: 0, max: 3, level: 'ok', label: 'Mild', message: 'Mild asthma exacerbation. Continue observation' },
        { min: 4, max: 7, level: 'warn', label: 'Moderate', message: 'Moderate asthma exacerbation. Monitor closely' },
        { min: 8, max: 12, level: 'risk-high', label: 'Severe', message: 'Severe asthma exacerbation. Consider intervention' }
      ]
    }
  };

  /* ── Required items per mode ─────────────────────────────────
     Both scores are 5-item instruments (clinical-specs.md §5). An
     unselected item is NOT a zero: an empty form used to render
     "Mild croup. Continue observation", so every item is required. */
  var REQUIRED = {
    westley: [
      { name: 'westley-stridor',     label: 'Inspiratory stridor' },
      { name: 'westley-retractions', label: 'Retractions' },
      { name: 'westley-air-entry',   label: 'Air entry' },
      { name: 'westley-cyanosis',    label: 'Cyanosis' },
      { name: 'westley-loc',         label: 'Level of consciousness' }
    ],
    pram: [
      { name: 'pram-suprasternal', label: 'Suprasternal retractions' },
      { name: 'pram-scalene',      label: 'Scalene retractions' },
      { name: 'pram-air-entry',    label: 'Air entry' },
      { name: 'pram-wheezing',     label: 'Wheezing' },
      { name: 'pram-o2sat',        label: 'Oxygen saturation' }
    ]
  };

  /* ── Validate ──────────────────────────────────────────────── */
  function validate(mode) {
    return REQUIRED[mode].reduce(function (errors, item) {
      if (!document.querySelector('input[name="' + item.name + '"]:checked')) {
        errors.push(item.label + ' is required.');
      }
      return errors;
    }, []);
  }

  function clearErrors() {
    var formErrors = $('#formErrors');
    formErrors.style.display = 'none';
    formErrors.innerHTML = '';
  }

  /* ── Mode switching ────────────────────────────────────────── */
  function initModeTabs() {
    $$('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = this.getAttribute('data-mode');
        switchMode(mode);
      });
    });
  }

  function switchMode(mode) {
    // Update tab buttons
    $$('.tab-btn').forEach(function (btn) {
      btn.classList.remove('active');
    });
    $('[data-mode="' + mode + '"]').classList.add('active');

    // Update content
    $$('.mode-content').forEach(function (el) {
      el.classList.remove('active');
    });
    $('#mode-' + mode).classList.add('active');

    // Hide results and any stale error when switching
    $('#resultsCard').style.display = 'none';
    setStale(false);
    clearErrors();
  }

  /* ── Update running scores ───────────────────────────────────── */
  function updateWestleyScore() {
    var vals = ['westley-stridor', 'westley-retractions', 'westley-air-entry', 'westley-cyanosis', 'westley-loc']
      .map(function (name) {
        var checked = document.querySelector('input[name="' + name + '"]:checked');
        return checked ? parseInt(checked.value, 10) : 0;
      });
    var score = vals.reduce(function (a, b) { return a + b; }, 0);
    $('#westley-running-score').textContent = score;
    return score;
  }

  function updatePramScore() {
    var vals = ['pram-suprasternal', 'pram-scalene', 'pram-air-entry', 'pram-wheezing', 'pram-o2sat']
      .map(function (name) {
        var checked = document.querySelector('input[name="' + name + '"]:checked');
        return checked ? parseInt(checked.value, 10) : 0;
      });
    var score = vals.reduce(function (a, b) { return a + b; }, 0);
    $('#pram-running-score').textContent = score;
    return score;
  }

  function addScoreListeners() {
    $$('input[type="radio"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (this.name.startsWith('westley-')) updateWestleyScore();
        if (this.name.startsWith('pram-')) updatePramScore();
      });
    });
  }

  /* ── Get band info ────────────────────────────────────────── */
  function getBandInfo(mode, score) {
    var bands = scoringRules[mode].bands;
    for (var i = 0; i < bands.length; i++) {
      if (score >= bands[i].min && score <= bands[i].max) {
        return bands[i];
      }
    }
    return bands[bands.length - 1];
  }

  /* ── Display results ────────────────────────────────────────── */
  function displayResults(mode, score) {
    var band = getBandInfo(mode, score);
    var title = mode === 'westley' ? 'Westley Croup Score' : 'PRAM (Asthma Severity)';

    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + band.level;
    banner.textContent = band.message;

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + score + '</div>' +
        '<div class="result-label">' + title + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + band.label + '</div>' +
        '<div class="result-label">Severity</div>' +
      '</div>';

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // PDF download
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: title,
          inputs: mode === 'westley' ? [
            { label: 'Inspiratory stridor', value: getRadioValue('westley-stridor') },
            { label: 'Retractions', value: getRadioValue('westley-retractions') },
            { label: 'Air entry', value: getRadioValue('westley-air-entry') },
            { label: 'Cyanosis', value: getRadioValue('westley-cyanosis') },
            { label: 'Level of consciousness', value: getRadioValue('westley-loc') }
          ] : [
            { label: 'Suprasternal retractions', value: getRadioValue('pram-suprasternal') },
            { label: 'Scalene retractions', value: getRadioValue('pram-scalene') },
            { label: 'Air entry', value: getRadioValue('pram-air-entry') },
            { label: 'Wheezing', value: getRadioValue('pram-wheezing') },
            { label: 'O2 saturation', value: getRadioValue('pram-o2sat') }
          ],
          outputs: [
            { label: 'Score', value: score },
            { label: 'Severity', value: band.label, emphasis: band.level },
            { label: 'Assessment', value: band.message }
          ],
          summary: band.message,
          references: mode === 'westley' ? [
            'Westley CR, Cotton EK, Brooks JG. Nebulized racemic epinephrine by IPPB for the treatment of croup. Am J Dis Child. 1978;132(5):484-487.'
          ] : [
            'Chalut DS, Ducharme FM, Davis GM. The Preschool Respiratory Assessment Measure (PRAM): a responsive index of acute asthma severity. J Pediatr. 2000;137(6):762-768.'
          ]
        };
      });
    }
  }

  /* ── Calculate ─────────────────────────────────────────────── */
  function calculate(mode) {
    var errors = validate(mode);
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
    clearErrors();

    var score = mode === 'westley' ? updateWestleyScore() : updatePramScore();
    if (window.TinyTrack) window.TinyTrack.calcUsed('asthma-croup', { mode: mode, score: score });
    displayResults(mode, score);
  }

  function getRadioValue(name) {
    var checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : '-';
  }

  /* ── Clear form ─────────────────────────────────────────── */
  function clearWestley() {
    ['westley-stridor', 'westley-retractions', 'westley-air-entry', 'westley-cyanosis', 'westley-loc']
      .forEach(function (name) {
        var radios = $$('input[name="' + name + '"]');
        radios.forEach(function (r) { r.checked = false; });
      });
    $('#westley-running-score').textContent = '-';
    $('#resultsCard').style.display = 'none';
    setStale(false);
    clearErrors();
  }

  function clearPram() {
    ['pram-suprasternal', 'pram-scalene', 'pram-air-entry', 'pram-wheezing', 'pram-o2sat']
      .forEach(function (name) {
        var radios = $$('input[name="' + name + '"]');
        radios.forEach(function (r) { r.checked = false; });
      });
    $('#pram-running-score').textContent = '-';
    $('#resultsCard').style.display = 'none';
    setStale(false);
    clearErrors();
  }

  /* ── Init ────────────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    initModeTabs();
    addScoreListeners();

    // Westley
    $('#westley-calc-btn').addEventListener('click', function () { calculate('westley'); });
    $('#westley-clear-btn').addEventListener('click', clearWestley);

    // PRAM
    $('#pram-calc-btn').addEventListener('click', function () { calculate('pram'); });
    $('#pram-clear-btn').addEventListener('click', clearPram);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
