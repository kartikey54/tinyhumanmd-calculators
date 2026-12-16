/* ================================================================
   TinyHumanMD | Growth Chart Calculator
   WHO (0-24m), CDC (2-20y), preterm: Fenton 2025 or Olsen 2010
   ================================================================ */
(function () {
  'use strict';

  var whoData = null;
  var cdcData = null;
  var fentonData = null;
  var olsenData = null;
  var chart = null;
  var currentMetric = 'weight';

  /* Preterm GA-based references. id -> {label, data getter, metric keys, GA range,
     citation}. `standard` is the registry id when a preterm reference is in
     use, so getTable()/drawChart() dispatch on one path instead of three
     hand-copied Fenton lookups. Fenton 2013 is deliberately NOT here (unlicensed). */
  var PRETERM_REFS = {
    'fenton-2025': {
      id: 'fenton-2025',
      label: 'Fenton 2025',
      get: function () { return fentonData; },
      keys: { weight: 'weightForGA', length: 'lengthForGA', hc: 'headCircForGA' },
      /* Table covers 22-50 wk; the page GA gate (22-42) already covers the low end. */
      minGaWeeks: 22,
      maxGaWeeks: 50,
      citation: 'Fenton TR. A new growth chart for preterm babies (2013/2025 update). BMC Pediatr.'
    },
    'olsen-2010': {
      id: 'olsen-2010',
      label: 'Olsen 2010',
      get: function () { return olsenData; },
      keys: { weight: 'weightForGA', length: 'lengthForGA', hc: 'headCircForGA' },
      /* Olsen IE et al. Pediatrics 2010;125:e214, Table 3: LMS at 23-41 wk
         completed gestation (US, intrauterine). Enforced in JS below. */
      minGaWeeks: 23,
      maxGaWeeks: 41,
      citation: 'Olsen IE, Groveman SA, Lawson ML, Clark RH, Zemel BS. New intrauterine growth curves based on United States data. Pediatrics. 2010;125(2):e214-e224.',
      /* data/olsen-2010-lms.json _meta.caveats[0]: an intrauterine (birth-size)
         reference is valid for size AT BIRTH by GA, not for postnatal serial
         growth. Surfaced in the selector helper, #metricNote, #chartRefNote
         and the PDF references whenever Olsen scores a point. */
      caveat: 'Olsen 2010 is an intrauterine (birth-size) reference: it describes size at birth by gestational age and is not validated for postnatal serial growth. For growth after birth, use Fenton 2025.'
    }
  };
  var DEFAULT_PRETERM_REF = 'fenton-2025'; /* preserves pre-selector behavior */
  var pretermRefId = DEFAULT_PRETERM_REF;

  /* Last successful scoring, so the chart tabs redraw what was calculated
     instead of re-reading (possibly edited) inputs. Also fixes the old tab
     handler that hard-labelled every re-scored result `unit: 'kg'`. */
  var lastScored = null;

  var SERIAL_MAX_ROWS = 30;

  /* ── Load reference data ─────────────────────────────────── */
  function loadJSON(url) {
    return fetch(url).then(function (r) { return r.json(); });
  }

  Promise.all([
    loadJSON('../data/who-lms.json'),
    loadJSON('../data/cdc-lms.json')
  ]).then(function (results) {
    whoData = results[0];
    cdcData = results[1];
  });

  /* Load preterm references (soft-fail: a missing file must not break WHO/CDC) */
  loadJSON('../data/fenton-2025-lms.json')
    .then(function (d) { fentonData = d; })
    .catch(function () { fentonData = null; });
  loadJSON('../data/olsen-2010-lms.json')
    .then(function (d) { olsenData = d; })
    .catch(function () { olsenData = null; });

  /* ── DOM refs ────────────────────────────────────────────── */
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.from(document.querySelectorAll(s)); };

  /* Local calendar date. toISOString() is UTC, so from ~20:00 EDT onward it
     returns tomorrow, which silently shifted every age and interval by a day.
     Back-ported from catch-up/catch-up.js. */
  function localTodayISO() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /* Population gates. Every bound below is the page's own input min/max
     (growth/index.html: #weight 0-200 kg, #length 0-250 cm, #headCirc 0-80 cm,
     #gaWeeks 22-42). HTML min/max does not stop a pasted value, so they are
     re-checked here per AGENTS.md. The serial paste parser (serial-parse.js)
     receives this same map. */
  var LIMITS = {
    weight: { min: 0, max: 200, unit: 'kg', label: 'Weight' },
    length: { min: 0, max: 250, unit: 'cm', label: 'Length / height' },
    hc: { min: 0, max: 80, unit: 'cm', label: 'Head circumference' },
    /* Age domain of the shipped references: WHO 0-24 mo, CDC 24-240 mo
       (data/cdc-lms.json last row). interpolateLMS clamps at the last row, so
       an unguarded 1200-month age would silently score as a 20-year-old. */
    age: { min: 0, max: 240, unit: 'months', label: 'Age' }
  };
  var GA_WEEKS_MIN = 22, GA_WEEKS_MAX = 42;
  var HC_UNAVAILABLE = 'Head-circumference percentiles are only available up to 24 months ' +
    '(the WHO reference); no CDC head-circumference table is included.';

  function ageLimitError(rawAge, prefix) {
    if (rawAge > LIMITS.age.max) {
      return (prefix || '') + 'age is ' + ageDisplayText(rawAge) + '; the growth references end at 20 years (' +
        LIMITS.age.max + ' months). Check the dates, or the age units (months, not days or weeks).';
    }
    return null;
  }

  function limitError(key, v, prefix) {
    var lim = LIMITS[key];
    if (isNaN(v)) return null;
    if (v <= lim.min || v > lim.max) {
      return (prefix || '') + lim.label + ' must be greater than ' + lim.min + ' and no more than ' +
        lim.max + ' ' + lim.unit + '.';
    }
    return null;
  }

  /* Inline validation, per AGENTS.md ("Errors must be inline, never alert()"). */
  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function showSerialError(msg) {
    var el = $('#serialError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
  }

  /* Editing a measurement after a result used to leave the old percentile on
     screen next to the new number. Mark it stale until Calculate re-runs. */
  function markStale(on) {
    var card = $('#resultsCard');
    if (!card || card.style.display === 'none') return;
    card.classList.toggle('is-stale', !!on);
    var notice = $('#staleNotice');
    if (notice) notice.hidden = !on;
    var charts = $('#chartsSection');
    if (charts) charts.classList.toggle('is-stale', !!on);
  }

  function showChartNote(msg) {
    var el = $('#chartNote');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  function showMetricNote(msg) {
    var el = $('#metricNote');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  /* Names the plotted reference (and its citation for preterm references)
     under the chart, since the Chart.js legend is disabled in baseChartConfig. */
  function showChartRef(standard) {
    var el = $('#chartRefNote');
    if (!el) return;
    var ref = PRETERM_REFS[standard];
    if (!standard) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = ref
      ? 'Reference: ' + ref.label + ' preterm curves. ' + ref.citation + (ref.caveat ? ' ' + ref.caveat : '')
      : 'Reference: ' + standardLabel(standard) + ' curves.';
    el.hidden = false;
  }

  function chartsUsable() {
    return typeof Chart !== 'undefined' && typeof ChartHelpers !== 'undefined';
  }

  /* LMS.calculate clamps z to +/-5, so a rounded percentile of 0 or 100 is a
     clamp artefact, not a real percentile. Say "off the chart" instead of
     printing an impossible 0% / 100%. `decimals` is only used by the serial
     table; single-measurement mode keeps the raw LMS value. */
  function percentileText(r, decimals) {
    if (r.z <= -5) return '<0.1%';
    if (r.z >= 5) return '>99.9%';
    if (typeof decimals === 'number') {
      /* Rounding to `decimals` can also produce 0.0% / 100.0% (|z| ~3.1-5).
         Report those as beyond the last printable step instead. */
      var unit = Math.pow(10, -decimals);
      if (r.pct < unit / 2) return '<' + unit.toFixed(decimals) + '%';
      if (r.pct > 100 - unit / 2) return '>' + (100 - unit).toFixed(decimals) + '%';
      return r.pct.toFixed(decimals) + '%';
    }
    return r.pct + '%';
  }

  function pctClassFor(pct) {
    return pct < 3 || pct > 97 ? 'is-danger' :
           pct < 10 || pct > 90 ? 'is-warning' : '';
  }

  function pdfEmphasisFor(pct) {
    return (pct < 3 || pct > 97) ? 'risk-high'
         : (pct < 10 || pct > 90) ? 'warn'
         : null;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ── Age calculation ─────────────────────────────────────── */
  /* <input type="date"> yields YYYY-MM-DD. new Date(iso) parses that as UTC
     midnight while getFullYear/getMonth/getDate read local time, so west of
     UTC every date landed on the previous calendar day (28 days read as 27.4).
     Build the date from its parts so the fields are local. */
  function parseLocalDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  }

  function ageInMonths(dob, measureDate) {
    var d1 = parseLocalDate(dob);
    var d2 = parseLocalDate(measureDate);
    var months = (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
    var dayDiff = d2.getDate() - d1.getDate();
    return months + dayDiff / 30.44;
  }

  function correctedAge(ageMonths, gaWeeks) {
    if (!gaWeeks || gaWeeks >= 40) return ageMonths;
    var correction = (40 - gaWeeks) * 7 / 30.44; /* weeks early → months (days/avg days-per-month) */
    return Math.max(0, ageMonths - correction);
  }

  function ageDisplayText(age) {
    return age < 1 ? Math.round(age * 30.44) + ' days' :
           age < 24 ? age.toFixed(1) + ' months' :
           (age / 12).toFixed(1) + ' years';
  }

  /* ── Determine which standard to use ─────────────────────── */
  function getStandard(ageMonths) {
    if (ageMonths <= 24) return 'WHO';
    return 'CDC';
  }

  /* Human label for a resolved `standard` (WHO / CDC / a preterm registry id). */
  function standardLabel(standard) {
    var ref = PRETERM_REFS[standard];
    return ref ? ref.label : standard;
  }

  function getTable(standard, sex, metric) {
    var ref = PRETERM_REFS[standard];
    if (ref) {
      var data = ref.get();
      var key = ref.keys[metric];
      if (!data || !key || !data[key]) return null;
      return data[key][sex] || null;
    }
    if (standard === 'WHO') {
      if (metric === 'weight') return whoData.weightForAge[sex];
      if (metric === 'length') return whoData.lengthForAge[sex];
      if (metric === 'hc') return whoData.headCircForAge[sex];
    } else {
      if (metric === 'weight') return cdcData.weightForAge[sex];
      if (metric === 'length') return cdcData.statureForAge[sex];
      if (metric === 'hc') return null; /* CDC HC only to 36m, not included */
    }
    return null;
  }

  /* One decision for calculate() and the chart tabs (they used to carry two
     hand-synced copies). A preterm reference applies when the infant is
     preterm (<37 wk), its data loaded, and the post-menstrual age is still
     inside the reference's table (Fenton 50 wk, Olsen 41 wk); otherwise the
     corrected age falls through to WHO/CDC. */
  function resolveReference(isPreterm, gaWeeks, rawAge, age) {
    var ref = isPreterm ? PRETERM_REFS[pretermRefId] : null;
    var data = ref ? ref.get() : null;
    var usePreterm = !!(isPreterm && ref && data && gaWeeks && gaWeeks < 37);
    var pmaWeeks = null;
    var standard;
    var handoffNote = null;
    if (usePreterm) {
      /* Age on the preterm axis is post-menstrual age: GA at birth + postnatal weeks */
      pmaWeeks = gaWeeks + (rawAge * 30.44 / 7);
      if (pmaWeeks <= ref.maxGaWeeks) {
        standard = ref.id;
      } else {
        standard = getStandard(age);
        usePreterm = false;
        /* The selected reference was NOT used: say so, or a selector change
           silently swaps curve families (Olsen ends at 41 wk PMA, reached
           within weeks of life for a late-preterm infant). */
        handoffNote = ref.label + ' covers ' + ref.minGaWeeks + '–' + ref.maxGaWeeks +
          ' wk post-menstrual age; at ' + pmaWeeks.toFixed(1) + ' wk PMA this measurement was scored against ' +
          standard + ' using corrected age.';
      }
    } else {
      standard = getStandard(age);
    }
    return {
      standard: standard,
      usePreterm: usePreterm,
      pmaWeeks: pmaWeeks,
      chartAge: usePreterm ? pmaWeeks : age,
      ref: usePreterm ? ref : null,
      handoffNote: handoffNote
    };
  }

  /* Reference-specific GA gate (AGENTS.md: population gates live in JS).
     Returns an inline error string or null. Only bites when the preterm path
     would actually be taken (GA < 37) and the GA at birth is below the table. */
  function pretermRefGateError(isPreterm, gaWeeks) {
    if (!isPreterm) return null;
    var ref = PRETERM_REFS[pretermRefId];
    if (!ref) return null;
    if (gaWeeks >= 37) return null;
    if (!ref.get() && pretermRefId !== DEFAULT_PRETERM_REF) {
      return 'The ' + ref.label + ' reference data could not be loaded. Reload the page or switch the preterm reference to Fenton 2025.';
    }
    if (gaWeeks < ref.minGaWeeks) {
      return ref.label + ' covers ' + ref.minGaWeeks + '–' + ref.maxGaWeeks +
        ' weeks’ gestation (' + ref.citation + '). Enter a gestational age of at least ' +
        ref.minGaWeeks + ' weeks or switch the preterm reference to Fenton 2025.';
    }
    return null;
  }

  /* ── Calculate and display results ───────────────────────── */
  function saveMeasurementToLocal(sex, dob, measureDate, weight, length, hc, results) {
    if (typeof Storage === 'undefined' || !Storage.init) return;
    Storage.init().then(function () {
      var entry = {
        patientId: 'default',
        type: 'growth',
        date: measureDate,
        sex: sex,
        dob: dob,
        weight: weight || null,
        length: length || null,
        hc: hc || null,
        results: results.map(function (r) { return { label: r.label, z: r.z, pct: r.pct }; })
      };
      Storage.saveMeasurement(entry);
    }).catch(function () { /* storage not available */ });
  }

  /* Score one measurement point against the resolved reference.
     point = {rawAge (chronological months), weight, length, hc (NaN = not
     measured), label (serial only), date|null}. Every result row carries its
     own chartAge so drawChart() can plot many points on one curve set. */
  function scorePoint(point, sex, isPreterm, gaWeeks) {
    var rawAge = point.rawAge;
    var age = isPreterm ? correctedAge(rawAge, gaWeeks) : rawAge;
    var res = resolveReference(isPreterm, gaWeeks, rawAge, age);
    var standard = res.standard;
    var usePreterm = res.usePreterm;
    var refLabel = res.ref ? res.ref.label : '';
    var results = [];
    /* Measurements that were entered but have no reference table at this age. */
    var unavailable = [];

    function tag(r) {
      r.chartAge = res.chartAge;
      r.rawAge = rawAge;
      r.age = age;
      r.standard = standard;
      r.pointLabel = point.label || null;
      r.pointDate = point.date || null;
      return r;
    }

    /* Weight */
    var weight = point.weight;
    if (!isNaN(weight) && weight > 0) {
      var wTable = getTable(standard, sex, 'weight');
      if (wTable) {
        var wr = LMS.calculate(wTable, res.chartAge, weight);
        if (wr) results.push(tag({ label: usePreterm ? 'Weight-for-GA (' + refLabel + ')' : 'Weight-for-Age', value: weight, unit: 'kg', z: wr.z, pct: wr.percentile, metric: 'weight' }));
      }
    }

    /* Length/Height */
    var length = point.length;
    if (!isNaN(length) && length > 0) {
      var lTable = getTable(standard, sex, 'length');
      if (lTable) {
        var lr = LMS.calculate(lTable, res.chartAge, length);
        var lenLabel = usePreterm ? 'Length-for-GA (' + refLabel + ')' : (age <= 24 ? 'Length-for-Age' : 'Height-for-Age');
        if (lr) results.push(tag({ label: lenLabel, value: length, unit: 'cm', z: lr.z, pct: lr.percentile, metric: 'length' }));
      }
    }

    /* Head Circumference */
    var hc = point.hc;
    if (!isNaN(hc) && hc > 0) {
      var hcTable = null;
      if (usePreterm || age <= 24) hcTable = getTable(standard, sex, 'hc');
      if (hcTable) {
        var hr = LMS.calculate(hcTable, res.chartAge, hc);
        if (hr) results.push(tag({ label: usePreterm ? 'HC-for-GA (' + refLabel + ')' : 'Head Circumference', value: hc, unit: 'cm', z: hr.z, pct: hr.percentile, metric: 'hc' }));
      } else {
        /* No CDC head-circumference reference ships with this tool
           (getTable returns null above 24 months by design), so say that
           rather than claiming no measurement was entered. */
        unavailable.push(HC_UNAVAILABLE);
      }
    }

    return {
      point: point,
      rawAge: rawAge,
      age: age,
      standard: standard,
      usePreterm: usePreterm,
      pmaWeeks: res.pmaWeeks,
      chartAge: res.chartAge,
      ref: res.ref,
      handoffNote: res.handoffNote,
      results: results,
      unavailable: unavailable
    };
  }

  function calculate() {
    var sex = $('#sex').value;
    var dob = $('#dob').value;
    var measureDate = $('#measureDate').value;
    var weight = parseFloat($('#weight').value);
    var length = parseFloat($('#length').value);
    var hc = parseFloat($('#headCirc').value);
    var isPreterm = $('#isPreterm').checked;
    var gaWeeks = isPreterm ? parseInt($('#gaWeeks').value) : null;
    var serialEl = $('#isSerial');
    var isSerial = !!(serialEl && serialEl.checked);

    /* Sex is a required explicit choice: the select used to default to Male,
       so a forgotten field silently scored a girl against the male reference. */
    if (!sex) {
      showError('Select the child’s sex. Percentiles are sex-specific, so there is no safe default.');
      return;
    }

    if (isSerial) { calculateSerial(sex, dob, isPreterm, gaWeeks); return; }

    if (!dob || !measureDate) {
      showError('Enter both the date of birth and the measurement date.');
      return;
    }

    var rawAge = ageInMonths(dob, measureDate);

    /* Guard the RAW age first. correctedAge() clamps with Math.max(0, ...),
       so checking the corrected age let an unborn infant through the preterm
       path and score 100% Weight-for-GA at "Age: 0 days". */
    if (rawAge < 0) {
      showError('Measurement date must be on or after the date of birth.');
      return;
    }
    var ageGate = ageLimitError(rawAge);
    if (ageGate) { showError(ageGate); return; }

    if (isPreterm && (isNaN(gaWeeks) || gaWeeks < GA_WEEKS_MIN || gaWeeks > GA_WEEKS_MAX)) {
      showError('Enter the gestational age at birth in weeks (' + GA_WEEKS_MIN + '–' +
        GA_WEEKS_MAX + ') to correct for prematurity, or untick "Preterm infant".');
      return;
    }

    var refGate = pretermRefGateError(isPreterm, gaWeeks);
    if (refGate) { showError(refGate); return; }

    var outOfRange = null;
    [['weight', weight], ['length', length], ['hc', hc]].forEach(function (pair) {
      if (outOfRange) return;
      outOfRange = limitError(pair[0], pair[1]);
    });
    if (outOfRange) { showError(outOfRange); return; }

    var scored = scorePoint({ rawAge: rawAge, weight: weight, length: length, hc: hc, label: null, date: measureDate },
      sex, isPreterm, gaWeeks);
    var results = scored.results;
    var unavailable = scored.unavailable;
    var standard = scored.standard;
    var age = scored.age;
    var usePreterm = scored.usePreterm;
    var pmaWeeks = scored.pmaWeeks;

    if (results.length === 0) {
      showError(unavailable.length
        ? unavailable.join(' ')
        : 'Enter at least one measurement (weight, length, or head circumference).');
      return;
    }

    showError('');

    /* Comprehensive analytics tracking */
    if (window.TinyTrack) {
      var analyticsData = {
        standard: standard,
        sex: sex,
        age_months: age,
        raw_age_months: rawAge,
        metrics_calculated: results.length,
        metrics_types: results.map(function(r) { return r.metric; }).join(','),
        is_preterm: isPreterm,
        gestational_age_weeks: gaWeeks,
        corrected_age_used: isPreterm,
        fenton_used: usePreterm,
        fenton_ga_weeks: pmaWeeks,
        preterm_reference: isPreterm ? pretermRefId : null,
        is_serial: false,
        input_weight: !isNaN(weight) && weight > 0,
        input_length: !isNaN(length) && length > 0,
        input_head_circ: !isNaN(hc) && hc > 0,
        z_scores: results.map(function(r) { return r.metric + ':' + r.z.toFixed(2); }).join(';'),
        percentiles: results.map(function(r) { return r.metric + ':' + r.pct.toFixed(1); }).join(';'),
        measurement_date: measureDate,
        dob: dob,
        age_category: age < 1 ? 'neonate' : age < 12 ? 'infant' : age < 24 ? 'toddler' : 'child',
        calculation_success: results.length > 0,
        timestamp: Date.now()
      };

      window.TinyTrack.calcUsed('growth', analyticsData);
    }

    /* Persist measurement locally */
    saveMeasurementToLocal(sex, dob, measureDate, weight, length, hc, results);

    lastScored = {
      isSerial: false,
      standard: standard,
      sex: sex,
      chartAge: scored.chartAge,
      usePreterm: usePreterm,
      plotResults: results
    };

    var notes = unavailable.slice();
    if (scored.handoffNote) notes.push(scored.handoffNote);
    if (scored.ref && scored.ref.caveat) notes.push(scored.ref.caveat);
    displayResults(results, standard, age, sex, isPreterm, rawAge, usePreterm, pmaWeeks, notes, scored.ref);
  }

  function displayResults(results, standard, age, sex, isPreterm, rawAge, usePreterm, pmaWeeks, unavailable, ref) {
    var card = $('#resultsCard');
    var wasHidden = card.style.display === 'none';
    card.style.display = '';
    markStale(false);
    showMetricNote(unavailable && unavailable.length ? unavailable.join(' ') : '');
    var serialOut = $('#serialResults');
    if (serialOut) { serialOut.innerHTML = ''; serialOut.hidden = true; }

    var ageDisplay = ageDisplayText(age);

    /* Only claim a correction when one was actually applied. The suffix used
       to print "(corrected from 5.0m)" for an age that was never changed. */
    var wasCorrected = isPreterm && Math.abs(age - rawAge) >= 0.05;
    var correctedSuffix = wasCorrected ? ' (corrected from ' + rawAge.toFixed(1) + 'm)' : '';

    $('#chartStandard').textContent = standardLabel(standard) + ' standard | Age: ' + ageDisplay +
      correctedSuffix +
      ' | ' + (sex === 'male' ? 'Male' : 'Female') +
      (ref ? ' | ' + ref.citation : '');

    var grid = $('#resultsGrid');
    grid.innerHTML = results.map(function (r) {
      var pctClass = pctClassFor(r.pct);
      return '<div class="result-item">' +
        '<div class="result-value ' + pctClass + '">' + percentileText(r) + '</div>' +
        '<div class="result-label">' + r.label + '</div>' +
        '<div style="font-size:var(--text-xs);color:var(--c-text-muted);margin-top:4px">' +
          r.value + ' ' + r.unit + ' | Z: ' + r.z +
        '</div>' +
      '</div>';
    }).join('');

    /* PDF download.
       Attached BEFORE the chart: drawChart() throws when the Chart.js CDN is
       blocked, and that throw used to abort the rest of displayResults, so the
       Download PDF button silently never appeared. */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Growth Percentiles',
          guideline: usePreterm ? ref.label + ' preterm reference' : standardLabel(standard) + ' Standard',
          inputs: [
            { label: 'Sex', value: sex === 'male' ? 'Male' : 'Female' },
            { label: 'Age', value: ageDisplay + correctedSuffix },
            { label: 'Reference', value: standardLabel(standard) + (usePreterm ? ' (' + pmaWeeks.toFixed(1) + 'w PMA)' : '') }
          ],
          outputs: results.map(function (r) {
            return {
              label: r.label,
              value: r.value + ' ' + r.unit + ' · ' + percentileText(r) + 'ile · z=' + r.z,
              emphasis: pdfEmphasisFor(r.pct)
            };
          }),
          references: baseReferences(ref)
        };
      });
    }

    /* Draw chart for first available metric. Chart.js is CDN-only, so the
       charts section only appears when the library actually loaded. */
    var firstMetric = results[0].metric;
    $$('.chart-tab').forEach(function (t) { t.classList.toggle('is-active', t.dataset.metric === firstMetric); });
    currentMetric = firstMetric;
    var chartAge = usePreterm ? pmaWeeks : age;
    if (chartsUsable()) {
      $('#chartsSection').style.display = '';
      drawChart(standard, sex, chartAge, firstMetric, results, usePreterm);
    } else {
      $('#chartsSection').style.display = 'none';
      showChartNote('Growth charts could not be drawn (the chart library did not load). ' +
        'The percentiles above and the PDF are unaffected.');
    }

    focusResults(card, wasHidden);
  }

  /* Results render below the fold on a laptop, so nothing visibly happened
     after Calculate. */
  function focusResults(card, wasHidden) {
    if (wasHidden) {
      var heading = card.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* WHO + CDC always; the preterm citation only when that reference scored. */
  function baseReferences(ref) {
    return [
      'WHO Multicentre Growth Reference Study Group. WHO Child Growth Standards based on length/height, weight and age. Acta Paediatr Suppl. 2006;450:76-85.',
      'Kuczmarski RJ, Ogden CL, Guo SS, et al. 2000 CDC Growth Charts for the United States: methods and development. Vital Health Stat 11. 2002;(246):1-190.',
      ref ? ref.citation : null,
      ref && ref.caveat ? 'Note: ' + ref.caveat : null
    ].filter(Boolean);
  }

  /* ── Serial (longitudinal) mode ──────────────────────────── */
  function serialRowsEl() { return $('#serialRows'); }

  function serialRowCount() {
    var tbody = serialRowsEl();
    return tbody ? tbody.querySelectorAll('tr').length : 0;
  }

  function renumberSerialRows() {
    var rows = serialRowsEl() ? Array.from(serialRowsEl().querySelectorAll('tr')) : [];
    rows.forEach(function (tr, i) {
      var n = i + 1;
      tr.querySelector('.serial-date').setAttribute('aria-label', 'Date, row ' + n);
      tr.querySelector('.serial-age').setAttribute('aria-label', 'Age in months, row ' + n);
      tr.querySelector('.serial-weight').setAttribute('aria-label', 'Weight in kg, row ' + n);
      tr.querySelector('.serial-length').setAttribute('aria-label', 'Length in cm, row ' + n);
      tr.querySelector('.serial-hc').setAttribute('aria-label', 'Head circumference in cm, row ' + n);
      tr.querySelector('.serial-remove').setAttribute('aria-label', 'Remove row ' + n);
    });
    var count = $('#serialRowCount');
    if (count) count.textContent = rows.length + ' / ' + SERIAL_MAX_ROWS + ' rows';
  }

  function numOrBlank(v) { return (v === null || v === undefined || isNaN(v)) ? '' : String(v); }

  /* Append one row to the serial table. vals = {date, ageMonths, weight, length, hc}
     (all optional). Returns the <tr>, or null at the 30-row cap. */
  function addSerialRow(vals) {
    var tbody = serialRowsEl();
    if (!tbody) return null;
    if (serialRowCount() >= SERIAL_MAX_ROWS) {
      showSerialError('The serial table holds at most ' + SERIAL_MAX_ROWS + ' rows.');
      return null;
    }
    vals = vals || {};
    var tr = document.createElement('tr');
    tr.className = 'serial-row';
    tr.innerHTML =
      '<td><input type="date" class="serial-date" value="' + escapeHtml(vals.date || '') + '"></td>' +
      '<td><input type="number" class="serial-age" step="0.1" min="0" max="240" placeholder="mo" value="' + escapeHtml(numOrBlank(vals.ageMonths)) + '"></td>' +
      '<td><input type="number" class="serial-weight" step="0.01" min="0" max="200" placeholder="kg" value="' + escapeHtml(numOrBlank(vals.weight)) + '"></td>' +
      '<td><input type="number" class="serial-length" step="0.1" min="0" max="250" placeholder="cm" value="' + escapeHtml(numOrBlank(vals.length)) + '"></td>' +
      '<td><input type="number" class="serial-hc" step="0.1" min="0" max="80" placeholder="cm" value="' + escapeHtml(numOrBlank(vals.hc)) + '"></td>' +
      '<td><button type="button" class="serial-remove" title="Remove row">&times;</button></td>';
    tbody.appendChild(tr);
    renumberSerialRows();
    return tr;
  }

  function removeSerialRow(tr) {
    if (tr && tr.parentNode) tr.parentNode.removeChild(tr);
    renumberSerialRows();
    markStale(true);
  }

  function clearSerialRows() {
    var tbody = serialRowsEl();
    if (tbody) tbody.innerHTML = '';
    renumberSerialRows();
  }

  function rowIsBlank(tr) {
    return Array.from(tr.querySelectorAll('input')).every(function (i) { return i.value === ''; });
  }

  /* Read the serial table into scoreable points. Returns {points} or {error}.
     Validation mirrors the single-measurement path: raw age >= 0 and every
     value inside LIMITS, each error naming its row. */
  function collectSerialRows(dob) {
    var rows = serialRowsEl() ? Array.from(serialRowsEl().querySelectorAll('tr')) : [];
    var points = [];
    var error = null;
    rows.forEach(function (tr, i) {
      if (error || rowIsBlank(tr)) return;
      var n = 'Row ' + (i + 1) + ': ';
      var date = tr.querySelector('.serial-date').value;
      var ageStr = tr.querySelector('.serial-age').value;
      var weight = parseFloat(tr.querySelector('.serial-weight').value);
      var length = parseFloat(tr.querySelector('.serial-length').value);
      var hc = parseFloat(tr.querySelector('.serial-hc').value);
      var rawAge, label;

      if (date) {
        if (!dob) { error = n + 'enter the date of birth above to use measurement dates, or fill in Age (mo) instead.'; return; }
        rawAge = ageInMonths(dob, date);
        if (rawAge < 0) { error = n + 'measurement date must be on or after the date of birth.'; return; }
        label = date;
      } else if (ageStr !== '') {
        rawAge = parseFloat(ageStr);
        if (isNaN(rawAge) || rawAge < 0) { error = n + 'age must be 0 or more months.'; return; }
        label = rawAge + ' mo';
      } else {
        error = n + 'enter a date or an age in months.';
        return;
      }
      error = ageLimitError(rawAge, n);
      if (error) return;

      [['weight', weight], ['length', length], ['hc', hc]].forEach(function (pair) {
        if (error) return;
        error = limitError(pair[0], pair[1], n);
      });
      if (error) return;

      if (isNaN(weight) && isNaN(length) && isNaN(hc)) {
        error = n + 'enter at least one measurement (weight, length, or head circumference).';
        return;
      }

      points.push({ rawAge: rawAge, weight: weight, length: length, hc: hc, label: label, date: date || null, row: i + 1 });
    });
    if (error) return { error: error };
    return { points: points };
  }

  function calculateSerial(sex, dob, isPreterm, gaWeeks) {
    if (isPreterm && (isNaN(gaWeeks) || gaWeeks < GA_WEEKS_MIN || gaWeeks > GA_WEEKS_MAX)) {
      showError('Enter the gestational age at birth in weeks (' + GA_WEEKS_MIN + '–' +
        GA_WEEKS_MAX + ') to correct for prematurity, or untick "Preterm infant".');
      return;
    }
    var refGate = pretermRefGateError(isPreterm, gaWeeks);
    if (refGate) { showError(refGate); return; }

    var collected = collectSerialRows(dob);
    if (collected.error) { showError(collected.error); return; }
    var points = collected.points;
    if (!points.length) {
      showError('Add at least one serial measurement row (a date or age plus weight, length, or head circumference).');
      return;
    }

    points.sort(function (a, b) { return a.rawAge - b.rawAge; });
    var scored = points.map(function (p) { return scorePoint(p, sex, isPreterm, gaWeeks); });

    var allResults = [];
    var unavailable = [];
    scored.forEach(function (s) {
      allResults = allResults.concat(s.results);
      s.unavailable.forEach(function (u) { if (unavailable.indexOf(u) < 0) unavailable.push(u); });
    });
    if (!allResults.length) {
      showError(unavailable.length
        ? unavailable.join(' ')
        : 'No row could be scored. Enter at least one measurement per row.');
      return;
    }

    /* Mixed-reference guard: points straddling the WHO/CDC boundary (24 mo) or
       the preterm->WHO handoff are not on one curve set. Plot the largest
       group and say which points were left off the chart. */
    var groups = {};
    scored.forEach(function (s) {
      if (!s.results.length) return;
      (groups[s.standard] = groups[s.standard] || []).push(s);
    });
    var plotStandard = null;
    Object.keys(groups).forEach(function (k) {
      if (plotStandard === null || groups[k].length > groups[plotStandard].length) plotStandard = k;
    });
    var plotScored = groups[plotStandard];
    var plotResults = [];
    plotScored.forEach(function (s) { plotResults = plotResults.concat(s.results); });
    var offChart = [];
    Object.keys(groups).forEach(function (k) {
      if (k === plotStandard) return;
      groups[k].forEach(function (s) { offChart.push(s.point.label + ' (' + standardLabel(k) + ')'); });
    });
    var note = offChart.length
      ? 'The chart plots the ' + standardLabel(plotStandard) + ' curves. ' + offChart.length +
        ' point' + (offChart.length > 1 ? 's' : '') + ' scored against a different reference and ' +
        (offChart.length > 1 ? 'are' : 'is') + ' listed in the table but not drawn: ' + offChart.join(', ') + '.'
      : '';
    var usePreterm = !!PRETERM_REFS[plotStandard];
    var ref = usePreterm ? PRETERM_REFS[plotStandard] : null;

    /* Selected-reference notes (independent of which group got plotted):
       how many points fell past the reference's PMA ceiling, and the
       intrauterine caveat when Olsen scored any postnatal point. */
    var selRef = isPreterm ? PRETERM_REFS[pretermRefId] : null;
    var handedOff = scored.filter(function (s) { return s.handoffNote; }).length;
    var handoffNote = (selRef && handedOff)
      ? selRef.label + ' covers ' + selRef.minGaWeeks + '–' + selRef.maxGaWeeks + ' wk post-menstrual age; ' +
        handedOff + ' point' + (handedOff > 1 ? 's' : '') + ' beyond ' + selRef.maxGaWeeks + ' wk PMA ' +
        (handedOff > 1 ? 'were' : 'was') + ' scored against WHO/CDC using corrected age.'
      : '';
    var caveatPts = (selRef && selRef.caveat && groups[selRef.id]) ? groups[selRef.id].length : 0;
    var caveatNote = caveatPts
      ? (caveatPts > 1
          ? 'Caution: ' + caveatPts + ' postnatal points are joined into a line on ' + selRef.label +
            ', a birth-size reference. That line is not a validated postnatal growth trajectory. '
          : '') + selRef.caveat
      : '';

    showError('');

    if (window.TinyTrack) {
      window.TinyTrack.calcUsed('growth', {
        standard: plotStandard,
        sex: sex,
        is_serial: true,
        points: scored.length,
        metrics_calculated: allResults.length,
        is_preterm: isPreterm,
        gestational_age_weeks: gaWeeks,
        preterm_reference: isPreterm ? pretermRefId : null,
        fenton_used: usePreterm,
        mixed_references: offChart.length > 0,
        calculation_success: true,
        timestamp: Date.now()
      });
    }

    scored.forEach(function (s) {
      if (!s.results.length) return;
      saveMeasurementToLocal(sex, dob || null, s.point.date, s.point.weight, s.point.length, s.point.hc, s.results);
    });

    lastScored = {
      isSerial: true,
      standard: plotStandard,
      sex: sex,
      chartAge: null,
      usePreterm: usePreterm,
      plotResults: plotResults
    };

    displaySerialResults(scored, plotStandard, plotResults, sex, isPreterm, gaWeeks, usePreterm, ref,
      [note, handoffNote, caveatNote].concat(unavailable).filter(Boolean).join(' '));
  }

  /* z change between consecutive same-metric points. Only comparable when
     both were scored on the same reference. */
  function deltaText(curr, prev) {
    if (!prev || prev.standard !== curr.standard) return { text: '—', cls: '' };
    var d = curr.z - prev.z;
    var s = (d > 0 ? '+' : '') + d.toFixed(2);
    /* |dz| >= 0.67 is roughly one major percentile line crossed (3-10-25-50-75-90-97). */
    return { text: s, cls: Math.abs(d) >= 0.67 ? 'is-warning' : '' };
  }

  function displaySerialResults(scored, plotStandard, plotResults, sex, isPreterm, gaWeeks, usePreterm, ref, note) {
    var card = $('#resultsCard');
    var wasHidden = card.style.display === 'none';
    card.style.display = '';
    markStale(false);
    showMetricNote(note || '');

    var first = scored[0], last = scored[scored.length - 1];
    var spanText = first.point.label + ' → ' + last.point.label;
    $('#chartStandard').textContent = 'Serial: ' + scored.length + ' point' + (scored.length > 1 ? 's' : '') +
      ' | ' + spanText +
      ' | ' + (sex === 'male' ? 'Male' : 'Female') +
      (isPreterm ? ' | GA ' + gaWeeks + ' wk, corrected age' : '') +
      ' | Chart: ' + standardLabel(plotStandard) +
      (ref ? ' | ' + ref.citation : '');

    $('#resultsGrid').innerHTML = '';

    /* Table: one row per point x metric, with dz vs the previous same-metric point. */
    var prevByMetric = {};
    var body = '';
    scored.forEach(function (s) {
      s.results.forEach(function (r) {
        var d = deltaText(r, prevByMetric[r.metric]);
        prevByMetric[r.metric] = r;
        var ageCell = isPreterm && Math.abs(s.age - s.rawAge) >= 0.05
          ? ageDisplayText(s.age) + ' corr.'
          : ageDisplayText(s.age);
        if (s.usePreterm) ageCell = s.pmaWeeks.toFixed(1) + ' wk PMA';
        body += '<tr>' +
          '<td>' + escapeHtml(s.point.label) + '</td>' +
          '<td>' + escapeHtml(ageCell) + '</td>' +
          '<td>' + escapeHtml(r.label) + '</td>' +
          '<td>' + r.value + ' ' + r.unit + '</td>' +
          '<td class="' + pctClassFor(r.pct) + '">' + percentileText(r, 1) + '</td>' +
          '<td>' + r.z.toFixed(2) + '</td>' +
          '<td class="' + d.cls + '">' + d.text + '</td>' +
        '</tr>';
      });
    });
    var out = $('#serialResults');
    out.innerHTML =
      '<div class="serial-table-wrap"><table class="serial-results" aria-label="Serial growth results">' +
        '<thead><tr><th scope="col">Date / age</th><th scope="col">Age used</th><th scope="col">Metric</th>' +
        '<th scope="col">Value</th><th scope="col">Percentile</th><th scope="col">z</th><th scope="col">Δz</th></tr></thead>' +
        '<tbody>' + body + '</tbody></table></div>';
    out.hidden = false;

    /* Trend summary for the PDF: first -> last z per metric. */
    var trend = [];
    ['weight', 'length', 'hc'].forEach(function (m) {
      var rs = plotResults.filter(function (r) { return r.metric === m; });
      if (rs.length < 2) return;
      var a = rs[0], b = rs[rs.length - 1];
      var dz = b.z - a.z;
      trend.push(a.label.split(' (')[0] + ' z ' + a.z.toFixed(2) + ' → ' + b.z.toFixed(2) +
        ' (' + a.pointLabel + ' → ' + b.pointLabel + ')' +
        (Math.abs(dz) >= 1.34 ? ', crossed 2 major percentile lines' : Math.abs(dz) >= 0.67 ? ', crossed 1 major percentile line' : ''));
    });

    /* PDF download. Attached BEFORE the chart (see displayResults). */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var outputs = [];
        scored.forEach(function (s) {
          s.results.forEach(function (r) {
            outputs.push({
              label: s.point.label + ' · ' + r.label,
              value: r.value + ' ' + r.unit + ' · ' + percentileText(r, 1) + 'ile · z=' + r.z.toFixed(2),
              emphasis: pdfEmphasisFor(r.pct)
            });
          });
        });
        return {
          calculator: 'Growth Percentiles (serial)',
          guideline: usePreterm ? ref.label + ' preterm reference' : standardLabel(plotStandard) + ' Standard',
          inputs: [
            { label: 'Sex', value: sex === 'male' ? 'Male' : 'Female' },
            { label: 'Points', value: String(scored.length) },
            { label: 'Span', value: spanText },
            { label: 'Reference', value: standardLabel(plotStandard) + (isPreterm ? ' (GA ' + gaWeeks + ' wk)' : '') }
          ],
          outputs: outputs,
          summary: [trend.length ? trend.join('. ') + '.' : '', note || ''].filter(Boolean).join(' ') || undefined,
          references: baseReferences(ref)
        };
      });
    }

    var firstMetric = plotResults[0].metric;
    $$('.chart-tab').forEach(function (t) { t.classList.toggle('is-active', t.dataset.metric === firstMetric); });
    currentMetric = firstMetric;
    if (chartsUsable()) {
      $('#chartsSection').style.display = '';
      drawChart(plotStandard, sex, null, firstMetric, plotResults, usePreterm);
    } else {
      $('#chartsSection').style.display = 'none';
      showChartNote('Growth charts could not be drawn (the chart library did not load). ' +
        'The percentiles above and the PDF are unaffected.');
    }

    focusResults(card, wasHidden);
  }

  /* ── Chart rendering ─────────────────────────────────────── */
  function drawChart(standard, sex, age, metric, results, usePreterm) {
    var table = getTable(standard, sex, metric);
    var isPretermStd = !!PRETERM_REFS[standard];
    /* The tab used to activate while the previous metric's chart stayed on
       canvas, so a weight chart sat under a "Head Circumference" tab. */
    if (!table) {
      if (chart) { chart.destroy(); chart = null; }
      showChartRef(null);
      showChartNote(metric === 'hc'
        ? HC_UNAVAILABLE
        : 'No reference chart is available for this measurement at this age.');
      return;
    }
    if (!chartsUsable()) {
      if (chart) { chart.destroy(); chart = null; }
      showChartNote('Growth charts could not be drawn (the chart library did not load). ' +
        'The percentiles above and the PDF are unaffected.');
      return;
    }
    showChartNote('');
    showChartRef(standard);

    var canvas = $('#growthChart');
    if (chart) chart.destroy();

    var percentiles = [3, 10, 25, 50, 75, 90, 97];
    var datasets = [];

    /* Percentile curves */
    var step = isPretermStd ? 0.5 : (standard === 'WHO' ? 0.5 : 3);
    var xOf = function (a) { return isPretermStd ? a : (standard === 'WHO' ? a : a / 12); };
    percentiles.forEach(function (p) {
      var curve = LMS.percentileCurve(table, p, step);
      var label = p + 'th';
      if (p === 50) label = '50th (median)';
      datasets.push(ChartHelpers.percentileDataset(
        label,
        curve.map(function (pt) { return { x: xOf(pt.age), y: pt.value }; }),
        p
      ));
    });

    /* Patient points: every scored result for this metric, each at its own
       age (serial mode), sorted so the connecting line does not zig-zag. */
    var points = results
      .filter(function (r) { return r.metric === metric; })
      .map(function (r) {
        var a = (r.chartAge !== undefined && r.chartAge !== null) ? r.chartAge : age;
        return { x: xOf(a), y: r.value, pointLabel: r.pointLabel || null };
      })
      .sort(function (a, b) { return a.x - b.x; });
    if (points.length) {
      datasets.push(ChartHelpers.patientPointDataset('Patient', points));
    }

    /* Preterm x is post-menstrual age (GA at birth + postnatal weeks), not GA. */
    var xLabel = isPretermStd ? 'Post-menstrual Age (weeks)' : (standard === 'WHO' ? 'Age (months)' : 'Age (years)');
    var yLabels = { weight: 'Weight (kg)', length: isPretermStd ? 'Length (cm)' : (standard === 'WHO' ? 'Length (cm)' : 'Height (cm)'), hc: 'Head Circumference (cm)' };
    var config = ChartHelpers.baseChartConfig(xLabel, yLabels[metric] || 'Value');

    config.data = { datasets: datasets };
    config.options.scales.x.type = 'linear';
    config.options.plugins.tooltip.callbacks = {
      title: function (items) {
        var x = items[0].parsed.x;
        if (isPretermStd) return x.toFixed(1) + ' wk PMA';
        return standard === 'WHO' ? x.toFixed(1) + ' months' : x.toFixed(1) + ' years';
      },
      label: function (item) {
        if (item.dataset.label === 'Patient') {
          var text = item.parsed.y.toFixed(1) + ' ' + (yLabels[metric] || '').split(' ').pop().replace('(','').replace(')','');
          var raw = item.raw || {};
          return raw.pointLabel ? text + ' · ' + raw.pointLabel : text;
        }
        return item.dataset.label + ': ' + item.parsed.y.toFixed(1);
      }
    };

    try {
      chart = new Chart(canvas, config);
    } catch (e) {
      chart = null;
      showChartNote('Growth charts could not be drawn (the chart library did not load). ' +
        'The percentiles above and the PDF are unaffected.');
    }
  }

  /* ── Event listeners ─────────────────────────────────────── */
  function init() {
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      /* Track clear action */
      if (window.TinyTrack) {
        window.TinyTrack.buttonClick('clear-btn', 'Clear Form', 'growth-calculator');
      }

      $('#sex').value = '';
      $('#dob').value = '';
      $('#measureDate').value = '';
      $('#weight').value = '';
      $('#length').value = '';
      $('#headCirc').value = '';
      $('#isPreterm').checked = false;
      $('#gaWeeks').value = '';
      $('#pretermRow').style.display = 'none';
      var refSel = $('#pretermRef');
      if (refSel) refSel.value = DEFAULT_PRETERM_REF;
      pretermRefId = DEFAULT_PRETERM_REF;
      var serialEl = $('#isSerial');
      if (serialEl) { serialEl.checked = false; setSerialMode(false); }
      clearSerialRows();
      var paste = $('#pasteArea');
      if (paste) paste.value = '';
      showSerialError('');
      var serialOut = $('#serialResults');
      if (serialOut) { serialOut.innerHTML = ''; serialOut.hidden = true; }
      showError('');
      showChartNote('');
      showMetricNote('');
      showChartRef(null);
      markStale(false);
      lastScored = null;
      $('#resultsCard').style.display = 'none';
      $('#chartsSection').style.display = 'none';
      if (chart) { chart.destroy(); chart = null; }
    });

    $('#isPreterm').addEventListener('change', function () {
      /* Track preterm toggle */
      if (window.TinyTrack) {
        window.TinyTrack.event('preterm_toggle', {
          enabled: this.checked,
          context: 'growth-calculator',
          timestamp: Date.now()
        });
      }

      $('#pretermRow').style.display = this.checked ? '' : 'none';
    });

    var refSelect = $('#pretermRef');
    if (refSelect) {
      refSelect.value = pretermRefId;
      refSelect.addEventListener('change', function () {
        pretermRefId = PRETERM_REFS[this.value] ? this.value : DEFAULT_PRETERM_REF;
        if (window.TinyTrack) {
          window.TinyTrack.event('preterm_reference', { reference: pretermRefId, context: 'growth-calculator', timestamp: Date.now() });
        }
      });
    }

    /* Default measurement date to today (local calendar day, not UTC) */
    $('#measureDate').value = localTodayISO();

    /* Any change to an input invalidates the rendered percentiles. */
    ['#sex', '#dob', '#measureDate', '#weight', '#length', '#headCirc', '#isPreterm', '#gaWeeks', '#pretermRef', '#isSerial']
      .forEach(function (sel) {
        var el = $(sel);
        if (!el) return;
        el.addEventListener('input', function () { markStale(true); });
        el.addEventListener('change', function () { markStale(true); });
        el.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') { ev.preventDefault(); calculate(); }
        });
      });

    /* Serial mode wiring */
    var serialToggle = $('#isSerial');
    if (serialToggle) {
      serialToggle.addEventListener('change', function () {
        setSerialMode(this.checked);
        if (window.TinyTrack) {
          window.TinyTrack.event('serial_toggle', { enabled: this.checked, context: 'growth-calculator', timestamp: Date.now() });
        }
      });
    }
    var addRowBtn = $('#addRowBtn');
    if (addRowBtn) {
      addRowBtn.addEventListener('click', function () {
        showSerialError('');
        var tr = addSerialRow();
        if (tr) { tr.querySelector('.serial-date').focus(); markStale(true); }
      });
    }
    var tbody = serialRowsEl();
    if (tbody) {
      tbody.addEventListener('click', function (ev) {
        var btn = ev.target.closest('.serial-remove');
        if (btn) removeSerialRow(btn.closest('tr'));
      });
      tbody.addEventListener('input', function () { markStale(true); });
      tbody.addEventListener('change', function () { markStale(true); });
      tbody.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); calculate(); }
      });
    }
    var pasteToggle = $('#pasteToggleBtn');
    var pasteBox = $('#pasteBox');
    if (pasteToggle && pasteBox) {
      pasteToggle.addEventListener('click', function () {
        var open = pasteBox.hidden;
        pasteBox.hidden = !open;
        pasteToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) $('#pasteArea').focus();
      });
    }
    var parseBtn = $('#parsePasteBtn');
    if (parseBtn) parseBtn.addEventListener('click', parsePasteIntoRows);

    /* Chart metric tabs: redraw from the last scored set (single or serial). */
    $$('.chart-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.chart-tab').forEach(function (t) { t.classList.remove('is-active'); });
        tab.classList.add('is-active');
        var metric = tab.dataset.metric;
        if (!lastScored) return;
        currentMetric = metric;
        drawChart(lastScored.standard, lastScored.sex, lastScored.chartAge, metric, lastScored.plotResults, lastScored.usePreterm);
      });
    });
  }

  function setSerialMode(on) {
    var card = $('#serialCard');
    if (card) card.style.display = on ? '' : 'none';
    /* The single measurement inputs are ignored in serial mode; dim and
       disable them so it is obvious which set Calculate will read. */
    ['#measureDate', '#weight', '#length', '#headCirc'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.disabled = !!on;
    });
    var single = $('#singleInputs');
    if (single) single.classList.toggle('is-disabled', !!on);
    if (on && serialRowCount() === 0) {
      for (var i = 0; i < 3; i++) addSerialRow();
    }
  }

  function parsePasteIntoRows() {
    var area = $('#pasteArea');
    if (!area) return;
    if (!window.GrowthSerial) {
      showSerialError('The paste parser (serial-parse.js) did not load. Reload the page, or use “Add row” to enter measurements.');
      return;
    }
    var parsed = window.GrowthSerial.parsePastedRows(area.value, LIMITS);
    if (!parsed.rows.length && !parsed.skipped.length) {
      showSerialError('Nothing to parse. Paste one measurement per line: date or age, weight, length, head circumference.');
      return;
    }
    /* Replace blank rows, keep rows the user already filled. */
    Array.from(serialRowsEl().querySelectorAll('tr')).forEach(function (tr) { if (rowIsBlank(tr)) tr.parentNode.removeChild(tr); });
    var added = 0, capped = 0;
    parsed.rows.forEach(function (r) {
      if (serialRowCount() >= SERIAL_MAX_ROWS) { capped++; return; }
      addSerialRow(r);
      added++;
    });
    renumberSerialRows();
    var msgs = parsed.skipped.map(function (s) { return 'line ' + s.line + ': ' + s.reason; });
    if (capped) msgs.push(capped + ' row' + (capped > 1 ? 's' : '') + ' not added: the table holds at most ' + SERIAL_MAX_ROWS + ' rows');
    showSerialError(msgs.length
      ? 'Added ' + added + ' row' + (added === 1 ? '' : 's') + '. Skipped ' + (parsed.skipped.length + capped) + ': ' + msgs.join('; ') + '.'
      : '');
    if (added) { area.value = ''; markStale(true); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
