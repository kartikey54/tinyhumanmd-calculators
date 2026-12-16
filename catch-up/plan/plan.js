/* ================================================================
   TinyHumanMD | Shot planner step 2: the plan
   Re-runs the catch-up engine on the inputs handed over from
   /catch-up/ (sessionStorage), then the shot planner on the clinic's
   stock (localStorage). Renders today's top 3 options, the full plan,
   the compare table and a printable parent handout. No network use
   beyond loading the same-origin product list.
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var engine = window.TinyCatchupEngine;
  var planner = window.TinyShotPlanner;
  var store = window.TinyClinicStock;

  var catalog = null;
  var stock = null;
  var theCase = null;
  var engineResult = null;
  var result = null;
  var selected = 0;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function humanDate(iso, withYear) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, withYear === false
      ? { month: 'short', day: 'numeric' }
      : { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function label(a) { return (catalog.antigenLabels && catalog.antigenLabels[a]) || a; }

  function showError(msg) {
    var el = $('#planError');
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
  }

  function monthsOld(iso) {
    var dob = theCase.input.dobISO;
    var m = 0;
    while (m < 400 && planner.addMonths(dob, m + 1) <= iso) m++;
    return m;
  }

  /* ── Inputs ─────────────────────────────────────────── */
  function dueEntry(id) {
    return (engineResult.plan || []).filter(function (p) { return p.vaccine.id === id && p.status === 'due'; })[0] || null;
  }

  function setupControls() {
    var today = theCase.input.todayISO;
    var mo = monthsOld(today);
    var mmr = dueEntry('mmr');
    var vr = dueEntry('var');
    var mmrvRelevant = mo >= 12 && mo < 48 &&
      ((mmr && mmr.dosesGiven === 0) || (vr && vr.dosesGiven === 0));
    $('#optMmrvWrap').hidden = !mmrvRelevant;

    var rv = dueEntry('rv');
    var hib = dueEntry('hib');
    $('#priorRvWrap').hidden = !(rv && rv.dosesGiven > 0);
    $('#priorHibWrap').hidden = !(hib && hib.dosesGiven > 0);
    $('#priorNone').hidden = !$('#priorRvWrap').hidden || !$('#priorHibWrap').hidden;

    $('#extraMenbWrap').hidden = !(mo >= 120 && mo < 312);
    $('#extraFluWrap').hidden = mo < 6;
    $('#extraCovidWrap').hidden = mo < 6;

    ['#optMmrv', '#optExtra', '#priorRv', '#priorHib', '#extraMenb', '#priorMenb', '#extraFlu', '#extraCovid']
      .forEach(function (sel) {
        $(sel).addEventListener('change', function () { selected = 0; compute(); });
      });
  }

  function plannerInput() {
    var extraDue = [];
    if (!$('#extraMenbWrap').hidden && $('#extraMenb').checked) extraDue.push('menb');
    if (!$('#extraFluWrap').hidden && $('#extraFlu').checked) extraDue.push('flu');
    if (!$('#extraCovidWrap').hidden && $('#extraCovid').checked) extraDue.push('covid');
    var priorBrands = {};
    if (!$('#priorRvWrap').hidden) priorBrands.rv = $('#priorRv').value;
    if (!$('#priorHibWrap').hidden) priorBrands.hib = $('#priorHib').value;
    if ($('#priorMenb').value) priorBrands.menb = $('#priorMenb').value;
    var tickedIds = Object.keys(stock.ticked).filter(function (k) { return stock.ticked[k]; });
    return {
      engineResult: engineResult,
      dobISO: theCase.input.dobISO,
      todayISO: theCase.input.todayISO,
      catalog: catalog,
      stock: tickedIds,
      pastDoses: (theCase.comboDoses || []).map(function (d) { return { productId: d.productId, dateISO: d.dateISO }; }),
      options: {
        parentPrefersMMRV: !$('#optMmrvWrap').hidden && $('#optMmrv').checked,
        allowExtraAntigens: $('#optExtra').checked,
        priorBrands: priorBrands,
        extraDue: extraDue,
        conditions: theCase.input.conditions || []
      }
    };
  }

  /* ── Rendering ──────────────────────────────────────── */
  function renderNotes(notes) {
    return (notes || []).map(function (n) {
      return '<div class="plan-note level-' + esc(n.level) + '"><span class="plan-note-title">' + esc(n.title) + '</span>' +
        esc(n.text) + '</div>';
    }).join('');
  }

  function slotHTML(slot) {
    var credits = slot.credits.map(function (c) {
      return esc(label(c.antigen)) + (c.doseNum ? ' dose ' + c.doseNum : '');
    }).join(' + ');
    var name = planner.slotName(slot);
    var tags = '';
    if (slot.unstocked) tags += '<span class="sp-slot-tag is-unstocked">' + (slot.blockedLive ? 'live spacing' : 'no brand in stock') + '</span>';
    if (!slot.countsAsShot) tags += '<span class="sp-slot-tag">' + esc(slot.route) + ', not a shot</span>';
    if (slot.extras.length) tags += '<span class="sp-slot-tag is-extra">extra ' + esc(slot.extras.map(label).join(', ')) + '</span>';
    return '<li><span class="sp-slot-brand">' + esc(name) + '</span> &ndash; ' + credits + tags +
      (slot.notes || []).map(function (n) { return '<span class="sp-slot-note">' + esc(n) + '</span>'; }).join('') +
      '</li>';
  }

  function renderToday() {
    var opts = result.options;
    var box = $('#todayOptions');
    if (!opts.length || !opts[0].visits.length) {
      box.innerHTML = '<div class="today-empty">No catch-up doses are due. Nothing to plan.</div>';
      return;
    }
    var today = theCase.input.todayISO;
    var firstISO = opts[0].visits[0].dateISO;
    var head = firstISO === today ? '' :
      '<div class="plan-note level-info"><span class="plan-note-title">Nothing can be given today</span>' +
      'The first visit is on or after ' + esc(humanDate(firstISO)) + '. The options below are for that visit.</div>';
    box.innerHTML = head + '<div class="sp-option-list">' + opts.map(function (o, i) {
      var v = o.visits[0];
      var sep = i === 0 && firstISO === today && result.dueTodaySeparately > v.shots
        ? 'vs. ' + result.dueTodaySeparately + ' separately' : '';
      var rank = i === 0 ? 'Option 1 · fewest shots' : 'Option ' + (i + 1);
      return '<div class="sp-option" data-option="' + i + '">' +
        '<input type="radio" name="todayOption" id="opt-' + i + '" value="' + i + '"' + (i === selected ? ' checked' : '') +
          ' aria-describedby="optlist-' + i + '" />' +
        '<label for="opt-' + i + '">' +
          '<span class="sp-option-rank">' + esc(rank) + '</span>' +
          '<span class="sp-shots" data-testid="shots-today">' + plural(v.shots, 'shot') + '</span>' +
          '<span class="sp-shots-sub">' + (firstISO === today ? 'today' : esc(humanDate(firstISO))) +
            (sep ? ' &middot; ' + esc(sep) : '') + ' &middot; ' + plural(o.totalVisits, 'visit') + ' to finish</span>' +
        '</label>' +
        '<ul class="sp-slots" id="optlist-' + i + '">' + v.slots.map(slotHTML).join('') +
          (v.deferred.length ? '<li>Moved to a later visit: ' + esc(v.deferred.map(function (d) { return label(d.antigen); }).join(', ')) + '</li>' : '') +
        '</ul></div>';
    }).join('') + '</div>';
    box.querySelectorAll('input[name="todayOption"]').forEach(function (r) {
      r.addEventListener('change', function () {
        selected = parseInt(r.value, 10) || 0;
        renderFull();
        renderHandout();
      });
    });
    box.querySelectorAll('.sp-option').forEach(function (card) {
      card.addEventListener('click', function (ev) {
        if (ev.target.closest('input, label, a')) return;
        var r = card.querySelector('input[type="radio"]');
        if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      });
    });
  }

  function current() { return result.options[selected] || result.options[0] || null; }

  function renderFull() {
    var p = current();
    if (!p || !p.visits.length) { $('#fullPlan').innerHTML = ''; $('#fullPlanFor').textContent = ''; return; }
    $('#fullPlanFor').textContent = 'For option ' + (selected + 1) + '. Each later visit is on the earliest valid date.';
    var rows = p.visits.map(function (v, i) {
      return '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(humanDate(v.dateISO)) +
        (i === 0 && v.dateISO === theCase.input.todayISO ? ' (today)' : ' or after') + '</td>' +
        '<td><ul class="sp-slots" style="margin:0">' + v.slots.map(slotHTML).join('') + '</ul></td>' +
        '<td class="num">' + v.shots + '</td></tr>';
    }).join('');
    $('#fullPlan').innerHTML = '<div class="sp-table-wrap"><table class="sp-table" data-testid="full-plan">' +
      '<thead><tr><th class="num" scope="col">Visit</th><th scope="col">Date</th><th scope="col">Vaccines and brands</th><th class="num" scope="col">Shots</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<div class="sp-totals"><span>Visits <strong>' + p.totalVisits + '</strong></span>' +
      '<span>Total shots <strong>' + p.totalShots + '</strong></span>' +
      '<span>Done by <strong>' + esc(humanDate(p.doneByISO)) + '</strong></span></div>';
  }

  function renderCompare(rows) {
    $('#compareTable').innerHTML = '<div class="sp-table-wrap"><table class="sp-table" data-testid="compare">' +
      '<thead><tr><th scope="col">Plan</th><th class="num" scope="col">Shots today</th><th class="num" scope="col">Visits</th>' +
      '<th class="num" scope="col">Total shots</th><th scope="col">Done by</th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr' + (i === 0 ? ' class="is-recommended"' : '') + '><td>' + esc(r.label) + '</td>' +
          '<td class="num">' + r.shotsToday + '</td><td class="num">' + r.visits + '</td>' +
          '<td class="num">' + r.totalShots + '</td><td>' + esc(humanDate(r.doneByISO)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sp-note" style="margin-top:var(--s-2)">A cap moves doses to later visits; it never drops a dose. Giving every due dose today is the recommended catch-up approach.</p>';
  }

  function renderHandout() {
    var p = current();
    var clinic = stock.clinicName ? esc(stock.clinicName) : 'Your clinic';
    var today = theCase.input.todayISO;
    var html = '<p class="handout-title" style="font-weight:800;margin:0">' + clinic + '</p>' +
      '<p class="handout-meta">Vaccine plan prepared ' + esc(humanDate(today)) + '</p>';
    if (!p || !p.visits.length) {
      $('#handout').innerHTML = html + '<p class="sp-handout-big">No vaccines are needed right now.</p>';
      return;
    }
    var first = p.visits[0];
    var givenToday = first.dateISO === today;
    var next = givenToday ? p.visits[1] : first;
    var summary = (givenToday ? 'Today: ' + plural(first.shots, 'shot') + '.' : 'Today: no vaccines.') +
      (next ? ' Next visit: on or after ' + humanDate(next.dateISO, false) + '.' : ' No more visits needed for these vaccines.');
    html += '<p class="sp-handout-big" data-testid="handout-summary">' + esc(summary) + '</p>';
    function names(v) {
      var seen = [];
      v.slots.forEach(function (s) { s.credits.forEach(function (c) { var l = label(c.antigen); if (seen.indexOf(l) === -1) seen.push(l); }); });
      return seen.join(', ');
    }
    if (givenToday) html += '<h3>Given today</h3><p>' + esc(names(first)) + '</p>';
    var later = p.visits.slice(givenToday ? 1 : 0);
    if (later.length) {
      html += '<h3>Coming visits</h3><table><thead><tr><th>On or after</th><th>Vaccines</th><th>Shots</th></tr></thead><tbody>' +
        later.map(function (v) {
          return '<tr><td>' + esc(humanDate(v.dateISO)) + '</td><td>' + esc(names(v)) + '</td><td>' + v.shots + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    html += '<p class="handout-footnote">Your child does not need to restart any series. Bring this sheet and your child\'s vaccine record to each visit. ' +
      'Proposed plan. Confirm with package insert, AAP/CDC guidance and state registry.</p>';
    $('#handout').innerHTML = html;
  }

  function renderPlannerNotes() {
    var notes = [];
    if (result.best && result.best.unstocked.length) {
      var names = [];
      var blocked = [];
      result.best.unstocked.forEach(function (u) {
        if (u.blockedLive) {
          var t = label(u.antigen) + ': ' + planner.slotName({ unstocked: true, blockedLive: u.blockedLive });
          if (blocked.indexOf(t) === -1) blocked.push(t);
          return;
        }
        var l = label(u.antigen); if (names.indexOf(l) === -1) names.push(l);
      });
      if (names.length) notes.push({ level: 'warn', title: 'No brand in stock for ' + names.join(', '),
        text: 'These doses are still in the plan, shown as "no brand in stock". Tick a brand on the stock page or source one before the visit.' });
      if (blocked.length) notes.push({ level: 'warn', title: 'Live-vaccine spacing',
        text: blocked.join('. ') + '.' });
    }
    result.warnings.forEach(function (w) { notes.push({ level: 'warn', title: 'Check', text: w }); });
    if (result.notPlanned.length) {
      notes.push({ level: 'info', title: 'Not yet due',
        text: result.notPlanned.map(function (n) { return n.label + ' from ' + humanDate(n.earliestDateISO); }).join('; ') +
          '. These start on the routine schedule and are not part of this plan.' });
    }
    $('#plannerNotes').innerHTML = renderNotes(notes);
  }

  function compute() {
    try {
      var input = plannerInput();
      result = planner.planShots(input);
      if (selected >= result.options.length) selected = 0;
      renderPlannerNotes();
      renderToday();
      renderFull();
      renderCompare(planner.compareCaps(input));
      renderHandout();
      showError('');
    } catch (e) {
      showError('Could not build the plan: ' + (e && e.message ? e.message : 'unknown error') + '.');
    }
  }

  function init() {
    theCase = store.readCase();
    if (!theCase) { $('#noCase').hidden = false; return; }
    if (!engine || !planner) { showError('The planner scripts did not load. Reload the page.'); return; }
    try {
      engineResult = engine.computeCatchupPlan(theCase.input);
    } catch (e) {
      showError('Could not read the child\'s details: ' + (e && e.message ? e.message : 'unknown error') + '.');
      return;
    }
    store.loadCatalog().then(function (cat) {
      catalog = cat;
      stock = store.readStock(catalog);
      $('#planApp').hidden = false;
      var tickedCount = Object.keys(stock.ticked).filter(function (k) { return stock.ticked[k]; }).length;
      $('#childSummary').innerHTML = 'Date of birth ' + esc(humanDate(theCase.input.dobISO)) + ' &middot; visit ' +
        esc(humanDate(theCase.input.todayISO)) + ' &middot; ' + esc(engine.formatAgeDisplay(engineResult.ageDays)) +
        ' &middot; ' + esc(engineResult.totalDue) + ' doses due &middot; ' + tickedCount + ' brands in stock' +
        (stock.clinicName ? ' at ' + esc(stock.clinicName) : '') + '.';
      $('#engineNotes').innerHTML = renderNotes(engineResult.notes);
      setupControls();
      compute();
      $('#printHandoutBtn').addEventListener('click', function () {
        document.body.classList.add('sp-print-handout');
        window.print();
      });
      window.addEventListener('afterprint', function () { document.body.classList.remove('sp-print-handout'); });
    }).catch(function (e) {
      showError((e && e.message) || 'Could not load the vaccine product list.');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
