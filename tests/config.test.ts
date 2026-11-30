import { validateConfig } from '../src/config';

describe('validateConfig', () => {
  it('missing_template_throws', () => {
    expect(() => validateConfig({ entities: {} })).toThrow(/template/);
  });

  it('unknown_template_throws', () => {
    expect(() => validateConfig({ template: 'geothermal', entities: {} })).toThrow(
      /buffered.*direct.*heating_only/,
    );
  });

  it('defaults_applied', () => {
    const c = validateConfig({ template: 'buffered', entities: {} });
    expect(c.dhw.litres).toBe(300);
    expect(c.buffer.litres).toBe(500);
    expect(c.rules.compressor_on.above).toBe(300);
    expect(c.rules.secondary_running.above).toBe(20);
  });

  it('zones_count_must_match', () => {
    expect(() =>
      validateConfig({
        template: 'buffered',
        emitters: { underfloor: ['Attic', 'Bedrooms'] },
        entities: { zones: ['binary_sensor.a'] },
      }),
    ).toThrow(/2.*1|1.*2/);
  });

  it('underfloor_max_8', () => {
    const names = Array.from({ length: 9 }, (_, i) => `Z${i}`);
    expect(() =>
      validateConfig({
        template: 'buffered',
        emitters: { underfloor: names },
        entities: { zones: names.map((n) => `binary_sensor.${n}`) },
      }),
    ).toThrow(/8/);
  });

  it('flow_rate_is_optional', () => {
    const c = validateConfig({ template: 'buffered', entities: {}, rules: { flow_rate_lpm: 36 } });
    expect(c.rules.flow_rate_lpm).toBe(36);
    expect(validateConfig({ template: 'direct', entities: {} }).rules.flow_rate_lpm).toBeUndefined();
  });
});
