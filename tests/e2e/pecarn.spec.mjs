// @ts-check
import { test, expect } from '@playwright/test';

test.describe('PECARN head injury calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/pecarn/');
  });

  test('under-2 mode + palpable skull fracture → Tier 1 (CT recommended)', async ({ page }) => {
    // Under-2 is default (lt2 radio checked)
    await expect(page.locator('#ageUnder2')).toBeChecked();

    // Check palpable skull fracture (Step 1 high-risk predictor)
    await page.locator('#lt2_skull_fx').check();

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Tier 1 decision
    await expect(page.locator('#resultsBody')).toContainText('Tier 1');
    // CT recommended banner
    await expect(page.locator('#riskBanner')).toContainText('CT RECOMMENDED');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('over-2 mode + attested all-absent → Tier 3 (no CT)', async ({ page }) => {
    // Switch to 2–18 y — radio is visually hidden, click its label span instead
    await page.locator('label.age-toggle-option').filter({ has: page.locator('#age2to18') }).click();
    await expect(page.locator('#formGte2')).toBeVisible();

    // No boxes checked → the Tier 3 result now needs an explicit attestation
    await page.locator('#allAbsent').check();
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    await expect(page.locator('#resultsBody')).toContainText('Tier 3');
    await expect(page.locator('#riskBanner')).toContainText('NO CT RECOMMENDED');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('empty submit without attestation shows an error and no result', async ({ page }) => {
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const err = page.locator('#formErrors');
    await expect(err).toBeVisible();
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText('No predictors are selected');
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('switching age stratum clears the outgoing stratum answers', async ({ page }) => {
    await page.locator('#lt2_gcs').check();
    await expect(page.locator('#lt2_gcs')).toBeChecked();

    await page.locator('label.age-toggle-option').filter({ has: page.locator('#age2to18') }).click();
    await page.locator('label.age-toggle-option').filter({ has: page.locator('#ageUnder2') }).click();

    await expect(page.locator('#lt2_gcs')).not.toBeChecked();
  });
});
