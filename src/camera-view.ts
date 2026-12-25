/**
 * The 3D view as six numbers relative to the standard one, so the same view fits any card width: the framed distance
 * changes with the card's shape, the zoom is a ratio to it. Used by the YAML `camera:` default and the per-device save.
 */
import { VIEW_KEY } from './identity';

export interface CameraView {
  /** Degrees around the house. */
  turn: number;
  /** Degrees; positive looks from higher up. */
  tilt: number;
  /** 1 = the standard distance, 2 = twice as close. */
  zoom: number;
  /** Metres the point looked at has moved (y up: the model sits lower in the picture). */
  x: number; y: number; z: number;
}
type V3 = [number, number, number];
export interface Pose { pos: V3; target: V3 }

/** How far (metres) the picture can be moved from the standard view, so the model cannot be lost. */
export const PAN_LIMIT = { x: 4, y: 3, z: 3 } as const;
/** Camera angle from straight above, radians. */
export const POLAR = { min: 0.45, max: 1.32 } as const;

const DEG = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits + 0;   // + 0: no "-0"

const LIMITS: Record<keyof CameraView, [standard: number, lo: number, hi: number]> = {
  turn: [0, -180, 180], tilt: [0, -90, 90], zoom: [1, 0.5, 4],
  x: [0, -PAN_LIMIT.x, PAN_LIMIT.x], y: [0, -PAN_LIMIT.y, PAN_LIMIT.y], z: [0, -PAN_LIMIT.z, PAN_LIMIT.z],
};
const KEYS = Object.keys(LIMITS) as (keyof CameraView)[];

function normalize(raw: unknown): CameraView | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  return Object.fromEntries(KEYS.map((k) => {
    const [standard, lo, hi] = LIMITS[k], v = r[k];
    return [k, typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : standard];
  })) as unknown as CameraView;
}

/** The YAML `camera:` block; undefined when it is missing, unusable or just the standard view. */
export function parseView(raw: unknown): CameraView | undefined {
  const v = normalize(raw);
  return v && KEYS.some((k) => v[k] !== LIMITS[k][0]) ? v : undefined;
}

const angles = ({ pos, target }: Pose) => {
  const [dx, dy, dz] = pos.map((p, i) => p - target[i]);
  const dist = Math.hypot(dx, dy, dz);
  return { dist, turn: Math.atan2(dx, dz), polar: Math.acos(clamp(dy / dist, -1, 1)) };
};

/** Camera position and orbit target of a view; `fit` is the framed distance at the card's current shape. */
export function poseOf(view: CameraView | undefined, base: Pose, fit: number): Pose {
  const v = view ?? normalize({})!;
  const b = angles(base);
  const turn = b.turn + v.turn / DEG;
  const polar = v.tilt ? clamp(b.polar - v.tilt / DEG, POLAR.min, POLAR.max) : b.polar;
  const dist = fit / v.zoom;
  const target: V3 = [base.target[0] + v.x, base.target[1] + v.y, base.target[2] + v.z];
  return {
    target,
    pos: [target[0] + dist * Math.sin(polar) * Math.sin(turn), target[1] + dist * Math.cos(polar),
      target[2] + dist * Math.sin(polar) * Math.cos(turn)],
  };
}

/** The view a camera is showing now (rounded: these numbers end up in people's YAML). */
export function readPose(pose: Pose, base: Pose, fit: number): CameraView {
  const now = angles(pose), b = angles(base);
  const turn = (now.turn - b.turn) * DEG;
  return normalize({
    turn: round(turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn, 1),
    tilt: round((b.polar - now.polar) * DEG, 1),
    zoom: round(fit / now.dist, 2),
    x: round(pose.target[0] - base.target[0], 2),
    y: round(pose.target[1] - base.target[1], 2),
    z: round(pose.target[2] - base.target[2], 2),
  })!;
}

/** `target` kept within PAN_LIMIT of the standard one. */
export function withinPan(target: V3, base: V3): V3 {
  const lim = [PAN_LIMIT.x, PAN_LIMIT.y, PAN_LIMIT.z];
  return target.map((v, i) => clamp(v, base[i] - lim[i], base[i] + lim[i])) as V3;
}

/** One saved view per dashboard page and plant layout. */
export const viewKey = (cfg: { template: string; source: string }, path = globalThis.location?.pathname ?? ''): string =>
  `${VIEW_KEY}:${path}|${cfg.template}|${cfg.source}`;

export function loadView(key: string): CameraView | undefined {
  try { return normalize(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { return undefined; }
}

/** False when the browser blocks storage. */
export function saveView(key: string, view: CameraView): boolean {
  try { localStorage.setItem(key, JSON.stringify(view)); return true; } catch { return false; }
}

export function clearView(key: string): void {
  try { localStorage.removeItem(key); } catch { /* storage may be blocked */ }
}
