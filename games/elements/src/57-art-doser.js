/* ============================================================================
 * 5e. GERÄTE ZEICHNEN · Abfüllautomat
 *     Sockel mit Stellplatte, Säule mit Vorratstrichter, Ausleger mit Düse.
 *     Lokale Koordinaten: Ursprung = Standmitte, y nach oben negativ.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, TAU = Math.PI * 2;
  var A = G.art = G.art || {};
  A.item = A.item || {};
  var INK = '#16232b';
  function vg(c, y0, y1, stops) { var g = c.createLinearGradient(0, y0, 0, y1); for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]); return g; }
  function hg(c, x0, x1, stops) { var g = c.createLinearGradient(x0, 0, x1, 0); for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]); return g; }
  function subColor(id) { var s = G.SUB && G.SUB[id]; return (s && typeof s.color === 'string' && s.color) || '#cfe9f5'; }

  A.item.doser = function (c, m, t) {
    var on = !!m.on, st = m._st || 'off', pour = m._pour || 0;
    c.lineJoin = 'round'; c.lineCap = 'round';
    // Füße
    c.fillStyle = '#1b1f22'; u.rr(c, -52, -4, 14, 4.6, 2); c.fill(); u.rr(c, 38, -4, 14, 4.6, 2); c.fill();
    // Säule
    c.fillStyle = hg(c, -62, -50, [0, '#8fa3ab', 0.45, '#e6eef0', 1, '#6c7d85']);
    c.beginPath(); u.rr(c, -61, -160, 10, 150, 3); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
    // Vorratstrichter
    c.beginPath(); c.moveTo(-72, -176); c.lineTo(-40, -176); c.lineTo(-48, -156); c.lineTo(-64, -156); c.closePath();
    c.fillStyle = vg(c, -176, -156, [0, '#f1ead8', 1, '#b9ae92']); c.fill(); c.stroke();
    c.fillStyle = '#2f7f73'; c.fillRect(-70, -171, 28, 2.2);
    // Ausleger mit Schlauch
    c.fillStyle = vg(c, -156, -146, [0, '#eef3f4', 1, '#8a9aa1']);
    c.beginPath(); u.rr(c, -56, -155, 62, 8, 3); c.fill(); c.stroke();
    c.strokeStyle = '#2f7f73'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-50, -156); c.quadraticCurveTo(-24, -170, 0, -155); c.stroke();
    // Düse
    c.strokeStyle = INK; c.lineWidth = 1.2;
    c.fillStyle = '#39464d'; c.beginPath(); c.moveTo(-6, -147); c.lineTo(6, -147); c.lineTo(2.6, -137); c.lineTo(-2.6, -137); c.closePath(); c.fill(); c.stroke();
    // Strahl beim Dosieren (liegt hinter dem Glas und scheint hindurch)
    if (pour > 0.02) {
      var col = subColor(m._pourSub), wob = Math.sin(t * 31) * 0.5;
      c.globalAlpha = Math.min(1, pour) * 0.9;
      c.strokeStyle = col; c.lineWidth = 3.2;
      c.beginPath(); c.moveTo(0, -136); c.lineTo(wob, -40); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-0.8, -136); c.lineTo(wob - 0.8, -40); c.stroke();
      c.globalAlpha = 1;
    }
    // Sockel (emailliert) mit Stellplatte
    c.beginPath(); c.moveTo(-60, -6); c.lineTo(-57, -22); c.quadraticCurveTo(-56.4, -25, -53, -25);
    c.lineTo(53, -25); c.quadraticCurveTo(56.4, -25, 57, -22); c.lineTo(60, -6); c.closePath();
    c.fillStyle = vg(c, -25, -4, [0, '#f1ead8', 0.5, '#d9d0b8', 1, '#9a917a']); c.fill();
    c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#2f7f73'; c.fillRect(-59.4, -10.5, 118.8, 2.4);
    c.fillStyle = vg(c, -31, -25, [0, '#fbfdfd', 0.55, '#cfd8dc', 1, '#7d8a90']);
    c.beginPath(); u.rr(c, -50, -31, 100, 6, 2.6); c.fill(); c.stroke();
    // Zustandslampe: aus · gelb (arbeitet) · grün (fertig) · rot (Problem)
    var lamp = !on ? '#27463c' : (st === 'ready' ? '#8dffd0' : (st === 'blocked' || st === 'stuck' || st === 'norecipe' ? '#ff7a66' : '#ffd36b'));
    if (on) {
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = u.alpha(lamp, 0.28 + 0.1 * Math.sin(t * 5)); c.beginPath(); c.arc(-34, -17, 8, 0, TAU); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = lamp; c.beginPath(); c.arc(-34, -17, 3, 0, TAU); c.fill(); c.strokeStyle = INK; c.lineWidth = 0.9; c.stroke();
    // Schalter
    c.fillStyle = '#20282d'; c.beginPath(); u.rr(c, 24, -22, 26, 11, 3); c.fill(); c.stroke();
    c.fillStyle = on ? '#57d6a4' : '#7b868c'; c.beginPath(); u.rr(c, on ? 37 : 26, -20.4, 11, 7.8, 2.2); c.fill();
    // Verkaufsrohr (nur mit Upgrade)
    if (G.doser && G.doser.hasAutosell()) {
      c.strokeStyle = '#b98a3a'; c.lineWidth = 4.5;
      c.beginPath(); c.moveTo(58, -14); c.quadraticCurveTo(68, -14, 68, -2); c.stroke();
      c.strokeStyle = 'rgba(255,240,200,0.6)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(58, -15.4); c.quadraticCurveTo(66.6, -15.4, 66.6, -2); c.stroke();
    }
  };
  A.item.doser.path = function (c) { u.rr(c, -62, -31, 124, 30, 6); c.rect(-62, -176, 12, 150); c.rect(-56, -156, 62, 9); };
})(window.G = window.G || {});
