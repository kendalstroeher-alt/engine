// Prüft Heizplatte, Brenner, Reaktionskammer und Schmelzofen im laufenden Spiel.
//   node tools/play.mjs --dpr 1 --script tools/test-devices.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.locator('.dialog button', { hasText: 'Ohne Einführung' }).click(); await h.sleep(200);
  await ev(() => {
    window.T = {
      ev: [],
      put(v, m) { v.x = m.x; v.y = m.y + G.ITEM_TYPES[m.type].top.y; v.surface = 'machine:' + m.id; v.state = 'rest'; v.rot = 0; },
      off(v, x) { v.surface = 'table'; v.x = x; v.y = G.TABLE_Y; v.state = 'rest'; },
      a(v, id, ph) { return G.chem.amount(v, id, ph); },
    };
    ['bang', 'flame:test', 'spark', 'hint', 'crystals', 'reaction'].forEach((n) => G.on(n, (p) => T.ev.push(n + (p && p.sym ? ':' + p.sym : '') + (p && p.power ? ':' + p.power : '') + (p && p.rx ? ':' + (p.rx.id || p.rx) : '') + (n === 'hint' ? ':' + p.text : ''))));
    G.dev.money(5000);
  });

  // Heizplatte: Salzwasser eindampfen → Salzkristalle
  let r = await ev(() => {
    const hp = G.dev.spawn('hotplate'), v = G.dev.find('beaker100');
    if (!hp) return { err: 'kein hotplate' };
    G.chem.add(v, 'h2o', 60, 'liquid'); G.chem.add(v, 'nacl', 18, 'dissolved');
    T.put(v, hp); G.dev.ff(3);
    const cold = { temp: v.temp, water: T.a(v, 'h2o', 'liquid') };
    G.machines.toggle(hp.id); G.dev.ff(45);
    const p = G.chem.matchProduct(v);
    const out = { cold, on: hp.on, temp: v.temp, water: T.a(v, 'h2o', 'liquid'), crystal: T.a(v, 'nacl', 'crystal'), product: p && p.id, heat: G.orders.hasDevice('heat'), surface: v.surface };
    G.machines.toggle(hp.id); T.off(v, 150);
    const sale = G.economy.sell(v); out.sale = sale.ok ? sale.total : sale.reason;
    return out;
  });
  ok(!r.err && r.cold.water === 60 && Math.abs(r.cold.temp - 20) < 1, 'Heizplatte aus: nichts passiert ' + JSON.stringify(r.cold));
  ok(r.on && r.water === 0 && r.crystal > 17.5 && r.product === 'salzkristalle', 'Heizplatte an: Wasser verdampft, Kristalle bleiben ' + JSON.stringify(r));
  ok(r.sale > 20 && r.heat, 'Salzkristalle verkaufbar (' + r.sale + ' €), Aufträge kennen die Wärmequelle');

  // Karamell: Zucker trocken erhitzen
  r = await ev(() => {
    const hp = G.dev.find('hotplate'), v = G.dev.find('dish60');
    G.chem.add(v, 'zucker', 10, 'solid'); T.put(v, hp); G.machines.toggle(hp.id); G.dev.ff(25);
    const out = { karamell: T.a(v, 'karamell', 'liquid'), zucker: T.a(v, 'zucker', 'solid'), temp: Math.round(v.temp) };
    G.machines.toggle(hp.id); G.chem.empty(v); T.off(v, 260); G.dev.ff(60);
    out.cool = Math.round(v.temp);
    return out;
  });
  ok(r.karamell > 5, 'Zucker wird auf der Heizplatte zu Karamell ' + JSON.stringify(r));
  ok(r.cool < 40, 'Gefäß kühlt nach dem Herunternehmen wieder ab (' + r.cool + ' °C)');

  // Brenner: Flammenfärbung und Kupfer an der Flamme
  r = await ev(() => {
    const b = G.dev.spawn('burner'), v = G.dev.find('dish60');
    G.chem.add(v, 'Cu', 10, 'solid'); T.put(v, b);
    G.dev.ff(5); const offAmt = T.a(v, 'cuo', 'solid');
    G.machines.toggle(b.id); G.dev.ff(12);
    const out = { off: offAmt, cuo: T.a(v, 'cuo', 'solid'), col: b._flameCol, ev: T.ev.filter((e) => e.indexOf('flame') === 0) };
    G.chem.empty(v); G.chem.add(v, 'nacl', 5, 'solid'); G.dev.ff(1);
    out.col2 = b._flameCol; out.ev2 = T.ev.filter((e) => e.indexOf('flame') === 0);
    G.machines.toggle(b.id); G.chem.empty(v); T.off(v, 260);
    return out;
  });
  ok(r.off === 0 && r.cuo > 3, 'Brenner: Kupfer reagiert nur mit Flamme ' + JSON.stringify(r));
  ok(r.ev.includes('flame:test:Cu') && r.ev2.includes('flame:test:Na') && r.col && r.col2 && r.col !== r.col2, 'Flammenfärbung Kupfer und Natrium gemeldet');

  // Reaktionskammer: Knallgas bleibt drin und zündet erst mit dem Funken
  r = await ev(() => {
    const c = G.dev.spawn('chamber'), v = G.dev.find('flask150'), b = G.dev.find('beaker100');
    if (!c) return { err: 'keine Kammer' };
    G.chem.add(b, 'H', 20, 'gas'); G.dev.ff(4);
    const open = T.a(b, 'H', 'gas');
    T.put(v, c); G.chem.add(v, 'H', 20, 'gas'); G.chem.add(v, 'O', 10, 'gas'); G.dev.ff(4);
    const kept = { H: T.a(v, 'H', 'gas'), O: T.a(v, 'O', 'gas'), water: T.a(v, 'h2o', 'liquid') };
    const decals = G.state.decals.length;
    T.ev.length = 0;
    G.machines.toggle(c.id); G.dev.ff(2);
    const out = { open, kept, water: T.a(v, 'h2o', 'liquid'), H: T.a(v, 'H', 'gas'), ev: T.ev.slice(), decals: G.state.decals.length - decals, still: v.surface, on: c.on };
    T.ev.length = 0; G.machines.toggle(c.id); G.dev.ff(1.5);
    out.second = T.ev.filter((e) => e.indexOf('hint') === 0);
    G.chem.empty(v); T.ev.length = 0; G.machines.toggle(c.id); G.dev.ff(1.5);
    out.empty = T.ev.filter((e) => e.indexOf('hint') === 0);
    T.off(v, 120);
    return out;
  });
  ok(!r.err && r.open < 0.5, 'Offenes Glas: Wasserstoff entweicht (' + (r.open || 0).toFixed(2) + ')');
  ok(r.kept && r.kept.H > 19.5 && r.kept.O > 9.5 && r.kept.water === 0, 'Kammer: Gase bleiben, ohne Funken passiert nichts ' + JSON.stringify(r.kept));
  ok(r.water > 15 && r.H < 1 && r.ev.some((e) => e.indexOf('bang') === 0) && r.ev.includes('spark'), 'Zünden: Knallgas wird zu Wasser, es knallt ' + JSON.stringify({ w: r.water, ev: r.ev }));
  ok(r.still && r.still.indexOf('machine:') === 0 && r.on === false, 'Gefäß steht nach dem Knall noch in der Kammer');
  ok(r.decals === 0, 'Der Knall bleibt in der Kammer (keine Flecken): ' + r.decals);
  ok(r.second.length === 1 && /noch nicht untersucht/.test(r.second[0]), 'Zünden ohne passende Stoffe: ehrlicher Hinweis ' + JSON.stringify(r.second));
  ok(r.empty.length === 1 && /leer/.test(r.empty[0]), 'Zünden mit leerem Gefäß: Hinweis');

  // Schmelzofen: Bronze aus Kupfer und Zinn, nur in der Schale
  r = await ev(() => {
    const f = G.dev.spawn('furnace'), v = G.dev.find('dish60'), b = G.dev.find('beaker100');
    if (!f) return { err: 'kein Ofen' };
    const acc = { dish: G.machines.get('furnace').accepts(f, v), beaker: G.machines.get('furnace').accepts(f, b) };
    G.chem.add(v, 'Cu', 40, 'solid'); G.chem.add(v, 'Sn', 10, 'solid'); T.put(v, f); G.dev.ff(5);
    const off = T.a(v, 'bronze', 'solid');
    G.machines.toggle(f.id); G.dev.ff(30);
    const out = { acc, off, bronze: T.a(v, 'bronze', 'solid'), cu: T.a(v, 'Cu', 'solid'), temp: Math.round(v.temp) };
    G.machines.toggle(f.id); T.off(v, 260);
    const s = G.economy.sell(v); out.sale = s.ok ? s.total : s.reason;
    return out;
  });
  ok(!r.err && r.acc.dish === true && r.acc.beaker === false, 'Ofen nimmt nur die Porzellanschale');
  ok(r.off === 0 && r.bronze > 45 && r.sale > 100, 'Ofen an: Kupfer + Zinn → Bronze, verkaufbar ' + JSON.stringify(r));

  // Kaufen im Laden: Geräte erscheinen und lassen sich über die Aktionskarte schalten
  r = await ev(() => { G.dev.reset(); return true; });
  await h.sleep(300);
  if (await page.locator('.dialog').count()) { await page.locator('.dialog button', { hasText: 'Ohne Einführung' }).click(); await h.sleep(200); }
  await ev(() => { G.economy.addMoney(3000, 'sale'); });
  r = [];
  for (const id of ['buy_hotplate', 'buy_burner', 'buy_chamber', 'buy_furnace']) {
    r.push(await ev((id) => { const b = G.economy.buy(id); return id + ':' + (b.ok ? b.item.type : b.reason + '/' + JSON.stringify(G.economy.canBuy(id))); }, id));
    await h.sleep(520);
  }
  ok(r.every((x) => /:(hotplate|burner|chamber|furnace)$/.test(x)), 'Alle vier Geräte kaufbar: ' + r.join(' '));
  await ev(() => { const m = G.dev.find('chamber'); G.world.focus(m.id); G.world.select(m.id); });
  await h.sleep(900);
  ok(await page.locator('#card button', { hasText: 'Zünden' }).count() === 1, 'Aktionskarte der Kammer bietet "Zünden"');
  await h.shot('/tmp/claude-0/s/735607691414/scratchpad/out/dev-1-chamber.png');
  await ev(() => { const m = G.dev.find('furnace'); G.machines.toggle(m.id); const b = G.dev.find('burner'); G.machines.toggle(b.id); const p = G.dev.find('hotplate'); G.machines.toggle(p.id); G.world.select(null); G.world.focus(m.id); });
  await h.sleep(1500);
  await h.shot('/tmp/claude-0/s/735607691414/scratchpad/out/dev-2-furnace.png');
  await ev(() => { G.world.focus(G.dev.find('hotplate').id); });
  await h.sleep(900);
  await h.shot('/tmp/claude-0/s/735607691414/scratchpad/out/dev-3-hotplate.png');

  console.log(log.join('\n'));
  console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
