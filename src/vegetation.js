// SPDX-License-Identifier: MIT
// Plants. Palms have real leaflet geometry; broadleaf crowns are clouds of alpha-tested leaf cards whose
// normals point away from the crown centre, which is the trick that makes flat cards shade like a volume.
import * as THREE from 'three';
import { LAYOUT } from './layout.js';
import { Batch, rng, scatter, inside, offsetLine, along, smooth, lerp } from './util.js';

function withFlex(g, flex) { g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1)); return g; }

/** Royal palm: swollen ringed trunk, green crownshaft, arching fronds with ~70 leaflets each. */
function palm(seed, H) {
  const r = rng(seed), t = new Batch(), prof = [[0, .34], [.04, .27], [.25, .235], [.5, .27], [.8, .21], [1, .165]];
  for (let i = 0; i < prof.length - 1; i++) t.cyl(0, 0, prof[i][0] * H, prof[i + 1][0] * H, prof[i][1], prof[i + 1][1], 12, 0xffffff, false);
  const f = new Batch(), flex = [], GREEN = new THREE.Color(), push = (n, w) => { while (flex.length < f.p.length / 3) flex.push(w); };
  f.cyl(0, 0, H, H + 1.5, .185, .10, 10, 0x66803e, false); push(0, 0);
  const N = 17; for (let i = 0; i < N; i++) {
    const az = i * 2.39996 + r.range(-.2, .2), age = i / N, e0 = lerp(1.35, -.05, Math.pow(age, .8)) + r.range(-.1, .1), L = lerp(2.7, 3.7, Math.min(1, age * 2)) * r.range(.9, 1.1), droop = r.range(1.0, 1.45);
    GREEN.setHSL(lerp(.235, .205, r()), r.range(.42, .56), age > .93 ? .30 : r.range(.14, .21)); const tint = [GREEN.r, GREEN.g, GREEN.b];
    let p = [Math.cos(az) * .1, Math.sin(az) * .1, H + 1.4 - age * .25]; const S = 22, pts = []; let el = e0;
    for (let s = 0; s <= S; s++) { pts.push({ p: [...p], el }); el -= droop / S * (.5 + 1.1 * s / S); const d = L / S; p = [p[0] + Math.cos(az) * Math.cos(el) * d, p[1] + Math.sin(az) * Math.cos(el) * d, p[2] + Math.sin(el) * d]; }
    const side = [-Math.sin(az), Math.cos(az), 0];
    for (let s = 0; s < S; s++) { const a = pts[s].p, b = pts[s + 1].p, w = lerp(.035, .008, s / S); // rachis
      f.quad([a[0] - side[0] * w, a[1] - side[1] * w, a[2]], [b[0] - side[0] * w, b[1] - side[1] * w, b[2]], [b[0] + side[0] * w, b[1] + side[1] * w, b[2]], [a[0] + side[0] * w, a[1] + side[1] * w, a[2]], null, 0, [.16, .20, .06]); push(0, s / S); }
    const M = 38; for (let j = 0; j < M; j++) for (const sg of [-1, 1]) {
      const q = .10 + .89 * (j + r() * .7) / M, k = q * S, i0 = Math.min(S - 1, Math.floor(k)), fr = k - i0, A = pts[i0], B = pts[i0 + 1], o = [0, 1, 2].map(c => lerp(A.p[c], B.p[c], fr)), E = A.el;
      const len = .92 * Math.pow(Math.sin(Math.PI * Math.min(1, .16 + q * .84)), .55) * r.range(.8, 1.1) * (q > .9 ? .7 : 1), fw = lerp(.35, .95, q), lift = r.range(-.55, .45), dr = r.range(.12, .42);
      const fwd = [Math.cos(az) * Math.cos(E), Math.sin(az) * Math.cos(E), Math.sin(E)], up = [-Math.cos(az) * Math.sin(E), -Math.sin(az) * Math.sin(E), Math.cos(E)];
      let d = [0, 1, 2].map(c => side[c] * sg + fwd[c] * fw + up[c] * lift); const dl = Math.hypot(...d); d = d.map(x => x / dl);
      const w = .026, m = [0, 1, 2].map(c => o[c] + d[c] * len * .5), e = [0, 1, 2].map(c => o[c] + d[c] * len - (c === 2 ? dr * len : 0)); m[2] -= dr * len * .15;
      const W = fwd.map(x => x * w), n = f.p.length / 3, c = r.range(.75, 1.3), col = tint.map(x => x * c);
      f.quad(o, [m[0] + W[0], m[1] + W[1], m[2] + W[2]], e, [m[0] - W[0], m[1] - W[1], m[2] - W[2]], [0, 0, 1, 0, 1, 1, 0, 1], 0, col);
      const nn = [up[0] * .8 + d[0] * .35, up[1] * .8 + d[1] * .35, up[2] * .8 + .25], nl = Math.hypot(...nn); for (let v = n; v < n + 4; v++) { f.n[v * 3] = nn[0] / nl; f.n[v * 3 + 1] = nn[2] / nl; f.n[v * 3 + 2] = -nn[1] / nl; flex.push(q + (v - n === 2 ? .35 : 0)); } }
  }
  return { trunk: t.geometry(), crown: withFlex(f.geometry(), flex) };
}

/** Quad card facing `dir`, with the shading normal supplied separately. */
function card(b, flex, c, size, dir, spin, nrm, col, fx) {
  const d = new THREE.Vector3(...dir).normalize(), u = new THREE.Vector3(-d.y, d.x, .01).normalize(), v = new THREE.Vector3().crossVectors(d, u); const U_ = u.clone().multiplyScalar(Math.cos(spin)).addScaledVector(v, Math.sin(spin)).multiplyScalar(size), V = v.multiplyScalar(Math.cos(spin)).addScaledVector(u, -Math.sin(spin)).multiplyScalar(size);
  const q = (s, t) => [c[0] + U_.x * s + V.x * t, c[1] + U_.y * s + V.y * t, c[2] + U_.z * s + V.z * t], n0 = b.p.length / 3; b.quad(q(-.5, -.5), q(.5, -.5), q(.5, .5), q(-.5, .5), [0, 0, 1, 0, 1, 1, 0, 1], 0, [col, col, col]);
  const l = Math.hypot(...nrm) || 1; for (let i = n0; i < n0 + 4; i++) { b.n[i * 3] = nrm[0] / l; b.n[i * 3 + 1] = nrm[2] / l; b.n[i * 3 + 2] = -nrm[1] / l; flex.push(fx); }
}
function tree(seed, H, R, cards) {
  const r = rng(seed), t = new Batch(), f = new Batch(), flex = [], blobs = [], h0 = H * .36; t.cyl(0, 0, 0, h0, .20, .14, 9, 0xffffff, false);
  const nb = 9; for (let i = 0; i < nb; i++) { const a = i * 2.4 + r(), d = i ? R * r.range(.38, .66) : 0, c = [Math.cos(a) * d, Math.sin(a) * d, i ? H * r.range(.52, .80) : H * .82]; blobs.push({ c, r: R * r.range(.40, .56) });
    const k = [Math.cos(a) * d * .35, Math.sin(a) * d * .35, lerp(h0, c[2], .45)]; t.beam([0, 0, h0 * .85], k, .16, .16, 0xffffff); t.beam(k, c, .09, .09, 0xffffff); }
  const mid = [0, 0, H * .62];
  for (let i = 0; i < cards; i++) { const b = blobs[i % nb], z = r.range(-.75, 1), a = r() * 6.283, q = Math.sqrt(1 - z * z), d = [Math.cos(a) * q, Math.sin(a) * q, z], rr = b.r * r.range(.72, 1.05), c = [b.c[0] + d[0] * rr, b.c[1] + d[1] * rr, b.c[2] + d[2] * rr * .8];
    const o = [c[0] - mid[0], c[1] - mid[1], (c[2] - mid[2]) * 1.2], depth = Math.min(1, Math.hypot(...o) / R), ao = lerp(.34, 1.12, depth) * lerp(.62, 1.1, Math.min(1, Math.max(0, (c[2] - h0) / (H - h0)))) * r.range(.85, 1.15);
    card(f, flex, c, r.range(.95, 1.45) * R / 3, [d[0] + r.range(-.6, .6), d[1] + r.range(-.6, .6), d[2] + r.range(-.2, .8)], r() * 6.28, [d[0] * .6 + o[0] / R, d[1] * .6 + o[1] / R, d[2] * .6 + o[2] / R + .25], ao, .6 + depth); }
  return { trunk: t.geometry(), crown: withFlex(f.geometry(), flex) };
}
/** 1 m run of clipped hedge: dark core box plus a skin of small leaf cards. */
function hedgeUnit(seed, rough = .06) {
  const r = rng(seed), f = new Batch(), flex = []; const D = [[0, 0, 1, 16], [0, 1, 0, 11], [0, -1, 0, 11], [1, 0, 0, 5], [-1, 0, 0, 5]];
  for (const [x, y, z, n] of D) for (let i = 0; i < n; i++) { const a = r.range(-.5, .5), b = r.range(-.5, .5), c = z ? [a, b, 1 + r.range(-rough, rough)] : x ? [x * .5, a, .5 + b] : [a, y * (.5 + r.range(-rough, rough)), .5 + b];
    card(f, flex, c, r.range(.36, .54), [x + r.range(-.5, .5), y + r.range(-.5, .5), z + r.range(-.1, .6)], r() * 6.28, [x, y, z + .35], lerp(.5, 1.1, c[2]) * r.range(.8, 1.15), .15); }
  return withFlex(f.geometry(), flex);
}
function tuft(seed) { const r = rng(seed), f = new Batch(), flex = []; for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r() * .22, x = Math.cos(a) * d, y = Math.sin(a) * d, h = r.range(.10, .26), l = r.range(-.1, .1), m = r.range(-.1, .1), c = r.range(.7, 1.2);
  f.quad([x - .008, y, 0], [x + .008, y, 0], [x + l + .002, y + m, h], [x + l - .002, y + m, h], null, 0, [.12 * c, .19 * c, .045 * c]); flex.push(0, 0, 1, 1); } for (let i = 0; i < f.n.length; i += 3) { f.n[i] = 0; f.n[i + 1] = 1; f.n[i + 2] = 0; } return withFlex(f.geometry(), flex); }

export function buildVegetation(scene, M, site, colliders, density = 1) {
  const r = rng(77), add = (...a) => scene.add(scatter(...a));
  // ---- palms -------------------------------------------------------------------------------------------
  const P = [palm(1, 8.8), palm(2, 9.8), palm(3, 8.0)], ps = [[], [], []];
  const putPalm = (p, s = 1, i = Math.floor(r() * 3)) => { ps[i].push({ p, s: s * r.range(.93, 1.08), ang: r() * 6.28, lx: r.range(-.025, .025), lz: r.range(-.025, .025) }); colliders.push({ c: p, r: .38 }); };
  site.palms.forEach(q => putPalm(q.p, q.s));
  P.forEach((g, i) => { add(g.trunk, M.palmBark, ps[i], { name: 'palm trunks' }); add(g.crown, M.frond, ps[i], { name: 'palm fronds' }); });
  // ---- broadleaf trees ---------------------------------------------------------------------------------
  const T = [tree(11, 7.2, 3.1, 520), tree(12, 6.2, 2.8, 460), tree(13, 8.4, 3.4, 560)], ts = [[], [], []];
  const putTree = (p, s = 1, solid = true) => { ts[Math.floor(r() * 3)].push({ p, s: s * r.range(.85, 1.15), ang: r() * 6.28, tint: r.range(.8, 1.15) }); if (solid) colliders.push({ c: p, r: .3 }); };
  site.trees.forEach(q => putTree(q.p, q.s));
  for (const w of site.woods) { const xs = w.poly.map(p => p[0]), ys = w.poly.map(p => p[1]), kept = []; const x0 = Math.max(-190, Math.min(...xs)), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), gap = w.gap / Math.sqrt(density);
    for (let i = 0; i < 2600; i++) { const p = [r.range(x0, x1), r.range(y0, y1)]; if (!inside(w.poly, ...p) || kept.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) continue; kept.push(p); putTree(p, w.s, true); } }
  T.forEach((g, i) => { add(g.trunk, M.bark, ts[i], { name: 'tree trunks' }); add(g.crown, i === 1 ? M.leafB : M.leafA, ts[i], { name: 'tree crowns' }); });
  // cheap low-card trees outside the walkable area: no trunks, no shadows, only there to be seen from above or afar
  const far = tree(31, 7.5, 4.2, 130), fs = []; for (let i = 0; i < 9000 && fs.length < 1500; i++) { const p = [r.range(-620, 700), r.range(-420, 165)]; const nearSite = p[0] > -195 && p[0] < 150 && p[1] > -150; if (nearSite || Math.abs(p[1] + 135) < 26 && p[0] > 60 || Math.sin(p[0] * .021) * Math.cos(p[1] * .027 + 1) < -.25) continue; fs.push({ p, s: r.range(.9, 1.5), ang: r() * 6.28, tint: r.range(.75, 1.1) }); }
  add(far.crown, M.leafA, fs, { cast: false, name: 'far trees' });
  // ---- hedges and undergrowth ---------------------------------------------------------------------------
  const core = new Batch(), hu = [hedgeUnit(21), hedgeUnit(22)], hs = [[], []];
  for (const h of site.hedges) for (const [i, q] of along(h.line, .95, .5).entries()) { hs[r() < .5 ? 0 : 1].push({ p: q.p, y: h.y, s: h.w, sy: h.h * r.range(.95, 1.06), ang: q.ang, tint: r.range(.85, 1.1) }); if (i) core.box(...q.p, h.y, 1.02, h.w * .84, h.h * .9, q.ang, 0x1c2a10); }
  scene.add(core.mesh(M.dark, { name: 'hedge cores' }));
  const bush = hedgeUnit(23, .22), bs = [];
  for (const w of site.woods) { const L = [...w.poly, w.poly[0]]; for (const q of along(offsetLine(L, w.flip ? -1.2 : 1.2), 1.5)) if (q.p[0] > -170) bs.push({ p: [q.p[0] + r.range(-.5, .5), q.p[1] + r.range(-.5, .5)], y: -.1, s: r.range(1.3, 2.2), sy: r.range(.9, 1.7), ang: r() * 6.28, tint: r.range(.7, 1.1) }); }
  site.bushes.forEach(q => bs.push({ p: q.p, y: q.y || 0, s: q.s || 1.2, sy: q.h || 1, ang: r() * 6.28, tint: r.range(.75, 1.1) }));
  hu.forEach((g, i) => add(g, M.hedge, hs[i], { name: 'hedges' })); add(bush, M.leafB, bs, { name: 'bushes' });
  const cone = []; for (const p of site.cones) for (let j = 0; j < 5; j++) cone.push({ p, y: j * .5, s: 1.15 - j * .2, sy: .62, ang: j + p[0], tint: .62 }); if (cone.length) add(hu[0], M.hedge, cone, { name: 'conifers' });
  const gs = []; for (const q of site.tufts) for (let i = 0; i < q.n; i++) gs.push({ p: [q.p[0] + r.range(-q.r, q.r), q.p[1] + r.range(-q.r, q.r)], y: q.y ?? .03, s: r.range(.7, 1.5), ang: r() * 6.28 }); add(tuft(5), M.blade, gs, { cast: false, name: 'grass tufts' });
  return { palms: ps.flat().length, trees: ts.flat().length };
}
