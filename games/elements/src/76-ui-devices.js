/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Rückmeldungen der Geräte
 * ========================================================================== */
(function (G) {
  'use strict';
  var ui = G.ui;
  G.on('flame:test', function (p) {
    if (!p) return;
    ui.discovery({ eyebrow: 'Flammenfärbung', icon: 'flame', title: p.name + ' färbt die Flamme ' + p.word, label: 'known', ms: 5200,
      text: 'Manche Elemente leuchten in der Flamme in ihrer eigenen Farbe. So entstehen auch die Farben im Feuerwerk.' });
  });
})(window.G = window.G || {});
