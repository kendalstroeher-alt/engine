/* ============================================================================
 * 4b. GERÄTE · Verzeichnis (G.machines) und der Magnetrührer
 *
 *    Ein Gerät ist ein Gegenstand mit kind:'machine'. Sein Verhalten meldet
 *    es hier an – weitere Geräte (Heizplatte, Brenner, Reaktionskammer,
 *    Schmelzofen …) kommen ohne Änderung an Welt oder Hauptschleife dazu:
 *
 *    G.machines.register(typeId, {
 *      accepts(machine, item) -> bool        darf das auf der Platte stehen? (Standard: Gefäße)
 *      env(machine, vessel)   -> {…}|null    Umgebung für das Gefäß auf der Platte
 *                                            (stirring 0..1, heating °C, flame, spark, closed, device)
 *      ownEnv(machine)        -> {…}|null    Umgebung für den EIGENEN Inhalt des Geräts
 *                                            (Typ mit capacity: Kammer, Ofen) – z. B. { closed:true, device:'chamber', spark }
 *      receives(machine, from)-> true|{ok,reason}   darf man in das Gerät hineingießen?
 *      tick(machine, dt, guest)              pro Bild (Zustand, Ereignisse, Animation)
 *      toggle(machine) -> bool               eigenes Schalten (Standard: machine.on umkehren)
 *      switchHit(machine, lx, ly) -> bool    liegt ein Tipp (lokale Koordinaten) auf dem Schalter?
 *      actions(machine) -> [{ id, label, icon, primary?, run }]   für die Aktionskarte
 *      deco: 'stirbar'                       Zusatz, den das Gefäß auf der Platte zeigt
 *      onPlace(machine, item), onLift(machine, item)
 *    })
 *    Die Hauptschleife fragt für jedes Gefäß G.machines.envFor(item) und gibt
 *    das Ergebnis an G.chem.tick weiter.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u;
  var M = G.machines = G.machines || {};
  var defs = {};

  function typeOf(it) { return it ? G.ITEM_TYPES[it.type] : null; }
  function resolve(ref) { return ref && typeof ref === 'object' ? ref : (G.world ? G.world.get(ref) : null); }

  M.register = function (typeId, def) { defs[typeId] = def || {}; return defs[typeId]; };
  M.get = function (typeId) { return defs[typeId] || null; };
  M.hostOf = function (item) { return G.world.hostOf(item); };
  M.guestOf = function (machine) { return G.world.guestOf(machine); };

  /** Schaltet ein Gerät um. Rückgabe: neuer Zustand (an = true). */
  M.toggle = function (ref) {
    var m = resolve(ref), T = typeOf(m);
    if (!m || !T || T.kind !== 'machine') return false;
    var d = defs[m.type];
    if (d && typeof d.toggle === 'function') m.on = !!d.toggle(m);
    else if (T.switchable) m.on = !m.on;
    else return !!m.on;
    if (G.save) G.save.dirty = true;
    G.emit('machine:toggle', { item: m, on: m.on });
    return m.on;
  };

  /**
   * Umgebung eines Gegenstands für G.chem.tick: eigenes Rühren von Hand, dazu
   * was das Gerät darunter liefert (bzw. das Gerät für seinen eigenen Inhalt).
   */
  M.envFor = function (item) {
    var env = { stirring: item.stir || 0, heating: null, closed: false, device: null, spark: false, flame: false, manual: true };
    var T = typeOf(item), extra = null, d;
    if (T && T.kind === 'machine') {
      d = defs[item.type];
      if (d && typeof d.ownEnv === 'function') extra = d.ownEnv(item);
    } else if (item.state === 'rest' && typeof item.surface === 'string' && item.surface.indexOf('machine:') === 0) {
      var host = G.world.hostOf(item);
      d = host ? defs[host.type] : null;
      if (d && typeof d.env === 'function') extra = d.env(host, item);
    }
    if (extra) {
      for (var k in extra) {
        if (k === 'stirring') { var s = u.clamp01(+extra.stirring || 0); if (s > env.stirring) { env.stirring = s; env.manual = false; } }
        else if (extra[k] !== undefined) env[k] = extra[k];
      }
    }
    return env;
  };

  /** Zusatz, den ein Gefäß wegen seines Geräts zeigt (z. B. 'stirbar') – sonst null. */
  M.decoFor = function (item) {
    if (!item || item.state !== 'rest' || typeof item.surface !== 'string' || item.surface.indexOf('machine:') !== 0) return null;
    var host = G.world.hostOf(item), d = host ? defs[host.type] : null;
    return d && d.deco ? d.deco : null;
  };

  /** Aktionen für die Aktionskarte (Standard: Ein/Aus bei schaltbaren Geräten). */
  M.actions = function (ref) {
    var m = resolve(ref), T = typeOf(m);
    if (!m || !T || T.kind !== 'machine') return [];
    var d = defs[m.type];
    if (d && typeof d.actions === 'function') return d.actions(m) || [];
    if (!T.switchable) return [];
    return [{ id: 'toggle', label: m.on ? 'Ausschalten' : 'Einschalten', icon: 'power', primary: !m.on, run: function () { return M.toggle(m.id); } }];
  };

  M.tick = function (dt) {
    var l = G.world.items();
    for (var i = 0; i < l.length; i++) {
      var m = l[i], T = typeOf(m);
      if (!T || T.kind !== 'machine') continue;
      var d = defs[m.type];
      if (d && typeof d.tick === 'function') {
        try { d.tick(m, dt, G.world.guestOf(m)); }
        catch (e) { console.error('[ELEMENTS] Gerät "' + m.type + '":', e && e.stack ? e.stack : e); }
      }
    }
  };

  /* ---- Magnetrührer --------------------------------------------------------
   * Platte mit Stellfläche für ein Gefäß. Eingeschaltet bekommt das Gefäß
   * stirring 1 – genau die Wirkung des Glasstabs, nur ohne Hände.            */
  var hinted = {};
  M.register('stirrer', {
    deco: 'stirbar',
    accepts: function (m, it) { var T = typeOf(it); return !!T && T.kind === 'vessel'; },
    env: function (m) { return m.on ? { stirring: 1 } : null; },
    switchHit: function (m, lx, ly) { return lx > 6 && lx < 58 && ly > -34 && ly < 8; },
    onPlace: function (m, it) {
      if (!m.on && !hinted[m.id]) {
        hinted[m.id] = true;
        G.emit('hint', { text: 'Tippe auf den Schalter am Magnetrührer, dann rührt er von allein.', kind: 'info' });
      }
      void it;
    },
    tick: function (m, dt, guest) {
      m._rpm = u.damp(m._rpm || 0, m.on ? 1 : 0, 3.5, dt);
      m._ang = ((m._ang || 0) + dt * 26 * m._rpm) % 6283.18;
      if (m.on && guest && guest.state === 'rest' && G.chem.parts(guest).liquid > 0.5) {
        m._se = (m._se || 0) + dt;
        if (m._se >= 0.2) { m._se = 0; G.emit('stir', { item: guest, energy: 1, manual: false }); }
      }
    },
    actions: function (m) {
      return [{ id: 'toggle', label: m.on ? 'Ausschalten' : 'Einschalten', icon: 'power', primary: !m.on, run: function () { return M.toggle(m.id); } }];
    },
  });
})(window.G = window.G || {});
