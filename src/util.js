// SPDX-License-Identifier: MIT
// Shared maths, seeded randomness and the geometry builder every other file uses.
import * as THREE from 'three';

/** Small seeded PRNG (mulberry32). Seeding everything means each reload builds the identical scene. */
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

// ---- Plan geometry: points are [east, north] in metres -----------------------------------------
export const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const ccw = p => (area(p) < 0 ? [...p].reverse() : p);
export const centroid = p => [p.reduce((s, a) => s + a[0], 0) / p.length, p.reduce((s, a) => s + a[1], 0) / p.length];
export function inside(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
/** Direction, outward normal and length of edge a->b of a counter-clockwise ring. */
export function edge(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-6;
  return { d: [dx / L, dy / L], o: [dy / L, -dx / L], L, ang: Math.atan2(dy, dx) };
}
/** Move each edge of a CCW ring inwards by its own distance, then re-intersect neighbours. */
export function inset(poly, dist) {
  const n = poly.length, lines = poly.map((a, i) => { const e = edge(a, poly[(i + 1) % n]), k = Array.isArray(dist) ? dist[i] : dist;
    return { p: [a[0] - e.o[0] * k, a[1] - e.o[1] * k], d: e.d }; });
  return poly.map((_, i) => { const A = lines[(i - 1 + n) % n], B = lines[i], c = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    if (Math.abs(c) < 1e-4) return B.p;
    const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / c; return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t]; });
}
/** Parallel copy of a polyline. Positive = to the left of travel. */
export function offsetLine(line, k) {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const e0 = edge(a, p), e1 = edge(p, b), n0 = i ? e0.o : e1.o, n1 = i < line.length - 1 ? e1.o : e0.o;
    let nx = -(n0[0] + n1[0]), ny = -(n0[1] + n1[1]); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const m = k / Math.max(.5, -(nx * n1[0] + ny * n1[1])); return [p[0] + nx * m, p[1] + ny * m];
  });
}
/** Evenly spaced samples along a polyline: [{p, ang, s}]. */
export function along(line, step, start = 0) {
  const out = []; let s = 0, next = start;
  for (let i = 0; i < line.length - 1; i++) {
    const e = edge(line[i], line[i + 1]);
    while (next <= s + e.L) { const t = next - s; out.push({ p: [line[i][0] + e.d[0] * t, line[i][1] + e.d[1] * t], ang: e.ang, s: next }); next += step; }
    s += e.L;
  }
  return out;
}
/** Resample a polyline with Catmull-Rom so roads and kerbs curve instead of kinking. */
export function smooth(line, n = 6) {
  const c = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
  return c.getPoints((line.length - 1) * n).map(v => [v.x, v.z]);
}

const _c = new THREE.Color();
const rgb = c => { _c.set(c ?? 0xffffff); return [_c.r, _c.g, _c.b]; };

/**
 * Batch: collects quads for ONE material and turns them into ONE mesh.
 * Thousands of little boxes then cost a single draw call, which is what keeps this playable.
 * Everything takes plan coordinates (east, north, height); UVs are in metres, so a brick is the
 * same size on every surface.
 */
export class Batch {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(e, n, h, nx, ny, nz, u, v, c) { this.p.push(e, h, -n); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  /** a,b,c,d = [east, north, height], counter-clockwise seen from the visible side. */
  quad(a, b, c, d, uv, col, raw) {
    const C = raw || rgb(col);
    const ux = b[0] - a[0], uy = b[2] - a[2], uz = -(b[1] - a[1]), wx = d[0] - a[0], wy = d[2] - a[2], wz = -(d[1] - a[1]);
    let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    if (!uv) { const w = Math.hypot(ux, uy, uz), h = Math.hypot(wx, wy, wz); uv = [0, 0, w, 0, w, h, 0, h]; }
    const i = this.v(...a, x, y, z, uv[0], uv[1], C); this.v(...b, x, y, z, uv[2], uv[3], C); this.v(...c, x, y, z, uv[4], uv[5], C); this.v(...d, x, y, z, uv[6], uv[7], C);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /** Vertical wall from a to b. Outward = right-hand side of travel (CCW ring convention). */
  wall(a, b, y0, y1, col, u0 = 0, raw) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return this.quad([...a, y0], [...b, y0], [...b, y1], [...a, y1], [u0, y0, u0 + L, y0, u0 + L, y1, u0, y1], col, raw);
  }
  /** Box centred on (e, n), standing on y0. w runs along angle `ang`, d across it. */
  box(e, n, y0, w, d, h, ang = 0, col, raw) {
    const c = Math.cos(ang), s = Math.sin(ang), P = (a, b) => [e + a * c - b * s, n + a * s + b * c], W = w / 2, D = d / 2, y1 = y0 + h;
    const q = [P(-W, -D), P(W, -D), P(W, D), P(-W, D)];
    for (let i = 0; i < 4; i++) this.wall(q[i], q[(i + 1) % 4], y0, y1, col, i % 2 ? w : 0, raw);
    this.quad([...q[0], y1], [...q[1], y1], [...q[2], y1], [...q[3], y1], [0, 0, w, 0, w, d, 0, d], col, raw);
    return this.quad([...q[3], y0], [...q[2], y0], [...q[1], y0], [...q[0], y0], [0, 0, w, 0, w, d, 0, d], col, raw);
  }
  /** Rectangular bar between two 3D plan points, for frames, braces and cables. */
  beam(a, b, w, h, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy) || 1e-5, f = [-dy / L * w / 2, dx / L * w / 2], T = Math.hypot(L, dz);
    const up = [-dx / L * dz / T * h / 2, -dy / L * dz / T * h / 2, L / T * h / 2];
    const P = (q, s, t) => [q[0] + f[0] * s + up[0] * t, q[1] + f[1] * s + up[1] * t, q[2] + up[2] * t];
    const A = [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)], B = [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)];
    this.quad(A[0], B[0], B[3], A[3], null, col); this.quad(B[1], A[1], A[2], B[2], null, col);
    this.quad(A[3], B[3], B[2], A[2], null, col); this.quad(B[0], A[0], A[1], B[1], null, col);
    this.quad(A[1], A[0], A[3], A[2], null, col); return this.quad(B[0], B[1], B[2], B[3], null, col);
  }
  flat(poly, y, col, down = false) {
    const C = rgb(col), P = ccw(poly), base = this.p.length / 3;
    for (const q of P) this.v(q[0], q[1], y, 0, down ? -1 : 1, 0, q[0], q[1], C);
    for (const t of THREE.ShapeUtils.triangulateShape(P.map(q => new THREE.Vector2(q[0], q[1])), []))
      down ? this.i.push(base + t[0], base + t[2], base + t[1]) : this.i.push(base + t[0], base + t[1], base + t[2]);
    return this;
  }
  prism(poly, y0, y1, col, { top = true, bottom = false } = {}) {
    const P = ccw(poly); let u = 0;
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; this.wall(a, b, y0, y1, col, u); u += Math.hypot(b[0] - a[0], b[1] - a[1]); });
    if (top) this.flat(P, y1, col); if (bottom) this.flat(P, y0, col, true); return this;
  }
  cyl(e, n, y0, y1, r0, r1 = r0, seg = 16, col, cap = true) {
    const C = rgb(col), b = this.p.length / 3, sl = (r0 - r1) / (y1 - y0);
    for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), k = 1 / Math.hypot(1, sl);
      this.v(e + x * r0, n + y * r0, y0, x * k, sl * k, -y * k, t * r0, y0, C); this.v(e + x * r1, n + y * r1, y1, x * k, sl * k, -y * k, t * r0, y1, C); }
    for (let i = 0; i < seg; i++) { const k = b + i * 2; this.i.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    if (cap) this.flat(Array.from({ length: seg }, (_, i) => [e + Math.cos(i / seg * 6.28319) * r1, n + Math.sin(i / seg * 6.28319) * r1]), y1, col);
    return this;
  }
  /** Flat strip following a polyline; UVs are world metres so textures line up across strips. */
  ribbon(line, w, y, col) { return this.strip(offsetLine(line, w / 2), offsetLine(line, -w / 2), y, col); }
  strip(L, R, y, col) {
    for (let i = 0; i < L.length - 1; i++) { const a = R[i], b = R[i + 1], c = L[i + 1], d = L[i];
      this.quad([...a, y], [...b, y], [...c, y], [...d, y], [...a, ...b, ...c, ...d], col); } return this;
  }
  /** Raised kerb/wall along a polyline: both sides and the top. */
  kerb(line, w, y0, y1, col) {
    const L = offsetLine(line, w / 2), R = offsetLine(line, -w / 2); let u = 0;
    for (let i = 0; i < line.length - 1; i++) {
      this.wall(R[i], R[i + 1], y0, y1, col, u); this.wall(L[i + 1], L[i], y0, y1, col, -u);
      const l = edge(line[i], line[i + 1]).L;
      this.quad([...R[i], y1], [...R[i + 1], y1], [...L[i + 1], y1], [...L[i], y1], [u, 0, u + l, 0, u + l, w, u, w], col); u += l; }
    const e = line.length - 1; this.wall(L[0], R[0], y0, y1, col); return this.wall(R[e], L[e], y0, y1, col);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); return g;
  }
  mesh(mat, { cast = true, receive = true, name = '' } = {}) {
    const m = new THREE.Mesh(this.geometry(), mat); m.castShadow = cast; m.receiveShadow = receive; m.name = name; return m;
  }
}
/** One Batch per material key, created on demand. */
export class Kit {
  constructor() { this.b = {}; return new Proxy(this, { get: (t, k) => (k in t ? t[k] : (t.b[k] ??= new Batch())) }); }
  addTo(scene, M, opt = {}) { for (const [k, b] of Object.entries(this.b)) if (b.i.length) { if (!M[k]) throw Error('no material ' + k); scene.add(b.mesh(M[k], { name: k, ...(opt[k] || {}) })); } }
}
/** InstancedMesh from a list of {p:[e,n], y, s, sy, ang, tint}. */
export function scatter(geo, mat, items, { cast = true, receive = true, name = '' } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, items.length), o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((t, i) => { o.position.set(t.p[0], t.y || 0, -t.p[1]); o.rotation.set(t.lx || 0, t.ang || 0, t.lz || 0); o.scale.set(t.s ?? 1, t.sy ?? t.s ?? 1, t.s ?? 1); o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setScalar(1).multiplyScalar(t.tint ?? 1)); });
  m.castShadow = cast; m.receiveShadow = receive; m.name = name; m.frustumCulled = false; return m;
}
