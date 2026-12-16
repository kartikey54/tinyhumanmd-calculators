/* ================================================================
   TinyHumanMD | Calculator Manifest
   Single source of truth for the calculator set.

   Read by:
     - shared/nav.js          (Calculators dropdown)
     - calculators/index.html (table view + grid view)

   To add a calculator:
     1. Build the calc page under /calculators/<id>/ (or a top-level
        directory like /bili/, /growth/ for legacy paths).
     2. Add an entry to CALCULATORS below.
     3. Pick 1–4 tags from TAG_FAMILIES (validated by the manifest test).
     4. Add a `source` linking to the original clinical reference.
     5. Bump the sw.js cache name to flush the precache.
   ================================================================ */
(function () {
  'use strict';

  /* Tag controlled vocabulary. The manifest test fails the build if
     any calculator entry uses a tag outside these families. */
  var TAG_FAMILIES = {
    specialty: [
      'Vaccines', 'Cardiology', 'Nephrology', 'Hematology', 'ID',
      'Endocrine', 'Trauma', 'Resp', 'Neuro', 'GI', 'Renal',
      'Heme/Onc', 'Neonatal', 'Derm', 'Allergy', 'Pain'
    ],
    useCase: [
      'Risk score', 'Decision rule', 'Dosing', 'Schedule', 'Growth',
      'Triage', 'Severity score'
    ],
    age: [
      'Newborn', 'Infant', 'Pediatric', 'Adolescent', 'Adult'
    ],
    setting: [
      'ED', 'Inpatient', 'Outpatient', 'NICU', 'Bedside', 'Primary care'
    ]
  };

  /* The 20 calculators. Order here is the default display order; the
     table view sorts alphabetically by name by default. */
  var CALCULATORS = [
    {
      id: 'catch-up',
      name: 'Catch-Up',
      href: '/catch-up/',
      description: 'Minimum-interval catch-up immunization schedule using current ACIP rules.',
      tags: ['Vaccines', 'Schedule', 'Pediatric', 'Primary care'],
      source: {
        label: 'CDC ACIP General Best Practice Guidelines',
        url: 'https://www.cdc.gov/vaccines/hcp/imz-best-practices/'
      },
      addedOn: '2025-12-01'
    },
    {
      id: 'growth',
      name: 'Growth',
      href: '/growth/',
      description: 'Plot weight, length/height, head circumference, BMI vs WHO, CDC, Fenton 2025.',
      tags: ['Growth', 'Pediatric', 'Primary care'],
      source: {
        label: 'CDC growth charts; Fenton 2025; WHO',
        url: 'https://www.cdc.gov/growthcharts/'
      },
      addedOn: '2025-12-15'
    },
    {
      id: 'bili',
      name: 'Bilirubin',
      href: '/bili/',
      description: 'AAP 2022 phototherapy and exchange-transfusion thresholds for newborns ≥35 weeks.',
      tags: ['Neonatal', 'Risk score', 'Newborn', 'Inpatient'],
      source: {
        label: 'AAP 2022 Hyperbilirubinemia Guideline',
        url: 'https://publications.aap.org/pediatrics/article/150/3/e2022058859/188726'
      },
      addedOn: '2026-01-05'
    },
    {
      id: 'ga-calc',
      name: 'GA Calc',
      href: '/ga-calc/',
      description: 'Gestational age, corrected age, EDD, LMP for preterm and term infants.',
      tags: ['Neonatal', 'Newborn', 'Bedside'],
      source: {
        label: 'AAP / ACOG dating conventions',
        url: 'https://www.acog.org/clinical/clinical-guidance/committee-opinion/articles/2017/05/methods-for-estimating-the-due-date'
      },
      addedOn: '2026-01-10'
    },
    {
      id: 'dosing',
      name: 'Dosing',
      href: '/dosing/',
      description: 'Weight-based pediatric drug dose calculator (mg/kg → mL of common formulations).',
      tags: ['Dosing', 'Pediatric', 'Primary care', 'ED'],
      source: {
        label: 'AAP Red Book + ePocrates pediatric dosing',
        url: 'https://publications.aap.org/redbook'
      },
      addedOn: '2026-01-15'
    },
    {
      id: 'egfr',
      name: 'eGFR',
      href: '/calculators/egfr/',
      description: 'Bedside Schwartz (2009) pediatric GFR with KDIGO 2024 staging.',
      tags: ['Nephrology', 'Risk score', 'Pediatric', 'Bedside'],
      source: {
        label: 'Schwartz 2009 (JASN); KDIGO 2024 CKD',
        url: 'https://pubmed.ncbi.nlm.nih.gov/19158356/'
      },
      addedOn: '2026-02-01'
    },
    {
      id: 'strep',
      name: 'Strep Score',
      href: '/calculators/strep/',
      description: 'Centor / McIsaac score for strep pharyngitis pre-test probability.',
      tags: ['ID', 'Decision rule', 'Primary care', 'ED'],
      source: {
        label: 'McIsaac 1998 (CMAJ)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/9529162/'
      },
      addedOn: '2026-02-03'
    },
    {
      id: 'fluids',
      name: 'IV Fluids',
      href: '/calculators/fluids/',
      description: 'Holliday-Segar 4-2-1 maintenance + deficit calculator with AAP 2018 caps.',
      tags: ['Dosing', 'Pediatric', 'Inpatient', 'ED'],
      source: {
        label: 'Holliday & Segar 1957 (Pediatrics); AAP 2018',
        url: 'https://publications.aap.org/pediatrics/article/142/6/e20183083'
      },
      addedOn: '2026-02-04'
    },
    {
      id: 'anaphylaxis',
      name: 'Anaphylaxis',
      href: '/calculators/anaphylaxis/',
      description: 'Epinephrine dose + Broselow length-to-weight estimator for peds anaphylaxis.',
      tags: ['Allergy', 'Dosing', 'Pediatric', 'ED'],
      source: {
        label: 'Sicherer 2017 (Pediatrics); Broselow tape',
        url: 'https://publications.aap.org/pediatrics/article/139/3/e20164005'
      },
      addedOn: '2026-02-05'
    },
    {
      id: 'asthma-croup',
      name: 'Asthma/Croup',
      href: '/calculators/asthma-croup/',
      description: 'Westley croup score and PRAM asthma severity with management bands.',
      tags: ['Resp', 'Severity score', 'Pediatric', 'ED'],
      source: {
        label: 'Westley 1978; PRAM Chalut 2000 (J Pediatr)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/10657830/'
      },
      addedOn: '2026-02-06'
    },
    {
      id: 'coma',
      name: 'Coma Scales',
      href: '/calculators/coma/',
      description: 'Pediatric Glasgow Coma Scale and FOUR Score side by side.',
      tags: ['Neuro', 'Severity score', 'Pediatric', 'ED'],
      source: {
        label: 'Teasdale 1974 (Lancet); Wijdicks 2005 (Ann Neurol)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/16178024/'
      },
      addedOn: '2026-02-07'
    },
    {
      id: 'uti',
      name: 'UTICalc',
      href: '/calculators/uti/',
      description: 'Shaikh 2018 pre-test probability for UTI in febrile infants 2–24 months.',
      tags: ['ID', 'Risk score', 'Infant', 'ED'],
      source: {
        label: 'Shaikh 2018 (JAMA Peds)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/29710324/'
      },
      addedOn: '2026-02-08'
    },
    {
      id: 'pecarn',
      name: 'PECARN Head',
      href: '/calculators/pecarn/',
      description: 'CT decision rule for pediatric head trauma (<2 yrs and 2–18 yrs strata).',
      tags: ['Trauma', 'Decision rule', 'Pediatric', 'ED'],
      source: {
        label: 'Kuppermann 2009 (Lancet)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/19758692/'
      },
      addedOn: '2026-02-10'
    },
    {
      id: 'eos',
      name: 'Kaiser EOS',
      href: '/calculators/eos/',
      description: 'Neonatal early-onset sepsis risk (Kaiser model approximation).',
      tags: ['Neonatal', 'Risk score', 'Newborn', 'NICU'],
      source: {
        label: 'Kuzniewicz 2017 (JAMA Peds); neonatalsepsiscalculator.kaiserpermanente.org',
        url: 'https://pubmed.ncbi.nlm.nih.gov/28319238/'
      },
      addedOn: '2026-02-12'
    },
    {
      id: 'apgar',
      name: 'APGAR',
      href: '/calculators/apgar/',
      description: 'APGAR Score at 1 and 5 minutes (and beyond) for newborn assessment.',
      tags: ['Neonatal', 'Severity score', 'Newborn', 'Bedside'],
      source: {
        label: 'Apgar 1953 (Curr Res Anesth Analg)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/13083014/'
      },
      addedOn: '2026-05-04'
    },
    {
      id: 'ballard',
      name: 'Ballard',
      href: '/calculators/ballard/',
      description: 'New Ballard Score for gestational-age estimation (20–44 weeks).',
      tags: ['Neonatal', 'Severity score', 'Newborn', 'NICU'],
      source: {
        label: 'Ballard 1991 (J Pediatr)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/1880657/'
      },
      addedOn: '2026-05-04'
    },
    {
      id: 'bp-pediatric',
      name: 'BP (Peds)',
      href: '/calculators/bp-pediatric/',
      description: 'AAP 2017 pediatric BP percentile + hypertension staging by age, sex, height.',
      tags: ['Cardiology', 'Risk score', 'Pediatric', 'Primary care'],
      source: {
        label: 'AAP 2017 Clinical Practice Guideline (Flynn)',
        url: 'https://publications.aap.org/pediatrics/article/140/3/e20171904'
      },
      addedOn: '2026-05-04'
    },
    {
      id: 'pain-faces',
      name: 'Pain (Wong-Baker)',
      href: '/calculators/pain-faces/',
      description: 'Wong-Baker FACES Pain Rating Scale (0–10), self-report ages 3+.',
      tags: ['Pain', 'Severity score', 'Pediatric', 'Bedside'],
      source: {
        label: 'Wong & Baker 1988 (Pediatr Nurs); wongbakerfaces.org',
        url: 'https://wongbakerfaces.org/'
      },
      addedOn: '2026-05-04'
    },
    {
      id: 'rdai',
      name: 'RDAI',
      href: '/calculators/rdai/',
      description: 'Respiratory Distress Assessment Instrument for bronchiolitis severity.',
      tags: ['Resp', 'Severity score', 'Infant', 'ED'],
      source: {
        label: 'Lowell 1987 (Pediatrics). RDAI 0–17',
        url: 'https://pubmed.ncbi.nlm.nih.gov/3588129/'
      },
      addedOn: '2026-05-04'
    },
    {
      id: 'mid-parental-height',
      name: 'Mid-Parental Height',
      href: '/calculators/mid-parental-height/',
      description: 'Target adult height from parental heights, with the ±8.5 cm expected range.',
      tags: ['Endocrine', 'Growth', 'Pediatric', 'Primary care'],
      source: {
        label: 'Tanner, Goldstein & Whitehouse 1970 (Arch Dis Child)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/5491878/'
      },
      addedOn: '2026-09-03'
    }
  ];

  /* Expose globals. Read by nav.js and calculators/index.html. */
  window.TINYHUMAN_CALCULATORS = CALCULATORS;
  window.TINYHUMAN_TAG_FAMILIES = TAG_FAMILIES;
})();
