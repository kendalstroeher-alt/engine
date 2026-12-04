/* ============================================================================
 * 4c. GERÄTE · Heizplatte, Brenner, Reaktionskammer, Schmelzofen
 *     Jedes Gerät trägt ein Gefäß und gibt ihm über G.machines eine Umgebung:
 *       Heizplatte      heating 240 °C
 *       Brenner         flame + heating 340 °C, dazu Flammenfärbung
 *       Reaktionskammer closed + device 'chamber' + Zündfunke auf Knopfdruck
 *       Schmelzofen     device 'furnace' + heating 1100 °C (nur die feuerfeste Schale)
 *     Alles ist ein abstraktes Spielmodell – keine Anleitung für echte Versuche.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, M = G.machines;
  if (!M || !M.register) return;

  function typeOf(it) { return it ? G.ITEM_TYPES[it.type] : null; }
  function isVessel(it) { var T = typeOf(it); return !!T && T.kind === 'vessel'; }
  function hint(text, kind) { G.emit('hint', { text: text, kind: kind || 'info' }); }
  var hinted = {};
  function hintOnce(key, text) { if (hinted[key]) return; hinted[key] = true; hint(text, 'info'); }
  function power(m) {
    return [{ id: 'toggle', label: m.on ? 'Ausschalten' : 'Einschalten', icon: 'power', primary: !m.on, run: function () { return M.toggle(m.id); } }];
  }
  function glow(m, dt, rate) { m._glow = u.damp(m._glow || 0, m.on ? 1 : 0, rate || 1.6, dt); }
  /** Leises Dauergeräusch, solange das Gerät läuft (die Tonschicht blendet es von selbst wieder aus). */
  function hum(m, dt, vol, pitch) {
    if (!m.on) return;
    m._hum = (m._hum || 0) + dt;
    if (m._hum >= 0.3) { m._hum = 0; G.emit('device:hum', { item: m, loop: 'flame', vol: vol, pitch: pitch }); }
  }

  /* ---- Heizplatte ------------------------------------------------------------ */
  M.register('hotplate', {
    accepts: function (m, it) { return isVessel(it); },
    env: function (m) { return m.on ? { heating: 240 } : null; },
    switchHit: function (m, lx, ly) { return lx > 14 && lx < 60 && ly > -30 && ly < 10; },
    onPlace: function (m) { if (!m.on) hintOnce('hp' + m.id, 'Schalte die Heizplatte ein – dann wird das Gefäß heiß.'); },
    tick: function (m, dt) { glow(m, dt, 1.4); },
    actions: power,
  });

  /* ---- Brenner ----------------------------------------------------------------- */
  var flameSeen = {}, EL = null;
  function elBySym(sym) {
    if (!EL) { EL = {}; (G.ELEMENTS || []).forEach(function (e) { EL[e.sym] = e; }); }
    return EL[sym] || null;
  }
  function flameElement(guest) {
    if (!guest || !Array.isArray(guest.contents)) return null;
    var best = null, bestAmt = 0;
    for (var i = 0; i < guest.contents.length; i++) {
      var c = guest.contents[i];
      if (!c || !(c.amount >= 0.5)) continue;
      var el = elBySym(G.FLAME_OF[c.id] || c.id);
      if (el && el.flame && c.amount > bestAmt) { best = el; bestAmt = c.amount; }
    }
    return best;
  }
  M.register('burner', {
    accepts: function (m, it) { return isVessel(it); },
    env: function (m) { return m.on ? { flame: true, heating: 340 } : null; },
    switchHit: function (m, lx, ly) { return lx > 10 && lx < 58 && ly > -26 && ly < 10; },
    onPlace: function (m) { if (!m.on) hintOnce('bu' + m.id, 'Zünde den Brenner an – tippe auf den Gashahn.'); },
    tick: function (m, dt, guest) {
      glow(m, dt, 5); hum(m, dt, 0.5, 1.15);
      m._ft = ((m._ft || 0) + dt) % 1000;
      var el = m.on && guest && guest.state === 'rest' ? flameElement(guest) : null;
      m._flameCol = el ? el.flame : null;
      if (el && !flameSeen[el.sym]) {
        flameSeen[el.sym] = true;
        G.emit('flame:test', { item: m, guest: guest, sym: el.sym, name: el.name, color: el.flame, word: G.FLAME_WORDS[el.sym] || 'farbig' });
      }
    },
    actions: function (m) {
      return [{ id: 'toggle', label: m.on ? 'Flamme löschen' : 'Anzünden', icon: 'flame', primary: !m.on, run: function () { return M.toggle(m.id); } }];
    },
  });

  /* ---- Reaktionskammer ---------------------------------------------------------- */
  function ignite(m) {
    var guest = G.world.guestOf(m);
    if (!guest) { hint('Stell erst ein Gefäß in die Kammer und gib die Stoffe hinein.', 'info'); return false; }
    if ((m._spark || 0) > 0) return false;
    m._spark = 0.45; m._hit = false; m._flash = 1;
    G.emit('spark', { item: m, guest: guest });
    return false;                                   // die Kammer hat keinen Dauerzustand "an"
  }
  G.on('reaction', function (p) {
    if (!p || !p.item) return;
    var host = G.world && G.world.hostOf ? G.world.hostOf(p.item) : null;
    if (host && host.type === 'chamber') { host._hit = true; host._lit = 1; }
  });
  M.register('chamber', {
    accepts: function (m, it) { return isVessel(it); },
    env: function (m) { return { closed: true, device: 'chamber', spark: (m._spark || 0) > 0 }; },
    switchHit: function (m, lx, ly) { return Math.abs(lx) < 30 && ly > -22 && ly < 8; },
    toggle: ignite,
    onPlace: function (m) { hintOnce('ch' + m.id, 'In der Kammer bleiben Gase im Gefäß. Gib die Stoffe hinein und tippe auf den Zündknopf.'); },
    tick: function (m, dt, guest) {
      if (m._flash > 0) m._flash = Math.max(0, m._flash - dt * 3);
      if (m._lit > 0) m._lit = Math.max(0, m._lit - dt * 1.2);
      if ((m._spark || 0) > 0) {
        m._spark -= dt;
        if (m._spark <= 0) {
          m._spark = 0;
          if (!m._hit) {
            hint(guest && !G.chem.isEmpty(guest)
              ? 'Der Funke springt – aber nichts zündet. Diese Kombination ist im Spiel noch nicht untersucht.'
              : 'Der Funke springt, aber das Gefäß ist leer.', 'info');
          }
        }
      }
    },
    actions: function (m) {
      return [{ id: 'ignite', label: 'Zünden', icon: 'bolt', primary: true, run: function () { M.toggle(m.id); } }];
    },
  });

  /* ---- Schmelzofen ---------------------------------------------------------------- */
  M.register('furnace', {
    accepts: function (m, it) { var T = typeOf(it); return !!T && T.kind === 'vessel' && T.shape === 'dish'; },
    env: function (m) { return m.on ? { device: 'furnace', heating: 1100 } : null; },
    switchHit: function (m, lx, ly) { return lx > 34 && lx < 74 && ly > -40 && ly < 8; },
    onPlace: function (m) { if (!m.on) hintOnce('fu' + m.id, 'Schalte den Ofen ein – Metalle in der Schale schmelzen dann zusammen.'); },
    tick: function (m, dt) { glow(m, dt, 0.9); hum(m, dt, 0.4, 0.6); },
    actions: power,
  });
})(window.G = window.G || {});
