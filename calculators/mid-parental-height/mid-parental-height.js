/* ================================================================
   TinyHumanMD | Mid-Parental (Target) Height Calculator

   Tanner JM, Goldstein H, Whitehouse RH. Standards for children's
   height at ages 2-9 years allowing for heights of parents.
   Arch Dis Child. 1970 Dec;45(244):755-762. PMID 5491878.
     male:   target = (father_cm + mother_cm + 13) / 2
     female: target = (father_cm + mother_cm - 13) / 2
     expected range = target +/- 8.5 cm

   Every constant on this page (13 cm, 8.5 cm, 2.54 cm/in, the
   input-plausibility bounds, the citations, the alternate published
   range widths) is read at runtime from data/mid-parental-height.json.
   Nothing clinical is hard-coded here; if that file fails to load the
   page refuses to calculate rather than fall back to a literal.

   The optional percentile places the target on the CDC 2000
   stature-for-age chart at 240 months (20 y) via shared/lms.js. Note
   the two numbers live on DIFFERENT reference distributions: the
   +/-8.5 cm band is conditional on the parents' heights (within-family
   variance), the percentile is the population CDC distribution. See
   `target_range.primary.reference_frame` in the JSON.
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

  var REF = null;          /* data/mid-parental-height.json */
  var CDC = null;          /* data/cdc-lms.json (may stay null) */
  var loading = null;      /* in-flight ensureData() promise */
  var hasResult = false;

  var PERCENTILE_AGE_MONTHS = 240; /* oldest age on the CDC 2-20y chart */

  /* ── Reference data ──────────────────────────────────────────
     Both files are network-first in sw.js, so a deploy is visible on
     the next navigation. cdc-lms.json is optional: without it the page
     still reports the target height and range and says why the
     percentile is missing. */
  function loadJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
      return r.json();
    });
  }

  function ensureData() {
    if (loading) return loading;
    loading = Promise.all([
      loadJSON('../../data/mid-parental-height.json').then(function (d) { REF = d; }),
      loadJSON('../../data/cdc-lms.json')
        .then(function (d) { CDC = d; })
        .catch(function () { CDC = null; })
    ]);
    return loading;
  }

  /* ── Unit handling ──────────────────────────────────────────── */
  function cmPerInch() { return REF.unit_conversion.cm_per_inch; }

  function bounds(unit) {
    var b = REF.input_plausibility.derived_bounds;
    return unit === 'in' ? b.parental_height_in : b.parental_height_cm;
  }

  function activeUnit() {
    var sel = $('#heightUnit');
    return sel ? sel.value : 'cm';
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  function toCm(value, unit) {
    return unit === 'in' ? round2(value * cmPerInch()) : round2(value);
  }

  /* cm -> "5 ft 10.1 in". Kept out of the clinical path: display only. */
  function cmToFtIn(cm) {
    var totalIn = cm / cmPerInch();
    var ft = Math.floor(totalIn / 12);
    var inch = Math.round((totalIn - ft * 12) * 10) / 10;
    if (inch >= 12) { ft += 1; inch = 0; }
    return ft + ' ft ' + inch.toFixed(1) + ' in';
  }

  /* Trim the trailing ".0" the 2-dp rounding leaves on whole numbers. */
  function num(x) { return String(round2(x)); }

  /* Re-label the two height inputs and re-stamp their HTML min/max when
     the unit flips, and convert whatever is already typed so the number
     and its unit never disagree (pattern from dosing/dosing.js:205-221). */
  function applyUnit(prevUnit) {
    var unit = activeUnit();
    var b = bounds(unit);
    var label = unit === 'in' ? 'in' : 'cm';
    ['mother', 'father'].forEach(function (who) {
      var el = $('#' + who + 'Height');
      var lab = $('#' + who + 'HeightLabel');
      var help = $('#' + who + 'HeightHelp');
      if (lab) {
        lab.textContent = (who === 'mother' ? "Mother's height (" : "Father's height (") + label + ')';
      }
      if (help) help.textContent = b.min + '–' + b.max + ' ' + label;
      if (!el) return;
      el.setAttribute('min', String(b.min));
      el.setAttribute('max', String(b.max));
      el.setAttribute('step', unit === 'in' ? '0.1' : '0.1');
      el.setAttribute('placeholder', unit === 'in' ? 'e.g. 65' : 'e.g. 165');
      var v = parseFloat(el.value);
      if (prevUnit && prevUnit !== unit && !isNaN(v)) {
        var converted = unit === 'in' ? v / cmPerInch() : v * cmPerInch();
        el.value = String(Math.round(converted * 10) / 10);
      }
    });
  }

  /* ── Inline validation, per AGENTS.md ("Errors must be inline,
     never alert()") ─────────────────────────────────────────────── */
  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    /* A validation error must never leave a stale result on screen. */
    $('#resultsCard').style.display = 'none';
    hasResult = false;
    markStale(false);
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── Stale-result guard (patient safety) ─────────────────────
     A shown result must never sit next to inputs that have changed
     since it was computed. */
  function markStale(on) {
    var card = $('#resultsCard');
    if (!card || card.style.display === 'none') return;
    card.classList.toggle('is-stale', !!on);
    var notice = $('#staleNotice');
    if (notice) notice.hidden = !on;
  }

  function watchInputsForStale() {
    var scope = $('#main-content') || document.body;
    ['input', 'change'].forEach(function (type) {
      scope.addEventListener(type, function (e) {
        var t = e.target;
        if (!t || !t.tagName) return;
        if (['INPUT', 'SELECT', 'TEXTAREA'].indexOf(t.tagName) === -1) return;
        if (t.closest && t.closest('#resultsCard')) return;
        markStale(true);
      }, true);
    });
  }

  /* ── Population gate ────────────────────────────────────────
     HTML min/max does not stop a pasted value, so the plausibility
     window from the JSON (input_plausibility.derived_bounds, a
     data-entry gate rather than a clinical threshold) is re-checked
     here per AGENTS.md. */
  function readHeight(who, labelText, unit) {
    var el = $('#' + who + 'Height');
    var raw = el ? el.value.trim() : '';
    var b = bounds(unit);
    var unitLabel = unit === 'in' ? 'in' : 'cm';
    if (raw === '') {
      return { error: 'Enter the ' + labelText + " height in " + unitLabel + '.' };
    }
    var v = parseFloat(raw);
    if (isNaN(v)) {
      return { error: 'The ' + labelText + ' height must be a number.' };
    }
    if (v < b.min || v > b.max) {
      return {
        error: 'The ' + labelText + ' height must be between ' + b.min + ' and ' + b.max + ' ' +
          unitLabel + '. Most entries outside that window are a unit mix-up or a typo, but an ' +
          'adult height outside it can be real (for example a parent with a skeletal dysplasia); ' +
          'Tanner’s formula is not validated for those heights, so no target height is shown.'
      };
    }
    return { cm: toCm(v, unit), entered: v };
  }

  /* ── Tanner 1970 target height ──────────────────────────────
     male: (father + mother + 13)/2   female: (father + mother - 13)/2
     Mirrored in tests/lib/calculators.js (midParentalHeight). */
  function targetHeight(motherCm, fatherCm, sex, constantCm) {
    var half = (motherCm + fatherCm) / 2;
    return round2(half + (sex === 'male' ? constantCm / 2 : -constantCm / 2));
  }

  /* Expected range = target +/- 8.5 cm (Tanner 1970).
     Mirrored in tests/lib/calculators.js (midParentalRange). */
  function targetRange(targetCm, bandCm) {
    return { low: round2(targetCm - bandCm), high: round2(targetCm + bandCm) };
  }

  /* CDC 2000 stature-for-age percentile of the target at 20 years.
     shared/lms.js clamps to the table's last row, and 240 months IS the
     last row of statureForAge (both sexes), so no extrapolation happens.
     Returns null when cdc-lms.json or shared/lms.js is unavailable; the
     caller then renders the target with a stated reason and no
     percentile. */
  function percentileAt20y(targetCm, sex) {
    if (!CDC || !CDC.statureForAge || !CDC.statureForAge[sex]) return null;
    if (!window.LMS || typeof window.LMS.calculate !== 'function') return null;
    var res = window.LMS.calculate(CDC.statureForAge[sex], PERCENTILE_AGE_MONTHS, targetCm);
    if (!res || typeof res.percentile !== 'number') return null;
    return res;
  }

  /* ── Calculate ──────────────────────────────────────────────── */
  function calculate() {
    ensureData().then(runCalculate).catch(function () {
      showError('Reference data could not be loaded, so no target height can be calculated. ' +
        'Check your connection and reload the page.');
    });
  }

  function runCalculate() {
    if (!REF) {
      showError('Reference data could not be loaded, so no target height can be calculated. ' +
        'Check your connection and reload the page.');
      return;
    }
    showError('');

    var unit = activeUnit();
    var sex = $('#childSex').value;
    if (sex !== 'male' && sex !== 'female') {
      showError("Select the child's sex. The Tanner formula adds 13 cm for boys and subtracts " +
        '13 cm for girls, so the target height cannot be computed without it.');
      return;
    }

    var mother = readHeight('mother', "mother's", unit);
    if (mother.error) { showError(mother.error); return; }
    var father = readHeight('father', "father's", unit);
    if (father.error) { showError(father.error); return; }

    var constantCm = REF.formula.constant_cm;
    var bandCm = REF.target_range.used_in_this_dataset_cm;
    var target = targetHeight(mother.cm, father.cm, sex, constantCm);
    var range = targetRange(target, bandCm);
    var pct = percentileAt20y(target, sex);

    if (window.TinyTrack) window.TinyTrack.calcUsed('mid-parental-height', { sex: sex, unit: unit });
    displayResults({
      sex: sex, unit: unit, motherCm: mother.cm, fatherCm: father.cm,
      motherEntered: mother.entered, fatherEntered: father.entered,
      target: target, range: range, bandCm: bandCm, constantCm: constantCm, pct: pct
    });
  }

  /* Short attribution for an alternate width, read off the JSON's own
     `source` string (StatPearls NBK556031; Ogata et al. 1990, Japan, as
     tabulated in Ciancia et al., BMC Pediatr 2025). Named inline because
     the result card is the only place a clinician who never opens the
     reference list will see it, and neither name appears there. */
  function altLabel(a) {
    var src = String(a.source || '');
    if (/Ogata/.test(src)) return 'Ogata 1990 (Japan), a population-specific alternative';
    if (/StatPearls/.test(src)) return 'StatPearls';
    return 'other sources';
  }

  /* Other published range widths go in a footnote, never in the
     headline: the implemented value is Tanner 1970's +/-8.5 cm. */
  function alternatesText() {
    var alts = (REF.target_range.alternate_reported_values || []).map(function (a) {
      if (a.kind === 'by_sex' && a.value_cm_by_sex) {
        return '±' + a.value_cm_by_sex.male + ' cm (boys) / ±' +
          a.value_cm_by_sex.female + ' cm (girls) — ' + altLabel(a);
      }
      return '±' + a.value_cm + ' cm — ' + altLabel(a);
    });
    if (!alts.length) return '';
    return 'Range width: this page uses Tanner 1970’s ±' +
      REF.target_range.used_in_this_dataset_cm + ' cm. Other published widths for the same ' +
      'formula are ' + alts.join(' and ') + '; neither is a revision of Tanner’s band. ';
  }

  /* The band and the CDC percentile sit on different reference
     distributions (target_range.primary.reference_frame in the JSON:
     conditional-on-these-parents vs population). Emitted unconditionally,
     never as a tail of alternatesText(), which returns '' when the JSON
     lists no alternates. */
  function referenceFrameText() {
    return 'The ±' + REF.target_range.used_in_this_dataset_cm + ' cm band is a range for adult ' +
      'height given these parents’ heights; the CDC percentile below places the point ' +
      'estimate on the population chart. The two are on different reference distributions and ' +
      'should not be quoted as one scale.';
  }

  function displayResults(r) {
    var card = $('#resultsCard');
    card.style.display = '';
    hasResult = true;
    markStale(false);

    var sexWord = r.sex === 'male' ? 'boy' : 'girl';
    var banner = $('#targetBanner');
    banner.className = 'risk-banner level-info';
    banner.textContent = 'Target adult height ' + num(r.target) + ' cm (' + cmToFtIn(r.target) +
      '). Expected range ' + num(r.range.low) + '–' + num(r.range.high) + ' cm.';

    var pctItem = r.pct
      ? '<div class="result-item">' +
          '<div class="result-value">' + r.pct.percentile.toFixed(2) + '</div>' +
          '<div class="result-label">CDC percentile of target at 20 y</div>' +
          '<div class="result-detail">z = ' + r.pct.z + ' · population stature-for-age, ' +
            sexWord + 's</div>' +
        '</div>'
      : '<div class="result-item">' +
          '<div class="result-label">CDC percentile of target at 20 y</div>' +
          '<div class="result-detail">Not available. The CDC stature-for-age reference ' +
            '(data/cdc-lms.json) did not load, so the target height is shown without a ' +
            'percentile.</div>' +
        '</div>';

    $('#resultsGrid').innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + num(r.target) + '</div>' +
        '<div class="result-label">Target adult height (cm)</div>' +
        '<div class="result-detail">' + cmToFtIn(r.target) + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + num(r.range.low) + '–' + num(r.range.high) + '</div>' +
        '<div class="result-label">Expected range (cm)</div>' +
        '<div class="result-detail">' + cmToFtIn(r.range.low) + ' – ' +
          cmToFtIn(r.range.high) + '</div>' +
      '</div>' +
      pctItem +
      '<div class="result-item">' +
        '<div class="result-label">Formula</div>' +
        '<div class="result-detail">(' + num(r.fatherCm) + ' + ' + num(r.motherCm) +
          (r.sex === 'male' ? ' + ' : ' − ') + r.constantCm + ') / 2</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-label">Inputs</div>' +
        '<div class="result-detail">Mother ' + num(r.motherCm) + ' cm, father ' +
          num(r.fatherCm) + ' cm, ' + sexWord + '</div>' +
      '</div>';

    var foot = $('#rangeFootnote');
    if (foot) foot.textContent = alternatesText() + referenceFrameText();

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    /* PDF download. references come from the JSON's citations array so
       the PDF cites exactly what the page computed from. */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var outputs = [
          /* No `emphasis` here: shared/pdf.js:288-290 only colours
             risk-high/warn/ok, and a target height is not a risk band. */
          { label: 'Target adult height', value: num(r.target) + ' cm (' + cmToFtIn(r.target) + ')' },
          { label: 'Expected range (±' + r.bandCm + ' cm)', value: num(r.range.low) + '–' + num(r.range.high) + ' cm (' + cmToFtIn(r.range.low) + ' – ' + cmToFtIn(r.range.high) + ')' },
          { label: 'Formula', value: '(father + mother ' + (r.sex === 'male' ? '+ ' : '− ') + r.constantCm + ') / 2 (Tanner 1970)' }
        ];
        if (r.pct) {
          outputs.push({
            label: 'CDC percentile of target at 20 y',
            value: r.pct.percentile.toFixed(2) + 'th (z = ' + r.pct.z + ', population stature-for-age)'
          });
        } else {
          outputs.push({
            label: 'CDC percentile of target at 20 y',
            value: 'Not available (CDC stature-for-age reference did not load)'
          });
        }
        return {
          calculator: 'Mid-Parental (Target) Height',
          guideline: 'Tanner, Goldstein & Whitehouse 1970. Target = (father + mother ± 13)/2, range ±' + r.bandCm + ' cm',
          inputs: [
            { label: "Mother's height", value: num(r.motherCm) + ' cm' },
            { label: "Father's height", value: num(r.fatherCm) + ' cm' },
            { label: 'Child sex', value: r.sex === 'male' ? 'Male' : 'Female' },
            { label: 'Entered in', value: r.unit === 'in' ? 'inches' : 'centimetres' }
          ],
          outputs: outputs,
          summary: 'Target adult height ' + num(r.target) + ' cm, expected range ' +
            num(r.range.low) + '–' + num(r.range.high) + ' cm. The ±' + r.bandCm +
            ' cm band is conditional on these parents’ heights; any CDC percentile above is ' +
            'on the population stature distribution. Not a prediction for an individual child.',
          references: (REF.citations || []).map(function (c) {
            return c.citation + (c.url ? ' ' + c.url : '');
          })
        };
      });
    }
  }

  /* ── Init ───────────────────────────────────────────────────── */
  function init() {
    ensureData().then(function () { applyUnit(null); }).catch(function () { /* surfaced on Calculate */ });
    watchInputsForStale();

    var unitSel = $('#heightUnit');
    var lastUnit = unitSel ? unitSel.value : 'cm';
    if (unitSel) {
      unitSel.addEventListener('change', function () {
        if (!REF) { lastUnit = unitSel.value; return; }
        applyUnit(lastUnit);
        lastUnit = unitSel.value;
        if (hasResult) calculate(); else markStale(true);
      });
    }

    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      $('#motherHeight').value = '';
      $('#fatherHeight').value = '';
      $('#childSex').value = '';
      $('#resultsCard').style.display = 'none';
      hasResult = false;
      showError('');
    });

    ['motherHeight', 'fatherHeight', 'childSex'].forEach(function (id) {
      var el = $('#' + id);
      if (!el) return;
      el.addEventListener('keypress', function (e) {
        if (e.key === 'Enter') calculate();
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
