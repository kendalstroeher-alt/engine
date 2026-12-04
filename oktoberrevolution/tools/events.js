// Testet den Einsatz-Regisseur: startet eine Mission, löst jedes Ereignis aus, prüft Fehler, macht Screenshots.
//   node tools/events.js <html> <ausgabeordner> [missionsnummer]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const [html, out, mis] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true }); const mi = +(mis || 2);
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); pg.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 300)));
  await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1200);
  await pg.evaluate(n => window.__okt.go(n, 'a'), mi); await pg.waitForTimeout(4500);
  const R = {};
  for (const ev of ['supply', 'wounded', 'officer', 'mgnest', 'barrage', 'ambush', 'counter', 'reinf', 'weather', 'radio', 'decision']) {
    R[ev] = await pg.evaluate(e => window.__okt.director.force(e), ev); await pg.waitForTimeout(ev === 'barrage' ? 3800 : 1600); await pg.screenshot({ path: path.join(out, ev + '.png') });
    if (ev === 'decision') { await pg.keyboard.press('1'); await pg.waitForTimeout(500); }
  }
  await pg.waitForTimeout(6000);
  console.log(JSON.stringify(R), JSON.stringify(await pg.evaluate(() => ({ s: window.__okt.director.summary(), hk: window.__okt.G.hkStats, units: window.__okt.G.units.length }))));
  console.log(errs.length ? 'FEHLER:\n' + [...new Set(errs)].join('\n') : 'keine Konsolenfehler'); await br.close();
})();
