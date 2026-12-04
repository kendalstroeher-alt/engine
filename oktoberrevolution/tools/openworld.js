// Freie Welt: starten, Auswahl bestätigen, mehrere Minuten simulieren (Spieler läuft umher), Fehler und Wetterzyklus prüfen.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => { const [html, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 240)); }); pg.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 240)));
  await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1000);
  await pg.click('#bOpen'); for (let i = 0; i < 10; i++) { await pg.waitForTimeout(900); const on = await pg.$('#hm.on .bx button'); if (!on) { if (i > 2) break; continue; } await on.click(); }
  await pg.waitForTimeout(800);
  const r = await pg.evaluate(async () => { const O = window.__okt, G = O.G, seen = new Set(); let steps = 0, thrown = null; const p = G.p;
    try { for (let t = 0; t < 420; t += 0.05) { if (G.over) break; if (p.hp < 50) p.hp = p.max; p.x += Math.sin(t * 0.2) * 0.05; p.z += Math.cos(t * 0.2) * 0.05; G.update(0.05); steps++; if (G.m.wx) seen.add(G.m.wx); } } catch (e) { thrown = String(e && e.stack || e).slice(0, 400); }
    return { sim: Math.round(steps * 0.05), wxSeen: [...seen], units: G.units.length, open: G.open, hk: JSON.stringify(G.hkStats || {}).slice(0, 200), thrown }; });
  console.log(JSON.stringify(r)); await pg.waitForTimeout(1500); await pg.screenshot({ path: path.join(out, 'open.png') });
  console.log(errs.length ? 'FEHLER:\n' + [...new Set(errs)].join('\n') : 'keine Konsolenfehler'); await br.close(); })();
