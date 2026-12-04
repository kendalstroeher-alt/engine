/* ============================================================================
 * 9b. ERFOLGE (G.achievements)
 *     Ziele mit kleiner Belohnung. Gezählt wird nur, was wirklich passiert ist:
 *     Entdeckungen aus dem Laborbuch, echte Verkäufe, erfüllte Aufträge.
 *     Zähler stehen in state.stats, Geschafftes in state.achievements.
 *     Im Kreativmodus gibt es kein Geld dafür.
 * ========================================================================== */
(function (G) {
  'use strict';
  var A = G.achievements = {};
  function S() { return G.state; }
  function stats() { var s = S(); if (!s.stats || typeof s.stats !== 'object') s.stats = {}; return s.stats; }
  function got() { var s = S(); if (!s.achievements || typeof s.achievements !== 'object') s.achievements = {}; return s.achievements; }
  function count(kind) { var d = S().discoveries && S().discoveries[kind]; return d ? Object.keys(d).length : 0; }
  function stat(k) { return +stats()[k] || 0; }
  function flames() { var f = stats().flames; return f ? Object.keys(f).length : 0; }
  function devices() {
    var seen = {}, n = 0, l = S().items || [];
    for (var i = 0; i < l.length; i++) { var T = G.ITEM_TYPES[l[i].type]; if (T && T.kind === 'machine' && !seen[T.id]) { seen[T.id] = 1; n++; } }
    return n;
  }
  function crystalProducts() {
    var d = (S().discoveries && S().discoveries.products) || {}, n = 0;
    (G.PRODUCTS || []).forEach(function (p) { if (d[p.id] && p.recipe.some(function (r) { return r.phase === 'crystal'; })) n++; });
    return n;
  }
  function furnaceReactions() {
    var d = (S().discoveries && S().discoveries.reactions) || {}, n = 0;
    (G.REACTIONS || []).forEach(function (r) { if (d[r.id] && r.where === 'furnace') n++; });
    return n;
  }

  /* id, Name, Text, Ziel, Belohnung in €, Zähler */
  var LIST = [
    ['sale1', 'Erstes Geld', 'Verkaufe dein erstes Produkt über die Kiste.', 1, 5, function () { return stat('sales'); }],
    ['sale25', 'Stammlieferant', 'Verkaufe 25-mal von Hand.', 25, 60, function () { return stat('sales'); }],
    ['prod5', 'Kleines Sortiment', 'Stelle 5 verschiedene Produkte her.', 5, 20, function () { return count('products'); }],
    ['prod12', 'Großes Sortiment', 'Stelle 12 verschiedene Produkte her.', 12, 80, function () { return count('products'); }],
    ['prodAll', 'Alles im Angebot', 'Stelle jedes Produkt des Spiels einmal her.', function () { return (G.PRODUCTS || []).length; }, 300, function () { return count('products'); }],
    ['rx5', 'Neugierig', 'Entdecke 5 Vorgänge.', 5, 15, function () { return count('reactions'); }],
    ['rx20', 'Forschergeist', 'Entdecke 20 Vorgänge.', 20, 70, function () { return count('reactions'); }],
    ['rx50', 'Laborprofi', 'Entdecke 50 Vorgänge.', 50, 250, function () { return count('reactions'); }],
    ['el10', 'Elementesammler', 'Untersuche 10 Elemente aus dem Periodensystem.', 10, 10, function () { return count('elements'); }],
    ['el50', 'Halbe Tafel', 'Untersuche 50 Elemente.', 50, 60, function () { return count('elements'); }],
    ['el118', 'Die ganze Tafel', 'Untersuche alle 118 Elemente.', 118, 250, function () { return count('elements'); }],
    ['ord1', 'Zufriedener Kunde', 'Erfülle deinen ersten Auftrag.', 1, 10, function () { return stat('orders'); }],
    ['ord10', 'Guter Ruf', 'Erfülle 10 Aufträge.', 10, 80, function () { return stat('orders'); }],
    ['ord30', 'Stadtbekannt', 'Erfülle 30 Aufträge.', 30, 250, function () { return stat('orders'); }],
    ['crystal', 'Kristallzüchter', 'Züchte Kristalle durch Eindampfen und verkaufe sie.', 1, 25, crystalProducts],
    ['flame3', 'Feuerwerker', 'Sieh 3 verschiedene Flammenfarben am Brenner.', 3, 40, flames],
    ['bang', 'Bumm!', 'Lass es einmal richtig knallen.', 1, 25, function () { return stat('bangs'); }],
    ['alloy', 'Metallgießer', 'Schmilz im Ofen eine Legierung zusammen.', 1, 60, furnaceReactions],
    ['auto1', 'Läuft von allein', 'Lass den Abfüllautomaten zum ersten Mal selbst verkaufen.', 1, 40, function () { return stat('autosales'); }],
    ['auto50', 'Kleine Fabrik', 'Lass den Automaten 50-mal verkaufen.', 50, 150, function () { return stat('autosales'); }],
    ['dev4', 'Gut ausgestattet', 'Stelle 4 verschiedene Geräte in dein Labor.', 4, 80, devices],
    ['earn1000', 'Vierstellig', 'Verdiene insgesamt 1.000 €.', 1000, 50, function () { return Math.floor(S().totalEarned || 0); }],
    ['level5', 'Aufgestiegen', 'Erreiche Stufe 5.', 5, 120, function () { return G.economy ? G.economy.levelInfo().level : 1; }],
  ];
  function need(a) { return typeof a[3] === 'function' ? a[3]() : a[3]; }

  /** Alle Erfolge als Anzeigeobjekte. */
  A.list = function () {
    var g = got();
    return LIST.map(function (a) {
      var n = need(a), have = Math.min(n, Math.max(0, a[5]() || 0));
      return { id: a[0], name: a[1], text: a[2], need: n, have: have, reward: a[4], done: !!g[a[0]], progress: g[a[0]] ? 1 : (n > 0 ? have / n : 0) };
    });
  };

  var busy = false;
  /** Prüft alle Ziele. quiet: mehrere auf einmal nur als eine Meldung (beim Laden alter Spielstände). */
  A.check = function (quiet) {
    if (busy || !S()) return 0;
    busy = true;
    var g = got(), fresh = [], sum = 0, tycoon = S().mode !== 'creative', i;
    try {
      for (i = 0; i < LIST.length; i++) {
        var a = LIST[i];
        if (g[a[0]] || !((a[5]() || 0) >= need(a)) || !(need(a) > 0)) continue;
        g[a[0]] = Date.now();
        var reward = tycoon ? a[4] : 0;
        fresh.push({ ach: { id: a[0], name: a[1], text: a[2] }, reward: reward }); sum += reward;
      }
      if (fresh.length) {
        if (G.save) G.save.dirty = true;
        if (sum > 0 && G.economy) G.economy.addMoney(sum, 'achievement');
        if (quiet && fresh.length > 1) G.emit('achievement', { quiet: true, count: fresh.length, reward: sum });
        else fresh.forEach(function (f) { G.emit('achievement', f); });
      }
    } finally { busy = false; }
    return fresh.length;
  };

  function bump(k) { return function () { var s = stats(); s[k] = (+s[k] || 0) + 1; if (G.save) G.save.dirty = true; A.check(); }; }
  G.on('sale', function (p) { if (p && p.total > 0) bump('sales')(); });
  G.on('autosale', bump('autosales'));
  G.on('order:done', bump('orders'));
  G.on('bang', bump('bangs'));
  G.on('flame:test', function (p) { var s = stats(); s.flames = s.flames || {}; if (p && p.sym) s.flames[p.sym] = 1; A.check(); });
  ['discovery', 'level', 'purchase', 'money'].forEach(function (e) { G.on(e, function () { A.check(); }); });
  G.on('boot', function () { A.check(true); });
  G.on('state:load', function () { A.check(true); });
})(window.G = window.G || {});
