// Original procedural geometry and verified semantic tile rules for indoor
// ice platform edges and faceted ice boulders in the hybrid WebGL renderer.
// Purely synthesized beveled/faceted meshes anchored to existing solid cells;
// zero borrowed or copied artwork, game content, characters, or music.

export type IndoorIceKind = 'edge' | 'boulder';

export type WalkableIceState = 'intact' | 'bridge' | 'cracked' | 'broken' | 'snow';

export type WalkableIceLayer = 'ice' | 'matte';

export interface WalkableIceSink {
  quad(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    x3: number, y3: number, z3: number, ao3: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    uvScale: number,
    layer: WalkableIceLayer,
  ): void;
  tri(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    uvScale: number,
    layer: WalkableIceLayer,
  ): void;
}

export type IndoorIceEdgeRole =
  | 'rim'
  | 'bevelS'
  | 'bevelE'
  | 'bevelW'
  | 'cornerSE'
  | 'cornerSW'
  | 'pierW'
  | 'pierE';

export type IndoorIcePartRole =
  | 'groove'
  | 'plinth'
  | 'lilacBand'
  | 'lilacHi'
  | 'bevelFace'
  | 'rim'
  | 'cap'
  | 'highlight'
  | 'crystalShadow'
  | 'crystalCore'
  | 'crystalMid'
  | 'crystalCyan'
  | 'crystalRim'
  | 'crystalPeak';

export type LinearPaint = readonly [number, number, number];

export interface IndoorIcePalette {
  readonly groove: LinearPaint;
  readonly plinth: LinearPaint;
  readonly lilacBand: LinearPaint;
  readonly lilacHi: LinearPaint;
  readonly bevelFace: LinearPaint;
  readonly rim: LinearPaint;
  readonly cap: LinearPaint;
  readonly highlight: LinearPaint;
  readonly crystalShadow: LinearPaint;
  readonly crystalCore: LinearPaint;
  readonly crystalMid: LinearPaint;
  readonly crystalCyan: LinearPaint;
  readonly crystalRim: LinearPaint;
  readonly crystalPeak: LinearPaint;
}

export interface IndoorIceTilesetRule {
  readonly boulders: ReadonlySet<number>;
  readonly edgeRoles: ReadonlyMap<number, IndoorIceEdgeRole>;
  readonly palette: IndoorIcePalette;
}

export interface IndoorIceCellInput {
  mt: number;
  col: number;
  beh: number;
  kind: string;
}

export interface IndoorIceNeighbors {
  hasN: boolean;
  hasS: boolean;
  hasE: boolean;
  hasW: boolean;
  solidN: boolean;
  solidS: boolean;
  solidE: boolean;
  solidW: boolean;
  edgeRoleN: IndoorIceEdgeRole | null;
  edgeRoleS: IndoorIceEdgeRole | null;
  edgeRoleE: IndoorIceEdgeRole | null;
  edgeRoleW: IndoorIceEdgeRole | null;
  occludedAll: boolean;
}

export interface IndoorIceQuadSink {
  quad(
    x0: number, y0: number, z0: number,
    nx0: number, ny0: number, nz0: number,
    u0: number, v0: number, ao0: number,
    x1: number, y1: number, z1: number,
    nx1: number, ny1: number, nz1: number,
    u1: number, v1: number, ao1: number,
    x2: number, y2: number, z2: number,
    nx2: number, ny2: number, nz2: number,
    u2: number, v2: number, ao2: number,
    x3: number, y3: number, z3: number,
    nx3: number, ny3: number, nz3: number,
    u3: number, v3: number, ao3: number,
    r: number, g: number, b: number,
    role: IndoorIcePartRole,
  ): void;
  tri(
    x0: number, y0: number, z0: number,
    nx0: number, ny0: number, nz0: number,
    u0: number, v0: number, ao0: number,
    x1: number, y1: number, z1: number,
    nx1: number, ny1: number, nz1: number,
    u1: number, v1: number, ao1: number,
    x2: number, y2: number, z2: number,
    nx2: number, ny2: number, nz2: number,
    u2: number, v2: number, ao2: number,
    r: number, g: number, b: number,
    role: IndoorIcePartRole,
  ): void;
}

// Modeled platform curb height stays above eye height (0.72m) so rims read
// unmistakably solid while leaving generous upper room volume and sight lines.
export const ICE_PLATFORM_HEIGHT = 0.92;

// Mask values returned by detectIndoorIceMask.
export const ICE_MASK_NONE = 0;
export const ICE_MASK_EDGE = 1;
export const ICE_MASK_BOULDER = 2;

// Verified semantic metatile roles from gTileset_SootopolisGym layout/attribute
// metadata (strictly solid col=1, beh=0x00). Excludes walkable ice/bridge tiles
// (0x20d/0x215/0x20e/0x20f/0x207), stairs (0x21c/0x214), exits (0x006/0x007),
// statues (0x21f/0x217), waterfalls (0x268..0x279), outer walls (0x208/0x210/0x218/0x220),
// and unverified B1F layout IDs.
const SOOTOPOLIS_GYM_ICE_PALETTE: IndoorIcePalette = {
  groove: [0.105, 0.135, 0.235],
  plinth: [0.215, 0.265, 0.390],
  lilacBand: [0.295, 0.245, 0.445],
  lilacHi: [0.500, 0.490, 0.660],
  bevelFace: [0.355, 0.400, 0.525],
  rim: [0.435, 0.490, 0.620],
  cap: [0.590, 0.660, 0.790],
  highlight: [0.710, 0.800, 0.930],
  crystalShadow: [0.032, 0.095, 0.250],
  crystalCore: [0.062, 0.215, 0.485],
  crystalMid: [0.125, 0.390, 0.695],
  crystalCyan: [0.245, 0.610, 0.855],
  crystalRim: [0.560, 0.840, 0.975],
  crystalPeak: [0.785, 0.945, 1.000],
};

const SOOTOPOLIS_GYM_EDGE_ROLES = new Map<number, IndoorIceEdgeRole>([
  // Top coping rims & outer corners
  [0x239, 'rim'],
  [0x23c, 'rim'],
  [0x241, 'rim'],
  [0x244, 'rim'],
  [0x249, 'rim'],
  [0x24a, 'rim'],
  [0x24c, 'rim'],
  [0x24e, 'rim'],
  [0x254, 'rim'],
  [0x258, 'rim'],
  [0x259, 'rim'],
  [0x25b, 'rim'],
  [0x260, 'rim'],
  [0x261, 'rim'],
  [0x262, 'rim'],
  // Inner terraced bevel faces
  [0x250, 'bevelS'],
  [0x252, 'bevelS'],
  [0x255, 'bevelS'],
  [0x256, 'bevelS'],
  [0x25c, 'bevelS'],
  [0x24d, 'bevelE'],
  [0x248, 'bevelW'],
  // Concave diagonal miter corners
  [0x245, 'cornerSE'],
  [0x240, 'cornerSW'],
  // Corridor gate piers flanking narrow ice bridges
  [0x23a, 'pierW'],
  [0x242, 'pierW'],
  [0x23b, 'pierE'],
  [0x243, 'pierE'],
]);

// Verified metatile behaviors for walkable ice states (include/constants/metatile_behaviors.h).
const MB_CAVE_BEH = 0x08;
const MB_ICE_BEH = 0x20;
const MB_THIN_ICE_BEH = 0x26;
const MB_CRACKED_ICE_BEH = 0x27;
const MB_SLIDE_SOUTH_BEH = 0x47;
const MB_CRACKED_FLOOR_HOLE_BEH = 0x66;

// Verified exclusive floor tiles of ShoalCave_LowTideIceRoom_Layout within gTileset_Cave
// (absent from all other cave layouts, keeping ordinary caves and water untouched).
// 0x38d (beh=0x20 MB_ICE) is handled via behavior check above; these cover the room's
// frosty packed-snow floor (beh=0x08) and the 5 ice-field stop patches (0x28f, beh=0x00).
export const SHOAL_CAVE_SNOW_FLOOR_TILES: ReadonlySet<number> = new Set([
  0x28f,
  0x379,
  0x381,
  0x383,
  0x385,
  0x387,
  0x38c,
  0x38e,
  0x38f,
]);

const WALKABLE_ICE_TINTS: Readonly<Record<'indoor' | 'cave', Readonly<Record<WalkableIceState, LinearPaint>>>> = {
  indoor: {
    intact: [0.66, 0.92, 0.99],
    bridge: [0.84, 0.98, 1.00],
    cracked: [0.42, 0.70, 0.84],
    broken: [0.34, 0.60, 0.76],
    snow: [0.76, 0.92, 1.00],
  },
  cave: {
    // Deeper cool cyan-blue offsets the warm cave lantern so ice stays visibly icy.
    intact: [0.48, 0.84, 1.00],
    bridge: [0.68, 0.94, 1.00],
    cracked: [0.34, 0.64, 0.82],
    broken: [0.28, 0.56, 0.76],
    snow: [0.76, 0.92, 1.00],
  },
};

export const WALKABLE_ICE_PIT_DEPTH = 0.34;

export function classifyWalkableIceTile(
  secondaryKey: string,
  mt: number,
  col: number,
  beh: number,
  isForeign: boolean,
  isCave: boolean,
): WalkableIceState | null {
  if (isForeign || col !== 0) return null;
  const id = mt & 0x3ff;
  if (!isCave && secondaryKey === 'sootopolis_gym') {
    if (beh === MB_THIN_ICE_BEH) return 'intact';
    if (beh === MB_SLIDE_SOUTH_BEH) return 'bridge';
    if (beh === MB_CRACKED_ICE_BEH) return 'cracked';
    if (beh === MB_CRACKED_FLOOR_HOLE_BEH) return 'broken';
    return null;
  }
  if (isCave && secondaryKey === 'cave') {
    if (beh === MB_ICE_BEH) return 'intact';
    if (
      SHOAL_CAVE_SNOW_FLOOR_TILES.has(id) &&
      (beh === MB_CAVE_BEH || (beh === 0 && id === 0x28f))
    ) {
      return 'snow';
    }
    return null;
  }
  return null;
}

export function getWalkableIceTint(state: WalkableIceState, isCave: boolean): LinearPaint {
  return WALKABLE_ICE_TINTS[isCave ? 'cave' : 'indoor'][state];
}

function projectSquareRadius(angle: number): number {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return 0.5 / Math.max(c, s, 1e-5);
}

function emitRibbonQuad(
  sink: WalkableIceSink,
  ax: number, az: number,
  bx: number, bz: number,
  halfW: number,
  y: number,
  paint: LinearPaint,
  ao: number,
  layer: WalkableIceLayer,
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len <= 1e-5) return;
  // Right-hand perpendicular in X-right / Z-down space gives +Y normal for (a-p, b-p, b+p, a+p).
  const px = (dz / len) * halfW;
  const pz = (-dx / len) * halfW;
  sink.quad(
    ax - px, y, az - pz, ao,
    bx - px, y, bz - pz, ao,
    bx + px, y, bz + pz, ao,
    ax + px, y, az + pz, ao,
    0, 1, 0,
    paint[0], paint[1], paint[2],
    layer === 'ice' ? 0.55 : 0,
    layer,
  );
}

/**
 * Emits original procedural walkable ice surface geometry inside `[x, x+1] x [z, z+1]`,
 * distinguishing intact panes, narrow bridge chutes, cracked fracture webs, open broken pits,
 * and continuous frosted cave snow-ice without altering collision or navigation.
 */
export function emitWalkableIceTile(
  sink: WalkableIceSink,
  state: WalkableIceState,
  x: number,
  ySurf: number,
  z: number,
  ao00: number,
  ao10: number,
  ao11: number,
  ao01: number,
  isCave: boolean,
  skipSurfaceDetail = false,
): void {
  const base = getWalkableIceTint(state, isCave);
  const uvScale = state === 'snow' ? 0.34 : 0.5;

  if (state !== 'broken') {
    sink.quad(
      x, ySurf, z + 1, ao01,
      x + 1, ySurf, z + 1, ao11,
      x + 1, ySurf, z, ao10,
      x, ySurf, z, ao00,
      0, 1, 0,
      base[0], base[1], base[2],
      uvScale,
      'ice',
    );
  }
  if (skipSurfaceDetail) return;

  const avgAo = (ao00 + ao10 + ao11 + ao01) * 0.25;
  const cx = x + 0.5;
  const cz = z + 0.5;

  if (state === 'intact' && !isCave) {
    // Whisper-subtle pane bevel framing individual crackable thin-ice squares in the gym.
    const yRim = ySurf + 0.0025;
    const edge = 0.018;
    const rimPaint: LinearPaint = [0.22, 0.58, 0.74];
    sink.quad(x, yRim, z + edge, avgAo, x + 1, yRim, z + edge, avgAo, x + 1, yRim, z, avgAo, x, yRim, z, avgAo, 0, 1, 0, rimPaint[0], rimPaint[1], rimPaint[2], 0.5, 'ice');
    sink.quad(x, yRim, z + 1, avgAo, x + 1, yRim, z + 1, avgAo, x + 1, yRim, z + 1 - edge, avgAo, x, yRim, z + 1 - edge, avgAo, 0, 1, 0, rimPaint[0], rimPaint[1], rimPaint[2], 0.5, 'ice');
    sink.quad(x, yRim, z + 1 - edge, avgAo, x + edge, yRim, z + 1 - edge, avgAo, x + edge, yRim, z + edge, avgAo, x, yRim, z + edge, avgAo, 0, 1, 0, rimPaint[0], rimPaint[1], rimPaint[2], 0.5, 'ice');
    sink.quad(x + 1 - edge, yRim, z + 1 - edge, avgAo, x + 1, yRim, z + 1 - edge, avgAo, x + 1, yRim, z + edge, avgAo, x + 1 - edge, yRim, z + edge, avgAo, 0, 1, 0, rimPaint[0], rimPaint[1], rimPaint[2], 0.5, 'ice');
    return;
  }

  if (state === 'bridge') {
    // Twin frosted side curbs keep narrow corridor ice bridges clearly legible against thin ice.
    const yRail = ySurf + 0.003;
    const railW = 0.07;
    const railPaint: LinearPaint = [0.76, 0.94, 1.00];
    const linePaint: LinearPaint = [0.24, 0.62, 0.80];
    sink.quad(x, yRail, z + 1, avgAo, x + railW, yRail, z + 1, avgAo, x + railW, yRail, z, avgAo, x, yRail, z, avgAo, 0, 1, 0, railPaint[0], railPaint[1], railPaint[2], 0.5, 'ice');
    sink.quad(x + 1 - railW, yRail, z + 1, avgAo, x + 1, yRail, z + 1, avgAo, x + 1, yRail, z, avgAo, x + 1 - railW, yRail, z, avgAo, 0, 1, 0, railPaint[0], railPaint[1], railPaint[2], 0.5, 'ice');
    sink.quad(x + railW, yRail, z + 1, avgAo, x + railW + 0.022, yRail, z + 1, avgAo, x + railW + 0.022, yRail, z, avgAo, x + railW, yRail, z, avgAo, 0, 1, 0, linePaint[0], linePaint[1], linePaint[2], 0.5, 'ice');
    sink.quad(x + 1 - railW - 0.022, yRail, z + 1, avgAo, x + 1 - railW, yRail, z + 1, avgAo, x + 1 - railW, yRail, z, avgAo, x + 1 - railW - 0.022, yRail, z, avgAo, 0, 1, 0, linePaint[0], linePaint[1], linePaint[2], 0.5, 'ice');
    return;
  }

  if (state === 'cracked') {
    const s0 = hashCell(x, z, 71);
    const s1 = hashCell(x, z, 113);
    const ox = cx + (s0 - 0.5) * 0.14;
    const oz = cz + (s1 - 0.5) * 0.14;
    const crackDark: LinearPaint = [0.035, 0.125, 0.255];
    const chipLight: LinearPaint = [0.76, 0.94, 1.00];
    const yCrack = ySurf + 0.004;
    const yChip = ySurf + 0.003;
    const clampX = (v: number) => Math.max(x + 0.03, Math.min(x + 0.97, v));
    const clampZ = (v: number) => Math.max(z + 0.03, Math.min(z + 0.97, v));

    const spokes = 5;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + s0 * Math.PI * 2;
      const midR = 0.21 + hashCell(x + i, z, 131) * 0.08;
      const endR = 0.42 + hashCell(x, z + i, 157) * 0.07;
      const kink = (hashCell(x + i, z + i, 179) - 0.5) * 0.45;
      const mx = clampX(ox + Math.cos(a + kink) * midR);
      const mz = clampZ(oz + Math.sin(a + kink) * midR);
      const ex = clampX(ox + Math.cos(a - kink * 0.35) * endR);
      const ez = clampZ(oz + Math.sin(a - kink * 0.35) * endR);

      emitRibbonQuad(sink, ox, oz, mx, mz, 0.032, yChip, chipLight, 1.0, 'ice');
      emitRibbonQuad(sink, mx, mz, ex, ez, 0.024, yChip, chipLight, 1.0, 'ice');
      emitRibbonQuad(sink, ox, oz, mx, mz, 0.017, yCrack, crackDark, 0.95, 'matte');
      emitRibbonQuad(sink, mx, mz, ex, ez, 0.012, yCrack, crackDark, 0.95, 'matte');

      if (i % 2 === 0) {
        const ba = a + (i === 0 ? 0.65 : -0.68);
        const bx = clampX(mx + Math.cos(ba) * 0.17);
        const bz = clampZ(mz + Math.sin(ba) * 0.17);
        emitRibbonQuad(sink, mx, mz, bx, bz, 0.019, yChip, chipLight, 1.0, 'ice');
        emitRibbonQuad(sink, mx, mz, bx, bz, 0.009, yCrack, crackDark, 0.95, 'matte');
      }
    }
    return;
  }

  if (state === 'broken') {
    // Open jagged ice hole: fractured collar ring + vertical ice-thickness pit walls + abyssal cap.
    const sides = 8;
    const yPit = ySurf - WALKABLE_ICE_PIT_DEPTH;
    const rimPaint: LinearPaint = [0.84, 0.96, 1.00];
    const wallPaint: LinearPaint = [0.06, 0.21, 0.38];
    const pitPaint: LinearPaint = [0.015, 0.035, 0.075];
    const outerPts: Vec2[] = [];
    const innerPts: Vec2[] = [];
    const lipPts: Vec2[] = [];
    const outerAo: number[] = [];

    for (let i = 0; i < sides; i++) {
      // Decreasing angle sweeps CCW around +Y in X-right / Z-down space so normals face +Y.
      const angle = -(i / sides) * Math.PI * 2;
      const rSq = projectSquareRadius(angle);
      const ox = cx + Math.cos(angle) * rSq;
      const oz = cz + Math.sin(angle) * rSq;
      outerPts.push([ox, oz]);
      outerAo.push(
        mix(
          mix(ao00, ao10, ox - x),
          mix(ao01, ao11, ox - x),
          oz - z,
        ),
      );
      const rHole = 0.31 + hashCell(x + i * 3, z - i, 193) * 0.075;
      innerPts.push([cx + Math.cos(angle) * rHole, cz + Math.sin(angle) * rHole]);
      lipPts.push([cx + Math.cos(angle) * (rHole + 0.042), cz + Math.sin(angle) * (rHole + 0.042)]);
    }

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const o0 = outerPts[i];
      const o1 = outerPts[j];
      const l0 = lipPts[i];
      const l1 = lipPts[j];
      const p0 = innerPts[i];
      const p1 = innerPts[j];

      // Outer fractured ice collar
      sink.quad(
        o0[0], ySurf, o0[1], outerAo[i],
        o1[0], ySurf, o1[1], outerAo[j],
        l1[0], ySurf, l1[1], avgAo * 0.92,
        l0[0], ySurf, l0[1], avgAo * 0.92,
        0, 1, 0,
        base[0], base[1], base[2],
        0.5,
        'ice',
      );
      // Pale broken ice lip bevel right at the hole rim (true sloped normal catches glancing light)
      const lipY0 = ySurf + 0.002;
      const lipY1 = ySurf - 0.012;
      const eax = l1[0] - l0[0];
      const eaz = l1[1] - l0[1];
      const ebx = p0[0] - l0[0];
      const eby = lipY1 - lipY0;
      const ebz = p0[1] - l0[1];
      const ln = normalize3(-eaz * eby, eaz * ebx - eax * ebz, eax * eby);
      sink.quad(
        l0[0], lipY0, l0[1], 1.0,
        l1[0], lipY0, l1[1], 1.0,
        p1[0], lipY1, p1[1], 0.96,
        p0[0], lipY1, p0[1], 0.96,
        ln[0], ln[1], ln[2],
        rimPaint[0], rimPaint[1], rimPaint[2],
        0.5,
        'ice',
      );

      // Inward-facing vertical ice wall descending into the hole
      const wn = normalize3(p1[1] - p0[1], 0, p0[0] - p1[0]);
      sink.quad(
        p1[0], yPit, p1[1], 0.35,
        p0[0], yPit, p0[1], 0.35,
        p0[0], ySurf - 0.012, p0[1], 0.95,
        p1[0], ySurf - 0.012, p1[1], 0.95,
        wn[0], wn[1], wn[2],
        wallPaint[0], wallPaint[1], wallPaint[2],
        0,
        'matte',
      );

      // Dark abyssal hole floor sealing the bottom cleanly
      sink.tri(
        cx, yPit, cz, 1.0,
        p0[0], yPit, p0[1], 1.0,
        p1[0], yPit, p1[1], 1.0,
        0, 1, 0,
        pitPaint[0], pitPaint[1], pitPaint[2],
        0,
        'matte',
      );
    }
  }
}

export const INDOOR_ICE_RULES: Readonly<Record<string, IndoorIceTilesetRule>> = {
  sootopolis_gym: {
    boulders: new Set([0x203, 0x216]),
    edgeRoles: SOOTOPOLIS_GYM_EDGE_ROLES,
    palette: SOOTOPOLIS_GYM_ICE_PALETTE,
  },
};

// Keep platform-edge UVs inside plank 4 of stylizedMaterials.wall (rows=8, seam fy<0.1)
// so surfaces get smooth matte frosted-stone grain with zero clapboard seams.
const SAFE_WALL_V_MIN = 0.545;
const SAFE_WALL_V_MAX = 0.585;

// Keep boulder UVs strictly inside tile (0,0) of stylizedMaterials.interiorFloor
// (tiles=4, seam fx<0.04 || fy<0.04) so crystal faces get satin sheen (roughness=0.54)
// with zero tile-grid seams.
const SAFE_ICE_UV_MIN = 0.06;
const SAFE_ICE_UV_MAX = 0.22;

const PIER_OUTER_CLEARANCE = 0.22;
const PIER_CORNER_CHAMFER = 0.11;

interface ProfileStation {
  y: number;
  rimInset: number;
  bevelInset: number;
  ao: number;
  role: IndoorIcePartRole;
}

const EDGE_PROFILE: readonly ProfileStation[] = [
  { y: 0.000, rimInset: 0.028, bevelInset: 0.035, ao: 0.50, role: 'groove' },
  { y: 0.045, rimInset: 0.028, bevelInset: 0.035, ao: 0.64, role: 'groove' },
  { y: 0.050, rimInset: 0.016, bevelInset: 0.020, ao: 0.72, role: 'plinth' },
  { y: 0.145, rimInset: 0.018, bevelInset: 0.040, ao: 0.86, role: 'plinth' },
  { y: 0.195, rimInset: 0.064, bevelInset: 0.145, ao: 1.00, role: 'lilacHi' },
  { y: 0.295, rimInset: 0.068, bevelInset: 0.165, ao: 0.82, role: 'lilacBand' },
  { y: 0.330, rimInset: 0.094, bevelInset: 0.205, ao: 0.56, role: 'groove' },
  { y: 0.375, rimInset: 0.064, bevelInset: 0.215, ao: 0.98, role: 'lilacHi' },
  { y: 0.655, rimInset: 0.088, bevelInset: 0.385, ao: 0.92, role: 'bevelFace' },
  { y: 0.715, rimInset: 0.090, bevelInset: 0.405, ao: 0.78, role: 'lilacBand' },
  { y: 0.765, rimInset: 0.018, bevelInset: 0.350, ao: 0.92, role: 'rim' },
  { y: 0.860, rimInset: 0.018, bevelInset: 0.350, ao: 1.00, role: 'cap' },
  { y: 0.920, rimInset: 0.078, bevelInset: 0.420, ao: 1.12, role: 'highlight' },
];

type Vec2 = readonly [number, number];
type Vec3 = readonly [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hashCell(x: number, z: number, salt = 0): number {
  let n = Math.imul(x + 23, 374761393) + Math.imul(z + 41, 668265263) + Math.imul(salt, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function safeWallV(t: number): number {
  return mix(SAFE_WALL_V_MIN, SAFE_WALL_V_MAX, clamp01(t));
}

function safeIceUv(t: number): number {
  return mix(SAFE_ICE_UV_MIN, SAFE_ICE_UV_MAX, clamp01(t));
}

function paintOfRole(palette: IndoorIcePalette, role: IndoorIcePartRole): LinearPaint {
  return palette[role];
}

function varyPaint(base: LinearPaint, gain: number, coolShift: number): LinearPaint {
  return [
    clamp01(base[0] * gain * (1 - coolShift * 0.45)),
    clamp01(base[1] * gain * (1 - coolShift * 0.12)),
    clamp01(base[2] * gain * (1 + coolShift * 0.35)),
  ];
}

function blendPaint(a: LinearPaint, b: LinearPaint, t: number): LinearPaint {
  const k = clamp01(t);
  return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
}

export function getIndoorIceRule(secondaryKey: string): IndoorIceTilesetRule | null {
  return INDOOR_ICE_RULES[secondaryKey] ?? null;
}

export function classifyIndoorIceTile(
  secondaryKey: string,
  mt: number,
  col: number,
  beh: number,
  isForeign: boolean,
): IndoorIceKind | null {
  if (isForeign || col === 0 || beh !== 0) return null;
  const rule = getIndoorIceRule(secondaryKey);
  if (!rule) return null;
  const id = mt & 0x3ff;
  if (rule.boulders.has(id)) return 'boulder';
  if (rule.edgeRoles.has(id)) return 'edge';
  return null;
}

export function getIndoorIceEdgeRole(secondaryKey: string, mt: number): IndoorIceEdgeRole | null {
  const rule = getIndoorIceRule(secondaryKey);
  if (!rule) return null;
  return rule.edgeRoles.get(mt & 0x3ff) ?? null;
}

/**
 * Computes per-cell ice feature mask (0=none, 1=platform edge, 2=ice boulder)
 * strictly for existing solid indoorWall cells in verified tilesets.
 */
export function detectIndoorIceMask(
  cells: readonly IndoorIceCellInput[],
  w: number,
  h: number,
  secondaryKey: string,
  isForeignTile: Uint8Array,
  isIndoor: boolean,
): Uint8Array {
  const mask = new Uint8Array(w * h);
  if (!isIndoor || !getIndoorIceRule(secondaryKey)) return mask;
  for (let i = 0; i < cells.length; i++) {
    if (isForeignTile[i] !== 0) continue;
    const c = cells[i];
    if (c.kind !== 'indoorWall' || c.col === 0 || c.beh !== 0) continue;
    const iceKind = classifyIndoorIceTile(secondaryKey, c.mt, c.col, c.beh, false);
    if (iceKind === 'edge') mask[i] = ICE_MASK_EDGE;
    else if (iceKind === 'boulder') mask[i] = ICE_MASK_BOULDER;
  }
  return mask;
}

export function resolveIndoorIceNeighbors(
  cells: readonly IndoorIceCellInput[],
  iceMask: Uint8Array,
  w: number,
  h: number,
  x: number,
  z: number,
  secondaryKey: string,
): IndoorIceNeighbors {
  const check = (nx: number, nz: number) => {
    if (nx < 0 || nz < 0 || nx >= w || nz >= h) {
      return { hasEdge: true, solid: true, role: null as IndoorIceEdgeRole | null };
    }
    const idx = nz * w + nx;
    const c = cells[idx];
    const isEdge = iceMask[idx] === ICE_MASK_EDGE;
    const isWall = c.mt === 0x03ff || (c.kind === 'indoorWall' && iceMask[idx] === ICE_MASK_NONE);
    return {
      hasEdge: isEdge,
      solid: isEdge || isWall,
      role: isEdge ? getIndoorIceEdgeRole(secondaryKey, c.mt) : null,
    };
  };
  const n = check(x, z - 1);
  const s = check(x, z + 1);
  const e = check(x + 1, z);
  const west = check(x - 1, z);
  // Check all 8 neighbors so concave miter corners (e.g. 0x245/0x240) remain visible
  // when only their diagonal neighbor is open ice, or when a neighbor's bevel recesses.
  let occludedAll = true;
  for (let dz = -1; dz <= 1 && occludedAll; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      if (!check(x + dx, z + dz).solid) {
        occludedAll = false;
        break;
      }
    }
  }
  return {
    hasN: n.hasEdge,
    hasS: s.hasEdge,
    hasE: e.hasEdge,
    hasW: west.hasEdge,
    solidN: n.solid,
    solidS: s.solid,
    solidE: e.solid,
    solidW: west.solid,
    edgeRoleN: n.role,
    edgeRoleS: s.role,
    edgeRoleE: e.role,
    edgeRoleW: west.role,
    occludedAll,
  };
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len <= 1e-6) return [0, 1, 0];
  return [x / len, y / len, z / len];
}

function emitFacetQuad(
  sink: IndoorIceQuadSink,
  p0: Vec3, ao0: number, u0: number, v0: number,
  p1: Vec3, ao1: number, u1: number, v1: number,
  p2: Vec3, ao2: number, u2: number, v2: number,
  p3: Vec3, ao3: number, u3: number, v3: number,
  paint: LinearPaint,
  role: IndoorIcePartRole,
): void {
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p3[0] - p0[0];
  const by = p3[1] - p0[1];
  const bz = p3[2] - p0[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;
  sink.quad(
    p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, ao0,
    p1[0], p1[1], p1[2], nx, ny, nz, u1, v1, ao1,
    p2[0], p2[1], p2[2], nx, ny, nz, u2, v2, ao2,
    p3[0], p3[1], p3[2], nx, ny, nz, u3, v3, ao3,
    paint[0], paint[1], paint[2],
    role,
  );
}

function emitFacetTri(
  sink: IndoorIceQuadSink,
  p0: Vec3, ao0: number, u0: number, v0: number,
  p1: Vec3, ao1: number, u1: number, v1: number,
  p2: Vec3, ao2: number, u2: number, v2: number,
  paint: LinearPaint,
  role: IndoorIcePartRole,
): void {
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;
  sink.tri(
    p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, ao0,
    p1[0], p1[1], p1[2], nx, ny, nz, u1, v1, ao1,
    p2[0], p2[1], p2[2], nx, ny, nz, u2, v2, ao2,
    paint[0], paint[1], paint[2],
    role,
  );
}

// Compute CCW footprint polygon (viewed from +Y in X-right / Z-down space) for a
// given profile station. Adjacent wall edges clamp to 0 so seams meet cleanly.
function buildEdgeRing(
  x: number,
  z: number,
  role: IndoorIceEdgeRole,
  neighbors: IndoorIceNeighbors,
  rimD: number,
  bevD: number,
): Vec2[] {
  const isPierW = role === 'pierW';
  const isPierE = role === 'pierE';
  if (isPierW || isPierE) {
    // Slim chamfered doorway pier flush on its platform wall side, leaving crisp
    // vertical 45-degree corner bevels facing the corridor.
    const x0 = isPierW ? x : x + PIER_OUTER_CLEARANCE + rimD;
    const x1 = isPierW ? x + 1 - PIER_OUTER_CLEARANCE - rimD : x + 1;
    const z0 = neighbors.solidN ? z : z + rimD;
    const z1 = neighbors.solidS ? z + 1 : z + 1 - rimD;
    const ch = Math.max(0.02, PIER_CORNER_CHAMFER - rimD * 0.25);
    if (isPierW) {
      // Corners SW -> (SE chamfer) -> (NE chamfer) -> NW
      const pts: Vec2[] = [[x0, z1]];
      if (!neighbors.solidS) {
        pts.push([x1 - ch, z1], [x1, z1 - ch]);
      } else {
        pts.push([x1, z1]);
      }
      if (!neighbors.solidN) {
        pts.push([x1, z0 + ch], [x1 - ch, z0]);
      } else {
        pts.push([x1, z0]);
      }
      pts.push([x0, z0]);
      return pts;
    }
    // East pier: (SW chamfer) -> SE -> NE -> (NW chamfer)
    const pts: Vec2[] = [];
    if (!neighbors.solidS) {
      pts.push([x0, z1 - ch], [x0 + ch, z1]);
    } else {
      pts.push([x0, z1]);
    }
    pts.push([x1, z1], [x1, z0]);
    if (!neighbors.solidN) {
      pts.push([x0 + ch, z0], [x0, z0 + ch]);
    } else {
      pts.push([x0, z0]);
    }
    return pts;
  }

  // Watertight 5-vertex concave 45-degree diagonal miter only when both adjacent
  // bevel walls are present (e.g. row 11 col 4 meeting #252 on E and #24d on S).
  if (role === 'cornerSE' && neighbors.edgeRoleE === 'bevelS' && neighbors.edgeRoleS === 'bevelE') {
    const z0 = neighbors.solidN ? z : z + rimD;
    const x0 = neighbors.solidW ? x : x + rimD;
    return [
      [x0, z + 1],
      [x + 1 - bevD, z + 1],
      [x + 1, z + 1 - bevD],
      [x + 1, z0],
      [x0, z0],
    ];
  }
  if (role === 'cornerSW' && neighbors.edgeRoleW === 'bevelS' && neighbors.edgeRoleS === 'bevelW') {
    const z0 = neighbors.solidN ? z : z + rimD;
    const x1 = neighbors.solidE ? x + 1 : x + 1 - rimD;
    return [
      [x, z + 1 - bevD],
      [x + bevD, z + 1],
      [x1, z + 1],
      [x1, z0],
      [x, z0],
    ];
  }

  // Effective edge role when a concave corner abuts a pier instead of another bevel.
  const effRole: IndoorIceEdgeRole =
    role === 'cornerSE' || role === 'cornerSW' ? 'bevelS' : role;

  const dN = neighbors.solidN ? 0 : rimD;
  const dS = neighbors.solidS ? 0 : effRole === 'bevelS' ? bevD : rimD;
  const dE = neighbors.solidE ? 0 : effRole === 'bevelE' ? bevD : rimD;
  const dW = neighbors.solidW ? 0 : effRole === 'bevelW' ? bevD : rimD;

  return [
    [x + dW, z + 1 - dS], // SW
    [x + 1 - dE, z + 1 - dS], // SE
    [x + 1 - dE, z + dN], // NE
    [x + dW, z + dN], // NW
  ];
}

// Determine whether a polygon edge lies flush on a solid neighboring wall face.
function isSharedSolidEdge(
  a: Vec2,
  b: Vec2,
  x: number,
  z: number,
  neighbors: IndoorIceNeighbors,
): boolean {
  const eps = 1e-5;
  if (neighbors.solidS && Math.abs(a[1] - (z + 1)) < eps && Math.abs(b[1] - (z + 1)) < eps) return true;
  if (neighbors.solidN && Math.abs(a[1] - z) < eps && Math.abs(b[1] - z) < eps) return true;
  if (neighbors.solidE && Math.abs(a[0] - (x + 1)) < eps && Math.abs(b[0] - (x + 1)) < eps) return true;
  if (neighbors.solidW && Math.abs(a[0] - x) < eps && Math.abs(b[0] - x) < eps) return true;
  return false;
}

/**
 * Emits an original tiered, chamfered glacial-marble ice platform edge or
 * corridor gate pier strictly within `[x, x+1] x [yBase, yBase + ICE_PLATFORM_HEIGHT] x [z, z+1]`.
 */
export function emitIndoorIceEdge(
  sink: IndoorIceQuadSink,
  role: IndoorIceEdgeRole,
  x: number,
  yBase: number,
  z: number,
  neighbors: IndoorIceNeighbors,
  palette: IndoorIcePalette,
): void {
  if (neighbors.occludedAll) return;

  const seed = hashCell(x, z, 17);
  const valGain = 0.96 + seed * 0.08;
  const coolShift = (hashCell(x, z, 37) - 0.5) * 0.14;
  const heightScale = 1.0;
  const isPier = role === 'pierW' || role === 'pierE';
  // Keep piers capped along their wall edge even when meeting a recessed bevel neighbor.
  const keepWallEndCap = isPier;

  const rings: Vec2[][] = EDGE_PROFILE.map((st) =>
    buildEdgeRing(x, z, role, neighbors, st.rimInset, st.bevelInset),
  );

  for (let k = 0; k < EDGE_PROFILE.length - 1; k++) {
    const s0 = EDGE_PROFILE[k];
    const s1 = EDGE_PROFILE[k + 1];
    const y0 = yBase + s0.y * heightScale;
    const y1 = yBase + s1.y * heightScale;
    const r0 = rings[k];
    const r1 = rings[k + 1];
    const bandRole = s1.role;
    const basePaint = varyPaint(paintOfRole(palette, bandRole), valGain, coolShift);
    const v0 = safeWallV(s0.y / ICE_PLATFORM_HEIGHT);
    const v1 = safeWallV(s1.y / ICE_PLATFORM_HEIGHT);
    const count = r0.length;

    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const a0 = r0[i];
      const b0 = r0[j];
      const a1 = r1[i];
      const b1 = r1[j];
      if (!keepWallEndCap && isSharedSolidEdge(a0, b0, x, z, neighbors)) continue;
      if (isPier && isSharedSolidEdge(a0, b0, x, z, neighbors)) {
        // Close pier cheek only on the outer platform wall side where bevelS/corner bevels can recede away.
        const recedesSouth = (r: IndoorIceEdgeRole | null) =>
          r === 'bevelS' || r === 'cornerSE' || r === 'cornerSW';
        const isWallSide =
          (role === 'pierW' && recedesSouth(neighbors.edgeRoleW) && Math.abs(a0[0] - x) < 1e-5 && Math.abs(b0[0] - x) < 1e-5) ||
          (role === 'pierE' && recedesSouth(neighbors.edgeRoleE) && Math.abs(a0[0] - (x + 1)) < 1e-5 && Math.abs(b0[0] - (x + 1)) < 1e-5);
        if (!isWallSide) continue;
      }

      const ex = b0[0] - a0[0];
      const ez = b0[1] - a0[1];
      if (Math.hypot(ex, ez) <= 1e-5) continue;

      // Subtle directional frost glint across northeast-facing bevels vs cool shadow west/south.
      const nOut = normalize3(-ez, 0.25, ex);
      const coldDir = clamp01(nOut[0] * 0.42 - nOut[2] * 0.48 + 0.5);
      const facePaint = varyPaint(basePaint, 0.92 + coldDir * 0.16, (0.5 - coldDir) * 0.18);

      const u0 = mix(0.22, 0.78, i / count);
      const u1 = mix(0.22, 0.78, (i + 1) / count);

      emitFacetQuad(
        sink,
        [a0[0], y0, a0[1]], s0.ao, u0, v0,
        [b0[0], y0, b0[1]], s0.ao, u1, v0,
        [b1[0], y1, b1[1]], s1.ao, u1, v1,
        [a1[0], y1, a1[1]], s1.ao, u0, v1,
        facePaint,
        bandRole,
      );
    }
  }

  // Flat top coping cap closing the parapet silhouette cleanly overhead.
  const topStation = EDGE_PROFILE[EDGE_PROFILE.length - 1];
  const topRing = rings[rings.length - 1];
  const yTop = yBase + topStation.y * heightScale;
  let cx = 0;
  let cz = 0;
  for (const [px, pz] of topRing) {
    cx += px;
    cz += pz;
  }
  cx /= topRing.length;
  cz /= topRing.length;
  const capPaint = varyPaint(palette.cap, valGain * 1.03, coolShift * 0.4);
  const cu = 0.50;
  const cv = safeWallV(0.5);
  for (let i = 0; i < topRing.length; i++) {
    const j = (i + 1) % topRing.length;
    const p0: Vec3 = [topRing[i][0], yTop, topRing[i][1]];
    const p1: Vec3 = [topRing[j][0], yTop, topRing[j][1]];
    emitFacetTri(
      sink,
      [cx, yTop, cz], 1.06, cu, cv,
      p0, 1.02, mix(0.22, 0.78, i / topRing.length), cv,
      p1, 1.02, mix(0.22, 0.78, (i + 1) / topRing.length), cv,
      capPaint,
      'cap',
    );
  }
}

function chooseCrystalPaint(
  palette: IndoorIcePalette,
  ny: number,
  hT: number,
  nx: number,
  nz: number,
): { paint: LinearPaint; role: IndoorIcePartRole; ao: number } {
  const glint = clamp01(nx * 0.36 - nz * 0.36 + 0.5);
  if (hT > 0.80 || ny > 0.76) {
    return {
      paint: blendPaint(palette.crystalRim, palette.crystalPeak, clamp01((hT - 0.72) * 2.4 + glint * 0.35)),
      role: hT > 0.86 ? 'crystalPeak' : 'crystalRim',
      ao: 1.04 + glint * 0.10,
    };
  }
  if (hT > 0.50 || ny > 0.38) {
    const t = clamp01((hT - 0.40) * 1.6 + glint * 0.30);
    return {
      paint: blendPaint(palette.crystalCyan, palette.crystalRim, t * 0.72),
      role: t > 0.65 ? 'crystalRim' : 'crystalCyan',
      ao: 0.94 + glint * 0.12,
    };
  }
  if (hT > 0.22) {
    const t = clamp01((hT - 0.18) * 2.2 + glint * 0.25);
    return {
      paint: blendPaint(palette.crystalMid, palette.crystalCyan, t * 0.55),
      role: 'crystalMid',
      ao: 0.80 + glint * 0.14,
    };
  }
  return {
    paint: blendPaint(palette.crystalShadow, palette.crystalCore, clamp01(hT * 4.0 + glint * 0.22)),
    role: hT < 0.08 ? 'crystalShadow' : 'crystalCore',
    ao: 0.58 + hT * 0.95,
  };
}

function emitFacetedCrystal(
  sink: IndoorIceQuadSink,
  cx: number,
  yBase: number,
  cz: number,
  sides: number,
  radii: readonly number[],
  heights: readonly number[],
  twists: readonly number[],
  tiltX: number,
  tiltZ: number,
  peakOffsetX: number,
  peakOffsetZ: number,
  totalH: number,
  palette: IndoorIcePalette,
  seed: number,
  valGain: number,
  uvOffset: number,
): void {
  const rings: Vec3[][] = [];
  for (let r = 0; r < radii.length; r++) {
    const ring: Vec3[] = [];
    const yLocal = heights[r];
    const tH = yLocal / Math.max(0.05, totalH);
    const ox = tiltX * tH;
    const oz = tiltZ * tH;
    for (let i = 0; i < sides; i++) {
      const a = twists[r] + (i / sides) * Math.PI * 2;
      const jitter = 0.86 + hashCell(i + r * 11, Math.round(cx * 5 + cz * 7), seed + 31) * 0.24;
      const rad = radii[r] * jitter;
      const yJit = r === 0 ? 0 : (hashCell(i, r + 5, seed + 59) - 0.5) * 0.045 * totalH;
      ring.push([cx + ox + Math.cos(a) * rad, yBase + Math.max(0, yLocal + yJit), cz + oz + Math.sin(a) * rad]);
    }
    rings.push(ring);
  }

  const apex: Vec3 = [cx + tiltX + peakOffsetX, yBase + totalH, cz + tiltZ + peakOffsetZ];

  const emitTriShaded = (p0: Vec3, p1: Vec3, p2: Vec3, uA: number, uB: number, vA: number, vB: number) => {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    const n = normalize3(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    const avgY = (p0[1] + p1[1] + p2[1]) / 3 - yBase;
    const hT = clamp01(avgY / Math.max(0.05, totalH));
    const styled = chooseCrystalPaint(palette, n[1], hT, n[0], n[2]);
    const paint = varyPaint(styled.paint, valGain, (0.5 - hT) * 0.12);
    const ao0 = clamp01(((p0[1] - yBase) / totalH) * 0.5 + 0.58) * styled.ao;
    const ao1 = clamp01(((p1[1] - yBase) / totalH) * 0.5 + 0.58) * styled.ao;
    const ao2 = clamp01(((p2[1] - yBase) / totalH) * 0.5 + 0.58) * styled.ao;
    emitFacetTri(
      sink,
      p0, Math.min(1.16, Math.max(0.46, ao0)), safeIceUv(uA + uvOffset), safeIceUv(vA),
      p1, Math.min(1.16, Math.max(0.46, ao1)), safeIceUv(uB + uvOffset), safeIceUv(vA),
      p2, Math.min(1.16, Math.max(0.46, ao2)), safeIceUv((uA + uB) * 0.5 + uvOffset), safeIceUv(vB),
      paint,
      styled.role,
    );
  };

  for (let r = 0; r < rings.length - 1; r++) {
    const bot = rings[r];
    const top = rings[r + 1];
    const vA = r / rings.length;
    const vB = (r + 1) / rings.length;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const uA = i / sides;
      const uB = (i + 1) / sides;
      // Outward CCW winding when viewed from outside: bot[j] -> bot[i] -> top[i] -> top[j].
      emitTriShaded(bot[j], bot[i], top[i], uB, uA, vA, vB);
      emitTriShaded(bot[j], top[i], top[j], uB, uA, vA, vB);
    }
  }

  const last = rings[rings.length - 1];
  const vTop = (rings.length - 1) / rings.length;
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    emitTriShaded(last[j], last[i], apex, (i + 1) / sides, i / sides, vTop, 1.0);
  }
}

/**
 * Emits an original multi-faceted crystalline ice boulder cluster seated cleanly
 * at `yBase` strictly inside `[x + 0.08, x + 0.92] x [z + 0.08, z + 0.92]`.
 */
export function emitIndoorIceBoulder(
  sink: IndoorIceQuadSink,
  x: number,
  yBase: number,
  z: number,
  palette: IndoorIcePalette,
): void {
  const cx = x + 0.5;
  const cz = z + 0.5;
  const s0 = hashCell(x, z, 7);
  const s1 = hashCell(x, z, 19);
  const s2 = hashCell(x, z, 53);
  const baseYaw = s0 * Math.PI * 2;
  const totalH = 0.74 + s1 * 0.11;
  const valGain = 0.94 + s2 * 0.12;

  // Main asymmetric 8-sided glacial boulder body (max vertex radius <= 0.38m -> clear of walls).
  emitFacetedCrystal(
    sink,
    cx,
    yBase,
    cz,
    8,
    [0.31, 0.35, 0.25, 0.12],
    [0.0, totalH * 0.30, totalH * 0.64, totalH * 0.87],
    [baseYaw, baseYaw + 0.12, baseYaw + 0.28, baseYaw + 0.42],
    (s1 - 0.5) * 0.05,
    (s2 - 0.5) * 0.05,
    (s0 - 0.5) * 0.04,
    (s1 - 0.5) * 0.04,
    totalH,
    palette,
    101,
    valGain,
    0.0,
  );

  // Two smaller angled flanking ice crystal shards break up symmetry from every heading.
  const shardA = baseYaw + 0.75 + s2 * 0.5;
  const shardB = baseYaw + Math.PI + 0.55 + s1 * 0.6;
  const ax = cx + Math.cos(shardA) * 0.18;
  const az = cz + Math.sin(shardA) * 0.18;
  const hA = 0.42 + s2 * 0.10;
  emitFacetedCrystal(
    sink,
    ax,
    yBase,
    az,
    5,
    [0.145, 0.12, 0.055],
    [0.0, hA * 0.44, hA * 0.82],
    [shardA, shardA + 0.18, shardA + 0.34],
    Math.cos(shardA) * 0.055,
    Math.sin(shardA) * 0.055,
    Math.cos(shardA) * 0.015,
    Math.sin(shardA) * 0.015,
    hA,
    palette,
    211,
    valGain * 1.04,
    0.05,
  );

  const bx = cx + Math.cos(shardB) * 0.19;
  const bz = cz + Math.sin(shardB) * 0.19;
  const hB = 0.30 + s0 * 0.08;
  emitFacetedCrystal(
    sink,
    bx,
    yBase,
    bz,
    5,
    [0.125, 0.10, 0.045],
    [0.0, hB * 0.48, hB * 0.84],
    [shardB, shardB - 0.16, shardB - 0.30],
    Math.cos(shardB) * 0.048,
    Math.sin(shardB) * 0.048,
    Math.cos(shardB) * 0.012,
    Math.sin(shardB) * 0.012,
    hB,
    palette,
    307,
    valGain * 0.96,
    0.08,
  );
}
