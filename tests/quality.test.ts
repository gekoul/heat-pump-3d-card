import { QualityGovernor, QUALITY_LEVELS } from '../src/scene/quality';

/** Feed `seconds` worth of frames of `ms` each; returns every level change. */
function run(g: QualityGovernor, ms: number, seconds: number) {
  const changes = [];
  for (let t = 0; t < seconds * 1000; t += ms) {
    const c = g.sample(ms);
    if (c) changes.push(c);
  }
  return changes;
}

describe('quality governor', () => {
  it('steps_down_when_slow', () => {
    const g = new QualityGovernor(QUALITY_LEVELS(2));
    const changes = run(g, 50, 2.5);             // 20 fps for 2.5 s
    expect(changes.length).toBe(1);
    expect(g.index).toBe(1);
  });

  it('steps_up_when_fast_for_long', () => {
    const g = new QualityGovernor(QUALITY_LEVELS(2));
    run(g, 50, 2.5);                              // down once
    expect(g.index).toBe(1);
    run(g, 10, 9);                                // fast, but not long enough
    expect(g.index).toBe(1);
    run(g, 10, 2);                                // > 10 s fast in total
    expect(g.index).toBe(0);
  });

  it('no_flapping', () => {
    const g = new QualityGovernor(QUALITY_LEVELS(2));
    run(g, 50, 2.5);                              // step down at ~2 s
    const changes = run(g, 50, 5);                // still slow, but within 10 s of the last change
    expect(changes.length).toBe(0);
  });

  it('bottom_level_is_floor', () => {
    const g = new QualityGovernor(QUALITY_LEVELS(2));
    for (let i = 0; i < 10; i++) run(g, 60, 11);
    expect(g.index).toBe(QUALITY_LEVELS(2).length - 1);
    expect(g.level).toEqual({ pixelRatio: 1, bloom: false, shadows: false });
  });
});
