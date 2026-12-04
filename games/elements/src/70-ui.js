/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Grundgerüst
 *     Kopfleiste (Geld, Stufe), Werkzeugleiste, Aktionskarte, Blätter (Menüs),
 *     Dialoge, Meldungen. Die Oberfläche verändert nie selbst Gegenstände –
 *     sie ruft nur G.world / G.economy auf und hört auf Ereignisse.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui = G.ui || {}, doc = document;

  /* ---- kleine DOM-Helfer ---------------------------------------------------- */
  function $(id) { return doc.getElementById(id); }
  function append(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) append(e, c[i]); return; }
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? doc.createTextNode(String(c)) : c);
  }
  /** h('div', {class:'x', onclick:fn, text:'…'}, kind1, kind2 …) */
  function h(tag, a) {
    var e = doc.createElement(tag), k;
    if (a) for (k in a) {
      var v = a[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) append(e, arguments[i]);
    return e;
  }
  ui.h = h; ui.$ = $;

  /* ---- eigene Symbole (inline SVG, Strichstil) -------------------------------- */
  var ICONS = {
    book: '<path d="M5 4.500A1.500 1.500 0 0 1 6.500 3H19v15H6.500A1.500 1.500 0 0 0 5 19.500z"/><path d="M5 19.500A1.500 1.500 0 0 0 6.500 21H19M9 7.500h6M9 11h4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/><circle cx="12" cy="12" r="6.500"/>',
    grid: '<rect x="3" y="3.500" width="4.500" height="4.500" rx="1"/><rect x="16.500" y="3.500" width="4.500" height="4.500" rx="1"/><rect x="3" y="9.750" width="4.500" height="4.500" rx="1"/><rect x="9.750" y="9.750" width="4.500" height="4.500" rx="1"/><rect x="16.500" y="9.750" width="4.500" height="4.500" rx="1"/><rect x="3" y="16" width="4.500" height="4.500" rx="1"/><rect x="9.750" y="16" width="4.500" height="4.500" rx="1"/><rect x="16.500" y="16" width="4.500" height="4.500" rx="1"/>',
    cart: '<path d="M2.500 4h2.700l2.300 10.500h10.300L20 7.500H6.500"/><circle cx="9.500" cy="18.800" r="1.600"/><circle cx="16.500" cy="18.800" r="1.600"/>',
    rod: '<path d="M6 19L18.500 4.500" stroke-width="2.800"/><path d="M4.500 20.500l1.500-1.500"/>',
    spoon: '<path d="M14.200 9.800L4.500 19.500"/><ellipse cx="17" cy="7" rx="3.800" ry="2.700" transform="rotate(-45 17 7)"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.400v.200"/>',
    search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5.500 5.500"/>',
    swirl: '<path d="M12 12.600a1.600 1.600 0 1 0-1.600-1.600c0 2.200 1.800 3.600 3.800 3.600a4.600 4.600 0 0 0 4.400-4.900C18.600 6.400 15.600 4 12 4a8 8 0 0 0-8 8c0 4.600 3.400 8 8 8"/>',
    drop: '<path d="M12 3.500c3 3.800 5.500 6.800 5.500 10a5.500 5.500 0 0 1-11 0c0-3.200 2.500-6.200 5.500-10z"/>',
    trash: '<path d="M4 7h16M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500"/>',
    crate: '<path d="M3.500 9.500h17V20h-17zM2.500 5.500h19v4h-19zM9.500 13.500h5"/>',
    power: '<path d="M12 3.500v8"/><path d="M6.700 6.800a7.500 7.500 0 1 0 10.600 0"/>',
    check: '<path d="M4.500 12.500l5 5 10-11"/>',
    lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2V16h5v-.100c0-.800.400-1.500 1-2A6 6 0 0 0 12 3z"/>',
    clip: '<rect x="5" y="4.500" width="14" height="16.500" rx="2"/><path d="M9 4.500V3h6v1.500M9 10h6M9 14h6M9 18h3"/>',
    flask: '<path d="M9.500 3h5M10.500 3v6l-5.300 9a1.800 1.800 0 0 0 1.600 2.800h10.400a1.800 1.800 0 0 0 1.600-2.800L13.500 9V3M8 15h8"/>',
    sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>',
    star: '<path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.800z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    list: '<path d="M8.500 6.500h11M8.500 12h11M8.500 17.500h11M4.500 6.500h.200M4.500 12h.200M4.500 17.500h.200"/>',
    atom: '<circle cx="12" cy="12" r="1.700"/><ellipse cx="12" cy="12" rx="9" ry="3.800"/><ellipse cx="12" cy="12" rx="9" ry="3.800" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.800" transform="rotate(120 12 12)"/>',
    broom: '<path d="M19.500 3.500l-7 9M9 11l5 4-2.500 5.500H4L5.500 16z"/>',
    plant: '<path d="M12 21v-9M12 14c-4 0-6-2.500-6-6 4 0 6 2.500 6 6zM12 11c0-3.500 2-6 6-6 0 3.500-2 6-6 6z"/>',
    bolt: '<path d="M13 2.500L5 13.500h6l-1 8 8-11h-6z"/>',
    flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3.500-2.500-5-3.500-8-.800 2-2 2.800-2.500 2.500C11 9 12 6 10 3 9.500 6.500 6 8.500 6 15a6 6 0 0 0 6 6z"/>',
  };
  ui.icon = function (name) {
    return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.info) + '</svg>';
  };
  ui.ICONS = ICONS;

  function typeOf(item) { return item ? G.ITEM_TYPES[item.type] : null; }
  function nameOf(item) { return G.itemKit && G.itemKit.name ? G.itemKit.name(item) : (typeOf(item) || {}).name || ''; }
  function resolve(ref) { return ref && typeof ref === 'object' ? ref : (G.world && G.world.get ? G.world.get(ref) : null); }
  ui.nameOf = nameOf;
  /** Mengenangabe kurz: "80 E" */
  ui.E = function (n) { return n === Infinity ? '∞' : u.fmt(Math.round(n * 10) / 10, 1) + ' E'; };
  ui.labelChip = function (label) {
    var L = G.LABELS[label];
    return L ? '<span class="lbl ' + L.cls + '">' + L.name + '</span>' : '';
  };

  /* ---- Überlagerungen: sperren die Laborszene ------------------------------------ */
  var openCount = 0;
  function lock(delta) {
    openCount = Math.max(0, openCount + delta);
    if (G.input && G.input.enabled) G.input.enabled(openCount === 0);
  }
  ui.isBlocking = function () { return openCount > 0; };

  /* ---- Meldungen ---------------------------------------------------------------------- */
  var lastToast = { text: '', t: 0 };
  ui.toast = function (text, opts) {
    var box = $('toasts'); if (!box || !text) return;
    var now = Date.now();
    if (text === lastToast.text && now - lastToast.t < 1600) return;
    lastToast = { text: text, t: now };
    var plain = box.querySelectorAll('.toast');
    if (plain.length >= 3) plain[0].remove();
    var t = h('div', { class: 'toast ' + ((opts && opts.kind) || 'info'), role: 'status', text: text });
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 260); }, (opts && opts.ms) || 2600);
  };
  var bannerQueue = [], bannerBusy = false;
  function nextBanner() {
    var box = $('toasts');
    if (bannerBusy || !bannerQueue.length || !box) return;
    bannerBusy = true;
    var b = bannerQueue.shift(), done = false;
    var node = h('div', { class: 'banner', role: 'status' },
      h('div', { class: 'eyebrow', html: ui.icon(b.icon || 'star') + u.esc(b.eyebrow || 'Neue Entdeckung') }),
      h('h4', { text: b.title || '' }),
      b.text ? h('p', { text: b.text }) : null,
      h('div', { class: 'row', html: (b.label ? ui.labelChip(b.label) : '') + (b.bonus > 0 ? '<span class="bonus">+' + u.money(b.bonus) + ' ' + u.esc(b.bonusText || 'Forschungsprämie') + '</span>' : '') }));
    function close() {
      if (done) return; done = true;
      node.classList.add('out'); node.style.opacity = '0'; node.style.transition = 'opacity .25s';
      setTimeout(function () { node.remove(); bannerBusy = false; nextBanner(); }, 260);
    }
    node.addEventListener('click', close);
    box.insertBefore(node, box.firstChild);
    setTimeout(close, b.ms || 4200);
  }
  /** Kleine schöne Meldung für Entdeckungen: { title, text, label, bonus, eyebrow, icon } */
  ui.discovery = function (b) {
    if (bannerQueue.length > 4) bannerQueue.shift();
    bannerQueue.push(b); nextBanner();
  };

  /* ---- Dialoge ---------------------------------------------------------------------------- */
  /**
   * ui.dialog({ title, html | node, buttons:[{label, value, cls, icon}], center, dismiss=true, cls })
   * → Promise<value|null>. Jeder Dialog antwortet genau einmal (Doppeltipp-sicher).
   */
  ui.dialog = function (o) {
    return new Promise(function (resolve) {
      var root = $('sheet-root'), done = false;
      var layer = h('div', { class: 'dialog-layer' + (o.center ? ' center' : '') });
      var back = h('div', { class: 'backdrop' });
      var box = h('div', { class: 'dialog ' + (o.cls || ''), role: 'dialog', 'aria-modal': 'true' });
      function finish(v) {
        if (done) return; done = true;
        layer.remove(); lock(-1);
        doc.removeEventListener('keydown', onKey);
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape' && o.dismiss !== false) finish(null); }
      if (o.dismiss !== false) back.addEventListener('click', function () { finish(null); });
      if (o.title) box.appendChild(h('h3', { text: o.title }));
      if (o.html) box.appendChild(h('div', { html: o.html }));
      if (o.node) box.appendChild(o.node);
      var btns = o.buttons || [{ label: 'Schließen', value: null }];
      if (btns.length) {
        var row = h('div', { class: 'btns' });
        btns.forEach(function (b) {
          row.appendChild(h('button', { class: 'btn ' + (b.cls || ''), type: 'button', html: (b.icon ? ui.icon(b.icon) : '') + '<span>' + u.esc(b.label) + '</span>',
            onclick: function () { finish(b.value === undefined ? b.label : b.value); } }));
        });
        box.appendChild(row);
      }
      layer.appendChild(back); layer.appendChild(box);
      root.appendChild(layer); lock(1);
      doc.addEventListener('keydown', onKey);
      if (o.onOpen) o.onOpen(box, finish);
    });
  };
  ui.confirm = function (o) {
    return ui.dialog({
      title: o.title, html: o.html, node: o.node, center: o.center,
      buttons: [{ label: o.cancel || 'Abbrechen', value: false }, { label: o.confirm || 'OK', value: true, cls: o.danger ? 'danger' : 'primary', icon: o.icon }],
    }).then(function (v) { return v === true; });
  };
  /**
   * Mengenwahl. { title, note, options=[5,10,25,50], max, alt } → Promise<number | 'alt' | null>
   * Optionen über dem Möglichen sind gesperrt; "Alles" nimmt max.
   */
  ui.pickAmount = function (o) {
    var opts = o.options || [5, 10, 25, 50], max = o.max;
    var grid = h('div', { class: 'amounts' });
    var node = h('div', null, o.note ? h('p', { class: 'muted', text: o.note }) : null, grid);
    return ui.dialog({
      title: o.title, node: node, buttons: [],
      onOpen: function (box, finish) {
        opts.forEach(function (n) {
          grid.appendChild(h('button', { class: 'btn', type: 'button', disabled: n > max + 1e-6, html: n + '<small>Einheiten</small>', onclick: function () { finish(n); } }));
        });
        grid.appendChild(h('button', { class: 'btn primary', type: 'button', disabled: !(max > 0), html: 'Alles<small>' + (max === Infinity ? 'bis voll' : ui.E(max)) + '</small>', onclick: function () { finish(max); } }));
        var row = h('div', { class: 'btns' });
        if (o.alt) row.appendChild(h('button', { class: 'btn small', type: 'button', text: o.alt, onclick: function () { finish('alt'); } }));
        row.appendChild(h('button', { class: 'btn small', type: 'button', text: 'Abbrechen', onclick: function () { finish(null); } }));
        box.appendChild(row);
      },
    });
  };

  /* ---- Blätter (Menüs) --------------------------------------------------------------------- */
  var sheets = {}, cur = null;
  /** def: { title, sub?, flex?, render(bodyEl, args, sheetEl), onOpen?, onClose? } */
  ui.registerSheet = function (id, def) { sheets[id] = def; };
  ui.hasSheet = function (id) { return !!sheets[id]; };
  ui.currentSheet = function () { return cur ? cur.id : null; };
  ui.closeSheet = function (instant) {
    if (!cur) return;
    var c = cur; cur = null;
    if (c.def.onClose) { try { c.def.onClose(); } catch (e) { console.error(e); } }
    doc.removeEventListener('keydown', c.onKey);
    lock(-1);
    G.emit('sheet:close', { id: c.id });
    if (instant) { c.back.remove(); c.el.remove(); return; }
    c.el.classList.add('out'); c.back.style.opacity = '0'; c.back.style.transition = 'opacity .2s';
    setTimeout(function () { c.back.remove(); c.el.remove(); }, 210);
  };
  ui.openSheet = function (id, args) {
    var def = sheets[id];
    if (!def) { ui.toast('Kommt gleich …'); return false; }
    if (cur) ui.closeSheet(true);
    var root = $('sheet-root');
    var back = h('div', { class: 'backdrop', onclick: function () { ui.closeSheet(); } });
    var body = h('div', { class: 'sheet-body' });
    if (def.flex) { body.style.cssText = 'display:flex;flex-direction:column;overflow:hidden;padding:0'; }
    var title = typeof def.title === 'function' ? def.title(args) : def.title;
    var el = h('div', { class: 'sheet sheet-' + id, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-head' },
        h('h2', { text: title }),
        def.sub ? h('span', { class: 'sub', text: typeof def.sub === 'function' ? def.sub(args) : def.sub }) : null,
        h('button', { class: 'xbtn', type: 'button', 'aria-label': 'Schließen', html: ui.icon('close'), onclick: function () { ui.closeSheet(); } })),
      body);
    function onKey(e) { if (e.key === 'Escape' && !root.querySelector('.dialog-layer')) ui.closeSheet(); }
    root.insertBefore(el, root.firstChild); root.insertBefore(back, el);
    cur = { id: id, def: def, el: el, back: back, body: body, onKey: onKey, args: args };
    lock(1);
    doc.addEventListener('keydown', onKey);
    try { def.render(body, args || {}, el); if (def.onOpen) def.onOpen(args || {}); } catch (e) { console.error('Blatt "' + id + '":', e); }
    G.emit('sheet:open', { id: id });
    return true;
  };
  /** Zeichnet das offene Blatt neu (z. B. nach einem Kauf). */
  ui.refreshSheet = function (id) {
    if (!cur || (id && cur.id !== id)) return;
    var top = cur.body.scrollTop;
    cur.body.textContent = '';
    try { cur.def.render(cur.body, cur.args || {}, cur.el); } catch (e) { console.error(e); }
    cur.body.scrollTop = top;
  };

  /* ---- Kopfleiste ------------------------------------------------------------------------------ */
  var shownMoney = null, moneyAnim = 0;
  function moneyText(v) { return G.state.mode === 'creative' ? '∞' : u.money(v); }
  function setMoney(target, delta) {
    var pill = $('hud-money'); if (!pill) return;
    var amt = pill.querySelector('.amt');
    if (G.state.mode === 'creative' || shownMoney === null || !delta) { shownMoney = target; amt.textContent = moneyText(target); return; }
    var from = shownMoney, t0 = performance.now(), my = ++moneyAnim;
    pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    var old = pill.querySelector('.delta'); if (old) old.remove();
    pill.appendChild(h('span', { class: 'delta' + (delta < 0 ? ' neg' : ''), text: (delta > 0 ? '+' : '−') + u.money(Math.abs(delta)) }));
    (function step(now) {
      if (my !== moneyAnim) return;
      var k = u.clamp01((now - t0) / 520);
      shownMoney = from + (target - from) * u.easeOutCubic(k);
      amt.textContent = moneyText(k >= 1 ? target : Math.round(shownMoney * 100) / 100);
      if (k < 1) requestAnimationFrame(step); else shownMoney = target;
    })(t0);
  }
  function refreshLevel() {
    var chip = $('hud-level'); if (!chip || !G.economy) return;
    var li = G.economy.levelInfo();
    chip.querySelector('.lv-name').textContent = G.state.mode === 'creative' ? 'Kreativmodus' : 'Stufe ' + li.level + ' · ' + li.name;
    chip.querySelector('.lv-bar i').style.width = Math.round(li.progress * 100) + '%';
  }
  function levelDialog() {
    var li = G.economy.levelInfo(), creative = G.state.mode === 'creative';
    var html = creative
      ? '<p>Im <b>Kreativmodus</b> ist alles frei: Geräte kosten nichts, es gibt keine Aufgaben. Dein Tycoon-Spielstand bleibt getrennt gespeichert.</p>'
      : '<p>Du hast bisher <b>' + u.money(li.total) + '</b> verdient.</p>' +
        (li.next ? '<p>Bis <b>Stufe ' + li.next.n + ' · ' + u.esc(li.next.name) + '</b> fehlen noch <b>' + u.money(li.missing) + '</b>. Jede Stufe bringt Neues in den Laden.</p>' : '<p>Du hast die höchste Stufe erreicht.</p>') +
        '<div class="note">Geld gibt es für <b>hergestellte Produkte</b>, erfüllte Aufträge und neue Entdeckungen. Rohstoffe aus dem Regal und Elementproben sind gratis und bringen in der Kiste nichts ein.</div>';
    ui.dialog({ title: creative ? 'Kreativmodus' : 'Stufe ' + li.level + ' · ' + li.name, html: html, center: true });
  }
  function buildHud() {
    var hud = $('hud'); if (!hud) return;
    hud.textContent = '';
    append(hud, [
      h('button', { class: 'pill money', id: 'hud-money', type: 'button', 'aria-label': 'Geld', onclick: levelDialog },
        h('span', { class: 'coin', text: '€' }), h('span', { class: 'amt', text: '' })),
      h('button', { class: 'level', id: 'hud-level', type: 'button', 'aria-label': 'Fortschritt', onclick: levelDialog },
        h('span', { class: 'lv-name' }), h('span', { class: 'lv-bar' }, h('i'))),
      h('span', { class: 'grow' }),
      h('button', { class: 'hbtn', id: 'hud-book', type: 'button', 'aria-label': 'Laborbuch', html: ui.icon('book'), onclick: function () { ui.openSheet('labbook'); } }),
      h('button', { class: 'hbtn', id: 'hud-gear', type: 'button', 'aria-label': 'Einstellungen', html: ui.icon('gear'), onclick: function () { ui.openSheet('settings'); } }),
    ]);
    shownMoney = null; setMoney(G.state.money, 0); refreshLevel();
  }
  /** Roter Punkt an einem Kopfleisten-Knopf (z. B. neue Einträge im Laborbuch). */
  ui.badge = function (btnId, on) {
    var b = $(btnId); if (!b) return;
    var d = b.querySelector('.dot');
    if (on && !d) b.appendChild(h('span', { class: 'dot' }));
    else if (!on && d) d.remove();
  };

  /* ---- Werkzeugleiste ----------------------------------------------------------------------------- */
  var TOOL_ICON = { rod: 'rod', spoon: 'spoon' };
  ui.toolIcons = TOOL_ICON;
  function toolChip(id, T) {
    var chip = h('button', { class: 'tool', type: 'button', 'data-tool': id, 'aria-label': T.name,
      html: ui.icon(TOOL_ICON[id] || T.icon || 'flask') + '<span>' + u.esc(T.short || T.name) + '</span>' });
    var start = null;
    chip.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, out: false };
      try { chip.setPointerCapture(e.pointerId); } catch (er) {}
    });
    chip.addEventListener('pointermove', function (e) {
      if (!start || start.out || e.pointerId !== start.id) return;
      if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) < 9) return;
      start.out = true;
      try { chip.releasePointerCapture(e.pointerId); } catch (er) {}
      if (G.world.armTool) G.world.armTool(null);
      if (G.input && G.input.beginToolDrag) G.input.beginToolDrag(id, e);
    });
    function end(e) {
      if (!start || e.pointerId !== start.id) return;
      var wasTap = !start.out && e.type === 'pointerup'; start = null;
      if (!wasTap || !G.world.armTool) return;
      var armed = G.world.armedTool && G.world.armedTool();
      G.world.armTool(armed === id ? null : id);
    }
    chip.addEventListener('pointerup', end); chip.addEventListener('pointercancel', end);
    return chip;
  }
  function buildDock() {
    var dock = $('dock'); if (!dock) return;
    dock.textContent = '';
    var tools = h('div', { class: 'tools', id: 'dock-tools' });
    var owned = (G.state.owned && G.state.owned.tools) || {};
    Object.keys(G.ITEM_TYPES).forEach(function (id) {
      var T = G.ITEM_TYPES[id];
      if (T && T.kind === 'tool' && T.dock && owned[id]) tools.appendChild(toolChip(id, T));
    });
    append(dock, [
      h('button', { class: 'dbtn', id: 'dock-elements', type: 'button', html: ui.icon('atom') + '<span>Elemente</span>', onclick: function () { ui.openSheet('periodic'); } }),
      tools,
      h('button', { class: 'dbtn', id: 'dock-shop', type: 'button', html: ui.icon('cart') + '<span>Laden</span>', onclick: function () { ui.openSheet('shop'); } }),
    ]);
    markArmed();
  }
  function markArmed() {
    var armed = G.world && G.world.armedTool ? G.world.armedTool() : null;
    var chips = doc.querySelectorAll('#dock .tool');
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('armed', chips[i].getAttribute('data-tool') === armed);
  }

  /* ---- Aktionskarte ---------------------------------------------------------------------------------- */
  var cardItem = null, cardTimer = 0;
  ui.picking = null;                                   // { from: id } solange ein Ziel gesucht wird
  ui.cardActions = [];                                 // weitere Module: fn(item, list) hängt Aktionen an
  function subColor(line) {
    var s = G.SUB[line.id]; if (!s) return '#ccc';
    return line.phase === 'dissolved' && s.solColor ? u.alpha(s.solColor, 1) : u.alpha(s.color || '#ccc', 1);
  }
  function contentChips(d) {
    var box = h('div', { class: 'contents' });
    if (!d.lines.length) box.appendChild(h('span', { class: 'muted', text: 'Leer – noch nichts drin.' }));
    d.lines.slice(0, 6).forEach(function (l) {
      var chip = h('span', { class: 'chip' }, h('i'), h('b', { text: l.name }), l.infinite ? 'unerschöpflich' : ui.E(l.amount),
        l.phase !== 'liquid' && !l.infinite ? h('small', { text: l.phaseLabel }) : null);
      chip.firstChild.style.background = subColor(l);
      box.appendChild(chip);
    });
    if (d.lines.length > 6) box.appendChild(h('span', { class: 'muted', text: '+' + (d.lines.length - 6) + ' weitere' }));
    if (!d.infinite && d.cap > 0 && d.cap < 1e6) {
      var m = h('div', { class: 'meter' }, h('span', { text: ui.E(d.total) + ' von ' + ui.E(d.cap) }), h('div', { class: 'bar' }, h('i')));
      m.querySelector('i').style.width = Math.round(u.clamp01(d.total / d.cap) * 100) + '%';
      box.appendChild(m);
    }
    return box;
  }
  function act(id, label, icon, run, primary, disabled) { return { id: id, label: label, icon: icon, run: run, primary: !!primary, disabled: !!disabled }; }
  function startPicking(item) {
    ui.picking = { from: item.id };
    renderCard();
  }
  function defaultActions(item) {
    var T = typeOf(item) || {}, list = [], empty = G.chem.isEmpty ? G.chem.isEmpty(item) : false;
    if (T.kind === 'vessel') {
      list.push(act('examine', 'Unter­suchen', 'search', function () { ui.examine(item); }));
      list.push(act('stir', 'Rühren', 'swirl', function () { G.world.autoStir(item.id); }, false, empty));
      list.push(act('pour', 'Umfüllen', 'drop', function () { startPicking(item); }, false, empty));
      list.push(act('empty', 'Leeren', 'trash', function () { G.world.discard(item.id); }, false, empty));
      list.push(act('sell', 'Verkaufen', 'crate', function () { G.world.requestSale(item.id); }, true, empty));
    } else if (T.kind === 'stock') {
      list.push(act('pour', 'Hineingeben', 'drop', function () { startPicking(item); }, true));
      list.push(act('examine', 'Unter­suchen', 'search', function () { ui.examine(item); }));
    } else if (T.kind === 'sample') {
      list.push(act('pour', 'Hineingeben', 'drop', function () { startPicking(item); }, true, empty));
      list.push(act('examine', 'Unter­suchen', 'search', function () { ui.examine(item); }));
      list.push(act('empty', 'Entsorgen', 'trash', function () { G.world.discard(item.id); }));
    } else if (T.kind === 'machine') {
      var acts = G.machines && G.machines.actions ? G.machines.actions(item) : null;
      if (acts && acts.length) acts.forEach(function (a) { list.push(act(a.id, a.label, a.icon || 'power', a.run, a.primary, a.disabled)); });
      else list.push(act('toggle', item.on ? 'Ausschalten' : 'Einschalten', 'power', function () { G.machines.toggle(item.id); }, !item.on));
    }
    ui.cardActions.forEach(function (fn) { try { fn(item, list, act); } catch (e) { console.error(e); } });
    return list;
  }
  /** Aktionen der Karte von außen setzen (Spez. §9). */
  ui.setActions = function (item, list) { cardItem = item; renderCard(list); };
  function renderCard(custom) {
    var card = $('card'); if (!card) return;
    card.textContent = '';
    var item = cardItem && G.world.get ? G.world.get(cardItem.id) : cardItem;
    if (!item) { cardItem = null; return; }
    var T = typeOf(item) || {}, d = G.chem.describe(item);
    var hasContents = T.kind === 'vessel' || T.kind === 'stock' || T.kind === 'sample' || (T.capacity > 0);
    var inner = h('div', { class: 'card-in' },
      h('div', { class: 'card-head' },
        h('span', { class: 'tape', text: nameOf(item) }),
        h('span', { class: 'state', text: hasContents && !d.infinite ? d.stateLabel : (T.kind === 'machine' ? (T.switchable === false ? 'bereit' : item.on ? 'eingeschaltet' : 'ausgeschaltet') : '') }),
        h('button', { class: 'xbtn', type: 'button', 'aria-label': 'Auswahl aufheben', html: ui.icon('close'), onclick: function () { G.world.select(null); } })));
    if (hasContents) inner.appendChild(contentChips(d));
    else if (T.desc) inner.appendChild(h('div', { class: 'card-note', text: item.type === 'doser' && G.doser ? G.doser.status(item) : T.desc }));
    var row = h('div', { class: 'actions' });
    if (ui.picking && ui.picking.from === item.id) {
      inner.appendChild(h('div', { class: 'card-note', html: '<b>Wohin damit?</b> Tippe das Zielgefäß an.' }));
      row.appendChild(h('button', { class: 'act', type: 'button', text: 'Abbrechen', onclick: function () { ui.picking = null; renderCard(); } }));
    } else {
      (custom || defaultActions(item)).forEach(function (a) {
        row.appendChild(h('button', { class: 'act' + (a.primary ? ' primary' : ''), type: 'button', disabled: a.disabled,
          html: ui.icon(a.icon || 'flask') + '<span>' + a.label + '</span>',
          onclick: function () { try { a.run(item); } catch (e) { console.error(e); } } }));
      });
    }
    inner.appendChild(row);
    card.appendChild(inner);
  }
  function scheduleCard() {
    if (cardTimer) return;
    cardTimer = setTimeout(function () { cardTimer = 0; if (cardItem && !(ui.picking)) renderCard(); }, 180);
  }

  /* ---- Untersuchen -------------------------------------------------------------------------------------- */
  /** Karte zu einem Stoff (Verbindung/Gemisch). Elemente bekommen die Elementkarte. */
  ui.substanceCard = function (id) {
    var s = G.SUB[id]; if (!s) return;
    if (s.kind === 'element' && ui.elementCard) return ui.elementCard(id);
    var kind = s.kind === 'mixture' ? 'Gemisch' : s.kind === 'element' ? 'Element' : 'Verbindung';
    var state = { solid: 'fest', liquid: 'flüssig', gas: 'gasförmig' }[s.state] || '';
    var html = '<p class="muted">' + kind + (state ? ' · ' + state + ' bei Raumtemperatur' : '') + (s.formula ? ' · <b>' + u.esc(s.formula) + '</b>' : '') + '</p>' +
      (s.desc ? '<p>' + u.esc(s.desc) + '</p>' : '') +
      (s.hazard ? '<div class="note warn">Hinweis: ' + u.esc(s.hazard) + '. Im Spiel ist das nur eine virtuelle Probe.</div>' : '') +
      (s.solubility > 0 ? '<p class="muted">Im Spielmodell lösen sich bis zu ' + u.fmt(s.solubility, 0) + ' Einheiten in 100 Einheiten Wasser.</p>' : '') +
      (s.value > 0 ? '<p class="muted">Verkaufswert: ' + u.money(s.value) + ' je Einheit.</p>' : '<p class="muted">Kein Verkaufswert – erst verarbeitete Produkte bringen Geld.</p>');
    return ui.dialog({ title: s.name, html: html });
  };
  ui.examine = function (ref) {
    var item = resolve(ref); if (!item) return;
    var T = typeOf(item) || {};
    var d = G.chem.examine ? G.chem.examine(item) : G.chem.describe(item);
    if (T.kind === 'sample' && item.el && ui.elementCard) return ui.elementCard(item.el, { sample: item });
    if (T.kind === 'stock') return ui.substanceCard(item.sub);
    var rows = d.lines.map(function (l) {
      return '<tr><td><b>' + u.esc(l.name) + '</b>' + (l.formula ? ' <span class="muted">' + u.esc(l.formula) + '</span>' : '') + '<small>' + u.esc(l.phaseLabel) + '</small></td><td class="n">' + u.esc(u.units(l.amount)) + '</td></tr>';
    }).join('');
    var a = G.economy.appraise(item.id), html = '';
    html += rows ? '<table class="lines">' + rows + '</table>' : '<p class="muted">Dieses Gefäß ist leer.</p>';
    html += '<p><b>Zustand:</b> ' + u.esc(d.stateLabel) + (Math.abs(d.temp - 20) > 4 ? ' · ' + d.temp + ' °C' : '') + ' · ' + ui.E(d.total) + ' von ' + ui.E(d.cap) + '</p>';
    if (a.product) html += '<div class="note"><b>Erkannt: ' + u.esc(a.product.name) + '</b> ' + ui.labelChip(a.product.label) + (a.product.text ? '<br>' + u.esc(a.product.text) : '') + '</div>';
    if (rows) html += '<p><b>Wert in der Verkaufskiste:</b> ' + u.money(a.total) + '</p>';
    (d.hints || []).forEach(function (t) { html += '<div class="hintline">' + ui.icon('bulb') + '<span>' + u.esc(t) + '</span></div>'; });
    html += '<p class="muted">' + u.esc(d.unitNote || 'Einheiten sind vereinfachte Spielmengen.') + '</p>';
    return ui.dialog({ title: nameOf(item), html: html });
  };

  /* ---- Ereignisse ------------------------------------------------------------------------------------------- */
  function itemFrom(p) { return p && p.id && p.type ? p : (p && p.item !== undefined ? p.item : null); }
  function wire() {
    G.on('item:select', function (p) {
      var it = itemFrom(p);
      if (!it || !ui.picking || ui.picking.from !== it.id) ui.picking = null;
      cardItem = it; renderCard();
    });
    G.on('item:remove', function (p) { var it = itemFrom(p); if (cardItem && it && it.id === cardItem.id) { cardItem = null; renderCard(); } });
    G.on('contents', function (p) { var it = itemFrom(p); if (cardItem && it && it.id === cardItem.id) scheduleCard(); });
    G.on('machine:toggle', function () { if (cardItem) renderCard(); });
    G.on('doser:state', function (p) { if (cardItem && p && p.item && cardItem.id === p.item.id) renderCard(); });
    G.on('item:grab', function () {
      if (ui.picking) { ui.picking = null; if (cardItem) renderCard(); }
      // Beim Ziehen die Karte ausblenden: Verkaufskiste und Ausguss darunter bleiben sichtbar.
      var card = $('card');
      if (!card || card.classList.contains('away')) return;
      card.classList.add('away');
      var iv = setInterval(function () {
        if (G.world.holding && G.world.holding()) return;
        clearInterval(iv); card.classList.remove('away');
      }, 140);
    });
    G.on('money', function (p) { setMoney(G.state.money, p && p.delta); refreshLevel(); });
    G.on('level', function (p) {
      refreshLevel();
      var li = G.economy.levelInfo();
      ui.discovery({ eyebrow: 'Aufgestiegen!', icon: 'star', title: 'Stufe ' + li.level + ' · ' + li.name, text: 'Im Laden gibt es jetzt neue Sachen für dein Labor.', ms: 4600 });
    });
    G.on('hint', function (p) { if (p && p.text) ui.toast(p.text, { kind: p.kind || 'info' }); });
    G.on('discovery', function (p) {
      if (!p || !p.entry) return;
      var e = p.entry, kind = p.kind;
      if (kind === 'elements') { ui.toast(e.name + ' untersucht' + (p.bonus > 0 ? ' · +' + u.money(p.bonus) : ''), { kind: 'good' }); return; }
      if (kind === 'substances') return;
      ui.discovery({ eyebrow: kind === 'products' ? 'Neues Produkt' : 'Neue Entdeckung', icon: kind === 'products' ? 'flask' : 'star', title: e.name, text: e.text, label: e.label, bonus: p.bonus });
      ui.badge('hud-book', true);
    });
    G.on('tool:armed', function (p) {
      markArmed();
      var id = p && (p.tool || p.id);
      if (id && G.ITEM_TYPES[id]) ui.toast(G.ITEM_TYPES[id].name + ' bereit – tippe ein Gefäß an.');
    });
    G.on('pour:request', function (p) {
      if (!p) return;
      var from = resolve(p.from), to = resolve(p.to);
      ui.picking = null;
      if (!from || !to) return;
      var avail = G.chem.isInfinite(from) ? Infinity : G.chem.fill(from) + (G.chem.gasAmount ? G.chem.gasAmount(from) : 0);
      if (!(avail > 0) && !G.chem.isInfinite(from)) { var c = from.contents || []; avail = c.reduce(function (s, e) { return s + e.amount; }, 0); }
      var free = G.chem.free(to), max = Math.min(avail, free);
      if (!(avail > 0.01)) { ui.toast('Da ist nichts drin, was du umfüllen könntest.', { kind: 'warn' }); return; }
      if (!(free > 0.5)) { ui.toast('Gefäß ist voll', { kind: 'warn' }); return; }
      var srcName = G.chem.isInfinite(from) && G.SUB[from.sub] ? G.SUB[from.sub].name : nameOf(from);
      ui.pickAmount({ title: srcName + ' → ' + nameOf(to), note: 'Wie viel? Im Ziel ist noch Platz für ' + ui.E(free) + '.', max: max,
        alt: (typeOf(from) || {}).kind === 'vessel' ? 'Nur auswählen' : null,
      }).then(function (n) {
        if (n === 'alt') { G.world.select(to.id); return; }
        if (n > 0) G.world.autoPour(from.id, to.id, n);
        else if (cardItem) renderCard();
      });
    });
    G.on('state:load', function () { cardItem = null; ui.picking = null; ui.refresh(); });
    G.on('mode', function () { ui.refresh(); });
    G.on('purchase', function () { buildDock(); });
    // leiser Tipp-Ton für alle Knöpfe
    $('app').addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('button')) G.emit('ui:tap'); }, true);
  }
  ui.refresh = function () { buildHud(); buildDock(); renderCard(); };

  function buildRotateHint() {
    var app = $('app'); if (!app || $('rotate')) return;
    var r = h('div', { id: 'rotate', role: 'status' }, h('span', { text: 'Für das beste Spielerlebnis drehe dein Gerät ins Hochformat.' }),
      h('button', { class: 'xbtn', type: 'button', 'aria-label': 'Hinweis schließen', html: ui.icon('close'), onclick: function () { r.classList.add('off'); } }));
    app.appendChild(r);
  }

  var inited = false;
  ui.init = function () {
    if (inited || !G.state || !$('app')) return;
    inited = true;
    buildRotateHint(); wire(); ui.refresh();
    if (G.save && G.save.available === false) setTimeout(function () { ui.toast('Speichern ist in diesem Browser gerade nicht möglich. Du kannst trotzdem spielen.', { kind: 'warn', ms: 5200 }); }, 1200);
    G.emit('ui:ready');
  };
  G.on('boot', ui.init);
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(ui.init, 0); });
  else setTimeout(ui.init, 0);
})(window.G = window.G || {});
