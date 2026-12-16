// @ts-check
import { test, expect } from '@playwright/test';
import { stubExternalNetwork } from './helpers.mjs';

/* /catch-up/ widgets: the bedside interval calculator and the
   per-vaccine "quick fill" number input that auto-checks the first N
   dose checkboxes. */

test.describe('/catch-up/ widgets', () => {
  test('interval calculator computes 30 days as "4 weeks + 2 days"', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');

    const card = page.locator('#intervalCalc');
    await expect(card).toBeVisible({ timeout: 4000 });

    /* The widget is wrapped in <details>; open it before interacting. */
    const details = card.locator('details');
    await details.evaluate((el) => /** @type {HTMLDetailsElement} */ (el).open = true);

    const a = '2024-01-01';
    const b = '2024-01-31'; /* 30 calendar days later */
    await page.locator('#intervalA').fill(a);
    await page.locator('#intervalB').fill(b);

    const out = page.locator('#intervalOutput');
    await expect(out).toContainText(/4 weeks \+ 2 days/i, { timeout: 4000 });
  });

  test('vaccine "Quick fill: 2" auto-checks the first 2 dose checkboxes', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');

    /* Wait for the rendered vaccine groups. */
    const firstGroup = page.locator('#vaccineHistory .vaccine-group').first();
    await expect(firstGroup).toBeVisible({ timeout: 6000 });

    const bulkInput = firstGroup.locator('input[data-bulk-vaccine]');
    await bulkInput.fill('2');
    /* Trigger the "input" listener explicitly in case fill skips it. */
    await bulkInput.dispatchEvent('input');

    const checks = firstGroup.locator('input[type="checkbox"][data-vaccine]');
    const total = await checks.count();
    expect(total).toBeGreaterThanOrEqual(2);

    for (let i = 0; i < total; i++) {
      const checked = await checks.nth(i).isChecked();
      const dose = await checks.nth(i).getAttribute('data-dose');
      const doseNum = Number(dose);
      if (doseNum <= 2) {
        expect(checked).toBe(true);
      } else {
        expect(checked).toBe(false);
      }
    }
  });
});

/* Reviewer batch (#39 #41 #43): per-dose date capture, the age-at-dose
   badge, the three result views, and the age-band banner. */

test.describe('/catch-up/ dose dates and views', () => {
  test('a dose date input is enabled by its checkbox and shows age at dose', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');

    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });
    await page.locator('#dob').fill('2024-01-01');
    await page.locator('#dob').dispatchEvent('change');

    const dateEl = page.locator('[data-date-vaccine="hib"][data-date-dose="1"]');
    await expect(dateEl).toBeDisabled();

    await page.locator('input[type="checkbox"][data-vaccine="hib"][data-dose="1"]').check();
    await expect(dateEl).toBeEnabled();

    await dateEl.fill('2025-02-01'); /* ~13 months */
    await dateEl.dispatchEvent('input');
    await expect(page.locator('[data-age-badge="hib-1"]')).toContainText(/1y/, { timeout: 4000 });
  });

  test('age band banner names which of the two catch-up tables applies', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');

    await page.locator('#dob').fill('2014-01-01'); /* older child */
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#todayDate').dispatchEvent('change');

    const banner = page.locator('#ageBandBanner');
    await expect(banner).toBeVisible({ timeout: 4000 });
    await expect(banner).toContainText(/7 through 18 years/);
  });

  test("plan renders Today's visit, Full plan and Parent handout views", async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');

    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });
    await page.locator('#dob').fill('2023-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });

    /* Default view is today's visit. */
    await expect(page.locator('#viewToday')).toBeVisible();
    await expect(page.locator('#viewToday')).toContainText(/Give \d+ vaccine/);

    /* Two live vaccines are due for an unvaccinated 1-year-old, so the
       spacing note must be present. */
    await expect(page.locator('#planNotes')).toContainText(/Live vaccine spacing/i);

    await page.locator('#viewFullBtn').click();
    await expect(page.locator('#viewFull')).toBeVisible();
    await expect(page.locator('#viewToday')).toBeHidden();

    await page.locator('#viewHandoutBtn').click();
    await expect(page.locator('#viewHandout')).toBeVisible();
    await expect(page.locator('#viewHandout')).toContainText(/Your child/);
  });

  test('missing date of birth shows an inline error, not a browser alert', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#calcBtn')).toBeVisible({ timeout: 6000 });

    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });

    await page.locator('#calcBtn').click();
    const err = page.locator('#calcError');
    await expect(err).toBeVisible({ timeout: 4000 });
    await expect(err).toHaveAttribute('role', 'alert');
    expect(alerted).toBe(false);
  });

  test('recording a combination product credits every component antigen', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#comboBlock')).toBeAttached({ timeout: 6000 });

    await page.locator('#comboBlock').evaluate((el) => { el.open = true; });
    await page.locator('#dob').fill('2024-01-01');
    await page.locator('#dob').dispatchEvent('change');

    await page.locator('#comboProduct').selectOption('pentacel');
    await expect(page.locator('#comboProductInfo')).toContainText(/DTaP \+ IPV \+ Hib/);

    await page.locator('#comboDate').fill('2024-03-01');
    await page.locator('#comboAddBtn').click();
    await expect(page.locator('#comboLog')).toContainText(/Pentacel/);

    await page.locator('#calcBtn').click();
    await page.locator('#viewFullBtn').click();
    /* Hib now shows 1 received rather than 0. */
    await expect(page.locator('#viewFull')).toContainText(/1\/\d+ received/);
  });
});

/* Accessibility of the new controls, after the adversarial review pass. */

test.describe('/catch-up/ accessibility', () => {
  test('every dose checkbox carries the vaccine name in its accessible name', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });

    /* Previously all 35 checkboxes were announced only as "Dose N". */
    const boxes = page.locator('#vaccineHistory input[type="checkbox"][data-vaccine]');
    const n = await boxes.count();
    expect(n).toBeGreaterThan(10);
    for (let i = 0; i < n; i++) {
      const label = await boxes.nth(i).getAttribute('aria-label');
      expect(label).toMatch(/dose \d+ received$/i);
      expect(label.length).toBeGreaterThan('dose 1 received'.length);
    }

    /* Each vaccine block is a labelled group. */
    const groups = page.locator('#vaccineHistory [role="group"]');
    expect(await groups.count()).toBe(await page.locator('#vaccineHistory .vaccine-group').count());
  });

  test('the three views are a tablist driven by arrow keys', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });
    await page.locator('#dob').fill('2023-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });

    await expect(page.locator('[role="tablist"]')).toBeVisible();
    const today = page.locator('#viewTodayBtn');
    const full = page.locator('#viewFullBtn');
    await expect(today).toHaveAttribute('aria-selected', 'true');
    await expect(full).toHaveAttribute('tabindex', '-1');

    await today.focus();
    await page.keyboard.press('ArrowRight');
    await expect(full).toHaveAttribute('aria-selected', 'true');
    await expect(full).toBeFocused();
    await expect(page.locator('#viewFull')).toBeVisible();

    await page.keyboard.press('End');
    await expect(page.locator('#viewHandoutBtn')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#viewHandout')).toBeVisible();
  });

  test('generating the plan moves focus into the results', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });
    await page.locator('#dob').fill('2023-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#calcBtn').click();

    await expect(page.locator('#resultsCard h2')).toBeFocused({ timeout: 4000 });
    await expect(page.locator('#planSummary')).toHaveAttribute('role', 'status');
  });

  test('removing a combination dose keeps focus in the page and announces', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#comboBlock')).toBeAttached({ timeout: 6000 });
    await page.locator('#comboBlock').evaluate((el) => { el.open = true; });
    await page.locator('#dob').fill('2024-01-01');
    await page.locator('#dob').dispatchEvent('change');

    await page.locator('#comboProduct').selectOption('pentacel');
    await page.locator('#comboDate').fill('2024-03-01');
    await page.locator('#comboAddBtn').click();
    await expect(page.locator('#comboLog')).toContainText(/Pentacel/);

    await page.locator('[data-combo-remove="0"]').click();
    await expect(page.locator('#srAnnounce')).toContainText(/Pentacel dose removed/, { timeout: 4000 });
    /* Focus must not fall to <body> after the innerHTML rebuild. */
    const tag = await page.evaluate(() => document.activeElement && document.activeElement.id);
    expect(tag).toBe('comboAddBtn');
  });

  test('the live-vaccine spacing block removes the dose from today rather than only warning', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });

    await page.locator('#dob').fill('2023-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#todayDate').fill('2024-06-11');
    await page.locator('#todayDate').dispatchEvent('change');

    /* MMR dose 1 given 10 days before the visit. */
    await page.locator('input[type=checkbox][data-vaccine=mmr][data-dose="1"]').check();
    await page.locator('[data-date-vaccine=mmr][data-date-dose="1"]').fill('2024-06-01');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });

    await expect(page.locator('#planNotes')).toContainText(/Do not give VAR today/i);
    await expect(page.locator('#viewToday')).not.toContainText(/^VAR/);
    await expect(page.locator('#viewToday')).toContainText(/2024-06-29|Jun 29, 2024/);
  });
});

/* 2026-09 fix batch: a plan must not keep describing a history that has since
   been edited, and a combination-product error must land next to the control
   that raised it. */

test.describe('/catch-up/ plan freshness and scoped errors', () => {
  test('editing the history after a plan marks the plan stale', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#vaccineHistory .vaccine-group').first()).toBeVisible({ timeout: 6000 });

    await page.locator('#dob').fill('2023-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#calcBtn').click();
    await expect(page.locator('#resultsCard')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#planStaleNotice')).toBeHidden();

    await page.locator('input[type=checkbox][data-vaccine=mmr][data-dose="1"]').check();
    await expect(page.locator('#planStaleNotice')).toBeVisible();
    await expect(page.locator('#resultsCard')).toHaveClass(/is-stale/);

    await page.locator('#calcBtn').click();
    await expect(page.locator('#planStaleNotice')).toBeHidden();
  });

  test('a combination-product error renders inside the combo card', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#comboBlock')).toBeAttached({ timeout: 6000 });
    await page.locator('#comboBlock').evaluate((el) => { el.open = true; });

    await page.locator('#dob').fill('2024-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#comboProduct').selectOption('pentacel');

    /* Add dose with an empty date. */
    await page.locator('#comboAddBtn').click();

    const comboErr = page.locator('#comboError');
    await expect(comboErr).toBeVisible({ timeout: 4000 });
    await expect(comboErr).toHaveAttribute('role', 'alert');
    await expect(comboErr).toContainText(/Pentacel dose was given/);
    /* And NOT ~3700px away in the shared Generate-button error slot. */
    await expect(page.locator('#calcError')).toBeHidden();

    const addBox = await page.locator('#comboAddBtn').boundingBox();
    const errBox = await comboErr.boundingBox();
    expect(addBox).not.toBeNull();
    expect(errBox).not.toBeNull();
    expect(Math.abs(errBox.y - addBox.y)).toBeLessThan(400);
  });

  test('a future combination-product date is rejected on Add, not after Generate', async ({ page }) => {
    await stubExternalNetwork(page);
    await page.goto('/catch-up/');
    await expect(page.locator('#comboBlock')).toBeAttached({ timeout: 6000 });
    await page.locator('#comboBlock').evaluate((el) => { el.open = true; });

    await page.locator('#dob').fill('2024-01-01');
    await page.locator('#dob').dispatchEvent('change');
    await page.locator('#comboProduct').selectOption('pentacel');
    await page.locator('#comboDate').fill('2029-01-01');
    await page.locator('#comboAddBtn').click();

    await expect(page.locator('#comboError')).toContainText(/in the future/i, { timeout: 4000 });
    await expect(page.locator('#comboLog')).toBeEmpty();
  });
});
