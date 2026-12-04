/* ============================================================================
 * 1. DATEN · Gegenstände, Laden und Stufen
 *
 *    G.ITEM_TYPES  Gefäße, Vorratsbehälter, Proben, Werkzeuge, Geräte, feste
 *                  Einbauten. Geometrie in lokalen Koordinaten: Ursprung =
 *                  Mitte der Standfläche, y nach oben negativ (Spez. §4.5).
 *    G.SHOP        Katalog als schlichtes Array – weitere Einträge dürfen vor
 *                  dem Start einfach angehängt werden (G.SHOP.push({...})).
 *    G.LEVELS      Laborstufen nach insgesamt verdientem Geld.
 *    G.itemKit     kleine Helfer rund um Typen (Variante, Name, Füllhöhe).
 * ========================================================================== */
(function (G) {
  'use strict';

  /* ---- Gefäße -------------------------------------------------------------
   * profile: halbe Innenbreite von unten (t=0) nach oben (t=1) als Anteil von
   *          innerW/2 – daraus zeichnet der Renderer jedes Gefäß.
   * fullT:   Füllhöhe (Anteil von innerH), die 100 % der Kapazität entspricht.
   * marks:   Skalenstriche in Einheiten.                                     */
  var TYPES = {
    beaker100: {
      id: 'beaker100', name: 'Becherglas', kind: 'vessel', shape: 'beaker',
      w: 64, h: 84, capacity: 100, open: true,
      mouth: { x0: -28, x1: 28, y: -84 },
      profile: [[0, 0.86], [0.06, 1], [1, 1]],
      innerW: 56, innerH: 76, innerBottom: -4, fullT: 0.9, marks: [25, 50, 75, 100],
      pourable: true,
      desc: 'Der Klassiker mit Ausguss. Fasst 100 Einheiten.',
    },
    beaker250: {
      id: 'beaker250', name: 'Großes Becherglas', kind: 'vessel', shape: 'beaker',
      w: 88, h: 116, capacity: 250, open: true,
      mouth: { x0: -40, x1: 40, y: -116 },
      profile: [[0, 0.88], [0.05, 1], [1, 1]],
      innerW: 80, innerH: 106, innerBottom: -5, fullT: 0.9, marks: [50, 100, 150, 200, 250],
      pourable: true,
      desc: 'Viel Platz für große Ansätze. Fasst 250 Einheiten.',
    },
    flask150: {
      id: 'flask150', name: 'Erlenmeyerkolben', kind: 'vessel', shape: 'flask',
      w: 84, h: 108, capacity: 150, open: true,
      mouth: { x0: -14, x1: 14, y: -108 },
      profile: [[0, 0.9], [0.05, 1], [0.1, 1], [0.68, 0.3], [0.93, 0.3], [1, 0.36]],
      innerW: 76, innerH: 100, innerBottom: -4, fullT: 0.72, marks: [50, 100, 150],
      pourable: true,
      desc: 'Kegelförmiger Kolben mit schmalem Hals. Fasst 150 Einheiten.',
    },
    dish60: {
      id: 'dish60', name: 'Schale', kind: 'vessel', shape: 'dish',
      w: 96, h: 38, capacity: 60, open: true,
      mouth: { x0: -44, x1: 44, y: -38 },
      profile: [[0, 0.5], [0.18, 0.72], [0.55, 0.92], [1, 1]],
      innerW: 88, innerH: 30, innerBottom: -5, fullT: 0.88, marks: [],
      pourable: true,
      desc: 'Flache, feuerfeste Schale – ideal zum Eindampfen. Fasst 60 Einheiten.',
    },
    jar200: {
      id: 'jar200', name: 'Vorratsglas', kind: 'vessel', shape: 'jar',
      w: 78, h: 112, capacity: 200, open: true,
      mouth: { x0: -28, x1: 28, y: -112 },
      profile: [[0, 0.9], [0.04, 1], [0.74, 1], [0.84, 0.8], [1, 0.8]],
      innerW: 70, innerH: 100, innerBottom: -5, fullT: 0.8, marks: [50, 100, 150, 200],
      pourable: true,
      desc: 'Bauchiges Glas zum Aufbewahren. Fasst 200 Einheiten.',
    },

    /* ---- Vorratsbehälter (unerschöpflich) ---------------------------------
     * Ein Typ 'stock'; item.sub nennt den Stoff. Die sichtbare Form hängt vom
     * Stoff ab (G.itemKit.variant): Wasser = Spritzflasche, Feststoffe =
     * beschriftete Dose, Flüssigkeiten = Reagenzflasche, Gase = Gasflasche.
     * Die Felder auf oberster Ebene sind eine für alle Varianten passende
     * Hülle; G.itemKit.geom(item) liefert die genaue Geometrie der Variante.  */
    stock: {
      id: 'stock', name: 'Vorratsbehälter', kind: 'stock', infinite: true,
      w: 60, h: 94, capacity: 200, open: false,
      mouth: { x0: -14, x1: 14, y: -94 },
      profile: [[0, 0.9], [0.05, 1], [0.8, 1], [1, 0.85]],
      innerW: 50, innerH: 64, innerBottom: -5, fullT: 0.85,
      pourable: true,
      desc: 'Geht nie aus. Hier bedienst du dich – zurückfüllen geht nicht.',
      variants: {
        wash: {
          variant: 'wash', name: 'Spritzflasche', w: 56, h: 96,
          mouth: { x0: -20, x1: -8, y: -90 },
          profile: [[0, 0.9], [0.05, 1], [0.78, 1], [0.92, 0.55], [1, 0.4]],
          innerW: 46, innerH: 66, innerBottom: -5, fullT: 0.8,
        },
        jar: {
          variant: 'jar', name: 'Vorratsdose', w: 60, h: 84,
          mouth: { x0: -22, x1: 22, y: -84 },
          profile: [[0, 0.9], [0.05, 1], [0.8, 1], [0.9, 0.86], [1, 0.86]],
          innerW: 52, innerH: 62, innerBottom: -5, fullT: 0.8,
        },
        bottle: {
          variant: 'bottle', name: 'Reagenzflasche', w: 52, h: 94,
          mouth: { x0: -9, x1: 9, y: -94 },
          profile: [[0, 0.9], [0.05, 1], [0.66, 1], [0.8, 0.34], [1, 0.34]],
          innerW: 44, innerH: 78, innerBottom: -5, fullT: 0.62,
        },
        gas: {
          variant: 'gas', name: 'Gasflasche', w: 42, h: 100,
          mouth: { x0: -6, x1: 6, y: -100 },
          profile: [[0, 0.8], [0.06, 1], [0.8, 1], [0.92, 0.4], [1, 0.3]],
          innerW: 34, innerH: 84, innerBottom: -5, fullT: 1,
        },
      },
    },

    /* ---- Elementproben -----------------------------------------------------
     * Ein Typ 'sample'; item.el nennt das Element, Inhalt: 20 Einheiten.
     * Varianten: Probengläschen (fest/flüssig) oder runder Gaskolben.        */
    sample: {
      id: 'sample', name: 'Probe', kind: 'sample',
      w: 40, h: 60, capacity: 20, open: false,
      mouth: { x0: -9, x1: 9, y: -60 },
      profile: [[0, 0.82], [0.08, 1], [0.76, 1], [0.86, 0.66], [1, 0.66]],
      innerW: 28, innerH: 46, innerBottom: -4, fullT: 0.7,
      pourable: true,
      desc: 'Kleine Probe eines Elements – 20 Einheiten.',
      variants: {
        vial: {
          variant: 'vial', name: 'Probengläschen', w: 36, h: 60,
          mouth: { x0: -9, x1: 9, y: -60 },
          profile: [[0, 0.82], [0.08, 1], [0.76, 1], [0.86, 0.66], [1, 0.66]],
          innerW: 28, innerH: 46, innerBottom: -4, fullT: 0.7,
        },
        gasflask: {
          variant: 'gasflask', name: 'Gaskolben', w: 48, h: 62,
          mouth: { x0: -7, x1: 7, y: -62 },
          profile: [[0, 0.42], [0.12, 0.8], [0.35, 1], [0.55, 0.86], [0.72, 0.36], [1, 0.3]],
          innerW: 42, innerH: 54, innerBottom: -4, fullT: 1,
        },
      },
    },

    /* ---- Werkzeuge (liegen in der Leiste, gehen nie verloren) -------------- */
    rod: {
      id: 'rod', name: 'Glasstab', kind: 'tool', dock: true,
      w: 10, h: 128,
      desc: 'Zum Umrühren: ins Gefäß halten und hin- und herbewegen.',
    },
    spoon: {
      id: 'spoon', name: 'Löffel', kind: 'tool', dock: true,
      w: 18, h: 106, capacity: 5, scoop: 5,
      desc: 'Nimmt bis zu 5 Einheiten eines Feststoffs auf und gibt sie in ein Gefäß.',
    },

    /* ---- Geräte ------------------------------------------------------------ */
    stirrer: {
      id: 'stirrer', name: 'Magnetrührer', kind: 'machine',
      w: 108, h: 36,
      top: { x0: -46, x1: 46, y: -32 },      // Stellfläche für genau ein Gefäß
      holds: 'vessel', switchable: true,
      desc: 'Rührt von allein: Gefäß daraufstellen und einschalten.',
    },

    /* ---- feste Einbauten (folgen der Kamera, stehen auf dem Boden) --------- */
    crate: {
      id: 'crate', name: 'Verkaufskiste', kind: 'fixture',
      w: 98, h: 80, anchor: 'right',
      desc: 'Hier verkaufst du, was du hergestellt hast. Das Gefäß behältst du.',
    },
    bin: {
      id: 'bin', name: 'Ausguss', kind: 'fixture',
      w: 78, h: 80, anchor: 'left',
      desc: 'Hier schüttest du weg, was du nicht mehr brauchst.',
    },
  };

  // Vorhandene Einträge anderer Module nicht überschreiben, nur ergänzen.
  G.ITEM_TYPES = G.ITEM_TYPES || {};
  for (var id in TYPES) G.ITEM_TYPES[id] = TYPES[id];

  /* ---- Helfer rund um Typen ----------------------------------------------- */
  var kit = G.itemKit = G.itemKit || {};

  function subState(subId) {
    if (G.SUB && G.SUB[subId]) return G.SUB[subId].state;
    var i, list = G.SUBSTANCE_DEFS || [];
    for (i = 0; i < list.length; i++) if (list[i] && list[i].id === subId) return list[i].state;
    list = G.ELEMENTS || [];
    for (i = 0; i < list.length; i++) if (list[i] && list[i].sym === subId) return list[i].state;
    return null;
  }

  /** Sichtbare Variante eines Vorratsbehälters / einer Probe, sonst null. */
  kit.variant = function (item) {
    var T = item && G.ITEM_TYPES[item.type];
    if (!T || !T.variants) return null;
    if (T.kind === 'stock') {
      if (item.sub === 'h2o') return 'wash';
      var s = subState(item.sub);
      return s === 'gas' ? 'gas' : s === 'liquid' ? 'bottle' : 'jar';
    }
    if (T.kind === 'sample') return subState(item.el) === 'gas' ? 'gasflask' : 'vial';
    return null;
  };

  var geomCache = {};
  /** Typdefinition mit der genauen Geometrie der Variante (zwischengespeichert, nicht verändern). */
  kit.geom = function (item) {
    var T = item && G.ITEM_TYPES[item.type];
    if (!T) return null;
    var v = kit.variant(item);
    if (!v || !T.variants[v]) return T;
    var key = T.id + ':' + v, g = geomCache[key];
    if (!g) {
      g = {};
      var k;
      for (k in T) if (k !== 'variants') g[k] = T[k];
      for (k in T.variants[v]) if (k !== 'name') g[k] = T.variants[v][k];
      g.variantName = T.variants[v].name;
      geomCache[key] = g;
    }
    return g;
  };

  kit.isInfinite = function (item) {
    var T = item && G.ITEM_TYPES[item.type];
    return !!(T && T.infinite && item.sub);
  };

  function subName(id) {
    if (G.SUB && G.SUB[id]) return G.SUB[id].name;
    var i, list = G.SUBSTANCE_DEFS || [];
    for (i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i].name;
    list = G.ELEMENTS || [];
    for (i = 0; i < list.length; i++) if (list[i] && list[i].sym === id) return list[i].name;
    return id;
  }
  /** Anzeigename: "Becherglas", "Vorrat: Wasser", "Probe: Natrium". */
  kit.name = function (item) {
    var T = item && G.ITEM_TYPES[item.type];
    if (!T) return 'Gegenstand';
    if (T.kind === 'stock' && item.sub) return 'Vorrat: ' + subName(item.sub);
    if (T.kind === 'sample' && item.el) return 'Probe: ' + subName(item.el);
    return T.name;
  };

  /** Halbe Innenbreite (Anteil von innerW/2) des Profils auf Höhe t (0..1). */
  kit.widthAt = function (profile, t) {
    if (!profile || !profile.length) return 1;
    if (t <= profile[0][0]) return profile[0][1];
    for (var i = 1; i < profile.length; i++) {
      var a = profile[i - 1], b = profile[i];
      if (t <= b[0]) return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
    }
    return profile[profile.length - 1][1];
  };

  var LEVEL_STEPS = 48;
  /**
   * Füllhöhe t (Anteil von innerH) für einen Füllgrad frac (0..1 der Kapazität).
   * Flächentreu: ein halb volles Gefäß zeigt die halbe Innenfläche bis fullT,
   * egal wie bauchig es ist. def = Typ oder kit.geom(item).
   */
  kit.levelT = function (def, frac) {
    if (!def || !def.profile) return 0;
    var cum = def._cum;
    if (!cum) {
      var top = def.fullT > 0 ? Math.min(1, def.fullT) : 1, acc = 0, prev = kit.widthAt(def.profile, 0);
      cum = [0];
      for (var i = 1; i <= LEVEL_STEPS; i++) {
        var w = kit.widthAt(def.profile, top * i / LEVEL_STEPS);
        acc += (prev + w) / 2; prev = w; cum.push(acc);
      }
      for (i = 0; i <= LEVEL_STEPS; i++) cum[i] = acc > 0 ? cum[i] / acc : i / LEVEL_STEPS;
      try { Object.defineProperty(def, '_cum', { value: cum, enumerable: false, writable: true }); } catch (e) { def._cum = cum; }
    }
    var fullT = def.fullT > 0 ? Math.min(1, def.fullT) : 1;
    if (!(frac > 0)) return 0;
    if (frac >= 1) return fullT;
    var lo = 0, hi = LEVEL_STEPS;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (cum[mid] <= frac) lo = mid; else hi = mid; }
    var span = cum[hi] - cum[lo];
    return fullT * (lo + (span > 0 ? (frac - cum[lo]) / span : 0)) / LEVEL_STEPS;
  };

  /* ---- Ausbauten (Upgrades) ----------------------------------------------- */
  G.UPGRADES = G.UPGRADES || {};
  G.UPGRADES.rod2 = {
    id: 'rod2', name: 'Rührstab mit Flügel',
    desc: 'Beim Rühren von Hand löst sich alles doppelt so schnell.',
  };

  /* ---- Laden ---------------------------------------------------------------
   * gives: { item:'<Typ>' } | { stock:'<Stoff>' } | { upgrade:'<id>' } |
   *        { expand:1 } | { decor:'<id>' }
   * max:   wie oft kaufbar (im Kreativmodus gilt max nur für Vorräte,
   *        Ausbauten und Erweiterungen). cat dient nur der Gruppierung.       */
  var SHOP = [
    { id: 'buy_beaker2', name: 'Zweites Becherglas', cat: 'glas',
      desc: 'Ein weiteres Becherglas (100 Einheiten) für parallele Experimente.',
      price: 15, level: 1, max: 1, gives: { item: 'beaker100' } },
    { id: 'buy_jar200', name: 'Vorratsglas', cat: 'glas',
      desc: 'Bauchiges Glas (200 Einheiten) zum Aufbewahren und Sammeln von Mischungen.',
      price: 25, level: 1, max: 3, gives: { item: 'jar200' } },
    { id: 'buy_flask2', name: 'Zweiter Erlenmeyerkolben', cat: 'glas',
      desc: 'Noch ein Kolben (150 Einheiten) für einen zweiten Ansatz.',
      price: 30, level: 1, max: 1, gives: { item: 'flask150' } },
    { id: 'up_rod2', name: 'Rührstab mit Flügel', cat: 'werkzeug',
      desc: 'Verbesserter Glasstab: Beim Rühren von Hand löst sich alles doppelt so schnell.',
      price: 35, level: 1, max: 1, gives: { upgrade: 'rod2' } },
    { id: 'buy_beaker250', name: 'Großes Becherglas', cat: 'glas',
      desc: 'Fasst 250 Einheiten – größere Ansätze bringen mehr pro Verkauf.',
      price: 45, level: 1, max: 2, gives: { item: 'beaker250' } },
    { id: 'buy_stirrer', name: 'Magnetrührer', cat: 'geraet',
      desc: 'Rührt von allein: Gefäß daraufstellen, einschalten – fertig.',
      price: 80, level: 2, max: 2, gives: { item: 'stirrer' } },
    { id: 'expand_lab', name: 'Längere Werkbank', cat: 'labor',
      desc: 'Verlängert Werkbank und Regal – mehr Platz für Gefäße, Vorräte und Geräte.',
      price: 150, level: 2, max: 2, gives: { expand: 1 } },
  ];
  G.SHOP = G.SHOP || [];
  (function () {
    var have = {}, i;
    for (i = 0; i < G.SHOP.length; i++) if (G.SHOP[i] && G.SHOP[i].id) have[G.SHOP[i].id] = true;
    for (i = 0; i < SHOP.length; i++) if (!have[SHOP[i].id]) G.SHOP.push(SHOP[i]);
  })();

  /**
   * Erzeugt die Laden-Einträge "Vorrat: <Name>" aus G.SUBSTANCE_DEFS: jeder
   * Stoff mit `stock`, der nicht von Anfang an gratis im Regal steht
   * (Preis 0 und Stufe 1). Mehrfach aufrufbar; fremde Einträge bleiben.
   */
  G.refreshShop = function () {
    var i, e, defs = G.SUBSTANCE_DEFS || [], manual = {};
    for (i = G.SHOP.length - 1; i >= 0; i--) {
      e = G.SHOP[i];
      if (e && e.auto) G.SHOP.splice(i, 1);
      else if (e && e.gives && e.gives.stock) manual[e.gives.stock] = true;
    }
    for (i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (!d || !d.id || !d.stock || manual[d.id]) continue;
      var price = +d.stock.price || 0, level = Math.max(1, Math.round(+d.stock.level || 1));
      if (price <= 0 && level <= 1) continue;          // steht von Anfang an im Regal
      G.SHOP.push({
        id: 'stock_' + d.id, name: 'Vorrat: ' + (d.name || d.id), cat: 'stoff',
        desc: 'Unerschöpflicher Vorrat für dein Regal.' + (d.desc ? ' ' + d.desc : ''),
        price: Math.max(0, price), level: level, max: 1, gives: { stock: d.id }, auto: true,
      });
    }
    return G.SHOP;
  };
  G.refreshShop();

  /* ---- Stufen (nach insgesamt verdientem Geld) ------------------------------ */
  G.LEVELS = [
    { n: 1, name: 'Kellerlabor', at: 0 },
    { n: 2, name: 'Hobbylabor', at: 60 },
    { n: 3, name: 'Werkstatt', at: 250 },
    { n: 4, name: 'Forschungslabor', at: 800 },
    { n: 5, name: 'Chemiefirma', at: 2500 },
  ];
})(window.G = window.G || {});
