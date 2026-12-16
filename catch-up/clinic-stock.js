/* ================================================================
   TinyHumanMD | Clinic stock + case hand-off (shot planner)
   Shared by /catch-up/stock/ and /catch-up/plan/.

   - Clinic stock (which brands are ticked, clinic name) lives in
     localStorage on this device only. Export/import as a JSON file.
   - The child's catch-up inputs are handed from /catch-up/ to the
     planner pages in sessionStorage (this tab only, gone when the tab
     closes). Nothing is sent anywhere.
   ================================================================ */
(function (root) {
  'use strict';

  var STOCK_KEY = 'thmd.shotPlanner.stock.v1';
  var CASE_KEY = 'thmd.shotPlanner.case.v1';
  var FILE_FORMAT = 'tinyhumanmd-clinic-stock';
  var CATALOG_URL = '/data/vaccine-products.json';
  var MAX_NAME = 100;

  var catalogPromise = null;
  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch(CATALOG_URL).then(function (r) {
        if (!r.ok) throw new Error('Could not load the vaccine product list (' + r.status + ').');
        return r.json();
      });
    }
    return catalogPromise;
  }

  function safeGet(store, key) {
    try { return store.getItem(key); } catch (e) { return null; }
  }
  function safeSet(store, key, value) {
    try { store.setItem(key, value); return true; } catch (e) { return false; }
  }

  /* Saved shape: { version, clinicName, inStock: [ids], known: [ids] }.
     A product added to the catalog after the clinic saved (not in
     `known`) starts ticked, like every brand on first use. */
  function readStock(catalog) {
    var ids = catalog.products.map(function (p) { return p.id; });
    var ticked = {};
    var clinicName = '';
    var raw = safeGet(window.localStorage, STOCK_KEY);
    var saved = null;
    if (raw) { try { saved = JSON.parse(raw); } catch (e) { saved = null; } }
    var known = saved && Array.isArray(saved.known) ? saved.known : [];
    var inStock = saved && Array.isArray(saved.inStock) ? saved.inStock : null;
    ids.forEach(function (id) {
      ticked[id] = !inStock || known.indexOf(id) === -1 || inStock.indexOf(id) !== -1;
    });
    if (saved && typeof saved.clinicName === 'string') clinicName = saved.clinicName.slice(0, MAX_NAME);
    return { ticked: ticked, clinicName: clinicName, saved: !!saved };
  }

  function writeStock(catalog, state) {
    var ids = catalog.products.map(function (p) { return p.id; });
    var payload = {
      version: 1,
      clinicName: (state.clinicName || '').slice(0, MAX_NAME),
      inStock: ids.filter(function (id) { return state.ticked[id]; }),
      known: ids,
      savedAt: new Date().toISOString()
    };
    return safeSet(window.localStorage, STOCK_KEY, JSON.stringify(payload));
  }

  function exportStock(catalog, state) {
    var ids = catalog.products.map(function (p) { return p.id; });
    return {
      format: FILE_FORMAT,
      version: 1,
      clinicName: (state.clinicName || '').slice(0, MAX_NAME),
      inStock: ids.filter(function (id) { return state.ticked[id]; }),
      notInStock: ids.filter(function (id) { return !state.ticked[id]; }),
      exportedAt: new Date().toISOString()
    };
  }

  /* Returns { state, warnings } or throws an Error with a user-facing
     message. Unknown product ids are ignored with a warning. */
  function parseImport(text, catalog) {
    var data;
    try { data = JSON.parse(text); } catch (e) {
      throw new Error('This file is not valid JSON. Choose a setup file exported from this page.');
    }
    if (!data || typeof data !== 'object' || data.format !== FILE_FORMAT) {
      throw new Error('This is not a TinyHumanMD clinic setup file.');
    }
    if (data.version !== 1) {
      throw new Error('This setup file is from a newer version (' + String(data.version) + ') and cannot be read here.');
    }
    if (!Array.isArray(data.inStock)) {
      throw new Error('The setup file has no list of brands in stock.');
    }
    var ids = catalog.products.map(function (p) { return p.id; });
    var listed = {};
    data.inStock.forEach(function (id) { listed[id] = true; });
    var known = {};
    (Array.isArray(data.notInStock) ? data.notInStock : []).concat(data.inStock)
      .forEach(function (id) { known[id] = true; });
    var unknown = data.inStock.filter(function (id) { return ids.indexOf(id) === -1; });
    /* Without a notInStock list the file cannot say which brands it knew
       about, so only its inStock brands are ticked (conservative). */
    var hasNotInStock = Array.isArray(data.notInStock);
    var ticked = {};
    var added = [];
    var unlisted = 0;
    ids.forEach(function (id) {
      if (!known[id]) {
        if (hasNotInStock) { ticked[id] = true; added.push(id); return; }
        unlisted++;
        ticked[id] = false;
        return;
      }
      ticked[id] = !!listed[id];
    });
    var warnings = [];
    if (unknown.length) warnings.push(unknown.length + ' brand' + (unknown.length > 1 ? 's' : '') + ' in the file are not in this product list and were skipped.');
    if (added.length) warnings.push(added.length + ' newer brand' + (added.length > 1 ? 's were' : ' was') + ' not in the file and ' + (added.length > 1 ? 'are' : 'is') + ' ticked.');
    if (unlisted) warnings.push('The file lists only brands in stock, so the other ' + unlisted + ' brand' + (unlisted > 1 ? 's are' : ' is') + ' unticked. Tick any newer brand you have.');
    var name = typeof data.clinicName === 'string' ? data.clinicName.slice(0, MAX_NAME) : '';
    return { state: { ticked: ticked, clinicName: name }, warnings: warnings };
  }

  function readCase() {
    var raw = safeGet(window.sessionStorage, CASE_KEY);
    if (!raw) return null;
    try {
      var c = JSON.parse(raw);
      if (!c || c.version !== 1 || !c.input || !c.input.dobISO || !c.input.todayISO) return null;
      return c;
    } catch (e) { return null; }
  }
  function writeCase(c) {
    return safeSet(window.sessionStorage, CASE_KEY, JSON.stringify(c));
  }

  function antigenText(catalog, p) {
    return p.label || p.antigens.map(function (a) {
      return (catalog.antigenLabels && catalog.antigenLabels[a]) || a;
    }).join(' + ');
  }

  root.TinyClinicStock = {
    STOCK_KEY: STOCK_KEY,
    CASE_KEY: CASE_KEY,
    FILE_FORMAT: FILE_FORMAT,
    loadCatalog: loadCatalog,
    readStock: readStock,
    writeStock: writeStock,
    exportStock: exportStock,
    parseImport: parseImport,
    readCase: readCase,
    writeCase: writeCase,
    antigenText: antigenText
  };
})(typeof window !== 'undefined' ? window : this);
