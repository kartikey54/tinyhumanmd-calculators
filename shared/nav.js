/* ================================================================
   TinyHumanMD | Shared Navigation Component (native primitives)
   Desktop dropdown = <details><summary>…
   Mobile sheet     = <dialog> (.showModal. Free focus trap, scrim, ESC)
   Active state     = aria-current="page" via location.pathname
   Calculator data  = window.TINYHUMAN_CALCULATORS
   ================================================================ */
(function () {
  'use strict';

  /* "Recently used 5". Curated, MDCalc-style. Full list lives at
     /calculators/. Hard-coded so the dropdown stays disciplined even if
     the manifest grows; falls back to first 5 entries if any id is
     missing. */
  var FEATURED_IDS = ['catch-up', 'growth', 'bili', 'ga-calc', 'pecarn'];

  /* Mobile sheet groups. Calculators are partitioned into clinical
     sections with a leading colored dot keyed to the existing
     tag-family palette (see shared/design.css badge-* tokens). Items
     not listed are tucked under "More". */
  var MOBILE_GROUPS = [
    { label: 'Vaccines',    color: 'blue',   ids: ['catch-up'] },
    { label: 'Newborn / NICU', color: 'amber', ids: ['bili', 'ga-calc', 'eos', 'apgar', 'ballard'] },
    { label: 'Growth & vitals', color: 'green', ids: ['growth', 'bp-pediatric', 'mid-parental-height'] },
    { label: 'ED / decision rules', color: 'red', ids: ['pecarn', 'uti', 'strep', 'fluids', 'anaphylaxis', 'asthma-croup', 'coma', 'rdai'] },
    { label: 'Dosing & function', color: 'purple', ids: ['dosing', 'egfr', 'pain-faces'] }
  ];

  /* Open-source build: calculators listed in the shared manifest but not
     included in this repository are hidden from navigation and listings.
     See CHANGES.md for the reason each one is excluded. */
  var EXCLUDED_IDS = ['pain-faces'];
  if (Array.isArray(window.TINYHUMAN_CALCULATORS)) {
    window.TINYHUMAN_CALCULATORS = window.TINYHUMAN_CALCULATORS.filter(function (c) {
      return EXCLUDED_IDS.indexOf(c.id) === -1;
    });
  }

  function calcs() {
    return (window.TINYHUMAN_CALCULATORS || []).map(function (c) {
      return { id: c.id, href: c.href, label: c.name };
    });
  }
  function byId(list) {
    var m = {}; list.forEach(function (c) { m[c.id] = c; }); return m;
  }
  function pathNow() {
    return window.location.pathname.replace(/\/index\.html$/, '/');
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function build() {
    var ph = document.getElementById('tool-nav-placeholder');
    if (!ph) return;
    var all = calcs();
    var lookup = byId(all);
    var featured = FEATURED_IDS.map(function (id) { return lookup[id]; }).filter(Boolean);
    if (featured.length < 5) featured = all.slice(0, 5);
    var here = pathNow();

    var html =
      '<header class="tool-header" role="banner">' +
        '<div class="tool-header-inner container">' +
          '<a href="/" class="tool-logo" aria-label="TinyHumanMD home">' +
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
              '<path d="M12 2L4 6.5V12c0 5 3.4 9.3 8 10.5 4.6-1.2 8-5.5 8-10.5V6.5L12 2z" fill="var(--c-primary)" opacity=".15" stroke="var(--c-primary)" stroke-width="1.5" stroke-linejoin="round"/>' +
              '<path d="M12 8.5v7M8.5 12h7" stroke="var(--c-primary)" stroke-width="2" stroke-linecap="round"/>' +
            '</svg><span>TinyHumanMD</span>' +
          '</a>' +
          '<nav class="tool-nav" aria-label="Main navigation">' +
            '<ul class="tool-nav-list" role="list">' +
              '<li>' +
                '<details class="tool-nav-dd">' +
                  '<summary class="tool-nav-link tool-nav-dd-summary">' +
                    'Calculators' +
                    '<svg class="tool-nav-chev" width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
                      '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
                    '</svg>' +
                  '</summary>' +
                  '<div class="tool-nav-dd-panel" role="menu">' +
                    '<div class="tool-nav-dd-eyebrow">Featured</div>' +
                    featured.map(function (c) {
                      return '<a class="tool-nav-dd-link" role="menuitem" href="' + c.href + '">' + c.label + '</a>';
                    }).join('') +
                    '<div class="tool-nav-dd-divider"></div>' +
                    '<a class="tool-nav-dd-link tool-nav-dd-more" role="menuitem" href="/calculators/">' +
                      'See all calculators <span aria-hidden="true">→</span>' +
                    '</a>' +
                  '</div>' +
                '</details>' +
              '</li>' +
            '</ul>' +
          '</nav>' +
          '<button type="button" class="tool-suggest-btn" id="suggest-addition-btn">Suggest an addition?</button>' +
          '<button type="button" class="tool-mobile-btn" aria-label="Open menu" aria-expanded="false" aria-controls="tool-mobile-dialog">' +
            '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>' +
          '</button>' +
        '</div>' +
      '</header>';

    /* Mobile <dialog>. Free focus trap, ESC, scrim. */
    var groupsHtml = MOBILE_GROUPS.map(function (g) {
      var items = g.ids.map(function (id) { return lookup[id]; }).filter(Boolean);
      if (!items.length) return '';
      return '<section class="tool-mobile-group">' +
        '<h3 class="tool-mobile-group-title"><span class="tool-mobile-dot tool-mobile-dot-' + g.color + '" aria-hidden="true"></span>' + g.label + '</h3>' +
        '<ul role="list">' + items.map(function (c) {
          return '<li><a href="' + c.href + '">' + c.label + '</a></li>';
        }).join('') + '</ul>' +
      '</section>';
    }).join('');

    html +=
      '<dialog id="tool-mobile-dialog" class="tool-mobile-dialog" aria-label="Site navigation">' +
        '<div class="tool-mobile-panel">' +
          '<div class="tool-mobile-head">' +
            '<span class="tool-mobile-brand">TinyHumanMD</span>' +
            '<button type="button" class="tool-mobile-close" aria-label="Close menu">' +
              '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="tool-mobile-section-label">Calculators</div>' +
          groupsHtml +
          '<a class="tool-mobile-seeall" href="/calculators/">See all calculators →</a>' +
          '<button type="button" class="tool-mobile-suggest" id="suggest-addition-mobile-btn">Suggest an addition?</button>' +
        '</div>' +
      '</dialog>';

    var frag = document.createElement('div');
    frag.innerHTML = html;
    var nodes = Array.prototype.slice.call(frag.children);
    nodes.forEach(function (n) { ph.parentNode.insertBefore(n, ph); });
    ph.parentNode.removeChild(ph);

    /* Active state via aria-current. Exact match for "/", prefix match
       elsewhere. The Calculators <summary> is current whenever we're on
       any calc page (manifest hrefs include legacy /catch-up/ etc). */
    var calcHrefs = all.map(function (c) { return c.href; });
    document.querySelectorAll('.tool-nav-link, .tool-mobile-primary, .tool-mobile-group a').forEach(function (a) {
      var h = a.getAttribute('href'); if (!h) return;
      if (h === '/' ? here === '/' : (here === h || here.indexOf(h) === 0)) {
        a.setAttribute('aria-current', 'page');
      }
    });
    var onCalc = here.indexOf('/calculators/') === 0 ||
      calcHrefs.some(function (h) { return here === h || here.indexOf(h) === 0; });
    if (onCalc) {
      var sum = document.querySelector('.tool-nav-dd-summary');
      if (sum) sum.setAttribute('aria-current', 'page');
    }

    /* --- Wire up: dropdown click-outside + ESC --- */
    var dd = document.querySelector('.tool-nav-dd');
    if (dd) {
      document.addEventListener('click', function (e) {
        if (dd.open && !dd.contains(e.target)) dd.open = false;
      });
      dd.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && dd.open) {
          dd.open = false;
          dd.querySelector('summary').focus();
        }
      });
    }

    /* --- Mobile dialog --- */
    var dlg = document.getElementById('tool-mobile-dialog');
    var openBtn = document.querySelector('.tool-mobile-btn');
    var closeBtn = document.querySelector('.tool-mobile-close');
    function openSheet() {
      if (!dlg) return;
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
      openBtn.setAttribute('aria-expanded', 'true');
      /* Move focus to a sensible first target so the dialog itself
         doesn't draw a UA :focus-visible ring on a transparent box. */
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }
    function closeSheet() {
      if (!dlg) return;
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      else dlg.removeAttribute('open');
      openBtn.setAttribute('aria-expanded', 'false');
      openBtn.focus();
    }
    if (openBtn) openBtn.addEventListener('click', openSheet);
    if (closeBtn) closeBtn.addEventListener('click', closeSheet);
    /* Backdrop click closes (the dialog itself receives clicks on its
       ::backdrop pseudo-element. They target the dialog node). */
    if (dlg) dlg.addEventListener('click', function (e) {
      if (e.target === dlg) closeSheet();
    });
    /* Auto-close after navigation tap inside the sheet. */
    if (dlg) dlg.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a');
      if (a && dlg.contains(a)) closeSheet();
    });

    /* --- Suggest button ---
       Open-source build: suggestions go to the project's GitHub issue
       tracker. The hosted site's feedback modal (same-origin /api/feedback
       endpoint, Turnstile, analytics) is not part of this repository. */
    var SUGGEST_URL = 'https://github.com/kartikey54/tinyhumanmd-calculators/issues/new';
    function openSurvey(source) {
      window.open(SUGGEST_URL, '_blank', 'noopener');
    }
    /* Expose so per-page CTAs (e.g., the /calculators/ footnote) can
       trigger the same modal without going through the header button. */
    window.TinyHumanSuggest = { open: openSurvey };

    function wireSuggest(btn, loc, alsoClose) {
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (window.TinyTrack) window.TinyTrack.event('suggest_addition_click', { location: loc });
        if (alsoClose) closeSheet();
        openSurvey(loc);
      });
    }
    wireSuggest(document.getElementById('suggest-addition-btn'), 'header', false);
    wireSuggest(document.getElementById('suggest-addition-mobile-btn'), 'mobile_menu', true);
  }

  function loadToolkit() {
    if (window.TinyTools || document.querySelector('script[data-tiny-toolkit]')) return;
    var s = document.createElement('script');
    s.src = '/shared/toolkit.js';
    s.defer = true;
    s.setAttribute('data-tiny-toolkit', '1');
    document.head.appendChild(s);
  }

  /* WCAG 2.4.1 Bypass Blocks. The skip link targets <main id="main-content">,
     which is not focusable, so activating it scrolls the viewport but leaves
     focus in the header — the next Tab drops the user straight back into the
     nav and the skip is cosmetic. <main> lives in each of the 53 page files,
     so set the attribute at runtime here (nav.js is the one script every
     page loads) instead of editing 53 templates. */
  function prepareSkipTarget() {
    var main = document.getElementById('main-content');
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  }

  /* Clinical review byline, fed by data/clinical-review.json (site owner
     fills it in; empty `name` is the shipped default). Two independent
     render targets share one fetch:
       - the per-page footer (hard-coded per page: 50 <footer class="tool-footer">
         templates plus the homepage's <footer class="footer">, hooked at
         runtime the same way prepareSkipTarget() above hooks <main> instead
         of editing every template) — appends nothing when name is empty,
         so an unreviewed site never implies review;
       - #clinical-review-slot on /about/, which always renders something
         (a fuller reviewer card when name is present, otherwise a neutral
         "pending" sentence — /about/ is user-facing prose, so it can't
         just go silent the way a byline can).
     Network-first: a plain fetch with {cache:'no-cache'} so an edit to
     the JSON shows up without waiting on the service worker's own
     network-first handling for /data/*.json (sw.js). */
  function renderClinicalReview() {
    var footerHost = document.querySelector('.tool-footer-inner') ||
                      document.querySelector('.tool-footer .container') ||
                      document.querySelector('.footer-inner');
    var aboutSlot = document.getElementById('clinical-review-slot');
    if (!footerHost && !aboutSlot) return;

    var PENDING_TEXT = 'Clinical review: pending. All tools cite their primary guideline inline.';

    function renderAboutPending() {
      if (aboutSlot) aboutSlot.textContent = PENDING_TEXT;
    }

    /* Only a non-empty reviewed_on that parses as a real date is ever
       rendered; an unparseable string (bad data-entry, "banana", etc.)
       is suppressed rather than printed verbatim as a currency claim. */
    function safeReviewedOn(raw) {
      if (!raw || typeof raw !== 'string') return '';
      return isNaN(Date.parse(raw)) ? '' : raw;
    }

    /* textContent / createElement throughout, never innerHTML with fetched
       data: zero XSS surface for the text nodes. The href is the one place
       fetched data reaches an attribute, so it is scheme-checked here too:
       only http(s)/mailto are ever assigned, else the name renders as plain
       text (same fallback as the no-url case) — blocks a javascript: URL in
       the JSON from executing when a site owner (or a compromised deploy)
       edits data/clinical-review.json. */
    function reviewerLink(name, url) {
      if (!url || !/^(https?:|mailto:)/i.test(url)) return document.createTextNode(name);
      var a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      a.textContent = name;
      return a;
    }

    fetch('/data/clinical-review.json', { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var hasName = !!(d && typeof d.name === 'string' && d.name.trim());

        if (!hasName) {
          renderAboutPending();
          return; /* footer: no DOM change when unreviewed */
        }

        var reviewedOn = d ? safeReviewedOn(d.reviewed_on) : '';

        if (footerHost) {
          var p = document.createElement('p');
          p.className = 'footer-clinical-review';
          p.appendChild(document.createTextNode('Clinical review: '));
          p.appendChild(reviewerLink(d.name, d.profile_url));
          var rest = (d.credentials ? ', ' + d.credentials : '') +
            (d.affiliation ? ' (' + d.affiliation + ')' : '') +
            (reviewedOn ? ', reviewed ' + reviewedOn : '');
          if (rest) p.appendChild(document.createTextNode(rest));
          /* Insert before the legal links so the disclaimer literal
             (AGENTS.md footer requirement) stays last. */
          var legal = footerHost.querySelector('.footer-legal-links');
          if (legal) footerHost.insertBefore(p, legal); else footerHost.appendChild(p);
        }

        if (aboutSlot) {
          var card = document.createElement('div');
          card.className = 'clinical-review-card';

          var p1 = document.createElement('p');
          var strong = document.createElement('strong');
          strong.appendChild(document.createTextNode('Reviewed by '));
          strong.appendChild(reviewerLink(d.name, d.profile_url));
          strong.appendChild(document.createTextNode(
            (d.credentials ? ', ' + d.credentials : '') +
            (d.affiliation ? ' (' + d.affiliation + ')' : '')
          ));
          p1.appendChild(strong);
          card.appendChild(p1);

          if (reviewedOn || d.scope) {
            var p2 = document.createElement('p');
            p2.textContent = (reviewedOn ? 'Last reviewed ' + reviewedOn : '') +
              (reviewedOn && d.scope ? ' · ' : '') + (d.scope || '');
            card.appendChild(p2);
          }

          aboutSlot.appendChild(card);
        }
      })
      .catch(renderAboutPending); /* offline or missing file: footer stays
                                     untouched, about/ falls back to the
                                     neutral sentence rather than going blank */
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      build();
      prepareSkipTarget();
      renderClinicalReview();
      loadToolkit();
    });
  } else {
    build();
    prepareSkipTarget();
    renderClinicalReview();
    loadToolkit();
  }
})();
