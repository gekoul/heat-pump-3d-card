/**
 * Aspect-aware framing: on a narrow card the default camera is pulled back along its view direction until the
 * scene's horizontal extremes (outdoor unit … 8th room tile) fit. 16:9 keeps the default distance.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA, PLACE, ROOM, TILE, TILE_PITCH, tileLayout, type V3 } from './layout-t1';

/** Keep the extremes this far inside the frame edge (NDC). */
export const FRAME_MARGIN = 0.04;

const ODU_HALF_W = 0.49, ODU_H = 1.38, ODU_HALF_D = 0.2;   // outdoor_split.py casing (0.98 × 1.32 on 6 cm feet)
const lastTile = tileLayout(8)[7].pos;
const RIGHT = lastTile[0] + TILE_PITCH / 2 + 0.02;         // 8th tile's edge and the pipes in the gap beside it
const ROW0_BACK = tileLayout(1)[0].pos[2] - TILE.d / 2;
const UNIT_TOP = 0.65;                                      // wall units / stubs top out here

/** Scene points that must stay in frame, left and right. */
export const FRAME_POINTS: V3[] = (() => {
  const [ox, , oz] = PLACE.outdoor.pos, left = ox - ODU_HALF_W;
  return [
    [left, 0, oz + ODU_HALF_D], [left, ODU_H, oz + ODU_HALF_D], [left, 0, oz - ODU_HALF_D], [left, ODU_H, oz - ODU_HALF_D],
    [RIGHT, 0, lastTile[2] + TILE.d / 2], [RIGHT, UNIT_TOP, lastTile[2] - TILE.d / 2],
    [RIGHT, 0, ROW0_BACK], [RIGHT, UNIT_TOP, ROW0_BACK],
  ];
})();

/** Boiler-only plants have no outdoor unit: the garden is left out and the house (ROOM.x0 … 8th tile) framed instead. */
export const HOUSE_POINTS: V3[] = [
  [ROOM.x0, 0, ROOM.z1], [ROOM.x0, ROOM.wallH, ROOM.z0], [ROOM.x0, 0, ROOM.z0],
  ...FRAME_POINTS.filter((q) => q[0] === RIGHT),
];
/** Sideways shift of the boiler-only view: the camera looks at the house's middle instead of the plant's. */
const HOUSE_SHIFT_X = (ROOM.x0 + RIGHT) / 2 - CAMERA.target[0];

/** Default camera position and orbit target; without an outdoor unit both move right onto the house. */
export function cameraView(outdoor: boolean): { pos: V3; target: V3 } {
  if (outdoor) return { pos: CAMERA.pos, target: CAMERA.target };
  const shift = (v: V3): V3 => [v[0] + HOUSE_SHIFT_X, v[1], v[2]];
  return { pos: shift(CAMERA.pos), target: shift(CAMERA.target) };
}

/** Cards up to this width (px) get the full drop; from DROP_NONE on the headline numbers clear the wall by themselves. */
const DROP_FULL = 760, DROP_NONE = 1100, DROP = 0.13;

/** How far (fraction of the card's height) the picture moves down so the back wall clears the headline numbers. */
export function sceneDrop(width: number): number {
  return DROP * Math.min(1, Math.max(0, (DROP_NONE - width) / (DROP_NONE - DROP_FULL)));
}

const BASE = new Vector3(...CAMERA.pos).distanceTo(new Vector3(...CAMERA.target));
const MIN_ASPECT = 0.2;
/** The house view may come closer than the default, but not so close that the walls fill the frame vertically. */
const MIN_HOUSE = 0.6;

function fits(aspect: number, distance: number, cam: PerspectiveCamera, p: Vector3, outdoor: boolean): boolean {
  const view = cameraView(outdoor);
  const target = new Vector3(...view.target);
  cam.aspect = aspect;
  cam.position.copy(target).add(new Vector3(...view.pos).sub(target).setLength(distance));
  cam.lookAt(target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return (outdoor ? FRAME_POINTS : HOUSE_POINTS).every((q) => Math.abs(p.set(...q).project(cam).x) <= 1 - FRAME_MARGIN);
}

/**
 * Camera distance from the view target (along the default view direction) that frames the scene at `aspect`.
 * `outdoor: false` (no outdoor unit) frames the house alone from `cameraView(false)`, coming closer where it fits.
 */
export function framedDistance(aspect: number, opts?: { outdoor?: boolean }): number {
  // Array.map passes an index as the second argument; only a real options object counts.
  const outdoor = typeof opts === 'object' && opts !== null ? opts.outdoor !== false : true;
  if (!Number.isFinite(aspect)) return BASE;
  const a = Math.max(MIN_ASPECT, aspect);
  const cam = new PerspectiveCamera(CAMERA.fov, a, 0.1, 1000), p = new Vector3();
  let lo: number, hi: number;
  if (fits(a, BASE, cam, p, outdoor)) {
    if (outdoor) return BASE;
    lo = BASE * MIN_HOUSE;
    if (fits(a, lo, cam, p, false)) return lo;
    hi = BASE;
  } else {
    lo = BASE;
    hi = BASE * 2;
    while (!fits(a, hi, cam, p, outdoor)) hi *= 2;
  }
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fits(a, mid, cam, p, outdoor)) hi = mid; else lo = mid;
  }
  return hi;
}
