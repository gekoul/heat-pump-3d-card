import { Vector3 } from 'three';
import { plantParts, primaryFlowOn } from '../src/scene/plant';
import { BEHIND_Z, BOILER_RUN_Z, INDOOR_CHIPS, boilerRoute, SEPARATED_DIRECT_TEE_X, directTeeX, RETURN_TEE, SUPPLY_TEE, behindRoute, distributionPorts, monoblocFlowRoute, monoblocReturnRoute,
  primaryPipeSpecs, type Part, type PipeEnd } from '../src/scene/primary-routes';
import { FLOOR_BOILER, FLOOR_BOILER_VIA, PLACE, ROOM, STATS_FLOOR } from '../src/scene/layout-t1';
import { SEPARATORS, type Circuit } from '../src/config';
import manifest from '../assets/manifest.json';

type Cfg = Parameters<typeof plantParts>[0];
const z = (circuit: Circuit) => ({ name: 'Zone', circuit, type: 'radiator' as const });
const cfg = (o: Partial<Cfg> = {}): Cfg => ({
  template: 'buffered', unit: { kind: 'split' }, dhw: { litres: 200, immersion: false, enabled: true },
  inline_volumiser: false, zones: [z('mixed')], ...o,
} as Cfg);

/** Every config combination: 2 unit kinds × buffered/direct/heating only × cylinder on/off × volumiser on/off. */
const COMBOS: Cfg[] = [];
for (const kind of ['split', 'monobloc'] as const)
  for (const template of ['buffered', 'direct', 'heating_only'] as const)
    for (const enabled of [true, false])
      for (const vol of [true, false])
        COMBOS.push(cfg({ template, unit: { kind }, dhw: { litres: 200, immersion: false, enabled }, inline_volumiser: vol }));

/** Hydraulically separated: 4 separators × 2 unit kinds × cylinder on/off × zones on mixed only / direct only / both. */
const SEPARATED: Cfg[] = [];
for (const separator of SEPARATORS)
  for (const kind of ['split', 'monobloc'] as const)
    for (const enabled of [true, false])
      for (const zones of [[z('mixed')], [z('direct')], [z('mixed'), z('direct')]])
        SEPARATED.push(cfg({ template: 'separated', separator, unit: { kind }, dhw: { litres: 200, immersion: false, enabled }, zones }));

/** Boiler and parallel hybrid sources: 4 separators × 2 sources × 2 unit kinds × cylinder on/off × gas (wall) / oil, pellet (floor). */
const SOURCES: Cfg[] = [];
for (const source of ['boiler', 'hybrid'] as const)
  for (const separator of SEPARATORS)
    for (const kind of ['split', 'monobloc'] as const)
      for (const enabled of [true, false])
        for (const fuel of ['gas', 'oil', 'pellet'] as const)
          SOURCES.push(cfg({ template: 'separated', separator, source, unit: { kind }, dhw: { litres: 200, immersion: false, enabled },
            zones: [z('mixed'), z('direct')], boiler: { fuel } } as Partial<Cfg>));

const MANIFEST = manifest as Record<string, { nodes: string[] }>;
/** The model each part is drawn with. */
const modelOf = (part: Part, monobloc: boolean, boilerModel: string | null = 'boiler_wall'): string => ({
  unit: monobloc ? 'outdoor_monobloc' : 'outdoor_split', hydro: 'hydro_split', boiler: boilerModel ?? 'boiler_wall', diverter: 'diverter_3way', dhw: 'dhw_cylinder',
  buffer: 'buffer_tank', header: 'low_loss_header', volumiser: 'volumiser', manifold: 'manifold_end',
} as Record<Part, string>)[part];

const partOf = (e: PipeEnd): Part | null => ('part' in e ? e.part : null);
const v = (p: number[]) => new Vector3(p[0], p[1], p[2]);
const port = (p: number[], d: number[]) => ({ p: v(p), d: v(d) });

function orthogonal(pts: Vector3[]) {
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i].clone().sub(pts[i - 1]);
    const moving = [d.x, d.y, d.z].filter((c) => Math.abs(c) > 1e-9).length;
    expect(moving, `leg ${i - 1}→${i} is not axis-aligned`).toBe(1);
  }
}

describe('primary pipe specs', () => {
  it('a_spec_for_every_primary_pipe_and_nothing_else', () => {
    for (const c of [...COMBOS, ...SEPARATED, ...SOURCES]) {
      const p = plantParts(c);
      expect(Object.keys(primaryPipeSpecs(p)).sort()).toEqual([...p.primaryPipes].sort());
    }
  });
  it('specs_only_use_parts_the_plant_has', () => {
    for (const c of [...COMBOS, ...SEPARATED, ...SOURCES]) {
      const p = plantParts(c);
      const has: Record<Part, boolean> = {
        unit: p.heatPump, hydro: p.heatPump && !p.monobloc, boiler: p.boiler, diverter: p.diverter, dhw: p.cylinder, buffer: p.buffer, header: p.header, volumiser: p.volumiser, manifold: true,
      };
      for (const s of Object.values(primaryPipeSpecs(p))) {
        for (const e of [s.from, s.to]) {
          const part = partOf(e);
          if (part) expect(has[part], `${part} used but not built`).toBe(true);
        }
      }
    }
  });
  it('buffered_split_specs_are_todays_pipes', () => {
    const s = primaryPipeSpecs(plantParts(cfg()));
    expect(s.ref_gas).toMatchObject({ from: { part: 'unit', port: 'port_ref_gas' }, to: { part: 'hydro', port: 'port_ref_gas' }, kind: 'ref_gas', order: ['z', 'x', 'y'] });
    expect(s.ref_liquid).toMatchObject({ kind: 'ref_liquid', order: ['z', 'x', 'y'], reverse: true });
    expect(s.primary_flow).toEqual({ from: { part: 'hydro', port: 'port_flow_out' }, to: { part: 'diverter', port: 'port_in' }, kind: 'flow' });
    expect(s.to_buffer).toEqual({ from: { part: 'diverter', port: 'port_a' }, to: { part: 'buffer', port: 'port_primary_in' }, kind: 'flow' });
    expect(s.buffer_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: PLACE.returnJunction, dir: [0, 0, 1] }, kind: 'return' });
    expect(s.primary_return).toEqual({ from: { at: PLACE.returnJunction, dir: [-1, 0, 0] }, to: { part: 'hydro', port: 'port_return_in' }, kind: 'return' });
  });
  it('monobloc_water_comes_from_the_outdoor_unit_through_the_wall', () => {
    const s = primaryPipeSpecs(plantParts(cfg({ unit: { kind: 'monobloc' } })));
    expect(s.primary_flow).toMatchObject({ from: { part: 'unit', port: 'port_flow_out' }, route: 'monobloc_flow' });
    expect(s.primary_return).toMatchObject({ to: { part: 'unit', port: 'port_return_in' }, route: 'monobloc_return' });
  });
  it('direct_without_diverter_flows_straight_to_the_manifold', () => {
    const s = primaryPipeSpecs(plantParts(cfg({ template: 'direct', dhw: { litres: 200, immersion: false, enabled: false } })));
    expect(s.primary_flow!.to).toEqual({ part: 'manifold', port: 'port_flow_in' });
    expect(s.emitters_return).toMatchObject({ from: { part: 'manifold', port: 'port_return_out' }, to: { at: PLACE.returnJunction } });
  });
  it('heating_only_split_flows_from_the_hydro_straight_into_the_buffer', () => {
    const s = primaryPipeSpecs(plantParts(cfg({ template: 'heating_only', dhw: { litres: 200, immersion: false, enabled: false } })));
    expect(Object.keys(s).sort()).toEqual(['buffer_return', 'primary_flow', 'primary_return', 'ref_gas', 'ref_liquid']);
    expect(s.primary_flow).toEqual({ from: { part: 'hydro', port: 'port_flow_out' }, to: { part: 'buffer', port: 'port_primary_in' }, kind: 'flow' });
    expect(s.buffer_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: PLACE.returnJunction, dir: [0, 0, 1] }, kind: 'return' });
    expect(s.primary_return).toEqual({ from: { at: PLACE.returnJunction, dir: [-1, 0, 0] }, to: { part: 'hydro', port: 'port_return_in' }, kind: 'return' });
  });
  it('heating_only_monobloc_comes_through_the_wall_into_the_buffer', () => {
    const s = primaryPipeSpecs(plantParts(cfg({ template: 'heating_only', unit: { kind: 'monobloc' }, dhw: { litres: 200, immersion: false, enabled: false } })));
    expect(Object.keys(s).sort()).toEqual(['buffer_return', 'primary_flow', 'primary_return']);
    expect(s.primary_flow).toEqual({ from: { part: 'unit', port: 'port_flow_out' }, to: { part: 'buffer', port: 'port_primary_in' }, kind: 'flow', route: 'monobloc_flow' });
    expect(s.primary_return).toMatchObject({ to: { part: 'unit', port: 'port_return_in' }, route: 'monobloc_return' });
  });
  it('direct_with_diverter_and_volumiser', () => {
    const s = primaryPipeSpecs(plantParts(cfg({ template: 'direct', inline_volumiser: true })));
    expect(s.to_emitters).toMatchObject({ from: { part: 'diverter', port: 'port_a' }, to: { part: 'manifold', port: 'port_flow_in' } });
    expect(s.emitters_return).toMatchObject({ from: { part: 'manifold', port: 'port_return_out' }, to: { part: 'volumiser', port: 'port_in' } });
    expect(s.volumiser_out).toMatchObject({ from: { part: 'volumiser', port: 'port_out' }, to: { at: PLACE.returnJunction } });
  });
});

describe('hydraulically separated pipe specs', () => {
  const sep = (separator: string, o: Partial<Cfg> = {}) =>
    primaryPipeSpecs(plantParts(cfg({ template: 'separated', separator, dhw: { litres: 200, immersion: false, enabled: false }, ...o } as Partial<Cfg>)));
  const withDhw = { dhw: { litres: 200, immersion: false, enabled: true } };
  const J = PLACE.returnJunction;

  it('every_pipe_has_a_flow_key_and_every_end_is_a_real_port', () => {
    for (const c of [...COMBOS, ...SEPARATED, ...SOURCES]) {
      const p = plantParts(c);
      const flow = primaryFlowOn(p, { compressor: true, primaryFlow: true, diverter: 'heating' });
      for (const [k, s] of Object.entries(primaryPipeSpecs(p))) {
        expect(typeof flow[k], `${k} has no flow key`).toBe('boolean');
        for (const e of [s!.from, s!.to]) {
          if (!('part' in e)) continue;
          const model = modelOf(e.part, p.monobloc, p.boilerModel);
          expect(p.models, `${k}: ${model} not loaded`).toContain(model);
          expect(MANIFEST[model].nodes, `${k}: ${model} has no ${e.port}`).toContain(e.port);
        }
      }
      // the distribution mains start and end on ports of the separator the plant has
      if (p.separator) {
        const d = distributionPorts(p);
        const model = modelOf(d.part, p.monobloc);
        expect(p.models).toContain(model);
        expect(MANIFEST[model].nodes).toEqual(expect.arrayContaining([d.flow, d.ret]));
      }
    }
  });
  it('four_port_buffer_uses_its_own_source_ports', () => {
    const s = sep('buffer');
    expect(Object.keys(s).sort()).toEqual(['primary_flow', 'primary_return', 'ref_gas', 'ref_liquid', 'separator_return']);
    expect(s.primary_flow).toEqual({ from: { part: 'hydro', port: 'port_flow_out' }, to: { part: 'buffer', port: 'port_primary_in' }, kind: 'flow' });
    expect(s.separator_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: J, dir: [0, 0, 1] }, kind: 'return' });
    expect(sep('buffer', withDhw).to_separator).toEqual({ from: { part: 'diverter', port: 'port_a' }, to: { part: 'buffer', port: 'port_primary_in' }, kind: 'flow' });
    expect(distributionPorts(plantParts(cfg({ template: 'separated', separator: 'buffer' } as Partial<Cfg>))))
      .toEqual({ part: 'buffer', flow: 'port_sec_flow', ret: 'port_sec_return' });
  });
  it('two_pipe_buffer_tees_into_both_distribution_pipes', () => {
    const s = sep('buffer_2');
    expect(s.primary_flow!.to).toEqual(SUPPLY_TEE);
    expect(s.separator_return).toEqual({ from: RETURN_TEE, to: { at: J, dir: [0, 0, 1] }, kind: 'return', order: ['z', 'x', 'y'] });
    expect(SUPPLY_TEE).toMatchObject({ part: 'buffer', port: 'port_sec_flow' });
    expect(RETURN_TEE).toMatchObject({ part: 'buffer', port: 'port_sec_return' });
    // the diverter reaches the supply tee behind the tank
    expect(sep('buffer_2', withDhw).to_separator).toEqual({ from: { part: 'diverter', port: 'port_a' }, to: SUPPLY_TEE, kind: 'flow', route: 'behind' });
    // monobloc: through the wall straight to the tee
    expect(sep('buffer_2', { unit: { kind: 'monobloc' } }).primary_flow).toMatchObject({ to: SUPPLY_TEE, route: 'monobloc_flow' });
  });
  it('three_pipe_buffer_shares_the_supply_tee_and_returns_separately', () => {
    const s = sep('buffer_3');
    expect(s.primary_flow!.to).toEqual(SUPPLY_TEE);
    expect(s.separator_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: J, dir: [0, 0, 1] }, kind: 'return' });
  });
  it('tees_sit_on_the_distribution_ports_straight_lead', () => {
    for (const t of [SUPPLY_TEE, RETURN_TEE]) {
      if (!('offset' in t)) throw new Error('not a tee');
      const [dx, dy, dz] = t.offset;
      expect(dy).toBe(0);
      expect(dz).toBe(0);
      expect(dx).toBeGreaterThan(0.02);       // clear of the stub's union
      expect(dx).toBeLessThan(0.08);          // before the pipe's first bend (PORT_LEAD)
      expect(t.dir).toEqual([0, 0, -1]);      // both branches leave towards the back wall
    }
  });
  it('shared_supply_tee_is_clear_of_the_unmixed_riser', () => {
    const tipX = 1.47; // buffer at PLACE.buffer.pos[0] + Ø800 tank radius 0.4 + 0.07 stub
    if (!('offset' in SUPPLY_TEE)) throw new Error('not a tee');
    for (const separator of ['buffer_2', 'buffer_3']) {
      for (const litres of [100, 200, 500]) {
        const parts = plantParts(cfg({ template: 'separated', separator, buffer: { litres }, zones: [z('mixed'), z('direct')] } as Partial<Cfg>));
        const teeX = tipX + SUPPLY_TEE.offset[0];
        expect(directTeeX(parts) - teeX, `${separator} ${litres} L`).toBeGreaterThanOrEqual(0.2);
        expect(directTeeX(parts)).toBe(SEPARATED_DIRECT_TEE_X);
        // still on the secondary flow pipe, short of the mixer's inlet lead (mixer x - 0.07 - PORT_LEAD)
        expect(directTeeX(parts)).toBeLessThan(PLACE.mixer.pos[0] - 0.07);
      }
    }
  });
  it('two_pipe_return_runs_back_at_the_tapping_height_for_any_litres', () => {
    // no fixed drop: the return leaves towards the wall first (z, x, y), so the run is clean for 100 L as for 500 L
    expect(sep('buffer_2').separator_return!.order).toEqual(['z', 'x', 'y']);
    expect((RETURN_TEE as { dir: number[] }).dir).toEqual([0, 0, -1]);
  });
  it('other_layouts_keep_their_pipe_specs_and_riser_position', () => {
    for (const c of [...COMBOS, ...SEPARATED.filter((c) => c.separator === 'buffer' || c.separator === 'header')]) {
      const p = plantParts(c);
      expect(directTeeX(p)).toBe(PLACE.direct.tee[0]);
      for (const sp of Object.values(primaryPipeSpecs(p))) {
        for (const e of [sp!.from, sp!.to]) expect('offset' in e).toBe(false);
        if (sp!.route === 'behind') throw new Error('unexpected behind route');
      }
    }
    // four-port and header returns / the buffered return are unchanged
    expect(sep('buffer').separator_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: J, dir: [0, 0, 1] }, kind: 'return' });
    expect(sep('header').separator_return).toMatchObject({ order: ['z', 'x', 'y'] });
    expect(primaryPipeSpecs(plantParts(cfg())).buffer_return).toEqual({ from: { part: 'buffer', port: 'port_primary_out' }, to: { at: J, dir: [0, 0, 1] }, kind: 'return' });
  });
  it('header_has_source_ports_on_one_side_and_distribution_on_the_other', () => {
    const s = sep('header');
    expect(s.primary_flow!.to).toEqual({ part: 'header', port: 'port_src_in' });
    expect(s.separator_return).toMatchObject({ from: { part: 'header', port: 'port_src_out' }, to: { at: J } });
    expect(sep('header', withDhw).to_separator).toMatchObject({ from: { part: 'diverter', port: 'port_a' }, to: { part: 'header', port: 'port_src_in' } });
    expect(distributionPorts(plantParts(cfg({ template: 'separated', separator: 'header' } as Partial<Cfg>))))
      .toEqual({ part: 'header', flow: 'port_dist_out', ret: 'port_dist_in' });
  });
  it('behind_route_goes_round_the_back_of_the_tank', () => {
    const from = port([PLACE.diverter.pos[0] + 0.085, PLACE.diverter.pos[1], PLACE.diverter.pos[2]], [1, 0, 0]);
    const tee = port([1.51, 1.176, -1.75], [0, 0, -1]);
    const r = behindRoute(from, tee);
    orthogonal(r);
    expect(r[0].distanceTo(from.p)).toBeLessThan(1e-9);
    expect(r[r.length - 1].distanceTo(tee.p)).toBeLessThan(1e-9);
    // the run along X is behind the buffer (back face z -1.75 - 0.4)
    const alongX = r.findIndex((p, i) => i > 0 && Math.abs(p.x - r[i - 1].x) > 0.5);
    expect(r[alongX].z).toBe(BEHIND_Z);
    expect(BEHIND_Z).toBeLessThan(PLACE.buffer.pos[2] - 0.45);
    // enters the tee against its direction
    expect(r[r.length - 1].clone().sub(r[r.length - 2]).normalize().dot(tee.d)).toBeCloseTo(-1);
  });
});

describe('monobloc water routes', () => {
  // outdoor_monobloc ports (GLB): flow (0.74, 0.32, 0.09), return (0.74, 0.20, 0.09), both +X; unit at PLACE.outdoor.
  const o = PLACE.outdoor.pos;
  const unitFlow = port([o[0] + 0.74, 0.32, o[2] + 0.09], [1, 0, 0]);
  const unitRet = port([o[0] + 0.74, 0.20, o[2] + 0.09], [1, 0, 0]);
  const divIn = port([PLACE.diverter.pos[0] - 0.085, PLACE.diverter.pos[1], PLACE.diverter.pos[2]], [-1, 0, 0]);
  const manIn = port([PLACE.manifold.pos[0] - 0.095, PLACE.manifold.pos[1] + 0.2, PLACE.manifold.pos[2]], [-1, 0, 0]);
  const J = port(PLACE.returnJunction, [-1, 0, 0]);
  const has = (pts: Vector3[], q: number[]) => pts.some((p) => p.distanceTo(v(q)) < 1e-9);
  /** Indoors (past the low wall) a pipe stays off the floor stats panel. */
  const clearOfStats = (pts: Vector3[]) => {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if (Math.min(a.x, b.x) < ROOM.x0) continue;
      const overX = Math.max(a.x, b.x) > STATS_FLOOR.x0 && Math.min(a.x, b.x) < STATS_FLOOR.x1;
      const overZ = Math.max(a.z, b.z) > STATS_FLOOR.z0 && Math.min(a.z, b.z) < STATS_FLOOR.z1;
      expect(overX && overZ, `leg ${i - 1}→${i} crosses the stats floor`).toBe(false);
    }
  };

  it('water_entry_is_level_with_the_unit_ports', () => {
    const near = (a: number[], b: Vector3) => expect(v(a).distanceTo(b)).toBeLessThan(1e-9);
    near(PLACE.waterEntry[0], new Vector3(ROOM.x0, unitFlow.p.y, unitFlow.p.z));
    near(PLACE.waterEntry[1], new Vector3(ROOM.x0, unitRet.p.y, unitRet.p.z));
  });
  for (const [name, to] of [['diverter', divIn], ['manifold', manIn]] as const) {
    it(`flow_to_${name}_passes_the_wall_entry`, () => {
      const r = monoblocFlowRoute(unitFlow, to);
      orthogonal(r);
      expect(r[0].distanceTo(unitFlow.p)).toBeLessThan(1e-9);
      expect(r[r.length - 1].distanceTo(to.p)).toBeLessThan(1e-9);
      // enters the target port against its direction
      const last = r[r.length - 1].clone().sub(r[r.length - 2]).normalize();
      expect(last.dot(to.d)).toBeCloseTo(-1);
      // crosses the low wall at the entry point (the leg through x0 contains it)
      const cross = r.findIndex((p, i) => i > 0 && r[i - 1].x < ROOM.x0 && p.x >= ROOM.x0);
      expect(cross).toBeGreaterThan(0);
      expect(r[cross - 1].y).toBeCloseTo(PLACE.waterEntry[0][1]);
      expect(r[cross - 1].z).toBeCloseTo(PLACE.waterEntry[0][2]);
      clearOfStats(r);
      // stays inside the room once in
      for (const p of r.slice(cross)) expect(p.x).toBeGreaterThan(ROOM.x0);
      for (const p of r) { expect(p.z).toBeGreaterThan(ROOM.z0 + 0.1); expect(p.y).toBeGreaterThan(0.1); }
    });
  }
  it('return_from_the_junction_back_through_the_wall', () => {
    const r = monoblocReturnRoute(J, unitRet);
    orthogonal(r);
    expect(r[0].distanceTo(J.p)).toBeLessThan(1e-9);
    expect(r[r.length - 1].distanceTo(unitRet.p)).toBeLessThan(1e-9);
    expect(has(r, PLACE.waterEntry[1]) || r.some((p, i) => i > 0 && r[i - 1].x > ROOM.x0 && p.x < ROOM.x0 && p.y === PLACE.waterEntry[1][1])).toBe(true);
    clearOfStats(r);
    // runs past the expansion vessel's tee on the primary return
    const t = v(PLACE.expansionTee);
    const onRun = r.some((p, i) => i > 0 && Math.abs(p.y - t.y) < 1e-9 && Math.abs(p.z - t.z) < 1e-9
      && Math.abs(r[i - 1].y - t.y) < 1e-9 && Math.abs(r[i - 1].z - t.z) < 1e-9 && Math.min(p.x, r[i - 1].x) <= t.x && Math.max(p.x, r[i - 1].x) >= t.x);
    expect(onRun).toBe(true);
  });
  it('flow_and_return_runs_never_meet', () => {
    const f = monoblocFlowRoute(unitFlow, divIn), r = monoblocReturnRoute(J, unitRet);
    // sample both polylines; keep 2 pipe radii + a little apart
    const sample = (pts: Vector3[]) => pts.slice(1).flatMap((p, i) => Array.from({ length: 40 }, (_, k) => pts[i].clone().lerp(p, k / 39)));
    const fs = sample(f), rs = sample(r);
    let min = Infinity;
    for (const a of fs) for (const b of rs) min = Math.min(min, a.distanceTo(b));
    expect(min).toBeGreaterThan(0.08);
  });
  it('indoor_chips_sit_on_the_indoor_runs', () => {
    expect(INDOOR_CHIPS.flow[0]).toBeGreaterThan(ROOM.x0);
    expect(INDOOR_CHIPS.ret[0]).toBeGreaterThan(ROOM.x0);
  });
});

describe('boiler and hybrid pipe specs', () => {
  const src = (source: 'boiler' | 'hybrid', separator: string, o: Partial<Cfg> = {}) =>
    primaryPipeSpecs(plantParts(cfg({ template: 'separated', separator, source, dhw: { litres: 200, immersion: false, enabled: false }, ...o } as Partial<Cfg>)));
  const withDhw = { dhw: { litres: 200, immersion: false, enabled: true } };
  const J = PLACE.returnJunction, HJ = PLACE.hybridJunction;

  it('floor_boiler_specs_match_the_wall_boilers', () => {
    for (const separator of SEPARATORS)
      for (const enabled of [true, false]) {
        const o = { dhw: { litres: 200, immersion: false, enabled } };
        // boiler source: the same pipes and ends whatever the model
        expect(src('boiler', separator, { ...o, boiler: { fuel: 'pellet' } } as Partial<Cfg>), separator)
          .toEqual(src('boiler', separator, { ...o, boiler: { fuel: 'gas' } } as Partial<Cfg>));
        // hybrid: the same ends; the floor boiler's runs climb over / drop under the heat pump's runs on their way back
        const floor = src('hybrid', separator, { ...o, boiler: { fuel: 'oil' } } as Partial<Cfg>);
        const wall = src('hybrid', separator, { ...o, boiler: { fuel: 'gas' } } as Partial<Cfg>);
        expect(floor.boiler_flow, separator).toEqual({ ...wall.boiler_flow, via: FLOOR_BOILER_VIA.flow });
        expect(floor.boiler_return, separator).toEqual({ ...wall.boiler_return, via: FLOOR_BOILER_VIA.ret });
        expect(wall.boiler_flow!.via).toBeUndefined();
        for (const k of Object.keys(wall).filter((k) => !k.startsWith('boiler_')))
          expect(floor[k as keyof typeof floor], `${separator}: ${k}`).toEqual(wall[k as keyof typeof wall]);
      }
  });
  it('hybrid_floor_boiler_route_passes_over_and_under_the_heat_pump_runs', () => {
    const b = PLACE.boilerFloorHybrid.pos;
    const at = (o: number[]) => [b[0] + o[0], b[1] + o[1], b[2] + o[2]];
    const flow = port(at(FLOOR_BOILER.flowPort), [0, 1, 0]);
    const ret = port(at(FLOOR_BOILER.returnPort), [1, 0, 0]);
    const f = boilerRoute(flow, port(HJ, [0, 0, -1]), FLOOR_BOILER_VIA.flow);
    const r = boilerRoute(ret, port(J, [0, 0, -1]), FLOOR_BOILER_VIA.ret);
    for (const pts of [f, r]) orthogonal(pts);
    expect(f[f.length - 1].distanceTo(v(HJ))).toBeLessThan(1e-9);
    expect(r[r.length - 1].distanceTo(v(J))).toBeLessThan(1e-9);
    // every leg heading back to the wall crosses the heat pump's runs (flow y 0.97 at z -2.43, return y 0.2 at z -2.3)
    // above the flow run and below the return run
    const backLegs = (pts: Vector3[]) => pts.slice(1).map((q, i) => [pts[i], q]).filter(([a, q]) => a.z - q.z > 0.3);
    for (const [a] of backLegs(f)) expect(a.y).toBeGreaterThan(0.97 + 0.1);
    for (const [a] of backLegs(r)) expect(a.y).toBeLessThan(PLACE.returnJunction[1] - 0.08);
    expect(FLOOR_BOILER_VIA.ret - 0.03).toBeGreaterThan(0);
    // the long runs along X are at the wall line, as for the wall-hung hybrid boiler
    for (const pts of [f, r]) {
      const alongX = pts.findIndex((q, i) => i > 0 && Math.abs(q.x - pts[i - 1].x) > 0.5);
      expect(pts[alongX].z).toBe(BOILER_RUN_Z);
    }
  });
  it('boiler_route_without_via_is_unchanged', () => {
    const b = PLACE.boilerHybrid.pos;
    const flow = port([b[0] + 0.12, b[1] - 0.1, b[2] + 0.1], [0, -1, 0]);
    expect(boilerRoute(flow, port(HJ, [0, 0, -1]), undefined)).toEqual(boilerRoute(flow, port(HJ, [0, 0, -1])));
  });
  it('boiler_source_takes_the_heat_pumps_pipes', () => {
    for (const separator of SEPARATORS) {
      const s = src('boiler', separator);
      const inlet = primaryPipeSpecs(plantParts(cfg({ template: 'separated', separator, dhw: { litres: 200, immersion: false, enabled: false } } as Partial<Cfg>))).primary_flow!.to;
      expect(s.boiler_flow, separator).toEqual({ from: { part: 'boiler', port: 'port_flow_out' }, to: inlet, kind: 'flow' });
      expect(s.boiler_return, separator).toEqual({ from: { at: J, dir: [-1, 0, 0] }, to: { part: 'boiler', port: 'port_return_in' }, kind: 'return' });
      // with a cylinder the boiler's flow goes to the (boiler) diverter
      expect(src('boiler', separator, withDhw).boiler_flow!.to, separator).toEqual({ part: 'diverter', port: 'port_in' });
      for (const sp of Object.values(s)) for (const e of [sp!.from, sp!.to]) expect('part' in e && (e.part === 'unit' || e.part === 'hydro')).toBe(false);
    }
  });
  it('hybrid_heat_pump_and_boiler_meet_at_the_hybrid_junction', () => {
    for (const separator of SEPARATORS)
      for (const kind of ['split', 'monobloc'] as const) {
        const s = src('hybrid', separator, { unit: { kind } });
        expect(s.primary_flow!.to, separator).toEqual({ at: HJ, dir: [-1, 0, 0] });
        expect(src('hybrid', separator, { unit: { kind }, ...withDhw }).to_separator, separator)
          .toEqual({ from: { part: 'diverter', port: 'port_a' }, to: { at: HJ, dir: [0, 1, 0] }, kind: 'flow' });
        expect(s.boiler_flow, separator).toEqual({ from: { part: 'boiler', port: 'port_flow_out' }, to: { at: HJ, dir: [0, 0, -1] }, kind: 'flow', route: 'boiler' });
        expect(s.boiler_return, separator)
          .toEqual({ from: { part: 'boiler', port: 'port_return_in' }, to: { at: J, dir: [0, 0, -1] }, kind: 'return', route: 'boiler', reverse: true });
        // the shared supply ends where a heat-pump source's flow would
        const hp = primaryPipeSpecs(plantParts(cfg({ template: 'separated', separator, unit: { kind }, dhw: { litres: 200, immersion: false, enabled: false } } as Partial<Cfg>)));
        expect(s.source_supply!.to, separator).toEqual(hp.primary_flow!.to);
        expect(s.source_supply!.from, separator).toMatchObject({ at: HJ });
        // the separator's return and the heat pump's return are as on a heat-pump source
        expect(s.separator_return, separator).toEqual(hp.separator_return);
        expect(s.primary_return, separator).toEqual(hp.primary_return);
      }
  });
  it('hybrid_junction_sits_on_the_heat_pump_flow_run_at_the_buffer_inlet_lead', () => {
    // the split hydro unit's flow lead (port y 1.05 - PORT_LEAD) and port z; the four-port inlet's lead end x
    expect(HJ[1]).toBeCloseTo(PLACE.hydro.pos[1] - 0.1 - 0.08);
    expect(HJ[2]).toBeCloseTo(PLACE.hydro.pos[2] + 0.02);
    expect(HJ[0]).toBeCloseTo(PLACE.buffer.pos[0] - 0.47 - 0.08);
    // right of the diverter's outlet lead, so the branch down from the diverter never doubles back
    expect(HJ[0]).toBeGreaterThan(PLACE.diverter.pos[0] + 0.085 + 0.08);
  });
  it('boiler_route_runs_along_the_wall_behind_the_flow_run', () => {
    const b = PLACE.boilerHybrid.pos;
    const flow = port([b[0] + 0.12, b[1] - 0.1, b[2] + 0.1], [0, -1, 0]);
    const ret = port([b[0] - 0.12, b[1] - 0.1, b[2] + 0.1], [0, -1, 0]);
    const f = boilerRoute(flow, port(HJ, [0, 0, -1]));
    const r = boilerRoute(ret, port(J, [0, 0, -1]));
    for (const pts of [f, r]) {
      orthogonal(pts);
      // the long run along X is at the wall line, behind the heat pump's run (z -2.43) and the return junction
      const alongX = pts.findIndex((q, i) => i > 0 && Math.abs(q.x - pts[i - 1].x) > 0.5);
      expect(pts[alongX].z).toBe(BOILER_RUN_Z);
      expect(BOILER_RUN_Z).toBeLessThan(HJ[2] - 0.12);
      expect(BOILER_RUN_Z - 0.032).toBeGreaterThan(ROOM.z0);
    }
    expect(f[f.length - 1].distanceTo(v(HJ))).toBeLessThan(1e-9);
    expect(r[r.length - 1].distanceTo(v(J))).toBeLessThan(1e-9);
    // flow at the junction's height, return at the return junction's height: the two runs never meet
    expect(f[3].y).toBeCloseTo(HJ[1]);
    expect(r[3].y).toBeCloseTo(J[1]);
    // the boiler's drops are clear of the cylinder and the vessel
    expect(flow.p.x).toBeLessThan(PLACE.dhw.pos[0] - 0.38);
    expect(ret.p.x).toBeGreaterThan(PLACE.expansion.pos[0] + 0.14);
  });
  it('heat_pump_source_specs_are_unchanged', () => {
    for (const c of SEPARATED) {
      const s = primaryPipeSpecs(plantParts(c));
      expect(Object.keys(s).some((k) => k.startsWith('boiler_') || k === 'source_supply')).toBe(false);
      for (const sp of Object.values(s)) for (const e of [sp!.from, sp!.to]) if ('at' in e) expect(e.at).not.toEqual(HJ);
    }
  });
});
