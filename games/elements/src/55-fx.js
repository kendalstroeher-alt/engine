/* ============================================================================
 * 5d. EFFEKTE · Teilchen aus einem festen Vorrat (höchstens 450 gleichzeitig)
 *
 *    G.fx.emit(kind, x, y, opts) – kinds: stream, grains, gasbubbles, bubbles,
 *    splash, steam, smoke, sparks, flame, flash, bang, coins, sparkle, foam,
 *    dust. Das Modul hört selbst auf den Ereignisbus: Die fx-Angaben eines
 *    Vorgangs aus den Daten (Blasen, Flammenfarbe, Rauch, Funken, Blitz,
 *    Schaum) werden ohne eigenen Code je Vorgang lebendig; dazu Knall,
 *    Verkauf (Münzen), Sieden, entweichendes Gas, Überlaufen.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, TAU = Math.PI * 2;
  var F = G.fx = G.fx || {};
  var CAP = (G.LIMITS && G.LIMITS.particles) || 450;
  var P = [], n = 0, flashA = 0, flashCol = '#ffffff', emitters = {}, moteT = 0, clock = 0;
  for (var i0 = 0; i0 < CAP; i0++) P.push({});

  function rnd(a, b) { return a + Math.random() * (b - a); }
  /** Holt ein freies Teilchen; ist alles belegt, wird bei wichtigen Effekten das älteste ersetzt. */
  function take(force) {
    var p;
    if (n < CAP) p = P[n++];
    else if (force) p = P[Math.floor(Math.random() * CAP)];
    else return null;
    p.k = 'drop'; p.x = p.y = p.vx = p.vy = 0; p.g = 0; p.drag = 0; p.life = 0; p.max = 1; p.s = 2; p.gs = 0;
    p.col = '#fff'; p.a = 1; p.add = false; p.toY = null; p.rot = 0; p.vr = 0; p.delay = 0; p.tx = null; p.ty = 0; p.x0 = 0; p.y0 = 0; p.arc = 0;
    return p;
  }
  F.count = function () { return n; };
  F.clear = function () { n = 0; flashA = 0; emitters = {}; };
  F.flash = function (a, col) { if (a > flashA) { flashA = Math.min(0.85, a); flashCol = col || '#ffffff'; } };
  F.flashAlpha = function () { return flashA; };
  F.flashColor = function () { return flashCol; };

  /**
   * Erzeugt Teilchen. opts (alle optional): n, color, power, toY (Höhe, auf
   * der Fallendes endet), tx (Ziel-x), spread, stagger (s), to:{x,y} (Münzen).
   */
  F.emit = function (kind, x, y, o) {
    o = o || {};
    var cnt = o.n == null ? 1 : o.n, pw = o.power == null ? 1 : o.power, col = o.color, i, p, a, sp;
    switch (kind) {
      case 'stream':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'drop'; p.x = x + rnd(-1.5, 1.5); p.y = y; p.vx = o.tx != null ? (o.tx - x) * 1.6 + rnd(-10, 10) : rnd(-14, 14); p.vy = rnd(40, 120);
          p.g = 1500; p.max = 0.9; p.s = rnd(1.6, 2.8); p.col = col || 'rgba(170,215,240,0.8)'; p.toY = o.toY; p.delay = o.stagger ? rnd(0, o.stagger) : 0;
        }
        break;
      case 'grains':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          sp = o.spread == null ? 4 : o.spread;
          p.k = 'grain'; p.x = x + rnd(-2, 2); p.y = y + rnd(-1, 1); p.vx = (o.tx != null ? (o.tx - x) * 1.5 : 0) + rnd(-sp, sp) * 3; p.vy = rnd(20, 90);
          p.g = 1300; p.max = 1.1; p.s = rnd(1.5, 2.6); p.col = col || '#eef1f6'; p.toY = o.toY; p.rot = rnd(0, 3); p.delay = o.stagger ? rnd(0, o.stagger) : 0;
        }
        break;
      case 'gasbubbles':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'puff'; p.x = x + rnd(-3, 3); p.y = y + rnd(-3, 3);
          p.vx = (o.tx != null ? (o.tx - x) * 1.4 : 0) + rnd(-10, 10); p.vy = o.toY != null ? (o.toY - y) * 1.4 : rnd(-40, -20);
          p.drag = 1.2; p.max = rnd(0.6, 1); p.s = rnd(3, 5); p.gs = 9; p.col = col || 'rgba(225,238,246,0.5)'; p.a = 0.5;
        }
        break;
      case 'bubbles':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'bub'; p.x = x + rnd(-1, 1) * (o.spread || 8); p.y = y + rnd(-2, 2); p.vx = rnd(-8, 8); p.vy = rnd(-46, -18);
          p.max = rnd(0.35, 0.7); p.s = rnd(1.2, 2.8); p.col = 'rgba(255,255,255,0.85)';
        }
        break;
      case 'splash':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          a = rnd(-Math.PI * 0.92, -Math.PI * 0.08); sp = rnd(60, 190) * pw;
          p.k = 'drop'; p.x = x + rnd(-3, 3); p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 30 * pw;
          p.g = 1100; p.max = rnd(0.3, 0.7); p.s = rnd(1.1, 2.4) * Math.min(1.5, 0.7 + pw * 0.4); p.col = col || 'rgba(190,225,245,0.85)';
        }
        break;
      case 'steam':
      case 'smoke':
      case 'dust':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'puff'; p.x = x + rnd(-1, 1) * (o.spread == null ? 7 : o.spread); p.y = y + rnd(-3, 3);
          if (kind === 'dust') { p.vx = rnd(-46, 46); p.vy = rnd(-22, -4); p.max = rnd(0.3, 0.55); p.s = rnd(2, 4); p.gs = 10; p.col = col || 'rgba(230,205,165,0.5)'; p.a = 0.4; p.drag = 3; }
          else if (kind === 'steam') { p.vx = rnd(-12, 12); p.vy = rnd(-70, -36); p.max = rnd(0.9, 1.5); p.s = rnd(4, 7); p.gs = 13; p.col = 'rgba(236,244,248,0.5)'; p.a = 0.34; p.drag = 0.6; }
          else { p.vx = rnd(-18, 18) * pw; p.vy = rnd(-80, -40) * (0.7 + 0.3 * pw); p.max = rnd(1.1, 2); p.s = rnd(5, 9) * (0.8 + 0.2 * pw); p.gs = 15; p.col = col || 'rgba(70,74,80,0.6)'; p.a = 0.42; p.drag = 0.5; }
        }
        break;
      case 'sparks':
        for (i = 0; i < cnt; i++) {
          if (!(p = take(true))) return;
          a = rnd(0, TAU); sp = rnd(120, 420) * (0.6 + 0.4 * pw);
          p.k = 'spark'; p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 120; p.g = 900; p.drag = 1.6;
          p.max = rnd(0.25, 0.65); p.s = rnd(1, 2); p.col = col || '#ffd98a'; p.add = true;
        }
        break;
      case 'flame':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'flame'; p.x = x + rnd(-1, 1) * (o.spread == null ? 9 : o.spread); p.y = y + rnd(-2, 3); p.vx = rnd(-10, 10); p.vy = rnd(-95, -45) * (0.7 + 0.3 * pw);
          p.max = rnd(0.28, 0.55); p.s = rnd(5, 9) * (0.75 + 0.25 * pw); p.col = col || '#ffb347'; p.add = true;
        }
        break;
      case 'foam':
        for (i = 0; i < cnt; i++) {
          if (!(p = take())) return;
          p.k = 'foam'; p.x = x + rnd(-1, 1) * (o.spread == null ? 12 : o.spread); p.y = y + rnd(-2, 2); p.vx = rnd(-14, 14); p.vy = rnd(-26, -6);
          p.g = 60; p.drag = 2; p.max = rnd(0.7, 1.3); p.s = rnd(2.5, 5); p.col = 'rgba(250,250,244,0.92)';
        }
        break;
      case 'sparkle':
        for (i = 0; i < cnt; i++) {
          if (!(p = take(true))) return;
          p.k = 'star'; p.x = x + rnd(-1, 1) * (o.spread == null ? 18 : o.spread); p.y = y + rnd(-1, 1) * (o.spread == null ? 18 : o.spread);
          p.vy = rnd(-22, -6); p.max = rnd(0.45, 0.9); p.s = rnd(3, 6); p.col = col || '#fff3c4'; p.add = true; p.delay = rnd(0, 0.25);
        }
        break;
      case 'flash':
        F.flash(0.22 * pw, col || '#fff6dc');
        if ((p = take(true))) { p.k = 'glow'; p.x = x; p.y = y; p.max = 0.3; p.s = 50 * pw; p.gs = 240; p.col = col || '#fff1c4'; p.add = true; }
        break;
      case 'bang':
        F.flash(pw >= 3 ? 0.6 : pw >= 2 ? 0.26 : 0.08, '#fff3d0');
        if ((p = take(true))) { p.k = 'glow'; p.x = x; p.y = y; p.max = 0.32; p.s = 26 * pw; p.gs = 200 * pw; p.col = col || '#ffe6a8'; p.add = true; }
        if ((p = take(true))) { p.k = 'ring'; p.x = x; p.y = y; p.max = 0.4; p.s = 10; p.gs = 240 + 120 * pw; p.col = 'rgba(255,240,210,0.9)'; p.add = true; }
        F.emit('sparks', x, y, { n: 6 + pw * 8, color: col || '#ffd98a', power: pw });
        F.emit('smoke', x, y - 6, { n: 2 + pw * 3, power: pw });
        F.emit('splash', x, y, { n: 4 + pw * 6, power: 0.8 + pw * 0.5, color: o.liquid });
        break;
      case 'coins':
        for (i = 0; i < cnt; i++) {
          if (!(p = take(true))) return;
          p.k = 'coin'; p.x0 = x + rnd(-14, 14); p.y0 = y; p.x = p.x0; p.y = p.y0;
          p.tx = o.to ? o.to.x : x; p.ty = o.to ? o.to.y : y - 300; p.arc = rnd(50, 120); p.max = rnd(0.75, 1.0); p.s = 5.5;
          p.rot = rnd(0, TAU); p.vr = rnd(9, 15); p.delay = i * 0.07; p.col = '#ffb627';
        }
        break;
      default: break;
    }
  };

  /* ---- Dauer-Effekte laufender Vorgänge -------------------------------------------- */
  function spot(item) {
    var m = G.geo.mouth(item), d = G.geo.def(item), top = d.profile ? G.geo.contentY(item) : m.y;
    var T = G.ITEM_TYPES[item.type], open = !!T && T.open === true && item.closed !== true;
    return { x: item.x + (item._ox || 0), y: Math.min(top, item.y - 4) + (item._oy || 0), my: m.y + (item._oy || 0), hw: Math.max(4, (m.x1 - m.x0) / 2 - 4), open: open };
  }
  function runEmitter(e, dt) {
    var it = e.item, fx = e.fx;
    if (!it || it.state === 'gone') return;
    var s = spot(it), k;
    if (!s.open) return;
    e.acc += dt;
    if (fx.flame) {
      k = Math.floor(e.acc * 34);
      if (k > 0) F.emit('flame', s.x, s.y - 3, { n: Math.min(3, k), color: fx.flame, spread: s.hw * 0.7 });
      if (Math.random() < dt * 5) F.emit('sparks', s.x, s.y - 6, { n: 1, color: fx.flame, power: 0.4 });
    }
    if (fx.sparks > 0 && Math.random() < dt * 9 * fx.sparks) F.emit('sparks', s.x + rnd(-s.hw, s.hw) * 0.6, s.y - 4, { n: 1, power: 0.5 + fx.sparks * 0.25 });
    if (fx.smoke > 0 && Math.random() < dt * 3.5 * fx.smoke) F.emit('smoke', s.x, s.my - 6, { n: 1, power: Math.min(2, fx.smoke) });
    if (fx.bubbles > 0 && Math.random() < dt * 5 * fx.bubbles) F.emit('splash', s.x + rnd(-s.hw, s.hw) * 0.8, s.y, { n: 1, power: 0.22 });
    if (fx.foam > 1 && Math.random() < dt * 2.2 * fx.foam) F.emit('foam', s.x, s.y - 2, { n: 1, spread: s.hw });
    if (e.acc * 34 >= 1) e.acc = 0;
  }
  function onReaction(p) {
    if (!p || !p.item || !p.rx) return;
    var fx = p.rx.fx || {}, id = p.item.id + '|' + p.rx.id, e = emitters[id];
    if (!e) e = emitters[id] = { item: p.item, fx: fx, until: 0, acc: 0 };
    e.until = clock + 0.45; e.fx = fx; e.item = p.item;
    if (p.start && fx.flash > 0) { var s = spot(p.item); F.emit('flash', s.x, s.y, { power: fx.flash, color: fx.flame ? u.lighten(fx.flame, 0.6) : null }); }
  }
  function onBang(p) {
    if (!p) return;
    var fx = (p.rx && p.rx.fx) || {}, liquid = null;
    if (p.item) { try { var c = u.parseColor(G.chem.mixColor(p.item)); liquid = u.css(c[0], c[1], c[2], Math.max(0.6, c[3])); } catch (e) { liquid = null; } }
    F.emit('bang', p.x, p.y, { power: p.power || 1, color: fx.flame || null, liquid: liquid });
  }
  function moneyTarget() {
    var v = G.view, a = G.ui && G.ui.moneyAnchor, pt = null;
    try { pt = typeof a === 'function' ? a() : a; } catch (e) { pt = null; }
    if (pt && u.isNum(pt.x) && u.isNum(pt.y)) return G.world.toWorld(pt.x - (v.left || 0), pt.y - (v.top || 0));
    return G.world.toWorld(62, 70);
  }
  function onSale(p) {
    var f = G.world.fixture('crate');
    if (!f) return;
    var total = p && u.isNum(p.total) ? p.total : 1;
    F.emit('coins', f.x, f.y - f.h + 14, { n: Math.round(u.clamp(4 + total / 3, 4, 14)), to: moneyTarget() });
    F.emit('sparkle', f.x, f.y - f.h, { n: 6, spread: 26 });
  }
  G.on('reaction', onReaction);
  G.on('bang', onBang);
  G.on('sale', onSale);
  G.on('autosale', function (p) {
    var m = p && p.machine; if (!m) return;
    F.emit('coins', m.x, m.y - 150, { n: 4, to: moneyTarget() });
    F.emit('sparkle', m.x, m.y - 60, { n: 5, spread: 22 });
  });
  G.on('boil', function (p) { if (p && p.item) { var s = spot(p.item); if (s.open) { F.emit('steam', s.x, s.my - 4, { n: 2, spread: s.hw }); F.emit('bubbles', s.x, s.y - 1, { n: 2, spread: s.hw }); } } });
  G.on('gas:escape', function (p) { if (p && p.item) { var s = spot(p.item); if (s.open) F.emit('gasbubbles', s.x, s.my - 2, { n: 2 }); } });
  G.on('overflow', function (p) {
    if (!p || !p.item) return;
    var m = G.geo.mouth(p.item), col = null;
    try { var c = u.parseColor(G.chem.mixColor(p.item)); col = u.css(c[0], c[1], c[2], Math.max(0.6, c[3])); } catch (e) { col = null; }
    F.emit('stream', m.x0, m.y + 2, { n: 4, color: col, toY: p.item.y }); F.emit('stream', m.x1, m.y + 2, { n: 4, color: col, toY: p.item.y });
  });
  G.on('dissolved', function (p) { if (p && p.item) { var s = spot(p.item); F.emit('sparkle', s.x, (s.y + p.item.y) / 2, { n: 5, spread: s.hw }); } });
  G.on('crystals', function (p) { if (p && p.item) F.emit('sparkle', p.item.x, p.item.y - 12, { n: 5, spread: 14 }); });
  G.on('state:load', function () { F.clear(); });

  /* ---- Bewegung --------------------------------------------------------------------- */
  F.update = function (dt) {
    var i, p, k;
    clock += dt;
    if (flashA > 0) flashA = Math.max(0, flashA - dt * 2.6);
    for (k in emitters) { if (emitters[k].until < clock) delete emitters[k]; else runEmitter(emitters[k], dt); }
    // Staub im Lampenlicht
    if (!G.reducedMotion && G.render && G.render.decor && G.view) {
      moteT -= dt;
      if (moteT <= 0 && n < CAP - 60) {
        moteT = 0.45;
        var L = G.render.decor().lamps, lamp = L[Math.floor(Math.random() * L.length)];
        if (lamp && (p = take())) {
          var yy = rnd(lamp.y + 40, 470), spread = 20 + (yy - lamp.y) * 0.42;
          p.k = 'mote'; p.x = lamp.x + rnd(-spread, spread); p.y = yy; p.vx = rnd(-5, 5); p.vy = rnd(-5, 3); p.max = rnd(4, 8); p.s = rnd(0.6, 1.3); p.col = '#ffe2a8'; p.add = true;
        }
      }
    }
    for (i = n - 1; i >= 0; i--) {
      p = P[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life += dt;
      var dead = p.life >= p.max;
      if (p.k === 'coin') {
        var t = Math.min(1, p.life / p.max), e = t * t * (3 - 2 * t);
        p.x = u.lerp(p.x0, p.tx, e); p.y = u.lerp(p.y0, p.ty, e) - p.arc * Math.sin(Math.PI * Math.min(1, t * 1.15));
        p.rot += p.vr * dt;
      } else {
        if (p.drag) { var dk = Math.exp(-p.drag * dt); p.vx *= dk; p.vy *= dk; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.gs) p.s += p.gs * dt;
        if (p.toY != null && p.y >= p.toY && p.vy > 0) dead = true;
      }
      if (dead) {
        if (p.k === 'coin') { var cx = p.tx, cy = p.ty; kill(i); F.emit('sparkle', cx, cy, { n: 1, spread: 5, color: '#ffe08a' }); continue; }
        kill(i);
      }
    }
  };
  function kill(i) { n--; if (i !== n) { var t = P[i]; P[i] = P[n]; P[n] = t; } }

  /* ---- Zeichnen ----------------------------------------------------------------------- */
  F.draw = function (c) {
    var i, p, f, a, pass;
    for (pass = 0; pass < 2; pass++) {
      c.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (i = 0; i < n; i++) {
        p = P[i];
        if (p.add !== !!pass || p.delay > 0) continue;
        f = p.life / p.max;
        switch (p.k) {
          case 'drop':
            c.fillStyle = p.col; c.globalAlpha = f > 0.75 ? (1 - f) * 4 : 1;
            c.beginPath(); c.ellipse(p.x, p.y, p.s * 0.8, p.s * (1 + Math.min(1.2, Math.abs(p.vy) / 420)), 0, 0, TAU); c.fill();
            break;
          case 'grain':
            c.fillStyle = p.col; c.globalAlpha = 1;
            c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
            c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s * 0.35);
            break;
          case 'puff':
          case 'foam':
            a = p.k === 'foam' ? (f > 0.7 ? (1 - f) / 0.3 : 1) : p.a * Math.sin(Math.PI * Math.min(1, f * 0.9 + 0.1));
            c.fillStyle = p.col; c.globalAlpha = Math.max(0, a);
            c.beginPath(); c.arc(p.x, p.y, p.s, 0, TAU); c.fill();
            break;
          case 'bub':
            c.strokeStyle = p.col; c.lineWidth = 0.9; c.globalAlpha = 1 - f * f;
            c.beginPath(); c.arc(p.x, p.y, p.s, 0, TAU); c.stroke();
            break;
          case 'coin':
            a = Math.abs(Math.cos(p.rot));
            c.globalAlpha = 1;
            c.fillStyle = '#c97800'; c.beginPath(); c.ellipse(p.x, p.y + 0.8, p.s * a + 0.9, p.s, 0, 0, TAU); c.fill();
            c.fillStyle = '#ffb627'; c.beginPath(); c.ellipse(p.x, p.y, p.s * a + 0.7, p.s, 0, 0, TAU); c.fill();
            c.fillStyle = '#ffe08a'; c.beginPath(); c.ellipse(p.x - p.s * 0.2 * a, p.y - p.s * 0.25, p.s * 0.5 * a + 0.3, p.s * 0.45, 0, 0, TAU); c.fill();
            c.strokeStyle = 'rgba(90,45,0,0.8)'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(p.x, p.y, p.s * a + 0.7, p.s, 0, 0, TAU); c.stroke();
            break;
          case 'spark':
            c.strokeStyle = p.col; c.lineWidth = p.s; c.lineCap = 'round'; c.globalAlpha = 1 - f;
            c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); c.stroke();
            break;
          case 'flame':
            a = 1 - f;
            c.globalAlpha = 0.55 * a; c.fillStyle = p.col;
            c.beginPath(); c.ellipse(p.x, p.y, p.s * 0.62 * (0.5 + a * 0.5), p.s * 1.25 * (0.5 + a * 0.5), 0, 0, TAU); c.fill();
            c.globalAlpha = 0.5 * a; c.fillStyle = '#fff4d6';
            c.beginPath(); c.ellipse(p.x, p.y + p.s * 0.3, p.s * 0.28, p.s * 0.6 * a, 0, 0, TAU); c.fill();
            break;
          case 'star':
            a = Math.sin(Math.PI * f); c.globalAlpha = a; c.fillStyle = p.col;
            c.fillRect(p.x - p.s * a, p.y - 0.5, p.s * 2 * a, 1); c.fillRect(p.x - 0.5, p.y - p.s * a, 1, p.s * 2 * a);
            c.fillRect(p.x - 1, p.y - 1, 2, 2);
            break;
          case 'glow':
            c.globalAlpha = (1 - f) * 0.7; c.fillStyle = p.col;
            c.beginPath(); c.arc(p.x, p.y, p.s, 0, TAU); c.fill();
            break;
          case 'ring':
            c.globalAlpha = (1 - f) * 0.8; c.strokeStyle = p.col; c.lineWidth = 3 * (1 - f) + 0.5;
            c.beginPath(); c.arc(p.x, p.y, p.s, 0, TAU); c.stroke();
            break;
          case 'mote':
            c.globalAlpha = 0.5 * Math.sin(Math.PI * f) * (0.6 + 0.4 * Math.sin(p.life * 3 + p.x)); c.fillStyle = p.col;
            c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
            break;
          default: break;
        }
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  };
})(window.G = window.G || {});
