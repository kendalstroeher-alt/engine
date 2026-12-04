// Prüft das Handbuch.   node tools/play.mjs --dpr 1 --script tools/test-handbook.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.locator('.dialog button', { hasText: 'Ohne Einführung' }).click(); await h.sleep(200);
  await page.locator('#hud-book').click(); await h.sleep(400);
  await page.locator('.hb-open').click(); await h.sleep(500);
  ok(await ev(() => G.ui.currentSheet() === 'handbook'), 'Handbuch öffnet sich aus dem Laborbuch');
  let r = await ev(() => ({ cards: document.querySelectorAll('.hb-box .entry').length, rx: G.REACTIONS.length, pr: G.PRODUCTS.length,
    dev: Object.values(G.ITEM_TYPES).filter((T) => T.kind === 'machine').length, undef: /undefined|\bNaN\b|\[object/.test(document.querySelector('.hb-box').innerText) }));
  ok(r.cards === r.rx + r.pr + r.dev + 9, 'Zeigt alle ' + r.rx + ' Vorgänge, ' + r.pr + ' Rezepte, ' + r.dev + ' Geräte und 9 Grundlagen (' + r.cards + ' Karten)');
  ok(!r.undef, 'Kein „undefined“ oder kaputter Text im Handbuch');
  await page.locator('#hb-search').fill('knallgas'); await h.sleep(300);
  r = await ev(() => ({ n: document.querySelectorAll('.hb-box .entry').length, t: document.querySelector('.hb-box').innerText }));
  ok(r.n >= 1 && r.n < 6 && /Reaktionskammer/.test(r.t) && /Zünd/.test(r.t), 'Suche „Knallgas“: nennt Kammer und Zündfunke (' + r.n + ' Treffer)');
  await page.locator('#hb-search').fill('xyzzy'); await h.sleep(200);
  ok(/noch nicht untersucht/.test(await page.locator('.hb-box').innerText()), 'Ohne Treffer: ehrlicher Hinweis');
  await page.locator('#hb-search').fill(''); await page.locator('.fchip[data-f="now"]').click(); await h.sleep(300);
  r = await ev(() => { const shown = document.querySelectorAll('.hb-box .entry').length; const can = G.REACTIONS.filter(G.handbook.canDo); return { shown, can: can.length, total: G.REACTIONS.length, ids: can.map((x) => x.id) }; });
  ok(r.shown === r.can && r.can > 0 && r.can < r.total, '„Jetzt möglich“ zeigt nur Machbares (' + r.can + ' von ' + r.total + ')');
  // Stichprobe: was als möglich gilt, läuft wirklich – ohne Gerät, nur mit dem, was da ist
  r = await ev(() => {
    const out = [];
    for (const rx of G.REACTIONS.filter(G.handbook.canDo).filter((x) => x.where === 'vessel' && !(x.needs && (x.needs.minTemp || x.needs.flame || x.needs.spark)) && !(x.catalysts && x.catalysts.length)).slice(0, 6)) {
      const v = G.dev.find('beaker100'); G.chem.empty(v);
      if (rx.inputs.some((i) => [].concat(i.phase).includes('dissolved'))) G.chem.add(v, 'h2o', 40, 'liquid');
      rx.inputs.forEach((i) => G.chem.add(v, i.id, 4 * i.n, [].concat(i.phase)[0] === 'dissolved' ? undefined : [].concat(i.phase)[0]));
      v.stir = 1; const before = !!G.state.discoveries.reactions[rx.id];
      for (let k = 0; k < 30; k++) { v.stir = 1; G.dev.ff(1); }
      out.push(rx.id + ':' + (before || G.state.discoveries.reactions[rx.id] ? 'ok' : 'nichts'));
    }
    return out;
  });
  ok(r.length > 0 && r.every((x) => x.endsWith(':ok')), 'Stichprobe läuft wirklich ab: ' + r.join(' '));
  await page.locator('.fchip[data-f="dev"]').click(); await h.sleep(200);
  ok(/Abfüllautomat/.test(await page.locator('.hb-box').innerText()) && /Laden: /.test(await page.locator('.hb-box').innerText()), 'Geräte mit Preis und Stufe');
  console.log(log.join('\n')); console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
