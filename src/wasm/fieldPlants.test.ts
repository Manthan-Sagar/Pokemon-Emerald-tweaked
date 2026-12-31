import { describe, expect, it } from 'vitest';
import { createFieldPlant, FIELD_PLANTS, plantVariation } from './fieldPlants';

describe('first-person ground plants', () => {
  it.each(FIELD_PLANTS)('roots %s in its tile with bounded geometry and shaded tips', role => {
    const { geometry, material } = createFieldPlant(role);
    const pos = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');
    const normal = geometry.getAttribute('normal');
    const indices = geometry.getIndex()!;
    expect(indices.count / 3).toBeLessThanOrEqual(role === 'grass' ? 150 : 640);
    expect(Math.max(...indices.array)).toBeLessThan(pos.count);
    expect(color.count).toBe(pos.count);
    expect(normal.count).toBe(pos.count);
    expect(normal.array.every(Number.isFinite)).toBe(true);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(min.y).toBeCloseTo(0);
    expect(max.y).toBeGreaterThan(role === 'grass' ? 0.34 : 0.6);
    expect(max.y).toBeLessThan(role === 'grass' ? 0.42 : 0.96);
    expect(Math.max(-min.x, -min.z, max.x, max.z)).toBeLessThan(0.66);
    let low = 0, high = 0, nLow = 0, nHigh = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < 0.05) { low += color.getY(i); nLow++; }
      if (pos.getY(i) > max.y * 0.8) { high += color.getY(i); nHigh++; }
    }
    expect(high / nHigh).toBeGreaterThan(2 * low / nLow);
    geometry.dispose();
    material.dispose();
  });

  it('varies hedge tips without breaking the line of a hedge row', () => {
    const p = { role: 'hedge' as const, x: 3, y: 0, z: 1, cellX: 3, cellZ: 1, height: 0.92, scale: 1, yaw: 0 };
    const row = Array.from({ length: 24 }, (_, cellX) => plantVariation({ ...p, cellX }));
    expect(new Set(row.map(q => q.height)).size).toBeGreaterThan(20);
    expect(row.every(q => q.width === 1 && Number.isInteger(q.yaw / (Math.PI / 2)))).toBe(true);
  });
});
