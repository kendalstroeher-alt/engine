/* ============================================================================
 * 5d. GERÄTE ZEICHNEN · Heizplatte, Brenner, Reaktionskammer, Schmelzofen
 *     Lokale Koordinaten: Ursprung = Standmitte, y nach oben negativ.
 *     fn(ctx, item, t)        Hauptbild (liegt HINTER dem Gefäß auf dem Gerät)
 *     fn.front(ctx, item, t)  Teile, die VOR dem Gefäß liegen (Glasscheibe, Ofenrand)
 *     fn.path(ctx, item, def) Umriss für den Auswahl-Schein
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, TAU = Math.PI * 2;
  var A = G.art = G.art || {};
  A.item = A.item || {};
  var INK = '#16232b';

  function rr(c, x, y, w, h, r) { c.beginPath(); u.rr(c, x, y, w, h, r); }
  function box(c, x, y, w, h, r, fill, line) {
    rr(c, x, y, w, h, r); c.fillStyle = fill; c.fill();
    c.strokeStyle = line || INK; c.lineWidth = 1.2; c.stroke();
  }
  function vgrad(c, y0, y1, a, b, mid) {
    var g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, a); if (mid) g.addColorStop(0.5, mid); g.addColorStop(1, b);
    return g;
  }
  function knob(c, x, y, r, on, ang) {
    c.fillStyle = '#0f171c'; c.beginPath(); c.arc(x, y + 1, r + 1.5, 0, TAU); c.fill();
    var g = c.createRadialGradient(x - r * 0.3, y - r * 0.4, 1, x, y, r);
    g.addColorStop(0, '#f0ece2'); g.addColorStop(1, '#a9a595');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke();
    c.strokeStyle = on ? '#e0531f' : '#3a444b'; c.lineWidth = 2.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(ang) * r * 0.8, y + Math.sin(ang) * r * 0.8); c.stroke();
  }
  function led(c, x, y, on, col) {
    c.fillStyle = '#0f171c'; c.beginPath(); c.arc(x, y, 3.6, 0, TAU); c.fill();
    c.fillStyle = on ? (col || '#ff5a3c') : '#4a2a26'; c.beginPath(); c.arc(x, y, 2.4, 0, TAU); c.fill();
    if (on) {
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha(col || '#ff5a3c', 0.28); c.beginPath(); c.arc(x, y, 7, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
  }
  function feet(c, x0, x1) {
    c.fillStyle = '#0d1418';
    rr(c, x0, -3, 14, 4, 2); c.fill(); rr(c, x1 - 14, -3, 14, 4, 2); c.fill();
  }

  /* ---- Heizplatte ------------------------------------------------------------- */
  function hotplate(c, it) {
    var gl = it._glow || 0;
    feet(c, -48, 48);
    box(c, -55, -22, 110, 20, 6, vgrad(c, -22, -2, '#5d6d76', '#2c3940', '#44535b'));
    c.fillStyle = 'rgba(255,255,255,0.16)'; rr(c, -52, -21, 104, 3, 2); c.fill();
    // Keramikfeld
    box(c, -49, -27, 98, 6, 3, vgrad(c, -27, -21, '#f1ede4', '#bdb8aa'));
    if (gl > 0.01) {
      var g = c.createLinearGradient(-49, 0, 49, 0);
      g.addColorStop(0, u.alpha('#ff3b1f', 0)); g.addColorStop(0.5, u.alpha('#ff5a1f', 0.92 * gl)); g.addColorStop(1, u.alpha('#ff3b1f', 0));
      c.fillStyle = g; rr(c, -47, -26.5, 94, 5, 2.5); c.fill();
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha('#ff7a2a', 0.2 * gl); c.beginPath(); c.ellipse(0, -27, 54, 9, 0, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    led(c, 18, -12, !!it.on);
    knob(c, 38, -12, 7, !!it.on, it.on ? -0.5 : -2.2);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.font = '700 6.5px ' + ((G.FONTS && G.FONTS.body) || 'sans-serif'); c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText('HEIZPLATTE', -46, -11.5);
  }
  hotplate.path = function (c) { u.rr(c, -56, -28, 112, 28, 6); };
  A.item.hotplate = hotplate;

  /* ---- Brenner mit Dreifuß -------------------------------------------------------- */
  function flame(c, x, y, h, w, col, t, seed) {
    var fl = 0.86 + 0.14 * Math.sin(t * 17 + seed) + 0.06 * Math.sin(t * 31 + seed * 2), sway = Math.sin(t * 9 + seed) * 2.2;
    h *= fl;
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = u.alpha(col, 0.16); c.beginPath(); c.ellipse(x, y - h * 0.5, w * 1.9, h * 0.75, 0, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.beginPath();
    c.moveTo(x - w, y);
    c.bezierCurveTo(x - w * 1.25, y - h * 0.45, x - w * 0.25 + sway, y - h * 0.7, x + sway, y - h);
    c.bezierCurveTo(x + w * 0.25 + sway, y - h * 0.7, x + w * 1.25, y - h * 0.45, x + w, y);
    c.closePath();
    var g = c.createLinearGradient(0, y, 0, y - h);
    g.addColorStop(0, u.alpha(col, 0.95)); g.addColorStop(0.55, u.alpha(col, 0.8)); g.addColorStop(1, u.alpha(col, 0.12));
    c.fillStyle = g; c.fill();
    // heller Kern
    c.beginPath();
    c.moveTo(x - w * 0.5, y);
    c.quadraticCurveTo(x - w * 0.45, y - h * 0.4, x + sway * 0.4, y - h * 0.58);
    c.quadraticCurveTo(x + w * 0.45, y - h * 0.4, x + w * 0.5, y);
    c.closePath();
    c.fillStyle = 'rgba(214,240,255,0.85)'; c.fill();
  }
  function burner(c, it, t) {
    var on = !!it.on, gl = it._glow || 0;
    // Dreifuß: hinteres Bein, dann Brenner, dann vordere Beine und Ring
    c.strokeStyle = '#1b2227'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(6, -58); c.lineTo(10, -2); c.stroke();
    // Brennerfuß und Rohr
    box(c, -17, -7, 34, 7, 3, vgrad(c, -7, 0, '#59666e', '#2a353b'));
    box(c, -5.5, -34, 11, 28, 2.5, vgrad(c, -34, -6, '#c7ccd0', '#737d84', '#9aa3a9'));
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(-3.6, -32, 2, 24);
    box(c, -7, -36, 14, 4, 1.5, '#4a555c');
    // Gashahn rechts
    c.strokeStyle = '#3a454c'; c.lineWidth = 4; c.beginPath(); c.moveTo(5, -12); c.lineTo(24, -12); c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1.2; c.strokeRect(5, -14, 19, 4);
    c.save(); c.translate(30, -12); c.rotate(on ? 0 : 1.25);
    box(c, -3, -9, 6, 18, 2.5, on ? '#ffb627' : '#c44a34');
    c.restore();
    c.fillStyle = '#20292e'; c.beginPath(); c.arc(30, -12, 3.2, 0, TAU); c.fill();
    // Schlauch
    c.strokeStyle = '#a3542f'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-16, -3.5); c.quadraticCurveTo(-34, -4, -44, 0); c.stroke();
    if (gl > 0.05) flame(c, 0, -36, 24 * gl, 6.2, it._flameCol || '#4a9bff', t, (it.x || 0) * 0.1);
    // vordere Beine
    c.strokeStyle = '#2b3439'; c.lineWidth = 4.4;
    c.beginPath(); c.moveTo(-40, -58); c.lineTo(-47, -2); c.moveTo(40, -58); c.lineTo(47, -2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-41, -56); c.lineTo(-47.5, -6); c.stroke();
    // Ring mit Drahtnetz und Keramikmitte
    box(c, -46, -62, 92, 5, 2.5, vgrad(c, -62, -57, '#6c777e', '#30393f'));
    c.fillStyle = gl > 0.05 ? u.mix('#d9d4c6', '#ff9a4a', 0.55 * gl) : '#d9d4c6';
    rr(c, -15, -61.2, 30, 3.4, 1.6); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 0.7;
    for (var x = -40; x <= 40; x += 5) { c.beginPath(); c.moveTo(x, -61.5); c.lineTo(x, -57.5); c.stroke(); }
  }
  burner.path = function (c) { u.rr(c, -50, -64, 100, 64, 8); };
  A.item.burner = burner;

  /* ---- Reaktionskammer --------------------------------------------------------------- */
  function chamber(c, it, t) {
    var fl = it._flash || 0, lit = it._lit || 0, sp = (it._spark || 0) > 0;
    feet(c, -58, 58);
    // Rückwand und Innenraum
    box(c, -58, -164, 116, 142, 9, vgrad(c, -164, -22, '#0e2228', '#17343c'));
    c.strokeStyle = 'rgba(140,200,215,0.07)'; c.lineWidth = 1;
    for (var y = -150; y < -30; y += 16) { c.beginPath(); c.moveTo(-52, y); c.lineTo(52, y); c.stroke(); }
    if (lit > 0.01 || fl > 0.01) {
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha('#ffd9a0', Math.min(0.75, 0.3 * lit + 0.7 * fl)); rr(c, -56, -162, 112, 138, 8); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    // Elektroden an der Decke
    c.strokeStyle = '#aab3b8'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-14, -162); c.lineTo(-14, -150); c.lineTo(-6, -144); c.moveTo(14, -162); c.lineTo(14, -150); c.lineTo(6, -144); c.stroke();
    c.fillStyle = '#d7dde0'; c.beginPath(); c.arc(-6, -144, 2, 0, TAU); c.arc(6, -144, 2, 0, TAU); c.fill();
    if (sp) {
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = '#bfe4ff'; c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(-6, -144);
      for (var i = 1; i < 5; i++) c.lineTo(-6 + i * 2.4, -144 + Math.sin(t * 90 + i * 2.1) * 3.4);
      c.lineTo(6, -144); c.stroke();
      c.fillStyle = 'rgba(160,215,255,0.5)'; c.beginPath(); c.arc(0, -144, 9, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    // Sockel mit Zündknopf
    box(c, -64, -24, 128, 22, 6, vgrad(c, -24, -2, '#55646d', '#28343a', '#3d4b53'));
    c.fillStyle = 'rgba(255,255,255,0.15)'; rr(c, -61, -23, 122, 3, 2); c.fill();
    c.fillStyle = '#0f171c'; c.beginPath(); c.arc(0, -12, 10.5, 0, TAU); c.fill();
    var bg = c.createRadialGradient(-2.5, -15, 1, 0, -12, 9);
    bg.addColorStop(0, sp ? '#fff3c4' : '#ffd166'); bg.addColorStop(1, sp ? '#ffb627' : '#e08a00');
    c.fillStyle = bg; c.beginPath(); c.arc(0, -12 + (sp ? 1 : 0), 8.4, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#3a2300'; c.beginPath();                                   // Blitz
    c.moveTo(1.6, -17.5); c.lineTo(-3.4, -11); c.lineTo(-0.4, -11); c.lineTo(-1.8, -6.4); c.lineTo(3.4, -13); c.lineTo(0.4, -13); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.font = '700 6.5px ' + ((G.FONTS && G.FONTS.body) || 'sans-serif'); c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText('ZÜNDEN', 15, -11.5);
    led(c, -40, -12, sp || lit > 0.2, '#7fe3ff');
    // Deckel
    box(c, -62, -172, 124, 11, 5, vgrad(c, -172, -161, '#66757d', '#2f3b42'));
    box(c, -10, -177, 20, 6, 2.5, '#4a575e');
  }
  chamber.front = function (c, it) {
    // Glasscheibe mit Lichtkanten, davor die Rahmenholme
    c.fillStyle = 'rgba(150,215,230,0.07)'; rr(c, -56, -161, 112, 137, 7); c.fill();
    c.strokeStyle = 'rgba(205,240,248,0.5)'; c.lineWidth = 1.4; rr(c, -55, -160, 110, 135, 7); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-40, -150); c.lineTo(-48, -112); c.stroke();
    c.lineWidth = 2.5; c.beginPath(); c.moveTo(-31, -152); c.lineTo(-36, -128); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 4; c.beginPath(); c.moveTo(44, -70); c.lineTo(38, -36); c.stroke();
    box(c, -62, -163, 7, 141, 3, vgrad(c, -163, -22, '#5b6a72', '#2c383f'));
    box(c, 55, -163, 7, 141, 3, vgrad(c, -163, -22, '#5b6a72', '#2c383f'));
    c.fillStyle = '#c9d0d4'; rr(c, 50.5, -104, 4, 22, 2); c.fill();          // Griff
    c.strokeStyle = INK; c.lineWidth = 1; c.stroke();
    var fl = it._flash || 0;
    if (fl > 0.02) {
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha('#fff2cf', Math.min(0.8, fl)); rr(c, -55, -160, 110, 135, 7); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
  };
  chamber.path = function (c) { u.rr(c, -65, -178, 130, 178, 9); };
  A.item.chamber = chamber;

  /* ---- Schmelzofen ---------------------------------------------------------------------- */
  function archPath(c, x0, x1, yb, yt, inset) {
    var r = (x1 - x0) / 2 - inset, cx = (x0 + x1) / 2;
    c.beginPath();
    c.moveTo(x0 + inset, yb); c.lineTo(x0 + inset, yt + r);
    c.arc(cx, yt + r, r, Math.PI, 0, false);
    c.lineTo(x1 - inset, yb); c.closePath();
  }
  function furnace(c, it, t) {
    var gl = it._glow || 0;
    feet(c, -62, 62);
    // Gehäuse aus Schamottsteinen
    box(c, -70, -106, 140, 104, 10, vgrad(c, -106, -2, '#8c5a40', '#5a3626', '#74472f'));
    c.strokeStyle = 'rgba(30,12,4,0.28)'; c.lineWidth = 1;
    for (var row = 0; row < 6; row++) {
      var y = -92 + row * 15;
      c.beginPath(); c.moveTo(-68, y); c.lineTo(68, y); c.stroke();
      for (var x = -70 + (row % 2 ? 12 : 26); x < 68; x += 28) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 15); c.stroke(); }
    }
    c.fillStyle = 'rgba(255,220,180,0.12)'; rr(c, -67, -105, 134, 4, 2); c.fill();
    // Abzug
    box(c, -16, -114, 32, 10, 3, vgrad(c, -114, -104, '#59666e', '#2a353b'));
    // Brennraum
    archPath(c, -54, 54, -24, -92, 0);
    c.fillStyle = '#2a140c'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
    archPath(c, -54, 54, -24, -92, 4);
    var g = c.createRadialGradient(0, -34, 4, 0, -44, 62);
    g.addColorStop(0, u.mix('#3a1c10', '#ffe08a', gl)); g.addColorStop(0.5, u.mix('#2c150c', '#ff8a2a', gl)); g.addColorStop(1, u.mix('#1c0d08', '#a8320f', gl));
    c.fillStyle = g; c.fill();
    if (gl > 0.05) {
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha('#ffb04a', 0.1 * gl * (0.85 + 0.15 * Math.sin(t * 6)));
      c.beginPath(); c.ellipse(0, -50, 78, 62, 0, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    // Bodenplatte im Ofen
    c.fillStyle = u.mix('#4a3327', '#c9642c', gl * 0.7); rr(c, -50, -27, 100, 4, 1.5); c.fill();
    // Schalter und Temperaturanzeige rechts
    box(c, 57.5, -24, 11, 18, 3, '#2a353b');
    c.save(); c.translate(63, -15); c.rotate(it.on ? -0.5 : 0.5);
    box(c, -2.2, -8, 4.4, 10, 2, it.on ? '#ffb627' : '#c9d0d4');
    c.restore();
    c.fillStyle = '#f1ede4'; c.beginPath(); c.arc(60, -92, 7.5, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke();
    var a = Math.PI * (1.1 + 0.8 * gl);
    c.strokeStyle = '#c0392b'; c.lineWidth = 1.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(60, -92); c.lineTo(60 + Math.cos(a) * 5.4, -92 + Math.sin(a) * 5.4); c.stroke();
    led(c, -60, -92, !!it.on);
  }
  furnace.front = function (c, it) {
    var gl = it._glow || 0;
    // Schwelle vor der Schale und Glutschein über allem im Ofen
    box(c, -58, -26, 116, 7, 3, vgrad(c, -26, -19, '#6b4634', '#3d241a'));
    if (gl > 0.05) {
      c.save();
      archPath(c, -54, 54, -24, -92, 4); c.clip();
      c.globalCompositeOperation = 'lighter';
      var g = c.createLinearGradient(0, -24, 0, -92);
      g.addColorStop(0, u.alpha('#ff7a1f', 0.32 * gl)); g.addColorStop(1, u.alpha('#ffb04a', 0.06 * gl));
      c.fillStyle = g; c.fillRect(-54, -92, 108, 68);
      c.restore();
      c.globalCompositeOperation = 'source-over';
    }
  };
  furnace.path = function (c) { u.rr(c, -72, -116, 144, 116, 10); };
  A.item.furnace = furnace;
})(window.G = window.G || {});
