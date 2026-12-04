/* ============================================================================
 * 1. DATEN · Stoffe — Verbindungen und Gemische (SEED, wird vom Chemie-Agenten
 *    erweitert). Elemente werden automatisch aus G.ELEMENTS zu Stoffen.
 * ========================================================================== */
(function (G) {
  'use strict';
  G.SUBSTANCE_DEFS = [
    { id:'h2o', name:'Wasser', formula:'H₂O', kind:'compound', state:'liquid', form:'liquid',
      color:'rgba(150,205,240,0.42)', value:0, stock:{ price:0, level:1 },
      desc:'Das wichtigste Lösungsmittel im Labor.' },
    { id:'nacl', name:'Kochsalz', formula:'NaCl', kind:'compound', state:'solid', form:'crystals',
      color:'#f5f7fb', solColor:'rgba(235,245,255,0.10)', solubility:36, value:0, stock:{ price:0, level:1 },
      desc:'Natriumchlorid – das Salz aus der Küche. Löst sich gut in Wasser.' },
    { id:'zucker', name:'Zucker', formula:'C₁₂H₂₂O₁₁', kind:'compound', state:'solid', form:'crystals',
      color:'#fffdf4', solColor:'rgba(255,244,214,0.14)', solubility:200, value:0, stock:{ price:20, level:1 },
      desc:'Haushaltszucker (Saccharose). Löst sich sehr gut in Wasser.' },
  ];
})(window.G = window.G || {});
