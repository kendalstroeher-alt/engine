/* ============================================================================
 * 3. CHEMIE · Inhalte von Gefäßen, Vorgänge, Bewertung, Entdeckungen
 *
 *    Reine Logik, kein DOM. Ein Gefäß hat item.contents = [{id, amount,
 *    phase}] mit den Phasen solid | liquid | dissolved | gas | crystal.
 *    Mengen sind vereinfachte Spiel-Einheiten.
 *
 *    Feste Regeln (Selbsttest prüft sie):
 *      - keine negativen oder ungültigen Mengen,
 *      - Füllung (alles außer Gas) <= Kapazität,
 *      - Umfüllen erhält die Gesamtmenge exakt,
 *      - unerschöpfliche Vorratsbehälter werden nie leerer und nehmen nichts auf.
 *
 *    Allgemeine Vorgänge macht die Engine selbst (Lösen, Eindampfen ->
 *    Kristalle, Abkühlen, Entweichen von Gas, Überlaufen); alles andere steht
 *    als Daten in G.REACTIONS und wird hier nur ausgeführt.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;

  var WATER = 'h2o';
  var EPS = 1e-9;          // numerische Null
  var TINY = 0.005;        // Reste darunter werden mitgenommen bzw. aufgebraucht
  var MIN = 0.01;          // kleinste Menge, die als "vorhanden" gilt
  var REST_RATE = 0.6;     // Lösen in Ruhe (Einheiten/s)
  var STIR_RATE = 14;      // Lösen bei vollem Rühren (Einheiten/s)
  var HOT = 60;            // ab hier gilt ein Gefäß als heiß
  var TAU_HEAT = 3;        // s – Annähern an die Temperatur einer Wärmequelle
  var TAU_COOL = 14;       // s – Abkühlen auf Raumtemperatur
  var ROOM = G.ROOM_TEMP || 20;
  var PHASE_OK = { solid: 1, liquid: 1, dissolved: 1, gas: 1, crystal: 1 };
  var GROUP = { liquid: 0, dissolved: 0, solid: 1, crystal: 1, gas: 2 };
  var GROUP_NAME = ['liquid', 'solid', 'gas'];
  var SOLIDS = ['solid', 'crystal'];
  var DIATOMIC = { H: 1, N: 1, O: 1, F: 1, Cl: 1, Br: 1, I: 1 };
  var NOENV = {};

  var chem = G.chem = G.chem || {};
  chem.autoHints = true;   // false: die Engine schickt von sich aus keine 'hint'-Ereignisse

  /* ==========================================================================
   * Index: Stoffe, Reaktionen (nach Eingangsstoff), Produkte, Beziehungen
   * ======================================================================== */
  var RX = [], rxByInput = {}, PRODUCTS = [], related = {};

  function elementSub(el) {
    var look = el.look || {};
    var state = el.state === 'liquid' || el.state === 'gas' ? el.state : 'solid';
    var form = look.form;
    if (state === 'gas') form = 'gas';
    else if (state === 'liquid') form = 'liquid';
    else if (!form || form === 'gas' || form === 'liquid') form = 'chunks';
    return {
      id: el.sym, name: el.name || el.sym, formula: DIATOMIC[el.sym] ? el.sym + '₂' : el.sym,
      kind: 'element', state: state, form: form,
      color: typeof look.color === 'string' ? look.color : (state === 'gas' ? '#00000000' : '#b9bec6'),
      shiny: !!look.shiny, value: 0, z: el.z, el: el, desc: el.desc || '',
    };
  }
  function defSub(d) {
    var s = {}, k;
    for (k in d) s[k] = d[k];
    s.name = d.name || d.id;
    s.formula = d.formula || '';
    s.kind = d.kind === 'element' || d.kind === 'mixture' ? d.kind : 'compound';
    s.state = d.state === 'liquid' || d.state === 'gas' ? d.state : 'solid';
    s.form = d.form || (s.state === 'solid' ? 'powder' : s.state);
    s.color = typeof d.color === 'string' ? d.color : '#d9dde3';
    s.value = u.isNum(d.value) && d.value > 0 ? d.value : 0;
    if (d.solubility !== undefined) s.solubility = u.isNum(d.solubility) && d.solubility > 0 ? d.solubility : 0;
    return s;
  }
  function phaseList(p) {
    if (typeof p === 'string') return PHASE_OK[p] ? [p] : null;
    if (Array.isArray(p)) { var out = p.filter(function (x) { return PHASE_OK[x]; }); return out.length ? out : null; }
    return null;      // keine Angabe = jede Phase
  }
  function defPhase(id) {
    var s = G.SUB[id];
    return s && s.state === 'liquid' ? 'liquid' : s && s.state === 'gas' ? 'gas' : 'solid';
  }
  function relate(a, b) { if (a !== b) related[a < b ? a + '|' + b : b + '|' + a] = true; }
  function relateAll(ids) { for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) relate(ids[i], ids[j]); }

  function compileRx(rx, index) {
    if (!rx || typeof rx.id !== 'string' || !Array.isArray(rx.inputs) || !rx.inputs.length) return null;
    var c = {
      id: rx.id, rx: rx, index: index, ins: [], outs: [], cats: [],
      where: typeof rx.where === 'string' ? rx.where : 'vessel',
      stir: false, minTemp: null, spark: false, flame: false, blocked: false,
      instant: rx.instant === true,
      rate: u.isNum(rx.rate) && rx.rate > 0 ? rx.rate : 5,
      heat: u.isNum(rx.heat) ? rx.heat : 0,
      bang: rx.fx && u.isNum(rx.fx.bang) ? u.clamp(Math.round(rx.fx.bang), 0, 3) : 0,
      nIn: 0, maxN: 1, _s: 0,
    };
    var i, e, n, ids = [];
    for (i = 0; i < rx.inputs.length; i++) {
      e = rx.inputs[i];
      if (!e || !G.SUB[e.id]) return null;
      n = u.isNum(e.n) && e.n > 0 ? e.n : 1;
      c.ins.push({ id: e.id, phases: phaseList(e.phase), n: n });
      c.nIn += n; if (n > c.maxN) c.maxN = n;
      ids.push(e.id);
    }
    var outs = Array.isArray(rx.outputs) ? rx.outputs : [];
    for (i = 0; i < outs.length; i++) {
      e = outs[i];
      if (!e || !G.SUB[e.id]) return null;
      n = u.isNum(e.n) && e.n > 0 ? e.n : 1;
      c.outs.push({ id: e.id, phase: PHASE_OK[e.phase] ? e.phase : defPhase(e.id), n: n });
      ids.push(e.id);
    }
    var cats = Array.isArray(rx.catalysts) ? rx.catalysts : [];
    for (i = 0; i < cats.length; i++) {
      e = cats[i];
      if (!e || !G.SUB[e.id]) return null;
      c.cats.push({ id: e.id, phases: phaseList(e.phase) });
      ids.push(e.id);
    }
    var needs = u.isObj(rx.needs) ? rx.needs : {};
    for (var k in needs) {
      if (needs[k] == null || needs[k] === false) continue;
      if (k === 'stir') c.stir = true;
      else if (k === 'minTemp') { if (u.isNum(needs[k])) c.minTemp = needs[k]; else c.blocked = true; }
      else if (k === 'spark') c.spark = true;
      else if (k === 'flame') c.flame = true;
      else c.blocked = true;        // unbekannte Bedingung: lieber nie ablaufen als falsch
    }
    relateAll(ids);
    return c;
  }

  function compileProduct(p) {
    if (!p || typeof p.id !== 'string' || !Array.isArray(p.recipe) || !p.recipe.length) return null;
    var c = { id: p.id, p: p, recipe: [], clean: p.clean === true, value: u.isNum(p.valuePerUnit) && p.valuePerUnit > 0 ? p.valuePerUnit : 0 };
    var ids = [];
    for (var i = 0; i < p.recipe.length; i++) {
      var r = p.recipe[i];
      if (!r || !G.SUB[r.id]) return null;
      c.recipe.push({
        id: r.id, phases: phaseList(r.phase),
        min: u.isNum(r.minFrac) ? r.minFrac : 0,
        max: u.isNum(r.maxFrac) ? r.maxFrac : 1,
      });
      ids.push(r.id);
    }
    relateAll(ids);
    return c;
  }

  /** Baut alle Nachschlagetabellen neu auf (nach dem Laden oder wenn Tests Daten ergänzen). */
  chem.rebuild = function () {
    var SUB = {}, i, list = G.ELEMENTS || [], e;
    for (i = 0; i < list.length; i++) { e = list[i]; if (e && typeof e.sym === 'string' && !SUB[e.sym]) SUB[e.sym] = elementSub(e); }
    list = G.SUBSTANCE_DEFS || [];
    for (i = 0; i < list.length; i++) { e = list[i]; if (e && typeof e.id === 'string' && e.id && !SUB[e.id]) SUB[e.id] = defSub(e); }
    G.SUB = SUB;

    RX = []; rxByInput = {}; PRODUCTS = []; related = {}; virtual = {};
    list = G.REACTIONS || [];
    var seen = {};
    for (i = 0; i < list.length; i++) {
      var c = compileRx(list[i], i);
      if (!c || seen[c.id]) continue;
      seen[c.id] = true;
      RX.push(c);
      for (var k = 0; k < c.ins.length; k++) {
        var l = rxByInput[c.ins[k].id] || (rxByInput[c.ins[k].id] = []);
        if (l.indexOf(c) < 0) l.push(c);
      }
    }
    list = G.PRODUCTS || [];
    seen = {};
    for (i = 0; i < list.length; i++) {
      var p = compileProduct(list[i]);
      if (!p || seen[p.id]) continue;
      seen[p.id] = true;
      PRODUCTS.push(p);
    }
    if (G.save && G.save._reindex) G.save._reindex();
    return { substances: Object.keys(SUB).length, reactions: RX.length, products: PRODUCTS.length };
  };

  /* ==========================================================================
   * Grundoperationen auf Inhalten
   * ======================================================================== */
  function typeOf(item) { return item ? G.ITEM_TYPES[item.type] : null; }
  function isInf(item) { var T = typeOf(item); return !!(T && T.infinite && item.sub); }
  function ents(item) { if (!Array.isArray(item.contents)) item.contents = []; return item.contents; }
  /**
   * Inhalt nur zum Lesen. Ein unerschöpflicher Vorrat zeigt immer denselben
   * gedachten Inhalt – egal, was in item.contents steht.
   */
  var virtual = {};
  function view(item) {
    if (!isInf(item)) return ents(item);
    var v = virtual[item.sub];
    if (!v) {
      var ph = defPhase(item.sub), cap = chem.cap(item) || 200;
      v = virtual[item.sub] = [{ id: item.sub, amount: ph === 'gas' ? cap : Math.round(cap * 0.85), phase: ph }];
    }
    return v;
  }
  function inPhases(phase, phases) { return !phases || phases.indexOf(phase) >= 0; }

  function amt(item, id, phases) {
    var c = ents(item), s = 0;
    for (var i = 0; i < c.length; i++) if (c[i].id === id && inPhases(c[i].phase, phases) && c[i].amount > 0) s += c[i].amount;
    return s;
  }
  function amt1(item, id, phase) {
    var c = ents(item);
    for (var i = 0; i < c.length; i++) if (c[i].id === id && c[i].phase === phase) return c[i].amount > 0 ? c[i].amount : 0;
    return 0;
  }
  /** Fügt ohne Kapazitätsprüfung hinzu (intern; Überlauf wird im Tick behandelt). */
  function put(item, id, phase, amount) {
    if (!(amount > 0)) return 0;
    var c = ents(item);
    for (var i = 0; i < c.length; i++) if (c[i].id === id && c[i].phase === phase) { c[i].amount += amount; return amount; }
    c.push({ id: id, amount: amount, phase: phase });
    return amount;
  }
  /** Entnimmt bis zu `amount` aus den passenden Einträgen (Reihenfolge der Phasenliste). */
  function pull(item, id, phases, amount) {
    var c = ents(item), got = 0, order = phases || [null], p, i, e, t;
    for (p = 0; p < order.length && amount - got > EPS; p++) {
      for (i = 0; i < c.length && amount - got > EPS; i++) {
        e = c[i];
        if (e.id !== id || (order[p] !== null && e.phase !== order[p]) || !(e.amount > 0)) continue;
        t = Math.min(e.amount, amount - got);
        if (e.amount - t < 1e-7) t = e.amount;          // Gleitkomma-Rest gleich mitnehmen
        e.amount -= t; got += t;
      }
    }
    return got;
  }
  function prune(item) {
    var c = ents(item);
    for (var i = c.length - 1; i >= 0; i--) {
      var a = c[i] ? c[i].amount : NaN;
      if (!(a > EPS)) {
        if (a !== a || a < -1e-6) { try { console.error('[ELEMENTS] Ungültige Menge korrigiert:', c[i] && c[i].id, a); } catch (e) { /* egal */ } }
        c.splice(i, 1);
      }
    }
  }
  function sumGroup(item, gas) {
    var c = view(item), s = 0;
    for (var i = 0; i < c.length; i++) if ((c[i].phase === 'gas') === gas && c[i].amount > 0) s += c[i].amount;
    return s;
  }

  /** Meldet 'contents' (gedrosselt) und merkt vor, dass sich etwas geändert hat. */
  function touched(item) {
    item._q = 0; item._pc = true;
    if (G.save) G.save.dirty = true;
    var now = u.now();
    if (now - (item._ce === undefined ? -1e9 : item._ce) >= 80) {
      item._ce = now; item._cp = false; item._cq = 0;
      G.emit('contents', { item: item });
    } else item._cp = true;
  }

  chem.cap = function (item) { var T = typeOf(item); return T && T.capacity > 0 ? T.capacity : 0; };
  /** Füllung: Summe aller Einträge außer Gas. */
  chem.fill = function (item) { return item ? sumGroup(item, false) : 0; };
  chem.gasFill = function (item) { return item ? sumGroup(item, true) : 0; };
  chem.total = function (item) { return item ? sumGroup(item, false) + sumGroup(item, true) : 0; };
  chem.free = function (item) { return !item || isInf(item) ? 0 : Math.max(0, chem.cap(item) - sumGroup(item, false)); };
  /** Gase zählen nicht zur Füllung; ein Gefäß hält höchstens `cap` Einheiten Gas. */
  chem.gasFree = function (item) { return !item || isInf(item) ? 0 : Math.max(0, chem.cap(item) - sumGroup(item, true)); };
  chem.isInfinite = isInf;
  /** Menge eines Stoffs (optional nur in einer Phase / Liste von Phasen). Vorrat: Infinity. */
  chem.amount = function (item, id, phase) {
    if (!item) return 0;
    var phases = phase == null ? null : phaseList(phase);
    if (phase != null && !phases) return 0;
    if (isInf(item)) return id === item.sub && inPhases(defPhase(id), phases) ? Infinity : 0;
    return amt(item, id, phases);
  };
  chem.isEmpty = function (item) { return !item || (!isInf(item) && chem.total(item) < MIN); };

  /**
   * Gibt `amount` Einheiten eines Stoffs hinein. Rückgabe: tatsächlich
   * aufgenommene Menge (auf den freien Platz begrenzt). amount = Infinity
   * füllt bis zum Rand. Vorratsbehälter nehmen nichts auf.
   */
  chem.add = function (item, id, amount, phase) {
    var sub = G.SUB[id];
    if (!item || !sub || isInf(item)) {
      if (item && !sub) { try { console.warn('[ELEMENTS] chem.add: unbekannter Stoff "' + id + '"'); } catch (e) { /* egal */ } }
      return 0;
    }
    amount = +amount;
    if (!(amount > 0)) return 0;
    var ph = PHASE_OK[phase] ? phase : defPhase(id);
    var a = Math.min(amount, ph === 'gas' ? chem.gasFree(item) : chem.free(item));
    if (!(a > EPS)) return 0;
    put(item, id, ph, a);
    touched(item);
    return a;
  };

  /** Entnimmt bis zu `amount` eines Stoffs (phase: Name, Liste oder null = egal). Rückgabe: entnommene Menge. */
  chem.take = function (item, id, phase, amount) {
    if (!item) return 0;
    amount = +amount;
    if (!(amount > 0)) return 0;
    var phases = phase == null ? null : phaseList(phase);
    if (phase != null && !phases) return 0;
    if (isInf(item)) return id === item.sub && amount !== Infinity && inPhases(defPhase(id), phases) ? amount : 0;
    var got = pull(item, id, phases, amount);
    if (got > 0) { prune(item); touched(item); }
    return got;
  };

  /**
   * Füllt um. Reihenfolge: erst Flüssiges + Gelöstes (anteilig), dann
   * Feststoffe/Kristalle, zuletzt Gase. Es fließt nur, was im Ziel Platz hat;
   * die Summe beider Gefäße bleibt exakt erhalten. Vorratsbehälter als Quelle
   * werden nie leerer, als Ziel nehmen sie nichts an.
   * opts.only: 'liquid' | 'solid' | 'gas' (oder Liste) – nur diese Gruppe(n)
   * opts.id:   nur dieser Stoff
   */
  chem.transfer = function (from, to, amount, opts) {
    if (!from || !to || from === to || isInf(to)) return 0;
    amount = +amount;
    if (!(amount > 0)) return 0;
    var only = opts && opts.only ? (Array.isArray(opts.only) ? opts.only : [opts.only]) : null;
    var onlyId = opts && opts.id ? opts.id : null;
    var srcInf = isInf(from), src = view(from), moved = 0, g, i, e;
    var before = chem.total(to);

    for (g = 0; g < 3; g++) {
      if (only && only.indexOf(GROUP_NAME[g]) < 0) continue;
      var want = amount - moved;
      if (!(want > EPS)) break;
      var list = [], total = 0;
      for (i = 0; i < src.length; i++) {
        e = src[i];
        if ((GROUP[e.phase] === undefined ? 1 : GROUP[e.phase]) !== g || !(e.amount > EPS) || !G.SUB[e.id]) continue;
        if (onlyId && e.id !== onlyId) continue;
        list.push(e); total += e.amount;
      }
      if (!list.length) continue;
      var room = g === 2 ? chem.gasFree(to) : chem.free(to);
      if (srcInf) {
        var mi = Math.min(want, room);
        if (mi > EPS) { put(to, list[0].id, list[0].phase, mi); moved += mi; }
        break;
      }
      var m = Math.min(want, total, room), all = false;
      if (!(m > EPS)) break;
      if (m >= total || (total - m < TINY && room >= total)) { m = total; all = true; }    // Rest reist mit
      var f = m / total, sent = 0;
      for (i = 0; i < list.length; i++) {
        e = list[i];
        var part = all ? e.amount : (i === list.length - 1 ? m - sent : e.amount * f);
        if (part > e.amount) part = e.amount;
        if (!(part > 0)) continue;
        e.amount = all ? 0 : e.amount - part;
        put(to, e.id, e.phase, part);
        sent += part;
      }
      moved += sent;
      if (!all) break;          // Gruppe nicht erschöpft: Menge verbraucht oder Ziel voll
    }

    if (moved > 0) {
      var tFrom = srcInf || !u.isNum(from.temp) ? ROOM : from.temp, tTo = u.isNum(to.temp) ? to.temp : ROOM;
      if (Math.abs(tFrom - tTo) > 0.01) to.temp = (tTo * before + tFrom * moved) / (before + moved);
      if (!srcInf) { prune(from); touched(from); }
      touched(to);
    }
    return moved;
  };

  /** Leert ein Gefäß vollständig. Rückgabe: was entfernt wurde [{id, name, amount, phase}]. */
  chem.empty = function (item) {
    if (!item || isInf(item)) return [];
    var c = ents(item), out = [];
    for (var i = 0; i < c.length; i++) {
      if (c[i].amount > 0) out.push({ id: c[i].id, name: subName(c[i].id), amount: c[i].amount, phase: c[i].phase });
    }
    c.length = 0;
    item.temp = ROOM;
    item._rx = null; item._bl = null; item._sat = null;
    if (out.length) touched(item);
    return out;
  };

  /** Verschüttet einen Anteil (0..1) des Inhalts – z. B. bei einem Knall. Rückgabe wie empty(). */
  chem.spill = function (item, frac) {
    if (!item || isInf(item)) return [];
    frac = u.clamp01(+frac || 0);
    var c = ents(item), out = [];
    if (!(frac > 0)) return out;
    for (var i = 0; i < c.length; i++) {
      var d = c[i].amount * frac;
      if (c[i].amount - d < TINY) d = c[i].amount;
      if (!(d > 0)) continue;
      c[i].amount -= d;
      out.push({ id: c[i].id, name: subName(c[i].id), amount: d, phase: c[i].phase });
    }
    prune(item);
    if (out.length) touched(item);
    return out;
  };

  /** Was beim Gießen als Nächstes fließt: 'liquid' | 'solid' | 'gas' | null. */
  chem.pourKind = function (item) {
    if (!item) return null;
    var c = view(item), has = [false, false, false];
    for (var i = 0; i < c.length; i++) if (c[i].amount > EPS) has[GROUP[c[i].phase] === undefined ? 1 : GROUP[c[i].phase]] = true;
    return has[0] ? 'liquid' : has[1] ? 'solid' : has[2] ? 'gas' : null;
  };

  /** Mengen nach Aggregatzustand: { liquid, dissolved, solid, crystal, gas, fill, total }. */
  chem.parts = function (item) {
    var o = { liquid: 0, dissolved: 0, solid: 0, crystal: 0, gas: 0, fill: 0, total: 0 };
    if (!item) return o;
    var c = view(item);
    for (var i = 0; i < c.length; i++) {
      var a = c[i].amount;
      if (!(a > 0)) continue;
      if (o[c[i].phase] !== undefined) o[c[i].phase] += a; else o.solid += a;
      o.total += a;
      if (c[i].phase !== 'gas') o.fill += a;
    }
    return o;
  };

  function subName(id) { return G.SUB[id] ? G.SUB[id].name : String(id); }

  /* ==========================================================================
   * Tick: Temperatur, Reaktionen, Lösen, Eindampfen, Gas, Überlauf
   * ======================================================================== */
  var scratch = [], stamp = 0;
  var hintSeen = {};

  function candidates(item) {
    var c = ents(item), i, k, l;
    scratch.length = 0; stamp++;
    for (i = 0; i < c.length; i++) {
      l = rxByInput[c[i].id];
      if (!l) continue;
      for (k = 0; k < l.length; k++) if (l[k]._s !== stamp) { l[k]._s = stamp; scratch.push(l[k]); }
    }
    if (scratch.length > 1) scratch.sort(function (a, b) { return a.index - b.index; });
    return scratch;
  }
  /** Wie viele Reaktionseinheiten die vorhandenen Eingangsstoffe hergeben (0 = etwas fehlt). */
  function unitsAvail(item, cx, floor) {
    var units = Infinity;
    for (var i = 0; i < cx.ins.length; i++) {
      var a = amt(item, cx.ins[i].id, cx.ins[i].phases);
      if (!(a >= floor)) return 0;
      units = Math.min(units, a / cx.ins[i].n);
    }
    return units === Infinity ? 0 : units;
  }
  function catsOk(item, cx) {
    for (var i = 0; i < cx.cats.length; i++) if (!(amt(item, cx.cats[i].id, cx.cats[i].phases) >= MIN)) return false;
    return true;
  }
  function whereOk(cx, device) {
    if (cx.where === 'any') return true;
    if (cx.where === 'vessel') return !device;
    return device === cx.where;
  }
  /** Erste nicht erfüllte Bedingung: 'stir' | 'minTemp' | 'spark' | 'flame' | null. */
  function unmetNeed(cx, temp, stir, spark, flame) {
    if (cx.minTemp !== null && !(temp >= cx.minTemp)) return 'minTemp';
    if (cx.flame && !flame) return 'flame';
    if (cx.spark && !spark) return 'spark';
    if (cx.stir && !(stir > 0.05)) return 'stir';
    return null;
  }
  function restPhase(id, crystal) {
    var s = G.SUB[id];
    if (s && s.state === 'liquid') return 'liquid';
    if (s && s.state === 'gas') return 'gas';
    return crystal ? 'crystal' : 'solid';
  }
  function bangPower(level, amount) {
    if (amount < 2) return Math.max(1, level - 2);       // ein Krümel knallt nicht groß
    if (amount < 8) return Math.max(1, level - 1);
    return level;
  }
  function centre(item) {
    var T = typeOf(item);
    return { x: u.isNum(item.x) ? item.x : 0, y: (u.isNum(item.y) ? item.y : 0) - (T && T.h ? T.h * 0.6 : 30) };
  }
  /** Toast-Wunsch an die Oberfläche, je Text höchstens alle paar Sekunden. */
  function hint(text, kind, gap) {
    if (!chem.autoHints || !text) return;
    var now = u.now();
    if (hintSeen[text] !== undefined && now - hintSeen[text] < (gap || 6000)) return;
    hintSeen[text] = now;
    G.emit('hint', { text: text, kind: kind || 'info' });
  }
  function deviceExists(name) {
    var T = G.ITEM_TYPES;
    for (var k in T) if (T[k] && T[k].kind === 'machine' && (k === name || T[k].device === name)) return true;
    return false;
  }
  function needText(cx, need) {
    if (cx.rx.hint) return cx.rx.hint;
    if (need === 'stir') return 'Hier passiert erst etwas, wenn du umrührst.';
    if (need === 'minTemp') return 'Im Spielmodell startet dieser Vorgang erst mit Wärme.';
    if (need === 'flame') return 'Dieser Vorgang braucht eine Flamme.';
    if (need === 'spark') return 'Dieser Vorgang braucht einen Zündfunken.';
    return 'Für diesen Vorgang fehlt noch eine Bedingung.';
  }
  function whereText(cx) {
    if (cx.rx.hint) return cx.rx.hint;
    if (cx.where === 'vessel') return 'Dieser Vorgang läuft im Spielmodell nur in einem offenen Gefäß.';
    if (cx.where === 'chamber' && deviceExists('chamber')) return 'Dieser Vorgang läuft im Spiel nur in der Reaktionskammer.';
    if (cx.where === 'furnace' && deviceExists('furnace')) return 'Dieser Vorgang läuft im Spiel nur im Schmelzofen.';
    return 'Für diesen Vorgang fehlt im Spiel noch das passende Gerät.';
  }

  /** Gelöstes ohne Wasser fällt aus; Übersättigtes ebenfalls (nach dem Eindampfen als Kristalle). */
  function settle(item, crystal, events) {
    var c = ents(item), n = c.length, water = amt1(item, WATER, 'liquid'), changed = false, i, e, sub, ph;
    for (i = 0; i < n; i++) {
      e = c[i];
      if (e.phase !== 'dissolved' || !(e.amount > 0)) continue;
      sub = G.SUB[e.id];
      var out = 0;
      if (!(water > EPS)) out = e.amount;
      else if (sub && sub.solubility > 0) {
        var limit = sub.solubility * water / 100;
        if (e.amount > limit + 1e-7) out = e.amount - limit;
      }
      if (!(out > 0)) continue;
      ph = restPhase(e.id, crystal);
      if (ph === 'crystal' && !(amt1(item, e.id, 'crystal') >= MIN)) events.push(['crystals', { item: item, id: e.id }]);
      e.amount -= out;
      if (e.amount < EPS) e.amount = 0;
      put(item, e.id, ph, out);
      changed = true;
    }
    return changed;
  }

  function stirMult(item, env) {
    var manual = env.manual != null ? !!env.manual
      : !(typeof item.surface === 'string' && item.surface.indexOf('machine:') === 0);
    return manual && G.state && G.state.owned && G.state.owned.upgrades && G.state.owned.upgrades.rod2 ? 2 : 1;
  }

  function reactStep(item, dt, env, stir, events) {
    var cands = candidates(item);
    if (!cands.length) return false;
    var list = cands.slice(), changed = false, device = env.device || null, k, i;
    var st = item._rx || (item._rx = {});
    for (k = 0; k < list.length; k++) {
      var cx = list[k];
      if (cx.blocked) continue;
      var r = st[cx.id];
      var running = !!r && item._t - r.last < 0.6;
      var units = unitsAvail(item, cx, running ? EPS : TINY);
      if (!(units > 0) || !catsOk(item, cx)) { if (item._bl && item._bl[cx.id]) item._bl[cx.id] = false; continue; }
      var need = whereOk(cx, device) ? unmetNeed(cx, item.temp, stir, !!env.spark, !!env.flame) : 'where';
      if (need) {
        // einmal je Anlass Bescheid sagen, wenn zwei Stoffe zusammen sind, aber noch etwas fehlt
        if (cx.ins.length >= 2) {
          var bl = item._bl || (item._bl = {});
          if (!bl[cx.id]) {
            bl[cx.id] = true;
            if (need !== 'where') hint(needText(cx, need), 'info', 8000);
            else if (cx.rx.hint || cx.where === 'vessel' || deviceExists(cx.where)) hint(whereText(cx), 'info', 8000);
          }
        }
        continue;
      }
      if (item._bl && item._bl[cx.id]) item._bl[cx.id] = false;

      var run = cx.instant ? units : Math.min(units, cx.rate * dt);
      if ((units - run) * cx.maxN < TINY) run = units;           // sauber zu Ende reagieren
      if (!(run > 0)) continue;

      // Eingänge verbrauchen, Ausgänge erzeugen (erst alles Nicht-Gelöste, dann Gelöstes: Wasser kann Produkt sein)
      for (i = 0; i < cx.ins.length; i++) pull(item, cx.ins[i].id, cx.ins[i].phases, cx.ins[i].n * run);
      for (i = 0; i < cx.outs.length; i++) if (cx.outs[i].phase !== 'dissolved') put(item, cx.outs[i].id, cx.outs[i].phase, cx.outs[i].n * run);
      var water = amt1(item, WATER, 'liquid');
      for (i = 0; i < cx.outs.length; i++) {
        if (cx.outs[i].phase !== 'dissolved') continue;
        put(item, cx.outs[i].id, water > EPS ? 'dissolved' : restPhase(cx.outs[i].id, false), cx.outs[i].n * run);
      }
      if (cx.heat) item.temp = u.clamp(item.temp + cx.heat * run / 10, -50, 1500);
      changed = true;

      if (!r) r = st[cx.id] = { last: -10, acc: 0, emitT: -10 };
      var fresh = item._t - r.last >= 0.6, done = run >= units;
      r.last = item._t; r.acc += run;
      if (fresh || done || item._t - r.emitT >= 0.25) {       // gedrosselt; Anfang und Ende immer
        events.push(['reaction', { item: item, rx: cx.rx, units: r.acc, start: fresh, end: done }]);
        r.acc = 0; r.emitT = item._t;
      }
      if (cx.bang > 0 && (cx.instant || fresh)) {
        var amount = units * cx.nIn, pos = centre(item);
        events.push(['bang', { x: pos.x, y: pos.y, power: bangPower(cx.bang, amount), item: item, rx: cx.rx, amount: amount }]);
      }
      if (fresh) events.push(['_discover', cx]);
    }
    return changed;
  }

  function dissolveStep(item, dt, env, stir, events) {
    var water = amt1(item, WATER, 'liquid');
    if (!(water > EPS)) return false;
    var c = ents(item), n = c.length, changed = false, rate = -1, i, e, sub;
    for (i = 0; i < n; i++) {
      e = c[i];
      if ((e.phase !== 'solid' && e.phase !== 'crystal') || !(e.amount > EPS)) continue;
      sub = G.SUB[e.id];
      if (!sub || !(sub.solubility > 0)) continue;
      var room = sub.solubility * water / 100 - amt1(item, e.id, 'dissolved');
      var sat = item._sat || (item._sat = {});
      if (room <= 1e-7) {
        // gesättigt: beim Rühren einmal erklären, warum nichts mehr verschwindet
        if (stir > 0.2 && e.amount >= 0.05 && !sat[e.id]) {
          sat[e.id] = true;
          hint('Mehr ' + sub.name + ' löst sich in dieser Wassermenge nicht.', 'info', 8000);
        }
        continue;
      }
      if (sat[e.id] && room > 0.5) sat[e.id] = false;
      if (rate < 0) rate = Math.max(REST_RATE, STIR_RATE * stir * stirMult(item, env));
      var d = Math.min(rate * dt, room, e.amount);
      if (e.amount - d < TINY && room >= e.amount) d = e.amount;
      if (!(d > 0)) continue;
      e.amount -= d;
      if (e.amount < EPS) e.amount = 0;
      put(item, e.id, 'dissolved', d);
      changed = true;
      if (e.amount === 0 && !(amt(item, e.id, SOLIDS) > EPS)) {
        sat[e.id] = false;
        events.push(['dissolved', { item: item, id: e.id }]);
      }
    }
    return changed;
  }

  function evaporateStep(item, dt, events) {
    if (!(item.temp > 100)) return false;
    var c = ents(item), w = null, i;
    for (i = 0; i < c.length; i++) if (c[i].id === WATER && c[i].phase === 'liquid') { w = c[i]; break; }
    if (!w || !(w.amount > EPS)) return false;
    var over = item.temp - 100;
    var ev = Math.min(w.amount, u.clamp(over * 0.5, 0.5, 8) * dt);
    if (w.amount - ev < TINY) ev = w.amount;
    w.amount -= ev;
    if (w.amount < EPS) w.amount = 0;
    item.temp = 100 + over * Math.exp(-dt / 0.4);        // Sieden hält die Temperatur nahe 100 °C
    item._evap = item._t;
    item._boilAcc = (item._boilAcc || 0) + ev;
    if (item._t - (item._boilT === undefined ? -10 : item._boilT) >= 0.3) {
      events.push(['boil', { item: item, amount: item._boilAcc }]);
      item._boilAcc = 0; item._boilT = item._t;
    }
    return true;
  }

  function gasStep(item, dt, closed, events) {
    var c = ents(item), total = 0, escaped = 0, changed = false, i, e;
    for (i = 0; i < c.length; i++) {
      e = c[i];
      if (e.phase !== 'gas' || !(e.amount > 0)) continue;
      if (!closed) {
        var lose = e.amount * (1 - Math.exp(-dt / 0.5)) + 2 * dt;
        if (lose >= e.amount - TINY) lose = e.amount;
        e.amount -= lose; escaped += lose; changed = true;
      }
      total += e.amount;
    }
    var cap = chem.cap(item);
    if (total > cap + EPS) {                                // mehr Gas als hineinpasst entweicht
      var f = cap / total;
      for (i = 0; i < c.length; i++) if (c[i].phase === 'gas' && c[i].amount > 0) { escaped += c[i].amount * (1 - f); c[i].amount *= f; }
      changed = true;
    }
    if (escaped > 0) {
      item._gasAcc = (item._gasAcc || 0) + escaped;
      if (item._t - (item._gasT === undefined ? -10 : item._gasT) >= 0.3) {
        events.push(['gas:escape', { item: item, amount: item._gasAcc }]);
        item._gasAcc = 0; item._gasT = item._t;
      }
    }
    return changed;
  }

  function overflowStep(item, events) {
    var cap = chem.cap(item), over = sumGroup(item, false) - cap;
    if (!(over > 1e-9)) return false;
    var c = ents(item), lost = over, g, i, e;
    for (g = 0; g < 2 && over > 1e-12; g++) {              // erst Flüssiges (samt Schaum), dann Festes
      var total = 0;
      for (i = 0; i < c.length; i++) if (c[i].phase !== 'gas' && (GROUP[c[i].phase] === 0) === (g === 0) && c[i].amount > 0) total += c[i].amount;
      if (!(total > 0)) continue;
      var cut = Math.min(over, total), f = cut >= total ? 0 : 1 - cut / total;
      for (i = 0; i < c.length; i++) {
        e = c[i];
        if (e.phase !== 'gas' && (GROUP[e.phase] === 0) === (g === 0) && e.amount > 0) e.amount *= f;
      }
      over -= cut;
    }
    // Gleitkomma-Rest: notfalls den größten Eintrag minimal kürzen, damit fill <= cap sicher gilt
    var rest = sumGroup(item, false) - cap;
    if (rest > 0) {
      var big = null;
      for (i = 0; i < c.length; i++) if (c[i].phase !== 'gas' && (!big || c[i].amount > big.amount)) big = c[i];
      if (big) big.amount = Math.max(0, big.amount - rest);
    }
    item._ovAcc = (item._ovAcc || 0) + lost;
    if (item._t - (item._ovT === undefined ? -10 : item._ovT) >= 0.5) {
      var text = 'Übergelaufen! Was nicht mehr ins Gefäß passt, ist verloren.';
      events.push(['overflow', { item: item, amount: item._ovAcc, text: text }]);
      events.push(['_hint', text]);
      item._ovAcc = 0; item._ovT = item._t;
    }
    return true;
  }

  /**
   * Ein Simulationsschritt für ein Gefäß. dt in Sekunden (auf 0,1 begrenzt).
   * env = { stirring:0..1, heating:°C|null, closed:bool, device:'chamber'|'furnace'|null,
   *         spark:bool, flame:bool, manual?:bool }
   * Geschlossen (Gas bleibt drin, nichts verdampft) ist ein Gefäß, wenn env.closed oder item.closed
   * true ist oder der Typ nicht offen ist (Proben).
   */
  chem.tick = function (item, dt, env) {
    if (!item || !(dt > 0)) return;
    var T = typeOf(item);
    if (!T || !(T.capacity > 0) || isInf(item)) return;
    if (dt > 0.1) dt = 0.1;
    env = env || NOENV;
    var c = ents(item);
    var temp = u.isNum(item.temp) ? item.temp : ROOM;
    var heating = env.heating != null && u.isNum(+env.heating) ? +env.heating : null;

    if (!c.length && heating === null && Math.abs(temp - ROOM) < 0.01) {       // nichts zu tun
      item.temp = ROOM;
      if (item._cp) flushContents(item, dt);
      return;
    }
    item._t = (item._t || 0) + dt;

    // Temperatur: zur Wärmequelle hin oder zurück auf Raumtemperatur
    if (heating !== null) temp = heating + (temp - heating) * Math.exp(-dt / TAU_HEAT);
    else if (temp !== ROOM) {
      temp = ROOM + (temp - ROOM) * Math.exp(-dt / TAU_COOL);
      if (Math.abs(temp - ROOM) < 0.05) temp = ROOM;
    }
    item.temp = temp;

    var stir = u.clamp01(+env.stirring || 0);
    // geschlossen ist, was die Umgebung, der Gegenstand oder die Bauart (z. B. Proben) so festlegt
    var closed = env.closed === true || item.closed === true || T.open === false;
    var e = item._e || (item._e = {});
    e.stir = stir; e.device = env.device || null; e.spark = !!env.spark; e.flame = !!env.flame; e.closed = closed;

    var changed = false, events = [];
    if (c.length) {
      if (reactStep(item, dt, env, stir, events)) changed = true;
      if (settle(item, item._evap !== undefined && item._t - item._evap < 0.5, events)) changed = true;
      if (dissolveStep(item, dt, env, stir, events)) changed = true;
      if (!closed && evaporateStep(item, dt, events)) { changed = true; settle(item, true, events); }
      if (gasStep(item, dt, closed, events)) changed = true;
      if (overflowStep(item, events)) changed = true;
      prune(item);
    }
    if (!u.isNum(item.temp)) item.temp = ROOM;
    item.temp = u.clamp(item.temp, -50, 1500);

    if (changed) { item._q = 0; item._pc = true; item._cp = true; if (G.save) G.save.dirty = true; }
    else {
      item._q = (item._q || 0) + dt;
      if (item._q > 1 && c.length) dust(item);
    }

    // Ereignisse erst jetzt verschicken: Zuhörer dürfen den Inhalt verändern (z. B. Verschütten beim Knall)
    for (var i = 0; i < events.length; i++) {
      var name = events[i][0], p = events[i][1];
      if (name === '_discover') discoverRx(p);
      else if (name === '_hint') hint(p, 'warn', 4000);
      else G.emit(name, p);
    }

    // fertige Produkte von selbst erkennen (gedrosselt)
    if (item._pc) {
      item._pt = (item._pt || 0) + dt;
      if (item._pt >= 0.3) {
        item._pt = 0; item._pc = false;
        var p2 = chem.matchProduct(item);
        if (p2) G.discover('products', p2.id);
      }
    }
    if (item._cp) flushContents(item, dt);
  };

  function flushContents(item, dt) {
    item._cq = (item._cq || 0) + dt;
    if (item._cq >= 0.1) {
      item._cq = 0; item._cp = false; item._ce = u.now();
      G.emit('contents', { item: item });
    }
  }
  /** Staubreste (< 0,005) entfernen, sobald im Gefäß eine Sekunde lang nichts mehr passiert ist. */
  function dust(item) {
    var c = ents(item), removed = false;
    for (var i = c.length - 1; i >= 0; i--) if (!(c[i].amount >= TINY)) { c.splice(i, 1); removed = true; }
    if (removed) item._cp = true;
  }
  function discoverRx(cx) {
    G.discover('reactions', cx.id);
    for (var i = 0; i < cx.outs.length; i++) {
      var s = G.SUB[cx.outs[i].id];
      if (s && s.kind !== 'element') G.discover('substances', s.id, { silent: true });
    }
  }

  /** Läuft im Gefäß gerade eine Reaktion? */
  chem.reacting = function (item) {
    if (!item || !item._rx) return false;
    for (var k in item._rx) if (item._rx[k] && item._t - item._rx[k].last < 0.35) return true;
    return false;
  };
  /** Vorgänge (Datensätze aus G.REACTIONS), die gerade ablaufen – für Blasen, Schaum, Glühen. */
  chem.activeReactions = function (item) {
    var out = [];
    if (!item || !item._rx) return out;
    for (var i = 0; i < RX.length; i++) {
      var r = item._rx[RX[i].id];
      if (r && item._t - r.last < 0.35) out.push(RX[i].rx);
    }
    return out;
  };
  chem.isBoiling = function (item) {
    return !!item && item._evap !== undefined && item._t - item._evap < 0.35 && amt1(item, WATER, 'liquid') > EPS;
  };

  /* ==========================================================================
   * Produkte (benannte, verkäufliche Gemische)
   * ======================================================================== */
  function productFits(item, p, total) {
    var matched = 0;
    for (var i = 0; i < p.recipe.length; i++) {
      var r = p.recipe[i], a = amt(item, r.id, r.phases), frac = a / total;
      if (!(a >= MIN) || frac < r.min - 1e-9 || frac > r.max + 1e-9) return false;
      matched += a;
    }
    if (p.clean) {
      // Mehrfach genannte Stoffe nicht doppelt zählen: Rest = alles, was zu keiner Rezeptzeile passt
      var c = ents(item), other = 0;
      for (var k = 0; k < c.length; k++) {
        if (!(c[k].amount > 0)) continue;
        var ok = false;
        for (var j = 0; j < p.recipe.length && !ok; j++) ok = p.recipe[j].id === c[k].id && inPhases(c[k].phase, p.recipe[j].phases);
        if (!ok) other += c[k].amount;
      }
      if (other / total > 0.02 + 1e-9) return false;
    }
    return true;
  }
  /** Das passende Produkt (Datensatz aus G.PRODUCTS) oder null. Bei mehreren Treffern das wertvollste. */
  chem.matchProduct = function (item) {
    if (!item || isInf(item)) return null;
    var total = chem.total(item);
    if (!(total >= 0.5)) return null;
    var best = null;
    for (var i = 0; i < PRODUCTS.length; i++) {
      var p = PRODUCTS[i];
      if (!productFits(item, p, total)) continue;
      if (!best || p.value > best.value || (p.value === best.value && p.recipe.length > best.recipe.length)) best = p;
    }
    return best ? best.p : null;
  };
  /** Das Rezept stimmt, aber es ist noch etwas anderes im Gefäß: sagt, was stört. */
  function cleanHint(item, p, water) {
    var c = ents(item), worst = null, i, j;
    for (i = 0; i < c.length; i++) {
      if (!(c[i].amount > 0)) continue;
      var ok = false;
      for (j = 0; j < p.recipe.length && !ok; j++) ok = p.recipe[j].id === c[i].id && inPhases(c[i].phase, p.recipe[j].phases);
      if (!ok && (!worst || c[i].amount > worst.amount)) worst = c[i];
    }
    if (!worst) return null;
    var name = subName(worst.id), wanted = null;
    for (j = 0; j < p.recipe.length; j++) if (p.recipe[j].id === worst.id) wanted = p.recipe[j];
    if (wanted && wanted.phases && wanted.phases.indexOf('dissolved') >= 0 && (worst.phase === 'solid' || worst.phase === 'crystal') && water > EPS) {
      var s = G.SUB[worst.id], limit = s && s.solubility > 0 ? s.solubility * water / 100 : 0;
      return amt1(item, worst.id, 'dissolved') >= limit - 1e-6
        ? 'Für ' + p.p.name + ' ist zu viel ' + name + ' im Gefäß – gib mehr Wasser dazu.'
        : 'Für ' + p.p.name + ' muss ' + name + ' erst vollständig gelöst sein – rühre um.';
    }
    return 'Für ' + p.p.name + ' darf nichts anderes im Gefäß sein – hier stört ' + name + '.';
  }
  /** Erklärt, warum (noch) kein Produkt erkannt wird, wenn eines in Reichweite ist – sonst null. */
  chem.productHint = function (item) {
    if (!item || isInf(item)) return null;
    var total = chem.total(item);
    if (!(total >= 0.5) || chem.matchProduct(item)) return null;
    var water = amt1(item, WATER, 'liquid'), best = null, bestScore = -1;
    for (var i = 0; i < PRODUCTS.length; i++) {
      var p = PRODUCTS[i], all = true, okCount = 0, text = null, j, r, any, a, name;
      for (j = 0; j < p.recipe.length; j++) if (!(amt(item, p.recipe[j].id, null) >= MIN)) { all = false; break; }
      if (!all) continue;
      for (j = 0; j < p.recipe.length; j++) {
        r = p.recipe[j]; any = amt(item, r.id, null); a = amt(item, r.id, r.phases); name = subName(r.id);
        if (a >= MIN && a / total >= r.min - 1e-9 && a / total <= r.max + 1e-9) { okCount++; continue; }
        if (text) continue;
        if (r.phases && r.phases.indexOf('dissolved') >= 0 && any - a >= MIN && water > EPS) {
          var s = G.SUB[r.id], limit = s && s.solubility > 0 ? s.solubility * water / 100 : 0;
          text = a >= limit - 1e-6
            ? 'Für ' + p.p.name + ' ist zu viel ' + name + ' im Gefäß – gib mehr Wasser dazu.'
            : 'Für ' + p.p.name + ' muss ' + name + ' erst vollständig gelöst sein – rühre um.';
        } else if (r.phases && r.phases.indexOf('crystal') >= 0 && any - a >= MIN) {
          text = 'Für ' + p.p.name + ' müssen daraus erst Kristalle wachsen.';
        } else if (a / total < r.min) text = 'Für ' + p.p.name + ' ist noch zu wenig ' + name + ' enthalten.';
        else if (a / total > r.max) text = 'Für ' + p.p.name + ' ist zu viel ' + name + ' enthalten.';
        else text = 'Für ' + p.p.name + ' liegt ' + name + ' noch nicht in der passenden Form vor.';
      }
      if (!text && p.clean) text = cleanHint(item, p, water);
      if (text && okCount > bestScore) { bestScore = okCount; best = text; }
    }
    return best;
  };

  /* ==========================================================================
   * Beschreibung, Hinweise, Bewertung, Farbe
   * ======================================================================== */
  var PHASE_ORDER = { liquid: 0, dissolved: 1, solid: 2, crystal: 3, gas: 4 };
  function phaseLabel(phase, inWater) {
    return phase === 'liquid' ? 'flüssig' : phase === 'dissolved' ? 'gelöst' : phase === 'gas' ? 'Gas'
      : phase === 'crystal' ? 'Kristalle' : (inWater ? 'ungelöst' : 'fest');
  }
  chem.phaseLabel = phaseLabel;

  /** Zustand in Worten: { label, states:[…] } – label ist genau einer der festen Texte. */
  chem.state = function (item) {
    var states = [];
    if (!item) return { label: 'leer', states: ['leer'] };
    if (isInf(item)) return { label: 'unerschöpflicher Vorrat', states: ['unerschöpflicher Vorrat'] };
    var p = chem.parts(item);
    if (p.total < MIN) return { label: 'leer', states: ['leer'] };
    var c = ents(item), water = amt1(item, WATER, 'liquid'), wet = water >= MIN;
    var und = 0, allSat = true, anyDis = false, otherSolid = 0, i, e, s;
    for (i = 0; i < c.length; i++) {
      e = c[i];
      if ((e.phase !== 'solid' && e.phase !== 'crystal') || !(e.amount >= MIN)) continue;
      s = G.SUB[e.id];
      if (wet && s && s.solubility > 0) {
        und += e.amount;
        var d = amt1(item, e.id, 'dissolved');
        if (d < s.solubility * water / 100 - 1e-6) allSat = false;
        if (d >= MIN) anyDis = true;
      } else otherSolid += e.amount;
    }
    var label;
    if (und >= MIN) label = allSat ? 'gesättigt – mehr löst sich nicht' : anyDis ? 'teilweise gelöst' : 'ungelöst';
    else if (p.dissolved >= MIN) label = otherSolid >= MIN ? 'teilweise gelöst' : 'vollständig gelöst';
    else if (wet && otherSolid >= MIN) label = 'ungelöst';
    else if (p.liquid >= MIN && p.solid + p.crystal < MIN) label = 'flüssig';
    else if (p.solid + p.crystal >= MIN && p.liquid < MIN) label = 'fest';
    else if (p.gas >= MIN && p.fill < MIN) label = 'gasförmig';
    else label = 'Gemisch';
    states.push(label);
    var hot = u.isNum(item.temp) && item.temp >= HOT;
    if (hot) states.unshift('heiß');
    if (chem.reacting(item)) states.unshift('reagiert gerade');
    return { label: states[0], states: states };
  };

  /**
   * Hinweise in Worten: unerfüllte Bedingungen eines Vorgangs, Sättigung,
   * oder der ehrliche Satz, dass eine Kombination nicht untersucht ist.
   * env ist optional (sonst gelten die Bedingungen des letzten Ticks).
   */
  chem.diagnose = function (item, env) {
    var out = [];
    if (!item || isInf(item)) return out;
    var c = ents(item), i, k, e, s;
    function add(t) { if (t && out.indexOf(t) < 0 && out.length < 4) out.push(t); }
    var le = env || item._e || NOENV;
    var stir = env ? u.clamp01(+env.stirring || 0) : (le.stir || 0);
    var device = le.device || null, temp = u.isNum(item.temp) ? item.temp : ROOM;

    // 1) Vorgänge, deren Stoffe da sind, die aber nicht laufen können
    var cands = candidates(item).slice();
    for (k = 0; k < cands.length; k++) {
      var cx = cands[k];
      if (cx.blocked) continue;
      var allIds = true, phaseMiss = null;
      for (i = 0; i < cx.ins.length; i++) {
        if (!(amt(item, cx.ins[i].id, null) >= MIN)) { allIds = false; break; }
        if (!(amt(item, cx.ins[i].id, cx.ins[i].phases) >= TINY) && !phaseMiss) phaseMiss = cx.ins[i];
      }
      if (!allIds) continue;
      if (phaseMiss) {
        if (cx.ins.length < 2) continue;
        var nm = subName(phaseMiss.id);
        if (phaseMiss.phases.indexOf('dissolved') >= 0) add('Dafür muss ' + nm + ' erst in Wasser gelöst sein.');
        else if (phaseMiss.phases.indexOf('liquid') >= 0) add('Dafür muss ' + nm + ' flüssig vorliegen.');
        else add('Dafür liegt ' + nm + ' noch nicht in der passenden Form vor.');
        continue;
      }
      if (!catsOk(item, cx)) { add(cx.rx.hint || 'Hier fehlt noch ein Hilfsstoff, der den Vorgang in Gang bringt.'); continue; }
      if (!whereOk(cx, device)) { add(whereText(cx)); continue; }
      var need = unmetNeed(cx, temp, stir, !!le.spark, !!le.flame);
      if (need) add(needText(cx, need));
    }

    // 2) Lösen: gesättigt / unlöslich / Rühren hilft
    var water = amt1(item, WATER, 'liquid');
    if (water >= MIN) {
      for (i = 0; i < c.length; i++) {
        e = c[i];
        if ((e.phase !== 'solid' && e.phase !== 'crystal') || !(e.amount >= MIN)) continue;
        s = G.SUB[e.id];
        if (!s) continue;
        if (s.solubility > 0) {
          var room = s.solubility * water / 100 - amt1(item, e.id, 'dissolved');
          if (room <= 1e-6) add('Mehr ' + s.name + ' löst sich in dieser Wassermenge nicht.');
          else add('Rühre um, dann löst sich ' + s.name + ' schneller.');
        } else if (s.solubility === 0) add(s.name + ' löst sich im Spielmodell nicht in Wasser.');
      }
    }

    // 3) Mindestens zwei Stoffe ohne modellierten Zusammenhang
    var ids = [], keepGas = !!le.closed;               // Gas in offenen Gefäßen ist gleich wieder weg
    for (i = 0; i < c.length; i++) {
      if (c[i].amount >= 0.05 && G.SUB[c[i].id] && ids.indexOf(c[i].id) < 0 && (keepGas || c[i].phase !== 'gas')) ids.push(c[i].id);
    }
    if (ids.length >= 2) {
      var group = ids.map(function (_, n) { return n; });
      var findRoot = function (n) { while (group[n] !== n) n = group[n]; return n; };
      for (i = 0; i < ids.length; i++) for (k = i + 1; k < ids.length; k++) {
        if (knownPair(ids[i], ids[k])) group[findRoot(i)] = findRoot(k);
      }
      var root = findRoot(0), connected = true;
      for (i = 1; i < ids.length; i++) if (findRoot(i) !== root) connected = false;
      if (!connected) {
        if (out.length >= 4) out.length = 3;
        out.push('Diese Kombination ist im Spiel noch nicht untersucht.');
      }
    }
    return out;
  };
  /** Gibt es für zwei Stoffe einen modellierten Zusammenhang (Vorgang, Produkt oder Lösen in Wasser)? */
  function knownPair(a, b) {
    if (related[a < b ? a + '|' + b : b + '|' + a]) return true;
    var other = a === WATER ? b : b === WATER ? a : null;
    if (other === null) return false;
    var s = G.SUB[other];
    return !!s && s.solubility !== undefined;        // löslich oder ausdrücklich unlöslich
  }

  /**
   * Inhaltsübersicht für Karten.
   * { title, lines:[{id,name,formula,amount,phase,phaseLabel,text}], summary:[{id,name,formula,amount}],
   *   total, cap, free, stateLabel, states, temp, hints, text, unitNote, infinite }
   */
  chem.describe = function (item) {
    var out = {
      title: G.itemKit && G.itemKit.name ? G.itemKit.name(item) : '', lines: [], summary: [],
      total: 0, cap: 0, free: 0, stateLabel: 'leer', states: ['leer'], temp: ROOM, hints: [], text: '',
      unitNote: 'Einheiten sind vereinfachte Spielmengen.', infinite: false,
    };
    if (!item) return out;
    out.cap = chem.cap(item);
    out.temp = Math.round(u.isNum(item.temp) ? item.temp : ROOM);
    var st = chem.state(item), i, e, s;
    out.stateLabel = st.label; out.states = st.states;
    if (isInf(item)) {
      s = G.SUB[item.sub] || { name: String(item.sub), formula: '' };
      out.infinite = true; out.total = Infinity;
      out.lines.push({ id: item.sub, name: s.name, formula: s.formula, amount: Infinity, phase: defPhase(item.sub),
        phaseLabel: phaseLabel(defPhase(item.sub), false), text: s.name + ': unerschöpflicher Vorrat', infinite: true });
      out.summary.push({ id: item.sub, name: s.name, formula: s.formula, amount: Infinity });
      out.text = out.title + ' · ' + s.name + ': unerschöpflich';
      return out;
    }
    var c = ents(item).filter(function (x) { return x.amount >= MIN && G.SUB[x.id]; });
    c.sort(function (a, b) { return (PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase]) || (b.amount - a.amount); });
    var wet = amt1(item, WATER, 'liquid') >= MIN, byId = {};
    for (i = 0; i < c.length; i++) {
      e = c[i]; s = G.SUB[e.id];
      var a = u.r2(e.amount), pl = phaseLabel(e.phase, wet);
      out.lines.push({ id: e.id, name: s.name, formula: s.formula, amount: a, phase: e.phase, phaseLabel: pl,
        text: s.name + (e.phase === 'liquid' ? '' : ' (' + pl + ')') + ': ' + u.units(a) });
      if (byId[e.id]) byId[e.id].amount = u.r2(byId[e.id].amount + a);
      else { byId[e.id] = { id: e.id, name: s.name, formula: s.formula, amount: a }; out.summary.push(byId[e.id]); }
      out.total += e.amount;
    }
    out.total = u.r2(out.total);
    out.free = u.r2(chem.free(item));
    out.hints = chem.diagnose(item);
    var bits = [out.title];
    for (i = 0; i < out.summary.length; i++) bits.push(out.summary[i].name + ': ' + u.units(out.summary[i].amount));
    bits.push('Zustand: ' + out.stateLabel);
    out.text = bits.join(' · ');
    return out;
  };

  /**
   * Modellwert des Inhalts (ohne Modusregeln – die wendet G.economy an):
   * Σ Stoffwert × Menge + (Produkt ? Wert je Einheit × Gesamtmenge).
   * { lines:[{name, amount, unit, total, id, product?, note?}], product|null, total, hint|null }
   */
  chem.appraise = function (item) {
    var out = { lines: [], product: null, total: 0, hint: null };
    if (!item || isInf(item)) return out;
    var c = ents(item), byId = {}, order = [], i, s, all = 0;
    for (i = 0; i < c.length; i++) {
      if (!(c[i].amount >= MIN) || !G.SUB[c[i].id]) continue;
      if (!byId[c[i].id]) { byId[c[i].id] = 0; order.push(c[i].id); }
      byId[c[i].id] += c[i].amount;
      all += c[i].amount;
    }
    if (!order.length) return out;
    var p = chem.matchProduct(item), sum = 0;
    if (p) {
      var unit = u.isNum(p.valuePerUnit) && p.valuePerUnit > 0 ? p.valuePerUnit : 0;
      var parts = order.map(function (id) { return { id: id, name: subName(id), amount: u.r2(byId[id]) }; });
      var line = { id: p.id, name: p.name, amount: u.r2(all), unit: unit, total: u.r2(all * unit), product: true, parts: parts };
      out.lines.push(line); out.product = p; sum += line.total;
    }
    for (i = 0; i < order.length; i++) {
      s = G.SUB[order[i]];
      var val = s.value > 0 ? s.value : 0;
      if (p && !(val > 0)) continue;                     // im Produkt enthalten
      var l = { id: s.id, name: s.name, amount: u.r2(byId[s.id]), unit: val, total: u.r2(byId[s.id] * val) };
      if (!(val > 0)) l.note = 'kein Verkaufswert';
      out.lines.push(l); sum += l.total;
    }
    out.total = u.r2(sum);
    if (!p) out.hint = chem.productHint(item);
    return out;
  };

  /** Farbe des flüssigen Anteils als [r,g,b,a] – oder null, wenn nichts Flüssiges da ist. */
  chem.mixRGBA = function (item) {
    if (!item) return null;
    var c = view(item), w = 0, pa = 0, pr = 0, pg = 0, pb = 0, i, e, s, col;
    for (i = 0; i < c.length; i++) {
      e = c[i];
      if (e.phase !== 'liquid' || !(e.amount > 0)) continue;
      s = G.SUB[e.id];
      col = u.parseColor(s ? s.color : '#9ecbea');
      w += e.amount; pa += e.amount * col[3];
      pr += e.amount * col[3] * col[0]; pg += e.amount * col[3] * col[1]; pb += e.amount * col[3] * col[2];
    }
    if (!(w > EPS)) return null;
    var a = pa / w, r, g, b;
    if (pa > EPS) { r = pr / pa; g = pg / pa; b = pb / pa; } else { r = 200; g = 225; b = 240; }
    for (i = 0; i < c.length; i++) {
      e = c[i];
      if (e.phase !== 'dissolved' || !(e.amount > 0)) continue;
      s = G.SUB[e.id];
      if (!s || typeof s.solColor !== 'string') continue;
      col = u.parseColor(s.solColor);
      var k = (1 - Math.exp(-(e.amount / w) / 0.07)) * col[3];
      r += (col[0] - r) * k; g += (col[1] - g) * k; b += (col[2] - b) * k;
      a += (1 - a) * k;
    }
    return [r, g, b, a];
  };
  /** CSS-Farbe des flüssigen Anteils (durchsichtig, wenn nichts Flüssiges da ist). Zwischengespeichert. */
  chem.mixColor = function (item) {
    if (!item) return 'rgba(0,0,0,0)';
    var c = view(item), sig = c.length, i;
    for (i = 0; i < c.length; i++) {
      sig = sig * 31 + c[i].amount * (i + 1.37) + (c[i].phase ? c[i].phase.length * 7.1 : 0) +
        (c[i].id ? c[i].id.length * 3.3 + c[i].id.charCodeAt(0) : 0);
    }
    if (item._mcs === sig && item._mc) return item._mc;
    var rgba = chem.mixRGBA(item);
    item._mcs = sig;
    item._mc = rgba ? u.css(rgba) : 'rgba(0,0,0,0)';
    return item._mc;
  };

  /* ==========================================================================
   * Entdeckungen
   * ======================================================================== */
  var KIND_LIST = { elements: 1, substances: 1, reactions: 1, products: 1 };
  function findById(list, id) {
    if (Array.isArray(list)) for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function lookup(kind, id) {
    if (kind === 'elements') { var s = G.SUB[id]; return s && s.kind === 'element' ? s.el : null; }
    if (kind === 'substances') return G.SUB[id] || null;
    if (kind === 'reactions') return findById(G.REACTIONS, id);
    if (kind === 'products') return findById(G.PRODUCTS, id);
    return null;
  }
  /**
   * Trägt eine Entdeckung genau einmal ins Laborbuch ein. Rückgabe: true, wenn
   * sie neu war. Im Tycoon-Modus wird der Bonus gutgeschrieben (Elemente 1 €,
   * Vorgänge/Produkte laut Daten). opts.silent: nur eintragen – kein Bonus,
   * kein 'discovery'-Ereignis.
   */
  G.discover = function (kind, id, opts) {
    var st = G.state;
    if (!st || !KIND_LIST[kind] || typeof id !== 'string') return false;
    var d = st.discoveries || (st.discoveries = {});
    var map = d[kind] || (d[kind] = {});
    if (map[id]) return false;
    var entry = lookup(kind, id);
    if (!entry) return false;
    map[id] = Date.now();
    if (kind === 'elements') { var sm = d.substances || (d.substances = {}); if (!sm[id]) sm[id] = map[id]; }
    if (G.save) G.save.dirty = true;
    if (opts && opts.silent) return true;
    var bonus = 0;
    if (st.mode === 'tycoon') {
      if (kind === 'elements') bonus = 1;
      else if (kind !== 'substances' && u.isNum(entry.bonus) && entry.bonus > 0) bonus = entry.bonus;
    }
    G.emit('discovery', { kind: kind, id: id, entry: entry, bonus: bonus, label: entry.label || null });
    if (bonus > 0 && G.economy && G.economy.addMoney) G.economy.addMoney(bonus, 'discovery');
    return true;
  };
  G.isDiscovered = function (kind, id) {
    var d = G.state && G.state.discoveries && G.state.discoveries[kind];
    return !!(d && d[id]);
  };

  /**
   * Untersuchen: trägt ein, was im Gefäß zu sehen ist (Elemente – mit Bonus
   * beim ersten Mal –, Stoffe, erkanntes Produkt) und liefert describe(item).
   */
  chem.examine = function (item) {
    if (!item) return chem.describe(item);
    var T = typeOf(item), c = ents(item), i, s;
    if (T && T.kind === 'sample' && item.el) G.discover('elements', item.el);
    if (isInf(item)) G.discover('substances', item.sub, { silent: true });
    else {
      for (i = 0; i < c.length; i++) {
        s = G.SUB[c[i].id];
        if (!s || !(c[i].amount >= MIN)) continue;
        if (s.kind === 'element') G.discover('elements', s.id);
        else G.discover('substances', s.id, { silent: true });
      }
      var p = chem.matchProduct(item);
      if (p) G.discover('products', p.id);
    }
    return chem.describe(item);
  };

  chem.rebuild();
})(window.G = window.G || {});
