// @ts-check
//
// E2E for /calculators/mid-parental-height/.
// Expected numbers are the worked examples in data/mid-parental-height.json
// (Tanner 1970: target = (father + mother ± 13)/2, range ± 8.5 cm; the
// percentile is the CDC 2000 stature-for-age LMS at 240 months).
// The Calculate button is matched with exact: true because one FAQ
// question ('How is mid-parental target height calculated?') otherwise
// matches the same accessible-name substring and trips strict mode.
import { test, expect } from '@playwright/test';

test.describe('Mid-parental height calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/calculators/mid-parental-height/');
  });

  test('boy, mother 165 / father 178 cm → target 178 cm, range 169.5–186.5, 77.47th percentile', async ({ page }) => {
    await page.locator('#childSex').selectOption('male');
    await page.locator('#motherHeight').fill('165');
    await page.locator('#fatherHeight').fill('178');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    const resultsCard = page.locator('#resultsCard');
    await expect(resultsCard).toBeVisible();

    // (178 + 165 + 13) / 2 = 178.0 cm = 5 ft 10.1 in
    await expect(page.locator('#targetBanner')).toContainText('Target adult height 178 cm');
    await expect(page.locator('#targetBanner')).toContainText('5 ft 10.1 in');

    // target ± 8.5 cm
    await expect(page.locator('#targetBanner')).toContainText('Expected range 169.5–186.5 cm');
    await expect(page.locator('#resultsGrid')).toContainText('169.5–186.5');

    // CDC stature-for-age at 240 mo, male: L=1, M=172.76, S=0.0402 → z 0.75, 77.47th
    await expect(page.locator('#resultsGrid')).toContainText('77.47');

    // Other published range widths belong in the footnote, not the headline.
    await expect(page.locator('#rangeFootnote')).toContainText('±8 cm');
    await expect(page.locator('#targetBanner')).not.toContainText('±8 cm');

    await expect(page.locator('#downloadPdfBtn')).toBeVisible();
  });

  test('girl, mother 178 / father 190 cm → target 177.5 cm, 98.89th percentile', async ({ page }) => {
    await page.locator('#childSex').selectOption('female');
    await page.locator('#motherHeight').fill('178');
    await page.locator('#fatherHeight').fill('190');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    // (190 + 178 - 13) / 2 = 177.5 cm, range 169.0-186.0
    await expect(page.locator('#targetBanner')).toContainText('Target adult height 177.5 cm');
    await expect(page.locator('#targetBanner')).toContainText('Expected range 169–186 cm');
    await expect(page.locator('#resultsGrid')).toContainText('98.89');
  });

  test('inch toggle converts the entered value and the min/max', async ({ page }) => {
    await page.locator('#motherHeight').fill('165');
    await page.locator('#heightUnit').selectOption('in');

    // 165 / 2.54 = 64.96 → 65 in, and the bounds flip to the inch window.
    await expect(page.locator('#motherHeight')).toHaveValue('65');
    await expect(page.locator('#motherHeight')).toHaveAttribute('min', '47.2');
    await expect(page.locator('#motherHeight')).toHaveAttribute('max', '86.6');
    await expect(page.locator('#motherHeightLabel')).toContainText('(in)');

    // Boy from 70 in / 64 in → 176.68 cm (JSON example boy-from-inches).
    await page.locator('#childSex').selectOption('male');
    await page.locator('#motherHeight').fill('64');
    await page.locator('#fatherHeight').fill('70');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(page.locator('#targetBanner')).toContainText('Target adult height 176.68 cm');
  });

  test('implausible parental height shows the inline error, not an alert', async ({ page }) => {
    // 70 is inches typed into the cm field — outside the 120–220 cm gate.
    await page.locator('#childSex').selectOption('male');
    await page.locator('#motherHeight').fill('70');
    await page.locator('#fatherHeight').fill('178');

    let alertFired = false;
    page.on('dialog', () => { alertFired = true; });

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#resultsCard')).toBeHidden();
    await expect(page.locator('#calcError')).toBeVisible();
    await expect(page.locator('#calcError')).toContainText('between 120 and 220 cm');
    expect(alertFired).toBe(false);
  });

  test('missing sex shows the inline error, not an alert', async ({ page }) => {
    await page.locator('#motherHeight').fill('165');
    await page.locator('#fatherHeight').fill('178');

    let alertFired = false;
    page.on('dialog', () => { alertFired = true; });

    await page.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(page.locator('#resultsCard')).toBeHidden();
    await expect(page.locator('#calcError')).toBeVisible();
    await expect(page.locator('#calcError')).toContainText("Select the child's sex");
    expect(alertFired).toBe(false);
  });

  test('editing an input after a result marks it stale', async ({ page }) => {
    await page.locator('#childSex').selectOption('male');
    await page.locator('#motherHeight').fill('165');
    await page.locator('#fatherHeight').fill('178');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(page.locator('#resultsCard')).toBeVisible();
    await expect(page.locator('#staleNotice')).toBeHidden();

    await page.locator('#motherHeight').fill('170');
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);
  });
});
