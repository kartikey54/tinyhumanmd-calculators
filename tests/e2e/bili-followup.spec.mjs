// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork } from './helpers.mjs';

/* /bili/ additions: the approximate Bhutani 1999 risk zone and the AAP 2022
   Figure 7 post-discharge follow-up block.

   Reference numbers used below all come from the shipped data files:
     data/bili-thresholds.json  38 wk, no risk factors, phototherapy
                                @48 h = 15.4, exchange @48 h = 22.2
     data/bili-bhutani.json     @48 h  p40 8.6 / p75 10.8 / p95 13.2
   Nothing here hard-codes a clinical value that is not in those files. */

const ZONE_TILE = '#resultsGrid .result-item:has-text("Bhutani Risk Zone")';

async function assess(page, { ga = '38', age, tsb, risk = false } = {}) {
  await page.locator('#ga').selectOption(ga);
  await page.locator('#postnatalAge').fill(String(age));
  await page.locator('#tsbLevel').fill(String(tsb));
  if (risk) await page.locator('#riskChecklist input').first().check();
  await page.locator('#calcBtn').click();
  await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 6000 });
}

test.describe('/bili/ Bhutani risk zone (approximate)', () => {
  test('renders the zone tile and always labels it approximate + digitized', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 12 });

    /* TSB 12 at 48 h sits between the 75th (10.8) and the 95th (13.2). */
    const tile = page.locator(ZONE_TILE);
    await expect(tile).toBeVisible();
    await expect(tile).toContainText('High-intermediate');

    const note = page.locator('#bhutaniNote');
    await expect(note).toBeVisible();
    await expect(note).toContainText('approximate (digitized from Bhutani 1999 Figure 2)');
    await expect(note).toContainText('Screening designation only, not a treatment threshold');
    await expect(note).toContainText('Bhutani VK, Johnson L, Sivieri EM. Pediatrics. 1999;103(1):6-14');
    /* Derivation population must reach the screen, verbatim from the data
       file's _meta.populationCaveat: DAT-positive infants were excluded and
       the nomogram adjusts for neither GA nor neurotoxicity risk factors. */
    await expect(note).toContainText('direct-Coombs-negative');
    await expect(note).toContainText('Does not account for gestational age or neurotoxicity risk factors');
    await expect(note).not.toContainText('Near boundary');
  });

  test('a TSB within 0.3 mg/dL BELOW a percentile track suggests the next higher zone', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    /* 13.0 is 0.2 mg/dL below the 95th (13.2) at 48 h — inside the
       digitization tolerance the data file ships. */
    await assess(page, { age: 48, tsb: 13 });

    await expect(page.locator(ZONE_TILE)).toContainText('High-intermediate');
    await expect(page.locator('#bhutaniNote'))
      .toContainText('within 0.3 mg/dL BELOW the next percentile track');
  });

  /* The near-boundary advice is one-sided. Just ABOVE a track the reported
     zone is ALREADY the higher one, so "consider the next higher zone" would
     escalate past a track that is 2.2 mg/dL away. */
  test('a TSB just ABOVE a percentile track does not suggest escalating again', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    /* 11.0 is 0.2 mg/dL ABOVE the 75th (10.8) at 48 h; the 95th is 13.2. */
    await assess(page, { age: 48, tsb: 11 });

    await expect(page.locator(ZONE_TILE)).toContainText('High-intermediate');
    await expect(page.locator('#bhutaniNote')).not.toContainText('Near boundary');
  });

  test('the top zone never suggests a higher zone, because none exists', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    /* 13.4 is 0.2 mg/dL above the 95th (13.2) at 48 h. */
    await assess(page, { age: 48, tsb: 13.4 });

    await expect(page.locator(ZONE_TILE).locator('.result-value')).toHaveText('High');
    await expect(page.locator('#bhutaniNote')).not.toContainText('Near boundary');
  });

  test('a TSB at or above the 95th percentile is the high zone', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 14 });
    /* Exact match: "High" must not be satisfied by "High-intermediate". */
    await expect(page.locator(ZONE_TILE).locator('.result-value')).toHaveText('High');
  });

  test('below 12 h the zone is not applicable, with the reason', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 6, tsb: 5 });

    await expect(page.locator(ZONE_TILE)).toContainText('n/a');
    await expect(page.locator('#bhutaniNote')).toContainText('not applicable');
    await expect(page.locator('#bhutaniNote')).toContainText('only defined from 12 to 144 hours');
    /* The AAP answer is unaffected by the missing zone. */
    await expect(page.locator('#resultsGrid')).toContainText('Phototherapy Threshold');
  });

  test('no result tile ever shows a negative value once the zone tile exists', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 22 });
    const values = await page.locator('#resultsGrid .result-value').allInnerTexts();
    expect(values).toHaveLength(5);
    for (const v of values) expect(v.trim().startsWith('-')).toBe(false);
  });
});

test.describe('/bili/ AAP 2022 Figure 7 follow-up block', () => {
  test('a 3.4 mg/dL margin renders the 2.0-3.4 band and its verbatim recommendation', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    /* 38 wk no risk @48 h: threshold 15.4 - TSB 12.0 = 3.4 mg/dL. */
    await assess(page, { age: 48, tsb: 12 });

    const block = page.locator('#followUpBlock');
    await expect(block).toBeVisible();
    await expect(block).toContainText('AAP 2022 post-discharge follow-up');
    await expect(block).toContainText('Phototherapy threshold minus TSB = 3.4 mg/dL');
    await expect(block).toContainText('Figure 7 band 2.0-3.4 mg/dL');
    await expect(block).toContainText('TSB or TcB in 4 to 24 hours');
    await expect(block).toContainText('Kemper AR et al. Pediatrics 2022;150:e2022058859');
    await expect(block).toContainText('Figure 7');
  });

  test('the 0.1-1.9 band resolves on the infant’s age', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    /* 48 h, TSB 14.0 → margin 1.4 → 0.1-1.9 band, "Age >=24 hours" row,
       which carries the three "Options:" bullets from Figure 7. */
    await assess(page, { age: 48, tsb: 14 });
    const block = page.locator('#followUpBlock');
    await expect(block).toContainText('Figure 7 band 0.1-1.9 mg/dL');
    await expect(block).toContainText('Age >=24 hours');
    await expect(block).toContainText('Measure TSB in 4 to 24 hours');
    await expect(block).toContainText('Discharge with home phototherapy');
    await expect(block).not.toContainText('Age <24 hours');

    /* 20 h, TSB 9.5 → threshold 10.67 → margin ~1.2 → same band, but the
       "Age <24 hours" row. */
    await page.locator('#postnatalAge').fill('20');
    await page.locator('#tsbLevel').fill('9.5');
    await page.locator('#calcBtn').click();
    await expect(block).toContainText('Age <24 hours');
    await expect(block).toContainText('Delay discharge, consider phototherapy, measure TSB in 4 to 8 hours');
    await expect(block).not.toContainText('Age >=24 hours');
  });

  test('a discharge-timing band shows both sub-rows, since the page has no discharge time', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    /* 48 h, TSB 9.0 → margin 6.4 → the 5.5-6.9 band. */
    await assess(page, { age: 48, tsb: 9 });

    const block = page.locator('#followUpBlock');
    await expect(block).toContainText('Figure 7 band 5.5-6.9 mg/dL');
    await expect(block).toContainText('Discharging <72 hours');
    await expect(block).toContainText('Follow-up within 2 days');
    await expect(block).toContainText('Discharging >=72 hours');
    await expect(block).toContainText('Clinical judgment');
  });

  test('a TSB at or above the phototherapy threshold exits Figure 7 to phototherapy', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 20 });

    const block = page.locator('#followUpBlock');
    await expect(block).toContainText('begin phototherapy');
    await expect(block).toContainText('does not apply');
    await expect(block).not.toContainText('Figure 7 band');
  });

  test('below 12 h Figure 7 does not apply and the early-discharge fallback shows', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 6, tsb: 5 });

    const block = page.locator('#followUpBlock');
    await expect(block).toContainText('Figure 7 does not apply below 12 hours of age');
    await expect(block).toContainText('follow-up bilirubin measure between 24 and 48 hours of age');
    await expect(block).not.toContainText('Figure 7 band');
  });

  /* The guideline sentence is about AAP Table 1 factors, which this tool never
     collects; the checklist collects Table 2 neurotoxicity factors, whose
     effect is already inside the threshold and therefore inside the margin. So
     the caveat is shown on every banded result, with that scope spelled out,
     rather than being triggered by a Table 2 checkbox. */
  test('the Table 1 risk-factor caveat is shown with its scope, checklist or not', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    const block = page.locator('#followUpBlock');
    const caveat = 'should also take into consideration the presence of other hyperbilirubinemia risk factors';

    await assess(page, { age: 48, tsb: 8, risk: true });
    await expect(block).toContainText(caveat);
    await expect(block).toContainText('Table 1 risk factors are not collected by this tool');

    await page.reload();
    await assess(page, { age: 48, tsb: 8 });
    await expect(block).toContainText(caveat);
    await expect(block).toContainText('Table 1 risk factors are not collected by this tool');
  });
});

/* Regression: clicking Assess while the two soft-fail files were still in
   flight used to print a permanent, and false, "reference data did not load"
   card that never re-rendered once the files arrived. */
test.describe('/bili/ slow load of the two new data files', () => {
  test('assessing mid-flight says "still loading", never "did not load"', async ({ page }) => {
    await stubExternalNetwork(page);
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route('**/data/bili-bhutani.json', async (route) => { await held; await route.continue(); });
    await page.route('**/data/bili-aap2022-followup.json', async (route) => { await held; await route.continue(); });

    await page.goto('/bili/');
    await page.locator('#ga').selectOption('38');
    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('12');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible();
    await expect(err).toContainText('still loading');
    await expect(page.locator('#resultsCard')).toBeHidden();
    await expect(page.locator('#bhutaniNote')).not.toContainText('did not load');

    /* Let both files land, and wait for them, before re-assessing: the point
       of the test is the recovery, not how fast the dev server answers. */
    const landed = Promise.all([
      page.waitForResponse('**/data/bili-bhutani.json'),
      page.waitForResponse('**/data/bili-aap2022-followup.json')
    ]);
    release();
    await landed;
    await assess(page, { age: 48, tsb: 12 });
    await expect(page.locator(ZONE_TILE)).toContainText('High-intermediate');
    await expect(page.locator('#followUpBlock')).toBeVisible();
  });
});

test.describe('/bili/ additions do not disturb the existing assessment', () => {
  test('thresholds, banner and margin are unchanged at 38 wk / 48 h / TSB 12', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 12 });

    const grid = page.locator('#resultsGrid');
    await expect(grid).toContainText('15.4');
    await expect(grid).toContainText('22.2');
    await expect(grid).toContainText('Below Photo Threshold');
    await expect(page.locator('#riskBanner')).toContainText(/Continue routine monitoring/i);
  });

  test('Clear hides both new blocks', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 12 });
    await expect(page.locator('#followUpBlock')).toBeVisible();

    await page.locator('#clearBtn').click();
    await expect(page.locator('#followUpBlock')).toBeHidden();
    await expect(page.locator('#bhutaniNote')).toBeHidden();
  });

  test('changing an input marks the new blocks stale with the rest of the card', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 12 });

    await page.locator('#tsbLevel').fill('25');
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);
    /* .is-stale .followup-block is in the dimming list. */
    const opacity = await page.locator('#followUpBlock').evaluate(
      (el) => getComputedStyle(el).opacity
    );
    expect(Number(opacity)).toBeLessThan(1);
  });

  test('the PDF spec carries the zone and the follow-up rows plus both citations', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    /* Capture the spec the page hands TinyPDF rather than parsing the PDF. */
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      const orig = w.TinyPDF.attach;
      w.TinyPDF.attach = (id, builder) => {
        w.__biliPdfSpec = builder();
        return orig.call(w.TinyPDF, id, builder);
      };
    });

    await assess(page, { age: 48, tsb: 12 });

    const spec = await page.evaluate(() => /** @type {any} */ (window).__biliPdfSpec);
    const labels = spec.outputs.map((o) => o.label);
    expect(labels).toContain('Bhutani risk zone (approximate)');
    expect(labels).toContain('Recommended follow-up (AAP 2022 Fig 7)');

    const zone = spec.outputs.find((o) => o.label === 'Bhutani risk zone (approximate)').value;
    expect(zone).toMatch(/High-intermediate/);
    expect(zone).toMatch(/digitized from Bhutani 1999 Figure 2/);

    const fu = spec.outputs.find((o) => o.label === 'Recommended follow-up (AAP 2022 Fig 7)').value;
    expect(fu).toMatch(/2\.0-3\.4 mg\/dL/);
    expect(fu).toMatch(/TSB or TcB in 4 to 24 hours/);

    const refs = spec.references.join(' ');
    expect(refs).toMatch(/Kemper AR/);
    expect(refs).toMatch(/Bhutani VK/);
    expect(refs).toMatch(/Figure 7/);

    /* The pre-existing rows and summary must be untouched. */
    expect(labels).toContain('Phototherapy threshold');
    expect(labels).toContain('Exchange transfusion threshold');
    expect(spec.summary).toMatch(/Below phototherapy threshold/);
  });
});

test.describe('/bili/ nomogram gets the Bhutani percentile lines', () => {
  test('the chart adds three dashed Bhutani datasets with legend entries', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');
    await assess(page, { age: 48, tsb: 12 });

    await expect(page.locator('#chartSection')).toBeVisible();
    const datasets = await page.locator('#biliChart').evaluate((el) => {
      const Chart = /** @type {any} */ (window).Chart;
      const c = Chart.getChart(/** @type {HTMLCanvasElement} */ (el));
      return c.data.datasets.map((d) => ({
        label: d.label,
        dash: d.borderDash ? d.borderDash.join(',') : null,
        points: d.data.length,
      }));
    });

    const bhutani = datasets.filter((d) => /^Bhutani/.test(d.label));
    expect(bhutani.map((d) => d.label)).toEqual([
      'Bhutani 95th percentile (approx)',
      'Bhutani 75th percentile (approx)',
      'Bhutani 40th percentile (approx)',
    ]);
    /* Dashed differently from the AAP exchange curve's [6,4]. */
    for (const d of bhutani) {
      expect(d.dash).toBe('2,3');
      expect(d.points).toBeGreaterThan(10);
    }
    /* The two AAP threshold curves and the patient point still come first. */
    expect(datasets.slice(0, 3).map((d) => d.label)).toEqual([
      'Phototherapy Threshold', 'Exchange Transfusion', 'Patient TSB',
    ]);
  });
});
