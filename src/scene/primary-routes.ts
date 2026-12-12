/**
 * The primary pipes of a plant as pure data: for each key `plantParts()` lists, which part/port it starts and ends at
 * (or a fixed point such as the return junction), and how it is routed. Also the waypoint routes of the monobloc
 * water pipes, which come in through the low garden wall. The runtime draws exactly what `primaryPipeSpecs` returns.
 */
import { Vector3 } from 'three';
import { PLACE, ROOM, type V3 } from './layout-t1';
import { PORT_LEAD, simplify, type Axis } from './pipes';
import type { PlantParts, PrimaryPipe } from './plant';

/** Scene parts a primary pipe can connect to. `unit` = the outdoor unit; `manifold` = the zone manifold's first end. */
export type Part = 'unit' | 'hydro' | 'diverter' | 'dhw' | 'buffer' | 'volumiser' | 'manifold';
/** A model port, or a fixed point with the direction a pipe leaves it in (for the end: the direction pointing out). */
export type PipeEnd = { part: Part; port: string } | { at: V3; dir: V3 };

export interface PrimaryPipeSpec {
  from: PipeEnd;
  to: PipeEnd;
  kind: 'flow' | 'return' | 'ref_gas' | 'ref_liquid';
  /** Default: an orthogonal port-to-port route (`order`, see routePipe). `straight`: one leg, ends only. */
  route?: 'monobloc_flow' | 'monobloc_return' | 'straight';
  order?: Axis[];
  /** Water runs from `to` to `from`. */
  reverse?: boolean;
}

const J = PLACE.returnJunction;
const p = (part: Part, port: string): PipeEnd => ({ part, port });

export function primaryPipeSpecs(parts: PlantParts): Partial<Record<PrimaryPipe, PrimaryPipeSpec>> {
  const mono = parts.monobloc;
  const manifoldIn = p('manifold', 'port_flow_in');
  // Without a diverter the flow goes straight to the heating side: the buffer (heating only) or the manifold (direct).
  const flowTo = parts.diverter ? p('diverter', 'port_in') : parts.buffer ? p('buffer', 'port_primary_in') : manifoldIn;
  const all: Record<PrimaryPipe, PrimaryPipeSpec> = {
    // Refrigerant pair: back along the garden first, then along the back wall, then up — keeps the floor clear.
    // Heating: hot gas flows outdoor unit → hydro (condenser); liquid returns hydro → outdoor unit.
    ref_gas: { from: p('unit', 'port_ref_gas'), to: p('hydro', 'port_ref_gas'), kind: 'ref_gas', order: ['z', 'x', 'y'] },
    ref_liquid: { from: p('unit', 'port_ref_liquid'), to: p('hydro', 'port_ref_liquid'), kind: 'ref_liquid', order: ['z', 'x', 'y'], reverse: true },
    primary_flow: mono
      ? { from: p('unit', 'port_flow_out'), to: flowTo, kind: 'flow', route: 'monobloc_flow' }
      : { from: p('hydro', 'port_flow_out'), to: flowTo, kind: 'flow' },
    to_buffer: { from: p('diverter', 'port_a'), to: p('buffer', 'port_primary_in'), kind: 'flow' },
    // Along the back wall above the volumiser and the tiles' stubs, then down to the manifold.
    to_emitters: { from: p('diverter', 'port_a'), to: manifoldIn, kind: 'flow', order: ['z', 'x', 'y'] },
    to_dhw: { from: p('diverter', 'port_b'), to: p('dhw', 'port_coil_in'), kind: 'flow' },
    dhw_return: { from: p('dhw', 'port_coil_out'), to: { at: J, dir: [0, 0, 1] }, kind: 'return' },
    buffer_return: { from: p('buffer', 'port_primary_out'), to: { at: J, dir: [0, 0, 1] }, kind: 'return' },
    emitters_return: { from: p('manifold', 'port_return_out'), to: parts.volumiser ? p('volumiser', 'port_in') : { at: J, dir: [1, 0, 0] }, kind: 'return' },
    volumiser_out: { from: p('volumiser', 'port_out'), to: { at: J, dir: [1, 0, 0] }, kind: 'return', route: 'straight' },
    primary_return: mono
      ? { from: { at: J, dir: [-1, 0, 0] }, to: p('unit', 'port_return_in'), kind: 'return', route: 'monobloc_return' }
      : { from: { at: J, dir: [-1, 0, 0] }, to: p('hydro', 'port_return_in'), kind: 'return' },
  };
  return Object.fromEntries(parts.primaryPipes.map((k) => [k, all[k]]));
}

/* ------------------------------------------------------------------ monobloc water routes */

type Port = { p: Vector3; d: Vector3 };

/** Indoors the monobloc pipes run along the low garden wall's inside face (clear of the stats floor at x ≥ -3.25). */
const IN_X = ROOM.x0 + 0.1;
/**
 * The indoor flow run along the back wall: the line the split hydro unit's flow pipe takes today (its port's lead,
 * hydro at y 1.15 with the port 0.10 below it, minus PORT_LEAD; z of the port), so both unit kinds share it.
 */
const FLOW_RUN = { y: 0.97, z: -2.43 };

/**
 * Outdoor unit flow port (+X) → through the low wall at `PLACE.waterEntry[0]` → back along the wall's inside face →
 * up to the flow run along the back wall → to a port pointing -X (diverter `port_in`, buffer
 * `port_primary_in` or manifold `port_flow_in`).
 */
export function monoblocFlowRoute(unit: Port, to: Port): Vector3[] {
  const E = new Vector3(...PLACE.waterEntry[0]);
  const L = to.p.clone().addScaledVector(to.d, PORT_LEAD);
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  return simplify([unit.p.clone(), E, P(IN_X, E.y, E.z), P(IN_X, E.y, FLOW_RUN.z), P(IN_X, FLOW_RUN.y, FLOW_RUN.z),
    P(L.x, FLOW_RUN.y, FLOW_RUN.z), P(L.x, FLOW_RUN.y, L.z), P(L.x, L.y, L.z), to.p.clone()]);
}

/**
 * Return junction (leaving along -X) → along the low primary-return run past the expansion tee → forward along the
 * low wall's inside face → out through `PLACE.waterEntry[1]` → the outdoor unit's return port.
 */
export function monoblocReturnRoute(from: Port, unit: Port): Vector3[] {
  const R = new Vector3(...PLACE.waterEntry[1]);
  const F = from.p;
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  return simplify([F.clone(), P(IN_X, F.y, F.z), P(IN_X, R.y, F.z), P(IN_X, R.y, R.z), R, unit.p.clone()]);
}

/**
 * Flow / Return chip anchors on the indoor runs. For the split unit these are the positions the runtime computes
 * from the hydro unit's ports; a monobloc's indoor runs follow the same lines (see FLOW_RUN), so it uses the same spots.
 */
export const INDOOR_CHIPS: { flow: V3; ret: V3 } = {
  flow: [-1.68, FLOW_RUN.y + 0.06, -2.25],
  ret: [-1.58, PLACE.returnJunction[1] + 0.16, -2.2],
};
