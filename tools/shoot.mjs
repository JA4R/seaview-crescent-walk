// SPDX-License-Identifier: MIT
// Headless stills for checking the scene:  node tools/shoot.mjs out/ avenue:afternoon gate:morning ...
// Extra per-shot options:  view:time:mode   or   @east,north,height,bearing,pitch,fov:time
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url); const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), [out, ...shots] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f.endsWith('/') ? f + 'index.html' : f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/html' }); r.end(d); }); }).listen(0);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +(process.env.W || 1200), height: +(process.env.H || 800) } }); p.setDefaultTimeout(0);
p.on('console', m => { if (m.type() !== 'log' && !/GPU stall|GL Driver/.test(m.text())) console.log('[' + m.type() + ']', m.text().slice(0, 900)); }); p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.route('https://cdn.jsdelivr.net/npm/three@*/**', r => { const u = r.request().url().replace(/.*three@[^/]+\//, ''); r.fulfill({ path: path.join(root, 'node_modules/three', u), contentType: 'text/javascript' }); }); await p.route(/fonts\.g/, r => r.abort());
await p.addInitScript(q => { window.__TEST = { quality: q }; }, process.env.Q || 'medium');
let t = Date.now(); await p.goto(`http://localhost:${srv.address().port}/index.html`); await p.waitForFunction(() => window.__ready || window.__error); const err = await p.evaluate(() => window.__error); if (err) { console.log(err); process.exit(1); } console.log('built in', Date.now() - t, 'ms');
await p.addStyleTag({ content: '#panel,#menu{display:none}' });
for (const s of shots) { t = Date.now(); const [v, time = 'afternoon', mode = '0'] = s.split(':');
  const info = await p.evaluate(([v, time, mode]) => { const S = window.__sv; S.setTime(time); if (v[0] === '@') { const a = v.slice(1).split(',').map(Number); S.player.place(a[0], a[1], a[2] || null, a[3], a[4], true); S.fov(a[5] || 60); } else S.setView(v); S.setMode(+mode); S.frame(4); const i = S.renderer.info; window.__png = document.getElementById('view').toDataURL('image/jpeg', .92); return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, plants: S.plants }; }, [v, time, mode]);
  fs.writeFileSync(path.join(out, s.replace(/[:@,]/g, '_') + '.jpg'), Buffer.from((await p.evaluate(() => window.__png)).split(',')[1], 'base64')); console.log(s, Date.now() - t, 'ms', JSON.stringify(info)); }
await b.close(); srv.close();
