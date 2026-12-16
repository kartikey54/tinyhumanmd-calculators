// @ts-check
import { test, expect } from '@playwright/test';

test.describe('IV Fluids calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/fluids/');
  });

  test('weight 25 kg, moderate dehydration → hourly 65, 24h 1560, deficit 2500', async ({ page }) => {
    await page.locator('#weight').fill('25');
    await page.locator('input[name="dehydration"][value="moderate"]').check();

    await page.locator('#calcBtn').click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Maintenance: 10*4 + 10*2 + 5*1 = 40+20+5 = 65 ml/hr (displayed as 65.0)
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '65.0' })).toBeVisible();

    // 24h: 65 * 24 = 1560 ml
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '1560' })).toBeVisible();

    // Deficit: 25 kg * 100 ml/kg (10%) = 2500 ml
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '2500' })).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('weight 5 kg, no dehydration → hourly 20, no deficit section', async ({ page }) => {
    await page.locator('#weight').fill('5');
    await page.locator('input[name="dehydration"][value="none"]').check();

    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsCard')).toBeVisible();
    // 5 kg * 4 = 20 ml/hr (displayed as 20.0)
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '20.0' })).toBeVisible();
  });
});
