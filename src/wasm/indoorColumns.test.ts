import { describe, expect, it } from 'vitest';
import {
  INDOOR_COLUMN_RULES,
  classifyIndoorColumnTile,
  detectIndoorColumnMask,
  emitIndoorColumn,
  resolveIndoorColumnNeighbors,
  type IndoorColumnCellInput,
  type IndoorColumnPartRole,
  type IndoorColumnQuadSink,
} from './indoorColumns';

interface RecordedQuad {
  verts: Array<{
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    u: number;
    v: number;
    ao: number;
  }>;
  r: number;
  g: number;
  b: number;
  role: IndoorColumnPartRole;
}

class RecordingSink implements IndoorColumnQuadSink {
  quads: RecordedQuad[] = [];

  quad(
    x0: number, y0: number, z0: number, nx0: number, ny0: number, nz0: number, u0: number, v0: number, ao0: number,
    x1: number, y1: number, z1: number, nx1: number, ny1: number, nz1: number, u1: number, v1: number, ao1: number,
    x2: number, y2: number, z2: number, nx2: number, ny2: number, nz2: number, u2: number, v2: number, ao2: number,
    x3: number, y3: number, z3: number, nx3: number, ny3: number, nz3: number, u3: number, v3: number, ao3: number,
    r: number, g: number, b: number, role: IndoorColumnPartRole,
  ): void {
    this.quads.push({
      verts: [
        { x: x0, y: y0, z: z0, nx: nx0, ny: ny0, nz: nz0, u: u0, v: v0, ao: ao0 },
        { x: x1, y: y1, z: z1, nx: nx1, ny: ny1, nz: nz1, u: u1, v: v1, ao: ao1 },
        { x: x2, y: y2, z: z2, nx: nx2, ny: ny2, nz: nz2, u: u2, v: v2, ao: ao2 },
        { x: x3, y: y3, z: z3, nx: nx3, ny: ny3, nz: nz3, u: u3, v: v3, ao: ao3 },
      ],
      r,
      g,
      b,
      role,
    });
  }
}

function assertValidQuads(
  quads: readonly RecordedQuad[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
): void {
  expect(quads.length).toBeGreaterThan(0);
  for (const q of quads) {
    expect(Number.isFinite(q.r) && q.r >= 0 && q.r <= 1).toBe(true);
    expect(Number.isFinite(q.g) && q.g >= 0 && q.g <= 1).toBe(true);
    expect(Number.isFinite(q.b) && q.b >= 0 && q.b <= 1).toBe(true);
    const [v0, v1, v2, v3] = q.verts;
    for (const v of q.verts) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)).toBe(true);
      expect(Number.isFinite(v.u) && Number.isFinite(v.v) && Number.isFinite(v.ao)).toBe(true);
      expect(Math.hypot(v.nx, v.ny, v.nz)).toBeCloseTo(1, 4);
      expect(v.x).toBeGreaterThanOrEqual(bounds.minX - 1e-5);
      expect(v.x).toBeLessThanOrEqual(bounds.maxX + 1e-5);
      expect(v.y).toBeGreaterThanOrEqual(bounds.minY - 1e-5);
      expect(v.y).toBeLessThanOrEqual(bounds.maxY + 1e-5);
      expect(v.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-5);
      expect(v.z).toBeLessThanOrEqual(bounds.maxZ + 1e-5);
      // Keep UVs inside the seam-free horizontal plank band of stylizedMaterials.wall
      expect(v.v).toBeGreaterThanOrEqual(0.54);
      expect(v.v).toBeLessThanOrEqual(0.59);
    }
    // Check geometric CCW outward winding matches vertex normals for both triangles
    for (const [a, b, c] of [[v0, v1, v2], [v0, v2, v3]] as const) {
      const ax = b.x - a.x;
      const ay = b.y - a.y;
      const az = b.z - a.z;
      const bx = c.x - a.x;
      const by = c.y - a.y;
      const bz = c.z - a.z;
      const gx = ay * bz - az * by;
      const gy = az * bx - ax * bz;
      const gz = ax * by - ay * bx;
      const glen = Math.hypot(gx, gy, gz);
      expect(glen).toBeGreaterThan(1e-6);
      const nx = (a.nx + b.nx + c.nx) / 3;
      const ny = (a.ny + b.ny + c.ny) / 3;
      const nz = (a.nz + b.nz + c.nz) / 3;
      const nlen = Math.hypot(nx, ny, nz);
      expect(nlen).toBeGreaterThan(0.5);
      expect((gx * nx + gy * ny + gz * nz) / (glen * nlen)).toBeGreaterThan(0.6);
    }
  }
}

describe('indoorColumns semantic classification', () => {
  it('classifies verified Fortree Gym column metatiles only on solid behavior=0 non-foreign cells', () => {
    const rule = INDOOR_COLUMN_RULES.fortree_gym;
    for (const mt of rule.single) {
      expect(classifyIndoorColumnTile('fortree_gym', mt, 1, 0, false)).toBe('single');
      expect(classifyIndoorColumnTile('fortree_gym', mt, 0, 0, false)).toBeNull();
      expect(classifyIndoorColumnTile('fortree_gym', mt, 1, 0x3b, false)).toBeNull();
      expect(classifyIndoorColumnTile('fortree_gym', mt, 1, 0, true)).toBeNull();
      expect(classifyIndoorColumnTile('rustboro_gym', mt, 1, 0, false)).toBeNull();
    }
    for (const mt of rule.cluster) {
      expect(classifyIndoorColumnTile('fortree_gym', mt, 1, 0, false)).toBe('cluster');
      expect(classifyIndoorColumnTile('fortree_gym', mt, 0, 0, false)).toBeNull();
      expect(classifyIndoorColumnTile('fortree_gym', mt, 1, 0x65, false)).toBeNull();
    }
    // Statues (0x22f), ledges (0x20c/0x20d), timber dais walls (0x214/0x246), and exit tiles (0x006/0x007) stay excluded
    for (const nonCol of [0x006, 0x007, 0x202, 0x20c, 0x20d, 0x214, 0x22f, 0x246]) {
      expect(classifyIndoorColumnTile('fortree_gym', nonCol, 1, 0, false)).toBeNull();
    }
  });

  it('ignores non-indoor contexts and foreign tiles in detectIndoorColumnMask', () => {
    const cells: IndoorColumnCellInput[] = [
      { mt: 0x211, col: 1, beh: 0, kind: 'indoorWall' },
      { mt: 0x238, col: 1, beh: 0, kind: 'indoorWall' },
      { mt: 0x211, col: 1, beh: 0, kind: 'indoorWall' },
    ];
    const foreign = new Uint8Array([0, 0, 1]);
    expect(Array.from(detectIndoorColumnMask(cells, 3, 1, 'fortree_gym', foreign, false))).toEqual([0, 0, 0]);
    expect(Array.from(detectIndoorColumnMask(cells, 3, 1, 'fortree_gym', foreign, true))).toEqual([1, 2, 0]);
  });
});

describe('emitIndoorColumn geometry', () => {
  const palette = INDOOR_COLUMN_RULES.fortree_gym.palette;

  it('emits bounded fluted single column with plinth, mid collar, capital, radial flutes, and zero seam baffles when isolated', () => {
    const sink = new RecordingSink();
    emitIndoorColumn(
      sink,
      'single',
      2,
      0,
      3,
      2.02,
      { connectN: false, connectS: false, connectE: false, connectW: false, occludedAll: false },
      palette,
    );
    assertValidQuads(sink.quads, { minX: 2, maxX: 3, minY: 0, maxY: 2.02, minZ: 3, maxZ: 4 });
    const roles = new Set(sink.quads.map((q) => q.role));
    expect(roles.has('plinth')).toBe(true);
    expect(roles.has('collar')).toBe(true);
    expect(roles.has('flute')).toBe(true);
    expect(roles.has('ridge')).toBe(true);
    expect(roles.has('cap')).toBe(true);

    // Fluted radius varies noticeably at mid-lower drum while staying strictly inside the cell
    const cx = 2.5;
    const cz = 3.5;
    let minR = Infinity;
    let maxR = -Infinity;
    let minPlinthAo = Infinity;
    let maxDrumAo = -Infinity;
    for (const q of sink.quads) {
      for (const v of q.verts) {
        if ((q.role === 'flute' || q.role === 'ridge' || q.role === 'shaft') && v.y >= 0.28 && v.y <= 0.94) {
          const r = Math.hypot(v.x - cx, v.z - cz);
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (v.ao > maxDrumAo) maxDrumAo = v.ao;
        }
        if (q.role === 'plinth' && v.y === 0) {
          if (v.ao < minPlinthAo) minPlinthAo = v.ao;
        }
      }
    }
    expect(maxR - minR).toBeGreaterThan(0.03);
    expect(maxR).toBeLessThan(0.49);
    // Floor contact darkening is clearly stronger than mid-shaft brightness
    expect(minPlinthAo).toBeLessThan(0.60);
    expect(maxDrumAo).toBeGreaterThan(0.90);
    // Isolated column adds no exterior baffle quads reaching the cell boundary x=2 or x=3
    expect(sink.quads.some((q) => q.verts.some((v) => v.x === 2 || v.x === 3 || v.z === 3 || v.z === 4))).toBe(false);
  });

  it('adds recessed seam baffles between adjacent columns and culls fully occluded interior columns', () => {
    const floor = (): IndoorColumnCellInput => ({ mt: 0x202, col: 0, beh: 0, kind: 'floor' });
    const col = (): IndoorColumnCellInput => ({ mt: 0x218, col: 1, beh: 0, kind: 'indoorWall' });
    const cells: IndoorColumnCellInput[] = [
      col(), col(), col(), floor(),
      col(), col(), col(), floor(),
      col(), col(), col(), floor(),
      floor(), floor(), floor(), floor(),
    ];
    const mask = detectIndoorColumnMask(cells, 4, 4, 'fortree_gym', new Uint8Array(16), true);

    // Center (1,1) is surrounded on all 8 neighbors by solid columns -> completely occluded
    const centerNb = resolveIndoorColumnNeighbors(cells, mask, 4, 4, 1, 1);
    expect(centerNb.occludedAll).toBe(true);
    const hiddenSink = new RecordingSink();
    emitIndoorColumn(hiddenSink, 'single', 1, 0, 1, 2.02, centerNb, palette);
    expect(hiddenSink.quads).toHaveLength(0);

    // Edge column (2,1) touches walkable floor on +X -> visible, connects N/S/W, not E
    const edgeNb = resolveIndoorColumnNeighbors(cells, mask, 4, 4, 2, 1);
    expect(edgeNb.occludedAll).toBe(false);
    expect(edgeNb.connectE).toBe(false);
    expect(edgeNb.connectW).toBe(true);
    expect(edgeNb.connectN).toBe(true);
    expect(edgeNb.connectS).toBe(true);

    const edgeSink = new RecordingSink();
    emitIndoorColumn(edgeSink, 'single', 2, 0, 1, 2.02, edgeNb, palette);
    assertValidQuads(edgeSink.quads, { minX: 2, maxX: 3, minY: 0, maxY: 2.02, minZ: 1, maxZ: 2 });
    expect(edgeSink.quads.some((q) => q.role === 'seam' && q.verts.some((v) => v.x === 2))).toBe(true);
    expect(edgeSink.quads.some((q) => q.role === 'seam' && q.verts.some((v) => v.x === 3))).toBe(false);
  });

  it('emits bounded 2x2 bundled cluster column with shared plinth, cap, inner core, and four fluted posts', () => {
    const sink = new RecordingSink();
    emitIndoorColumn(
      sink,
      'cluster',
      4,
      0,
      5,
      2.02,
      { connectN: false, connectS: false, connectE: false, connectW: false, occludedAll: false },
      palette,
    );
    assertValidQuads(sink.quads, { minX: 4, maxX: 5, minY: 0, maxY: 2.02, minZ: 5, maxZ: 6 });
    const roles = new Set(sink.quads.map((q) => q.role));
    expect(roles.has('plinth')).toBe(true);
    expect(roles.has('collar')).toBe(true);
    expect(roles.has('cap')).toBe(true);
    expect(roles.has('seam')).toBe(true);
    expect(roles.has('flute')).toBe(true);
    expect(roles.has('ridge')).toBe(true);

    // Every quadrant contains fluted shaft vertices well clear of the outer tile faces
    for (const [qx, qz] of [[4.26, 5.26], [4.74, 5.26], [4.26, 5.74], [4.74, 5.74]]) {
      const near = sink.quads.filter((q) =>
        (q.role === 'flute' || q.role === 'ridge' || q.role === 'shaft') &&
        q.verts.some((v) => Math.hypot(v.x - qx, v.z - qz) < 0.22),
      );
      expect(near.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('produces deterministic subtle material variation across adjacent columns', () => {
    const sinkA = new RecordingSink();
    const sinkB = new RecordingSink();
    const nb = { connectN: false, connectS: false, connectE: false, connectW: false, occludedAll: false };
    emitIndoorColumn(sinkA, 'single', 1, 0, 1, 2.02, nb, palette);
    emitIndoorColumn(sinkB, 'single', 2, 0, 1, 2.02, nb, palette);
    const meanG = (qs: readonly RecordedQuad[]) =>
      qs.filter((q) => q.role === 'ridge').reduce((s, q) => s + q.g, 0) /
      qs.filter((q) => q.role === 'ridge').length;
    expect(meanG(sinkA.quads)).not.toBeCloseTo(meanG(sinkB.quads), 4);
  });
});
