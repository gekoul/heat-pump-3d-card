/** The subset of Home Assistant's frontend `hass` object this card reads. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown> & { unit_of_measurement?: string; friendly_name?: string };
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  entities?: Record<string, { device_id?: string | null; translation_key?: string | null }>;
  config?: { unit_system?: { temperature?: string } };
}
