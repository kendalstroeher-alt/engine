/* ============================================================================
 * 10. MENÜS UND OBERFLÄCHE · Einstellungen
 *     Ton, Spielmodus, Aufräumen, Spielstand (Sicherung, Löschen), Hilfe.
 * ========================================================================== */
(function (G) {
  'use strict';
  var u = G.u, ui = G.ui, h = ui.h;

  function setting(key, value) {
    G.state.settings[key] = value;
    if (G.save) { if (G.save.markDirty) G.save.markDirty(); else G.save.dirty = true; }
    if (G.audio) {
      try {
        if (key === 'sfx' && G.audio.setVolume) G.audio.setVolume(value);
        if (key === 'mute' && G.audio.setMute) G.audio.setMute(value);
        if (key === 'ambience' && G.audio.ambience) G.audio.ambience(value);
      } catch (e) { console.error(e); }
    }
    G.emit('settings', { key: key, value: value });
  }
  function toggleRow(title, sub, key, onChange) {
    var sw = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(!!G.state.settings[key]), 'aria-label': title,
      onclick: function () {
        var v = sw.getAttribute('aria-checked') !== 'true';
        sw.setAttribute('aria-checked', String(v)); setting(key, v);
        if (onChange) onChange(v);
      } });
    return h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: title }), sub ? h('span', { text: sub }) : null), sw);
  }

  function tidyDialog() {
    var c1 = h('input', { type: 'checkbox', id: 'tidy-samples' }), c2 = h('input', { type: 'checkbox', id: 'tidy-empty' });
    var node = h('div', null,
      h('p', { text: 'Verschüttetes und Ruß werden weggewischt, alles kommt ordentlich an seinen Platz. Dein Fortschritt bleibt.' }),
      h('label', { class: 'check', for: 'tidy-samples' }, c1, 'Elementproben entsorgen'),
      h('label', { class: 'check', for: 'tidy-empty' }, c2, 'Alle Gefäße ausleeren'));
    ui.confirm({ title: 'Labor aufräumen', node: node, confirm: 'Aufräumen', icon: 'broom' }).then(function (yes) {
      if (!yes) return;
      G.world.tidy({ samples: c1.checked, empty: c2.checked });
      ui.closeSheet(); ui.toast('Alles wieder an seinem Platz.', { kind: 'good' });
    });
  }
  function resetDialog() {
    var mode = G.state.mode === 'creative' ? 'Kreativ' : 'Tycoon';
    ui.confirm({ title: 'Spielstand wirklich löschen?', danger: true, confirm: 'Endgültig löschen',
      html: '<p>Der <b>' + mode + '-Spielstand</b> wird vollständig zurückgesetzt: Geld, gekaufte Geräte, Gefäßinhalte und Entdeckungen. Das lässt sich nicht rückgängig machen.</p><p class="muted">Der andere Spielmodus und deine Einstellungen bleiben erhalten.</p>',
    }).then(function (yes) {
      if (!yes) return;
      G.save.reset();
      ui.closeSheet(); ui.toast('Neuer Spielstand begonnen.');
    });
  }
  function switchMode(mode) {
    if (G.state.mode === mode) return;
    G.save.switchMode(mode);
    ui.closeSheet();
    ui.toast(mode === 'creative' ? 'Kreativmodus: alles frei, keine Aufgaben.' : 'Zurück im Tycoon-Modus.', { kind: 'good' });
  }

  ui.registerSheet('settings', {
    title: 'Einstellungen',
    render: function (body) {
      var s = G.state.settings, creative = G.state.mode === 'creative';

      body.appendChild(h('h3', { text: 'Spielmodus' }));
      body.appendChild(h('div', { class: 'modes' },
        h('button', { class: 'mode' + (creative ? '' : ' on'), type: 'button', onclick: function () { switchMode('tycoon'); } },
          h('b', { text: 'Tycoon' }), h('span', { text: 'Produkte herstellen, verkaufen, Labor ausbauen.' })),
        h('button', { class: 'mode' + (creative ? ' on' : ''), type: 'button', onclick: function () { switchMode('creative'); } },
          h('b', { text: 'Kreativ' }), h('span', { text: 'Alles gratis, kein Druck, frei experimentieren.' }))));
      body.appendChild(h('p', { class: 'muted', text: 'Beide Modi haben getrennte Spielstände. Beim Wechseln geht nichts verloren.' }));
      if (creative) body.appendChild(toggleRow('Rohstoffe verkaufbar', 'Im Kreativmodus auch Gratis-Stoffe für einen Symbolpreis abgeben.', 'rawSale'));

      body.appendChild(h('h3', { text: 'Ton' }));
      body.appendChild(toggleRow('Stumm', 'Das Spiel funktioniert auch ganz ohne Ton.', 'mute'));
      var range = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(s.sfx), 'aria-label': 'Lautstärke der Effekte', id: 'set-sfx',
        oninput: function () { setting('sfx', +range.value); }, onchange: function () { G.emit('ui:tap'); } });
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Effekte' }), h('span', { text: 'Glas, Gießen, Rühren, Kasse' })), range));
      body.appendChild(toggleRow('Laboratmosphäre', 'Sehr leises Raumgeräusch. Musik gibt es bewusst keine.', 'ambience'));

      body.appendChild(h('h3', { text: 'Labor' }));
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Labor aufräumen' }), h('span', { text: 'Wischt Verschüttetes weg und räumt alles ordentlich ein.' })),
        h('button', { class: 'btn small', type: 'button', html: ui.icon('broom') + '<span>Aufräumen</span>', onclick: tidyDialog })));
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Tutorial' }), h('span', { text: 'Die Einführung noch einmal Schritt für Schritt.' })),
        h('button', { class: 'btn small', type: 'button', text: 'Neu starten', onclick: function () { ui.closeSheet(); G.emit('tutorial:restart'); } })));

      body.appendChild(h('h3', { text: 'So funktioniert die Wirtschaft' }));
      body.appendChild(h('div', { class: 'note', html:
        'Elementproben und Vorräte aus dem Regal sind <b>immer gratis</b> – du kannst dich nie festspielen. Dafür zahlt die Verkaufskiste für Rohstoffe nichts. ' +
        'Geld gibt es für <b>hergestellte Produkte</b> (zum Beispiel eine fertig gerührte Salzlösung), für erfüllte Aufträge und als Prämie für neue Entdeckungen. ' +
        'Alle Mengen sind <b>vereinfachte Spieleinheiten</b> (E), keine echten Messwerte.' }));

      body.appendChild(h('h3', { text: 'Spielstand' }));
      var ok = G.save.available !== false;
      body.appendChild(h('div', { class: 'note' + (ok ? '' : ' warn'), html: ok
        ? 'Dein Spielstand wird automatisch <b>in diesem Browser auf diesem Gerät</b> gespeichert. Der Browser kann diesen Speicher löschen – etwa beim Leeren der Website-Daten, im privaten Modus oder wenn du die Seite lange nicht öffnest. Eine Sicherung als Text schützt davor.'
        : '<b>Speichern ist hier gerade nicht möglich</b> (der Browser lässt es nicht zu). Du kannst spielen, aber beim Schließen geht der Fortschritt verloren. Sichere ihn unten als Text.' }));
      var cs = G.cloud ? G.cloud.status : 'off';
      if (cs === 'on') body.appendChild(h('div', { class: 'note', html: 'Zusätzlich wird dein Spielstand <b>in deinem Claude-Konto</b> gesichert (privat, nur für dich). So bleibt er auch erhalten, wenn der Browser-Speicher geleert wird.' }));
      else if (cs === 'readonly') body.appendChild(h('div', { class: 'note warn', text: 'Die Sicherung im Claude-Konto ist für dich auf dieser Seite nicht freigegeben. Es gilt nur der Browser-Speicher.' }));
      var out = h('textarea', { readonly: true, id: 'save-out', 'aria-label': 'Sicherung', placeholder: 'Tippe auf „Sicherung erstellen“.' });
      var inp = h('textarea', { id: 'save-in', 'aria-label': 'Sicherung einfügen', placeholder: 'Sicherungstext hier einfügen …' });
      var msg = h('p', { class: 'muted', role: 'status' });
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Sicherung als Text' }), h('span', { text: 'Kopieren und zum Beispiel in den Notizen aufbewahren.' })),
        h('button', { class: 'btn small', type: 'button', text: 'Sicherung erstellen', onclick: function () {
          out.value = G.save.export(); out.focus(); out.select();
          var done = function (t) { msg.textContent = t; };
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(function () { done('In die Zwischenablage kopiert.'); }, function () { done('Markiere den Text und kopiere ihn von Hand.'); });
            else done('Markiere den Text und kopiere ihn von Hand.');
          } catch (e) { done('Markiere den Text und kopiere ihn von Hand.'); }
        } })));
      body.appendChild(out);
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Sicherung einspielen' }), h('span', { text: 'Ersetzt die aktuellen Spielstände durch die Sicherung.' })),
        h('button', { class: 'btn small', type: 'button', text: 'Einspielen', onclick: function () {
          var text = inp.value;
          if (!text.trim()) { msg.textContent = 'Füge zuerst deinen Sicherungstext ein.'; return; }
          ui.confirm({ title: 'Sicherung einspielen?', html: '<p>Die aktuellen Spielstände werden durch die Sicherung ersetzt.</p>', confirm: 'Einspielen' }).then(function (yes) {
            if (!yes) return;
            var r = G.save.import(text);
            if (r.ok) { ui.closeSheet(); ui.toast('Sicherung eingespielt.', { kind: 'good' }); }
            else msg.textContent = r.error || 'Das ist kein gültiger Spielstand.';
          });
        } })));
      body.appendChild(inp);
      body.appendChild(msg);
      body.appendChild(h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', { text: 'Spielstand löschen' }), h('span', { text: 'Setzt den aktuellen Modus vollständig zurück.' })),
        h('button', { class: 'btn small danger', type: 'button', html: ui.icon('trash') + '<span>Löschen</span>', onclick: resetDialog })));

      body.appendChild(h('h3', { text: 'Über das Spiel' }));
      body.appendChild(h('p', { class: 'muted', html: 'ELEMENTS – Mein Chemie-Tycoon · Version 1.0<br>Alle Stoffe sind virtuelle Modelle. Die Vorgänge sind für das Spiel vereinfacht und keine Anleitung für echte Experimente.<br>Schriften: Fredoka und Caveat (SIL Open Font License).' }));
    },
  });
})(window.G = window.G || {});
