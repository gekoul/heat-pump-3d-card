import { hiddenBoilerNodes, plantParts, primaryFlowOn } from '../src/scene/plant';
import { circuitFlowOn } from '../src/scene/circuits';
import { FLOOR_BOILER, PLACE, ROOM, STATS_FLOOR, TILE, tileLayout } from '../src/scene/layout-t1';
import { SEPARATORS, type Circuit, type Separator } from '../src/config';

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
  describe('hydraulically separated', () => {
    const sep = (separator: Separator, o: Partial<Cfg> = {}) =>
      plantParts(cfg({ template: 'separated', separator, dhw: { litres: 200, immersion: false, enabled: false }, ...o } as Partial<Cfg>));
    const dhwOn = { dhw: { litres: 200, immersion: false, enabled: true } };
    it('each_separator_builds_its_models', () => {
      for (const separator of SEPARATORS)
        for (const kind of ['split', 'monobloc'] as const)
          for (const enabled of [false, true]) {
            const zones = [z('mixed'), z('direct')];
            const p = sep(separator, { unit: { kind }, dhw: { litres: 200, immersion: false, enabled }, zones });
            const tag = `${separator}/${kind}/${enabled}`;
            expect(p.separator, tag).toBe(separator);
            expect(p.header, tag).toBe(separator === 'header');
            expect(p.buffer, tag).toBe(separator !== 'header');
            expect(p.models.includes('low_loss_header'), tag).toBe(separator === 'header');
            expect(p.models.includes('buffer_tank'), tag).toBe(separator !== 'header');
            expect(p.cylinder && p.diverter, tag).toBe(enabled);
            expect(p.models.includes('dhw_cylinder') && p.models.includes('diverter_3way'), tag).toBe(enabled);
            expect(p.direct || p.volumiser, tag).toBe(false);
            // the distribution side is the Buffered secondary: secondary pump, mixer, both circuits
            expect(p.models, tag).toEqual(expect.arrayContaining(['circulator', 'mixing_valve', 'manifold_port', 'manifold_end', 'expansion_vessel']));
            expect(p.mains, tag).toEqual(plantParts(cfg({ zones })).mains);
            expect(p.ports, tag).toEqual(plantParts(cfg({ zones })).ports);
            expect(p.primaryPipes, tag).toEqual([...(kind === 'split' ? ['ref_gas', 'ref_liquid'] : []), 'primary_flow',
              ...(enabled ? ['to_separator', 'to_dhw', 'dhw_return'] : []), 'separator_return', 'primary_return']);
          }
    });
    it('the_other_layouts_have_no_separator', () => {
      for (const template of ['buffered', 'direct', 'heating_only'] as const) {
        const p = plantParts(cfg({ template, separator: 'header' } as Partial<Cfg>));
        expect(p.separator).toBeNull();
        expect(p.header).toBe(false);
        expect(p.models).not.toContain('low_loss_header');
      }
    });
    it('source_pipes_follow_the_source_pump', () => {
      for (const separator of SEPARATORS) {
        const p = sep(separator);
        const on = primaryFlowOn(p, st({ compressor: false, diverter: 'dhw' }));   // no diverter: always the heating route
        expect(on.primary_flow && on.separator_return && on.primary_return, separator).toBe(true);
        const off = primaryFlowOn(p, st({ primaryFlow: false }));
        expect(off.primary_flow || off.separator_return || off.primary_return, separator).toBe(false);
      }
    });
    it('diverter_on_hot_water_stops_the_separator_source_pipes', () => {
      for (const separator of SEPARATORS) {
        const p = sep(separator, dhwOn);
        const dhw = primaryFlowOn(p, st({ diverter: 'dhw' }));
        expect(dhw.to_separator || dhw.separator_return, separator).toBe(false);
        expect(dhw.to_dhw && dhw.dhw_return && dhw.primary_flow, separator).toBe(true);
        const heat = primaryFlowOn(p, st({ diverter: 'heating' }));
        expect(heat.to_separator && heat.separator_return, separator).toBe(true);
        expect(heat.to_dhw || heat.dhw_return, separator).toBe(false);
      }
    });
    it('distribution_runs_independently_of_the_source', () => {
      const p = sep('buffer_2', { zones: [z('mixed'), z('direct')] });
      // the source idle, the distribution pumps running: only the mains move
      const source = primaryFlowOn(p, st({ primaryFlow: false, compressor: false }));
      const dist = circuitFlowOn({ secondaryFlow: true, directFlow: true });
      expect(Object.values(source).some(Boolean)).toBe(false);
      for (const k of [...p.mains.mixed, ...p.mains.direct]) expect(dist[k], k).toBe(true);
      // and the other way round: the source charging, the distribution pumps off
      const charging = primaryFlowOn(p, st());
      expect(charging.primary_flow && charging.separator_return).toBe(true);
      const idle = circuitFlowOn({ secondaryFlow: false, directFlow: false });
      for (const k of [...p.mains.mixed, ...p.mains.direct]) expect(idle[k], k).toBe(false);
      // the primary and distribution keys never overlap
      for (const k of Object.keys(charging)) expect(k in dist, k).toBe(false);
    });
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

describe('boiler and hybrid sources (hydraulically separated)', () => {
  type Src = 'boiler' | 'hybrid';
  const sep = (source: Src, separator: Separator, o: Partial<Cfg> = {}) =>
    plantParts(cfg({ template: 'separated', separator, source, dhw: { litres: 200, immersion: false, enabled: false }, ...o } as Partial<Cfg>));
  const dhwOn = { dhw: { litres: 200, immersion: false, enabled: true } };
  type Boiler = { running: boolean | null; pump: boolean | null };
  const bst = (boiler: Partial<Boiler>, o: Partial<ReturnType<typeof st>> = {}) => ({
    ...st(o), boiler: { running: null, pump: null, supply: null, ret: null, fuelKwh: null, electricityKw: null, ...boiler },
  });

  it('boiler_source_has_no_heat_pump_models', () => {
    for (const separator of SEPARATORS)
      for (const kind of ['split', 'monobloc'] as const)
        for (const enabled of [false, true]) {
          const p = sep('boiler', separator, { unit: { kind }, dhw: { litres: 200, immersion: false, enabled } });
          const tag = `${separator}/${kind}/${enabled}`;
          expect(p.boiler && !p.heatPump, tag).toBe(true);
          expect(p.monobloc, tag).toBe(false);
          expect(p.models, tag).toContain('boiler_wall');
          for (const m of ['outdoor_split', 'outdoor_monobloc', 'hydro_split', 'wall_controller']) expect(p.models, tag).not.toContain(m);
          expect(p.cylinder && p.diverter, tag).toBe(enabled);
          expect(p.separator, tag).toBe(separator);
          expect(p.primaryPipes, tag).toEqual(['boiler_flow', ...(enabled ? ['to_separator', 'to_dhw', 'dhw_return'] : []),
            'separator_return', 'boiler_return']);
        }
  });
  it('hybrid_has_both_heat_sources', () => {
    for (const separator of SEPARATORS)
      for (const kind of ['split', 'monobloc'] as const)
        for (const enabled of [false, true]) {
          const p = sep('hybrid', separator, { unit: { kind }, dhw: { litres: 200, immersion: false, enabled } });
          const tag = `${separator}/${kind}/${enabled}`;
          expect(p.boiler && p.heatPump, tag).toBe(true);
          expect(p.monobloc, tag).toBe(kind === 'monobloc');
          expect(p.models, tag).toEqual(expect.arrayContaining(['boiler_wall',
            ...(kind === 'monobloc' ? ['outdoor_monobloc', 'wall_controller'] : ['outdoor_split', 'hydro_split'])]));
          // the cylinder stays on the heat pump's diverter branch
          expect(p.cylinder && p.diverter, tag).toBe(enabled);
          expect(p.primaryPipes, tag).toEqual([...(kind === 'split' ? ['ref_gas', 'ref_liquid'] : []), 'primary_flow',
            ...(enabled ? ['to_separator', 'to_dhw', 'dhw_return'] : []), 'boiler_flow', 'source_supply', 'separator_return',
            'primary_return', 'boiler_return']);
        }
  });
  it('heat_pump_source_and_other_layouts_have_no_boiler', () => {
    for (const template of ['buffered', 'direct', 'heating_only', 'separated'] as const) {
      const p = plantParts(cfg({ template, source: template === 'separated' ? 'heat_pump' : 'boiler' } as Partial<Cfg>));
      expect(p.boiler, template).toBe(false);
      expect(p.heatPump, template).toBe(true);
      expect(p.models, template).not.toContain('boiler_wall');
      expect(p.primaryPipes.some((k) => k.startsWith('boiler_') || k === 'source_supply'), template).toBe(false);
    }
  });
  it('boiler_pipes_follow_the_circulator_then_the_running_signal', () => {
    const p = sep('boiler', 'buffer');
    const all = (on: Record<string, boolean>) => p.primaryPipes.every((k) => on[k]);
    const none = (on: Record<string, boolean>) => p.primaryPipes.every((k) => !on[k]);
    // the circulator signal wins: it can run on after the burner stops, or be off while the burner fires
    expect(all(primaryFlowOn(p, bst({ pump: true, running: false })))).toBe(true);
    expect(none(primaryFlowOn(p, bst({ pump: false, running: true })))).toBe(true);
    // without a circulator signal the running signal stands in
    expect(all(primaryFlowOn(p, bst({ running: true })))).toBe(true);
    expect(none(primaryFlowOn(p, bst({ running: false })))).toBe(true);
    expect(none(primaryFlowOn(p, bst({})))).toBe(true);
    // the heat pump's primary flow (none here) never moves the boiler's water
    expect(none(primaryFlowOn(p, bst({ pump: false }, { primaryFlow: true, compressor: true })))).toBe(true);
  });
  it('boiler_diverter_on_hot_water_stops_the_separator_source_pipes', () => {
    for (const separator of SEPARATORS) {
      const p = sep('boiler', separator, dhwOn);
      const dhw = primaryFlowOn(p, bst({ pump: true }, { diverter: 'dhw' }));
      expect(dhw.to_separator || dhw.separator_return, separator).toBe(false);
      expect(dhw.boiler_flow && dhw.to_dhw && dhw.dhw_return && dhw.boiler_return, separator).toBe(true);
      const heat = primaryFlowOn(p, bst({ pump: true }, { diverter: 'heating' }));
      expect(heat.to_separator && heat.separator_return && heat.boiler_flow && heat.boiler_return, separator).toBe(true);
      expect(heat.to_dhw || heat.dhw_return, separator).toBe(false);
    }
  });
  it('hybrid_sources_run_independently', () => {
    for (const separator of SEPARATORS) {
      const p = sep('hybrid', separator, dhwOn);
      // boiler only (heat pump off): the boiler loop and the shared separator pipes
      const boiler = primaryFlowOn(p, bst({ pump: true }, { primaryFlow: false, compressor: false }));
      expect(boiler.boiler_flow && boiler.boiler_return && boiler.source_supply && boiler.separator_return, separator).toBe(true);
      expect(boiler.primary_flow || boiler.to_separator || boiler.to_dhw || boiler.primary_return || boiler.ref_gas, separator).toBe(false);
      // heat pump only: as on a heat-pump source, plus the shared supply into the separator
      const hp = primaryFlowOn(p, bst({ pump: false }));
      expect(hp.primary_flow && hp.to_separator && hp.source_supply && hp.separator_return && hp.primary_return, separator).toBe(true);
      expect(hp.boiler_flow || hp.boiler_return, separator).toBe(false);
      // both: the heat pump charging the cylinder while the boiler heats the separator
      const both = primaryFlowOn(p, bst({ pump: true }, { diverter: 'dhw' }));
      expect(both.to_dhw && both.dhw_return && both.boiler_flow && both.source_supply && both.separator_return, separator).toBe(true);
      expect(both.to_separator, separator).toBe(false);
      // neither
      const off = primaryFlowOn(p, bst({ pump: false }, { primaryFlow: false, compressor: false }));
      expect(Object.values(off).some(Boolean), separator).toBe(false);
    }
  });
  it('every_boiler_and_hybrid_pipe_has_a_flow_key', () => {
    for (const source of ['boiler', 'hybrid'] as const)
      for (const separator of SEPARATORS)
        for (const enabled of [true, false]) {
          const p = sep(source, separator, { dhw: { litres: 200, immersion: false, enabled } });
          for (const s of [st(), st({ diverter: 'dhw' }), bst({ pump: true }), bst({ running: true }, { diverter: null })]) {
            const on = primaryFlowOn(p, s);
            expect(Object.keys(on).sort()).toEqual([...p.primaryPipes].sort());
            for (const k of p.primaryPipes) expect(typeof on[k], `${source}/${separator}/${enabled}: ${k}`).toBe('boolean');
          }
        }
  });
});

describe('boiler placement', () => {
  const W = 0.40, D = 0.30;
  it('boiler_source_takes_the_hydro_units_spot', () => {
    expect(PLACE.boiler.pos[0]).toBe(PLACE.hydro.pos[0]);
    expect(PLACE.boiler.pos[1]).toBe(PLACE.hydro.pos[1]);
    // back on the wall: the origin is depth-centred
    expect(PLACE.boiler.pos[2] - D / 2).toBeLessThan(ROOM.z0 + 0.03);
    expect(PLACE.boiler.pos[2] - D / 2).toBeGreaterThan(ROOM.z0);
  });
  it('hybrid_boiler_hangs_between_the_vessel_and_the_cylinder', () => {
    const [x, y, zz] = PLACE.boilerHybrid.pos;
    expect(zz).toBe(PLACE.boiler.pos[2]);
    const vesselR = 0.14, cylR = 0.38;
    expect(x - W / 2).toBeGreaterThan(PLACE.expansion.pos[0] + vesselR + 0.1);
    expect(x + W / 2).toBeLessThan(PLACE.dhw.pos[0] - cylR);
    // clear of the hydro unit (0.52 wide)
    expect(x - W / 2).toBeGreaterThan(PLACE.hydro.pos[0] + 0.26);
    // its pipes drop past the heat pump's flow run (y 0.97) and the boiler stays below the wall top
    expect(y - 0.1).toBeGreaterThan(1.1);
    expect(y + 0.7 + 0.25).toBeLessThan(ROOM.wallH);
  });
});

describe('boiler model by fuel', () => {
  const parts = (fuel?: string, source: 'boiler' | 'hybrid' = 'boiler') =>
    plantParts(cfg({ template: 'separated', source, ...(fuel ? { boiler: { fuel } } : {}) } as Partial<Cfg>));

  it('oil_and_pellet_use_the_floor_boiler', () => {
    for (const fuel of ['oil', 'pellet'])
      for (const source of ['boiler', 'hybrid'] as const) {
        const p = parts(fuel, source);
        expect(p.boilerModel, `${fuel}/${source}`).toBe('boiler_floor');
        expect(p.models).toContain('boiler_floor');
        expect(p.models).not.toContain('boiler_wall');
      }
  });
  it('gas_electric_and_unset_use_the_wall_boiler', () => {
    for (const fuel of ['gas', 'electric', undefined]) {
      const p = parts(fuel);
      expect(p.boilerModel, String(fuel)).toBe('boiler_wall');
      expect(p.models).toContain('boiler_wall');
      expect(p.models).not.toContain('boiler_floor');
    }
  });
  it('heat_pump_source_has_no_boiler_model', () => {
    const p = plantParts(cfg({ template: 'separated', boiler: { fuel: 'pellet' } } as Partial<Cfg>));
    expect(p.boilerModel).toBeNull();
    expect(p.hopper).toBe(false);
    expect(p.flue).toBe(false);
  });
  it('hopper_only_for_pellet', () => {
    expect(parts('pellet').hopper).toBe(true);
    for (const fuel of ['oil', 'gas', 'electric', undefined]) expect(parts(fuel).hopper, String(fuel)).toBe(false);
  });
  it('electric_has_no_flue', () => {
    expect(parts('electric').flue).toBe(false);
    for (const fuel of ['gas', 'oil', 'pellet', undefined]) expect(parts(fuel).flue, String(fuel)).toBe(true);
  });
  it('hidden_nodes_follow_the_fuel', () => {
    expect(hiddenBoilerNodes(parts('oil'))).toEqual(['hopper', 'feed_tube', 'hopper_level']);
    expect(hiddenBoilerNodes(parts('pellet'))).toEqual([]);
    expect(hiddenBoilerNodes(parts('electric'))).toEqual(['flue']);
    expect(hiddenBoilerNodes(parts('gas'))).toEqual([]);
  });
});

describe('floor boiler placement', () => {
  type Box = { name: string; x0: number; x1: number; z0: number; z1: number };
  const box = (name: string, cx: number, cz: number, w: number, d: number): Box =>
    ({ name, x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });
  const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  const F = FLOOR_BOILER;
  const footprints = (pos: number[]) => [
    // the cabinet with its right-hand return stub
    { ...box('boiler', pos[0], pos[2], F.w, F.d), x1: pos[0] + F.returnPort[0] },
    box('hopper', pos[0] + F.hopper.dx, pos[2] + F.hopper.dz, F.hopper.w, F.hopper.d),
  ];
  const cylR = 0.31;
  const neighbours: Box[] = [
    box('cylinder', PLACE.dhw.pos[0], PLACE.dhw.pos[2], 2 * cylR, 2 * cylR),
    box('buffer', PLACE.buffer.pos[0], PLACE.buffer.pos[2], 0.8, 0.8),
    // the expansion vessel's drop: down from the vessel, forward to the tee on the return run
    { name: 'vessel drop', x0: PLACE.expansion.pos[0] - 0.03, x1: PLACE.expansion.pos[0] + 0.03, z0: PLACE.expansion.pos[2] - 0.03, z1: PLACE.expansionTee[2] + 0.03 },
  ];

  it('floor_boiler_and_hopper_clear_their_neighbours', () => {
    for (const spot of [PLACE.boilerFloor, PLACE.boilerFloorHybrid]) {
      for (const f of footprints(spot.pos)) {
        for (const n of neighbours) expect(overlap(f, n), `${f.name} at ${spot.pos} overlaps the ${n.name}`).toBe(false);
        // inside the room, clear of the monobloc run along the low wall (x0 + 0.1) and of the stats floor
        expect(f.x0).toBeGreaterThan(ROOM.x0 + 0.15);
        expect(f.z0).toBeGreaterThan(ROOM.z0);
        expect(f.z1).toBeLessThan(STATS_FLOOR.z0);
      }
      const [b, h] = footprints(spot.pos);
      expect(overlap(b, h)).toBe(false);
    }
  });
  it('boiler_source_floor_boiler_takes_the_hydro_units_runs', () => {
    const [x, y, zz] = PLACE.boilerFloor.pos;
    expect(x).toBe(PLACE.hydro.pos[0]);
    expect(y).toBe(0);
    // the flow leaves the top into the hydro unit's flow run (y 0.97, z -2.43) …
    expect(zz + F.flowPort[2]).toBeCloseTo(-2.43);
    expect(F.flowPort[1] + 0.08).toBeCloseTo(0.97);
    // … and the return comes straight along the return run from the return junction into its right side
    expect(F.returnPort[1]).toBeCloseTo(PLACE.returnJunction[1]);
    expect(zz + F.returnPort[2]).toBeCloseTo(PLACE.returnJunction[2]);
  });
  it('hybrid_floor_boiler_stands_in_front_of_the_back_runs', () => {
    const [, y, zz] = PLACE.boilerFloorHybrid.pos;
    expect(y).toBe(0);
    // its back is in front of the heat pump's return run along the wall (z -2.3, Ø ~0.04)
    expect(zz - F.d / 2).toBeGreaterThan(PLACE.returnJunction[2] + 0.05);
  });
});
