/**
 * The three.js side of the card (loaded lazily as its own chunk).
 * Builds template T1 from the GLB library and animates it from PlantState. Never rebuilds on state changes.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { formatStat, formatTemp } from '../ui/format';
import manifestJson from '../../assets/manifest.json';
import type { HeatPumpCardConfig } from '../config';
import type { PlantState } from '../state/derive';
import type { Engine, EngineOptions } from './engine';
import { CAMERA, GARDEN, MANIFOLD_PORT, PLACE, ROOM, STATS_FLOOR, TILE, tileLayout, type V3 } from './layout-t1';
import { routePipe, type Axis } from './pipes';
import { layerColors, tankHeightForLitres } from './tanks';
import { loadModel, requireNode } from './assets';
import { makeChip, setChipValue, type Chip } from '../ui/chip';
import { needsFrame } from './frame-policy';
import { QualityGovernor, QUALITY_LEVELS, type QualityLevel } from './quality';
import { loopColor } from './zones';
import { fanSpin, radiatorColors } from './emitters';

type Manifest = Record<string, { nodes: string[]; stretch?: { base: number; length: number; scale: string[]; innerDiameter: number }; loopLength?: number }>;
const MANIFEST = manifestJson as Manifest;

const HOT = 0xff6a2b, COLD = 0x3a9dff, WARM = 0xffa04d, COOL = 0x6fb8ff, REF_GAS = 0xff8fd0, REF_LIQ = 0xb69cff;
const PULSE_SPACING = 0.32; // metres between flow pulses
/** zone_tile.glb: top of the floor patch above the room floor (zone_tile.py FLOOR_T). */
const TILE_FLOOR_T = 0.02;
/** ufh_panel.glb is a 1 × 1 m slab (ufh_panel.py S). */
const UFH_SIZE = 1.0;

/* ----------------------------------------------------------------- helpers */

const v = (p: V3) => new THREE.Vector3(...p);

function pulseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 4;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 256; x++) {
    const k = Math.round((0.18 + 0.82 * Math.pow(Math.max(0, Math.sin((x / 256) * Math.PI * 2)), 5)) * 255);
    g.fillStyle = `rgb(${k},${k},${k})`;
    g.fillRect(x, 0, 1, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Emissive light multiplied by the vertex colour (so pulses take the gradient's hue). */
function tintEmissiveByVertexColor(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif',
    );
  };
}

function tempColor(T: number): THREE.Color {
  const stops: [number, number[]][] = [[18, [0.18, 0.48, 1]], [30, [0.49, 0.61, 0.78]], [38, [1, 0.69, 0.4]], [50, [1, 0.29, 0.09]]];
  if (T <= stops[0][0]) return new THREE.Color(...stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (T <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (T - a) / (b - a);
      return new THREE.Color(...ca.map((x, j) => x + (cb[j] - x) * k));
    }
  }
  return new THREE.Color(...stops[stops.length - 1][1]);
}

function roundedPath(pts: THREE.Vector3[], r = 0.08): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let prev = pts[0].clone();
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i], a = c.clone().sub(prev), b = pts[i + 1].clone().sub(c);
    const rr = Math.min(r, a.length() / 2, b.length() / 2);
    const p1 = c.clone().sub(a.normalize().multiplyScalar(rr)), p2 = c.clone().add(b.normalize().multiplyScalar(rr));
    if (p1.distanceTo(prev) > 1e-4) path.add(new THREE.LineCurve3(prev, p1));
    path.add(new THREE.QuadraticBezierCurve3(p1, c.clone(), p2));
    prev = p2;
  }
  path.add(new THREE.LineCurve3(prev, pts[pts.length - 1].clone()));
  return path;
}

/** `dir` 1 = water moves from the pipe's start to its end; -1 = the other way. */
interface PipeRig { tex: THREE.Texture; core: THREE.MeshStandardMaterial; act: number; target: number; dir: number; base: number; hot: boolean }
/** In cooling the supply runs cold and the return comes back slightly warmer. */
const COOL_SUPPLY = 0x3a9dff, COOL_RETURN = 0x9fe0ff;
/** Fan coil air stream tint: warm air while heating, cool air while cooling. */
const AIR_WARM = 0xffb27a, AIR_COOL = 0x9fdcff;

/* ----------------------------------------------------------------- runtime */

export async function createRuntime(host: HTMLElement, cfg: HeatPumpCardConfig, opts: EngineOptions): Promise<Engine> {
  const base = opts.assetBase ?? (globalThis as { HP3D_ASSET_BASE?: string }).HP3D_ASSET_BASE ?? new URL(/* @vite-ignore */ './assets/', import.meta.url).href;
  const disposables: { dispose(): void }[] = [];

  // --- models (loaded BEFORE any GPU resources exist, so a failed load leaks nothing) ---------
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // Cached across mounts (view switches don't re-fetch/re-decode); each mount gets its own deep clone.
  const load = (name: string) =>
    loadModel(name, base, (url) => loader.loadAsync(url).then(
      (g) => g.scene,
      (e: unknown) => {
        const err = e as { response?: { status?: number }; target?: { status?: number }; message?: string };
        const status = err?.response?.status ?? err?.target?.status;
        throw new Error(`${name}.glb: ${status ?? err?.message ?? 'failed to load'}`);
      },
    ));
  // Room tiles and their emitters are fetched only when a zone needs them.
  const zoneTypes = new Set(cfg.zones.map((z) => z.type));
  const names = ['outdoor_split', 'hydro_split', 'dhw_cylinder', 'buffer_tank', 'diverter_3way', 'mixing_valve', 'circulator',
    'manifold_port', 'manifold_end', 'expansion_vessel',
    ...(cfg.zones.length ? ['zone_tile'] : []),
    ...(zoneTypes.has('underfloor') ? ['ufh_panel'] : []),
    ...(zoneTypes.has('radiator') ? ['radiator'] : []),
    ...(zoneTypes.has('fan_coil') ? ['fan_coil'] : [])];
  const loaded = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(n)] as const))) as Record<string, THREE.Group>;

  // Everything below creates GPU resources / DOM. If any step throws (e.g. a stale GLB missing a node),
  // release what exists so far instead of leaking a WebGL context per retry.
  let gl: THREE.WebGLRenderer | null = null;
  const appended: HTMLElement[] = [];
  try {
  // --- renderer -------------------------------------------------------------
  // No antialias on the default framebuffer: the scene renders through the composer, whose own
  // multisampled target (below) does the antialiasing.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  let dirty = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  gl = renderer;
  host.appendChild(renderer.domElement);
  appended.push(renderer.domElement);
  const size = () => ({ w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight) });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a12);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  // RoomEnvironment's light panels are very bright; at full strength their reflections on the clear-coated
  // casings exceed the bloom threshold and every white unit glows.
  scene.environmentIntensity = 0.45;
  disposables.push(env, pmrem);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);
  camera.position.set(...CAMERA.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERA.target);
  disposables.push(controls);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 6; controls.maxDistance = 20;
  controls.minPolarAngle = 0.45; controls.maxPolarAngle = 1.32;

  scene.add(new THREE.HemisphereLight(0x9fb6ff, 0x20160f, 0.3));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.35);
  key.position.set(6, 11, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7aa2ff, 0.7);
  rim.position.set(-9, 6, -6);
  scene.add(rim);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  // Threshold above 1: only genuinely emissive things (LEDs, flowing water) bloom; lit white casings do not.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.35, 1.25);
  composer.addPass(bloom);
  disposables.push(composer, bloom);
  composer.addPass(new OutputPass());

  const pickable: THREE.Object3D[] = [];
  function place(name: string, pos: V3, rotY = 0, role?: string, clone = false): THREE.Object3D {
    const src = loaded[name];
    const obj = clone ? src.clone(true) : src;
    obj.position.set(...pos);
    obj.rotation.y = rotY;
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
    obj.userData.model = name;
    if (role) { obj.userData.role = role; pickable.push(obj); }
    scene.add(obj);
    return obj;
  }
  const byName = (root: THREE.Object3D, n: string) => requireNode(root, n, String(root.userData.model ?? (root.name || 'model')));

  const odu = place('outdoor_split', PLACE.outdoor.pos, PLACE.outdoor.rotY, 'outdoor');
  const hydro = place('hydro_split', PLACE.hydro.pos, 0, 'hydro');
  place('expansion_vessel', PLACE.expansion.pos);
  const diverter = place('diverter_3way', PLACE.diverter.pos);
  const dhw = place('dhw_cylinder', PLACE.dhw.pos, 0, 'dhw');
  const buffer = place('buffer_tank', PLACE.buffer.pos, 0, 'buffer');
  const mixer = place('mixing_valve', PLACE.mixer.pos);
  const circ = place('circulator', PLACE.circulator.pos, 0, 'circulator');

  // tanks: stretch the body to the configured litres
  function stretch(obj: THREE.Object3D, name: string, litres: number) {
    const st = MANIFEST[name].stretch!;
    const s = tankHeightForLitres(litres, st.innerDiameter) / st.length;
    const root = obj.children[0] ?? obj;
    for (const c of root.children) {
      const y = c.position.y;
      if (st.scale.includes(c.name)) {
        c.position.y = st.base + (y - st.base) * s;
        c.scale.y *= s;
      } else if (y > st.base + st.length - 1e-6) {
        c.position.y = y + st.length * (s - 1);
      } else if (y > st.base) {
        c.position.y = st.base + (y - st.base) * s;
      }
    }
  }
  stretch(dhw, 'dhw_cylinder', cfg.dhw.litres);
  stretch(buffer, 'buffer_tank', cfg.buffer.litres);

  // manifold: end + one module per zone + mirrored end
  const zoneCount = cfg.zones.length;
  const mx = PLACE.manifold.pos;
  const manifoldEnd = place('manifold_end', mx);
  const modules: THREE.Object3D[] = [];
  for (let i = 0; i < zoneCount; i++) modules.push(place('manifold_port', [mx[0] + i * MANIFOLD_PORT, mx[1], mx[2]], 0, undefined, i > 0));
  const farEnd = place('manifold_end', [mx[0] + zoneCount * MANIFOLD_PORT, mx[1], mx[2]], 0, undefined, true);
  farEnd.scale.x = -1;
  // Room tiles: one per zone (pickable as zone_i); its emitter is parented to the tile so a click on the
  // radiator / fan coil / loop also resolves to the zone. The first use of a model takes the loaded copy, later ones clone it.
  const uses: Record<string, number> = {};
  const instance = (name: string, pos: V3, role?: string) => place(name, pos, 0, role, (uses[name] = (uses[name] ?? 0) + 1) > 1);
  const tiles: THREE.Object3D[] = [];
  /** Each zone's emitter and the port names its pipes connect to. */
  const emitters: { root: THREE.Object3D; flow: string; ret: string }[] = [];
  const layout = tileLayout(zoneCount);
  for (let i = 0; i < zoneCount; i++) {
    const tile = instance('zone_tile', layout[i].pos, `zone_${i}`);
    tiles.push(tile);
    const type = cfg.zones[i].type;
    if (type === 'underfloor') {
      // The 1 × 1 m loop panel lies on the patch in front of the stub, scaled to leave a small margin.
      const panel = instance('ufh_panel', [0, 0, 0]);
      tile.add(panel);
      const free = TILE.d - TILE.stubT;
      panel.position.set(0, TILE_FLOOR_T, TILE.stubT / 2);
      panel.scale.set((TILE.w - 0.1) / UFH_SIZE, 1, (free - 0.05) / UFH_SIZE);
      emitters.push({ root: panel, flow: 'port_in', ret: 'port_out' });
    } else {
      // Wall units hang on the stub: their origin (back-centre) sits on `mount`.
      const unit = instance(type, [0, 0, 0]);
      byName(tile, 'mount').add(unit);
      emitters.push({ root: unit, flow: 'port_flow', ret: 'port_return' });
    }
  }
  scene.updateMatrixWorld(true);

  // --- room shell ---------------------------------------------------------------
  const matFloor = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.92 });
  const matWall = new THREE.MeshStandardMaterial({ color: 0x232a39, roughness: 0.95 });
  const matCap = new THREE.MeshStandardMaterial({ color: 0x6f7890, roughness: 0.8 });
  const matGrass = new THREE.MeshStandardMaterial({ color: 0x1c3b30, roughness: 1 });
  disposables.push(matFloor, matWall, matCap, matGrass);
  const slab = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    disposables.push(g);
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.receiveShadow = true; o.castShadow = true;
    scene.add(o);
  };
  const rw = ROOM.x1 - ROOM.x0, rd = ROOM.z1 - ROOM.z0;
  slab(rw, 0.25, rd, matFloor, (ROOM.x0 + ROOM.x1) / 2, -0.125, (ROOM.z0 + ROOM.z1) / 2);
  slab(GARDEN.x1 - GARDEN.x0, 0.2, rd, matGrass, (GARDEN.x0 + GARDEN.x1) / 2, -0.15, (ROOM.z0 + ROOM.z1) / 2);
  slab(rw + 0.24, ROOM.wallH, 0.22, matWall, (ROOM.x0 + ROOM.x1) / 2 - 0.12, ROOM.wallH / 2, ROOM.z0 - 0.11);
  slab(rw + 0.24, 0.03, 0.22, matCap, (ROOM.x0 + ROOM.x1) / 2 - 0.12, ROOM.wallH + 0.015, ROOM.z0 - 0.11);
  slab(0.24, ROOM.lowWallH, rd, matWall, ROOM.x0 - 0.12, ROOM.lowWallH / 2, (ROOM.z0 + ROOM.z1) / 2);
  slab(0.24, 0.03, rd, matCap, ROOM.x0 - 0.12, ROOM.lowWallH + 0.015, (ROOM.z0 + ROOM.z1) / 2);

  // --- statistics painted on the empty floor (only when configured) ---------------------
  const SF = STATS_FLOOR;
  const statsCanvas = document.createElement('canvas');
  statsCanvas.width = 1536; statsCanvas.height = Math.round(1536 * (SF.z1 - SF.z0) / (SF.x1 - SF.x0));
  const statsTex = new THREE.CanvasTexture(statsCanvas);
  statsTex.colorSpace = THREE.SRGBColorSpace;
  statsTex.anisotropy = 8;
  const statsMat = new THREE.MeshBasicMaterial({ map: statsTex, transparent: true, toneMapped: false, depthWrite: false });
  const statsGeo = new THREE.PlaneGeometry(SF.x1 - SF.x0, SF.z1 - SF.z0);
  const statsPlane = new THREE.Mesh(statsGeo, statsMat);
  statsPlane.rotation.x = -Math.PI / 2;
  statsPlane.position.set((SF.x0 + SF.x1) / 2, 0.004, (SF.z0 + SF.z1) / 2);
  statsPlane.visible = cfg.statistics.length > 0;
  scene.add(statsPlane);
  disposables.push(statsTex, statsMat, statsGeo);
  let statsSig = '';
  function drawStats(s: PlantState) {
    const sig = s.stats.map((t) => `${t.name}|${t.value}|${t.unit}|${t.text}`).join(';');
    if (!s.stats.length || sig === statsSig) return;
    statsSig = sig;
    const g = statsCanvas.getContext('2d')!;
    const W = statsCanvas.width, H = statsCanvas.height, pad = 30;
    const items = s.stats.slice(0, 8);
    const cols = items.length <= 6 ? Math.min(3, items.length) : 4;
    const rows = Math.ceil(items.length / cols);
    const cw = (W - pad * (cols + 1)) / cols, ch = (H - pad * (SF.rows + 1)) / SF.rows;
    const top = (H - (rows * ch + (rows - 1) * pad)) / 2;
    /** Largest font (up to `max` px) at which `text` fits in `width`. */
    const fit = (text: string, weight: number, max: number, width: number) => {
      let px = max;
      g.font = `${weight} ${px}px system-ui, sans-serif`;
      while (px > 14 && g.measureText(text).width > width) { px -= 2; g.font = `${weight} ${px}px system-ui, sans-serif`; }
      return px;
    };
    g.clearRect(0, 0, W, H);
    items.forEach((t, i) => {
      const x = pad + (i % cols) * (cw + pad), y = top + Math.floor(i / cols) * (ch + pad);
      const inner = cw - 64;
      g.fillStyle = 'rgba(14, 19, 31, 0.82)';
      g.strokeStyle = 'rgba(140, 170, 230, 0.24)';
      g.lineWidth = 3;
      g.beginPath(); g.roundRect(x, y, cw, ch, 30); g.fill(); g.stroke();
      const name = t.name.toUpperCase();
      const np = fit(name, 600, Math.round(ch * 0.16), inner);
      g.fillStyle = '#8a97b3';
      g.fillText(name, x + 32, y + 32 + np);
      const val = formatStat(t.value, t.unit, t.text);
      const vp = fit(val, 300, Math.round(ch * 0.42), inner);
      g.fillStyle = t.value === null && !t.text ? '#5d6678' : '#eef3ff';
      g.fillText(val, x + 30, y + ch - Math.round(ch * 0.16));
      void vp;
    });
    statsTex.needsUpdate = true;
  }

  // --- pipes ------------------------------------------------------------------------
  const pulseSrc = pulseTexture();
  disposables.push(pulseSrc);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2a3550, roughness: 0.12, transparent: true, opacity: 0.38, clearcoat: 1, depthWrite: false });
  disposables.push(glass);
  const pipes: Record<string, PipeRig> = {};

  function portOf(root: THREE.Object3D, name: string): { p: THREE.Vector3; d: THREE.Vector3 } {
    const n = byName(root, name);
    const p = n.getWorldPosition(new THREE.Vector3());
    const q = n.getWorldQuaternion(new THREE.Quaternion());
    return { p, d: new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize() };
  }

  function pipe(key: string, from: { p: THREE.Vector3; d: THREE.Vector3 }, to: { p: THREE.Vector3; d: THREE.Vector3 },
    color: number, style: 'glass' | 'copper' = 'glass', r = 0.032, order?: Axis[], reverse = false) {
    const pts = routePipe(from.p, from.d, to.p, to.d, 0.08, order);
    const path = roundedPath(pts, 0.08);
    const len = path.getLength();
    const seg = Math.max(24, Math.ceil(len * 50));
    const tex = pulseSrc.clone();
    tex.needsUpdate = true;
    tex.repeat.set(len / PULSE_SPACING, 1);
    const core = new THREE.MeshStandardMaterial({
      color: style === 'copper' ? 0xb8733a : 0x0c0f16, metalness: style === 'copper' ? 1 : 0, roughness: style === 'copper' ? 0.3 : 0.5,
      emissive: new THREE.Color(color), emissiveMap: tex, emissiveIntensity: 0.1,
    });
    const coreGeo = new THREE.TubeGeometry(path, seg, style === 'copper' ? r * 0.55 : r * 0.48, 10, false);
    const mesh = new THREE.Mesh(coreGeo, core);
    mesh.castShadow = true;
    scene.add(mesh);
    disposables.push(tex, core, coreGeo);
    if (style === 'glass') {
      const shGeo = new THREE.TubeGeometry(path, seg, r, 12, false);
      const sh = new THREE.Mesh(shGeo, glass);
      sh.renderOrder = 2;
      scene.add(sh);
      disposables.push(shGeo);
    }
    pipes[key] = { tex, core, act: 0, target: 0, dir: reverse ? -1 : 1, base: color, hot: color === HOT || color === WARM };
  }
  const at = (p: V3, d: V3) => ({ p: v(p), d: v(d).normalize() });

  // Refrigerant pair: back along the garden first, then along the back wall, then up — keeps the floor clear.
  // Heating: hot gas flows outdoor unit → hydro (condenser); liquid returns hydro → outdoor unit.
  pipe('ref_gas', portOf(odu, 'port_ref_gas'), portOf(hydro, 'port_ref_gas'), REF_GAS, 'copper', 0.022, ['z', 'x', 'y']);
  pipe('ref_liquid', portOf(odu, 'port_ref_liquid'), portOf(hydro, 'port_ref_liquid'), REF_LIQ, 'copper', 0.017, ['z', 'x', 'y'], true);
  pipe('primary_flow', portOf(hydro, 'port_flow_out'), portOf(diverter, 'port_in'), HOT);
  pipe('to_buffer', portOf(diverter, 'port_a'), portOf(buffer, 'port_primary_in'), HOT);
  pipe('to_dhw', portOf(diverter, 'port_b'), portOf(dhw, 'port_coil_in'), HOT);
  const J = PLACE.returnJunction;
  pipe('dhw_return', portOf(dhw, 'port_coil_out'), at(J, [0, 0, 1]), COLD);
  pipe('buffer_return', portOf(buffer, 'port_primary_out'), at(J, [0, 0, 1]), COLD);
  pipe('primary_return', at(J, [-1, 0, 0]), portOf(hydro, 'port_return_in'), COLD);
  // expansion vessel: scenery drop pipe into the primary return (never shows flow)
  pipe('expansion', portOf(loaded['expansion_vessel'], 'port_in'), at(PLACE.expansionTee, [0, 1, 0]), COLD, 'glass', 0.02, ['y', 'z', 'x']);
  // secondary: buffer flow → mixer inlet; return bypass → mixer 2nd inlet; mixed water → Wilo (bottom in, top out) → manifold
  pipe('sec_to_mixer', portOf(buffer, 'port_sec_flow'), portOf(mixer, 'port_in'), WARM);
  pipe('mixer_to_pump', portOf(mixer, 'port_a'), portOf(circ, 'port_in'), WARM, 'glass', 0.032, ['y', 'x', 'z']);
  pipe('pump_to_manifold', portOf(circ, 'port_out'), portOf(manifoldEnd, 'port_flow_in'), WARM);
  pipe('sec_return', portOf(manifoldEnd, 'port_return_out'), portOf(buffer, 'port_sec_return'), COOL);
  pipe('mixer_bypass', portOf(mixer, 'port_b'), at(PLACE.bypassTee, [0, 1, 0]), COOL, 'glass', 0.026, ['y', 'z', 'x']);
  // Every zone runs to the mixed manifold for now (the direct circuit gets its own manifold in Task 7).
  for (let i = 0; i < zoneCount; i++) {
    const e = emitters[i];
    let flow = portOf(e.root, e.flow), ret = portOf(e.root, e.ret);
    if (e.flow === 'port_flow') {
      // Wall units' tails point at the floor, a few cm above it: their pipes come out of the stub wall behind
      // them instead (port direction = into the wall), so no run is buried in the floor.
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(byName(tiles[i], 'mount').getWorldQuaternion(new THREE.Quaternion())).negate();
      flow = { p: flow.p, d: back };
      ret = { p: ret.p, d: back.clone() };
    }
    // change height at the manifold, run along the corridor, then forward to the zone (and the reverse back)
    pipe(`zone_${i}_flow`, portOf(modules[i], 'port_zone_flow'), flow, HOT, 'glass', 0.02, ['y', 'x', 'z']);
    pipe(`zone_${i}_return`, ret, portOf(modules[i], 'port_zone_return'), COLD, 'glass', 0.02, ['z', 'x', 'y']);
  }

  // --- UFH loops: red → blue gradient while heating, pulses travel through it ------
  const loopLen = MANIFEST['ufh_panel'].loopLength ?? 10;
  interface LoopRig { zone: number; geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; tex: THREE.Texture; heating: boolean | null; cooling: boolean; act: number }
  const ufhZones = cfg.zones.flatMap((z, i) => (z.type === 'underfloor' ? [i] : []));
  const loops: LoopRig[] = ufhZones.map((zone) => {
    const mesh = byName(emitters[zone].root, 'loop') as THREE.Mesh;
    const geo = (mesh.geometry as THREE.BufferGeometry).clone();
    mesh.geometry = geo;
    const tex = pulseSrc.clone();
    tex.needsUpdate = true;
    tex.repeat.set(1 / PULSE_SPACING, 1);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
    tintEmissiveByVertexColor(mat);
    mesh.material = mat;
    disposables.push(geo, mat, tex);
    return { zone, geo, mat, tex, heating: null, cooling: false, act: 0 };
  });
  function paintLoop(l: LoopRig, active: boolean, cooling = false) {
    const uv = l.geo.getAttribute('uv');
    const colors = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) colors.set(loopColor(uv.getX(i) / loopLen, active, cooling), i * 3);
    l.geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    l.heating = active;
    l.cooling = cooling;
  }
  loops.forEach((l) => paintLoop(l, false));

  // --- radiators: panel painted hot at the top → cooler at the bottom while water flows -----------
  // Own copy of the panel geometry + one colour attribute per radiator, repainted only when flowing/cooling changes.
  interface RadiatorRig { zone: number; colors: THREE.BufferAttribute; ys: Float32Array; minY: number; maxY: number; mat: THREE.MeshStandardMaterial; flowing: boolean | null; cooling: boolean }
  const meshIn = (root: THREE.Object3D): THREE.Mesh => {
    let found: THREE.Mesh | null = null;
    root.traverse((o) => { if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh; });
    if (!found) throw new Error(`${String(root.userData.model ?? root.name)}: no mesh under "${root.name}"`);
    return found;
  };
  const radiators: RadiatorRig[] = cfg.zones.flatMap((z, zone) => {
    if (z.type !== 'radiator') return [];
    const mesh = meshIn(byName(emitters[zone].root, 'panel'));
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
  function paintRadiator(r: RadiatorRig, flowing: boolean, cooling: boolean) {
    radiatorColors(r.colors.array as Float32Array, r.ys, r.minY, r.maxY, flowing, cooling);
    r.colors.needsUpdate = true;
    r.mat.emissiveIntensity = flowing ? 0.35 : 0;
    r.flowing = flowing;
    r.cooling = cooling;
  }
  radiators.forEach((r) => paintRadiator(r, false, false));

  // --- fan coils: fan spins with the fan level, LED on while it runs, air stream while delivering -------
  // Air stream: a few thin translucent sheets rising from the outlet; one scrolling alpha-pulse texture, one material
  // and one geometry shared by every fan coil (tint follows the plant mode).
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
  const AIR_L = 0.38;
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
  interface FanCoilRig { zone: number; fan: THREE.Object3D; led: THREE.MeshStandardMaterial; air: THREE.Group }
  // led materials are cloned per unit by emissiveOf (declared with the live parts below)
  const fanCoilZones = cfg.zones.flatMap((z, i) => (z.type === 'fan_coil' ? [i] : []));

  // --- tanks: water colour by temperature layers -------------------------------------
  // One colour attribute per tank, created once and updated in place (no per-frame allocation on wall tablets);
  // repainted only when the temperatures or the thermocline actually change.
  interface WaterRig { geo: THREE.BufferGeometry; colors: THREE.BufferAttribute; ys: Float32Array; minY: number; maxY: number; sig: string }
  function waterRig(root: THREE.Object3D): WaterRig {
    const mesh = byName(root, 'water') as THREE.Mesh;
    const geo = (mesh.geometry as THREE.BufferGeometry).clone();
    mesh.geometry = geo;
    geo.computeBoundingBox();
    const pos = geo.getAttribute('position');
    const ys = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) ys[i] = pos.getY(i);
    const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    colors.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', colors);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.78, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.35, depthWrite: false });
    tintEmissiveByVertexColor(mat);
    mesh.material = mat;
    mesh.renderOrder = 1;
    disposables.push(geo, mat);
    return { geo, colors, ys, minY: geo.boundingBox!.min.y, maxY: geo.boundingBox!.max.y, sig: '' };
  }
  const waterDhw = waterRig(dhw), waterBuf = waterRig(buffer);
  const NO_DATA: [number, number, number] = [0.33, 0.36, 0.4];
  const rgb = (c: THREE.Color): [number, number, number] => [c.r, c.g, c.b];
  function paintWater(w: WaterRig, top: number | null, bottom: number | null, thermocline: number, soft = 0.2) {
    const sig = `${top}|${bottom}|${thermocline.toFixed(3)}`;
    if (sig === w.sig) return;
    w.sig = sig;
    const cTop = top === null ? NO_DATA : rgb(tempColor(top));
    const cBot = bottom === null ? cTop : rgb(tempColor(bottom));
    layerColors(w.colors.array as Float32Array, w.ys, w.minY, w.maxY, cTop, cBot, thermocline, soft);
    w.colors.needsUpdate = true;
  }

  // --- live parts ------------------------------------------------------------------
  const fans: THREE.Object3D[] = [];
  odu.traverse((o) => { if (/^fan(_\d+)?$/.test(o.name)) fans.push(o); });
  const impeller = byName(circ, 'impeller');
  const emissiveOf = (root: THREE.Object3D, n: string) => {
    const m = byName(root, n) as THREE.Mesh;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    m.material = mat;
    disposables.push(mat);
    return mat;
  };
  const leds = {
    odu: emissiveOf(odu, 'led_status'),
    diverter: emissiveOf(diverter, 'led_status'),
    pump: emissiveOf(circ, 'led_ring'),
    zones: modules.map((m) => emissiveOf(m, 'actuator_led')),
  };
  /** Sheets of the air stream: offset across the discharge (outlet -Y = towards the room) and leaning forward. */
  const AIR_SHEETS: [number, number, number][] = [[-0.045, 0.12, 0.70], [-0.015, 0.2, 0.62], [0.015, 0.28, 0.66], [0.045, 0.36, 0.56]];
  const fanCoils: FanCoilRig[] = fanCoilZones.map((zone) => {
    const root = emitters[zone].root;
    const air = new THREE.Group();
    for (const [dy, lean, w] of AIR_SHEETS) {
      const m = new THREE.Mesh(airGeo, airMat);
      m.position.y = dy;
      m.rotation.x = lean;
      m.scale.x = w;
      m.renderOrder = 3;
      air.add(m);
    }
    air.visible = false;
    byName(root, 'outlet').add(air);
    return { zone, fan: byName(root, 'fan'), led: emissiveOf(root, 'led_status'), air };
  });

  // --- 3D-anchored labels (styled by the card: .chip, .hot, .cold, .off, .engonly) -------------
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  host.appendChild(labelRenderer.domElement);
  appended.push(labelRenderer.domElement);
  function chip(anchor: THREE.Vector3, label: string, cls = ''): Chip {
    const c = makeChip(document, label, cls);   // text nodes only: zone names come from user config
    const o = new CSS2DObject(c.root);
    o.position.copy(anchor);
    scene.add(o);
    return c;
  }
  const wp = (root: THREE.Object3D, n: string, dy = 0, dz = 0) => byName(root, n).getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, dy, dz));
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const above = (o: THREE.Object3D, dy = 0.25) => { const b = box(o); return new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + dy, (b.min.z + b.max.z) / 2); };
  const chips = {
    outdoor: chip(above(odu), 'Outside'),
    // below the hydro unit, on its outgoing flow and incoming return pipes (George's review)
    // On their own pipe runs, clear of the refrigerant pair that rises at the hydro unit's left:
    // Flow sits on the hot run from the hydro unit towards the diverter, Return on the low return run along the wall.
    flow: chip(new THREE.Vector3(wp(hydro, 'port_flow_out').x + 0.75, wp(hydro, 'port_flow_out').y - 0.02, -2.25), 'Flow', 'hot'),
    ret: chip(new THREE.Vector3(wp(hydro, 'port_return_in').x + 0.95, PLACE.returnJunction[1] + 0.16, -2.2), 'Return', 'cold'),
    // collector labels at the far end of the manifold, level with their bars
    flowCollector: chip(wp(manifoldEnd, 'port_flow_in', 0.06, 0.08).add(new THREE.Vector3(zoneCount * MANIFOLD_PORT + 0.55, 0, 0)), '', 'hot'),
    returnCollector: chip(wp(manifoldEnd, 'port_return_out', -0.06, 0.08).add(new THREE.Vector3(zoneCount * MANIFOLD_PORT + 0.55, 0, 0)), '', 'cold'),
    dhwTop: chip(wp(dhw, 'probe_top', 0, 0.25), 'Hot water', 'hot'),
    bufTop: chip(wp(buffer, 'probe_top', 0, 0.25), 'Buffer', 'hot'),
    dhwBottom: chip(wp(dhw, 'probe_bottom', 0, 0.25), 'Cylinder bottom', 'cold engonly'),
    bufBottom: chip(wp(buffer, 'probe_bottom', 0, 0.25), 'Buffer bottom', 'cold engonly'),
  };
  chips.flowCollector.value.textContent = 'Flow collector';
  chips.returnCollector.value.textContent = 'Return collector';
  // zone label: floor name + its room/floor temperature when a sensor is configured
  const zoneChips = tiles.map((t, i) => {
    const b = box(byName(t, 'floor'));   // under the tile's front edge, whatever the emitter
    return chip(new THREE.Vector3((b.min.x + b.max.x) / 2, 0.12, b.max.z + 0.1), cfg.zones[i].name);
  });
  const hasZoneTemps = cfg.zones.some((z) => z.temperature);

  // hydro display (canvas texture on the UV-mapped `display` plane)
  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = 256; dispCanvas.height = 96;
  const dispTex = new THREE.CanvasTexture(dispCanvas);
  dispTex.colorSpace = THREE.SRGBColorSpace;
  const dispMat = new THREE.MeshBasicMaterial({ map: dispTex, toneMapped: false });
  (byName(hydro, 'display') as THREE.Mesh).material = dispMat;
  disposables.push(dispTex, dispMat);
  let dispSig = '';
  function drawDisplay(s: PlantState) {
    const flowText = s.temps.flow === null ? '--.-°' : `${s.temps.flow.toFixed(1)}°`;
    const sig = `${flowText}|${s.mode}`;
    if (sig === dispSig) return;
    dispSig = sig;
    const g = dispCanvas.getContext('2d')!;
    g.fillStyle = '#05080e'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#7fe3ff'; g.font = '600 44px system-ui, sans-serif';
    g.fillText(flowText, 16, 56);
    g.fillStyle = '#4f6a8a'; g.font = '600 18px system-ui, sans-serif';
    g.fillText(s.mode.toUpperCase(), 16, 84);
    dispTex.needsUpdate = true;
  }

  // --- state application (no rebuilds) --------------------------------------------------
  let state: PlantState | null = null;
  function apply(s: PlantState) {
    state = s;
    dirty = true;
    const primary = s.primaryFlow === true;
    const toDhw = primary && s.diverter === 'dhw';
    const toHeat = primary && s.diverter !== 'dhw';
    const sec = s.secondaryFlow === true;
    const on: Record<string, boolean> = {
      ref_liquid: s.compressor === true, ref_gas: s.compressor === true,
      primary_flow: primary, primary_return: primary,
      to_buffer: toHeat, buffer_return: toHeat, to_dhw: toDhw, dhw_return: toDhw,
      sec_to_mixer: sec, mixer_to_pump: sec, pump_to_manifold: sec, sec_return: sec, mixer_bypass: sec,
      expansion: false,
    };
    s.zones.forEach((z, i) => { on[`zone_${i}_flow`] = z.flowing; on[`zone_${i}_return`] = z.flowing; });
    const cooling = s.mode === 'cooling';
    for (const k in pipes) {
      const p = pipes[k];
      p.target = on[k] ? 1 : 0;
      if (!k.startsWith('ref_')) p.core.emissive.setHex(cooling ? (p.hot ? COOL_SUPPLY : COOL_RETURN) : p.base);
    }
    for (const l of loops) {
      const z = s.zones[l.zone];
      if (z && (l.heating !== z.flowing || l.cooling !== cooling)) paintLoop(l, z.flowing, cooling);
    }
    for (const r of radiators) {
      const z = s.zones[r.zone];
      if (z && (r.flowing !== z.flowing || r.cooling !== cooling)) paintRadiator(r, z.flowing, cooling);
    }
    for (const f of fanCoils) {
      const z = s.zones[f.zone];
      const running = (z?.fan ?? 0) > 0;
      f.led.emissiveIntensity = running ? 2.5 : 0;
      f.air.visible = running && z!.flowing;   // fan-only mode moves room air but delivers no heat/cooling
    }
    airMat.color.setHex(cooling ? AIR_COOL : AIR_WARM);
    s.zones.forEach((z, i) => {
      if (leds.zones[i]) leds.zones[i].emissiveIntensity = z.demand ? 2 : 0;
    });
    leds.odu.emissiveIntensity = s.compressor ? 3 : 0.2;
    leds.diverter.emissiveIntensity = primary ? 3 : 0.2;
    leds.pump.emissiveIntensity = sec ? 2.5 : 0.15;
    drawDisplay(s);
    const temp = (c: Chip, v: number | null) => setChipValue(c, v, formatTemp(v));
    temp(chips.outdoor, s.temps.outdoor);
    temp(chips.flow, s.temps.flow);
    temp(chips.ret, s.temps.ret);
    temp(chips.dhwTop, s.temps.dhwTop);
    temp(chips.bufTop, s.temps.bufTop);
    temp(chips.dhwBottom, s.temps.dhwBottom);
    temp(chips.bufBottom, s.temps.bufBottom);
    zoneChips.forEach((c, i) => {
      const z = s.zones[i];
      c.value.textContent = hasZoneTemps ? formatTemp(z?.temp ?? null) : (z?.label ?? 'off');
      c.root.classList.toggle('off', !z?.flowing);
    });
    drawStats(s);
  }

  // --- loop ---------------------------------------------------------------------------
  const clock = new THREE.Clock();
  let raf = 0, fanSpeed = 0, dhwRise = 0, running = true;
  // Two independent conditions: scrolled into view AND the tab is visible.
  let onScreen = true, tabVisible = document.visibilityState !== 'hidden';
  dirty = true;
  // Shadows never move: compute the shadow map once (and again only when the scene is rebuilt).
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (!onScreen || !tabVisible) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    let anyFlow = false;
    for (const k in pipes) {
      const p = pipes[k];
      p.act += (p.target - p.act) * Math.min(1, dt * 2.5);
      p.core.emissiveIntensity = 0.08 + 2.2 * p.act;
      if (p.act > 0.02) { p.tex.offset.x -= p.dir * (dt * 0.7 / PULSE_SPACING) * p.act; anyFlow = true; }
      if (Math.abs(p.target - p.act) > 0.005) anyFlow = true;
    }
    for (const l of loops) {
      const goal = l.heating ? 1 : 0;
      l.act += (goal - l.act) * Math.min(1, dt * 2);
      l.mat.emissiveIntensity = 1.6 * l.act;
      if (l.act > 0.02) { l.tex.offset.x -= (dt * 0.5 / PULSE_SPACING) * l.act; anyFlow = true; }
      if (Math.abs(goal - l.act) > 0.005) anyFlow = true;
    }
    const s = state;
    let fansSpinning = false, delivering = false;
    if (s) {
      for (const f of fanCoils) {
        const a = fanSpin(s.zones[f.zone]?.fan ?? null, dt);
        if (a > 0) { f.fan.rotation.z -= a; fansSpinning = true; }
        if (f.air.visible) delivering = true;
      }
    }
    if (delivering) airTex.offset.y -= dt * 0.9;
    fanSpeed += ((s?.compressor ? 13 : 0) - fanSpeed) * Math.min(1, dt * (s?.compressor ? 1.2 : 0.5));
    for (const f of fans) f.rotation.z -= fanSpeed * dt;
    if (s?.secondaryFlow) impeller.rotation.z -= dt * 9;
    const dhwRising = s?.mode === 'dhw';
    if (s) {
      // quantised to 1 % so the colour buffer is re-uploaded only when the layer visibly moves
      dhwRise = dhwRising ? (dhwRise + dt / 14) % 1 : 0;
      const thermo = dhwRising ? Math.round((0.25 + 0.6 * dhwRise) * 100) / 100 : 0.55;
      paintWater(waterDhw, s.temps.dhwTop, s.temps.dhwBottom, thermo);
      paintWater(waterBuf, s.temps.bufTop, s.temps.bufBottom, 0.5);
    }
    const controlsMoving = controls.update();
    if (!needsFrame({ anyFlow, fanSpeed, controlsMoving, dhwRising, fansSpinning, dirty })) return;
    dirty = false;
    composer.render();
    labelRenderer.render(scene, camera);
    // Adaptive quality: sample only consecutive rendered frames (a gap after idle is not a slow frame).
    const now = performance.now();
    if (lastRender && now - lastRender < 250) {
      const lvl = governor.sample(now - lastRender);
      if (lvl) applyQuality(lvl);
    }
    lastRender = now;
  }
  const governor = new QualityGovernor(QUALITY_LEVELS(window.devicePixelRatio || 1));
  let lastRender = 0;
  function applyQuality(l: QualityLevel) {
    renderer.setPixelRatio(l.pixelRatio);
    composer.setPixelRatio(l.pixelRatio);
    bloom.enabled = l.bloom;
    key.castShadow = l.shadows;
    renderer.shadowMap.needsUpdate = true;
    resize();
  }
  function resize() {
    const { w, h } = size();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);   // sizes every pass (incl. bloom) in device pixels
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver((e) => { onScreen = e[0]?.isIntersecting ?? true; clock.getDelta(); dirty = true; });
  io.observe(host);
  const onVis = () => { tabVisible = document.visibilityState !== 'hidden'; clock.getDelta(); dirty = true; };
  document.addEventListener('visibilitychange', onVis);
  raf = requestAnimationFrame(frame);

  // --- picking ---------------------------------------------------------------------------
  let pickCb: ((role: string) => void) | null = null;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector2();
  const onDown = (e: PointerEvent) => { down.set(e.clientX, e.clientY); };
  const onUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || !pickCb) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickable, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.role) o = o.parent;
    if (o) pickCb(o.userData.role);
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  return {
    apply,
    onPick(cb) { pickCb = cb; },
    dispose() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      // Only what this mount created: model geometry/materials are shared with the page-wide cache
      // (their GPU copies go with the context below).
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
    },
  };
  } catch (e) {
    for (const d of disposables) { try { d.dispose(); } catch { /* best effort */ } }
    gl?.dispose();
    gl?.forceContextLoss();
    for (const el of appended) el.remove();
    throw e;
  }
}
