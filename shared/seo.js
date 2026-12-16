/* ================================================================
   TinyHumanMD | SEO Helpers
   FAQ accordion toggle + cross-link rendering
   ================================================================ */
(function () {
  'use strict';

  /* FAQ accordion: wire `aria-expanded` + `aria-controls` on each
     `.faq-question` button so screen-reader users hear the open/closed
     state. We do this once on load (covers any FAQ pattern in the HTML
     authored without ARIA) and again on each toggle. */
  function wireFaq() {
    var items = document.querySelectorAll('.faq-item');
    items.forEach(function (item, i) {
      var btn = item.querySelector('.faq-question');
      var ans = item.querySelector('.faq-answer');
      if (!btn || !ans) return;
      btn.setAttribute('type', btn.getAttribute('type') || 'button');
      if (!ans.id) ans.id = 'faq-answer-' + (i + 1);
      btn.setAttribute('aria-controls', ans.id);
      var isOpen = item.classList.contains('is-open');
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireFaq);
  } else {
    wireFaq();
  }

  /* FAQ accordion toggle */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.faq-question');
    if (!btn) return;
    var item = btn.closest('.faq-item');
    if (!item) return;
    var open = item.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  /* Render related tools block */
  var TOOLS = [
    { href: '/', title: 'Immunization Schedule', desc: 'AAP-first child and adolescent schedule, birth to 18 years' },
    { href: '/growth/', title: 'Growth Charts', desc: 'WHO, CDC & Fenton percentile calculator' },
    { href: '/bili/', title: 'Bilirubin Calculator', desc: 'AAP 2022 phototherapy thresholds' },
    { href: '/ga-calc/', title: 'Gestational Age', desc: 'GA, corrected age & due date calculator' },
    { href: '/catch-up/', title: 'Catch-Up Vaccines', desc: 'AAP-endorsed catch-up framework and dose guidance' },
    { href: '/dosing/', title: 'Dosing Calculator', desc: 'Weight-based pediatric drug doses' }
  ];

  /* Guide ↔ calculator pairing. /guides/ had zero inbound links before
     2026-09-04; every tool page now surfaces the guides hub, and the four
     paired pages cross-link directly in both directions. */
  var GUIDES_HUB = {
    href: '/guides/',
    title: 'Clinical Guides',
    desc: 'Guideline-cited explainers that pair with these tools'
  };
  var GUIDE_CARDS = {
    '/guides/catch-up-immunization/': {
      href: '/guides/catch-up-immunization/',
      title: 'Guide: Catch-Up Immunization',
      desc: 'Why series never restart and how minimum intervals work'
    },
    '/guides/pediatric-growth-charts/': {
      href: '/guides/pediatric-growth-charts/',
      title: 'Guide: Pediatric Growth Charts',
      desc: 'WHO vs CDC vs Fenton, percentiles and corrected age'
    },
    '/guides/neonatal-bilirubin/': {
      href: '/guides/neonatal-bilirubin/',
      title: 'Guide: Newborn Jaundice & Bilirubin',
      desc: 'AAP 2022 hour-specific thresholds and follow-up'
    },
    '/guides/pediatric-calculators/': {
      href: '/guides/pediatric-calculators/',
      title: 'Guide: Which Calculator When',
      desc: 'Every calculator with its population limits and guideline'
    }
  };
  /* calculator path -> its guide */
  var GUIDE_FOR = {
    '/catch-up/': '/guides/catch-up-immunization/',
    '/growth/': '/guides/pediatric-growth-charts/',
    '/bili/': '/guides/neonatal-bilirubin/',
    '/calculators/': '/guides/pediatric-calculators/'
  };
  /* guide path -> its calculator (mirror of GUIDE_FOR) */
  var CALC_FOR = {};
  Object.keys(GUIDE_FOR).forEach(function (calc) { CALC_FOR[GUIDE_FOR[calc]] = calc; });

  /* Screener topical clusters: related screeners beat the generic tool list
     on these pages. Keys/entries are /forms/screeners/<slug>/ paths. */
  var SCREENERS = {
    'phq-2':  { title: 'PHQ-2 Depression Screen', desc: '2-item ultra-brief first-step depression screen' },
    'phq-9':  { title: 'PHQ-9 Depression Screen', desc: '9-item depression severity, auto-scored' },
    'gad-7':  { title: 'GAD-7 Anxiety Screen', desc: '7-item anxiety severity, auto-scored' },
    'epds':   { title: 'EPDS Postnatal Depression', desc: 'Edinburgh scale for pregnancy & postpartum' },
    'gds-15': { title: 'GDS-15 Geriatric Depression', desc: '15-item yes/no screen for older adults' },
    'pss-10': { title: 'PSS-10 Perceived Stress', desc: '10-item perceived stress scale' },
    'audit':  { title: 'AUDIT Alcohol Screen', desc: 'WHO 10-item alcohol use disorders test' },
    'audit-c':{ title: 'AUDIT-C Brief Alcohol Screen', desc: '3-item brief alcohol screen' },
    'cage':   { title: 'CAGE Questionnaire', desc: '4-question lifetime alcohol screen' },
    'dast-10':{ title: 'DAST-10 Drug Screen', desc: '10-item drug abuse screening test' },
    'ess':    { title: 'Epworth Sleepiness Scale', desc: '8-situation daytime sleepiness score' },
    'isi':    { title: 'Insomnia Severity Index', desc: '7-item insomnia severity, auto-scored' },
    'stop-bang': { title: 'STOP-BANG OSA Screen', desc: '8-item obstructive sleep apnea risk' },
    'mmrc':   { title: 'mMRC Dyspnea Scale', desc: 'Grade 0-4 functional breathlessness' },
    'midas':  { title: 'MIDAS Migraine Disability', desc: 'Headache disability over 3 months' },
    'm-chat-r': { title: 'M-CHAT-R Autism Screen', desc: 'Toddler autism screen, 16-30 months' },
    'vanderbilt-parent':  { title: 'Vanderbilt ADHD (Parent)', desc: 'NICHQ parent rating, ages 6-12' },
    'vanderbilt-teacher': { title: 'Vanderbilt ADHD (Teacher)', desc: 'NICHQ teacher rating, ages 6-12' }
  };
  var CLUSTERS = {
    'phq-2':  ['phq-9', 'gad-7', 'epds'],
    'phq-9':  ['phq-2', 'gad-7', 'gds-15', 'epds'],
    'gad-7':  ['phq-9', 'phq-2', 'pss-10'],
    'epds':   ['phq-9', 'gad-7'],
    'gds-15': ['phq-9', 'gad-7'],
    'pss-10': ['phq-9', 'gad-7', 'isi'],
    'audit':  ['audit-c', 'cage', 'dast-10'],
    'audit-c':['audit', 'cage', 'dast-10'],
    'cage':   ['audit', 'audit-c', 'dast-10'],
    'dast-10':['audit', 'cage'],
    'ess':    ['isi', 'stop-bang'],
    'isi':    ['ess', 'stop-bang', 'pss-10'],
    'stop-bang': ['ess', 'isi', 'mmrc'],
    'mmrc':   ['stop-bang', 'ess'],
    'midas':  ['pss-10', 'isi'],
    'm-chat-r': ['vanderbilt-parent', 'vanderbilt-teacher'],
    'vanderbilt-parent':  ['vanderbilt-teacher', 'm-chat-r'],
    'vanderbilt-teacher': ['vanderbilt-parent', 'm-chat-r']
  };

  var placeholder = document.getElementById('related-tools-placeholder');
  if (placeholder) {
    var currentPath = window.location.pathname.replace(/\/index\.html$/, '/');
    var screenerMatch = currentPath.match(/^\/forms\/screeners\/([^/]+)\/$/);
    var others;
    if (screenerMatch && CLUSTERS[screenerMatch[1]]) {
      others = CLUSTERS[screenerMatch[1]].map(function (slug) {
        var s = SCREENERS[slug];
        return { href: '/forms/screeners/' + slug + '/', title: s.title, desc: s.desc };
      });
      others.push({ href: '/forms/', title: 'All Forms & Screeners', desc: 'Browse the full forms and screener library' });
    } else {
      others = TOOLS.filter(function (t) {
        return t.href !== currentPath;
      });
      /* On a guide page, lead with the calculator it pairs with. */
      var pairedCalc = CALC_FOR[currentPath];
      if (pairedCalc) {
        var calcCard = TOOLS.filter(function (t) { return t.href === pairedCalc; })[0];
        if (calcCard) {
          others = [calcCard].concat(others.filter(function (t) { return t.href !== pairedCalc; }));
        }
      }
      /* On a calculator that has a guide, lead with that guide. */
      var pairedGuide = GUIDE_CARDS[GUIDE_FOR[currentPath]];
      if (pairedGuide) others = [pairedGuide].concat(others);
      /* Everything else gets the guides hub, so /guides/ is reachable from
         every tool page. */
      if (!pairedGuide && currentPath.indexOf('/guides/') !== 0) others.push(GUIDES_HUB);
    }
    var html = '<section class="related-tools container"><h2>More Pediatric Tools</h2><div class="tools-grid">';
    others.forEach(function (t) {
      html += '<a href="' + t.href + '" class="tool-link-card"><h3>' + t.title + '</h3><p>' + t.desc + '</p></a>';
    });
    html += '</div></section>';
    placeholder.innerHTML = html;
  }
})();
