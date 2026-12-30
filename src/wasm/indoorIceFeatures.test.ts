import { describe, expect, it } from 'vitest';
import {
  ICE_MASK_BOULDER,
  ICE_MASK_EDGE,
  ICE_PLATFORM_HEIGHT,
  INDOOR_ICE_RULES,
  SHOAL_CAVE_SNOW_FLOOR_TILES,
  WALKABLE_ICE_PIT_DEPTH,
  classifyIndoorIceTile,
  classifyWalkableIceTile,
  detectIndoorIceMask,
  emitIndoorIceBoulder,
  emitIndoorIceEdge,
  emitWalkableIceTile,
  getIndoorIceEdgeRole,
  getWalkableIceTint,
  resolveIndoorIceNeighbors,
  type IndoorIceCellInput,
  type IndoorIcePartRole,
  type IndoorIceQuadSink,
  type WalkableIceLayer,
  type WalkableIceSink,
} from './indoorIceFeatures';

interface RecordedVert {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  u: number;
  v: number;
  ao: number;
}

interface RecordedFace {
  verts: RecordedVert[];
  r: number;
  g: number;
  b: number;
  role: IndoorIcePartRole;
}

class RecordingIceSink implements IndoorIceQuadSink {
  faces: RecordedFace[] = [];

  quad(
    x0: number, y0: number, z0: number, nx0: number, ny0: number, nz0: number, u0: number, v0: number, ao0: number,
    x1: number, y1: number, z1: number, nx1: number, ny1: number, nz1: number, u1: number, v1: number, ao1: number,
    x2: number, y2: number, z2: number, nx2: number, ny2: number, nz2: number, u2: number, v2: number, ao2: number,
    x3: number, y3: number, z3: number, nx3: number, ny3: number, nz3: number, u3: number, v3: number, ao3: number,
    r: number, g: number, b: number, role: IndoorIcePartRole,
  ): void {
    this.faces.push({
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

  tri(
    x0: number, y0: number, z0: number, nx0: number, ny0: number, nz0: number, u0: number, v0: number, ao0: number,
    x1: number, y1: number, z1: number, nx1: number, ny1: number, nz1: number, u1: number, v1: number, ao1: number,
    x2: number, y2: number, z2: number, nx2: number, ny2: number, nz2: number, u2: number, v2: number, ao2: number,
    r: number, g: number, b: number, role: IndoorIcePartRole,
  ): void {
    this.faces.push({
      verts: [
        { x: x0, y: y0, z: z0, nx: nx0, ny: ny0, nz: nz0, u: u0, v: v0, ao: ao0 },
        { x: x1, y: y1, z: z1, nx: nx1, ny: ny1, nz: nz1, u: u1, v: v1, ao: ao1 },
        { x: x2, y: y2, z: z2, nx: nx2, ny: ny2, nz: nz2, u: u2, v: v2, ao: ao2 },
      ],
      r,
      g,
      b,
      role,
    });
  }
}

function assertValidFaces(
  faces: readonly RecordedFace[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  uvBand: { uMin: number; uMax: number; vMin: number; vMax: number },
): void {
  expect(faces.length).toBeGreaterThan(0);
  for (const f of faces) {
    expect(Number.isFinite(f.r) && f.r >= 0 && f.r <= 1).toBe(true);
    expect(Number.isFinite(f.g) && f.g >= 0 && f.g <= 1).toBe(true);
    expect(Number.isFinite(f.b) && f.b >= 0 && f.b <= 1).toBe(true);
    for (const v of f.verts) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)).toBe(true);
      expect(Number.isFinite(v.u) && Number.isFinite(v.v) && Number.isFinite(v.ao)).toBe(true);
      expect(Math.hypot(v.nx, v.ny, v.nz)).toBeCloseTo(1, 4);
      expect(v.x).toBeGreaterThanOrEqual(bounds.minX - 1e-5);
      expect(v.x).toBeLessThanOrEqual(bounds.maxX + 1e-5);
      expect(v.y).toBeGreaterThanOrEqual(bounds.minY - 1e-5);
      expect(v.y).toBeLessThanOrEqual(bounds.maxY + 1e-5);
      expect(v.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-5);
      expect(v.z).toBeLessThanOrEqual(bounds.maxZ + 1e-5);
      expect(v.u).toBeGreaterThanOrEqual(uvBand.uMin - 1e-5);
      expect(v.u).toBeLessThanOrEqual(uvBand.uMax + 1e-5);
      expect(v.v).toBeGreaterThanOrEqual(uvBand.vMin - 1e-5);
      expect(v.v).toBeLessThanOrEqual(uvBand.vMax + 1e-5);
    }
    const tris =
      f.verts.length === 4
        ? ([[f.verts[0], f.verts[1], f.verts[2]], [f.verts[0], f.verts[2], f.verts[3]]] as const)
        : ([[f.verts[0], f.verts[1], f.verts[2]]] as const);
    for (const [a, b, c] of tris) {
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
      expect(glen).toBeGreaterThan(1e-7);
      const nx = (a.nx + b.nx + c.nx) / 3;
      const ny = (a.ny + b.ny + c.ny) / 3;
      const nz = (a.nz + b.nz + c.nz) / 3;
      expect((gx * nx + gy * ny + gz * nz) / glen).toBeGreaterThan(0.99);
    }
  }
}

const WALL_UV_BAND = { uMin: 0.22, uMax: 0.78, vMin: 0.54, vMax: 0.59 };
const ICE_UV_BAND = { uMin: 0.06, uMax: 0.22, vMin: 0.06, vMax: 0.22 };

describe('indoorIceFeatures semantic classification', () => {
  it('classifies only verified Sootopolis Gym 1F ice platform edges and boulders on solid beh=0 non-foreign cells', () => {
    const rule = INDOOR_ICE_RULES.sootopolis_gym;
    for (const mt of rule.boulders) {
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0, false)).toBe('boulder');
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 0, 0, false)).toBeNull();
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0x26, false)).toBeNull();
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0, true)).toBeNull();
      expect(classifyIndoorIceTile('fortree_gym', mt, 1, 0, false)).toBeNull();
    }
    for (const mt of rule.edgeRoles.keys()) {
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0, false)).toBe('edge');
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 0, 0, false)).toBeNull();
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0x61, false)).toBeNull();
      expect(classifyIndoorIceTile('sootopolis_gym', mt, 1, 0, true)).toBeNull();
      expect(classifyIndoorIceTile('rustboro_gym', mt, 1, 0, false)).toBeNull();
    }
    // Exits, stairs, thin/cracked ice, bridge tiles, statues, waterfalls, outer walls, and B1F tiles stay excluded
    for (const excluded of [
      0x006, 0x007, 0x207, 0x208, 0x20d, 0x20e, 0x20f, 0x210, 0x214, 0x215,
      0x217, 0x218, 0x21c, 0x21f, 0x220, 0x23e, 0x23f, 0x246, 0x247, 0x268,
      0x269, 0x270, 0x271, 0x278, 0x279, 0x201, 0x209, 0x211, 0x225, 0x25d, 0x25e,
    ]) {
      expect(classifyIndoorIceTile('sootopolis_gym', excluded, 1, 0, false)).toBeNull();
    }
  });

  it('ignores non-indoor maps and foreign seam tiles in detectIndoorIceMask', () => {
    const cells: IndoorIceCellInput[] = [
      { mt: 0x252, col: 1, beh: 0, kind: 'indoorWall' },
      { mt: 0x203, col: 1, beh: 0, kind: 'indoorWall' },
      { mt: 0x216, col: 1, beh: 0, kind: 'indoorWall' },
    ];
    const foreign = new Uint8Array([0, 0, 1]);
    expect(Array.from(detectIndoorIceMask(cells, 3, 1, 'sootopolis_gym', foreign, false))).toEqual([0, 0, 0]);
    expect(Array.from(detectIndoorIceMask(cells, 3, 1, 'sootopolis_gym', foreign, true))).toEqual([
      ICE_MASK_EDGE,
      ICE_MASK_BOULDER,
      0,
    ]);
  });
});

describe('emitIndoorIceEdge geometry', () => {
  const palette = INDOOR_ICE_RULES.sootopolis_gym.palette;

  it('joins concave SE/SW miter corners seamlessly with bevelS/bevelE/bevelW and closes pier cheeks', () => {
    const ice = (): IndoorIceCellInput => ({ mt: 0x20d, col: 0, beh: 0x26, kind: 'floor' });
    const wall = (mt: number): IndoorIceCellInput => ({ mt, col: 1, beh: 0, kind: 'indoorWall' });
    // Mini Sootopolis Gym 1F corner + corridor layout matching rows 10..12
    const w = 7;
    const h = 4;
    const cells: IndoorIceCellInput[] = [
      wall(0x23c), wall(0x24a), wall(0x24a), wall(0x23a), ice(), wall(0x23b), wall(0x24a),
      wall(0x244), wall(0x245), wall(0x252), wall(0x242), ice(), wall(0x243), wall(0x240),
      wall(0x244), wall(0x24d), ice(),     ice(),     ice(), ice(),     wall(0x248),
      wall(0x244), wall(0x24d), ice(),     ice(),     ice(), ice(),     wall(0x248),
    ];
    const mask = detectIndoorIceMask(cells, w, h, 'sootopolis_gym', new Uint8Array(w * h), true);

    const sinks = new Map<string, RecordingIceSink>();
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        if (mask[z * w + x] !== ICE_MASK_EDGE) continue;
        const role = getIndoorIceEdgeRole('sootopolis_gym', cells[z * w + x].mt)!;
        const nb = resolveIndoorIceNeighbors(cells, mask, w, h, x, z, 'sootopolis_gym');
        const sink = new RecordingIceSink();
        emitIndoorIceEdge(sink, role, x, 0, z, nb, palette);
        if (nb.occludedAll) {
          expect(sink.faces).toHaveLength(0);
          continue;
        }
        assertValidFaces(
          sink.faces,
          { minX: x, maxX: x + 1, minY: 0, maxY: ICE_PLATFORM_HEIGHT, minZ: z, maxZ: z + 1 },
          WALL_UV_BAND,
        );
        sinks.set(`${x},${z}`, sink);
      }
    }

    // Concave SE corner (1,1)=0x245 emits angled SE miter faces and shares exact rim vertices with (2,1)=0x252 and (1,2)=0x24d.
    const cornerSe = sinks.get('1,1')!;
    const bevelS = sinks.get('2,1')!;
    const bevelE = sinks.get('1,2')!;
    expect(cornerSe.faces.some((f) => f.verts.some((v) => v.nx > 0.3 && v.nz > 0.3))).toBe(true);
    const keyOf = (v: RecordedVert) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    const seVerts = new Set(cornerSe.faces.flatMap((f) => f.verts.map(keyOf)));
    const bevelSWestEdge = bevelS.faces.flatMap((f) => f.verts).filter((v) => Math.abs(v.x - 2) < 1e-4);
    const bevelENorthEdge = bevelE.faces.flatMap((f) => f.verts).filter((v) => Math.abs(v.z - 2) < 1e-4);
    expect(bevelSWestEdge.length).toBeGreaterThan(10);
    expect(bevelENorthEdge.length).toBeGreaterThan(10);
    for (const v of bevelSWestEdge) expect(seVerts.has(keyOf(v))).toBe(true);
    for (const v of bevelENorthEdge) expect(seVerts.has(keyOf(v))).toBe(true);

    // West pier (3,1)=0x242 stays inset from the corridor (x<=3.78), shows vertical 45-degree bevels,
    // and closes its west cheek against receding bevelS (2,1)=0x252.
    const pierW = sinks.get('3,1')!;
    const maxPierWX = Math.max(...pierW.faces.flatMap((f) => f.verts.map((v) => v.x)));
    expect(maxPierWX).toBeLessThanOrEqual(3.78 + 1e-4);
    expect(pierW.faces.some((f) => f.verts.some((v) => v.nx > 0.4 && v.nz > 0.4))).toBe(true);
    expect(pierW.faces.some((f) => f.verts.every((v) => Math.abs(v.x - 3) < 1e-4 && v.nx < -0.5))).toBe(true);

    // East pier (5,1)=0x243 stays inset from the corridor (x>=5.22).
    const pierE = sinks.get('5,1')!;
    const minPierEX = Math.min(...pierE.faces.flatMap((f) => f.verts.map((v) => v.x)));
    expect(minPierEX).toBeGreaterThanOrEqual(5.22 - 1e-4);

    // Cold palette hierarchy: highlight coping is brighter and cool-toned than groove shadow.
    const meanLum = (qs: readonly RecordedFace[], r: IndoorIcePartRole) => {
      const m = qs.filter((f) => f.role === r);
      return m.reduce((s, f) => s + (f.r + f.g + f.b) / 3, 0) / m.length;
    };
    expect(meanLum(bevelS.faces, 'highlight')).toBeGreaterThan(meanLum(bevelS.faces, 'bevelFace'));
    expect(meanLum(bevelS.faces, 'bevelFace')).toBeGreaterThan(meanLum(bevelS.faces, 'groove'));
    expect(bevelS.faces.some((f) => f.role === 'lilacBand')).toBe(true);
    expect(bevelS.faces.some((f) => f.role === 'cap')).toBe(true);
  });

  it('closes pier cheek when a concave corner tile abuts a pier instead of another bevel', () => {
    const ice = (): IndoorIceCellInput => ({ mt: 0x20d, col: 0, beh: 0x26, kind: 'floor' });
    const wall = (mt: number): IndoorIceCellInput => ({ mt, col: 1, beh: 0, kind: 'indoorWall' });
    // Matches 1F rows 15..16 cols 6..7: (0,1)=0x245 abutting (1,1)=0x242 with ice on south
    const cells: IndoorIceCellInput[] = [
      wall(0x24a), wall(0x23a), ice(),
      wall(0x245), wall(0x242), ice(),
      ice(),       ice(),       ice(),
    ];
    const mask = detectIndoorIceMask(cells, 3, 3, 'sootopolis_gym', new Uint8Array(9), true);
    const pierNb = resolveIndoorIceNeighbors(cells, mask, 3, 3, 1, 1, 'sootopolis_gym');
    const pierSink = new RecordingIceSink();
    emitIndoorIceEdge(pierSink, 'pierW', 1, 0, 1, pierNb, palette);
    assertValidFaces(
      pierSink.faces,
      { minX: 1, maxX: 2, minY: 0, maxY: ICE_PLATFORM_HEIGHT, minZ: 1, maxZ: 2 },
      WALL_UV_BAND,
    );
    expect(pierSink.faces.some((f) => f.verts.every((v) => Math.abs(v.x - 1) < 1e-4 && v.nx < -0.5))).toBe(true);

    // Corner abutting pier falls back to bevelS instead of leaving an open diagonal hole against x=1.
    const cornerNb = resolveIndoorIceNeighbors(cells, mask, 3, 3, 0, 1, 'sootopolis_gym');
    const cornerSink = new RecordingIceSink();
    emitIndoorIceEdge(cornerSink, 'cornerSE', 0, 0, 1, cornerNb, palette);
    assertValidFaces(
      cornerSink.faces,
      { minX: 0, maxX: 1, minY: 0, maxY: ICE_PLATFORM_HEIGHT, minZ: 1, maxZ: 2 },
      WALL_UV_BAND,
    );
    expect(cornerSink.faces.some((f) => f.verts.some((v) => Math.abs(v.x - 1) < 1e-4 && v.z < 1.6 && v.y > 0.8))).toBe(true);
  });

  it('culls fully occluded interior edge cells', () => {
    const sink = new RecordingIceSink();
    emitIndoorIceEdge(
      sink,
      'rim',
      2,
      0,
      2,
      {
        hasN: true, hasS: true, hasE: true, hasW: true,
        solidN: true, solidS: true, solidE: true, solidW: true,
        edgeRoleN: 'rim', edgeRoleS: 'rim', edgeRoleE: 'rim', edgeRoleW: 'rim',
        occludedAll: true,
      },
      palette,
    );
    expect(sink.faces).toHaveLength(0);
  });
});

describe('emitIndoorIceBoulder geometry', () => {
  const palette = INDOOR_ICE_RULES.sootopolis_gym.palette;

  it('emits a bounded multi-shard faceted crystal boulder with cold blue-to-white highlights and deterministic variation', () => {
    const sinkA = new RecordingIceSink();
    const sinkB = new RecordingIceSink();
    emitIndoorIceBoulder(sinkA, 2, 0, 3, palette);
    emitIndoorIceBoulder(sinkB, 5, 0, 3, palette);

    assertValidFaces(
      sinkA.faces,
      { minX: 2.08, maxX: 2.92, minY: 0, maxY: 0.90, minZ: 3.08, maxZ: 3.92 },
      ICE_UV_BAND,
    );
    assertValidFaces(
      sinkB.faces,
      { minX: 5.08, maxX: 5.92, minY: 0, maxY: 0.90, minZ: 3.08, maxZ: 3.92 },
      ICE_UV_BAND,
    );

    // 8-sided main crystal (3 tiers + apex = 56 tris) + two 5-sided flanking shards (25 tris each) = 106 tris
    expect(sinkA.faces).toHaveLength(106);

    const roles = new Set(sinkA.faces.map((f) => f.role));
    expect(roles.has('crystalPeak')).toBe(true);
    expect(roles.has('crystalRim')).toBe(true);
    expect(roles.has('crystalCyan')).toBe(true);
    expect(roles.has('crystalCore') || roles.has('crystalShadow')).toBe(true);

    // Blue-dominant cold palette from base shadow through icy peak
    for (const f of sinkA.faces) {
      expect(f.b).toBeGreaterThanOrEqual(f.r);
    }

    // Main peak reaches above waist/eye horizon (0.74..0.85m) while staying well below ceiling (2.02m)
    const maxYA = Math.max(...sinkA.faces.flatMap((f) => f.verts.map((v) => v.y)));
    const maxYB = Math.max(...sinkB.faces.flatMap((f) => f.verts.map((v) => v.y)));
    expect(maxYA).toBeGreaterThanOrEqual(0.73);
    expect(maxYA).toBeLessThanOrEqual(0.86);
    expect(maxYA).not.toBeCloseTo(maxYB, 3);
  });
});

interface RecordedWalkableFace {
  verts: Array<{ x: number; y: number; z: number; ao: number }>;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  g: number;
  b: number;
  uvScale: number;
  layer: WalkableIceLayer;
}

class RecordingWalkableIceSink implements WalkableIceSink {
  faces: RecordedWalkableFace[] = [];

  quad(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    x3: number, y3: number, z3: number, ao3: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    uvScale: number,
    layer: WalkableIceLayer,
  ): void {
    this.faces.push({
      verts: [
        { x: x0, y: y0, z: z0, ao: ao0 },
        { x: x1, y: y1, z: z1, ao: ao1 },
        { x: x2, y: y2, z: z2, ao: ao2 },
        { x: x3, y: y3, z: z3, ao: ao3 },
      ],
      nx, ny, nz, r, g, b, uvScale, layer,
    });
  }

  tri(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    uvScale: number,
    layer: WalkableIceLayer,
  ): void {
    this.faces.push({
      verts: [
        { x: x0, y: y0, z: z0, ao: ao0 },
        { x: x1, y: y1, z: z1, ao: ao1 },
        { x: x2, y: y2, z: z2, ao: ao2 },
      ],
      nx, ny, nz, r, g, b, uvScale, layer,
    });
  }
}

function assertWalkableWinding(faces: readonly RecordedWalkableFace[]): void {
  expect(faces.length).toBeGreaterThan(0);
  for (const f of faces) {
    expect(Math.hypot(f.nx, f.ny, f.nz)).toBeCloseTo(1, 4);
    const [a, b, c] = f.verts;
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
    expect(glen).toBeGreaterThan(1e-7);
    expect((gx * f.nx + gy * f.ny + gz * f.nz) / glen).toBeGreaterThan(0.99);
  }
}

describe('walkable ice classification and geometry', () => {
  it('classifies only verified Sootopolis Gym and Shoal Cave ice tiles while excluding stairs, exits, water, foreign tiles, and ordinary caves', () => {
    // Sootopolis Gym 1F walkable ice states
    expect(classifyWalkableIceTile('sootopolis_gym', 0x20d, 0, 0x26, false, false)).toBe('intact');
    expect(classifyWalkableIceTile('sootopolis_gym', 0x215, 0, 0x26, false, false)).toBe('intact');
    expect(classifyWalkableIceTile('sootopolis_gym', 0x20f, 0, 0x47, false, false)).toBe('bridge');
    expect(classifyWalkableIceTile('sootopolis_gym', 0x20e, 0, 0x27, false, false)).toBe('cracked');
    expect(classifyWalkableIceTile('sootopolis_gym', 0x206, 0, 0x66, false, false)).toBe('broken');
    // Solid, foreign, stairs, exits, B1F marble floor stay excluded
    expect(classifyWalkableIceTile('sootopolis_gym', 0x20d, 1, 0x26, false, false)).toBeNull();
    expect(classifyWalkableIceTile('sootopolis_gym', 0x20d, 0, 0x26, true, false)).toBeNull();
    expect(classifyWalkableIceTile('sootopolis_gym', 0x207, 0, 0x00, false, false)).toBeNull();
    expect(classifyWalkableIceTile('sootopolis_gym', 0x21c, 0, 0x61, false, false)).toBeNull();
    expect(classifyWalkableIceTile('sootopolis_gym', 0x006, 0, 0x65, false, false)).toBeNull();
    expect(classifyWalkableIceTile('sootopolis_gym', 0x211, 0, 0x00, false, false)).toBeNull();

    // Shoal Cave ice room
    expect(classifyWalkableIceTile('cave', 0x38d, 0, 0x20, false, true)).toBe('intact');
    for (const snowMt of SHOAL_CAVE_SNOW_FLOOR_TILES) {
      const beh = snowMt === 0x28f ? 0x00 : 0x08;
      expect(classifyWalkableIceTile('cave', snowMt, 0, beh, false, true)).toBe('snow');
      expect(classifyWalkableIceTile('cave', snowMt, 1, beh, false, true)).toBeNull();
    }
    // Ordinary caves, water, ladders, and other tilesets stay untouched
    expect(classifyWalkableIceTile('cave', 0x201, 0, 0x08, false, true)).toBeNull();
    expect(classifyWalkableIceTile('cave', 0x211, 0, 0x08, false, true)).toBeNull();
    expect(classifyWalkableIceTile('cave', 0x37f, 0, 0x61, false, true)).toBeNull();
    expect(classifyWalkableIceTile('cave', 0x19e, 0, 0x17, false, true)).toBeNull();
    expect(classifyWalkableIceTile('cable_club', 0x2c7, 0, 0x20, false, false)).toBeNull();
    expect(classifyWalkableIceTile('fortree_gym', 0x20d, 0, 0x26, false, false)).toBeNull();
  });

  it('emits visually distinct intact, bridge, cracked, broken, and cave snow geometry with outward CCW normals', () => {
    const intact = new RecordingWalkableIceSink();
    const bridge = new RecordingWalkableIceSink();
    const cracked = new RecordingWalkableIceSink();
    const broken = new RecordingWalkableIceSink();
    const snow = new RecordingWalkableIceSink();

    emitWalkableIceTile(intact, 'intact', 1, 0, 2, 1, 1, 1, 1, false);
    emitWalkableIceTile(bridge, 'bridge', 2, 0, 2, 1, 1, 1, 1, false);
    emitWalkableIceTile(cracked, 'cracked', 3, 0, 2, 1, 1, 1, 1, false);
    emitWalkableIceTile(broken, 'broken', 4, 0, 2, 1, 1, 1, 1, false);
    emitWalkableIceTile(snow, 'snow', 5, 0, 2, 1, 1, 1, 1, true);

    for (const s of [intact, bridge, cracked, broken, snow]) {
      assertWalkableWinding(s.faces);
    }

    // Distinct cool cyan tints separating intact, brighter bridge, cooler cracked, and paler snow.
    expect(getWalkableIceTint('bridge', false)[0]).toBeGreaterThan(getWalkableIceTint('intact', false)[0]);
    expect(getWalkableIceTint('intact', false)[1]).toBeGreaterThan(getWalkableIceTint('cracked', false)[1]);
    expect(getWalkableIceTint('snow', true)[0]).toBeGreaterThan(getWalkableIceTint('intact', true)[0]);

    // Cracked emits matte dark fissures above the ice base; broken opens a recessed pit below y=0.
    expect(cracked.faces.some((f) => f.layer === 'matte' && f.r < 0.08 && f.verts[0].y > 0.002)).toBe(true);
    expect(broken.faces.some((f) => f.layer === 'matte' && f.verts.some((v) => v.y <= -WALKABLE_ICE_PIT_DEPTH + 1e-4))).toBe(true);
    // Inward pit wall normals point toward hole center (4.5, 2.5).
    for (const f of broken.faces.filter((face) => Math.abs(face.ny) < 0.1)) {
      const mx = f.verts.reduce((s, v) => s + v.x, 0) / f.verts.length;
      const mz = f.verts.reduce((s, v) => s + v.z, 0) / f.verts.length;
      expect(f.nx * (4.5 - mx) + f.nz * (2.5 - mz)).toBeGreaterThan(0);
    }
    // Cave snow stays continuous (1 quad) without indoor puzzle pane borders.
    expect(snow.faces).toHaveLength(1);
    expect(bridge.faces).toHaveLength(5);
    expect(intact.faces).toHaveLength(5);
  });
});
