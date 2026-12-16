// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Asthma/Croup calculator (Westley + PRAM)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/asthma-croup/');
  });

  test('Westley: all severe values → score ≥ 12 → impending respiratory failure banner', async ({ page }) => {
    // Westley tab is active by default
    // Stridor at rest = 2
    await page.locator('input[name="westley-stridor"][value="2"]').check();
    // Retractions severe = 3
    await page.locator('input[name="westley-retractions"][value="3"]').check();
    // Air entry markedly decreased = 2
    await page.locator('input[name="westley-air-entry"][value="2"]').check();
    // Cyanosis at rest = 5
    await page.locator('input[name="westley-cyanosis"][value="5"]').check();
    // Level of consciousness disoriented = 5 → total = 17
    await page.locator('input[name="westley-loc"][value="5"]').check();

    await page.getByRole('button', { name: 'Calculate' }).first().click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // Impending respiratory failure banner (lowercase in JS output)
    await expect(page.locator('#riskBanner')).toContainText('Impending respiratory failure');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('PRAM: all severe values → score ≥ 8 → severe band', async ({ page }) => {
    // Switch to PRAM tab
    await page.locator('.tab-btn[data-mode="pram"]').click();
    await expect(page.locator('#mode-pram')).toBeVisible();

    // Suprasternal retractions present = 2
    await page.locator('input[name="pram-suprasternal"][value="2"]').check();
    // Scalene retractions present = 2
    await page.locator('input[name="pram-scalene"][value="2"]').check();
    // Air entry minimal/absent = 3
    await page.locator('input[name="pram-air-entry"][value="3"]').check();
    // Wheezing audible = 3
    await page.locator('input[name="pram-wheezing"][value="3"]').check();
    // O2 sat <92% = 2 → total = 12
    await page.locator('input[name="pram-o2sat"][value="2"]').check();

    await page.getByRole('button', { name: 'Calculate' }).last().click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    await expect(page.locator('#riskBanner.level-risk-high')).toBeVisible();

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('empty submit shows an inline error and no result card', async ({ page }) => {
    await page.getByRole('button', { name: 'Calculate', exact: true }).first().click();

    const err = page.locator('#formErrors');
    await expect(err).toBeVisible();
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText('Inspiratory stridor is required.');
    await expect(err).toContainText('Level of consciousness is required.');

    // No definitive clinical band for a form nobody filled in
    await expect(page.locator('#resultsCard')).toBeHidden();
    await expect(page.locator('#riskBanner')).not.toContainText('Mild croup');
  });

  test('partial fill still blocks: 4 of 5 Westley items unselected', async ({ page }) => {
    await page.locator('input[name="westley-stridor"][value="2"]').check();
    await page.getByRole('button', { name: 'Calculate', exact: true }).first().click();

    await expect(page.locator('#formErrors')).toBeVisible();
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('PRAM: empty submit blocks and the error clears on tab switch', async ({ page }) => {
    await page.locator('.tab-btn[data-mode="pram"]').click();
    await page.getByRole('button', { name: 'Calculate', exact: true }).last().click();
    await expect(page.locator('#formErrors')).toBeVisible();

    await page.locator('.tab-btn[data-mode="westley"]').click();
    await expect(page.locator('#formErrors')).toBeHidden();
  });

  test('on-page FAQ exists to back the FAQPage structured data', async ({ page }) => {
    await expect(page.locator('.faq-item')).toHaveCount(3);
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    const faq = ld.map((s) => JSON.parse(s)).find((o) => o['@type'] === 'FAQPage');
    expect(faq.mainEntity).toHaveLength(3);
    // Every JSON-LD question must be a question that is actually on the page
    const onPage = await page.locator('.faq-question').allInnerTexts();
    for (const q of faq.mainEntity) {
      expect(onPage.some((text) => text.trim().startsWith(q.name))).toBe(true);
    }
    // The old third entry asked about phototherapy (a jaundice therapy)
    expect(JSON.stringify(faq)).not.toContain('phototherapy');
  });
});
