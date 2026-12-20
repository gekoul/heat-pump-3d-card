/** Template T1 (buffered) layout. Units: metres, three.js Y-up; models face +Z (towards the camera). */

import type { Circuit } from '../config';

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
  // Hydraulically separated with a low-loss header: the header stands where the buffer would (its supplies level with
  // the mixer, so the distribution flow runs straight to it).
  header: { pos: [1.0, 0, -1.75] as V3, rotY: 0 },
  mixer: { pos: [1.86, 1.176, -1.75] as V3, rotY: 0 }, // level with the buffer's secondary flow tapping
  circulator: { pos: [2.3, 0.62, -1.75] as V3, rotY: 0 },  // front on the mixer's axis (George's review)
  manifold: { pos: [2.75, 0.45, -2.45] as V3 },     // first port module starts here (return bar axis)
  bypassTee: [1.86, 0.45, -2.45] as V3,              // mixer bypass joins the secondary return here
  // Direct (unmixed) circuit, in the pipe corridor behind the tile rows (clear of tiles + stubs):
  // tee on the buffer → mixer secondary flow (X here; height/depth follow the buffer tapping), pump just right of the
  // mixed manifold (≤ 7 ports when a direct zone exists), its own manifold after it, return tee on the secondary return.
  direct: {
    tee: [1.62, 1.176, -1.75] as V3,
    pump: [3.8, 0.62, -2.3] as V3,
    manifold: [4.15, 0.45, -2.45] as V3,
    returnTee: [2.2, 0.45, -2.45] as V3,
  },
  returnJunction: [0.18, 0.2, -2.3] as V3,           // cylinder + buffer returns meet behind the diverter
  // Monobloc: the wall controller takes the hydro unit's wall spot (same x), at eye height. Its origin is the back of
  // the housing, so it sits on the back wall's face (ROOM.z0).
  // The model is 0.16 x 0.12 m; it is drawn at `scale` (about its back-centre origin, so it stays on the wall) so the
  // display reads at the default camera.
  controller: { pos: [-2.6, 1.45, -2.7] as V3, rotY: 0, scale: 2 },
  // Direct layout: the inline volumiser (Ø0.36 m, 0.71 m tall) stands on the floor in the space the buffer leaves,
  // left of the manifold, on the return run (z of the return junction); clear of the cylinder at x -0.55 and the tiles.
  // Turned half round so its inlet (high) faces the manifold (+X) and its outlet (low) the return junction (-X).
  volumiser: { pos: [1.3, 0, -2.3] as V3, rotY: Math.PI },
  // Monobloc water pipes (flow, return) pass the low garden wall at ROOM.x0, level with the unit's +X water ports
  // (outdoor_monobloc: 0.32 and 0.20 m above the floor, 0.09 m in front of the unit's origin), so the garden runs are straight.
  waterEntry: [[-3.55, 0.32, 0.29], [-3.55, 0.2, 0.29]] as V3[],
  // Wall-hung boiler (boiler_wall: 0.40 x 0.70 x 0.30 m; origin bottom-centre, depth-centred, back 0.02 off the wall).
  // Its water ports hang 0.10 below the casing, 0.10 in front of the origin (z -2.43, the hydro unit's run along the wall).
  // Boiler source: in the hydro unit's place (no heat pump, so no outdoor unit, hydro unit or wall controller).
  boiler: { pos: [-2.6, 1.15, -2.53] as V3, rotY: 0 },
  // Parallel hybrid: between the expansion vessel and the cylinder, high enough that its drops pass the heat pump's flow run.
  boilerHybrid: { pos: [-1.25, 1.4, -2.53] as V3, rotY: 0 },
  // Parallel hybrid: the heat pump's heating branch and the boiler's flow meet here, on the heat pump's flow run along
  // the back wall (y 0.97, z -2.43), at the buffer's source-inlet lead; the shared supply goes on into the separator.
  hybridJunction: [0.45, 0.97, -2.43] as V3,
  // Floor-standing boiler (boiler_floor, oil and pellet; see FLOOR_BOILER). Boiler source: in front of the hydro unit's
  // wall spot, its flow leaving the top into the hydro unit's flow run (y 0.97, z -2.43) and its return coming straight
  // along the return run (y 0.2, z -2.3) into its right side; the hopper stands on its -X side, clear of the low wall.
  boilerFloor: { pos: [-2.6, 0, -2.19] as V3, rotY: 0 },
  // Parallel hybrid: on the floor between the hydro unit and the cylinder, in front of the heat pump's runs along the
  // wall (its pipes climb over / drop under them on their way back to the wall, see FLOOR_BOILER_VIA).
  boilerFloorHybrid: { pos: [-1.6, 0, -1.9] as V3, rotY: 0 },
};

/**
 * Floor-standing boiler (boiler_floor.py): cabinet size, port and hopper offsets from its origin (bottom-centre,
 * depth-centred), in scene axes (+Y up, -Z towards the wall). The flow port is on the top near the back, pointing up;
 * the return on the right side, low, pointing +X. tests/assets.test.ts checks these against the GLB.
 */
export const FLOOR_BOILER = {
  w: 0.55, d: 0.60, h: 0.85,
  flowPort: [0.20, 0.89, -0.24] as V3,
  returnPort: [0.325, 0.20, -0.11] as V3,
  hopper: { dx: -0.575, dz: 0.045, w: 0.40, d: 0.45 },
};

/** Hybrid floor boiler: heights its runs pass the heat pump's runs at on their way back to the wall (flow over the
 * flow run at y 0.97, return under the return run at y 0.2). */
export const FLOOR_BOILER_VIA = { flow: 1.22, ret: 0.08 };

/** Room tile (floor patch + wall stub) dimensions, metres. zone_tile.py (Blender) mirrors these numbers. */
export const TILE = { w: 1.1, d: 1.0, stubH: 0.6, stubT: 0.05 };

const TILE_X0 = 2.5;          // centre of the first tile in a row (left edge clear of STATS_FLOOR.x1)
export const TILE_PITCH = 1.15;  // >= TILE.w so tiles never overlap
const TILE_Z = [-1.5, -0.2];  // row 0 (back, behind it the pipe corridor), row 1 (front)

/** Floor centres of the zone tiles in the user's order: up to 4 per row, back row first, left to right. */
export function tileLayout(n: number): { pos: V3; row: 0 | 1 }[] {
  const out: { pos: V3; row: 0 | 1 }[] = [];
  for (let i = 0; i < Math.min(n, 8); i++) {
    const row = (i < 4 ? 0 : 1) as 0 | 1;
    out.push({ pos: [TILE_X0 + (i % 4) * TILE_PITCH, 0, TILE_Z[row]], row });
  }
  return out;
}

/** Which hydraulic circuits carry zones; the mixed circuit is also shown when there are no zones yet. */
export function circuitsInUse(zones: { circuit: Circuit }[]): { mixed: boolean; direct: boolean } {
  return { mixed: zones.length === 0 || zones.some((z) => z.circuit === 'mixed'), direct: zones.some((z) => z.circuit === 'direct') };
}

/** Statistics tiles painted on the empty floor in front of the tanks (x0..x1, z0..z1), 4 columns × 2 rows. */
export const STATS_FLOOR = { x0: -3.25, x1: 1.85, z0: -0.95, z1: 1.35, cols: 4, rows: 2 };

/** Room shell extents (inside floor) and the garden outside the low left wall. */
export const ROOM = { x0: -3.55, x1: 6.6, z0: -2.7, z1: 1.6, wallH: 2.6, lowWallH: 0.55 };
export const GARDEN = { x0: -6.6, x1: -3.55 };

/** Default camera framing. */
export const CAMERA = { pos: [0.4, 5.6, 11.4] as V3, target: [0.2, 0.5, -0.7] as V3, fov: 34 };
