// @ts-check
import { test, expect } from '@playwright/test';

const ROUTES = [
  { slug: 'egfr',        label: 'eGFR' },
  { slug: 'strep',       label: 'Strep Score' },
  { slug: 'fluids',      label: 'IV Fluids' },
  { slug: 'anaphylaxis', label: 'Anaphylaxis' },
  { slug: 'asthma-croup',label: 'Asthma/Croup' },
  { slug: 'coma',        label: 'Coma Scales' },
  { slug: 'uti',         label: 'UTICalc' },
  { slug: 'pecarn',      label: 'PECARN Head' },
  { slug: 'eos',         label: 'Kaiser EOS' },
];

for (const { slug, label } of ROUTES) {
  test(`nav: /calculators/${slug}/ — header renders and Calculators dropdown has link`, async ({ page }) => {
    await page.goto(`/calculators/${slug}/`);

    // nav placeholder must be replaced with a real header element
    await expect(page.locator('header.tool-header')).toBeVisible();

    // page title (h1) is visible
    await expect(page.locator('h1.tool-title')).toBeVisible();

    // Calculators dropdown link exists for this calc
    const dropdownLink = page.locator(`a[href="/calculators/${slug}/"]`).first();
    await expect(dropdownLink).toBeAttached();
  });
}
