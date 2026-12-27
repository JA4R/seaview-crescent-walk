// SPDX-License-Identifier: MIT
// The four residential towers. Real footprints come from OSM; one storey is modelled in detail
// and instanced up the building, so ~50 floors of bay windows cost a handful of draw calls per tower.
import * as THREE from 'three';
import { LAYOUT } from './layout.js';
import { Batch, Kit, rng, ccw, centroid, edge, inside } from './util.js';

export const FLOOR = 2.75, BASE = 14, REFUGE = 21;      // storey height, underside of the flats, open refuge floor
const WHITE = 0xe9e6de, CREAM = 0xdcd8cc, GREY = 0x9b9c99, FRAME = 0xcfd6d3;

/** Dominant wall direction (length-weighted, modulo 90 degrees) gives each tower its own axes. */
export function axes(poly) {
  let x = 0, y = 0; poly.forEach((a, i) => { const e = edge(a, poly[(i + 1) % poly.length]); x += e.L * Math.cos(4 * e.ang); y += e.L * Math.sin(4 * e.ang); });
  const a0 = Math.atan2(y, x) / 4; let best = null;
  for (let k = 0; k < 4; k++) { const a = a0 + k * Math.PI / 2, v = [-Math.sin(a), Math.cos(a)], s = v[0] * .5 + v[1] * .86; if (!best || s > best.s) best = { s, ang: a, u: [Math.cos(a), Math.sin(a)], v }; }
  const c = centroid(poly), pr = poly.map(p => [(p[0] - c[0]) * best.u[0] + (p[1] - c[1]) * best.u[1], (p[0] - c[0]) * best.v[0] + (p[1] - c[1]) * best.v[1]]);
  const b = { u0: Math.min(...pr.map(p => p[0])), u1: Math.max(...pr.map(p => p[0])), v0: Math.min(...pr.map(p => p[1])), v1: Math.max(...pr.map(p => p[1])) };
  return { ...best, c, b, at: (u, v) => [c[0] + best.u[0] * u + best.v[0] * v, c[1] + best.u[1] * u + best.v[1] * v] };
}
/** A wall is "exposed" if nothing of the same tower stands within `reach` in front of it. The rest are light-well walls. */
function exposed(poly, e, mid, reach = 6) { for (let t = .4; t < reach; t += .4) if (inside(poly, mid[0] + e.o[0] * t, mid[1] + e.o[1] * t)) return false; return true; }

function storey(poly, seed, refuge) {
  const k = new Kit(), r = rng(seed), H = FLOOR, n = poly.length;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % n], e = edge(a, b), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = exposed(poly, e, mid);
    const at = (s, o) => [a[0] + e.d[0] * s + e.o[0] * o, a[1] + e.d[1] * s + e.o[1] * o];
    k.mosaic.wall(a, b, 0, H, out ? CREAM : 0xb9b9b4);
    const id = () => [r(), r(), r()];
    const bx = (kit, s0, s1, o0, o1, y0, h, c) => kit.box(...at((s0 + s1) / 2, (o0 + o1) / 2), y0, s1 - s0, o1 - o0, h, e.ang, c);
    if (refuge) { if (e.L > 1.6) { bx(k.paint, 0, e.L, 0, .3, 0, .95, WHITE); bx(k.paint, 0, e.L, 0, .3, 2.2, .55, WHITE); if (out) k.dark.wall(at(.5, .04), at(e.L - .5, .04), .95, 2.2, 0x3b352c); bx(k.paint, 0, .5, 0, .3, .9, 1.4, WHITE); bx(k.paint, e.L - .5, e.L, 0, .3, .9, 1.4, WHITE); } return; }
    if (out && e.L >= 2.2) {                                     // projecting bay window
      const m = .2, L = e.L - m * 2, p = .5, y0 = .56, y1 = 2.36;
      bx(k.paint, m, m + L, 0, p, 0, y0, WHITE); bx(k.paint, m, m + L, 0, p + .05, y1, .16, WHITE); bx(k.paint, m, m + L, p, p + .07, y0 - .1, .1, 0xf4f2ec);
      const N = Math.max(2, Math.round(L / 1.15));
      for (let j = 0; j < N; j++) k.pane.wall(at(m + L * j / N, p - .05), at(m + L * (j + 1) / N, p - .05), y0, y1, 0, 0, id());
      k.pane.wall(at(m + .03, 0), at(m + .03, p - .05), y0, y1, 0, 0, id()); k.pane.wall(at(m + L - .03, p - .05), at(m + L - .03, 0), y0, y1, 0, 0, id());
      for (let j = 0; j <= N; j++) { const s = m + .03 + (L - .06) * j / N; k.paint.wall(at(s - .03, p), at(s + .03, p), y0, y1, FRAME); }
      k.paint.wall(at(m, p), at(m + L, p), 1.80, 1.85, FRAME);
    } else if (e.L >= 1.0) {                                     // kitchen / bathroom windows, air-con units, drain pipes
      const w = Math.min(e.L - .5, out ? 1.3 : .8), s = (e.L - w) / 2;
      k.pane.wall(at(s, .03), at(s + w, .03), 1.05, 2.15, 0, 0, id()); k.paint.wall(at(s - .05, .02), at(s + w + .05, .02), 2.15, 2.21, FRAME); k.paint.wall(at(s - .05, .05), at(s + w + .05, .05), .98, 1.05, FRAME);
      if (!out && e.L > 1.7) { bx(k.metal, .12, .22, .02, .12, 0, H, 0xc9c9c4); if (r() < .55) { bx(k.paint, e.L / 2 - .4, e.L / 2 + .4, .05, .42, .25, .55, 0xe4e4df); bx(k.dark, e.L / 2 - .3, e.L / 2 + .1, .42, .43, .32, .42, 0x4b4d4d); } }
    }
    if (out) k.paint.box(...at(e.L / 2, .05), 0, e.L + .1, .1, .09, e.ang, 0xf1efe8);
  });
  return k;
}

/** The wing-like roof canopy: a tilted slotted plate on two fins, the estate's signature. */
function canopy(k, A, top, seed) {
  const W = 15, D = 11, tilt = .20, v0 = A.b.v1 - 6, y = top + 6.6;
  for (const s of [-1, 1]) { k.paint.box(...A.at(s * 3.1, A.b.v1 - 4.2), top - 6, 1.1, 5, 13.4, A.ang, WHITE); k.paint.beam([...A.at(s * 3.1, A.b.v1 - 2), y - 1.5], [...A.at(s * 5.8, A.b.v1 + 1.5), y + .8], .3, .3, 0xb5bab8); }
  const P = (u, v, h) => [...A.at(u, v0 + v), y + (v - 2) * tilt + h];
  const bar = (u0, u1, v0_, v1_) => { const t = .28, q = [[u0, v0_], [u1, v0_], [u1, v1_], [u0, v1_]], up = q.map(c => P(c[0], c[1], t)), dn = q.map(c => P(c[0], c[1], -t));
    k.paint.quad(up[0], up[1], up[2], up[3], null, 0xc3c8c5); k.paint.quad(dn[3], dn[2], dn[1], dn[0], null, 0x8f9a97); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.paint.quad(dn[i], dn[j], up[j], up[i], null, 0xb9bfbc); } };
  const s0 = 3.2, s1 = 7.6;                                        // two groups of slots
  bar(-W / 2, W / 2, 0, s0); bar(-W / 2, W / 2, s1, D); bar(-W / 2, -W / 2 + 1.2, s0, s1); bar(W / 2 - 1.2, W / 2, s0, s1); bar(-1.2, 1.2, s0, s1);
  for (const g of [-1, 1]) for (let i = 0; i < 5; i++) { const u = g * (1.2 + (i + .75) * .95); bar(u - .24, u + .24, s0, s1); }
}

/** Raised transfer structure under the flats: stone podium, fat round columns, thick white soffit. */
function base(k, A, col, seed) {
  const { u0, u1, v0, v1 } = A.b, U0 = u0 - 2.5, U1 = u1 + 2.5, V0 = v0 - 2, V1 = v1 + 2.5, cu = (U0 + U1) / 2, cv = (V0 + V1) / 2, W = U1 - U0, D = V1 - V0;
  const rect = (g) => [A.at(U0 - g, V0 - g), A.at(U1 + g, V0 - g), A.at(U1 + g, V1 + g), A.at(U0 - g, V1 + g)];
  k.concrete.prism(rect(0), 0, 3.5, 0xc9c5bc); k.concrete.prism(rect(.35), 3.5, 3.95, 0xe0ddd5, { bottom: true }); k.concrete.prism(rect(-.5), 3.95, 5.4, 0xbab7af);
  const R = rect(0); R.forEach((a, i) => { const b = R[(i + 1) % 4], e = edge(a, b);          // panel joints and service doors
    for (let s = 2.4; s < e.L; s += 2.4) k.dark.box(a[0] + e.d[0] * s + e.o[0] * .004, a[1] + e.d[1] * s + e.o[1] * .004, .1, .025, .01, 3.4, e.ang, 0x77746d);
    for (let s = 1.2; s < e.L; s += 2.4) k.dark.box(a[0] + e.d[0] * s, a[1] + e.d[1] * s, 1.75, 2.4, .01, .02, e.ang, 0x77746d);
    if (e.L > 20) for (const t of [.3, .72]) k.paint.box(a[0] + e.d[0] * e.L * t + e.o[0] * .03, a[1] + e.d[1] * e.L * t + e.o[1] * .03, 0, 2, .08, 2.3, e.ang, 0xd9d9d5); });
  col.push({ poly: rect(0) });
  const nu = 4, nv = 3; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) if (j !== 1 || i === 0 || i === nu - 1) {
    const p = A.at(U0 + 3.2 + (W - 6.4) * i / (nu - 1), V0 + 3.2 + (D - 6.4) * j / (nv - 1)); k.concrete.cyl(...p, 5.4, 11.6, 1.45, 1.45, 28, 0xdad7cf, false); }
  k.panel.box(...A.at(cu, cv), 5.4, W * .52, D * .42, 6.2, A.ang, 0xd9d3c6);                  // lift core behind the columns
  k.concrete.box(...A.at(cu, cv), 11.6, W - 1, D - 1, 1.1, A.ang, 0xe9e7e1); k.concrete.box(...A.at(cu, cv), 12.7, W - 4, D - 4, 1.32, A.ang, 0xf0eee8);
  for (let s = -W / 2 + 2; s < W / 2 - 1; s += 1.1) k.paint.box(...A.at(cu + s, cv), 11.5, .3, D - 2, .1, A.ang, 0xbfc2c0);                          // ribbed soffit
  k.rail.wall(R[2], R[3], 5.4, 6.4); k.rail.wall(R[1], R[2], 5.4, 6.4);
}

export function buildTowers(scene, M, colliders, proxies) {
  const names = ['block1', 'block2', 'block3', 'block5'], info = {};
  names.forEach((name, ti) => {
    const ring = ccw(LAYOUT[name].pts), A = axes(ring), floors = LAYOUT[name].levels - 3, top = BASE + floors * FLOOR, g = new THREE.Group(); info[name] = { ...A, top }; g.name = name;
    const mats = new Kit();
    const typical = storey(ring, 11 + ti, false), refuge = storey(ring, 5, true), m4 = new THREE.Matrix4();
    for (const [key, b] of Object.entries(typical.b)) { const im = new THREE.InstancedMesh(b.geometry(), M[key], floors - 1); let j = 0;
      for (let f = 0; f < floors; f++) if (f !== REFUGE) im.setMatrixAt(j++, m4.makeTranslation(0, BASE + f * FLOOR, 0)); im.receiveShadow = key !== 'pane'; im.castShadow = false; im.name = name + ':' + key; im.computeBoundingSphere(); g.add(im); }
    for (const [key, b] of Object.entries(refuge.b)) { const m = b.mesh(M[key], { cast: false }); m.position.y = BASE + REFUGE * FLOOR; g.add(m); }
    // roof: parapet, lift motor rooms, canopy
    mats.concrete.prism(ring, top, top + 1.2, WHITE); const cu = (A.b.u0 + A.b.u1) / 2;
    mats.mosaic.box(...A.at(0, 0), top, 12, 9, 6, A.ang, WHITE); mats.mosaic.box(...A.at(0, A.b.v1 - 8), top, 8.5, 9, 4, A.ang, CREAM); mats.concrete.box(...A.at(cu - 9, -1), top, 5, 5, 3.2, A.ang, GREY);
    canopy(mats, A, top); base(mats, A, colliders, ti); mats.addTo(g, M, { rail: { cast: false }, dark: { cast: false } });
    // Shadow stand-in: a plain extrusion, pulled 30 cm inside the facade so it never shadows its own surface
    const s = new Batch(), c = A.c; const shr = ring.map(p => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); return [p[0] + (c[0] - p[0]) / d * .4, p[1] + (c[1] - p[1]) / d * .4]; });
    s.prism(shr, BASE - 1, top); const sm = s.mesh(proxies, { receive: false }); sm.name = name + ':shadow'; g.add(sm);
    scene.add(g);
  });
  return info;
}
