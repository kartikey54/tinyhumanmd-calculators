/* ================================================================
   TinyHumanMD | Clinic Shot Planner
   Pure logic, no DOM. Works in the browser (window.TinyShotPlanner)
   and in node (module.exports) for the vitest suite.

   Takes the catch-up engine's output (catch-up-engine.js
   computeCatchupPlan) plus the brands a clinic has in stock and
   turns the due doses into the fewest injections:
     - today's top 3 options
     - a visit-by-visit plan at the earliest valid dates
     - a compare run (no cap / max 3 / max 2 shots per visit)

   The ENGINE decides which antigens and dose numbers are due, their
   minimum ages and minimum intervals. The planner never adds or drops
   an antigen dose on its own; it only picks products and dates. The
   two brand-driven exceptions the clinical review asked for are:
     - Rotarix-only rotavirus series = 2 doses (RotaTeq/unknown = 3)
     - PedvaxHIB-only Hib primary series = 2 doses, then booster
   Everything else about the series comes from the engine.

   Nothing here touches the network or storage.
   ================================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.TinyShotPlanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MS_PER_DAY = 86400000;
  /* Same-day or >=28 days apart. Live injectable and intranasal only;
     oral rotavirus is not subject to it (matches engine LIVE_SPACING_IDS). */
  var LIVE_SPACING_DAYS = 28;
  var LIVE_ANTIGENS = ['mmr', 'var'];
  /* Engine constants reused, not invented: HepB dose 3 >=16 weeks after
     dose 1, HPV dose 3 >=5 months after dose 1 (catch-up-engine.js
     forward chain), Hib/PCV catch-up minimum age 12 months and 8-week
     booster interval (AGE_12_MO / minInterval 56 in applyDynamicRules). */
  var HEPB_DOSE3_FROM_DOSE1_DAYS = 112;
  var HPV_DOSE3_FROM_DOSE1_MONTHS = 5;
  var HIB_BOOSTER_MIN_AGE_DAYS = 365;
  var HIB_BOOSTER_MIN_INTERVAL_DAYS = 56;
  /* Engine AGE_4_YR: minimum age of the final IPV dose. */
  var ENGINE_AGE_4_YR_DAYS = 1461;
  /* MMRV dose 1 preference window: 12-47 months. */
  var MMRV_PREF_FROM_MONTHS = 12;
  var MMRV_PREF_UNTIL_MONTHS = 48;

  /* Splitting visits: age-limited series first (spec rule). */
  var AGE_LIMITED_FIRST = ['rv', 'hib', 'pcv'];
  var FIXED_ORDER = ['rv', 'hib', 'pcv', 'dtap', 'ipv', 'hepb', 'mmr', 'var', 'hepa',
    'tdap', 'hpv', 'menacwy', 'menb', 'flu', 'covid', 'rsv'];
  /* Antigens the clinician can add on the plan page. The engine does not
     compute them, so the planner plans ONE dose, due from today, and never
     invents a follow-up dose or interval. Under a max-shots cap that dose
     can move to a later visit like any other deferred dose. */
  var EXTRA_DUE_ANTIGENS = ['menb', 'flu', 'covid'];
  var ORAL_OR_NASAL_ANTIGENS = ['rv'];

  var MAX_SOLUTIONS = 4000;
  var MAX_VISITS = 60;

  /* ── Date helpers (UTC, calendar-safe) ─────────────────────── */
  function parseISO(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      throw new Error('Invalid date: ' + iso + '. Use YYYY-MM-DD.');
    }
    var p = iso.split('-');
    var t = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    if (Number.isNaN(t)) throw new Error('Invalid date: ' + iso);
    return t;
  }
  function toISO(t) {
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0');
  }
  function addDays(iso, n) { return toISO(parseISO(iso) + n * MS_PER_DAY); }
  function addMonths(iso, months) {
    var d = new Date(parseISO(iso));
    var day = d.getUTCDate();
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth() + months;
    var first = Date.UTC(y, m, 1);
    var fd = new Date(first);
    var lastDay = new Date(Date.UTC(fd.getUTCFullYear(), fd.getUTCMonth() + 1, 0)).getUTCDate();
    return toISO(Date.UTC(fd.getUTCFullYear(), fd.getUTCMonth(), Math.min(day, lastDay)));
  }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / MS_PER_DAY); }
  function maxISO() {
    var best = null;
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v && (!best || v > best)) best = v;
    }
    return best;
  }
  function minISO(a, b) { if (!a) return b; if (!b) return a; return a < b ? a : b; }

  /* {value, unit} -> the date the child reaches that age. */
  function ageBoundary(dobISO, age) {
    if (!age) return null;
    var v = Number(age.value) || 0;
    switch (age.unit) {
      case 'days': return addDays(dobISO, v);
      case 'weeks': return addDays(dobISO, v * 7);
      case 'months': return addMonths(dobISO, v);
      case 'years': return addMonths(dobISO, v * 12);
      default: throw new Error('Unknown age unit: ' + age.unit);
    }
  }

  /* ── Catalog helpers ───────────────────────────────────────── */
  function hasRule(p, name) {
    return (p.rules || []).some(function (r) { return r === name || r.indexOf(name + ':') === 0; });
  }
  function ruleArg(p, name) {
    var r = (p.rules || []).filter(function (x) { return x.indexOf(name + ':') === 0; })[0];
    return r ? r.slice(name.length + 1) : null;
  }
  function productById(catalog, id) {
    var list = catalog.products || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function isLiveProduct(p) { return hasRule(p, 'live'); }
  function licensedFor(p, antigen, doseNum) {
    var ld = p.licensedDoses && p.licensedDoses[antigen];
    if (ld === 'any') return true;
    if (!Array.isArray(ld)) return false;
    if (doseNum === null || doseNum === undefined) return false;
    return ld.indexOf(doseNum) !== -1;
  }
  function productAgeOK(p, dobISO, dateISO) {
    var lo = ageBoundary(dobISO, p.minAge);
    if (lo && dateISO < lo) return false;
    var hi = ageBoundary(dobISO, p.maxAge);
    if (hi && dateISO >= hi) return false;
    return true;
  }
  function antigenLabel(catalog, a) {
    return (catalog.antigenLabels && catalog.antigenLabels[a]) || a;
  }

  /* ── Engine input from a dose history with brands ─────────────
     pastDoses: [{ antigen, dateISO, productId }] or
                [{ productId, dateISO }] for a combination product.
     A product credits one dose of every engine antigen it contains. */
  function engineInputFromPastDoses(pastDoses, catalog) {
    var dates = {};
    (pastDoses || []).forEach(function (d) {
      var antigens = [];
      if (d.productId) {
        var p = productById(catalog, d.productId);
        if (p) antigens = p.antigens.slice();
      }
      if (!antigens.length && d.antigen) antigens = [d.antigen];
      antigens.forEach(function (a) {
        if (EXTRA_DUE_ANTIGENS.indexOf(a) !== -1 || a === 'rsv') return;
        (dates[a] = dates[a] || []).push(d.dateISO || null);
      });
    });
    var received = {};
    Object.keys(dates).forEach(function (a) {
      dates[a].sort(function (x, y) {
        if (x === null) return 1;
        if (y === null) return -1;
        return x < y ? -1 : (x > y ? 1 : 0);
      });
      received[a] = dates[a].length;
    });
    return { receivedByVaccine: received, doseDatesByVaccine: dates };
  }

  /* Brand of each prior dose of one antigen. Doses recorded with a product
     id use it; the rest take the clinician's "prior brand" answer, or
     'unknown'. */
  function priorBrandsFor(antigen, input, dosesGiven, catalog) {
    var out = [];
    (input.pastDoses || []).forEach(function (d) {
      if (!d.productId) return;
      var p = productById(catalog, d.productId);
      if (p && p.antigens.indexOf(antigen) !== -1) out.push(p.id);
    });
    var fallback = (input.options && input.options.priorBrands && input.options.priorBrands[antigen]) || 'unknown';
    while (out.length < dosesGiven) out.push(fallback);
    return out;
  }

  /* ── Series state from the engine result ───────────────────── */
  function historyDates(entry) {
    var dates = [];
    (entry.validDated || []).forEach(function (d) { if (d && d.dateISO) dates.push(d.dateISO); });
    (entry.invalid || []).forEach(function (d) { if (d && d.dateISO) dates.push(d.dateISO); });
    dates.sort();
    return dates;
  }

  function buildBaseSeries(input, catalog) {
    var engine = input.engineResult;
    var dobISO = input.dobISO;
    var out = [];
    var liveHistory = [];

    (engine.plan || []).forEach(function (entry) {
      var id = entry.vaccine && entry.vaccine.id;
      if (!id) return;
      /* Every recorded live dose (valid or not) still creates the 28-day
         constraint, exactly as the engine treats it. */
      if (LIVE_ANTIGENS.indexOf(id) !== -1) {
        historyDates(entry).forEach(function (d) { liveHistory.push(d); });
      }
      if (entry.status !== 'due' || !entry.nextDoses || !entry.nextDoses.length) return;
      var hist = historyDates(entry);
      var firstValid = (entry.validDated && entry.validDated.length) ? entry.validDated[0].dateISO : null;
      var s = {
        antigen: id,
        label: antigenLabel(catalog, id),
        target: entry.targetDoses || entry.vaccine.totalDoses,
        dosesGiven: entry.dosesGiven || 0,
        doses: entry.nextDoses.map(function (d, i) {
          return {
            doseNum: d.doseNum,
            minAge: d.minAge || 0,
            minInterval: d.minInterval || 0,
            engineEarliest: i === 0 ? d.earliestDateISO : null,
            booster: false
          };
        }),
        lastDateISO: hist.length ? hist[hist.length - 1] : null,
        firstDateISO: firstValid,
        todayOnly: false,
        rvCutoffISO: null,
        rvFirstCutoffISO: null
      };
      if (id === 'rv') {
        /* 8 months 0 days, absolute, no grace. Engine stores 244 days; the
           conservative choice is the EARLIER of that and the calendar 8-month
           birthday. Dose 1 by 14 weeks 6 days (engine maxFirstDose). */
        var engineMax = entry.vaccine.maxAge || 244;
        s.rvCutoffISO = minISO(addDays(dobISO, engineMax), addMonths(dobISO, 8));
        s.rvFirstCutoffISO = addDays(dobISO, entry.vaccine.maxFirstDose || 104);
      }
      if (id === 'hib') {
        /* The final Hib dose given at >=12 months after a primary dose is the
           booster; Vaxelis is not licensed for it. Conservative: any final
           Hib dose with a 12-month minimum age is treated as the booster,
           including the single dose that completes a late start. */
        s.doses.forEach(function (d) {
          if (d.doseNum === s.target && d.minAge >= HIB_BOOSTER_MIN_AGE_DAYS) d.booster = true;
        });
      }
      out.push(s);
    });

    /* RSV antibody: only if the engine lists an RSV item (it currently does
       not; RSV is a note). Handled generically above, so nothing to add. */

    var extras = (input.options && input.options.extraDue) || [];
    extras.forEach(function (a) {
      if (EXTRA_DUE_ANTIGENS.indexOf(a) === -1) return;
      if (out.some(function (s) { return s.antigen === a; })) return;
      out.push({
        antigen: a,
        label: antigenLabel(catalog, a),
        target: null,
        dosesGiven: 0,
        doses: [{ doseNum: null, minAge: 0, minInterval: 0, engineEarliest: input.todayISO, booster: false }],
        lastDateISO: null,
        firstDateISO: null,
        todayOnly: true
      });
    });

    return { series: out, liveHistory: liveHistory };
  }

  /* ── Scenarios: brand choices that change the dose COUNT ───────
     Rotavirus: Rotarix-only = 2 doses; RotaTeq / unknown / mixed = 3.
     Hib: PedvaxHIB-only primary = 2 doses then booster; otherwise 3+1.
     Each scenario is planned in full and the best ones are offered. */
  function scenariosFor(base, input, catalog, stockSet) {
    var rvModes = [null];
    var hibModes = [null];
    var facts = {};

    base.series.forEach(function (s) {
      if (s.antigen === 'rv') {
        var rvBrands = priorBrandsFor('rv', input, s.dosesGiven, catalog);
        var allRotarix = rvBrands.every(function (b) { return b === 'rotarix'; });
        facts.rvHistoryMixed = rvBrands.some(function (b) { return b !== 'rotarix'; });
        rvModes = [];
        if (allRotarix && s.dosesGiven >= 2) {
          rvModes.push('2'); /* an all-Rotarix series is complete at 2 doses */
        } else {
          if (allRotarix && stockSet.rotarix) rvModes.push('2');
          rvModes.push('3');
        }
      }
      if (s.antigen === 'hib') {
        var hibBrands = priorBrandsFor('hib', input, s.dosesGiven, catalog);
        var allPedvax = hibBrands.every(function (b) { return b === 'pedvaxhib'; });
        facts.hibHistoryMixed = hibBrands.some(function (b) { return b !== 'pedvaxhib'; });
        hibModes = ['standard'];
        /* PRP-OMP 2-dose primary applies only to the infant primary series
           (engine target 4 = child under 12 months, primary not yet done). */
        if (s.target === 4 && allPedvax) {
          if (s.dosesGiven >= 2) hibModes = ['prpomp'];
          else if (stockSet.pedvaxhib) hibModes.push('prpomp');
        }
      }
    });

    var out = [];
    rvModes.forEach(function (rv) {
      hibModes.forEach(function (hib) { out.push({ rvMode: rv, hibMode: hib, facts: facts }); });
    });
    return out;
  }

  function applyScenario(base, scenario, dobISO) {
    return base.series.map(function (s0) {
      var s = JSON.parse(JSON.stringify(s0));
      s.idx = 0;
      s.planned = 0;
      s.extraDates = [];
      if (s.antigen === 'rv' && scenario.rvMode === '2') {
        s.target = 2;
        s.doses = s.doses.filter(function (d) { return d.doseNum <= 2; });
      }
      if (s.antigen === 'hib' && scenario.hibMode === 'prpomp') {
        var primary = s.doses.filter(function (d) { return d.doseNum <= 2; });
        primary.push({
          doseNum: 3,
          minAge: HIB_BOOSTER_MIN_AGE_DAYS,
          minInterval: HIB_BOOSTER_MIN_INTERVAL_DAYS,
          engineEarliest: null,
          booster: true,
          prpOmpBooster: true
        });
        s.doses = primary;
        s.target = 3;
      }
      return s;
    }).filter(function (s) { return s.doses.length > 0; });
  }

  /* ── Earliest date for a series' next dose ─────────────────── */
  function liveBlockUntil(dateISO, liveDates) {
    /* Returns null if a live dose may be given on dateISO, otherwise the
       first date it may be given. */
    var until = null;
    liveDates.forEach(function (L) {
      if (L >= dateISO) return;
      var gap = daysBetween(L, dateISO);
      if (gap > 0 && gap < LIVE_SPACING_DAYS) {
        var free = addDays(L, LIVE_SPACING_DAYS);
        if (!until || free > until) until = free;
      }
    });
    return until;
  }

  /* floorISO: the visit date being considered. A dose that became eligible
     earlier but was not given (cap, or no visit yet) is judged from that
     date, so the live-vaccine check sees the real gap. */
  function earliestFor(s, ctx, liveDates, floorISO) {
    var d = s.doses[s.idx];
    if (!d) return null;
    var e = maxISO(
      ctx.todayISO,
      floorISO,
      s.planned === 0 && d.engineEarliest ? d.engineEarliest : null,
      addDays(ctx.dobISO, d.minAge || 0),
      (s.lastDateISO && d.minInterval) ? addDays(s.lastDateISO, d.minInterval) : null
    );
    if (s.antigen === 'hepb' && d.doseNum === 3 && s.firstDateISO) {
      e = maxISO(e, addDays(s.firstDateISO, HEPB_DOSE3_FROM_DOSE1_DAYS));
    }
    if (s.antigen === 'hpv' && d.doseNum === 3 && s.firstDateISO) {
      e = maxISO(e, addMonths(s.firstDateISO, HPV_DOSE3_FROM_DOSE1_MONTHS));
    }
    if (LIVE_ANTIGENS.indexOf(s.antigen) !== -1) {
      var guard = 0;
      var blocked = liveBlockUntil(e, liveDates);
      while (blocked && guard++ < 20) { e = blocked; blocked = liveBlockUntil(e, liveDates); }
    }
    return e;
  }

  /* ── Product filters for one dose at one visit ─────────────── */
  function creditOK(p, s, dose, dateISO, ctx) {
    var a = s.antigen;
    if (!licensedFor(p, a, dose.doseNum)) {
      if (!(s.todayOnly && p.licensedDoses && p.licensedDoses[a] === 'any')) return false;
    }
    if (a === 'hepb' && hasRule(p, 'notHepBBirthDose') && dateISO < addDays(ctx.dobISO, 42)) return false;
    if (a === 'tdap' && hasRule(p, 'tdOnly') && !(dose.doseNum >= 2 && s.target >= 2)) return false;
    if (a === 'rv') {
      if (ctx.scenario.rvMode === '2' && p.id !== 'rotarix') return false;
      if (ctx.scenario.rvMode === '3' && !ctx.scenario.facts.rvHistoryMixed && p.id === 'rotarix') {
        /* A 3-dose series with no RotaTeq/unknown dose so far would be an
           all-Rotarix series, which is 2 doses: Rotarix here would be an
           extra dose. Use RotaTeq for a 3-dose plan. */
        return false;
      }
    }
    if (a === 'hib') {
      var primary = dateISO < addDays(ctx.dobISO, HIB_BOOSTER_MIN_AGE_DAYS) && !dose.booster;
      /* Vaxelis is licensed for the infant primary only: never for a Hib dose
         given at 12 months or older (other than dose 1), whatever its number. */
      if (hasRule(p, 'notHibBooster') && (dose.booster || (!primary && dose.doseNum !== 1))) return false;
      if (ctx.scenario.hibMode === 'prpomp' && primary && !hasRule(p, 'hibPrpOmp')) return false;
      if (ctx.scenario.hibMode === 'standard' && primary && hasRule(p, 'hibPrpOmp') &&
          !ctx.scenario.facts.hibHistoryMixed) {
        /* PedvaxHIB in a primary that is otherwise all PedvaxHIB is the
           prpomp scenario; here it would make a mixed 3-dose primary. */
        return false;
      }
    }
    if (a === 'menb' && ctx.menbFamily) {
      var fam = ruleArg(p, 'menbFamily');
      if (fam && fam !== ctx.menbFamily) return false;
    }
    return true;
  }

  function productUsableAt(p, dateISO, ctx, liveDates) {
    if (!ctx.stockSet[p.id]) return false;
    if (!productAgeOK(p, ctx.dobISO, dateISO)) return false;
    if (hasRule(p, 'seasonalAntibody') && !ctx.hasRsvItem) return false;
    if (hasRule(p, 'laiv')) {
      if (ctx.conditions.length) return false;
      if (liveBlockUntil(dateISO, liveDates)) return false;
    }
    if (isLiveProduct(p) && liveBlockUntil(dateISO, liveDates)) return false;
    return true;
  }

  /* ── One visit: choose products for the eligible doses ─────────
     items: [{ s, dose }] in priority order.
     Returns ranked option groups. Interchangeable brands (same credited
     doses, same extras, same shot count) are merged into one slot. */
  function searchVisit(items, dateISO, ctx, liveDates, cap) {
    var solutions = [];
    var products = (ctx.catalog.products || []).filter(function (p) {
      return productUsableAt(p, dateISO, ctx, liveDates);
    });
    var itemIndex = {};
    items.forEach(function (it, i) { itemIndex[it.s.antigen] = i; });
    var ageMonthsAtLeast = function (m) { return dateISO >= addMonths(ctx.dobISO, m); };

    function outcomeFor(p, i, covered) {
      var credits = [];
      var extras = [];
      var notes = [];
      for (var k = 0; k < p.antigens.length; k++) {
        var a = p.antigens[k];
        var j = itemIndex[a];
        if (j !== undefined) {
          if (j < i || covered[a]) return null; /* already decided: would be a double dose */
          var it = items[j];
          if (!creditOK(p, it.s, it.dose, dateISO, ctx)) return null;
          credits.push({ antigen: a, doseNum: it.dose.doseNum });
          continue;
        }
        /* Not due at this visit: an extra antigen dose. */
        if (hasRule(p, 'requiresAllComponentsDue')) return null;
        var ser = ctx.seriesByAntigen[a];
        if (hasRule(p, 'pentacelDose4Ipv') && a === 'ipv' &&
            !ageMonthsAtLeast(48) &&
            (!ser || (ser.doses[ser.idx] && ser.doses[ser.idx].minAge >= ENGINE_AGE_4_YR_DAYS)) &&
            p.antigens.some(function (x) {
              var jj = itemIndex[x];
              return x === 'dtap' && jj !== undefined && items[jj].dose.doseNum === 4;
            })) {
          extras.push(a);
          notes.push('The IPV in this 4th Pentacel dose does not count as the final IPV dose; IPV is still due at 4 years or older.');
          continue;
        }
        var allowed = (ruleArg(p, 'extraAntigenAllowed') || '').split(',');
        if (ctx.allowExtra && allowed.indexOf(a) !== -1 && !isLiveProduct(p)) {
          extras.push(a);
          notes.push('Includes an extra ' + antigenLabel(ctx.catalog, a) + ' dose that does not count toward the series' +
            (ser ? '; the next ' + antigenLabel(ctx.catalog, a) + ' dose is spaced from it.' : '.'));
          continue;
        }
        return null;
      }
      if (!credits.length) return null;
      if (hasRule(p, 'mmrvDose1ParentPreference') && !ctx.parentPrefersMMRV &&
          credits.some(function (c) { return (c.antigen === 'mmr' || c.antigen === 'var') && c.doseNum === 1; }) &&
          ageMonthsAtLeast(MMRV_PREF_FROM_MONTHS) && !ageMonthsAtLeast(MMRV_PREF_UNTIL_MONTHS)) {
        return null;
      }
      return { credits: credits, extras: extras, notes: notes };
    }

    function rec(i, covered, slots, deferred, shots) {
      if (solutions.length >= MAX_SOLUTIONS) return;
      if (cap !== null && cap !== undefined && shots > cap) return;
      if (i === items.length) {
        solutions.push({ slots: slots.slice(), deferred: deferred.slice(), shots: shots });
        return;
      }
      var it = items[i];
      var a = it.s.antigen;
      if (covered[a]) { rec(i + 1, covered, slots, deferred, shots); return; }

      /* Group candidate products by identical outcome. */
      var groups = {};
      var order = [];
      products.forEach(function (p) {
        if (p.antigens.indexOf(a) === -1) return;
        var o = outcomeFor(p, i, covered);
        if (!o) return;
        var key = o.credits.map(function (c) { return c.antigen + c.doseNum; }).sort().join('+') +
          '|' + o.extras.slice().sort().join('+') + '|' + (p.countsAsShot ? 1 : 0) + '|' + p.route;
        if (!groups[key]) { groups[key] = { outcome: o, products: [], countsAsShot: p.countsAsShot, route: p.route }; order.push(key); }
        groups[key].products.push(p);
      });

      order.forEach(function (key) {
        var g = groups[key];
        var nextCovered = Object.assign({}, covered);
        g.outcome.credits.forEach(function (c) { nextCovered[c.antigen] = true; });
        slots.push({
          productIds: g.products.map(function (p) { return p.id; }),
          brands: g.products.map(function (p) { return p.brand; }),
          credits: g.outcome.credits,
          extras: g.outcome.extras,
          notes: g.outcome.notes,
          countsAsShot: !!g.countsAsShot,
          route: g.route,
          live: g.products.some(isLiveProduct),
          unstocked: false
        });
        rec(i + 1, nextCovered, slots, deferred, shots + (g.countsAsShot ? 1 : 0));
        slots.pop();
      });

      if (!order.length) {
        /* Never drop a due dose: no ticked brand fits, so list the antigen
           with no brand. Counted as one shot unless the antigen is oral. */
        var oral = ORAL_OR_NASAL_ANTIGENS.indexOf(a) !== -1;
        /* A ticked live brand that fits except for the 28-day live spacing
           is reported as blocked, not as "no brand in stock". */
        var blockedLive = null;
        (ctx.catalog.products || []).forEach(function (p) {
          if (p.antigens.indexOf(a) === -1 || !ctx.stockSet[p.id] || !isLiveProduct(p)) return;
          if (!productAgeOK(p, ctx.dobISO, dateISO)) return;
          if (hasRule(p, 'laiv') && ctx.conditions.length) return;
          if (!creditOK(p, it.s, it.dose, dateISO, ctx)) return;
          var until = liveBlockUntil(dateISO, liveDates);
          if (!until) return;
          if (!blockedLive) blockedLive = { productIds: [], brands: [], untilISO: until };
          blockedLive.productIds.push(p.id);
          blockedLive.brands.push(p.brand);
          if (until > blockedLive.untilISO) blockedLive.untilISO = until;
        });
        var nc = Object.assign({}, covered);
        nc[a] = true;
        slots.push({
          productIds: [], brands: [],
          credits: [{ antigen: a, doseNum: it.dose.doseNum }],
          extras: [], notes: [],
          countsAsShot: !oral, route: oral ? 'oral' : 'IM',
          live: LIVE_ANTIGENS.indexOf(a) !== -1,
          unstocked: true,
          blockedLive: blockedLive
        });
        rec(i + 1, nc, slots, deferred, shots + (oral ? 0 : 1));
        slots.pop();
      }

      if (cap !== null && cap !== undefined) {
        deferred.push({ antigen: a, doseNum: it.dose.doseNum });
        rec(i + 1, covered, slots, deferred, shots);
        deferred.pop();
      }
    }

    rec(0, {}, [], [], 0);

    function coverageVector(sol) {
      var def = {};
      sol.deferred.forEach(function (d) { def[d.antigen] = true; });
      return items.map(function (it) { return def[it.s.antigen] ? 0 : 1; });
    }
    function stat(sol) {
      return {
        cov: coverageVector(sol),
        unstocked: sol.slots.filter(function (x) { return x.unstocked; }).length,
        extras: sol.slots.reduce(function (n, x) { return n + x.extras.length; }, 0),
        slots: sol.slots.length
      };
    }
    solutions.forEach(function (s) { s._stat = stat(s); });
    solutions.sort(function (A, B) {
      var a = A._stat, b = B._stat;
      for (var k = 0; k < a.cov.length; k++) if (a.cov[k] !== b.cov[k]) return b.cov[k] - a.cov[k];
      if (a.unstocked !== b.unstocked) return a.unstocked - b.unstocked;
      if (A.shots !== B.shots) return A.shots - B.shots;
      if (a.extras !== b.extras) return a.extras - b.extras;
      if (a.slots !== b.slots) return a.slots - b.slots;
      return 0;
    });
    /* A solution that defers everything is not a visit. */
    return solutions.filter(function (s) { return s.slots.length > 0; }).map(function (s) {
      delete s._stat;
      s.key = slotKey(s);
      return s;
    });
  }

  function slotKey(sol) {
    return sol.slots.map(function (x) {
      return x.credits.map(function (c) { return c.antigen + c.doseNum; }).sort().join('+') +
        '[' + x.productIds.join(',') + ']' + (x.extras.length ? '~' + x.extras.join(',') : '');
    }).sort().join(' / ') + (sol.deferred.length ? ' defer:' + sol.deferred.map(function (d) { return d.antigen; }).join(',') : '');
  }

  /* ── Priority for splitting visits ─────────────────────────── */
  function prioritize(items) {
    return items.slice().sort(function (x, y) {
      var ax = AGE_LIMITED_FIRST.indexOf(x.s.antigen), ay = AGE_LIMITED_FIRST.indexOf(y.s.antigen);
      ax = ax === -1 ? 99 : ax; ay = ay === -1 ? 99 : ay;
      if (ax !== ay) return ax - ay;
      var rx = x.s.doses.length - x.s.idx, ry = y.s.doses.length - y.s.idx;
      if (rx !== ry) return ry - rx;
      return FIXED_ORDER.indexOf(x.s.antigen) - FIXED_ORDER.indexOf(y.s.antigen);
    });
  }

  /* ── Full plan simulation for one scenario ─────────────────── */
  function simulate(base, scenario, ctx0, cap, firstChoiceKey) {
    var series = applyScenario(base, scenario, ctx0.dobISO);
    var ctx = Object.assign({}, ctx0, { scenario: scenario, seriesByAntigen: {} });
    series.forEach(function (s) { ctx.seriesByAntigen[s.antigen] = s; });
    var liveDates = base.liveHistory.slice();
    var visits = [];
    var warnings = [];
    var todayOptions = null;
    var date = ctx.todayISO;
    var guard = 0;

    function remaining() { return series.filter(function (s) { return s.idx < s.doses.length; }); }

    function dropRotavirusIfPastCutoff(s, when) {
      if (s.antigen !== 'rv' || s.idx >= s.doses.length) return false;
      var dose = s.doses[s.idx];
      var tooLate = (s.rvCutoffISO && when > s.rvCutoffISO) ||
        (dose.doseNum === 1 && s.rvFirstCutoffISO && when > s.rvFirstCutoffISO);
      if (!tooLate) return false;
      warnings.push('Rotavirus dose ' + dose.doseNum + ' and any later rotavirus dose cannot be given: ' +
        (dose.doseNum === 1 ? 'dose 1 must be given by 14 weeks 6 days' : 'no rotavirus dose after 8 months 0 days (' + s.rvCutoffISO + ')') +
        '. The series cannot be completed.');
      s.idx = s.doses.length;
      return true;
    }

    while (remaining().length && guard++ < MAX_VISITS * 3) {
      if (visits.length >= MAX_VISITS) { warnings.push('Plan truncated after ' + MAX_VISITS + ' visits.'); break; }

      var items = [];
      var nextDates = [];
      remaining().forEach(function (s) {
        var e = earliestFor(s, ctx, liveDates, date);
        if (dropRotavirusIfPastCutoff(s, e)) return;
        if (e <= date) items.push({ s: s, dose: s.doses[s.idx] });
        else nextDates.push(e);
      });

      if (!items.length) {
        if (!nextDates.length) break;
        date = nextDates.reduce(function (m, d) { return d < m ? d : m; });
        continue;
      }

      items = prioritize(items);
      var sols = searchVisit(items, date, ctx, liveDates, cap);
      if (!sols.length) { warnings.push('No valid product combination on ' + date + '.'); break; }

      var choice = sols[0];
      if (visits.length === 0 && date === ctx.todayISO) {
        todayOptions = sols;
        if (firstChoiceKey) {
          var picked = sols.filter(function (x) { return x.key === firstChoiceKey; })[0];
          if (picked) choice = picked;
        }
      }

      var visit = { dateISO: date, slots: choice.slots, deferred: choice.deferred, shots: choice.shots };
      visits.push(visit);

      var anyLive = false;
      choice.slots.forEach(function (slot) {
        if (slot.live) anyLive = true;
        slot.credits.forEach(function (c) {
          var s = ctx.seriesByAntigen[c.antigen];
          if (!s) return;
          var dose = s.doses[s.idx];
          if (dose && dose.doseNum === 1) s.firstDateISO = date;
          s.lastDateISO = date;
          s.idx++;
          s.planned++;
        });
        slot.extras.forEach(function (a) {
          /* ACIP: a dose that does not count still anchors the next
             interval, so the next counted dose is spaced from it. */
          var s = ctx.seriesByAntigen[a];
          if (s) { s.lastDateISO = date; s.planned++; }
        });
      });
      if (anyLive) liveDates.push(date);

      /* Next date: the earliest any remaining dose can be given. A dose
         deferred by the cap is already eligible, so that is tomorrow. */
      var after = null;
      remaining().forEach(function (s) {
        var e = earliestFor(s, ctx, liveDates, addDays(date, 1));
        if (!after || e < after) after = e;
      });
      if (!after) break;
      date = after;
    }

    remaining().forEach(function (s) {
      if (s.idx < s.doses.length) {
        warnings.push(s.label + ': ' + (s.doses.length - s.idx) + ' dose(s) could not be placed.');
      }
    });

    var totalShots = visits.reduce(function (n, v) { return n + v.shots; }, 0);
    var unstocked = [];
    visits.forEach(function (v) {
      v.slots.forEach(function (slot) {
        if (slot.unstocked) slot.credits.forEach(function (c) {
          unstocked.push({ antigen: c.antigen, doseNum: c.doseNum, dateISO: v.dateISO, blockedLive: slot.blockedLive || null });
        });
      });
    });

    return {
      scenario: { rvMode: scenario.rvMode, hibMode: scenario.hibMode },
      todayISO: ctx.todayISO,
      visits: visits,
      totalVisits: visits.length,
      totalShots: totalShots,
      totalDoses: visits.reduce(function (n, v) {
        return n + v.slots.reduce(function (m, sl) { return m + sl.credits.length; }, 0);
      }, 0),
      doneByISO: visits.length ? visits[visits.length - 1].dateISO : null,
      shotsToday: (visits[0] && visits[0].dateISO === ctx.todayISO) ? visits[0].shots : 0,
      firstVisitISO: visits.length ? visits[0].dateISO : null,
      unstocked: unstocked,
      warnings: warnings,
      todayOptions: todayOptions
    };
  }

  function todayCredits(plan) {
    var v = plan.visits[0];
    if (!v || v.dateISO !== plan.todayISO) return [];
    var out = [];
    v.slots.forEach(function (s) { s.credits.forEach(function (c) { out.push(c.antigen); }); });
    return out;
  }

  function comparePlans(a, b) {
    /* Under a cap, options differ in how much they give today: the most
       doses first, then the age-limited ones (rotavirus, Hib, PCV). With no
       cap every option gives every due dose, so these keys tie. Age-limited
       first is the spec's splitting rule; then the most doses. */
    var ca = todayCredits(a), cb = todayCredits(b);
    var la = ca.filter(function (x) { return AGE_LIMITED_FIRST.indexOf(x) !== -1; }).length;
    var lb = cb.filter(function (x) { return AGE_LIMITED_FIRST.indexOf(x) !== -1; }).length;
    if (la !== lb) return lb - la;
    if (ca.length !== cb.length) return cb.length - ca.length;
    if (a.shotsToday !== b.shotsToday) return a.shotsToday - b.shotsToday;
    var ua = a.visits[0] ? a.visits[0].slots.filter(function (s) { return s.unstocked; }).length : 0;
    var ub = b.visits[0] ? b.visits[0].slots.filter(function (s) { return s.unstocked; }).length : 0;
    if (ua !== ub) return ua - ub;
    if (a.unstocked.length !== b.unstocked.length) return a.unstocked.length - b.unstocked.length;
    if (a.totalShots !== b.totalShots) return a.totalShots - b.totalShots;
    if (a.totalDoses !== b.totalDoses) return a.totalDoses - b.totalDoses;
    if (a.totalVisits !== b.totalVisits) return a.totalVisits - b.totalVisits;
    if (a.doneByISO !== b.doneByISO) return (a.doneByISO || '') < (b.doneByISO || '') ? -1 : 1;
    return 0;
  }

  /* ── Public entry point ────────────────────────────────────── */
  /* input:
       engineResult   computeCatchupPlan() output
       dobISO, todayISO
       catalog        data/vaccine-products.json
       stock          array of ticked product ids (or {id: true})
       pastDoses      optional [{ antigen?, productId?, dateISO }]
       maxShotsPerVisit  optional cap (null = all due today)
       options: {
         allowExtraAntigens  false by default
         parentPrefersMMRV   false by default
         priorBrands         { rv: 'rotarix'|'rotateq'|'unknown',
                               hib: 'pedvaxhib'|'other'|'unknown',
                               menb: 'bexsero'|'trumenba' }
         extraDue            ['menb','flu','covid'] due today, clinician-declared
         conditions          high-risk condition ids (flag only)
       } */
  function planShots(input) {
    if (!input || !input.engineResult || !input.catalog) {
      throw new Error('planShots needs engineResult and catalog.');
    }
    parseISO(input.dobISO);
    parseISO(input.todayISO);
    var catalog = input.catalog;
    var options = input.options || {};
    var stockSet = {};
    if (Array.isArray(input.stock)) input.stock.forEach(function (id) { stockSet[id] = true; });
    else if (input.stock && typeof input.stock === 'object') {
      Object.keys(input.stock).forEach(function (id) { if (input.stock[id]) stockSet[id] = true; });
    }
    var cap = null;
    if (input.maxShotsPerVisit !== null && input.maxShotsPerVisit !== undefined) {
      cap = Math.floor(Number(input.maxShotsPerVisit));
      if (!Number.isFinite(cap) || cap < 1) throw new Error('maxShotsPerVisit must be a number of 1 or more.');
    }

    var base = buildBaseSeries(input, catalog);
    /* Live doses recorded only as products the engine does not track
       (FluMist) still count for the 28-day live-vaccine rule. */
    (input.pastDoses || []).forEach(function (d) {
      var p = d.productId && productById(catalog, d.productId);
      if (p && isLiveProduct(p) && d.dateISO && p.antigens.some(function (a) { return LIVE_ANTIGENS.indexOf(a) === -1; })) {
        base.liveHistory.push(d.dateISO);
      }
    });
    var menbPrior = options.priorBrands && options.priorBrands.menb;
    var ctx = {
      dobISO: input.dobISO,
      todayISO: input.todayISO,
      catalog: catalog,
      stockSet: stockSet,
      allowExtra: !!options.allowExtraAntigens,
      parentPrefersMMRV: !!options.parentPrefersMMRV,
      conditions: Array.isArray(options.conditions) ? options.conditions : [],
      hasRsvItem: base.series.some(function (s) { return s.antigen === 'rsv'; }),
      menbFamily: (menbPrior === 'bexsero' || menbPrior === 'trumenba') ? menbPrior : null
    };
    /* Combination MenB products carry the family of their MenB part. */
    (input.pastDoses || []).forEach(function (d) {
      var p = d.productId && productById(catalog, d.productId);
      var fam = p && ruleArg(p, 'menbFamily');
      if (fam && !ctx.menbFamily) ctx.menbFamily = fam;
    });

    var scenarios = scenariosFor(base, input, catalog, stockSet);
    var candidates = [];
    scenarios.forEach(function (sc) {
      var first = simulate(base, sc, ctx, cap, null);
      candidates.push(first);
      /* Re-plan from each of the other distinct today-options so every
         offered option carries its own full plan. */
      (first.todayOptions || []).slice(1, 5).forEach(function (opt) {
        candidates.push(simulate(base, sc, ctx, cap, opt.key));
      });
    });
    candidates.sort(comparePlans);

    /* Top 3 distinct choices for today. */
    var seen = {};
    var top = [];
    candidates.forEach(function (c) {
      var k = c.visits[0] ? (c.visits[0].dateISO + '#' + displayKey(c.visits[0])) : 'none';
      if (seen[k]) return;
      seen[k] = true;
      top.push(c);
    });
    var best = top[0] || null;

    var dueTodayInjectable = 0;
    if (best && best.visits[0] && best.visits[0].dateISO === ctx.todayISO) {
      /* "vs. N separately": one shot per dose given by injection today. */
      best.visits[0].slots.forEach(function (slot) {
        if (slot.countsAsShot) dueTodayInjectable += slot.credits.length;
      });
    }

    var warnings = [];
    if (best) best.warnings.forEach(function (w) { if (warnings.indexOf(w) === -1) warnings.push(w); });
    /* The engine sets the DTaP/IPV dose count from the history. If the plan
       itself puts DTaP dose 4 (or IPV dose 3) at 4 years or older and 6+
       months after the previous dose, ACIP says the next dose is not needed.
       The planner never drops a due dose on its own, so it flags this. */
    if (best) {
      var when = {};
      best.visits.forEach(function (v) {
        v.slots.forEach(function (sl) {
          sl.credits.forEach(function (c) { when[c.antigen + c.doseNum] = v.dateISO; });
        });
      });
      var fourth = addMonths(input.dobISO, 48);
      if (when.dtap4 && when.dtap5 && when.dtap4 >= fourth) {
        warnings.push('DTaP dose 4 in this plan falls at 4 years or older. If it is also at least 6 months after dose 3, ' +
          'ACIP says dose 5 is not needed. The plan keeps dose 5 because the catch-up list includes it: confirm before giving it.');
      }
      if (when.ipv3 && when.ipv4 && when.ipv3 >= fourth) {
        warnings.push('IPV dose 3 in this plan falls at 4 years or older. If it is also at least 6 months after dose 2, ' +
          'dose 4 is not needed. The plan keeps dose 4 because the catch-up list includes it: confirm before giving it.');
      }
    }
    var tdapDue = base.series.filter(function (s) { return s.antigen === 'tdap'; })[0];
    if (tdapDue && input.todayISO < addMonths(input.dobISO, 120)) {
      warnings.push('Tdap is licensed from 10 years. At 7-9 years ACIP recommends Tdap off-label for catch-up; ' +
        'this tool does not plan off-label use, so a Tdap dose before 10 years shows with no brand.');
    }
    if (ctx.conditions.length && (options.extraDue || []).indexOf('flu') !== -1) {
      warnings.push('A high-risk condition is selected, so live nasal influenza (FluMist) is not planned. Use injectable influenza vaccine.');
    }
    var rvPlanned = !!best && best.visits.some(function (v) {
      return v.slots.some(function (sl) { return sl.credits.some(function (c) { return c.antigen === 'rv'; }); });
    });
    /* Once the series is dropped for age there is no 3rd dose to explain. */
    if (rvPlanned && scenarios.some(function (s) { return s.facts.rvHistoryMixed; }) &&
        base.series.some(function (s) { return s.antigen === 'rv' && s.dosesGiven > 0; })) {
      warnings.push('A prior rotavirus dose was RotaTeq or an unknown brand, so the rotavirus series is 3 doses.');
    }

    return {
      cap: cap,
      options: top.slice(0, 3),
      best: best,
      todayISO: ctx.todayISO,
      dueTodaySeparately: dueTodayInjectable,
      warnings: warnings,
      notPlanned: (input.engineResult.notYet || []).map(function (n) {
        return { antigen: n.vaccine.id, label: antigenLabel(catalog, n.vaccine.id), earliestDateISO: n.earliestDateISO };
      })
    };
  }

  function displayKey(visit) {
    return visit.slots.map(function (x) {
      return x.credits.map(function (c) { return c.antigen + c.doseNum; }).sort().join('+') +
        '[' + x.productIds.join(',') + ']';
    }).sort().join(' / ');
  }

  /* Compare table: all due today (recommended) vs max 3 vs max 2. */
  function compareCaps(input, caps) {
    caps = caps || [null, 3, 2];
    return caps.map(function (cap) {
      var r = planShots(Object.assign({}, input, { maxShotsPerVisit: cap }));
      var b = r.best;
      return {
        cap: cap,
        label: cap === null ? 'All due today (recommended)' : 'Max ' + cap + ' shots per visit',
        shotsToday: b ? b.shotsToday : 0,
        visits: b ? b.totalVisits : 0,
        totalShots: b ? b.totalShots : 0,
        doneByISO: b ? b.doneByISO : null
      };
    });
  }

  /* "No brand in stock", or the blocked-live reason when a ticked live
     brand exists but the 28-day spacing rules it out on this date. */
  function slotName(slot) {
    if (!slot.unstocked) return slot.brands.join(' or ');
    if (slot.blockedLive) return blockedLiveText(slot.blockedLive);
    return 'No brand in stock';
  }
  function blockedLiveText(b) {
    return b.brands.join(' or ') + ' in stock but blocked by live-vaccine 28-day spacing; earliest ' + b.untilISO +
      (b.productIds.indexOf('flu-laiv') !== -1 ? ', or use injectable flu' : '');
  }

  /* Plain-language label for one slot, e.g. "Vaxelis - DTaP 1 + IPV 1 + Hib 1 + HepB 1". */
  function describeSlot(slot, catalog) {
    var parts = slot.credits.map(function (c) {
      return antigenLabel(catalog, c.antigen) + (c.doseNum ? ' dose ' + c.doseNum : '');
    });
    var name = slotName(slot);
    return name + ' - ' + parts.join(' + ') +
      (slot.extras.length ? ' (+ extra ' + slot.extras.map(function (a) { return antigenLabel(catalog, a); }).join(', ') + ')' : '');
  }

  return {
    planShots: planShots,
    compareCaps: compareCaps,
    describeSlot: describeSlot,
    slotName: slotName,
    engineInputFromPastDoses: engineInputFromPastDoses,
    productAgeOK: productAgeOK,
    ageBoundary: ageBoundary,
    addDays: addDays,
    addMonths: addMonths,
    daysBetween: daysBetween,
    LIVE_SPACING_DAYS: LIVE_SPACING_DAYS,
    EXTRA_DUE_ANTIGENS: EXTRA_DUE_ANTIGENS
  };
});
