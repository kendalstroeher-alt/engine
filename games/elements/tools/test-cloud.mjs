// Prüft die Konto-Sicherung (src/22-cloud.js) mit einer nachgebauten claude.use-Schnittstelle.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = ['00-core.js', '10-data-elements.js', '11-data-substances.js', '12-data-reactions.js', '13-data-items.js', '14-data-devices.js',
  '20-state.js', '22-cloud.js', '30-chem.js', '35-economy.js', '36-orders.js', '90-selfcheck.js'];
function fakeDb(store, opts = {}) {
  return { doc(p) { return {
    path: p,
    get: async () => { if (opts.hang) return new Promise(() => {}); const d = store.get(p); return { id: 'save', exists: !!d, data: () => d, metadata: {} }; },
    set: async (data) => { if (opts.readonly) throw { code: 'invalid_argument', message: 'x' }; store.set(p, JSON.parse(JSON.stringify(data))); store.writes = (store.writes || 0) + 1; },
  }; } };
}
function boot({ claude, ls } = {}) {
  const errors = [];
  const sb = { console: { error: (...a) => errors.push(a.join(' ')), warn() {}, log() {}, info() {}, debug() {} },
    setInterval() { return 1; }, clearInterval() {}, setTimeout, clearTimeout, Promise,
    document: { visibilityState: 'visible', addEventListener() {} }, addEventListener() {} };
  sb.window = sb;
  const map = ls || new Map();
  sb.localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  if (claude) sb.claude = claude;
  vm.createContext(sb);
  for (const f of FILES) new vm.Script(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f }).runInContext(sb);
  return { G: sb.G, errors, map };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS  ' + name); } catch (e) { fail++; console.log('FAIL  ' + name + '\n        ' + (e.stack || e.message || JSON.stringify(e))); } }
function assert(c, m) { if (!c) throw new Error(m || 'Bedingung nicht erfüllt'); }
const mkClaude = (store, opts) => ({ use: async (n) => (n === 'db' ? fakeDb(store, opts) : n === 'user' ? { id: async () => (opts && opts.noId ? null : 'u1') } : null) });

await test('Ohne window.claude bleibt die Konto-Sicherung aus', async () => {
  const { G, errors } = boot();
  G.emit('boot'); await wait(20);
  assert(G.cloud.status === 'off'); assert(!errors.length, errors.join('\n'));
});
await test('Fortschritt wird ins Konto geschrieben und auf einem frischen Gerät wieder geladen', async () => {
  const store = new Map();
  const a = boot({ claude: mkClaude(store) });
  a.G.emit('boot'); await wait(20);
  assert(a.G.cloud.status === 'on', 'Status: ' + a.G.cloud.status);
  assert(!store.writes, 'frischer Spielstand darf nichts überschreiben');
  a.G.economy.addMoney(42, 'sale'); a.G.save.now(); await wait(20);
  assert(store.writes === 1, 'ein Schreibvorgang erwartet, erhalten ' + store.writes);
  const doc = store.get('data/users/u1/save');
  assert(doc && typeof doc.text === 'string' && doc.at > 0);
  const b = boot({ claude: mkClaude(store) });          // anderes Gerät, leerer Browser-Speicher
  let loaded = 0; b.G.on('cloud:loaded', () => loaded++);
  b.G.emit('boot'); await wait(20);
  assert(loaded === 1, 'Spielstand wurde nicht geladen');
  assert(Math.abs(b.G.state.money - a.G.state.money) < 0.001 && b.G.state.totalEarned === 42, 'Geld stimmt nicht: ' + b.G.state.money);
  assert(!a.errors.length && !b.errors.length, a.errors.concat(b.errors).join('\n'));
});
await test('Neuerer lokaler Fortschritt gewinnt gegen eine ältere Konto-Sicherung', async () => {
  const store = new Map();
  const a = boot({ claude: mkClaude(store) });
  a.G.emit('boot'); await wait(10);
  a.G.economy.addMoney(10, 'sale'); a.G.save.now(); await wait(10);
  store.get('data/users/u1/save').at -= 60000;           // Konto-Stand ist eine Minute alt
  const ls = a.map;                                        // derselbe Browser, lokal weitergespielt
  const b0 = boot({ ls }); b0.G.economy.addMoney(5, 'sale'); b0.G.save.now();
  const b = boot({ ls, claude: mkClaude(store) });
  let loaded = 0; b.G.on('cloud:loaded', () => loaded++);
  b.G.emit('boot'); await wait(20);
  assert(loaded === 0, 'älterer Konto-Stand hat den lokalen überschrieben');
  assert(b.G.state.totalEarned === 15, 'lokaler Stand verloren: ' + b.G.state.totalEarned);
});
await test('Nur-Lesen, fehlende Kennung und hängende Antwort werfen nichts', async () => {
  const s1 = new Map();
  const a = boot({ claude: mkClaude(s1, { readonly: true }) });
  a.G.emit('boot'); await wait(10);
  a.G.economy.addMoney(3, 'sale'); a.G.save.now(); await wait(10);
  assert(a.G.cloud.status === 'readonly', 'Status: ' + a.G.cloud.status);
  const b = boot({ claude: mkClaude(new Map(), { noId: true }) });
  b.G.emit('boot'); await wait(10);
  assert(b.G.cloud.status === 'off');
  const c = boot({ claude: { use: async () => null } });
  c.G.emit('boot'); await wait(10);
  assert(c.G.cloud.status === 'off');
  assert(!a.errors.length && !b.errors.length && !c.errors.length);
});
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
