// Prüft das Auftragssystem (src/36-orders.js) ohne Browser.  node tools/test-orders.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = ['00-core.js', '10-data-elements.js', '11-data-substances.js', '12-data-reactions.js', '13-data-items.js',
  '20-state.js', '30-chem.js', '35-economy.js', '36-orders.js', '90-selfcheck.js'];
function boot() {
  const errors = [];
  const sb = { console: { error: (...a) => errors.push(a.join(' ')), warn() {}, log() {}, info() {}, debug() {} },
    setInterval() { return 1; }, clearInterval() {}, document: { visibilityState: 'visible', addEventListener() {} }, addEventListener() {} };
  sb.window = sb;
  const map = new Map();
  sb.localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  vm.createContext(sb);
  for (const f of FILES) new vm.Script(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f }).runInContext(sb);
  return { G: sb.G, errors };
}
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('PASS  ' + name); } catch (e) { fail++; console.log('FAIL  ' + name + '\n        ' + (e.stack || e)); } }
function assert(c, m) { if (!c) throw new Error(m || 'Bedingung nicht erfüllt'); }
function vessel(G) { return G.state.items.find((i) => (G.ITEM_TYPES[i.type] || {}).kind === 'vessel'); }
function fillProduct(G, v, water, salt) { G.chem.empty(v); G.chem.add(v, 'h2o', water, 'liquid'); G.chem.add(v, 'nacl', salt, 'dissolved'); }

test('Start: zwei Aufträge, alle herstellbar, keiner braucht ein fehlendes Gerät', () => {
  const { G, errors } = boot();
  G.emit('boot');
  const l = G.orders.list();
  assert(l.length === 2, 'erwartet 2 Aufträge, erhalten ' + l.length);
  l.forEach((o) => { assert(G.orders.canMake(o.product), o.name + ' nicht herstellbar'); assert(!o.needsHeat, o.name + ' braucht Wärme'); assert(o.reward >= 5 && o.need > 0); });
  assert(new Set(l.map((o) => o.product.id)).size === 2, 'doppeltes Produkt');
  assert(!errors.length, errors.join('\n'));
});
test('Verkauf zählt für den passenden Auftrag, Belohnung genau einmal', () => {
  const { G } = boot();
  let seq = 0; G.orders._rnd = () => ((seq++ * 0.37) % 1);
  G.emit('boot');
  G.state.orders.length = 0;
  G.state.orders.push({ id: 'ox', product: 'salzloesung', need: 100, have: 0, reward: 14 });
  const v = vessel(G), done = [], prog = [];
  G.on('order:done', (p) => done.push(p)); G.on('order:progress', (p) => prog.push(p));
  fillProduct(G, v, 54, 6);
  const m0 = G.state.money;
  let r = G.economy.sell(v);
  assert(r.ok && r.product && r.product.id === 'salzloesung', 'kein Salzlösungs-Verkauf: ' + JSON.stringify(r));
  assert(prog.length === 1 && Math.abs(prog[0].order.have - 60) < 0.01, 'Fortschritt 60 erwartet');
  assert(!done.length, 'zu früh erfüllt');
  fillProduct(G, v, 54, 6);
  const m1 = G.state.money;
  r = G.economy.sell(v);
  assert(done.length === 1 && done[0].reward === 14, 'Auftrag sollte erfüllt sein');
  assert(Math.abs(G.state.money - (m1 + r.total + 14)) < 0.011, 'Belohnung nicht genau einmal gebucht: ' + G.state.money + ' vs ' + (m1 + r.total + 14));
  assert(G.state.money > m0);
  assert(!G.state.orders.some((o) => o.id === 'ox'), 'erfüllter Auftrag noch da');
  assert(G.orders.list().length === G.orders.max(), 'Plätze nicht aufgefüllt');
});
test('Rohstoffe und fremde Produkte zählen nicht', () => {
  const { G } = boot();
  G.emit('boot');
  G.state.orders.length = 0;
  G.state.orders.push({ id: 'oy', product: 'zuckerwasser', need: 60, have: 0, reward: 10 });
  const v = vessel(G);
  fillProduct(G, v, 54, 6);
  G.economy.sell(v);
  assert(G.state.orders.find((o) => o.id === 'oy').have === 0, 'Salzlösung darf nicht für Zuckerwasser zählen');
});
test('Tauschen liefert ein anderes Produkt; Kreativmodus hat keine Aufträge', () => {
  const { G } = boot();
  G.emit('boot');
  let before = G.orders.list();
  assert(!G.orders.canSwap(before[0].id) && G.orders.swap(before[0].id) === null, 'am Anfang gibt es nichts zum Tauschen');
  G.state.owned.stock.zucker = true; G.state.owned.stock.farbe_rot = true; G.state.owned.stock.farbe_gelb = true;
  assert(G.orders.canSwap(before[0].id), 'mit mehr Vorräten muss Tauschen möglich sein');
  const nu = G.orders.swap(before[0].id);
  assert(nu && nu.product.id !== before[0].product.id, 'gleiches Produkt nach Tausch');
  assert(!G.orders.list().some((o) => o.id === before[0].id), 'alter Auftrag noch da');
  assert(G.orders.list().length === 2);
  G.save.switchMode('creative');
  assert(G.orders.list().length === 0 && G.orders.max() === 0, 'Kreativmodus zeigt Aufträge');
  G.save.switchMode('tycoon');
  assert(G.orders.list().length === 2, 'Aufträge nach Rückwechsel weg');
});
test('Kaputte gespeicherte Aufträge werden verworfen', () => {
  const { G, errors } = boot();
  G.state.orders = [{ id: 'a', product: 'gibtsnicht', need: 10, have: 0, reward: 5 }, { foo: 1 }, { id: 'b', product: 'sole', need: -3, reward: 5 }, { id: 'c', product: 'salzloesung', need: 80, have: 999, reward: 9 }];
  G.orders.ensure();
  const l = G.orders.list();
  assert(l.some((o) => o.id === 'c' && o.have === 80), 'gültiger Auftrag fehlt oder nicht begrenzt');
  assert(!l.some((o) => o.id === 'a' || o.id === 'b'), 'ungültige Aufträge noch da');
  assert(!errors.length, errors.join('\n'));
});
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
