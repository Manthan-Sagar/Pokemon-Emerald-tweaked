import { describe, expect, it } from 'vitest';
import { buildFieldRelief, fallRise, fieldLiftAt, liftMesh, WATERFALL } from './fieldRelief';

function terrain(...rows: string[]) {
  const cells = [...rows.join('')].map(c => ({ beh: c === 'v' ? WATERFALL : c === '~' ? 0x15 : 0, isWater: c !== '.' }));
  return buildFieldRelief(rows[0].length, rows.length, cells);
}

describe('shared river and bank elevations', () => {
  it('skips ordinary terrain and leaves adjacent disconnected water level', () => {
    expect(terrain('...~~~....')).toBeUndefined();
    const world = terrain('..~~~..~~', '..~~~..~~', '...vv....', '...vv....', '...vv....', '..~~~~...');
    const lift = fallRise(3);
    expect(fieldLiftAt(world, 2.5, 0.3)).toBeCloseTo(lift);
    expect(fieldLiftAt(world, 7.1, 1.4)).toBe(0);
    expect(fieldLiftAt(world, 3.4, 5.1)).toBe(0);
    const bank = fieldLiftAt(world, 2.5, 3.5);
    expect(bank).toBeGreaterThan(0);
    expect(bank).toBeLessThan(lift);
    for (let step = 0; step <= 48; step++) {
      const z = 2 + step / 16;
      expect(fieldLiftAt(world, 4.5, z)).toBeCloseTo(lift * (1 - step / 48), 5);
      expect(fieldLiftAt(world, 3.5, z)).toBeCloseTo(fieldLiftAt(world, 4.5, z));
    }
  });

  it('keeps a shared source level across two falls and never joins rows through the map edge', () => {
    const world = terrain('~~~~~..~', 'v...~...', 'v...v...', 'v...v...', '~...v...', '....~...');
    expect(fieldLiftAt(world, 0.2, 0.5)).toBeCloseTo(fallRise(3));
    expect(fieldLiftAt(world, 4.3, 1.5)).toBeCloseTo(fallRise(3));
    expect(fieldLiftAt(world, 7.5, 0.5)).toBe(0);
    expect(fieldLiftAt(world, 0.8, 4.5)).toBe(0);
    expect(fieldLiftAt(world, 4.2, 5.5)).toBe(0);
  });

  it('matches the diagonal of a rendered tile and tilts unit normals in the flow direction', () => {
    const world = terrain('~', 'v', 'v', '~')!;
    const data = new Float32Array([0, 0, 2, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 1, 0, 1, 0]);
    liftMesh(world, data, 6);
    for (const i of [0, 6, 12]) {
      expect(Math.hypot(data[i + 3], data[i + 4], data[i + 5])).toBeCloseTo(1);
      expect(data[i + 5]).toBeGreaterThan(0);
      expect(data[i + 1]).toBeCloseTo(fieldLiftAt(world, data[i], data[i + 2]));
    }
    const ridge = { width: 1, height: 1, rise: new Float32Array([0, 1, 1, 0]) };
    expect(fieldLiftAt(ridge, 0.5, 0.5)).toBe(1);
    expect(fieldLiftAt(ridge, 0.75, 0.75)).toBe(0.5);
  });

  it('keeps the river level on both sides of a bridge between successive drops', () => {
    const cells = [...'~vv~==~~vvv~'].map(c => ({
      beh: c === 'v' ? WATERFALL : c === '=' ? 0x70 : 0x15,
      isWater: c !== '=', overWater: c === '=',
    }));
    const world = buildFieldRelief(1, cells.length, cells);
    for (let z = 3; z <= 8; z += 0.25) {
      expect(fieldLiftAt(world, 0.5, z)).toBeCloseTo(fallRise(3));
    }
    expect(fieldLiftAt(world, 0.5, 0)).toBeCloseTo(fallRise(2) + fallRise(3));
    expect(fieldLiftAt(world, 0.5, 11)).toBe(0);
  });
});
