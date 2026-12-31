import { formatDelta } from '../ui/format';
import { hasSinglePrimaryRoute, type BoilerFuel, type Circuit, type HeatPumpCardConfig, type RoleName, type ZoneType } from '../config';
import type { HomeAssistant } from '../types';
import { readPeriodCop, type PeriodCop } from './efficiency';
import { readFuelUse, type FuelUse } from './fuel';
import { readControl } from './control';
import { readNumber, readOnOff, readStat, readTankLevel, readText } from './read';
import { formatNumber, t, tileName, type Lang, type TKey } from '../i18n';

export type Mode = 'heating' | 'cooling' | 'dhw' | 'circulating' | 'defrost' | 'auxiliary' | 'idle' | 'unknown';

export interface ZoneState {
  name: string;
  type: ZoneType;
  circuit: Circuit;
  demand: boolean | null;
  flowing: boolean;
  fan: number | null;
  temp: number | null;
  label: string;
}

export interface PlantState {
  mode: Mode;
  compressor: boolean | null;
  primaryFlow: boolean | null;
  diverter: 'dhw' | 'heating' | null;
  secondaryFlow: boolean | null;
  directFlow: boolean | null;
  zones: ZoneState[];
  stats: { name: string; value: number | null; unit: string; text: string | null }[];
  temps: {
    outdoor: number | null; flow: number | null; target?: number | null; ret: number | null;
    dhwTop: number | null; dhwBottom: number | null; bufTop: number | null; bufBottom: number | null;
    /** Direct circuit flow temperature (`circuits.direct.flow_temp`). */
    direct: number | null;
  };
  kpi: { heatKw: number | null; heatEstimated?: boolean; copReported?: boolean; cop: number | null; powerKw: number | null;
    /** Which headline numbers have a configured source (minimum mode hides the rest). Unset: show all. */
    available?: KpiAvailability };
  boiler?: { running: boolean | null; pump: boolean | null; supply: number | null; ret: number | null;
    fuelKwh: number | null; electricityKw: number | null;
    fuel: BoilerFuel;
    /** The burner is firing: the running signal, else the boiler pump; null when neither reads. */
    burnerOn: boolean | null;
    /** Burner modulation, 0-100 %; never on an electric boiler. */
    modulation: number | null;
    flueTemp: number | null;
    /** The boiler's own status or error text, as reported. */
    status: string | null;
    /** Pellet hopper level, 0-100 % (pellet only). */
    pelletLevel: number | null;
    /** Oil tank level in % or litres, as reported (oil only). */
    oilTank: { value: number; unit: '%' | 'L' } | null };
  /** periods: the heat pump's per-period readings; fuel: the boiler's per-period fuel use (boiler and hybrid plants). */
  efficiency?: { periods: PeriodCop[]; fuel: FuelUse[]; scope?: string; defrost: HeatPumpCardConfig['efficiency']['defrost'] };
  reasons: Record<string, string>;
  /** Language the labels and reasons were written in. */
  lang?: Lang;
}

/** Water specific heat, kJ/(kg·K); 1 L ≈ 1 kg. */
const CP_WATER = 4.186;
/** Flow below/above return by more than this (K) means cooling/heating when no duty sensor exists. */
const DT_SIGN_BAND = 0.8;

const DUTY_MODE: Record<string, Mode> = {
  heating: 'heating', heat: 'heating', buffer: 'heating', circulating: 'circulating', 'hot water': 'dhw',
  cooling: 'cooling', defrost: 'defrost', defrosting: 'defrost', 'auxiliary heat': 'auxiliary', dhw: 'dhw', idle: 'idle', off: 'idle',
};

/** Duty or valve values that mean the space-heating side (HeishaMon's 3-way valve reports "Room", NIBE "Heat"). */
const HEATING_ROUTE = new Set(['heating', 'heat', 'buffer', 'cooling', 'room']);

/** Resolves a rule's `entity` (a role name like 'power', or a literal entity id). */
function resolve(cfg: HeatPumpCardConfig, roleOrId: string): string | undefined {
  return roleOrId.includes('.') ? roleOrId : cfg.entities[roleOrId as RoleName];
}

export interface KpiAvailability {
  heat: boolean; cop: boolean; power: boolean;
  /** Boiler source only: which boiler readings take the headline's place. */
  boiler?: { supply: boolean; ret: boolean; running: boolean };
}

/** Whether each headline number can ever show a value with this config (not whether it has one right now). */
export function kpiAvailability(cfg: HeatPumpCardConfig): KpiAvailability {
  const e = cfg.entities;
  const hasHeatPump = cfg.source !== 'boiler';
  const allowHeatPumpCop = hasHeatPump && (cfg.source !== 'hybrid' || cfg.efficiency.heat_pump_only);
  const temps = !!e.flow_temp && !!e.return_temp;
  const measuredHeat = !!e.heat_output || (cfg.efficiency.water && !!e.primary_flow_rate && temps);
  const heat = hasHeatPump && (measuredHeat || (cfg.rules.flow_rate_lpm !== undefined && temps));
  const power = hasHeatPump && !!e.power;
  const cop = allowHeatPumpCop && (!!e.cop || (measuredHeat && power));
  if (cfg.source !== 'boiler') return { heat, cop, power };
  return { heat, cop, power, boiler: { supply: !!e.boiler_supply, ret: !!e.boiler_return, running: !!e.boiler_running } };
}

export function deriveState(cfg: HeatPumpCardConfig, hass: HomeAssistant, lang: Lang = 'en'): PlantState {
  const tr = (key: TKey, vars?: Record<string, string | number>) => t(lang, key, vars);
  const e = cfg.entities;
  const hasHeatPump = cfg.source !== 'boiler';
  const allowHeatPumpCop = hasHeatPump && (cfg.source !== 'hybrid' || cfg.efficiency.heat_pump_only);
  const boilerElectricity = readNumber(hass, e.boiler_electricity, 'power_w');
  const boilerFuel = readNumber(hass, e.boiler_fuel_energy, 'energy_kwh');
  const fuel = cfg.boiler?.fuel ?? 'gas';
  const pct = (v: number | null) => (v === null ? null : Math.min(100, Math.max(0, v)));
  const boilerRunning = readOnOff(hass, e.boiler_running);
  const boilerPump = readOnOff(hass, e.boiler_pump);
  const boiler = cfg.source === 'heat_pump' ? undefined : {
    running: boilerRunning,
    pump: boilerPump,
    fuel,
    burnerOn: boilerRunning ?? boilerPump,
    modulation: fuel === 'electric' ? null : pct(readNumber(hass, e.boiler_modulation, 'percent')),
    flueTemp: fuel === 'electric' ? null : readNumber(hass, e.boiler_flue_temp, 'temp_c'),
    status: readText(hass, e.boiler_status),
    pelletLevel: fuel === 'pellet' ? pct(readNumber(hass, e.pellet_level, 'percent')) : null,
    oilTank: fuel === 'oil' ? readTankLevel(hass, e.oil_tank_level) : null,
    supply: readNumber(hass, e.boiler_supply, 'temp_c'),
    ret: readNumber(hass, e.boiler_return, 'temp_c'),
    fuelKwh: boilerFuel !== null && boilerFuel >= 0 ? boilerFuel : null,
    electricityKw: boilerElectricity !== null && boilerElectricity >= 0 ? boilerElectricity / 1000 : null,
  };
  const reasons: Record<string, string> = {};

  const temps = {
    outdoor: readNumber(hass, e.outdoor_temp, 'temp_c'),
    flow: hasHeatPump ? readNumber(hass, e.flow_temp, 'temp_c') : boiler?.supply ?? null,
    target: readNumber(hass, e.flow_target, 'temp_c'),
    ret: hasHeatPump ? readNumber(hass, e.return_temp, 'temp_c') : boiler?.ret ?? null,
    dhwTop: readNumber(hass, e.dhw_top, 'temp_c'),
    dhwBottom: readNumber(hass, e.dhw_bottom, 'temp_c'),
    bufTop: readNumber(hass, e.buffer_top, 'temp_c'),
    bufBottom: readNumber(hass, e.buffer_bottom, 'temp_c'),
    direct: readNumber(hass, cfg.circuits.direct.flow_temp, 'temp_c'),
  };

  // Electrical input and compressor state can come from independent entities.
  const powerW = hasHeatPump ? readNumber(hass, e.power, 'power_w') : null;
  const cr = cfg.rules.compressor_on;
  const compressorW = readNumber(hass, resolve(cfg, cr.entity), 'power_w');
  const compressorSignal = readOnOff(hass, e.compressor_running);
  const compressor = hasHeatPump ? compressorSignal ?? (compressorW === null ? null : compressorW > cr.above) : null;
  reasons.compressor = compressorSignal !== null
    ? tr('why.compressorSignal', { state: tr(compressorSignal ? 'why.running' : 'why.off') })
    : compressorW === null ? tr('why.compressorNoData')
    : tr('why.power', { w: Math.round(compressorW), op: compressor ? '>' : '≤', above: cr.above });

  const dutyRaw = readText(hass, e.duty ?? resolve(cfg, cfg.rules.diverter.entity));
  const dutyKey = dutyRaw?.toLowerCase();
  const dhwValues = cfg.rules.diverter.dhw_when.map((value) => value.trim().toLowerCase());
  const dutyFound = dutyKey && dhwValues.includes(dutyKey) ? 'dhw'
    : dutyKey && Object.hasOwn(DUTY_MODE, dutyKey) ? DUTY_MODE[dutyKey] : undefined;
  // With no duty sensor the diverter rule's entity stands in; a valve left on the cylinder is not hot water while the compressor is off.
  const dutyMode = !e.duty && dutyFound === 'dhw' && compressor === false ? undefined : dutyFound;

  const primaryPump = readOnOff(hass, e.primary_pump);
  const flowLpm = readNumber(hass, e.primary_flow_rate, 'flow_lpm');
  const measuredFlow = flowLpm !== null && flowLpm >= 0 ? flowLpm : null;
  const primaryFlow = hasHeatPump
    ? measuredFlow !== null ? measuredFlow > 0 : primaryPump ?? (dutyMode === 'circulating' ? true : compressor)
    : boiler?.pump ?? null;
  reasons.primary = !hasHeatPump ? boiler?.pump == null ? tr('why.boilerPumpNoData') : tr('why.boilerPump')
    : measuredFlow !== null ? tr('why.measured', { flow: formatNumber(measuredFlow, 1, lang) })
    : primaryPump !== null ? tr('why.primaryPump')
    : dutyMode === 'circulating' ? tr('why.fromCirculating')
    : compressor !== null ? tr('why.fromCompressor') : tr('why.noFlow');

  const position = readOnOff(hass, e.diverter);
  const routeDuty = readText(hass, resolve(cfg, cfg.rules.diverter.entity))?.toLowerCase();
  const dutyRoute = routeDuty && dhwValues.includes(routeDuty) ? 'dhw'
    : routeDuty === 'dhw' ? 'dhw'
    : routeDuty !== undefined && HEATING_ROUTE.has(routeDuty) ? 'heating' : null;
  const singlePrimaryRoute = hasSinglePrimaryRoute(cfg);
  const diverter: PlantState['diverter'] = singlePrimaryRoute ? 'heating' : e.diverter
    ? (position === null ? null : position ? 'dhw' : 'heating')
    : dutyRoute;
  reasons.diverter = singlePrimaryRoute ? tr('why.singleRoute') : diverter === null ? tr('why.routeUnknown')
    : tr(e.diverter ? 'why.valveFeedback' : 'why.fromDuty', { route: tr(`why.route.${diverter}`) });

  const dt = temps.flow !== null && temps.ret !== null ? temps.flow - temps.ret : null;
  let mode: Mode;
  if (hasHeatPump && (readOnOff(hass, e.defrost) === true || dutyMode === 'defrost')) {
    mode = 'defrost';
    reasons.mode = tr('why.defrost');
  } else if (readOnOff(hass, e.auxiliary_heat) === true || dutyMode === 'auxiliary') {
    mode = 'auxiliary';
    reasons.mode = tr('why.auxiliary');
  } else if (dutyMode) {
    mode = dutyMode;
    reasons.mode = tr('why.duty', { duty: dutyRaw ?? '' });
  } else if (!hasHeatPump && boiler?.running === true && diverter !== null) {
    mode = diverter === 'dhw' ? 'dhw' : 'heating';
    reasons.mode = tr('why.boilerRoute');
  } else if (!hasHeatPump && boiler?.running === false) {
    mode = primaryFlow === true ? 'circulating' : 'idle';
    reasons.mode = tr('why.boilerOff');
  } else if (compressor === true && diverter === 'dhw') {
    mode = 'dhw';
    reasons.mode = tr('why.dhwRoute');
  } else if (compressor === true && dt !== null && Math.abs(dt) > DT_SIGN_BAND) {
    mode = dt < 0 ? 'cooling' : 'heating';
    reasons.mode = tr('why.dt', { dt: formatDelta(dt, lang, cfg.temperature_unit) });
  } else if (compressor === false) {
    mode = primaryFlow === true ? 'circulating' : 'idle';
    reasons.mode = primaryFlow === true ? tr('why.pumpOnCompOff') : tr('why.compressorOff');
  } else {
    mode = 'unknown';
    reasons.mode = dutyRaw ? tr('why.unmapped', { duty: dutyRaw }) : tr('why.noMode');
  }

  // Secondary circuit.
  let secondaryFlow: boolean | null = null;
  if (cfg.secondary_pump) {
    const sr = cfg.rules.secondary_running;
    const w = readNumber(hass, resolve(cfg, sr.entity), 'power_w');
    const running = readOnOff(hass, e.secondary_pump_running);
    secondaryFlow = running ?? (w === null ? null : w > sr.above);
    reasons.secondary = running !== null ? tr('why.secondarySignal')
      : w === null ? tr('why.secondaryNoData')
      : tr('why.secondaryPower', { w: Math.round(w), op: secondaryFlow ? '>' : '≤', above: sr.above });
  }

  // Direct circuit pump: a power sensor (W/kW/MW) over a threshold, or an on/off entity.
  const directPlant = cfg.template === 'direct';
  const usesDirect = !directPlant && (cfg.zones.some((z) => z.circuit === 'direct')
    || (cfg.template === 'separated' && !!cfg.circuits.direct.pump));
  let directFlow: boolean | null = null;
  if (usesDirect) {
    const dr = cfg.circuits.direct;
    const unit = (dr.pump ? hass.states[dr.pump]?.attributes.unit_of_measurement : undefined)?.toString().trim();
    if (unit === 'W' || unit === 'kW' || unit === 'MW') {
      const w = readNumber(hass, dr.pump, 'power_w');
      directFlow = w === null ? null : w > dr.running_above;
      reasons.direct = w === null ? tr('why.directNoData') : tr('why.directPower', { w: Math.round(w), op: directFlow ? '>' : '≤', above: dr.running_above });
    } else {
      directFlow = readOnOff(hass, dr.pump);
      reasons.direct = directFlow === null ? tr('why.directNoData') : tr('why.directSwitch', { id: dr.pump ?? '', state: tr(directFlow ? 'why.on' : 'why.off') });
    }
  }

  // Pump and zone signals can support an inference about flow.
  const mixedMoving = cfg.secondary_pump || cfg.template === 'separated'
    ? secondaryFlow === true
    : primaryFlow === true && diverter === 'heating';
  const zones: ZoneState[] = cfg.zones.map((z, i) => {
    const ctl = readControl(hass, z.control, lang);
    const moving = directPlant ? primaryFlow === true && diverter === 'heating'
      : z.circuit === 'direct' ? directFlow === true : mixedMoving;
    const valve = z.type === 'fan_coil' && z.valve ? readOnOff(hass, z.valve) : null;
    const flowing = z.type === 'fan_coil'
      ? (z.valve ? valve === true : true) && moving
      : ctl.demand === true && moving;
    const temp = z.temperature
      ? (z.temperature.startsWith('climate.') ? readControl(hass, z.temperature, lang).temp : readNumber(hass, z.temperature, 'temp_c'))
      : ctl.temp;
    const delivering = tr('zone.estimatedFlow');
    // Fan coils: the label follows the fan, not the pipes. A valveless coil has water moving whenever its circuit
    // runs, but it only heats/cools the room while its fan turns.
    const label = z.type === 'fan_coil'
      ? (ctl.fan !== null && ctl.fan > 0 ? (flowing ? delivering : tr('zone.fanOnly'))
        : ctl.demand === null || ctl.fan === null ? tr('common.noData')
        : ctl.demand === true ? tr('zone.calling')
        : tr('zone.off'))
      : flowing ? delivering
      : ctl.demand === true ? tr('zone.calling')
      : ctl.demand === null ? tr('common.noData')
      : tr('zone.off');
    reasons[`zone:${i}`] = z.type === 'fan_coil' && z.valve
      ? tr('why.valve', { detail: ctl.detail, state: valve === null ? tr('common.noData') : tr(valve ? 'why.open' : 'why.closed') })
      : ctl.detail;
    return { name: z.name, type: z.type, circuit: z.circuit, demand: ctl.demand, flowing, fan: ctl.fan, temp, label };
  });

  const stats = cfg.statistics.map((st) => {
    const r = readStat(hass, st.entity);
    return { name: tileName(st.name ?? r.name ?? st.entity, lang), value: r.value, unit: r.unit, text: r.text };
  });

  // KPIs.
  const powerKw = powerW === null || powerW < 0 ? null : powerW / 1000;
  let heatKw: number | null = null;
  let heatEstimated = false;
  const heatW = readNumber(hass, e.heat_output, 'power_w');
  if (!hasHeatPump) {
    reasons.heat = tr('why.noHeatPump');
  } else if (heatW !== null) {
    heatKw = heatW / 1000;
    reasons.heat = tr('why.heatSensor');
  } else if (cfg.efficiency.water && measuredFlow !== null && dt !== null) {
    heatKw = (measuredFlow / 60) * CP_WATER * dt;
    reasons.heat = tr('why.waterFormula');
  } else if (cfg.rules.flow_rate_lpm !== undefined && temps.flow !== null && temps.ret !== null) {
    if (primaryFlow !== null) {
      heatKw = primaryFlow ? (cfg.rules.flow_rate_lpm / 60) * CP_WATER * (temps.flow - temps.ret) : 0;
      heatEstimated = true;
    }
    reasons.heat = tr('why.fixedFlow', { flow: cfg.rules.flow_rate_lpm });
  }
  const reportedCop = readNumber(hass, e.cop, 'unitless');
  const copReported = reportedCop !== null && reportedCop > 0;
  const cop = !allowHeatPumpCop || mode === 'defrost' || mode === 'cooling' || mode === 'auxiliary' ? null
    : copReported ? reportedCop
    : !heatEstimated && heatKw !== null && powerKw !== null && heatKw > 0 && powerKw > 0 ? heatKw / powerKw : null;
  reasons.cop = cop === null ? tr('why.copNeeds')
    : copReported ? tr('why.copReported') : tr('why.copMeasured');
  reasons.power = powerKw === null ? tr('why.powerNoData') : tr('why.powerSensor', { id: e.power ?? '' });

  const { scope, defrost } = cfg.efficiency;
  const periods = hasHeatPump ? readPeriodCop(cfg.efficiency, hass, lang) : [];
  const efficiency = { periods: allowHeatPumpCop ? periods : periods.map(({ savings: _savings, ...reading }) => ({
    ...reading, cop: null, detail: tr('effd.hpOnly'),
  })), fuel: readFuelUse(cfg, hass), scope, defrost };
  return { mode, compressor, primaryFlow, diverter, secondaryFlow, directFlow, zones, stats, temps,
    kpi: { heatKw, heatEstimated, copReported, cop, powerKw, available: kpiAvailability(cfg) }, boiler, efficiency, reasons, lang };
}
