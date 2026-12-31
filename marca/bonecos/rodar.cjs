(async () => {
const { chromium } = require('playwright');
const fs = require('node:fs');
const nomes = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 1000 } });
p.on('console', (m) => console.log('console:', m.text()));
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://127.0.0.1:8765/index.html');
await p.waitForFunction(() => window.pronto, null, { timeout: 60000 });
const out = {};
for (const n of nomes) {
  const r = await p.evaluate((n) => window.renderMascote(n), n);
  fs.writeFileSync(`/tmp/render/out/${n}.png`, Buffer.from(r.corpo.split(',')[1], 'base64'));
  fs.writeFileSync(`/tmp/render/out/${n}-pe.png`, Buffer.from(r.pe.split(',')[1], 'base64'));
  out[n] = r.olhos; console.log(n, JSON.stringify(r.olhos));
}
fs.writeFileSync('/tmp/render/out/olhos.json', JSON.stringify(out, null, 1));
await b.close();
})();
