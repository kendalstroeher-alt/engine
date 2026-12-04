/* ============================================================================
 * 2b. SPIELDATEN · Geräte mit Wärme, Flamme und Funken
 *     Heizplatte, Brenner, Reaktionskammer und Schmelzofen. Alle vier sind
 *     Stellplätze für EIN Gefäß und geben ihm eine besondere Umgebung
 *     (siehe 46-devices.js). provides: Fähigkeiten, nach denen Laborbuch und
 *     Aufträge fragen ("gibt es schon etwas zum Erhitzen?").
 * ========================================================================== */
(function (G) {
  'use strict';
  var TYPES = {
    hotplate: {
      id: 'hotplate', name: 'Heizplatte', kind: 'machine',
      w: 112, h: 30, top: { x0: -46, x1: 46, y: -26 },
      holds: 'vessel', switchable: true, provides: ['heat'],
      desc: 'Erhitzt das Gefäß darauf. Wasser verdampft, Gelöstes bleibt als Kristalle zurück.',
    },
    burner: {
      id: 'burner', name: 'Brenner mit Dreifuß', kind: 'machine',
      w: 104, h: 66, top: { x0: -44, x1: 44, y: -62 },
      holds: 'vessel', switchable: true, provides: ['heat', 'flame'],
      desc: 'Offene Flamme unter dem Gefäß: sehr heiß – und manche Stoffe färben die Flamme.',
    },
    chamber: {
      id: 'chamber', name: 'Reaktionskammer', kind: 'machine', device: 'chamber',
      w: 128, h: 172, top: { x0: -52, x1: 52, y: -24 },
      holds: 'vessel', switchable: false, contains: true, provides: ['chamber', 'spark'],
      desc: 'Dicht verschlossene Kammer mit Zündfunken. Gase bleiben drin, ein Knall bleibt drin.',
    },
    furnace: {
      id: 'furnace', name: 'Schmelzofen', kind: 'machine', device: 'furnace',
      w: 140, h: 112, top: { x0: -50, x1: 50, y: -26 },
      holds: 'vessel', switchable: true, contains: true, provides: ['furnace'],
      desc: 'Glühend heißer Ofen für Legierungen. Hinein passt nur die feuerfeste Schale.',
    },
    doser: {
      id: 'doser', name: 'Abfüllautomat', kind: 'machine',
      w: 124, h: 176, top: { x0: -46, x1: 46, y: -26 },
      holds: 'vessel', switchable: true, provides: ['doser'],
      desc: 'Dosiert die Zutaten eines Rezepts selbst ins Gefäß und rührt um. Er kann nur, was du schon einmal selbst hergestellt hast.',
    },
  };
  G.ITEM_TYPES = G.ITEM_TYPES || {};
  for (var id in TYPES) G.ITEM_TYPES[id] = TYPES[id];

  var SHOP = [
    { id: 'buy_dish2', name: 'Zweite Schale', cat: 'glas',
      desc: 'Noch eine feuerfeste Schale (60 Einheiten) zum Eindampfen und für den Ofen.',
      price: 20, level: 1, max: 2, gives: { item: 'dish60' } },
    { id: 'buy_hotplate', name: 'Heizplatte', cat: 'geraet',
      desc: 'Gefäß daraufstellen und einschalten: Wasser verdampft, Kristalle bleiben zurück. Auch für Karamell und andere Versuche mit Wärme.',
      price: 60, level: 2, max: 2, gives: { item: 'hotplate' } },
    { id: 'buy_burner', name: 'Brenner mit Dreifuß', cat: 'geraet',
      desc: 'Offene Flamme für Versuche mit Feuer. Zeigt außerdem Flammenfarben: Natrium gelb, Kupfer grün, Lithium rot …',
      price: 140, level: 3, max: 1, gives: { item: 'burner' } },
    { id: 'buy_chamber', name: 'Reaktionskammer', cat: 'geraet',
      desc: 'Verschlossene Kammer mit Zündknopf. Hier dürfen Gase zusammenkommen – zum Beispiel Wasserstoff und Sauerstoff. Bumm!',
      price: 260, level: 3, max: 1, gives: { item: 'chamber' } },
    { id: 'buy_furnace', name: 'Schmelzofen', cat: 'geraet',
      desc: 'Schmilzt Metalle zu Legierungen zusammen: Bronze, Messing, Stahl und mehr. Die feuerfeste Schale dient als Tiegel.',
      price: 600, level: 4, max: 1, gives: { item: 'furnace' } },
    { id: 'buy_doser', name: 'Abfüllautomat', cat: 'geraet',
      desc: 'Gefäß daraufstellen, Rezept wählen, einschalten: Der Automat dosiert die Zutaten aus deinem Vorrat und rührt um. Er mischt nur Rezepte, die du schon selbst hergestellt und verkauft hast.',
      price: 220, level: 3, max: 2, gives: { item: 'doser' } },
    { id: 'buy_autosell', name: 'Verkaufsrohr', cat: 'geraet',
      desc: 'Ein Rohr vom Abfüllautomaten direkt zum Großhandel: Fertige Mischungen werden von allein verkauft – zum Großhandelspreis (40 %). Selbst verkaufen bringt weiterhin den vollen Preis.',
      price: 350, level: 4, max: 1, gives: { upgrade: 'autosell' } },
  ];
  G.SHOP = G.SHOP || [];
  var have = {}, i;
  for (i = 0; i < G.SHOP.length; i++) if (G.SHOP[i] && G.SHOP[i].id) have[G.SHOP[i].id] = true;
  for (i = 0; i < SHOP.length; i++) if (!have[SHOP[i].id]) G.SHOP.push(SHOP[i]);

  /* Flammenfärbung: welches Element färbt, wenn dieser Stoff in die Flamme kommt. */
  G.FLAME_OF = {
    nacl: 'Na', natron: 'Na', natronlauge: 'Na', natriumacetat: 'Na', natriumcitrat: 'Na', nano3: 'Na', na2so4: 'Na',
    ki: 'K', koh: 'K', kno3: 'K', alaun: 'K',
    kalk: 'Ca', cao: 'Ca', cacl2: 'Ca', kalkwasser: 'Ca', calciumacetat: 'Ca',
    cuso4: 'Cu', cuso4_weiss: 'Cu', cuo: 'Cu', cuoh2: 'Cu', cuno3: 'Cu',
    lioh: 'Li', rboh: 'Rb', csoh: 'Cs',
  };
  G.FLAME_WORDS = { Li: 'karminrot', B: 'grün', Na: 'leuchtend gelb', K: 'violett', Ca: 'ziegelrot', Cu: 'grün', Rb: 'rotviolett', Sr: 'tiefrot', Cs: 'blauviolett', Ba: 'fahlgrün' };
})(window.G = window.G || {});
