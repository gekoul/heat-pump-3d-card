/** Template T1 (buffered) layout. Units: metres, three.js Y-up; models face +Z (towards the camera). */

/** One manifold port module (manifold_port.glb) is this long along the bar. */
export const MANIFOLD_PORT = 0.10;
/** Each end cap (manifold_end.glb) adds this much. */
export const MANIFOLD_END = 0.06;

export function manifoldLength(zones: number): number {
  return zones * MANIFOLD_PORT + 2 * MANIFOLD_END;
}

export type V3 = [number, number, number];

/** Where each component sits. `rotY` in radians. */
export const PLACE = {
  outdoor: { pos: [-5.1, 0, 0.2] as V3, rotY: 0 },
  hydro: { pos: [-2.6, 1.15, -2.45] as V3, rotY: 0 },
  // George's review 2026-12-01: vessel above the pipework (own drop pipe), diverter between cylinder and buffer,
  // Wilo inline on a vertical riser (in at the bottom, out at the top), mixer fed by buffer flow + return bypass.
  expansion: { pos: [-1.75, 1.5, -2.5] as V3, rotY: 0 },
  expansionTee: [-1.75, 0.2, -2.3] as V3,            // where the vessel's drop meets the primary return
  diverter: { pos: [0.18, 1.62, -1.75] as V3, rotY: 0 },
  dhw: { pos: [-0.55, 0, -1.75] as V3, rotY: 0 },
  buffer: { pos: [1.0, 0, -1.75] as V3, rotY: 0 },
  mixer: { pos: [1.86, 1.176, -1.75] as V3, rotY: 0 }, // level with the buffer's secondary flow tapping
  circulator: { pos: [2.3, 0.62, -1.75] as V3, rotY: 0 },  // front on the mixer's axis (George's review)
  manifold: { pos: [2.75, 0.45, -2.45] as V3 },     // first port module starts here (return bar axis)
  bypassTee: [1.86, 0.45, -2.45] as V3,              // mixer bypass joins the secondary return here
  zones: { first: [2.5, 0, 0.55] as V3, pitch: 1.08 }, // UFH panel centres along +X
  returnJunction: [0.18, 0.2, -2.3] as V3,           // cylinder + buffer returns meet behind the diverter
};

/** Statistics tiles painted on the empty floor in front of the tanks (x0..x1, z0..z1), 4 columns × 2 rows. */
export const STATS_FLOOR = { x0: -3.25, x1: 1.85, z0: -0.95, z1: 1.35, cols: 4, rows: 2 };

/** Room shell extents (inside floor) and the garden outside the low left wall. */
export const ROOM = { x0: -3.55, x1: 6.6, z0: -2.7, z1: 1.6, wallH: 2.6, lowWallH: 0.55 };
export const GARDEN = { x0: -6.6, x1: -3.55 };

/** Default camera framing. */
export const CAMERA = { pos: [0.4, 5.6, 11.4] as V3, target: [0.2, 0.5, -0.7] as V3, fov: 34 };
