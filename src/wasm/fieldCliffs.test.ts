import { describe, it, expect } from 'vitest';
import { cliffBuilder, terrace } from './fieldCliffs';
import type { Surface } from './fieldGeometry';

function faces() {
  const tris: number[][] = [];
  const surface: Surface = { tri: (...v) => { tris.push(v); } };
  return { tris, surface };
}
const seed = (x: number, z: number) => Math.abs(Math.sin(3.71*x + 6.32*z));
const cliff = { kind: 'cliff', isWater:false, surfaceY:0 };
const land = { kind: 'floor', isWater:false, surfaceY:0 };

describe('joint terrain faces', () => {
  it('joins uneven tiles at identical corners and omits hidden walls', () => {
    const emit = cliffBuilder([cliff,cliff,land,land],2,2,seed,true,false,false);
    const ends: string[][] = [];
    for (const x of [0,1]) {
      const {surface,tris} = faces();
      emit(surface,surface,x,0,[0.8,0.72,0.61]);
      expect(tris.length).toBe(3*4*2 + 2);
      const vertices = new Set<string>();
      for (const tri of tris) {
        expect(tri.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...tri.slice(12,15))).toBeCloseTo(1);
        for (const offset of [0,4,8]) {
          if (tri[offset] === 1) vertices.add(tri.slice(offset,offset+3).join(' '));
        }
      }
      ends.push(Array.from(vertices).sort());
    }
    expect(ends[0]).toHaveLength(10);
    expect(ends[0]).toEqual(ends[1]);
  });

  it('closes an interior plateau with two triangles and leaves no dark back faces', () => {
    const {surface,tris} = faces();
    cliffBuilder(Array(9).fill(cliff),3,3,seed,false,false,false)(surface,surface,1,1,[0.4,0.3,0.2]);
    expect(tris).toHaveLength(2);
    for (const tri of tris) expect(tri[13]).toBeGreaterThan(0.8);
  });

  it('continues stone below a narrow turf lip when a terrace meets water', () => {
    const {surface,tris} = faces();
    terrace(surface,0,1,1,1,-0.09,0.44,true,false,false);
    expect(tris).toHaveLength(4);
    expect(tris[0][15]).toBeGreaterThan(tris[0][16]);
    expect(tris[2][15]).toBeLessThan(tris[2][16]);
    for (const tri of tris) expect(tri[14]).toBe(1);
  });
});
