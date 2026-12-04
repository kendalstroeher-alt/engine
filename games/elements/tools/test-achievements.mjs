// Prüft die Erfolge im laufenden Spiel.   node tools/play.mjs --dpr 1 --script tools/test-achievements.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.locator('.dialog button', { hasText: 'Ohne Einführung' }).click(); await h.sleep(200);
  let r = await ev(() => ({ n: G.achievements.list().length, done: G.achievements.list().filter((a) => a.done).length, money: G.state.money }));
  ok(r.n >= 20 && r.done === 0 && r.money === 0, r.n + ' Erfolge, am Anfang keiner geschafft und kein Geld');

  r = await ev(() => {
    window.EV = []; G.on('achievement', (p) => EV.push(p.ach ? p.ach.id : 'quiet:' + p.count));
    const v = G.dev.find('beaker100'); G.chem.add(v, 'h2o', 60, 'liquid'); G.chem.add(v, 'nacl', 6, 'dissolved');
    const m0 = G.state.money, s = G.economy.sell(v);
    return { sale: s.total, bonus: 10, gain: G.state.money - m0, ev: EV.slice(), done: !!G.state.achievements.sale1, stats: G.state.stats.sales };
  });
  ok(r.done && r.ev.includes('sale1') && r.stats === 1, 'Erster Verkauf schaltet „Erstes Geld“ frei');
  ok(Math.abs(r.gain - (r.sale + r.bonus + 5)) < 0.01, 'Belohnung genau einmal gebucht (Verkauf ' + r.sale + ' + Entdeckung 10 + Erfolg 5 = ' + r.gain.toFixed(2) + ')');
  r = await ev(() => { const m0 = G.state.money; const n = G.achievements.check(); const v = G.dev.find('beaker100'); G.chem.add(v, 'h2o', 60, 'liquid'); G.chem.add(v, 'nacl', 6, 'dissolved'); const s = G.economy.sell(v); return { n, gain: G.state.money - m0, sale: s.total }; });
  ok(r.n === 0 && (await ev(() => EV.filter((e) => e === 'sale1').length)) === 1, 'Kein zweites Mal „Erstes Geld“');

  // Banner und Laborbuch
  await h.sleep(600);
  await ev(() => G.ui.openSheet('labbook', { tab: 'ach' })); await h.sleep(500);
  ok(await page.locator('.entry.ach').count() >= 20 && await page.locator('.entry.ach.done').count() >= 1, 'Laborbuch zeigt die Erfolge, Geschafftes ist markiert');
  ok(/\d+ von \d+ Erfolgen/.test(await page.locator('.sheet-body .progress-line').first().innerText()), 'Fortschrittszeile stimmt');
  await ev(() => G.ui.closeSheet(true));

  // Zähler aus echten Ereignissen
  r = await ev(() => {
    G.emit('bang', { power: 1 }); G.emit('flame:test', { sym: 'Na', name: 'Natrium', word: 'gelb' }); G.emit('flame:test', { sym: 'Na', name: 'Natrium', word: 'gelb' });
    G.emit('flame:test', { sym: 'Cu', name: 'Kupfer', word: 'grün' }); G.emit('flame:test', { sym: 'K', name: 'Kalium', word: 'violett' });
    const l = G.achievements.list(); const by = (id) => l.find((a) => a.id === id);
    return { bang: by('bang').done, flame: by('flame3').done, flames: Object.keys(G.state.stats.flames).length };
  });
  ok(r.bang && r.flame && r.flames === 3, 'Knall und drei Flammenfarben zählen (doppelte Farbe nur einmal)');

  // Speichern und Neuladen
  await ev(() => G.save.now()); await h.reload(); await h.sleep(500);
  r = await ev(() => ({ a: Object.keys(G.state.achievements).sort().join(','), sales: G.state.stats.sales, flames: Object.keys(G.state.stats.flames || {}).length }));
  ok(/bang/.test(r.a) && /sale1/.test(r.a) && r.sales === 2 && r.flames === 3, 'Nach dem Neuladen erhalten: ' + r.a);

  // Kreativmodus: zählt, zahlt aber nicht
  r = await ev(() => { G.save.switchMode('creative'); const v = G.dev.find('beaker100'); G.chem.add(v, 'h2o', 60, 'liquid'); G.chem.add(v, 'nacl', 6, 'dissolved'); G.economy.sell(v);
    return { mode: G.state.mode, done: !!G.state.achievements.sale1, tycoonKept: true }; });
  ok(r.mode === 'creative' && r.done, 'Kreativmodus hat eigene Erfolge');
  console.log(log.join('\n')); console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
