// SPDX-License-Identifier: MIT
// Entry point: builds the scene in stages, wires up light, camera, UI and the frame loop.
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { TIMES, U, applyTime, makeSky } from './sky.js';
import { makeMaterials } from './materials.js';
import { buildTowers } from './towers.js';
import { buildPodium } from './podium.js';
import { buildGround } from './ground.js';
import { buildVegetation } from './vegetation.js';
import { buildBackdrop } from './backdrop.js';
import { Pipeline } from './pipeline.js';
import { Player } from './player.js';
import { bakePools, nearLamps, farLights } from './evening.js';

const $ = id => document.getElementById(id), TEST = window.__TEST;                 // __TEST is set by tools/shoot.mjs only
// east, north, height (null = eye level), compass bearing, pitch, vertical field of view
export const VIEWS = {
  avenue: { label: 'Palm avenue', zh: '棕櫚大道', at: [67, 97, null, 249, 20], fov: 62 },
  gate: { label: 'Main gate', zh: '正門', at: [98, -46, null, 294, 5], fov: 48 },
  drive: { label: 'Driveway', zh: '車道', at: [81, -31.5, null, 285, 17], fov: 66 },
  court: { label: 'Under the towers', zh: '大廈樓下', at: [-3, 14.6, null, 294, 15], fov: 66 },
  sea: { label: 'Waterfront', zh: '海濱', at: [-20, 174, null, 330, 1], fov: 58 },
  high: { label: 'Flat, 12th floor', zh: '12樓單位', at: [-20, 8, 47, 32, -13], fov: 66, fly: true },
  aerial: { label: 'Aerial', zh: '高空俯瞰', at: [150, 175, 95, 232, -14], fov: 55, fly: true },
};
const QUALITY = { high: { samples: 4, shadow: 4096, ao: true, bloom: true, dpr: 1.5, density: 1 }, medium: { samples: 4, shadow: 2048, ao: true, bloom: true, dpr: 1, density: 1 }, low: { samples: 0, shadow: 1024, ao: false, bloom: false, dpr: .75, density: 1 } };

async function start() {
  let done = 0; const step = async (w, text) => { done += w; $('bar').style.width = Math.min(100, done / 8 * 100) + '%'; $('stage').textContent = text; await new Promise(r => setTimeout(r, 0)); };
  const canvas = $('view'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!TEST }); } catch { $('stage').textContent = 'This page needs WebGL 2, which this browser or device is not providing.'; return; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 16 / 9, .15, 16000); let q = TEST?.quality || 'high', fov = 62;
  await step(.2, 'Setting up light');
  const csm = new CSM({ camera, parent: scene, cascades: 3, maxFar: 260, mode: 'custom', customSplitsCallback: (n, near, far, out) => out.push(.075, .30, 1), shadowMapSize: QUALITY[q].shadow, lightDirection: new THREE.Vector3(-1, -1, 0), lightMargin: 480, lightFar: 1400, lightNear: 1 });
  csm.lights.forEach((l, i) => { l.shadow.bias = [-.00012, -.0003, -.0008][i]; l.shadow.normalBias = [.02, .06, .20][i]; l.shadow.radius = [2.2, 1.6, 1.2][i]; });
  const M = await makeMaterials(csm, step), colliders = [], proxy = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  await step(1, 'Raising the towers'); const towers = buildTowers(scene, M, colliders, proxy);
  await step(1, 'Building the clubhouse'); const { shops } = buildPodium(scene, M, colliders);
  await step(1, 'Laying roads and paving'); const { site, lamps } = buildGround(scene, M, colliders);
  await step(1, 'Planting'); const plants = buildVegetation(scene, M, site, colliders, QUALITY[q].density);
  await step(1, 'Filling in the horizon'); buildBackdrop(scene, M); scene.add(makeSky(false)); bakePools(lamps, shops); const farLamps = farLights(scene);
  await step(1, 'First light');
  // image-based lighting: the sky is rendered to a cube and prefiltered for every roughness
  const envScene = new THREE.Scene(); envScene.add(makeSky(true)); const pm = new THREE.PMREMGenerator(renderer); let env;
  const points = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xffb066, 0, 17, 1.7); l.visible = false; scene.add(l); return l; });
  let time = 'afternoon'; const pipe = new Pipeline(renderer, scene, camera), player = new Player(camera, canvas, colliders);
  const setTime = t => { time = t; const T = TIMES[t]; applyTime(T); csm.lightDirection.copy(U.uSun.value).negate(); csm.lights.forEach(l => { l.color.copy(T.sun); l.intensity = T.power; }); env?.dispose(); env = pm.fromScene(envScene, 0, .1, 100); scene.environment = env.texture; scene.environmentIntensity = T.env; pipe.outMat.uniforms.uExp.value = T.exposure; points.forEach(l => { l.visible = !!T.lamp; }); document.querySelectorAll('[data-time]').forEach(b => b.setAttribute('aria-pressed', b.dataset.time === t)); };
  const layout = () => { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, Q = QUALITY[q], d = Math.min(devicePixelRatio || 1, Q.dpr); camera.aspect = w / h; camera.fov = camera.aspect < 1.2 ? Math.min(82, fov * 1.2) : fov; camera.updateProjectionMatrix(); pipe.samples = Q.samples; pipe.ao = Q.ao; pipe.bloom = Q.bloom; renderer.setPixelRatio(1); pipe.resize(Math.round(w * d), Math.round(h * d)); csm.updateFrustums(); };
  const setQuality = v => { q = v; const s = QUALITY[v].shadow; csm.shadowMapSize = s; csm.lights.forEach(l => { l.shadow.mapSize.set(s, s); l.shadow.map?.dispose(); l.shadow.map = null; }); pipe.scale = 1; layout(); $('quality').value = v; };
  const setView = id => { const v = VIEWS[id]; fov = v.fov; player.place(...v.at, !!v.fly); layout(); showFly(); };
  const showFly = () => { $('fly').setAttribute('aria-pressed', player.fly); document.body.classList.toggle('flying', player.fly); };
  const toggleFly = () => { player.fly = !player.fly; if (!player.fly) { player.pos.y = player.eye; player.collide(); } showFly(); };
  const MODES = ['Final image 最終畫面', 'Clay 素模', 'Ambient occlusion 環境光遮蔽', 'Depth 深度', 'Wireframe 線框']; const setMode = m => { pipe.mode = m; $('mode').value = m; };
  const frame = () => { U.uTime.value = clock; player.sync(); csm.update();
    farLamps.visible = !!TIMES[time].night && pipe.mode === 0;
    if (TIMES[time].night) nearLamps(lamps, camera.position, points); else if (TIMES[time].lamp) { const c = camera.position; lamps.map(p => [(p[0] - c.x) ** 2 + (p[2] - c.z) ** 2, p]).sort((a, b) => a[0] - b[0]).slice(0, points.length).forEach(([, p], i) => { points[i].position.set(...p); points[i].intensity = 55; }); }
    renderer.info.reset(); pipe.render(); };
  let clock = 3, last = 0, avg = 16, since = 0;
  setTime('afternoon'); setQuality(q); setView('gate');
  // ---- interface ----
  const both = v => `<span>${v.label}</span><span lang="zh-HK">${v.zh}</span>`;   // every menu label is English and Cantonese side by side
  $('views').innerHTML = Object.entries(VIEWS).map(([id, v], i) => `<button data-view="${id}"><kbd>${i + 1}</kbd>${both(v)}</button>`).join(''); $('times').innerHTML = Object.entries(TIMES).map(([id, t]) => `<button data-time="${id}" aria-pressed="${id === time}">${both(t)}</button>`).join(''); $('mode').innerHTML = MODES.map((m, i) => `<option value="${i}">${m}</option>`).join('');
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.view) setView(b.dataset.view); if (b.dataset.time) setTime(b.dataset.time); b.blur(); });
  $('mode').onchange = e => { setMode(+e.target.value); e.target.blur(); }; $('quality').onchange = e => { setQuality(e.target.value); e.target.blur(); }; $('fly').onclick = toggleFly;
  // On-screen controls follow the last pointer used, so a laptop with a touch screen gets whichever suits
  let touch = false; const setRun = on => { player.run = on; $('run').setAttribute('aria-pressed', on); }, setTouch = on => { touch = on; document.body.classList.toggle('touch', on); if (!on) setRun(false); };
  setTouch(matchMedia('(pointer:coarse)').matches); addEventListener('pointerdown', e => { const on = e.pointerType === 'touch'; if (on !== touch) setTouch(on); }, true);
  // The pad is a 3 x 3 grid: edges are W A S D, corners press two keys for diagonals, and the centre is neutral
  player.touch($('pad'), (x, y) => [y < 1 / 3 ? 'KeyW' : y > 2 / 3 ? 'KeyS' : '', x < 1 / 3 ? 'KeyA' : x > 2 / 3 ? 'KeyD' : ''].filter(Boolean)); player.touch($('up'), () => ['KeyE']); player.touch($('down'), () => ['KeyQ']); $('run').onclick = () => setRun(!player.run);
  const grab = () => { player.started = true; document.body.classList.add('walking'); if (touch) return; try { canvas.requestPointerLock({ unadjustedMovement: true })?.catch?.(e => { if (e.name === 'NotSupportedError') canvas.requestPointerLock()?.catch?.(() => { }); }); } catch { /* sandbox refused: dragging still looks around */ } };
  $('go').onclick = grab; canvas.addEventListener('click', () => { if (player.started && !touch && document.pointerLockElement !== canvas && matchMedia('(pointer:fine)').matches) grab(); }); $('menu').onclick = () => { document.body.classList.toggle('walking'); }; document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) document.body.classList.remove('walking'); });
  addEventListener('keydown', e => { if (/INPUT|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return; const n = +e.key; const ids = Object.keys(VIEWS); if (n >= 1 && n <= ids.length) setView(ids[n - 1]); if (e.code === 'KeyF') toggleFly(); if (e.code === 'KeyT') { const k = Object.keys(TIMES); setTime(k[(k.indexOf(time) + 1) % k.length]); } if (e.code === 'KeyM') setMode((pipe.mode + 1) % MODES.length); });
  new ResizeObserver(() => { if (!TEST) layout(); }).observe(canvas);
  if (TEST) { window.__sv = { THREE, scene, camera, player, renderer, pipe, setView, setTime, setQuality, setMode, layout, towers, plants, colliders, site, frame: t => { clock = t ?? clock; frame(); }, fov: f => { fov = f; layout(); } }; $('load').remove(); window.__ready = true; return; }
  frame(); $('load').classList.add('gone'); $('go').disabled = false; setTimeout(() => $('load').remove(), 700);
  // Dynamic resolution: if the GPU cannot hold ~45 fps, lower the internal resolution before anything else
  renderer.setAnimationLoop(t => { const dt = Math.min(.05, (t - last) / 1000 || .016), raw = t - last; last = t; clock += dt; avg += (Math.min(raw, 400) - avg) * (raw > 200 ? .25 : .05);   // capped, so returning to a hidden tab does not look like a slow GPU
    since += dt; player.update(dt); frame();
    if (since > 1.5) { const s = pipe.scale; let n = s; if (avg > 24 && s > .55) n = Math.max(.55, s - .12); else if (avg > 34 && s <= .55 && q !== 'low') { setQuality(q === 'high' ? 'medium' : 'low'); avg = 16; since = 0; return; } else if (avg < 14 && s < 1) n = Math.min(1, s + .06); if (n !== s) { pipe.scale = n; layout(); } since = 0; $('fps').textContent = `${Math.round(1000 / avg)} fps 每秒格數, ${Math.round(pipe.scale * 100)}% resolution 解像度`; } });
}
start().catch(e => { console.error(e); const s = document.getElementById('stage'); if (s) s.textContent = 'Could not start: ' + e.message; window.__error = String(e.stack || e); });
