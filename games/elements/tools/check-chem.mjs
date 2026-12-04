#!/usr/bin/env node
// Prüfwerkzeug für die Chemie-Daten:
//   src/11-data-substances.js  (G.SUBSTANCE_DEFS)
//   src/12-data-reactions.js   (G.REACTIONS, G.PRODUCTS)
//
// Lädt 10/11/12 in einer vm-Sandbox mit Stub-`window` und prüft die Daten gegen
// die Schemata aus Spez. §4.2–4.4, die Ehrlichkeits- und Sicherheitsregeln aus
// §14 und die Wirtschaftsregel R18 (Gratis-Rohstoffe bringen kein Geld).
// Die Engine ist rein datengetrieben – was hier durchfällt, wäre im Spiel ein
// stiller Fehler (unbekannte id, falsche Phase, unerreichbarer Stoff …).
//
//   node tools/check-chem.mjs             -> Prüfliste + Übersicht, Exit-Code 1 bei Fehlern
//   node tools/check-chem.mjs --strict    -> auch Warnungen führen zu Exit-Code 1
//   node tools/check-chem.mjs --table     -> zusätzlich Tabelle aller Vorgänge, Stoffe, Produkte
//   node tools/check-chem.mjs --proben    -> jede Rezeptprobe einzeln auflisten
//   node tools/check-chem.mjs --quiet     -> nur Fehler/Warnungen und das Ergebnis
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const QUIET = flag('--quiet'), TABLE = flag('--table'), STRICT = flag('--strict'), PROBEN = flag('--proben');

// ---------------------------------------------------------------------------
// Erlaubte Werte (aus der Spezifikation, hier bewusst eigenständig notiert)
// ---------------------------------------------------------------------------
const KINDS_SUB = ['compound', 'mixture'];                  // 'element' ist in SUBSTANCE_DEFS verboten
const KINDS_PRODUCT = ['element', 'compound', 'mixture'];
const STATES = ['solid', 'liquid', 'gas'];
const FORMS = ['crystals', 'powder', 'chunks', 'metal', 'liquid', 'gas', 'foam'];
const FORMS_BY_STATE = { solid: ['crystals', 'powder', 'chunks', 'metal'], liquid: ['liquid', 'foam'], gas: ['gas'] };
const PHASES = ['solid', 'liquid', 'dissolved', 'gas', 'crystal'];
const LABELS = ['known', 'simplified', 'virtual'];
const WHERES = ['vessel', 'chamber', 'furnace', 'any'];
const NEED_KEYS = ['stir', 'minTemp', 'spark', 'flame'];
const FX_NUM = ['bubbles', 'smoke', 'sparks', 'flash', 'bang', 'foam'];
const FX_COLOR = ['flame', 'glow'];
const FX_KEYS = [...FX_NUM, ...FX_COLOR, 'sound'];
const SOUNDS = ['fizz', 'fizzBurst', 'gas', 'pop', 'splash', 'bang1', 'bang2', 'bang3', 'clink', 'clinkSoft', 'drop'];
const SEED_IDS = ['h2o', 'nacl', 'zucker'];
const SEED_PRODUCTS = ['salzloesung', 'zuckerwasser'];
const TOXIC_GAS_OUTPUTS = ['F', 'Cl', 'Br'];                 // dürfen nie als Produkt entstehen (§14)
const MAX_TEMP_PLATE = 300;                                   // Heizplatte heizt bis etwa 300 °C
const SUB_KEYS = ['id', 'name', 'formula', 'kind', 'state', 'form', 'color', 'solColor', 'solubility', 'value', 'stock', 'hazard', 'desc'];
const RX_KEYS = ['id', 'name', 'label', 'where', 'needs', 'inputs', 'outputs', 'catalysts', 'rate', 'instant', 'heat', 'fx', 'bonus', 'text', 'hint', 'eq'];
const PR_KEYS = ['id', 'name', 'kind', 'recipe', 'clean', 'valuePerUnit', 'bonus', 'label', 'text'];

// ---------------------------------------------------------------------------
// Meldungen
// ---------------------------------------------------------------------------
const errors = [], warnings = [], infos = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const info = (m) => infos.push(m);
const isNum = (v) => typeof v === 'number' && isFinite(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const say = (s = '') => { if (!QUIET) console.log(s); };

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------
const win = {};
win.window = win;
win.console = { log() {}, warn() {}, error() {} };
const ctx = vm.createContext(win);
function load(rel, required) {
  const file = path.join(ROOT, 'src', rel);
  try {
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: rel });
    return true;
  } catch (e) {
    (required ? err : warn)(`src/${rel} lässt sich nicht laden: ${e && e.message}`);
    return false;
  }
}
const canon = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'elements-canonical.json'), 'utf8'));
const elementsLoaded = load('10-data-elements.js', false);
load('11-data-substances.js', true);
load('12-data-reactions.js', true);
const G = win.G || {};

const CANON = new Map(canon.map((e) => [e.sym, e]));
const EL = new Map();                                         // sym -> Eintrag aus G.ELEMENTS (falls geladen)
if (elementsLoaded && Array.isArray(G.ELEMENTS)) for (const e of G.ELEMENTS) if (e && e.sym) EL.set(e.sym, e);
if (elementsLoaded) {
  for (const sym of CANON.keys()) if (!EL.has(sym)) warn(`G.ELEMENTS enthält das kanonische Symbol ${sym} nicht (Prüfung nutzt die kanonische Liste).`);
}
// Die Elementdaten gelten als "angereichert", sobald Kategorien vergeben sind –
// erst dann sind state / virtualModel für Plausibilitätsprüfungen brauchbar.
const ENRICHED = [...EL.values()].filter((e) => e.cat && e.cat !== 'unbekannt').length >= 100;
const elName = (sym) => (CANON.get(sym) || {}).name || sym;
const isElement = (id) => CANON.has(id);

const DEFS = Array.isArray(G.SUBSTANCE_DEFS) ? G.SUBSTANCE_DEFS : [];
const RXS = Array.isArray(G.REACTIONS) ? G.REACTIONS : [];
const PRODS = Array.isArray(G.PRODUCTS) ? G.PRODUCTS : [];
if (!Array.isArray(G.SUBSTANCE_DEFS)) err('G.SUBSTANCE_DEFS fehlt oder ist kein Array.');
if (!Array.isArray(G.REACTIONS)) err('G.REACTIONS fehlt oder ist kein Array.');
if (!Array.isArray(G.PRODUCTS)) err('G.PRODUCTS fehlt oder ist kein Array.');

const SUB = new Map();
for (const d of DEFS) if (d && isStr(d.id) && !SUB.has(d.id)) SUB.set(d.id, d);
const exists = (id) => SUB.has(id) || isElement(id);
const nameOf = (id) => (SUB.has(id) ? SUB.get(id).name : elName(id));

/** Aggregatzustand bei Zimmertemperatur; null = (noch) unbekannt. */
function stateOf(id) {
  if (SUB.has(id)) return SUB.get(id).state;
  if (!ENRICHED || !EL.has(id)) return null;
  const s = EL.get(id).state;
  return s === 'liquid' || s === 'gas' ? s : 'solid';
}
/** Phasen, in denen ein Stoff sinnvoll in einem Gefäß vorkommen kann. */
function allowedPhases(id) {
  const st = stateOf(id);
  if (st === null) return PHASES;
  const sol = SUB.has(id) && SUB.get(id).solubility > 0;
  if (st === 'gas') return ['gas'];
  if (st === 'liquid') return sol ? ['liquid', 'dissolved'] : ['liquid'];
  return sol ? ['solid', 'crystal', 'dissolved'] : ['solid', 'crystal'];
}
const phaseList = (p) => (Array.isArray(p) ? p : [p]);

// ---------------------------------------------------------------------------
// Hilfsprüfungen
// ---------------------------------------------------------------------------
/** Farben, wie G.u.parseColor sie versteht: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(). */
function parseColor(c) {
  if (typeof c !== 'string') return null;
  const s = c.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (m) {
    const h = m[1], long = h.length > 4;
    const ch = (i) => parseInt(long ? h.slice(i * 2, i * 2 + 2) : h[i] + h[i], 16);
    return [ch(0), ch(1), ch(2), (long ? h.length === 8 : h.length === 4) ? ch(3) / 255 : 1];
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (m) {
    const out = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    if (out.slice(0, 3).some((v) => !(v >= 0 && v <= 255)) || !(out[3] >= 0 && out[3] <= 1)) return null;
    if (s.startsWith('rgba') !== (m[4] !== undefined)) return null;
    return out;
  }
  return null;
}

// §14: keine Mengen-, Konzentrations- oder Temperaturangaben in Spieltexten.
const QUANTITY = /\d+(?:[.,]\d+)?\s*(?:°\s?C|Grad\b|K\b|g\b|kg\b|mg\b|ml\b|mL\b|l\b|L\b|Liter\b|Gramm\b|%|Prozent\b|mol\b|M\b|bar\b|Minuten?\b|Sekunden?\b|Stunden?\b|Tropfen\b|Teelöffel\b|Esslöffel\b|Einheiten\b)/;
// Häufige ASCII-Ersatzschreibungen (Umlaute / ß müssen echt sein).
const ASCII_UMLAUT = /\b(?:fuer|ueber\w*|\w*loes\w*|\w*saeure\w*|\w*waerm\w*|\w*gruen\w*|\w*schoen\w*|\w*koenn\w*|\w*faell\w*|\w*faerb\w*|\w*haelt\w*|\w*groess\w*|heiss\w*|weiss\w*|suess\w*|laesst|\w*staerke\w*|\w*fluessig\w*|\w*gefaess\w*|aetzend|\w*geraet\w*|\w*oefen|\w*gluehend\w*|\w*kuehl\w*|\w*traeg\w*|\w*zuend\w*|\w*spuel\w*)\b/i;
function sentences(t) { return (t.match(/[.!?]+(?=\s|$|“)/g) || []).length; }
function lintText(where, t, { maxSentences = 2, maxLen = 260, prose = true } = {}) {
  if (!isStr(t)) { err(`${where}: Text fehlt oder ist leer.`); return; }
  if (t !== t.trim()) err(`${where}: Text hat Leerzeichen am Rand.`);
  if (/\s{2,}/.test(t)) err(`${where}: doppelte Leerzeichen im Text.`);
  if (prose && QUANTITY.test(t)) err(`${where}: Text enthält eine Mengen-/Temperatur-/Zeitangabe (§14 verbietet das): "${t.match(QUANTITY)[0]}"`);
  if (ASCII_UMLAUT.test(t)) err(`${where}: vermutlich Umlaut/ß in ASCII-Ersatzschreibung: "${t.match(ASCII_UMLAUT)[0]}"`);
  if (/["']/.test(t)) warn(`${where}: gerade Anführungszeichen im Text – bitte „…“ verwenden.`);
  if (/[a-zäöüß,] (?:Sie|Ihnen|Ihre[nmrs]?)\b/.test(t)) warn(`${where}: Sie-Form im Text? Das Spiel duzt.`);
  if (maxSentences && !/[.!?“]$/.test(t)) err(`${where}: Text endet nicht mit einem Satzzeichen.`);
  if (maxSentences && sentences(t) > maxSentences) warn(`${where}: ${sentences(t)} Sätze (erwartet höchstens ${maxSentences}).`);
  if (t.length > maxLen) warn(`${where}: Text ist mit ${t.length} Zeichen sehr lang (höchstens ${maxLen}).`);
}
function unknownKeys(where, obj, allowed) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) warn(`${where}: unbekanntes Feld "${k}" (Tippfehler?).`);
}
function dupes(list, what) {
  const seen = new Set();
  for (const e of list) {
    if (!e || !isStr(e.id)) continue;
    if (seen.has(e.id)) err(`${what}: id "${e.id}" kommt doppelt vor.`);
    seen.add(e.id);
  }
}

// ---------------------------------------------------------------------------
// 1 · Stoffe
// ---------------------------------------------------------------------------
dupes(DEFS, 'Stoffe');
for (const [i, d] of DEFS.entries()) {
  const W = `Stoff ${d && d.id ? `"${d.id}"` : `#${i}`}`;
  if (!isObj(d)) { err(`${W}: kein Objekt.`); continue; }
  unknownKeys(W, d, SUB_KEYS);
  if (!isStr(d.id)) { err(`${W}: id fehlt.`); continue; }
  if (!/^[a-z][a-z0-9_]*$/.test(d.id)) err(`${W}: id muss aus Kleinbuchstaben, Ziffern und _ bestehen (ASCII).`);
  if (isElement(d.id)) err(`${W}: id ist ein Elementsymbol – Elemente stehen nie in SUBSTANCE_DEFS.`);
  for (const sym of CANON.keys()) if (sym.toLowerCase() === d.id) err(`${W}: id unterscheidet sich nur in der Großschreibung vom Element ${sym}.`);
  if (d.kind === 'element') err(`${W}: kind 'element' ist in SUBSTANCE_DEFS nicht erlaubt.`);
  else if (!KINDS_SUB.includes(d.kind)) err(`${W}: kind "${d.kind}" ungültig (${KINDS_SUB.join('|')}).`);
  if (!STATES.includes(d.state)) err(`${W}: state "${d.state}" ungültig (${STATES.join('|')}).`);
  if (!FORMS.includes(d.form)) err(`${W}: form "${d.form}" ungültig (${FORMS.join('|')}).`);
  else if (STATES.includes(d.state) && !FORMS_BY_STATE[d.state].includes(d.form)) err(`${W}: form "${d.form}" passt nicht zu state "${d.state}".`);
  lintText(`${W} name`, d.name, { maxSentences: 0, maxLen: 40 });
  lintText(`${W} formula`, d.formula, { maxSentences: 0, maxLen: 24, prose: false });
  if (isStr(d.formula) && /[A-Za-z)]\d/.test(d.formula)) err(`${W}: formula "${d.formula}" nutzt normale Ziffern als Index – bitte Unicode-Tiefstellung (₂).`);
  lintText(`${W} desc`, d.desc, { maxSentences: 2, maxLen: 200 });
  if (d.hazard !== undefined && d.hazard !== null) lintText(`${W} hazard`, d.hazard, { maxSentences: 0, maxLen: 60 });
  const col = parseColor(d.color);
  if (!col) err(`${W}: color "${d.color}" lässt sich nicht lesen.`);
  else {
    if (d.state === 'solid' && col[3] < 1) warn(`${W}: Feststoff mit durchsichtiger Farbe.`);
    if (d.state === 'gas' && col[3] > 0.6) warn(`${W}: Gas mit sehr deckender Farbe (alpha ${col[3]}).`);
  }
  if (d.solColor !== undefined) {
    const sc = parseColor(d.solColor);
    if (!sc) err(`${W}: solColor "${d.solColor}" lässt sich nicht lesen.`);
    else if (!/^rgba\(/.test(d.solColor) || !(sc[3] > 0 && sc[3] <= 1)) err(`${W}: solColor muss rgba(...) mit alpha in (0,1] sein.`);
    if (!(d.solubility > 0)) warn(`${W}: solColor ohne solubility – die Tönung wird nie sichtbar.`);
  }
  if (d.solubility !== undefined) {
    if (!isNum(d.solubility) || d.solubility < 0 || d.solubility > 1000) err(`${W}: solubility muss eine Zahl 0…1000 sein.`);
    if (d.state === 'gas') err(`${W}: solubility bei einem Gas wird von der Engine nicht ausgewertet.`);
    if (d.solubility > 0 && d.solColor === undefined) warn(`${W}: löslich, aber ohne solColor.`);
  }
  if (!isNum(d.value) || d.value < 0) err(`${W}: value muss eine Zahl ≥ 0 sein.`);
  else if (d.value > 8) warn(`${W}: value ${d.value} liegt über der Skala (höchstens 8 €/Einheit).`);
  if (d.stock !== undefined) {
    if (!isObj(d.stock) || !isNum(d.stock.price) || d.stock.price < 0) err(`${W}: stock.price muss eine Zahl ≥ 0 sein.`);
    else if (d.stock.price > 150) warn(`${W}: stock.price ${d.stock.price} liegt über 150 €.`);
    if (!isObj(d.stock) || !Number.isInteger(d.stock.level) || d.stock.level < 1 || d.stock.level > 4) err(`${W}: stock.level muss 1…4 sein.`);
    if (d.value !== 0) err(`${W}: Vorratsstoff mit value ${d.value} – Gratis-/Vorratsstoffe müssen value 0 haben (R18).`);
    if (isObj(d.stock) && d.stock.level === 1 && d.stock.price > 40) warn(`${W}: Stufe-1-Vorrat kostet ${d.stock.price} € (Küchenregal: 10–40 €).`);
  }
}
for (const id of SEED_IDS) if (!SUB.has(id)) err(`Seed-Stoff "${id}" fehlt.`);
for (const id of ['h2o', 'nacl']) {
  const d = SUB.get(id);
  if (d && !(d.stock && d.stock.price === 0 && d.stock.level === 1)) err(`Stoff "${id}" muss von Anfang an gratis im Regal stehen (stock price 0, level 1) – sonst droht eine Sackgasse (R18).`);
}

// ---------------------------------------------------------------------------
// 2 · Vorgänge
// ---------------------------------------------------------------------------
dupes(RXS, 'Vorgänge');
function checkPart(W, part, role, { needN = true } = {}) {
  if (!isObj(part)) { err(`${W}: ${role} ist kein Objekt.`); return false; }
  if (!isStr(part.id) || !exists(part.id)) { err(`${W}: ${role} nennt unbekannte id "${part.id}".`); return false; }
  const ph = phaseList(part.phase);
  if (!ph.length || ph.some((p) => !PHASES.includes(p))) { err(`${W}: ${role} "${part.id}" hat ungültige Phase ${JSON.stringify(part.phase)}.`); return false; }
  if (new Set(ph).size !== ph.length) err(`${W}: ${role} "${part.id}" nennt eine Phase doppelt.`);
  if (role === 'Output' && Array.isArray(part.phase)) err(`${W}: Output "${part.id}" braucht genau eine Phase.`);
  const ok = allowedPhases(part.id);
  for (const p of ph) if (!ok.includes(p)) err(`${W}: ${role} "${part.id}" in Phase '${p}' passt nicht zum Stoff (möglich: ${ok.join(', ')}).`);
  if (needN) {
    if (!isNum(part.n) || part.n <= 0) err(`${W}: ${role} "${part.id}" braucht n > 0.`);
    else if (!Number.isInteger(part.n) || part.n > 20) warn(`${W}: ${role} "${part.id}" hat n = ${part.n} (erwartet: kleine ganze Zahl).`);
  }
  for (const k of Object.keys(part)) if (!['id', 'phase', 'n'].includes(k)) warn(`${W}: ${role} "${part.id}" hat unbekanntes Feld "${k}".`);
  return true;
}
const sumN = (list, pred) => list.filter(pred).reduce((s, p) => s + (isNum(p.n) ? p.n : 0), 0);
const volumeGrowth = [];
for (const [i, r] of RXS.entries()) {
  const W = `Vorgang ${r && r.id ? `"${r.id}"` : `#${i}`}`;
  if (!isObj(r)) { err(`${W}: kein Objekt.`); continue; }
  unknownKeys(W, r, RX_KEYS);
  if (!isStr(r.id) || !/^[a-z][a-z0-9_]*$/.test(r.id)) err(`${W}: id fehlt oder ist nicht klein/ASCII.`);
  lintText(`${W} name`, r.name, { maxSentences: 0, maxLen: 60 });
  if (!LABELS.includes(r.label)) err(`${W}: label "${r.label}" ungültig (${LABELS.join('|')}).`);
  if (!WHERES.includes(r.where)) err(`${W}: where "${r.where}" ungültig (${WHERES.join('|')}).`);
  const needs = r.needs === undefined ? {} : r.needs;
  if (!isObj(needs)) err(`${W}: needs muss ein Objekt sein.`);
  else {
    for (const k of Object.keys(needs)) if (!NEED_KEYS.includes(k)) err(`${W}: needs.${k} ist nicht vorgesehen (${NEED_KEYS.join('|')}).`);
    for (const k of ['stir', 'spark', 'flame']) if (needs[k] !== undefined && needs[k] !== true) err(`${W}: needs.${k} muss true sein (oder fehlen).`);
    if (needs.minTemp !== undefined) {
      if (!isNum(needs.minTemp) || needs.minTemp <= 20) err(`${W}: needs.minTemp muss eine Zahl über Zimmertemperatur sein.`);
      else if (r.where !== 'furnace' && needs.minTemp > MAX_TEMP_PLATE - 40) err(`${W}: needs.minTemp ${needs.minTemp} ist für die Heizplatte (bis etwa ${MAX_TEMP_PLATE} °C) zu hoch.`);
    }
    if (needs.spark && r.where !== 'chamber') err(`${W}: needs.spark gibt es nur in der Reaktionskammer (where:'chamber').`);
    if (r.where === 'chamber' && !needs.spark) warn(`${W}: Kammer-Vorgang ohne needs.spark.`);
  }
  const inputs = Array.isArray(r.inputs) ? r.inputs : [], outputs = Array.isArray(r.outputs) ? r.outputs : [];
  const cats = r.catalysts === undefined ? [] : r.catalysts;
  if (!inputs.length) err(`${W}: braucht mindestens ein Input.`);
  if (!outputs.length) err(`${W}: braucht mindestens ein Output.`);
  let partsOk = true;
  for (const p of inputs) partsOk = checkPart(W, p, 'Input') && partsOk;
  for (const p of outputs) partsOk = checkPart(W, p, 'Output') && partsOk;
  if (!Array.isArray(cats)) err(`${W}: catalysts muss ein Array sein.`);
  else for (const c of cats) partsOk = checkPart(W, c, 'Katalysator', { needN: false }) && partsOk;
  if (partsOk) {
    const inIds = inputs.map((p) => p.id), outIds = outputs.map((p) => p.id);
    if (new Set(inIds).size !== inIds.length) err(`${W}: ein Stoff steht doppelt in den Inputs.`);
    if (new Set(outputs.map((p) => p.id + '|' + p.phase)).size !== outputs.length) err(`${W}: ein Stoff steht doppelt in den Outputs.`);
    for (const id of outIds) if (inIds.includes(id)) err(`${W}: "${id}" ist zugleich Input und Output.`);
    for (const c of Array.isArray(cats) ? cats : []) if (inIds.includes(c.id) || outIds.includes(c.id)) err(`${W}: Katalysator "${c.id}" wird zugleich verbraucht oder erzeugt.`);
    for (const id of outIds) if (TOXIC_GAS_OUTPUTS.includes(id)) err(`${W}: erzeugt ${elName(id)} – giftige Gase dürfen im Spiel nie hergestellt werden (§14).`);
    for (const p of outputs) {
      const d = SUB.get(p.id);
      if (d && d.state === 'gas' && d.hazard && r.where !== 'chamber') err(`${W}: erzeugt das Gefahrstoff-Gas "${p.id}" außerhalb der Reaktionskammer (§14).`);
    }
    // Gelöste Produkte brauchen ein Lösungsmittel: entweder ist Wasser sicher da
    // (Wasser oder ein gelöster Stoff ist Input) oder die Reaktion liefert es – zuerst.
    const dissolvedOut = outputs.filter((p) => p.phase === 'dissolved');
    if (dissolvedOut.length) {
      const waterSure = inputs.some((p) => (p.id === 'h2o' && phaseList(p.phase).includes('liquid')) || (phaseList(p.phase).length === 1 && p.phase === 'dissolved') || p.phase === 'dissolved');
      const wIdx = outputs.findIndex((p) => p.id === 'h2o' && p.phase === 'liquid');
      const firstD = outputs.findIndex((p) => p.phase === 'dissolved');
      if (wIdx >= 0 && wIdx > firstD) err(`${W}: Wasser muss in den Outputs VOR den gelösten Produkten stehen.`);
      if (!waterSure) {
        if (wIdx < 0) info(`${W}: gelöstes Produkt ohne sicheres Wasser – fällt dann als Feststoff an (Engine-Regel).`);
        else {
          const need = dissolvedOut.reduce((s, p) => s + (SUB.get(p.id) && SUB.get(p.id).solubility > 0 ? p.n * 100 / SUB.get(p.id).solubility : Infinity), 0);
          if (need > outputs[wIdx].n + 1e-9) err(`${W}: Das abgegebene Wasser (${outputs[wIdx].n}) reicht nicht, um die gelösten Produkte in Lösung zu halten (nötig ${need.toFixed(2)}).`);
        }
      }
      for (const p of dissolvedOut) if (!(SUB.get(p.id) && SUB.get(p.id).solubility > 0)) err(`${W}: Output "${p.id}" ist gelöst, der Stoff hat aber keine solubility.`);
    }
    const nonGasIn = sumN(inputs, (p) => !phaseList(p.phase).includes('gas')), gasIn = sumN(inputs, (p) => phaseList(p.phase).includes('gas'));
    const nonGasOut = sumN(outputs, (p) => p.phase !== 'gas');
    if (nonGasOut > nonGasIn + gasIn) volumeGrowth.push(`${r.id} (${nonGasIn}${gasIn ? '+' + gasIn + ' Gas' : ''} → ${nonGasOut})`);
  }
  if (!isNum(r.rate) || r.rate <= 0) err(`${W}: rate muss > 0 sein.`);
  if (r.instant !== undefined && typeof r.instant !== 'boolean') err(`${W}: instant muss true/false sein.`);
  if (r.heat !== undefined && (!isNum(r.heat) || Math.abs(r.heat) > 300)) err(`${W}: heat muss eine Zahl zwischen −300 und 300 sein.`);
  const fx = r.fx === undefined ? {} : r.fx;
  if (!isObj(fx)) err(`${W}: fx muss ein Objekt sein.`);
  else {
    for (const k of Object.keys(fx)) if (!FX_KEYS.includes(k)) err(`${W}: fx.${k} ist nicht vorgesehen (${FX_KEYS.join('|')}).`);
    for (const k of FX_NUM) if (fx[k] !== undefined && (!isNum(fx[k]) || fx[k] < 0 || fx[k] > 3)) err(`${W}: fx.${k} muss zwischen 0 und 3 liegen.`);
    if (fx.bang !== undefined && !Number.isInteger(fx.bang)) err(`${W}: fx.bang muss 0, 1, 2 oder 3 sein.`);
    for (const k of FX_COLOR) if (fx[k] !== undefined && fx[k] !== null && !parseColor(fx[k])) err(`${W}: fx.${k} "${fx[k]}" ist keine lesbare Farbe.`);
    if (fx.sound !== undefined && !SOUNDS.includes(fx.sound)) err(`${W}: fx.sound "${fx.sound}" ist kein bekannter Klang (${SOUNDS.join('|')}).`);
    if (fx.bang >= 3 && r.where !== 'chamber' && r.label === 'known') err(`${W}: großer Bumm (bang 3) im offenen Gefäß muss als 'simplified' oder 'virtual' gekennzeichnet sein (§14).`);
    if (fx.bang >= 2 && !r.instant && r.rate < 0.5) warn(`${W}: Knall bei einem sehr langsamen Vorgang.`);
  }
  if (r.instant && !(fx && (fx.bang || fx.flash))) warn(`${W}: instant ohne Knall/Blitz – gewollt?`);
  if (!isNum(r.bonus) || r.bonus < 5 || r.bonus > 60) err(`${W}: bonus muss zwischen 5 und 60 liegen.`);
  lintText(`${W} text`, r.text, { maxSentences: 2, maxLen: 260 });
  const needsSomething = isObj(needs) && Object.keys(needs).length > 0;
  if (r.hint !== null && r.hint !== undefined) lintText(`${W} hint`, r.hint, { maxSentences: 2, maxLen: 200 });
  if ((needsSomething || r.where === 'chamber' || r.where === 'furnace') && !isStr(r.hint)) err(`${W}: braucht einen hint (Bedingung oder Gerät nötig – der Spieler muss erfahren, was fehlt).`);
  if (!needsSomething && (r.where === 'vessel' || r.where === 'any') && isStr(r.hint)) warn(`${W}: hint ohne Bedingung – er würde nie gezeigt.`);
  if (r.eq !== undefined) {
    lintText(`${W} eq`, r.eq, { maxSentences: 0, maxLen: 80, prose: false });
    if (isStr(r.eq) && !/[→⇌]/.test(r.eq)) err(`${W}: eq braucht einen Reaktionspfeil (→ oder ⇌).`);
    if (isStr(r.eq) && /[A-Za-z)]\d/.test(r.eq)) err(`${W}: eq nutzt normale Ziffern als Index – bitte Unicode-Tiefstellung.`);
  }
  if (r.label === 'virtual' && isStr(r.text) && !/Virtuelle Vorhersage/.test(r.text)) err(`${W}: virtuelle Vorgänge müssen im Text "Virtuelle Vorhersage" sagen.`);
  if (r.label !== 'virtual' && ENRICHED) for (const p of inputs) if (EL.has(p.id) && EL.get(p.id).virtualModel) err(`${W}: nutzt ${elName(p.id)} (nur virtuelles Modell) – muss label 'virtual' tragen.`);
  if (r.label === 'simplified' && r.where === 'vessel' && isObj(needs) && needs.flame && isStr(r.text) && !/Luft/.test(r.text)) warn(`${W}: Flammen-Vorgang ohne Hinweis auf den mitgerechneten Luftsauerstoff.`);
}

{
  const names = new Map();
  for (const r of RXS) if (isObj(r) && isStr(r.name)) { if (names.has(r.name)) warn(`Vorgänge "${names.get(r.name)}" und "${r.id}" tragen denselben Namen "${r.name}".`); else names.set(r.name, r.id); }
}
// Gleiche Auslöser / Vorrang ---------------------------------------------------
const whereClass = (w) => (w === 'any' ? ['vessel', 'chamber', 'furnace'] : [w]);
const overlapWhere = (a, b) => whereClass(a.where).some((w) => whereClass(b.where).includes(w));
const keyParts = (list) => (Array.isArray(list) ? list : []).map((p) => p.id).sort().join('+');
const needsKey = (r) => JSON.stringify(Object.keys(r.needs || {}).sort());
for (let a = 0; a < RXS.length; a++) for (let b = a + 1; b < RXS.length; b++) {
  const A = RXS[a], B = RXS[b];
  if (!isObj(A) || !isObj(B) || !Array.isArray(A.inputs) || !Array.isArray(B.inputs) || !overlapWhere(A, B)) continue;
  if (keyParts(A.catalysts) !== keyParts(B.catalysts) || needsKey(A) !== needsKey(B)) continue;
  const ia = new Set(A.inputs.map((p) => p.id)), ib = new Set(B.inputs.map((p) => p.id));
  const aInB = [...ia].every((x) => ib.has(x)), bInA = [...ib].every((x) => ia.has(x));
  if (aInB && bInA) err(`Vorgänge "${A.id}" und "${B.id}" haben dieselben Auslöser – die Engine könnte sie nicht unterscheiden.`);
  else if (aInB) warn(`Vorgang "${A.id}" (allgemeiner) steht vor "${B.id}" (spezieller) – Vorrang prüfen.`);
}
// Kreisläufe (nur zur Information) ---------------------------------------------
const cycles = [];
for (let a = 0; a < RXS.length; a++) for (let b = a + 1; b < RXS.length; b++) {
  const A = RXS[a], B = RXS[b];
  if (!isObj(A) || !isObj(B) || !Array.isArray(A.inputs) || !Array.isArray(B.inputs) || !Array.isArray(A.outputs) || !Array.isArray(B.outputs) || !overlapWhere(A, B)) continue;
  const feeds = (X, Y) => X.outputs.some((o) => o.id !== 'h2o' && !(o.phase === 'gas' && X.where === 'vessel') && Y.inputs.some((p) => p.id === o.id));
  if (feeds(A, B) && feeds(B, A)) cycles.push(`${A.id} ⇄ ${B.id}`);
}

// ---------------------------------------------------------------------------
// 3 · Produkte
// ---------------------------------------------------------------------------
dupes(PRODS, 'Produkte');
for (const [i, p] of PRODS.entries()) {
  const W = `Produkt ${p && p.id ? `"${p.id}"` : `#${i}`}`;
  if (!isObj(p)) { err(`${W}: kein Objekt.`); continue; }
  unknownKeys(W, p, PR_KEYS);
  if (!isStr(p.id) || !/^[a-z][a-z0-9_]*$/.test(p.id)) err(`${W}: id fehlt oder ist nicht klein/ASCII.`);
  if (SUB.has(p.id)) warn(`${W}: id ist zugleich eine Stoff-id – verwechslungsgefährlich.`);
  lintText(`${W} name`, p.name, { maxSentences: 0, maxLen: 40 });
  if (!KINDS_PRODUCT.includes(p.kind)) err(`${W}: kind "${p.kind}" ungültig (${KINDS_PRODUCT.join('|')}).`);
  if (!LABELS.includes(p.label)) err(`${W}: label "${p.label}" ungültig.`);
  if (typeof p.clean !== 'boolean') err(`${W}: clean muss true/false sein.`);
  if (!isNum(p.valuePerUnit) || p.valuePerUnit <= 0) err(`${W}: valuePerUnit muss > 0 sein.`);
  else if (p.valuePerUnit > 4) warn(`${W}: valuePerUnit ${p.valuePerUnit} liegt über der Skala (höchstens 4).`);
  if (!isNum(p.bonus) || p.bonus < 5 || p.bonus > 60) err(`${W}: bonus muss zwischen 5 und 60 liegen.`);
  lintText(`${W} text`, p.text, { maxSentences: 3, maxLen: 260 });
  if (!Array.isArray(p.recipe) || !p.recipe.length) { err(`${W}: recipe braucht mindestens einen Eintrag.`); continue; }
  let sum = 0;
  const seen = new Set();
  for (const c of p.recipe) {
    if (!isObj(c) || !isStr(c.id) || !exists(c.id)) { err(`${W}: recipe nennt unbekannte id "${c && c.id}".`); continue; }
    if (!PHASES.includes(c.phase)) err(`${W}: recipe "${c.id}" hat ungültige Phase "${c.phase}".`);
    else if (!allowedPhases(c.id).includes(c.phase)) err(`${W}: recipe "${c.id}" in Phase '${c.phase}' passt nicht zum Stoff.`);
    if (!isNum(c.minFrac) || c.minFrac <= 0 || c.minFrac > 1) err(`${W}: recipe "${c.id}" braucht minFrac in (0,1].`);
    else sum += c.minFrac;
    if (seen.has(c.id + '|' + c.phase)) err(`${W}: recipe nennt "${c.id}" (${c.phase}) doppelt.`);
    seen.add(c.id + '|' + c.phase);
    if (c.phase === 'dissolved' && !p.recipe.some((x) => x.id === 'h2o' && x.phase === 'liquid')) err(`${W}: gelöste Zutat "${c.id}" ohne Wasser im Rezept.`);
    for (const k of Object.keys(c)) if (!['id', 'phase', 'minFrac'].includes(k)) warn(`${W}: recipe "${c.id}" hat unbekanntes Feld "${k}".`);
  }
  if (sum > 1 + 1e-9) err(`${W}: Summe der minFrac ist ${sum.toFixed(2)} > 1 – das Produkt wäre nie erkennbar.`);
  // Gelöste Zutaten müssen bei den verlangten Anteilen überhaupt löslich sein.
  const water = p.recipe.find((x) => x.id === 'h2o' && x.phase === 'liquid');
  if (water) for (const c of p.recipe) {
    if (c.phase !== 'dissolved' || !SUB.get(c.id) || !(SUB.get(c.id).solubility > 0)) continue;
    const others = sum - c.minFrac - water.minFrac, maxWater = 1 - c.minFrac - others;
    if (c.minFrac > SUB.get(c.id).solubility * maxWater / 100 + 1e-9) err(`${W}: "${c.id}" kann sich im verlangten Anteil (${c.minFrac}) gar nicht lösen.`);
  }
}
for (const id of SEED_PRODUCTS) if (!PRODS.some((p) => p && p.id === id)) err(`Seed-Produkt "${id}" fehlt.`);

/** Referenz-Erkennung nach Spez. §4.4: Anteile ≥ minFrac; clean = Fremdes höchstens 2 %. */
function matches(p, mix) {
  const total = mix.reduce((s, e) => s + e.amount, 0);
  if (!(total > 0)) return false;
  let foreign = total;
  for (const c of p.recipe) {
    const a = mix.filter((e) => e.id === c.id && e.phase === c.phase).reduce((s, e) => s + e.amount, 0);
    if (a / total < c.minFrac - 1e-9) return false;
    foreign -= a;
  }
  return !p.clean || foreign / total <= 0.02 + 1e-9;
}
// Jedes Produkt muss für eine typische Mischung als ERSTES passen (Reihenfolge = Vorrang).
for (const p of PRODS) {
  if (!isObj(p) || !Array.isArray(p.recipe) || !p.recipe.every((c) => isObj(c) && isNum(c.minFrac))) continue;
  const sum = p.recipe.reduce((s, c) => s + c.minFrac, 0);
  if (sum > 1) continue;
  const big = p.recipe.reduce((a, c) => (c.minFrac > a.minFrac ? c : a), p.recipe[0]);
  const mix = p.recipe.map((c) => ({ id: c.id, phase: c.phase, amount: 100 * (c === big ? c.minFrac + (1 - sum) * 0.8 : c.minFrac + (1 - sum) * 0.2 / Math.max(1, p.recipe.length - 1)) }));
  const first = PRODS.find((q) => isObj(q) && Array.isArray(q.recipe) && matches(q, mix));
  if (!first) err(`Produkt "${p.id}": die typische Mischung wird gar nicht erkannt (Rezept widersprüchlich?).`);
  else if (first !== p) err(`Produkt "${p.id}" wird von "${first.id}" verdeckt, das weiter vorn steht – Reihenfolge ändern.`);
}

// ---------------------------------------------------------------------------
// 4 · Erreichbarkeit und Wirtschaft
// ---------------------------------------------------------------------------
const deviceNeeds = (r) => {
  const d = [];
  if (r.where === 'chamber') d.push('Kammer');
  if (r.where === 'furnace') d.push('Ofen');
  if (r.needs && r.needs.minTemp && r.where !== 'furnace') d.push('Heizplatte');
  if (r.needs && r.needs.flame) d.push('Brenner');
  return d;
};
function reach(stockOk, devices) {
  const have = new Set(CANON.keys());
  for (const d of DEFS) if (isObj(d) && d.stock && stockOk(d.stock)) have.add(d.id);
  const crystalDirect = new Set(), done = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (const r of RXS) {
      if (!isObj(r) || done.has(r.id) || !Array.isArray(r.inputs) || !Array.isArray(r.outputs)) continue;
      if (!deviceNeeds(r).every((d) => devices.includes(d))) continue;
      if (![...r.inputs, ...(Array.isArray(r.catalysts) ? r.catalysts : [])].every((p) => have.has(p.id))) continue;
      done.add(r.id); changed = true;
      for (const o of r.outputs) {
        if (o.phase === 'gas' && r.where !== 'chamber') continue;      // entweicht aus offenen Gefäßen
        have.add(o.id);
        if (o.phase === 'crystal') crystalDirect.add(o.id);
      }
    }
  }
  const prods = new Set();
  for (const p of PRODS) {
    if (!isObj(p) || !Array.isArray(p.recipe)) continue;
    const ok = (c) => have.has(c.id) && (c.phase !== 'crystal' || crystalDirect.has(c.id) || (devices.includes('Heizplatte') && SUB.has(c.id) && SUB.get(c.id).solubility > 0));
    if (p.recipe.every(ok)) prods.add(p.id);
  }
  return { have, done, prods };
}
const upTo = (lvl) => (st) => st.level <= lvl;
const ALL_DEVICES = ['Heizplatte', 'Brenner', 'Kammer', 'Ofen'];
const full = reach(upTo(4), ALL_DEVICES);
for (const r of RXS) if (isObj(r) && !full.done.has(r.id)) err(`Vorgang "${r.id}" ist unerreichbar: Ein Input oder Katalysator lässt sich weder kaufen noch herstellen.`);
for (const p of PRODS) if (isObj(p) && !full.prods.has(p.id)) err(`Produkt "${p.id}" ist unerreichbar: Eine Zutat lässt sich weder kaufen noch herstellen.`);
const produced = new Set(RXS.flatMap((r) => (isObj(r) && Array.isArray(r.outputs) ? r.outputs.map((o) => o.id) : [])));
const consumed = new Set(RXS.flatMap((r) => (isObj(r) ? [...(Array.isArray(r.inputs) ? r.inputs : []), ...(Array.isArray(r.catalysts) ? r.catalysts : [])].map((o) => o.id) : [])));
const inRecipe = new Set(PRODS.flatMap((p) => (isObj(p) && Array.isArray(p.recipe) ? p.recipe.map((c) => c.id) : [])));
for (const d of DEFS) {
  if (!isObj(d) || !isStr(d.id)) continue;
  if (!d.stock && !produced.has(d.id)) err(`Stoff "${d.id}" hat keinen Vorrat und entsteht bei keinem Vorgang – er wäre im Spiel nie zu sehen.`);
  if (d.value > 0 && !produced.has(d.id)) err(`Stoff "${d.id}" hat einen Wert, entsteht aber bei keinem Vorgang (R18: Wert nur für Hergestelltes).`);
  if (d.stock && !consumed.has(d.id) && !inRecipe.has(d.id)) warn(`Vorratsstoff "${d.id}" wird von keinem Vorgang und keinem Produkt gebraucht.`);
}
// R18: Kein Produkt darf allein aus dem Gratis-Startregal mehr einbringen als einfache Lösungen.
for (const p of PRODS) {
  if (!isObj(p) || !Array.isArray(p.recipe)) continue;
  const free = p.recipe.every((c) => SUB.has(c.id) && SUB.get(c.id).stock && SUB.get(c.id).stock.price === 0 && c.phase !== 'crystal');
  if (free && p.valuePerUnit > 0.3) err(`Produkt "${p.id}" besteht nur aus Gratis-Stoffen, bringt aber ${p.valuePerUnit} €/Einheit (höchstens 0,30).`);
}

// ---------------------------------------------------------------------------
// 5 · Rezeptproben mit einem kleinen Referenzmodell
//
// Ein bewusst schlichtes Modell der Engine-Regeln aus Spez. §4.3/§4.4/§6
// (Lösen nach `solubility`, Vorgänge mit `rate`, Verdampfen über 100 °C mit
// Auskristallisieren, Gase entweichen aus offenen Gefäßen). Es beweist, dass
// die Daten in sich stimmig sind: Jeder Vorgang läuft mit genau seinen
// Zutaten ab, und jedes Produkt lässt sich mit den vorhandenen Vorgängen
// wirklich herstellen. Es ersetzt nicht den Test der echten Engine.
// ---------------------------------------------------------------------------
const DT = 0.05, EPS = 1e-6;
function makeLab() {
  const c = new Map();                                        // 'id|phase' -> Menge
  const fired = new Map();                                    // Vorgang -> Reaktionseinheiten
  const K = (id, ph) => id + '|' + ph;
  const get = (id, ph) => c.get(K(id, ph)) || 0;
  const add = (id, ph, a) => { if (a > 0) c.set(K(id, ph), get(id, ph) + a); };
  const take = (id, ph, a) => { const h = get(id, ph), t = Math.min(h, a); if (h - t < 1e-9) c.delete(K(id, ph)); else c.set(K(id, ph), h - t); return t; };
  const amount = (id, phases = PHASES) => phases.reduce((s, ph) => s + get(id, ph), 0);
  const water = () => get('h2o', 'liquid');
  const entries = () => [...c].map(([k, a]) => { const [id, phase] = k.split('|'); return { id, phase, amount: a }; });
  const nativePhase = (id) => { const st = stateOf(id); return st === 'gas' ? 'gas' : st === 'liquid' ? 'liquid' : 'solid'; };
  function dissolve(env) {
    let moved = 0;
    for (const e of entries()) {
      if (e.phase !== 'solid' && !(e.phase === 'crystal' && !(env.temp > 100))) continue;
      const d = SUB.get(e.id);
      if (!d || !(d.solubility > 0)) continue;
      const m = Math.min(e.amount, d.solubility * water() / 100 - get(e.id, 'dissolved'), (env.stir ? 14 : 0.6) * DT);
      if (m > 1e-9) { take(e.id, e.phase, m); add(e.id, 'dissolved', m); moved += m; }
    }
    return moved;
  }
  function react(env) {
    let any = false;
    for (const r of RXS) {
      if (!whereClass(r.where).includes(env.device || 'vessel')) continue;
      const n = r.needs || {};
      if ((n.stir && !env.stir) || (n.spark && !env.spark) || (n.flame && !env.flame) || (n.minTemp && !((env.temp || 20) >= n.minTemp))) continue;
      if ((r.catalysts || []).some((k) => amount(k.id, phaseList(k.phase)) <= EPS)) continue;
      let units = r.instant ? Infinity : r.rate * DT;
      for (const p of r.inputs) units = Math.min(units, amount(p.id, phaseList(p.phase)) / p.n);
      if (!(units > 1e-7)) continue;
      for (const p of r.inputs) { let need = p.n * units; for (const ph of phaseList(p.phase)) need -= take(p.id, ph, need); }
      for (const o of r.outputs) {
        if (o.phase === 'gas' && env.device !== 'chamber') continue;            // entweicht sofort
        add(o.id, o.phase === 'dissolved' && water() <= EPS ? 'solid' : o.phase, o.n * units);
      }
      fired.set(r.id, (fired.get(r.id) || 0) + units);
      any = true;
    }
    return any;
  }
  function evaporate(env) {
    if (!(env.temp > 100) || water() <= 0) return false;
    take('h2o', 'liquid', 5 * DT);
    for (const e of entries()) {
      if (e.phase !== 'dissolved') continue;
      const lim = ((SUB.get(e.id) || {}).solubility || 0) * water() / 100;
      if (e.amount > lim + 1e-9) { take(e.id, 'dissolved', e.amount - lim); add(e.id, 'crystal', e.amount - lim); }
    }
    return true;
  }
  return {
    get, amount, entries, fired,
    add(id, a, ph) { add(id, ph || nativePhase(id), a); },
    /** Lässt das Gefäß `seconds` lang stehen; danach entweichen Gase aus offenen Gefäßen. */
    run(seconds, env = {}) {
      for (let t = 0; t < seconds; t += DT) {
        const a = dissolve(env) > 1e-9, b = react(env), e = evaporate(env);
        if (!a && !b && !e) break;
      }
      if (env.device !== 'chamber') for (const e of entries()) if (e.phase === 'gas') take(e.id, 'gas', e.amount);
    },
    keep(phases) { for (const e of entries()) if (!phases.includes(e.phase)) take(e.id, e.phase, e.amount); },
    product() { const mix = entries().filter((e) => e.phase !== 'gas'); return PRODS.find((p) => isObj(p) && Array.isArray(p.recipe) && matches(p, mix)) || null; },
    supersaturated() { return water() <= 1 ? [] : entries().filter((e) => e.phase === 'dissolved' && e.amount > ((SUB.get(e.id) || {}).solubility || 0) * water() / 100 + 1e-6).map((e) => e.id); },
    dump() { return entries().map((e) => `${e.id}(${e.phase[0]}) ${+e.amount.toFixed(2)}`).join(', ') || 'leer'; },
  };
}

const probeResults = [];                                      // { name, ok, detail }
const dataUsable = errors.length === 0;                       // mit kaputten Daten wären die Proben sinnlos
// 5a · Jeder Vorgang einzeln: genau seine Zutaten (10 Reaktionseinheiten) unter passenden Bedingungen.
if (dataUsable) for (const r of RXS) {
  const lab = makeLab(), needs = r.needs || {};
  const env = { device: r.where === 'chamber' || r.where === 'furnace' ? r.where : 'vessel', stir: !!needs.stir, spark: !!needs.spark, flame: !!needs.flame, temp: needs.minTemp ? needs.minTemp + 10 : 20 };
  const needsWater = [...r.inputs, ...(r.catalysts || [])].some((p) => phaseList(p.phase)[0] === 'dissolved');
  if (needsWater) lab.add('h2o', 100);
  for (const p of r.inputs) lab.add(p.id, p.n * 10, phaseList(p.phase)[0]);
  for (const k of r.catalysts || []) lab.add(k.id, 5, phaseList(k.phase)[0]);
  lab.run(300, env);
  const units = lab.fired.get(r.id) || 0, problems = [];
  if (units < 5) problems.push(`läuft nur ${units.toFixed(1)} von 10 Reaktionseinheiten (andere Vorgänge: ${[...lab.fired.keys()].filter((x) => x !== r.id).join(', ') || 'keine'})`);
  for (const o of r.outputs) {
    if (o.phase === 'gas' && env.device !== 'chamber') continue;
    if (lab.amount(o.id) < o.n * 5 - EPS) problems.push(`Output ${o.id} fehlt am Ende (${lab.amount(o.id).toFixed(1)} statt ${o.n * 10})`);
  }
  const over = lab.supersaturated();
  if (over.length) warn(`Vorgang "${r.id}": Lösung am Ende übersättigt (${over.join(', ')}) – eine strenge Engine ließe das auskristallisieren.`);
  probeResults.push({ name: `Vorgang ${r.id}`, ok: !problems.length, detail: problems.join('; ') || lab.dump() });
}

// 5b · Benannte Proben: Schritte, wie ein Spieler sie ausführt.
//   ['add', id, Menge, Phase?] · ['run', Sekunden, env] · ['keep', 'liquid'|'solid'] (umfüllen / Flüssigkeit abgießen)
//   ['product', id|null] · ['has', id, Mindestmenge] · ['none', id] · ['fired', Vorgang] · ['notFired', Vorgang]
const STIR = { stir: true }, HOT = { temp: 150 }, VERY_HOT = { temp: 280 }, CHAMBER = { device: 'chamber', spark: true }, FURNACE = { device: 'furnace', temp: 1000 };
const crystalProbe = (name, id, product, a, w = 100) => [name, [['add', 'h2o', w], ['add', id, a], ['run', 60, STIR], ['run', 120, VERY_HOT], ['product', product], ['notFired', 'karamell'], ['notFired', 'cuso4_entwaessern']]];
const PROBEN_LIST = [
  ['Salzlösung (R14)', [['add', 'h2o', 80], ['add', 'nacl', 10], ['run', 10, STIR], ['product', 'salzloesung']]],
  ['Sole', [['add', 'h2o', 100], ['add', 'nacl', 35], ['run', 20, STIR], ['product', 'sole']]],
  ['Zuckerwasser', [['add', 'h2o', 80], ['add', 'zucker', 20], ['run', 10, STIR], ['product', 'zuckerwasser']]],
  ['Sportgetränk', [['add', 'h2o', 100], ['add', 'zucker', 10], ['add', 'nacl', 5], ['run', 10, STIR], ['product', 'elektrolytgetraenk']]],
  ['Stille Limonade', [['add', 'h2o', 80], ['add', 'zucker', 10], ['add', 'zitronensaeure', 5], ['run', 10, STIR], ['product', 'stille_limonade']]],
  ['Limonade', [['add', 'h2o', 80], ['add', 'zucker', 10], ['add', 'zitronensaeure', 5], ['run', 10, STIR], ['add', 'co2', 60], ['run', 4, {}], ['product', 'limonade']]],
  ['Sprudelwasser', [['add', 'h2o', 100], ['add', 'co2', 60], ['run', 4, {}], ['product', 'sprudelwasser']]],
  ['Sprudel wird warm schal', [['add', 'h2o', 100], ['add', 'co2', 60], ['run', 4, {}], ['run', 20, { temp: 60 }], ['none', 'kohlensaeure'], ['product', null]]],
  ['Brause', [['add', 'h2o', 100], ['add', 'zitronensaeure', 10], ['run', 10, STIR], ['add', 'natron', 30], ['run', 60, {}], ['product', 'brause']]],
  ['Brausepulver bleibt trocken ruhig', [['add', 'natron', 20], ['add', 'zitronensaeure', 15], ['add', 'zucker', 20], ['run', 10, STIR], ['notFired', 'brause'], ['product', 'brausepulver']]],
  ['Spülwasser', [['add', 'h2o', 80], ['add', 'spuelmittel', 10], ['run', 5, STIR], ['product', 'spuelwasser']]],
  ['Grünes Farbwasser', [['add', 'h2o', 80], ['add', 'farbe_blau', 5], ['add', 'farbe_gelb', 5], ['run', 5, {}], ['product', 'farbwasser_gruen']]],
  ['Oranges Farbwasser', [['add', 'h2o', 80], ['add', 'farbe_rot', 5], ['add', 'farbe_gelb', 5], ['run', 5, {}], ['product', 'farbwasser_orange']]],
  ['Violettes Farbwasser', [['add', 'h2o', 80], ['add', 'farbe_rot', 5], ['add', 'farbe_blau', 5], ['run', 5, {}], ['product', 'farbwasser_violett']]],
  ['Kupfersulfat-Lösung', [['add', 'h2o', 100], ['add', 'cuso4', 15], ['run', 10, STIR], ['product', 'kupfersulfatloesung']]],
  ['Zauberschlamm', [['add', 'h2o', 40], ['add', 'staerke', 50], ['run', 5, STIR], ['product', 'zauberschlamm']]],
  crystalProbe('Salzkristalle', 'nacl', 'salzkristalle', 30),
  crystalProbe('Kandiszucker (übersteht die heiße Platte)', 'zucker', 'kandiszucker', 80, 50),
  crystalProbe('Blaue Kristalle (überstehen die heiße Platte)', 'cuso4', 'blaue_kristalle', 25),
  crystalProbe('Alaunkristalle', 'alaun', 'alaunkristalle', 10),
  ['Natriumacetat-Kristalle aus dem Vulkan', [['add', 'natron', 10], ['add', 'essig', 30], ['run', 30, {}], ['fired', 'vulkan'], ['run', 120, HOT], ['product', 'natriumacetat_kristalle']]],
  ['Verkupfern → Eisenvitriol', [['add', 'h2o', 100], ['add', 'cuso4', 20], ['run', 20, STIR], ['add', 'Fe', 20], ['run', 200, {}], ['has', 'Cu', 19], ['none', 'cuso4'], ['notFired', 'rost'], ['keep', 'liquid'], ['run', 120, HOT], ['product', 'eisenvitriol']]],
  ['Silberbaum → Silberkristalle', [['add', 'h2o', 100], ['add', 'agno3', 20], ['run', 20, STIR], ['add', 'Cu', 10], ['run', 200, {}], ['has', 'Ag', 19], ['keep', 'solid'], ['product', 'silberkristalle']]],
  ['Neutralisation ergibt Salzlösung', [['add', 'salzsaeure', 30], ['add', 'natronlauge', 30], ['run', 30, {}], ['none', 'salzsaeure'], ['none', 'natronlauge'], ['product', 'salzloesung']]],
  ['Rotkohl: sauer → basisch → sauer', [['add', 'rotkohlsaft', 40], ['add', 'salzsaeure', 10], ['run', 10, {}], ['has', 'rotkohl_rot', 49], ['none', 'rotkohlsaft'],
    ['add', 'natronlauge', 40], ['run', 30, {}], ['has', 'rotkohl_gruen', 49], ['none', 'rotkohl_rot'],
    ['add', 'salzsaeure', 80], ['run', 30, {}], ['has', 'rotkohl_rot', 49], ['none', 'rotkohl_gruen'], ['none', 'natronlauge']]],
  ['Rotkohl in der Küche: Essig, dann Natron', [['add', 'rotkohlsaft', 40], ['add', 'essig', 10], ['run', 10, {}], ['has', 'rotkohl_rot', 49], ['add', 'natron', 30], ['run', 30, {}], ['has', 'rotkohl_gruen', 49], ['none', 'rotkohl_rot']]],
  ['Elefantenzahnpasta: fast alles wird Schaum', [['add', 'h2o2', 30], ['add', 'spuelmittel', 5], ['add', 'ki', 3], ['run', 30, {}], ['has', 'schaum', 75], ['none', 'h2o2']]],
  ['Kalkkreislauf', [['add', 'kalk', 10], ['run', 30, FURNACE], ['has', 'cao', 9.9], ['add', 'h2o', 30], ['run', 30, {}], ['has', 'kalkwasser', 29], ['add', 'co2', 60], ['run', 5, {}], ['has', 'kalk', 9.9], ['none', 'kalkwasser']]],
  ['Eisen verbrennen → Thermit', [['add', 'Fe', 18], ['add', 'O', 12], ['run', 30, CHAMBER], ['has', 'eisenoxid', 5.9], ['none', 'O'], ['add', 'Al', 16], ['run', 30, CHAMBER], ['has', 'Fe', 17.9], ['has', 'al2o3', 7.9], ['none', 'eisenoxid']]],
  ['Kupfer: Hydroxid → Oxid → Metall', [['add', 'h2o', 60], ['add', 'cuso4', 10], ['run', 20, STIR], ['add', 'natronlauge', 60], ['run', 30, {}], ['has', 'cuoh2', 9.9], ['run', 30, { temp: 90 }], ['has', 'cuo', 9.9], ['keep', 'solid'], ['add', 'C', 5], ['run', 60, { temp: 240 }], ['has', 'Cu', 9.9], ['none', 'cuo']]],
  ['Chlorwasserstoff wird zu Salzsäure', [['add', 'H', 10], ['add', 'Cl', 10], ['run', 5, CHAMBER], ['has', 'hcl', 19.9], ['add', 'h2o', 40], ['run', 30, { device: 'chamber' }], ['has', 'salzsaeure', 59], ['none', 'hcl']]],
  ['Wassernachweis: blau → weiß → blau', [['add', 'cuso4', 10], ['run', 30, HOT], ['has', 'cuso4_weiss', 9.9], ['add', 'h2o', 10], ['run', 30, {}], ['has', 'cuso4', 9.9], ['none', 'cuso4_weiss']]],
  ['Eisen rostet nur in Salzwasser', [['add', 'h2o', 50], ['add', 'Fe', 10], ['run', 60, {}], ['notFired', 'rost'], ['add', 'nacl', 5], ['run', 200, STIR], ['has', 'rost', 9.9]]],
  ['Natrium macht Natronlauge (und fällt Kupferhydroxid)', [['add', 'h2o', 80], ['add', 'cuso4', 5], ['run', 10, STIR], ['add', 'Na', 20], ['run', 60, {}], ['fired', 'na_water'], ['has', 'cuoh2', 4.9], ['has', 'natronlauge', 29]]],
  ['Rotkohl: genau neutralisiert wird alles violett', [['add', 'rotkohlsaft', 40], ['add', 'salzsaeure', 10], ['run', 10, {}], ['add', 'natronlauge', 10], ['run', 30, {}], ['has', 'rotkohlsaft', 39.9], ['none', 'rotkohl_rot'], ['none', 'rotkohl_gruen']]],
  ['Rotkohl: Rot und Blaugrün gleichen sich aus', [['add', 'rotkohl_rot', 30], ['add', 'rotkohl_gruen', 20], ['run', 30, {}], ['none', 'rotkohl_gruen'], ['has', 'rotkohl_rot', 9.9], ['has', 'rotkohlsaft', 31.9]]],
];
if (dataUsable) for (const [name, steps] of PROBEN_LIST) {
  const lab = makeLab(), problems = [];
  try {
    for (const st of steps) {
      const [op, a, b, c3] = st;
      if (op === 'add') { if (!exists(a)) throw new Error(`unbekannter Stoff "${a}"`); lab.add(a, b, c3); }
      else if (op === 'run') lab.run(a, b || {});
      else if (op === 'keep') lab.keep(a === 'liquid' ? ['liquid', 'dissolved'] : ['solid', 'crystal']);
      else if (op === 'product') { const p = lab.product(); if ((p ? p.id : null) !== a) problems.push(`Produkt ${p ? p.id : 'keins'} statt ${a || 'keins'}`); }
      else if (op === 'has') { if (lab.amount(a) < b - EPS) problems.push(`${a}: ${lab.amount(a).toFixed(2)} statt mindestens ${b}`); }
      else if (op === 'none') { if (lab.amount(a) > 0.05) problems.push(`${a} ist noch da (${lab.amount(a).toFixed(2)})`); }
      else if (op === 'fired') { if (!lab.fired.has(a)) problems.push(`Vorgang ${a} lief nicht`); }
      else if (op === 'notFired') { if (lab.fired.has(a)) problems.push(`Vorgang ${a} lief unerwartet`); }
      else throw new Error(`unbekannter Schritt "${op}"`);
    }
  } catch (e) { problems.push(String(e && e.message)); }
  probeResults.push({ name: `Probe ${name}`, ok: !problems.length, detail: (problems.length ? problems.join('; ') + ' · Inhalt: ' : '') + lab.dump() });
}
for (const pr of probeResults) if (!pr.ok) err(`${pr.name}: ${pr.detail}`);
// Jedes Produkt muss in mindestens einer Probe wirklich hergestellt werden.
if (dataUsable) {
  const proven = new Set(PROBEN_LIST.flatMap(([, steps]) => steps.filter((st) => st[0] === 'product' && st[1]).map((st) => st[1])));
  for (const p of PRODS) if (isObj(p) && !proven.has(p.id)) err(`Produkt "${p.id}": keine Rezeptprobe stellt es her – bitte eine Probe ergänzen.`);
}

// ---------------------------------------------------------------------------
// Ausgabe
// ---------------------------------------------------------------------------
const pad = (s, n) => { s = String(s); return s.length >= n ? s : s + ' '.repeat(n - s.length); };
const count = (list, fn) => list.reduce((m, x) => { const k = fn(x); m[k] = (m[k] || 0) + 1; return m; }, {});
const fmtCount = (o) => Object.keys(o).sort().map((k) => `${k} ${o[k]}`).join(' · ');

say('ELEMENTS · Prüfung der Chemie-Daten');
say('====================================');
say(`Elementdaten: ${elementsLoaded ? (ENRICHED ? 'geladen, angereichert (Zustände werden geprüft)' : 'geladen, noch Seed (Zustände der Elemente werden nicht geprüft)') : 'nicht ladbar – kanonische Liste verwendet'}`);
say();

// Elemente mit mindestens einem Vorgang (das zeigt auch das Periodensystem an)
const usedEl = new Set();
for (const r of RXS) if (isObj(r)) for (const p of [...(r.inputs || []), ...(r.outputs || []), ...(r.catalysts || [])]) if (p && isElement(p.id)) usedEl.add(p.id);
const usedSorted = [...usedEl].sort((a, b) => CANON.get(a).z - CANON.get(b).z);
say(`Elemente mit mindestens einem Vorgang (${usedSorted.length} von ${CANON.size}):`);
say('  ' + usedSorted.map((s) => `${s} ${elName(s)}`).join(', '));
say();

const stockDefs = DEFS.filter((d) => isObj(d) && d.stock), madeDefs = DEFS.filter((d) => isObj(d) && !d.stock);
const vals = madeDefs.map((d) => d.value).filter((v) => v > 0);
say('Übersicht');
say('---------');
say(`  Stoffe      ${pad(DEFS.length, 4)} davon Vorrat ${stockDefs.length} (${fmtCount(count(stockDefs, (d) => 'Stufe ' + d.stock.level))}) · hergestellt ${madeDefs.length}`);
say(`              Werte hergestellter Stoffe: ${vals.length ? Math.min(...vals) + ' … ' + Math.max(...vals) + ' €/Einheit' : '–'} · ohne Wert: ${madeDefs.filter((d) => !(d.value > 0)).map((d) => d.id).join(', ') || '–'}`);
say(`  Vorgänge    ${pad(RXS.length, 4)} ${fmtCount(count(RXS.filter(isObj), (r) => r.label))}`);
say(`              Ort: ${fmtCount(count(RXS.filter(isObj), (r) => r.where))}`);
say(`              Bedingung: ${fmtCount(count(RXS.filter(isObj), (r) => Object.keys(r.needs || {}).join('+') || 'keine'))} · Katalysator ${RXS.filter((r) => isObj(r) && Array.isArray(r.catalysts) && r.catalysts.length).length}`);
say(`              Bumm: ${fmtCount(count(RXS.filter((r) => isObj(r) && r.fx && r.fx.bang), (r) => 'Stärke ' + r.fx.bang))} · sofort ${RXS.filter((r) => isObj(r) && r.instant).length}`);
say(`              Entdeckungs-Boni: Summe ${RXS.reduce((s, r) => s + (isObj(r) && isNum(r.bonus) ? r.bonus : 0), 0)} €`);
say(`  Produkte    ${pad(PRODS.length, 4)} ${fmtCount(count(PRODS.filter(isObj), (p) => p.label))} · Boni: Summe ${PRODS.reduce((s, p) => s + (isObj(p) && isNum(p.bonus) ? p.bonus : 0), 0)} €`);
say();

// Ausbaustufen: was wird womit erreichbar? (Geräte-Zuordnung ist eine Annahme dieses Werkzeugs.)
say('Erreichbarkeit nach Ausbau (kumulativ; Boni = einmalige Entdeckungs-Boni)');
say('-----------------------------------------------------------------------');
const tiers = [
  ['Start (nur Gratis-Regal)', (st) => st.price === 0 && st.level === 1, []],
  ['Stufe 1, ohne Gerät', upTo(1), []],
  ['Stufe 2, ohne Gerät', upTo(2), []],
  ['Stufe 2 + Heizplatte', upTo(2), ['Heizplatte']],
  ['Stufe 3 + Brenner', upTo(3), ['Heizplatte', 'Brenner']],
  ['Stufe 4 + Kammer', upTo(4), ['Heizplatte', 'Brenner', 'Kammer']],
  ['Stufe 4 + Ofen (alles)', upTo(4), ALL_DEVICES],
];
let prevR = new Set(), prevP = new Set();
for (const [label, lvl, dev] of tiers) {
  const t = reach(lvl, dev);
  const bonusR = RXS.filter((r) => isObj(r) && t.done.has(r.id)).reduce((s, r) => s + r.bonus, 0);
  const bonusP = PRODS.filter((p) => isObj(p) && t.prods.has(p.id)).reduce((s, p) => s + p.bonus, 0);
  say(`  ${pad(label, 26)} Vorgänge ${pad(t.done.size, 3)} (Boni ${pad(bonusR, 5)}) · Produkte ${pad(t.prods.size, 3)} (Boni ${pad(bonusP, 4)})`);
  if (TABLE) {
    const newR = [...t.done].filter((x) => !prevR.has(x)), newP = [...t.prods].filter((x) => !prevP.has(x));
    if (newR.length) say('      neu: ' + newR.join(', '));
    if (newP.length) say('      neue Produkte: ' + newP.join(', '));
  }
  prevR = t.done; prevP = t.prods;
}
say();

if (TABLE) {
  const side = (list) => list.map((p) => `${p.n === undefined ? '' : p.n + ' '}${p.id}${Array.isArray(p.phase) ? '(' + p.phase.map((x) => x[0]).join('/') + ')' : '(' + (p.phase || '?')[0] + ')'}`).join(' + ');
  say('Vorgänge (Phasen: s fest, l flüssig, d gelöst, g Gas, c Kristall)');
  say('-----------------------------------------------------------------');
  for (const r of RXS) {
    if (!isObj(r)) continue;
    const needs = Object.entries(r.needs || {}).map(([k, v]) => (v === true ? k : `${k}:${v}`)).join(',') || '-';
    say(`  ${pad(r.id, 22)} ${pad(r.label, 10)} ${pad(r.where, 7)} ${pad(needs, 11)} ${pad(r.instant ? 'sofort' : r.rate + '/s', 7)} Bumm ${(r.fx && r.fx.bang) || 0} ${pad(r.bonus + ' €', 5)} ${side(r.inputs || [])}${r.catalysts && r.catalysts.length ? ' [' + r.catalysts.map((c) => c.id).join(',') + ']' : ''} → ${side(r.outputs || [])}`);
  }
  say();
  say('Stoffe');
  say('------');
  for (const d of DEFS) if (isObj(d)) say(`  ${pad(d.id, 16)} ${pad(d.name, 34)} ${pad(d.state + '/' + d.form, 16)} ${pad(d.stock ? `Vorrat ${d.stock.price} € (Stufe ${d.stock.level})` : `Wert ${d.value}`, 24)} ${d.solubility ? 'lösl. ' + d.solubility : ''}`);
  say();
  say('Produkte (in Vorrang-Reihenfolge)');
  say('---------------------------------');
  for (const p of PRODS) if (isObj(p)) say(`  ${pad(p.id, 24)} ${pad(p.name, 26)} ${pad(p.valuePerUnit + ' €/E', 9)} ${pad(p.bonus + ' €', 5)} ${p.clean ? 'rein  ' : 'offen '} ${(p.recipe || []).map((c) => `${c.id}(${c.phase[0]})≥${c.minFrac}`).join(' ')}`);
  say();
}

say(`Rezeptproben im Referenzmodell: ${dataUsable ? `${probeResults.filter((x) => x.ok).length} von ${probeResults.length} bestanden (jeder Vorgang einzeln + ${PROBEN_LIST.length} Spielabläufe)` : 'übersprungen (erst die Fehler oben beheben)'}`);
if (PROBEN) for (const pr of probeResults) say(`  ${pr.ok ? 'ok  ' : 'FAIL'} ${pad(pr.name, 44)} ${pr.detail}`);
say();

if (volumeGrowth.length) info(`Vorgänge, bei denen das Volumen wächst (kann überlaufen): ${volumeGrowth.join('; ')}`);
if (cycles.length) info(`Kreisläufe zwischen Vorgängen (gewollt – nur zur Kenntnis): ${cycles.join('; ')}`);
if (infos.length && !QUIET) { console.log(`Hinweise (${infos.length})`); for (const m of infos) console.log('  · ' + m); console.log(); }
if (warnings.length) { console.log(`WARNUNGEN (${warnings.length})`); for (const m of warnings) console.log('  ! ' + m); console.log(); }
if (errors.length) { console.log(`FEHLER (${errors.length})`); for (const m of errors) console.log('  ✗ ' + m); console.log(); }
const failed = errors.length > 0 || (STRICT && warnings.length > 0);
console.log(`${failed ? 'FAIL' : 'PASS'}: ${DEFS.length} Stoffe, ${RXS.length} Vorgänge, ${PRODS.length} Produkte – ${errors.length} Fehler, ${warnings.length} Warnungen.`);
process.exit(failed ? 1 : 0);
