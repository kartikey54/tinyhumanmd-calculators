// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Strep / McIsaac score calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/strep/');
  });

  test('all 4 criteria yes + age 10 → score 5, risk-high band', async ({ page }) => {
    // Centor criteria: each +1
    await page.locator('input[name="tonsillar"][value="yes"]').check();
    await page.locator('input[name="lymph"][value="yes"]').check();
    await page.locator('input[name="fever"][value="yes"]').check();
    await page.locator('input[name="nocough"][value="yes"]').check();
    // Age 10 = +1 modifier (3–14 y)
    await page.locator('#age').fill('10');

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Score display should show 5
    await expect(page.locator('#scoreDisplay')).toContainText('5');

    // Risk-high band visible (risk-high class on banner)
    await expect(page.locator('#riskBanner.level-risk-high')).toBeVisible();

    // Download PDF button appears
    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('missing criteria: button stays enabled and lists what is missing', async ({ page }) => {
    const btn = page.getByRole('button', { name: 'Calculate', exact: true });
    await expect(btn).toBeEnabled();

    await page.locator('input[name="tonsillar"][value="yes"]').check();
    await page.locator('input[name="lymph"][value="yes"]').check();
    await page.locator('input[name="fever"][value="yes"]').check();
    await btn.click();

    const err = page.locator('#formErrors');
    await expect(err).toBeVisible();
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText('Absence of cough is required.');
    await expect(err).toContainText('Age is required.');
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('age below the 3 y gate is explained, not silently ignored', async ({ page }) => {
    for (const name of ['tonsillar', 'lymph', 'fever', 'nocough']) {
      await page.locator(`input[name="${name}"][value="yes"]`).check();
    }
    await page.locator('#age').fill('2');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#formErrors')).toContainText('3 years or older');
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('all criteria no + age 50 → score -1, ok band', async ({ page }) => {
    await page.locator('input[name="tonsillar"][value="no"]').check();
    await page.locator('input[name="lymph"][value="no"]').check();
    await page.locator('input[name="fever"][value="no"]').check();
    await page.locator('input[name="nocough"][value="no"]').check();
    await page.locator('#age').fill('50');

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#resultsCard')).toBeVisible();
    await expect(page.locator('#riskBanner.level-ok')).toBeVisible();
  });
});
