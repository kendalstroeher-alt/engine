// ================= UPDATE 152 – EINSATZ-REGISSEUR: dynamische Missionen =================
// Beobachtet Druck und Lage (eigene Gesundheit, Verluste, Gegner in der Nähe, Sektorwechsel) und löst darauf passende,
// nicht vorgeschriebene Ereignisse aus: Hinterhalt, Gegenstoß, Nachschub, Verwundete bergen, Offizier ausschalten,
// MG-Nest, Artillerieschlag, Verstärkung, Wetterumschwung, Funksprüche und Entscheidungen mit Folgen.
// Wer dominiert, bekommt härtere Lagen; wer ins Hintertreffen gerät, bekommt Hilfe. Läuft in allen Angriffs- und
// Verteidigungsmissionen der Kampagne (nicht in der Freien Welt, nicht auf der Strategiekarte) und hängt nur an G.hk.
(() => {
  const O = window.__okt; if (!O || O._dir152) return; O._dir152 = 1;
  const { G, E, W, A } = O; if (!G || !G.hk || !E || !W) return;
  const rnd = Math.random, hyp = Math.hypot, TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, pick = (a) => a[(rnd() * a.length) | 0];
  const say = (t, s) => { try { G.say(t, s || 6); } catch (e) { /* */ } };
  const sfx = (k, v) => { try { A.sfx(k, v); } catch (e) { /* */ } };
  const angD = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

  let M = null, st = null;
  const D = O.director = { on: true, get st() { return st; } };

  // ---------- Zustand je Einsatz ----------
  const fresh = () => ({ t: 0, next: 38 + rnd() * 14, last: '', cnt: {}, evs: [], marks: [], objs: [], won: 0, lost: 0, a0: 0, secSeen: 0, counterAt: -1, wxOrig: undefined, wxEnd: 0,
    dec: null, decN: 0, kills: [], tick1: 0, struggle: 0, dominance: 0.3, tension: 0, ratio: 1, hpr: 1, calm: 0, radioAt: 60 + rnd() * 30 });
  const live = () => !!(st && M && D.on && !G.open && G.run && !G.over && !G.cine && !G.stratMode && M.tickets < 900 && (M.mode === 'attack' || M.mode === 'defend') && G.p && !G.p.dead && !G.paused);
  const foeName = () => M.era === 'ww2' ? 'die Wehrmacht' : M.era === 'kuba' ? 'Batistas Soldaten' : M.era === 'korea' ? 'der Gegner' : M.era === 'kurdistan' ? 'die Räuber' : M.era === 'de' ? (M.foe ? 'das ' + M.foe : 'die Gegner') : 'die Weißen';
  const nameList = () => { try { return M.era === 'kurdistan' ? NAMES_KD : M.era === 'korea' ? NAMES_KO : M.era === 'kuba' ? NAMES_KU : M.era === 'de' ? NAMES_DE : NAMES; } catch (e) { return ['Genosse']; } };

  // ---------- Hilfen ----------
  function rel(x, z) { const P = G.p, dx = x - P.x, dz = z - P.z, fw = dx * Math.sin(P.yaw) + dz * Math.cos(P.yaw), rt = dx * -Math.cos(P.yaw) + dz * Math.sin(P.yaw); return { d: hyp(dx, dz), ang: Math.atan2(rt, fw) }; }
  function where(x, z) { const r = rel(x, z), a = Math.abs(r.ang); return a < 0.65 ? 'voraus' : a > 2.3 ? 'in unserem Rücken' : r.ang > 0 ? 'rechts' : 'links'; }
  function blocked(x, z, r) { if (Math.abs(x) > 106 || Math.abs(z) > 106) return true; try { if (W.hAt(x, z) < -0.15) return true; for (const c of W.col) { if (c.y1 - c.y0 < 0.6) continue; if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return true; } } catch (e) { /* */ } return false; }
  // freien Platz im Ring um (cx,cz) suchen; bias: Richtung (Bogenmass), die bevorzugt wird; spread: Streuung dieser Richtung
  function spot(cx, cz, rmin, rmax, bias, spread, r) { for (let i = 0; i < 40; i++) { const a = bias === undefined ? rnd() * TAU : bias + (rnd() - 0.5) * 2 * (spread === undefined ? 0.8 : spread), d = rmin + rnd() * (rmax - rmin), x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d; if (!blocked(x, z, r || 1.4)) return [x, z]; } return null; }
  const enemySide = () => { const s = M.sectors && M.sectors[Math.min(G.sec, M.sectors.length - 1)]; if (M.mode === 'defend' && M.wSpawn) return [M.wSpawn[0], M.wSpawn[1]]; return s ? [s.x, s.z] : [0, 60]; };
  function aliveFoes() { let n = 0; for (const u of G.units) if (!u.dead && u.team === 1 && u.type !== 'civ') n++; return n; }
  function foes(n, x, z, spread, o, type) { const out = []; for (let i = 0; i < n; i++) { const p = spot(x, z, 0, spread, undefined, undefined, 0.9) || [clamp(x, -104, 104), clamp(z, -104, 104)]; const u = G.spawn(1, type || 'inf', p[0], p[1], Object.assign({ dirU: 1 }, o || {})); out.push(u); } return out; }
  function mark(o) { o.id = o.id || ('m' + Math.random().toString(36).slice(2, 7)); st.marks.push(o); return o; }
  function unmark(o) { const i = st.marks.indexOf(o); if (i >= 0) st.marks.splice(i, 1); }
  const diff = () => clamp(0.85 + st.dominance * 0.5 - st.struggle * 0.35, 0.6, 1.5);

  // ---------- Bewertung der Lage (jede Sekunde) ----------
  function assess() { const P = G.p; let near = 0, al = 0; for (const u of G.units) { if (u.dead || u.type === 'civ') continue; if (u.team === 1) { if (hyp(u.x - P.x, u.z - P.z) < 45) near++; } else if (u.team === 0) al++; }
    if (!st.a0 && st.t > 3) st.a0 = Math.max(6, al); const ratio = st.a0 ? clamp(al / st.a0, 0, 1.2) : 1, hpr = clamp(P.hp / (P.max || 100), 0, 1), k = G.stats ? G.stats.kills : 0;
    st.kills.push([st.t, k]); while (st.kills.length > 1 && st.t - st.kills[0][0] > 60) st.kills.shift(); const kr = st.kills.length > 1 ? (k - st.kills[0][1]) : 0;
    st.tension = clamp(near / 8, 0, 1); st.ratio = ratio; st.hpr = hpr;
    st.struggle = clamp((0.55 - ratio) / 0.4, 0, 1) * 0.6 + clamp((0.5 - hpr) / 0.4, 0, 1) * 0.4;
    st.dominance = clamp((ratio - 0.6) / 0.4, 0, 1) * 0.5 + clamp((hpr - 0.6) / 0.4, 0, 1) * 0.25 + clamp(kr / 14, 0, 1) * 0.25;
    st.calm = near === 0 ? st.calm + 1 : 0; }

  // ---------- Ereignisse ----------
  const EV = {};
  const caps = { ambush: 4, counter: 9, supply: 3, wounded: 2, officer: 2, mgnest: 2, barrage: 3, reinf: 3, weather: 1, decision: 2, radio: 6 };
  const T = { dur: 0 };
  function begin(type, o) { const ev = Object.assign({ type, t0: st.t, ok: null }, o || {}); st.evs.push(ev); st.cnt[type] = (st.cnt[type] || 0) + 1; st.last = type; return ev; }
  const SCORED = { ambush: 1, counter: 1, supply: 1, wounded: 1, officer: 1, mgnest: 1 };
  function finish(ev, ok, txt, s) { if (ev.ok !== null) return; ev.ok = !!ok; if (SCORED[ev.type]) { if (ok) st.won++; else st.lost++; } if (txt) say(txt, s || 7); for (const m of ev.marks || []) unmark(m); }
  // Beutekiste an einer Stelle ablegen (zaehlt als eigene Lage, aber nicht als ausgeloeste Regie-Lage)
  function dropCrate(x, z, label, ttl) { const ev = { type: 'supply', t0: st.t, ok: null, x, z, until: st.t + ttl }; ev.marks = [mark({ x, z, label, col: '#8fd16a' })]; ev.obj = { k: 'crate', x, z, ev }; st.objs.push(ev.obj); st.evs.push(ev);
    ev.tick = () => { if (st.t > ev.until) { const i = st.objs.indexOf(ev.obj); if (i >= 0) st.objs.splice(i, 1); finish(ev, false); } }; return ev; }

  // --- Hinterhalt: Gegner tauchen vor oder neben dem Spieler auf und stürmen ---
  EV.ambush = () => { const P = G.p, n = Math.round(clamp((4 + st.dominance * 3) * diff(), 3, 8)), p = spot(P.x, P.z, 34, 50, P.yaw, 1.0); if (!p) return false;
    const us = foes(n, p[0], p[1], 5, { tx: P.x, tz: P.z, dirRush: 1 }, M.cav && rnd() < M.cav * 0.5 ? 'cav' : 'inf'); const ev = begin('ambush', { us, until: st.t + 60 });
    const w = where(p[0], p[1]); sfx('crack', 0.9); say('Hinterhalt ' + w + '! ' + foeName()[0].toUpperCase() + foeName().slice(1) + ' brechen aus der Deckung!', 6); ev.marks = [mark({ x: p[0], z: p[1], label: 'HINTERHALT', col: '#ff5a3c', t: 9 })]; ev.tick = () => { const dead = ev.us.filter(u => u.dead).length; if (dead >= ev.us.length * 0.6 || st.t > ev.until) finish(ev, dead >= ev.us.length * 0.6, dead >= ev.us.length * 0.6 ? 'Hinterhalt abgewehrt. Die Genossen gehen weiter vor.' : '', 5); }; return true; };

  // --- Gegenstoß nach Sektorwechsel: der Feind schlägt zurück, um das Verlorene wiederzugewinnen ---
  EV.counter = () => { const P = G.p, secs = M.sectors || [], s = secs[Math.max(0, Math.min(G.sec - 1, secs.length - 1))] || secs[0]; if (!s) return false; const es = enemySide(), p = spot(es[0], es[1], 8, 26, undefined, undefined, 1.2) || [es[0], es[1]];
    const n = Math.round(clamp((5 + st.dominance * 3) * diff(), 4, 9)), us = foes(n, p[0], p[1], 6, { tx: s.x + (rnd() - 0.5) * 6, tz: s.z + (rnd() - 0.5) * 6, dirRush: 1, dirTarget: [s.x, s.z] }, 'inf');
    if (M.cav && rnd() < M.cav) us.push(...foes(Math.round(2 + diff()), p[0], p[1], 8, { tx: s.x, tz: s.z, dirRush: 0 }, 'cav')); const ev = begin('counter', { us, until: st.t + 75, sec: s });
    sfx('ura', 0.5); say('Gegenstoß auf ' + s.n + '! ' + foeName()[0].toUpperCase() + foeName().slice(1) + ' wollen den Sektor zurückerobern!', 7); ev.marks = [mark({ x: p[0], z: p[1], label: 'GEGENSTOSS', col: '#ff5a3c', t: 12 })];
    ev.tick = () => { const dead = ev.us.filter(u => u.dead).length; if (dead >= ev.us.length * 0.8 || st.t > ev.until) finish(ev, dead >= ev.us.length * 0.6, dead >= ev.us.length * 0.6 ? 'Der Gegenstoß ist gebrochen! ' + s.n + ' bleibt in unserer Hand.' : 'Der Gegenstoß verläuft im Sand.', 6); if (ev.ok) { G.rub += 20; } }; return true; };

  // --- Nachschubkiste: Munition, Verbandszeug, Granaten ---
  EV.supply = () => { const P = G.p, sp = spot(P.x, P.z, 12, 24, P.yaw + Math.PI, 1.2, 1.5); if (!sp) return false; begin('supply', { ok: true }); dropCrate(sp[0], sp[1], 'NACHSCHUB', 100); sfx('pfiff', 0.35); say('Nachschub: Eine Kiste mit Munition und Verbandszeug liegt ' + where(sp[0], sp[1]) + '.', 6); return true; };
  function crateTaken(ev) { const P = G.p, WE = (typeof WEAP !== 'undefined') ? WEAP : null; try { P.hp = Math.min(P.max || 100, P.hp + 35); if (WE) P.ws.forEach(w => { w.mag = WE[w.id].mag; w.res = WE[w.id].res; }); P.nades = Math.min(6, (P.nades || 0) + 2); } catch (e) { /* */ }
    G.rub += 10; sfx('crate'); st.objs.splice(st.objs.indexOf(ev.obj), 1); finish(ev, true, 'Nachschub aufgenommen: Munition aufgefüllt, Verband angelegt, zwei Handgranaten.', 6); }

  // --- Verwundeten Kameraden bergen ---
  EV.wounded = () => { const P = G.p, sp = spot(P.x, P.z, 22, 40, P.yaw + Math.PI * 0.75, 1.4, 1.5) || spot(P.x, P.z, 18, 34, undefined, undefined, 1.5); if (!sp) return false; const ev = begin('wounded', { x: sp[0], z: sp[1], until: st.t + 90, prog: 0, name: pick(nameList()) });
    ev.marks = [mark({ x: sp[0], z: sp[1], label: 'VERWUNDETER', col: '#ffffff' })]; ev.obj = { k: 'wounded', x: sp[0], z: sp[1], ev }; st.objs.push(ev.obj); say('Ein Verwundeter ruft um Hilfe, ' + where(sp[0], sp[1]) + '. Hinlaufen und kurz bei ihm bleiben!', 7);
    ev.tick = (dt) => { const P2 = G.p, d = hyp(P2.x - ev.x, P2.z - ev.z); if (d < 2.8) { ev.prog += dt; ev.marks[0].label = 'VERBINDEN ' + Math.min(99, Math.round(ev.prog / 2.5 * 100)) + ' %'; if (ev.prog >= 2.5) { st.objs.splice(st.objs.indexOf(ev.obj), 1);
        const sq = G.units.filter(u => u.squad && !u.dead).length; if (sq < (G.sqMax || 6) + 2) { const u = G.spawn(0, 'inf', ev.x, ev.z, { squad: true, name: ev.name }); void u; finish(ev, true, ev.name + ' ist wieder auf den Beinen und schließt sich dem Trupp an.', 7); } else { P2.hp = Math.min(P2.max || 100, P2.hp + 25); finish(ev, true, ev.name + ' ist versorgt. Er gibt dir seinen Verbandskasten.', 6); } G.rub += 10; sfx('bandage'); } } else { ev.prog = Math.max(0, ev.prog - dt * 0.5); ev.marks[0].label = 'VERWUNDETER'; }
      if (st.t > ev.until) { st.objs.splice(st.objs.indexOf(ev.obj), 1); finish(ev, false, 'Der Verwundete wurde von Sanitätern weggetragen.', 5); } }; return true; };

  // --- Offizier ausschalten: bricht die Moral der Gegner ---
  EV.officer = () => { const es = enemySide(), p = spot(es[0], es[1], 2, 20, undefined, undefined, 1.2); if (!p || aliveFoes() < 3) return false; const off = G.spawn(1, 'inf', p[0], p[1], { hp: 230, dirOff: 1, dirU: 1 }); foes(3, p[0], p[1], 6, { dirU: 1 }, 'inf');
    const ev = begin('officer', { u: off, until: st.t + 130 }); ev.marks = [mark({ u: off, label: 'OFFIZIER', col: '#f2c230' })]; sfx('pfiff', 0.4); say('Ein ' + (M.era === 'ww2' ? 'Hauptmann' : M.era === 'kurdistan' ? 'Anführer' : 'Offizier') + ' ' + where(p[0], p[1]) + ' feuert seine Leute an. Schaltest du ihn aus, geraten sie ins Wanken!', 7);
    ev.tick = () => { if (off.dead) { finish(ev, true, 'Der Offizier ist gefallen! ' + foeName()[0].toUpperCase() + foeName().slice(1) + ' geraten ins Wanken.', 7); G.rub += 30; if (G.tickets !== undefined) G.tickets += 5; st.daze = 9; sfx('cap'); } else if (st.t > ev.until) finish(ev, false, 'Der Offizier hat sich hinter die Linien zurückgezogen.', 5); }; return true; };

  // --- MG-Nest: nur wer es ausschaltet, kommt ungeschoren weiter ---
  EV.mgnest = () => { const es = enemySide(), P = G.p, b = Math.atan2(es[0] - P.x, es[1] - P.z), p = spot(P.x, P.z, 46, 70, b, 0.7, 1.6) || spot(es[0], es[1], 4, 18, undefined, undefined, 1.6); if (!p) return false; const mg = G.spawn(1, 'mg', p[0], p[1], { hp: 150, dirU: 1 }); foes(2, p[0], p[1], 5, { dirU: 1 }, 'inf');
    const ev = begin('mgnest', { u: mg, x: p[0], z: p[1], until: st.t + 120 }); ev.marks = [mark({ u: mg, label: 'MG-NEST', col: '#ff5a3c' })]; say('MG-Nest ' + where(p[0], p[1]) + '! Von der Seite fassen oder mit Granaten ausräuchern!', 7); sfx('mg', 0.5);
    ev.tick = () => { if (mg.dead) { finish(ev, true, 'MG-Nest ausgeschaltet. In den Resten liegt Munition.', 6); G.rub += 25; dropCrate(ev.x, ev.z, 'BEUTE', 60); } else if (st.t > ev.until) finish(ev, false); }; return true; };

  // --- Artillerieschlag: roter Ring am Boden, wenige Sekunden Vorwarnung ---
  EV.barrage = () => { const P = G.p, vx = (P.vx || 0), vz = (P.vz || 0); let x = P.x + vx * 1.5 + (rnd() - 0.5) * 10, z = P.z + vz * 1.5 + (rnd() - 0.5) * 10; x = clamp(x, -100, 100); z = clamp(z, -100, 100); const warn = 4.8;
    const ev = begin('barrage', { x, z, warn, until: st.t + warn + 4, fired: 0 }); ev.marks = [mark({ x, z, label: 'ARTILLERIE', col: '#ff3b2e' })]; sfx('incoming', 1); sfx('warn', 0.7); say('Artillerie! Raus aus dem roten Ring, schnell!', 6);
    const shells = Math.round(clamp(4 + diff() * 2, 4, 8)); for (let i = 0; i < shells; i++) { const a = rnd() * TAU, r = i ? 3 + rnd() * 8 : 1.5, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r; (G.pend = G.pend || []).push({ t: warn + i * 0.42, f: () => { try { if (!G.run || G.over) return; G.explode(sx, W.hAt(sx, sz), sz, 6.5, 85, 1); ev.fired++; } catch (e) { /* */ } } }); }
    ev.tick = () => { if (st.t > ev.until) finish(ev, true); }; ev.ring = true; return true; };

  // --- Verstärkung, wenn es eng wird ---
  EV.reinf = () => { const rs = G.rs, n = Math.round(5 + st.struggle * 3); G.wave(0, 'inf', n, rs[0], rs[1] + 4, 10); const ev = begin('reinf'); sfx('ura', 0.55); say('Verstärkung! Kameraden aus dem Nachbarabschnitt greifen ein: ' + n + ' Mann.', 7); try { G.tickets += 6; } catch (e) { /* */ } finish(ev, true); return true; };

  // --- Wetterumschwung ---
  EV.weather = () => { if (M.wx) return false; const opts = M.era === 'kuba' ? ['rain'] : M.era === 'kurdistan' ? ['dust'] : M.era === 'ww2' || M.era === 'korea' ? ['dust', 'rain'] : ['rain', 'dust']; const w = pick(opts); st.wxOrig = M.wx; M.wx = w; st.wxEnd = st.t + 80 + rnd() * 50; const ev = begin('weather');
    say(w === 'rain' ? 'Ein Regenschauer zieht auf. Der Boden wird schwer, das Rauschen schluckt die Geräusche.' : 'Staub und Rauch treiben über das Feld. Die Sicht wird schlechter.', 7); finish(ev, true); return true; };

  // --- Funkspruch (Atmosphäre mit Hinweis auf die Gesamtlage) ---
  const RADIO = { rev: ['Funkspruch vom Stab: Im Nachbarabschnitt tritt die Rote Garde zum Gegenangriff an.', 'Funkspruch: Die Arbeiter des Viertels bringen Brot und Patronen. Haltet durch!', 'Funkspruch: Feindliche Reserven werden von Süden gemeldet.', 'Der Kommissar ruft: Das Banner darf nicht fallen, Genossen!'],
    ww2: ['Funkspruch der Division: Die Nachbarn rücken auf unserer Höhe vor. Tempo halten.', 'Funkspruch: Aufklärer melden Bewegung beim Gegner. Es wird gleich lauter.', 'Frontzeitung: Unser Vormarsch wird gelesen, überall, vom Ural bis zur Spree.', 'Funkspruch: Artillerie ist eingeschossen. Nicht in offenen Ebenen verweilen.'],
    de: ['Funkspruch der Ruhrarmee: Die Werke stehen still, die Arbeiter tragen Waffen. Haltet die Linie!', 'Meldung: Die Nachbarkompanie hat Verbindung aufgenommen.', 'Ein Bote ruft: Hinter dem Bahndamm sammeln sich Freikorps-Leute.'],
    kuba: ['Radio Rebelde: Die Stimme der Sierra erreicht jedes Dorf. Compañeros, weiter!', 'Funk: Die Bauern zeigen uns den Weg durch das Zuckerrohr.', 'Meldung: Batistas Verstärkung steckt auf der Landstraße fest.'],
    korea: ['Funk: Der Gegner baut Stellungen am Hang. Vorsicht bei Minen.', 'Meldung: Nachschub ist unterwegs, aber die Straße ist vereist.'],
    kurdistan: ['Ein Bote reitet heran: Die Dörfer der Täler stehen hinter uns. Haltet die Pässe.', 'Rauch über dem Pass: Der Feind sammelt sich. Habt Acht, Peschmerga.'] };
  EV.radio = () => { const L = RADIO[M.era] || RADIO.rev; const ev = begin('radio'); say(pick(L), 7); finish(ev, true); return true; };

  // --- Entscheidungen mit Folgen ---
  function decide(opt) { const d = st.dec; if (!d) return; st.dec = null; const el = document.getElementById('dirDec'); if (el) el.classList.remove('on'); const i = clamp(opt === undefined ? d.def : opt, 0, 1); d.fx[i](); finish(d.ev, true); sfx('click'); }
  function ask(ev, title, text, a, b, def, fxA, fxB, secs) { st.dec = { ev, def, fx: [fxA, fxB], t: secs || 14, secs: secs || 14 }; const el = document.getElementById('dirDec'); if (!el) return; el.querySelector('h3').textContent = title; el.querySelector('p').textContent = text; const bs = el.querySelectorAll('button'); bs[0].textContent = '1 · ' + a; bs[1].textContent = '2 · ' + b; el.classList.add('on'); sfx('pfiff', 0.3); }
  EV.decision = () => { if (st.dec) return false; const ev = begin('decision'), P = G.p, which = st.decN++ % 2;
    if (which === 0) { // Gefangene: aufnehmen oder weiterziehen
      const p = spot(P.x, P.z, 14, 26, P.yaw, 0.7, 1.2); if (!p) { st.decN--; st.cnt.decision--; st.evs.pop(); return false; } const pris = []; for (let i = 0; i < 4; i++) pris.push(G.spawn(1, 'inf', p[0] + (i - 1.5) * 1.3, p[1] + rnd(), { surr: 0.01, dirU: 1, hp: 60 }));
      ask(ev, 'GEFANGENE', 'Vier ' + (M.era === 'kurdistan' ? 'Räuber' : 'Gegner') + ' haben die Waffen weggeworfen und heben die Hände. Was tust du, Genosse?', 'Aufnehmen: sie kämpfen künftig mit uns', 'Weiter, keine Zeit für Gefangene', 1,
        () => { let n = 0; for (const u of pris) { if (!u.dead && n < 2) { G.spawn(0, 'inf', u.x, u.z, { squad: true, name: pick(nameList()) }); n++; } u.dead = true; u.deadT = 99; } if (G.stats) G.stats.defect += Math.max(1, n); G.rub += 15; say('Zwei der Gefangenen schließen sich dem Trupp an. Die anderen helfen beim Tragen.', 7); sfx('cap'); },
        () => { for (const u of pris) { u.dead = true; u.deadT = 99; } const back = rnd() < 0.45; if (back) { (G.pend = G.pend || []).push({ t: 22, f: () => { if (!G.run || G.over) return; const p2 = spot(P.x, P.z, 26, 38, P.yaw + Math.PI, 0.8) || [P.x, P.z - 30]; foes(3, p2[0], p2[1], 3, { tx: G.p.x, tz: G.p.z, dirRush: 1 }, 'inf'); say('Die Entwaffneten haben sich neue Gewehre geholt und greifen von hinten an!', 7); sfx('crack', 0.8); } }); } say('Du ziehst weiter. Die Gefangenen werden dem Stab überlassen.', 5); G.rub += 10; }, 11);
    } else { // Stab: Entlastungsangriff oder Stellung halten
      ask(ev, 'FUNKSPRUCH VOM STAB', 'Der Nachbarabschnitt steht unter Druck. Ein Entlastungsangriff bindet den Gegner, kostet aber Blut. Oder die Stellung halten und Atem holen?', 'Entlastungsangriff: +8 Reserve, aber der Gegner schlägt zurück', 'Stellung halten: Verband und Munition', 1,
        () => { try { G.tickets += 8; } catch (e) { /* */ } sfx('ura', 0.6); say('Der Entlastungsangriff läuft. Wir binden den Gegner, nun kommt seine Antwort.', 6); (G.pend = G.pend || []).push({ t: 24, f: () => { if (!G.run || G.over || !live()) return; const P2 = G.p, p2 = spot(P2.x, P2.z, 34, 46, P2.yaw, 1.2); if (!p2) return; foes(Math.round(5 * diff()) + 1, p2[0], p2[1], 6, { tx: P2.x, tz: P2.z, dirRush: 1 }, 'inf'); say('Die Antwort des Gegners: Sturm auf unsere Stellung!', 6); sfx('ura', 0.5); } }); },
        () => { const P2 = G.p; P2.hp = Math.min(P2.max || 100, P2.hp + 30); try { if (typeof WEAP !== 'undefined') P2.ws.forEach(w => { w.mag = WEAP[w.id].mag; w.res = WEAP[w.id].res; }); } catch (e) { /* */ } say('Wir halten die Stellung, verbinden und teilen Munition aus.', 6); sfx('cap'); }, 14); }
    return true; };

  // ---------- Auswahl ----------
  function weights() { const w = {}, calm = st.calm > 20, t = st.t, att = M.mode === 'attack';
    w.ambush = (calm ? 1.5 : 0.7) * (0.6 + st.dominance) * (t > 55 ? 1 : 0);
    w.supply = 0.35 + st.struggle * 3 + (st.hpr < 0.5 ? 1.5 : 0);
    w.wounded = (st.ratio < 0.9 ? 0.9 : 0.4);
    w.officer = (att ? 0.9 : 0.7) * (t > 75 ? 1 : 0);
    w.mgnest = (att ? 1.0 : 0.3) * (t > 60 ? 1 : 0);
    w.barrage = (M.mode === 'defend' ? 1.4 : 0.8) * (st.tension > 0.15 ? 1.3 : 0.7) * (t > 50 ? 1 : 0);
    w.reinf = st.struggle > 0.45 ? 3 + st.struggle * 3 : 0;
    w.weather = !M.wx && t > 70 ? 0.5 : 0;
    w.decision = t > 90 && !st.dec ? 0.9 : 0;
    w.radio = 0.5;
    for (const k in w) { if ((st.cnt[k] || 0) >= (caps[k] || 3)) w[k] = 0; if (k === st.last) w[k] *= 0.15; if (st.evs.some(e => e.ok === null && e.type === k)) w[k] = 0; }
    if (st.evs.some(e => e.ok === null && (e.type === 'officer' || e.type === 'mgnest'))) { w.officer = 0; w.mgnest = 0; }
    return w; }
  function choose() { const w = weights(); let sum = 0; for (const k in w) sum += w[k]; if (sum <= 0) return null; let r = rnd() * sum; for (const k in w) { r -= w[k]; if (r <= 0) return k; } return null; }
  D.force = (type) => { if (!st) return false; try { return !!EV[type](); } catch (e) { console.error('[Regisseur]', e); return false; } };
  D.counterNow = () => { st.counterAt = st.t; };

  // ---------- Takt ----------
  G.hk.start.push((mi, m) => { try { M = m; if (st && st.wxOrig !== undefined) { /* alte Mission wird unten wiederhergestellt */ } st = fresh(); ow.t = 0; ow.next = 150 + rnd() * 90; ow.on = false; const el = document.getElementById('dirDec'); if (el) el.classList.remove('on'); st.wxOrig = m.__wx0 === undefined ? (m.__wx0 = m.wx) : m.__wx0; m.wx = m.__wx0; st.secSeen = 0; const lay = document.getElementById('dirMk'); if (lay) lay.innerHTML = ''; } catch (e) { console.error('[Regisseur-Start]', e); } });
  // Freie Welt: Wetterwechsel mit Regenschauern (Stimmung, kein Eingriff in Aufträge)
  const ow = { t: 0, next: 150, end: 0, on: false };
  function openWeather(dt) { if (!M || !G.open || !G.run || G.over || G.paused || G.cine) return; ow.t += dt;
    if (!ow.on && ow.t > ow.next) { ow.on = true; ow.end = ow.t + 70 + rnd() * 70; M.wx = M.era === 'kuba' ? 'rain' : pick(['rain', 'rain', 'dust']); say(M.wx === 'rain' ? 'Ein Regenschauer zieht über den Bezirk.' : 'Wind treibt Staub über die Wege.', 6); }
    else if (ow.on && ow.t > ow.end) { ow.on = false; M.wx = M.__wx0; ow.next = ow.t + 200 + rnd() * 220; say('Das Wetter klart wieder auf.', 5); } }
  G.hk.upd.push((dt) => { try { if (G.open) { openWeather(dt); return; } if (!st || !M) return; if (!live()) { if (st.dec && (G.over || !G.run)) { st.dec = null; const el = document.getElementById('dirDec'); if (el) el.classList.remove('on'); } return; }
      st.t += dt; st.tick1 -= dt; if (st.tick1 <= 0) { st.tick1 = 1; assess(); }
      // Wetter zurücknehmen
      if (st.wxEnd && st.t > st.wxEnd) { M.wx = st.wxOrig; st.wxEnd = 0; say('Das Wetter beruhigt sich wieder.', 5); }
      // Sektorwechsel -> Gegenstoß vorbereiten (nur im Angriff)
      if (M.mode === 'attack' && G.sec > st.secSeen) { if (st.secSeen > 0 || G.sec > 0) st.counterAt = st.t + 14 + rnd() * 10; st.secSeen = G.sec; if (G.sec > 0 && st.struggle < 0.3) { /* Funk zur Lage nach Erfolg */ } }
      if (st.counterAt > 0 && st.t >= st.counterAt && st.tension < 0.9) { st.counterAt = -1; if ((st.cnt.counter || 0) < caps.counter && rnd() < 0.85) EV.counter(); }
      // Entscheidungen: Zeitbalken und Ablauf
      if (st.dec) { st.dec.t -= dt; const el = document.getElementById('dirDec'); if (el) { const b = el.querySelector('i'); if (b) b.style.width = Math.max(0, st.dec.t / st.dec.secs * 100) + '%'; } if (st.dec.t <= 0) decide(); }
      // Ereignisse ticken
      for (let i = st.evs.length - 1; i >= 0; i--) { const e = st.evs[i]; if (e.ok !== null) { if (st.t - e.t0 > 30) st.evs.splice(i, 1); continue; } if (e.tick) e.tick(dt); }
      // Nachschubkisten einsammeln
      for (const o of st.objs.slice()) if (o.k === 'crate' && hyp(G.p.x - o.x, G.p.z - o.z) < 2.0) crateTaken(o.ev);
      // Aufgerüttelte Gegner (Offizier gefallen)
      if (st.daze > 0) { st.daze -= dt; for (const u of G.units) if (!u.dead && u.team === 1 && u.type !== 'civ') u.supp = Math.max(u.supp, 0.82); }
      // Stürmende Trupps verfolgen den Spieler weiter
      st.rushT = (st.rushT || 0) - dt; if (st.rushT <= 0) { st.rushT = 2.5; for (const u of G.units) if (!u.dead && u.dirRush && u.team === 1) { if (u.dirTarget && hyp(G.p.x - u.dirTarget[0], G.p.z - u.dirTarget[1]) > 55) continue; if (hyp(G.p.x - u.x, G.p.z - u.z) < 60) { u.tx = G.p.x + (rnd() - 0.5) * 8; u.tz = G.p.z + (rnd() - 0.5) * 8; } } }
      // Regie: nächstes Ereignis
      if (st.t >= st.next && st.tension < 0.8 && st.evs.filter(e => e.ok === null && e.type !== 'radio').length < 2) { const k = choose(); if (k && EV[k]) { let ok = false; try { ok = EV[k](); } catch (e) { console.error('[Regisseur]', k, e); } st.next = st.t + clamp(46 - st.dominance * 14 - st.struggle * 12, 24, 70) + rnd() * 14; if (!ok) st.next = st.t + 6; } else st.next = st.t + 10; }
    } catch (e) { if (!D._err) { D._err = 1; console.error('[Regisseur]', e); } } });

  // ---------- Darstellung: Markierungen im HUD und Bauteile in der Welt ----------
  const hud = document.getElementById('hud'); let layer = null;
  if (hud) { layer = document.createElement('div'); layer.id = 'dirMk'; hud.insertBefore(layer, hud.firstChild);
    const dec = document.createElement('div'); dec.id = 'dirDec'; dec.innerHTML = '<h3></h3><p></p><div class="dbt"><button type="button"></button><button type="button"></button></div><b><i></i></b>'; hud.appendChild(dec);
    const bs = dec.querySelectorAll('button'); bs[0].onclick = (e) => { e.stopPropagation(); decide(0); }; bs[1].onclick = (e) => { e.stopPropagation(); decide(1); };
    window.addEventListener('keydown', (e) => { if (st && st.dec && (e.key === '1' || e.key === '2') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); decide(+e.key - 1); } }, true); }
  const els = new Map();
  function updMarks() { if (!layer) return; const P = G.p; const seen = new Set();
    if (st && live()) for (const m of st.marks) { if (m.u) { if (m.u.dead) continue; m.x = m.u.x; m.z = m.u.z; } if (m.t && st.t - (m.t0 || (m.t0 = st.t)) > m.t) continue; const y = W.hAt(m.x, m.z) + (m.u ? 3.0 : 2.4), p = E.project(m.x, y, m.z), d = hyp(m.x - P.x, m.z - P.z); let el = els.get(m); if (!el) { el = document.createElement('div'); el.className = 'dm'; el.innerHTML = '<span></span><b></b>'; layer.appendChild(el); els.set(m, el); } seen.add(m);
      let u = p[0], v = p[1], off = false; if (!p[2] || u < 0.04 || u > 0.96 || v < 0.08 || v > 0.9) { off = true; const r = rel(m.x, m.z); u = clamp(0.5 + Math.sin(r.ang) * 0.5, 0.02, 0.98); v = Math.abs(r.ang) < 1.6 ? 0.2 : 0.84; el.classList.toggle('l', u < 0.2); el.classList.toggle('r', u > 0.8); } else { el.classList.remove('l', 'r'); }
      el.style.left = (u * 100).toFixed(2) + '%'; el.style.top = (v * 100).toFixed(2) + '%'; el.style.color = m.col || '#f2c230'; el.classList.toggle('off', off); el.firstChild.textContent = off ? (rel(m.x, m.z).ang > 0 ? '▶ ' : '◀ ') : '▼ '; el.lastChild.textContent = Math.round(d) + ' m · ' + m.label; }
    for (const [m, el] of els) if (!seen.has(m)) { el.remove(); els.delete(m); } }
  const RED = [0.85, 0.12, 0.1], GOLD = [1, 0.85, 0.3], GRN = [0.55, 0.82, 0.4];
  G.hk.draw.push((t, c) => { try { if (!st) return; updMarks(); if (!live()) return;
      for (const o of st.objs) { if (hyp(o.x - c.x, o.z - c.z) > 140) continue; const y = W.hAt(o.x, o.z), p = 0.5 + 0.5 * Math.sin(t * 3);
        if (o.k === 'crate') { E.box(o.x, y + 0.38, o.z, 1.0, 0.76, 0.8, 0.3, 0, [0.34, 0.4, 0.24]); E.box(o.x, y + 0.79, o.z, 1.04, 0.06, 0.84, 0.3, 0, [0.28, 0.32, 0.2]); E.box(o.x, y + 0.84, o.z, 0.5, 0.03, 0.14, 0.3, 0, RED, 0.5); E.box(o.x, y + 0.84, o.z, 0.14, 0.03, 0.5, 0.3, 0, RED, 0.5); E.box(o.x, y + 4.2, o.z, 0.1, 7, 0.1, 0, 0, GRN, 0.5 + 0.4 * p); }
        else if (o.k === 'wounded') { E.box(o.x, y + 0.22, o.z, 1.6, 0.34, 0.55, 0.4, 0, [0.38, 0.34, 0.24]); E.box(o.x + 0.95, y + 0.28, o.z + 0.3, 0.34, 0.34, 0.34, 0.4, 0, [0.86, 0.68, 0.55]); E.box(o.x - 0.2, y + 0.42, o.z, 0.3, 0.1, 0.6, 0.4, 0, [0.9, 0.9, 0.88]); E.box(o.x, y + 4.2, o.z, 0.1, 7, 0.1, 0, 0, [1, 1, 1], 0.5 + 0.4 * p); } }
      for (const e of st.evs) { if (e.ok !== null) continue;
        if (e.ring) { const R = 7.5, k = 18, pu = 0.5 + 0.5 * Math.sin(t * 8), left = Math.max(0, e.warn - (st.t - e.t0)); for (let i = 0; i < k; i++) { const a = i / k * TAU + t * 0.6, x = e.x + Math.cos(a) * R, z = e.z + Math.sin(a) * R; E.box(x, W.hAt(x, z) + 0.12, z, 0.7, 0.1, 0.22, a + 1.5708, 0, RED, left > 0 ? 0.45 + 0.4 * pu : 0.2); } E.box(e.x, W.hAt(e.x, e.z) + 4, e.z, 0.1, 8, 0.1, 0, 0, RED, 0.6 * pu); }
        if (e.type === 'officer' && e.u && !e.u.dead) E.box(e.u.x, e.u.y + 2.35 + Math.sin(t * 3) * 0.1, e.u.z, 0.3, 0.3, 0.3, t * 2, t, GOLD, 0.9); } } catch (e) { if (!D._derr) { D._derr = 1; console.error('[Regisseur-Draw]', e); } } });

  // ---------- Einsatzbilanz auf dem Ergebnisbildschirm ----------
  if (typeof G.onEnd === 'function') { const oe = G.onEnd; G.onEnd = function (win) { const r = oe.apply(this, arguments); try { if (st && (st.won + st.lost) > 0) { const rs = document.getElementById('rS'); const bonus = win ? st.won * 15 : 0; if (rs) rs.insertAdjacentHTML('beforeend', '<span>Lagen gemeistert<b>' + st.won + ' / ' + (st.won + st.lost) + '</b></span>' + (bonus ? '<span>Lagebonus<b>+' + bonus + ' EP</b></span>' : '')); if (bonus && O.S) { O.S.xp = (O.S.xp || 0) + bonus; O.save(); } } } catch (e) { /* */ } return r; }; }
  D.summary = () => st ? { t: Math.round(st.t), won: st.won, lost: st.lost, cnt: Object.assign({}, st.cnt), tension: st.tension, struggle: st.struggle, dominance: st.dominance, ratio: st.ratio } : null;
})();
