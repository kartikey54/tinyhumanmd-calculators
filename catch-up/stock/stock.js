/* ================================================================
   TinyHumanMD | Shot planner step 1: clinic stock
   One checkbox per brand under 4 age headings. A brand under two
   headings is one setting. Saved to localStorage on every change.
   ================================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var store = window.TinyClinicStock;
  var catalog = null;
  var state = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function showError(msg) {
    var el = $('#stockError');
    if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = msg;
    el.style.display = '';
  }
  function showStatus(msg) { $('#stockStatus').textContent = msg || ''; }

  function save(quiet) {
    var ok = store.writeStock(catalog, state);
    if (!ok) showError('This browser blocked local storage, so the stock setup cannot be saved. Use Export to keep a copy.');
    else if (!quiet) showStatus('Saved on this device.');
  }

  function routeNote(p) {
    if (p.route === 'oral') return 'oral, not a shot';
    if (p.route === 'nasal') return 'nasal spray, not a shot';
    if (p.antigens.indexOf('rsv') !== -1) return 'seasonal antibody, not a catch-up vaccine';
    return '';
  }

  function render() {
    var groups = catalog.ageGroups;
    $('#stockGroups').innerHTML = groups.map(function (g) {
      var items = catalog.products.filter(function (p) { return p.ageGroups.indexOf(g.id) !== -1; });
      return '<fieldset class="stock-group" data-group="' + esc(g.id) + '">' +
        '<legend>' + esc(g.label) + '</legend>' +
        '<label class="stock-selall"><input type="checkbox" data-selall="' + esc(g.id) + '" /> Select all ' + esc(g.label) + '</label>' +
        '<div class="stock-list">' + items.map(function (p) {
          var id = 'stk-' + g.id + '-' + p.id;
          var note = routeNote(p);
          return '<label class="stock-item" for="' + esc(id) + '">' +
            '<input type="checkbox" id="' + esc(id) + '" data-product="' + esc(p.id) + '" />' +
            '<span><strong>' + esc(p.brand) + '</strong> &ndash; ' + esc(store.antigenText(catalog, p)) +
              (note ? '<span class="stock-item-route">' + esc(note) + '</span>' : '') +
            '</span></label>';
        }).join('') + '</div></fieldset>';
    }).join('');
    sync();
  }

  /* Reflect state into every checkbox, and the tri-state Select all. */
  function sync() {
    document.querySelectorAll('[data-product]').forEach(function (cb) {
      cb.checked = !!state.ticked[cb.dataset.product];
    });
    document.querySelectorAll('[data-selall]').forEach(function (sa) {
      var box = sa.closest('.stock-group');
      var items = box.querySelectorAll('[data-product]');
      var on = 0;
      items.forEach(function (cb) { if (cb.checked) on++; });
      sa.checked = on === items.length && on > 0;
      sa.indeterminate = on > 0 && on < items.length;
    });
    $('#clinicName').value = state.clinicName || '';
  }

  function wire() {
    $('#stockGroups').addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.dataset.product) {
        state.ticked[t.dataset.product] = t.checked;
      } else if (t.dataset.selall) {
        var box = t.closest('.stock-group');
        box.querySelectorAll('[data-product]').forEach(function (cb) {
          state.ticked[cb.dataset.product] = t.checked;
        });
      } else {
        return;
      }
      showError('');
      sync();
      save();
    });

    $('#clinicName').addEventListener('input', function () {
      state.clinicName = $('#clinicName').value.slice(0, 100);
      save(true);
    });
    $('#clinicName').addEventListener('change', function () { save(); });

    $('#exportBtn').addEventListener('click', function () {
      var data = store.exportStock(catalog, state);
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'tinyhumanmd-clinic-stock.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showError('');
      showStatus('Setup file downloaded: ' + data.inStock.length + ' brands in stock.');
    });

    $('#importFile').addEventListener('change', function () {
      var input = $('#importFile');
      var file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 200000) {
        showError('That file is too large to be a clinic setup file.');
        input.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var res = store.parseImport(String(reader.result || ''), catalog);
          state = res.state;
          sync();
          save(true);
          showError('');
          var n = Object.keys(state.ticked).filter(function (k) { return state.ticked[k]; }).length;
          showStatus('Imported: ' + n + ' brands in stock.' + (res.warnings.length ? ' ' + res.warnings.join(' ') : ''));
        } catch (e) {
          showStatus('');
          showError(e && e.message ? e.message : 'Could not read that file.');
        }
        input.value = '';
      };
      reader.onerror = function () { showError('Could not read that file.'); input.value = ''; };
      reader.readAsText(file);
    });
  }

  function init() {
    var c = store.readCase();
    var notice = $('#caseNotice');
    if (!c) {
      notice.hidden = false;
      notice.innerHTML = '<span class="plan-note-title">No child loaded</span>' +
        'You can set up your stock now. To plan for a child, generate a plan on the ' +
        '<a href="/catch-up/">catch-up calculator</a> and press <strong>Make a plan for my clinic</strong>.';
    }
    store.loadCatalog().then(function (cat) {
      catalog = cat;
      state = store.readStock(catalog);
      render();
      wire();
      if (!state.saved) save(true);
      /* Ready signal: product list rendered and handlers wired. */
      $('#stockGroups').setAttribute('data-ready', 'true');
    }).catch(function (e) {
      $('#stockGroups').innerHTML = '';
      showError((e && e.message) || 'Could not load the vaccine product list.');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
