/* ============================================================================
 * 4. WELT · Gegenstände, Ablageflächen, Greifen, Gießen, Werkzeuge, Einbauten
 *
 *    G.world hält alles zusammen, was man im Labor anfassen kann:
 *      - Ablageflächen (Regal, Tisch, Geräteplatten), Fallen, Aufsetzen,
 *        Ausweichen – nichts verschwindet, nichts bleibt unerreichbar.
 *      - Tragen mit weicher Feder, Neigen, Schwappen.
 *      - Halten zum Gießen: Gießhaltung über dem Rand, Strahl, Mengen laufen
 *        ausschließlich über G.chem.transfer (Anzeige = gespeicherter Inhalt).
 *      - Tippen: Auswahl, 'pour:request', Werkzeuge (Glasstab, Löffel).
 *      - Verkaufskiste und Ausguss, Knall-Folgen, Aufräumen.
 *    Alle Abläufe laufen über W.update(dt) – damit lassen sie sich im Test
 *    vorspulen (G.dev.ff). G.geo liefert die Gefäßgeometrie für alle Module.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, kit = G.itemKit, C = G.chem;
  var W = G.world = G.world || {};
  var geo = G.geo = G.geo || {};

  var GRAV = 2600, GAP = 5, TABLE_PAD = 30, SHELF_PAD = 28;
  var hold = null, selId = null, armed = null, time = 0;
  var anims = [], pours = [], tools = {};
  var shake = { a: 0, t: 0, d: 0.3 }, camV = 0, camTo = null;
  var fixtures = {
    crate: { name: 'crate', type: 'crate', x: 0, y: G.FLOOR_Y, w: 98, h: 80, hot: 0, soft: 0, lid: 0, lidT: 0, roll: 0, bump: 0 },
    bin: { name: 'bin', type: 'bin', x: 0, y: G.FLOOR_Y, w: 78, h: 80, hot: 0, soft: 0, bump: 0 },
  };

  function S() { return G.state; }
  function items() { return S().items; }
  function typeOf(it) { return it ? G.ITEM_TYPES[it.type] : null; }
  function def(it) { return kit.geom(it) || typeOf(it); }
  function view() { return G.view || { scale: 1, w: 425, cssW: 425, cssH: 800 }; }
  function hint(text, kind) { G.emit('hint', { text: text, kind: kind || 'info' }); }
  function dirty() { if (G.save) G.save.dirty = true; }
  function mdef(m) { return G.machines && G.machines.get ? G.machines.get(m.type) : null; }
  function resolve(ref) { return ref && typeof ref === 'object' ? ref : W.get(ref); }
  function isContainer(it) { var T = typeOf(it); return !!(T && T.capacity > 0); }

  /* ==========================================================================
   * Geometrie (G.geo) – lokale Koordinaten: Ursprung Standmitte, y nach oben negativ
   * ======================================================================== */
  geo.def = def;

  /** Innenraum als Polygon { right:[[x,y]…] (unten→oben), poly, area } – zwischengespeichert. */
  geo.interior = function (d) {
    if (Object.prototype.hasOwnProperty.call(d, '_poly')) return d._poly;
    var hw = d.innerW / 2, p = d.profile, right = [], poly = [], i;
    for (i = 0; i < p.length; i++) right.push([p[i][1] * hw, d.innerBottom - p[i][0] * d.innerH]);
    for (i = 0; i < right.length; i++) poly.push([right[i][0], right[i][1]]);
    for (i = right.length - 1; i >= 0; i--) poly.push([-right[i][0], right[i][1]]);
    var c = { right: right, poly: poly };
    try { Object.defineProperty(d, '_poly', { value: c, enumerable: false, writable: true }); } catch (e) { d._poly = c; }
    return c;
  };

  /** Fläche des Polygons (rx, ry) unterhalb der Waagerechten Y (y >= Y). */
  function clipArea(rx, ry, n, Y) {
    var a = 0, fx = 0, fy = 0, px = 0, py = 0, m = 0, i, j, ax, ay, bx, by, ain, bin, t, qx, qy;
    for (i = 0; i < n; i++) {
      j = i + 1 === n ? 0 : i + 1;
      ax = rx[i]; ay = ry[i]; bx = rx[j]; by = ry[j];
      ain = ay >= Y; bin = by >= Y;
      if (ain) { if (m) a += px * ay - ax * py; else { fx = ax; fy = ay; } px = ax; py = ay; m++; }
      if (ain !== bin) {
        t = (Y - ay) / (by - ay); qx = ax + (bx - ax) * t; qy = Y;
        if (m) a += px * qy - qx * py; else { fx = qx; fy = qy; }
        px = qx; py = qy; m++;
      }
    }
    if (m < 3) return 0;
    a += px * fy - fx * py;
    return Math.abs(a) / 2;
  }
  var RX = [], RY = [];
  /**
   * Höhe (y im weltparallelen Rahmen um die Standmitte) der Oberfläche für
   * einen Füllgrad – flächentreu auch im geneigten Gefäß.
   */
  geo.levelY = function (d, frac, rot) {
    var y0 = d.innerBottom - kit.levelT(d, frac) * d.innerH;
    if (!rot || Math.abs(rot) < 0.012) return y0;
    var P = geo.interior(d).poly, n = P.length, c = Math.cos(rot), s = Math.sin(rot), i, lo = 1e9, hi = -1e9;
    for (i = 0; i < n; i++) { RX[i] = P[i][0]; RY[i] = P[i][1]; }
    var area = clipArea(RX, RY, n, y0);
    for (i = 0; i < n; i++) {
      RX[i] = P[i][0] * c - P[i][1] * s; RY[i] = P[i][0] * s + P[i][1] * c;
      if (RY[i] < lo) lo = RY[i]; if (RY[i] > hi) hi = RY[i];
    }
    for (i = 0; i < 15; i++) { var mid = (lo + hi) / 2; if (clipArea(RX, RY, n, mid) > area) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  /** Füllgrade: { fill, solid } als Anteil der Kapazität, dazu die Mengen nach Phase. */
  geo.fracs = function (it) {
    var p = C.parts(it), cap = C.cap(it) || 1;
    return { fill: u.clamp01(p.fill / cap), solid: u.clamp01((p.solid + p.crystal) / cap), wet: p.liquid + p.dissolved, parts: p };
  };
  /** Lokaler Punkt -> Welt (mit Drehung und sichtbarem Versatz). */
  geo.toWorld = function (it, lx, ly) {
    var c = Math.cos(it.rot || 0), s = Math.sin(it.rot || 0);
    return { x: it.x + (it._ox || 0) + lx * c - ly * s, y: it.y + (it._oy || 0) + lx * s + ly * c };
  };
  /** Öffnung eines stehenden Gefäßes in Weltkoordinaten. */
  geo.mouth = function (it) {
    var d = def(it), m = d.mouth || { x0: -d.w / 2, x1: d.w / 2, y: -d.h };
    return { x0: it.x + m.x0, x1: it.x + m.x1, cx: it.x + (m.x0 + m.x1) / 2, y: it.y + m.y };
  };
  /** Welt-y der Oberfläche des Inhalts (leer: Gefäßboden). */
  geo.contentY = function (it) {
    var d = def(it);
    if (!d.profile) return it.y;
    return it.y + geo.levelY(d, geo.fracs(it).fill, 0);
  };
  geo.clipArea = clipArea;

  /* ==========================================================================
   * Kamera und Umrechnung
   * ======================================================================== */
  W.clampCam = function () {
    var v = view(), st = S(), max = st.world.w - v.w;
    st.cam.x = max <= 0 ? max / 2 : u.clamp(u.isNum(st.cam.x) ? st.cam.x : 0, 0, max);
  };
  W.panBy = function (dx) { camTo = null; S().cam.x += dx; W.clampCam(); };
  W.fling = function (v) { camV = u.clamp(v, -2400, 2400); };
  /** Canvas-CSS-Pixel -> Welt */
  W.toWorld = function (sx, sy) { var v = view(); return { x: sx / v.scale + S().cam.x, y: sy / v.scale }; };
  W.toScreen = function (wx, wy) { var v = view(); return { x: (wx - S().cam.x) * v.scale, y: wy * v.scale }; };
  W.focus = function (ref) {
    var it = resolve(ref), v = view(), st = S();
    if (!it) return;
    var max = st.world.w - v.w;
    if (max <= 0) return;
    var m = Math.min(90, v.w * 0.25);
    if (it.x < st.cam.x + m || it.x > st.cam.x + v.w - m) camTo = u.clamp(it.x - v.w / 2, 0, max);
  };
  function updateCamera(dt) {
    var st = S();
    if (camTo !== null) {
      st.cam.x = u.damp(st.cam.x, camTo, 7, dt);
      if (Math.abs(st.cam.x - camTo) < 0.5) { st.cam.x = camTo; camTo = null; }
    } else if (Math.abs(camV) > 4) {
      st.cam.x += camV * dt; camV *= Math.exp(-5 * dt);
    } else camV = 0;
    W.clampCam();
  }

  /* ==========================================================================
   * Ablageflächen
   * ======================================================================== */
  function guestOf(m) {
    var l = items(), key = 'machine:' + m.id;
    for (var i = 0; i < l.length; i++) if (l[i].surface === key && l[i] !== m) return l[i];
    return null;
  }
  function hostOf(it) {
    return it && typeof it.surface === 'string' && it.surface.indexOf('machine:') === 0 ? W.get(it.surface.slice(8)) : null;
  }
  W.guestOf = guestOf; W.hostOf = hostOf;
  function machineAccepts(m, it) {
    var MT = typeOf(m), T = typeOf(it);
    if (!MT || !T || !MT.top || m === it || T.kind === 'machine') return false;
    var md = mdef(m);
    if (md && typeof md.accepts === 'function') return !!md.accepts(m, it);
    return T.kind === (MT.holds || 'vessel');
  }
  function surfaceInfo(name) {
    var st = S(), w = st.world.w;
    if (name === 'table') return { name: 'table', y: G.TABLE_Y, x0: TABLE_PAD, x1: w - TABLE_PAD };
    if (name === 'shelf') return { name: 'shelf', y: G.SHELF_Y, x0: SHELF_PAD, x1: w - SHELF_PAD };
    if (name === 'shelf2') return W.hasShelf2() ? { name: 'shelf2', y: G.SHELF2_Y, x0: SHELF_PAD, x1: w - SHELF_PAD } : null;
    if (typeof name === 'string' && name.indexOf('machine:') === 0) {
      var m = W.get(name.slice(8)), MT = typeOf(m);
      if (m && MT && MT.top) return { name: name, y: m.y + MT.top.y, x0: m.x + MT.top.x0, x1: m.x + MT.top.x1, host: m };
    }
    return null;
  }
  W.hasShelf2 = function () { var o = S().owned; return !!(o && o.upgrades && o.upgrades.shelf2); };
  /** Alle Flächen; mit forItem auch freie Geräteplatten, die diesen Gegenstand tragen. */
  W.surfaces = function (forItem) {
    if (forItem && isMachine(forItem)) return [surfaceInfo('table')];     // Geräte stehen nur auf dem Tisch
    var out = [], s = surfaceInfo('shelf2');
    if (s) out.push(s);
    out.push(surfaceInfo('shelf'), surfaceInfo('table'));
    if (forItem) {
      var l = items();
      for (var i = 0; i < l.length; i++) {
        var m = l[i], MT = typeOf(m);
        if (!MT || MT.kind !== 'machine' || !MT.top || m.state !== 'rest' || !machineAccepts(m, forItem)) continue;
        var g = guestOf(m);
        if (g && g !== forItem) continue;
        out.push(surfaceInfo('machine:' + m.id));
      }
    }
    return out;
  };
  /** Höchste Fläche unter der Standfläche (x, y) – oder null. */
  function surfaceBelow(it, x, y) {
    var list = W.surfaces(it), best = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.host ? (x < s.x0 - 12 || x > s.x1 + 12) : (x < s.x0 - 26 || x > s.x1 + 26)) continue;
      if (s.y < y - (s.host ? 18 : 14)) continue;
      if (!best || s.y < best.y) best = s;
    }
    return best;
  }
  /** Nächste freie x-Position auf einer Fläche (null: kein Platz). */
  function freeX(s, hw, want, self) {
    var lo = s.x0 + hw, hi = s.x1 - hw, l = items(), occ = [], i;
    if (lo > hi) lo = hi = (s.x0 + s.x1) / 2;
    want = u.clamp(want, lo, hi);
    for (i = 0; i < l.length; i++) {
      var o = l[i];
      if (o === self || o.surface !== s.name || o.state === 'held' || o.state === 'pour') continue;
      var od = def(o);
      occ.push([o._dx != null ? o._dx : o.x, (od.w || 40) / 2]);
    }
    function ok(x) {
      if (x < lo - 0.01 || x > hi + 0.01) return false;
      for (var k = 0; k < occ.length; k++) if (Math.abs(occ[k][0] - x) < occ[k][1] + hw + GAP - 0.01) return false;
      return true;
    }
    if (ok(want)) return want;
    var best = null, bd = 1e9;
    for (i = 0; i < occ.length; i++) {
      var c1 = occ[i][0] - occ[i][1] - hw - GAP, c2 = occ[i][0] + occ[i][1] + hw + GAP;
      if (ok(c1) && Math.abs(c1 - want) < bd) { bd = Math.abs(c1 - want); best = c1; }
      if (ok(c2) && Math.abs(c2 - want) < bd) { bd = Math.abs(c2 - want); best = c2; }
    }
    return best;
  }
  function isMachine(it) { var T = typeOf(it); return !!T && T.kind === 'machine'; }
  /** Kein freier Platz mehr: die Stelle mit der geringsten Überdeckung nahe `want`. */
  function leastOverlapX(s, hw, want, self) {
    var lo = s.x0 + hw, hi = Math.max(lo, s.x1 - hw), l = items(), best = u.clamp(want, lo, hi), bs = 1e18;
    for (var x = lo; x <= hi + 0.01; x += 6) {
      var sc = Math.abs(x - want) * 0.6;
      for (var i = 0; i < l.length; i++) {
        var o = l[i];
        if (o === self || o.surface !== s.name) continue;
        var ov = (def(o).w || 40) / 2 + hw + GAP - Math.abs((o._dx != null ? o._dx : o.x) - x);
        if (ov > 0) sc += ov * ov;
      }
      if (sc < bs) { bs = sc; best = x; }
    }
    return best;
  }
  /** Freier Platz: gewünschte Fläche, sonst Tisch, sonst Regal. Geräte: immer der Tisch. { s, x } */
  function findSpot(it, sName, want) {
    var hw = (def(it).w || 40) / 2, order = isMachine(it) ? ['table'] : [sName, 'table', 'shelf', 'shelf2'], i;
    for (i = 0; i < order.length; i++) {
      if (i > 0 && order[i] === sName) continue;
      var s = surfaceInfo(order[i]);
      if (!s) continue;
      if (s.host) {
        if (s.host.state !== 'rest' || !machineAccepts(s.host, it)) continue;
        var g = guestOf(s.host);
        if (g && g !== it) continue;
        return { s: s, x: s.host.x };
      }
      var x = freeX(s, hw, want, it);
      if (x !== null) return { s: s, x: x };
    }
    var t = surfaceInfo('table');
    return { s: t, x: leastOverlapX(t, hw, want, it) };
  }

  /* ==========================================================================
   * Abläufe (Animationen) – jeder Eintrag: fn(dt) -> true wenn fertig;
   * cancel(hard): sofort beenden (hard = Welt wird neu aufgebaut, nur noch
   * Zusagen einlösen).
   * ======================================================================== */
  function addAnim(key, fn, cancel) { anims.push({ key: key, fn: fn, cancel: cancel || null }); }
  function cancelAnims(key, hard) {
    for (var i = anims.length - 1; i >= 0; i--) {
      if (key && anims[i].key !== key) continue;
      var a = anims[i];
      anims.splice(i, 1);
      if (a.cancel) { try { a.cancel(!!hard); } catch (e) { console.error('[ELEMENTS] Ablauf-Abbruch:', e); } }
    }
  }
  function updateAnims(dt) {
    var list = anims.slice();
    for (var i = 0; i < list.length; i++) {
      var a = list[i], k = anims.indexOf(a), done = true;
      if (k < 0) continue;
      try { done = a.fn(dt) === true; }
      catch (e) { console.error('[ELEMENTS] Ablauf-Fehler:', e && e.stack ? e.stack : e); if (a.cancel) { try { a.cancel(true); } catch (e2) { /* egal */ } } }
      if (done) { k = anims.indexOf(a); if (k >= 0) anims.splice(k, 1); }
    }
  }
  /** Fliegt in einem Bogen nach (tx, ty). Abbruch = sofort am Ziel. */
  function flyTo(it, tx, ty, dur, o, done) {
    o = o || {};
    var x0 = it.x, y0 = it.y, r0 = it.rot || 0, r1 = o.rot || 0, arc = o.arc == null ? 28 : o.arc, t = 0, fin = false;
    it.state = 'anim'; it.vx = it.vy = 0;
    function end() { if (fin) return; fin = true; if (done) done(); }
    addAnim(it, function (dt) {
      t += dt / dur;
      var k = u.easeInOutCubic(Math.min(1, t));
      it.x = u.lerp(x0, tx, k); it.y = u.lerp(y0, ty, k) - arc * Math.sin(Math.PI * k); it.rot = u.lerp(r0, r1, k);
      if (t >= 1) { end(); return true; }
      return false;
    }, function (hard) { if (!hard) { it.x = tx; it.y = ty; it.rot = r1; end(); } });
  }

  /* ==========================================================================
   * Aufsetzen, Fallen, Zurückstellen
   * ======================================================================== */
  function slide(it, x) { if (Math.abs(x - it.x) > 0.01) { it._ox = (it._ox || 0) + (it.x - x); it.x = x; } }
  function impact(it, speed) {
    var k = u.clamp(speed / 700, 0.1, 1);
    it._rv = (it._rv || 0) + u.rnd(-1, 1) * 2.4 * k;
    it._sv = (it._sv || 0) + u.rnd(-1, 1) * 3 * k;
    it._wob = Math.max(it._wob || 0, k);
    G.emit('item:drop', { item: it, surface: it.surface, speed: speed });
    if (G.fx && speed > 300) G.fx.emit('dust', it.x, it.y, { n: 3 });
  }
  /** Stellt den Gegenstand endgültig auf seine Fläche (mit Ausweichen). */
  function settle(it, s) {
    var d = def(it);
    if (s.host && (s.host.state !== 'rest' || (guestOf(s.host) && guestOf(s.host) !== it))) s = surfaceInfo('table');
    it.state = 'rest'; it.vx = it.vy = 0; it._land = null; it._dx = null; it._bounced = false;
    if (s.host) {
      it.surface = s.name; it.y = s.y; slide(it, s.host.x);
      var md = mdef(s.host);
      if (md && md.onPlace) md.onPlace(s.host, it);
    } else {
      var x = freeX(s, (d.w || 40) / 2, it.x, it);
      if (x === null) {
        var spot = findSpot(it, s.name === 'table' ? 'shelf' : 'table', it.x);
        if (spot.s.name !== s.name) { hopTo(it, spot.s, spot.x); return; }
        x = spot.x;
      }
      it.surface = s.name; it.y = s.y; slide(it, x);
    }
    dirty();
  }
  function hopTo(it, s, x, dur, arc) {
    it.surface = s.name; it._dx = x;
    flyTo(it, x, s.y, dur || 0.44, { arc: arc == null ? 60 : arc }, function () { impact(it, 220); settle(it, s); });
  }
  /** Zurück an den alten Platz gleiten (Kiste, Ausguss, automatisches Gießen). */
  function restore(it, origin, done) {
    var spot = findSpot(it, origin.surface, origin.x);
    it.surface = spot.s.name; it._dx = spot.x;
    flyTo(it, spot.x, spot.s.y, 0.42, { arc: 34 }, function () { impact(it, 140); settle(it, spot.s); if (done) done(); });
  }
  /** Loslassen in der Luft: fällt auf die höchste Fläche darunter, sonst Sprung zurück auf den Tisch. */
  function drop(it) {
    var w = S().world.w, cx = u.clamp(it.x, G.WORLD_PAD, w - G.WORLD_PAD);
    slide(it, cx);
    var s = surfaceBelow(it, it.x, it.y);
    if (s && isMachine(it) && it.y < G.SHELF_Y + 24) s = null;      // über dem Regal losgelassen: sanft hinunter auf den Tisch
    if (!s) { var spot = findSpot(it, 'table', it.x); hopTo(it, spot.s, spot.x, 0.46, 70); return; }
    it.state = 'fall'; it._land = s.name; it.surface = s.name; it._bounced = false;
    it.vy = u.clamp(it.vy || 0, 0, 500); it.vx = 0;
    if (s.host) slide(it, s.host.x);
    else slide(it, u.clamp(it.x, s.x0 + 4, s.x1 - 4));
  }
  function liftOff(it) {
    var host = hostOf(it);
    if (host) { var md = mdef(host); if (md && md.onLift) md.onLift(host, it); }
  }

  /* ==========================================================================
   * Grundfunktionen: Liste, Erzeugen, Entfernen, Auswahl
   * ======================================================================== */
  W.items = function () { return items(); };
  W.get = function (id) {
    if (id == null) return null;
    var l = items();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  };
  function countKind(kind) {
    var l = items(), n = 0;
    for (var i = 0; i < l.length; i++) { var T = typeOf(l[i]); if (T && T.kind === kind) n++; }
    return n;
  }
  /**
   * Neuer Gegenstand an freier Stelle (Tisch, Vorräte im Regal) – möglichst im
   * sichtbaren Ausschnitt. opts: { x, surface, el, sub, contents, quiet }.
   * null + Hinweis, wenn eine Grenze erreicht ist.
   */
  W.spawn = function (type, opts) {
    var T = G.ITEM_TYPES[type], st = S();
    opts = opts || {};
    if (!T || T.kind === 'tool' || T.kind === 'fixture') return null;
    if (items().length >= G.LIMITS.items) { hint('Dein Labor ist voll. Räume erst etwas weg.', 'warn'); return null; }
    if (T.kind === 'sample' && countKind('sample') >= G.LIMITS.samples) {
      hint('Mehr als ' + G.LIMITS.samples + ' Proben passen nicht ins Labor. Räume erst ein paar weg.', 'warn');
      return null;
    }
    var sName = typeof opts.surface === 'string' && surfaceInfo(opts.surface) ? opts.surface : (T.kind === 'stock' ? 'shelf' : 'table');
    if (T.kind === 'machine') sName = 'table';
    var v = view(), want = u.isNum(opts.x) ? opts.x : st.cam.x + v.w / 2 + (T.kind === 'stock' ? -40 : 0);
    var it = kit.make(type, { x: u.clamp(want, G.WORLD_PAD, st.world.w - G.WORLD_PAD), surface: 'table', el: opts.el, sub: opts.sub, contents: opts.contents });
    if (!it) return null;
    var spot = findSpot(it, sName, want);
    it.x = spot.x; it.surface = spot.s.name; it.y = spot.s.y;
    st.items.push(it);
    if (G.ready && !opts.quiet) {              // kleiner Plumps beim Erscheinen
      it.y = spot.s.y - 54; it.state = 'fall'; it._land = spot.s.name; it.vy = 0; it._bounced = false;
      if (G.fx) G.fx.emit('sparkle', it.x, spot.s.y - (T.h || 40) * 0.6, { n: 7 });
    } else if (spot.s.host) settle(it, spot.s);
    dirty();
    G.emit('item:add', { item: it });
    if (G.ready && !opts.quiet) W.focus(it);
    return it;
  };
  W.remove = function (ref) {
    var it = resolve(ref), l = items(), i = it ? l.indexOf(it) : -1;
    if (i < 0) return false;
    if (hold && hold.item === it) { stopHoldPour(); hold = null; }
    cancelAnims(it, true);
    for (var k = pours.length - 1; k >= 0; k--) if (pours[k].from === it || pours[k].to === it) endPour(pours[k]);
    liftOff(it);
    l.splice(i, 1);
    if (selId === it.id) W.select(null);
    it.state = 'gone';
    dirty();
    G.emit('item:remove', { item: it, id: it.id });
    return true;
  };
  W.select = function (ref) {
    var it = ref == null ? null : resolve(ref), id = it ? it.id : null;
    if (id === selId) return;
    selId = id;
    G.emit('item:select', it || null);
  };
  W.selected = function () { var it = selId ? W.get(selId) : null; if (!it && selId) selId = null; return it; };

  /* ==========================================================================
   * Gießen
   * ======================================================================== */
  W.canPour = function (ref) {
    var it = resolve(ref), T = typeOf(it);
    return !!(T && T.pourable && T.capacity > 0 && !C.isEmpty(it));
  };
  /** Darf `to` etwas aufnehmen? { ok, reason } */
  W.canReceive = function (toRef, fromRef) {
    var to = resolve(toRef), from = fromRef ? resolve(fromRef) : null, T = typeOf(to);
    if (!T || !(T.capacity > 0)) return { ok: false, reason: 'Da passt nichts hinein.' };
    if (to === from) return { ok: false, reason: 'Das ist dasselbe Gefäß.' };
    if (C.isInfinite(to)) return { ok: false, reason: 'In einen Vorratsbehälter kannst du nichts zurückfüllen.' };
    if (T.kind === 'sample') return { ok: false, reason: 'Probengläschen sind fest verschlossen.' };
    if (T.open !== true || to.closed === true) return { ok: false, reason: 'Dieses Gefäß ist verschlossen.' };
    var md = T.kind === 'machine' ? mdef(to) : null;
    if (md && typeof md.receives === 'function') {
      var r = md.receives(to, from);
      if (r !== true && !(r && r.ok)) return { ok: false, reason: (r && r.reason) || 'Das passt hier nicht hinein.' };
    }
    return { ok: true };
  };
  function lipLocal(d, s) {
    if (d.variant === 'wash') return { x: -27, y: -93 };          // Düsenspitze (siehe Zeichnung)
    var m = d.mouth || { x0: -d.w / 2, x1: d.w / 2, y: -d.h };
    return { x: s > 0 ? m.x1 : m.x0, y: m.y };
  }
  function pourSide(from, to) {
    if (def(from).variant === 'wash') return -1;
    return from.x <= geo.mouth(to).cx ? 1 : -1;
  }
  /** Neigung, bei der der Inhalt gerade über die Lippe läuft. */
  function pourAngle(from, s) {
    var d = def(from);
    if (d.variant === 'wash') return -0.62;
    if (d.variant === 'gasflask' || d.variant === 'gas') return s * 1.9;
    var frac = geo.fracs(from).fill;
    if (!(frac > 0.004) || !d.profile) return s * 1.95;
    var lip = lipLocal(d, s), lo = 0.2, hi = 2.0;
    for (var i = 0; i < 9; i++) {
      var th = (lo + hi) / 2 * s;
      if (lip.x * Math.sin(th) + lip.y * Math.cos(th) >= geo.levelY(d, frac, th) + 1.5) hi = Math.abs(th); else lo = Math.abs(th);
    }
    return s * Math.min(2.05, hi + 0.12);
  }
  function pourPose(from, to, s) {
    var d = def(from), m = geo.mouth(to), th = pourAngle(from, s), lip = lipLocal(d, s), mw = m.x1 - m.x0;
    var lx = m.cx - s * Math.min(9, mw * 0.2), ly = m.y - 15;
    if (d.variant === 'wash') { lx = m.cx + Math.min(10, mw * 0.2); ly = m.y - 22; }
    var c = Math.cos(th), sn = Math.sin(th);
    return { x: lx - (lip.x * c - lip.y * sn), y: ly - (lip.x * sn + lip.y * c), rot: th };
  }
  function streamColor(from, kind) {
    var l = C.describe(from).lines, i, sub;
    if (kind === 'liquid') {
      var c = u.parseColor(C.mixColor(from));
      return u.css(c[0], c[1], c[2], Math.max(0.62, c[3]));
    }
    for (i = 0; i < l.length; i++) {
      var g = l[i].phase === 'gas';
      if ((kind === 'gas') === g && l[i].phase !== 'liquid' && l[i].phase !== 'dissolved') { sub = G.SUB[l[i].id]; break; }
    }
    if (!sub) return kind === 'gas' ? 'rgba(220,235,245,0.5)' : '#e8ecf2';
    var p = u.parseColor(sub.color);
    return kind === 'gas' ? u.css(p[0], p[1], p[2], Math.max(0.35, p[3])) : u.css(p[0], p[1], p[2], 1);
  }
  function endPour(P) {
    var i = pours.indexOf(P);
    if (i >= 0) pours.splice(i, 1);
    if (P.kind) { G.emit('pour:stop', { from: P.from, to: P.to }); P.kind = null; }
  }
  function stopHoldPour() {
    if (hold && hold.pour) { endPour(hold.pour); hold.pour = null; if (hold.item && hold.item.state === 'pour') hold.item.state = 'held'; }
  }
  function fullFeedback(to) {
    to._shake = 0.35;
    G.emit('full', { item: to });
    hint('Gefäß ist voll.', 'warn');
  }
  /**
   * Ein Gießschritt: bewegt höchstens `left` Einheiten mit der Rate der
   * gerade fließenden Gruppe. { moved, stop:null|'full'|'empty' }
   */
  function pourStep(P, dt, mul, left) {
    var from = P.from, to = P.to, kind = C.pourKind(from);
    if (!kind) return { moved: 0, stop: 'empty' };
    if (kind !== P.kind) {
      if (P.kind) G.emit('pour:stop', { from: from, to: to });
      P.kind = kind; P.color = streamColor(from, kind);
      G.emit('pour:start', { from: from, to: to, kind: kind });
    }
    var want = Math.min((G.POUR_RATE[kind] || 20) * (mul || 1) * dt, left);
    var moved = C.transfer(from, to, want, { only: kind });
    if (!(moved > 0)) {
      var room = kind === 'gas' ? C.gasFree(to) : C.free(to);
      return { moved: 0, stop: room < 1e-6 ? 'full' : 'empty' };
    }
    P.flow = 0.14; P.t += dt;
    var d = def(from), lip = geo.toWorld(from, lipLocal(d, P.s).x, lipLocal(d, P.s).y), m = geo.mouth(to);
    var endY = Math.max(m.y + 4, geo.contentY(to) - 1), wash = d.variant === 'wash';
    P.x0 = lip.x; P.y0 = lip.y;
    P.x1 = u.clamp(lip.x + (wash ? -14 : P.s * 5), m.x0 + 5, m.x1 - 5); P.y1 = endY;
    to._wob = Math.max(to._wob || 0, kind === 'liquid' ? 0.8 : 0.25);
    if (G.fx) {
      P.acc = (P.acc || 0) + dt;
      if (kind === 'solid') {
        var n = Math.min(6, Math.floor(P.acc * 75));
        if (n > 0) { P.acc = 0; G.fx.emit('grains', P.x0, P.y0, { n: n, color: P.color, toY: endY, tx: P.x1, spread: 5 }); }
      } else if (kind === 'gas') {
        if (P.acc > 0.06) { P.acc = 0; G.fx.emit('gasbubbles', P.x0, P.y0, { n: 1, color: P.color, tx: m.cx, toY: m.y + 10 }); }
      } else if (P.acc > 0.07) {
        P.acc = 0;
        G.fx.emit('splash', P.x1, endY, { n: 1, color: P.color, power: 0.35 });
      }
    }
    return { moved: moved, stop: null };
  }
  /** Aktive Gießstrahlen für die Zeichnung: [{ kind, color, x0, y0, x1, y1, t, s, from, to }] */
  W.pours = function () { return pours; };

  /** Ziel unter dem getragenen Gegenstand (Gießzone, Spez. §7): { valid, invalid } – das jeweils nächste. */
  function findPourTarget(it, tx, ty, current) {
    var d = def(it), cx = tx, cy = ty - d.h * 0.5, l = items(), out = { valid: null, invalid: null }, bv = 1e9, bi = 1e9;
    for (var i = 0; i < l.length; i++) {
      var o = l[i];
      if (o === it || o.state !== 'rest' || !isContainer(o)) continue;
      var cur = o === current, m = geo.mouth(o), px = cur ? 62 : 46;
      if (cx < m.x0 - px || cx > m.x1 + px || cy < m.y - (cur ? 168 : 140) || cy > m.y + (cur ? 36 : 12)) continue;
      var dd = Math.abs(cx - m.cx) + Math.abs(cy - (m.y - 50)) * 0.3 - (cur ? 20 : 0);
      if (W.canReceive(o, it).ok) { if (dd < bv) { bv = dd; out.valid = o; } }
      else if (dd < bi) { bi = dd; out.invalid = o; }
    }
    return out;
  }

  /* ==========================================================================
   * Greifen und Tragen
   * ======================================================================== */
  W.holding = function () { return hold; };
  /** Nimmt einen Gegenstand auf (sx, sy: Canvas-CSS-Pixel des Zeigers). */
  W.grab = function (ref, sx, sy, pointerType) {
    var it = resolve(ref), T = typeOf(it);
    if (hold) W.release({ cancel: true });
    if (!it || !T || it.state === 'anim' || it.state === 'gone') return false;
    var p = W.toWorld(sx, sy), small = (T.h || 60) <= 100;
    var origin = { x: it.x, y: it.y, surface: it.surface };
    liftOff(it);
    if (hostOf(it)) it.surface = 'table';        // in der Luft gehört es zu keinem Gerät mehr
    hold = {
      kind: 'item', item: it, sx: sx, sy: sy, dx: it.x - p.x, dy: it.y - p.y,
      lift: pointerType === 'touch' ? (small ? 28 : 12) : 0, liftK: 0,
      origin: origin,
      zoneT: 0, cand: null, pour: null, poured: false, blocked: null, badT: 0, badId: null, tx: it.x, ty: it.y,
    };
    it.state = 'held'; it._land = null; it._ox = 0; it._oy = 0; it._ovy = 0;
    camTo = null; camV = 0;
    G.emit('item:grab', { item: it });
    return true;
  };
  W.moveHold = function (sx, sy) { if (hold) { hold.sx = sx; hold.sy = sy; } };
  function fixtureAt(it) {
    var d = def(it), cx = it.x, cy = it.y - (d.h || 40) * 0.5, k;
    for (k in fixtures) {
      var f = fixtures[k];
      if (Math.abs(cx - f.x) < f.w / 2 + 26 && cy > f.y - f.h - 62 && cy < f.y + 20) return f;
    }
    return null;
  }
  /** Loslassen. opts.cancel: abgebrochene Geste – nur sicher abstellen, nichts auslösen. */
  W.release = function (opts) {
    if (!hold) return;
    var h = hold, it = h.item, cancel = !!(opts && opts.cancel);
    stopHoldPour();
    hold = null;
    if (h.kind === 'tool') { releaseTool(h.tool, cancel); return; }
    if (!it || it.state === 'gone') return;
    it.state = 'held';
    var f = cancel ? null : fixtureAt(it), T = typeOf(it);
    if (f && f.name === 'crate') {
      f.bump = 1;
      restore(it, h.origin);
      if (!isContainer(it) || T.kind === 'machine') hint('Geräte kannst du nicht verkaufen.', 'info');
      else if (C.isInfinite(it)) hint('Vorratsbehälter gehören zum Labor. Fülle etwas in ein Gefäß um und verkaufe das.', 'info');
      else G.emit('sale:request', { item: it });
      return;
    }
    if (f && f.name === 'bin') {
      if (!isContainer(it) || T.kind === 'machine') { restore(it, h.origin); hint('Geräte gehören nicht in den Ausguss.', 'info'); }
      else if (C.isInfinite(it)) { restore(it, h.origin); hint('Vorratsbehälter gehören zum Labor – die kannst du nicht ausleeren.', 'info'); }
      else binDump(it, h.origin, null);
      return;
    }
    // Vorratsbehälter, die gerade zum Gießen über einem Gefäß hingen, gleiten an ihren Platz zurück –
    // sonst landen sie irgendwo neben dem Gefäß auf dem vollen Tisch.
    if (C.isInfinite(it)) {
      var near = h.poured ? null : findPourTarget(it, it.x, it.y, null);
      if (h.poured || near.valid || near.invalid) { restore(it, h.origin); return; }
    }
    drop(it);
  };
  W.cancelHold = function () { W.release({ cancel: true }); };

  function updateHold(dt) {
    var h = hold;
    if (!h) return;
    var v = view(), st = S();
    // am Bildschirmrand mitschwenken
    if (st.world.w > v.w) {
      var edge = 38, sp = 0;
      if (h.sx < edge) sp = -(1 - Math.max(0, h.sx) / edge);
      else if (h.sx > v.cssW - edge) sp = 1 - Math.max(0, v.cssW - h.sx) / edge;
      if (sp) { st.cam.x += sp * 460 * dt; W.clampCam(); }
    }
    if (h.kind === 'tool') return;
    var it = h.item, d = def(it), p = W.toWorld(h.sx, h.sy);
    if (!it || it.state === 'gone') { hold = null; return; }
    h.liftK = Math.min(1, h.liftK + dt / 0.16);
    var w = st.world.w;
    var tx = u.clamp(p.x + h.dx, Math.min(G.WORLD_PAD, fixtures.bin.x), Math.max(w - G.WORLD_PAD, fixtures.crate.x));
    var ty = u.clamp(p.y + h.dy - h.lift * u.easeOutCubic(h.liftK), G.CEIL_Y + 12, G.FLOOR_Y + 2);
    h.tx = tx; h.ty = ty;
    // Griffversatz langsam abbauen, damit der Gegenstand unter dem Finger landet
    h.dx = u.damp(h.dx, 0, 2.2, dt); h.dy = u.damp(h.dy, (d.h || 40) * 0.42, 2.2, dt);

    var canPour = W.canPour(it), found = canPour ? findPourTarget(it, tx, ty, h.pour ? h.pour.to : null) : null;
    var valid = found ? found.valid : null, bad = found && !valid ? found.invalid : null;
    if (bad) {                                 // ungültiges Ziel: nach kurzem Zögern sagen, warum
      if (h.badId !== bad.id) { h.badId = bad.id; h.badT = 0; h.badSaid = false; }
      h.badT += dt;
      if (h.badT > 0.5 && !h.badSaid) { h.badSaid = true; hint(W.canReceive(bad, it).reason, 'warn'); }
    } else h.badId = null;
    if (!valid) h.blocked = null;
    // Verweilen zählt nur, wenn das Gefäß wirklich über dem Ziel hält – wer es zügig darüber hinwegträgt
    // (auch beim Mitschwenken am Rand), gießt nicht versehentlich.
    var carrying = !h.pour && (Math.abs(it.vx || 0) + Math.abs(it.vy || 0) > 170 || Math.abs((p.x + h.dx) - it.x) > 46);
    if (valid !== h.cand) { h.cand = valid; h.zoneT = 0; }
    else if (valid && !carrying) h.zoneT += dt;
    else if (carrying) h.zoneT = 0;

    if (h.pour && (h.pour.to !== valid || !canPour)) stopHoldPour();
    if (!h.pour && valid && h.zoneT >= 0.14 && h.blocked !== valid.id) {
      h.pour = { from: it, to: valid, kind: null, s: pourSide(it, valid), t: 0, flow: 0 };
      pours.push(h.pour);
      it.state = 'pour'; h.poured = true;
    }
    var px = it.x, py = it.y;
    if (h.pour) {
      var P = h.pour, pose = pourPose(it, P.to, P.s);
      it.x = u.damp(it.x, pose.x, 15, dt); it.y = u.damp(it.y, pose.y, 15, dt);
      it.rot = u.damp(it.rot || 0, pose.rot, 9, dt);
      it.vx = (it.x - px) / dt; it.vy = (it.y - py) / dt;
      if (Math.abs(it.rot - pose.rot) < 0.2 && Math.abs(it.x - pose.x) < 14) {
        var r = pourStep(P, dt, 1, Infinity);
        if (r.stop) {
          var to = P.to;
          h.blocked = to.id;
          stopHoldPour();
          if (r.stop === 'full') fullFeedback(to);
          else if (typeOf(it).kind === 'sample' && C.isEmpty(it)) { usedUp(it); return; }
        }
      }
    } else {
      it.vx = (it.vx + (tx - it.x) * 330 * dt) * Math.exp(-25 * dt);
      it.vy = (it.vy + (ty - it.y) * 330 * dt) * Math.exp(-25 * dt);
      it.x += it.vx * dt; it.y += it.vy * dt;
      var lean = typeOf(it).kind === 'machine' ? 0.00012 : 0.00042;
      it.rot = u.damp(it.rot || 0, u.clamp(it.vx * lean, -0.3, 0.3), 9, dt);
    }
    // Einbauten reagieren
    var f = fixtureAt(it), cont = isContainer(it) && !C.isInfinite(it) && typeOf(it).kind !== 'machine';
    fixtures.crate._hot = f === fixtures.crate && cont ? 1 : 0;
    fixtures.bin._hot = f === fixtures.bin && cont ? 1 : 0;
    fixtures.crate._soft = cont && !C.isEmpty(it) ? 1 : 0;
    fixtures.bin._soft = cont && !C.isEmpty(it) ? 1 : 0;
  }
  /** Eine aufgebrauchte Probe: das leere Gläschen verschwindet mit einem Funkeln. */
  function usedUp(it) {
    if (hold && hold.item === it) { stopHoldPour(); hold = null; }
    if (G.fx) G.fx.emit('sparkle', it.x, it.y - 30, { n: 8 });
    W.remove(it);
    hint('Die Probe ist aufgebraucht.', 'info');
  }

  /* ==========================================================================
   * Automatisches Gießen (Tipp-Weg) – dieselbe Haltung, genau die gewünschte Menge
   * ======================================================================== */
  W.autoPour = function (fromRef, toRef, amount) {
    var from = resolve(fromRef), to = resolve(toRef);
    return new Promise(function (done) {
      amount = +amount;
      if (!from || !to || from === to || !(amount > 0)) return done(0);
      if (from.state !== 'rest' || to.state !== 'rest') return done(0);
      if (!W.canPour(from)) { hint('Hier ist nichts drin, was du umfüllen könntest.', 'info'); return done(0); }
      var can = W.canReceive(to, from);
      if (!can.ok) { hint(can.reason, 'warn'); return done(0); }
      var kind0 = C.pourKind(from), room = kind0 === 'gas' ? C.gasFree(to) : C.free(to);
      if (room < 1e-6) { fullFeedback(to); return done(0); }
      var avail = C.isInfinite(from) ? Infinity : C.total(from);
      var plan = Math.min(amount, avail, room), mul = Math.max(1, plan / (G.POUR_RATE[kind0] || 20) / 2.2);
      var origin = { x: from.x, y: from.y, surface: from.surface }, s = pourSide(from, to);
      var P = { from: from, to: to, kind: null, s: s, t: 0, flow: 0 }, moved = 0, phase = 0, t = 0, fin = false;
      var x0 = from.x, y0 = from.y;
      liftOff(from);
      from.state = 'anim'; from._ox = 0;
      function finish(hard) {
        if (fin) return; fin = true;
        endPour(P);
        if (hard) return done(moved);
        if (typeOf(from).kind === 'sample' && C.isEmpty(from)) { usedUp(from); return done(moved); }
        if (moved < amount - 1e-6 && amount !== Infinity && C.free(to) < 1e-6 && !C.isEmpty(from)) fullFeedback(to);
        restore(from, origin, function () { done(moved); });
      }
      addAnim(from, function (dt) {
        if (to.state !== 'rest' || from.state === 'gone') { finish(false); return true; }
        var pose = pourPose(from, to, s);
        if (phase === 0) {
          t += dt / 0.4;
          var k = u.easeInOutCubic(Math.min(1, t));
          from.x = u.lerp(x0, pose.x, k); from.y = u.lerp(y0, pose.y, k) - 22 * Math.sin(Math.PI * k);
          from.rot = pose.rot * k * k;
          if (t >= 1) { phase = 1; pours.push(P); }
          return false;
        }
        from.x = u.damp(from.x, pose.x, 15, dt); from.y = u.damp(from.y, pose.y, 15, dt); from.rot = u.damp(from.rot, pose.rot, 9, dt);
        var r = pourStep(P, dt, mul, amount - moved);
        moved += r.moved;
        if (r.stop || amount - moved <= 1e-9) { finish(false); return true; }
        return false;
      }, function (hard) { finish(hard); });
    });
  };

  /* ==========================================================================
   * Werkzeuge: Glasstab und Löffel (leben in der Leiste, nie im Spielstand)
   * ======================================================================== */
  function toolActor(type) {
    return { id: 'tool:' + type, type: type, kind: 'tool', x: 0, y: 0, rot: 0, alpha: 1, mode: 'drag', contents: [], temp: 20,
      inId: null, px: 0, dwell: 0, srcId: null, leftSrc: false, tip: 0, t: 0 };
  }
  W.tools = function () { var out = []; for (var k in tools) out.push(tools[k]); return out; };
  function removeTool(a) { cancelAnims(a, true); if (tools[a.type] === a) delete tools[a.type]; }
  function stirEmit(it, energy, manual, dt) {
    it._se = (it._se || 0) + dt;
    if (it._se >= 0.14) { it._se = 0; G.emit('stir', { item: it, energy: energy, manual: manual }); }
  }
  function stirrable(it) {
    var T = typeOf(it);
    return !!(T && T.kind === 'vessel' && T.open === true && it.closed !== true && it.state === 'rest');
  }
  /** Hält den Stab im Gefäß: Spitze bleibt im Innenraum, der Stab lehnt durch die Öffnung. */
  function rodInVessel(a, v, wantX, wantY, pivotX) {
    var d = def(v), m = geo.mouth(v), bottom = v.y + d.innerBottom - 2;
    a.y = u.clamp(wantY, m.y + 8, bottom);
    var t = u.clamp01((v.y + d.innerBottom - a.y) / d.innerH), hw = Math.max(2, kit.widthAt(d.profile, t) * d.innerW / 2 - 4);
    a.x = u.clamp(wantX, v.x - hw, v.x + hw);
    var pv = u.clamp(pivotX, m.x0 + 4, m.x1 - 4);
    a.rot = u.clamp(Math.atan2(pv - a.x, Math.max(6, a.y - m.y)), -0.75, 0.75);
  }
  function findStirVessel(x, y, cur) {
    var l = items();
    for (var i = 0; i < l.length; i++) {
      var o = l[i];
      if (!stirrable(o)) continue;
      var m = geo.mouth(o), d = def(o), pad = o === cur ? 10 : 0;
      if (x > m.x0 - pad && x < m.x1 + pad && y > m.y + (o === cur ? -6 : 6) && y < o.y + 14) return o;
      if (o === cur && Math.abs(x - o.x) < d.w / 2 + 18 && y > m.y + 4 && y < o.y + 14) return o;
    }
    return null;
  }
  function scoopable(o) {
    var T = typeOf(o);
    if (!T || !(T.capacity > 0) || o.state !== 'rest' || T.kind === 'sample' || T.kind === 'machine') return false;
    if (C.isInfinite(o)) return def(o).variant === 'jar';
    var p = C.parts(o);
    return T.open === true && p.solid + p.crystal >= 0.01;
  }
  function inMouthColumn(o, x, y, up, down) {
    var m = geo.mouth(o);
    return x > m.x0 - 6 && x < m.x1 + 6 && y > m.y - up && y < m.y + down;
  }
  function findScoopSource(x, y) {
    var l = items();
    for (var i = 0; i < l.length; i++) if (scoopable(l[i]) && inMouthColumn(l[i], x, y, 4, def(l[i]).h)) return l[i];
    return null;
  }
  function findTipTarget(x, y, a) {
    var l = items();
    for (var i = 0; i < l.length; i++) {
      var o = l[i];
      if (o.state !== 'rest' || !isContainer(o) || C.isInfinite(o) || !W.canReceive(o, null).ok) continue;
      if (o.id === a.srcId && !a.leftSrc) continue;
      if (inMouthColumn(o, x, y, 80, 26)) return o;
    }
    return null;
  }
  function doScoop(a, src) {
    var got = C.transfer(src, a, typeOf(a).scoop || 5, { only: 'solid' });
    if (got > 0) {
      a.srcId = src.id; a.leftSrc = false; a.loadColor = streamColor(a, 'solid');
      src._wob = Math.max(src._wob || 0, 0.3);
      if (G.fx) G.fx.emit('dust', a.x, a.y - 4, { n: 3, color: a.loadColor });
      if (G.audio) G.audio.play('clinkSoft', { vol: 0.35, pitch: 1.5 });
    }
    return got;
  }
  function doTip(a, tgt) {
    var load = C.fill(a), col = a.loadColor || '#e8ecf2';
    var moved = C.transfer(a, tgt, load, { only: 'solid' });
    if (moved > 0) {
      var m = geo.mouth(tgt);
      a.tip = 1; tgt._wob = Math.max(tgt._wob || 0, 0.3);
      if (G.fx) G.fx.emit('grains', a.x, a.y - 2, { n: Math.min(26, 6 + Math.round(moved * 4)), color: col, toY: geo.contentY(tgt) - 1, tx: u.clamp(a.x, m.x0 + 5, m.x1 - 5), spread: 5, stagger: 0.35 });
      G.emit('pour:start', { from: a, to: tgt, kind: 'solid' });
      a.pourT = 0.4;
    }
    if (C.fill(a) > 0.01 && C.free(tgt) < 1e-6) fullFeedback(tgt);
    return moved;
  }
  /** Löffelinhalt zurück in die Quelle (Vorrat ist unerschöpflich – dort geht nichts verloren). */
  function spoonReturn(a) {
    if (C.fill(a) < 0.01) { a.contents.length = 0; return; }
    var src = a.srcId ? W.get(a.srcId) : null;
    if (src && !C.isInfinite(src)) C.transfer(a, src, Infinity);
    if (C.fill(a) >= 0.01 && !(src && C.isInfinite(src))) hint('Der Löffel wurde geleert.', 'info');
    a.contents.length = 0;
  }
  /** Ein Werkzeug aus der Leiste wird zum getragenen Gegenstand. */
  W.beginTool = function (toolId, sx, sy, pointerType) {
    var T = G.ITEM_TYPES[toolId], own = S().owned && S().owned.tools;
    if (!T || T.kind !== 'tool' || (own && own[toolId] === false)) return false;
    var a = tools[toolId];
    if (a && a.mode === 'auto') return false;
    if (hold) W.release({ cancel: true });
    if (!a) a = tools[toolId] = toolActor(toolId);
    cancelAnims(a, true);
    var p = W.toWorld(sx, sy);
    // Die Spitze sitzt beim Finger ÜBER der Berührung (sonst verdeckt ihn die Hand), bei der Maus knapp darunter.
    var tipDy = pointerType === 'touch' ? -34 : 12;
    a.mode = 'drag'; a.alpha = 1; a.x = p.x; a.y = p.y + tipDy; a.px = a.x; a.rot = 0.12; a.inId = null; a.dwell = 0;
    hold = { kind: 'tool', tool: a, item: null, sx: sx, sy: sy, tipDy: tipDy };
    if (armed) W.armTool(null);
    G.emit('item:grab', { item: a });
    return true;
  };
  function releaseTool(a, cancel) {
    if (!a) return;
    if (a.pourT > 0) { a.pourT = 0; G.emit('pour:stop', { from: a }); }
    if (a.type === 'spoon') {
      if (!cancel && C.fill(a) >= 0.01) { var tgt = findTipTarget(a.x, a.y, a); if (tgt) doTip(a, tgt); }
      spoonReturn(a);
    }
    a.mode = 'leave'; a.t = 0;
  }
  function updateTools(dt) {
    for (var k in tools) {
      var a = tools[k];
      if (a.pourT > 0) { a.pourT -= dt; if (a.pourT <= 0) G.emit('pour:stop', { from: a }); }
      a.tip = Math.max(0, (a.tip || 0) - dt * 2.2);
      if (a.mode === 'leave') {                       // zurück in die Leiste: nach unten wegblenden
        a.t += dt / 0.18; a.alpha = Math.max(0, 1 - a.t); a.y += 260 * dt;
        if (a.t >= 1) removeTool(a);
        continue;
      }
      if (a.mode !== 'drag' || !hold || hold.tool !== a) continue;
      var p = W.toWorld(hold.sx, hold.sy), wantX = p.x, wantY = p.y + (hold.tipDy || 0);
      if (a.type === 'rod') {
        var v = findStirVessel(wantX, wantY, a.inId ? W.get(a.inId) : null);
        if (v) {
          rodInVessel(a, v, wantX, wantY, p.x + 8);
          var moved = a.inId === v.id ? Math.abs(a.x - a.px) : 0;
          v.stir = Math.min(1, Math.max(v.stir || 0, 0.12) + moved * 0.022);
          stirEmit(v, v.stir, true, dt);
          a.inId = v.id;
        } else {
          a.inId = null;
          a.x = u.damp(a.x, wantX, 26, dt); a.y = u.damp(a.y, wantY, 26, dt);
          a.rot = u.damp(a.rot, 0.12 + u.clamp((a.x - a.px) / dt * 0.0004, -0.3, 0.3), 10, dt);
        }
      } else {
        a.x = u.damp(a.x, wantX, 26, dt); a.y = u.damp(a.y, wantY, 26, dt);
        var load = C.fill(a), src = null, tgt = null;
        if (load < 0.01) {
          src = findScoopSource(a.x, a.y);
          if (src) { a.dwell += dt; if (a.dwell > 0.13) { a.dwell = 0; doScoop(a, src); } } else a.dwell = 0;
        } else {
          if (a.srcId && !a.leftSrc) { var s0 = W.get(a.srcId); if (!s0 || !inMouthColumn(s0, a.x, a.y, 30, 200)) a.leftSrc = true; }
          tgt = findTipTarget(a.x, a.y, a);
          if (tgt) { a.dwell += dt; if (a.dwell > 0.16) { a.dwell = 0; doTip(a, tgt); a.leftSrc = false; a.srcId = tgt.id; } } else a.dwell = 0;
        }
        a.inId = src ? src.id : tgt ? tgt.id : null;
        a.rot = u.damp(a.rot, (a.tip > 0 ? 1.5 * a.tip : 0.1) + u.clamp((a.x - a.px) / dt * 0.0003, -0.25, 0.25), 12, dt);
      }
      a.px = a.x;
    }
  }
  /** Rührt von allein (derselbe Stab, dieselbe Wirkung wie von Hand). */
  W.autoStir = function (ref, seconds) {
    var it = resolve(ref);
    seconds = seconds > 0 ? Math.min(+seconds, 12) : 2.5;
    return new Promise(function (done) {
      if (!it || !stirrable(it)) { if (it) hint('Der Glasstab rührt nur in offenen Gefäßen, die gerade stehen.', 'info'); return done(); }
      if (tools.rod) { if (tools.rod.mode === 'leave') removeTool(tools.rod); else return done(); }
      var a = tools.rod = toolActor('rod'), d = def(it), m = geo.mouth(it), t = 0, ph = 0, fin = false;
      a.mode = 'auto'; a.x = it.x + 26; a.y = m.y - 40; a.alpha = 0; a.rot = 0.3; a.inId = it.id;
      var sx = a.x, sy = a.y;
      function end() { if (fin) return; fin = true; if (tools.rod === a) { a.mode = 'leave'; a.t = 0; a.inId = null; } done(); }
      addAnim(a, function (dt) {
        t += dt;
        if (!stirrable(it) && ph < 2) { ph = 2; t = 0; }
        m = geo.mouth(it);
        var bottom = it.y + d.innerBottom - 3, amp = Math.max(3, kit.widthAt(d.profile, 0.12) * d.innerW / 2 - 7);
        if (ph === 0) {
          var k = u.easeOutCubic(Math.min(1, t / 0.32));
          a.alpha = Math.min(1, t / 0.12);
          rodInVessel(a, it, u.lerp(sx, it.x, k), Math.max(m.y + 8, u.lerp(sy, bottom, k)), u.lerp(sx, it.x + 6, k));
          if (k < 0.45) { a.x = u.lerp(sx, it.x, k); a.y = u.lerp(sy, bottom, k); a.rot = 0.3 * (1 - k); }
          if (t >= 0.32) { ph = 1; t = 0; }
        } else if (ph === 1) {
          var w = Math.sin(t * 10.5);
          rodInVessel(a, it, it.x + w * amp, bottom - Math.abs(Math.cos(t * 10.5)) * 4, it.x + w * amp * 0.25 + 5);
          it.stir = 1;
          stirEmit(it, 1, true, dt);
          if (t >= seconds) { ph = 2; t = 0; }
        } else { end(); return true; }
        return false;
      }, function () { end(); if (tools.rod === a) removeTool(a); });
    });
  };
  W.armedTool = function () { return armed; };
  W.armTool = function (toolId) {
    var id = toolId && G.ITEM_TYPES[toolId] && G.ITEM_TYPES[toolId].kind === 'tool' ? toolId : null;
    if (id === armed) return;
    if (armed === 'spoon' && tools.spoon && tools.spoon.mode === 'hover') { spoonReturn(tools.spoon); tools.spoon.mode = 'leave'; tools.spoon.t = 0; }
    armed = id;
    G.emit('tool:armed', { tool: id });
    if (id === 'rod') hint('Tippe auf ein Gefäß, um darin zu rühren.', 'info');
    else if (id === 'spoon') hint('Tippe auf einen Behälter mit einem Feststoff, dann auf das Zielgefäß.', 'info');
  };
  /** Löffel im Tipp-Modus: schwebt zum Behälter, taucht ein bzw. kippt aus. */
  function spoonTap(o) {
    var a = tools.spoon;
    if (a && (a.mode === 'drag' || a.mode === 'auto')) return;
    if (a && a.mode === 'leave') { removeTool(a); a = null; }
    var load = a ? C.fill(a) : 0, scoop = load < 0.01;
    if (scoop ? !scoopable(o) : !(isContainer(o) && W.canReceive(o, null).ok && o.state === 'rest')) {
      hint(scoop ? 'Hier gibt es nichts zum Löffeln. Tippe auf einen Behälter mit einem Feststoff.' : (W.canReceive(o, null).reason || 'Tippe auf ein offenes Gefäß, um den Löffel zu leeren.'), 'info');
      return;
    }
    if (!a) { a = tools.spoon = toolActor('spoon'); var m0 = geo.mouth(o); a.x = m0.cx + 30; a.y = m0.y - 70; a.alpha = 0; }
    var m = geo.mouth(o), x0 = a.x, y0 = a.y, t = 0, did = false;
    var deepY = scoop ? Math.min(o.y - 8, Math.max(m.y + 14, geo.contentY(o) + 6)) : m.y - 12;
    a.mode = 'auto';
    addAnim(a, function (dt) {
      t += dt;
      a.alpha = Math.min(1, a.alpha + dt * 8);
      var k = u.easeInOutCubic(Math.min(1, t / 0.3));
      if (t < 0.3) { a.x = u.lerp(x0, m.cx, k); a.y = u.lerp(y0, m.y - 34, k) - 20 * Math.sin(Math.PI * k); a.rot = 0.1; }
      else if (t < 0.5) { a.y = u.lerp(m.y - 34, deepY, (t - 0.3) / 0.2); }
      else {
        if (!did) { did = true; if (scoop) doScoop(a, o); else { a.srcId = null; doTip(a, o); } }
        a.y = u.lerp(deepY, m.y - 40, Math.min(1, (t - 0.5) / 0.25));
        if (t >= 0.8) {
          if (C.fill(a) >= 0.01) a.mode = 'hover';        // beladen: wartet über dem Gefäß auf das Ziel
          else { a.mode = 'leave'; a.t = 0; }
          return true;
        }
      }
      return false;
    }, function () { spoonReturn(a); removeTool(a); });
  }

  /* ==========================================================================
   * Ausguss und Verkaufskiste
   * ======================================================================== */
  W.fixture = function (name) { return fixtures[name] || null; };
  W.requestSale = function (ref) {
    var it = resolve(ref), T = typeOf(it);
    if (!it || !T) return false;
    if (!(T.capacity > 0) || T.kind === 'machine') { hint('Geräte kannst du nicht verkaufen.', 'info'); return false; }
    if (C.isInfinite(it)) { hint('Vorratsbehälter gehören zum Labor. Fülle etwas in ein Gefäß um und verkaufe das.', 'info'); return false; }
    G.emit('sale:request', { item: it });
    return true;
  };
  function linesText(lines) {
    var parts = [];
    for (var i = 0; i < lines.length && i < 3; i++) parts.push(lines[i].name + ' (' + u.fmt(u.r1(lines[i].amount), 1) + ')');
    return parts.join(', ') + (lines.length > 3 ? ' …' : '');
  }
  /** Leert ein Gefäß sichtbar in den Ausguss; Proben verschwinden ganz. done({lines}) */
  function binDump(it, origin, done) {
    var T = typeOf(it), bin = fixtures.bin, d = def(it);
    function out(lines) { if (done) done({ lines: lines || [] }); }
    liftOff(it);
    if (T.kind === 'sample') {
      var name = kit.name(it), lines0 = (it.contents || []).map(function (c) { return { id: c.id, name: G.SUB[c.id] ? G.SUB[c.id].name : c.id, amount: c.amount, phase: c.phase }; });
      flyTo(it, bin.x, bin.y - bin.h + 12, 0.36, { arc: 46, rot: 0.5 }, function () {
        bin.bump = 1;
        if (G.fx) G.fx.emit('dust', bin.x, bin.y - bin.h + 6, { n: 6 });
        if (G.audio) G.audio.play('drop', { vol: 0.5 });
        W.remove(it);
        hint(name + ' entsorgt.', 'info');
        out(lines0);
      });
      return;
    }
    if (C.isEmpty(it)) { restore(it, origin, function () { out([]); }); hint('Das Gefäß ist schon leer.', 'info'); return; }
    var m = d.mouth || { x0: -d.w / 2, x1: d.w / 2, y: -d.h }, th = -2.05, c = Math.cos(th), sn = Math.sin(th);
    var lx = bin.x + 10, ly = bin.y - bin.h - 16, px = lx - (m.x0 * c - m.y * sn), py = ly - (m.x0 * sn + m.y * c);
    flyTo(it, px, py, 0.4, { arc: 30, rot: th }, function () {
      var kind = C.pourKind(it) || 'liquid', col = streamColor(it, kind), lines = C.empty(it), t = 0;
      bin.bump = 1;
      it.state = 'anim';
      G.emit('pour:start', { from: it, to: null, kind: kind === 'gas' ? 'gas' : kind });
      addAnim(it, function (dt) {
        t += dt;
        if (G.fx && t < 0.4) G.fx.emit(kind === 'liquid' ? 'stream' : 'grains', lx, ly, { n: 2, color: col, toY: bin.y - bin.h + 26, tx: bin.x, spread: 7 });
        if (t >= 0.55) {
          G.emit('pour:stop', { from: it });
          restore(it, origin, function () { out(lines); });
          hint('Weggeschüttet: ' + linesText(lines) + '.', 'info');
          return true;
        }
        return false;
      }, function (hard) { G.emit('pour:stop', { from: it }); if (!hard) { it.rot = 0; var sp = findSpot(it, origin.surface, origin.x); it.x = sp.x; settle(it, sp.s); } out(lines); });
    });
  }
  W.discard = function (ref) {
    var it = resolve(ref), T = typeOf(it);
    return new Promise(function (done) {
      if (!it || !T || it.state !== 'rest') return done({ lines: [] });
      if (!(T.capacity > 0) || T.kind === 'machine') { hint('Geräte gehören nicht in den Ausguss.', 'info'); return done({ lines: [] }); }
      if (C.isInfinite(it)) { hint('Vorratsbehälter gehören zum Labor – die kannst du nicht ausleeren.', 'info'); return done({ lines: [] }); }
      binDump(it, { x: it.x, y: it.y, surface: it.surface }, done);
    });
  };
  function updateFixtures(dt) {
    var v = view(), st = S(), cr = fixtures.crate, bin = fixtures.bin, k;
    var cx = Math.min(st.cam.x + v.w - G.CRATE_DX, st.world.w + 96), bx = Math.max(st.cam.x + G.BIN_DX, -86);
    cr.roll += (cx - cr.x) / 9; cr.x = cx; bin.x = bx;
    if (!hold || hold.kind !== 'item') { cr._hot = bin._hot = cr._soft = bin._soft = 0; }
    for (k in fixtures) {
      var f = fixtures[k];
      f.hot = u.damp(f.hot, f._hot || 0, 12, dt); f.soft = u.damp(f.soft, f._soft || 0, 8, dt);
      f.bump = Math.max(0, f.bump - dt * 2.4);
    }
    if (cr.lidT > 0) cr.lidT -= dt;
    cr.lid = u.damp(cr.lid, cr.lidT > 0 ? 1 : cr.hot > 0.5 ? 0.45 : 0, 10, dt);
  }

  /* ==========================================================================
   * Tippen
   * ======================================================================== */
  /** Was liegt unter dem Punkt? { kind:'item'|'fixture', item?, fixture?, part? } oder null */
  W.hitTest = function (wx, wy) {
    var v = view(), minHalf = 22 / v.scale, l = items(), best = null, bs = 1e9, i;
    for (i = 0; i < l.length; i++) {
      var it = l[i];
      if (it.state === 'anim' || it.state === 'gone') continue;
      var d = def(it), hw = Math.max((d.w || 40) / 2 + 5, minHalf), hh = Math.max((d.h || 40) / 2 + 5, minHalf);
      var dx = Math.abs(wx - it.x - (it._ox || 0)), dy = Math.abs(wy - (it.y + (it._oy || 0) - (d.h || 40) / 2));
      if (dx > hw || dy > hh) continue;
      var sc = Math.max(dx / hw, dy / hh);
      if (sc < bs) { bs = sc; best = it; }
    }
    if (best) {
      var out = { kind: 'item', item: best, part: null }, T = typeOf(best);
      if (T.kind === 'machine') {
        var md = mdef(best);
        if (md && md.switchHit && md.switchHit(best, wx - best.x, wy - best.y)) out.part = 'switch';
      }
      return out;
    }
    for (var k in fixtures) {
      var f = fixtures[k];
      if (Math.abs(wx - f.x) < f.w / 2 + 6 && wy > f.y - f.h - 10 && wy < f.y + 12) return { kind: 'fixture', fixture: f };
    }
    return null;
  };
  /** Ein Tipp in die Szene (Weltkoordinaten). */
  W.tap = function (wx, wy) {
    var hit = W.hitTest(wx, wy), s = W.selected();
    if (armed) {
      if (!hit || hit.kind !== 'item') { if (!hit) W.armTool(null); else hint('Tippe auf ein Gefäß.', 'info'); return; }
      if (armed === 'rod') W.autoStir(hit.item);
      else if (armed === 'spoon') spoonTap(hit.item);
      return;
    }
    if (!hit) { W.select(null); return; }
    if (hit.kind === 'fixture') {
      var f = hit.fixture;
      f.bump = 1;
      G.emit('fixture:tap', { fixture: f.name, item: s || null });
      if (f.name === 'crate') {
        if (s && isContainer(s) && typeOf(s).kind !== 'machine') W.requestSale(s);
        else hint('Zieh ein Gefäß auf die Kiste, um seinen Inhalt zu verkaufen.', 'info');
      } else hint('Zieh ein Gefäß auf den Ausguss, um es zu leeren.', 'info');
      return;
    }
    var it = hit.item, T = typeOf(it);
    if (T.kind === 'machine' && hit.part === 'switch' && G.machines) { G.machines.toggle(it.id); return; }
    if (s && s !== it && s.state === 'rest' && W.canPour(s) && isContainer(it)) {
      var r = W.canReceive(it, s);
      if (r.ok) { G.emit('pour:request', { from: s, to: it }); return; }
      if (G.ui && G.ui.picking) { hint(r.reason, 'warn'); return; }
    }
    if (s === it) { G.emit('examine:request', { item: it }); return; }
    W.select(it);
  };

  /* ==========================================================================
   * Knall, Erschütterung, Spuren
   * ======================================================================== */
  W.shakeOffset = function () {
    if (!(shake.t > 0)) return { x: 0, y: 0 };
    var k = shake.a * (shake.t / shake.d) * (G.reducedMotion ? 0.35 : 1);
    return { x: Math.sin(time * 71) * k, y: Math.cos(time * 57) * k * 0.7 };
  };
  W.shake = function (amp, dur) { if (amp * dur >= shake.a * shake.t) { shake.a = amp; shake.t = dur; shake.d = dur; } };
  function addDecal(dc) {
    var l = S().decals || (S().decals = []);
    l.push(dc);
    while (l.length > 28) l.shift();
    dirty();
  }
  function onBang(p) {
    var it = p && p.item, power = p && u.isNum(p.power) ? p.power : 1;
    if (!it || !typeOf(it)) return;
    var T = typeOf(it), bh = hostOf(it), inside = !!(bh && typeOf(bh) && typeOf(bh).contains);
    it._ovy = -(120 + 95 * power) * (inside ? 0.34 : 1); it._wob = 1; it._sv = (it._sv || 0) + u.rnd(-4, 4);
    it._rv = (it._rv || 0) + u.rnd(-1, 1) * power * (inside ? 0.5 : 1.6);
    if (inside) {                                   // geschlossenes Gerät: nur Erschütterung, nichts fliegt heraus
      if (power >= 2) W.shake(power >= 3 ? 12 : 5.5, power >= 3 ? 0.6 : 0.32);
      return;
    }
    if (power >= 2) {
      W.shake(power >= 3 ? 12 : 5.5, power >= 3 ? 0.6 : 0.32);
      var sy = it.state === 'rest' && surfaceInfo(it.surface) ? (hostOf(it) ? hostOf(it).y : it.y) : null;
      if (sy !== null) {
        var col = u.parseColor(C.mixColor(it));
        addDecal({ k: 'puddle', x: u.r1(it.x + u.rnd(-30, 30)), y: sy, r: u.r1(u.rnd(16, 26) * (power >= 3 ? 1.4 : 1)), c: u.css(col[0], col[1], col[2], 0.5), s: Math.floor(u.rnd(1000)) });
      }
    }
    if (power >= 3) {
      addDecal({ k: 'soot', x: u.r1(it.x + u.rnd(-12, 12)), y: u.r1(it.y - (T.h || 60) - 46), r: u.r1(u.rnd(54, 74)), s: Math.floor(u.rnd(1000)) });
      if (!C.isInfinite(it)) {
        var lost = C.spill(it, 0.7);
        if (lost.length) hint('Bumm! Der größte Teil des Inhalts ist herausgeflogen.', 'warn');
      }
    }
  }
  G.on('bang', onBang);
  G.on('sale', function () { fixtures.crate.lidT = 1.1; fixtures.crate.bump = 1; });
  G.on('overflow', function (p) { if (p && p.item) p.item._wob = 1; });

  /* ==========================================================================
   * Pro Bild: Physik der Gegenstände, Schwappen, Hervorhebungen
   * ======================================================================== */
  function updateItems(dt) {
    var l = items(), i, it, T, sel = W.selected();
    var hi = hold && hold.kind === 'item' ? hold.item : null, ht = hold && hold.kind === 'tool' ? hold.tool : null;
    var holdPours = hi && W.canPour(hi), picking = !!(G.ui && G.ui.picking);
    var src = holdPours ? hi : (!hold && sel && sel.state === 'rest' && W.canPour(sel) ? sel : null);
    for (i = 0; i < l.length; i++) {
      it = l[i]; T = typeOf(it);
      if (!T) continue;
      if (it.state === 'fall') {
        var s = surfaceInfo(it._land) || surfaceInfo('table');
        if (s.host && s.host.state !== 'rest') { s = surfaceInfo('table'); it._land = 'table'; it.surface = 'table'; }
        it.vy += GRAV * dt; it.y += it.vy * dt;
        if (it.rot) { it.rot = u.damp(it.rot, 0, 22, dt); it._rv = 0; if (Math.abs(it.rot) < 0.004) it.rot = 0; }
        if (it.y >= s.y) {
          it.y = s.y;
          if (!it._bounced && it.vy > 330) { it._bounced = true; impact(it, it.vy); it.vy = -it.vy * 0.2; }
          else { if (!it._bounced) impact(it, Math.max(60, it.vy)); settle(it, s); }
        }
      } else if (it.state === 'rest') {
        var host = hostOf(it);
        if (typeof it.surface === 'string' && it.surface.indexOf('machine:') === 0) {
          var MT = typeOf(host);
          if (!host || !MT || !MT.top) { it.state = 'fall'; it._land = 'table'; it.surface = 'table'; it.vy = 0; it._bounced = false; }
          else { it.x = host.x; it.y = host.y + MT.top.y; it._ox = host._ox || 0; }
        }
        // Nachwippen
        if (it.rot || it._rv) {
          it._rv = ((it._rv || 0) - it.rot * 420 * dt) * Math.exp(-13 * dt);
          it.rot += it._rv * dt;
          if (Math.abs(it.rot) < 0.002 && Math.abs(it._rv) < 0.03) { it.rot = 0; it._rv = 0; }
        }
        if (!host && it._ox) { it._ox = u.damp(it._ox, 0, 13, dt); if (Math.abs(it._ox) < 0.2) it._ox = 0; }
      }
      // sichtbarer Hüpfer (Knall)
      if (it._ovy || it._oy) {
        it._ovy = (it._ovy || 0) + GRAV * 0.7 * dt; it._oy = (it._oy || 0) + it._ovy * dt;
        if (it._oy >= 0) { it._oy = 0; it._ovy = it._ovy > 260 ? -it._ovy * 0.25 : 0; }
      }
      if (it._shake > 0) it._shake = Math.max(0, it._shake - dt);
      if (!(T.capacity > 0) && T.kind !== 'machine') continue;
      // Schwappen: Feder, angeregt durch waagerechte Beschleunigung
      var vx = it.state === 'held' || it.state === 'pour' ? it.vx || 0 : 0, ax = (vx - (it._pvx || 0)) / dt;
      it._pvx = vx;
      it._sv = ((it._sv || 0) + (-(it._slosh || 0) * 150 - u.clamp(ax, -9000, 9000) * 0.0016) * dt) * Math.exp(-4.2 * dt);
      it._slosh = u.clamp((it._slosh || 0) + it._sv * dt, -0.38, 0.38);
      if (Math.abs(it._slosh) < 0.0005 && Math.abs(it._sv) < 0.005) { it._slosh = 0; it._sv = 0; }
      if (it._wob > 0) it._wob = Math.max(0, it._wob - dt * 1.6);
      // Rühren klingt ab; Wirbel folgt weich
      if (it.stir > 0) it.stir = Math.max(0, it.stir - 1.5 * dt);
      var ms = G.machines && G.machines.envFor ? (G.machines.envFor(it).stirring || 0) : (it.stir || 0);
      it._vortex = u.damp(it._vortex || 0, Math.max(it.stir || 0, ms), 5, dt);
      if (it._vortex < 0.004) it._vortex = 0;
      it._spin = ((it._spin || 0) + dt * (4 + 22 * it._vortex)) % 6283.18;
      // Hervorhebung der Öffnung
      var h2 = 0;
      if (it.state === 'rest' && T.capacity > 0) {
        if (src && src !== it && W.canReceive(it, src).ok) h2 = hold && hold.pour && hold.pour.to === it ? 2 : (hold && hold.cand === it ? 2 : 1);
        else if (ht && ht.type === 'rod' && stirrable(it)) h2 = ht.inId === it.id ? 2 : 1;
        else if (ht && ht.type === 'spoon') {
          if (C.fill(ht) < 0.01 ? scoopable(it) : (W.canReceive(it, null).ok && !C.isInfinite(it))) h2 = ht.inId === it.id ? 2 : 1;
        } else if (armed === 'rod' && stirrable(it)) h2 = 1;
        else if (armed === 'spoon') {
          var sp = tools.spoon, loaded = sp && C.fill(sp) >= 0.01;
          if (loaded ? W.canReceive(it, null).ok && !C.isInfinite(it) : scoopable(it)) h2 = 1;
        }
      }
      it._hi = h2;
      it._pick = h2 > 0 && !hold && (picking || !!armed);
    }
  }

  W.update = function (dt) {
    if (!(dt > 0)) return;
    time += dt;
    if (shake.t > 0) shake.t = Math.max(0, shake.t - dt);
    updateCamera(dt);
    updateFixtures(dt);
    updateHold(dt);
    updateTools(dt);
    updateAnims(dt);
    for (var i = pours.length - 1; i >= 0; i--) { pours[i].flow -= dt; }
    updateItems(dt);
  };
  W.time = function () { return time; };
  /** Läuft gerade etwas ab (Flug, Fall, Gießen)? – für Tests und zum Abwarten. */
  W.busy = function () {
    if (hold || anims.length || pours.length) return true;
    var l = items();
    for (var i = 0; i < l.length; i++) if (l[i].state !== 'rest' || Math.abs(l[i].rot || 0) > 0.03 || l[i]._oy) return true;
    for (var k in tools) return true;
    return false;
  };

  /* ==========================================================================
   * Neu aufbauen (nach dem Laden) und Aufräumen
   * ======================================================================== */
  function clearTransient(it) {
    it.state = 'rest'; it.rot = 0; it.vx = 0; it.vy = 0; it.stir = 0;
    it._ox = it._oy = it._ovy = it._rv = it._sv = it._slosh = it._wob = it._vortex = it._shake = 0;
    it._land = null; it._dx = null; it._hi = 0; it._pick = false; it._bounced = false;
  }
  /** Bringt den geladenen Spielstand in einen sauberen, ruhenden Zustand. */
  W.reset = function () {
    var i, l;
    hold = null; armed = null; camTo = null; camV = 0;
    cancelAnims(null, true);
    for (i = pours.length - 1; i >= 0; i--) endPour(pours[i]);
    pours.length = 0; tools = {};
    l = items();
    var placed = [], guests = [];
    for (i = 0; i < l.length; i++) {
      var it = l[i];
      clearTransient(it);
      if (typeof it.surface === 'string' && it.surface.indexOf('machine:') === 0) { guests.push(it); continue; }
      var s = (isMachine(it) ? null : surfaceInfo(it.surface)) || surfaceInfo(typeOf(it) && typeOf(it).kind === 'stock' ? 'shelf' : 'table');
      it.surface = '_new'; it.y = s.y;
      placed.push([it, s]);
    }
    for (i = 0; i < placed.length; i++) {
      var p = placed[i], spot;
      p[0].surface = p[1].name;
      var x = freeX(p[1], (def(p[0]).w || 40) / 2, p[0].x, p[0]);
      if (x === null) { spot = findSpot(p[0], p[1].name === 'table' ? 'shelf' : 'table', p[0].x); p[0].surface = spot.s.name; p[0].y = spot.s.y; x = spot.x; }
      p[0].x = x;
    }
    var taken = {};
    for (i = 0; i < guests.length; i++) {
      var g = guests[i], host = hostOf(g);
      if (host && !taken[host.id] && machineAccepts(host, g)) { taken[host.id] = true; g.x = host.x; g.y = host.y + typeOf(host).top.y; }
      else { var sp = findSpot(g, 'table', g.x); g.surface = sp.s.name; g.x = sp.x; g.y = sp.s.y; }
    }
    if (selId && !W.get(selId)) selId = null;
    selId = null;
    G.emit('item:select', null);
    W.clampCam();
    updateFixtures(0.016);
  };
  /**
   * Labor aufräumen: Spuren und Teilchen weg, alles ordentlich zurück an
   * seinen Platz. opts.samples: Proben entfernen; opts.empty: Gefäße leeren.
   */
  W.tidy = function (opts) {
    opts = opts || {};
    var st = S(), l, i, it, T;
    W.cancelHold();
    cancelAnims(null, true);
    for (i = pours.length - 1; i >= 0; i--) endPour(pours[i]);
    tools = {}; if (armed) W.armTool(null);
    st.decals = [];
    if (G.fx && G.fx.clear) G.fx.clear();
    l = items().slice();
    for (i = 0; i < l.length; i++) {
      it = l[i]; T = typeOf(it);
      if (!T) continue;
      if (opts.samples && T.kind === 'sample') { W.remove(it); continue; }
      if (opts.empty && T.capacity > 0 && !C.isInfinite(it)) C.empty(it);
      if (T.kind === 'machine' && it.on && G.machines) G.machines.toggle(it.id);
    }
    if (G.save && G.save.repair) G.save.repair();
    l = items();
    var order = { stock: 0, machine: 1, vessel: 2, sample: 3 }, list = l.slice();
    list.sort(function (a, b) {
      var ka = order[typeOf(a).kind] == null ? 4 : order[typeOf(a).kind], kb = order[typeOf(b).kind] == null ? 4 : order[typeOf(b).kind];
      return ka - kb || a.x - b.x;
    });
    for (i = 0; i < list.length; i++) { clearTransient(list[i]); list[i].surface = '_new'; }
    var cur = { shelf: 62, table: 84 };
    for (i = 0; i < list.length; i++) {
      it = list[i]; T = typeOf(it);
      var name = T.kind === 'stock' ? 'shelf' : 'table', s = surfaceInfo(name), hw = (def(it).w || 40) / 2;
      var want = cur[name] + hw, x = want <= s.x1 - hw ? freeX(s, hw, want, it) : null;
      if (x === null) { var spot = findSpot(it, name === 'table' ? 'shelf' : 'table', s.x0 + hw); s = spot.s; x = spot.x; }
      else cur[name] = x + hw + (T.kind === 'sample' ? 8 : 16);
      it.surface = s.name; it.x = x; it.y = s.y;
    }
    W.select(null);
    st.cam.x = 0; W.clampCam();
    dirty();
    G.emit('tidy', {});
  };

  /* ==========================================================================
   * Proben
   * ======================================================================== */
  G.samples = G.samples || {};
  /** 20 Einheiten eines Elements im passenden Probenbehälter, auf dem Tisch. */
  G.samples.create = function (sym) {
    var s = G.SUB[sym];
    if (!s || s.kind !== 'element') return null;
    return W.spawn('sample', { el: sym });
  };
  G.samples.count = function () { return countKind('sample'); };

  G.on('state:load', function () { W.reset(); });
  G.on('world:expand', function () { W.clampCam(); });
})(window.G = window.G || {});
