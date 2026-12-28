import { describe, expect, it } from 'vitest';
import { sampleMeadow } from './stylizedMaterials';

describe('meadow texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    for (let i = 0; i < 64; i++) {
      const u = i / 64, v = ((i * 23) % 64) / 64;
      const source = sampleMeadow(u, v);
      for (const [x, y] of [[u - 1, v], [u, v + 1], [u + 1, v - 1]]) {
        sampleMeadow(x, y).forEach((value, k) => expect(value).toBeCloseTo(source[k], 8));
      }
    }
  });

  it('keeps visible patch contrast without clipping most of the green channel', () => {
    const samples = Array.from({ length: 1024 }, (_, i) => sampleMeadow((i % 32) / 32, (i >> 5) / 32)[1]);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.18);
    expect(samples.filter(g => g >= 1).length).toBeLessThan(samples.length / 4);
  });
});
