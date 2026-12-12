import { plantParts, primaryFlowOn } from '../src/scene/plant';
import { PLACE, ROOM, TILE, tileLayout } from '../src/scene/layout-t1';
import type { Circuit } from '../src/config';

type Cfg = Parameters<typeof plantParts>[0];
const z = (circuit: Circuit) => ({ name: 'Zone', circuit, type: 'radiator' as const });
const cfg = (o: Partial<Cfg> = {}): Cfg => ({
  template: 'buffered', unit: { kind: 'split' }, dhw: { litres: 200, immersion: false, enabled: true },
  inline_volumiser: false, zones: [z('mixed')], ...o,
} as Cfg);
const direct = (o: Partial<Cfg> = {}) => cfg({ template: 'direct', zones: [z('direct'), z('direct')], ...o });
const st = (o: Partial<{ compressor: boolean | null; primaryFlow: boolean | null; diverter: 'dhw' | 'heating' | null }> = {}) =>
  ({ compressor: true, primaryFlow: true, diverter: 'heating' as const, ...o });

describe('plant description', () => {
  it('buffered_split_is_unchanged', () => {
    const p = plantParts(cfg());
    expect(p.models).toEqual(['outdoor_split', 'hydro_split', 'dhw_cylinder', 'buffer_tank', 'diverter_3way', 'circulator',
      'mixing_valve', 'manifold_port', 'manifold_end', 'expansion_vessel']);
    expect(p.primaryPipes).toEqual(['ref_gas', 'ref_liquid', 'primary_flow', 'to_buffer', 'to_dhw', 'dhw_return', 'buffer_return', 'primary_return']);
    expect(p.mains.mixed.length).toBe(5);
    expect(p.ports).toEqual([{ manifold: 'mixed', port: 0 }]);
    expect(plantParts(cfg({ zones: [z('direct')] })).models).not.toContain('mixing_valve');
  });
  it('monobloc_has_no_refrigerant', () => {
    const p = plantParts(cfg({ unit: { kind: 'monobloc' } }));
    expect(p.models).toContain('outdoor_monobloc');
    expect(p.models).toContain('wall_controller');
    expect(p.models).not.toContain('outdoor_split');
    expect(p.models).not.toContain('hydro_split');
    expect(p.primaryPipes.some((k) => k.startsWith('ref_'))).toBe(false);
    const on = primaryFlowOn(p, st());
    expect(on.primary_flow).toBe(true);
    expect(on.primary_return).toBe(true);
    expect(Object.keys(on).sort()).toEqual([...p.primaryPipes].sort());
  });
  it('direct_with_cylinder', () => {
    const p = plantParts(direct());
    for (const m of ['buffer_tank', 'mixing_valve', 'circulator']) expect(p.models).not.toContain(m);
    expect(p.models).toContain('diverter_3way');
    expect(p.models).toContain('dhw_cylinder');
    expect(p.primaryPipes).toEqual(expect.arrayContaining(['to_emitters', 'emitters_return', 'to_dhw', 'dhw_return', 'primary_flow', 'primary_return']));
    expect(p.primaryPipes).not.toContain('to_buffer');
    expect(p.primaryPipes).not.toContain('buffer_return');
    expect(p.mains).toEqual({ mixed: [], direct: [] });
    expect(p.buffer).toBe(false);
    expect(p.cylinder && p.diverter).toBe(true);
  });
  it('direct_without_cylinder', () => {
    const p = plantParts(direct({ dhw: { litres: 200, immersion: false, enabled: false } }));
    expect(p.models).not.toContain('diverter_3way');
    expect(p.models).not.toContain('dhw_cylinder');
    expect(p.diverter).toBe(false);
    expect(p.cylinder).toBe(false);
    expect(p.primaryPipes).not.toContain('to_dhw');
    expect(p.primaryPipes).not.toContain('dhw_return');
  });
  it('direct_without_diverter_goes_straight_to_the_manifold', () => {
    const p = plantParts(direct({ dhw: { litres: 200, immersion: false, enabled: false } }));
    expect(p.primaryPipes).not.toContain('to_emitters');
    expect(p.primaryPipes).toEqual(expect.arrayContaining(['primary_flow', 'emitters_return', 'primary_return']));
    const on = primaryFlowOn(p, st({ diverter: null }));
    expect(on.primary_flow && on.emitters_return && on.primary_return).toBe(true);
  });
  it('direct_with_volumiser', () => {
    const p = plantParts(direct({ inline_volumiser: true }));
    expect(p.models).toContain('volumiser');
    expect(p.volumiser).toBe(true);
    expect(p.primaryPipes).toContain('volumiser_out');
    expect(plantParts(direct()).primaryPipes).not.toContain('volumiser_out');
    expect(plantParts(direct()).models).not.toContain('volumiser');
  });
  it('direct_ignores_zone_circuit', () => {
    const p = plantParts(direct({ zones: [z('mixed'), z('direct'), z('mixed')] }));
    expect(p.ports).toEqual([0, 1, 2].map((port) => ({ manifold: 'primary', port })));
    expect(p.models).not.toContain('mixing_valve');
    expect(p.mains).toEqual({ mixed: [], direct: [] });
  });
  it('direct_without_zones', () => {
    const p = plantParts(direct({ zones: [] }));
    expect(p.ports).toEqual([]);
    expect(p.models).toContain('manifold_end');
  });
  it('flows_follow_route', () => {
    const p = plantParts(direct({ inline_volumiser: true }));
    const dhw = primaryFlowOn(p, st({ diverter: 'dhw' }));
    expect(dhw.to_dhw && dhw.dhw_return).toBe(true);
    expect(dhw.to_emitters).toBe(false);
    const heat = primaryFlowOn(p, st({ diverter: 'heating' }));
    expect(heat.to_emitters && heat.emitters_return && heat.volumiser_out).toBe(true);
    expect(heat.to_dhw).toBe(false);
    const off = primaryFlowOn(p, st({ primaryFlow: false }));
    expect(Object.entries(off).filter(([k, v]) => v && !k.startsWith('ref_'))).toEqual([]);
  });
  it('heating_only_is_buffered_without_cylinder_or_diverter', () => {
    for (const kind of ['split', 'monobloc'] as const) {
      // dhw.enabled is forced false by validateConfig; even a stray `true` must not add a cylinder.
      for (const enabled of [false, true]) {
        const zones = [z('mixed'), z('mixed'), z('direct')];
        const ho = plantParts(cfg({ template: 'heating_only', unit: { kind }, dhw: { litres: 200, immersion: false, enabled }, zones }));
        const bu = plantParts(cfg({ unit: { kind }, zones }));
        expect(ho.buffer).toBe(true);
        expect(ho.cylinder).toBe(false);
        expect(ho.diverter).toBe(false);
        expect(ho.volumiser).toBe(false);
        expect(ho.direct).toBe(false);
        expect(ho.models).toEqual(bu.models.filter((m) => m !== 'dhw_cylinder' && m !== 'diverter_3way'));
        expect(ho.mains).toEqual(bu.mains);
        expect(ho.ports).toEqual(bu.ports);
        expect(ho.primaryPipes).toEqual([...(kind === 'split' ? ['ref_gas', 'ref_liquid'] : []), 'primary_flow', 'buffer_return', 'primary_return']);
      }
    }
  });
  it('heating_only_buffer_pipes_follow_primary_flow_whatever_the_diverter_reads', () => {
    const p = plantParts(cfg({ template: 'heating_only', dhw: { litres: 200, immersion: false, enabled: false } }));
    for (const diverter of ['heating', 'dhw', null] as const) {
      const on = primaryFlowOn(p, st({ diverter }));
      expect(on.primary_flow && on.buffer_return && on.primary_return, String(diverter)).toBe(true);
    }
    const off = primaryFlowOn(p, st({ primaryFlow: false }));
    expect(off.primary_flow || off.buffer_return || off.primary_return).toBe(false);
  });
  it('every_primary_pipe_has_a_flow_key', () => {
    for (const kind of ['split', 'monobloc'] as const)
      for (const template of ['buffered', 'direct', 'heating_only'] as const)
        for (const enabled of [true, false])
          for (const inline_volumiser of [true, false]) {
            const p = plantParts(cfg({ template, unit: { kind }, dhw: { litres: 200, immersion: false, enabled }, inline_volumiser }));
            for (const s of [st(), st({ diverter: 'dhw' }), st({ primaryFlow: false, compressor: false }), st({ diverter: null })]) {
              const on = primaryFlowOn(p, s);
              for (const k of p.primaryPipes) expect(typeof on[k], `${template}/${kind}/${enabled}/${inline_volumiser}: ${k}`).toBe('boolean');
            }
          }
  });
  it('refrigerant_follows_compressor', () => {
    const p = plantParts(cfg());
    const on = primaryFlowOn(p, st({ compressor: true, primaryFlow: false }));
    expect(on.ref_gas && on.ref_liquid).toBe(true);
    expect(on.primary_flow).toBe(false);
  });
});

describe('plant layout', () => {
  it('volumiser_inside_room_clear_of_tiles_and_cylinder', () => {
    const [x, , zz] = PLACE.volumiser.pos;
    const r = 0.18;
    expect(x - r).toBeGreaterThan(ROOM.x0);
    expect(zz - r).toBeGreaterThan(ROOM.z0);
    for (const t of tileLayout(8)) {
      const inX = x + r > t.pos[0] - TILE.w / 2 && x - r < t.pos[0] + TILE.w / 2;
      const inZ = zz + r > t.pos[2] - TILE.d / 2 - TILE.stubT && zz - r < t.pos[2] + TILE.d / 2;
      expect(inX && inZ).toBe(false);
    }
    const d = Math.hypot(x - PLACE.dhw.pos[0], zz - PLACE.dhw.pos[2]);
    expect(d).toBeGreaterThan(r + 0.45);
    expect(x + r).toBeLessThan(PLACE.manifold.pos[0]);
  });
  it('controller_on_back_wall', () => {
    // wall_controller's origin is the back of its housing: flat on the back wall's face, where the hydro unit hangs.
    expect(PLACE.controller.pos[2]).toBe(ROOM.z0);
    expect(PLACE.controller.pos[0]).toBe(PLACE.hydro.pos[0]);
    expect(PLACE.controller.scale).toBeGreaterThan(1); // readable at the default camera; scales about the back-centre origin
  });
  it('water_entry_passes_the_garden_wall', () => {
    expect(PLACE.waterEntry.length).toBeGreaterThanOrEqual(2);
    for (const p of PLACE.waterEntry) {
      expect(p[0]).toBe(ROOM.x0);
      expect(p[1]).toBeLessThan(ROOM.lowWallH);
      expect(p[2]).toBeGreaterThan(ROOM.z0);
      expect(p[2]).toBeLessThan(ROOM.z1);
    }
  });
});
