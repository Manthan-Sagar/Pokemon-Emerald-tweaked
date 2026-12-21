// Bespoke 3D voxel prop silhouettes, GBA elevation resolver, and interior wall trim kit
// for Pokémon Emerald's WebGL2 first-person renderer.
// Matches VERTEX_FLOATS = 10: [x, y, z, nx, ny, nz, u, v, ao, wind].

export interface VoxelQuadSink {
  vert(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    ao: number,
    wind: number,
  ): void;
  quad(
    x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
    x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
    x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
    x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
    nx: number, ny: number, nz: number,
  ): void;
}

export interface PropUvHelper {
  mtUv(mt: number): [number, number, number, number];
  pxUv(mt: number, px: number, py: number): [number, number, number, number];
}

export interface PropAccent {
  wood?: [number, number, number];
  trim?: [number, number, number];
}

export type VoxelPropKind =
  | 'pc'
  | 'tv'
  | 'counter'
  | 'bookshelf'
  | 'vase'
  | 'trashCan'
  | 'berrySoil'
  | 'sign'
  | 'crate';

// Exact metatile behavior IDs from pokeemerald/include/constants/metatile_behaviors.h
export const MB_COUNTER = 0x80;
export const MB_PC = 0x83;
export const MB_TELEVISION = 0x86;
export const MB_BERRY_TREE_SOIL = 0xa0;
export const MB_PICTURE_BOOK_SHELF = 0xe0;
export const MB_BOOKSHELF = 0xe1;
export const MB_POKEMON_CENTER_BOOKSHELF = 0xe2;
export const MB_VASE = 0xe3;
export const MB_TRASH_CAN = 0xe4;
export const MB_SHOP_SHELF = 0xe5;

// Conservative GBA elevation constants (Emerald standard ground is elev = 3).
export const SURFACE_ELEV_BASE = 3;
export const SURFACE_ELEV_STEP = 0.22;
export const SURFACE_WATER_Y = -0.09;
export const SURFACE_MIN_Y = -0.36;
export const SURFACE_MAX_Y = 1.54;
export const BRIDGE_DECK_LIFT = 0.06;

function clampY(y: number): number {
  const clamped = Math.max(SURFACE_MIN_Y, Math.min(SURFACE_MAX_Y, y));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Resolves a GBA metatile elevation nibble (`raw >> 12 & 0xf`) into a grounded world Y height.
 * Standard Emerald ground (`elev = 3`) and universal transitions (`elev = 0`) stay at `0.0`.
 */
export function resolveSurfaceY(
  elev: number,
  isWater: boolean,
  isOutdoor: boolean,
  isCave: boolean,
  isBridgeDeck = false,
): number {
  const e = Number.isFinite(elev)
    ? Math.max(0, Math.min(15, Math.trunc(elev)))
    : SURFACE_ELEV_BASE;

  // In Pokémon Emerald, elev = 0 and elev = 15 (0x0f) are universal/transition markers, not high tiers.
  if (isWater) {
    if (e <= SURFACE_ELEV_BASE || e === 15) {
      return SURFACE_WATER_Y;
    }
    return clampY((e - SURFACE_ELEV_BASE) * SURFACE_ELEV_STEP + SURFACE_WATER_Y);
  }

  if (e === 0 || e === 15 || e === SURFACE_ELEV_BASE) {
    return isBridgeDeck ? clampY(BRIDGE_DECK_LIFT) : 0;
  }

  const step = isOutdoor || isCave ? SURFACE_ELEV_STEP : SURFACE_ELEV_STEP * 0.5;
  const raw = (e - SURFACE_ELEV_BASE) * step;
  return clampY(isBridgeDeck ? raw + BRIDGE_DECK_LIFT : raw);
}

/**
 * Maps exact pokeemerald `MB_*` metatile behavior IDs to bespoke 3D prop kinds.
 */
export function classifyPropBehavior(behavior: number): VoxelPropKind | null {
  switch (behavior) {
    case MB_COUNTER:
      return 'counter';
    case MB_PC:
      return 'pc';
    case MB_TELEVISION:
      return 'tv';
    case MB_BERRY_TREE_SOIL:
      return 'berrySoil';
    case MB_PICTURE_BOOK_SHELF:
    case MB_BOOKSHELF:
    case MB_POKEMON_CENTER_BOOKSHELF:
    case MB_SHOP_SHELF:
      return 'bookshelf';
    case MB_VASE:
      return 'vase';
    case MB_TRASH_CAN:
      return 'trashCan';
    default:
      return null;
  }
}

type UvRect = [number, number, number, number];

function pxCenter(uv: PropUvHelper, mt: number, px: number, py: number): [number, number] {
  const [u0, v0, u1, v1] = uv.pxUv(mt, px, py);
  return [(u0 + u1) * 0.5, (v0 + v1) * 0.5];
}

function accentCenter(
  uv: PropUvHelper,
  spec: [number, number, number] | undefined,
  fallbackMt: number,
  px: number,
  py: number,
): [number, number] {
  if (spec) return pxCenter(uv, spec[0], spec[1], spec[2]);
  return pxCenter(uv, fallbackMt, px, py);
}

function subUvRect(rect: UvRect, s0: number, t0: number, s1: number, t1: number): UvRect {
  const du = rect[2] - rect[0];
  const dv = rect[3] - rect[1];
  return [
    rect[0] + du * s0,
    rect[1] + dv * t0,
    rect[0] + du * s1,
    rect[1] + dv * t1,
  ];
}

function emitFaceTri(
  buf: VoxelQuadSink,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number,
): void {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-6) return;
  nx /= len;
  ny /= len;
  nz /= len;
  buf.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, 0);
  buf.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, 0);
  buf.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, 0);
}

function emitFaceQuad(
  buf: VoxelQuadSink,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number,
  x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number,
): void {
  emitFaceTri(buf, x0, y0, z0, u0, v0, ao0, x1, y1, z1, u1, v1, ao1, x2, y2, z2, u2, v2, ao2);
  emitFaceTri(buf, x0, y0, z0, u0, v0, ao0, x2, y2, z2, u2, v2, ao2, x3, y3, z3, u3, v3, ao3);
}

function emitBox(
  buf: VoxelQuadSink,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  rect: UvRect,
  aoBot = 0.76,
  aoTop = 1.0,
  skipBottom = true,
  sideRect?: UvRect,
  topRect?: UvRect,
): void {
  const [fu0, fv0, fu1, fv1] = rect;
  const [su0, sv0, su1, sv1] = sideRect ?? rect;
  const [tu0, tv0, tu1, tv1] = topRect ?? rect;
  const aoSideBot = aoBot * 0.96;
  const aoSideTop = aoTop * 0.95;

  // South (+Z)
  buf.quad(
    x0, y0, z1, fu0, fv1, aoBot, 0,
    x1, y0, z1, fu1, fv1, aoBot, 0,
    x1, y1, z1, fu1, fv0, aoTop, 0,
    x0, y1, z1, fu0, fv0, aoTop, 0,
    0, 0, 1,
  );
  // North (-Z)
  buf.quad(
    x1, y0, z0, fu0, fv1, aoBot * 0.90, 0,
    x0, y0, z0, fu1, fv1, aoBot * 0.90, 0,
    x0, y1, z0, fu1, fv0, aoTop * 0.92, 0,
    x1, y1, z0, fu0, fv0, aoTop * 0.92, 0,
    0, 0, -1,
  );
  // East (+X)
  buf.quad(
    x1, y0, z1, su0, sv1, aoSideBot, 0,
    x1, y0, z0, su1, sv1, aoSideBot, 0,
    x1, y1, z0, su1, sv0, aoSideTop, 0,
    x1, y1, z1, su0, sv0, aoSideTop, 0,
    1, 0, 0,
  );
  // West (-X)
  buf.quad(
    x0, y0, z0, su0, sv1, aoSideBot, 0,
    x0, y0, z1, su1, sv1, aoSideBot, 0,
    x0, y1, z1, su1, sv0, aoSideTop, 0,
    x0, y1, z0, su0, sv0, aoSideTop, 0,
    -1, 0, 0,
  );
  // Top (+Y)
  buf.quad(
    x0, y1, z1, tu0, tv1, aoTop, 0,
    x1, y1, z1, tu1, tv1, aoTop, 0,
    x1, y1, z0, tu1, tv0, aoTop, 0,
    x0, y1, z0, tu0, tv0, aoTop, 0,
    0, 1, 0,
  );
  if (!skipBottom) {
    buf.quad(
      x0, y0, z0, tu0, tv0, aoBot * 0.85, 0,
      x1, y0, z0, tu1, tv0, aoBot * 0.85, 0,
      x1, y0, z1, tu1, tv1, aoBot * 0.85, 0,
      x0, y0, z1, tu0, tv1, aoBot * 0.85, 0,
      0, -1, 0,
    );
  }
}

function emitSolidBox(
  buf: VoxelQuadSink,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  u: number, v: number,
  aoBot = 0.76,
  aoTop = 1.0,
  skipBottom = true,
): void {
  const rect: UvRect = [u, v, u, v];
  emitBox(buf, x0, y0, z0, x1, y1, z1, rect, aoBot, aoTop, skipBottom);
}

function emitTaperedRing(
  buf: VoxelQuadSink,
  cx: number, cz: number,
  y0: number, y1: number,
  r0: number, r1: number,
  sides: number,
  rect: UvRect,
  aoBot: number,
  aoTop: number,
  capTop: boolean,
  capBottom: boolean,
): void {
  const [u0, v0, u1, v1] = rect;
  const uc = (u0 + u1) * 0.5;
  const vc = (v0 + v1) * 0.5;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const a1 = ((i + 1) / sides) * Math.PI * 2 + Math.PI / sides;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const bx0 = cx + c0 * r0;
    const bz0 = cz + s0 * r0;
    const bx1 = cx + c1 * r0;
    const bz1 = cz + s1 * r0;
    const tx0 = cx + c0 * r1;
    const tz0 = cz + s0 * r1;
    const tx1 = cx + c1 * r1;
    const tz1 = cz + s1 * r1;

    const ua = u0 + ((i / sides) * (u1 - u0));
    const ub = u0 + (((i + 1) / sides) * (u1 - u0));
    const sideTint = 0.90 + 0.12 * Math.sin(a0 + 0.6);

    // Outward winding: (bx1, y0, bz1) -> (bx0, y0, bz0) -> (tx0, y1, tz0) -> (tx1, y1, tz1)
    emitFaceQuad(
      buf,
      bx1, y0, bz1, ub, v1, aoBot * sideTint,
      bx0, y0, bz0, ua, v1, aoBot * sideTint,
      tx0, y1, tz0, ua, v0, aoTop * sideTint,
      tx1, y1, tz1, ub, v0, aoTop * sideTint,
    );

    if (capTop) {
      buf.vert(cx, y1, cz, 0, 1, 0, uc, vc, aoTop, 0);
      buf.vert(tx1, y1, tz1, 0, 1, 0, ub, v0, aoTop * 0.94, 0);
      buf.vert(tx0, y1, tz0, 0, 1, 0, ua, v0, aoTop * 0.94, 0);
    }

    if (capBottom) {
      buf.vert(cx, y0, cz, 0, -1, 0, uc, vc, aoBot * 0.85, 0);
      buf.vert(bx0, y0, bz0, 0, -1, 0, ua, v1, aoBot * 0.82, 0);
      buf.vert(bx1, y0, bz1, 0, -1, 0, ub, v1, aoBot * 0.82, 0);
    }
  }
}

function emitPc(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.55, height);
  const full = uv.mtUv(mt);
  const [wu, wv] = accentCenter(uv, accent?.wood, mt, 2, 13);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 13, 12);
  const screenRect = subUvRect(full, 0.20, 0.16, 0.80, 0.52);

  const deskTopY = yBase + h * 0.44;
  const deskBotY = deskTopY - h * 0.07;

  // Desk pedestals (left leg + right CPU tower cabinet) + recessed modesty panel
  emitSolidBox(solid, x + 0.10, yBase, z + 0.18, x + 0.24, deskBotY, z + 0.80, wu, wv, 0.72, 0.86);
  emitSolidBox(solid, x + 0.68, yBase, z + 0.18, x + 0.90, deskBotY, z + 0.80, tu, tv, 0.72, 0.88);
  emitSolidBox(solid, x + 0.24, yBase + h * 0.08, z + 0.24, x + 0.68, deskBotY, z + 0.34, wu, wv, 0.62, 0.74);

  // Tabletop overhang slab
  emitSolidBox(solid, x + 0.06, deskBotY, z + 0.12, x + 0.94, deskTopY, z + 0.86, wu, wv, 0.82, 1.0);

  // Monitor base & neck pedestal
  const monBaseY = deskTopY + h * 0.05;
  emitSolidBox(solid, x + 0.34, deskTopY, z + 0.28, x + 0.66, monBaseY, z + 0.52, tu, tv, 0.78, 0.92);
  emitSolidBox(solid, x + 0.43, monBaseY, z + 0.32, x + 0.57, deskTopY + h * 0.12, z + 0.46, tu, tv, 0.72, 0.84);

  // Angled CRT monitor housing bezel (reclines slightly backward toward -Z)
  const mbY0 = deskTopY + h * 0.10;
  const mbY1 = yBase + h * 0.98;
  const fzBot = z + 0.52;
  const fzTop = z + 0.44;
  const bzBot = z + 0.22;
  const bzTop = z + 0.18;
  const mx0 = x + 0.18;
  const mx1 = x + 0.82;

  // Front bezel face (+Z tilted slightly +Y)
  emitFaceQuad(
    solid,
    mx0, mbY0, fzBot, tu, tv, 0.84,
    mx1, mbY0, fzBot, tu, tv, 0.84,
    mx1, mbY1, fzTop, tu, tv, 0.98,
    mx0, mbY1, fzTop, tu, tv, 0.98,
  );
  // Rear casing
  emitFaceQuad(
    solid,
    mx1, mbY0, bzBot, tu, tv, 0.68,
    mx0, mbY0, bzBot, tu, tv, 0.68,
    mx0, mbY1, bzTop, tu, tv, 0.82,
    mx1, mbY1, bzTop, tu, tv, 0.82,
  );
  // East (+X) side
  emitFaceQuad(
    solid,
    mx1, mbY0, fzBot, tu, tv, 0.74,
    mx1, mbY0, bzBot, tu, tv, 0.72,
    mx1, mbY1, bzTop, tu, tv, 0.88,
    mx1, mbY1, fzTop, tu, tv, 0.90,
  );
  // West (-X) side
  emitFaceQuad(
    solid,
    mx0, mbY0, bzBot, tu, tv, 0.72,
    mx0, mbY0, fzBot, tu, tv, 0.74,
    mx0, mbY1, fzTop, tu, tv, 0.90,
    mx0, mbY1, bzTop, tu, tv, 0.88,
  );
  // Top crown
  emitFaceQuad(
    solid,
    mx0, mbY1, fzTop, tu, tv, 0.98,
    mx1, mbY1, fzTop, tu, tv, 0.98,
    mx1, mbY1, bzTop, tu, tv, 0.92,
    mx0, mbY1, bzTop, tu, tv, 0.92,
  );
  // Bottom underside
  emitFaceQuad(
    solid,
    mx0, mbY0, bzBot, tu, tv, 0.64,
    mx1, mbY0, bzBot, tu, tv, 0.64,
    mx1, mbY0, fzBot, tu, tv, 0.70,
    mx0, mbY0, fzBot, tu, tv, 0.70,
  );

  // Recessed glowing screen panel inset along the angled front bezel
  const sy0 = mbY0 + (mbY1 - mbY0) * 0.14;
  const sy1 = mbY1 - (mbY1 - mbY0) * 0.12;
  const t0 = (sy0 - mbY0) / (mbY1 - mbY0);
  const t1 = (sy1 - mbY0) / (mbY1 - mbY0);
  const sz0 = fzBot + (fzTop - fzBot) * t0 + 0.008;
  const sz1 = fzBot + (fzTop - fzBot) * t1 + 0.008;
  emitFaceQuad(
    solid,
    mx0 + 0.07, sy0, sz0, screenRect[0], screenRect[3], 0.92,
    mx1 - 0.07, sy0, sz0, screenRect[2], screenRect[3], 0.92,
    mx1 - 0.07, sy1, sz1, screenRect[2], screenRect[1], 1.06,
    mx0 + 0.07, sy1, sz1, screenRect[0], screenRect[1], 1.06,
  );

  // Keyboard tray & raised key lip on tabletop front
  emitSolidBox(solid, x + 0.24, deskTopY, z + 0.58, x + 0.76, deskTopY + h * 0.04, z + 0.80, tu, tv, 0.80, 0.96);
  emitSolidBox(solid, x + 0.27, deskTopY + h * 0.04, z + 0.60, x + 0.73, deskTopY + h * 0.075, z + 0.72, wu, wv, 0.76, 0.94);
}

function emitTv(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.55, height);
  const full = uv.mtUv(mt);
  const [wu, wv] = accentCenter(uv, accent?.wood, mt, 2, 13);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 13, 12);
  const screenRect = subUvRect(full, 0.16, 0.14, 0.84, 0.62);

  // Stand legs
  const legTop = yBase + h * 0.14;
  emitSolidBox(solid, x + 0.14, yBase, z + 0.26, x + 0.26, legTop, z + 0.74, wu, wv, 0.68, 0.82);
  emitSolidBox(solid, x + 0.74, yBase, z + 0.26, x + 0.86, legTop, z + 0.74, wu, wv, 0.68, 0.82);

  // Lower media console cabinet
  const cabTop = yBase + h * 0.36;
  emitSolidBox(solid, x + 0.10, legTop, z + 0.22, x + 0.90, cabTop, z + 0.78, wu, wv, 0.74, 0.92);
  // Subtle front console trim bar
  emitSolidBox(solid, x + 0.16, legTop + h * 0.05, z + 0.78, x + 0.84, cabTop - h * 0.05, z + 0.81, tu, tv, 0.76, 0.88);

  // TV rear housing body (recessed plane behind the bezel frame)
  const tvBot = cabTop;
  const tvTop = yBase + h;
  emitSolidBox(solid, x + 0.12, tvBot, z + 0.24, x + 0.88, tvTop, z + 0.70, tu, tv, 0.72, 0.94);

  // Framed front screen bezel (4 protruding surround rails)
  const bZ0 = z + 0.70;
  const bZ1 = z + 0.79;
  const railW = 0.08;
  const railH = (tvTop - tvBot) * 0.14;
  emitSolidBox(solid, x + 0.12, tvBot, bZ0, x + 0.88, tvBot + railH, bZ1, tu, tv, 0.78, 0.92);
  emitSolidBox(solid, x + 0.12, tvTop - railH, bZ0, x + 0.88, tvTop, bZ1, tu, tv, 0.88, 1.0);
  emitSolidBox(solid, x + 0.12, tvBot + railH, bZ0, x + 0.12 + railW, tvTop - railH, bZ1, tu, tv, 0.80, 0.94);
  emitSolidBox(solid, x + 0.88 - railW, tvBot + railH, bZ0, x + 0.88, tvTop - railH, bZ1, tu, tv, 0.80, 0.94);

  // Recessed glass screen panel
  const sy0 = tvBot + railH;
  const sy1 = tvTop - railH;
  const sx0 = x + 0.12 + railW;
  const sx1 = x + 0.88 - railW;
  const sz = z + 0.715;
  solid.quad(
    sx0, sy0, sz, screenRect[0], screenRect[3], 0.86, 0,
    sx1, sy0, sz, screenRect[2], screenRect[3], 0.86, 0,
    sx1, sy1, sz, screenRect[2], screenRect[1], 1.05, 0,
    sx0, sy1, sz, screenRect[0], screenRect[1], 1.05, 0,
    0, 0, 1,
  );
}

function emitCounter(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.45, height);
  const full = uv.mtUv(mt);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 8, 14);
  const bodyRect = subUvRect(full, 0.06, 0.25, 0.94, 0.85);
  const topRect = subUvRect(full, 0.04, 0.04, 0.96, 0.30);

  const baseH = yBase + h * 0.14;
  const topBot = yBase + h * 0.84;
  const topY = yBase + h;

  // Recessed kickbase plinth
  emitSolidBox(solid, x + 0.08, yBase, z + 0.14, x + 0.92, baseH, z + 0.84, tu, tv, 0.64, 0.76);

  // Main counter body
  emitBox(solid, x + 0.05, baseH, z + 0.09, x + 0.95, topBot, z + 0.89, bodyRect, 0.76, 0.94);

  // Front decorative trim band
  const bandY0 = baseH + (topBot - baseH) * 0.42;
  const bandY1 = bandY0 + (topBot - baseH) * 0.16;
  emitSolidBox(solid, x + 0.04, bandY0, z + 0.89, x + 0.96, bandY1, z + 0.93, tu, tv, 0.78, 0.92);
  emitSolidBox(solid, x + 0.04, bandY0, z + 0.05, x + 0.96, bandY1, z + 0.09, tu, tv, 0.74, 0.88);

  // Overhanging countertop lip
  emitBox(solid, x + 0.01, topBot, z + 0.03, x + 0.99, topY, z + 0.97, topRect, 0.84, 1.02, false);
}

function emitBookshelf(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.85, height);
  const full = uv.mtUv(mt);
  const [wu, wv] = accentCenter(uv, accent?.wood, mt, 1, 2);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 14, 14);

  const outerX0 = x + 0.04;
  const outerX1 = x + 0.96;
  const outerZ0 = z + 0.14;
  const outerZ1 = z + 0.86;
  const stileW = 0.09;
  const innerX0 = outerX0 + stileW;
  const innerX1 = outerX1 - stileW;
  const plinthTop = yBase + h * 0.10;
  const capBot = yBase + h * 0.91;

  // Recessed darker backing panel
  emitSolidBox(solid, outerX0, yBase, outerZ0, outerX1, capBot, z + 0.42, tu, tv, 0.54, 0.66);

  // Left & right side frame stiles
  emitSolidBox(solid, outerX0, yBase, z + 0.42, innerX0, capBot, outerZ1, wu, wv, 0.74, 0.94);
  emitSolidBox(solid, innerX1, yBase, z + 0.42, outerX1, capBot, outerZ1, wu, wv, 0.74, 0.94);

  // Bottom plinth & overhanging crown cap
  emitSolidBox(solid, outerX0, yBase, z + 0.42, outerX1, plinthTop, outerZ1 + 0.02, wu, wv, 0.70, 0.84);
  emitSolidBox(solid, outerX0 - 0.02, capBot, outerZ0 - 0.02, outerX1 + 0.02, yBase + h, outerZ1 + 0.04, wu, wv, 0.84, 1.02, false);

  // 3 distinct horizontal shelf ledges + recessed book/merchandise rows
  const bayH = (capBot - plinthTop) / 3;
  for (let i = 0; i < 3; i++) {
    const sy0 = plinthTop + i * bayH;
    const sy1 = sy0 + bayH;
    const ledgeH = bayH * 0.18;
    // Shelf ledge (upper two separate bays; lowest rests on plinth)
    if (i > 0) {
      emitSolidBox(solid, innerX0, sy0, z + 0.42, innerX1, sy0 + ledgeH, outerZ1 - 0.01, wu, wv, 0.78, 0.95);
    }
    const rowBot = i > 0 ? sy0 + ledgeH : sy0;
    const rowTop = sy1 - bayH * 0.08;
    const uvSlice = subUvRect(full, 0.10, 0.15 + (2 - i) * 0.24, 0.90, 0.37 + (2 - i) * 0.24);
    // Recessed book spine block with crisp depth shadow
    emitBox(
      solid,
      innerX0 + 0.01, rowBot, z + 0.42,
      innerX1 - 0.01, rowTop, outerZ1 - 0.09,
      uvSlice,
      0.74, 0.92,
    );
  }
}

function emitVase(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.35, height);
  const full = uv.mtUv(mt);
  const bodyRect = subUvRect(full, 0.16, 0.18, 0.84, 0.86);
  const rimRect = accent?.trim
    ? [
        ...accentCenter(uv, accent.trim, mt, 8, 2),
        ...accentCenter(uv, accent.trim, mt, 8, 2),
      ] as UvRect
    : subUvRect(full, 0.22, 0.06, 0.78, 0.26);

  const cx = x + 0.5;
  const cz = z + 0.5;
  const sides = 8; // crisp octagonal silhouette

  // Foot ring, belly bulge, tapered shoulder, flared closed rim collar
  emitTaperedRing(solid, cx, cz, yBase, yBase + h * 0.14, 0.21, 0.23, sides, rimRect, 0.68, 0.82, false, false);
  emitTaperedRing(solid, cx, cz, yBase + h * 0.14, yBase + h * 0.56, 0.23, 0.30, sides, bodyRect, 0.76, 0.96, false, false);
  emitTaperedRing(solid, cx, cz, yBase + h * 0.56, yBase + h * 0.82, 0.30, 0.18, sides, bodyRect, 0.88, 0.98, false, false);
  emitTaperedRing(solid, cx, cz, yBase + h * 0.82, yBase + h, 0.18, 0.23, sides, rimRect, 0.82, 1.0, true, false);
}

function emitTrashCan(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.35, height);
  const full = uv.mtUv(mt);
  const bodyRect = subUvRect(full, 0.16, 0.22, 0.84, 0.88);
  const [ru, rv] = accentCenter(uv, accent?.trim, mt, 8, 3);
  const rimRect: UvRect = [ru, rv, ru, rv];

  const cx = x + 0.5;
  const cz = z + 0.5;
  const sides = 6; // crisp hexagonal tapered bin

  // Base foot ring, tapered body, overhanging rim collar with closed solid lid
  emitTaperedRing(solid, cx, cz, yBase, yBase + h * 0.10, 0.22, 0.23, sides, rimRect, 0.66, 0.78, false, false);
  emitTaperedRing(solid, cx, cz, yBase + h * 0.10, yBase + h * 0.84, 0.23, 0.29, sides, bodyRect, 0.74, 0.94, false, false);
  emitTaperedRing(solid, cx, cz, yBase + h * 0.84, yBase + h, 0.31, 0.31, sides, rimRect, 0.82, 1.0, true, true);
}

function emitBerrySoil(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.18, height);
  const full = uv.mtUv(mt);
  const bedRect = subUvRect(full, 0.10, 0.10, 0.90, 0.90);
  const [du, dv] = accentCenter(uv, accent?.trim, mt, 7, 11);

  const bedTop = yBase + h * 0.54;
  // Beveled trapezoidal soil bed mound
  const ox0 = x + 0.04;
  const ox1 = x + 0.96;
  const oz0 = z + 0.04;
  const oz1 = z + 0.96;
  const ix0 = x + 0.11;
  const ix1 = x + 0.89;
  const iz0 = z + 0.11;
  const iz1 = z + 0.89;

  // 4 sloped bevel sides
  emitFaceQuad(solid, ox0, yBase, oz1, bedRect[0], bedRect[3], 0.66, ox1, yBase, oz1, bedRect[2], bedRect[3], 0.66, ix1, bedTop, iz1, bedRect[2], bedRect[1], 0.90, ix0, bedTop, iz1, bedRect[0], bedRect[1], 0.90);
  emitFaceQuad(solid, ox1, yBase, oz0, bedRect[0], bedRect[3], 0.62, ox0, yBase, oz0, bedRect[2], bedRect[3], 0.62, ix0, bedTop, iz0, bedRect[2], bedRect[1], 0.86, ix1, bedTop, iz0, bedRect[0], bedRect[1], 0.86);
  emitFaceQuad(solid, ox1, yBase, oz1, bedRect[0], bedRect[3], 0.64, ox1, yBase, oz0, bedRect[2], bedRect[3], 0.64, ix1, bedTop, iz0, bedRect[2], bedRect[1], 0.88, ix1, bedTop, iz1, bedRect[0], bedRect[1], 0.88);
  emitFaceQuad(solid, ox0, yBase, oz0, bedRect[0], bedRect[3], 0.64, ox0, yBase, oz1, bedRect[2], bedRect[3], 0.64, ix0, bedTop, iz1, bedRect[2], bedRect[1], 0.88, ix0, bedTop, iz0, bedRect[0], bedRect[1], 0.88);
  // Flat dark furrow bed top
  solid.quad(
    ix0, bedTop, iz1, du, dv, 0.72, 0,
    ix1, bedTop, iz1, du, dv, 0.72, 0,
    ix1, bedTop, iz0, du, dv, 0.72, 0,
    ix0, bedTop, iz0, du, dv, 0.72, 0,
    0, 1, 0,
  );

  // 3 parallel dark tilled dirt ridges running along X
  const ridgeTop = yBase + h;
  for (let i = 0; i < 3; i++) {
    const cz = z + 0.24 + i * 0.26;
    const hw = 0.10;
    const tw = 0.04;
    const rx0 = x + 0.16;
    const rx1 = x + 0.84;
    // South flank
    emitFaceQuad(solid, rx0, bedTop, cz + hw, bedRect[0], bedRect[3], 0.72, rx1, bedTop, cz + hw, bedRect[2], bedRect[3], 0.72, rx1, ridgeTop, cz + tw, bedRect[2], bedRect[1], 0.96, rx0, ridgeTop, cz + tw, bedRect[0], bedRect[1], 0.96);
    // North flank
    emitFaceQuad(solid, rx1, bedTop, cz - hw, bedRect[0], bedRect[3], 0.68, rx0, bedTop, cz - hw, bedRect[2], bedRect[3], 0.68, rx0, ridgeTop, cz - tw, bedRect[2], bedRect[1], 0.92, rx1, ridgeTop, cz - tw, bedRect[0], bedRect[1], 0.92);
    // Crest
    solid.quad(rx0, ridgeTop, cz + tw, du, dv, 0.96, 0, rx1, ridgeTop, cz + tw, du, dv, 0.96, 0, rx1, ridgeTop, cz - tw, du, dv, 0.96, 0, rx0, ridgeTop, cz - tw, du, dv, 0.96, 0, 0, 1, 0);
    // End caps
    emitFaceQuad(solid, rx0, bedTop, cz - hw, du, dv, 0.70, rx0, bedTop, cz + hw, du, dv, 0.70, rx0, ridgeTop, cz + tw, du, dv, 0.90, rx0, ridgeTop, cz - tw, du, dv, 0.90);
    emitFaceQuad(solid, rx1, bedTop, cz + hw, du, dv, 0.70, rx1, bedTop, cz - hw, du, dv, 0.70, rx1, ridgeTop, cz - tw, du, dv, 0.90, rx1, ridgeTop, cz + tw, du, dv, 0.90);
  }
}

function emitSign(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.55, height);
  const full = uv.mtUv(mt);
  const [wu, wv] = accentCenter(uv, accent?.wood, mt, 8, 14);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 2, 2);

  // Base collar & centered wooden post
  emitSolidBox(solid, x + 0.40, yBase, z + 0.40, x + 0.60, yBase + h * 0.08, z + 0.60, tu, tv, 0.70, 0.84);
  emitSolidBox(solid, x + 0.43, yBase + h * 0.08, z + 0.43, x + 0.57, yBase + h * 0.46, z + 0.57, wu, wv, 0.76, 0.90);

  // Beveled signboard frame backing
  const bY0 = yBase + h * 0.42;
  const bY1 = yBase + h * 0.88;
  emitSolidBox(solid, x + 0.12, bY0, z + 0.37, x + 0.88, bY1, z + 0.63, tu, tv, 0.80, 0.94);

  // Front & back inset sign graphic panels
  const faceRect = subUvRect(full, 0.08, 0.08, 0.92, 0.68);
  solid.quad(
    x + 0.17, bY0 + h * 0.05, z + 0.642, faceRect[0], faceRect[3], 0.90, 0,
    x + 0.83, bY0 + h * 0.05, z + 0.642, faceRect[2], faceRect[3], 0.90, 0,
    x + 0.83, bY1 - h * 0.04, z + 0.642, faceRect[2], faceRect[1], 1.0, 0,
    x + 0.17, bY1 - h * 0.04, z + 0.642, faceRect[0], faceRect[1], 1.0, 0,
    0, 0, 1,
  );
  solid.quad(
    x + 0.83, bY0 + h * 0.05, z + 0.358, faceRect[0], faceRect[3], 0.84, 0,
    x + 0.17, bY0 + h * 0.05, z + 0.358, faceRect[2], faceRect[3], 0.84, 0,
    x + 0.17, bY1 - h * 0.04, z + 0.358, faceRect[2], faceRect[1], 0.94, 0,
    x + 0.83, bY1 - h * 0.04, z + 0.358, faceRect[0], faceRect[1], 0.94, 0,
    0, 0, -1,
  );

  // Sloped top cap overhanging slightly front and back
  const capX0 = x + 0.08;
  const capX1 = x + 0.92;
  const capZ0 = z + 0.31;
  const capZ1 = z + 0.69;
  const midZ = z + 0.50;
  const ridgeY = yBase + h;
  emitFaceQuad(solid, capX0, bY1, capZ1, tu, tv, 0.90, capX1, bY1, capZ1, tu, tv, 0.90, capX1, ridgeY, midZ, tu, tv, 1.04, capX0, ridgeY, midZ, tu, tv, 1.04);
  emitFaceQuad(solid, capX1, bY1, capZ0, tu, tv, 0.84, capX0, bY1, capZ0, tu, tv, 0.84, capX0, ridgeY, midZ, tu, tv, 0.98, capX1, ridgeY, midZ, tu, tv, 0.98);
  emitFaceTri(solid, capX0, bY1, capZ0, tu, tv, 0.82, capX0, bY1, capZ1, tu, tv, 0.82, capX0, ridgeY, midZ, tu, tv, 0.96);
  emitFaceTri(solid, capX1, bY1, capZ1, tu, tv, 0.82, capX1, bY1, capZ0, tu, tv, 0.82, capX1, ridgeY, midZ, tu, tv, 0.96);
}

function emitCrate(
  solid: VoxelQuadSink,
  x: number, yBase: number, z: number,
  mt: number, height: number,
  uv: PropUvHelper, accent?: PropAccent,
): void {
  const h = Math.max(0.45, height);
  const full = uv.mtUv(mt);
  const [wu, wv] = accentCenter(uv, accent?.wood, mt, 4, 4);
  const [tu, tv] = accentCenter(uv, accent?.trim, mt, 1, 1);

  const lowerTop = yBase + h * 0.62;
  // Main lower shipping box core
  emitBox(solid, x + 0.10, yBase, z + 0.10, x + 0.90, lowerTop, z + 0.90, full, 0.72, 0.94);

  // Horizontal top/bottom binding straps protruding cleanly past the crate panels
  const strapH = h * 0.08;
  emitSolidBox(solid, x + 0.075, yBase, z + 0.075, x + 0.925, yBase + strapH, z + 0.925, tu, tv, 0.74, 0.86);
  emitSolidBox(solid, x + 0.075, lowerTop - strapH, z + 0.075, x + 0.925, lowerTop, z + 0.925, tu, tv, 0.82, 0.98);

  // 4 corner battens
  const bw = 0.065;
  emitSolidBox(solid, x + 0.075, yBase + strapH, z + 0.075, x + 0.075 + bw, lowerTop - strapH, z + 0.075 + bw, wu, wv, 0.76, 0.92);
  emitSolidBox(solid, x + 0.925 - bw, yBase + strapH, z + 0.075, x + 0.925, lowerTop - strapH, z + 0.075 + bw, wu, wv, 0.76, 0.92);
  emitSolidBox(solid, x + 0.075, yBase + strapH, z + 0.925 - bw, x + 0.075 + bw, lowerTop - strapH, z + 0.925, wu, wv, 0.76, 0.92);
  emitSolidBox(solid, x + 0.925 - bw, yBase + strapH, z + 0.925 - bw, x + 0.925, lowerTop - strapH, z + 0.925, wu, wv, 0.76, 0.92);

  // Smaller stacked top crate box with strap band
  const topY = yBase + h;
  emitBox(solid, x + 0.22, lowerTop, z + 0.20, x + 0.78, topY, z + 0.76, subUvRect(full, 0.12, 0.12, 0.88, 0.88), 0.78, 1.0);
  emitSolidBox(solid, x + 0.20, topY - h * 0.07, z + 0.18, x + 0.80, topY - h * 0.01, z + 0.78, tu, tv, 0.84, 0.98);
}

/**
 * Emits a bespoke multi-part 3D voxel prop with crisp outward normals and subtle AO shading.
 */
export function emitVoxelProp(
  solid: VoxelQuadSink,
  kind: VoxelPropKind,
  x: number,
  yBase: number,
  z: number,
  mt: number,
  height: number,
  uv: PropUvHelper,
  accent?: PropAccent,
): void {
  switch (kind) {
    case 'pc':
      emitPc(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'tv':
      emitTv(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'counter':
      emitCounter(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'bookshelf':
      emitBookshelf(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'vase':
      emitVase(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'trashCan':
      emitTrashCan(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'berrySoil':
      emitBerrySoil(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'sign':
      emitSign(solid, x, yBase, z, mt, height, uv, accent);
      break;
    case 'crate':
      emitCrate(solid, x, yBase, z, mt, height, uv, accent);
      break;
  }
}

/**
 * Emits subtle baseboard and crown molding trim strips along an exposed interior wall segment.
 */
export function emitIndoorWallTrim(
  solid: VoxelQuadSink,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  yBase: number,
  wallH: number,
  nx: number,
  nz: number,
  trimUv: [number, number],
  push = 0.012,
): void {
  const nLen = Math.hypot(nx, nz);
  if (nLen <= 1e-6 || wallH <= 0.02 || push <= 0) return;
  const unx = nx / nLen;
  const unz = nz / nLen;
  const [tu, tv] = trimUv;

  const px0 = x0 + unx * push;
  const pz0 = z0 + unz * push;
  const px1 = x1 + unx * push;
  const pz1 = z1 + unz * push;

  const baseH = Math.min(0.14, wallH * 0.18);
  const baseSeam = baseH * 0.24;
  const baseTop = yBase + baseH;

  // Baseboard lower shadow seam + main trim band + top cap ledge
  solid.quad(
    px0, yBase, pz0, tu, tv, 0.70, 0,
    px1, yBase, pz1, tu, tv, 0.70, 0,
    px1, yBase + baseSeam, pz1, tu, tv, 0.76, 0,
    px0, yBase + baseSeam, pz0, tu, tv, 0.76, 0,
    unx, 0, unz,
  );
  solid.quad(
    px0, yBase + baseSeam, pz0, tu, tv, 0.84, 0,
    px1, yBase + baseSeam, pz1, tu, tv, 0.84, 0,
    px1, baseTop, pz1, tu, tv, 0.94, 0,
    px0, baseTop, pz0, tu, tv, 0.94, 0,
    unx, 0, unz,
  );
  solid.quad(
    px0, baseTop, pz0, tu, tv, 0.98, 0,
    px1, baseTop, pz1, tu, tv, 0.98, 0,
    x1, baseTop, z1, tu, tv, 0.82, 0,
    x0, baseTop, z0, tu, tv, 0.82, 0,
    0, 1, 0,
  );

  // Crown molding upper trim band + lower shadow crease + soffit lip
  const crownH = Math.min(0.12, wallH * 0.15);
  const crownBot = yBase + wallH - crownH;
  const crownCrease = crownBot + crownH * 0.22;
  const crownTop = yBase + wallH;

  solid.quad(
    px0, crownBot, pz0, tu, tv, 0.76, 0,
    px1, crownBot, pz1, tu, tv, 0.76, 0,
    px1, crownCrease, pz1, tu, tv, 0.82, 0,
    px0, crownCrease, pz0, tu, tv, 0.82, 0,
    unx, 0, unz,
  );
  solid.quad(
    px0, crownCrease, pz0, tu, tv, 0.90, 0,
    px1, crownCrease, pz1, tu, tv, 0.90, 0,
    px1, crownTop, pz1, tu, tv, 0.98, 0,
    px0, crownTop, pz0, tu, tv, 0.98, 0,
    unx, 0, unz,
  );
  solid.quad(
    x0, crownBot, z0, tu, tv, 0.68, 0,
    x1, crownBot, z1, tu, tv, 0.68, 0,
    px1, crownBot, pz1, tu, tv, 0.82, 0,
    px0, crownBot, pz0, tu, tv, 0.82, 0,
    0, -1, 0,
  );
}
