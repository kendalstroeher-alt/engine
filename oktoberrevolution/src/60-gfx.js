// ================= UPDATE 152 – GRAFIK+ =================
// Zeitalter-Farbgrading und Filmkurve, Treffer-/Explosionseffekte in der Nachbearbeitung, Wetter- und Funkenebene
// über dem 3D-Bild, kräftigere Explosionen, Schwellen-Effekte bei niedriger Gesundheit, Einstellung "EFFEKTE".
// Alles hängt am bestehenden Renderer (E.post) und an den Modul-Haken (G.hk); fehlt etwas, läuft das Spiel unverändert weiter.
(() => {
  const O = window.__okt; if (!O || O._gfx152) return; O._gfx152 = 1;
  const { G, E } = O; if (!G || !E || !E.post) return;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, rnd = Math.random;

  // ---------- Einstellung: EFFEKTE (voll / dezent / aus) ----------
  const KEY = 'okt_fx152'; let fxLevel = 2; try { const v = parseInt(localStorage.getItem(KEY), 10); if (v >= 0 && v <= 2) fxLevel = v; } catch (e) { /* ohne Speicher */ }
  const FXN = ['AUS', 'DEZENT', 'VOLL'];
  (() => { const g = document.getElementById('cfgG'); if (!g || document.getElementById('bFx')) return; const b = document.createElement('button'); b.id = 'bFx'; b.type = 'button';
    const lab = () => { b.textContent = 'EFFEKTE: ' + FXN[fxLevel]; };
    b.onclick = () => { fxLevel = (fxLevel + 2) % 3; try { localStorage.setItem(KEY, String(fxLevel)); } catch (e) { /* */ } lab(); if (O.A && O.A.sfx) O.A.sfx('click'); };
    lab(); g.appendChild(b); })();

  // ---------- Zeitalter-Farbgrading ----------
  // sat/con/warm/film/grain: Saettigung, Kontrast, Waerme (-1 kalt .. 1 warm), Staerke der Filmkurve, Filmkorn
  const GRADE = {
    rev:  { sat: 1.08, con: 1.04, warm: 0.10, film: 0.20, grain: 0.030 },   // 1917-1920: Plakatrot, warmes Abendlicht
    r:    { sat: 0.98, con: 1.05, warm: -0.22, film: 0.22, grain: 0.034 },   // Kiel 1918: kalt, nass
    ww2:  { sat: 0.90, con: 1.08, warm: -0.08, film: 0.28, grain: 0.036 },   // 1941-45: entsaettigt, hart
    de:   { sat: 0.98, con: 1.05, warm: 0.00, film: 0.24, grain: 0.032 },    // Deutschland 1919-23: Ruß und Backstein
    kuba: { sat: 1.20, con: 1.05, warm: 0.28, film: 0.18, grain: 0.026 },    // Kuba: sattes Gruen, warmes Licht
    korea:{ sat: 0.86, con: 1.07, warm: -0.12, film: 0.28, grain: 0.036 },
    kurdistan: { sat: 1.10, con: 1.05, warm: 0.20, film: 0.20, grain: 0.028 },
    menu: { sat: 1.06, con: 1.03, warm: 0.04, film: 0.16, grain: 0.024 }
  };
  const WXMOD = { rain: { sat: 0.90, warm: -0.12, con: 0.98 }, snow: { sat: 0.92, warm: -0.16, con: 0.97 }, dust: { sat: 0.90, warm: 0.20, con: 0.98 }, leaf: { sat: 1.04, warm: 0.12, con: 1.0 } };
  function target() {
    const M = G.m, run = G.run && M && O.screen === 'hud';
    const g = Object.assign({}, run ? (GRADE[M.era] || GRADE.rev) : GRADE.menu);
    if (run && M.wx && WXMOD[M.wx]) { const w = WXMOD[M.wx]; g.sat *= w.sat; g.warm += w.warm; g.con *= w.con; }
    if (run && G.open) { const k = 0.5 - 0.5 * Math.cos((G.day || 0) * Math.PI * 2); g.warm += (1 - k) * 0.12; } // Freie Welt: Abend wird waermer
    if (fxLevel === 0) { g.film = 0; g.grain = 0; g.con = 1; g.sat = 1; g.warm = 0; } else if (fxLevel === 1) { g.film *= 0.6; g.grain *= 0.5; }
    g.ca = 0; g.stun = 0;
    if (run && fxLevel) { const P = G.p;
      if (P) { const hr = clamp(P.hp / (P.max || 100), 0, 1);
        g.ca += (G.shake || 0) * 0.016 + Math.max(0, G.hurt || 0) * 0.014;                         // Treffer und Explosionen verziehen kurz die Farbkanten
        if (hr < 0.3 && !P.dead) { const k = (0.3 - hr) / 0.3, beat = Math.pow(Math.max(0, Math.sin(E.time * (4 + k * 3))), 6); g.sat *= 1 - k * 0.38; g.ca += k * (0.004 + beat * 0.006); g.stun = k * 0.18; }
        if (P.dead) { g.sat *= 0.35; g.stun = 0.55; g.con *= 0.95; } }
      if (G.over === 1) { g.warm += 0.15; g.sat *= 1.06; } }
    return g; }
  const cur = Object.assign({}, GRADE.menu, { ca: 0, stun: 0 });
  function tickPost(dt) { const t = target(), k = 1 - Math.pow(0.02, dt), kf = 1 - Math.pow(0.0005, dt); // Farbwerte gleiten, Treffer schlagen sofort durch
    for (const n of ['sat', 'con', 'warm', 'film', 'grain']) cur[n] = lerp(cur[n], t[n], k);
    cur.ca = lerp(cur.ca, t.ca, kf); cur.stun = lerp(cur.stun, t.stun, k);
    const q = E.post; q.sat = cur.sat; q.con = cur.con; q.warm = cur.warm; q.film = cur.film; q.grain = cur.grain; q.ca = cur.ca; q.stun = cur.stun; }

  // ---------- Kräftigere Explosionen: Druckwelle, Funken, Staubring, Nachglühen ----------
  if (typeof G.explode === 'function' && !G._gfxExp) { G._gfxExp = 1; const ex0 = G.explode;
    G.explode = function (x, y, z, r, dmg, team) { const res = ex0.apply(this, arguments);
      try { if (fxLevel && G.parts && G.parts.length < 380) { const n = fxLevel === 2 ? 1 : 0.5, hot = [1, 0.85, 0.4], smoke = [0.18, 0.16, 0.15], dust = [0.5, 0.44, 0.34];
          for (let i = 0; i < 18 * n; i++) { const a = rnd() * 6.2832, sp = 7 + rnd() * 10; G.parts.push({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 4 + rnd() * 9, vz: Math.sin(a) * sp, l: 0.5 + rnd() * 0.5, m: 1, s: 0.06 + rnd() * 0.07, c: hot, em: 1, g: 14 }); } // Funkenregen
          for (let i = 0; i < 16 * n; i++) { const a = i / (16 * n) * 6.2832 + rnd() * 0.3, sp = 9 + rnd() * 3; G.parts.push({ x, y: y + 0.25, z, vx: Math.cos(a) * sp, vy: 0.6 + rnd() * 0.8, vz: Math.sin(a) * sp, l: 0.7 + rnd() * 0.3, m: 1, s: 0.35 + rnd() * 0.25, c: dust, em: 0, g: 0.5 }); } // Staubring der Druckwelle
          for (let i = 0; i < 9 * n; i++) G.parts.push({ x: x + (rnd() - 0.5) * 1.2, y: y + 0.6, z: z + (rnd() - 0.5) * 1.2, vx: (rnd() - 0.5) * 2, vy: 2 + rnd() * 3, vz: (rnd() - 0.5) * 2, l: 2.4 + rnd() * 2.2, m: 4.6, s: 0.5 + rnd() * 0.5, c: smoke, em: 0, g: -1.2 }); // Rauchsäule steigt auf
        }
        const P = G.p; if (P && fxLevel) { const d = Math.hypot(x - P.x, z - P.z); if (d < 26) E.env.flash = Math.max(E.env.flash || 0, 0.7 * (1 - d / 26)); } } catch (e) { /* Effekt ist nur Zierde */ }
      return res; }; }

  // ---------- Wetter- und Stimmungsebene über dem 3D-Bild ----------
  const cv = document.createElement('canvas'); cv.id = 'wx'; cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none';
  const gl = document.getElementById('gl'); if (gl && gl.parentNode) gl.parentNode.insertBefore(cv, gl.nextSibling); else document.body.appendChild(cv);
  const cx = cv.getContext('2d'); let W = 0, H = 0, kind = '', lastYaw = 0, lastPitch = 0, drops = [], fl = [], clock = 0;
  const N = { rain: 150, snow: 130, dust: 70, leaf: 26, ember: 48 };
  function resize() { const w = window.innerWidth || 800, h = window.innerHeight || 450; if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; } }
  function mk(k, first) { const o = { x: rnd() * W, y: first ? rnd() * H : -20 - rnd() * 60, z: 0.25 + rnd() * 0.75, p: rnd() * 6.28, v: 0, r: 0 };
    if (k === 'rain') { o.v = 900 + rnd() * 700; o.r = 14 + rnd() * 22; }
    else if (k === 'snow') { o.v = 40 + rnd() * 60; o.r = 1.2 + rnd() * 2.6; }
    else if (k === 'dust') { o.x = first ? rnd() * W : -30; o.y = rnd() * H; o.v = 140 + rnd() * 260; o.r = 18 + rnd() * 50; }
    else if (k === 'leaf') { o.v = 55 + rnd() * 40; o.r = 3 + rnd() * 3; o.c = rnd() < 0.5 ? '200,110,30' : rnd() < 0.5 ? '170,150,40' : '150,60,25'; }
    else if (k === 'ember') { o.y = first ? rnd() * H : H + 10; o.v = 30 + rnd() * 70; o.r = 1 + rnd() * 2.2; } return o; }
  function setKind(k) { if (k === kind) return; kind = k; drops = []; fl = []; const n = Math.round((N[k] || 0) * (fxLevel === 1 ? 0.5 : 1) * (E.fast ? 0.5 : 1)); for (let i = 0; i < n; i++) drops.push(mk(k, true)); }
  function wxKind() { if (!fxLevel) return ''; const s = O.screen; if (s === 'hud' && G.run && G.m) { if (G.paused) return kind; const wx = G.m.wx; if (wx && N[wx]) return wx; if (G.over === 0 && G.p && G.p.hp < 25) return ''; return ''; }
    if (s === 'title') return 'ember'; return ''; }
  function drawWx(dt) { resize(); cx.clearRect(0, 0, W, H); if (!kind) return; const P = G.p, yaw = P ? P.yaw : 0, pit = P ? P.pitch : 0;
    let dyaw = 0, dpit = 0; if (kind !== 'ember' && P) { dyaw = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw)); dpit = pit - lastPitch; } lastYaw = yaw; lastPitch = pit;
    const sx = -dyaw * W * 0.85, sy = dpit * H * 1.1, windX = kind === 'rain' ? 0.22 : kind === 'snow' ? 0.35 : 0;
    cx.lineCap = 'round';
    for (let i = 0; i < drops.length; i++) { const o = drops[i]; clock += 0; o.p += dt * (kind === 'snow' ? 1.2 : 2);
      if (kind === 'rain') { o.y += o.v * o.z * dt + sy; o.x += (o.v * windX * o.z * dt) + sx; if (o.y > H + 30 || o.x > W + 40 || o.x < -40) { if (o.y > H + 30) { if (rnd() < 0.16 && fl.length < 14) fl.push({ x: o.x, y: H * (0.8 + rnd() * 0.2), t: 0 }); } drops[i] = mk('rain', false); drops[i].x = rnd() * (W + 80) - 40; continue; }
        cx.strokeStyle = 'rgba(200,215,235,' + (0.12 + 0.22 * o.z).toFixed(3) + ')'; cx.lineWidth = 0.7 + o.z * 0.9; cx.beginPath(); cx.moveTo(o.x, o.y); cx.lineTo(o.x - o.r * windX * o.z * 1.5, o.y - o.r * o.z * 1.6); cx.stroke(); }
      else if (kind === 'snow') { o.y += o.v * o.z * dt + sy; o.x += Math.sin(o.p) * 18 * o.z * dt + 30 * windX * o.z * dt + sx; if (o.y > H + 10) { drops[i] = mk('snow', false); continue; } if (o.x > W + 10) o.x = -10; else if (o.x < -10) o.x = W + 10;
        cx.fillStyle = 'rgba(245,248,255,' + (0.32 + 0.5 * o.z).toFixed(3) + ')'; cx.beginPath(); cx.arc(o.x, o.y, o.r * (0.5 + o.z), 0, 6.2832); cx.fill(); }
      else if (kind === 'dust') { o.x += o.v * o.z * dt + sx; o.y += Math.sin(o.p) * 8 * dt + sy; if (o.x > W + 60) { drops[i] = mk('dust', false); continue; } cx.strokeStyle = 'rgba(176,146,98,' + (0.05 + 0.1 * o.z).toFixed(3) + ')'; cx.lineWidth = 1 + o.z * 2; cx.beginPath(); cx.moveTo(o.x, o.y); cx.lineTo(o.x - o.r * o.z * 1.6, o.y + Math.sin(o.p) * 2); cx.stroke(); }
      else if (kind === 'leaf') { o.y += o.v * o.z * dt + sy; o.x += Math.sin(o.p * 0.7) * 40 * o.z * dt + 26 * o.z * dt + sx; if (o.y > H + 12) { drops[i] = mk('leaf', false); continue; } if (o.x > W + 12) o.x = -12; else if (o.x < -12) o.x = W + 12;
        cx.save(); cx.translate(o.x, o.y); cx.rotate(o.p * 1.3); cx.fillStyle = 'rgba(' + o.c + ',' + (0.4 + 0.45 * o.z).toFixed(2) + ')'; cx.fillRect(-o.r, -o.r * 0.55, o.r * 2, o.r * 1.1); cx.restore(); }
      else if (kind === 'ember') { o.y -= o.v * o.z * dt; o.x += Math.sin(o.p) * 22 * dt; if (o.y < -10) { drops[i] = mk('ember', false); continue; } const a = (0.25 + 0.6 * o.z) * (0.6 + 0.4 * Math.sin(o.p * 3));
        cx.fillStyle = 'rgba(255,' + (140 + (o.z * 90 | 0)) + ',40,' + a.toFixed(2) + ')'; cx.beginPath(); cx.arc(o.x, o.y, o.r * o.z + 0.4, 0, 6.2832); cx.fill(); } }
    // Regentropfen auf der Linse: kurze helle Ringe, die verblassen
    if (kind === 'rain') for (let i = fl.length - 1; i >= 0; i--) { const f = fl[i]; f.t += dt; if (f.t > 0.7) { fl.splice(i, 1); continue; } const a = (1 - f.t / 0.7) * 0.28; cx.strokeStyle = 'rgba(210,225,245,' + a.toFixed(3) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.ellipse(f.x, f.y, 3 + f.t * 16, 1.2 + f.t * 4, 0, 0, 6.2832); cx.stroke(); } }
  let last = performance.now();
  function frame(ts) { requestAnimationFrame(frame); const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    try { tickPost(dt); const k = wxKind(); if (k !== kind && !(G.paused && k === kind)) setKind(k); const want = !!kind; if (want !== (cv.style.display !== 'none')) cv.style.display = want ? 'block' : 'none'; if (want && !(G.paused && O.screen === 'hud')) drawWx(dt);
      document.body.classList.toggle('lowhp', !!(G.run && O.screen === 'hud' && G.p && !G.p.dead && G.p.hp / (G.p.max || 100) < 0.3)); } catch (e) { if (!frame.err) { frame.err = 1; console.error('[gfx152]', e); } } }
  requestAnimationFrame(frame);
  O.gfx = { get level() { return fxLevel; }, setLevel(v) { fxLevel = clamp(v | 0, 0, 2); }, cur, GRADE, kind: () => kind };
})();
