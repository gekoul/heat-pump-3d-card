import { Vector3 } from 'three';
import {
  assignPorts, circuitMains, circuitPipeKeys, circuitFlowOn, zoneLanes, zoneRoute, directFlowRoute, directReturnRoute, PIPE_R_ZONE,
} from '../src/scene/circuits';
import { MANIFOLD_PORT, PLACE, ROOM, TILE, tileLayout } from '../src/scene/layout-t1';
import type { Circuit, ZoneType } from '../src/config';

describe('per-circuit manifold ports', () => {
  it('assigns_ports_per_circuit_in_zone_order', () => {
    const a = assignPorts([{ circuit: 'mixed' }, { circuit: 'direct' }, { circuit: 'mixed' }, { circuit: 'direct' }, { circuit: 'direct' }]);
    expect(a.mixed).toEqual([0, 2]);
    expect(a.direct).toEqual([1, 3, 4]);
    expect(a.port).toEqual([0, 0, 1, 1, 2]);
  });
  it('no_zones_no_ports', () => {
    expect(assignPorts([])).toEqual({ mixed: [], direct: [], port: [] });
  });
});

describe('circuits built and their pipes', () => {
  it('mixed_only', () => {
    const k = circuitPipeKeys({ mixed: true, direct: false });
    expect(k.mixed).toEqual(['sec_to_mixer', 'mixer_to_pump', 'pump_to_manifold', 'sec_return', 'mixer_bypass']);
    expect(k.direct).toEqual([]);
  });
  it('direct_only_has_no_mixer_pipes', () => {
    const k = circuitPipeKeys({ mixed: false, direct: true });
    expect(k.mixed).toEqual([]);
    expect(k.direct).toEqual(['direct_flow', 'direct_pump_to_manifold', 'direct_return']);
  });
  it('both', () => {
    const k = circuitPipeKeys({ mixed: true, direct: true });
    expect(k.mixed.length).toBe(5);
    expect(k.direct.length).toBe(3);
  });
});

describe('circuit mains the scene builds (runtime calls circuitMains)', () => {
  const z = (circuit: Circuit) => ({ circuit });
  it('radiator_house_builds_no_mixed_mains', () => {
    const m = circuitMains([z('direct'), z('direct'), z('direct')]);
    expect(m.mixed).toEqual([]);
    expect(m.direct).toEqual(['direct_flow', 'direct_pump_to_manifold', 'direct_return']);
  });
  it('underfloor_only_builds_no_direct_mains', () => {
    const m = circuitMains([z('mixed'), z('mixed')]);
    expect(m.mixed).toEqual(['sec_to_mixer', 'mixer_to_pump', 'pump_to_manifold', 'sec_return', 'mixer_bypass']);
    expect(m.direct).toEqual([]);
  });
  it('no_zones_keeps_the_mixed_circuit', () => {
    expect(circuitMains([])).toEqual({ mixed: circuitPipeKeys({ mixed: true, direct: false }).mixed, direct: [] });
  });
  it('both_circuits', () => {
    const m = circuitMains([z('mixed'), z('direct')]);
    expect(m.mixed.length).toBe(5);
    expect(m.direct.length).toBe(3);
  });
});

describe('circuit flow', () => {
  it('direct_pipes_follow_the_direct_pump_only', () => {
    // hot-water mode: the secondary (mixed) pump is off, the direct pump keeps running
    const on = circuitFlowOn({ secondaryFlow: false, directFlow: true });
    expect(on.direct_flow && on.direct_pump_to_manifold && on.direct_return).toBe(true);
    expect(on.sec_to_mixer || on.pump_to_manifold || on.mixer_bypass).toBe(false);
  });
  it('no_data_stays_still', () => {
    const on = circuitFlowOn({ secondaryFlow: null, directFlow: null });
    expect(Object.values(on).some(Boolean)).toBe(false);
  });
  it('mixed_pipes_follow_the_secondary_pump', () => {
    const on = circuitFlowOn({ secondaryFlow: true, directFlow: false });
    expect(on.sec_to_mixer && on.mixer_to_pump && on.pump_to_manifold && on.sec_return && on.mixer_bypass).toBe(true);
    expect(on.direct_flow).toBe(false);
  });
});

/* ------------------------------------------------------------- geometry sanity -------------------------------------------- */
// Synthetic port positions from the Blender models (assets/*.glb nodes), placed as the runtime places them.

type Port = { p: Vector3; d: Vector3 };
const DOWN = new Vector3(0, -1, 0), BACK = new Vector3(0, 0, -1);

function manifoldPorts(origin: [number, number, number], i: number): { flow: Port; ret: Port } {
  const x = origin[0] + i * MANIFOLD_PORT;
  return {
    flow: { p: new Vector3(x + 0.024, origin[1] + 0.12, origin[2] + 0.11), d: DOWN },
    ret: { p: new Vector3(x + 0.076, origin[1] - 0.08, origin[2] + 0.11), d: DOWN },
  };
}
function emitterPorts(type: ZoneType, tile: [number, number, number]): { flow: Port; ret: Port } {
  const [tx, , tz] = tile;
  if (type === 'underfloor') {
    const z = tz + 0.025 - 0.48 * 0.9;
    return { flow: { p: new Vector3(tx - 0.42 * 1.0, 0.082, z), d: BACK }, ret: { p: new Vector3(tx + 0.45 * 1.0, 0.082, z), d: BACK } };
  }
  const mz = tz - 0.45;
  if (type === 'radiator') {
    return { flow: { p: new Vector3(tx - 0.445, 0.34 + 0.161, mz + 0.093), d: BACK }, ret: { p: new Vector3(tx + 0.445, 0.34 - 0.275, mz + 0.093), d: BACK } };
  }
  return { flow: { p: new Vector3(tx - 0.36, 0.34 - 0.305, mz + 0.075), d: BACK }, ret: { p: new Vector3(tx - 0.30, 0.34 - 0.305, mz + 0.075), d: BACK } };
}

/** Every zone pipe of a configuration, flow and return, as waypoint lists. */
function zonePipes(zones: { type: ZoneType; circuit: Circuit }[]): Vector3[][] {
  const ports = assignPorts(zones);
  const lanes = zoneLanes(zones.length);
  const layout = tileLayout(zones.length);
  const out: Vector3[][] = [];
  zones.forEach((z, i) => {
    const m = manifoldPorts(z.circuit === 'mixed' ? PLACE.manifold.pos : PLACE.direct.manifold, ports.port[i]);
    const e = emitterPorts(z.type, layout[i].pos);
    out.push(zoneRoute(m.flow, e.flow, { lane: lanes[2 * i], tile: layout[i], kind: 'flow' }));
    out.push(zoneRoute(m.ret, e.ret, { lane: lanes[2 * i + 1], tile: layout[i], kind: 'return' }));
  });
  return out;
}

/** Closest distance between segments ab and cd. */
function segDist(a: Vector3, b: Vector3, c: Vector3, d: Vector3): number {
  let best = Infinity;
  const N = 24;
  // dense sampling is plenty at these scales (segments are axis-aligned and ≤ 6 m)
  for (let i = 0; i <= N; i++) {
    const p = a.clone().lerp(b, i / N);
    const cd = d.clone().sub(c), t = Math.max(0, Math.min(1, p.clone().sub(c).dot(cd) / (cd.lengthSq() || 1)));
    best = Math.min(best, p.distanceTo(c.clone().addScaledVector(cd, t)));
  }
  for (let i = 0; i <= N; i++) {
    const p = c.clone().lerp(d, i / N);
    const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
    best = Math.min(best, p.distanceTo(a.clone().addScaledVector(ab, t)));
  }
  return best;
}

function minGap(pipes: Vector3[][]): number {
  let worst = Infinity;
  for (let i = 0; i < pipes.length; i++) {
    for (let j = i + 1; j < pipes.length; j++) {
      // skip the short leads into each pipe's own port (the ports themselves sit 5 cm apart on a manifold module)
      const A = pipes[i].slice(1, -1), B = pipes[j].slice(1, -1);
      for (let a = 0; a < A.length - 1; a++) for (let b = 0; b < B.length - 1; b++) worst = Math.min(worst, segDist(A[a], A[a + 1], B[b], B[b + 1]));
    }
  }
  return worst;
}

const CONFIGS: Record<string, { type: ZoneType; circuit: Circuit }[]> = {
  'eight zones': [
    ...Array.from({ length: 4 }, () => ({ type: 'underfloor' as ZoneType, circuit: 'mixed' as Circuit })),
    { type: 'radiator', circuit: 'direct' }, { type: 'radiator', circuit: 'direct' },
    { type: 'fan_coil', circuit: 'direct' }, { type: 'fan_coil', circuit: 'direct' },
  ],
  'default': [
    { type: 'underfloor', circuit: 'mixed' }, { type: 'underfloor', circuit: 'mixed' },
    { type: 'radiator', circuit: 'direct' }, { type: 'fan_coil', circuit: 'direct' },
  ],
  'interleaved eight': Array.from({ length: 8 }, (_, i) => (i % 2
    ? { type: (i % 4 === 1 ? 'radiator' : 'fan_coil') as ZoneType, circuit: 'direct' as Circuit }
    : { type: 'underfloor' as ZoneType, circuit: 'mixed' as Circuit })),
  'eight underfloor': Array.from({ length: 8 }, () => ({ type: 'underfloor' as ZoneType, circuit: 'mixed' as Circuit })),
  'eight radiators': Array.from({ length: 8 }, () => ({ type: 'radiator' as ZoneType, circuit: 'direct' as Circuit })),
};

describe('zone pipe routes', () => {
  for (const [name, zones] of Object.entries(CONFIGS)) {
    it(`no_two_zone_pipes_touch: ${name}`, () => {
      expect(minGap(zonePipes(zones))).toBeGreaterThanOrEqual(2 * PIPE_R_ZONE);
    });
  }
  it('routes_are_axis_aligned', () => {
    for (const pts of zonePipes(CONFIGS['eight zones'])) {
      for (let i = 1; i < pts.length; i++) {
        const d = pts[i].clone().sub(pts[i - 1]);
        expect([d.x, d.y, d.z].filter((c) => Math.abs(c) > 1e-9).length).toBe(1);
      }
    }
  });
  it('front_row_pipes_stay_clear_of_back_row_units', () => {
    // a back-row wall unit occupies its tile's width from the floor up to ~0.65 m, in front of the stub
    const back = tileLayout(8).filter((t) => t.row === 0);
    const pipes = zonePipes(CONFIGS['eight zones']).slice(8);   // zones 5–8
    for (const pts of pipes) {
      for (const p of pts) {
        for (const t of back) {
          const inX = Math.abs(p.x - t.pos[0]) < TILE.w / 2 + PIPE_R_ZONE;
          const inZ = p.z > t.pos[2] - TILE.d / 2 - TILE.stubT && p.z < t.pos[2] + TILE.d / 2;
          expect(inX && inZ).toBe(false);
        }
      }
    }
  });
  it('pipes_stay_inside_the_room', () => {
    for (const pts of zonePipes(CONFIGS['eight radiators'])) {
      for (const p of pts) {
        expect(p.x + PIPE_R_ZONE).toBeLessThan(ROOM.x1);
        expect(p.z - PIPE_R_ZONE).toBeGreaterThan(ROOM.z0);
        expect(p.y - PIPE_R_ZONE).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('direct circuit mains', () => {
  const pumpIn = new Vector3(PLACE.direct.pump[0], PLACE.direct.pump[1] - 0.125, PLACE.direct.pump[2]);
  const bufferFlow = new Vector3(1.47, 1.176, -1.75);
  it('flow_starts_on_the_secondary_flow_and_enters_the_pump_from_below', () => {
    const pts = directFlowRoute(bufferFlow, true, pumpIn);
    expect(pts[0].x).toBeCloseTo(PLACE.direct.tee[0]);
    expect(pts[0].y).toBeCloseTo(bufferFlow.y);
    expect(pts[pts.length - 1].distanceTo(pumpIn)).toBeLessThan(1e-9);
    expect(pts[pts.length - 2].y).toBeLessThan(pumpIn.y);
  });
  it('flow_from_the_buffer_port_without_mixed_circuit', () => {
    const pts = directFlowRoute(bufferFlow, false, pumpIn);
    expect(pts[0].distanceTo(bufferFlow)).toBeLessThan(1e-9);
  });
  it('flow_riser_clear_of_the_mixed_manifold_and_ports', () => {
    // the mixed manifold (≤ 7 ports when a direct zone exists) ends ~0.8 m after its origin
    const mixedEnd = PLACE.manifold.pos[0] + 7 * MANIFOLD_PORT + 0.1;
    const directStart = PLACE.direct.manifold[0] - 0.1;
    for (const p of directFlowRoute(bufferFlow, true, pumpIn).filter((q) => q.y < 1.0)) {
      expect(p.x > mixedEnd + 0.05 && p.x < directStart).toBe(true);
    }
  });
  it('return_joins_the_secondary_return_behind_the_mixed_manifold', () => {
    const out = new Vector3(PLACE.direct.manifold[0] - 0.095, PLACE.direct.manifold[1], PLACE.direct.manifold[2]);
    const pts = directReturnRoute(out);
    expect(pts[pts.length - 1].toArray()).toEqual(PLACE.direct.returnTee);
    // runs behind the mixed manifold bars (z −2.45) and in front of the back wall
    const behind = pts.filter((p) => p.z < PLACE.manifold.pos[2] - 0.1);
    expect(behind.length).toBeGreaterThan(0);
    for (const p of pts) expect(p.z - 0.032).toBeGreaterThan(ROOM.z0);
  });
});
