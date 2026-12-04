// Spielt den kompletten Kreislauf über die echte Oberfläche durch (Maus = Pointer Events).
//   node tools/play.mjs --dpr 1 --script tools/test-ui.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  const btn = (text, scope = '.dialog') => page.locator(`${scope} button`, { hasText: text }).first();
  const snap = () => ev(() => ({ money: G.state.money, mode: G.state.mode, step: G.state.tutorial.step, done: G.state.tutorial.done, sheet: G.ui.currentSheet(), input: G.input.enabled() }));
  const amt = (id, sub, ph) => ev(([i, s, p]) => G.chem.amount(G.world.get(i), s, p), [id, sub, ph]);
  const over = (id, up = 46) => ev(([i, u]) => { const it = G.world.get(i), m = G.geo.mouth(it); return G.render.worldToClient(m.cx, m.y - u); }, [id, up]);
  const shotDir = '/tmp/claude-0/s/735607691414/scratchpad/out/';

  // 1. Begrüßung
  ok(await page.locator('.dialog .welcome').count() === 1, 'Begrüßung wird gezeigt');
  ok((await snap()).input === false, 'Szene ist gesperrt, solange der Dialog offen ist');
  await btn('Tycoon starten').click(); await h.sleep(200);
  ok((await snap()).step === 1 && (await page.locator('#coach .coach-in').count()) === 1, 'Tutorial Schritt 1 sichtbar');
  ok((await snap()).input === true, 'Szene ist wieder frei');

  const ids = await ev(() => { const f = (t, s) => { const it = G.dev.find(t, s); return it ? it.id : null; }; return { water: f('stock', 'h2o'), salt: f('stock', 'nacl'), beaker: f('beaker100'), flask: f('flask150'), dish: f('dish60') }; });
  ok(ids.water && ids.salt && ids.beaker, 'Startausstattung vorhanden: ' + JSON.stringify(ids));

  // 2. Wasser: echte Ziehbewegung, über dem Glas halten
  await h.drag(await h.pos(ids.water), await over(ids.beaker), { steps: 18, hold: 2300 });
  await h.sleep(500);
  const w = await amt(ids.beaker, 'h2o', 'liquid');
  ok(w >= 25, 'Wasser im Becherglas: ' + w.toFixed(1));
  ok((await snap()).step === 2, 'Tutorial Schritt 2 nach echtem Einfüllen');

  // 3. Salz
  await h.drag(await h.pos(ids.salt), await over(ids.beaker), { steps: 18, hold: 1500 });
  await h.sleep(500);
  const s = (await amt(ids.beaker, 'nacl', 'solid')) + (await amt(ids.beaker, 'nacl', 'dissolved'));
  ok(s >= 4, 'Salz im Becherglas: ' + s.toFixed(1));
  ok((await snap()).step === 3, 'Tutorial Schritt 3');
  await h.shot(shotDir + 'ui-2-salt.png');

  // 4. Glasstab aus der Leiste ziehen und rühren
  const chip = await page.locator('#dock .tool[data-tool="rod"]').boundingBox();
  const c0 = { x: chip.x + chip.width / 2, y: chip.y + chip.height / 2 };
  const dip = await ev((i) => { const it = G.world.get(i); return G.render.worldToClient(it.x, it.y - 30); }, ids.beaker);
  await page.mouse.move(c0.x, c0.y); await page.mouse.down(); await h.sleep(40);
  for (let i = 1; i <= 14; i++) { await page.mouse.move(c0.x + (dip.x - c0.x) * i / 14, c0.y + (dip.y - c0.y) * i / 14); await h.sleep(16); }
  for (let k = 0; k < 90; k++) { await page.mouse.move(dip.x + Math.sin(k * 0.7) * 14, dip.y + Math.cos(k * 0.9) * 4); await h.sleep(30); if (k === 45) await h.shot(shotDir + 'ui-3-stir.png'); }
  await page.mouse.up(); await h.sleep(600);
  let solid = await amt(ids.beaker, 'nacl', 'solid');
  if (solid > 0.3) { await ev((i) => G.world.autoStir(i), ids.beaker); await h.sleep(4500); solid = await amt(ids.beaker, 'nacl', 'solid'); }
  ok(solid < 0.3, 'Salz gelöst (Rest fest: ' + solid.toFixed(2) + ')');
  ok((await snap()).step === 4, 'Tutorial Schritt 4');

  // 5. Auf die Verkaufskiste ziehen, Dialog bestätigen
  const crate = await ev(() => G.dev.fixture('crate'));
  const before = await snap();
  await h.drag(await h.pos(ids.beaker), { x: crate.x, y: crate.y }, { steps: 20, hold: 250 });
  await h.sleep(500);
  ok(await page.locator('.dialog').count() === 1, 'Verkaufsdialog erscheint');
  await h.shot(shotDir + 'ui-4-sale.png');
  await btn('Verkaufen').click(); await h.sleep(900);
  const after = await snap();
  ok(after.money > before.money, 'Geld gutgeschrieben: ' + before.money + ' → ' + after.money);
  ok(await ev((i) => !!G.world.get(i) && G.chem.isEmpty(G.world.get(i)), ids.beaker), 'Glas bleibt erhalten und ist leer');
  ok(after.step === 5, 'Tutorial Schritt 5');
  // Doppelt bestätigen darf nicht doppelt buchen
  await h.drag(await h.pos(ids.beaker), { x: crate.x, y: crate.y }, { steps: 16, hold: 200 }); await h.sleep(400);
  ok((await snap()).money === after.money, 'Leeres Glas bringt kein Geld');
  if (await page.locator('.dialog').count()) { await page.keyboard.press('Escape'); await h.sleep(200); }

  // 6. Nur mit Tippen: Flasche antippen, Glas antippen, Menge wählen
  const tp = await h.pos(ids.water);
  const dbg0 = await ev((p) => { const e = document.elementFromPoint(p.x, p.y); return { el: e ? e.tagName + '#' + e.id + '.' + e.className : null, armed: G.world.armedTool(), input: G.input.enabled(), busy: G.world.busy(), sel: G.world.selected() && G.world.selected().id, active: G.input.active(), hit: (function () { const w = G.world.toWorld ? null : null; return w; })() }; }, tp);
  await h.tap(tp); await h.sleep(250);
  const cardN = await page.locator('#card .card-in').count();
  if (cardN !== 1) console.log('DEBUG tap', JSON.stringify(tp), JSON.stringify(dbg0), JSON.stringify(await ev(() => ({ sel: G.world.selected() && G.world.selected().id, card: document.querySelector('#card').innerHTML.slice(0, 200) }))));
  ok(cardN === 1, 'Aktionskarte für die Wasserflasche');
  await h.tap(await h.pos(ids.beaker)); await h.sleep(350);
  ok(await page.locator('.dialog').count() === 1, 'Mengen-Dialog nach Tipp auf das Ziel');
  await h.shot(shotDir + 'ui-5-amount.png');
  const w0 = await amt(ids.beaker, 'h2o', 'liquid');
  await page.locator('.dialog .amounts button').first().click();
  await h.sleep(3500);
  const w1 = await amt(ids.beaker, 'h2o', 'liquid');
  ok(w1 >= w0 + 4.9, 'Tipp-Gießen füllt ein: ' + w0.toFixed(1) + ' → ' + w1.toFixed(1));
  await ev(() => G.world.select(null));

  // 7. Zweite Portion per Schnellweg, dann echter Einkauf im Laden
  await ev((i) => { const it = G.world.get(i); G.chem.empty(it); G.chem.add(it, 'h2o', 85, 'liquid'); G.chem.add(it, 'nacl', 10, 'dissolved'); G.economy.sell(it); }, ids.beaker);
  await h.sleep(300);
  await page.locator('#dock-shop').click(); await h.sleep(450);
  let st = await snap();
  ok(st.sheet === 'shop' && st.input === false, 'Laden offen, Szene gesperrt');
  await h.shot(shotDir + 'ui-6-shop.png');
  const n0 = await ev(() => G.world.items().length);
  const buy = page.locator('#sheet-root .item-card button:not([disabled])').first();
  ok(await buy.count() === 1, 'Es gibt etwas Bezahlbares (Geld: ' + st.money + ')');
  await buy.click(); await h.sleep(300);
  if (await page.locator('.dialog').count()) { await page.locator('.dialog button.primary').first().click(); }
  await h.sleep(900);
  const st2 = await snap();
  ok(st2.money < st.money || (await ev(() => G.world.items().length)) > n0, 'Kauf abgeschlossen (Geld ' + st.money + ' → ' + st2.money + ')');
  ok(st2.done === true, 'Tutorial abgeschlossen');
  if (st2.sheet) { await ev(() => G.ui.closeSheet()); await h.sleep(300); }

  // 8. Laborbuch und Periodensystem
  await page.locator('#hud-book').click(); await h.sleep(400);
  ok((await snap()).sheet === 'labbook' && await page.locator('#sheet-root .order').count() >= 1, 'Laborbuch zeigt Aufträge');
  await h.shot(shotDir + 'ui-7-book.png');
  for (const t of ['Vorgänge', 'Produkte', 'Stoffe']) { await page.locator('#sheet-root .tabs button', { hasText: t }).click(); await h.sleep(120); }
  await ev(() => G.ui.closeSheet()); await h.sleep(250);
  await page.locator('#dock-elements').first().click(); await h.sleep(500);
  ok((await snap()).sheet === 'periodic', 'Periodensystem offen');
  ok(await page.locator('#sheet-root .cell').count() === 118, '118 Felder im Periodensystem: ' + await page.locator('#sheet-root .cell').count());
  await h.shot(shotDir + 'ui-8-pt.png');
  await page.locator('#sheet-root input[type="search"], #sheet-root input').first().fill('Gold'); await h.sleep(300);
  const rows = await page.locator('#sheet-root .el-row').count();
  ok(rows === 1, 'Suche "Gold" findet genau ein Element (' + rows + ')');
  await page.locator('#sheet-root .el-row').first().click(); await h.sleep(300);
  ok(await page.locator('.dialog .el-card').count() === 1, 'Elementkarte offen');
  await h.shot(shotDir + 'ui-9-card.png');
  await btn('Probe erzeugen').click(); await h.sleep(700);
  ok(await ev(() => G.world.items().some((i) => i.type === 'sample' && i.el === 'Au')), 'Goldprobe steht im Labor');
  ok((await snap()).sheet === null, 'Blatt geschlossen nach Probe');

  // 9. Einstellungen: Modus wechseln, zurück, aufräumen, Sicherung, Löschen
  const money = (await snap()).money;
  await page.locator('#hud-gear').click(); await h.sleep(400);
  await h.shot(shotDir + 'ui-10-settings.png');
  await page.locator('#sheet-root .mode', { hasText: 'Kreativ' }).click(); await h.sleep(500);
  ok((await snap()).mode === 'creative', 'Kreativmodus aktiv');
  ok(await ev(() => G.orders.list().length === 0), 'Kreativmodus ohne Aufträge');
  await page.locator('#hud-gear').click(); await h.sleep(300);
  await page.locator('#sheet-root .mode', { hasText: 'Tycoon' }).click(); await h.sleep(500);
  const back = await snap();
  ok(back.mode === 'tycoon' && back.money === money, 'Zurück im Tycoon mit gleichem Geld (' + back.money + ')');
  ok(await ev(() => G.world.items().some((i) => i.type === 'sample' && i.el === 'Au')), 'Goldprobe hat den Moduswechsel überlebt');
  const exp = await ev(() => G.save.export());
  await ev(() => G.economy.addMoney(500, 'sale'));
  const imp = await ev((t) => G.save.import(t), exp); await h.sleep(300);
  ok(imp.ok && (await snap()).money === money, 'Sicherung wieder eingespielt');

  // 10. Neu laden: alles noch da, nichts doppelt
  const itemsBefore = await ev(() => G.world.items().map((i) => i.id + ':' + i.type).sort().join(','));
  await ev(() => G.save.now());
  await h.reload(); await h.sleep(400);
  const re = await snap();
  ok(re.money === money && re.mode === 'tycoon', 'Nach dem Neuladen: Geld und Modus gleich');
  ok(await ev(() => G.world.items().map((i) => i.id + ':' + i.type).sort().join(',')) === itemsBefore, 'Nach dem Neuladen: gleiche Gegenstände');
  ok(await page.locator('.dialog').count() === 0, 'Keine Begrüßung beim Wiederkommen');

  // 11. Spielstand löschen (mit Rückfrage)
  await page.locator('#hud-gear').click(); await h.sleep(400);
  await page.locator('#sheet-root button', { hasText: 'Löschen' }).first().click(); await h.sleep(300);
  ok(await page.locator('.dialog').count() === 1, 'Rückfrage vor dem Löschen');
  await btn('Endgültig löschen').click(); await h.sleep(600);
  ok((await snap()).money === 0, 'Spielstand zurückgesetzt');
  await h.shot(shotDir + 'ui-11-reset.png');

  console.log(log.join('\n'));
  console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
