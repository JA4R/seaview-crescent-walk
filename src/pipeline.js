// SPDX-License-Identifier: MIT
// Post-processing, written out by hand so every step is readable:
//   scene (HDR, MSAA) -> ambient occlusion from depth -> blur -> bloom pyramid -> haze + tone map + grade
import * as THREE from 'three';
import { SKY, U } from './sky.js';

const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = `uniform sampler2D tDepth;uniform mat4 uInvP;uniform vec2 uNF;
float rawD(vec2 uv){return texture2D(tDepth,uv).x;}
vec3 viewPos(vec2 uv){vec4 p=uInvP*vec4(vec3(uv,rawD(uv))*2.-1.,1.);return p.xyz/p.w;}`;

export class Pipeline {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera, samples: 4, ao: true, bloom: true, mode: 0, scale: 1 });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const S = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    const cam = this.cam = { tDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() } }; const px = this.px = { value: new THREE.Vector2() };
    this.aoMat = S(DEPTH + `uniform vec2 px;uniform mat4 uP;varying vec2 vUv;
      float n1(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}      // interleaved gradient noise
      void main(){ if(rawD(vUv)>=.9999999){gl_FragColor=vec4(1.);return;}
        vec3 P=viewPos(vUv);vec2 e=px*2.;
        vec3 r=viewPos(vUv+vec2(e.x,0.))-P,l=P-viewPos(vUv-vec2(e.x,0.)),t=viewPos(vUv+vec2(0.,e.y))-P,b=P-viewPos(vUv-vec2(0.,e.y));
        vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));                  // normal from the flatter neighbour on each axis
        float a=n1(gl_FragCoord.xy)*6.2832,occ=0.,R=1.9,rs=min(R*uP[1][1]/-P.z*.5,.22);
        for(int i=0;i<14;i++){ float k=(float(i)+.5)/14.;float th=a+float(i)*2.39996;
          vec2 o=vec2(cos(th)*uP[0][0]/uP[1][1],sin(th))*rs*k*k; vec3 v=viewPos(vUv+o)-P;float d=dot(v,v);
          occ+=max(0.,dot(v,N)-.012-.0016*-P.z)/(d+.08)*sqrt(d)*smoothstep(R*R*1.6,R*R*.3,d); }
        gl_FragColor=vec4(vec3(mix(pow(max(0.,1.-occ/14.*2.1),1.25),1.,smoothstep(90.,170.,-P.z))),1.); }`, { ...cam, px, uP: { value: new THREE.Matrix4() } });
    this.blurMat = S(DEPTH + `uniform sampler2D tAO;uniform vec2 px;varying vec2 vUv;void main(){float z=viewPos(vUv).z,s=0.,w=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 u=vUv+vec2(x,y)*px*2.;float k=exp(-abs(viewPos(u).z-z)*6./max(1.,-z*.12));s+=texture2D(tAO,u).r*k;w+=k;}gl_FragColor=vec4(vec3(s/w),1.);}`, { ...cam, px, tAO: { value: null } });
    this.downMat = S(`uniform sampler2D tex;uniform vec2 q;uniform float first;varying vec2 vUv;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)c+=min(texture2D(tex,vUv+q*(vec2(i&1,i>>1)*2.-1.)).rgb,vec3(24.));c*=.25;if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(1.1,3.2,l);}gl_FragColor=vec4(c,1.);}`, { tex: { value: null }, q: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upMat = S(`uniform sampler2D tex;uniform vec2 q;varying vec2 vUv;void main(){vec3 c=texture2D(tex,vUv).rgb*4.;for(int i=0;i<4;i++){c+=texture2D(tex,vUv+q*(vec2(i&1,i>>1)*2.-1.)).rgb;}gl_FragColor=vec4(c/8.*.8,1.);}`, { tex: { value: null }, q: { value: new THREE.Vector2() } }); this.upMat.blending = THREE.AdditiveBlending; this.upMat.transparent = true;
    this.outMat = S(SKY + DEPTH + `uniform sampler2D tScene,tAO,tBloom;uniform mat4 uCamW;uniform vec3 uCamP;uniform float uExp,uHaze,uMode,uBloom,uAO;varying vec2 vUv;
      // ACES filmic fit by Stephen Hill, as shipped in three.js (MIT, see THIRD_PARTY_NOTICES.md)
      vec3 aces(vec3 c){c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
      vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
      void main(){ vec3 c=texture2D(tScene,vUv).rgb;float d=rawD(vUv);vec3 P=viewPos(vUv);float ao=uAO>.5?texture2D(tAO,vUv).r:1.;
        if(uMode>2.5){gl_FragColor=vec4(vec3(pow(clamp(-P.z/180.,0.,1.),.5)),1.);return;}  if(uMode>1.5){gl_FragColor=vec4(vec3(ao),1.);return;}
        vec3 dir=normalize(mat3(uCamW)*P);
        if(d<.9999999){ float lum=dot(c,vec3(.3,.6,.1)); c*=mix(ao,1.,smoothstep(.5,2.2,lum)*.6);      // occlusion mostly hides ambient light, so spare sunlit pixels
          float D=length(P),y0=uCamP.y,y1=y0+dir.y*D,H=420.,k=abs(y1-y0)<1.?exp(-y0/H):H/(y1-y0)*(exp(-y0/H)-exp(-y1/H));  // exponential haze, integrated along the ray
          float f=1.-exp(-D*k*.000185*uHaze);vec3 hz=air(normalize(vec3(dir.x,max(dir.y,.03),dir.z)));c=mix(c,hz,f); }
        if(uBloom>.5)c+=texture2D(tBloom,vUv).rgb*mix(.055,.095,uNight);
        c*=uExp;vec2 q=vUv-.5;c*=1.-dot(q,q)*.42;c=aces(c*1.35);
        float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.12);c=mix(c,c*c*(3.-2.*c),.16);c=mix(c,c*vec3(1.03,1.,.955),smoothstep(.25,.9,l));   // slight warmth in the highlights
        if(uNight>.5)c=mix(c,l*vec3(.74,.92,1.42),(1.-smoothstep(.0,.16,l))*.5);                                                                    // eyes lose colour in the dark, blue last
        c=srgb(clamp(c,0.,1.));c+=(h21(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014;gl_FragColor=vec4(c,1.); }`,
      { ...U, ...cam, tScene: { value: null }, tAO: { value: null }, tBloom: { value: null }, uCamW: { value: camera.matrixWorld }, uCamP: { value: camera.position }, uExp: { value: 1 }, uMode: { value: 0 }, uBloom: { value: 1 }, uAO: { value: 1 } });
    this.clay = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: .9, side: THREE.DoubleSide }); this.wire = new THREE.MeshBasicMaterial({ color: 0x9fe8d8, wireframe: true });
  }
  resize(w, h) {
    const W = Math.max(2, Math.floor(w * this.scale)), H = Math.max(2, Math.floor(h * this.scale)); this.renderer.setSize(w, h, false); this.targets?.forEach(t => { t.depthTexture?.dispose(); t.dispose(); });
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; const T = (a, b, x = {}) => new THREE.WebGLRenderTarget(Math.max(1, a), Math.max(1, b), { ...o, ...x });
    const dt = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter; this.main = T(W, H, { depthBuffer: true, samples: this.samples, depthTexture: dt });
    this.aoA = T(W >> 1, H >> 1, { type: THREE.UnsignedByteType }); this.aoB = T(W >> 1, H >> 1, { type: THREE.UnsignedByteType }); this.mips = Array.from({ length: 6 }, (_, i) => T(W >> (i + 1), H >> (i + 1))); this.targets = [this.main, this.aoA, this.aoB, ...this.mips]; this.px.value.set(1 / W, 1 / H); this.size = [W, H];
  }
  pass(mat, target, clear = true) { this.quad.material = mat; const r = this.renderer; r.setRenderTarget(target); const a = r.autoClear; r.autoClear = clear; r.render(this.qs, this.ortho); r.autoClear = a; }
  render() {
    const { renderer: r, camera: c, main } = this, m = this.mode;            // 0 final, 1 clay, 2 AO, 3 depth, 4 wireframe
    this.scene.overrideMaterial = m === 1 ? this.clay : m === 4 ? this.wire : null; r.setRenderTarget(main); r.render(this.scene, c); this.scene.overrideMaterial = null;
    this.cam.tDepth.value = main.depthTexture; this.cam.uInvP.value.copy(c.projectionMatrixInverse); this.aoMat.uniforms.uP.value.copy(c.projectionMatrix);
    if (this.ao) { this.pass(this.aoMat, this.aoA); this.blurMat.uniforms.tAO.value = this.aoA.texture; this.pass(this.blurMat, this.aoB); }
    if (this.bloom) { let src = main; this.mips.forEach((t, i) => { const u = this.downMat.uniforms; u.tex.value = src.texture; u.q.value.set(.5 / t.width, .5 / t.height); u.first.value = i ? 0 : 1; this.pass(this.downMat, t); src = t; });
      for (let i = this.mips.length - 1; i > 0; i--) { const u = this.upMat.uniforms, t = this.mips[i]; u.tex.value = t.texture; u.q.value.set(1 / t.width, 1 / t.height); this.pass(this.upMat, this.mips[i - 1], false); } }
    const u = this.outMat.uniforms; u.tScene.value = main.texture; u.tAO.value = this.aoB.texture; u.tBloom.value = this.mips[0].texture; u.uMode.value = m === 2 ? 2 : m === 3 ? 3 : 0; u.uAO.value = this.ao && m !== 4 ? 1 : 0; u.uBloom.value = this.bloom ? 1 : 0; this.pass(this.outMat, null);
  }
}
