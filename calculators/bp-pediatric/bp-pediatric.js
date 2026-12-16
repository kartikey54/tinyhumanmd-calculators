/* ================================================================
   TinyHumanMD | Pediatric BP Percentile + Hypertension Staging
   ================================================================
   Reference: Flynn JT, Kaelber DC, Baker-Smith CM, et al. Clinical
   Practice Guideline for Screening and Management of High Blood
   Pressure in Children and Adolescents. Pediatrics
   2017;140(3):e20171904. Tables 6 (Boys) and 7 (Girls).

   IMPORTANT: This calculator uses the 50th HEIGHT PERCENTILE column
   only from the AAP 2017 tables. For other height percentiles,
   reference the full published guideline.

   Classification (AAP 2017):
     Normal:     SBP AND DBP < 90th %ile
     Elevated:   SBP OR DBP ≥ 90th but < 95th %ile
                 OR SBP ≥ 120 mmHg in children ≥ 13 y (regardless of %ile)
     Stage 1 HTN: SBP OR DBP ≥ 95th to < (95th + 12) mmHg
     Stage 2 HTN: SBP OR DBP ≥ (95th + 12) mmHg
                 OR SBP ≥ 140 OR DBP ≥ 90 in adolescents (≥ 13 y)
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

  /* ── AAP 2017 Tables 6 & 7. 50th height percentile column ──
     Data: sbp50, sbp90, sbp95, dbp50, dbp90, dbp95
     Values represent the BP at that percentile for the patient
     at the 50th height percentile for their age+sex.
     ─────────────────────────────────────────────────────────── */
  var BP_TABLE = {
    M: {
      1:  { sbp50: 85,  sbp90: 98,  sbp95: 102, dbp50: 40,  dbp90: 52,  dbp95: 54  },
      2:  { sbp50: 87,  sbp90: 101, sbp95: 105, dbp50: 43,  dbp90: 56,  dbp95: 58  },
      3:  { sbp50: 89,  sbp90: 103, sbp95: 107, dbp50: 46,  dbp90: 59,  dbp95: 61  },
      4:  { sbp50: 91,  sbp90: 105, sbp95: 109, dbp50: 48,  dbp90: 61,  dbp95: 64  },
      5:  { sbp50: 93,  sbp90: 107, sbp95: 111, dbp50: 50,  dbp90: 63,  dbp95: 66  },
      6:  { sbp50: 95,  sbp90: 108, sbp95: 112, dbp50: 53,  dbp90: 65,  dbp95: 68  },
      7:  { sbp50: 97,  sbp90: 110, sbp95: 114, dbp50: 55,  dbp90: 67,  dbp95: 70  },
      8:  { sbp50: 98,  sbp90: 112, sbp95: 116, dbp50: 56,  dbp90: 68,  dbp95: 71  },
      9:  { sbp50: 100, sbp90: 114, sbp95: 118, dbp50: 57,  dbp90: 69,  dbp95: 72  },
      10: { sbp50: 102, sbp90: 116, sbp95: 120, dbp50: 58,  dbp90: 70,  dbp95: 73  },
      11: { sbp50: 105, sbp90: 118, sbp95: 122, dbp50: 59,  dbp90: 72,  dbp95: 75  },
      12: { sbp50: 107, sbp90: 121, sbp95: 125, dbp50: 60,  dbp90: 73,  dbp95: 76  },
      13: { sbp50: 110, sbp90: 124, sbp95: 128, dbp50: 60,  dbp90: 73,  dbp95: 76  },
      14: { sbp50: 113, sbp90: 127, sbp95: 131, dbp50: 61,  dbp90: 74,  dbp95: 77  },
      15: { sbp50: 116, sbp90: 130, sbp95: 134, dbp50: 62,  dbp90: 75,  dbp95: 78  },
      16: { sbp50: 119, sbp90: 132, sbp95: 136, dbp50: 63,  dbp90: 76,  dbp95: 79  },
      17: { sbp50: 121, sbp90: 134, sbp95: 138, dbp50: 65,  dbp90: 78,  dbp95: 81  }
    },
    F: {
      1:  { sbp50: 84,  sbp90: 98,  sbp95: 102, dbp50: 41,  dbp90: 55,  dbp95: 58  },
      2:  { sbp50: 87,  sbp90: 101, sbp95: 105, dbp50: 44,  dbp90: 57,  dbp95: 60  },
      3:  { sbp50: 88,  sbp90: 102, sbp95: 106, dbp50: 46,  dbp90: 60,  dbp95: 63  },
      4:  { sbp50: 90,  sbp90: 104, sbp95: 108, dbp50: 49,  dbp90: 62,  dbp95: 65  },
      5:  { sbp50: 91,  sbp90: 105, sbp95: 109, dbp50: 51,  dbp90: 64,  dbp95: 67  },
      6:  { sbp50: 92,  sbp90: 106, sbp95: 110, dbp50: 53,  dbp90: 66,  dbp95: 69  },
      7:  { sbp50: 93,  sbp90: 107, sbp95: 111, dbp50: 55,  dbp90: 68,  dbp95: 71  },
      8:  { sbp50: 95,  sbp90: 108, sbp95: 112, dbp50: 57,  dbp90: 70,  dbp95: 73  },
      9:  { sbp50: 96,  sbp90: 109, sbp95: 113, dbp50: 58,  dbp90: 71,  dbp95: 74  },
      10: { sbp50: 98,  sbp90: 111, sbp95: 115, dbp50: 59,  dbp90: 72,  dbp95: 75  },
      11: { sbp50: 100, sbp90: 114, sbp95: 118, dbp50: 60,  dbp90: 74,  dbp95: 77  },
      12: { sbp50: 102, sbp90: 116, sbp95: 120, dbp50: 61,  dbp90: 75,  dbp95: 78  },
      13: { sbp50: 104, sbp90: 117, sbp95: 121, dbp50: 62,  dbp90: 76,  dbp95: 79  },
      14: { sbp50: 105, sbp90: 119, sbp95: 123, dbp50: 63,  dbp90: 77,  dbp95: 80  },
      15: { sbp50: 107, sbp90: 120, sbp95: 124, dbp50: 64,  dbp90: 77,  dbp95: 80  },
      16: { sbp50: 108, sbp90: 121, sbp95: 125, dbp50: 64,  dbp90: 78,  dbp95: 81  },
      17: { sbp50: 110, sbp90: 123, sbp95: 127, dbp50: 65,  dbp90: 79,  dbp95: 82  }
    }
  };

  /* ── Expected height at 50th %ile (cm) for range check ────── */
  /* Source: WHO/CDC growth references, rough 50th percentile */
  var HEIGHT_50TH = {
    M: { 1: 76, 2: 87, 3: 96, 4: 103, 5: 110, 6: 116, 7: 122, 8: 128, 9: 133,
         10: 138, 11: 143, 12: 149, 13: 156, 14: 163, 15: 170, 16: 174, 17: 176 },
    F: { 1: 74, 2: 86, 3: 95, 4: 102, 5: 109, 6: 115, 7: 121, 8: 127, 9: 133,
         10: 138, 11: 144, 12: 151, 13: 157, 14: 160, 15: 162, 16: 163, 17: 163 }
  };

  /* ── Classify SBP/DBP component ─────────────────────────────
     Returns 'normal' | 'elevated' | 'stage1' | 'stage2'
     ─────────────────────────────────────────────────────────── */
  function classifyComponent(measured, p90, p95, isAdolescent, isSBP) {
    var p95plus12 = p95 + 12;
    // Absolute thresholds for adolescents (≥13) replace percentiles (AAP 2017):
    // Stage 2 ≥140/90, Stage 1 130-139/80-89, Elevated 120-129/<80.
    if (isAdolescent) {
      if (isSBP && measured >= 140) return 'stage2';
      if (!isSBP && measured >= 90) return 'stage2';
      if (isSBP && measured >= 130) return 'stage1';
      if (!isSBP && measured >= 80) return 'stage1';
    }
    if (measured >= p95plus12) return 'stage2';
    if (measured >= p95)        return 'stage1';
    if (measured >= p90)        return 'elevated';
    // Elevated BP special rule: SBP ≥ 120 in adolescents
    if (isSBP && isAdolescent && measured >= 120) return 'elevated';
    return 'normal';
  }

  /* ── Combine SBP + DBP → overall classification ─────────── */
  var SEVERITY = { normal: 0, elevated: 1, stage1: 2, stage2: 3 };
  function higherClass(a, b) {
    return SEVERITY[a] >= SEVERITY[b] ? a : b;
  }

  /* ── Estimate BP percentile (simple linear interpolation) ── */
  function estimatePercentile(measured, p50, p90, p95) {
    if (measured < p50) return '< 50th';
    if (measured < p90) {
      // Linear interpolation between 50th and 90th
      var frac = (measured - p50) / (p90 - p50);
      var pct = Math.round(50 + frac * 40);
      return pct + 'th';
    }
    if (measured < p95) return '90th–95th';
    if (measured < p95 + 12) return '≥95th';
    return '≥95th+12';
  }

  /* ── Classification → display ───────────────────────────── */
  var CLASS_DISPLAY = {
    normal:   { level: 'ok',        label: 'Normal',              desc: 'Both SBP and DBP below 90th percentile' },
    elevated: { level: 'warn',      label: 'Elevated BP',         desc: 'BP ≥90th but <95th percentile (or SBP ≥120 in adolescent)' },
    stage1:   { level: 'warn',      label: 'Stage 1 Hypertension', desc: 'BP ≥95th to <95th+12 mmHg' },
    stage2:   { level: 'risk-high', label: 'Stage 2 Hypertension', desc: 'BP ≥95th+12 mmHg (or ≥140/90 in adolescent)' }
  };

  var currentSex = 'M';

  /* ── Sex toggle ─────────────────────────────────────────── */
  function setSex(sex) {
    currentSex = sex;
    $('#sexMaleBtn').classList.toggle('sex-btn-active', sex === 'M');
    $('#sexMaleBtn').setAttribute('aria-pressed', sex === 'M' ? 'true' : 'false');
    $('#sexFemaleBtn').classList.toggle('sex-btn-active', sex === 'F');
    $('#sexFemaleBtn').setAttribute('aria-pressed', sex === 'F' ? 'true' : 'false');
  }

  /* ── Validate ───────────────────────────────────────────── */
  function validate(age, height, sbp, dbp) {
    var errors = [];
    if (!age || age < 1 || age > 17 || !Number.isInteger(age)) {
      errors.push('Age must be a whole number between 1 and 17 years.');
    }
    if (!height || height < 50 || height > 220) {
      errors.push('Height must be between 50 and 220 cm.');
    }
    if (!sbp || sbp < 40 || sbp > 250) {
      errors.push('Systolic BP must be between 40 and 250 mmHg.');
    }
    if (!dbp || dbp < 20 || dbp > 180) {
      errors.push('Diastolic BP must be between 20 and 180 mmHg.');
    }
    if (sbp && dbp && sbp <= dbp) {
      errors.push('Systolic BP must be greater than diastolic BP.');
    }
    return errors;
  }

  /* ── Display results ────────────────────────────────────── */
  function displayResults(age, height, sbp, dbp, row, classification, sbpClass, dbpClass, heightWarning) {
    var disp = CLASS_DISPLAY[classification];
    var card = $('#resultsCard');
    card.style.display = '';
    setStale(false);

    var banner = $('#riskBanner');
    banner.className = 'risk-banner level-' + disp.level;
    banner.textContent = disp.label + '. ' + disp.desc;

    var sbpPct = estimatePercentile(sbp, row.sbp50, row.sbp90, row.sbp95);
    var dbpPct = estimatePercentile(dbp, row.dbp50, row.dbp90, row.dbp95);

    var grid = $('#resultsGrid');
    grid.innerHTML =
      '<div class="result-item result-item-span">' +
        '<div class="result-value result-value-lg">' + disp.label + '</div>' +
        '<div class="result-label">BP Classification (AAP 2017)</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + sbp + ' mmHg</div>' +
        '<div class="result-label">Systolic BP</div>' +
        '<div class="result-sublabel">' + sbpPct + ' percentile</div>' +
      '</div>' +
      '<div class="result-item">' +
        '<div class="result-value">' + dbp + ' mmHg</div>' +
        '<div class="result-label">Diastolic BP</div>' +
        '<div class="result-sublabel">' + dbpPct + ' percentile</div>' +
      '</div>';

    var sbpDispClass = CLASS_DISPLAY[sbpClass];
    var dbpDispClass = CLASS_DISPLAY[dbpClass];

    var detailHTML =
      '<h4>Thresholds Used (50th height percentile, age ' + age + ', ' + (currentSex === 'M' ? 'male' : 'female') + ')</h4>' +
      '<table class="threshold-table">' +
        '<thead><tr><th></th><th>50th %ile</th><th>90th %ile</th><th>95th %ile</th><th>95th+12</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>SBP</td><td>' + row.sbp50 + '</td><td>' + row.sbp90 + '</td><td>' + row.sbp95 + '</td><td>' + (row.sbp95 + 12) + '</td></tr>' +
          '<tr><td>DBP</td><td>' + row.dbp50 + '</td><td>' + row.dbp90 + '</td><td>' + row.dbp95 + '</td><td>' + (row.dbp95 + 12) + '</td></tr>' +
        '</tbody>' +
      '</table>' +
      '<div class="component-results">' +
        '<span class="comp-result comp-' + sbpClass + '">SBP: ' + sbpDispClass.label + '</span>' +
        '<span class="comp-result comp-' + dbpClass + '">DBP: ' + dbpDispClass.label + '</span>' +
      '</div>';

    if (heightWarning) {
      detailHTML +=
        '<div class="height-warning">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>' +
          ' Height ' + height + ' cm is significantly ' + heightWarning + ' the 50th percentile (' +
          HEIGHT_50TH[currentSex][age] + ' cm) for this age. Consider consulting the full AAP 2017 tables for the applicable height percentile.' +
        '</div>';
    }

    detailHTML += '<p class="repeat-note">⚠ Hypertension diagnosis requires elevated BP on <strong>3 or more separate occasions</strong>. A single elevated reading requires follow-up, not immediate diagnosis.</p>';

    $('#bpDetail').innerHTML = detailHTML;

    // PDF
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Pediatric BP Percentile + Hypertension Staging',
          guideline: 'Flynn JT et al. Pediatrics 2017;140(3):e20171904',
          inputs: [
            { label: 'Sex', value: currentSex === 'M' ? 'Male' : 'Female' },
            { label: 'Age', value: age + ' years' },
            { label: 'Height', value: height + ' cm' },
            { label: 'Systolic BP', value: sbp + ' mmHg' },
            { label: 'Diastolic BP', value: dbp + ' mmHg' }
          ],
          outputs: [
            { label: 'BP Classification', value: disp.label, emphasis: disp.level },
            { label: 'SBP percentile estimate', value: sbpPct },
            { label: 'DBP percentile estimate', value: dbpPct },
            { label: 'SBP component', value: sbpDispClass.label },
            { label: 'DBP component', value: dbpDispClass.label }
          ],
          summary: disp.label + '. ' + disp.desc + '. Thresholds at 50th height percentile only. Confirm with full AAP 2017 tables if height differs significantly from average.',
          references: [
            'Flynn JT, et al. Clinical Practice Guideline for Screening and Management of High Blood Pressure in Children and Adolescents. Pediatrics 2017;140(3):e20171904.'
          ]
        };
      });
    }

    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── Calculate ──────────────────────────────────────────── */
  function calculate() {
    var ageRaw = parseInt($('#ageInput').value, 10);
    var height = parseFloat($('#heightInput').value);
    var sbp = parseInt($('#sbpInput').value, 10);
    var dbp = parseInt($('#dbpInput').value, 10);

    var errors = validate(ageRaw, height, sbp, dbp);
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
    formErrors.style.display = 'none';

    var age = ageRaw;
    var row = BP_TABLE[currentSex][age];
    var isAdolescent = age >= 13;

    var sbpClass = classifyComponent(sbp, row.sbp90, row.sbp95, isAdolescent, true);
    var dbpClass = classifyComponent(dbp, row.dbp90, row.dbp95, isAdolescent, false);
    var classification = higherClass(sbpClass, dbpClass);

    // Height warning: if >15 cm from 50th %ile for age
    var h50 = HEIGHT_50TH[currentSex][age] || 130;
    var heightWarning = null;
    if (height > h50 + 15) heightWarning = 'above';
    else if (height < h50 - 15) heightWarning = 'below';

    if (window.TinyTrack) window.TinyTrack.calcUsed('bp-pediatric', { age: age, sex: currentSex, classification: classification });

    displayResults(age, height, sbp, dbp, row, classification, sbpClass, dbpClass, heightWarning);
  }

  /* ── Clear ──────────────────────────────────────────────── */
  function clearForm() {
    $('#ageInput').value = '';
    $('#heightInput').value = '';
    $('#sbpInput').value = '';
    $('#dbpInput').value = '';
    $('#resultsCard').style.display = 'none';
    setStale(false);
    $('#formErrors').style.display = 'none';
  }

  /* ── Init ───────────────────────────────────────────────── */
  function init() {
    watchInputsForStale();
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', clearForm);
    $('#sexMaleBtn').addEventListener('click', function () { setSex('M'); });
    $('#sexFemaleBtn').addEventListener('click', function () { setSex('F'); });

    // Allow Enter key on inputs
    ['ageInput', 'heightInput', 'sbpInput', 'dbpInput'].forEach(function (id) {
      $(('#' + id)).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') calculate();
      });
    });

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
