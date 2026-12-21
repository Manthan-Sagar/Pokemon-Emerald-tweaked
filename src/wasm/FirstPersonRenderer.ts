import { readS16, readU32 } from './gbaBios';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type EmeraldWasmExports,
  type WasmButtonKey,
  type WasmMemoryViews,
} from './types';

export type EmeraldViewMode = '2d' | 'fp';
export type CardinalDir = 1 | 2 | 3 | 4; // DIR_SOUTH=1, DIR_NORTH=2, DIR_WEST=3, DIR_EAST=4

export const WASM_VIEW_STORAGE_KEY = 'pokeemerald.wasm.view.v1';

// GBA hardware memory regions (shared in linear WASM memory)
const REG_DISPCNT = 0x04000000;
const REG_BG0HOFS = 0x04000010;
const REG_BG0VOFS = 0x04000012;
const PLTT_BG_BASE = 0x05000000;
const PLTT_OBJ_BASE = 0x05000200;
const VRAM_BG_BASE = 0x06000000;
const VRAM_BG0_CHAR_BASE = 0x06008000; // overworld sOverworldBgTemplates BG0 charBaseIndex=2
const VRAM_BG0_MAP_BASE = 0x0600f800;  // overworld sOverworldBgTemplates BG0 mapBaseIndex=31
const VRAM_OBJ_BASE = 0x06010000;

// pokeemerald struct constants
const NUM_METATILES_IN_PRIMARY = 512;
const NUM_METATILES_TOTAL = 1024;
const NUM_TILES_PER_METATILE = 8;
const OBJECT_EVENTS_COUNT = 16;
const OBJECT_EVENT_SIZE = 0x24;
const SPRITE_SIZE = 0x44;
const MAX_SPRITES = 64;
const MAP_OFFSET = 7;

// MAP_TYPE_* constants (include/constants/map_types.h)
const MAP_TYPE_UNDERGROUND = 4;
const MAP_TYPE_UNDERWATER = 5;
const MAP_TYPE_INDOOR = 8;
const MAP_TYPE_SECRET_BASE = 9;

// Metatile behaviors (include/constants/metatile_behaviors.h)
const MB_SECRET_BASE_WALL = 0x01;
const MB_TALL_GRASS = 0x02;
const MB_LONG_GRASS = 0x03;
const MB_DEEP_SAND = 0x06;
const MB_SHORT_GRASS = 0x07;
const MB_CAVE = 0x08;
const MB_POND_WATER = 0x10;
const MB_INTERIOR_DEEP_WATER = 0x11;
const MB_DEEP_WATER = 0x12;
const MB_WATERFALL = 0x13;
const MB_SOOTOPOLIS_DEEP_WATER = 0x14;
const MB_OCEAN_WATER = 0x15;
const MB_PUDDLE = 0x16;
const MB_SHALLOW_WATER = 0x17;
const MB_ICE = 0x20;
const MB_SAND = 0x21;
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
const MB_REGION_MAP = 0x85;
const MB_TELEVISION = 0x86;
const MB_POKEBLOCK_FEEDER = 0x87;
const MB_SLOT_MACHINE = 0x89;
const MB_ROULETTE = 0x8a;
const MB_CLOSED_SOOTOPOLIS_DOOR = 0x8b;
const MB_TRICK_HOUSE_PUZZLE_DOOR = 0x8c;
const MB_PETALBURG_GYM_DOOR = 0x8d;
const MB_BERRY_TREE_SOIL = 0xa0;
const MB_PICTURE_BOOK_SHELF = 0xe0;
const MB_BOOKSHELF = 0xe1;
const MB_POKEMON_CENTER_BOOKSHELF = 0xe2;
const MB_VASE = 0xe3;
const MB_TRASH_CAN = 0xe4;
const MB_SHOP_SHELF = 0xe5;
const MB_SKY_PILLAR_CLOSED_DOOR = 0xea;

const DIR_SOUTH: CardinalDir = 1;
const DIR_NORTH: CardinalDir = 2;
const DIR_WEST: CardinalDir = 3;
const DIR_EAST: CardinalDir = 4;

const MAX_RENDER_DIST = 14.5;
const NEAR_CLIP = 0.14;
const EYE_HEIGHT = 0.56;
const HORIZON_BASE = 82;
const TAN_HALF_FOV_X = 0.68; // ~68° horizontal FOV
const FOCAL_X = (GBA_WIDTH * 0.5) / TAN_HALF_FOV_X;
const FOCAL_Y = FOCAL_X; // square pixels -> zero stretched shapes!

// 4x4 Bayer matrix normalized [0..15] for authentic GBA dithering
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function globalAddr(exp: WebAssembly.ExportValue | undefined): number {
  return exp instanceof WebAssembly.Global ? Number(exp.value) : 0;
}

function callZeroArg(exp: WebAssembly.ExportValue | undefined): number {
  return typeof exp === 'function' ? Number((exp as () => number)()) : 0;
}

export function dirToVector(dir: CardinalDir): { dx: number; dy: number } {
  switch (dir) {
    case DIR_NORTH:
      return { dx: 0, dy: -1 };
    case DIR_SOUTH:
      return { dx: 0, dy: 1 };
    case DIR_WEST:
      return { dx: -1, dy: 0 };
    default:
      return { dx: 1, dy: 0 };
  }
}

export function dirToYaw(dir: CardinalDir): number {
  switch (dir) {
    case DIR_EAST:
      return 0;
    case DIR_SOUTH:
      return Math.PI * 0.5;
    case DIR_WEST:
      return Math.PI;
    default:
      return -Math.PI * 0.5;
  }
}

export function turnDirLeft(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_WEST;
    case DIR_WEST:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_EAST;
    default:
      return DIR_NORTH;
  }
}

export function turnDirRight(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_EAST;
    case DIR_EAST:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_WEST;
    default:
      return DIR_NORTH;
  }
}

export function oppositeDir(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_NORTH;
    case DIR_WEST:
      return DIR_EAST;
    default:
      return DIR_WEST;
  }
}

export function dirToButton(dir: CardinalDir): WasmButtonKey {
  switch (dir) {
    case DIR_NORTH:
      return 'up';
    case DIR_SOUTH:
      return 'down';
    case DIR_WEST:
      return 'left';
    default:
      return 'right';
  }
}

export function normalizeAngleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function packRgba(r: number, g: number, b: number, a = 255): number {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

function packRgb(c: Rgb): number {
  return packRgba(c.r, c.g, c.b, 255);
}

function scaleRgb(c: Rgb, s: number): Rgb {
  return {
    r: Math.min(255, Math.max(0, Math.round(c.r * s))),
    g: Math.min(255, Math.max(0, Math.round(c.g * s))),
    b: Math.min(255, Math.max(0, Math.round(c.b * s))),
  };
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.min(1, Math.max(0, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

function bgr555ToRgba(c: number): number {
  const r5 = c & 0x1f;
  const g5 = (c >> 5) & 0x1f;
  const b5 = (c >> 10) & 0x1f;
  return packRgba((r5 << 3) | (r5 >> 2), (g5 << 3) | (g5 >> 2), (b5 << 3) | (b5 >> 2), 255);
}

function quantizeRgb5(r: number, g: number, b: number): number {
  // Subtle GBA 15-bit tonal richness
  return packRgba((r & 0xf8) | (r >> 5), (g & 0xf8) | (g >> 5), (b & 0xf8) | (b >> 5), 255);
}

export type TileVisualKind =
  | 'floor'
  | 'water'
  | 'grass'
  | 'door'
  | 'half'
  | 'wall'
  | 'tallWall';

export interface TileClassification {
  kind: TileVisualKind;
  height: number;
  isWarp: boolean;
}

export function classifyMetatile(
  collision: number,
  behavior: number,
  isOutdoor: boolean,
): TileClassification {
  if (
    behavior === MB_ANIMATED_DOOR ||
    behavior === MB_NON_ANIMATED_DOOR ||
    behavior === MB_WATER_DOOR ||
    behavior === MB_CLOSED_SOOTOPOLIS_DOOR ||
    behavior === MB_TRICK_HOUSE_PUZZLE_DOOR ||
    behavior === MB_PETALBURG_GYM_DOOR ||
    behavior === MB_SKY_PILLAR_CLOSED_DOOR
  ) {
    return { kind: 'door', height: isOutdoor ? 1.08 : 0.96, isWarp: true };
  }

  if (
    behavior === MB_EAST_ARROW_WARP ||
    behavior === MB_WEST_ARROW_WARP ||
    behavior === MB_NORTH_ARROW_WARP ||
    behavior === MB_SOUTH_ARROW_WARP ||
    behavior === MB_LADDER
  ) {
    return { kind: 'floor', height: 0, isWarp: true };
  }

  if (
    behavior === MB_TALL_GRASS ||
    behavior === MB_LONG_GRASS ||
    behavior === MB_ASHGRASS
  ) {
    return { kind: 'grass', height: 0.24, isWarp: false };
  }

  if (
    behavior === MB_POND_WATER ||
    behavior === MB_OCEAN_WATER ||
    behavior === MB_DEEP_WATER ||
    behavior === MB_INTERIOR_DEEP_WATER ||
    behavior === MB_SOOTOPOLIS_DEEP_WATER ||
    behavior === MB_SHALLOW_WATER ||
    behavior === MB_PUDDLE ||
    behavior === MB_WATERFALL
  ) {
    return { kind: 'water', height: 0, isWarp: false };
  }

  if (
    behavior === MB_COUNTER ||
    behavior === MB_JUMP_EAST ||
    behavior === MB_JUMP_WEST ||
    behavior === MB_JUMP_NORTH ||
    behavior === MB_JUMP_SOUTH ||
    behavior === MB_VASE ||
    behavior === MB_TRASH_CAN ||
    behavior === MB_BERRY_TREE_SOIL
  ) {
    return { kind: 'half', height: 0.44, isWarp: false };
  }

  if (
    behavior === MB_SECRET_BASE_WALL ||
    behavior === MB_CAVE ||
    behavior === MB_BOOKSHELF ||
    behavior === MB_PICTURE_BOOK_SHELF ||
    behavior === MB_POKEMON_CENTER_BOOKSHELF ||
    behavior === MB_SHOP_SHELF ||
    behavior === MB_PC ||
    behavior === MB_REGION_MAP ||
    behavior === MB_TELEVISION ||
    behavior === MB_POKEBLOCK_FEEDER ||
    behavior === MB_SLOT_MACHINE ||
    behavior === MB_ROULETTE
  ) {
    return { kind: 'wall', height: 1.0, isWarp: false };
  }

  if (collision !== 0) {
    if (
      behavior === MB_SHORT_GRASS ||
      behavior === MB_SAND ||
      behavior === MB_DEEP_SAND ||
      behavior === MB_ICE
    ) {
      return { kind: 'half', height: 0.45, isWarp: false };
    }
    return {
      kind: isOutdoor ? 'tallWall' : 'wall',
      height: isOutdoor ? 1.12 : 0.98,
      isWarp: false,
    };
  }

  return { kind: 'floor', height: 0, isWarp: false };
}

interface Atmosphere {
  isOutdoor: boolean;
  isCave: boolean;
  isUnderwater: boolean;
  skyTop: Rgb;
  skyMid: Rgb;
  skyBot: Rgb;
  fog: Rgb;
  hillFar: Rgb;
  hillNear: Rgb;
  ceilColor: Rgb;
  floorFallback: number;
  wallFallback: Rgb;
  fogStart: number;
  fogRange: number;
}

function getAtmosphere(mapType: number, weather: number): Atmosphere {
  if (mapType === MAP_TYPE_UNDERWATER) {
    return {
      isOutdoor: false,
      isCave: true,
      isUnderwater: true,
      skyTop: { r: 14, g: 56, b: 92 },
      skyMid: { r: 24, g: 92, b: 128 },
      skyBot: { r: 42, g: 128, b: 158 },
      fog: { r: 24, g: 90, b: 124 },
      hillFar: { r: 18, g: 70, b: 100 },
      hillNear: { r: 14, g: 54, b: 82 },
      ceilColor: { r: 22, g: 82, b: 118 },
      floorFallback: packRgba(34, 88, 108),
      wallFallback: { r: 46, g: 104, b: 118 },
      fogStart: 2.5,
      fogRange: 9.0,
    };
  }

  if (mapType === MAP_TYPE_UNDERGROUND) {
    return {
      isOutdoor: false,
      isCave: true,
      isUnderwater: false,
      skyTop: { r: 26, g: 22, b: 28 },
      skyMid: { r: 42, g: 34, b: 36 },
      skyBot: { r: 64, g: 52, b: 48 },
      fog: { r: 36, g: 30, b: 30 },
      hillFar: { r: 34, g: 28, b: 28 },
      hillNear: { r: 26, g: 22, b: 22 },
      ceilColor: { r: 48, g: 38, b: 34 },
      floorFallback: packRgba(106, 86, 66),
      wallFallback: { r: 88, g: 70, b: 56 },
      fogStart: 2.0,
      fogRange: 8.5,
    };
  }

  if (mapType === MAP_TYPE_INDOOR || mapType === MAP_TYPE_SECRET_BASE) {
    return {
      isOutdoor: false,
      isCave: false,
      isUnderwater: false,
      skyTop: { r: 206, g: 196, b: 174 },
      skyMid: { r: 190, g: 180, b: 158 },
      skyBot: { r: 172, g: 162, b: 142 },
      fog: { r: 168, g: 156, b: 138 },
      hillFar: { r: 150, g: 140, b: 124 },
      hillNear: { r: 130, g: 120, b: 108 },
      ceilColor: { r: 222, g: 212, b: 192 },
      floorFallback: packRgba(188, 174, 146),
      wallFallback: { r: 214, g: 204, b: 180 },
      fogStart: 4.5,
      fogRange: 10.5,
    };
  }

  const isStorm = weather === 3 || weather === 5 || weather === 13;
  const isFoggy = weather === 6 || weather === 7 || weather === 9 || weather === 10;
  const isSand = weather === 8;

  if (isSand) {
    return {
      isOutdoor: true,
      isCave: false,
      isUnderwater: false,
      skyTop: { r: 168, g: 132, b: 84 },
      skyMid: { r: 204, g: 170, b: 112 },
      skyBot: { r: 228, g: 202, b: 144 },
      fog: { r: 214, g: 184, b: 126 },
      hillFar: { r: 182, g: 146, b: 96 },
      hillNear: { r: 154, g: 120, b: 74 },
      ceilColor: { r: 214, g: 184, b: 126 },
      floorFallback: packRgba(212, 178, 114),
      wallFallback: { r: 158, g: 120, b: 74 },
      fogStart: 2.5,
      fogRange: 8.5,
    };
  }

  if (isStorm) {
    return {
      isOutdoor: true,
      isCave: false,
      isUnderwater: false,
      skyTop: { r: 62, g: 88, b: 124 },
      skyMid: { r: 104, g: 132, b: 164 },
      skyBot: { r: 148, g: 172, b: 192 },
      fog: { r: 138, g: 164, b: 184 },
      hillFar: { r: 86, g: 116, b: 120 },
      hillNear: { r: 62, g: 92, b: 82 },
      ceilColor: { r: 138, g: 164, b: 184 },
      floorFallback: packRgba(92, 150, 86),
      wallFallback: { r: 58, g: 104, b: 58 },
      fogStart: 3.5,
      fogRange: 9.5,
    };
  }

  if (isFoggy) {
    return {
      isOutdoor: true,
      isCave: false,
      isUnderwater: false,
      skyTop: { r: 150, g: 174, b: 186 },
      skyMid: { r: 184, g: 202, b: 210 },
      skyBot: { r: 210, g: 222, b: 224 },
      fog: { r: 200, g: 212, b: 216 },
      hillFar: { r: 148, g: 172, b: 164 },
      hillNear: { r: 116, g: 146, b: 126 },
      ceilColor: { r: 200, g: 212, b: 216 },
      floorFallback: packRgba(108, 168, 96),
      wallFallback: { r: 68, g: 116, b: 64 },
      fogStart: 2.5,
      fogRange: 7.5,
    };
  }

  // Sunny Hoenn daytime sky (warm horizon, rich cerulean zenith!)
  return {
    isOutdoor: true,
    isCave: false,
    isUnderwater: false,
    skyTop: { r: 64, g: 144, b: 236 },
    skyMid: { r: 120, g: 196, b: 248 },
    skyBot: { r: 206, g: 238, b: 252 },
    fog: { r: 188, g: 228, b: 244 },
    hillFar: { r: 116, g: 172, b: 164 },
    hillNear: { r: 74, g: 146, b: 96 },
    ceilColor: { r: 188, g: 228, b: 244 },
    floorFallback: packRgba(116, 196, 108),
    wallFallback: { r: 64, g: 132, b: 64 },
    fogStart: 4.5,
    fogRange: 10.5,
  };
}

interface Vec3 {
  x: number; // world X (east)
  y: number; // vertical UP (0 = ground, EYE_HEIGHT = eye)
  z: number; // world Z (south, maps to GBA grid Y)
}

interface CamPoint {
  cx: number; // right
  cy: number; // up relative to camera
  cz: number; // forward (depth)
  u: number;
  v: number;
}

type PropKind = 'none' | 'tree' | 'building' | 'door' | 'sign' | 'mailbox' | 'rock' | 'ledge' | 'counter' | 'bookshelf' | 'pc' | 'tv' | 'vase' | 'trash' | 'indoorWall' | 'truck' | 'grass' | 'bush';

interface BuildingInfo {
  id: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  roofColor: Rgb;
  roofDark: Rgb;
  wallColor: Rgb;
  trimColor: Rgb;
  hasDoor: boolean;
  doorX: number;
  doorZ: number;
  doorSide: 'south' | 'north' | 'east' | 'west';
}

interface TileSemantic {
  metatileId: number;
  collision: number;
  behavior: number;
  kind: PropKind;
  floorMetatileId: number;
  buildingId: number;
  avgColor: Rgb;
  lightColor: Rgb;
  darkColor: Rgb;
  isWater: boolean;
  isWarp: boolean;
}

interface OamRenderItem {
  wx: number;
  wz: number;
  width: number;
  height: number;
  tileNum: number;
  paletteNum: number;
  hFlip: boolean;
  vFlip: boolean;
}

const OAM_SIZE_TABLE: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [8, 8],
    [16, 16],
    [32, 32],
    [64, 64],
  ],
  [
    [16, 8],
    [32, 8],
    [32, 16],
    [64, 32],
  ],
  [
    [8, 16],
    [8, 32],
    [16, 32],
    [32, 64],
  ],
];

function decode4bppTilePixel(
  u8: Uint8Array,
  charBase: number,
  tileIndex: number,
  tx: number,
  ty: number,
): number {
  const addr = charBase + tileIndex * 32 + ty * 4 + (tx >> 1);
  if (addr < 0 || addr >= u8.length) return 0;
  const byte = u8[addr];
  return tx & 1 ? (byte >> 4) & 0x0f : byte & 0x0f;
}

function readMapGrid(
  views: WasmMemoryViews,
  mapPtr: number,
  width: number,
  height: number,
  gx: number,
  gy: number,
): number {
  if (gx < 0 || gy < 0 || gx >= width || gy >= height || mapPtr === 0) return 0x03ff;
  const addr = (mapPtr + (gy * width + gx) * 2) >>> 0;
  if (addr + 1 >= views.u8.length) return 0x03ff;
  return views.u16[addr >>> 1];
}

function getCb2OverworldIndex(exports: EmeraldWasmExports): number {
  const table = exports.__indirect_function_table;
  const fn = exports.CB2_Overworld;
  if (!(table instanceof WebAssembly.Table) || typeof fn !== 'function') {
    return -1;
  }
  for (let i = 0; i < table.length; i++) {
    if (table.get(i) === fn) return i;
  }
  return -1;
}

// Crisp procedural pixel-art textures (16x16) tinted dynamically from Emerald's live colors!
function buildTreeCanopyTex(light: Rgb, mid: Rgb, dark: Rgb): Uint32Array {
  const tex = new Uint32Array(16 * 16);
  const cLight = packRgb(light);
  const cMid = packRgb(mid);
  const cDark = packRgb(dark);
  const cDeep = packRgb(scaleRgb(dark, 0.72));
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Rounded scalloped Hoenn tree silhouette with fluffy leaf clusters
      const dx = (x - 7.5) / 7.6;
      const dy = (y - 7.5) / 7.4;
      const lobe =
        Math.sin(x * 0.95) * 0.08 + Math.cos(y * 1.1) * 0.07;
      const d = dx * dx + dy * dy + lobe;
      if (d > 1.02) continue;
      if (d > 0.80 && y > 6) {
        tex[y * 16 + x] = cDeep;
      } else {
        const shade =
          (x * 5 + y * 7) % 11 === 0 && y < 10
            ? cLight
            : y < 5 && d < 0.7
              ? cLight
              : y > 11 || d > 0.72
                ? cDark
                : ((x + y) & 3) === 0 && y > 7
                  ? cDark
                  : cMid;
        tex[y * 16 + x] = shade;
      }
    }
  }
  return tex;
}

function hash2d(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return (n ^ (n >> 16)) >>> 0;
}

export class FirstPersonRenderer {
  private readonly imageData: ImageData;
  private readonly pixels: Uint32Array;
  private readonly zBuf = new Float32Array(GBA_WIDTH * GBA_HEIGHT);
  private readonly bgPalette = new Uint32Array(256);
  private readonly objPalette = new Uint32Array(256);

  // Per-frame metatile floor RGBA cache
  private readonly floorTexCache = new Uint32Array(NUM_METATILES_TOTAL * 256);
  private readonly cachedFlag = new Uint8Array(NUM_METATILES_TOTAL);

  // Cached semantic map analysis (rebuilt when map changes or palettes shift)
  private mapCacheKey = -1;
  private semantics: TileSemantic[] = [];
  private semanticsW = 0;
  private semanticsH = 0;
  private buildings: BuildingInfo[] = [];
  private defaultFloorMetatile = 0;

  private cb2OverworldIdx = -1;
  private lastWasmExports: EmeraldWasmExports | null = null;

  private camX = 0;
  private camZ = 0;
  private camYaw = dirToYaw(DIR_SOUTH);
  private facing: CardinalDir = DIR_SOUTH;
  private turnGraceFrames = 0;
  private bobPhase = 0;
  private lastMapKey = -1;
  private frameCounter = 0;
  private npcSmooth = new Map<number, { x: number; z: number }>();
  private initialized = false;

  // Reusable per-frame camera transform basis
  private dirX = 0;
  private dirZ = 1;
  private rightX = -1;
  private rightZ = 0;
  private horizonY = HORIZON_BASE;
  private currentAtmo: Atmosphere = getAtmosphere(1, 0);

  constructor() {
    if (typeof ImageData !== 'undefined') {
      this.imageData = new ImageData(GBA_WIDTH, GBA_HEIGHT);
      this.pixels = new Uint32Array(this.imageData.data.buffer);
    } else {
      const data = new Uint8ClampedArray(GBA_WIDTH * GBA_HEIGHT * 4);
      this.imageData = {
        data,
        width: GBA_WIDTH,
        height: GBA_HEIGHT,
        colorSpace: 'srgb',
      } as ImageData;
      this.pixels = new Uint32Array(data.buffer);
    }
  }

  getImageData(): ImageData {
    return this.imageData;
  }

  getFacing(): CardinalDir {
    return this.facing;
  }

  setFacing(dir: CardinalDir): void {
    this.facing = dir;
    this.turnGraceFrames = 8;
  }

  resetCamera(): void {
    this.initialized = false;
    this.lastMapKey = -1;
    this.mapCacheKey = -1;
    this.turnGraceFrames = 0;
    this.npcSmooth.clear();
  }

  isInOverworld(exports: EmeraldWasmExports, views: WasmMemoryViews): boolean {
    if (exports !== this.lastWasmExports) {
      this.lastWasmExports = exports;
      this.cb2OverworldIdx = getCb2OverworldIndex(exports);
      this.resetCamera();
    }
    if (
      !exports.gMain ||
      !exports.gSaveBlock1Ptr ||
      !exports.gMapHeader ||
      !exports.gBackupMapLayout ||
      !exports.gPlayerAvatar ||
      !exports.gObjectEvents
    ) {
      return false;
    }
    const mainAddr = globalAddr(exports.gMain);
    if ((views.u8[mainAddr + 0x439] & 0x02) !== 0) return false; // inBattle

    const cb2 = readU32(views.u16, mainAddr + 4);
    if (this.cb2OverworldIdx >= 0 && cb2 !== this.cb2OverworldIdx) {
      return false;
    }

    const layoutAddr = globalAddr(exports.gBackupMapLayout);
    const width = readS16(views.u16, layoutAddr);
    const height = readS16(views.u16, layoutAddr + 4);
    const mapPtr = readU32(views.u16, layoutAddr + 8);
    if (width <= 0 || height <= 0 || mapPtr === 0) return false;

    const mapHeaderAddr = globalAddr(exports.gMapHeader);
    return readU32(views.u16, mapHeaderAddr) !== 0;
  }

  isFreeOverworldControl(exports: EmeraldWasmExports, views: WasmMemoryViews): boolean {
    if (!this.isInOverworld(exports, views)) return false;
    if (callZeroArg(exports.ArePlayerFieldControlsLocked) !== 0) return false;
    if (callZeroArg(exports.ScriptContext_IsEnabled) !== 0) return false;
    return true;
  }

  private isPaletteFading(exports: EmeraldWasmExports, views: WasmMemoryViews): boolean {
    const pf = globalAddr(exports.gPaletteFade);
    if (!pf) return false;
    const active = (views.u8[pf + 7] & 0x80) !== 0;
    const y = (views.u16[(pf + 4) >>> 1] >> 6) & 0x1f;
    return active && y > 4;
  }

  private refreshPalettes(views: WasmMemoryViews): void {
    const { u16 } = views;
    for (let i = 0; i < 256; i++) {
      this.bgPalette[i] = bgr555ToRgba(u16[(PLTT_BG_BASE >>> 1) + i]);
      this.objPalette[i] = bgr555ToRgba(u16[(PLTT_OBJ_BASE >>> 1) + i]);
    }
  }

  private decodeFloorMetatile(
    views: WasmMemoryViews,
    metatileId: number,
    primaryMetatiles: number,
    secondaryMetatiles: number,
    fallbackFloor: number,
  ): void {
    if (metatileId >= NUM_METATILES_TOTAL || this.cachedFlag[metatileId]) return;
    this.cachedFlag[metatileId] = 1;

    const isSecondary = metatileId >= NUM_METATILES_IN_PRIMARY;
    const basePtr = isSecondary ? secondaryMetatiles : primaryMetatiles;
    const localId = isSecondary ? metatileId - NUM_METATILES_IN_PRIMARY : metatileId;
    const outBase = metatileId * 256;

    if (basePtr === 0 || basePtr + (localId * NUM_TILES_PER_METATILE + 7) * 2 >= views.u8.length) {
      this.floorTexCache.fill(fallbackFloor, outBase, outBase + 256);
      return;
    }

    const { u8, u16 } = views;
    const entryBase = (basePtr >>> 1) + localId * NUM_TILES_PER_METATILE;
    for (let py = 0; py < 16; py++) {
      const subY = py >> 3;
      const inY = py & 7;
      for (let px = 0; px < 16; px++) {
        const subX = px >> 3;
        const inX = px & 7;
        const idx = subY * 2 + subX;

        const botEntry = u16[entryBase + idx];
        const botCi = decode4bppTilePixel(
          u8,
          VRAM_BG_BASE,
          botEntry & 0x3ff,
          (botEntry >> 10) & 1 ? 7 - inX : inX,
          (botEntry >> 11) & 1 ? 7 - inY : inY,
        );
        const topEntry = u16[entryBase + 4 + idx];
        const topCi = decode4bppTilePixel(
          u8,
          VRAM_BG_BASE,
          topEntry & 0x3ff,
          (topEntry >> 10) & 1 ? 7 - inX : inX,
          (topEntry >> 11) & 1 ? 7 - inY : inY,
        );
        const color =
          topCi !== 0
            ? this.bgPalette[((topEntry >> 12) & 0xf) * 16 + topCi]
            : botCi !== 0
              ? this.bgPalette[((botEntry >> 12) & 0xf) * 16 + botCi]
              : fallbackFloor;
        this.floorTexCache[outBase + py * 16 + px] = color;
      }
    }
  }

  private sampleMetatileStats(
    views: WasmMemoryViews,
    metatileId: number,
    primaryMetatiles: number,
    secondaryMetatiles: number,
    fallback: Rgb,
  ): { avg: Rgb; light: Rgb; dark: Rgb; greenness: number; blueness: number; warmth: number } {
    this.decodeFloorMetatile(
      views,
      metatileId,
      primaryMetatiles,
      secondaryMetatiles,
      packRgb(fallback),
    );
    const outBase = metatileId * 256;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let minLum = 999;
    let maxLum = -1;
    let light = fallback;
    let dark = fallback;
    for (let i = 0; i < 256; i++) {
      const c = this.floorTexCache[outBase + i];
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      sumR += r;
      sumG += g;
      sumB += b;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum > maxLum) {
        maxLum = lum;
        light = { r, g, b };
      }
      if (lum < minLum && lum > 18) {
        minLum = lum;
        dark = { r, g, b };
      }
    }
    const avg = { r: (sumR / 256) | 0, g: (sumG / 256) | 0, b: (sumB / 256) | 0 };
    return {
      avg,
      light,
      dark,
      greenness: avg.g - Math.max(avg.r, avg.b),
      blueness: avg.b - Math.max(avg.r, avg.g * 0.85),
      warmth: avg.r - avg.b,
    };
  }

  private getBehavior(
    views: WasmMemoryViews,
    metatileId: number,
    primaryAttrs: number,
    secondaryAttrs: number,
  ): number {
    if (metatileId < NUM_METATILES_IN_PRIMARY && primaryAttrs !== 0) {
      return views.u16[(primaryAttrs >>> 1) + metatileId] & 0xff;
    }
    if (metatileId < NUM_METATILES_TOTAL && secondaryAttrs !== 0) {
      return views.u16[(secondaryAttrs >>> 1) + (metatileId - NUM_METATILES_IN_PRIMARY)] & 0xff;
    }
    return 0;
  }

  private analyzeMap(
    views: WasmMemoryViews,
    mapKey: number,
    mapPtr: number,
    w: number,
    h: number,
    primaryMetatiles: number,
    primaryAttrs: number,
    secondaryMetatiles: number,
    secondaryAttrs: number,
    atmo: Atmosphere,
  ): void {
    const fullKey = (mapKey << 16) ^ (w << 8) ^ h ^ (this.bgPalette[1] & 0xffff);
    if (fullKey === this.mapCacheKey && this.semantics.length === w * h) return;

    this.mapCacheKey = fullKey;
    this.semanticsW = w;
    this.semanticsH = h;
    this.buildings = [];
    this.semantics = new Array<TileSemantic>(w * h);

    // Find common walkable floor tile to sit cleanly underneath trees/props/signs!
    const floorCounts = new Map<number, number>();
    const statsCache = new Map<
      number,
      { avg: Rgb; light: Rgb; dark: Rgb; greenness: number; blueness: number; warmth: number }
    >();
    const getStats = (mt: number) => {
      let s = statsCache.get(mt);
      if (!s) {
        s = this.sampleMetatileStats(
          views,
          mt,
          primaryMetatiles,
          secondaryMetatiles,
          atmo.wallFallback,
        );
        statsCache.set(mt, s);
      }
      return s;
    };

    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const raw = readMapGrid(views, mapPtr, w, h, x, z);
        const mt = raw & 0x03ff;
        const col = (raw >> 10) & 0x03;
        const beh = mt === 0x03ff ? MB_SECRET_BASE_WALL : this.getBehavior(views, mt, primaryAttrs, secondaryAttrs);
        const isWater =
          beh === MB_POND_WATER ||
          beh === MB_OCEAN_WATER ||
          beh === MB_DEEP_WATER ||
          beh === MB_INTERIOR_DEEP_WATER ||
          beh === MB_SOOTOPOLIS_DEEP_WATER ||
          beh === MB_SHALLOW_WATER ||
          beh === MB_PUDDLE ||
          beh === MB_WATERFALL;
        if (col === 0 && mt !== 0x03ff && !isWater && beh !== MB_TALL_GRASS && beh !== MB_LONG_GRASS) {
          floorCounts.set(mt, (floorCounts.get(mt) ?? 0) + 1);
        }
        const st = mt === 0x03ff
          ? { avg: atmo.wallFallback, light: atmo.wallFallback, dark: scaleRgb(atmo.wallFallback, 0.7), greenness: 0, blueness: 0, warmth: 0 }
          : getStats(mt);

        const isDoor =
          beh === MB_ANIMATED_DOOR ||
          beh === MB_NON_ANIMATED_DOOR ||
          beh === MB_WATER_DOOR ||
          beh === MB_CLOSED_SOOTOPOLIS_DOOR ||
          beh === MB_TRICK_HOUSE_PUZZLE_DOOR ||
          beh === MB_PETALBURG_GYM_DOOR ||
          beh === MB_SKY_PILLAR_CLOSED_DOOR;
        const isWarp =
          isDoor ||
          beh === MB_EAST_ARROW_WARP ||
          beh === MB_WEST_ARROW_WARP ||
          beh === MB_NORTH_ARROW_WARP ||
          beh === MB_SOUTH_ARROW_WARP ||
          beh === MB_LADDER;

        let kind: PropKind = 'none';
        if (isDoor) kind = 'door';
        else if (beh === MB_TALL_GRASS || beh === MB_LONG_GRASS || beh === MB_ASHGRASS) kind = 'grass';
        else if (beh === MB_JUMP_EAST || beh === MB_JUMP_WEST || beh === MB_JUMP_NORTH || beh === MB_JUMP_SOUTH) kind = 'ledge';
        else if (beh === MB_COUNTER) kind = 'counter';
        else if (beh === MB_BOOKSHELF || beh === MB_PICTURE_BOOK_SHELF || beh === MB_POKEMON_CENTER_BOOKSHELF || beh === MB_SHOP_SHELF) kind = 'bookshelf';
        else if (beh === MB_PC) kind = 'pc';
        else if (beh === MB_TELEVISION) kind = 'tv';
        else if (beh === MB_VASE) kind = 'vase';
        else if (beh === MB_TRASH_CAN) kind = 'trash';
        else if (col !== 0 && !isWater) {
          if (atmo.isOutdoor && !atmo.isCave) {
            if (st.greenness > 6) kind = 'tree';
            else kind = 'building'; // refined below into building vs small prop vs truck!
          } else {
            kind = 'indoorWall';
          }
        }

        this.semantics[z * w + x] = {
          metatileId: mt,
          collision: col,
          behavior: beh,
          kind,
          floorMetatileId: mt,
          buildingId: -1,
          avgColor: st.avg,
          lightColor: st.light,
          darkColor: st.dark,
          isWater,
          isWarp,
        };
      }
    }

    let bestFloor = 0;
    let bestCount = -1;
    for (const [mt, cnt] of floorCounts) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestFloor = mt;
      }
    }
    this.defaultFloorMetatile = bestFloor;

    // Assign neighboring walkable floor tile underneath solid props/trees so ground stays lush & seamless
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const sem = this.semantics[z * w + x];
        if (sem.kind === 'none' || sem.isWater || sem.kind === 'grass') continue;
        let found = this.defaultFloorMetatile;
        outer: for (let r = 1; r <= 2; r++) {
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx;
              const nz = z + dz;
              if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
              const ns = this.semantics[nz * w + nx];
              if (ns.collision === 0 && !ns.isWater && ns.metatileId !== 0x03ff) {
                found = ns.metatileId;
                break outer;
              }
            }
          }
        }
        sem.floorMetatileId = found;
      }
    }

    if (!atmo.isOutdoor || atmo.isCave) return;

    // Outdoor Semantic Grouping: flood-fill non-tree obstacles into cohesive Buildings vs Mailboxes/Signs/Rocks/Truck!
    const visited = new Uint8Array(w * h);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const idx = z * w + x;
        if (visited[idx]) continue;
        const start = this.semantics[idx];
        if (start.kind !== 'building' && start.kind !== 'door') continue;

        const cluster: Array<{ x: number; z: number }> = [];
        const queue: Array<{ x: number; z: number }> = [{ x, z }];
        visited[idx] = 1;

        let minX = x;
        let maxX = x;
        let minZ = z;
        let maxZ = z;
        let hasDoor = false;
        let doorX = x;
        let doorZ = z;
        let sumRoofR = 0;
        let sumRoofG = 0;
        let sumRoofB = 0;
        let roofCnt = 0;
        let blueMetallic = 0;

        while (queue.length > 0) {
          const cur = queue.shift()!;
          cluster.push(cur);
          if (cur.x < minX) minX = cur.x;
          if (cur.x > maxX) maxX = cur.x;
          if (cur.z < minZ) minZ = cur.z;
          if (cur.z > maxZ) maxZ = cur.z;

          const sem = this.semantics[cur.z * w + cur.x];
          if (sem.kind === 'door') {
            hasDoor = true;
            doorX = cur.x;
            doorZ = cur.z;
          }
          if (sem.avgColor.b > sem.avgColor.r + 22 && sem.avgColor.b > sem.avgColor.g + 12) {
            blueMetallic++;
          }

          for (const [dx, dz] of dirs) {
            const nx = cur.x + dx;
            const nz = cur.z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nIdx = nz * w + nx;
            if (visited[nIdx]) continue;
            const ns = this.semantics[nIdx];
            if (ns.kind === 'building' || ns.kind === 'door') {
              visited[nIdx] = 1;
              queue.push({ x: nx, z: nz });
            }
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxZ - minZ + 1;

        // Classify cluster
        if (cluster.length <= 2 && !hasDoor) {
          // Small standalone outdoor prop: mailbox, signpost, boulder, or decorative shrub!
          for (const c of cluster) {
            const sem = this.semantics[c.z * w + c.x];
            const lum = sem.avgColor.r * 0.299 + sem.avgColor.g * 0.587 + sem.avgColor.b * 0.114;
            if (sem.avgColor.r > sem.avgColor.g + 12 && sem.avgColor.g > sem.avgColor.b) {
              sem.kind = 'sign';
            } else if (lum > 140) {
              sem.kind = 'mailbox';
            } else {
              sem.kind = 'rock';
            }
          }
          continue;
        }

        if (!hasDoor && bw <= 3 && bh <= 3 && blueMetallic >= 2) {
          for (const c of cluster) {
            this.semantics[c.z * w + c.x].kind = 'truck';
          }
          continue;
        }

        // Real multi-tile House / Lab / Poké Center / Mart / Gym!
        for (const c of cluster) {
          const sem = this.semantics[c.z * w + c.x];
          if (c.z <= minZ + Math.floor(bh * 0.55) && sem.kind !== 'door') {
            sumRoofR += sem.avgColor.r;
            sumRoofG += sem.avgColor.g;
            sumRoofB += sem.avgColor.b;
            roofCnt++;
          }
        }

        const rawRoof: Rgb =
          roofCnt > 0
            ? {
                r: Math.round(sumRoofR / roofCnt),
                g: Math.round(sumRoofG / roofCnt),
                b: Math.round(sumRoofB / roofCnt),
              }
            : { r: 176, g: 112, b: 78 };

        // Make roofs rich, distinct, and authentically Hoenn-toned!
        const isReddish = rawRoof.r > rawRoof.g + 18 && rawRoof.r > rawRoof.b + 18;
        const isBluish = rawRoof.b > rawRoof.r + 12;
        const roofColor: Rgb = isReddish
          ? { r: 186, g: 76, b: 68 }
          : isBluish
            ? { r: 74, g: 122, b: 174 }
            : {
                r: Math.min(206, Math.max(122, rawRoof.r + 12)),
                g: Math.min(182, Math.max(96, rawRoof.g)),
                b: Math.min(156, Math.max(66, rawRoof.b - 6)),
              };

        const bId = this.buildings.length;
        this.buildings.push({
          id: bId,
          minX,
          maxX,
          minZ,
          maxZ,
          roofColor,
          roofDark: scaleRgb(roofColor, 0.72),
          wallColor: isBluish ? { r: 212, g: 220, b: 228 } : { r: 238, g: 226, b: 198 },
          trimColor: isBluish ? { r: 92, g: 108, b: 124 } : { r: 132, g: 98, b: 66 },
          hasDoor,
          doorX,
          doorZ,
          doorSide: 'south',
        });

        for (const c of cluster) {
          this.semantics[c.z * w + c.x].buildingId = bId;
        }
      }
    }
  }

  private toCam(p: Vec3): CamPoint {
    const dx = p.x - this.camX;
    const dz = p.z - this.camZ;
    return {
      cx: dx * this.rightX + dz * this.rightZ,
      cy: p.y - EYE_HEIGHT,
      cz: dx * this.dirX + dz * this.dirZ,
      u: 0,
      v: 0,
    };
  }

  private applyFogDither(rgba: number, depth: number, sx: number, sy: number): number {
    const atmo = this.currentAtmo;
    const t = Math.min(1, Math.max(0, (depth - atmo.fogStart) / atmo.fogRange));
    if (t <= 0.02) return rgba;
    // Ordered Bayer dither creates super crisp GBA atmosphere without muddy gradients
    const dither = (BAYER_4X4[(sy & 3) * 4 + (sx & 3)] / 16 - 0.5) * 0.09;
    const k = Math.min(1, Math.max(0, t + dither));
    const r = rgba & 0xff;
    const g = (rgba >> 8) & 0xff;
    const b = (rgba >> 16) & 0xff;
    return quantizeRgb5(
      Math.round(r + (atmo.fog.r - r) * k),
      Math.round(g + (atmo.fog.g - g) * k),
      Math.round(b + (atmo.fog.b - b) * k),
    );
  }

  private clipPolyNear(pts: CamPoint[]): CamPoint[] {
    const out: CamPoint[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = a.cz >= NEAR_CLIP;
      const bIn = b.cz >= NEAR_CLIP;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (NEAR_CLIP - a.cz) / (b.cz - a.cz);
        out.push({
          cx: a.cx + (b.cx - a.cx) * t,
          cy: a.cy + (b.cy - a.cy) * t,
          cz: NEAR_CLIP,
          u: a.u + (b.u - a.u) * t,
          v: a.v + (b.v - a.v) * t,
        });
      }
    }
    return out;
  }

  private drawTri(
    a: { sx: number; sy: number; invZ: number; uOverZ: number; vOverZ: number },
    b: { sx: number; sy: number; invZ: number; uOverZ: number; vOverZ: number },
    c: { sx: number; sy: number; invZ: number; uOverZ: number; vOverZ: number },
    texFn: (u: number, v: number, z: number, sx: number, sy: number) => number,
    shade: number,
  ): void {
    const area = (b.sx - a.sx) * (c.sy - a.sy) - (b.sy - a.sy) * (c.sx - a.sx);
    if (Math.abs(area) < 0.001) return;
    const invArea = 1 / area;

    const minX = Math.max(0, Math.floor(Math.min(a.sx, b.sx, c.sx)));
    const maxX = Math.min(GBA_WIDTH - 1, Math.ceil(Math.max(a.sx, b.sx, c.sx)));
    const minY = Math.max(0, Math.floor(Math.min(a.sy, b.sy, c.sy)));
    const maxY = Math.min(GBA_HEIGHT - 1, Math.ceil(Math.max(a.sy, b.sy, c.sy)));
    if (minX > maxX || minY > maxY) return;

    const { pixels, zBuf } = this;
    const sign = area > 0 ? 1 : -1;

    for (let py = minY; py <= maxY; py++) {
      const fy = py + 0.5;
      const rowOff = py * GBA_WIDTH;
      for (let px = minX; px <= maxX; px++) {
        const fx = px + 0.5;
        const w0 = ((b.sx - fx) * (c.sy - fy) - (b.sy - fy) * (c.sx - fx)) * sign;
        if (w0 < -0.001) continue;
        const w1 = ((c.sx - fx) * (a.sy - fy) - (c.sy - fy) * (a.sx - fx)) * sign;
        if (w1 < -0.001) continue;
        const w2 = ((a.sx - fx) * (b.sy - fy) - (a.sy - fy) * (b.sx - fx)) * sign;
        if (w2 < -0.001) continue;

        const b0 = (w0 * sign) * invArea;
        const b1 = (w1 * sign) * invArea;
        const b2 = (w2 * sign) * invArea;

        const invZ = b0 * a.invZ + b1 * b.invZ + b2 * c.invZ;
        if (invZ <= 0.001) continue;
        const z = 1 / invZ;
        if (z > MAX_RENDER_DIST) continue;

        const pIdx = rowOff + px;
        if (z >= zBuf[pIdx]) continue;

        const u = (b0 * a.uOverZ + b1 * b.uOverZ + b2 * c.uOverZ) * z;
        const v = (b0 * a.vOverZ + b1 * b.vOverZ + b2 * c.vOverZ) * z;
        const raw = texFn(u, v, z, px, py);
        if ((raw >>> 24) < 128) continue;

        const r = Math.min(255, ((raw & 0xff) * shade) | 0);
        const g = Math.min(255, (((raw >> 8) & 0xff) * shade) | 0);
        const bl = Math.min(255, (((raw >> 16) & 0xff) * shade) | 0);
        zBuf[pIdx] = z;
        pixels[pIdx] = this.applyFogDither(packRgba(r, g, bl, 255), z, px, py);
      }
    }
  }

  private drawQuad3D(
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    texFn: (u: number, v: number, z: number, sx: number, sy: number) => number,
    shade = 1.0,
    uMax = 1,
    vMax = 1,
  ): void {
    const raw: CamPoint[] = [
      { ...this.toCam(p0), u: 0, v: 0 },
      { ...this.toCam(p1), u: uMax, v: 0 },
      { ...this.toCam(p2), u: uMax, v: vMax },
      { ...this.toCam(p3), u: 0, v: vMax },
    ];
    if (raw.every((p) => p.cz < NEAR_CLIP)) return;
    if (raw.every((p) => p.cz > MAX_RENDER_DIST + 1.5)) return;

    const clipped = this.clipPolyNear(raw);
    if (clipped.length < 3) return;

    const proj = clipped.map((p) => {
      const invZ = 1 / p.cz;
      return {
        sx: GBA_WIDTH * 0.5 + p.cx * FOCAL_X * invZ,
        sy: this.horizonY - p.cy * FOCAL_Y * invZ,
        invZ,
        uOverZ: p.u * invZ,
        vOverZ: p.v * invZ,
      };
    });

    // Quick screen-bounds reject
    let sMinX = 9999;
    let sMaxX = -9999;
    for (const p of proj) {
      if (p.sx < sMinX) sMinX = p.sx;
      if (p.sx > sMaxX) sMaxX = p.sx;
    }
    if (sMaxX < 0 || sMinX >= GBA_WIDTH) return;

    for (let i = 1; i + 1 < proj.length; i++) {
      this.drawTri(proj[0], proj[i], proj[i + 1], texFn, shade);
    }
  }

  private drawTri3D(
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    texFn: (u: number, v: number, z: number, sx: number, sy: number) => number,
    shade = 1.0,
  ): void {
    const raw: CamPoint[] = [
      { ...this.toCam(p0), u: 0, v: 1 },
      { ...this.toCam(p1), u: 1, v: 1 },
      { ...this.toCam(p2), u: 0.5, v: 0 },
    ];
    if (raw.every((p) => p.cz < NEAR_CLIP)) return;
    const clipped = this.clipPolyNear(raw);
    if (clipped.length < 3) return;
    const proj = clipped.map((p) => {
      const invZ = 1 / p.cz;
      return {
        sx: GBA_WIDTH * 0.5 + p.cx * FOCAL_X * invZ,
        sy: this.horizonY - p.cy * FOCAL_Y * invZ,
        invZ,
        uOverZ: p.u * invZ,
        vOverZ: p.v * invZ,
      };
    });
    for (let i = 1; i + 1 < proj.length; i++) {
      this.drawTri(proj[0], proj[i], proj[i + 1], texFn, shade);
    }
  }

  private drawGroundShadow(wx: number, wz: number, rx: number, rz: number, strength = 0.42): void {
    const dx = wx - this.camX;
    const dz = wz - this.camZ;
    const cz = dx * this.dirX + dz * this.dirZ;
    if (cz < NEAR_CLIP || cz > MAX_RENDER_DIST) return;
    const cx = dx * this.rightX + dz * this.rightZ;
    const sxC = GBA_WIDTH * 0.5 + (cx * FOCAL_X) / cz;
    const syC = this.horizonY + (EYE_HEIGHT * FOCAL_Y) / cz;
    const prx = Math.max(2, Math.floor((rx * FOCAL_X) / cz));
    const pry = Math.max(1, Math.floor((rz * FOCAL_Y * 0.42) / cz));

    const minX = Math.max(0, Math.floor(sxC - prx));
    const maxX = Math.min(GBA_WIDTH - 1, Math.ceil(sxC + prx));
    const minY = Math.max(0, Math.floor(syC - pry));
    const maxY = Math.min(GBA_HEIGHT - 1, Math.ceil(syC + pry));
    const { pixels, zBuf } = this;
    const keep = 1 - strength;

    for (let y = minY; y <= maxY; y++) {
      const ny = (y - syC) / pry;
      const row = y * GBA_WIDTH;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - sxC) / prx;
        if (nx * nx + ny * ny > 1.0) continue;
        const pIdx = row + x;
        if (zBuf[pIdx] < cz + 0.08) continue;
        const c = pixels[pIdx];
        pixels[pIdx] = packRgba(
          ((c & 0xff) * keep) | 0,
          (((c >> 8) & 0xff) * keep) | 0,
          (((c >> 16) & 0xff) * keep) | 0,
        );
      }
    }
  }

  private drawBox(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y0: number,
    y1: number,
    sideTex: (u: number, v: number, z: number, sx: number, sy: number) => number,
    topTex?: (u: number, v: number, z: number, sx: number, sy: number) => number,
  ): void {
    // Only emit faces visible from camera (backface cull!)
    if (this.camZ > z1) {
      this.drawQuad3D(
        { x: x0, y: y1, z: z1 },
        { x: x1, y: y1, z: z1 },
        { x: x1, y: y0, z: z1 },
        { x: x0, y: y0, z: z1 },
        sideTex,
        1.0,
      );
    }
    if (this.camZ < z0) {
      this.drawQuad3D(
        { x: x1, y: y1, z: z0 },
        { x: x0, y: y1, z: z0 },
        { x: x0, y: y0, z: z0 },
        { x: x1, y: y0, z: z0 },
        sideTex,
        0.92,
      );
    }
    if (this.camX < x0) {
      this.drawQuad3D(
        { x: x0, y: y1, z: z0 },
        { x: x0, y: y1, z: z1 },
        { x: x0, y: y0, z: z1 },
        { x: x0, y: y0, z: z0 },
        sideTex,
        0.84,
      );
    }
    if (this.camX > x1) {
      this.drawQuad3D(
        { x: x1, y: y1, z: z1 },
        { x: x1, y: y1, z: z0 },
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y0, z: z1 },
        sideTex,
        0.88,
      );
    }
    if (topTex && EYE_HEIGHT > y1) {
      this.drawQuad3D(
        { x: x0, y: y1, z: z0 },
        { x: x1, y: y1, z: z0 },
        { x: x1, y: y1, z: z1 },
        { x: x0, y: y1, z: z1 },
        topTex,
        1.06,
      );
    }
  }

  private drawBuilding(b: BuildingInfo): void {
    const x0 = b.minX + 0.04;
    const x1 = b.maxX + 0.96;
    const z0 = b.minZ + 0.04;
    const z1 = b.maxZ + 0.96;
    const bw = x1 - x0;
    const bd = z1 - z0;
    const wallH = 1.18;
    const peakH = Math.min(2.15, wallH + Math.min(bw, bd) * 0.28);
    const eave = 0.14;

    const wallCol = packRgb(b.wallColor);
    const wallShade = packRgb(scaleRgb(b.wallColor, 0.92));
    const foundationCol = packRgb({ r: 118, g: 112, b: 102 });
    const trimCol = packRgb(b.trimColor);
    const winGlass = packRgb({ r: 118, g: 186, b: 224 });
    const winGlint = packRgb({ r: 196, g: 236, b: 252 });
    const winFrame = packRgb({ r: 96, g: 82, b: 70 });
    const doorWood = packRgb({ r: 138, g: 92, b: 56 });
    const doorPanel = packRgb({ r: 104, g: 66, b: 38 });
    const doorKnob = packRgb({ r: 242, g: 214, b: 92 });
    const shingleA = packRgb(b.roofColor);
    const shingleB = packRgb(b.roofDark);
    const shingleHi = packRgb(mixRgb(b.roofColor, { r: 255, g: 255, b: 255 }, 0.2));

    const makeFacadeTex = (span: number, isSouth: boolean) => (u: number, v: number) => {
      // Brick/stone plinth foundation at base
      if (v > 0.86) return (Math.floor(u * span * 8) & 1) ? foundationCol : packRgb({ r: 98, g: 92, b: 84 });
      // Corner timber/stone pillars
      const wx = u * span;
      if (wx < 0.14 || wx > span - 0.14) return trimCol;
      // Top eave shadow & trim board
      if (v < 0.08) return trimCol;
      if (v < 0.14) return wallShade;

      // Windows centered on each tile span (skip door column on south face!)
      const tileX = Math.floor(wx);
      const localU = wx - tileX;
      const worldTileX = b.minX + tileX;
      const isDoorTile = isSouth && b.hasDoor && worldTileX === b.doorX;

      if (isDoorTile && v >= 0.22 && v <= 0.96) {
        if (localU > 0.12 && localU < 0.88) {
          if (localU < 0.20 || localU > 0.80 || v < 0.29) return trimCol;
          if (v > 0.56 && v < 0.64 && localU > 0.64 && localU < 0.74) return doorKnob;
          if (localU > 0.28 && localU < 0.72 && ((v > 0.35 && v < 0.55) || (v > 0.68 && v < 0.88))) {
            return doorPanel;
          }
          return doorWood;
        }
      } else if (!isDoorTile && span >= 2 && localU > 0.24 && localU < 0.76 && v > 0.28 && v < 0.62) {
        // Framed sky-reflecting Hoenn house window!
        if (localU < 0.30 || localU > 0.70 || v < 0.34 || v > 0.56) return winFrame;
        if (Math.abs(localU - 0.5) < 0.03 || Math.abs(v - 0.45) < 0.03) return winFrame;
        return localU + v < 0.82 ? winGlint : winGlass;
      }

      // Subtle warm siding clapboard lines
      return ((Math.floor(v * 20) & 1) === 0) ? wallCol : wallShade;
    };

    const roofTex = (u: number, v: number) => {
      const row = Math.floor(v * 8);
      const col = Math.floor(u * 12 + (row & 1) * 0.5);
      if (v < 0.12) return shingleHi;
      if (((v * 8) % 1) < 0.18) return shingleB;
      return ((row + col) & 1) === 0 ? shingleA : packRgb(scaleRgb(b.roofColor, 0.90));
    };

    const gableTex = () => packRgb(scaleRgb(b.wallColor, 0.88));

    // Building walls
    if (this.camZ > z1) {
      this.drawQuad3D(
        { x: x0, y: wallH, z: z1 },
        { x: x1, y: wallH, z: z1 },
        { x: x1, y: 0, z: z1 },
        { x: x0, y: 0, z: z1 },
        makeFacadeTex(bw, true),
        1.0,
      );
    }
    if (this.camZ < z0) {
      this.drawQuad3D(
        { x: x1, y: wallH, z: z0 },
        { x: x0, y: wallH, z: z0 },
        { x: x0, y: 0, z: z0 },
        { x: x1, y: 0, z: z0 },
        makeFacadeTex(bw, false),
        0.92,
      );
    }
    if (this.camX < x0) {
      this.drawQuad3D(
        { x: x0, y: wallH, z: z0 },
        { x: x0, y: wallH, z: z1 },
        { x: x0, y: 0, z: z1 },
        { x: x0, y: 0, z: z0 },
        makeFacadeTex(bd, false),
        0.84,
      );
    }
    if (this.camX > x1) {
      this.drawQuad3D(
        { x: x1, y: wallH, z: z1 },
        { x: x1, y: wallH, z: z0 },
        { x: x1, y: 0, z: z0 },
        { x: x1, y: 0, z: z1 },
        makeFacadeTex(bd, false),
        0.88,
      );
    }

    // Overhanging pitched gabled roof!
    const midZ = (z0 + z1) * 0.5;
    const rx0 = x0 - eave;
    const rx1 = x1 + eave;
    const rz0 = z0 - eave;
    const rz1 = z1 + eave;

    // South slope
    this.drawQuad3D(
      { x: rx0, y: peakH, z: midZ },
      { x: rx1, y: peakH, z: midZ },
      { x: rx1, y: wallH - 0.04, z: rz1 },
      { x: rx0, y: wallH - 0.04, z: rz1 },
      roofTex,
      1.06,
    );
    // North slope
    this.drawQuad3D(
      { x: rx1, y: peakH, z: midZ },
      { x: rx0, y: peakH, z: midZ },
      { x: rx0, y: wallH - 0.04, z: rz0 },
      { x: rx1, y: wallH - 0.04, z: rz0 },
      roofTex,
      0.90,
    );
    // East / West triangular gables
    if (this.camX < x0) {
      this.drawTri3D(
        { x: x0, y: wallH, z: z0 },
        { x: x0, y: wallH, z: z1 },
        { x: x0, y: peakH - 0.02, z: midZ },
        gableTex,
        0.84,
      );
    }
    if (this.camX > x1) {
      this.drawTri3D(
        { x: x1, y: wallH, z: z1 },
        { x: x1, y: wallH, z: z0 },
        { x: x1, y: peakH - 0.02, z: midZ },
        gableTex,
        0.88,
      );
    }
  }

  private drawTree(wx: number, wz: number, light: Rgb, mid: Rgb, dark: Rgb, variant: number): void {
    const dx = wx - this.camX;
    const dz = wz - this.camZ;
    const dist = Math.hypot(dx, dz);
    if (dist > MAX_RENDER_DIST + 0.8 || dist < 0.25) return;

    this.drawGroundShadow(wx, wz, 0.50, 0.48, 0.34);

    // Rich brown bark trunk
    const barkA = packRgb({ r: 108, g: 72, b: 42 });
    const barkB = packRgb({ r: 80, g: 52, b: 30 });
    const trunkTex = (u: number) => (u < 0.3 || u > 0.7 ? barkB : barkA);
    this.drawBox(wx - 0.14, wz - 0.14, wx + 0.14, wz + 0.14, 0, 0.54, trunkTex);

    // Layered rounded pixel-art Hoenn canopy billboard (never a stretched square cube!)
    const sway = Math.sin(this.frameCounter * 0.045 + variant) * 0.02;
    const tex = buildTreeCanopyTex(
      mixRgb(light, { r: 224, g: 248, b: 140 }, 0.25),
      mixRgb(mid, { r: 58, g: 148, b: 64 }, 0.3),
      mixRgb(dark, { r: 28, g: 78, b: 38 }, 0.35),
    );
    const canopyTex = (u: number, v: number) => {
      const tx = Math.min(15, Math.max(0, Math.floor(u * 16)));
      const ty = Math.min(15, Math.max(0, Math.floor(v * 16)));
      return tex[ty * 16 + tx];
    };

    // Camera-facing lush main crown
    const rx = this.rightX * (0.58 + (variant % 3) * 0.04);
    const rz = this.rightZ * (0.58 + (variant % 3) * 0.04);
    const hBot = 0.38;
    const hTop = 1.38 + (variant % 2) * 0.08;
    this.drawQuad3D(
      { x: wx - rx + sway, y: hTop, z: wz - rz },
      { x: wx + rx + sway, y: hTop, z: wz + rz },
      { x: wx + rx, y: hBot, z: wz + rz },
      { x: wx - rx, y: hBot, z: wz - rz },
      canopyTex,
      1.0,
    );
  }

  private drawBillboardSprite(
    wx: number,
    wz: number,
    y0: number,
    halfW: number,
    y1: number,
    texFn: (u: number, v: number) => number,
    shade = 1.0,
  ): void {
    const rx = this.rightX * halfW;
    const rz = this.rightZ * halfW;
    this.drawQuad3D(
      { x: wx - rx, y: y1, z: wz - rz },
      { x: wx + rx, y: y1, z: wz + rz },
      { x: wx + rx, y: y0, z: wz + rz },
      { x: wx - rx, y: y0, z: wz - rz },
      texFn,
      shade,
    );
  }

  private drawSmallProp(wx: number, wz: number, kind: PropKind, avgColor: Rgb): void {
    const dist = Math.hypot(wx - this.camX, wz - this.camZ);
    if (dist > MAX_RENDER_DIST || dist < 0.2) return;

    if (kind === 'mailbox') {
      this.drawGroundShadow(wx, wz, 0.22, 0.22, 0.35);
      const post = () => packRgb({ r: 108, g: 112, b: 120 });
      this.drawBox(wx - 0.04, wz - 0.04, wx + 0.04, wz + 0.04, 0, 0.36, post);
      const boxTex = (u: number, v: number) => {
        if (v < 0.14 || v > 0.86 || u < 0.10 || u > 0.90) return packRgb({ r: 120, g: 132, b: 152 });
        if (v > 0.42 && v < 0.62 && u > 0.22 && u < 0.78) return packRgb({ r: 212, g: 72, b: 64 });
        return packRgb({ r: 224, g: 230, b: 238 });
      };
      this.drawBox(
        wx - 0.16,
        wz - 0.14,
        wx + 0.16,
        wz + 0.14,
        0.36,
        0.60,
        boxTex,
        () => packRgb({ r: 162, g: 178, b: 204 }),
      );
      return;
    }

    if (kind === 'sign') {
      this.drawGroundShadow(wx, wz, 0.26, 0.22, 0.35);
      this.drawBox(wx - 0.05, wz - 0.05, wx + 0.05, wz + 0.05, 0, 0.32, () =>
        packRgb({ r: 120, g: 82, b: 48 }),
      );
      const board = (u: number, v: number) => {
        if (u < 0.08 || u > 0.92 || v < 0.10 || v > 0.90) return packRgb({ r: 102, g: 68, b: 36 });
        if (v > 0.28 && v < 0.38 && u > 0.18 && u < 0.82) return packRgb({ r: 62, g: 44, b: 28 });
        if (v > 0.52 && v < 0.62 && u > 0.18 && u < 0.68) return packRgb({ r: 62, g: 44, b: 28 });
        return packRgb({ r: 212, g: 178, b: 122 });
      };
      this.drawBox(
        wx - 0.24,
        wz - 0.07,
        wx + 0.24,
        wz + 0.07,
        0.32,
        0.64,
        board,
        () => packRgb({ r: 156, g: 112, b: 64 }),
      );
      return;
    }

    if (kind === 'rock') {
      this.drawGroundShadow(wx, wz, 0.34, 0.34, 0.36);
      const rockTex = (u: number, v: number) =>
        v < 0.28 ? packRgb({ r: 158, g: 156, b: 150 }) : u < 0.4 ? packRgb({ r: 116, g: 112, b: 106 }) : packRgb({ r: 138, g: 134, b: 126 });
      this.drawBox(wx - 0.30, wz - 0.28, wx + 0.30, wz + 0.28, 0, 0.46, rockTex, () =>
        packRgb({ r: 174, g: 172, b: 164 }),
      );
      return;
    }

    if (kind === 'truck') {
      this.drawGroundShadow(wx, wz, 0.50, 0.48, 0.40);
      this.drawBox(
        wx - 0.46,
        wz - 0.44,
        wx + 0.46,
        wz + 0.44,
        0.10,
        0.92,
        (u, v) =>
          v < 0.28
            ? packRgb({ r: 82, g: 98, b: 196 })
            : u > 0.2 && u < 0.8 && v > 0.4 && v < 0.8
              ? packRgb({ r: 170, g: 178, b: 196 })
              : packRgb({ r: 196, g: 202, b: 214 }),
        () => packRgb({ r: 92, g: 110, b: 208 }),
      );
      return;
    }

    if (kind === 'grass') {
      const grassTex = (u: number, v: number) => {
        const blade = Math.floor(u * 12);
        const h = ((hash2d(blade, Math.floor(wx * 3 + wz * 5)) % 45) + 45) / 100;
        if (v < 1 - h) return 0;
        if ((Math.floor(u * 24) & 1) === 0 && v < 0.72) return 0;
        return v < 1 - h + 0.16
          ? packRgb({ r: 112, g: 212, b: 84 })
          : packRgb({ r: 38, g: 122, b: 48 });
      };
      this.drawBillboardSprite(wx, wz, 0, 0.48, 0.34, grassTex, 1.0);
      return;
    }

    if (kind === 'ledge') {
      this.drawBox(
        wx - 0.50,
        wz - 0.48,
        wx + 0.50,
        wz + 0.48,
        0,
        0.34,
        (_u, v) =>
          v < 0.24
            ? packRgb({ r: 96, g: 172, b: 78 })
            : packRgb({ r: 158, g: 122, b: 78 }),
        () => packRgb({ r: 114, g: 196, b: 92 }),
      );
      return;
    }

    // Indoor furniture props!
    if (kind === 'counter') {
      this.drawBox(
        wx - 0.48,
        wz - 0.46,
        wx + 0.48,
        wz + 0.46,
        0,
        0.48,
        (_u, v) =>
          v < 0.18
            ? packRgb({ r: 198, g: 162, b: 118 })
            : v > 0.85
              ? packRgb({ r: 92, g: 64, b: 40 })
              : packRgb({ r: 146, g: 102, b: 64 }),
        () => packRgb({ r: 222, g: 190, b: 142 }),
      );
      return;
    }

    if (kind === 'bookshelf') {
      const shelfTex = (u: number, v: number) => {
        if (u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92) return packRgb({ r: 118, g: 82, b: 48 });
        const row = Math.floor(v * 3.5);
        const lv = (v * 3.5) % 1;
        if (lv > 0.78) return packRgb({ r: 104, g: 70, b: 38 });
        const bi = Math.floor(u * 8);
        const bookPalette = [
          packRgb({ r: 198, g: 68, b: 68 }),
          packRgb({ r: 68, g: 128, b: 204 }),
          packRgb({ r: 72, g: 168, b: 92 }),
          packRgb({ r: 218, g: 184, b: 74 }),
          packRgb({ r: 152, g: 98, b: 182 }),
        ];
        return bookPalette[(bi * 3 + row * 2) % bookPalette.length];
      };
      this.drawBox(wx - 0.48, wz - 0.36, wx + 0.48, wz + 0.36, 0, 0.98, shelfTex, () =>
        packRgb({ r: 132, g: 92, b: 56 }),
      );
      return;
    }

    if (kind === 'pc') {
      this.drawBox(wx - 0.40, wz - 0.34, wx + 0.40, wz + 0.34, 0, 0.46, () =>
        packRgb({ r: 168, g: 148, b: 118 }),
      );
      const monTex = (u: number, v: number) =>
        u > 0.14 && u < 0.86 && v > 0.14 && v < 0.78
          ? packRgb({ r: 88, g: 198, b: 242 })
          : packRgb({ r: 224, g: 226, b: 232 });
      this.drawBox(wx - 0.24, wz - 0.22, wx + 0.24, wz + 0.18, 0.46, 0.88, monTex, () =>
        packRgb({ r: 204, g: 208, b: 216 }),
      );
      return;
    }

    if (kind === 'tv') {
      this.drawBox(wx - 0.40, wz - 0.28, wx + 0.40, wz + 0.28, 0, 0.38, () =>
        packRgb({ r: 132, g: 98, b: 64 }),
      );
      const tvTex = (u: number, v: number) =>
        u > 0.12 && u < 0.88 && v > 0.14 && v < 0.80
          ? packRgb({ r: 58, g: 112, b: 168 })
          : packRgb({ r: 62, g: 64, b: 72 });
      this.drawBox(wx - 0.30, wz - 0.20, wx + 0.30, wz + 0.20, 0.38, 0.78, tvTex);
      return;
    }

    if (kind === 'vase' || kind === 'trash') {
      this.drawGroundShadow(wx, wz, 0.24, 0.24, 0.35);
      this.drawBox(
        wx - 0.18,
        wz - 0.18,
        wx + 0.18,
        wz + 0.18,
        0,
        0.48,
        () => packRgb(avgColor),
      );
    }
  }

  private drawIndoorWall(x: number, z: number, sem: TileSemantic, atmo: Atmosphere): void {
    const base = atmo.isCave ? sem.avgColor : mixRgb(atmo.wallFallback, sem.avgColor, 0.32);
    const plaster = packRgb(base);
    const stripe = packRgb(scaleRgb(base, 0.92));
    const baseboard = packRgb(atmo.isCave ? scaleRgb(base, 0.65) : { r: 122, g: 92, b: 62 });
    const crown = packRgb(atmo.isCave ? scaleRgb(base, 0.72) : { r: 232, g: 224, b: 204 });

    const wallTex = (u: number, v: number) => {
      if (atmo.isCave) {
        const rock = hash2d(Math.floor(u * 8) + x * 5, Math.floor(v * 8) + z * 7) % 3;
        return rock === 0 ? baseboard : rock === 1 ? stripe : plaster;
      }
      if (v > 0.86) return baseboard;
      if (v < 0.08) return crown;
      return (Math.floor(v * 12) & 1) === 0 ? plaster : stripe;
    };

    this.drawBox(x, z, x + 1, z + 1, 0, atmo.isCave ? 1.15 : 1.04, wallTex);
  }

  render(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    ctx: CanvasRenderingContext2D,
  ): boolean {
    if (!this.isInOverworld(exports, views)) return false;
    if (this.isPaletteFading(exports, views)) return false;

    this.frameCounter++;
    this.cachedFlag.fill(0);
    this.refreshPalettes(views);

    const { u8, u16 } = views;
    const saveBlock1 = readU32(u16, globalAddr(exports.gSaveBlock1Ptr));
    const playerX = readS16(u16, saveBlock1);
    const playerY = readS16(u16, saveBlock1 + 2);
    const mapGroup = u8[saveBlock1 + 4];
    const mapNum = u8[saveBlock1 + 5];
    const mapKey = (mapGroup << 8) | mapNum;

    const mapHeaderAddr = globalAddr(exports.gMapHeader);
    const mapLayoutPtr = readU32(u16, mapHeaderAddr);
    const weather = u8[mapHeaderAddr + 0x16];
    const mapType = u8[mapHeaderAddr + 0x17];
    const primaryTileset = readU32(u16, mapLayoutPtr + 0x10);
    const secondaryTileset = readU32(u16, mapLayoutPtr + 0x14);
    const primaryMetatiles = primaryTileset ? readU32(u16, primaryTileset + 0x0c) : 0;
    const primaryAttrs = primaryTileset ? readU32(u16, primaryTileset + 0x10) : 0;
    const secondaryMetatiles = secondaryTileset ? readU32(u16, secondaryTileset + 0x0c) : 0;
    const secondaryAttrs = secondaryTileset ? readU32(u16, secondaryTileset + 0x10) : 0;

    const layoutAddr = globalAddr(exports.gBackupMapLayout);
    const mapWidth = readS16(u16, layoutAddr);
    const mapHeight = readS16(u16, layoutAddr + 4);
    const mapPtr = readU32(u16, layoutAddr + 8);

    const playerAvatarAddr = globalAddr(exports.gPlayerAvatar);
    const runningState = u8[playerAvatarAddr + 2];
    const playerObjId = u8[playerAvatarAddr + 5];
    const playerObjAddr = globalAddr(exports.gObjectEvents) + playerObjId * OBJECT_EVENT_SIZE;
    const rawGx = readS16(u16, playerObjAddr + 0x10);
    const rawGy = readS16(u16, playerObjAddr + 0x12);
    const playerGx = rawGx >= 0 && rawGx < mapWidth ? rawGx : playerX + MAP_OFFSET;
    const playerGy = rawGy >= 0 && rawGy < mapHeight ? rawGy : playerY + MAP_OFFSET;
    const avatarFacing = (u8[playerObjAddr + 0x18] & 0x0f) as CardinalDir;
    const targetFacing: CardinalDir =
      avatarFacing >= 1 && avatarFacing <= 4 ? avatarFacing : this.facing;

    const targetX = playerGx + 0.5;
    const targetZ = playerGy + 0.5;

    if (
      !this.initialized ||
      mapKey !== this.lastMapKey ||
      Math.hypot(targetX - this.camX, targetZ - this.camZ) > 2.6
    ) {
      this.camX = targetX;
      this.camZ = targetZ;
      this.facing = targetFacing;
      this.camYaw = dirToYaw(targetFacing);
      this.npcSmooth.clear();
      this.lastMapKey = mapKey;
      this.initialized = true;
    } else {
      this.camX += (targetX - this.camX) * 0.34;
      this.camZ += (targetZ - this.camZ) * 0.34;
      if (this.turnGraceFrames > 0) {
        if (targetFacing === this.facing) this.turnGraceFrames = 0;
        else this.turnGraceFrames--;
      } else {
        this.facing = targetFacing;
      }
      this.camYaw += normalizeAngleDiff(dirToYaw(this.facing), this.camYaw) * 0.34;
    }

    const isMoving =
      runningState === 2 || Math.hypot(targetX - this.camX, targetZ - this.camZ) > 0.08;
    this.bobPhase = isMoving ? this.bobPhase + 0.28 : this.bobPhase * 0.85;
    this.horizonY = Math.round(HORIZON_BASE + (isMoving ? Math.sin(this.bobPhase) * 1.2 : 0));

    this.dirX = Math.cos(this.camYaw);
    this.dirZ = Math.sin(this.camYaw);
    this.rightX = -this.dirZ;
    this.rightZ = this.dirX;

    const atmo = getAtmosphere(mapType, weather);
    this.currentAtmo = atmo;

    // 1. Analyze connected map geometry semantically (buildings, roofs, doors, trees, mailboxes, signs, props!)
    this.analyzeMap(
      views,
      mapKey,
      mapPtr,
      mapWidth,
      mapHeight,
      primaryMetatiles,
      primaryAttrs,
      secondaryMetatiles,
      secondaryAttrs,
      atmo,
    );

    // 2. Clear pixel depth buffer + draw atmospheric sky/clouds/distant Hoenn hills (or indoor ceiling)
    this.zBuf.fill(MAX_RENDER_DIST + 1);
    this.renderSkyAndHorizon(atmo);

    // 3. Perspective-correct Mode-7 Floor (substituting clean turf/floor under trees/buildings/props!)
    this.renderFloor(views, primaryMetatiles, secondaryMetatiles, atmo);

    // 4. Cohesive 3D Buildings (pitched roofs, gables, windows, trim, recessed doors!)
    for (const b of this.buildings) {
      const cx = (b.minX + b.maxX) * 0.5 + 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5 + 0.5;
      if (Math.hypot(cx - this.camX, cz - this.camZ) > MAX_RENDER_DIST + 5) continue;
      this.drawBuilding(b);
    }

    // 5. Real Trees, Props, Mailboxes, Signs, Tall Grass, Ledges, Indoor Walls & Furniture
    const rad = Math.ceil(MAX_RENDER_DIST);
    const minGx = Math.max(0, Math.floor(this.camX) - rad);
    const maxGx = Math.min(this.semanticsW - 1, Math.floor(this.camX) + rad);
    const minGz = Math.max(0, Math.floor(this.camZ) - rad);
    const maxGz = Math.min(this.semanticsH - 1, Math.floor(this.camZ) + rad);

    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const sem = this.semantics[gz * this.semanticsW + gx];
        if (!sem || sem.kind === 'none' || sem.buildingId >= 0) continue;
        const wx = gx + 0.5;
        const wz = gz + 0.5;
        const dist = Math.hypot(wx - this.camX, wz - this.camZ);
        if (dist > MAX_RENDER_DIST + 0.8) continue;

        if (sem.kind === 'tree') {
          this.drawTree(wx, wz, sem.lightColor, sem.avgColor, sem.darkColor, gx * 3 + gz * 7);
        } else if (sem.kind === 'indoorWall') {
          this.drawIndoorWall(gx, gz, sem, atmo);
        } else {
          this.drawSmallProp(wx, wz, sem.kind, sem.avgColor);
        }
      }
    }

    // 6. Live Emerald NPCs / Prof. Birch / Mom / Rival / Item Balls with ground contact shadows!
    const activeNpcs = this.renderObjectEvents(exports, views, playerObjId);

    // 7. Check whether BG0 covers top-right corner (e.g., START menu) before drawing corner minimap
    const bg0TopRightUsed = this.isBg0TopRightOccupied(views);
    if (!bg0TopRightUsed) {
      this.renderMinimap(activeNpcs);
    }

    // 8. Composite Authentic GBA BG0 UI Layer (Dialogue boxes, START menu, YES/NO, Map Name Popup)
    this.compositeBg0UiOverlay(views);

    ctx.putImageData(this.imageData, 0, 0);
    return true;
  }

  private renderSkyAndHorizon(atmo: Atmosphere): void {
    const { pixels } = this;
    const h = Math.max(0, Math.min(GBA_HEIGHT, this.horizonY));

    for (let y = 0; y < h; y++) {
      const t = h > 1 ? y / (h - 1) : 1;
      const col =
        t < 0.55
          ? mixRgb(atmo.skyTop, atmo.skyMid, t / 0.55)
          : mixRgb(atmo.skyMid, atmo.skyBot, (t - 0.55) / 0.45);
      const rowOff = y * GBA_WIDTH;

      if (!atmo.isOutdoor) {
        const beam = !atmo.isCave && (y & 15) === 0 ? 0.94 : 1.0;
        pixels.fill(packRgb(scaleRgb(col, beam)), rowOff, rowOff + GBA_WIDTH);
        continue;
      }

      const yawPx = Math.floor((this.camYaw * GBA_WIDTH) / (Math.PI * 0.5));
      for (let x = 0; x < GBA_WIDTH; x++) {
        let pxCol = packRgb(col);

        // Soft glowing Hoenn sun disc toward NE sky
        const sunX = (190 - yawPx) % 480;
        const wrapDx = Math.min(Math.abs(x - sunX), Math.abs(x - (sunX + 480)), Math.abs(x - (sunX - 480)));
        const sd = Math.hypot(wrapDx, y - 22);
        if (sd < 8) {
          pxCol = packRgb({ r: 255, g: 250, b: 214 });
        } else if (sd < 15) {
          pxCol = packRgb(mixRgb(col, { r: 255, g: 244, b: 196 }, 0.35 * (1 - (sd - 8) / 7)));
        }

        // Fluffy rounded multi-puff pixel clouds (not diamonds!)
        if (y >= 10 && y <= 52) {
          const cx = ((x + yawPx + (this.frameCounter >> 4)) & 255);
          const puff1 = Math.hypot((cx - 48) * 0.72, y - 25) < 11 || Math.hypot((cx - 60) * 0.72, y - 23) < 13 || Math.hypot((cx - 72) * 0.78, y - 26) < 10;
          const puff2 = Math.hypot((cx - 178) * 0.75, y - 34) < 10 || Math.hypot((cx - 191) * 0.70, y - 31) < 12 || Math.hypot((cx - 203) * 0.80, y - 35) < 9;
          if ((puff1 && y <= 31) || (puff2 && y <= 39)) {
            const underside = (puff1 && y >= 28) || (puff2 && y >= 36);
            pxCol = underside
              ? packRgb(mixRgb(col, { r: 214, g: 232, b: 248 }, 0.78))
              : packRgb({ r: 250, g: 252, b: 255 });
          }
        }

        // Two-layer parallax Hoenn mountain & distant pine silhouettes!
        const shiftFar = (x + (yawPx >> 1)) & 511;
        const farH = Math.floor(
          11 + Math.sin(shiftFar * 0.024) * 5 + Math.cos(shiftFar * 0.061) * 3,
        );
        const shiftNear = (x + yawPx) & 255;
        const nearH = Math.floor(
          6 + Math.sin(shiftNear * 0.05) * 2.5 + ((shiftNear * 3) & 3) * 0.45,
        );
        if (y >= h - nearH) {
          pxCol = packRgb(atmo.hillNear);
        } else if (y >= h - farH) {
          pxCol = packRgb(atmo.hillFar);
        }

        pixels[rowOff + x] = pxCol;
      }
    }
  }

  private renderFloor(
    views: WasmMemoryViews,
    primaryMetatiles: number,
    secondaryMetatiles: number,
    atmo: Atmosphere,
  ): void {
    const planeX = this.rightX * TAN_HALF_FOV_X;
    const planeZ = this.rightZ * TAN_HALF_FOV_X;
    const rayDirX0 = this.dirX - planeX;
    const rayDirZ0 = this.dirZ - planeZ;
    const rayDirX1 = this.dirX + planeX;
    const rayDirZ1 = this.dirZ + planeZ;
    const posZ = EYE_HEIGHT * FOCAL_Y;
    const { pixels, floorTexCache, semantics, semanticsW, semanticsH } = this;

    const startY = Math.max(0, this.horizonY);
    for (let y = startY; y < GBA_HEIGHT; y++) {
      const p = y - this.horizonY;
      const rowOff = y * GBA_WIDTH;
      if (p <= 0) {
        pixels.fill(packRgb(atmo.fog), rowOff, rowOff + GBA_WIDTH);
        continue;
      }

      const rowDist = posZ / p;
      const stepX = (rowDist * (rayDirX1 - rayDirX0)) / GBA_WIDTH;
      const stepZ = (rowDist * (rayDirZ1 - rayDirZ0)) / GBA_WIDTH;
      let fx = this.camX + rowDist * rayDirX0;
      let fz = this.camZ + rowDist * rayDirZ0;

      for (let x = 0; x < GBA_WIDTH; x++) {
        const gx = Math.floor(fx);
        const gz = Math.floor(fz);
        if (
          gx < 0 ||
          gz < 0 ||
          gx >= semanticsW ||
          gz >= semanticsH ||
          rowDist > MAX_RENDER_DIST
        ) {
          pixels[rowOff + x] = packRgb(atmo.fog);
        } else {
          const sem = semantics[gz * semanticsW + gx];
          const mt = sem.floorMetatileId;
          this.decodeFloorMetatile(
            views,
            mt,
            primaryMetatiles,
            secondaryMetatiles,
            atmo.floorFallback,
          );
          const wave = sem.isWater
            ? Math.round(Math.sin(this.frameCounter * 0.09 + y * 0.48) * 1.2)
            : 0;
          const tx = (Math.floor((fx - gx) * 16) + wave) & 15;
          const ty = Math.floor((fz - gz) * 16) & 15;
          const raw = floorTexCache[mt * 256 + ty * 16 + tx] || atmo.floorFallback;
          pixels[rowOff + x] = this.applyFogDither(raw, rowDist, x, y);
        }
        fx += stepX;
        fz += stepZ;
      }
    }
  }

  private renderObjectEvents(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    playerObjId: number,
  ): Array<{ x: number; z: number }> {
    const activeNpcs: Array<{ x: number; z: number }> = [];
    const spritesBase = globalAddr(exports.gSprites);
    if (!spritesBase) return activeNpcs;

    const { u8, u16 } = views;
    const objBase = globalAddr(exports.gObjectEvents);
    const items: OamRenderItem[] = [];
    const seenIds = new Set<number>();

    for (let i = 0; i < OBJECT_EVENTS_COUNT; i++) {
      if (i === playerObjId) continue;
      const addr = objBase + i * OBJECT_EVENT_SIZE;
      if ((u8[addr] & 0x01) === 0 || (u8[addr + 1] & 0x20) !== 0) continue;

      const spriteId = u8[addr + 4];
      if (spriteId >= MAX_SPRITES) continue;

      const gx = readS16(u16, addr + 0x10);
      const gz = readS16(u16, addr + 0x12);
      const targetX = gx + 0.5;
      const targetZ = gz + 0.5;

      seenIds.add(i);
      let prev = this.npcSmooth.get(i);
      if (!prev || Math.hypot(targetX - prev.x, targetZ - prev.z) > 2.5) {
        prev = { x: targetX, z: targetZ };
        this.npcSmooth.set(i, prev);
      } else {
        prev.x += (targetX - prev.x) * 0.35;
        prev.z += (targetZ - prev.z) * 0.35;
      }
      activeNpcs.push({ x: prev.x, z: prev.z });

      const spAddr = spritesBase + spriteId * SPRITE_SIZE;
      if ((u8[spAddr + 0x3e] & 0x01) === 0 || (u8[spAddr + 0x3e] & 0x04) !== 0) continue;

      const attr0 = u16[spAddr >>> 1];
      const attr1 = u16[(spAddr + 2) >>> 1];
      const attr2 = u16[(spAddr + 4) >>> 1];
      const shape = (attr0 >> 14) & 3;
      const size = (attr1 >> 14) & 3;
      if (shape >= 3) continue;
      const [w, h] = OAM_SIZE_TABLE[shape][size];
      const affineMode = (attr0 >> 8) & 3;

      items.push({
        wx: prev.x,
        wz: prev.z,
        width: w,
        height: h,
        tileNum: attr2 & 0x3ff,
        paletteNum: (attr2 >> 12) & 0xf,
        hFlip: affineMode === 0 && (attr1 & 0x1000) !== 0,
        vFlip: affineMode === 0 && (attr1 & 0x2000) !== 0,
      });
    }

    for (const item of items) {
      const worldH = item.height >= 24 ? 0.72 : 0.42;
      const halfW = (worldH * (item.width / item.height)) * 0.5;
      const tilesWide = item.width >> 3;

      this.drawGroundShadow(item.wx, item.wz, Math.max(0.18, halfW * 0.9), Math.max(0.16, halfW * 0.75), 0.38);
      this.drawBillboardSprite(
        item.wx,
        item.wz,
        0,
        halfW,
        worldH,
        (u, v) => {
          const sx = Math.min(item.width - 1, Math.max(0, Math.floor((item.hFlip ? 1 - u : u) * item.width)));
          const sy = Math.min(item.height - 1, Math.max(0, Math.floor((item.vFlip ? 1 - v : v) * item.height)));
          const tileIdx = item.tileNum + (sy >> 3) * tilesWide + (sx >> 3);
          const ci = decode4bppTilePixel(u8, VRAM_OBJ_BASE, tileIdx, sx & 7, sy & 7);
          if (ci === 0) return 0;
          return this.objPalette[item.paletteNum * 16 + ci];
        },
        1.0,
      );
    }

    for (const id of Array.from(this.npcSmooth.keys())) {
      if (!seenIds.has(id)) this.npcSmooth.delete(id);
    }
    return activeNpcs;
  }

  private isBg0TopRightOccupied(views: WasmMemoryViews): boolean {
    const dispcnt = views.u16[REG_DISPCNT >>> 1];
    if ((dispcnt & 0x0100) === 0) return false;
    for (let row = 0; row < 12; row++) {
      const off = (VRAM_BG0_MAP_BASE >>> 1) + row * 32;
      for (let col = 20; col < 30; col++) {
        if ((views.u16[off + col] & 0x3ff) !== 0) return true;
      }
    }
    return false;
  }

  private renderMinimap(activeNpcs: Array<{ x: number; z: number }>): void {
    const radius = 6;
    const scale = 2;
    const size = (radius * 2 + 1) * scale;
    const ox = GBA_WIDTH - size - 6;
    const oy = 6;
    const { pixels, semantics, semanticsW, semanticsH } = this;

    const frameCol = packRgba(20, 30, 26);
    const borderCol = packRgba(124, 194, 146);
    for (let y = oy - 1; y <= oy + size; y++) {
      for (let x = ox - 1; x <= ox + size; x++) {
        pixels[y * GBA_WIDTH + x] =
          x === ox - 1 || x === ox + size || y === oy - 1 || y === oy + size
            ? borderCol
            : frameCol;
      }
    }

    const baseX = Math.floor(this.camX);
    const baseZ = Math.floor(this.camZ);

    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const gx = baseX + dx;
        const gz = baseZ + dz;
        let col = packRgba(134, 186, 126);
        if (gx < 0 || gz < 0 || gx >= semanticsW || gz >= semanticsH) {
          col = packRgba(34, 52, 42);
        } else {
          const sem = semantics[gz * semanticsW + gx];
          if (sem.isWarp) col = packRgba(248, 214, 72);
          else if (sem.isWater) col = packRgba(64, 144, 224);
          else if (sem.kind === 'grass') col = packRgba(52, 136, 62);
          else if (sem.kind === 'tree') col = packRgba(40, 82, 46);
          else if (sem.buildingId >= 0) col = packRgba(120, 96, 82);
          else if (sem.kind !== 'none') col = packRgba(92, 96, 88);
        }
        const px = ox + (dx + radius) * scale;
        const py = oy + (dz + radius) * scale;
        pixels[py * GBA_WIDTH + px] = col;
        pixels[py * GBA_WIDTH + px + 1] = col;
        pixels[(py + 1) * GBA_WIDTH + px] = col;
        pixels[(py + 1) * GBA_WIDTH + px + 1] = col;
      }
    }

    for (const pos of activeNpcs) {
      const dx = Math.floor(pos.x) - baseX;
      const dz = Math.floor(pos.z) - baseZ;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius) continue;
      const px = ox + (dx + radius) * scale;
      const py = oy + (dz + radius) * scale;
      const npcCol = packRgba(248, 86, 78);
      pixels[py * GBA_WIDTH + px] = npcCol;
      pixels[py * GBA_WIDTH + px + 1] = npcCol;
      pixels[(py + 1) * GBA_WIDTH + px] = npcCol;
      pixels[(py + 1) * GBA_WIDTH + px + 1] = npcCol;
    }

    const pcx = ox + radius * scale;
    const pcy = oy + radius * scale;
    const pCol = packRgba(255, 255, 255);
    pixels[pcy * GBA_WIDTH + pcx] = pCol;
    pixels[pcy * GBA_WIDTH + pcx + 1] = pCol;
    pixels[(pcy + 1) * GBA_WIDTH + pcx] = pCol;
    pixels[(pcy + 1) * GBA_WIDTH + pcx + 1] = pCol;
    const fv = dirToVector(this.facing);
    const fx = pcx + fv.dx * 2;
    const fy = pcy + fv.dy * 2;
    if (fx >= ox && fx < ox + size && fy >= oy && fy < oy + size) {
      const nCol = packRgba(80, 255, 168);
      pixels[fy * GBA_WIDTH + fx] = nCol;
      pixels[fy * GBA_WIDTH + fx + 1] = nCol;
    }
  }

  private compositeBg0UiOverlay(views: WasmMemoryViews): void {
    const { u8, u16 } = views;
    if ((u16[REG_DISPCNT >>> 1] & 0x0100) === 0) return;

    const hofs = u16[REG_BG0HOFS >>> 1] & 0x1ff;
    const vofs = u16[REG_BG0VOFS >>> 1] & 0x1ff;
    const { pixels, bgPalette } = this;

    for (let sy = 0; sy < GBA_HEIGHT; sy++) {
      const my = (sy + vofs) & 0xff;
      const mapRowOff = (VRAM_BG0_MAP_BASE >>> 1) + (my >> 3) * 32;
      const outRow = sy * GBA_WIDTH;

      for (let sx = 0; sx < GBA_WIDTH; sx++) {
        const mx = (sx + hofs) & 0xff;
        const entry = u16[mapRowOff + (mx >> 3)];
        const tileIdx = entry & 0x3ff;
        if (tileIdx === 0) continue;

        const ci = decode4bppTilePixel(
          u8,
          VRAM_BG0_CHAR_BASE,
          tileIdx,
          (entry >> 10) & 1 ? 7 - (mx & 7) : mx & 7,
          (entry >> 11) & 1 ? 7 - (my & 7) : my & 7,
        );
        if (ci === 0) continue;
        pixels[outRow + sx] = bgPalette[((entry >> 12) & 0xf) * 16 + ci];
      }
    }
  }
}
