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
  expansion: { pos: [-1.95, 0.75, -2.5] as V3, rotY: 0 },
  diverter: { pos: [-1.55, 0.95, -2.3] as V3, rotY: 0 },
  dhw: { pos: [-0.55, 0, -1.75] as V3, rotY: 0 },
  buffer: { pos: [1.0, 0, -1.75] as V3, rotY: 0 },
  mixer: { pos: [1.9, 1.15, -1.75] as V3, rotY: 0 },
  circulator: { pos: [2.25, 0.8, -1.75] as V3, rotY: 0 },
  manifold: { pos: [2.75, 0.45, -2.45] as V3 },     // first port module starts here (return bar axis)
  zones: { first: [2.6, 0, 0.6] as V3, pitch: 1.15 }, // UFH panel centres along +X
  returnJunction: [-1.3, 0.22, -2.3] as V3,
};

/** Room shell extents (inside floor) and the garden outside the low left wall. */
export const ROOM = { x0: -3.55, x1: 6.6, z0: -2.7, z1: 1.6, wallH: 2.6, lowWallH: 0.55 };
export const GARDEN = { x0: -6.6, x1: -3.55 };

/** Default camera framing. */
export const CAMERA = { pos: [0.4, 5.6, 11.4] as V3, target: [0.2, 0.5, -0.7] as V3, fov: 34 };
