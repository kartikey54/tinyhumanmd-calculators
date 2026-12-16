/* ================================================================
   TinyHumanMD | Gestational Age Calculator
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var MS_PER_DAY = 86400000;

  /* Local calendar date. toISOString() is UTC, so from ~20:00 EDT onward it
     returns tomorrow, which silently shifted every age and interval by a day.
     Back-ported from catch-up/catch-up.js. */
  function localTodayISO() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /* Same reason in reverse: a Date built from local midnight must be written
     back with a LOCAL formatter. toISOString() rolled the derived EDD back a
     day in every UTC+ timezone, so the field and the result card disagreed. */
  function toLocalISO(d) {
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /* Set current date default */
  $('#currentDate').value = localTodayISO();

  var INPUT_SELECTORS = ['#lmp', '#edd', '#birthDate', '#gaWeeks', '#gaDays', '#currentDate'];
  /* Fields the calculator filled in itself. A derived value is not user input:
     without this flag the second Calculate saw a non-empty #edd and kept the
     first pass's due date after the LMP had changed. */
  var DERIVED_SELECTORS = ['#lmp', '#edd', '#gaWeeks', '#gaDays'];

  function userValue(sel) {
    var el = $(sel);
    if (!el) return '';
    return el.dataset.derived === '1' ? '' : el.value;
  }
  function setDerived(sel, value) {
    var el = $(sel);
    if (!el) return;
    el.value = value;
    el.dataset.derived = '1';
  }
  function clearDerivedFlags() {
    DERIVED_SELECTORS.forEach(function (sel) {
      var el = $(sel);
      if (el) delete el.dataset.derived;
    });
  }

  /* Inline validation, per AGENTS.md ("Errors must be inline, never alert()"). */
  function showError(msg) {
    var el = $('#calcError');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* Any input change after a result invalidates it. The previous answer stays
     on screen (clinicians read it while retyping) but is clearly marked stale
     so nobody reads a due date derived from an LMP that is no longer entered. */
  function markStale(on) {
    var card = $('#resultsCard');
    if (!card || card.style.display === 'none') return;
    card.classList.toggle('is-stale', !!on);
    var notice = $('#staleNotice');
    if (notice) notice.hidden = !on;
  }

  /* ── Date helpers ─────────────────────────────────────────── */
  function daysBetween(d1, d2) {
    return Math.round((d2.getTime() - d1.getTime()) / MS_PER_DAY);
  }

  function addDays(date, days) {
    var d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
  }

  function formatDate(d) {
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function formatWeeksDays(totalDays) {
    var weeks = Math.floor(totalDays / 7);
    var days = totalDays % 7;
    return weeks + 'w ' + days + 'd';
  }

  function formatAge(totalDays) {
    if (totalDays < 0) return 'Not yet born';
    if (totalDays < 28) return totalDays + ' days';
    if (totalDays < 365) {
      var months = Math.floor(totalDays / 30.44);
      var remDays = Math.round(totalDays - months * 30.44);
      return months + ' month' + (months !== 1 ? 's' : '') + ', ' + remDays + ' day' + (remDays !== 1 ? 's' : '');
    }
    var years = Math.floor(totalDays / 365.25);
    var remMonths = Math.floor((totalDays - years * 365.25) / 30.44);
    return years + ' year' + (years !== 1 ? 's' : '') + ', ' + remMonths + ' month' + (remMonths !== 1 ? 's' : '');
  }

  /* ── Calculate ───────────────────────────────────────────── */
  /* Population gates. Bounds are the page's own input min/max (index.html
     #gaWeeks min=22 max=42, #gaDays min=0 max=6); HTML min/max alone does not
     stop a pasted value, so they are re-checked here per AGENTS.md. */
  var GA_WEEKS_MIN = 22, GA_WEEKS_MAX = 42, GA_DAYS_MAX = 6;

  function calculate() {
    var lmpVal = userValue('#lmp');
    var eddVal = userValue('#edd');
    var birthVal = $('#birthDate').value;
    var gaWeeksRaw = userValue('#gaWeeks');
    var gaWeeksVal = parseInt(gaWeeksRaw, 10);
    /* Days only mean anything alongside a user-entered week count. */
    var gaDaysVal = gaWeeksRaw !== '' ? (parseInt($('#gaDays').value, 10) || 0) : 0;
    var currentVal = $('#currentDate').value;

    if (gaWeeksRaw !== '') {
      if (isNaN(gaWeeksVal) || gaWeeksVal < GA_WEEKS_MIN || gaWeeksVal > GA_WEEKS_MAX) {
        showError('Gestational age at birth must be between ' + GA_WEEKS_MIN + ' and ' +
          GA_WEEKS_MAX + ' weeks.');
        return;
      }
      if (gaDaysVal < 0 || gaDaysVal > GA_DAYS_MAX) {
        showError('Gestational age days must be between 0 and ' + GA_DAYS_MAX + '.');
        return;
      }
    }

    clearDerivedFlags();

    var lmp = lmpVal ? new Date(lmpVal + 'T00:00:00') : null;
    var edd = eddVal ? new Date(eddVal + 'T00:00:00') : null;
    var birth = birthVal ? new Date(birthVal + 'T00:00:00') : null;
    var gaAtBirthDays = !isNaN(gaWeeksVal) ? gaWeeksVal * 7 + gaDaysVal : null;
    var current = currentVal ? new Date(currentVal + 'T00:00:00') : new Date();

    /* Derive missing values */
    /* LMP -> EDD: EDD = LMP + 280 days */
    if (lmp && !edd) {
      edd = addDays(lmp, 280);
      setDerived('#edd', toLocalISO(edd));
    }
    /* EDD -> LMP: LMP = EDD - 280 days */
    if (edd && !lmp) {
      lmp = addDays(edd, -280);
      setDerived('#lmp', toLocalISO(lmp));
    }
    /* GA at birth + birth date -> LMP */
    if (gaAtBirthDays && birth && !lmp) {
      lmp = addDays(birth, -gaAtBirthDays);
      edd = addDays(lmp, 280);
      setDerived('#lmp', toLocalISO(lmp));
      setDerived('#edd', toLocalISO(edd));
    }
    /* LMP + birth date -> GA at birth */
    if (lmp && birth && !gaAtBirthDays) {
      gaAtBirthDays = daysBetween(lmp, birth);
      var w = Math.floor(gaAtBirthDays / 7);
      var d = gaAtBirthDays % 7;
      setDerived('#gaWeeks', String(w));
      setDerived('#gaDays', String(d));
    }

    if (!lmp && !edd && !birth) {
      showError('Enter at least one date (LMP, EDD, or birth date with GA at birth).');
      return;
    }

    showError('');

    /* Build results */
    var results = [];
    var extraRows = [];

    if (lmp) {
      extraRows.push({ label: 'LMP', value: formatDate(lmp) });
    }
    if (edd) {
      extraRows.push({ label: 'Estimated Due Date', value: formatDate(edd) });
    }

    /* Current GA (if not yet born or at birth) */
    if (lmp) {
      var currentGaDays = daysBetween(lmp, current);
      if (currentGaDays >= 0) {
        results.push({ label: 'Current GA', value: formatWeeksDays(currentGaDays) });
        var trimester = currentGaDays < 98 ? '1st' : currentGaDays < 196 ? '2nd' : '3rd';
        extraRows.push({ label: 'Trimester', value: trimester + ' trimester' });
        if (edd) {
          var daysToEdd = daysBetween(current, edd);
          extraRows.push({ label: 'Days to EDD', value: daysToEdd > 0 ? daysToEdd + ' days'
            : daysToEdd === 0 ? 'Due today'
            : 'Past due by ' + Math.abs(daysToEdd) + ' days' });
        }
      }
    }

    /* GA at birth */
    if (gaAtBirthDays) {
      results.push({ label: 'GA at Birth', value: formatWeeksDays(gaAtBirthDays) });
      var termStatus = gaAtBirthDays < 259 ? 'Preterm' : gaAtBirthDays < 273 ? 'Early term' : gaAtBirthDays < 287 ? 'Full term' : gaAtBirthDays < 294 ? 'Late term' : 'Post-term';
      extraRows.push({ label: 'Term Status', value: termStatus });
    }

    /* Chronological age */
    if (birth) {
      var chronDays = daysBetween(birth, current);
      /* A birth date after the current date used to render a results card with
         zero tiles; formatAge() already has the wording for it. */
      results.push({ label: 'Chronological Age', value: formatAge(chronDays) });
      extraRows.push({ label: 'Date of Birth', value: formatDate(birth) });

      /* Corrected age (if preterm) */
      if (gaAtBirthDays && gaAtBirthDays < 259) { /* < 37 weeks */
        var correctionDays = 280 - gaAtBirthDays;
        var correctedDays = chronDays - correctionDays;
        if (correctedDays >= 0) {
          results.push({ label: 'Corrected Age', value: formatAge(correctedDays) });
        } else {
          results.push({ label: 'Corrected Age', value: 'Not yet at term equivalent' });
        }
        extraRows.push({ label: 'Prematurity Correction', value: formatWeeksDays(correctionDays) });

        /* When to stop correcting */
        var stopCorrecting24m = addDays(birth, Math.round(24 * 30.44) + correctionDays);
        extraRows.push({ label: 'Stop Correcting At', value: formatDate(stopCorrecting24m) + ' (24 months corrected)' });
      }
    }

    if (window.TinyTrack) window.TinyTrack.calcUsed('ga-calc', { hasPreterm: !!gaAtBirthDays && gaAtBirthDays < 259 });
    displayResults(results, extraRows);
  }

  function displayResults(results, extraRows) {
    var card = $('#resultsCard');
    var wasHidden = card.style.display === 'none';
    card.style.display = '';
    markStale(false);
    var grid = $('#resultsGrid');
    grid.innerHTML = results.map(function (r) {
      return '<div class="result-item">' +
        '<div class="result-value" style="font-size:var(--text-xl)">' + r.value + '</div>' +
        '<div class="result-label">' + r.label + '</div>' +
      '</div>';
    }).join('');

    var extra = $('#extraInfo');
    extra.innerHTML = extraRows.map(function (r) {
      return '<div class="info-row"><span class="info-label">' + r.label + '</span><span class="info-value">' + r.value + '</span></div>';
    }).join('');

    /* Copy button */
    var copyText = results.map(function (r) { return r.label + ': ' + r.value; }).join('\n') +
      '\n' + extraRows.map(function (r) { return r.label + ': ' + r.value; }).join('\n');
    extra.innerHTML += '<button class="copy-btn" id="copyBtn">Copy to clipboard</button>';
    $('#copyBtn').addEventListener('click', function () {
      navigator.clipboard.writeText(copyText).then(function () {
        $('#copyBtn').textContent = 'Copied!';
        setTimeout(function () { $('#copyBtn').textContent = 'Copy to clipboard'; }, 2000);
      });
    });

    /* PDF download */
    if (window.TinyPDF) {
      window.TinyPDF.attach('downloadPdfBtn', function () {
        return {
          calculator: 'Gestational Age Calculator',
          guideline: 'ACOG dating · AAP corrected-age conventions',
          inputs: extraRows.map(function (r) { return { label: r.label, value: r.value }; }),
          outputs: results.map(function (r) { return { label: r.label, value: r.value }; }),
          references: [
            'ACOG Committee Opinion No. 700: Methods for Estimating the Due Date. Obstet Gynecol. 2017;129(5):e150-e154.',
            'AAP. Age terminology during the perinatal period. Pediatrics. 2004;114(5):1362-1364.'
          ]
        };
      });
    }

    /* Results render below the fold on a laptop, so nothing visibly happened
       after Calculate. Move focus + viewport to them the first time. */
    if (wasHidden) {
      var heading = card.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ── Events ──────────────────────────────────────────────── */
  function init() {
    $('#calcBtn').addEventListener('click', calculate);
    $('#clearBtn').addEventListener('click', function () {
      ['#lmp','#edd','#birthDate','#gaWeeks','#gaDays'].forEach(function (s) { $(s).value = ''; });
      clearDerivedFlags();
      $('#currentDate').value = localTodayISO();
      showError('');
      markStale(false);
      $('#resultsCard').style.display = 'none';
    });

    INPUT_SELECTORS.forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      /* Typing in a field the tool derived makes it user input again. */
      var onEdit = function () { delete el.dataset.derived; markStale(true); };
      el.addEventListener('input', onEdit);
      el.addEventListener('change', onEdit);
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); calculate(); }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
