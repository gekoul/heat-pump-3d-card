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
export function loopColor(t: number, active: boolean, cooling = false): [number, number, number] {
  if (!active) return [...LOOP_IDLE];
  const k = Math.min(1, Math.max(0, t));
  // Heating: hot red in → blue out. Cooling: cold blue in → paler, slightly warmer blue out (never the heating red).
  const [a, b] = cooling ? [LOOP_COLD, LOOP_COOL_OUT] : [LOOP_HOT, LOOP_COLD];
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as [number, number, number];
}

/** Water leaving a cooling loop, having picked up heat from the floor. */
export const LOOP_COOL_OUT: [number, number, number] = [0.6, 0.78, 1.0];
