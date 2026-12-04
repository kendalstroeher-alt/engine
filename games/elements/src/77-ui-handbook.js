/* ============================================================================
 * 8f. OBERFLÄCHE · Handbuch
 *     Nachschlagewerk für alles, was im Spiel modelliert ist: jeder Vorgang
 *     (was hinein muss, welches Gerät, was entsteht), jedes Rezept, jedes Gerät.
 *     Alles wird aus den Spieldaten erzeugt – das Handbuch kann nichts
 *     versprechen, was die Chemie des Spiels nicht kann.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui;
  if (!ui || !ui.registerSheet) return;
  var st = { q: '', f: 'all' };
  var PH = { liquid: 'flüssig', solid: 'fest', dissolved: 'gelöst', gas: 'Gas', crystal: 'Kristalle' };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sub(id) { return G.SUB[id] || null; }
  function name(id) { var s = sub(id); return s ? s.name : id; }
  function disc(kind) { return (G.state.discoveries && G.state.discoveries[kind]) || {}; }
  function phases(p) { return Array.isArray(p) ? p : (p ? [p] : []); }
  function inLab(id) { return (G.state.items || []).some(function (i) { return i.type === 'stock' && i.sub === id; }); }
  function shopFor(id) { return (G.SHOP || []).filter(function (e) { return e.gives && e.gives.stock === id; })[0] || null; }
  function madeBy(id) { return (G.REACTIONS || []).filter(function (r) { return (r.outputs || []).some(function (o) { return o.id === id; }); })[0] || null; }
  function hasDevice(w) { return !!(G.orders && G.orders.hasDevice(w)); }

  /** Woher bekommt man diesen Stoff? { text, have } */
  function source(id) {
    var s = sub(id);
    if (!s) return { text: 'unbekannt', have: false };
    if (inLab(id)) return { text: 'steht im Regal', have: true };
    var e = shopFor(id);
    if (e) return { text: 'Laden: ' + u.money(e.price) + ' ab Stufe ' + e.level, have: false };
    if (s.kind === 'element') return { text: 'Probe aus dem Periodensystem', have: true };
    var r = madeBy(id);
    if (r) return { text: 'entsteht bei „' + r.name + '“', have: !!disc('substances')[id] };
    return { text: 'entsteht im Versuch', have: !!disc('substances')[id] };
  }
  /** Was der Vorgang außer den Stoffen braucht: [{ text, have }] */
  function conditions(r) {
    var n = r.needs || {}, out = [];
    if (r.where === 'chamber') out.push({ text: 'Reaktionskammer', have: hasDevice('chamber') });
    if (r.where === 'furnace') out.push({ text: 'Schmelzofen (Stoffe in die feuerfeste Schale)', have: hasDevice('furnace') });
    if (n.spark) out.push({ text: 'Zündfunke: in der Kammer auf „Zünden“ tippen', have: hasDevice('spark') });
    if (n.flame) out.push({ text: 'offene Flamme: Brenner', have: hasDevice('flame') });
    if (n.minTemp) out.push({ text: 'Wärme (mindestens ' + Math.round(n.minTemp) + ' °C im Spiel): Heizplatte oder Brenner', have: hasDevice('heat') || hasDevice('furnace') });
    if (n.stir) out.push({ text: 'Rühren: Glasstab oder Magnetrührer', have: true });
    if (r.catalysts && r.catalysts.length) out.push({ text: 'Helfer im Gefäß: ' + r.catalysts.map(function (c) { return name(c.id); }).join(', '), have: r.catalysts.every(function (c) { return source(c.id).have; }) });
    if (!out.length) out.push({ text: 'einfach im Gefäß zusammengeben', have: true });
    return out;
  }
  function canDo(r) {
    return (r.inputs || []).every(function (i) { return source(i.id).have; }) && conditions(r).every(function (c) { return c.have; });
  }
  function line(label, text) { var p = el('p', 'hb-line'); p.appendChild(el('b', null, label + ' ')); p.appendChild(document.createTextNode(text)); return p; }
  function list(label, rows) {
    var w = el('div', 'hb-list'); w.appendChild(el('b', null, label));
    rows.forEach(function (r) { var d = el('div', 'hb-row' + (r.have ? ' have' : '')); d.appendChild(el('i', null, r.have ? '✓' : '·')); d.appendChild(el('span', null, r.text)); w.appendChild(d); });
    return w;
  }

  function rxCard(r) {
    var known = !!disc('reactions')[r.id], ready = canDo(r);
    var e = el('div', 'entry hb' + (known ? ' known' : ''));
    var h4 = el('h4'); h4.appendChild(el('span', null, r.name));
    h4.appendChild(el('small', null, known ? '✓ schon entdeckt' : (ready ? 'jetzt möglich' : 'noch nicht entdeckt')));
    e.appendChild(h4);
    if (r.eq) e.appendChild(el('div', 'eq', r.eq));
    e.appendChild(list('Du brauchst', (r.inputs || []).map(function (i) {
      var s = source(i.id), ph = phases(i.phase).map(function (p) { return PH[p] || p; }).join(' oder ');
      return { text: name(i.id) + (ph ? ' (' + ph + ')' : '') + ' – ' + s.text, have: s.have };
    })));
    e.appendChild(list('So geht es', conditions(r)));
    e.appendChild(line('Es entsteht:', (r.outputs || []).map(function (o) { return name(o.id) + (phases(o.phase)[0] === 'gas' ? ' (Gas)' : ''); }).join(', ') || '–'));
    if (r.text) e.appendChild(el('p', null, r.text));
    var row = el('div', 'row'); row.innerHTML = ui.labelChip(r.label) + (r.bonus > 0 && !known && G.state.mode !== 'creative' ? '<span class="lbl plain">Entdeckerbonus ' + u.esc(u.money(r.bonus)) + '</span>' : '');
    e.appendChild(row);
    return e;
  }
  function prodCard(p) {
    var known = !!disc('products')[p.id], crystal = p.recipe.some(function (r) { return phases(r.phase || r.phases)[0] === 'crystal'; });
    var e = el('div', 'entry hb' + (known ? ' known' : ''));
    var h4 = el('h4'); h4.appendChild(el('span', null, p.name));
    h4.appendChild(el('small', null, (known ? '✓ schon verkauft · ' : '') + u.money(p.valuePerUnit || 0) + ' je Einheit'));
    e.appendChild(h4);
    e.appendChild(list('Rezept', p.recipe.map(function (r) {
      var s = source(r.id), ph = phases(r.phase || r.phases).map(function (x) { return PH[x] || x; }).join(' oder ');
      return { text: 'mindestens ' + Math.round((r.minFrac || 0) * 100) + ' % ' + name(r.id) + (ph ? ' (' + ph + ')' : '') + ' – ' + s.text, have: s.have };
    })));
    var how = crystal ? 'Erst die Lösung herstellen, dann auf der Heizplatte eindampfen, bis nur Kristalle übrig sind.'
      : p.recipe.some(function (r) { return (r.phase || '') === 'dissolved'; }) ? 'Zusammengeben und rühren, bis alles gelöst ist.' : 'In diesem Verhältnis zusammengeben.';
    e.appendChild(line('So geht es:', how + (p.clean ? ' Es darf nichts anderes im Gefäß sein.' : '')));
    if (G.doser && G.doser.plan(p) && p.recipe.every(function (r) { return shopFor(r.id) || inLab(r.id); })) e.appendChild(line('Automat:', 'Der Abfüllautomat kann dieses Rezept, sobald du es einmal selbst verkauft hast.'));
    if (p.text) e.appendChild(el('p', null, p.text));
    var row = el('div', 'row'); row.innerHTML = ui.labelChip(p.label); e.appendChild(row);
    return e;
  }
  function deviceCard(T) {
    var shop = (G.SHOP || []).filter(function (s) { return s.gives && s.gives.item === T.id; })[0];
    var have = (G.state.items || []).some(function (i) { return i.type === T.id; });
    var e = el('div', 'entry hb' + (have ? ' known' : ''));
    var h4 = el('h4'); h4.appendChild(el('span', null, T.name));
    h4.appendChild(el('small', null, have ? '✓ steht im Labor' : (shop ? 'Laden: ' + u.money(shop.price) + ' ab Stufe ' + shop.level : '')));
    e.appendChild(h4);
    e.appendChild(el('p', null, T.desc || ''));
    var n = (G.REACTIONS || []).filter(function (r) {
      var q = r.needs || {};
      return (T.device && r.where === T.device) || (T.provides || []).some(function (p) { return (p === 'heat' && q.minTemp) || (p === 'flame' && q.flame) || (p === 'spark' && q.spark); });
    }).length;
    if (n) e.appendChild(line('Wofür:', n + ' Vorgänge im Handbuch brauchen so ein Gerät.'));
    return e;
  }
  var BASICS = [
    ['Gießen und Geben', 'Zieh einen Vorrat über ein Gefäß und halte ihn dort – oder tippe erst den Vorrat an, dann „Hineingeben“ und das Zielgefäß. Vorräte im Regal gehen nie aus.'],
    ['Rühren', 'Zieh den Glasstab aus der Leiste ins Gefäß und bewege ihn. Feststoffe lösen sich nur bis zu einer Grenze: Ist das Wasser gesättigt, hilft nur mehr Wasser.'],
    ['Untersuchen', 'Tippe ein Gefäß an und wähle „Untersuchen“. Dort steht, was drin ist – und oft ein Tipp, was zum Produkt noch fehlt.'],
    ['Verkaufen', 'Zieh das Gefäß auf die Verkaufskiste. Geld gibt es nur für Produkte; reine Rohstoffe aus dem Regal sind nichts wert. Das Gefäß bleibt dir.'],
    ['Kristalle züchten', 'Stelle eine Lösung her, setze das Gefäß auf die Heizplatte und schalte ein. Das Wasser verdampft, die Kristalle bleiben zurück und sind mehr wert als die Lösung.'],
    ['Gase', 'Gase entweichen aus offenen Gefäßen. In der Reaktionskammer bleiben sie drin – nur dort lassen sie sich zünden.'],
    ['Aufträge und Stufen', 'Im Laborbuch stehen Bestellungen. Mit dem verdienten Geld steigt deine Stufe, und der Laden bietet neue Stoffe und Geräte an.'],
    ['Automatisieren', 'Der Magnetrührer rührt von allein. Der Abfüllautomat dosiert ein Rezept, das du schon einmal selbst verkauft hast; mit dem Verkaufsrohr verkauft er zum Großhandelspreis.'],
    ['Ehrlich gesagt', 'Das Spiel ist ein vereinfachtes Modell und keine Anleitung für echte Versuche. Passiert bei einer Mischung nichts, ist diese Kombination im Spiel noch nicht untersucht.'],
  ];

  function match(q, parts) { if (!q) return true; var t = parts.join(' ').toLowerCase(); return q.split(/\s+/).every(function (w) { return t.indexOf(w) >= 0; }); }
  function fill(box) {
    box.textContent = '';
    var q = st.q.trim().toLowerCase(), f = st.f, shown = 0;
    function head(t) { box.appendChild(el('h3', null, t)); }
    if ((f === 'all' || f === 'basics') ) {
      var bl = BASICS.filter(function (b) { return match(q, b); });
      if (bl.length) head('Grundlagen');
      bl.forEach(function (b) { var e = el('div', 'entry hb'); e.appendChild(el('h4', null, b[0])); e.appendChild(el('p', null, b[1])); box.appendChild(e); shown++; });
    }
    if (f === 'all' || f === 'rx' || f === 'now') {
      var rl = (G.REACTIONS || []).filter(function (r) {
        if (f === 'now' && !canDo(r)) return false;
        return match(q, [r.name, r.text || '', r.eq || ''].concat((r.inputs || []).concat(r.outputs || []).map(function (i) { return name(i.id); })));
      });
      if (rl.length) head((f === 'now' ? 'Jetzt möglich' : 'Vorgänge und Reaktionen') + ' (' + rl.length + ')');
      rl.forEach(function (r) { box.appendChild(rxCard(r)); shown++; });
    }
    if (f === 'all' || f === 'prod') {
      var pl = (G.PRODUCTS || []).filter(function (p) { return match(q, [p.name, p.text || ''].concat(p.recipe.map(function (i) { return name(i.id); }))); });
      if (pl.length) head('Rezepte zum Verkaufen (' + pl.length + ')');
      pl.forEach(function (p) { box.appendChild(prodCard(p)); shown++; });
    }
    if (f === 'all' || f === 'dev') {
      var dl = Object.keys(G.ITEM_TYPES).map(function (k) { return G.ITEM_TYPES[k]; }).filter(function (T) { return T.kind === 'machine' && match(q, [T.name, T.desc || '']); });
      if (dl.length) head('Geräte (' + dl.length + ')');
      dl.forEach(function (T) { box.appendChild(deviceCard(T)); shown++; });
    }
    if (!shown) box.appendChild(el('p', 'muted', f === 'now' && !q ? 'Gerade ist nichts Neues möglich – schau im Laden nach neuen Stoffen.' : 'Dazu steht nichts im Handbuch. Diese Kombination ist im Spiel noch nicht untersucht.'));
  }

  ui.registerSheet('handbook', {
    title: 'Handbuch', sub: 'zum Nachschlagen',
    render: function (body) {
      var search = el('input', 'hb-search');
      search.type = 'search'; search.id = 'hb-search'; search.placeholder = 'Suchen: Stoff, Vorgang, Produkt …'; search.value = st.q;
      search.setAttribute('aria-label', 'Im Handbuch suchen'); search.autocomplete = 'off'; search.spellcheck = false;
      var chips = el('div', 'tabs'); chips.style.padding = '0 0 10px';
      var box = el('div', 'hb-box');
      [['all', 'Alles'], ['now', 'Jetzt möglich'], ['rx', 'Vorgänge'], ['prod', 'Rezepte'], ['dev', 'Geräte'], ['basics', 'Grundlagen']].forEach(function (c) {
        var b = el('button', 'fchip' + (st.f === c[0] ? ' on' : ''), c[1]); b.type = 'button'; b.setAttribute('data-f', c[0]);
        b.onclick = function () { st.f = c[0]; Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('on', x === b); }); fill(box); body.scrollTop = 0; };
        chips.appendChild(b);
      });
      search.oninput = function () { st.q = search.value; fill(box); };
      body.appendChild(search); body.appendChild(chips); body.appendChild(box);
      fill(box);
    },
  });
  G.handbook = { canDo: canDo, source: source, conditions: conditions };
})(window.G = window.G || {});
