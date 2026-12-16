import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';

describe('M2 settings', () => {
  it('alerts_defaults', () => {
    expect(validateConfig({ template: 'direct' }).alerts)
      .toEqual({ enabled: true, stale_minutes: 60, low_dt: 2, backup_heater: true, defrost: true });
  });

  it('alerts_values_and_bounds', () => {
    const a = (alerts: unknown) => validateConfig({ template: 'direct', alerts }).alerts;
    expect(a({ enabled: false, stale_minutes: 30, low_dt: 3.5, backup_heater: false, defrost: false }))
      .toEqual({ enabled: false, stale_minutes: 30, low_dt: 3.5, backup_heater: false, defrost: false });
    expect(a({ stale_minutes: 2 }).stale_minutes).toBe(60);
    expect(a({ stale_minutes: 5000 }).stale_minutes).toBe(60);
    expect(a({ low_dt: 0 }).low_dt).toBe(2);
    expect(a({ low_dt: 'x' }).low_dt).toBe(2);
  });

  it('compare_parsed_only_with_price', () => {
    const c = (compare: unknown) => validateConfig({ template: 'direct', efficiency: { compare } }).efficiency.compare;
    expect(c(undefined)).toBeUndefined();
    expect(c({ fuel: 'gas' })).toBeUndefined();
    expect(c({ price: -1 })).toBeUndefined();
    expect(c({ price: 0.12 })).toEqual({ fuel: 'gas', price: 0.12, efficiency: 0.9 });
    expect(c({ fuel: 'oil', price: 1.1, efficiency: 0.85 })).toEqual({ fuel: 'oil', price: 1.1, efficiency: 0.85 });
    expect(c({ price: 0.12, efficiency: 2 })!.efficiency).toBe(0.9);
    expect(c({ fuel: 'coal', price: 0.12 })!.fuel).toBe('gas');
  });
});
