/* ============================================================================
 * 9. SELBSTPRÜFUNG · Datenprüfung beim Start und G.dev.selfTest()
 *
 *    Beim Laden wird einmal geprüft (R12): genau 118 Elemente, jede
 *    Ordnungszahl 1–118 genau einmal, keine doppelten Symbole, jeder Eintrag
 *    hat einen Namen, ist auswählbar und lässt sich als Probe erzeugen.
 *    Dazu die Stoff-, Vorgangs-, Produkt-, Laden- und Gerätedaten: unbekannte
 *    Kennungen, doppelte Kennungen, ungültige Phasen … Jeder Fund ergibt eine
 *    klare console.error-Zeile; abstürzen darf die Prüfung nie.
 *
 *    G.dev.selfTest() prüft die festen Regeln der Engine mit Zufallsläufen
 *    (Mengenerhalt beim Umfüllen, nichts Negatives, Kapazität, Verkauf
 *    entfernt genau das Bewertete, Speichern -> Laden ergibt dasselbe).
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;

  var PHASES = { solid: 1, liquid: 1, dissolved: 1, gas: 1, crystal: 1 };
  var CAT_IDS = { alkali: 1, erdalkali: 1, uebergang: 1, metall: 1, halbmetall: 1, nichtmetall: 1, halogen: 1, edelgas: 1, lanthanoid: 1, actinoid: 1, unbekannt: 1 };
  var EL_STATES = { solid: 1, liquid: 1, gas: 1, unknown: 1 };
  var SUB_KINDS = { element: 1, compound: 1, mixture: 1 };
  var SUB_STATES = { solid: 1, liquid: 1, gas: 1 };
  var SUB_FORMS = { crystals: 1, powder: 1, chunks: 1, metal: 1, liquid: 1, gas: 1, foam: 1 };
  var LABELS = { known: 1, simplified: 1, virtual: 1 };
  var WHERE = { vessel: 1, chamber: 1, furnace: 1, any: 1 };
  var NEEDS = { stir: 1, minTemp: 1, spark: 1, flame: 1 };
  var ITEM_KINDS = { vessel: 1, stock: 1, sample: 1, tool: 1, machine: 1, fixture: 1, decor: 1 };
  var GIVES = ['item', 'stock', 'upgrade', 'expand', 'decor'];

  function scratch(type, extra) {
    var it = { id: '_probe', type: type, x: 0, y: 0, rot: 0, vx: 0, vy: 0, state: 'rest', surface: 'table', contents: [], temp: 20, stir: 0, on: false };
    if (extra) for (var k in extra) it[k] = extra[k];
    return it;
  }
  function phaseOk(p, optional) {
    if (p == null) return !!optional;
    if (typeof p === 'string') return !!PHASES[p];
    if (Array.isArray(p)) { if (!p.length) return false; for (var i = 0; i < p.length; i++) if (!PHASES[p[i]]) return false; return true; }
    return false;
  }

  /* ==========================================================================
   * Datenprüfung
   * ======================================================================== */
  function checkElements(err, warn) {
    var E = G.ELEMENTS, info = { count: 0, ok: false };
    if (!Array.isArray(E)) { err('Elemente: G.ELEMENTS fehlt oder ist keine Liste.'); return info; }
    info.count = E.length;
    var before = err.count;
    if (E.length !== 118) err('Elemente: erwartet 118 Einträge, gefunden ' + E.length + '.');
    var zs = {}, syms = {}, cells = {}, i, e, noPos = 0, badCat = 0, badState = 0, noDesc = 0, unordered = false;
    for (i = 0; i < E.length; i++) {
      e = E[i];
      if (!e || typeof e !== 'object') { err('Elemente: Eintrag ' + (i + 1) + ' ist kein Objekt.'); continue; }
      var tag = 'Element ' + (e.sym || '?') + ' (Z=' + e.z + ')';
      if (!u.isNum(e.z) || e.z !== Math.floor(e.z) || e.z < 1 || e.z > 118) err(tag + ': Ordnungszahl außerhalb 1–118.');
      else if (zs[e.z]) err(tag + ': Ordnungszahl ' + e.z + ' kommt doppelt vor.');
      else zs[e.z] = true;
      if (typeof e.sym !== 'string' || !/^[A-Z][a-z]?$/.test(e.sym)) err(tag + ': ungültiges Symbol.');
      else if (syms[e.sym]) err(tag + ': Symbol "' + e.sym + '" kommt doppelt vor.');
      else syms[e.sym] = true;
      if (typeof e.name !== 'string' || !e.name.trim()) err(tag + ': Name fehlt.');
      if (i > 0 && E[i - 1] && e.z < E[i - 1].z) unordered = true;
      // auswählbar = als Stoff vorhanden; Probe = 20 Einheiten passen in ein Probengefäß
      var sub = G.SUB && G.SUB[e.sym];
      if (!sub || sub.kind !== 'element') err(tag + ': nicht auswählbar (kein Stoff-Eintrag).');
      else {
        var probe = scratch('sample', { el: e.sym });
        var got = G.chem.add(probe, e.sym, G.SAMPLE_UNITS);
        if (Math.abs(got - G.SAMPLE_UNITS) > 1e-9 || !PHASES[probe.contents[0] && probe.contents[0].phase]) err(tag + ': Probe lässt sich nicht erzeugen.');
      }
      if (!CAT_IDS[e.cat]) badCat++;
      if (!EL_STATES[e.state]) badState++;
      if (!u.isNum(e.gx) || !u.isNum(e.gy)) noPos++;
      else {
        var cell = e.gx + '/' + e.gy;
        if (e.gx < 1 || e.gx > 18 || e.gy < 1 || e.gy > 10) err(tag + ': Tabellenplatz ' + cell + ' liegt außerhalb des Rasters.');
        else if (cells[cell]) err(tag + ': Tabellenplatz ' + cell + ' ist schon von ' + cells[cell] + ' belegt.');
        else cells[cell] = e.sym;
      }
      if (typeof e.desc !== 'string' || !e.desc.trim()) noDesc++;
    }
    for (var z = 1; z <= 118; z++) if (!zs[z]) err('Elemente: Ordnungszahl ' + z + ' fehlt.');
    if (unordered) warn('Elemente: Liste ist nicht nach Ordnungszahl sortiert.');
    if (badCat) warn('Elemente: ' + badCat + ' Einträge mit unbekannter Kategorie.');
    if (badState) warn('Elemente: ' + badState + ' Einträge mit unbekanntem Aggregatzustand.');
    if (noPos) warn('Elemente: ' + noPos + ' Einträge ohne Platz im Periodensystem (gx/gy).');
    if (noDesc) warn('Elemente: ' + noDesc + ' Einträge ohne Beschreibung.');
    var ST = G.ITEM_TYPES && G.ITEM_TYPES.sample;
    if (!ST || !(ST.capacity >= G.SAMPLE_UNITS)) err('Proben: Typ "sample" fehlt oder fasst weniger als ' + G.SAMPLE_UNITS + ' Einheiten.');
    info.ok = err.count === before;
    return info;
  }

  function checkSubstances(err, warn) {
    var D = G.SUBSTANCE_DEFS, seen = {}, i, d, maxLv = G.LEVELS && G.LEVELS.length ? G.LEVELS[G.LEVELS.length - 1].n : 5;
    if (!Array.isArray(D)) { err('Stoffe: G.SUBSTANCE_DEFS fehlt oder ist keine Liste.'); return 0; }
    var elSyms = {};
    (G.ELEMENTS || []).forEach(function (e) { if (e && e.sym) elSyms[e.sym] = true; });
    for (i = 0; i < D.length; i++) {
      d = D[i];
      if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) { err('Stoffe: Eintrag ' + (i + 1) + ' hat keine Kennung.'); continue; }
      var tag = 'Stoff "' + d.id + '"';
      if (seen[d.id]) err(tag + ': Kennung kommt doppelt vor.');
      seen[d.id] = true;
      if (elSyms[d.id]) err(tag + ': Kennung ist bereits ein Elementsymbol.');
      else if (!/^[a-z0-9_]+$/.test(d.id)) warn(tag + ': Kennung sollte nur Kleinbuchstaben, Ziffern und _ enthalten.');
      if (typeof d.name !== 'string' || !d.name.trim()) err(tag + ': Name fehlt.');
      if (!SUB_KINDS[d.kind]) err(tag + ': unbekannte Art "' + d.kind + '".');
      if (!SUB_STATES[d.state]) err(tag + ': ungültiger Aggregatzustand "' + d.state + '".');
      if (d.form !== undefined && !SUB_FORMS[d.form]) warn(tag + ': unbekannte Form "' + d.form + '".');
      if (typeof d.color !== 'string') warn(tag + ': Farbe fehlt.');
      if (d.value !== undefined && (!u.isNum(d.value) || d.value < 0)) err(tag + ': Wert muss eine Zahl >= 0 sein.');
      if (d.solubility !== undefined && (!u.isNum(d.solubility) || d.solubility < 0)) err(tag + ': Löslichkeit muss eine Zahl >= 0 sein.');
      if (d.stock !== undefined) {
        if (!u.isObj(d.stock) || !u.isNum(d.stock.price) || d.stock.price < 0) err(tag + ': stock.price muss eine Zahl >= 0 sein.');
        else {
          var lv = d.stock.level === undefined ? 1 : d.stock.level;
          if (!u.isNum(lv) || lv < 1 || lv > maxLv) err(tag + ': stock.level muss zwischen 1 und ' + maxLv + ' liegen.');
          if (d.value > 0) err(tag + ': hat einen unerschöpflichen Vorrat und trotzdem einen Verkaufswert – das wäre unendlich Geld. value muss 0 sein.');
        }
      }
    }
    if (!seen.h2o) err('Stoffe: Wasser ("h2o") fehlt – ohne Wasser funktioniert das Lösen nicht.');
    else if (G.SUB.h2o.state !== 'liquid') err('Stoffe: Wasser ("h2o") muss flüssig sein.');
    if (!seen.nacl) err('Stoffe: Kochsalz ("nacl") fehlt – es gehört zur Startausstattung.');
    return D.length;
  }

  function checkReactions(err, warn) {
    var R = G.REACTIONS, seen = {}, i, k, r, e;
    if (!Array.isArray(R)) { err('Vorgänge: G.REACTIONS fehlt oder ist keine Liste.'); return 0; }
    for (i = 0; i < R.length; i++) {
      r = R[i];
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) { err('Vorgänge: Eintrag ' + (i + 1) + ' hat keine Kennung.'); continue; }
      var tag = 'Vorgang "' + r.id + '"';
      if (seen[r.id]) err(tag + ': Kennung kommt doppelt vor.');
      seen[r.id] = true;
      if (typeof r.name !== 'string' || !r.name.trim()) warn(tag + ': Name fehlt.');
      if (!LABELS[r.label]) err(tag + ': Kennzeichnung muss known, simplified oder virtual sein (ist "' + r.label + '").');
      if (r.where !== undefined && !WHERE[r.where]) err(tag + ': unbekannter Ort "' + r.where + '".');
      if (r.needs !== undefined && r.needs !== null) {
        if (!u.isObj(r.needs)) err(tag + ': needs muss ein Objekt sein.');
        else for (k in r.needs) {
          if (!NEEDS[k]) err(tag + ': unbekannte Bedingung "' + k + '" – der Vorgang würde nie ablaufen.');
          else if (k === 'minTemp' && !u.isNum(r.needs[k])) err(tag + ': minTemp muss eine Zahl sein.');
        }
      }
      if (!Array.isArray(r.inputs) || !r.inputs.length) err(tag + ': keine Eingangsstoffe.');
      else for (k = 0; k < r.inputs.length; k++) {
        e = r.inputs[k] || {};
        if (!G.SUB[e.id]) err(tag + ': unbekannter Eingangsstoff "' + e.id + '".');
        if (!phaseOk(e.phase, true)) err(tag + ': ungültige Phase "' + e.phase + '" bei Eingangsstoff "' + e.id + '".');
        if (e.n !== undefined && (!u.isNum(e.n) || e.n <= 0)) err(tag + ': Menge n von "' + e.id + '" muss > 0 sein.');
      }
      if (!Array.isArray(r.outputs)) err(tag + ': outputs fehlt.');
      else for (k = 0; k < r.outputs.length; k++) {
        e = r.outputs[k] || {};
        var s = G.SUB[e.id];
        if (!s) { err(tag + ': unbekanntes Produkt "' + e.id + '".'); continue; }
        if (typeof e.phase !== 'string' || !PHASES[e.phase]) err(tag + ': ungültige Phase "' + e.phase + '" bei Produkt "' + e.id + '".');
        if (e.n !== undefined && (!u.isNum(e.n) || e.n <= 0)) err(tag + ': Menge n von "' + e.id + '" muss > 0 sein.');
        if (e.phase === 'dissolved' && s.solubility === undefined) warn(tag + ': "' + e.id + '" entsteht gelöst, hat aber keine Löslichkeit.');
        if (e.phase === 'gas' && s.state !== 'gas') warn(tag + ': "' + e.id + '" entsteht als Gas, ist laut Stoffdaten aber ' + s.state + '.');
      }
      if (r.catalysts !== undefined && r.catalysts !== null) {
        if (!Array.isArray(r.catalysts)) err(tag + ': catalysts muss eine Liste sein.');
        else for (k = 0; k < r.catalysts.length; k++) {
          e = r.catalysts[k] || {};
          if (!G.SUB[e.id]) err(tag + ': unbekannter Hilfsstoff "' + e.id + '".');
          if (!phaseOk(e.phase, true)) err(tag + ': ungültige Phase "' + e.phase + '" bei Hilfsstoff "' + e.id + '".');
        }
      }
      if (r.instant !== true && (!u.isNum(r.rate) || r.rate <= 0)) err(tag + ': rate muss > 0 sein (oder instant:true).');
      if (r.heat !== undefined && r.heat !== null && !u.isNum(r.heat)) err(tag + ': heat muss eine Zahl sein.');
      if (r.fx !== undefined && r.fx !== null) {
        if (!u.isObj(r.fx)) err(tag + ': fx muss ein Objekt sein.');
        else if (r.fx.bang !== undefined && (!u.isNum(r.fx.bang) || r.fx.bang < 0 || r.fx.bang > 3)) err(tag + ': fx.bang muss zwischen 0 und 3 liegen.');
      }
      if (r.bonus !== undefined && (!u.isNum(r.bonus) || r.bonus < 0)) err(tag + ': bonus muss eine Zahl >= 0 sein.');
      if (typeof r.text !== 'string' || !r.text.trim()) warn(tag + ': Erklärtext fehlt.');
    }
    return R.length;
  }

  function checkProducts(err, warn) {
    var P = G.PRODUCTS, seen = {}, i, k, p;
    if (!Array.isArray(P)) { err('Produkte: G.PRODUCTS fehlt oder ist keine Liste.'); return 0; }
    for (i = 0; i < P.length; i++) {
      p = P[i];
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id) { err('Produkte: Eintrag ' + (i + 1) + ' hat keine Kennung.'); continue; }
      var tag = 'Produkt "' + p.id + '"';
      if (seen[p.id]) err(tag + ': Kennung kommt doppelt vor.');
      seen[p.id] = true;
      if (typeof p.name !== 'string' || !p.name.trim()) err(tag + ': Name fehlt.');
      if (!Array.isArray(p.recipe) || !p.recipe.length) { err(tag + ': Rezept fehlt.'); continue; }
      var sum = 0;
      for (k = 0; k < p.recipe.length; k++) {
        var r = p.recipe[k] || {};
        if (!G.SUB[r.id]) err(tag + ': unbekannter Stoff "' + r.id + '" im Rezept.');
        if (!phaseOk(r.phase, true)) err(tag + ': ungültige Phase "' + r.phase + '" bei "' + r.id + '".');
        if (r.minFrac !== undefined && (!u.isNum(r.minFrac) || r.minFrac < 0 || r.minFrac > 1)) err(tag + ': minFrac von "' + r.id + '" muss zwischen 0 und 1 liegen.');
        else sum += r.minFrac || 0;
      }
      if (sum > 1 + 1e-9) err(tag + ': die Mindestanteile ergeben mehr als 100 % – das Produkt wäre nie herstellbar.');
      if (!u.isNum(p.valuePerUnit) || p.valuePerUnit < 0) err(tag + ': valuePerUnit muss eine Zahl >= 0 sein.');
      if (p.bonus !== undefined && (!u.isNum(p.bonus) || p.bonus < 0)) err(tag + ': bonus muss eine Zahl >= 0 sein.');
      if (!LABELS[p.label]) err(tag + ': Kennzeichnung muss known, simplified oder virtual sein (ist "' + p.label + '").');
      if (typeof p.text !== 'string' || !p.text.trim()) warn(tag + ': Erklärtext fehlt.');
    }
    return P.length;
  }

  function checkItemTypes(err, warn) {
    var T = G.ITEM_TYPES, n = 0, id, t, k;
    if (!u.isObj(T)) { err('Gegenstände: G.ITEM_TYPES fehlt.'); return 0; }
    var must = ['beaker100', 'beaker250', 'flask150', 'dish60', 'jar200', 'stock', 'sample', 'rod', 'spoon', 'stirrer', 'crate', 'bin'];
    for (k = 0; k < must.length; k++) if (!T[must[k]]) err('Gegenstände: Typ "' + must[k] + '" fehlt.');
    for (id in T) {
      t = T[id]; n++;
      var tag = 'Gegenstand "' + id + '"';
      if (!t || typeof t !== 'object') { err(tag + ': kein Objekt.'); continue; }
      if (t.id !== id) err(tag + ': Feld id ("' + t.id + '") passt nicht zum Schlüssel.');
      if (!ITEM_KINDS[t.kind]) err(tag + ': unbekannte Art "' + t.kind + '".');
      if (typeof t.name !== 'string' || !t.name) err(tag + ': Name fehlt.');
      if (!(t.w > 0) || !(t.h > 0)) err(tag + ': Breite/Höhe fehlen.');
      if (t.kind === 'vessel' || t.kind === 'stock' || t.kind === 'sample') {
        if (!(t.capacity > 0)) err(tag + ': Kapazität fehlt.');
        if (!u.isObj(t.mouth) || !u.isNum(t.mouth.x0) || !u.isNum(t.mouth.x1) || !u.isNum(t.mouth.y) || t.mouth.x0 >= t.mouth.x1) err(tag + ': Öffnung (mouth) fehlt oder ist ungültig.');
        if (!(t.innerW > 0) || !(t.innerH > 0) || !u.isNum(t.innerBottom)) err(tag + ': Innenmaße fehlen.');
        if (!Array.isArray(t.profile) || t.profile.length < 2) err(tag + ': Profil fehlt.');
        else {
          var last = -1;
          for (k = 0; k < t.profile.length; k++) {
            var pt = t.profile[k];
            if (!Array.isArray(pt) || !u.isNum(pt[0]) || !u.isNum(pt[1]) || pt[0] < last || pt[0] < 0 || pt[0] > 1 || pt[1] <= 0 || pt[1] > 1) { err(tag + ': Profilpunkt ' + (k + 1) + ' ist ungültig.'); break; }
            last = pt[0];
          }
        }
      }
    }
    return n;
  }

  function checkShop(err, warn) {
    var SH = G.SHOP, seen = {}, i, e, maxLv = G.LEVELS && G.LEVELS.length ? G.LEVELS[G.LEVELS.length - 1].n : 5;
    if (!Array.isArray(SH)) { err('Laden: G.SHOP fehlt oder ist keine Liste.'); return 0; }
    for (i = 0; i < SH.length; i++) {
      e = SH[i];
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id) { err('Laden: Eintrag ' + (i + 1) + ' hat keine Kennung.'); continue; }
      var tag = 'Laden "' + e.id + '"';
      if (seen[e.id]) err(tag + ': Kennung kommt doppelt vor.');
      seen[e.id] = true;
      if (typeof e.name !== 'string' || !e.name.trim()) err(tag + ': Name fehlt.');
      if (typeof e.desc !== 'string' || !e.desc.trim()) warn(tag + ': Beschreibung fehlt.');
      if (!u.isNum(e.price) || e.price < 0) err(tag + ': Preis muss eine Zahl >= 0 sein.');
      if (e.level !== undefined && (!u.isNum(e.level) || e.level < 1 || e.level > maxLv)) err(tag + ': Stufe muss zwischen 1 und ' + maxLv + ' liegen.');
      if (e.max !== undefined && (!u.isNum(e.max) || e.max < 1)) err(tag + ': max muss >= 1 sein.');
      var g = e.gives, keys = [];
      if (!u.isObj(g)) { err(tag + ': gives fehlt.'); continue; }
      for (var k = 0; k < GIVES.length; k++) if (g[GIVES[k]]) keys.push(GIVES[k]);
      if (keys.length !== 1) { err(tag + ': gives braucht genau eines von item, stock, upgrade, expand, decor.'); continue; }
      if (g.item) {
        var T = G.ITEM_TYPES[g.item];
        if (!T) err(tag + ': unbekannter Gegenstand "' + g.item + '".');
        else if (T.kind === 'fixture' || T.kind === 'tool' || T.kind === 'stock' || T.kind === 'sample') err(tag + ': "' + g.item + '" kann nicht als Gegenstand gekauft werden.');
      }
      if (g.stock) {
        var s = G.SUB[g.stock];
        if (!s) err(tag + ': unbekannter Stoff "' + g.stock + '".');
        else if (s.kind === 'element') err(tag + ': Elemente gibt es als Proben, nicht als Vorrat.');
        else if (s.value > 0) err(tag + ': "' + g.stock + '" hat einen Verkaufswert – als unerschöpflicher Vorrat wäre das unendlich Geld.');
      }
    }
    return SH.length;
  }

  function checkLevels(err) {
    var L = G.LEVELS;
    if (!Array.isArray(L) || !L.length) { err('Stufen: G.LEVELS fehlt.'); return; }
    if (L[0].at !== 0 || L[0].n !== 1) err('Stufen: die erste Stufe muss n=1 und at=0 haben.');
    for (var i = 1; i < L.length; i++) {
      if (!(L[i].at > L[i - 1].at) || L[i].n !== L[i - 1].n + 1) err('Stufen: Stufe ' + (i + 1) + ' ist nicht aufsteigend.');
    }
  }

  var check = G.selfcheck = { ok: false, ran: false, errors: [], warnings: [], counts: {} };

  /** Führt die Datenprüfung aus. opts.silent: nichts in die Konsole schreiben. */
  check.run = function (opts) {
    var errors = [], warnings = [], counts = {};
    function err(m) { errors.push(m); err.count++; }
    err.count = 0;
    function warn(m) { warnings.push(m); }
    function part(name, fn) {
      try { return fn(); }
      catch (e) { err('Selbstprüfung "' + name + '" konnte nicht vollständig laufen: ' + (e && e.message ? e.message : e)); return 0; }
    }
    G.bus.mute(function () {
      var el = part('Elemente', function () { return checkElements(err, warn); }) || { count: 0, ok: false };
      counts.elements = el.count; counts.elementsOk = el.ok;
      counts.substances = part('Stoffe', function () { return checkSubstances(err, warn); });
      counts.reactions = part('Vorgänge', function () { return checkReactions(err, warn); });
      counts.products = part('Produkte', function () { return checkProducts(err, warn); });
      counts.itemTypes = part('Gegenstände', function () { return checkItemTypes(err, warn); });
      counts.shop = part('Laden', function () { return checkShop(err, warn); });
      part('Stufen', function () { checkLevels(err); });
    });
    check.ok = !errors.length; check.ran = true;
    check.errors = errors; check.warnings = warnings; check.counts = counts;
    if (!(opts && opts.silent)) {
      try {
        var i;
        for (i = 0; i < errors.length; i++) console.error('[ELEMENTS] Datenfehler: ' + errors[i]);
        for (i = 0; i < warnings.length; i++) console.warn('[ELEMENTS] Datenhinweis: ' + warnings[i]);
        console.log('[ELEMENTS] Selbstprüfung: ' + counts.elements + ' Elemente ' + (counts.elementsOk ? '✓ (1–118 vollständig, Symbole eindeutig, alle benannt, auswählbar, als Probe erzeugbar)' : '✗') +
          ' · ' + counts.substances + ' Stoffe · ' + counts.reactions + ' Vorgänge · ' + counts.products + ' Produkte · ' + counts.shop + ' Laden-Einträge — ' +
          (errors.length ? errors.length + ' Fehler' : 'keine Fehler') + (warnings.length ? ', ' + warnings.length + ' Hinweise' : '') + '.');
      } catch (e) { /* ohne Konsole weiter */ }
    }
    return { ok: check.ok, errors: errors, warnings: warnings, counts: counts };
  };

  /* ==========================================================================
   * G.dev.selfTest – feste Regeln der Engine
   * ======================================================================== */
  function phasesFor(sub) {
    if (sub.state === 'liquid') return ['liquid'];
    if (sub.state === 'gas') return ['gas'];
    return sub.solubility > 0 ? ['solid', 'solid', 'dissolved', 'crystal'] : ['solid', 'solid', 'crystal'];
  }
  function sums(items) {
    var m = {};
    for (var k = 0; k < items.length; k++) {
      var c = items[k].contents;
      for (var i = 0; i < c.length; i++) m[c[i].id + '|' + c[i].phase] = (m[c[i].id + '|' + c[i].phase] || 0) + c[i].amount;
    }
    return m;
  }
  function sumDiff(a, b) {
    var d = 0, k;
    for (k in a) d = Math.max(d, Math.abs(a[k] - (b[k] || 0)));
    for (k in b) if (!(k in a)) d = Math.max(d, Math.abs(b[k]));
    return d;
  }
  /** Erster Regelverstoß eines Gefäßes als Text – oder null. */
  function violation(item) {
    var c = item.contents, cap = G.chem.cap(item), fill = 0, gas = 0;
    if (!Array.isArray(c)) return 'Inhalt ist keine Liste';
    for (var i = 0; i < c.length; i++) {
      var e = c[i];
      if (!e || !G.SUB[e.id]) return 'unbekannter Stoff ' + (e && e.id);
      if (!PHASES[e.phase]) return 'ungültige Phase ' + e.phase + ' bei ' + e.id;
      if (!u.isNum(e.amount)) return 'ungültige Menge bei ' + e.id;
      if (e.amount < 0) return 'negative Menge bei ' + e.id;
      if (e.phase === 'gas') gas += e.amount; else fill += e.amount;
    }
    if (G.chem.isInfinite(item)) return null;
    if (fill > cap + 1e-6) return 'Füllung ' + fill + ' über Kapazität ' + cap;
    if (gas > cap + 1e-6) return 'Gasmenge ' + gas + ' über Kapazität ' + cap;
    if (item.temp !== undefined && !u.isNum(item.temp)) return 'ungültige Temperatur';
    return null;
  }

  function selfTest(opts) {
    opts = opts || {};
    var failures = [], passed = 0;
    function ok(name, cond, detail) { if (cond) passed++; else if (failures.length < 40) failures.push(name + (detail ? ' – ' + detail : '')); }
    var rnd = u.rng(opts.seed || 20240611), rounds = opts.rounds || 250;
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }

    var real = G.state, autoHints = G.chem.autoHints, dirty = G.save && G.save.dirty, suspended = G.save && G.save.suspended;
    var vessels = [], id;
    for (id in G.ITEM_TYPES) if (G.ITEM_TYPES[id].kind === 'vessel' && G.ITEM_TYPES[id].capacity > 0) vessels.push(id);
    var pool = [], all = Object.keys(G.SUB), want = { solid: 5, liquid: 3, gas: 2 }, got = { solid: 0, liquid: 0, gas: 0 };
    if (G.SUB.h2o) pool.push('h2o');
    if (G.SUB.nacl) pool.push('nacl');
    for (var a = 0; a < all.length * 3 && pool.length < 12; a++) {
      var cand = G.SUB[pick(all)];
      if (pool.indexOf(cand.id) >= 0 || got[cand.state] >= want[cand.state]) continue;
      got[cand.state]++; pool.push(cand.id);
    }
    function randomFill(item, n) {
      for (var k = 0; k < n; k++) {
        var s = G.SUB[pick(pool)];
        G.chem.add(item, s.id, rnd() * rnd() * G.chem.cap(item) * 0.8, pick(phasesFor(s)));
      }
    }

    G.chem.autoHints = false;
    if (G.save) G.save.suspended = true;       // der Übungsstand darf nie im echten Speicherplatz landen
    try {
      G.bus.mute(function () {
        var i, k, v;
        // Alles, was Geld oder das Laborbuch berührt, läuft auf einem Übungs-Spielstand.
        G.state = G.save.newGame('tycoon');

        // 1) Datenprüfung
        var data = check.run({ silent: true });
        ok('Datenprüfung', data.ok, data.errors.slice(0, 3).join(' | '));
        ok('118 Elemente', data.counts.elements === 118 && data.counts.elementsOk);

        if (!vessels.length) { ok('Gefäße vorhanden', false); return; }

        // 2) Umfüllen: Mengenerhalt, nichts Negatives, Kapazität
        for (i = 0; i < rounds; i++) {
          var from = scratch(pick(vessels)), to = scratch(pick(vessels));
          from.id = '_a'; to.id = '_b';
          randomFill(from, 1 + Math.floor(rnd() * 4));
          randomFill(to, Math.floor(rnd() * 3));
          var before = sums([from, to]), fromBefore = G.chem.total(from);
          var amount = rnd() < 0.15 ? Infinity : rnd() * 160;
          var o = rnd() < 0.2 ? { only: pick(['liquid', 'solid', 'gas']) } : undefined;
          var moved = G.chem.transfer(from, to, amount, o);
          var diff = sumDiff(before, sums([from, to]));
          if (diff > 1e-6) { ok('Umfüllen erhält die Menge', false, 'Abweichung ' + diff); break; }
          if (!(moved >= 0) || moved > amount + 1e-9) { ok('Umfüllen: bewegte Menge plausibel', false, String(moved)); break; }
          if (Math.abs((fromBefore - G.chem.total(from)) - moved) > 1e-6) { ok('Umfüllen: Quelle verliert genau das Bewegte', false); break; }
          v = violation(from) || violation(to);
          if (v) { ok('Umfüllen: Regeln eingehalten', false, v); break; }
          passed++;
        }

        // 3) Unerschöpflicher Vorrat
        if (G.SUB.h2o && G.ITEM_TYPES.stock) {
          var stock = scratch('stock', { sub: 'h2o', contents: G.itemKit.stockContents('h2o') });
          var snap = JSON.stringify(stock.contents), glass = scratch(vessels[0]);
          var m1 = G.chem.transfer(stock, glass, 30), m2 = G.chem.transfer(stock, glass, 1e6);
          ok('Vorrat gibt ab', Math.abs(m1 - Math.min(30, G.chem.cap(glass))) < 1e-9);
          ok('Vorrat füllt höchstens bis zum Rand', Math.abs(G.chem.fill(glass) - G.chem.cap(glass)) < 1e-9 && m2 >= 0);
          ok('Vorrat wird nie leerer', JSON.stringify(stock.contents) === snap && G.chem.amount(stock, 'h2o') === Infinity);
          ok('Vorrat nimmt nichts auf', G.chem.add(stock, 'h2o', 5) === 0 && G.chem.transfer(glass, stock, 5) === 0 && JSON.stringify(stock.contents) === snap);
        }

        // 4) Tick: nichts Negatives, Kapazität, Temperatur gültig; Lösen erhält die Stoffmenge
        for (i = 0; i < Math.ceil(rounds / 5); i++) {
          var it = scratch(pick(vessels));
          randomFill(it, 1 + Math.floor(rnd() * 4));
          var env = { stirring: rnd() < 0.5 ? rnd() : 0, heating: rnd() < 0.3 ? 60 + rnd() * 400 : null, closed: rnd() < 0.2, device: null, spark: rnd() < 0.2, flame: rnd() < 0.2 };
          var bad = null;
          for (k = 0; k < 120 && !bad; k++) {
            G.chem.tick(it, 0.004 + rnd() * 0.12, env);
            bad = violation(it);
            if (!bad && (it.temp < -50 || it.temp > 1500)) bad = 'Temperatur ' + it.temp;
          }
          if (bad) { ok('Tick: Regeln eingehalten', false, bad); break; }
          passed++;
        }
        if (G.SUB.h2o && G.SUB.nacl) {
          var sw = scratch(vessels[0]), capW = G.chem.cap(sw);
          G.chem.add(sw, 'h2o', capW * 0.6); G.chem.add(sw, 'nacl', capW * 0.3);
          var salt0 = G.chem.amount(sw, 'nacl'), water0 = G.chem.amount(sw, 'h2o');
          for (k = 0; k < 400; k++) G.chem.tick(sw, 1 / 30, { stirring: 1 });
          ok('Lösen erhält die Salzmenge', Math.abs(G.chem.amount(sw, 'nacl') - salt0) < 1e-6 && Math.abs(G.chem.amount(sw, 'h2o') - water0) < 1e-6);
          var limit = G.SUB.nacl.solubility * water0 / 100;
          ok('Lösen hält die Sättigungsgrenze ein', G.chem.amount(sw, 'nacl', 'dissolved') <= limit + 1e-6);
          ok('Lösen ändert die Füllhöhe nicht', Math.abs(G.chem.fill(sw) - (salt0 + water0)) < 1e-6);
        }

        // 5) Verkauf entfernt genau das Bewertete und bucht genau einmal
        for (i = 0; i < 30; i++) {
          var sell = scratch(pick(vessels));
          if (i === 0 && G.SUB.h2o && G.SUB.nacl) {
            var cs = G.chem.cap(sell);
            G.chem.add(sell, 'h2o', cs * 0.8); G.chem.add(sell, 'nacl', cs * 0.1);
            for (k = 0; k < 300; k++) G.chem.tick(sell, 1 / 30, { stirring: 1 });
          } else {
            randomFill(sell, 1 + Math.floor(rnd() * 3));
            for (k = 0; k < 30; k++) G.chem.tick(sell, 1 / 30, { stirring: rnd() });
          }
          var ap = G.economy.appraise(sell);
          if (ap.product) G.discover('products', ap.product.id);      // Bonus nicht mit dem Erlös vermischen
          var money0 = G.state.money, json0 = JSON.stringify(sell.contents), appraised = 0, lineSum = 0, there = G.chem.total(sell);
          for (k = 0; k < ap.lines.length; k++) {
            lineSum += ap.lines[k].total;
            if (ap.product ? ap.lines[k].product : true) appraised += ap.lines[k].amount;
          }
          if (Math.abs(lineSum - ap.total) > 0.005) { ok('Bewertung: Summe der Zeilen = Gesamtpreis', false); break; }
          if (ap.lines.length && Math.abs(appraised - there) > 0.01 * (sell.contents.length + 1)) { ok('Bewertung nennt genau die vorhandene Menge', false, appraised + ' statt ' + there); break; }
          var res = G.economy.sell(sell);
          if (ap.total > 0) {
            if (!res.ok || res.total !== ap.total) { ok('Verkauf: Erlös = Bewertung', false, res.total + ' statt ' + ap.total); break; }
            if (Math.abs((G.state.money - money0) - ap.total) > 1e-9) { ok('Verkauf: Geld genau einmal gebucht', false, String(G.state.money - money0)); break; }
            if (sell.contents.length) { ok('Verkauf: Inhalt vollständig entfernt', false); break; }
            var gone = 0;
            for (k = 0; k < res.removed.length; k++) gone += res.removed[k].amount;
            if (Math.abs(gone - there) > 1e-9) { ok('Verkauf: entfernt genau das Vorhandene', false, gone + ' statt ' + there); break; }
            var again = G.economy.sell(sell);
            if (again.ok || G.state.money - money0 - ap.total > 1e-9) { ok('Verkauf: kein zweites Mal', false); break; }
          } else if (res.ok || JSON.stringify(sell.contents) !== json0 || G.state.money !== money0) {
            ok('Verkauf ohne Wert: nichts passiert', false); break;
          }
          passed++;
        }

        // 6) Speichern -> Laden ergibt dasselbe
        var practice = G.state;
        for (i = 0; i < practice.items.length; i++) {
          var pt = G.ITEM_TYPES[practice.items[i].type];
          if (pt && pt.kind === 'vessel') { randomFill(practice.items[i], 3); practice.items[i].temp = 20 + rnd() * 80; }
        }
        var s1 = G.save.serialize(practice), loaded = G.save.parse(s1, 'tycoon');
        ok('Speichern -> Laden: lesbar', !!loaded);
        if (loaded) ok('Speichern -> Laden -> Speichern ist identisch', G.save.serialize(loaded) === s1);
        if (loaded) {
          var mismatch = false;
          for (i = 0; i < loaded.items.length; i++) if (violation(loaded.items[i])) mismatch = true;
          ok('Geladene Inhalte halten alle Regeln ein', !mismatch);
        }
        if (real) {
          var r1 = G.save.serialize(real), back = G.save.parse(r1, real.mode);
          ok('Aktueller Spielstand: Speichern -> Laden ist identisch', !!back && G.save.serialize(back) === r1);
        }
      });

      // 7) Aktueller Spielstand
      if (real) {
        var ids = {}, items = real.items || [];
        for (var n = 0; n < items.length; n++) {
          var item = items[n];
          if (!G.ITEM_TYPES[item.type]) ok('Gegenstand ' + item.id, false, 'unbekannter Typ ' + item.type);
          else { var vv = violation(item); ok('Gegenstand ' + item.id + ' (' + item.type + ')', !vv, vv); }
          ok('Kennung ' + item.id + ' eindeutig', !ids[item.id]);
          ids[item.id] = true;
        }
        ok('Kontostand gültig', u.isNum(real.money) && real.money >= 0);
      }
    } catch (e) {
      failures.push('Ausnahme im Selbsttest: ' + (e && e.stack ? e.stack : e));
    } finally {
      G.state = real;
      G.chem.autoHints = autoHints;
      if (G.save) { G.save.dirty = dirty; G.save.suspended = suspended; }
    }
    return { ok: !failures.length, failures: failures, passed: passed };
  }

  /* ==========================================================================
   * Anmeldung an G.dev (nur ergänzen – andere Module liefern ihre eigenen Teile)
   * ======================================================================== */
  var dev = G.dev;
  dev.selfTest = selfTest;
  dev.selfcheck = function () { return check.run({ silent: true }); };
  // Ausweichfassungen rein auf Logik-Ebene, falls kein anderes Modul sie bereitstellt.
  if (typeof dev.snapshot !== 'function') dev.snapshot = function () {
    var st = G.state;
    return {
      mode: st.mode, money: st.money, totalEarned: st.totalEarned, level: st.level, worldW: st.world.w,
      owned: u.clone(st.owned),
      items: st.items.map(function (it) {
        return { id: it.id, type: it.type, x: it.x, y: it.y, state: it.state, surface: it.surface, on: it.on, el: it.el, sub: it.sub,
          temp: Math.round(it.temp), contents: (it.contents || []).map(function (c) { return { id: c.id, amount: u.r2(c.amount), phase: c.phase }; }) };
      }),
    };
  };
  if (typeof dev.find !== 'function') dev.find = function (type) {
    var items = G.state.items;
    for (var i = 0; i < items.length; i++) if (items[i].type === type) return items[i];
    return null;
  };
  if (typeof dev.money !== 'function') dev.money = function (n) {
    if (G.state.mode !== 'creative' && u.isNum(+n)) {
      G.state.money = u.r2(Math.max(0, +n));
      G.emit('money', { money: G.state.money, delta: 0, why: 'dev' });
    }
    return G.state.money;
  };

  // Einmal beim Laden prüfen – niemals abstürzen.
  try { check.run(); }
  catch (e) { try { console.error('[ELEMENTS] Selbstprüfung abgebrochen:', e && e.stack ? e.stack : e); } catch (e2) { /* egal */ } }
})(window.G = window.G || {});
