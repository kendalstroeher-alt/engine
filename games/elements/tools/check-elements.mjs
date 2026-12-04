#!/usr/bin/env node
// Prüfwerkzeug für die Elementdaten (src/10-data-elements.js).
//
// Lädt die Datei in einer vm-Sandbox mit Stub-`window` und prüft G.ELEMENTS und
// G.CATS gegen tools/elements-canonical.json, das Schema aus Spec §4.1 und die
// fachlichen Regeln (Positionen, Aggregatzustände, Radioaktivität, Farben …).
// Die Erwartungen stehen hier bewusst noch einmal eigenständig (Rasterbild,
// Symbol-Listen), damit Tippfehler in der Datendatei auffallen.
//
//   node tools/check-elements.mjs                 -> PASS/FAIL-Liste, Exit-Code 1 bei Fehlern
//   node tools/check-elements.mjs --verbose       -> alle Einzelmeldungen statt der ersten 12
//   node tools/check-elements.mjs --table         -> zusätzlich kompakte Übersicht aller Einträge
//   node tools/check-elements.mjs --file pfad.js  -> andere Datei prüfen
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const FILE = path.resolve(opt('--file', path.join(ROOT, 'src', '10-data-elements.js')));
const CANON_FILE = path.join(ROOT, 'tools', 'elements-canonical.json');

// ---------------------------------------------------------------------------
// Erwartungen (unabhängig von der Datendatei formuliert)
// ---------------------------------------------------------------------------

// Rasterbild des Periodensystems: Zeile = gy (1..10), Spalte = gx (1..18).
// Zeilen 1–7 sind die Perioden; Zeile 9 = Lanthanoide, Zeile 10 = Actinoide.
const LAYOUT = `
H  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  He
Li Be .  .  .  .  .  .  .  .  .  .  B  C  N  O  F  Ne
Na Mg .  .  .  .  .  .  .  .  .  .  Al Si P  S  Cl Ar
K  Ca Sc Ti V  Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr
Rb Sr Y  Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I  Xe
Cs Ba .  Hf Ta W  Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn
Fr Ra .  Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og
.  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .
.  .  La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu .
.  .  Ac Th Pa U  Np Pu Am Cm Bk Cf Es Fm Md No Lr .
`;
const EXPECT_POS = {};
LAYOUT.trim().split('\n').forEach((row, r) => {
  const cells = row.trim().split(/\s+/);
  if (cells.length !== 18) throw new Error(`LAYOUT-Zeile ${r + 1} hat ${cells.length} statt 18 Zellen`);
  cells.forEach((sym, c) => {
    if (sym === '.') return;
    const gy = r + 1, gx = c + 1;
    EXPECT_POS[sym] = gy <= 7
      ? { gx, gy, period: gy, group: gx }
      : { gx, gy, period: gy === 9 ? 6 : 7, group: null };
  });
});

const words = (s) => s.trim().split(/\s+/);
const CAT_LISTS = {
  alkali: words('Li Na K Rb Cs Fr'),
  erdalkali: words('Be Mg Ca Sr Ba Ra'),
  halbmetall: words('B Si Ge As Sb Te'),
  nichtmetall: words('H C N O P S Se'),
  halogen: words('F Cl Br I At'),
  edelgas: words('He Ne Ar Kr Xe Rn'),
  metall: words('Al Ga In Sn Tl Pb Bi Po'),
  unbekannt: words('Mt Ds Rg Nh Fl Mc Lv Ts Og'),
  lanthanoid: words('La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu'),
  actinoid: words('Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr'),
  uebergang: words('Sc Ti V Cr Mn Fe Co Ni Cu Zn Y Zr Nb Mo Tc Ru Rh Pd Ag Cd Hf Ta W Re Os Ir Pt Au Hg Rf Db Sg Bh Hs Cn'),
};
const EXPECT_CAT = {};
for (const [cat, list] of Object.entries(CAT_LISTS)) for (const s of list) {
  if (EXPECT_CAT[s]) throw new Error(`Symbol ${s} steht in zwei Kategorie-Listen`);
  EXPECT_CAT[s] = cat;
}
const CAT_NAMES = {
  alkali: 'Alkalimetall', erdalkali: 'Erdalkalimetall', uebergang: 'Übergangsmetall', metall: 'Metall',
  halbmetall: 'Halbmetall', nichtmetall: 'Nichtmetall', halogen: 'Halogen', edelgas: 'Edelgas',
  lanthanoid: 'Lanthanoid', actinoid: 'Actinoid', unbekannt: 'Eigenschaften unbekannt',
};

const LIQUIDS = words('Br Hg');
const GASES = words('H He N O F Ne Cl Ar Kr Xe Rn');
const TINTED_GASES = words('F Cl');
const FLAME = words('Li Na K Rb Cs Ca Sr Ba Cu B');
const GLOW = words('H He N O Ne Ar Kr Xe');
const MAGNETIC = words('Fe Co Ni');
const isRadioactive = (z) => z === 43 || z === 61 || z >= 84;          // Tc, Pm, ab Po
const isSynthetic = (z) => z === 43 || z === 61 || z >= 93;            // Tc, Pm, Np, Pu, ab Am
const isVirtual = (z) => z === 85 || z === 87 || z >= 100;             // At, Fr, ab Fm
const hasNoStdWeight = (z) => z === 43 || z === 61 || (z >= 84 && z <= 89) || z >= 93;   // Th, Pa, U haben eins
// Bekannte Inversionen der Standard-Atomgewichte: Hier ist das Element leichter als sein Vorgänger.
// (Massenzahlen langlebigster Isotope werden nicht auf Anstieg geprüft, nur auf Plausibilität.)
const MASS_NOT_RISING = new Set(['Ar>K', 'Co>Ni', 'Te>I', 'Th>Pa'].map((p) => p.split('>')[1]));

const REQUIRED_KEYS = words('z sym name cat group period gx gy state radioactive synthetic virtualModel mass density melt boil look flame glow magnetic desc');
const OPTIONAL_KEYS = words('massIsotope');
const STATES = words('solid liquid gas unknown');
const FORMS = words('metal chunks powder crystals liquid gas');
const SOLID_FORMS = words('metal chunks powder crystals');

// Stichproben: weithin bekannte Literaturwerte mit Toleranz (Schutz vor Tippfehlern).
// [sym, feld, wert, toleranz]
const ANCHORS = [
  ['H', 'mass', 1.008, 0.001], ['H', 'boil', -252.9, 0.2], ['He', 'boil', -268.9, 0.1], ['He', 'melt', null],
  ['C', 'mass', 12.011, 0.001], ['N', 'boil', -195.8, 0.1], ['O', 'mass', 15.999, 0.001], ['O', 'boil', -183.0, 0.1],
  ['Li', 'density', 0.534, 0.01], ['Na', 'melt', 97.8, 0.2], ['Na', 'boil', 883, 8], ['Na', 'density', 0.97, 0.01],
  ['Al', 'melt', 660.3, 0.5], ['Al', 'density', 2.70, 0.01], ['S', 'melt', 115.2, 3], ['S', 'boil', 444.6, 0.5],
  ['Cl', 'boil', -34.0, 0.2], ['K', 'melt', 63.4, 0.3], ['Fe', 'melt', 1538, 5], ['Fe', 'density', 7.87, 0.02],
  ['Fe', 'mass', 55.845, 0.001], ['Cu', 'melt', 1085, 1], ['Cu', 'density', 8.96, 0.04], ['Zn', 'melt', 419.5, 0.2],
  ['Zn', 'boil', 907, 2], ['Ga', 'melt', 29.8, 0.2], ['Br', 'melt', -7.2, 0.2], ['Br', 'boil', 58.8, 0.4],
  ['Ag', 'melt', 961.8, 0.3], ['Ag', 'density', 10.49, 0.02], ['Sn', 'melt', 231.9, 0.2], ['I', 'melt', 113.7, 0.3],
  ['Cs', 'melt', 28.4, 0.2], ['W', 'melt', 3422, 15], ['Os', 'density', 22.59, 0.05], ['Pt', 'melt', 1768, 5],
  ['Pt', 'density', 21.45, 0.05], ['Au', 'melt', 1064, 1], ['Au', 'density', 19.3, 0.1], ['Au', 'mass', 196.967, 0.001],
  ['Hg', 'melt', -38.8, 0.2], ['Hg', 'boil', 356.7, 0.5], ['Hg', 'density', 13.55, 0.03], ['Pb', 'melt', 327.5, 0.2],
  ['Pb', 'density', 11.34, 0.02], ['U', 'mass', 238.029, 0.001], ['C', 'melt', null], ['As', 'melt', null],
];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function parseHex(c) {
  if (typeof c !== 'string' || !HEX.test(c)) return null;
  let h = c.slice(1);
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = (i) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1, digits: c.length - 1 };
}
function lab({ r, g, b }) {   // sRGB -> CIE L*a*b* (D65)
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const R = lin(r), Gc = lin(g), B = lin(b);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * Gc + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * Gc + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * Gc + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (c1, c2) => { const a = lab(c1), b = lab(c2); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
const luma = ({ r, g, b }) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function contrast(c1, c2) {   // WCAG-Kontrastverhältnis
  const L = (c) => { const [l] = lab(c); return l > 8 ? Math.pow((l + 16) / 116, 3) : l / 903.3; };
  const a = L(c1), b = L(c2);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');
const diffSets = (got, want) => {
  const g = new Set(got), w = new Set(want);
  const extra = [...g].filter((x) => !w.has(x)), missing = [...w].filter((x) => !g.has(x));
  return (extra.length ? ` zu viel: ${extra.join(', ')}` : '') + (missing.length ? ` fehlt: ${missing.join(', ')}` : '');
};

const results = [];
function check(title, fn) {
  const errs = [];
  try { fn((msg) => errs.push(msg)); } catch (e) { errs.push('Ausnahme in der Prüfung: ' + (e && e.message ? e.message : e)); }
  results.push({ title, errs });
}

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------
let G = null, canon = null, loadError = null;
try {
  const code = fs.readFileSync(FILE, 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: path.basename(FILE), timeout: 5000 });
  G = sandbox.window.G;
  canon = JSON.parse(fs.readFileSync(CANON_FILE, 'utf8'));
} catch (e) { loadError = e; }

check('Datei lädt in der Sandbox (nur Stub-window nötig) und liefert G.ELEMENTS + G.CATS', (fail) => {
  if (loadError) { fail(String(loadError.stack || loadError).split('\n').slice(0, 3).join(' | ')); return; }
  if (!G || typeof G !== 'object') fail('window.G wurde nicht angelegt');
  else {
    if (!Array.isArray(G.ELEMENTS)) fail('G.ELEMENTS ist kein Array');
    if (!G.CATS || typeof G.CATS !== 'object') fail('G.CATS fehlt');
  }
  if (!Array.isArray(canon) || canon.length !== 118) fail('tools/elements-canonical.json hat nicht 118 Einträge');
});

const E = G && Array.isArray(G.ELEMENTS) ? G.ELEMENTS.filter((e) => e && typeof e === 'object') : [];
const CATS = (G && G.CATS) || {};
const id = (e) => `${e.z} ${e.sym}`;
const bySym = {};
for (const e of E) if (typeof e.sym === 'string' && !bySym[e.sym]) bySym[e.sym] = e;

if (!loadError && G && Array.isArray(G.ELEMENTS)) {
  // --- Vollständigkeit und Identität ----------------------------------------
  check('Genau 118 Einträge', (fail) => {
    if (G.ELEMENTS.length !== 118) fail(`${G.ELEMENTS.length} Einträge statt 118`);
    if (E.length !== G.ELEMENTS.length) fail('Es gibt Einträge, die keine Objekte sind');
  });

  check('Ordnungszahlen 1..118, jede genau einmal, aufsteigend sortiert', (fail) => {
    const seen = new Map();
    E.forEach((e, i) => {
      if (!isInt(e.z) || e.z < 1 || e.z > 118) fail(`Index ${i}: ungültiges z ${JSON.stringify(e.z)}`);
      if (e.z !== i + 1) fail(`Index ${i}: erwartet z ${i + 1}, gefunden ${JSON.stringify(e.z)} (${e.sym})`);
      seen.set(e.z, (seen.get(e.z) || 0) + 1);
    });
    for (let z = 1; z <= 118; z++) {
      const n = seen.get(z) || 0;
      if (n !== 1) fail(`z ${z} kommt ${n}-mal vor`);
    }
  });

  check('Symbol und Name identisch mit tools/elements-canonical.json', (fail) => {
    for (const c of canon || []) {
      const e = E[c.z - 1];
      if (!e) { fail(`z ${c.z} fehlt`); continue; }
      if (e.sym !== c.sym) fail(`z ${c.z}: Symbol ${JSON.stringify(e.sym)} statt ${JSON.stringify(c.sym)}`);
      if (e.name !== c.name) fail(`z ${c.z}: Name ${JSON.stringify(e.name)} statt ${JSON.stringify(c.name)}`);
    }
  });

  check('Keine doppelten Symbole oder Namen; Symbole in korrekter Schreibweise', (fail) => {
    const syms = new Map(), names = new Map();
    for (const e of E) {
      if (typeof e.sym !== 'string' || !/^[A-Z][a-z]?$/.test(e.sym)) fail(`${id(e)}: Symbol hat nicht die Form „X“ oder „Xx“`);
      if (typeof e.name !== 'string' || !e.name.trim()) fail(`${id(e)}: Name fehlt`);
      if (syms.has(e.sym)) fail(`Symbol ${e.sym} doppelt (z ${syms.get(e.sym)} und z ${e.z})`);
      if (names.has(e.name)) fail(`Name ${e.name} doppelt (z ${names.get(e.name)} und z ${e.z})`);
      syms.set(e.sym, e.z); names.set(e.name, e.z);
    }
  });

  // --- Schema -----------------------------------------------------------------
  check('Alle Felder vorhanden, keine unbekannten Felder, gültige Typen und Aufzählungswerte', (fail) => {
    const allowed = new Set([...REQUIRED_KEYS, ...OPTIONAL_KEYS]);
    for (const e of E) {
      for (const k of REQUIRED_KEYS) if (!(k in e) || e[k] === undefined) fail(`${id(e)}: Feld „${k}“ fehlt`);
      for (const k of Object.keys(e)) if (!allowed.has(k)) fail(`${id(e)}: unbekanntes Feld „${k}“`);
      if (!(e.cat in CAT_NAMES)) fail(`${id(e)}: cat ${JSON.stringify(e.cat)} ungültig`);
      if (!(e.group === null || (isInt(e.group) && e.group >= 1 && e.group <= 18))) fail(`${id(e)}: group ${JSON.stringify(e.group)} ungültig`);
      if (!(isInt(e.period) && e.period >= 1 && e.period <= 7)) fail(`${id(e)}: period ${JSON.stringify(e.period)} ungültig`);
      if (!(isInt(e.gx) && e.gx >= 1 && e.gx <= 18)) fail(`${id(e)}: gx ${JSON.stringify(e.gx)} außerhalb 1..18`);
      if (!(isInt(e.gy) && e.gy >= 1 && e.gy <= 10 && e.gy !== 8)) fail(`${id(e)}: gy ${JSON.stringify(e.gy)} ungültig (1..7, 9, 10)`);
      if (!STATES.includes(e.state)) fail(`${id(e)}: state ${JSON.stringify(e.state)} ungültig`);
      for (const k of ['radioactive', 'synthetic', 'virtualModel', 'magnetic']) if (typeof e[k] !== 'boolean') fail(`${id(e)}: ${k} ist kein Boolean`);
      if ('massIsotope' in e && typeof e.massIsotope !== 'boolean') fail(`${id(e)}: massIsotope ist kein Boolean`);
      if (!(isNum(e.mass) && e.mass > 0)) fail(`${id(e)}: mass ${JSON.stringify(e.mass)} ungültig`);
      for (const k of ['density', 'melt', 'boil']) if (!(e[k] === null || isNum(e[k]))) fail(`${id(e)}: ${k} muss Zahl oder null sein`);
      for (const k of ['flame', 'glow']) if (!(e[k] === null || typeof e[k] === 'string')) fail(`${id(e)}: ${k} muss Farbstring oder null sein`);
      const l = e.look;
      if (!l || typeof l !== 'object') { fail(`${id(e)}: look fehlt`); continue; }
      const lk = Object.keys(l).sort().join(',');
      if (lk !== 'color,form,shiny') fail(`${id(e)}: look hat Felder [${lk}] statt [color,form,shiny]`);
      if (!FORMS.includes(l.form)) fail(`${id(e)}: look.form ${JSON.stringify(l.form)} ungültig`);
      if (typeof l.color !== 'string') fail(`${id(e)}: look.color ist kein String`);
      if (typeof l.shiny !== 'boolean') fail(`${id(e)}: look.shiny ist kein Boolean`);
      if (typeof e.desc !== 'string') fail(`${id(e)}: desc ist kein String`);
    }
    try {
      const round = JSON.parse(JSON.stringify(E));
      if (round.length !== E.length) fail('Daten sind nicht verlustfrei als JSON darstellbar');
    } catch (err) { fail('Daten sind nicht als JSON darstellbar: ' + err.message); }
  });

  // --- Position im Periodensystem --------------------------------------------
  check('Rasterzellen gx/gy eindeutig und im Bereich (18 Spalten; Zeilen 1–7, 9, 10)', (fail) => {
    const cells = new Map();
    for (const e of E) {
      const key = `${e.gx}/${e.gy}`;
      if (cells.has(key)) fail(`Zelle ${key} doppelt belegt: ${cells.get(key)} und ${e.sym}`);
      cells.set(key, e.sym);
    }
    for (const key of ['3/6', '3/7']) if (cells.has(key)) fail(`Zelle ${key} (Gruppe 3, Periode ${key.slice(2)}) muss frei bleiben, belegt von ${cells.get(key)}`);
  });

  check('Hauptraster: gy = period und gx = group; f-Block: gy 9/10, gx 3..17, group null', (fail) => {
    for (const e of E) {
      const f = (e.z >= 57 && e.z <= 71) || (e.z >= 89 && e.z <= 103);
      if (f) {
        const wantGy = e.z <= 71 ? 9 : 10, wantGx = e.z <= 71 ? e.z - 54 : e.z - 86, wantP = e.z <= 71 ? 6 : 7;
        if (e.group !== null) fail(`${id(e)}: f-Block braucht group null`);
        if (e.gy !== wantGy || e.gx !== wantGx) fail(`${id(e)}: Zelle ${e.gx}/${e.gy} statt ${wantGx}/${wantGy}`);
        if (e.period !== wantP) fail(`${id(e)}: period ${e.period} statt ${wantP}`);
      } else {
        if (e.group === null) fail(`${id(e)}: group darf außerhalb des f-Blocks nicht null sein`);
        if (e.gy !== e.period) fail(`${id(e)}: gy ${e.gy} ≠ period ${e.period}`);
        if (e.gx !== e.group) fail(`${id(e)}: gx ${e.gx} ≠ group ${e.group}`);
      }
    }
  });

  check('Gruppe, Periode und Zelle jedes Elements stimmen mit dem Standard-Periodensystem (Rasterbild) überein', (fail) => {
    if (Object.keys(EXPECT_POS).length !== 118) fail(`Rasterbild im Prüfskript enthält ${Object.keys(EXPECT_POS).length} statt 118 Symbole`);
    for (const e of E) {
      const w = EXPECT_POS[e.sym];
      if (!w) { fail(`${id(e)}: Symbol nicht im Rasterbild`); continue; }
      for (const k of ['gx', 'gy', 'period', 'group']) if (e[k] !== w[k]) fail(`${id(e)}: ${k} = ${JSON.stringify(e[k])}, erwartet ${JSON.stringify(w[k])}`);
    }
    // Ordnungszahl steigt entlang der Leserichtung (Zeile für Zeile, f-Block eingeschoben).
    const order = [...E].sort((a, b) => (a.period - b.period) || ((a.group === null ? 2.5 + a.gx / 100 : a.group) - (b.group === null ? 2.5 + b.gx / 100 : b.group)));
    order.forEach((e, i) => { if (e.z !== i + 1) fail(`Leserichtung: an Stelle ${i + 1} steht ${id(e)}`); });
  });

  // --- Klassifikation -----------------------------------------------------------
  check('Kategorien (cat) nach gängiger Schul-Einteilung', (fail) => {
    for (const e of E) {
      const w = EXPECT_CAT[e.sym];
      if (!w) fail(`${id(e)}: keine erwartete Kategorie hinterlegt`);
      else if (e.cat !== w) fail(`${id(e)}: cat „${e.cat}“, erwartet „${w}“`);
    }
    if (Object.keys(EXPECT_CAT).length !== 118) fail(`Kategorie-Listen im Prüfskript decken ${Object.keys(EXPECT_CAT).length} statt 118 Symbole ab`);
  });

  check('Aggregatzustand: flüssig genau Br + Hg; gasförmig genau die 11 Gase; „unknown“ genau bei virtuellen Modellen', (fail) => {
    const liquids = E.filter((e) => e.state === 'liquid').map((e) => e.sym);
    const gases = E.filter((e) => e.state === 'gas').map((e) => e.sym);
    if (!sameSet(liquids, LIQUIDS)) fail('Flüssigkeiten:' + diffSets(liquids, LIQUIDS));
    if (!sameSet(gases, GASES)) fail('Gase:' + diffSets(gases, GASES));
    for (const e of E) {
      if ((e.state === 'unknown') !== isVirtual(e.z)) fail(`${id(e)}: state „${e.state}“ passt nicht zu virtualModel-Regel (unknown ⇔ At, Fr, Z ≥ 100)`);
    }
    for (const s of ['Cn', 'Fl', 'Og']) if (bySym[s] && bySym[s].state !== 'unknown') fail(`${s}: state muss „unknown“ sein`);
  });

  check('radioactive genau bei Tc, Pm und allen ab Z 84 (Bi gilt als stabil)', (fail) => {
    for (const e of E) if (e.radioactive !== isRadioactive(e.z)) fail(`${id(e)}: radioactive ${e.radioactive}, erwartet ${isRadioactive(e.z)}`);
  });

  check('synthetic genau bei Tc, Pm, Np, Pu und allen ab Z 95', (fail) => {
    for (const e of E) {
      if (e.synthetic !== isSynthetic(e.z)) fail(`${id(e)}: synthetic ${e.synthetic}, erwartet ${isSynthetic(e.z)}`);
      if (e.synthetic && !e.radioactive) fail(`${id(e)}: synthetic ohne radioactive`);
    }
  });

  check('virtualModel genau bei At, Fr und allen ab Z 100', (fail) => {
    for (const e of E) {
      if (e.virtualModel !== isVirtual(e.z)) fail(`${id(e)}: virtualModel ${e.virtualModel}, erwartet ${isVirtual(e.z)}`);
      if (e.virtualModel && !e.radioactive) fail(`${id(e)}: virtualModel ohne radioactive`);
    }
  });

  check('magnetic genau bei Fe, Co, Ni', (fail) => {
    const got = E.filter((e) => e.magnetic).map((e) => e.sym);
    if (!sameSet(got, MAGNETIC)) fail('magnetic:' + diffSets(got, MAGNETIC));
  });

  // --- Zahlenwerte ----------------------------------------------------------------
  check('Masse: ≤ 3 Nachkommastellen, plausibel, massIsotope genau bei Elementen ohne Standard-Atomgewicht (dann ganze Massenzahl)', (fail) => {
    let prev = null;
    for (const e of E) {
      if (!isNum(e.mass)) continue;
      if (Math.abs(e.mass * 1000 - Math.round(e.mass * 1000)) > 1e-6) fail(`${id(e)}: mass ${e.mass} hat mehr als 3 Nachkommastellen`);
      const iso = e.massIsotope === true;
      if (iso !== hasNoStdWeight(e.z)) fail(`${id(e)}: massIsotope ${e.massIsotope}, erwartet ${hasNoStdWeight(e.z)}`);
      if (iso && !isInt(e.mass)) fail(`${id(e)}: massIsotope:true braucht eine ganze Massenzahl, gefunden ${e.mass}`);
      if (!iso && isInt(e.mass)) fail(`${id(e)}: ganzzahlige Masse ${e.mass} ohne massIsotope – vermutlich Tippfehler`);
      const ratio = e.mass / e.z;
      if (e.z > 1 && (ratio < 1.9 || ratio > 2.65)) fail(`${id(e)}: mass/z = ${ratio.toFixed(2)} unplausibel`);
      if (e.z === 1 && Math.abs(e.mass - 1.008) > 0.001) fail(`${id(e)}: mass ${e.mass} statt 1.008`);
      if (prev) {
        const rising = e.mass > prev.mass;
        if (!iso && prev.massIsotope !== true) {
          if (!rising && !MASS_NOT_RISING.has(e.sym)) fail(`${id(e)}: mass ${e.mass} nicht größer als bei ${prev.sym} (${prev.mass})`);
          if (rising && MASS_NOT_RISING.has(e.sym)) fail(`${id(e)}: mass ${e.mass} sollte kleiner sein als bei ${prev.sym} (${prev.mass})`);
        }
        if (Math.abs(e.mass - prev.mass) > 12.5) fail(`${id(e)}: Massensprung von ${prev.mass} (${prev.sym}) auf ${e.mass}`);
      }
      prev = e;
    }
  });

  check('Dichte, Schmelz- und Siedepunkt: Wertebereiche und Stimmigkeit mit dem Aggregatzustand (null wo keine gesicherte Angabe)', (fail) => {
    for (const e of E) {
      const { density: d, melt: m, boil: b } = e;
      if (d !== null && isNum(d) && (d < 0.4 || d > 22.7)) fail(`${id(e)}: density ${d} g/cm³ außerhalb 0,4..22,7`);
      if (m !== null && isNum(m) && (m <= -273.15 || m > 3500)) fail(`${id(e)}: melt ${m} °C unplausibel`);
      if (b !== null && isNum(b) && (b <= -273.15 || b > 6000)) fail(`${id(e)}: boil ${b} °C unplausibel`);
      if (isNum(m) && isNum(b) && !(m < b)) fail(`${id(e)}: melt ${m} nicht kleiner als boil ${b}`);
      for (const [k, v, dec] of [['density', d, 3], ['melt', m, 1], ['boil', b, 1]]) {
        const f = Math.pow(10, dec);
        if (isNum(v) && Math.abs(v * f - Math.round(v * f)) > 1e-6) fail(`${id(e)}: ${k} ${v} hat mehr als ${dec} Nachkommastelle(n)`);
      }
      if (e.state === 'gas') {
        if (d !== null) fail(`${id(e)}: Gas darf keine density haben`);
        if (!isNum(b)) fail(`${id(e)}: Gas ohne Siedepunkt`);
        else if (b >= 20) fail(`${id(e)}: Gas mit boil ${b} ≥ 20 °C`);
      } else if (e.state === 'liquid') {
        if (!isNum(d)) fail(`${id(e)}: Flüssigkeit ohne density`);
        if (!(isNum(m) && m < 20)) fail(`${id(e)}: Flüssigkeit braucht melt < 20 °C`);
        if (!(isNum(b) && b > 20)) fail(`${id(e)}: Flüssigkeit braucht boil > 20 °C`);
      } else if (e.state === 'solid') {
        if (isNum(m) && m <= 20) fail(`${id(e)}: Feststoff mit melt ${m} ≤ 20 °C`);
        if (isNum(b) && b <= 20) fail(`${id(e)}: Feststoff mit boil ${b} ≤ 20 °C`);
      } else if (e.state === 'unknown') {
        if (d !== null || m !== null || b !== null) fail(`${id(e)}: bei unbekanntem Zustand müssen density/melt/boil null sein`);
      }
      if (e.z >= 100 && (d !== null || m !== null || b !== null)) fail(`${id(e)}: ab Z 100 müssen density/melt/boil null sein`);
    }
  });

  check('Stichproben bekannter Literaturwerte (Masse, Dichte, Schmelz-/Siedepunkt)', (fail) => {
    for (const [sym, field, want, tol] of ANCHORS) {
      const e = bySym[sym];
      if (!e) { fail(`${sym} fehlt`); continue; }
      const got = e[field];
      if (want === null) { if (got !== null) fail(`${sym}.${field}: ${got}, erwartet null`); continue; }
      if (!isNum(got) || Math.abs(got - want) > tol + 1e-9) fail(`${sym}.${field}: ${JSON.stringify(got)}, erwartet ${want} ± ${tol}`);
    }
  });

  // --- Aussehen und Farben ----------------------------------------------------------
  check('Alle Farben sind gültiges #rgb / #rrggbb / #rrggbbaa', (fail) => {
    for (const e of E) {
      if (e.look && !parseHex(e.look.color)) fail(`${id(e)}: look.color ${JSON.stringify(e.look.color)} ungültig`);
      if (e.flame !== null && !parseHex(e.flame)) fail(`${id(e)}: flame ${JSON.stringify(e.flame)} ungültig`);
      if (e.glow !== null && !parseHex(e.glow)) fail(`${id(e)}: glow ${JSON.stringify(e.glow)} ungültig`);
    }
    for (const [k, c] of Object.entries(CATS)) if (!c || !parseHex(c.color)) fail(`G.CATS.${k}.color ${JSON.stringify(c && c.color)} ungültig`);
  });

  check('look passt zum Zustand: Gase form „gas“ (farblos #00000000, nur F und Cl getönt), Flüssigkeiten „liquid“, sonst feste Form; virtuelle Modelle neutral grau', (fail) => {
    for (const e of E) {
      const l = e.look || {}, c = parseHex(l.color);
      if (!c) continue;
      if (e.state === 'gas') {
        if (l.form !== 'gas') fail(`${id(e)}: Gas braucht look.form „gas“`);
        if (l.shiny) fail(`${id(e)}: Gas darf nicht shiny sein`);
        if (TINTED_GASES.includes(e.sym)) {
          if (!(c.digits === 8 && c.a > 0.1 && c.a <= 0.6)) fail(`${id(e)}: getöntes Gas braucht #rrggbbaa mit Alpha 0,1..0,6`);
        } else if (l.color !== '#00000000') fail(`${id(e)}: farbloses Gas braucht look.color '#00000000'`);
      } else {
        if (e.state === 'liquid' ? l.form !== 'liquid' : !SOLID_FORMS.includes(l.form)) fail(`${id(e)}: look.form „${l.form}“ passt nicht zu state „${e.state}“`);
        if (c.a < 1) fail(`${id(e)}: Feststoff/Flüssigkeit braucht eine deckende Farbe`);
      }
      if (l.form === 'metal' && !l.shiny) fail(`${id(e)}: form „metal“ ohne shiny`);
      if (e.virtualModel) {
        if (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 24) fail(`${id(e)}: virtuelles Modell braucht ein neutrales Grau`);
        if (l.shiny) fail(`${id(e)}: virtuelles Modell darf nicht shiny sein`);
      }
    }
    // Markante Proben laut Auftrag.
    const col = (s) => (bySym[s] && bySym[s].look && parseHex(bySym[s].look.color)) || { r: 0, g: 0, b: 0, a: 1 };
    const form = (s) => bySym[s] && bySym[s].look && bySym[s].look.form;
    const shiny = (s) => !!(bySym[s] && bySym[s].look && bySym[s].look.shiny);
    const want = (ok, msg) => { if (!ok) fail(msg); };
    want(col('Cu').r > col('Cu').b + 60, 'Cu: soll rötlich sein');
    want(col('Au').r > col('Au').b + 100 && col('Au').g > col('Au').b + 60, 'Au: soll goldgelb sein');
    want(col('Cs').r > col('Cs').b + 30 && luma(col('Cs')) > 170, 'Cs: soll blass goldfarben sein');
    want(col('Os').b > col('Os').r + 15, 'Os: soll bläulich sein');
    want(form('S') !== 'metal' && col('S').r > 200 && col('S').g > 170 && col('S').b < 110, 'S: soll gelbes Pulver/Kristalle sein');
    want(form('C') === 'chunks' && luma(col('C')) < 70, 'C: soll schwarze Stücke sein');
    want(form('P') === 'powder' && col('P').r > col('P').g + 70, 'P: soll rotes Pulver sein (roter Phosphor)');
    want(form('I') === 'crystals' && luma(col('I')) < 80 && col('I').b >= col('I').g, 'I: soll dunkel violettgraue Kristalle sein');
    want(form('Br') === 'liquid' && col('Br').r > col('Br').b + 60 && luma(col('Br')) < 110, 'Br: soll rotbraune Flüssigkeit sein');
    want(form('Hg') === 'liquid' && shiny('Hg') && luma(col('Hg')) > 160, 'Hg: soll silbrige, glänzende Flüssigkeit sein');
    want(col('Cl').g > col('Cl').b + 60, 'Cl: Tönung soll gelbgrün sein');
    want(col('F').r > col('F').b + 40 && col('F').a < col('Cl').a, 'F: Tönung soll blassgelb und schwächer als bei Cl sein');
    for (const e of E) {
      if (e.look && e.look.form === 'metal' && !['Cu', 'Au', 'Cs'].includes(e.sym)) {
        const c = parseHex(e.look.color);
        if (c && (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 45 || luma(c) < 110)) fail(`${id(e)}: Metall soll silbrig-grau mit höchstens dezenter Tönung sein (${e.look.color})`);
      }
    }
  });

  check('flame nur bei den klassischen Flammenfärbungen (Li Na K Rb Cs Ca Sr Ba Cu B); glow nur bei H He N O Ne Ar Kr Xe', (fail) => {
    const fl = E.filter((e) => e.flame !== null).map((e) => e.sym);
    const gl = E.filter((e) => e.glow !== null).map((e) => e.sym);
    if (!sameSet(fl, FLAME)) fail('flame:' + diffSets(fl, FLAME));
    if (!sameSet(gl, GLOW)) fail('glow:' + diffSets(gl, GLOW));
    for (const e of E) for (const k of ['flame', 'glow']) {
      const c = e[k] === null ? null : parseHex(e[k]);
      if (c && (c.a < 1 || luma(c) < 60)) fail(`${id(e)}: ${k} soll eine deckende, leuchtende Farbe sein`);
    }
    const c = (s, k) => (bySym[s] && parseHex(bySym[s][k])) || { r: 0, g: 0, b: 0 };
    const want = (ok, msg) => { if (!ok) fail(msg); };
    want(c('Na', 'flame').r > 200 && c('Na', 'flame').g > 160 && c('Na', 'flame').b < 120, 'Na: Flamme gelb');
    want(c('Li', 'flame').r > 180 && c('Li', 'flame').g < 100, 'Li: Flamme karminrot');
    want(c('Sr', 'flame').r > 200 && c('Sr', 'flame').g < 90, 'Sr: Flamme rot');
    want(c('Ca', 'flame').r > 220 && c('Ca', 'flame').g > 80 && c('Ca', 'flame').g < 150, 'Ca: Flamme orangerot');
    want(c('K', 'flame').b > c('K', 'flame').g + 40 && c('K', 'flame').r > c('K', 'flame').g, 'K: Flamme violett');
    want(c('Rb', 'flame').r > c('Rb', 'flame').b && c('Rb', 'flame').b > c('Rb', 'flame').g + 30, 'Rb: Flamme rotviolett');
    want(c('Cs', 'flame').b > c('Cs', 'flame').r && c('Cs', 'flame').b > c('Cs', 'flame').g + 60, 'Cs: Flamme blauviolett');
    for (const s of ['Ba', 'Cu', 'B']) want(c(s, 'flame').g > c(s, 'flame').r + 40 && c(s, 'flame').g > c(s, 'flame').b + 30, `${s}: Flamme grün`);
    want(c('Ne', 'glow').r > 220 && c('Ne', 'glow').g < 130 && c('Ne', 'glow').b < 90, 'Ne: Leuchten rot-orange');
    want(c('Xe', 'glow').b > c('Xe', 'glow').r + 60, 'Xe: Leuchten blau');
    want(c('Ar', 'glow').b > c('Ar', 'glow').g + 60 && c('Ar', 'glow').r > c('Ar', 'glow').g, 'Ar: Leuchten violett');
    want(c('H', 'glow').r > c('H', 'glow').g + 80 && c('H', 'glow').b > c('H', 'glow').g, 'H: Leuchten pink');
  });

  // --- Texte ------------------------------------------------------------------------
  check('desc: nicht leer, ≤ 220 Zeichen, 1–2 Sätze, sauberes Deutsch mit echten Umlauten; virtuelle Modelle nennen die Unsicherheit', (fail) => {
    const seen = new Map();
    const translit = /\b(fuer|ueber\w*|waehrend|koenn\w*|groess\w*|grosse\w*|heiss\w*|weiss\b|weisse\w*|aehnlich\w*|haeufig\w*|natuerlich\w*|kuenstlich\w*|fluessig\w*|loes\w*|gefaess\w*|glaenz\w*|roetlich\w*|blaeulich\w*|sproede\w*|gruen\w*|aetzend\w*)\b/i;
    for (const e of E) {
      const d = e.desc;
      if (typeof d !== 'string') continue;
      if (!d.trim()) { fail(`${id(e)}: desc ist leer`); continue; }
      if (d !== d.trim()) fail(`${id(e)}: desc hat Leerraum am Rand`);
      if (d.length > 220) fail(`${id(e)}: desc hat ${d.length} Zeichen (max. 220)`);
      if (d.length < 40) fail(`${id(e)}: desc ist auffällig kurz (${d.length} Zeichen)`);
      if (/\s{2,}|[\n\r\t]/.test(d)) fail(`${id(e)}: desc enthält doppelte Leerzeichen oder Umbrüche`);
      if (!/[.!?]$/.test(d)) fail(`${id(e)}: desc endet nicht mit einem Satzzeichen`);
      if (!/^[A-ZÄÖÜ„0-9]/.test(d)) fail(`${id(e)}: desc beginnt nicht mit Großbuchstaben`);
      const sentences = (d.match(/[.!?](?=\s|$)/g) || []).length;
      if (sentences < 1 || sentences > 2) fail(`${id(e)}: desc hat ${sentences} Sätze (erlaubt 1–2)`);
      if (translit.test(d)) fail(`${id(e)}: desc enthält umschriebene Umlaute/ß („${d.match(translit)[0]}“)`);
      if (/TODO|FIXME|lorem|\?\?/i.test(d)) fail(`${id(e)}: desc enthält Platzhalter`);
      if (/[<>]|\\/.test(d)) fail(`${id(e)}: desc enthält HTML-/Escape-Zeichen`);
      if (e.virtualModel && !/unbekannt|kaum erforscht/.test(d)) fail(`${id(e)}: virtuelles Modell – desc muss sagen, dass die Eigenschaften (weitgehend) unbekannt sind`);
      if (e.radioactive && e.z < 100 && e.z !== 85 && e.z !== 87 && !/radioaktiv/i.test(d)) fail(`${id(e)}: radioaktives Element – desc sollte „radioaktiv“ erwähnen`);
      if (seen.has(d)) fail(`${id(e)}: desc identisch mit ${seen.get(d)}`);
      seen.set(d, e.sym);
    }
  });

  // --- Kategorien-Tabelle ---------------------------------------------------------------
  check('G.CATS: genau die 11 Kategorien mit Anzeigenamen laut Spec, Farben unterscheidbar und mit dunkler Schrift lesbar', (fail) => {
    const keys = Object.keys(CATS);
    if (!sameSet(keys, Object.keys(CAT_NAMES))) fail('Kategorien:' + diffSets(keys, Object.keys(CAT_NAMES)));
    const ink = parseHex('#1d2b3a'), wall = parseHex('#17323b'), paper = parseHex('#f4efe2');
    for (const [k, want] of Object.entries(CAT_NAMES)) {
      const c = CATS[k];
      if (!c) continue;
      if (c.name !== want) fail(`G.CATS.${k}.name ${JSON.stringify(c.name)} statt ${JSON.stringify(want)}`);
      const col = parseHex(c.color);
      if (!col) continue;
      if (col.digits !== 6) fail(`G.CATS.${k}.color soll #rrggbb sein`);
      if (contrast(col, ink) < 4.5) fail(`G.CATS.${k}: Kontrast zu Tintenschrift ${contrast(col, ink).toFixed(2)} < 4,5`);
      if (deltaE(col, wall) < 30) fail(`G.CATS.${k}: hebt sich kaum von der Petrol-Wand ab`);
      if (deltaE(col, paper) < 12) fail(`G.CATS.${k}: hebt sich kaum vom Notizbuchpapier ab (ΔE ${deltaE(col, paper).toFixed(1)})`);
    }
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = parseHex(CATS[keys[i]] && CATS[keys[i]].color), b = parseHex(CATS[keys[j]] && CATS[keys[j]].color);
      if (a && b && deltaE(a, b) < 12) fail(`G.CATS: ${keys[i]} und ${keys[j]} sind kaum unterscheidbar (ΔE ${deltaE(a, b).toFixed(1)})`);
    }
    const used = new Set(E.map((e) => e.cat));
    for (const k of Object.keys(CAT_NAMES)) if (!used.has(k)) fail(`Kategorie ${k} wird von keinem Element verwendet`);
    for (const e of E) if (!(e.cat in CATS)) fail(`${id(e)}: cat „${e.cat}“ fehlt in G.CATS`);
  });
}

// ---------------------------------------------------------------------------
// Ausgabe
// ---------------------------------------------------------------------------
if (flag('--table') && E.length) {
  const pad = (s, n) => String(s === null || s === undefined ? '–' : s).padEnd(n);
  console.log(['z', 'sym', 'name', 'cat', 'g', 'p', 'cell', 'state', 'flags', 'mass', 'dens', 'melt', 'boil', 'look'].map((h, i) => pad(h, [4, 4, 15, 12, 3, 2, 6, 8, 4, 9, 6, 8, 8, 0][i])).join(''));
  for (const e of E) {
    const flags = (e.radioactive ? 'R' : '-') + (e.synthetic ? 'S' : '-') + (e.virtualModel ? 'V' : '-');
    const l = e.look || {};
    console.log(pad(e.z, 4) + pad(e.sym, 4) + pad(e.name, 15) + pad(e.cat, 12) + pad(e.group, 3) + pad(e.period, 2) + pad(`${e.gx}/${e.gy}`, 6) + pad(e.state, 8) + pad(flags, 4) +
      pad(e.massIsotope ? `[${e.mass}]` : e.mass, 9) + pad(e.density, 6) + pad(e.melt, 8) + pad(e.boil, 8) +
      `${l.form} ${l.color}${l.shiny ? ' ✦' : ''}${e.flame ? ' flame ' + e.flame : ''}${e.glow ? ' glow ' + e.glow : ''}${e.magnetic ? ' magnet' : ''}`);
  }
  console.log('');
}

const LIMIT = flag('--verbose') ? Infinity : 12;
let failed = 0;
console.log(`Elementdaten-Prüfung: ${path.relative(process.cwd(), FILE) || FILE}`);
for (const r of results) {
  if (r.errs.length) failed++;
  console.log(`${r.errs.length ? 'FAIL' : 'PASS'}  ${r.title}`);
  r.errs.slice(0, LIMIT).forEach((m) => console.log(`        - ${m}`));
  if (r.errs.length > LIMIT) console.log(`        … und ${r.errs.length - LIMIT} weitere (mit --verbose alle anzeigen)`);
}
console.log('');
if (failed) {
  console.log(`ERGEBNIS: FAIL – ${failed} von ${results.length} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
const nulls = (k) => E.filter((e) => e[k] === null).length;
console.log(`ERGEBNIS: PASS – ${results.length} Prüfungen bestanden (${E.length} Elemente; ohne Angabe: Dichte ${nulls('density')}, Schmelzpunkt ${nulls('melt')}, Siedepunkt ${nulls('boil')}).`);
