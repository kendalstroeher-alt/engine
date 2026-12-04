/* ============================================================================
 * 6. EINGABE · Zeiger (Finger, Stift, Maus) auf der Szene
 *
 *    Ein Zeiger zur Zeit. Aus einem Druck wird
 *      · ein Tipp        (kaum bewegt, kurz)            -> G.world.tap
 *      · ein Griff       (auf einem Gegenstand bewegt
 *                         oder kurz gehalten)           -> G.world.grab / moveHold / release
 *      · ein Schwenk     (auf dem Hintergrund bewegt)   -> G.world.panBy / fling
 *      · ein Werkzeug    (von einem Chip der Leiste)    -> G.world.beginTool
 *    Abgebrochene Gesten (pointercancel, verlorene Bindung, Fensterwechsel)
 *    stellen den gehaltenen Gegenstand immer sicher ab – nichts bleibt hängen.
 *
 *    G.input.init(canvas)                  einmal beim Start
 *    G.input.beginToolDrag(toolId, event)  Werkzeug folgt ab jetzt diesem Zeiger
 *    G.input.enabled(bool?) -> bool        Szene sperren/freigeben (Abfrage ohne Argument)
 *    G.input.active() -> 'tap?'|'drag'|'pan'|'tool'|null
 * ========================================================================== */
(function (G) {
  'use strict';
  var I = G.input = G.input || {};
  var canvas = null, on = true, P = null, inited = false, rect = null, hoverT = 0;
  var HOLD_MS = 300;                       // so lange still gedrückt = aufnehmen

  function W() { return G.world; }
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function slop(type) { return type === 'mouse' ? 5 : 10; }
  function measure() { rect = canvas.getBoundingClientRect(); return rect; }
  function local(e) {
    var r = rect || measure();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function unlockAudio() { try { if (G.audio && G.audio.unlock) G.audio.unlock(); } catch (e) { /* Ton ist nie Pflicht */ } }
  function setDragging(flag) {
    if (!canvas) return;
    if (flag) canvas.classList.add('is-dragging'); else canvas.classList.remove('is-dragging');
  }
  function capture(id) { try { if (canvas.setPointerCapture) canvas.setPointerCapture(id); } catch (e) { /* nicht schlimm */ } }
  function uncapture(id) { try { if (canvas.hasPointerCapture && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch (e) { /* egal */ } }
  function clearTimer() { if (P && P.timer) { clearTimeout(P.timer); P.timer = 0; } }

  /** Beendet die laufende Geste ohne Wirkung (sicher abstellen). */
  function abort() {
    var p = P;
    if (!p) { if (W() && W().holding()) W().cancelHold(); setDragging(false); return; }
    clearTimer();
    P = null;
    p.done = true;
    if (W().holding()) W().cancelHold();
    uncapture(p.id);
    setDragging(false);
  }

  function startGrab(p) {
    var hit = p.hit;
    if (!hit || hit.kind !== 'item' || !hit.item) return false;
    if (!W().grab(hit.item, p.x, p.y, p.type)) return false;
    p.mode = 'drag';
    setDragging(true);
    return true;
  }

  function down(e) {
    if (!inited || !on) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    unlockAudio();
    if (P) {
      // Ein neuer Hauptzeiger kann nur beginnen, wenn der alte weg ist – dann wurde dessen Ende verschluckt.
      if (e.pointerId === P.id || !e.isPrimary) return;
      abort();
    }
    if (W().holding()) W().cancelHold();
    measure();
    var q = local(e), w = W().toWorld(q.x, q.y);
    var p = P = {
      id: e.pointerId, type: e.pointerType || 'mouse', mode: 'tap?',
      x0: q.x, y0: q.y, x: q.x, y: q.y, t0: nowMs(), far: 0,
      hit: W().hitTest(w.x, w.y), lx: q.x, lt: nowMs(), v: 0, timer: 0, done: false, held: false,
    };
    capture(e.pointerId);
    if (p.hit && p.hit.kind === 'item' && p.hit.part !== 'switch') {
      p.timer = setTimeout(function () {
        p.timer = 0;
        if (P !== p || p.mode !== 'tap?' || !on) return;
        p.hit = W().hitTest(W().toWorld(p.x, p.y).x, W().toWorld(p.x, p.y).y) || p.hit;
        if (p.hit.kind === 'item' && startGrab(p)) p.held = true;
      }, HOLD_MS);
    }
    if (e.cancelable && e.pointerType !== 'mouse') e.preventDefault();
  }

  function move(e) {
    var p = P;
    if (!p) { hover(e); return; }
    if (e.pointerId !== p.id) return;
    if (p.type === 'mouse' && e.buttons === 0 && e.type === 'pointermove') { finish(e, true); return; }   // Loslassen außerhalb verpasst
    var q = local(e), t = nowMs();
    var dx = q.x - p.x;
    p.x = q.x; p.y = q.y;
    var dist = Math.abs(q.x - p.x0) + Math.abs(q.y - p.y0);
    if (dist > p.far) p.far = dist;

    if (p.mode === 'tap?' && p.far > slop(p.type)) {
      clearTimer();
      if (!startGrab(p)) { p.mode = 'pan'; setDragging(true); }
    }
    if (p.mode === 'drag' || p.mode === 'tool') {
      W().moveHold(q.x, q.y);
    } else if (p.mode === 'pan') {
      var sc = (G.view && G.view.scale) || 1;
      W().panBy(-dx / sc);
      var dtm = Math.max(1, t - p.lt);
      var inst = (-(q.x - p.lx) / sc) / (dtm / 1000);
      p.v = p.v * 0.6 + inst * 0.4;
      p.lx = q.x; p.lt = t;
    }
    if (e.cancelable && p.type !== 'mouse') e.preventDefault();
  }

  function finish(e, cancelled) {
    var p = P;
    if (!p || (e && e.pointerId !== undefined && e.pointerId !== p.id)) return;
    clearTimer();
    P = null;
    p.done = true;
    if (e && e.clientX !== undefined && !cancelled) { var q = local(e); p.x = q.x; p.y = q.y; }
    var world = W();
    if (cancelled) {
      if (world.holding()) world.cancelHold();
    } else if (p.mode === 'tap?') {
      if (world.holding()) world.cancelHold();
      var w = world.toWorld(p.x, p.y);
      world.tap(w.x, w.y);
    } else if (p.mode === 'drag' || p.mode === 'tool') {
      world.moveHold(p.x, p.y);
      var it = p.mode === 'drag' && p.hit ? p.hit.item : null;
      world.release();
      // Nur gehalten, nicht bewegt: zählt wie ein (langer) Tipp – der Gegenstand wird gewählt.
      if (it && p.held && p.far <= slop(p.type) && it.state !== 'gone' && world.selected() !== it) world.select(it);
    } else if (p.mode === 'pan') {
      if (nowMs() - p.lt < 90 && Math.abs(p.v) > 60) world.fling(p.v);
    }
    uncapture(p.id);
    setDragging(false);
  }

  function up(e) { finish(e, false); }
  function cancel(e) { finish(e, true); }
  function lost(e) {
    // Kommt nach einem normalen pointerup ebenfalls – dann ist P schon leer. Sonst wurde uns der Zeiger entzogen.
    if (P && e.pointerId === P.id && !P.done) {
      var p = P;
      setTimeout(function () { if (P === p) finish({ pointerId: p.id }, true); }, 0);
    }
  }

  /** Mauszeiger ohne Druck: zeigt, was sich greifen lässt. */
  function hover(e) {
    if (!on || e.pointerType !== 'mouse' || e.target !== canvas) return;
    var t = nowMs();
    if (t - hoverT < 60) return;
    hoverT = t;
    measure();
    var q = local(e), w = W().toWorld(q.x, q.y), hit = W().hitTest(w.x, w.y);
    var cur = !hit ? 'default' : (hit.kind === 'fixture' || hit.part === 'switch' || W().armedTool()) ? 'pointer' : 'grab';
    if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
  }

  function key(e) {
    if (e.key !== 'Escape' || !on) return;
    if (P) abort();
    else if (W().armedTool()) W().armTool(null);
    else if (W().selected()) W().select(null);
  }

  function wheel(e) {
    if (!on || P) return;
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (e.deltaMode === 1) d *= 30;
    if (!d) return;
    W().panBy(d / ((G.view && G.view.scale) || 1));
    if (e.cancelable) e.preventDefault();
  }

  I.init = function (el) {
    if (inited || !el) return;
    canvas = el; inited = true;
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('lostpointercapture', lost);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', abort);
    document.addEventListener('visibilitychange', function () { if (document.hidden) abort(); });
    window.addEventListener('pagehide', abort);
    window.addEventListener('keydown', key);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('dragstart', function (e) { e.preventDefault(); });
    // iOS: Zoom-Gesten und Doppeltipp-Zoom gehören nicht in ein Spiel.
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    canvas.addEventListener('touchstart', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener('resize', function () { rect = null; });
    window.addEventListener('scroll', function () { rect = null; }, true);
  };

  /**
   * Ein Werkzeug aus der Leiste folgt ab sofort dem Zeiger des übergebenen
   * Ereignisses (pointerdown oder pointermove des Chips). Rückgabe: true, wenn
   * das Werkzeug jetzt in der Hand ist.
   */
  I.beginToolDrag = function (toolId, e) {
    if (!inited || !on || !e) return false;
    unlockAudio();
    if (P) abort();
    measure();
    var q = local(e);
    if (!W().beginTool(toolId, q.x, q.y, e.pointerType || 'mouse')) return false;
    var id = e.pointerId !== undefined ? e.pointerId : 1;
    P = {
      id: id, type: e.pointerType || 'mouse', mode: 'tool',
      x0: q.x, y0: q.y, x: q.x, y: q.y, t0: nowMs(), far: 99,
      hit: null, lx: q.x, lt: nowMs(), v: 0, timer: 0, done: false, held: false,
    };
    capture(id);
    setDragging(true);
    return true;
  };

  /** Szene sperren (z. B. solange ein Blatt offen ist) oder freigeben. */
  I.enabled = function (flag) {
    if (flag === undefined) return on;
    flag = !!flag;
    if (!flag && on) { on = false; abort(); if (canvas) canvas.style.cursor = 'default'; }
    else on = flag;
    return on;
  };

  I.active = function () { return P ? P.mode : null; };
  I.cancel = abort;
})(window.G = window.G || {});
