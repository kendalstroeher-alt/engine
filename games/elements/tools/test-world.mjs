// Prüft das lebendige Labor im echten Browser: Greifen, Gießen, Rühren, Verkaufen,
// Geräte, Abbruch, Tipp-Weg, Speichern/Laden, Ausguss, Knall.
//
//   node tools/play.mjs --script tools/test-world.mjs                 (alles, Hochformat)
//   node tools/play.mjs --w 320 --h 568 --script tools/test-world.mjs (kleines Display: alles)
//   node tools/play.mjs --w 852 --h 393 --script tools/test-world.mjs (Querformat: Start + Bild)
//   … -- --shots /pfad/ordner   legt unterwegs Bildschirmfotos ab (world-*.png)
import path from 'node:path';

export default async ({ page, h, args }) => {
  const ev = h.ev;
  const results = [];
  const si = args.indexOf('--shots');
  const shotDir = si >= 0 ? args[si + 1] : null;
  const tag = h.W + 'x' + h.H;
  const landscape = h.W > h.H;
  const shot = async (name) => { if (shotDir) { await ev(() => G.dev.draw()); await h.shot(path.join(shotDir, `world-${name}${tag === '393x852' ? '' : '-' + tag}.png`)); } };
  const ok = (name, cond, info) => {
    results.push({ name, ok: !!cond });
    console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''));
  };

  // ---- Helfer ---------------------------------------------------------------------
  const hook = () => ev(() => {
    const E = window.__ev = { sale: [], pourReq: [], bang: [], reaction: [], hint: [], grab: 0, drop: 0, pourStart: 0, pourStop: 0, stir: 0, full: 0 };
    G.on('sale:request', (p) => E.sale.push(p.item.id));
    G.on('pour:request', (p) => E.pourReq.push([p.from.id, p.to.id]));
    G.on('bang', (p) => E.bang.push(p.power));
    G.on('reaction', (p) => { if (p.start) E.reaction.push(p.rx.id); });
    G.on('hint', (p) => E.hint.push(p.text));
    G.on('item:grab', () => E.grab++); G.on('item:drop', () => E.drop++);
    G.on('pour:start', () => E.pourStart++); G.on('pour:stop', () => E.pourStop++);
    G.on('stir', () => E.stir++); G.on('full', () => E.full++);
    window.addEventListener('pointerdown', (e) => { window.__pid = e.pointerId; }, true);
  });
  const events = () => ev(() => window.__ev);
  const item = (id) => ev((i) => {
    const it = G.world.get(i);
    if (!it) return null;
    const d = G.geo.def(it);
    return { id: it.id, type: it.type, x: it.x, y: it.y, w: d.w, h: d.h, state: it.state, surface: it.surface, on: !!it.on, rot: it.rot || 0,
      total: G.chem.total(it), contents: it.contents.map((c) => ({ id: c.id, amount: c.amount, phase: c.phase })) };
  }, id);
  const amt = (id, sub, phase) => ev(([i, s, p]) => G.chem.amount(G.world.get(i), s, p), [id, sub, phase]);
  const find = (type, what) => ev(([t, w]) => { const it = G.dev.find(t, w === null ? undefined : w); return it ? it.id : null; }, [type, what === undefined ? null : what]);
  const client = (wx, wy) => ev(([x, y]) => G.render.worldToClient(x, y), [wx, wy]);
  const settle = async (ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (!(await ev(() => G.world.busy()))) return true; await h.sleep(60); }
    return false;
  };
  /** Punkt, an dem die Mitte eines getragenen Gefäßes zum Gießen über `toId` hängt. */
  const pourPoint = (toId, side = 1) => ev(([i, s]) => { const m = G.geo.mouth(G.world.get(i)); return G.render.worldToClient(m.cx + s * 18, m.y - 44); }, [toId, side]);
  /** Schließt offene Dialoge; bevorzugt einen Knopf mit dem gewünschten Text. */
  const closeDialogs = async (prefer) => {
    for (let n = 0; n < 4; n++) {
      const open = await page.locator('.dialog').count();
      if (!open) break;
      let btn = prefer ? page.locator('.dialog .btn', { hasText: prefer }).first() : null;
      if (btn && !(await btn.count())) btn = null;
      if (btn) await btn.click(); else await page.keyboard.press('Escape');
      await h.sleep(260);
    }
    if (await page.locator('.dialog').count()) {
      const b = page.locator('.dialog .btn, .dialog button').first();
      if (await b.count()) { await b.click(); await h.sleep(260); }
    }
    return ev(() => G.input.enabled());
  };
  const surfacesOk = (it) => !!it && it.state === 'rest' && /^(table|shelf|shelf2|machine:)/.test(String(it.surface));
  const overlap = (a, b) => a && b && a.surface === b.surface && Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1.5;
  const sceneDrawn = () => ev(() => {
    const c = G.render.canvas(), g = c.getContext('2d'), seen = new Set();
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 3) + '.' + (d[i + 1] >> 3) + '.' + (d[i + 2] >> 3));
    return seen.size;
  });

  // ---- 0. Begrüßung überspringen ----------------------------------------------------
  const skip = page.locator('text=Ohne Einführung starten');
  if (await skip.count()) { await skip.first().click(); await h.sleep(350); }
  await closeDialogs();
  await hook();

  // ---- 1. Start ---------------------------------------------------------------------
  const boot = await ev(() => ({ ready: G.ready === true, self: G.dev.selfTest(), n: G.state.items.length, input: G.input.enabled() }));
  ok('1 Start: G.ready und selfTest', boot.ready && boot.self.ok, boot.self.ok ? undefined : boot.self.failures);
  const ids = { water: await find('stock', 'h2o'), salt: await find('stock', 'nacl'), beaker: await find('beaker100'), flask: await find('flask150'), dish: await find('dish60') };
  ok('1 Startgegenstände vorhanden', Object.values(ids).every(Boolean), ids);
  const startItems = await Promise.all(Object.values(ids).map(item));
  ok('1 alle ruhen auf einer Fläche', startItems.every(surfacesOk), startItems.filter((i) => !surfacesOk(i)));
  ok('1 Szene ist gezeichnet', (await sceneDrawn()) > 40, await sceneDrawn());
  ok('1 Eingabe ist frei', boot.input === true || (await ev(() => G.input.enabled())) === true);
  await shot('start');
  if (landscape) {
    await h.sleep(500);
    ok('12 Querformat: Bild steht, keine Fehler', (await sceneDrawn()) > 40 && h.errors.length === 0, h.errors.slice(0, 3));
    return summary();
  }

  // ---- 2. Wasser gießen (echtes Ziehen und Halten) --------------------------------------
  {
    const from = await h.pos(ids.water), to = await pourPoint(ids.beaker, 1);
    await h.drag(from, to, { steps: 16, hold: 700, release: false });
    const mid = await ev(([a, b]) => ({ state: G.world.get(a).state, rot: G.world.get(a).rot, hi: G.world.get(b)._hi, water: G.chem.amount(G.world.get(b), 'h2o') }), [ids.water, ids.beaker]);
    await shot('pour');
    await h.sleep(900);
    const water = await amt(ids.beaker, 'h2o');
    ok('2 Flasche gießt beim Halten (Zustand pour, Ziel leuchtet)', mid.state === 'pour' && mid.hi >= 1 && Math.abs(mid.rot) > 0.2, mid);
    ok('2 Wasser im Becherglas > 20', water > 20, water);
    await page.mouse.up(); await settle();
    const b = await item(ids.water), k = await item(ids.beaker), e = await events();
    ok('2 Flasche ruht danach aufrecht auf einer Fläche', surfacesOk(b) && Math.abs(b.rot) < 0.04, b);
    ok('2 Vorratsflasche gleitet nach dem Gießen an ihren Platz im Regal zurück', b.surface === 'shelf' && Math.abs(b.x - 90) < 1, [b.x, b.surface]);
    ok('2 Flasche überlappt das Becherglas nicht', !overlap(b, k), { b: [b.x, b.surface, b.w], k: [k.x, k.surface, k.w] });
    ok('2 Ereignisse: grab, pour:start, pour:stop, drop', e.grab >= 1 && e.pourStart >= 1 && e.pourStop >= 1 && e.drop >= 1, e);
    const after = await amt(ids.beaker, 'h2o'); await h.sleep(300);
    ok('2 nach dem Loslassen fließt nichts mehr', Math.abs((await amt(ids.beaker, 'h2o')) - after) < 1e-6);
  }

  // ---- 3. Salz dazu -----------------------------------------------------------------
  {
    const from = await h.pos(ids.salt), to = await pourPoint(ids.beaker, -1);
    await h.drag(from, to, { steps: 16, hold: 0, release: false });
    for (let n = 0; n < 75 && (await amt(ids.beaker, 'nacl', 'solid')) < 6; n++) await h.sleep(40);   // halten, bis genug Salz gerieselt ist
    await shot('salt');
    await page.mouse.up(); await settle();
    const solid = await amt(ids.beaker, 'nacl', 'solid'), j = await item(ids.salt), k = await item(ids.beaker);
    ok('3 ungelöstes Salz im Becherglas > 3', solid > 3, solid);
    ok('3 Salzglas ruht, ohne zu überlappen', surfacesOk(j) && !overlap(j, k), j);
  }

  // ---- 4. Rühren: Glasstab von Hand, dann automatisch ----------------------------------
  {
    const before = await amt(ids.beaker, 'nacl', 'solid');
    const k = await item(ids.beaker);
    const chip = page.locator('#dock').locator('text=Glasstab').first();
    let viaChip = false;
    if (await chip.count()) {
      const box = await chip.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await h.sleep(30);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 14); await h.sleep(20);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 40); await h.sleep(30);
        viaChip = (await ev(() => G.input.active())) === 'tool';
      }
    }
    if (!viaChip) {
      await page.mouse.up();
      const p0 = await client(k.x + 90, 380);
      await page.mouse.move(p0.x, p0.y); await page.mouse.down(); await h.sleep(20);
      await ev(([x, y]) => G.input.beginToolDrag('rod', { pointerId: window.__pid || 1, clientX: x, clientY: y, pointerType: 'mouse' }), [p0.x, p0.y]);
    }
    ok('4 Glasstab liegt in der Hand' + (viaChip ? ' (über den Chip der Leiste)' : ' (über G.input.beginToolDrag)'), (await ev(() => G.input.active())) === 'tool');
    const dip = await client(k.x, k.y - 34);
    await page.mouse.move(dip.x, dip.y, { steps: 8 }); await h.sleep(120);
    for (let i = 0; i < 26; i++) { await page.mouse.move(dip.x + (i % 2 ? 13 : -13), dip.y + (i % 3) * 2); await h.sleep(34); if (i === 16) await shot('stir'); }
    const st = await ev((i) => ({ stir: G.world.get(i).stir, vortex: G.world.get(i)._vortex, tool: G.world.tools().map((t) => [t.type, t.mode, t.inId]) }), ids.beaker);
    await page.mouse.up(); await h.sleep(250);
    const mid = await amt(ids.beaker, 'nacl', 'solid'), e = await events();
    ok('4 Stab taucht ein und rührt (stir > 0.5, Strudel)', st.stir > 0.5 && st.vortex > 0.2 && e.stir > 3, st);
    ok('4 Salz löst sich beim Rühren von Hand', mid < before - 1.5, { before, mid });
    ok('4 Stab ist danach wieder weg', await ev(() => !G.world.holding() && G.world.tools().every((t) => t.mode === 'leave')));
    const done = await ev((i) => G.world.autoStir(i, 2.5).then(() => true), ids.beaker);
    const after = await amt(ids.beaker, 'nacl', 'solid');
    ok('4 autoStir läuft durch und löst weiter', done === true && (after < mid - 0.5 || after < 0.05), { mid, after });
    await ev((i) => { G.world.autoStir(i, 6); G.dev.ff(8); }, ids.beaker);
    ok('4 am Ende ist alles gelöst', (await amt(ids.beaker, 'nacl', 'solid')) < 0.05 && (await amt(ids.beaker, 'nacl', 'dissolved')) > 3, await item(ids.beaker));
    await settle();
  }

  // ---- 5. Verkaufen: Becherglas auf die Kiste -------------------------------------------
  {
    const k0 = await item(ids.beaker), money0 = await ev(() => G.state.money);
    const from = await h.pos(ids.beaker), crate = await ev(() => G.dev.fixture('crate'));
    await h.drag(from, crate, { steps: 18, hold: 260, release: false });
    const hot = await ev(() => G.world.fixture('crate').hot);
    await shot('crate');
    await page.mouse.up(); await h.sleep(200);
    const e = await events();
    ok('5 Kiste leuchtet beim Darüberhalten', !!hot, hot);
    ok('5 sale:request für das Becherglas', e.sale.length === 1 && e.sale[0] === ids.beaker, e.sale);
    const hadDialog = await page.locator('.dialog').count();
    if (hadDialog) await closeDialogs('Verkaufen');
    await settle();
    let k1 = await item(ids.beaker);
    ok('5 Becherglas gleitet an seinen Platz zurück', surfacesOk(k1) && Math.abs(k1.x - k0.x) < 0.5 && Math.abs(k1.y - k0.y) < 0.5, { k0: [k0.x, k0.y], k1: [k1.x, k1.y, k1.state] });
    let sold = null;
    if (k1.total > 0.01) sold = await ev((i) => { const r = G.economy.sell(i); return { ok: r.ok, reason: r.reason, message: r.message }; }, ids.beaker);
    await h.sleep(500); await shot('sold');
    k1 = await item(ids.beaker);
    const money1 = await ev(() => G.state.money);
    ok('5 Geld ist gestiegen' + (hadDialog ? ' (Verkauf über den Dialog)' : ' (G.economy.sell)'), money1 > money0, { money0, money1, sold });
    ok('5 Becherglas ist leer und noch da', !!k1 && k1.total < 0.01 && surfacesOk(k1), k1);
    await closeDialogs(); await h.sleep(900);
  }

  // ---- 6. Magnetrührer --------------------------------------------------------------------
  let stirrer = null;
  {
    await closeDialogs();
    const buy = await ev(() => {
      G.dev.money(500);
      let r = G.economy.buy('buy_stirrer');
      if (!r.ok && r.reason === 'level') { G.state.level = Math.max(2, G.state.level || 1); r = G.economy.buy('buy_stirrer'); }
      return { ok: r.ok, reason: r.reason, id: r.item && r.item.id };
    });
    await settle(); await closeDialogs();
    stirrer = buy.id;
    const m = stirrer ? await item(stirrer) : null;
    ok('6 Magnetrührer gekauft und steht auf dem Tisch', buy.ok && m && m.surface === 'table' && m.state === 'rest', { buy, m });
    const all = await ev(() => G.world.items().map((i) => ({ id: i.id, x: i.x, w: G.geo.def(i).w, surface: i.surface })));
    const clash = all.filter((a) => a.id !== stirrer && a.surface === 'table' && Math.abs(a.x - m.x) < (a.w + m.w) / 2 - 1.5);
    ok('6 er steht frei (keine Überlappung)', clash.length === 0, clash);
    await ev((i) => { G.chem.empty(G.world.get(i)); G.chem.add(G.world.get(i), 'h2o', 40, 'liquid'); G.chem.add(G.world.get(i), 'nacl', 8, 'solid'); G.world.focus(i); }, ids.beaker);
    await h.sleep(700); await settle();
    const k = await item(ids.beaker);
    const from = await h.pos(ids.beaker);
    let to = await client(m.x, m.y - 32 - k.h / 2 - 16), panned = false;
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await h.sleep(30);
    await page.mouse.move(from.x + 20, from.y - 60, { steps: 5 });
    if (to.x > h.W - 50) {                                   // Ziel liegt rechts außerhalb: am Rand halten, die Kamera schwenkt mit
      panned = true;
      await page.mouse.move(h.W - 8, from.y - 60, { steps: 8 });
      for (let n = 0; n < 60 && to.x > h.W - 70; n++) { await h.sleep(50); to = await client(m.x, m.y - 32 - k.h / 2 - 16); }
    }
    await page.mouse.move(to.x, to.y, { steps: 10 }); await h.sleep(160);
    await shot('carry');
    await page.mouse.up(); await settle();
    ok('6 Tragen an den Rand schwenkt die Kamera mit', !panned || to.x <= h.W - 50, { panned, to });
    const k1 = await item(ids.beaker);
    ok('6 Becherglas steht auf der Platte', k1.surface === 'machine:' + stirrer && k1.state === 'rest' && Math.abs(k1.x - m.x) < 1 && Math.abs(k1.y - (m.y - 32)) < 1, k1);
    const solid0 = await amt(ids.beaker, 'nacl', 'solid');
    await ev(() => G.dev.ff(3));
    const idle = await amt(ids.beaker, 'nacl', 'solid');
    const sw = await client(m.x + 32, m.y - 12);
    await h.tap(sw);
    const on = (await item(stirrer)).on;
    ok('6 Tipp auf den Schalter schaltet ein', on === true, on);
    await h.sleep(700); await shot('stirrer');
    await ev(() => G.dev.ff(3));
    const stirred = await amt(ids.beaker, 'nacl', 'solid');
    ok('6 eingeschaltet löst er deutlich schneller als ohne Rühren', (idle - stirred) > (solid0 - idle) * 2 + 0.5 || stirred < 0.05, { solid0, idle, stirred });
    await ev(() => G.dev.ff(20));
    ok('6 Salz löst sich ohne Handrühren ganz auf', (await amt(ids.beaker, 'nacl', 'solid')) < 0.05, await amt(ids.beaker, 'nacl', 'solid'));
    await closeDialogs();
    const dish0 = (await item(ids.dish)).total;
    ok('6 beim zügigen Tragen über die Schale wurde nichts verschüttet', dish0 < 0.01, dish0);
    const from2 = await h.pos(ids.beaker), to2 = await client(m.x + (m.x > 330 ? -150 : 150), 300);
    await h.drag(from2, to2, { steps: 14, hold: 80 }); await settle();
    const k2 = await item(ids.beaker);
    ok('6 heruntergenommen ruht es wieder auf dem Tisch', k2.surface === 'table' && k2.state === 'rest' && Math.abs(k2.y - 500) < 0.5, k2);
    ok('6 Platte ist wieder frei', await ev((i) => !G.world.guestOf(G.world.get(i)), stirrer));
    await ev((i) => { G.machines.toggle(i); }, stirrer);
  }

  // ---- 7. Abbruch mitten im Ziehen ---------------------------------------------------------
  {
    await closeDialogs();
    await ev((i) => G.world.focus(i), ids.flask); await h.sleep(700); await settle();
    const f0 = await item(ids.flask), from = await h.pos(ids.flask);
    await h.drag(from, { x: from.x + 40, y: from.y - 120 }, { steps: 8, release: false });
    const held = await ev(() => { const hd = G.world.holding(); return hd && hd.item ? hd.item.id : null; });
    await ev(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: window.__pid || 1, bubbles: true })));
    await h.sleep(60);
    const afterCancel = await ev(() => ({ holding: !!G.world.holding(), active: G.input.active() }));
    await page.mouse.up(); await settle();
    const f1 = await item(ids.flask);
    ok('7 pointercancel: nichts bleibt in der Hand', held === ids.flask && !afterCancel.holding && afterCancel.active === null, { held, afterCancel });
    ok('7 Kolben setzt sicher ab', surfacesOk(f1), f1);
    const from2 = await h.pos(ids.flask);
    await h.drag(from2, await client(262, 285 - f1.h / 2 - 14), { steps: 12, hold: 60 }); await settle();
    const f2 = await item(ids.flask);
    ok('7 das nächste Ziehen funktioniert (Kolben steht jetzt im Regal)', surfacesOk(f2) && f2.surface === 'shelf' && Math.abs(f2.y - 285) < 0.5, { f1: [f1.x, f1.surface], f2: [f2.x, f2.y, f2.surface], f0: f0.x });
    // Fensterwechsel während des Ziehens
    const from3 = await h.pos(ids.flask);
    await h.drag(from3, { x: from3.x, y: from3.y - 90 }, { steps: 6, release: false });
    await ev(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up(); await settle();
    ok('7 Fensterwechsel (blur) setzt ebenfalls sicher ab', surfacesOk(await item(ids.flask)) && !(await ev(() => !!G.world.holding())));
  }

  // ---- 8. Nur mit Tippen ----------------------------------------------------------------------
  {
    await closeDialogs();
    await ev((i) => { G.world.select(null); window.__ev.pourReq.length = 0; G.chem.empty(G.world.get(i)); G.chem.add(G.world.get(i), 'h2o', 20, 'liquid'); }, ids.beaker);
    await ev((i) => G.world.focus(i), ids.beaker); await h.sleep(700); await settle();
    await h.tap(await h.pos(ids.water));
    const sel = await ev(() => { const s = G.world.selected(); return s ? s.id : null; });
    ok('8 Tipp wählt die Flasche', sel === ids.water, sel);
    await h.sleep(250);
    await shot('card');
    await h.tap(await h.pos(ids.beaker));
    const e = await events();
    ok('8 zweiter Tipp: pour:request (Flasche -> Becherglas)', e.pourReq.length === 1 && e.pourReq[0][0] === ids.water && e.pourReq[0][1] === ids.beaker, e.pourReq);
    await h.sleep(300); await closeDialogs('Abbrechen'); await closeDialogs();
    await ev(() => { G.world.select(null); if (G.ui) G.ui.picking = null; });
    await settle();
    const w0 = await amt(ids.beaker, 'h2o', 'liquid');
    const p = ev(([a, b]) => G.world.autoPour(a, b, 25), [ids.water, ids.beaker]);
    await h.sleep(650); await shot('autopour');
    const moved = await p;
    const w1 = await amt(ids.beaker, 'h2o', 'liquid');
    ok('8 autoPour liefert genau die gewünschte Menge', Math.abs(moved - 25) < 1e-6 && Math.abs(w1 - w0 - 25) < 1e-6, { moved, w0, w1 });
    await settle();
    ok('8 Flasche steht danach wieder an ihrem Platz', surfacesOk(await item(ids.water)));
    const few = await ev(([a, b]) => G.world.autoPour(a, b, 1e9), [ids.water, ids.beaker]);
    const k = await item(ids.beaker);
    ok('8 „alles“ füllt bis zum Rand, nie darüber', few > 0 && k.total <= 100 + 1e-6 && k.total > 99, { few, total: k.total });
    await settle();
  }

  // ---- 9. Speichern und neu laden -------------------------------------------------------------
  {
    await closeDialogs(); await settle();
    const snap = () => ev(() => ({ money: G.state.money, mode: G.state.mode,
      items: G.state.items.map((i) => ({ id: i.id, type: i.type, x: Math.round(i.x * 100) / 100, y: Math.round(i.y * 100) / 100, surface: i.surface, on: !!i.on, sub: i.sub || null, el: i.el || null,
        contents: i.contents.map((c) => [c.id, c.phase, Math.round(c.amount * 1000) / 1000]) })) }));
    await ev(() => { G.dev.ff(2); G.save.now(); });
    const a = await snap();
    await h.reload();
    await h.sleep(300); await closeDialogs();
    const b = await snap();
    const near = (x, y) => typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) <= 0.011
      : Array.isArray(x) ? Array.isArray(y) && x.length === y.length && x.every((v, n) => near(v, y[n]))
      : x && typeof x === 'object' ? !!y && Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => near(x[k], y[k])) : x === y;
    const same = near(a, b);
    ok('9 nach dem Neuladen: gleiche Gegenstände, Inhalte, Geld', same, same ? undefined : { diff: a.items.map((x, n) => [JSON.stringify(x), JSON.stringify(b.items[n])]).filter((p) => p[0] !== p[1]).slice(0, 2), ma: a.money, mb: b.money });
    ok('9 nichts doppelt', new Set(b.items.map((i) => i.id)).size === b.items.length && b.items.length === a.items.length);
    ok('9 alles ruht nach dem Laden', await ev(() => G.world.items().every((i) => i.state === 'rest') && !G.world.busy()));
    await hook();
    await shot('reload');
  }

  // ---- 10. Ausguss ----------------------------------------------------------------------------
  {
    await ev((i) => { const d = G.world.get(i); G.chem.empty(d); G.chem.add(d, 'h2o', 20, 'liquid'); G.chem.add(d, 'nacl', 5, 'solid'); G.world.focus(i); }, ids.dish);
    await h.sleep(700); await settle();
    await closeDialogs();
    const d0 = await item(ids.dish);
    const bin = await ev(() => G.dev.fixture('bin'));
    await h.drag(await h.pos(ids.dish), bin, { steps: 18, hold: 220, release: false });
    const hot = await ev(() => G.world.fixture('bin').hot);
    await shot('bin');
    await page.mouse.up(); await h.sleep(250); await closeDialogs('Leeren'); await settle(7000);
    const d1 = await item(ids.dish);
    ok('10 Ausguss leuchtet beim Darüberhalten', !!hot, hot);
    ok('10 Schale wird geleert und kommt zurück', !!d1 && d1.total < 0.01 && surfacesOk(d1) && Math.abs(d1.x - d0.x) < 0.5, d1);
    const sid = await ev(() => { const s = G.samples.create('Fe'); return s ? s.id : null; });
    await settle();
    const s0 = await item(sid);
    ok('10 Eisenprobe steht auf dem Tisch', surfacesOk(s0) && s0.total > 19, s0);
    await h.drag(await h.pos(sid), await ev(() => G.dev.fixture('bin')), { steps: 18, hold: 200 });
    await h.sleep(250); await closeDialogs('Entsorgen'); await settle(7000);
    ok('10 Probe auf dem Ausguss wird entfernt', (await item(sid)) === null, await item(sid));
  }

  // ---- 11. Ein Bumm -----------------------------------------------------------------------------
  {
    await ev((i) => { const b = G.world.get(i); G.chem.empty(b); G.chem.add(b, 'h2o', 50, 'liquid'); }, ids.beaker);
    const sid = await ev(() => { const s = G.samples.create('K'); return s ? s.id : null; });
    await settle();
    await ev((i) => G.world.focus(i), ids.beaker); await h.sleep(600); await settle(); await closeDialogs();
    await h.drag(await h.pos(sid), await pourPoint(ids.beaker, 1), { steps: 16, hold: 900, release: false });
    await shot('bang');
    await h.sleep(900);
    await page.mouse.up();
    await h.sleep(500); await shot('bang2');
    await ev(() => G.dev.ff(6)); await settle(7000);
    const e = await events(), k = await item(ids.beaker);
    ok('11 Kalium reagiert mit Wasser', e.reaction.includes('k_water'), e.reaction);
    ok('11 Knall wurde gemeldet und verarbeitet', e.bang.length >= 1, e.bang);
    ok('11 Becherglas ist heil und noch da', !!k && surfacesOk(k), k);
    ok('11 leere Probe ist aufgebraucht oder ruht sicher', (await item(sid)) === null || surfacesOk(await item(sid)), await item(sid));
    await closeDialogs();
  }

  // ---- 12. Bild steht, nichts hängt -----------------------------------------------------------------
  await h.sleep(300);
  ok('12 Szene ist am Ende gezeichnet', (await sceneDrawn()) > 40);
  ok('12 nichts in der Hand, Eingabe frei', await ev(() => !G.world.holding() && G.input.active() === null && G.input.enabled() === true));
  await shot('end');
  return summary();

  function summary() {
    const bad = results.filter((r) => !r.ok);
    ok('keine Seitenfehler', h.errors.length === 0, h.errors.slice(0, 5));
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length} bestanden, ${failed.length} fehlgeschlagen  [${tag}]`);
    if (failed.length) throw new Error('Welt-Test fehlgeschlagen: ' + failed.map((r) => r.name).join(' | '));
    void bad;
    return undefined;
  }
};
