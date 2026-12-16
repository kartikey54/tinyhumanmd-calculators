/**
 * tests/calculators.test.mjs
 *
 * Boundary-value vitest tests for the pediatric calculators (20 in the
 * manifest as of 2026-09-03; the original "9" here went stale long ago).
 * Imports pure-function re-implementations from tests/lib/calculators.js
 * which mirror the source IIFE files exactly.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

import {
  egfrSchwartz,
  egfrOriginal,
  getOriginalSchwartzK,
  kdigoStage,
  strepScore,
  strepBand,
  fluidsHourly,
  fluidsDaily,
  fluidsDeficit,
  epiDose,
  broselowZone,
  westleyScore,
  westleyBand,
  pramScore,
  pramBand,
  pgcsScore,
  pgcsBand,
  fourScore,
  fourBand,
  utiPreTestScore,
  utiBand,
  pecarnDecision,
  eosApproxRisk,
  // New batch 2026-05-04
  apgarTotal,
  apgarBand,
  ballardScoreToGA,
  ballardGABand,
  bpClassifyComponent,
  bpHigherClass,
  painCategory,
  rdaiTotal,
  rdaiBand,
  // New batch 2026-05-05
  biliInterpolateThreshold,
  biliCurves,
  biliClassify,
  // Bili additions 2026-09-03: Bhutani zone + AAP 2022 Fig 7 follow-up
  bhutaniZone,
  aapFollowUpBand,
  aapFollowUpSubrows,
  lmsNormCDF,
  lmsInterpolate,
  lmsZScore,
  lmsValueFromZ,
  lmsCalculate,
  gaDaysBetween,
  gaAddDays,
  gaEddFromLmp,
  gaLmpFromEdd,
  gaTermStatus,
  gaCorrectedDays,
  gaTrimester,
  cdsiAntigen,
  cdsiEarliestDoseDate,
  dosingSingle,
  dosingVolume,
  dosingLbToKg,
  // New batch 2026-09-03
  midParentalHeight,
  midParentalRange,
  midParentalInToCm,
  midParentalHeightPlausible,
} from './lib/calculators.js';

/* Load real data files from /data via absolute paths so tests fail loudly
   if the JSON shapes drift. */
const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const REPO_ROOT  = resolve(__dirname, '..');
const readJson = (rel) => JSON.parse(readFileSync(resolve(REPO_ROOT, rel), 'utf8'));
const BILI_DATA   = readJson('data/bili-thresholds.json');
const BHUTANI     = readJson('data/bili-bhutani.json');
const AAP_FOLLOWUP = readJson('data/bili-aap2022-followup.json');
const WHO_DATA    = readJson('data/who-lms.json');
const CDC_DATA    = readJson('data/cdc-lms.json');
const MPH_DATA    = readJson('data/mid-parental-height.json');
const FENTON_DATA = readJson('data/fenton-2025-lms.json');
const CDSI_DATA   = readJson('data/cdsi-antigens.json');
const DOSING_DATA = readJson('data/dosing-reference.json');
const BP_DATA     = readJson('data/aap-2017-bp-percentiles.json');

/* Catch-up engine is UMD; load via require since it attaches to globalThis. */
const require = createRequire(import.meta.url);
const CATCHUP_ENGINE = require(resolve(REPO_ROOT, 'catch-up/catch-up-engine.js'));

/* ================================================================
   1. eGFR
   ================================================================ */
describe('eGFR — Bedside Schwartz', () => {
  it('returns 0.413×height/Scr rounded to 1 decimal', () => {
    // 0.413 × 100 / 0.5 = 82.6
    expect(egfrSchwartz(100, 0.5)).toBe(82.6);
  });

  it('50 cm height, 0.5 Scr → 41.3', () => {
    expect(egfrSchwartz(50, 0.5)).toBe(41.3);
  });

  it('120 cm height, 1.0 Scr → 49.6', () => {
    expect(egfrSchwartz(120, 1.0)).toBe(49.6);
  });

  it('high eGFR: 150 cm, 0.3 Scr → 206.5', () => {
    expect(egfrSchwartz(150, 0.3)).toBe(206.5);
  });
});

describe('eGFR — Original Schwartz k-values', () => {
  it('infant <1 y → k = 0.45', () => {
    expect(getOriginalSchwartzK(0.5, 'M')).toBe(0.45);
  });
  it('female child → k = 0.55', () => {
    expect(getOriginalSchwartzK(10, 'F')).toBe(0.55);
  });
  it('adolescent male >13 → k = 0.7', () => {
    expect(getOriginalSchwartzK(14, 'M')).toBe(0.7);
  });
  it('male ≤13 y → k = 0.55 (use female k)', () => {
    expect(getOriginalSchwartzK(13, 'M')).toBe(0.55);
  });

  it('egfrOriginal: 100 cm, 0.5 Scr, k=0.55 → 110.0', () => {
    expect(egfrOriginal(100, 0.5, 0.55)).toBe(110.0);
  });
});

describe('KDIGO stage boundaries', () => {
  it('eGFR 90 → G1', () => {
    expect(kdigoStage(90).stage).toBe('G1');
  });
  it('eGFR 89.99 → G2', () => {
    expect(kdigoStage(89.99).stage).toBe('G2');
  });
  it('eGFR 60 → G2', () => {
    expect(kdigoStage(60).stage).toBe('G2');
  });
  it('eGFR 59.99 → G3a', () => {
    expect(kdigoStage(59.99).stage).toBe('G3a');
  });
  it('eGFR 45 → G3a', () => {
    expect(kdigoStage(45).stage).toBe('G3a');
  });
  it('eGFR 44.99 → G3b', () => {
    expect(kdigoStage(44.99).stage).toBe('G3b');
  });
  it('eGFR 30 → G3b', () => {
    expect(kdigoStage(30).stage).toBe('G3b');
  });
  it('eGFR 29.99 → G4', () => {
    expect(kdigoStage(29.99).stage).toBe('G4');
  });
  it('eGFR 15 → G4', () => {
    expect(kdigoStage(15).stage).toBe('G4');
  });
  it('eGFR 14.99 → G5', () => {
    expect(kdigoStage(14.99).stage).toBe('G5');
  });
  it('eGFR 0 → G5', () => {
    expect(kdigoStage(0).stage).toBe('G5');
  });
  it('G1 emphasis → ok', () => {
    expect(kdigoStage(100).emphasis).toBe('ok');
  });
  it('G3b emphasis → risk-high', () => {
    expect(kdigoStage(35).emphasis).toBe('risk-high');
  });
});


/* ================================================================
   2. Centor / McIsaac
   ================================================================ */
describe('Strep — McIsaac score computation', () => {
  const baseAdult = { exudate: false, lymph: false, fever: false, noCough: false, age: 25 };

  it('all negative adult → 0', () => {
    expect(strepScore(baseAdult)).toBe(0);
  });
  it('all 4 Centor + adult age → 4', () => {
    expect(strepScore({ exudate: true, lymph: true, fever: true, noCough: true, age: 25 })).toBe(4);
  });
  it('age 3–14 adds +1', () => {
    expect(strepScore({ exudate: false, lymph: false, fever: false, noCough: false, age: 10 })).toBe(1);
  });
  it('age ≥45 subtracts −1', () => {
    expect(strepScore({ exudate: false, lymph: false, fever: false, noCough: false, age: 50 })).toBe(-1);
  });
  it('all 4 Centor + age 10 → 5 (max)', () => {
    expect(strepScore({ exudate: true, lymph: true, fever: true, noCough: true, age: 10 })).toBe(5);
  });
  it('all 4 Centor + age 50 → 3', () => {
    expect(strepScore({ exudate: true, lymph: true, fever: true, noCough: true, age: 50 })).toBe(3);
  });
  it('2 criteria + age 14 → 3', () => {
    expect(strepScore({ exudate: true, lymph: true, fever: false, noCough: false, age: 14 })).toBe(3);
  });
});

describe('Strep — band mapping', () => {
  it('score -1 → ok band', () => expect(strepBand(-1).level).toBe('ok'));
  it('score 0 → ok band', () => expect(strepBand(0).level).toBe('ok'));
  it('score 1 → ok band', () => expect(strepBand(1).level).toBe('ok'));
  it('score 2 → warn band', () => expect(strepBand(2).level).toBe('warn'));
  it('score 3 → warn band', () => expect(strepBand(3).level).toBe('warn'));
  it('score 4 → risk-high band', () => expect(strepBand(4).level).toBe('risk-high'));
  it('score 5 → risk-high band', () => expect(strepBand(5).level).toBe('risk-high'));

  it('score 0 → 1–2.5% probability string', () => expect(strepBand(0).percent).toBe('1–2.5%'));
  it('score 2 → 11–17% probability string', () => expect(strepBand(2).percent).toBe('11–17%'));
  it('score 4 → 51–53% probability string', () => expect(strepBand(4).percent).toBe('51–53%'));
});


/* ================================================================
   3. IV Fluids
   ================================================================ */
describe('Fluids — hourly maintenance (4-2-1)', () => {
  it('10 kg → 40 ml/hr', () => expect(fluidsHourly(10)).toBe(40));
  it('5 kg → 20 ml/hr', () => expect(fluidsHourly(5)).toBe(20));
  it('20 kg → 60 ml/hr', () => expect(fluidsHourly(20)).toBe(60));
  it('15 kg → 50 ml/hr', () => expect(fluidsHourly(15)).toBe(50));
  it('30 kg → 70 ml/hr', () => expect(fluidsHourly(30)).toBe(70));
  it('70 kg → 110 ml/hr', () => expect(fluidsHourly(70)).toBe(110));
  it('25 kg → 65 ml/hr', () => expect(fluidsHourly(25)).toBe(65));
  it('1 kg → 4 ml/hr', () => expect(fluidsHourly(1)).toBe(4));
});

describe('Fluids — daily maintenance (hourly × 24)', () => {
  // NOTE: source derives daily as hourlyMl * 24, which gives slightly different
  // values from the classic "100-50-20" ml/kg/day convention.
  // 4-2-1 rule: 4 ml/kg/hr × 24 = 96 ml/kg/day for first 10 kg (not 100).
  // Source: fluids.js line 21  `var dailyMl = hourlyMl * 24`
  it('10 kg → 960 ml/day (40 ml/hr × 24)', () => expect(fluidsDaily(10)).toBe(960));
  it('20 kg → 1440 ml/day (60 ml/hr × 24)', () => expect(fluidsDaily(20)).toBe(1440));
  it('30 kg → 1680 ml/day (70 ml/hr × 24)', () => expect(fluidsDaily(30)).toBe(1680));
  it('70 kg → 2640 ml/day (110 ml/hr × 24)', () => expect(fluidsDaily(70)).toBe(2640));
});

describe('Fluids — deficit', () => {
  it('none → 0 total', () => {
    expect(fluidsDeficit(20, 'none').total).toBe(0);
  });
  it('10 kg mild (5%) → 500 ml total', () => {
    const d = fluidsDeficit(10, 'mild');
    expect(d.total).toBe(500);
    expect(d.first8hr).toBe(250);
    expect(d.next16hr).toBe(250);
  });
  it('10 kg moderate (10%) → 1000 ml total', () => {
    expect(fluidsDeficit(10, 'moderate').total).toBe(1000);
  });
  it('10 kg severe (15%) → 1500 ml total', () => {
    expect(fluidsDeficit(10, 'severe').total).toBe(1500);
  });
  it('20 kg moderate → 2000 ml total', () => {
    expect(fluidsDeficit(20, 'moderate').total).toBe(2000);
  });
});


/* ================================================================
   4. Anaphylaxis — Epinephrine + Broselow
   ================================================================ */
describe('Epinephrine dose', () => {
  it('5 kg → 0.05 mg / 0.05 ml', () => {
    const r = epiDose(5);
    expect(r.mg).toBeCloseTo(0.05, 5);
    expect(r.ml).toBeCloseTo(0.05, 5);
  });
  it('30 kg → 0.30 mg', () => {
    expect(epiDose(30).mg).toBeCloseTo(0.30, 5);
  });
  it('35 kg → capped at 0.30 mg pediatric max (not 0.35)', () => {
    expect(epiDose(35).mg).toBeCloseTo(0.30, 5);
    expect(epiDose(35).ml).toBeCloseTo(0.30, 5);
  });
  it('50 kg → capped at 0.30 mg pediatric max (not 0.50)', () => {
    expect(epiDose(50).mg).toBeCloseTo(0.30, 5);
  });
  it('70 kg → capped at 0.30 mg pediatric max (not 0.70)', () => {
    expect(epiDose(70).mg).toBeCloseTo(0.30, 5);
    expect(epiDose(70).ml).toBeCloseTo(0.30, 5);
  });
  it('100 kg → still capped at 0.30 mg pediatric max', () => {
    expect(epiDose(100).mg).toBeCloseTo(0.30, 5);
  });

  it('<7.5 kg → ampule preferred', () => {
    expect(epiDose(7).autoInjector).toMatch(/Ampule preferred/);
  });
  it('7.5 kg → 0.1 mg auto-injector', () => {
    expect(epiDose(7.5).autoInjector).toMatch(/0\.1 mg/);
  });
  it('14 kg → 0.1 mg auto-injector', () => {
    expect(epiDose(14).autoInjector).toMatch(/0\.1 mg/);
  });
  it('15 kg → 0.15 mg (EpiPen Jr)', () => {
    expect(epiDose(15).autoInjector).toMatch(/0\.15 mg/);
  });
  it('29 kg → 0.15 mg (EpiPen Jr)', () => {
    expect(epiDose(29).autoInjector).toMatch(/0\.15 mg/);
  });
  it('30 kg → 0.3 mg (EpiPen)', () => {
    expect(epiDose(30).autoInjector).toMatch(/0\.3 mg/);
  });
});

describe('Broselow zone', () => {
  it('50 cm → 3 kg Grey', () => {
    const z = broselowZone(50);
    expect(z.weight).toBe(3);
    expect(z.label).toBe('Grey');
  });
  it('58 cm → Grey (upper boundary)', () => {
    expect(broselowZone(58).label).toBe('Grey');
  });
  it('59 cm → Pink', () => {
    expect(broselowZone(59).label).toBe('Pink');
  });
  it('95 cm → Yellow (10.5 kg)', () => {
    const z = broselowZone(95);
    expect(z.label).toBe('Yellow');
    expect(z.weight).toBe(10.5);
  });
  it('85 cm → Yellow (lower boundary)', () => {
    expect(broselowZone(85).label).toBe('Yellow');
  });
  it('155 cm → Green-ext (33 kg)', () => {
    const z = broselowZone(155);
    expect(z.label).toBe('Green-ext');
    expect(z.weight).toBe(33);
  });
  it('144 cm → Green-ext (lower boundary)', () => {
    expect(broselowZone(144).label).toBe('Green-ext');
  });
  it('134 cm → Green (26 kg)', () => {
    const z = broselowZone(134);
    expect(z.label).toBe('Green');
    expect(z.weight).toBe(26);
  });
  it('108 cm → Blue', () => {
    expect(broselowZone(108).label).toBe('Blue');
  });
  it('49 cm → null (below range)', () => {
    expect(broselowZone(49)).toBeNull();
  });
  it('156 cm → null (above range)', () => {
    expect(broselowZone(156)).toBeNull();
  });

  /* Contiguous bands: the published integer bands (50–58, 59–66, …) left a
     1 cm dead zone at every boundary, and a tape reading is routinely
     fractional. Every length in 50–155 must resolve to a zone. */
  it('58.5 cm → Grey (was a dead-end between bands)', () => {
    expect(broselowZone(58.5).label).toBe('Grey');
  });
  it('66.5 cm → Pink (was a dead-end between bands)', () => {
    expect(broselowZone(66.5).label).toBe('Pink');
  });
  it('107.5 cm → White (was a dead-end between bands)', () => {
    expect(broselowZone(107.5).label).toBe('White');
  });
  it('every 0.5 cm step from 50 to 155 resolves to a zone', () => {
    for (let cm = 50; cm <= 155; cm += 0.5) {
      const z = broselowZone(cm);
      expect(z, `${cm} cm returned no zone`).not.toBeNull();
      expect(typeof z.weight).toBe('number');
    }
  });
  it('boundary lengths land in the lower band, not the next one', () => {
    expect(broselowZone(74.5).label).toBe('Red');
    expect(broselowZone(84.5).label).toBe('Purple');
    expect(broselowZone(95.5).label).toBe('Yellow');
    expect(broselowZone(121.5).label).toBe('Blue');
    expect(broselowZone(133.5).label).toBe('Orange');
    expect(broselowZone(143.5).label).toBe('Green');
  });
});


/* ================================================================
   5. Westley croup + PRAM
   ================================================================ */
describe('Westley croup score', () => {
  it('all zeros → 0', () => {
    expect(westleyScore({ stridor: 0, retractions: 0, airEntry: 0, cyanosis: 0, loc: 0 })).toBe(0);
  });
  it('max score: 2+3+2+5+5 = 17', () => {
    expect(westleyScore({ stridor: 2, retractions: 3, airEntry: 2, cyanosis: 5, loc: 5 })).toBe(17);
  });
  it('score of 5 (stridor=2, retractions=2, airEntry=1)', () => {
    expect(westleyScore({ stridor: 2, retractions: 2, airEntry: 1, cyanosis: 0, loc: 0 })).toBe(5);
  });
});

describe('Westley band boundaries', () => {
  it('score 0 → mild/ok',     () => expect(westleyBand(0).label).toBe('Mild'));
  it('score 2 → mild',         () => expect(westleyBand(2).level).toBe('ok'));
  it('score 3 → moderate',     () => expect(westleyBand(3).label).toBe('Moderate'));
  it('score 7 → moderate',     () => expect(westleyBand(7).level).toBe('warn'));
  it('score 8 → severe',       () => expect(westleyBand(8).label).toBe('Severe'));
  it('score 11 → severe',      () => expect(westleyBand(11).level).toBe('risk-high'));
  it('score 12 → impending',   () => expect(westleyBand(12).label).toBe('Impending Respiratory Failure'));
  it('score 17 → impending',   () => expect(westleyBand(17).level).toBe('risk-high'));
});

describe('PRAM asthma score', () => {
  it('all zeros → 0', () => {
    expect(pramScore({ suprasternal: 0, scalene: 0, airEntry: 0, wheezing: 0, sat: 0 })).toBe(0);
  });
  it('max: 2+2+3+3+2 = 12', () => {
    expect(pramScore({ suprasternal: 2, scalene: 2, airEntry: 3, wheezing: 3, sat: 2 })).toBe(12);
  });
});

describe('PRAM band boundaries', () => {
  it('score 0 → mild/ok',     () => expect(pramBand(0).level).toBe('ok'));
  it('score 3 → mild',         () => expect(pramBand(3).label).toBe('Mild'));
  it('score 4 → moderate',     () => expect(pramBand(4).label).toBe('Moderate'));
  it('score 7 → moderate',     () => expect(pramBand(7).level).toBe('warn'));
  it('score 8 → severe',       () => expect(pramBand(8).label).toBe('Severe'));
  it('score 12 → severe',      () => expect(pramBand(12).level).toBe('risk-high'));
});


/* ================================================================
   6. Pediatric GCS + FOUR
   ================================================================ */
describe('Pediatric GCS — score computation', () => {
  it('minimum: eye=1, verbal=1, motor=1 → 3', () => {
    expect(pgcsScore({ eye: 1, verbal: 1, motor: 1 })).toBe(3);
  });
  it('maximum: eye=4, verbal=5, motor=6 → 15', () => {
    expect(pgcsScore({ eye: 4, verbal: 5, motor: 6 })).toBe(15);
  });
  it('9 = moderate boundaries check', () => {
    expect(pgcsScore({ eye: 2, verbal: 3, motor: 4 })).toBe(9);
  });
});

describe('PGCS band boundaries', () => {
  it('score 15 → mild/ok',       () => expect(pgcsBand(15).level).toBe('ok'));
  it('score 13 → mild',           () => expect(pgcsBand(13).label).toBe('MILD'));
  it('score 12 → moderate',       () => expect(pgcsBand(12).label).toBe('MODERATE'));
  it('score 9 → moderate/warn',   () => expect(pgcsBand(9).level).toBe('warn'));
  it('score 8 → severe/risk-high', () => expect(pgcsBand(8).level).toBe('risk-high'));
  it('score 3 → severe',           () => expect(pgcsBand(3).label).toBe('SEVERE'));
});

describe('FOUR Score — score computation', () => {
  it('minimum: all 0 → 0', () => {
    expect(fourScore({ e: 0, m: 0, b: 0, r: 0 })).toBe(0);
  });
  it('maximum: all 4 → 16', () => {
    expect(fourScore({ e: 4, m: 4, b: 4, r: 4 })).toBe(16);
  });
  it('e=2,m=1,b=3,r=1 → 7', () => {
    expect(fourScore({ e: 2, m: 1, b: 3, r: 1 })).toBe(7);
  });
});

describe('FOUR band boundaries', () => {
  it('score 16 → minimal/ok',               () => expect(fourBand(16).level).toBe('ok'));
  it('score 13 → minimal',                   () => expect(fourBand(13).label).toBe('MINIMAL IMPAIRMENT'));
  it('score 12 → moderate',                  () => expect(fourBand(12).label).toBe('MODERATE'));
  it('score 9 → moderate/warn',              () => expect(fourBand(9).level).toBe('warn'));
  it('score 8 → severe/risk-high',           () => expect(fourBand(8).level).toBe('risk-high'));
  it('score 5 → severe',                     () => expect(fourBand(5).label).toBe('SEVERE'));
  it('score 4 → critical (level-critical)',  () => expect(fourBand(4).level).toBe('level-critical'));
  it('score 0 → critical',                   () => expect(fourBand(0).label).toBe('HIGHLY PREDICTIVE OF MORTALITY'));
});


/* ================================================================
   7. UTI Pre-test
   ================================================================ */
describe('UTI pre-test score', () => {
  // Female + non-black + <12 mo + fever ≥39 + ≥48h + no other source = 2+1+1+1+1+1 = 7
  it('max-risk female → score 7', () => {
    expect(utiPreTestScore({
      sex: 'female', race: 'nonblack', ageMonths: 6,
      tmaxC: 39.5, feverHours: 'long', otherSource: 'no'
    })).toBe(7);
  });

  it('female baseline (all else minimal) → 2', () => {
    expect(utiPreTestScore({
      sex: 'female', race: 'black', ageMonths: 15,
      tmaxC: 38.0, feverHours: 'short', otherSource: 'yes'
    })).toBe(2);
  });

  it('uncircumcised male = +2 (same as female for sex component)', () => {
    expect(utiPreTestScore({
      sex: 'uncircumcised', race: 'black', ageMonths: 15,
      tmaxC: 38.0, feverHours: 'short', otherSource: 'yes'
    })).toBe(2);
  });

  it('circumcised male = 0 for sex component', () => {
    expect(utiPreTestScore({
      sex: 'circumcised', race: 'black', ageMonths: 15,
      tmaxC: 38.0, feverHours: 'short', otherSource: 'yes'
    })).toBe(0);
  });

  it('non-black adds +1', () => {
    const withBlack = utiPreTestScore({
      sex: 'circumcised', race: 'black', ageMonths: 15,
      tmaxC: 38, feverHours: 'short', otherSource: 'yes'
    });
    const withNonBlack = utiPreTestScore({
      sex: 'circumcised', race: 'nonblack', ageMonths: 15,
      tmaxC: 38, feverHours: 'short', otherSource: 'yes'
    });
    expect(withNonBlack - withBlack).toBe(1);
  });

  it('age <12 mo adds +1', () => {
    const a = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 11, tmaxC: 38, feverHours: 'short', otherSource: 'yes' });
    const b = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 12, tmaxC: 38, feverHours: 'short', otherSource: 'yes' });
    expect(a - b).toBe(1);
  });

  it('tmax ≥39°C adds +1', () => {
    const below = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 38.9, feverHours: 'short', otherSource: 'yes' });
    const at39  = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 39.0, feverHours: 'short', otherSource: 'yes' });
    expect(at39 - below).toBe(1);
  });

  it('fever ≥48h (long) adds +1', () => {
    const a = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 38, feverHours: 'long', otherSource: 'yes' });
    const b = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 38, feverHours: 'short', otherSource: 'yes' });
    expect(a - b).toBe(1);
  });

  it('no other source adds +1', () => {
    const a = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 38, feverHours: 'short', otherSource: 'no' });
    const b = utiPreTestScore({ sex: 'circumcised', race: 'black', ageMonths: 15, tmaxC: 38, feverHours: 'short', otherSource: 'yes' });
    expect(a - b).toBe(1);
  });
});

describe('UTI probability band', () => {
  it('score 0 → ok, <2%',         () => { const r = utiBand(0); expect(r.level).toBe('ok'); expect(r.min).toBe('<2%'); });
  it('score 1 → ok',               () => expect(utiBand(1).level).toBe('ok'));
  it('score 2 → warn',              () => expect(utiBand(2).level).toBe('warn'));
  it('score 3 → warn',              () => expect(utiBand(3).level).toBe('warn'));
  it('score 4 → warn',              () => expect(utiBand(4).level).toBe('warn'));
  it('score 5 → warn',              () => expect(utiBand(5).level).toBe('warn'));
  it('score 6 → risk-high',         () => expect(utiBand(6).level).toBe('risk-high'));
  it('score 7 → risk-high, >10%',  () => { const r = utiBand(7); expect(r.level).toBe('risk-high'); expect(r.min).toBe('>10%'); });

  // Full max score female case from spec (female, non-black, <12 mo, fever ≥39, ≥48h, no other) → score 7 → risk-high
  it('max-risk female scenario → risk-high band', () => {
    const score = utiPreTestScore({
      sex: 'female', race: 'nonblack', ageMonths: 6,
      tmaxC: 39.5, feverHours: 'long', otherSource: 'no'
    });
    expect(score).toBe(7);
    expect(utiBand(score).level).toBe('risk-high');
  });
});


/* ================================================================
   8. PECARN
   ================================================================ */
describe('PECARN decision tree', () => {
  // --- Age <2 (lt2) ---
  it('under-2 with palpable skull fracture (step1) → Tier 1', () => {
    const r = pecarnDecision('lt2', { step1: ['lt2_skull_fx'], step2: [] });
    expect(r.tier).toBe(1);
    expect(r.ciTBI).toBe('~4.4%');
  });

  it('under-2 with GCS ≤14 (step1) → Tier 1', () => {
    const r = pecarnDecision('lt2', { step1: ['lt2_gcs'], step2: [] });
    expect(r.tier).toBe(1);
    expect(r.emphasis).toBe('risk-high');
  });

  it('under-2 with scalp hematoma only (step2) → Tier 2', () => {
    const r = pecarnDecision('lt2', { step1: [], step2: ['lt2_scalp_hematoma'] });
    expect(r.tier).toBe(2);
    expect(r.ciTBI).toBe('~0.9%');
  });

  it('under-2 no predictors → Tier 3', () => {
    const r = pecarnDecision('lt2', { step1: [], step2: [] });
    expect(r.tier).toBe(3);
    expect(r.ciTBI).toBe('<0.02%');
    expect(r.emphasis).toBe('ok');
  });

  // --- Age ≥2 (gte2) ---
  it('over-2 with basilar skull fracture (step1) → Tier 1', () => {
    const r = pecarnDecision('gte2', { step1: ['gte2_basilar_fx'], step2: [] });
    expect(r.tier).toBe(1);
    expect(r.ciTBI).toBe('~4.3%');
  });

  it('over-2 with vomiting only (step2) → Tier 2', () => {
    const r = pecarnDecision('gte2', { step1: [], step2: ['gte2_vomiting'] });
    expect(r.tier).toBe(2);
    expect(r.ciTBI).toBe('~0.9%');
  });

  it('over-2 with severe headache only (step2) → Tier 2', () => {
    const r = pecarnDecision('gte2', { step1: [], step2: ['gte2_severe_ha'] });
    expect(r.tier).toBe(2);
  });

  it('over-2 no predictors → Tier 3', () => {
    const r = pecarnDecision('gte2', { step1: [], step2: [] });
    expect(r.tier).toBe(3);
    expect(r.ciTBI).toBe('<0.05%');
  });

  // Step1 overrides step2
  it('under-2 with both step1 and step2 → still Tier 1', () => {
    const r = pecarnDecision('lt2', { step1: ['lt2_gcs'], step2: ['lt2_loc'] });
    expect(r.tier).toBe(1);
  });

  // 'under2' alias
  it('under2 alias → uses lt2 logic', () => {
    const r = pecarnDecision('under2', { step1: [], step2: [] });
    expect(r.tier).toBe(3);
    expect(r.ciTBI).toBe('<0.02%');
  });
});


/* ================================================================
   9. Kaiser EOS
   ================================================================ */
describe('EOS — approximate risk model', () => {
  const baseline = { incidence: 0.5, ga: 39, tempC: 37.0, romHours: 0, gbs: 'unknown', abx: 'none' };

  it('baseline (term, no fever, no ROM, unknown GBS, no abx) → 0.5/1000', () => {
    expect(eosApproxRisk(baseline)).toBeCloseTo(0.5, 5);
  });

  it('GA <34 is not blocked in pure function (guard is in UI validate)', () => {
    // The pure calcApproxProbability() doesn't throw — GA<34 just gets a high multiplier
    const r = eosApproxRisk({ ...baseline, ga: 33 });
    // GA=33: weeksBelow37=4, gaMult = min(1+4*0.3,3.0)=2.2; prob = 0.5 * 2.2 = 1.1
    expect(r).toBeCloseTo(1.1, 5);
  });

  it('prematurity at GA 34 increases risk', () => {
    const term = eosApproxRisk(baseline);
    const prem = eosApproxRisk({ ...baseline, ga: 34 });
    expect(prem).toBeGreaterThan(term);
  });

  it('GA=34: weeksBelow37=3, gaMult=1.9; prob=0.5*1.9=0.95', () => {
    // min(1 + 3*0.3, 3.0) = 1.9
    expect(eosApproxRisk({ ...baseline, ga: 34 })).toBeCloseTo(0.95, 5);
  });

  it('GA very premature (34+7=41wk below→oops: ga=27): gaMult capped at 3.0', () => {
    // ga=27: weeksBelow37=10, 1+10*0.3=4.0 → capped to 3.0; prob=0.5*3.0=1.5
    expect(eosApproxRisk({ ...baseline, ga: 27 })).toBeCloseTo(1.5, 5);
  });

  it('maternal fever 38.5°C increases risk (tempMult=1 + 1*1.5=2.5)', () => {
    // 38.5 - 37.5 = 1 deg above; mult = 1 + 1*1.5 = 2.5; 0.5*2.5=1.25
    const r = eosApproxRisk({ ...baseline, tempC: 38.5 });
    expect(r).toBeCloseTo(1.25, 5);
  });

  it('maternal fever 39.5°C: degs=2, mult=1+2*1.5=4.0; 0.5*4.0=2.0', () => {
    expect(eosApproxRisk({ ...baseline, tempC: 39.5 })).toBeCloseTo(2.0, 5);
  });

  it('risk increases monotonically with maternal fever', () => {
    const r37 = eosApproxRisk({ ...baseline, tempC: 37.0 });
    const r38 = eosApproxRisk({ ...baseline, tempC: 38.5 });
    const r39 = eosApproxRisk({ ...baseline, tempC: 39.5 });
    expect(r38).toBeGreaterThan(r37);
    expect(r39).toBeGreaterThan(r38);
  });

  it('ROM ≥24 hr doubles risk', () => {
    const noROM = eosApproxRisk(baseline);
    const rom24 = eosApproxRisk({ ...baseline, romHours: 24 });
    expect(rom24).toBeCloseTo(noROM * 2.0, 5);
  });

  it('ROM 18–23h applies 1.5× multiplier', () => {
    const noROM = eosApproxRisk(baseline);
    const rom18 = eosApproxRisk({ ...baseline, romHours: 18 });
    expect(rom18).toBeCloseTo(noROM * 1.5, 5);
  });

  it('ROM 17h → no ROM modifier (× 1.0)', () => {
    const noROM = eosApproxRisk(baseline);
    const rom17 = eosApproxRisk({ ...baseline, romHours: 17 });
    expect(rom17).toBeCloseTo(noROM, 5);
  });

  it('GBS+ with no abx → 2× risk multiplier', () => {
    const neutBase = eosApproxRisk(baseline);
    const gbsPositiveNoAbx = eosApproxRisk({ ...baseline, gbs: 'positive', abx: 'none' });
    expect(gbsPositiveNoAbx).toBeCloseTo(neutBase * 2.0, 5);
  });

  it('GBS+ with gbs_lt2 (inadequate) → 2× risk', () => {
    const neutBase = eosApproxRisk(baseline);
    const r = eosApproxRisk({ ...baseline, gbs: 'positive', abx: 'gbs_lt2' });
    expect(r).toBeCloseTo(neutBase * 2.0, 5);
  });

  it('broad_ge4 abx → 0.6× risk regardless of GBS', () => {
    const neutBase = eosApproxRisk(baseline);
    const r = eosApproxRisk({ ...baseline, gbs: 'positive', abx: 'broad_ge4' });
    expect(r).toBeCloseTo(neutBase * 0.6, 5);
  });

  it('broad_ge4 reduces risk vs no abx (GBS+)', () => {
    const noAbx    = eosApproxRisk({ ...baseline, gbs: 'positive', abx: 'none' });
    const broadAbx = eosApproxRisk({ ...baseline, gbs: 'positive', abx: 'broad_ge4' });
    expect(broadAbx).toBeLessThan(noAbx);
  });

  it('GBS negative + no abx → neutral multiplier (1.0)', () => {
    const neutBase  = eosApproxRisk(baseline);
    const gbsNeg   = eosApproxRisk({ ...baseline, gbs: 'negative', abx: 'none' });
    expect(gbsNeg).toBeCloseTo(neutBase, 5);
  });

  it('partial coverage (broad_2to4_or_gbs_ge2) → neutral modifier', () => {
    const neutBase = eosApproxRisk(baseline);
    const partial  = eosApproxRisk({ ...baseline, abx: 'broad_2to4_or_gbs_ge2' });
    expect(partial).toBeCloseTo(neutBase, 5);
  });

  it('incidence scales linearly (incidence=1.0, term, no modifiers → 1.0)', () => {
    expect(eosApproxRisk({ ...baseline, incidence: 1.0 })).toBeCloseTo(1.0, 5);
  });

  it('combined: GA 34, fever 38.5, ROM 24, GBS+ no abx', () => {
    // gaMult=1.9, tempMult=2.5, romMult=2.0, gbsAbxMult=2.0
    // 0.5 * 1.9 * 2.5 * 2.0 * 2.0 = 0.5 * 19 = 9.5
    const r = eosApproxRisk({ incidence: 0.5, ga: 34, tempC: 38.5, romHours: 24, gbs: 'positive', abx: 'none' });
    expect(r).toBeCloseTo(9.5, 5);
  });
});


/* ================================================================
   10. APGAR Score
   ================================================================ */
describe('APGAR — total calculation', () => {
  it('all zeros → 0', () => {
    expect(apgarTotal({ appearance: 0, pulse: 0, grimace: 0, activity: 0, respiration: 0 })).toBe(0);
  });
  it('all twos → 10', () => {
    expect(apgarTotal({ appearance: 2, pulse: 2, grimace: 2, activity: 2, respiration: 2 })).toBe(10);
  });
  it('mixed → correct sum', () => {
    expect(apgarTotal({ appearance: 1, pulse: 2, grimace: 1, activity: 2, respiration: 1 })).toBe(7);
  });
});

describe('APGAR — band boundaries', () => {
  it('score 0 → risk-high', () => expect(apgarBand(0).level).toBe('risk-high'));
  it('score 3 → risk-high', () => expect(apgarBand(3).level).toBe('risk-high'));
  it('score 4 → warn (boundary)', () => expect(apgarBand(4).level).toBe('warn'));
  it('score 6 → warn', () => expect(apgarBand(6).level).toBe('warn'));
  it('score 7 → ok (boundary)', () => expect(apgarBand(7).level).toBe('ok'));
  it('score 10 → ok', () => expect(apgarBand(10).level).toBe('ok'));
  it('score 7 label → Normal', () => expect(apgarBand(7).label).toBe('Normal'));
  it('score 4 label → Moderately Depressed', () => expect(apgarBand(4).label).toBe('Moderately Depressed'));
  it('score 0 label → Severely Depressed', () => expect(apgarBand(0).label).toBe('Severely Depressed'));
});


/* ================================================================
   11. New Ballard Score
   ================================================================ */
describe('Ballard Score — GA lookup', () => {
  it('score -10 → 20 wk', () => expect(ballardScoreToGA(-10)).toBe(20));
  it('score -5 → 22 wk (boundary)', () => expect(ballardScoreToGA(-5)).toBe(22));
  it('score 0 → 24 wk (boundary)', () => expect(ballardScoreToGA(0)).toBe(24));
  it('score 4 → 24 wk', () => expect(ballardScoreToGA(4)).toBe(24));
  it('score 5 → 26 wk (boundary)', () => expect(ballardScoreToGA(5)).toBe(26));
  it('score 20 → 32 wk', () => expect(ballardScoreToGA(20)).toBe(32));
  it('score 30 → 36 wk', () => expect(ballardScoreToGA(30)).toBe(36));
  it('score 40 → 40 wk', () => expect(ballardScoreToGA(40)).toBe(40));
  it('score 45 → 42 wk (boundary)', () => expect(ballardScoreToGA(45)).toBe(42));
  it('score 50 → 44 wk (boundary)', () => expect(ballardScoreToGA(50)).toBe(44));
  it('score <-10 clamps to 20 wk', () => expect(ballardScoreToGA(-15)).toBe(20));
  it('score >50 clamps to 44 wk', () => expect(ballardScoreToGA(55)).toBe(44));
});

describe('Ballard Score — GA band', () => {
  it('GA 20 → risk-high', () => expect(ballardGABand(20).level).toBe('risk-high'));
  it('GA 27 → risk-high', () => expect(ballardGABand(27).level).toBe('risk-high'));
  it('GA 28 → risk-high (boundary)', () => expect(ballardGABand(28).level).toBe('risk-high'));
  it('GA 32 → warn (boundary — preterm)', () => expect(ballardGABand(32).level).toBe('warn'));
  it('GA 36 → warn', () => expect(ballardGABand(36).level).toBe('warn'));
  it('GA 37 → ok (term boundary)', () => expect(ballardGABand(37).level).toBe('ok'));
  it('GA 40 → ok', () => expect(ballardGABand(40).level).toBe('ok'));
  it('GA 41 → ok', () => expect(ballardGABand(41).level).toBe('ok'));
  it('GA 42 → warn (post-term)', () => expect(ballardGABand(42).level).toBe('warn'));
  it('GA 37 label → Term', () => expect(ballardGABand(37).label).toBe('Term'));
});


/* ================================================================
   12. Pediatric BP Classification
   ================================================================ */
describe('Pediatric BP — component classification', () => {
  // Non-adolescent SBP: p90=114, p95=118
  it('SBP 113 (< p90) → normal', () => {
    expect(bpClassifyComponent(113, 114, 118, false, true)).toBe('normal');
  });
  it('SBP 114 (= p90) → elevated', () => {
    expect(bpClassifyComponent(114, 114, 118, false, true)).toBe('elevated');
  });
  it('SBP 118 (= p95) → stage1', () => {
    expect(bpClassifyComponent(118, 114, 118, false, true)).toBe('stage1');
  });
  it('SBP 129 (= p95+11) → stage1', () => {
    expect(bpClassifyComponent(129, 114, 118, false, true)).toBe('stage1');
  });
  it('SBP 130 (= p95+12) → stage2', () => {
    expect(bpClassifyComponent(130, 114, 118, false, true)).toBe('stage2');
  });

  // Adolescent SBP absolute thresholds
  it('adolescent SBP 140 → stage2', () => {
    expect(bpClassifyComponent(140, 134, 138, true, true)).toBe('stage2');
  });
  it('adolescent SBP 120 with normal percentile → elevated', () => {
    // p90=130, p95=134; measured=120 is below p90 but ≥120 → elevated
    expect(bpClassifyComponent(120, 130, 134, true, true)).toBe('elevated');
  });
  it('adolescent DBP 90 → stage2', () => {
    expect(bpClassifyComponent(90, 78, 81, true, false)).toBe('stage2');
  });
  // AAP 2017 absolute Stage 1 cutpoints for ≥13y (130-139 / 80-89) replace percentiles
  it('adolescent SBP 130 → stage1 (absolute, even if p95 higher)', () => {
    expect(bpClassifyComponent(130, 130, 138, true, true)).toBe('stage1');
  });
  it('adolescent SBP 137 (< p95=138) → stage1 (not elevated)', () => {
    expect(bpClassifyComponent(137, 130, 138, true, true)).toBe('stage1');
  });
  it('adolescent SBP 129 → elevated (just below Stage 1)', () => {
    expect(bpClassifyComponent(129, 130, 138, true, true)).toBe('elevated');
  });
  it('adolescent DBP 80 → stage1 (absolute)', () => {
    expect(bpClassifyComponent(80, 78, 85, true, false)).toBe('stage1');
  });

  // bpHigherClass
  it('normal vs stage1 → stage1', () => expect(bpHigherClass('normal', 'stage1')).toBe('stage1'));
  it('stage2 vs stage1 → stage2', () => expect(bpHigherClass('stage2', 'stage1')).toBe('stage2'));
  it('elevated vs normal → elevated', () => expect(bpHigherClass('elevated', 'normal')).toBe('elevated'));
  it('normal vs normal → normal', () => expect(bpHigherClass('normal', 'normal')).toBe('normal'));
});


/* ================================================================
   13. Wong-Baker FACES Pain Scale
   ================================================================ */
describe('FACES Pain Scale — category mapping', () => {
  it('score 0 → No Pain (ok)', () => {
    const r = painCategory(0);
    expect(r.level).toBe('ok');
    expect(r.category).toBe('No Pain');
  });
  it('score 2 → Mild Pain (ok)', () => expect(painCategory(2).level).toBe('ok'));
  it('score 4 → Moderate Pain (warn, boundary)', () => {
    const r = painCategory(4);
    expect(r.level).toBe('warn');
    expect(r.category).toBe('Moderate Pain');
  });
  it('score 6 → Moderate Pain (warn)', () => expect(painCategory(6).level).toBe('warn'));
  it('score 7 → Severe Pain (risk-high, boundary)', () => expect(painCategory(7).level).toBe('risk-high'));
  it('score 8 → Severe Pain', () => expect(painCategory(8).level).toBe('risk-high'));
  it('score 10 → Severe Pain', () => {
    const r = painCategory(10);
    expect(r.level).toBe('risk-high');
    expect(r.category).toBe('Severe Pain');
  });
});


/* ================================================================
   14. RDAI — Respiratory Distress Assessment Instrument
   ================================================================ */
describe('RDAI — total calculation', () => {
  it('all zeros → 0', () => {
    expect(rdaiTotal({ wheezingLocation: 0, wheezingExtent: 0, supraclavicular: 0, intercostal: 0, subcostal: 0 })).toBe(0);
  });
  it('max values → 11', () => {
    expect(rdaiTotal({ wheezingLocation: 3, wheezingExtent: 2, supraclavicular: 2, intercostal: 2, subcostal: 2 })).toBe(11);
  });
  it('mixed → correct sum', () => {
    expect(rdaiTotal({ wheezingLocation: 2, wheezingExtent: 1, supraclavicular: 1, intercostal: 0, subcostal: 1 })).toBe(5);
  });
});

describe('RDAI — band boundaries', () => {
  it('score 0 → ok (mild)', () => expect(rdaiBand(0).level).toBe('ok'));
  it('score 3 → ok (mild boundary)', () => expect(rdaiBand(3).level).toBe('ok'));
  it('score 4 → warn (moderate boundary)', () => expect(rdaiBand(4).level).toBe('warn'));
  it('score 8 → warn', () => expect(rdaiBand(8).level).toBe('warn'));
  it('score 9 → risk-high (severe boundary)', () => expect(rdaiBand(9).level).toBe('risk-high'));
  it('score 11 → risk-high', () => expect(rdaiBand(11).level).toBe('risk-high'));
  it('score 3 label → Mild', () => expect(rdaiBand(3).label).toBe('Mild'));
  it('score 4 label → Moderate', () => expect(rdaiBand(4).label).toBe('Moderate'));
  it('score 9 label → Severe', () => expect(rdaiBand(9).label).toBe('Severe'));
});


/* ================================================================
   15. Bilirubin (AAP 2022) — phototherapy + exchange thresholds
   ================================================================ */
describe('Bili — JSON data shape sanity', () => {
  it('top-level keys exist', () => {
    expect(BILI_DATA).toHaveProperty('phototherapy');
    expect(BILI_DATA).toHaveProperty('exchangeTransfusion');
    expect(BILI_DATA).toHaveProperty('riskFactors');
  });
  it('phototherapy split by risk-factor flag', () => {
    expect(BILI_DATA.phototherapy).toHaveProperty('noRiskFactors');
    expect(BILI_DATA.phototherapy).toHaveProperty('withRiskFactors');
  });
  it('GA keys 35–40 wk all present (no risk)', () => {
    ['35wk','36wk','37wk','38wk','39wk','40wk'].forEach((k) => {
      expect(BILI_DATA.phototherapy.noRiskFactors).toHaveProperty(k);
      expect(BILI_DATA.exchangeTransfusion.noRiskFactors).toHaveProperty(k);
    });
  });
  it('curves are arrays of {age, threshold} points', () => {
    const c = BILI_DATA.phototherapy.noRiskFactors['38wk'];
    expect(Array.isArray(c)).toBe(true);
    expect(c[0]).toHaveProperty('age');
    expect(c[0]).toHaveProperty('threshold');
  });
});

describe('Bili — interpolation at curve points', () => {
  const photo38 = BILI_DATA.phototherapy.noRiskFactors['38wk'];
  it('age 0 hr → first curve point', () => {
    expect(biliInterpolateThreshold(photo38, 0)).toBe(photo38[0].threshold);
  });
  it('age 24 hr → exact second-point value', () => {
    const pt = photo38.find((p) => p.age === 24);
    expect(biliInterpolateThreshold(photo38, 24)).toBe(pt.threshold);
  });
  it('age 48 hr → exact 48-hr value (38 wk no risk)', () => {
    const pt = photo38.find((p) => p.age === 48);
    expect(biliInterpolateThreshold(photo38, 48)).toBe(pt.threshold);
    expect(pt.threshold).toBe(15.4);
  });
  it('age 72 hr → exact 72-hr value (38 wk no risk)', () => {
    const pt = photo38.find((p) => p.age === 72);
    expect(pt.threshold).toBe(17.8);
  });
  it('below first point clamps to first', () => {
    expect(biliInterpolateThreshold(photo38, -10)).toBe(photo38[0].threshold);
  });
  it('above last point clamps to last', () => {
    expect(biliInterpolateThreshold(photo38, 9999)).toBe(photo38[photo38.length - 1].threshold);
  });
  it('midpoint 18 hr (between 12 & 24) is exact half-way', () => {
    const a = photo38.find((p) => p.age === 12).threshold;
    const b = photo38.find((p) => p.age === 24).threshold;
    expect(biliInterpolateThreshold(photo38, 18)).toBeCloseTo((a + b) / 2, 6);
  });
  it('empty curve → null', () => {
    expect(biliInterpolateThreshold([], 24)).toBeNull();
    expect(biliInterpolateThreshold(null, 24)).toBeNull();
  });
});

describe('Bili — curve selection by GA & risk', () => {
  it('35 wk no risk → returns valid curves', () => {
    const c = biliCurves(BILI_DATA, '35wk', false);
    expect(c.photo).not.toBeNull();
    expect(c.exch).not.toBeNull();
  });
  it('40 wk with risk → returns valid curves', () => {
    const c = biliCurves(BILI_DATA, '40wk', true);
    expect(Array.isArray(c.photo)).toBe(true);
    expect(Array.isArray(c.exch)).toBe(true);
  });
  it('with-risk thresholds are LOWER than no-risk at same age', () => {
    const noRisk = biliCurves(BILI_DATA, '38wk', false);
    const withRisk = biliCurves(BILI_DATA, '38wk', true);
    const t48noRisk = noRisk.photo.find((p) => p.age === 48).threshold;
    const t48withRisk = withRisk.photo.find((p) => p.age === 48).threshold;
    expect(t48withRisk).toBeLessThan(t48noRisk);
  });
  it('exchange thresholds higher than phototherapy at same point', () => {
    const c = biliCurves(BILI_DATA, '38wk', false);
    const photo48 = c.photo.find((p) => p.age === 48).threshold;
    const exch48  = c.exch.find((p) => p.age === 48).threshold;
    expect(exch48).toBeGreaterThan(photo48);
  });
  it('40 wk thresholds higher than 35 wk at same age (no risk)', () => {
    const t35 = biliCurves(BILI_DATA, '35wk', false).photo.find((p) => p.age === 48).threshold;
    const t40 = biliCurves(BILI_DATA, '40wk', false).photo.find((p) => p.age === 48).threshold;
    expect(t40).toBeGreaterThan(t35);
  });
  it('unknown GA key → null curves', () => {
    const c = biliCurves(BILI_DATA, '42wk', false);
    expect(c.photo).toBeNull();
    expect(c.exch).toBeNull();
  });
});

/* ================================================================
   Bhutani 1999 risk zone (approximate) — bili.js bhutaniZone()
   Values are digitized from Bhutani 1999 Fig 2, so the boundaries under
   test are the shipped p40/p75/p95 tracks themselves, read straight out of
   data/bili-bhutani.json. Nothing here hard-codes a clinical number that is
   not in that file.
   ================================================================ */
describe('Bhutani zone — domain gates', () => {
  it('11 h (below the 12 h start of the nomogram) → not applicable', () => {
    const r = bhutaniZone(11, 8, 38, BHUTANI);
    expect(r.applicable).toBe(false);
    expect(r.reason).toMatch(/only defined from 12 to 144 hours/);
  });
  it('12 h (first defined hour) → applicable', () => {
    expect(bhutaniZone(12, 8, 38, BHUTANI).applicable).toBe(true);
  });
  it('144 h (last defined hour) → applicable', () => {
    expect(bhutaniZone(144, 8, 38, BHUTANI).applicable).toBe(true);
  });
  it('145 h → not applicable', () => {
    expect(bhutaniZone(145, 8, 38, BHUTANI).applicable).toBe(false);
  });
  it('34 wk GA → not applicable with a gestational-age reason', () => {
    const r = bhutaniZone(48, 8, 34, BHUTANI);
    expect(r.applicable).toBe(false);
    expect(r.reason).toMatch(/35 weeks of gestation or more/);
  });
  it('35 wk GA (boundary) → applicable', () => {
    expect(bhutaniZone(48, 8, 35, BHUTANI).applicable).toBe(true);
  });
  it('missing nomogram data → not applicable, never a guessed zone', () => {
    const r = bhutaniZone(48, 8, 38, null);
    expect(r.applicable).toBe(false);
    expect(r.zone).toBeUndefined();
  });
  it('NaN inputs → not applicable', () => {
    expect(bhutaniZone(NaN, 8, 38, BHUTANI).applicable).toBe(false);
    expect(bhutaniZone(48, NaN, 38, BHUTANI).applicable).toBe(false);
  });
});

describe('Bhutani zone — boundary behaviour at 48 h', () => {
  const at = (h, p) => BHUTANI.percentiles[p].find((r) => r.age === h).threshold;
  const p40 = at(48, 'p40');
  const p75 = at(48, 'p75');
  const p95 = at(48, 'p95');
  const z = (tsb) => bhutaniZone(48, tsb, 38, BHUTANI).zone;

  it('shipped 48 h tracks are ordered p40 < p75 < p95', () => {
    expect(p40).toBeLessThan(p75);
    expect(p75).toBeLessThan(p95);
  });
  it('below the 40th → low', () => expect(z(p40 - 0.5)).toBe('low'));
  it('exactly the 40th → low-intermediate (zone is >= its lower track)', () =>
    expect(z(p40)).toBe('low-intermediate'));
  it('just under the 75th → low-intermediate', () => expect(z(p75 - 0.1)).toBe('low-intermediate'));
  it('exactly the 75th → high-intermediate', () => expect(z(p75)).toBe('high-intermediate'));
  it('just under the 95th → high-intermediate', () => expect(z(p95 - 0.1)).toBe('high-intermediate'));
  it('exactly the 95th → high', () => expect(z(p95)).toBe('high'));
  it('well above the 95th → high', () => expect(z(p95 + 5)).toBe('high'));
  it('reports the interpolated tracks it used', () => {
    const r = bhutaniZone(48, p75, 38, BHUTANI);
    expect(r.p40).toBeCloseTo(p40, 6);
    expect(r.p75).toBeCloseTo(p75, 6);
    expect(r.p95).toBeCloseTo(p95, 6);
    expect(r.approximate).toBe(true);
  });
});

describe('Bhutani zone — near-boundary (digitization tolerance)', () => {
  const tol = BHUTANI.toleranceMgDl;
  const at = (h, p) => BHUTANI.percentiles[p].find((r) => r.age === h).threshold;
  const p75 = at(48, 'p75');
  const p95 = at(48, 'p95');

  it('the file ships an explicit tolerance', () => expect(tol).toBe(0.3));
  it('exactly tolerance below the 75th → near boundary', () => {
    const r = bhutaniZone(48, p75 - tol, 38, BHUTANI);
    expect(r.nearBoundary).toBe(true);
    expect(r.zone).toBe('low-intermediate');
  });
  /* The flag drives "consider the next higher zone", so it must fire only on
     the BELOW side. Just ABOVE a track the reported zone is already the higher
     one, and the >=95th zone has no higher zone to escalate to. */
  it('exactly tolerance ABOVE the 75th → NOT near boundary (already the higher zone)', () => {
    const r = bhutaniZone(48, p75 + tol, 38, BHUTANI);
    expect(r.nearBoundary).toBe(false);
    expect(r.zone).toBe('high-intermediate');
  });
  it('exactly ON the 75th → NOT near boundary (reported as the higher zone)', () => {
    expect(bhutaniZone(48, p75, 38, BHUTANI).nearBoundary).toBe(false);
  });
  it('just above the 95th → NOT near boundary (no higher zone exists)', () => {
    const r = bhutaniZone(48, p95 + 0.2, 38, BHUTANI);
    expect(r.zone).toBe('high');
    expect(r.nearBoundary).toBe(false);
  });
  it('far above every track → NOT near boundary', () => {
    expect(bhutaniZone(48, p95 + 8, 38, BHUTANI).nearBoundary).toBe(false);
  });
  it('exactly tolerance below the 95th → near boundary, high-intermediate', () => {
    const r = bhutaniZone(48, p95 - tol, 38, BHUTANI);
    expect(r.nearBoundary).toBe(true);
    expect(r.zone).toBe('high-intermediate');
  });
  it('just outside the tolerance → not near boundary', () => {
    expect(bhutaniZone(48, p75 - tol - 0.05, 38, BHUTANI).nearBoundary).toBe(false);
  });
  it('a TSB mid-band is not near boundary', () => {
    const mid = (at(48, 'p40') + p75) / 2;
    expect(bhutaniZone(48, mid, 38, BHUTANI).nearBoundary).toBe(false);
  });
});

describe('Bhutani zone — interpolation between the 4 h grid points', () => {
  it('50 h sits half-way between the shipped 48 h and 52 h 95th values', () => {
    const a = BHUTANI.percentiles.p95.find((r) => r.age === 48).threshold;
    const b = BHUTANI.percentiles.p95.find((r) => r.age === 52).threshold;
    expect(bhutaniZone(50, 10, 38, BHUTANI).p95).toBeCloseTo((a + b) / 2, 6);
  });
  it('a TSB on the interpolated 95th at 50 h is the high zone', () => {
    const p95at50 = bhutaniZone(50, 10, 38, BHUTANI).p95;
    expect(bhutaniZone(50, p95at50, 38, BHUTANI).zone).toBe('high');
  });
});

/* ================================================================
   AAP 2022 Figure 7 post-discharge follow-up — bili.js followUpBand()
   Bands come from data/bili-aap2022-followup.json (Kemper AR et al.
   Pediatrics 2022;150:e2022058859, Fig 7 + KAS 24).
   ================================================================ */
describe('AAP 2022 Fig 7 follow-up bands', () => {
  const bands = AAP_FOLLOWUP.postdischargeFollowUp.bands;
  const label = (m) => { const b = aapFollowUpBand(m, bands); return b && b.bandLabel; };

  it('margin 0 (TSB at the phototherapy threshold) → no band, Fig 7 does not apply', () => {
    expect(aapFollowUpBand(0, bands)).toBeNull();
  });
  it('negative margin (above the threshold) → no band', () => {
    expect(aapFollowUpBand(-3, bands)).toBeNull();
  });
  it('0.1 → first band', () => expect(label(0.1)).toBe('0.1-1.9 mg/dL'));
  it('1.9 → first band (upper edge)', () => expect(label(1.9)).toBe('0.1-1.9 mg/dL'));
  it('2.0 → second band (lower edge)', () => expect(label(2.0)).toBe('2.0-3.4 mg/dL'));
  it('3.4 → second band (upper edge)', () => expect(label(3.4)).toBe('2.0-3.4 mg/dL'));
  it('3.5 → third band', () => expect(label(3.5)).toBe('3.5-5.4 mg/dL'));
  it('5.4 / 5.5 straddle the third and fourth bands', () => {
    expect(label(5.4)).toBe('3.5-5.4 mg/dL');
    expect(label(5.5)).toBe('5.5-6.9 mg/dL');
  });
  it('6.9 / 7.0 straddle the fourth and the open-ended top band', () => {
    expect(label(6.9)).toBe('5.5-6.9 mg/dL');
    expect(label(7.0)).toBe('>=7.0 mg/dL');
  });
  it('a very large margin stays in the open-ended top band', () => {
    expect(label(40)).toBe('>=7.0 mg/dL');
  });
  it('rounds to the guideline’s own 0.1 mg/dL reporting grid', () => {
    expect(label(1.94)).toBe('0.1-1.9 mg/dL');
    expect(label(1.96)).toBe('2.0-3.4 mg/dL');
  });
  it('a positive margin under the reporting grid falls in the tightest band', () => {
    expect(label(0.04)).toBe('0.1-1.9 mg/dL');
  });
  it('missing band data → null rather than a guessed interval', () => {
    expect(aapFollowUpBand(3, null)).toBeNull();
    expect(aapFollowUpBand(3, [])).toBeNull();
  });
  it('bands are contiguous and non-overlapping on the 0.1 grid', () => {
    for (let i = 0; i < bands.length - 1; i++) {
      expect(Math.round((bands[i].maxMgDl + 0.1) * 10) / 10).toBe(bands[i + 1].minMgDl);
    }
    expect(bands[bands.length - 1].maxMgDl).toBeNull();
  });
});

describe('AAP 2022 Fig 7 sub-row resolution', () => {
  const bands = AAP_FOLLOWUP.postdischargeFollowUp.bands;
  const first = aapFollowUpBand(1.0, bands);

  it('the 0.1-1.9 band resolves on age: <24 h picks the delay-discharge row', () => {
    const rows = aapFollowUpSubrows(first, 12);
    expect(rows).toHaveLength(1);
    expect(rows[0].condition).toBe('Age <24 hours');
    expect(rows[0].recommendation).toMatch(/Delay discharge/);
  });
  it('the 0.1-1.9 band at exactly 24 h picks the >=24 h row with its 3 options', () => {
    const rows = aapFollowUpSubrows(first, 24);
    expect(rows).toHaveLength(1);
    expect(rows[0].condition).toBe('Age >=24 hours');
    expect(rows[0].options).toHaveLength(3);
  });
  it('a band with one age-agnostic row returns it regardless of age', () => {
    const b = aapFollowUpBand(3.0, bands);
    expect(aapFollowUpSubrows(b, 12)).toHaveLength(1);
    expect(aapFollowUpSubrows(b, 90)).toHaveLength(1);
    expect(aapFollowUpSubrows(b, 90)[0].recommendation).toBe('TSB or TcB in 4 to 24 hours');
  });
  it('discharge-timing rows are both returned — the page has no discharge time', () => {
    const b = aapFollowUpBand(6.0, bands);
    const rows = aapFollowUpSubrows(b, 48);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.condition)).toEqual(['Discharging <72 hours', 'Discharging >=72 hours']);
  });
});

describe('Bili — risk classification', () => {
  // 38 wk no-risk thresholds at 48 hr per AAP 2022:
  // photo=15.4, exch (some higher number from data)
  it('TSB above exchange → above-exchange', () => {
    expect(biliClassify(25, 15.4, 20)).toBe('above-exchange');
  });
  it('TSB above photo, below exch → above-photo', () => {
    expect(biliClassify(17, 15.4, 20)).toBe('above-photo');
  });
  it('TSB at exchange threshold (boundary) → above-exchange', () => {
    expect(biliClassify(20, 15.4, 20)).toBe('above-exchange');
  });
  it('TSB at photo threshold (boundary) → above-photo', () => {
    expect(biliClassify(15.4, 15.4, 20)).toBe('above-photo');
  });
  it('TSB ≥ 0.85×photo (boundary) → approaching', () => {
    // 0.85 × 15.4 = 13.09
    expect(biliClassify(13.1, 15.4, 20)).toBe('approaching');
  });
  it('TSB < 0.85×photo → low', () => {
    expect(biliClassify(10, 15.4, 20)).toBe('low');
  });
  it('full pipeline 38 wk no-risk @ 48 hr, TSB 16 → above-photo', () => {
    const c = biliCurves(BILI_DATA, '38wk', false);
    const photoT = biliInterpolateThreshold(c.photo, 48);
    const exchT  = biliInterpolateThreshold(c.exch,  48);
    expect(biliClassify(16, photoT, exchT)).toBe('above-photo');
  });
  it('full pipeline 35 wk WITH risk @ 24 hr, TSB 8 → above-photo', () => {
    const c = biliCurves(BILI_DATA, '35wk', true);
    const photoT = biliInterpolateThreshold(c.photo, 24);
    const exchT  = biliInterpolateThreshold(c.exch,  24);
    expect(biliClassify(8, photoT, exchT)).toBe('above-photo');
  });
});


/* ================================================================
   16. LMS percentile / Z-score (WHO, CDC, Fenton 2025)
   ================================================================ */
describe('LMS — JSON data shape sanity', () => {
  it('WHO data has weight/length/HC for both sexes', () => {
    expect(WHO_DATA.weightForAge).toHaveProperty('male');
    expect(WHO_DATA.weightForAge).toHaveProperty('female');
    expect(WHO_DATA.lengthForAge.male.length).toBeGreaterThan(0);
    expect(WHO_DATA.headCircForAge.female.length).toBeGreaterThan(0);
  });
  it('WHO LMS row has L, M, S, age', () => {
    const row = WHO_DATA.weightForAge.male[0];
    ['age', 'L', 'M', 'S'].forEach((k) => expect(row).toHaveProperty(k));
  });
  it('CDC data has weight/stature/bmi', () => {
    expect(CDC_DATA).toHaveProperty('weightForAge');
    expect(CDC_DATA).toHaveProperty('statureForAge');
    expect(CDC_DATA).toHaveProperty('bmiForAge');
  });
  it('Fenton 2025 has weightForGA/lengthForGA/headCircForGA', () => {
    expect(FENTON_DATA).toHaveProperty('weightForGA');
    expect(FENTON_DATA).toHaveProperty('lengthForGA');
    expect(FENTON_DATA).toHaveProperty('headCircForGA');
  });
});

describe('LMS — normCDF reference values', () => {
  it('z=0 → 0.5', () => expect(lmsNormCDF(0)).toBeCloseTo(0.5, 5));
  it('z=1 → ~0.8413', () => expect(lmsNormCDF(1)).toBeCloseTo(0.8413, 3));
  it('z=-1 → ~0.1587', () => expect(lmsNormCDF(-1)).toBeCloseTo(0.1587, 3));
  it('z=1.96 → ~0.975', () => expect(lmsNormCDF(1.96)).toBeCloseTo(0.975, 2));
  it('z=-1.96 → ~0.025', () => expect(lmsNormCDF(-1.96)).toBeCloseTo(0.025, 2));
  it('z<-6 → 0', () => expect(lmsNormCDF(-7)).toBe(0));
  it('z>6 → 1', () => expect(lmsNormCDF(7)).toBe(1));
});

describe('LMS — Z formula at known reference points', () => {
  it('value=M → z=0 (50th %ile)', () => {
    const row = WHO_DATA.weightForAge.male[0]; // age 0
    expect(lmsZScore(row.M, row.L, row.M, row.S)).toBeCloseTo(0, 5);
  });
  it('formula matches manual computation: ((value/M)^L − 1)/(L·S)', () => {
    const row = WHO_DATA.weightForAge.male[0];
    const v = row.M * 1.1;
    const expected = (Math.pow(v / row.M, row.L) - 1) / (row.L * row.S);
    expect(lmsZScore(v, row.L, row.M, row.S)).toBeCloseTo(expected, 8);
  });
  it('L≈0 path uses log form', () => {
    // synthetic LMS with L=0
    const z = lmsZScore(2, 0, 1, 0.5);
    // z = ln(2/1) / 0.5 ≈ 1.3863
    expect(z).toBeCloseTo(Math.log(2) / 0.5, 8);
  });
  it('invalid: M≤0 → null', () => expect(lmsZScore(1, 0.3, 0, 0.1)).toBeNull());
  it('invalid: S≤0 → null', () => expect(lmsZScore(1, 0.3, 1, 0)).toBeNull());
  it('invalid: value≤0 → null', () => expect(lmsZScore(0, 0.3, 1, 0.1)).toBeNull());
});

describe('LMS — round-trip valueFromZ ↔ zScore', () => {
  it('z→value→z reproduces z (WHO weight/age 6 mo male)', () => {
    const row = WHO_DATA.weightForAge.male.find((r) => r.age === 6);
    const v = lmsValueFromZ(1.5, row.L, row.M, row.S);
    expect(lmsZScore(v, row.L, row.M, row.S)).toBeCloseTo(1.5, 5);
  });
  it('z=1.881 corresponds to ~97th percentile (CDF check)', () => {
    expect(lmsNormCDF(1.881)).toBeCloseTo(0.97, 2);
  });
  it('z=-1.881 corresponds to ~3rd percentile', () => {
    expect(lmsNormCDF(-1.881)).toBeCloseTo(0.03, 2);
  });
});

describe('LMS — full calculate() pipeline', () => {
  it('50th %ile baby (value=M) at WHO age 0 male → z≈0, p≈50', () => {
    const row = WHO_DATA.weightForAge.male[0];
    const r = lmsCalculate(WHO_DATA.weightForAge.male, 0, row.M);
    expect(r.z).toBeCloseTo(0, 1);
    expect(r.percentile).toBeCloseTo(50, 0);
  });
  it('97th %ile baby gives z≈+1.88', () => {
    const row = WHO_DATA.weightForAge.male[0];
    const v = lmsValueFromZ(1.881, row.L, row.M, row.S);
    const r = lmsCalculate(WHO_DATA.weightForAge.male, 0, v);
    expect(r.z).toBeCloseTo(1.88, 1);
    expect(r.percentile).toBeGreaterThan(96);
    expect(r.percentile).toBeLessThan(98);
  });
  it('3rd %ile baby gives z≈-1.88', () => {
    const row = WHO_DATA.weightForAge.male[0];
    const v = lmsValueFromZ(-1.881, row.L, row.M, row.S);
    const r = lmsCalculate(WHO_DATA.weightForAge.male, 0, v);
    expect(r.z).toBeCloseTo(-1.88, 1);
    expect(r.percentile).toBeLessThan(4);
    expect(r.percentile).toBeGreaterThan(2);
  });
  it('extreme z clamped to ±5', () => {
    const row = WHO_DATA.weightForAge.male[0];
    // Very tiny weight → very negative z, clamped at -5
    const r = lmsCalculate(WHO_DATA.weightForAge.male, 0, 0.001);
    expect(r.z).toBe(-5);
  });
  it('age below first row clamps to first row (no extrapolation)', () => {
    const first = WHO_DATA.weightForAge.male[0];
    const lms = lmsInterpolate(WHO_DATA.weightForAge.male, -1);
    expect(lms.M).toBe(first.M);
  });
  it('age above last row clamps to last row', () => {
    const arr = WHO_DATA.weightForAge.male;
    const last = arr[arr.length - 1];
    const lms = lmsInterpolate(arr, last.age + 100);
    expect(lms.M).toBe(last.M);
  });
  it('CDC: 24 mo male weight=12.74 (M value) → z≈0', () => {
    const r = lmsCalculate(CDC_DATA.weightForAge.male, 24, 12.74);
    expect(r.z).toBeCloseTo(0, 1);
  });
  it('Fenton: 24 wk male weight=M (0.65 kg) → z≈0', () => {
    const row = FENTON_DATA.weightForGA.male.find((r) => r.age === 24);
    const r = lmsCalculate(FENTON_DATA.weightForGA.male, 24, row.M);
    expect(r.z).toBeCloseTo(0, 1);
    expect(r.percentile).toBeCloseTo(50, 0);
  });
});


/* ================================================================
   17. Gestational Age math
   ================================================================ */
describe('GA — date math primitives', () => {
  it('daysBetween: same date → 0', () => {
    const d = new Date('2024-01-01T00:00:00');
    expect(gaDaysBetween(d, d)).toBe(0);
  });
  it('daysBetween: 7 days', () => {
    expect(gaDaysBetween(new Date('2024-01-01T00:00:00'), new Date('2024-01-08T00:00:00'))).toBe(7);
  });
  it('addDays: +280', () => {
    const lmp = new Date('2024-01-01T00:00:00');
    const edd = gaAddDays(lmp, 280);
    expect(gaDaysBetween(lmp, edd)).toBe(280);
  });
  it('addDays does not mutate input', () => {
    const lmp = new Date('2024-01-01T00:00:00');
    const before = lmp.getTime();
    gaAddDays(lmp, 100);
    expect(lmp.getTime()).toBe(before);
  });
});

describe('GA — EDD ↔ LMP (Naegele 280 d)', () => {
  it('EDD = LMP + 280', () => {
    const lmp = new Date('2024-01-01T00:00:00');
    const edd = gaEddFromLmp(lmp);
    expect(gaDaysBetween(lmp, edd)).toBe(280);
  });
  it('LMP = EDD − 280', () => {
    const edd = new Date('2024-10-08T00:00:00'); // 280 d after 2024-01-01
    const lmp = gaLmpFromEdd(edd);
    expect(gaDaysBetween(lmp, edd)).toBe(280);
  });
  it('round-trip lmp → edd → lmp preserves date', () => {
    const lmp = new Date('2024-03-15T00:00:00');
    expect(gaLmpFromEdd(gaEddFromLmp(lmp)).getTime()).toBe(lmp.getTime());
  });
});

describe('GA — term status thresholds', () => {
  // Source: 24w preterm, 37w early term boundary, 40w full term, 42w post-term
  it('24 wk (168 d) → Preterm', () => expect(gaTermStatus(168)).toBe('Preterm'));
  it('36 6/7 (258 d) → Preterm (just below 259)', () => expect(gaTermStatus(258)).toBe('Preterm'));
  it('37 0/7 (259 d) → Early term (boundary)', () => expect(gaTermStatus(259)).toBe('Early term'));
  it('38 6/7 (272 d) → Early term', () => expect(gaTermStatus(272)).toBe('Early term'));
  it('39 0/7 (273 d) → Full term (ACOG)', () => expect(gaTermStatus(273)).toBe('Full term'));
  it('40 0/7 (280 d) → Full term', () => expect(gaTermStatus(280)).toBe('Full term'));
  it('40 6/7 (286 d) → Full term', () => expect(gaTermStatus(286)).toBe('Full term'));
  it('41 0/7 (287 d) → Late term', () => expect(gaTermStatus(287)).toBe('Late term'));
  it('41 6/7 (293 d) → Late term', () => expect(gaTermStatus(293)).toBe('Late term'));
  it('42 0/7 (294 d) → Post-term', () => expect(gaTermStatus(294)).toBe('Post-term'));
  it('43 0/7 (301 d) → Post-term', () => expect(gaTermStatus(301)).toBe('Post-term'));
});

describe('GA — corrected age (preterm)', () => {
  // 24-week preemie born today → corrected age starts very negative
  it('24 wk preemie at 1 month chrono → still negative corrected', () => {
    const ga = 24 * 7;       // 168 d
    const chron = 30;
    // correction = 280 − 168 = 112; corrected = 30 − 112 = −82 (not yet term)
    expect(gaCorrectedDays(ga, chron)).toBe(-82);
  });
  it('40 wk term: correction is 0', () => {
    expect(gaCorrectedDays(280, 100)).toBe(100);
  });
  it('28 wk preemie at 100 d chrono → corrected = 100 − 84 = 16 d', () => {
    expect(gaCorrectedDays(28 * 7, 100)).toBe(16);
  });
  it('post-term 42 wk → "negative correction" not used in source guard, math still consistent', () => {
    // gaAtBirthDays = 294, correction = 280 − 294 = -14;
    // source only invokes correction when gaAtBirth < 259 (preterm), but
    // pure math here just returns chron - correction
    expect(gaCorrectedDays(294, 100)).toBe(114);
  });
});

describe('GA — trimesters', () => {
  it('day 0 → 1st', () => expect(gaTrimester(0)).toBe('1st'));
  it('day 97 → 1st (just below boundary)', () => expect(gaTrimester(97)).toBe('1st'));
  it('day 98 → 2nd (boundary)', () => expect(gaTrimester(98)).toBe('2nd'));
  it('day 195 → 2nd', () => expect(gaTrimester(195)).toBe('2nd'));
  it('day 196 → 3rd (boundary)', () => expect(gaTrimester(196)).toBe('3rd'));
  it('day 280 → 3rd (term)', () => expect(gaTrimester(280)).toBe('3rd'));
});


/* ================================================================
   18. Catch-up vaccine intervals (CDSI antigens)
   ================================================================ */
describe('CDSI — JSON data shape sanity', () => {
  it('antigens is a non-empty array', () => {
    expect(Array.isArray(CDSI_DATA.antigens)).toBe(true);
    expect(CDSI_DATA.antigens.length).toBeGreaterThan(0);
  });
  it('every antigen has id, totalDoses, minAges, minIntervals', () => {
    CDSI_DATA.antigens.forEach((a) => {
      ['id', 'totalDoses', 'minAges', 'minIntervals'].forEach((k) => expect(a).toHaveProperty(k));
    });
  });
});

describe('CDSI — antigen lookup', () => {
  it('finds DTaP', () => {
    const a = cdsiAntigen(CDSI_DATA, 'dtap');
    expect(a).not.toBeNull();
    expect(a.totalDoses).toBe(5);
    // Per CDSI: minAges 6 wk, 10 wk, 14 wk, 12 mo, 4 yr
    expect(a.minAges).toEqual([42, 70, 98, 365, 1461]);
    expect(a.minIntervals).toEqual([28, 28, 180, 180]);
  });
  it('finds MMR', () => {
    const a = cdsiAntigen(CDSI_DATA, 'mmr');
    expect(a.totalDoses).toBe(2);
    // Min age dose 1 = 12 mo (365 d); dose 2 = 4 yr (1461 d); min interval 28 d
    expect(a.minAges).toEqual([365, 1461]);
    expect(a.minIntervals).toEqual([28]);
  });
  it('finds HepB', () => {
    const a = cdsiAntigen(CDSI_DATA, 'hepb');
    expect(a.totalDoses).toBe(3);
    // Min age dose 1 = 0; dose 2 ≥ 4 wk; dose 3 ≥ 24 wk = 168 d
    expect(a.minAges).toEqual([0, 28, 168]);
  });
  it('unknown id → null', () => {
    expect(cdsiAntigen(CDSI_DATA, 'no-such-vaccine')).toBeNull();
  });
});

describe('CDSI — earliest dose date enforcement', () => {
  const dob = new Date('2024-01-01T00:00:00');
  const dtap = cdsiAntigen(CDSI_DATA, 'dtap');
  const mmr  = cdsiAntigen(CDSI_DATA, 'mmr');
  const hepb = cdsiAntigen(CDSI_DATA, 'hepb');

  it('DTaP dose 1 earliest = DOB + 42 d', () => {
    const d = cdsiEarliestDoseDate(dtap, 1, dob, null);
    expect(gaDaysBetween(dob, d)).toBe(42);
  });
  it('DTaP dose 2 = max(dob+70, dose1+28)', () => {
    // Dose 1 given at dob+42 → interval 28 → 70; minAge 70 → tie
    const dose1 = gaAddDays(dob, 42);
    const d = cdsiEarliestDoseDate(dtap, 2, dob, dose1);
    expect(gaDaysBetween(dob, d)).toBe(70);
  });
  it('DTaP dose 2 with late dose 1 enforces interval', () => {
    // Dose 1 given at dob+100 → interval-floor 100+28=128 > minAge 70
    const dose1 = gaAddDays(dob, 100);
    const d = cdsiEarliestDoseDate(dtap, 2, dob, dose1);
    expect(gaDaysBetween(dob, d)).toBe(128);
  });
  it('MMR dose 1 earliest = DOB + 365 d', () => {
    const d = cdsiEarliestDoseDate(mmr, 1, dob, null);
    expect(gaDaysBetween(dob, d)).toBe(365);
  });
  it('MMR dose 2 = max(dob+1461, dose1+28)', () => {
    const dose1 = gaAddDays(dob, 365);
    const d = cdsiEarliestDoseDate(mmr, 2, dob, dose1);
    // 365+28=393 vs minAge 1461 → 1461 wins
    expect(gaDaysBetween(dob, d)).toBe(1461);
  });
  it('HepB dose 3 earliest = DOB + 168 d (24 wk)', () => {
    const dose2 = gaAddDays(dob, 56); // dose 2 at 8 wk
    const d = cdsiEarliestDoseDate(hepb, 3, dob, dose2);
    // interval-floor 56+56=112 vs minAge 168 → 168
    expect(gaDaysBetween(dob, d)).toBe(168);
  });
  it('HepB dose 2 minimum interval 4 wk after dose 1', () => {
    const dose1 = gaAddDays(dob, 0);
    const d = cdsiEarliestDoseDate(hepb, 2, dob, dose1);
    expect(gaDaysBetween(dob, d)).toBe(28);
  });
  it('out-of-range dose → null', () => {
    expect(cdsiEarliestDoseDate(mmr, 3, dob, null)).toBeNull();
    expect(cdsiEarliestDoseDate(mmr, 0, dob, null)).toBeNull();
  });
});

describe('Catch-up engine — UMD plan computation', () => {
  it('engine module exposes expected public API', () => {
    expect(CATCHUP_ENGINE).toHaveProperty('computeCatchupPlan');
    expect(CATCHUP_ENGINE).toHaveProperty('SERIES');
    expect(Array.isArray(CATCHUP_ENGINE.SERIES)).toBe(true);
  });
  it('newborn day 1 with no doses: HepB is due, MMR is not yet due', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01',
      todayISO: '2024-01-02',
      receivedByVaccine: {},
    });
    const hepb = out.plan.find((p) => p.vaccine.id === 'hepb');
    const mmr  = out.plan.find((p) => p.vaccine.id === 'mmr');
    expect(hepb.status).toBe('due');
    // MMR min age 365 → at day 1 not eligible; engine omits not-yet-due series
    expect(mmr).toBeUndefined();
  });
  it('15-month-old fully unvaccinated: MMR due', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01',
      todayISO: '2024-04-15', // ~15 months
      receivedByVaccine: {},
    });
    const mmr = out.plan.find((p) => p.vaccine.id === 'mmr');
    expect(mmr.status).toBe('due');
    expect(mmr.dosesNeeded).toBe(2);
  });
  it('rotavirus past max first-dose age → aged-out', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01',
      todayISO: '2024-08-01', // ~7 months: past 14 wk 6 d
      receivedByVaccine: {},
    });
    const rv = out.plan.find((p) => p.vaccine.id === 'rv');
    expect(rv.status).toBe('aged-out');
  });
  it('all 5 DTaP doses given → complete', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2018-01-01',
      todayISO: '2024-01-01',
      receivedByVaccine: { dtap: 5 },
    });
    const dtap = out.plan.find((p) => p.vaccine.id === 'dtap');
    expect(dtap.status).toBe('complete');
    expect(dtap.dosesNeeded).toBe(0);
  });
  it('throws if today before DOB', () => {
    expect(() => CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-06-01', todayISO: '2024-01-01', receivedByVaccine: {},
    })).toThrow();
  });
});


/* ================================================================
   18b. Catch-up engine — dose-DATE aware rules (issues #39/#40/#41)
   Each case is a rule the count-only engine could not evaluate.
   ================================================================ */
describe('Catch-up engine — age-at-dose rules (Hib)', () => {
  const find = (out, id) => out.plan.find((p) => p.vaccine.id === id);

  it('15-mo-old, one Hib dose at 16 mo is impossible; dose at 13 mo → 1 more needed', () => {
    // Reviewer scenario: 15-month-old with a single Hib dose.
    // Dose at 13 mo (12-14 mo window) still requires a booster ≥8 wk later.
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-04-01', // ~15 mo
      doseDatesByVaccine: { hib: ['2025-02-01'] },  // ~13 mo
    });
    const hib = find(out, 'hib');
    expect(hib.status).toBe('due');
    expect(hib.dosesNeeded).toBe(1);
    expect(hib.ruleNote).toMatch(/12-14 months/);
  });

  it('one Hib dose given at ≥15 mo → series complete, no further dose', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-08-01', // ~19 mo
      doseDatesByVaccine: { hib: ['2025-05-01'] },  // ~16 mo
    });
    const hib = find(out, 'hib');
    expect(hib.status).toBe('complete');
    expect(hib.dosesNeeded).toBe(0);
    expect(hib.ruleNote).toMatch(/15 months or older/);
  });

  it('one Hib dose given before 12 mo, now 18 mo → 1 more needed', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-07-01', // ~18 mo
      doseDatesByVaccine: { hib: ['2024-04-01'] },  // ~3 mo
    });
    const hib = find(out, 'hib');
    expect(hib.status).toBe('due');
    expect(hib.dosesNeeded).toBe(1);
    expect(hib.ruleNote).toMatch(/before 12 months/);
  });

  it('count-only Hib history at 15 mo is flagged unresolved, not silently guessed', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-04-01',
      receivedByVaccine: { hib: 1 },
    });
    expect(out.unresolved.some((u) => u.vaccineId === 'hib')).toBe(true);
  });
});

/* The Hib and PCV booster matrix. What decides the total is how many doses
   fell BEFORE the 1st birthday and how many at or after it — not the raw dose
   count and not the current age. Getting this wrong either demands an
   unnecessary injection or calls an incomplete series complete. */
describe('Catch-up engine — Hib booster matrix', () => {
  const DOB = '2022-01-01';
  const hib = (todayISO, dates) => CATCHUP_ENGINE.computeCatchupPlan({
    dobISO: DOB, todayISO,
    ...(dates ? { doseDatesByVaccine: { hib: dates } } : { receivedByVaccine: {} }),
  }).plan.find((p) => p.vaccine.id === 'hib');

  it('3 doses before 12 mo plus a booster at 13 mo is the complete routine series', () => {
    const p = hib('2024-01-01', ['2022-03-01', '2022-05-01', '2022-07-01', '2023-02-15']);
    expect(p.status).toBe('complete');
    expect(p.targetDoses).toBe(4);
  });

  it('3 doses all before 12 mo and no booster still needs the 4th', () => {
    const p = hib('2024-01-01', ['2022-03-01', '2022-05-01', '2022-07-01']);
    expect(p.dosesNeeded).toBe(1);
    expect(p.targetDoses).toBe(4);
  });

  it('a single late-start dose at 13 mo needs a second: total 2', () => {
    const p = hib('2024-01-01', ['2023-02-15']);
    expect(p.dosesNeeded).toBe(1);
    expect(p.targetDoses).toBe(2);
  });

  it('a single dose at 16 mo completes the series', () => {
    const p = hib('2024-01-01', ['2023-05-15']);
    expect(p.status).toBe('complete');
    expect(p.targetDoses).toBe(1);
  });

  it('unvaccinated at 20 mo needs 1 dose; unvaccinated at 13 mo needs 2', () => {
    expect(hib('2023-09-01', null).targetDoses).toBe(1);
    expect(hib('2023-02-01', null).targetDoses).toBe(2);
  });

  it('2 doses before 12 mo needs one final dose: total 3', () => {
    const p = hib('2023-09-01', ['2022-03-01', '2022-05-01']);
    expect(p.targetDoses).toBe(3);
    expect(p.dosesNeeded).toBe(1);
  });
});

describe('Catch-up engine — PCV booster matrix', () => {
  const DOB = '2022-01-01';
  const pcv = (todayISO, dates) => CATCHUP_ENGINE.computeCatchupPlan({
    dobISO: DOB, todayISO,
    ...(dates ? { doseDatesByVaccine: { pcv: dates } } : { receivedByVaccine: {} }),
  }).plan.find((p) => p.vaccine.id === 'pcv');

  it('3 doses before 12 mo plus a 4th at 14 mo is complete', () => {
    const p = pcv('2024-06-01', ['2022-03-01', '2022-05-01', '2022-07-01', '2023-03-01']);
    expect(p.status).toBe('complete');
    expect(p.targetDoses).toBe(4);
  });

  it('3 doses before 12 mo with no 4th needs it — the only case that requires a 4th', () => {
    const p = pcv('2024-06-01', ['2022-03-01', '2022-05-01', '2022-07-01']);
    expect(p.dosesNeeded).toBe(1);
    expect(p.ruleNote).toMatch(/only circumstance that requires a 4th dose/);
  });

  it('a single late-start dose at 14 mo needs a second: total 2', () => {
    const p = pcv('2024-06-01', ['2023-03-01']);
    expect(p.targetDoses).toBe(2);
    expect(p.dosesNeeded).toBe(1);
  });

  it('unvaccinated at 30 mo needs 1 dose; unvaccinated at 14 mo needs 2', () => {
    expect(pcv('2024-06-01', null).targetDoses).toBe(1);
    expect(pcv('2023-03-01', null).targetDoses).toBe(2);
  });
});

describe('Catch-up engine — MenACWY booster (#40)', () => {
  const find = (out, id) => out.plan.find((p) => p.vaccine.id === id);

  it('only dose given at ≥16 yr → complete, NO booster', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2008-01-01', todayISO: '2025-01-01',       // 17 yr
      doseDatesByVaccine: { menacwy: ['2024-06-01'] },    // 16.4 yr
    });
    const m = find(out, 'menacwy');
    expect(m.status).toBe('complete');
    expect(m.dosesNeeded).toBe(0);
    expect(m.ruleNote).toMatch(/no booster/i);
  });

  it('only dose given at 11 yr → booster still due', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2008-01-01', todayISO: '2025-01-01',
      doseDatesByVaccine: { menacwy: ['2019-06-01'] },    // 11.4 yr
    });
    const m = find(out, 'menacwy');
    expect(m.status).toBe('due');
    expect(m.dosesNeeded).toBe(1);
  });

  it('undated dose at age 17 → unresolved rather than a wrong booster claim', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2008-01-01', todayISO: '2025-01-01',
      receivedByVaccine: { menacwy: 1 },
    });
    expect(out.unresolved.some((u) => u.vaccineId === 'menacwy')).toBe(true);
  });

  it('unvaccinated at ≥16 yr → single dose completes the routine series', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2008-01-01', todayISO: '2025-01-01', receivedByVaccine: {},
    });
    const m = find(out, 'menacwy');
    expect(m.status).toBe('due');
    expect(m.dosesNeeded).toBe(1);
  });
});

describe('Catch-up engine — HPV dose count is set by age at dose 1', () => {
  const find = (out, id) => out.plan.find((p) => p.vaccine.id === id);

  it('dose 1 before the 15th birthday → 2-dose series even though the child is now 16', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2009-01-01', todayISO: '2025-06-01',    // 16.4 yr
      doseDatesByVaccine: { hpv: ['2022-01-01'] },     // 13 yr
    });
    const h = find(out, 'hpv');
    expect(h.targetDoses).toBe(2);
    expect(h.dosesNeeded).toBe(1);
  });

  it('dose 1 at/after the 15th birthday → 3-dose series', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2009-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { hpv: ['2024-06-01'] },     // 15.4 yr
    });
    const h = find(out, 'hpv');
    expect(h.targetDoses).toBe(3);
    expect(h.dosesNeeded).toBe(2);
  });

  it('immunocompromising condition forces 3 doses regardless of age at dose 1', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2009-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { hpv: ['2022-01-01'] },
      conditions: ['immunocompromised'],
    });
    expect(find(out, 'hpv').targetDoses).toBe(3);
  });
});

describe('Catch-up engine — DTaP/IPV final-dose rules', () => {
  const find = (out, id) => out.plan.find((p) => p.vaccine.id === id);

  it('DTaP dose 4 at ≥4 yr and ≥6 mo after dose 3 → no dose 5', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2019-01-01', todayISO: '2025-01-01',
      doseDatesByVaccine: { dtap: ['2019-03-01', '2019-05-01', '2019-07-01', '2023-02-01'] },
    });
    const d = find(out, 'dtap');
    expect(d.status).toBe('complete');
    expect(d.ruleNote).toMatch(/dose 5 is not needed/);
  });

  it('DTaP dose 4 at 18 months does NOT complete the series once the child is 5', () => {
    // The dangerous direction: inferring completion from the CURRENT age would
    // tell the clinician to skip a needed dose. Dose 4 is routinely given at
    // 15-18 months, so this is the common case, not an edge case.
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2019-01-01', todayISO: '2024-06-01',
      doseDatesByVaccine: { dtap: ['2019-03-01', '2019-05-01', '2019-07-01', '2020-07-01'] },
    });
    const d = out.plan.find((p) => p.vaccine.id === 'dtap');
    expect(d.status).toBe('due');
    expect(d.dosesNeeded).toBe(1);
    expect(d.targetDoses).toBe(5);
    expect(d.ruleNote).toMatch(/Dose 5 is still needed/);
  });

  it('IPV dose 3 at 9 months does NOT complete the series once the child is 5', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2019-01-01', todayISO: '2024-06-01',
      doseDatesByVaccine: { ipv: ['2019-03-01', '2019-05-01', '2019-10-01'] },
    });
    const p = out.plan.find((x) => x.vaccine.id === 'ipv');
    expect(p.status).toBe('due');
    expect(p.dosesNeeded).toBe(1);
  });

  it('undated 4-dose DTaP history in a 5-year-old defaults to needing dose 5, flagged unresolved', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2019-01-01', todayISO: '2024-06-01',
      receivedByVaccine: { dtap: 4 },
    });
    const d = out.plan.find((p) => p.vaccine.id === 'dtap');
    expect(d.dosesNeeded).toBe(1);
    expect(out.unresolved.some((u) => u.vaccineId === 'dtap')).toBe(true);
  });

  it('IPV dose 3 at ≥4 yr and ≥6 mo after dose 2 → no dose 4', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2019-01-01', todayISO: '2025-01-01',
      doseDatesByVaccine: { ipv: ['2019-03-01', '2019-05-01', '2023-06-01'] },
    });
    const p = find(out, 'ipv');
    expect(p.status).toBe('complete');
    expect(p.ruleNote).toMatch(/dose 4 is not needed/);
  });
});

describe('Catch-up engine — invalid doses do not count', () => {
  it('MMR given before the 1st birthday is rejected and must be repeated', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { mmr: ['2024-10-01'] },   // 9 mo
    });
    const mmr = out.plan.find((p) => p.vaccine.id === 'mmr');
    expect(mmr.status).toBe('due');
    expect(mmr.dosesNeeded).toBe(2);
    expect(out.invalidDoses.some((d) => d.vaccineId === 'mmr')).toBe(true);
  });

  it('HepB under 2000 g with an HBsAg-NEGATIVE mother: birth dose deferred, series stays 3', () => {
    // Verified ACIP/AAP: the <2000 g birth dose is DEFERRED to age 1 month or
    // discharge, not invalidated. The "does not count" rule belongs to the
    // HBsAg-positive/unknown branch below.
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-09-01',
      doseDatesByVaccine: { hepb: ['2024-01-01'] },
      birthWeightGrams: 1600, motherHBsAg: 'negative',
    });
    expect(out.invalidDoses.some((d) => d.vaccineId === 'hepb')).toBe(false);
    const hepb = out.plan.find((p) => p.vaccine.id === 'hepb');
    expect(hepb.dosesGiven).toBe(1);
    expect(hepb.targetDoses).toBe(3);
  });

  it('HepB under 2000 g with an HBsAg-POSITIVE mother becomes a 4-dose series', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-09-01',
      doseDatesByVaccine: { hepb: ['2024-01-01'] },
      birthWeightGrams: 1600, motherHBsAg: 'positive',
    });
    const hepb = out.plan.find((p) => p.vaccine.id === 'hepb');
    expect(hepb.targetDoses).toBe(4);
    expect(hepb.dosesNeeded).toBe(3);
    expect(hepb.ruleNote).toMatch(/does not count/);
  });

  it('MenACWY before age 10 in a healthy child does not count toward the adolescent series', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2012-01-01', todayISO: '2025-01-01',
      doseDatesByVaccine: { menacwy: ['2019-01-01'] },   // age 7
    });
    expect(out.invalidDoses.some((d) => d.vaccineId === 'menacwy')).toBe(true);
  });

  it('MMR dose 2 has no 4-year minimum age: 4 weeks after dose 1 at any age', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01', todayISO: '2024-06-01',
      doseDatesByVaccine: { mmr: ['2024-01-05'] },       // dose 1 at ~12 mo
    });
    const mmr = out.plan.find((p) => p.vaccine.id === 'mmr');
    // 2024-01-05 + 28 d = 2024-02-02, already past, so it clamps to today.
    expect(mmr.nextDoses[0].earliestDateISO).toBe('2024-06-01');
    expect(mmr.nextDoses[0].canGiveToday).toBe(true);
  });

  it('varicella dose 2 at 4 weeks in a child under 13 is counted retrospectively', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2020-01-01', todayISO: '2025-01-01',
      doseDatesByVaccine: { var: ['2021-02-01', '2021-03-05'] }, // 32 days apart
    });
    expect(out.invalidDoses.some((d) => d.vaccineId === 'var')).toBe(false);
    expect(out.plan.find((p) => p.vaccine.id === 'var').status).toBe('complete');
  });

  it('HPV 3-dose schedule enforces the non-adjacent 5-month dose 1 to 3 interval', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2008-01-01', todayISO: '2024-04-01',
      doseDatesByVaccine: { hpv: ['2024-01-01', '2024-02-01'] },
    });
    const hpv = out.plan.find((p) => p.vaccine.id === 'hpv');
    // ACIP defines this as 5 CALENDAR months, so 2024-01-01 -> 2024-06-01,
    // which is later than both dose 2 + 84 d and a flat 150-day count.
    expect(hpv.nextDoses[0].earliestDateISO).toBe('2024-06-01');
    expect(hpv.nextDoses[0].limitedBy).toMatch(/5-month interval from dose 1/);
  });

  it('a dose given short of the minimum interval is rejected', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-12-01',
      // DTaP doses 10 days apart: well short of the 28-day minimum.
      doseDatesByVaccine: { dtap: ['2024-03-01', '2024-03-11'] },
    });
    expect(out.invalidDoses.some((d) => d.vaccineId === 'dtap' && d.doseNum === 2)).toBe(true);
  });

  it('the 4-day grace period keeps a dose 26 days after the previous one valid', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-12-01',
      doseDatesByVaccine: { dtap: ['2024-03-01', '2024-03-27'] }, // 26 d
    });
    expect(out.invalidDoses.some((d) => d.vaccineId === 'dtap')).toBe(false);
  });
});

describe('Catch-up engine — live-vaccine spacing (#41A)', () => {
  it('two live vaccines due together → same-day-or-4-weeks note', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01', todayISO: '2024-06-01', receivedByVaccine: {},
    });
    const ids = out.todayVisit.map((t) => t.vaccineId);
    expect(ids).toContain('mmr');
    expect(ids).toContain('var');
    const note = out.notes.find((n) => /Live vaccine spacing/i.test(n.title));
    expect(note).toBeTruthy();
    expect(note.text).toMatch(/SAME DAY|at least 4 weeks/i);
  });

  it('a live vaccine given 10 days ago is EXCLUDED from today\u2019s visit, not just warned about', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01', todayISO: '2024-06-11',
      doseDatesByVaccine: { mmr: ['2024-06-01'] },   // 10 days before "today"
    });
    // The whole point of the today's-visit list is that it is actionable, so
    // the rule has to gate canGiveToday, not merely add a contradictory note.
    expect(out.todayVisit.map((t) => t.vaccineId)).not.toContain('var');

    const vr = out.plan.find((p) => p.vaccine.id === 'var');
    expect(vr.nextDoses[0].canGiveToday).toBe(false);
    expect(vr.nextDoses[0].earliestDateISO).toBe('2024-06-29'); // 2024-06-01 + 28 d
    expect(vr.nextDoses[0].limitedBy).toMatch(/28-day spacing from the MMR dose/);

    const note = out.notes.find((n) => /Do not give VAR today/i.test(n.title));
    expect(note).toBeTruthy();
    expect(note.level).toBe('critical');
    expect(note.text).toMatch(/2024-06-29/);
  });

  it('the cross-antigen rule does not fire against the same antigen', () => {
    // MMR dose 2 is bounded by MMR's own 28-day interval, not by a
    // "spacing from MMR" rule against itself.
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01', todayISO: '2024-06-11',
      doseDatesByVaccine: { mmr: ['2024-06-01'] },
    });
    const mmr = out.plan.find((p) => p.vaccine.id === 'mmr');
    expect(mmr.nextDoses[0].limitedBy).not.toMatch(/spacing from the MMR/);
  });

  it('once 28 days have passed the live vaccine is administrable again', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2023-01-01', todayISO: '2024-07-11',
      doseDatesByVaccine: { mmr: ['2024-06-01'] },
    });
    expect(out.todayVisit.map((t) => t.vaccineId)).toContain('var');
    expect(out.notes.some((n) => /Do not give/i.test(n.title))).toBe(false);
  });

  it('rotavirus is live ORAL and is not subject to the 28-day rule', () => {
    expect(CATCHUP_ENGINE.LIVE_SPACING_IDS).not.toContain('rv');
  });
});

describe('Catch-up engine — calendar dates and today’s visit (#43)', () => {
  it('each due dose carries an earliest calendar date', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-03-01', receivedByVaccine: {},
    });
    const dtap = out.plan.find((p) => p.vaccine.id === 'dtap');
    dtap.nextDoses.forEach((d) => {
      expect(d.earliestDateISO).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
    /* Chained forward: each dose is on or after the one before it. */
    for (let i = 1; i < dtap.nextDoses.length; i++) {
      expect(dtap.nextDoses[i].earliestDateISO >= dtap.nextDoses[i - 1].earliestDateISO).toBe(true);
    }
  });

  it('HepB dose 3 respects the 16-week interval from dose 1', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-07-01',
      // dose 1 late (at 4 mo), dose 2 four weeks later
      doseDatesByVaccine: { hepb: ['2024-05-01', '2024-05-29'] },
    });
    const hepb = out.plan.find((p) => p.vaccine.id === 'hepb');
    const dose3 = hepb.nextDoses[0];
    // 2024-05-01 + 112 d = 2024-08-21, which is later than age-24-wk and dose2+56d
    expect(dose3.earliestDateISO).toBe('2024-08-21');
    expect(dose3.limitedBy).toMatch(/16-week interval from dose 1/);
  });

  it('todayVisit contains only doses administrable today', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-03-01', receivedByVaccine: {},
    });
    out.todayVisit.forEach((t) => {
      const p = out.plan.find((x) => x.vaccine.id === t.vaccineId);
      expect(p.nextDoses[0].canGiveToday).toBe(true);
    });
    /* MMR is not eligible at 2 months and must not appear. */
    expect(out.todayVisit.map((t) => t.vaccineId)).not.toContain('mmr');
  });

  it('needed series sort ahead of complete and aged-out', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2018-01-01', todayISO: '2025-01-01',
      receivedByVaccine: { dtap: 5, mmr: 2, var: 2 },
    });
    const rank = { due: 0, complete: 1, 'aged-out': 2 };
    const seq = out.plan.map((p) => rank[p.status]);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThanOrEqual(seq[i - 1]);
  });
});

describe('Catch-up engine — age band, preterm and high-risk surfacing', () => {
  it('under 7 years → Table 1; 7 years and over → Table 2', () => {
    const young = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2020-01-01', todayISO: '2025-01-01', receivedByVaccine: {},
    });
    expect(young.ageBand.id).toBe('young');
    expect(young.ageBand.label).toMatch(/4 months through 6 years/);

    const older = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2014-01-01', todayISO: '2025-01-01', receivedByVaccine: {},
    });
    expect(older.ageBand.id).toBe('older');
    expect(older.ageBand.label).toMatch(/7 through 18 years/);
  });

  it('preterm input surfaces the chronological-age rule', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-04-01',
      receivedByVaccine: {}, gestationalAgeWeeks: 31, birthWeightGrams: 1500,
      motherHBsAg: 'negative',
    });
    const note = out.notes.find((n) => /Preterm/i.test(n.title));
    expect(note).toBeTruthy();
    expect(note.text).toMatch(/CHRONOLOGICAL age/);
    expect(note.text).toMatch(/2000 g/);
  });

  it('HBsAg-positive mother under 2000 g gets the HBIG instruction', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-04-01',
      receivedByVaccine: {}, birthWeightGrams: 1500, motherHBsAg: 'positive',
    });
    const note = out.notes.find((n) => /Preterm/i.test(n.title));
    expect(note.text).toMatch(/HBIG/);
  });

  it('under 4 months the routine schedule is named, not a catch-up table', () => {
    expect(CATCHUP_ENGINE.ageBandFor(60).id).toBe('infant');
    expect(CATCHUP_ENGINE.ageBandFor(60).label).toMatch(/Routine infant schedule/);
  });

  it('mixed dated and undated doses do not produce a false invalid-dose claim', () => {
    // Dose 2 has no date, so the dated dose cannot be mapped to a dose
    // number. Guessing would wrongly accuse a valid dose.
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2025-06-01',
      receivedByVaccine: { dtap: 2 },
      doseDatesByVaccine: { dtap: ['2024-03-01', null] },
    });
    expect(out.invalidDoses.length).toBe(0);
  });

  it('a high-risk condition raises a critical note and does not silently recompute', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2020-01-01', todayISO: '2025-01-01',
      receivedByVaccine: {}, conditions: ['sickle-cell'],
    });
    const note = out.notes.find((n) => /High-risk condition/i.test(n.title));
    expect(note).toBeTruthy();
    expect(note.level).toBe('critical');
    expect(note.text).toMatch(/Sickle cell/i);
  });
});

/* Second adversarial-review pass. Each of these was a confirmed defect. */
describe('Catch-up engine — planning-path correctness', () => {
  const plan = (inp) => CATCHUP_ENGINE.computeCatchupPlan(inp);
  const of = (out, id) => out.plan.find((p) => p.vaccine.id === id);

  it('the HPV 5-month dose 1 to 3 floor applies to a plan built from scratch', () => {
    // Previously anchored only on a RECORDED dose 1, so a fresh plan chained
    // 28 + 84 = 112 days and proposed an invalid third dose.
    const hpv = of(plan({ dobISO: '2010-01-01', todayISO: '2026-07-01', receivedByVaccine: {} }), 'hpv');
    expect(hpv.nextDoses[0].earliestDateISO).toBe('2026-07-01');
    expect(hpv.nextDoses[2].earliestDateISO).toBe('2026-12-01'); // 5 calendar months
    expect(hpv.nextDoses[2].limitedBy).toMatch(/5-month interval from dose 1/);
  });

  it('the HepB 16-week dose 1 to 3 floor applies to a plan built from scratch', () => {
    const hepb = of(plan({ dobISO: '2021-01-01', todayISO: '2026-07-01', receivedByVaccine: {} }), 'hepb');
    expect(hepb.nextDoses[2].earliestDateISO).toBe('2026-10-21'); // dose 1 + 112 d
    expect(hepb.nextDoses[2].limitedBy).toMatch(/16-week interval from dose 1/);
  });

  it('rotavirus doses are never scheduled past the 8 month 0 day maximum', () => {
    const rv = of(plan({
      dobISO: '2025-11-18', todayISO: '2026-07-01',
      doseDatesByVaccine: { rv: ['2025-12-30'] },
    }), 'rv');
    expect(rv.dosesNeeded).toBe(1); // not 2
    rv.nextDoses.forEach((d) => expect(d.earliestDateISO <= '2026-07-20').toBe(true));
    expect(rv.ruleNote).toMatch(/cannot be completed/);
  });

  it('a series whose every remaining dose is past the max age is aged out, not scheduled', () => {
    const rv = of(plan({
      dobISO: '2025-11-01', todayISO: '2026-07-15',
      doseDatesByVaccine: { rv: ['2025-12-15', '2026-01-20'] },
    }), 'rv');
    expect(rv.status).toBe('aged-out');
  });

  it('the 4-day grace applies to the MMR 12-month minimum age', () => {
    const early3 = plan({ dobISO: '2024-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { mmr: ['2024-12-29'] } });          // 3 days early
    expect(early3.invalidDoses.some((d) => d.vaccineId === 'mmr')).toBe(false);

    const early12 = plan({ dobISO: '2024-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { mmr: ['2024-12-20'] } });          // 12 days early
    expect(early12.invalidDoses.some((d) => d.vaccineId === 'mmr')).toBe(true);
  });

  it('a fully vaccinated 7-year-old is not told Tdap is due today', () => {
    const out = plan({
      dobISO: '2019-06-01', todayISO: '2026-07-01',
      doseDatesByVaccine: { dtap: ['2019-08-01', '2019-10-01', '2019-12-01', '2020-11-01', '2024-07-01'] },
    });
    expect(out.todayVisit.some((t) => t.vaccineId === 'tdap')).toBe(false);
    const up = out.upcoming.find((u) => u.abbr === 'Tdap');
    expect(up).toBeTruthy();
    expect(up.earliestDateISO).toBe('2030-06-01'); // the 11th birthday
  });

  it('a partially vaccinated 7-year-old still gets the Tdap catch-up now', () => {
    const t = of(plan({
      dobISO: '2019-06-01', todayISO: '2026-07-01',
      doseDatesByVaccine: { dtap: ['2019-08-01', '2019-10-01'] },
    }), 'tdap');
    expect(t.status).toBe('due');
    expect(t.nextDoses[0].canGiveToday).toBe(true);
  });

  it('DTaP started fresh at 4-6 years is a 4-dose series, not 5', () => {
    const d = of(plan({ dobISO: '2021-05-01', todayISO: '2026-07-01', receivedByVaccine: {} }), 'dtap');
    expect(d.targetDoses).toBe(4);
  });

  it('IPV with every recorded dose at 4 years or older is a 3-dose series', () => {
    const i = of(plan({
      dobISO: '2018-01-01', todayISO: '2026-07-01',
      doseDatesByVaccine: { ipv: ['2023-01-01', '2023-03-01'] },
    }), 'ipv');
    expect(i.targetDoses).toBe(3);
    expect(i.dosesNeeded).toBe(1);
  });

  it('after an invalid dose, later doses are judged at the position they now occupy', () => {
    // DTaP dose 1 at 14 days is far below the 6-week minimum. The two later
    // doses then become doses 1 and 2, and must not be judged against dose 2
    // and 3 requirements.
    const out = plan({
      dobISO: '2024-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { dtap: ['2024-01-15', '2024-02-20', '2024-04-01'] },
    });
    const bad = out.invalidDoses.filter((d) => d.vaccineId === 'dtap');
    expect(bad.length).toBe(1);
    expect(bad[0].doseNum).toBe(1);
  });

  it('birthday thresholds are calendar-accurate across leap years', () => {
    // 2008-03-01 to 2023-03-01 spans 3 leap days, so a fixed 365.25-day
    // constant misclassifies a dose given exactly on the 15th birthday.
    const hpv = of(plan({
      dobISO: '2008-03-01', todayISO: '2026-07-01',
      doseDatesByVaccine: { hpv: ['2023-03-01'] },
    }), 'hpv');
    expect(hpv.targetDoses).toBe(3);

    // One day before the 15th birthday is the 2-dose schedule.
    const hpv2 = of(plan({
      dobISO: '2008-03-01', todayISO: '2026-07-01',
      doseDatesByVaccine: { hpv: ['2023-02-28'] },
    }), 'hpv');
    expect(hpv2.targetDoses).toBe(2);
  });

  it('PCV catch-up at or after 12 months uses the 8-week interval, not 4', () => {
    const p = of(plan({
      dobISO: '2024-01-01', todayISO: '2025-06-01',
      doseDatesByVaccine: { pcv: ['2025-05-15'] },
    }), 'pcv');
    // 2025-05-15 + 56 d = 2025-07-10
    expect(p.nextDoses[0].earliestDateISO).toBe('2025-07-10');
  });
});

describe('Catch-up engine — RSV monoclonal antibody', () => {
  it('an infant under 8 months gets first-season guidance naming BOTH products', () => {
    const note = CATCHUP_ENGINE.rsvMabNote(120, null);
    expect(note).toBeTruthy();
    expect(note.text).toMatch(/nirsevimab \(Beyfortus\)/);
    expect(note.text).toMatch(/clesrovimab \(Enflonsia\)/);
    expect(note.text).toMatch(/105 mg/);
  });

  it('prematurity does NOT gate eligibility: there is no gestational-age threshold', () => {
    // The reviewer request assumed a <34-week rule. Verified guidance has no
    // GA threshold (that was palivizumab), so the note must say so rather
    // than withhold the product.
    const note = CATCHUP_ENGINE.rsvMabNote(30, 31);
    expect(note).toBeTruthy();
    expect(note.text).toMatch(/no gestational-age threshold/i);
    expect(note.text).toMatch(/chronological age/i);
  });

  it('8-19 months gets the high-risk-only second-season note', () => {
    const note = CATCHUP_ENGINE.rsvMabNote(400, null);
    expect(note.title).toMatch(/second season/i);
    expect(note.text).toMatch(/200 mg/);
    expect(note.text).toMatch(/no second-season indication/i);
  });

  it('past 19 months there is no RSV antibody note', () => {
    expect(CATCHUP_ENGINE.rsvMabNote(700, null)).toBeNull();
  });

  it('the note reaches the plan for an eligible infant', () => {
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2026-03-01', todayISO: '2026-07-28', receivedByVaccine: {},
    });
    expect(out.notes.some((n) => /RSV monoclonal antibody/.test(n.title))).toBe(true);
  });
});

describe('Catch-up engine — combination products and exports', () => {
  it('exposes combination products with the antigens each one credits', () => {
    const pentacel = CATCHUP_ENGINE.COMBO_PRODUCTS.find((p) => p.id === 'pentacel');
    expect(pentacel.antigens.sort()).toEqual(['dtap', 'hib', 'ipv']);
    const vaxelis = CATCHUP_ENGINE.COMBO_PRODUCTS.find((p) => p.id === 'vaxelis');
    expect(vaxelis.antigens.sort()).toEqual(['dtap', 'hepb', 'hib', 'ipv']);
  });

  it('every combination product antigen maps to a real series id', () => {
    const ids = CATCHUP_ENGINE.SERIES.map((s) => s.id);
    CATCHUP_ENGINE.COMBO_PRODUCTS.forEach((p) => {
      p.antigens.forEach((a) => expect(ids).toContain(a));
    });
  });

  it('crediting Pentacel components removes the phantom Hib and IPV doses', () => {
    // Three Pentacel doses recorded as DTaP+IPV+Hib on the same three dates.
    const dates = ['2024-03-01', '2024-05-01', '2024-07-01'];
    const out = CATCHUP_ENGINE.computeCatchupPlan({
      dobISO: '2024-01-01', todayISO: '2024-09-01',
      doseDatesByVaccine: { dtap: dates, ipv: dates, hib: dates },
    });
    expect(out.plan.find((p) => p.vaccine.id === 'hib').dosesGiven).toBe(3);
    expect(out.plan.find((p) => p.vaccine.id === 'ipv').dosesGiven).toBe(3);
  });

  it('every series carries recognisable product/brand names', () => {
    CATCHUP_ENGINE.SERIES.forEach((s) => {
      expect(typeof s.brands).toBe('string');
      expect(s.brands.length).toBeGreaterThan(3);
    });
  });

  it('addDaysISO handles month and year rollover', () => {
    expect(CATCHUP_ENGINE.addDaysISO('2024-02-27', 3)).toBe('2024-03-01'); // leap year
    expect(CATCHUP_ENGINE.addDaysISO('2024-12-31', 1)).toBe('2025-01-01');
  });
});

/* ================================================================
   19. Pediatric BP — real data from aap-2017-bp-percentiles.json
   ================================================================ */
describe('Pediatric BP — JSON data shape sanity', () => {
  it('has boys + girls keys', () => {
    expect(BP_DATA).toHaveProperty('boys');
    expect(BP_DATA).toHaveProperty('girls');
  });
  it('age 3 boys row has sbp50/sbp90/sbp95/dbp50/dbp90/dbp95', () => {
    const row = BP_DATA.boys['3'];
    ['sbp50','sbp90','sbp95','dbp50','dbp90','dbp95'].forEach((k) => expect(row).toHaveProperty(k));
  });
});

describe('Pediatric BP — classification using real data (3yo boy 50%ile height)', () => {
  // Per data file, simplified table assumes ~50%ile height.
  const row = BP_DATA.boys['3'];
  it('row has sbp50=89 (published AAP 2017 value)', () => {
    expect(row.sbp50).toBe(89);
  });
  it('row has sbp90=103', () => expect(row.sbp90).toBe(103));
  it('row has sbp95=107', () => expect(row.sbp95).toBe(107));
  it('p95+12 boundary = 119', () => expect(row.sbp95 + 12).toBe(119));

  // Apply classifier with these real thresholds (non-adolescent SBP)
  it('SBP 88 (< sbp90) → normal', () => {
    expect(bpClassifyComponent(88, row.sbp90, row.sbp95, false, true)).toBe('normal');
  });
  it('SBP 103 (= sbp90) → elevated', () => {
    expect(bpClassifyComponent(103, row.sbp90, row.sbp95, false, true)).toBe('elevated');
  });
  it('SBP 107 (= sbp95) → stage1', () => {
    expect(bpClassifyComponent(107, row.sbp90, row.sbp95, false, true)).toBe('stage1');
  });
  it('SBP 119 (= sbp95+12) → stage2', () => {
    expect(bpClassifyComponent(119, row.sbp90, row.sbp95, false, true)).toBe('stage2');
  });
});


/* ================================================================
   20. Weight-based dosing — real data
   ================================================================ */
describe('Dosing — JSON data shape sanity', () => {
  it('medications is a non-empty array', () => {
    expect(Array.isArray(DOSING_DATA.medications)).toBe(true);
    expect(DOSING_DATA.medications.length).toBeGreaterThan(0);
  });
  it('each med has dosePerKg, maxSingleDose, name', () => {
    DOSING_DATA.medications.forEach((m) => {
      expect(typeof m.dosePerKg).toBe('number');
      expect(typeof m.maxSingleDose).toBe('number');
      expect(typeof m.name).toBe('string');
    });
  });
});

describe('Dosing — single-dose calc with real meds', () => {
  const findMed = (id) => DOSING_DATA.medications.find((m) => m.id === id);

  it('amoxicillin-high (45 mg/kg) for 10 kg child → 450 mg', () => {
    const r = dosingSingle(10, findMed('amoxicillin-high'));
    expect(r.mg).toBe(450);
    expect(r.capped).toBe(false);
  });
  it('amoxicillin-standard (25 mg/kg) for 20 kg child → 500 mg (= cap, NOT capped)', () => {
    // 20 × 25 = 500, exactly equals maxSingleDose=500 → NOT capped (must exceed cap to flip)
    const r = dosingSingle(20, findMed('amoxicillin-standard'));
    expect(r.mg).toBe(500);
    expect(r.capped).toBe(false);
  });
  it('amoxicillin-standard for 30 kg child → capped at 500 mg', () => {
    const r = dosingSingle(30, findMed('amoxicillin-standard'));
    expect(r.mg).toBe(500);
    expect(r.capped).toBe(true);
  });
  it('acetaminophen (15 mg/kg) for 10 kg → 150 mg', () => {
    const r = dosingSingle(10, findMed('acetaminophen'));
    expect(r.mg).toBe(150);
    expect(r.capped).toBe(false);
  });
  it('acetaminophen capped at 1000 mg for adolescent (80 kg)', () => {
    const r = dosingSingle(80, findMed('acetaminophen'));
    expect(r.mg).toBe(1000);
    expect(r.capped).toBe(true);
  });
  it('ibuprofen (10 mg/kg) for 10 kg → 100 mg', () => {
    const r = dosingSingle(10, findMed('ibuprofen'));
    expect(r.mg).toBe(100);
  });
  it('ondansetron (0.15 mg/kg) for 10 kg → 1.5 mg', () => {
    const r = dosingSingle(10, findMed('ondansetron'));
    expect(r.mg).toBe(1.5);
  });
  it('ondansetron capped at 4 mg', () => {
    const r = dosingSingle(40, findMed('ondansetron'));
    expect(r.mg).toBe(4);
    expect(r.capped).toBe(true);
  });
  it('rounds to 1 decimal place', () => {
    // 7.3 kg × 0.15 = 1.095 → rounds to 1.1
    const r = dosingSingle(7.3, findMed('ondansetron'));
    expect(r.mg).toBe(1.1);
  });
});

describe('Dosing — volume per dose', () => {
  it('150 mg acetaminophen via 32 mg/mL drops → 4.7 mL', () => {
    // 150 / 32 = 4.6875 → rounds to 4.7
    const v = dosingVolume(150, { mgPerMl: 32, label: 'drops' });
    expect(v.volume).toBe(4.7);
    expect(v.unit).toBe('mL');
  });
  it('500 mg amox via 50 mg/mL (250mg/5mL) → 10 mL', () => {
    const v = dosingVolume(500, { mgPerMl: 50, label: '250/5' });
    expect(v.volume).toBe(10);
    expect(v.unit).toBe('mL');
  });
  it('500 mg via 250 mg tab → 2 tab(s)', () => {
    const v = dosingVolume(500, { mgPerTab: 250, label: 'tab' });
    expect(v.volume).toBe(2);
    expect(v.unit).toBe('tab(s)');
  });
  it('concentration with neither mgPerMl nor mgPerTab → null', () => {
    const v = dosingVolume(500, { label: 'IV' });
    expect(v.volume).toBeNull();
  });
});

describe('Dosing — lb→kg conversion', () => {
  it('22 lb → 9.98 kg', () => {
    expect(dosingLbToKg(22)).toBeCloseTo(9.98, 2);
  });
  it('100 lb → 45.36 kg', () => {
    expect(dosingLbToKg(100)).toBeCloseTo(45.36, 2);
  });
  it('1 lb → 0.45 kg (rounded to 2 dp)', () => {
    expect(dosingLbToKg(1)).toBeCloseTo(0.45, 2);
  });
});


/* ── Mid-parental (target) height ─────────────────────────────────────
   Tanner JM, Goldstein H, Whitehouse RH. Arch Dis Child. 1970
   Dec;45(244):755-762 (PMID 5491878). Every expected number below comes
   from data/mid-parental-height.json, which was independently
   re-derived twice (0/24 numeric mismatches) before it was committed. */

describe('Mid-parental height — JSON data shape and provenance flags', () => {
  it('carries the repo _source/_unit convention plus a _meta block with a URL', () => {
    expect(typeof MPH_DATA._source).toBe('string');
    expect(typeof MPH_DATA._unit).toBe('string');
    expect(MPH_DATA._meta).toBeTruthy();
    expect(MPH_DATA._meta.primary_url).toMatch(/^https:\/\//);
  });

  it('_derived is true, because the worked-example percentiles are computed', () => {
    // The file used to claim _derived: false while carrying six
    // author-computed percentiles. Regression guard for that defect.
    expect(MPH_DATA._derived).toBe(true);
    for (const ex of MPH_DATA.worked_examples) {
      expect(typeof ex.derived.percentile_at_20y_cdc).toBe('number');
      // No derived value may hide inside `expected`.
      expect(ex.expected.percentile_at_20y_cdc).toBeUndefined();
    }
  });

  it('every citation carries a URL', () => {
    expect(MPH_DATA.citations.length).toBeGreaterThanOrEqual(3);
    for (const c of MPH_DATA.citations) expect(c.url).toMatch(/^https:\/\//);
  });

  it('alternate_reported_values are uniformly keyed with a `kind` discriminator', () => {
    for (const a of MPH_DATA.target_range.alternate_reported_values) {
      expect(['symmetric', 'by_sex']).toContain(a.kind);
      expect('value_cm' in a).toBe(true);
      expect('value_cm_by_sex' in a).toBe(true);
      expect(typeof a.source).toBe('string');
      expect(a.url).toMatch(/^https:\/\//);
      if (a.kind === 'symmetric') expect(typeof a.value_cm).toBe('number');
      else expect(typeof a.value_cm_by_sex.male).toBe('number');
    }
  });

  it('uses male/female sex keys everywhere (no boy/girl split)', () => {
    expect(Object.keys(MPH_DATA.percentile_addon.lms_at_age_240mo).sort()).toEqual(['female', 'male']);
    for (const ex of MPH_DATA.worked_examples) {
      expect(['male', 'female']).toContain(ex.input.sex);
    }
  });

  it('LMS triplets at 240 months match data/cdc-lms.json verbatim', () => {
    for (const sex of ['male', 'female']) {
      const repo = CDC_DATA.statureForAge[sex].find((r) => r.age === 240);
      const mine = MPH_DATA.percentile_addon.lms_at_age_240mo[sex];
      expect(repo).toBeTruthy();
      expect([repo.L, repo.M, repo.S]).toEqual([mine.L, mine.M, mine.S]);
    }
  });

  it('test-helper defaults still match the JSON constants', () => {
    expect(MPH_DATA.formula.constant_cm).toBe(13);
    expect(MPH_DATA.target_range.used_in_this_dataset_cm).toBe(8.5);
    expect(MPH_DATA.unit_conversion.cm_per_inch).toBe(2.54);
    expect(MPH_DATA.input_plausibility.derived_bounds.parental_height_cm).toEqual({ min: 120, max: 220 });
    expect(MPH_DATA.input_plausibility.derived_bounds.parental_height_in).toEqual({ min: 47.2, max: 86.6 });
  });
});

describe('Mid-parental height — Tanner 1970 formula', () => {
  it('boy 178/165 → 178.0 cm (worked example boy-basic-cm)', () => {
    expect(midParentalHeight(165, 178, 'male')).toBe(178);
  });
  it('girl 178/165 → 165.0 cm (worked example girl-basic-cm)', () => {
    expect(midParentalHeight(165, 178, 'female')).toBe(165);
  });
  it('girl 190/178 → 177.5 cm (worked example girl-tall-parents)', () => {
    expect(midParentalHeight(178, 190, 'female')).toBe(177.5);
  });
  it('boy 160/150 → 161.5 cm (worked example boy-short-parents)', () => {
    expect(midParentalHeight(150, 160, 'male')).toBe(161.5);
  });
  it('the two sexes differ by exactly the 13 cm constant', () => {
    const m = midParentalHeight(163, 181, 'male');
    const f = midParentalHeight(163, 181, 'female');
    expect(Math.round((m - f) * 100) / 100).toBe(MPH_DATA.formula.constant_cm);
  });
  it('equals the equivalent_form (parents\u2019 average ± 6.5 cm)', () => {
    const avg = (163 + 181) / 2;
    expect(midParentalHeight(163, 181, 'male')).toBe(avg + 6.5);
    expect(midParentalHeight(163, 181, 'female')).toBe(avg - 6.5);
  });
  it('is symmetric in the two parents (order does not matter)', () => {
    expect(midParentalHeight(165, 178, 'male')).toBe(midParentalHeight(178, 165, 'male'));
  });
  it('reproduces all six JSON worked examples exactly', () => {
    for (const ex of MPH_DATA.worked_examples) {
      const cmPerIn = MPH_DATA.unit_conversion.cm_per_inch;
      const motherCm = 'mother_cm' in ex.input
        ? ex.input.mother_cm
        : midParentalInToCm(ex.input.mother_in, cmPerIn);
      const fatherCm = 'father_cm' in ex.input
        ? ex.input.father_cm
        : midParentalInToCm(ex.input.father_in, cmPerIn);
      const t = midParentalHeight(motherCm, fatherCm, ex.input.sex, MPH_DATA.formula.constant_cm);
      expect(t).toBe(ex.expected.target_height_cm);
      const r = midParentalRange(t, MPH_DATA.target_range.used_in_this_dataset_cm);
      expect(r.low).toBe(ex.expected.range_low_cm);
      expect(r.high).toBe(ex.expected.range_high_cm);
    }
  });
});

describe('Mid-parental height — ±8.5 cm expected range', () => {
  it('178 → 169.5–186.5 cm', () => {
    expect(midParentalRange(178)).toEqual({ low: 169.5, high: 186.5 });
  });
  it('176.68 → 168.18–185.18 cm (2 dp preserved)', () => {
    expect(midParentalRange(176.68)).toEqual({ low: 168.18, high: 185.18 });
  });
  it('the band width is exactly 17 cm (2 × 8.5)', () => {
    const r = midParentalRange(161.5);
    expect(Math.round((r.high - r.low) * 100) / 100).toBe(17);
  });
  it('honours an alternate published width when one is passed', () => {
    const alt = MPH_DATA.target_range.alternate_reported_values.find((a) => a.kind === 'symmetric');
    expect(midParentalRange(178, alt.value_cm)).toEqual({ low: 170, high: 186 });
  });
});

describe('Mid-parental height — inch entry (2.54 cm/in, exact)', () => {
  it('70 in → 177.8 cm and 64 in → 162.56 cm', () => {
    expect(midParentalInToCm(70)).toBe(177.8);
    expect(midParentalInToCm(64)).toBe(162.56);
  });
  it('boy from 70/64 in → 176.68 cm (worked example boy-from-inches)', () => {
    const t = midParentalHeight(midParentalInToCm(64), midParentalInToCm(70), 'male');
    expect(t).toBe(176.68);
  });
  it('girl from 72/66 in → 168.76 cm (worked example girl-from-inches)', () => {
    const t = midParentalHeight(midParentalInToCm(66), midParentalInToCm(72), 'female');
    expect(t).toBe(168.76);
  });
});

describe('Mid-parental height — population gate on parental heights', () => {
  const B = MPH_DATA.input_plausibility.derived_bounds;

  it('accepts both cm bounds and rejects just outside them', () => {
    expect(midParentalHeightPlausible(B.parental_height_cm.min, 'cm')).toBe(true);
    expect(midParentalHeightPlausible(B.parental_height_cm.max, 'cm')).toBe(true);
    expect(midParentalHeightPlausible(B.parental_height_cm.min - 0.1, 'cm')).toBe(false);
    expect(midParentalHeightPlausible(B.parental_height_cm.max + 0.1, 'cm')).toBe(false);
  });

  it('accepts both inch bounds and rejects just outside them', () => {
    expect(midParentalHeightPlausible(B.parental_height_in.min, 'in')).toBe(true);
    expect(midParentalHeightPlausible(B.parental_height_in.max, 'in')).toBe(true);
    expect(midParentalHeightPlausible(B.parental_height_in.min - 0.1, 'in')).toBe(false);
    expect(midParentalHeightPlausible(B.parental_height_in.max + 0.1, 'in')).toBe(false);
  });

  it('catches the unit mix-up in both directions', () => {
    expect(midParentalHeightPlausible(70, 'cm')).toBe(false);   // inches in the cm field
    expect(midParentalHeightPlausible(178, 'in')).toBe(false);  // cm in the inch field
  });

  it('rejects NaN and non-numeric input', () => {
    expect(midParentalHeightPlausible(NaN, 'cm')).toBe(false);
    expect(midParentalHeightPlausible(undefined, 'cm')).toBe(false);
  });
});

describe('Mid-parental height — CDC percentile of the target at 20 y', () => {
  it('reproduces every JSON worked-example percentile via the repo LMS table', () => {
    for (const ex of MPH_DATA.worked_examples) {
      const table = CDC_DATA.statureForAge[ex.input.sex];
      const res = lmsCalculate(table, 240, ex.expected.target_height_cm);
      expect(res).not.toBeNull();
      expect(res.percentile).toBeCloseTo(ex.derived.percentile_at_20y_cdc, 1);
    }
  });

  it('scores age 240 months without extrapolating (240 is the last table row)', () => {
    for (const sex of ['male', 'female']) {
      const table = CDC_DATA.statureForAge[sex];
      expect(table[table.length - 1].age).toBe(240);
      const lms = MPH_DATA.percentile_addon.lms_at_age_240mo[sex];
      const atMedian = lmsCalculate(table, 240, lms.M);
      expect(atMedian.z).toBe(0);
      expect(atMedian.percentile).toBeCloseTo(50, 1);
    }
  });

  it('the ±8.5 cm band is NOT the 3rd–97th population percentile (different reference frames)', () => {
    // Guard for the reference-frame hazard recorded in the JSON: the band is
    // conditional on the parents' heights, the percentile is population.
    const table = CDC_DATA.statureForAge.male;
    const low = lmsCalculate(table, 240, 169.5).percentile;
    const high = lmsCalculate(table, 240, 186.5).percentile;
    expect(low).toBeGreaterThan(25);
    expect(high).toBeGreaterThan(95);
    expect(MPH_DATA.target_range.primary.reference_frame).toMatch(/CONDITIONAL/);
  });
});
