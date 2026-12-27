// SPDX-License-Identifier: MIT
// Procedural PBR textures. No image files: every map is computed per pixel at load.
// Each recipe returns colour + height + roughness; the normal map is derived from the height,
// so joints, pebbles and bricks catch the light in the same place their colour changes.
import * as THREE from 'three';
import { rng, clamp, lerp } from './util.js';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n;
/** Value noise that repeats every `per` cells, so the texture tiles without a seam. */
function noise(x, y, per, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(mod(a, per), mod(b, per), s);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), fx), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), fx), fy);
}
function fbm(u, v, per, oct, s) { let a = .5, t = 0, n = 0; for (let i = 0; i < oct; i++) { t += a * noise(u * per, v * per, per, s + i); n += a; a *= .5; per *= 2; } return t / n; }
/** Tiling Worley noise: distance to nearest and second-nearest point, plus the cell's own hash. */
function cells(u, v, per, s) {
  const x = u * per, y = v * per, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = mod(xi + i, per), cy = mod(yi + j, per);
    const d = Math.hypot(xi + i + .15 + .7 * hash(cx, cy, s) - x, yi + j + .15 + .7 * hash(cx, cy, s + 9) - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, s + 5); } else if (d < d2) d2 = d; }
  return [d1, d2, id];
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
/** Running-bond layout: returns distance to the nearest joint and a per-brick random. */
function bond(u, v, cols, rows, shift, s, asp = 1) {
  const y = v * rows, r = Math.floor(y), x = u * cols + (r % 2 ? shift : 0), c = Math.floor(x), fx = x - c, fy = y - r;
  return { e: Math.min(Math.min(fx, 1 - fx) * asp, Math.min(fy, 1 - fy)), id: hash(mod(c, cols), mod(r, rows), s), id2: hash(mod(c, cols), mod(r, rows), s + 3), fx, fy };
}

function bake(size, metres, bump, fn) {
  const n = size, col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), rou = new Uint8Array(n * n * 4), H = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [c, h, r] = fn(x / n, y / n), i = y * n + x, k = i * 4;
    H[i] = h; col[k] = clamp(c[0], 0, 1) * 255; col[k + 1] = clamp(c[1], 0, 1) * 255; col[k + 2] = clamp(c[2], 0, 1) * 255; col[k + 3] = 255; rou[k + 1] = clamp(r, 0, 1) * 255; rou[k + 3] = 255; }
  const px = metres / n;                       // height is in metres, so slope is physically meaningful
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const g = (a, b) => H[mod(b, n) * n + mod(a, n)] * bump;
    const dx = (g(x - 1, y) - g(x + 1, y)) / (2 * px), dy = (g(x, y - 1) - g(x, y + 1)) / (2 * px), l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4;
    nor[k] = (dx / l * .5 + .5) * 255; nor[k + 1] = (dy / l * .5 + .5) * 255; nor[k + 2] = (1 / l * .5 + .5) * 255; nor[k + 3] = 255; }
  const T = (d, srgb) => { const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 12; t.repeat.set(1 / metres, 1 / metres); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: T(col, true), normalMap: T(nor), roughnessMap: T(rou) };
}

export const recipes = {
  // Blue-grey granite setts of the driveway (photo 6)
  cobble: () => bake(512, 1.6, 1, (u, v) => { const b = bond(u, v, 10, 16, .5, 1, 1.6), g = fbm(u, v, 32, 3, 4), j = sstep(.05, .16, b.e);
    const c = mul(mix3([.64, .62, .59], [.75, .73, .69], b.id), .86 + .28 * g); return [mix3([.50, .49, .47], c, j), j * .0035 + g * .002 + b.id2 * .0015, lerp(.95, .72 + .15 * g, j)]; }),
  // Red-brown clay pavers of the palm avenue (photo 1)
  brick: () => bake(512, 1.6, 1, (u, v) => { const b = bond(u, v, 8, 16, .5, 2, 2), g = fbm(u, v, 40, 3, 7), j = sstep(.04, .13, b.e);
    const c = mul(mix3([.55, .40, .35], [.68, .55, .49], b.id), .82 + .34 * g); return [mix3([.43, .38, .34], c, j), j * .005 + g * .002 + b.id2 * .0012, lerp(.95, .80, j)]; }),
  asphalt: () => bake(512, 3, 1, (u, v) => { const c = cells(u, v, 90, 3), g = fbm(u, v, 6, 5, 2), a = .235 + .07 * c[2] + .07 * (g - .5); return [[a, a, a * 1.02], (1 - c[0]) * .004, .92 - .1 * c[2]]; }),
  concrete: () => bake(512, 4, 1, (u, v) => { const g = fbm(u, v, 6, 6, 11), f = fbm(u, v, 90, 2, 5), a = .90 + .13 * (g - .5) + .05 * (f - .5); return [[a, a * .99, a * .965], f * .0016, .82 + .1 * g]; }),
  // Large stone cladding panels
  panel: () => bake(512, 2.4, 1, (u, v) => { const b = bond(u, v, 2, 4, 0, 6, 2), g = fbm(u, v, 10, 5, 12), f = fbm(u, v, 90, 2, 15), j = sstep(.008, .022, b.e);
    const c = mul(mix3([.86, .82, .74], [.92, .885, .81], b.id), .88 + .14 * g + .08 * f); return [mix3([.66, .63, .57], c, j), j * .003 + f * .0008, .72]; }),
  // Small mosaic tiles on the towers
  mosaic: () => bake(512, 1.2, 1, (u, v) => { const b = bond(u, v, 24, 24, 0, 8), g = fbm(u, v, 5, 5, 1), j = sstep(.05, .14, b.e); const a = .90 + .06 * (b.id - .5) + .10 * (g - .5);
    return [mix3([.68, .68, .66], [a, a * .995, a * .97], j), j * .0012, lerp(.9, .48, j)]; }),
  // Exposed-pebble wall of the tennis block (photo 1, left)
  pebble: () => bake(1024, 3, 1, (u, v) => { const big = cells(u, v, 11, 21), s = cells(u, v, 64, 33), patch = sstep(.42, .2, big[0]), y = v * 1.5, jy = Math.min(mod(y, 1), 1 - mod(y, 1)), j = sstep(.004, .012, jy);
    const stain = fbm(u, v * .5, 8, 4, 40), c = mix3([.60, .52, .40], [.95, .88, .75], clamp(.25 + .55 * s[2] + .28 * patch - .1, 0, 1)); const round = sstep(.65, .1, s[0]);
    return [mul(mix3([.30, .26, .20], mul(c, .55 + .5 * round), j), .8 + .35 * stain), j * (.006 * round + .006 * patch), .85]; }),
  // Split-face stone of the gate walls (photo 6)
  rubble: () => bake(1024, 1.6, 1, (u, v) => { const wob = .030 * (fbm(u, v, 14, 3, 3) - .5), b = bond(mod(u + wob, 1), mod(v - wob, 1), 10, 14, .37, 13, 1.4), g = fbm(u, v, 48, 4, 9), j = sstep(.05, .17, b.e);
    let c = b.id < .2 ? [.93, .89, .80] : b.id < .5 ? [.86, .77, .60] : b.id < .8 ? [.82, .74, .62] : [.72, .68, .62]; c = mul(c, .72 + .5 * g); return [mix3([.47, .44, .39], c, j), j * (.007 + .006 * b.id2) + g * .008 * j, .9]; }),
  // Red-brick lattice screens (photos 2, 4 and 6). Openings are painted dark and pushed deep in the normal map.
  lattice: () => bake(512, 1.0, 1, (u, v) => { const r = Math.floor(v * 10), x = u * 5 + (r % 2 ? .5 : 0), fx = x - Math.floor(x), fy = v * 10 - r, hole = sstep(.0, .05, Math.min(fx - .60, 1 - fx)) * sstep(.0, .08, Math.min(fy - .06, .94 - fy));
    const g = fbm(u, v, 40, 3, 7), id = hash(mod(Math.floor(x), 5), r, 5), jy = sstep(.02, .10, Math.min(fy, 1 - fy)); const c = mul(mix3([.76, .39, .27], [.86, .52, .39], id), .8 + .35 * g);
    return [mix3(mix3([.42, .24, .19], c, jy), [.07, .035, .03], hole), jy * .006 - hole * .03, .88]; }),
  grass: () => bake(512, 2.5, 1, (u, v) => { const g = fbm(u, v, 7, 4, 2), f = fbm(u, v, 110, 2, 8), c = mix3([.20, .28, .09], [.40, .44, .19], clamp(g * .7 + f * .55 - .12, 0, 1)); return [c, f * .02, .95]; }),
  soil: () => bake(512, 2.5, 1, (u, v) => { const g = fbm(u, v, 9, 5, 5), l = cells(u, v, 26, 6), leaf = sstep(.42, .3, l[0]) * (l[2] > .5 ? 1 : 0); return [mix3(mul([.27, .21, .14], .6 + .8 * g), mix3([.45, .31, .14], [.27, .29, .11], l[2] * 2 - 1), leaf * .75), g * .02 + leaf * .01, .96]; }),
  palmBark: () => bake(256, 1, 1, (u, v) => { const w = v * 5 + .16 * fbm(u, v, 6, 2, 3), r = w - Math.floor(w), ring = sstep(0, .12, r) * sstep(1, .86, r), g = fbm(u, v, 24, 4, 4); return [mul(mix3([.62, .59, .54], [.71, .68, .63], ring), .80 + .34 * g), ring * .0014 + g * .003, .9]; }),
  bark: () => bake(256, 1, 1, (u, v) => { const g = fbm(u, v * .4 + .1, 20, 4, 4), h = fbm(u, v, 9, 4, 14); return [mul([.40, .33, .25], .45 + .8 * g + .2 * h), g * .03, .95]; }),
  ripple: () => bake(512, 5, 1, (u, v) => { const h = fbm(u, v, 7, 5, 31); return [[1, 1, 1], h * .16, 1]; }),
};

/** Leaf spray with alpha, drawn with canvas paths; RGB is bled outward so mip levels have no dark halo. */
export function leafCard(seed, { leaf = [70, 100, 34], long = 1, count = 52 } = {}) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 82, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, L = r.range(17, 28) * long, w = L * r.range(.24, .33) / long, k = r.range(.62, 1.25);
    g.save(); g.translate(x, y); g.rotate(a + r.range(-.9, .9)); g.fillStyle = `rgb(${leaf[0] * k | 0},${leaf[1] * k | 0},${leaf[2] * k | 0})`;
    g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(-L * .2, -w * 1.5, L, 0); g.quadraticCurveTo(-L * .2, w * 1.5, -L, 0); g.fill();
    g.strokeStyle = 'rgba(190,205,120,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L * .9, 0); g.stroke(); g.restore(); }
  const im = g.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128) { d[i] = leaf[0] * .85; d[i + 1] = leaf[1] * .85; d[i + 2] = leaf[2] * .85; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Canvas painter for signs, facades and road stencils. */
export function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 12; return t;
}
