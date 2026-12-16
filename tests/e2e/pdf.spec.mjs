// @ts-check
import { test, expect } from '@playwright/test';
import path from 'path';

test.describe('PDF download (eGFR representative calc)', () => {
  test('fill inputs, calculate, download PDF → filename starts tinyhumanmd-egfr- and blob is non-empty', async ({ page }) => {
    await page.goto('/calculators/egfr/');

    await page.locator('#height').fill('100');
    await page.locator('#creatinine').fill('0.5');
    await page.getByRole('button', { name: 'Calculate' }).click();

    // Wait for results card and download button
    await expect(page.locator('#resultsCard')).toBeVisible();
    await expect(page.locator('#downloadPdfBtn')).toBeVisible();

    // Intercept the download
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#downloadPdfBtn').click();
    const download = await downloadPromise;

    const filename = download.suggestedFilename();
    expect(filename).toMatch(/^tinyhumanmd-egfr/);
    expect(filename).toMatch(/\.pdf$/);

    // Read the downloaded blob and verify it's a non-empty PDF
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    const { readFileSync } = await import('fs');
    const content = readFileSync(downloadPath);
    expect(content.length).toBeGreaterThan(100);
    // PDF magic bytes: %PDF
    expect(content.slice(0, 4).toString('ascii')).toBe('%PDF');
  });
});
