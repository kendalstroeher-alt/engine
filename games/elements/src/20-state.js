/* ============================================================================
 * 2. SPIELSTAND · G.state, neue Spiele je Modus, Speichern und Laden (G.save)
 *
 *    - Getrennte Speicherplätze je Modus (elements.v1.tycoon / .creative) und
 *      ein Meta-Platz (letzter Modus + Einstellungen): ein Moduswechsel kann
 *      nie Fortschritt überschreiben.
 *    - localStorage darf fehlen oder Fehler werfen: dann läuft alles im
 *      Arbeitsspeicher weiter und G.save.available ist false.
 *    - Der Lader prüft und bereinigt jeden Wert. Unbekannte Gegenstände und
 *      Stoffe werden mit einer Konsolenwarnung verworfen, Mengen auf >= 0 und
 *      auf die Kapazität begrenzt.
 *    - Beim Speichern werden Mengen auf 0,01 gerundet, Reste darunter
 *      entfernt; getragene / fallende Gegenstände werden als abgestellt
 *      gespeichert. Felder, deren Name mit "_" beginnt, sind flüchtig und
 *      werden nie gespeichert.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;

  var KEY = { tycoon: 'elements.v1.tycoon', creative: 'elements.v1.creative', meta: 'elements.v1.meta' };
  var MODES = ['tycoon', 'creative'];
  var PHASES = { solid: 1, liquid: 1, dissolved: 1, gas: 1, crystal: 1 };
  var CREATIVE_MONEY = 999999;      // intern endlich; die Oberfläche zeigt "∞"
  var START_MONEY = 0;
  var MAX_SAVED_ITEMS = 80;
  var EXPORT_PREFIX = 'ELEMENTS1:';
  var ID_OK = /^[A-Za-z0-9_:.-]{1,24}$/;

  G.CREATIVE_MONEY = CREATIVE_MONEY;
  G.MODES = MODES.slice();

  function warn(msg) { try { console.warn('[ELEMENTS] Spielstand: ' + msg); } catch (e) { /* egal */ } }

  /* ---- Stoff-Nachschlag (funktioniert schon, bevor 30-chem G.SUB aufbaut) -- */
  var subIndex = null;
  function subInfo(id) {
    if (typeof id !== 'string') return null;
    if (G.SUB && G.SUB[id]) return G.SUB[id];
    if (!subIndex) {
      subIndex = Object.create(null);
      var i, list = G.ELEMENTS || [], e;
      for (i = 0; i < list.length; i++) {
        e = list[i];
        if (e && typeof e.sym === 'string') subIndex[e.sym] = { id: e.sym, element: true, state: e.state === 'liquid' || e.state === 'gas' ? e.state : 'solid' };
      }
      list = G.SUBSTANCE_DEFS || [];
      for (i = 0; i < list.length; i++) {
        e = list[i];
        if (e && typeof e.id === 'string' && !subIndex[e.id]) subIndex[e.id] = { id: e.id, element: false, state: e.state === 'liquid' || e.state === 'gas' ? e.state : 'solid', stock: e.stock };
      }
    }
    return subIndex[id] || null;
  }
  function isElement(id) {
    var s = subInfo(id);
    return !!s && (s.element === true || s.kind === 'element');
  }
  function defaultPhase(id) {
    var s = subInfo(id);
    return s && s.state === 'liquid' ? 'liquid' : s && s.state === 'gas' ? 'gas' : 'solid';
  }
  function knownIn(list, id) {
    if (!Array.isArray(list)) return false;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return true;
    return false;
  }

  /* ---- Einstellungen (gelten für beide Modi, liegen im Meta-Platz) --------- */
  var SETTINGS = { sfx: 0.8, ambience: false, mute: false, haptics: true, rawSale: false };

  function jsonSafe(v) {
    if (v === undefined || typeof v === 'function') return undefined;
    try { var s = JSON.stringify(v); return s === undefined ? undefined : JSON.parse(s); } catch (e) { return undefined; }
  }
  function applySettings(raw) {
    if (!u.isObj(raw)) return;
    for (var k in raw) {
      if (k.charAt(0) === '_') continue;
      var v = jsonSafe(raw[k]);
      if (v === undefined) continue;
      if (k === 'sfx') { if (u.isNum(v)) SETTINGS.sfx = u.clamp01(v); }
      else if (k === 'ambience' || k === 'mute' || k === 'haptics' || k === 'rawSale') SETTINGS[k] = v === true;
      else SETTINGS[k] = v;                      // Zusatzfelder anderer Module bleiben erhalten
    }
  }
  function packSettings() {
    var out = {}, keys = Object.keys(SETTINGS).sort();
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].charAt(0) === '_') continue;
      var v = jsonSafe(SETTINGS[keys[i]]);
      if (v !== undefined) out[keys[i]] = v;
    }
    return out;
  }

  /* ---- Inhalte bereinigen --------------------------------------------------- */
  /** Vorrat: fester, nie veränderter Anzeige-Inhalt (der Behälter ist unerschöpflich). */
  function stockContents(sub) {
    var T = G.ITEM_TYPES.stock, ph = defaultPhase(sub), cap = (T && T.capacity) || 200;
    return [{ id: sub, amount: ph === 'gas' ? cap : Math.round(cap * 0.85), phase: ph }];
  }

  /**
   * Liefert eine saubere Kopie einer Inhaltsliste: bekannte Stoffe, gültige
   * Phasen, Mengen >= 0 auf 0,01 gerundet, gleiche Einträge zusammengefasst,
   * Kapazität eingehalten. Idempotent (zweimal anwenden ändert nichts mehr).
   */
  function cleanContents(raw, cap, label, quiet) {
    var out = [], idx = {}, i, e;
    if (!Array.isArray(raw)) return out;
    for (i = 0; i < raw.length; i++) {
      e = raw[i];
      if (!e || typeof e !== 'object') continue;
      if (!subInfo(e.id)) { if (!quiet) warn('unbekannter Stoff "' + e.id + '" in ' + label + ' entfernt.'); continue; }
      var amount = typeof e.amount === 'number' ? e.amount : parseFloat(e.amount);
      if (!u.isNum(amount)) { if (!quiet) warn('ungültige Menge für "' + e.id + '" in ' + label + ' entfernt.'); continue; }
      amount = u.r2(Math.max(0, amount));
      if (amount < 0.01) continue;
      var phase = PHASES[e.phase] ? e.phase : defaultPhase(e.id);
      var key = e.id + '|' + phase;
      if (idx[key]) idx[key].amount = u.r2(idx[key].amount + amount);
      else { idx[key] = { id: e.id, amount: amount, phase: phase }; out.push(idx[key]); }
    }
    if (!(cap > 0)) cap = Infinity;
    fit(out, cap, false, label, quiet);
    fit(out, cap, true, label, quiet);
    for (i = out.length - 1; i >= 0; i--) if (out[i].amount < 0.01) out.splice(i, 1);
    return out;
  }
  /** Hält die Kapazität ein (gas=false: alles außer Gas; gas=true: nur Gase). */
  function fit(list, cap, gas, label, quiet) {
    if (cap === Infinity) return;
    var sum = 0, i, big = null;
    for (i = 0; i < list.length; i++) {
      if ((list[i].phase === 'gas') !== gas) continue;
      sum += list[i].amount;
      if (!big || list[i].amount > big.amount) big = list[i];
    }
    var over = u.r2(sum - cap);
    if (over <= 0 || !big) return;
    if (over <= 0.05) { big.amount = u.r2(big.amount - over); return; }      // reiner Rundungsrest
    if (!quiet) warn('Inhalt von ' + label + ' überstieg die Kapazität und wurde begrenzt.');
    var f = cap / sum;
    for (i = 0; i < list.length; i++) {
      if ((list[i].phase === 'gas') !== gas) continue;
      list[i].amount = Math.floor(list[i].amount * f * 100 + 1e-9) / 100;
    }
  }

  /* ---- Gegenstände ------------------------------------------------------------ */
  var ITEM_KEYS = { id: 1, type: 1, x: 1, y: 1, rot: 1, vx: 1, vy: 1, state: 1, surface: 1, contents: 1, temp: 1, stir: 1, on: 1, el: 1, sub: 1 };

  function surfaceY(name) {
    return typeof name === 'string' && u.isNum(G.SURFACES[name]) ? G.SURFACES[name] : null;
  }

  /**
   * Bringt einen Gegenstand (lebend oder aus dem Speicher) in die kanonische,
   * gespeicherte Form. Gibt null zurück, wenn er nicht gespeichert / geladen
   * werden kann. Verändert die Quelle nicht. Idempotent.
   */
  function normItem(src, worldW, quiet) {
    if (!u.isObj(src)) return null;
    var T = G.ITEM_TYPES[src.type];
    if (!T) { if (!quiet) warn('Gegenstand mit unbekanntem Typ "' + src.type + '" entfernt.'); return null; }
    var transient = src.state !== undefined && src.state !== 'rest';
    if (T.kind === 'tool' && transient) return null;       // getragene Werkzeuge kehren in die Leiste zurück
    if (T.kind === 'sample' && !isElement(src.el)) { if (!quiet) warn('Probe mit unbekanntem Element "' + src.el + '" entfernt.'); return null; }
    if (T.kind === 'stock' && !subInfo(src.sub)) { if (!quiet) warn('Vorrat mit unbekanntem Stoff "' + src.sub + '" entfernt.'); return null; }

    var surface = typeof src.surface === 'string' && src.surface ? src.surface : null;
    var sy = surfaceY(surface);
    var y = src.y;
    if (transient || !u.isNum(y)) {
      // Getragen / im Fall / ohne gültige Höhe: zurück auf die letzte bekannte Fläche, sonst auf den Tisch.
      if (sy === null) { surface = T.kind === 'stock' ? 'shelf' : 'table'; sy = surfaceY(surface); }
      y = sy;
    }
    if (!surface) surface = 'table';
    var pad = G.WORLD_PAD, x = u.isNum(src.x) ? src.x : worldW / 2;
    var it = {
      id: typeof src.id === 'string' ? src.id : '',
      type: T.id || src.type,
      x: u.r2(u.clamp(x, pad, Math.max(pad, worldW - pad))),
      y: u.r2(u.clamp(y, 0, G.WORLD_H)),
      rot: transient || !u.isNum(src.rot) ? 0 : u.r2(src.rot),
      vx: 0, vy: 0,
      state: 'rest',
      surface: surface,
      contents: T.kind === 'stock' ? stockContents(src.sub)
        : cleanContents(src.contents, T.capacity, '"' + T.name + '"', quiet),
      temp: u.isNum(src.temp) ? u.r1(u.clamp(src.temp, -50, 1500)) : G.ROOM_TEMP,
      stir: 0,
      on: src.on === true,
    };
    if (T.kind === 'sample') it.el = src.el;
    if (T.kind === 'stock') it.sub = src.sub;
    // Zusatzfelder anderer Module (z. B. closed, label) bleiben erhalten.
    var extra = Object.keys(src).sort();
    for (var i = 0; i < extra.length; i++) {
      var k = extra[i];
      if (ITEM_KEYS[k] || k.charAt(0) === '_') continue;
      var v = jsonSafe(src[k]);
      if (v !== undefined) it[k] = v;
    }
    return it;
  }

  /** Freie x-Position auf einer Fläche (einfaches Raster, ohne Physik). */
  function freeX(st, surface, halfW, prefer) {
    var w = (st.world && st.world.w) || G.WORLD_W0, pad = G.WORLD_PAD + halfW;
    var lo = pad, hi = Math.max(pad, w - pad), used = [], i;
    for (i = 0; i < st.items.length; i++) {
      var o = st.items[i], OT = G.ITEM_TYPES[o.type];
      if (o.surface === surface && OT) used.push([o.x, (OT.w || 40) / 2]);
    }
    function free(x) {
      for (var k = 0; k < used.length; k++) if (Math.abs(used[k][0] - x) < used[k][1] + halfW + 4) return false;
      return true;
    }
    var start = u.clamp(u.isNum(prefer) ? prefer : (lo + hi) / 2, lo, hi);
    for (var d = 0; d <= hi - lo; d += 6) {
      if (start + d <= hi && free(start + d)) return start + d;
      if (start - d >= lo && free(start - d)) return start - d;
    }
    return start;
  }

  /**
   * Erzeugt einen Gegenstand für den Spielstand st (ohne ihn einzufügen).
   * opts: { x, y, surface, el, sub, contents }. null bei unbekanntem Typ,
   * Probe ohne gültiges Element oder Vorrat ohne gültigen Stoff.
   */
  function makeItem(st, type, opts) {
    var T = G.ITEM_TYPES[type];
    if (!T || !st) return null;
    opts = opts || {};
    if (T.kind === 'sample' && !isElement(opts.el)) return null;
    if (T.kind === 'stock' && !subInfo(opts.sub)) return null;
    var surface = typeof opts.surface === 'string' && opts.surface ? opts.surface : (T.kind === 'stock' ? 'shelf' : 'table');
    var sy = surfaceY(surface);
    var w = (st.world && st.world.w) || G.WORLD_W0;
    var contents = opts.contents;
    if (T.kind === 'sample' && !Array.isArray(contents)) {
      contents = [{ id: opts.el, amount: Math.min(G.SAMPLE_UNITS, T.capacity || G.SAMPLE_UNITS), phase: defaultPhase(opts.el) }];
    }
    var it = normItem({
      id: 'i' + (st.nextId++), type: type,
      x: u.isNum(opts.x) ? opts.x : freeX(st, surface, (T.w || 40) / 2, T.kind === 'stock' ? 90 : w / 2 - 20),
      y: u.isNum(opts.y) ? opts.y : (sy !== null ? sy : G.TABLE_Y),
      state: 'rest', surface: surface, contents: contents, el: opts.el, sub: opts.sub,
    }, w, true);
    return it;
  }

  /* ---- Neues Spiel -------------------------------------------------------------- */
  function maxLevel() { return (G.LEVELS && G.LEVELS.length) ? G.LEVELS[G.LEVELS.length - 1].n : 5; }
  function levelFor(total) {
    var L = G.LEVELS || [], n = 1;
    for (var i = 0; i < L.length; i++) if (total >= L[i].at) n = L[i].n;
    return n;
  }
  /** Stoffe, die von Anfang an gratis im Regal stehen (stock.price 0 und Stufe 1) – Wasser und Salz zuerst. */
  function freeStockIds() {
    var out = [], defs = G.SUBSTANCE_DEFS || [], i, d;
    if (subInfo('h2o')) out.push('h2o');
    if (subInfo('nacl')) out.push('nacl');
    for (i = 0; i < defs.length; i++) {
      d = defs[i];
      if (!d || !d.stock || out.indexOf(d.id) >= 0) continue;
      if ((+d.stock.price || 0) <= 0 && (+d.stock.level || 1) <= 1) out.push(d.id);
    }
    return out;
  }

  function bareState(mode) {
    return {
      v: 1, mode: mode,
      money: mode === 'creative' ? CREATIVE_MONEY : START_MONEY,
      totalEarned: 0,
      level: mode === 'creative' ? maxLevel() : 1,
      world: { w: G.WORLD_W0 }, cam: { x: 0 },
      items: [], nextId: 1,
      owned: { stock: {}, upgrades: {}, shop: {}, tools: { rod: true, spoon: true }, decor: {} },
      discoveries: { substances: {}, reactions: {}, products: {}, elements: {} },
      decals: [], orders: [], achievements: {}, stats: {},
      tutorial: { step: 0, done: false, off: mode === 'creative' },
      settings: SETTINGS,
    };
  }

  /** Startausstattung: drei Gefäße auf dem Tisch, Wasser und Kochsalz im Regal, Glasstab und Löffel. */
  function newGame(mode) {
    if (MODES.indexOf(mode) < 0) mode = 'tycoon';
    var st = bareState(mode), now = Date.now(), i;
    var table = [['flask150', 118], ['beaker100', 214], ['dish60', 318]];
    for (i = 0; i < table.length; i++) {
      var it = makeItem(st, table[i][0], { x: table[i][1], surface: 'table' });
      if (it) st.items.push(it);
    }
    var free = freeStockIds();
    for (i = 0; i < free.length; i++) {
      st.owned.stock[free[i]] = true;
      st.discoveries.substances[free[i]] = now;      // Grundstoffe gelten als bekannt
    }
    ensureEssentials(st, true);
    return st;
  }

  /**
   * Garantiert, dass man nie festsitzt: Werkzeuge vorhanden, Wasser und
   * Kochsalz (und alle Gratis-Vorräte) im Besitz, für jeden Vorrat steht genau
   * ein Behälter im Labor, mindestens ein Gefäß ist da.
   */
  function ensureEssentials(st, quiet) {
    var i, seen = {}, T;
    st.owned.tools.rod = true; st.owned.tools.spoon = true;
    var free = freeStockIds();
    for (i = 0; i < free.length; i++) st.owned.stock[free[i]] = true;
    var hasVessel = false;
    for (i = st.items.length - 1; i >= 0; i--) {
      T = G.ITEM_TYPES[st.items[i].type];
      if (T && T.kind === 'vessel') hasVessel = true;
    }
    for (i = 0; i < st.items.length; i++) {
      T = G.ITEM_TYPES[st.items[i].type];
      if (!T || T.kind !== 'stock') continue;
      var sub = st.items[i].sub;
      if (seen[sub]) { if (!quiet) warn('doppelter Vorratsbehälter für "' + sub + '" entfernt.'); st.items.splice(i, 1); i--; continue; }
      seen[sub] = true;
      st.owned.stock[sub] = true;                    // ein vorhandener Behälter gilt als Besitz
    }
    var ids = Object.keys(st.owned.stock);
    for (i = 0; i < ids.length; i++) {
      if (seen[ids[i]] || !st.owned.stock[ids[i]]) continue;
      var c = makeItem(st, 'stock', { sub: ids[i], surface: 'shelf' });
      if (c) { st.items.push(c); if (!quiet) warn('fehlender Vorratsbehälter für "' + ids[i] + '" wurde wieder ins Regal gestellt.'); }
    }
    if (!hasVessel) {
      var b = makeItem(st, 'beaker100', { surface: 'table' });
      if (b) { st.items.push(b); if (!quiet) warn('kein Gefäß vorhanden – ein Becherglas wurde bereitgestellt.'); }
    }
    return st;
  }

  /* ---- Laden: beliebiges Objekt -> geprüfter Zustand -------------------------------- */
  var TOP_KEYS = { v: 1, mode: 1, money: 1, totalEarned: 1, level: 1, world: 1, cam: 1, items: 1, nextId: 1, owned: 1,
    discoveries: 1, decals: 1, orders: 1, achievements: 1, stats: 1, tutorial: 1, settings: 1, savedAt: 1 };
  /** Übernimmt unbekannte, JSON-taugliche Felder von src nach dst (bekannte Felder von dst bleiben unberührt). */
  function keepExtras(src, dst) {
    if (!u.isObj(src)) return;
    for (var k in src) {
      if (k.charAt(0) === '_' || Object.prototype.hasOwnProperty.call(dst, k)) continue;
      var v = jsonSafe(src[k]);
      if (v !== undefined) dst[k] = v;
    }
  }
  function boolMap(raw, keep) {
    var out = {};
    if (u.isObj(raw)) for (var k in raw) if (raw[k] && (!keep || keep(k))) out[k] = true;
    return out;
  }
  function stampMap(raw, known, what, quiet) {
    var out = {};
    if (!u.isObj(raw)) return out;
    for (var k in raw) {
      if (!known(k)) { if (!quiet) warn('unbekannter Eintrag "' + k + '" (' + what + ') aus dem Laborbuch entfernt.'); continue; }
      out[k] = u.isNum(raw[k]) && raw[k] > 0 ? raw[k] : 1;
    }
    return out;
  }

  /**
   * Gibt einen vollständigen, gültigen Zustand zurück – oder null, wenn raw
   * kein Spielstand ist. Laden und Speichern benutzen dieselbe Funktion, damit
   * Speichern -> Laden -> Speichern immer dasselbe ergibt. forSave: nur in die
   * gespeicherte Form bringen, nichts ergänzen.
   */
  function sanitize(raw, mode, quiet, forSave) {
    if (!u.isObj(raw) || raw.v !== 1) return null;
    if (MODES.indexOf(mode) < 0) mode = MODES.indexOf(raw.mode) >= 0 ? raw.mode : 'tycoon';
    var st = bareState(mode), i, k;

    if (mode === 'tycoon') {
      st.totalEarned = u.isNum(raw.totalEarned) ? u.r2(u.clamp(raw.totalEarned, 0, 1e9)) : 0;
      st.money = u.isNum(raw.money) ? u.r2(u.clamp(raw.money, 0, 1e9)) : START_MONEY;
      st.level = levelFor(st.totalEarned);
    }

    var ww = raw.world && u.isNum(raw.world.w) ? raw.world.w : G.WORLD_W0;
    var steps = u.clamp(Math.round((ww - G.WORLD_W0) / G.EXPAND_W), 0, 8);
    st.world.w = G.WORLD_W0 + steps * G.EXPAND_W;
    st.cam.x = raw.cam && u.isNum(raw.cam.x) ? u.r2(u.clamp(raw.cam.x, 0, st.world.w)) : 0;
    keepExtras(raw.world, st.world);
    keepExtras(raw.cam, st.cam);

    // Gegenstände
    var seen = {}, maxN = 0, rawItems = Array.isArray(raw.items) ? raw.items : [], needId = [];
    if (rawItems.length > MAX_SAVED_ITEMS) { if (!quiet) warn('zu viele Gegenstände – nur die ersten ' + MAX_SAVED_ITEMS + ' wurden geladen.'); }
    for (i = 0; i < rawItems.length && i < MAX_SAVED_ITEMS; i++) {
      var it = normItem(rawItems[i], st.world.w, quiet);
      if (!it) continue;
      if (!ID_OK.test(it.id) || seen[it.id]) { it.id = ''; needId.push(it); }
      else {
        seen[it.id] = true;
        var m = /^i(\d+)$/.exec(it.id);
        if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      }
      st.items.push(it);
    }
    st.nextId = Math.max(u.isNum(raw.nextId) ? Math.floor(raw.nextId) : 1, maxN + 1, 1);
    for (i = 0; i < needId.length; i++) needId[i].id = 'i' + (st.nextId++);
    // Gefäße auf einer Maschine, die es nicht mehr gibt, kommen auf den Tisch.
    var ids = {};
    for (i = 0; i < st.items.length; i++) ids[st.items[i].id] = st.items[i];
    for (i = 0; i < st.items.length; i++) {
      var s = st.items[i].surface;
      if (s.indexOf('machine:') === 0) {
        var host = ids[s.slice(8)], HT = host && G.ITEM_TYPES[host.type];
        if (!HT || HT.kind !== 'machine' || host === st.items[i]) { st.items[i].surface = 'table'; st.items[i].y = G.TABLE_Y; }
      }
    }

    // Besitz
    var o = u.isObj(raw.owned) ? raw.owned : {};
    st.owned.stock = boolMap(o.stock, function (id) { return !!subInfo(id); });
    st.owned.upgrades = boolMap(o.upgrades);
    st.owned.tools = boolMap(o.tools);
    st.owned.decor = boolMap(o.decor);
    if (u.isObj(o.shop)) for (k in o.shop) {
      var n = Math.floor(+o.shop[k]);
      if (n > 0 && n < 1000) st.owned.shop[k] = n;
    }
    keepExtras(o, st.owned);

    // Laborbuch
    var d = u.isObj(raw.discoveries) ? raw.discoveries : {};
    st.discoveries.substances = stampMap(d.substances, function (id) { return !!subInfo(id); }, 'Stoff', quiet);
    st.discoveries.elements = stampMap(d.elements, isElement, 'Element', quiet);
    st.discoveries.reactions = stampMap(d.reactions, function (id) { return knownIn(G.REACTIONS, id); }, 'Vorgang', quiet);
    st.discoveries.products = stampMap(d.products, function (id) { return knownIn(G.PRODUCTS, id); }, 'Produkt', quiet);
    keepExtras(d, st.discoveries);

    // Freie Felder anderer Module: nur als schlichte Daten übernehmen
    var decals = jsonSafe(raw.decals), orders = jsonSafe(raw.orders);
    st.decals = Array.isArray(decals) ? decals.filter(u.isObj).slice(-120) : [];
    st.orders = Array.isArray(orders) ? orders.filter(u.isObj).slice(0, 20) : [];
    var ach = jsonSafe(raw.achievements), stats = jsonSafe(raw.stats), k;
    st.achievements = {}; st.stats = {};
    if (u.isObj(ach)) for (k in ach) if (u.isNum(ach[k]) && ach[k] > 0) st.achievements[k] = ach[k];
    if (u.isObj(stats)) for (k in stats) {
      if (u.isNum(stats[k]) && stats[k] >= 0) st.stats[k] = stats[k];
      else if (k === 'flames' && u.isObj(stats[k])) { st.stats.flames = {}; for (var f in stats[k]) if (stats[k][f]) st.stats.flames[f] = 1; }
    }
    var t = u.isObj(raw.tutorial) ? raw.tutorial : null;
    if (t) {
      // step ist laut Spezifikation eine Zahl; eine kurze Kennung wird ebenfalls geduldet
      st.tutorial.step = u.isNum(t.step) ? Math.max(0, Math.floor(t.step))
        : (typeof t.step === 'string' && t.step.length <= 40 ? t.step : 0);
      st.tutorial.done = t.done === true;
      st.tutorial.off = t.off === true;
      keepExtras(t, st.tutorial);
    }
    // Felder, die andere Module am Spielstand ablegen, bleiben als schlichte Daten erhalten.
    for (k in raw) {
      if (TOP_KEYS[k] || k.charAt(0) === '_') continue;
      var tv = jsonSafe(raw[k]);
      if (tv !== undefined) st[k] = tv;
    }
    if (!forSave) ensureEssentials(st, quiet);
    return st;
  }

  /* ---- Speichern: Zustand -> schlichtes Objekt (ohne Einstellungen; die liegen im Meta-Platz) -- */
  function pack(st) {
    if (!u.isObj(st)) throw new Error('kein Spielstand');
    var src = {}, k;
    for (k in st) src[k] = st[k];
    src.v = 1;                                   // ein lebender Stand ist immer Version 1
    var out = sanitize(src, st.mode, true, true);
    delete out.settings;
    return out;
  }

  /* ---- Speicherzugriff (mit Ausweichen in den Arbeitsspeicher) ------------------------ */
  var store = null, mem = Object.create(null), failNoted = false;

  function detect() {
    try {
      var ls = window.localStorage;
      if (!ls) return null;
      var probe = 'elements.v1.__probe';
      ls.setItem(probe, '1');
      var ok = ls.getItem(probe) === '1';
      ls.removeItem(probe);
      return ok ? ls : null;
    } catch (e) { return null; }
  }
  function storageFailed(e) {
    store = null;
    save.available = false;
    save.error = e && e.message ? e.message : 'Speicher nicht verfügbar';
    if (!failNoted) {
      failNoted = true;
      warn('Browser-Speicher verweigert das Schreiben – das Spiel läuft ohne dauerhaftes Speichern weiter.');
      G.emit('hint', { text: 'Speichern klappt gerade nicht. Dein Labor bleibt nur erhalten, solange diese Seite offen ist.', kind: 'warn' });
    }
  }
  function read(key) {
    if (store) {
      try { var v = store.getItem(key); if (v != null) return v; }
      catch (e) { storageFailed(e); }
    }
    return key in mem ? mem[key] : null;
  }
  function write(key, str) {
    mem[key] = str;
    if (!store) return false;
    try { store.setItem(key, str); return true; }
    catch (e) { storageFailed(e); return false; }
  }
  function del(key) {
    delete mem[key];
    if (store) { try { store.removeItem(key); } catch (e) { storageFailed(e); } }
  }

  function loadSlot(mode) {
    var str = read(KEY[mode]);
    if (str == null) return null;
    var raw = null;
    try { raw = JSON.parse(str); } catch (e) { raw = null; }
    var st = sanitize(raw, mode, false);
    if (!st) {
      warn('Der Speicherplatz "' + mode + '" war nicht lesbar. Es wird neu begonnen; die alte Fassung liegt unter "' + KEY[mode] + '.bad".');
      write(KEY[mode] + '.bad', str);
      return null;
    }
    return st;
  }

  /** Ersetzt den Inhalt von G.state an Ort und Stelle (Verweise auf G.state bleiben gültig). */
  function adopt(next) {
    var st = G.state, k;
    if (!st || typeof st !== 'object') { G.state = next; return; }
    for (k in st) if (k !== 'settings') delete st[k];
    for (k in next) if (k !== 'settings') st[k] = next[k];
    st.settings = SETTINGS;
  }

  /* ---- öffentliche API ------------------------------------------------------------------ */
  var lastSaveT = -1e9;
  var save = G.save = {
    available: false,       // false: kein dauerhafter Speicher (Spiel läuft trotzdem)
    dirty: false,
    lastSaved: 0,           // Date.now() des letzten erfolgreichen Schreibens
    error: null,
    suspended: false,       // true: now() schreibt nichts (Selbsttests arbeiten auf einem Übungsstand)
    KEYS: KEY,
    INTERVAL: 4000,
  };

  /** Schreibt den aktuellen Spielstand (aktueller Modus) und den Meta-Platz. true = dauerhaft gespeichert. */
  save.now = function () {
    var st = G.state, ok = false;
    if (!st || save.suspended) return false;
    try {
      var slot = pack(st);
      slot.savedAt = Date.now();
      var a = write(KEY[st.mode], JSON.stringify(slot));
      var b = write(KEY.meta, JSON.stringify({ v: 1, lastMode: st.mode, settings: packSettings() }));
      ok = a && b;
    } catch (e) {
      try { console.error('[ELEMENTS] Speichern fehlgeschlagen:', e && e.stack ? e.stack : e); } catch (e2) { /* egal */ }
    }
    save.dirty = false;
    lastSaveT = u.now();
    if (ok) save.lastSaved = Date.now();
    G.emit('save', { ok: ok, available: save.available });
    return ok;
  };
  save.markDirty = function () { save.dirty = true; };
  /** Vom Zeitgeber (und gern auch von der Hauptschleife) aufgerufen: speichert höchstens alle 4 s, wenn nötig. */
  save.tick = function () {
    if (save.dirty && u.now() - lastSaveT >= save.INTERVAL) save.now();
  };
  /** Sofort sichern, falls etwas offen ist (Seite wird verborgen / verlassen). */
  save.flush = function () { if (save.dirty) save.now(); };

  /**
   * Spielstand löschen. Ohne Argument: der aktuelle Modus beginnt neu.
   * 'tycoon' | 'creative': nur dieser Platz. 'all': beide Plätze.
   * Einstellungen bleiben erhalten.
   */
  save.reset = function (mode) {
    var cur = G.state.mode, restart = false, i;
    if (mode === 'all') { for (i = 0; i < MODES.length; i++) del(KEY[MODES[i]]); restart = true; }
    else {
      var m = MODES.indexOf(mode) >= 0 ? mode : cur;
      del(KEY[m]);
      restart = m === cur;
    }
    if (restart) {
      adopt(newGame(cur));
      save.now();
      G.emit('state:load', { reason: 'reset', mode: cur });
      G.emit('mode', { mode: cur, reason: 'reset' });
    }
    return true;
  };

  /** Wechselt den Modus. Der bisherige Stand wird vorher gesichert und bleibt in seinem eigenen Platz. */
  save.switchMode = function (mode) {
    if (MODES.indexOf(mode) < 0) return false;
    if (G.state.mode === mode) return true;
    save.now();
    adopt(loadSlot(mode) || newGame(mode));
    save.now();
    G.emit('state:load', { reason: 'switch', mode: mode });
    G.emit('mode', { mode: mode, reason: 'switch' });
    return true;
  };

  /** Sicherung beider Modi als kopierbarer Text. */
  save.export = function () {
    var cur = G.state.mode, slots = {}, i;
    for (i = 0; i < MODES.length; i++) {
      var m = MODES[i], slot = null;
      if (m === cur) slot = pack(G.state);
      else { var other = loadSlot(m); if (other) slot = pack(other); }
      slots[m] = slot;
    }
    var data = { app: 'elements', v: 1, at: Date.now(), mode: cur, settings: packSettings(), slots: slots };
    return EXPORT_PREFIX + u.b64encode(JSON.stringify(data));
  };

  /** Spielstand aus einem Sicherungstext übernehmen. Erst wird alles geprüft, dann geschrieben. */
  save.import = function (text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'Hier steht noch kein Spielstand.' };
    if (text.length > 3000000) return { ok: false, error: 'Dieser Text ist zu lang für einen Spielstand.' };
    var s = text.trim(), json = null, data = null;
    if (s.indexOf(EXPORT_PREFIX) === 0) json = u.b64decode(s.slice(EXPORT_PREFIX.length));
    else if (s.charAt(0) === '{') json = s;
    else json = u.b64decode(s);
    if (json) { try { data = JSON.parse(json); } catch (e) { data = null; } }
    if (!u.isObj(data) || data.app !== 'elements') return { ok: false, error: 'Das ist kein gültiger ELEMENTS-Spielstand.' };
    if (u.isNum(data.v) && data.v > 1) return { ok: false, error: 'Dieser Spielstand stammt aus einer neueren Spielversion.' };
    if (data.v !== 1 || !u.isObj(data.slots)) return { ok: false, error: 'Der Spielstand ist beschädigt oder unvollständig.' };
    var ready = {}, any = false, i, m;
    for (i = 0; i < MODES.length; i++) {
      m = MODES[i];
      if (data.slots[m] == null) continue;
      var st = sanitize(data.slots[m], m, false);
      if (!st) return { ok: false, error: 'Der Spielstand ist beschädigt oder unvollständig.' };
      ready[m] = st; any = true;
    }
    if (!any) return { ok: false, error: 'Der Spielstand enthält keinen Fortschritt.' };
    applySettings(data.settings);
    for (m in ready) write(KEY[m], JSON.stringify(pack(ready[m])));
    var target = ready[data.mode] ? data.mode : (ready[G.state.mode] ? G.state.mode : Object.keys(ready)[0]);
    adopt(ready[target]);
    save.now();
    G.emit('state:load', { reason: 'import', mode: target });
    G.emit('mode', { mode: target, reason: 'import' });
    return { ok: true, mode: target };
  };

  /* Bausteine für Tests und Selbstprüfung (ohne Zugriff auf den Speicher). */
  save.newGame = newGame;
  save.pack = pack;
  save.sanitize = function (raw, mode) { return sanitize(raw, mode, false); };
  save.serialize = function (st) { return JSON.stringify(pack(st || G.state)); };
  save.parse = function (str, mode) {
    var raw = null;
    try { raw = JSON.parse(str); } catch (e) { return null; }
    return sanitize(raw, mode, true);
  };
  /** Stellt fehlende Grundausstattung im laufenden Spiel wieder her (z. B. nach dem Aufräumen). */
  save.repair = function () { ensureEssentials(G.state, true); save.dirty = true; return G.state; };
  save._reindex = function () { subIndex = null; };

  /* ---- Helfer für Gegenstände (reine Daten; die Welt setzt Physik obendrauf) -------------- */
  var kit = G.itemKit = G.itemKit || {};
  /** Neuer Gegenstand für den aktuellen Spielstand – wird NICHT eingefügt. */
  kit.make = function (type, opts) { return makeItem(G.state, type, opts); };
  /** Neuer Gegenstand, an freier Stelle eingefügt (Ausweichlösung ohne Welt-Modul). Meldet 'item:add'. */
  kit.add = function (type, opts) {
    var it = makeItem(G.state, type, opts);
    if (!it) return null;
    G.state.items.push(it);
    save.dirty = true;
    G.emit('item:add', { item: it });
    return it;
  };
  kit.stockContents = stockContents;
  kit.cleanContents = function (list, cap) { return cleanContents(list, cap, 'Gefäß', true); };
  kit.defaultPhase = defaultPhase;

  /* ---- Start: Speicher prüfen, letzten Stand laden ------------------------------------------ */
  (function init() {
    store = detect();
    save.available = !!store;
    var meta = null, mode = 'tycoon';
    try { meta = JSON.parse(read(KEY.meta) || 'null'); } catch (e) { meta = null; }
    if (u.isObj(meta)) {
      if (MODES.indexOf(meta.lastMode) >= 0) mode = meta.lastMode;
      applySettings(meta.settings);
    }
    var st = null;
    try { st = loadSlot(mode); }
    catch (e) { try { console.error('[ELEMENTS] Laden fehlgeschlagen, es wird neu begonnen:', e && e.stack ? e.stack : e); } catch (e2) { /* egal */ } }
    G.state = st || newGame(mode);
    G.state.settings = SETTINGS;
  })();

  /* ---- Automatisches Speichern ---------------------------------------------------------------- */
  var DIRTY_EVENTS = ['contents', 'item:add', 'item:remove', 'item:drop', 'money', 'sale', 'purchase', 'discovery',
    'level', 'machine:toggle', 'tidy', 'tutorial', 'overflow', 'bang', 'dissolved'];
  for (var i = 0; i < DIRTY_EVENTS.length; i++) G.on(DIRTY_EVENTS[i], save.markDirty);

  try {
    if (typeof window.setInterval === 'function') window.setInterval(function () { save.tick(); }, 1000);
    var doc = window.document;
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'hidden') save.flush(); });
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function () { save.flush(); });
  } catch (e) { /* ohne Zeitgeber speichert die Hauptschleife über G.save.tick() */ }
})(window.G = window.G || {});
