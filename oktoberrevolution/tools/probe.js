// Hilfswerkzeug: führt JS im geladenen Spiel aus und gibt das Ergebnis aus.  node tools/probe.js <html> "<js-ausdruck>"
const { chromium } = require('playwright'); const path = require('path');
(async () => { const [html, expr] = process.argv.slice(2);
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await br.newPage(); await pg.goto('file://' + path.resolve(html)); await pg.waitForTimeout(1200);
  console.log(JSON.stringify(await pg.evaluate(expr), null, 1)); await br.close(); })();
