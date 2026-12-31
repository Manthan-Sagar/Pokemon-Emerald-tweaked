import { describe, expect, it, vi } from 'vitest';
import { emitFieldHorizon } from './fieldHorizon';

type Point = [number, number, number];
const tile = { y: 0, water: false, sand: false, tint: [0.1,0.5,0.12] as Point, tile: 7 };
const sea = { ...tile, water: true, y: -0.09, tile: 22 };
function sample(edge: (x: number, z: number) => typeof tile) {
  const order: Point[][] = [];
  const face = (a: Point, b: Point, c: Point, d: Point) => order.push([a,b,c,d]);
  const sink = { ground: vi.fn(face), water: vi.fn(face), grove: vi.fn(), bank: vi.fn() };
  emitFieldHorizon(21, 16, edge, sink);
  return { ...sink, order };
}

describe('outer terrain', () => {
  it('joins all four edges, including the corners, without entering the live grid', () => {
    const { order, water, bank, grove } = sample(() => tile);
    expect(water).not.toHaveBeenCalled();
    expect(bank).not.toHaveBeenCalled();
    expect(grove).toHaveBeenCalled();
    const count = (21+16)*2;
    expect(order.length % count).toBe(0);
    for (const [i,[a,b,c,d]] of order.entries()) {
      const next = order[i%count === count-1 ? i+1-count : i+1];
      expect(b).toEqual(next[0]);
      expect(c).toEqual(next[3]);
      if (i >= count) {
        expect(a).toEqual(order[i-count][3]);
        expect(b).toEqual(order[i-count][2]);
      }
      const outside = ([x,,z]: Point) => x <= 0 || z <= 0 || x >= 21 || z >= 16;
      expect([a,b,c,d].every(outside)).toBe(true);
      const up = (b[2]-a[2])*(d[0]-a[0]) - (b[0]-a[0])*(d[2]-a[2]);
      expect(up).toBeGreaterThan(0);
    }
  });

  it('extends a sea without a tree line or a change in water level', () => {
    const { order, ground, bank, grove } = sample(() => sea);
    expect(ground).not.toHaveBeenCalled();
    expect(grove).not.toHaveBeenCalled();
    expect(bank).not.toHaveBeenCalled();
    expect(order.length).toBeGreaterThan(0);
    expect(order.flat().every(p => p[1] === sea.y)).toBe(true);
  });

  it('seals raised land beside the water and keeps sand clear', () => {
    const land = { ...tile, y: 0.88, sand: true };
    const { bank, water, grove } = sample(x => x < 10 ? sea : land);
    expect(grove).not.toHaveBeenCalled();
    expect(bank).toHaveBeenCalledTimes(2);
    for (const [a,b,c,normal] of bank.mock.calls) {
      expect([a[1], b[1]]).toContain(land.y);
      expect(c[1]).toBe(sea.y);
      expect(Math.hypot(...normal)).toBeCloseTo(1);
    }
    for (const quad of water.mock.calls) expect(quad.slice(0,4).every(p => p[1] === sea.y)).toBe(true);
  });
});
