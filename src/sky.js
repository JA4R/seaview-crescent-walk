// SPDX-License-Identifier: MIT
// One analytic sky, shared by the dome, the sea's reflections, the haze and the environment map.
// Because all four read the same function, reflections and fog always agree with what is overhead.
import * as THREE from 'three';

const deg = Math.PI / 180;
const dir = (az, el) => new THREE.Vector3(Math.sin(az * deg) * Math.cos(el * deg), Math.sin(el * deg), -Math.cos(az * deg) * Math.cos(el * deg));
const C = (r, g, b) => new THREE.Color(r, g, b);          // linear HDR values, not sRGB

// Sun bearings are real for Hong Kong in mid-June (solved from latitude 22.3 N, declination 23.4 N).
export const TIMES = {
  afternoon: { label: 'Late afternoon', zh: '下晝', az: 287, el: 22, sun: C(1, .77, .50), power: 5.6, zenith: C(.15, .33, .66), horizon: C(.78, .84, .88), glow: C(1.5, .95, .52), cloud: C(1.25, 1.12, 1.0), cover: .50, env: .95, haze: 1.0, exposure: 1.12, lamp: 0 },
  morning: { label: 'Morning', zh: '朝早', az: 76, el: 31, sun: C(1, .90, .74), power: 5.6, zenith: C(.13, .33, .72), horizon: C(.72, .84, .95), glow: C(1.1, .95, .75), cloud: C(1.3, 1.28, 1.25), cover: .52, env: .95, haze: .8, exposure: 1.0, lamp: 0 },
  dusk: { label: 'Dusk', zh: '黃昏', az: 293, el: 4, sun: C(1, .48, .26), power: .9, zenith: C(.10, .20, .38), horizon: C(.62, .50, .52), glow: C(1.25, .55, .30), cloud: C(.55, .42, .45), cover: .42, env: 1.0, haze: 1.1, exposure: 1.7, lamp: 1 },
};
export const U = {   // uniforms shared by reference everywhere
  uTime: { value: 0 }, uSun: { value: dir(287, 22) }, uSunCol: { value: C(1, 1, 1) }, uZen: { value: C(0, 0, 0) }, uHor: { value: C(0, 0, 0) }, uGlow: { value: C(0, 0, 0) },
  uCloud: { value: C(1, 1, 1) }, uCover: { value: .5 }, uLamp: { value: 0 }, uHaze: { value: 1 },
};
export function applyTime(t) {
  U.uSun.value.copy(dir(t.az, t.el)); U.uSunCol.value.copy(t.sun).multiplyScalar(t.power); U.uZen.value.copy(t.zenith); U.uHor.value.copy(t.horizon);
  U.uGlow.value.copy(t.glow); U.uCloud.value.copy(t.cloud); U.uCover.value = t.cover; U.uLamp.value = t.lamp; U.uHaze.value = t.haze;
}
export const SKY = /* glsl */`
uniform float uTime,uCover; uniform vec3 uSun,uSunCol,uZen,uHor,uGlow,uCloud;
float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,t=0.;for(int i=0;i<6;i++){t+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return t;}
// Colour of the air itself in direction d: vertical gradient plus a forward-scattering lobe round the sun.
vec3 air(vec3 d){
  float y=max(d.y,0.),m=max(dot(d,uSun),0.);
  vec3 c=mix(uHor,uZen,1.-exp(-3.6*y));
  c+=uGlow*(.30*pow(m,5.)*exp(-2.2*y)+.45*pow(m,40.)+.9*pow(m,400.));
  return c;
}
vec3 sky(vec3 d,float sunDisc){
  vec3 c=air(d);
  if(d.y>.012){                                   // clouds: noise on a flat layer 1 unit up, lit by a second offset sample
    vec2 p=d.xz/(d.y+.10)*1.15+vec2(uTime*.0025,3.7);
    float n=fbm(p*1.3),k=smoothstep(uCover,uCover+.30,n),s=fbm(p*1.3+uSun.xz*.16);
    float wisps=smoothstep(.45,.95,fbm(p*vec2(.7,2.6)+9.))*.30;
    vec3 lit=mix(uCloud*.62+uZen*.15,uCloud+uGlow*.5*pow(max(dot(d,uSun),0.),6.),clamp(.5+(n-s)*3.2,0.,1.));
    c=mix(c,lit,clamp(k*.80+wisps,0.,1.)*smoothstep(.012,.17,d.y));
  }
  c+=uSunCol*sunDisc*smoothstep(.99990,.99996,dot(d,uSun))*30.;
  return c;
}`;
/** Sky dome. `ground` also fills the lower half, which is what windows reflect when they face down. */
export function makeSky(ground) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: !ground, uniforms: U,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position.z=gl_Position.w*.9999999;}',
    fragmentShader: SKY + `varying vec3 vD;void main(){vec3 d=normalize(vD);vec3 c=sky(d,${ground ? '0.' : '1.'});${ground ? 'c=mix(c,vec3(.21,.195,.17)*(uHor+uSunCol*.20),smoothstep(.01,-.05,d.y));' : ''}gl_FragColor=vec4(c,1.);}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; s.name = 'sky'; return s;
}
/** Sea: a flat sheet whose normals come from moving noise; colour is reflected sky + absorbed green body colour. */
export function makeSea() {
  return new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}',
    fragmentShader: SKY + `varying vec3 vP;
    float wave(vec2 p){float t=uTime;return vn(p*.22+t*.18)*1.1+vn(p*.55-t*vec2(.30,.22))*.5+vn(p*1.5+t*vec2(.5,-.4))*.18+vn(p*4.+t*.9)*.05;}
    void main(){ vec3 V=vP-cameraPosition;float D=length(V);V/=D;vec2 p=vP.xz;float e=max(.06,D*.0012),h=wave(p);
      float fade=1./(1.+D*.006);vec3 n=normalize(vec3((h-wave(p+vec2(e,0)))/e*.42*fade,1.,(h-wave(p+vec2(0,e)))/e*.42*fade));
      vec3 R=reflect(V,n);R.y=abs(R.y);float F=.02+.98*pow(1.-max(dot(-V,n),0.),5.);F=mix(F,min(F,.62),smoothstep(100.,900.,D));
      vec3 body=mix(vec3(.030,.115,.105),vec3(.035,.09,.115),smoothstep(80.,900.,D))*(uHor*.9+uSunCol*.12*max(uSun.y,0.)*2.);
      vec3 c=mix(body,sky(normalize(R),0.),F);
      float s=max(dot(normalize(R),uSun),0.);c+=uSunCol*(pow(s,900.)*7.+pow(s,90.)*.35)*F*1.6;
      gl_FragColor=vec4(c,1.);}` });
}
