/* Clinic shot planner (catch-up/shot-planner.js) and the product catalog
   (data/vaccine-products.json). Covers every case in the clinician spec's
   "Test cases" list plus the clinical-review additions, and pins the
   catch-up engine's own outputs so the planner work cannot change them. */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_CASES, snapshotEngineResult } from './fixtures/catch-up-engine-cases.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const engine = require(resolve(ROOT, 'catch-up/catch-up-engine.js'));
const planner = require(resolve(ROOT, 'catch-up/shot-planner.js'));
const catalog = JSON.parse(readFileSync(resolve(ROOT, 'data/vaccine-products.json'), 'utf8'));
const golden = JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/catch-up-engine-golden.json'), 'utf8'));

const ALL = catalog.products.map((p) => p.id);
const without = (...ids) => ALL.filter((id) => !ids.includes(id));

function plan({ dob, today, engineInput = {}, stock = ALL, options = {}, cap = null, pastDoses }) {
  const engineResult = engine.computeCatchupPlan({ dobISO: dob, todayISO: today, ...engineInput });
  return planner.planShots({
    engineResult, dobISO: dob, todayISO: today, catalog, stock, options,
    maxShotsPerVisit: cap, pastDoses,
  });
}

/* Every (antigen, doseNum, date, productIds, unstocked) the plan gives. */
function doses(p) {
  const out = [];
  for (const v of p.visits) {
    for (const s of v.slots) {
      for (const c of s.credits) {
        out.push({ antigen: c.antigen, doseNum: c.doseNum, date: v.dateISO, productIds: s.productIds, unstocked: s.unstocked, slot: s });
      }
    }
  }
  return out;
}
const slotsUsing = (p, id) => p.visits.flatMap((v) => v.slots.map((s) => ({ v, s }))).filter(({ s }) => s.productIds.includes(id));
const todaySlots = (p) => (p.visits[0] ? p.visits[0].slots : []);

/* ── Engine regression ─────────────────────────────────────────── */
describe('catch-up engine outputs are unchanged', () => {
  it('golden file covers every fixture case', () => {
    expect(Object.keys(golden).sort()).toEqual(ENGINE_CASES.map((c) => c.name).sort());
  });
  for (const c of ENGINE_CASES) {
    it(`matches golden: ${c.name}`, () => {
      expect(snapshotEngineResult(engine.computeCatchupPlan(c.input))).toEqual(golden[c.name]);
    });
  }
  it('planning does not mutate the engine result', () => {
    const input = { dobISO: '2026-04-27', todayISO: '2026-11-27' };
    const r = engine.computeCatchupPlan(input);
    const before = JSON.stringify(snapshotEngineResult(r));
    planner.planShots({ engineResult: r, dobISO: input.dobISO, todayISO: input.todayISO, catalog, stock: ALL });
    planner.compareCaps({ engineResult: r, dobISO: input.dobISO, todayISO: input.todayISO, catalog, stock: ALL });
    expect(JSON.stringify(snapshotEngineResult(r))).toBe(before);
  });
});

/* ── Catalog ───────────────────────────────────────────────────── */
describe('product catalog', () => {
  const engineKeys = engine.SERIES.map((s) => s.id);
  const allowed = new Set([...engineKeys, 'menb', 'flu', 'covid', 'rsv']);

  it('has unique ids and valid fields', () => {
    const ids = new Set();
    for (const p of catalog.products) {
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(p.antigens.length).toBeGreaterThan(0);
      for (const a of p.antigens) expect(allowed.has(a), `${p.id}:${a}`).toBe(true);
      expect(['IM', 'SC', 'oral', 'nasal']).toContain(p.route);
      expect(p.countsAsShot).toBe(p.route !== 'oral' && p.route !== 'nasal');
      expect(p.ageGroups.length).toBeGreaterThan(0);
      for (const g of p.ageGroups) expect(['0-4y', '4-6y', '7-18y', 'all']).toContain(g);
      for (const a of p.antigens) expect(p.licensedDoses[a], `${p.id} licensedDoses.${a}`).toBeDefined();
      expect(p.minAge).toBeTruthy();
    }
  });

  it('lists every brand from the spec stock page', () => {
    const spec = ['Vaxelis', 'Pediarix', 'Pentacel', 'Daptacel', 'Infanrix', 'IPOL', 'ActHIB', 'Hiberix', 'PedvaxHIB',
      'Engerix-B', 'Recombivax HB', 'Prevnar 20', 'Vaxneuvance', 'RotaTeq', 'Rotarix', 'Beyfortus', 'Enflonsia',
      'M-M-R II', 'Priorix', 'Varivax', 'ProQuad', 'Havrix', 'Vaqta', 'Kinrix', 'Quadracel', 'Adacel', 'Boostrix',
      'Tenivac', 'TdVax', 'Gardasil 9', 'Menveo', 'MenQuadfi', 'Bexsero', 'Trumenba', 'Penbraya', 'Penmenvy'];
    const brands = new Set(catalog.products.map((p) => p.brand));
    for (const b of spec) expect(brands.has(b), b).toBe(true);
  });

  it('leaves out the adult-only products', () => {
    const brands = catalog.products.map((p) => p.brand);
    for (const b of ['Twinrix', 'Heplisav-B', 'PreHevbrio', 'Capvaxive']) expect(brands).not.toContain(b);
  });

  it('encodes the combination table licensed ages and doses', () => {
    const p = (id) => catalog.products.find((x) => x.id === id);
    expect(p('vaxelis').maxAge).toEqual({ value: 5, unit: 'years' });
    expect(p('vaxelis').licensedDoses.dtap).toEqual([1, 2, 3]);
    expect(p('pediarix').maxAge).toEqual({ value: 7, unit: 'years' });
    expect(p('pentacel').licensedDoses.dtap).toEqual([1, 2, 3, 4]);
    expect(p('kinrix').licensedDoses).toEqual({ dtap: [5], ipv: [4] });
    expect(p('quadracel').licensedDoses).toEqual({ dtap: [5], ipv: [4, 5] });
    expect(p('proquad').maxAge).toEqual({ value: 13, unit: 'years' });
    expect(p('penbraya').minAge).toEqual({ value: 10, unit: 'years' });
    expect(p('penmenvy').maxAge).toEqual({ value: 26, unit: 'years' });
    expect(p('pedvaxhib').maxAge).toEqual({ value: 72, unit: 'months' });
    expect(p('flu-laiv').countsAsShot).toBe(false);
  });
});

/* ── Spec test cases ───────────────────────────────────────────── */
describe('spec: 7-month-old, nothing given', () => {
  const dob = '2026-04-27';
  const today = '2026-11-27';

  it('is 2 shots today with Vaxelis ticked (Vaxelis + PCV)', () => {
    const r = plan({ dob, today });
    expect(r.best.shotsToday).toBe(2);
    expect(r.dueTodaySeparately).toBe(5);
    const ids = todaySlots(r.best).flatMap((s) => s.productIds);
    expect(ids).toContain('vaxelis');
    expect(ids).toContain('prevnar-20');
    expect(r.options.length).toBe(3);
    expect(r.options[0].shotsToday).toBe(2);
  });

  it('is 3 shots today without Vaxelis', () => {
    const r = plan({ dob, today, stock: without('vaxelis') });
    expect(r.best.shotsToday).toBe(3);
    expect(r.options.every((o) => o.shotsToday >= 3)).toBe(true);
  });

  it('respects engine minimum ages and intervals at every later visit', () => {
    const r = plan({ dob, today });
    const byAntigen = {};
    for (const d of doses(r.best)) (byAntigen[d.antigen] = byAntigen[d.antigen] || []).push(d);
    const er = engine.computeCatchupPlan({ dobISO: dob, todayISO: today });
    for (const entry of er.plan.filter((p) => p.status === 'due')) {
      const planned = byAntigen[entry.vaccine.id] || [];
      expect(planned.length, entry.vaccine.id).toBe(entry.dosesNeeded);
      planned.forEach((d, i) => {
        const nd = entry.nextDoses[i];
        expect(d.doseNum).toBe(nd.doseNum);
        expect(planner.daysBetween(dob, d.date)).toBeGreaterThanOrEqual(nd.minAge);
        if (i > 0 && nd.minInterval) {
          expect(planner.daysBetween(planned[i - 1].date, d.date)).toBeGreaterThanOrEqual(nd.minInterval);
        }
        expect(d.date >= nd.earliestDateISO).toBe(true);
      });
    }
    /* HepB dose 3 >=16 weeks after dose 1 (engine rule). */
    const hepb = byAntigen.hepb;
    expect(planner.daysBetween(hepb[0].date, hepb[2].date)).toBeGreaterThanOrEqual(112);
  });
});

describe('spec: 4-6 yr, Kinrix/Quadracel only for the final DTaP/IPV doses', () => {
  it('uses Kinrix or Quadracel for DTaP 5 + IPV 4 in a 5-year-old', () => {
    const r = plan({ dob: '2021-06-01', today: '2026-11-27', engineInput: { doseDatesByVaccine: {
      dtap: ['2021-08-01', '2021-10-01', '2021-12-01', '2022-09-01'],
      ipv: ['2021-08-01', '2021-10-01', '2021-12-01'],
    } } });
    const slot = todaySlots(r.best).find((s) => s.productIds.includes('kinrix'));
    expect(slot).toBeTruthy();
    expect(slot.productIds).toContain('quadracel');
    expect(slot.credits).toEqual(expect.arrayContaining([{ antigen: 'dtap', doseNum: 5 }, { antigen: 'ipv', doseNum: 4 }]));
  });

  it('never uses them for earlier doses, and only for DTaP 5 / IPV 4 (Quadracel IPV 4 or 5)', () => {
    const cases = [
      { dob: '2022-06-15', today: '2026-11-27', dates: { dtap: ['2022-08-15', '2022-10-15', '2022-12-15'], ipv: ['2022-08-15', '2022-10-15'] } },
      { dob: '2021-12-01', today: '2026-11-27', dates: {} },
      { dob: '2023-01-01', today: '2026-11-27', dates: {} },
    ];
    for (const c of cases) {
      const r = plan({ dob: c.dob, today: c.today, engineInput: { doseDatesByVaccine: c.dates } });
      for (const o of r.options) {
        for (const id of ['kinrix', 'quadracel']) {
          for (const { v, s } of slotsUsing(o, id)) {
            expect(v.dateISO >= planner.addMonths(c.dob, 48)).toBe(true);
            expect(v.dateISO < planner.addMonths(c.dob, 84)).toBe(true);
            const dt = s.credits.find((x) => x.antigen === 'dtap');
            const ip = s.credits.find((x) => x.antigen === 'ipv');
            expect(dt.doseNum).toBe(5);
            expect(id === 'kinrix' ? [4] : [4, 5]).toContain(ip.doseNum);
          }
        }
      }
    }
  });

  it('is not used under 4 years', () => {
    const r = plan({ dob: '2023-01-01', today: '2026-11-27' });
    const todayIds = todaySlots(r.best).flatMap((s) => s.productIds);
    expect(todayIds).not.toContain('kinrix');
    expect(todayIds).not.toContain('quadracel');
  });
});

describe('spec: 12-47 mo MMR + varicella dose 1', () => {
  const dob = '2025-08-20';
  const today = '2026-11-27';
  it('gives separate MMR and varicella by default', () => {
    const r = plan({ dob, today });
    const ids = todaySlots(r.best).flatMap((s) => s.productIds);
    expect(ids).not.toContain('proquad');
    expect(todaySlots(r.best).some((s) => s.credits.some((c) => c.antigen === 'mmr' && c.doseNum === 1))).toBe(true);
    expect(todaySlots(r.best).some((s) => s.credits.some((c) => c.antigen === 'var' && c.doseNum === 1))).toBe(true);
    for (const o of r.options) expect(slotsUsing(o, 'proquad').filter(({ s }) => s.credits.some((c) => c.doseNum === 1))).toHaveLength(0);
  });
  it('uses MMRV only when the parent prefers it', () => {
    const r = plan({ dob, today, options: { parentPrefersMMRV: true } });
    const slot = todaySlots(r.best).find((s) => s.productIds.includes('proquad'));
    expect(slot).toBeTruthy();
    expect(slot.credits.map((c) => c.antigen).sort()).toEqual(['mmr', 'var']);
  });
  it('allows MMRV for dose 1 at 48 months or older without the preference', () => {
    const r = plan({ dob: '2022-06-01', today: '2026-11-27', engineInput: { doseDatesByVaccine: {
      dtap: ['2022-08-01', '2022-10-01', '2022-12-01', '2023-09-01'], ipv: ['2022-08-01', '2022-10-01', '2022-12-01'],
    } } });
    expect(todaySlots(r.best).flatMap((s) => s.productIds)).toContain('proquad');
  });
});

describe('spec: split plan keeps live vaccines same day or 28+ days apart', () => {
  const dob = '2025-08-20';
  const today = '2026-11-27';
  for (const cap of [null, 3, 2, 1]) {
    it(`cap ${cap}`, () => {
      const r = plan({ dob, today, cap });
      for (const o of r.options) {
        const liveDates = [...new Set(o.visits.filter((v) => v.slots.some((s) => s.live)).map((v) => v.dateISO))].sort();
        for (let i = 1; i < liveDates.length; i++) {
          expect(planner.daysBetween(liveDates[i - 1], liveDates[i])).toBeGreaterThanOrEqual(28);
        }
        if (cap) for (const v of o.visits) expect(v.shots).toBeLessThanOrEqual(cap);
        const ds = doses(o);
        const mmr1 = ds.find((d) => d.antigen === 'mmr' && d.doseNum === 1);
        const var1 = ds.find((d) => d.antigen === 'var' && d.doseNum === 1);
        const gap = Math.abs(planner.daysBetween(mmr1.date, var1.date));
        expect(gap === 0 || gap >= 28).toBe(true);
      }
    });
  }
  it('spaces a planned live dose 28 days from a recent MMR in the history', () => {
    const r = plan({ dob: '2025-05-01', today: '2026-11-27', engineInput: { doseDatesByVaccine: { mmr: ['2026-11-15'] } } });
    const var1 = doses(r.best).find((d) => d.antigen === 'var' && d.doseNum === 1);
    expect(planner.daysBetween('2026-11-15', var1.date)).toBeGreaterThanOrEqual(28);
  });
  it('treats FluMist (LAIV) as live: a later MMR is 28+ days after it', () => {
    const r = plan({ dob: '2022-01-01', today: '2026-11-27', cap: 1, options: { extraDue: ['flu'] },
      engineInput: { doseDatesByVaccine: { mmr: ['2023-01-05'], var: ['2023-01-05', '2026-01-10'] } } });
    const laivDay = r.best.visits.find((v) => v.slots.some((s) => s.productIds.includes('flu-laiv')));
    const mmr2 = doses(r.best).find((d) => d.antigen === 'mmr' && d.doseNum === 2);
    expect(laivDay).toBeTruthy();
    const gap = Math.abs(planner.daysBetween(laivDay.dateISO, mmr2.date));
    expect(gap === 0 || gap >= 28).toBe(true);
  });
});

describe('spec: rotavirus never after 8 months 0 days', () => {
  it('drops a dose whose earliest date is past the calendar 8-month birthday', () => {
    /* DOB 2026-06-30: 8 months = 2027-02-28 (243 days). The engine's 244-day
       limit would allow 2027-03-01; the planner takes the earlier date. */
    const r = plan({ dob: '2026-06-30', today: '2027-02-01', engineInput: { doseDatesByVaccine: { rv: ['2026-10-10', '2027-02-01'] } } });
    const rv = doses(r.best).filter((d) => d.antigen === 'rv');
    expect(rv).toHaveLength(0);
    expect(r.warnings.join(' ')).toMatch(/8 months 0 days/);
  });
  it('never plans any rotavirus dose after 8 months or a first dose after 14 weeks 6 days', () => {
    for (const dob of ['2026-08-01', '2026-08-20', '2026-09-27', '2026-09-01']) {
      for (const cap of [null, 2, 1]) {
        const r = plan({ dob, today: '2026-11-27', cap });
        for (const o of r.options) {
          const rv = doses(o).filter((d) => d.antigen === 'rv');
          for (const d of rv) {
            expect(d.date <= planner.addMonths(dob, 8)).toBe(true);
            expect(planner.daysBetween(dob, d.date)).toBeLessThanOrEqual(244);
            if (d.doseNum === 1) expect(planner.daysBetween(dob, d.date)).toBeLessThanOrEqual(104);
          }
        }
      }
    }
  });
  it('does not start rotavirus at 15 weeks or older', () => {
    const r = plan({ dob: '2026-08-01', today: '2026-11-27' }); /* 118 days */
    expect(doses(r.best).filter((d) => d.antigen === 'rv')).toHaveLength(0);
  });
  it('rotavirus is oral: 0 shots', () => {
    const r = plan({ dob: '2026-09-27', today: '2026-11-27' });
    const rvSlot = todaySlots(r.best).find((s) => s.credits.some((c) => c.antigen === 'rv'));
    expect(rvSlot.countsAsShot).toBe(false);
  });
  it('Rotarix-only is 2 doses; RotaTeq or unknown prior brand is 3', () => {
    const dob = '2026-09-27';
    const today = '2026-11-27';
    const r2 = plan({ dob, today });
    const rv2 = doses(r2.best).filter((d) => d.antigen === 'rv');
    expect(rv2).toHaveLength(2);
    expect(rv2.every((d) => d.productIds.length === 1 && d.productIds[0] === 'rotarix')).toBe(true);

    const r3 = plan({ dob, today, stock: without('rotarix') });
    expect(doses(r3.best).filter((d) => d.antigen === 'rv')).toHaveLength(3);

    const hist = { doseDatesByVaccine: { rv: ['2026-11-20'] } };
    const unknown = plan({ dob, today: '2026-12-20', engineInput: hist });
    expect(doses(unknown.best).filter((d) => d.antigen === 'rv')).toHaveLength(2); /* doses 2 and 3 */
    const known = plan({ dob, today: '2026-12-20', engineInput: hist, options: { priorBrands: { rv: 'rotarix' } } });
    expect(doses(known.best).filter((d) => d.antigen === 'rv')).toHaveLength(1); /* dose 2 only */
  });
});

describe('spec: MenB stays with the first brand', () => {
  const dob = '2010-01-01';
  const today = '2026-11-27';
  const engineInput = { doseDatesByVaccine: { menacwy: ['2021-09-01'], tdap: ['2021-09-01'], hpv: ['2021-09-01', '2022-03-01'] } };
  const menbProducts = (r) => r.options.flatMap((o) => todaySlots(o)).filter((s) => s.credits.some((c) => c.antigen === 'menb')).flatMap((s) => s.productIds);

  it('prior Bexsero: Penmenvy allowed, Trumenba/Penbraya blocked', () => {
    const r = plan({ dob, today, engineInput, options: { extraDue: ['menb'], priorBrands: { menb: 'bexsero' } } });
    const ids = menbProducts(r);
    expect(ids).toContain('penmenvy');
    expect(ids).not.toContain('trumenba');
    expect(ids).not.toContain('penbraya');
    const men = todaySlots(r.best).filter((s) => s.credits.some((c) => c.antigen === 'menb' || c.antigen === 'menacwy'));
    expect(men).toHaveLength(1);
    expect(men[0].productIds).toEqual(['penmenvy']);
  });
  it('prior Trumenba: Penbraya allowed, Bexsero/Penmenvy blocked', () => {
    const r = plan({ dob, today, engineInput, options: { extraDue: ['menb'], priorBrands: { menb: 'trumenba' } } });
    const ids = menbProducts(r);
    expect(ids).toContain('penbraya');
    expect(ids).not.toContain('bexsero');
    expect(ids).not.toContain('penmenvy');
  });
  it('MenABCWY only when MenACWY and MenB are both due', () => {
    const r = plan({ dob, today, engineInput: { doseDatesByVaccine: { ...engineInput.doseDatesByVaccine, menacwy: ['2021-09-01', '2026-02-01'] } },
      options: { extraDue: ['menb'] } });
    const ids = r.options.flatMap((o) => todaySlots(o)).flatMap((s) => s.productIds);
    expect(ids).not.toContain('penbraya');
    expect(ids).not.toContain('penmenvy');
  });
});

describe('spec: PedvaxHIB-only primary is 2 Hib doses', () => {
  it('plans 2 primary doses then a booster at 12 months when PedvaxHIB is the only Hib product', () => {
    const dob = '2026-09-27';
    const r = plan({ dob, today: '2026-11-27', stock: without('vaxelis', 'pentacel', 'acthib', 'hiberix') });
    const hib = doses(r.best).filter((d) => d.antigen === 'hib');
    expect(hib.map((d) => d.doseNum)).toEqual([1, 2, 3]);
    expect(hib[0].productIds).toEqual(['pedvaxhib']);
    expect(hib[1].productIds).toEqual(['pedvaxhib']);
    expect(hib[2].date >= planner.addDays(dob, 365)).toBe(true);
    expect(planner.daysBetween(hib[1].date, hib[2].date)).toBeGreaterThanOrEqual(56);
  });
  it('after 2 prior PedvaxHIB doses, no further primary dose: next Hib is the booster at 12 months', () => {
    const dob = '2026-05-27';
    const r = plan({ dob, today: '2026-11-27', options: { priorBrands: { hib: 'pedvaxhib' } },
      engineInput: { doseDatesByVaccine: { hib: ['2026-07-27', '2026-09-27'] } } });
    const hib = doses(r.best).filter((d) => d.antigen === 'hib');
    expect(hib).toHaveLength(1);
    expect(hib[0].date >= planner.addDays(dob, 365)).toBe(true);
    expect(hib[0].productIds).not.toContain('vaxelis');
  });
  it('unknown prior Hib brand keeps the 3-dose primary', () => {
    const r = plan({ dob: '2026-05-27', today: '2026-11-27', engineInput: { doseDatesByVaccine: { hib: ['2026-07-27', '2026-09-27'] } } });
    const hib = doses(r.best).filter((d) => d.antigen === 'hib');
    expect(hib.map((d) => d.doseNum)).toEqual([3, 4]);
  });
});

describe('spec: brand not ticked, antigen still in the plan', () => {
  it('lists PCV with no brand when no PCV product is in stock', () => {
    const r = plan({ dob: '2026-04-27', today: '2026-11-27', stock: without('prevnar-20', 'vaxneuvance') });
    const pcv = doses(r.best).filter((d) => d.antigen === 'pcv');
    const er = engine.computeCatchupPlan({ dobISO: '2026-04-27', todayISO: '2026-11-27' });
    expect(pcv).toHaveLength(er.plan.find((p) => p.vaccine.id === 'pcv').dosesNeeded);
    expect(pcv.every((d) => d.unstocked && d.productIds.length === 0)).toBe(true);
    expect(r.best.shotsToday).toBe(2); /* Vaxelis + PCV (no brand) */
    expect(r.best.unstocked.length).toBeGreaterThan(0);
  });
  it('with an empty stock every due dose still appears', () => {
    const r = plan({ dob: '2026-04-27', today: '2026-11-27', stock: [] });
    expect(r.best.shotsToday).toBe(5);
    expect(todaySlots(r.best).every((s) => s.unstocked)).toBe(true);
  });
});

describe('spec: past Pediarix x3 credits DTaP, HepB and IPV doses 1-3', () => {
  it('credits all three antigens and never re-plans those doses', () => {
    const dob = '2026-01-01';
    const today = '2026-11-27';
    const pastDoses = ['2026-03-01', '2026-05-01', '2026-07-01'].map((dateISO) => ({ productId: 'pediarix', dateISO }));
    const engineInput = planner.engineInputFromPastDoses(pastDoses, catalog);
    expect(engineInput.receivedByVaccine).toEqual({ dtap: 3, hepb: 3, ipv: 3 });
    const er = engine.computeCatchupPlan({ dobISO: dob, todayISO: today, ...engineInput });
    for (const id of ['dtap', 'hepb', 'ipv']) expect(er.plan.find((p) => p.vaccine.id === id).dosesGiven).toBe(3);
    expect(er.plan.find((p) => p.vaccine.id === 'hepb').status).toBe('complete');
    const r = plan({ dob, today, engineInput, pastDoses });
    const ds = doses(r.best);
    expect(ds.filter((d) => ['dtap', 'ipv', 'hepb'].includes(d.antigen) && d.doseNum <= 3)).toHaveLength(0);
    expect(ds.filter((d) => d.antigen === 'hepb')).toHaveLength(0);
    expect(ds.find((d) => d.antigen === 'dtap').doseNum).toBe(4);
  });
});

/* ── Clinical-review additions ─────────────────────────────────── */
describe('review: no extra antigens by default', () => {
  /* HepB complete, DTaP/IPV/Hib dose 3 due: Vaxelis or Pediarix would add a
     4th HepB dose. */
  const dob = '2026-05-01';
  const today = '2026-11-27';
  const engineInput = { doseDatesByVaccine: {
    hepb: ['2026-05-01', '2026-06-01', '2026-11-20'],
    dtap: ['2026-07-01', '2026-09-01'], ipv: ['2026-07-01', '2026-09-01'], hib: ['2026-07-01', '2026-09-01'],
    pcv: ['2026-07-01', '2026-09-01', '2026-11-01'],
  } };
  it('does not use a HepB-containing combo when HepB is complete', () => {
    const r = plan({ dob, today, engineInput });
    for (const o of r.options) for (const s of o.visits.flatMap((v) => v.slots)) expect(s.extras).toEqual([]);
    expect(todaySlots(r.best).flatMap((s) => s.productIds)).not.toContain('vaxelis');
    expect(todaySlots(r.best).flatMap((s) => s.productIds)).toContain('pentacel');
  });
  it('the clinician toggle allows an extra HepB via a combo, flagged, without dropping a dose', () => {
    const r = plan({ dob, today, engineInput, stock: without('pentacel'), options: { allowExtraAntigens: true } });
    const off = plan({ dob, today, engineInput, stock: without('pentacel') });
    expect(r.best.shotsToday).toBeLessThan(off.best.shotsToday);
    const extra = todaySlots(r.best).find((s) => s.extras.includes('hepb'));
    expect(extra).toBeTruthy();
    expect(extra.notes.join(' ')).toMatch(/extra HepB/);
  });
  it('a 4th Pentacel dose is allowed and says the final IPV is still due at 4 years', () => {
    const r = plan({ dob: '2025-05-01', today: '2026-11-27', engineInput: { doseDatesByVaccine: {
      dtap: ['2025-07-01', '2025-09-01', '2025-11-01'], ipv: ['2025-07-01', '2025-09-01', '2025-11-01'],
      hib: ['2025-07-01', '2025-09-01', '2025-11-01'], pcv: ['2025-07-01', '2025-09-01', '2025-11-01', '2026-06-01'],
      hepb: ['2025-05-01', '2025-07-01', '2025-11-01'],
    } } });
    const slot = todaySlots(r.best).find((s) => s.productIds.includes('pentacel'));
    expect(slot.credits).toEqual(expect.arrayContaining([{ antigen: 'dtap', doseNum: 4 }, { antigen: 'hib', doseNum: 4 }]));
    expect(slot.notes.join(' ')).toMatch(/final IPV/);
    expect(r.best.shotsToday).toBe(1 + todaySlots(r.best).filter((s) => s !== slot && s.countsAsShot).length);
  });
});

describe('review: licensed ages', () => {
  it('no combo is used for the HepB birth dose', () => {
    const r = plan({ dob: '2026-11-20', today: '2026-11-27' });
    const hep = todaySlots(r.best).find((s) => s.credits.some((c) => c.antigen === 'hepb'));
    expect(hep.productIds.sort()).toEqual(['engerix-b', 'recombivax-hb']);
  });
  it('every product is used only within its licensed age, across many children', () => {
    const dobs = ['2026-09-27', '2026-04-27', '2025-08-20', '2024-02-10', '2022-06-15', '2021-03-01', '2018-05-01', '2014-07-07', '2010-01-01'];
    for (const dob of dobs) {
      for (const cap of [null, 2]) {
        const r = plan({ dob, today: '2026-11-27', cap, options: { extraDue: ['flu', 'covid'] } });
        for (const o of r.options) {
          for (const v of o.visits) {
            for (const s of v.slots) {
              for (const id of s.productIds) {
                const p = catalog.products.find((x) => x.id === id);
                expect(planner.productAgeOK(p, dob, v.dateISO), `${id} at ${v.dateISO} dob ${dob}`).toBe(true);
                for (const c of s.credits) {
                  const ld = p.licensedDoses[c.antigen];
                  if (Array.isArray(ld)) expect(ld, `${id} ${c.antigen}${c.doseNum}`).toContain(c.doseNum);
                }
              }
            }
          }
        }
      }
    }
  });
  it('obeys the engine when Hib/PCV are no longer indicated', () => {
    const r = plan({ dob: '2021-03-01', today: '2026-11-27' }); /* 5 years 8 months */
    const ds = doses(r.best);
    expect(ds.filter((d) => d.antigen === 'hib' || d.antigen === 'pcv')).toHaveLength(0);
  });
  it('Tdap before 10 years shows with no brand and a warning (no off-label planning)', () => {
    const r = plan({ dob: '2018-05-01', today: '2026-11-27' });
    const t = doses(r.best).filter((d) => d.antigen === 'tdap');
    expect(t[0].unstocked).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/licensed from 10 years/);
    /* Td is never used for tetanus dose 1. */
    for (const o of r.options) for (const d of doses(o)) {
      if (d.antigen === 'tdap' && d.doseNum === 1) {
        expect(d.productIds).not.toContain('tenivac');
        expect(d.productIds).not.toContain('tdvax');
      }
    }
  });
});

describe('review: flu, COVID-19 and RSV antibody', () => {
  it('FluMist counts as 0 shots and is preferred when in stock', () => {
    const r = plan({ dob: '2020-01-01', today: '2026-11-27', options: { extraDue: ['flu'] } });
    const flu = todaySlots(r.best).find((s) => s.credits.some((c) => c.antigen === 'flu'));
    expect(flu.productIds).toEqual(['flu-laiv']);
    expect(flu.countsAsShot).toBe(false);
  });
  it('FluMist is not used when a high-risk condition is flagged', () => {
    const r = plan({ dob: '2020-01-01', today: '2026-11-27', options: { extraDue: ['flu'], conditions: ['asplenia'] } });
    const flu = todaySlots(r.best).find((s) => s.credits.some((c) => c.antigen === 'flu'));
    expect(flu.productIds).toEqual(['flu-injectable']);
  });
  it('COVID-19 is planned for today only, as one shot', () => {
    const r = plan({ dob: '2020-01-01', today: '2026-11-27', options: { extraDue: ['covid'] } });
    const c = doses(r.best).filter((d) => d.antigen === 'covid');
    expect(c).toHaveLength(1);
    expect(c[0].date).toBe('2026-11-27');
  });
  it('RSV antibodies are never planned when the engine has no RSV item', () => {
    const r = plan({ dob: '2026-09-27', today: '2026-11-27' });
    const ids = r.options.flatMap((o) => o.visits.flatMap((v) => v.slots.flatMap((s) => s.productIds)));
    expect(ids).not.toContain('beyfortus');
    expect(ids).not.toContain('enflonsia');
  });
});

describe('planner output shape', () => {
  it('returns visits with date, brands and shots plus totals', () => {
    const r = plan({ dob: '2026-04-27', today: '2026-11-27' });
    const b = r.best;
    expect(b.totalVisits).toBe(b.visits.length);
    expect(b.totalShots).toBe(b.visits.reduce((n, v) => n + v.shots, 0));
    expect(b.doneByISO).toBe(b.visits[b.visits.length - 1].dateISO);
    for (let i = 1; i < b.visits.length; i++) expect(b.visits[i].dateISO > b.visits[i - 1].dateISO).toBe(true);
  });
  it('compare: all due today vs max 3 vs max 2', () => {
    const er = engine.computeCatchupPlan({ dobISO: '2025-08-20', todayISO: '2026-11-27' });
    const rows = planner.compareCaps({ engineResult: er, dobISO: '2025-08-20', todayISO: '2026-11-27', catalog, stock: ALL });
    expect(rows.map((x) => x.cap)).toEqual([null, 3, 2]);
    expect(rows[0].shotsToday).toBeGreaterThan(3);
    expect(rows[1].shotsToday).toBe(3);
    expect(rows[2].shotsToday).toBe(2);
    expect(rows[2].visits).toBeGreaterThanOrEqual(rows[0].visits);
    /* A cap moves doses, it never drops them. */
    const count = (cap) => {
      const r = planner.planShots({ engineResult: er, dobISO: '2025-08-20', todayISO: '2026-11-27', catalog, stock: ALL, maxShotsPerVisit: cap });
      return doses(r.best).length;
    };
    expect(count(2)).toBe(count(null));
  });
  it('with a cap, age-limited series go first', () => {
    const r = plan({ dob: '2026-04-27', today: '2026-11-27', cap: 1, stock: without('vaxelis', 'pentacel') });
    const first = todaySlots(r.best).flatMap((s) => s.credits.map((c) => c.antigen));
    expect(first).toContain('hib');
  });
  it('Vaxelis is not used for a single late-start Hib dose at 15 months or older', () => {
    const r = plan({ dob: '2025-07-20', today: '2026-11-27' });
    for (const o of r.options) {
      for (const d of doses(o)) if (d.antigen === 'hib') expect(d.productIds).not.toContain('vaxelis');
    }
  });
  it('FluMist is not counted in "vs. N separately"', () => {
    const r = plan({ dob: '2020-01-01', today: '2026-11-27', options: { extraDue: ['flu', 'covid'] } });
    const inj = todaySlots(r.best).filter((s) => s.countsAsShot).reduce((n, s) => n + s.credits.length, 0);
    expect(r.dueTodaySeparately).toBe(inj);
  });
  it('a past FluMist dose holds MMR/varicella for 28 days', () => {
    const r = plan({ dob: '2022-01-01', today: '2026-11-27', pastDoses: [{ productId: 'flu-laiv', dateISO: '2026-11-17' }] });
    for (const d of doses(r.best)) {
      if (d.antigen === 'mmr' || d.antigen === 'var') expect(planner.daysBetween('2026-11-17', d.date)).toBeGreaterThanOrEqual(28);
    }
  });
  it('rejects bad input', () => {
    const er0 = engine.computeCatchupPlan({ dobISO: '2026-04-27', todayISO: '2026-11-27' });
    expect(() => planner.planShots({ engineResult: er0, dobISO: '2026-04-27', todayISO: '2026-11-27', catalog, stock: ALL, maxShotsPerVisit: 'abc' })).toThrow();
    expect(() => planner.planShots({})).toThrow();
    const er = engine.computeCatchupPlan({ dobISO: '2026-04-27', todayISO: '2026-11-27' });
    expect(() => planner.planShots({ engineResult: er, dobISO: 'nope', todayISO: '2026-11-27', catalog, stock: ALL })).toThrow();
  });
});

/* ── Review round 2 (PR #81) ───────────────────────────────────── */
const stockStore = require(resolve(ROOT, 'catch-up/clinic-stock.js')).TinyClinicStock;

describe('review 2: fixes', () => {
  it('Vaxelis is never used for a Hib dose at 12 months or older (other than dose 1)', () => {
    /* Repro: DOB 2026-01-10, today 2026-11-27, HepB birth dose only. Hib dose 3
       falls at 12.4 months and was planned as Vaxelis. */
    const dob = '2026-01-10';
    const r = plan({ dob, today: '2026-11-27', engineInput: { doseDatesByVaccine: { hepb: ['2026-01-10'] } } });
    const twelve = planner.addMonths(dob, 12);
    let checked = 0;
    for (const o of r.options) {
      for (const d of doses(o)) {
        if (d.antigen !== 'hib' || d.doseNum === 1 || d.date < twelve) continue;
        checked++;
        expect(d.productIds, `${d.date} hib ${d.doseNum}`).not.toContain('vaxelis');
      }
    }
    expect(checked).toBeGreaterThan(0);
    /* A Hib dose before 12 months may still use Vaxelis. */
    expect(doses(r.best).some((d) => d.antigen === 'hib' && d.date < twelve && d.productIds.includes('vaxelis'))).toBe(true);
  });

  it('import without notInStock ticks only the inStock brands', () => {
    const file = JSON.stringify({ format: 'tinyhumanmd-clinic-stock', version: 1, inStock: ['vaxelis', 'prevnar-20'] });
    const res = stockStore.parseImport(file, catalog);
    const ticked = Object.keys(res.state.ticked).filter((id) => res.state.ticked[id]).sort();
    expect(ticked).toEqual(['prevnar-20', 'vaxelis']);
    expect(Object.keys(res.state.ticked)).toHaveLength(catalog.products.length);
    expect(res.warnings.join(' ')).toMatch(/unticked/);
  });

  it('import with notInStock still ticks brands newer than the file', () => {
    const others = ALL.filter((id) => !['vaxelis', 'prevnar-20', 'pentacel'].includes(id));
    const file = JSON.stringify({ format: 'tinyhumanmd-clinic-stock', version: 1, inStock: ['vaxelis', 'prevnar-20'], notInStock: others });
    const res = stockStore.parseImport(file, catalog);
    expect(res.state.ticked.pentacel).toBe(true); /* not in the file at all: newer brand */
    expect(res.state.ticked['mmr-ii']).toBe(false);
    expect(res.warnings.join(' ')).toMatch(/newer brand/);
  });

  it('a ticked live brand blocked by 28-day spacing is not reported as "no brand in stock"', () => {
    /* 4-year-old, MMR + varicella dose 2 ten days ago, flu added, only FluMist ticked for flu. */
    const hist = { doseDatesByVaccine: { mmr: ['2023-11-05', '2026-11-17'], var: ['2023-11-05', '2026-11-17'] } };
    const r = plan({ dob: '2022-11-01', today: '2026-11-27', stock: without('flu-injectable'), options: { extraDue: ['flu'] }, engineInput: hist });
    const flu = doses(r.best).find((d) => d.antigen === 'flu');
    expect(flu.unstocked).toBe(true);
    expect(flu.slot.blockedLive).toBeTruthy();
    expect(flu.slot.blockedLive.productIds).toEqual(['flu-laiv']);
    expect(flu.slot.blockedLive.untilISO).toBe('2026-12-15');
    const text = planner.describeSlot(flu.slot, catalog);
    expect(text).toMatch(/in stock but blocked by live-vaccine 28-day spacing; earliest 2026-12-15, or use injectable flu/);
    expect(text).not.toMatch(/No brand in stock/);
    /* With nothing ticked for flu it is still "no brand in stock". */
    const r2 = plan({ dob: '2022-11-01', today: '2026-11-27', stock: without('flu-injectable', 'flu-laiv'), options: { extraDue: ['flu'] }, engineInput: hist });
    const flu2 = doses(r2.best).find((d) => d.antigen === 'flu');
    expect(flu2.slot.blockedLive).toBeFalsy();
    expect(planner.describeSlot(flu2.slot, catalog)).toMatch(/^No brand in stock/);
  });

  it('under a cap, a clinician-added dose can move to a later visit but is planned exactly once', () => {
    const r = plan({ dob: '2020-01-01', today: '2026-11-27', cap: 1, options: { extraDue: ['covid', 'flu'] },
      engineInput: { doseDatesByVaccine: { mmr: ['2021-01-05', '2024-01-10'], var: ['2021-01-05', '2024-01-10'] } } });
    for (const a of ['covid', 'flu']) expect(doses(r.best).filter((d) => d.antigen === a)).toHaveLength(1);
    expect(r.best.visits.length).toBeGreaterThan(1);
  });

  it('no "RotaTeq or unknown => 3 doses" warning once rotavirus is dropped for age', () => {
    const r = plan({ dob: '2026-06-30', today: '2027-02-01', engineInput: { doseDatesByVaccine: { rv: ['2026-10-10', '2027-02-01'] } } });
    expect(doses(r.best).filter((d) => d.antigen === 'rv')).toHaveLength(0);
    expect(r.warnings.join(' ')).not.toMatch(/RotaTeq or an unknown brand/);
    /* Still shown while a rotavirus dose is planned. */
    const live = plan({ dob: '2026-09-27', today: '2026-12-20', engineInput: { doseDatesByVaccine: { rv: ['2026-11-20'] } } });
    expect(live.warnings.join(' ')).toMatch(/RotaTeq or an unknown brand/);
  });

  it('refuses rotavirus at 8 months 1 day even when the engine lists it as due (pre-existing engine issue)', () => {
    /* DOB 2026-02-28: calendar 8 months = 2026-10-28, before day 244 (2026-10-30). */
    const r = plan({ dob: '2026-02-28', today: '2026-10-29', engineInput: { doseDatesByVaccine: { rv: ['2026-04-30', '2026-06-30'] } } });
    expect(doses(r.best).filter((d) => d.antigen === 'rv')).toHaveLength(0);
    expect(r.warnings.join(' ')).toMatch(/no rotavirus dose after 8 months 0 days \(2026-10-28\)/);
    /* Allowed on 8 months 0 days. */
    const onDay = plan({ dob: '2026-02-28', today: '2026-10-28', engineInput: { doseDatesByVaccine: { rv: ['2026-04-30', '2026-06-30'] } } });
    expect(doses(onDay.best).filter((d) => d.antigen === 'rv').map((d) => d.date)).toEqual(['2026-10-28']);
  });
});
