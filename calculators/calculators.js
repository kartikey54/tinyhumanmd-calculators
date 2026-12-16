/* ================================================================
   TinyHumanMD | /calculators/ page logic

   Renders either a table view (default) or a grid view of all
   calculators in the manifest. Search across name+description+tags+
   source, sort by 4 modes, filter by clicking any tag chip.
   View choice and sort persist in localStorage.
   ================================================================ */
(function () {
  'use strict';

  var CALCS = window.TINYHUMAN_CALCULATORS || [];
  var TAG_FAMILIES = window.TINYHUMAN_TAG_FAMILIES || {};

  /* ── Tag family lookup (which family does a tag belong to?) ─── */
  var TAG_FAMILY_BY_TAG = {};
  Object.keys(TAG_FAMILIES).forEach(function (fam) {
    (TAG_FAMILIES[fam] || []).forEach(function (t) { TAG_FAMILY_BY_TAG[t] = fam; });
  });
  function familyClass(tag) {
    var fam = TAG_FAMILY_BY_TAG[tag];
    return fam ? 'tag-chip-' + fam : 'tag-chip-other';
  }

  /* ── State ──────────────────────────────────────────────────── */
  var STORAGE_KEYS = { view: 'calc.view', sort: 'calc.sort' };
  function safeGet(k, fallback) {
    try { return localStorage.getItem(k) || fallback; } catch (e) { return fallback; }
  }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var state = {
    query: '',
    sort: safeGet(STORAGE_KEYS.sort, 'name-asc'),
    view: safeGet(STORAGE_KEYS.view, 'table'),
    activeTags: [] // multi-tag AND filter
  };

  /* ── Utilities ──────────────────────────────────────────────── */
  function $(s, root) { return (root || document).querySelector(s); }
  function $$(s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    if (text != null) n.textContent = text;
    return n;
  }
  function debounce(fn, ms) {
    var t;
    return function () {
      var ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }
  function normalize(s) {
    if (!s) return '';
    return String(s).toLowerCase()
      .normalize('NFD').replace(/\p{Diacritic}/gu, '');
  }
  function track(name, props) {
    if (!window.TinyTrack || typeof window.TinyTrack.event !== 'function') return;
    try { window.TinyTrack.event(name, props || {}); } catch (e) {}
  }
  function trackSearch() {
    if (!state.query.trim()) return;
    var visible = getFiltered().length;
    if (window.TinyTrack && typeof window.TinyTrack.searchUsed === 'function') {
      try {
        window.TinyTrack.searchUsed(state.query.trim(), visible, {
          surface: 'calculators',
          tags: state.activeTags,
          sort: state.sort
        });
      } catch (e) {}
    }
  }

  /* ── Filtering ──────────────────────────────────────────────── */
  function matchesQuery(c, q) {
    if (!q) return true;
    var hay = normalize(c.name + ' ' + c.description + ' ' + c.tags.join(' ') + ' ' + (c.source && c.source.label || ''));
    return hay.indexOf(q) !== -1;
  }
  function matchesTags(c, activeTags) {
    if (!activeTags.length) return true;
    return activeTags.every(function (t) { return c.tags.indexOf(t) !== -1; });
  }
  function getFiltered() {
    var q = normalize(state.query.trim());
    return CALCS.filter(function (c) {
      return matchesQuery(c, q) && matchesTags(c, state.activeTags);
    });
  }

  /* ── Sorting ────────────────────────────────────────────────── */
  function sortFiltered(list) {
    var copy = list.slice();
    if (state.sort === 'name-asc') copy.sort(function (a, b) { return a.name.localeCompare(b.name); });
    else if (state.sort === 'name-desc') copy.sort(function (a, b) { return b.name.localeCompare(a.name); });
    else if (state.sort === 'recent') copy.sort(function (a, b) {
      // descending by addedOn (newest first), then by name
      if (b.addedOn !== a.addedOn) return b.addedOn.localeCompare(a.addedOn);
      return a.name.localeCompare(b.name);
    });
    else if (state.sort === 'specialty') copy.sort(function (a, b) {
      var sa = (a.tags.find(function (t) { return TAG_FAMILY_BY_TAG[t] === 'specialty'; })) || 'zzz';
      var sb = (b.tags.find(function (t) { return TAG_FAMILY_BY_TAG[t] === 'specialty'; })) || 'zzz';
      if (sa !== sb) return sa.localeCompare(sb);
      return a.name.localeCompare(b.name);
    });
    return copy;
  }

  /* ── Rendering: tag chip ────────────────────────────────────── */
  function renderTagChip(tag, opts) {
    opts = opts || {};
    var btn = el('button', {
      type: 'button',
      class: 'tag-chip ' + familyClass(tag) + (state.activeTags.indexOf(tag) !== -1 ? ' is-active' : ''),
      'data-tag': tag,
      'aria-pressed': state.activeTags.indexOf(tag) !== -1 ? 'true' : 'false',
      'aria-label': 'Filter by ' + tag
    }, tag);
    if (!opts.noClick) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        toggleTag(tag);
      });
    }
    return btn;
  }

  /* ── Rendering: table row ───────────────────────────────────── */
  function renderTableRow(c) {
    var tr = el('tr', { 'data-id': c.id });

    // Calculator column: name (link) + description
    var tdName = el('td', { class: 'calc-cell-name', 'data-label': 'Calculator' });
    var nameLink = el('a', { href: c.href, class: 'calc-name-link', 'data-track': 'calculator_open', 'data-id': c.id }, c.name);
    var desc = el('p', { class: 'calc-desc' }, c.description);
    tdName.appendChild(nameLink);
    tdName.appendChild(desc);

    // Tags column
    var tdTags = el('td', { class: 'calc-cell-tags', 'data-label': 'Tags' });
    var tagWrap = el('div', { class: 'calc-tag-wrap' });
    c.tags.forEach(function (t) { tagWrap.appendChild(renderTagChip(t)); });
    tdTags.appendChild(tagWrap);

    // Source column
    var tdSource = el('td', { class: 'calc-cell-source', 'data-label': 'Source' });
    var srcLink = el('a', {
      href: c.source.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      class: 'calc-source-link'
    }, c.source.label);
    var ext = el('span', { class: 'calc-source-ext', 'aria-hidden': 'true', html: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg>' });
    srcLink.appendChild(ext);
    tdSource.appendChild(srcLink);

    tr.appendChild(tdName);
    tr.appendChild(tdTags);
    tr.appendChild(tdSource);
    return tr;
  }

  /* ── Rendering: grid card ───────────────────────────────────── */
  function renderGridCard(c) {
    var card = el('a', { class: 'calc-card', href: c.href, 'data-track': 'calculator_open', 'data-id': c.id });

    var h = el('h2', null, c.name);
    var p = el('p', null, c.description);

    var tagRow = el('div', { class: 'calc-card-tags' });
    c.tags.forEach(function (t) { tagRow.appendChild(renderTagChip(t)); });

    var cta = el('span', { class: 'calc-card-cta', html: 'Open <span aria-hidden="true">→</span>' });

    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(tagRow);
    card.appendChild(cta);
    return card;
  }

  /* ── Active filters bar ─────────────────────────────────────── */
  function renderActiveFilters() {
    var wrap = $('#calcActiveFilters');
    var chipBox = $('#calcActiveChips');
    chipBox.innerHTML = '';
    if (!state.activeTags.length) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    state.activeTags.forEach(function (tag) {
      var chip = el('button', {
        type: 'button',
        class: 'tag-chip ' + familyClass(tag) + ' is-active calc-active-chip',
        'data-tag': tag,
        'aria-label': 'Remove filter ' + tag
      });
      chip.appendChild(document.createTextNode(tag));
      var x = el('span', { class: 'calc-active-chip-x', 'aria-hidden': 'true', html: '×' });
      chip.appendChild(x);
      chip.addEventListener('click', function () { toggleTag(tag); });
      chipBox.appendChild(chip);
    });
  }

  /* ── Result count ───────────────────────────────────────────── */
  function renderResultCount(visible, total) {
    var p = $('#calcResultCount');
    if (visible === total) p.textContent = total + ' calculator' + (total === 1 ? '' : 's');
    else p.textContent = 'Showing ' + visible + ' of ' + total + ' calculators';
  }

  /* ── Main render ────────────────────────────────────────────── */
  function render() {
    var visible = sortFiltered(getFiltered());
    var tableBody = $('#calcTableBody');
    var grid = $('#calcGrid');
    var tableWrap = $('#calcTableWrap');
    var empty = $('#calcEmpty');

    tableBody.innerHTML = '';
    grid.innerHTML = '';

    if (!visible.length) {
      tableWrap.hidden = true;
      grid.hidden = true;
      empty.hidden = false;
      $('#calcEmptyQuery').textContent = state.query
        ? '"' + state.query + '"'
        : 'the active filters';
    } else {
      empty.hidden = true;
      if (state.view === 'table') {
        tableWrap.hidden = false;
        grid.hidden = true;
        var frag = document.createDocumentFragment();
        visible.forEach(function (c) { frag.appendChild(renderTableRow(c)); });
        tableBody.appendChild(frag);
      } else {
        tableWrap.hidden = true;
        grid.hidden = false;
        var fragG = document.createDocumentFragment();
        visible.forEach(function (c) { fragG.appendChild(renderGridCard(c)); });
        grid.appendChild(fragG);
      }
    }

    renderActiveFilters();
    renderResultCount(visible.length, CALCS.length);
  }

  /* ── State mutations ────────────────────────────────────────── */
  function toggleTag(tag) {
    var i = state.activeTags.indexOf(tag);
    if (i === -1) state.activeTags.push(tag);
    else state.activeTags.splice(i, 1);
    track('calculator_filter_changed', { tag: tag, active_tags: state.activeTags.slice(), query_active: !!state.query.trim() });
    render();
  }
  function setQuery(q) {
    state.query = q;
    var clearBtn = $('#calcSearchClear');
    if (clearBtn) clearBtn.hidden = !q;
    render();
  }
  function setSort(s) {
    state.sort = s;
    safeSet(STORAGE_KEYS.sort, s);
    track('calculator_sort_changed', { sort: s });
    render();
  }
  function setView(v) {
    state.view = v;
    safeSet(STORAGE_KEYS.view, v);
    track('calculator_view_changed', { view: v });
    $$('.calc-view-btn').forEach(function (btn) {
      var active = btn.getAttribute('data-view') === v;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    render();
  }
  function clearAllFilters() {
    state.activeTags = [];
    state.query = '';
    var input = $('#calcSearch');
    if (input) input.value = '';
    var clearBtn = $('#calcSearchClear');
    if (clearBtn) clearBtn.hidden = true;
    render();
  }

  /* ── Wiring ─────────────────────────────────────────────────── */
  function init() {
    if (!CALCS.length) {
      console.warn('[calculators] manifest empty or not loaded');
      return;
    }

    // Search
    var input = $('#calcSearch');
    var debouncedTrack = debounce(trackSearch, 700);
    var debouncedSearch = debounce(function () {
      setQuery(input.value);
      debouncedTrack();
    }, 150);
    input.addEventListener('input', debouncedSearch);

    var clearBtn = $('#calcSearchClear');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      input.value = '';
      input.focus();
      setQuery('');
    });

    // Sort
    var sortSel = $('#calcSort');
    sortSel.value = state.sort;
    sortSel.addEventListener('change', function () { setSort(sortSel.value); });

    // View toggle
    $$('.calc-view-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.getAttribute('data-view')); });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          var btns = $$('.calc-view-btn');
          var idx = btns.indexOf(btn);
          var next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length;
          btns[next].focus();
          setView(btns[next].getAttribute('data-view'));
        }
      });
    });
    // Reflect persisted view
    setView(state.view);

    // Clear all filters (active filters bar + empty state)
    $('#calcClearAll').addEventListener('click', clearAllFilters);
    $('#calcEmptyClear').addEventListener('click', clearAllFilters);
    document.addEventListener('click', function (e) {
      var link = e.target.closest && e.target.closest('[data-track]');
      if (!link) return;
      track(link.getAttribute('data-track'), {
        id: link.getAttribute('data-id') || '',
        href: link.getAttribute('href') || '',
        surface: 'calculators',
        query_active: !!state.query.trim(),
        active_tags: state.activeTags.slice()
      });
    });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
