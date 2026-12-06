# Heat Pump 3D Card

A Home Assistant dashboard card that shows a heat-pump installation as an interactive 3D cutaway. The buffered split-system layout shows the outdoor and indoor units, hot-water cylinder, buffer tank, valves, pumps and underfloor zones. Engineer view shows the readings and rules behind the animation.

## Install through HACS or Home Assistant Marketplace

[![Open Heat Pump 3D Card in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=gekoul&repository=heat-pump-3d-card&category=plugin)
[![Open Heat Pump 3D Card in Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gekoul&repository=heat-pump-3d-card&category=plugin)

1. Open the link for your store and select **Open link**. Confirm adding the custom repository if prompted.
2. Select **Download** in HACS or **Install** in Marketplace and confirm. The store downloads and registers the dashboard resource.
3. Reload the dashboard in your browser. Edit the dashboard, select **Add card → Heat Pump 3D Card**, and map your sensors in the editor. You can also use the example YAML below.

You can also add the repository from your store's **Custom repositories** menu. Use `https://github.com/gekoul/heat-pump-3d-card` as the repository URL and **Dashboard** as the category. Then open **Heat Pump 3D Card** in the store to install it.

## Example card configuration

```yaml
type: custom:heat-pump-3d-card
template: buffered
unit:
  kind: split
secondary_pump: true
mixing_valve: true
emitters:
  underfloor:
    - Ground floor
entities:
  power: sensor.heat_pump_power
  duty: sensor.heat_pump_mode
  flow_temp: sensor.heat_pump_flow_temperature
  return_temp: sensor.heat_pump_return_temperature
  dhw_top: sensor.hot_water_temperature
  buffer_top: sensor.buffer_temperature
  secondary_pump_power: sensor.heating_circulator_power
  zones:
    - binary_sensor.ground_floor_valve
rules:
  diverter:
    entity: duty
    dhw_when:
      - DHW
```

Set `dhw_when` to the state your mode sensor reports during a hot-water charge. The order of `entities.zones` matches the order of `emitters.underfloor`. This release supports the buffered split-system layout shown above.

## License

MIT. The 3D models are original. See [ASSETS.md](ASSETS.md) for asset provenance.
