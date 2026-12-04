/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Laborladen und Verkaufskiste
 *     Der Laden zeigt nur, was wirklich funktioniert. Kaufen und Verkaufen
 *     laufen über G.economy (dort wird genau einmal gebucht).
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui, h = ui.h;

  var CATS = [
    { id: 'glas', name: 'Glasgeräte', icon: 'flask' },
    { id: 'werkzeug', name: 'Werkzeuge', icon: 'rod' },
    { id: 'geraet', name: 'Geräte und Maschinen', icon: 'bolt' },
    { id: 'stoff', name: 'Stoffe fürs Regal', icon: 'drop' },
    { id: 'labor', name: 'Labor ausbauen', icon: 'plus' },
    { id: 'deko', name: 'Dekoration', icon: 'plant' },
  ];
  function ownedCount(e) {
    var o = G.state.owned || {}, g = e.gives || {};
    if (g.stock) return o.stock && o.stock[g.stock] ? 1 : 0;
    if (g.upgrade) return o.upgrades && o.upgrades[g.upgrade] ? 1 : 0;
    if (g.decor) return o.decor && o.decor[g.decor] ? 1 : 0;
    return (o.shop && o.shop[e.id]) || 0;
  }
  function levelName(n) {
    var L = (G.LEVELS || []).filter(function (l) { return l.n === n; })[0];
    return L ? L.name : '';
  }

  function buy(e) {
    var price = G.economy.price(e.id), creative = G.state.mode === 'creative';
    var html = '<p>' + u.esc(e.desc || '') + '</p>' +
      '<table class="lines"><tr><td>Preis</td><td class="n">' + (creative ? 'kostenlos (Kreativmodus)' : u.money(price)) + '</td></tr>' +
      (creative ? '' : '<tr><td>Dein Geld danach</td><td class="n">' + u.money(Math.max(0, G.state.money - price)) + '</td></tr>') + '</table>';
    ui.confirm({ title: e.name + ' kaufen?', html: html, confirm: creative ? 'Nehmen' : 'Kaufen für ' + u.money(price), icon: 'cart' }).then(function (yes) {
      if (!yes) return;
      var r = G.economy.buy(e.id);
      if (!r.ok) {
        if (r.reason !== 'busy') ui.toast(r.message || 'Das hat nicht geklappt.', { kind: 'warn' });
        ui.refreshSheet('shop'); return;
      }
      ui.toast(e.name + (e.gives && e.gives.stock ? ' steht jetzt im Regal.' : e.gives && e.gives.item ? ' steht bereit.' : ' ist freigeschaltet.'), { kind: 'good' });
      if (r.item && r.item.id) {
        ui.closeSheet();
        if (G.world.focus) G.world.focus(r.item.id);
        if (G.world.select) G.world.select(r.item.id);
      } else ui.refreshSheet('shop');
    });
  }

  function card(e) {
    var can = G.economy.canBuy(e.id), n = ownedCount(e), creative = G.state.mode === 'creative';
    var price = G.economy.price(e.id), cat = CATS.filter(function (c) { return c.id === e.cat; })[0] || CATS[0];
    var maxed = !can.ok && can.reason === 'max', locked = !can.ok && can.reason === 'level';
    var why = can.ok ? '' : (can.message || '');
    var el = h('div', { class: 'item-card' + (locked ? ' locked' : '') + (maxed ? ' owned' : '') },
      h('div', { class: 'art', html: ui.icon(maxed ? 'check' : locked ? 'lock' : (e.icon || cat.icon)) }),
      h('h4', { text: e.name }),
      h('p', { text: e.desc || '' }),
      h('div', { class: 'foot' },
        maxed ? h('span', { class: 'lbl known', text: n > 1 ? n + '× vorhanden' : 'Hast du schon' })
          : h('span', { class: 'price', text: creative ? 'gratis' : u.money(price) }),
        h('span', { class: 'why', text: maxed ? '' : locked ? 'Ab Stufe ' + (e.level || 1) + ' · ' + levelName(e.level || 1) : why }),
        maxed || locked ? null : h('button', { class: 'btn small' + (can.ok ? ' primary' : ''), type: 'button', disabled: !can.ok, text: can.ok ? 'Kaufen' : 'Zu teuer', onclick: function () { buy(e); } })));
    return el;
  }

  ui.registerSheet('shop', {
    title: 'Laborladen',
    sub: function () { return G.state.mode === 'creative' ? 'alles gratis' : G.economy.moneyText ? G.economy.moneyText() : ''; },
    render: function (body) {
      var all = (G.SHOP || []).filter(function (e) { return e && e.id && e.gives; });
      var shown = 0;
      body.appendChild(h('p', { class: 'muted', text: 'Hier gibt es nur Dinge, die in deinem Labor wirklich funktionieren. Wasser und Kochsalz gehen nie aus.' }));
      CATS.forEach(function (c) {
        var list = all.filter(function (e) { return (e.cat || 'glas') === c.id && G.economy.canBuy(e.id).reason !== 'unknown'; });
        if (!list.length) return;
        list.sort(function (a, b) { return (a.level || 1) - (b.level || 1) || (a.price || 0) - (b.price || 0); });
        body.appendChild(h('h3', { text: c.name }));
        var grid = h('div', { class: 'shop-grid' });
        list.forEach(function (e) { grid.appendChild(card(e)); shown++; });
        body.appendChild(grid);
      });
      if (!shown) body.appendChild(h('p', { text: 'Der Laden ist gerade leer.' }));
    },
  });
  G.on('money', function () { if (ui.currentSheet() === 'shop') ui.refreshSheet('shop'); });

  /* ---- Verkaufskiste -------------------------------------------------------------- */
  var saleOpen = false;
  function saleDialog(item) {
    if (saleOpen || !item) return;
    var a = G.economy.appraise(item.id);
    if (a.reason === 'empty' || a.reason === 'stock' || a.reason === 'missing') { ui.toast(a.hint || 'Das kann die Kiste nicht annehmen.', { kind: 'warn' }); return; }
    var rows = a.lines.map(function (l) {
      var parts = l.parts ? l.parts.map(function (p) { return u.esc(p.name) + ' ' + ui.E(p.amount); }).join(' · ') : '';
      return '<tr><td><b>' + u.esc(l.name) + '</b><small>' + u.esc(u.units(l.amount)) + (l.unit > 0 ? ' × ' + u.money(l.unit) : '') + (l.note ? ' · ' + u.esc(l.note) : '') + (parts ? '<br>' + parts : '') + '</small></td><td class="n">' + u.money(l.total) + '</td></tr>';
    }).join('');
    var title = a.product ? a.product.name : (a.lines.length === 1 ? a.lines[0].name : 'Gemisch aus ' + (a.itemName || 'dem Gefäß'));
    var html = '<table class="lines">' + rows + '<tr class="sum"><td>Du bekommst</td><td class="n">' + u.money(a.total) + '</td></tr></table>';
    saleOpen = true;
    if (!a.sellable) {
      html += '<div class="note warn">' + u.esc(a.hint || 'Rohstoffe sind gratis und bringen nichts ein. Stelle daraus erst ein Produkt her.') + '</div>';
      ui.dialog({ title: 'Dafür zahlt die Kiste nichts', html: html,
        buttons: [{ label: 'Behalten', value: false }, { label: a.keepsVessel ? 'In den Ausguss' : 'Entsorgen', value: true, icon: 'trash' }],
      }).then(function (yes) { saleOpen = false; if (yes && G.world.discard) G.world.discard(item.id); });
      return;
    }
    var o = a.product && G.orders ? G.orders.forProduct(a.product.id) : null;
    if (o) {
      var prodLine = a.lines.filter(function (l) { return l.product; })[0], give = prodLine ? Math.min(prodLine.amount, o.left) : 0;
      html += '<div class="note">' + ui.icon('clip') + ' <b>Auftrag:</b> ' + u.esc(o.who) + ' – ' + ui.E(give) + ' zählen mit' +
        (give >= o.left - 0.05 ? ', damit ist er <b>erfüllt</b> (+' + u.money(o.reward) + ').' : ', danach fehlen noch ' + ui.E(o.left - give) + '.') + '</div>';
    }
    html += '<p class="muted">' + (a.keepsVessel ? 'Verkauft wird nur der Inhalt. Das Gefäß bleibt dir erhalten.' : 'Die Probe wird mit ihrem Behälter abgegeben.') + '</p>';
    ui.confirm({ title: 'Verkaufen: ' + title, html: html, confirm: 'Verkaufen', icon: 'crate' }).then(function (yes) {
      saleOpen = false;
      if (!yes) return;
      var r = G.economy.sell(item.id);
      if (r.ok) ui.toast('Verkauft für ' + u.money(r.total) + '.', { kind: 'good' });
      else ui.toast(r.message || 'Der Verkauf hat nicht geklappt.', { kind: 'warn' });
    });
  }
  G.on('sale:request', function (p) {
    var item = p && p.id && p.type ? p : p && p.item;
    if (typeof item === 'string') item = G.world.get(item);
    saleDialog(item);
  });
})(window.G = window.G || {});
