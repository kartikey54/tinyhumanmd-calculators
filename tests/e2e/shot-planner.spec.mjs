// @ts-check
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/* Clinic shot planner: /catch-up/ -> /catch-up/stock/ -> /catch-up/plan/.
   These pages must work fully on-device: no third-party requests, no
   requests at all while planning, stock saved locally, export/import as a
   file, and usable offline once the service worker has cached them. */

const CASE_KEY = 'thmd.shotPlanner.case.v1';
const STOCK_KEY = 'thmd.shotPlanner.stock.v1';
const SEVEN_MONTH = { dobISO: '2026-04-27', todayISO: '2026-11-27' };

async function seedCase(page, input = SEVEN_MONTH) {
  await page.goto('/catch-up/stock/');
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v),
    [CASE_KEY, JSON.stringify({ version: 1, input, comboDoses: [] })]);
}

/* Records every request; aborts anything that is not same-origin so a
   stray third-party call fails loudly instead of leaking. */
/* Open the stock page and wait until the product list is rendered and its
   handlers are wired (data-ready), not a fixed short timeout. */
async function gotoStock(page) {
  await page.goto('/catch-up/stock/');
  await expect(page.locator('#stockGroups[data-ready="true"]')).toBeAttached({ timeout: 20000 });
}

async function recordRequests(page) {
  const seen = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    seen.push({ url: req.url(), method: req.method() });
    const u = new URL(req.url());
    if (u.origin !== 'http://127.0.0.1:8788') return route.abort();
    return route.continue();
  });
  return seen;
}

test.describe('shot planner: click path from the catch-up page', () => {
  test('7-month-old: 2 shots with Vaxelis, 3 without', async ({ page }) => {
    await recordRequests(page);
    await page.goto('/catch-up/');
    await page.locator('#dob').fill(SEVEN_MONTH.dobISO);
    await page.locator('#todayDate').fill(SEVEN_MONTH.todayISO);
    await page.locator('#calcBtn').click();
    const cta = page.locator('#clinicPlanBtn');
    await expect(cta).toBeVisible();
    await expect(cta).toHaveText('Make a plan for my clinic');
    await cta.click();

    await expect(page).toHaveURL(/\/catch-up\/stock\/$/);
    await expect(page.locator('#stockGroups[data-ready="true"]')).toBeAttached({ timeout: 20000 });
    /* All ticked by default. */
    expect(await page.locator('#stockGroups [data-product]:not(:checked)').count()).toBe(0);
    await expect(page.locator('label[for="stk-0-4y-vaxelis"]')).toContainText('Vaxelis – DTaP + IPV + Hib + HepB');
    await expect(page.locator('label[for="stk-0-4y-prevnar-20"]')).toContainText('Prevnar 20 – PCV20');
    await expect(page.locator('label[for="stk-0-4y-pedvaxhib"]')).toContainText('PedvaxHIB – Hib');

    await page.locator('#continueBtn').click();
    await expect(page).toHaveURL(/\/catch-up\/plan\/$/);
    const firstShots = page.locator('[data-testid="shots-today"]').first();
    await expect(firstShots).toHaveText('2 shots');
    await expect(page.locator('#optlist-0')).toContainText('Vaxelis');
    await expect(page.locator('#optlist-0')).toContainText('Prevnar 20');
    await expect(page.locator('#todayOptions')).toContainText('vs. 5 separately');
    await expect(page.locator('.sp-option')).toHaveCount(3);
    await expect(page.locator('[data-testid="full-plan"] tbody tr').first()).toContainText('today');
    await expect(page.locator('[data-testid="compare"] tbody tr')).toHaveCount(3);
    await expect(page.locator('[data-testid="compare"] tbody tr').first()).toContainText('All due today (recommended)');
    await expect(page.locator('[data-testid="handout-summary"]')).toContainText(/^Today: 2 shots\. Next visit: on or after /);
    await expect(page.locator('#planFooter')).toHaveText('Proposed plan. Confirm with package insert, AAP/CDC guidance and state registry.');
    await expect(page.locator('.tool-footer .disclaimer')).toContainText('For clinical decision support only.');

    /* Untick Vaxelis on the stock page and come back. */
    await page.locator('a[href="/catch-up/stock/"]').first().click();
    await page.locator('#stk-0-4y-vaxelis').uncheck();
    await page.locator('#continueBtn').click();
    await expect(page.locator('[data-testid="shots-today"]').first()).toHaveText('3 shots');
    await expect(page.locator('#optlist-0')).not.toContainText('Vaxelis');
  });

  test('the button appears only after a plan is generated', async ({ page }) => {
    await recordRequests(page);
    await page.goto('/catch-up/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible();
    await expect(page.locator('#clinicPlanBtn')).toBeHidden();
  });
});

test.describe('shot planner: stock page', () => {
  test('a brand under two headings is one setting; Select all; saved locally', async ({ page }) => {
    await recordRequests(page);
    await gotoStock(page);
    await page.evaluate((k) => localStorage.removeItem(k), STOCK_KEY);
    await page.reload();
    await expect(page.locator('#stk-0-4y-mmr-ii')).toBeChecked();

    await page.locator('#stk-0-4y-mmr-ii').uncheck();
    await expect(page.locator('#stk-4-6y-mmr-ii')).not.toBeChecked();
    await expect(page.locator('#stk-7-18y-mmr-ii')).not.toBeChecked();
    expect(await page.locator('[data-selall="0-4y"]').evaluate((el) => /** @type {HTMLInputElement} */ (el).indeterminate)).toBe(true);

    /* Mixed group: Select all first ticks everything, then unticks. */
    await page.locator('[data-selall="7-18y"]').check();
    await expect(page.locator('#stk-7-18y-mmr-ii')).toBeChecked();
    await page.locator('[data-selall="7-18y"]').uncheck();
    await expect(page.locator('#stk-7-18y-adacel')).not.toBeChecked();
    await expect(page.locator('#stk-0-4y-mmr-ii')).not.toBeChecked();
    await expect(page.locator('#stk-0-4y-engerix-b')).not.toBeChecked(); /* also in 7-18 */

    await page.locator('#clinicName').fill('Riverside Pediatrics');
    await page.locator('#clinicName').blur();
    await page.reload();
    await expect(page.locator('#clinicName')).toHaveValue('Riverside Pediatrics');
    await expect(page.locator('#stk-4-6y-mmr-ii')).not.toBeChecked();
    await expect(page.locator('#stk-7-18y-adacel')).not.toBeChecked();
    await expect(page.locator('#stk-0-4y-vaxelis')).toBeChecked();

    await page.locator('[data-selall="0-4y"]').check();
    await expect(page.locator('#stk-7-18y-mmr-ii')).toBeChecked();
  });

  test('exported setup imports in another browser', async ({ page, browser }) => {
    await recordRequests(page);
    await gotoStock(page);
    await page.evaluate((k) => localStorage.removeItem(k), STOCK_KEY);
    await page.reload();
    await page.locator('#clinicName').fill('Lakeside Clinic');
    await page.locator('#stk-0-4y-vaxelis').uncheck();
    await page.locator('#stk-7-18y-penbraya').uncheck();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#exportBtn').click(),
    ]);
    expect(download.suggestedFilename()).toBe('tinyhumanmd-clinic-stock.json');
    const file = await download.path();
    const json = JSON.parse(readFileSync(/** @type {string} */ (file), 'utf8'));
    expect(json.format).toBe('tinyhumanmd-clinic-stock');
    expect(json.clinicName).toBe('Lakeside Clinic');
    expect(json.notInStock.sort()).toEqual(['penbraya', 'vaxelis']);

    /* A separate browser context has its own empty storage: a different browser. */
    const other = await browser.newContext();
    const page2 = await other.newPage();
    await recordRequests(page2);
    await gotoStock(page2);
    await expect(page2.locator('#stk-0-4y-vaxelis')).toBeChecked();
    await expect(page2.locator('#clinicName')).toHaveValue('');
    await page2.locator('#importFile').setInputFiles(/** @type {string} */ (file));
    await expect(page2.locator('#stockStatus')).toContainText('Imported');
    await expect(page2.locator('#stk-0-4y-vaxelis')).not.toBeChecked();
    await expect(page2.locator('#stk-7-18y-penbraya')).not.toBeChecked();
    await expect(page2.locator('#stk-0-4y-pentacel')).toBeChecked();
    await expect(page2.locator('#clinicName')).toHaveValue('Lakeside Clinic');
    await page2.reload();
    await expect(page2.locator('#stk-0-4y-vaxelis')).not.toBeChecked();
    await other.close();
  });

  test('a bad import file shows an inline alert, not a dialog', async ({ page }) => {
    await recordRequests(page);
    let dialog = false;
    page.on('dialog', (d) => { dialog = true; d.dismiss(); });
    await gotoStock(page);
    await page.locator('#importFile').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
    const err = page.locator('#stockError');
    await expect(err).toBeVisible();
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText('not a TinyHumanMD clinic setup file');
    await page.locator('#importFile').setInputFiles({ name: 'y.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
    await expect(err).toContainText('not valid JSON');
    expect(dialog).toBe(false);
  });

  test('an import file without notInStock ticks only its inStock brands', async ({ page }) => {
    await recordRequests(page);
    await gotoStock(page);
    const file = JSON.stringify({ format: 'tinyhumanmd-clinic-stock', version: 1, inStock: ['vaxelis', 'prevnar-20'] });
    await page.locator('#importFile').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    await expect(page.locator('#stk-0-4y-pentacel')).not.toBeChecked();
    await expect(page.locator('#stk-0-4y-vaxelis')).toBeChecked();
    await expect(page.locator('#stk-0-4y-prevnar-20')).toBeChecked();
    const ticked = await page.locator('#stockGroups input[data-product]:checked').evaluateAll(
      (els) => [...new Set(els.map((e) => e.getAttribute('data-product')))].sort());
    expect(ticked).toEqual(['prevnar-20', 'vaxelis']);
  });
});

test.describe('shot planner: plan page', () => {
  test('shows a message when no child was handed over', async ({ page }) => {
    await recordRequests(page);
    await page.goto('/catch-up/plan/');
    await expect(page.locator('#noCase')).toBeVisible();
    await expect(page.locator('#planApp')).toBeHidden();
    await expect(page.locator('#planFooter')).toHaveText('Proposed plan. Confirm with package insert, AAP/CDC guidance and state registry.');
  });

  test('brand not ticked: antigen still listed with no brand', async ({ page }) => {
    await recordRequests(page);
    await seedCase(page);
    await page.locator('#stk-0-4y-prevnar-20').uncheck();
    await page.locator('#stk-0-4y-vaxneuvance').uncheck();
    await page.goto('/catch-up/plan/');
    await expect(page.locator('#optlist-0')).toContainText('No brand in stock');
    await expect(page.locator('#optlist-0')).toContainText('PCV dose 1');
    await expect(page.locator('#plannerNotes')).toContainText('No brand in stock for PCV');
  });

  test('choosing another option updates the full plan and handout', async ({ page }) => {
    await recordRequests(page);
    await seedCase(page);
    await page.goto('/catch-up/plan/');
    await expect(page.locator('[data-testid="shots-today"]').first()).toHaveText('2 shots');
    await page.locator('label[for="opt-1"]').click();
    await expect(page.locator('#fullPlanFor')).toContainText('option 2');
    await expect(page.locator('[data-testid="handout-summary"]')).toContainText('Today: 3 shots.');
  });

  test('MMRV only when the parent prefers it (15-month-old)', async ({ page }) => {
    await recordRequests(page);
    await seedCase(page, { dobISO: '2025-08-20', todayISO: '2026-11-27' });
    await page.goto('/catch-up/plan/');
    await expect(page.locator('#optlist-0')).not.toContainText('ProQuad');
    await page.locator('#optMmrv').check();
    await expect(page.locator('#optlist-0')).toContainText('ProQuad');
  });
});

test.describe('shot planner: privacy', () => {
  /* Block the service worker so every request reaches page.route and is
     recorded; a SW-served response would otherwise be invisible here. */
  test.use({ serviceWorkers: 'block' });
  test('stock and plan pages make no third-party requests and none while planning', async ({ page }) => {
    const seen = await recordRequests(page);
    await seedCase(page);
    await page.waitForLoadState('networkidle');
    await page.goto('/catch-up/plan/');
    await expect(page.locator('[data-testid="shots-today"]').first()).toHaveText('2 shots');
    await page.waitForLoadState('networkidle');

    const external = seen.filter((r) => new URL(r.url).origin !== 'http://127.0.0.1:8788');
    expect(external, JSON.stringify(external)).toEqual([]);
    expect(seen.filter((r) => r.method !== 'GET')).toEqual([]);

    /* Interacting with the planner sends nothing at all. */
    const before = seen.length;
    await page.locator('#optExtra').check();
    await page.locator('label[for="opt-1"]').click();
    await page.locator('#optExtra').uncheck();
    await page.goto('/catch-up/stock/');
    await page.waitForLoadState('networkidle');
    const navBaseline = seen.length;
    await page.locator('#stk-0-4y-vaxelis').uncheck();
    await page.locator('#clinicName').fill('Private Clinic Name');
    await page.locator('#stk-0-4y-vaxelis').check();
    await page.waitForTimeout(300);
    expect(seen.slice(navBaseline)).toEqual([]);
    expect(seen.slice(before).every((r) => new URL(r.url).origin === 'http://127.0.0.1:8788')).toBe(true);
    expect(seen.some((r) => r.url.includes('Private') || r.url.includes('2026-04-27'))).toBe(false);
  });

});

test.describe('shot planner: offline', () => {
  // Open-source build: the site's service worker is not part of this repository.
  test.skip('stock and plan pages work offline after the first visit', async ({ context, page }) => {
    await recordRequests(page);
    await seedCase(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    try {
      await page.goto('/catch-up/plan/');
      await expect(page.locator('[data-testid="shots-today"]').first()).toHaveText('2 shots', { timeout: 8000 });
      await page.goto('/catch-up/stock/');
      await expect(page.locator('#stk-0-4y-vaxelis')).toBeChecked({ timeout: 8000 });
    } finally {
      await context.setOffline(false);
    }
  });
});
