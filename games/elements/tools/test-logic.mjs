#!/usr/bin/env node
// ELEMENTS – Logiktests ohne Browser.
//
// Lädt die reinen Logik-Dateien aus src/ (Kern, Daten, Spielstand, Chemie,
// Wirtschaft, Selbstprüfung) in einen vm-Kontext mit nachgebautem window /
// localStorage und prüft sie Fall für Fall.
//
//   node tools/test-logic.mjs            alle Tests
//   node tools/test-logic.mjs --grep salz   nur Fälle, deren Name passt
//   node tools/test-logic.mjs --verbose  Konsolenausgaben des Spiels mitschreiben
//
// Ausgabe: PASS/FAIL je Fall; Exit-Code 1, wenn etwas fehlschlägt.
// Synthetische Stoffe/Vorgänge (Kennungen t_…) werden nur hier im Test in die
// Datenlisten eingefügt – nie in die Datendateien.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const FILES = ['00-core.js', '10-data-elements.js', '11-data-substances.js', '12-data-reactions.js',
  '13-data-items.js', '20-state.js', '30-chem.js', '35-economy.js', '90-selfcheck.js'];
const args = process.argv.slice(2);
const VERBOSE = args.includes('--verbose');
const GREP = args.includes('--grep') ? (args[args.indexOf('--grep') + 1] || '').toLowerCase() : '';

const code = {};
for (const f of FILES) {
  const p = path.join(SRC, f);
  if (!fs.existsSync(p)) { console.error(`FEHLT: src/${f}`); process.exit(1); }
  code[f] = new vm.Script(fs.readFileSync(p, 'utf8'), { filename: f });
}

/* ---- nachgebaute Umgebung ---------------------------------------------------- */
class FakeStorage {
  constructor(data, mode) { this.map = new Map(Object.entries(data || {})); this.mode = mode || 'ok'; this.writes = 0; }
  _check(write) {
    if (this.mode === 'throw') throw new Error('SecurityError: storage blocked');
    if (write && this.mode === 'quota') throw new Error('QuotaExceededError');
  }
  getItem(k) { this._check(false); return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this._check(true); this.writes++; this.map.set(k, String(v)); }
  removeItem(k) { this._check(true); this.map.delete(k); }
  key(i) { return [...this.map.keys()][i] ?? null; }
  get length() { return this.map.size; }
  dump() { return Object.fromEntries(this.map); }
}

/**
 * Startet eine frische Spiel-Instanz.
 * opts.storage: FakeStorage | 'none' (kein localStorage) ; opts.inject(G): nach den Datendateien,
 * vor Gegenständen/Spielstand ; opts.afterElements(G) ; opts.files: Dateiliste
 */
function boot(opts = {}) {
  const logs = { error: [], warn: [], log: [] };
  const rec = (kind) => (...a) => {
    const line = a.map((x) => (typeof x === 'string' ? x : (x && x.stack) || JSON.stringify(x))).join(' ');
    logs[kind].push(line);
    if (VERBOSE) console.log(`   [${kind}] ${line}`);
  };
  const timers = [], docHandlers = {}, winHandlers = {};
  const sandbox = {
    console: { error: rec('error'), warn: rec('warn'), log: rec('log'), info: rec('log') },
    setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearInterval: () => {},
    document: { visibilityState: 'visible', addEventListener: (n, fn) => { (docHandlers[n] = docHandlers[n] || []).push(fn); } },
    addEventListener: (n, fn) => { (winHandlers[n] = winHandlers[n] || []).push(fn); },
  };
  sandbox.window = sandbox;
  const storage = opts.storage === 'none' ? null : (opts.storage || new FakeStorage());
  if (storage) sandbox.localStorage = storage;
  else Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('SecurityError'); } });
  vm.createContext(sandbox);
  for (const f of (opts.files || FILES)) {
    code[f].runInContext(sandbox);
    if (f === '10-data-elements.js' && opts.afterElements) opts.afterElements(sandbox.G);
    if (f === '12-data-reactions.js' && opts.inject) opts.inject(sandbox.G);
  }
  const G = sandbox.G;
  const clock = { t: 100000 };
  G.u.now = () => clock.t;
  return { G, logs, storage, clock, timers, docHandlers, winHandlers, sandbox };
}

/* Synthetische Testdaten (nur im Test). */
function injectTestData(G) {
  G.SUBSTANCE_DEFS.push(
    { id: 't_a', name: 'Teststoff A', formula: 'TA', kind: 'compound', state: 'solid', form: 'crystals', color: '#3366ff', solColor: 'rgba(40,90,255,0.8)', solubility: 50, value: 0, desc: 'Test.' },
    { id: 't_b', name: 'Teststoff B', formula: 'TB', kind: 'compound', state: 'solid', form: 'powder', color: '#886644', solubility: 0, value: 0, desc: 'Test.' },
    { id: 't_c', name: 'Testflüssigkeit', formula: 'TC', kind: 'compound', state: 'liquid', form: 'liquid', color: 'rgba(250,220,60,0.7)', value: 0, desc: 'Test.' },
    { id: 't_x', name: 'Teststoff X', formula: 'TX', kind: 'compound', state: 'solid', form: 'chunks', color: '#555555', value: 0, desc: 'Test.' },
    { id: 't_p', name: 'Testprodukt', formula: 'TP', kind: 'compound', state: 'solid', form: 'powder', color: '#aa2222', value: 2, desc: 'Test.' },
    { id: 't_cat', name: 'Testkatalysator', formula: 'TK', kind: 'compound', state: 'solid', form: 'powder', color: '#222222', value: 0, desc: 'Test.' },
    { id: 't_g1', name: 'Testgas 1', formula: 'G1', kind: 'compound', state: 'gas', form: 'gas', color: '#00000000', value: 0, desc: 'Test.' },
    { id: 't_g2', name: 'Testgas 2', formula: 'G2', kind: 'compound', state: 'gas', form: 'gas', color: '#00000000', value: 0, desc: 'Test.' },
    { id: 't_foam', name: 'Testschaum', formula: 'TF', kind: 'mixture', state: 'liquid', form: 'foam', color: '#ffffff', value: 0, desc: 'Test.' },
    { id: 't_lye', name: 'Testlauge', formula: 'TL', kind: 'compound', state: 'solid', form: 'powder', color: '#ffffff', solubility: 100, value: 0, desc: 'Test.' },
    { id: 't_s1', name: 'Testvorrat', formula: 'S1', kind: 'compound', state: 'solid', form: 'powder', color: '#cccccc', solubility: 10, value: 0, stock: { price: 20, level: 1 }, desc: 'Test.' },
    { id: 't_s2', name: 'Testvorrat Stufe 2', formula: 'S2', kind: 'compound', state: 'liquid', form: 'liquid', color: '#88cc88', value: 0, stock: { price: 5, level: 2 }, desc: 'Test.' },
  );
  G.REACTIONS.push(
    { id: 't_stir', name: 'Test: Rühren', label: 'simplified', where: 'vessel', needs: { stir: true },
      inputs: [{ id: 't_a', phase: 'dissolved', n: 1 }, { id: 't_c', phase: 'liquid', n: 1 }],
      outputs: [{ id: 't_p', phase: 'solid', n: 1 }], rate: 10, bonus: 7, fx: { bubbles: 1 }, text: 'Test.', hint: null },
    { id: 't_heat', name: 'Test: Wärme', label: 'simplified', where: 'any', needs: { minTemp: 150 },
      inputs: [{ id: 't_b', phase: 'solid', n: 2 }],
      outputs: [{ id: 't_p', phase: 'solid', n: 1 }, { id: 't_g1', phase: 'gas', n: 1 }], rate: 5, text: 'Test.',
      hint: 'Testhinweis: Das braucht Hitze.' },
    { id: 't_spark', name: 'Test: Knall', label: 'simplified', where: 'chamber', needs: { spark: true },
      inputs: [{ id: 't_g1', phase: 'gas', n: 2 }, { id: 't_g2', phase: 'gas', n: 1 }],
      outputs: [{ id: 't_c', phase: 'liquid', n: 2 }], instant: true, heat: 40, bonus: 12, fx: { bang: 3, flash: 2 }, text: 'Test.' },
    { id: 't_catrx', name: 'Test: Katalysator', label: 'simplified', where: 'vessel', needs: {},
      inputs: [{ id: 't_x', phase: ['solid', 'crystal'], n: 1 }, { id: 'h2o', phase: 'liquid', n: 1 }],
      outputs: [{ id: 't_lye', phase: 'dissolved', n: 2 }], catalysts: [{ id: 't_cat', phase: 'solid' }], rate: 8, fx: { bang: 1 }, text: 'Test.' },
    { id: 't_foamrx', name: 'Test: Schaum', label: 'simplified', where: 'vessel',
      inputs: [{ id: 't_c', phase: 'liquid', n: 1 }, { id: 't_cat', phase: 'solid', n: 1 }],
      outputs: [{ id: 't_foam', phase: 'liquid', n: 8 }], rate: 20, text: 'Test.' },
    { id: 't_dry', name: 'Test: gelöstes Produkt ohne Wasser', label: 'simplified', where: 'vessel',
      inputs: [{ id: 't_x', phase: 'solid', n: 1 }, { id: 't_b', phase: 'solid', n: 1 }, { id: 't_a', phase: 'solid', n: 1 }],
      outputs: [{ id: 't_lye', phase: 'dissolved', n: 1 }], rate: 50, text: 'Test.' },
  );
  G.PRODUCTS.push(
    { id: 't_prod', name: 'Reines Testprodukt', kind: 'compound', recipe: [{ id: 't_p', phase: 'solid', minFrac: 0.9 }],
      clean: true, valuePerUnit: 1, bonus: 5, label: 'simplified', text: 'Test.' },
  );
}

/* ---- kleines Testgerüst --------------------------------------------------------- */
let passed = 0, failed = 0, skipped = 0;
const failures = [];
function test(name, fn) {
  if (GREP && !name.toLowerCase().includes(GREP)) { skipped++; return; }
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (e) {
    failed++; failures.push(name);
    const msg = e && e.message ? e.message : String(e);
    console.log('FAIL  ' + name + '\n        ' + msg.split('\n').join('\n        '));
    if (VERBOSE && e && e.stack) console.log(e.stack);
  }
}
function assert(c, msg) { if (!c) throw new Error(msg || 'Bedingung nicht erfüllt'); }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg ? msg + ': ' : ''}erwartet ${JSON.stringify(b)}, erhalten ${JSON.stringify(a)}`); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg ? msg + ': ' : ''}erwartet ${b} ± ${tol}, erhalten ${a}`); }
function deep(a, b, msg) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${msg ? msg + ': ' : ''}\n  erwartet ${y}\n  erhalten ${x}`); }
function throwsNot(fn, msg) { try { return fn(); } catch (e) { throw new Error(`${msg || 'darf nicht werfen'}: ${e && e.stack ? e.stack : e}`); } }

const EVENTS = ['contents', 'dissolved', 'reaction', 'bang', 'overflow', 'hint', 'discovery', 'money', 'sale', 'purchase', 'level',
  'crystals', 'boil', 'gas:escape', 'save', 'mode', 'item:add', 'state:load', 'world:expand'];
function capture(G) {
  const ev = {};
  for (const n of EVENTS) { ev[n] = []; G.on(n, (p) => ev[n].push(p)); }
  return ev;
}
function vessel(G, type = 'beaker100', extra = {}) {
  return Object.assign({ id: 'x' + Math.random().toString(36).slice(2, 8), type, x: 100, y: 500, rot: 0, vx: 0, vy: 0, state: 'rest', surface: 'table', contents: [], temp: 20, stir: 0, on: false }, extra);
}
/** Simuliert `seconds` Sekunden; die Uhr läuft mit. */
function run(ctx, item, seconds, env = {}, dt = 1 / 60) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) { ctx.clock.t += dt * 1000; ctx.G.chem.tick(item, dt, env); }
}
const byType = (G, type) => G.state.items.find((i) => i.type === type);
const stockOf = (G, sub) => G.state.items.find((i) => i.type === 'stock' && i.sub === sub);
const total = (G, ...items) => items.reduce((s, it) => s + G.chem.total(it), 0);

/* =================================================================================
 * 0. Kern
 * =============================================================================== */
test('Kern: clamp, lerp, Runden und deutsches Zahlenformat', () => {
  const { G } = boot();
  const u = G.u;
  eq(u.clamp(5, 0, 3), 3); eq(u.clamp(-1, 0, 3), 0); eq(u.lerp(10, 20, 0.25), 12.5);
  eq(u.r2(1.005), 1.01); eq(u.r2(0.1 + 0.2), 0.3); eq(u.r2(-0.004), -0);
  eq(u.fmt(12.5), '12,5'); eq(u.fmt(80), '80'); eq(u.fmt(1234.56, 2), '1.234,56');
  eq(u.money(13.5), '13,50 €'); eq(u.money(15), '15 €'); eq(u.money(1250), '1.250 €');
  eq(u.units(1), '1 Einheit'); eq(u.units(80), '80 Einheiten'); eq(u.units(7.5), '7,5 Einheiten');
  const r = u.rnd(2, 4); assert(r >= 2 && r < 4, 'rnd(a,b)');
  assert(u.uid('a') !== u.uid('a'), 'uid eindeutig');
  const g1 = u.rng(7), g2 = u.rng(7); eq(g1(), g2(), 'rng reproduzierbar');
});

test('Kern: Farben parsen (#hex, rgba) und mischen', () => {
  const { G } = boot();
  const u = G.u;
  deep(Array.from(u.parseColor('#fff')), [255, 255, 255, 1]);
  deep(Array.from(u.parseColor('#f5f7fb')), [245, 247, 251, 1]);
  deep(Array.from(u.parseColor('#00000000')), [0, 0, 0, 0]);
  deep(Array.from(u.parseColor('#ff000080')).map((v) => Math.round(v * 100) / 100), [255, 0, 0, 0.5]);
  deep(Array.from(u.parseColor('rgba(150,205,240,0.42)')), [150, 205, 240, 0.42]);
  deep(Array.from(u.parseColor('rgb(10, 20, 30)')), [10, 20, 30, 1]);
  deep(Array.from(u.parseColor('rgb(10 20 30 / 50%)')), [10, 20, 30, 0.5]);
  deep(Array.from(u.parseColor('transparent')), [0, 0, 0, 0]);
  eq(u.parseColor('kein-farbwert').length, 4, 'ungültige Farbe ergibt trotzdem eine Farbe');
  eq(u.mix('#000000', '#ffffff', 0.5), 'rgba(128,128,128,1)');
  eq(u.alpha('#ff0000', 0.25), 'rgba(255,0,0,0.25)');
  eq(u.css([1, 2, 3, 0.5]), 'rgba(1,2,3,0.5)');
  eq(u.lighten('#000000', 0.5), 'rgba(128,128,128,1)');
  eq(u.darken('#ffffff', 0.5), 'rgba(128,128,128,1)');
});

test('Kern: Ereignisbus – ein fehlerhafter Zuhörer stoppt den Sender nicht', () => {
  const { G, logs } = boot();
  const seen = [];
  G.on('t', () => { throw new Error('kaputt'); });
  const off = G.on('t', (p) => seen.push(p));
  throwsNot(() => G.emit('t', 1), 'emit');
  deep(seen, [1]);
  assert(logs.error.some((l) => l.includes('kaputt')), 'Fehler wird protokolliert');
  off(); G.emit('t', 2); deep(seen, [1], 'abgemeldet');
  let once = 0; G.once('o', () => once++); G.emit('o'); G.emit('o'); eq(once, 1, 'once');
  let muted = 0; G.on('m', () => muted++); G.bus.mute(() => G.emit('m')); eq(muted, 0, 'mute'); G.emit('m'); eq(muted, 1);
  // Zuhörer, der sich während des Sendens abmeldet, bringt nichts durcheinander
  let a = 0, b = 0; const offA = G.on('z', () => { a++; offA(); }); G.on('z', () => b++);
  G.emit('z'); G.emit('z'); eq(a, 1); eq(b, 2);
});

test('Kern: rr() zeichnet einen geschlossenen Pfad ohne ctx.roundRect', () => {
  const { G } = boot();
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'roundRect' ? () => { throw new Error('roundRect benutzt'); } : (...a) => calls.push([k, ...a])) });
  G.u.rr(ctx, 10, 20, 100, 50, 8);
  eq(calls[0][0], 'beginPath'); eq(calls[calls.length - 1][0], 'closePath');
  eq(calls.filter((c) => c[0] === 'arcTo').length, 4);
  calls.length = 0; G.u.rr(ctx, 0, 0, 10, 10, 0); eq(calls.filter((c) => c[0] === 'arcTo').length, 0, 'Radius 0');
  calls.length = 0; G.u.rr(ctx, 0, 0, 10, 4, 50); assert(calls.filter((c) => c[0] === 'arcTo').every((c) => c[5] <= 2), 'Radius wird begrenzt');
  calls.length = 0; G.u.rr(ctx, 0, 0, 20, 20, [4, 0, 4, 0]); eq(calls.filter((c) => c[0] === 'arcTo').length, 2, 'Einzelradien');
});

test('Kern: Base64 mit Umlauten hin und zurück', () => {
  const { G } = boot();
  const s = '{"name":"Rührstab – ∞ € Größe 😀"}';
  eq(G.u.b64decode(G.u.b64encode(s)), s);
  eq(G.u.b64encode('Mann'), Buffer.from('Mann').toString('base64'));
  eq(G.u.b64encode('ä€'), Buffer.from('ä€').toString('base64'));
  eq(G.u.b64decode('***'), null);
});

test('Kern: G.dev wird zusammengeführt statt überschrieben', () => {
  const { G } = boot();
  assert(typeof G.dev.selfTest === 'function', 'selfTest vorhanden');
  G.dev = { ff: () => 1 };
  assert(typeof G.dev.selfTest === 'function' && typeof G.dev.ff === 'function', 'beides vorhanden');
});

/* =================================================================================
 * 1. Daten
 * =============================================================================== */
test('Daten: 118 Elemente stimmen mit tools/elements-canonical.json überein', () => {
  const { G } = boot();
  const canon = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'elements-canonical.json'), 'utf8'));
  eq(G.ELEMENTS.length, 118);
  eq(canon.length, 118);
  for (let i = 0; i < 118; i++) {
    const e = G.ELEMENTS[i], c = canon[i];
    assert(e.z === c.z && e.sym === c.sym && e.name === c.name, `Element ${i + 1}: ${e.z}/${e.sym}/${e.name} statt ${c.z}/${c.sym}/${c.name}`);
    assert(G.SUB[e.sym] && G.SUB[e.sym].kind === 'element', `${e.sym} ist kein Stoff`);
  }
});

test('Daten: Selbstprüfung beim Start meldet mit den aktuellen Datendateien keinen Fehler', () => {
  const { G, logs } = boot();
  assert(G.selfcheck.ran, 'Prüfung lief');
  eq(G.selfcheck.counts.elements, 118);
  assert(G.selfcheck.counts.elementsOk, 'Elementprüfung');
  deep(G.selfcheck.errors, [], 'Datenfehler');
  deep(logs.error, [], 'console.error beim Start');
  assert(logs.log.some((l) => l.includes('Selbstprüfung') && l.includes('118 Elemente')), 'Zusammenfassung in der Konsole');
});

test('Daten: Selbstprüfung findet kaputte Daten – klare Fehlerzeilen, kein Absturz', () => {
  const ctx = throwsNot(() => boot({
    afterElements: (G) => { G.ELEMENTS[4].sym = 'H'; G.ELEMENTS[9].name = ''; G.ELEMENTS[20].z = 20; G.ELEMENTS.pop(); },
    inject: (G) => {
      G.SUBSTANCE_DEFS.push({ id: 'nacl', name: 'Doppelt', kind: 'compound', state: 'solid', color: '#fff', value: 0 });
      G.SUBSTANCE_DEFS.push({ id: 'bad_state', name: 'Plasma', kind: 'compound', state: 'plasma', color: '#fff', value: 0 });
      G.SUBSTANCE_DEFS.push({ id: 'money_loop', name: 'Geldmaschine', kind: 'compound', state: 'solid', color: '#fff', value: 3, stock: { price: 0, level: 1 } });
      G.REACTIONS.push({ id: 'bad1', name: 'x', label: 'known', where: 'vessel', inputs: [{ id: 'gibtsnicht', phase: 'solid', n: 1 }], outputs: [{ id: 'h2o', phase: 'liquid', n: 1 }], rate: 1, text: 'x' });
      G.REACTIONS.push({ id: 'bad2', name: 'x', label: 'echt', where: 'mond', needs: { licht: true }, inputs: [{ id: 'h2o', phase: 'plasma', n: 1 }], outputs: [{ id: 'nacl', phase: 'fest', n: 0 }], rate: 0, text: 'x' });
      G.REACTIONS.push({ id: 'bad2', name: 'doppelt', label: 'known', inputs: [{ id: 'h2o', phase: 'liquid' }], outputs: [], rate: 1, text: 'x' });
      G.REACTIONS.push(null);
      G.PRODUCTS.push({ id: 'badp', name: 'x', recipe: [{ id: 'nix', phase: 'liquid', minFrac: 0.8 }, { id: 'h2o', phase: 'dampf', minFrac: 0.7 }], valuePerUnit: -1, label: 'known', text: 'x' });
      G.SHOP = [{ id: 'bad_shop', name: 'Geist', desc: 'x', price: 5, level: 1, max: 1, gives: { item: 'gibtsnicht' } },
        { id: 'bad_shop2', name: 'Nichts', desc: 'x', price: -5, level: 9, gives: {} }];
    },
  }), 'Start mit kaputten Daten');
  const { G, logs } = ctx;
  const all = logs.error.join('\n');
  eq(G.selfcheck.ok, false);
  for (const needle of ['erwartet 118 Einträge, gefunden 117', 'Symbol "H" kommt doppelt vor', 'Name fehlt', 'Ordnungszahl 20 kommt doppelt vor',
    'Ordnungszahl 21 fehlt', 'Ordnungszahl 118 fehlt', 'Stoff "nacl": Kennung kommt doppelt vor', 'ungültiger Aggregatzustand "plasma"', 'unendlich Geld',
    'unbekannter Eingangsstoff "gibtsnicht"', 'Kennzeichnung muss known', 'unbekannter Ort "mond"', 'unbekannte Bedingung "licht"',
    'ungültige Phase "plasma"', 'ungültige Phase "fest"', 'Vorgang "bad2": Kennung kommt doppelt vor', 'unbekannter Stoff "nix" im Rezept',
    'ungültige Phase "dampf"', 'mehr als 100 %', 'unbekannter Gegenstand "gibtsnicht"', 'gives braucht genau eines']) {
    assert(all.includes(needle), `Fehlerzeile fehlt: ${needle}`);
  }
  // Das Spiel läuft trotzdem: Spielstand da, Chemie rechnet, kaputte Vorgänge werden ignoriert, kaputte Laden-Einträge nicht angeboten.
  assert(G.state && G.state.items.length >= 5, 'Spielstand vorhanden');
  const b = byType(G, 'beaker100');
  eq(G.chem.add(b, 'h2o', 50), 50);
  throwsNot(() => run(ctx, b, 1, { stirring: 1 }), 'Tick mit kaputten Daten');
  eq(G.chem.amount(b, 'h2o'), 50);
  const offered = G.economy.catalog().map((e) => e.id);
  assert(offered.includes('buy_beaker2') && !offered.some((id) => id.startsWith('bad_')), 'kaputte Laden-Einträge werden nicht angeboten: ' + offered.join(','));
  eq(G.economy.buy('bad_shop').ok, false);
  const st = throwsNot(() => G.dev.selfTest(), 'selfTest mit kaputten Daten');
  eq(st.ok, false, 'selfTest meldet die Datenfehler');
});

test('Daten: Gefäße, Werkzeuge, Magnetrührer und Einbauten mit vollständiger Geometrie', () => {
  const { G } = boot();
  const T = G.ITEM_TYPES;
  const caps = { beaker100: 100, beaker250: 250, flask150: 150, dish60: 60, jar200: 200 };
  for (const [id, cap] of Object.entries(caps)) {
    const t = T[id];
    assert(t, id + ' fehlt'); eq(t.kind, 'vessel'); eq(t.capacity, cap); eq(t.open, true); eq(t.pourable, true);
    assert(t.w > 0 && t.h > 0 && t.innerW > 0 && t.innerH > 0 && typeof t.innerBottom === 'number', id + ': Maße');
    assert(t.mouth.x0 < t.mouth.x1 && t.mouth.y === -t.h, id + ': Öffnung');
    assert(Array.isArray(t.profile) && t.profile.length >= 2 && t.profile[0][0] === 0 && t.profile[t.profile.length - 1][0] === 1, id + ': Profil');
    assert(t.innerW <= t.w && t.innerH - t.innerBottom <= t.h + 0.01, id + ': Innenraum passt ins Gefäß');
  }
  deep(T.beaker100.mouth, { x0: -28, x1: 28, y: -84 }); deep(T.beaker100.profile, [[0, 0.86], [0.06, 1], [1, 1]]);
  eq(T.beaker100.innerW, 56); eq(T.beaker100.innerH, 76); eq(T.beaker100.innerBottom, -4); eq(T.beaker100.name, 'Becherglas');
  eq(T.stock.kind, 'stock'); eq(T.stock.infinite, true); eq(T.sample.kind, 'sample'); eq(T.sample.capacity, 20);
  for (const v of ['wash', 'jar', 'bottle', 'gas']) assert(T.stock.variants[v] && T.stock.variants[v].profile, 'Vorrat-Variante ' + v);
  for (const v of ['vial', 'gasflask']) assert(T.sample.variants[v], 'Proben-Variante ' + v);
  for (const id of ['rod', 'spoon']) { eq(T[id].kind, 'tool'); eq(T[id].dock, true); }
  eq(T.rod.name, 'Glasstab'); eq(T.spoon.name, 'Löffel');
  eq(T.stirrer.kind, 'machine'); eq(T.stirrer.name, 'Magnetrührer'); assert(T.stirrer.top && T.stirrer.top.x0 < T.stirrer.top.x1, 'Stellfläche');
  eq(T.crate.kind, 'fixture'); eq(T.bin.kind, 'fixture');
  for (const id in T) eq(T[id].id, id, 'id passt zum Schlüssel');
  // Helfer
  eq(G.itemKit.variant({ type: 'stock', sub: 'h2o' }), 'wash');
  eq(G.itemKit.variant({ type: 'stock', sub: 'nacl' }), 'jar');
  eq(G.itemKit.name({ type: 'stock', sub: 'h2o' }), 'Vorrat: Wasser');
  eq(G.itemKit.name({ type: 'sample', el: 'Na' }), 'Probe: Natrium');
  eq(G.itemKit.geom({ type: 'stock', sub: 'h2o' }).variant, 'wash');
  eq(G.itemKit.levelT(T.beaker100, 0), 0); near(G.itemKit.levelT(T.beaker100, 1), T.beaker100.fullT, 1e-9);
  const half = G.itemKit.levelT(T.flask150, 0.5);
  assert(half > 0 && half < T.flask150.fullT * 0.5, 'Kolben: halbe Menge steht unterhalb der halben Höhe (unten breiter)');
});

test('Daten: Laden v1 und Stufen laut Vorgabe', () => {
  const { G } = boot({ inject: injectTestData });
  const shop = Object.fromEntries(G.SHOP.map((e) => [e.id, e]));
  const expect = { buy_beaker2: ['Zweites Becherglas', 15, 1, { item: 'beaker100' }], buy_beaker250: ['Großes Becherglas', 45, 1, { item: 'beaker250' }],
    buy_jar200: ['Vorratsglas', 25, 1, { item: 'jar200' }], buy_flask2: ['Zweiter Erlenmeyerkolben', 30, 1, { item: 'flask150' }],
    up_rod2: ['Rührstab mit Flügel', 35, 1, { upgrade: 'rod2' }], buy_stirrer: ['Magnetrührer', 80, 2, { item: 'stirrer' }],
    expand_lab: ['Längere Werkbank', 150, 2, { expand: 1 }] };
  for (const [id, [name, price, level, gives]] of Object.entries(expect)) {
    assert(shop[id], id + ' fehlt'); eq(shop[id].name, name); eq(shop[id].price, price); eq(shop[id].level, level); deep(shop[id].gives, gives);
    assert(shop[id].desc && shop[id].desc.length > 10, id + ': Beschreibung');
  }
  eq(shop.expand_lab.max, 2);
  // Vorräte werden aus den Stoffdaten erzeugt
  for (const d of G.SUBSTANCE_DEFS) {
    if (!d.stock) continue;
    const free = !(d.stock.price > 0) && (d.stock.level || 1) <= 1, e = shop['stock_' + d.id];
    if (free) assert(!e, d.id + ': Gratis-Vorrat steht nicht im Laden');
    else { assert(e, 'Vorrat fehlt im Laden: ' + d.id); eq(e.name, 'Vorrat: ' + d.name); eq(e.price, d.stock.price); eq(e.level, d.stock.level || 1); deep(e.gives, { stock: d.id }); }
  }
  assert(shop.stock_t_s1 && shop.stock_t_s2 && shop.stock_t_s2.level === 2, 'synthetische Vorräte');
  assert(!shop.stock_h2o && !shop.stock_nacl, 'Wasser/Salz nicht im Laden');
  const n = G.SHOP.length; G.refreshShop(); G.refreshShop(); eq(G.SHOP.length, n, 'refreshShop ist wiederholbar');
  G.SHOP.push({ id: 'later', name: 'Später', desc: 'Angehängt von einem anderen Modul.', price: 1, level: 1, max: 1, gives: { upgrade: 'later' } });
  G.refreshShop(); assert(G.SHOP.some((e) => e.id === 'later'), 'fremde Einträge bleiben');
  deep(G.LEVELS, [{ n: 1, name: 'Kellerlabor', at: 0 }, { n: 2, name: 'Hobbylabor', at: 60 }, { n: 3, name: 'Werkstatt', at: 250 },
    { n: 4, name: 'Forschungslabor', at: 800 }, { n: 5, name: 'Chemiefirma', at: 2500 }]);
});

/* =================================================================================
 * 2. Spielstand
 * =============================================================================== */
test('Spielstand: neues Tycoon-Spiel – Startausstattung', () => {
  const { G } = boot();
  const s = G.state;
  eq(s.v, 1); eq(s.mode, 'tycoon'); eq(s.money, 0); eq(s.totalEarned, 0); eq(s.level, 1); eq(s.world.w, 640); eq(s.cam.x, 0);
  for (const t of ['beaker100', 'dish60', 'flask150']) {
    const it = byType(G, t);
    assert(it, t + ' fehlt'); eq(it.surface, 'table'); eq(it.y, G.TABLE_Y); eq(it.state, 'rest'); deep(it.contents, []); eq(it.temp, 20);
  }
  for (const sub of ['h2o', 'nacl']) {
    const it = stockOf(G, sub);
    assert(it, 'Vorrat ' + sub + ' fehlt'); eq(it.surface, 'shelf'); eq(it.y, G.SHELF_Y); eq(s.owned.stock[sub], true);
    assert(G.chem.isInfinite(it), 'unerschöpflich');
  }
  deep(s.owned.tools, { rod: true, spoon: true });
  deep(s.owned.upgrades, {}); deep(s.owned.shop, {});
  deep(Object.keys(s.discoveries).sort(), ['elements', 'products', 'reactions', 'substances']);
  deep(s.tutorial, { step: 0, done: false, off: false });
  deep(s.settings, { sfx: 0.8, ambience: false, mute: false, haptics: true, rawSale: false });
  const xs = s.items.filter((i) => i.surface === 'table').map((i) => i.x).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert(xs[i] - xs[i - 1] > 60, 'Gefäße überlappen nicht');
  eq(new Set(s.items.map((i) => i.id)).size, s.items.length, 'Kennungen eindeutig');
  assert(s.items.every((i) => i.x >= 20 && i.x <= s.world.w - 20), 'innerhalb der Welt');
});

test('Spielstand: Kreativmodus – gleiche Ausstattung, alles gratis, Geld bleibt eine vernünftige Zahl', () => {
  const { G } = boot({ storage: new FakeStorage({ 'elements.v1.meta': JSON.stringify({ v: 1, lastMode: 'creative', settings: { sfx: 0.3, mute: true } }) }), inject: injectTestData });
  const s = G.state;
  eq(s.mode, 'creative'); assert(Number.isFinite(s.money) && s.money >= 1000 && s.money < 1e9, 'Geld endlich');
  eq(s.level, 5); eq(s.settings.sfx, 0.3); eq(s.settings.mute, true); eq(s.tutorial.off, true);
  for (const t of ['beaker100', 'dish60', 'flask150']) assert(byType(G, t), t);
  assert(stockOf(G, 'h2o') && stockOf(G, 'nacl'), 'Vorräte');
  eq(G.economy.moneyText(), '∞');
  for (const e of G.SHOP) eq(G.economy.price(e.id), 0, 'Preis im Kreativmodus');
  eq(G.economy.canBuy('buy_stirrer').ok, true, 'Stufe spielt keine Rolle');
  const m = s.money;
  const r = G.economy.buy('buy_stirrer');
  eq(r.ok, true); eq(r.item.type, 'stirrer'); eq(s.money, m, 'Geld unverändert');
  eq(G.economy.levelInfo().progress, 1);
});

test('Spielstand: Speichern → Neustart → Laden ergibt denselben Stand', () => {
  const storage = new FakeStorage();
  const a = boot({ storage, inject: injectTestData });
  const G = a.G, b = byType(G, 'beaker100');
  G.chem.transfer(stockOf(G, 'h2o'), b, 80); G.chem.transfer(stockOf(G, 'nacl'), b, 10);
  run(a, b, 0.4, { stirring: 1 });
  b.temp = 43.21; b.x = 250.337;
  G.economy.addMoney(77.777, 'test'); G.discover('elements', 'Na');
  G.state.owned.upgrades.rod2 = true; G.state.cam.x = 33.333; G.state.tutorial.step = 3;
  G.state.settings.sfx = 0.5; G.state.settings.reducedMotion = true;       // Zusatzfeld eines anderen Moduls
  b.closed = true; G.state.stats = { pours: 4 };                          // Zusatzfelder eines anderen Moduls
  eq(G.save.now(), true);
  assert(storage.map.has('elements.v1.tycoon') && storage.map.has('elements.v1.meta'), 'Schlüssel geschrieben');
  assert(!storage.map.has('elements.v1.creative'), 'anderer Modus unberührt');
  const packed = G.save.pack(G.state);
  const c = boot({ storage, inject: injectTestData });
  deep(c.G.save.pack(c.G.state), packed, 'geladener Stand = gespeicherter Stand');
  const b2 = byType(c.G, 'beaker100');
  near(c.G.chem.amount(b2, 'h2o'), 80, 1e-9); near(c.G.chem.amount(b2, 'nacl'), 10, 0.011);
  eq(b2.temp, 43.2); eq(b2.x, 250.34); eq(b2.closed, true);
  eq(c.G.state.money, 78.78); eq(c.G.state.totalEarned, 78.78); eq(c.G.state.level, 2);
  eq(c.G.state.owned.upgrades.rod2, true); eq(c.G.state.tutorial.step, 3); eq(c.G.state.cam.x, 33.33);
  assert(c.G.state.discoveries.elements.Na > 0, 'Entdeckung');
  eq(c.G.state.settings.sfx, 0.5); eq(c.G.state.settings.reducedMotion, true); deep(c.G.state.stats, { pours: 4 });
  deep(c.logs.warn.filter((l) => l.includes('Spielstand')), [], 'keine Warnungen beim Laden eines sauberen Stands');
  // Speichern → Laden → Speichern ist identisch
  eq(c.G.save.serialize(c.G.save.parse(c.G.save.serialize(), 'tycoon')), c.G.save.serialize());
});

test('Spielstand: Mengen werden auf 0,01 gerundet, Reste < 0,01 entfernt, flüchtige Felder nicht gespeichert', () => {
  const { G } = boot();
  const b = byType(G, 'beaker100');
  b.contents = [{ id: 'h2o', amount: 33.33333, phase: 'liquid' }, { id: 'nacl', amount: 0.004, phase: 'solid' }, { id: 'nacl', amount: 1.006, phase: 'dissolved' }];
  b._cache = { big: true }; b.stir = 0.7; b.vx = 12;
  const p = G.save.pack(G.state).items.find((i) => i.id === b.id);
  deep(p.contents, [{ id: 'h2o', amount: 33.33, phase: 'liquid' }, { id: 'nacl', amount: 1.01, phase: 'dissolved' }]);
  assert(!('_cache' in p), 'flüchtiges Feld'); eq(p.stir, 0); eq(p.vx, 0);
  eq(b.contents[0].amount, 33.33333, 'lebender Stand bleibt unverändert');
  // Rundung darf die Kapazität nicht überschreiten
  const d = byType(G, 'dish60');
  d.contents = [{ id: 'h2o', amount: 19.996, phase: 'liquid' }, { id: 'nacl', amount: 19.996, phase: 'dissolved' }, { id: 'nacl', amount: 20.008, phase: 'solid' }];
  const pd = G.save.pack(G.state).items.find((i) => i.id === d.id);
  assert(pd.contents.reduce((s, e) => s + e.amount, 0) <= 60 + 1e-9, 'Summe nach dem Runden <= Kapazität');
});

test('Spielstand: getragene / fallende Gegenstände werden als abgestellt gespeichert', () => {
  const { G } = boot();
  const b = byType(G, 'beaker100');
  Object.assign(b, { state: 'held', y: 321, rot: 0.6, vx: 80, vy: -20, surface: 'table' });
  const f = byType(G, 'flask150');
  Object.assign(f, { state: 'fall', y: 400, surface: null });
  G.state.items.push({ id: 'i99', type: 'rod', x: 100, y: 300, state: 'held', contents: [] });
  const p = G.save.pack(G.state);
  const pb = p.items.find((i) => i.id === b.id), pf = p.items.find((i) => i.id === f.id);
  eq(pb.state, 'rest'); eq(pb.y, G.TABLE_Y); eq(pb.rot, 0); eq(pb.vx, 0); eq(pb.vy, 0);
  eq(pf.state, 'rest'); eq(pf.surface, 'table'); eq(pf.y, G.TABLE_Y);
  assert(!p.items.some((i) => i.type === 'rod'), 'getragenes Werkzeug wird nicht als Gegenstand gespeichert');
  eq(b.state, 'held', 'lebender Gegenstand bleibt getragen');
});

test('Spielstand: Lader verwirft unbekannte Typen und Stoffe mit Warnung, begrenzt Mengen und Kapazität', () => {
  const slot = { v: 1, mode: 'tycoon', money: -50, totalEarned: 'viel', level: 99, world: { w: 99999 }, cam: { x: -5 }, nextId: 2,
    items: [
      { id: 'i1', type: 'beaker100', x: 100, y: 500, state: 'rest', surface: 'table', temp: 9999,
        contents: [{ id: 'h2o', amount: 50, phase: 'liquid' }, { id: 'unobtainium', amount: 5, phase: 'solid' }, { id: 'nacl', amount: -3, phase: 'solid' },
          { id: 'nacl', amount: 'abc', phase: 'solid' }, { id: 'nacl', amount: 2, phase: 'plasma' }, { id: 'nacl', amount: 3, phase: 'solid' }, null, 7] },
      { id: 'i1', type: 'dish60', x: -500, y: 'oben', contents: [{ id: 'h2o', amount: 500, phase: 'liquid' }] },
      { id: 'i3', type: 'warpdrive', x: 1, y: 1, contents: [] },
      { id: 'i4', type: 'sample', el: 'Xx', x: 1, y: 1, contents: [] },
      { id: 'i5', type: 'stock', sub: 'gibtsnicht', x: 1, y: 1 },
      { id: 'i6', type: 'flask150', x: 300, y: 468, surface: 'machine:i77', contents: [] },
      'kaputt', null,
    ],
    owned: { stock: { h2o: true, quatsch: true }, upgrades: { rod2: true, aus: false }, shop: { buy_beaker2: 1, x: -3, y: 'a' }, tools: {} },
    discoveries: { substances: { h2o: 5, phlogiston: 7 }, elements: { Na: 1, Zz: 2 }, reactions: { nix: 3 }, products: { salzloesung: 4, nix: 1 } },
    decals: 'kaputt', orders: [1, { id: 'o1' }], tutorial: { step: -4, done: 'ja', off: true } };
  const storage = new FakeStorage({ 'elements.v1.tycoon': JSON.stringify(slot) });
  const { G, logs } = throwsNot(() => boot({ storage }), 'Laden eines kaputten Stands');
  const s = G.state, w = logs.warn.join('\n');
  eq(s.money, 0); eq(s.totalEarned, 0); eq(s.level, 1); eq(s.world.w, 640 + 8 * 320); eq(s.cam.x, 0);
  const b = s.items.find((i) => i.type === 'beaker100');
  deep(b.contents, [{ id: 'h2o', amount: 50, phase: 'liquid' }, { id: 'nacl', amount: 5, phase: 'solid' }], 'Inhalt bereinigt (ungültige Phase → Standardphase, zusammengefasst)');
  eq(b.temp, 1500);
  const d = s.items.find((i) => i.type === 'dish60');
  deep(d.contents, [{ id: 'h2o', amount: 60, phase: 'liquid' }], 'Kapazität durchgesetzt');
  eq(d.x, 20); eq(d.y, G.TABLE_Y); assert(d.id !== 'i1', 'doppelte Kennung neu vergeben');
  assert(!s.items.some((i) => i.type === 'warpdrive' || i.el === 'Xx' || i.sub === 'gibtsnicht'), 'Unbekanntes entfernt');
  const f = s.items.find((i) => i.type === 'flask150');
  eq(f.surface, 'table'); eq(f.y, G.TABLE_Y);
  for (const needle of ['unbekannter Stoff "unobtainium"', 'unbekanntem Typ "warpdrive"', 'unbekanntem Element "Xx"', 'unbekanntem Stoff "gibtsnicht"', 'überstieg die Kapazität', 'phlogiston']) {
    assert(w.includes(needle), 'Warnung fehlt: ' + needle);
  }
  deep(s.owned.stock, { h2o: true, nacl: true }); deep(s.owned.upgrades, { rod2: true }); deep(s.owned.shop, { buy_beaker2: 1 });
  deep(s.owned.tools, { rod: true, spoon: true });
  deep(Object.keys(s.discoveries.substances), ['h2o']); deep(Object.keys(s.discoveries.elements), ['Na']);
  deep(s.discoveries.reactions, {}); deep(Object.keys(s.discoveries.products), ['salzloesung']);
  deep(s.decals, []); deep(s.orders, [{ id: 'o1' }]); deep(s.tutorial, { step: 0, done: false, off: true });
  assert(stockOf(G, 'h2o') && stockOf(G, 'nacl'), 'Wasser und Salz stehen wieder im Regal');
  eq(new Set(s.items.map((i) => i.id)).size, s.items.length, 'Kennungen eindeutig');
  deep(logs.error, [], 'keine Fehler');
  eq(G.dev.selfTest().ok, true, 'Regeln gelten nach dem Bereinigen');
});

test('Spielstand: unlesbarer Speicherplatz → neues Spiel, alte Fassung bleibt als Kopie', () => {
  for (const junk of ['{nicht json', '"text"', '{"v":2,"items":[]}', 'null', '[]']) {
    const storage = new FakeStorage({ 'elements.v1.tycoon': junk });
    const { G } = throwsNot(() => boot({ storage }), 'Laden von ' + junk);
    eq(G.state.mode, 'tycoon'); assert(byType(G, 'beaker100'), 'neues Spiel');
    eq(storage.map.get('elements.v1.tycoon.bad'), junk, 'Kopie der alten Fassung');
  }
});

test('Spielstand: ohne Wasser/Salz/Gefäß gespeichert → Grundausstattung wird wiederhergestellt', () => {
  const a = boot();
  const slot = a.G.save.pack(a.G.state);
  slot.items = []; slot.owned.stock = {}; slot.owned.tools = {};
  const { G, logs } = boot({ storage: new FakeStorage({ 'elements.v1.tycoon': JSON.stringify(slot) }) });
  assert(stockOf(G, 'h2o') && stockOf(G, 'nacl'), 'Vorräte'); assert(G.state.items.some((i) => G.ITEM_TYPES[i.type].kind === 'vessel'), 'ein Gefäß');
  deep(G.state.owned.tools, { rod: true, spoon: true });
  assert(logs.warn.some((l) => l.includes('wieder ins Regal')), 'Warnung');
});

test('Spielstand: Speicher nicht verfügbar → Spiel läuft, available = false, Moduswechsel behält Fortschritt', () => {
  for (const storage of ['none', new FakeStorage({}, 'throw')]) {
    const ctx = throwsNot(() => boot({ storage }), 'Start ohne Speicher');
    const { G, logs } = ctx;
    eq(G.save.available, false);
    assert(G.state && byType(G, 'beaker100'), 'Spiel läuft');
    eq(G.save.now(), false, 'now() meldet: nicht dauerhaft gespeichert');
    G.economy.addMoney(42, 'test');
    G.chem.add(byType(G, 'beaker100'), 'h2o', 30);
    eq(G.save.switchMode('creative'), true); eq(G.state.mode, 'creative'); assert(G.state.money > 1000);
    eq(G.save.switchMode('tycoon'), true); eq(G.state.money, 42, 'Fortschritt im Arbeitsspeicher erhalten');
    eq(G.chem.amount(byType(G, 'beaker100'), 'h2o'), 30);
    const text = G.save.export(); assert(text.startsWith('ELEMENTS1:'), 'Export geht');
    eq(G.save.import(text).ok, true, 'Import geht');
    eq(G.save.reset(), true); eq(G.state.money, 0);
    deep(logs.error, [], 'keine Fehler');
  }
});

test('Spielstand: Speicher fällt mitten im Spiel aus (Quota) → ein Hinweis, kein Absturz', () => {
  const storage = new FakeStorage();
  const { G, logs } = boot({ storage });
  const ev = capture(G);
  eq(G.save.available, true); eq(G.save.now(), true);
  storage.mode = 'quota';
  eq(throwsNot(() => G.save.now(), 'now bei vollem Speicher'), false);
  eq(G.save.available, false);
  G.save.now(); G.save.now();
  eq(ev.hint.length, 1, 'genau ein Hinweis'); eq(ev.hint[0].kind, 'warn');
  deep(logs.error, []);
});

test('Spielstand: Moduswechsel nutzt getrennte Plätze und verliert nichts', () => {
  const storage = new FakeStorage();
  const { G } = boot({ storage });
  const ev = capture(G), ref = G.state, settings = G.state.settings;
  G.economy.addMoney(50, 'test'); G.chem.add(byType(G, 'beaker100'), 'h2o', 40);
  eq(G.save.switchMode('unsinn'), false);
  eq(G.save.switchMode('creative'), true);
  eq(G.state, ref, 'G.state bleibt dasselbe Objekt'); eq(G.state.settings, settings, 'Einstellungen bleiben dasselbe Objekt');
  eq(G.state.mode, 'creative'); eq(G.chem.amount(byType(G, 'beaker100'), 'h2o'), 0, 'eigenes Labor im Kreativmodus');
  G.chem.add(byType(G, 'flask150'), 'h2o', 11);
  deep(ev.mode.map((m) => m.mode), ['creative']);
  assert(storage.map.has('elements.v1.tycoon') && storage.map.has('elements.v1.creative'), 'beide Plätze');
  eq(JSON.parse(storage.map.get('elements.v1.meta')).lastMode, 'creative');
  eq(G.save.switchMode('tycoon'), true);
  eq(G.state.money, 50); eq(G.chem.amount(byType(G, 'beaker100'), 'h2o'), 40);
  G.save.switchMode('creative'); eq(G.chem.amount(byType(G, 'flask150'), 'h2o'), 11, 'Kreativ-Labor erhalten');
  // Neustart landet im zuletzt gespielten Modus
  eq(boot({ storage }).G.state.mode, 'creative');
});

test('Spielstand: reset() löscht nur den gewünschten Platz, Einstellungen bleiben', () => {
  const storage = new FakeStorage();
  const { G } = boot({ storage });
  G.economy.addMoney(50, 'test'); G.state.settings.mute = true;
  G.save.switchMode('creative'); G.chem.add(byType(G, 'beaker100'), 'h2o', 20); G.save.switchMode('tycoon');
  const ref = G.state;
  eq(G.save.reset(), true);
  eq(G.state, ref); eq(G.state.money, 0); eq(G.state.settings.mute, true); eq(G.state.mode, 'tycoon');
  G.save.switchMode('creative'); eq(G.chem.amount(byType(G, 'beaker100'), 'h2o'), 20, 'anderer Modus unberührt');
  G.save.switchMode('tycoon'); G.economy.addMoney(5, 'test');
  G.save.reset('creative'); eq(G.state.money, 5, 'aktueller Modus unberührt');
  G.save.switchMode('creative'); eq(G.chem.amount(byType(G, 'beaker100'), 'h2o'), 0, 'Kreativ zurückgesetzt');
  G.save.reset('all'); eq(G.state.mode, 'creative');
  G.save.switchMode('tycoon'); eq(G.state.money, 0, 'alles gelöscht');
});

test('Spielstand: Export/Import hin und zurück, Müll wird mit deutscher Meldung abgelehnt', () => {
  const a = boot();
  a.G.economy.addMoney(123.45, 'test'); a.G.chem.add(byType(a.G, 'beaker100'), 'h2o', 64);
  a.G.save.switchMode('creative'); a.G.chem.add(byType(a.G, 'dish60'), 'nacl', 7); a.G.save.switchMode('tycoon');
  const text = a.G.save.export();
  assert(/^ELEMENTS1:[A-Za-z0-9+\/=]+$/.test(text), 'kopierbarer Text');
  const b = boot();
  const before = b.G.save.serialize();
  for (const junk of ['', '   ', 'hallo', '{"app":"anders"}', 'ELEMENTS1:%%%%', 'ELEMENTS1:' + b.G.u.b64encode('{"app":"elements","v":7,"slots":{}}'),
    'ELEMENTS1:' + b.G.u.b64encode('{"app":"elements","v":1,"slots":{}}'), 'ELEMENTS1:' + b.G.u.b64encode('{"app":"elements","v":1,"slots":{"tycoon":{"v":3}}}'), 12, null]) {
    const r = throwsNot(() => b.G.save.import(junk), 'Import von Müll');
    eq(r.ok, false); assert(typeof r.error === 'string' && r.error.length > 5, 'Meldung');
  }
  eq(b.G.save.serialize(), before, 'abgelehnter Import ändert nichts');
  const r = b.G.save.import('  ' + text + '\n');
  eq(r.ok, true); eq(b.G.state.mode, 'tycoon'); eq(b.G.state.money, 123.45);
  eq(b.G.chem.amount(byType(b.G, 'beaker100'), 'h2o'), 64);
  b.G.save.switchMode('creative'); eq(b.G.chem.amount(byType(b.G, 'dish60'), 'nacl'), 7, 'auch der andere Modus wurde übernommen');
});

test('Spielstand: automatisches Speichern – höchstens alle 4 s, nur wenn nötig, und beim Verbergen der Seite', () => {
  const storage = new FakeStorage();
  const ctx = boot({ storage });
  const { G, clock, timers, docHandlers, winHandlers, sandbox } = ctx;
  assert(timers.length === 1 && timers[0].ms <= 1000, 'Zeitgeber eingerichtet');
  assert(docHandlers.visibilitychange && winHandlers.pagehide, 'Seiten-Ereignisse abonniert');
  const tickTimer = () => timers[0].fn();
  G.save.now(); const w0 = storage.writes;
  clock.t += 10000; tickTimer(); eq(storage.writes, w0, 'ohne Änderung kein Schreiben');
  G.chem.add(byType(G, 'beaker100'), 'h2o', 10);
  assert(G.save.dirty, 'Änderung vorgemerkt');
  tickTimer(); const w1 = storage.writes; assert(w1 > w0, 'gespeichert'); eq(G.save.dirty, false);
  G.chem.add(byType(G, 'beaker100'), 'h2o', 10);
  clock.t += 1000; tickTimer(); eq(storage.writes, w1, 'innerhalb von 4 s kein zweites Mal');
  clock.t += 3100; tickTimer(); assert(storage.writes > w1, 'nach 4 s wieder');
  const w2 = storage.writes;
  G.economy.addMoney(1, 'test'); sandbox.document.visibilityState = 'hidden'; docHandlers.visibilitychange[0]();
  assert(storage.writes > w2, 'beim Verbergen gespeichert');
  const w3 = storage.writes;
  G.economy.addMoney(1, 'test'); winHandlers.pagehide[0](); assert(storage.writes > w3, 'bei pagehide gespeichert');
  eq(JSON.parse(storage.map.get('elements.v1.tycoon')).money, 2);
});

/* =================================================================================
 * 3. Chemie – Grundoperationen
 * =============================================================================== */
test('Chemie: add – Standardphase, Zusammenfassen, Begrenzung auf freien Platz', () => {
  const { G } = boot({ inject: injectTestData });
  const c = G.chem, b = vessel(G);
  eq(c.cap(b), 100); eq(c.fill(b), 0); eq(c.free(b), 100); eq(c.isEmpty(b), true);
  eq(c.add(b, 'h2o', 30), 30); eq(c.add(b, 'h2o', 20), 20);
  deep(b.contents, [{ id: 'h2o', amount: 50, phase: 'liquid' }]);
  eq(c.add(b, 'nacl', 10), 10); eq(b.contents[1].phase, 'solid');
  eq(c.add(b, 'nacl', 5, 'dissolved'), 5); eq(b.contents.length, 3);
  eq(c.add(b, 'h2o', 500), 35, 'nur was passt'); eq(c.fill(b), 100); eq(c.free(b), 0);
  eq(c.add(b, 'h2o', 1), 0, 'voll');
  eq(c.add(b, 'h2o', -5), 0); eq(c.add(b, 'h2o', NaN), 0); eq(c.add(b, 'gibtsnicht', 5), 0); eq(c.add(null, 'h2o', 5), 0);
  eq(c.amount(b, 'nacl'), 15); eq(c.amount(b, 'nacl', 'solid'), 10); eq(c.amount(b, 'nacl', ['solid', 'dissolved']), 15); eq(c.amount(b, 'nacl', 'plasma'), 0);
  const e = vessel(G, 'dish60'); eq(c.add(e, 'h2o', Infinity), 60, 'Infinity füllt bis zum Rand');
  // Gas zählt nicht zur Füllung, hat aber ein eigenes Limit
  const g = vessel(G); eq(c.add(g, 't_g1', 150), 100); eq(c.fill(g), 0); eq(c.gasFill(g), 100); eq(c.free(g), 100); eq(c.add(g, 'h2o', 100), 100);
  // Gegenstände ohne Kapazität nehmen nichts auf
  eq(c.add({ id: 'r', type: 'rod', contents: [] }, 'h2o', 5), 0);
});

test('Chemie: take – entnimmt höchstens das Vorhandene, nie negativ', () => {
  const { G } = boot();
  const c = G.chem, b = vessel(G);
  c.add(b, 'h2o', 30); c.add(b, 'nacl', 4); c.add(b, 'nacl', 6, 'dissolved');
  eq(c.take(b, 'h2o', 'liquid', 10), 10); eq(c.amount(b, 'h2o'), 20);
  eq(c.take(b, 'nacl', 'solid', 100), 4); eq(c.amount(b, 'nacl', 'solid'), 0); eq(c.amount(b, 'nacl'), 6);
  eq(c.take(b, 'nacl', null, 100), 6); eq(c.take(b, 'nacl', null, 1), 0);
  eq(c.take(b, 'h2o', 'gas', 5), 0); eq(c.take(b, 'h2o', 'liquid', -1), 0); eq(c.take(b, 'x', null, 1), 0);
  eq(c.take(b, 'h2o', 'liquid', 20), 20); deep(b.contents, []); eq(c.isEmpty(b), true);
});

test('Chemie: transfer – erst Flüssiges + Gelöstes anteilig, dann Feststoffe; Summe bleibt exakt', () => {
  const { G } = boot({ inject: injectTestData });
  const c = G.chem, a = vessel(G, 'beaker250'), b = vessel(G, 'beaker250');
  c.add(a, 'h2o', 30); c.add(a, 'nacl', 6, 'dissolved'); c.add(a, 't_b', 10); c.add(a, 'nacl', 2, 'crystal');
  const sum0 = total(G, a, b);
  eq(c.pourKind(a), 'liquid');
  near(c.transfer(a, b, 18), 18, 1e-12);
  near(c.amount(b, 'h2o'), 15, 1e-9); near(c.amount(b, 'nacl', 'dissolved'), 3, 1e-9);
  eq(c.amount(b, 't_b'), 0, 'Feststoff fließt noch nicht'); eq(c.amount(a, 't_b'), 10);
  near(total(G, a, b), sum0, 1e-9, 'Mengenerhalt');
  // Rest: 18 flüssig, dann 12 fest
  near(c.transfer(a, b, 20), 20, 1e-12);
  eq(c.amount(a, 'h2o'), 0); eq(c.amount(a, 'nacl', 'dissolved'), 0);
  near(c.amount(a, 't_b') + c.amount(a, 'nacl', 'crystal'), 10, 1e-9, 'von 12 festen sind 2 mitgeflossen');
  eq(c.pourKind(a), 'solid');
  near(c.transfer(a, b, Infinity), 10, 1e-9); deep(a.contents, []); eq(c.pourKind(a), null);
  near(total(G, a, b), sum0, 1e-9, 'Mengenerhalt am Ende');
  near(c.amount(b, 'h2o'), 30, 1e-9); near(c.amount(b, 'nacl', 'dissolved'), 6, 1e-9); near(c.amount(b, 't_b'), 10, 1e-9); near(c.amount(b, 'nacl', 'crystal'), 2, 1e-9);
  eq(c.transfer(a, b, 5), 0, 'leere Quelle'); eq(c.transfer(b, b, 5), 0, 'gleiches Gefäß'); eq(c.transfer(b, a, 0), 0); eq(c.transfer(b, a, -3), 0); eq(c.transfer(null, a, 3), 0);
});

test('Chemie: transfer – Kapazität: es fließt nur, was ins Ziel passt', () => {
  const { G } = boot();
  const c = G.chem, a = vessel(G, 'beaker250'), d = vessel(G, 'dish60');
  c.add(a, 'h2o', 100); c.add(a, 'nacl', 30); c.add(d, 'h2o', 50);
  near(c.transfer(a, d, 30), 10, 1e-12); near(c.fill(d), 60, 1e-9); near(c.amount(a, 'h2o'), 90, 1e-9);
  eq(c.transfer(a, d, 30), 0, 'Ziel voll'); near(c.amount(a, 'h2o'), 90, 1e-9); eq(c.amount(a, 'nacl'), 30, 'Feststoff bleibt, solange das Ziel voll ist');
  assert(c.fill(d) <= c.cap(d) + 1e-9, 'nie über Kapazität');
});

test('Chemie: transfer – winzige Reste reisen mit; bleibt Staub zurück, verschwindet er nach kurzer Ruhe', () => {
  const ctx = boot();
  const { G } = ctx, c = G.chem;
  const a = vessel(G), b = vessel(G);
  c.add(a, 'h2o', 10.004);
  near(c.transfer(a, b, 10), 10.004, 1e-12, 'Rest reist mit'); deep(a.contents, []); near(c.amount(b, 'h2o'), 10.004, 1e-12);
  const a2 = vessel(G), full = vessel(G, 'dish60');
  c.add(a2, 'h2o', 10.004); c.add(full, 'h2o', 50);
  near(c.transfer(a2, full, 50), 10, 1e-12, 'Ziel fasst nur 10'); near(c.amount(a2, 'h2o'), 0.004, 1e-9);
  eq(c.isEmpty(a2), true, 'gilt schon als leer'); eq(c.describe(a2).stateLabel, 'leer'); deep(c.describe(a2).lines, []);
  run(ctx, a2, 1.5); deep(a2.contents, [], 'Staub entfernt');
});

test('Chemie: transfer – only/id-Filter (Löffel nimmt nur Feststoff)', () => {
  const { G } = boot({ inject: injectTestData });
  const c = G.chem, a = vessel(G), spoon = { id: 'sp', type: 'spoon', contents: [], temp: 20 };
  c.add(a, 'h2o', 40); c.add(a, 'nacl', 8); c.add(a, 't_b', 8);
  near(c.transfer(a, spoon, 99, { only: 'solid' }), 5, 1e-12, 'Löffel fasst 5');
  eq(c.amount(a, 'h2o'), 40); near(c.amount(spoon, 'nacl') + c.amount(spoon, 't_b'), 5, 1e-9); near(c.amount(spoon, 'nacl'), 2.5, 1e-9);
  const b = vessel(G);
  near(c.transfer(a, b, 3, { id: 't_b', only: 'solid' }), 3, 1e-12); eq(c.amount(b, 't_b'), 3); eq(c.amount(b, 'nacl'), 0);
  near(c.transfer(a, b, 5, { only: ['liquid'] }), 5, 1e-12); eq(c.amount(b, 'h2o'), 5);
  eq(c.transfer(a, b, 5, { only: 'gas' }), 0);
});

test('Chemie: transfer mischt die Temperatur', () => {
  const { G } = boot();
  const c = G.chem, hot = vessel(G), cold = vessel(G);
  c.add(hot, 'h2o', 50); hot.temp = 80; c.add(cold, 'h2o', 50);
  c.transfer(hot, cold, 50); near(cold.temp, 50, 1e-9);
});

test('Chemie: unerschöpflicher Vorrat – wird nie leerer, nimmt nichts auf, auch mit leerem contents-Feld', () => {
  const { G } = boot();
  const c = G.chem, water = stockOf(G, 'h2o'), salt = stockOf(G, 'nacl'), b = vessel(G);
  const snapW = JSON.stringify(water.contents);
  eq(c.amount(water, 'h2o'), Infinity); eq(c.amount(water, 'nacl'), 0); eq(c.isEmpty(water), false); eq(c.free(water), 0);
  eq(c.pourKind(water), 'liquid'); eq(c.pourKind(salt), 'solid');
  eq(c.transfer(water, b, 80), 80); eq(c.transfer(salt, b, 10), 10);
  eq(c.transfer(water, b, 1e9), 10, 'nur bis zum Rand'); eq(c.fill(b), 100);
  eq(JSON.stringify(water.contents), snapW, 'Vorrat unverändert');
  eq(c.add(water, 'h2o', 5), 0); eq(c.add(water, 'nacl', 5), 0); eq(c.transfer(b, water, 50), 0, 'nimmt nichts auf'); eq(c.fill(b), 100);
  eq(c.take(water, 'h2o', 'liquid', 7), 7); eq(c.take(water, 'nacl', null, 7), 0); eq(JSON.stringify(water.contents), snapW);
  deep(c.empty(water), []); eq(JSON.stringify(water.contents), snapW, 'empty() leert keinen Vorrat');
  for (let i = 0; i < 200; i++) c.tick(water, 0.05, { heating: 400, stirring: 1 });
  eq(JSON.stringify(water.contents), snapW, 'Tick verändert keinen Vorrat');
  const d = c.describe(water); eq(d.infinite, true); eq(d.lines[0].amount, Infinity); assert(d.text.includes('Wasser'));
  eq(G.economy.sell(water).ok, false, 'Vorrat ist unverkäuflich'); eq(G.economy.appraise(water).reason, 'stock');
  // Ein Vorratsbehälter, den ein anderes Modul ohne Inhalt angelegt hat, funktioniert genauso
  const bare = { id: 's9', type: 'stock', sub: 'nacl', contents: [] }, e = vessel(G);
  eq(c.transfer(bare, e, 12), 12); eq(c.amount(e, 'nacl', 'solid'), 12); deep(bare.contents, []); eq(c.pourKind(bare), 'solid'); assert(c.fill(bare) > 0);
  assert(c.mixColor(water).startsWith('rgba('), 'Farbe');
});

/* =================================================================================
 * 4. Chemie – Vorgänge
 * =============================================================================== */
test('Kette (R14): Wasser + Salz → rühren → vollständig gelöst → Produkt „salzloesung“ → Verkauf → Kauf', () => {
  const ctx = boot();
  const { G } = ctx, c = G.chem, ev = capture(G);
  const b = byType(G, 'beaker100'), water = stockOf(G, 'h2o'), salt = stockOf(G, 'nacl');
  // A Wasser
  eq(c.transfer(water, b, 80), 80); eq(c.fill(b), 80); eq(c.describe(b).stateLabel, 'flüssig');
  // B Salz: zunächst ungelöst
  eq(c.transfer(salt, b, 10), 10);
  eq(c.amount(b, 'nacl', 'solid'), 10); eq(c.amount(b, 'nacl', 'dissolved'), 0); eq(c.fill(b), 90);
  let d = c.describe(b);
  eq(d.stateLabel, 'ungelöst'); eq(d.total, 90); eq(d.cap, 100);
  eq(d.text, 'Becherglas · Wasser: 80 Einheiten · Kochsalz: 10 Einheiten · Zustand: ungelöst');
  assert(d.unitNote.includes('vereinfachte'), 'Hinweis auf Spielmengen');
  eq(c.matchProduct(b), null); eq(G.economy.appraise(b).total, 0);
  const early = G.economy.sell(b);
  eq(early.ok, false); eq(early.reason, 'worthless'); assert(/gelöst/.test(early.message), 'Erklärung: ' + early.message);
  eq(c.fill(b), 90, 'abgelehnter Verkauf entfernt nichts'); eq(G.state.money, 0);
  // C Rühren
  run(ctx, b, 0.3, { stirring: 1 });
  eq(c.describe(b).stateLabel, 'teilweise gelöst'); near(c.amount(b, 'nacl'), 10, 1e-9, 'Salz verschwindet nicht');
  run(ctx, b, 1.2, { stirring: 1 });
  eq(c.amount(b, 'nacl', 'solid'), 0); near(c.amount(b, 'nacl', 'dissolved'), 10, 1e-9); near(c.fill(b), 90, 1e-9, 'Füllhöhe unverändert');
  eq(c.describe(b).stateLabel, 'vollständig gelöst');
  eq(ev.dissolved.length, 1); eq(ev.dissolved[0].id, 'nacl'); eq(ev.dissolved[0].item, b);
  const p = c.matchProduct(b); assert(p && p.id === 'salzloesung', 'Produkt erkannt');
  assert(p.text.includes('Es ist nicht einfach verschwunden'), 'Erklärtext aus den Daten');
  // Entdeckung von selbst (mit Bonus)
  const disc = ev.discovery.filter((x) => x.kind === 'products');
  eq(disc.length, 1); eq(disc[0].id, 'salzloesung'); eq(disc[0].bonus, p.bonus); eq(G.state.money, p.bonus);
  // D Verkauf
  const ap = G.economy.appraise(b);
  eq(ap.product.id, 'salzloesung'); eq(ap.keepsVessel, true); eq(ap.sellable, true);
  eq(ap.lines[0].name, 'Salzlösung'); eq(ap.lines[0].amount, 90); eq(ap.total, G.u.r2(90 * p.valuePerUnit));
  const money0 = G.state.money, nItems = G.state.items.length;
  const sale = G.economy.sell(b.id);
  eq(sale.ok, true); eq(sale.total, ap.total); eq(G.state.money, G.u.r2(money0 + ap.total), 'genau einmal gutgeschrieben');
  deep(b.contents, [], 'Inhalt entfernt'); eq(G.state.items.length, nItems, 'Gefäß bleibt'); assert(G.state.items.includes(b));
  near(sale.removed.reduce((s, e) => s + e.amount, 0), 90, 1e-9, 'entfernt genau das Bewertete');
  eq(ev.sale.length, 1); eq(ev.sale[0].total, ap.total); eq(ev.sale[0].item, b);
  const again = G.economy.sell(b.id); eq(again.ok, false); eq(again.reason, 'empty'); eq(G.state.money, G.u.r2(money0 + ap.total), 'kein zweites Mal');
  eq(ev.discovery.filter((x) => x.kind === 'products').length, 1, 'Bonus nur einmal');
  // E Kauf eines echten Ausbaus
  ctx.clock.t += 1000;
  eq(G.economy.canBuy('buy_beaker2').ok, true, 'nach einem Verkauf erschwinglich');
  const m1 = G.state.money, buy = G.economy.buy('buy_beaker2');
  eq(buy.ok, true); eq(buy.item.type, 'beaker100'); eq(G.state.money, G.u.r2(m1 - 15));
  eq(G.state.items.filter((i) => i.type === 'beaker100').length, 2);
  eq(c.add(buy.item, 'h2o', 20), 20, 'das neue Glas ist benutzbar');
});

test('Ökonomie: 80 Wasser + 10 gelöstes Salz bringen etwa 12–15 €', () => {
  const ctx = boot();
  const { G } = ctx, b = byType(G, 'beaker100');
  G.chem.transfer(stockOf(G, 'h2o'), b, 80); G.chem.transfer(stockOf(G, 'nacl'), b, 10);
  run(ctx, b, 2, { stirring: 1 });
  const t = G.economy.appraise(b).total;
  assert(t >= 12 && t <= 15, `Erlös ${t} € liegt nicht zwischen 12 und 15 €`);
  const first = G.SHOP.filter((e) => e.level === 1 && e.price > 0).map((e) => e.price).sort((x, y) => x - y)[0];
  assert(first / t <= 3, 'erster Ausbau nach höchstens 3 Verkäufen');
});

test('Chemie: Lösen in Ruhe ≈ 0,6 E/s, gerührt ≈ 14 E/s – unabhängig von der Bildrate', () => {
  for (const dt of [1 / 20, 1 / 60, 1 / 144]) {
    const ctx = boot();
    const { G } = ctx, c = G.chem, b = vessel(G);
    c.add(b, 'h2o', 80); c.add(b, 'nacl', 20);
    run(ctx, b, 5, {}, dt);
    near(c.amount(b, 'nacl', 'dissolved'), 3, 0.06, `Ruhe, dt=${dt.toFixed(4)}`);
    run(ctx, b, 0.5, { stirring: 1 }, dt);
    near(c.amount(b, 'nacl', 'dissolved'), 10, 0.35, `gerührt, dt=${dt.toFixed(4)}`);
    run(ctx, b, 0.5, { stirring: 0.5 }, dt);
    near(c.amount(b, 'nacl', 'dissolved'), 13.5, 0.4, `halb gerührt, dt=${dt.toFixed(4)}`);
    near(c.amount(b, 'nacl'), 20, 1e-9, 'Salzmenge bleibt');
  }
});

test('Chemie: dt wird auf 0,1 s begrenzt; dt <= 0 und kaputte Eingaben sind harmlos', () => {
  const ctx = boot();
  const { G } = ctx, c = G.chem, b = vessel(G);
  c.add(b, 'h2o', 80); c.add(b, 'nacl', 20);
  c.tick(b, 5, { stirring: 1 });
  near(c.amount(b, 'nacl', 'dissolved'), 1.4, 1e-9, 'höchstens 0,1 s auf einmal');
  const snap = JSON.stringify(b.contents);
  c.tick(b, 0, {}); c.tick(b, -1, {}); c.tick(b, NaN, {}); eq(JSON.stringify(b.contents), snap);
  throwsNot(() => { c.tick(null, 0.1); c.tick({}, 0.1); c.tick({ type: 'gibtsnicht' }, 0.1); c.tick(b, 0.1); c.tick(b, 0.1, null); }, 'kaputte Eingaben');
  const odd = vessel(G); odd.contents = null; odd.temp = NaN;
  throwsNot(() => { c.tick(odd, 0.1, { heating: 'heiß', stirring: 'ja' }); c.describe(odd); c.diagnose(odd); c.appraise(odd); c.mixColor(odd); }, 'Gegenstand ohne Inhalt');
  eq(odd.temp, 20);
});

test('Chemie: Sättigung – mehr löst sich nicht, mit Hinweis', () => {
  const ctx = boot();
  const { G } = ctx, c = G.chem, ev = capture(G), b = vessel(G);
  c.add(b, 'h2o', 50); c.add(b, 'nacl', 30);
  const limit = G.SUB.nacl.solubility * 50 / 100;
  run(ctx, b, 6, { stirring: 1 });
  near(c.amount(b, 'nacl', 'dissolved'), limit, 1e-6); near(c.amount(b, 'nacl', 'solid'), 30 - limit, 1e-6);
  eq(c.describe(b).stateLabel, 'gesättigt – mehr löst sich nicht');
  assert(c.diagnose(b).includes('Mehr Kochsalz löst sich in dieser Wassermenge nicht.'), 'diagnose: ' + JSON.stringify(c.diagnose(b)));
  const hints = ev.hint.filter((h) => h.text.includes('löst sich in dieser Wassermenge nicht'));
  eq(hints.length, 1, 'genau ein Hinweis beim Rühren');
  eq(c.matchProduct(b), null, 'mit Bodensatz kein reines Produkt');
  assert(/zu viel Kochsalz/.test(c.productHint(b)), 'Produkt-Hinweis: ' + c.productHint(b));
  eq(ev.dissolved.length, 0);
  // mehr Wasser → löst sich weiter
  c.add(b, 'h2o', 20); run(ctx, b, 3, { stirring: 1 });
  near(c.amount(b, 'nacl', 'dissolved'), G.SUB.nacl.solubility * 70 / 100, 1e-6);
});

test('Chemie: Ausbau „Rührstab mit Flügel“ verdoppelt das Lösen von Hand – nicht auf dem Magnetrührer', () => {
  const dissolved = (upgrade, extra, env) => {
    const ctx = boot();
    const { G } = ctx, b = vessel(G, 'beaker100', extra);
    if (upgrade) G.state.owned.upgrades.rod2 = true;
    G.chem.add(b, 'h2o', 80); G.chem.add(b, 'nacl', 25);
    run(ctx, b, 0.5, env);
    return G.chem.amount(b, 'nacl', 'dissolved');
  };
  near(dissolved(false, {}, { stirring: 1 }), 7, 0.3);
  near(dissolved(true, {}, { stirring: 1 }), 14, 0.5, 'von Hand mit Ausbau');
  near(dissolved(true, { surface: 'machine:i9' }, { stirring: 1 }), 7, 0.3, 'auf dem Rührer ohne Bonus');
  near(dissolved(true, { surface: 'machine:i9' }, { stirring: 1, manual: true }), 14, 0.5, 'env.manual hat Vorrang');
  near(dissolved(true, {}, { stirring: 1, manual: false }), 7, 0.3);
});

test('Chemie: Eindampfen – Wasser verdampft über 100 °C, das Salz bleibt als Kristalle zurück', () => {
  const ctx = boot();
  const { G } = ctx, c = G.chem, ev = capture(G), d = vessel(G, 'dish60');
  c.add(d, 'h2o', 40); c.add(d, 'nacl', 10);
  run(ctx, d, 2, { stirring: 1 });
  near(c.amount(d, 'nacl', 'dissolved'), 10, 1e-9);
  run(ctx, d, 3, { heating: 250 });
  assert(d.temp > 100 && d.temp < 125, 'Sieden hält die Temperatur nahe 100 °C: ' + d.temp);
  assert(c.amount(d, 'h2o') < 40 && c.amount(d, 'h2o') > 5, 'Wasser nimmt ab: ' + c.amount(d, 'h2o'));
  eq(c.isBoiling(d), true); eq(c.describe(d).stateLabel, 'heiß'); assert(ev.boil.length > 2, 'boil-Ereignisse');
  near(c.amount(d, 'nacl'), 10, 1e-6, 'Salz bleibt vollständig');
  assert(c.amount(d, 'nacl', 'dissolved') <= G.SUB.nacl.solubility * c.amount(d, 'h2o') / 100 + 1e-6, 'nie übersättigt');
  run(ctx, d, 12, { heating: 250 });
  eq(c.amount(d, 'h2o'), 0, 'Wasser weg'); near(c.amount(d, 'nacl', 'crystal'), 10, 1e-6, 'Kristalle'); eq(c.amount(d, 'nacl', 'dissolved'), 0); eq(c.amount(d, 'nacl', 'solid'), 0);
  assert(ev.crystals.length >= 1 && ev.crystals[0].id === 'nacl', 'crystals-Ereignis');
  assert(d.temp > 150, 'ohne Wasser steigt die Temperatur weiter');
  // Abkühlen auf Raumtemperatur
  const hotT = d.temp;
  run(ctx, d, 20, {}); assert(d.temp < hotT * 0.5 && d.temp > 20, 'kühlt ab: ' + hotT + ' → ' + d.temp);
  run(ctx, d, 120, {}, 1 / 20); eq(d.temp, 20);
  // Kristalle lösen sich wieder
  c.add(d, 'h2o', 40); run(ctx, d, 2, { stirring: 1 }); near(c.amount(d, 'nacl', 'dissolved'), 10, 1e-6);
});

test('Chemie: Eindampfen ist bildratenunabhängig; im geschlossenen Gefäß verdampft nichts', () => {
  const left = (dt, env) => {
    const ctx = boot();
    const { G } = ctx, d = vessel(G);
    G.chem.add(d, 'h2o', 80);
    run(ctx, d, 8, env, dt);
    return G.chem.amount(d, 'h2o');
  };
  const a = left(1 / 30, { heating: 250 }), b = left(1 / 120, { heating: 250 });
  assert(a < 60 && a > 10, 'verdampft: ' + a); near(a, b, 2.5, 'ähnlich bei 30 und 120 Hz');
  eq(left(1 / 60, { heating: 250, closed: true }), 80);
  const hot = left(1 / 60, { heating: 400 }); assert(hot < a, 'heißer = schneller');
});

test('Chemie: Gas entweicht aus offenen Gefäßen und bleibt in geschlossenen (Proben sind von Haus aus zu)', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, ev = capture(G);
  const open = vessel(G), closed = vessel(G), lid = vessel(G, 'jar200', { closed: true }), sample = { id: 'sm', type: 'sample', el: 'H', contents: [], temp: 20 };
  for (const it of [open, closed, lid, sample]) c.add(it, 't_g1', 20);
  run(ctx, open, 0.2, {}); assert(c.gasFill(open) < 20 && c.gasFill(open) > 5, 'entweicht allmählich');
  run(ctx, open, 3, {}); eq(c.gasFill(open), 0); deep(open.contents, []);
  assert(ev['gas:escape'].length >= 1, 'gas:escape-Ereignis');
  run(ctx, closed, 3, { closed: true }); eq(c.gasFill(closed), 20);
  run(ctx, lid, 3, {}); eq(c.gasFill(lid), 20, 'item.closed');
  run(ctx, sample, 3, { closed: false }); eq(c.gasFill(sample), 20, 'Probe bleibt dicht, auch wenn env.closed false ist');
  eq(c.describe(sample).stateLabel, 'gasförmig');
  // Gas umfüllen
  const b = vessel(G);
  eq(c.pourKind(sample), 'gas'); eq(c.transfer(sample, b, 8), 8); eq(c.gasFill(b), 8); eq(c.gasFill(sample), 12);
});

test('Chemie: Vorgang mit needs.stir – läuft nur beim Rühren; Ereignisse, Entdeckung und Bonus', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, ev = capture(G), b = vessel(G);
  c.add(b, 'h2o', 40); c.add(b, 't_a', 10, 'dissolved'); c.add(b, 't_c', 10);
  run(ctx, b, 2, {});
  eq(c.amount(b, 't_p'), 0, 'ohne Rühren passiert nichts'); eq(ev.reaction.length, 0);
  assert(c.diagnose(b).some((h) => /umrührst/.test(h)), 'diagnose nennt Rühren: ' + JSON.stringify(c.diagnose(b)));
  eq(ev.hint.filter((h) => /umrührst/.test(h.text)).length, 1, 'ein Hinweis von selbst');
  eq(c.reacting(b), false);
  run(ctx, b, 0.5, { stirring: 0.8 });
  near(c.amount(b, 't_p'), 5, 0.2, 'rate 10/s'); eq(c.reacting(b), true); eq(c.describe(b).stateLabel, 'reagiert gerade');
  eq(c.activeReactions(b)[0].id, 't_stir');
  assert(ev.reaction.length >= 2 && ev.reaction.length <= 4, 'gedrosselt: ' + ev.reaction.length); eq(ev.reaction[0].start, true); eq(ev.reaction[0].rx.id, 't_stir');
  run(ctx, b, 1, { stirring: 0.8 });
  eq(c.amount(b, 't_a'), 0, 'vollständig verbraucht'); eq(c.amount(b, 't_c'), 0); near(c.amount(b, 't_p'), 10, 1e-9);
  near(ev.reaction.reduce((s, e) => s + e.units, 0), 10, 1e-9, 'gemeldete Einheiten = umgesetzte Einheiten');
  eq(ev.discovery.filter((d) => d.kind === 'reactions' && d.id === 't_stir').length, 1); eq(ev.discovery.find((d) => d.id === 't_stir').bonus, 7);
  eq(G.state.money, 7); assert(G.state.discoveries.substances.t_p > 0, 'Produktstoff still eingetragen');
  eq(ev.discovery.filter((d) => d.kind === 'substances').length, 0, 'kein eigenes Banner für den Stoff');
  run(ctx, b, 1, {}); eq(c.reacting(b), false);
  eq(ev.bang.length, 0);
});

test('Chemie: Vorgang mit needs.minTemp – erst mit Wärme; Gas-Produkt entweicht offen, bleibt geschlossen', () => {
  const go = (env2) => {
    const ctx = boot({ inject: injectTestData });
    const { G } = ctx, c = G.chem, b = vessel(G);
    c.add(b, 't_b', 20);
    run(ctx, b, 2, {});
    eq(c.amount(b, 't_p'), 0, 'kalt passiert nichts');
    deep(c.diagnose(b), ['Testhinweis: Das braucht Hitze.'], 'Hinweis aus den Daten');
    run(ctx, b, 3, Object.assign({ heating: 300 }, env2));
    assert(b.temp > 150, 'heiß'); assert(c.amount(b, 't_p') > 2, 'reagiert');
    run(ctx, b, 6, Object.assign({ heating: 300 }, env2));
    eq(c.amount(b, 't_b'), 0); near(c.amount(b, 't_p'), 10, 1e-9);
    return { G, b, gas: c.gasFill(b) };
  };
  eq(go({}).gas, 0, 'offen: Gas entweicht');
  const closed = go({ closed: true });
  near(closed.gas, 10, 1e-9, 'geschlossen: Gas bleibt');
  // ohne rx.hint: allgemeiner Satz
  const ctx = boot({ inject: (G) => { injectTestData(G); G.REACTIONS.find((r) => r.id === 't_heat').hint = null; } });
  const b = vessel(ctx.G); ctx.G.chem.add(b, 't_b', 5);
  deep(ctx.G.chem.diagnose(b), ['Im Spielmodell startet dieser Vorgang erst mit Wärme.']);
});

test('Chemie: where:chamber + needs.spark + instant → alles reagiert in einem Schritt, „bang“ mit Stärke nach Menge', () => {
  const setup = (g1, g2) => {
    const ctx = boot({ inject: injectTestData });
    const { G } = ctx, b = vessel(G, 'beaker250');
    G.chem.add(b, 't_g1', g1); G.chem.add(b, 't_g2', g2);
    return { ctx, G, c: G.chem, b, ev: capture(G) };
  };
  // im offenen Gefäß: nichts, Hinweis auf fehlendes Gerät
  let t = setup(20, 10);
  t.c.tick(t.b, 1 / 60, { spark: true });
  eq(t.c.amount(t.b, 't_c'), 0); eq(t.ev.bang.length, 0);
  assert(t.c.diagnose(t.b, { spark: true }).some((h) => /passende Gerät/.test(h)), 'diagnose: ' + JSON.stringify(t.c.diagnose(t.b, { spark: true })));
  // in der Kammer ohne Funken: nichts, Hinweis auf Zündfunken
  t = setup(20, 10);
  run(t.ctx, t.b, 1, { device: 'chamber', closed: true });
  eq(t.c.amount(t.b, 't_c'), 0); eq(t.c.gasFill(t.b), 30);
  assert(t.c.diagnose(t.b).some((h) => /Zündfunken/.test(h)), 'diagnose: ' + JSON.stringify(t.c.diagnose(t.b)));
  eq(t.ev.hint.filter((h) => /Zündfunken/.test(h.text)).length, 1);
  // mit Funken: ein Tick genügt
  t.b.x = 222; t.b.y = 500;
  t.c.tick(t.b, 1 / 60, { device: 'chamber', closed: true, spark: true });
  eq(t.c.gasFill(t.b), 0, 'alles verbraucht'); near(t.c.amount(t.b, 't_c'), 20, 1e-9);
  eq(t.ev.bang.length, 1);
  const bang = t.ev.bang[0];
  eq(bang.power, 3); eq(bang.item, t.b); eq(bang.x, 222); assert(bang.y < 500, 'über der Standfläche'); eq(bang.rx.id, 't_spark'); near(bang.amount, 30, 1e-9);
  eq(t.ev.reaction.length, 1); near(t.ev.reaction[0].units, 10, 1e-9);
  assert(t.b.temp > 55, 'Wärme frei: ' + t.b.temp);
  eq(t.ev.discovery.filter((d) => d.id === 't_spark').length, 1);
  // begrenzender Stoff bestimmt den Umsatz; der Rest bleibt
  t = setup(20, 4);
  t.c.tick(t.b, 1 / 60, { device: 'chamber', closed: true, spark: true });
  near(t.c.amount(t.b, 't_g1'), 12, 1e-9); eq(t.c.amount(t.b, 't_g2'), 0); near(t.c.amount(t.b, 't_c'), 8, 1e-9); eq(t.ev.bang[0].power, 3);
  // kleine Mengen knallen schwächer
  t = setup(4, 2); t.c.tick(t.b, 1 / 60, { device: 'chamber', closed: true, spark: true }); eq(t.ev.bang[0].power, 2);
  t = setup(1, 0.5); t.c.tick(t.b, 1 / 60, { device: 'chamber', closed: true, spark: true }); eq(t.ev.bang[0].power, 1);
  // Ein Zuhörer darf beim Knall den Inhalt verschütten, ohne dass der Tick stolpert
  t = setup(20, 10);
  t.G.on('bang', (p) => t.c.spill(p.item, 0.8));
  throwsNot(() => t.c.tick(t.b, 1 / 60, { device: 'chamber', closed: true, spark: true }), 'Verschütten im bang-Zuhörer');
  near(t.c.amount(t.b, 't_c'), 4, 1e-9);
});

test('Chemie: Katalysator – ohne ihn nichts, mit ihm läuft es, er wird nicht verbraucht; bang 1 einmal beim Start', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, ev = capture(G), b = vessel(G);
  c.add(b, 'h2o', 50); c.add(b, 't_x', 10);
  run(ctx, b, 2, {});
  eq(c.amount(b, 't_lye'), 0, 'ohne Katalysator nichts');
  assert(c.diagnose(b).some((h) => /Hilfsstoff/.test(h)), 'diagnose: ' + JSON.stringify(c.diagnose(b)));
  c.add(b, 't_cat', 2);
  run(ctx, b, 0.5, {});
  near(c.amount(b, 't_x'), 6, 0.2, 'rate 8/s');
  run(ctx, b, 2, {});
  eq(c.amount(b, 't_x'), 0); near(c.amount(b, 'h2o'), 40, 1e-9); near(c.amount(b, 't_lye', 'dissolved'), 20, 1e-9);
  eq(c.amount(b, 't_cat'), 2, 'Katalysator unverbraucht');
  eq(ev.bang.length, 1, 'ein Plopp beim Start'); eq(ev.bang[0].power, 1);
  // Kristalle sind als Eingang ebenfalls erlaubt (Phasenliste)
  const b2 = vessel(G); c.add(b2, 'h2o', 50); c.add(b2, 't_x', 4, 'crystal'); c.add(b2, 't_cat', 1);
  run(ctx, b2, 2, {}); eq(c.amount(b2, 't_x'), 0);
});

test('Chemie: Überlaufen – was nicht passt, geht verloren, mit Ereignis und Meldung', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, ev = capture(G), b = vessel(G, 'dish60');
  c.add(b, 't_c', 20); c.add(b, 't_cat', 20);
  for (let i = 0; i < 120; i++) { ctx.clock.t += 16; c.tick(b, 1 / 60, {}); assert(c.fill(b) <= c.cap(b) + 1e-6, 'nie über Kapazität: ' + c.fill(b)); }
  near(c.fill(b), 60, 1e-6, 'randvoll');
  assert(ev.overflow.length >= 1 && ev.overflow.length <= 5, 'overflow gedrosselt: ' + ev.overflow.length);
  assert(ev.overflow[0].amount > 0 && ev.overflow[0].item === b, 'Nutzlast');
  eq(ev.hint.filter((h) => /Übergelaufen/.test(h.text)).length, 1, 'eine Meldung'); eq(ev.hint.find((h) => /Übergelaufen/.test(h.text)).kind, 'warn');
});

test('Chemie: gelöstes Produkt ohne Wasser fällt als Feststoff an; Wasserentzug lässt Gelöstes ausfallen', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, b = vessel(G);
  c.add(b, 't_x', 5); c.add(b, 't_b', 5); c.add(b, 't_a', 5);
  run(ctx, b, 1, {});
  eq(c.amount(b, 't_lye', 'dissolved'), 0); near(c.amount(b, 't_lye', 'solid'), 5, 1e-9);
  const b2 = vessel(G); c.add(b2, 'h2o', 20); c.add(b2, 'nacl', 6, 'dissolved');
  c.take(b2, 'h2o', 'liquid', 10); run(ctx, b2, 0.1, {});
  near(c.amount(b2, 'nacl', 'dissolved'), 3.6, 1e-6); near(c.amount(b2, 'nacl', 'solid'), 2.4, 1e-6);
  c.take(b2, 'h2o', 'liquid', 10); run(ctx, b2, 0.1, {});
  eq(c.amount(b2, 'nacl', 'dissolved'), 0); near(c.amount(b2, 'nacl', 'solid'), 6, 1e-6);
});

test('Chemie: diagnose – unbekannte Kombination, unlöslich, Rühr-Tipp', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem;
  const UNKNOWN = 'Diese Kombination ist im Spiel noch nicht untersucht.';
  let b = vessel(G); c.add(b, 't_x', 5); c.add(b, 'nacl', 5);
  deep(c.diagnose(b), [UNKNOWN]);
  b = vessel(G); c.add(b, 'h2o', 50); c.add(b, 'nacl', 5);
  deep(c.diagnose(b), ['Rühre um, dann löst sich Kochsalz schneller.']);
  b = vessel(G); c.add(b, 'h2o', 50); c.add(b, 'nacl', 5, 'dissolved');
  deep(c.diagnose(b), [], 'fertige Lösung: kein Hinweis');
  b = vessel(G); c.add(b, 'h2o', 50); deep(c.diagnose(b), [], 'ein Stoff allein');
  b = vessel(G); c.add(b, 'h2o', 50); c.add(b, 't_b', 5);
  assert(c.diagnose(b).includes('Teststoff B löst sich im Spielmodell nicht in Wasser.') && !c.diagnose(b).includes(UNKNOWN), JSON.stringify(c.diagnose(b)));
  eq(c.describe(b).stateLabel, 'ungelöst');
  // Wasser + Stoff ohne Angabe zur Löslichkeit und ohne Vorgang: ehrlich „nicht untersucht“
  b = vessel(G); c.add(b, 'h2o', 50); c.add(b, 't_p', 5);
  deep(c.diagnose(b), [UNKNOWN]);
  // Salz + Zucker in Wasser: beides modelliert
  b = vessel(G); c.add(b, 'h2o', 50); c.add(b, 'nacl', 5, 'dissolved'); c.add(b, 't_a', 5, 'dissolved');
  assert(!c.diagnose(b).includes(UNKNOWN));
  // Eingangsstoff in falscher Form
  b = vessel(G); c.add(b, 't_a', 5); c.add(b, 't_c', 5);
  assert(c.diagnose(b).includes('Dafür muss Teststoff A erst in Wasser gelöst sein.'), JSON.stringify(c.diagnose(b)));
  // Stoffe eines gemeinsamen Vorgangs gelten als untersucht
  b = vessel(G); c.add(b, 't_c', 5); c.add(b, 't_p', 5);
  assert(!c.diagnose(b).includes(UNKNOWN), 'Edukt + Produkt desselben Vorgangs');
  deep(c.describe(b).hints, c.diagnose(b), 'describe liefert dieselben Hinweise');
});

test('Chemie: describe und Zustandswörter', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem;
  let b = vessel(G);
  let d = c.describe(b);
  eq(d.stateLabel, 'leer'); deep(d.lines, []); eq(d.total, 0); eq(d.cap, 100); eq(d.temp, 20); eq(d.title, 'Becherglas');
  c.add(b, 'nacl', 5); eq(c.describe(b).stateLabel, 'fest'); eq(c.describe(b).lines[0].phaseLabel, 'fest');
  c.add(b, 'h2o', 50); c.add(b, 'nacl', 2, 'dissolved');
  d = c.describe(b);
  eq(d.stateLabel, 'teilweise gelöst');
  deep(d.lines.map((l) => [l.id, l.amount, l.phase, l.phaseLabel]), [['h2o', 50, 'liquid', 'flüssig'], ['nacl', 2, 'dissolved', 'gelöst'], ['nacl', 5, 'solid', 'ungelöst']]);
  eq(d.lines[0].name, 'Wasser'); eq(d.lines[0].formula, 'H₂O'); eq(d.lines[1].text, 'Kochsalz (gelöst): 2 Einheiten');
  deep(d.summary.map((s) => [s.id, s.amount]), [['h2o', 50], ['nacl', 7]]); eq(d.total, 57); eq(d.free, 43);
  b.temp = 75; d = c.describe(b); eq(d.stateLabel, 'heiß'); deep(d.states, ['heiß', 'teilweise gelöst']); eq(d.temp, 75);
  const s = { id: 'sm', type: 'sample', el: 'Na', contents: [], temp: 20 }; c.add(s, 'Na', 20);
  eq(c.describe(s).title, 'Probe: Natrium'); eq(c.describe(s).lines[0].formula, 'Na');
  b = vessel(G); c.add(b, 't_c', 5); c.add(b, 't_x', 5); eq(c.describe(b).stateLabel, 'Gemisch');
});

test('Chemie: mixColor – Farbe der Flüssigkeit, gelöster Farbstoff färbt, Ergebnis wird zwischengespeichert', () => {
  const { G } = boot({ inject: injectTestData });
  const c = G.chem, b = vessel(G);
  eq(c.mixColor(b), 'rgba(0,0,0,0)', 'leer: durchsichtig'); eq(c.mixRGBA(b), null);
  c.add(b, 'nacl', 5); eq(c.mixColor(b), 'rgba(0,0,0,0)', 'nur Feststoff');
  c.add(b, 'h2o', 50);
  const water = c.mixColor(b);
  deep(Array.from(G.u.parseColor(water)), Array.from(G.u.parseColor(G.SUB.h2o.color)), 'reines Wasser hat die Wasserfarbe');
  eq(c.mixColor(b), water);
  c.add(b, 't_a', 1, 'dissolved'); const pale = G.u.parseColor(c.mixColor(b));
  c.add(b, 't_a', 9, 'dissolved'); const strong = G.u.parseColor(c.mixColor(b));
  assert(strong[3] > pale[3] && pale[3] > G.u.parseColor(water)[3], 'kräftiger mit mehr Farbstoff');
  assert(strong[2] > strong[0], 'bläulich');
  c.add(b, 't_c', 30); assert(c.mixColor(b) !== G.u.css(strong), 'zweite Flüssigkeit verändert die Farbe');
  assert(/^rgba\(\d+,\d+,\d+,[\d.]+\)$/.test(c.mixColor(b)), 'gültige CSS-Farbe');
});

test('Chemie: parts, empty, spill', () => {
  const { G } = boot({ inject: injectTestData });
  const c = G.chem, b = vessel(G);
  c.add(b, 'h2o', 40); c.add(b, 'nacl', 4, 'dissolved'); c.add(b, 'nacl', 6); c.add(b, 't_g1', 3); b.temp = 90;
  deep(c.parts(b), { liquid: 40, dissolved: 4, solid: 6, crystal: 0, gas: 3, fill: 50, total: 53 });
  const lost = c.spill(b, 0.5);
  near(lost.reduce((s, e) => s + e.amount, 0), 26.5, 1e-9); near(c.total(b), 26.5, 1e-9);
  const out = c.empty(b);
  near(out.reduce((s, e) => s + e.amount, 0), 26.5, 1e-9); deep(b.contents, []); eq(b.temp, 20); eq(out[0].name, 'Wasser');
});

test('Regeln: G.dev.selfTest() – Zufallsläufe (Mengenerhalt, nichts Negatives, Kapazität, Verkauf, Speichern)', () => {
  for (const inject of [undefined, injectTestData]) {
    const { G, logs, storage } = boot({ inject });
    G.economy.addMoney(31, 'test'); G.chem.add(byType(G, 'beaker100'), 'h2o', 12.34);
    G.save.now();
    const before = G.save.serialize(), stored = storage.map.get('elements.v1.tycoon'), ref = G.state;
    const ev = capture(G);
    for (const seed of [1, 2, 3]) {
      const r = G.dev.selfTest({ seed, rounds: 400 });
      deep(r.failures, [], 'Verstöße (seed ' + seed + ')');
      eq(r.ok, true); assert(r.passed > 400, 'viele Prüfungen: ' + r.passed);
    }
    eq(G.state, ref, 'echter Spielstand wieder aktiv'); eq(G.save.serialize(), before, 'echter Spielstand unverändert');
    eq(storage.map.get('elements.v1.tycoon'), stored, 'Speicherplatz unberührt');
    for (const n of EVENTS) eq(ev[n].length, 0, 'keine Ereignisse nach außen: ' + n);
    deep(logs.error, []);
  }
});

/* =================================================================================
 * 5. Wirtschaft
 * =============================================================================== */
test('Wirtschaft: Tycoon – Rohstoffe und Proben bringen nichts; Stoffe mit Wert und Produkte schon', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem, b = vessel(G);
  c.add(b, 'h2o', 50); c.add(b, 'nacl', 5);
  let a = G.economy.appraise(b);
  eq(a.total, 0); eq(a.sellable, false); eq(a.lines.length, 2); eq(a.lines[0].note, 'Rohstoff – kein Verkaufswert'); eq(a.lines[0].unit, 0);
  const r = G.economy.sell(b); eq(r.ok, false); eq(c.fill(b), 55); eq(G.state.money, 0);
  const s = { id: 'sm', type: 'sample', el: 'Au', contents: [], temp: 20 }; c.add(s, 'Au', 20);
  eq(G.economy.appraise(s).total, 0, 'Gratisprobe ist nichts wert'); eq(G.economy.appraise(s).keepsVessel, false); eq(G.economy.sell(s).ok, false);
  // Stoff mit eigenem Wert + Rohstoff
  const v = vessel(G); c.add(v, 't_p', 5); c.add(v, 't_b', 5);
  a = G.economy.appraise(v);
  eq(a.total, 10); eq(a.product, null); deep(a.lines.map((l) => [l.name, l.amount, l.unit, l.total]), [['Testprodukt', 5, 2, 10], ['Teststoff B', 5, 0, 0]]);
  // Produkt + Eigenwert
  const p = vessel(G); c.add(p, 't_p', 10);
  a = G.economy.appraise(p);
  eq(a.product.id, 't_prod'); eq(a.total, 30); deep(a.lines.map((l) => [l.name, l.total]), [['Reines Testprodukt', 10], ['Testprodukt', 20]]);
  const ev = capture(G);
  const sale = G.economy.sell(p);
  eq(sale.ok, true); eq(sale.total, 30); eq(G.state.money, 35, '30 € + 5 € Produktbonus'); deep(p.contents, []);
  deep(ev.money.map((m) => m.delta), [30, 5]); eq(ev.money[0].why, 'sale'); eq(ev.sale.length, 1);
  eq(G.economy.sell('gibtsnicht').ok, false); eq(G.economy.sell(null).reason, 'missing'); eq(G.economy.appraise(vessel(G)).reason, 'empty');
});

test('Wirtschaft: Kreativmodus – Verkauf ändert das Geld nicht; rawSale gibt Rohstoffen einen Symbolpreis', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, c = G.chem;
  G.save.switchMode('creative');
  const m = G.state.money, b = vessel(G); c.add(b, 'h2o', 50);
  eq(G.economy.appraise(b).total, 0); eq(G.economy.sell(b).ok, false);
  G.state.settings.rawSale = true;
  const a = G.economy.appraise(b); eq(a.total, 2.5); eq(a.lines[0].note, 'Kreativmodus: Symbolpreis');
  const ev = capture(G), r = G.economy.sell(b);
  eq(r.ok, true); eq(G.state.money, m, 'Kontostand bleibt'); deep(b.contents, []); eq(ev.sale.length, 1); eq(ev.money[0].delta, 2.5);
  // keine Boni im Kreativmodus
  eq(G.discover('elements', 'Fe'), true); eq(G.state.money, m);
  // im Tycoon-Modus wirkt rawSale nicht
  G.save.switchMode('tycoon'); const t = vessel(G); c.add(t, 'h2o', 50); eq(G.economy.appraise(t).total, 0);
});

test('Wirtschaft: canBuy nennt den Grund (money / level / max / unknown), buy liefert und bucht genau einmal', () => {
  const ctx = boot({ inject: injectTestData });
  const { G, clock } = ctx, eco = G.economy, ev = capture(G);
  eq(eco.price('buy_beaker2'), 15); eq(eco.price('gibtsnicht'), 0);
  deep(eco.canBuy('gibtsnicht'), { ok: false, reason: 'unknown', message: 'Das gibt es im Laden gerade nicht.' });
  let can = eco.canBuy('buy_beaker2'); eq(can.ok, false); eq(can.reason, 'money'); assert(can.message.includes('15 €'), can.message);
  eq(eco.canBuy('buy_stirrer').reason, 'level'); assert(/Stufe 2/.test(eco.canBuy('buy_stirrer').message));
  eq(eco.buy('buy_beaker2').ok, false); eq(G.state.items.length, 5); eq(ev.purchase.length, 0);
  G.dev.money(100);
  // Gegenstand
  const n0 = G.state.items.length;
  let r = eco.buy('buy_beaker2');
  eq(r.ok, true); eq(r.price, 15); eq(G.state.money, 85); eq(G.state.items.length, n0 + 1); eq(r.item.surface, 'table'); eq(G.state.owned.shop.buy_beaker2, 1);
  eq(ev.purchase.length, 1); eq(ev.purchase[0].id, 'buy_beaker2'); eq(ev.purchase[0].entry.name, 'Zweites Becherglas'); eq(ev.money[ev.money.length - 1].delta, -15);
  eq(ev['item:add'].length, 1);
  const tableXs = G.state.items.filter((i) => i.surface === 'table').map((i) => [i.x, G.ITEM_TYPES[i.type].w]);
  for (const [x, w] of tableXs) for (const [x2, w2] of tableXs) if (x !== x2) assert(Math.abs(x - x2) >= (w + w2) / 2, 'neues Gefäß überlappt nicht');
  clock.t += 1000;
  eq(eco.canBuy('buy_beaker2').reason, 'max'); eq(eco.buy('buy_beaker2').ok, false); eq(G.state.money, 85);
  // Ausbau
  clock.t += 1000; r = eco.buy('up_rod2'); eq(r.ok, true); eq(G.state.owned.upgrades.rod2, true); eq(G.state.money, 50);
  clock.t += 1000; eq(eco.canBuy('up_rod2').reason, 'max');
  // Vorrat
  clock.t += 1000; r = eco.buy('stock_t_s1');
  eq(r.ok, true); eq(r.item.type, 'stock'); eq(r.item.sub, 't_s1'); eq(r.item.surface, 'shelf'); eq(r.item.y, G.SHELF_Y); eq(G.state.owned.stock.t_s1, true); eq(G.state.money, 30);
  assert(G.chem.isInfinite(r.item)); const b = vessel(G); eq(G.chem.transfer(r.item, b, 9), 9); eq(G.chem.amount(b, 't_s1', 'solid'), 9);
  clock.t += 1000; eq(eco.canBuy('stock_t_s1').reason, 'max');
  eq(eco.canBuy('stock_t_s2').reason, 'level');
  // Stufe 2 schaltet frei; Erweiterung verbreitert das Labor
  G.dev.money(0); eco.addMoney(400, 'test'); eq(G.state.level, 3);
  clock.t += 1000; r = eco.buy('expand_lab'); eq(r.ok, true); eq(G.state.world.w, 960); eq(ev['world:expand'].length, 1); eq(G.state.money, 250);
  clock.t += 1000; r = eco.buy('expand_lab'); eq(r.ok, true); eq(G.state.world.w, 1280);
  clock.t += 1000; eq(eco.canBuy('expand_lab').reason, 'max'); eq(G.state.money, 100);
  clock.t += 1000; r = eco.buy('buy_stirrer'); eq(r.ok, true); eq(r.item.type, 'stirrer'); eq(G.state.money, 20);
  // Deko-Eintrag eines anderen Moduls
  G.SHOP.push({ id: 'deco_lamp', name: 'Lavalampe', desc: 'Blubbert gemütlich vor sich hin.', price: 5, level: 1, max: 1, gives: { decor: 'lavalamp' } });
  clock.t += 1000; r = eco.buy('deco_lamp'); eq(r.ok, true); eq(G.state.owned.decor.lavalamp, true); eq(G.state.money, 15);
  clock.t += 1000; eq(eco.canBuy('deco_lamp').reason, 'max');
  // Katalog
  const cat = eco.catalog();
  assert(cat.length >= 8 && cat.every((e) => e.entry && typeof e.price === 'number' && e.can && typeof e.name === 'string'), 'Katalog');
  eq(cat.find((e) => e.id === 'buy_beaker2').can.reason, 'max'); eq(cat.find((e) => e.id === 'buy_beaker2').owned, 1);
  eq(G.dev.selfTest().ok, true);
});

test('Wirtschaft: Doppeltipp kauft nie doppelt (400-ms-Sperre) – auch nicht einen zweiten Artikel', () => {
  const ctx = boot();
  const { G, clock } = ctx, eco = G.economy, ev = capture(G);
  G.dev.money(200);
  const a = eco.buy('buy_jar200'), b = eco.buy('buy_jar200');
  clock.t += 200; const c = eco.buy('buy_jar200'), d = eco.buy('buy_beaker2');
  eq(a.ok, true); deep([b.ok, b.reason], [false, 'busy']); deep([c.ok, c.reason], [false, 'busy']); deep([d.ok, d.reason], [false, 'busy']);
  eq(G.state.money, 175); eq(G.state.owned.shop.buy_jar200, 1); eq(ev.purchase.length, 1);
  eq(G.state.items.filter((i) => i.type === 'jar200').length, 1);
  clock.t += 250; const e = eco.buy('buy_jar200'); eq(e.ok, true); eq(G.state.money, 150);
  // ein abgelehnter Kauf löst keine Sperre aus
  clock.t += 1000; G.dev.money(10);
  eq(eco.buy('buy_beaker2').reason, 'money'); G.dev.money(100); eq(eco.buy('buy_beaker2').ok, true);
});

test('Wirtschaft: buy liefert über G.world.spawn; schlägt die Lieferung fehl, kostet es nichts', () => {
  const ctx = boot();
  const { G, clock } = ctx, eco = G.economy, calls = [];
  let refuse = false;
  G.world = {
    spawn(type, opts) { calls.push([type, opts]); if (refuse) return null; const it = G.itemKit.make(type, opts); G.state.items.push(it); return it; },
    get: (id) => G.state.items.find((i) => i.id === id) || null,
    items: () => G.state.items,
    remove: (id) => { G.state.items = G.state.items.filter((i) => i.id !== id); },
  };
  G.dev.money(100);
  let r = eco.buy('buy_beaker2'); eq(r.ok, true); deep(calls[0], ['beaker100', {}]); eq(G.state.money, 85);
  refuse = true; clock.t += 1000;
  r = eco.buy('buy_jar200'); eq(r.ok, false); eq(r.reason, 'limit'); eq(G.state.money, 85, 'nichts abgebucht'); eq(G.state.owned.shop.buy_jar200, undefined);
  refuse = false; clock.t += 1000;
  G.world.spawn = () => { throw new Error('Welt kaputt'); };
  r = throwsNot(() => eco.buy('buy_jar200'), 'werfende Welt'); eq(r.ok, false); eq(G.state.money, 85);
  // Grenze: 40 Gegenstände
  G.world.spawn = (type, opts) => { const it = G.itemKit.make(type, opts); G.state.items.push(it); return it; };
  while (G.state.items.length < G.LIMITS.items) G.state.items.push(G.itemKit.make('dish60', {}));
  clock.t += 1000; eq(eco.canBuy('buy_jar200').reason, 'limit'); eq(eco.buy('buy_jar200').ok, false);
  eq(eco.canBuy('up_rod2').ok, true, 'Ausbauten brauchen keinen Platz');
  // Verkauf per Kennung findet den Gegenstand über die Welt
  const b = byType(G, 'beaker100'); G.chem.add(b, 'h2o', 80); G.chem.add(b, 'nacl', 10, 'dissolved');
  eq(eco.sell(b.id).ok, true);
});

test('Wirtschaft: addMoney, Stufenaufstieg und levelInfo', () => {
  const { G } = boot();
  const eco = G.economy, ev = capture(G);
  let li = eco.levelInfo();
  eq(li.level, 1); eq(li.name, 'Kellerlabor'); eq(li.progress, 0); eq(li.next.n, 2); eq(li.next.name, 'Hobbylabor'); eq(li.next.at, 60); eq(+li.next, 60); eq(li.missing, 60);
  eco.addMoney(30, 'sale'); li = eco.levelInfo(); eq(li.progress, 0.5); eq(ev.level.length, 0);
  eco.addMoney(30, 'sale'); eq(G.state.level, 2); deep(ev.level, [{ level: 2, name: 'Hobbylabor' }]);
  li = eco.levelInfo(); eq(li.level, 2); eq(li.progress, 0); eq(li.nextAt, 250);
  eco.addMoney(-50, 'buy'); eq(G.state.money, 10); eq(G.state.totalEarned, 60, 'Ausgaben senken die Stufe nicht'); eq(G.state.level, 2);
  eco.addMoney(-500, 'buy'); eq(G.state.money, 0, 'nie unter 0');
  eco.addMoney(5000, 'sale'); eq(G.state.level, 5); eq(ev.level.length, 2, 'ein Ereignis pro Sprung'); eq(ev.level[1].level, 5);
  li = eco.levelInfo(); eq(li.next, null); eq(li.progress, 1);
  const m = G.state.money; eco.addMoney(NaN); eco.addMoney('abc'); eco.addMoney(0); eco.addMoney(Infinity); eq(G.state.money, m);
  eq(eco.moneyText(), G.u.money(m));
  assert(eco.rules().length >= 3 && eco.rules().every((r) => typeof r === 'string'), 'Regeltexte');
});

test('Entdeckungen: Element beim ersten Untersuchen 1 € – genau einmal; unbekannte Kennungen werden abgelehnt', () => {
  const ctx = boot({ inject: injectTestData });
  const { G } = ctx, ev = capture(G);
  const s = { id: 'sm', type: 'sample', el: 'Na', contents: [], temp: 20 }; G.chem.add(s, 'Na', 20);
  const d = G.chem.examine(s);
  eq(d.title, 'Probe: Natrium'); eq(G.state.money, 1); eq(ev.discovery.length, 1);
  deep([ev.discovery[0].kind, ev.discovery[0].id, ev.discovery[0].bonus, ev.discovery[0].entry.name], ['elements', 'Na', 1, 'Natrium']);
  G.chem.examine(s); G.discover('elements', 'Na'); eq(G.state.money, 1, 'nur einmal'); eq(ev.discovery.length, 1);
  eq(G.isDiscovered('elements', 'Na'), true); assert(G.state.discoveries.substances.Na > 0, 'Element zählt auch als Stoff');
  eq(G.discover('elements', 'Xx'), false); eq(G.discover('elements', 'h2o'), false, 'Wasser ist kein Element'); eq(G.discover('quatsch', 'Na'), false);
  eq(G.discover('reactions', 'gibtsnicht'), false); eq(G.discover('products', null), false);
  eq(G.discover('substances', 't_a'), true); eq(G.state.money, 1, 'Stoffe ohne Bonus'); eq(G.discover('substances', 't_a'), false);
  eq(G.discover('reactions', 't_spark'), true); eq(G.state.money, 13); eq(G.discover('products', 't_prod'), true); eq(G.state.money, 18);
  // Untersuchen eines Gefäßes trägt Stoffe still ein und erkennt Produkte
  const b = vessel(G); G.chem.add(b, 'h2o', 80); G.chem.add(b, 'nacl', 10, 'dissolved'); G.chem.add(b, 'Fe', 0.5);
  const n = ev.discovery.length; G.chem.examine(b);
  deep(ev.discovery.slice(n).map((x) => x.kind + ':' + x.id).sort(), ['elements:Fe', 'products:salzloesung']);
  deep(Object.keys(G.state.discoveries.substances).sort(), ['Fe', 'Na', 'h2o', 'nacl', 't_a', 't_p'].sort().filter((k) => k !== 't_p'));
});

/* ---- Ergebnis ------------------------------------------------------------------------ */
console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen${skipped ? `, ${skipped} übersprungen` : ''}.`);
if (failed) { console.log('Fehlgeschlagen:\n - ' + failures.join('\n - ')); process.exit(1); }
