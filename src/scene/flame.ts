/**
 * The burner flame of a floor-standing boiler (oil, pellet): a fragment shader drawn on the `sight_window` plane
 * (ported from the approved flame-v4 study: domain-warped fbm and a colour ramp), plus the pure maths of how big it is
 * and how it grows and dies down. An idle burner costs nothing: once the flame has faded, nothing asks for a frame.
 */
import * as THREE from 'three';
import type { PlantState } from '../state/derive';

/** Below this level a dying flame counts as out (no more frames for it). */
export const FLAME_STOPPED = 0.01;

/** How big the flame should be: nothing unless the burner is on; full without a modulation reading, else the
 * modulation (with a 30 % floor so a low-firing burner still shows a flame). */
export function flameTarget(b: Pick<NonNullable<PlantState['boiler']>, 'burnerOn' | 'modulation'> | undefined): number {
  if (b?.burnerOn !== true) return 0;
  if (b.modulation === null || b.modulation === undefined) return 1;
  return Math.min(1, Math.max(0.3, b.modulation / 100));
}

/** One step towards the target: ignition is quicker (1.6/s) than dying down (0.9/s); snaps when within 0.005. */
export function easeFlame(level: number, target: number, dt: number): number {
  const next = level + (target - level) * Math.min(1, dt * (target > level ? 1.6 : 0.9));
  return Math.abs(target - next) < 0.005 ? target : next;
}

/**
 * The flame for one frame. Reduced motion: straight to the target, never animating (the state change that moved
 * the target already draws one frame). Otherwise it eases, goes out below FLAME_STOPPED, and animates while it burns
 * or was still visible this frame — so the frame that puts it out is drawn, and none after it.
 */
export function flameStep(level: number, target: number, dt: number, moving: boolean): { level: number; animating: boolean } {
  if (!moving) return { level: target, animating: false };
  let next = easeFlame(level, target, dt);
  if (target === 0 && next <= FLAME_STOPPED) next = 0;
  return { level: next, animating: target > 0 || level > 0 };
}

const COMMON = /* glsl */ `
  precision mediump float;
  uniform float uTime; uniform float uLevel;
  varying vec2 vUv;
  float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 q){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(q);q=q*2.03+vec2(1.7,9.2);a*=.5;}return v;}
  vec3 ramp(float x){x=clamp(x,0.,1.);
    return vec3(1.,.32,.04)*smoothstep(.04,.45,x)+vec3(0.,.42,.12)*smoothstep(.35,.78,x)+vec3(0.,.22,.62)*smoothstep(.72,1.,x);}
`;

/** Forced-draught oil flame: fast, dense, with a blue root at the burner head. */
const OIL = /* glsl */ `${COMMON}
  void main(){
    vec2 uv=vUv; float t=uTime, p=uLevel;
    vec2 q=vec2(uv.x*4.5, uv.y*3.6-t*2.6);
    float n=fbm(q+1.3*fbm(q*.7+vec2(0.,-t*.35)));
    float base=.10, h=mix(.45,.85,p), y=max(uv.y-base,0.)/h, cx=uv.x-.5, w=mix(.26,.42,p);
    float sway=(n-.5)*.12*y;
    float f=(w*(1.-y*.85)-abs(cx+sway))*5.;
    f+=(n-.40)*1.3-y*.55;
    f*=smoothstep(.0,.08,p);
    f=clamp(f,0.,1.);
    vec3 col=ramp(f);
    col+=vec3(.16,.05,.015)*p*(1.-uv.y)*smoothstep(.0,.3,p);
    float root=smoothstep(.07,.0,abs(uv.y-base-.015))*smoothstep(w*.9,0.,abs(cx));
    col+=vec3(.12,.35,1.)*root*p*(.7+.3*noise(vec2(uv.x*20.,t*8.)));
    col+=vec3(.35,.38,.42)*step(uv.y,base-.01)*smoothstep(.12,.0,abs(cx))*.6;
    gl_FragColor=vec4(pow(vec3(.02,.022,.026)+col, vec3(2.2)),1.);   // authored in sRGB; the card's output pass converts back
  }`;

/** Pellet flame: slower tongues rising from a glowing ember bed, with the odd spark drifting up. */
const PELLET = /* glsl */ `${COMMON}
  void main(){
    vec2 uv=vUv; float t=uTime, p=uLevel;
    vec2 q=vec2(uv.x*3.2, uv.y*3.0-t*1.15);
    float n=fbm(q+1.3*fbm(q*.7+vec2(0.,-t*.35)));
    float base=.17, h=mix(.50,1.05,p), y=max(uv.y-base,0.)/h, cx=uv.x-.5, w=mix(.20,.34,p);
    float sway=(n-.5)*.24*y+.04*sin(t*1.3+uv.y*4.)*y;
    float f=(w*(1.-y*.85)-abs(cx+sway))*4.2;
    f+=(n-.40)*1.6-y*.45;
    f*=smoothstep(.0,.08,p);
    f=clamp(f,0.,1.);
    vec3 col=ramp(f);
    col+=vec3(.16,.05,.015)*p*(1.-uv.y)*smoothstep(.0,.3,p);
    float bed=smoothstep(base+.035,base-.01,uv.y)*smoothstep(.42,.26,abs(cx));
    float e=fbm(vec2(uv.x*16.,uv.y*12.+t*.25));
    float ember=smoothstep(.42,.78,e+.12*sin(t*2.5+uv.x*30.))*(.35+.65*p);
    col=max(col,(vec3(1.,.38,.06)*ember*1.3+vec3(.22,.05,.02))*bed);
    vec2 g=vec2(uv.x*16.,uv.y*9.-t*2.2); vec2 id=floor(g);
    float r=hash(id);
    if(r>.94){vec2 fp=fract(g)-vec2(.5+.35*(hash(id+3.)-.5),.5);
      float s=smoothstep(.07,.0,length(fp*vec2(1.,.55)));
      col+=vec3(1.,.62,.22)*s*p*smoothstep(1.,.3,uv.y)*step(base+.05,uv.y);}
    gl_FragColor=vec4(pow(vec3(.02,.022,.026)+col, vec3(2.2)),1.);   // authored in sRGB; the card's output pass converts back
  }`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

/** The sight-window material: dark glass with the fuel's flame at `uLevel` (0 = out), animated by `uTime`. Opaque:
 * the glass stays dark when the burner is off. */
export function flameMaterial(fuel: 'oil' | 'pellet'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: fuel === 'oil' ? OIL : PELLET,
    toneMapped: false,
  });
}

/** Heat shimmer over the flue outlet: faint warm streaks rising (alpha × level), additive. */
export function shimmerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime; uniform float uLevel; varying vec2 vUv;
      float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float n=noise(vec2(vUv.x*7.+sin(vUv.y*6.+uTime*1.3)*.6, vUv.y*3.-uTime*.6));
        float edge=smoothstep(.0,.3,vUv.x)*smoothstep(1.,.7,vUv.x)*smoothstep(1.,.25,vUv.y)*smoothstep(.0,.08,vUv.y);
        gl_FragColor=vec4(vec3(1.,.93,.82),smoothstep(.45,.85,n)*edge*uLevel*.16);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** Soft round glow (halo around the sight window), white at the centre fading out: tinted by the sprite material. */
export function glowTexture(doc: Document): THREE.CanvasTexture {
  const c = doc.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}
