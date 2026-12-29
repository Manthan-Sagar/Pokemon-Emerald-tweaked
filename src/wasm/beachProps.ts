// Original stylized beach geometry and validated Slateport beach-prop layout detection
// for Pokémon Emerald's first-person renderer. Zero protected art assets; purely procedural
// segmented meshes anchored to verified walkable tile footprints.

export type BeachPaint = readonly [number, number, number];
export type BeachUmbrellaVariant = 'blue' | 'red' | 'green';
export type BeachPartRole = 'accent' | 'cream' | 'liner' | 'wood' | 'trim';

export interface BeachCellInput {
  mt: number;
  col: number;
  beh: number;
  isSolid: boolean;
}

export type DetectedBeachProp =
  | { kind: 'parasol'; variant: BeachUmbrellaVariant; x: number; z: number }
  | { kind: 'lounger'; x: number; z: number }
  | { kind: 'towel'; x: number; z: number };

export interface BeachDetectionResult {
  props: DetectedBeachProp[];
  // 1 for validated walkable beach-prop tiles whose ground must render flat clean sand at y=0.
  sandMask: Uint8Array;
}

export interface BeachQuadSink {
  quad(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    x3: number, y3: number, z3: number, ao3: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    role: BeachPartRole,
  ): void;
  tri(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number,
    role: BeachPartRole,
  ): void;
}

export type BeachShadowFn = (
  cx: number,
  y: number,
  cz: number,
  rx: number,
  rz: number,
  alpha: number,
) => void;

type Vec3 = readonly [number, number, number];

// Metatile IDs from gTileset_Slateport metadata (all walkable col=0 beach decorations).
const MB_SAND = 0x21;

const PARASOL_PATTERNS: ReadonlyArray<{
  variant: BeachUmbrellaVariant;
  rows: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
}> = [
  { variant: 'blue', rows: [[0x2e2, 0x2e3], [0x2ea, 0x2eb], [0x2f2, 0x2f3]] },
  { variant: 'red', rows: [[0x2e4, 0x2e5], [0x2ec, 0x2ed], [0x2f4, 0x2f5]] },
  { variant: 'green', rows: [[0x2e6, 0x2e7], [0x2ee, 0x2ef], [0x2f6, 0x2f7]] },
];

const LOUNGER_IDS = [0x2e1, 0x2e9, 0x2f1] as const;
const TOWEL_IDS = [0x2e0, 0x2e8, 0x2f0] as const;

const SLATEPORT_PARASOL_TILE_SET = new Set<number>([
  0x2e2, 0x2e3, 0x2ea, 0x2eb, 0x2f2, 0x2f3,
  0x2e4, 0x2e5, 0x2ec, 0x2ed, 0x2f4, 0x2f5,
  0x2e6, 0x2e7, 0x2ee, 0x2ef, 0x2f6, 0x2f7,
]);

const SLATEPORT_BEACH_PROP_TILE_SET = new Set<number>([
  ...SLATEPORT_PARASOL_TILE_SET,
  ...LOUNGER_IDS,
  ...TOWEL_IDS,
]);

export function isSlateportBeachPropTile(mt: number): boolean {
  return SLATEPORT_BEACH_PROP_TILE_SET.has(mt & 0x3ff);
}

export function isSlateportParasolTile(mt: number): boolean {
  return SLATEPORT_PARASOL_TILE_SET.has(mt & 0x3ff);
}

const UMBRELLA_COLORS: Readonly<Record<BeachUmbrellaVariant, { accent: BeachPaint; liner: BeachPaint; finial: BeachPaint }>> = {
  blue: { accent: [0.16, 0.58, 0.94], liner: [0.22, 0.50, 0.78], finial: [0.96, 0.80, 0.36] },
  red: { accent: [0.92, 0.22, 0.18], liner: [0.76, 0.28, 0.24], finial: [0.98, 0.84, 0.40] },
  green: { accent: [0.14, 0.72, 0.42], liner: [0.20, 0.56, 0.38], finial: [0.96, 0.82, 0.38] },
};

const CREAM_FABRIC: BeachPaint = [1.0, 0.97, 0.91];
const CREAM_LINER: BeachPaint = [0.88, 0.84, 0.76];
const POLE_WOOD: BeachPaint = [0.82, 0.67, 0.46];
const COLLAR_TRIM: BeachPaint = [0.46, 0.32, 0.19];
const RIB_WOOD: BeachPaint = [0.64, 0.48, 0.30];
const LOUNGER_BLUE: BeachPaint = [0.20, 0.62, 0.92];
const TOWEL_BLUE: BeachPaint = [0.18, 0.56, 0.88];
const TOWEL_HEM: BeachPaint = [0.10, 0.34, 0.66];

/**
 * Detects validated walkable 2x3 beach parasols, 1x3 beach loungers, and 1x3 beach towels
 * in the Slateport outdoor tileset. Only complete patterns whose cells are non-foreign,
 * passable (col === 0), and match expected metatile behaviors emit 3D geometry.
 */
export function detectSlateportBeachProps(
  cells: readonly BeachCellInput[],
  w: number,
  h: number,
  isForeignTile: Uint8Array,
  hasAttrs: boolean,
): BeachDetectionResult {
  const props: DetectedBeachProp[] = [];
  const sandMask = new Uint8Array(w * h);
  const claimed = new Uint8Array(w * h);

  const validWalkable = (x: number, z: number, expectedMt: number, allowedBeh: number): boolean => {
    if (x < 0 || z < 0 || x >= w || z >= h) return false;
    const idx = z * w + x;
    if (claimed[idx] || isForeignTile[idx]) return false;
    const c = cells[idx];
    if (c.mt !== expectedMt || c.col !== 0 || c.isSolid) return false;
    if (hasAttrs && c.beh !== allowedBeh) return false;
    return true;
  };

  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const idx = z * w + x;
      if (claimed[idx] || isForeignTile[idx]) continue;
      const c = cells[idx];
      if (c.col !== 0 || c.isSolid) continue;

      // 2x3 beach parasols (all 6 tiles require MB_SAND when attrs are present)
      let matchedParasol = false;
      for (const pat of PARASOL_PATTERNS) {
        if (c.mt !== pat.rows[0][0]) continue;
        if (
          z + 2 < h &&
          x + 1 < w &&
          validWalkable(x, z, pat.rows[0][0], MB_SAND) &&
          validWalkable(x + 1, z, pat.rows[0][1], MB_SAND) &&
          validWalkable(x, z + 1, pat.rows[1][0], MB_SAND) &&
          validWalkable(x + 1, z + 1, pat.rows[1][1], MB_SAND) &&
          validWalkable(x, z + 2, pat.rows[2][0], MB_SAND) &&
          validWalkable(x + 1, z + 2, pat.rows[2][1], MB_SAND)
        ) {
          for (let dz = 0; dz < 3; dz++) {
            for (let dx = 0; dx < 2; dx++) {
              const ti = (z + dz) * w + (x + dx);
              claimed[ti] = 1;
              sandMask[ti] = 1;
            }
          }
          props.push({ kind: 'parasol', variant: pat.variant, x, z });
          matchedParasol = true;
          break;
        }
      }
      if (matchedParasol) continue;

      // 1x3 beach loungers (top row MB_SAND, mid/bottom MB_NORMAL)
      if (
        c.mt === LOUNGER_IDS[0] &&
        z + 2 < h &&
        validWalkable(x, z, LOUNGER_IDS[0], MB_SAND) &&
        validWalkable(x, z + 1, LOUNGER_IDS[1], 0x00) &&
        validWalkable(x, z + 2, LOUNGER_IDS[2], 0x00)
      ) {
        for (let dz = 0; dz < 3; dz++) {
          const ti = (z + dz) * w + x;
          claimed[ti] = 1;
          sandMask[ti] = 1;
        }
        props.push({ kind: 'lounger', x, z });
        continue;
      }

      // 1x3 beach towels/mats (all three rows MB_NORMAL)
      if (
        c.mt === TOWEL_IDS[0] &&
        z + 2 < h &&
        validWalkable(x, z, TOWEL_IDS[0], 0x00) &&
        validWalkable(x, z + 1, TOWEL_IDS[1], 0x00) &&
        validWalkable(x, z + 2, TOWEL_IDS[2], 0x00)
      ) {
        for (let dz = 0; dz < 3; dz++) {
          const ti = (z + dz) * w + x;
          claimed[ti] = 1;
          sandMask[ti] = 1;
        }
        props.push({ kind: 'towel', x, z });
      }
    }
  }

  // Ensure any clipped/stray walkable Slateport beach-prop tile still sits on clean flat sand
  // instead of misclassifying as isolated grass, stone pavers, or raised cliff slabs.
  for (let i = 0; i < cells.length; i++) {
    if (claimed[i] || isForeignTile[i]) continue;
    const c = cells[i];
    if (c.col !== 0 || c.isSolid || !isSlateportBeachPropTile(c.mt)) continue;
    if (hasAttrs && c.beh !== 0x00 && c.beh !== MB_SAND) continue;
    sandMask[i] = 1;
  }

  return { props, sandMask };
}

function emitTriCcw(
  sink: BeachQuadSink,
  p0: Vec3, ao0: number,
  p1: Vec3, ao1: number,
  p2: Vec3, ao2: number,
  color: BeachPaint,
  role: BeachPartRole,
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
  if (len <= 1e-6) return;
  nx /= len;
  ny /= len;
  nz /= len;
  sink.tri(
    p0[0], p0[1], p0[2], ao0,
    p1[0], p1[1], p1[2], ao1,
    p2[0], p2[1], p2[2], ao2,
    nx, ny, nz,
    color[0], color[1], color[2],
    role,
  );
}

function emitQuadCcw(
  sink: BeachQuadSink,
  p0: Vec3, ao0: number,
  p1: Vec3, ao1: number,
  p2: Vec3, ao2: number,
  p3: Vec3, ao3: number,
  color: BeachPaint,
  role: BeachPartRole,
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
  if (len <= 1e-6) return;
  nx /= len;
  ny /= len;
  nz /= len;
  sink.quad(
    p0[0], p0[1], p0[2], ao0,
    p1[0], p1[1], p1[2], ao1,
    p2[0], p2[1], p2[2], ao2,
    p3[0], p3[1], p3[2], ao3,
    nx, ny, nz,
    color[0], color[1], color[2],
    role,
  );
}

function emitBox(
  sink: BeachQuadSink,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  color: BeachPaint,
  role: BeachPartRole,
  aoBot = 0.78,
  aoTop = 1.0,
  skipBottom = true,
): void {
  const p000: Vec3 = [x0, y0, z0];
  const p100: Vec3 = [x1, y0, z0];
  const p010: Vec3 = [x0, y1, z0];
  const p110: Vec3 = [x1, y1, z0];
  const p001: Vec3 = [x0, y0, z1];
  const p101: Vec3 = [x1, y0, z1];
  const p011: Vec3 = [x0, y1, z1];
  const p111: Vec3 = [x1, y1, z1];
  // South (+Z), North (-Z), East (+X), West (-X), Top (+Y)
  emitQuadCcw(sink, p001, aoBot, p101, aoBot, p111, aoTop, p011, aoTop, color, role);
  emitQuadCcw(sink, p100, aoBot, p000, aoBot, p010, aoTop, p110, aoTop, color, role);
  emitQuadCcw(sink, p101, aoBot, p100, aoBot, p110, aoTop, p111, aoTop, color, role);
  emitQuadCcw(sink, p000, aoBot, p001, aoBot, p011, aoTop, p010, aoTop, color, role);
  emitQuadCcw(sink, p011, aoTop, p111, aoTop, p110, aoTop, p010, aoTop, color, role);
  if (!skipBottom) {
    emitQuadCcw(sink, p000, aoBot, p100, aoBot, p101, aoBot, p001, aoBot, color, role);
  }
}

function emitPrism(
  sink: BeachQuadSink,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  sides: number,
  yaw: number,
  color: BeachPaint,
  role: BeachPartRole,
  aoBot: number,
  aoTop: number,
  capTop: boolean,
  capBottom: boolean,
): void {
  const bRing: Vec3[] = [];
  const tRing: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = yaw + (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    bRing.push([cx + ca * r0, y0, cz + sa * r0]);
    tRing.push([cx + ca * r1, y1, cz + sa * r1]);
  }
  const topCenter: Vec3 = [cx, y1, cz];
  const botCenter: Vec3 = [cx, y0, cz];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    emitQuadCcw(sink, bRing[j], aoBot, bRing[i], aoBot, tRing[i], aoTop, tRing[j], aoTop, color, role);
    if (capTop) {
      emitTriCcw(sink, tRing[j], aoTop, tRing[i], aoTop, topCenter, aoTop, color, role);
    }
    if (capBottom) {
      emitTriCcw(sink, bRing[i], aoBot, bRing[j], aoBot, botCenter, aoBot, color, role);
    }
  }
}

/**
 * Emits an original 8-segment beach umbrella with a curved alternating-color dome,
 * scalloped valance, shaded underside liner, hub collar, slender pole anchored at y=0,
 * top finial cap, and layered grounding contact shadows.
 * Positioned along the center seam of the 2x3 parasol footprint so walkable paths and
 * NPCs standing on adjacent tiles remain unobstructed and eye height stays clear underneath.
 */
export function emitBeachUmbrella(
  sink: BeachQuadSink,
  addShadow: BeachShadowFn,
  tileX: number,
  tileZ: number,
  variant: BeachUmbrellaVariant,
  yawOffset = 0,
): void {
  const cx = tileX + 1.0;
  const cz = tileZ + 1.85;
  const palette = UMBRELLA_COLORS[variant];
  const sides = 8;
  const rimR = 1.06;
  const midR = 0.615;
  const valanceR = 1.075;
  const yValance = 1.29;
  const yRim = 1.38;
  const yMid = 1.69;
  const yApex = 1.86;
  const poleR = 0.036;

  // Wide soft canopy shade + tight pole contact shadow right on the sand.
  addShadow(cx, 0.011, cz, 1.12, 1.06, 0.30);
  addShadow(cx, 0.013, cz, 0.24, 0.22, 0.44);

  // Grounding ferrule base ring + slender vertical timber pole + upper runner collar.
  emitPrism(sink, cx, cz, 0.0, 0.055, 0.082, 0.054, sides, yawOffset, COLLAR_TRIM, 'trim', 0.68, 0.88, true, false);
  emitPrism(sink, cx, cz, 0.0, yApex + 0.02, poleR, poleR * 0.9, sides, yawOffset, POLE_WOOD, 'wood', 0.72, 0.92, false, false);
  emitPrism(sink, cx, cz, 1.33, 1.40, 0.068, 0.068, sides, yawOffset, COLLAR_TRIM, 'trim', 0.66, 0.84, true, true);

  // Decorative finial cap seated atop the apex.
  emitPrism(sink, cx, cz, yApex - 0.01, yApex + 0.055, 0.062, 0.048, sides, yawOffset, palette.finial, 'trim', 0.90, 1.06, false, true);
  emitPrism(sink, cx, cz, yApex + 0.055, yApex + 0.095, 0.048, 0.016, sides, yawOffset, palette.finial, 'trim', 1.02, 1.12, true, false);

  const apex: Vec3 = [cx, yApex, cz];
  const midRing: Vec3[] = [];
  const rimRing: Vec3[] = [];
  const valRing: Vec3[] = [];
  const collarRing: Vec3[] = [];

  for (let i = 0; i < sides; i++) {
    const a = yawOffset + (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    midRing.push([cx + ca * midR, yMid, cz + sa * midR]);
    rimRing.push([cx + ca * rimR, yRim, cz + sa * rimR]);
    valRing.push([cx + ca * valanceR, yValance, cz + sa * valanceR]);
    collarRing.push([cx + ca * 0.06, 1.35, cz + sa * 0.06]);
  }

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const isAccent = (i & 1) === 0;
    const topColor = isAccent ? palette.accent : CREAM_FABRIC;
    const topRole: BeachPartRole = isAccent ? 'accent' : 'cream';
    const linerColor = isAccent ? palette.liner : CREAM_LINER;

    // Outer convex dome (two radial rings -> plump beach-parasol silhouette).
    emitTriCcw(sink, midRing[j], 1.04, midRing[i], 1.04, apex, 1.12, topColor, topRole);
    emitQuadCcw(sink, rimRing[j], 0.92, rimRing[i], 0.92, midRing[i], 1.04, midRing[j], 1.04, topColor, topRole);

    // Outer scalloped valance skirt.
    emitQuadCcw(sink, valRing[j], 0.84, valRing[i], 0.84, rimRing[i], 0.94, rimRing[j], 0.94, topColor, topRole);

    // Closed shaded underside liner + valance back face (FrontSide materials cull backs).
    emitTriCcw(sink, midRing[i], 0.48, midRing[j], 0.48, apex, 0.42, linerColor, 'liner');
    emitQuadCcw(sink, rimRing[i], 0.58, rimRing[j], 0.58, midRing[j], 0.48, midRing[i], 0.48, linerColor, 'liner');
    emitQuadCcw(sink, valRing[i], 0.64, valRing[j], 0.64, rimRing[j], 0.58, rimRing[i], 0.58, linerColor, 'liner');

    // Slender underside rib strut linking the central runner collar to each canopy vertex.
    const a = yawOffset + (i / sides) * Math.PI * 2;
    const px = -Math.sin(a) * 0.015;
    const pz = Math.cos(a) * 0.015;
    const r0 = collarRing[i];
    const r1 = rimRing[i];
    const cL: Vec3 = [r0[0] - px, r0[1], r0[2] - pz];
    const cR: Vec3 = [r0[0] + px, r0[1], r0[2] + pz];
    const eL: Vec3 = [r1[0] - px, r1[1] - 0.01, r1[2] - pz];
    const eR: Vec3 = [r1[0] + px, r1[1] - 0.01, r1[2] + pz];
    emitQuadCcw(sink, cR, 0.56, cL, 0.56, eL, 0.68, eR, 0.68, RIB_WOOD, 'wood');
  }
}

/**
 * Emits a low coastal striped beach lounger replacing the elev=4 raised rocky slabs on
 * Route 109's sand while keeping sightlines and walking paths completely open.
 */
export function emitBeachLounger(
  sink: BeachQuadSink,
  addShadow: BeachShadowFn,
  tileX: number,
  tileZ: number,
): void {
  const x0 = tileX + 0.14;
  const x1 = tileX + 0.86;
  const zHead = tileZ + 0.24;
  const zFold = tileZ + 0.86;
  const zFoot = tileZ + 2.74;
  const yDeckBot = 0.065;
  const yDeckTop = 0.115;

  addShadow(tileX + 0.5, 0.010, tileZ + 1.5, 0.44, 1.32, 0.25);

  // Four slim timber legs seated cleanly at y=0 plus two low side rails.
  for (const lx of [x0 + 0.03, x1 - 0.09]) {
    for (const lz of [zHead + 0.08, zFoot - 0.14]) {
      emitBox(sink, lx, 0.0, lz, lx + 0.06, yDeckBot + 0.01, lz + 0.06, COLLAR_TRIM, 'wood', 0.68, 0.84);
    }
  }
  emitBox(sink, x0, yDeckBot, zHead, x0 + 0.055, yDeckTop, zFoot, POLE_WOOD, 'wood', 0.76, 0.94);
  emitBox(sink, x1 - 0.055, yDeckBot, zHead, x1, yDeckTop, zFoot, POLE_WOOD, 'wood', 0.76, 0.94);
  emitBox(sink, x0 + 0.055, yDeckBot, zFoot - 0.06, x1 - 0.055, yDeckTop, zFoot, POLE_WOOD, 'wood', 0.76, 0.94);

  // Five alternating blue-and-white horizontal fabric slats across the flat cushion bed.
  const stripeCount = 5;
  const innerX0 = x0 + 0.055;
  const innerX1 = x1 - 0.055;
  const zSpan = zFoot - 0.06 - zFold;
  for (let i = 0; i < stripeCount; i++) {
    const za = zFold + (zSpan * i) / stripeCount;
    const zb = zFold + (zSpan * (i + 1)) / stripeCount;
    const isBlue = (i & 1) === 0;
    const c = isBlue ? LOUNGER_BLUE : CREAM_FABRIC;
    const role: BeachPartRole = isBlue ? 'accent' : 'cream';
    emitBox(sink, innerX0, yDeckBot + 0.01, za, innerX1, yDeckTop + 0.008, zb, c, role, 0.84, 1.02);
  }

  // Gently reclined north backrest (stays below y=0.28 so it never crowds the camera).
  const yBackTop = 0.25;
  const bl0: Vec3 = [innerX0, yBackTop, zHead];
  const br0: Vec3 = [innerX1, yBackTop, zHead];
  const fl0: Vec3 = [innerX0, yDeckTop + 0.008, zFold];
  const fr0: Vec3 = [innerX1, yDeckTop + 0.008, zFold];
  const bBotL: Vec3 = [innerX0, yDeckBot + 0.01, zHead];
  const bBotR: Vec3 = [innerX1, yDeckBot + 0.01, zHead];
  const fBotL: Vec3 = [innerX0, yDeckBot + 0.01, zFold];
  const fBotR: Vec3 = [innerX1, yDeckBot + 0.01, zFold];
  emitQuadCcw(sink, fl0, 0.96, fr0, 0.96, br0, 1.04, bl0, 1.04, LOUNGER_BLUE, 'accent');
  emitQuadCcw(sink, bBotR, 0.66, bBotL, 0.66, bl0, 0.84, br0, 0.84, LOUNGER_BLUE, 'accent');
  emitQuadCcw(sink, bBotL, 0.68, fBotL, 0.68, fl0, 0.88, bl0, 0.94, POLE_WOOD, 'wood');
  emitQuadCcw(sink, fBotR, 0.68, bBotR, 0.68, br0, 0.94, fr0, 0.88, POLE_WOOD, 'wood');
  // Small rolled cream pillow tucked across the top edge of the backrest.
  emitBox(sink, innerX0 + 0.04, yBackTop - 0.01, zHead + 0.02, innerX1 - 0.04, yBackTop + 0.045, zHead + 0.14, CREAM_FABRIC, 'cream', 0.92, 1.08);
}

/**
 * Emits a thin striped beach towel/mat flat on the sand with a compact rolled head pillow.
 */
export function emitBeachTowel(
  sink: BeachQuadSink,
  addShadow: BeachShadowFn,
  tileX: number,
  tileZ: number,
): void {
  const x0 = tileX + 0.16;
  const x1 = tileX + 0.84;
  const z0 = tileZ + 0.28;
  const z1 = tileZ + 2.72;
  const yBot = 0.015;
  const yTop = 0.032;

  addShadow(tileX + 0.5, 0.010, tileZ + 1.5, 0.40, 1.28, 0.16);

  // Dark blue hem bands at north and south ends.
  emitBox(sink, x0, yBot, z0, x1, yTop, z0 + 0.14, TOWEL_HEM, 'trim', 0.80, 0.94);
  emitBox(sink, x0, yBot, z1 - 0.14, x1, yTop, z1, TOWEL_HEM, 'trim', 0.80, 0.94);

  // Five crisp longitudinal stripes running north-south.
  const stripes = 5;
  const width = x1 - x0;
  for (let i = 0; i < stripes; i++) {
    const xa = x0 + (width * i) / stripes;
    const xb = x0 + (width * (i + 1)) / stripes;
    const isBlue = (i & 1) === 0;
    const c = isBlue ? TOWEL_BLUE : CREAM_FABRIC;
    const role: BeachPartRole = isBlue ? 'accent' : 'cream';
    emitBox(sink, xa, yBot, z0 + 0.14, xb, yTop, z1 - 0.14, c, role, 0.88, 1.04);
  }

  // Low rolled cream towel pillow at the north end.
  emitBox(sink, x0 + 0.08, yTop - 0.004, z0 + 0.06, x1 - 0.08, 0.082, z0 + 0.24, CREAM_FABRIC, 'cream', 0.88, 1.08);
}
