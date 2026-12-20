/**
 * The primary pipes of a plant as pure data: for each key `plantParts()` lists, which part/port it starts and ends at
 * (or a fixed point such as the return junction), and how it is routed. Also the waypoint routes of the monobloc
 * water pipes, which come in through the low garden wall. The runtime draws exactly what `primaryPipeSpecs` returns.
 */
import { Vector3 } from 'three';
import { FLOOR_BOILER_VIA, PLACE, ROOM, type V3 } from './layout-t1';
import { PORT_LEAD, simplify, type Axis } from './pipes';
import type { PlantParts, PrimaryPipe } from './plant';

/**
 * Scene parts a primary pipe can connect to. `unit` = the outdoor unit; `boiler` = the wall-hung boiler; `manifold` =
 * the zone manifold's first end.
 */
export type Part = 'unit' | 'hydro' | 'boiler' | 'diverter' | 'dhw' | 'buffer' | 'header' | 'volumiser' | 'manifold';
/**
 * A model port; a fixed point with the direction a pipe leaves it in (for the end: the direction pointing out); or a
 * tee: a point `offset` from a model port (on the pipe leaving that port) with the direction the branch leaves it in.
 */
export type PipeEnd = { part: Part; port: string } | { at: V3; dir: V3 } | { part: Part; port: string; offset: V3; dir: V3 };

export interface PrimaryPipeSpec {
  from: PipeEnd;
  to: PipeEnd;
  kind: 'flow' | 'return' | 'ref_gas' | 'ref_liquid';
  /**
   * Default: an orthogonal port-to-port route (`order`, see routePipe). `straight`: one leg, ends only.
   * `behind`: back behind the tanks first, along them, then forward into the end (see behindRoute).
   * `boiler`: from the hybrid boiler (`from`) back to the wall, along it, then forward into the end (see boilerRoute).
   */
  route?: 'monobloc_flow' | 'monobloc_return' | 'straight' | 'behind' | 'boiler';
  /** `boiler` route: the height it climbs or drops to after the lead, before heading back to the wall (floor boiler). */
  via?: number;
  order?: Axis[];
  /** Water runs from `to` to `from`. */
  reverse?: boolean;
}

const J = PLACE.returnJunction;
const HJ = PLACE.hybridJunction;
const p = (part: Part, port: string): PipeEnd => ({ part, port });

/**
 * Two- and three-pipe buffers: the source loop tees into the distribution pipes right beside the buffer's +X
 * tappings (on the straight lead out of the port, PORT_LEAD long), so source and distribution share the tank
 * connection. Both branches leave towards the back wall (-Z): the supply at mixer height, the return at the tank's low
 * tapping (its height follows the buffer litres, so the return runs back at that height instead of dropping to a fixed
 * level). The tees sit close to the tank so the unmixed circuit's riser (`directTeeX`) stays clear of them.
 */
export const TEE_DX = 0.03;
export const SUPPLY_TEE: PipeEnd = { part: 'buffer', port: 'port_sec_flow', offset: [TEE_DX, 0, 0], dir: [0, 0, -1] };
export const RETURN_TEE: PipeEnd = { part: 'buffer', port: 'port_sec_return', offset: [TEE_DX, 0, 0], dir: [0, 0, -1] };

/** Where the unmixed circuit's flow tee/riser sits on the secondary flow pipe: default, or further out for 2-/3-pipe buffers. */
export const SEPARATED_DIRECT_TEE_X = 1.71;
export function directTeeX(parts: Pick<PlantParts, 'separator'>): number {
  return parts.separator === 'buffer_2' || parts.separator === 'buffer_3' ? SEPARATED_DIRECT_TEE_X : PLACE.direct.tee[0];
}

/** The separator's source-side supply inlet and return outlet (template 'separated'). */
export function separatorSource(parts: Pick<PlantParts, 'separator'>): { inlet: PipeEnd; outlet: PipeEnd } {
  switch (parts.separator) {
    case 'header': return { inlet: p('header', 'port_src_in'), outlet: p('header', 'port_src_out') };
    // Two-pipe: shared supply tee and shared return tee (the tank has two connections).
    case 'buffer_2': return { inlet: SUPPLY_TEE, outlet: RETURN_TEE };
    // Three-pipe: shared supply tee; the source return has its own (lower) tank connection.
    case 'buffer_3': return { inlet: SUPPLY_TEE, outlet: p('buffer', 'port_primary_out') };
    // Four-port buffer (and the Buffered / Heating-only plants): every connection on the tank.
    default: return { inlet: p('buffer', 'port_primary_in'), outlet: p('buffer', 'port_primary_out') };
  }
}

/** Where the distribution (secondary) circuits start and end: the buffer's +X tappings or the header's +X ports. */
export function distributionPorts(parts: Pick<PlantParts, 'header'>): { part: 'buffer' | 'header'; flow: string; ret: string } {
  return parts.header
    ? { part: 'header', flow: 'port_dist_out', ret: 'port_dist_in' }
    : { part: 'buffer', flow: 'port_sec_flow', ret: 'port_sec_return' };
}

export function primaryPipeSpecs(parts: PlantParts): Partial<Record<PrimaryPipe, PrimaryPipeSpec>> {
  const mono = parts.monobloc;
  const hybrid = parts.heatPump && parts.boiler;
  // A floor-standing hybrid boiler's runs pass over the heat pump's flow run and under its return run.
  const via = (y: number) => (parts.boilerModel === 'boiler_floor' ? { via: y } : {});
  const manifoldIn = p('manifold', 'port_flow_in');
  const sep = separatorSource(parts);
  // Hybrid: the heat pump's heating branch ends at the hybrid supply junction, coming along the flow run (no
  // diverter) or down from the diverter; the shared supply goes on from there.
  const heatingInlet: PipeEnd = hybrid ? { at: HJ, dir: parts.diverter ? [0, 1, 0] : [-1, 0, 0] } : sep.inlet;
  // Without a diverter the flow goes straight to the heating side: the separator (separated), the buffer (heating
  // only) or the manifold (direct).
  const flowTo = parts.diverter ? p('diverter', 'port_in') : parts.separator ? heatingInlet
    : parts.buffer ? p('buffer', 'port_primary_in') : manifoldIn;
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
    // Separated: the diverter's heating port feeds the separator's source inlet. The supply tee of a two-/three-pipe
    // buffer sits on the tank's far (+X) side: reach it behind the tank, clear of its top.
    to_separator: 'offset' in heatingInlet
      ? { from: p('diverter', 'port_a'), to: heatingInlet, kind: 'flow', route: 'behind' }
      : { from: p('diverter', 'port_a'), to: heatingInlet, kind: 'flow' },
    // Source return: from the separator to the return junction. The two-pipe return tee and the header's return go
    // back towards the wall first (behind the tank, under the diverter and cylinder pipes).
    separator_return: {
      from: sep.outlet, to: { at: J, dir: [0, 0, 1] }, kind: 'return',
      ...(parts.separator === 'buffer_2' || parts.header ? { order: ['z', 'x', 'y'] as Axis[] } : {}),
    },
    // Boiler source: the boiler hangs in the hydro unit's place and its pipes take the hydro unit's runs.
    // Hybrid: the boiler's flow comes along the wall into the hybrid supply junction from behind; its return leaves
    // the return junction towards the wall (see boilerRoute).
    boiler_flow: hybrid
      ? { from: p('boiler', 'port_flow_out'), to: { at: HJ, dir: [0, 0, -1] }, kind: 'flow', route: 'boiler', ...via(FLOOR_BOILER_VIA.flow) }
      : { from: p('boiler', 'port_flow_out'), to: flowTo, kind: 'flow' },
    boiler_return: hybrid
      ? { from: p('boiler', 'port_return_in'), to: { at: J, dir: [0, 0, -1] }, kind: 'return', route: 'boiler', reverse: true,
        ...via(FLOOR_BOILER_VIA.ret) }
      : { from: { at: J, dir: [-1, 0, 0] }, to: p('boiler', 'port_return_in'), kind: 'return' },
    // Hybrid: on from the junction into the separator's source inlet: forward into the four-port buffer's inlet (the
    // junction sits on its lead), along the wall to the header's inlet or behind the tank to the shared supply tee.
    source_supply: { from: { at: HJ, dir: parts.separator === 'buffer' ? [0, 0, 1] : [1, 0, 0] }, to: sep.inlet, kind: 'flow' },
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

/** The `boiler` route's run along the back wall: behind the heat pump's flow run (z -2.43) and the return junction. */
export const BOILER_RUN_Z = -2.6;

/**
 * Hybrid boiler: out of its bottom port along the lead → back to BOILER_RUN_Z → down to the end's height → along the
 * wall → forward into the end along its lead (`to.d` points out of the end). Used for the flow into the hybrid supply
 * junction and (reversed) for the return from the return junction.
 */
export function boilerRoute(boiler: Port, to: Port, via?: number): Vector3[] {
  const A0 = boiler.p.clone().addScaledVector(boiler.d, PORT_LEAD);
  // A floor boiler first climbs / drops to `via` (clear of the heat pump's runs), then heads back to the wall.
  const A = via === undefined ? A0 : new Vector3(A0.x, via, A0.z);
  const L = to.p.clone().addScaledVector(to.d, PORT_LEAD);
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  return simplify([boiler.p.clone(), A0, A, P(A.x, A.y, BOILER_RUN_Z), P(A.x, L.y, BOILER_RUN_Z), P(L.x, L.y, BOILER_RUN_Z), L, to.p.clone()]);
}

/** The `behind` route's run along the back: behind the tanks (buffer back face z -2.15), in line with the return junction. */
export const BEHIND_Z = PLACE.returnJunction[2];

/**
 * Out of `from` along its lead → back to BEHIND_Z → along X at the lead's height → up/down to the end's height →
 * forward into the end along its lead (`to.d` points out of the end). Keeps a pipe from the diverter clear of the
 * buffer top on its way to a tee on the buffer's far side.
 */
export function behindRoute(from: Port, to: Port): Vector3[] {
  const A = from.p.clone().addScaledVector(from.d, PORT_LEAD);
  const L = to.p.clone().addScaledVector(to.d, PORT_LEAD);
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  return simplify([from.p.clone(), A, P(A.x, A.y, BEHIND_Z), P(L.x, A.y, BEHIND_Z), P(L.x, L.y, BEHIND_Z), L, to.p.clone()]);
}

/**
 * Flow / Return chip anchors on the indoor runs. For the split unit these are the positions the runtime computes
 * from the hydro unit's ports; a monobloc's indoor runs follow the same lines (see FLOW_RUN), so it uses the same spots.
 */
export const INDOOR_CHIPS: { flow: V3; ret: V3 } = {
  flow: [-1.68, FLOW_RUN.y + 0.06, -2.25],
  ret: [-1.58, PLACE.returnJunction[1] + 0.16, -2.2],
};
