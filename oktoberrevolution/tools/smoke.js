// Rauchtest: lädt das Spiel in Headless-Chromium (WebGL2 via SwiftShader), startet Szenen,
// sammelt Konsolenfehler und speichert Screenshots.
//   node tools/smoke.js <html> <ausgabeordner> [szenen,...]
// Szenen: title | open (Freie Welt) | m<N> (Kampagnenmission N, z. B. m0) | strat
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const [html, out, scenesArg] = process.argv.slice(2);
  const scenes = (scenesArg || 'title,open,m0').split(',');
  fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  for (const sc of scenes) {
    const pg = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${sc}] ${m.type()}: ${m.text().slice(0, 300)}`); });
    pg.on('pageerror', e => errs.push(`[${sc}] PAGEERROR: ${String(e.message).slice(0, 300)}`));
    await pg.goto('file://' + path.resolve(html));
    await pg.waitForTimeout(1500);
    if (sc === 'open') { await pg.click('#bOpen'); await pg.waitForTimeout(500); const go = await pg.$('#bGo'); if (go && await go.isVisible()) await go.click(); }
    else if (/^m\d+$/.test(sc)) { await pg.evaluate(n => window.__okt.go(n, 'a'), +sc.slice(1)); }
    else if (sc === 'strat') { await pg.evaluate(() => window.__okt.strat()); }
    await pg.waitForTimeout(sc === 'title' ? 500 : 6000);
    await pg.screenshot({ path: path.join(out, sc + '.png') });
    const info = await pg.evaluate(() => { const o = window.__okt; return o ? { run: o.G.run, units: o.G.units.length, hk: JSON.stringify(o.G.hkStats || {}).slice(0, 400), fps: o.E && o.E.res } : null; });
    console.log(sc, JSON.stringify(info));
    await pg.close();
  }
  await br.close();
  console.log(errs.length ? 'FEHLER/WARNUNGEN:\n' + [...new Set(errs)].join('\n') : 'KEINE Konsolenfehler');
})().catch(e => { console.error(e); process.exit(1); });
