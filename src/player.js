// SPDX-License-Identifier: MIT
// First-person controls: pointer lock with a drag fallback, WASD (keyboard or on-screen pad), sprint, fly mode, and circle-vs-shape collision.
import * as THREE from 'three';
import { inside, edge, clamp } from './util.js';

export class Player {
  constructor(camera, dom, colliders) {
    Object.assign(this, { camera, dom, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, eye: 1.68, fly: false, run: false, keys: {}, walked: 0 }); this.grid = new Map();
    // Uniform 6 m hash grid so each step tests a handful of shapes rather than all of them
    for (const c of colliders) { const b = c.c ? [c.c[0] - c.r, c.c[1] - c.r, c.c[0] + c.r, c.c[1] + c.r] : [Math.min(...c.poly.map(p => p[0])), Math.min(...c.poly.map(p => p[1])), Math.max(...c.poly.map(p => p[0])), Math.max(...c.poly.map(p => p[1]))]; if (c.poly) c.poly = c.poly.slice();
      for (let x = Math.floor((b[0] - 1) / 6); x <= Math.floor((b[2] + 1) / 6); x++) for (let y = Math.floor((b[1] - 1) / 6); y <= Math.floor((b[3] + 1) / 6); y++) { const k = x + ',' + y; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(c); } }
    const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    addEventListener('keydown', e => { if (typing(e)) return; this.keys[e.code] = true; if (/^(Arrow|Space)/.test(e.code) && this.active) e.preventDefault(); }); addEventListener('keyup', e => { this.keys[e.code] = false; }); addEventListener('blur', () => { this.keys = {}; });
    const look = (dx, dy, k) => { this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k, -1.5, 1.5); };
    // While the pointer is locked, browsers sometimes report one huge false movement (often followed by its reverse) as they re-centre the hidden cursor.
    // Drop a jump far beyond the recent pace, unless the next event carries on the same way: then it is a real flick.
    let pace = 0, odd = null; const glitch = (x, y) => { const n = Math.hypot(x, y); if (n > 120 && n > pace * 6 && !(odd && x * odd[0] + y * odd[1] > 0)) { odd = [x, y]; return true; } odd = null; pace += (n - pace) * .3; return false; };
    document.addEventListener('mousemove', e => { if (document.pointerLockElement === dom && !glitch(e.movementX, e.movementY)) look(e.movementX, e.movementY, .0021); });
    let last = null, id = null; document.addEventListener('pointerlockchange', () => { pace = 0; odd = last = null; });   // only the first finger looks, so a second one on the canvas cannot make the view jump
    dom.addEventListener('pointerdown', e => { if (document.pointerLockElement !== dom && (!last || e.pointerId === id)) { last = [e.clientX, e.clientY]; id = e.pointerId; dom.setPointerCapture?.(e.pointerId); } });
    dom.addEventListener('pointermove', e => { if (e.pointerId === id && !e.buttons) last = null; if (last && e.pointerId === id && document.pointerLockElement !== dom) { look(e.clientX - last[0], e.clientY - last[1], .0042); last = [e.clientX, e.clientY]; } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) dom.addEventListener(n, e => { if (e.pointerId === id) last = null; });
  }
  /** Touch control: while a finger is on `el`, hold the key codes that `pick(x, y)` returns for its position (0..1 across and down). */
  touch(el, pick) {
    const held = new Map(), set = (e, codes) => { const old = held.get(e.pointerId) || []; if (codes) held.set(e.pointerId, codes); else held.delete(e.pointerId);
      const now = [...held.values()].flat(); for (const c of old) if (!now.includes(c)) this.keys[c] = false; for (const c of now) this.keys[c] = true; el.dataset.held = now.join(' '); };
    const at = e => { const r = el.getBoundingClientRect(); set(e, pick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); at(e); }); el.addEventListener('pointermove', e => { if (held.has(e.pointerId)) at(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (held.has(e.pointerId)) set(e, null); }); el.addEventListener('contextmenu', e => e.preventDefault());
  }
  get active() { return this.started; }
  /** Heading is a compass bearing in degrees; pitch in degrees. */
  place(e, n, h, bearing, pitch = 0, fly = false) { this.pos.set(e, h ?? this.eye, -n); this.yaw = -bearing * Math.PI / 180; this.pitch = pitch * Math.PI / 180; this.vel.set(0, 0, 0); this.fly = fly; this.sync(); }
  sync() { this.camera.position.copy(this.pos); if (!this.fly) this.camera.position.y += Math.sin(this.walked * 3.9) * .018 * Math.min(1, this.vel.length() / 2); this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.camera.updateMatrixWorld(); }
  collide() {
    const R = .36; for (let it = 0; it < 3; it++) { const e = this.pos.x, n = -this.pos.z, list = this.grid.get(Math.floor(e / 6) + ',' + Math.floor(n / 6)); if (!list) return; let hit = false;
      for (const c of list) { const x = this.pos.x, y = -this.pos.z;
        if (c.c) { const dx = x - c.c[0], dy = y - c.c[1], d = Math.hypot(dx, dy) || 1e-4, m = c.r + R; if (d < m) { this.pos.x = c.c[0] + dx / d * m; this.pos.z = -(c.c[1] + dy / d * m); hit = true; } continue; }
        let best = 1e9, q = null; c.poly.forEach((a, i) => { const b = c.poly[(i + 1) % c.poly.length], g = edge(a, b), t = clamp((x - a[0]) * g.d[0] + (y - a[1]) * g.d[1], 0, g.L), p = [a[0] + g.d[0] * t, a[1] + g.d[1] * t], d = Math.hypot(x - p[0], y - p[1]); if (d < best) { best = d; q = p; } });
        const isIn = inside(c.poly, x, y); if (!isIn && best >= R) continue; const s = isIn ? -1 : 1, d = best || 1e-4; const ox = (x - q[0]) / d * s, oy = (y - q[1]) / d * s; this.pos.x = q[0] + ox * R * 1.001; this.pos.z = -(q[1] + oy * R * 1.001); hit = true; }
      if (!hit) return; }
  }
  update(dt) {
    const k = this.keys, f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), run = this.run || k.ShiftLeft || k.ShiftRight, sp = this.fly ? (run ? 45 : 14) : run ? 5.6 : 2.6;
    const want = new THREE.Vector3(s, 0, -f); if (want.lengthSq()) want.normalize(); if (this.fly) want.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); else want.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw); if (this.fly) want.y += (k.KeyE || k.Space ? 1 : 0) - (k.KeyQ ? 1 : 0);
    this.vel.lerp(want.multiplyScalar(sp), 1 - Math.exp(-dt * 9)); const steps = Math.max(1, Math.ceil(this.vel.length() * dt / .2));   // sub-step so sprinting cannot tunnel through a wall
    for (let i = 0; i < steps; i++) { this.pos.addScaledVector(this.vel, dt / steps); if (!this.fly) this.collide(); }
    if (this.fly) this.pos.y = clamp(this.pos.y, 1, 320); else { this.pos.y = this.eye; this.pos.x = clamp(this.pos.x, -165, 128); this.pos.z = -clamp(-this.pos.z, -92, 175); this.walked += this.vel.length() * dt; } this.sync();
  }
}
