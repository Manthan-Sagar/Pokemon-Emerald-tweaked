import {
  ATLAS_COLS,
  ATLAS_SIZE,
  getMetatileAttr,
  type DecodedAtlas,
  type TilesetInfo,
} from './voxelAtlas';
import {
  GENERAL_NARROW_TREES,
  GENERAL_OUTDOOR_RULE,
  GENERAL_SIGNS,
  GENERAL_SURFACE,
  GENERAL_TREE_ART,
} from './emeraldTilesetRules';
import type { WasmMemoryViews } from './types';

// Interleaved vertex format: [x, y, z, nx, ny, nz, u, v, ao, wind]
export const VERTEX_FLOATS = 10;

// Metatile behaviors (include/constants/metatile_behaviors.h)
const MB_SECRET_BASE_WALL = 0x01;
const MB_TALL_GRASS = 0x02;
const MB_LONG_GRASS = 0x03;
const MB_POND_WATER = 0x10;
const MB_INTERIOR_DEEP_WATER = 0x11;
const MB_DEEP_WATER = 0x12;
const MB_WATERFALL = 0x13;
const MB_SOOTOPOLIS_DEEP_WATER = 0x14;
const MB_OCEAN_WATER = 0x15;
const MB_PUDDLE = 0x16;
const MB_SHALLOW_WATER = 0x17;
const MB_ASHGRASS = 0x24;
const MB_JUMP_EAST = 0x38;
const MB_JUMP_WEST = 0x39;
const MB_JUMP_NORTH = 0x3a;
const MB_JUMP_SOUTH = 0x3b;
const MB_NON_ANIMATED_DOOR = 0x60;
const MB_LADDER = 0x61;
const MB_EAST_ARROW_WARP = 0x62;
const MB_WEST_ARROW_WARP = 0x63;
const MB_NORTH_ARROW_WARP = 0x64;
const MB_SOUTH_ARROW_WARP = 0x65;
const MB_ANIMATED_DOOR = 0x69;
const MB_WATER_DOOR = 0x6c;
const MB_COUNTER = 0x80;
const MB_PC = 0x83;
const MB_TELEVISION = 0x86;
const MB_BERRY_TREE_SOIL = 0xa0;
const MB_BOOKSHELF = 0xe1;
const MB_PICTURE_BOOK_SHELF = 0xe0;
const MB_POKEMON_CENTER_BOOKSHELF = 0xe2;
const MB_VASE = 0xe3;
const MB_TRASH_CAN = 0xe4;
const MB_SHOP_SHELF = 0xe5;
const MB_CLOSED_SOOTOPOLIS_DOOR = 0x8b;
const MB_TRICK_HOUSE_PUZZLE_DOOR = 0x8c;
const MB_PETALBURG_GYM_DOOR = 0x8d;
const MB_SKY_PILLAR_CLOSED_DOOR = 0xea;

export type CellKind =
  | 'floor'
  | 'water'
  | 'grass'
  | 'longGrass'
  | 'flower'
  | 'door'
  | 'warp'
  | 'tree'
  | 'treePart'
  | 'shrub'
  | 'hedge'
  | 'fence'
  | 'sign'
  | 'rock'
  | 'seaRock'
  | 'cliff'
  | 'ledge'
  | 'roof'
  | 'wall'
  | 'indoorWall'
  | 'prop'
  | 'truck';

export interface SceneCell {
  mt: number;
  col: number;
  beh: number;
  elev: number;
  kind: CellKind;
  floorMt: number;
  propHeight: number;
  buildingId: number;
  isWater: boolean;
  isDoor: boolean;
  isSolid: boolean;
}

export interface BuiltVoxelScene {
  solid: Float32Array;
  solidCount: number;
  cutout: Float32Array;
  cutoutCount: number;
  water: Float32Array;
  waterCount: number;
  shadows: Float32Array; // [cx, y, cz, rx, rz, alpha] * count -> actually vertex buffer!
  shadowsCount: number;
  minimap: Uint8Array; // w * h: 0=floor,1=wall/cliff,2=water,3=tree,4=building,5=door,6=grass
  width: number;
  height: number;
  ceilColor: [number, number, number];
  isOutdoor: boolean;
  isCave: boolean;
  isUnderwater: boolean;
}

class MeshBuf {
  data: Float32Array;
  len = 0;

  constructor(initialVerts = 4096) {
    this.data = new Float32Array(initialVerts * VERTEX_FLOATS);
  }

  private ensure(extraVerts: number): void {
    const need = this.len + extraVerts * VERTEX_FLOATS;
    if (need <= this.data.length) return;
    let cap = this.data.length;
    while (cap < need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.data);
    this.data = next;
  }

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
  ): void {
    this.ensure(1);
    const d = this.data;
    let i = this.len;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = nx;
    d[i++] = ny;
    d[i++] = nz;
    d[i++] = u;
    d[i++] = v;
    d[i++] = ao;
    d[i++] = wind;
    this.len = i;
  }

  quad(
    x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
    x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
    x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
    x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
    nx: number, ny: number, nz: number,
  ): void {
    this.ensure(6);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, w1);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x3, y3, z3, nx, ny, nz, u3, v3, ao3, w3);
  }

  finish(): { buf: Float32Array; count: number } {
    return {
      buf: this.data.subarray(0, this.len),
      count: this.len / VERTEX_FLOATS,
    };
  }
}

function mtUv(mt: number): [number, number, number, number] {
  const safe = mt & 0x3ff;
  const col = safe & (ATLAS_COLS - 1);
  const row = safe >> 5;
  const eps = 0.04 / ATLAS_SIZE;
  const step = 16 / ATLAS_SIZE;
  return [
    col * step + eps,
    row * step + eps,
    (col + 1) * step - eps,
    (row + 1) * step - eps,
  ];
}

function pxUv(mt: number, px: number, py: number): [number, number, number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  const eps = 0.05 / ATLAS_SIZE;
  return [
    (ox + px) / ATLAS_SIZE + eps,
    (oy + py) / ATLAS_SIZE + eps,
    (ox + px + 1) / ATLAS_SIZE - eps,
    (oy + py + 1) / ATLAS_SIZE - eps,
  ];
}

function sampleTileStats(
  atlas: DecodedAtlas,
  mt: number,
  useOver = false,
): { r: number; g: number; b: number; greenness: number; blueness: number; opaqueCount: number } {
  const src = useOver ? atlas.over : atlas.composite;
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = src[row + px];
      const a = (c >>> 24) & 0xff;
      if (a < 128) continue;
      sr += c & 0xff;
      sg += (c >> 8) & 0xff;
      sb += (c >> 16) & 0xff;
      n++;
    }
  }
  if (n === 0) return { r: 100, g: 160, b: 90, greenness: 0, blueness: 0, opaqueCount: 0 };
  const r = sr / n;
  const g = sg / n;
  const b = sb / n;
  return {
    r,
    g,
    b,
    greenness: g - Math.max(r, b),
    blueness: b - Math.max(r, g * 0.85),
    opaqueCount: n,
  };
}

function readGrid(views: WasmMemoryViews, ptr: number, w: number, h: number, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= w || z >= h || ptr === 0) return 0x03ff;
  const idx = (ptr >>> 1) + z * w + x;
  return idx < views.u16.length ? views.u16[idx] : 0x03ff;
}

function isWaterBeh(b: number): boolean {
  return (
    b === MB_POND_WATER ||
    b === MB_OCEAN_WATER ||
    b === MB_DEEP_WATER ||
    b === MB_INTERIOR_DEEP_WATER ||
    b === MB_SOOTOPOLIS_DEEP_WATER ||
    b === MB_SHALLOW_WATER ||
    b === MB_PUDDLE ||
    b === MB_WATERFALL
  );
}

function isDoorBeh(b: number): boolean {
  return (
    b === MB_ANIMATED_DOOR ||
    b === MB_NON_ANIMATED_DOOR ||
    b === MB_WATER_DOOR ||
    b === MB_CLOSED_SOOTOPOLIS_DOOR ||
    b === MB_TRICK_HOUSE_PUZZLE_DOOR ||
    b === MB_PETALBURG_GYM_DOOR ||
    b === MB_SKY_PILLAR_CLOSED_DOOR
  );
}

function isWarpBeh(b: number): boolean {
  return (
    isDoorBeh(b) ||
    b === MB_EAST_ARROW_WARP ||
    b === MB_WEST_ARROW_WARP ||
    b === MB_NORTH_ARROW_WARP ||
    b === MB_SOUTH_ARROW_WARP ||
    b === MB_LADDER
  );
}

function findBarkTexPixel(atlas: DecodedAtlas, mt: number): [number, number, number] {
  const candidates = [mt, mt ^ 1, GENERAL_TREE_ART[2][0], GENERAL_TREE_ART[2][1]];
  let bestMt = mt;
  let bestPx = 7;
  let bestPy = 13;
  let bestScore = -1;
  for (const cand of candidates) {
    const safe = cand & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    for (let py = 0; py < 16; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 0; px < 16; px++) {
        const c = atlas.composite[row + px];
        const r = c & 0xff;
        const g = (c >> 8) & 0xff;
        const b = (c >> 16) & 0xff;
        // 2-tile tree trunk sits at the seam (px=13..15 of 0x1dc, px=0..2 of 0x1dd); match warm brown bark!
        if (r >= g + 6 && r >= b + 6 && r >= 60 && r <= 210) {
          const score = r + (r - g) * 3 - Math.abs(g - b);
          if (score > bestScore) {
            bestScore = score;
            bestMt = safe;
            bestPx = px;
            bestPy = py;
          }
        }
      }
    }
    if (bestScore > 0) break;
  }
  return [bestMt, bestPx, bestPy];
}

// Find clean warm/neutral plaster siding & darker foundation/trim pixels inside a building's wall tiles
// so side walls, back walls, and gables never clone front window/pillar columns.
function findBuildingSiding(
  atlas: DecodedAtlas,
  wallMts: readonly number[],
): {
  siding: [number, number, number]; // [mt, px, py]
  trim: [number, number, number];
} {
  const fallbackMt = wallMts[0] ?? 0;
  let bestLight: [number, number, number] = [fallbackMt, 8, 8];
  let bestLightScore = -1;
  let bestTrim: [number, number, number] = [fallbackMt, 8, 14];
  let bestTrimScore = -1;

  for (const mt of wallMts) {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    const freq = new Map<number, { count: number; px: number; py: number }>();
    for (let py = 1; py < 15; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 1; px < 15; px++) {
        const c = atlas.composite[row + px];
        if ((c >>> 24) < 128) continue;
        const entry = freq.get(c);
        if (entry) entry.count++;
        else freq.set(c, { count: 1, px, py });
      }
    }
    for (const [c, info] of freq) {
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      // Clean plaster/clapboard siding: bright, low-to-moderate saturation, common in the wall tile
      if (luma >= 145 && sat <= 70 && b <= Math.max(r, g) + 20) {
        const score = info.count * 2 + luma * 0.4 - sat;
        if (score > bestLightScore) {
          bestLightScore = score;
          bestLight = [mt, info.px, info.py];
        }
      }
      // Foundation / trim / frieze band: darker neutral-warm accent (not pitch black)
      if (luma >= 65 && luma <= 145 && sat <= 65) {
        const score = info.count + (145 - Math.abs(luma - 105)) * 0.5;
        if (score > bestTrimScore) {
          bestTrimScore = score;
          bestTrim = [mt, info.px, info.py];
        }
      }
    }
  }
  return { siding: bestLight, trim: bestTrim };
}

function findRoofTrimPixel(atlas: DecodedAtlas, roofMt: number): [number, number] {
  const safe = roofMt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestPx = 8;
  let bestPy = 8;
  let bestScore = -1;
  for (let py = 2; py < 15; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 2; px < 14; px++) {
      const c = atlas.composite[row + px];
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (g > r + 15 && g > b + 15) continue; // skip any background grass pixels
      if (luma >= 80 && luma <= 215) {
        const score = r * 0.6 + g * 0.3 + b * 0.1;
        if (score > bestScore) {
          bestScore = score;
          bestPx = px;
          bestPy = py;
        }
      }
    }
  }
  return [bestPx, bestPy];
}

export interface WaterTileMetrics {
  bluePx: number;
  rockPx: number;
  greenPx: number;
  opaquePx: number;
}

export function analyzeWaterTilePixels(atlas: DecodedAtlas, mt: number): WaterTileMetrics {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bluePx = 0;
  let rockPx = 0;
  let greenPx = 0;
  let opaquePx = 0;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = atlas.composite[row + px];
      if ((c >>> 24) < 128) continue;
      opaquePx++;
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      if (b > r + 25 && b > g + 5) {
        bluePx++;
      } else if (g > r + 20 && g > b + 10) {
        greenPx++;
      } else {
        rockPx++;
      }
    }
  }
  return { bluePx, rockPx, greenPx, opaquePx };
}

function findRockTexPixel(atlas: DecodedAtlas, mt: number): [number, number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestPx = 8;
  let bestPy = 8;
  let bestScore = -1;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = atlas.composite[row + px];
      if ((c >>> 24) < 128) continue;
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      // Reject blue water and vivid green grass pixels so coastal rock faces stay earthy/grey
      if (b > r + 15 && b > g) continue;
      if (g > r + 20 && g > b + 10) continue;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const warmth = r - b;
      const score = (warmth >= 0 ? warmth * 1.5 : 0) + (180 - Math.abs(luma - 120));
      if (score > bestScore) {
        bestScore = score;
        bestPx = px;
        bestPy = py;
      }
    }
  }
  if (bestScore >= 0) return [safe, bestPx, bestPy];
  return findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
}

function findWindowGlassPixel(
  atlas: DecodedAtlas,
  wallMts: readonly number[],
): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let bestScore = -1;
  for (const mt of wallMts) {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    for (let py = 1; py < 15; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 1; px < 15; px++) {
        const c = atlas.composite[row + px];
        if ((c >>> 24) < 128) continue;
        const r = c & 0xff;
        const g = (c >> 8) & 0xff;
        const b = (c >> 16) & 0xff;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        // Emerald window glass is cool muted blue-slate (higher B than R, moderate luma)
        if (b >= r + 20 && b >= g + 5 && luma >= 95 && luma <= 205) {
          const score = (b - r) * 2 + (170 - Math.abs(luma - 145));
          if (score > bestScore) {
            bestScore = score;
            best = [safe, px, py];
          }
        }
      }
    }
  }
  return best;
}

function addGableSiding(
  mesh: MeshBuf,
  x: number, wallTop: number, ridge: number,
  z0: number, z1: number,
  u: number, v: number, normalX: number,
): void {
  const midZ = (z0 + z1) / 2;
  const courseCount = 4;
  const height = ridge - wallTop;
  const addStrip = (bottom: number, top: number, shade: number): void => {
    const bottomY = wallTop + bottom * height;
    const topY = wallTop + top * height;
    mesh.quad(
      x, bottomY, z0 + (midZ - z0) * bottom, u, v, shade, 0,
      x, bottomY, z1 + (midZ - z1) * bottom, u, v, shade, 0,
      x, topY, z1 + (midZ - z1) * top, u, v, shade, 0,
      x, topY, z0 + (midZ - z0) * top, u, v, shade, 0,
      normalX, 0, 0,
    );
  };
  for (let course = 0; course < courseCount; course++) {
    const bottom = course / courseCount;
    const seamTop = (course + 0.1) / courseCount;
    const top = (course + 1) / courseCount;
    addStrip(bottom, seamTop, 0.77);
    addStrip(seamTop, top, 0.9 + course * 0.025);
  }
}

function addSidingWall(
  buf: MeshBuf,
  x0: number, z0: number, x1: number, z1: number,
  wallTop: number,
  siding: [number, number, number],
  trim: [number, number, number],
  nx: number, nz: number,
  aoBot: number, aoTop: number,
  opts?: {
    clapboard?: boolean;
    cornerLeft?: boolean;
    cornerRight?: boolean;
    windowGlass?: [number, number, number] | null;
  },
): void {
  const [su0, sv0, su1, sv1] = pxUv(siding[0], siding[1], siding[2]);
  const suc = (su0 + su1) * 0.5;
  const svc = (sv0 + sv1) * 0.5;
  const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
  const tuc = (tu0 + tu1) * 0.5;
  const tvc = (tv0 + tv1) * 0.5;

  const baseH = 0.15;
  const friezeY = wallTop - 0.14;
  const aoBase = Math.max(0.66, aoBot - 0.09);
  const aoMid = (aoBot + aoTop) * 0.5;
  const wallSpanX = x1 - x0;
  const wallSpanZ = z1 - z0;
  const off = 0.008;
  const putPanel = (
    uA: number, uB: number, yA: number, yB: number,
    uc: number, vc: number, aoA: number, aoB: number, push = 0,
  ) => {
    const px0 = x0 + wallSpanX * uA + nx * push;
    const pz0 = z0 + wallSpanZ * uA + nz * push;
    const px1 = x0 + wallSpanX * uB + nx * push;
    const pz1 = z0 + wallSpanZ * uB + nz * push;
    buf.quad(
      px0, yA, pz0, uc, vc, aoA, 0,
      px1, yA, pz1, uc, vc, aoA, 0,
      px1, yB, pz1, uc, vc, aoB, 0,
      px0, yB, pz0, uc, vc, aoB, 0,
      nx, 0, nz,
    );
  };

  // Stepped stone foundation strip + subtle cap rail
  putPanel(0, 1, 0, baseH - 0.03, tuc, tvc, aoBase, aoBot * 0.94);
  putPanel(0, 1, baseH - 0.03, baseH, suc, svc, aoBot * 0.88, aoBot * 0.96);

  if (opts?.clapboard) {
    // Crisp, subtle horizontal pixel-art clapboard siding courses matching the building palette
    const courses = 6;
    const bandH = (friezeY - baseH) / courses;
    for (let i = 0; i < courses; i++) {
      const yA = baseH + i * bandH;
      const yB = baseH + (i + 1) * bandH;
      const grad = aoBot + (aoMid - aoBot) * (i / Math.max(1, courses - 1));
      const shade = i % 2 === 0 ? 0.96 : 1.02;
      const seamH = bandH * 0.08;
      putPanel(0, 1, yA, yA + seamH, suc, svc, grad * 0.80, grad * 0.84);
      putPanel(0, 1, yA + seamH, yB, suc, svc, grad * shade * 0.98, grad * shade * 1.02);
    }
  } else {
    putPanel(0, 1, baseH, friezeY, suc, svc, aoBot, aoMid);
  }

  // Upper frieze trim band under roof eave
  putPanel(0, 1, friezeY, friezeY + 0.03, tuc, tvc, aoMid * 0.84, aoMid * 0.88);
  putPanel(0, 1, friezeY + 0.03, wallTop, tuc, tvc, aoMid * 0.94, aoTop);

  // Corner trim boards (only on building outer ends)
  if (opts?.cornerLeft) {
    putPanel(0, 0.08, baseH, friezeY, tuc, tvc, aoBot * 0.92, aoTop * 0.96, off);
  }
  if (opts?.cornerRight) {
    putPanel(0.92, 1, baseH, friezeY, tuc, tvc, aoBot * 0.92, aoTop * 0.96, off);
  }

  // Crisp Emerald-style small side window accent matching building palette
  if (opts?.windowGlass) {
    const [gu0, gv0, gu1, gv1] = pxUv(opts.windowGlass[0], opts.windowGlass[1], opts.windowGlass[2]);
    const guc = (gu0 + gu1) * 0.5;
    const gvc = (gv0 + gv1) * 0.5;
    const w0 = 0.24;
    const w1 = 0.76;
    const y0 = 0.60;
    const y1 = 1.04;
    // Frame + sill
    putPanel(w0 - 0.05, w1 + 0.05, y0 - 0.05, y1 + 0.05, tuc, tvc, 0.78, 0.86, off);
    putPanel(w0 - 0.07, w1 + 0.07, y0 - 0.09, y0 - 0.03, suc, svc, 0.86, 0.98, off * 1.6);
    // Glass pane + subtle upper sheen + crisp cross mullion
    putPanel(w0, w1, y0, y1, guc, gvc, 0.88, 1.06, off * 1.5);
    putPanel(w0 + 0.05, w0 + 0.16, y0 + 0.24, y1 - 0.05, suc, svc, 1.05, 1.12, off * 1.9);
    putPanel(w0 + 0.22, w0 + 0.27, y0 + 0.30, y1 - 0.05, suc, svc, 1.02, 1.08, off * 1.9);
    putPanel((w0 + w1) * 0.5 - 0.025, (w0 + w1) * 0.5 + 0.025, y0, y1, tuc, tvc, 0.80, 0.88, off * 2.1);
    putPanel(w0, w1, (y0 + y1) * 0.5 - 0.025, (y0 + y1) * 0.5 + 0.025, tuc, tvc, 0.80, 0.88, off * 2.1);
  }
}

function addFaceTri(
  buf: MeshBuf,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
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
  buf.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
  buf.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, w1);
  buf.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
}

function addFaceQuad(
  buf: MeshBuf,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
  x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
): void {
  addFaceTri(buf, x0, y0, z0, u0, v0, ao0, w0, x1, y1, z1, u1, v1, ao1, w1, x2, y2, z2, u2, v2, ao2, w2);
  addFaceTri(buf, x0, y0, z0, u0, v0, ao0, w0, x2, y2, z2, u2, v2, ao2, w2, x3, y3, z3, u3, v3, ao3, w3);
}

function addSoftShadow(buf: MeshBuf, cx: number, y: number, cz: number, rx: number, rz: number, alpha: number): void {
  buf.quad(
    cx - rx, y, cz + rz, 0, 1, alpha, 0,
    cx + rx, y, cz + rz, 1, 1, alpha, 0,
    cx + rx, y, cz - rz, 1, 0, alpha, 0,
    cx - rx, y, cz - rz, 0, 0, alpha, 0,
    0, 1, 0,
  );
}

function addTexturedBox(
  buf: MeshBuf,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  mt: number,
  aoBot = 0.72,
  aoTop = 1.0,
  skipBottom = true,
  windTop = 0,
): void {
  const [u0, v0, u1, v1] = mtUv(mt);
  // South (+Z)
  buf.quad(
    x0, y0, z1, u0, v1, aoBot, 0,
    x1, y0, z1, u1, v1, aoBot, 0,
    x1, y1, z1, u1, v0, aoTop, windTop,
    x0, y1, z1, u0, v0, aoTop, windTop,
    0, 0, 1,
  );
  // North (-Z)
  buf.quad(
    x1, y0, z0, u0, v1, aoBot, 0,
    x0, y0, z0, u1, v1, aoBot, 0,
    x0, y1, z0, u1, v0, aoTop, windTop,
    x1, y1, z0, u0, v0, aoTop, windTop,
    0, 0, -1,
  );
  // East (+X)
  buf.quad(
    x1, y0, z1, u0, v1, aoBot, 0,
    x1, y0, z0, u1, v1, aoBot, 0,
    x1, y1, z0, u1, v0, aoTop, windTop,
    x1, y1, z1, u0, v0, aoTop, windTop,
    1, 0, 0,
  );
  // West (-X)
  buf.quad(
    x0, y0, z0, u0, v1, aoBot, 0,
    x0, y0, z1, u1, v1, aoBot, 0,
    x0, y1, z1, u1, v0, aoTop, windTop,
    x0, y1, z0, u0, v0, aoTop, windTop,
    -1, 0, 0,
  );
  // Top (+Y)
  buf.quad(
    x0, y1, z1, u0, v1, aoTop, windTop,
    x1, y1, z1, u1, v1, aoTop, windTop,
    x1, y1, z0, u1, v0, aoTop, windTop,
    x0, y1, z0, u0, v0, aoTop, windTop,
    0, 1, 0,
  );
  if (!skipBottom) {
    buf.quad(
      x0, y0, z0, u0, v0, aoBot, 0,
      x1, y0, z0, u1, v0, aoBot, 0,
      x1, y0, z1, u1, v1, aoBot, 0,
      x0, y0, z1, u0, v1, aoBot, 0,
      0, -1, 0,
    );
  }
}

function addCrossTuft(
  buf: MeshBuf,
  cx: number,
  cz: number,
  halfW: number,
  height: number,
  mt: number,
  windAmp: number,
  yBase = 0,
): void {
  const [u0, v0, u1, v1] = mtUv(mt);
  const d = halfW * 0.78;
  // Two crossed vertical planes + a gentle third angled strip for lush 360° density
  buf.quad(
    cx - d, yBase, cz - d, u0, v1, 0.76, 0,
    cx + d, yBase, cz + d, u1, v1, 0.76, 0,
    cx + d, yBase + height, cz + d, u1, v0, 1.0, windAmp,
    cx - d, yBase + height, cz - d, u0, v0, 1.0, windAmp,
    0.7, 0.25, -0.7,
  );
  buf.quad(
    cx - d, yBase, cz + d, u0, v1, 0.76, 0,
    cx + d, yBase, cz - d, u1, v1, 0.76, 0,
    cx + d, yBase + height, cz - d, u1, v0, 1.0, windAmp,
    cx - d, yBase + height, cz + d, u0, v0, 1.0, windAmp,
    0.7, 0.25, 0.7,
  );
  buf.quad(
    cx - halfW, yBase, cz, u0, v1, 0.78, 0,
    cx + halfW, yBase, cz, u1, v1, 0.78, 0,
    cx + halfW, yBase + height, cz, u1, v0, 1.0, windAmp,
    cx - halfW, yBase + height, cz, u0, v0, 1.0, windAmp,
    0, 0.3, 0.95,
  );
}

// Build a clean pixel-color strip voxel box using a single sampled pixel from the Emerald atlas
function addPixelBox(
  buf: MeshBuf,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  mt: number, px: number, py: number,
  aoBot = 0.78, aoTop = 1.0, windTop = 0,
): void {
  const [u0, v0, u1, v1] = pxUv(mt, px, py);
  const uc = (u0 + u1) * 0.5;
  const vc = (v0 + v1) * 0.5;
  buf.quad(x0,y0,z1,uc,vc,aoBot,0, x1,y0,z1,uc,vc,aoBot,0, x1,y1,z1,uc,vc,aoTop,windTop, x0,y1,z1,uc,vc,aoTop,windTop, 0,0,1);
  buf.quad(x1,y0,z0,uc,vc,aoBot,0, x0,y0,z0,uc,vc,aoBot,0, x0,y1,z0,uc,vc,aoTop,windTop, x1,y1,z0,uc,vc,aoTop,windTop, 0,0,-1);
  buf.quad(x1,y0,z1,uc,vc,aoBot,0, x1,y0,z0,uc,vc,aoBot,0, x1,y1,z0,uc,vc,aoTop,windTop, x1,y1,z1,uc,vc,aoTop,windTop, 1,0,0);
  buf.quad(x0,y0,z0,uc,vc,aoBot,0, x0,y0,z1,uc,vc,aoBot,0, x0,y1,z1,uc,vc,aoTop,windTop, x0,y1,z0,uc,vc,aoTop,windTop, -1,0,0);
  buf.quad(x0,y1,z1,uc,vc,aoTop,windTop, x1,y1,z1,uc,vc,aoTop,windTop, x1,y1,z0,uc,vc,aoTop,windTop, x0,y1,z0,uc,vc,aoTop,windTop, 0,1,0);
}

// Builds an original multi-tier scalloped octagonal tree with a tapered trunk, closed undersides,
// accurate outward face normals, continuous height-based sway, and zero duplicate/coplanar faces.
function addHoennTree(
  solid: MeshBuf,
  shadows: MeshBuf,
  atlas: DecodedAtlas,
  cx: number,
  cz: number,
  scale: number,
  crownSampleMt: number,
  barkSampleMt: number,
): void {
  const barkMt = barkSampleMt === 0x03ff ? GENERAL_TREE_ART[2][0] : barkSampleMt;
  const [bMt, bpx, bpy] = findBarkTexPixel(atlas, barkMt);
  const [bu0, bv0, bu1, bv1] = pxUv(bMt, bpx, bpy);
  const buc = (bu0 + bu1) * 0.5;
  const bvc = (bv0 + bv1) * 0.5;

  const defaultCrownMt = GENERAL_TREE_ART[1][0];
  const invalidCrown =
    crownSampleMt === 0x03ff ||
    GENERAL_OUTDOOR_RULE.treeRootLeft.has(crownSampleMt) ||
    GENERAL_OUTDOOR_RULE.treeRootRight.has(crownSampleMt);
  const crownMt =
    invalidCrown ||
    (sampleTileStats(atlas, crownSampleMt).opaqueCount === 0 &&
      sampleTileStats(atlas, defaultCrownMt).opaqueCount > 0)
      ? defaultCrownMt
      : crownSampleMt;

  // Tightly crop inside the leafy canopy metatile so corner ground pixels stay out.
  const [u0, v0, u1, v1] = mtUv(crownMt);
  const cu0 = u0 + (u1 - u0) * 0.16;
  const cv0 = v0 + (v1 - v0) * 0.16;
  const cu1 = u0 + (u1 - u0) * 0.84;
  const cv1 = v0 + (v1 - v0) * 0.84;
  const cum = (cu0 + cu1) * 0.5;

  // Deterministic per-position yaw so adjacent trees break up grid repetition.
  const hash = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
  const baseYaw = (hash - Math.floor(hash)) * Math.PI * 2;

  // Soft grounded shadow matching outer canopy lobe reach.
  addSoftShadow(shadows, cx, 0.012, cz, 0.94 * scale, 0.94 * scale, 0.30);

  // Tapered 6-sided cedar trunk seated cleanly above Tier 0's underside hub (wind = 0).
  const trunkSides = 6;
  const rBase = 0.18 * scale;
  const rTrunkTop = 0.105 * scale;
  const trunkH = 0.84 * scale;
  for (let i = 0; i < trunkSides; i++) {
    const a0 = baseYaw + (i / trunkSides) * Math.PI * 2;
    const a1 = baseYaw + ((i + 1) / trunkSides) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    addFaceQuad(
      solid,
      cx + c1 * rBase, 0, cz + s1 * rBase, buc, bvc, 0.72, 0,
      cx + c0 * rBase, 0, cz + s0 * rBase, buc, bvc, 0.72, 0,
      cx + c0 * rTrunkTop, trunkH, cz + s0 * rTrunkTop, buc, bvc, 0.86, 0,
      cx + c1 * rTrunkTop, trunkH, cz + s1 * rTrunkTop, buc, bvc, 0.86, 0,
    );
  }

  const sides = 8;
  const anchorY = 0.70 * scale;
  const apexY = 2.08 * scale;
  const windAt = (y: number): number =>
    Math.max(0, Math.min(0.34, ((y - anchorY) / Math.max(0.01, apexY - anchorY)) * 0.34));

  const addCanopyTier = (
    yHub: number,
    yRim: number,
    yTop: number,
    rRim: number,
    rTop: number,
    lobeAmp: number,
    droopAmp: number,
    topLobeAmp: number,
    rotOffset: number,
    aoHub: number,
    aoRimUnder: number,
    aoBot: number,
    aoTop: number,
    isApex: boolean,
  ): void => {
    const hubY = yHub * scale;
    const topY = yTop * scale;
    const hubW = windAt(hubY);
    const topW = windAt(topY);

    const rimX = new Float32Array(sides);
    const rimY = new Float32Array(sides);
    const rimZ = new Float32Array(sides);
    const rimW = new Float32Array(sides);
    const shoulderX = isApex ? null : new Float32Array(sides);
    const shoulderZ = isApex ? null : new Float32Array(sides);

    for (let i = 0; i < sides; i++) {
      const lobe = (i & 1) === 0 ? 1 : -1;
      const a = baseYaw + rotOffset + (i / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const r = (rRim + lobe * lobeAmp) * scale;
      const y = (yRim - lobe * droopAmp) * scale;
      rimX[i] = cx + ca * r;
      rimY[i] = y;
      rimZ[i] = cz + sa * r;
      rimW[i] = windAt(y);
      if (shoulderX && shoulderZ) {
        const rt = (rTop + lobe * topLobeAmp) * scale;
        shoulderX[i] = cx + ca * rt;
        shoulderZ[i] = cz + sa * rt;
      }
    }

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const ua = (i & 1) === 0 ? cu0 : cu1;
      const ub = (i & 1) === 0 ? cu1 : cu0;

      // Closed shaded underside sloping inward to hub (no hollow holes from below).
      addFaceTri(
        solid,
        rimX[i], rimY[i], rimZ[i], ua, cv1, aoRimUnder, rimW[i],
        rimX[j], rimY[j], rimZ[j], ub, cv1, aoRimUnder, rimW[j],
        cx, hubY, cz, cum, cv0, aoHub, hubW,
      );

      if (isApex) {
        // Tapered crown peak converging cleanly to the apex.
        addFaceTri(
          solid,
          rimX[j], rimY[j], rimZ[j], ub, cv1, aoBot, rimW[j],
          rimX[i], rimY[i], rimZ[i], ua, cv1, aoBot, rimW[i],
          cx, topY, cz, cum, cv0, aoTop, topW,
        );
      } else if (shoulderX && shoulderZ) {
        // Pitched outer bough slope tapering inward inside the next tier above.
        addFaceQuad(
          solid,
          rimX[j], rimY[j], rimZ[j], ub, cv1, aoBot, rimW[j],
          rimX[i], rimY[i], rimZ[i], ua, cv1, aoBot, rimW[i],
          shoulderX[i], topY, shoulderZ[i], ua, cv0, aoTop, topW,
          shoulderX[j], topY, shoulderZ[j], ub, cv0, aoTop, topW,
        );
      }
    }
  };

  // Staggered 4-tier convex canopy with alternating 22.5° lobe rotation so every upper rim clears
  // the lower slope while every lower upper-ring tucks strictly inside the tier above.
  addCanopyTier(0.70, 0.68, 1.18, 0.88, 0.60, 0.065, 0.048, 0.025, 0, 0.66, 0.78, 0.80, 0.95, false);
  addCanopyTier(1.04, 1.02, 1.50, 0.80, 0.52, 0.060, 0.044, 0.020, Math.PI / 8, 0.70, 0.82, 0.85, 1.00, false);
  addCanopyTier(1.40, 1.38, 1.80, 0.68, 0.33, 0.048, 0.036, 0.015, 0, 0.74, 0.86, 0.90, 1.05, false);
  addCanopyTier(1.72, 1.70, 2.08, 0.51, 0.00, 0.032, 0.026, 0.000, Math.PI / 8, 0.78, 0.90, 0.95, 1.12, true);
}

export function buildVoxelScene(
  views: WasmMemoryViews,
  mapPtr: number,
  w: number,
  h: number,
  mapType: number,
  tileset: TilesetInfo,
  atlas: DecodedAtlas,
  borderBlocks?: readonly [number, number, number, number] | null,
): BuiltVoxelScene {
  const isUnderwater = mapType === 5;
  const isCave = mapType === 4 || isUnderwater;
  const isOutdoor = mapType !== 8 && mapType !== 9 && !isCave;

  const outRule = tileset.outdoorRule;
  const inRule = tileset.interiorRule;

  // Locate valid non-0x03ff bounds so outdoor border.bin tiles fill empty edges around the real map
  // (e.g. Littleroot's west/east/south tree border) without overwriting connected maps.
  let validMinX = w;
  let validMaxX = -1;
  let validMinZ = h;
  let validMaxZ = -1;
  if (isOutdoor && borderBlocks) {
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const raw = readGrid(views, mapPtr, w, h, x, z);
        if ((raw & 0x03ff) !== 0x03ff) {
          if (x < validMinX) validMinX = x;
          if (x > validMaxX) validMaxX = x;
          if (z < validMinZ) validMinZ = z;
          if (z > validMaxZ) validMaxZ = z;
        }
      }
    }
  }
  const hasValidBounds = validMaxX >= validMinX && validMaxZ >= validMinZ;

  const cells: SceneCell[] = new Array(w * h);
  const floorCounts = new Map<number, number>();
  const statsCache = new Map<number, ReturnType<typeof sampleTileStats>>();
  const getStats = (mt: number) => {
    let s = statsCache.get(mt);
    if (!s) {
      s = sampleTileStats(atlas, mt);
      statsCache.set(mt, s);
    }
    return s;
  };
  const explicitWallFlags = new Uint8Array(w * h);

  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      let raw = readGrid(views, mapPtr, w, h, x, z);
      let mt = raw & 0x03ff;
      let col = (raw >> 10) & 0x03;
      const elev = (raw >> 12) & 0x0f;

      if (
        mt === 0x03ff &&
        isOutdoor &&
        borderBlocks &&
        hasValidBounds &&
        x >= validMinX - 4 &&
        x <= validMaxX + 4 &&
        z >= validMinZ - 4 &&
        z <= validMaxZ + 4
      ) {
        const bi = ((x - 7) & 1) + (((z - 7) & 1) << 1);
        const bmt = borderBlocks[bi] & 0x03ff;
        if (bmt !== 0x03ff) {
          const bAttr = getMetatileAttr(views, bmt, tileset.primaryAttrs, tileset.secondaryAttrs);
          mt = bmt;
          col = isWaterBeh(bAttr & 0xff) ? 0 : 1;
        }
      }

      const attr = mt === 0x03ff ? 0 : getMetatileAttr(views, mt, tileset.primaryAttrs, tileset.secondaryAttrs);
      const beh = mt === 0x03ff ? MB_SECRET_BASE_WALL : attr & 0xff;
      const isWater = isWaterBeh(beh);
      const isDoor = isDoorBeh(beh);
      const isWarp = isWarpBeh(beh);

      let kind: CellKind = 'floor';
      let propHeight = 0;

      if (mt === 0x03ff) {
        // MAPGRID_UNDEFINED border padding around gBackupMapLayout: never decode bogus tile 1023!
        kind = isOutdoor ? 'floor' : 'indoorWall';
      } else if (isDoor) {
        kind = 'door';
      } else if (isWater) {
        kind = 'water';
      } else if (beh === MB_LONG_GRASS) {
        kind = 'longGrass';
      } else if (beh === MB_TALL_GRASS || beh === MB_ASHGRASS) {
        kind = 'grass';
      } else if (
        beh === MB_JUMP_EAST ||
        beh === MB_JUMP_WEST ||
        beh === MB_JUMP_NORTH ||
        beh === MB_JUMP_SOUTH
      ) {
        kind = 'ledge';
      } else if (isOutdoor) {
        const isFlower = GENERAL_OUTDOOR_RULE.flowers.has(mt) || Boolean(outRule?.flowers.has(mt));
        const isSign = GENERAL_SIGNS.has(mt);
        const isFence = GENERAL_OUTDOOR_RULE.fence.has(mt) || Boolean(outRule?.fence.has(mt));
        const isHedge = Boolean(outRule?.hedge.has(mt));
        const isShrub = GENERAL_OUTDOOR_RULE.shrub.has(mt) || Boolean(outRule?.shrub.has(mt));
        const isTreeTop = GENERAL_OUTDOOR_RULE.treeTop.has(mt) || Boolean(outRule?.treeTop.has(mt));
        const isTreeRL = GENERAL_OUTDOOR_RULE.treeRootLeft.has(mt) || Boolean(outRule?.treeRootLeft.has(mt));
        const isTreeRR = GENERAL_OUTDOOR_RULE.treeRootRight.has(mt) || Boolean(outRule?.treeRootRight.has(mt));
        const isRoof = GENERAL_OUTDOOR_RULE.roof.has(mt) || Boolean(outRule?.roof.has(mt));
        const isWall = GENERAL_OUTDOOR_RULE.wall.has(mt) || Boolean(outRule?.wall.has(mt));
        const isCliff = GENERAL_OUTDOOR_RULE.cliff.has(mt) || Boolean(outRule?.cliff.has(mt));
        const isRock = GENERAL_OUTDOOR_RULE.rock.has(mt) || Boolean(outRule?.rock.has(mt));
        const isOverhang = GENERAL_OUTDOOR_RULE.treeOverhang.has(mt) || Boolean(outRule?.treeOverhang.has(mt));
        const isSurface = GENERAL_SURFACE.has(mt);

        if (isFlower) {
          kind = 'flower';
        } else if (isWarp) {
          kind = 'warp';
        } else if (isTreeRL) {
          kind = 'tree';
        } else if (isTreeRR || isTreeTop) {
          kind = 'treePart';
        } else if (isOverhang && col === 0) {
          kind = 'floor';
        } else if (isSign && col !== 0) {
          kind = 'sign';
        } else if (isFence && col !== 0) {
          kind = 'fence';
        } else if (isHedge && col !== 0) {
          kind = 'hedge';
        } else if (isShrub && col !== 0) {
          kind = 'shrub';
        } else if (isRoof && (col !== 0 || !isSurface)) {
          kind = 'roof';
        } else if (isWall && col !== 0) {
          kind = 'wall';
          explicitWallFlags[z * w + x] = 1;
        } else if (isCliff && col !== 0) {
          kind = 'cliff';
        } else if (isRock && col !== 0) {
          kind = 'rock';
        } else if (col !== 0 && !isSurface) {
          // Smart fallback for any unknown outdoor tileset metatile
          const st = getStats(mt);
          if (GENERAL_NARROW_TREES.has(mt) || st.greenness > 10) {
            kind = 'tree';
          } else {
            kind = 'wall';
          }
        }
      } else {
        // Interior / Cave / Underwater
        if (beh === MB_COUNTER) {
          kind = 'prop';
          propHeight = 0.80;
        } else if (
          beh === MB_BOOKSHELF ||
          beh === MB_PICTURE_BOOK_SHELF ||
          beh === MB_POKEMON_CENTER_BOOKSHELF ||
          beh === MB_SHOP_SHELF
        ) {
          kind = 'prop';
          propHeight = 1.35;
        } else if (beh === MB_PC || beh === MB_TELEVISION) {
          kind = 'prop';
          propHeight = 1.05;
        } else if (beh === MB_VASE || beh === MB_TRASH_CAN || beh === MB_BERRY_TREE_SOIL) {
          kind = 'prop';
          propHeight = 0.65;
        } else if (inRule?.props.has(mt)) {
          kind = 'prop';
          propHeight = inRule.props.get(mt) ?? 0.8;
        } else if (inRule?.walls.has(mt)) {
          kind = col !== 0 ? 'indoorWall' : 'floor';
        } else if (col !== 0) {
          kind = 'indoorWall';
        } else if (isWarp) {
          kind = 'warp';
        }
      }

      if (col === 0 && mt !== 0x03ff && !isWater && kind !== 'grass' && kind !== 'longGrass' && kind !== 'roof') {
        floorCounts.set(mt, (floorCounts.get(mt) ?? 0) + 1);
      }

      const isSolid =
        kind === 'roof' ||
        kind === 'wall' ||
        kind === 'indoorWall' ||
        kind === 'cliff' ||
        kind === 'tree' ||
        kind === 'treePart' ||
        kind === 'rock' ||
        kind === 'hedge' ||
        kind === 'shrub' ||
        kind === 'fence' ||
        kind === 'sign' ||
        kind === 'prop' ||
        kind === 'door';

      cells[z * w + x] = {
        mt,
        col,
        beh,
        elev,
        kind,
        floorMt: mt,
        propHeight,
        buildingId: -1,
        isWater,
        isDoor,
        isSolid,
      };
    }
  }

  // Reclassify outdoor water-surface ripples (e.g. Route 103 0x150/151/158/159) and coastal sea boulders
  // (e.g. 0x164/165/16c/16d/175/176/17d/17e) so ocean rocks never extrude into vertical blue-water cliff walls.
  let defaultWaterMt = -1;
  if (isOutdoor) {
    const waterCounts = new Map<number, number>();
    const waterMetricsCache = new Map<number, WaterTileMetrics>();
    const getWaterMetrics = (mt: number) => {
      let m = waterMetricsCache.get(mt);
      if (!m) {
        m = analyzeWaterTilePixels(atlas, mt);
        waterMetricsCache.set(mt, m);
      }
      return m;
    };
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.isWater && c.mt !== 0x03ff) {
        const wm = getWaterMetrics(c.mt);
        if (wm.bluePx >= 220) {
          waterCounts.set(c.mt, (waterCounts.get(c.mt) ?? 0) + 1);
        }
      }
    }
    let bestWaterCnt = -1;
    for (const [mt, cnt] of waterCounts) {
      if (cnt > bestWaterCnt) {
        bestWaterCnt = cnt;
        defaultWaterMt = mt;
      }
    }

    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let z = 0; z < h; z++) {
        for (let x = 0; x < w; x++) {
          const idx = z * w + x;
          const c = cells[idx];
          if (c.isWater || c.mt === 0x03ff || explicitWallFlags[idx] === 1) continue;
          if (c.kind !== 'cliff' && c.kind !== 'rock' && c.kind !== 'wall') continue;

          let touchesWater = false;
          for (let dz = -1; dz <= 1 && !touchesWater; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dz === 0) continue;
              const nx = x + dx;
              const nz = z + dz;
              if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
              const nc = cells[nz * w + nx];
              if (nc.isWater || nc.kind === 'seaRock') {
                touchesWater = true;
                break;
              }
            }
          }
          if (!touchesWater) continue;

          const wm = getWaterMetrics(c.mt);
          if (wm.bluePx >= 180 && wm.rockPx <= 64 && wm.greenPx <= 24) {
            c.kind = 'water';
            c.isWater = true;
            changed = true;
          } else if (wm.bluePx >= 10 && wm.rockPx >= 32) {
            c.kind = 'seaRock';
            c.isWater = false;
            c.isSolid = true;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
  }

  // Pick dominant clean ground tile for under trees/props/buildings
  let defaultFloor = isOutdoor ? (outRule?.floor ?? GENERAL_OUTDOOR_RULE.floor) : (inRule?.floor ?? 0);
  if (defaultFloor < 0) defaultFloor = 0;
  let bestCount = -1;
  for (const [mt, cnt] of floorCounts) {
    if (cnt > bestCount) {
      bestCount = cnt;
      defaultFloor = mt;
    }
  }

  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const c = cells[z * w + x];
      if (c.kind === 'floor' || c.kind === 'warp' || c.isWater || c.kind === 'grass' || c.kind === 'longGrass' || c.kind === 'flower') {
        continue;
      }
      let found = defaultFloor;
      outer: for (let r = 1; r <= 3; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nc = cells[nz * w + nx];
            if (nc.col === 0 && !nc.isWater && nc.kind === 'floor' && nc.mt !== 0x03ff) {
              found = nc.mt;
              break outer;
            }
          }
        }
      }
      c.floorMt = found;
    }
  }

  // Detect outdoor multi-tile buildings (contiguous roof+wall+door clusters)
  interface BuildingCluster {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    wallRows: number;
    roofRows: number;
    tiles: Array<{ x: number; z: number }>;
  }
  const buildings: BuildingCluster[] = [];
  if (isOutdoor) {
    const visited = new Uint8Array(w * h);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const idx = z * w + x;
        if (visited[idx]) continue;
        const k = cells[idx].kind;
        if (k !== 'roof' && k !== 'wall' && k !== 'door') continue;

        const q = [{ x, z }];
        const tiles: Array<{ x: number; z: number }> = [];
        visited[idx] = 1;
        let minX = x, maxX = x, minZ = z, maxZ = z;
        let hasDoor = false;
        let blueTruck = 0;

        while (q.length > 0) {
          const cur = q.shift()!;
          tiles.push(cur);
          if (cur.x < minX) minX = cur.x;
          if (cur.x > maxX) maxX = cur.x;
          if (cur.z < minZ) minZ = cur.z;
          if (cur.z > maxZ) maxZ = cur.z;
          const cc = cells[cur.z * w + cur.x];
          if (cc.isDoor) hasDoor = true;
          const st = getStats(cc.mt);
          if (st.blueness > 16) blueTruck++;

          for (const [dx, dz] of dirs) {
            const nx = cur.x + dx;
            const nz = cur.z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nIdx = nz * w + nx;
            if (visited[nIdx]) continue;
            const nk = cells[nIdx].kind;
            if (nk === 'roof' || nk === 'wall' || nk === 'door') {
              visited[nIdx] = 1;
              q.push({ x: nx, z: nz });
            }
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxZ - minZ + 1;
        if (!hasDoor && bw <= 3 && bh <= 2 && blueTruck >= 2) {
          for (const t of tiles) cells[t.z * w + t.x].kind = 'truck';
          continue;
        }
        if (tiles.length <= 2 && !hasDoor) {
          for (const t of tiles) cells[t.z * w + t.x].kind = 'sign';
          continue;
        }

        const bId = buildings.length;
        let roofMinZ = maxZ;
        let roofMaxZ = minZ;
        for (const t of tiles) {
          const cc = cells[t.z * w + t.x];
          cc.buildingId = bId;
          if (cc.kind === 'roof') {
            if (t.z < roofMinZ) roofMinZ = t.z;
            if (t.z > roofMaxZ) roofMaxZ = t.z;
          }
        }
        buildings.push({
          minX, maxX, minZ, maxZ,
          roofRows: Math.max(1, roofMaxZ - roofMinZ + 1),
          wallRows: Math.max(1, maxZ - roofMaxZ),
          tiles,
        });
      }
    }
  }

  // Helper: vertex AO darkening on ground corners (huge HD-2D grounding!)
  const occludesGround = (gx: number, gz: number): number => {
    if (gx < 0 || gz < 0 || gx >= w || gz >= h) return 1;
    const c = cells[gz * w + gx];
    return c.isSolid && c.kind !== 'fence' && c.kind !== 'sign' ? 1 : 0;
  };
  const cornerAo = (cx: number, cz: number): number => {
    const occ =
      occludesGround(cx - 1, cz - 1) +
      occludesGround(cx, cz - 1) +
      occludesGround(cx - 1, cz) +
      occludesGround(cx, cz);
    return occ === 0 ? 1.0 : occ === 1 ? 0.88 : occ === 2 ? 0.76 : 0.66;
  };

  const solid = new MeshBuf(16384);
  const cutout = new MeshBuf(4096);
  const water = new MeshBuf(2048);
  const shadows = new MeshBuf(512);
  const minimap = new Uint8Array(w * h);

  const wallH = isCave ? 1.95 : isOutdoor ? 1.48 : 1.62;
  let ceilSumR = 0;
  let ceilSumG = 0;
  let ceilSumB = 0;
  let ceilSamples = 0;

  // Detect clean outdoor tall-grass blade metatile (e.g. 0x00d) so overhang tiles (0x1c6/0x1c7 with
  // only a few tree-tip pixels in layer 1) still emit lush full grass blades!
  let grassBladeMt = -1;
  let grassBladeCount = -1;
  const grassCounts = new Map<number, number>();
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.kind === 'grass' || c.kind === 'longGrass') {
      const cnt = (grassCounts.get(c.mt) ?? 0) + 1;
      grassCounts.set(c.mt, cnt);
      if (cnt > grassBladeCount) {
        grassBladeCount = cnt;
        grassBladeMt = c.mt;
      }
    }
  }
  const countOverOpaque = (mt: number): number => {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    let n = 0;
    for (let py = 0; py < 16; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 0; px < 16; px++) {
        if (atlas.over[row + px] !== 0) n++;
      }
    }
    return n;
  };
  const indoorSiding = (() => {
    if (isOutdoor) return null;
    const candidates: number[] = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.kind === 'indoorWall' && c.mt !== 0x03ff) {
        const st = getStats(c.mt);
        const luma = 0.299 * st.r + 0.587 * st.g + 0.114 * st.b;
        if (luma >= 75) candidates.push(c.mt);
      }
    }
    if (candidates.length === 0) return findBuildingSiding(atlas, [defaultFloor]);
    return findBuildingSiding(atlas, candidates);
  })();

  // 1) Build terrain floor, water banks, grass tufts, flowers, ceilings & non-building props
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const c = cells[z * w + x];

      // Minimap classification
      if (c.isDoor || c.kind === 'warp') minimap[z * w + x] = 5;
      else if (c.isWater) minimap[z * w + x] = 2;
      else if (c.kind === 'tree' || c.kind === 'treePart') minimap[z * w + x] = 3;
      else if (c.buildingId >= 0) minimap[z * w + x] = 4;
      else if (c.kind === 'grass' || c.kind === 'longGrass') minimap[z * w + x] = 6;
      else if (c.isSolid) minimap[z * w + x] = 1;
      else minimap[z * w + x] = 0;

      // Ground quad
      if (c.isWater) {
        const [u0, v0, u1, v1] = mtUv(c.mt);
        water.quad(
          x, -0.09, z + 1, u0, v1, 1, 0,
          x + 1, -0.09, z + 1, u1, v1, 1, 0,
          x + 1, -0.09, z, u1, v0, 1, 0,
          x, -0.09, z, u0, v0, 1, 0,
          0, 1, 0,
        );
        // Subtle shoreline side walls wherever water meets dry land (skip seaRock, which already sits over water)
        const bankMt = defaultFloor;
        const [bu0, bv0, bu1, bv1] = mtUv(bankMt);
        const needsBank = (nc: SceneCell) => !nc.isWater && nc.kind !== 'seaRock';
        if (z > 0 && needsBank(cells[(z - 1) * w + x])) {
          solid.quad(x, -0.18, z, bu0, bv1, 0.55, 0, x + 1, -0.18, z, bu1, bv1, 0.55, 0, x + 1, 0, z, bu1, bv0, 0.85, 0, x, 0, z, bu0, bv0, 0.85, 0, 0, 0, 1);
        }
        if (z + 1 < h && needsBank(cells[(z + 1) * w + x])) {
          solid.quad(x + 1, -0.18, z + 1, bu0, bv1, 0.55, 0, x, -0.18, z + 1, bu1, bv1, 0.55, 0, x, 0, z + 1, bu1, bv0, 0.85, 0, x + 1, 0, z + 1, bu0, bv0, 0.85, 0, 0, 0, -1);
        }
        if (x > 0 && needsBank(cells[z * w + (x - 1)])) {
          solid.quad(x, -0.18, z + 1, bu0, bv1, 0.55, 0, x, -0.18, z, bu1, bv1, 0.55, 0, x, 0, z, bu1, bv0, 0.85, 0, x, 0, z + 1, bu0, bv0, 0.85, 0, 1, 0, 0);
        }
        if (x + 1 < w && needsBank(cells[z * w + (x + 1)])) {
          solid.quad(x + 1, -0.18, z, bu0, bv1, 0.55, 0, x + 1, -0.18, z + 1, bu1, bv1, 0.55, 0, x + 1, 0, z + 1, bu1, bv0, 0.85, 0, x + 1, 0, z, bu0, bv0, 0.85, 0, -1, 0, 0);
        }
        continue;
      }

      if (c.kind === 'seaRock') {
        // Render clean flat water underneath (no floating grass lip) + low earthy stepped coastal boulder
        const underWaterMt = defaultWaterMt >= 0 ? defaultWaterMt : c.floorMt;
        const [wu0, wv0, wu1, wv1] = mtUv(underWaterMt);
        water.quad(
          x, -0.09, z + 1, wu0, wv1, 1, 0,
          x + 1, -0.09, z + 1, wu1, wv1, 1, 0,
          x + 1, -0.09, z, wu1, wv0, 1, 0,
          x, -0.09, z, wu0, wv0, 1, 0,
          0, 1, 0,
        );
        const wm = analyzeWaterTilePixels(atlas, c.mt);
        const rockRatio = wm.rockPx / Math.max(1, wm.rockPx + wm.bluePx);
        const [rMt, rpx, rpy] = findRockTexPixel(atlas, c.mt);
        if (rockRatio < 0.36) {
          // Narrow coastal bank / rocky rim peeking over water
          addPixelBox(solid, x + 0.08, -0.12, z + 0.08, x + 0.92, 0.22, z + 0.92, rMt, rpx, rpy, 0.72, 0.94);
        } else {
          // Stepped natural coastal boulder sitting cleanly in water
          addPixelBox(solid, x + 0.06, -0.12, z + 0.06, x + 0.94, 0.30, z + 0.94, rMt, rpx, rpy, 0.70, 0.92);
          addPixelBox(solid, x + 0.16, 0.28, z + 0.16, x + 0.84, 0.52, z + 0.84, rMt, rpx, rpy, 0.82, 1.02);
        }
        continue;
      }

      const gMt =
        c.mt === 0x03ff
          ? defaultFloor
          : c.kind === 'floor' || c.kind === 'warp' || c.kind === 'grass' || c.kind === 'longGrass' || c.kind === 'flower'
            ? c.mt
            : c.floorMt;
      const [gu0, gv0, gu1, gv1] = mtUv(gMt);
      const ao00 = cornerAo(x, z);
      const ao10 = cornerAo(x + 1, z);
      const ao11 = cornerAo(x + 1, z + 1);
      const ao01 = cornerAo(x, z + 1);
      solid.quad(
        x, 0, z + 1, gu0, gv1, ao01, 0,
        x + 1, 0, z + 1, gu1, gv1, ao11, 0,
        x + 1, 0, z, gu1, gv0, ao10, 0,
        x, 0, z, gu0, gv0, ao00, 0,
        0, 1, 0,
      );

      // Cozy interior / cave / underwater ceiling
      if (!isOutdoor && c.kind !== 'indoorWall') {
        const [cu0, cv0, cu1, cv1] = mtUv(c.floorMt);
        const cAo = 0.84 + 0.12 * cornerAo(x, z);
        // Sample average color for sky/backdrop inside
        const st = getStats(c.mt);
        ceilSumR += st.r;
        ceilSumG += st.g;
        ceilSumB += st.b;
        ceilSamples++;
        solid.quad(
          x, wallH, z, cu0, cv0, cAo, 0,
          x + 1, wallH, z, cu1, cv0, cAo, 0,
          x + 1, wallH, z + 1, cu1, cv1, cAo, 0,
          x, wallH, z + 1, cu0, cv1, cAo, 0,
          0, -1, 0,
        );
      }

      // Lush animated cutout vegetation
      if (c.kind === 'grass' || c.kind === 'longGrass') {
        const hBlade = c.kind === 'longGrass' ? 0.64 : 0.44;
        const wAmp = c.kind === 'longGrass' ? 0.22 : 0.16;
        const ov = countOverOpaque(c.mt);
        const bladeMt = ov > 0 && ov < 48 && grassBladeMt >= 0 ? grassBladeMt : c.mt;
        addCrossTuft(cutout, x + 0.28, z + 0.30, 0.34, hBlade, bladeMt, wAmp, -0.02);
        addCrossTuft(cutout, x + 0.72, z + 0.70, 0.34, hBlade * 0.94, bladeMt, wAmp * 0.9, -0.02);
        addCrossTuft(cutout, x + 0.50, z + 0.50, 0.28, hBlade * 0.88, bladeMt, wAmp, -0.02);
      } else if (c.kind === 'flower') {
        addCrossTuft(cutout, x + 0.5, z + 0.5, 0.30, 0.30, c.mt, 0.14, -0.01);
      } else if (c.kind === 'tree') {
        // Place full Hoenn voxel tree centered slightly right when part of a 2-tile trunk pair
        const pairRight = x + 1 < w && cells[z * w + x + 1].kind === 'treePart';
        const tx = pairRight ? x + 1.0 : x + 0.5;
        const tz = z + 0.5;
        const scale = pairRight ? 1.18 : 0.92;
        const northCell = z > 0 ? cells[(z - 1) * w + x] : null;
        const crownMt =
          northCell && (northCell.kind === 'treePart' || GENERAL_OUTDOOR_RULE.treeTop.has(northCell.mt))
            ? northCell.mt
            : GENERAL_TREE_ART[1][0];
        addHoennTree(solid, shadows, atlas, tx, tz, scale, crownMt, c.mt);
      } else if (c.kind === 'treePart') {
        // Standalone tree part whose left root wasn't seen (e.g. map border)
        const hasLeft = x > 0 && (cells[z * w + x - 1].kind === 'tree' || cells[z * w + x - 1].kind === 'treePart');
        const hasSouth = z + 1 < h && (cells[(z + 1) * w + x].kind === 'tree' || cells[(z + 1) * w + x].kind === 'treePart');
        if (!hasLeft && !hasSouth) {
          addHoennTree(solid, shadows, atlas, x + 0.5, z + 0.5, 0.88, c.mt, GENERAL_TREE_ART[2][0]);
        }
      } else if (c.kind === 'shrub' || c.kind === 'hedge') {
        const hh = c.kind === 'hedge' ? 0.92 : 0.68;
        addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.56, 0.56, 0.28);
        addTexturedBox(solid, x + 0.04, 0, z + 0.04, x + 0.96, hh, z + 0.96, c.mt, 0.68, 1.0, true, 0.06);
      } else if (c.kind === 'fence') {
        const [fu0, fv0, fu1, fv1] = mtUv(c.mt);
        // Double-sided crisp wooden/metal rail panel
        cutout.quad(x, 0, z + 0.54, fu0, fv1, 0.78, 0, x + 1, 0, z + 0.54, fu1, fv1, 0.78, 0, x + 1, 0.72, z + 0.54, fu1, fv0, 1, 0, x, 0.72, z + 0.54, fu0, fv0, 1, 0, 0, 0, 1);
        cutout.quad(x + 1, 0, z + 0.46, fu0, fv1, 0.78, 0, x, 0, z + 0.46, fu1, fv1, 0.78, 0, x, 0.72, z + 0.46, fu1, fv0, 1, 0, x + 1, 0.72, z + 0.46, fu0, fv0, 1, 0, 0, 0, -1);
      } else if (c.kind === 'sign') {
        addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.42, 0.34, 0.26);
        const [sbMt, bpx, bpy] = findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
        addPixelBox(solid, x + 0.43, 0, z + 0.43, x + 0.57, 0.52, z + 0.57, sbMt, bpx, bpy, 0.76, 0.92);
        addTexturedBox(solid, x + 0.14, 0.42, z + 0.36, x + 0.86, 0.94, z + 0.64, c.mt, 0.88, 1.0);
      } else if (c.kind === 'rock') {
        addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.52, 0.52, 0.28);
        addTexturedBox(solid, x + 0.08, 0, z + 0.08, x + 0.92, 0.50, z + 0.92, c.mt, 0.68, 0.94);
        addTexturedBox(solid, x + 0.18, 0.48, z + 0.18, x + 0.82, 0.74, z + 0.82, c.mt, 0.82, 1.02);
      } else if (c.kind === 'cliff') {
        // 45-degree sloped rock embankment facing open neighbor or south!
        const [ru0, rv0, ru1, rv1] = mtUv(c.mt);
        const openS = z + 1 >= h || cells[(z + 1) * w + x].kind !== 'cliff';
        const hCliff = 1.06;
        if (openS) {
          solid.quad(
            x, 0, z + 1, ru0, rv1, 0.66, 0,
            x + 1, 0, z + 1, ru1, rv1, 0.66, 0,
            x + 1, hCliff, z + 0.15, ru1, rv0, 1.0, 0,
            x, hCliff, z + 0.15, ru0, rv0, 1.0, 0,
            0, 0.65, 0.76,
          );
          solid.quad(x, hCliff, z + 0.15, ru0, rv0, 1, 0, x + 1, hCliff, z + 0.15, ru1, rv0, 1, 0, x + 1, hCliff, z, ru1, rv0, 1, 0, x, hCliff, z, ru0, rv0, 1, 0, 0, 1, 0);
          solid.quad(x + 1, 0, z, ru0, rv1, 0.6, 0, x, 0, z, ru1, rv1, 0.6, 0, x, hCliff, z, ru1, rv0, 0.92, 0, x + 1, hCliff, z, ru0, rv0, 0.92, 0, 0, 0, -1);
          solid.quad(x, 0, z, ru0, rv1, 0.65, 0, x, 0, z + 1, ru1, rv1, 0.65, 0, x, hCliff, z + 0.15, ru1, rv0, 0.92, 0, x, hCliff, z, ru0, rv0, 0.92, 0, -1, 0, 0);
          solid.quad(x + 1, 0, z + 1, ru0, rv1, 0.65, 0, x + 1, 0, z, ru1, rv1, 0.65, 0, x + 1, hCliff, z, ru1, rv0, 0.92, 0, x + 1, hCliff, z + 0.15, ru0, rv0, 0.92, 0, 1, 0, 0);
        } else {
          addTexturedBox(solid, x, 0, z, x + 1, hCliff, z + 1, c.mt, 0.68, 1.0);
        }
      } else if (c.kind === 'ledge') {
        // Closed, outward-wound one-way jump ledge ramps for south, east, and west edges
        const [lu0, lv0, lu1, lv1] = mtUv(c.mt);
        const hLedge = 0.42;
        if (c.beh === MB_JUMP_SOUTH) {
          // Back (north) ramp (+Y, -Z)
          solid.quad(x + 1, 0, z, lu1, lv0, 0.92, 0, x, 0, z, lu0, lv0, 0.92, 0, x, hLedge, z + 0.78, lu0, lv1, 1, 0, x + 1, hLedge, z + 0.78, lu1, lv1, 1, 0, 0, 0.88, -0.47);
          // Front (south) drop (+Y, +Z)
          solid.quad(x, 0, z + 1, lu0, lv1, 0.78, 0, x + 1, 0, z + 1, lu1, lv1, 0.78, 0, x + 1, hLedge, z + 0.78, lu1, lv0, 0.96, 0, x, hLedge, z + 0.78, lu0, lv0, 0.96, 0, 0, 0.46, 0.89);
          // West (-X) and East (+X) triangular end caps
          solid.vert(x, 0, z, -1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z + 1, -1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x, hLedge, z + 0.78, -1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x + 1, 0, z + 1, 1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z, 1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x + 1, hLedge, z + 0.78, 1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else if (c.beh === MB_JUMP_WEST) {
          // East ramp (+X, +Y)
          solid.quad(x + 1, 0, z + 1, lu1, lv0, 0.92, 0, x + 1, 0, z, lu0, lv0, 0.92, 0, x + 0.22, hLedge, z, lu0, lv1, 1, 0, x + 0.22, hLedge, z + 1, lu1, lv1, 1, 0, 0.47, 0.88, 0);
          // West drop (-X, +Y)
          solid.quad(x, 0, z, lu0, lv1, 0.78, 0, x, 0, z + 1, lu1, lv1, 0.78, 0, x + 0.22, hLedge, z + 1, lu1, lv0, 0.96, 0, x + 0.22, hLedge, z, lu0, lv0, 0.96, 0, -0.89, 0.46, 0);
          // North (-Z) and South (+Z) end caps
          solid.vert(x + 1, 0, z, 0, 0, -1, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z, 0, 0, -1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.22, hLedge, z, 0, 0, -1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x, 0, z + 1, 0, 0, 1, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z + 1, 0, 0, 1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.22, hLedge, z + 1, 0, 0, 1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else if (c.beh === MB_JUMP_EAST) {
          // West ramp (-X, +Y)
          solid.quad(x, 0, z, lu0, lv0, 0.92, 0, x, 0, z + 1, lu1, lv0, 0.92, 0, x + 0.78, hLedge, z + 1, lu1, lv1, 1, 0, x + 0.78, hLedge, z, lu0, lv1, 1, 0, -0.47, 0.88, 0);
          // East drop (+X, +Y)
          solid.quad(x + 1, 0, z + 1, lu1, lv1, 0.78, 0, x + 1, 0, z, lu0, lv1, 0.78, 0, x + 0.78, hLedge, z, lu0, lv0, 0.96, 0, x + 0.78, hLedge, z + 1, lu1, lv0, 0.96, 0, 0.89, 0.46, 0);
          // North (-Z) and South (+Z) end caps
          solid.vert(x + 1, 0, z, 0, 0, -1, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z, 0, 0, -1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.78, hLedge, z, 0, 0, -1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x, 0, z + 1, 0, 0, 1, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z + 1, 0, 0, 1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.78, hLedge, z + 1, 0, 0, 1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else {
          addTexturedBox(solid, x, 0, z, x + 1, hLedge, z + 1, c.mt, 0.80, 1.0);
        }
      } else if ((c.kind as CellKind) === 'truck') {
        addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.64, 0.64, 0.34);
        addTexturedBox(solid, x + 0.02, 0.06, z + 0.06, x + 0.98, 1.28, z + 0.94, c.mt, 0.78, 1.0);
      } else if (c.kind === 'prop') {
        addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.54, 0.54, 0.24);
        const pad = c.propHeight < 0.7 ? 0.08 : 0.03;
        addTexturedBox(solid, x + pad, 0, z + pad, x + 1 - pad, c.propHeight, z + 1 - pad, c.mt, 0.80, 1.0);
      } else if (c.kind === 'indoorWall') {
        // Real Emerald indoor/cave wall face only where exposed to open room!
        // Stack 2-row interior wall art (upper window/cabinet over lower baseboard/counter) when stacked vertically!
        const open = (nx: number, nz: number) =>
          nx >= 0 && nz >= 0 && nx < w && nz < h && cells[nz * w + nx].kind !== 'indoorWall';
        const hasOpenNeighbor = open(x, z + 1) || open(x, z - 1) || open(x + 1, z) || open(x - 1, z);
        if (c.mt === 0x03ff && !hasOpenNeighbor) continue;
        if (c.mt === 0x03ff && indoorSiding) {
          // Clean warm plaster enclosure matching the room's walls (never pitch-black border filler 0x21f)
          if (open(x, z + 1)) addSidingWall(solid, x, z + 1, x + 1, z + 1, wallH, indoorSiding.siding, indoorSiding.trim, 0, 1, 0.80, 0.94);
          if (open(x, z - 1)) addSidingWall(solid, x + 1, z, x, z, wallH, indoorSiding.siding, indoorSiding.trim, 0, -1, 0.80, 0.94);
          if (open(x + 1, z)) addSidingWall(solid, x + 1, z + 1, x + 1, z, wallH, indoorSiding.siding, indoorSiding.trim, 1, 0, 0.80, 0.94);
          if (open(x - 1, z)) addSidingWall(solid, x, z, x, z + 1, wallH, indoorSiding.siding, indoorSiding.trim, -1, 0, 0.80, 0.94);
          continue;
        }
        const [wu0, wv0, wu1, wv1] = mtUv(c.mt);
        const aoTop = 0.98;
        const aoBot = 0.82;
        const emitIndoorFace = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
          const upCell = z > 0 ? cells[(z - 1) * w + x] : null;
          const canStack =
            !isCave &&
            c.mt !== 0x03ff &&
            upCell !== null &&
            upCell.kind === 'indoorWall' &&
            upCell.mt !== 0x03ff;
          if (canStack && upCell) {
            const halfH = wallH * 0.5;
            const [uu0, uv0, uu1, uv1] = mtUv(upCell.mt);
            solid.quad(x0, 0, z0, wu0, wv1, aoBot, 0, x1, 0, z1, wu1, wv1, aoBot, 0, x1, halfH, z1, wu1, wv0, 0.92, 0, x0, halfH, z0, wu0, wv0, 0.92, 0, nx, 0, nz);
            solid.quad(x0, halfH, z0, uu0, uv1, 0.92, 0, x1, halfH, z1, uu1, uv1, 0.92, 0, x1, wallH, z1, uu1, uv0, aoTop, 0, x0, wallH, z0, uu0, uv0, aoTop, 0, nx, 0, nz);
          } else {
            solid.quad(x0, 0, z0, wu0, wv1, aoBot, 0, x1, 0, z1, wu1, wv1, aoBot, 0, x1, wallH, z1, wu1, wv0, aoTop, 0, x0, wallH, z0, wu0, wv0, aoTop, 0, nx, 0, nz);
          }
        };
        if (open(x, z + 1)) emitIndoorFace(x, z + 1, x + 1, z + 1, 0, 1);
        if (open(x, z - 1)) emitIndoorFace(x + 1, z, x, z, 0, -1);
        if (open(x + 1, z)) emitIndoorFace(x + 1, z + 1, x + 1, z, 1, 0);
        if (open(x - 1, z)) emitIndoorFace(x, z, x, z + 1, -1, 0);
        solid.quad(x, wallH, z + 1, wu0, wv1, 0.88, 0, x + 1, wallH, z + 1, wu1, wv1, 0.88, 0, x + 1, wallH, z, wu1, wv0, 0.88, 0, x, wallH, z, wu0, wv0, 0.88, 0, 0, 1, 0);
      } else if (!isOutdoor && c.isDoor) {
        const [du0, dv0, du1, dv1] = mtUv(c.mt);
        solid.quad(x, 0, z + 0.92, du0, dv1, 0.85, 0, x + 1, 0, z + 0.92, du1, dv1, 0.85, 0, x + 1, wallH * 0.88, z + 0.92, du1, dv0, 1.0, 0, x, wallH * 0.88, z + 0.92, du0, dv0, 1.0, 0, 0, 0, 1);
      }
    }
  }

  // 2) Build cohesive multi-tile Outdoor Pixel-Voxel Buildings with real Emerald roof art & pitched eaves!
  for (let bId = 0; bId < buildings.length; bId++) {
    const b = buildings[bId];
    const wallTop = 1.56;
    const ridgeRise = Math.min(1.08, Math.max(0.72, b.roofRows * 0.36));
    const midZ = (b.minZ + b.maxZ + 1) * 0.5;
    const halfD = Math.max(0.5, (b.maxZ + 1 - b.minZ) * 0.5);
    const eave = 0.16;

    // Collect non-door wall metatiles for this building and derive clean painted siding + trim colors
    let sampleRoofMt = -1;
    const wallCandidates: number[] = [];
    for (const t of b.tiles) {
      const cc = cells[t.z * w + t.x];
      if (cc.kind === 'roof' && sampleRoofMt < 0) sampleRoofMt = cc.mt;
      if (cc.kind === 'wall' && !cc.isDoor) wallCandidates.push(cc.mt);
    }
    if (sampleRoofMt < 0) sampleRoofMt = cells[b.tiles[0].z * w + b.tiles[0].x].mt;
    if (wallCandidates.length === 0) wallCandidates.push(sampleRoofMt);
    const { siding, trim } = findBuildingSiding(atlas, wallCandidates);
    const windowGlass = findWindowGlassPixel(atlas, wallCandidates);
    const sideWindowZ = b.maxZ - b.minZ >= 2 ? Math.floor((b.minZ + b.maxZ) * 0.5) : -1;
    const [rtx, rty] = findRoofTrimPixel(atlas, sampleRoofMt);
    const [rtu0, rtv0, rtu1, rtv1] = pxUv(sampleRoofMt, rtx, rty);
    const rtuc = (rtu0 + rtu1) * 0.5;
    const rtvc = (rtv0 + rtv1) * 0.5;
    const [su0, sv0, su1, sv1] = pxUv(siding[0], siding[1], siding[2]);
    const guc = (su0 + su1) * 0.5;
    const gvc = (sv0 + sv1) * 0.5;

    // Cast grounding shadow strip right around the building base
    addSoftShadow(
      shadows,
      (b.minX + b.maxX + 1) * 0.5,
      0.011,
      (b.minZ + b.maxZ + 1) * 0.5 + 0.08,
      (b.maxX - b.minX + 1) * 0.55 + 0.24,
      (b.maxZ - b.minZ + 1) * 0.55 + 0.24,
      0.26,
    );

    const hasCell = (gx: number, gz: number) =>
      gx >= b.minX && gx <= b.maxX && gz >= b.minZ && gz <= b.maxZ && cells[gz * w + gx].buildingId === bId;

    // Front wall uses authentic Emerald wall/window/door tiles; side & back walls use matched clean siding!
    for (let z = b.minZ; z <= b.maxZ; z++) {
      for (let x = b.minX; x <= b.maxX; x++) {
        if (!hasCell(x, z)) continue;
        const cc = cells[z * w + x];

        // Exposed SOUTH front wall — stack upper wall/window row (z-1) cleanly OVER lower wall/door row (z)!
        if (!hasCell(x, z + 1)) {
          const botMt = cc.isDoor || cc.kind === 'wall' ? cc.mt : wallCandidates[0];
          const upCell = z > b.minZ ? cells[(z - 1) * w + x] : null;
          const hasUpper = upCell !== null && upCell.buildingId === bId && upCell.kind === 'wall';
          const zFace = cc.isDoor ? z + 0.94 : z + 1;
          if (hasUpper && upCell) {
            const halfH = wallTop * 0.5;
            const [bu0, bv0, bu1, bv1] = mtUv(botMt);
            const [uu0, uv0, uu1, uv1] = mtUv(upCell.mt);
            solid.quad(x, 0, zFace, bu0, bv1, 0.84, 0, x + 1, 0, zFace, bu1, bv1, 0.84, 0, x + 1, halfH, zFace, bu1, bv0, 0.92, 0, x, halfH, zFace, bu0, bv0, 0.92, 0, 0, 0, 1);
            solid.quad(x, halfH, zFace, uu0, uv1, 0.92, 0, x + 1, halfH, zFace, uu1, uv1, 0.92, 0, x + 1, wallTop, zFace, uu1, uv0, 1.0, 0, x, wallTop, zFace, uu0, uv0, 1.0, 0, 0, 0, 1);
          } else {
            const [u0, v0, u1, v1] = mtUv(botMt);
            solid.quad(x, 0, zFace, u0, v1, 0.84, 0, x + 1, 0, zFace, u1, v1, 0.84, 0, x + 1, wallTop, zFace, u1, v0, 0.96, 0, x, wallTop, zFace, u0, v0, 0.96, 0, 0, 0, 1);
          }
          if (cc.isDoor) {
            // Crisp recessed door jambs
            const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
            const tuc = (tu0 + tu1) * 0.5;
            const tvc = (tv0 + tv1) * 0.5;
            solid.quad(x, 0, z + 1, tuc, tvc, 0.65, 0, x, 0, zFace, tuc, tvc, 0.65, 0, x, wallTop, zFace, tuc, tvc, 0.78, 0, x, wallTop, z + 1, tuc, tvc, 0.78, 0, 1, 0, 0);
            solid.quad(x + 1, 0, zFace, tuc, tvc, 0.65, 0, x + 1, 0, z + 1, tuc, tvc, 0.65, 0, x + 1, wallTop, z + 1, tuc, tvc, 0.78, 0, x + 1, wallTop, zFace, tuc, tvc, 0.78, 0, -1, 0, 0);
          }
        }
        // Exposed NORTH back wall (clapboard siding with corner trim, no cloned pillars!)
        if (!hasCell(x, z - 1)) {
          addSidingWall(solid, x + 1, z, x, z, wallTop, siding, trim, 0, -1, 0.82, 0.94, {
            clapboard: true,
            cornerLeft: !hasCell(x + 1, z),
            cornerRight: !hasCell(x - 1, z),
          });
        }
        // Exposed EAST wall
        if (!hasCell(x + 1, z)) {
          addSidingWall(solid, x + 1, z + 1, x + 1, z, wallTop, siding, trim, 1, 0, 0.84, 0.96, {
            clapboard: true,
            cornerLeft: !hasCell(x, z + 1),
            cornerRight: !hasCell(x, z - 1),
            windowGlass: z === sideWindowZ ? windowGlass : null,
          });
        }
        // Exposed WEST wall
        if (!hasCell(x - 1, z)) {
          addSidingWall(solid, x, z, x, z + 1, wallTop, siding, trim, -1, 0, 0.84, 0.96, {
            clapboard: true,
            cornerLeft: !hasCell(x, z - 1),
            cornerRight: !hasCell(x, z + 1),
            windowGlass: z === sideWindowZ ? windowGlass : null,
          });
        }
      }
    }

    // Pitched 3D Roof subdivided per roof tile row with ridge cap & gable fascia trim
    const zStart = b.minZ - eave;
    const zEnd = b.maxZ + 1 + eave;
    const yEave = wallTop - 0.06;
    const yRidge = wallTop + ridgeRise;

    for (let x = b.minX; x <= b.maxX; x++) {
      const colRoofMts: number[] = [];
      for (let z = b.minZ; z <= b.maxZ; z++) {
        if (!hasCell(x, z)) continue;
        const cc = cells[z * w + x];
        if (cc.kind === 'roof') colRoofMts.push(cc.mt);
      }
      if (colRoofMts.length === 0) colRoofMts.push(sampleRoofMt);

      const x0 = x === b.minX ? x - eave : x;
      const x1 = x === b.maxX ? x + 1 + eave : x + 1;
      const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
      const tuc = (tu0 + tu1) * 0.5;
      const tvc = (tv0 + tv1) * 0.5;
      const nySlope = halfD / Math.hypot(halfD, ridgeRise);
      const nzSlope = ridgeRise / Math.hypot(halfD, ridgeRise);
      const nRows = colRoofMts.length;

      // Subdivide front slope top-to-bottom across each roof metatile row
      for (let r = 0; r < nRows; r++) {
        const t0 = r / nRows;
        const t1 = (r + 1) / nRows;
        const rMt = colRoofMts[r];
        const [ru0, rawRv0, ru1, rv1] = mtUv(rMt);
        // Crop past grass border pixels baked into the top strip of roof peak row 0
        const rv0 = r === 0 ? rawRv0 + (rv1 - rawRv0) * 0.24 : rawRv0;
        const z0s = midZ + (zEnd - midZ) * t0;
        const z1s = midZ + (zEnd - midZ) * t1;
        const y0s = yRidge + (yEave - yRidge) * t0;
        const y1s = yRidge + (yEave - yRidge) * t1;
        const ao0s = 1.04 - t0 * 0.12;
        const ao1s = 1.04 - t1 * 0.12;
        solid.quad(
          x0, y1s, z1s, ru0, rv1, ao1s, 0,
          x1, y1s, z1s, ru1, rv1, ao1s, 0,
          x1, y0s, z0s, ru1, rv0, ao0s, 0,
          x0, y0s, z0s, ru0, rv0, ao0s, 0,
          0, nySlope, nzSlope,
        );
        // Mirror back (north) slope cleanly
        const zb0 = midZ + (zStart - midZ) * t0;
        const zb1 = midZ + (zStart - midZ) * t1;
        solid.quad(
          x1, y1s, zb1, ru0, rv1, ao1s * 0.94, 0,
          x0, y1s, zb1, ru1, rv1, ao1s * 0.94, 0,
          x0, y0s, zb0, ru1, rv0, ao0s * 0.94, 0,
          x1, y0s, zb0, ru0, rv0, ao0s * 0.94, 0,
          0, nySlope, -nzSlope,
        );
      }
      // Crisp ridge cap along roof peak
      addPixelBox(solid, x0, yRidge - 0.03, midZ - 0.08, x1, yRidge + 0.05, midZ + 0.08, sampleRoofMt, rtx, rty, 0.92, 1.08, 0);

      // Darkened eave soffit underside so overhanging roof casts authentic shadow lip
      solid.quad(
        x0, yEave, zStart, tuc, tvc, 0.68, 0,
        x1, yEave, zStart, tuc, tvc, 0.68, 0,
        x1, yEave, zEnd, tuc, tvc, 0.68, 0,
        x0, yEave, zEnd, tuc, tvc, 0.68, 0,
        0, -1, 0,
      );

      // Left / Right triangular gables with clean siding + roof fascia trim!
      if (x === b.minX) {
        addGableSiding(solid, x, wallTop, yRidge, zStart + eave, zEnd - eave, guc, gvc, -1);
        // Sloped fascia bargeboard trim on west gable edge
        solid.quad(x0, yEave - 0.06, zEnd, rtuc, rtvc, 0.82, 0, x0, yRidge - 0.04, midZ, rtuc, rtvc, 0.96, 0, x0, yRidge + 0.04, midZ, rtuc, rtvc, 1.04, 0, x0, yEave + 0.04, zEnd, rtuc, rtvc, 0.90, 0, -1, 0, 0);
        solid.quad(x0, yRidge - 0.04, midZ, rtuc, rtvc, 0.92, 0, x0, yEave - 0.06, zStart, rtuc, rtvc, 0.80, 0, x0, yEave + 0.04, zStart, rtuc, rtvc, 0.88, 0, x0, yRidge + 0.04, midZ, rtuc, rtvc, 1.00, 0, -1, 0, 0);
      }
      if (x === b.maxX) {
        addGableSiding(solid, x + 1, wallTop, yRidge, zEnd - eave, zStart + eave, guc, gvc, 1);
        // Sloped fascia bargeboard trim on east gable edge
        solid.quad(x1, yRidge - 0.04, midZ, rtuc, rtvc, 0.92, 0, x1, yEave - 0.06, zEnd, rtuc, rtvc, 0.82, 0, x1, yEave + 0.04, zEnd, rtuc, rtvc, 0.90, 0, x1, yRidge + 0.04, midZ, rtuc, rtvc, 1.02, 0, 1, 0, 0);
        solid.quad(x1, yEave - 0.06, zStart, rtuc, rtvc, 0.80, 0, x1, yRidge - 0.04, midZ, rtuc, rtvc, 0.92, 0, x1, yRidge + 0.04, midZ, rtuc, rtvc, 1.00, 0, x1, yEave + 0.04, zStart, rtuc, rtvc, 0.88, 0, 1, 0, 0);
      }
    }
  }

  const sOut = solid.finish();
  const cOut = cutout.finish();
  const wOut = water.finish();
  const shOut = shadows.finish();

  const ceilColor: [number, number, number] =
    ceilSamples > 0
      ? [
          Math.min(0.95, 0.45 + (ceilSumR / ceilSamples / 255) * 0.50),
          Math.min(0.92, 0.42 + (ceilSumG / ceilSamples / 255) * 0.48),
          Math.min(0.88, 0.38 + (ceilSumB / ceilSamples / 255) * 0.45),
        ]
      : isUnderwater
        ? [0.09, 0.34, 0.48]
        : isCave
          ? [0.16, 0.13, 0.12]
          : [0.88, 0.84, 0.76];

  return {
    solid: sOut.buf,
    solidCount: sOut.count,
    cutout: cOut.buf,
    cutoutCount: cOut.count,
    water: wOut.buf,
    waterCount: wOut.count,
    shadows: shOut.buf,
    shadowsCount: shOut.count,
    minimap,
    width: w,
    height: h,
    ceilColor,
    isOutdoor,
    isCave,
    isUnderwater,
  };
}
