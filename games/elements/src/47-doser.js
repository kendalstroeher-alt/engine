/* ============================================================================
 * 4d. GERÄTE · Abfüllautomat (G.doser)
 *     Trägt ein Gefäß, dosiert die Zutaten EINES gewählten Rezepts wirklich
 *     hinein (G.chem.add) und rührt. Erkannt wird das Produkt von derselben
 *     Chemie wie beim Mischen von Hand – der Automat schummelt nichts herbei.
 *     Regeln:
 *       - nur Rezepte, die schon einmal selbst hergestellt und verkauft wurden
 *       - nur Zutaten, die als Vorratsbehälter im Labor stehen
 *       - mit dem Upgrade "Verkaufsrohr" verkauft er von allein, aber nur zum
 *         Großhandelspreis (AUTO_SHARE); Verkauf von Hand bleibt voll bezahlt
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, M = G.machines;
  if (!M || !M.register) return;
  var D = G.doser = { RATE: 4, FILL: 0.9, AUTO_SHARE: 0.4 };

  function S() { return G.state; }
  function creative() { return !!(S() && S().mode === 'creative'); }
  function product(id) { var P = G.PRODUCTS || []; for (var i = 0; i < P.length; i++) if (P[i].id === id) return P[i]; return null; }
  function hasStock(id) {
    var l = (S() && S().items) || [];
    for (var i = 0; i < l.length; i++) if (l[i].type === 'stock' && l[i].sub === id) return true;
    return false;
  }
  function hint(text) { G.emit('hint', { text: text, kind: 'info' }); }
  function dirty() { if (G.save) G.save.dirty = true; }

  /** Dosierplan eines Produkts: [{ id, phase, frac }] (Anteile, Summe 1) – oder null, wenn der Automat das nicht kann. */
  D.plan = function (p) {
    if (!p || !(p.valuePerUnit > 0) || !Array.isArray(p.recipe) || !p.recipe.length) return null;
    var out = [], rest = -1, sum = 0, i;
    for (i = 0; i < p.recipe.length; i++) {
      var r = p.recipe[i], ph = r.phase || (r.phases && r.phases[0]);
      if (!G.SUB[r.id] || !(r.minFrac > 0)) return null;
      if (ph !== 'liquid' && ph !== 'dissolved' && ph !== 'solid') return null;
      var f = Math.min(r.minFrac * 1.2, r.minFrac + 0.008);
      if (r.maxFrac > 0) f = Math.min(f, (r.minFrac + r.maxFrac) / 2);
      out.push({ id: r.id, phase: ph === 'liquid' ? 'liquid' : 'solid', frac: f, min: r.minFrac });
      if (r.id === 'h2o' && rest < 0) rest = i; else sum += f;
    }
    if (rest >= 0) {
      if (1 - sum < out[rest].min) return null;
      out[rest].frac = 1 - sum;
    } else {
      if (!(sum > 0)) return null;
      for (i = 0; i < out.length; i++) out[i].frac /= sum;
    }
    out.sort(function (a, b) { return (a.phase === 'liquid' ? 0 : 1) - (b.phase === 'liquid' ? 0 : 1); });
    return out;
  };
  /** Stehen alle Zutaten als Vorrat im Labor? */
  D.canDose = function (p) {
    var plan = D.plan(p);
    if (!plan) return false;
    for (var i = 0; i < plan.length; i++) if (!hasStock(plan[i].id)) return false;
    return true;
  };
  /** Rezepte, die der Automat gerade anbieten darf. */
  D.recipes = function () {
    var known = (S().discoveries && S().discoveries.products) || {};
    return (G.PRODUCTS || []).filter(function (p) { return (creative() || known[p.id]) && D.canDose(p); });
  };
  D.hasAutosell = function () { var o = S() && S().owned; return !!(o && o.upgrades && o.upgrades.autosell); };

  /** Kurzer Zustandstext für Karte und Tests. */
  D.status = function (m) {
    var p = product(m.recipe);
    if (!p) return 'Kein Rezept gewählt';
    var st = m._st || (m.on ? 'wait' : 'off');
    return p.name + ' · ' + ({ off: 'aus', wait: 'wartet auf ein Gefäß', dose: 'dosiert', mix: 'rührt', ready: 'fertig',
      blocked: 'Gefäß erst leeren', stuck: 'gelingt hier nicht', norecipe: 'Zutat fehlt im Vorrat' }[st] || st);
  };

  /** Rezeptwahl als Dialog. */
  D.pick = function (m) {
    var ui = G.ui; if (!ui || !ui.dialog) return Promise.resolve(null);
    var list = D.recipes(), node = document.createElement('div');
    node.className = 'recipes';
    if (!list.length) {
      var p0 = document.createElement('p'); p0.className = 'muted';
      p0.textContent = 'Noch kein Rezept verfügbar. Der Automat mischt nur, was du schon einmal selbst hergestellt und verkauft hast – und nur aus Zutaten, die als Vorrat im Regal stehen.';
      node.appendChild(p0);
    }
    return ui.dialog({
      title: 'Rezept für den Abfüllautomaten', node: node, buttons: [{ label: 'Schließen', value: null }],
      onOpen: function (box, finish) {
        list.forEach(function (p) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'btn recipe' + (m.recipe === p.id ? ' primary' : '');
          b.setAttribute('data-recipe', p.id);
          var parts = D.plan(p).map(function (s) { return G.SUB[s.id].name + ' ' + Math.round(s.frac * 100) + ' %'; }).join(' · ');
          b.innerHTML = '<b>' + u.esc(p.name) + '</b><small>' + u.esc(parts) + '</small>';
          b.onclick = function () { finish(p.id); };
          node.appendChild(b);
        });
      },
    }).then(function (id) {
      if (typeof id !== 'string' || !product(id)) return null;
      D.setRecipe(m, id);
      return id;
    });
  };
  D.setRecipe = function (m, id) {
    m.recipe = id; m._st = null; m._t = 0; m._t2 = 0;
    dirty();
    G.emit('machine:toggle', { item: m, on: m.on });       // Karte neu zeichnen, speichern
  };

  function setSt(m, st, text) {
    if (m._st === st) return;
    m._st = st; m._t = 0; m._t2 = 0;
    if (text) hint(text);
  }
  function autosell(m, guest, p) {
    var a = G.economy.appraise(guest);
    if (!a.sellable || !a.product || a.product.id !== p.id) return false;
    var total = u.r2(a.total * D.AUTO_SHARE);
    G.chem.empty(guest);
    G.economy.addMoney(total, 'auto');
    m.made = (m.made || 0) + 1;
    dirty();
    G.emit('autosale', { total: total, lines: a.lines, item: guest, machine: m, product: a.product });
    return true;
  }

  M.register('doser', {
    deco: 'stirbar',
    accepts: function (m, it) { var T = it ? G.ITEM_TYPES[it.type] : null; return !!T && T.kind === 'vessel'; },
    env: function (m) { return m.on ? { stirring: 1 } : null; },
    switchHit: function (m, lx, ly) { return lx > 14 && lx < 60 && ly > -24 && ly < 8; },
    toggle: function (m) {
      if (!product(m.recipe)) { D.pick(m).then(function (id) { if (id && !m.on) M.toggle(m.id); }); return false; }
      return !m.on;
    },
    onPlace: function (m) { if (!product(m.recipe)) hint('Tippe den Abfüllautomaten an und wähle ein Rezept.'); },
    tick: function (m, dt, guest) {
      run(m, dt, guest);
      if (m._st !== m._shown) { m._shown = m._st; G.emit('doser:state', { item: m }); }
    },
    actions: function (m) {
      var p = product(m.recipe);
      return [
        { id: 'recipe', label: p ? 'Rezept' : 'Rezept wählen', icon: 'list', primary: !p, run: function () { D.pick(m); } },
        { id: 'toggle', label: m.on ? 'Ausschalten' : 'Einschalten', icon: 'power', primary: !!p && !m.on, run: function () { return M.toggle(m.id); } },
      ];
    },
  });
  function run(m, dt, guest) {
      m._pour = Math.max(0, (m._pour || 0) - dt * 5);
      m._rpm = u.damp(m._rpm || 0, m.on ? 1 : 0, 3.5, dt);
      if (!m.on) { m._st = 'off'; return; }
      var p = product(m.recipe), plan = p ? D.plan(p) : null, i;
      if (!plan) { m.on = false; m._st = 'off'; return; }
      for (i = 0; i < plan.length; i++) if (!hasStock(plan[i].id)) {
        setSt(m, 'norecipe', 'Dem Abfüllautomaten fehlt ' + G.SUB[plan[i].id].name + ' im Vorrat.'); return;
      }
      if (!guest || guest.state !== 'rest') { setSt(m, 'wait'); return; }
      // Fremdes im Gefäß? Dann rührt er nichts hinein.
      var c = guest.contents || [], ok = {};
      for (i = 0; i < plan.length; i++) ok[plan[i].id] = true;
      for (i = 0; i < c.length; i++) if (c[i] && c[i].amount > 0.05 && !ok[c[i].id]) {
        setSt(m, 'blocked', 'Im Gefäß auf dem Abfüllautomaten ist etwas anderes als das Rezept. Leere es erst.'); return;
      }
      var target = G.chem.cap(guest) * D.FILL, budget = D.RATE * dt;
      for (i = 0; i < plan.length; i++) {
        var want = target * plan[i].frac, have = G.chem.amount(guest, plan[i].id);
        if (have < want - 0.02) {
          var got = G.chem.add(guest, plan[i].id, Math.min(budget, want - have), plan[i].phase);
          if (got > 0) {
            if (m._st !== 'dose') { m._st = 'dose'; m._t = 0; m._t2 = 0; }
            m._pour = 1; m._pourSub = plan[i].id;
            m._se = (m._se || 0) + dt;
            if (m._se >= 0.25) { m._se = 0; G.emit('doser:pour', { item: m, guest: guest, sub: plan[i].id }); }
            return;
          }
        }
      }
      var match = G.chem.matchProduct(guest);
      if (match && match.id === p.id) {
        if (m._st !== 'ready') {
          m._st = 'ready'; m._t = 0;
          if (!D.hasAutosell()) { m.made = (m.made || 0) + 1; G.emit('doser:ready', { item: m, guest: guest, product: p }); }
        }
        m._t += dt;
        if (D.hasAutosell() && m._t > 1.2 && autosell(m, guest, p)) m._st = 'wait';
        return;
      }
      if (m._st === 'stuck') return;
      if (m._st !== 'mix') { m._st = 'mix'; m._t2 = 0; }
      m._t2 += dt;
      if (m._t2 > 45) setSt(m, 'stuck', p.name + ' gelingt in diesem Gefäß gerade nicht. Leere es und lass den Automaten neu beginnen.');
  }

  G.on('doser:ready', function (e) {
    hint(e.product.name + ' ist fertig. Verkaufe den Inhalt' + (D.hasAutosell() ? '.' : ' – mit dem Verkaufsrohr aus dem Laden ginge das von allein.'));
  });
  G.on('autosale', function (e) {
    if (e.machine._told) return;
    e.machine._told = true;
    if (G.ui && G.ui.toast) G.ui.toast('Automat: ' + e.product.name + ' verkauft · +' + u.money(e.total));
  });
})(window.G = window.G || {});
