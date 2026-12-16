// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Anaphylaxis / Epinephrine calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/anaphylaxis/');
  });

  test('epi mode: 20 kg → 0.20 mg, 0.20 ml, 0.15 mg auto-injector', async ({ page }) => {
    // Epinephrine tab is active by default
    await page.locator('#weight').fill('20');
    await page.getByRole('button', { name: 'Calculate Dose' }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // dose = 0.01 * 20 = 0.20 mg (result-value cell)
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '0.20 mg' })).toBeVisible();
    // volume = 0.20 ml
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '0.20 ml' })).toBeVisible();
    // auto-injector: 15–29 kg → 0.15 mg headline + product prose in the detail slot
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: /^0\.15 mg$/ })).toBeVisible();
    await expect(page.locator('#resultsGrid .result-detail')).toContainText('EpiPen Jr');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('Broselow mode: length 100 cm → weight + zone returned', async ({ page }) => {
    // Switch to Broselow tab
    await page.getByRole('button', { name: 'Broselow Length-to-Weight' }).click();
    await expect(page.locator('#mode-broselow')).toBeVisible();

    await page.locator('#length').fill('100');
    await page.getByRole('button', { name: 'Calculate Weight' }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // 100 cm → White zone, 13 kg
    await expect(page.locator('#resultsGrid .result-label').filter({ hasText: /White/ })).toBeVisible();
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '13.0 kg' })).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('Broselow: fractional lengths at band boundaries resolve to a zone', async ({ page }) => {
    await page.getByRole('button', { name: 'Broselow Length-to-Weight' }).click();

    // 58.5 / 66.5 / 107.5 cm used to dead-end on "Could not find zone".
    for (const [cm, zone] of [['58.5', 'Grey'], ['66.5', 'Pink'], ['107.5', 'White']]) {
      await page.locator('#length').fill(cm);
      await page.getByRole('button', { name: 'Calculate Weight' }).click();

      await expect(page.locator('#lengthError')).toHaveText('');
      await expect(page.locator('#resultsCard')).toBeVisible();
      await expect(page.locator('#resultsGrid .result-label').filter({ hasText: zone })).toBeVisible();
    }
  });

  test('a shown dose is marked stale as soon as the weight changes', async ({ page }) => {
    await page.locator('#weight').fill('25');
    await page.getByRole('button', { name: 'Calculate Dose' }).click();

    const card = page.locator('#resultsCard');
    await expect(card).toBeVisible();
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '0.25 mg' })).toBeVisible();
    await expect(page.locator('#staleNotice')).toBeHidden();
    await expect(card).not.toHaveClass(/is-stale/);

    // Change the weight without recalculating: 0.25 mg must not read as current
    await page.locator('#weight').fill('60');
    await expect(card).toHaveClass(/is-stale/);
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#staleNotice')).toContainText('Recalculate');

    // Recalculating clears the stale state and updates the dose
    await page.getByRole('button', { name: 'Calculate Dose' }).click();
    await expect(card).not.toHaveClass(/is-stale/);
    await expect(page.locator('#staleNotice')).toBeHidden();
    await expect(page.locator('#resultsGrid .result-value').filter({ hasText: '0.30 mg' })).toBeVisible();
  });

  test('an out-of-range weight clears the previous dose', async ({ page }) => {
    await page.locator('#weight').fill('25');
    await page.getByRole('button', { name: 'Calculate Dose' }).click();
    await expect(page.locator('#resultsCard')).toBeVisible();

    await page.locator('#weight').fill('900');
    await page.getByRole('button', { name: 'Calculate Dose' }).click();

    await expect(page.locator('#weightError')).toContainText('between 1 and 150 kg');
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('the result card announces itself and carries a risk banner', async ({ page }) => {
    await page.locator('#weight').fill('25');
    await page.getByRole('button', { name: 'Calculate Dose' }).click();

    await expect(page.locator('#resultsCard')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('#riskBanner.level-risk-high')).toBeVisible();
  });
});
