/* ============================================================================
 * 3. WIRTSCHAFT · Verkauf über die Kiste, Laden, Geld und Stufen (G.economy)
 *
 *    Regeln (R18, R20):
 *    - Tycoon: Rohstoffe (Wasser, Salz, Elementproben …) sind gratis und
 *      bringen beim Verkauf nichts ein. Geld gibt es für hergestellte Produkte
 *      und Stoffe mit eigenem Wert sowie als Bonus für Entdeckungen. Wasser
 *      und Kochsalz gehen nie aus – man kann sich nicht festfahren.
 *    - Kreativ: alles im Laden ist gratis, Stufen spielen keine Rolle, das
 *      Geld ist unbegrenzt (intern eine feste Zahl, die Anzeige zeigt "∞").
 *      Mit der Einstellung rawSale haben auch Rohstoffe einen Symbolpreis.
 *    - Verkaufen und Kaufen sind unteilbar: entweder ganz oder gar nicht,
 *      Geld wird genau einmal gebucht, ein Doppeltipp kauft nie doppelt.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;
  var eco = G.economy = G.economy || {};

  var RAW_PRICE = 0.05;        // € je Einheit Rohstoff im Kreativmodus mit rawSale
  var BUY_LOCK_MS = 400;       // Sperre gegen Doppeltipps
  var lastBuyT = -1e9;

  function S() { return G.state; }
  function creative() { return S().mode === 'creative'; }
  function typeOf(item) { return item ? G.ITEM_TYPES[item.type] : null; }

  /** Nimmt eine Gegenstands-ID oder den Gegenstand selbst. */
  function resolve(ref) {
    if (ref && typeof ref === 'object') return ref;
    if (ref == null) return null;
    if (G.world && typeof G.world.get === 'function') {
      try { var w = G.world.get(ref); if (w) return w; } catch (e) { /* weiter unten suchen */ }
    }
    var items = S().items || [];
    for (var i = 0; i < items.length; i++) if (items[i] && items[i].id === ref) return items[i];
    return null;
  }
  function itemCount() {
    if (G.world && typeof G.world.items === 'function') {
      try { var l = G.world.items(); if (Array.isArray(l)) return l.length; } catch (e) { /* Spielstand zählt */ }
    }
    return (S().items || []).length;
  }
  function entryOf(id) {
    var list = G.SHOP || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  /* ---- Stufen ----------------------------------------------------------------- */
  function levelAt(total) {
    var L = G.LEVELS || [], idx = 0;
    for (var i = 0; i < L.length; i++) if (total >= L[i].at) idx = i;
    return idx;
  }
  var nextProto = { valueOf: function () { return this.at; }, toString: function () { return String(this.at); } };

  /**
   * { level, name, next, progress 0..1, total, nextAt, nextName, missing }
   * next: nächste Stufe als { n, name, at, missing } (als Zahl gelesen = Schwelle in €) oder null.
   */
  eco.levelInfo = function () {
    var L = G.LEVELS || [{ n: 1, name: 'Labor', at: 0 }], s = S();
    var total = u.isNum(s.totalEarned) ? s.totalEarned : 0;
    if (creative()) {
      var top = L[L.length - 1];
      return { level: top.n, name: top.name, next: null, progress: 1, total: total, nextAt: null, nextName: null, missing: 0, creative: true };
    }
    var idx = levelAt(total), cur = L[idx], nx = L[idx + 1] || null, next = null;
    if (nx) {
      next = Object.create(nextProto);
      next.n = nx.n; next.name = nx.name; next.at = nx.at; next.missing = u.r2(Math.max(0, nx.at - total));
    }
    return {
      level: cur.n, name: cur.name, next: next,
      progress: nx ? u.clamp01((total - cur.at) / Math.max(1e-9, nx.at - cur.at)) : 1,
      total: total, nextAt: nx ? nx.at : null, nextName: nx ? nx.name : null, missing: next ? next.missing : 0,
    };
  };
  function syncLevel(events) {
    var s = S();
    if (creative()) return;
    var L = G.LEVELS || [], lv = L.length ? L[levelAt(s.totalEarned || 0)] : null;
    if (!lv) return;
    if (lv.n > s.level) { s.level = lv.n; events.push(['level', { level: lv.n, name: lv.name }]); }
    else s.level = lv.n;
  }

  /* ---- Geld --------------------------------------------------------------------- */
  /** Bucht n € (ohne Ereignisse zu verschicken) und legt die fälligen Ereignisse in `events`. */
  function book(n, why, events) {
    var s = S();
    n = u.r2(n);
    if (creative()) {                       // Kontostand bleibt fest; die Oberfläche zeigt "∞"
      events.push(['money', { money: s.money, delta: n, why: why || null, creative: true }]);
      return;
    }
    var before = s.money;
    s.money = u.r2(Math.max(0, (u.isNum(s.money) ? s.money : 0) + n));
    if (n > 0 && why !== 'dev' && why !== 'refund') s.totalEarned = u.r2((u.isNum(s.totalEarned) ? s.totalEarned : 0) + n);
    events.push(['money', { money: s.money, delta: u.r2(s.money - before), why: why || null }]);
    syncLevel(events);
  }
  function send(events) { for (var i = 0; i < events.length; i++) G.emit(events[i][0], events[i][1]); }

  /** Geld gutschreiben (n > 0) oder abziehen (n < 0, nie unter 0). Meldet 'money' und ggf. 'level'. */
  eco.addMoney = function (n, why) {
    n = +n;
    if (!u.isNum(n) || n === 0) return S().money;
    var events = [];
    book(n, why, events);
    if (G.save) G.save.dirty = true;
    send(events);
    return S().money;
  };
  /** Kontostand als Text: "13,50 €" bzw. "∞" im Kreativmodus. */
  eco.moneyText = function () { return creative() ? '∞' : u.money(S().money); };

  /* ---- Verkauf --------------------------------------------------------------------- */
  /**
   * Was die Kiste für den Inhalt zahlt.
   * { lines:[{name, amount, unit, total, note?}], product|null, total, keepsVessel,
   *   sellable, hint|null, reason|null, itemName }
   */
  eco.appraise = function (ref) {
    var item = resolve(ref);
    var out = { lines: [], product: null, total: 0, keepsVessel: true, sellable: false, hint: null, reason: null, itemName: '' };
    if (!item) { out.reason = 'missing'; out.hint = 'Dieses Gefäß gibt es nicht mehr.'; return out; }
    var T = typeOf(item);
    out.itemName = G.itemKit.name(item);
    out.keepsVessel = !(T && T.kind === 'sample');
    if (G.chem.isInfinite(item)) {
      out.reason = 'stock';
      out.hint = 'Vorratsbehälter gehören zum Labor. Fülle etwas in ein Gefäß um und verkaufe das.';
      return out;
    }
    var a = G.chem.appraise(item), sum = 0, i;
    out.product = a.product;
    for (i = 0; i < a.lines.length; i++) {
      var l = a.lines[i], line = {};
      for (var k in l) line[k] = l[k];
      if (!(line.unit > 0) && !line.product) {
        if (creative() && S().settings && S().settings.rawSale === true) {
          line.unit = RAW_PRICE; line.total = u.r2(line.amount * RAW_PRICE); line.note = 'Kreativmodus: Symbolpreis';
        } else line.note = 'Rohstoff – kein Verkaufswert';
      }
      sum += line.total;
      out.lines.push(line);
    }
    out.total = u.r2(sum);
    out.sellable = out.total > 0;
    if (!out.lines.length) { out.reason = 'empty'; out.hint = 'Hier ist nichts drin, was du verkaufen könntest.'; }
    else if (!out.sellable) {
      out.reason = 'worthless';
      out.hint = a.hint || 'Rohstoffe sind gratis und bringen nichts ein. Stelle daraus erst ein Produkt her.';
    }
    return out;
  };

  /**
   * Verkauft den Inhalt eines Gefäßes: entfernt genau das Bewertete, bucht den
   * Betrag einmal und meldet 'sale' und 'money'. Das Gefäß bleibt (Proben
   * werden mitverkauft). { ok, total, lines, product?, reason?, message? }
   */
  eco.sell = function (ref) {
    var item = resolve(ref), a = eco.appraise(item);
    if (!a.sellable) return { ok: false, total: 0, lines: a.lines, reason: a.reason || 'worthless', message: a.hint };
    var removed = G.chem.empty(item);
    if (!removed.length) return { ok: false, total: 0, lines: [], reason: 'empty', message: 'Hier ist nichts drin, was du verkaufen könntest.' };
    var events = [];
    book(a.total, 'sale', events);
    if (G.save) G.save.dirty = true;
    G.emit('sale', { total: a.total, lines: a.lines, item: item, product: a.product });
    send(events);
    if (a.product) G.discover('products', a.product.id);
    if (!a.keepsVessel && G.world && typeof G.world.remove === 'function') {
      try { G.world.remove(item.id); } catch (e) { console.error('[ELEMENTS] Probe konnte nach dem Verkauf nicht entfernt werden:', e); }
    }
    if (G.save && G.save.now) G.save.now();
    return { ok: true, total: a.total, lines: a.lines, product: a.product, removed: removed };
  };

  /* ---- Laden ------------------------------------------------------------------------- */
  /** Ist der Eintrag vollständig und lieferbar? (Unvollständige Einträge werden nie angeboten.) */
  function deliverable(e) {
    var g = e && e.gives;
    if (!e || typeof e.id !== 'string' || !u.isObj(g) || !u.isNum(e.price) || e.price < 0) return false;
    if (g.item) return !!G.ITEM_TYPES[g.item];
    if (g.stock) return !!(G.SUB[g.stock] && G.ITEM_TYPES.stock);
    if (g.upgrade) return typeof g.upgrade === 'string';
    if (g.expand) return u.isNum(+g.expand) && +g.expand > 0;
    if (g.decor) return typeof g.decor === 'string';
    return false;
  }
  function maxOf(e) { return u.isNum(e.max) && e.max > 0 ? Math.floor(e.max) : 1; }

  /** Preis in € (im Kreativmodus 0). Unbekannter Eintrag: 0. */
  eco.price = function (shopId) {
    var e = entryOf(shopId);
    if (!e || creative()) return 0;
    return u.isNum(e.price) && e.price > 0 ? u.r2(e.price) : 0;
  };
  /** Wie oft der Eintrag schon gekauft wurde. */
  eco.owned = function (shopId) {
    var o = S().owned && S().owned.shop;
    return (o && o[shopId]) || 0;
  };

  /** { ok, reason?, message? } – reason: 'money' | 'level' | 'max' | 'limit' | 'unknown' */
  eco.canBuy = function (shopId) {
    var e = entryOf(shopId), s = S();
    if (!e || !deliverable(e)) return { ok: false, reason: 'unknown', message: 'Das gibt es im Laden gerade nicht.' };
    var g = e.gives, cr = creative(), count = eco.owned(shopId);
    if (g.stock && s.owned.stock && s.owned.stock[g.stock]) return { ok: false, reason: 'max', message: 'Steht schon in deinem Regal.' };
    if (g.upgrade && s.owned.upgrades && s.owned.upgrades[g.upgrade]) return { ok: false, reason: 'max', message: 'Hast du schon.' };
    if (g.decor && s.owned.decor && s.owned.decor[g.decor]) return { ok: false, reason: 'max', message: 'Hast du schon.' };
    if (!(cr && g.item) && count >= maxOf(e)) {
      return { ok: false, reason: 'max', message: maxOf(e) === 1 ? 'Hast du schon.' : 'Mehr davon passt nicht in dein Labor.' };
    }
    var lv = Math.max(1, Math.round(+e.level || 1));
    if (!cr && lv > (s.level || 1)) {
      var L = G.LEVELS || [], name = '';
      for (var i = 0; i < L.length; i++) if (L[i].n === lv) name = L[i].name;
      return { ok: false, reason: 'level', message: 'Ab Stufe ' + lv + (name ? ' (' + name + ')' : '') + ' erhältlich.' };
    }
    var spawns = g.item || g.stock || (g.decor && G.ITEM_TYPES[g.decor]);
    if (spawns && itemCount() >= G.LIMITS.items) {
      return { ok: false, reason: 'limit', message: 'Dein Labor ist voll. Räume erst etwas weg.' };
    }
    var price = eco.price(shopId);
    if (!cr && s.money + 1e-9 < price) {
      return { ok: false, reason: 'money', message: 'Dir fehlen noch ' + u.money(price - s.money) + '.' };
    }
    return { ok: true };
  };

  function spawn(type, opts) {
    if (G.world && typeof G.world.spawn === 'function') {
      try { return G.world.spawn(type, opts) || null; }
      catch (e) { console.error('[ELEMENTS] G.world.spawn ist fehlgeschlagen:', e && e.stack ? e.stack : e); return null; }
    }
    if (itemCount() >= G.LIMITS.items) return null;        // Ausweichlösung ohne Welt-Modul
    return G.itemKit.add(type, opts);
  }

  /**
   * Kauft einen Laden-Eintrag: erst liefern, dann abbuchen – schlägt die
   * Lieferung fehl, kostet es nichts. Ein zweiter Aufruf innerhalb von 400 ms
   * wird ignoriert (reason 'busy'). { ok, reason?, message?, item?, price? }
   */
  eco.buy = function (shopId) {
    var now = u.now();
    if (now - lastBuyT < BUY_LOCK_MS && now >= lastBuyT) return { ok: false, reason: 'busy' };
    var can = eco.canBuy(shopId);
    if (!can.ok) return can;
    lastBuyT = now;
    var e = entryOf(shopId), g = e.gives, s = S(), price = eco.price(shopId), item = null;
    var full = { ok: false, reason: 'limit', message: 'Dafür ist gerade kein Platz im Labor.' };

    if (g.item) {
      item = spawn(g.item, {});
      if (!item) return full;
    } else if (g.stock) {
      item = spawn('stock', { sub: g.stock, surface: 'shelf' });
      if (!item) return full;
      if (!item.sub) item.sub = g.stock;
      if (!Array.isArray(item.contents) || !item.contents.length) item.contents = G.itemKit.stockContents(g.stock);
      s.owned.stock = s.owned.stock || {};
      s.owned.stock[g.stock] = true;
      G.discover('substances', g.stock, { silent: true });
    } else if (g.upgrade) {
      s.owned.upgrades = s.owned.upgrades || {};
      s.owned.upgrades[g.upgrade] = true;
    } else if (g.expand) {
      s.world.w = (u.isNum(s.world.w) ? s.world.w : G.WORLD_W0) + G.EXPAND_W * Math.max(1, Math.round(+g.expand));
    } else if (g.decor) {
      if (G.ITEM_TYPES[g.decor]) { item = spawn(g.decor, {}); if (!item) return full; }
      s.owned.decor = s.owned.decor || {};
      s.owned.decor[g.decor] = true;
    }
    s.owned.shop = s.owned.shop || {};
    s.owned.shop[shopId] = eco.owned(shopId) + 1;

    var events = [];
    if (price > 0) book(-price, 'buy', events);
    if (G.save) G.save.dirty = true;
    G.emit('purchase', { id: shopId, entry: e, item: item, price: price });
    send(events);
    if (g.expand) G.emit('world:expand', { w: s.world.w });
    if (G.save && G.save.now) G.save.now();
    return { ok: true, item: item, price: price };
  };

  /**
   * Der Katalog für die Laden-Ansicht: nur lieferbare Einträge, jeweils mit
   * Preis, Besitz und Kaufbarkeit.
   * [{ id, entry, name, desc, cat, price, level, owned, max, can:{ok,reason?,message?} }]
   */
  eco.catalog = function () {
    var out = [], list = G.SHOP || [], seen = {};
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!deliverable(e) || seen[e.id]) continue;
      seen[e.id] = true;
      out.push({
        id: e.id, entry: e, name: e.name || e.id, desc: e.desc || '', cat: e.cat || 'sonstiges',
        price: eco.price(e.id), level: Math.max(1, Math.round(+e.level || 1)),
        owned: eco.owned(e.id), max: maxOf(e), can: eco.canBuy(e.id),
      });
    }
    return out;
  };
  eco.entry = entryOf;

  /** Die Spielregeln in kurzen Sätzen (für Hilfe, Laden und Verkaufsdialog). */
  eco.rules = function () {
    if (creative()) {
      return [
        'Kreativmodus: Alles im Laden ist gratis, Geld ist unbegrenzt.',
        'Alle 118 Elemente stehen dir als kostenlose Proben zur Verfügung.',
        'Es gibt keine Pflichtaufgaben – probiere aus, was dich interessiert.',
      ];
    }
    return [
      'Wasser, Kochsalz und Elementproben sind gratis – dafür zahlt die Kiste nichts.',
      'Geld gibt es für das, was du daraus herstellst, zum Beispiel eine klare Salzlösung.',
      'Neue Entdeckungen bringen einmalig einen Bonus.',
      'Verkauft wird nur der Inhalt. Dein Gefäß behältst du.',
    ];
  };
  eco.RAW_PRICE = RAW_PRICE;

  // Beim Start: Vorrats-Einträge aus den Stoffdaten nachziehen, Stufe abgleichen.
  G.on('boot', function () {
    if (G.refreshShop) G.refreshShop();
    var ev = [];
    syncLevel(ev);
  });
})(window.G = window.G || {});
