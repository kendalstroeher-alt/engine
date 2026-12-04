/* ============================================================================
 * 99. START · Reihenfolge beim Hochfahren, Größe, Hauptschleife, G.dev
 *
 *    Ablauf pro Bild:  Geräte -> Welt (Hand, Gießen, Flug) -> Chemie in festen
 *    Schritten (1/30 s, mit der Umgebung aus G.machines.envFor) -> Effekte ->
 *    Zeichnen -> gelegentlich speichern.
 *    Ist die Seite verborgen, ruht alles; beim Verbergen wird gesichert.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;
  var STEP = 1 / 30;
  var raf = 0, last = 0, acc = 0, running = false, booted = false, sizeN = 0;
  var seen = {};

  function report(where, e) {
    var key = where + '|' + (e && e.message ? e.message : e);
    if (seen[key]) return;
    seen[key] = true;
    try { console.error('[ELEMENTS] ' + where + ':', e && e.stack ? e.stack : e); } catch (e2) { /* egal */ }
  }

  /* ---- Simulation ----------------------------------------------------------- */
  function chemStep(dt) {
    var l = G.world.items(), T = G.ITEM_TYPES, C = G.chem, M = G.machines;
    for (var i = 0; i < l.length; i++) {
      var it = l[i], d = T[it.type];
      if (!d || !(d.capacity > 0) || it.state === 'gone') continue;
      try { C.tick(it, dt, M.envFor(it)); } catch (e) { report('Chemie (' + it.type + ')', e); }
    }
  }
  /** Ein Zeitschritt für alles außer dem Zeichnen. */
  function sim(dt) {
    try { G.machines.tick(dt); } catch (e) { report('Geräte', e); }
    try { G.world.update(dt); } catch (e2) { report('Welt', e2); }
    acc += dt;
    var n = 0;
    while (acc >= STEP - 1e-9 && n < 4) { chemStep(STEP); acc -= STEP; n++; }
    if (acc > STEP) acc = 0;                      // nie aufstauen
    try { G.fx.update(dt); } catch (e3) { report('Effekte', e3); }
  }

  /* ---- Größe ------------------------------------------------------------------ */
  function checkSize(force) {
    var c = G.render.canvas(), v = G.view;
    if (!c) return;
    var w = Math.round(c.clientWidth), h = Math.round(c.clientHeight), dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (force || !v || (w > 0 && h > 0 && (Math.abs(w - v.cssW) > 0 || Math.abs(h - v.cssH) > 0 || dpr !== v.dpr))) G.render.resize();
  }
  function onResize() {
    checkSize(true);
    setTimeout(function () { checkSize(true); }, 120);     // iOS meldet die neue Größe oft erst nach der Drehung
    setTimeout(function () { checkSize(true); }, 420);
  }

  /* ---- Hauptschleife ------------------------------------------------------------ */
  function frame(ts) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(frame);
    var dt = last ? (ts - last) / 1000 : 1 / 60;
    last = ts;
    if (!(dt > 0)) return;
    if (dt > 0.25) dt = 1 / 60;                   // nach einer Pause nicht nachholen
    else if (dt > 0.05) dt = 0.05;
    if (++sizeN >= 20) { sizeN = 0; try { checkSize(false); } catch (e0) { report('Größe', e0); } }
    sim(dt);
    try { G.render.frame(ts / 1000); } catch (e) { report('Zeichnen', e); }
    try { G.save.tick(); } catch (e2) { report('Speichern', e2); }
    if (!G.ready) { G.ready = true; G.emit('ready'); }
  }
  function start() {
    if (running) return;
    running = true; last = 0;
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  function onVisibility() {
    if (document.hidden) {
      stop();
      try { G.save.flush(); } catch (e) { report('Speichern', e); }
    } else start();
  }

  /* ---- Schriften: Canvas-Text wartet nicht von allein auf Webfonts --------------- */
  function loadFonts() {
    function refresh() {
      if (G.art && G.art.fontsChanged) G.art.fontsChanged();
      G.render.invalidate();
    }
    try {
      if (!document.fonts || !document.fonts.load) return;
      var jobs = [
        document.fonts.load('600 16px "Fredoka"'), document.fonts.load('700 16px "Fredoka"'),
        document.fonts.load('500 16px "Fredoka"'), document.fonts.load('700 16px "Caveat"'), document.fonts.load('16px "Caveat"'),
      ];
      Promise.all(jobs.map(function (p) { return p.then(null, function () { return null; }); })).then(refresh);
      if (document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(refresh, function () {});
    } catch (e) { /* Ersatzschriften sind vorgesehen */ }
  }

  function watchMotion() {
    try {
      var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      G.reducedMotion = !!mq.matches;
      var on = function (e) { G.reducedMotion = !!e.matches; };
      if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on);
    } catch (e) { G.reducedMotion = false; }
  }

  /* ---- Hochfahren ----------------------------------------------------------------- */
  function boot() {
    if (booted) return;
    var canvas = document.getElementById('stage');
    if (!canvas || !G.state || !G.world || !G.render) return;
    booted = true;
    watchMotion();
    G.render.init(canvas);
    try { G.world.reset(); } catch (e) { report('Welt aufbauen', e); }
    G.input.init(canvas);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (window.visualViewport && window.visualViewport.addEventListener) window.visualViewport.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', function () { try { G.save.flush(); } catch (e) { /* egal */ } });
    window.addEventListener('pageshow', function () { if (!document.hidden) start(); });
    G.on('state:load', function () {
      // Der Spielstand wurde ersetzt (Neustart, Moduswechsel, Import): Welt und Bild neu aufsetzen.
      try { G.world.reset(); } catch (e) { report('Welt aufbauen', e); }
      G.render.invalidate();
    });
    G.on('hint', function (p) {
      if (G.ui && typeof G.ui.toast === 'function') return;        // die Oberfläche zeigt Hinweise selbst
      if (p && p.text) console.debug('[Hinweis] ' + p.text);
    });
    loadFonts();
    try { G.emit('boot'); } catch (e2) { report('Start', e2); }
    checkSize(true);
    if (!document.hidden) start();
    else { try { G.render.frame(0); } catch (e3) { report('Zeichnen', e3); } G.ready = true; G.emit('ready'); }
  }

  /* ---- G.dev: Hilfen für Tests und zum Ausprobieren --------------------------------- */
  function itemOf(ref) { return ref && typeof ref === 'object' ? ref : G.world.get(ref); }
  G.dev = {
    /** Überblick über den Spielstand (nur Kopien). */
    snapshot: function () {
      var st = G.state, hold = G.world.holding(), sel = G.world.selected();
      return {
        mode: st.mode, money: st.money, totalEarned: st.totalEarned, level: st.level, worldW: st.world.w,
        cam: u.r2(st.cam.x), view: G.view ? { w: u.r2(G.view.w), cssW: G.view.cssW, cssH: G.view.cssH, scale: G.view.scale } : null,
        selected: sel ? sel.id : null, holding: hold ? (hold.item ? hold.item.id : hold.tool ? hold.tool.type : null) : null,
        busy: G.world.busy(), particles: G.fx.count(), decals: (st.decals || []).length,
        owned: u.clone(st.owned),
        items: st.items.map(function (it) {
          return {
            id: it.id, type: it.type, x: u.r2(it.x), y: u.r2(it.y), state: it.state, surface: it.surface, on: it.on, el: it.el, sub: it.sub,
            rot: u.r2(it.rot || 0), temp: Math.round(it.temp),
            contents: (it.contents || []).map(function (c) { return { id: c.id, amount: u.r2(c.amount), phase: c.phase }; }),
          };
        }),
      };
    },
    /** Fensterkoordinaten (CSS-Pixel) der sichtbaren Mitte eines Gegenstands – oder null. */
    screenPos: function (ref) {
      var it = itemOf(ref);
      return it ? G.render.screenPos(it) : null;
    },
    /** Erster Gegenstand eines Typs; optional mit Stoff/Element (find('stock', 'h2o')). */
    find: function (type, what) {
      var l = G.state.items;
      for (var i = 0; i < l.length; i++) {
        if (l[i].type !== type) continue;
        if (what === undefined || l[i].sub === what || l[i].el === what) return l[i];
      }
      return null;
    },
    spawn: function (type, opts) { return G.world.spawn(type, opts); },
    /** Sofortiges Umfüllen ohne Animation. Rückgabe: bewegte Menge. */
    pour: function (fromRef, toRef, amount) {
      var a = itemOf(fromRef), b = itemOf(toRef);
      if (!a || !b) return 0;
      var moved = G.chem.transfer(a, b, amount === undefined ? Infinity : amount);
      var T = G.ITEM_TYPES[a.type];
      if (moved > 0 && T && T.kind === 'sample' && G.chem.isEmpty(a)) G.world.remove(a);
      return moved;
    },
    /** Lässt die Simulation `seconds` Sekunden weiterlaufen, ohne zu zeichnen. Rückgabe: Schritte. */
    ff: function (seconds) {
      var n = Math.max(0, Math.min(36000, Math.round((+seconds || 0) / STEP)));
      for (var i = 0; i < n; i++) sim(STEP);
      return n;
    },
    money: function (n) {
      var st = G.state;
      if (st.mode !== 'creative' && n !== undefined && u.isNum(+n)) {
        st.money = u.r2(Math.max(0, +n));
        if (G.save) G.save.dirty = true;
        G.emit('money', { money: st.money, delta: 0, why: 'dev' });
      }
      return st.money;
    },
    /** Spielstand des aktuellen Modus (oder 'tycoon' | 'creative' | 'all') neu beginnen. */
    reset: function (mode) { return G.save.reset(mode); },
    /** Fensterkoordinaten der Verkaufskiste ('crate') bzw. des Ausgusses ('bin'): Punkt zum Darauf-Ablegen. */
    fixture: function (name) {
      var f = G.world.fixture(name);
      if (!f) return null;
      var p = G.render.worldToClient(f.x, f.y - f.h * 0.55);
      return { x: p.x, y: p.y, w: f.w * G.view.scale, h: f.h * G.view.scale };
    },
    /** Bild sofort neu zeichnen (z. B. direkt vor einem Bildschirmfoto). */
    draw: function () { try { G.render.frame(((typeof performance !== 'undefined' ? performance.now() : Date.now())) / 1000); } catch (e) { report('Zeichnen', e); } },
    step: sim,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.G = window.G || {});
