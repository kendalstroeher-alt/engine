// Dauertest ohne Bildausgabe: spielt jede Kampagnenmission mehrere Minuten Simulationszeit durch (Spieler steht still),
// sammelt Ausnahmen, Regie-Ereignisse und Modulfehler.   node tools/soak.js <html> [sekunden] [von] [bis]
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [html, secArg, fromArg, toArg] = process.argv.slice(2); const secs = +(secArg || 240), from = +(fromArg || 0), to = +(toArg || 37);
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await (await br.newContext({ viewport: { width: 960, height: 540 } })).newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 240)); }); pg.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 240)));
  await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1000);
  for (let mi = from; mi <= to; mi++) {
    const r = await pg.evaluate(async ({ mi, secs }) => { const O = window.__okt, G = O.G; const M = O.W.MISSIONS[mi]; if (!M || M.mode === 'open') return { mi, skip: true };
      try { O.go(mi, 'a'); } catch (e) { return { mi, err: 'go: ' + e.message }; } await new Promise(r => setTimeout(r, 300));
      let steps = 0, thrown = null; const p = G.p;
      try { for (let t = 0; t < secs; t += 0.05) { if (G.over) break; if (p && p.hp < 40) p.hp = p.max; G.update(0.05); steps++; } } catch (e) { thrown = String(e && e.stack || e).slice(0, 300); }
      const d = O.director && O.director.summary(); return { mi, key: M.key, mode: M.mode, simT: Math.round(steps * 0.05), over: G.over, units: G.units.length, parts: G.parts.length, dir: d && { won: d.won, lost: d.lost, cnt: d.cnt }, hk: JSON.stringify(G.hkStats || {}).slice(0, 200), thrown }; }, { mi, secs });
    console.log(JSON.stringify(r));
  }
  console.log(errs.length ? 'FEHLER:\n' + [...new Set(errs)].join('\n') : 'keine Konsolenfehler'); await br.close();
})();
