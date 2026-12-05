/**
 * Aspect-aware framing: on a narrow card the default camera is pulled back along its view direction until the
 * scene's horizontal extremes (outdoor unit … 8th room tile) fit. 16:9 keeps the default distance.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA, PLACE, TILE, TILE_PITCH, tileLayout, type V3 } from './layout-t1';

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

const target = new Vector3(...CAMERA.target);
const dir = new Vector3(...CAMERA.pos).sub(target).normalize();
const BASE = new Vector3(...CAMERA.pos).distanceTo(target);
const MIN_ASPECT = 0.2;

function fits(aspect: number, distance: number, cam: PerspectiveCamera, p: Vector3): boolean {
  cam.aspect = aspect;
  cam.position.copy(target).addScaledVector(dir, distance);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return FRAME_POINTS.every((q) => Math.abs(p.set(...q).project(cam).x) <= 1 - FRAME_MARGIN);
}

/** Camera distance from `CAMERA.target` (along the default view direction) that frames the scene at `aspect`. */
export function framedDistance(aspect: number): number {
  if (!Number.isFinite(aspect)) return BASE;
  const a = Math.max(MIN_ASPECT, aspect);
  const cam = new PerspectiveCamera(CAMERA.fov, a, 0.1, 1000), p = new Vector3();
  if (fits(a, BASE, cam, p)) return BASE;
  let lo = BASE, hi = BASE * 2;
  while (!fits(a, hi, cam, p)) hi *= 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fits(a, mid, cam, p)) hi = mid; else lo = mid;
  }
  return hi;
}
