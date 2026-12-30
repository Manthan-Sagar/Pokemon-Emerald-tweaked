import { describe, expect, it, vi } from 'vitest';
import {
  CLIFF_TILE_REPEAT,
  createStylizedMaterialSet,
  sampleCliffRock,
  sampleIceSurface,
  sampleMeadow,
  sampleSandPath,
  sampleStonePath,
} from './stylizedMaterials';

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

describe('cliff rock texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    assertSeamlessTiling(sampleCliffRock);
  });

  it('is deterministic with indoor-readable midtones, softened joints, and relief contrast', () => {
    expect(sampleCliffRock(0.31, 0.67)).toEqual(sampleCliffRock(0.31, 0.67));
    const samples = sampleGrid(sampleCliffRock, 48);
    const lumas = samples.map(p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]);
    const heights = samples.map(p => p[3]);
    const meanLuma = lumas.reduce((acc, l) => acc + l, 0) / lumas.length;
    const minLuma = Math.min(...lumas);
    const maxLuma = Math.max(...lumas);

    expect(meanLuma).toBeGreaterThan(0.74);
    expect(meanLuma).toBeLessThan(0.88);
    // Moderately softened dark joints keep clear relief without heavy black grout.
    expect(minLuma).toBeGreaterThan(0.38);
    expect(maxLuma - minLuma).toBeGreaterThan(0.32);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.40);
    expect(lumas.filter(l => l >= 0.99).length).toBeLessThan(samples.length / 20);
  });

  it('varies warm and cool mineral hues without harsh isolated white spikes', () => {
    const samples = sampleGrid(sampleCliffRock, 48);
    expect(samples.some(p => p[0] > p[2] + 0.05)).toBe(true);
    expect(samples.some(p => p[2] > p[0] + 0.04)).toBe(true);
  });

  it('extends world motif period via matching repeat on map and normalMap without extra GPU maps', () => {
    // This test reads texture transforms only. jsdom has no drawing context.
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    let set: ReturnType<typeof createStylizedMaterialSet> | undefined;
    try {
      set = createStylizedMaterialSet(32);
      const cliff = set.materials.cliff;
      expect(cliff.map).not.toBeNull();
      expect(cliff.normalMap).not.toBeNull();
      expect(cliff.roughnessMap).toBeNull();
      expect(cliff.map!.repeat.x).toBeCloseTo(CLIFF_TILE_REPEAT, 6);
      expect(cliff.map!.repeat.y).toBeCloseTo(CLIFF_TILE_REPEAT, 6);
      expect(cliff.normalMap!.repeat.x).toBeCloseTo(CLIFF_TILE_REPEAT, 6);
      expect(cliff.normalMap!.repeat.y).toBeCloseTo(CLIFF_TILE_REPEAT, 6);
      expect(CLIFF_TILE_REPEAT).toBeLessThan(0.65);
    } finally {
      context.mockRestore();
      set?.dispose();
    }
  });
});

describe('ice surface texture', () => {
  it('tiles cleanly across positive and negative UVs', () => {
    assertSeamlessTiling(sampleIceSurface);
  });

  it('is deterministic with icy cyan balance, restrained diagonal sheen, and unclipped highlights', () => {
    expect(sampleIceSurface(0.29, 0.71)).toEqual(sampleIceSurface(0.29, 0.71));
    const samples = sampleGrid(sampleIceSurface, 48);
    const mean = (k: number) => samples.reduce((acc, p) => acc + p[k], 0) / samples.length;
    const meanR = mean(0);
    const meanG = mean(1);
    const meanB = mean(2);
    const lumas = samples.map(p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]);
    const heights = samples.map(p => p[3]);

    // Cool icy cyan balance (B >= G > R).
    expect(meanB).toBeGreaterThanOrEqual(meanG);
    expect(meanG).toBeGreaterThan(meanR + 0.10);
    // Restrained sheen glints span visible contrast without blowing out to white.
    expect(Math.max(...lumas) - Math.min(...lumas)).toBeGreaterThan(0.14);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.16);
    expect(lumas.filter(l => l >= 0.99).length).toBeLessThan(samples.length / 10);
  });

  it('builds a glossy low-roughness ice material inside the stylized set', () => {
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    let set: ReturnType<typeof createStylizedMaterialSet> | undefined;
    try {
      set = createStylizedMaterialSet(32);
      const ice = set.materials.ice;
      expect(ice.map).not.toBeNull();
      expect(ice.normalMap).not.toBeNull();
      expect(ice.roughness).toBeLessThan(0.4);
      expect(ice.metalness).toBeLessThanOrEqual(0.05);
      expect(ice.vertexColors).toBe(true);
    } finally {
      context.mockRestore();
      set?.dispose();
    }
  });
});
