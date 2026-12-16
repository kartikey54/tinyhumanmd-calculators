// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Coma Scales calculator (GCS + FOUR)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/coma/');
  });

  test('Pediatric GCS verbal mode: eye 4 + verbal 5 + motor 6 → 15, mild/ok', async ({ page }) => {
    // GCS mode is active by default, ≥2y verbal is active
    await page.locator('#gcsEye').selectOption('4');
    await page.locator('#gcsVerbalVerb').selectOption('5');
    await page.locator('#gcsMotor').selectOption('6');

    await page.getByRole('button', { name: 'Calculate GCS' }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Total = 15
    await expect(page.locator('#resultsGrid')).toContainText('15');
    // Mild / ok banner
    await expect(page.locator('#riskBanner')).toContainText('MILD');
    await expect(page.locator('#riskBanner.level-ok')).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('FOUR Score: all zeros → total 0, highly predictive of mortality', async ({ page }) => {
    // Switch to FOUR Score tab
    await page.getByRole('button', { name: 'FOUR Score (0–16)' }).click();
    await expect(page.locator('#fourMode')).toBeVisible();

    await page.locator('#fourEye').selectOption('0');
    await page.locator('#fourMotor').selectOption('0');
    await page.locator('#fourBrainstem').selectOption('0');
    await page.locator('#fourRespiration').selectOption('0');

    await page.getByRole('button', { name: 'Calculate FOUR' }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Total = 0
    await expect(page.locator('#resultsGrid')).toContainText('0');
    // Critical band
    await expect(page.locator('#riskBanner')).toContainText('HIGHLY PREDICTIVE OF MORTALITY');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('mode toggle round-trips: both tab buttons stay visible', async ({ page }) => {
    const gcsTab = page.getByRole('button', { name: 'Pediatric GCS (3–15)' });
    const fourTab = page.getByRole('button', { name: 'FOUR Score (0–16)' });

    await expect(gcsTab).toBeVisible();
    await expect(fourTab).toBeVisible();

    await fourTab.click();
    await expect(page.locator('#fourMode')).toBeVisible();
    await expect(page.locator('#gcsMode')).toBeHidden();
    // The GCS tab button itself must survive the switch (it used to be
    // hidden along with the panel, trapping the user in FOUR mode).
    await expect(gcsTab).toBeVisible();

    await gcsTab.click();
    await expect(page.locator('#gcsMode')).toBeVisible();
    await expect(page.locator('#fourMode')).toBeHidden();
    await expect(fourTab).toBeVisible();
  });

  test('a GCS validation error does not follow you into FOUR mode', async ({ page }) => {
    await page.getByRole('button', { name: 'Calculate GCS' }).click();
    await expect(page.locator('#gcsError')).toBeVisible();
    await expect(page.locator('#resultsCard')).toBeHidden();

    await page.getByRole('button', { name: 'FOUR Score (0–16)' }).click();
    await expect(page.locator('#gcsError')).toBeHidden();
  });
});
