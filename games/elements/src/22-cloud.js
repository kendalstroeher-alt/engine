/* ============================================================================
 * 11. SPEICHERN · Zusätzliche Sicherung im Claude-Konto (nur als Artifact)
 *     Läuft das Spiel als veröffentlichte Claude-Seite, kann der Browser-
 *     Speicher fehlen oder flüchtig sein. Dann (und zusätzlich) wird der
 *     Spielstand im privaten Bereich des angemeldeten Betrachters abgelegt:
 *     data/users/<id>/save. Als einzelne Datei geöffnet gibt es window.claude
 *     nicht – dann bleibt alles beim Browser-Speicher.
 * ========================================================================== */
(function (G) {
  'use strict';
  var cloud = G.cloud = { status: 'off', lastSaved: 0 };       // off | loading | on | readonly | error
  var ref = null, busy = false, pending = false, lastWrite = 0, timer = 0;
  var MIN_GAP = 15000;

  function pristine(st) {
    if (!st) return true;
    var d = st.discoveries || {};
    function n(o) { return o ? Object.keys(o).length : 0; }
    return !(st.totalEarned > 0) && n(d.reactions) + n(d.products) + n(d.elements) === 0 && (st.items || []).every(function (it) {
      return !it.contents || !it.contents.length || G.chem.isInfinite(it);
    });
  }
  /** Zeitpunkt des letzten Speicherns im Browser-Speicher (0, wenn dort nichts liegt). */
  function localStamp() {
    var best = 0;
    try {
      var K = G.save.KEYS || {};
      for (var k in K) {
        if (k === 'meta') continue;
        var raw = window.localStorage.getItem(K[k]);
        if (!raw) continue;
        var at = JSON.parse(raw).savedAt;
        if (at > best) best = at;
      }
    } catch (e) { /* kein Browser-Speicher */ }
    return best;
  }
  function setStatus(s) { if (cloud.status !== s) { cloud.status = s; G.emit('cloud', { status: s }); } }
  function withTimeout(p, ms) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej({ code: 'timeout' }); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }

  function push() {
    if (!ref || cloud.status !== 'on') return;
    if (busy) { pending = true; return; }
    var now = Date.now();
    if (now - lastWrite < MIN_GAP) {
      if (!timer) timer = setTimeout(function () { timer = 0; push(); }, MIN_GAP - (now - lastWrite) + 50);
      return;
    }
    var text;
    try { text = G.save.export(); } catch (e) { return; }
    if (!text || text.length > 200000) return;
    busy = true; pending = false; lastWrite = now;
    ref.set({ v: 1, at: now, text: text }).then(function () {
      busy = false; cloud.lastSaved = Date.now();
      if (pending) push();
    }, function (e) {
      busy = false;
      var code = e && e.code;
      if (code === 'invalid_argument' || code === 'not_granted') setStatus('readonly');
      else if (code === 'quota_exceeded' || code === 'revoked' || code === 'capability_disabled' || code === 'capability_removed') setStatus('error');
      // 'unavailable' und Unbekanntes: beim nächsten Speichern erneut versuchen
    });
  }
  cloud.push = push;

  function start() {
    var c = window.claude;
    if (!c || typeof c.use !== 'function') return;
    setStatus('loading');
    Promise.all([c.use('db'), c.use('user')]).then(function (r) {
      var db = r[0], user = r[1];
      if (!db || !user || typeof user.id !== 'function') { setStatus('off'); return null; }
      return user.id().then(function (id) {
        if (!id) { setStatus('off'); return null; }
        ref = db.doc('data/users/' + id + '/save');
        return withTimeout(ref.get(), 10000);
      });
    }).then(function (snap) {
      if (!ref || !snap) return;
      setStatus('on');
      var data = snap.exists ? snap.data() : null;
      var localAt = localStamp();
      if (data && typeof data.text === 'string' && data.text && (pristine(G.state) || (data.at || 0) > localAt + 5000)) {
        cloud.loading = true;
        var res = G.save.import(data.text);
        cloud.loading = false;
        if (res && res.ok) G.emit('cloud:loaded', { at: data.at || 0 });
      } else if (!pristine(G.state)) push();
    }).catch(function (e) {
      setStatus(ref ? 'error' : 'off');
      try { console.warn('[ELEMENTS] Konto-Sicherung nicht erreichbar:', e && (e.code || e.message) || e); } catch (e2) { /* egal */ }
    });
  }

  G.on('save', function () { if (!cloud.loading) push(); });
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && ref && cloud.status === 'on' && !busy) { lastWrite = 0; push(); }
    });
  } catch (e) { /* ohne document (Tests) */ }
  G.on('boot', start);
})(window.G = window.G || {});
