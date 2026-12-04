#!/usr/bin/env node
// ELEMENTS – Mein Chemie-Tycoon: Ein-Datei-Build.
//
// Fügt src/index.template.html + src/*.css + src/*.js (nach Dateiname sortiert)
// zu EINER eigenständigen HTML-Datei zusammen (keine externen Abhängigkeiten).
// Schriften aus src/fonts/*.woff2 werden als data:-URI eingebettet
// (im CSS als url(fonts/NAME.woff2) referenzieren).
//
//   node build.mjs                 -> schreibt ./index.html
//   node build.mjs --out /pfad.html
//   node build.mjs --check         -> nur Syntaxprüfung, schreibt nichts
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const OUT = path.resolve(opt('--out', path.join(ROOT, 'index.html')));

function list(ext) {
  return fs.readdirSync(SRC).filter((f) => f.endsWith(ext) && !f.startsWith('_')).sort();
}

let failed = false;
const jsParts = [];
for (const f of list('.js')) {
  const code = fs.readFileSync(path.join(SRC, f), 'utf8');
  try { new vm.Script(code, { filename: f }); }
  catch (e) {
    failed = true;
    const where = e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e);
    console.error(`SYNTAX ERROR in src/${f}:\n${where}\n`);
  }
  jsParts.push(`\n/* ===================== ${f} ===================== */\n${code}\n`);
}
if (failed) { console.error('Build abgebrochen (Syntaxfehler).'); process.exit(1); }
if (flag('--check')) { console.log(`OK: ${jsParts.length} JS-Dateien syntaktisch gültig.`); process.exit(0); }

let css = '';
for (const f of list('.css')) {
  css += `\n/* ===================== ${f} ===================== */\n${fs.readFileSync(path.join(SRC, f), 'utf8')}\n`;
}
css = css.replace(/url\((['"]?)fonts\/([^'")]+)\1\)/g, (m, q, name) => {
  const p = path.join(SRC, 'fonts', name);
  if (!fs.existsSync(p)) { console.error(`WARN: Schrift fehlt: src/fonts/${name}`); return m; }
  const mime = name.endsWith('.woff2') ? 'font/woff2' : name.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
  return `url(data:${mime};base64,${fs.readFileSync(p).toString('base64')})`;
});

const js = jsParts.join('').replace(/<\/script/gi, '<\\/script');
let html = fs.readFileSync(path.join(SRC, 'index.template.html'), 'utf8');
if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) {
  console.error('index.template.html braucht die Platzhalter /*__CSS__*/ und /*__JS__*/'); process.exit(1);
}
html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log(`OK: ${path.relative(process.cwd(), OUT) || OUT} (${(html.length / 1024).toFixed(0)} KB, ${jsParts.length} JS-Dateien)`);
