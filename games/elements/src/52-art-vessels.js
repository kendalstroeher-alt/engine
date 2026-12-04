/* ============================================================================
 * 5b. GEFÄSSE ZEICHNEN · Glas, Flüssigkeit, Bodensatz – aus dem Profil des Typs
 *
 *    G.art.vessel(ctx, item, t) zeichnet jedes Gefäß allgemein:
 *      Rückwand → Bodensatz (Körner in Stofffarbe) → Flüssigkeit (bleibt auch
 *      im geneigten Glas waagerecht, schwappt, bildet beim Rühren einen
 *      Trichter) → Blasen/Schaum/Glühen laufender Vorgänge → Glas vorn mit
 *      Lichtkante, zwei Glanzstreifen, Rand und Skala.
 *    Gezeichnet wird ausschließlich der gespeicherte Inhalt (G.chem.parts) –
 *    die Anzeige kann nie voller sein als das Gefäß.
 *    G.art.glassBody(ctx, item, def, t, opts) ist derselbe Kern für
 *    Vorratsbehälter und Proben (53-art-items.js).
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, kit = G.itemKit, TAU = Math.PI * 2;
  var A = G.art = G.art || {};
  A.item = A.item || {};

  /* ---- Formen aus dem Profil ---------------------------------------------------- */
  function shape(d) {
    if (Object.prototype.hasOwnProperty.call(d, '_shape')) return d._shape;   // eigene Form – abgeleitete Maße erben sie nicht
    var I = G.geo.interior(d), R = I.right, n = R.length, wall = Math.max(2, (d.w - d.innerW) / 2), k = d.h / d.innerH, out = [], inn = [], i;
    for (i = n - 1; i >= 0; i--) { out.push([-(R[i][0] + wall), (R[i][1] - d.innerBottom) * k]); inn.push([-R[i][0], R[i][1]]); }
    for (i = 0; i < n; i++) { out.push([R[i][0] + wall, (R[i][1] - d.innerBottom) * k]); inn.push([R[i][0], R[i][1]]); }
    var s = { out: out, inn: inn, topRx: R[n - 1][0] + wall, innRx: R[n - 1][0], innTop: R[n - 1][1], wall: wall };
    try { Object.defineProperty(d, '_shape', { value: s, enumerable: false, writable: true }); } catch (e) { d._shape = s; }
    return s;
  }
  /** Linienzug mit weich gerundeten Ecken. */
  function trace(c, pts, r, move) {
    var n = pts.length, i;
    if (move) c.moveTo(pts[0][0], pts[0][1]); else c.lineTo(pts[0][0], pts[0][1]);
    for (i = 1; i < n - 1; i++) {
      var a = pts[i - 1], b = pts[i], e = pts[i + 1];
      var rr = Math.min(r, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.48, Math.hypot(e[0] - b[0], e[1] - b[1]) * 0.48);
      if (rr > 0.5) c.arcTo(b[0], b[1], e[0], e[1], rr); else c.lineTo(b[0], b[1]);
    }
    c.lineTo(pts[n - 1][0], pts[n - 1][1]);
  }
  A.trace = trace;
  A.shape = shape;
  /** Geschlossener Umriss des Gefäßes (für Auswahl-Schein und Füllungen). */
  A.outerPath = function (c, d) { trace(c, shape(d).out, 6, true); c.closePath(); };
  A.innerPath = function (c, d) { trace(c, shape(d).inn, 4.5, true); c.closePath(); };
  function wallX(d, t, inset) {
    var hw = kit.widthAt(d.profile, t) * d.innerW / 2;
    return hw - Math.min(inset, hw * 0.62);
  }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function seedOf(item) {
    var s = String(item.id || 'x'), h = 7;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h) + 1;
  }

  /* ---- Inhalt ------------------------------------------------------------------- */
  function solidLook(item) {
    var c = item.contents || [], best = null, r = 0, g = 0, b = 0, w = 0, i;
    if (G.chem.isInfinite(item)) c = [{ id: item.sub, amount: 1, phase: 'solid' }];
    for (i = 0; i < c.length; i++) {
      if ((c[i].phase !== 'solid' && c[i].phase !== 'crystal') || !(c[i].amount > 0)) continue;
      var s = G.SUB[c[i].id];
      if (!s) continue;
      var p = u.parseColor(s.color);
      r += p[0] * c[i].amount; g += p[1] * c[i].amount; b += p[2] * c[i].amount; w += c[i].amount;
      if (!best || c[i].amount > best.amount) best = { amount: c[i].amount, sub: s, phase: c[i].phase };
    }
    if (!best) return null;
    return { col: [r / w, g / w, b / w, 1], form: best.phase === 'crystal' ? 'crystals' : (best.sub.form || 'powder'), shiny: !!best.sub.shiny || best.sub.form === 'metal' };
  }
  function gasLook(item) {
    var c = item.contents || [], r = 0, g = 0, b = 0, a = 0, w = 0, i;
    for (i = 0; i < c.length; i++) {
      if (c[i].phase !== 'gas' || !(c[i].amount > 0)) continue;
      var s = G.SUB[c[i].id], p = u.parseColor(s ? s.color : '#00000000');
      r += p[0] * c[i].amount; g += p[1] * c[i].amount; b += p[2] * c[i].amount; a += p[3] * c[i].amount; w += c[i].amount;
    }
    return w > 0 ? [r / w, g / w, b / w, a / w, w] : null;
  }
  function grain(c, form, x, y, s, col, lite, dark, rnd) {
    if (form === 'crystals') {
      c.fillStyle = col; c.fillRect(x - s / 2, y - s / 2, s, s);
      c.fillStyle = lite; c.fillRect(x - s / 2, y - s / 2, s, s * 0.34);
      c.fillStyle = dark; c.fillRect(x - s / 2, y + s * 0.2, s, s * 0.3);
    } else if (form === 'metal' || form === 'chunks') {
      var r = s * 1.5;
      c.fillStyle = col;
      c.beginPath(); c.moveTo(x - r, y + r * 0.5); c.lineTo(x - r * 0.6, y - r * 0.6); c.lineTo(x + r * 0.3, y - r * (0.7 + rnd * 0.3)); c.lineTo(x + r, y - r * 0.1); c.lineTo(x + r * 0.7, y + r * 0.6); c.closePath(); c.fill();
      c.fillStyle = lite;
      c.beginPath(); c.moveTo(x - r * 0.6, y - r * 0.6); c.lineTo(x + r * 0.3, y - r * (0.7 + rnd * 0.3)); c.lineTo(x, y); c.closePath(); c.fill();
      c.strokeStyle = dark; c.lineWidth = 0.7;
      c.beginPath(); c.moveTo(x - r, y + r * 0.5); c.lineTo(x - r * 0.6, y - r * 0.6); c.lineTo(x + r * 0.3, y - r * (0.7 + rnd * 0.3)); c.lineTo(x + r, y - r * 0.1); c.lineTo(x + r * 0.7, y + r * 0.6); c.closePath(); c.stroke();
    } else {
      c.fillStyle = rnd < 0.5 ? lite : dark; c.fillRect(x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6);
    }
  }
  function drawContents(c, item, d, t, f, o) {
    var geo = G.geo, rot = item.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot), P = geo.interior(d).poly, i;
    var E = d.w + d.h, B = (d.innerW / 2) * Math.abs(cs) + d.h * Math.abs(sn) + 2, low = -1e9;
    for (i = 0; i < P.length; i++) { var yy = P[i][0] * sn + P[i][1] * cs; if (yy > low) low = yy; }
    var wet = f.wet > 0.004, sed = f.solid > 0.0015, hw = d.innerW / 2, seed = seedOf(item);
    var yTop = geo.levelY(d, f.fill, rot), ySol = sed ? geo.levelY(d, f.solid, rot) : low;
    var vortex = item._vortex || 0, wob = item._wob || 0, slope = Math.tan(u.clamp(item._slosh || 0, -0.4, 0.4));
    var calm = G.reducedMotion ? 0 : 0.35;
    c.save();
    c.beginPath(); A.innerPath(c, d); c.clip();
    c.rotate(-rot);

    // Bodensatz
    var look = sed ? solidLook(item) : null;
    if (look) {
      var col = u.css(look.col), lite = u.lighten(look.col, 0.45), dark = u.darken(look.col, 0.28), dry = !wet;
      var g = c.createLinearGradient(0, ySol - 2, 0, low);
      g.addColorStop(0, u.lighten(look.col, 0.12)); g.addColorStop(1, u.darken(look.col, 0.22));
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-B, low + 4);
      for (i = 0; i <= 14; i++) {
        var sx = -B + (2 * B) * i / 14, mound = dry && Math.abs(rot) < 0.2 ? -2.2 * (1 - Math.pow(sx / (hw + 1), 2)) + 1.1 : 0;
        c.lineTo(sx, ySol + mound + Math.sin(sx * 0.83 + seed) * 0.9 + Math.sin(sx * 2.1 + seed * 1.7) * 0.5);
      }
      c.lineTo(B, low + 4); c.closePath(); c.fill();
      var depth = Math.max(1, low - ySol), big = look.form === 'metal' || look.form === 'chunks';
      var n = Math.round(u.clamp(depth * B * (big ? 0.035 : look.form === 'powder' ? 0.22 : 0.13), 4, big ? 16 : 110));
      for (i = 0; i < n; i++) {
        var gx = (hash(seed + i * 3.1) * 2 - 1) * B, gy = ySol + 1.5 + hash(seed + i * 7.7) * Math.max(0.5, depth - 2);
        grain(c, look.form, gx, gy, big ? 2.6 + hash(i) * 1.6 : look.form === 'powder' ? 1.6 + hash(i) : 2 + hash(i) * 1.5, col, lite, dark, hash(seed + i * 1.3));
      }
      if (look.shiny || look.form === 'crystals') {            // Glitzern
        for (i = 0; i < 3; i++) {
          var tw = Math.sin(t * 2.2 + i * 2.4 + seed);
          if (tw < 0.55) continue;
          var tx = (hash(seed + i * 11.3 + Math.floor(t * 0.5)) * 2 - 1) * B * 0.8, ty = ySol + 2 + hash(seed + i * 5.9) * Math.min(depth, 7);
          c.fillStyle = 'rgba(255,255,255,' + ((tw - 0.55) * 2).toFixed(2) + ')';
          c.fillRect(tx - 2.4, ty - 0.4, 4.8, 0.8); c.fillRect(tx - 0.4, ty - 2.4, 0.8, 4.8);
        }
      }
      if (wet && vortex > 0.08) {                              // aufgewirbelte Körner
        var m = Math.round(Math.min(22, 4 + depth * 2) * vortex), spin = item._spin || 0, span = Math.max(4, ySol - yTop - 4);
        for (i = 0; i < m; i++) {
          var ph = spin * (0.8 + hash(i * 5.3) * 0.6) + i * 2.4, rx = B * (0.25 + 0.6 * hash(seed + i * 2.9));
          grain(c, look.form, Math.sin(ph) * rx, ySol - 3 - hash(seed + i * 9.1) * span * (0.35 + 0.55 * vortex) + Math.cos(ph) * 2, 1.8, col, lite, dark, hash(i));
        }
      }
    }

    // Flüssigkeit
    if (wet) {
      var rgba = G.chem.mixRGBA(item) || [170, 215, 240, 0.4], a = rgba[3];
      var dip = vortex * Math.min(11, Math.max(0, (sed ? ySol : low) - yTop) * 0.45);
      var surf = function (x) {
        return yTop + slope * x + wob * 1.7 * Math.sin(x * 0.33 + t * 11) + calm * 0.6 * Math.sin(x * 0.19 - t * 1.7 + seed)
          + dip * Math.exp(-Math.pow(x / (hw * 0.5 + 1), 2));
      };
      var lg = c.createLinearGradient(0, yTop - 3, 0, Math.max(yTop + 8, low));
      lg.addColorStop(0, u.css(rgba[0] + (255 - rgba[0]) * 0.3, rgba[1] + (255 - rgba[1]) * 0.3, rgba[2] + (255 - rgba[2]) * 0.3, Math.min(1, a * 0.85 + 0.1)));
      lg.addColorStop(0.5, u.css(rgba[0], rgba[1], rgba[2], Math.min(1, a + 0.12)));
      lg.addColorStop(1, u.css(rgba[0] * 0.72, rgba[1] * 0.74, rgba[2] * 0.8, Math.min(1, a + 0.3)));
      c.fillStyle = lg;
      c.beginPath(); c.moveTo(-B, low + 6);
      for (i = 0; i <= 16; i++) { var lx = -B + 2 * B * i / 16; c.lineTo(lx, surf(lx)); }
      c.lineTo(B, low + 6); c.closePath(); c.fill();
      if (a > 0.5) {                                           // kräftige Farben leuchten von innen
        c.globalCompositeOperation = 'lighter';
        var cg = c.createRadialGradient(0, (yTop + low) / 2, 1, 0, (yTop + low) / 2, hw * 1.2);
        cg.addColorStop(0, u.css(rgba[0], rgba[1], rgba[2], 0.3 * a)); cg.addColorStop(1, u.css(rgba[0], rgba[1], rgba[2], 0));
        c.fillStyle = cg; c.fillRect(-B, yTop, 2 * B, low - yTop + 4);
        c.globalCompositeOperation = 'source-over';
      }
      // heller Saum unter der Oberfläche und Meniskus
      c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 3.4;
      c.beginPath(); for (i = 0; i <= 16; i++) { var bx = -B + 2 * B * i / 16; if (i) c.lineTo(bx, surf(bx) + 2.3); else c.moveTo(bx, surf(bx) + 2.3); } c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.82)'; c.lineWidth = 1.25;
      c.beginPath(); for (i = 0; i <= 16; i++) { var mx = -B + 2 * B * i / 16; if (i) c.lineTo(mx, surf(mx)); else c.moveTo(mx, surf(mx)); } c.stroke();
      if (vortex > 0.06) {                                     // Wirbelschlieren
        c.strokeStyle = 'rgba(255,255,255,' + (0.3 * vortex).toFixed(3) + ')'; c.lineWidth = 1.1; c.lineCap = 'round';
        var sp = item._spin || 0, h = Math.max(6, (sed ? ySol : low) - yTop);
        for (i = 0; i < 4; i++) {
          var cy = yTop + dip * 0.6 + 3 + h * (0.12 + i * 0.2), a0 = sp * (1 + i * 0.13) + i * 1.6, rxx = hw * (0.62 - i * 0.07);
          c.beginPath(); c.ellipse(0, cy, rxx, 2.2 + i * 0.4, 0, a0, a0 + 1.9); c.stroke();
        }
      }
      // Blasen, Schaum
      var fx = o.fx;
      if (fx.bubbles > 0) {
        var nb = Math.round(5 + fx.bubbles * 6), hh = Math.max(4, low - yTop);
        c.lineWidth = 0.9;
        for (i = 0; i < nb; i++) {
          var sp2 = 0.5 + hash(i * 3.7 + seed) * 0.9, phs = (t * sp2 + hash(i * 9.2)) % 1;
          var bxx = (hash(i * 1.9 + seed + Math.floor(t * sp2 + hash(i * 9.2))) * 2 - 1) * hw * 0.85 + Math.sin(t * 5 + i) * 1.5;
          var byy = low - 2 - phs * hh, br = 0.9 + hash(i * 4.4) * 1.9 * (0.6 + phs * 0.5);
          if (byy < surf(bxx) + br) continue;
          c.strokeStyle = 'rgba(255,255,255,0.75)'; c.fillStyle = 'rgba(255,255,255,0.16)';
          c.beginPath(); c.arc(bxx, byy, br, 0, TAU); c.fill(); c.stroke();
        }
      }
      if (fx.foam > 0) {
        var fh = 2.5 + fx.foam * 3.2, nf = Math.ceil(B * 2 / 5);
        for (i = 0; i <= nf; i++) {
          var fxx = -B + i * 5 + Math.sin(t * 3 + i) * 0.6, fr = fh * (0.55 + 0.45 * hash(i * 2.3 + Math.floor(t * 2 + i * 0.3)));
          c.fillStyle = i % 2 ? 'rgba(255,255,250,0.95)' : 'rgba(236,240,232,0.95)';
          c.beginPath(); c.arc(fxx, surf(fxx) - fr * 0.45, fr, 0, TAU); c.fill();
        }
      }
    }
    // Glühen laufender Vorgänge, Hitze
    var glow = o.fx.glow, temp = item.temp || 20;
    if (!glow && temp > 320) glow = temp > 800 ? '#ffd9a0' : '#ff6a2a';
    if (glow && f.fill > 0.004) {
      c.globalCompositeOperation = 'lighter';
      var gy0 = Math.min(low - 4, (yTop + low) / 2), gg = c.createRadialGradient(0, gy0, 1, 0, gy0, hw * 1.5);
      var pulse = 0.55 + 0.2 * Math.sin(t * 13) + 0.1 * Math.sin(t * 29);
      gg.addColorStop(0, u.alpha(glow, pulse)); gg.addColorStop(0.5, u.alpha(glow, pulse * 0.4)); gg.addColorStop(1, u.alpha(glow, 0));
      c.fillStyle = gg; c.fillRect(-E, -E, 2 * E, 2 * E);
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }

  /* ---- Glas --------------------------------------------------------------------- */
  var STYLE = {
    glass: { back: 'rgba(170,220,245,0.07)', line: 'rgba(214,240,252,0.86)', edge: 'rgba(6,22,30,0.34)', hi: 0.42, veil: null },
    milky: { back: 'rgba(240,244,240,0.18)', line: 'rgba(250,252,246,0.95)', edge: 'rgba(30,30,24,0.34)', hi: 0.5, veil: 'rgba(250,250,244,0.20)' },
    plastic: { back: 'rgba(225,240,246,0.16)', line: 'rgba(232,244,248,0.8)', edge: 'rgba(8,24,32,0.3)', hi: 0.3, veil: 'rgba(235,246,250,0.10)' },
  };
  function fxOf(item) {
    var out = { bubbles: 0, foam: 0, glow: null }, l = G.chem.activeReactions(item), i;
    for (i = 0; i < l.length; i++) {
      var f = l[i].fx || {};
      if (f.bubbles > out.bubbles) out.bubbles = f.bubbles;
      if (f.foam > out.foam) out.foam = f.foam;
      if (f.glow && !out.glow) out.glow = f.glow;
    }
    if (G.chem.isBoiling(item)) out.bubbles = Math.max(out.bubbles, 3);
    return out;
  }
  /**
   * Der gemeinsame Kern: Rückwand, Inhalt, Glas vorn.
   * opts: { style:'glass'|'milky'|'plastic', rim:true, ticks:true, spout:false, tint:[r,g,b,a] }
   */
  A.glassBody = function (c, item, d, t, opts) {
    opts = opts || {};
    var S = STYLE[opts.style] || STYLE.glass, sh = shape(d), geo = G.geo, f = geo.fracs(item), i;
    var rim = opts.rim !== false, rx = sh.topRx, ry = u.clamp(rx * 0.13, 1.6, 4.4), topY = -d.h;
    c.lineJoin = 'round'; c.lineCap = 'round';
    // Rückwand
    c.beginPath(); A.outerPath(c, d);
    c.fillStyle = S.back; c.fill();
    if (opts.tint) { c.fillStyle = u.css(opts.tint); c.fill(); }
    if (rim) {
      c.strokeStyle = 'rgba(8,26,34,0.45)'; c.lineWidth = 1.2;
      c.beginPath(); c.ellipse(0, topY, rx - 0.6, ry, 0, Math.PI, TAU); c.stroke();
      c.strokeStyle = u.fade(S.line, 0.55); c.lineWidth = 1;
      c.beginPath(); c.ellipse(0, topY, rx - 0.6, ry, 0, Math.PI, TAU); c.stroke();
    }
    // Gas (nur in geschlossenen Behältern von Dauer)
    var gas = f.parts.gas > 0.01 ? gasLook(item) : null;
    if (gas) {
      c.save(); c.beginPath(); A.innerPath(c, d); c.clip();
      var cap = G.chem.cap(item) || 1, ga = Math.min(0.75, gas[3] * 1.5) * Math.min(1, gas[4] / cap * 1.4);
      if (ga > 0.01) { c.fillStyle = u.css(gas[0], gas[1], gas[2], ga); c.fillRect(-d.w, -d.h - 4, d.w * 2, d.h + 8); }
      c.strokeStyle = gas[3] > 0.05 ? u.css(gas[0], gas[1], gas[2], 0.35) : 'rgba(235,245,255,0.16)'; c.lineWidth = 2.2;
      for (i = 0; i < 3; i++) {
        var wy = d.innerBottom - d.innerH * (0.2 + i * 0.26) + Math.sin(t * 0.7 + i * 2) * 3, wx = Math.sin(t * 0.5 + i * 1.7) * d.innerW * 0.18;
        c.beginPath(); c.moveTo(wx - 7, wy); c.quadraticCurveTo(wx, wy - 5, wx + 7, wy + 1); c.stroke();
      }
      c.restore();
    }
    // Inhalt
    var o = { fx: fxOf(item) };
    if (f.parts.fill > 0.004) drawContents(c, item, d, t, f, o);
    // Rührfisch des Magnetrührers
    if (G.machines && G.machines.decoFor && G.machines.decoFor(item) === 'stirbar') {
      var ang = item._spin || 0, bw = 4 + 13 * Math.abs(Math.cos(ang * 2.2)), by = d.innerBottom - 3.2;
      c.fillStyle = 'rgba(10,25,32,0.35)'; u.rr(c, -bw / 2, by - 1.2, bw, 5, 2.4); c.fill();
      c.fillStyle = '#f7f7f2'; u.rr(c, -bw / 2, by - 2, bw, 4.4, 2.2); c.fill();
      c.strokeStyle = 'rgba(30,45,55,0.7)'; c.lineWidth = 0.8; c.stroke();
      c.fillStyle = '#d44b3a'; c.fillRect(-0.9, by - 2, 1.8, 4.4);
    }
    if (S.veil) { c.beginPath(); A.outerPath(c, d); c.fillStyle = S.veil; c.fill(); }

    // dicker Glasboden
    var bot = sh.out, nb = bot.length, hb = Math.max(2.5, -d.innerBottom);
    c.fillStyle = 'rgba(205,236,250,0.20)';
    c.beginPath(); c.moveTo(bot[nb / 2 - 1][0] + 2, -0.6); c.lineTo(bot[nb / 2][0] - 2, -0.6); c.lineTo(bot[nb / 2][0] - 3, -hb); c.lineTo(bot[nb / 2 - 1][0] + 3, -hb); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(bot[nb / 2 - 1][0] + 4, -hb + 0.6); c.lineTo(bot[nb / 2][0] - 4, -hb + 0.6); c.stroke();
    // Umriss: dunkle Kante, darüber die helle Lichtkante
    c.beginPath(); trace(c, sh.out, 6, true);
    c.strokeStyle = S.edge; c.lineWidth = 4.4; c.stroke();
    c.strokeStyle = S.line; c.lineWidth = 1.7; c.stroke();
    // Glanzstreifen links (breit) und rechts (schmal), folgen der Wand
    var hiL = c.createLinearGradient(0, d.innerBottom, 0, d.innerBottom - d.innerH);
    hiL.addColorStop(0, 'rgba(255,255,255,' + (S.hi * 0.25).toFixed(3) + ')'); hiL.addColorStop(0.55, 'rgba(255,255,255,' + S.hi.toFixed(3) + ')'); hiL.addColorStop(1, 'rgba(255,255,255,' + (S.hi * 0.4).toFixed(3) + ')');
    c.fillStyle = hiL; c.beginPath();
    var steps = 9, tt;
    for (i = 0; i <= steps; i++) { tt = 0.1 + 0.78 * i / steps; var xa = -wallX(d, tt, 4.2), ya = d.innerBottom - tt * d.innerH; if (i) c.lineTo(xa, ya); else c.moveTo(xa, ya); }
    for (i = steps; i >= 0; i--) { tt = 0.1 + 0.78 * i / steps; c.lineTo(-wallX(d, tt, 4.2 + Math.min(4.6, d.innerW * 0.085) * Math.sin(Math.PI * (0.15 + 0.85 * i / steps))), d.innerBottom - tt * d.innerH); }
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,' + (S.hi * 0.55).toFixed(3) + ')'; c.lineWidth = 1.2; c.beginPath();
    for (i = 0; i <= steps; i++) { tt = 0.16 + 0.6 * i / steps; var xb = wallX(d, tt, 3.6), yb = d.innerBottom - tt * d.innerH; if (i) c.lineTo(xb, yb); else c.moveTo(xb, yb); }
    c.stroke();
    // Skala
    if (opts.ticks !== false && d.marks && d.marks.length) {
      var capc = d.capacity || 100;
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.fillStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 0.9;
      c.font = '600 6.5px ' + G.FONTS.display; c.textAlign = 'right'; c.textBaseline = 'middle';
      for (i = 0; i < d.marks.length; i++) {
        var tm = kit.levelT(d, d.marks[i] / capc), ym = d.innerBottom - tm * d.innerH, xm = wallX(d, tm, 7);
        c.beginPath(); c.moveTo(xm, ym); c.lineTo(xm - 9, ym); c.stroke();
        if (xm > 22) c.fillText(String(d.marks[i]), xm - 11, ym + 0.3);
        if (i < d.marks.length - 1 || d.marks.length === 1) {
          var t2 = kit.levelT(d, (d.marks[i] + (d.marks[i + 1] || d.marks[i] * 2)) / 2 / capc), y2 = d.innerBottom - t2 * d.innerH, x2 = wallX(d, t2, 7);
          if (t2 < 0.97) { c.beginPath(); c.moveTo(x2, y2); c.lineTo(x2 - 5, y2); c.stroke(); }
        }
      }
    }
    // Rand vorn
    if (rim) {
      c.strokeStyle = S.line; c.lineWidth = 1.8;
      c.beginPath(); c.ellipse(0, topY, rx - 0.6, ry, 0, 0, Math.PI); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.1;
      c.beginPath(); c.ellipse(0, topY, rx - 0.6, ry, 0, Math.PI * 0.58, Math.PI * 0.86); c.stroke();
    }
    if (opts.spout) {                                          // Ausguss des Becherglases
      c.fillStyle = S.back; c.strokeStyle = S.line; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(-rx + 1.5, topY + 0.5); c.quadraticCurveTo(-rx - 5.5, topY - 1.5, -rx - 5, topY - 3.2); c.quadraticCurveTo(-rx - 1, topY - 1.6, -rx + 3.5, topY - 1.2); c.stroke();
    }
  };

  /** Ein Gefäß vom Typ 'vessel' (Becherglas, Kolben, Schale, Vorratsglas). */
  A.vessel = function (c, item, t) {
    var d = G.geo.def(item);
    if (!d || !d.profile) return;
    var o = { style: 'glass', ticks: true, rim: true };
    if (d.shape === 'dish') { o.style = 'milky'; o.ticks = false; }
    if (d.shape === 'beaker') o.spout = true;
    A.glassBody(c, item, d, t, o);
    if (d.shape === 'jar') {                                   // Schraubrand des Vorratsglases
      var y = -d.h + 5, rx = shape(d).topRx;
      c.strokeStyle = 'rgba(214,240,252,0.5)'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(-rx + 1, y); c.lineTo(rx - 1, y); c.moveTo(-rx + 1, y + 5); c.lineTo(rx - 1, y + 5); c.stroke();
    } else if (d.shape === 'flask') {
      var yn = -d.h + 3.5, rn = shape(d).topRx;
      c.strokeStyle = 'rgba(214,240,252,0.55)'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(-rn - 0.5, yn); c.lineTo(rn + 0.5, yn); c.stroke();
    }
  };
  A.item.vessel = function (c, item, t) { A.vessel(c, item, t); };
  A.item.vessel.path = function (c, item, d) { A.outerPath(c, d); };
})(window.G = window.G || {});
