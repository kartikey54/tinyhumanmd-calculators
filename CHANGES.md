# Changes from the hosted site

This repository is the calculator portion of the TinyHumanMD site. Calculator
pages, calculator scripts and styles, reference data, translations, the terms
page and the copied tests are byte-identical to the site source. No clinical
text, formula, threshold, reference or legal wording was changed.

The only edits are to non-clinical loader code, listed below.

## Edited files

1. `shared/analytics-config.js`: replaced. The site version holds the site's
   analytics identifiers (Google Analytics, Cloudflare Web Analytics, PostHog).
   This version sets an empty config.
2. `shared/analytics.js`: replaced with a no-op. Keeps the `window.TinyTrack`
   functions the calculator pages call, but sends nothing and loads no
   third-party scripts.
3. `shared/sentry.js`: replaced. The site version reports errors to the site's
   Sentry project. Calculator pages still include the Sentry loader tag
   (those pages are kept byte-identical), so this version initialises the SDK
   with `enabled: false` and nothing is sent.
4. `shared/sw-register.js`: replaced with a no-op. The site's service worker
   is deploy-specific and is not included.
5. `shared/nav.js`:
   - removed header and menu links to site sections that are not in this
     repository (Schedule, Rx, Forms, Guides, Visit Packets, Search);
   - replaced the feedback modal (which posted to the site's `/api/feedback`
     endpoint with Turnstile and analytics) with a link to this repository's
     GitHub issues;
   - hides calculators that are listed in the shared manifest but not included
     here (see Excluded calculators).
6. `tests/calculators-manifest.test.mjs`: the "every href resolves to an
   existing directory" check skips excluded calculators.
7. `tests/e2e/charts.spec.mjs`: the homepage schedule timeline test is skipped
   (the schedule homepage is not in this repository).
8. `tests/e2e/shot-planner.spec.mjs`: the offline test is skipped (the
   service worker is not in this repository).

## New files

`README.md`, `CHANGES.md`, `LICENSE`, `package.json`, `package-lock.json`,
`playwright.config.mjs` (serves the repository with `scripts/serve.mjs`
instead of Wrangler), `scripts/serve.mjs`, `index.html` (redirects to
`/calculators/`), `.gitignore`, `.gitleaksignore` (one false positive: a
localStorage key name in `catch-up/clinic-stock.js`, repeated in `tests/e2e/shot-planner.spec.mjs`).

## Excluded calculators

- Pain (Wong-Baker), `calculators/pain-faces/`: the Wong-Baker FACES scale is
  copyrighted by the Wong-Baker FACES Foundation. Its use on the site is under
  that Foundation's terms; this repository does not relicense it under
  Apache-2.0.

## Not included from the site

The immunization schedule homepage, Rx and drug pages, forms and screeners,
guides, visit packets, search, accounts and dashboard, the about and privacy
pages, the service worker, Cloudflare Pages functions and configuration,
database migrations, analytics documentation and site tooling scripts.

## Known differences

- Calculator footers still link to `/guides/` and `/privacy/`, which are not
  part of this repository.
- Calculator pages still reference Google Fonts and the Sentry and Chart.js
  CDNs, and include DNS-prefetch hints for analytics hosts, because the page
  files are kept byte-identical. No analytics or error events are sent.
