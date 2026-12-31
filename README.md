# Heat Pump / Boiler Room 3D Card

**English** | [Ελληνικά](./README.el.md)

A Home Assistant dashboard card that shows a heating installation as an interactive 3D cutaway, animated from your sensors. It draws buffered, direct-to-emitter, heating-only and hydraulically separated plants, with a split or monobloc heat pump, a gas, oil, pellet or electric boiler, or a parallel hybrid. The scene includes the outdoor and indoor units, hot-water cylinder, buffer tank or low-loss header, valves, pumps, and zones with underfloor heating, radiators or fan coils. Engineer view shows the readings and rules behind the animation, and **Show 2D** opens an animated drawing of the same plant.

<img width="1790" height="738" alt="image" src="https://github.com/user-attachments/assets/2758efd1-7fce-412a-88de-f5c8be6b36b9" />

**Show 2D** draws the same plant flat, with its main devices, pipes and rooms:

<img width="1280" alt="The animated 2D view of a buffered heat pump plant" src="https://raw.githubusercontent.com/gekoul/heat-pump-3d-card/main/docs/images/2d-view.png" />


## Install through Home Assistant Marketplace or HACS

<!-- HACS-IGNORE-START -->
[![Add custom repository](https://img.shields.io/badge/Add%20custom%20repository-Home%20Assistant-03A9F4?logo=homeassistant)](https://my.home-assistant.io/redirect/hacs_repository/?owner=gekoul&repository=heat-pump-3d-card&category=plugin)
[![Install card](https://img.shields.io/badge/Install%20card-Home%20Assistant-238636?logo=homeassistant)](https://my.home-assistant.io/redirect/hacs_repository/?owner=gekoul&repository=heat-pump-3d-card&category=plugin)

1. Select **Add custom repository**, open the link in your Home Assistant instance, and confirm the addition if prompted. If you already added the repository, start with **Install card**.
2. On the repository page, select **Install** in Marketplace or **Download** in HACS and confirm. The store registers the dashboard resource.
3. Reload the dashboard in your browser. Edit the dashboard, select **Add card → Heat Pump 3D Card**, and map your sensors.

You can also add `https://github.com/gekoul/heat-pump-3d-card` through **Add from link** in Marketplace or **Custom repositories** in HACS. Select **Dashboard** if asked for the category.
<!-- HACS-IGNORE-END -->

[Read the setup and COP monitoring guide](./docs/cop-monitoring.md) for sensor mapping, energy counters, and troubleshooting.

## Example card configuration

```yaml
type: custom:heat-pump-3d-card
template: buffered
unit:
  kind: split
secondary_pump: true
mixing_valve: true
zones:
  - name: Ground floor
    type: underfloor
    circuit: mixed
    valve: binary_sensor.ground_floor_valve
entities:
  power: sensor.heat_pump_power
  duty: sensor.heat_pump_mode
  flow_temp: sensor.heat_pump_flow_temperature
  return_temp: sensor.heat_pump_return_temperature
  dhw_top: sensor.hot_water_temperature
  buffer_top: sensor.buffer_temperature
  secondary_pump_power: sensor.heating_circulator_power
rules:
  diverter:
    entity: duty
    dhw_when:
      - DHW
```

Set `dhw_when` to the state your mode sensor reports during a hot-water charge.

## Plant layouts

The 3D scene draws four layouts. Each works with a split or a monobloc heat pump, and the separated layout can also take a boiler or a parallel hybrid source:

| Setting | Drawn in 3D |
| --- | --- |
| `template: buffered` | Heat pump, hot-water cylinder, buffer, secondary pump and optional mixing valve, with mixed and direct circuits. |
| `template: direct` | Heat pump feeding all zones on one primary manifold. No buffer, mixing valve or secondary pump. |
| `template: heating_only` | Space heating only: heat pump, buffer, secondary pump and optional mixing valve, with mixed and direct circuits. No hot-water cylinder or diverter. |
| `template: separated` | Separate source and distribution loops joined by a four-port, two-pipe or three-pipe buffer or a low-loss header (`separator`). The distribution side matches the Buffered layout. See [Hydraulically separated systems](#hydraulically-separated-systems). |
| `source: boiler` | Separated layout only. A boiler replaces the heat pump: wall-hung for gas and electric, floor-standing for oil and pellet (see [Boiler fuels](#boiler-fuels)). An optional cylinder sits on the boiler's diverter. |
| `source: hybrid` | Separated layout only. The heat pump and the boiler both feed the separator. The cylinder stays on the heat-pump diverter. |
| `unit.kind: split` | Outdoor unit, refrigerant pipes and an indoor hydro unit. The default. |
| `unit.kind: monobloc` | Outdoor unit with water pipes running indoors, and a small wall controller with the display. No refrigerant pipes and no hydro unit. |

The Direct layout can add a hot-water cylinder fed by a diverter valve (`dhw.enabled: true`) and an inline volumiser on the shared return (`inline_volumiser: true`). Without the cylinder there is no diverter and flow goes straight to the manifold. Zone `circuit` values are ignored in the Direct layout. `template: separated` is drawn in 3D too, with a heat-pump, boiler or parallel hybrid source (see below).

## Zones and circuits

Each entry under `zones` is one room tile, up to 8. Every zone takes these keys:

| Key | Values | Meaning |
| --- | --- | --- |
| `name` | text | Label under the tile. |
| `type` | `underfloor`, `radiator`, `fan_coil` | The emitter drawn on the tile. Default `underfloor`. |
| `circuit` | `mixed`, `direct` | `mixed` runs through the mixing valve and secondary pump. `direct` runs from the buffer on its own pump. Underfloor defaults to `mixed`, radiators and fan coils to `direct`. |
| `control` | entity id | Tells the card when the zone calls for heat or cooling: a valve, switch or binary sensor that is on, a `climate` entity, or for fan coils a `fan` entity. |
| `valve` | entity id | Optional. A fan coil's water valve, when it is separate from the fan. |
| `temperature` | entity id | Optional. Room temperature shown on the tile. |

In the buffered layout, the unmixed circuit draws from the buffer through its own pump. Its YAML key is `circuits.direct`:

```yaml
circuits:
  direct:
    pump: sensor.direct_pump_power   # power sensor or on/off entity
    running_above: 20                # watts that count as running (default 20)
    flow_temp: sensor.direct_flow_temperature   # optional
```

The card draws only the circuits your zones use. A house with only radiators shows no mixing valve or mixed manifold.

A full example with underfloor, a radiator and a fan coil:

```yaml
zones:
  - name: Ground floor
    type: underfloor
    control: binary_sensor.ground_floor_valve
    temperature: sensor.ground_floor_temperature
  - name: Kitchen
    type: radiator
    control: climate.kitchen_radiator
  - name: Lounge
    type: fan_coil
    control: climate.lounge_fan_coil
    valve: switch.lounge_fan_coil_valve
circuits:
  direct:
    pump: sensor.direct_pump_power
```

Configs from v0.1 that use `emitters.underfloor` with `entities.zones` still work. The card turns them into zones.

## Quick setup

When you add the card, the editor opens **Quick setup**:

1. **Pick your heat pump device.** The card recognises MELCloud (Mitsubishi Ecodan), NIBE (local and myUplink), HeishaMon (Panasonic Aquarea), EMS-ESP (Bosch, Buderus, Nefit) and ESPAltherma (Daikin Altherma). For anything else, it guesses from entity names and units.
2. **Pick the picture that looks like your system**: buffer tank and hot water, straight to radiators or floor, heating only, or a separator or low-loss header.
3. **Say how many heating zones** you have.
4. **Check what the card found.** Sensors it guessed are marked; change or clear any of them, then **Apply**.

**Fill empty fields only** keeps sensors you already mapped. **Replace all** starts again. Run it again any time with **Run quick setup** at the top of the editor.

The **Check** tab lists every mapped sensor and says whether it is working, offline or reporting the wrong unit. When something needs attention, the card shows a small banner. Headline numbers (heat, COP, electricity) appear only when you have the sensors for them.

## Start with one reading

New cards open in **Simple status**. Map the operating mode or supply water temperature to start. Add return temperature, hot-water temperature, power and COP when those readings are available. Switch to **Plant layout** in the editor for the 3D view (buffered, direct to emitters, heating only or hydraulically separated, split or monobloc; a separated plant can also have a boiler or a parallel hybrid source). Existing cards keep their 3D view unless you change the display setting.

## Direct to emitters

In the editor choose **Display → Plant layout**, then **Heat pump → Direct to emitters**. The card draws it in 3D, for a split or a monobloc heat pump. All zones share the primary circuit. Map **Primary pump** if its status is available. The card can infer circulation from the compressor signal when a pump reading is absent.

In **Tanks**, add an inline volumiser only if it is installed on the shared return. Enable the cylinder option for a hot-water branch fed by a diverter valve. When valve position or duty cannot identify the active branch, the card shows it as unknown. If the 3D renderer fails, the card falls back to the 2D drawing of the same plant.

```yaml
type: custom:heat-pump-3d-card
view: plant
template: direct
unit:
  kind: monobloc
inline_volumiser: false
dhw:
  enabled: false
entities:
  flow_temp: sensor.heat_pump_supply
  primary_pump: binary_sensor.heat_pump_circulation
zones:
  - name: Living room
    type: radiator
    control: climate.living_room
```

## Hydraulically separated systems

Choose **Plant layout → Hydraulically separated** to show separate source and distribution loops. With a heat-pump source (the default) the plant is drawn in 3D: the heat pump (split or monobloc) feeds the separator's source side, through the diverter and cylinder when hot water is enabled, and the distribution leaves its other side to the secondary pump, the optional mixing valve and the zone manifolds, as in the Buffered layout. Boiler and parallel hybrid sources are drawn in 3D as well (see below). **Show 2D** switches to the 2D drawing. In **Tanks**, pick the separator that matches your actual connections and enable a diverter-fed cylinder if installed. Tank probes are optional on each buffer layout.

| Tank setting | Connections shown |
| --- | --- |
| Four-port buffer (`separator: buffer`) | The source and distribution each have their own tank supply and return ports. |
| Two-pipe buffer (`separator: buffer_2`) | The source and distribution share both a supply tee and a return tee. |
| Three-pipe buffer (`separator: buffer_3`) | The supply is shared at a tee. The source and distribution returns connect separately to the lower tank. |
| Low-loss header (`separator: header`) | Source and distribution connections are on separate sides of the header. Tank temperatures are omitted. |

In 3D the two-pipe buffer's tees sit beside its distribution tappings, where the source supply and return join the distribution pipes; the three-pipe buffer shares the supply tee and takes the source return on its own lower tapping. Source pipes animate with the source (primary) pump and stop while the diverter charges the cylinder; distribution pipes animate with the distribution pumps, whether or not the heat pump runs.

The diagram shows connections. Pump status can indicate activity on each side, while actual flow direction and heat transfer through the tank remain unspecified. See [Caleffi’s buffer tank piping diagrams](https://www.caleffi.com/en-us/blog/design-details-air-water-heat-pump) for visual references.

Map the source pump in **Heat pump** and the distribution pump in **Circuits**. The mixed circuit accepts a running signal or power sensor. Configure **Unmixed circuit** for a separate pump feeding that branch. The card can show distribution circulation while the heat pump is idle or charges the cylinder. Pump telemetry is used to infer circulation. It does not identify internal flow direction through the separator.

```yaml
type: custom:heat-pump-3d-card
view: plant
template: separated
separator: buffer
dhw:
  enabled: true
entities:
  duty: sensor.heat_pump_mode
  primary_pump: binary_sensor.heat_pump_circulation
  secondary_pump_running: binary_sensor.distribution_pump
  buffer_top: sensor.buffer_top
  buffer_bottom: sensor.buffer_bottom
zones:
  - name: Ground floor
    type: underfloor
    control: climate.ground_floor
```

## Boiler and parallel hybrid

Choose **Plant layout → Hydraulically separated**, then choose **Boiler** or **Parallel hybrid** under **Heat source**. Both are drawn in 3D, and **Show 2D** opens the same plant in 2D.

- **Boiler:** a wall-hung boiler hangs where the heat pump's hydro unit would be (there is no outdoor unit, hydro unit or wall controller) and feeds the separator's source side. With hot water enabled, the boiler diverter on its flow sends the water to the cylinder or the separator, like the heat pump's diverter.
- **Parallel hybrid:** the heat pump (split or monobloc) is drawn as on a heat-pump source and the boiler hangs on the back wall between the expansion vessel and the cylinder. The heat pump's heating branch and the boiler's flow join behind the separator and enter its source side together. The boiler's return leaves the return junction. Both heat sources can be active at once, and the optional hot-water cylinder stays on the heat-pump diverter branch.

Boiler pipes animate while the boiler circulator runs, or while the boiler runs when no circulator signal is mapped. Heat-pump pipes follow the heat pump as on a heat-pump source, and the distribution side follows its own pumps. The boiler's display shows its supply temperature and burner state, and its status light is lit while it runs. On a boiler source the **Flow** and **Return** labels show the boiler's supply and return. A hybrid adds one **Boiler** label by the boiler's pipe connections with its supply and return, for the sensors that are mapped (hidden on narrow cards). Systems that pipe the boiler and heat pump in series or use the boiler for hybrid hot-water production need a different layout.

Map a boiler running signal and an optional boiler circulator signal. Boiler supply, return, fuel energy (Wh or kWh) and electric power are optional. If the boiler is electric, map its electrical power and leave the fuel counter blank. The card reports these inputs separately. It exposes no equipment control actions.

### Boiler fuels

Under **Heat source**, a boiler or hybrid also asks for the **Boiler fuel**: gas (the default), oil, pellet or electric. On the Buffered layout, choosing **Boiler** or **Parallel hybrid** switches the card to Separated with a four-port buffer, keeping your zones, sensors and cylinder.

- **Gas** and **electric** boilers hang on the wall. While the burner is on, the boiler's display shows a blue flame (gas) or a lightning bolt (electric).
- **Oil** and **pellet** boilers stand on the floor with a flue. A flame burns in the sight window while the burner is on: small and calm at low modulation, full at 100 %. It grows on ignition and fades when the burner stops. A pellet boiler adds a hopper whose window shows the pellet level.
- The burner counts as on while the boiler runs, or while its circulator runs when no running signal is mapped. With reduced motion the flame is still; when it is out, the card stops drawing frames.

Optional readings, each shown as a label by the boiler and in **Engineer view** only when mapped and meaningful for the fuel: **Burner modulation** (%), **Flue gas** temperature, **Burner status** text, **Pellet hopper** level (%, pellet only) and **Oil tank** level (oil only).

**Fuel use and cost:** under **Efficiency**, each period can take the boiler's fuel counter (**Boiler fuel used**): gas in m³ or kWh, oil in litres, pellets in kg, electric in kWh. With a **Boiler fuel price** (per unit of that counter) and a currency, **Energy & Cost** shows the amount and its cost, e.g. *Pellets 12 kg · €4.56*. A counter in another unit shows as unavailable instead of a wrong cost. A boiler-only plant shows this section with its fuel rows alone.

```yaml
type: custom:heat-pump-3d-card
template: separated
separator: buffer
source: boiler
boiler:
  fuel: pellet
  price: 0.38
  currency: EUR
entities:
  boiler_running: binary_sensor.boiler_burner
  boiler_modulation: sensor.boiler_modulation
  boiler_flue_temp: sensor.boiler_flue_temperature
  pellet_level: sensor.boiler_pellet_level
efficiency:
  periods:
    day:
      fuel: sensor.boiler_pellets_today
```

For hybrid heat-pump COP, enable **COP meters cover the heat pump alone** under **Efficiency** after confirming the heat and electricity readings exclude the boiler and its output. A shared heat meter downstream of both sources cannot isolate heat-pump COP while both sources contribute.

[Examples of parallel heat sources and separated systems](https://www.caleffi.com/en-us/blog/design-details-air-water-heat-pump)

## Everyday and installer views

Select **Show 2D** on a 3D card for a drawing of the whole plant that moves with your sensors: water runs only through the active pipes, and fans, pumps and flames follow the equipment. Tap a device or a room to open its sensor's history. The drawing rearranges itself for tablets and phones and follows your light or dark theme. **Details as text** below it lists the active route, pumps and rooms. In **Engineer view** the readings and rules appear under the drawing.

Use **Show 3D** to return, or **Reset view** to reset the 3D camera after orbiting. The card switches to the 2D drawing if the 3D renderer fails. **Retry 3D** is available from the fallback. The 3D scene respects the browser's reduced-motion preference and uses static flow highlights in that mode; the 2D drawing stands still and keeps the active pipes coloured.

Open **Equipment details** to inspect mapped readings and open their native Home Assistant entity dialogs. Add a **Target supply temperature** sensor in the **Heat pump** tab to see the target alongside actual supply and return readings.

## Move the picture and save the view

- **Turn:** drag with one finger or the left mouse button.
- **Zoom:** pinch, or use the mouse wheel.
- **Move:** drag with two fingers or the right mouse button. Drag down to lower the model, away from the headline numbers.

Select **Save view** (a pin on narrower cards) to keep the view on this device. The card then opens there, also after a refresh, and **Reset view** returns there. While the saved view is showing, the pin is filled and the same button forgets it. Each device, dashboard page and plant layout keeps its own view.

To give everyone the same starting view, open the visual editor on a device with a saved view and select **Use the view saved on this device** under **Default 3D view**. You can also write it in YAML. A view saved on a device wins on that device.

```yaml
camera:
  y: 1        # model lower in the picture
  zoom: 1.2   # a little closer
```

| Key | Range (default) | Meaning |
| --- | --- | --- |
| `turn` | -180 to 180 (0) | Degrees around the house |
| `tilt` | -90 to 90 (0) | Degrees; positive looks from higher up. Stops before straight above and floor level |
| `zoom` | 0.5 to 4 (1) | 2 is twice as close; the camera stops before it enters the model |
| `x` | -4 to 4 (0) | Metres; positive moves the model left |
| `y` | -3 to 3 (0) | Metres; positive moves the model down |
| `z` | -3 to 3 (0) | Metres; positive moves the model away from you |

## Overview and history

New cards include **Overview**. On an existing card, enable **Show Overview and 24-hour history** in the visual editor or set `overview: true` in YAML. The panel reuses your configured mode, supply and return water, outdoor temperature, electrical input, and hot-water cylinder entities. Map a daily electricity counter under **Efficiency** to see electricity today, even without a heat meter.

Open **Last 24 hours** to load recorded sensor readings and operating-mode changes from Home Assistant. The charts share a time range and each numeric chart has its own scale. Select **Refresh history** to fetch a new 24-hour window. Entities excluded from Recorder may have no history. Recorded unavailable readings appear as gaps. An old **Last reported** timestamp shows when Home Assistant last received a reading. Some integrations report only when the value changes.

[Home Assistant History](https://www.home-assistant.io/integrations/history/)

With Overview enabled, **Runtime diagnostics** appears under **Last 24 hours** when you map any of the **Compressor running**, **Defrost active**, or **Auxiliary heat active** signals. Use entities that explicitly report on/off (also accepted as true/false or 1/0). Expand a signal for the timestamps of recorded off-to-on transitions. A signal already on at the start of the window contributes to active time without adding a start. Missing and unavailable intervals are shown as unknown. Recorder exclusions or unreported outages can limit what the card knows.

## Language

The card speaks English and Greek and follows your Home Assistant language: with Greek selected in your profile it shows in Greek, otherwise in English. Numbers follow the language (Greek uses a decimal comma).

For a quick switch, select the language button next to **Reset view**, **Show 2D** and **Engineer view** (in the header on the simple status view). It shows the other language's code (**ΕΛ** or **EN**) and remembers the choice in this browser.

To fix the language for everyone, choose it under **Language** in the visual editor or set it in YAML. The language button is then hidden.

| Key | Values | Meaning |
| --- | --- | --- |
| `temperature_unit` | `C` (default), `F` | Display temperatures in Celsius or Fahrenheit. Set **Temperature unit** in the editor or use `temperature_unit: F` in YAML. Alert thresholds remain in °C. |
| `language` | `auto` (default), `en`, `el` | `auto` follows Home Assistant and the card's language button; `en` or `el` always uses that language |

Entity names, zone names and units are shown as you configured them. Floor-stat tiles with common English names (such as *Electricity today*, *Space COP today* or *Runtime today*) are shown in the card's language; any other tile name stays as you wrote it.

## Editor field help

Select **?** next to an entity field for an explanation of what it measures and which Home Assistant reading to choose. For example, **Return water temperature** is the water coming back into the heat pump. **Supply water temperature** is the water leaving it.

## COP and sensor setup

See the [COP monitoring guide](docs/cop-monitoring.md) for what to map in Home Assistant and which meters support live or period COP.

### Energy and cost

Select an electricity counter for a period in the **Efficiency** editor tab. The **Energy & Cost** section can show electricity usage with that one entity. Add a matching thermal counter to show heat delivered and COP.

For cost, map an existing period cost sensor with a currency code such as `EUR` as its unit. Alternatively, enter a flat price per kWh and currency code. The card multiplies that price by the period's electricity usage and labels the result **Estimated cost**. A configured cost sensor takes precedence for its period, including when that sensor is unavailable. Use a cost sensor for variable tariffs or grid-only allocation. The flat-rate calculation applies the same price to all recorded electricity.

```yaml
efficiency:
  flat_rate:
    price: 0.274
    currency: EUR
  periods:
    day:
      electricity: sensor.heat_pump_electricity_today
    month:
      electricity: sensor.heat_pump_electricity_this_month
      heat: sensor.heat_pump_heat_this_month
      cost: sensor.heat_pump_cost_this_month
```

## At a glance

- **Status sentence:** the top of the card says in plain words what the system is doing, such as *Heating the house · 4.1× more heat than the electricity it uses*. Narrow cards show a shorter form.
- **What does this mean?** Select the small **i** next to COP, ΔT, defrost or the buffer reading for a one-line explanation.
- **Alerts:** the card warns when a supply, return or power reading stops updating while the heat pump or boiler runs, when the backup heater is on, during defrost, and when supply and return stay too close after the compressor has run for 10 minutes. Change or switch them off under **Alerts** in the editor's **Check** tab. Alerts use live readings only.
- **Boiler-only plants:** a boiler source shows boiler supply, return and on/off tiles, and the camera frames the house without an outdoor unit.
- **Savings vs a boiler:** under **Efficiency → Compare with a boiler**, choose gas, oil or pellet, the fuel price (gas per kWh, oil per litre, pellets per kg; 1 L ≈ 10 kWh, 1 kg ≈ 4.8 kWh) and the boiler efficiency (0.9 by default, 0.85 for pellet). Each period with heat and cost then shows what you saved, or what it cost more, against that boiler. It is marked *(estimated)* when the cost comes from a flat rate. On a parallel hybrid it needs **COP meters cover the heat pump alone**.

```yaml
efficiency:
  compare:
    fuel: gas
    price: 0.11
    efficiency: 0.9
alerts:
  stale_minutes: 60
  low_dt: 2
```

## Beta versions

Larger changes may first ship as betas: GitHub pre-releases named like `v1.0.0-beta.1`. HACS installs the latest stable release unless you ask for another. To try a beta, open the card in HACS, select **Download** (or **Redownload**), and pick the beta under **Need a different version?**. The stable release follows when the beta has settled.

## License

MIT. The 3D models are original. See [ASSETS.md](ASSETS.md) for asset provenance.
