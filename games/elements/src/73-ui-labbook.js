/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Laborbuch
 *     Entdeckte Vorgänge, Produkte und Stoffe mit ehrlicher Kennzeichnung
 *     (Bekannt / Für das Spiel vereinfacht / Virtuelle Vorhersage) und ein
 *     paar Ideen, was man als Nächstes ausprobieren kann.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui, h = ui.h;
  var tab = 'rx', tabSet = false;
  var WHERE = { chamber: 'Reaktionskammer', furnace: 'Schmelzofen' };

  function disc(kind) { return (G.state.discoveries && G.state.discoveries[kind]) || {}; }
  function subName(id) { return G.SUB[id] ? G.SUB[id].name : id; }
  function needsText(r) {
    var bits = [], n = r.needs || {};
    if (WHERE[r.where]) bits.push('Gerät: ' + WHERE[r.where]);
    if (n.stir) bits.push('Rühren');
    if (n.minTemp) bits.push('Wärme');
    if (n.flame) bits.push('Flamme');
    if (n.spark) bits.push('Zündfunke');
    if (r.catalysts && r.catalysts.length) bits.push('Helfer: ' + r.catalysts.map(function (c) { return subName(c.id); }).join(', '));
    return bits.join(' · ');
  }
  /** Hat der Spieler diesen Stoff zur Hand? Elemente immer, Vorräte wenn im Regal, Hergestelltes wenn schon entdeckt. */
  function hasSub(id) {
    var s = G.SUB[id]; if (!s) return false;
    if (s.kind === 'element') return true;
    if (G.state.owned && G.state.owned.stock && G.state.owned.stock[id]) return true;
    return !!disc('substances')[id];
  }
  function has(what) { return !!(G.orders && G.orders.hasDevice(what)); }
  function ideas() {
    var done = disc('reactions'), out = [];
    (G.REACTIONS || []).forEach(function (r) {
      if (done[r.id] || out.length >= 3 || r.label === 'virtual') return;
      var n = r.needs || {};
      if ((r.where === 'chamber' && !has('chamber')) || (r.where === 'furnace' && !has('furnace'))) return;
      if ((n.minTemp && !has('heat')) || (n.flame && !has('flame')) || (n.spark && !has('spark'))) return;
      var ins = (r.inputs || []).concat(r.catalysts || []);
      if (!ins.length || !ins.every(function (x) { return hasSub(x.id); })) return;
      var names = (r.inputs || []).map(function (x) { return subName(x.id); });
      var text = names.length === 1 ? 'Sieh dir an, was mit ' + names[0] + ' passiert.' : 'Bringe ' + names.slice(0, -1).join(', ') + ' und ' + names[names.length - 1] + ' zusammen.';
      if (r.catalysts && r.catalysts.length) text += ' Ein wenig ' + subName(r.catalysts[0].id) + ' hilft dabei.';
      if (n.stir) text += ' Rühren nicht vergessen.';
      if (r.where === 'chamber') text += ' Das geht nur in der Reaktionskammer – mit Zündfunken.';
      else if (r.where === 'furnace') text += ' Das geht nur im Schmelzofen.';
      else if (n.flame) text += ' Dazu braucht es die Flamme des Brenners.';
      else if (n.minTemp) text += ' Dazu braucht es Wärme.';
      out.push(text);
    });
    return out;
  }

  function rxEntry(r) {
    var e = h('div', { class: 'entry' },
      h('h4', null, r.name),
      r.eq ? h('div', { class: 'eq', text: r.eq }) : null,
      h('p', { text: r.text || '' }));
    var nt = needsText(r);
    e.appendChild(h('div', { class: 'row', html: ui.labelChip(r.label) + (nt ? '<span class="lbl plain">' + u.esc(nt) + '</span>' : '') }));
    return e;
  }
  function productEntry(p) {
    var parts = (p.recipe || []).map(function (x) { return subName(x.id); }).join(', ');
    return h('div', { class: 'entry' },
      h('h4', null, p.name, h('small', { text: p.kind === 'mixture' ? 'Gemisch' : p.kind === 'compound' ? 'Verbindung' : 'Produkt' })),
      h('p', { text: p.text || '' }),
      parts ? h('p', { class: 'muted', text: 'Enthält: ' + parts }) : null,
      h('div', { class: 'row', html: ui.labelChip(p.label) + '<span class="lbl plain">verkaufbar · ' + u.money(p.valuePerUnit || 0) + ' je Einheit</span>' }));
  }
  function progress(body, n, total, what) {
    var line = h('div', { class: 'progress-line' }, h('span', { text: n + ' von ' + total + ' ' + what }), h('div', { class: 'bar' }, h('i')));
    line.querySelector('i').style.width = Math.round(100 * n / Math.max(1, total)) + '%';
    body.appendChild(line);
  }

  function orderCard(o) {
    var bar = h('div', { class: 'bar' }, h('i'));
    bar.firstChild.style.width = Math.round(o.progress * 100) + '%';
    var how = o.known ? 'Enthält: ' + o.parts.join(', ') + '.'
      : 'Neu für dich. Dafür brauchst du: ' + o.parts.join(', ') + '.' + (o.needsHeat ? ' Kristalle entstehen, wenn das Wasser auf der Heizplatte verdampft.' : '');
    var card = h('div', { class: 'order' },
      h('h4', { text: o.who }), h('div', { class: 'rew', text: '+' + u.money(o.reward) }),
      h('p', { html: '<b>' + u.esc(u.units(o.need) + ' ' + o.name) + '</b> – ' + u.esc(o.why) }),
      bar,
      h('p', { text: (o.have > 0 ? u.fmt(o.have) + ' von ' + u.units(o.need) + ' geliefert. ' : '') + how }));
    if (G.orders.canSwap(o.id)) {
      card.appendChild(h('div', { class: 'row', style: 'grid-column:1/-1' }, h('span', { style: 'flex:1' }),
        h('button', { class: 'link', type: 'button', text: 'Anderen Auftrag holen', onclick: function () {
          if (G.orders.swap(o.id)) { G.emit('ui:tap'); ui.refreshSheet('labbook'); }
        } })));
    }
    return card;
  }
  function renderOrders(body) {
    G.orders.ensure();
    var list = G.orders.list();
    body.appendChild(h('p', { class: 'muted', text: 'Kunden bestellen fertige Produkte. Verkaufe sie über die Verkaufskiste – dann zählt die Menge automatisch mit und du bekommst den Auftragslohn zusätzlich zum Verkaufspreis. Aufträge laufen nie ab.' }));
    if (!list.length) body.appendChild(h('p', { text: 'Gerade liegt keine Bestellung vor.' }));
    list.forEach(function (o) { body.appendChild(orderCard(o)); });
    var info = G.economy.levelInfo();
    if (info.next) {
      var line = h('div', { class: 'progress-line' }, h('span', { text: info.name + ' → ' + info.next.name + ': noch ' + u.money(info.next.missing) }), h('div', { class: 'bar' }, h('i')));
      line.querySelector('i').style.width = Math.round(100 * info.progress) + '%';
      body.appendChild(h('h3', { text: 'Dein Labor' }));
      body.appendChild(line);
      body.appendChild(h('p', { class: 'muted', text: 'Mit jeder Stufe gibt es im Laden neue Stoffe und Geräte' + (G.orders.max() < 3 ? ' – und ab Stufe 2 einen dritten Auftrag.' : '.') }));
    }
  }

  function render(body, args) {
    ui.badge('hud-book', false);
    var hasOrders = !!(G.orders && G.state.mode !== 'creative');
    if (args && args.tab) { tab = args.tab; tabSet = true; args.tab = null; }
    if (!tabSet && hasOrders) { tab = 'ord'; tabSet = true; }
    if (tab === 'ord' && !hasOrders) tab = 'rx';
    var tabs = h('div', { class: 'tabs', style: 'padding:0 0 10px' });
    (hasOrders ? [['ord', 'Aufträge']] : []).concat([['rx', 'Vorgänge'], ['prod', 'Produkte'], ['sub', 'Stoffe'], ['ach', 'Erfolge']]).forEach(function (t) {
      tabs.appendChild(h('button', { type: 'button', class: 'fchip' + (tab === t[0] ? ' on' : ''), text: t[1], onclick: function () { tab = t[0]; ui.refreshSheet('labbook'); body.scrollTop = 0; } }));
    });
    body.appendChild(h('button', { class: 'btn hb-open', type: 'button', html: ui.icon('list') + '<span>Handbuch: alle Reaktionen und Rezepte</span>', onclick: function () { ui.openSheet('handbook'); } }));
    body.appendChild(tabs);

    if (tab === 'ord') {
      renderOrders(body);
    } else if (tab === 'ach') {
      var al = G.achievements ? G.achievements.list() : [], got = al.filter(function (a) { return a.done; }).length;
      progress(body, got, al.length, 'Erfolgen geschafft');
      al.sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.progress - a.progress; }).forEach(function (a) {
        var e = h('div', { class: 'entry ach' + (a.done ? ' done' : '') },
          h('h4', null, h('span', { text: (a.done ? '★ ' : '') + a.name }), a.reward > 0 ? h('small', { text: (a.done ? 'erhalten: ' : 'Belohnung: ') + u.money(a.reward) }) : null),
          h('p', { text: a.text }));
        if (!a.done) {
          var pl = h('div', { class: 'progress-line', style: 'margin:6px 0 0' }, h('span', { text: a.have + ' von ' + a.need }), h('div', { class: 'bar' }, h('i')));
          pl.querySelector('i').style.width = Math.round(100 * a.progress) + '%';
          e.appendChild(pl);
        }
        body.appendChild(e);
      });
      if (G.state.mode === 'creative') body.appendChild(h('p', { class: 'muted', text: 'Im Kreativmodus werden Erfolge gezählt, aber nicht mit Geld belohnt.' }));
    } else if (tab === 'rx') {
      var done = disc('reactions'), all = G.REACTIONS || [];
      var found = all.filter(function (r) { return done[r.id]; }).sort(function (a, b) { return done[b.id] - done[a.id]; });
      progress(body, found.length, all.length, 'Vorgängen entdeckt');
      var tips = ideas();
      tips.forEach(function (t) { body.appendChild(h('div', { class: 'idea', html: ui.icon('bulb') + '<span><b>Idee:</b> ' + u.esc(t) + '</span>' })); });
      if (!found.length) body.appendChild(h('p', { text: 'Noch ist dein Laborbuch leer. Gib Stoffe zusammen, rühre, und schau, was passiert – jede neue Beobachtung wird hier eingetragen.' }));
      found.forEach(function (r) { body.appendChild(rxEntry(r)); });
      if (found.length < all.length) body.appendChild(h('div', { class: 'entry locked', text: 'Noch ' + (all.length - found.length) + ' Vorgänge warten darauf, entdeckt zu werden. Manche brauchen Geräte aus dem Laden.' }));
      body.appendChild(h('p', { class: 'muted', text: 'Nicht jede Mischung ist im Spiel modelliert. Passiert nichts, heißt das nur: Diese Kombination ist im Spiel noch nicht untersucht.' }));
    } else if (tab === 'prod') {
      var pd = disc('products'), ap = G.PRODUCTS || [];
      var fp = ap.filter(function (p) { return pd[p.id]; }).sort(function (a, b) { return pd[b.id] - pd[a.id]; });
      progress(body, fp.length, ap.length, 'Produkten hergestellt');
      if (!fp.length) body.appendChild(h('p', { text: 'Produkte sind fertige Mischungen, Kristalle oder Legierungen, für die die Verkaufskiste zahlt. Dein erstes: Kochsalz in Wasser geben und rühren, bis alles gelöst ist.' }));
      fp.forEach(function (p) { body.appendChild(productEntry(p)); });
      if (fp.length < ap.length) body.appendChild(h('div', { class: 'entry locked', text: 'Noch ' + (ap.length - fp.length) + ' Produkte unentdeckt.' }));
    } else {
      var sd = disc('substances'), els = Object.keys(disc('elements')).length;
      var subs = Object.keys(sd).filter(function (id) { return G.SUB[id] && G.SUB[id].kind !== 'element'; })
        .sort(function (a, b) { return subName(a).localeCompare(subName(b), 'de'); });
      progress(body, els, 118, 'Elementen untersucht');
      body.appendChild(h('button', { class: 'btn small', type: 'button', html: ui.icon('atom') + '<span>Zum Periodensystem</span>', onclick: function () { ui.openSheet('periodic'); } }));
      body.appendChild(h('h3', { text: 'Verbindungen und Gemische (' + subs.length + ')' }));
      if (!subs.length) body.appendChild(h('p', { text: 'Tippe ein Gefäß oder einen Vorrat an und wähle „Untersuchen“ – dann landet der Stoff hier.' }));
      var wrap = h('div', { class: 'contents' });
      subs.forEach(function (id) {
        var s = G.SUB[id];
        var chip = h('button', { type: 'button', class: 'chip', style: 'min-height:40px', onclick: function () { ui.substanceCard(id); } }, h('i'), h('b', { text: s.name }), s.formula ? h('small', { text: s.formula }) : null);
        chip.firstChild.style.background = u.alpha(s.color || '#ccc', 1);
        wrap.appendChild(chip);
      });
      body.appendChild(wrap);
    }
  }
  ui.registerSheet('labbook', { title: 'Laborbuch', sub: function () { return G.state.mode === 'creative' ? 'deine Entdeckungen' : 'Aufträge und Entdeckungen'; }, render: render });

  /* ---- Aufträge: Rückmeldungen --------------------------------------------------- */
  G.on('order:done', function (p) {
    ui.discovery({ eyebrow: 'Auftrag erfüllt', icon: 'clip', title: p.order.who + ' sagt Danke!', bonus: p.reward, bonusText: 'Auftragslohn', ms: 5200,
      text: u.units(p.order.need) + ' ' + p.order.name + ' geliefert.' });
    if (ui.currentSheet() === 'labbook') ui.refreshSheet('labbook'); else ui.badge('hud-book', true);
  });
  G.on('order:progress', function (p) {
    ui.toast('Auftrag: ' + u.fmt(p.order.have) + ' von ' + u.units(p.order.need) + ' ' + p.order.name + ' geliefert.', { kind: 'good', ms: 3200 });
    if (ui.currentSheet() === 'labbook') ui.refreshSheet('labbook');
  });
  G.on('achievement', function (p) {
    if (p.quiet) { ui.toast(p.count + (p.count === 1 ? ' Erfolg' : ' Erfolge') + ' freigeschaltet' + (p.reward > 0 ? ' · +' + u.money(p.reward) : '') + '. Schau ins Laborbuch.', { kind: 'good', ms: 4200 }); }
    else ui.discovery({ eyebrow: 'Erfolg', icon: 'star', title: p.ach.name, text: p.ach.text, bonus: p.reward > 0 ? p.reward : 0, bonusText: 'Belohnung', ms: 4600 });
    if (ui.currentSheet() === 'labbook') ui.refreshSheet('labbook'); else ui.badge('hud-book', true);
  });
  G.on('order:new', function () { if (ui.currentSheet() !== 'labbook') ui.badge('hud-book', true); });
  G.on('state:load', function () { tabSet = false; tab = 'rx'; });
})(window.G = window.G || {});
