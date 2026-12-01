/** Template T1 (buffered) layout constants and helpers. Units: metres, three.js Y-up. */

/** One manifold port module (manifold_port.glb) is this long along the bar. */
export const MANIFOLD_PORT = 0.10;
/** Each end cap (manifold_end.glb) adds this much. */
export const MANIFOLD_END = 0.06;

export function manifoldLength(zones: number): number {
  return zones * MANIFOLD_PORT + 2 * MANIFOLD_END;
}
