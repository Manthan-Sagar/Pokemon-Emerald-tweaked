// Original procedural geometry and verified semantic tile rules for indoor
// cylindrical maze columns in the first-person WebGL renderer.
// Purely synthesized segmented meshes anchored to existing solid cells only;
// zero protected art assets or copied game data.

export type IndoorColumnVariant = 'single' | 'cluster';
export type IndoorColumnPartRole =
  | 'shaft'
  | 'flute'
  | 'ridge'
  | 'collar'
  | 'cap'
  | 'plinth'
  | 'seam';

export type LinearPaint = readonly [number, number, number];

export interface IndoorColumnPalette {
  readonly shaft: LinearPaint;
  readonly flute: LinearPaint;
  readonly ridge: LinearPaint;
  readonly collar: LinearPaint;
  readonly cap: LinearPaint;
  readonly plinth: LinearPaint;
  readonly seam: LinearPaint;
}

export interface IndoorColumnTilesetRule {
  readonly single: ReadonlySet<number>;
  readonly cluster: ReadonlySet<number>;
  readonly palette: IndoorColumnPalette;
}

export interface IndoorColumnCellInput {
  mt: number;
  col: number;
  beh: number;
  kind: string;
}

export interface IndoorColumnNeighbors {
  connectN: boolean;
  connectS: boolean;
  connectE: boolean;
  connectW: boolean;
  occludedAll: boolean;
}

export interface IndoorColumnQuadSink {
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
    role: IndoorColumnPartRole,
  ): void;
}

// Verified semantic metatile roles from gTileset_FortreeGym layout/attribute metadata
// (all solid col=1, behavior=0x00, excluding ledges 0x20c/0x20d, statues 0x22f,
// timber wall/dais tiles, and walkable rotating-gate floor cells).
const FORTREE_GYM_PALETTE: IndoorColumnPalette = {
  shaft: [0.068, 0.215, 0.078],
  flute: [0.025, 0.078, 0.036],
  ridge: [0.132, 0.345, 0.125],
  collar: [0.245, 0.435, 0.195],
  cap: [0.410, 0.590, 0.315],
  plinth: [0.088, 0.125, 0.086],
  seam: [0.015, 0.032, 0.020],
};

export const INDOOR_COLUMN_RULES: Readonly<Record<string, IndoorColumnTilesetRule>> = {
  fortree_gym: {
    single: new Set([0x20b, 0x210, 0x211, 0x218, 0x219, 0x21a, 0x220, 0x22c]),
    cluster: new Set([0x229, 0x233, 0x234, 0x238, 0x23a, 0x23b]),
    palette: FORTREE_GYM_PALETTE,
  },
};

// Keep column UVs inside plank 4 of stylizedMaterials.wall (rows=8, seam fy<0.1)
// so surfaces get subtle matte grain with zero horizontal clapboard lines and
// well-conditioned tangent derivatives for Three.js normal mapping.
const SAFE_WALL_V_MIN = 0.545;
const SAFE_WALL_V_MAX = 0.585;

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hashCell(x: number, z: number, salt = 0): number {
  let n = Math.imul(x + 17, 374761393) + Math.imul(z + 31, 668265263) + Math.imul(salt, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function varyPaint(base: LinearPaint, gain: number, warmShift: number): LinearPaint {
  return [
    clamp01(base[0] * gain * (1 + warmShift)),
    clamp01(base[1] * gain * (1 + warmShift * 0.25)),
    clamp01(base[2] * gain * (1 - warmShift * 0.65)),
  ];
}

function blendPaint(a: LinearPaint, b: LinearPaint, t: number): LinearPaint {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

export function getIndoorColumnRule(secondaryKey: string): IndoorColumnTilesetRule | null {
  return INDOOR_COLUMN_RULES[secondaryKey] ?? null;
}

export function classifyIndoorColumnTile(
  secondaryKey: string,
  mt: number,
  col: number,
  beh: number,
  isForeign: boolean,
): IndoorColumnVariant | null {
  if (isForeign || col === 0 || beh !== 0) return null;
  const rule = getIndoorColumnRule(secondaryKey);
  if (!rule) return null;
  const id = mt & 0x3ff;
  if (rule.single.has(id)) return 'single';
  if (rule.cluster.has(id)) return 'cluster';
  return null;
}

/**
 * Computes per-cell column classification mask (0=none, 1=single, 2=cluster)
 * strictly for existing solid indoorWall cells in verified tilesets.
 */
export function detectIndoorColumnMask(
  cells: readonly IndoorColumnCellInput[],
  w: number,
  h: number,
  secondaryKey: string,
  isForeignTile: Uint8Array,
  isIndoor: boolean,
): Uint8Array {
  const mask = new Uint8Array(w * h);
  if (!isIndoor || !getIndoorColumnRule(secondaryKey)) return mask;
  for (let i = 0; i < cells.length; i++) {
    if (isForeignTile[i] !== 0) continue;
    const c = cells[i];
    if (c.kind !== 'indoorWall' || c.col === 0 || c.beh !== 0) continue;
    const variant = classifyIndoorColumnTile(secondaryKey, c.mt, c.col, c.beh, false);
    if (variant === 'single') mask[i] = 1;
    else if (variant === 'cluster') mask[i] = 2;
  }
  return mask;
}

export function resolveIndoorColumnNeighbors(
  cells: readonly IndoorColumnCellInput[],
  columnMask: Uint8Array,
  w: number,
  h: number,
  x: number,
  z: number,
): IndoorColumnNeighbors {
  const isSolidOpaque = (nx: number, nz: number): boolean => {
    if (nx < 0 || nz < 0 || nx >= w || nz >= h) return true;
    const c = cells[nz * w + nx];
    return c.mt === 0x03ff || c.kind === 'indoorWall';
  };
  const needsSeam = (nx: number, nz: number): boolean => {
    if (nx < 0 || nz < 0 || nx >= w || nz >= h) return true;
    const idx = nz * w + nx;
    return cells[idx].mt === 0x03ff || columnMask[idx] !== 0;
  };
  let occludedAll = true;
  for (let dz = -1; dz <= 1 && occludedAll; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      if (!isSolidOpaque(x + dx, z + dz)) {
        occludedAll = false;
        break;
      }
    }
  }
  return {
    connectN: needsSeam(x, z - 1),
    connectS: needsSeam(x, z + 1),
    connectE: needsSeam(x + 1, z),
    connectW: needsSeam(x - 1, z),
    occludedAll,
  };
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len <= 1e-6) return [0, 1, 0];
  return [x / len, y / len, z / len];
}

function safeV(t: number): number {
  return mix(SAFE_WALL_V_MIN, SAFE_WALL_V_MAX, clamp01(t));
}

function ensureOutwardQuad(
  sink: IndoorColumnQuadSink,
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
  color: LinearPaint,
  role: IndoorColumnPartRole,
): void {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x3 - x0;
  const by = y3 - y0;
  const bz = z3 - z0;
  const gx = ay * bz - az * by;
  const gy = az * bx - ax * bz;
  const gz = ax * by - ay * bx;
  if (Math.hypot(gx, gy, gz) <= 1e-7) return;
  sink.quad(
    x0, y0, z0, nx0, ny0, nz0, u0, v0, ao0,
    x1, y1, z1, nx1, ny1, nz1, u1, v1, ao1,
    x2, y2, z2, nx2, ny2, nz2, u2, v2, ao2,
    x3, y3, z3, nx3, ny3, nz3, u3, v3, ao3,
    color[0], color[1], color[2],
    role,
  );
}

interface RingProfile {
  y0: number;
  y1: number;
  r0Base: number;
  r1Base: number;
  fluteAmp0: number;
  fluteAmp1: number;
  ao0: number;
  ao1: number;
  paint: LinearPaint;
  role: IndoorColumnPartRole;
  smoothFlutes: boolean;
  flutePaint?: LinearPaint;
  ridgePaint?: LinearPaint;
}

// Evaluate radius and angular derivative for a fluted rounded drum:
// lobes = |sin(flutes * theta / 2)|^0.72 creates broad pillowy staves separated
// by crisp concave valleys symmetrically aligned with the cardinal tile grid.
function sampleFluteRadius(
  angle: number,
  rBase: number,
  amp: number,
  flutes: number,
): { r: number; drda: number; lobe: number } {
  if (amp <= 1e-6 || flutes <= 0) {
    return { r: rBase, drda: 0, lobe: 1 };
  }
  const half = flutes * 0.5;
  const s = Math.sin(angle * half);
  const absS = Math.abs(s);
  const lobe = Math.pow(Math.max(1e-4, absS), 0.72);
  const eps = 1e-3;
  const lobeP = Math.pow(Math.max(1e-4, Math.abs(Math.sin((angle + eps) * half))), 0.72);
  const lobeM = Math.pow(Math.max(1e-4, Math.abs(Math.sin((angle - eps) * half))), 0.72);
  const drda = ((lobeP - lobeM) * amp) / (2 * eps);
  return { r: rBase + amp * lobe, drda, lobe };
}

function emitColumnBand(
  sink: IndoorColumnQuadSink,
  cx: number,
  cz: number,
  sides: number,
  flutes: number,
  yaw: number,
  wallH: number,
  yBase: number,
  band: RingProfile,
  cellSeed: number,
): void {
  const dy = band.y1 - band.y0;
  if (dy <= 1e-5) return;
  const invH = 1 / Math.max(0.1, wallH);
  const v0 = safeV((band.y0 - yBase) * invH);
  const v1 = safeV((band.y1 - yBase) * invH);

  // Precompute bottom & top vertex rings once so normals share seamlessly around the circumference.
  const bX = new Float32Array(sides);
  const bZ = new Float32Array(sides);
  const tX = new Float32Array(sides);
  const tZ = new Float32Array(sides);
  const nX = new Float32Array(sides);
  const nY = new Float32Array(sides);
  const nZ = new Float32Array(sides);
  const lobes = new Float32Array(sides);
  const hasFlute = band.fluteAmp0 > 1e-6 || band.fluteAmp1 > 1e-6;

  for (let i = 0; i < sides; i++) {
    const a = yaw + (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const s0 = sampleFluteRadius(a - yaw, band.r0Base, band.fluteAmp0, flutes);
    const s1 = sampleFluteRadius(a - yaw, band.r1Base, band.fluteAmp1, flutes);
    bX[i] = cx + ca * s0.r;
    bZ[i] = cz + sa * s0.r;
    tX[i] = cx + ca * s1.r;
    tZ[i] = cz + sa * s1.r;
    lobes[i] = hasFlute ? (s0.lobe + s1.lobe) * 0.5 : 1;

    const rAvg = (s0.r + s1.r) * 0.5;
    const drdy = (s1.r - s0.r) / dy;
    const drda = band.smoothFlutes ? (s0.drda + s1.drda) * 0.5 : 0;
    // T_y x T_a points strictly outward for our right-handed Y-up coordinate frame.
    const tax = drda * ca - rAvg * sa;
    const taz = drda * sa + rAvg * ca;
    const tyx = drdy * ca;
    const tyy = 1;
    const tyz = drdy * sa;
    const nx = tyy * taz;
    const ny = tyz * tax - tyx * taz;
    const nz = -tyy * tax;
    const n = normalize3(nx, ny, nz);
    nX[i] = n[0];
    nY[i] = n[1];
    nZ[i] = n[2];
  }

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const ua = i / sides;
    const ub = (i + 1) / sides;

    // Subtle facet-level micro-variation breaks uniformity across repeated vertical staves.
    const staveVar = 0.96 + hashCell(i + Math.round(cx * 3), Math.round(cz * 3), 71 + Math.round(cellSeed * 19)) * 0.08;
    const avgLobe = (lobes[i] + lobes[j]) * 0.5;
    const valleyAo0 = band.smoothFlutes ? 0.66 + 0.34 * lobes[i] : 1.0;
    const valleyAo1 = band.smoothFlutes ? 0.66 + 0.34 * lobes[j] : 1.0;
    // Slight directional highlight roll across front vs side faces enhances cylindrical read indoors.
    const faceMidN = normalize3(nX[i] + nX[j], nY[i] + nY[j], nZ[i] + nZ[j]);
    const wrapLight = 0.93 + 0.09 * clamp01(faceMidN[0] * 0.45 - faceMidN[2] * 0.45 + 0.5);

    let quadColor = band.paint;
    let quadRole = band.role;
    if (band.flutePaint && band.ridgePaint && hasFlute) {
      if (avgLobe < 0.60) {
        quadColor = blendPaint(band.flutePaint, band.paint, avgLobe / 0.60);
        quadRole = 'flute';
      } else {
        const rt = clamp01((avgLobe - 0.60) / 0.40);
        quadColor = blendPaint(band.paint, band.ridgePaint, rt);
        quadRole = rt > 0.65 ? 'ridge' : band.role;
      }
    }
    const shadedColor = varyPaint(quadColor, staveVar * wrapLight, (staveVar - 1.0) * 0.22);

    ensureOutwardQuad(
      sink,
      bX[j], band.y0, bZ[j], nX[j], nY[j], nZ[j], ub, v0, band.ao0 * valleyAo1,
      bX[i], band.y0, bZ[i], nX[i], nY[i], nZ[i], ua, v0, band.ao0 * valleyAo0,
      tX[i], band.y1, tZ[i], nX[i], nY[i], nZ[i], ua, v1, band.ao1 * valleyAo0,
      tX[j], band.y1, tZ[j], nX[j], nY[j], nZ[j], ub, v1, band.ao1 * valleyAo1,
      shadedColor,
      quadRole,
    );
  }
}

function emitAxisBox(
  sink: IndoorColumnQuadSink,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  color: LinearPaint,
  role: IndoorColumnPartRole,
  aoBot: number,
  aoTop: number,
  capTop: boolean,
  capBottom: boolean,
): void {
  const u0 = 0.22;
  const u1 = 0.78;
  const v0 = SAFE_WALL_V_MIN;
  const v1 = SAFE_WALL_V_MAX;
  // South (+Z)
  ensureOutwardQuad(sink, x0, y0, z1, 0, 0, 1, u0, v0, aoBot, x1, y0, z1, 0, 0, 1, u1, v0, aoBot, x1, y1, z1, 0, 0, 1, u1, v1, aoTop, x0, y1, z1, 0, 0, 1, u0, v1, aoTop, color, role);
  // North (-Z)
  ensureOutwardQuad(sink, x1, y0, z0, 0, 0, -1, u0, v0, aoBot, x0, y0, z0, 0, 0, -1, u1, v0, aoBot, x0, y1, z0, 0, 0, -1, u1, v1, aoTop, x1, y1, z0, 0, 0, -1, u0, v1, aoTop, color, role);
  // East (+X)
  ensureOutwardQuad(sink, x1, y0, z1, 1, 0, 0, u0, v0, aoBot, x1, y0, z0, 1, 0, 0, u1, v0, aoBot, x1, y1, z0, 1, 0, 0, u1, v1, aoTop, x1, y1, z1, 1, 0, 0, u0, v1, aoTop, color, role);
  // West (-X)
  ensureOutwardQuad(sink, x0, y0, z0, -1, 0, 0, u0, v0, aoBot, x0, y0, z1, -1, 0, 0, u1, v0, aoBot, x0, y1, z1, -1, 0, 0, u1, v1, aoTop, x0, y1, z0, -1, 0, 0, u0, v1, aoTop, color, role);
  if (capTop) {
    ensureOutwardQuad(sink, x0, y1, z1, 0, 1, 0, u0, v0, aoTop, x1, y1, z1, 0, 1, 0, u1, v0, aoTop, x1, y1, z0, 0, 1, 0, u1, v1, aoTop, x0, y1, z0, 0, 1, 0, u0, v1, aoTop, color, role);
  }
  if (capBottom) {
    ensureOutwardQuad(sink, x0, y0, z0, 0, -1, 0, u0, v0, aoBot, x1, y0, z0, 0, -1, 0, u1, v0, aoBot, x1, y0, z1, 0, -1, 0, u1, v1, aoBot, x0, y0, z1, 0, -1, 0, u0, v1, aoBot, color, role);
  }
}

// Recessed dark shadow baffles seal tangent slits between adjacent columns and
// along map boundaries while remaining tucked behind the rounded front curves.
function emitSeamBaffles(
  sink: IndoorColumnQuadSink,
  cx: number,
  yBase: number,
  cz: number,
  wallH: number,
  neighbors: IndoorColumnNeighbors,
  seamColor: LinearPaint,
): void {
  const halfT = 0.145;
  const reach = 0.50;
  const y1 = yBase + wallH;
  if (neighbors.connectE) {
    emitAxisBox(sink, cx, yBase, cz - halfT, cx + reach, y1, cz + halfT, seamColor, 'seam', 0.52, 0.72, false, false);
  }
  if (neighbors.connectW) {
    emitAxisBox(sink, cx - reach, yBase, cz - halfT, cx, y1, cz + halfT, seamColor, 'seam', 0.52, 0.72, false, false);
  }
  if (neighbors.connectS) {
    emitAxisBox(sink, cx - halfT, yBase, cz, cx + halfT, y1, cz + reach, seamColor, 'seam', 0.52, 0.72, false, false);
  }
  if (neighbors.connectN) {
    emitAxisBox(sink, cx - halfT, yBase, cz - reach, cx + halfT, y1, cz, seamColor, 'seam', 0.52, 0.72, false, false);
  }
}

function emitSingleColumn(
  sink: IndoorColumnQuadSink,
  x: number,
  yBase: number,
  z: number,
  wallH: number,
  neighbors: IndoorColumnNeighbors,
  palette: IndoorColumnPalette,
): void {
  const cx = x + 0.5;
  const cz = z + 0.5;
  const seed = hashCell(x, z, 11);
  const hueDrift = (hashCell(x, z, 29) - 0.5) * 0.14;
  const valGain = 0.92 + seed * 0.15;

  const plinth = varyPaint(palette.plinth, valGain * 0.98, hueDrift * 0.4);
  const lowerShaft = varyPaint(palette.shaft, valGain * 0.95, hueDrift);
  const upperShaft = varyPaint(palette.shaft, valGain * 1.03, hueDrift * 0.8 - 0.02);
  const flute = varyPaint(palette.flute, valGain, hueDrift * 0.7);
  const ridge = varyPaint(palette.ridge, valGain, hueDrift * 0.9);
  const collar = varyPaint(palette.collar, valGain, hueDrift * 0.5);
  const cap = varyPaint(palette.cap, valGain * 0.98, hueDrift * 0.35);
  const seam = varyPaint(palette.seam, 0.94 + seed * 0.12, 0);

  // 24 segments with 8 broad rounded staves symmetrically aligned to cardinal grid axes.
  const sides = 24;
  const flutes = 8;
  const y = (t: number) => yBase + wallH * t;

  const bands: RingProfile[] = [
    // Grounded broad stone plinth + contact darkening right at y=0.
    { y0: y(0.0), y1: y(0.065), r0Base: 0.480, r1Base: 0.474, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.56, ao1: 0.88, paint: plinth, role: 'plinth', smoothFlutes: false },
    // Sloped chamfered base collar catching overhead light bounce.
    { y0: y(0.065), y1: y(0.105), r0Base: 0.474, r1Base: 0.412, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.84, ao1: 0.98, paint: collar, role: 'collar', smoothFlutes: false },
    // Recessed neck reveal separating plinth from fluted lower drum.
    { y0: y(0.105), y1: y(0.122), r0Base: 0.412, r1Base: 0.412, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.60, ao1: 0.66, paint: seam, role: 'seam', smoothFlutes: false },
    // Lower flare seamlessly opening into 8 fluted jade staves (watertight, zero ledge cracks).
    { y0: y(0.122), y1: y(0.142), r0Base: 0.412, r1Base: 0.418, fluteAmp0: 0, fluteAmp1: 0.044, ao0: 0.72, ao1: 0.88, paint: lowerShaft, flutePaint: flute, ridgePaint: ridge, role: 'shaft', smoothFlutes: true },
    // Lower fluted jade drum with subtle upward entasis swell.
    { y0: y(0.142), y1: y(0.462), r0Base: 0.418, r1Base: 0.424, fluteAmp0: 0.044, fluteAmp1: 0.044, ao0: 0.86, ao1: 0.97, paint: lowerShaft, flutePaint: flute, ridgePaint: ridge, role: 'shaft', smoothFlutes: true },
    // Watertight beveled mid-height carved drum band / astragal ring near first-person eye height.
    { y0: y(0.462), y1: y(0.480), r0Base: 0.424, r1Base: 0.466, fluteAmp0: 0.044, fluteAmp1: 0, ao0: 0.72, ao1: 0.94, paint: collar, role: 'collar', smoothFlutes: false },
    { y0: y(0.480), y1: y(0.514), r0Base: 0.466, r1Base: 0.466, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.84, ao1: 0.98, paint: collar, role: 'collar', smoothFlutes: false },
    { y0: y(0.514), y1: y(0.532), r0Base: 0.466, r1Base: 0.422, fluteAmp0: 0, fluteAmp1: 0.044, ao0: 0.98, ao1: 0.82, paint: collar, role: 'collar', smoothFlutes: false },
    // Upper fluted jade drum gently tapering toward the capital necking.
    { y0: y(0.532), y1: y(0.855), r0Base: 0.422, r1Base: 0.410, fluteAmp0: 0.044, fluteAmp1: 0.038, ao0: 0.94, ao1: 0.86, paint: upperShaft, flutePaint: flute, ridgePaint: ridge, role: 'shaft', smoothFlutes: true },
    // Watertight neck transition into flared echinus capital and crown rim flush with the ceiling.
    { y0: y(0.855), y1: y(0.872), r0Base: 0.410, r1Base: 0.412, fluteAmp0: 0.038, fluteAmp1: 0, ao0: 0.74, ao1: 0.72, paint: seam, role: 'seam', smoothFlutes: false },
    { y0: y(0.872), y1: y(0.935), r0Base: 0.412, r1Base: 0.476, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.74, ao1: 0.96, paint: collar, role: 'collar', smoothFlutes: false },
    { y0: y(0.935), y1: y(1.0), r0Base: 0.476, r1Base: 0.480, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.92, ao1: 0.76, paint: cap, role: 'cap', smoothFlutes: false },
  ];

  for (const band of bands) {
    emitColumnBand(sink, cx, cz, sides, flutes, Math.PI / 8, wallH, yBase, band, seed);
  }
  emitSeamBaffles(sink, cx, yBase, cz, wallH, neighbors, seam);
}

function emitClusterColumn(
  sink: IndoorColumnQuadSink,
  x: number,
  yBase: number,
  z: number,
  wallH: number,
  neighbors: IndoorColumnNeighbors,
  palette: IndoorColumnPalette,
): void {
  const cx = x + 0.5;
  const cz = z + 0.5;
  const seed = hashCell(x, z, 43);
  const hueDrift = (hashCell(x, z, 59) - 0.5) * 0.14;
  const valGain = 0.92 + seed * 0.14;

  const plinth = varyPaint(palette.plinth, valGain, hueDrift * 0.4);
  const collar = varyPaint(palette.collar, valGain, hueDrift * 0.5);
  const cap = varyPaint(palette.cap, valGain, hueDrift * 0.3);
  const seam = varyPaint(palette.seam, 0.92 + seed * 0.14, 0);
  const y = (t: number) => yBase + wallH * t;

  // Shared grounded stone plinth & upper crown tie cap frame the 2x2 post bundle.
  emitAxisBox(sink, x + 0.03, y(0.0), z + 0.03, x + 0.97, y(0.075), z + 0.97, plinth, 'plinth', 0.56, 0.90, true, false);
  emitAxisBox(sink, x + 0.045, y(0.075), z + 0.045, x + 0.955, y(0.105), z + 0.955, collar, 'collar', 0.80, 0.94, true, false);
  emitAxisBox(sink, x + 0.045, y(0.895), z + 0.045, x + 0.955, y(0.925), z + 0.955, collar, 'collar', 0.78, 0.94, false, true);
  emitAxisBox(sink, x + 0.03, y(0.925), z + 0.03, x + 0.97, y(1.0), z + 0.97, cap, 'cap', 0.90, 0.76, false, true);

  // Dark inner core closes diagonal sightlines through the bundle while preserving deep shadow grooves.
  emitAxisBox(sink, cx - 0.15, y(0.105), cz - 0.15, cx + 0.15, y(0.895), cz + 0.15, seam, 'seam', 0.52, 0.66, false, false);

  // Four slender fluted jade posts tucked cleanly inside cell bounds (0.24 + 0.212 = 0.452 < 0.50).
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-0.24, -0.24],
    [0.24, -0.24],
    [-0.24, 0.24],
    [0.24, 0.24],
  ];
  for (let p = 0; p < offsets.length; p++) {
    const [ox, oz] = offsets[p];
    const pSeed = hashCell(x * 2 + (ox > 0 ? 1 : 0), z * 2 + (oz > 0 ? 1 : 0), 83);
    const pGain = valGain * (0.94 + pSeed * 0.12);
    const pHue = hueDrift + (pSeed - 0.5) * 0.06;
    const shaft = varyPaint(palette.shaft, pGain, pHue);
    const flute = varyPaint(palette.flute, pGain, pHue * 0.8);
    const ridge = varyPaint(palette.ridge, pGain, pHue);
    const postYaw = p * (Math.PI * 0.25);

    const bands: RingProfile[] = [
      { y0: y(0.105), y1: y(0.468), r0Base: 0.172, r1Base: 0.176, fluteAmp0: 0.026, fluteAmp1: 0.026, ao0: 0.80, ao1: 0.96, paint: shaft, flutePaint: flute, ridgePaint: ridge, role: 'shaft', smoothFlutes: true },
      { y0: y(0.468), y1: y(0.484), r0Base: 0.176, r1Base: 0.212, fluteAmp0: 0.026, fluteAmp1: 0, ao0: 0.76, ao1: 0.94, paint: collar, role: 'collar', smoothFlutes: false },
      { y0: y(0.484), y1: y(0.516), r0Base: 0.212, r1Base: 0.212, fluteAmp0: 0, fluteAmp1: 0, ao0: 0.84, ao1: 0.98, paint: collar, role: 'collar', smoothFlutes: false },
      { y0: y(0.516), y1: y(0.532), r0Base: 0.212, r1Base: 0.175, fluteAmp0: 0, fluteAmp1: 0.026, ao0: 0.98, ao1: 0.82, paint: collar, role: 'collar', smoothFlutes: false },
      { y0: y(0.532), y1: y(0.895), r0Base: 0.175, r1Base: 0.168, fluteAmp0: 0.026, fluteAmp1: 0.022, ao0: 0.94, ao1: 0.84, paint: shaft, flutePaint: flute, ridgePaint: ridge, role: 'shaft', smoothFlutes: true },
    ];
    for (const band of bands) {
      emitColumnBand(sink, cx + ox, cz + oz, 18, 6, postYaw, wallH, yBase, band, pSeed);
    }
  }

  emitSeamBaffles(sink, cx, yBase, cz, wallH, neighbors, seam);
}

/**
 * Emits an original segmented fluted column (single or 2x2 bundled cluster)
 * strictly within the existing solid cell `[x, x+1] x [z, z+1]` and height `[yBase, yBase + wallH]`.
 * Fully surrounded interior columns emit zero geometry.
 */
export function emitIndoorColumn(
  sink: IndoorColumnQuadSink,
  variant: IndoorColumnVariant,
  x: number,
  yBase: number,
  z: number,
  wallH: number,
  neighbors: IndoorColumnNeighbors,
  palette: IndoorColumnPalette,
): void {
  if (neighbors.occludedAll || wallH <= 0.1) return;
  if (variant === 'cluster') {
    emitClusterColumn(sink, x, yBase, z, wallH, neighbors, palette);
  } else {
    emitSingleColumn(sink, x, yBase, z, wallH, neighbors, palette);
  }
}
