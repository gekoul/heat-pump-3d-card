/**
 * Live rigs for the wall emitters (radiators, fan coils): built once per mount, repainted only when their state changes.
 * The runtime owns the scene; these helpers only add to the emitter models and to `disposables`.
 */
import * as THREE from 'three';
import type { ZoneType } from '../config';
import type { ZoneState } from '../state/derive';
import { fanSpin, radiatorColors } from './emitters';

type NodeLookup = (root: THREE.Object3D, name: string) => THREE.Object3D;
type Disposables = { dispose(): void }[];

/** Fan coil air stream tint: warm air while heating, cool air while cooling. */
const AIR_WARM = 0xffb27a, AIR_COOL = 0x9fdcff;

/** Emissive light multiplied by the vertex colour (so pulses take the gradient's hue). */
export function tintEmissiveByVertexColor(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif',
    );
  };
}

function meshIn(root: THREE.Object3D): THREE.Mesh {
  let found: THREE.Mesh | null = null;
  root.traverse((o) => { if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh; });
  if (!found) throw new Error(`${String(root.userData.model ?? root.name)}: no mesh under "${root.name}"`);
  return found;
}

/* --------------------------------------------------------------- radiators */

// Panel painted hot at the top → cooler at the bottom while water flows. Own copy of the panel geometry + one colour
// attribute per radiator, repainted only when flowing/cooling changes.
interface RadiatorRig { zone: number; colors: THREE.BufferAttribute; ys: Float32Array; minY: number; maxY: number; mat: THREE.MeshStandardMaterial; flowing: boolean | null; cooling: boolean }

export interface Radiators { apply(zones: ZoneState[], cooling: boolean): void }

export function buildRadiators(types: ZoneType[], roots: THREE.Object3D[], byName: NodeLookup, disposables: Disposables): Radiators {
  const rigs: RadiatorRig[] = types.flatMap((type, zone) => {
    if (type !== 'radiator') return [];
    const mesh = meshIn(byName(roots[zone], 'panel'));
    const geo = (mesh.geometry as THREE.BufferGeometry).clone();
    mesh.geometry = geo;
    geo.computeBoundingBox();
    const pos = geo.getAttribute('position');
    const ys = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) ys[k] = pos.getY(k);
    const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('color', colors);
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
    mat.vertexColors = true;
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0;
    tintEmissiveByVertexColor(mat);
    mesh.material = mat;
    disposables.push(geo, mat);
    return [{ zone, colors, ys, minY: geo.boundingBox!.min.y, maxY: geo.boundingBox!.max.y, mat, flowing: null, cooling: false }];
  });
  function paint(r: RadiatorRig, flowing: boolean, cooling: boolean) {
    radiatorColors(r.colors.array as Float32Array, r.ys, r.minY, r.maxY, flowing, cooling);
    r.colors.needsUpdate = true;
    r.mat.emissiveIntensity = flowing ? 0.35 : 0;
    r.flowing = flowing;
    r.cooling = cooling;
  }
  rigs.forEach((r) => paint(r, false, false));
  return {
    apply(zones, cooling) {
      for (const r of rigs) {
        const z = zones[r.zone];
        if (z && (r.flowing !== z.flowing || r.cooling !== cooling)) paint(r, z.flowing, cooling);
      }
    },
  };
}

/* --------------------------------------------------------------- fan coils */

// Fan spins with the fan level, LED on while it runs, air stream while delivering.
// Air stream: a few thin translucent sheets rising from the outlet; one scrolling alpha-pulse texture, one material
// and one geometry shared by every fan coil (tint follows the plant mode).
interface FanCoilRig { zone: number; fan: THREE.Object3D; led: THREE.MeshStandardMaterial; air: THREE.Group }

export interface FanCoils {
  apply(zones: ZoneState[], cooling: boolean): void;
  /** Turns the fans and scrolls the air; returns whether any fan is turning (it can run with no water). */
  tick(zones: ZoneState[], dt: number): boolean;
}

/** Sheets of the air stream: offset across the discharge (outlet -Y = towards the room) and leaning forward. */
const AIR_SHEETS: [number, number, number][] = [[-0.045, 0.12, 0.70], [-0.015, 0.2, 0.62], [0.015, 0.28, 0.66], [0.045, 0.36, 0.56]];
const AIR_L = 0.38;
const noRaycast = () => {};

export function buildFanCoils(types: ZoneType[], roots: THREE.Object3D[], byName: NodeLookup,
  emissiveOf: (root: THREE.Object3D, n: string) => THREE.MeshStandardMaterial, disposables: Disposables): FanCoils {
  const zones = types.flatMap((t, i) => (t === 'fan_coil' ? [i] : []));
  if (!zones.length) return { apply() {}, tick: () => false };
  const airCanvas = document.createElement('canvas');
  airCanvas.width = 4; airCanvas.height = 64;
  {
    const g = airCanvas.getContext('2d')!;
    for (let y = 0; y < 64; y++) {
      const k = Math.round((0.15 + 0.85 * Math.pow(Math.max(0, Math.sin((y / 64) * Math.PI * 2)), 3)) * 255);
      g.fillStyle = `rgb(${k},${k},${k})`;
      g.fillRect(0, y, 4, 1);
    }
  }
  const airTex = new THREE.CanvasTexture(airCanvas);
  airTex.wrapS = airTex.wrapT = THREE.RepeatWrapping;
  airTex.repeat.set(1, 2);
  const airGeo = new THREE.PlaneGeometry(1, AIR_L, 1, 4);
  airGeo.rotateX(Math.PI / 2);          // plane spans the outlet's X (width) and local +Z (up, out of the outlet)
  airGeo.translate(0, 0, AIR_L / 2);   // starts at the outlet
  {
    // fade out as the air rises (RGBA vertex colours: alpha 1 at the outlet → 0 at the top)
    const pos = airGeo.getAttribute('position');
    const rgba = new Float32Array(pos.count * 4);
    for (let k = 0; k < pos.count; k++) rgba.set([1, 1, 1, 1 - pos.getZ(k) / AIR_L], k * 4);
    airGeo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  }
  const airMat = new THREE.MeshBasicMaterial({
    color: AIR_WARM, alphaMap: airTex, vertexColors: true, transparent: true, opacity: 0.32,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  disposables.push(airTex, airGeo, airMat);
  const rigs: FanCoilRig[] = zones.map((zone) => {
    const root = roots[zone];
    const air = new THREE.Group();
    for (const [dy, lean, w] of AIR_SHEETS) {
      const m = new THREE.Mesh(airGeo, airMat);
      m.position.y = dy;
      m.rotation.x = lean;
      m.scale.x = w;
      m.renderOrder = 3;
      m.raycast = noRaycast;   // air is not a click target (the Raycaster also hits hidden meshes)
      air.add(m);
    }
    air.visible = false;
    byName(root, 'outlet').add(air);
    return { zone, fan: byName(root, 'fan'), led: emissiveOf(root, 'led_status'), air };
  });
  return {
    apply(zs, cooling) {
      for (const f of rigs) {
        const z = zs[f.zone];
        const running = (z?.fan ?? 0) > 0;
        f.led.emissiveIntensity = running ? 2.5 : 0;
        f.air.visible = running && z!.flowing;   // fan-only mode moves room air but delivers no heat/cooling
      }
      airMat.color.setHex(cooling ? AIR_COOL : AIR_WARM);
    },
    tick(zs, dt) {
      let spinning = false, delivering = false;
      for (const f of rigs) {
        const a = fanSpin(zs[f.zone]?.fan ?? null, dt);
        if (a > 0) { f.fan.rotation.z -= a; spinning = true; }
        if (f.air.visible) delivering = true;
      }
      if (delivering) airTex.offset.y -= dt * 0.9;
      return spinning;
    },
  };
}
