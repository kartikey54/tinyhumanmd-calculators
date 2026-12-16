/**
 * tests/growth-serial-parse.test.mjs
 *
 * Loads growth/serial-parse.js (an IIFE that assigns window.GrowthSerial) in a
 * vm sandbox, so the exact shipped parser is under test, not a mirror.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* Same map as growth/growth.js LIMITS (page input min/max). */
const LIMITS = {
  weight: { min: 0, max: 200, unit: 'kg', label: 'Weight' },
  length: { min: 0, max: 250, unit: 'cm', label: 'Length / height' },
  hc: { min: 0, max: 80, unit: 'cm', label: 'Head circumference' },
  age: { min: 0, max: 240, unit: 'months', label: 'Age' },
};

let parsePastedRows;
let toISODate;

beforeAll(() => {
  const src = readFileSync(join(ROOT, 'growth/serial-parse.js'), 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  ({ parsePastedRows, toISODate } = sandbox.window.GrowthSerial);
});

describe('growth/serial-parse.js parsePastedRows', () => {
  it('exposes the API on window.GrowthSerial', () => {
    expect(typeof parsePastedRows).toBe('function');
    expect(typeof toISODate).toBe('function');
  });

  it('parses tab-separated rows with ISO dates', () => {
    const r = parsePastedRows('2026-01-15\t9.5\t75\t45\n2026-03-15\t10.2\t78\t46', LIMITS);
    expect(r.skipped).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ line: 1, date: '2026-01-15', ageMonths: null, weight: 9.5, length: 75, hc: 45 });
    expect(r.rows[1]).toMatchObject({ line: 2, date: '2026-03-15', weight: 10.2, length: 78, hc: 46 });
  });

  it('accepts comma and semicolon separators and M/D/YYYY dates', () => {
    const r = parsePastedRows('1/5/2026,3.2,50,35\n2/5/2026;4.1;54;37', LIMITS);
    expect(r.skipped).toEqual([]);
    expect(r.rows.map((x) => x.date)).toEqual(['2026-01-05', '2026-02-05']);
    expect(r.rows[1].weight).toBe(4.1);
  });

  it('treats a bare number in column 1 as age in months', () => {
    const r = parsePastedRows('6\t7.9\t\t43', LIMITS);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].date).toBeNull();
    expect(r.rows[0].ageMonths).toBe(6);
    expect(r.rows[0].weight).toBe(7.9);
    expect(Number.isNaN(r.rows[0].length)).toBe(true); /* blank cell = not measured */
    expect(r.rows[0].hc).toBe(43);
  });

  it('skips a leading header row and blank lines, and handles CRLF', () => {
    const r = parsePastedRows('Date\tWeight\tLength\tHC\r\n\r\n2026-01-15\t9.5\t75\t45\r\n', LIMITS);
    expect(r.skipped).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].line).toBe(3);
  });

  it('rejects only the row whose value is outside LIMITS (population gate in JS)', () => {
    const r = parsePastedRows('2026-01-15\t250\t75\t45\n2026-02-15\t9.5\t75\t45\n2026-03-15\t9.6\t75\t95', LIMITS);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].date).toBe('2026-02-15');
    expect(r.skipped).toHaveLength(2);
    expect(r.skipped[0].line).toBe(1);
    expect(r.skipped[0].reason).toMatch(/Weight must be greater than 0 and no more than 200 kg/);
    expect(r.skipped[1].line).toBe(3);
    expect(r.skipped[1].reason).toMatch(/Head circumference must be greater than 0 and no more than 80 cm/);
  });

  it('rejects zero and negative measurements (v <= min)', () => {
    const r = parsePastedRows('3\t0\t50\t\n4\t-1\t\t', LIMITS);
    expect(r.rows).toEqual([]);
    expect(r.skipped).toHaveLength(2);
  });

  it('rejects rows with a non-date, non-numeric first column', () => {
    const r = parsePastedRows('2026-01-15\t9.5\nfoo\t9.5', LIMITS);
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toEqual([{ line: 2, reason: expect.stringMatching(/column 1/) }]);
  });

  it('rejects rows with no measurement at all', () => {
    const r = parsePastedRows('2026-01-15\t\t\t', LIMITS);
    expect(r.rows).toEqual([]);
    expect(r.skipped[0].reason).toMatch(/no measurement/);
  });

  it('rejects non-numeric measurement cells with the cell text in the reason', () => {
    const r = parsePastedRows('2026-01-15\tabc\t75', LIMITS);
    expect(r.rows).toEqual([]);
    expect(r.skipped[0].reason).toMatch(/Weight "abc" is not a number/);
  });

  it('gates age to the references\u2019 240-month domain (pasted days/weeks column)', () => {
    const r = parsePastedRows('600\t85\t180\n1200\t90\t185\n240\t60\t170', LIMITS);
    expect(r.rows.map((x) => x.ageMonths)).toEqual([240]);
    expect(r.skipped.map((s) => s.line)).toEqual([1, 2]);
    expect(r.skipped[0].reason).toMatch(/age must be no more than 240 months/);
  });

  it('returns empty results for empty input', () => {
    expect(parsePastedRows('', LIMITS)).toEqual({ rows: [], skipped: [] });
    expect(parsePastedRows(null, LIMITS)).toEqual({ rows: [], skipped: [] });
  });
});

describe('growth/serial-parse.js toISODate', () => {
  it('passes ISO through, converts US, rejects the rest', () => {
    expect(toISODate('2026-01-15')).toBe('2026-01-15');
    expect(toISODate('1/15/2026')).toBe('2026-01-15');
    expect(toISODate('12/1/2026')).toBe('2026-12-01');
    expect(toISODate('15-01-2026')).toBeNull();
    expect(toISODate('6')).toBeNull();
  });
});
