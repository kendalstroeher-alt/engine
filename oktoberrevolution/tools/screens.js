// Fotografiert alle Menü-/Spielbildschirme (1280x720 und Hochkant-Handy) in einen Ordner.
//   node tools/screens.js <html> <ausgabeordner> [bildschirme,...]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const [html, out, only] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const want = only ? only.split(',') : ['title', 'camp', 'brief', 'ward', 'arch', 'saves', 'cfg', 'hud', 'pause', 'result', 'strat', 'open'];
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const errs = [];
  async function fresh(vp) { const pg = await (await br.newContext({ viewport: vp || { width: 1280, height: 720 } })).newPage();
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 240)); }); pg.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 240)));
    await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1200); return pg; }
  const shot = async (pg, n) => { await pg.waitForTimeout(700); await pg.screenshot({ path: path.join(out, n + '.png') }); };
  for (const sc of want) { const pg = await fresh();
    try {
      if (sc === 'title') {}
      else if (sc === 'camp') { await pg.click('#bStart'); }
      else if (sc === 'brief') { await pg.click('#bStart'); await pg.waitForTimeout(300); await pg.click('#chaps button >> nth=0'); await pg.waitForTimeout(300); const sk = await pg.$('#stSkip'); if (sk && await sk.isVisible()) await sk.click(); }
      else if (sc === 'ward') await pg.click('#bWard');
      else if (sc === 'arch') await pg.click('#bArch');
      else if (sc === 'saves') await pg.click('#bSave');
      else if (sc === 'cfg') await pg.click('#bCfg');
      else if (sc === 'hud') { await pg.evaluate(() => window.__okt.go(2, 'a')); await pg.waitForTimeout(5000); }
      else if (sc === 'pause') { await pg.evaluate(() => window.__okt.go(2, 'a')); await pg.waitForTimeout(2500); await pg.click('#pBtn'); }
      else if (sc === 'result') { await pg.evaluate(() => window.__okt.go(2, 'a')); await pg.waitForTimeout(2500); await pg.evaluate(() => window.__okt.G.end(true)); await pg.waitForTimeout(4500); }
      else if (sc === 'strat') await pg.evaluate(() => window.__okt.strat());
      else if (sc === 'open') { await pg.click('#bOpen'); await pg.waitForTimeout(600); const b = await pg.$('#o0, .dlg button'); }
      await shot(pg, sc);
    } catch (e) { errs.push(sc + ': ' + String(e.message).split('\n')[0]); }
    await pg.close(); }
  if (!only) { const pg = await fresh({ width: 390, height: 780 }); await pg.evaluate(() => window.__okt.go(2, 'a')); await pg.waitForTimeout(4000); await shot(pg, 'phone-hud'); await pg.close(); }
  await br.close(); console.log(errs.length ? 'FEHLER:\n' + [...new Set(errs)].join('\n') : 'keine Konsolenfehler');
})();
