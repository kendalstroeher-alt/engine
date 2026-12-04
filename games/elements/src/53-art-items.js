/* ============================================================================
 * 5c. GEGENSTÄNDE ZEICHNEN · Vorräte, Proben, Werkzeuge, Geräte, Einbauten
 *
 *    Jede Zeichenfunktion steht im Verzeichnis G.art.item[<Typ oder Art>]:
 *      function draw(ctx, item, t, env)   – lokale Koordinaten, Ursprung in
 *      der Standmitte, y nach oben negativ. Optional draw.path(ctx, item, def)
 *      für den Auswahl-Schein. Neue Geräte tragen sich einfach hier ein:
 *      G.art.item.heizplatte = function (ctx, item, t) { … }.
 *    Alles hat eine Kontur und mindestens drei Töne (Licht, Mitte, Schatten).
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, TAU = Math.PI * 2;
  var A = G.art = G.art || {};
  A.item = A.item || {};
  var INK = '#1d2b3a', OUT = 'rgba(16,24,30,0.85)';

  /* ---- Helfer -------------------------------------------------------------------- */
  var fitCache = {};
  /** Nach dem Laden der Schriften: Textmaße neu bestimmen. */
  A.fontsChanged = function () { fitCache = {}; };
  /** Schriftgröße, mit der `text` in maxW passt (zwischengespeichert). */
  function fit(c, text, weight, family, size, maxW, min) {
    var key = text + '|' + weight + '|' + size + '|' + maxW + '|' + family.length, s = fitCache[key];
    if (s && s.n > 40) return s.v;                 // nach dem Laden der Schriften erneut messen
    c.font = weight + ' ' + size + 'px ' + family;
    var w = c.measureText(text).width, v = w > maxW ? Math.max(min, size * maxW / w) : size;
    fitCache[key] = { v: v, n: s ? s.n + 1 : 1 };
    return v;
  }
  /** Kreppband-Etikett mit Handschrift. */
  function tape(c, x, y, w, h, text, rot, small) {
    c.save(); c.translate(x, y); c.rotate(rot || 0);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(-w / 2 + 0.8, -h / 2 + 1.4, w, h);
    c.fillStyle = '#efe2b4';
    c.beginPath(); c.moveTo(-w / 2, -h / 2);
    c.lineTo(w / 2, -h / 2); c.lineTo(w / 2 - 1.4, -h / 4); c.lineTo(w / 2, 0); c.lineTo(w / 2 - 1.2, h / 4); c.lineTo(w / 2, h / 2);
    c.lineTo(-w / 2, h / 2); c.lineTo(-w / 2 + 1.3, h / 4); c.lineTo(-w / 2, 0); c.lineTo(-w / 2 + 1.5, -h / 4); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(-w / 2 + 1.5, -h / 2, w - 3, 1.4);
    c.fillStyle = 'rgba(140,110,40,0.22)'; c.fillRect(-w / 2 + 1.5, h / 2 - 2.2, w - 3, 2.2);
    if (text) {
      var fs = fit(c, text, small ? '700' : '700', G.FONTS.hand, small ? 11 : 15, w - 6, 7.5);
      c.font = '700 ' + fs.toFixed(1) + 'px ' + G.FONTS.hand;
      c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, 0, 0.8, w - 3);
    }
    c.restore();
  }
  A.tape = tape;
  function lin(c, x0, y0, x1, y1, stops) {
    var g = c.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }
  A.lin = lin;
  var bodyDefs = {};
  /** Typgeometrie mit niedrigerem Glaskörper (Platz für Verschluss, Düse, Stopfen). */
  function bodyDef(d, h) {
    var key = (d.id || '') + ':' + (d.variant || '') + ':' + h, b = bodyDefs[key];
    if (!b) { b = bodyDefs[key] = Object.create(d); b.h = h; }
    return b;
  }

  /* ---- Vorratsbehälter ------------------------------------------------------------ */
  function subName(item) { var s = G.SUB[item.sub]; return s ? s.name : String(item.sub || ''); }
  function drawWash(c, item, d, t) {
    var b = bodyDef(d, 80);
    // Steigrohr im Inneren
    c.strokeStyle = 'rgba(235,245,250,0.35)'; c.lineWidth = 2.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0.5, -78); c.lineTo(3, -9); c.stroke();
    A.glassBody(c, item, b, t, { style: 'plastic', rim: false, ticks: false });
    // Schraubkappe
    c.fillStyle = lin(c, -11, 0, 11, 0, [0, '#ff8a70', 0.45, '#e04a35', 1, '#8f2416']);
    u.rr(c, -11, -89, 22, 11, 3); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1; u.rr(c, -11, -89, 22, 11, 3); c.stroke();
    c.strokeStyle = 'rgba(90,20,10,0.55)'; c.lineWidth = 0.8;
    for (var i = -7; i <= 7; i += 3.5) { c.beginPath(); c.moveTo(i, -87); c.lineTo(i, -80); c.stroke(); }
    // Spritzrohr: steigt auf, knickt ab, zeigt nach links unten
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = OUT; c.lineWidth = 4.6;
    c.beginPath(); c.moveTo(0, -89); c.lineTo(0, -94); c.quadraticCurveTo(-1, -100, -9, -99); c.lineTo(-27, -93); c.stroke();
    c.strokeStyle = '#eef6fa'; c.lineWidth = 2.8; c.stroke();
    c.strokeStyle = 'rgba(120,160,180,0.7)'; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(1, -90); c.lineTo(1, -94); c.quadraticCurveTo(0, -98.6, -8.6, -97.8); c.lineTo(-26, -92); c.stroke();
    tape(c, 0, -38, 44, 17, subName(item), -0.035);
  }
  function drawJar(c, item, d, t) {
    A.glassBody(c, item, d, t, { style: 'glass', ticks: false });
    var rx = A.shape(d).topRx;
    c.strokeStyle = 'rgba(214,240,252,0.6)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-rx + 0.6, -d.h + 6); c.lineTo(rx - 0.6, -d.h + 6); c.stroke();
    tape(c, 0, -d.h * 0.42, d.w - 10, 18, subName(item), 0.03);
  }
  function drawBottle(c, item, d, t) {
    A.glassBody(c, item, d, t, { style: 'glass', ticks: false, tint: [150, 105, 40, 0.10] });
    var rx = A.shape(d).topRx;
    c.fillStyle = 'rgba(214,240,252,0.28)'; c.strokeStyle = 'rgba(214,240,252,0.85)'; c.lineWidth = 1.1;
    u.rr(c, -rx - 1.6, -d.h - 0.5, rx * 2 + 3.2, 5.5, 2); c.fill(); c.stroke();
    tape(c, 0, -d.h * 0.34, d.w - 8, 18, subName(item), -0.03);
  }
  function drawGasBottle(c, item, d, t) {
    var hw = d.w / 2 - 3, s = G.SUB[item.sub], p = u.parseColor(s && s.color ? s.color : '#9fb4c0');
    var band = p[3] > 0.12 ? u.css(p[0], p[1], p[2], 1) : '#7fa6b8';
    // Stahlflasche: Schulter, Körper, Fußring
    c.beginPath();
    c.moveTo(-hw, -3); c.lineTo(-hw, -72); c.quadraticCurveTo(-hw, -86, -6, -88); c.lineTo(6, -88); c.quadraticCurveTo(hw, -86, hw, -72); c.lineTo(hw, -3); c.quadraticCurveTo(hw, 0, hw - 3, 0); c.lineTo(-hw + 3, 0); c.quadraticCurveTo(-hw, 0, -hw, -3); c.closePath();
    c.fillStyle = lin(c, -hw, 0, hw, 0, [0, '#8fa3ad', 0.22, '#dfe9ee', 0.5, '#9fb0b9', 1, '#4f5f68']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke();
    c.save(); c.clip();
    c.fillStyle = band; c.globalAlpha = 0.9; c.fillRect(-hw, -90, hw * 2, 17); c.globalAlpha = 1;
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(-hw + 4, -90, 4, 90);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(-hw, -6, hw * 2, 6);
    c.restore();
    // Ventil aus Messing
    c.fillStyle = lin(c, -6, 0, 6, 0, [0, '#f5d58a', 0.5, '#c9973e', 1, '#7c5417']);
    u.rr(c, -5, -96, 10, 9, 2); c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    u.rr(c, -9, -100, 18, 5, 2.2); c.fill(); c.stroke();
    tape(c, 0, -44, d.w - 4, 16, subName(item), 0.04, true);
    void t;
  }
  A.item.stock = function (c, item, t) {
    var d = G.geo.def(item), v = d.variant;
    if (v === 'wash') drawWash(c, item, d, t);
    else if (v === 'bottle') drawBottle(c, item, d, t);
    else if (v === 'gas') drawGasBottle(c, item, d, t);
    else drawJar(c, item, d, t);
  };
  A.item.stock.path = function (c, item, d) {
    if (d.variant === 'gas') u.rr(c, -d.w / 2 + 3, -d.h, d.w - 6, d.h, 9);
    else if (d.variant === 'wash') { A.outerPath(c, bodyDef(d, 80)); c.moveTo(-11, -89); c.lineTo(11, -89); c.lineTo(11, -78); c.lineTo(-11, -78); c.closePath(); }
    else A.outerPath(c, d);
  };

  /* ---- Elementproben -------------------------------------------------------------- */
  function trefoil(c, x, y, r) {
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = '#1c1a10'; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = '#1c1a10';
    for (var i = 0; i < 3; i++) {
      var a = -Math.PI / 2 + i * TAU / 3;
      c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 0.8, a - 0.52, a + 0.52); c.closePath(); c.fill();
    }
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(x, y, r * 0.26, 0, TAU); c.fill();
    c.fillStyle = '#1c1a10'; c.beginPath(); c.arc(x, y, r * 0.14, 0, TAU); c.fill();
  }
  function cork(c, y0, y1, r) {
    c.fillStyle = lin(c, -r, 0, r, 0, [0, '#e2b77e', 0.4, '#c18d52', 1, '#7d5326']);
    c.beginPath(); c.moveTo(-r - 1.2, y0); c.lineTo(r + 1.2, y0); c.lineTo(r - 0.6, y1); c.lineTo(-r + 0.6, y1); c.closePath(); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1; c.stroke();
    c.fillStyle = 'rgba(90,50,15,0.5)'; c.fillRect(-r * 0.4, y0 + 2.5, 1.5, 1.5); c.fillRect(r * 0.3, y0 + 5, 1.4, 1.4);
    c.fillStyle = 'rgba(255,240,210,0.5)'; c.fillRect(-r + 0.5, y0 + 0.6, r * 2 - 1, 1.1);
  }
  A.item.sample = function (c, item, t) {
    var d = G.geo.def(item), el = G.SUB[item.el] && G.SUB[item.el].el, gas = d.variant === 'gasflask';
    var b = bodyDef(d, gas ? 56 : 52), opts = { style: 'glass', rim: false, ticks: false };
    if (gas && el && el.look) {
      var p = u.parseColor(el.look.color || '#00000000');
      if (p[3] > 0.02) opts.tint = [p[0], p[1], p[2], Math.min(0.5, p[3] * 0.9)];
    }
    A.glassBody(c, item, b, t, opts);
    if (el && el.virtualModel) {                               // „Modell“: holografischer Schimmer
      c.save(); c.beginPath(); A.outerPath(c, b); c.clip();
      c.globalCompositeOperation = 'lighter';
      var cols = ['rgba(90,230,255,0.22)', 'rgba(255,110,230,0.18)', 'rgba(255,240,120,0.16)'], k;
      for (k = 0; k < 3; k++) {
        var off = ((t * (G.reducedMotion ? 4 : 16) + k * 26) % 78) - 39;
        c.fillStyle = cols[k];
        c.beginPath(); c.moveTo(-30 + off, 4); c.lineTo(-18 + off, 4); c.lineTo(8 + off, -64); c.lineTo(-4 + off, -64); c.closePath(); c.fill();
      }
      c.restore();
    }
    var nr = A.shape(b).topRx;
    cork(c, -d.h, -d.h + (gas ? 11 : 12), nr - 1.2);
    // Schildchen mit Symbol
    var ty = gas ? -24 : -23, tw = gas ? 24 : 25;
    tape(c, 0, ty, tw, 14, '', -0.04);
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 11px ' + G.FONTS.display;
    c.fillText(String(item.el || '?'), 0, ty + 0.6);
    if (el && el.virtualModel) {
      c.fillStyle = 'rgba(16,30,44,0.85)'; u.rr(c, -14, ty + 8.5, 28, 9, 3); c.fill();
      c.fillStyle = '#9ff3ff'; c.font = '700 6.6px ' + G.FONTS.display;
      c.fillText('Modell', 0, ty + 13.3);
    }
    if (el && el.radioactive) trefoil(c, gas ? 13 : 9.5, -8, 5.6);
  };
  A.item.sample.path = function (c, item, d) {
    var gas = d.variant === 'gasflask', b = bodyDef(d, gas ? 56 : 52), r = A.shape(b).topRx;
    A.outerPath(c, b); c.moveTo(-r, -d.h); c.lineTo(r, -d.h); c.lineTo(r, -d.h + 10); c.lineTo(-r, -d.h + 10); c.closePath();
  };

  /* ---- Werkzeuge (Ursprung = untere Spitze) ------------------------------------------ */
  A.item.rod = function (c, a) {
    var L = (G.ITEM_TYPES.rod && G.ITEM_TYPES.rod.h) || 128;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(6,22,30,0.45)'; c.lineWidth = 6.6; c.beginPath(); c.moveTo(0, -2.5); c.lineTo(0, -L + 2.5); c.stroke();
    c.strokeStyle = 'rgba(190,228,246,0.62)'; c.lineWidth = 5; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1.2, -5); c.lineTo(-1.2, -L + 6); c.stroke();
    c.strokeStyle = 'rgba(120,180,205,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(1.6, -5); c.lineTo(1.6, -L + 6); c.stroke();
    if (G.state && G.state.owned && G.state.owned.upgrades && G.state.owned.upgrades.rod2) {      // Rührflügel
      c.fillStyle = 'rgba(200,235,250,0.55)'; c.strokeStyle = 'rgba(230,246,255,0.9)'; c.lineWidth = 1;
      c.beginPath(); c.ellipse(-5.5, -6, 5.5, 3, 0.3, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(5.5, -6, 5.5, 3, -0.3, 0, TAU); c.fill(); c.stroke();
    }
    void a;
  };
  A.item.spoon = function (c, a) {
    var L = (G.ITEM_TYPES.spoon && G.ITEM_TYPES.spoon.h) || 106, load = G.chem.fill(a);
    // Stiel
    c.beginPath(); c.moveTo(-1.8, -12); c.lineTo(-2.6, -L + 4); c.quadraticCurveTo(0, -L - 1, 2.6, -L + 4); c.lineTo(1.8, -12); c.closePath();
    c.fillStyle = lin(c, -3, 0, 3, 0, [0, '#f4f8fa', 0.45, '#b7c3cb', 1, '#66747e']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1; c.stroke();
    c.fillStyle = 'rgba(30,40,48,0.6)'; c.beginPath(); c.arc(0, -L + 8, 1.2, 0, TAU); c.fill();
    // Laffe
    c.beginPath(); c.ellipse(0, -7.5, 8.5, 8, 0, 0, TAU);
    c.fillStyle = lin(c, -8, -14, 8, 0, [0, '#f7fafc', 0.5, '#b4c0c8', 1, '#5f6d77']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.1; c.stroke();
    c.beginPath(); c.ellipse(0.4, -7, 6, 5.6, 0, 0, TAU); c.fillStyle = 'rgba(70,84,94,0.45)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -7.5, 6.8, 6.3, 0, Math.PI * 1.05, Math.PI * 1.55); c.stroke();
    if (load >= 0.01) {                                         // Häufchen auf dem Löffel
      var col = a.loadColor || '#e8ecf2', k = Math.min(1, load / 5);
      c.fillStyle = col;
      c.beginPath(); c.moveTo(-6.4, -6.5); c.quadraticCurveTo(0, -11 - 8 * k, 6.4, -6.5); c.quadraticCurveTo(0, -3.6, -6.4, -6.5); c.fill();
      c.strokeStyle = u.darken(col, 0.35); c.lineWidth = 0.8; c.stroke();
      c.fillStyle = u.lighten(col, 0.5);
      for (var i = 0; i < 5; i++) c.fillRect(-4 + i * 2, -8.4 - (i % 2) * 2.2 * k - 1.5 * k, 1.3, 1.3);
    }
  };

  /* ---- Magnetrührer ------------------------------------------------------------------ */
  A.item.stirrer = function (c, m, t) {
    var on = !!m.on, rpm = m._rpm || 0;
    c.lineJoin = 'round';
    // Füße
    c.fillStyle = '#1b1f22'; u.rr(c, -44, -4, 14, 4.6, 2); c.fill(); u.rr(c, 30, -4, 14, 4.6, 2); c.fill();
    // Gehäuse (emailliert)
    c.beginPath(); c.moveTo(-52, -6); c.quadraticCurveTo(-54, -6, -53.4, -9); c.lineTo(-50, -27); c.quadraticCurveTo(-49.4, -30, -46, -30);
    c.lineTo(46, -30); c.quadraticCurveTo(49.4, -30, 50, -27); c.lineTo(53.4, -9); c.quadraticCurveTo(54, -6, 52, -6); c.closePath();
    c.fillStyle = lin(c, 0, -30, 0, -4, [0, '#f1ead8', 0.5, '#d9d0b8', 1, '#9a917a']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(-46, -28.4, 92, 1.3);
    c.fillStyle = '#2f7f73'; c.fillRect(-52.6, -10.5, 105.2, 2.4);                      // Zierstreifen
    // Heiz-/Stellplatte
    c.fillStyle = lin(c, 0, -37, 0, -30, [0, '#fbfdfd', 0.55, '#cfd8dc', 1, '#7d8a90']);
    u.rr(c, -48, -36.5, 96, 6.5, 2.6); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.1; c.stroke();
    c.strokeStyle = 'rgba(90,105,112,0.5)'; c.lineWidth = 0.8;
    c.beginPath(); c.ellipse(0, -33.4, 30, 1.5, 0, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(-44, -35.6, 88, 1);
    // Lüftungsschlitze
    c.strokeStyle = 'rgba(40,36,28,0.7)'; c.lineWidth = 1.5; c.lineCap = 'round';
    for (var i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-42 + i * 6, -24); c.lineTo(-43.5 + i * 6, -14); c.stroke(); }
    // Kontrolllampe
    if (on) {
      c.globalCompositeOperation = 'lighter';
      var g = c.createRadialGradient(8, -19, 0, 8, -19, 12);
      g.addColorStop(0, 'rgba(87,214,164,0.75)'); g.addColorStop(1, 'rgba(87,214,164,0)');
      c.fillStyle = g; c.fillRect(-4, -31, 24, 24);
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = on ? '#8dffd0' : '#27463c'; c.beginPath(); c.arc(8, -19, 3, 0, TAU); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(7.2, -19.9, 0.9, 0, TAU); c.fill();
    // Drehknopf mit Skala
    c.strokeStyle = 'rgba(40,36,28,0.75)'; c.lineWidth = 0.9;
    for (i = 0; i < 6; i++) { var a = Math.PI * (0.85 + i * 0.26); c.beginPath(); c.moveTo(31 + Math.cos(a) * 10.5, -18 + Math.sin(a) * 10.5); c.lineTo(31 + Math.cos(a) * 12.5, -18 + Math.sin(a) * 12.5); c.stroke(); }
    c.fillStyle = lin(c, 23, -26, 39, -10, [0, '#5b6369', 0.5, '#2b3034', 1, '#101315']);
    c.beginPath(); c.arc(31, -18, 8.2, 0, TAU); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1; c.stroke();
    var ka = Math.PI * (0.85 + 1.3 * rpm) + (on ? Math.sin(t * 40) * 0.01 : 0);
    c.strokeStyle = '#ffd98a'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(31, -18); c.lineTo(31 + Math.cos(ka) * 6.6, -18 + Math.sin(ka) * 6.6); c.stroke();
    c.fillStyle = lin(c, 28, -21, 34, -15, [0, '#f7dc96', 1, '#9a6c1e']); c.beginPath(); c.arc(31, -18, 2.6, 0, TAU); c.fill();
  };
  A.item.stirrer.path = function (c) { u.rr(c, -53, -37, 106, 36, 6); };

  /* ---- Verkaufskiste auf dem Rollwagen ---------------------------------------------------- */
  function wheel(c, x, y, r, ang) {
    c.fillStyle = '#15191c'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(160,180,190,0.35)'; c.lineWidth = 0.9; c.beginPath(); c.arc(x, y, r - 0.6, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
    c.fillStyle = lin(c, x - r, y - r, x + r, y + r, [0, '#f1d28a', 0.5, '#b98634', 1, '#6b4612']);
    c.beginPath(); c.arc(x, y, r * 0.58, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(50,30,5,0.8)'; c.lineWidth = 1;
    for (var i = 0; i < 3; i++) { var a = ang + i * Math.PI / 3; c.beginPath(); c.moveTo(x - Math.cos(a) * r * 0.55, y - Math.sin(a) * r * 0.55); c.lineTo(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55); c.stroke(); }
    c.fillStyle = '#2a1c08'; c.beginPath(); c.arc(x, y, 1.4, 0, TAU); c.fill();
  }
  A.item.crate = function (c, f, t) {
    var hot = f.hot || 0, soft = f.soft || 0, lid = f.lid || 0, i;
    c.lineJoin = 'round';
    c.fillStyle = 'rgba(0,0,0,0.38)'; c.beginPath(); c.ellipse(0, 1, 52, 5, 0, 0, TAU); c.fill();
    if (hot > 0.02 || soft > 0.02) {                           // Leuchten: „hier kannst du verkaufen“
      var p = 0.6 + 0.4 * Math.sin(t * 5), aa = Math.max(hot, soft * 0.4 * p);
      c.globalCompositeOperation = 'lighter';
      var g = c.createRadialGradient(0, -40, 10, 0, -40, 86);
      g.addColorStop(0, 'rgba(255,182,39,' + (0.42 * aa).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,182,39,0)');
      c.fillStyle = g; c.fillRect(-90, -130, 180, 150);
      c.globalCompositeOperation = 'source-over';
    }
    // Wagen
    wheel(c, -30, -7, 7, f.roll || 0); wheel(c, 30, -7, 7, (f.roll || 0) + 0.7);
    c.fillStyle = lin(c, 0, -18, 0, -11, [0, '#8a5a30', 0.5, '#6d4522', 1, '#452a10']);
    u.rr(c, -48, -18.5, 96, 8, 2); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.1; c.stroke();
    c.fillStyle = '#2b3338'; c.fillRect(-49, -18.5, 7, 8); c.fillRect(42, -18.5, 7, 8);
    c.fillStyle = 'rgba(190,210,220,0.5)'; c.fillRect(-49, -18.5, 7, 1.2); c.fillRect(42, -18.5, 7, 1.2);
    // Deckel (hinten angeschlagen) und offenes Inneres
    if (lid > 0.03) {
      c.fillStyle = '#1a0f06'; c.beginPath(); c.moveTo(-41, -62); c.lineTo(41, -62); c.lineTo(37, -66 - 3 * lid); c.lineTo(-37, -66 - 3 * lid); c.closePath(); c.fill();
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = 'rgba(255,190,60,' + (0.5 * lid).toFixed(3) + ')'; c.beginPath(); c.ellipse(0, -63, 32, 5 + 5 * lid, 0, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    c.save(); c.translate(43, -62); c.rotate(-lid * 1.05);
    c.fillStyle = lin(c, 0, -8, 0, 0, [0, '#e2b47c', 0.5, '#c08e58', 1, '#8a5f33']);
    u.rr(c, -88, -7, 90, 7.5, 2); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.1; c.stroke();
    c.fillStyle = 'rgba(255,240,205,0.55)'; c.fillRect(-86, -6.2, 86, 1.1);
    c.fillStyle = 'rgba(60,35,10,0.5)'; c.fillRect(-58, -7, 1.2, 7.5); c.fillRect(-29, -7, 1.2, 7.5);
    c.restore();
    // Kiste: Latten und Eckpfosten
    for (i = 0; i < 4; i++) {
      var y = -62 + i * 11;
      c.fillStyle = lin(c, 0, y, 0, y + 10, [0, i % 2 ? '#d0a066' : '#d9aa70', 0.55, '#b8854b', 1, '#8d5f2f']);
      u.rr(c, -42, y, 84, 10, 1.6); c.fill();
      c.strokeStyle = 'rgba(40,22,8,0.75)'; c.lineWidth = 0.9; c.stroke();
      c.fillStyle = 'rgba(255,238,200,0.4)'; c.fillRect(-40, y + 0.9, 80, 1);
      c.fillStyle = 'rgba(70,40,14,0.25)'; c.fillRect(-30 + i * 9, y + 4, 22, 0.8); c.fillRect(8 - i * 5, y + 6.5, 18, 0.8);
    }
    c.fillStyle = lin(c, 0, 0, 10, 0, [0, '#b07a42', 1, '#7d5226']);
    c.save(); c.translate(-44, 0); u.rr(c, 0, -63, 9, 45.5, 1.6); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1; c.stroke(); c.restore();
    c.save(); c.translate(35, 0); u.rr(c, 0, -63, 9, 45.5, 1.6); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1; c.stroke(); c.restore();
    c.fillStyle = '#2b3338';
    for (i = 0; i < 2; i++) { c.beginPath(); c.arc(-39.5, -58 + i * 36, 1.3, 0, TAU); c.fill(); c.beginPath(); c.arc(39.5, -58 + i * 36, 1.3, 0, TAU); c.fill(); }
    // Schablonenschrift und Münz-Stempel
    c.save(); c.translate(3, -40); c.rotate(-0.02);
    c.fillStyle = 'rgba(50,26,8,0.82)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 11px ' + G.FONTS.display;
    c.fillText('VERKAUF', 4, 0.5);
    c.restore();
    c.fillStyle = lin(c, -32, -48, -20, -32, [0, '#ffe08a', 0.5, '#ffb627', 1, '#c97800']);
    c.beginPath(); c.arc(-26, -40, 7.2, 0, TAU); c.fill(); c.strokeStyle = 'rgba(80,40,0,0.85)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#5a3200'; c.font = '700 9.5px ' + G.FONTS.display; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('€', -26, -39.4);
    if (hot > 0.05) {
      c.strokeStyle = 'rgba(255,214,110,' + hot.toFixed(3) + ')'; c.lineWidth = 2.6;
      u.rr(c, -47, -72, 94, 62, 6); c.stroke();
    }
  };
  A.item.crate.path = function (c) { u.rr(c, -49, -70, 98, 70, 6); };

  /* ---- Ausguss ------------------------------------------------------------------------------ */
  A.item.bin = function (c, f, t) {
    var hot = f.hot || 0, soft = f.soft || 0;
    c.lineJoin = 'round';
    c.fillStyle = 'rgba(0,0,0,0.38)'; c.beginPath(); c.ellipse(0, 1, 34, 4.5, 0, 0, TAU); c.fill();
    if (hot > 0.02 || soft > 0.02) {
      var p = 0.6 + 0.4 * Math.sin(t * 5 + 1), aa = Math.max(hot, soft * 0.3 * p);
      c.globalCompositeOperation = 'lighter';
      var g = c.createRadialGradient(0, -44, 8, 0, -44, 74);
      g.addColorStop(0, 'rgba(140,220,255,' + (0.4 * aa).toFixed(3) + ')'); g.addColorStop(1, 'rgba(140,220,255,0)');
      c.fillStyle = g; c.fillRect(-80, -120, 160, 140);
      c.globalCompositeOperation = 'source-over';
    }
    // Eimer (emailliert)
    c.beginPath(); c.moveTo(-31, -66); c.lineTo(31, -66); c.lineTo(25, -3); c.quadraticCurveTo(24.6, 0, 21, 0); c.lineTo(-21, 0); c.quadraticCurveTo(-24.6, 0, -25, -3); c.closePath();
    c.fillStyle = lin(c, -31, 0, 31, 0, [0, '#c9d6db', 0.25, '#f3f8f9', 0.6, '#b3c1c7', 1, '#5f6f77']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = 'rgba(40,60,70,0.35)'; c.fillRect(-25, -8, 50, 2);
    // Trichterbecken oben
    c.beginPath(); c.moveTo(-37, -76); c.lineTo(37, -76); c.lineTo(31, -64); c.lineTo(-31, -64); c.closePath();
    c.fillStyle = lin(c, -37, 0, 37, 0, [0, '#dfe9ec', 0.3, '#ffffff', 0.65, '#bccace', 1, '#687880']); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#0d1b21'; c.beginPath(); c.ellipse(0, -76, 35.5, 5.2, 0, 0, TAU); c.fill();
    c.strokeStyle = '#24566b'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, -76, 36, 5.6, 0, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -76, 36, 5.6, 0, Math.PI * 0.6, Math.PI * 0.95); c.stroke();
    c.fillStyle = 'rgba(120,200,235,0.28)'; c.beginPath(); c.ellipse(0, -74.6, 24, 2.6, 0, 0, TAU); c.fill();
    // Henkel
    c.strokeStyle = '#3a474e'; c.lineWidth = 2; c.beginPath(); c.moveTo(-30, -60); c.quadraticCurveTo(0, -30 + Math.sin(t * 1.3) * 0.6, 30, -60); c.stroke();
    c.strokeStyle = 'rgba(210,225,232,0.5)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(-29, -60.6); c.quadraticCurveTo(0, -31, 29, -60.6); c.stroke();
    // Emailleschild
    c.save(); c.translate(0, -24); c.rotate(0.015);
    c.fillStyle = '#f7f9f7'; u.rr(c, -22, -8, 44, 15, 3); c.fill();
    c.strokeStyle = '#24566b'; c.lineWidth = 1.3; u.rr(c, -22, -8, 44, 15, 3); c.stroke();
    c.fillStyle = '#1f4c60'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 ' + fit(c, 'AUSGUSS', '700', G.FONTS.display, 9, 38, 6).toFixed(1) + 'px ' + G.FONTS.display;
    c.fillText('AUSGUSS', 0, 0);
    c.restore();
    if (hot > 0.05) { c.strokeStyle = 'rgba(190,235,255,' + hot.toFixed(3) + ')'; c.lineWidth = 2.6; u.rr(c, -40, -84, 80, 86, 8); c.stroke(); }
  };
  A.item.bin.path = function (c) { u.rr(c, -38, -80, 76, 80, 8); };

  /* ---- Ersatz für Geräte ohne eigene Zeichnung -------------------------------------------- */
  A.item._fallback = function (c, item) {
    var d = G.geo.def(item) || { w: 60, h: 40 }, w = d.w || 60, h = d.h || 40;
    c.fillStyle = lin(c, 0, -h, 0, 0, [0, '#e7e0cc', 0.5, '#c9c0a6', 1, '#8d846c']);
    u.rr(c, -w / 2, -h, w, h, 7); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(-w / 2 + 5, -h + 2, w - 10, 1.4);
    c.fillStyle = '#2f7f73'; c.fillRect(-w / 2 + 1, -8, w - 2, 2.4);
    var name = (G.ITEM_TYPES[item.type] && G.ITEM_TYPES[item.type].name) || '';
    if (name) {
      c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 ' + fit(c, name, '700', G.FONTS.display, 10, w - 10, 6).toFixed(1) + 'px ' + G.FONTS.display;
      c.fillText(name, 0, -h / 2 - 2);
    }
  };
  A.item.machine = A.item._fallback;
})(window.G = window.G || {});
