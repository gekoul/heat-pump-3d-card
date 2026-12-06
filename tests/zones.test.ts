import { loopColor, LOOP_HOT, LOOP_COLD, LOOP_IDLE } from '../src/scene/zones';
import { radiatorColors, fanSpin, FAN_MAX_RAD_S } from '../src/scene/emitters';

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

describe('wall emitters', () => {
  it('radiator_hot_top_cold_bottom', () => {
    const ys = new Float32Array([0, 0.5]); const out = new Float32Array(6);
    radiatorColors(out, ys, 0, 0.5, true, false);
    expect([...out.slice(3, 6)]).toEqual(loopColor(0, true, false).map(Math.fround));   // top = inlet
    expect([...out.slice(0, 3)]).toEqual(loopColor(1, true, false).map(Math.fround));   // bottom = outlet
  });
  it('radiator_idle_uniform', () => {
    const out = new Float32Array(6); radiatorColors(out, new Float32Array([0, 1]), 0, 1, false, false);
    expect([...out.slice(0, 3)]).toEqual([...out.slice(3, 6)]);
  });
  it('fan_spin_follows_level', () => {
    expect(fanSpin(null, 0.1)).toBe(0); expect(fanSpin(0, 0.1)).toBe(0);
    expect(fanSpin(1, 0.1)).toBeCloseTo(FAN_MAX_RAD_S * 0.1); expect(fanSpin(0.5, 0.1)).toBeCloseTo(FAN_MAX_RAD_S * 0.05);
  });
});
