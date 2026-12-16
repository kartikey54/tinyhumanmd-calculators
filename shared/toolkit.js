  /* TinyHumanMD shared bedside utilities.
   Local-only recent tools, URL state sharing, print packet metadata,
   and PWA install affordances. */
(function () {
  'use strict';

  var FAV_KEY = 'thmd:favorites:v1';
  var RECENT_KEY = 'thmd:recent:v1';
  var MAX_RECENT = 8;
  var paletteItems = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function nowIso() { return new Date().toISOString(); }
  function path() { return location.pathname.replace(/\/index\.html$/, '/'); }
  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function calculators() {
    return (window.TINYHUMAN_CALCULATORS || []).map(function (c) {
      return {
        id: 'calculator:' + c.id,
        kind: 'calculator',
        title: c.name,
        description: c.description || '',
        url: c.href,
        tags: c.tags || []
      };
    });
  }
  function titleFallback() {
    var h1 = $('h1');
    return (h1 && h1.textContent.trim()) || document.title.replace(/\s*\|\s*TinyHumanMD.*$/i, '').trim() || 'TinyHumanMD';
  }
  function currentTool() {
    var here = path();
    var calc = calculators().find(function (c) {
      return here === c.url || here.indexOf(c.url) === 0;
    });
    if (calc) return calc;
    if (here.indexOf('/forms/screeners/') === 0) {
      var slug = here.split('/').filter(Boolean).pop() || 'screener';
      return { id: 'screener:' + slug, kind: 'screener', title: titleFallback(), url: here, tags: ['Screener'] };
    }
    if (here === '/search/') return { id: 'page:search', kind: 'search', title: 'Search', url: here, tags: ['Search'] };
    if (here === '/forms/') return { id: 'page:forms', kind: 'forms', title: 'Forms', url: here, tags: ['Forms'] };
    if (here === '/calculators/') return { id: 'page:calculators', kind: 'calculators', title: 'Calculators', url: here, tags: ['Calculators'] };
    return null;
  }
  function normalizeItem(item) {
    if (!item || !item.id || !item.url) return null;
    return {
      id: String(item.id),
      kind: String(item.kind || 'tool'),
      title: String(item.title || item.id),
      description: String(item.description || ''),
      url: String(item.url),
      tags: item.tags || [],
      updatedAt: nowIso()
    };
  }
  function favorites() { return readJson(FAV_KEY, []); }
  function recent() { return readJson(RECENT_KEY, []); }
  function isFavorite(id) { return favorites().some(function (x) { return x.id === id; }); }
  function toggleFavorite(item) {
    item = normalizeItem(item);
    if (!item) return false;
    var favs = favorites();
    var exists = favs.some(function (x) { return x.id === item.id; });
    if (exists) favs = favs.filter(function (x) { return x.id !== item.id; });
    else favs.unshift(item);
    writeJson(FAV_KEY, favs.slice(0, 40));
    notify();
    return !exists;
  }
  function record(item) {
    item = normalizeItem(item);
    if (!item) return;
    var list = recent().filter(function (x) { return x.id !== item.id; });
    list.unshift(item);
    writeJson(RECENT_KEY, list.slice(0, MAX_RECENT));
    notify();
  }
  function notify() {
    try { window.dispatchEvent(new CustomEvent('tinytoolschange')); } catch (e) {}
  }
  function skipStateControl(el) {
    if (!el || el.disabled) return true;
    var key = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.autocomplete || '')).toLowerCase();
    if (/(name|patient|dob|birth|email|phone|mrn|address|token|password|csrf)/.test(key)) return true;
    if (el.type && /^(hidden|password|file|submit|button|reset|search)$/i.test(el.type)) return true;
    if (!el.name && !el.id) return true;
    return false;
  }
  function controlKey(el) { return el.name || el.id; }
  function collectState() {
    var state = {};
    $all('main input, main select, main textarea').forEach(function (el) {
      if (skipStateControl(el)) return;
      var key = controlKey(el);
      if (el.type === 'radio') {
        if (el.checked) state[key] = el.value;
        return;
      }
      if (el.type === 'checkbox') {
        if (!state[key]) state[key] = [];
        if (el.checked) state[key].push(el.value || 'on');
        return;
      }
      if (el.value !== '') state[key] = el.value;
    });
    return state;
  }
  function encodeState(obj) {
    var json = JSON.stringify(obj || {});
    return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function decodeState(token) {
    try {
      var b64 = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) { return null; }
  }
  function applyState(obj) {
    if (!obj || typeof obj !== 'object') return;
    $all('main input, main select, main textarea').forEach(function (el) {
      if (skipStateControl(el)) return;
      var key = controlKey(el);
      if (!Object.prototype.hasOwnProperty.call(obj, key)) return;
      var val = obj[key];
      if (el.type === 'radio') el.checked = String(el.value) === String(val);
      else if (el.type === 'checkbox') el.checked = Array.isArray(val) && val.map(String).indexOf(String(el.value || 'on')) !== -1;
      else el.value = val;
      try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e1) {}
      try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e2) {}
    });
  }
  function stateUrl() {
    var u = new URL(location.href);
    var state = collectState();
    if (Object.keys(state).length) u.searchParams.set('state', encodeState(state));
    else u.searchParams.delete('state');
    return u.toString();
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return Promise.resolve();
  }
  function flash(btn, text) {
    if (!btn) return;
    var old = btn.textContent;
    btn.textContent = text;
    setTimeout(function () { btn.textContent = old; }, 1200);
  }
  function printMeta() {
    if ($('.print-packet-meta')) return;
    var main = $('main');
    if (!main) return;
    var box = document.createElement('div');
    box.className = 'print-packet-meta';
    box.innerHTML = '<strong>TinyHumanMD clinical packet</strong><br>' +
      '<span>' + titleFallback() + '</span><br>' +
      '<span>Generated ' + new Date().toLocaleString() + '</span><br>' +
      '<span>' + location.origin + path() + '</span><br>' +
      '<span>For clinical decision support only. Not a substitute for clinical judgment.</span>';
    main.insertBefore(box, main.firstChild);
  }
  function makeBtn(cls, label, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    if (title) b.title = title;
    return b;
  }
  function addUtilityBar() {
    var item = currentTool();
    if (!item || !/^(calculator|screener)$/.test(item.kind) || $('.tool-utility-bar')) return;
    var anchor = $('.tool-hero') || $('main');
    if (!anchor || !anchor.parentNode) return;
    var wrap = document.createElement('div');
    wrap.className = 'tool-utility-wrap container';
    var bar = document.createElement('div');
    bar.className = 'tool-utility-bar';
    var share = makeBtn('tool-utility-btn', 'Copy link', 'Copy a link with current non-patient inputs');
    var print = makeBtn('tool-utility-btn', 'Print packet', 'Print a clean clinical packet');
    share.addEventListener('click', function () {
      copyText(stateUrl()).then(function () { flash(share, 'Copied'); });
      if (window.TinyTrack) {
        try { window.TinyTrack.event('tool_state_link_copied', { id: item.id, kind: item.kind }); } catch (e) {}
      }
    });
    print.addEventListener('click', function () {
      printMeta();
      if (window.TinyTrack) {
        try { window.TinyTrack.event('tool_print_packet', { id: item.id, kind: item.kind }); } catch (e) {}
      }
      window.print();
    });
    bar.appendChild(share);
    bar.appendChild(print);
    wrap.appendChild(bar);
    anchor.parentNode.insertBefore(wrap, anchor.nextSibling);
  }
  function setupStateLoad() {
    var params = new URLSearchParams(location.search);
    var token = params.get('state');
    if (!token) return;
    setTimeout(function () { applyState(decodeState(token)); }, 50);
  }
  function setupPwa() {
    var promptEvent = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      promptEvent = e;
      var bar = $('.tool-utility-bar');
      if (!bar || $('.tool-install-btn')) return;
      e.preventDefault();
      var install = makeBtn('tool-utility-btn tool-install-btn', 'Install', 'Install for offline use');
      install.addEventListener('click', function () {
        if (!promptEvent) return;
        promptEvent.prompt();
        promptEvent = null;
        install.remove();
      });
      bar.appendChild(install);
    });
  }
  function formUrl(f) {
    if (f.delivery === 'screener') return f.screener_path || ('/forms/screeners/' + f.slug + '/');
    if (f.delivery === 'hosted') return '/forms/files/' + f.slug + '.pdf';
    if (f.delivery === 'library') return f.download_path || '';
    return f.source_url || '';
  }
  function formKind(f) {
    if (f.delivery === 'screener' || f.kind === 'screener') return 'screener';
    if (f.kind === 'info_sheet') return 'guide';
    return 'form';
  }
  function paletteIndex() {
    if (paletteItems) return Promise.resolve(paletteItems);
    return Promise.all([
      Promise.resolve(calculators()),
      fetch('/data/forms.json', { cache: 'force-cache' }).then(function (r) { return r.ok ? r.json() : { forms: [] }; }).catch(function () { return { forms: [] }; }),
      fetch('/data/search-extra.json', { cache: 'force-cache' }).then(function (r) { return r.ok ? r.json() : { records: [] }; }).catch(function () { return { records: [] }; })
    ]).then(function (parts) {
      var items = parts[0].slice();
      (parts[1].forms || []).forEach(function (f) {
        if (f.needs_authoring) return;
        var url = formUrl(f);
        if (!url) return;
        items.push({
          id: 'form:' + f.slug,
          kind: formKind(f),
          title: f.title,
          description: f.description || '',
          url: url,
          tags: f.tags || []
        });
      });
      (parts[2].records || []).forEach(function (r) {
        items.push({
          id: r.objectID,
          kind: r.kind || 'guide',
          title: r.title,
          description: r.description || '',
          url: r.url,
          tags: (r.tags || []).concat(r.aliases || [])
        });
      });
      paletteItems = items.map(function (item) {
        item._text = String([item.title, item.description, (item.tags || []).join(' ')].join(' ')).toLowerCase();
        return item;
      });
      return paletteItems;
    });
  }
  function paletteMatches(query, items) {
    var q = String(query || '').toLowerCase().trim();
    var source = q ? items : recent().concat(favorites()).concat(items);
    var seen = {};
    return source.map(function (item) {
      var score = q ? (item.title.toLowerCase().indexOf(q) === 0 ? 80 : item._text.indexOf(q) !== -1 ? 40 : 0) : 1;
      return { item: item, score: score };
    }).filter(function (r) {
      if (!r.score || seen[r.item.id]) return false;
      seen[r.item.id] = true;
      return true;
    }).sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.title.localeCompare(b.item.title);
    }).slice(0, 8).map(function (r) { return r.item; });
  }
  function setupPalette() {
    var wrap = document.createElement('div');
    wrap.className = 'tool-palette';
    wrap.hidden = true;
    wrap.innerHTML = '<div class="tool-palette-panel" role="dialog" aria-modal="true" aria-label="Command palette">' +
      '<input id="tool-palette-input" type="search" autocomplete="off" placeholder="Search tools, forms, guides..." aria-label="Search tools, forms, guides">' +
      '<div id="tool-palette-results" class="tool-palette-results"></div>' +
      '</div>';
    document.body.appendChild(wrap);
    var input = $('#tool-palette-input', wrap);
    var results = $('#tool-palette-results', wrap);
    function render() {
      paletteIndex().then(function (items) {
        results.innerHTML = '';
        paletteMatches(input.value, items).forEach(function (item) {
          var a = document.createElement('a');
          a.href = item.url;
          a.innerHTML = '<strong></strong><span></span>';
          $('strong', a).textContent = item.title;
          $('span', a).textContent = item.kind;
          if (/^https?:\/\//i.test(item.url) && item.url.indexOf(location.origin + '/') !== 0) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          }
          a.addEventListener('click', function () {
            record(item);
            wrap.hidden = true;
          });
          results.appendChild(a);
        });
      });
    }
    function openPalette(seed) {
      wrap.hidden = false;
      input.value = seed || '';
      render();
      input.focus();
    }
    function closePalette() { wrap.hidden = true; }
    input.addEventListener('input', render);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closePalette(); });
    document.addEventListener('keydown', function (e) {
      var active = document.activeElement;
      var typing = active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPalette('');
      } else if (!typing && e.key === '/') {
        e.preventDefault();
        openPalette('');
      } else if (e.key === 'Escape' && !wrap.hidden) {
        closePalette();
      }
    });
    window.TinyCommand = { open: openPalette };
  }
  function init() {
    setupStateLoad();
    var item = currentTool();
    if (item) record(item);
    addUtilityBar();
    setupPwa();
    setupPalette();
    window.addEventListener('beforeprint', printMeta);
  }

  window.TinyTools = {
    favorites: favorites,
    recent: recent,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    record: record,
    currentTool: currentTool,
    stateUrl: stateUrl,
    copyText: copyText,
    openCommandPalette: function () { if (window.TinyCommand) window.TinyCommand.open(''); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
