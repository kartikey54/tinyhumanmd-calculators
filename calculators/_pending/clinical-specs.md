# Pediatric clinical calculators. Verified specs

Source of truth for the 9 calculators added in this batch. Each spec captures
inputs, formula/scoring logic, output bands, and the canonical reference. The
adversarial reviewer cross-checks implementation against this file. Tests
reference the band boundaries listed here.

> **Important:** for any calculator listed as "verified against canonical
> source," cross-check still required by the reviewer. For "approximate model"
> calculators (Kaiser EOS, UTICalc), the UI captures full input set but the
> probability output is a simplified model. The page links to the canonical
> tool for the definitive number.

---

## 1. eGFR. Bedside Schwartz (2009)

**Slug:** `egfr` · **Reference:** Schwartz GJ et al. New equations to estimate GFR in children with CKD. JASN 2009;20:629-637.

**Inputs:**
- Height (cm), 30–250
- Serum creatinine (mg/dL), 0.1–10
- Optional: age, sex (for original-Schwartz alternate)

**Formula:**
- **Bedside Schwartz** (default, validated 2009): `eGFR = 0.413 × height_cm / Scr_mgdL` (ml/min/1.73 m²)
- **Original Schwartz** (older): `eGFR = k × height_cm / Scr_mgdL` where k = 0.45 (infants <1 y), 0.55 (children + adolescent F), 0.7 (adolescent M >13 y)

**Output bands (KDIGO CKD staging):**
- ≥90: G1 (normal/high). Ok
- 60–89: G2 (mild ↓). Warn
- 45–59: G3a (mild–moderate). Warn
- 30–44: G3b (moderate–severe). Risk-high
- 15–29: G4 (severe). Risk-high
- <15: G5 (kidney failure). Risk-high

**Disclaimer:** Validated for ages 1–16 with CKD. Less accurate in acute kidney injury, very young infants, or muscle-mass extremes.

---

## 2. Centor / McIsaac strep pharyngitis

**Slug:** `strep` · **Reference:** McIsaac WJ et al. The validity of a sore throat score in family practice. CMAJ 2000;163(7):811-815.

**Inputs (4 Centor criteria + age modifier):**
- Tonsillar exudate (yes/no)
- Tender anterior cervical lymphadenopathy (yes/no)
- Fever > 38°C (yes/no)
- Absence of cough (yes/no. I.e. no cough = +1)
- Age (years, 3+)

**Score:**
- Each Centor criterion present: +1 (max 4)
- Age modifier:
  - 3–14 y: +1
  - 15–44 y: 0
  - ≥45 y: −1
- Total range: −1 to +5

**Output bands (McIsaac):**
- ≤0: ~1–2.5% strep. No testing or antibiotics. Ok
- 1: ~5–10%. No testing. Ok
- 2: ~11–17%. RADT recommended; treat if positive. Warn
- 3: ~28–35%. RADT recommended; treat if positive. Warn
- ≥4: ~51–53%. RADT recommended (do NOT treat empirically per IDSA in peds; back-up culture for negative RADT in age <16). Risk-high

**Note:** Per IDSA 2012, do NOT use Centor/McIsaac alone in children. Must confirm with RADT/culture before antibiotics.

---

## 3. IV maintenance fluids (4-2-1 / Holliday-Segar) + deficit

**Slug:** `fluids` · **Reference:** Holliday MA, Segar WE. The maintenance need for water in parenteral fluid therapy. Pediatrics 1957;19:823-832.

**Inputs:**
- Weight (kg), 0.5–150
- Optional: dehydration severity (none / mild 5% / moderate 10% / severe 15%)
- Optional: shock present (yes → recommend 20 ml/kg bolus before deficit calc)

**Maintenance formula (4-2-1 rule, hourly):**
- For first 10 kg: 4 ml/kg/hr
- For 10–20 kg: 2 ml/kg/hr (additional)
- For >20 kg: 1 ml/kg/hr (additional)
- Daily volume (100-50-20): 100 ml/kg first 10 kg + 50 ml/kg next 10 kg + 20 ml/kg above 20 kg
- Adult cap: ~125 ml/hr (3000 ml/day). Flag if exceeded

**Deficit replacement:**
- mild 5%: 50 ml/kg
- moderate 10%: 100 ml/kg
- severe 15%: 150 ml/kg
- Replace ½ over first 8 hr, ½ over next 16 hr (after shock corrected)

**Outputs:**
- Hourly maintenance (ml/hr)
- 24-hr maintenance (ml)
- Total deficit (ml)
- Combined rate first 8 hr (maintenance + ½ deficit)
- Combined rate next 16 hr (maintenance + ½ deficit)
- Bolus recommendation if shock

**Bands:** informational, no risk band. Just compute + show.

**Disclaimer:** Maintenance only. Adjust for ongoing losses, fever, sepsis, surgery. Hyponatremic risk on hypotonic fluids. Current guidance favors isotonic (NS, LR, Plasmalyte) for most pediatric maintenance per AAP 2018.

---

## 4. Anaphylaxis epinephrine + Broselow

**Slug:** `anaphylaxis` · **References:**
- Sicherer SH, Simons FER. Epinephrine for first-aid management of anaphylaxis. Pediatrics 2017;139(3):e20164006.
- Broselow tape. Lubitz DS et al. A rapid method for estimating weight and resuscitation drug dosages from length in the pediatric age group. Ann Emerg Med 1988;17(6):576-581.

### A) Epinephrine dose by weight

**Inputs:** weight (kg), 1–150

**Formula:**
- Dose: 0.01 mg/kg IM, 1:1000 (= 1 mg/ml) concentration
- **Max single dose: 0.5 mg adult** (per ACAAI/AAAAI)
- **Max ped (some sources): 0.3 mg**. Flag both bounds in the output
- Volume = 0.01 ml/kg of 1:1000

**Auto-injector recommendation (US labeling):**
- <7.5 kg: ampule preferred (auto-injector dose may exceed 0.01 mg/kg target)
- 7.5–14 kg: 0.1 mg auto-injector (Auvi-Q 0.1 mg or use ampule)
- 15–29 kg: 0.15 mg (EpiPen Jr / Auvi-Q 0.15 mg)
- ≥30 kg: 0.3 mg (EpiPen / Auvi-Q 0.3 mg)

**Output:** dose (mg), volume (ml), recommended auto-injector size, repeat interval (5–15 min if no improvement).

### B) Broselow length-to-weight estimation

**Input:** length/height (cm), 50–150

**Lookup (Broselow zones, approximate centroid weights):**
- 50–58 cm: 3 kg (Grey)
- 59–66 cm: 4–5 kg (Pink)
- 67–74 cm: 6–7 kg (Red)
- 75–84 cm: 8–9 kg (Purple)
- 85–95 cm: 10–11 kg (Yellow)
- 96–107 cm: 12–14 kg (White)
- 108–121 cm: 15–18 kg (Blue)
- 122–133 cm: 19–22 kg (Orange)
- 134–143 cm: 24–28 kg (Green)
- 144–155 cm: 30–36 kg (Green-extension)

**Output:** estimated weight, color zone, suggested epi auto-injector size based on weight.

**Disclaimer:** Broselow underestimates for older obese children. Use measured weight when available.

---

## 5. Westley croup score + Pediatric Respiratory Assessment Measure (PRAM)

**Slug:** `asthma-croup` · **References:**
- Westley CR et al. Nebulized racemic epinephrine by IPPB for the treatment of croup. Am J Dis Child 1978;132(5):484-487.
- Chalut DS, Ducharme FM, Davis GM. The Preschool Respiratory Assessment Measure (PRAM): a responsive index of acute asthma severity. J Pediatr 2000;137(6):762-768.

### A) Westley croup score

**5 items, total 0–17:**
- Inspiratory stridor: None (0), When agitated (1), At rest (2)
- Retractions: None (0), Mild (1), Moderate (2), Severe (3)
- Air entry: Normal (0), Decreased (1), Markedly decreased (2)
- Cyanosis: None (0), With agitation (4), At rest (5)
- Level of consciousness: Normal (0), Disoriented/decreased (5)

**Bands:**
- ≤2: mild. Ok
- 3–7: moderate. Warn
- 8–11: severe. Risk-high
- ≥12: impending respiratory failure. Risk-high

### B) PRAM (asthma severity)

**5 items, total 0–12:**
- Suprasternal retractions: Absent (0), Present (2)
- Scalene retractions: Absent (0), Present (2)
- Air entry: Normal (0), ↓ at base (1), ↓ apex+base (2), Minimal/absent (3)
- Wheezing: Absent (0), Expiratory only (1), Insp+exp (2), Audible w/o stethoscope OR silent chest with severe distress (3)
- O₂ saturation: ≥95% (0), 92–94% (1), <92% (2)

**Bands:**
- 0–3: mild. Ok
- 4–7: moderate. Warn
- 8–12: severe. Risk-high

**Disclaimer:** PRAM validated 2–17 y. Westley validated for laryngotracheitis/croup in children.

---

## 6. Pediatric Glasgow Coma Scale + FOUR Score

**Slug:** `coma` · **References:**
- Holmes JF et al. Performance of the pediatric Glasgow Coma Scale score in the evaluation of children with blunt head trauma. Acad Emerg Med 2005;12(9):814-819.
- Wijdicks EFM et al. Validation of a new coma scale: the FOUR score. Ann Neurol 2005;58(4):585-593.

### A) Pediatric GCS (3–15)

**Eye opening (1–4):**
- 1 None, 2 To pain, 3 To voice, 4 Spontaneous

**Verbal response. Pre-verbal (<2 y) (1–5):**
- 1 None
- 2 Inconsolable, agitated
- 3 Persistent crying, screaming to pain
- 4 Crying but consolable
- 5 Smiles, oriented to sound, follows objects, interacts

**Verbal response. Verbal (≥2 y) (1–5):**
- 1 None, 2 Incomprehensible sounds, 3 Inappropriate words, 4 Confused, 5 Oriented

**Motor (1–6):**
- 1 None, 2 Decerebrate (extension to pain), 3 Decorticate (flexion to pain), 4 Withdrawal from pain, 5 Localizes pain, 6 Obeys commands (or "spontaneous, purposeful" for infants)

**Bands:**
- 13–15: mild. Ok
- 9–12: moderate. Warn
- ≤8: severe. Risk-high (consider intubation)

### B) FOUR Score (0–16)

Each component 0–4. **LOWER = WORSE.**

**Eye (E):**
- 0 closed even to pain · 1 closed but open to pain · 2 closed but open to loud voice · 3 open but not tracking · 4 open or opened, tracking + blinks on command

**Motor (M):**
- 0 no response or generalized myoclonus · 1 extension · 2 flexion · 3 localizing · 4 thumbs-up / fist / peace sign on command

**Brainstem (B):**
- 0 pupil + corneal reflexes absent · 1 pupil OR corneal absent · 2 one pupil wide and fixed · 3 one pupil OR one corneal absent · 4 pupil + corneal reflexes intact

**Respiration (R):**
- 0 ventilator rate or apnea · 1 breathes above ventilator rate · 2 not intubated, irregular · 3 not intubated, Cheyne-Stokes · 4 not intubated, regular

**Bands:**
- 13–16: minimal impairment. Ok
- 9–12: moderate. Warn
- 5–8: severe. Risk-high
- 0–4: highly predictive of mortality. Risk-high

---

## 7. UTICalc (Pittsburgh). Pre-test estimator

**Slug:** `uti` · **Reference:** Shaikh N et al. Development and Validation of a Calculator for Estimating the Probability of Urinary Tract Infection in Young Febrile Children. JAMA Pediatr 2018;172(6):550-556.

**Population:** febrile children 2–24 months.

**Pre-test inputs:**
- Age (months, 2–24). Risk highest <12 mo
- Sex (female / male circumcised / male uncircumcised)
- Race (Black / non-Black). Increased risk in non-Black
- Maximum temperature (°F or °C)
- Duration of fever (<48 hr / ≥48 hr)
- Other source of fever found on exam (yes/no. Yes lowers probability)

**Post-test (urinalysis) inputs (added):**
- Leukocyte esterase (none / trace / + / ++ / +++)
- Nitrite (negative / positive)
- WBC per HPF (numeric)
- Bacteria on Gram stain (none / few / many)

**Pre-test probability**. Simplified scheme (scoring approximation, NOT the
exact Shaikh logistic regression). Each factor adds points:

- Female: +2
- Uncircumcised male: +2
- Circumcised male: +0 (baseline very low risk ~0.1%)
- Non-Black race: +1
- Age <12 mo: +1
- Tmax ≥39 °C (102.2 °F): +1
- Fever ≥48 h: +1
- No other source of fever: +1

Score ranges:
- 0–1: <2% probability. No testing recommended. Ok
- 2–3: 2–5%. Testing recommended (urinalysis). Warn
- 4–5: 5–10%. Testing recommended. Warn
- ≥6: >10%. Strong recommendation to test. Risk-high

**Post-test (with UA):** if pre-test ≥2 AND any of (LE ≥+, nitrite +, ≥10 WBC/HPF, bacteria many) → high probability (>5%) of UTI → empirical antibiotics consideration with culture.

**Note:** This is a simplified scoring approximation. The page MUST link to the canonical UTICalc tool (https://uticalc.pitt.edu) for the definitive published probability.

---

## 8. PECARN head injury rule

**Slug:** `pecarn` · **Reference:** Kuppermann N et al. Identification of children at very low risk of clinically important brain injuries after head trauma: a prospective cohort study. Lancet 2009;374(9696):1160-1170.

Two independent age-stratified rules.

**Common upfront input:**
- Age (toggle: <2 y vs 2–18 y)

### A) Age <2 years

**Step 1. High-risk predictors (any present → CT recommended, ciTBI ~4.4%):**
- GCS ≤14 OR other signs of altered mental status (agitation, somnolence, repetitive questioning, slow response)
- Palpable skull fracture

**Step 2. Intermediate predictors (any present + Step 1 negative → observation vs CT, ciTBI ~0.9%):**
- Occipital, parietal, or temporal scalp hematoma
- Loss of consciousness ≥5 sec
- Severe mechanism: MVC with patient ejection / death of another passenger / rollover; pedestrian or bicyclist without helmet struck by motorized vehicle; fall >3 ft (0.9 m); head struck by high-impact object
- Not acting normally per parent

**Step 3. None of the above → no CT, ciTBI <0.02%**

### B) Age 2–18 years

**Step 1. High-risk (any → CT, ciTBI ~4.3%):**
- GCS ≤14 OR signs of altered mental status
- Signs of basilar skull fracture (hemotympanum, raccoon eyes, Battle's sign, otorrhea or rhinorrhea)

**Step 2. Intermediate (any + Step 1 negative → observation vs CT, ciTBI ~0.9%):**
- History of loss of consciousness
- History of vomiting
- Severe mechanism (same as <2 y rule, plus fall >5 ft / 1.5 m)
- Severe headache

**Step 3. None → no CT, ciTBI <0.05%**

**Output:** tier 1 (CT) / tier 2 (observe vs CT. Clinical judgment, parental preference, prior imaging, multiple findings, worsening) / tier 3 (no CT). Plus ciTBI risk %.

**Disclaimer:** Decision support only. Clinician must weigh radiation exposure, observation time, and parental preference. Negative predictive value extremely high (>99%) when all predictors absent.

---

## 9. Kaiser Permanente Neonatal Early-Onset Sepsis (EOS)

**Slug:** `eos` · **References:**
- Puopolo KM et al. Estimating the probability of neonatal early-onset infection on the basis of maternal risk factors. Pediatrics 2011;128(5):e1155-1163.
- Escobar GJ et al. Stratification of risk of early-onset sepsis in newborns ≥34 weeks' gestation. Pediatrics 2014;133(1):30-36.
- Canonical online tool: https://neonatalsepsiscalculator.kaiserpermanente.org/

**Population:** newborns ≥34 weeks gestation.

**Inputs:**
- Local incidence of EOS per 1000 live births (default 0.5)
- Gestational age (weeks, decimal. E.g. 39.4)
- Highest maternal antepartum temperature (°F or °C, no fever default)
- ROM duration (hours)
- Maternal GBS status (positive / negative / unknown)
- Maternal antibiotic type (4 categories per Kaiser):
  - Broad-spectrum ≥4 hr before delivery
  - Broad-spectrum 2–3.9 hr OR GBS-specific ≥2 hr
  - GBS-specific <2 hr OR no abx
- Clinical exam (well-appearing / equivocal / clinical illness)

**Approximate model:** Implementation uses the published Escobar 2014 logistic regression coefficients as a simplified scoring scheme, NOT the proprietary regression.

Risk tier from clinical exam (post-delivery):
- Well-appearing + low risk pre-test (e.g. GBS adequate prophylaxis, no chorio): routine care
- Equivocal (transient distress, abnormal vital signs improving): vital signs every 4 hr × 24 hr + reassess
- Clinical illness (persistent distress, hemodynamic instability): blood culture + empirical antibiotics

**Output:** approximate EOS probability per 1000, recommended action tier, **prominent link to the canonical Kaiser tool for the validated regression number**.

**Disclaimer:** This page provides input capture and tier recommendations matching the Kaiser framework. For the published Escobar regression probability, use the canonical Kaiser tool (linked). Do not use this page as the sole basis for treatment decisions.

---

---

## 10. APGAR Score

**Slug:** `apgar` · **Reference:** Apgar V. A proposal for a new method of evaluation of the newborn infant. Curr Res Anesth Analg 1953;32(4):260-267. Public domain. AAP/ACOG 2006.

**Timepoints:** 1 minute and 5 minute (toggle).

**5 components (each 0–2):**
- Appearance (skin color): 0=blue/pale all over, 1=blue extremities/pink body, 2=pink all over
- Pulse (heart rate): 0=absent, 1=<100 bpm, 2=≥100 bpm
- Grimace (reflex irritability): 0=no response, 1=grimace/feeble cry, 2=vigorous cry/cough/sneeze
- Activity (muscle tone): 0=limp, 1=some flexion, 2=active motion
- Respiration (breathing effort): 0=absent, 1=slow/irregular, 2=strong cry/regular

**Total: 0–10**

**Bands:**
- 7–10: Normal. Ok
- 4–6: Moderately Depressed. Warn
- 0–3: Severely Depressed. Risk-high

---

## 11. New Ballard Score

**Slug:** `ballard` · **Reference:** Ballard JL et al. J Pediatr 1991;119(3):417-423. Public domain.

**12 criteria (each −1 to +5):**
- Neuromuscular (6): Posture, Square Window, Arm Recoil, Popliteal Angle, Scarf Sign, Heel-to-Ear
- Physical (6): Skin, Lanugo, Plantar Surface, Breast, Eye/Ear, Genitals (sex-specific)

**Total: −10 to +50**

**GA lookup table (every 5 pts = ~2 weeks):**
- −10 to −6 → 20 wk; −5 to −1 → 22 wk; 0–4 → 24 wk; 5–9 → 26 wk; 10–14 → 28 wk
- 15–19 → 30 wk; 20–24 → 32 wk; 25–29 → 34 wk; 30–34 → 36 wk; 35–39 → 38 wk
- 40–44 → 40 wk; 45–49 → 42 wk; 50–55 → 44 wk

**Output bands (by estimated GA):**
- GA <28 wk: Extremely/Very Preterm. Risk-high
- GA 28–31 wk: Very Preterm. Risk-high
- GA 32–36 wk: Preterm. Warn
- GA 37–41 wk: Term. Ok
- GA ≥42 wk: Post-term. Warn

**Accuracy:** ±2 weeks. Optimal timing 12–96 hours of life. Sex-specific genital criterion (toggle).

---

## 12. Pediatric BP Percentile + Hypertension Staging

**Slug:** `bp-pediatric` · **Reference:** Flynn JT et al. Pediatrics 2017;140(3):e20171904. AAP Tables 6 & 7.

**Inputs:** Sex (M/F), Age (1–17 y), Height (cm), Measured SBP (mmHg), Measured DBP (mmHg).

**Data model:** 50th height percentile column only for this implementation. Full AAP 2017 tables include 7 height percentiles (5th–95th). Height deviation warning shown when patient height is >15 cm from 50th percentile for age/sex.

**Classification (AAP 2017):**
- Normal: SBP AND DBP < 90th percentile
- Elevated: SBP or DBP ≥90th but <95th %ile OR SBP ≥120 in adolescents (age ≥13)
- Stage 1 HTN: ≥95th to <95th+12 mmHg
- Stage 2 HTN: ≥95th+12 OR SBP ≥140/DBP ≥90 in adolescents (age ≥13)

**Output bands:** normal (ok), elevated (warn), stage1 (warn), stage2 (risk-high)

**Disclaimer:** Height-50th percentile model only. Refer to full AAP 2017 tables for other height percentiles. Diagnosis requires BP elevated on ≥3 separate occasions.

**Data file:** `/data/aap-2017-bp-percentiles.json`

---

## 13. Wong-Baker FACES Pain Scale

**Slug:** `pain-faces` · **Reference/Attribution:** ©1983 Wong-Baker FACES Foundation. Used with permission. www.WongBakerFACES.org

**Mandatory attribution:** Every page rendering MUST include verbatim "©1983 Wong-Baker FACES Foundation. Used with permission. www.WongBakerFACES.org" in the page banner, result card, footer, and PDF.

**Face graphics:** Simple geometric CSS faces (NOT the official copyrighted illustration). Links to wongbakerfaces.org for official visual.

**6 positions:**
- 0 = No Hurt
- 2 = Hurts Little Bit
- 4 = Hurts Little More
- 6 = Hurts Even More
- 8 = Hurts Whole Lot
- 10 = Hurts Worst

**Bands:**
- 0: No pain. Ok
- 1–3: Mild. Ok
- 4–6: Moderate. Warn
- 7–10: Severe. Risk-high

**For children ≥3 years who can self-report.**

---

## 14. RDAI. Respiratory Distress Assessment Instrument

**Slug:** `rdai` · **Reference:** Lowell DI et al. Pediatrics 1987;79(6):939-945.

**5 components (original Lowell formulation):**
- Wheezing Location: 0=none, 1=expiratory only/terminal expiratory, 2=entire expiration, 3=inspiratory and expiratory (max 3)
- Wheezing Extent: 0=none, 1=≤2 of 4 lung fields, 2=≥3 of 4 lung fields (max 2)
- Supraclavicular Retractions: 0=absent, 1=mild, 2=moderate/severe (max 2)
- Intercostal Retractions: 0=absent, 1=mild, 2=moderate/severe (max 2)
- Subcostal Retractions: 0=absent, 1=mild, 2=moderate/severe (max 2)

**Total: 0–11** (note: some modified versions report max 17 with nasal flaring/grunting)

**Output bands:**
- 0–3: Mild. Ok
- 4–8: Moderate. Warn
- ≥9: Severe. Risk-high

---

## Cross-cutting requirements (apply to all 9 calculators)

- Mobile-first responsive layout. Same patterns as existing calc pages
- "Download PDF" button via `TinyPDF.attach`
- Print-friendly via `@media print` (already in design.css for tool pages)
- All numeric inputs: validation against ranges in the spec
- All radio/select inputs: required before "Calculate" enables
- Result card hidden until calculation
- Footer disclaimer: "For clinical decision support only. Not a substitute for clinical judgment. Verify against current guidelines and your institution's protocols."
- Reference citation in result/footer
- Active nav: Calculators dropdown highlights when on these pages
