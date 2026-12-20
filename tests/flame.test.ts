import { easeFlame, FLAME_STOPPED, flameMaterial, flameStep, flameTarget } from '../src/scene/flame';

describe('burner flame', () => {
  it('flame_target_needs_a_burner', () => {
    expect(flameTarget(undefined)).toBe(0);
    expect(flameTarget({ burnerOn: null, modulation: 80 })).toBe(0);
    expect(flameTarget({ burnerOn: false, modulation: 80 })).toBe(0);
  });
  it('flame_follows_modulation', () => {
    expect(flameTarget({ burnerOn: true, modulation: 30 })).toBeCloseTo(0.3);
    expect(flameTarget({ burnerOn: true, modulation: 10 })).toBeCloseTo(0.3);
    expect(flameTarget({ burnerOn: true, modulation: 100 })).toBe(1);
    expect(flameTarget({ burnerOn: true, modulation: null })).toBe(1);
  });
  it('flame_grows_faster_than_it_dies', () => {
    expect(easeFlame(0, 1, 0.1)).toBeGreaterThan(1 - easeFlame(1, 0, 0.1));
  });
  it('flame_settles', () => {
    let x = 1, steps = 0;
    while (x !== 0 && steps < 200) { x = easeFlame(x, 0, 0.05); steps++; }
    expect(x).toBe(0);
    expect(FLAME_STOPPED).toBe(0.01);
  });
  it('flame_material_per_fuel', () => {
    for (const fuel of ['oil', 'pellet'] as const) {
      const m = flameMaterial(fuel);
      expect(m.transparent).toBe(false);   // opaque dark glass when the burner is off
      expect(m.uniforms.uTime.value).toBe(0);
      expect(m.uniforms.uLevel.value).toBe(0);
      m.dispose();
    }
    expect(flameMaterial('oil').fragmentShader).not.toEqual(flameMaterial('pellet').fragmentShader);
  });
});

describe('flame frames', () => {
  it('flame_stops_rendering_once_faded', () => {
    // running → off: it dies down, the frame that puts it out is drawn, then no more frames
    let level = 1, frames = 0, last = true;
    for (let i = 0; i < 400 && last; i++) {
      const r = flameStep(level, 0, 1 / 60, true);
      level = r.level; last = r.animating; if (last) frames++;
    }
    expect(level).toBe(0);
    expect(last).toBe(false);
    expect(frames).toBeLessThan(400);
    expect(flameStep(0, 0, 1 / 60, true)).toEqual({ level: 0, animating: false });
  });
  it('a_burning_flame_keeps_animating', () => {
    expect(flameStep(1, 1, 1 / 60, true).animating).toBe(true);
    expect(flameStep(0, 0.5, 1 / 60, true).animating).toBe(true);
  });
  it('reduced_motion_shows_a_static_flame', () => {
    expect(flameStep(0, 0.8, 1 / 60, false)).toEqual({ level: 0.8, animating: false });
    expect(flameStep(0.8, 0, 1 / 60, false)).toEqual({ level: 0, animating: false });
  });
});
