#!/usr/bin/env node
// Klangtest für src/80-audio.js (eigenständig: startet selbst Chromium über Playwright).
//
// Die Seite enthält nur einen winzigen G-Stummel mit Ereignisbus und lädt
// AUSSCHLIESSLICH src/80-audio.js (aus dem Speicher eingebettet, kein Netz).
//
// Geprüft wird:
//   1. Vor der ersten Geste: alle Aufrufe und alle Busereignisse werfen nicht,
//      und es wird noch kein AudioContext angelegt.
//   2. Jeder Einzel- und Dauerklang wird über einen OfflineAudioContext
//      gerendert (roh und durch die Summenkette): keine Ausnahme, nicht still
//      (RMS über einer Schwelle), Spitze ≤ 1,0, Dauer im erwarteten Rahmen,
//      sauberes Ausklingen, dazu einige Klangfarben-Vorgaben (Glas hell, Bumm tief …).
//   3. Stapeltest: viele laute Klänge gleichzeitig übersteuern die Kette nicht.
//   4. Live nach einem echten Klick: Entsperren, Stimmenbegrenzung, Dauerklänge
//      mit automatischem Ausblenden, Stummschalten, Einstellungen, Aufräumen,
//      angehaltener/hängender Kontext, Seite im Hintergrund.
//   5. Ohne AudioContext, mit werfendem AudioContext und mit spät geladenem Bus.
//
//   node tools/test-audio.mjs               Tabelle + Ergebnis (Exit-Code ≠ 0 bei Fehlern)
//   node tools/test-audio.mjs --wav ORDNER  zusätzlich jede Wiedergabe als WAV speichern (zum Anhören)
//   node tools/test-audio.mjs --json        Messwerte als JSON ausgeben
//   node tools/test-audio.mjs --quick       ohne die langsamen Live-Prüfungen (hängender Kontext)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src', '80-audio.js');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };
const WAV_DIR = opt('--wav', null);

async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) { /* global installiert? */ }
  const require = createRequire(import.meta.url);
  const dirs = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
  try { dirs.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (e) { /* egal */ }
  for (const d of dirs) { try { return require(path.join(d, 'playwright')); } catch (e) { /* nächster Ort */ } }
  console.error('Playwright wurde nicht gefunden (weder lokal noch über NODE_PATH / npm root -g).');
  process.exit(2);
}

/* ---- Vorgaben ---------------------------------------------------------------- */
// Pflichtnamen laut Spec §11
const REQUIRED_SHOTS = ['clink', 'clinkSoft', 'drop', 'tap', 'open', 'close', 'sale', 'coin', 'buy', 'discover', 'pop',
  'bang1', 'bang2', 'bang3', 'fizzBurst', 'splash', 'error', 'level', 'switch'];
const REQUIRED_LOOPS = ['pour', 'grains', 'stir', 'fizz', 'gas', 'motor'];

// Einzelklänge: [kürzeste, längste] hörbare Dauer in s (bis −60 dB unter der Spitze)
const DUR = {
  clink: [0.08, 0.5], clinkSoft: [0.04, 0.3], drop: [0.04, 0.3], grab: [0.03, 0.2], tap: [0.005, 0.08],
  open: [0.1, 0.4], close: [0.1, 0.4], sale: [0.3, 1.0], coin: [0.03, 0.25], buy: [0.25, 0.8],
  discover: [0.4, 1.1], level: [0.5, 1.2], pop: [0.02, 0.2], bang1: [0.04, 0.3], bang2: [0.15, 0.7], bang3: [0.5, 1.4],
  fizzBurst: [0.12, 0.6], splash: [0.12, 0.6], error: [0.1, 0.4], switch: [0.01, 0.15], drip: [0.05, 0.5], clock: [0.3, 0.8],
};
const DUR_DEFAULT = [0.005, 1.5];
// RMS-Untergrenze (roh, im klingenden Abschnitt); Standard 0,004
const RMS_MIN = { tap: 0.002, drip: 0.0005, clock: 0.0005, motor: 0.001, room: 0.0004, swirl: 0.001 };
const RMS_DEFAULT = 0.004;
// „sehr leise“ ist Teil des Auftrags: Obergrenzen
const RMS_MAX = { motor: 0.03, room: 0.012, swirl: 0.04 };
const PEAK_MAX = { tap: 0.2, drip: 0.1, clock: 0.1, room: 0.06, motor: 0.1 };
// Klangfarbe: Schwerpunkt (Hz) und Energieanteile
const TONE = {
  clinkSoft: { centroid: [1800, 6500], band2to8k: 0.5 },
  clink: { centroid: [900, 6500], band2to8k: 0.25 },
  coin: { centroid: [3000, 12000] },
  grains: { centroid: [2500, 14000] },
  gas: { centroid: [2500, 14000] },
  bang3: { centroid: [20, 1200], above4k: 0.1 },
  bang2: { centroid: [20, 1800], above4k: 0.15 },
  motor: { centroid: [60, 600] },
  room: { centroid: [20, 400] },
  error: { centroid: [100, 900] },
};

/* ---- Seite ---------------------------------------------------------------------- */
const AUDIO_CODE = fs.readFileSync(SRC, 'utf8').replace(/<\/script/gi, '<\\/script');

const STUB = `
(function () {
  var l = {};
  window.__makeBus = function (G) {
    G._l = l;
    G.on = function (n, f) { (l[n] || (l[n] = [])).push(f); return function () { G.off(n, f); }; };
    G.off = function (n, f) { var a = l[n] || [], i = a.indexOf(f); if (i >= 0) a.splice(i, 1); };
    // absichtlich OHNE try/catch: ein werfender Zuhörer soll den Test scheitern lassen
    G.emit = function (n, p) { var a = (l[n] || []).slice(); for (var i = 0; i < a.length; i++) a[i](p); };
    return G;
  };
  window.__baseG = function () {
    return {
      state: { settings: { sfx: 1, mute: false, ambience: false }, items: [] },
      ITEM_TYPES: {
        beaker100: { id: 'beaker100', kind: 'vessel', capacity: 100 },
        stirrer: { id: 'stirrer', kind: 'machine' },
        rod: { id: 'rod', kind: 'tool' },
      },
    };
  };
})();`;

const HELPERS = `
window.__ctxs = [];
if (window.AudioContext && !window.__noSpy) {
  var Real = window.AudioContext;
  window.AudioContext = class extends Real { constructor(o) { super(o); window.__ctxs.push(this); } };
}
window.__events = function () {
  var beaker = { id: 'i1', type: 'beaker100', surface: 'table' };
  var stirrer = { id: 'i2', type: 'stirrer', on: true };
  var onM = { id: 'i3', type: 'beaker100', surface: 'machine:i2' };
  return [
    ['item:grab', beaker], ['item:grab', { item: beaker }], ['item:grab', { item: { id: 'r', type: 'rod' } }], ['item:grab', undefined],
    ['item:drop', { item: beaker, surface: 'table', speed: 600 }], ['item:drop', { item: beaker, surface: 'table', speed: 40 }],
    ['item:drop', { item: stirrer, surface: 'table' }], ['item:drop', { item: { id: 'x', type: 'rod' }, impact: 0.8 }], ['item:drop', null],
    ['pour:start', { from: beaker, to: onM, kind: 'liquid' }], ['contents', { item: onM }], ['contents', null], ['pour:stop', { from: beaker }],
    ['pour:start', { from: 'i9', to: beaker, kind: 'solid' }], ['pour:stop', undefined],
    ['pour:start', { kind: 'gas' }], ['pour:stop', {}], ['pour:start', undefined], ['pour:stop', null],
    ['stir', { item: beaker, energy: 0.7, manual: true }], ['stir', { item: onM, energy: 1, manual: false }], ['stir', { energy: 0 }], ['stir', undefined],
    ['reaction', { item: beaker, rx: { fx: { bubbles: 3, flame: '#ffd23f', sound: 'fizzBurst' } }, units: 1, start: true }],
    ['reaction', { fx: { bubbles: 1 } }], ['reaction', { rx: {} }], ['reaction', null],
    ['bang', { x: 1, y: 2, power: 1, item: beaker }], ['bang', { power: 2 }], ['bang', { power: 3 }], ['bang', undefined],
    ['overflow', { item: beaker }], ['full', { item: beaker }], ['hint', { text: 'x', kind: 'warn' }], ['hint', { text: 'x', kind: 'info' }], ['hint', null],
    ['sale', { total: 12, lines: [] }], ['money', { money: 10, delta: 5 }], ['money', { money: 10, delta: -5 }], ['money', null],
    ['purchase', { id: 'x' }], ['discovery', { kind: 'substances', id: 'x' }], ['level', { level: 2 }],
    ['ui:tap'], ['sheet:open', { id: 'shop' }], ['sheet:close'],
    ['machine:toggle', { item: stirrer, on: true }], ['machine:toggle', { item: stirrer, on: false }], ['machine:toggle', null],
    ['item:remove', { item: stirrer }], ['item:remove', 'i2'], ['item:remove', null],
    ['settings', { sfx: 0.5 }], ['settings', undefined], ['boot'], ['state:load', { reason: 'reset' }], ['mode', { mode: 'creative' }], ['tidy'],
  ];
};
/** Alle Busereignisse feuern; liefert die Liste der Ausnahmen (soll leer sein). */
window.__fireAll = function () {
  var errs = [], ev = window.__events();
  for (var i = 0; i < ev.length; i++) {
    try { G.emit(ev[i][0], ev[i][1]); } catch (e) { errs.push(ev[i][0] + ': ' + (e && e.stack || e)); }
  }
  try { G.emit('pour:stop'); G.emit('machine:toggle', { item: { id: 'i2', type: 'stirrer' }, on: false }); } catch (e) { errs.push('aufräumen: ' + e); }
  return errs;
};
/** Die ganze Schnittstelle mit sinnvollen und unsinnigen Argumenten rufen. */
window.__apiAll = function (withUnlock) {
  var errs = [], a = G.audio;
  function t(label, fn) { try { fn(); } catch (e) { errs.push(label + ': ' + (e && e.stack || e)); } }
  var names = { shots: [], loops: [] };
  t('names', function () { names = a.names(); });
  names.shots.concat(['gibtsnicht', undefined, null, 42]).forEach(function (n) {
    t('play ' + n, function () { a.play(n); a.play(n, { vol: 0.5, pitch: 1.1, pan: -0.3 }); a.play(n, null); a.play(n, { vol: NaN, pitch: 'x', pan: 9 }); });
  });
  names.loops.concat(['gibtsnicht', undefined, null]).forEach(function (n) {
    t('loop ' + n, function () { a.loop(n, true); a.loop(n, true, { vol: 0.5, pitch: 1.2 }); a.loop(n, false); a.loop(n); a.loop(n, true, { vol: NaN }); a.loop(n, false, null); });
  });
  [0.5, NaN, 'abc', -1, 5, undefined, null, 1].forEach(function (v) { t('setVolume ' + v, function () { a.setVolume(v); }); });
  [true, false, undefined, 'ja', false].forEach(function (v) { t('setMute ' + v, function () { a.setMute(v); }); });
  [true, false, undefined, false].forEach(function (v) { t('ambience ' + v, function () { a.ambience(v); }); });
  t('stopAll', function () { a.stopAll(); });
  t('info', function () { a.info(); });
  if (withUnlock) t('unlock', function () { a.unlock(); a.unlock(); });
  return errs;
};

/* ---- Messen ---------------------------------------------------------------------- */
function fft(re, im) {
  var n = re.length, i, j = 0, k, len, half, ang, wr, wi, ur, ui, tr, ti, a, b;
  for (i = 1; i < n; i++) {
    k = n >> 1;
    for (; j & k; k >>= 1) j ^= k;
    j ^= k;
    if (i < j) { tr = re[i]; re[i] = re[j]; re[j] = tr; ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (len = 2; len <= n; len <<= 1) {
    half = len >> 1; ang = -2 * Math.PI / len; wr = Math.cos(ang); wi = Math.sin(ang);
    for (i = 0; i < n; i += len) {
      ur = 1; ui = 0;
      for (k = 0; k < half; k++) {
        a = i + k; b = a + half;
        tr = re[b] * ur - im[b] * ui; ti = re[b] * ui + im[b] * ur;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        tr = ur * wr - ui * wi; ui = ur * wi + ui * wr; ur = tr;
      }
    }
  }
}
window.__stats = function (r) {
  var sr = r.sampleRate, chs = r.channels, n = chs[0].length, c, i, v, peak = 0, bad = 0;
  for (c = 0; c < chs.length; c++) for (i = 0; i < n; i++) { v = chs[c][i]; if (v !== v) { bad++; continue; } if (v < 0) v = -v; if (v > peak) peak = v; }
  var thr = Math.max(peak * 0.001, 1e-5), first = -1, last = -1;
  for (i = 0; i < n; i++) { v = 0; for (c = 0; c < chs.length; c++) v = Math.max(v, Math.abs(chs[c][i])); if (v > thr) { if (first < 0) first = i; last = i; } }
  function rms(a, b) {
    a = Math.max(0, a | 0); b = Math.min(n, b | 0);
    if (b <= a) return 0;
    var s = 0;
    for (var cc = 0; cc < chs.length; cc++) for (var k = a; k < b; k++) s += chs[cc][k] * chs[cc][k];
    return Math.sqrt(s / ((b - a) * chs.length));
  }
  function peakIn(a, b) {
    a = Math.max(0, a | 0); b = Math.min(n, b | 0);
    var m = 0;
    for (var cc = 0; cc < chs.length; cc++) for (var k = a; k < b; k++) m = Math.max(m, Math.abs(chs[cc][k]));
    return m;
  }
  var out = { name: r.name, loop: r.loop, nominal: r.nominal, peak: peak, bad: bad, silent: first < 0 };
  if (first < 0) return out;
  out.dur = (last - first + 1) / sr;
  out.onset = first / sr - r.start;
  out.rms = rms(first, last + 1);
  out.endPeak = peakIn(n - sr * 0.02, n);                       // die letzten 20 ms der Wiedergabe
  if (r.loop) {
    var s0 = (r.start + 0.4) * sr, s1 = (r.start + r.nominal - 0.1) * sr;
    out.steady = rms(s0, s1);
    out.steadyPeak = peakIn(s0, s1);
    out.headPeak = peakIn(r.start * sr, (r.start + 0.002) * sr);  // die ersten 2 ms: Einblenden ohne Knacks
    out.tail = rms(n - sr * 0.08, n);
  }
  // Klangfarbe: Spektrum des klingenden Abschnitts (Mono-Summe)
  var a0 = first, len = Math.min(last - first + 1, 131072), size = 1;
  while (size < len) size <<= 1;
  var re = new Float64Array(size), im = new Float64Array(size), k2;
  for (i = 0; i < len; i++) { v = 0; for (c = 0; c < chs.length; c++) v += chs[c][a0 + i]; re[i] = v / chs.length; }
  fft(re, im);
  var tot = 0, cen = 0, b28 = 0, hi = 0, p, f;
  for (k2 = 1; k2 < size / 2; k2++) {
    p = re[k2] * re[k2] + im[k2] * im[k2]; f = k2 * sr / size;
    tot += p; cen += p * f;
    if (f >= 2000 && f < 8000) b28 += p;
    if (f >= 4000) hi += p;
  }
  out.centroid = tot > 0 ? cen / tot : 0;
  out.band2to8k = tot > 0 ? b28 / tot : 0;
  out.above4k = tot > 0 ? hi / tot : 0;
  return out;
};
window.__wav = function (r) {
  var chs = r.channels, n = chs[0].length, nc = chs.length, buf = new ArrayBuffer(44 + n * nc * 2), dv = new DataView(buf), i, c, o = 44;
  function str(at, s) { for (var k = 0; k < s.length; k++) dv.setUint8(at + k, s.charCodeAt(k)); }
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * nc * 2, true); str(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, nc, true); dv.setUint32(24, r.sampleRate, true); dv.setUint32(28, r.sampleRate * nc * 2, true);
  dv.setUint16(32, nc * 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * nc * 2, true);
  for (i = 0; i < n; i++) for (c = 0; c < nc; c++) { dv.setInt16(o, Math.max(-1, Math.min(1, chs[c][i])) * 32767, true); o += 2; }
  var u8 = new Uint8Array(buf), s = '';
  for (i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
/** Einen Klang mit mehreren Startwerten rendern: schlechtester Fall je Messgröße. */
window.__measure = async function (name, wantWav) {
  var seeds = [1, 2, 3], res = { name: name, error: null, raw: null, chain: null, wav: null, peakRaw: 0, peakChain: 0, rmsMin: Infinity };
  try {
    for (var i = 0; i < seeds.length; i++) {
      var r = await G.audio.render(name, { raw: true, seed: seeds[i] });
      var c = await G.audio.render(name, { seed: seeds[i] });
      if (!r || !c) { res.error = 'render() lieferte nichts'; return res; }
      var sr = window.__stats(r), sc = window.__stats(c);
      res.peakRaw = Math.max(res.peakRaw, sr.peak); res.peakChain = Math.max(res.peakChain, sc.peak);
      res.rmsMin = Math.min(res.rmsMin, sr.silent ? 0 : (sr.loop ? sr.steady : sr.rms));
      if (i === 0) { res.raw = sr; res.chain = sc; if (wantWav) res.wav = window.__wav(c); }
      else {
        res.raw.dur = Math.max(res.raw.dur || 0, sr.dur || 0); res.raw.durMin = Math.min(res.raw.durMin || res.raw.dur, sr.dur || 0);
        res.raw.bad += sr.bad; res.chain.bad += sc.bad; res.raw.silent = res.raw.silent || sr.silent;
        res.raw.endPeak = Math.max(res.raw.endPeak || 0, sr.endPeak || 0); res.chain.endPeak = Math.max(res.chain.endPeak || 0, sc.endPeak || 0);
      }
    }
  } catch (e) { res.error = String(e && e.stack || e); }
  return res;
};
`;

function pageHtml(variant) {
  const pre = {
    main: 'window.G = window.__makeBus(window.__baseG());',
    noac: 'window.__noSpy = true; delete window.AudioContext; delete window.webkitAudioContext; delete window.OfflineAudioContext; delete window.webkitOfflineAudioContext;'
      + ' window.G = window.__makeBus(window.__baseG());',
    throwac: 'window.__noSpy = true; window.__made = 0; window.AudioContext = function () { window.__made++; throw new Error("kein Ton heute"); }; window.webkitAudioContext = window.AudioContext;'
      + ' window.G = window.__makeBus(window.__baseG());',
    latebus: 'window.G = window.__baseG();',          // Bus fehlt beim Laden des Audiomoduls
  }[variant];
  const post = variant === 'latebus' ? '<script>window.__makeBus(window.G);</script>' : '';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>audio-test:${variant}</title></head>
<body style="margin:0"><div style="width:300px;height:300px">Klangtest</div>
<script>${STUB}</script>
<script>${pre}</script>
<script>${HELPERS}</script>
<script>${AUDIO_CODE}</script>
${post}
</body></html>`;
}

/* ---- Ablauf ------------------------------------------------------------------------ */
const failures = [];
const notes = [];
const fail = (m) => { failures.push(m); };
const check = (cond, m) => { if (!cond) fail(m); return !!cond; };
const fmt = (v, d = 3) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '–');

const pw = await loadPlaywright();
const browser = await pw.chromium.launch({ args: ['--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 393, height: 600 }, locale: 'de-DE' });
await context.route('http://elements.test/**', (route) => {
  const v = new URL(route.request().url()).pathname.replace(/^\//, '').replace(/\.html$/, '');
  route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(v) });
});

async function open(variant) {
  const page = await context.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(`[${variant}] pageerror: ${e.stack || e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${variant}] console.${m.type()}: ${m.text()}`); });
  await page.goto(`http://elements.test/${variant}.html`);
  await page.waitForLoadState('load');
  return { page, errs };
}
const sleep = (page, ms) => page.waitForTimeout(ms);
const info = (page) => page.evaluate(() => window.G.audio.info());

const rows = [];
let jsonOut = { sounds: [], live: {} };

try {
  /* ===== 1. Vor der ersten Geste =================================================== */
  const { page, errs } = await open('main');
  check(await page.evaluate(() => !!(window.G && window.G.audio && typeof window.G.audio.play === 'function')), 'G.audio fehlt nach dem Laden');
  for (const fn of ['unlock', 'play', 'loop', 'setVolume', 'setMute', 'ambience']) {
    check(await page.evaluate((f) => typeof window.G.audio[f] === 'function', fn), `G.audio.${fn} ist keine Funktion`);
  }
  let e1 = await page.evaluate(() => window.__fireAll().concat(window.__apiAll(false)));
  check(e1.length === 0, 'Vor dem Entsperren wirft etwas:\n  ' + e1.join('\n  '));
  let st = await info(page);
  check(st.state === 'none' && (await page.evaluate(() => window.__ctxs.length)) === 0,
    `Vor der ersten Geste darf kein AudioContext entstehen (Zustand: ${st.state})`);
  check(st.bound === true, 'Das Audiomodul hat sich nicht am Ereignisbus angemeldet');
  check(await page.evaluate(() => window.G.audio.play('clink')) === false, 'play() vor dem Entsperren sollte false liefern');

  /* ===== 2. Jeder Klang offline ====================================================== */
  const names = await page.evaluate(() => window.G.audio.names());
  for (const n of REQUIRED_SHOTS) check(names.shots.includes(n), `Einzelklang "${n}" (Spec §11) fehlt`);
  for (const n of REQUIRED_LOOPS) check(names.loops.includes(n), `Dauerklang "${n}" (Spec §11) fehlt`);
  if (WAV_DIR) fs.mkdirSync(WAV_DIR, { recursive: true });

  for (const name of [...names.shots, ...names.loops]) {
    const isLoop = names.loops.includes(name);
    const m = await page.evaluate(([n, w]) => window.__measure(n, w), [name, !!WAV_DIR]);
    const problems = [];
    if (m.error) problems.push('Ausnahme: ' + m.error);
    else {
      const r = m.raw, c = m.chain;
      if (r.bad || c.bad) problems.push('NaN in der Ausgabe');
      if (r.silent || c.silent) problems.push('still');
      const floor = RMS_MIN[name] ?? RMS_DEFAULT;
      if (!(m.rmsMin >= floor)) problems.push(`RMS ${fmt(m.rmsMin, 4)} unter ${floor}`);
      if (RMS_MAX[name] !== undefined && !((isLoop ? r.steady : r.rms) <= RMS_MAX[name])) problems.push(`RMS ${fmt(isLoop ? r.steady : r.rms, 4)} über ${RMS_MAX[name]} (soll sehr leise sein)`);
      if (!(m.peakRaw <= 1.0)) problems.push(`Rohspitze ${fmt(m.peakRaw)} > 1,0`);
      if (!(m.peakChain <= 1.0)) problems.push(`Spitze nach der Kette ${fmt(m.peakChain)} > 1,0 (Übersteuerung)`);
      if (PEAK_MAX[name] !== undefined && !(m.peakRaw <= PEAK_MAX[name])) problems.push(`Spitze ${fmt(m.peakRaw)} über ${PEAK_MAX[name]} (soll sehr leise sein)`);
      if (isLoop) {
        // 1,2 s an, dann ausblenden: muss vollständig verklingen und ohne Knacks einsetzen
        if (!(r.dur >= r.nominal - 0.35 && r.dur <= r.nominal + 0.65)) problems.push(`Dauer ${fmt(r.dur, 2)} s passt nicht zu ${fmt(r.nominal, 2)} s Einschaltzeit`);
        if (!(r.tail <= r.steady * 0.02)) problems.push(`blendet nicht aus (Ende ${fmt(r.tail, 5)} gegen ${fmt(r.steady, 5)})`);
        if (!(r.headPeak <= Math.max(r.steadyPeak * 0.25, 1e-4))) problems.push(`Einsatz knackt (erste 2 ms: ${fmt(r.headPeak, 4)})`);
        if (!(c.endPeak <= 2e-3)) problems.push('Kette klingt am Ende noch nach');
      } else {
        const [lo, hi] = DUR[name] || DUR_DEFAULT;
        if (!((r.durMin ?? r.dur) >= lo && r.dur <= hi)) problems.push(`Dauer ${fmt(r.dur, 3)} s außerhalb ${lo}–${hi} s`);
        if (!(r.nominal <= hi + 0.05)) problems.push(`geplante Dauer ${fmt(r.nominal, 3)} s über ${hi} s`);
        if (!(r.onset >= -0.001 && r.onset <= 0.03)) problems.push(`Einsatz bei ${fmt(r.onset, 4)} s statt sofort`);
        if (!(r.endPeak <= 1e-4)) problems.push('klingt am Ende der Wiedergabe noch (Knoten enden nicht)');
        if (name === 'level' && !(r.dur <= 1.2)) problems.push('Fanfare länger als 1,2 s');
      }
      const tone = TONE[name];
      if (tone) {
        if (tone.centroid && !(r.centroid >= tone.centroid[0] && r.centroid <= tone.centroid[1])) problems.push(`Klangschwerpunkt ${fmt(r.centroid, 0)} Hz außerhalb ${tone.centroid[0]}–${tone.centroid[1]} Hz`);
        if (tone.band2to8k !== undefined && !(r.band2to8k >= tone.band2to8k)) problems.push(`nur ${fmt(r.band2to8k * 100, 0)} % der Energie bei 2–8 kHz`);
        if (tone.above4k !== undefined && !(r.above4k <= tone.above4k)) problems.push(`${fmt(r.above4k * 100, 0)} % der Energie über 4 kHz (zu scharf)`);
      }
      if (WAV_DIR && m.wav) fs.writeFileSync(path.join(WAV_DIR, `${isLoop ? 'loop' : 'shot'}-${name}.wav`), Buffer.from(m.wav, 'base64'));
    }
    for (const p of problems) fail(`${name}: ${p}`);
    const r = m.raw || {};
    rows.push({
      name, art: isLoop ? 'Schleife' : 'einzeln', dur: r.dur, nominal: r.nominal, peakRaw: m.peakRaw, peakChain: m.peakChain,
      rms: isLoop ? r.steady : r.rms, centroid: r.centroid, ok: problems.length === 0, problems,
    });
  }
  jsonOut.sounds = rows;

  /* ===== 3. Stapeltest: Begrenzer ===================================================== */
  const pile = await page.evaluate(async () => {
    const list = ['bang3', 'bang3', 'bang3', 'bang3', 'bang2', 'bang2', 'sale', 'level', 'clink', 'clink', 'discover', 'buy'];
    const raw = window.__stats(await window.G.audio.render(list, { raw: true, seed: 5, vol: 1.5 }));
    const out = window.__stats(await window.G.audio.render(list, { seed: 5, vol: 1.5 }));
    const quiet = window.__stats(await window.G.audio.render(['clink', 'clink'], { seed: 5, vol: 0.05, spread: 0.6 })), quietRaw = window.__stats(await window.G.audio.render(['clink', 'clink'], { raw: true, seed: 5, vol: 0.05, spread: 0.6 }));
    const half = window.__stats(await window.G.audio.render('clink', { seed: 5, volume: 0.5 })), full = window.__stats(await window.G.audio.render('clink', { seed: 5, volume: 1 }));
    // Der Kompressor braucht nach dem Start des (Offline-)Kontexts einige Millisekunden; darum zählt der zweite Klang.
    return { raw: raw.peak, out: out.peak, bad: out.bad, gainQuiet: quiet.peak / quietRaw.peak, volRatio: half.peak / full.peak };
  });
  check(pile.raw > 1.2, `Stapeltest zu harmlos (Rohspitze ${fmt(pile.raw)}) – prüft den Begrenzer nicht`);
  check(pile.out <= 1.0 && !pile.bad, `Stapeltest: Spitze nach der Kette ${fmt(pile.out)} > 1,0`);
  check(pile.gainQuiet > 0.7 && pile.gainQuiet < 1.4, `Leises wird von der Kette verändert (Faktor ${fmt(pile.gainQuiet, 2)}, erwartet ≈ 1)`);
  check(pile.volRatio > 0.2 && pile.volRatio < 0.3, `Lautstärke 0,5 ergibt Faktor ${fmt(pile.volRatio, 3)} statt ≈ 0,25 (quadratische Kennlinie)`);
  rows.push({ name: '(Stapel: 12 laute Klänge)', art: 'Kette', dur: NaN, nominal: NaN, peakRaw: pile.raw, peakChain: pile.out, rms: NaN, centroid: NaN, ok: pile.out <= 1.0, problems: [] });
  jsonOut.pile = pile;

  /* ===== 4. Live ========================================================================= */
  await page.mouse.click(60, 60);
  const unlocked = await page.waitForFunction(() => window.G.audio.info().unlocked === true, null, { timeout: 4000 }).then(() => true).catch(() => false);
  st = await info(page);
  if (!unlocked) {
    fail(`Nach einem echten Klick läuft der AudioContext nicht (Zustand: ${st.state})`);
  } else {
    check((await page.evaluate(() => window.__ctxs.length)) === 1, 'Es sollte genau ein AudioContext entstanden sein');
    // a) alles feuern, nichts wirft, Stimmen bleiben begrenzt
    e1 = await page.evaluate(() => window.__fireAll());
    check(e1.length === 0, 'Live wirft ein Zuhörer:\n  ' + e1.join('\n  '));
    st = await info(page);
    check(st.voices > 0, 'Nach den Ereignissen klingt keine einzige Stimme');
    check(st.voices <= 12, `Mehr als 12 Stimmen gleichzeitig (${st.voices})`);
    await sleep(page, 2500);                       // erst ausklingen lassen: leise Klänge verdrängen keine lauten
    const burst = await page.evaluate(() => {
      const n = window.G.audio.names().shots; let max = 0, started = 0;
      for (let k = 0; k < 4; k++) for (let i = 0; i < n.length; i++) { if (window.G.audio.play(n[i], { vol: 0.2 + 0.03 * i })) started++; max = Math.max(max, window.G.audio.info().voices); }
      return { max, started };
    });
    check(burst.started >= 12, `Im Schwall starteten nur ${burst.started} Klänge`);
    check(burst.max <= 12, `Stimmenbegrenzung greift nicht (${burst.max} gleichzeitig)`);
    await sleep(page, 1800);
    st = await info(page);
    check(st.voices === 0, `Fertige Stimmen werden nicht abgeräumt (${st.voices} übrig)`);

    // b) Rühren: an, solange Ereignisse kommen; 250 ms danach aus
    const stir = await page.evaluate(async () => {
      const it = { id: 'i1', type: 'beaker100', surface: 'table' }, w = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 8; i++) { window.G.emit('stir', { item: it, energy: 0.3 + 0.08 * i, manual: true }); await w(40); }
      const during = window.G.audio.info();
      await w(520);
      const after = window.G.audio.info();
      await w(900);
      return { during: during.loops.stir, alive: during.loopsAlive, after: after.loops.stir, later: window.G.audio.info().loopsAlive };
    });
    check(stir.during === true && stir.alive >= 1, 'Rühr-Schleife läuft nicht, während stir-Ereignisse kommen');
    check(stir.after === false, 'Rühr-Schleife endet nicht, wenn 250 ms lang kein stir-Ereignis kommt');
    check(stir.later === 0, `Ausgeblendete Schleifen werden nicht abgebaut (${stir.later} übrig)`);

    // c) Reaktion: Sprudeln + Flamme, blendet von selbst aus
    const rx = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      window.G.emit('reaction', { rx: { fx: { bubbles: 2, flame: '#fff' } }, units: 1, start: true });
      await w(120);
      const a = window.G.audio.info().loops;
      await w(1000);
      const b = window.G.audio.info().loops;
      return { fizz: a.fizz, flame: a.flame, fizzAfter: b.fizz, flameAfter: b.flame };
    });
    check(rx.fizz === true && rx.flame === true, 'reaction startet Sprudeln/Flamme nicht');
    check(rx.fizzAfter === false && rx.flameAfter === false, 'Sprudeln/Flamme blenden nicht von selbst aus');

    // d) Gießen nach Art, Motor nach Schalter
    const pm = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), I = () => window.G.audio.info().loops, o = {};
      const a = { id: 'a', type: 'beaker100' }, b = { id: 'b', type: 'beaker100' }, s = { id: 's', type: 'stirrer' };
      window.G.emit('pour:start', { from: a, to: b, kind: 'liquid' }); o.liquid = I().pour && !I().grains;
      window.G.emit('pour:stop', { from: a }); o.liquidOff = !I().pour;
      window.G.emit('pour:start', { from: a, to: b, kind: 'solid' }); o.solid = I().grains && !I().pour;
      window.G.emit('pour:stop'); o.solidOff = !I().grains;
      window.G.emit('pour:start', { from: a, to: b, kind: 'gas' }); o.gas = I().gas === true;
      window.G.emit('pour:stop'); o.gasOff = !I().gas;
      window.G.emit('machine:toggle', { item: s, on: true }); await w(700); o.motor = I().motor === true && window.G.audio.info().loopsAlive >= 1;
      window.G.audio.setMute(true); await w(800); o.muteKills = window.G.audio.info().loopsAlive === 0 && window.G.audio.play('clink') === false;
      window.G.audio.setMute(false); await w(100); o.unmuteRestores = window.G.audio.info().loopsAlive >= 1 && I().motor === true;
      window.G.emit('machine:toggle', { item: s, on: false }); o.motorOff = I().motor === false;
      // eingeschalteter Rührer aus einem geladenen Spielstand
      window.G.state.items = [{ id: 'm9', type: 'stirrer', on: true }, { id: 'v1', type: 'beaker100', on: false }];
      window.G.emit('state:load', { reason: 'test' }); o.scan = I().motor === true;
      window.G.emit('item:remove', { item: window.G.state.items[0] }); o.removed = I().motor === false;
      window.G.state.items = [];
      return o;
    });
    for (const [k, v] of Object.entries(pm)) check(v === true, `Gießen/Motor/Stumm: Prüfung "${k}" schlug fehl`);

    // e) Einstellungen aus G.state.settings + Raumstimmung
    const se = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), o = {};
      window.G.state.settings = { sfx: 0.3, mute: true, ambience: true };
      window.G.emit('settings', { key: 'sfx' });
      let i = window.G.audio.info(); o.read = i.volume === 0.3 && i.mute === true && i.ambience === true && i.loops.room === true;
      window.G.state.settings = { sfx: 1, mute: false, ambience: true };
      window.G.emit('settings'); await w(150);
      i = window.G.audio.info(); o.room = i.loops.room === true && i.loopsAlive >= 1 && i.volume === 1 && i.mute === false;
      window.G.state.settings = { sfx: 1, mute: false, ambience: false };
      window.G.emit('settings'); await w(900);
      i = window.G.audio.info(); o.roomOff = i.loops.room === false && i.loopsAlive === 0;
      o.api = window.G.audio.ambience(true) === true && window.G.audio.info().loops.room === true && window.G.audio.ambience(false) === false;
      o.vol = window.G.audio.setVolume(0.4) === 0.4 && window.G.audio.setVolume('quatsch') === 0.4 && window.G.audio.setVolume(7) === 1;
      return o;
    });
    for (const [k, v] of Object.entries(se)) check(v === true, `Einstellungen/Raumstimmung: Prüfung "${k}" schlug fehl`);

    // f) Seite im Hintergrund → Kontext ruht; zurück → läuft weiter
    const vis = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), o = {};
      window.G.audio.loop('pour', true);
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange')); await w(300);
      o.suspended = window.__ctxs[0].state === 'suspended' && window.G.audio.info().loops.pour === false;
      o.silentCalls = window.G.audio.play('clink') === false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange')); await w(400);
      o.resumed = window.__ctxs[0].state === 'running' && window.G.audio.info().unlocked === true;
      return o;
    });
    for (const [k, v] of Object.entries(vis)) check(v === true, `Sichtbarkeit: Prüfung "${k}" schlug fehl`);

    // g) unterbrochener Kontext (wie iOS 'interrupted'): nächste Geste weckt ihn wieder
    await page.evaluate(() => window.__ctxs[0].suspend());
    check((await info(page)).unlocked === false, 'Angehaltener Kontext gilt noch als entsperrt');
    e1 = await page.evaluate(() => window.__fireAll().concat(window.__apiAll(false)));
    check(e1.length === 0, 'Bei angehaltenem Kontext wirft etwas:\n  ' + e1.join('\n  '));
    await page.mouse.click(60, 60);
    check(await page.waitForFunction(() => window.G.audio.info().unlocked === true, null, { timeout: 3000 }).then(() => true).catch(() => false),
      'Nach einer Unterbrechung weckt die nächste Geste den Kontext nicht');

    // h) hängender Kontext: resume() scheitert dauerhaft → nach einigen Gesten wird er ersetzt
    if (!flag('--quick')) {
      await page.evaluate(async () => { const c = window.__ctxs[0]; await c.suspend(); c.resume = () => Promise.reject(new Error('hängt')); });
      for (let i = 0; i < 5; i++) { await page.mouse.click(60, 60); await sleep(page, 1350); if ((await page.evaluate(() => window.__ctxs.length)) > 1) break; }
      const re = await page.evaluate(() => ({ n: window.__ctxs.length, info: window.G.audio.info() }));
      check(re.n === 2, `Hängender Kontext wurde nicht ersetzt (${re.n} Kontexte)`);
      check(re.info.unlocked === true, 'Ersatzkontext läuft nicht');
      check(await page.evaluate(() => window.G.audio.play('clink')) === true, 'Im Ersatzkontext startet kein Klang');
    } else notes.push('--quick: Prüfung „hängender Kontext“ übersprungen');

    // i) am Ende ist alles abgebaut
    await page.evaluate(() => { window.G.audio.stopAll(); window.G.audio.ambience(false); });
    await sleep(page, 1500);
    st = await info(page);
    check(st.voices === 0 && st.loopsAlive === 0, `Am Ende noch Knoten aktiv (Stimmen ${st.voices}, Schleifen ${st.loopsAlive})`);
    jsonOut.live = st;
  }
  check(errs.length === 0, 'Konsole/Seitenfehler:\n  ' + errs.join('\n  '));
  await page.close();

  /* ===== 5. Ohne AudioContext / werfender AudioContext / später Bus =========================== */
  for (const variant of ['noac', 'throwac']) {
    const v = await open(variant);
    const r = await v.page.evaluate(() => {
      const errs = window.__fireAll().concat(window.__apiAll(true));
      return { errs, info: window.G.audio.info(), unlock: window.G.audio.unlock(), play: window.G.audio.play('clink'), loop: window.G.audio.loop('pour', true), made: window.__made || 0 };
    });
    check(r.errs.length === 0, `[${variant}] wirft:\n  ` + r.errs.join('\n  '));
    check(r.unlock === false && r.play === false && r.info.unlocked === false, `[${variant}] sollte still bleiben (unlock ${r.unlock}, play ${r.play})`);
    await v.page.mouse.click(60, 60);
    await v.page.mouse.click(80, 80);
    await sleep(v.page, 200);
    const r2 = await v.page.evaluate(() => ({ errs: window.__fireAll().concat(window.__apiAll(true)), info: window.G.audio.info(), made: window.__made || 0 }));
    check(r2.errs.length === 0, `[${variant}] wirft nach Gesten:\n  ` + r2.errs.join('\n  '));
    check(r2.info.unlocked === false && r2.info.voices === 0, `[${variant}] sollte auch nach Gesten still sein`);
    if (variant === 'noac') {
      check(r2.info.available === false, '[noac] available sollte false sein');
      check(await v.page.evaluate(() => window.G.audio.render('clink').then((x) => x === null)), '[noac] render() sollte null liefern');
    } else {
      check(r2.made >= 1 && r2.made <= 4, `[throwac] Konstruktor wurde ${r2.made}-mal versucht (erwartet: wenige Versuche, dann Ruhe)`);
    }
    check(v.errs.filter((x) => /pageerror|console\.error/.test(x)).length === 0, `[${variant}] Seitenfehler:\n  ` + v.errs.join('\n  '));
    await v.page.close();
  }
  {
    const v = await open('latebus');
    await sleep(v.page, 400);
    const r = await v.page.evaluate(() => ({ bound: window.G.audio.info().bound, n: Object.keys(window.G._l || {}).length, errs: window.__fireAll() }));
    check(r.bound === true && r.n >= 15, `[latebus] Modul meldet sich nicht nachträglich am Bus an (bound ${r.bound}, ${r.n} Ereignisse)`);
    check(r.errs.length === 0, '[latebus] wirft:\n  ' + r.errs.join('\n  '));
    await v.page.mouse.click(60, 60);
    const ok = await v.page.waitForFunction(() => window.G.audio.info().unlocked === true, null, { timeout: 3000 }).then(() => true).catch(() => false);
    check(ok, '[latebus] entsperrt nicht per Geste');
    if (ok) {
      const voices = await v.page.evaluate(() => { window.G.emit('bang', { power: 3 }); return window.G.audio.info().voices; });
      check(voices >= 1, '[latebus] Busereignis erzeugt keinen Klang');
    }
    check(v.errs.length === 0, '[latebus] Konsole:\n  ' + v.errs.join('\n  '));
    await v.page.close();
  }
} catch (e) {
  fail('Testlauf abgebrochen: ' + (e && e.stack || e));
} finally {
  await browser.close();
}

/* ---- Ausgabe -------------------------------------------------------------------------- */
if (flag('--json')) {
  console.log(JSON.stringify({ ok: failures.length === 0, failures, notes, ...jsonOut }, null, 2));
} else {
  const head = ['Name', 'Art', 'Dauer s', 'geplant', 'Spitze roh', 'Spitze Kette', 'RMS', 'Schwerpkt Hz', ''];
  const lines = rows.map((r) => [r.name, r.art, fmt(r.dur, 3), fmt(r.nominal, 3), fmt(r.peakRaw, 3), fmt(r.peakChain, 3), fmt(r.rms, 4), fmt(r.centroid, 0), r.ok ? 'ok' : 'FEHLER']);
  const w = head.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)));
  const line = (cells) => cells.map((c, i) => (i < 2 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ');
  console.log(line(head));
  console.log(w.map((x) => '-'.repeat(x)).join('  '));
  for (const l of lines) console.log(line(l));
  console.log('\nDauer = hörbar bis −60 dB unter der Spitze; Schleifen: 1,2 s eingeschaltet, dann ausgeblendet (RMS = eingeschwungen).');
  console.log('Spitze roh = vor Kompressor/Begrenzer bei voller Lautstärke; Spitze Kette = am Ausgang.');
  if (WAV_DIR) console.log(`WAV-Dateien: ${path.resolve(WAV_DIR)}`);
  for (const n of notes) console.log('Hinweis: ' + n);
  if (failures.length) {
    console.log(`\n${failures.length} FEHLER:`);
    for (const f of failures) console.log(' - ' + f);
  } else {
    console.log(`\nOK: ${rows.length - 1} Klänge geprüft, Live- und Ausfallprüfungen bestanden.`);
  }
}
process.exit(failures.length ? 1 : 0);
