import { makeChip, setChipValue } from '../src/ui/chip';
import { readOnOff } from '../src/state/read';
import '../src/ui/hud';
import type { PlantState } from '../src/state/derive';
import type { HomeAssistant } from '../src/types';

const hass = (state: string): HomeAssistant => ({ states: { 'x.y': { entity_id: 'x.y', state, attributes: {} } } });

describe('review minors', () => {
  it('zone_name_is_text_not_html', () => {
    const { root } = makeChip(document, '<img src=x onerror=alert(1)> Kids', 'zone');
    expect(root.querySelector('img')).toBeNull();
    expect(root.textContent).toContain('<img src=x onerror=alert(1)> Kids');
  });

  it('climate_heat_mode_is_not_valve_open', () => {
    expect(readOnOff(hass('heat'), 'x.y')).toBeNull();      // an HVAC mode is not a valve position
    expect(readOnOff(hass('heating'), 'x.y')).toBeNull();
    expect(readOnOff(hass('open'), 'x.y')).toBe(true);
    expect(readOnOff(hass('closed'), 'x.y')).toBe(false);
    expect(readOnOff(hass('on'), 'x.y')).toBe(true);
    expect(readOnOff(hass('35'), 'x.y')).toBe(true);
  });

  it('null_heat_hides_unit', async () => {
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: PlantState; updateComplete: Promise<unknown> };
    hud.state = {
      mode: 'idle', compressor: false, primaryFlow: false, diverter: null, secondaryFlow: false, directFlow: null, zones: [], stats: [],
      temps: { outdoor: null, flow: null, ret: null, dhwTop: null, dhwBottom: null, bufTop: null, bufBottom: null, direct: null },
      kpi: { heatKw: null, cop: null, powerKw: null }, reasons: {},
    };
    document.body.appendChild(hud);
    await hud.updateComplete;
    expect(hud.shadowRoot!.textContent).not.toContain('—kW');
    hud.remove();
  });

  it('no_data_chip_greys_out', () => {
    const chip = makeChip(document, 'Hot water', 'hot');
    setChipValue(chip, null, 'no data');
    expect(chip.root.classList.contains('off')).toBe(true);
    expect(chip.value.textContent).toBe('no data');
    setChipValue(chip, 46.2, '46.2 °C');
    expect(chip.root.classList.contains('off')).toBe(false);
  });
});

import { requireNode } from '../src/scene/assets';
import { Group, Object3D } from 'three';

describe('model node lookup', () => {
  it('missing_node_names_file_and_node', () => {
    const g = new Group(); const c = new Object3D(); c.name = 'impeller'; g.add(c);
    expect(requireNode(g, 'impeller', 'circulator')).toBe(c);
    expect(() => requireNode(g, 'display', 'hydro_split')).toThrow('hydro_split.glb is missing node "display"');
  });
});
