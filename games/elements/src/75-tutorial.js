/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Tutorial
 *     Kurze, überspringbare Einführung. Jeder Schritt wird erst abgehakt,
 *     wenn die Sache im Labor wirklich passiert ist (Inhalt im Gefäß,
 *     Verkauf gebucht, Kauf abgeschlossen).
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui, h = ui.h;
  var STEPS = 5, timer = 0, lastShown = -1, welcomeOpen = false, closeWelcome = null;

  function T() { return G.state.tutorial || (G.state.tutorial = { step: 0, done: false, off: false }); }
  function active() { var t = T(); return !t.done && !t.off; }
  function dirty() { if (G.save) { if (G.save.markDirty) G.save.markDirty(); else G.save.dirty = true; } }
  function vessels() { return (G.world.items() || []).filter(function (i) { var t = G.ITEM_TYPES[i.type]; return t && t.kind === 'vessel'; }); }
  function stockOf(sub) { return (G.world.items() || []).filter(function (i) { return i.sub === sub && (G.ITEM_TYPES[i.type] || {}).kind === 'stock'; })[0] || null; }
  function amt(i, id, phase) { return G.chem.amount(i, id, phase); }
  function best(fn) { var b = null, bv = 0; vessels().forEach(function (v) { var x = fn(v); if (x > bv) { bv = x; b = v; } }); return b; }

  function cheapest() {
    var min = Infinity;
    (G.SHOP || []).forEach(function (e) { var c = G.economy.canBuy(e.id); if (c.ok || c.reason === 'money') min = Math.min(min, G.economy.price(e.id)); });
    return min;
  }
  var TEXT = [
    null,
    function () { return { t: 'Wasser einfüllen', p: 'Zieh die <b>Spritzflasche</b> vom Regal über das <b>Becherglas</b> und halte sie dort – das Wasser fließt von selbst. (Oder: Flasche antippen, dann das Glas.)' }; },
    function () { return { t: 'Salz dazugeben', p: 'Jetzt das <b>Kochsalz</b>: Halte die Salzdose über das Glas, bis ein paar Körner hineingerieselt sind.' }; },
    function () { return { t: 'Rühren', p: 'Zieh den <b>Glasstab</b> aus der Leiste unten ins Glas und rühre hin und her, bis sich alles gelöst hat. (Oder: Glas antippen → Rühren.)' }; },
    function () { return { t: 'Verkaufen', p: 'Fertig ist deine <b>Salzlösung</b>! Zieh das Glas auf die <b>Verkaufskiste</b> unten rechts und bestätige den Verkauf.' }; },
    function () {
      var c = cheapest(), miss = c - G.state.money;
      return { t: 'Etwas Neues kaufen', p: miss > 0 && c < Infinity
        ? 'Für dein erstes neues Gerät fehlen noch <b>' + u.money(miss) + '</b>. Stell noch eine Portion Salzlösung her und verkaufe sie.'
        : 'Du hast Geld verdient! Öffne den <b>Laden</b> unten rechts und kauf dir etwas für dein Labor.' };
    },
  ];
  function target(step) {
    var v;
    if (step === 1) return stockOf('h2o');
    if (step === 2) return stockOf('nacl');
    if (step === 3) return best(function (x) { return amt(x, 'nacl', 'solid'); });
    if (step === 4) { v = best(function (x) { return amt(x, 'nacl', 'dissolved'); }); return v; }
    return null;
  }
  function pulse(sel, on) { var e = document.querySelector(sel); if (e) e.classList.toggle('pulse', !!on); }

  function hide() {
    var c = ui.$('coach'); if (c) c.textContent = '';
    G.tutorialTarget = null; lastShown = -1;
    pulse('#dock-shop', false); pulse('#dock .tool[data-tool="rod"]', false);
  }
  function show() {
    var t = T(), app = ui.$('app'), c = ui.$('coach');
    if (!c) { c = h('div', { id: 'coach' }); app.appendChild(c); }
    if (!active() || t.step < 1 || t.step > STEPS) { hide(); return; }
    var tx = TEXT[t.step]();
    var tg = target(t.step);
    G.tutorialTarget = tg ? tg.id : null;
    pulse('#dock-shop', t.step === 5 && G.state.money >= cheapest());
    pulse('#dock .tool[data-tool="rod"]', t.step === 3);
    var key = t.step + '|' + tx.p;
    if (key === lastShown) return;
    lastShown = key;
    var dots = h('span', { class: 'dots' });
    for (var i = 1; i <= STEPS; i++) dots.appendChild(h('i', { class: i < t.step ? 'done' : i === t.step ? 'on' : '' }));
    c.textContent = '';
    c.appendChild(h('div', { class: 'coach-in', role: 'status' },
      h('div', { class: 'step' }, h('span', { text: 'Schritt ' + t.step + ' von ' + STEPS + ' · ' + tx.t }), dots),
      h('p', { html: tx.p }),
      h('div', { class: 'row' }, h('span', { style: 'flex:1' }),
        h('button', { class: 'link', type: 'button', text: 'Einführung überspringen', onclick: skip }))));
  }
  function go(step) {
    var t = T(); t.step = step; dirty();
    G.emit('tutorial', { step: step });
    if (step > STEPS) return finish();
    show();
  }
  function finish() {
    var t = T(); t.done = true; t.step = STEPS + 1; dirty(); hide();
    ui.discovery({ eyebrow: 'Geschafft!', icon: 'check', title: 'Du kennst jetzt den Kreislauf', ms: 6500,
      text: 'Experimentieren, verkaufen, ausbauen. Unter „Elemente“ warten alle 118 Elemente als Proben, im Laborbuch stehen Ideen für neue Versuche.' });
  }
  function skip() {
    var t = T(); t.off = true; dirty(); hide();
    ui.toast('Einführung beendet. Du findest sie wieder in den Einstellungen.');
  }

  function check() {
    if (!active() || welcomeOpen) return;
    var t = T(), s = t.step;
    if (s < 1) return;
    if (s === 1 && best(function (v) { return amt(v, 'h2o', 'liquid') >= 25 ? 1 : 0; })) return go(2);
    if (s === 2 && best(function (v) { return amt(v, 'h2o', 'liquid') >= 10 && (amt(v, 'nacl', 'solid') + amt(v, 'nacl', 'dissolved')) >= 4 ? 1 : 0; })) return go(3);
    if (s === 3 && best(function (v) { return amt(v, 'nacl', 'dissolved') >= 4 && amt(v, 'nacl', 'solid') < 0.3 ? 1 : 0; })) return go(4);
    if (s >= 1 && s <= STEPS) show();
  }

  function welcome() {
    if (welcomeOpen) return;
    welcomeOpen = true;
    var colors = Object.keys(G.CATS).map(function (k) { return G.CATS[k].color; });
    var logo = h('div', { class: 'logo', 'aria-label': 'ELEMENTS' });
    'ELEMENTS'.split('').forEach(function (ch, i) {
      var sp = h('span', null, h('small', { text: String(i + 1) }), ch);
      sp.style.background = colors[(i * 3) % colors.length];
      logo.appendChild(sp);
    });
    var node = h('div', { class: 'welcome' }, logo, h('div', { class: 'tag', text: 'Mein Chemie-Tycoon' }),
      h('p', { text: 'Willkommen in deinem Labor! Hier kannst du alles anfassen: Gefäße ziehen, Stoffe hineingeben, rühren und deine Produkte verkaufen.' }),
      h('p', { class: 'muted', text: 'Alle 118 Elemente stehen dir von Anfang an als virtuelle Proben zur Verfügung. Die Chemie ist für das Spiel vereinfacht.' }));
    ui.dialog({ node: node, center: true, dismiss: false, buttons: [
      { label: 'Kreativ spielen', value: 'creative' }, { label: 'Tycoon starten', value: 'tycoon', cls: 'primary' }],
      onOpen: function (box, fin) {
        closeWelcome = fin;
        box.appendChild(h('div', { style: 'text-align:center;margin-top:6px' }, h('button', { class: 'link', type: 'button', text: 'Ohne Einführung starten', onclick: function () { fin('skip'); } })));
      },
    }).then(function (v) {
      welcomeOpen = false; closeWelcome = null;
      if (v === 'loaded') { start(); return; }       // inzwischen wurde ein Spielstand geladen
      var t = T();
      if (v === 'skip') { t.step = 1; return skip(); }
      t.step = 1; dirty();
      if (v === 'creative') { G.save.now(); G.save.switchMode('creative'); ui.toast('Kreativmodus: alles frei. Den Tycoon-Modus findest du in den Einstellungen.', { ms: 4200 }); return; }
      go(1);
    });
  }

  function start() {
    clearInterval(timer);
    hide();
    if (!G.state) return;
    var t = T();
    if (G.state.mode === 'tycoon' && !t.done && !t.off && t.step < 1) welcome();
    else if (active() && t.step >= 1) show();
    timer = setInterval(check, 450);
  }
  G.on('ui:ready', start);
  G.on('state:load', function () { if (welcomeOpen && closeWelcome) closeWelcome('loaded'); else start(); });
  G.on('cloud:loaded', function () { ui.toast('Spielstand aus deinem Claude-Konto geladen.', { kind: 'good', ms: 3600 }); });
  G.on('contents', function () { if (active()) check(); });
  G.on('sale', function (p) { if (active() && T().step === 4 && p && p.total > 0) go(5); });
  G.on('purchase', function () { if (active() && T().step === 5) go(6); });
  G.on('money', function () { if (active() && T().step === 5) { lastShown = -1; show(); } });
  G.on('tutorial:restart', function () {
    var t = T(); t.done = false; t.off = false; t.step = 1; dirty();
    lastShown = -1; G.emit('tutorial', { step: 1 }); show();
    ui.toast('Einführung gestartet.');
  });
  ui.tutorial = { skip: skip, show: show };
})(window.G = window.G || {});
