import { describe, expect, it } from 'vitest';
import {
  MB_BERRY_TREE_SOIL,
  MB_BOOKSHELF,
  MB_COUNTER,
  MB_PC,
  MB_PICTURE_BOOK_SHELF,
  MB_POKEMON_CENTER_BOOKSHELF,
  MB_SHOP_SHELF,
  MB_TELEVISION,
  MB_TRASH_CAN,
  MB_VASE,
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  SURFACE_WATER_Y,
  classifyPropBehavior,
  emitIndoorWallTrim,
  emitVoxelProp,
  resolveSurfaceY,
  type PropUvHelper,
  type VoxelPropKind,
  type VoxelQuadSink,
} from './voxelProps';

const VERTEX_FLOATS = 10;

class TestSink implements VoxelQuadSink {
  verts: number[] = [];

  vert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number, ao: number, wind: number,
  ): void {
    this.verts.push(x, y, z, nx, ny, nz, u, v, ao, wind);
  }

  quad(
    x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
    x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
    x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
    x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
    nx: number, ny: number, nz: number,
  ): void {
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, w1);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x3, y3, z3, nx, ny, nz, u3, v3, ao3, w3);
  }

  get vertCount(): number {
    return this.verts.length / VERTEX_FLOATS;
  }
}

const mockUv: PropUvHelper = {
  mtUv(mt: number): [number, number, number, number] {
    const col = (mt & 0x3ff) & 31;
    const row = (mt & 0x3ff) >> 5;
    const step = 16 / 512;
    return [col * step, row * step, (col + 1) * step, (row + 1) * step];
  },
  pxUv(mt: number, px: number, py: number): [number, number, number, number] {
    const ox = ((mt & 0x3ff) & 31) * 16;
    const oy = ((mt & 0x3ff) >> 5) * 16;
    return [(ox + px) / 512, (oy + py) / 512, (ox + px + 1) / 512, (oy + py + 1) / 512];
  },
};

function assertValidMesh(
  sink: TestSink,
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  minVerts = 12,
): void {
  expect(sink.vertCount).toBeGreaterThanOrEqual(minVerts);
  expect(sink.vertCount % 3).toBe(0);

  for (let i = 0; i < sink.verts.length; i += VERTEX_FLOATS) {
    for (let k = 0; k < VERTEX_FLOATS; k++) {
      expect(Number.isFinite(sink.verts[i + k])).toBe(true);
    }

    const x = sink.verts[i];
    const y = sink.verts[i + 1];
    const z = sink.verts[i + 2];
    const nx = sink.verts[i + 3];
    const ny = sink.verts[i + 4];
    const nz = sink.verts[i + 5];

    const nLen = Math.hypot(nx, ny, nz);
    expect(nLen).toBeCloseTo(1.0, 4);

    expect(x).toBeGreaterThanOrEqual(bounds.minX);
    expect(x).toBeLessThanOrEqual(bounds.maxX);
    expect(y).toBeGreaterThanOrEqual(bounds.minY);
    expect(y).toBeLessThanOrEqual(bounds.maxY);
    expect(z).toBeGreaterThanOrEqual(bounds.minZ);
    expect(z).toBeLessThanOrEqual(bounds.maxZ);
  }
}

describe('resolveSurfaceY', () => {
  const elevs = [0, 1, 2, 3, 4, 5, 7, 15];

  it('keeps standard Emerald ground (elev = 3) and universal transitions (elev = 0, 15) at 0.0', () => {
    for (const [isOutdoor, isCave] of [
      [true, false],
      [false, true],
      [false, false],
    ] as const) {
      expect(resolveSurfaceY(3, false, isOutdoor, isCave)).toBe(0);
      expect(resolveSurfaceY(0, false, isOutdoor, isCave)).toBe(0);
      expect(resolveSurfaceY(15, false, isOutdoor, isCave)).toBe(0);
    }
  });

  it('maps water surfaces sensibly and elevates upper pools cleanly', () => {
    for (const elev of [0, 1, 2, 3, 15]) {
      expect(resolveSurfaceY(elev, true, true, false)).toBe(SURFACE_WATER_Y);
      expect(resolveSurfaceY(elev, true, false, true)).toBe(SURFACE_WATER_Y);
      expect(resolveSurfaceY(elev, true, false, false)).toBe(SURFACE_WATER_Y);
    }
    expect(resolveSurfaceY(4, true, true, false)).toBeGreaterThan(SURFACE_WATER_Y);
    expect(resolveSurfaceY(5, true, true, false)).toBeGreaterThan(resolveSurfaceY(4, true, true, false));
    expect(resolveSurfaceY(7, true, true, false)).toBeGreaterThan(resolveSurfaceY(5, true, true, false));
    expect(resolveSurfaceY(12, true, true, false)).toBe(SURFACE_MAX_Y);
  });

  it('steps outdoor, cave, and interior elevations smoothly and clamps to safe bounds', () => {
    expect(resolveSurfaceY(2, false, true, false)).toBeCloseTo(-0.22, 5);
    expect(resolveSurfaceY(4, false, true, false)).toBeCloseTo(0.22, 5);
    expect(resolveSurfaceY(5, false, true, false)).toBeCloseTo(0.44, 5);
    expect(resolveSurfaceY(7, false, true, false)).toBeCloseTo(0.88, 5);
    expect(resolveSurfaceY(1, false, true, false)).toBe(SURFACE_MIN_Y);
    expect(resolveSurfaceY(12, false, true, false)).toBe(SURFACE_MAX_Y);

    // Cave matches outdoor elevation stepping
    for (const elev of elevs) {
      expect(resolveSurfaceY(elev, false, false, true)).toBe(
        resolveSurfaceY(elev, false, true, false),
      );
    }

    // Interiors stay conservative and bounded across all tested elevations
    for (const elev of elevs) {
      const y = resolveSurfaceY(elev, false, false, false);
      expect(Number.isFinite(y)).toBe(true);
      expect(y).toBeGreaterThanOrEqual(SURFACE_MIN_Y);
      expect(y).toBeLessThanOrEqual(SURFACE_MAX_Y);
    }
    expect(resolveSurfaceY(4, false, false, false)).toBeGreaterThan(0);
    expect(resolveSurfaceY(2, false, false, false)).toBeLessThan(0);
  });

  it('lifts bridge decks slightly without exceeding clamp bounds', () => {
    expect(resolveSurfaceY(3, false, true, false, true)).toBeGreaterThan(0);
    expect(resolveSurfaceY(4, false, true, false, true)).toBeGreaterThan(
      resolveSurfaceY(4, false, true, false, false),
    );
    expect(resolveSurfaceY(15, false, true, false, true)).toBeCloseTo(0.06, 5);
    expect(resolveSurfaceY(12, false, true, false, true)).toBe(SURFACE_MAX_Y);
  });
});

describe('classifyPropBehavior', () => {
  it('maps every supported pokeemerald MB_* prop constant', () => {
    expect(classifyPropBehavior(MB_COUNTER)).toBe('counter');
    expect(classifyPropBehavior(MB_PC)).toBe('pc');
    expect(classifyPropBehavior(MB_TELEVISION)).toBe('tv');
    expect(classifyPropBehavior(MB_BERRY_TREE_SOIL)).toBe('berrySoil');
    expect(classifyPropBehavior(MB_PICTURE_BOOK_SHELF)).toBe('bookshelf');
    expect(classifyPropBehavior(MB_BOOKSHELF)).toBe('bookshelf');
    expect(classifyPropBehavior(MB_POKEMON_CENTER_BOOKSHELF)).toBe('bookshelf');
    expect(classifyPropBehavior(MB_SHOP_SHELF)).toBe('bookshelf');
    expect(classifyPropBehavior(MB_VASE)).toBe('vase');
    expect(classifyPropBehavior(MB_TRASH_CAN)).toBe('trashCan');
  });

  it('returns null for non-prop behaviors and out-of-range values', () => {
    for (const beh of [0x00, 0x01, 0x02, 0x03, 0x10, 0x13, 0x15, 0x38, 0x60, 0x61, 0x69, 0x8b, 0x8c, 0x8d, 0xea, 0xff, 0x180, -1]) {
      expect(classifyPropBehavior(beh)).toBeNull();
    }
  });
});

describe('emitVoxelProp', () => {
  const cases: ReadonlyArray<readonly [VoxelPropKind, number]> = [
    ['pc', 1.05],
    ['tv', 1.05],
    ['counter', 0.80],
    ['bookshelf', 1.35],
    ['vase', 0.65],
    ['trashCan', 0.65],
    ['berrySoil', 0.30],
    ['sign', 0.94],
    ['crate', 0.95],
  ];

  for (const [kind, height] of cases) {
    it(`emits valid bounded multi-part geometry for ${kind}`, () => {
      const sink = new TestSink();
      const x = 4;
      const yBase = 0.22;
      const z = 7;

      emitVoxelProp(sink, kind, x, yBase, z, 0x208, height, mockUv, {
        wood: [0x208, 2, 12],
        trim: [0x208, 12, 3],
      });

      // Multi-part silhouettes always exceed a single cube (30 verts / 5 faces)
      assertValidMesh(
        sink,
        {
          minX: x - 0.15,
          maxX: x + 1.15,
          minY: yBase - 0.05,
          maxY: yBase + height + 0.05,
          minZ: z - 0.15,
          maxZ: z + 1.15,
        },
        36,
      );
    });
  }

  it('works cleanly without accent overrides', () => {
    for (const [kind, height] of cases) {
      const sink = new TestSink();
      emitVoxelProp(sink, kind, 0, 0, 0, 0x05, height, mockUv);
      assertValidMesh(sink, {
        minX: -0.15,
        maxX: 1.15,
        minY: -0.05,
        maxY: height + 0.05,
        minZ: -0.15,
        maxZ: 1.15,
      });
    }
  });
});

describe('emitIndoorWallTrim', () => {
  it('emits valid baseboard and crown molding geometry for all four wall orientations', () => {
    const walls: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      [2, 5, 3, 5, 0, 1],
      [3, 4, 2, 4, 0, -1],
      [3, 5, 3, 4, 1, 0],
      [2, 4, 2, 5, -1, 0],
    ];

    for (const [x0, z0, x1, z1, nx, nz] of walls) {
      const sink = new TestSink();
      const yBase = 0;
      const wallH = 1.6;
      emitIndoorWallTrim(sink, x0, z0, x1, z1, yBase, wallH, nx, nz, [0.25, 0.5]);

      assertValidMesh(
        sink,
        {
          minX: Math.min(x0, x1) - 0.15,
          maxX: Math.max(x0, x1) + 0.15,
          minY: yBase - 0.05,
          maxY: yBase + wallH + 0.05,
          minZ: Math.min(z0, z1) - 0.15,
          maxZ: Math.max(z0, z1) + 0.15,
        },
        36,
      );
    }
  });

  it('safely skips degenerate normals or zero-height walls', () => {
    const sink = new TestSink();
    emitIndoorWallTrim(sink, 0, 0, 1, 0, 0, 1.5, 0, 0, [0.1, 0.1]);
    emitIndoorWallTrim(sink, 0, 0, 1, 0, 0, 0, 0, 1, [0.1, 0.1]);
    expect(sink.vertCount).toBe(0);
  });
});
