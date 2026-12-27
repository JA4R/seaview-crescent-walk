// SPDX-License-Identifier: MIT
// All surface materials. MeshStandardMaterial supplies the physically based lighting; small GLSL
// patches add what it lacks: large-scale dirt, per-window variation, wind and light through leaves.
import * as THREE from 'three';
import { recipes, leafCard, paint } from './textures.js';
import { U } from './sky.js';
import { POOL } from './evening.js';

let csm;
/** Register a material with the cascaded shadow system, then chain our own shader patch after it. */
function use(mat, key = '', patch) {
  csm.setupMaterial(mat); const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => { base.call(mat, s, r); Object.assign(s.uniforms, { uTime: U.uTime, uLamp: U.uLamp, uNight: U.uNight, uPool: U.uPool, uPoolBox: U.uPoolBox, uNear: U.uNear }); patch?.(s); };
  mat.customProgramCacheKey = () => key; return mat;
}
const WORLD_V = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 w=vec4(transformed,1.);
  #ifdef USE_INSTANCING
  w=instanceMatrix*w;
  #endif
  vWP=(modelMatrix*w).xyz; }`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;uniform float uLamp,uTime;\nfloat H2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}float N2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(H2(i),H2(i+vec2(1,0)),f.x),mix(H2(i+vec2(0,1)),H2(i+vec2(1,1)),f.x),f.y);}'); };

/** Evening light pools from evening.js. Floors catch all of it, upright surfaces a share. */
const pooled = (level, patch = WORLD_V) => s => { patch(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + POOL).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if(uNight>.5)reflectedLight.indirectDiffuse+=pools(vWP)*${level.toFixed(2)}*diffuseColor.rgb*RECIPROCAL_PI;`); };

/** Tiling breaks at a distance, so modulate with metre-scale noise in world space; walls also get rain streaks. */
const grime = (floor, streak) => s => { WORLD_V(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float g=${floor ? 'N2(vWP.xz*.23)*.6+N2(vWP.xz*1.1)*.4' : 'N2(vec2(vWP.x+vWP.z,vWP.y)*.35)*.6+N2(vec2((vWP.x+vWP.z)*2.7,vWP.y*.22))*.4'};
  diffuseColor.rgb*=mix(${(1 - streak).toFixed(2)},${(1 + streak * .35).toFixed(2)},g); }`); };

/** Tower glazing: every pane gets its own tint, curtain, tilt and (after sunset) lamp. */
const pane = s => { WORLD_V(s);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <color_fragment>', `
    vec3 hp=fract(sin(floor(vColor.rgb*97.+.5)*vec3(12.71,31.17,7.47)+floor(vWP.y/2.75)*vec3(12.98,78.23,37.72))*43758.5453);
    float curtain=step(.58,hp.y);
    diffuseColor.rgb=mix(mix(vec3(.11,.25,.24),vec3(.25,.45,.42),hp.x),vec3(.50,.58,.55),curtain*.55*hp.z);`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.72,.40,curtain);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=normalize(normal+(viewMatrix*vec4(hp-.5,0.)).xyz*.05);')
    .replace('#include <emissivemap_fragment>', `if(uNight<.5)totalEmissiveRadiance+=uLamp*step(.80,hp.z)*mix(vec3(1.,.62,.30),vec3(1.,.80,.52),hp.x)*(.10+.32*hp.y);
      else{ vec3 bulb=hp.x<.72?mix(vec3(1.,.50,.20),vec3(1.,.74,.44),hp.x/.72):vec3(.80,.92,1.);      // mostly warm bulbs, some cool tubes
        float h=fract(vWP.y/2.75),tv=step(.965,hp.y)*(.6+.4*N2(vec2(uTime*3.,hp.x*91.)));             // brighter towards the ceiling; a few rooms lit only by a television
        totalEmissiveRadiance+=step(.56,hp.z)*mix(bulb*(.06+.60*hp.y*hp.y)*mix(.65,1.25,h),vec3(.22,.36,.75)*.5*tv,step(.965,hp.y)); }`); };

/** Foliage: wind sway in the vertex shader, and sunlight leaking through the back of the leaf. */
const leafy = (amp, trans) => s => { WORLD_V(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlex;uniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { vec3 o=vec3(0.);
    #ifdef USE_INSTANCING
    o=instanceMatrix[3].xyz;
    #endif
    float ph=dot(o.xz,vec2(.13,.17)),gust=.6+.4*sin(uTime*.37+ph);
    transformed.xz+=aFlex*${amp.toFixed(3)}*gust*vec2(sin(uTime*1.3+ph*3.+position.y*.4),cos(uTime*1.05+ph*2.+position.x*.5));
    transformed+=aFlex*${(amp * .28).toFixed(3)}*sin(uTime*vec3(4.1,3.3,4.7)+position.zxy*2.3+ph*9.); }`);
  const lit = THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float ndlRaw=dot(geometryNormal,directLight.direction);float dotNL=saturate(ndlRaw);
    reflectedLight.directDiffuse+=directLight.color*saturate(.35-ndlRaw*.65)*${trans.toFixed(2)}*material.diffuseColor*vec3(1.15,1.25,.45)*RECIPROCAL_PI;`);
  if (lit === THREE.ShaderChunk.lights_physical_pars_fragment) console.warn('leaf translucency patch did not apply');
  s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', lit)
    // do not flip normals on back faces: canopy normals already point away from the crown's centre
    .replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };

export async function makeMaterials(_csm, step) {
  csm = _csm; const T = {}; const names = Object.keys(recipes);
  for (const k of names) { T[k] = recipes[k](); await step(1 / names.length, 'Baking textures'); }
  const std = (tex, o = {}, key = 'std', patch) => use(new THREE.MeshStandardMaterial({ vertexColors: true, ...(tex || {}), ...o }), key, patch);
  const F = pooled(1, grime(true, .30)), W = pooled(.45, grime(false, .20)), W2 = pooled(.45, grime(false, .34)), trunk = pooled(.5), M = {};
  M.cobble = std(T.cobble, {}, 'F', F); M.brick = std(T.brick, {}, 'F', F); M.asphalt = std(T.asphalt, {}, 'F', F); M.grass = std(T.grass, {}, 'F', F); M.soil = std(T.soil, {}, 'F', F); M.paving = std(T.panel, { color: 0xb9b7b2 }, 'F', F);
  M.concrete = std(T.concrete, {}, 'W', W); M.panel = std(T.panel, {}, 'W', W); M.mosaic = std(T.mosaic, {}, 'W', W); M.pebble = std(T.pebble, {}, 'W2', W2); M.rubble = std(T.rubble, {}, 'W', W); M.lattice = std(T.lattice, {}, 'W', W);
  M.paint = std(null, { roughness: .55 }); M.metal = std(null, { roughness: .38, metalness: .75 }); M.dark = std(null, { roughness: .6, color: 0xffffff });
  M.line = std(null, { roughness: .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.pane = std(null, { roughness: .07, envMapIntensity: 1.15 }, 'pane', pane);
  M.glass = std(null, { color: 0x20302e, roughness: .04, metalness: .1, transparent: true, opacity: .34, depthWrite: false, envMapIntensity: 1.5 });
  M.rail = std(null, { color: 0x9cc4bd, roughness: .06, transparent: true, opacity: .26, depthWrite: false, side: THREE.DoubleSide });
  M.pool = std({ normalMap: T.ripple.normalMap }, { color: 0x2b9fc9, roughness: .06 }, 'pool', s => { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=uNight*vec3(.008,.085,.115);'); });   // underwater lights
  M.glow = use(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x000000, emissive: 0xffffff }), 'glow', s => { WORLD_V(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vColor.rgb*(1.1+uLamp*3.2);'); });
  M.lampGlass = use(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xd8d2c0, emissive: 0xffffff, roughness: .3 }), 'lampG', s => { WORLD_V(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vec3(1.,.66,.34)*uLamp*6.;'); });
  M.palmBark = std(T.palmBark, {}, 'trunk', trunk); M.bark = std(T.bark, {}, 'trunk', trunk);
  M.frond = std(null, { color: 0xbdd6a0, side: THREE.DoubleSide, roughness: .9, envMapIntensity: .7 }, 'frond', pooled(.35, leafy(.20, .55)));
  const leaf = (map, tr = .8) => std({ map }, { side: THREE.DoubleSide, roughness: .8, alphaTest: .42, alphaToCoverage: true }, 'leaf' + tr, s => { pooled(.35, leafy(.05, tr))(s);
    // Averaging alpha into mip levels makes far-off crowns go bald; boost it back by the mip level in use
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec2 t=vMapUv*256.;float lod=.5*log2(max(dot(dFdx(t),dFdx(t)),dot(dFdy(t),dFdy(t))));diffuseColor.a*=1.+max(0.,lod)*.32; }`); });
  M.leafA = leaf(leafCard(3)); M.leafB = leaf(leafCard(8, { leaf: [84, 112, 40], long: 1.2 })); M.hedge = leaf(leafCard(5, { leaf: [74, 108, 34], long: .62, count: 90 }), .6);
  M.blade = std(null, { side: THREE.DoubleSide, roughness: .7 }, 'blade', pooled(.7, leafy(.05, .7)));
  // Distant buildings: one painted window grid, 3.2 m x 2.8 m per bay
  const fac = paint(256, 256, (g) => { g.fillStyle = '#d9d6cd'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const k = (x * 7 + y * 13) % 5; g.fillStyle = `hsl(178,${18 + k * 3}%,${27 + k * 5}%)`; g.fillRect(x * 64 + 7, y * 64 + 12, 50, 34); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x * 64 + 31, y * 64 + 12, 2, 34); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x * 64, y * 64 + 58, 64, 4); } });
  fac.wrapS = fac.wrapT = THREE.RepeatWrapping; fac.repeat.set(1 / 12.8, 1 / 11.2); M.far = std({ map: fac }, { roughness: .45 }, 'far', s => { WORLD_V(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `
    if(uNight>.5){ vec3 dx=dFdx(vWP),dy=dFdy(vWP),fn=normalize(cross(dx,dy)); if(abs(fn.y)<.5){                 // walls only; the roof shares the texture
      vec2 g=vMapUv*4.,c=floor(g),f=fract(g),in2=step(vec2(.12,.29),f)*step(f,vec2(.88,.80));
      vec3 t=normalize(vec3(fn.z,0.,-fn.x));float sg=sign(dot(dx,t)*dFdx(vMapUv.x)+dot(dy,t)*dFdy(vMapUv.x));   // step to the middle of this window, so all of it hashes alike
      vec2 w=(vWP+t*sg*(.5-f.x)*3.2).xz;float a=H2(floor(w*.7)+c.y*vec2(7.,13.)),b=H2(floor(w*.7)+c.y*3.+41.),px=max(fwidth(g.x),fwidth(g.y));
      float lit=mix(in2.x*in2.y*step(.52,a)*(.12+.75*b*b),.075,smoothstep(.5,1.3,px));                         // fades to an average before windows get smaller than a pixel
      totalEmissiveRadiance+=lit*(b<.75?mix(vec3(1.,.52,.22),vec3(1.,.76,.46),b/.75):vec3(.80,.92,1.)); } }`); });
  const hill = std(null, { roughness: 1 }, 'hill', s => { WORLD_V(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb*=.55+.9*(N2(vWP.xz*.012)*.5+N2(vWP.xz*.06)*.5);'); }); M.hill = hill;
  M.sign = (tex, o = {}) => use(new THREE.MeshStandardMaterial({ map: tex, roughness: .5, ...o }), 'sign');
  const lightbox = k => s => { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance+=uNight*diffuseColor.rgb*${k.toFixed(2)};`); };
  M.shopSign = tex => use(new THREE.MeshStandardMaterial({ map: tex, roughness: .5 }), 'shopSign', lightbox(.85));
  M.mural = (tex) => use(new THREE.MeshStandardMaterial({ map: tex, roughness: .12, emissiveMap: tex, emissive: 0x111111 }), 'mural', lightbox(.70));
  return M;
}
