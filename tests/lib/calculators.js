/**
 * tests/lib/calculators.js
 *
 * Pure-function re-implementations of all 9 pediatric calculator logics,
 * mirrored faithfully from their source IIFE JS files.
 * These are used exclusively by the vitest test suite. They do NOT replace
 * the source files.
 */

'use strict';

/* ================================================================
   1. eGFR. Egfr/egfr.js
   ================================================================ */

/**
 * Bedside Schwartz (2009): eGFR = 0.413 × height_cm / Scr_mgdL
 * Source: egfr.js line 96-97
 * @returns {number} ml/min/1.73 m² (rounded to 1 decimal)
 */
export function egfrSchwartz(height, scr) {
  var egfr = (0.413 * height) / scr;
  return Math.round(egfr * 10) / 10;
}

/**
 * Original Schwartz: eGFR = k × height_cm / Scr_mgdL
 * k is derived from age and sex per source getOriginalSchwarzK()
 * Source: egfr.js lines 50-60
 * @param {number} height cm
 * @param {number} scr mg/dL
 * @param {number} k   0.45 | 0.55 | 0.7 (caller must supply, matching source logic)
 * @returns {number} ml/min/1.73 m² (rounded to 1 decimal)
 */
export function egfrOriginal(height, scr, k) {
  var egfr = (k * height) / scr;
  return Math.round(egfr * 10) / 10;
}

/**
 * Determine k for Original Schwartz from age (years) and sex ('M'|'F')
 * Source: egfr.js getOriginalSchwarzK() lines 50-60
 */
export function getOriginalSchwartzK(age, sex) {
  if (age < 1) return 0.45;          // infants <1 y
  if (sex === 'F') return 0.55;       // children + adolescent F
  if (sex === 'M' && age > 13) return 0.7; // adolescent M >13 y
  return 0.55;                        // children + adolescent M <=13 y
}

/**
 * KDIGO stage from eGFR
 * Source: egfr.js getKDIGOStage() lines 63-77
 * @returns {{ stage: string, label: string, emphasis: string }}
 */
export function kdigoStage(egfr) {
  if (egfr >= 90) return { stage: 'G1', label: 'Normal/High', emphasis: 'ok' };
  if (egfr >= 60) return { stage: 'G2', label: 'Mild', emphasis: 'warn' };
  if (egfr >= 45) return { stage: 'G3a', label: 'Mild–Moderate', emphasis: 'warn' };
  if (egfr >= 30) return { stage: 'G3b', label: 'Moderate–Severe', emphasis: 'risk-high' };
  if (egfr >= 15) return { stage: 'G4', label: 'Severe', emphasis: 'risk-high' };
  return { stage: 'G5', label: 'Kidney Failure', emphasis: 'risk-high' };
}


/* ================================================================
   2. Centor / McIsaac strep. Strep/strep.js
   ================================================================ */

/**
 * McIsaac/Centor score
 * Source: strep.js getScore() lines 10-44
 * @param {{ exudate: boolean, lymph: boolean, fever: boolean, noCough: boolean, age: number }} params
 * @returns {number} total score (-1 to +5)
 */
export function strepScore({ exudate, lymph, fever, noCough, age }) {
  var centor = 0;
  if (exudate) centor++;
  if (lymph)   centor++;
  if (fever)   centor++;
  if (noCough) centor++;

  // Age modifier. Source lines 31-35
  var ageModifier = 0;
  if (age >= 3 && age <= 14) ageModifier = 1;
  else if (age >= 15 && age <= 44) ageModifier = 0;
  else if (age >= 45) ageModifier = -1;

  return centor + ageModifier;
}

/**
 * Risk band for McIsaac score
 * Source: strep.js getRiskBand() lines 48-54
 * @returns {{ level: string, percent: string, message: string }}
 */
export function strepBand(score) {
  if (score <= 0) return { level: 'ok',        percent: '1–2.5%',  message: 'Low risk (~1–2.5% strep). No testing or antibiotics recommended' };
  if (score === 1) return { level: 'ok',        percent: '5–10%',   message: 'Low-moderate risk (~5–10% strep). No testing recommended' };
  if (score === 2) return { level: 'warn',      percent: '11–17%',  message: 'Moderate risk (~11–17% strep). RADT recommended' };
  if (score === 3) return { level: 'warn',      percent: '28–35%',  message: 'High risk (~28–35% strep). RADT recommended' };
  /* score >= 4 */  return { level: 'risk-high', percent: '51–53%', message: 'Very high risk (~51–53% strep). RADT strongly recommended' };
}


/* ================================================================
   3. IV Maintenance Fluids. Fluids/fluids.js
   ================================================================ */

/**
 * Holliday-Segar 4-2-1 hourly maintenance
 * Source: fluids.js calculateMaintenance() lines 10-19
 * @returns {number} ml/hr (uncapped)
 */
export function fluidsHourly(weightKg) {
  if (weightKg <= 10) {
    return weightKg * 4;
  } else if (weightKg <= 20) {
    return (10 * 4) + ((weightKg - 10) * 2);
  } else {
    return (10 * 4) + (10 * 2) + ((weightKg - 20) * 1);
  }
}

/**
 * Daily maintenance (hourly × 24, not capped)
 * Source: fluids.js calculateMaintenance() line 21
 */
export function fluidsDaily(weightKg) {
  return fluidsHourly(weightKg) * 24;
}

/**
 * Deficit volume
 * Source: fluids.js calculateDeficit() lines 34-43
 *   dehydrationPercent: mild=5, moderate=10, severe=15, none=0
 *   deficitMl = weightKg × dehydrationPercent × 10
 * @param {number} weightKg
 * @param {'none'|'mild'|'moderate'|'severe'} severity
 * @returns {{ total: number, first8hr: number, next16hr: number }}
 */
export function fluidsDeficit(weightKg, severity) {
  var dehydrationMap = { none: 0, mild: 5, moderate: 10, severe: 15 };
  var pct = dehydrationMap[severity] || 0;
  if (pct === 0) return { total: 0, first8hr: 0, next16hr: 0 };
  var deficitMl = weightKg * pct * 10;
  return {
    total: deficitMl,
    first8hr: deficitMl / 2,
    next16hr: deficitMl / 2,
  };
}


/* ================================================================
   4. Anaphylaxis epinephrine + Broselow. Anaphylaxis/anaphylaxis.js
   ================================================================ */

/**
 * Epinephrine dose by weight
 * Source: anaphylaxis.js calculateEpinephrine()
 *   dose = 0.01 × weight, headline capped at 0.3 mg pediatric max single dose
 *   (0.5 mg applies to adolescents/adults only and is surfaced as a note)
 *   volume = displayDose (same numeric value, 1:1000 = 1 mg/ml)
 * @returns {{ mg: number, ml: number, autoInjector: string }}
 */
export function epiDose(weightKg) {
  var dose = 0.01 * weightKg;
  var displayDose = Math.min(dose, 0.3); // pediatric max single dose cap
  var displayVolume = displayDose;
  return {
    mg: displayDose,
    ml: displayVolume,
    autoInjector: _epiAutoInjector(weightKg),
  };
}

/**
 * Auto-injector recommendation by weight
 * Source: anaphylaxis.js getAutoInjectorRec() lines 26-35
 */
function _epiAutoInjector(weight) {
  if (weight < 7.5)  return 'Ampule preferred (auto-injector dose may exceed 0.01 mg/kg target)';
  if (weight < 15)   return '0.1 mg auto-injector (Auvi-Q 0.1 mg or use ampule)';
  if (weight < 30)   return '0.15 mg auto-injector (EpiPen Jr / Auvi-Q 0.15 mg)';
  return '0.3 mg auto-injector (EpiPen / Auvi-Q 0.3 mg)';
}

/**
 * Broselow zone lookup
 * Source: anaphylaxis.js broselow[] array + calculateBroselow()
 *   Bands are the integer bands published in clinical-specs.md §4B, but
 *   the lookup is contiguous: each band runs [min, next band's min), so
 *   fractional tape lengths at a boundary (58.5, 66.5, 107.5 cm …) resolve
 *   instead of dead-ending. The last band is capped by the 155 cm input
 *   ceiling enforced in the page, so it is applied here too.
 * @returns {{ weight: number, color: string, label: string } | null}
 */
export function broselowZone(lengthCm) {
  var broselow = [
    { min: 50,  max: 58,  weight: 3,    color: '#9ca3af', label: 'Grey' },
    { min: 59,  max: 66,  weight: 4.5,  color: '#fbcfe8', label: 'Pink' },
    { min: 67,  max: 74,  weight: 6.5,  color: '#fca5a5', label: 'Red' },
    { min: 75,  max: 84,  weight: 8.5,  color: '#ddd6fe', label: 'Purple' },
    { min: 85,  max: 95,  weight: 10.5, color: '#fef3c7', label: 'Yellow' },
    { min: 96,  max: 107, weight: 13,   color: '#f9fafb', label: 'White' },
    { min: 108, max: 121, weight: 16.5, color: '#bfdbfe', label: 'Blue' },
    { min: 122, max: 133, weight: 20.5, color: '#fed7aa', label: 'Orange' },
    { min: 134, max: 143, weight: 26,   color: '#bbf7d0', label: 'Green' },
    { min: 144, max: 155, weight: 33,   color: '#a7f3d0', label: 'Green-ext' },
  ];
  if (!(lengthCm >= 50) || lengthCm > 155) return null;
  for (var i = 0; i < broselow.length; i++) {
    var upper = broselow[i + 1] ? broselow[i + 1].min : Infinity;
    if (lengthCm >= broselow[i].min && lengthCm < upper) {
      return { weight: broselow[i].weight, color: broselow[i].color, label: broselow[i].label };
    }
  }
  return null;
}


/* ================================================================
   5. Westley croup + PRAM. Asthma-croup/asthma-croup.js
   ================================================================ */

/**
 * Westley croup score (0-17)
 * Source: asthma-croup.js updateWestleyScore(). Sum of 5 named radio values
 * Items and max values per spec:
 *   stridor:     0|1|2
 *   retractions: 0|1|2|3
 *   airEntry:    0|1|2
 *   cyanosis:    0|4|5
 *   loc:         0|5
 */
export function westleyScore({ stridor, retractions, airEntry, cyanosis, loc }) {
  return stridor + retractions + airEntry + cyanosis + loc;
}

/**
 * Westley band
 * Source: asthma-croup.js scoringRules.westley.bands lines 13-18, getBandInfo() lines 89-97
 */
export function westleyBand(score) {
  var bands = [
    { min: 0,  max: 2,  level: 'ok',        label: 'Mild',                       message: 'Mild croup. Continue observation' },
    { min: 3,  max: 7,  level: 'warn',       label: 'Moderate',                   message: 'Moderate croup. Monitor closely' },
    { min: 8,  max: 11, level: 'risk-high',  label: 'Severe',                     message: 'Severe croup. Consider intervention' },
    { min: 12, max: 17, level: 'risk-high',  label: 'Impending Respiratory Failure', message: 'Impending respiratory failure. Immediate intervention required' },
  ];
  for (var i = 0; i < bands.length; i++) {
    if (score >= bands[i].min && score <= bands[i].max) return bands[i];
  }
  return bands[bands.length - 1];
}

/**
 * PRAM asthma severity score (0-12)
 * Source: asthma-croup.js updatePramScore(). Sum of 5 named radio values
 *   suprasternal: 0|2
 *   scalene:      0|2
 *   airEntry:     0|1|2|3
 *   wheezing:     0|1|2|3
 *   sat:          0|1|2
 */
export function pramScore({ suprasternal, scalene, airEntry, wheezing, sat }) {
  return suprasternal + scalene + airEntry + wheezing + sat;
}

/**
 * PRAM band
 * Source: asthma-croup.js scoringRules.pram.bands lines 20-25, getBandInfo() lines 89-97
 */
export function pramBand(score) {
  var bands = [
    { min: 0, max: 3,  level: 'ok',       label: 'Mild',     message: 'Mild asthma exacerbation. Continue observation' },
    { min: 4, max: 7,  level: 'warn',      label: 'Moderate', message: 'Moderate asthma exacerbation. Monitor closely' },
    { min: 8, max: 12, level: 'risk-high', label: 'Severe',   message: 'Severe asthma exacerbation. Consider intervention' },
  ];
  for (var i = 0; i < bands.length; i++) {
    if (score >= bands[i].min && score <= bands[i].max) return bands[i];
  }
  return bands[bands.length - 1];
}


/* ================================================================
   6. Pediatric GCS + FOUR Score. Coma/coma.js
   ================================================================ */

/**
 * Pediatric GCS total (3-15)
 * Source: coma.js calculateGCS() line 59. Total = eye + motor + verbal
 */
export function pgcsScore({ eye, verbal, motor }) {
  return eye + verbal + motor;
}

/**
 * PGCS band
 * Source: coma.js displayGCSResult() lines 70-78
 *   >=13 → mild/ok
 *   >=9  → moderate/warn
 *   else → severe/risk-high
 */
export function pgcsBand(total) {
  if (total >= 13) return { level: 'ok',        label: 'MILD',     message: 'MILD. Score ' + total + ' (13–15)' };
  if (total >= 9)  return { level: 'warn',       label: 'MODERATE', message: 'MODERATE. Score ' + total + ' (9–12)' };
  return                  { level: 'risk-high',  label: 'SEVERE',   message: 'SEVERE. Score ' + total + ' (≤8). Consider intubation' };
}

/**
 * FOUR Score total (0-16), lower = worse
 * Source: coma.js calculateFOUR() line 143. Total = eye + motor + brainstem + respiration
 */
export function fourScore({ e, m, b, r }) {
  return e + m + b + r;
}

/**
 * FOUR band
 * Source: coma.js displayFOURResult() lines 155-167
 *   >=13 → minimal/ok
 *   >=9  → moderate/warn
 *   >=5  → severe/risk-high
 *   else → critical/level-critical  (source uses 'level-critical' not 'risk-high')
 */
export function fourBand(total) {
  if (total >= 13) return { level: 'ok',             label: 'MINIMAL IMPAIRMENT',               message: 'MINIMAL IMPAIRMENT. Score ' + total + ' (13–16)' };
  if (total >= 9)  return { level: 'warn',            label: 'MODERATE',                         message: 'MODERATE. Score ' + total + ' (9–12)' };
  if (total >= 5)  return { level: 'risk-high',       label: 'SEVERE',                           message: 'SEVERE. Score ' + total + ' (5–8)' };
  return                  { level: 'level-critical',  label: 'HIGHLY PREDICTIVE OF MORTALITY',   message: 'HIGHLY PREDICTIVE OF MORTALITY. Score ' + total + ' (0–4)' };
}


/* ================================================================
   7. UTICalc. Uti/uti.js
   ================================================================ */

/**
 * UTI pre-test score
 * Source: uti.js calculatePreTestScore() lines 65-103
 *
 * sex: 'female' | 'uncircumcised' | 'circumcised'
 * race: 'nonblack' | 'black'
 * ageMonths: number
 * tmaxC: temperature in Celsius
 * feverHours: 'long' (>=48 hr) | 'short'
 * otherSource: 'no' | 'yes'
 */
export function utiPreTestScore({ sex, race, ageMonths, tmaxC, feverHours, otherSource }) {
  var score = 0;

  // Sex. Source lines 69-73
  if (sex === 'female') score += 2;
  else if (sex === 'uncircumcised') score += 2;
  // circumcised = 0

  // Race. Source lines 76-78
  if (race === 'nonblack') score += 1;

  // Age. Source lines 81-82
  if (ageMonths < 12) score += 1;

  // Temperature. Source lines 85-89 (already in Celsius)
  if (tmaxC >= 39) score += 1;

  // Duration. Source lines 92-94
  if (feverHours === 'long') score += 1;

  // Other source. Source lines 97-99
  if (otherSource === 'no') score += 1;

  return score;
}

/**
 * UTI probability band
 * Source: uti.js getProbabilityBand() lines 106-110
 */
export function utiBand(score) {
  if (score <= 1) return { min: '<2%',  max: 2,    level: 'ok',        band: '0–1: <2%' };
  if (score <= 3) return { min: '2%',   max: 5,    level: 'warn',      band: '2–3: 2–5%' };
  if (score <= 5) return { min: '5%',   max: 10,   level: 'warn',      band: '4–5: 5–10%' };
  return                 { min: '>10%', max: null,  level: 'risk-high', band: '≥6: >10%' };
}


/* ================================================================
   8. PECARN. Pecarn/pecarn.js
   ================================================================ */

/**
 * PECARN decision logic
 * Source: pecarn.js calculate() lines 72-98
 *
 * ageStratum: 'lt2' | 'gte2'  (maps to spec 'under2'|'over2')
 * predictors: { step1: string[], step2: string[] } . Non-empty string arrays represent checked boxes
 *
 * @returns {{ tier: number, ciTBI: string, emphasis: string }}
 */
export function pecarnDecision(ageStratum, predictors) {
  var stratum = ageStratum === 'under2' ? 'lt2' : ageStratum; // normalize alias

  var tier, emphasis, ciTBI;

  if (predictors.step1.length > 0) {
    tier = 1;
    emphasis = 'risk-high';
    ciTBI = stratum === 'lt2' ? '~4.4%' : '~4.3%';
  } else if (predictors.step2.length > 0) {
    tier = 2;
    emphasis = 'warn';
    ciTBI = '~0.9%';
  } else {
    tier = 3;
    emphasis = 'ok';
    ciTBI = stratum === 'lt2' ? '<0.02%' : '<0.05%';
  }

  return { tier, ciTBI, emphasis };
}


/* ================================================================
   9. Kaiser EOS. Eos/eos.js
   ================================================================ */

/**
 * Approximate EOS probability (per 1000 live births)
 * Source: eos.js calcApproxProbability() lines 87-143
 *
 * Multiplicative model:
 *   prob = incidence × gaMult × tempMult × romMult × gbsAbxMult
 *   clamped to [0.001, 999]
 *
 * gaMult:
 *   GA < 37: min(1 + (weeksBelow37 × 0.3), 3.0)
 *   GA >= 37: 1.0
 *
 * tempMult:
 *   tempC > 37.5: 1.0 + (degsAbove × 1.5)
 *   else: 1.0
 *
 * romMult:
 *   romHours >= 24: 2.0
 *   romHours >= 18: 1.5
 *   else: 1.0
 *
 * gbsAbxMult:
 *   abx === 'broad_ge4': 0.6
 *   gbs === 'positive' AND abx in ['gbs_lt2','none']: 2.0
 *   else: 1.0
 *
 * @param {{ incidence, ga, tempC, romHours, gbs, abx }} params
 * @returns {number} approximate risk per 1000 live births
 */
export function eosApproxRisk({ incidence, ga, tempC, romHours, gbs, abx }) {
  var prob = incidence;

  // GA modifier
  var gaMult = 1.0;
  if (ga < 37) {
    var weeksBelow37 = 37 - ga;
    gaMult = Math.min(1 + (weeksBelow37 * 0.3), 3.0);
  }
  prob *= gaMult;

  // Temp modifier. Source lines 102-106
  var tempMult = 1.0;
  if (tempC > 37.5) {
    var degsAbove = tempC - 37.5;
    tempMult = 1.0 + (degsAbove * 1.5);
  }
  prob *= tempMult;

  // ROM modifier. Source lines 109-115
  var romMult = 1.0;
  if (romHours >= 24) {
    romMult = 2.0;
  } else if (romHours >= 18) {
    romMult = 1.5;
  }
  prob *= romMult;

  // GBS + abx modifier. Source lines 118-131
  var gbsAbxMult = 1.0;
  if (abx === 'broad_ge4') {
    gbsAbxMult = 0.6;
  } else if (gbs === 'positive' && (abx === 'gbs_lt2' || abx === 'none')) {
    gbsAbxMult = 2.0;
  }
  prob *= gbsAbxMult;

  // Clamp
  return Math.max(0.001, Math.min(999, prob));
}


/* ================================================================
   10. APGAR Score. Calculators/apgar/apgar.js
   ================================================================ */

/**
 * Sum 5 APGAR component scores (each 0–2)
 * @param {{ appearance, pulse, grimace, activity, respiration }} scores
 * @returns {number} 0–10
 */
export function apgarTotal(scores) {
  return scores.appearance + scores.pulse + scores.grimace + scores.activity + scores.respiration;
}

/**
 * APGAR band by total score
 * @returns {{ level: string, label: string }}
 */
export function apgarBand(total) {
  if (total >= 7) return { level: 'ok',        label: 'Normal' };
  if (total >= 4) return { level: 'warn',      label: 'Moderately Depressed' };
  return              { level: 'risk-high',  label: 'Severely Depressed' };
}


/* ================================================================
   11. New Ballard Score. Calculators/ballard/ballard.js
   ================================================================ */

var BALLARD_GA_TABLE = [
  { min: -10, max: -6, ga: 20 },
  { min: -5,  max: -1, ga: 22 },
  { min: 0,   max: 4,  ga: 24 },
  { min: 5,   max: 9,  ga: 26 },
  { min: 10,  max: 14, ga: 28 },
  { min: 15,  max: 19, ga: 30 },
  { min: 20,  max: 24, ga: 32 },
  { min: 25,  max: 29, ga: 34 },
  { min: 30,  max: 34, ga: 36 },
  { min: 35,  max: 39, ga: 38 },
  { min: 40,  max: 44, ga: 40 },
  { min: 45,  max: 49, ga: 42 },
  { min: 50,  max: 55, ga: 44 }
];

/**
 * Map Ballard total score → estimated GA in weeks
 * @param {number} total − range -10 to 50
 * @returns {number} gestational age in weeks
 */
export function ballardScoreToGA(total) {
  for (var i = 0; i < BALLARD_GA_TABLE.length; i++) {
    if (total >= BALLARD_GA_TABLE[i].min && total <= BALLARD_GA_TABLE[i].max) {
      return BALLARD_GA_TABLE[i].ga;
    }
  }
  if (total < -10) return 20;
  return 44;
}

/**
 * GA band for Ballard result
 * @returns {{ level: string, label: string }}
 */
export function ballardGABand(ga) {
  if (ga < 28) return { level: 'risk-high', label: 'Extremely/Very Preterm' };
  if (ga < 32) return { level: 'risk-high', label: 'Very Preterm' };
  if (ga < 37) return { level: 'warn',      label: 'Preterm' };
  if (ga <= 41) return { level: 'ok',       label: 'Term' };
  return              { level: 'warn',      label: 'Post-term' };
}


/* ================================================================
   12. Pediatric BP. Calculators/bp-pediatric/bp-pediatric.js
   ================================================================ */

/**
 * Classify a single BP component vs. percentile thresholds.
 * @param {number} measured  measured mmHg
 * @param {number} p90       90th %ile
 * @param {number} p95       95th %ile
 * @param {boolean} isAdolescent  age >= 13
 * @param {boolean} isSBP    true = SBP, false = DBP
 * @returns {'normal'|'elevated'|'stage1'|'stage2'}
 */
export function bpClassifyComponent(measured, p90, p95, isAdolescent, isSBP) {
  var p95plus12 = p95 + 12;
  if (isAdolescent) {
    if (isSBP && measured >= 140) return 'stage2';
    if (!isSBP && measured >= 90) return 'stage2';
    if (isSBP && measured >= 130) return 'stage1';
    if (!isSBP && measured >= 80) return 'stage1';
  }
  if (measured >= p95plus12) return 'stage2';
  if (measured >= p95)        return 'stage1';
  if (measured >= p90)        return 'elevated';
  if (isSBP && isAdolescent && measured >= 120) return 'elevated';
  return 'normal';
}

/**
 * Return higher of two BP classifications
 */
export function bpHigherClass(a, b) {
  var SEVERITY = { normal: 0, elevated: 1, stage1: 2, stage2: 3 };
  return SEVERITY[a] >= SEVERITY[b] ? a : b;
}


/* ================================================================
   13. Wong-Baker FACES Pain Scale. Calculators/pain-faces/pain-faces.js
   ================================================================ */

/**
 * Pain category from score
 * @param {number} score  0, 2, 4, 6, 8, or 10
 * @returns {{ level: string, category: string }}
 */
export function painCategory(score) {
  if (score === 0)  return { level: 'ok',        category: 'No Pain' };
  if (score <= 3)   return { level: 'ok',        category: 'Mild Pain' };
  if (score <= 6)   return { level: 'warn',      category: 'Moderate Pain' };
  return                   { level: 'risk-high', category: 'Severe Pain' };
}


/* ================================================================
   14. RDAI. Calculators/rdai/rdai.js
   ================================================================ */

/**
 * Sum RDAI components
 * @param {{ wheezingLocation, wheezingExtent, supraclavicular, intercostal, subcostal }} s
 * @returns {number} 0–11
 */
export function rdaiTotal(s) {
  return s.wheezingLocation + s.wheezingExtent + s.supraclavicular + s.intercostal + s.subcostal;
}

/**
 * RDAI severity band
 * @returns {{ level: string, label: string }}
 */
export function rdaiBand(total) {
  if (total <= 3) return { level: 'ok',        label: 'Mild' };
  if (total <= 8) return { level: 'warn',      label: 'Moderate' };
  return                  { level: 'risk-high', label: 'Severe' };
}


/* ================================================================
   15. Bilirubin AAP-2022. Bili/bili.js
   ================================================================ */

/**
 * Linear interpolation of a piecewise threshold curve.
 * Mirrors bili.js interpolateThreshold() lines 27-38.
 * Curve clamps below first point and above last point.
 * @param {Array<{age:number,threshold:number}>} curve
 * @param {number} age postnatal age in hours
 * @returns {number|null}
 */
export function biliInterpolateThreshold(curve, age) {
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

/**
 * Pick phototherapy + exchange threshold curves by GA + risk-factor flag.
 * Mirrors bili.js calculate() lines 54-59.
 * @param {object} thresholdData parsed bili-thresholds.json
 * @param {string} gaKey e.g. '38wk'
 * @param {boolean} hasRisk
 */
export function biliCurves(thresholdData, gaKey, hasRisk) {
  var photoSet = hasRisk ? thresholdData.phototherapy.withRiskFactors : thresholdData.phototherapy.noRiskFactors;
  var exchSet  = hasRisk ? thresholdData.exchangeTransfusion.withRiskFactors : thresholdData.exchangeTransfusion.noRiskFactors;
  return {
    photo: photoSet[gaKey] || null,
    exch:  exchSet[gaKey]  || null,
  };
}

/**
 * Risk classification for a TSB measurement vs. thresholds.
 * Mirrors bili.js displayResults() lines 84-97.
 * @returns {'above-exchange'|'above-photo'|'approaching'|'low'}
 */
export function biliClassify(tsb, photoThreshold, exchThreshold) {
  if (tsb >= exchThreshold)            return 'above-exchange';
  if (tsb >= photoThreshold)           return 'above-photo';
  if (tsb >= photoThreshold * 0.85)    return 'approaching';
  return                                      'low';
}

/* Bhutani 1999 gates, mirroring bili.js BHUTANI_* constants. */
export const BHUTANI_MIN_HOURS = 12;
export const BHUTANI_MAX_HOURS = 144;
export const BHUTANI_MIN_GA_WEEKS = 35;
export const BHUTANI_TOLERANCE_MGDL = 0.3;

/**
 * Bhutani 1999 risk zone for an hour-specific TSB.
 * Mirrors bili.js bhutaniZone(), which reads the nomogram from module scope;
 * here the parsed data/bili-bhutani.json is passed in as the 4th argument.
 *
 * Source: Bhutani VK, Johnson L, Sivieri EM. Pediatrics. 1999;103(1):6-14,
 * Figure 2. Zones: low <40th, low-intermediate 40th-<75th, high-intermediate
 * 75th-<95th, high >=95th. Values are digitized from the figure, so a TSB
 * within toleranceMgDl BELOW the next track up is flagged near-boundary (the
 * only side on which "treat as the higher zone" is a supported call).
 *
 * @param {number} hours postnatal age, hours
 * @param {number} tsb mg/dL
 * @param {number} gaWeeks gestational age, weeks
 * @param {object} nomogram parsed bili-bhutani.json
 */
export function bhutaniZone(hours, tsb, gaWeeks, nomogram) {
  if (!nomogram || !nomogram.percentiles) {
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

  var p = nomogram.percentiles;
  var p40 = biliInterpolateThreshold(p.p40, hours);
  var p75 = biliInterpolateThreshold(p.p75, hours);
  var p95 = biliInterpolateThreshold(p.p95, hours);
  if (p40 === null || p75 === null || p95 === null) {
    return { applicable: false, reason: 'Not applicable: no nomogram values at ' + hours + ' hours.' };
  }

  var zone, label, range;
  if (tsb >= p95)      { zone = 'high';              label = 'High';              range = 'at or above the 95th percentile'; }
  else if (tsb >= p75) { zone = 'high-intermediate'; label = 'High-intermediate'; range = '75th to <95th percentile'; }
  else if (tsb >= p40) { zone = 'low-intermediate';  label = 'Low-intermediate';  range = '40th to <75th percentile'; }
  else                 { zone = 'low';               label = 'Low';               range = 'below the 40th percentile'; }

  var tol = typeof nomogram.toleranceMgDl === 'number'
    ? nomogram.toleranceMgDl : BHUTANI_TOLERANCE_MGDL;
  /* Mirrors bili.js: only the BELOW side warrants "treat as the higher zone".
     A TSB just ABOVE a track is already reported as the higher zone, and the
     top (>=95th) zone has no higher zone at all, so the gap is measured up to
     the nearest track ABOVE the TSB rather than symmetrically.
     1e-9 slack: an exactly-at-tolerance gap can land at 0.30000000000000004
     in binary floating point. */
  var above = [p40, p75, p95].filter(function (v) { return v > tsb; });
  var gapAbove = above.length ? Math.min.apply(null, above) - tsb : Infinity;

  return {
    applicable: true,
    zone: zone,
    label: label,
    percentileRange: range,
    p40: p40,
    p75: p75,
    p95: p95,
    toleranceMgDl: tol,
    nearBoundary: gapAbove <= tol + 1e-9,
    approximate: true
  };
}

/**
 * AAP 2022 Figure 7 follow-up band for a positive
 * (phototherapy threshold - TSB) margin in mg/dL.
 * Mirrors bili.js followUpBand(); bands come from
 * data/bili-aap2022-followup.json postdischargeFollowUp.bands.
 * Source: Kemper AR et al. Pediatrics 2022;150:e2022058859, Fig 7 + KAS 24.
 * @returns {object|null} the matching band, or null when the margin is <= 0
 *   (that branch exits Fig 7 to "begin phototherapy") or bands are missing.
 */
export function aapFollowUpBand(marginBelowPhoto, bands) {
  if (!bands || !bands.length || !(marginBelowPhoto > 0)) return null;
  var m = Math.round(marginBelowPhoto * 10) / 10;
  if (m < bands[0].minMgDl) m = bands[0].minMgDl;
  for (var i = 0; i < bands.length; i++) {
    var b = bands[i];
    if (m >= b.minMgDl && (b.maxMgDl === null || b.maxMgDl === undefined || m <= b.maxMgDl)) return b;
  }
  return null;
}

/**
 * Figure 7 sub-row resolution. Mirrors bili.js followUpSubrows(): age-keyed
 * sub-rows resolve against the infant's age; discharge-timing sub-rows are
 * returned in full because the page never collects a planned discharge time.
 */
export function aapFollowUpSubrows(band, age) {
  var rows = (band && band.subrows) || [];
  var ageKeyed = rows.filter(function (r) { return /^Age /.test(r.condition); });
  if (!ageKeyed.length) return rows;
  var wanted = age < 24 ? /<24/ : />=24/;
  var picked = ageKeyed.filter(function (r) { return wanted.test(r.condition); });
  return picked.length ? picked : ageKeyed;
}


/* ================================================================
   16. LMS Z-score / percentile. Shared/lms.js + Growth/growth.js
   ================================================================ */

/**
 * Standard normal CDF via Abramowitz–Stegun. Mirrors shared/lms.js lines 10-20.
 */
export function lmsNormCDF(z) {
  if (z < -6) return 0;
  if (z > 6)  return 1;
  var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  var a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  var sign = z < 0 ? -1 : 1;
  z = Math.abs(z) / Math.sqrt(2);
  var t = 1.0 / (1.0 + p * z);
  var y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
  return 0.5 * (1.0 + sign * y);
}

/**
 * LMS interpolation. Mirrors shared/lms.js interpolateLMS() lines 56-76.
 */
export function lmsInterpolate(table, age) {
  if (!table || table.length === 0) return null;
  if (age <= table[0].age) return { L: table[0].L, M: table[0].M, S: table[0].S };
  if (age >= table[table.length - 1].age) {
    var last = table[table.length - 1];
    return { L: last.L, M: last.M, S: last.S };
  }
  for (var i = 0; i < table.length - 1; i++) {
    if (age >= table[i].age && age <= table[i + 1].age) {
      var frac = (age - table[i].age) / (table[i + 1].age - table[i].age);
      return {
        L: table[i].L + frac * (table[i + 1].L - table[i].L),
        M: table[i].M + frac * (table[i + 1].M - table[i].M),
        S: table[i].S + frac * (table[i + 1].S - table[i].S)
      };
    }
  }
  return null;
}

/**
 * LMS z-score formula. Mirrors shared/lms.js zScore() lines 79-86.
 *   Z = ((value/M)^L − 1) / (L·S)        when |L| ≥ 0.001
 *   Z = ln(value/M) / S                  when |L| < 0.001
 */
export function lmsZScore(value, L, M, S) {
  if (M <= 0 || S <= 0 || value <= 0) return null;
  if (Math.abs(L) < 0.001) {
    return Math.log(value / M) / S;
  }
  return (Math.pow(value / M, L) - 1) / (L * S);
}

/**
 * Inverse: value at a given z. Mirrors shared/lms.js valueFromZ() lines 89-94.
 */
export function lmsValueFromZ(z, L, M, S) {
  if (Math.abs(L) < 0.001) return M * Math.exp(S * z);
  return M * Math.pow(1 + L * S * z, 1 / L);
}

/**
 * Wrapper combining interpolate → z-score → CDF percentile.
 * Mirrors shared/lms.js LMS.calculate() lines 105-117.
 * @returns {{z:number, percentile:number}|null}
 */
export function lmsCalculate(table, age, value) {
  var lms = lmsInterpolate(table, age);
  if (!lms) return null;
  var z = lmsZScore(value, lms.L, lms.M, lms.S);
  if (z === null) return null;
  z = Math.max(-5, Math.min(5, z));
  return {
    z: Math.round(z * 100) / 100,
    percentile: Math.round(lmsNormCDF(z) * 10000) / 100,
    lms: lms,
  };
}


/* ================================================================
   17. Gestational Age math. Ga-calc/ga-calc.js
   ================================================================ */

var GA_MS_PER_DAY = 86400000;

/**
 * Round whole-day diff between two Date objects. Mirrors ga-calc.js daysBetween() lines 15-17.
 */
export function gaDaysBetween(d1, d2) {
  return Math.round((d2.getTime() - d1.getTime()) / GA_MS_PER_DAY);
}

/**
 * Add days to a Date (returns new Date). Mirrors ga-calc.js addDays() lines 19-23.
 */
export function gaAddDays(date, days) {
  var d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * EDD from LMP: EDD = LMP + 280 days (Naegele's rule).
 */
export function gaEddFromLmp(lmp) { return gaAddDays(lmp, 280); }

/**
 * LMP from EDD: LMP = EDD − 280 days.
 */
export function gaLmpFromEdd(edd) { return gaAddDays(edd, -280); }

/**
 * Term status. Mirrors ga-calc.js calculate() line 124.
 *   <259  preterm    (<37 wk)
 *   <273  early term (37 0/7 – 38 6/7)
 *   <287  full term  (39 0/7 – 40 6/7)
 *   <294  late term  (41 0/7 – 41 6/7)
 *   else  post-term  (≥42 0/7)
 */
export function gaTermStatus(gaAtBirthDays) {
  if (gaAtBirthDays < 259) return 'Preterm';
  if (gaAtBirthDays < 273) return 'Early term';
  if (gaAtBirthDays < 287) return 'Full term';
  if (gaAtBirthDays < 294) return 'Late term';
  return 'Post-term';
}

/**
 * Corrected age in days (preterm-only). Mirrors ga-calc.js lines 137-141.
 *   correction = 280 − gaAtBirthDays
 *   correctedDays = chronologicalDays − correction
 *   Negative result means baby has not yet reached term equivalent.
 */
export function gaCorrectedDays(gaAtBirthDays, chronologicalDays) {
  var correction = 280 - gaAtBirthDays;
  return chronologicalDays - correction;
}

/**
 * Trimester from current GA in days. Mirrors ga-calc.js line 112.
 *   <98   1st
 *   <196  2nd
 *   else  3rd
 */
export function gaTrimester(currentGaDays) {
  if (currentGaDays < 98) return '1st';
  if (currentGaDays < 196) return '2nd';
  return '3rd';
}


/* ================================================================
   18. Catch-up vaccine intervals. Catch-up/catch-up-engine.js
   The engine itself is UMD-exported and pure; we re-expose two
   small helpers here, but the test file imports the engine directly.
   ================================================================ */

/**
 * Lookup a CDSI antigen by id from a parsed cdsi-antigens.json.
 * Tests use this to assert min-age + min-interval match the data file.
 */
export function cdsiAntigen(parsed, id) {
  if (!parsed || !Array.isArray(parsed.antigens)) return null;
  for (var i = 0; i < parsed.antigens.length; i++) {
    if (parsed.antigens[i].id === id) return parsed.antigens[i];
  }
  return null;
}

/**
 * Earliest legal date for the n-th dose given a date-of-birth and an antigen
 * record (1-indexed dose number). Combines minAges[n-1] with minIntervals
 * relative to a prior dose date.
 *   - If priorDoseDate is null, the floor is dob + minAges[n-1] days.
 *   - If priorDoseDate is provided, the floor is the later of dob+minAge and
 *     priorDoseDate + minIntervals[n-2].
 */
export function cdsiEarliestDoseDate(antigen, doseNum, dob, priorDoseDate) {
  if (!antigen || doseNum < 1 || doseNum > antigen.totalDoses) return null;
  var minAgeDays = antigen.minAges[doseNum - 1];
  if (typeof minAgeDays !== 'number') return null;
  var floorByAge = gaAddDays(dob, minAgeDays);
  if (doseNum === 1 || !priorDoseDate) return floorByAge;
  var intervalDays = antigen.minIntervals[doseNum - 2];
  if (typeof intervalDays !== 'number') return floorByAge;
  var floorByInterval = gaAddDays(priorDoseDate, intervalDays);
  return floorByAge.getTime() > floorByInterval.getTime() ? floorByAge : floorByInterval;
}


/* ================================================================
   19. Weight-based dosing. Dosing/dosing.js
   ================================================================ */

/**
 * Single-dose mg from weight × dosePerKg, capped at maxSingleDose.
 * Mirrors dosing.js calculate() lines 48-51.
 *   raw = weightKg * dosePerKg
 *   dose = round(raw * 10) / 10           // 1-decimal
 *   if dose > maxSingleDose → dose = maxSingleDose, capped=true
 * @param {number} weightKg
 * @param {{dosePerKg:number, maxSingleDose:number}} med
 * @returns {{ mg:number, capped:boolean }}
 */
export function dosingSingle(weightKg, med) {
  var raw = weightKg * med.dosePerKg;
  var dose = Math.round(raw * 10) / 10;
  var capped = dose > med.maxSingleDose;
  if (capped) dose = med.maxSingleDose;
  return { mg: dose, capped: capped };
}

/**
 * Volume per dose from a concentration entry.
 * Mirrors dosing.js calculate() lines 54-65.
 *   if mgPerMl: vol = dose / mgPerMl   (unit 'mL')
 *   if mgPerTab: vol = dose / mgPerTab (unit 'tab(s)')
 * @param {number} doseMg
 * @param {{mgPerMl?:number, mgPerTab?:number, label:string}} conc
 */
export function dosingVolume(doseMg, conc) {
  if (conc.mgPerMl) {
    return { volume: Math.round((doseMg / conc.mgPerMl) * 10) / 10, unit: 'mL' };
  }
  if (conc.mgPerTab) {
    return { volume: Math.round((doseMg / conc.mgPerTab) * 10) / 10, unit: 'tab(s)' };
  }
  return { volume: null, unit: null };
}

/**
 * lb→kg conversion (matches dosing.js line 27).
 */
export function dosingLbToKg(lb) {
  return Math.round(lb * 0.453592 * 100) / 100;
}

/* ── Mid-parental (target) height ───────────────────────────────────
   Tanner JM, Goldstein H, Whitehouse RH. Standards for children's
   height at ages 2-9 years allowing for heights of parents. Arch Dis
   Child. 1970 Dec;45(244):755-762. PMID 5491878.
   Constants live in data/mid-parental-height.json (constant_cm = 13,
   target_range.used_in_this_dataset_cm = 8.5, unit_conversion
   .cm_per_inch = 2.54, input_plausibility.derived_bounds); they are
   defaulted here so these stay pure functions, and the vitest suite
   asserts the defaults still match that file. */

/**
 * Target adult height from the biological parents' heights.
 * Mirrors mid-parental-height.js targetHeight() (male: half + 13/2,
 * female: half - 13/2, rounded to 2 dp).
 *   male:   (father_cm + mother_cm + 13) / 2
 *   female: (father_cm + mother_cm - 13) / 2
 * @param {number} motherCm
 * @param {number} fatherCm
 * @param {'male'|'female'} sex
 * @param {number} [constantCm] - data/mid-parental-height.json formula.constant_cm
 * @returns {number} target height in cm, 2 dp
 */
export function midParentalHeight(motherCm, fatherCm, sex, constantCm = 13) {
  const half = (motherCm + fatherCm) / 2;
  const adj = sex === 'male' ? constantCm / 2 : -constantCm / 2;
  return Math.round((half + adj) * 100) / 100;
}

/**
 * Expected adult-height range around the target (Tanner 1970: +/- 8.5 cm).
 * Mirrors mid-parental-height.js targetRange().
 * NOTE this band is conditional on the parents' heights (within-family
 * variance), NOT a percentile band on the population growth chart. See
 * target_range.primary.reference_frame in the JSON.
 * @param {number} targetCm
 * @param {number} [bandCm] - target_range.used_in_this_dataset_cm
 * @returns {{low:number, high:number}}
 */
export function midParentalRange(targetCm, bandCm = 8.5) {
  return {
    low: Math.round((targetCm - bandCm) * 100) / 100,
    high: Math.round((targetCm + bandCm) * 100) / 100
  };
}

/**
 * Inch -> cm for the height inputs (exact SI definition, 2.54 cm/in).
 * Mirrors mid-parental-height.js toCm() for unit === 'in'.
 * @param {number} inches
 * @param {number} [cmPerInch]
 * @returns {number} cm, 2 dp
 */
export function midParentalInToCm(inches, cmPerInch = 2.54) {
  return Math.round(inches * cmPerInch * 100) / 100;
}

/**
 * Population gate on a parental height, in whichever unit was entered.
 * Mirrors mid-parental-height.js readHeight()'s bounds check, which reads
 * input_plausibility.derived_bounds from the JSON. This is a data-entry
 * gate (catches inches typed into the cm field and vice versa), not a
 * clinical threshold.
 * @param {number} value
 * @param {'cm'|'in'} unit
 * @param {{parental_height_cm:{min:number,max:number}, parental_height_in:{min:number,max:number}}} [bounds]
 * @returns {boolean} true when the value is inside the plausible window
 */
export function midParentalHeightPlausible(value, unit = 'cm', bounds = {
  parental_height_cm: { min: 120, max: 220 },
  parental_height_in: { min: 47.2, max: 86.6 }
}) {
  if (typeof value !== 'number' || Number.isNaN(value)) return false;
  const b = unit === 'in' ? bounds.parental_height_in : bounds.parental_height_cm;
  return value >= b.min && value <= b.max;
}
