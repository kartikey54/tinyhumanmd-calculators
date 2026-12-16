/* ================================================================
   TinyHumanMD | Growth Chart Calculator - serial paste parser
   Pure logic, no DOM. Exposed as window.GrowthSerial so growth.js can
   call it and vitest can load it in a vm sandbox without a module system.
   ================================================================ */
(function (root) {
  'use strict';

  var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  var US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

  function pad2(n) { return String(n).padStart(2, '0'); }

  /* "2026-01-15" -> as-is; "1/15/2026" -> "2026-01-15"; anything else -> null. */
  function toISODate(cell) {
    if (ISO_DATE.test(cell)) return cell;
    var m = US_DATE.exec(cell);
    if (m) return m[3] + '-' + pad2(m[1]) + '-' + pad2(m[2]);
    return null;
  }

  /* Accepts tab-, comma- or semicolon-separated rows. Column 1 is a date
     (YYYY-MM-DD or M/D/YYYY) or a bare number treated as chronological age in
     months. Columns 2-4 are weight (kg), length (cm), head circumference (cm);
     blank cells stay blank (NaN = "not measured", mirroring the isNaN skips in
     growth.js calculate()). A leading header row whose first cell mentions
     "date" or "age" is skipped.

     `limits` is the growth.js LIMITS map ({weight:{min,max,unit,label}, ...})
     so pasted values face exactly the same population gate as typed ones
     (AGENTS.md: gates are enforced in JS, not HTML min/max). A bad cell rejects
     only its own row; the reason is reported back in `skipped`.

     Returns {rows: [{line, date, ageMonths, weight, length, hc}], skipped: [{line, reason}]}. */
  function parsePastedRows(text, limits) {
    var rows = [];
    var skipped = [];
    var seenData = false;
    var lines = String(text || '').split(/\r?\n/);

    lines.forEach(function (raw, idx) {
      var lineNo = idx + 1;
      if (!raw.trim()) return;
      var cells = raw.split(/\t|,|;/).map(function (c) { return c.trim(); });
      var first = cells[0] || '';

      if (!seenData && /date|age/i.test(first) && toISODate(first) === null && isNaN(parseFloat(first))) {
        return; /* header row */
      }
      seenData = true;

      var date = toISODate(first);
      var ageMonths = null;
      if (date === null) {
        var a = parseFloat(first);
        if (isNaN(a)) {
          skipped.push({ line: lineNo, reason: 'column 1 must be a date (YYYY-MM-DD or M/D/YYYY) or an age in months' });
          return;
        }
        if (a < 0) {
          skipped.push({ line: lineNo, reason: 'age cannot be negative' });
          return;
        }
        /* Age gate (AGENTS.md): the references end at 240 months; a pasted
           column of days or weeks must not score as a 20-year-old. */
        if (limits && limits.age && a > limits.age.max) {
          skipped.push({ line: lineNo, reason: 'age must be no more than ' + limits.age.max + ' months (check the units: months, not days or weeks)' });
          return;
        }
        ageMonths = a;
      }

      var values = {};
      var bad = null;
      ['weight', 'length', 'hc'].forEach(function (key, i) {
        if (bad) return;
        var cell = cells[i + 1];
        var lim = limits && limits[key];
        if (cell === undefined || cell === '') { values[key] = NaN; return; }
        var v = parseFloat(cell);
        if (isNaN(v)) { bad = (lim ? lim.label : key) + ' "' + cell + '" is not a number'; return; }
        if (lim && (v <= lim.min || v > lim.max)) {
          bad = lim.label + ' must be greater than ' + lim.min + ' and no more than ' + lim.max + ' ' + lim.unit;
          return;
        }
        values[key] = v;
      });
      if (bad) { skipped.push({ line: lineNo, reason: bad }); return; }

      if (isNaN(values.weight) && isNaN(values.length) && isNaN(values.hc)) {
        skipped.push({ line: lineNo, reason: 'no measurement (weight, length or head circumference) in the row' });
        return;
      }

      rows.push({
        line: lineNo,
        date: date,
        ageMonths: ageMonths,
        weight: values.weight,
        length: values.length,
        hc: values.hc
      });
    });

    return { rows: rows, skipped: skipped };
  }

  root.GrowthSerial = {
    parsePastedRows: parsePastedRows,
    toISODate: toISODate
  };
})(typeof window !== 'undefined' ? window : this);
