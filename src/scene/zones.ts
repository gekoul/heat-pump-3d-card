/** Underfloor loop colouring. Linear RGB in 0..1. */

/** Supply water entering the loop (same hue as the hot flow pipes). */
export const LOOP_HOT: [number, number, number] = [1.0, 0.07, 0.03]; // a true red (George's review 2026-12-01)
/** Return water leaving the loop (same hue as the return pipes). */
export const LOOP_COLD: [number, number, number] = [0.16, 0.55, 1.0];
/** A zone with no water moving: plain pipe, no gradient. */
export const LOOP_IDLE: [number, number, number] = [0.32, 0.30, 0.30];

/**
 * Colour at position `t` along the loop (0 = inlet, 1 = outlet). While the zone is heating the water cools
 * gradually from LOOP_HOT to LOOP_COLD as it gives its heat to the floor; otherwise the loop is uniform.
 */
export function loopColor(t: number, heating: boolean): [number, number, number] {
  if (!heating) return [...LOOP_IDLE];
  const k = Math.min(1, Math.max(0, t));
  return [0, 1, 2].map((i) => LOOP_HOT[i] + (LOOP_COLD[i] - LOOP_HOT[i]) * k) as [number, number, number];
}
