// Definitive Edition: Abspann (nur auf Knopfdruck, keine Spielwerte betroffen)
(() => {
  const btn = document.getElementById('bCred'); if (!btn) return;
  const css = document.createElement('style');
  css.textContent = '#credits{position:fixed;inset:0;z-index:9999;background:radial-gradient(ellipse at 50% 30%,#4a0a08,#0d0807 70%);color:#f2c230;display:none;overflow:hidden;text-align:center;font-family:inherit}#credits.on{display:block}#credits .roll{position:absolute;left:0;right:0;top:100%;padding:0 8%;animation:credroll 70s linear forwards}#credits h1{font-size:34px;letter-spacing:.14em;margin:0 0 6px}#credits h2{font-size:20px;letter-spacing:.2em;color:#e8dcc0;margin:34px 0 8px}#credits p{font-size:16px;line-height:1.5;color:#e8dcc0;margin:4px 0}#credits .st{font-size:46px;margin:12px 0}#credits button{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(10px,env(safe-area-inset-top));z-index:2}@keyframes credroll{to{transform:translateY(-100%) translateY(-100vh)}}';
  document.head.appendChild(css);
  const c = document.createElement('div'); c.id = 'credits'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Abspann');
  c.innerHTML = '<button id="credX" type="button">ZURÜCK</button><div class="roll"><div class="st">★</div><h1>OKTOBERREVOLUTION</h1><p>DEFINITIVE EDITION</p><h2>DIE FELDZÜGE</h2><p>Revolution und Bürgerkrieg 1917–1920</p><p>Der Große Vaterländische Krieg 1941–1945</p><p>Deutschland 1919–1923</p><p>Die Rote Ruhrarmee 1920</p><p>Kuba 1956–1959</p><p>Korea 1950–1953</p><p>Kurdistan 1923–1929</p><h2>DIE WELT</h2><p>Freie Welt mit Dörfern, Zug und Aufträgen</p><p>Strategiekarten Eroberung und Bürgerkrieg</p><h2>ENTWICKLUNG</h2><p>Idee, Wünsche und Spielleitung: du</p><p>Umsetzung: Claude</p><h2>DANKE FÜRS SPIELEN</h2><p>Alle Macht den Räten.</p><div class="st">★</div></div>';
  document.body.appendChild(c);
  const close = () => { c.classList.remove('on'); const r = c.querySelector('.roll'); r.style.animation = 'none'; };
  btn.onclick = () => { const r = c.querySelector('.roll'); r.style.animation = 'none'; void r.offsetWidth; r.style.animation = ''; c.classList.add('on'); try { window.__okt.A.sfx('click'); } catch (e) { console.warn('abspann-sfx', e); } };
  document.getElementById('credX').onclick = close;
  c.addEventListener('animationend', close);
})();
