import type { Circuit, HeatPumpCardConfig, RoleName, ZoneType } from '../config';
import type { HomeAssistant } from '../types';
import { readControl } from './control';
import { readNumber, readOnOff, readStat, readText } from './read';

export type Mode = 'heating' | 'cooling' | 'dhw' | 'circulating' | 'idle' | 'unknown';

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
    outdoor: number | null; flow: number | null; ret: number | null;
    dhwTop: number | null; dhwBottom: number | null; bufTop: number | null; bufBottom: number | null;
    /** Direct circuit flow temperature (`circuits.direct.flow_temp`). */
    direct: number | null;
  };
  kpi: { heatKw: number | null; cop: number | null; powerKw: number | null };
  reasons: Record<string, string>;
}

/** Water specific heat, kJ/(kg·K); 1 L ≈ 1 kg. */
const CP_WATER = 4.186;
/** Flow below/above return by more than this (K) means cooling/heating when no duty sensor exists. */
const DT_SIGN_BAND = 0.8;

const DUTY_MODE: Record<string, Mode> = {
  heating: 'heating', buffer: 'heating', circulating: 'circulating',
  cooling: 'cooling', dhw: 'dhw', idle: 'idle', off: 'idle',
};

/** Resolves a rule's `entity` (a role name like 'power', or a literal entity id). */
function resolve(cfg: HeatPumpCardConfig, roleOrId: string): string | undefined {
  return roleOrId.includes('.') ? roleOrId : cfg.entities[roleOrId as RoleName];
}

export function deriveState(cfg: HeatPumpCardConfig, hass: HomeAssistant): PlantState {
  const e = cfg.entities;
  const reasons: Record<string, string> = {};

  const temps = {
    outdoor: readNumber(hass, e.outdoor_temp, 'temp_c'),
    flow: readNumber(hass, e.flow_temp, 'temp_c'),
    ret: readNumber(hass, e.return_temp, 'temp_c'),
    dhwTop: readNumber(hass, e.dhw_top, 'temp_c'),
    dhwBottom: readNumber(hass, e.dhw_bottom, 'temp_c'),
    bufTop: readNumber(hass, e.buffer_top, 'temp_c'),
    bufBottom: readNumber(hass, e.buffer_bottom, 'temp_c'),
    direct: readNumber(hass, cfg.circuits.direct.flow_temp, 'temp_c'),
  };

  // Compressor: threshold on power.
  const cr = cfg.rules.compressor_on;
  const powerW = readNumber(hass, resolve(cfg, cr.entity), 'power_w');
  const compressor = powerW === null ? null : powerW > cr.above;
  reasons.compressor = powerW === null
    ? 'power: no data'
    : `power ${Math.round(powerW)} W ${compressor ? '>' : '≤'} ${cr.above} W`;

  // Duty / diverter.
  const dutyRaw = readText(hass, resolve(cfg, cfg.rules.diverter.entity));
  const dutyMode = dutyRaw ? DUTY_MODE[dutyRaw.toLowerCase()] : undefined;

  // Primary circuit moves when the compressor runs, a primary-pump entity says so, or the duty sensor
  // reports the pump circulating on its own (compressor off).
  const primaryPump = readOnOff(hass, e.primary_pump);
  const circulating = dutyMode === 'circulating';
  const primaryFlow = compressor === true || primaryPump === true || circulating ? true
    : compressor === null && primaryPump === null ? null : false;
  if (circulating && compressor !== true) reasons.primary = `duty = ${dutyRaw} → pump circulating`;
  let diverter: PlantState['diverter'] = null;
  if (dutyRaw) {
    diverter = cfg.rules.diverter.dhw_when.some((v) => v.toLowerCase() === dutyRaw.toLowerCase()) ? 'dhw' : 'heating';
    reasons.diverter = `${cfg.rules.diverter.entity} = ${dutyRaw}`;
  } else {
    const d = readOnOff(hass, e.diverter);
    diverter = d === null ? null : d ? 'dhw' : 'heating';
    reasons.diverter = d === null ? 'diverter: no data' : `diverter entity ${d ? 'on → DHW' : 'off → heating'}`;
  }

  // Mode.
  let mode: Mode;
  if (dutyMode) {
    mode = dutyMode;
    reasons.mode = `duty = ${dutyRaw}`;
  } else if (compressor === true && diverter === 'dhw') {
    mode = 'dhw';
    reasons.mode = 'compressor on, diverter → DHW';
  } else if (compressor === true) {
    const dt = temps.flow !== null && temps.ret !== null ? temps.flow - temps.ret : null;
    mode = dt !== null && dt < -DT_SIGN_BAND ? 'cooling' : 'heating';
    reasons.mode = dt === null ? 'compressor on' : `compressor on, flow−return ${dt.toFixed(1)} K`;
  } else if (compressor === false) {
    mode = 'idle';
    reasons.mode = 'compressor off';
  } else {
    mode = 'unknown';
    reasons.mode = 'no usable inputs';
  }

  // Secondary circuit.
  let secondaryFlow: boolean | null = null;
  if (cfg.secondary_pump) {
    const sr = cfg.rules.secondary_running;
    const w = readNumber(hass, resolve(cfg, sr.entity), 'power_w');
    secondaryFlow = w === null ? null : w > sr.above;
    reasons.secondary = w === null ? 'secondary pump: no data'
      : `secondary pump ${Math.round(w)} W ${secondaryFlow ? '>' : '≤'} ${sr.above} W`;
  }

  // Direct circuit pump: a power sensor (W/kW/MW) over a threshold, or an on/off entity.
  const usesDirect = cfg.zones.some((z) => z.circuit === 'direct');
  let directFlow: boolean | null = null;
  if (usesDirect) {
    const dr = cfg.circuits.direct;
    const unit = (dr.pump ? hass.states[dr.pump]?.attributes.unit_of_measurement : undefined)?.toString().trim();
    if (unit === 'W' || unit === 'kW' || unit === 'MW') {
      const w = readNumber(hass, dr.pump, 'power_w');
      directFlow = w === null ? null : w > dr.running_above;
      reasons.direct = w === null ? 'direct pump: no data' : `direct pump ${Math.round(w)} W ${directFlow ? '>' : '≤'} ${dr.running_above} W`;
    } else {
      directFlow = readOnOff(hass, dr.pump);
      reasons.direct = directFlow === null ? 'direct pump: no data' : `direct pump ${dr.pump} ${directFlow ? 'on' : 'off'}`;
    }
  }

  // Zones: flow only when the zone calls for it AND water is really moving through its circuit.
  const mixedMoving = cfg.secondary_pump
    ? secondaryFlow === true
    : primaryFlow === true && diverter !== 'dhw';
  const zones: ZoneState[] = cfg.zones.map((z, i) => {
    const ctl = readControl(hass, z.control);
    const moving = z.circuit === 'direct' ? directFlow === true : mixedMoving;
    const valve = z.type === 'fan_coil' && z.valve ? readOnOff(hass, z.valve) : null;
    const flowing = z.type === 'fan_coil'
      ? (z.valve ? valve === true : true) && moving
      : ctl.demand === true && moving;
    const temp = z.temperature
      ? (z.temperature.startsWith('climate.') ? readControl(hass, z.temperature).temp : readNumber(hass, z.temperature, 'temp_c'))
      : ctl.temp;
    const delivering = mode === 'cooling' ? 'cooling' : 'heating';
    // Fan coils: the label follows the fan, not the pipes. A valveless coil has water moving whenever its circuit
    // runs, but it only heats/cools the room while its fan turns.
    const label = z.type === 'fan_coil'
      ? (ctl.fan !== null && ctl.fan > 0 ? (flowing ? delivering : 'fan only')
        : ctl.demand === null || ctl.fan === null ? 'no data'
        : ctl.demand === true ? 'calling'
        : 'off')
      : flowing ? delivering
      : ctl.demand === true ? 'calling'
      : ctl.demand === null ? 'no data'
      : 'off';
    reasons[`zone:${i}`] = z.type === 'fan_coil' && z.valve
      ? `${ctl.detail}, valve ${valve === null ? 'no data' : valve ? 'open' : 'closed'}`
      : ctl.detail;
    return { name: z.name, type: z.type, circuit: z.circuit, demand: ctl.demand, flowing, fan: ctl.fan, temp, label };
  });

  const stats = cfg.statistics.map((st) => {
    const r = readStat(hass, st.entity);
    return { name: st.name ?? r.name ?? st.entity, value: r.value, unit: r.unit, text: r.text };
  });

  // KPIs.
  const powerKw = powerW === null ? null : powerW / 1000;
  let heatKw: number | null = null;
  const heatW = readNumber(hass, e.heat_output, 'power_w');
  if (heatW !== null) {
    heatKw = heatW / 1000;
    reasons.heat = 'heat output sensor';
  } else if (cfg.rules.flow_rate_lpm !== undefined && temps.flow !== null && temps.ret !== null) {
    heatKw = primaryFlow === true
      ? Math.abs((cfg.rules.flow_rate_lpm / 60) * CP_WATER * (temps.flow - temps.ret))
      : 0;
    reasons.heat = `${cfg.rules.flow_rate_lpm} L/min × ΔT`;
  }
  const copEntity = readNumber(hass, e.cop, 'temp_c'); // unitless: no conversion applies
  const cop = copEntity !== null ? copEntity
    : heatKw !== null && powerKw !== null && heatKw > 0 && powerKw > 0 ? heatKw / powerKw : null;
  reasons.cop = copEntity !== null ? 'COP sensor' : cop !== null ? 'heat ÷ power' : 'needs heat and power';
  reasons.power = powerW === null ? 'power: no data' : `${cr.entity} sensor`;

  return { mode, compressor, primaryFlow, diverter, secondaryFlow, directFlow, zones, stats, temps, kpi: { heatKw, cop, powerKw }, reasons };
}
