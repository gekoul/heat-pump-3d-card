# COP monitoring

## Start with the sensors you have

The buffered layout works without COP, energy meters, or room sensors. For a useful first view, map the heat pump mode or supply water temperature in the **Heat pump** tab. Add return temperature, cylinder temperature, pump status and room readings as they become available. An active heating call and a running pump can suggest circulation. The card labels that zone flow as estimated.

| What you want to see | What to map in Home Assistant |
| --- | --- |
| Operating mode | The heat pump's mode entity. Map its hot-water values in the editor. Add optional defrost and auxiliary heat signals where available. |
| Electrical input | A live power sensor for the heat pump's electrical supply, in W or kW. An optional compressor-running entity can supply compressor state independently. |
| Reported COP | A unitless COP entity from the heat pump or integration. Check the source to see whether it is instantaneous or covers a period. |
| Calculated live heating COP | A thermal output sensor and an electricity sensor, both in W or kW and scoped to the same equipment. The card divides positive thermal output by positive electrical input. |
| Estimated thermal transfer | Supply and return temperatures with a fixed primary flow rate in L/min. The estimate retains its sign and is excluded from the calculated live COP. |

The heating COP display is suppressed during recognised cooling, defrost and auxiliary heat. A temperature pair alone cannot establish thermal output. A thermostat setpoint is not a water temperature.

## Metering for repeatable results

- **Electrical meter.** Use a dedicated meter for the heat pump supply. If the indoor unit, backup heater, immersion heater or distribution pumps have separate feeds, record which are included in your metric. Look for an integration that exposes live W or kW and cumulative Wh or kWh. Count each feed once.
- **Heat meter.** A hydronic meter combines live water flow with paired supply and return probes. Ask the installer to select a meter appropriate to the pipework, flow range and fluid, including glycol where present. Check what its Home Assistant integration exposes, especially thermal power, cumulative thermal energy and negative heat transfer during defrost.
- **Meter location.** Match the coverage of the meters. A heat meter on the radiator branch downstream of a buffer does not capture heat used for domestic hot water. If the heat pump's electricity meter covers both loads, a ratio using just that radiator branch is not whole-heat-pump COP.
- **Operating cycle.** Watch heating, cylinder charging and defrost. Verify which measurements are live, and whether the heat meter records heat removed during defrost. If a heating-only register omits it, describe your result as excluding defrost losses.

## Daily, monthly and seasonal COP

The card can display an existing period COP helper as a statistics tile. Automatic calculation of period COP is a later phase.

For a period helper, divide useful thermal energy delivered by electrical energy consumed over the same period and measurement scope. For example, 36 kWh of thermal energy divided by 12 kWh of electricity gives a COP of 3.0. Use the ratio of period totals, with a missing result when there is no valid denominator. Keep cooling energy separate from heating and include defrost losses in heating totals when your metering supports it.

Prefer native cumulative meters. Home Assistant's Integral helper can convert live power to energy when a power sensor is the only source. Its Utility Meter helper can produce period totals. Use equal boundaries for both period meters and review resets or gaps before comparing results.

[OpenEnergyMonitor heat-pump metering](https://docs.openenergymonitor.org/applications/heatpump.html) · [Home Assistant Integral helper](https://www.home-assistant.io/integrations/integration/) · [Home Assistant Utility Meter](https://www.home-assistant.io/integrations/utility_meter/)
