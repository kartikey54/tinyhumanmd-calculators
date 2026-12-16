// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork } from './helpers.mjs';

/* Regression cover for the 2026-09 legacy-calculator fix batch:
   - /ga-calc/ recomputes derived dates instead of reusing a stale EDD, and
     writes the same EDD it displays in a UTC+ timezone
   - /growth/ refuses to score an unborn infant on the preterm path
   - /bili/ marks a rendered assessment stale when an input changes, and never
     prints a negative "Below Photo Threshold"
   - every legacy calculator validates inline instead of with alert()
   Tests are independent: each navigates fresh and touches no shared state. */

/* ── /ga-calc/ ─────────────────────────────────────────────── */

test.describe('/ga-calc/ derived dates', () => {
  test('changing the LMP recomputes the EDD instead of reusing the first one', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/ga-calc/');

    const lmp = page.locator('#lmp');
    const edd = page.locator('#edd');

    await lmp.fill('2026-01-01');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });
    await expect(edd).toHaveValue('2026-10-08');

    /* Second pass: the field the tool filled in must not pin the answer. */
    await lmp.fill('2026-06-01');
    await page.locator('#calcBtn').click();
    await expect(edd).toHaveValue('2027-03-08');
    await expect(page.locator('#extraInfo')).toContainText('Mar 8, 2027');
    await expect(page.locator('#extraInfo')).not.toContainText('Oct 8, 2026');
  });

  test('the EDD written into the field matches the EDD displayed (UTC+ timezone)', async ({ browser }) => {
    /* toISOString() rolled the derived date back a day for any positive UTC
       offset, so the input said Oct 7 while the result card said Oct 8. */
    const ctx = await browser.newContext({ timezoneId: 'Asia/Kolkata' });
    const page = await ctx.newPage();
    await stubExternalNetwork(page);
    await page.goto('/ga-calc/');

    await page.locator('#lmp').fill('2026-01-01');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });

    await expect(page.locator('#edd')).toHaveValue('2026-10-08');
    await expect(page.locator('#extraInfo')).toContainText('Oct 8, 2026');
    await ctx.close();
  });

  test('an out-of-range GA at birth is rejected inline, not with alert()', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/ga-calc/');

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#birthDate').fill('2026-01-01');
    await page.locator('#gaWeeks').fill('99');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 4000 });
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText(/between 22 and 42 weeks/i);
    await expect(page.locator('#resultsCard')).toBeHidden();
    expect(alerted).toBe(false);
  });

  test('editing an input after a result marks the result stale', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/ga-calc/');

    await page.locator('#lmp').fill('2026-01-01');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#staleNotice')).toBeHidden();

    await page.locator('#lmp').fill('2026-02-01');
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);

    await page.locator('#calcBtn').click();
    await expect(page.locator('#staleNotice')).toBeHidden();
  });
});

/* ── /growth/ ──────────────────────────────────────────────── */

test.describe('/growth/ guards', () => {
  test('preterm + a measurement date before birth is refused, not scored at 100%', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2026-06-01');
    await page.locator('#measureDate').fill('2026-01-01');
    await page.locator('#weight').fill('5');
    await page.locator('#isPreterm').check();
    await page.locator('#gaWeeks').fill('32');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 4000 });
    await expect(err).toContainText(/on or after the date of birth/i);
    await expect(page.locator('#resultsCard')).toBeHidden();
    expect(alerted).toBe(false);
  });

  test('sex is a required explicit choice', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await expect(page.locator('#sex')).toHaveValue('');

    await page.locator('#dob').fill('2025-01-15');
    await page.locator('#measureDate').fill('2026-01-15');
    await page.locator('#weight').fill('9.5');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#calcError')).toContainText(/sex/i, { timeout: 4000 });
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('preterm without a valid gestational age is refused', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill('2026-01-01');
    await page.locator('#measureDate').fill('2026-06-01');
    await page.locator('#weight').fill('6');
    await page.locator('#isPreterm').check();
    await page.locator('#calcBtn').click();

    await expect(page.locator('#calcError')).toContainText(/gestational age at birth/i, { timeout: 4000 });
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('an off-chart weight reads "<0.1%" rather than an impossible 0%', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2025-01-15');
    await page.locator('#measureDate').fill('2026-01-15');
    await page.locator('#weight').fill('2');
    await page.locator('#calcBtn').click();

    const grid = page.locator('#resultsGrid');
    await expect(grid).toBeVisible({ timeout: 6000 });
    await expect(grid).toContainText('<0.1%');
  });

  test('no correction suffix is claimed when the age was not corrected', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('female');
    await page.locator('#dob').fill('2026-01-01');
    await page.locator('#measureDate').fill('2026-06-01');
    await page.locator('#weight').fill('6');
    await page.locator('#isPreterm').check();
    await page.locator('#gaWeeks').fill('40'); /* 40 wk => no correction applied */
    await page.locator('#calcBtn').click();

    const label = page.locator('#chartStandard');
    await expect(label).toBeVisible({ timeout: 6000 });
    await expect(label).not.toContainText('corrected from');
  });

  test('head circumference above 24 months explains the missing reference table', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/growth/');

    await page.locator('#sex').selectOption('male');
    await page.locator('#dob').fill('2020-01-15');
    await page.locator('#measureDate').fill('2026-01-15');
    await page.locator('#headCirc').fill('52');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 6000 });
    await expect(err).toContainText(/only available up to 24 months/i);
    await expect(err).not.toContainText(/at least one measurement/i);
  });
});

/* ── /bili/ ────────────────────────────────────────────────── */

test.describe('/bili/ assessment integrity', () => {
  test('changing the TSB after an assessment marks it stale', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    await page.locator('#ga').selectOption('38');
    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('12');
    await page.locator('#calcBtn').click();

    const banner = page.locator('#riskBanner');
    await expect(banner).toContainText(/Continue routine monitoring/i, { timeout: 6000 });
    await expect(page.locator('#staleNotice')).toBeHidden();

    /* The reported P0: banner kept advising routine monitoring at TSB 25. */
    await page.locator('#tsbLevel').fill('25');
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);

    await page.locator('#calcBtn').click();
    await expect(page.locator('#staleNotice')).toBeHidden();
    await expect(banner).toContainText(/EXCHANGE TRANSFUSION THRESHOLD/i);
  });

  test('ticking a risk factor marks the assessment stale', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('12');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 6000 });

    await page.locator('#riskChecklist input').first().check();
    await expect(page.locator('#staleNotice')).toBeVisible();
  });

  test('a TSB above the phototherapy threshold flips the tile label, never a negative number', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('22');
    await page.locator('#calcBtn').click();

    const grid = page.locator('#resultsGrid');
    await expect(grid).toBeVisible({ timeout: 6000 });
    await expect(grid).toContainText('Above Photo Threshold');
    await expect(grid).not.toContainText('-6.6');
    /* No result tile may show a negative value. */
    const values = await grid.locator('.result-value').allInnerTexts();
    for (const v of values) expect(v.trim().startsWith('-')).toBe(false);
  });

  test('a postnatal age past the nomogram domain is refused inline', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#postnatalAge').fill('120');
    await page.locator('#tsbLevel').fill('15');
    await page.locator('#calcBtn').click();

    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 4000 });
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toContainText(/96 hours/);
    await expect(page.locator('#resultsCard')).toBeHidden();
    expect(alerted).toBe(false);
  });

  test('an out-of-range TSB is refused inline', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    await page.locator('#postnatalAge').fill('48');
    await page.locator('#tsbLevel').fill('500');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#calcError')).toContainText(/between 0.1 and 40 mg\/dL/i, { timeout: 4000 });
    await expect(page.locator('#resultsCard')).toBeHidden();
  });

  test('an empty form validates inline instead of with alert()', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/bili/');

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toBeVisible({ timeout: 4000 });
    expect(alerted).toBe(false);
  });
});

/* ── /dosing/ ──────────────────────────────────────────────── */

test.describe('/dosing/ weight handling', () => {
  test('switching kg to lb converts the entered weight and re-runs', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/dosing/');

    await page.locator('#weight').fill('14');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#weightDisplay')).toContainText('14.00 kg', { timeout: 6000 });

    await page.locator('#weightUnit').selectOption('lb');
    /* 14 kg -> 30.86 lb, so the kg answer must not change. */
    await expect(page.locator('#weight')).toHaveValue(/^30\.8/);
    await expect(page.locator('#weightDisplay')).toContainText('14.00 kg');
    await expect(page.locator('#staleNotice')).toBeHidden();
  });

  test('changing the weight marks the doses stale', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/dosing/');

    await page.locator('#weight').fill('14');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#medsContainer')).toBeVisible({ timeout: 6000 });

    await page.locator('#weight').fill('30');
    await expect(page.locator('#staleNotice')).toBeVisible();
    await expect(page.locator('#medsContainer')).toHaveClass(/is-stale/);

    await page.locator('#calcBtn').click();
    await expect(page.locator('#staleNotice')).toBeHidden();
    await expect(page.locator('#weightDisplay')).toContainText('30.00 kg');
  });

  test('an unmeasurable volume reads "<0.1", never "0 mL"', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/dosing/');

    await page.locator('#weight').fill('0.05');
    await page.locator('#calcBtn').click();

    const meds = page.locator('#medsContainer');
    await expect(meds).toBeVisible({ timeout: 6000 });
    await expect(meds).toContainText('<0.1');
    const cells = await meds.locator('.volume-table td').allInnerTexts();
    for (const c of cells) expect(c.trim()).not.toBe('0 mL');
  });

  test('an empty weight validates inline instead of with alert()', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/dosing/');

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#calcBtn').click();
    await expect(page.locator('#calcError')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#calcError')).toHaveAttribute('role', 'alert');
    expect(alerted).toBe(false);
  });
});

/* ── no page ships an alert() path any more ────────────────── */

test('no legacy calculator source contains an alert( call', async () => {
  const { readFileSync } = await import('fs');
  const files = ['bili/bili.js', 'growth/growth.js', 'ga-calc/ga-calc.js',
                 'dosing/dosing.js', 'catch-up/catch-up.js'];
  for (const f of files) {
    /* Strip comments first: the replacement helpers cite the AGENTS.md rule
       ("never alert()") in a comment, which is not a call. */
    const code = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(code, `${f} still calls alert()`).not.toMatch(/(^|[^.\w])alert\s*\(/);
  }
});
