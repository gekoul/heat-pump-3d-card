import { render } from 'lit';
import { expect, it, vi } from 'vitest';
import { validateConfig } from '../src/config';
import type { HomeAssistant } from '../src/types';
import { fetchHistory, HISTORY_WINDOW, renderOverview } from '../src/ui/overview';

it('requests only mapped entities and breaks a numeric trace across unavailable states', async () => {
  const end = Date.parse('2026-01-02T00:00:00Z');
  const start = end - HISTORY_WINDOW;
  const id = 'sensor.supply';
  const history = {
    [id]: [
      { s: '35', lu: start / 1000 },
      { s: 'unavailable', lu: (start + HISTORY_WINDOW / 4) / 1000 },
      { s: '34', lu: (start + HISTORY_WINDOW / 2) / 1000 },
    ],
  };
  const callWS = vi.fn().mockResolvedValue(history);
  const hass: HomeAssistant = {
    callWS,
    states: { [id]: { entity_id: id, state: '34', attributes: { unit_of_measurement: '°C' } } },
  };
  const config = validateConfig({ type: 'custom:heat-pump-3d-card', view: 'status', entities: { flow_temp: id } });
  const data = await fetchHistory(hass, [id, id], end);
  expect(callWS).toHaveBeenCalledWith(expect.objectContaining({
    type: 'history/history_during_period',
    entity_ids: [id],
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
  }));
  const host = document.createElement('div');
  render(renderOverview(config, hass, data, end, false, vi.fn(), vi.fn()), host);
  expect(host.querySelector('path')?.getAttribute('d')).toMatch(/H120\.00M240\.00/);
});
