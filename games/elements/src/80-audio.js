/* =============================================================================
 * 80-audio.js — Klang (G.audio)
 * -----------------------------------------------------------------------------
 * Alle Geräusche entstehen zur Laufzeit mit der Web Audio API (keine Dateien).
 *
 *   G.audio.unlock()                         erste Nutzergeste: Kontext anlegen/aufwecken
 *   G.audio.play(name, { vol, pitch, pan })  Einzelklang
 *   G.audio.loop(name, on, { vol, pitch })   Dauerklang mit weichem Ein-/Ausblenden
 *   G.audio.setVolume(0..1) · setMute(bool) · ambience(bool) · stopAll() · info()
 *   G.audio.names() · G.audio.render(name, opts)   (Offline-Wiedergabe für Tests)
 *
 * Einzelklänge: clink, clinkSoft, drop, grab, tap, open, close, sale, coin, buy,
 *   discover, level, pop, bang1, bang2, bang3, fizzBurst, splash, error, switch
 *   (+ drip, clock für die Raumstimmung)
 * Dauerklänge:  pour, grains, gas, stir, fizz, motor (+ flame, swirl, room)
 *
 * Aufbau: Jeder Klang ist eine Baufunktion, die ihre Knoten in einen beliebigen
 * BaseAudioContext hängt – dieselben Funktionen laufen live und im
 * OfflineAudioContext (tools/test-audio.mjs). Signalweg: Stimmen → Summe →
 * sanfter Kompressor → Lautstärke → weicher Begrenzer → Ausgang.
 *
 * Das Modul hört selbst auf den Ereignisbus (Spec §10). Ohne AudioContext, vor
 * der ersten Geste oder stummgeschaltet sind alle Aufrufe stille Leerläufe –
 * hier wirft nichts, das Spiel läuft auch ganz ohne Ton.
 * ========================================================================== */
(function (G) {
  'use strict';

  var W = typeof window !== 'undefined' ? window : {};
  var DOC = typeof document !== 'undefined' ? document : null;
  var audio = G.audio = G.audio || {};

  var MAX_VOICES = 12;          // gleichzeitige Einzelklänge
  var TWO_PI = Math.PI * 2;

  function noop() {}
  function isNum(v) { return typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function nowMs() { return W.performance && W.performance.now ? W.performance.now() : Date.now(); }
  /** Erst beim Gebrauch nachsehen: der Konstruktor darf fehlen (dann bleibt alles still). */
  function AC() { return W.AudioContext || W.webkitAudioContext || null; }

  /* ---- Zufall ---------------------------------------------------------------
   * Live: Math.random. Texturpuffer und Offline-Tests nutzen einen festen
   * Startwert, damit sie jedes Mal gleich klingen bzw. gleich messen.          */
  var rnd = Math.random;
  function seeded(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rr(a, b) { return a + (b - a) * rnd(); }
  /** x mit ±f relativer Streuung. */
  function jit(x, f) { return x * (1 + (rnd() * 2 - 1) * f); }

  /* ---- Lautstärken ------------------------------------------------------------
   * LEVEL = Grundpegel je Klang (bei vol 1, vor Kompressor). Glas liegt im
   * empfindlichsten Hörbereich und ist deshalb leiser eingestellt als ein Bumm. */
  var LEVEL = {
    clink: 0.2, clinkSoft: 0.11, drop: 0.3, grab: 0.24, tap: 0.085,
    open: 0.5, close: 0.46, sale: 0.3, coin: 0.085, buy: 0.26, discover: 0.24, level: 0.24,
    pop: 0.36, bang1: 0.42, bang2: 0.5, bang3: 0.52, fizzBurst: 0.3, splash: 0.5,
    error: 0.3, 'switch': 0.3, drip: 0.05, clock: 0.045,
    pour: 0.5, grains: 0.26, gas: 0.3, stir: 0.2, swirl: 0.3, fizz: 0.3, flame: 0.42, motor: 0.05, room: 0.038,
  };
  /** Mindestabstand (s) zwischen zwei gleichen Einzelklängen. */
  var GAP = {
    tap: 0.035, coin: 0.09, clink: 0.045, clinkSoft: 0.045, drop: 0.045, grab: 0.06,
    error: 0.35, discover: 0.25, splash: 0.18, fizzBurst: 0.3, open: 0.12, close: 0.12,
    sale: 0.2, buy: 0.15, level: 0.8, 'switch': 0.05, bang3: 0.07, bang2: 0.05,
  };
  /** Sicherheitsnetz: diese Dauerklänge enden von selbst, wenn sie so lange (ms) nicht aufgefrischt wurden. */
  var SAFETY = { pour: 25000, grains: 25000, gas: 25000 };

  /* ===========================================================================
   * 1. Texturpuffer — einmal berechnet, danach nur noch abgespielt
   * ======================================================================== */
  var bufs = Object.create(null);     // 'art@abtastrate' → AudioBuffer

  function norm(d, n, peak) {
    var m = 0, i, a;
    for (i = 0; i < n; i++) { a = d[i] < 0 ? -d[i] : d[i]; if (a > m) m = a; }
    if (m > 0) { m = peak / m; for (i = 0; i < n; i++) d[i] *= m; }
  }

  var GLASS_RATIO = [1, 1.47, 1.93, 2.56, 3.18];   // unharmonische Teiltöne eines Glases
  var GLASS_AMP = [1, 0.55, 0.36, 0.2, 0.1];

  var GEN = {
    /** Weißes Rauschen. */
    white: { sec: 2, seed: 11, fill: function (d, n) { for (var i = 0; i < n; i++) d[i] = rnd() * 2 - 1; } },

    /** Braunes Rauschen; Anfang und Ende sind überblendet, damit die Schleife nicht knackt. */
    brown: { sec: 4, seed: 23, fill: function (d, n, sr) {
      var fade = Math.floor(sr * 0.3), total = n + fade, tmp = new Float32Array(total), v = 0, i, k;
      for (i = 0; i < total; i++) { v = (v + 0.02 * (rnd() * 2 - 1)) / 1.02; tmp[i] = v; }
      for (i = 0; i < n; i++) {
        if (i < fade) { k = i / fade; d[i] = tmp[i] * k + tmp[n + i] * (1 - k); }
        else d[i] = tmp[i];
      }
      norm(d, n, 0.9);
    } },

    /** Rieselnde Körnchen: viele sehr kurze, zufällig verteilte Rauschticks. */
    grains: { sec: 3, seed: 37, fill: function (d, n, sr) {
      var count = Math.floor(n / sr * 46), k, i, at, len, a, dec;
      for (k = 0; k < count; k++) {
        at = Math.floor(rnd() * n); len = Math.floor(sr * rr(0.0012, 0.005));
        a = Math.pow(rnd(), 2.2) * 0.9 + 0.08; dec = 5 / len;
        for (i = 0; i < len; i++) d[(at + i) % n] += (rnd() * 2 - 1) * a * Math.exp(-i * dec);
      }
      norm(d, n, 0.9);
    } },

    /** Wasser: vereinzelte kleine „Blubbs“ (kurze, aufwärts gleitende Sinustöne). */
    blips: { sec: 3, seed: 41, fill: function (d, n, sr) {
      var count = Math.floor(n / sr * 7), k, i, at, len, f0, f1, a, ph, x, att = sr * 0.003;
      for (k = 0; k < count; k++) {
        at = Math.floor(rnd() * n); len = Math.floor(sr * rr(0.025, 0.07));
        f0 = rr(380, 950); f1 = f0 * rr(1.35, 2.1); a = rr(0.25, 0.9); ph = 0;
        for (i = 0; i < len; i++) {
          x = i / len;
          ph += TWO_PI * (f0 + (f1 - f0) * x) / sr;
          d[(at + i) % n] += Math.sin(ph) * a * Math.min(1, i / att) * Math.exp(-x * 4.5) * (1 - x);
        }
      }
      norm(d, n, 0.9);
    } },

    /** Sprudeln: dichte, winzige Bläschen-Klicks im Höhenbereich. */
    fizz: { sec: 2.5, seed: 53, fill: function (d, n, sr) {
      var count = Math.floor(n / sr * 130), k, i, at, len, w, a;
      for (k = 0; k < count; k++) {
        at = Math.floor(rnd() * n); len = Math.floor(sr * rr(0.0006, 0.003));
        w = TWO_PI * rr(2600, 8200) / sr; a = Math.pow(rnd(), 3) * 0.9 + 0.05;
        for (i = 0; i < len; i++) d[(at + i) % n] += Math.sin(w * i) * a * Math.exp(-4 * i / len);
      }
      norm(d, n, 0.9);
    } },

    /** Flammenknistern: seltene, unterschiedlich kräftige Knackser. */
    crackle: { sec: 3, seed: 67, fill: function (d, n, sr) {
      var count = Math.floor(n / sr * 9), k, i, at, len, a;
      for (k = 0; k < count; k++) {
        at = Math.floor(rnd() * n); len = Math.floor(sr * rr(0.002, 0.009));
        a = Math.pow(rnd(), 2.5) * 0.9 + 0.1;
        for (i = 0; i < len; i++) d[(at + i) % n] += (rnd() * 2 - 1) * a * Math.exp(-6 * i / len);
      }
      norm(d, n, 0.9);
    } },

    /** Rühren: acht leise Glasstab-Anschläge im Kreis (abwechselnd linke/rechte Wand, leicht unregelmäßig). */
    stir: { sec: 3.2, seed: 79, fill: function (d, n, sr) {
      var beats = 8, step = n / beats, k, j, i, at, f0, a, w, t60, len, dec, att = sr * 0.001;
      for (k = 0; k < beats; k++) {
        if (k % 4 === 3 && rnd() < 0.5) continue;                 // ab und zu fällt ein Anschlag aus
        at = Math.floor(k * step + sr * (0.03 + rr(-0.025, 0.025)));
        f0 = (k % 2 ? 2450 : 2180) * jit(1, 0.03);
        a = rr(0.45, 0.9) * (k % 2 ? 0.8 : 1);
        for (j = 0; j < 3; j++) {
          w = TWO_PI * f0 * GLASS_RATIO[j] * jit(1, 0.01) / sr;
          t60 = 0.07 / (1 + j * 0.6); len = Math.floor(sr * t60 * 1.2); dec = 6.9 / (sr * t60);
          for (i = 0; i < len; i++) d[(((at + i) % n) + n) % n] += Math.sin(w * i) * a * GLASS_AMP[j] * Math.exp(-i * dec) * Math.min(1, i / att);
        }
      }
      norm(d, n, 0.9);
    } },
  };

  /** Liefert den (einmalig berechneten) Texturpuffer; je Abtastrate nur einer. */
  function buffer(c, kind) {
    var sr = c.sampleRate, key = kind + '@' + sr, b = bufs[key];
    if (b) return b;
    var gen = GEN[kind], n = Math.floor(gen.sec * sr), save = rnd;
    b = c.createBuffer(1, n, sr);
    rnd = seeded(gen.seed);
    try { gen.fill(b.getChannelData(0), n, sr); } finally { rnd = save; }
    bufs[key] = b;
    return b;
  }

  /* ===========================================================================
   * 2. Bausteine — gelten während eines Aufbaus für den Kontext C / die Stimme B
   * ======================================================================== */
  var C = null, B = null;

  /** Quelle merken; end = 0 heißt „läuft, bis sie gestoppt wird“. */
  function keep(s, end) {
    B.srcs.push(s);
    if (end > B.end) { B.end = end; B.last = s; }
  }
  function osc(type, f, t, dur) {
    var o = C.createOscillator();
    o.type = type; o.frequency.value = f;
    o.start(t); o.stop(t + dur); keep(o, t + dur);
    return o;
  }
  /** Texturpuffer als Schleife ab zufälliger Stelle; dur = 0 → endlos. */
  function noise(kind, t, dur, rate) {
    var b = buffer(C, kind), s = C.createBufferSource();
    s.buffer = b; s.loop = true;
    if (rate) s.playbackRate.value = rate;
    s.start(t, rnd() * (b.duration - 0.02));
    if (dur) s.stop(t + dur);
    keep(s, dur ? t + dur : 0);
    return s;
  }
  function gain(v) { var g = C.createGain(); g.gain.value = v; return g; }
  function filt(type, f, q) {
    var b = C.createBiquadFilter();
    b.type = type; b.frequency.value = f;
    if (q) b.Q.value = q;
    return b;
  }
  /** Hüllkurve: in att auf peak, dann exponentiell in t60 auf −60 dB. */
  function perc(t, peak, att, t60) {
    var g = C.createGain(), p = g.gain;
    if (!(peak > 0.0001)) peak = 0.0001;
    p.value = 0;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + att);
    p.exponentialRampToValueAtTime(peak * 0.001, t + att + t60);
    return g;
  }
  function wire() {
    for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]);
    return arguments[arguments.length - 1];
  }
  function sweep(param, t, a, b, d) { param.setValueAtTime(a, t); param.exponentialRampToValueAtTime(b, t + d); }
  /** Langsame Schwingung auf einen Parameter (nur in Dauerklängen). */
  function lfo(t, f, depth, target, type) {
    var o = C.createOscillator(), g = C.createGain();
    o.type = type || 'sine'; o.frequency.value = f; g.gain.value = depth;
    o.connect(g); g.connect(target);
    o.start(t); keep(o, 0);
    return o;
  }
  /** Dauerton (nur in Dauerklängen). */
  function hum(type, f, t, amp, dest) {
    var o = C.createOscillator(), g = gain(amp);
    o.type = type; o.frequency.value = f;
    o.connect(g); g.connect(dest);
    o.start(t); keep(o, 0);
    return o;
  }

  /* ---- zusammengesetzte Bausteine ------------------------------------------ */
  /** Glas: wenige unharmonische Sinus-Teiltöne, schnell abklingend, jedes Mal leicht verstimmt. */
  function glass(t, out, f0, amp, t60, n) {
    for (var i = 0; i < n; i++) {
      var f = f0 * GLASS_RATIO[i] * jit(1, 0.012);
      if (f > 8500) break;
      var d = t60 / (1 + i * 0.6);
      wire(osc('sine', f, t, d + 0.012), perc(t, amp * GLASS_AMP[i], 0.0015, d), out);
    }
    // Zwillingston knapp daneben: das leichte Schweben eines echten Glases
    wire(osc('sine', f0 * 1.006, t, t60 + 0.012), perc(t, amp * 0.4, 0.002, t60), out);
  }
  /** Sehr kurzer, bandbegrenzter Klick. */
  function click(t, out, f, amp, len) {
    wire(noise('white', t, len + 0.004), filt('bandpass', f, 1.2), perc(t, amp, 0.0008, len), out);
  }
  /** Tiefer Schlag mit fallender Tonhöhe. */
  function thump(t, out, f0, f1, amp, t60, type) {
    var o = osc(type || 'sine', f0, t, t60 + 0.02);
    sweep(o.frequency, t, f0, f1, t60 * 0.6);
    wire(o, perc(t, amp, 0.003, t60), out);
  }
  /** Hölzernes „Tock“. */
  function tok(t, out, f, amp) {
    thump(t, out, f, f * 0.72, amp, 0.09);
    wire(noise('white', t, 0.05), filt('bandpass', f * 2.6, 4), perc(t, amp * 0.9, 0.001, 0.035), out);
  }
  /** Warmer Glockenton (bright = unharmonische Obertöne wie ein Glockenspiel). */
  function bell(t, out, f, amp, t60, bright) {
    wire(osc('sine', f, t, t60 + 0.02), perc(t, amp, 0.006, t60), out);
    wire(osc('sine', f * (bright ? 2.76 : 2), t, t60 * 0.6 + 0.02), perc(t, amp * (bright ? 0.28 : 0.2), 0.006, t60 * 0.6), out);
    wire(osc('sine', f * (bright ? 5.4 : 3), t, t60 * 0.35 + 0.02), perc(t, amp * (bright ? 0.08 : 0.06), 0.006, t60 * 0.35), out);
  }
  /** Münze: helle Glocken-Teiltöne. */
  function coin(t, out, f, amp, t60) {
    wire(osc('sine', f, t, t60 + 0.01), perc(t, amp, 0.001, t60), out);
    wire(osc('sine', f * 1.59, t, t60 * 0.8 + 0.01), perc(t, amp * 0.55, 0.001, t60 * 0.8), out);
    wire(osc('sine', f * 2.41, t, t60 * 0.5 + 0.01), perc(t, amp * 0.25, 0.001, t60 * 0.5), out);
  }
  /** Wischen: Rauschen durch ein wanderndes Bandfilter, weiche Hüllkurve. */
  function swish(t, out, f0, f1, amp, dur, q) {
    var bp = filt('bandpass', f0, q || 0.8);
    sweep(bp.frequency, t, f0, f1, dur);
    return wire(noise('white', t, dur + 0.01), bp, perc(t, amp, dur * 0.32, dur * 0.68), out);
  }
  /** Tropfen/Blubb. */
  function blip(t, out, f, amp, dur) {
    var o = osc('sine', f, t, dur + 0.01);
    sweep(o.frequency, t, f, f * 1.8, dur);
    wire(o, perc(t, amp, 0.004, dur), out);
  }

  /* ===========================================================================
   * 3. Einzelklänge — SHOT[name](t, out, o) ; o.p = Tonhöhe (±5 %), o.pm = für Melodisches (±1,5 %)
   * ======================================================================== */
  var SHOT = {};

  SHOT.clink = function (t, out, o) {                 // Glas wird auf Holz abgestellt
    glass(t, out, 2350 * o.p, 0.5, 0.26, 4);
    click(t, out, 3800 * o.p, 0.22, 0.006);
    tok(t, out, 190, 0.26);
  };
  SHOT.clinkSoft = function (t, out, o) {             // ganz sachtes Aufsetzen / Glas an Glas
    glass(t, out, 2600 * o.p, 0.5, 0.14, 3);
  };
  SHOT.drop = function (t, out, o) {                  // etwas ohne Glas landet auf dem Tisch
    tok(t, out, 165 * o.p, 0.6);
    thump(t, out, 120 * o.p, 64 * o.p, 0.5, 0.12);
  };
  SHOT.grab = function (t, out, o) {                  // weiches Aufnehmen
    swish(t, out, 520 * o.p, 1500 * o.p, 0.6, 0.085, 1.1);
    wire(osc('sine', 2900 * o.p, t, 0.075), perc(t, 0.07, 0.004, 0.06), out);
  };
  SHOT.tap = function (t, out, o) {                   // Knopf-Tick, sehr leise
    wire(osc('sine', 1500 * o.p, t, 0.032), perc(t, 0.6, 0.001, 0.026), out);
    click(t, out, 2400, 0.25, 0.004);
  };
  /** Papier: Wischen mit feinem Flattern (multiplikativ, damit Anfang und Ende still bleiben). */
  function paper(t, out, f0, f1, dur, rate) {
    var fl = gain(1);
    wire(osc('triangle', rate, t, dur + 0.01), gain(0.22), fl.gain);
    fl.connect(out);
    swish(t, fl, f0, f1, 0.6, dur, 0.7);
  }
  SHOT.open = function (t, out, o) {                  // Blatt wird aufgeschlagen
    paper(t, out, 1300 * o.p, 3600 * o.p, 0.24, 41);
  };
  SHOT.close = function (t, out, o) {                 // Blatt wird weggelegt
    paper(t, out, 3200 * o.p, 1100 * o.p, 0.2, 37);
  };
  var COIN_STEPS = [1, 1.19, 0.94, 1.33, 1.12, 1.5];
  SHOT.sale = function (t, out, o) {                  // Holzdeckel + Münzschimmer
    tok(t, out, 240 * o.p, 0.6);
    tok(t + 0.085, out, 320 * o.p, 0.3);
    for (var i = 0; i < 6; i++) {
      coin(t + 0.13 + i * 0.055 + rr(0, 0.02), out, 3900 * o.p * COIN_STEPS[i] * jit(1, 0.02), 0.2 + i * 0.012, 0.3);
    }
  };
  SHOT.coin = function (t, out, o) {                  // einzelner Münz-Tick
    coin(t, out, 4400 * o.p, 0.5, 0.11);
  };
  SHOT.buy = function (t, out, o) {                   // warme Zwei-Ton-Bestätigung (Quinte aufwärts)
    var lp = filt('lowpass', 3200); lp.connect(out);
    bell(t, lp, 440 * o.pm, 0.5, 0.3, false);
    bell(t + 0.12, lp, 660 * o.pm, 0.55, 0.42, false);
  };
  SHOT.discover = function (t, out, o) {              // sanftes Drei-Ton-Glockenspiel (Dur-Dreiklang)
    bell(t, out, 659.3 * o.pm, 0.45, 0.5, true);
    bell(t + 0.11, out, 830.6 * o.pm, 0.45, 0.5, true);
    bell(t + 0.22, out, 987.8 * o.pm, 0.5, 0.56, true);
  };
  SHOT.level = function (t, out, o) {                 // kleine Fanfare, unter 1,2 s
    var p = o.pm;
    bell(t, out, 523.25 * p, 0.42, 0.34, false);
    bell(t + 0.09, out, 659.25 * p, 0.42, 0.34, false);
    bell(t + 0.18, out, 783.99 * p, 0.45, 0.36, false);
    bell(t + 0.28, out, 1046.5 * p, 0.5, 0.62, true);
    bell(t + 0.28, out, 783.99 * p, 0.2, 0.55, false);
    bell(t + 0.28, out, 1318.5 * p, 0.16, 0.5, false);
    for (var i = 0; i < 3; i++) coin(t + 0.34 + i * 0.07 + rr(0, 0.02), out, jit(4700, 0.12) * p, 0.07, 0.26);
  };
  SHOT.pop = function (t, out, o) {                   // kleines „Plopp“
    thump(t, out, 520 * o.p, 170 * o.p, 0.7, 0.07);
    click(t, out, 1800, 0.2, 0.004);
  };
  SHOT.bang1 = function (t, out, o) {                 // Stufe 1: Puff
    thump(t, out, 380 * o.p, 100 * o.p, 0.8, 0.11);
    wire(noise('white', t, 0.09), filt('lowpass', 1800), perc(t, 0.4, 0.002, 0.075), out);
  };
  SHOT.bang2 = function (t, out, o) {                 // Stufe 2: Knall
    var p = o.p, lp = filt('lowpass', 2600);
    sweep(lp.frequency, t, 2600, 350, 0.2);
    wire(noise('white', t, 0.27), lp, perc(t, 0.7, 0.003, 0.25), out);
    thump(t, out, 170 * p, 52 * p, 0.9, 0.22);
    thump(t, out, 340 * p, 120 * p, 0.3, 0.12, 'triangle');          // Körper für kleine Lautsprecher
    wire(noise('brown', t, 0.42), filt('lowpass', 500), perc(t, 0.5, 0.02, 0.38), out);
  };
  SHOT.bang3 = function (t, out, o) {                 // Stufe 3: Bumm — tief und rund, nicht scharf
    var p = o.p, lp = filt('lowpass', 3000), i;
    sweep(lp.frequency, t, 3000, 220, 0.32);
    wire(noise('white', t, 0.4), lp, perc(t, 0.75, 0.004, 0.37), out);
    thump(t, out, 115 * p, 36 * p, 1.0, 0.5);
    thump(t, out, 230 * p, 70 * p, 0.42, 0.3, 'triangle');
    wire(noise('brown', t, 0.96), filt('lowpass', 260), perc(t, 0.9, 0.03, 0.9), out);   // Grollen
    for (i = 0; i < 7; i++) {                                                             // Gläser klirren kurz nach
      glass(t + 0.14 + i * 0.06 + rr(0, 0.03), out, jit(2600, 0.2) * p, rr(0.035, 0.075) * (1 - i / 9), 0.09, 2);
    }
  };
  SHOT.fizzBurst = function (t, out, o) {             // kurzes Aufsprudeln
    wire(noise('fizz', t, 0.43, o.p), filt('highpass', 2200), perc(t, 0.9, 0.012, 0.4), out);
    wire(noise('white', t, 0.3), filt('bandpass', 6000, 0.8), perc(t, 0.16, 0.01, 0.28), out);
  };
  SHOT.splash = function (t, out, o) {                // Platschen
    swish(t, out, 1500 * o.p, 450 * o.p, 0.55, 0.28, 0.9);
    for (var i = 0; i < 4; i++) blip(t + 0.03 + i * 0.045 + rr(0, 0.03), out, rr(420, 800) * o.p, 0.16, rr(0.04, 0.07));
  };
  SHOT.error = function (t, out, o) {                 // weiches, tiefes „Nee“
    var lp = filt('lowpass', 900); lp.connect(out);
    wire(osc('triangle', 233 * o.pm, t, 0.1), perc(t, 0.7, 0.008, 0.085), lp);
    wire(osc('triangle', 175 * o.pm, t + 0.085, 0.14), perc(t + 0.085, 0.7, 0.008, 0.125), lp);
  };
  SHOT['switch'] = function (t, out, o) {             // Kippschalter
    click(t, out, 2600 * o.p, 0.6, 0.004);
    thump(t, out, 900 * o.p, 500 * o.p, 0.3, 0.012);
    click(t + 0.028, out, 1900 * o.p, 0.32, 0.005);
    thump(t + 0.028, out, 260, 180, 0.25, 0.03);
  };
  SHOT.drip = function (t, out, o) {                  // ferner Tropfen (mit leisem Nachhall)
    var lp = filt('lowpass', 2600); lp.connect(out);
    blip(t, lp, 1100 * o.p, 0.6, 0.05);
    blip(t + 0.13, lp, 1090 * o.p, 0.16, 0.05);
    blip(t + 0.27, lp, 1080 * o.p, 0.05, 0.05);
  };
  SHOT.clock = function (t, out, o) {                 // ferne Uhr: Tick … Tack
    click(t, out, 2100 * o.p, 0.5, 0.006);
    thump(t, out, 1300 * o.p, 1100 * o.p, 0.2, 0.012);
    click(t + 0.5, out, 1700 * o.p, 0.42, 0.007);
    thump(t + 0.5, out, 1050 * o.p, 900 * o.p, 0.18, 0.014);
  };

  /* ===========================================================================
   * 4. Dauerklänge — LOOP[name](t, out, o) → optional function (pitch, at) zum Nachstellen
   * ======================================================================== */
  var LOOP = {};

  LOOP.pour = function (t, out, o) {                  // Wasser: Bandrauschen mit wandernder Mitte + Blubbs
    var n = noise('white', t, 0, 1), bp = filt('bandpass', 1150 * o.p, 0.9);
    lfo(t, jit(0.31, 0.2), 330, bp.detune); lfo(t, jit(0.83, 0.2), 240, bp.detune); lfo(t, jit(2.3, 0.2), 110, bp.detune);
    wire(n, bp, gain(0.55), out);
    wire(n, filt('highpass', 3400), gain(0.07), out);
    var lg = gain(0.4);
    lfo(t, jit(1.3, 0.2), 0.14, lg.gain);
    wire(n, filt('bandpass', 430, 1.4), lg, out);
    var bl = noise('blips', t, 0, o.p * jit(1, 0.04));
    wire(bl, gain(0.6), out);
    return function (p, at) {
      bp.frequency.setTargetAtTime(1150 * p, at, 0.08);
      bl.playbackRate.setTargetAtTime(p, at, 0.08);
    };
  };
  LOOP.grains = function (t, out, o) {                // Rieseln: vereinzelte, sehr kurze helle Ticks
    var a = noise('grains', t, 0, o.p * jit(1, 0.05)), b = noise('grains', t, 0, o.p * 0.71);
    wire(a, filt('highpass', 2400), gain(0.8), out);
    wire(b, filt('bandpass', 4600, 2), gain(0.4), out);
    return function (p, at) {
      a.playbackRate.setTargetAtTime(p, at, 0.08);
      b.playbackRate.setTargetAtTime(p * 0.71, at, 0.08);
    };
  };
  LOOP.gas = function (t, out, o) {                   // Gas: sanftes Zischen
    var g = gain(0.6);
    lfo(t, jit(0.7, 0.2), 0.1, g.gain);
    wire(noise('white', t, 0, 1), filt('bandpass', 5200 * o.p, 0.6), filt('highpass', 1800), g, out);
  };
  function swirlPart(t, out, o, amp) {                // das Wischen der Flüssigkeit beim Rühren
    var bp = filt('bandpass', 850, 1.3), g = gain(amp);
    var l1 = lfo(t, 2.5 * o.p, amp * 0.6, g.gain), l2 = lfo(t, 2.5 * o.p, 380, bp.detune);
    wire(noise('white', t, 0, 1), bp, g, out);
    return function (p, at) {
      l1.frequency.setTargetAtTime(2.5 * p, at, 0.1);
      l2.frequency.setTargetAtTime(2.5 * p, at, 0.1);
    };
  }
  LOOP.stir = function (t, out, o) {                  // Rühren von Hand: Glasstab tickt im Takt + Wischen
    var ticks = noise('stir', t, 0, o.p), set = swirlPart(t, out, o, 0.2);
    wire(ticks, gain(0.85), out);
    return function (p, at) { ticks.playbackRate.setTargetAtTime(p, at, 0.1); set(p, at); };
  };
  LOOP.swirl = function (t, out, o) {                 // Rühren durch ein Gerät: nur das leise Wischen
    return swirlPart(t, out, o, 0.3);
  };
  LOOP.fizz = function (t, out, o) {                  // Sprudeln
    var f = noise('fizz', t, 0, o.p);
    wire(f, filt('highpass', 2600), gain(0.9), out);
    wire(noise('white', t, 0, 1), filt('bandpass', 6500, 0.7), gain(0.1), out);
    return function (p, at) { f.playbackRate.setTargetAtTime(p, at, 0.1); };
  };
  LOOP.flame = function (t, out, o) {                 // Flamme: leises Fauchen + Knistern
    var g = gain(0.6);
    lfo(t, jit(7, 0.2), 0.12, g.gain); lfo(t, jit(0.9, 0.2), 0.16, g.gain);
    wire(noise('brown', t, 0, 1), filt('lowpass', 420), g, out);
    wire(noise('crackle', t, 0, o.p * jit(1, 0.05)), filt('bandpass', 1700, 0.8), gain(0.7), out);
    wire(noise('white', t, 0, 1), filt('bandpass', 900, 0.5), gain(0.05), out);
  };
  LOOP.motor = function (t, out, o) {                 // Rührer-Motor: ganz leises Brummen
    var lp = filt('lowpass', 520); lp.connect(out);
    hum('sine', 118 * o.p, t, 0.5, lp); hum('sine', 118.9 * o.p, t, 0.35, lp);   // zwei Töne → langsame Schwebung
    hum('triangle', 236 * o.p, t, 0.22, lp); hum('sine', 354 * o.p, t, 0.1, lp);
    wire(noise('white', t, 0, 1), filt('bandpass', 1900, 5), gain(0.05), out);
  };
  LOOP.room = function (t, out, o) {                  // Raumton: gefiltertes braunes Rauschen, zwei ungleich lange Schleifen
    var g = gain(1);
    lfo(t, 0.07, 0.18, g.gain);
    wire(noise('brown', t, 0, 1), filt('lowpass', 300), filt('highpass', 45), g, out);
    wire(noise('brown', t, 0, 0.63), filt('lowpass', 140), gain(0.6), out);
  };

  /* ===========================================================================
   * 5. Stimmen aufbauen (gemeinsam für live und offline)
   * ======================================================================== */
  var OPT = { p: 1, pm: 1 };
  var warned = Object.create(null);

  function warnOnce(key, e) {
    if (warned[key]) return;
    warned[key] = true;
    try { console.warn('[ELEMENTS] Audio (' + key + '):', e && e.message ? e.message : e); } catch (e2) { /* ohne Konsole weiter */ }
  }

  function stopSrcs(rec, at) {
    for (var i = 0; i < rec.srcs.length; i++) { try { rec.srcs[i].stop(at); } catch (e) { /* schon gestoppt */ } }
  }
  /** Fertige Stimme vom Signalweg trennen (mehrfaches Aufrufen schadet nicht). */
  function release(rec) {
    if (rec.dead) return;
    rec.dead = true;
    try { if (rec.last) rec.last.onended = null; } catch (e) { /* egal */ }
    try { rec.tail.disconnect(); if (rec.tail !== rec.out) rec.out.disconnect(); } catch (e2) { /* egal */ }
    rec.srcs.length = 0; rec.set = null; rec.last = null;
  }

  function build(c, dest, table, name, t, pan) {
    var out = c.createGain(), tail = out;
    if (pan && c.createStereoPanner) {
      tail = c.createStereoPanner(); tail.pan.value = pan; out.connect(tail);
    }
    tail.connect(dest);
    var rec = { name: name, out: out, tail: tail, srcs: [], end: t, last: null, t0: t, level: 0, set: null, killAt: 0, dead: false };
    var pc = C, pb = B;
    C = c; B = rec;
    try { rec.set = table[name](t, out, OPT) || null; }
    catch (e) { stopSrcs(rec, 0); release(rec); throw e; }
    finally { C = pc; B = pb; }
    return rec;
  }

  function spawn(c, dest, name, t, v, pitch, pan) {
    OPT.p = pitch * jit(1, 0.05); OPT.pm = pitch * jit(1, 0.015);
    var rec = build(c, dest, SHOT, name, t, pan);
    rec.level = LEVEL[name] * v;
    rec.out.gain.value = rec.level;
    return rec;
  }

  function startLoop(c, dest, name, t, v, pitch) {
    OPT.p = pitch; OPT.pm = pitch;
    var rec = build(c, dest, LOOP, name, t, 0), g = rec.out.gain;
    rec.level = LEVEL[name] * v;
    g.value = 0;
    g.setValueAtTime(0, t);
    g.setTargetAtTime(rec.level, t, 0.05);
    return rec;
  }
  function aimLoop(rec, name, v, pitch, at) {
    rec.level = LEVEL[name] * v;
    rec.out.gain.setTargetAtTime(rec.level, at, 0.06);
    if (rec.set) rec.set(pitch, at);
  }
  function fadeLoop(rec, at) { rec.out.gain.setTargetAtTime(0, at, 0.07); }

  /* ---- Summe: Kompressor → Lautstärke → weicher Begrenzer ----------------------
   * Der Kompressor der Browser hebt sein Ausgangssignal selbst an; COMP_TRIM
   * nimmt das zurück, damit Leises unverändert bleibt. Der Begrenzer ist bis
   * CLIP_KNEE linear und läuft darüber weich gegen CLIP_MAX (< 1) aus.         */
  var COMP_TRIM = 0.5, CLIP_IN = 4, CLIP_KNEE = 0.7, CLIP_MAX = 0.97, clipCurve = null;

  function curve() {
    if (clipCurve) return clipCurve;
    var n = 8193, c = new Float32Array(n), i, x, a, y, span = CLIP_MAX - CLIP_KNEE;
    for (i = 0; i < n; i++) {
      x = (i / (n - 1) * 2 - 1) * CLIP_IN; a = x < 0 ? -x : x;
      y = a <= CLIP_KNEE ? a : CLIP_KNEE + span * Math.tanh((a - CLIP_KNEE) / span);
      c[i] = x < 0 ? -y : y;
    }
    clipCurve = c;
    return c;
  }
  function buildChain(c, dest) {
    var input = c.createGain(), master = c.createGain(), tail = input;
    if (c.createDynamicsCompressor) {
      var comp = c.createDynamicsCompressor(), trim = c.createGain();
      comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4;
      comp.attack.value = 0.005; comp.release.value = 0.16;
      trim.gain.value = COMP_TRIM;
      tail.connect(comp); comp.connect(trim); tail = trim;
    }
    tail.connect(master); tail = master;
    if (c.createWaveShaper) {
      var pre = c.createGain(), shaper = c.createWaveShaper();
      pre.gain.value = 1 / CLIP_IN; shaper.curve = curve();
      tail.connect(pre); pre.connect(shaper); tail = shaper;
    }
    tail.connect(dest);
    return { input: input, master: master };
  }

  /* ===========================================================================
   * 6. Live-Betrieb: Kontext, Entsperren, Lautstärke
   * ======================================================================== */
  var ctx = null, chain = null;
  var dead = false, failures = 0, rebuilds = 0;      // dead = endgültig aufgegeben
  var everRan = false, wasRun = false, askT = 0, stuck = 0;
  var vol = 0.8, muted = false, ambOn = false;
  var voices = [], loops = Object.create(null), lastPlay = Object.create(null);
  var hk = 0, dripTimer = 0, warmTimer = 0;

  audio.unlocked = false;
  audio.available = !!AC();

  /** Hörbar? (Kontext läuft, nicht stumm, Lautstärke > 0) */
  function live() { return !!ctx && ctx.state === 'running' && !muted && vol > 0.001; }

  function masterGain() { return muted ? 0 : vol * vol; }
  function applyMaster() {
    if (ctx && chain) {
      try { chain.master.gain.setTargetAtTime(masterGain(), ctx.currentTime, 0.03); }
      catch (e) { chain.master.gain.value = masterGain(); }
    }
    syncAll();
  }

  function teardown() {
    for (var k in loops) loops[k].h = null;
    voices.length = 0;
    try {
      if (ctx) {
        ctx.onstatechange = null;
        if (ctx.close && ctx.state !== 'closed') { var p = ctx.close(); if (p && p.then) p.then(noop, noop); }
      }
    } catch (e) { /* egal */ }
    ctx = null; chain = null; wasRun = false; askT = 0; stuck = 0;
    for (var n in lastPlay) delete lastPlay[n];      // neue Kontexte zählen die Zeit wieder ab 0
    audio.unlocked = false;
  }

  /** Stiller Ein-Sample-Puffer: weckt ältere iOS-Versionen innerhalb der Geste auf. */
  function kick() {
    try {
      var s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.onended = function () { try { s.disconnect(); } catch (e) { /* egal */ } };
      s.start(0);
    } catch (e2) { /* egal */ }
  }

  /** Texturpuffer nach dem Entsperren nach und nach vorbereiten (kein Ruckeln beim ersten Gießen). */
  var WARM = ['white', 'brown', 'blips', 'grains', 'stir', 'fizz', 'crackle'];
  function warm(i) {
    warmTimer = 0;
    if (!ctx || i >= WARM.length) return;
    try { buffer(ctx, WARM[i]); } catch (e) { return; }
    warmTimer = setTimeout(function () { warm(i + 1); }, 60);
  }

  function onState() {
    try {
      if (!ctx) return;
      var run = ctx.state === 'running';
      if (run) {
        askT = 0; stuck = 0;
        if (!everRan) { everRan = true; if (!warmTimer) warmTimer = setTimeout(function () { warm(0); }, 120); }
      }
      audio.unlocked = run;
      if (run !== wasRun) {
        wasRun = run;
        if (run) { scanMachines(); scheduleDrip(); }
        syncAll();
      }
    } catch (e) { warnOnce('state', e); }
  }

  /**
   * Kontext anlegen bzw. aufwecken. Muss aus einer Nutzergeste heraus gerufen
   * werden (die Eingabe ruft es beim ersten Antippen; zusätzlich hängt dieses
   * Modul selbst an den Gesten). iOS: 'suspended'/'interrupted' werden bei der
   * nächsten Geste erneut aufgeweckt; bleibt der Kontext hängen, wird er ersetzt.
   */
  function unlock() {
    try {
      var A = AC();
      audio.available = !!A && !dead;
      if (!A || dead) return false;
      if (ctx && ctx.state === 'closed') teardown();
      if (ctx && ctx.state !== 'running') {
        var ms = nowMs();
        if (!askT) askT = ms;
        else if (ms - askT > 1200) { stuck++; askT = ms; }
        if (stuck >= 3 && rebuilds < 3) { rebuilds++; teardown(); }
      }
      if (!ctx) {
        if (failures >= 2) { dead = true; audio.available = false; return false; }
        try { ctx = new A({ latencyHint: 'interactive' }); } catch (e1) { ctx = new A(); }
        chain = buildChain(ctx, ctx.destination);
        chain.master.gain.value = masterGain();
        ctx.onstatechange = onState;
      }
      if (ctx.state !== 'running') {
        if (ctx.resume) { var p = ctx.resume(); if (p && p.then) p.then(onState, noop); }
        kick();
      }
      onState();
      return ctx.state === 'running';
    } catch (e) {
      failures++;
      warnOnce('unlock', e);
      teardown();
      return false;
    }
  }

  /* ---- Einzelklänge live ------------------------------------------------------ */
  function drop(rec) {
    var i = voices.indexOf(rec);
    if (i >= 0) voices.splice(i, 1);
    release(rec);
  }
  /** Notbremse, falls 'ended' einmal ausbleibt. */
  function reap(now) {
    for (var i = voices.length - 1; i >= 0; i--) {
      if (now > voices[i].end + 0.3) { var r = voices[i]; voices.splice(i, 1); stopSrcs(r, 0); release(r); }
    }
  }
  /** Platz schaffen: die leiseste (bei Gleichstand älteste) Stimme weicht – außer die neue wäre noch leiser. */
  function makeRoom(level, now) {
    var vi = 0, i;
    for (i = 1; i < voices.length; i++) if (voices[i].level < voices[vi].level) vi = i;
    var v = voices[vi];
    if (level < v.level) return false;
    voices.splice(vi, 1);
    try {
      var g = v.out.gain;
      g.cancelScheduledValues(now); g.setValueAtTime(v.level, now); g.linearRampToValueAtTime(0, now + 0.02);
    } catch (e) { /* egal */ }
    v.end = now + 0.03;
    var last = v.last;
    stopSrcs(v, now + 0.03);                      // 'ended' der letzten Quelle räumt die Stimme ab
    if (!last) release(v);
    return true;
  }

  function play1(name, v, pitch, pan, delay) {
    if (!live() || !SHOT[name]) return false;
    var now = ctx.currentTime, lp = lastPlay[name];
    if (lp !== undefined && now - lp < (GAP[name] || 0.012)) return false;
    v = clamp(v, 0, 1.5);
    if (!(v > 0.001)) return false;
    reap(now);
    if (voices.length >= MAX_VOICES && !makeRoom(LEVEL[name] * v, now)) return false;
    lastPlay[name] = now;
    var rec;
    try { rec = spawn(ctx, chain.input, name, now + 0.006 + (delay > 0 ? delay : 0), v, clamp(pitch, 0.5, 2), clamp(pan, -1, 1)); }
    catch (e) { warnOnce(name, e); return false; }
    voices.push(rec);
    if (rec.last) rec.last.onended = function () { drop(rec); };
    return true;
  }

  /* ---- Dauerklänge live ---------------------------------------------------------
   * loops[name] = { want, vol, pitch, t (letzte Auffrischung, ms), ttl (ms, 0 = bleibt), h (Knoten) }
   * Ausgeschaltete Schleifen blenden aus und werden 0,5 s später abgebaut;
   * werden sie vorher wieder gebraucht, blenden dieselben Knoten wieder ein.   */
  function L(name) { return loops[name] || (loops[name] = { want: false, vol: 1, pitch: 1, t: 0, ttl: 0, h: null }); }

  function syncLoop(name, l) {
    try {
      var now;
      if (l.want && live()) {
        now = ctx.currentTime;
        if (!l.h) l.h = startLoop(ctx, chain.input, name, now + 0.006, l.vol, l.pitch);
        else { l.h.killAt = 0; aimLoop(l.h, name, l.vol, l.pitch, now); }
        if (l.ttl) arm();
      } else if (l.h && !l.h.killAt) {
        now = ctx ? ctx.currentTime : 0;
        fadeLoop(l.h, now);
        l.h.killAt = now + 0.5;
        arm();
      }
    } catch (e) { warnOnce(name, e); if (l.h) { try { stopSrcs(l.h, 0); release(l.h); } catch (e2) { /* egal */ } l.h = null; } }
  }
  function syncAll() { for (var k in loops) syncLoop(k, loops[k]); }

  function loopSet(name, on, v, pitch, ttl) {
    var l = L(name);
    l.want = !!on;
    if (on) { l.vol = v; l.pitch = pitch; l.t = nowMs(); l.ttl = ttl || 0; }
    syncLoop(name, l);
    if (on && l.ttl) arm();
  }
  /** Ereignisgetrieben: hält die Schleife am Leben; ohne neue Ereignisse blendet sie nach ttl ms aus. */
  function drive(name, v, pitch, ttl) {
    if (!ctx) return;
    var l = L(name);
    l.t = nowMs(); l.ttl = ttl;
    if (l.want && Math.abs(l.vol - v) < 0.04 && Math.abs(l.pitch - pitch) < 0.02) return;   // nichts Hörbares geändert
    l.want = true; l.vol = v; l.pitch = pitch;
    syncLoop(name, l);
    arm();
  }

  /* ---- Hausmeister: läuft nur, solange etwas zu überwachen ist (10×/s) ------------ */
  function arm() { if (!hk) hk = setInterval(tick, 100); }
  function tick() {
    try {
      var busy = false, ms = nowMs(), run = !!ctx && ctx.state === 'running', now = ctx ? ctx.currentTime : 0, k, l;
      for (k in loops) {
        l = loops[k];
        if (l.want && l.ttl) {
          if (ms - l.t > l.ttl) { l.want = false; syncLoop(k, l); }
          else busy = true;
        }
        if (l.h && l.h.killAt) {
          if (!run || now >= l.h.killAt) { stopSrcs(l.h, 0); release(l.h); l.h = null; }
          else busy = true;
        }
      }
      if (!busy) { clearInterval(hk); hk = 0; }
    } catch (e) { warnOnce('tick', e); }
  }

  /* ---- Raumstimmung --------------------------------------------------------------- */
  function dripTick() {
    dripTimer = 0;
    try {
      if (ambOn && live() && !(DOC && DOC.hidden)) {
        if (rnd() < 0.65) play1('drip', rr(0.5, 1), rr(0.85, 1.2), rr(-0.6, 0.6), 0);
        else play1('clock', rr(0.6, 1), rr(0.95, 1.05), rr(-0.5, 0.5), 0);
      }
    } catch (e) { /* egal */ }
    scheduleDrip();
  }
  function scheduleDrip() {
    if (dripTimer) { clearTimeout(dripTimer); dripTimer = 0; }
    if (!ambOn || !ctx) return;
    dripTimer = setTimeout(dripTick, rr(6000, 14000));
  }

  /* ---- Einstellungen ---------------------------------------------------------------- */
  function applySettings(s) {
    if (!s || typeof s !== 'object') return;
    if (isNum(s.sfx)) vol = clamp(s.sfx, 0, 1);
    if (typeof s.mute === 'boolean') muted = s.mute;
    if (typeof s.ambience === 'boolean') ambOn = s.ambience;
    L('room').want = ambOn;
    applyMaster();
    scheduleDrip();
  }
  function readSettings(p) {
    var s = G.state && G.state.settings;
    applySettings(s && typeof s === 'object' ? s : (p && p.settings) || p);
  }

  /** Alles Vorübergehende still (Gießen, Rühren, Sprudeln …); Motor und Raumton bleiben, wie sie sind. */
  function hush() {
    for (var k in loops) {
      if (k === 'motor' || k === 'room') continue;
      if (loops[k].want) { loops[k].want = false; syncLoop(k, loops[k]); }
    }
    pourBy = Object.create(null); pourTo = null;
  }

  /* ===========================================================================
   * 7. Öffentliche Schnittstelle — nichts hiervon wirft
   * ======================================================================== */
  audio.unlock = unlock;

  audio.play = function (name, opts) {
    try {
      if (!ctx) return false;
      var v = 1, p = 1, pan = 0;
      if (opts) {
        if (isNum(opts.vol)) v = opts.vol;
        if (isNum(opts.pitch)) p = opts.pitch;
        if (isNum(opts.pan)) pan = opts.pan;
      }
      return play1(name, v, p, pan, 0);
    } catch (e) { warnOnce('play', e); return false; }
  };

  audio.loop = function (name, on, opts) {
    try {
      if (!LOOP[name]) return false;
      var v = 1, p = 1;
      if (opts) {
        if (isNum(opts.vol)) v = clamp(opts.vol, 0, 1.5);
        if (isNum(opts.pitch)) p = clamp(opts.pitch, 0.5, 2);
      }
      loopSet(name, !!on, v, p, SAFETY[name] || 0);
      return !!on;
    } catch (e) { warnOnce('loop', e); return false; }
  };

  audio.setVolume = function (v) {
    try { v = +v; if (isNum(v)) { vol = clamp(v, 0, 1); applyMaster(); } } catch (e) { warnOnce('volume', e); }
    return vol;
  };
  audio.setMute = function (m) {
    try { muted = !!m; applyMaster(); } catch (e) { warnOnce('mute', e); }
    return muted;
  };
  audio.ambience = function (on) {
    try {
      ambOn = !!on;
      loopSet('room', ambOn, 1, 1, 0);
      scheduleDrip();
    } catch (e) { warnOnce('ambience', e); }
    return ambOn;
  };
  audio.stopAll = function () { try { hush(); } catch (e) { warnOnce('stopAll', e); } };

  /** Zustand für Tests/Fehlersuche. */
  audio.info = function () {
    var on = {}, alive = 0, k;
    for (k in loops) { on[k] = loops[k].want; if (loops[k].h) alive++; }
    return {
      available: !!AC() && !dead, unlocked: !!ctx && ctx.state === 'running', state: ctx ? ctx.state : 'none',
      volume: vol, mute: muted, ambience: ambOn, voices: voices.length, loops: on, loopsAlive: alive,
      sampleRate: ctx ? ctx.sampleRate : 0, bound: bound,
    };
  };
  audio.names = function () { return { shots: Object.keys(SHOT), loops: Object.keys(LOOP) }; };

  /**
   * Offline-Wiedergabe (Tests, Werkzeuge): baut dieselben Stimmen in einen
   * OfflineAudioContext. name darf auch eine Liste von Einzelklängen sein.
   * opts: { raw (ohne Summenkette), volume (0..1, Standard 1), vol, pitch, pan,
   *         seconds, hold (Dauerklang: Einschaltdauer), sampleRate, seed, spread }
   * → Promise<{ name, loop, sampleRate, nominal, start, channels:[Float32Array…] } | null>
   */
  audio.render = function (name, opts) {
    try {
      var OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
      opts = opts || {};
      var list = Array.isArray(name) ? name : [name], isLoop = list.length === 1 && !SHOT[list[0]] && !!LOOP[list[0]], i;
      if (!OAC) return Promise.resolve(null);
      for (i = 0; i < list.length; i++) if (!(isLoop ? LOOP : SHOT)[list[i]]) return Promise.resolve(null);
      var sr = opts.sampleRate || 44100, hold = isLoop ? (opts.hold || 1.2) : 0, start = 0.01;
      var sec = opts.seconds || (isLoop ? hold + 0.7 : 2.2);
      var c = new OAC(2, Math.ceil(sec * sr), sr), dest = c.destination;
      if (!opts.raw) {
        var ch = buildChain(c, dest), mv = isNum(opts.volume) ? clamp(opts.volume, 0, 1) : 1;
        ch.master.gain.value = mv * mv;
        dest = ch.input;
      }
      var v = isNum(opts.vol) ? opts.vol : 1, p = isNum(opts.pitch) ? opts.pitch : 1, pan = isNum(opts.pan) ? opts.pan : 0;
      var save = rnd, rec = null, nominal = 0;
      if (opts.seed != null) rnd = seeded(opts.seed);
      try {
        if (isLoop) {
          rec = startLoop(c, dest, list[0], start, v, p);
          fadeLoop(rec, start + hold);
          stopSrcs(rec, start + hold + 0.5);
          nominal = hold;
        } else {
          for (i = 0; i < list.length; i++) {
            rec = spawn(c, dest, list[i], start + i * (opts.spread || 0), v, p, pan);
            nominal = Math.max(nominal, rec.end - start);
          }
        }
      } finally { rnd = save; }
      var info = { name: list.join('+'), loop: isLoop, sampleRate: sr, nominal: nominal, start: start, channels: null };
      return new Promise(function (res, rej) {
        function done(b) {
          var chs = [];
          for (var k = 0; k < b.numberOfChannels; k++) chs.push(b.getChannelData(k));
          info.channels = chs;
          res(info);
        }
        c.oncomplete = function (e) { done(e.renderedBuffer); };
        var pr = c.startRendering();
        if (pr && pr.then) { c.oncomplete = null; pr.then(done, rej); }
      });
    } catch (e) { return Promise.reject(e); }
  };

  /* ===========================================================================
   * 8. Ereignisbus → Klänge
   * ======================================================================== */
  var bound = false;
  var machines = Object.create(null);     // id → true für eingeschaltete Rührer
  var pourBy = Object.create(null);       // Quelle (id) → 'liquid'|'solid'|'gas'
  var pourTo = null, lastSale = -1e9, lastNope = -1e9;
  var POUR_LOOP = { liquid: 'pour', solid: 'grains', gas: 'gas' };

  function itemOf(p) { return p && typeof p === 'object' ? (p.item && typeof p.item === 'object' ? p.item : (p.type ? p : null)) : null; }
  function typeOf(it) { return it && G.ITEM_TYPES ? G.ITEM_TYPES[it.type] || null : null; }
  function isGlass(it) {
    var T = typeOf(it);
    return !T || T.kind === 'vessel' || T.kind === 'sample' || T.kind === 'stock';
  }
  /** Größere Gefäße klingen tiefer, gefüllte ebenfalls ein wenig. */
  function glassPitch(it) {
    var T = typeOf(it), cap = T && isNum(T.capacity) ? T.capacity : 100, p = 1.18 - 0.3 * clamp(cap / 250, 0, 1);
    try {
      if (it && G.chem && G.chem.fill && cap > 0) p *= 1 - 0.1 * clamp(G.chem.fill(it) / cap, 0, 1);
    } catch (e) { /* Chemie noch nicht bereit */ }
    return p;
  }
  /** Stereoposition aus der Bildschirmlage (dezent). */
  function panOf(it) {
    try {
      if (it && it.id && G.dev && G.dev.screenPos && W.innerWidth > 0) {
        var s = G.dev.screenPos(it.id);
        if (s && isNum(s.x)) return clamp((s.x / W.innerWidth) * 2 - 1, -1, 1) * 0.45;
      }
    } catch (e) { /* egal */ }
    return 0;
  }

  function onGrab(p) {
    if (!live()) return;
    var it = itemOf(p);
    play1('grab', 0.8, isGlass(it) ? glassPitch(it) : 0.85, panOf(it), 0);
  }
  function onDrop(p) {
    if (!live()) return;
    var it = itemOf(p), imp = 0.45;
    if (p && isNum(p.impact)) imp = p.impact;
    else if (p && isNum(p.speed)) imp = Math.abs(p.speed) / 650;     // Welteinheiten pro Sekunde
    imp = clamp(imp, 0.12, 1);
    if (isGlass(it)) {
      if (imp < 0.3) play1('clinkSoft', 0.5 + imp * 1.5, glassPitch(it), panOf(it), 0);
      else play1('clink', 0.35 + 0.65 * imp, glassPitch(it), panOf(it), 0);
    } else {
      var T = typeOf(it);
      play1('drop', 0.3 + 0.7 * imp, T && T.kind === 'machine' ? 0.8 : 1.1, panOf(it), 0);
    }
  }

  function pourKey(p) { var f = p && p.from; return f && typeof f === 'object' ? String(f.id) : (f != null ? String(f) : '?'); }
  function pourSync() {
    var any = { liquid: false, solid: false, gas: false }, k;
    for (k in pourBy) any[pourBy[k]] = true;
    for (k in POUR_LOOP) {
      var l = L(POUR_LOOP[k]);
      if (any[k] !== l.want) loopSet(POUR_LOOP[k], any[k], l.want ? l.vol : 1, 1, SAFETY[POUR_LOOP[k]]);
    }
  }
  function onPourStart(p) {
    if (!ctx) return;
    var kind = p && POUR_LOOP[p.kind] ? p.kind : 'liquid';
    pourBy[pourKey(p)] = kind;
    pourTo = p && p.to && typeof p.to === 'object' ? p.to : null;
    pourSync();
    L(POUR_LOOP[kind]).t = nowMs();
  }
  function onPourStop(p) {
    if (p && p.from != null) delete pourBy[pourKey(p)];
    else pourBy = Object.create(null);
    pourTo = null;
    pourSync();
  }
  /** Beim Eingießen steigt der Ton mit dem Füllstand des Zielgefäßes. */
  function onContents(p) {
    if (!pourTo || !p || p.item !== pourTo) return;
    try {
      var l = loops.pour;
      if (!l || !l.want || !G.chem || !G.chem.fill || !G.chem.cap) return;
      var cap = G.chem.cap(pourTo);
      if (cap > 0) drive('pour', 1, 0.86 + 0.34 * clamp(G.chem.fill(pourTo) / cap, 0, 1), SAFETY.pour);
    } catch (e) { /* egal */ }
  }

  function onStir(p) {
    if (!ctx) return;
    var e = p && isNum(p.energy) ? p.energy : 1;
    if (!(e > 0.02)) return;
    if (e > 1) e = 1;
    var it = p && p.item;
    if (p && p.manual === false && it && typeof it.surface === 'string' && it.surface.indexOf('machine:') === 0) {
      drive('swirl', 0.5 + 0.5 * e, 1, 250);                       // Gerät rührt: nur leises Wischen (der Motor brummt dazu)
    } else {
      drive('stir', 0.4 + 0.6 * e, 0.88 + 0.3 * e, 250);
    }
  }
  function onReaction(p) {
    if (!ctx || !p) return;
    var fx = p.fx || (p.rx && p.rx.fx);
    if (!fx) return;
    var b = isNum(fx.bubbles) ? fx.bubbles : 0, foam = isNum(fx.foam) ? fx.foam : 0;
    var k = clamp(Math.max(b, foam * 0.7) / 3, 0, 1);
    if (k > 0) drive('fizz', 0.3 + 0.7 * k, 0.9 + 0.2 * k, 600);
    if (fx.flame) drive('flame', 0.85, 1, 600);
    if (p.start && k > 0 && (fx.sound === 'fizzBurst' || b >= 3)) play1('fizzBurst', 0.5 + 0.5 * k, 1, 0, 0);
  }
  function onBang(p) {
    if (!live()) return;
    var pw = p && isNum(p.power) ? p.power : 1, pan = panOf(itemOf(p));
    if (pw >= 3) play1('bang3', 1, 1, pan, 0);
    else if (pw >= 2) play1('bang2', 1, 1, pan, 0);
    else play1('bang1', 1, 1, pan, 0);
  }
  function onOverflow() { play1('splash', 0.6, 1, 0, 0); }

  function onSale() { if (play1('sale', 1, 1, 0, 0)) lastSale = nowMs(); }
  function onMoney(p) {
    if (!live() || !p || !(p.delta > 0)) return;
    if (nowMs() - lastSale < 650) return;                          // der Verkauf klimpert schon selbst
    play1('coin', 0.8, 1, 0, 0);
  }
  function onPurchase() { play1('buy', 1, 1, 0, 0); }
  function onDiscovery() { play1('discover', 1, 1, 0, nowMs() - lastSale < 400 ? 0.3 : 0); }
  function onLevel() { play1('level', 1, 1, 0, 0.35); }
  function nope() {
    var ms = nowMs();
    if (ms - lastNope < 350) return;
    if (play1('error', 1, 1, 0, 0)) lastNope = ms;
  }
  function onHint(p) { if (p && p.kind === 'warn') nope(); }
  function onTap() { play1('tap', 1, 1, 0, 0); }
  function onOpen() { play1('open', 1, 1, 0, 0); }
  function onClose() { play1('close', 1, 1, 0, 0); }

  /** Brummt dieses Gerät? (Rührer; andere Geräte nur mit motor:true in ihrer Typdefinition) */
  function hasMotor(it) {
    var T = typeOf(it);
    if (!T) return true;
    if (T.motor === true) return true;
    return T.kind === 'machine' && T.motor !== false && /stir|r(ue|ü)hr/i.test(String(T.id));
  }
  function motorSync() {
    var any = false, k;
    for (k in machines) { any = true; break; }
    var l = L('motor');
    if (l.want !== any) loopSet('motor', any, 1, 1, 0);
  }
  /** Eingeschaltete Rührer aus dem Spielstand ablesen (nach Laden, Moduswechsel, Aufräumen). */
  function scanMachines() {
    try {
      var items = G.state && G.state.items;
      if (!Array.isArray(items)) return;
      machines = Object.create(null);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it && it.on === true && typeOf(it) && hasMotor(it)) machines[it.id] = true;
      }
      motorSync();
    } catch (e) { /* egal */ }
  }
  function onToggle(p) {
    var it = itemOf(p), on = !!(p && p.on);
    play1('switch', on ? 1 : 0.8, on ? 1 : 0.92, panOf(it), 0);
    var id = it && it.id != null ? String(it.id) : '?';
    if (on && hasMotor(it)) machines[id] = true; else delete machines[id];
    motorSync();
  }
  function onRemove(p) {
    var it = itemOf(p), id = it ? it.id : (p && p.id != null ? p.id : p);
    if (id != null && machines[id]) { delete machines[id]; motorSync(); }
    if (it && it === pourTo) pourTo = null;
  }
  function onSettings(p) { readSettings(p); }
  function onReset() { hush(); readSettings(); scanMachines(); }

  function bind() {
    if (bound) return true;
    if (typeof G.on !== 'function') return false;
    bound = true;
    G.on('item:grab', onGrab); G.on('item:drop', onDrop);
    G.on('pour:start', onPourStart); G.on('pour:stop', onPourStop); G.on('contents', onContents);
    G.on('stir', onStir); G.on('reaction', onReaction); G.on('bang', onBang); G.on('overflow', onOverflow);
    G.on('sale', onSale); G.on('autosale', onSale); G.on('money', onMoney); G.on('purchase', onPurchase);
    G.on('discovery', onDiscovery); G.on('level', onLevel);
    G.on('full', nope); G.on('hint', onHint);
    G.on('ui:tap', onTap); G.on('sheet:open', onOpen); G.on('sheet:close', onClose);
    G.on('machine:toggle', onToggle); G.on('item:remove', onRemove);
    G.on('spark', function () { play1('pop', 0.6, 1.7, 0, 0); });
    G.on('device:hum', function (p) { if (ctx && p && LOOP[p.loop]) drive(p.loop, p.vol || 0.5, p.pitch || 1, 520); });
    G.on('settings', onSettings); G.on('boot', onReset); G.on('state:load', onReset); G.on('mode', onReset); G.on('tidy', onReset);
    readSettings();
    return true;
  }

  /* ---- Gesten und Sichtbarkeit ---------------------------------------------------------
   * Der Kontext darf nur in einer Geste starten; iOS zählt dabei touchend/click.
   * Die Zuhörer bleiben dauerhaft (ein Zustandsvergleich pro Geste), damit ein
   * unterbrochener Kontext (Anruf, App-Wechsel) beim nächsten Antippen weiterläuft. */
  function gesture() { if (!ctx || ctx.state !== 'running') unlock(); }
  function onVisibility() {
    try {
      if (!ctx) return;
      if (DOC && DOC.hidden) {
        hush();
        if (ctx.state === 'running' && ctx.suspend) { var p = ctx.suspend(); if (p && p.then) p.then(onState, noop); }
      } else if (everRan && ctx.state !== 'running' && ctx.resume) {
        var q = ctx.resume(); if (q && q.then) q.then(onState, noop);     // klappt das nicht, weckt die nächste Geste
      }
    } catch (e) { /* egal */ }
  }
  function tryBind() { bind(); }

  try {
    if (W.addEventListener) {
      var GESTURES = ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'], gi;
      for (gi = 0; gi < GESTURES.length; gi++) W.addEventListener(GESTURES[gi], gesture, { capture: true, passive: true });
      W.addEventListener('pageshow', onVisibility);
      W.addEventListener('focus', onVisibility);
    }
    if (DOC && DOC.addEventListener) DOC.addEventListener('visibilitychange', onVisibility);
    if (!bind()) {
      // Bus noch nicht da (anderes Ladeverhalten): später erneut versuchen
      if (DOC && DOC.addEventListener) DOC.addEventListener('DOMContentLoaded', tryBind);
      if (W.addEventListener) W.addEventListener('load', tryBind);
      var tries = 0, again = function () { if (!bind() && ++tries < 40) setTimeout(again, 250); };
      setTimeout(again, 0);
    }
  } catch (e) { warnOnce('init', e); }

})(window.G = window.G || {});
