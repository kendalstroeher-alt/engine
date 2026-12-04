// Klangtest ohne Lautsprecher: rendert jedes Geräusch in einen OfflineAudioContext und prüft Pegel (nicht stumm, nicht NaN, nicht übersteuert).
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await (await br.newContext()).newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await pg.goto('file://' + path.resolve(process.argv[2])); await pg.waitForTimeout(1000);
  const res = await pg.evaluate(async () => { const O = window.__okt, A = O.A, G = O.G; const SR = 44100, kinds = ['shot', 'mg', 'boom', 'bolt', 'click', 'whiz', 'incoming', 'crack', 'hit', 'hurt', 'stab', 'cap', 'rak', 'ura', 'pfiff', 'ricochet', 'casing', 'crate', 'bandage', 'radio', 'warn', 'thunder', 'heart', 'breath', 'tinnitus', 'step', 'explode'];
    const per = 4, off = new OfflineAudioContext(2, SR * per * kinds.length, SR); A.init(off); A.vol = 0.8; kinds.forEach((k, i) => { off.suspend(i * per + 0.001).then(() => { try { if (k === 'step') { A.step(true, 1); } else if (k === 'explode') { O.go(2, 'a'); G.explode(G.p.x + 5, 0, G.p.z + 4, 6, 0, 1); } else A.sfx(k, 1); } catch (e) { window.__aerr = (window.__aerr || '') + k + ':' + e.message + ' '; } off.resume(); }); });
    const buf = await off.startRendering(); const L = buf.getChannelData(0), R = buf.getChannelData(1), out = {};
    kinds.forEach((k, i) => { let pk = 0, ss = 0, bad = 0; const a = Math.floor(i * per * SR), b = Math.floor((i + 1) * per * SR); for (let n = a; n < b; n++) { const v = Math.abs(L[n]) + Math.abs(R[n]); if (!isFinite(v)) bad++; if (v > pk) pk = v; ss += (L[n] * L[n] + R[n] * R[n]); } out[k] = { peak: +(pk / 2).toFixed(3), rms: +Math.sqrt(ss / (2 * (b - a))).toFixed(4), bad }; });
    return { out, err: window.__aerr || '' }; });
  const quiet = Object.entries(res.out).filter(([k, v]) => v.rms < 0.0005 || v.bad).map(([k]) => k);
  console.log(JSON.stringify(res.out)); console.log('stumm/fehlerhaft:', quiet.join(',') || '-', '| Fehler:', res.err || '-', '|', errs.join(' ; ') || 'keine Konsolenfehler'); await br.close(); })();
