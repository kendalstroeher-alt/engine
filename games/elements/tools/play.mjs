#!/usr/bin/env node
// Entwickler-Harness: baut das Spiel in eine temporäre Datei, öffnet es in
// Headless-Chromium mit iPhone-Abmessungen, führt optional Code/Skripte aus
// und macht einen Screenshot. Meldet Konsolen- und Seitenfehler.
//
//   node tools/play.mjs --out /pfad/shot.png
//   node tools/play.mjs --eval "G.dev.snapshot()"            (Ergebnis wird als JSON gedruckt)
//   node tools/play.mjs --script tools/mein-test.mjs         (export default async ({page, h, args}) => {...})
// Optionen:
//   --w 393 --h 852 --dpr 2     Viewport (Standard: iPhone 16 Hochformat, 393x852 @2)
//   --touch                      Touch-Emulation (hasTouch + isMobile)
//   --wait 400                   ms warten vor Screenshot
//   --html datei.html            vorhandene Datei statt frischem Build verwenden
//   --fresh                      (Standard) leerer Speicher; --storage datei.json lädt/speichert localStorage
//   --allow-errors               Exit-Code 0 trotz Seitenfehlern
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Playwright ist global installiert; ESM-Importe sehen NODE_PATH nicht, require schon.
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };

const W = +opt('--w', 393), H = +opt('--h', 852), DPR = +opt('--dpr', 2);
let htmlPath = opt('--html', null);
if (!htmlPath) {
  htmlPath = path.join(os.tmpdir(), `elements-build-${process.pid}.html`);
  try { execFileSync('node', [path.join(ROOT, 'build.mjs'), '--out', htmlPath], { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { process.stderr.write(String(e.stderr || e)); process.stdout.write(String(e.stdout || '')); process.exit(1); }
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H }, deviceScaleFactor: DPR,
  hasTouch: flag('--touch'), isMobile: flag('--touch'),
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  locale: 'de-DE',
});
const storageFile = opt('--storage', null);
if (storageFile && fs.existsSync(storageFile)) {
  const data = JSON.parse(fs.readFileSync(storageFile, 'utf8'));
  await context.addInitScript((d) => { try { for (const k in d) localStorage.setItem(k, d[k]); } catch (e) {} }, data);
}
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); else if (flag('--verbose')) console.log(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));

await page.goto(pathToFileURL(htmlPath).href);
const ready = await page.waitForFunction(() => window.G && window.G.ready === true, null, { timeout: 20000 }).then(() => true).catch(() => false);
if (!ready) errors.push('G.ready wurde nicht innerhalb von 20 s true');

// ---- Helfer für Skripte ------------------------------------------------------------
const h = {
  W, H,
  sleep: (ms) => page.waitForTimeout(ms),
  ev: (fn, arg) => page.evaluate(fn, arg),
  /** Bildschirmposition (CSS-px) der Mitte eines Gegenstands: G.dev.screenPos(id) -> {x,y} */
  pos: (id) => page.evaluate((i) => window.G.dev.screenPos(i), id),
  tap: async (pt) => { await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.waitForTimeout(40); await page.mouse.up(); await page.waitForTimeout(60); },
  /** Ziehen mit der Maus (Pointer Events). hold = ms am Ziel halten, bevor losgelassen wird. */
  drag: async (from, to, { steps = 14, hold = 0, release = true } = {}) => {
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.waitForTimeout(30);
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
      await page.waitForTimeout(16);
    }
    if (hold) await page.waitForTimeout(hold);
    if (release) { await page.mouse.up(); await page.waitForTimeout(60); }
  },
  /** Echte Touch-Events über CDP (benötigt --touch). points: [{x,y}] */
  touch: async (type, points) => {
    const cdp = h._cdp || (h._cdp = await context.newCDPSession(page));
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i })) });
  },
  shot: (file) => page.screenshot({ path: file }),
  storage: () => page.evaluate(() => { const o = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } } catch (e) {} return o; }),
  reload: async () => { await page.reload(); await page.waitForFunction(() => window.G && window.G.ready === true, null, { timeout: 20000 }); },
  errors,
};

let exit = 0;
try {
  const ev = opt('--eval', null);
  if (ev) {
    const res = await page.evaluate(async (code) => { const r = await (0, eval)(code); return r === undefined ? null : r; }, ev);
    console.log(typeof res === 'string' ? res : JSON.stringify(res, null, 2));
  }
  const script = opt('--script', null);
  if (script) {
    const mod = await import(pathToFileURL(path.resolve(script)).href);
    const out = await mod.default({ page, context, h, args });
    if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
  }
} catch (e) {
  console.error('HARNESS-FEHLER: ' + (e.stack || e));
  exit = 3;
}
await page.waitForTimeout(+opt('--wait', 250));
const out = opt('--out', null);
if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); await page.screenshot({ path: out }); console.log('Screenshot: ' + out); }
if (storageFile) fs.writeFileSync(storageFile, JSON.stringify(await h.storage()));
await browser.close();
if (!opt('--html', null)) { try { fs.unlinkSync(htmlPath); } catch (e) {} }
if (errors.length) {
  console.error(`\n${errors.length} SEITENFEHLER:`); for (const e of errors.slice(0, 20)) console.error(' - ' + e);
  if (!flag('--allow-errors') && exit === 0) exit = 2;
}
process.exit(exit);
