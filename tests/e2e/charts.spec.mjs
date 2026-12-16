// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork, attachConsoleCollector } from './helpers.mjs';

/* Charts have silently zero-sized in past regressions. These tests
   guard the rendered size and the existence of a real Chart.js
   instance for each charted page. */

test.describe('chart rendering regressions', () => {
  // Open-source build: the schedule homepage is not part of this repository.
  test.skip('home timeline renders with width, height, and >= 10 rows', async ({ page }) => {
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/');

    const container = page.locator('#timelineContainer');
    await expect(container).toBeVisible({ timeout: 4000 });

    /* Wait for at least 10 child rows to render. */
    await expect.poll(
      async () => container.evaluate((el) => el.children.length),
      { timeout: 4000 }
    ).toBeGreaterThanOrEqual(10);

    const box = await container.boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeGreaterThan(800);
    expect(box.height).toBeGreaterThan(200);

    expect(errors).toEqual([]);
  });

  test('growth chart renders and re-renders across tabs', async ({ page }) => {
    test.slow(); /* date-pick + Chart.js init can push this past 8s on cold dev server */
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/growth/');

    /* Date 12 months ago and today, in YYYY-MM-DD. */
    const today = new Date();
    const dob = new Date(today);
    dob.setUTCFullYear(today.getUTCFullYear() - 1);
    const fmt = (d) => d.toISOString().slice(0, 10);

    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill(fmt(dob));
    await page.locator('#measureDate').fill(fmt(today));
    await page.locator('#weight').fill('9.5');
    await page.locator('#length').fill('75');
    await page.locator('#headCirc').fill('45');
    await page.locator('#calcBtn').click();

    const chartsSection = page.locator('#chartsSection');
    await expect(chartsSection).toBeVisible({ timeout: 6000 });

    const canvas = page.locator('#growthChart');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeGreaterThan(200);
    expect(box.height).toBeGreaterThan(200);

    /* A real Chart.js instance is bound to the canvas. */
    const chartInstance = await canvas.evaluate((el) => {
      const Chart = /** @type {any} */ (window).Chart;
      if (!Chart || typeof Chart.getChart !== 'function') return null;
      const c = Chart.getChart(/** @type {HTMLCanvasElement} */ (el));
      return c ? { type: c.config && c.config.type, datasets: c.data.datasets.length } : null;
    });
    expect(chartInstance).not.toBeNull();
    expect(chartInstance.datasets).toBeGreaterThan(0);

    /* Capture a per-tab signature so we can detect a re-render after a
       tab switch. The y-axis title differs per metric (weight/length/hc),
       which is the most reliable change point. */
    const datasetSig = async () =>
      canvas.evaluate((el) => {
        const Chart = /** @type {any} */ (window).Chart;
        const c = Chart.getChart(/** @type {HTMLCanvasElement} */ (el));
        if (!c) return '';
        const yTitle =
          (c.options &&
            c.options.scales &&
            c.options.scales.y &&
            c.options.scales.y.title &&
            c.options.scales.y.title.text) || '';
        return String(yTitle);
      });

    const sigWeight = await datasetSig();
    expect(sigWeight.length).toBeGreaterThan(0);

    await page.locator('.chart-tab[data-metric="length"]').click();
    await expect.poll(datasetSig, { timeout: 4000 }).not.toBe(sigWeight);
    const sigLength = await datasetSig();

    await page.locator('.chart-tab[data-metric="hc"]').click();
    await expect.poll(datasetSig, { timeout: 4000 }).not.toBe(sigLength);

    expect(errors.filter((e) => /chart/i.test(e))).toEqual([]);
  });

  test('growth serial mode plots every pasted point on one chart', async ({ page }) => {
    test.slow();
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2025-06-01');
    await page.locator('#isSerial').check();
    await page.locator('#pasteToggleBtn').click();
    await page.locator('#pasteArea').fill('2025-09-01\t6.2\t62\t41\n2025-12-01\t7.6\t68\t43.5\n2026-03-01\t8.7\t72\t45');
    await page.locator('#parsePasteBtn').click();
    await expect(page.locator('#serialRows tr')).toHaveCount(3);
    await page.locator('#calcBtn').click();

    await expect(page.locator('#chartsSection')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#serialResults tbody tr')).toHaveCount(9); /* 3 points x 3 metrics */

    const canvas = page.locator('#growthChart');
    const sig = await canvas.evaluate((el) => {
      const Chart = /** @type {any} */ (window).Chart;
      const c = Chart.getChart(/** @type {HTMLCanvasElement} */ (el));
      if (!c) return null;
      const patient = c.data.datasets.find((d) => d.label === 'Patient');
      return { datasets: c.data.datasets.length, patientPoints: patient ? patient.data.length : 0 };
    });
    expect(sig).not.toBeNull();
    expect(sig.datasets).toBe(8); /* 7 percentile curves + 1 patient series */
    expect(sig.patientPoints).toBe(3);

    expect(errors.filter((e) => /chart/i.test(e))).toEqual([]);
  });

  test('bili chart renders with non-zero dimensions', async ({ page }) => {
    await stubExternalNetwork(page);
    const errors = attachConsoleCollector(page);
    await page.goto('/bili/');

    await page.locator('#ga').selectOption('38');
    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('12');
    await page.locator('#calcBtn').click();

    const chartSection = page.locator('#chartSection');
    await expect(chartSection).toBeVisible({ timeout: 4000 });

    const canvas = page.locator('#biliChart');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeGreaterThan(200);
    expect(box.height).toBeGreaterThan(100);

    const hasInstance = await canvas.evaluate((el) => {
      const Chart = /** @type {any} */ (window).Chart;
      return !!(Chart && Chart.getChart && Chart.getChart(/** @type {HTMLCanvasElement} */ (el)));
    });
    expect(hasInstance).toBe(true);

    expect(errors.filter((e) => /chart/i.test(e))).toEqual([]);
  });
});

/* Chart.js is CDN-only. A blocked CDN used to throw inside displayResults
   before TinyPDF.attach() ran, so the Download PDF button silently never
   appeared and nothing on the page said why. */
test.describe('Chart.js CDN failure degrades gracefully', () => {
  async function blockChartCdn(page) {
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  }

  test('bili still renders thresholds and the PDF button', async ({ page }) => {
    await stubExternalNetwork(page);
    await blockChartCdn(page);
    await page.goto('/bili/');

    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('12');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsGrid')).toContainText('Phototherapy Threshold', { timeout: 6000 });
    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
    await expect(page.locator('#chartNote')).toContainText(/chart library did not load/i);
    await expect(page.locator('#chartSection')).toBeHidden();

    /* The AAP 2022 follow-up block and the Bhutani zone note both render
       before the chart try/catch, so a blocked CDN must not take them down
       with the nomogram. */
    await expect(page.locator('#followUpBlock')).toContainText('AAP 2022 post-discharge follow-up');
    await expect(page.locator('#followUpBlock')).toContainText('Figure 7 band');
    await expect(page.locator('#bhutaniNote')).toContainText('approximate (digitized from Bhutani 1999 Figure 2)');
  });

  test('growth still renders percentiles and the PDF button', async ({ page }) => {
    await stubExternalNetwork(page);
    await blockChartCdn(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill('2025-01-15');
    await page.locator('#measureDate').fill('2026-01-15');
    await page.locator('#weight').fill('9.5');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsGrid')).toContainText('Weight-for-Age', { timeout: 6000 });
    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
    await expect(page.locator('#chartNote')).toContainText(/chart library did not load/i);
    await expect(page.locator('#chartsSection')).toBeHidden();
  });
});
