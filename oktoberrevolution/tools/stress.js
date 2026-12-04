// Belastungstest: echter AudioContext, niedrige Gesundheit, Explosionen in der Nähe, Tod, Wiederbelebung, Ergebnisbildschirm mit Lagebilanz.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => { const [html, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 240)); }); pg.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 240)));
  await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1000); await pg.click('#bStart'); await pg.waitForTimeout(300);
  await pg.evaluate(() => { const O = window.__okt; O.A.init(); O.go(2, 'a'); }); await pg.waitForFunction(() => window.__okt.G.run && window.__okt.G.p, null, { timeout: 30000 }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => { const O = window.__okt, G = O.G, A = O.A, P = G.p, out = {};
    out.ctx = A.ctx && A.ctx.state; P.hp = 18; for (let i = 0; i < 100; i++) G.update(0.05); out.low = { hp: P.hp, beatAt: !!A.fx152 };
    G.explode(P.x + 3, 0, P.z + 2, 6, 80, 1); G.explode(P.x - 20, 0, P.z + 30, 6, 80, 1); for (let i = 0; i < 40; i++) G.update(0.05); out.afterBoom = { hp: Math.round(P.hp), dead: P.dead };
    P.hp = 0.5; P.dead = 0; G.explode(P.x, 0, P.z, 7, 400, 1); for (let i = 0; i < 100; i++) G.update(0.05); out.dead = P.dead; for (let i = 0; i < 120; i++) G.update(0.05); out.alive = { dead: P.dead, hp: Math.round(P.hp) };
    O.director.force('supply'); const c = O.director.st.objs[0]; P.x = c.x; P.z = c.z; for (let i = 0; i < 10; i++) G.update(0.05); out.dir = O.director.summary(); P.hp = P.max; G.end(true); for (let i = 0; i < 400 && window.__okt.screen === 'hud'; i++) G.update(0.05); return out; });
  await pg.waitForTimeout(9000); const rs = await pg.evaluate(() => document.getElementById('rS').textContent.replace(/\s+/g, ' ') + ' @ ' + window.__okt.screen);
  console.log(JSON.stringify(r)); console.log('Ergebnis:', rs); await pg.screenshot({ path: path.join(out, 'result.png') });
  console.log(errs.length ? 'FEHLER:\n' + [...new Set(errs)].join('\n') : 'keine Konsolenfehler'); await br.close(); })();
