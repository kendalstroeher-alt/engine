/* ============================================================================
 * 0. KERN · Namensraum G, Konstanten, Hilfsfunktionen (G.u), Ereignisbus
 *
 *    Alles hier ist reine Logik ohne DOM. Jede andere Datei hängt sich an
 *    window.G an. Konstanten folgen der Szene aus der Spezifikation (§3):
 *    Welt-Einheiten, Ursprung oben links, WORLD_H = 800.
 * ========================================================================== */
(function (G) {
  'use strict';

  G.VERSION = 1;

  /* ---- Szene (Welt-Einheiten) ------------------------------------------- */
  G.WORLD_H = 800;        // feste Welthöhe
  G.WORLD_W0 = 640;       // Startbreite des Labors
  G.EXPAND_W = 320;       // Zuwachs pro Laborerweiterung
  G.WORLD_PAD = 20;       // Gegenstände bleiben in [PAD, world.w - PAD]
  G.CEIL_Y = 110;         // darüber: nur Wand / Lampenkabel
  G.SHELF2_Y = 165;       // oberes Regal (erst nach Ausbau)
  G.SHELF_Y = 285;        // Hauptregal
  G.TABLE_Y = 500;        // Tischplatte
  G.TABLE_APRON = 32;     // Zarge 500–532
  G.FLOOR_Y = 690;        // Bodenlinie
  G.DOCK_Y = 715;         // darunter liegt die DOM-Leiste
  G.CRATE_DX = 78;        // Verkaufskiste: x = cam.x + view.w - CRATE_DX
  G.BIN_DX = 62;          // Ausguss:       x = cam.x + BIN_DX
  G.ROOM_TEMP = 20;

  /** Bekannte Ablageflächen (Name -> y der Oberfläche). Maschinen: 'machine:<id>'. */
  G.SURFACES = { table: G.TABLE_Y, shelf: G.SHELF_Y, shelf2: G.SHELF2_Y };

  G.LIMITS = { items: 40, samples: 14, particles: 450 };
  G.SAMPLE_UNITS = 20;
  /** Gieß-Geschwindigkeiten in Einheiten pro Sekunde (§7). */
  G.POUR_RATE = { liquid: 34, solid: 14, gas: 20 };

  /* ---- Hilfsfunktionen -------------------------------------------------- */
  var u = G.u = {};

  u.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  u.clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  u.lerp = function (a, b, t) { return a + (b - a) * t; };
  u.invLerp = function (a, b, v) { return a === b ? 0 : (v - a) / (b - a); };
  u.smooth = function (t) { t = u.clamp01(t); return t * t * (3 - 2 * t); };
  /** Bewegt cur höchstens um maxDelta auf target zu. */
  u.approach = function (cur, target, maxDelta) {
    return cur < target ? Math.min(target, cur + maxDelta) : Math.max(target, cur - maxDelta);
  };
  /** Bildraten-unabhängiges exponentielles Annähern (lambda = 1/Zeitkonstante). */
  u.damp = function (cur, target, lambda, dt) { return target + (cur - target) * Math.exp(-lambda * dt); };
  u.dist = function (x1, y1, x2, y2) { var dx = x2 - x1, dy = y2 - y1; return Math.sqrt(dx * dx + dy * dy); };
  u.easeOutCubic = function (t) { t = 1 - u.clamp01(t); return 1 - t * t * t; };
  u.easeInOutCubic = function (t) { t = u.clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  u.easeOutBack = function (t) { t = u.clamp01(t) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; };

  /** rnd() -> [0,1) ; rnd(a) -> [0,a) ; rnd(a,b) -> [a,b) */
  u.rnd = function (a, b) {
    if (a === undefined) return Math.random();
    if (b === undefined) return Math.random() * a;
    return a + Math.random() * (b - a);
  };
  u.rndInt = function (a, b) { return Math.floor(u.rnd(a, b + 1)); };
  u.pick = function (arr) { return arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined; };
  u.chance = function (p) { return Math.random() < p; };
  /** Reproduzierbarer Zufallsgenerator (mulberry32) für Tests und stabile Muster. */
  u.rng = function (seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  var uidN = 0;
  /** Sitzungsweit eindeutige Kennung (nicht für gespeicherte Gegenstände – die nutzen state.nextId). */
  u.uid = function (prefix) { uidN += 1; return (prefix || 'u') + uidN.toString(36) + Math.floor(Math.random() * 1296).toString(36); };

  /** Zeit in Millisekunden (überschreibbar in Tests). */
  u.now = function () {
    return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
  };

  /** Runden auf 0,01 (Spielmengen und Geld). */
  u.r2 = function (n) { return Math.round((+n || 0) * 100 + (n < 0 ? -1e-7 : 1e-7)) / 100; };
  u.r1 = function (n) { return Math.round((+n || 0) * 10) / 10; };
  u.isNum = function (n) { return typeof n === 'number' && n === n && n !== Infinity && n !== -Infinity; };
  u.isObj = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
  u.clone = function (o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); };

  /* ---- Text / Zahlenformat (Deutsch) ------------------------------------ */
  /** 12.5 -> "12,5" ; 80 -> "80" ; höchstens `digits` Nachkommastellen (Standard 1). */
  u.fmt = function (n, digits) {
    if (n === Infinity) return '∞';
    if (!u.isNum(n)) return '0';
    var d = digits === undefined ? 1 : digits;
    var s = n.toFixed(d);
    if (d > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    if (s === '-0') s = '0';
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+$)/g, '.');
    return parts.join(',');
  };
  /** 13.5 -> "13,50 €" ; ganze Beträge ohne Nachkommastellen: 15 -> "15 €". */
  u.money = function (n) {
    if (n === Infinity) return '∞';
    if (!u.isNum(n)) n = 0;
    var r = Math.round(n * 100) / 100;
    var whole = Math.abs(r - Math.round(r)) < 0.005;
    var s = whole ? String(Math.round(r)) : r.toFixed(2);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+$)/g, '.');
    return parts.join(',') + ' €';
  };
  /** "1 Einheit" / "80 Einheiten" / "7,5 Einheiten" */
  u.units = function (n) {
    if (n === Infinity) return 'unbegrenzt';
    var r = Math.round((+n || 0) * 10) / 10;
    return u.fmt(r, 1) + (r === 1 ? ' Einheit' : ' Einheiten');
  };
  u.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  };

  /* ---- Base64 (UTF-8-fest, ohne btoa/atob – läuft auch im Test ohne Browser) */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function utf8String(bytes) {
    var s = '', i = 0, c, cp;
    while (i < bytes.length) {
      c = bytes[i++];
      if (c < 0x80) cp = c;
      else if (c < 0xe0) cp = ((c & 31) << 6) | (bytes[i++] & 63);
      else if (c < 0xf0) { cp = ((c & 15) << 12) | ((bytes[i] & 63) << 6) | (bytes[i + 1] & 63); i += 2; }
      else { cp = ((c & 7) << 18) | ((bytes[i] & 63) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); i += 3; }
      if (cp >= 0x10000) { cp -= 0x10000; s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023)); }
      else s += String.fromCharCode(cp);
    }
    return s;
  }
  u.b64encode = function (str) {
    var b = utf8Bytes(String(str)), out = '', i, n;
    for (i = 0; i < b.length; i += 3) {
      n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
        (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
    }
    return out;
  };
  /** Gibt null zurück, wenn die Eingabe kein gültiges Base64 ist. */
  u.b64decode = function (b64) {
    var s = String(b64).replace(/[\s=]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (/[^A-Za-z0-9+\/]/.test(s) || s.length % 4 === 1) return null;
    var bytes = [], i, n, k, v;
    for (i = 0; i < s.length; i += 4) {
      n = 0;
      for (k = 0; k < 4; k++) { v = i + k < s.length ? B64.indexOf(s[i + k]) : 0; n = (n << 6) | v; }
      bytes.push((n >> 16) & 255);
      if (i + 2 < s.length) bytes.push((n >> 8) & 255);
      if (i + 3 < s.length) bytes.push(n & 255);
    }
    try { return utf8String(bytes); } catch (e) { return null; }
  };

  /* ---- Canvas: abgerundetes Rechteck ------------------------------------
   * Ersatz für ctx.roundRect (fehlt in älterem Safari). Beginnt einen neuen
   * Pfad und schließt ihn; der Aufrufer füllt / zeichnet die Kontur selbst.
   * r: Zahl oder [oben-links, oben-rechts, unten-rechts, unten-links].      */
  u.rr = function (ctx, x, y, w, h, r) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    var tl, tr, br, bl;
    if (typeof r === 'number') tl = tr = br = bl = r;
    else if (r && r.length) {
      tl = +r[0] || 0;
      tr = r[1] != null ? +r[1] || 0 : tl;
      br = r[2] != null ? +r[2] || 0 : tl;
      bl = r[3] != null ? +r[3] || 0 : tr;
    } else tl = tr = br = bl = 0;
    var m = Math.min(w, h) / 2;
    tl = u.clamp(tl, 0, m); tr = u.clamp(tr, 0, m); br = u.clamp(br, 0, m); bl = u.clamp(bl, 0, m);
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr);
    ctx.lineTo(x + w, y + h - br);
    if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
    ctx.lineTo(x + bl, y + h);
    if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl);
    ctx.lineTo(x, y + tl);
    if (tl) ctx.arcTo(x, y, x + tl, y, tl);
    ctx.closePath();
    return ctx;
  };

  /* ---- Farben ------------------------------------------------------------
   * parseColor versteht #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(),
   * hsl(), hsla(), 'transparent' und wenige Farbnamen. Ergebnis: [r,g,b,a]
   * (r,g,b 0–255, a 0–1). Das Ergebnis wird zwischengespeichert – NICHT
   * verändern.                                                              */
  var NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1] };
  var colorCache = Object.create(null), colorCacheN = 0;
  var FALLBACK_COLOR = [150, 156, 166, 1];

  function chan(v) {
    v = String(v);
    var n = parseFloat(v);
    if (n !== n) return NaN;
    return v.charAt(v.length - 1) === '%' ? n * 2.55 : n;
  }
  function alphaVal(v) {
    if (v === undefined) return 1;
    v = String(v);
    var n = parseFloat(v);
    if (n !== n) return NaN;
    return v.charAt(v.length - 1) === '%' ? n / 100 : n;
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360; s = u.clamp01(s); l = u.clamp01(l);
    function f(p, q, t) {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    if (s === 0) return [l * 255, l * 255, l * 255];
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  u.parseColor = function (c) {
    if (c && typeof c !== 'string' && c.length >= 3) return c.length === 3 ? [c[0], c[1], c[2], 1] : c;
    if (typeof c !== 'string') return FALLBACK_COLOR;
    var hit = colorCache[c];
    if (hit) return hit;
    var s = c.trim().toLowerCase(), out = null, m, p;
    if (s.charAt(0) === '#') {
      var h = s.slice(1);
      if (/^[0-9a-f]+$/.test(h)) {
        if (h.length === 3 || h.length === 4) {
          out = [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16),
            h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1];
        } else if (h.length === 6 || h.length === 8) {
          out = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16),
            h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
        }
      }
    } else if ((m = /^rgba?\(([^)]*)\)$/.exec(s))) {
      p = m[1].split(/[\s,\/]+/).filter(Boolean);
      if (p.length >= 3) out = [chan(p[0]), chan(p[1]), chan(p[2]), alphaVal(p[3])];
    } else if ((m = /^hsla?\(([^)]*)\)$/.exec(s))) {
      p = m[1].split(/[\s,\/]+/).filter(Boolean);
      if (p.length >= 3) {
        var rgb = hslToRgb(parseFloat(p[0]), parseFloat(p[1]) / 100, parseFloat(p[2]) / 100);
        out = [rgb[0], rgb[1], rgb[2], alphaVal(p[3])];
      }
    } else if (NAMED[s]) out = NAMED[s].slice();
    if (!out || out[0] !== out[0] || out[1] !== out[1] || out[2] !== out[2] || out[3] !== out[3]) out = FALLBACK_COLOR.slice();
    out[0] = u.clamp(Math.round(out[0]), 0, 255);
    out[1] = u.clamp(Math.round(out[1]), 0, 255);
    out[2] = u.clamp(Math.round(out[2]), 0, 255);
    out[3] = u.clamp01(out[3]);
    if (colorCacheN > 600) { colorCache = Object.create(null); colorCacheN = 0; }
    colorCache[c] = out; colorCacheN++;
    return out;
  };
  /** [r,g,b,a] oder Einzelwerte -> 'rgba(r,g,b,a)' */
  u.css = function (r, g, b, a) {
    if (r && typeof r === 'object') { a = r[3]; b = r[2]; g = r[1]; r = r[0]; }
    if (a === undefined) a = 1;
    return 'rgba(' + u.clamp(Math.round(r), 0, 255) + ',' + u.clamp(Math.round(g), 0, 255) + ',' +
      u.clamp(Math.round(b), 0, 255) + ',' + (Math.round(u.clamp01(a) * 1000) / 1000) + ')';
  };
  u.rgba = u.css;
  /** Mischt zwei Farben (Strings oder Arrays) -> [r,g,b,a]; t = Anteil der zweiten Farbe. */
  u.mixRGBA = function (c1, c2, t) {
    var a = u.parseColor(c1), b = u.parseColor(c2);
    t = u.clamp01(t);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  };
  /** Wie mixRGBA, liefert aber einen CSS-String. */
  u.mix = function (c1, c2, t) { return u.css(u.mixRGBA(c1, c2, t)); };
  /** Farbe mit neuer Deckkraft (a ersetzt den Alphawert). */
  u.alpha = function (c, a) { var p = u.parseColor(c); return u.css(p[0], p[1], p[2], a); };
  /** Farbe, deren vorhandene Deckkraft mit k multipliziert wird. */
  u.fade = function (c, k) { var p = u.parseColor(c); return u.css(p[0], p[1], p[2], p[3] * k); };
  u.lighten = function (c, t) { var p = u.parseColor(c); return u.css(p[0] + (255 - p[0]) * t, p[1] + (255 - p[1]) * t, p[2] + (255 - p[2]) * t, p[3]); };
  u.darken = function (c, t) { var p = u.parseColor(c); return u.css(p[0] * (1 - t), p[1] * (1 - t), p[2] * (1 - t), p[3]); };
  /** Wahrgenommene Helligkeit 0–1 (ohne Alpha). */
  u.lum = function (c) { var p = u.parseColor(c); return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; };

  /* ---- Ereignisbus --------------------------------------------------------
   * G.on(name, fn) -> Funktion zum Abmelden ; G.off(name, fn) ; G.once ;
   * G.emit(name, payload). Ein fehlerhafter Zuhörer darf den Sender nie
   * stoppen: jeder Aufruf ist einzeln abgesichert.                          */
  var listeners = Object.create(null);
  var muted = 0;

  G.on = function (name, fn) {
    if (typeof fn !== 'function') return function () {};
    (listeners[name] || (listeners[name] = [])).push(fn);
    return function () { G.off(name, fn); };
  };
  G.off = function (name, fn) {
    var l = listeners[name];
    if (!l) return;
    for (var i = l.length - 1; i >= 0; i--) if (l[i] === fn || l[i]._once === fn) l.splice(i, 1);
  };
  G.once = function (name, fn) {
    function wrap(p) { G.off(name, wrap); fn(p); }
    wrap._once = fn;
    return G.on(name, wrap);
  };
  G.emit = function (name, payload) {
    if (muted) return;
    var l = listeners[name];
    if (!l || !l.length) return;
    var copy = l.length === 1 ? l : l.slice();
    for (var i = 0; i < copy.length; i++) {
      try { copy[i](payload); }
      catch (e) {
        try { console.error('[ELEMENTS] Fehler in einem Zuhörer für "' + name + '":', e && e.stack ? e.stack : e); } catch (e2) { /* ohne Konsole weiter */ }
      }
    }
  };
  G.bus = {
    /** Führt fn aus, ohne dass währenddessen Ereignisse verschickt werden (Selbsttests). */
    mute: function (fn) { muted++; try { return fn(); } finally { muted--; } },
    count: function (name) { return listeners[name] ? listeners[name].length : 0; },
  };

  /* ---- Entwickler-/Test-API ----------------------------------------------
   * Mehrere Module steuern Funktionen zu G.dev bei. Damit ein späteres
   * `G.dev = {…}` frühere Beiträge nicht löscht, wird zusammengeführt.      */
  var dev = (G.dev && typeof G.dev === 'object') ? G.dev : {};
  try {
    Object.defineProperty(G, 'dev', {
      enumerable: true, configurable: true,
      get: function () { return dev; },
      set: function (v) { if (v && typeof v === 'object' && v !== dev) for (var k in v) dev[k] = v[k]; },
    });
  } catch (e) { G.dev = dev; }

  G.ready = G.ready === true;
})(window.G = window.G || {});
