// ================= UPDATE 152 – KLANG+ =================
// Räumlicher Gefechtsklang, dynamische Mischung und neue Geräusche – alles weiterhin im Browser erzeugt:
//  · Explosionen mit Laufzeit, Stereolage, Trümmerregen, Tieftöner; bei Nähe: Musik/Umgebung ducken, Dumpfheit, Pfeifton im Ohr
//  · Schüsse mit Feld-Echo und Hülsenklirren; Schritte je nach Wetter (Schnee knirscht, Regen spritzt)
//  · Herzschlag und gedämpfter Klang bei niedriger Gesundheit; Regenbett mit fernem Donner
//  · Musikintensität folgt dem Gefecht (A.level), neue Geräusche: Funk, Kiste, Verband, Querschläger, Warnsirene
// Hängt nur an A._i() und den Modul-Haken; fehlt etwas davon, bleibt der Klang wie zuvor.
(() => {
  const O = window.__okt; if (!O || !O.A || !O.A._i || O._aud152) return; O._aud152 = 1;
  const { A, G } = O; if (!G) return;
  const rnd = Math.random, hyp = Math.hypot, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  let C = null; const X = { base: { music: 0.62, amb: 0.8 }, rain: 0, rainOn: false, nextThunder: 0, beatAt: 0, tin: 0 };
  const on = () => A.on !== false && A.vol >= 0.01;

  // ---------- Aufbau der Zusatz-Knoten (pro AudioContext einmal) ----------
  function ready() { const i = A._i(); if (!i || !i.ctx) return false; if (C && C.ctx === i.ctx) return true; C = i; build(); return true; }
  function build() { const { ctx, master, comp, ambG, musicG, noiseW, noiseP } = C;
    X.base = { music: musicG.gain.value || 0.62, amb: ambG.gain.value || 0.8 };
    // Hauptpegel durch einen Tiefpass führen: normal offen (20 kHz), bei Betäubung/Schwäche dumpf
    X.lp = ctx.createBiquadFilter(); X.lp.type = 'lowpass'; X.lp.frequency.value = 20000; X.lp.Q.value = 0.4;
    try { master.disconnect(comp); master.connect(X.lp); X.lp.connect(comp); } catch (e) { X.lp = null; }
    // Regenbett: gefiltertes Rauschen, dazu ein tieferes Prasseln auf Boden und Dächern
    X.rainG = ctx.createGain(); X.rainG.gain.value = 0; const r1 = ctx.createBufferSource(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); r1.buffer = noiseW; r1.loop = true; f1.type = 'highpass'; f1.frequency.value = 2400; f2.type = 'lowpass'; f2.frequency.value = 9500;
    r1.connect(f1); f1.connect(f2); f2.connect(X.rainG); const r2 = ctx.createBufferSource(), f3 = ctx.createBiquadFilter(), g3 = ctx.createGain(); r2.buffer = noiseP; r2.loop = true; f3.type = 'bandpass'; f3.frequency.value = 700; f3.Q.value = 0.6; g3.gain.value = 0.9; r2.connect(f3); f3.connect(g3); g3.connect(X.rainG); X.rainG.connect(ambG);
    r1.start(0, rnd() * 2); r2.start(0, rnd() * 2); }

  // ---------- Mischung: Ducken, Dumpfheit, Pfeifton ----------
  function duck(amount, hold, rel) { if (!ready()) return; const t = C.ctx.currentTime, { musicG, ambG } = C;
    for (const [g, b] of [[musicG.gain, X.base.music], [ambG.gain, X.base.amb]]) { try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(b * (1 - amount), t + 0.04); g.setValueAtTime(b * (1 - amount), t + hold); g.setTargetAtTime(b, t + hold, rel / 3); } catch (e) { /* */ } } }
  function muffle(freq, hold, rel) { if (!ready() || !X.lp) return; const t = C.ctx.currentTime, f = X.lp.frequency; try { f.cancelScheduledValues(t); f.setValueAtTime(Math.max(300, f.value), t); f.exponentialRampToValueAtTime(freq, t + 0.05); f.setValueAtTime(freq, t + hold); f.setTargetAtTime(X.muffleFloor || 20000, t + hold, rel / 3); } catch (e) { /* */ } }
  function tinnitus(vol, dur) { if (!ready()) return; const { ctx, sfxG } = C, t = ctx.currentTime; if (t - X.tin < 4) return; X.tin = t; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(sfxG);
    for (const f of [6900, 8350]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + dur + 0.05); } }

  // ---------- Neue Geräusche ----------
  const K = {
    ricochet(v) { const { ctx, nz, tn, bus } = C, t = ctx.currentTime, o = bus(Math.max(v, 0.5), 0.35, (rnd() - 0.5) * 1.4, 2.4); nz(t, 0.28, 0.32, 'bandpass', 4200, 7, o, 1300); tn(2900, t, 0.22, 'sine', 0.05, o, 900); },
    casing(v) { const { ctx, nz, tn, sfxG } = C, t = ctx.currentTime + 0.28 + rnd() * 0.12; nz(t, 0.04, 0.09 * v, 'bandpass', 5200, 4, sfxG); tn(3900 + rnd() * 600, t, 0.07, 'triangle', 0.035 * v, sfxG, 2800); tn(3100, t + 0.09, 0.05, 'triangle', 0.02 * v, sfxG, 2400); },
    crate(v) { const { ctx, nz, tn, sfxG } = C, t = ctx.currentTime; tn(190, t, 0.14, 'sine', 0.45 * v, sfxG, 90); nz(t, 0.09, 0.3 * v, 'lowpass', 900, 0.8, sfxG); nz(t + 0.12, 0.03, 0.2 * v, 'bandpass', 3000, 4, sfxG); tn(1800, t + 0.2, 0.35, 'sine', 0.1 * v, sfxG, 1790); tn(2400, t + 0.26, 0.4, 'sine', 0.07 * v, sfxG, 2390); },
    bandage(v) { const { ctx, nz, tn, sfxG } = C, t = ctx.currentTime; nz(t, 0.38, 0.22 * v, 'bandpass', 2600, 1.4, sfxG, 900); nz(t + 0.42, 0.07, 0.16 * v, 'lowpass', 500, 0.8, sfxG); tn(110, t + 0.43, 0.08, 'sine', 0.2 * v, sfxG, 70); },
    radio(v) { const { ctx, nz, tn, sfxG } = C, t = ctx.currentTime; nz(t, 0.09, 0.4 * v, 'bandpass', 1700, 3, sfxG); tn(1180, t + 0.1, 0.06, 'square', 0.09 * v, sfxG); tn(1500, t + 0.19, 0.05, 'square', 0.08 * v, sfxG); nz(t + 0.28, 0.2, 0.12 * v, 'bandpass', 2100, 1.6, sfxG, 1200); },
    warn(v) { const { ctx, tn, sfxG } = C, t = ctx.currentTime; for (let i = 0; i < 3; i++) { tn(740, t + i * 0.32, 0.22, 'square', 0.13 * v, sfxG, 700); tn(980, t + i * 0.32 + 0.16, 0.14, 'square', 0.11 * v, sfxG, 940); } },
    thunder(v) { const { ctx, nz, tn, bus, noiseB } = C, t = ctx.currentTime, o = bus(0.5 * v, 1.6, (rnd() - 0.5) * 1.2); nz(t, 3.4, 0.7, 'lowpass', 360, 0.6, o, 45, noiseB); nz(t + 0.5, 2.6, 0.4, 'lowpass', 260, 0.7, o, 40, noiseB); tn(52, t, 2.8, 'sine', 0.5, o, 24, 0.1); },
    heart(v) { const { ctx, tn, sfxG } = C, t = ctx.currentTime; tn(64, t, 0.17, 'sine', 0.55 * v, sfxG, 38, 0.006); tn(54, t + 0.19, 0.2, 'sine', 0.4 * v, sfxG, 34, 0.006); },
    breath(v) { const { ctx, nz, sfxG } = C, t = ctx.currentTime; nz(t, 0.5, 0.07 * v, 'bandpass', 1500, 0.8, sfxG, 700); },
    tinnitus(v) { tinnitus(v, 3.2); }
  };
  const sfx0 = A.sfx;
  A.sfx = function (k, v) {
    if (K[k]) { if (!on() || !ready()) return; const vv = v === undefined ? 1 : v; if (vv < 0.03) return; try { K[k](vv); } catch (e) { /* */ } return; }
    const r = sfx0.apply(this, arguments);
    try { if ((k === 'shot' || k === 'mg') && on() && ready()) { const t = C.ctx.currentTime, vv = v === undefined ? 1 : v;
        if (t - (X.lastEcho || -9) > 0.14 && vv > 0.15) { X.lastEcho = t; const { nz, bus } = C; const o = bus(vv * 0.34, 1.4, (rnd() - 0.5) * 1.6, 1.8); nz(t + 0.17 + rnd() * 0.06, 0.55, 0.26, 'bandpass', 520, 0.8, o, 150); } // Feld-Echo
        if (k === 'shot' && vv > 0.75 && t - (X.lastCase || -9) > 0.25) { X.lastCase = t; K.casing(0.9); } } } catch (e) { /* */ }
    return r; };

  // Schritte: Schnee knirscht, bei Regen spritzt es
  if (typeof A.step === 'function') { const st0 = A.step; A.step = function (run, v) { const r = st0.apply(this, arguments);
    try { const wx = G.m && G.m.wx; if ((wx === 'snow' || wx === 'rain') && on() && ready()) { const { ctx, nz, sfxG } = C, t = ctx.currentTime, vv = (v === undefined ? 1 : v) * (run ? 1 : 0.7); if (wx === 'snow') { nz(t + 0.01, 0.1, 0.17 * vv, 'bandpass', 3400, 1.1, sfxG, 1800); nz(t + 0.03, 0.05, 0.1 * vv, 'highpass', 5200, 0.7, sfxG); } else nz(t + 0.01, 0.13, 0.12 * vv, 'bandpass', 1900, 0.8, sfxG, 900); } } catch (e) { /* */ }
    return r; }; }

  // Funksprüche bekommen das Funkknacken
  if (typeof G.say === 'function') { const say0 = G.say; G.say = function (t, s) { try { if (typeof t === 'string' && /^(Funkspruch|Funk:|Meldung|Ein Bote)/.test(t)) A.sfx('radio', 0.9); } catch (e) { /* */ } return say0.apply(this, arguments); }; }

  // Explosionen räumlich: Laufzeit, Pan, Trümmer, Tieftöner – und bei Nähe Ducken, Dumpfheit, Pfeifton
  if (typeof G.explode === 'function') { const ex0 = G.explode; G.explode = function (x, y, z, r, dmg, team) { const res = ex0.apply(this, arguments);
    try { const P = G.p; if (P && on() && ready()) { const { ctx, nz, tn, bus } = C, d = hyp(x - P.x, z - P.z), vol = clamp(1.15 - d / 120, 0, 1); if (vol > 0.04) { const dl = Math.min(0.5, d / 340), t = ctx.currentTime + dl, dx = x - P.x, dz = z - P.z, rt = dx * -Math.cos(P.yaw) + dz * Math.sin(P.yaw), pan = clamp(rt / (d + 6), -1, 1);
          const o = bus(vol, 1.2, pan, 2.2); tn(46, t, 1.1, 'sine', 0.55 * vol, o, 22, 0.01); for (let i = 0; i < 7; i++) nz(t + 0.3 + rnd() * 1.3, 0.05 + rnd() * 0.08, (0.1 + rnd() * 0.12) * vol, 'bandpass', 700 + rnd() * 2800, 1.1, o); if (d < 16) nz(t + 0.05, 0.7, 0.2 * vol, 'bandpass', 3200, 5, o, 700); // Splitter
          if (d < 14) { duck(0.5 * (1 - d / 16), 0.5, 1.8); muffle(1100 + d * 60, 0.45, 2.4); if (d < 11) tinnitus(1 - d / 14, 3.4); } } } } catch (e) { /* */ }
    return res; }; }

  // ---------- Takt: Regen, Herzschlag, Musikintensität ----------
  let calmT = 0, lvlHold = 0;
  G.hk.upd.push((dt) => { try { const P = G.p; if (!P || !G.run || G.over) return; const live = ready() && on(), M = G.m;
      // Regenbett folgt dem Wetter (nur Regen), mit Donner in langen Abständen
      const wantRain = !!(M && M.wx === 'rain'); X.rain += ((wantRain ? 1 : 0) - X.rain) * Math.min(1, dt * 0.5);
      if (live && X.rainG) { X.rainG.gain.setTargetAtTime(X.rain * 0.075, C.ctx.currentTime, 0.4); if (wantRain && X.rain > 0.5 && (X.nextThunder -= dt) <= 0) { X.nextThunder = 22 + rnd() * 40; A.sfx('thunder', 0.7 + rnd() * 0.3); } }
      // Gesundheit: Herzschlag, gedämpfter Klang
      const hr = P.dead ? 1 : clamp(P.hp / (P.max || 100), 0, 1);
      if (live && !P.dead && hr < 0.32) { const k = (0.32 - hr) / 0.32, per = 0.95 - k * 0.4; X.beatAt -= dt; if (X.beatAt <= 0) { X.beatAt = per; A.sfx('heart', 0.5 + k * 0.5); if (k > 0.5 && rnd() < 0.5) A.sfx('breath', 0.8); } X.muffleFloor = 3600 + hr * 12000; if (X.lp && !X.muffled) { X.muffled = true; X.lp.frequency.setTargetAtTime(X.muffleFloor, C.ctx.currentTime, 0.4); } else if (X.lp) X.lp.frequency.setTargetAtTime(X.muffleFloor, C.ctx.currentTime, 0.6); }
      else if (X.muffled || X.muffleFloor !== 20000) { X.muffleFloor = 20000; if (live && X.lp) X.lp.frequency.setTargetAtTime(20000, C.ctx.currentTime, 0.6); X.muffled = false; }
      // Musikintensität: Gefecht in der Nähe -> volle Besetzung, Ruhe -> sparsamer
      if (!G.open && !(G.interT > 0)) { let near = 0; for (const u of G.units) if (!u.dead && u.team === 1 && u.type !== 'civ' && hyp(u.x - P.x, u.z - P.z) < 42) near++; calmT = near === 0 ? calmT + dt : 0; lvlHold -= dt;
        const base = G.ban && G.ban.c ? 1 : 0; let lvl = base; if (near >= 4) { lvl = 2; lvlHold = 6; } else if (lvlHold > 0) lvl = 2; else if (calmT > 14) lvl = Math.min(base, 1); A.level = lvl; }
    } catch (e) { if (!X.err) { X.err = 1; console.error('[klang152]', e); } } });

  A.fx152 = { duck, muffle, tinnitus, kinds: Object.keys(K) };
})();
