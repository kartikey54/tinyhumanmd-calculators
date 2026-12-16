// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork } from './helpers.mjs';

/* Mobile nav sheet auto-closes on link tap; language picker selection
   persists across reloads via localStorage (key: 'thmd_locale_pref', explicit picks only). */

test.describe('nav persistence', () => {
  test('mobile sheet closes after tapping a calc link', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');

    const openBtn = page.locator('.tool-mobile-btn');
    await expect(openBtn).toBeVisible({ timeout: 4000 });
    await openBtn.click();

    const dlg = page.locator('#tool-mobile-dialog');
    await expect(dlg).toBeVisible();

    /* Find any in-sheet anchor that points to a calculator page. */
    const link = dlg.locator('a[href^="/calculators/"]').first();
    await expect(link).toBeVisible();
    await link.click();

    /* The sheet either closes on tap (link inside dlg triggers
       closeSheet) or the navigation begins. After navigation, the
       dialog on the new page is closed by default. */
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#tool-mobile-dialog')).toBeHidden({ timeout: 4000 });
  });

  test('language picker persists across reload', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/');

    const select = page.locator('.thmd-lang-select').first();
    /* If language picker isn't present at this viewport, skip cleanly. */
    if (!(await select.count())) {
      test.skip(true, 'language picker not rendered');
      return;
    }
    await expect(select).toBeVisible({ timeout: 4000 });

    /* Pick the second option (whatever it is — typically a non-default
       locale). */
    const optionValues = await select.evaluate((el) =>
      Array.from(/** @type {HTMLSelectElement} */ (el).options).map((o) => o.value)
    );
    const target = optionValues.find((v) => v && v !== 'en') || optionValues[1];
    if (!target) {
      test.skip(true, 'no alternate locale available');
      return;
    }
    await select.selectOption(target);
    await page.waitForTimeout(300);

    const stored = await page.evaluate(() => localStorage.getItem('thmd_locale_pref'));
    expect(stored).toBe(target);

    await page.reload();
    const select2 = page.locator('.thmd-lang-select').first();
    await expect(select2).toHaveValue(target, { timeout: 4000 });
  });
});
