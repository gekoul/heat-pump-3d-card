import { loopColor, LOOP_HOT, LOOP_COLD, LOOP_IDLE } from '../src/scene/zones';

const close = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

describe('underfloor loop colour', () => {
  it('zone_loop_gradient_hot_at_inlet_cold_at_outlet', () => {
    expect(close(loopColor(0, true), LOOP_HOT)).toBe(true);
    expect(close(loopColor(1, true), LOOP_COLD)).toBe(true);
  });

  it('zone_loop_gradient_blends_gradually', () => {
    const mid = loopColor(0.5, true);
    for (let i = 0; i < 3; i++) {
      expect(mid[i]).toBeCloseTo((LOOP_HOT[i] + LOOP_COLD[i]) / 2, 6);
    }
    // monotonic: red falls and blue rises along the loop
    const samples = [0, 0.25, 0.5, 0.75, 1].map((t) => loopColor(t, true));
    for (let k = 1; k < samples.length; k++) {
      expect(samples[k][0]).toBeLessThanOrEqual(samples[k - 1][0]);
      expect(samples[k][2]).toBeGreaterThanOrEqual(samples[k - 1][2]);
    }
  });

  it('zone_not_heating_is_uniform_idle', () => {
    expect(close(loopColor(0, false), LOOP_IDLE)).toBe(true);
    expect(close(loopColor(1, false), LOOP_IDLE)).toBe(true);
  });

  it('cooling_runs_cold_at_inlet_warming_towards_outlet', () => {
    const inlet = loopColor(0, true, true), outlet = loopColor(1, true, true);
    expect(close(inlet, LOOP_COLD)).toBe(true);
    expect(outlet[0]).toBeGreaterThan(inlet[0]);   // warmer (less blue-dominant) on the way out
    expect(outlet[0]).toBeLessThan(LOOP_HOT[0]);   // but never the heating red
  });

  it('clamps_out_of_range', () => {
    expect(close(loopColor(-0.2, true), LOOP_HOT)).toBe(true);
    expect(close(loopColor(1.3, true), LOOP_COLD)).toBe(true);
  });
});
