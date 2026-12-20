/**
 * What the 3D scene builds for a config, as pure data: which models to load, which primary pipes exist (in build
 * order), which manifold each zone connects to, and which pipes carry water for a plant state.
 * Zone emitter models (tile, panels, radiators, fan coils) are not listed; the runtime adds those per zone.
 */
import type { HeatPumpCardConfig, HeatSource, Separator } from '../config';
import { assignPorts, circuitMains, type CircuitMains } from './circuits';
import type { PlantState } from '../state/derive';

export type PrimaryPipe = 'ref_gas' | 'ref_liquid' | 'primary_flow' | 'primary_return'
  | 'to_buffer' | 'buffer_return' | 'to_dhw' | 'dhw_return' | 'to_emitters' | 'emitters_return' | 'volumiser_out'
  /** Hydraulically separated: diverter → the separator's source side; its source side → the return junction. */
  | 'to_separator' | 'separator_return'
  /**
   * Boiler source: the boiler's flow to the diverter or the separator, and the return from the return junction.
   * Hybrid: the boiler's flow to the hybrid supply junction and its return from the return junction.
   */
  | 'boiler_flow' | 'boiler_return'
  /** Hybrid: the shared source supply from the hybrid supply junction (heat pump + boiler) into the separator. */
  | 'source_supply';

export interface PlantParts {
  /** Template 'direct': no buffer, zones on one primary manifold. ('heating_only' = Buffered without cylinder/diverter.) */
  direct: boolean;
  /** A heat-pump monobloc (never for a boiler source). */
  monobloc: boolean;
  /** The plant has a heat pump (every source but 'boiler'). */
  heatPump: boolean;
  /** The plant has a boiler (hydraulically separated with source 'boiler' or 'hybrid'). */
  boiler: boolean;
  /** The boiler's model: wall-hung for gas and electric (and no fuel set), floor-standing for oil and pellet. */
  boilerModel: 'boiler_wall' | 'boiler_floor' | null;
  /** A pellet boiler: the hopper and its feed beside the floor boiler. */
  hopper: boolean;
  /** The boiler has a flue (every fuel but electric). */
  flue: boolean;
  /** GLB names to load (zone models excluded). */
  models: string[];
  buffer: boolean; cylinder: boolean; diverter: boolean; volumiser: boolean;
  /** Template 'separated': the separator between the source and distribution loops; null for every other layout. */
  separator: Separator | null;
  /** The separator is a low-loss header (no tank, no tank temperatures). */
  header: boolean;
  /** Primary pipes in build order. */
  primaryPipes: PrimaryPipe[];
  mains: CircuitMains;
  /** Per zone: which manifold it connects to and its port on it. */
  ports: { manifold: 'mixed' | 'direct' | 'primary'; port: number }[];
}

type PlantCfg = Pick<HeatPumpCardConfig, 'template' | 'unit' | 'dhw' | 'inline_volumiser' | 'zones'>
  & Partial<Pick<HeatPumpCardConfig, 'separator' | 'source' | 'boiler'>>;

export function plantParts(cfg: PlantCfg): PlantParts {
  const direct = cfg.template === 'direct';
  // Heating only: the Buffered plant without the hot-water cylinder and its diverter (space heating only).
  const heatingOnly = cfg.template === 'heating_only';
  // Hydraulically separated: the source loop ends at the separator's source side; the distribution leaves its other
  // side like the Buffered secondary. A cylinder (on a diverter) only when hot water is enabled.
  const separator = cfg.template === 'separated' ? cfg.separator ?? 'buffer' : null;
  const header = separator === 'header';
  // Only a separated plant takes a boiler: alone ('boiler', in the heat pump's place) or beside it ('hybrid').
  const source: HeatSource = separator ? cfg.source ?? 'heat_pump' : 'heat_pump';
  const heatPump = source !== 'boiler';
  const boiler = source !== 'heat_pump';
  const monobloc = heatPump && cfg.unit.kind === 'monobloc';
  const fuel = cfg.boiler?.fuel ?? 'gas';
  const boilerModel = !boiler ? null : fuel === 'oil' || fuel === 'pellet' ? 'boiler_floor' : 'boiler_wall';
  const hopper = boiler && fuel === 'pellet';
  const flue = boiler && fuel !== 'electric';
  const cylinder = !heatingOnly && ((!direct && !separator) || cfg.dhw.enabled);
  const diverter = cylinder;
  const buffer = !direct && !header;
  const volumiser = direct && cfg.inline_volumiser;
  const mains: CircuitMains = direct ? { mixed: [], direct: [] } : circuitMains(cfg.zones);

  const models = [
    ...(!heatPump ? [] : monobloc ? ['outdoor_monobloc', 'wall_controller'] : ['outdoor_split', 'hydro_split']),
    ...(boilerModel ? [boilerModel] : []),
    ...(cylinder ? ['dhw_cylinder'] : []),
    ...(buffer ? ['buffer_tank'] : []),
    ...(header ? ['low_loss_header'] : []),
    ...(diverter ? ['diverter_3way'] : []),
    ...(!direct ? ['circulator'] : []),
    ...(mains.mixed.length ? ['mixing_valve'] : []),
    'manifold_port', 'manifold_end', 'expansion_vessel',
    ...(volumiser ? ['volumiser'] : []),
  ];

  const ref: PrimaryPipe[] = monobloc || !heatPump ? [] : ['ref_gas', 'ref_liquid'];
  const dhwPipes: PrimaryPipe[] = cylinder ? ['to_dhw', 'dhw_return'] : [];
  const toSeparator: PrimaryPipe[] = diverter ? ['to_separator'] : [];
  const primaryPipes: PrimaryPipe[] = source === 'boiler' ? [
    // The boiler in the heat pump's place: its diverter (when a cylinder is fitted) sends the flow to either side.
    'boiler_flow', ...toSeparator, ...dhwPipes, 'separator_return', 'boiler_return',
  ] : source === 'hybrid' ? [
    // Parallel hybrid: the heat pump as on a heat-pump source (cylinder on its diverter), its heating branch and the
    // boiler's flow meet at the hybrid supply junction and go on together into the separator; the boiler's return
    // leaves the return junction.
    ...ref, 'primary_flow', ...toSeparator, ...dhwPipes, 'boiler_flow', 'source_supply', 'separator_return',
    'primary_return', 'boiler_return',
  ] : separator ? [
    ...ref,
    'primary_flow',
    ...(diverter ? ['to_separator'] as PrimaryPipe[] : []),
    ...dhwPipes,
    'separator_return',
    'primary_return',
  ] : [
    ...ref,
    'primary_flow',
    ...(!diverter ? [] : buffer ? ['to_buffer'] as PrimaryPipe[] : ['to_emitters'] as PrimaryPipe[]),
    ...dhwPipes,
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
  return { direct, monobloc, heatPump, boiler, boilerModel, hopper, flue, models, buffer, cylinder, diverter, volumiser, separator, header,
    primaryPipes, mains, ports };
}

/** Boiler nodes the runtime hides: the hopper and its feed unless the boiler burns pellets, the flue on an electric one. */
export function hiddenBoilerNodes(p: Pick<PlantParts, 'boiler' | 'boilerModel' | 'hopper' | 'flue'>): string[] {
  if (!p.boiler) return [];
  return [...(p.boilerModel !== 'boiler_floor' || p.hopper ? [] : ['hopper', 'feed_tube', 'hopper_level']), ...(p.flue ? [] : ['flue'])];
}

/** Which primary pipes carry water or refrigerant now; every key of `p.primaryPipes` is present. */
export function primaryFlowOn(p: PlantParts,
  s: Pick<PlantState, 'compressor' | 'primaryFlow' | 'diverter'>
    & { boiler?: Pick<NonNullable<PlantState['boiler']>, 'running' | 'pump'> }): Record<string, boolean> {
  const primary = s.primaryFlow === true;
  // The boiler's water moves with its circulator; without a circulator signal, with its running signal.
  const boilerOn = p.boiler && (s.boiler?.pump ?? s.boiler?.running) === true;
  // The diverter routes the flow of the plant's main source: the heat pump, or the boiler on a boiler source.
  const source = p.heatPump ? primary : boilerOn;
  // A plant without a diverter only ever heats.
  const toHeat = source && (!p.diverter || s.diverter === 'heating');
  const toDhw = source && p.diverter && s.diverter === 'dhw';
  // Hybrid: the boiler feeds the separator beside the heat pump, whatever the heat pump's diverter does.
  const parallel = p.heatPump && boilerOn;
  const compressor = s.compressor === true;
  const by: Record<PrimaryPipe, boolean> = {
    ref_gas: compressor, ref_liquid: compressor,
    primary_flow: primary, primary_return: primary,
    to_buffer: toHeat, buffer_return: toHeat, to_emitters: toHeat, emitters_return: toHeat, volumiser_out: toHeat,
    to_dhw: toDhw, dhw_return: toDhw,
    // Separated: the separator's source side runs with the source pump on the heating route only. Its distribution
    // side (the circuit mains) follows the distribution pumps instead (circuitFlowOn), independently of the source.
    to_separator: toHeat, separator_return: toHeat || parallel,
    boiler_flow: boilerOn, boiler_return: boilerOn, source_supply: toHeat || parallel,
  };
  return Object.fromEntries(p.primaryPipes.map((k) => [k, by[k]]));
}
