/* Inputs for the catch-up engine regression snapshot
   (tests/fixtures/catch-up-engine-golden.json). The golden file was
   generated from catch-up/catch-up-engine.js at main eff96e7, before the
   clinic shot planner was added, by:
     node tests/fixtures/write-catch-up-golden.mjs
   The planner must never change these outputs. */
export const ENGINE_CASES = [
  { name: 'newborn', input: { dobISO: '2026-11-20', todayISO: '2026-11-27' } },
  { name: '2-month-old, nothing given', input: { dobISO: '2026-09-27', todayISO: '2026-11-27' } },
  { name: '7-month-old, nothing given', input: { dobISO: '2026-04-27', todayISO: '2026-11-27' } },
  { name: '15-month-old, nothing given', input: { dobISO: '2025-08-20', todayISO: '2026-11-27' } },
  { name: '4-year-old, partial dated history', input: {
    dobISO: '2022-06-15', todayISO: '2026-11-27',
    doseDatesByVaccine: {
      dtap: ['2022-08-15', '2022-10-15', '2022-12-15'], ipv: ['2022-08-15', '2022-10-15'],
      hib: ['2022-08-15', '2022-10-15', '2022-12-15', '2023-07-15'],
      pcv: ['2022-08-15', '2022-10-15', '2022-12-15', '2023-07-15'],
      hepb: ['2022-06-15', '2022-08-15', '2022-12-15'], mmr: ['2023-06-20'], var: ['2023-06-20'],
      hepa: ['2023-06-20', '2024-01-20']
    } } },
  { name: '5-year-old, DTaP x4 IPV x3', input: {
    dobISO: '2021-06-01', todayISO: '2026-11-27',
    doseDatesByVaccine: {
      dtap: ['2021-08-01', '2021-10-01', '2021-12-01', '2022-09-01'],
      ipv: ['2021-08-01', '2021-10-01', '2021-12-01'],
      hib: ['2021-08-01', '2021-10-01', '2021-12-01', '2022-09-01'],
      pcv: ['2021-08-01', '2021-10-01', '2021-12-01', '2022-09-01'],
      hepb: ['2021-06-01', '2021-08-01', '2021-12-01'],
      mmr: ['2022-06-05', '2025-06-05'], var: ['2022-06-05', '2025-06-05'], hepa: ['2022-06-05', '2023-01-05']
    } } },
  { name: '8-year-old, no tetanus doses', input: { dobISO: '2018-05-01', todayISO: '2026-11-27' } },
  { name: '16-year-old, MenACWY dose 1 at 11', input: {
    dobISO: '2010-01-01', todayISO: '2026-11-27',
    doseDatesByVaccine: { menacwy: ['2021-09-01'], tdap: ['2021-09-01'], hpv: ['2021-09-01', '2022-03-01'] } } },
  { name: 'count-only legacy input', input: {
    dobISO: '2024-01-10', todayISO: '2026-11-27',
    receivedByVaccine: { dtap: 3, ipv: 3, hib: 2, pcv: 2, hepb: 2, mmr: 1 } } },
  { name: 'rotavirus near the 8-month limit', input: {
    dobISO: '2026-06-30', todayISO: '2027-02-01', doseDatesByVaccine: { rv: ['2026-10-10', '2027-02-01'] } } },
  { name: 'preterm LBW, HBsAg unknown', input: {
    dobISO: '2026-09-01', todayISO: '2026-11-27', gestationalAgeWeeks: 30, birthWeightGrams: 1400,
    motherHBsAg: 'unknown', doseDatesByVaccine: { hepb: ['2026-09-01'] } } },
  { name: 'high-risk conditions flagged', input: {
    dobISO: '2023-03-03', todayISO: '2026-11-27', conditions: ['sickle-cell', 'hiv'] } },
  { name: 'invalid and impossible dates', input: {
    dobISO: '2025-01-01', todayISO: '2026-11-27',
    doseDatesByVaccine: { mmr: ['2025-10-01', '2026-02-01'], var: ['2024-12-01', '2027-01-01'], hib: ['2025-02-01'] } } },
  { name: 'live spacing from a recent MMR', input: {
    dobISO: '2025-05-01', todayISO: '2026-11-27', doseDatesByVaccine: { mmr: ['2026-11-15'] } } }
];

/* Drop the static SERIES object from each plan entry (keep its id) so the
   snapshot pins behaviour, not the reference-text tables. */
export function snapshotEngineResult(result) {
  return JSON.parse(JSON.stringify(result, (k, v) => {
    if (k === 'vaccine' && v && typeof v === 'object' && v.id) return v.id;
    return v;
  }));
}
