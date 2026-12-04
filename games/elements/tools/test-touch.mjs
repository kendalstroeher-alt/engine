// Echte Touch-Ereignisse (über CDP) statt Maus: Gießen, Rühren mit dem Stab aus der Leiste, Verkauf, Wischen im Menü.
//   node tools/play.mjs --dpr 1 --touch --script tools/test-touch.mjs
export default async ({ page, h }) => {
  const log = [], fail = [];
  const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) console.log('FAIL  ' + m); };
  const ev = (fn, a) => page.evaluate(fn, a);
  const swipe = async (from, to, { steps = 16, hold = 0, wiggle = 0 } = {}) => {
    await h.touch('touchStart', [from]); await h.sleep(40);
    for (let i = 1; i <= steps; i++) { await h.touch('touchMove', [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }]); await h.sleep(16); }
    for (let k = 0; k < wiggle; k++) { await h.touch('touchMove', [{ x: to.x + Math.sin(k * 0.7) * 14, y: to.y + Math.cos(k * 0.9) * 4 }]); await h.sleep(30); }
    if (hold) await h.sleep(hold);
    await h.touch('touchEnd', []); await h.sleep(80);
  };
  const tapAt = async (p) => { await h.touch('touchStart', [p]); await h.sleep(50); await h.touch('touchEnd', []); await h.sleep(120); };
  const center = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const over = (id, up = 46) => ev(([i, u]) => { const it = G.world.get(i), m = G.geo.mouth(it); return G.render.worldToClient(m.cx, m.y - u); }, [id, up]);
  const amt = (id, sub, ph) => ev(([i, s, p]) => G.chem.amount(G.world.get(i), s, p), [id, sub, ph]);

  await tapAt(await center('.dialog button.primary'));                       // "Tycoon starten" per Fingertipp
  await h.sleep(300);
  ok(await ev(() => G.state.tutorial.step === 1), 'Begrüßung per Fingertipp bestätigt');
  const ids = await ev(() => ({ water: G.dev.find('stock', 'h2o').id, salt: G.dev.find('stock', 'nacl').id, beaker: G.dev.find('beaker100').id }));

  await swipe(await h.pos(ids.water), await over(ids.beaker), { hold: 2300 }); await h.sleep(500);
  const w = await amt(ids.beaker, 'h2o', 'liquid');
  ok(w >= 25, 'Touch: Wasser eingefüllt (' + w.toFixed(1) + ')');
  await swipe(await h.pos(ids.salt), await over(ids.beaker), { hold: 1500 }); await h.sleep(500);
  const s = (await amt(ids.beaker, 'nacl', 'solid')) + (await amt(ids.beaker, 'nacl', 'dissolved'));
  ok(s >= 4, 'Touch: Salz eingefüllt (' + s.toFixed(1) + ')');
  ok(await ev(([a, b]) => G.world.get(a).surface.indexOf('shelf') === 0 && G.world.get(b).surface.indexOf('shelf') === 0, [ids.water, ids.salt]), 'Vorratsbehälter stehen wieder im Regal');

  const dip = await ev((i) => { const it = G.world.get(i); return G.render.worldToClient(it.x, it.y - 6); }, ids.beaker);
  await swipe(await center('#dock .tool[data-tool="rod"]'), dip, { wiggle: 110 }); await h.sleep(700);
  const solid = await amt(ids.beaker, 'nacl', 'solid');
  ok(solid < 0.3, 'Touch: mit dem Glasstab gelöst (Rest ' + solid.toFixed(2) + ')');

  const crate = await ev(() => G.dev.fixture('crate'));
  await swipe(await h.pos(ids.beaker), { x: crate.x, y: crate.y }, { steps: 20, hold: 250 }); await h.sleep(500);
  ok(await page.locator('.dialog').count() === 1, 'Touch: Verkaufsdialog');
  await tapAt(await center('.dialog button.primary')); await h.sleep(800);
  ok(await ev(() => G.state.money > 0), 'Touch: Verkauf gebucht (' + await ev(() => G.state.money) + ' €)');

  // Menü: mit dem Finger wischen muss die Liste rollen, die Szene bleibt stehen
  await tapAt(await center('#dock-shop')); await h.sleep(500);
  const cam0 = await ev(() => G.state.cam.x);
  const body = await page.locator('#sheet-root .sheet-body').first().boundingBox();
  await swipe({ x: body.x + body.width / 2, y: body.y + body.height * 0.75 }, { x: body.x + body.width / 2, y: body.y + body.height * 0.25 }, { steps: 12 });
  await h.sleep(500);
  const st = await ev(() => document.querySelector('#sheet-root .sheet-body').scrollTop);
  ok(st > 40, 'Touch: Laden lässt sich wischen (scrollTop ' + Math.round(st) + ')');
  ok(await ev((c) => G.state.cam.x === c, cam0), 'Szene bewegt sich hinter dem Menü nicht');
  await tapAt(await center('#sheet-root .sheet-close, #sheet-root button[aria-label="Schließen"]')); await h.sleep(400);
  ok(await ev(() => G.ui.currentSheet() === null), 'Touch: Menü geschlossen');

  // Hintergrund wischen schwenkt die Kamera
  const c1 = await ev(() => G.state.cam.x);
  await swipe({ x: 300, y: 420 }, { x: 80, y: 425 }, { steps: 12 }); await h.sleep(400);
  const c2 = await ev(() => G.state.cam.x);
  const fits = await ev(() => G.view.w >= G.state.world.w);     // iPad quer: das ganze Labor ist sichtbar, nichts zu schwenken
  ok(fits ? c2 === c1 : c2 > c1 + 20, fits ? 'Touch: ganzes Labor sichtbar – Wischen schwenkt nicht' : 'Touch: Wischen auf der Wand schwenkt das Labor (' + Math.round(c1) + ' → ' + Math.round(c2) + ')');

  console.log(log.join('\n'));
  console.log(`\n${log.length} bestanden, ${fail.length} fehlgeschlagen`);
  if (fail.length) throw new Error(fail.length + ' Prüfungen fehlgeschlagen');
};
