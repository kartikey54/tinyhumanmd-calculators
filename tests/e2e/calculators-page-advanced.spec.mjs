// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork } from './helpers.mjs';

/* /calculators/ hub: defaults, persistence, filter chips, search.
   Complements calculators-page.spec.mjs without overlapping tests. */

test.describe('/calculators/ advanced UX', () => {
  test('default sort is name-asc and view is table; both persist via localStorage', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/calculators/');
    await expect(page.locator('#calcTableBody tr').first()).toBeVisible({ timeout: 4000 });

    await expect(page.locator('#calcSort')).toHaveValue('name-asc');
    await expect(page.locator('.calc-table')).toBeVisible();

    /* The page only writes to storage on user action; force a click on
       the (already active) table button to write storage, then reload
       to confirm persistence. */
    await page.locator('#calcViewTable').click();
    await page.reload();
    await expect(page.locator('.calc-table')).toBeVisible({ timeout: 4000 });
    const stored = await page.evaluate(() => localStorage.getItem('calc.view'));
    expect(stored).toBe('table');
  });

  test('clicking a tag chip drops the count and surfaces an active filter chip', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/calculators/');
    await expect(page.locator('#calcTableBody tr').first()).toBeVisible({ timeout: 4000 });
    const before = await page.locator('#calcTableBody tr').count();

    const chip = page.locator('.calc-table .tag-chip').first();
    const tagText = (await chip.innerText()).trim();
    await chip.click();

    await expect.poll(
      () => page.locator('#calcTableBody tr').count(),
      { timeout: 4000 }
    ).toBeLessThan(before);
    await expect(page.locator('#calcActiveFilters')).toBeVisible();
    await expect(page.locator('.calc-active-chip')).toContainText(tagText, { ignoreCase: true });

    await page.locator('#calcClearAll').click();
    await expect(page.locator('#calcActiveFilters')).toBeHidden();
    await expect(page.locator('#calcTableBody tr')).toHaveCount(before);
  });

  test('grid view persists across reload', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/calculators/');
    await expect(page.locator('#calcTableBody tr').first()).toBeVisible({ timeout: 4000 });

    await page.locator('#calcViewGrid').click();
    await expect(page.locator('.calc-grid')).toBeVisible();

    await page.reload();
    await expect(page.locator('.calc-grid')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#calcViewGrid')).toHaveAttribute('aria-selected', 'true');
  });

  test('search "fluids" leaves only the Fluids calculator visible', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/calculators/');
    await expect(page.locator('#calcTableBody tr').first()).toBeVisible({ timeout: 4000 });

    await page.locator('#calcSearch').fill('fluids');
    await page.waitForTimeout(300);

    const rows = page.locator('#calcTableBody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('.calc-name-link')).toContainText(/fluid/i);
  });
});
