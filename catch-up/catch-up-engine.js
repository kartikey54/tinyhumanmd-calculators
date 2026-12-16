/* ================================================================
   TinyHumanMD | Catch-Up Immunization Engine
   Pure logic for planning and age-boundary rules.

   Dose-DATE aware (issue #39). The engine accepts, per antigen, the
   date each prior dose was given. Age-at-dose and real intervals are
   what ACIP catch-up validity actually turns on, so several rules
   (Hib >=12/15 mo, MenACWY >=16 yr, HPV age at dose 1, DTaP/IPV final
   dose >=4 yr, HepB dose-3 spacing, live-vaccine 28-day spacing)
   cannot be evaluated from a dose COUNT alone.

   Counts still work: pass receivedByVaccine and the engine degrades to
   the old count-only behaviour, flagging which rules it could not
   evaluate via result.unresolved.
   ================================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.TinyCatchupEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MS_PER_DAY = 86400000;

  var AGE_12_MO = 365;
  var AGE_15_MO = 456;
  var AGE_24_MO = 730;
  var AGE_4_YR = 1461;
  var AGE_7_YR = 2557;
  var AGE_9_YR = 3287;
  var AGE_10_YR = 3653;
  var AGE_11_YR = 4018;
  var AGE_13_YR = 4748;
  var AGE_15_YR = 5479;
  var AGE_16_YR = 5844;
  var AGE_18_YR = 6574;
  var AGE_26_YR = 9497;

  /* ACIP 4-day grace period: a dose given up to 4 days before the
     minimum age or minimum interval is still valid. It does NOT apply
     to the rotavirus maximum ages, nor to the 28-day live-vaccine
     spacing rule. */
  var GRACE_DAYS = 4;

  /* Live vaccines subject to the "same day, or >=28 days apart" rule.
     Live INJECTABLE and intranasal only. Live ORAL vaccines (rotavirus,
     oral typhoid) are NOT subject to it. */
  var LIVE_SPACING_IDS = ['mmr', 'var', 'mmrv', 'laiv', 'yf'];
  var LIVE_SPACING_DAYS = 28;

  var SERIES = [
    {
      id: 'hepb', name: 'Hepatitis B', abbr: 'HepB', totalDoses: 3,
      brands: 'Engerix-B, Recombivax HB, Heplisav-B (>=18 yr); combination: Pediarix, Vaxelis, Twinrix (>=18 yr)',
      minAge: [0, 28, 168],
      minInterval: [28, 56],
      recAge: [0, 30, 180],
      notes: 'Min age for dose 3: 24 weeks. Min interval dose 1->3: 16 weeks.',
      intervalHint: 'Minimum 4 weeks between dose 1->2; final dose constraints apply.',
      caveats: [
        'Standard series is 3 doses; final dose at <strong>&ge;24 weeks</strong>.',
        'Dose 3 must also be <strong>&ge;16 weeks after dose 1</strong> and <strong>&ge;8 weeks after dose 2</strong>.',
        'Adolescents <strong>&ge;11 years</strong> may use 2-dose adult formulation (0, 6 months).'
      ]
    },
    {
      id: 'rv', name: 'Rotavirus', abbr: 'RV', totalDoses: 3,
      brands: 'RotaTeq (RV5, 3-dose series at 2/4/6 months); Rotarix (RV1, 2-dose series at 2/4 months). Both are live oral vaccines.',
      minAge: [42, 70, 98],
      minInterval: [28, 28],
      recAge: [60, 120, 180],
      maxAge: 244,
      maxFirstDose: 104,
      liveOral: true,
      notes: 'Max age for dose 1: 14 weeks 6 days. Do not initiate the first dose of rotavirus vaccine at >=15 weeks of age due to increased risk of intussusception. Max age for final dose: 8 months 0 days.',
      intervalHint: 'Minimum 4 weeks between doses. First dose before 15 weeks; final dose by 8 months 0 days.',
      caveats: [
        'Do NOT initiate first dose at <strong>&ge;15 weeks</strong> (intussusception risk).',
        'Maximum age for final dose: <strong>8 months 0 days</strong>.',
        'Rotarix (RV1) is a 2-dose series; RotaTeq (RV5) is 3 doses. The 4-day grace period does <strong>not</strong> apply to these maximum ages.'
      ]
    },
    {
      id: 'dtap', name: 'DTaP', abbr: 'DTaP', totalDoses: 5,
      brands: 'Daptacel, Infanrix; combination: Pediarix, Pentacel, Vaxelis, Kinrix, Quadracel',
      minAge: [42, 70, 98, 365, 1461],
      minInterval: [28, 28, 180, 180],
      recAge: [60, 120, 180, 455, 1461],
      notes: '5th dose not needed if 4th given at age >= 4 years.',
      intervalHint: 'Minimum 4 weeks between doses 1->3; minimum 6 months before doses 4 and 5.',
      caveats: [
        'If Dose 4 at <strong>&ge;4 years</strong> and <strong>&ge;6 months</strong> after Dose 3, Dose 5 NOT needed.',
        'If first tetanus dose at <strong>&ge;7 years</strong>, switch to Tdap/Td catch-up.'
      ]
    },
    {
      id: 'hib', name: 'Hib', abbr: 'Hib', totalDoses: 4,
      brands: 'ActHIB, Hiberix (PRP-T, 3-dose primary); PedvaxHIB (PRP-OMP, 2-dose primary); combination: Pentacel, Vaxelis',
      minAge: [42, 70, 98, 365],
      minInterval: [28, 28, 56],
      recAge: [60, 120, 180, 395],
      maxCatchupAge: 1825,
      maxCatchupMessage: 'Routine Hib catch-up is not recommended at age 5 years or older unless high-risk.',
      notes: 'Dose count depends on vaccine type and on the AGE AT EACH DOSE. PedvaxHIB (PRP-OMP) uses a 2-dose primary series; ActHIB/Hiberix (PRP-T) use 3.',
      intervalHint: 'Minimum 4 weeks between early doses; later intervals depend on age at dose and product.',
      caveats: [
        'Any Hib dose at <strong>&ge;15 months</strong> (healthy child) completes the series.',
        'A dose given at <strong>&ge;12 months</strong> counts differently from one given before 12 months. Enter dose dates so this rule can be applied.',
        'Routine Hib generally not recommended after <strong>5 years</strong> unless high-risk.'
      ]
    },
    {
      id: 'pcv', name: 'Pneumococcal (PCV)', abbr: 'PCV', totalDoses: 4,
      brands: 'Vaxneuvance (PCV15) and Prevnar 20 (PCV20), both from 6 weeks. Capvaxive (PCV21) is an adult product and is NOT part of the child and adolescent schedule: do not substitute it for PCV20 or PPSV23 in a child. No routine combination product contains PCV.',
      minAge: [42, 70, 98, 365],
      minInterval: [28, 28, 56],
      recAge: [60, 120, 180, 395],
      maxCatchupAge: 1825,
      maxCatchupMessage: 'Routine PCV catch-up is generally not recommended at age 5 years or older unless high-risk.',
      notes: 'Additional doses for high-risk children. Dose count depends on age at each prior dose.',
      intervalHint: 'Minimum 4 weeks between early doses; final interval often 8 weeks.',
      caveats: [
        'Healthy child with a PCV dose at <strong>&ge;24 months</strong> is generally complete.',
        'Routine catch-up generally ends before <strong>5 years</strong>; high-risk schedule differs.'
      ]
    },
    {
      id: 'ipv', name: 'Polio (IPV)', abbr: 'IPV', totalDoses: 4,
      brands: 'IPOL; combination: Pediarix, Pentacel, Vaxelis, Kinrix, Quadracel',
      minAge: [42, 70, 98, 1461],
      minInterval: [28, 28, 180],
      recAge: [60, 120, 365, 1461],
      notes: 'Final dose on or after 4th birthday and >= 6 months after previous dose.',
      intervalHint: 'Minimum 4 weeks between early doses; final dose must be at least 6 months after prior dose.',
      caveats: [
        'If Dose 3 at <strong>&ge;4 years</strong> and <strong>&ge;6 months</strong> after Dose 2, Dose 4 not needed.',
        'If first dose at <strong>&ge;4 years</strong>, only 2 additional doses are needed; catch-up through <strong>18 years</strong>.'
      ]
    },
    {
      id: 'mmr', name: 'MMR', abbr: 'MMR', totalDoses: 2,
      brands: 'M-M-R II or Priorix; combination: ProQuad (MMRV, 12 months through 12 years)',
      /* Dose 2 has NO minimum age of 4 years: 4-6 years is the recommended
         age only, and the catch-up minimum is 4 weeks after dose 1 at any
         age. 393 = 12 months + 28 days is the absolute floor, used when
         dose 1 carries no date. */
            validityMinAge: [365, null],
      minAge: [365, 393],
      minInterval: [28],
      recAge: [395, 1461],
      liveVaccine: true,
      notes: 'Live vaccine. If two live injectable/intranasal vaccines are not given the same day, space them 28+ days apart. 4-6 years is the recommended age for dose 2, not a minimum: the catch-up minimum is 4 weeks after dose 1.',
      intervalHint: 'Minimum 4 weeks between doses.',
      caveats: [
        'Unvaccinated child <strong>&ge;12 months</strong>: initiate now; total 2-dose series.',
        'A dose given <strong>before 12 months</strong> does not count toward the routine series (travel doses included).',
        'Dose 1 under 4 years: give separate MMR + VAR, not MMRV (febrile-seizure risk).'
      ]
    },
    {
      id: 'var', name: 'Varicella', abbr: 'VAR', totalDoses: 2,
      brands: 'Varivax; combination: ProQuad (MMRV)',
      /* As with MMR, 4-6 years is the recommended age for dose 2, not a
         minimum. Floor is 12 months + 3 months. */
            validityMinAge: [365, null],
      minAge: [365, 456],
      minInterval: [90],
      recAge: [395, 1461],
      liveVaccine: true,
      notes: 'Min interval: 3 months if under 13, 4 weeks if 13 or older. 4-6 years is the recommended age for dose 2, not a minimum.',
      intervalHint: 'Minimum interval: 3 months if under 13; 4 weeks if 13 or older.',
      caveats: [
        'Unvaccinated at <strong>&ge;13 years</strong>: 2-dose series, minimum 4 weeks apart.',
        'A dose given <strong>before 12 months</strong> does not count.',
        'Younger children: standard 2-dose schedule, minimum 3 months apart.'
      ]
    },
    {
      id: 'hepa', name: 'Hepatitis A', abbr: 'HepA', totalDoses: 2,
      brands: 'Havrix, Vaqta; combination: Twinrix (>=18 yr)',
            validityMinAge: [365, null],
      minAge: [365, 547],
      minInterval: [180],
      recAge: [365, 547],
      notes: '2-dose series. Min interval 6 months.',
      caveats: [
        'Minimum age 12 months; minimum interval <strong>6 months</strong>.'
      ]
    },
    {
      id: 'menacwy', name: 'Meningococcal ACWY', abbr: 'MenACWY', totalDoses: 2,
      brands: 'MenQuadfi (MenACWY-TT) and Menveo (MenACWY-CRM); Penbraya and Penmenvy (MenABCWY) from age 10 years. Menactra is no longer distributed.',
      minAge: [3653, 5844],
      minInterval: [56],
      recAge: [4018, 5844],
      notes: 'Routine at 11-12 with booster at 16. A first or only dose at age >=16 years needs no booster. High-risk may start earlier.',
      intervalHint: 'Minimum 8 weeks between doses in this simplified tool.',
      caveats: [
        'First or only dose at <strong>&ge;16 years</strong>: series complete, <strong>no booster</strong>.',
        'Dose 1 before the 16th birthday: a booster at 16 years is needed.',
        'High-risk children may start as early as 2 months and need a different booster schedule.'
      ]
    },
    {
      id: 'tdap', name: 'Tdap', abbr: 'Tdap', totalDoses: 1,
      brands: 'Adacel, Boostrix (Tdap); Tenivac, TDVAX (Td)',
      minAge: [2557],
      minInterval: [],
      recAge: [4018],
      notes: 'Single dose at 11-12 years. Can give regardless of interval since last Td.',
      intervalHint: 'At age >=7 years, use Tdap/Td catch-up (typically 1-3 total doses based on prior history).',
      caveats: [
        'At age <strong>&ge;7 years</strong> with no prior tetanus doses: 3-dose Tdap/Td catch-up.'
      ]
    },
    {
      id: 'hpv', name: 'HPV', abbr: 'HPV', totalDoses: 3,
      brands: 'Gardasil 9 (9-valent) is the only HPV vaccine distributed in the US.',
      minAge: [3287, 3287, 3287],
      minInterval: [28, 84],
      recAge: [4018, 4200, 4380],
      notes: 'Minimum age is 9 years. Dose count is set by the AGE AT DOSE 1: 2 doses if dose 1 was before the 15th birthday, 3 doses if at 15+.',
      intervalHint: 'Minimum 5 months in 2-dose schedule; 3-dose schedule uses 0, 1-2, and 6 months. Unvaccinated start after age 26 is not routine.',
      caveats: [
        'Dose 1 <strong>before 15 years</strong>: 2-dose series (minimum 5-month interval).',
        'Dose 1 <strong>at/after 15 years</strong>: 3-dose series; routine through <strong>26 years</strong>.',
        'Immunocompromising conditions: 3 doses regardless of age at dose 1.',
        'If unvaccinated and <strong>older than 26 years</strong>, routine catch-up start is not recommended.'
      ]
    }
  ];

  /* ── Combination products (issue #41B) ───────────────────────
     A child given Pentacel and recorded only as "DTaP" is
     under-counted on Hib and IPV; the plan then demands doses the
     child already had. Recording the product credits every antigen
     it contains. maxAgeDays / minAgeDays are the FDA-licensed limits
     that matter when planning a catch-up series. */
  var COMBO_PRODUCTS = [
    { id: 'pediarix', brand: 'Pediarix', generic: 'DTaP-HepB-IPV',
      antigens: ['dtap', 'hepb', 'ipv'],
      minAgeDays: 42, maxAgeDays: 2557,
      caveat: 'Licensed 6 weeks through 6 years. Not for the birth HepB dose and not for doses 4-5 of DTaP.' },
    { id: 'pentacel', brand: 'Pentacel', generic: 'DTaP-IPV/Hib',
      antigens: ['dtap', 'ipv', 'hib'],
      minAgeDays: 42, maxAgeDays: 1825,
      caveat: 'Licensed 6 weeks through 4 years (through the 5th birthday). Cannot be used at age 5 years or older.' },
    { id: 'vaxelis', brand: 'Vaxelis', generic: 'DTaP-IPV-Hib-HepB',
      antigens: ['dtap', 'ipv', 'hib', 'hepb'],
      minAgeDays: 42, maxAgeDays: 1825,
      caveat: 'Licensed 6 weeks through 4 years, for the 3-dose primary series only. Not licensed for the Hib booster dose.' },
    { id: 'kinrix', brand: 'Kinrix', generic: 'DTaP-IPV',
      antigens: ['dtap', 'ipv'],
      minAgeDays: 1461, maxAgeDays: 2557,
      caveat: 'Licensed 4 through 6 years, for DTaP dose 5 and IPV dose 4 only.' },
    { id: 'quadracel', brand: 'Quadracel', generic: 'DTaP-IPV',
      antigens: ['dtap', 'ipv'],
      minAgeDays: 1461, maxAgeDays: 2557,
      caveat: 'Licensed 4 through 6 years, for DTaP dose 5 and IPV dose 4 or 5.' },
    { id: 'proquad', brand: 'ProQuad', generic: 'MMRV',
      antigens: ['mmr', 'var'],
      minAgeDays: 365, maxAgeDays: 4747,
      live: true,
      caveat: 'Licensed 12 months through 12 years. For dose 1 at 12-47 months ACIP prefers separate MMR + VAR (higher febrile-seizure risk). Minimum interval between MMRV doses is 3 months.' },
    { id: 'twinrix', brand: 'Twinrix', generic: 'HepA-HepB',
      antigens: ['hepa', 'hepb'],
      minAgeDays: 6574, maxAgeDays: null,
      caveat: 'Licensed for age 18 years and older only. Uses a 3-dose schedule (0, 1, 6 months).' }
  ];

  /* ── High-risk conditions (special-population filter) ────────
     These change the schedule materially. The engine does NOT silently
     recompute a high-risk schedule: dose counts for these children
     depend on prior product, timing and specialist input, and a wrong
     automatic number is more dangerous than an explicit warning. It
     surfaces the specific deltas to check instead. */
  var CONDITIONS = [
    { id: 'sickle-cell', label: 'Sickle cell disease',
      affects: ['pcv', 'hib', 'menacwy', 'menb'],
      note: 'Counts as functional asplenia. Extra PCV doses plus a polysaccharide-class dose from age 2 years, ' +
        'with a second polysaccharide dose 5 years later. Extra Hib doses at 12-59 months, and 1 dose for an ' +
        'unvaccinated child at 5 years or older. MenACWY from age 2 months (Menveo) with a booster 3 years after ' +
        'the primary series then every 5 years. MenB from age 10 years only, boosted 1 year after the series then ' +
        'every 2-3 years. Not a contraindication to MMR, MMRV, varicella or rotavirus; only live attenuated ' +
        'influenza (LAIV) is barred.' },
    { id: 'asplenia', label: 'Anatomic or functional asplenia / splenectomy',
      affects: ['pcv', 'hib', 'menacwy', 'menb'],
      note: 'Same additions as sickle cell disease. For an ELECTIVE splenectomy, an unvaccinated person aged ' +
        '15 months or older needs 1 Hib dose, preferably at least 14 days before the procedure. Not a ' +
        'contraindication to MMR, MMRV, varicella or rotavirus; only LAIV is barred.' },
    { id: 'complement', label: 'Complement deficiency or complement inhibitor (eculizumab, ravulizumab)',
      affects: ['menacwy', 'menb'],
      note: 'Highest meningococcal risk group. MenACWY from age 2 months with boosters while risk persists, and ' +
        'MenB from age 10 years only. Meningococcal vaccines should be given at least 2 weeks BEFORE the first ' +
        'dose of a complement inhibitor. Vaccination does not remove the need for antibiotic prophylaxis. Extra ' +
        'Hib doses apply only at ages 12-59 months for this group, not to older children.' },
    { id: 'hiv', label: 'HIV infection',
      affects: ['pcv', 'mmr', 'var', 'hpv', 'menacwy', 'hib'],
      note: 'Extra PCV doses plus the polysaccharide-class doses. MenACWY from age 2 months with boosters. Extra ' +
        'Hib doses at 12-59 months, and 1 dose for an unvaccinated child aged 5-18 years. HPV is a 3-dose series ' +
        'regardless of the age at dose 1. MMR and varicella depend on CD4 count and are contraindicated in severe ' +
        'immunosuppression. HIV alone is NOT a MenB indication. LAIV is contraindicated.' },
    { id: 'immunocompromised', label: 'Severe immunocompromise (transplant, chemotherapy, high-dose steroids, B-cell depleting therapy)',
      affects: ['mmr', 'var', 'hpv', 'pcv', 'hib'],
      note: 'Live vaccines (MMR, varicella, MMRV, LAIV, rotavirus) are generally CONTRAINDICATED. HPV is a 3-dose ' +
        'series regardless of the age at dose 1. Any dose given within 14 days before starting, or during, ' +
        'chemotherapy or radiation must be REPEATED at least 3 months after therapy ends, so it should not be ' +
        'counted here. After a stem cell transplant the child is fully re-immunised rather than caught up. ' +
        'Timing relative to therapy requires specialist input.' },
    { id: 'cochlear', label: 'Cochlear implant',
      affects: ['pcv'],
      note: 'Pneumococcal additions only, including a polysaccharide-class dose from age 2 years, and no second ' +
        'polysaccharide dose at 5 years for this group. Complete before implantation where possible. This is NOT ' +
        'a Hib or MenACWY indication. LAIV is contraindicated.' },
    { id: 'csf-leak', label: 'Cerebrospinal fluid leak',
      affects: ['pcv'],
      note: 'Pneumococcal additions only. Commonly mistaken for a meningococcal indication: it is not, and it is ' +
        'not a Hib indication either. LAIV is contraindicated.' },
    { id: 'renal', label: 'Chronic renal failure, nephrotic syndrome or maintenance dialysis',
      affects: ['pcv', 'hepb'],
      note: 'Pneumococcal additions apply; dialysis and nephrotic syndrome fall in the higher-risk group that ' +
        'also gets a second polysaccharide dose 5 years later. Hepatitis B needs higher-dose or additional doses ' +
        'with serologic follow-up on dialysis. Not a Hib indication. LAIV is a precaution rather than a bar.' }
  ];

  /* ── RSV monoclonal antibody ──────────────────────────────────
     Nirsevimab and clesrovimab are passive antibody, a single seasonal
     dose rather than a series, so they are not part of SERIES and cannot
     be "caught up". They are surfaced as guidance for age-eligible
     infants because the products are easy to miss.

     Note on prematurity: unlike palivizumab there is NO gestational-age
     threshold and no GA-based tiering. Infants born under 34 weeks use
     the same criteria as term infants and are dosed at chronological
     age; timing is driven by the RSV season, not by gestation. */
  var RSV_MAB_MAX_AGE_FIRST_SEASON = 243;  /* 8 months 0 days */
  var RSV_MAB_MAX_AGE_SECOND_SEASON = 601; /* 19 months, high risk only */

  function rsvMabNote(ageDays, gestationalAgeWeeks) {
    if (ageDays <= RSV_MAB_MAX_AGE_FIRST_SEASON) {
      var t = 'Under 8 months and so age-eligible for RSV monoclonal antibody in the first RSV season, ' +
        'if the pregnant parent did not have RSV vaccine (Abrysvo) at least 14 days before delivery, their status ' +
        'is unknown, or the infant was born within 14 days of it. Either the maternal vaccine or the infant ' +
        'antibody, not routinely both. Products: nirsevimab (Beyfortus) 50 mg under 5 kg or 100 mg at 5 kg and ' +
        'over, dosed on weight AT the time of dosing; or clesrovimab (Enflonsia) 105 mg regardless of weight. ' +
        'Give October through March in most of the continental US: born during the season, 1 dose within a week ' +
        'of birth and ideally during the birth hospitalisation; born outside it, 1 dose shortly before the season.';
      if (gestationalAgeWeeks && gestationalAgeWeeks < 34) {
        t += ' Prematurity does not change this. There is no gestational-age threshold and no gestational-age ' +
             'tiering, unlike the older palivizumab criteria: an infant born under 34 weeks uses the same ' +
             'criteria as a term infant and is dosed at chronological age.';
      }
      return { level: 'info', title: 'RSV monoclonal antibody (not a catch-up series)', text: t };
    }
    if (ageDays <= RSV_MAB_MAX_AGE_SECOND_SEASON) {
      return {
        level: 'info',
        title: 'RSV monoclonal antibody (second season, high risk only)',
        text: 'Aged 8-19 months, so a second-season dose applies only to high-risk children: chronic lung ' +
          'disease of prematurity needing medical support in the 6 months before the season, severe ' +
          'immunocompromise, cystic fibrosis with disease, or American Indian or Alaska Native heritage. ' +
          'Nirsevimab 200 mg as two 100 mg injections, shortly before the season. Clesrovimab has no ' +
          'second-season indication. This applies regardless of any first-season dose.'
      };
    }
    return null;
  }

  /* ── Date helpers ────────────────────────────────────────────── */
  function parseDateInput(dateISO) {
    var d = new Date(dateISO + 'T00:00:00');
    if (Number.isNaN(d.getTime())) {
      throw new Error('Invalid date input. Use YYYY-MM-DD format.');
    }
    return d;
  }

  function isValidDateISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + 'T00:00:00');
    return !Number.isNaN(d.getTime());
  }

  function calculateAgeDays(dobISO, todayISO) {
    if (!dobISO || !todayISO) {
      throw new Error('Date of birth and today date are required.');
    }
    var d1 = parseDateInput(dobISO);
    var d2 = parseDateInput(todayISO);
    return Math.round((d2 - d1) / MS_PER_DAY);
  }

  /* Calendar-month/year arithmetic. Clamps to the end of a shorter month, so
     31 Jan + 1 month = 28 (or 29) Feb, matching how ACIP intervals are read. */
  function addMonthsISO(dateISO, months) {
    var d = parseDateInput(dateISO);
    var day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    var lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, lastDay));
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    return y + '-' + m + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* True when dateISO is on or after the child's Nth-month birthday, with an
     optional grace window in days (the ACIP 4-day rule). */
  function atLeastMonths(dobISO, dateISO, months, graceDays) {
    if (!dateISO) return false;
    var threshold = addMonthsISO(dobISO, months);
    if (graceDays) threshold = addDaysISO(threshold, -graceDays);
    return dateISO >= threshold;
  }

  function addDaysISO(dateISO, days) {
    var d = parseDateInput(dateISO);
    d.setDate(d.getDate() + days);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function formatAgeDisplay(ageDays) {
    if (!Number.isFinite(ageDays) || ageDays < 0) return '';
    if (ageDays < 30) return ageDays + ' days old';
    if (ageDays < 365) return Math.floor(ageDays / 30.44) + ' months old (' + ageDays + ' days)';
    return (ageDays / 365.25).toFixed(1) + ' years old (' + Math.floor(ageDays / 30.44) + ' months)';
  }

  function formatAgeShort(ageDays) {
    if (!Number.isFinite(ageDays) || ageDays < 0) return '';
    if (ageDays < 60) return ageDays + 'd';
    if (ageDays < 365) return Math.floor(ageDays / 30.44) + 'mo';
    var yr = Math.floor(ageDays / 365.25);
    if (yr < 1) return ageDays >= 365 ? '12mo' : (Math.floor(ageDays / 30.44) + 'mo');
    var mo = Math.floor((ageDays - yr * 365.25) / 30.44);
    return mo ? (yr + 'y ' + mo + 'mo') : (yr + 'y');
  }

  /* Which of the two CDC catch-up tables applies. Reviewers reported
     they could not tell there were two. */
  function seriesAbbr(id) {
    for (var i = 0; i < SERIES.length; i++) if (SERIES[i].id === id) return SERIES[i].abbr;
    return null;
  }

  function ageBandFor(ageDays) {
    if (ageDays < 122) {
      return {
        id: 'infant',
        label: 'Routine infant schedule (under 4 months)',
        other: 'The CDC catch-up tables begin at age 4 months. Below that age the routine 2-month and 4-month schedule applies; minimum ages and intervals are still enforced below.'
      };
    }
    if (ageDays < AGE_7_YR) {
      return {
        id: 'young',
        label: 'Table 1: age 4 months through 6 years',
        other: 'Table 2 (7 through 18 years) does not apply yet. At the 7th birthday the tetanus series switches from DTaP to Tdap/Td and Hib/PCV/rotavirus catch-up ends.'
      };
    }
    return {
      id: 'older',
      label: 'Table 2: age 7 through 18 years',
      other: 'Table 1 (4 months through 6 years) no longer applies. DTaP is replaced by Tdap/Td, and routine Hib, PCV and rotavirus catch-up have ended.'
    };
  }

  /* ── Input normalisation ─────────────────────────────────────── */
  function normalizeReceived(receivedByVaccine) {
    var received = {};
    if (!receivedByVaccine || typeof receivedByVaccine !== 'object') return received;
    Object.keys(receivedByVaccine).forEach(function (key) {
      var n = Number(receivedByVaccine[key]);
      if (Number.isFinite(n) && n > 0) received[key] = Math.floor(n);
    });
    return received;
  }

  /* Accepts { hib: ['2024-01-02', null, ...] } and returns, per antigen,
     an ascending list of { dateISO, ageDays } plus a count of doses
     recorded WITHOUT a date. Undated doses still count toward the total;
     they just cannot be checked against age-at-dose rules. */
  function normalizeDoseDates(doseDatesByVaccine, dobISO, counts, todayISO, dateErrors) {
    var out = {};
    var byVaccine = (doseDatesByVaccine && typeof doseDatesByVaccine === 'object') ? doseDatesByVaccine : {};

    SERIES.forEach(function (s) {
      var raw = byVaccine[s.id];
      var dated = [];
      var undated = 0;

      if (Array.isArray(raw)) {
        raw.forEach(function (v) {
          if (v === null || v === undefined || v === '') { undated++; return; }
          if (!isValidDateISO(v)) { undated++; return; }
          var ageAtDose = calculateAgeDays(dobISO, v);
          /* A date before birth or in the future is a data-entry error, not a
             clinical finding. Record it as such rather than letting it fall
             through the minimum-age check with a misleading reason. */
          if (ageAtDose < 0) {
            dateErrors.push({ vaccineId: s.id, abbr: s.abbr, dateISO: v,
              reason: 'is before the date of birth' });
            undated++;
            return;
          }
          if (todayISO && v > todayISO) {
            dateErrors.push({ vaccineId: s.id, abbr: s.abbr, dateISO: v,
              reason: 'is in the future' });
            undated++;
            return;
          }
          dated.push({ dateISO: v, ageDays: ageAtDose });
        });
      }

      dated.sort(function (a, b) { return a.dateISO < b.dateISO ? -1 : (a.dateISO > b.dateISO ? 1 : 0); });

      /* When only a count was supplied for this antigen, treat the whole
         count as undated so legacy callers behave exactly as before. */
      var countOnly = counts[s.id] || 0;
      var recorded = dated.length + undated;
      if (recorded === 0 && countOnly > 0) undated = countOnly;
      else if (countOnly > recorded) undated += (countOnly - recorded);

      out[s.id] = { dated: dated, undated: undated, total: dated.length + undated };
    });

    return out;
  }

  /* ── Dose validity ───────────────────────────────────────────────
     Only DATED doses can be checked. Anything we cannot check is left
     valid and reported through result.unresolved so the clinician knows
     the tool did not verify it rather than assuming it did. */
  function validityOverride(s, ctx, rec) {
    /* High-risk children start MenACWY from 2 months (Menveo), so the routine
       10-year minimum must not invalidate their doses. Without this the
       exemption in the "before age 10 does not count" rule was undone by the
       generic minimum-age check immediately after it. */
    if (s.id === 'menacwy' && ctx.conditions.length) {
      return { minAge: [61, 61, 61, 61] };
    }

    /* The <2000 g HBsAg-positive/unknown series is 4 doses, so dose 4 rather
       than dose 3 carries the 24-week minimum. */
    if (s.id === 'hepb' && ctx.birthWeightGrams && ctx.birthWeightGrams < 2000 &&
        (ctx.motherHBsAg === 'positive' || ctx.motherHBsAg === 'unknown')) {
      return { minAge: [0, 28, 56, 168], minInterval: [28, 28, 56] };
    }

    /* HPV: the 2-dose schedule's minimum interval is 5 calendar months, not
       the 4 weeks the 3-dose schedule uses. Which one applies is set by the
       age at dose 1. */
    if (s.id === 'hpv') {
      var immuno = ctx.conditions.indexOf('immunocompromised') !== -1 ||
                   ctx.conditions.indexOf('hiv') !== -1;
      var ageAtFirst = rec.dated.length ? rec.dated[0].ageDays : null;
      var threeDose = immuno || (ageAtFirst === null ? ctx.ageDays >= AGE_15_YR : ageAtFirst >= AGE_15_YR);
      return { minInterval: threeDose ? [28, 84] : [150] };
    }

    return null;
  }

  function evaluateDoseValidity(s, rec, ctx, override) {
    var valid = [];
    var invalid = [];

    /* Position-dependent checks need to know WHICH dose each date is.
       When some doses were recorded without a date, the dated ones can no
       longer be mapped to a dose number reliably, so only the checks that
       do not depend on the dose index are run. Guessing here would
       produce a false "this dose does not count". */
    var indexReliable = rec.undated === 0;

    rec.dated.forEach(function (d, idx) {
      var reason = null;
      var doseNum = idx + 1;
      var vMin = (override && override.minAge) || s.validityMinAge || s.minAge;
      /* Index by how many doses have been ACCEPTED so far, not by position in
         the recorded list. Once an early dose is invalidated the next one takes
         its place in the series, so judging it against the later dose number's
         minimum age would reject a valid dose. */
      var posIdx = valid.length;
      var minAgeForDose = vMin[Math.min(posIdx, vMin.length - 1)];

      /* A healthy child's MenACWY dose before age 10 years (a travel dose,
         say) does not count toward the adolescent series. */
      if (s.id === 'menacwy' && d.ageDays < AGE_10_YR && !ctx.conditions.length) {
        reason = 'Given at ' + formatAgeShort(d.ageDays) + ', before age 10 years. In a healthy child a ' +
                 'MenACWY dose before age 10 does not count toward the adolescent series: dose 1 is still ' +
                 'given at 11-12 years and dose 2 at 16 years. High-risk children follow a different schedule.';
      /* Live injectable vaccines: a dose before the 1st birthday does
         not count toward the routine series. */
      } else if ((s.id === 'mmr' || s.id === 'var') &&
                 !atLeastMonths(ctx.dobISO, d.dateISO, 12, GRACE_DAYS)) {
        reason = 'Given at ' + formatAgeShort(d.ageDays) + ', before the 1st birthday. A dose of ' +
                 s.abbr + ' before 12 months does not count toward the routine series and must be repeated.';
      } else if (s.id === 'rv' && indexReliable && doseNum === 1 && s.maxFirstDose && d.ageDays > s.maxFirstDose) {
        reason = 'First rotavirus dose given at ' + formatAgeShort(d.ageDays) +
                 ', past the 14 week 6 day maximum. The series should not have been started.';
      } else if (s.id === 'rv' && s.maxAge && d.ageDays > s.maxAge) {
        reason = 'Rotavirus dose given past the 8 month 0 day maximum age.';
      } else if (indexReliable && minAgeForDose !== null && d.ageDays < minAgeForDose - GRACE_DAYS) {
        reason = 'Given at ' + formatAgeShort(d.ageDays) + ', earlier than the minimum age of ' +
                 formatAgeShort(minAgeForDose) + ' for dose ' + doseNum +
                 ' (beyond the 4-day grace period). This dose does not count and must be repeated.';
      } else if (indexReliable) {
        /* Interval against the previous dose the engine accepted. */
        var prev = valid.length ? valid[valid.length - 1] : null;
        var intervalIdx = posIdx - 1;
        var vInt = (override && override.minInterval) || s.minInterval;
        var minInt = (prev && intervalIdx >= 0 && vInt[intervalIdx]) ? vInt[intervalIdx] : 0;
        if (s.id === 'var' && ctx.ageDays >= AGE_13_YR) minInt = minInt ? 28 : 0;
        if (prev && minInt) {
          var gap = d.ageDays - prev.ageDays;
          /* Varicella under 13 years: a dose 2 at >=4 weeks but <3 months is
             counted retrospectively rather than repeated. The ordinary 4-day
             grace period is not stacked on top of this allowance. */
          var varRetrospective = (s.id === 'var' && ctx.ageDays < AGE_13_YR && gap >= 28);
          if (!varRetrospective && gap < minInt - GRACE_DAYS) {
            reason = 'Given ' + gap + ' days after the previous dose, short of the ' + minInt +
                     '-day minimum interval (beyond the 4-day grace period). This dose does not count and must be repeated.';
          }
        }
        /* HepB dose 3 additionally requires >=16 weeks after dose 1. */
        if (!reason && s.id === 'hepb' && valid.length === 2) {
          var fromFirst = d.ageDays - valid[0].ageDays;
          if (fromFirst < 112 - GRACE_DAYS) {
            reason = 'Given ' + fromFirst + ' days after dose 1, short of the 16-week (112-day) minimum ' +
                     'interval required between HepB doses 1 and 3. This dose does not count.';
          }
        }
      }

      if (reason) invalid.push({ doseNum: doseNum, dateISO: d.dateISO, ageDays: d.ageDays, reason: reason });
      else valid.push(d);
    });

    return { valid: valid, invalid: invalid };
  }

  /* ── Age-at-dose dependent rules ─────────────────────────────────
     doseAges is the list of ages (days) at each ACCEPTED dated dose.
     hasUndated says whether some doses have no date, in which case a
     rule that needs an age is reported as unresolved instead of being
     silently guessed. */
  function applyDynamicRules(s, ageDays, dosesGiven, received, doseAges, hasUndated, ctx, doseRecs, dobISO) {
    var out = {
      effectiveTotal: s.totalDoses,
      minAge: null,
      minInterval: null,
      decisionNote: '',
      agedOutMessage: '',
      unresolved: ''
    };

    doseRecs = doseRecs || [];

    /* Calendar-accurate: "was any dose given at or after the Nth-month
       birthday", not "was any ageDays >= a fixed constant". */
    function anyDoseAtLeastMonths(months) {
      return doseRecs.some(function (d) { return atLeastMonths(dobISO, d.dateISO, months, 0); });
    }
    function doseAtLeastMonths(rec, months) {
      return rec ? atLeastMonths(dobISO, rec.dateISO, months, 0) : false;
    }
    function childAtLeastMonths(months) {
      return atLeastMonths(dobISO, ctx.todayISO, months, 0);
    }
    /* Retained for the interval comparisons, which are true day counts. */
    function anyDoseAtLeast(days) {
      return doseAges.some(function (a) { return a !== null && a >= days; });
    }

    /* Hib and PCV both work the same way: what matters is how many doses
       fell BEFORE the 1st birthday and how many at or after it. A dose at
       or after 12 months acts as the booster when a primary dose already
       exists, but is only the first of two when the child started late.
       Deciding from the dose COUNT alone (or from the current age) either
       demands an unnecessary dose or calls an incomplete series complete. */
    function boosterPlan(lateStartMonths) {
      var before12 = 0;
      var at12plus = 0;
      var firstAt12plus = null;
      doseRecs.forEach(function (d) {
        if (!atLeastMonths(dobISO, d.dateISO, 12, 0)) { before12++; return; }
        at12plus++;
        if (firstAt12plus === null) firstAt12plus = d;
      });
      var needed;
      if (before12 >= 1) {
        /* A primary dose exists, so one dose at >=12 months completes. */
        needed = 1;
      } else {
        /* Started late. The reference is the first dose given at or after
           12 months, or today if none has been given yet. */
        needed = (firstAt12plus === null
          ? childAtLeastMonths(lateStartMonths)
          : doseAtLeastMonths(firstAt12plus, lateStartMonths)) ? 1 : 2;
      }
      return { deficit: Math.max(0, needed - at12plus), before12: before12, at12plus: at12plus, needed: needed };
    }

    if (s.id === 'hib') {
      if (anyDoseAtLeastMonths(15)) {
        out.effectiveTotal = dosesGiven;
        out.decisionNote = 'A Hib dose was given at 15 months or older, which completes the series in a healthy child.';
      } else if (childAtLeastMonths(12)) {
        var hib = boosterPlan(15);
        out.effectiveTotal = dosesGiven + hib.deficit;
        if (hib.deficit === 0) {
          out.decisionNote = 'A Hib dose was given at or after 12 months following an earlier primary dose, which completes the series in a healthy child.';
        } else {
          out.minAge = [AGE_12_MO];
          out.minInterval = [];
          out.minInterval[dosesGiven - 1 < 0 ? 0 : dosesGiven - 1] = 56;
          if (hib.before12 >= 1) {
            out.decisionNote = hib.before12 + ' Hib dose' + (hib.before12 > 1 ? 's were' : ' was') +
              ' given before 12 months, so one further dose at or after 12 months and at least 8 weeks ' +
              'after the last one completes the series.';
          } else if (hib.needed === 2) {
            out.decisionNote = 'Hib started at 12-14 months, so the series is 2 doses at least 8 weeks apart.';
          } else {
            out.decisionNote = 'At age 15 months or older with no prior Hib doses, one dose completes the series in a healthy child.';
          }
          if (hasUndated) {
            out.unresolved = 'The Hib dose count depends on how many prior doses were given before the 1st ' +
              'birthday and whether any was given at 15 months or older. Add the dose dates to resolve this.';
          }
        }
      }
    }

    /* Birth weight <2000 g with an HBsAg-positive or unknown mother: HepB +
       HBIG within 12 hours of birth, then 3 further doses from age 1 month.
       The birth dose does not count toward the series, so the total is 4. For
       an HBsAg-NEGATIVE mother the birth dose is instead DEFERRED to age
       1 month or discharge and the series stays at 3 doses. */
    if (s.id === 'hepb' && ctx.birthWeightGrams && ctx.birthWeightGrams < 2000 &&
        (ctx.motherHBsAg === 'positive' || ctx.motherHBsAg === 'unknown')) {
      out.effectiveTotal = 4;
      out.minAge = [0, 28, 56, 168];
      out.minInterval = [28, 28, 56];
      out.decisionNote = 'Birth weight under 2000 g with an HBsAg-' + ctx.motherHBsAg + ' mother: the birth dose ' +
        'does not count toward the series. Give 3 further doses starting at chronological age 1 month, ' +
        'for 4 doses in total, with the final dose at age 6 months (minimum age 24 weeks). ' +
        'Test for HBsAg and anti-HBs at age 9-12 months.';
    }

    if (s.id === 'pcv') {
      if (anyDoseAtLeastMonths(24)) {
        out.effectiveTotal = dosesGiven;
        out.decisionNote = 'A PCV dose was given at 24 months or older, which generally completes the series in a healthy child.';
      } else if (childAtLeastMonths(12)) {
        var pcv = boosterPlan(24);
        out.effectiveTotal = dosesGiven + pcv.deficit;
        if (pcv.deficit === 0) {
          out.decisionNote = 'A PCV dose was given at or after 12 months following an earlier primary dose, which generally completes the series in a healthy child.';
        } else {
          out.minAge = [AGE_12_MO];
          /* The catch-up interval at or after 12 months is 8 weeks, not the
             4-week infant primary-series value the planner fell back to. */
          out.minInterval = [];
          out.minInterval[dosesGiven - 1 < 0 ? 0 : dosesGiven - 1] = 56;
          if (pcv.before12 >= 3) {
            out.decisionNote = '3 PCV doses were given before 12 months, so one further dose at least 8 weeks ' +
              'after the last one completes the series. This is the only circumstance that requires a 4th dose.';
          } else if (pcv.before12 >= 1) {
            out.decisionNote = 'Fewer than 3 PCV doses were given before 12 months, so one further dose at ' +
              'least 8 weeks after the last one completes the series in a healthy child.';
          } else if (pcv.needed === 2) {
            out.decisionNote = 'PCV started at 12-23 months, so the series is 2 doses at least 8 weeks apart.';
          } else {
            out.decisionNote = 'At age 24 months or older in a healthy child with no prior PCV, one dose generally completes the series.';
          }
          if (hasUndated) {
            out.unresolved = 'The PCV dose count depends on how many prior doses were given before the 1st ' +
              'birthday and whether any was given at 24 months or older. Add the dose dates to resolve this.';
          }
        }
      }
    }

    if (s.id === 'ipv') {
      if (ageDays > AGE_18_YR) {
        out.agedOutMessage = 'Routine IPV catch-up is generally through age 18 years.';
        return out;
      }
      if (dosesGiven >= 3 && doseAges.length >= 3) {
        var third = doseAges[2];
        var second = doseAges[1];
        if (third !== null && second !== null && third >= AGE_4_YR && (third - second) >= 180 - GRACE_DAYS) {
          out.effectiveTotal = 3;
          out.decisionNote = 'Dose 3 was given at 4 years or older and at least 6 months after dose 2, so dose 4 is not needed.';
          return out;
        }
      }
      var allIpvAtLeast4 = doseRecs.length > 0 && !hasUndated &&
        doseRecs.every(function (d) { return atLeastMonths(dobISO, d.dateISO, 48, 0); });

      if (childAtLeastMonths(48)) {
        if (dosesGiven === 0 || allIpvAtLeast4) {
          out.effectiveTotal = 3;
          out.minAge = [AGE_4_YR, AGE_4_YR, AGE_4_YR];
          out.minInterval = [28, 180];
          out.decisionNote = dosesGiven === 0
            ? 'With a first IPV dose at 4 years or older, the total series is 3 doses.'
            : 'Every recorded IPV dose was given at 4 years or older, so the total series is 3 doses.';
          if (dosesGiven >= 3) {
            out.decisionNote += ' The series is complete.';
          }
        } else if (dosesGiven >= 3) {
          /* Dose 4 is dropped ONLY when dose 3 actually qualified. Deciding
             this from the current age would tell the clinician to skip a
             needed dose for the common case of dose 3 given in infancy. */
          if (doseAges.length >= 3 && !hasUndated) {
            out.effectiveTotal = 4;
            out.decisionNote = 'Dose 3 was given at ' + formatAgeShort(doseAges[2]) +
              ', so it does not satisfy the final-dose rule (4 years or older and at least 6 months after dose 2). ' +
              'Dose 4 is still needed.';
          } else {
            out.effectiveTotal = 4;
            out.unresolved = 'Whether IPV dose 4 is needed depends on the age at dose 3 and the dose 2 to 3 interval. ' +
              'Dose 4 is shown as needed until the dose dates confirm otherwise, since dose 3 is usually given in infancy.';
            out.decisionNote = 'Dose 4 may be unnecessary if dose 3 was at 4 years or older and at least 6 months after dose 2.';
          }
        }
      }
    }

    if (s.id === 'dtap') {
      if (ageDays >= AGE_7_YR) {
        out.agedOutMessage = 'Use Tdap/Td catch-up (not DTaP) at age 7 years or older.';
        return out;
      }
      if (dosesGiven >= 4 && doseAges.length >= 4) {
        var fourth = doseAges[3];
        var thirdD = doseAges[2];
        if (fourth !== null && thirdD !== null && fourth >= AGE_4_YR && (fourth - thirdD) >= 180 - GRACE_DAYS) {
          out.effectiveTotal = 4;
          out.decisionNote = 'Dose 4 was given at 4 years or older and at least 6 months after dose 3, so dose 5 is not needed.';
          return out;
        }
      }
      if (dosesGiven === 0 && childAtLeastMonths(48)) {
        /* Starting DTaP at 4-6 years: 4 doses, because dose 4 will land at
           >=4 years and >=6 months after dose 3, which satisfies the
           final-dose rule and makes dose 5 unnecessary. */
        out.effectiveTotal = 4;
        out.decisionNote = 'Starting DTaP at 4 years or older: the series is 4 doses, since dose 4 will fall at ' +
          '4 years or older and at least 6 months after dose 3.';
        return out;
      }

      if (dosesGiven >= 4) {
        /* Dose 5 is dropped ONLY when dose 4 actually qualified. Dose 4 is
           routinely given at 15-18 months, so inferring completion from the
           current age would tell the clinician to skip a needed dose. */
        if (doseAges.length >= 4 && !hasUndated) {
          out.effectiveTotal = 5;
          out.decisionNote = 'Dose 4 was given at ' + formatAgeShort(doseAges[3]) +
            ', so it does not satisfy the final-dose rule (4 years or older and at least 6 months after dose 3). ' +
            'Dose 5 is still needed.';
        } else {
          out.effectiveTotal = 5;
          out.unresolved = 'Whether DTaP dose 5 is needed depends on the age at dose 4 and the dose 3 to 4 interval. ' +
            'Dose 5 is shown as needed until the dose dates confirm otherwise, since dose 4 is usually given at 15-18 months.';
          out.decisionNote = 'Dose 5 may be unnecessary if dose 4 was at 4 years or older and at least 6 months after dose 3.';
        }
      }
    }

    if (s.id === 'tdap' && ageDays >= AGE_7_YR) {
      var tetanusCount = (received.dtap || 0) + (received.tdap || 0);
      if (tetanusCount === 0) {
        out.effectiveTotal = 3;
        out.minAge = [AGE_7_YR, AGE_7_YR, AGE_7_YR];
        out.minInterval = [28, 180];
        out.decisionNote = 'At age 7 years or older with no prior tetanus doses, a 3-dose Tdap/Td catch-up series is typical.';
      } else if (tetanusCount === 1) {
        out.effectiveTotal = 2;
        out.minAge = [AGE_7_YR, AGE_7_YR];
        out.minInterval = [180];
        out.decisionNote = 'At age 7 years or older with one prior tetanus dose, 2 additional Tdap/Td doses are typically needed.';
      } else if (tetanusCount >= 4) {
        /* Fully or near-fully vaccinated: the 7-year minimum age belongs to the
           catch-up series, not to the routine booster. Reporting Tdap as due
           the day a fully immunised child turns 7 both wastes the dose and
           misses that the routine dose is still owed at 11-12 years. */
        out.effectiveTotal = 1;
        out.minAge = [AGE_11_YR];
        out.decisionNote = tetanusCount + ' prior tetanus-containing doses recorded, so no catch-up series is ' +
          'needed. The routine adolescent Tdap booster is due at 11-12 years.';
      } else {
        out.effectiveTotal = 1;
        out.minAge = [AGE_7_YR];
        out.decisionNote = 'At age 7 years or older with 2 or 3 prior tetanus doses, one Tdap dose is typically needed.';
      }
    }

    /* MenACWY (issue #40): a first or only dose at >=16 years completes
       the series. The booster exists only because dose 1 is normally
       given at 11-12 years. */
    if (s.id === 'menacwy') {
      if (dosesGiven > 0 && anyDoseAtLeastMonths(192)) {
        out.effectiveTotal = dosesGiven;
        out.decisionNote = 'A MenACWY dose was given at 16 years or older, so no booster is needed. The series is complete.';
      } else if (dosesGiven > 0 && hasUndated && childAtLeastMonths(192)) {
        out.unresolved = 'If the recorded MenACWY dose was given at 16 years or older, NO booster is needed and this series is ' +
          'complete. If it was given before the 16th birthday, a booster is due. Add the dose date to resolve this.';
        out.decisionNote = 'Booster shown pending the dose date. A first or only dose at 16 years or older needs no booster.';
      } else if (dosesGiven === 0 && childAtLeastMonths(192)) {
        out.effectiveTotal = 1;
        out.minAge = [AGE_16_YR];
        out.decisionNote = 'Starting MenACWY at 16 years or older: a single dose completes the routine series.';
      }
    }

    if (s.id === 'hpv') {
      if (ageDays > AGE_26_YR && dosesGiven === 0) {
        out.agedOutMessage = 'Not eligible for routine HPV catch-up start after age 26 years if unvaccinated.';
        return out;
      }
      var immuno = ctx.conditions.indexOf('immunocompromised') !== -1 ||
                   ctx.conditions.indexOf('hiv') !== -1;
      var firstRec = doseRecs.length ? doseRecs[0] : null;
      var threeDose;

      if (immuno) {
        threeDose = true;
        out.decisionNote = 'An immunocompromising condition was selected: HPV is a 3-dose series regardless of the age at dose 1.';
      } else if (firstRec) {
        threeDose = doseAtLeastMonths(firstRec, 180);
        out.decisionNote = threeDose
          ? 'Dose 1 was given at 15 years or older, so this is a 3-dose series (0, 1-2, 6 months).'
          : 'Dose 1 was given before the 15th birthday, so this is a 2-dose series with a minimum 5-month interval.';
      } else if (dosesGiven > 0) {
        threeDose = childAtLeastMonths(180);
        out.unresolved = 'HPV needs 2 doses if dose 1 was given before the 15th birthday and 3 doses if at 15 years or older. ' +
          'The age at dose 1, not the current age, decides this. Add the dose 1 date to resolve it.';
        out.decisionNote = 'Dose count assumed from the current age pending the dose 1 date.';
      } else {
        threeDose = childAtLeastMonths(180);
        out.decisionNote = threeDose
          ? 'Starting at 15 years or older: 3-dose HPV schedule (0, 1-2, 6 months).'
          : 'Starting before 15 years: 2-dose HPV schedule with a minimum 5-month interval.';
      }

      if (threeDose) {
        out.effectiveTotal = Math.max(3, dosesGiven);
        out.minAge = [AGE_9_YR, AGE_9_YR, AGE_9_YR];
        out.minInterval = [28, 84];
      } else {
        out.effectiveTotal = Math.max(2, dosesGiven);
        out.minAge = [AGE_9_YR, AGE_9_YR];
        out.minInterval = [150];
      }
    }

    if (s.id === 'var' && childAtLeastMonths(156)) {
      out.minInterval = [28];
      out.decisionNote = 'At age 13 years or older, varicella doses use a minimum 4-week interval.';
    }

    return out;
  }

  /* ── Plan computation ────────────────────────────────────────── */
  function computeCatchupPlan(input) {
    if (!input || typeof input !== 'object') {
      throw new Error('computeCatchupPlan requires an input object.');
    }

    var ageDays = calculateAgeDays(input.dobISO, input.todayISO);
    if (ageDays < 0) {
      throw new Error("Today's date must be after date of birth.");
    }

    var dobISO = input.dobISO;
    var todayISO = input.todayISO;
    var counts = normalizeReceived(input.receivedByVaccine);
    var dateErrors = [];
    var records = normalizeDoseDates(input.doseDatesByVaccine, dobISO, counts, todayISO, dateErrors);

    var ctx = {
      ageDays: ageDays,
      dobISO: dobISO,
      todayISO: todayISO,
      gestationalAgeWeeks: Number.isFinite(Number(input.gestationalAgeWeeks)) && Number(input.gestationalAgeWeeks) > 0
        ? Number(input.gestationalAgeWeeks) : null,
      birthWeightGrams: Number.isFinite(Number(input.birthWeightGrams)) && Number(input.birthWeightGrams) > 0
        ? Number(input.birthWeightGrams) : null,
      motherHBsAg: input.motherHBsAg || null,
      conditions: Array.isArray(input.conditions) ? input.conditions.slice() : []
    };

    /* Effective received counts feed the cross-antigen tetanus rule. */
    var received = {};
    SERIES.forEach(function (s) { if (records[s.id].total) received[s.id] = records[s.id].total; });

    var plan = [];
    var totalDue = 0;
    var totalComplete = 0;
    var unresolved = [];
    var invalidDoses = [];
    /* Most recent recorded live-vaccine dose, overall and per antigen. An
       INVALID live dose still creates a real 28-day spacing constraint, since
       the interference is immunologic and does not care whether the dose
       counted toward a series, so every dated dose is considered. */
    var lastLiveDose = null;
    var liveDosesByAntigen = {};

    SERIES.forEach(function (s) {
      var rec = records[s.id];
      if (LIVE_SPACING_IDS.indexOf(s.id) === -1) return;
      rec.dated.forEach(function (d) {
        if (!liveDosesByAntigen[s.id] || d.dateISO > liveDosesByAntigen[s.id]) {
          liveDosesByAntigen[s.id] = d.dateISO;
        }
        if (!lastLiveDose || d.dateISO > lastLiveDose.dateISO) {
          lastLiveDose = { dateISO: d.dateISO, abbr: s.abbr, vaccineId: s.id };
        }
      });
    });

    /* The cross-antigen rule applies between two DIFFERENT live vaccines.
       Spacing within one antigen is already handled by its own minInterval. */
    function lastOtherLiveDose(vaccineId) {
      var best = null;
      Object.keys(liveDosesByAntigen).forEach(function (id) {
        if (id === vaccineId) return;
        if (!best || liveDosesByAntigen[id] > best.dateISO) {
          best = { dateISO: liveDosesByAntigen[id], vaccineId: id };
        }
      });
      return best;
    }

    SERIES.forEach(function (s) {
      var rec = records[s.id];
      var validity = evaluateDoseValidity(s, rec, ctx, validityOverride(s, ctx, rec));
      var datedValid = validity.valid;

      validity.invalid.forEach(function (iv) {
        invalidDoses.push({ vaccineId: s.id, abbr: s.abbr, name: s.name, doseNum: iv.doseNum, dateISO: iv.dateISO, reason: iv.reason });
      });

      var dosesGiven = datedValid.length + rec.undated;
      var doseAges = datedValid.map(function (d) { return d.ageDays; });
      var hasUndated = rec.undated > 0;

      var dynamic = applyDynamicRules(s, ageDays, dosesGiven, received, doseAges, hasUndated, ctx, datedValid, dobISO);
      if (dynamic.unresolved) {
        unresolved.push({ vaccineId: s.id, abbr: s.abbr, name: s.name, message: dynamic.unresolved });
      }

      var effectiveTotal = dynamic.effectiveTotal;
      var minAgeSource = dynamic.minAge || s.minAge;
      var minIntervalSource = dynamic.minInterval || s.minInterval;
      var dosesNeeded = effectiveTotal - dosesGiven;
      /* ACIP: when a dose is invalid the repeat is spaced by the minimum
         interval after the INVALID dose, not after the last valid one. So the
         chain anchors on the most recent dated dose either way. */
      var lastDose = datedValid.length ? datedValid[datedValid.length - 1] : null;
      validity.invalid.forEach(function (iv) {
        if (!lastDose || iv.dateISO > lastDose.dateISO) {
          lastDose = { dateISO: iv.dateISO, ageDays: iv.ageDays };
        }
      });

      function push(entry) {
        entry.vaccine = s;
        entry.dosesGiven = dosesGiven;
        entry.validDated = datedValid;
        entry.undatedCount = rec.undated;
        entry.invalid = validity.invalid;
        plan.push(entry);
      }

      if (dosesGiven === 0 && s.maxFirstDose && ageDays > s.maxFirstDose) {
        var startLimitMsg = 'Too old to start this series (max first dose age exceeded).';
        if (s.id === 'rv') {
          startLimitMsg = 'Do not initiate the first dose of rotavirus vaccine at >=15 weeks of age due to increased risk of intussusception (max first dose age is 14 weeks 6 days).';
        }
        push({ status: 'aged-out', dosesNeeded: 0, message: startLimitMsg });
        return;
      }

      if (dynamic.agedOutMessage) {
        push({ status: 'aged-out', dosesNeeded: 0, message: dynamic.agedOutMessage, ruleNote: dynamic.decisionNote });
        return;
      }

      /* Compare against effectiveTotal, not the raw series length: a
         5-year-old with a COMPLETE Hib series (one dose at 16 months) was
         being reported as "not recommended at 5 years" rather than complete. */
      if (s.maxCatchupAge && ageDays >= s.maxCatchupAge && dosesGiven < effectiveTotal) {
        push({ status: 'aged-out', dosesNeeded: 0, message: s.maxCatchupMessage || 'Routine catch-up no longer indicated above maximum age.' });
        return;
      }

      if (s.maxAge && ageDays > s.maxAge && dosesGiven < s.totalDoses) {
        var maxAgeMsg = 'Past maximum age for this vaccine.';
        if (s.id === 'rv') maxAgeMsg = 'Past maximum age for rotavirus dosing (8 months 0 days).';
        push({ status: 'aged-out', dosesNeeded: 0, message: maxAgeMsg });
        return;
      }

      if (dosesGiven === 0 && ageDays < minAgeSource[0]) {
        /* Not yet eligible. Kept out of the plan list (unchanged
           behaviour) but surfaced in the upcoming list. */
        plan.notYet = plan.notYet || [];
        plan.notYet.push({
          vaccine: s,
          earliestDateISO: addDaysISO(dobISO, minAgeSource[0]),
          minAge: minAgeSource[0]
        });
        return;
      }

      if (dosesNeeded <= 0) {
        push({ status: 'complete', dosesNeeded: 0, targetDoses: effectiveTotal, ruleNote: dynamic.decisionNote });
        totalComplete++;
        return;
      }

      /* Forward-chain the remaining doses on the calendar. Each dose is
         bounded by its minimum age AND the minimum interval from the
         dose planned before it. */
      var nextDoses = [];
      /* The HepB 16-week and HPV 5-month dose1->dose3 floors were only applied
         when dose 1 already had a date, so a plan built from scratch scheduled
         dose 3 at 84 or 112 days and handed the clinician an invalid dose. The
         planned dose-1 date is captured on the first iteration and used. */
      var firstDoseISO = datedValid.length ? datedValid[0].dateISO : null;
      var maxAgeCutoff = null;
      var prevDateISO = lastDose ? lastDose.dateISO : null;

      for (var i = dosesGiven; i < effectiveTotal; i++) {
        /* A minimum age of 0 is legitimate (the HepB birth dose), so this
           cannot use `||` for the fallback: that scheduled dose 1 at the
           LAST entry's age, putting a newborn's HepB dose at 24 weeks. */
        var rawMinAge = i < minAgeSource.length ? minAgeSource[i] : undefined;
        var minAgeDays = (rawMinAge === undefined || rawMinAge === null)
          ? (minAgeSource.length ? (minAgeSource[minAgeSource.length - 1] || 0) : 0)
          : rawMinAge;
        var minIntervalDays = (i > 0 && minIntervalSource[i - 1]) ? minIntervalSource[i - 1] : 0;
        var recAgeDays = s.recAge[i] || 0;

        var earliestByAge = addDaysISO(dobISO, minAgeDays);
        var earliestISO = earliestByAge;
        var limitedBy = 'minimum age ' + formatAgeShort(minAgeDays);

        if (prevDateISO && minIntervalDays) {
          var earliestByInterval = addDaysISO(prevDateISO, minIntervalDays);
          if (earliestByInterval > earliestISO) {
            earliestISO = earliestByInterval;
            limitedBy = minIntervalDays + '-day interval from the previous dose';
          }
        }

        /* Non-adjacent constraints. HepB dose 3 needs >=16 weeks after
           dose 1; HPV dose 3 needs >=5 calendar months after dose 1. Adjacent
           intervals alone would let both fall too early. */
        if (s.id === 'hepb' && (i + 1) === 3 && firstDoseISO) {
          var from1 = addDaysISO(firstDoseISO, 112);
          if (from1 > earliestISO) {
            earliestISO = from1;
            limitedBy = '16-week interval from dose 1';
          }
        }
        if (s.id === 'hpv' && (i + 1) === 3 && firstDoseISO) {
          var hpvFrom1 = addMonthsISO(firstDoseISO, 5);
          if (hpvFrom1 > earliestISO) {
            earliestISO = hpvFrom1;
            limitedBy = '5-month interval from dose 1';
          }
        }

        /* Cross-antigen live-vaccine spacing. Only the FIRST remaining dose is
           bounded by a previously given live dose; later doses in the chain are
           already past it. */
        if (i === dosesGiven && LIVE_SPACING_IDS.indexOf(s.id) !== -1) {
          var otherLive = lastOtherLiveDose(s.id);
          if (otherLive) {
            var liveFloor = addDaysISO(otherLive.dateISO, LIVE_SPACING_DAYS);
            if (liveFloor > earliestISO) {
              earliestISO = liveFloor;
              limitedBy = '28-day spacing from the ' + (seriesAbbr(otherLive.vaccineId) || 'other live') +
                ' dose on ' + otherLive.dateISO;
            }
          }
        }

        if (earliestISO < todayISO) earliestISO = todayISO;

        /* A dose whose earliest date is already past the series maximum age can
           never be given. ACIP is explicit that the rotavirus 8 month 0 day
           limit is absolute and the 4-day grace does not extend it. */
        if (s.maxAge && earliestISO > addDaysISO(dobISO, s.maxAge)) {
          maxAgeCutoff = { fromDose: i + 1, limitISO: addDaysISO(dobISO, s.maxAge) };
          break;
        }

        var canGiveToday = earliestISO <= todayISO;
        nextDoses.push({
          doseNum: i + 1,
          minAge: minAgeDays,
          minInterval: minIntervalDays,
          recAge: recAgeDays,
          earliestDateISO: earliestISO,
          limitedBy: limitedBy,
          canGiveToday: canGiveToday,
          isOverdue: recAgeDays > 0 && ageDays > recAgeDays + 30
        });

        if (i === 0 && !firstDoseISO) firstDoseISO = earliestISO;
        prevDateISO = earliestISO;
      }

      if (maxAgeCutoff) {
        /* Some doses remain schedulable, some do not. Report only what can
           actually be given, and say plainly that the series cannot finish. */
        dosesNeeded = nextDoses.length;
        if (dosesNeeded === 0) {
          push({
            status: 'aged-out',
            dosesNeeded: 0,
            message: 'The remaining ' + s.abbr + ' dose' + (effectiveTotal - dosesGiven > 1 ? 's' : '') +
              ' cannot be given: the earliest valid date falls after the maximum age for this vaccine (' +
              maxAgeCutoff.limitISO + '). The series cannot be completed.',
            ruleNote: dynamic.decisionNote
          });
          return;
        }
        dynamic.decisionNote = (dynamic.decisionNote ? dynamic.decisionNote + ' ' : '') +
          'Only ' + dosesNeeded + ' further dose' + (dosesNeeded > 1 ? 's' : '') + ' can be given: any dose after ' +
          maxAgeCutoff.limitISO + ' would be past the maximum age for this vaccine, so the series cannot be completed.';
      }

      totalDue += dosesNeeded;
      push({
        status: 'due',
        dosesNeeded: dosesNeeded,
        nextDoses: nextDoses,
        targetDoses: effectiveTotal,
        ruleNote: dynamic.decisionNote,
        isOverdue: nextDoses.some(function (d) { return d.isOverdue; })
      });
    });

    /* ── Needed first (reviewer request) ───────────────────────── */
    var RANK = { due: 0, complete: 1, 'aged-out': 2 };
    var notYet = plan.notYet || [];
    plan = plan.slice().sort(function (a, b) {
      var ra = RANK[a.status], rb = RANK[b.status];
      if (ra !== rb) return ra - rb;
      if (a.status === 'due' && b.status === 'due') {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        return b.dosesNeeded - a.dosesNeeded;
      }
      return 0;
    });

    /* ── What to give today ────────────────────────────────────── */
    var todayVisit = [];
    plan.forEach(function (p) {
      if (p.status !== 'due' || !p.nextDoses || !p.nextDoses.length) return;
      var first = p.nextDoses[0];
      if (!first.canGiveToday) return;
      todayVisit.push({
        vaccineId: p.vaccine.id,
        name: p.vaccine.name,
        abbr: p.vaccine.abbr,
        brands: p.vaccine.brands || '',
        doseNum: first.doseNum,
        ofTotal: p.targetDoses,
        isOverdue: !!first.isOverdue,
        isLive: LIVE_SPACING_IDS.indexOf(p.vaccine.id) !== -1
      });
    });

    /* Doses that cannot be given today, with the date they can be. */
    var upcoming = [];
    plan.forEach(function (p) {
      if (p.status !== 'due' || !p.nextDoses) return;
      p.nextDoses.forEach(function (d) {
        if (d.canGiveToday) return;
        upcoming.push({
          abbr: p.vaccine.abbr, name: p.vaccine.name,
          doseNum: d.doseNum, earliestDateISO: d.earliestDateISO, limitedBy: d.limitedBy
        });
      });
    });
    notYet.forEach(function (n) {
      upcoming.push({
        abbr: n.vaccine.abbr, name: n.vaccine.name, doseNum: 1,
        earliestDateISO: n.earliestDateISO, limitedBy: 'minimum age ' + formatAgeShort(n.minAge)
      });
    });
    upcoming.sort(function (a, b) { return a.earliestDateISO < b.earliestDateISO ? -1 : 1; });

    /* ── Plan-level notes ──────────────────────────────────────── */
    var notes = [];

    /* Live-vaccine spacing (issue #41A). */
    var liveToday = todayVisit.filter(function (t) { return t.isLive; });
    if (liveToday.length >= 2) {
      notes.push({
        level: 'warn',
        title: 'Live vaccine spacing',
        text: liveToday.map(function (t) { return t.abbr; }).join(' and ') +
          ' are both live vaccines and are both due. Give them on the SAME DAY, or separate them by at least 4 weeks. ' +
          'If they are given 1 to 27 days apart the second dose does not count and must be repeated. ' +
          'The 4-day grace period does not apply to this interval.'
      });
    }
    /* A live vaccine actually held back by the 28-day rule. The dose is
       already excluded from today's list and carries its earliest date; this
       states WHY prominently, because it is a rule that gets missed. */
    var liveBlocked = [];
    plan.forEach(function (p) {
      if (p.status !== 'due' || !p.nextDoses || !p.nextDoses.length) return;
      if (LIVE_SPACING_IDS.indexOf(p.vaccine.id) === -1) return;
      var first = p.nextDoses[0];
      if (first.canGiveToday) return;
      if (!/28-day spacing/.test(first.limitedBy || '')) return;
      liveBlocked.push({ abbr: p.vaccine.abbr, earliest: first.earliestDateISO, why: first.limitedBy });
    });
    if (liveBlocked.length) {
      notes.push({
        level: 'critical',
        title: 'Do not give ' + liveBlocked.map(function (b) { return b.abbr; }).join(' or ') + ' today',
        text: liveBlocked.map(function (b) {
          return b.abbr + ' is a live vaccine and is held by the ' + b.why + '. Earliest acceptable date: ' +
            b.earliest + '.';
        }).join(' ') + ' A dose given sooner would not count and would have to be repeated. ' +
          'The 4-day grace period does not apply to this interval.'
      });
    }

    /* RSV monoclonal antibody, for age-eligible infants. */
    var rsvNote = rsvMabNote(ageDays, ctx.gestationalAgeWeeks);
    if (rsvNote) notes.push(rsvNote);

    /* Preterm and low birth weight. */
    if (ctx.gestationalAgeWeeks || ctx.birthWeightGrams) {
      var pretermBits = ['Vaccinate by CHRONOLOGICAL age, not corrected age. Preterm infants follow the same chronological-age schedule as term infants, at full dose, with no dose reduction.'];
      if (ctx.birthWeightGrams && ctx.birthWeightGrams < 2000) {
        if (ctx.motherHBsAg === 'positive' || ctx.motherHBsAg === 'unknown') {
          pretermBits.push('Birth weight under 2000 g with an HBsAg-positive or unknown mother: give HepB vaccine AND HBIG within 12 hours of birth regardless of weight. The birth dose does not count toward the 3-dose series, so 3 further doses are needed.');
        } else {
          pretermBits.push('Birth weight under 2000 g: the HepB birth dose is deferred to age 1 month or hospital discharge, and a dose given at under 2000 g does not count toward the series.');
        }
      }
      notes.push({ level: 'info', title: 'Preterm or low birth weight', text: pretermBits.join(' ') });
    }

    /* High-risk conditions. */
    if (ctx.conditions.length) {
      var picked = CONDITIONS.filter(function (c) { return ctx.conditions.indexOf(c.id) !== -1; });
      if (picked.length) {
        notes.push({
          level: 'critical',
          title: 'High-risk condition selected: this plan is NOT the right schedule',
          text: 'The dose counts below are the general healthy-child schedule and are NOT adjusted for this ' +
            'condition. Pneumococcal sequencing in particular must not be computed from a general tool: the branch ' +
            'depends on the risk group, prior product, age at prior doses and a 5-year polysaccharide interval. ' +
            picked.map(function (c) { return c.label + ' — ' + c.note; }).join(' ') +
            ' Verify against the CDC table of vaccines by medical indication before administering.'
        });
      }
    }

    /* Impossible dose dates: a data-entry problem the clinician must fix. */
    if (dateErrors.length) {
      notes.push({
        level: 'critical',
        title: 'Check ' + dateErrors.length + ' dose date' + (dateErrors.length > 1 ? 's' : ''),
        text: dateErrors.map(function (d) {
          return d.abbr + ' dose dated ' + d.dateISO + ' ' + d.reason + ', so it was ignored. ' +
            'The dose is still counted but its age-at-dose rules could not be applied.';
        }).join(' ')
      });
    }

    /* Doses that did not count. */
    if (invalidDoses.length) {
      notes.push({
        level: 'critical',
        title: invalidDoses.length + ' recorded dose' + (invalidDoses.length > 1 ? 's do' : ' does') + ' not count',
        text: invalidDoses.map(function (d) { return d.abbr + ' dose ' + d.doseNum + ' (' + d.dateISO + '): ' + d.reason; }).join(' ')
      });
    }

    /* Rules the engine could not evaluate for lack of dates. */
    if (unresolved.length) {
      notes.push({
        level: 'warn',
        title: 'Dose dates needed to finish these decisions',
        text: unresolved.map(function (u) { return u.abbr + ': ' + u.message; }).join(' ')
      });
    }

    return {
      ageDays: ageDays,
      ageBand: ageBandFor(ageDays),
      plan: plan,
      notYet: notYet,
      todayVisit: todayVisit,
      upcoming: upcoming,
      notes: notes,
      unresolved: unresolved,
      invalidDoses: invalidDoses,
      dateErrors: dateErrors,
      totalDue: totalDue,
      totalComplete: totalComplete,
      dueSeriesCount: plan.filter(function (p) { return p.status === 'due'; }).length
    };
  }

  return {
    SERIES: SERIES,
    COMBO_PRODUCTS: COMBO_PRODUCTS,
    CONDITIONS: CONDITIONS,
    rsvMabNote: rsvMabNote,
    LIVE_SPACING_IDS: LIVE_SPACING_IDS,
    calculateAgeDays: calculateAgeDays,
    addDaysISO: addDaysISO,
    formatAgeDisplay: formatAgeDisplay,
    formatAgeShort: formatAgeShort,
    ageBandFor: ageBandFor,
    computeCatchupPlan: computeCatchupPlan,
    AGE_CONSTANTS: {
      AGE_12_MO: AGE_12_MO,
      AGE_15_MO: AGE_15_MO,
      AGE_24_MO: AGE_24_MO,
      AGE_4_YR: AGE_4_YR,
      AGE_7_YR: AGE_7_YR,
      AGE_13_YR: AGE_13_YR,
      AGE_15_YR: AGE_15_YR,
      AGE_16_YR: AGE_16_YR,
      AGE_18_YR: AGE_18_YR,
      AGE_26_YR: AGE_26_YR
    }
  };
});
