/** The subset of Home Assistant's frontend `hass` object this card reads. */
export interface HassEntity {
  entity_id: string;
  state: string;
  last_reported?: string;
  attributes: Record<string, unknown> & { unit_of_measurement?: string; friendly_name?: string };
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  callWS?<T>(message: Record<string, unknown>): Promise<T>;
  entities?: Record<string, { device_id?: string | null; translation_key?: string | null; platform?: string | null }>;
  devices?: Record<string, { name?: string | null; name_by_user?: string | null; manufacturer?: string | null; model?: string | null }>;
  config?: { unit_system?: { temperature?: string } };
  /** Home Assistant's UI language, e.g. 'en' or 'el'. */
  language?: string;
  locale?: { language?: string };
}
