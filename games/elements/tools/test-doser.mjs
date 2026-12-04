// Prüft den Abfüllautomaten und das Verkaufsrohr im laufenden Spiel.
//   node tools/play.mjs --dpr 1 --script tools/test-doser.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.locator('.dialog button', { hasText: 'Ohne Einführung' }).click(); await h.sleep(200);
  await ev(() => {
    window.T = { ev: [], put(v, m) { v.x = m.x; v.y = m.y + G.ITEM_TYPES[m.type].top.y; v.surface = 'machine:' + m.id; v.state = 'rest'; v.rot = 0; } };
    ['hint', 'autosale', 'doser:ready', 'order:done', 'order:progress'].forEach((n) => G.on(n, (p) => T.ev.push(n + (n === 'hint' ? ':' + p.text : ''))));
  });

  // Plan für jedes Rezept: Anteile ergeben 1; im Kreativ-Check unten wird jedes wirklich gemischt
  let r = await ev(() => (G.PRODUCTS.map((p) => ({ id: p.id, plan: G.doser.plan(p) })).filter((x) => x.plan)
    .map((x) => ({ id: x.id, sum: x.plan.reduce((s, q) => s + q.frac, 0) }))));
  ok(r.length >= 8 && r.every((x) => Math.abs(x.sum - 1) < 1e-9), r.length + ' Rezepte dosierbar, Anteile ergeben jeweils 100 %');

  // Kaufen: erst ab Stufe 3 und mit Geld
  r = await ev(() => { const a = G.economy.canBuy('buy_doser'); G.dev.money(5000); return { before: a.ok, after: G.economy.canBuy('buy_doser') }; });
  ok(r.before === false, 'Abfüllautomat ist am Anfang nicht kaufbar');
  r = await ev(() => { const m = G.dev.spawn('doser'); return { ok: !!m, surface: m && m.surface, recipes: G.doser.recipes().length, status: m && G.doser.status(m) }; });
  ok(r.ok && r.surface === 'table', 'Automat steht auf dem Tisch');
  ok(r.recipes === 0 && /Kein Rezept/.test(r.status), 'Ohne eigene Entdeckung bietet er kein Rezept an');

  // Einschalten ohne Rezept öffnet die Rezeptwahl (leer, mit Erklärung)
  await ev(() => { G.machines.toggle(G.dev.find('doser').id); }); await h.sleep(300);
  ok(await page.locator('.dialog .recipes p').count() === 1 && await ev(() => G.dev.find('doser').on === false), 'Ohne Rezept: Dialog erklärt die Regel, Automat bleibt aus');
  await page.locator('.dialog .btns button').first().click(); await h.sleep(200);

  // Salzlösung von Hand herstellen und verkaufen → Rezept wird frei
  r = await ev(() => {
    const v = G.dev.find('beaker100');
    G.chem.add(v, 'h2o', 60, 'liquid'); G.chem.add(v, 'nacl', 6, 'dissolved');
    const s = G.economy.sell(v);
    return { sold: s.ok, full: s.total, recipes: G.doser.recipes().map((p) => p.id) };
  });
  ok(r.sold && r.recipes.includes('salzloesung'), 'Nach dem ersten eigenen Verkauf ist Salzlösung wählbar (' + r.recipes.join(', ') + ')');

  // Rezept im Dialog wählen
  await ev(() => { G.world.select(G.dev.find('doser').id); }); await h.sleep(250);
  await page.locator('#card .act', { hasText: 'Rezept' }).click(); await h.sleep(300);
  await page.locator('.dialog .recipe[data-recipe="salzloesung"]').click(); await h.sleep(300);
  ok(await ev(() => G.dev.find('doser').recipe === 'salzloesung'), 'Rezept per Dialog gewählt');
  ok(/Salzlösung/.test(await page.locator('#card .card-note').innerText()), 'Karte zeigt Rezept und Zustand');

  // Dosieren: echte Inhalte, Produkt wird von der Chemie erkannt
  r = await ev(() => {
    const m = G.dev.find('doser'), v = G.dev.find('beaker100');
    T.put(v, m); G.machines.toggle(m.id); G.dev.ff(1);
    const early = { st: m._st, water: G.chem.amount(v, 'h2o') };
    G.dev.ff(40);
    const p = G.chem.matchProduct(v);
    return { early, on: m.on, st: m._st, total: G.chem.total(v), product: p && p.id, money: G.state.money, ready: T.ev.filter((e) => e === 'doser:ready').length };
  });
  ok(r.early.st === 'dose' && r.early.water > 2 && r.early.water < 8, 'Dosiert allmählich (nach 1 s: ' + r.early.water.toFixed(1) + ' E Wasser)');
  ok(r.st === 'ready' && r.product === 'salzloesung' && Math.abs(r.total - 90) < 0.5, 'Fertig: 90 E Salzlösung im 100er-Glas ' + JSON.stringify(r));
  const m0 = r.money;
  r = await ev(() => { G.dev.ff(20); const v = G.dev.find('beaker100'); return { money: G.state.money, total: G.chem.total(v) }; });
  ok(r.money === m0 && Math.abs(r.total - 90) < 0.5, 'Ohne Verkaufsrohr wird nichts von allein verkauft');

  // Von Hand verkaufen → Automat füllt neu
  r = await ev(() => {
    const m = G.dev.find('doser'), v = G.dev.find('beaker100'); const s = G.economy.sell(v);
    G.dev.ff(40); return { sold: s.total, st: m._st, total: G.chem.total(v), surface: v.surface };
  });
  ok(r.sold > 13 && r.st === 'ready' && Math.abs(r.total - 90) < 0.5, 'Nach dem Verkauf von Hand (' + r.sold + ' €) füllt er wieder auf');

  // Fremder Inhalt blockiert
  r = await ev(() => {
    const m = G.dev.find('doser'), v = G.dev.find('beaker100'); G.chem.empty(v); G.chem.add(v, 'zucker', 5, 'solid'); G.dev.ff(3);
    const out = { st: m._st, total: G.chem.total(v), hint: T.ev.some((e) => /etwas anderes/.test(e)) }; G.chem.empty(v); return out;
  });
  ok(r.st === 'blocked' && Math.abs(r.total - 5) < 0.01 && r.hint, 'Fremder Stoff im Gefäß: Automat dosiert nicht und sagt warum');

  // Verkaufsrohr: automatischer Verkauf zum Großhandelspreis, zählt für Aufträge
  r = await ev(() => {
    const can = G.economy.canBuy('buy_autosell'); const b = { ok: !!G.economy.entry('buy_autosell') && (can.ok || can.reason === 'level') };
    G.state.owned.upgrades.autosell = true;   // Stufe 4 wird hier nicht erspielt
    G.state.orders = [{ id: 'otest', product: 'salzloesung', need: 100, have: 0, reward: 30 }];
    const m = G.dev.find('doser'), v = G.dev.find('beaker100'), before = G.state.money;
    G.dev.ff(32);
    const one = { money: G.state.money - before, sales: T.ev.filter((e) => e === 'autosale').length, order: (G.state.orders.find((o) => o.id === 'otest') || {}).have };
    G.dev.ff(40);
    return { bought: b.ok, one, sales: T.ev.filter((e) => e === 'autosale').length, done: T.ev.includes('order:done'), made: m.made, on: m.on, share: G.doser.AUTO_SHARE };
  });
  ok(r.bought && r.one.sales === 1 && Math.abs(r.one.money - 90 * 0.15 * 0.4 - 40) < 0.05, 'Verkaufsrohr: 1. Verkauf bringt 40 % (5,40 €) plus 40 € für den Erfolg „Läuft von allein“ (' + r.one.money.toFixed(2) + ' €)');
  ok(r.one.order > 89.5 && r.one.order < 90.5 && r.done, 'Automatische Verkäufe zählen für Aufträge (' + r.one.order + ' von 100, danach erfüllt: ' + r.done + ')');
  ok(r.sales >= 2 && r.on, 'Läuft im Kreis weiter (' + r.sales + ' Verkäufe)');

  // Neuladen: Rezept und Schalter bleiben
  await ev(() => G.save.now && G.save.now()); await h.reload(); await h.sleep(500);
  r = await ev(() => { const m = G.dev.find('doser'); return m && { recipe: m.recipe, on: m.on, pipe: G.doser.hasAutosell() }; });
  ok(r && r.recipe === 'salzloesung' && r.on && r.pipe, 'Nach dem Neuladen: Rezept, Schalter und Verkaufsrohr erhalten');

  // Kreativmodus: jedes dosierbare Rezept wirklich mischen lassen
  r = await ev(() => {
    G.save.switchMode('creative');
    return G.state.mode;
  });
  await h.sleep(400);
  r = await ev(() => {
    window.T = { put(v, m) { v.x = m.x; v.y = m.y + G.ITEM_TYPES[m.type].top.y; v.surface = 'machine:' + m.id; v.state = 'rest'; v.rot = 0; } };
    if (G.state.mode !== 'creative') return { err: 'kein Kreativmodus: ' + G.state.mode };
    const out = [];
    const m = G.dev.find('doser') || G.dev.spawn('doser'), v = G.dev.find('beaker250') || G.dev.spawn('beaker250') || G.dev.find('beaker100');
    for (const p of G.PRODUCTS) {
      const plan = G.doser.plan(p); if (!plan) continue;
      plan.forEach((s) => { if (!G.state.items.some((i) => i.type === 'stock' && i.sub === s.id)) { if (G.SHOP.some((e) => e.gives && e.gives.stock === s.id)) G.dev.spawn('stock', { sub: s.id }); } });
      if (!G.doser.canDose(p)) { out.push(p.id + ':keinVorrat'); continue; }
      G.chem.empty(v); T.put(v, m); m.recipe = p.id; m.on = true; m._st = null;
      G.dev.ff(110);
      const q = G.chem.matchProduct(v);
      out.push(p.id + ':' + (m._st === 'ready' && q && q.id === p.id ? 'ok' : m._st + '/' + (q && q.id)));
    }
    return { out };
  });
  ok(!r.err && r.out.filter((x) => x.endsWith(':ok')).length >= 8 && r.out.every((x) => x.endsWith(':ok') || x.endsWith(':keinVorrat')), 'Jedes Rezept mit kaufbarem Vorrat gelingt wirklich: ' + (r.err || r.out.join(' ')));

  console.log(log.join('\n'));
  console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
