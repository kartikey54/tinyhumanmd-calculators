// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork, attachConsoleCollector } from './helpers.mjs';

/* /growth/: Olsen 2010 preterm reference selector + serial (longitudinal)
   measurement mode. Single-measurement behavior is guarded elsewhere
   (charts.spec.mjs, legacy-calcs.spec.mjs); these tests cover the additions. */

const OLSEN_CITATION = /Olsen IE.*Pediatrics\. 2010;125\(2\):e214/;

async function patientDataset(page) {
  return page.locator('#growthChart').evaluate((el) => {
    const Chart = /** @type {any} */ (window).Chart;
    const c = Chart && Chart.getChart && Chart.getChart(/** @type {HTMLCanvasElement} */ (el));
    if (!c) return null;
    const ds = c.data.datasets.find((d) => d.label === 'Patient');
    return {
      total: c.data.datasets.length,
      points: ds ? ds.data.map((p) => ({ x: p.x, y: p.y })) : [],
      xTitle: String(c.options.scales.x.title.text || ''),
    };
  });
}

test.describe('/growth/ preterm reference selector (Olsen 2010)', () => {
  test('offers Fenton 2025 and Olsen 2010 only, inside the preterm row', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    const sel = page.locator('#pretermRef');
    await expect(sel).toBeHidden();
    await page.locator('#isPreterm').check();
    await expect(page.locator('#pretermRow')).toBeVisible();
    await expect(sel).toBeVisible();
    await expect(sel).toHaveValue('fenton-2025');

    const values = await sel.locator('option').evaluateAll((os) => os.map((o) => /** @type {HTMLOptionElement} */ (o).value));
    expect(values).toEqual(['fenton-2025', 'olsen-2010']);
    expect(values).not.toContain('fenton-2013'); /* unlicensed, must not ship */
    await expect(sel.locator('option[value="olsen-2010"]')).toHaveText(/Olsen 2010 \(23.41 wk, US\)/);
  });

  test('scores against Olsen 2010 and names the reference + citation in results, chart caption and PDF', async ({ page }) => {
    test.slow();
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2026-01-01');
    await page.locator('#measureDate').fill('2026-02-01'); /* ~1 mo -> PMA ~34.4 wk */
    await page.locator('#isPreterm').check();
    await page.locator('#gaWeeks').fill('30');
    await page.locator('#pretermRef').selectOption('olsen-2010');
    await page.locator('#weight').fill('2.0');
    await page.locator('#length').fill('44');
    await page.locator('#headCirc').fill('31');
    await page.locator('#calcBtn').click();

    const grid = page.locator('#resultsGrid');
    await expect(grid).toContainText('Weight-for-GA (Olsen 2010)', { timeout: 6000 });
    await expect(grid).toContainText('Length-for-GA (Olsen 2010)');
    await expect(grid).toContainText('HC-for-GA (Olsen 2010)');
    await expect(page.locator('#chartStandard')).toContainText('Olsen 2010 standard');
    await expect(page.locator('#chartStandard')).toContainText(OLSEN_CITATION);
    await expect(page.locator('#calcError')).toBeHidden();

    await expect(page.locator('#chartsSection')).toBeVisible();
    await expect(page.locator('#chartRefNote')).toBeVisible();
    await expect(page.locator('#chartRefNote')).toContainText('Olsen 2010 preterm curves');
    await expect(page.locator('#chartRefNote')).toContainText(OLSEN_CITATION);

    const ds = await patientDataset(page);
    expect(ds).not.toBeNull();
    expect(ds.xTitle).toMatch(/Post-menstrual Age/);
    /* Intrauterine caveat (data file _meta.caveats[0]) is surfaced in the note and chart caption. */
    await expect(page.locator('#metricNote')).toContainText('intrauterine (birth-size) reference');
    await expect(page.locator('#chartRefNote')).toContainText('not validated for postnatal serial growth');
    expect(ds.points).toHaveLength(1);
    expect(ds.points[0].x).toBeGreaterThan(34);
    expect(ds.points[0].x).toBeLessThan(35);
    expect(ds.points[0].y).toBe(2.0);

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
    expect(errors.filter((e) => /chart|growth/i.test(e))).toEqual([]);
  });

  test('Olsen GA range is enforced in JS with an inline error (GA 22 wk)', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill('2026-01-01');
    await page.locator('#measureDate').fill('2026-01-15');
    await page.locator('#isPreterm').check();
    await page.locator('#gaWeeks').fill('22'); /* valid for the page gate + Fenton, below Olsen's 23 */
    await page.locator('#pretermRef').selectOption('olsen-2010');
    await page.locator('#weight').fill('0.6');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 4000 });
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText(/Olsen 2010 covers 23.41 weeks/);
    await expect(page.locator('#resultsCard')).toBeHidden();
    expect(alerted).toBe(false);

    /* Same GA is fine on Fenton 2025 (22-50 wk). */
    await page.locator('#pretermRef').selectOption('fenton-2025');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsGrid')).toContainText('Weight-for-GA (Fenton 2025)', { timeout: 6000 });
    await expect(err).toBeHidden();
  });

  test('beyond 41 wk PMA Olsen hands off to WHO corrected age', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2026-01-01');
    await page.locator('#measureDate').fill('2026-05-01'); /* ~4 mo -> PMA ~47 wk */
    await page.locator('#isPreterm').check();
    await page.locator('#gaWeeks').fill('30');
    await page.locator('#pretermRef').selectOption('olsen-2010');
    await page.locator('#weight').fill('4.5');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsGrid')).toContainText('Weight-for-Age', { timeout: 6000 });
    await expect(page.locator('#resultsGrid')).not.toContainText('Olsen');
    await expect(page.locator('#chartStandard')).toContainText(/^WHO standard/);
    await expect(page.locator('#chartStandard')).toContainText('corrected from');
    /* The chosen reference was not used: the note must say so, not stay silent. */
    const note = page.locator('#metricNote');
    await expect(note).toBeVisible();
    await expect(note).toContainText(/Olsen 2010 covers 23–41 wk post-menstrual age; at \d+\.\d wk PMA this measurement was scored against WHO/);
  });

  test('age is gated in JS to the references\u2019 240-month domain (single mode)', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('1976-01-01');
    await page.locator('#measureDate').fill('2026-01-01');
    await page.locator('#weight').fill('85');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toContainText(/growth references end at 20 years \(240 months\)/, { timeout: 4000 });
    await expect(page.locator('#resultsCard')).toBeHidden();
  });
});

test.describe('/growth/ serial measurements mode', () => {
  const SERIAL_ROWS = ['2026-01-15\t9.5\t75\t45', '2026-03-15\t10.2\t78\t46', '2026-05-15\t10.6\t80\t46.8'].join('\n');

  async function openSerial(page) {
    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill('2025-01-15');
    await page.locator('#isSerial').check();
    await expect(page.locator('#serialCard')).toBeVisible();
  }

  test('is off by default and single mode is untouched', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await expect(page.locator('#isSerial')).not.toBeChecked();
    await expect(page.locator('#serialCard')).toBeHidden();
    await expect(page.locator('#serialResults')).toBeHidden();
    await expect(page.locator('#weight')).toBeEnabled();
  });

  test('paste three rows -> parsed table, per-point percentile/z table, all points on the chart, PDF button', async ({ page }) => {
    test.slow();
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/growth/');
    await openSerial(page);

    /* Three blank rows are seeded; the paste replaces them. */
    await expect(page.locator('#serialRows tr')).toHaveCount(3);
    await expect(page.locator('#weight')).toBeDisabled();

    await page.locator('#pasteToggleBtn').click();
    await expect(page.locator('#pasteBox')).toBeVisible();
    await expect(page.locator('label[for="pasteArea"]')).toBeVisible();
    const placeholder = await page.locator('#pasteArea').getAttribute('placeholder');
    expect(placeholder).toMatch(/2026-01-15/);
    await page.locator('#pasteArea').fill(SERIAL_ROWS);
    await page.locator('#parsePasteBtn').click();

    const rows = page.locator('#serialRows tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1).locator('.serial-date')).toHaveValue('2026-03-15');
    await expect(rows.nth(2).locator('.serial-weight')).toHaveValue('10.6');
    await expect(page.locator('#serialError')).toBeHidden();
    await expect(page.locator('#serialRowCount')).toHaveText('3 / 30 rows');

    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#calcError')).toBeHidden();
    await expect(page.locator('#chartStandard')).toContainText('Serial: 3 points');
    await expect(page.locator('#chartStandard')).toContainText('2026-01-15 → 2026-05-15');

    /* 3 points x 3 metrics = 9 rows, z to 2 dp, percentile to 1 dp */
    const resRows = page.locator('#serialResults tbody tr');
    await expect(resRows).toHaveCount(9);
    await expect(page.locator('#serialResults thead')).toContainText('Percentile');
    await expect(page.locator('#serialResults thead')).toContainText('Δz');
    const firstCells = await resRows.first().locator('td').allTextContents();
    expect(firstCells[0]).toBe('2026-01-15');
    expect(firstCells[2]).toBe('Weight-for-Age');
    expect(firstCells[4]).toMatch(/^\d+\.\d%$/);
    expect(firstCells[5]).toMatch(/^-?\d+\.\d\d$/);
    expect(firstCells[6]).toBe('—'); /* no previous point */
    const secondWeight = await resRows.nth(3).locator('td').allTextContents();
    expect(secondWeight[2]).toBe('Weight-for-Age');
    expect(secondWeight[6]).toMatch(/^[+-]\d+\.\d\d$/);

    /* Chart: seven percentile curves + one Patient series with all 3 points. */
    await expect(page.locator('#chartsSection')).toBeVisible();
    const ds = await patientDataset(page);
    expect(ds).not.toBeNull();
    expect(ds.total).toBe(8);
    expect(ds.points).toHaveLength(3);
    expect(ds.points.map((p) => p.y)).toEqual([9.5, 10.2, 10.6]);
    expect(ds.points[0].x).toBeLessThan(ds.points[1].x);
    expect(ds.points[1].x).toBeLessThan(ds.points[2].x);
    await expect(page.locator('#chartRefNote')).toContainText('WHO curves');

    /* Tab switch redraws from the cached point set with the right unit axis. */
    await page.locator('.chart-tab[data-metric="hc"]').click();
    await expect.poll(async () => (await patientDataset(page)).points.length, { timeout: 4000 }).toBe(3);
    const hc = await patientDataset(page);
    expect(hc.points.map((p) => p.y)).toEqual([45, 46, 46.8]);

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();

    /* Editing any serial cell after results marks them stale. */
    await expect(page.locator('#staleNotice')).toBeHidden();
    await rows.nth(0).locator('.serial-weight').fill('9.7');
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);

    expect(errors.filter((e) => /chart|growth/i.test(e))).toEqual([]);
  });

  test('paste parser reports out-of-range cells inline and keeps the good rows', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await openSerial(page);

    await page.locator('#pasteToggleBtn').click();
    await page.locator('#pasteArea').fill('2026-01-15\t250\t75\t45\n2026-02-15,9.5,76,45.5');
    await page.locator('#parsePasteBtn').click();

    await expect(page.locator('#serialRows tr')).toHaveCount(1);
    const err = page.locator('#serialError');
    await expect(err).toBeVisible();
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText(/line 1: Weight must be greater than 0 and no more than 200 kg/);
  });

  test('serial rows are validated in JS: missing date/age and pasted out-of-range values are refused', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });
    await openSerial(page);

    const rows = page.locator('#serialRows tr');
    await rows.nth(0).locator('.serial-weight').fill('9.5'); /* no date, no age */
    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toContainText(/Row 1: enter a date or an age/i, { timeout: 4000 });
    await expect(page.locator('#resultsCard')).toBeHidden();

    await rows.nth(0).locator('.serial-age').fill('12');
    await rows.nth(1).locator('.serial-age').fill('14');
    await rows.nth(1).locator('.serial-weight').fill('300'); /* HTML max is 200; JS must re-check */
    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toContainText(/Row 2: Weight must be greater than 0 and no more than 200 kg/);
    await expect(page.locator('#resultsCard')).toBeHidden();
    expect(alerted).toBe(false);

    /* Age has a JS gate too: 1200 "months" (a pasted column of days) must not
       score as a 20-year-old on the clamped CDC row. */
    await rows.nth(1).locator('.serial-weight').fill('10.1');
    await rows.nth(1).locator('.serial-age').fill('1200');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toContainText(/Row 2: age is 100\.0 years; the growth references end at 20 years/);
    await expect(page.locator('#resultsCard')).toBeHidden();

    /* Fix the row: age-only entry (no dates) scores fine. */
    await rows.nth(1).locator('.serial-age').fill('14');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#serialResults tbody tr')).toHaveCount(2);
    await expect(page.locator('#chartStandard')).toContainText('12 mo → 14 mo');
  });

  test('serial percentiles never print an impossible 0.0% / 100.0%', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await openSerial(page);
    const rows = page.locator('#serialRows tr');
    /* WHO female weight-for-age (data/who-lms.json): 6.0 kg at 12 mo is
       z -3.39 (pct 0.03), 14.5 kg at 13 mo is z +3.55 (pct 99.98). Neither hits
       the +/-5 z clamp, but both round to 0.0% / 100.0% at 1 dp. */
    await rows.nth(0).locator('.serial-age').fill('12');
    await rows.nth(0).locator('.serial-weight').fill('6.0');
    await rows.nth(1).locator('.serial-age').fill('13');
    await rows.nth(1).locator('.serial-weight').fill('14.5');
    await page.locator('#calcBtn').click();
    const cells = page.locator('#serialResults tbody tr td:nth-child(5)');
    await expect(cells).toHaveCount(2, { timeout: 6000 });
    await expect(cells.nth(0)).toHaveText('<0.1%');
    await expect(cells.nth(1)).toHaveText('>99.9%');
    const txt = await page.locator('#serialResults').innerText();
    expect(txt).not.toMatch(/\b0\.0%|\b100\.0%/);
  });

  test('points straddling WHO/CDC are all tabulated but only the larger group is drawn', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await openSerial(page);

    const rows = page.locator('#serialRows tr');
    const fill = async (i, age, w) => {
      await rows.nth(i).locator('.serial-age').fill(String(age));
      await rows.nth(i).locator('.serial-weight').fill(String(w));
    };
    await fill(0, 18, 10.5);
    await fill(1, 22, 11.2);
    await fill(2, 30, 12.8); /* > 24 mo -> CDC */
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#serialResults tbody tr')).toHaveCount(3);
    await expect(page.locator('#metricNote')).toBeVisible();
    await expect(page.locator('#metricNote')).toContainText(/plots the WHO curves/);
    await expect(page.locator('#metricNote')).toContainText(/30 mo \(CDC\)/);
    const ds = await patientDataset(page);
    expect(ds.points).toHaveLength(2);
  });

  test('add/remove rows, 30-row cap, and Clear resets serial state', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await openSerial(page);

    const rows = page.locator('#serialRows tr');
    await expect(rows).toHaveCount(3);
    await rows.nth(0).locator('.serial-remove').click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('.serial-remove')).toHaveAttribute('aria-label', 'Remove row 1');

    for (let i = 2; i < 30; i++) await page.locator('#addRowBtn').click();
    await expect(rows).toHaveCount(30);
    await page.locator('#addRowBtn').click();
    await expect(rows).toHaveCount(30);
    await expect(page.locator('#serialError')).toContainText(/at most 30 rows/);

    await page.locator('#clearBtn').click();
    await expect(page.locator('#isSerial')).not.toBeChecked();
    await expect(page.locator('#serialCard')).toBeHidden();
    await expect(page.locator('#weight')).toBeEnabled();
    await expect(page.locator('#serialRows tr')).toHaveCount(0);
  });

  test('mobile 390px: serial table scrolls inside its wrapper, page does not overflow, paste label visible', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await stubExternalNetwork(page);
    await page.goto('/growth/');
    await openSerial(page);
    await page.locator('#pasteToggleBtn').click();
    await expect(page.locator('#pasteBox')).toBeVisible();
    await expect(page.locator('label[for="pasteArea"]')).toBeVisible();
    await expect(page.locator('#pasteArea')).toBeVisible();

    const metrics = await page.evaluate(() => {
      const wrap = document.querySelector('.serial-table-wrap');
      const table = document.querySelector('#serialTable');
      return {
        docScrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        wrapOverflowX: wrap ? getComputedStyle(wrap).overflowX : null,
        wrapW: wrap ? wrap.clientWidth : 0,
        tableW: table ? table.scrollWidth : 0,
      };
    });
    /* Assert against the literal viewport: innerWidth grows with an overflow,
       so comparing to it can never fail. */
    expect(metrics.innerW).toBe(390);
    expect(metrics.docScrollW).toBeLessThanOrEqual(390);
    expect(metrics.wrapOverflowX).toBe('auto');
    expect(metrics.tableW).toBeGreaterThan(metrics.wrapW); /* it really is scrolling, not squashed */

    /* iOS focus-zoom floor: every serial control is >= 16px at 390px. */
    const under = await page.evaluate(() => Array.from(document.querySelectorAll('#serialCard input, #serialCard textarea'))
      .map((el) => parseFloat(getComputedStyle(el).fontSize)).filter((fs) => fs < 15.99));
    expect(under).toEqual([]);
    await ctx.close();
  });
});
