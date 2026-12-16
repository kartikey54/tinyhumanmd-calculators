/* ================================================================
   TinyHumanMD | Bilirubin Risk Calculator (AAP 2022)
   ================================================================ */
(function () {
  'use strict';

  var thresholdData = null;
  /* Tri-state on purpose: `undefined` = the soft-fail fetch is still in
     flight, `null` = it failed. calculate() must not render a "did not load"
     card while the file is merely slow (see the guard in calculate()). */
  var bhutaniData;
  var followUpData;
  var chart = null;
  var $ = function (s) { return document.querySelector(s); };

  /* Everything written into the results card via innerHTML below comes from
     the shipped JSON reference files, but it is still guideline prose being
     interpolated into markup, so escape it rather than trusting it. */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* Population gates. The AAP 2022 threshold curves shipped in
     data/bili-thresholds.json run from 0 to 96 postnatal hours, so that is
     the domain this tool can answer for; TSB bounds are the page's own
     #tsbLevel min/max. HTML min/max does not stop a pasted value, so both
     are re-checked here per AGENTS.md. */
  var AGE_MIN_HOURS = 0;
  var AGE_MAX_HOURS = 96;
  var TSB_MIN = 0.1;
  var TSB_MAX = 40;

  /* Bhutani 1999 nomogram gates (data/bili-bhutani.json). The percentile
     tracks are only defined from 12 h to 144 h, and the nomogram population
     was 35+ wk / 36+ wk near-term newborns, so no zone is reported outside
     that. Deliberately NOT the same domain as the AAP curves above: a patient
     at 0-11 h legitimately has no Bhutani zone even though the tool can still
     answer the AAP threshold question. Gated in JS per AGENTS.md. */
  var BHUTANI_MIN_HOURS = 12;
  var BHUTANI_MAX_HOURS = 144;
  var BHUTANI_MIN_GA_WEEKS = 35;
  /* Fallback reading-error tolerance if the data file omits toleranceMgDl.
     Source: bili-bhutani.json _meta.gaps / accuracyNote (Bhutani 1999 Fig 2
     is hand-smoothed; digitized values carry ~+/-0.3 mg/dL of reading error). */
  var BHUTANI_TOLERANCE_MGDL = 0.3;

  /* AAP 2022 Figure 7 applies only from 12 h after birth (Kemper AR et al.
     Pediatrics 2022;150:e2022058859, KAS 24 + Fig 7 preconditions). */
  var FOLLOWUP_MIN_HOURS = 12;

  /* Inline validation, per AGENTS.md ("Errors must be inline, never alert()"). */
  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* Changing the TSB or a risk factor after an assessment used to leave
     "Continue routine monitoring" on screen for a level well above the
     exchange threshold. Mark the whole card stale until Assess Risk re-runs. */
  function markStale(on) {
    var card = $('#resultsCard');
    if (!card || card.style.display === 'none') return;
    card.classList.toggle('is-stale', !!on);
    var notice = $('#staleNotice');
    if (notice) notice.hidden = !on;
    var chartSection = $('#chartSection');
    if (chartSection) chartSection.classList.toggle('is-stale', !!on);
  }

  function showChartNote(msg) {
    var el = $('#chartNote');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  /* Same show/hide-with-`hidden` shape as showChartNote above. Carries the
     mandatory "approximate" labelling for the Bhutani zone tile, plus the
     near-boundary advice when the TSB sits inside the digitization tolerance
     of a percentile track. Returns the plain-text form for the PDF. */
  function showBhutaniNote(zoneResult) {
    var el = $('#bhutaniNote');
    var lines = [];
    if (zoneResult && zoneResult.applicable) {
      lines.push('Bhutani risk zone: ' + zoneResult.label + ' (' + zoneResult.percentileRange +
        '). Screening designation only, not a treatment threshold.');
      lines.push('Zone is approximate (digitized from Bhutani 1999 Figure 2); values carry about +/-' +
        zoneResult.toleranceMgDl.toFixed(1) + ' mg/dL of reading error.');
      if (zoneResult.nearBoundary) {
        lines.push('Near boundary: this TSB is within ' + zoneResult.toleranceMgDl.toFixed(1) +
          ' mg/dL BELOW the next percentile track, a gap a figure reading cannot resolve, ' +
          'so consider treating it as the next higher zone.');
      }
      /* Derivation population, verbatim from the data file (Bhutani 1999):
         direct-Coombs-negative infants only, no phototherapy before 60 h, no
         adjustment for GA or neurotoxicity risk factors. The file's trailing
         "AAP 2022 explicitly REPLACED..." clause cites a sibling JSON file by
         name, which is meaningless on screen, so it is trimmed and the next
         line says the same thing in UI terms. */
      var population = (bhutaniData && bhutaniData._meta && bhutaniData._meta.populationCaveat) || '';
      population = population.split('AAP 2022 explicitly')[0].trim();
      if (population) lines.push(population);
      lines.push('AAP 2022 replaced this nomogram for follow-up decisions; use the follow-up block below.');
    } else if (zoneResult) {
      lines.push('Bhutani risk zone: not applicable. ' + zoneResult.reason);
    }
    if (!el) return lines.join(' ');
    if (!lines.length) { el.hidden = true; el.innerHTML = ''; return ''; }
    el.innerHTML = lines.map(function (t, i) {
      return '<p' + (i === 0 ? ' class="followup-lead"' : '') + '>' + esc(t) + '</p>';
    }).join('') +
      '<p class="followup-cite">Bhutani VK, Johnson L, Sivieri EM. Pediatrics. 1999;103(1):6-14, Figure 2.</p>';
    el.hidden = false;
    return lines.join(' ');
  }

  /* ── AAP 2022 post-discharge follow-up block ─────────────────
     Kemper AR et al. Pediatrics 2022;150:e2022058859. Keyed off the margin the
     tool already computes (phototherapy threshold - TSB). Rendered BEFORE the
     chart try/catch in displayResults so a blocked Chart.js CDN cannot take it
     down with the nomogram. Returns the plain-text form for the PDF row. */
  /* Guideline sentences are selected by CONTENT, never by array position: a
     reorder or insertion in the JSON would otherwise silently swap which
     sentence a clinician reads, with no test failing. */
  function pickSentence(arr, re, fallback) {
    var list = arr || [];
    for (var i = 0; i < list.length; i++) if (re.test(list[i])) return list[i];
    return fallback;
  }

  function showFollowUp(marginBelowPhoto, age, ga, hasRisk) {
    var el = $('#followUpBlock');
    if (!followUpData || !followUpData.postdischargeFollowUp) {
      if (el) { el.hidden = true; el.innerHTML = ''; }
      return '';
    }
    var fu = followUpData.postdischargeFollowUp;
    var pre = fu.preconditions || [];
    var html = '<h3 class="followup-title">AAP 2022 post-discharge follow-up</h3>';
    var plain = '';

    if (!(marginBelowPhoto > 0)) {
      /* TSB at or above the phototherapy threshold: Figure 7 exits to
         "begin phototherapy" and publishes no band (see the file's
         _meta.gaps[0]). The risk banner already carries the action. */
      plain = 'TSB is at or above the phototherapy threshold: begin phototherapy. ' +
        'Figure 7 post-discharge follow-up timing does not apply.';
      html += '<p class="followup-lead">' + esc(plain) + '</p>';
    } else if (age < FOLLOWUP_MIN_HOURS) {
      /* Verbatim Figure 7 applicability + the guideline's only stated
         fallback for an early discharge. */
      plain = pickSentence(pre, /discharged before 12 hours of age/,
        'Any infant discharged before 12 hours of age should have a follow-up ' +
        'bilirubin measure between 24 and 48 hours of age.');
      html += '<p class="followup-lead">Figure 7 does not apply below ' + FOLLOWUP_MIN_HOURS +
        ' hours of age.</p>' + '<p>' + esc(plain) + '</p>';
    } else {
      var band = followUpBand(marginBelowPhoto);
      if (!band) {
        if (el) { el.hidden = true; el.innerHTML = ''; }
        return '';
      }
      var rows = followUpSubrows(band, age);
      html += '<p class="followup-lead">Phototherapy threshold minus TSB = ' +
        marginBelowPhoto.toFixed(1) + ' mg/dL &rarr; Figure 7 band ' + esc(band.bandLabel) + '</p>';

      var notes = [];
      var parts = [];
      html += '<ul class="followup-list">';
      rows.forEach(function (r) {
        html += '<li><strong>' + esc(r.condition) + ':</strong> ' + esc(r.recommendation);
        if (r.options && r.options.length) {
          html += '<span class="followup-options">Options:</span><ul>' +
            r.options.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ul>';
        }
        html += '</li>';
        parts.push(r.condition + ': ' + r.recommendation +
          (r.options && r.options.length ? ' (options: ' + r.options.join('; ') + ')' : ''));
        (r.footnoteRefs || []).forEach(function (k) {
          var t = fu.footnotes && fu.footnotes[k];
          if (t && notes.indexOf(t) === -1) notes.push(t);
        });
      });
      html += '</ul>';
      notes.forEach(function (t) { html += '<p class="followup-footnote">' + esc(t) + '</p>'; });
      plain = 'Band ' + band.bandLabel + ' - ' + parts.join(' | ');

      /* Verbatim guideline sentence rather than an invented instruction. It is
         shown on every band, NOT gated on the risk checklist: the checklist
         collects AAP Table 2 NEUROTOXICITY factors, whose effect is already
         baked into the threshold (and therefore into this margin), while the
         Table 1 factors this sentence is about are never collected here. */
      var riskNote = pickSentence(fu.additionalText, /risk factors \(Table 1\)/,
        'The timing of postdischarge follow-up (Fig 7) should also take into consideration the ' +
        'presence of other hyperbilirubinemia risk factors (Table 1).');
      var riskScope = 'Table 1 risk factors are not collected by this tool. The Table 2 ' +
        'neurotoxicity risk factors entered above are already reflected in the phototherapy ' +
        'threshold, and therefore in the margin above.';
      html += '<p class="followup-footnote">' + esc(riskNote) + ' ' + esc(riskScope) + '</p>';
      plain += ' | ' + riskNote + ' ' + riskScope;
    }

    /* Applicability caveat, verbatim from Figure 7, on every branch. */
    var applicability = pickSentence(pre, /only applicable for infants at least/, '');
    if (applicability) html += '<p class="followup-footnote">' + esc(applicability) + '</p>';
    html += '<p class="followup-cite">Kemper AR et al. Pediatrics 2022;150:e2022058859' +
      (followUpData._meta && followUpData._meta.tableReference
        ? ' &mdash; ' + esc(followUpData._meta.tableReference) : '') + '.</p>';

    if (el) { el.innerHTML = html; el.hidden = false; }
    return plain;
  }

  /* ── Load threshold data ─────────────────────────────────── */
  fetch('../data/bili-thresholds.json')
    .then(function (r) { return r.json(); })
    .then(function (d) {
      thresholdData = d;
      buildRiskChecklist(d.riskFactors);
    });

  /* Both additions are soft-fail: a missing or malformed file leaves the
     variable null and the corresponding block simply does not render. The AAP
     phototherapy/exchange answer must never depend on them. */
  fetch('../data/bili-bhutani.json')
    .then(function (r) { return r.json(); })
    .then(function (d) { bhutaniData = d; })
    .catch(function () { bhutaniData = null; });

  fetch('../data/bili-aap2022-followup.json')
    .then(function (r) { return r.json(); })
    .then(function (d) { followUpData = d; })
    .catch(function () { followUpData = null; });

  function buildRiskChecklist(factors) {
    var el = $('#riskChecklist');
    el.innerHTML = factors.map(function (f) {
      return '<label class="risk-check"><input type="checkbox" value="' + f.id + '" /> ' + f.label + '</label>';
    }).join('');
  }

  /* ── Interpolate threshold at a given age ────────────────── */
  function interpolateThreshold(curve, age) {
    if (!curve || curve.length === 0) return null;
    if (age <= curve[0].age) return curve[0].threshold;
    if (age >= curve[curve.length - 1].age) return curve[curve.length - 1].threshold;
    for (var i = 0; i < curve.length - 1; i++) {
      if (age >= curve[i].age && age <= curve[i + 1].age) {
        var frac = (age - curve[i].age) / (curve[i + 1].age - curve[i].age);
        return curve[i].threshold + frac * (curve[i + 1].threshold - curve[i].threshold);
      }
    }
    return null;
  }

  /* ── Bhutani 1999 risk zone (APPROXIMATE) ────────────────────
     Bhutani VK, Johnson L, Sivieri EM. Pediatrics. 1999;103(1):6-14, Figure 2.
     A percentile-of-TSB designation, NOT a treatment threshold: the AAP 2022
     phototherapy/exchange decision above is unaffected by it, and AAP 2022
     itself replaced this nomogram for follow-up timing.

     The percentile tracks are digitized from the figure (the paper publishes
     no numeric table), so every value carries ~+/-0.3 mg/dL of reading error
     and the zone must always be presented as approximate. The tracks are not
     monotonic in age (see bili-bhutani.json _meta.monotonicityNote), which is
     fine here: each zone is read at a single age.

     Reuses interpolateThreshold() verbatim by storing the tracks in the same
     {age, threshold} row shape as data/bili-thresholds.json.

     @param {number} hours postnatal age in hours
     @param {number} tsb total serum bilirubin, mg/dL
     @param {number} gaWeeks gestational age in weeks
     @returns {object} {applicable:false, reason} outside the nomogram's
       domain, else {applicable:true, zone, label, percentileRange,
       nearBoundary, ...} */
  function bhutaniZone(hours, tsb, gaWeeks) {
    if (!bhutaniData || !bhutaniData.percentiles) {
      return { applicable: false, reason: 'The Bhutani nomogram reference data did not load.' };
    }
    if (typeof hours !== 'number' || isNaN(hours) || typeof tsb !== 'number' || isNaN(tsb)) {
      return { applicable: false, reason: 'Postnatal age and TSB are required.' };
    }
    if (hours < BHUTANI_MIN_HOURS || hours > BHUTANI_MAX_HOURS) {
      return {
        applicable: false,
        reason: 'Not applicable: the Bhutani nomogram is only defined from ' +
          BHUTANI_MIN_HOURS + ' to ' + BHUTANI_MAX_HOURS + ' hours, and this patient is ' +
          hours + ' hours old.'
      };
    }
    var ga = typeof gaWeeks === 'number' ? gaWeeks : parseFloat(gaWeeks);
    if (isNaN(ga) || ga < BHUTANI_MIN_GA_WEEKS) {
      return {
        applicable: false,
        reason: 'Not applicable: the Bhutani nomogram was derived in newborns of ' +
          BHUTANI_MIN_GA_WEEKS + ' weeks of gestation or more.'
      };
    }

    var p = bhutaniData.percentiles;
    var p40 = interpolateThreshold(p.p40, hours);
    var p75 = interpolateThreshold(p.p75, hours);
    var p95 = interpolateThreshold(p.p95, hours);
    if (p40 === null || p75 === null || p95 === null) {
      return { applicable: false, reason: 'Not applicable: no nomogram values at ' + hours + ' hours.' };
    }

    var zone, label, range;
    if (tsb >= p95)      { zone = 'high';              label = 'High';              range = 'at or above the 95th percentile'; }
    else if (tsb >= p75) { zone = 'high-intermediate'; label = 'High-intermediate'; range = '75th to <95th percentile'; }
    else if (tsb >= p40) { zone = 'low-intermediate';  label = 'Low-intermediate';  range = '40th to <75th percentile'; }
    else                 { zone = 'low';               label = 'Low';               range = 'below the 40th percentile'; }

    /* Digitization tolerance. A TSB this close to a track cannot be resolved
       into one zone by a figure reading, so the safe call is the higher zone. */
    var tol = typeof bhutaniData.toleranceMgDl === 'number'
      ? bhutaniData.toleranceMgDl : BHUTANI_TOLERANCE_MGDL;
    /* Only the BELOW side warrants "treat as the higher zone". A TSB just
       ABOVE a track is already reported as the higher zone, so escalating
       again is unsupported, and in the top (>=95th) zone no higher zone
       exists at all. So measure the gap up to the nearest track ABOVE the
       TSB, not a symmetric distance.
       1e-9 slack: TSB and the tracks are both on a 0.1 mg/dL grid, so an
       exactly-at-tolerance gap can land at 0.30000000000000004 in binary
       floating point and must still count as near-boundary. */
    var above = [p40, p75, p95].filter(function (v) { return v > tsb; });
    var nearBoundary = above.length > 0 &&
      (Math.min.apply(null, above) - tsb) <= tol + 1e-9;

    return {
      applicable: true,
      zone: zone,
      label: label,
      percentileRange: range,
      p40: p40,
      p75: p75,
      p95: p95,
      toleranceMgDl: tol,
      nearBoundary: nearBoundary,
      approximate: true
    };
  }

  /* ── AAP 2022 Figure 7 follow-up band ────────────────────────
     Kemper AR et al. Pediatrics 2022;150:e2022058859 (Fig 7 + KAS 24).
     Keyed on "phototherapy threshold minus TcB or TSB", i.e. a POSITIVE
     number of mg/dL below the hour-specific phototherapy threshold, on the
     guideline's own 0.1 mg/dL reporting grid. Callers must handle a margin
     <= 0 first: that branch exits Figure 7 to "begin phototherapy". */
  function followUpBand(marginBelowPhoto) {
    if (!followUpData || !followUpData.postdischargeFollowUp) return null;
    var bands = followUpData.postdischargeFollowUp.bands || [];
    if (!bands.length || !(marginBelowPhoto > 0)) return null;
    var m = Math.round(marginBelowPhoto * 10) / 10;
    /* A positive margin under 0.05 rounds below the printed grid's first band;
       report the tightest band rather than nothing. */
    if (m < bands[0].minMgDl) m = bands[0].minMgDl;
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      if (m >= b.minMgDl && (b.maxMgDl === null || b.maxMgDl === undefined || m <= b.maxMgDl)) return b;
    }
    return null;
  }

  /* Figure 7 sub-rows split either on the infant's age ("Age <24 hours" /
     "Age >=24 hours") or on planned discharge timing ("Discharging <72 hours"
     / "Discharging >=72 hours"). This page collects postnatal age but not a
     planned discharge time, so age-keyed sub-rows are resolved and
     discharge-keyed sub-rows are shown in full for the clinician to pick. */
  function followUpSubrows(band, age) {
    var rows = (band && band.subrows) || [];
    var ageKeyed = rows.filter(function (r) { return /^Age /.test(r.condition); });
    if (!ageKeyed.length) return rows;
    var wanted = age < 24 ? /<24/ : />=24/;
    var picked = ageKeyed.filter(function (r) { return wanted.test(r.condition); });
    return picked.length ? picked : ageKeyed;
  }

  /* ── Calculate ───────────────────────────────────────────── */
  function calculate() {
    if (!thresholdData) { showError('Threshold data is still loading. Try again in a moment.'); return; }
    /* Assessing while the two soft-fail files are still in flight used to
       print a permanent, and false, "reference data did not load" card that
       never re-rendered once they arrived. `undefined` = still loading;
       `null` = the fetch really failed, and the soft-fail path is correct. */
    if (bhutaniData === undefined || followUpData === undefined) {
      showError('Reference data is still loading. Try again in a moment.');
      return;
    }

    var ga = $('#ga').value;
    var age = parseFloat($('#postnatalAge').value);
    var tsb = parseFloat($('#tsbLevel').value);
    var hasRisk = document.querySelectorAll('#riskChecklist input:checked').length > 0;

    if (isNaN(age) || isNaN(tsb)) {
      showError('Enter both the postnatal age in hours and the total serum bilirubin.');
      return;
    }

    if (age < AGE_MIN_HOURS || age > AGE_MAX_HOURS) {
      showError('Postnatal age must be between ' + AGE_MIN_HOURS + ' and ' + AGE_MAX_HOURS +
        ' hours. The AAP 2022 threshold curves in this tool end at ' + AGE_MAX_HOURS + ' hours.');
      return;
    }

    if (tsb < TSB_MIN || tsb > TSB_MAX) {
      showError('Total serum bilirubin must be between ' + TSB_MIN + ' and ' + TSB_MAX + ' mg/dL.');
      return;
    }

    var gaKey = ga + 'wk';
    var photoSet = hasRisk ? thresholdData.phototherapy.withRiskFactors : thresholdData.phototherapy.noRiskFactors;
    var exchSet = hasRisk ? thresholdData.exchangeTransfusion.withRiskFactors : thresholdData.exchangeTransfusion.noRiskFactors;

    var photoCurve = photoSet[gaKey];
    var exchCurve = exchSet[gaKey];

    if (!photoCurve || !exchCurve) {
      showError('No threshold data for ' + ga + ' weeks. Select 35 to 40 weeks.');
      return;
    }

    var photoThreshold = interpolateThreshold(photoCurve, age);
    var exchThreshold = interpolateThreshold(exchCurve, age);

    if (photoThreshold === null || exchThreshold === null) {
      showError('Could not calculate thresholds for this age.');
      return;
    }

    showError('');

    if (window.TinyTrack) window.TinyTrack.calcUsed('bilirubin', { ga: ga, hasRisk: hasRisk });
    displayResults(tsb, photoThreshold, exchThreshold, age, ga, hasRisk, photoCurve, exchCurve);
  }

  function displayResults(tsb, photoThreshold, exchThreshold, age, ga, hasRisk, photoCurve, exchCurve) {
    var card = $('#resultsCard');
    var wasHidden = card.style.display === 'none';
    card.style.display = '';
    $('#chartSection').style.display = '';
    markStale(false);

    /* Determine risk level */
    var level, message;
    if (tsb >= exchThreshold) {
      level = 'above-exchange';
      message = 'ABOVE EXCHANGE TRANSFUSION THRESHOLD. Immediate intervention required';
    } else if (tsb >= photoThreshold) {
      level = 'above-photo';
      message = 'ABOVE PHOTOTHERAPY THRESHOLD. Initiate phototherapy';
    } else if (tsb >= photoThreshold * 0.85) {
      level = 'approaching';
      message = 'APPROACHING PHOTOTHERAPY THRESHOLD. Close monitoring recommended';
    } else {
      level = 'low';
      message = 'Below phototherapy threshold. Continue routine monitoring';
    }

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + level;
    banner.textContent = message;

    /* A bare (threshold - tsb) rendered "-6.6" under a label reading "Below
       Photo Threshold" - the sign and the label contradicted each other.
       Show the absolute distance and let the label carry the direction. */
    var margin = photoThreshold - tsb;
    var marginLabel = margin < 0 ? 'Above Photo Threshold' : 'Below Photo Threshold';

    /* Bhutani 1999 screening zone. Approximate by construction, so the tile
       carries a short label and the note below the grid carries the
       digitization caveat and the near-boundary advice. */
    var zoneResult = bhutaniZone(age, tsb, parseFloat(ga));
    var zoneValue = zoneResult.applicable ? zoneResult.label : 'n/a';

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item">' +
        '<div class="result-value">' + tsb.toFixed(1) + '</div>' +
        '<div class="result-label">TSB (mg/dL)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + photoThreshold.toFixed(1) + '</div>' +
        '<div class="result-label">Phototherapy Threshold</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + exchThreshold.toFixed(1) + '</div>' +
        '<div class="result-label">Exchange Threshold</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + Math.abs(margin).toFixed(1) + '</div>' +
        '<div class="result-label">' + marginLabel + '</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value result-value-text' +
          (zoneResult.applicable ? ' zone-' + zoneResult.zone : '') + '">' + esc(zoneValue) + '</div>' +
        '<div class="result-label">Bhutani Risk Zone (approximate)</div>' +
      '</div>';

    /* Both new blocks render BEFORE the chart try/catch below, so a blocked
       Chart.js CDN cannot take them down with the nomogram. */
    var bhutaniText = showBhutaniNote(zoneResult);
    var followUpText = showFollowUp(margin, age, ga, hasRisk);

    /* PDF download.
       Attached BEFORE the chart: drawChart() throws when the Chart.js CDN is
       blocked, and that throw used to abort the rest of displayResults, so the
       Download PDF button silently never appeared. */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        var emphasis = level === 'above-exchange' ? 'risk-high'
                     : level === 'above-photo' ? 'risk-high'
                     : level === 'approaching' ? 'warn'
                     : 'ok';
        return {
          calculator: 'Bilirubin Risk Assessment',
          guideline: 'AAP 2022 Clinical Practice Guideline',
          inputs: [
            { label: 'Gestational age', value: ga + ' weeks' },
            { label: 'Postnatal age', value: age + ' hours' },
            { label: 'Total serum bilirubin', value: tsb.toFixed(1) + ' mg/dL' },
            { label: 'Neurotoxicity risk factors', value: hasRisk ? 'Present' : 'None' }
          ],
          outputs: [
            { label: 'Phototherapy threshold', value: photoThreshold.toFixed(1) + ' mg/dL' },
            { label: 'Exchange transfusion threshold', value: exchThreshold.toFixed(1) + ' mg/dL' },
            { label: marginLabel, value: Math.abs(margin).toFixed(1) + ' mg/dL' },
            { label: 'Risk level', value: message, emphasis: emphasis },
            { label: 'Bhutani risk zone (approximate)', value: bhutaniText || zoneValue },
            { label: 'Recommended follow-up (AAP 2022 Fig 7)', value: followUpText || 'Not available' }
          ],
          summary: message,
          references: [
            'Kemper AR, Newman TB, Slaughter JL, et al. Clinical Practice Guideline Revision: Management of Hyperbilirubinemia in the Newborn Infant 35 or More Weeks of Gestation. Pediatrics. 2022;150(3):e2022058859.' +
              (followUpData && followUpData._meta && followUpData._meta.tableReference
                ? ' ' + followUpData._meta.tableReference + '.' : ''),
            /* Bhutani zone is a digitization of Figure 2, so the reference
               says so rather than implying a published table. */
            'Bhutani VK, Johnson L, Sivieri EM. Predictive Ability of a Predischarge Hour-specific Serum Bilirubin for Subsequent Significant Hyperbilirubinemia in Healthy Term and Near-term Newborns. Pediatrics. 1999;103(1):6-14. Risk zones approximate, digitized from Figure 2 (about +/-0.3 mg/dL); AAP 2022 replaced this nomogram for follow-up decisions.'
          ]
        };
      });
    }

    /* Chart.js comes from a CDN, so it can be missing. The numbers and the
       PDF are the clinically load-bearing part; the nomogram is a bonus. */
    try {
      if (typeof Chart === 'undefined' || typeof ChartHelpers === 'undefined') {
        throw new Error('Chart.js unavailable');
      }
      showChartNote('');
      $('#chartSection').style.display = '';
      drawChart(tsb, age, ga, hasRisk, photoCurve, exchCurve);
    } catch (e) {
      if (chart) { chart.destroy(); chart = null; }
      $('#chartSection').style.display = 'none';
      showChartNote('Nomogram could not be drawn (the chart library did not load). ' +
        'The thresholds above and the PDF are unaffected.');
    }

    /* The risk banner rendered below the fold on a phone, so the assessment
       was invisible until the user scrolled. */
    if (wasHidden) {
      var heading = card.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── Chart ───────────────────────────────────────────────── */
  function drawChart(tsb, age, ga, hasRisk, photoCurve, exchCurve) {
    var canvas = $('#biliChart');
    if (chart) chart.destroy();

    var config = ChartHelpers.baseChartConfig('Postnatal Age (hours)', 'Total Serum Bilirubin (mg/dL)');

    /* Was a literal 100, which put any patient point past 100 h off-canvas.
       Take the domain from the curve itself (0-96 h in bili-thresholds.json).
       Computed up here because the Bhutani tracks (12-144 h) are clipped to
       it: letting them stretch the axis to 144 h would squeeze the AAP curves
       this chart exists for into two-thirds of the canvas. The zone itself is
       always computed from the full 12-144 h data, never from what is drawn. */
    var xMax = Math.max(
      photoCurve[photoCurve.length - 1].age,
      exchCurve[exchCurve.length - 1].age,
      age
    );

    config.data = {
      datasets: [
        {
          label: 'Phototherapy Threshold',
          data: photoCurve.map(function (p) { return { x: p.age, y: p.threshold }; }),
          borderColor: '#d97706',
          backgroundColor: 'rgba(217, 119, 6, 0.08)',
          borderWidth: 2,
          pointRadius: 0,
          fill: false,
          tension: 0.3
        },
        {
          label: 'Exchange Transfusion',
          data: exchCurve.map(function (p) { return { x: p.age, y: p.threshold }; }),
          borderColor: '#dc2626',
          backgroundColor: 'rgba(220, 38, 38, 0.08)',
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
          tension: 0.3
        },
        {
          label: 'Patient TSB',
          data: [{ x: age, y: tsb }],
          borderColor: '#2563eb',
          backgroundColor: '#2563eb',
          pointRadius: 8,
          pointHoverRadius: 10,
          pointBorderColor: '#fff',
          pointBorderWidth: 3,
          showLine: false,
          order: -1
        }
      ]
    };

    /* Bhutani 1999 Figure 2 percentile tracks (40th / 75th / 95th). Violet and
       finely dashed so they read as a different kind of line from the two AAP
       treatment thresholds (#d97706 solid, #dc2626 dashed): these are
       screening percentiles, and they are digitized, not published values.
       Guarded on the soft-fail fetch; the legend below picks them up. */
    if (bhutaniData && bhutaniData.percentiles) {
      [
        { key: 'p95', label: 'Bhutani 95th percentile (approx)', color: '#6d28d9', width: 1.5 },
        { key: 'p75', label: 'Bhutani 75th percentile (approx)', color: '#8b5cf6', width: 1.2 },
        { key: 'p40', label: 'Bhutani 40th percentile (approx)', color: '#a78bfa', width: 1.2 }
      ].forEach(function (s) {
        var track = bhutaniData.percentiles[s.key];
        if (!track || !track.length) return;
        config.data.datasets.push({
          label: s.label,
          data: track
            .filter(function (p) { return p.age <= xMax; })
            .map(function (p) { return { x: p.age, y: p.threshold }; }),
          borderColor: s.color,
          backgroundColor: s.color,
          borderWidth: s.width,
          borderDash: [2, 3],
          pointRadius: 0,
          fill: false,
          tension: 0.3
        });
      });
    }

    config.options.scales.x.type = 'linear';
    config.options.scales.x.min = 0;
    config.options.scales.x.max = xMax;
    config.options.scales.y.min = 0;
    config.options.plugins.legend = {
      display: true,
      position: 'bottom',
      labels: {
        font: { family: "'Inter', sans-serif", size: 12 },
        usePointStyle: true,
        padding: 16
      }
    };
    config.options.plugins.tooltip.callbacks = {
      title: function (items) { return items[0].parsed.x + ' hours'; },
      label: function (item) { return item.dataset.label + ': ' + item.parsed.y.toFixed(1) + ' mg/dL'; }
    };

    chart = new Chart(canvas, config);
  }

  /* ── Event listeners ─────────────────────────────────────── */
  function init() {
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      $('#ga').value = '38';
      $('#postnatalAge').value = '';
      $('#tsbLevel').value = '';
      document.querySelectorAll('#riskChecklist input').forEach(function (cb) { cb.checked = false; });
      showError('');
      showChartNote('');
      showBhutaniNote(null);
      var followUp = $('#followUpBlock');
      if (followUp) { followUp.hidden = true; followUp.innerHTML = ''; }
      markStale(false);
      $('#resultsCard').style.display = 'none';
      $('#chartSection').style.display = 'none';
      if (chart) { chart.destroy(); chart = null; }
    });

    /* Any change to an input invalidates the rendered assessment. */
    ['#ga', '#postnatalAge', '#tsbLevel'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener('input', function () { markStale(true); });
      el.addEventListener('change', function () { markStale(true); });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); calculate(); }
      });
    });
    var checklist = $('#riskChecklist');
    if (checklist) checklist.addEventListener('change', function () { markStale(true); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
