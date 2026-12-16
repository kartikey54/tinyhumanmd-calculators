import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* The manifest is a plain script that assigns to `window`. Load it into a
   minimal sandbox so we can read the globals without a real DOM. */
function loadManifest() {
  const src = readFileSync(join(ROOT, 'calculators/calculators-manifest.js'), 'utf8');
  const sandbox = { window: {} };
  // eslint-disable-next-line no-new-func
  new Function('window', src)(sandbox.window);
  return sandbox.window;
}

let MANIFEST;
let TAG_FAMILIES;

beforeAll(() => {
  const w = loadManifest();
  MANIFEST = w.TINYHUMAN_CALCULATORS;
  TAG_FAMILIES = w.TINYHUMAN_TAG_FAMILIES;
});

describe('calculators manifest', () => {
  it('exposes both globals', () => {
    expect(Array.isArray(MANIFEST)).toBe(true);
    expect(MANIFEST.length).toBeGreaterThan(0);
    expect(typeof TAG_FAMILIES).toBe('object');
    expect(Array.isArray(TAG_FAMILIES.specialty)).toBe(true);
    expect(Array.isArray(TAG_FAMILIES.useCase)).toBe(true);
    expect(Array.isArray(TAG_FAMILIES.age)).toBe(true);
    expect(Array.isArray(TAG_FAMILIES.setting)).toBe(true);
  });

  it('every entry has all required fields with correct types', () => {
    const required = ['id', 'name', 'href', 'description', 'tags', 'source', 'addedOn'];
    for (const c of MANIFEST) {
      for (const k of required) {
        expect(c[k], `${c.id || '<unknown>'} missing ${k}`).toBeDefined();
      }
      expect(typeof c.id).toBe('string');
      expect(typeof c.name).toBe('string');
      expect(typeof c.href).toBe('string');
      expect(typeof c.description).toBe('string');
      expect(Array.isArray(c.tags)).toBe(true);
      expect(c.tags.length).toBeGreaterThanOrEqual(1);
      expect(c.tags.length).toBeLessThanOrEqual(4);
      expect(typeof c.source).toBe('object');
      expect(typeof c.source.label).toBe('string');
      expect(typeof c.source.url).toBe('string');
      expect(typeof c.addedOn).toBe('string');
      expect(c.addedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('no duplicate ids', () => {
    const ids = MANIFEST.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every tag is in the controlled vocabulary', () => {
    const allowed = new Set([
      ...TAG_FAMILIES.specialty,
      ...TAG_FAMILIES.useCase,
      ...TAG_FAMILIES.age,
      ...TAG_FAMILIES.setting
    ]);
    for (const c of MANIFEST) {
      for (const tag of c.tags) {
        expect(allowed.has(tag), `${c.id}: tag "${tag}" not in vocabulary`).toBe(true);
      }
    }
  });

  it('every href resolves to an existing directory in the repo', () => {
    // Open-source build: calculators excluded from this repository (see CHANGES.md).
    const EXCLUDED_IDS = ['pain-faces'];
    for (const c of MANIFEST) {
      if (EXCLUDED_IDS.includes(c.id)) continue;
      // hrefs are like "/calculators/eos/" — strip leading slash, trailing slash
      const rel = c.href.replace(/^\//, '').replace(/\/$/, '');
      const dir = join(ROOT, rel);
      const exists = (() => {
        try {
          return statSync(dir).isDirectory();
        } catch {
          return false;
        }
      })();
      expect(exists, `${c.id}: directory ${rel} does not exist`).toBe(true);
    }
  });

  it('every source.url is a syntactically valid URL', () => {
    for (const c of MANIFEST) {
      expect(() => new URL(c.source.url), `${c.id}: source.url invalid: ${c.source.url}`).not.toThrow();
    }
  });
});
