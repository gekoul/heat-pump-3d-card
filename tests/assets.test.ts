// @vitest-environment node
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

import { FLOOR_BOILER } from '../src/scene/layout-t1';

const ASSETS = join(__dirname, '..', 'assets');
const BUDGET_BYTES = 5 * 1024 * 1024;

describe('3D assets', () => {
  it('manifest exists', () => {
    expect(existsSync(join(ASSETS, 'manifest.json'))).toBe(true);
  });

  it('every manifest entry has a GLB with all required nodes', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const manifest: Record<string, { nodes: string[] }> = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));
    expect(Object.keys(manifest).length).toBeGreaterThan(0);
    for (const [name, entry] of Object.entries(manifest)) {
      const doc = await io.read(join(ASSETS, `${name}.glb`));
      const names = new Set(doc.getRoot().listNodes().map((n) => n.getName()));
      for (const required of entry.nodes) {
        expect(names.has(required), `${name}.glb is missing node "${required}"`).toBe(true);
      }
    }
  });

  it('mesh budgets (draw calls on a wall tablet)', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const manifest: Record<string, { stretch?: unknown }> = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));
    for (const name of Object.keys(manifest)) {
      const doc = await io.read(join(ASSETS, `${name}.glb`));
      const meshes = doc.getRoot().listNodes().filter((n) => n.getMesh()).length;
      const limit = name === 'outdoor_split' ? 40 : 60;
      expect(meshes, `${name}.glb has ${meshes} mesh nodes (limit ${limit})`).toBeLessThanOrEqual(limit);
    }
  });

  it('emitter models present', () => {
    const m = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));
    expect(m.zone_tile.nodes).toEqual(['zone_tile', 'floor', 'stub', 'mount']);
    expect(m.radiator.nodes).toEqual(['radiator', 'panel', 'port_flow', 'port_return']);
    expect(m.fan_coil.nodes).toEqual(['fan_coil', 'casing', 'grille', 'fan', 'led_status', 'outlet', 'port_flow', 'port_return']);
  });

  it('total asset size is within the 5 MB budget', () => {
    const total = readdirSync(ASSETS).reduce((sum, f) => sum + statSync(join(ASSETS, f)).size, 0);
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});

describe('low-loss header model', () => {
  it('has_source_and_distribution_ports', () => {
    const m = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));
    expect(m.low_loss_header.nodes).toEqual(['low_loss_header', 'body', 'port_src_in', 'port_src_out', 'port_dist_out', 'port_dist_in']);
    expect(m.low_loss_header.stretch).toBeUndefined();
  });
});

describe('wall-hung boiler model', () => {
  it('has_a_display_status_led_and_bottom_water_ports', () => {
    const m = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));
    expect(m.boiler_wall.nodes).toEqual(['boiler_wall', 'display', 'led_status', 'flue', 'port_flow_out', 'port_return_in']);
    expect(m.boiler_wall.stretch).toBeUndefined();
  });
});

describe('boiler models', () => {
  const manifest = () => JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'));

  it('floor_boiler_ports_sit_where_the_layout_expects', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.read(join(ASSETS, 'boiler_floor.glb'));
    const node = (n: string) => doc.getRoot().listNodes().find((x) => x.getName() === n)!;
    const close = (a: number[], b: number[]) => a.forEach((c, i) => expect(c).toBeCloseTo(b[i], 3));
    close(node('port_flow_out').getWorldTranslation(), FLOOR_BOILER.flowPort);
    close(node('port_return_in').getWorldTranslation(), FLOOR_BOILER.returnPort);
    close(node('hopper_level').getWorldTranslation().slice(1, 2), [0.18]);
  });

  it('floor_boiler_model_nodes', () => {
    expect(manifest().boiler_floor.nodes).toEqual(['boiler_floor', 'display', 'led_status', 'sight_window', 'flue_top', 'hopper',
      'feed_tube', 'hopper_level', 'port_flow_out', 'port_return_in']);
    expect(manifest().boiler_floor.portAxis).toBe('+Y');
    expect(manifest().boiler_floor.stretch).toBeUndefined();
  });

  it('wall_boiler_has_a_flue_node', () => {
    expect(manifest().boiler_wall.nodes).toEqual(['boiler_wall', 'display', 'led_status', 'flue', 'port_flow_out', 'port_return_in']);
  });

  it('floor_boiler_size_is_reasonable', () => {
    expect(statSync(join(ASSETS, 'boiler_floor.glb')).size).toBeLessThan(400_000);
  });
});
