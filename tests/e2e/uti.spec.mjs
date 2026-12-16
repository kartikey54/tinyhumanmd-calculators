// @ts-check
import { test, expect } from '@playwright/test';

test.describe('UTI Risk calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/uti/');
  });

  test('max-risk inputs → score ≥ 6 → risk-high band', async ({ page }) => {
    // Female (+2)
    await page.locator('input[name="sex"][value="female"]').check();
    // Non-Black (+1)
    await page.locator('input[name="race"][value="nonblack"]').check();
    // Age 6 mo (<12 mo → +1)
    await page.locator('#ageMonths').fill('6');
    // Tmax 39.5°C (≥39°C → +1)
    await page.locator('#tmax').fill('39.5');
    // Fever ≥48h (+1)
    await page.locator('input[name="duration"][value="long"]').check();
    // No other source (+1) → total = 2+1+1+1+1+1 = 7
    await page.locator('input[name="otherSource"][value="no"]').check();

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Risk-high band
    await expect(page.locator('#preTestBanner.level-risk-high')).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('score is labelled 0–7 and the recommendation tile is a real label', async ({ page }) => {
    await page.locator('input[name="sex"][value="female"]').check();
    await page.locator('input[name="race"][value="nonblack"]').check();
    await page.locator('#ageMonths').fill('6');
    await page.locator('#tmax').fill('39.5');
    await page.locator('input[name="duration"][value="long"]').check();
    await page.locator('input[name="otherSource"][value="no"]').check();
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#resultsGrid')).toContainText('Pre-Test Score (0–7)');
    // Used to print the first word of the sentence: "Strong"
    const recTile = page.locator('#resultsGrid .result-item').filter({ hasText: 'Recommendation' });
    await expect(recTile.locator('.result-value')).toHaveText('Urinalysis (strong)');
  });

  test('urinalysis input below a pre-test score of 2 is explained, not dropped', async ({ page }) => {
    // Circumcised male (0) + Black (0) + 18 mo (0) + 38 °C (0) + short fever (0)
    // + other source present (0) → pre-test score 0
    await page.locator('input[name="sex"][value="circumcised"]').check();
    await page.locator('input[name="race"][value="black"]').check();
    await page.locator('#ageMonths').fill('18');
    await page.locator('#tmax').fill('38');
    await page.locator('input[name="duration"][value="short"]').check();
    await page.locator('input[name="otherSource"][value="yes"]').check();

    await page.locator('#togglePostTest').click();
    await page.locator('#le').selectOption('plusplusplus');
    await page.locator('#nitrite').selectOption('positive');
    await page.locator('#wbc').fill('50');
    await page.locator('#bacteria').selectOption('many');

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#resultsCard')).toBeVisible();
    await expect(page.locator('#postTestBanner')).toBeVisible();
    await expect(page.locator('#postTestMsg')).toContainText('not interpreted below a pre-test score of 2');
  });

  test('the °F toggle moves the min/max bounds with the value', async ({ page }) => {
    const tmax = page.locator('#tmax');
    await tmax.fill('39');
    await page.locator('.unit-btn[data-unit="f"]').click();

    await expect(tmax).toHaveValue('102.2');
    await expect(tmax).toHaveAttribute('min', '95');
    await expect(tmax).toHaveAttribute('max', '108');
    expect(await tmax.evaluate((el) => el.checkValidity())).toBe(true);
  });

  test('footer carries both the AGENTS.md literal and the not-medical-advice line', async ({ page }) => {
    await expect(page.locator('p.disclaimer')).toContainText(
      'For clinical decision support only. Not a substitute for clinical judgment.'
    );
    await expect(page.locator('p.footer-disclaimer-short')).toHaveText(
      'Not medical advice. Always consult a qualified healthcare provider.'
    );
  });

  test('uticalc.pitt.edu canonical callout is present on page', async ({ page }) => {
    // The callout should be visible before any calculation
    await expect(page.getByRole('link', { name: 'uticalc.pitt.edu' }).first()).toBeVisible();
  });
});
