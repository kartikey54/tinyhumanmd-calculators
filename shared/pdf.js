/* ================================================================
   TinyHumanMD | Client-side PDF generation for calculator results
   Depends on: shared/vendor/pdf-lib.min.js (global PDFLib)

   pdf-lib is NOT loaded eagerly. We dynamically inject the script
   only on the first generateCalcPDF / stampWatermark call, so the
   ~513KB library stays off the initial paint critical path. All
   public APIs return promises (or already did) so the wait is safe.

   Public API: window.TinyPDF.generateCalcPDF(spec) -> Promise<Blob>
               window.TinyPDF.download(blob, filename)
               window.TinyPDF.stampWatermark(pdfDoc)
               window.TinyPDF.attach(elOrId, specBuilder)
               window.TinyPDF.ensurePdfLib() -> Promise<PDFLib>  (advanced)
   ================================================================ */
(function () {
  'use strict';

  /* Resolve the absolute URL to the bundled pdf-lib once, regardless of
     which page (root /, /catch-up/, /calculators/x/, /forms/screeners/y/)
     loaded shared/pdf.js. The script's own URL is the anchor. Pdf-lib
     lives next to it under vendor/. document.currentScript is set during
     initial parse; we capture it eagerly. */
  var PDF_LIB_URL = (function () {
    try {
      var here = document.currentScript && document.currentScript.src;
      if (here) return new URL('vendor/pdf-lib.min.js', here).href;
    } catch (e) { /* fall through */ }
    /* Fallback: assume site-relative (works for every TinyHumanMD page). */
    return '/shared/vendor/pdf-lib.min.js';
  })();

  var pdfLibPromise = null;

  /* Lazy-load pdf-lib on first call. Idempotent: subsequent calls reuse
     the same promise, so concurrent download clicks don't double-fetch. */
  function ensurePdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (pdfLibPromise) return pdfLibPromise;
    pdfLibPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-tinypdf-lib]');
      if (existing) {
        existing.addEventListener('load', function () {
          window.PDFLib ? resolve(window.PDFLib) : reject(new Error('pdf-lib failed to expose PDFLib'));
        });
        existing.addEventListener('error', function () { reject(new Error('pdf-lib failed to load')); });
        return;
      }
      var s = document.createElement('script');
      s.src = PDF_LIB_URL;
      s.async = true;
      s.setAttribute('data-tinypdf-lib', '1');
      s.onload = function () {
        if (window.PDFLib) resolve(window.PDFLib);
        else reject(new Error('pdf-lib loaded but PDFLib global missing'));
      };
      s.onerror = function () {
        pdfLibPromise = null; /* allow retry */
        reject(new Error('Failed to fetch pdf-lib from ' + PDF_LIB_URL));
      };
      document.head.appendChild(s);
    });
    return pdfLibPromise;
  }

  var WATERMARK_TEXT = 'tinyhumanmd.com';
  var WATERMARK_SIZE = 9;
  var WATERMARK_GRAY = 0.6; /* ~#999999 */

  var PAGE_W = 612; /* US Letter */
  var PAGE_H = 792;
  var MARGIN = 54;
  var BRAND_COLOR = { r: 0.145, g: 0.388, b: 0.922 }; /* #2563eb (existing brand blue) */

  /* The standard Helvetica font we embed is WinAnsi-only (CP1252).
     Any character outside that encoding (arrows, box-drawing, CJK, etc.)
     causes pdf-lib to throw "WinAnsi cannot encode ...".
     This helper maps common offenders to safe ASCII fallbacks and
     strips anything else outside Latin-1 + a few WinAnsi-supplement
     characters (smart quotes, en/em dash, bullet, ellipsis, €, ™). */
  var WINANSI_EXTRAS = '–-‘’‚“”„•…€™';
  var WINANSI_SAFE_RE = new RegExp('[^\\x00-\\xff' + WINANSI_EXTRAS + ']', 'g');
  function safeText(s) {
    if (s == null) return '';
    return String(s)
      .replace(/[←-⇿]/g, '>')   /* arrows -> > */
      .replace(/[─-╿]/g, '-')   /* box-drawing -> - */
      .replace(WINANSI_SAFE_RE, '?');
  }

  function todayIso() { return new Date().toISOString(); }
  function todayHuman() {
    var d = new Date();
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) +
           ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }

  /* Stamps the watermark on every page. Idempotent. Call once before save. */
  async function stampWatermark(pdfDoc) {
    var lib = await ensurePdfLib();
    var font = await pdfDoc.embedFont(lib.StandardFonts.Helvetica);
    var pages = pdfDoc.getPages();
    pages.forEach(function (page) {
      var size = page.getSize();
      var textWidth = font.widthOfTextAtSize(WATERMARK_TEXT, WATERMARK_SIZE);
      page.drawText(WATERMARK_TEXT, {
        x: (size.width - textWidth) / 2,
        y: 18,
        size: WATERMARK_SIZE,
        font: font,
        color: lib.rgb(WATERMARK_GRAY, WATERMARK_GRAY, WATERMARK_GRAY)
      });
    });
  }

  /* Builds a clean single- or multi-page PDF for a calculator result.
     spec = {
       calculator: 'Bilirubin Risk Assessment',
       guideline:  'AAP 2022 Guidelines',     // optional sub-header
       patient:    { name: 'Optional', dob: 'Optional' },
       inputs:     [{ label, value }],
       outputs:    [{ label, value, emphasis?: 'risk-high'|'ok'|'warn' }],
       summary:    'Optional risk banner / interpretation paragraph',
       references: ['Kemper AR et al. AAP 2022 Hyperbilirubinemia Guideline. Pediatrics.']
     }
  */
  async function generateCalcPDF(spec) {
    var lib = await ensurePdfLib();

    var pdf = await lib.PDFDocument.create();
    pdf.setTitle(spec.calculator + '. TinyHumanMD');
    pdf.setAuthor('TinyHumanMD');
    pdf.setSubject('Pediatric clinical calculator result');
    pdf.setCreator('TinyHumanMD (tinyhumanmd.com)');
    pdf.setProducer('TinyHumanMD');
    pdf.setCreationDate(new Date());

    var helv = await pdf.embedFont(lib.StandardFonts.Helvetica);
    var helvBold = await pdf.embedFont(lib.StandardFonts.HelveticaBold);

    /* Layout state. y descends; new page when y < BOTTOM_RESERVE.
       BOTTOM_RESERVE leaves room for the footer disclaimer (drawn only on the
       last page) plus the watermark. */
    var BOTTOM_RESERVE = 70;
    var contentWidth = PAGE_W - 2 * MARGIN;

    var page = null;
    var y = 0;

    function newPage(isFirst) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;

      /* Wordmark stripe. Same on every page */
      page.drawText('TinyHumanMD', {
        x: MARGIN, y: y, size: 16, font: helvBold,
        color: lib.rgb(BRAND_COLOR.r, BRAND_COLOR.g, BRAND_COLOR.b)
      });
      page.drawText('Pediatric clinical toolkit', {
        x: MARGIN + helvBold.widthOfTextAtSize('TinyHumanMD', 16) + 8,
        y: y + 2, size: 9, font: helv, color: lib.rgb(0.45, 0.45, 0.45)
      });
      if (isFirst) {
        var stamp = todayHuman();
        var stampW = helv.widthOfTextAtSize(stamp, 9);
        page.drawText(stamp, { x: PAGE_W - MARGIN - stampW, y: y + 2, size: 9, font: helv, color: lib.rgb(0.45, 0.45, 0.45) });
      } else {
        var pageNum = pdf.getPageCount();
        var pn = 'Page ' + pageNum;
        var pnW = helv.widthOfTextAtSize(pn, 9);
        page.drawText(pn, { x: PAGE_W - MARGIN - pnW, y: y + 2, size: 9, font: helv, color: lib.rgb(0.45, 0.45, 0.45) });
      }
      y -= 30;
      page.drawLine({
        start: { x: MARGIN, y: y },
        end: { x: PAGE_W - MARGIN, y: y },
        thickness: 1,
        color: lib.rgb(0.86, 0.88, 0.92)
      });
      y -= 18;
    }

    function ensure(needed) {
      if (y - needed < BOTTOM_RESERVE) newPage(false);
    }

    function drawLine(text, opts) {
      ensure(opts.lineHeight || (opts.size + 4));
      page.drawText(safeText(text), {
        x: opts.x != null ? opts.x : MARGIN,
        y: y,
        size: opts.size,
        font: opts.font || helv,
        color: opts.color || lib.rgb(0, 0, 0)
      });
      y -= opts.lineHeight || (opts.size + 4);
    }

    function drawWrapped(text, opts) {
      var lines = wrapText(safeText(text), opts.font || helv, opts.size, opts.maxWidth || contentWidth);
      lines.forEach(function (l) { drawLine(l, opts); });
    }

    function drawSectionHeader(text) {
      ensure(20);
      y -= 4;
      page.drawText(safeText(text), { x: MARGIN, y: y, size: 10, font: helvBold, color: lib.rgb(0.4, 0.45, 0.55) });
      y -= 16;
    }

    function drawRow(label, value, opts) {
      opts = opts || {};
      var labelSize = opts.labelSize || 11;
      var valueSize = opts.valueSize || 11;
      var valueColor = opts.valueColor || lib.rgb(0.07, 0.09, 0.15);
      var labelColor = opts.labelColor || lib.rgb(0.3, 0.35, 0.45);
      var lineHeight = opts.lineHeight || 16;

      var safeLabel = safeText(label);
      var valStr = safeText(value == null ? '' : value);
      var vw = helvBold.widthOfTextAtSize(valStr, valueSize);

      var labelMaxSingle = contentWidth - vw - 12;
      var labelW = (opts.font || helv).widthOfTextAtSize(safeLabel, labelSize);

      if (labelW <= labelMaxSingle && vw <= contentWidth) {
        /* Single-line row. Atomic. */
        ensure(lineHeight);
        page.drawText(safeLabel, { x: MARGIN, y: y, size: labelSize, font: opts.font || helv, color: labelColor });
        page.drawText(valStr, { x: PAGE_W - MARGIN - vw, y: y, size: valueSize, font: helvBold, color: valueColor });
        y -= lineHeight;
        return;
      }

      /* Multi-line: wrap label, then indented value. Compute TOTAL HEIGHT first
         so the whole row stays on one page (label+value never split across a
         page boundary). */
      var labelLines = wrapText(safeLabel, opts.font || helv, labelSize, contentWidth);
      var valueLines = wrapText(valStr, helvBold, valueSize, contentWidth - 18);
      var lineStep = lineHeight - 2;
      var rowHeight = labelLines.length * lineStep + valueLines.length * lineStep + 4;
      ensure(rowHeight);

      labelLines.forEach(function (l) {
        page.drawText(l, { x: MARGIN, y: y, size: labelSize, font: opts.font || helv, color: labelColor });
        y -= lineStep;
      });
      valueLines.forEach(function (vl) {
        page.drawText(vl, { x: MARGIN + 18, y: y, size: valueSize, font: helvBold, color: valueColor });
        y -= lineStep;
      });
      y -= 4;
    }

    /* --- Page 1 --- */
    newPage(true);

    /* Calculator title */
    drawLine(spec.calculator, { size: 22, font: helvBold, color: lib.rgb(0.07, 0.09, 0.15), lineHeight: 26 });
    if (spec.guideline) {
      drawLine(spec.guideline, { size: 11, color: lib.rgb(0.4, 0.45, 0.55), lineHeight: 22 });
    } else {
      y -= 6;
    }

    /* Patient */
    if (spec.patient && (spec.patient.name || spec.patient.dob)) {
      drawSectionHeader('Patient');
      if (spec.patient.name) drawLine('Name: ' + safeText(spec.patient.name), { size: 11, lineHeight: 14 });
      if (spec.patient.dob)  drawLine('DOB: ' + safeText(spec.patient.dob),   { size: 11, lineHeight: 14 });
      y -= 6;
    }

    /* Inputs */
    if (spec.inputs && spec.inputs.length) {
      drawSectionHeader('Inputs');
      spec.inputs.forEach(function (row) {
        drawRow(row.label, row.value, { lineHeight: 14, labelSize: 10.5, valueSize: 10.5 });
      });
      y -= 6;
    }

    /* Outputs */
    if (spec.outputs && spec.outputs.length) {
      drawSectionHeader('Result');
      spec.outputs.forEach(function (row) {
        var vc = lib.rgb(0.07, 0.09, 0.15);
        if (row.emphasis === 'risk-high') vc = lib.rgb(0.86, 0.15, 0.15);
        if (row.emphasis === 'warn')      vc = lib.rgb(0.85, 0.55, 0.05);
        if (row.emphasis === 'ok')        vc = lib.rgb(0.07, 0.5, 0.2);
        drawRow(row.label, row.value, { valueColor: vc, lineHeight: 16 });
      });
      y -= 6;
    }

    /* Summary */
    if (spec.summary) {
      drawWrapped(spec.summary, { size: 10.5, color: lib.rgb(0.2, 0.25, 0.35), lineHeight: 14 });
      y -= 6;
    }

    /* References */
    if (spec.references && spec.references.length) {
      y -= 8;
      drawSectionHeader('References');
      spec.references.forEach(function (ref) {
        drawWrapped('• ' + ref, { size: 9, color: lib.rgb(0.4, 0.45, 0.55), lineHeight: 12 });
      });
    }

    /* Footer disclaimer. Drawn on the LAST page only, anchored to bottom. */
    var disclaimer = 'For clinical decision support only. Verify against current guidelines and your institution\'s protocols. Generated ' + todayIso() + '.';
    var dLines = wrapText(disclaimer, helv, 8, contentWidth);
    /* fy starts at 40 (not 38) to leave clear space above the watermark at y=18
       even if disclaimer wraps to 3 lines (40 -> 30 -> 20 still > 18). */
    var fy = 40;
    dLines.forEach(function (line) {
      page.drawText(line, { x: MARGIN, y: fy, size: 8, font: helv, color: lib.rgb(0.55, 0.58, 0.65) });
      fy -= 10;
    });

    /* Watermark every page */
    await stampWatermark(pdf);

    var bytes = await pdf.save();
    return new Blob([bytes], { type: 'application/pdf' });
  }

  /* Word-wrap with hard-break for single tokens that exceed maxWidth (e.g.
     long URLs or unbroken patient names). Returns an array of lines. */
  function wrapText(text, font, size, maxWidth) {
    if (!text) return [];
    var words = String(text).split(/\s+/);
    var lines = [];
    var line = '';

    function pushHardBroken(word) {
      /* word is wider than maxWidth on its own. Break at character boundary. */
      var chunk = '';
      for (var k = 0; k < word.length; k++) {
        var test = chunk + word[k];
        if (font.widthOfTextAtSize(test, size) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = word[k];
        } else {
          chunk = test;
        }
      }
      if (chunk) line = chunk;
    }

    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (!w) continue;
      var trial = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
        line = trial;
      } else if (font.widthOfTextAtSize(w, size) > maxWidth) {
        if (line) { lines.push(line); line = ''; }
        pushHardBroken(w);
      } else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }

  /* Build a default filename for a calculator result. */
  function defaultFilename(calculator, patientName) {
    var slug = calculator.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    var date = new Date().toISOString().slice(0, 10);
    var who = patientName ? '-' + patientName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
    return 'tinyhumanmd-' + slug + who + '-' + date + '.pdf';
  }

  /* Inline, announced error next to the button (repo rule: never alert()). */
  function showInlineError(btn, msg) {
    var el = btn.nextElementSibling;
    if (!el || !el.classList || !el.classList.contains('pdf-inline-error')) {
      el = document.createElement('div');
      el.className = 'pdf-inline-error';
      el.setAttribute('role', 'alert');
      el.style.cssText = 'color:#b91c1c;font-size:.875rem;margin-top:.5rem';
      btn.insertAdjacentElement('afterend', el);
    }
    el.textContent = msg;
  }

  /* Convenience: wire a button to generate + download. specBuilder is a fn
     called at click time, returning the spec object expected by generateCalcPDF. */
  function attach(elOrId, specBuilder) {
    var btn = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!btn) return;
    btn.hidden = false;
    btn.disabled = false;
    btn.onclick = function () {
      var stale = btn.nextElementSibling;
      if (stale && stale.classList && stale.classList.contains('pdf-inline-error')) stale.remove();
      btn.disabled = true;
      var origText = btn.textContent;
      btn.textContent = 'Generating…';
      Promise.resolve()
        .then(function () { return typeof specBuilder === 'function' ? specBuilder() : specBuilder; })
        .then(function (spec) { return generateCalcPDF(spec).then(function (blob) { return { blob: blob, spec: spec }; }); })
        .then(function (res) {
          var name = defaultFilename(res.spec.calculator, res.spec.patient && res.spec.patient.name);
          download(res.blob, name);
          if (window.TinyTrack) window.TinyTrack.event('calc_pdf_download', { calculator: res.spec.calculator });
        })
        .catch(function (err) {
          console.error('PDF generation failed', err);
          showInlineError(btn, 'Could not generate PDF. ' + (err && err.message ? err.message : 'Please try again.'));
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = origText;
        });
    };
  }

  window.TinyPDF = {
    generateCalcPDF: generateCalcPDF,
    download: download,
    stampWatermark: stampWatermark,
    defaultFilename: defaultFilename,
    attach: attach,
    ensurePdfLib: ensurePdfLib
  };
})();
