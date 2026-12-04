/* ============================================================================
 * 9. VERKAUF UND WIRTSCHAFT · Aufträge
 *    Kleine Bestellungen von Kunden: "Liefere 80 Einheiten Salzlösung".
 *    Gezählt wird nur, was wirklich über die Verkaufskiste verkauft wurde.
 *    Aufträge sind freiwillig, laufen nie ab und können getauscht werden.
 *    Im Kreativmodus gibt es keine Aufträge.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;
  var ord = G.orders = {};

  /* Wer bestellt was – nur als freundliche Rahmengeschichte. */
  var WHO = {
    salzloesung: ['Die Kochschule', 'übt heute Nudelwasser und braucht Salzlösung.'],
    sole: ['Der Winterdienst', 'taut mit Sole vereiste Wege auf.'],
    zuckerwasser: ['Die Imkerin', 'füttert ihre Bienen im Herbst mit Zuckerwasser.'],
    stille_limonade: ['Der Schulkiosk', 'möchte stille Limonade für die Pause.'],
    limonade: ['Das Sommerfest', 'braucht prickelnde Limonade.'],
    elektrolytgetraenk: ['Der Sportverein', 'bestellt Sportgetränk fürs Training.'],
    brause: ['Der Kiosk am Park', 'will Brause ausschenken.'],
    sprudelwasser: ['Das Café nebenan', 'hat kein Sprudelwasser mehr.'],
    kupfersulfatloesung: ['Die Chemie-AG', 'will blaue Kristalle züchten und braucht die Lösung dafür.'],
    farbwasser_gruen: ['Die Malwerkstatt', 'malt heute eine Wiese.'],
    farbwasser_orange: ['Die Malwerkstatt', 'malt heute einen Sonnenuntergang.'],
    farbwasser_violett: ['Die Malwerkstatt', 'malt heute einen Abendhimmel.'],
    spuelwasser: ['Die Kantine', 'hat einen Berg Geschirr vor sich.'],
    brausepulver: ['Der Süßwarenladen', 'füllt Brausepulver in Tütchen.'],
    zauberschlamm: ['Der Kindergeburtstag', 'wünscht sich Zauberschlamm zum Matschen.'],
    salzkristalle: ['Die Feinkost-Ecke', 'verkauft selbst gezogene Salzkristalle.'],
    kandiszucker: ['Die Teestube', 'braucht Kandis für den Tee.'],
    blaue_kristalle: ['Das Museum', 'sucht blaue Kristalle für die Vitrine.'],
    alaunkristalle: ['Die Kristallsammlerin', 'möchte klare Alaunkristalle.'],
    natriumacetat_kristalle: ['Die Wärmekissen-Werkstatt', 'füllt Taschenwärmer mit Natriumacetat.'],
    eisenvitriol: ['Die Gärtnerei', 'braucht Eisenvitriol gegen Moos im Rasen.'],
    silberkristalle: ['Die Goldschmiedin', 'möchte feine Silberkristalle verarbeiten.'],
  };

  function S() { return G.state; }
  function active() { return !!(S() && S().mode !== 'creative'); }
  function raw() { var s = S(); if (!Array.isArray(s.orders)) s.orders = []; return s.orders; }
  function product(id) { var P = G.PRODUCTS || []; for (var i = 0; i < P.length; i++) if (P[i].id === id) return P[i]; return null; }
  function disc(kind) { return (S().discoveries && S().discoveries[kind]) || {}; }
  function level() { return G.economy ? G.economy.levelInfo().level : 1; }
  function rnd() { return (ord._rnd || Math.random)(); }
  function pick(list) { return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]; }
  function dirty() { if (G.save) { if (G.save.markDirty) G.save.markDirty(); else G.save.dirty = true; } }

  /** Steht im Labor ein Gerät, das diese Fähigkeit liefert (z. B. 'heat')? */
  ord.hasDevice = function (what) {
    var items = (S() && S().items) || [];
    for (var i = 0; i < items.length; i++) {
      var T = G.ITEM_TYPES[items[i].type];
      if (T && T.provides && T.provides.indexOf(what) >= 0) return true;
    }
    return false;
  };
  function hasSub(id) {
    var s = G.SUB[id];
    if (!s) return false;
    if (S().owned && S().owned.stock && S().owned.stock[id]) return true;
    if (s.kind === 'element') return true;
    return !!disc('substances')[id];
  }
  /** Kann der Spieler dieses Produkt mit dem, was er hat, herstellen? */
  ord.canMake = function (p) {
    if (!p || !(p.valuePerUnit > 0) || !p.recipe || !p.recipe.length) return false;
    var needsHeat = false;
    for (var i = 0; i < p.recipe.length; i++) {
      if (!hasSub(p.recipe[i].id)) return false;
      if (p.recipe[i].phase === 'crystal') needsHeat = true;
    }
    return !needsHeat || ord.hasDevice('heat');
  };

  function isLiquid(p) { return p.recipe.some(function (r) { return r.phase === 'liquid'; }); }
  function biggestVessel() {
    var best = 100, items = (S() && S().items) || [];
    items.forEach(function (it) { var T = G.ITEM_TYPES[it.type]; if (T && T.kind === 'vessel' && T.capacity > best) best = T.capacity; });
    return best;
  }
  function amountFor(p) {
    if (isLiquid(p)) {
      var cap = biggestVessel();
      return pick(cap >= 200 ? [80, 120, 160, 200] : [60, 80, 100, 120]);
    }
    return pick(p.valuePerUnit >= 1 ? [6, 8, 10, 12] : [10, 15, 20]);
  }
  function rewardFor(p, need) { return Math.max(5, Math.round(need * p.valuePerUnit * 0.75 + 3 + 2 * level())); }

  function make(p) {
    var need = amountFor(p);
    return { id: 'o' + Math.floor(rnd() * 1e9).toString(36) + (u.now ? Math.floor(u.now()) % 100000 : 0), product: p.id, need: need, have: 0, reward: rewardFor(p, need) };
  }
  function valid(o) {
    return o && typeof o.id === 'string' && product(o.product) && u.isNum(o.need) && o.need > 0 && u.isNum(o.reward) && o.reward >= 0;
  }
  ord.max = function () { return active() ? (level() >= 2 ? 3 : 2) : 0; };

  /** Füllt freie Plätze auf. Gibt die neu entstandenen Aufträge zurück. */
  ord.ensure = function () {
    var list = raw(), i, added = [];
    for (i = list.length - 1; i >= 0; i--) {
      if (!valid(list[i])) { list.splice(i, 1); continue; }
      list[i].have = u.clamp(u.isNum(list[i].have) ? list[i].have : 0, 0, list[i].need);
    }
    if (!active()) return added;
    var max = ord.max(), guard = 0;
    while (list.length < max && guard++ < 12) {
      var taken = {}; list.forEach(function (o) { taken[o.product] = 1; });
      if (ord._last) taken[ord._last] = 1;
      var pool = (G.PRODUCTS || []).filter(function (p) { return !taken[p.id] && ord.canMake(p); });
      if (!pool.length) pool = (G.PRODUCTS || []).filter(function (p) { return !list.some(function (o) { return o.product === p.id; }) && ord.canMake(p); });
      if (!pool.length) break;
      var known = disc('products');
      var fresh = pool.filter(function (p) { return !known[p.id]; }), old = pool.filter(function (p) { return known[p.id]; });
      var hasFresh = list.some(function (o) { return !known[o.product]; });
      // höchstens ein Auftrag für etwas noch nie Hergestelltes – der Rest ist Vertrautes
      var from = (!hasFresh && fresh.length && (list.length > 0 || !old.length)) ? fresh : (old.length ? old : fresh);
      var o = make(pick(from));
      list.push(o); added.push(o);
    }
    if (added.length) {
      dirty();
      added.forEach(function (o) { G.emit('order:new', { order: ord.view(o) }); });
    }
    return added;
  };

  ord.view = function (o) {
    var p = product(o.product) || { name: o.product, recipe: [] }, w = WHO[o.product] || ['Ein Kunde', 'hat eine Bestellung aufgegeben.'];
    return {
      id: o.id, product: p, name: p.name, who: w[0], why: w[1], need: o.need, have: u.r2(o.have || 0),
      left: u.r2(Math.max(0, o.need - (o.have || 0))), progress: u.clamp((o.have || 0) / o.need, 0, 1), reward: o.reward,
      known: !!disc('products')[o.product],
      parts: (p.recipe || []).map(function (r) { return G.SUB[r.id] ? G.SUB[r.id].name : r.id; }),
      needsHeat: (p.recipe || []).some(function (r) { return r.phase === 'crystal'; }),
    };
  };
  /** Offene Aufträge als Anzeigeobjekte. */
  ord.list = function () { return active() ? raw().filter(valid).map(ord.view) : []; };
  /** Welcher Auftrag würde von einem Verkauf dieses Produkts profitieren? */
  ord.forProduct = function (pid) {
    if (!active()) return null;
    var l = raw();
    for (var i = 0; i < l.length; i++) if (valid(l[i]) && l[i].product === pid && l[i].have < l[i].need) return ord.view(l[i]);
    return null;
  };
  /** Gibt es für diesen Auftrag überhaupt ein anderes herstellbares Produkt? */
  ord.canSwap = function (id) {
    var l = raw(), taken = {};
    l.forEach(function (o) { taken[o.product] = 1; });
    return active() && l.some(function (o) { return o.id === id; }) &&
      (G.PRODUCTS || []).some(function (p) { return !taken[p.id] && ord.canMake(p); });
  };
  /** Auftrag gegen einen anderen tauschen (kostet nichts). null, wenn es nichts anderes gibt. */
  ord.swap = function (id) {
    var l = raw();
    if (!ord.canSwap(id)) return null;
    for (var i = 0; i < l.length; i++) {
      if (l[i].id !== id) continue;
      ord._last = l[i].product;
      l.splice(i, 1);
      var added = ord.ensure();
      ord._last = null;
      dirty();
      return added[0] ? ord.view(added[0]) : null;
    }
    return null;
  };

  /* Verkäufe zählen: nur echte Produkte, nur was die Kiste wirklich gebucht hat. */
  function onSale(p) {
    if (!active() || !p || !p.lines) return;
    var l = raw(), done = [];
    p.lines.forEach(function (line) {
      if (!line.product || !(line.amount > 0)) return;
      for (var i = 0; i < l.length; i++) {
        var o = l[i];
        if (!valid(o) || o.product !== line.id || o.have >= o.need) continue;
        var add = Math.min(line.amount, o.need - o.have);
        o.have = u.r2(o.have + add);
        if (o.need - o.have < 0.05) { o.have = o.need; done.push(o); }
        else G.emit('order:progress', { order: ord.view(o), added: add });
        break;
      }
    });
    if (!done.length) { dirty(); return; }
    done.forEach(function (o) {
      var v = ord.view(o), i = l.indexOf(o);
      if (i >= 0) l.splice(i, 1);
      ord._last = o.product;
      if (G.economy) G.economy.addMoney(o.reward, 'order');
      G.emit('order:done', { order: v, reward: o.reward });
    });
    ord.ensure();
    ord._last = null;
    dirty();
    if (G.save && G.save.now) G.save.now();
  }
  G.on('sale', onSale);
  G.on('autosale', onSale);        // der Abfüllautomat liefert ebenfalls auf Aufträge

  function refresh() { if (S()) ord.ensure(); }
  G.on('state:load', refresh);
  G.on('boot', refresh);
  G.on('mode', refresh);
  G.on('level', refresh);
  G.on('purchase', refresh);
})(window.G = window.G || {});
