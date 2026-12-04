/* ============================================================================
 * 0. GRUNDLAGEN · Schriften und Farben, die Canvas und Oberfläche teilen
 *    (eingebettete Schriften: Fredoka und Caveat, beide SIL Open Font License 1.1)
 * ========================================================================== */
(function (G) {
  'use strict';
  G.FONTS = {
    display: '"Fredoka", ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif',
    hand: '"Caveat", "Bradley Hand", "Noteworthy", "Marker Felt", cursive',
    body: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  };
  G.THEME = {
    wall: '#17323b', wall2: '#1f4350', wood: '#b9824c', woodDark: '#7a4f2a',
    paper: '#f4efe2', ink: '#1d2b3a', amber: '#ffb627', amberDeep: '#e08a00',
    mint: '#57d6a4', rose: '#ff6b6b',
  };
  G.LABELS = {
    known: { name: 'Bekannt', cls: 'known' },
    simplified: { name: 'Für das Spiel vereinfacht', cls: 'simplified' },
    virtual: { name: 'Virtuelle Vorhersage', cls: 'virtual' },
  };
})(window.G = window.G || {});
