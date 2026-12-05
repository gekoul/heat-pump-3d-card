/** Wall emitters (radiators, fan coils): pure helpers the runtime animates them with. */
import { loopColor } from './zones';

/**
 * Radiator panel colours, written in place into `out` (RGB per vertex, no allocation).
 * Water enters at the top and leaves at the bottom: top = inlet colour, bottom = outlet colour,
 * `t = (maxY - y) / (maxY - minY)` along `loopColor`. Idle (`flowing` false) paints the panel uniform.
 */
export function radiatorColors(out: Float32Array, ys: Float32Array, minY: number, maxY: number, flowing: boolean, cooling: boolean): void {
  const span = maxY - minY || 1;
  for (let i = 0; i < ys.length; i++) {
    const c = loopColor((maxY - ys[i]) / span, flowing, cooling);
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
  }
}

/** Fan coil fan speed at full level, rad/s. */
export const FAN_MAX_RAD_S = 18;

/** Radians to turn a fan coil fan this frame at `level` (0..1); no level or 0 = still. */
export function fanSpin(level: number | null, dt: number): number {
  if (level === null || !(level > 0)) return 0;
  return FAN_MAX_RAD_S * Math.min(1, level) * dt;
}
