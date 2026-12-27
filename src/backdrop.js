// SPDX-License-Identifier: MIT
// Everything you can see but not reach. Sizes and positions here are judged from photos 3-5, not surveyed.
import * as THREE from 'three';
import { LAYOUT as L } from './layout.js';
import { Kit, Batch, rng, ccw, lerp } from './util.js';
import { makeSea } from './sky.js';
import { COAST, WATER } from './ground.js';

export function buildBackdrop(scene, M) {
  const k = new Kit(), r = rng(9);
  // sea to the north; the plane is large, the detail is all in the shader
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(26000, 13000), makeSea()); sea.rotation.x = -Math.PI / 2; sea.position.set(0, WATER, -(COAST + 6500 + .6)); sea.name = 'sea'; scene.add(sea);
  // neighbours inside the OSM extract
  k.far.prism(L.hotelTower.pts, 0, 68, 0xd9d2c4); k.concrete.prism(L.hotelBase.pts, 0, 16, 0xcfc9bd); k.concrete.prism(L.mall.pts, 0, 17, 0xd5d3cd); k.far.prism(L.mall.pts.map(p => [lerp(39, p[0], 1.002), lerp(-153, p[1], 1.002)]), 5, 13, 0x9fb4b6, { top: false });
  // other estates (photo 5 right, photo 4 right)
  const slab = (e, n, w, d, h, a, c) => { const N = Math.max(1, Math.round(w / 13)), cs = Math.cos(a), s = Math.sin(a); for (let i = 0; i < N; i++) { const u = (i + .5) / N * w - w / 2, v = i % 2 ? 2 : -2; k.far.box(e + u * cs - v * s, n + u * s + v * cs, 0, w / N + .4, d, h * (1 - .03 * (i % 3)), a, c); } k.concrete.box(e, n, 0, w + 12, d + 14, 12, a, 0xc9c4ba); };
  slab(195, 62, 26, 22, 78, .2, 0xf0e8d8); slab(330, -20, 150, 20, 146, -.35, 0xd6dfd8); slab(300, -110, 130, 20, 140, -.35, 0xd6dfd8); slab(500, 60, 150, 20, 150, .1, 0xdfe0d6); slab(470, 130, 70, 24, 92, .05, 0xf1efe8); slab(690, 120, 160, 22, 150, .1, 0xead9c6); slab(900, 130, 180, 22, 145, .1, 0xe7d3bd);
  slab(-190, -230, 90, 18, 110, .5, 0xe2dccf); slab(-330, -260, 110, 18, 115, .4, 0xdcd8cd); slab(120, -330, 90, 18, 120, -.2, 0xe2ddd0); slab(-60, -400, 120, 18, 120, .1, 0xdadbd2);
  k.far.box(600, 165, 0, 70, 30, 55, .1, 0x77858a);
  // airport island: low, long, pale
  const ap = (e, n, w, d, h, c) => k.concrete.box(e, n, WATER - 1, w, d, h, .06, c); ap(-1700, 1150, 2600, 700, 6, 0xb3b0a4); ap(-1500, 1000, 700, 120, 26, 0xdfe2e2); ap(-900, 980, 260, 90, 34, 0xcfd5d6); ap(-600, 900, 120, 60, 38, 0xd9dcdb); ap(-2200, 1050, 500, 100, 22, 0xe3e4e2); ap(700, 1700, 1500, 300, 5, 0xb5b1a5); ap(900, 1650, 300, 60, 22, 0xd4d8d8);
  k.addTo(scene, M, { far: { cast: false }, concrete: { cast: false } });
  // hills: ridged noise heightfields; aerial perspective in post turns them blue
  const hills = (cx, cn, w, d, H, seed, peaks) => { const nx = 150, ny = 34, b = new Batch(), n2 = (x, y) => { let s = 0, a = .5; for (let o = 0; o < 5; o++) { s += a * (1 - Math.abs(Math.sin(x * (1.7 + o * .13) + seed + Math.sin(y * 1.9 + o * 2.1) * 1.3) * Math.cos(y * 1.3 + x * .6 + o))); x *= 1.9; y *= 1.9; a *= .5; } return s; };
    const P = (i, j) => { const u = i / nx, v = j / ny; let h = n2(u * 7, v * 3) * .5; for (const [pu, ph, pw] of peaks) h += ph * Math.exp(-(((u - pu) / pw) ** 2)); const env = Math.sin(Math.PI * Math.min(1, v * 1.05)) ** .8 * Math.min(1, u * 9, (1 - u) * 9); return [cx + (u - .5) * w, cn + (v - .5) * d, Math.max(-6, h * env * H - 4)]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) b.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), null, 0x4d6335); const m = b.mesh(M.hill, { cast: false, receive: false, name: 'hills' }); m.geometry.computeVertexNormals(); scene.add(m); };
  hills(0, -2600, 7600, 2900, 470, 2.1, [[.22, .8, .09], [.40, .6, .10], [.62, .55, .12], [.85, .4, .1]]);             // Lantau, behind the estate
  hills(-2600, 9500, 7000, 2400, 330, 5.3, [[.52, 1.1, .05], [.62, .5, .10], [.35, .3, .12]]);                       // across the water, one sharp peak (photos 3 and 4)
  hills(5200, 9000, 8000, 2600, 300, 8.7, [[.3, .5, .12], [.7, .6, .14]]);
}
