/* Regenerates tests/fixtures/catch-up-engine-golden.json. Only run this
   when an engine change is INTENDED and clinically reviewed; the regression
   test exists to catch unintended changes. */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_CASES, snapshotEngineResult } from './catch-up-engine-cases.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const engine = require(resolve(here, '../../catch-up/catch-up-engine.js'));

const out = {};
for (const c of ENGINE_CASES) out[c.name] = snapshotEngineResult(engine.computeCatchupPlan(c.input));
writeFileSync(resolve(here, 'catch-up-engine-golden.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${ENGINE_CASES.length} cases`);
