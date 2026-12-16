/* ================================================================
   TinyHumanMD | Centor / McIsaac Strep Pharyngitis Score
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

  /* ── Score calculation ────────────────────────────────────── */
  function getScore() {
    var centor = 0;
    var age = parseFloat($('#age').value);

    /* Get Centor criteria (each is yes/no) */
    var tonsillar = document.querySelector('input[name="tonsillar"]:checked');
    var lymph = document.querySelector('input[name="lymph"]:checked');
    var fever = document.querySelector('input[name="fever"]:checked');
    var nocough = document.querySelector('input[name="nocough"]:checked');

    /* Validate all inputs selected */
    if (!tonsillar || !lymph || !fever || !nocough || isNaN(age) || age < 3) {
      return null;
    }

    /* Each "yes" adds 1 point (max 4) */
    if (tonsillar.value === 'yes') centor++;
    if (lymph.value === 'yes') centor++;
    if (fever.value === 'yes') centor++;
    if (nocough.value === 'yes') centor++;

    /* Age modifier */
    var ageModifier = 0;
    if (age >= 3 && age <= 14) ageModifier = 1;
    else if (age >= 15 && age <= 44) ageModifier = 0;
    else if (age >= 45) ageModifier = -1;

    var totalScore = centor + ageModifier;

    return {
      centor: centor,
      ageModifier: ageModifier,
      total: totalScore,
      age: age
    };
  }

  /* ── Risk band logic (McIsaac) ──────────────────────────── */
  function getRiskBand(score) {
    if (score <= 0) return { level: 'ok', percent: '1–2.5%', message: 'Low risk (~1–2.5% strep). No testing or antibiotics recommended' };
    if (score === 1) return { level: 'ok', percent: '5–10%', message: 'Low-moderate risk (~5–10% strep). No testing recommended' };
    if (score === 2) return { level: 'warn', percent: '11–17%', message: 'Moderate risk (~11–17% strep). RADT recommended' };
    if (score === 3) return { level: 'warn', percent: '28–35%', message: 'High risk (~28–35% strep). RADT recommended' };
    if (score >= 4) return { level: 'risk-high', percent: '51–53%', message: 'Very high risk (~51–53% strep). RADT strongly recommended' };
  }

  /* ── Validate ───────────────────────────────────────────── */
  var CRITERIA = [
    { name: 'tonsillar', label: 'Tonsillar exudate' },
    { name: 'lymph',     label: 'Tender anterior cervical lymphadenopathy' },
    { name: 'fever',     label: 'Fever > 38°C' },
    { name: 'nocough',   label: 'Absence of cough' }
  ];

  function validate() {
    var errors = [];
    CRITERIA.forEach(function (c) {
      if (!document.querySelector('input[name="' + c.name + '"]:checked')) {
        errors.push(c.label + ' is required.');
      }
    });
    var age = parseFloat($('#age').value);
    if (isNaN(age)) errors.push('Age is required.');
    else if (age < 3) errors.push('Age must be 3 years or older (McIsaac age modifier starts at 3).');
    return errors;
  }

  function clearErrors() {
    var formErrors = $('#formErrors');
    formErrors.style.display = 'none';
    formErrors.innerHTML = '';
  }

  /* ── Calculate ─────────────────────────────────────────── */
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
    clearErrors();

    var score = getScore();
    if (score === null) return;

    if (window.TinyTrack) window.TinyTrack.calcUsed('strep', { score: score.total, age: score.age });
    displayResults(score);
  }

  function displayResults(score) {
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var band = getRiskBand(score.total);

    /* Score display */
    var scoreEl = $('#scoreDisplay');
    scoreEl.innerHTML =
      '<div class="score-box">' +
        '<div class="score-value">' + score.total + '</div>' +
        '<div class="score-label">McIsaac Score</div>' +
      '</div>';

    /* Risk banner */
    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + band.level;
    banner.innerHTML = band.message + '<div class="banner-percent">' + band.percent + '</div>';

    /* Results grid */
    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + score.centor + '</div>' +
        '<div class="result-label">Centor Criteria</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + (score.ageModifier >= 0 ? '+' : '') + score.ageModifier + '</div>' +
        '<div class="result-label">Age Modifier</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + band.percent + '</div>' +
        '<div class="result-label">Strep Probability</div>' +
      '</div>';

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Centor / McIsaac Strep Pharyngitis Score',
          guideline: 'McIsaac Modification (CMAJ 2000) with IDSA 2012 Pediatric Guidance',
          inputs: [
            { label: 'Tonsillar exudate', value: document.querySelector('input[name="tonsillar"]:checked').value },
            { label: 'Tender anterior cervical lymphadenopathy', value: document.querySelector('input[name="lymph"]:checked').value },
            { label: 'Fever > 38°C', value: document.querySelector('input[name="fever"]:checked').value },
            { label: 'Absence of cough', value: document.querySelector('input[name="nocough"]:checked').value },
            { label: 'Age', value: score.age + ' years' }
          ],
          outputs: [
            { label: 'Centor criteria score', value: score.centor + ' points' },
            { label: 'Age modifier', value: (score.ageModifier >= 0 ? '+' : '') + score.ageModifier },
            { label: 'Total McIsaac score', value: score.total },
            { label: 'Group A strep probability', value: band.percent, emphasis: band.level },
            { label: 'Clinical recommendation', value: band.message }
          ],
          summary: band.message,
          references: [
            'McIsaac WJ, White D, Tannenbaum D, Low DE. A clinical score to reduce unnecessary antibiotic use in patients with sore throat. CMAJ. 2000;163(7):811-815.',
            'Shulman ST, Bisno AL, Clegg HW, et al. Clinical practice guideline for the diagnosis and management of group A streptococcal pharyngitis: 2012 update by the Infectious Diseases Society of America. IDSA 2012.'
          ]
        };
      });
    }
  }

  /* ── Event listeners ────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    /* Clear a shown error as soon as the user starts fixing it */
    var inputs = document.querySelectorAll('input[name="tonsillar"], input[name="lymph"], input[name="fever"], input[name="nocough"], #age');
    inputs.forEach(function (inp) {
      inp.addEventListener('change', clearErrors);
      inp.addEventListener('input', clearErrors);
    });

    /* Calculate button */
    $('#calcBtn').addEventListener('click', calculate);

    /* Clear button */
    $('#clearBtn').addEventListener('click', function () {
      document.querySelectorAll('input[type="radio"]').forEach(function (r) { r.checked = false; });
      $('#age').value = '';
      $('#resultsCard').style.display = 'none';
      setStale(false);
      clearErrors();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
