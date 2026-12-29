import { describe, expect, it } from 'vitest';
import { sampleMeadow, sampleSandPath, sampleStonePath } from './stylizedMaterials';

function assertSeamlessTiling(sample: (u: number, v: number) => [number, number, number, number]): void {
  for (let i = 0; i < 64; i++) {
    const u = i / 64;
    const v = ((i * 23) % 64) / 64;
    const source = sample(u, v);
    for (const value of source) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    for (const [x, y] of [[u - 1, v], [u, v + 1], [u + 1, v - 1]]) {
      sample(x, y).forEach((value, k) => expect(value).toBeCloseTo(source[k], 8));
    }
  }
}

function sampleGrid(sample: (u: number, v: number) => [number, number, number, number], n = 32) {
  return Array.from({ length: n * n }, (_, i) => sample((i % n) / n, Math.floor(i / n) / n));
}

describe('meadow texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    assertSeamlessTiling(sampleMeadow);
  });

  it('keeps visible patch contrast without clipping most of the green channel', () => {
    const samples = sampleGrid(sampleMeadow).map(p => p[1]);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.18);
    expect(samples.filter(g => g >= 1).length).toBeLessThan(samples.length / 4);
  });

  it('is deterministic with cool emerald bias, shaded leaf strokes, crisp tips, and sparse wildflowers', () => {
    expect(sampleMeadow(0.37, 0.61)).toEqual(sampleMeadow(0.37, 0.61));
    const samples = sampleGrid(sampleMeadow, 48);
    const mean = (k: number) => samples.reduce((acc, p) => acc + p[k], 0) / samples.length;
    const meanR = mean(0);
    const meanG = mean(1);
    const meanB = mean(2);
    // Rich cool emerald base keeps blue above red instead of washed-out yellow-green.
    expect(meanB).toBeGreaterThan(meanR + 0.14);
    expect(meanG).toBeGreaterThan(meanB + 0.20);
    // Deep blue-green shaded strokes + crisp sunlit tips span wide contrast.
    expect(samples.some(p => p[1] < 0.60 && p[2] > p[0] + 0.25)).toBe(true);
    expect(samples.some(p => p[1] > 0.85)).toBe(true);
    // Sparse tiny cream wildflowers (warm ivory shifted against green vertex tint).
    const flowerDots = samples.filter(p => p[0] > 0.85 && p[1] > 0.72);
    expect(flowerDots.length).toBeGreaterThan(0);
    expect(flowerDots.length).toBeLessThan(samples.length * 0.05);
  });
});

describe('sand path texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    assertSeamlessTiling(sampleSandPath);
  });

  it('is deterministic with balanced pebble and drift contrast', () => {
    expect(sampleSandPath(0.41, 0.27)).toEqual(sampleSandPath(0.41, 0.27));
    const samples = sampleGrid(sampleSandPath);
    const lumas = samples.map(p => p[1]);
    const heights = samples.map(p => p[3]);
    expect(Math.max(...lumas) - Math.min(...lumas)).toBeGreaterThan(0.14);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.20);
    expect(lumas.filter(g => g >= 1).length).toBeLessThan(samples.length / 10);
  });

  it('holds warm golden ochre tones with occasional darker flat pebble outlines', () => {
    const samples = sampleGrid(sampleSandPath, 48);
    const mean = (k: number) => samples.reduce((acc, p) => acc + p[k], 0) / samples.length;
    expect(mean(0)).toBeGreaterThan(mean(1) + 0.08);
    expect(mean(1)).toBeGreaterThan(mean(2) + 0.14);
    const outlines = samples.filter(p => p[1] < 0.68);
    expect(outlines.length).toBeGreaterThan(0);
    expect(outlines.length).toBeLessThan(samples.length * 0.18);
  });
});

describe('stone path texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    assertSeamlessTiling(sampleStonePath);
  });

  it('is deterministic with recessed mortar depth and unclipped stone faces', () => {
    expect(sampleStonePath(0.19, 0.73)).toEqual(sampleStonePath(0.19, 0.73));
    const samples = sampleGrid(sampleStonePath);
    const lumas = samples.map(p => p[1]);
    const heights = samples.map(p => p[3]);
    expect(Math.max(...lumas) - Math.min(...lumas)).toBeGreaterThan(0.32);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.55);
    expect(lumas.filter(g => g >= 1).length).toBeLessThan(samples.length / 10);
  });

  it('blends both warm limestone and cool slate flagstones', () => {
    const samples = sampleGrid(sampleStonePath);
    expect(samples.some(p => p[0] > p[2] + 0.05)).toBe(true);
    expect(samples.some(p => p[2] > p[0] + 0.03)).toBe(true);
  });
});
