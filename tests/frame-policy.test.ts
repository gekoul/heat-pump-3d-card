import { needsFrame } from '../src/scene/frame-policy';

const IDLE = { anyFlow: false, fanSpeed: 0, controlsMoving: false, dirty: false, fansSpinning: false, flameAnimating: false };

describe('frame policy', () => {
  it('idle_scene_renders_nothing', () => {
    expect(needsFrame(IDLE)).toBe(false);
  });

  it('each_trigger_renders', () => {
    expect(needsFrame({ ...IDLE, anyFlow: true })).toBe(true);
    expect(needsFrame({ ...IDLE, controlsMoving: true })).toBe(true);
    expect(needsFrame({ ...IDLE, dirty: true })).toBe(true);
    expect(needsFrame({ ...IDLE, fanSpeed: 12 })).toBe(true);
  });

  it('fan_spinning_down_still_renders', () => {
    expect(needsFrame({ ...IDLE, fanSpeed: 0.3 })).toBe(true);
    expect(needsFrame({ ...IDLE, fanSpeed: 0.005 })).toBe(false); // effectively stopped
  });

  it('flame_keeps_rendering', () => {
    expect(needsFrame({ ...IDLE, flameAnimating: true })).toBe(true);
  });

  it('fans_keep_rendering', () => {
    expect(needsFrame({ ...IDLE, fansSpinning: true })).toBe(true);
  });
});
