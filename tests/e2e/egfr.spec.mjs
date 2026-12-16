// @ts-check
import { test, expect } from '@playwright/test';

test.describe('eGFR calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/egfr/');
  });

  test('height=100, Scr=0.5 → eGFR ≈ 82.6, KDIGO G2 shown', async ({ page }) => {
    await page.locator('#height').fill('100');
    await page.locator('#creatinine').fill('0.5');
    await page.getByRole('button', { name: 'Calculate' }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // eGFR = 0.413 * 100 / 0.5 = 82.6
    await expect(page.getByText('82.6', { exact: true })).toBeVisible();

    // KDIGO G2 stage
    await expect(page.getByText('G2', { exact: true })).toBeVisible();

    // Download PDF button appears
    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('invalid input shows inline error, not alert', async ({ page }) => {
    // Fill creatinine only, leave height empty → should trigger inline error
    await page.locator('#creatinine').fill('0.5');

    // Guard: no dialog/alert boxes should fire
    let alertFired = false;
    page.on('dialog', () => { alertFired = true; });

    await page.getByRole('button', { name: 'Calculate' }).click();

    // Results card should NOT be visible
    await expect(page.locator('#resultsCard')).toBeHidden();

    // Inline error element should be visible
    await expect(page.locator('#inputError')).toBeVisible();

    expect(alertFired).toBe(false);
  });
});
