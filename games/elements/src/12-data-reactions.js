/* ============================================================================
 * 1. DATEN · Vorgänge, Reaktionen und Produkte (SEED, wird vom Chemie-Agenten
 *    erweitert). Kennzeichnung: known | simplified | virtual
 * ========================================================================== */
(function (G) {
  'use strict';
  G.REACTIONS = [];
  G.PRODUCTS = [
    { id:'salzloesung', name:'Salzlösung', kind:'mixture',
      recipe:[ { id:'h2o', phase:'liquid', minFrac:0.5 }, { id:'nacl', phase:'dissolved', minFrac:0.05 } ],
      clean:true, valuePerUnit:0.15, bonus:10, label:'known',
      text:'Kochsalz, vollständig in Wasser gelöst. Das Salz hat sich im Wasser verteilt. Es ist nicht einfach verschwunden.' },
    { id:'zuckerwasser', name:'Zuckerwasser', kind:'mixture',
      recipe:[ { id:'h2o', phase:'liquid', minFrac:0.4 }, { id:'zucker', phase:'dissolved', minFrac:0.08 } ],
      clean:true, valuePerUnit:0.2, bonus:10, label:'known',
      text:'Zucker, vollständig in Wasser gelöst.' },
  ];
})(window.G = window.G || {});
