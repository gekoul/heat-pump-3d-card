import type { Matcher, Preset } from './types';

const id = (re: RegExp): Matcher => ({ id: re });

/** Mitsubishi Ecodan via Home Assistant's MELCloud integration (ATW devices).
 *  Src: github.com/home-assistant/core components/melcloud sensor.py, binary_sensor.py, strings.json. */
export const MELCLOUD: Preset = {
  id: 'melcloud', name: 'MELCloud (Mitsubishi Ecodan)', platforms: ['melcloud'], sure: true,
  roles: {
    outdoor_temp: [{ key: 'outside_temperature' }],
    flow_temp: [{ key: 'flow_temperature', domain: ['sensor'] }],
    return_temp: [{ key: 'return_temperature', domain: ['sensor'] }],
    dhw_top: [{ key: 'tank_temperature' }],
    primary_pump: [{ key: 'water_pump_status' }],
    auxiliary_heat: [{ key: 'immersion_heater_status' }, { key: 'booster_heater_status' }],
  },
};

/** NIBE local (Modbus / NibeGW) — entity ids end in the coil address. F-series coils; entities start disabled.
 *  Src: core components/nibe_heatpump entity.py; github.com/yozik04/nibe nibe/data/f1155_f1255.json. */
export const NIBE_LOCAL: Preset = {
  id: 'nibe_heatpump', name: 'NIBE (local)', platforms: ['nibe_heatpump'], sure: true, disabledHint: true,
  dhw_when: ['Hot Water'],
  roles: {
    outdoor_temp: [id(/_40004$/)],
    flow_temp: [id(/_40008$/), id(/_40071$/)],
    flow_target: [id(/_43009$/)],
    return_temp: [id(/_40012$/)],
    dhw_top: [id(/_40013$/)],
    dhw_bottom: [id(/_40014$/)],
    duty: [id(/_43086$/)],
    compressor_running: [id(/_43136$/)],
    auxiliary_heat: [id(/_43084$/)],
    primary_flow_rate: [id(/_40072$/)],
    primary_pump: [id(/_43437$/)],
    power: [id(/_43141$/)],
  },
};

/** NIBE via myUplink (cloud). Only the priority sensor has a fixed key; the rest is guessed.
 *  Src: core components/myuplink sensor.py (CATEGORY_BASED_DESCRIPTIONS). */
export const MYUPLINK: Preset = {
  id: 'myuplink', name: 'myUplink (NIBE)', platforms: ['myuplink'], sure: true, dhw_when: ['Hot water'],
  roles: { duty: [{ key: 'priority' }] },
};

const HM = (domain: string, name: string) => id(new RegExp(`^${domain}\\.panasonic_heat_pump_main_${name}$`));
/** Panasonic Aquarea via HeishaMon + the HACS "aquarea" integration (MQTT). The 3-way valve reports Room/Tank.
 *  Src: github.com/kamaradclimber/heishamon-homeassistant definitions/sensors.py, binary_sensors.py; HeishaMon MQTT-Topics.md. */
export const HEISHAMON: Preset = {
  id: 'heishamon', name: 'HeishaMon (Panasonic Aquarea)', platforms: ['aquarea'], anyEntity: true, sure: true, unit: 'monobloc',
  diverterRule: { role: 'diverter', dhw_when: ['Tank'] },
  roles: {
    outdoor_temp: [HM('sensor', 'outside_temp')],
    flow_temp: [HM('sensor', 'main_outlet_temp')],
    flow_target: [HM('sensor', 'main_target_temp')],
    return_temp: [HM('sensor', 'main_inlet_temp')],
    power: [HM('sensor', 'heat_power_consumption')],
    heat_output: [HM('sensor', 'heat_power_production')],
    diverter: [HM('sensor', 'threeway_valve_state')],
    primary_pump: [HM('binary_sensor', 'pump_duty')],
    primary_flow_rate: [HM('sensor', 'pump_flow')],
    compressor_running: [HM('sensor', 'compressor_freq')],
    defrost: [HM('binary_sensor', 'defrosting_state')],
    auxiliary_heat: [HM('binary_sensor', 'internal_heater_state')],
    dhw_top: [HM('sensor', 'dhw_temp')],
    buffer_top: [HM('sensor', 'buffer_temp')],
  },
};

const EMS = (domain: string, name: string) => id(new RegExp(`^${domain}\\.boiler_${name}$`));
/** Bosch / Buderus / Nefit via EMS-ESP (MQTT discovery, default "short name" entity ids).
 *  Src: github.com/emsesp/EMS-ESP32 docs/dump_entities.csv; docs.emsesp.org. */
export const EMS_ESP: Preset = {
  id: 'ems_esp', name: 'EMS-ESP (Bosch / Buderus / Nefit)', platforms: [], anyEntity: true, sure: true, dhw_when: ['hot water'],
  roles: {
    outdoor_temp: [EMS('sensor', 'outdoortemp')],
    flow_temp: [EMS('sensor', 'hptc1'), EMS('sensor', 'curflowtemp')],
    flow_target: [EMS('number', 'selflowtemp'), EMS('sensor', 'selflowtemp')],
    return_temp: [EMS('sensor', 'hptc0'), EMS('sensor', 'rettemp')],
    power: [EMS('sensor', 'hpcurrpower'), EMS('sensor', 'hppower')],
    duty: [EMS('sensor', 'hpactivity')],
    primary_pump: [EMS('switch', 'primepump'), EMS('binary_sensor', 'primepump')],
    primary_flow_rate: [EMS('sensor', 'pc0lpm')],
    compressor_running: [EMS('binary_sensor', 'hpcompon')],
    auxiliary_heat: [EMS('switch', 'auxheater'), EMS('binary_sensor', 'auxheater')],
    dhw_top: [EMS('sensor', 'dhw_curtemp')],
    boiler_running: [EMS('binary_sensor', 'burngas')],
    boiler_supply: [EMS('sensor', 'curflowtemp')],
    boiler_return: [EMS('sensor', 'rettemp')],
    boiler_pump: [EMS('binary_sensor', 'heatingpump')],
  },
};

const EA = (fragment: string) => id(new RegExp(`^sensor\\.espaltherma_.*(${fragment})`));
/** Daikin Altherma via ESPAltherma (MQTT discovery). Labels differ per model file, so every match is a guess.
 *  Src: github.com/raomin/ESPAltherma README, include/def/DEFAULT.h, PROTOCOL_S.h, ALTHERMA(HYBRID).h. */
export const ESPALTHERMA: Preset = {
  id: 'espaltherma', name: 'ESPAltherma (Daikin Altherma)', platforms: [], anyEntity: true, sure: false,
  roles: {
    outdoor_temp: [EA('outdoor_air_temp|outdoor_ambient')],
    flow_temp: [EA('r2t'), EA('r1t|leaving_water')],
    return_temp: [EA('r4t|inlet_water')],
    dhw_top: [EA('r5t|dhw_tank_temp')],
    duty: [EA('operation_mode$')],
    compressor_running: [EA('inv_frequency|comp_frequency')],
    defrost: [EA('defrost_operation')],
    primary_flow_rate: [EA('flow_sensor')],
  },
};
