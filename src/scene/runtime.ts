/**
 * The Three.js scene and its embedded component models.
 * Builds the Buffered, Direct, Heating-only or Hydraulically separated plant (split or monobloc unit; on a separated
 * plant a heat pump, a wall-hung boiler or both) from the GLB library, as plantParts() describes it,
 * and animates it from PlantState. Never rebuilds on state changes.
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
import { formatStat, formatTemp, screenLabel } from '../ui/format';
import { t, type Lang, type TKey } from '../i18n';
import { zoneChipActive, zoneChipText } from '../ui/zone-chip';
import manifestJson from '../../assets/manifest.json';
import type { HeatPumpCardConfig } from '../config';
import type { PlantState } from '../state/derive';
import type { Engine, EngineOptions } from './engine';
import { CAMERA, GARDEN, MANIFOLD_PORT, PLACE, ROOM, STATS_FLOOR, TILE, tileLayout, type V3 } from './layout-t1';
import { PIPE_R_ZONE, circuitFlowOn, directFlowRoute, directReturnRoute, zoneLanes, zoneRoute,
  type DirectMain, type MixedMain } from './circuits';
import { hiddenBoilerNodes, plantParts, primaryFlowOn } from './plant';
import { INDOOR_CHIPS, behindRoute, boilerRoute, distributionPorts, monoblocFlowRoute, monoblocReturnRoute, primaryPipeSpecs,
  directTeeX, type Part, type PipeEnd } from './primary-routes';
import { POLAR, poseOf, readPose, withinPan, type CameraView } from '../camera-view';
import { cameraView, framedDistance, sceneDrop } from './framing';
import { routePipe, type Axis } from './pipes';
import { layerColors, tankHeightForLitres } from './tanks';
import { loadModel, requireNode } from './assets';
import { makeChip, makePairChip, setChipValue, setPairChip, type Chip } from '../ui/chip';
import { needsFrame } from './frame-policy';
import { flameMaterial, flameStep, flameTarget, glowTexture, shimmerMaterial } from './flame';
import { boilerReadings, boilerReadingText, type BoilerReading } from '../ui/boiler-readings';
import { QualityGovernor, QUALITY_LEVELS, type QualityLevel } from './quality';
import { loopColor } from './zones';
import { buildFanCoils, buildRadiators, tintEmissiveByVertexColor } from './emitter-rigs';

type Manifest = Record<string, { nodes: string[]; stretch?: { base: number; length: number; scale: string[]; innerDiameter: number }; loopLength?: number }>;
const MANIFEST = manifestJson as Manifest;
const MODEL_URLS = import.meta.glob<string>('../../assets/*.glb', {
  eager: true,
  import: 'default',
  query: '?url',
});

const HOT = 0xff6a2b, COLD = 0x3a9dff, WARM = 0xffa04d, COOL = 0x6fb8ff, REF_GAS = 0xff8fd0, REF_LIQ = 0xb69cff;
const PULSE_SPACING = 0.32; // metres between flow pulses
/** zone_tile.glb: top of the floor patch above the room floor (zone_tile.py FLOOR_T). */
const TILE_FLOOR_T = 0.02;
/** ufh_panel.glb is a 1 × 1 m slab (ufh_panel.py S). */
const UFH_SIZE = 1.0;

/* ----------------------------------------------------------------- helpers */

const v = (p: V3) => new THREE.Vector3(...p);
/**
 * Hybrid boiler label: offset from the boiler's flow port (right connection, 0.10 below the 0.70 m casing): centred
 * over the casing and above its top, on the empty wall, clear of the cylinder and Flow/Return labels below.
 */
export const BOILER_CHIP: V3 = [-0.12, 1.0, 0.1];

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
/* ----------------------------------------------------------------- runtime */

export async function createRuntime(host: HTMLElement, cfg: HeatPumpCardConfig, opts: EngineOptions): Promise<Engine> {
  const base = opts.assetBase ?? (globalThis as { HP3D_ASSET_BASE?: string }).HP3D_ASSET_BASE;
  const disposables: { dispose(): void }[] = [];

  // --- models (loaded BEFORE any GPU resources exist, so a failed load leaks nothing) ---------
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // Cached across mounts (view switches don't re-fetch/re-decode); each mount gets its own deep clone.
  const load = (name: string) => {
    const url = base ? `${base}${name}.glb` : MODEL_URLS[`../../assets/${name}.glb`];
    if (!url) throw new Error(`Missing bundled model: ${name}.glb`);
    return loadModel(url, (modelUrl) => loader.loadAsync(modelUrl).then(
      (g) => g.scene,
      (e: unknown) => {
        const err = e as { response?: { status?: number }; target?: { status?: number }; message?: string };
        const status = err?.response?.status ?? err?.target?.status;
        throw new Error(`${name}.glb: ${status ?? err?.message ?? 'failed to load'}`);
      },
    ));
  };
  // Room tiles and their emitters are fetched only when a zone needs them.
  const typesUsed = new Set(cfg.zones.map((z) => z.type));
  // What the plant has (unit kind, buffer or direct, cylinder, volumiser, which primary pipes) comes from plantParts.
  // In a Buffered plant each circuit (mixer + Wilo + manifold, or direct pump + manifold) is drawn only when a zone
  // uses it: a circuit exists exactly when its mains are listed. A Direct plant has no circuit mains: one primary manifold.
  const parts = plantParts(cfg);
  const mains = parts.mains;
  const inUse = { mixed: mains.mixed.length > 0, direct: mains.direct.length > 0 };
  const names = [...parts.models,
    ...(cfg.zones.length ? ['zone_tile'] : []),
    ...(typesUsed.has('underfloor') ? ['ufh_panel'] : []),
    ...(typesUsed.has('radiator') ? ['radiator'] : []),
    ...(typesUsed.has('fan_coil') ? ['fan_coil'] : [])];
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
  // No outdoor unit (boiler source): the default view moves right onto the house.
  const view = cameraView(parts.heatPump);
  camera.position.set(...view.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...view.target);
  disposables.push(controls);
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery?.matches ?? false;
  controls.enableDamping = !reducedMotion;
  const onMotionChange = (event: MediaQueryListEvent) => {
    reducedMotion = event.matches;
    controls.enableDamping = !reducedMotion;
    dirty = true;
  };
  motionQuery?.addEventListener('change', onMotionChange);
  disposables.push({ dispose: () => motionQuery?.removeEventListener('change', onMotionChange) });
  // Two fingers or a right-drag move the picture; frame() keeps it within reach of the standard view.
  controls.enablePan = true;
  controls.minDistance = 6; controls.maxDistance = 20;
  controls.minPolarAngle = POLAR.min; controls.maxPolarAngle = POLAR.max;
  // Until the user moves the picture a resize restores this view exactly; afterwards it keeps their zoom ratio.
  let chosen: CameraView | undefined = opts.view;
  let touched = false, moved = false;
  controls.addEventListener('start', () => { touched = true; });
  controls.addEventListener('change', () => {
    dirty = true;
    const at = controls.target;
    const back = new THREE.Vector3(...withinPan([at.x, at.y, at.z], view.target)).sub(at);
    if (back.lengthSq()) { at.add(back); camera.position.add(back); }
    if (!touched) return;
    moved = true;
    opts.onMoved?.();
  });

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
  // The first use of a model takes the loaded copy, later ones clone it.
  const uses: Record<string, number> = {};
  const instance = (name: string, pos: V3, role?: string) => place(name, pos, 0, role, (uses[name] = (uses[name] ?? 0) + 1) > 1);

  // Split: outdoor unit + indoor hydro unit. Monobloc: the outdoor unit carries the water side; a wall controller
  // (with the display) hangs where the hydro unit was. Either indoor part opens the same entity when picked.
  // A boiler source has no heat pump: the boiler hangs in the hydro unit's place. A hybrid has both, the boiler
  // between the expansion vessel and the cylinder.
  const odu = parts.heatPump ? place(parts.monobloc ? 'outdoor_monobloc' : 'outdoor_split', PLACE.outdoor.pos, PLACE.outdoor.rotY, 'outdoor') : null;
  const hydro = parts.heatPump && !parts.monobloc ? place('hydro_split', PLACE.hydro.pos, 0, 'hydro') : null;
  const controller = parts.heatPump && parts.monobloc ? place('wall_controller', PLACE.controller.pos, PLACE.controller.rotY, 'hydro') : null;
  controller?.scale.setScalar(PLACE.controller.scale);
  const floorBoiler = parts.boilerModel === 'boiler_floor';
  const boilerSpot = floorBoiler ? (parts.heatPump ? PLACE.boilerFloorHybrid : PLACE.boilerFloor)
    : parts.heatPump ? PLACE.boilerHybrid : PLACE.boiler;
  const boiler = parts.boilerModel ? place(parts.boilerModel, boilerSpot.pos, boilerSpot.rotY, 'boiler') : null;
  // the hopper and its feed only on a pellet boiler, the flue on every boiler but an electric one
  for (const name of hiddenBoilerNodes(parts)) { const n = boiler?.getObjectByName(name); if (n) n.visible = false; }
  place('expansion_vessel', PLACE.expansion.pos);
  const diverter = parts.diverter ? place('diverter_3way', PLACE.diverter.pos) : null;
  const dhw = parts.cylinder ? place('dhw_cylinder', PLACE.dhw.pos, 0, 'dhw') : null;
  const buffer = parts.buffer ? place('buffer_tank', PLACE.buffer.pos, 0, 'buffer') : null;
  const header = parts.header ? place('low_loss_header', PLACE.header.pos, PLACE.header.rotY) : null;
  const volumiser = parts.volumiser ? place('volumiser', PLACE.volumiser.pos, PLACE.volumiser.rotY) : null;
  const mixer = inUse.mixed ? place('mixing_valve', PLACE.mixer.pos) : null;
  const circ = inUse.mixed ? instance('circulator', PLACE.circulator.pos, 'circulator') : null;
  const directPump = inUse.direct ? instance('circulator', PLACE.direct.pump) : null;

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
  if (dhw) stretch(dhw, 'dhw_cylinder', cfg.dhw.litres);
  if (buffer) stretch(buffer, 'buffer_tank', cfg.buffer.litres);

  // manifolds: end + one module per zone of that circuit (ports in zone order) + mirrored end
  const zoneCount = cfg.zones.length;
  function manifold(o: V3, n: number) {
    const end = instance('manifold_end', o);
    const mods = Array.from({ length: n }, (_, i) => instance('manifold_port', [o[0] + i * MANIFOLD_PORT, o[1], o[2]]));
    instance('manifold_end', [o[0] + n * MANIFOLD_PORT, o[1], o[2]]).scale.x = -1;
    return { end, mods, n };
  }
  const count = (m: 'mixed' | 'direct' | 'primary') => parts.ports.filter((q) => q.manifold === m).length;
  // Direct plant: one manifold for every zone, where the mixed manifold sits in a Buffered plant.
  const primaryM = parts.direct ? manifold(PLACE.manifold.pos, count('primary')) : null;
  const mixedM = inUse.mixed ? manifold(PLACE.manifold.pos, count('mixed')) : null;
  const directM = inUse.direct ? manifold(PLACE.direct.manifold, count('direct')) : null;
  const manifolds = { primary: primaryM, mixed: mixedM, direct: directM };
  /** The manifold module each zone's pipes connect to. */
  const zoneModule = parts.ports.map((q) => manifolds[q.manifold]!.mods[q.port]);
  // Room tiles: one per zone (pickable as zone_i); its emitter is parented to the tile so a click on the
  // radiator / fan coil / loop also resolves to the zone.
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
    const lang = s.lang ?? 'en';
    const sig = lang + ':' + s.stats.map((t) => `${t.name}|${t.value}|${t.unit}|${t.text}`).join(';');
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
      const val = formatStat(t.value, t.unit, t.text, lang);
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
    tube(key, routePipe(from.p, from.d, to.p, to.d, 0.08, order), color, style, r, reverse);
  }
  /** A pipe along explicit waypoints (water runs from the first point to the last unless `reverse`). */
  function tube(key: string, pts: THREE.Vector3[], color: number, style: 'glass' | 'copper' = 'glass', r = 0.032, reverse = false) {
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

  // Primary pipes: exactly the ones the plant lists, in its build order (see primary-routes.ts for the ends).
  const partObj: Record<Part, THREE.Object3D | null> = {
    unit: odu, hydro, boiler, diverter, dhw, buffer, header, volumiser, manifold: (primaryM ?? mixedM)?.end ?? null,
  };
  const endOf = (e: PipeEnd) => {
    if (!('part' in e)) return at(e.at, e.dir);
    const port = portOf(partObj[e.part]!, e.port);
    // A tee on the pipe leaving a port: the branch leaves it in its own direction.
    return 'offset' in e ? { p: port.p.add(v(e.offset)), d: v(e.dir).normalize() } : port;
  };
  const KIND = { flow: [HOT, 0.032], return: [COLD, 0.032], ref_gas: [REF_GAS, 0.022], ref_liquid: [REF_LIQ, 0.017] } as const;
  const specs = primaryPipeSpecs(parts);
  for (const k of parts.primaryPipes) {
    const s = specs[k]!;
    const [color, r] = KIND[s.kind];
    const style = s.kind.startsWith('ref_') ? 'copper' : 'glass';
    const from = endOf(s.from), to = endOf(s.to);
    if (s.route === 'monobloc_flow') tube(k, monoblocFlowRoute(from, to), color, style, r);
    else if (s.route === 'monobloc_return') tube(k, monoblocReturnRoute(from, to), color, style, r);
    else if (s.route === 'straight') tube(k, [from.p, to.p], color, style, r);
    else if (s.route === 'behind') tube(k, behindRoute(from, to), color, style, r);
    else if (s.route === 'boiler') tube(k, boilerRoute(from, to, s.via), color, style, r, s.reverse ?? false);
    else pipe(k, from, to, color, style, r, s.order, s.reverse ?? false);
    // A brass tee body where a source pipe joins a distribution pipe (two- and three-pipe buffers).
    for (const e of [s.from, s.to]) if ('offset' in e) teeFitting(endOf(e).p);
  }
  function teeFitting(p: THREE.Vector3) {
    const g = new THREE.SphereGeometry(0.042, 16, 10);
    const m = new THREE.MeshStandardMaterial({ color: 0xc8913f, metalness: 1, roughness: 0.32 });
    const o = new THREE.Mesh(g, m);
    o.position.copy(p);
    o.castShadow = true;
    scene.add(o);
    disposables.push(g, m);
  }
  // expansion vessel: scenery drop pipe into the primary return (never shows flow)
  pipe('expansion', portOf(loaded['expansion_vessel'], 'port_in'), at(PLACE.expansionTee, [0, 1, 0]), COLD, 'glass', 0.02, ['y', 'z', 'x']);
  // secondary: buffer flow → mixer inlet; return bypass → mixer 2nd inlet; mixed water → Wilo (bottom in, top out) → manifold
  // (only called for the circuits plantParts() lists — plants with a buffer or header — so their parts exist)
  // Hydraulically separated: the distribution leaves the separator's +X side (buffer tappings or header ports).
  const dist = distributionPorts(parts);
  const distFrom = () => portOf((dist.part === 'header' ? header : buffer)!, dist.flow);
  const distBack = () => portOf((dist.part === 'header' ? header : buffer)!, dist.ret);
  const MIXED_MAINS: Record<MixedMain, () => void> = {
    sec_to_mixer: () => pipe('sec_to_mixer', distFrom(), portOf(mixer!, 'port_in'), WARM),
    mixer_to_pump: () => pipe('mixer_to_pump', portOf(mixer!, 'port_a'), portOf(circ!, 'port_in'), WARM, 'glass', 0.032, ['y', 'x', 'z']),
    pump_to_manifold: () => pipe('pump_to_manifold', portOf(circ!, 'port_out'), portOf(mixedM!.end, 'port_flow_in'), WARM),
    sec_return: () => pipe('sec_return', portOf(mixedM!.end, 'port_return_out'), distBack(), COOL),
    mixer_bypass: () => pipe('mixer_bypass', portOf(mixer!, 'port_b'), at(PLACE.bypassTee, [0, 1, 0]), COOL, 'glass', 0.026, ['y', 'z', 'x']),
  };
  // direct (unmixed) circuit: tee off the secondary flow (or the buffer itself) → its own pump → its own manifold;
  // the return tees into the secondary return behind the mixed manifold (or goes straight back to the buffer).
  const DIRECT_MAINS: Record<DirectMain, () => void> = {
    direct_flow: () => tube('direct_flow', directFlowRoute(distFrom().p, inUse.mixed, portOf(directPump!, 'port_in').p, directTeeX(parts)), WARM),
    direct_pump_to_manifold: () => pipe('direct_pump_to_manifold', portOf(directPump!, 'port_out'), portOf(directM!.end, 'port_flow_in'), WARM),
    direct_return: () => (inUse.mixed
      ? tube('direct_return', directReturnRoute(portOf(directM!.end, 'port_return_out').p), COOL)
      : pipe('direct_return', portOf(directM!.end, 'port_return_out'), distBack(), COOL)),
  };
  mains.mixed.forEach((k) => MIXED_MAINS[k]());
  mains.direct.forEach((k) => DIRECT_MAINS[k]());
  // Zone pipes: each in a lane of its own along the corridor, then forward on the floor to its tile
  // (front-row tiles are reached between two back-row tiles). See circuits.ts.
  const lanes = zoneLanes(zoneCount);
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
    const m = zoneModule[i], tile = layout[i];
    tube(`zone_${i}_flow`, zoneRoute(portOf(m, 'port_zone_flow'), flow, { lane: lanes[2 * i], tile, kind: 'flow' }), HOT, 'glass', PIPE_R_ZONE);
    tube(`zone_${i}_return`, zoneRoute(portOf(m, 'port_zone_return'), ret, { lane: lanes[2 * i + 1], tile, kind: 'return' }).reverse(),
      COLD, 'glass', PIPE_R_ZONE);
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
  // Only the tanks the plant has (a Direct plant has no buffer, and no cylinder when hot water is off).
  const waterDhw = dhw ? waterRig(dhw) : null, waterBuf = buffer ? waterRig(buffer) : null;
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
  odu?.traverse((o) => { if (/^fan(_\d+)?$/.test(o.name)) fans.push(o); });
  const impeller = circ ? byName(circ, 'impeller') : null;
  const directImpeller = directPump ? byName(directPump, 'impeller') : null;
  const emissiveOf = (root: THREE.Object3D, n: string) => {
    const m = byName(root, n) as THREE.Mesh;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    m.material = mat;
    disposables.push(mat);
    return mat;
  };
  const leds = {
    odu: odu ? emissiveOf(odu, 'led_status') : null,
    boiler: boiler ? emissiveOf(boiler, 'led_status') : null,
    diverter: diverter ? emissiveOf(diverter, 'led_status') : null,
    pump: circ ? emissiveOf(circ, 'led_ring') : null,
    directPump: directPump ? emissiveOf(directPump, 'led_ring') : null,
    zones: zoneModule.map((m) => emissiveOf(m, 'actuator_led')),
  };
  const emitterRoots = emitters.map((e) => e.root);
  const zoneTypes = cfg.zones.map((z) => z.type);
  const radiators = buildRadiators(zoneTypes, emitterRoots, byName, disposables);
  const fanCoils = buildFanCoils(zoneTypes, emitterRoots, byName, emissiveOf, disposables);
  // --- 3D-anchored labels (styled by the card: .chip, .hot, .cold, .off, .engonly, .minor) -------------
  const labelRenderer = new CSS2DRenderer();
  // isolate: the labels' own z-indexes stay inside this layer, so the HUD (status line, engineer panel) draws above them
  labelRenderer.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;isolation:isolate';
  host.appendChild(labelRenderer.domElement);
  appended.push(labelRenderer.domElement);
  /** Chip label elements and the string each shows, re-filled when the language changes. */
  const labelTexts: { el: HTMLElement; key: TKey }[] = [];
  let chipLang: Lang = 'en';
  function chip(anchor: THREE.Vector3, label: string, cls = '', key?: TKey): Chip {
    const c = makeChip(document, label, cls);   // text nodes only: zone names come from user config
    if (key && c.label) labelTexts.push({ el: c.label, key });
    const o = new CSS2DObject(c.root);
    o.position.copy(anchor);
    scene.add(o);
    return c;
  }
  const wp = (root: THREE.Object3D, n: string, dy = 0, dz = 0) => byName(root, n).getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, dy, dz));
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const above = (o: THREE.Object3D, dy = 0.25) => { const b = box(o); return new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + dy, (b.min.z + b.max.z) / 2); };
  const collM = primaryM ?? mixedM;
  // The unit whose water ports the Flow / Return chips sit below: the hydro unit, or the boiler on a boiler source.
  const waterUnit = hydro ?? (parts.heatPump ? null : boiler);
  // Hybrid: one Boiler label (supply and return lines, for the mapped sensors) off the boiler's lower-right corner, by
  // its pipe connections, so it never covers the casing. Minor: hidden on narrow cards.
  const boilerLines = { supply: !!cfg.entities.boiler_supply, ret: !!cfg.entities.boiler_return };
  // The boiler's own readings (modulation, flue, status, pellet / oil level): one minor chip each, only for mapped
  // sensors, stacked in one label with the hybrid's Boiler label (off the boiler's corner); on a boiler source above it.
  const readings = boiler ? boilerReadings(cfg) : [];
  const hybridLabel = parts.heatPump && (boilerLines.supply || boilerLines.ret);
  const boilerStack = boiler && (readings.length || hybridLabel) ? (() => {
    const el = document.createElement('div');
    el.className = 'chip-stack';
    const o = new CSS2DObject(el);
    // Off the boiler's left side, clear of the Flow / Return labels on its right (and, for the wall boiler, of the
    // headline numbers above it); a floor boiler's box would include an oil boiler's hidden hopper: anchor on its flue.
    const b = box(boiler);
    o.position.copy(parts.boilerModel === 'boiler_floor' ? wp(boiler, 'flue_top', 0.25).add(new THREE.Vector3(parts.heatPump ? -1.1 : -0.75, 0, 0))
      : parts.heatPump ? wp(boiler, 'port_flow_out').add(v(BOILER_CHIP))
      : new THREE.Vector3(b.min.x - 0.85, b.min.y + 0.1, (b.min.z + b.max.z) / 2));
    scene.add(o);
    return el;
  })() : null;
  const boilerChip = boilerStack && hybridLabel ? (() => {
    const c = makePairChip(document, t('en', 'chip.boiler'), 'minor', boilerLines);
    labelTexts.push({ el: c.label, key: 'chip.boiler' });
    boilerStack.appendChild(c.root);
    return c;
  })() : null;
  const readingChips = readings.map((r) => {
    const c = makeChip(document, t('en', r.key), 'minor');
    if (c.label) labelTexts.push({ el: c.label, key: r.key });
    boilerStack!.appendChild(c.root);
    return { role: r.role, chip: c };
  });
  const chips = {
    // no outdoor unit on a boiler source: the outside temperature hangs over the garden
    outdoor: chip(odu ? above(odu) : v([PLACE.outdoor.pos[0], 0.9, PLACE.outdoor.pos[2]]), t('en', 'chip.outside'), '', 'chip.outside'),
    // below the hydro unit, on its outgoing flow and incoming return pipes (George's review)
    // On their own pipe runs, clear of the refrigerant pair that rises at the hydro unit's left:
    // Flow sits on the hot run from the hydro unit towards the diverter, Return on the low return run along the wall.
    // A monobloc's indoor runs (in through the low wall) follow the same lines: same spots (INDOOR_CHIPS).
    // A boiler source's Flow / Return are the boiler's supply and return (deriveState), on its runs in the same spots.
    flow: chip(waterUnit ? new THREE.Vector3(wp(waterUnit, 'port_flow_out').x + 0.75, wp(waterUnit, 'port_flow_out').y - 0.02, -2.25) : v(INDOOR_CHIPS.flow), t('en', 'chip.flow'), 'hot', 'chip.flow'),
    ret: chip(waterUnit ? new THREE.Vector3(wp(waterUnit, 'port_return_in').x + 0.95, PLACE.returnJunction[1] + 0.16, -2.2) : v(INDOOR_CHIPS.ret), t('en', 'chip.return'), 'cold', 'chip.return'),
    // collector labels at the far end of the mixed (Direct plant: primary) manifold, level with their bars
    flowCollector: collM && chip(wp(collM.end, 'port_flow_in', 0.06, 0.08).add(new THREE.Vector3(collM.n * MANIFOLD_PORT + 0.55, 0, 0)), '', 'hot minor'),
    returnCollector: collM && chip(wp(collM.end, 'port_return_out', -0.06, 0.08).add(new THREE.Vector3(collM.n * MANIFOLD_PORT + 0.55, 0, 0)), '', 'cold minor'),
    // direct circuit: its flow temperature (when configured) at the far end of its manifold
    directFlow: directM && chip(wp(directM.end, 'port_flow_in', 0.06, 0.08).add(new THREE.Vector3(directM.n * MANIFOLD_PORT + 0.55, 0, 0)), t('en', 'chip.unmixed'), 'hot minor', 'chip.unmixed'),
    // tank chips only for the tanks the plant has
    dhwTop: dhw && chip(wp(dhw, 'probe_top', 0, 0.25), t('en', 'chip.hotWater'), 'hot minor', 'chip.hotWater'),
    bufTop: buffer && chip(wp(buffer, 'probe_top', 0, 0.25), t('en', 'chip.buffer'), 'hot minor', 'chip.buffer'),
    dhwBottom: dhw && chip(wp(dhw, 'probe_bottom', 0, 0.25), t('en', 'chip.cylinderBottom'), 'cold engonly', 'chip.cylinderBottom'),
    bufBottom: buffer && chip(wp(buffer, 'probe_bottom', 0, 0.25), t('en', 'chip.bufferBottom'), 'cold engonly', 'chip.bufferBottom'),
  };
  if (chips.flowCollector) labelTexts.push({ el: chips.flowCollector.value, key: 'chip.flowCollector' });
  if (chips.returnCollector) labelTexts.push({ el: chips.returnCollector.value, key: 'chip.returnCollector' });
  /** Fixed chip texts in `lang`; only touches the DOM when the language changed. */
  function setChipLanguage(lang: Lang, force = false) {
    if (lang === chipLang && !force) return;
    chipLang = lang;
    for (const { el, key } of labelTexts) el.textContent = t(lang, key);
  }
  setChipLanguage('en', true);
  const hasDirectTemp = !!cfg.circuits.direct.flow_temp;
  // zone label: floor name + its room/floor temperature when a sensor is configured
  const zoneChips = tiles.map((t, i) => {
    const b = box(byName(t, 'floor'));   // under the tile's front edge, whatever the emitter
    return chip(new THREE.Vector3((b.min.x + b.max.x) / 2, 0.12, b.max.z + 0.1), cfg.zones[i].name, 'minor');
  });

  // hydro unit's (monobloc: wall controller's) and boiler's displays (canvas texture on the UV-mapped `display` plane;
  // same aspect): a temperature and a status line.
  /** Burner symbol on a wall boiler's display: a blue flame (gas) or a lightning bolt (electric), at `alpha`. */
  function drawGlyph(g: CanvasRenderingContext2D, kind: 'flame' | 'bolt', alpha: number) {
    g.save();
    g.globalAlpha = alpha;
    g.translate(222, 46);
    if (kind === 'flame') {
      g.fillStyle = '#3d8bff';
      g.beginPath(); g.moveTo(0, -24); g.bezierCurveTo(15, -6, 17, 9, 0, 21); g.bezierCurveTo(-17, 9, -15, -6, 0, -24); g.fill();
      g.fillStyle = '#a8d4ff';
      g.beginPath(); g.moveTo(0, -3); g.bezierCurveTo(7, 5, 7, 13, 0, 17); g.bezierCurveTo(-7, 13, -7, 5, 0, -3); g.fill();
    } else {
      g.fillStyle = '#ffd34d';
      g.beginPath(); g.moveTo(5, -24); g.lineTo(-12, 4); g.lineTo(-1, 4); g.lineTo(-5, 24); g.lineTo(12, -4); g.lineTo(1, -4); g.closePath(); g.fill();
    }
    g.restore();
  }
  function screen(root: THREE.Object3D) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    (byName(root, 'display') as THREE.Mesh).material = mat;
    disposables.push(tex, mat);
    let sig = '';
    return (temp: number | null, status: string, glyph?: { kind: 'flame' | 'bolt'; alpha: number }) => {
      const text = temp === null ? '--.-°' : `${temp.toFixed(1)}°`;
      const next = `${text}|${status}|${glyph ? glyph.kind + glyph.alpha.toFixed(1) : ''}`;
      if (next === sig) return;
      sig = next;
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#05080e'; g.fillRect(0, 0, 256, 96);
      g.fillStyle = '#7fe3ff'; g.font = '600 44px system-ui, sans-serif';
      g.fillText(text, 16, 56);
      g.fillStyle = '#4f6a8a'; g.font = '600 18px system-ui, sans-serif';
      g.fillText(status, 16, 84);
      if (glyph) drawGlyph(g, glyph.kind, glyph.alpha);
      tex.needsUpdate = true;
    };
  }
  const unitScreen = hydro ?? controller ? screen((hydro ?? controller)!) : null;
  const boilerScreen = boiler ? screen(boiler) : null;
  // A wall boiler shows its burner on its display (pulsing while it burns, steady under reduced motion).
  const glyph = boiler && parts.boilerModel === 'boiler_wall' ? (cfg.boiler?.fuel === 'electric' ? 'bolt' : 'flame') : null;
  let glyphAlpha = 1;
  function drawDisplay(s: PlantState) {
    const lang = s.lang ?? 'en';
    unitScreen?.(s.temps.flow, screenLabel(s.mode, lang));
    const b = s.boiler;
    boilerScreen?.(b?.supply ?? null, t(lang, b?.running === true ? 'screen.burnerOn' : b?.running === false ? 'screen.standby' : 'screen.noData'),
      glyph && b?.burnerOn === true ? { kind: glyph, alpha: glyphAlpha } : undefined);
  }

  // --- burner on a floor boiler: the flame on the sight window, a halo around it, shimmer over the flue ---------
  const burner = boiler && parts.boilerModel === 'boiler_floor' ? (() => {
    const win = byName(boiler, 'sight_window') as THREE.Mesh;
    const flameMat = flameMaterial(cfg.boiler?.fuel === 'pellet' ? 'pellet' : 'oil');
    win.material = flameMat;
    const glowTex = glowTexture(document);
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a1e, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false });
    const halo = new THREE.Sprite(glowMat);
    halo.scale.set(0.5, 0.42, 1);
    halo.position.copy(win.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(0, 0, 0.05));
    scene.add(halo);
    const shimmerMat = shimmerMaterial();
    const shimmer = new THREE.Group();
    const plane = new THREE.PlaneGeometry(0.32, 0.7);
    for (const ry of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(plane, shimmerMat);
      m.rotation.y = ry;
      m.position.y = 0.36;
      shimmer.add(m);
    }
    shimmer.position.copy(wp(boiler, 'flue_top'));
    shimmer.visible = parts.flue;
    scene.add(shimmer);
    disposables.push(flameMat, glowTex, glowMat, shimmerMat, plane);
    return { flameMat, glowMat, shimmerMat };
  })() : null;
  // the pellet column in the hopper's window, scaled to the level (hidden without a reading)
  const hopperLevel = boiler && parts.hopper ? byName(boiler, 'hopper_level') : null;
  let flameLevel = 0, flameTime = 0, glyphDrawn = 0;
  /** A reading with no value greys its chip out. */
  const readingMissing = (role: BoilerReading, b: NonNullable<PlantState['boiler']>) => ({
    boiler_modulation: b.modulation, boiler_flue_temp: b.flueTemp, boiler_status: b.status, pellet_level: b.pelletLevel, oil_tank_level: b.oilTank,
  })[role] == null;

  // --- state application (no rebuilds) --------------------------------------------------
  let state: PlantState | null = null;
  function apply(s: PlantState) {
    state = s;
    dirty = true;
    const lang = s.lang ?? 'en';
    setChipLanguage(lang);
    const primary = s.primaryFlow === true;
    const on: Record<string, boolean> = {
      ...circuitFlowOn(s),
      ...primaryFlowOn(parts, s),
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
    radiators.apply(s.zones, cooling);
    fanCoils.apply(s.zones, cooling);
    s.zones.forEach((z, i) => {
      if (leds.zones[i]) leds.zones[i].emissiveIntensity = z.demand ? 2 : 0;
    });
    if (leds.odu) leds.odu.emissiveIntensity = s.compressor ? 3 : 0.2;
    if (leds.boiler) leds.boiler.emissiveIntensity = s.boiler?.running === true ? 3 : 0.2;
    if (leds.diverter) leds.diverter.emissiveIntensity = primary ? 3 : 0.2;
    if (leds.pump) leds.pump.emissiveIntensity = s.secondaryFlow === true ? 2.5 : 0.15;
    if (leds.directPump) leds.directPump.emissiveIntensity = s.directFlow === true ? 2.5 : 0.15;
    if (chips.directFlow) {
      // never guessed: no pump reading (or no pump configured) = "no data"
      chips.directFlow.value.textContent = s.directFlow === null ? t(lang, 'common.noData')
        : hasDirectTemp ? formatTemp(s.temps.direct, lang) : t(lang, s.directFlow ? 'chip.running' : 'chip.off');
      chips.directFlow.root.classList.toggle('off', s.directFlow !== true);
    }
    if (reducedMotion) glyphAlpha = 1;
    drawDisplay(s);
    const temp = (c: Chip, v: number | null) => setChipValue(c, v, formatTemp(v, lang));
    temp(chips.outdoor, s.temps.outdoor);
    temp(chips.flow, s.temps.flow);
    temp(chips.ret, s.temps.ret);
    if (boilerChip) {
      const sup = s.boiler?.supply ?? null, ret = s.boiler?.ret ?? null;
      setPairChip(boilerChip, { value: sup, text: formatTemp(sup, lang) }, { value: ret, text: formatTemp(ret, lang) });
    }
    const b = s.boiler;
    if (b) for (const r of readingChips) {
      r.chip.value.textContent = boilerReadingText(r.role, b, lang);
      r.chip.root.classList.toggle('off', readingMissing(r.role, b));
    }
    if (hopperLevel) {
      const level = b?.pelletLevel ?? null;
      hopperLevel.visible = level !== null;
      if (level !== null) hopperLevel.scale.y = Math.max(0.001, level / 100);
    }
    if (chips.dhwTop) temp(chips.dhwTop, s.temps.dhwTop);
    if (chips.bufTop) temp(chips.bufTop, s.temps.bufTop);
    if (chips.dhwBottom) temp(chips.dhwBottom, s.temps.dhwBottom);
    if (chips.bufBottom) temp(chips.bufBottom, s.temps.bufBottom);
    zoneChips.forEach((c, i) => {
      const z = s.zones[i];
      c.value.textContent = zoneChipText(cfg.zones[i], z, lang);
      c.root.classList.toggle('off', !zoneChipActive(z));
    });
    drawStats(s);
  }

  // --- loop ---------------------------------------------------------------------------
  const clock = new THREE.Clock();
  let raf = 0, fanSpeed = 0, running = true;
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
    const moving = !reducedMotion;
    for (const k in pipes) {
      const p = pipes[k];
      p.act = moving ? p.act + (p.target - p.act) * Math.min(1, dt * 2.5) : p.target;
      p.core.emissiveIntensity = 0.08 + 2.2 * p.act;
      if (moving && p.act > 0.02) { p.tex.offset.x -= p.dir * (dt * 0.7 / PULSE_SPACING) * p.act; anyFlow = true; }
      if (Math.abs(p.target - p.act) > 0.005) anyFlow = true;
    }
    for (const l of loops) {
      const goal = l.heating ? 1 : 0;
      l.act = moving ? l.act + (goal - l.act) * Math.min(1, dt * 2) : goal;
      l.mat.emissiveIntensity = 1.6 * l.act;
      if (moving && l.act > 0.02) { l.tex.offset.x -= (dt * 0.5 / PULSE_SPACING) * l.act; anyFlow = true; }
      if (Math.abs(goal - l.act) > 0.005) anyFlow = true;
    }
    const s = state;
    const fansSpinning = moving && s ? fanCoils.tick(s.zones, dt) : false;
    fanSpeed = moving
      ? fanSpeed + ((s?.compressor ? 13 : 0) - fanSpeed) * Math.min(1, dt * (s?.compressor ? 1.2 : 0.5))
      : 0;
    for (const f of fans) f.rotation.z -= fanSpeed * dt;
    if (moving && impeller && s?.secondaryFlow) impeller.rotation.z -= dt * 9;
    if (moving && directImpeller && s?.directFlow) directImpeller.rotation.z -= dt * 9;
    if (s) {
      if (waterDhw) paintWater(waterDhw, s.temps.dhwTop, s.temps.dhwBottom, 0.55);
      if (waterBuf) paintWater(waterBuf, s.temps.bufTop, s.temps.bufBottom, 0.5);
    }
    // Burner: the flame eases to its target (reduced motion: straight there, no frames of its own); a wall boiler's
    // display symbol pulses while it burns, redrawn at most 10 times a second.
    const target = flameTarget(s?.boiler);
    const step = flameStep(flameLevel, target, dt, moving);
    flameLevel = step.level;
    const flameAnimating = burner ? step.animating : glyph !== null && moving && target > 0;
    if (flameAnimating) flameTime += dt;
    if (burner) {
      burner.flameMat.uniforms.uLevel.value = flameLevel;
      burner.flameMat.uniforms.uTime.value = flameTime;
      burner.shimmerMat.uniforms.uLevel.value = flameLevel;
      burner.shimmerMat.uniforms.uTime.value = flameTime;
      const flick = moving ? 0.75 + 0.25 * Math.sin(flameTime * 9) * Math.sin(flameTime * 5.3) : 1;
      burner.glowMat.opacity = 0.9 * flameLevel * flick;
    } else if (glyph && s && flameAnimating && flameTime - glyphDrawn >= 0.1) {
      glyphDrawn = flameTime;
      glyphAlpha = 0.8 + 0.2 * Math.sin(flameTime * Math.PI * 2);
      drawDisplay(s);
    }
    const controlsMoving = controls.update();
    if (!needsFrame({ anyFlow, fanSpeed, controlsMoving, fansSpinning, flameAnimating, dirty })) return;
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
  // Aspect-aware framing: a narrow card pulls the camera back so the outdoor unit and all 8 tiles stay in frame.
  // Only on an actual size change; the user's orbit direction and zoom ratio are kept.
  let fitDist = new THREE.Vector3(...view.pos).distanceTo(new THREE.Vector3(...view.target));
  let lastW = 0, lastH = 0;
  const offset = new THREE.Vector3();
  function showView(next: CameraView | undefined) {
    // Without damping, update() also drops what is left of the last gesture.
    const damping = controls.enableDamping;
    touched = moved = false;
    chosen = next;
    controls.enableDamping = false;
    controls.update();
    const pose = poseOf(next, view, fitDist);
    controls.target.set(...pose.target);
    camera.position.set(...pose.pos);
    controls.update();
    controls.enableDamping = damping;
    dirty = true;
  }
  function resize() {
    const { w, h } = size();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);   // sizes every pass (incl. bloom) in device pixels
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    // Shifts the projection, not the camera: orbit, zoom and "reset view" keep working around the same target.
    camera.setViewOffset(w, h, 0, -sceneDrop(w) * h, w, h);
    if (w !== lastW || h !== lastH) {
      lastW = w; lastH = h;
      const fit = framedDistance(w / h, { outdoor: parts.heatPump });
      if (Math.abs(fit - fitDist) > 1e-6) controls.maxDistance = Math.max(20, fit * 1.5);
      if (!moved) {
        fitDist = fit;
        showView(chosen);
      } else if (Math.abs(fit - fitDist) > 1e-6) {
        offset.copy(camera.position).sub(controls.target).multiplyScalar(fit / fitDist);
        camera.position.copy(controls.target).add(offset);
        fitDist = fit;
      }
    }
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
  // Two fingers move or zoom the picture: neither of them is a tap, even when one stays still.
  let fingers = false;
  const onDown = (e: PointerEvent) => {
    fingers = !e.isPrimary;
    if (e.isPrimary) down.set(e.clientX, e.clientY);
  };
  const onUp = (e: PointerEvent) => {
    if (fingers || e.button !== 0) return;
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

  const onContextLost = () => opts.onContextLost?.();
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  return {
    apply,
    onPick(cb) { pickCb = cb; },
    resetView: showView,
    getView() {
      const at = controls.target, from = camera.position;
      chosen = readPose({ pos: [from.x, from.y, from.z], target: [at.x, at.y, at.z] }, view, fitDist);
      touched = moved = false;   // the view a resize restores from now on
      return chosen;
    },
    dispose() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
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
