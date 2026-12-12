/**
 * What the 3D scene builds for a config, as pure data: which models to load, which primary pipes exist (in build
 * order), which manifold each zone connects to, and which pipes carry water for a plant state.
 * Zone emitter models (tile, panels, radiators, fan coils) are not listed; the runtime adds those per zone.
 */
import type { HeatPumpCardConfig } from '../config';
import { assignPorts, circuitMains, type CircuitMains } from './circuits';
import type { PlantState } from '../state/derive';

export type PrimaryPipe = 'ref_gas' | 'ref_liquid' | 'primary_flow' | 'primary_return'
  | 'to_buffer' | 'buffer_return' | 'to_dhw' | 'dhw_return' | 'to_emitters' | 'emitters_return' | 'volumiser_out';

export interface PlantParts {
  /** Template 'direct': no buffer, zones on one primary manifold. ('heating_only' = Buffered without cylinder/diverter.) */
  direct: boolean;
  monobloc: boolean;
  /** GLB names to load (zone models excluded). */
  models: string[];
  buffer: boolean; cylinder: boolean; diverter: boolean; volumiser: boolean;
  /** Primary pipes in build order. */
  primaryPipes: PrimaryPipe[];
  mains: CircuitMains;
  /** Per zone: which manifold it connects to and its port on it. */
  ports: { manifold: 'mixed' | 'direct' | 'primary'; port: number }[];
}

type PlantCfg = Pick<HeatPumpCardConfig, 'template' | 'unit' | 'dhw' | 'inline_volumiser' | 'zones'>;

export function plantParts(cfg: PlantCfg): PlantParts {
  const direct = cfg.template === 'direct';
  // Heating only: the Buffered plant without the hot-water cylinder and its diverter (space heating only).
  const heatingOnly = cfg.template === 'heating_only';
  const monobloc = cfg.unit.kind === 'monobloc';
  const cylinder = !heatingOnly && (!direct || cfg.dhw.enabled);
  const diverter = cylinder;
  const buffer = !direct;
  const volumiser = direct && cfg.inline_volumiser;
  const mains: CircuitMains = direct ? { mixed: [], direct: [] } : circuitMains(cfg.zones);

  const models = [
    ...(monobloc ? ['outdoor_monobloc', 'wall_controller'] : ['outdoor_split', 'hydro_split']),
    ...(cylinder ? ['dhw_cylinder'] : []),
    ...(buffer ? ['buffer_tank'] : []),
    ...(diverter ? ['diverter_3way'] : []),
    ...(buffer ? ['circulator'] : []),
    ...(mains.mixed.length ? ['mixing_valve'] : []),
    'manifold_port', 'manifold_end', 'expansion_vessel',
    ...(volumiser ? ['volumiser'] : []),
  ];

  const primaryPipes: PrimaryPipe[] = [
    ...(monobloc ? [] : ['ref_gas', 'ref_liquid'] as PrimaryPipe[]),
    'primary_flow',
    ...(!diverter ? [] : buffer ? ['to_buffer'] as PrimaryPipe[] : ['to_emitters'] as PrimaryPipe[]),
    ...(cylinder ? ['to_dhw', 'dhw_return'] as PrimaryPipe[] : []),
    ...(buffer ? ['buffer_return'] as PrimaryPipe[] : ['emitters_return'] as PrimaryPipe[]),
    ...(volumiser ? ['volumiser_out'] as PrimaryPipe[] : []),
    'primary_return',
  ];

  let ports: PlantParts['ports'];
  if (direct) ports = cfg.zones.map((_, port) => ({ manifold: 'primary', port }));
  else {
    const a = assignPorts(cfg.zones);
    ports = cfg.zones.map((z, i) => ({ manifold: z.circuit, port: a.port[i] }));
  }
  return { direct, monobloc, models, buffer, cylinder, diverter, volumiser, primaryPipes, mains, ports };
}

/** Which primary pipes carry water or refrigerant now; every key of `p.primaryPipes` is present. */
export function primaryFlowOn(p: PlantParts, s: Pick<PlantState, 'compressor' | 'primaryFlow' | 'diverter'>): Record<string, boolean> {
  const primary = s.primaryFlow === true;
  // A plant without a diverter only ever heats.
  const toHeat = primary && (!p.diverter || s.diverter === 'heating');
  const toDhw = primary && p.diverter && s.diverter === 'dhw';
  const compressor = s.compressor === true;
  const by: Record<PrimaryPipe, boolean> = {
    ref_gas: compressor, ref_liquid: compressor,
    primary_flow: primary, primary_return: primary,
    to_buffer: toHeat, buffer_return: toHeat, to_emitters: toHeat, emitters_return: toHeat, volumiser_out: toHeat,
    to_dhw: toDhw, dhw_return: toDhw,
  };
  return Object.fromEntries(p.primaryPipes.map((k) => [k, by[k]]));
}
