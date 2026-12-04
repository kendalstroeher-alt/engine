/* ============================================================================
 * 5. ZEICHNEN · Leinwand, Kamera, Hintergrund „Blaue Stunde im Werkstattlabor“
 *
 *    Ebenen (von hinten nach vorn):
 *      Hintergrund (einmal gemalt, zwischengespeichert: Wand, Täfelung,
 *      Fenster, Poster, Lampe, Regal, Tisch, Boden) → Pflanze/Uhr → Spuren →
 *      Regal-Gegenstände → Geräte → Tisch-Gegenstände → Kiste/Ausguss →
 *      fallende und getragene Gegenstände, Gießstrahl, Werkzeuge → Teilchen →
 *      Hervorhebungen → Lampenlicht (additiv) und Vignette.
 *    Die Leinwand hat CSS-Größe × min(devicePixelRatio, 2). Kein ctx.filter,
 *    kein shadowBlur pro Bild.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, TAU = Math.PI * 2;
  var R = G.render = G.render || {};
  var canvas = null, ctx = null, bg = null, light = null, meta = null, vig = null, vigKey = '';
  var warned = {};

  if (!G.FONTS) {
    G.FONTS = {
      display: 'ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif',
      hand: '"Bradley Hand", "Noteworthy", "Marker Felt", cursive',
      body: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    };
  }
  var AMBER = '#ffb627';

  /* ---- Größe ----------------------------------------------------------------- */
  R.init = function (el) {
    canvas = el;
    ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
    R.resize();
  };
  R.canvas = function () { return canvas; };
  R.resize = function () {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var cssW = Math.max(120, Math.round(rect.width || canvas.clientWidth || 393));
    var cssH = Math.max(160, Math.round(rect.height || canvas.clientHeight || 852));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    var scale = cssH / G.WORLD_H;
    G.view = { cssW: cssW, cssH: cssH, dpr: dpr, scale: scale, w: cssW / scale, h: G.WORLD_H, left: rect.left, top: rect.top };
    if (G.world && G.state) G.world.clampCam();
    R.invalidate();
  };
  R.invalidate = function () { meta = null; };

  /* ---- Einrichtung der Wand (abhängig von der Laborbreite) --------------------- */
  function decor(w) {
    var d = { windows: [], lamps: [], poster: { x: 30, y: 104, w: 124, h: 80 }, board: { x: 22, y: 312, w: 56, h: 76 }, clock: { x: 578, y: 150, r: 23 } };
    var x;
    for (x = 222; x + 146 < w - 16; x += 640) d.windows.push({ x: x, y: 92, w: 146, h: 160 });
    for (x = 188; x < w - 50; x += 282) d.lamps.push({ x: x, y: 132 });
    return d;
  }
  R.decor = function () { return decor(G.state.world.w); };

  function strokes(c, rng, n, x0, x1, y0, y1, len, col, lw, horiz) {
    c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round';
    c.beginPath();
    for (var i = 0; i < n; i++) {
      var x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0), l = len * (0.4 + rng());
      if (horiz) { c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y + (rng() - 0.5) * 2.4, x + l, y + (rng() - 0.5) * 1.6); }
      else { c.moveTo(x, y); c.lineTo(x + (rng() - 0.5) * 3, y + l); }
    }
    c.stroke();
  }
  function blob(c, x, y, r, col, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, u.alpha(col, a)); g.addColorStop(1, u.alpha(col, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function wood(c, x, y, w, h, top, bottom, rng, grain) {
    var g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    c.fillStyle = g; c.fillRect(x, y, w, h);
    if (grain) {
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      strokes(c, rng, Math.round(w * h / 420 * grain), x - 20, x + w, y, y + h, 46, 'rgba(70,40,14,0.16)', 0.8, true);
      strokes(c, rng, Math.round(w * h / 900 * grain), x - 20, x + w, y, y + h, 60, 'rgba(255,225,170,0.14)', 0.7, true);
      c.restore();
    }
  }

  /* ---- Hintergrund malen ------------------------------------------------------- */
  function paintWall(c, x0, x1, w, rng) {
    var g = c.createLinearGradient(0, 0, 0, 700), i;
    g.addColorStop(0, '#0f232a'); g.addColorStop(0.16, '#17323b'); g.addColorStop(0.46, '#1f4652'); g.addColorStop(0.62, '#1c3f4a'); g.addColorStop(1, '#15313a');
    c.fillStyle = g; c.fillRect(x0, 0, x1 - x0, 700);
    for (i = 0; i < 46; i++) blob(c, x0 + rng() * (x1 - x0), 40 + rng() * 360, 50 + rng() * 110, rng() < 0.5 ? '#3c7885' : '#08181d', 0.05);
    strokes(c, rng, Math.round((x1 - x0) * 0.75), x0, x1, 0, 380, 46, 'rgba(160,215,225,0.035)', 1.1, false);
    strokes(c, rng, Math.round((x1 - x0) * 0.5), x0, x1, 0, 380, 60, 'rgba(4,16,20,0.07)', 1.3, false);
    // Täfelung
    var wy = 398;
    g = c.createLinearGradient(0, wy, 0, 690);
    g.addColorStop(0, '#1a3a43'); g.addColorStop(0.35, '#142d35'); g.addColorStop(1, '#0c1e24');
    c.fillStyle = g; c.fillRect(x0, wy, x1 - x0, 690 - wy);
    for (var bx = Math.floor(x0 / 46) * 46; bx < x1; bx += 46) {
      c.fillStyle = 'rgba(4,14,18,0.55)'; c.fillRect(bx, wy + 8, 1.6, 282);
      c.fillStyle = 'rgba(120,190,200,0.10)'; c.fillRect(bx + 1.6, wy + 8, 1.2, 282);
    }
    strokes(c, rng, Math.round((x1 - x0) * 0.5), x0, x1, wy + 8, 660, 60, 'rgba(150,210,220,0.03)', 1, false);
    c.fillStyle = '#2b5a66'; c.fillRect(x0, wy - 8, x1 - x0, 5);
    c.fillStyle = '#3d7684'; c.fillRect(x0, wy - 8, x1 - x0, 1.4);
    c.fillStyle = '#1b3d47'; c.fillRect(x0, wy - 3, x1 - x0, 7);
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x0, wy + 4, x1 - x0, 4);
    // Fußleiste und Boden
    c.fillStyle = '#0b1b20'; c.fillRect(x0, 672, x1 - x0, 18);
    c.fillStyle = '#1f4651'; c.fillRect(x0, 672, x1 - x0, 1.5);
    g = c.createLinearGradient(0, 690, 0, 800);
    g.addColorStop(0, '#4b3423'); g.addColorStop(0.3, '#3b281b'); g.addColorStop(1, '#22160f');
    c.fillStyle = g; c.fillRect(x0, 690, x1 - x0, 110);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(x0, 690, x1 - x0, 2.5); c.fillRect(x0, 716, x1 - x0, 1.4); c.fillRect(x0, 752, x1 - x0, 1.6);
    for (i = Math.floor(x0 / 90) * 90; i < x1; i += 90) {
      c.fillRect(i + 20, 692, 1.3, 24); c.fillRect(i + 64, 717, 1.4, 35); c.fillRect(i + 8, 753, 1.6, 47);
    }
    strokes(c, rng, Math.round((x1 - x0) * 0.4), x0, x1, 694, 796, 70, 'rgba(255,210,150,0.05)', 0.9, true);
    void w;
  }

  function paintWindow(c, win, rng) {
    var x = win.x, y = win.y, w = win.w, h = win.h, f = 8, i;
    blob(c, x + w / 2, y + h / 2, 170, '#7f9bd8', 0.10);
    c.fillStyle = 'rgba(0,0,0,0.30)'; u.rr(c, x - 3, y - 1, w + 8, h + 12, 5); c.fill();
    // Rahmen
    var g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#e9dcc0'); g.addColorStop(0.5, '#cdbd9c'); g.addColorStop(1, '#a8977a');
    c.fillStyle = g; u.rr(c, x, y, w, h, 4); c.fill();
    // Himmel
    var ix = x + f, iy = y + f, iw = w - 2 * f, ih = h - 2 * f;
    c.save(); c.beginPath(); c.rect(ix, iy, iw, ih); c.clip();
    g = c.createLinearGradient(0, iy, 0, iy + ih);
    g.addColorStop(0, '#16224f'); g.addColorStop(0.38, '#3b3f86'); g.addColorStop(0.62, '#8a5c98'); g.addColorStop(0.8, '#e58a72'); g.addColorStop(0.93, '#ffc27a'); g.addColorStop(1, '#ffdf9e');
    c.fillStyle = g; c.fillRect(ix, iy, iw, ih);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (i = 0; i < 16; i++) { var sx = ix + rng() * iw, sy = iy + rng() * ih * 0.42, sr = 0.4 + rng() * 0.7; c.globalAlpha = 0.4 + rng() * 0.6; c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fill(); }
    c.globalAlpha = 1;
    // Mondsichel
    var mx = ix + iw * 0.72, my = iy + ih * 0.2;
    blob(c, mx, my, 26, '#fff3c9', 0.25);
    c.fillStyle = '#fff6d6'; c.beginPath(); c.arc(mx, my, 8, 0, TAU); c.fill();
    c.fillStyle = '#2a3272'; c.beginPath(); c.arc(mx + 4.2, my - 2.2, 7.2, 0, TAU); c.fill();
    // Wolkenbänder
    c.fillStyle = 'rgba(255,170,140,0.35)';
    u.rr(c, ix + iw * 0.08, iy + ih * 0.66, iw * 0.5, 4, 2); c.fill();
    u.rr(c, ix + iw * 0.45, iy + ih * 0.73, iw * 0.46, 3, 1.5); c.fill();
    // Dächer
    c.fillStyle = '#1d1b3c';
    c.beginPath(); c.moveTo(ix, iy + ih);
    var rx = ix, ry;
    while (rx < ix + iw) {
      var bw = 12 + rng() * 20, bh = 12 + rng() * 26; ry = iy + ih - bh;
      if (rng() < 0.45) { c.lineTo(rx, ry + 8); c.lineTo(rx + bw / 2, ry); c.lineTo(rx + bw, ry + 8); }
      else { c.lineTo(rx, ry); c.lineTo(rx + bw, ry); }
      rx += bw;
    }
    c.lineTo(ix + iw, iy + ih); c.closePath(); c.fill();
    c.fillStyle = '#ffcf6b';
    for (i = 0; i < 7; i++) c.fillRect(ix + 6 + rng() * (iw - 12), iy + ih - 3 - rng() * 12, 1.8, 2.2);
    // Spiegelung im Glas
    c.fillStyle = 'rgba(255,255,255,0.06)';
    c.beginPath(); c.moveTo(ix + iw * 0.1, iy + ih); c.lineTo(ix + iw * 0.42, iy); c.lineTo(ix + iw * 0.6, iy); c.lineTo(ix + iw * 0.28, iy + ih); c.closePath(); c.fill();
    c.restore();
    // innere Schattenkante, Sprossen
    c.strokeStyle = 'rgba(40,30,20,0.55)'; c.lineWidth = 1.2; c.strokeRect(ix, iy, iw, ih);
    c.fillStyle = '#d6c7a6'; c.fillRect(x + w / 2 - 2.5, iy, 5, ih); c.fillRect(ix, y + h * 0.46 - 2.5, iw, 5);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x + w / 2 - 2.5, iy, 1.2, ih); c.fillRect(ix, y + h * 0.46 - 2.5, iw, 1.2);
    c.fillStyle = 'rgba(60,45,25,0.4)'; c.fillRect(x + w / 2 + 1.6, iy, 0.9, ih); c.fillRect(ix, y + h * 0.46 + 1.6, iw, 0.9);
    c.strokeStyle = 'rgba(60,45,25,0.5)'; c.lineWidth = 1; u.rr(c, x, y, w, h, 4); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(x + 3, y + 1, w - 6, 1.2);
    // Fensterbank
    g = c.createLinearGradient(0, y + h, 0, y + h + 10);
    g.addColorStop(0, '#efe3c8'); g.addColorStop(0.45, '#cbbb98'); g.addColorStop(1, '#8d7c5e');
    c.fillStyle = g; u.rr(c, x - 9, y + h - 1, w + 18, 10, 2.5); c.fill();
    c.strokeStyle = 'rgba(50,38,22,0.5)'; u.rr(c, x - 9, y + h - 1, w + 18, 10, 2.5); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x - 6, y + h + 9, w + 12, 3);
  }

  function paintPoster(c, p, rng) {
    c.save();
    c.translate(p.x + p.w / 2, p.y + p.h / 2); c.rotate(-0.012); c.translate(-p.w / 2, -p.h / 2);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(2.5, 3.5, p.w, p.h);
    var g = c.createLinearGradient(0, 0, p.w, p.h);
    g.addColorStop(0, '#f6efdc'); g.addColorStop(0.6, '#ece2c8'); g.addColorStop(1, '#d9cdae');
    c.fillStyle = g; c.fillRect(0, 0, p.w, p.h);
    c.strokeStyle = 'rgba(60,50,30,0.45)'; c.lineWidth = 0.8; c.strokeRect(0, 0, p.w, p.h);
    c.fillStyle = '#1d2b3a'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = '700 11.5px ' + G.FONTS.hand;
    c.fillText('Periodensystem', 7, 12.5);
    var cw = (p.w - 12) / 18, ch = 5.5, oy = 17.5, E = G.ELEMENTS || [], CATS = G.CATS || {};
    for (var i = 0; i < E.length; i++) {
      var e = E[i];
      if (!e || !e.gx || !e.gy) continue;
      var cx = 6 + (e.gx - 1) * cw, cy = oy + (e.gy - 1) * ch + (e.gy >= 9 ? 3 : 0);
      c.fillStyle = (CATS[e.cat] && CATS[e.cat].color) || '#9aa7b5';
      c.fillRect(cx + 0.35, cy + 0.35, cw - 0.7, ch - 0.7);
    }
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, 0, p.w, 1.2);
    // Kreppband
    for (var k = 0; k < 2; k++) {
      c.save(); c.translate(k ? p.w - 8 : 8, 1); c.rotate(k ? 0.5 : -0.55);
      c.fillStyle = 'rgba(238,222,170,0.92)'; c.fillRect(-11, -4, 22, 8);
      c.fillStyle = 'rgba(120,100,50,0.25)'; c.fillRect(-11, 2.6, 22, 1.4);
      c.restore();
    }
    c.restore();
    void rng;
  }

  function paintBoard(c, b) {
    c.save(); c.translate(b.x, b.y);
    c.fillStyle = 'rgba(0,0,0,0.3)'; u.rr(c, 2, 3, b.w, b.h, 4); c.fill();
    var g = c.createLinearGradient(0, 0, b.w, 0);
    g.addColorStop(0, '#a87442'); g.addColorStop(0.5, '#8f5f33'); g.addColorStop(1, '#6f4722');
    c.fillStyle = g; u.rr(c, 0, 0, b.w, b.h, 4); c.fill();
    c.strokeStyle = 'rgba(40,22,8,0.6)'; c.lineWidth = 1; u.rr(c, 0, 0, b.w, b.h, 4); c.stroke();
    c.save(); c.translate(b.w / 2, b.h / 2 + 4); c.rotate(0.02);
    c.fillStyle = '#f4efe2'; c.fillRect(-b.w / 2 + 5, -b.h / 2 + 4, b.w - 10, b.h - 16);
    c.strokeStyle = 'rgba(60,90,140,0.22)'; c.lineWidth = 0.5;
    for (var ly = -b.h / 2 + 14; ly < b.h / 2 - 14; ly += 7) { c.beginPath(); c.moveTo(-b.w / 2 + 7, ly); c.lineTo(b.w / 2 - 7, ly); c.stroke(); }
    c.fillStyle = '#24415f'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = '700 9.5px ' + G.FONTS.hand;
    c.fillText('H₂O', -b.w / 2 + 8, -b.h / 2 + 15);
    c.fillText('+ NaCl', -b.w / 2 + 8, -b.h / 2 + 25);
    c.fillText('rühren!', -b.w / 2 + 8, -b.h / 2 + 37);
    // kleine Kolben-Skizze
    c.strokeStyle = '#24415f'; c.lineWidth = 0.9; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(4, 2); c.lineTo(4, 9); c.lineTo(-3, 22); c.lineTo(14, 22); c.lineTo(8, 9); c.lineTo(8, 2); c.stroke();
    c.beginPath(); c.moveTo(-0.5, 17); c.lineTo(11.6, 17); c.stroke();
    c.restore();
    // Klemme aus Messing
    g = c.createLinearGradient(0, -3, 0, 9);
    g.addColorStop(0, '#f5d58a'); g.addColorStop(0.5, '#c9973e'); g.addColorStop(1, '#84591a');
    c.fillStyle = g; u.rr(c, b.w / 2 - 13, -3, 26, 11, 3); c.fill();
    c.strokeStyle = 'rgba(60,35,5,0.6)'; c.lineWidth = 0.8; u.rr(c, b.w / 2 - 13, -3, 26, 11, 3); c.stroke();
    c.fillStyle = '#5a3c10'; c.beginPath(); c.arc(b.w / 2, 2.2, 1.8, 0, TAU); c.fill();
    c.restore();
  }

  function paintShelf(c, y, w, rng) {
    var x0 = 14, x1 = w - 14, g, bx, n = Math.max(2, Math.round(w / 250)), i;
    g = c.createLinearGradient(0, y + 12, 0, y + 46);
    g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x0 + 4, y + 12, x1 - x0 - 8, 34);
    // Träger aus Eisen
    for (i = 0; i <= n; i++) {
      bx = x0 + 34 + i * (x1 - x0 - 68) / n;
      c.fillStyle = '#0d1a1f'; u.rr(c, bx - 3, y + 8, 6, 40, 2); c.fill();
      c.strokeStyle = '#0d1a1f'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(bx, y + 44); c.quadraticCurveTo(bx + 3, y + 22, bx + 24, y + 13); c.stroke();
      c.strokeStyle = 'rgba(150,200,215,0.28)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(bx - 1.4, y + 44); c.quadraticCurveTo(bx + 1.6, y + 22, bx + 23, y + 11.6); c.stroke();
      c.fillStyle = '#c9973e'; c.beginPath(); c.arc(bx, y + 40, 1.5, 0, TAU); c.fill(); c.beginPath(); c.arc(bx, y + 16, 1.5, 0, TAU); c.fill();
    }
    wood(c, x0, y - 5, x1 - x0, 8, '#dcae78', '#c08e58', rng, 0.6);
    wood(c, x0, y + 3, x1 - x0, 9, '#a87643', '#7d5229', rng, 0.6);
    c.fillStyle = 'rgba(255,235,190,0.5)'; c.fillRect(x0, y + 2.4, x1 - x0, 1.1);
    c.fillStyle = 'rgba(40,20,5,0.55)'; c.fillRect(x0, y + 11.2, x1 - x0, 1.3);
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x0, y - 5, x1 - x0, 1.2);
    c.strokeStyle = 'rgba(40,22,8,0.6)'; c.lineWidth = 1; c.strokeRect(x0, y - 5, x1 - x0, 17);
  }

  function paintTable(c, w, rng) {
    var x0 = 12, x1 = w - 12, Y = G.TABLE_Y, g, i;
    var n = Math.max(2, Math.round(w / 320)), legs = [];
    for (i = 0; i <= n; i++) legs.push(x0 + 30 + i * (x1 - x0 - 60) / n);
    // Schatten unter dem Tisch
    g = c.createLinearGradient(0, Y + 30, 0, 690);
    g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0.12)');
    c.fillStyle = g; c.fillRect(x0 + 16, Y + 30, x1 - x0 - 32, 690 - Y - 30);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse((x0 + x1) / 2, 694, (x1 - x0) / 2, 9, 0, 0, TAU); c.fill();
    // untere Strebe
    wood(c, legs[0], 624, legs[n] - legs[0], 13, '#7c5028', '#553516', rng, 0.5);
    c.fillStyle = 'rgba(255,220,170,0.3)'; c.fillRect(legs[0], 624, legs[n] - legs[0], 1.2);
    c.strokeStyle = 'rgba(30,15,4,0.6)'; c.lineWidth = 1; c.strokeRect(legs[0], 624, legs[n] - legs[0], 13);
    // Beine
    for (i = 0; i <= n; i++) {
      var lx = legs[i] - 11;
      g = c.createLinearGradient(lx, 0, lx + 22, 0);
      g.addColorStop(0, '#a26c3a'); g.addColorStop(0.35, '#8a5a2f'); g.addColorStop(1, '#55340f');
      c.fillStyle = g; c.beginPath(); c.moveTo(lx, Y + 36); c.lineTo(lx + 22, Y + 36); c.lineTo(lx + 19, 688); c.lineTo(lx + 3, 688); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(30,15,4,0.6)'; c.stroke();
      c.fillStyle = 'rgba(255,225,180,0.22)'; c.fillRect(lx + 2.5, Y + 40, 1.6, 640);
      c.fillStyle = '#3a2410'; u.rr(c, lx + 1, 684, 20, 6, 2); c.fill();
    }
    // Zarge mit Schubladen
    wood(c, x0 + 12, Y + 16, x1 - x0 - 24, 26, '#845628', '#633e1b', rng, 0.7);
    g = c.createLinearGradient(0, Y + 16, 0, Y + 27);
    g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x0 + 12, Y + 16, x1 - x0 - 24, 11);
    c.strokeStyle = 'rgba(30,15,4,0.65)'; c.lineWidth = 1; c.strokeRect(x0 + 12, Y + 16, x1 - x0 - 24, 26);
    for (i = 0; i < n; i++) {
      var dx = (legs[i] + legs[i + 1]) / 2;
      c.strokeStyle = 'rgba(30,15,4,0.6)'; u.rr(c, dx - 58, Y + 21, 116, 17, 2.5); c.stroke();
      c.strokeStyle = 'rgba(255,220,170,0.18)'; u.rr(c, dx - 57, Y + 22, 114, 15, 2); c.stroke();
      g = c.createLinearGradient(0, Y + 26, 0, Y + 33);
      g.addColorStop(0, '#f7dc96'); g.addColorStop(0.5, '#c9973e'); g.addColorStop(1, '#7c5417');
      c.fillStyle = g; u.rr(c, dx - 11, Y + 26.5, 22, 5.5, 2.7); c.fill();
      c.strokeStyle = 'rgba(50,30,5,0.7)'; c.lineWidth = 0.7; u.rr(c, dx - 11, Y + 26.5, 22, 5.5, 2.7); c.stroke();
    }
    // Platte: Oberseite und Vorderkante
    wood(c, x0, Y - 12, x1 - x0, 20, '#e2b47c', '#c99458', rng, 1);
    wood(c, x0, Y + 8, x1 - x0, 9, '#a9743f', '#875a2c', rng, 0.7);
    c.fillStyle = 'rgba(60,30,8,0.35)'; c.fillRect(x0, Y - 12, x1 - x0, 1.6);
    c.fillStyle = 'rgba(255,240,205,0.6)'; c.fillRect(x0, Y + 7.2, x1 - x0, 1.2);
    c.fillStyle = 'rgba(30,15,4,0.6)'; c.fillRect(x0, Y + 16.4, x1 - x0, 1.4);
    c.strokeStyle = 'rgba(40,20,6,0.7)'; c.lineWidth = 1.1; u.rr(c, x0, Y - 12, x1 - x0, 29.5, 2.5); c.stroke();
  }

  function paintLamp(c, L) {
    var x = L.x, y = L.y, g;
    c.strokeStyle = '#0a1417'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, y - 34); c.stroke();
    c.strokeStyle = 'rgba(150,200,215,0.2)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x - 0.8, 0); c.lineTo(x - 0.8, y - 34); c.stroke();
    // Fassung
    g = c.createLinearGradient(x - 6, 0, x + 6, 0);
    g.addColorStop(0, '#f3d48c'); g.addColorStop(0.5, '#b98634'); g.addColorStop(1, '#6b4612');
    c.fillStyle = g; u.rr(c, x - 5.5, y - 38, 11, 11, 2.5); c.fill();
    c.strokeStyle = 'rgba(40,25,5,0.7)'; c.lineWidth = 0.8; u.rr(c, x - 5.5, y - 38, 11, 11, 2.5); c.stroke();
    // Glühbirne (unter dem Schirm sichtbar)
    blob(c, x, y + 3, 30, '#ffd98a', 0.75);
    c.fillStyle = '#fff6d8'; c.beginPath(); c.ellipse(x, y + 1.5, 9, 7.5, 0, 0, TAU); c.fill();
    // Schirm: emailliert, innen hell
    c.beginPath();
    c.moveTo(x - 31, y + 1); c.quadraticCurveTo(x - 27, y - 22, x - 7, y - 29); c.lineTo(x + 7, y - 29);
    c.quadraticCurveTo(x + 27, y - 22, x + 31, y + 1); c.quadraticCurveTo(x, y - 6, x - 31, y + 1); c.closePath();
    g = c.createLinearGradient(x - 31, 0, x + 31, 0);
    g.addColorStop(0, '#2f8f7c'); g.addColorStop(0.3, '#1f6f62'); g.addColorStop(0.75, '#124a43'); g.addColorStop(1, '#0b322e');
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(4,20,18,0.8)'; c.lineWidth = 1.1; c.stroke();
    c.strokeStyle = 'rgba(190,255,235,0.45)'; c.lineWidth = 1.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - 23, y - 8); c.quadraticCurveTo(x - 19, y - 20, x - 8, y - 25); c.stroke();
    c.strokeStyle = '#ffe6a6'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x - 30.5, y + 1.2); c.quadraticCurveTo(x, y - 5.6, x + 30.5, y + 1.2); c.stroke();
  }

  function paintClockFace(c, k) {
    var g;
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.arc(k.x + 2, k.y + 3, k.r + 2, 0, TAU); c.fill();
    g = c.createLinearGradient(k.x - k.r, k.y - k.r, k.x + k.r, k.y + k.r);
    g.addColorStop(0, '#f6da96'); g.addColorStop(0.5, '#bf8c36'); g.addColorStop(1, '#6f4a14');
    c.fillStyle = g; c.beginPath(); c.arc(k.x, k.y, k.r + 2.5, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(40,25,5,0.7)'; c.lineWidth = 0.9; c.stroke();
    g = c.createRadialGradient(k.x - 5, k.y - 6, 2, k.x, k.y, k.r);
    g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#e4d8bd');
    c.fillStyle = g; c.beginPath(); c.arc(k.x, k.y, k.r - 1, 0, TAU); c.fill();
    c.strokeStyle = '#1d2b3a'; c.lineCap = 'round';
    for (var i = 0; i < 12; i++) {
      var a = i / 12 * TAU, r0 = k.r - (i % 3 ? 4.2 : 6.4);
      c.lineWidth = i % 3 ? 0.8 : 1.5;
      c.beginPath(); c.moveTo(k.x + Math.sin(a) * r0, k.y - Math.cos(a) * r0); c.lineTo(k.x + Math.sin(a) * (k.r - 2.6), k.y - Math.cos(a) * (k.r - 2.6)); c.stroke();
    }
  }

  function paintLight(c, d, x0, x1) {
    var i, g;
    for (i = 0; i < d.lamps.length; i++) {
      var L = d.lamps[i], x = L.x, y = L.y;
      // Lichtkegel
      c.save();
      c.beginPath(); c.moveTo(x - 30, y + 1); c.lineTo(x + 30, y + 1); c.lineTo(x + 152, 512); c.lineTo(x - 152, 512); c.closePath(); c.clip();
      g = c.createRadialGradient(x, y, 8, x, y + 150, 420);
      g.addColorStop(0, 'rgba(255,196,96,0.30)'); g.addColorStop(0.35, 'rgba(255,180,80,0.13)'); g.addColorStop(1, 'rgba(255,170,70,0)');
      c.fillStyle = g; c.fillRect(x - 230, y, 460, 400);
      c.restore();
      // weicher Schein um die Lampe und Lichtfleck auf dem Tisch
      c.save(); c.translate(x, y + 60); c.scale(1, 1.5);
      g = c.createRadialGradient(0, 0, 0, 0, 0, 210);
      g.addColorStop(0, 'rgba(255,186,90,0.16)'); g.addColorStop(1, 'rgba(255,170,70,0)');
      c.fillStyle = g; c.fillRect(-210, -210, 420, 420); c.restore();
      c.save(); c.translate(x, 498); c.scale(1, 0.13);
      g = c.createRadialGradient(0, 0, 0, 0, 0, 225);
      g.addColorStop(0, 'rgba(255,205,120,0.42)'); g.addColorStop(0.6, 'rgba(255,190,100,0.16)'); g.addColorStop(1, 'rgba(255,180,90,0)');
      c.fillStyle = g; c.fillRect(-225, -225, 450, 450); c.restore();
      g = c.createRadialGradient(x, y + 2, 0, x, y + 2, 64);
      g.addColorStop(0, 'rgba(255,225,150,0.55)'); g.addColorStop(0.3, 'rgba(255,200,110,0.18)'); g.addColorStop(1, 'rgba(255,180,90,0)');
      c.fillStyle = g; c.fillRect(x - 64, y - 62, 128, 128);
    }
    for (i = 0; i < d.windows.length; i++) {
      var w = d.windows[i];
      g = c.createRadialGradient(w.x + w.w / 2, w.y + w.h * 0.6, 10, w.x + w.w / 2, w.y + w.h * 0.6, 150);
      g.addColorStop(0, 'rgba(150,140,255,0.10)'); g.addColorStop(1, 'rgba(120,120,255,0)');
      c.fillStyle = g; c.fillRect(w.x - 100, w.y - 80, w.w + 200, w.h + 200);
    }
    void x0; void x1;
  }

  function buildBackground() {
    var v = G.view, st = G.state, w = st.world.w;
    var extra = Math.max(0, (v.w - w) / 2) + 16, x0 = -extra, x1 = w + extra, units = x1 - x0;
    var k = v.scale * v.dpr, maxPx = 9e6;
    if (units * G.WORLD_H * k * k > maxPx) k = Math.sqrt(maxPx / (units * G.WORLD_H));
    var pw = Math.max(2, Math.ceil(units * k)), ph = Math.max(2, Math.ceil(G.WORLD_H * k));
    if (!bg) { bg = document.createElement('canvas'); light = document.createElement('canvas'); }
    bg.width = pw; bg.height = ph;
    var lk = k * 0.5, lw = Math.max(2, Math.ceil(units * lk)), lh = Math.max(2, Math.ceil(G.WORLD_H * lk));
    light.width = lw; light.height = lh;
    var c = bg.getContext('2d'), rng = u.rng(20260412), d = decor(w), i;
    c.setTransform(k, 0, 0, k, -x0 * k, 0);
    paintWall(c, x0, x1, w, rng);
    for (i = 0; i < d.windows.length; i++) paintWindow(c, d.windows[i], rng);
    paintPoster(c, d.poster, rng);
    paintBoard(c, d.board);
    if (w >= 620) paintClockFace(c, d.clock);
    if (G.world.hasShelf2()) paintShelf(c, G.SHELF2_Y, w, rng);
    paintShelf(c, G.SHELF_Y, w, rng);
    for (i = 0; i < d.lamps.length; i++) paintLamp(c, d.lamps[i]);
    paintTable(c, w, rng);
    var lc = light.getContext('2d');
    lc.setTransform(lk, 0, 0, lk, -x0 * lk, 0);
    lc.clearRect(x0, 0, units, G.WORLD_H);
    paintLight(lc, d, x0, x1);
    meta = { x0: x0, units: units, k: k, w: w, scale: v.scale, dpr: v.dpr, vw: v.w, shelf2: G.world.hasShelf2(), decor: d };
  }

  /* ---- bewegte Dekoration ------------------------------------------------------- */
  function drawPlant(c, x, y, t) {
    var sway = G.reducedMotion ? 0 : 1, i, g;
    // Blätter
    for (i = 0; i < 7; i++) {
      var base = -1.25 + i * 0.42, a = base + Math.sin(t * 0.9 + i * 1.7) * 0.05 * sway + Math.sin(t * 0.37 + i) * 0.03 * sway;
      var len = 30 + ((i * 37) % 19), tx = Math.sin(a) * len, ty = -Math.cos(a) * len * 1.05 - 6;
      var nx = Math.cos(a) * 6.5, ny = Math.sin(a) * 6.5;
      c.beginPath(); c.moveTo(x, y - 16);
      c.quadraticCurveTo(x + tx * 0.5 - nx, y - 16 + ty * 0.5 - ny, x + tx, y - 16 + ty);
      c.quadraticCurveTo(x + tx * 0.5 + nx, y - 16 + ty * 0.5 + ny, x, y - 16);
      c.fillStyle = i % 3 === 0 ? '#2f9a72' : i % 3 === 1 ? '#1f7355' : '#3fb586'; c.fill();
      c.strokeStyle = 'rgba(8,40,30,0.7)'; c.lineWidth = 0.8; c.stroke();
      c.strokeStyle = 'rgba(190,255,220,0.35)'; c.lineWidth = 0.7;
      c.beginPath(); c.moveTo(x, y - 16); c.quadraticCurveTo(x + tx * 0.5, y - 16 + ty * 0.5, x + tx * 0.92, y - 16 + ty * 0.92); c.stroke();
    }
    // Topf
    g = c.createLinearGradient(x - 12, 0, x + 12, 0);
    g.addColorStop(0, '#e08b5a'); g.addColorStop(0.45, '#c26a3d'); g.addColorStop(1, '#7e3d1e');
    c.fillStyle = g; c.beginPath(); c.moveTo(x - 11, y - 15); c.lineTo(x + 11, y - 15); c.lineTo(x + 8, y); c.lineTo(x - 8, y); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(50,20,8,0.75)'; c.lineWidth = 0.9; c.stroke();
    u.rr(c, x - 12.5, y - 19, 25, 5.5, 2); c.fillStyle = g; c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,220,190,0.35)'; c.fillRect(x - 8.5, y - 13.5, 1.6, 12);
  }
  function drawClockHands(c, k) {
    var now = new Date(), m = now.getMinutes() + now.getSeconds() / 60, h = (now.getHours() % 12) + m / 60;
    var am = m / 60 * TAU, ah = h / 12 * TAU;
    c.strokeStyle = '#1d2b3a'; c.lineCap = 'round';
    c.lineWidth = 2; c.beginPath(); c.moveTo(k.x, k.y); c.lineTo(k.x + Math.sin(ah) * k.r * 0.5, k.y - Math.cos(ah) * k.r * 0.5); c.stroke();
    c.lineWidth = 1.3; c.beginPath(); c.moveTo(k.x, k.y); c.lineTo(k.x + Math.sin(am) * k.r * 0.74, k.y - Math.cos(am) * k.r * 0.74); c.stroke();
    c.fillStyle = '#c9973e'; c.beginPath(); c.arc(k.x, k.y, 1.8, 0, TAU); c.fill();
  }
  function drawDecals(c, t) {
    var l = G.state.decals || [], i, k;
    for (i = 0; i < l.length; i++) {
      var d = l[i];
      if (!d || !u.isNum(d.x) || !u.isNum(d.y)) continue;
      var rng = u.rng((d.s || 1) * 7919 + 13), r = d.r || 20;
      if (d.k === 'soot') {
        for (k = 0; k < 9; k++) {
          var a = rng() * TAU, rr = r * (0.25 + rng() * 0.5);
          blob(c, d.x + Math.cos(a) * rr, d.y + Math.sin(a) * rr * 0.8, r * (0.35 + rng() * 0.4), '#05090b', 0.34);
        }
        blob(c, d.x, d.y, r * 0.8, '#05090b', 0.4);
      } else if (d.k === 'puddle') {
        var y = d.y + 3;
        c.fillStyle = 'rgba(40,20,5,0.25)'; c.beginPath(); c.ellipse(d.x, y + 0.8, r + 1.5, r * 0.2 + 0.8, 0, 0, TAU); c.fill();
        c.fillStyle = d.c || 'rgba(150,205,240,0.5)';
        c.beginPath(); c.ellipse(d.x, y, r, r * 0.2, 0, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(d.x + r * (0.7 + rng() * 0.5), y + (rng() - 0.5) * 3, r * 0.3, r * 0.07, 0, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(d.x - r * (0.8 + rng() * 0.5), y + (rng() - 0.5) * 3, r * 0.22, r * 0.06, 0, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(d.x - r * 0.3, y - r * 0.05, r * 0.4, r * 0.04, 0, 0, TAU); c.fill();
      }
    }
    void t;
  }

  /* ---- Gegenstände ---------------------------------------------------------------- */
  function drawer(it) {
    var A = G.art && G.art.item, T = G.ITEM_TYPES[it.type];
    if (!A) return null;
    return A[it.type] || (T && A[T.kind]) || A._fallback || null;
  }
  function outlinePath(c, it) {
    var d = G.geo.def(it), fn = drawer(it);
    if (fn && typeof fn.path === 'function') fn.path(c, it, d);
    else u.rr(c, -(d.w || 40) / 2, -(d.h || 40), d.w || 40, d.h || 40, 9);
  }
  function shadow(c, it, d) {
    var y = it.y, a = 0.34, w = (d.w || 40) * 0.52;
    if (it.state !== 'rest') {
      var sy = it.y <= G.SHELF_Y + 14 ? G.SHELF_Y : it.y <= G.TABLE_Y + 14 ? G.TABLE_Y : null;
      if (sy === null) return;
      var h = Math.max(0, sy - it.y);
      a = 0.3 * Math.max(0, 1 - h / 190); y = sy; w *= 1 + h / 300;
    } else if (it._oy) { a *= Math.max(0.3, 1 + it._oy / 80); }
    if (a <= 0.01) return;
    c.fillStyle = 'rgba(20,8,0,' + a.toFixed(3) + ')';
    c.beginPath(); c.ellipse(it.x + (it._ox || 0), y + 1.5, w, 4.6, 0, 0, TAU); c.fill();
  }
  function drawItem(c, it, t, selected) {
    var d = G.geo.def(it), fn = drawer(it);
    if (!d || !fn) return;
    var x = it.x + (it._ox || 0), y = it.y + (it._oy || 0);
    if (it._shake > 0) x += Math.sin(t * 64) * 2.4 * (it._shake / 0.35);
    shadow(c, it, d);
    // farbiger Lichtschein kräftiger Flüssigkeiten auf der Unterlage
    if (it.state === 'rest' && d.profile && G.chem.parts(it).liquid > 1) {
      var col = G.chem.mixRGBA(it);
      if (col && col[3] > 0.5) {
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = u.css(col[0], col[1], col[2], 0.16 * col[3]);
        c.beginPath(); c.ellipse(x, it.y + 3, d.w * 0.72, 7, 0, 0, TAU); c.fill();
        c.globalCompositeOperation = 'source-over';
      }
    }
    c.save(); c.translate(x, y); if (it.rot) c.rotate(it.rot);
    if (selected) {
      var p = 0.75 + 0.25 * Math.sin(t * 4.2);
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); outlinePath(c, it);
      c.strokeStyle = u.alpha(AMBER, 0.2 * p); c.lineWidth = 11; c.stroke();
      c.strokeStyle = u.alpha(AMBER, 0.95); c.lineWidth = 4.2; c.stroke();
    }
    try { fn(c, it, t, { selected: selected }); }
    catch (e) {
      if (!warned[it.type]) { warned[it.type] = true; console.error('[ELEMENTS] Zeichnen von "' + it.type + '":', e && e.stack ? e.stack : e); }
    }
    c.restore();
  }
  /** Vorderseite eines Geräts (Glasscheibe, Ofenlippe …) – liegt VOR dem Gefäß, das darauf steht. */
  function hasFront(it) {
    var T = G.ITEM_TYPES[it.type], fn = T && T.kind === 'machine' ? drawer(it) : null;
    return fn && typeof fn.front === 'function' ? fn : null;
  }
  function drawFront(c, it, t) {
    var fn = hasFront(it);
    if (!fn) return;
    var x = it.x + (it._ox || 0), y = it.y + (it._oy || 0);
    if (it._shake > 0) x += Math.sin(t * 64) * 2.4 * (it._shake / 0.35);
    c.save(); c.translate(x, y); if (it.rot) c.rotate(it.rot);
    try { fn.front(c, it, t); }
    catch (e) {
      if (!warned[it.type + ':front']) { warned[it.type + ':front'] = true; console.error('[ELEMENTS] Zeichnen (vorn) von "' + it.type + '":', e && e.stack ? e.stack : e); }
    }
    c.restore();
  }
  function mouthGlow(c, it, t, level, pick) {
    var m = G.geo.mouth(it), rx = (m.x1 - m.x0) / 2 + 3, ry = Math.max(3.4, rx * 0.17), cx = m.cx + (it._ox || 0), cy = m.y + (it._oy || 0);
    var pulse = 0.5 + 0.5 * Math.sin(t * (pick ? 5.5 : 3.2)), a = level >= 2 ? 1 : 0.5 + (pick ? 0.4 * pulse : 0.12 * pulse);
    c.strokeStyle = u.alpha(AMBER, 0.2 * a); c.lineWidth = level >= 2 ? 11 : 7 + (pick ? 4 * pulse : 0);
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.stroke();
    c.strokeStyle = u.alpha(level >= 2 ? '#ffe08a' : AMBER, a); c.lineWidth = level >= 2 ? 3 : 2;
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.stroke();
    if (pick || level >= 2) chevron(c, cx, cy - 15 - (pick ? 4 * pulse : 0), 5.5, u.alpha(AMBER, pick ? 0.95 : 0.8));
  }
  function chevron(c, x, y, s, col) {
    c.strokeStyle = 'rgba(40,20,0,0.55)'; c.lineWidth = 4.6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x - s, y - s * 0.6); c.lineTo(x, y + s * 0.5); c.lineTo(x + s, y - s * 0.6); c.stroke();
    c.strokeStyle = col; c.lineWidth = 2.6; c.stroke();
  }
  function drawStream(c, P, t) {
    if (!(P.flow > 0) || P.kind !== 'liquid' || !u.isNum(P.x0)) return;
    var grow = Math.min(1, P.t / 0.1), x1 = u.lerp(P.x0, P.x1, grow), y1 = u.lerp(P.y0, P.y1, grow);
    var wob = Math.sin(t * 31) * 0.5, cxp = x1 + wob, cyp = P.y0 + (y1 - P.y0) * 0.12;
    c.lineCap = 'round';
    c.strokeStyle = P.color; c.lineWidth = 4.6;
    c.beginPath(); c.moveTo(P.x0, P.y0); c.quadraticCurveTo(cxp, cyp, x1, y1); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(P.x0 - 0.8, P.y0); c.quadraticCurveTo(cxp - 0.9, cyp, x1 - 0.9, y1); c.stroke();
    if (grow >= 1) {
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.1;
      c.beginPath(); c.ellipse(x1, y1, 4.5 + 1.5 * Math.sin(t * 17), 1.4, 0, 0, TAU); c.stroke();
    }
  }
  function drawTool(c, a, t) {
    var fn = G.art && G.art.item && G.art.item[a.type];
    if (!fn) return;
    c.save(); c.globalAlpha = u.clamp01(a.alpha == null ? 1 : a.alpha);
    c.translate(a.x, a.y); c.rotate(a.rot || 0);
    try { fn(c, a, t, {}); } catch (e) { if (!warned[a.type]) { warned[a.type] = true; console.error('[ELEMENTS] Zeichnen von "' + a.type + '":', e); } }
    c.restore();
  }
  function drawFixture(c, f, t) {
    var fn = G.art && G.art.item && G.art.item[f.type];
    if (!fn) return;
    c.save(); c.translate(f.x, f.y - (f.bump > 0 ? Math.sin(f.bump * Math.PI) * 3 : 0));
    try { fn(c, f, t, {}); } catch (e) { if (!warned[f.type]) { warned[f.type] = true; console.error('[ELEMENTS] Zeichnen von "' + f.type + '":', e); } }
    c.restore();
  }
  function layerOf(it, T) {
    if (it.state === 'held' || it.state === 'pour') return 5;
    if (it.state !== 'rest') return 4;
    if (it.surface === 'shelf' || it.surface === 'shelf2') return 0;
    if (T.kind === 'machine') return 1;
    return 2;
  }

  /* ---- ein Bild ------------------------------------------------------------------- */
  R.frame = function (t) {
    if (!ctx || !G.view || !G.state) return;
    var v = G.view, st = G.state, W = G.world, i;
    if (!meta || meta.w !== st.world.w || meta.scale !== v.scale || meta.dpr !== v.dpr || meta.vw !== v.w || meta.shelf2 !== W.hasShelf2()) buildBackground();
    var k = v.scale * v.dpr, cam = st.cam.x, sh = W.shakeOffset();
    var ox = Math.round((-cam + sh.x) * k), oy = Math.round(sh.y * k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (sh.x || sh.y) { ctx.fillStyle = '#10252c'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(bg, ox + Math.round(meta.x0 * k), oy, Math.round(meta.units * k), Math.round(G.WORLD_H * k));
    ctx.setTransform(k, 0, 0, k, ox, oy);
    var vx0 = cam - 80, vx1 = cam + v.w + 80, d = meta.decor;

    for (i = 0; i < d.windows.length; i++) drawPlant(ctx, d.windows[i].x + d.windows[i].w - 26, d.windows[i].y + d.windows[i].h - 1, t + i * 3);
    if (st.world.w >= 620) drawClockHands(ctx, d.clock);
    drawDecals(ctx, t);

    // Gegenstände nach Ebene und x
    var list = [], items = W.items(), sel = W.selected();
    for (i = 0; i < items.length; i++) {
      var it = items[i], T = G.ITEM_TYPES[it.type];
      if (!T || it.x < vx0 - 60 || it.x > vx1 + 60) continue;
      list.push({ it: it, l: layerOf(it, T) });
    }
    list.sort(function (a, b) { return a.l - b.l || a.it.x - b.it.x; });
    var n = 0;
    for (; n < list.length && list[n].l <= 2; n++) drawItem(ctx, list[n].it, t, list[n].it === sel);
    for (i = 0; i < n; i++) if (hasFront(list[i].it)) drawFront(ctx, list[i].it, t);
    drawFixture(ctx, W.fixture('bin'), t);
    drawFixture(ctx, W.fixture('crate'), t);
    var pours = W.pours();
    for (; n < list.length && list[n].l <= 4; n++) { drawItem(ctx, list[n].it, t, list[n].it === sel); drawFront(ctx, list[n].it, t); }
    for (i = 0; i < pours.length; i++) drawStream(ctx, pours[i], t);
    for (; n < list.length; n++) { drawItem(ctx, list[n].it, t, list[n].it === sel); drawFront(ctx, list[n].it, t); }
    var tools = W.tools();
    for (i = 0; i < tools.length; i++) drawTool(ctx, tools[i], t);

    if (G.fx) G.fx.draw(ctx, t);

    // Hervorhebungen: Öffnungen möglicher Ziele, Hinweis der Einführung
    for (i = 0; i < list.length; i++) {
      var o = list[i].it;
      if (o._hi > 0) mouthGlow(ctx, o, t, o._hi, o._pick);
    }
    var tut = G.tutorialTarget ? W.get(G.tutorialTarget) : null;
    if (tut && tut.state === 'rest') {
      var td = G.geo.def(tut), b = 0.5 + 0.5 * Math.sin(t * 4.6), ty = tut.y - (td.h || 40);
      ctx.strokeStyle = u.alpha(AMBER, 0.25 + 0.3 * b); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(tut.x, tut.y - (td.h || 40) / 2, (td.w || 40) / 2 + 9 + 4 * b, (td.h || 40) / 2 + 9 + 4 * b, 0, 0, TAU); ctx.stroke();
      chevron(ctx, tut.x, ty - 22 - 6 * b, 8, AMBER);
    }

    // Licht und Vignette
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = G.reducedMotion ? 0.96 : 0.94 + 0.06 * Math.sin(t * 0.8);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(light, ox + Math.round(meta.x0 * k), oy, Math.round(meta.units * k), Math.round(G.WORLD_H * k));
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    var key = canvas.width + 'x' + canvas.height;
    if (!vig || vigKey !== key) buildVignette(key);
    ctx.drawImage(vig, 0, 0, canvas.width, canvas.height);
    var fl = G.fx ? G.fx.flashAlpha() : 0;
    if (fl > 0.004) { ctx.fillStyle = u.alpha(G.fx.flashColor(), Math.min(0.85, fl)); ctx.fillRect(0, 0, canvas.width, canvas.height); }
  };
  function buildVignette(key) {
    var w = Math.max(2, Math.round(canvas.width / 4)), h = Math.max(2, Math.round(canvas.height / 4));
    if (!vig) vig = document.createElement('canvas');
    vig.width = w; vig.height = h; vigKey = key;
    var c = vig.getContext('2d'), g = c.createRadialGradient(w / 2, h * 0.52, Math.min(w, h) * 0.35, w / 2, h * 0.52, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(3,10,14,0)'); g.addColorStop(1, 'rgba(3,10,14,0.5)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    g = c.createLinearGradient(0, 0, 0, h * 0.16);
    g.addColorStop(0, 'rgba(3,10,14,0.42)'); g.addColorStop(1, 'rgba(3,10,14,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h * 0.16);
  }

  /** CSS-Pixel (im Fenster) der sichtbaren Mitte eines Gegenstands. */
  R.screenPos = function (it) {
    var v = G.view, d = G.geo.def(it), rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: rect.left + (it.x + (it._ox || 0) - G.state.cam.x) * v.scale, y: rect.top + (it.y - (d && d.h ? d.h : 40) / 2) * v.scale };
  };
  R.worldToClient = function (wx, wy) {
    var v = G.view, rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: rect.left + (wx - G.state.cam.x) * v.scale, y: rect.top + wy * v.scale };
  };

  G.on('world:expand', function () { R.invalidate(); });
})(window.G = window.G || {});
