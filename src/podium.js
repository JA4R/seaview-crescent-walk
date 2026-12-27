// SPDX-License-Identifier: MIT
// Clubhouse podium: shops, glazed corner under the folded roof, pebble-clad tennis block, brick
// lattice wing along the driveway, pool deck and pergola. Outline from OSM; everything vertical read off the photos.
import * as THREE from 'three';
import { LAYOUT } from './layout.js';
import { Kit, ccw, inset, edge, offsetLine, rng, lerp } from './util.js';
import { paint } from './textures.js';

const TILE = 0xe3dccb, WHITE = 0xeeece5;
// OSM outline, turned counter-clockwise and rotated so that it starts at the west tip; edge numbers below rely on this order.
const ringCCW = ccw(LAYOUT.podium.pts), west = ringCCW.reduce((b, p, i) => (p[0] < ringCCW[b][0] ? i : b), 0);
export const RING = [...ringCCW.slice(west), ...ringCCW.slice(0, west)];
export const DECK = 10;

const sign = (text, sub, bg = '#1579c4', fg = '#fff') => paint(1024, 192, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, w, h * .45); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 76px "Noto Sans HK","PingFang HK","Microsoft JhengHei",Arial,sans-serif'; g.fillText(text, w / 2, h * .42); g.font = '30px Arial,sans-serif'; g.fillText(sub, w / 2, h * .80); });
const mural = seed => paint(1024, 512, (g, w, h) => { const r = rng(seed), q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#4fa3bd'); q.addColorStop(.6, '#2a7f9b'); q.addColorStop(1, '#124d6b'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) { g.fillStyle = ['#2f8f86', '#1f6f86', '#3aa39b', '#17597a', '#0f4663'][i]; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (.42 + i * .11) + Math.sin(x * .008 * (1 + i * .4) + r() * .15 + i * 2) * 28); g.lineTo(w, h); g.fill(); }
  for (let i = 0; i < 26; i++) { g.fillStyle = r.pick(['#e8744f', '#efc35c', '#d9f0ee', '#7bc5b5']); g.globalAlpha = .75; g.beginPath(); g.ellipse(r() * w, h * r.range(.45, .95), r.range(6, 26), r.range(4, 12), r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1; for (let i = 0; i < 7; i++) { g.fillStyle = '#f1efe9'; g.fillRect(r() * w * .95, h * r.range(.28, .5), 46, 62); } });
const shopWin = seed => paint(1024, 512, (g, w, h) => { const r = rng(seed); g.fillStyle = '#2a2621'; g.fillRect(0, 0, w, h); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#c99a5e'); q.addColorStop(.35, '#6a4e33'); q.addColorStop(1, '#231d18'); g.fillStyle = q; g.fillRect(12, 12, w - 24, h - 24);
  for (let i = 0; i < 46; i++) { g.fillStyle = `hsl(${r.range(10, 60)},${r.range(15, 45)}%,${r.range(12, 48)}%)`; const x = r() * w, b = r.range(30, 120); g.fillRect(x, h - 60 - b * r.range(.4, 1.8), r.range(20, 80), b); }
  for (let i = 0; i < 9; i++) { g.fillStyle = '#ffe3b0'; g.beginPath(); g.arc(r() * w, r.range(40, 130), r.range(5, 11), 0, 7); g.fill(); } });

/** Place a textured panel on an outward-facing wall segment. */
function panel(scene, mat, a, b, y0, y1, out = .03) {
  const e = edge(a, b), m = new THREE.Mesh(new THREE.PlaneGeometry(e.L, y1 - y0), mat); m.position.set((a[0] + b[0]) / 2 + e.o[0] * out, (y0 + y1) / 2, -((a[1] + b[1]) / 2 + e.o[1] * out)); m.rotation.y = e.ang; m.receiveShadow = true; scene.add(m); return m;
}

export function buildPodium(scene, M, colliders) {
  const shops = [], k = new Kit(), P = RING, n = P.length, body = inset(P, [7, 3, 7, 0, 0, 0, 0, 0, 0, 3, 3.4]), E = i => edge(P[i], P[(i + 1) % n]);
  const on = (i, s, o = 0, src = P) => { const a = src[i], e = edge(a, src[(i + 1) % n]); return [a[0] + e.d[0] * s + e.o[0] * o, a[1] + e.d[1] * s + e.o[1] * o]; };
  const Lb = i => edge(body[i], body[(i + 1) % n]).L;
  // --- main volume and deck
  k.panel.prism(body, 0, DECK, TILE, { top: false }); k.paving.flat(body, DECK, 0xd8d2c6);
  body.forEach((a, i) => { if (i !== 9 && i !== 10) { const b = body[(i + 1) % n], e = edge(a, b); k.panel.box((a[0] + b[0]) / 2 - e.o[0] * .15, (a[1] + b[1]) / 2 - e.o[1] * .15, DECK, e.L, .3, 1.1, e.ang, WHITE); } });
  colliders.push({ poly: body });
  // --- south wings: garage level below, red-brick lattice above (photos 2, 4, 6)
  for (const i of [0, 1, 2]) {
    const j = i + 1, q = [P[i], P[j], body[j], body[i]], e = E(i); colliders.push({ poly: q });
    k.panel.prism(q, 0, 3.5, 0xcfc8b8, { top: false }); k.concrete.prism(q, 3.5, 3.9, WHITE); k.dark.prism(inset(q, .55), 3.9, 6.9, 0x2a2521, { top: false }); k.concrete.prism(inset(q, -.5), 6.9, 7.25, 0x6f706e, { bottom: true }); k.concrete.flat(inset(q, .3), 7.27, 0xa3a297);
    if (i === 1) { k.lattice.wall(on(i, .2, .1), on(i, e.L - .2, .1), 3.9, 6.9, 0xffffff); continue; }
    const step = 7.2, N = Math.floor(e.L / step), pad = (e.L - N * step) / 2;
    for (let b = 0; b < N; b++) { const s = pad + b * step; k.lattice.box(...on(i, s + step / 2, -.05), 3.95, step - 1.1, .3, 2.9, e.ang, 0xffffff); k.concrete.box(...on(i, s, -.15), 0, .5, .5, 6.9, e.ang, WHITE); }
    const gates = i === 2 ? [[14, 9], [34, 5]] : [[12, 6], [40, 6], [58, 6]];                    // garage and service openings
    for (const [s, w] of gates) { k.dark.wall(on(i, s, .03), on(i, s + w, .03), 0, 3.1, 0x0d0d0e); for (const x of [s, s + w]) k.concrete.box(...on(i, x, .1), 0, .4, .4, 3.4, e.ang, WHITE); k.paint.box(...on(i, s + w / 2, .15), 3.1, w + .4, .3, .4, e.ang, 0xd9d7cf); k.paint.box(...on(i, s + w / 2, .32), 2.95, w, .04, .18, e.ang, 0xe2b63a); }
  }
  // --- tennis block: pebble cladding over a shop row (photo 1, left; plus the Wai Tung Road side)
  const rows = [['KITCHEN & BAR', 'Lunch  Dinner  Terrace', '#23211f'], ['THE CORNER CAFE', 'Coffee  All-day breakfast', '#3a2a20'], ['NOODLE HOUSE', 'Dine in  Take away', '#7a1f1a'], ['GROCERY', 'Fresh  Frozen  Household', '#1d5a3a'], ['PROPERTY OFFICE', 'Sales  Leasing', '#24406e']];
  let sh = 0;
  for (const i of [6, 7]) { const e = E(i); k.pebble.wall(on(i, 0, .25), on(i, e.L, .25), 4.0, 12.2, 0xffffff); k.concrete.box(...on(i, e.L / 2, .1), 12.2, e.L + .5, .6, .3, e.ang, 0xb7b0a2);
    for (const s of [0, e.L]) k.pebble.box(...on(i, s, 0), 4, .5, .5, 8.2, e.ang, 0xffffff); k.concrete.box(...on(i, e.L / 2, .8), 3.55, e.L + 1, 2.1, .3, e.ang, WHITE);
    const N = Math.round(e.L / 8), w = e.L / N;
    for (let b = 0; b < N; b++, sh++) { const s = b * w; panel(scene, M.mural(shopWin(40 + sh)), on(i, s + .5), on(i, s + w - .5), .25, 2.75, .06); shops.push([on(i, s + .5), on(i, s + w - .5)]); panel(scene, M.shopSign(sign(...rows[sh % rows.length])), on(i, s + .5), on(i, s + w - .5), 2.75, 3.5, .3);
      k.dark.box(...on(i, s + w / 2, .05), 2.72, w - 1, .5, .06, e.ang, 0x222222); for (let x = 0; x <= 4; x++) k.metal.box(...on(i, s + .5 + (w - 1) * x / 4, .08), .2, .07, .08, 2.55, e.ang, 0x6d6f70); k.panel.box(...on(i, s, .1), 0, .8, .5, 3.6, e.ang, TILE); } }
  k.concrete.flat([on(7, 0, 0), on(7, E(7).L, 0), [35, 52], [70, 57]], 12.2, WHITE);
  // --- north side: balcony slab, glazed first floor, shops with blue signs (photo 1, centre)
  const strip = i => [P[i], P[(i + 1) % n], body[(i + 1) % n], body[i]];
  for (const i of [9, 10]) {
    const e = E(i), L = Lb(i), far = i === 10 ? 58 : e.L; const W = (s) => on(i, i === 10 ? s : s, 0);
    const slab = i === 10 ? [on(10, 0), on(10, far), on(10, far, -3.4), body[10]] : strip(9);
    k.paint.prism(slab, 3.75, 4.35, WHITE, { bottom: true });
    const rl = [on(i, 0, -.12), on(i, far, -.12)]; k.rail.wall(...rl, 4.42, 5.4); const re = edge(...rl); k.metal.box((rl[0][0] + rl[1][0]) / 2, (rl[0][1] + rl[1][1]) / 2, 5.4, re.L, .07, .06, re.ang, 0xc9ccca); for (let s = 0; s < re.L; s += 1.5) k.metal.box(rl[0][0] + re.d[0] * s, rl[0][1] + re.d[1] * s, 4.35, .05, .05, 1.05, re.ang, 0xb8bcba);
    // square stone columns, ground to roof
    for (let s = i === 10 ? 1.2 : 1.4; s < far; s += i === 10 ? 8 : 8.6) { const c = on(i, s, -.75); k.panel.box(...c, 0, .95, .95, 9.7, e.ang, 0xe8dfcc); colliders.push({ c, r: .7 }); }
    // glazing: transparent sheet, mullions, and a shallow lit room behind so it reads as glass and not as a mirror
    const g0 = i === 10 ? 0 : 0, g1 = i === 10 ? 40 : L, a = on(i, g0, .10, body), b = on(i, g1, .10, body), ge = edge(a, b); k.glass.wall(on(i, g0, .9, body), on(i, g1, .9, body), 4.35, 9.4);
    k.dark.wall(a, b, 4.35, 9.4, 0xc4aa7e); for (let s = 0; s <= ge.L; s += 1.6) k.metal.box(a[0] + ge.d[0] * s + ge.o[0] * .8, a[1] + ge.d[1] * s + ge.o[1] * .8, 4.35, .06, .12, 5.05, ge.ang, 0x8c9490);
    for (const [y, o] of [[8.9, .1], [8.2, .12], [7.4, .1]]) for (let s = .8; s < ge.L - 5; s += 6.2) k.glow.wall([a[0] + ge.d[0] * s + ge.o[0] * o, a[1] + ge.d[1] * s + ge.o[1] * o], [a[0] + ge.d[0] * (s + 5) + ge.o[0] * o, a[1] + ge.d[1] * (s + 5) + ge.o[1] * o], y, y + .10, 0xffcf85);
    // shop fronts under the balcony
    const N = i === 10 ? 7 : 2, w = Math.min(L, far) / N; for (let b2 = 0; b2 < N; b2++) { const s0 = b2 * w + .25, s1 = (b2 + 1) * w - .25; if (s1 > L) break;
      const blue = i === 9 || b2 < 2; panel(scene, M.mural(blue ? mural(70 + b2 + i) : shopWin(90 + b2)), on(i, s0, 0, body), on(i, s1, 0, body), .2, 2.7, .10); shops.push([on(i, s0, 0, body), on(i, s1, 0, body)]); panel(scene, M.shopSign(blue ? sign('海濱學習中心', 'LEARNING CENTRE') : sign('CLUBHOUSE', 'Residents only', '#d9d2c2', '#4a4438')), on(i, s0, 0, body), on(i, s1, 0, body), 2.7, 3.7, .35);
      for (let x = 0; x <= 3; x++) k.metal.box(...on(i, lerp(s0, s1, x / 3), .14, body), .1, .06, .06, 2.6, e.ang, 0xb9bdbb); k.dark.box(...on(i, (s0 + s1) / 2, .2, body), 2.68, s1 - s0, .4, .06, e.ang, 0x1d5f96); }
  }
  // folded roof: white plate rising to a point over the corner, with light slots in the soffit
  const tip = [...on(10, -1.6, 2.6), 13.4], R = [[...on(9, 1.2, 2.2), 10.1], tip, [...on(10, 30, 2.4), 10.1], [...on(10, 30, -6), 10.1], [...on(9, 1.2, -9), 10.1]], th = .55, dn = R.map(p => [p[0], p[1], p[2] - th]), mid = [...on(10, 7, -5.5), 10.6], md = [mid[0], mid[1], mid[2] - th];
  for (let i = 0; i < R.length; i++) { const j = (i + 1) % R.length; k.paint.quad(R[i], R[j], mid, mid, [0, 0, 1, 0, 1, 1, 0, 1], WHITE); k.paint.quad(dn[j], dn[i], md, md, [0, 0, 1, 0, 1, 1, 0, 1], 0xf4f2ec); k.paint.quad(dn[i], dn[j], R[j], R[i], null, WHITE); }
  const lerpP = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  for (const [p, q] of [[dn[1], dn[2]], [dn[0], dn[1]]]) for (let t = .10; t < .92; t += p === dn[1] ? .058 : .1) { const o = lerpP(p, q, t), a = lerpP(o, md, .16), b = lerpP(o, md, .34); k.glow.quad([a[0] - .07, a[1], a[2] - .03], [a[0] + .07, a[1], a[2] - .03], [b[0] + .07, b[1], b[2] - .03], [b[0] - .07, b[1], b[2] - .03], null, 0xfff1d6).quad([b[0] - .07, b[1], b[2] - .03], [b[0] + .07, b[1], b[2] - .03], [a[0] + .07, a[1], a[2] - .03], [a[0] - .07, a[1], a[2] - .03], null, 0xfff1d6); }
  k.paint.prism([on(10, 30, 1), on(10, 58, 1), on(10, 58, -4), on(10, 30, -4)], 9.6, 10.1, WHITE, { bottom: true });
  // tall white pergola frame over the deck (photos 1, 4 and 5)
  for (let s = 30; s < 84; s += 9) { const a = on(10, s, -2.2), b = on(10, s, -7.5); k.paint.box(...a, DECK, .5, .5, 4.6, E(10).ang, WHITE); if (s < 60) { k.paint.box(...b, DECK, .5, .5, 4.6, E(10).ang, WHITE); k.paint.beam([...a, 14.4], [...b, 14.4], .45, .5, WHITE); } }
  k.paint.beam([...on(10, 29, -2.2), 14.6], [...on(10, 85, -2.2), 14.6], .55, .6, WHITE); k.paint.beam([...on(10, 29, -7.5), 14.6], [...on(10, 58, -7.5), 14.6], .55, .6, WHITE);
  // pool, blue canopy, tennis court
  const pool = inset(LAYOUT.pool.pts.slice().reverse(), 2.2); k.pool.flat(pool, DECK + .12, 0xffffff); const pr = [...pool, pool[0]]; k.paint.kerb(pr, .5, DECK, DECK + .2, 0xf0ede4);
  const cv = [on(0, 24, -11), on(0, 66, -11)]; const ce = edge(...cv), cc = [(cv[0][0] + cv[1][0]) / 2, (cv[0][1] + cv[1][1]) / 2]; k.paint.box(...cc, DECK + 3.2, ce.L, 6.5, .35, ce.ang, 0x6cc4ea); for (let s = 2; s < ce.L; s += 6) for (const o of [-2.4, 2.4]) k.paint.box(cv[0][0] + ce.d[0] * s + ce.o[0] * o, cv[0][1] + ce.d[1] * s + ce.o[1] * o, DECK, .3, .3, 3.2, ce.ang, WHITE);
  const T = LAYOUT.tennis.pts, tc = [(T[0][0] + T[2][0]) / 2, (T[0][1] + T[2][1]) / 2], ta = edge(T[0], T[1]).ang, ax = [-Math.sin(ta), Math.cos(ta)], bx = [Math.cos(ta), Math.sin(ta)]; k.asphalt.box(...tc, DECK, 32, 33, .1, ta, 0xb8e6bf);
  for (const o of [-8, 8]) { const c = [tc[0] + bx[0] * o, tc[1] + bx[1] * o]; k.asphalt.box(...c, DECK + .1, 10.97, 23.77, .02, ta, 0xffc4a8); for (const s of [-5.48, -4.1, 4.1, 5.48]) k.line.box(c[0] + bx[0] * s, c[1] + bx[1] * s, DECK + .12, .06, 23.77, .01, ta, 0xffffff); for (const s of [-11.88, -6.4, 0, 6.4, 11.88]) k.line.box(c[0] + ax[0] * s, c[1] + ax[1] * s, DECK + .12, 10.97, .06, .01, ta, 0xffffff); k.rail.box(...c, DECK + .1, 12, .03, 1, ta, 0x335544); }
  const F = [[-16, -16.5], [16, -16.5], [16, 16.5], [-16, 16.5]].map(([a, b]) => [tc[0] + bx[0] * a + ax[0] * b, tc[1] + bx[1] * a + ax[1] * b]); F.forEach((a, i) => { const b = F[(i + 1) % 4], e = edge(a, b); k.rail.wall(a, b, DECK + 1, DECK + 4.4, 0x2f6a50); for (let s = 0; s < e.L; s += 3.2) k.metal.box(a[0] + e.d[0] * s, a[1] + e.d[1] * s, DECK, .08, .08, 4.5, e.ang, 0x2f5a46); k.metal.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, DECK + 4.4, e.L, .07, .07, e.ang, 0x2f5a46); });
  k.addTo(scene, M, { glass: { cast: false }, rail: { cast: false }, glow: { cast: false }, line: { cast: false }, pool: { cast: false } });
  return { planters: body, on, shops };
}
