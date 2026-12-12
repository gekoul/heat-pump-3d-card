/**
 * Hydraulic circuits of template T1, as pure data: which circuits are built, their pipe keys and flow,
 * per-circuit manifold ports, and the waypoint routes of the zone and direct-circuit pipes.
 */
import { Vector3 } from 'three';
import type { Circuit } from '../config';
import { PLACE, TILE, TILE_PITCH, circuitsInUse, tileLayout, type V3 } from './layout-t1';
import { PORT_LEAD, simplify } from './pipes';

/* ------------------------------------------------------------------ ports and pipe keys */

/** Zones per circuit (zone indices, in zone order) and each zone's port index on its own circuit's manifold. */
export function assignPorts(zones: { circuit: Circuit }[]): { mixed: number[]; direct: number[]; port: number[] } {
  const out = { mixed: [] as number[], direct: [] as number[], port: [] as number[] };
  zones.forEach((z, i) => { out.port.push(out[z.circuit].length); out[z.circuit].push(i); });
  return out;
}

const MIXED_KEYS = ['sec_to_mixer', 'mixer_to_pump', 'pump_to_manifold', 'sec_return', 'mixer_bypass'] as const;
const DIRECT_KEYS = ['direct_flow', 'direct_pump_to_manifold', 'direct_return'] as const;
export type MixedMain = typeof MIXED_KEYS[number];
export type DirectMain = typeof DIRECT_KEYS[number];
export interface CircuitMains { mixed: MixedMain[]; direct: DirectMain[] }

/** Main pipes of each circuit that is built. */
export function circuitPipeKeys(inUse: { mixed: boolean; direct: boolean }): CircuitMains {
  return { mixed: inUse.mixed ? [...MIXED_KEYS] : [], direct: inUse.direct ? [...DIRECT_KEYS] : [] };
}

/**
 * What the scene builds for these zones: a circuit (its pump, manifold, valves and these mains) exists only when it
 * has mains here. The runtime decides everything circuit-related from this.
 */
export function circuitMains(zones: { circuit: Circuit }[]): CircuitMains {
  return circuitPipeKeys(circuitsInUse(zones));
}

/** Water moves in the mixed mains with the secondary pump, in the direct mains with the direct pump only. */
export function circuitFlowOn(s: { secondaryFlow: boolean | null; directFlow: boolean | null }): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const k of MIXED_KEYS) out[k] = s.secondaryFlow === true;
  for (const k of DIRECT_KEYS) out[k] = s.directFlow === true;
  return out;
}

/* ------------------------------------------------------------------ zone pipe routes */

/** Zone pipes are thinner than the mains so up to 16 of them fit side by side in the corridor behind the tiles. */
export const PIPE_R_ZONE = 0.016;
/** Height at which a zone pipe leaves its manifold port towards its lane (the return outlets' lead height). */
const ZLEG_Y = PLACE.manifold.pos[1] - 0.16;
/** Height of the corridor runs along X. */
const RUN_Y = 0.14;
/** Height of the runs towards the tiles: on the floor, under the corridor runs. */
const FLOOR_Y = 0.03;
/** Front-row pipes pass between back-row tiles stacked: flow above return. */
const GAP_Y = { flow: 0.075, return: 0.03 };
/** Corridor lanes (one per zone pipe) between the back wall and the back-row stubs. */
const LANE_FRONT = -2.08, LANE_BACK = -2.64, LANE_MAX_PITCH = 0.07;

/** Lane Z for every zone pipe: index 2i = zone i flow, 2i + 1 = its return (one lane further back). */
export function zoneLanes(zones: number): number[] {
  const n = 2 * zones;
  if (!n) return [];
  const pitch = n > 1 ? Math.min(LANE_MAX_PITCH, (LANE_FRONT - LANE_BACK) / (n - 1)) : 0;
  const front = (LANE_FRONT + LANE_BACK) / 2 + (pitch * (n - 1)) / 2;
  return Array.from({ length: n }, (_, k) => front - k * pitch);
}

const ROWS = tileLayout(8);
/** Between the back row's front edge and the front row's back edge. */
const STRIP_Z = (ROWS[0].pos[2] + TILE.d / 2 + ROWS[4].pos[2] - TILE.d / 2) / 2;

type Port = { p: Vector3; d: Vector3 };

/**
 * Waypoints from a manifold port (pointing down) to an emitter port, in the direction of the flow pipe:
 * down and along Z to the pipe's own lane, along X in the lane, then forward on the floor to the emitter
 * (front-row zones pass between two back-row tiles). Each pipe has a lane of its own, the corridor runs sit above
 * the floor runs, so no two zone pipes meet.
 */
export function zoneRoute(manifold: Port, emitter: Port, o: { lane: number; tile: { pos: V3; row: 0 | 1 }; kind: 'flow' | 'return' }): Vector3[] {
  const M = manifold.p, E = emitter.p;
  const L = E.clone().addScaledVector(emitter.d, PORT_LEAD);
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const pts = [M.clone(), P(M.x, ZLEG_Y, M.z), P(M.x, ZLEG_Y, o.lane), P(M.x, RUN_Y, o.lane)];
  if (o.tile.row === 0) {
    pts.push(P(L.x, RUN_Y, o.lane), P(L.x, FLOOR_Y, o.lane), P(L.x, FLOOR_Y, L.z));
  } else {
    const gx = o.tile.pos[0] + TILE_PITCH / 2, gy = GAP_Y[o.kind];
    pts.push(P(gx, RUN_Y, o.lane), P(gx, gy, o.lane), P(gx, gy, STRIP_Z), P(L.x, gy, STRIP_Z), P(L.x, gy, L.z));
  }
  pts.push(P(L.x, L.y, L.z), E.clone());
  return simplify(pts);
}

/* ------------------------------------------------------------------ direct circuit mains */

/** Direct circuit return runs behind the mixed manifold, clear of its bars and of the back wall. */
const DIRECT_RETURN_Z = -2.62;
/** The flow drops to the direct pump on a riser just left of it (clear of the mixed manifold). */
const RISER_DX = 0.15;

/**
 * Secondary flow → direct pump inlet (from below). `fromTee`: start on the secondary flow pipe at the tee
 * (mixed circuit present); otherwise start at the buffer's `port_sec_flow` (`start`).
 */
export function directFlowRoute(start: Vector3, fromTee: boolean, pumpIn: Vector3, teeX: number = PLACE.direct.tee[0]): Vector3[] {
  const tx = teeX, pz = PLACE.direct.pump[2], rx = PLACE.direct.pump[0] - RISER_DX, low = pumpIn.y - PORT_LEAD;
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const tee = P(tx, start.y, start.z);
  return simplify([fromTee ? tee : start.clone(), tee, P(tx, start.y, pz), P(rx, start.y, pz), P(rx, low, pz), P(pumpIn.x, low, pz), pumpIn.clone()]);
}

/** Direct manifold return outlet (pointing -X) → tee on the secondary return, behind the mixed manifold. */
export function directReturnRoute(out: Vector3): Vector3[] {
  const t = PLACE.direct.returnTee, x = out.x - PORT_LEAD;
  return simplify([out.clone(), new Vector3(x, out.y, out.z), new Vector3(x, out.y, DIRECT_RETURN_Z),
    new Vector3(t[0], out.y, DIRECT_RETURN_Z), new Vector3(...t)]);
}
