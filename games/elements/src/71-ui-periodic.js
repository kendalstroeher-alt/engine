/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Periodensystem
 *     Alle 118 Elemente als zoombare Tabelle und als Liste, mit Suche
 *     (Name, Symbol, Ordnungszahl), Filtern, Infokarte und „Probe erzeugen“.
 *     Fehlende Daten werden ehrlich als fehlend gezeigt, nie geraten.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui, h = ui.h;

  var NO_DATA = 'Für diese Eigenschaft liegen im Spiel keine ausreichend gesicherten Daten vor.';
  var VIRTUAL = 'Diese Probe ist ein vereinfachtes virtuelles Modell.';
  var STATE = { solid: 'fest', liquid: 'flüssig', gas: 'gasförmig', unknown: 'Zustand unbekannt' };
  var ZOOMS = [0, 34, 46, 60];                 // 0 = ganze Tabelle passt in die Breite
  var st = { view: 'grid', zoom: 0, q: '', filter: 'all' };

  function bySym(sym) { var E = G.ELEMENTS; for (var i = 0; i < E.length; i++) if (E[i].sym === sym) return E[i]; return null; }
  function norm(s) { return String(s).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss'); }
  function seen(sym) { return G.isDiscovered ? G.isDiscovered('elements', sym) : false; }
  function matches(e) {
    var f = st.filter, q = st.q.trim();
    if (f !== 'all') {
      if (f === 'radio') { if (!e.radioactive) return false; }
      else if (f === 'gas' || f === 'liquid') { if (e.state !== f) return false; }
      else if (f === 'virtual') { if (!e.virtualModel) return false; }
      else if (e.cat !== f) return false;
    }
    if (!q) return true;
    if (/^\d+$/.test(q)) return String(e.z) === q || String(e.z).indexOf(q) === 0;
    var n = norm(q);
    return norm(e.sym) === n || norm(e.sym).indexOf(n) === 0 || norm(e.name).indexOf(n) >= 0;
  }
  /** Vorgänge im Spiel, an denen das Element als Ausgangsstoff oder Katalysator beteiligt ist. */
  function reactionsOf(sym) {
    return (G.REACTIONS || []).filter(function (r) {
      var has = function (list) { return (list || []).some(function (x) { return x.id === sym; }); };
      return has(r.inputs) || has(r.catalysts);
    });
  }
  function num(v, digits) { return u.fmt(v, digits === undefined ? 2 : digits).replace('-', '−'); }
  function tile(e, cls) {
    var t = h('span', { class: cls || 'el-tile' }, h('span', { class: 'z', text: e.z }), h('span', { class: 's', text: e.sym }));
    t.style.background = (G.CATS[e.cat] || G.CATS.unbekannt).color;
    return t;
  }

  /* ---- Infokarte --------------------------------------------------------------- */
  function fact(label, value, na) {
    return '<div class="fact"><small>' + label + '</small><b' + (na ? ' class="na"' : '') + '>' + value + '</b></div>';
  }
  function elementCard(sym, opts) {
    var e = bySym(sym); if (!e) return Promise.resolve(null);
    opts = opts || {};
    if (G.discover && opts.sample) G.discover('elements', sym);
    var cat = G.CATS[e.cat] || G.CATS.unbekannt, missing = false, gasNote = false;
    var na = function () { missing = true; return ['keine gesicherten Daten', true]; };
    var mass = e.mass == null ? na() : [(e.massIsotope ? '[' + num(e.mass, 0) + ']' : num(e.mass, 3)) + ' u', false];
    var dens = e.density != null ? [num(e.density) + ' g/cm³', false] : e.state === 'gas' ? (gasNote = true, ['Gas – sehr gering', true]) : na();
    var melt = e.melt != null ? [num(e.melt, 1) + ' °C', false] : na();
    var boil = e.boil != null ? [num(e.boil, 1) + ' °C', false] : na();
    var facts = fact('Atommasse', mass[0], mass[1]) + fact('Dichte', dens[0], dens[1]) + fact('Schmelzpunkt', melt[0], melt[1]) + fact('Siedepunkt', boil[0], boil[1]);
    if (e.flame) facts += fact('Flammenfärbung', '<span class="sw" style="background:' + e.flame + ';color:' + e.flame + '"></span>bekannt');
    if (e.glow) facts += fact('Leuchtet als Gas', '<span class="sw" style="background:' + e.glow + ';color:' + e.glow + '"></span>in der Leuchtröhre');
    var badges = '<span class="lbl plain">' + STATE[e.state] + (e.state !== 'unknown' ? ' bei 20 °C' : '') + '</span>';
    if (e.radioactive) badges += '<span class="lbl rad">☢ radioaktiv</span>';
    if (e.synthetic) badges += '<span class="lbl plain">künstlich erzeugt</span>';
    if (e.magnetic) badges += '<span class="lbl plain">magnetisch</span>';
    var rx = reactionsOf(sym), rxHtml;
    if (rx.length) {
      rxHtml = '<ul class="rx-list">' + rx.slice(0, 8).map(function (r) {
        var done = G.isDiscovered && G.isDiscovered('reactions', r.id);
        return '<li><span>' + (done ? '✓ ' : '') + u.esc(r.name) + '</span>' + ui.labelChip(r.label) + '</li>';
      }).join('') + '</ul>' + (rx.length > 8 ? '<p class="muted">… und ' + (rx.length - 8) + ' weitere.</p>' : '');
    } else {
      rxHtml = '<p class="muted">Für dieses Element ist im Spiel noch kein eigener Vorgang umgesetzt. Du kannst die Probe trotzdem erzeugen, ansehen und aufbewahren. Das heißt nicht, dass es in Wirklichkeit nicht reagiert.</p>';
    }
    var node = h('div', { class: 'el-card' });
    var top = h('div', { class: 'top' }, tile(e), h('div', null,
      h('h3', { text: e.name }),
      h('div', { class: 'cat', text: 'Ordnungszahl ' + e.z + ' · ' + cat.name }),
      h('div', { class: 'cat', text: 'Periode ' + e.period + (e.group ? ' · Gruppe ' + e.group : '') })));
    node.appendChild(top);
    node.appendChild(h('div', { class: 'badges-row', html: badges }));
    if (e.virtualModel) node.appendChild(h('div', { class: 'note warn', text: VIRTUAL }));
    if (e.desc) node.appendChild(h('p', { text: e.desc }));
    node.appendChild(h('div', { class: 'facts', html: facts }));
    if (missing) node.appendChild(h('p', { class: 'muted', text: NO_DATA }));
    if (e.massIsotope) node.appendChild(h('p', { class: 'muted', text: 'Die Zahl in eckigen Klammern ist die Massenzahl des langlebigsten bekannten Isotops.' }));
    node.appendChild(h('h3', { text: rx.length ? 'Im Spiel umgesetzt (' + rx.length + ')' : 'Im Spiel umgesetzt', style: 'font-size:15px;margin-top:10px' }));
    node.appendChild(h('div', { html: rxHtml }));
    if (e.radioactive || e.virtualModel) node.appendChild(h('p', { class: 'muted', text: 'Im Spiel ist jede Probe ein ungefährliches virtuelles Modell.' }));
    var buttons = [{ label: 'Schließen', value: null }];
    if (!opts.sample) buttons.push({ label: 'Probe erzeugen', value: 'make', cls: 'primary', icon: 'flask' });
    return ui.dialog({ node: node, buttons: buttons }).then(function (v) {
      if (v !== 'make') return v;
      var it = G.samples && G.samples.create ? G.samples.create(sym) : null;
      if (it && it.id) {
        ui.closeSheet();
        ui.toast('Probe ' + e.name + ' steht auf dem Tisch.', { kind: 'good' });
        if (G.world.focus) G.world.focus(it.id);
        if (G.world.select) G.world.select(it.id);
      }
      return it;
    });
  }
  ui.elementCard = elementCard;

  /* ---- Blatt ------------------------------------------------------------------------ */
  var FILTERS = [['all', 'Alle']].concat(Object.keys(G.CATS).map(function (k) { return [k, G.CATS[k].name, G.CATS[k].color]; }),
    [['gas', 'Gase'], ['liquid', 'Flüssig'], ['radio', 'Radioaktiv'], ['virtual', 'Virtuelle Modelle']]);

  function render(body) {
    var search = h('input', { type: 'search', id: 'pt-search', placeholder: 'Name, Symbol oder Ordnungszahl', 'aria-label': 'Element suchen', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: st.q });
    var segView = h('div', { class: 'seg', role: 'group', 'aria-label': 'Ansicht' });
    var segZoom = h('div', { class: 'seg', role: 'group', 'aria-label': 'Zoom' });
    var filters = h('div', { class: 'filters' });
    var count = h('div', { class: 'pt-count' });
    var scroll = h('div', { class: 'pt-scroll' });
    body.appendChild(h('div', { class: 'pt-tools' }, search, segView, segZoom));
    body.appendChild(filters); body.appendChild(count); body.appendChild(scroll);

    function effView() { return st.q.trim() ? 'list' : st.view; }
    function drawControls() {
      segView.textContent = ''; segZoom.textContent = ''; filters.textContent = '';
      [['grid', 'grid', 'Tabelle'], ['list', 'list', 'Liste']].forEach(function (v) {
        segView.appendChild(h('button', { type: 'button', class: effView() === v[0] ? 'on' : '', 'aria-label': v[2], html: ui.icon(v[1]),
          onclick: function () { st.view = v[0]; if (st.q) { st.q = ''; search.value = ''; } draw(); } }));
      });
      if (effView() === 'grid') {
        segZoom.appendChild(h('button', { type: 'button', 'aria-label': 'Kleiner', html: ui.icon('minus'), disabled: st.zoom === 0, onclick: function () { st.zoom = Math.max(0, st.zoom - 1); draw(); } }));
        segZoom.appendChild(h('button', { type: 'button', 'aria-label': 'Größer', html: ui.icon('plus'), disabled: st.zoom === ZOOMS.length - 1, onclick: function () { st.zoom = Math.min(ZOOMS.length - 1, st.zoom + 1); draw(); } }));
        segZoom.style.display = '';
      } else segZoom.style.display = 'none';
      FILTERS.forEach(function (f) {
        var b = h('button', { type: 'button', class: 'fchip' + (st.filter === f[0] ? ' on' : ''), onclick: function () { st.filter = st.filter === f[0] ? 'all' : f[0]; draw(); } },
          f[2] ? h('i') : null, f[1]);
        if (f[2]) b.querySelector('i').style.background = f[2];
        filters.appendChild(b);
      });
    }
    function drawGrid(focusSym) {
      var avail = scroll.clientWidth - 28, mini = st.zoom === 0;
      var gap = mini ? 2 : 3, c = mini ? Math.max(14, Math.floor((avail - 17 * gap) / 18 * 10) / 10) : ZOOMS[st.zoom];
      var grid = h('div', { class: 'pt-grid' + (c < 28 ? ' mini' : c < 40 ? ' small' : '') });
      grid.style.setProperty('--c', c + 'px'); grid.style.gap = gap + 'px';
      grid.style.gridTemplateRows = 'repeat(7, ' + c + 'px) ' + Math.round(c * 0.3) + 'px repeat(2, ' + c + 'px)';
      var focusEl = null;
      G.ELEMENTS.forEach(function (e) {
        var ok = matches(e);
        var b = h('button', { type: 'button', class: 'cell' + (ok ? '' : ' dim') + (e.virtualModel ? ' virt' : ''), 'aria-label': e.name + ', Ordnungszahl ' + e.z, 'data-sym': e.sym },
          h('span', { class: 'z', text: e.z }), h('span', { class: 's', text: e.sym }), h('span', { class: 'nm', text: e.name }),
          e.radioactive ? h('span', { class: 'rad' }) : null, seen(e.sym) ? h('span', { class: 'seen', text: '✓' }) : null);
        b.style.background = (G.CATS[e.cat] || G.CATS.unbekannt).color;
        b.style.gridColumn = String(e.gx); b.style.gridRow = String(e.gy);
        b.addEventListener('click', function () {
          if (st.zoom === 0) { st.zoom = 2; draw(e.sym); return; }     // erst heranzoomen, dann auswählen
          elementCard(e.sym).then(function () { if (ui.currentSheet() === 'periodic') draw(); });
        });
        if (e.sym === focusSym) focusEl = b;
        grid.appendChild(b);
      });
      [[6, '57–71'], [7, '89–103']].forEach(function (m) {
        var mk = h('div', { class: 'pt-mark', text: mini ? '' : m[1] });
        mk.style.gridColumn = '3'; mk.style.gridRow = String(m[0]);
        grid.appendChild(mk);
      });
      scroll.appendChild(grid);
      if (mini) scroll.appendChild(h('p', { class: 'muted', style: 'margin-top:12px', text: 'Tippe in die Tabelle, um heranzuzoomen. Oder suche oben nach Name, Symbol oder Ordnungszahl.' }));
      else scroll.appendChild(h('p', { class: 'muted', style: 'margin-top:12px', html: 'Schwarzer Punkt = radioaktiv · gestreift = virtuelles Modell · ✓ = schon untersucht' }));
      if (focusEl) {
        scroll.scrollLeft = Math.max(0, focusEl.offsetLeft - scroll.clientWidth / 2 + c / 2);
        scroll.scrollTop = Math.max(0, focusEl.offsetTop - scroll.clientHeight / 2 + c / 2);
      }
    }
    function drawList() {
      var list = h('div', { class: 'pt-list' }), n = 0;
      G.ELEMENTS.forEach(function (e) {
        if (!matches(e)) return;
        n++;
        var badges = h('span', { class: 'badges' });
        if (e.radioactive) badges.appendChild(h('span', { class: 'lbl rad', text: '☢' }));
        if (e.virtualModel) badges.appendChild(h('span', { class: 'lbl virtual', text: 'Modell' }));
        if (seen(e.sym)) badges.appendChild(h('span', { class: 'lbl known', text: '✓' }));
        list.appendChild(h('button', { type: 'button', class: 'el-row', 'data-sym': e.sym,
          onclick: function () { elementCard(e.sym).then(function () { if (ui.currentSheet() === 'periodic') draw(); }); } },
          tile(e), h('span', null, h('b', { text: e.name }), h('span', { class: 'm', text: (G.CATS[e.cat] || {}).name + ' · ' + STATE[e.state] })), badges));
      });
      if (!n) list.appendChild(h('p', { text: 'Kein Element gefunden. Probiere einen Namen wie „Gold“, ein Symbol wie „Fe“ oder eine Zahl von 1 bis 118.' }));
      scroll.appendChild(list);
    }
    function draw(focusSym) {
      drawControls();
      var top = scroll.scrollTop, left = scroll.scrollLeft;
      scroll.textContent = '';
      var hits = G.ELEMENTS.filter(matches).length, done = Object.keys((G.state.discoveries && G.state.discoveries.elements) || {}).length;
      count.textContent = (hits === 118 ? 'Alle 118 Elemente' : hits + ' von 118 Elementen') + ' · ' + done + ' untersucht';
      if (effView() === 'grid') drawGrid(focusSym); else drawList();
      if (!focusSym) { scroll.scrollTop = top; scroll.scrollLeft = left; }
    }
    var timer = 0;
    search.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { st.q = search.value; scroll.scrollTop = 0; draw(); scroll.scrollTop = 0; }, 120);
    });
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') search.blur(); });
    draw();
  }

  ui.registerSheet('periodic', { title: 'Periodensystem', sub: 'alle 118 Elemente', flex: true, render: render });
})(window.G = window.G || {});
