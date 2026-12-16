/* ================================================================
   TinyHumanMD | Catch-Up Immunization Calculator
   UI and rendering layer backed by catch-up-engine.js

   Three output views (issue #43):
     Today's visit  - only what can be given at this visit
     Full plan      - every series, needed ones first
     Parent handout - plain-language printable summary
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var engine = window.TinyCatchupEngine;

  if (!engine || !Array.isArray(engine.SERIES) || typeof engine.computeCatchupPlan !== 'function') {
    throw new Error('Missing catch-up engine. Ensure catch-up-engine.js is loaded before catch-up.js.');
  }

  var SERIES = engine.SERIES;
  var COMBO_PRODUCTS = engine.COMBO_PRODUCTS;
  var CONDITIONS = engine.CONDITIONS;

  /* Combination-product doses recorded this session.
     [{ productId, dateISO }] */
  var comboDoses = [];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* Polite announcements for changes a screen reader would otherwise miss. */
  function announce(msg) {
    var el = $('#srAnnounce');
    if (!el) return;
    el.textContent = '';
    window.setTimeout(function () { el.textContent = msg; }, 50);
  }

  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
  }

  /* Combination-product problems used to land in the single #calcError next to
     the Generate button, ~3700px below the Add-dose button that raised them, so
     nothing visibly changed where the user was working. */
  function showComboError(msg) {
    var el = $('#comboError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* Editing the history after a plan was generated left the old plan on screen
     as if it still described the child. Mark it stale until Generate re-runs. */
  function markPlanStale(on) {
    var card = $('#resultsCard');
    if (!card || card.style.display === 'none') return;
    card.classList.toggle('is-stale', !!on);
    var notice = $('#planStaleNotice');
    if (notice) notice.hidden = !on;
  }

  function humanDate(iso) {
    if (!iso) return '';
    var parts = iso.split('-');
    if (parts.length !== 3) return iso;
    var d = new Date(iso + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  /* ── Build vaccine history form ────────────────────────────
     Each vaccine row gets:
       - per-dose checkbox (histories are often non-contiguous)
       - a DATE input per dose (issue #39). ACIP catch-up validity
         turns on the age at each dose, so the date is what makes
         rules like "Hib dose at >=12 months" evaluable at all.
       - a live age-at-dose badge so the clinician can see what the
         engine derived from the date they typed
       - a "Quick fill: N / total" number input that auto-checks the
         first N checkboxes
     The checkbox and bulk input stay in sync via wireDoseSync(). */
  function buildHistoryForm() {
    var container = $('#vaccineHistory');
    container.innerHTML = SERIES.map(function (s) {
      var doses = '';
      for (var i = 0; i < s.totalDoses; i++) {
        var n = i + 1;
        doses += '<div class="dose-row is-disabled" data-dose-row="' + s.id + '-' + n + '">' +
          '<label class="dose-check">' +
            '<input type="checkbox" data-vaccine="' + s.id + '" data-dose="' + n + '"' +
              ' aria-label="' + esc(s.abbr) + ' dose ' + n + ' received" />' +
            ' Dose ' + n +
          '</label>' +
          '<span class="dose-date-wrap">' +
            '<label class="visually-hidden" for="date-' + s.id + '-' + n + '">Date ' + esc(s.abbr) + ' dose ' + n + ' was given</label>' +
            '<span aria-hidden="true">given</span>' +
            '<input type="date" id="date-' + s.id + '-' + n + '" data-date-vaccine="' + s.id + '" data-date-dose="' + n + '"' +
              ' aria-describedby="hint-' + s.id + '-' + n + '" disabled />' +
            '<span class="visually-hidden" id="hint-' + s.id + '-' + n + '">Enabled once the dose ' + n + ' checkbox is ticked.</span>' +
            '<span class="dose-age-badge" data-age-badge="' + s.id + '-' + n + '" hidden></span>' +
          '</span>' +
        '</div>';
      }
      return '<div class="vaccine-group" data-vaccine-id="' + s.id + '"' +
          ' role="group" aria-labelledby="grp-' + s.id + '">' +
        '<div class="vaccine-group-header" id="grp-' + s.id + '">' +
          '<span class="vaccine-group-name">' + esc(s.name) + '</span>' +
          '<span class="vaccine-group-abbr">' + esc(s.abbr) + '</span>' +
        '</div>' +
        (s.brands ? '<div class="dose-validity-rule"><strong>Products:</strong> ' + esc(s.brands) + '</div>' : '') +
        doses +
        '<div class="dose-validity-note">Prior doses must meet minimum age and interval requirements to count. Entering the date lets the tool check that and apply the age-at-dose rules.</div>' +
        (s.intervalHint ? '<div class="dose-validity-rule">' + s.intervalHint + '</div>' : '') +
      '</div>';
    }).join('');

    /* Append the bulk-fill number input to each header via DOM (avoids
       building HTML strings with interpolated values). */
    SERIES.forEach(function (s) {
      var group = container.querySelector('[data-vaccine-id="' + s.id + '"]');
      if (!group) return;
      var header = group.querySelector('.vaccine-group-header');
      if (!header) return;
      var label = document.createElement('label');
      label.className = 'dose-bulk';
      var lbl = document.createElement('span');
      lbl.textContent = 'Quick fill:';
      var input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = String(s.totalDoses);
      input.step = '1';
      input.value = '0';
      input.inputMode = 'numeric';
      input.setAttribute('data-bulk-vaccine', s.id);
      input.setAttribute('aria-label', 'Number of ' + s.abbr + ' doses received');
      var hint = document.createElement('span');
      hint.className = 'dose-bulk-hint';
      hint.textContent = '/ ' + s.totalDoses;
      label.appendChild(lbl);
      label.appendChild(input);
      label.appendChild(hint);
      header.appendChild(label);
    });

    wireDoseSync();
  }

  /* A date input is only meaningful for a dose that was actually given,
     so it tracks the checkbox's state. */
  function syncDateEnabled(vaccineId, doseNum, checked) {
    var dateEl = document.querySelector('[data-date-vaccine="' + vaccineId + '"][data-date-dose="' + doseNum + '"]');
    var row = document.querySelector('[data-dose-row="' + vaccineId + '-' + doseNum + '"]');
    if (dateEl) {
      dateEl.disabled = !checked;
      if (!checked) { dateEl.value = ''; updateAgeBadge(vaccineId, doseNum); }
    }
    if (row) row.classList.toggle('is-disabled', !checked);
  }

  /* Live feedback: show the age the engine derives from the typed date,
     and flag a date that is impossible (before DOB or in the future). */
  function updateAgeBadge(vaccineId, doseNum) {
    var badge = document.querySelector('[data-age-badge="' + vaccineId + '-' + doseNum + '"]');
    var dateEl = document.querySelector('[data-date-vaccine="' + vaccineId + '"][data-date-dose="' + doseNum + '"]');
    if (!badge || !dateEl) return;
    var dob = $('#dob').value;
    if (!dob || !dateEl.value) { badge.hidden = true; badge.textContent = ''; return; }
    var ageDays;
    try { ageDays = engine.calculateAgeDays(dob, dateEl.value); } catch (e) { badge.hidden = true; return; }
    badge.hidden = false;
    if (ageDays < 0) {
      badge.textContent = 'before birth';
      badge.classList.add('is-invalid');
      return;
    }
    var today = $('#todayDate').value;
    if (today && dateEl.value > today) {
      badge.textContent = 'future date';
      badge.classList.add('is-invalid');
      return;
    }
    badge.classList.remove('is-invalid');
    badge.textContent = 'at ' + engine.formatAgeShort(ageDays);
  }

  function refreshAllAgeBadges() {
    SERIES.forEach(function (s) {
      for (var i = 1; i <= s.totalDoses; i++) updateAgeBadge(s.id, i);
    });
  }

  /* When the bulk input changes, check the first N checkboxes for that
     vaccine. When a single checkbox changes, recompute the bulk count
     from the CONSECUTIVE-from-start checked boxes only. So a
     non-contiguous history (e.g., dose 1 + dose 3 but missing dose 2)
     keeps the bulk number honest. */
  function wireDoseSync() {
    var bulkInputs = document.querySelectorAll('[data-bulk-vaccine]');
    bulkInputs.forEach(function (input) {
      input.addEventListener('input', function () {
        var max = parseInt(input.max, 10);
        var n = Math.max(0, Math.min(parseInt(input.value, 10) || 0, max));
        if (String(n) !== input.value) input.value = String(n);
        var vaccineId = input.dataset.bulkVaccine;
        var checkboxes = document.querySelectorAll(
          '#vaccineHistory input[type="checkbox"][data-vaccine="' + vaccineId + '"]'
        );
        checkboxes.forEach(function (cb) {
          var dose = parseInt(cb.dataset.dose, 10);
          cb.checked = dose <= n;
          syncDateEnabled(vaccineId, dose, cb.checked);
        });
      });
    });

    var checks = document.querySelectorAll('#vaccineHistory input[type="checkbox"]');
    checks.forEach(function (cb) {
      cb.addEventListener('change', function () {
        var vaccineId = cb.dataset.vaccine;
        syncDateEnabled(vaccineId, parseInt(cb.dataset.dose, 10), cb.checked);
        var siblings = Array.prototype.slice.call(document.querySelectorAll(
          '#vaccineHistory input[type="checkbox"][data-vaccine="' + vaccineId + '"]'
        )).sort(function (a, b) {
          return parseInt(a.dataset.dose, 10) - parseInt(b.dataset.dose, 10);
        });
        var n = 0;
        for (var i = 0; i < siblings.length; i++) {
          if (siblings[i].checked) n = i + 1; else break;
        }
        var bulk = document.querySelector('[data-bulk-vaccine="' + vaccineId + '"]');
        if (bulk) bulk.value = String(n);
      });
    });

    var dateInputs = document.querySelectorAll('[data-date-vaccine]');
    dateInputs.forEach(function (el) {
      el.addEventListener('input', function () {
        updateAgeBadge(el.dataset.dateVaccine, parseInt(el.dataset.dateDose, 10));
      });
    });
  }

  /* ── Combination products (issue #41B) ───────────────────────
     Recording Pentacel as "DTaP" alone under-counts Hib and IPV and the
     plan then asks for doses the child already had. */
  function buildComboControls() {
    var sel = $('#comboProduct');
    if (!sel) return;
    sel.innerHTML = COMBO_PRODUCTS.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.brand) + ' (' + esc(p.generic) + ')</option>';
    }).join('');

    function describe() {
      var p = comboById(sel.value);
      var info = $('#comboProductInfo');
      if (!p || !info) return;
      var names = p.antigens.map(function (id) {
        var s = seriesById(id);
        return s ? s.abbr : id;
      }).join(' + ');
      info.innerHTML = '<strong>Counts as one dose of:</strong> ' + esc(names) + '. ' + esc(p.caveat);
    }
    sel.addEventListener('change', describe);
    describe();

    var btn = $('#comboAddBtn');
    if (btn) btn.addEventListener('click', addComboDose);
  }

  function comboById(id) {
    for (var i = 0; i < COMBO_PRODUCTS.length; i++) if (COMBO_PRODUCTS[i].id === id) return COMBO_PRODUCTS[i];
    return null;
  }
  function seriesById(id) {
    for (var i = 0; i < SERIES.length; i++) if (SERIES[i].id === id) return SERIES[i];
    return null;
  }

  function addComboDose() {
    var sel = $('#comboProduct');
    var dateEl = $('#comboDate');
    if (!sel || !dateEl) return;
    var p = comboById(sel.value);
    if (!p) return;
    if (!dateEl.value) { showComboError('Enter the date the ' + p.brand + ' dose was given.'); return; }

    var today = $('#todayDate') ? $('#todayDate').value : '';
    if (today && dateEl.value > today) {
      showComboError('The ' + p.brand + ' dose date is in the future.');
      return;
    }

    var dob = $('#dob').value;
    if (dob) {
      var ageAtDose = engine.calculateAgeDays(dob, dateEl.value);
      if (ageAtDose < 0) { showComboError('The ' + p.brand + ' dose date is before the date of birth.'); return; }
      if (p.maxAgeDays && ageAtDose > p.maxAgeDays) {
        showComboError(p.brand + ' is not licensed at that age. ' + p.caveat);
        return;
      }
      if (p.minAgeDays && ageAtDose < p.minAgeDays) {
        showComboError(p.brand + ' is not licensed at that age. ' + p.caveat);
        return;
      }
    }

    showComboError('');
    comboDoses.push({ productId: p.id, dateISO: dateEl.value });
    comboDoses.sort(function (a, b) { return a.dateISO < b.dateISO ? -1 : 1; });
    dateEl.value = '';
    renderComboLog();
    markPlanStale(true);
  }

  function renderComboLog() {
    var log = $('#comboLog');
    if (!log) return;
    if (!comboDoses.length) { log.innerHTML = ''; return; }
    log.innerHTML = comboDoses.map(function (d, idx) {
      var p = comboById(d.productId);
      var names = p.antigens.map(function (id) {
        var s = seriesById(id);
        return s ? s.abbr : id;
      }).join(' + ');
      return '<li>' +
        '<span><strong>' + esc(p.brand) + '</strong> ' + esc(humanDate(d.dateISO)) +
          '<span class="combo-log-meta"> credits ' + esc(names) + '</span></span>' +
        '<button type="button" data-combo-remove="' + idx + '" aria-label="Remove this ' + esc(p.brand) + ' dose">Remove</button>' +
      '</li>';
    }).join('');
    log.querySelectorAll('[data-combo-remove]').forEach(function (b) {
      b.addEventListener('click', function () {
        var idx = parseInt(b.dataset.comboRemove, 10);
        var removed = comboById(comboDoses[idx].productId);
        comboDoses.splice(idx, 1);
        renderComboLog();
        markPlanStale(true);
        /* innerHTML rebuild destroys the focused button, which dropped focus to
           <body>. Move it to the next Remove button, or back to Add. */
        var next = log.querySelector('[data-combo-remove="' + Math.min(idx, comboDoses.length - 1) + '"]');
        if (next) next.focus();
        else { var add = $('#comboAddBtn'); if (add) add.focus(); }
        announce((removed ? removed.brand : 'Combination') + ' dose removed. ' +
          comboDoses.length + ' recorded.');
      });
    });
  }

  /* ── High-risk conditions ────────────────────────────────────── */
  function buildConditions() {
    var box = $('#conditionsList');
    if (!box) return;
    box.innerHTML = CONDITIONS.map(function (c) {
      return '<label class="condition-check">' +
        '<input type="checkbox" data-condition="' + c.id + '" /> ' + esc(c.label) +
      '</label>';
    }).join('');
  }

  function selectedConditions() {
    return Array.prototype.slice
      .call(document.querySelectorAll('[data-condition]:checked'))
      .map(function (el) { return el.dataset.condition; });
  }

  /* ── State immunization registries (IIS) ─────────────────────
     The registry holds the administered-dose record and is the real
     source of truth, especially for out-of-state transfers. */
  function buildIisSelect() {
    var sel = $('#iisState');
    var out = $('#iisResult');
    if (!sel || !out) return;

    fetch('/data/state-iis-registries.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !Array.isArray(data.registries) || !data.registries.length) throw new Error('no data');
        sel.innerHTML = '<option value="">Select a state</option>' + data.registries.map(function (r) {
          return '<option value="' + esc(r.code) + '">' + esc(r.state) + '</option>';
        }).join('');
        sel.addEventListener('change', function () {
          var r = data.registries.filter(function (x) { return x.code === sel.value; })[0];
          if (!r) { out.innerHTML = ''; return; }
          /* Three health-department hosts block automated link checking and
             one state has no registry-specific page, so those entries also
             offer the CDC directory rather than implying a checked link. */
          var caveat = '';
          if (r.confirmed === 'gateway') {
            caveat = ' This is the state immunization programme page; no registry-specific page was available.';
          } else if (r.confirmed !== 'curl') {
            caveat = ' This link could not be automatically verified.';
          }
          out.innerHTML = '<span class="iis-registry-name">' + esc(r.name) + '</span> — ' +
            '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">Open the ' + esc(r.state) + ' registry</a>' +
            '<div class="iis-note">Query the registry for the administered-dose history before finalising a catch-up plan. ' +
            'For a child who moved from another state, check the previous state’s registry too.' + esc(caveat) +
            (r.confirmed !== 'curl'
              ? ' <a href="' + esc(data._fallback) + '" target="_blank" rel="noopener">CDC IIS directory</a>.'
              : '') +
            '</div>';
        });
      })
      .catch(function () {
        sel.innerHTML = '<option value="">Unavailable offline</option>';
        out.innerHTML = '<div class="iis-note">The registry directory could not be loaded. ' +
          '<a href="https://www.cdc.gov/iis/contacts-registry-staff.html" target="_blank" rel="noopener">CDC IIS contacts by jurisdiction</a>.</div>';
      });
  }

  /* ── Gather inputs ───────────────────────────────────────────── */
  function getReceivedDoseCounts() {
    var checks = document.querySelectorAll('#vaccineHistory input[type="checkbox"]');
    var received = {};
    checks.forEach(function (cb) {
      if (!cb.checked) return;
      var vaccineId = cb.dataset.vaccine;
      if (!received[vaccineId]) received[vaccineId] = 0;
      received[vaccineId]++;
    });
    /* Combination products credit each antigen they contain. */
    comboDoses.forEach(function (d) {
      var p = comboById(d.productId);
      if (!p) return;
      p.antigens.forEach(function (id) {
        received[id] = (received[id] || 0) + 1;
      });
    });
    return received;
  }

  /* { vaccineId: [dateISO | null, ...] } — one entry per recorded dose.
     null means "given, date unknown", which the engine reports as an
     unresolved rule rather than silently guessing. */
  function getDoseDates() {
    var out = {};
    SERIES.forEach(function (s) {
      var list = [];
      for (var i = 1; i <= s.totalDoses; i++) {
        var cb = document.querySelector('#vaccineHistory input[type="checkbox"][data-vaccine="' + s.id + '"][data-dose="' + i + '"]');
        if (!cb || !cb.checked) continue;
        var dateEl = document.querySelector('[data-date-vaccine="' + s.id + '"][data-date-dose="' + i + '"]');
        list.push(dateEl && dateEl.value ? dateEl.value : null);
      }
      if (list.length) out[s.id] = list;
    });
    comboDoses.forEach(function (d) {
      var p = comboById(d.productId);
      if (!p) return;
      p.antigens.forEach(function (id) {
        if (!out[id]) out[id] = [];
        out[id].push(d.dateISO);
      });
    });
    Object.keys(out).forEach(function (k) {
      out[k].sort(function (a, b) {
        if (a === null) return 1;
        if (b === null) return -1;
        return a < b ? -1 : 1;
      });
    });
    return out;
  }

  /* ── Age display ─────────────────────────────────────────────── */
  function updateAge() {
    var dob = $('#dob').value;
    var today = $('#todayDate').value;
    var ageEl = $('#ageDisplay');
    var bandEl = $('#ageBandBanner');

    refreshAllAgeBadges();

    if (!dob || !today) {
      ageEl.style.display = 'none';
      if (bandEl) bandEl.style.display = 'none';
      return;
    }

    try {
      var ageDays = engine.calculateAgeDays(dob, today);
      if (ageDays < 0) {
        ageEl.style.display = 'none';
        if (bandEl) bandEl.style.display = 'none';
        return;
      }
      ageEl.textContent = 'Child is ' + engine.formatAgeDisplay(ageDays);
      ageEl.style.display = '';

      /* Reviewers could not tell there were two catch-up tables. Name
         the one in force and say what the other covers. */
      if (bandEl) {
        var band = engine.ageBandFor(ageDays);
        bandEl.className = 'age-band-banner band-' + band.id;
        bandEl.innerHTML = 'Catch-up schedule in force: <span class="age-band-name">' + esc(band.label) + '</span>' +
          '<span class="age-band-other">' + esc(band.other) + '</span>';
        bandEl.style.display = '';
      }
    } catch (error) {
      ageEl.style.display = 'none';
      if (bandEl) bandEl.style.display = 'none';
    }
  }

  /* ── Generate catch-up plan ──────────────────────────────────── */
  function calculate() {
    var dob = $('#dob').value;
    var today = $('#todayDate').value;
    if (!dob || !today) {
      showError('Enter both the date of birth and today’s date.');
      return;
    }

    var result;
    try {
      result = engine.computeCatchupPlan({
        dobISO: dob,
        todayISO: today,
        receivedByVaccine: getReceivedDoseCounts(),
        doseDatesByVaccine: getDoseDates(),
        gestationalAgeWeeks: $('#gaWeeks') ? $('#gaWeeks').value : null,
        birthWeightGrams: $('#birthWeight') ? $('#birthWeight').value : null,
        motherHBsAg: $('#motherHbsag') ? $('#motherHbsag').value : null,
        conditions: selectedConditions()
      });
    } catch (error) {
      showError(error && error.message ? error.message : 'Unable to generate catch-up plan.');
      return;
    }

    showError('');

    if (window.TinyTrack) {
      window.TinyTrack.calcUsed('catch-up', {
        totalDue: result.totalDue,
        totalComplete: result.totalComplete,
        giveToday: result.todayVisit.length,
        datesUsed: Object.keys(getDoseDates()).length > 0
      });
    }

    displayPlan(result, dob, today);
  }

  function formatDays(days) {
    if (days < 28) return days + ' days';
    if (days < 365) return Math.round(days / 7) + ' weeks';
    return (days / 365.25).toFixed(1) + ' years';
  }

  /* ── Rendering ───────────────────────────────────────────────── */
  function renderCaveatBlock(vaccine) {
    if (!vaccine || !vaccine.caveats || !vaccine.caveats.length) return '';
    return '<details class="plan-caveats">' +
      '<summary>Catch-Up Caveats &amp; Hard Stop Rules</summary>' +
      '<ul>' + vaccine.caveats.map(function (c) { return '<li>' + c + '</li>'; }).join('') + '</ul>' +
    '</details>';
  }

  function renderNotes(notes) {
    if (!notes || !notes.length) return '';
    return notes.map(function (n) {
      return '<div class="plan-note level-' + esc(n.level) + '">' +
        '<span class="plan-note-title">' + esc(n.title) + '</span>' +
        esc(n.text) +
      '</div>';
    }).join('');
  }

  /* View 1: what to give at THIS visit. The reviewers' main ask —
     a dense list of past and future recommendations is unusable
     mid-visit. */
  function renderToday(result) {
    var html = '';
    if (!result.todayVisit.length) {
      html += '<div class="today-empty">Nothing to give at today’s visit.</div>';
    } else {
      html += '<div class="today-count">Give ' + result.todayVisit.length +
        ' vaccine' + (result.todayVisit.length > 1 ? 's' : '') + ' today</div>';
      html += '<div class="today-list">' + result.todayVisit.map(function (t) {
        return '<div class="today-item' + (t.isOverdue ? '' : ' is-ontime') + '">' +
          '<span class="today-item-name">' + esc(t.abbr) + ' &mdash; dose ' + t.doseNum +
            ' of ' + t.ofTotal +
            (t.brands ? '<span class="today-item-brand">' + esc(t.brands) + '</span>' : '') +
          '</span>' +
          '<span class="today-item-why">' + (t.isOverdue ? 'Overdue' : 'Due now') +
            (t.isLive ? ' &middot; live vaccine' : '') + '</span>' +
        '</div>';
      }).join('') + '</div>';
    }

    if (result.upcoming.length) {
      var next = result.upcoming.slice(0, 6);
      html += '<div class="today-later"><h3>Cannot be given today</h3><ul>' +
        next.map(function (u) {
          return '<li>' + esc(u.abbr) + ' dose ' + u.doseNum + ' — earliest ' +
            esc(humanDate(u.earliestDateISO)) + ' (limited by ' + esc(u.limitedBy) + ')</li>';
        }).join('') +
        (result.upcoming.length > next.length
          ? '<li>' + (result.upcoming.length - next.length) + ' more in the full plan</li>' : '') +
      '</ul></div>';
    }
    return html;
  }

  /* View 2: every series. Needed first, settled ones collapsed. */
  function renderFull(result) {
    function renderDue(p) {
      var doseItems = (p.nextDoses || []).map(function (d) {
        return '<div class="plan-dose-item">' +
          '<span class="plan-dose-num">Dose ' + d.doseNum + '</span>' +
          '<span class="plan-dose-info">' +
            (d.canGiveToday
              ? '<strong>Can be given today</strong>'
              : 'Earliest <strong>' + esc(humanDate(d.earliestDateISO)) + '</strong>') +
            ' | Min age: <strong>' + formatDays(d.minAge) + '</strong>' +
            (d.minInterval ? ' | Min interval from prev: <strong>' + formatDays(d.minInterval) + '</strong>' : '') +
            (d.isOverdue ? ' <span style="color:var(--c-red);font-weight:600">(OVERDUE)</span>' : '') +
          '</span>' +
        '</div>';
      }).join('');

      return '<div class="plan-vaccine">' +
        '<div class="plan-vaccine-header">' +
          '<span class="plan-vaccine-name">' + esc(p.vaccine.name) + ' (' + esc(p.vaccine.abbr) + ')</span>' +
          '<span class="plan-vaccine-status status-due">' + p.dosesNeeded + ' dose' + (p.dosesNeeded > 1 ? 's' : '') + ' needed</span>' +
        '</div>' +
        '<div style="font-size:var(--text-sm);color:var(--c-text-secondary);margin-bottom:var(--s-2)">' +
          p.dosesGiven + '/' + (p.targetDoses || p.vaccine.totalDoses) + ' received' +
          (p.undatedCount ? ' &middot; ' + p.undatedCount + ' without a date' : '') +
        '</div>' +
        (p.ruleNote ? '<div class="plan-rule-note">' + esc(p.ruleNote) + '</div>' : '') +
        '<div class="plan-dose-list">' + doseItems + '</div>' +
        (p.vaccine.brands ? '<div class="dose-validity-rule"><strong>Products:</strong> ' + esc(p.vaccine.brands) + '</div>' : '') +
        (p.vaccine.notes ? '<div style="font-size:var(--text-xs);color:var(--c-text-secondary);margin-top:var(--s-2);padding-top:var(--s-2);border-top:1px solid var(--c-border-light)">' + esc(p.vaccine.notes) + '</div>' : '') +
        renderCaveatBlock(p.vaccine) +
      '</div>';
    }

    function renderSettled(p) {
      var isComplete = p.status === 'complete';
      return '<div class="plan-vaccine is-settled">' +
        '<div class="plan-vaccine-header">' +
          '<span class="plan-vaccine-name">' + esc(p.vaccine.name) + ' (' + esc(p.vaccine.abbr) + ')</span>' +
          (isComplete
            ? '<span class="plan-vaccine-status status-complete">Complete</span>'
            : '<span class="plan-vaccine-status" style="background:var(--c-border-light);color:var(--c-text-secondary)">N/A</span>') +
        '</div>' +
        '<div style="font-size:var(--text-sm);color:var(--c-text-secondary)">' +
          (isComplete
            ? p.dosesGiven + '/' + (p.targetDoses || p.vaccine.totalDoses) + ' doses received'
            : esc(p.message || '')) +
        '</div>' +
        (p.ruleNote ? '<div class="plan-rule-note">' + esc(p.ruleNote) + '</div>' : '') +
        renderCaveatBlock(p.vaccine) +
      '</div>';
    }

    var due = result.plan.filter(function (p) { return p.status === 'due'; });
    var settled = result.plan.filter(function (p) { return p.status !== 'due'; });

    var html = '';
    if (due.length) {
      html += due.map(renderDue).join('');
    } else {
      html += '<div class="today-empty">No further doses needed at this time.</div>';
    }
    if (settled.length) {
      html += '<details class="plan-settled">' +
        '<summary>' + settled.length + ' series already complete or no longer indicated</summary>' +
        settled.map(renderSettled).join('') +
      '</details>';
    }
    return html;
  }

  /* View 3: parent handout. Plain language, no jargon, prints clean. */
  function renderHandout(result, dobISO, todayISO) {
    var rows = result.todayVisit.map(function (t) {
      return '<tr><td><strong>' + esc(t.name) + '</strong></td><td>' + esc(t.abbr) + '</td>' +
        '<td>Today</td></tr>';
    }).join('');

    var laterRows = result.upcoming.slice(0, 10).map(function (u) {
      return '<tr><td><strong>' + esc(u.name) + '</strong></td><td>' + esc(u.abbr) + '</td>' +
        '<td>On or after ' + esc(humanDate(u.earliestDateISO)) + '</td></tr>';
    }).join('');

    var html = '<div class="handout">' +
      '<div class="handout-header">' +
        '<p class="handout-title">Your child’s vaccine plan</p>' +
        '<p class="handout-meta">Date of birth ' + esc(humanDate(dobISO)) +
          ' &middot; visit date ' + esc(humanDate(todayISO)) +
          ' &middot; age ' + esc(engine.formatAgeDisplay(result.ageDays)) + '</p>' +
      '</div>';

    if (result.todayVisit.length) {
      html += '<h3>Given at today’s visit</h3>' +
        '<table><thead><tr><th>Vaccine</th><th>Short name</th><th>When</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table>';
    } else {
      html += '<h3>Today’s visit</h3><p>No vaccines are needed today.</p>';
    }

    if (laterRows) {
      html += '<h3>Still to come</h3>' +
        '<p>These are not due yet. The date shown is the earliest your child can have them.</p>' +
        '<table><thead><tr><th>Vaccine</th><th>Short name</th><th>Earliest date</th></tr></thead>' +
        '<tbody>' + laterRows + '</tbody></table>';
    }

    html += '<h3>What to know</h3><ul>' +
      '<li>Your child does <strong>not</strong> need to start any series over, no matter how much time has passed.</li>' +
      '<li>Several vaccines can safely be given at the same visit. That is the fastest way to catch up.</li>' +
      '<li>Bring this sheet to the next visit, and keep your child’s vaccine record.</li>' +
      '</ul>';

    html += '<p class="handout-footnote">Prepared with TinyHumanMD for discussion with your child’s clinician. ' +
      'It is not a medical record and not medical advice. Your clinician makes the final decision.</p>' +
    '</div>';
    return html;
  }

  function displayPlan(result, dobISO, todayISO) {
    var card = $('#resultsCard');
    var wasHidden = card.style.display === 'none';
    card.style.display = '';
    var summary = $('#planSummary');

    if (result.totalDue === 0) {
      summary.className = 'plan-summary all-caught-up';
      summary.textContent = 'All caught up. No additional vaccines needed at this time.';
    } else {
      summary.className = 'plan-summary needs-catchup';
      summary.innerHTML = '<strong>' + result.totalDue + ' dose' + (result.totalDue > 1 ? 's' : '') + ' needed</strong> across ' +
        result.dueSeriesCount + ' vaccine' + (result.dueSeriesCount > 1 ? ' series' : '') + '. ' +
        result.totalComplete + ' series complete. ' +
        '<strong>' + result.todayVisit.length + ' can be given today.</strong>' +
        '<br><span style="font-size:var(--text-xs);color:var(--c-text-secondary)">A series never needs to be restarted, regardless of time elapsed between doses.</span>';
    }

    markPlanStale(false);
    $('#planNotes').innerHTML = renderNotes(result.notes);
    $('#viewToday').innerHTML = renderToday(result);
    $('#viewFull').innerHTML = renderFull(result);
    $('#viewHandout').innerHTML = renderHandout(result, dobISO, todayISO);

    attachPdf(result, dobISO, todayISO);

    var cta = $('#clinicPlanCta');
    if (cta) cta.hidden = result.totalDue === 0;

    /* Move focus to the results the first time they appear, so a keyboard or
       screen-reader user is not left on the Generate button with no signal
       that anything happened. #planSummary is a role=status live region, so
       the headline is announced either way. */
    if (wasHidden) {
      var heading = card.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: false });
      }
    }
  }

  var VIEW_ORDER = ['today', 'full', 'handout'];
  var VIEW_PANELS = { today: '#viewToday', full: '#viewFull', handout: '#viewHandout' };
  var VIEW_TABS = { today: '#viewTodayBtn', full: '#viewFullBtn', handout: '#viewHandoutBtn' };

  /* Tabs pattern: only the selected tab is in the tab order, and Arrow/Home/End
     move between them, so the three views are one stop rather than three. */
  function setView(which, focusTab) {
    VIEW_ORDER.forEach(function (k) {
      var view = $(VIEW_PANELS[k]);
      var btn = $(VIEW_TABS[k]);
      var selected = (k === which);
      if (view) view.hidden = !selected;
      if (btn) {
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
        btn.tabIndex = selected ? 0 : -1;
        if (selected && focusTab) btn.focus();
      }
    });
  }

  function wireViewTabs() {
    VIEW_ORDER.forEach(function (k, i) {
      var btn = $(VIEW_TABS[k]);
      if (!btn) return;
      btn.addEventListener('click', function () { setView(k); });
      btn.addEventListener('keydown', function (ev) {
        var next = null;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (i + 1) % VIEW_ORDER.length;
        else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = (i - 1 + VIEW_ORDER.length) % VIEW_ORDER.length;
        else if (ev.key === 'Home') next = 0;
        else if (ev.key === 'End') next = VIEW_ORDER.length - 1;
        if (next === null) return;
        ev.preventDefault();
        setView(VIEW_ORDER[next], true);
      });
    });
  }

  function attachPdf(result, dobISO, todayISO) {
    if (!window.TinyPDF) return;
    window.TinyPDF.attach('downloadPdfBtn', function () {
      var todayRows = result.todayVisit.map(function (t) {
        return { label: t.name + ' (' + t.abbr + ') dose ' + t.doseNum + ' of ' + t.ofTotal,
                 value: t.isOverdue ? 'GIVE TODAY (overdue)' : 'Give today',
                 emphasis: 'warn' };
      });
      var laterRows = result.upcoming.slice(0, 12).map(function (u) {
        return { label: u.name + ' (' + u.abbr + ') dose ' + u.doseNum,
                 value: 'Earliest ' + u.earliestDateISO + ' — ' + u.limitedBy };
      });
      var completeRows = result.plan.filter(function (p) { return p.status === 'complete'; }).map(function (p) {
        return { label: p.vaccine.name + ' (' + p.vaccine.abbr + ')', value: 'Complete', emphasis: 'ok' };
      });
      var agedOutRows = result.plan.filter(function (p) { return p.status === 'aged-out'; }).map(function (p) {
        return { label: p.vaccine.name + ' (' + p.vaccine.abbr + ')', value: 'N/A. ' + (p.message || 'aged out') };
      });

      var ageDays = result.ageDays;
      var ageYears = Math.floor(ageDays / 365.25);
      var ageMonths = Math.floor((ageDays - ageYears * 365.25) / 30.44);

      var noteRows = result.notes.map(function (n) {
        return { label: n.title, value: n.text, emphasis: n.level === 'info' ? undefined : 'warn' };
      });

      return {
        calculator: 'Catch-Up Vaccine Plan',
        guideline: 'ACIP catch-up immunization rules',
        inputs: [
          { label: 'Date of birth', value: dobISO },
          { label: 'Visit date', value: todayISO },
          { label: 'Age', value: ageYears + 'y ' + ageMonths + 'm (' + ageDays + ' days)' },
          { label: 'Catch-up table', value: result.ageBand.label }
        ],
        outputs: [{ label: 'Summary',
                     value: result.totalDue === 0
                       ? 'All caught up'
                       : (result.totalDue + ' dose' + (result.totalDue > 1 ? 's' : '') + ' needed, ' +
                          result.todayVisit.length + ' can be given today'),
                     emphasis: result.totalDue === 0 ? 'ok' : 'warn' }]
                 .concat(todayRows)
                 .concat(laterRows)
                 .concat(completeRows)
                 .concat(agedOutRows)
                 .concat(noteRows),
        summary: 'A series never needs to be restarted, regardless of time elapsed between doses. ' +
                 'Verify against the current CDC/ACIP catch-up schedule and the state immunization registry before administration.',
        references: [
          'CDC Advisory Committee on Immunization Practices (ACIP). Catch-up immunization schedule for persons aged 4 months–18 years who start late or who are more than 1 month behind.',
          'CDC Child and Adolescent Immunization Schedule, current year.',
          'CDC General Best Practice Guidelines for Immunization: Timing and Spacing of Immunobiologics.'
        ]
      };
    });
  }

  /* ── Clinic shot planner hand-off ─────────────────────────────
     Passes the SAME inputs the plan above was built from to the stock and
     plan pages through sessionStorage (this tab only). The plan page reruns
     the engine on them, so the due list is identical. Nothing is sent. */
  function openClinicPlanner() {
    var err = $('#clinicPlanError');
    function fail(msg) { if (err) { err.textContent = msg; err.style.display = ''; } }
    var dob = $('#dob').value;
    var today = $('#todayDate').value;
    if (!dob || !today) { fail('Enter the date of birth and today’s date first.'); return; }
    var payload = {
      version: 1,
      savedAt: new Date().toISOString(),
      input: {
        dobISO: dob,
        todayISO: today,
        receivedByVaccine: getReceivedDoseCounts(),
        doseDatesByVaccine: getDoseDates(),
        gestationalAgeWeeks: $('#gaWeeks') ? $('#gaWeeks').value : null,
        birthWeightGrams: $('#birthWeight') ? $('#birthWeight').value : null,
        motherHBsAg: $('#motherHbsag') ? $('#motherHbsag').value : null,
        conditions: selectedConditions()
      },
      comboDoses: comboDoses.slice()
    };
    var ok = false;
    try {
      window.sessionStorage.setItem('thmd.shotPlanner.case.v1', JSON.stringify(payload));
      ok = true;
    } catch (e) { ok = false; }
    if (!ok) { fail('This browser blocked local storage, so the plan cannot be passed to the next page.'); return; }
    if (err) { err.style.display = 'none'; err.textContent = ''; }
    window.location.href = '/catch-up/stock/';
  }

  /* ── Interval calculator ───────────────────────────────────────
     Bedside utility: shows weeks (and remainder days) between two
     dates. Driven by both inputs; updates live on change. Defaults
     "Later date" to today so a clinician's first move is to set
     "Earlier date" (the previous dose) and see weeks-since. */
  function setupIntervalCalc() {
    var a = $('#intervalA');
    var b = $('#intervalB');
    var out = $('#intervalOutput');
    if (!a || !b || !out) return;
    if (!b.value) b.value = localTodayISO();

    function recompute() {
      if (!a.value || !b.value) {
        out.textContent = 'Enter both dates to see the interval.';
        out.classList.remove('is-positive', 'is-negative');
        return;
      }
      var dA = new Date(a.value + 'T00:00:00Z').getTime();
      var dB = new Date(b.value + 'T00:00:00Z').getTime();
      if (isNaN(dA) || isNaN(dB)) {
        out.textContent = 'Could not parse one of the dates.';
        return;
      }
      var diffDays = Math.round((dB - dA) / (24 * 60 * 60 * 1000));
      var absDays = Math.abs(diffDays);
      var weeks = Math.floor(absDays / 7);
      var remDays = absDays - weeks * 7;
      var sign = diffDays < 0 ? '−' : '';
      var label;
      if (absDays === 0) label = 'Same day (0 weeks)';
      else if (weeks === 0) label = sign + absDays + ' day' + (absDays === 1 ? '' : 's');
      else if (remDays === 0) label = sign + weeks + ' week' + (weeks === 1 ? '' : 's');
      else label = sign + weeks + ' week' + (weeks === 1 ? '' : 's') + ' + ' + remDays + ' day' + (remDays === 1 ? '' : 's');
      out.textContent = label + '  •  ' + sign + absDays + ' day' + (absDays === 1 ? '' : 's') + ' total';
      out.classList.toggle('is-negative', diffDays < 0);
      out.classList.toggle('is-positive', diffDays > 0);
    }
    a.addEventListener('input', recompute);
    b.addEventListener('input', recompute);
    recompute();
  }

  /* ── Init ────────────────────────────────────────────────────── */
  /* Local calendar date. toISOString() is UTC, so from ~20:00 EDT onward it
     returns tomorrow, which silently shifted every age and interval by a day. */
  function localTodayISO() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function init() {
    var today = localTodayISO();
    $('#todayDate').value = today;
    buildHistoryForm();
    buildComboControls();
    buildConditions();
    buildIisSelect();
    setupIntervalCalc();

    $('#dob').addEventListener('change', updateAge);
    $('#todayDate').addEventListener('change', updateAge);
    $('#calcBtn').addEventListener('click', calculate);

    /* Every input that feeds computeCatchupPlan invalidates a rendered plan. */
    ['#dob', '#todayDate', '#gaWeeks', '#birthWeight', '#motherHbsag'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener('input', function () { markPlanStale(true); });
      el.addEventListener('change', function () { markPlanStale(true); });
    });
    ['#vaccineHistory', '#conditionsList', '#comboProduct', '#comboDate'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener('input', function () { markPlanStale(true); });
      el.addEventListener('change', function () { markPlanStale(true); });
    });

    var clinicBtn = $('#clinicPlanBtn');
    if (clinicBtn) clinicBtn.addEventListener('click', openClinicPlanner);

    var printBtn = $('#printBtn');
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

    wireViewTabs();
    setView('today');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
