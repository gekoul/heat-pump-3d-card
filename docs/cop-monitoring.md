# COP monitoring

## Which route should I use?

1. **Your integration already reports COP.** In **Heat pump → Readings → COP sensor**, select the unitless COP entity. Confirm in the integration documentation whether it reports live COP or an average. Use the Floor stats tab instead for an existing daily or monthly COP value.
2. **Your integration reports live heat output and electricity.** Map **Heat output** to thermal power and **Electrical power** to the heat pump electrical input. Both must be live W or kW readings covering the same equipment. Example: 5.4 kW of heat divided by 1.8 kW of electricity gives COP 3.0.
3. **You have a flow sensor and two temperature probes.** Map **Supply water temperature** and **Return water temperature** to the same hydraulic circuit. In **Efficiency**, map **Measured primary flow rate** and enable the water formula only for a water loop. Map electrical input separately. The calculation uses water flow × temperature difference × water heat capacity, approximately 0.0698 × L/min × ΔT in kW. Flow can be supplied in L/min, L/h, L/s or m³/h. At 20 L/min and 4 °C difference, the result is about 5.58 kW. Use a meter calibrated for the fluid if the loop contains glycol.
4. **You want daily, monthly or seasonal COP.** Pair thermal and electrical energy counters under **Efficiency**. Use cumulative meter readings as the input to period helpers, not as the period figures themselves, unless they already reset on the required schedule.

You can start with one temperature or operating-mode entity. If you have electrical power alone, the card can show power but cannot calculate COP. A configured fixed flow rate can display an estimate of thermal transfer and is deliberately excluded from live COP.

## Finding entities in your integration

Open **Settings → Devices & services → Entities** and filter by the integration or device. Use **Developer tools → States** to inspect the unit, current value and attributes. Watch how each candidate behaves during space heating and cylinder charging. Select actual readings instead of target temperatures, and keep heating-only, hot-water-only and whole-unit values separate.

| Integration or source | What to look for |
| --- | --- |
| Panasonic Aquarea via HeishaMon | Search for water inlet and outlet temperatures, pump flow, thermal production and power consumption. Check which values refer to heating, hot water or cooling. Some supported models expose additional, more precise power topics. [HeishaMon](https://github.com/HeishaMon/HeishaMon) |
| OEM or service-bus telemetry | Search for COP, heat generated, energy consumed, inlet/return, outlet/supply and water flow. Availability and whether the values are estimated vary by model and integration. A counter labeled heating energy may exclude cylinder charging. |
| Separate heat meter and electricity meter | Look for live thermal power and thermal energy from the heat meter, and active watts and imported energy from the dedicated electrical meter. M-Bus or Modbus integrations can expose these registers when the equipment supports them. [OpenEnergyMonitor metering guide](https://docs.openenergymonitor.org/applications/heatpump.html) |

An install with a whole-house meter and a radiator-branch heat meter does not have a matched pair. Check the physical meter location and included feeds before trusting a ratio. HA entity IDs in the example below are placeholders.

## Start with the sensors you have

The buffered layout works without COP, energy meters, or room sensors. For a useful first view, map the heat pump mode or supply water temperature in the **Heat pump** tab. Add return temperature, cylinder temperature, pump status and room readings as they become available. An active heating call and a running pump can suggest circulation. The card labels that zone flow as estimated.

| What you want to see | What to map in Home Assistant |
| --- | --- |
| Operating mode | The heat pump's mode entity. Map its hot-water values in the editor. Add optional defrost and auxiliary heat signals where available. |
| Electrical input | A live power sensor for the heat pump's electrical supply, in W or kW. An optional compressor-running entity can supply compressor state independently. |
| Reported COP | A unitless COP entity from the heat pump or integration. Check the source to see whether it is instantaneous or covers a period. |
| Calculated live heating COP | A thermal output sensor and an electricity sensor, both in W or kW and scoped to the same equipment. The card divides positive thermal output by positive electrical input. |
| Live thermal power from measured water flow | A live primary flow meter, paired supply and return probes, and the water calculation enabled under **Efficiency**. Use a thermal meter calibrated for the fluid if the loop contains glycol. |
| Estimated thermal transfer | Supply and return temperatures with a fixed primary flow rate in L/min. The estimate retains its sign and is excluded from the calculated live COP. |

The heating COP display is suppressed during recognised cooling, defrost and auxiliary heat. A temperature pair alone cannot establish thermal output. A thermostat setpoint is not a water temperature.

## Metering for repeatable results

- **Electrical meter.** Use a dedicated meter for the heat pump supply. If the indoor unit, backup heater, immersion heater or distribution pumps have separate feeds, record which are included in your metric. Look for an integration that exposes live W or kW and cumulative Wh or kWh. Count each feed once.
- **Heat meter.** A hydronic meter combines live water flow with paired supply and return probes. Ask the installer to select a meter appropriate to the pipework, flow range and fluid, including glycol where present. Check what its Home Assistant integration exposes, especially thermal power, cumulative thermal energy and negative heat transfer during defrost.
- **Meter location.** Match the coverage of the meters. A heat meter on the radiator branch downstream of a buffer does not capture heat used for domestic hot water. If the heat pump's electricity meter covers both loads, a ratio using just that radiator branch is not whole-heat-pump COP.
- **Operating cycle.** Watch heating, cylinder charging and defrost. Verify which measurements are live, and whether the heat meter records heat removed during defrost. If a heating-only register omits it, describe your result as excluding defrost losses.

## COP on a hybrid system

Select the hybrid source in the separated plant layout. Map the boiler's fuel and electrical readings separately. The card exposes heat-pump COP only after you confirm dedicated heat-pump metering in **Efficiency**. Use heat measured on the heat-pump circuit before it joins the boiler's heat, and match the electrical scope to it. A common meter downstream of both sources measures combined heat.

## Daily, monthly and seasonal COP

Open the **Efficiency** tab. For each period you want to monitor, choose one thermal energy counter and one electrical energy counter. Leave the other periods blank. Enter the equipment covered by both meters and whether the thermal total includes defrost losses. The card displays period COP beneath the main readings. Expand a period for the input totals and any data issue.

Use **period totals** for today, this month or the season to date. For example, create a pair of daily Home Assistant Utility Meter helpers from your cumulative heat and electricity feeds, using the same rollover and offset. For a season, use counters that start together on the season's agreed start date. Map them in the **Season** fields. The card reads the totals supplied by Home Assistant and does not subtract historic readings from lifetime counters.

```yaml
efficiency:
  scope: Heat pump, including space heating and cylinder charging
  defrost: included
  periods:
    day:
      heat: sensor.heat_pump_heat_today
      electricity: sensor.heat_pump_electricity_today
    month:
      heat: sensor.heat_pump_heat_this_month
      electricity: sensor.heat_pump_electricity_this_month
```

The card accepts Wh, kWh or MWh and converts both totals to kWh. It suppresses the ratio for a missing or paused counter, incompatible units, reported reset times at least one second apart, or a zero electrical total. When one or both counters lack a reset timestamp, it uses the period you configured. Confirm matching boundaries before comparing those figures. A counter that still reports a number may lag behind a device outage. Check the meter's update history if a total appears stuck. If you already have a period COP entity, it can still be displayed as a statistics tile.

For a period helper, divide useful thermal energy delivered by electrical energy consumed over the same period and measurement scope. For example, 36 kWh of thermal energy divided by 12 kWh of electricity gives a COP of 3.0. Use the ratio of period totals, with a missing result when there is no valid denominator. Keep cooling energy separate from heating and include defrost losses in heating totals when your metering supports it.

To create matching daily helpers, go to **Settings → Devices & services → Helpers → Create helper → Utility Meter**. Create one from the thermal-energy source and another from the electricity source. Give both the same cycle, rollover time and offset. Repeat for monthly totals if needed. If the source is live power only, first create an **Integral** helper for each power sensor to generate energy, then use those as the Utility Meter sources. Check the units at each step. For net heat that can fall during defrost, use a helper configured to preserve signed changes, or a suitable net thermal counter from the meter.

Prefer native cumulative meters. Home Assistant's Integral helper can convert live power to energy when a power sensor is the only source. Its Utility Meter helper can produce period totals. Use equal boundaries for both period meters and review resets or gaps before comparing results.

[OpenEnergyMonitor heat-pump metering](https://docs.openenergymonitor.org/applications/heatpump.html) · [Home Assistant Integral helper](https://www.home-assistant.io/integrations/integration/) · [Home Assistant Utility Meter](https://www.home-assistant.io/integrations/utility_meter/)

## Commissioning and troubleshooting

- **Live COP is blank.** Check that both power readings are positive, use W or kW, and describe the same equipment. Live heating COP is suppressed during recognized cooling, defrost and auxiliary heat. For hybrid layouts, confirm dedicated heat-pump metering in Efficiency.
- **Period COP is blank.** Expand the period on the card. Check both entity selections, energy units, pause state, reset times and whether the electrical total is above zero. If both counters expose reset times, the card allows a difference of less than one second for the same scheduled rollover.
- **COP seems too high or low.** Check W versus kW, Wh versus kWh, supply and return sensor placement, and which feeds include pumps or backup heating. A heat meter on one branch needs the matching electrical scope. Use the underlying readings and histories to investigate. The card does not compensate for meter lag or fill gaps in the source data.
- **Defrost or cooling changes the sign.** Keep cooling separate from heating totals. Confirm whether your thermal meter records heat taken back during defrost and set the defrost option accordingly. The flag documents what your inputs include. It does not subtract missing defrost energy.
