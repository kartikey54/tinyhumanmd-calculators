// @ts-check
import { test, expect } from '@playwright/test';

/* Expected row count is derived from the manifest at runtime
   (window.TINYHUMAN_CALCULATORS, set by calculators/calculators-manifest.js)
   so that adding a calculator does not require editing this spec. */
async function manifestCount(page) {
  const n = await page.evaluate(() => (window.TINYHUMAN_CALCULATORS || []).length);
  expect(n).toBeGreaterThan(0); // guard: never let a missing manifest make these assertions vacuous
  return n;
}

test.describe('/calculators/ — table view + toggle + search/sort/filter', () => {
  test('default view is table and shows all calculators', async ({ page }) => {
    await page.goto('/calculators/');
    await expect(page.locator('.calc-table')).toBeVisible();
    await expect(page.locator('.calc-grid')).toBeHidden();
    const rows = page.locator('#calcTableBody tr');
    await expect(rows).toHaveCount(await manifestCount(page));
  });

  test('view toggle persists across reload', async ({ page }) => {
    await page.goto('/calculators/');
    await page.locator('#calcViewGrid').click();
    await expect(page.locator('.calc-grid')).toBeVisible();
    await expect(page.locator('.calc-table-wrap')).toBeHidden();

    await page.reload();
    await expect(page.locator('.calc-grid')).toBeVisible();
    await expect(page.locator('.calc-table-wrap')).toBeHidden();
    await expect(page.locator('#calcViewGrid')).toHaveAttribute('aria-selected', 'true');

    // restore default for next test
    await page.locator('#calcViewTable').click();
  });

  test('search filters rows', async ({ page }) => {
    await page.goto('/calculators/');
    const search = page.locator('#calcSearch');
    await search.fill('pecarn');
    // Debounce is 150ms — wait a beat
    await page.waitForTimeout(250);
    const rows = page.locator('#calcTableBody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('.calc-name-link')).toContainText('PECARN');

    // Clear via clear-button
    await page.locator('#calcSearchClear').click();
    await expect(rows).toHaveCount(await manifestCount(page));
  });

  test('clicking a tag chip filters and adds to active filters', async ({ page }) => {
    await page.goto('/calculators/');
    // First Trauma tag chip in the table
    const traumaChip = page.locator('.calc-table .tag-chip:has-text("Trauma")').first();
    await traumaChip.click();
    await expect(page.locator('#calcActiveFilters')).toBeVisible();
    await expect(page.locator('.calc-active-chip')).toContainText('Trauma');
    // Only PECARN has Trauma in this manifest
    const rows = page.locator('#calcTableBody tr');
    await expect(rows.first().locator('.calc-name-link')).toContainText('PECARN');

    // Clear filters via the button
    await page.locator('#calcClearAll').click();
    await expect(page.locator('#calcActiveFilters')).toBeHidden();
    await expect(rows).toHaveCount(await manifestCount(page));
  });

  test('source link opens externally', async ({ page }) => {
    await page.goto('/calculators/');
    const firstSource = page.locator('.calc-source-link').first();
    await expect(firstSource).toHaveAttribute('target', '_blank');
    await expect(firstSource).toHaveAttribute('rel', /noopener/);
  });

  test('mobile (375x667): no horizontal scroll, rows render as cards', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/calculators/');
    // Ensure table view is on
    if (await page.locator('#calcViewGrid').getAttribute('aria-selected') === 'true') {
      await page.locator('#calcViewTable').click();
    }
    // No horizontal scroll on body
    const hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(hasHScroll).toBe(false);
    // Rows are still rendered (as stacked cards via CSS)
    await expect(page.locator('#calcTableBody tr')).toHaveCount(await manifestCount(page));
  });

  test('iPhone SE 1 (320x568): everything still fits', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/calculators/');
    const hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(hasHScroll).toBe(false);
    await expect(page.locator('#calcSearch')).toBeVisible();
    await expect(page.locator('.calc-view-toggle')).toBeVisible();
  });

  test('empty state shows on no-match query', async ({ page }) => {
    await page.goto('/calculators/');
    await page.locator('#calcSearch').fill('zzzzzzzzz-no-match');
    await page.waitForTimeout(250);
    await expect(page.locator('#calcEmpty')).toBeVisible();
    await expect(page.locator('#calcTableBody tr')).toHaveCount(0);
    await page.locator('#calcEmptyClear').click();
    await expect(page.locator('#calcEmpty')).toBeHidden();
    await expect(page.locator('#calcTableBody tr')).toHaveCount(await manifestCount(page));
  });
});
