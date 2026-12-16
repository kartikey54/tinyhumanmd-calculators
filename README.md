# TinyHumanMD Calculators

Free, open-source pediatric clinical calculators. These are the calculators
behind [tinyhumanmd.com](https://tinyhumanmd.com), released as plain HTML,
CSS and JavaScript so anyone can read the logic, check it against the cited
guidelines, and run it locally.

Everything runs in the browser. There is no build step, no server code, no
account, and no tracking in this repository. Values you type stay on your
device.

## Medical disclaimer

These are the disclaimers used on the TinyHumanMD site, reproduced word for
word:

> For clinical decision support only. Not a substitute for clinical judgment. Verify against current guidelines and your institution's protocols.

> Not medical advice. Always consult a qualified healthcare provider.

> TinyHumanMD is for informational use only, is not a medical tool, and is not a substitute for independent clinical judgment.

The full Terms of Use and Medical Disclaimer are in
[`terms/index.html`](terms/index.html).

## Calculators

Names as they appear in the site's calculator list.

| Calculator | Path |
| --- | --- |
| Catch-Up | `catch-up/` |
| Growth | `growth/` |
| Bilirubin | `bili/` |
| GA Calc | `ga-calc/` |
| Dosing | `dosing/` |
| eGFR | `calculators/egfr/` |
| Strep Score | `calculators/strep/` |
| IV Fluids | `calculators/fluids/` |
| Anaphylaxis | `calculators/anaphylaxis/` |
| Asthma/Croup | `calculators/asthma-croup/` |
| Coma Scales | `calculators/coma/` |
| UTICalc | `calculators/uti/` |
| PECARN Head | `calculators/pecarn/` |
| Kaiser EOS | `calculators/eos/` |
| APGAR | `calculators/apgar/` |
| Ballard | `calculators/ballard/` |
| BP (Peds) | `calculators/bp-pediatric/` |
| RDAI | `calculators/rdai/` |
| Mid-Parental Height | `calculators/mid-parental-height/` |

Each calculator page cites its primary source on the page. Reference tables
live in `data/`. The specification the nested calculators are checked against
is `calculators/_pending/clinical-specs.md`.

## Run it

You need Node.js 18 or newer.

```sh
npm run serve
```

Then open http://127.0.0.1:8788/calculators/. Pages use root-relative paths,
so serve the repository root rather than opening files directly.

## Tests

```sh
npm install
npm run test:unit                  # pure-logic tests for the calculators
npx playwright install chromium    # once
npm run test:e2e                   # browser tests against the local server
```

## Layout

- `calculators/` the calculator index and the nested calculators
- `catch-up/`, `growth/`, `bili/`, `ga-calc/`, `dosing/` the original calculators
- `shared/` styles, navigation, translations, PDF export and chart helpers
- `data/` clinical reference tables used by the calculators
- `locales/` interface translations
- `tests/` unit and browser tests

`CHANGES.md` lists what differs from the hosted site.

## Contributing

Bug reports and suggestions are welcome as GitHub issues. Changes to clinical
content (formulas, thresholds, reference data, cited sources or disclaimer
wording) need a cited primary source and clinical review before they are
merged.

## Third-party code

`shared/vendor/pdf-lib.min.js` is [pdf-lib](https://github.com/Hopding/pdf-lib)
(MIT License), used for PDF export. Chart.js is loaded from a CDN on the
growth and bilirubin pages.

## License

Apache License 2.0. See [LICENSE](LICENSE).
