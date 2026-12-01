import { layerColors } from '../src/scene/tanks';

describe('tank water layer colours', () => {
  const ys = [0, 0.25, 0.5, 0.75, 1];
  const top: [number, number, number] = [1, 0.3, 0.1];
  const bottom: [number, number, number] = [0.2, 0.5, 1];

  it('writes_into_the_given_buffer_without_allocating', () => {
    const out = new Float32Array(ys.length * 3);
    const ret = layerColors(out, ys, 0, 1, top, bottom, 0.5, 0.2);
    expect(ret).toBe(out);
  });

  it('bottom_is_bottom_colour_and_top_is_top_colour', () => {
    const out = layerColors(new Float32Array(ys.length * 3), ys, 0, 1, top, bottom, 0.5, 0.2);
    expect(Array.from(out.slice(0, 3))).toEqual(bottom.map((v) => expect.closeTo(v, 5)));
    expect(Array.from(out.slice(12, 15))).toEqual(top.map((v) => expect.closeTo(v, 5)));
  });

  it('thermocline_moves_the_blend', () => {
    const low = layerColors(new Float32Array(15), ys, 0, 1, top, bottom, 0.2, 0.2);
    const high = layerColors(new Float32Array(15), ys, 0, 1, top, bottom, 0.8, 0.2);
    // the middle vertex (y = 0.5) is hot when the layer is low, cold when it is high
    expect(low[6]).toBeCloseTo(top[0], 5);
    expect(high[6]).toBeCloseTo(bottom[0], 5);
  });
});
