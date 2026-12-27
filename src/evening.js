// SPDX-License-Identifier: MIT
// Evening only: light pools under every lamp and shop front, and the lights of the airport across the water.
import * as THREE from 'three';
import { U } from './sky.js';
import { WATER } from './ground.js';
import { edge, clamp, rng } from './util.js';

export const LAMP = { power: 55, reach: 17, decay: 1.7 };   // the point lights in main.js use the same numbers, so near and far lamps match

// Same falloff as a three.js point light, as light arriving on level ground h metres below the lamp
const onGround = (d2, h) => { const d = Math.sqrt(d2 + h * h), w = Math.max(0, 1 - (d / LAMP.reach) ** 4); return LAMP.power * d ** -LAMP.decay * w * w * h / d; };

/** Only five lamps can be real lights, so all of them are also baked into one map of the ground: red is lamps, green is shop fronts. */
export function bakePools(lamps, shops) {
  const m = LAMP.reach + 1, cell = .5, xs = [...lamps.map(l => l[0]), ...shops.flat().map(p => p[0])], zs = [...lamps.map(l => l[2]), ...shops.flat().map(p => -p[1])];
  const x0 = Math.min(...xs) - m, z0 = Math.min(...zs) - m, W = Math.ceil((Math.max(...xs) + m - x0) / cell), H = Math.ceil((Math.max(...zs) + m - z0) / cell), sum = new Float32Array(W * H * 2);
  const splat = (ax, az, bx, bz, r, ch, f) => { for (let j = Math.max(0, Math.floor((az - r - z0) / cell)); j < Math.min(H, (bz + r - z0) / cell); j++) for (let i = Math.max(0, Math.floor((ax - r - x0) / cell)); i < Math.min(W, (bx + r - x0) / cell); i++) sum[(j * W + i) * 2 + ch] += f(x0 + (i + .5) * cell, z0 + (j + .5) * cell); };
  for (const [x, h, z] of lamps) splat(x, z, x, z, LAMP.reach, 0, (u, v) => onGround((u - x) ** 2 + (v - z) ** 2, h));
  for (const [a, b] of shops) { const e = edge(a, b); splat(Math.min(a[0], b[0]), Math.min(-a[1], -b[1]), Math.max(a[0], b[0]), Math.max(-a[1], -b[1]), 12, 1, (u, v) => {
    const dx = u - a[0], dy = -v - a[1], o = dx * e.o[0] + dy * e.o[1], s = dx * e.d[0] + dy * e.d[1]; if (o < -.3) return 0; const past = Math.max(0, -s, s - e.L); return 2.6 * Math.exp(-Math.max(0, o) / 2.8 - (past / (1 + Math.max(0, o) * .6)) ** 2); }); }
  const data = new Uint16Array(sum.length); sum.forEach((v, i) => { data[i] = THREE.DataUtils.toHalfFloat(v); });
  const t = new THREE.DataTexture(data, W, H, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  U.uPool.value = t; U.uPoolBox.value.set(x0, z0, 1 / (W * cell), 1 / (H * cell));
}

/** Share the five real lights between the nearest lamps. Each fades out before a nearer lamp takes over, so no pool ever pops. */
export function nearLamps(lamps, eye, lights) {
  const near = lamps.map(p => [Math.hypot(p[0] - eye.x, p[2] - eye.z), p]).sort((a, b) => a[0] - b[0]), limit = near[lights.length]?.[0] ?? 1e9;
  lights.forEach((l, i) => { const [d, p] = near[i], w = clamp((limit - d) / 5, 0, 1); l.position.set(...p); l.intensity = LAMP.power * w; U.uNear.value[i].set(...p, w); });
}

/** GLSL for surfaces: baked pools minus whatever the five real lights already add. `level` is how much of it a surface catches. */
export const POOL = /* glsl */`
uniform float uNight;uniform sampler2D uPool;uniform vec4 uPoolBox,uNear[5];
vec3 pools(vec3 p){
  vec2 e=texture2D(uPool,(p.xz-uPoolBox.xy)*uPoolBox.zw).rg;
  for(int i=0;i<5;i++){vec3 v=vec3(uNear[i].x-p.x,uNear[i].y,uNear[i].z-p.z);float d=length(v),w=max(0.,1.-pow(d/${LAMP.reach.toFixed(1)},4.));e.r-=uNear[i].w*${LAMP.power.toFixed(1)}*pow(d,-${LAMP.decay.toFixed(2)})*w*w*v.y/d;}
  return (max(e.r,0.)*vec3(1.,.434,.133)+e.g*vec3(1.,.70,.42))*(1.-smoothstep(3.5,8.,p.y));
}`;

/** Airport and island lights: points a couple of pixels wide, slightly in front of the buildings in backdrop.js. */
export function farLights(scene) {
  const r = rng(77), pos = [], col = [], add = (e, n, h, c, k) => { pos.push(e, WATER + h, -n); col.push(c[0] * k, c[1] * k, c[2] * k); }, amber = [1, .55, .22], white = [1, .88, .70], cool = [.75, .88, 1];
  for (const [e, n, w, h, count] of [[-1500, 930, 680, 24, 150], [-900, 925, 250, 32, 70], [-600, 862, 112, 36, 45], [-2200, 985, 480, 20, 70], [900, 1610, 290, 20, 45]]) for (let i = 0; i < count; i++) add(e + r.range(-.5, .5) * w, n - 8, Math.ceil(r() * h / 4) * 4 - 1, r.pick([white, white, cool, amber]), r.range(.5, 1.8));   // terminal windows, in storeys
  for (let e = -2950; e < -420; e += 46) add(e + r.range(-6, 6), 780, 13, amber, r.range(1.4, 2.4)); for (let e = 0; e < 1450; e += 58) add(e + r.range(-8, 8), 1530, 11, amber, r.range(1.2, 2));                       // road and apron lamps
  for (let e = -2900; e < -450; e += 92) add(e, 770, 7, [.25, .5, 1], 1.3); for (const e of [-1210, -640]) add(e, 900, 44, [1, .08, .04], 3.5);                                                                          // taxiway edge, mast tops
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime;varying vec3 vC;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(4200./-p.z,2.,5.);vC=color*(.85+.15*sin(uTime*2.3+position.x*7.));}',
    fragmentShader: 'varying vec3 vC;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(vC*smoothstep(.5,.1,length(q)),1.);}' });
  const p = new THREE.Points(g, m); p.name = 'far lights'; p.frustumCulled = false; p.visible = false; scene.add(p); return p;
}
