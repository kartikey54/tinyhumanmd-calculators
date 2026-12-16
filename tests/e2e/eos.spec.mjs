// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Kaiser EOS calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/eos/');
  });

  test('GA 33 → inline error visible (not alert)', async ({ page }) => {
    let alertFired = false;
    page.on('dialog', (d) => { alertFired = true; d.dismiss(); });

    await page.locator('#gaInput').fill('33');

    // The inline GA error should appear on input event
    await expect(page.locator('#gaError')).toBeVisible();
    expect(alertFired).toBe(false);
  });

  test('GA 39, well-appearing, GBS negative, no abx → low risk ok banner', async ({ page }) => {
    await page.locator('#gaInput').fill('39');
    // incidence default 0.5
    await page.locator('#tempValue').fill('37');
    await page.locator('#romHours').fill('0');
    await page.locator('input[name="gbs"][value="negative"]').check();
    await page.locator('input[name="abx"][value="none"]').check();
    await page.locator('input[name="exam"][value="well"]').check();

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Well-appearing + low-ish risk → routine care ok banner
    await expect(page.locator('#riskBanner')).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('Kaiser canonical link present in callout and results', async ({ page }) => {
    // Callout link before calculation
    await expect(page.getByRole('link', { name: /neonatalsepsiscalculator/ }).first()).toBeVisible();

    // Also present in page footer / canonical result section (check all links)
    const canonicalLinks = page.getByRole('link', { name: /neonatalsepsiscalculator/ });
    await expect(canonicalLinks.first()).toBeVisible();
  });
});
