import { readS16, readU32 } from './gbaBios';
import {
  INTERIOR_TILESET_RULES,
  OUTDOOR_TILESET_RULES,
  tilesetExportToKey,
  type InteriorTilesetRule,
  type OutdoorTilesetRule,
} from './emeraldTilesetRules';
import { GBA_HEIGHT, GBA_WIDTH, type EmeraldWasmExports, type WasmMemoryViews } from './types';

export const PLTT_BG_BASE = 0x05000000;
export const PLTT_OBJ_BASE = 0x05000200;
export const VRAM_BG_BASE = 0x06000000;
export const VRAM_OBJ_BASE = 0x06010000;
export const REG_DISPCNT = 0x04000000;
export const REG_BG0CNT = 0x04000008;
export const REG_BG0HOFS = 0x04000010;
export const REG_BG0VOFS = 0x04000012;
const REG_WIN0H = 0x04000040;
const REG_WIN1H = 0x04000042;
const REG_WIN0V = 0x04000044;
const REG_WIN1V = 0x04000046;
const REG_WININ = 0x04000048;
const REG_WINOUT = 0x0400004a;

export const NUM_METATILES_IN_PRIMARY = 512;
export const NUM_METATILES_TOTAL = 1024;
export const NUM_TILES_PER_METATILE = 8;

export const ATLAS_COLS = 32;
export const ATLAS_SIZE = 512; // 32 * 16 = 512
export const SPRITE_ATLAS_W = 512;
export const SPRITE_ATLAS_H = 256; // 8 * 4 = 32 slots of 64x64
export const SPRITE_SLOT_SIZE = 64;
export const SPRITE_SLOT_COLS = 8;
export const MAX_SPRITE_SLOTS = 32;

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

export function globalAddr(exp: WebAssembly.ExportValue | undefined): number {
  return exp instanceof WebAssembly.Global ? Number(exp.value) : 0;
}

export function bgr555ToRgba(c: number, alpha = 255): number {
  const r5 = c & 0x1f;
  const g5 = (c >> 5) & 0x1f;
  const b5 = (c >> 10) & 0x1f;
  const r = (r5 << 3) | (r5 >> 2);
  const g = (g5 << 3) | (g5 >> 2);
  const b = (b5 << 3) | (b5 >> 2);
  return ((alpha & 0xff) << 24) | (b << 16) | (g << 8) | r;
}

export function decode4bppTilePixel(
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

function decode8bppTilePixel(
  u8: Uint8Array,
  charBase: number,
  tileIndex: number,
  tx: number,
  ty: number,
): number {
  const addr = charBase + tileIndex * 64 + ty * 8 + tx;
  if (addr < 0 || addr >= u8.length) return 0;
  return u8[addr];
}

export interface DecodedAtlas {
  composite: Uint32Array; // 512x512 opaque composite (lower + upper, color 0 -> backdrop)
  cutout: Uint32Array; // 512x512 alpha-cutout layer (upper layer when populated, else chroma-keyed composite)
  base: Uint32Array; // 512x512 lower layer only (alpha 0 preserved where transparent)
  over: Uint32Array; // 512x512 upper layer only (alpha 0 preserved where transparent)
  bgPalette: Uint32Array; // 256 RGBA entries
  objPalette: Uint32Array; // 256 RGBA entries
  signature: number;
}

export interface TilesetInfo {
  primaryPtr: number;
  secondaryPtr: number;
  primaryMetatiles: number;
  secondaryMetatiles: number;
  primaryAttrs: number;
  secondaryAttrs: number;
  primaryKey: string;
  secondaryKey: string;
  outdoorRule: OutdoorTilesetRule | null;
  interiorRule: InteriorTilesetRule | null;
}

export class TilesetRegistry {
  private readonly addrToKey = new Map<number, string>();
  private lastExports: EmeraldWasmExports | null = null;

  resolveByPtr(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    primaryPtr: number,
    secondaryPtr: number,
  ): TilesetInfo {
    if (exports !== this.lastExports) {
      this.lastExports = exports;
      this.addrToKey.clear();
      for (const [name, exp] of Object.entries(exports)) {
        if (!name.startsWith('gTileset_')) continue;
        const addr = globalAddr(exp);
        if (addr > 0) {
          this.addrToKey.set(addr, tilesetExportToKey(name));
        }
      }
    }

    const { u16 } = views;
    const primaryMetatiles = primaryPtr ? readU32(u16, primaryPtr + 0x0c) : 0;
    const primaryAttrs = primaryPtr ? readU32(u16, primaryPtr + 0x10) : 0;
    const secondaryMetatiles = secondaryPtr ? readU32(u16, secondaryPtr + 0x0c) : 0;
    const secondaryAttrs = secondaryPtr ? readU32(u16, secondaryPtr + 0x10) : 0;
    const primaryKey = this.addrToKey.get(primaryPtr) ?? '';
    const secondaryKey = this.addrToKey.get(secondaryPtr) ?? '';

    return {
      primaryPtr,
      secondaryPtr,
      primaryMetatiles,
      secondaryMetatiles,
      primaryAttrs,
      secondaryAttrs,
      primaryKey,
      secondaryKey,
      outdoorRule: OUTDOOR_TILESET_RULES[secondaryKey] ?? null,
      interiorRule: INTERIOR_TILESET_RULES[secondaryKey] ?? null,
    };
  }

  resolve(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    mapLayoutPtr: number,
  ): TilesetInfo {
    const { u16 } = views;
    const primaryPtr = readU32(u16, mapLayoutPtr + 0x10);
    const secondaryPtr = readU32(u16, mapLayoutPtr + 0x14);
    return this.resolveByPtr(exports, views, primaryPtr, secondaryPtr);
  }
}

export function getMetatileAttr(
  views: WasmMemoryViews,
  metatileId: number,
  primaryAttrs: number,
  secondaryAttrs: number,
): number {
  if (metatileId < NUM_METATILES_IN_PRIMARY && primaryAttrs !== 0) {
    const addr = (primaryAttrs >>> 1) + metatileId;
    return addr < views.u16.length ? views.u16[addr] : 0;
  }
  if (metatileId < NUM_METATILES_TOTAL && secondaryAttrs !== 0) {
    const addr = (secondaryAttrs >>> 1) + (metatileId - NUM_METATILES_IN_PRIMARY);
    return addr < views.u16.length ? views.u16[addr] : 0;
  }
  return 0;
}

export function computeVramSignature(
  views: WasmMemoryViews,
  tileset?: Pick<TilesetInfo, 'primaryMetatiles' | 'secondaryMetatiles' | 'primaryAttrs' | 'secondaryAttrs'>,
): number {
  const { u32 } = views;
  let h = 2166136261 >>> 0;
  if (tileset) {
    h = Math.imul(h ^ tileset.primaryMetatiles, 16777619) >>> 0;
    h = Math.imul(h ^ tileset.secondaryMetatiles, 16777619) >>> 0;
    h = Math.imul(h ^ tileset.primaryAttrs, 16777619) >>> 0;
    h = Math.imul(h ^ tileset.secondaryAttrs, 16777619) >>> 0;
  }
  // Hash BG + OBJ palettes (512 u16 = 256 u32) to catch weather tints & sprite palette swaps
  const palStart = PLTT_BG_BASE >>> 2;
  for (let i = 0; i < 256; i++) {
    h = Math.imul(h ^ u32[palStart + i], 16777619) >>> 0;
  }
  // Sample BG VRAM tiles sparsely to catch animated water/flowers/door tiles
  const vramStart = VRAM_BG_BASE >>> 2;
  for (let i = 0; i < 8192; i += 61) {
    h = Math.imul(h ^ u32[vramStart + i], 16777619) >>> 0;
  }
  return h;
}

export function hashUint32Array(arr: Uint32Array, stride = 4): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < arr.length; i += stride) {
    h = Math.imul(h ^ arr[i], 16777619) >>> 0;
  }
  return h;
}

function collectTileRgbSet(
  src: Uint32Array,
  mt: number,
  maxColors = 12,
): Array<[number, number, number]> {
  const safe = mt & 0x3ff;
  const ox = (safe & 31) * 16;
  const oy = (safe >> 5) * 16;
  const counts = new Map<number, number>();
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = src[row + px];
      if ((c >>> 24) < 128) continue;
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxColors)
    .map(([c]) => [c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff]);
}

function matchesAnyRgb(
  r: number,
  g: number,
  b: number,
  palette: ReadonlyArray<readonly [number, number, number]>,
  maxDistSq: number,
): boolean {
  for (let i = 0; i < palette.length; i++) {
    const [er, eg, eb] = palette[i];
    const dr = r - er;
    const dg = g - eg;
    const db = b - eb;
    if (dr * dr + dg * dg + db * db <= maxDistSq) return true;
  }
  return false;
}

export function decodeAtlasInto(
  views: WasmMemoryViews,
  tileset: TilesetInfo,
  out: DecodedAtlas,
  fallbackColor: number,
  floorRefMt = -1,
): void {
  const { u8, u16 } = views;
  for (let i = 0; i < 256; i++) {
    out.bgPalette[i] = bgr555ToRgba(u16[(PLTT_BG_BASE >>> 1) + i]);
    out.objPalette[i] = bgr555ToRgba(u16[(PLTT_OBJ_BASE >>> 1) + i]);
  }
  const backdrop = fallbackColor || out.bgPalette[0] || 0xff241c18;

  out.composite.fill(backdrop);
  out.cutout.fill(0);
  out.base.fill(0);
  out.over.fill(0);

  for (let mt = 0; mt < NUM_METATILES_TOTAL; mt++) {
    const isSecondary = mt >= NUM_METATILES_IN_PRIMARY;
    const basePtr = isSecondary ? tileset.secondaryMetatiles : tileset.primaryMetatiles;
    const localId = isSecondary ? mt - NUM_METATILES_IN_PRIMARY : mt;
    if (basePtr === 0) continue;
    const entryBase = (basePtr >>> 1) + localId * NUM_TILES_PER_METATILE;
    if (entryBase + 7 >= u16.length) continue;

    const dstX0 = (mt & 31) * 16;
    const dstY0 = (mt >> 5) * 16;

    for (let py = 0; py < 16; py++) {
      const subY = py >> 3;
      const inY = py & 7;
      const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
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
        const botColor =
          botCi !== 0 ? out.bgPalette[((botEntry >> 12) & 0xf) * 16 + botCi] : 0;

        const topEntry = u16[entryBase + 4 + idx];
        const topCi = decode4bppTilePixel(
          u8,
          VRAM_BG_BASE,
          topEntry & 0x3ff,
          (topEntry >> 10) & 1 ? 7 - inX : inX,
          (topEntry >> 11) & 1 ? 7 - inY : inY,
        );
        const topColor =
          topCi !== 0 ? out.bgPalette[((topEntry >> 12) & 0xf) * 16 + topCi] : 0;

        const dstIdx = rowOffset + px;
        out.base[dstIdx] = botColor;
        out.over[dstIdx] = topColor;
        out.composite[dstIdx] = topColor !== 0 ? topColor : botColor !== 0 ? botColor : backdrop;
      }
    }
  }

  // Exact RGB palette of the dominant outdoor ground tile (e.g. 0x001 grass) so cutout tiles
  // like tall grass (0x00d) and flowers (0x004) strip ground pixels cleanly without eating blades.
  const floorPalette = floorRefMt >= 0 ? collectTileRgbSet(out.composite, floorRefMt, 8) : [];

  for (let mt = 0; mt < NUM_METATILES_TOTAL; mt++) {
    const dstX0 = (mt & 31) * 16;
    const dstY0 = (mt >> 5) * 16;
    let overOpaque = 0;
    let overFloorMatches = 0;
    for (let py = 0; py < 16; py++) {
      const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
      for (let px = 0; px < 16; px++) {
        const c = out.over[rowOffset + px];
        if (c !== 0) {
          overOpaque++;
          if (
            floorPalette.length > 0 &&
            matchesAnyRgb(c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff, floorPalette, 49)
          ) {
            overFloorMatches++;
          }
        }
      }
    }

    if (overOpaque >= 16) {
      // Strip baked-in ground pixels when a flower/fence top layer carries an opaque grass mat
      const stripFloor = floorPalette.length > 0 && overFloorMatches >= 12 && overFloorMatches < overOpaque - 12;
      for (let py = 0; py < 16; py++) {
        const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
        for (let px = 0; px < 16; px++) {
          const c = out.over[rowOffset + px];
          if (c === 0) continue;
          if (
            stripFloor &&
            matchesAnyRgb(c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff, floorPalette, 49)
          ) {
            continue;
          }
          out.cutout[rowOffset + px] = c;
        }
      }
    } else if (floorPalette.length > 0) {
      // Base-only foliage (like Route 101 tall grass 0x00d): subtract exact ground RGBs only!
      let kept = 0;
      for (let py = 0; py < 16; py++) {
        const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
        for (let px = 0; px < 16; px++) {
          const c = out.base[rowOffset + px];
          if (c === 0) continue;
          if (matchesAnyRgb(c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff, floorPalette, 49)) {
            continue;
          }
          out.cutout[rowOffset + px] = c;
          kept++;
        }
      }
      // If a tile didn't share colors with floorRefMt, leave its border-trimmed silhouette
      if (kept === 0) {
        const edgeColors: Array<[number, number, number]> = [];
        const seen = new Set<number>();
        const addSample = (sc: number) => {
          if (sc === 0 || seen.has(sc)) return;
          seen.add(sc);
          edgeColors.push([sc & 0xff, (sc >> 8) & 0xff, (sc >> 16) & 0xff]);
        };
        for (let k = 0; k < 16; k += 2) {
          addSample(out.composite[dstY0 * ATLAS_SIZE + dstX0 + k]);
          addSample(out.composite[(dstY0 + 15) * ATLAS_SIZE + dstX0 + k]);
          addSample(out.composite[(dstY0 + k) * ATLAS_SIZE + dstX0]);
          addSample(out.composite[(dstY0 + k) * ATLAS_SIZE + dstX0 + 15]);
        }
        for (let py = 0; py < 16; py++) {
          const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
          for (let px = 0; px < 16; px++) {
            const c = out.composite[rowOffset + px];
            if (!matchesAnyRgb(c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff, edgeColors, 64)) {
              out.cutout[rowOffset + px] = c;
            }
          }
        }
      }
    } else {
      // Fallback when no floor reference tile is provided (e.g. interiors)
      const edgeColors: Array<[number, number, number]> = [];
      const seen = new Set<number>();
      const addSample = (sc: number) => {
        if (sc === 0 || seen.has(sc)) return;
        seen.add(sc);
        edgeColors.push([sc & 0xff, (sc >> 8) & 0xff, (sc >> 16) & 0xff]);
      };
      for (let k = 0; k < 16; k += 2) {
        addSample(out.composite[dstY0 * ATLAS_SIZE + dstX0 + k]);
        addSample(out.composite[(dstY0 + 15) * ATLAS_SIZE + dstX0 + k]);
        addSample(out.composite[(dstY0 + k) * ATLAS_SIZE + dstX0]);
        addSample(out.composite[(dstY0 + k) * ATLAS_SIZE + dstX0 + 15]);
      }
      for (let py = 0; py < 16; py++) {
        const rowOffset = (dstY0 + py) * ATLAS_SIZE + dstX0;
        for (let px = 0; px < 16; px++) {
          const c = out.composite[rowOffset + px];
          if (!matchesAnyRgb(c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff, edgeColors, 64)) {
            out.cutout[rowOffset + px] = c;
          }
        }
      }
    }
  }
  out.signature = computeVramSignature(views, tileset);
}

export interface SpriteAtlasEntry {
  slot: number;
  wx: number;
  wz: number;
  width: number;
  height: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  isPlayer: boolean;
  hasShadow: boolean;
  localId: number;
  elevation: number;
  graphicsId?: number;
  facingDir?: number;
}

const OBJECT_EVENTS_COUNT = 16;
const OBJECT_EVENT_SIZE = 0x24;
const SPRITE_SIZE = 0x44;

export function decodeLiveObjectSprites(
  exports: EmeraldWasmExports,
  views: WasmMemoryViews,
  objPalette: Uint32Array,
  atlasPixels: Uint32Array,
  smoothMap: Map<number, { x: number; z: number }>,
  playerObjEventId: number,
): { entries: SpriteAtlasEntry[]; dirty: boolean } {
  const objectEventsAddr = globalAddr(exports.gObjectEvents);
  const spritesAddr = globalAddr(exports.gSprites);
  if (!objectEventsAddr || !spritesAddr) return { entries: [], dirty: false };

  const { u8, u16 } = views;
  atlasPixels.fill(0);
  const entries: SpriteAtlasEntry[] = [];
  const aliveIds = new Set<number>();

  let slot = 0;
  for (let i = 0; i < OBJECT_EVENTS_COUNT && slot < MAX_SPRITE_SLOTS; i++) {
    const addr = objectEventsAddr + i * OBJECT_EVENT_SIZE;
    const f0 = u8[addr];
    const f1 = u8[addr + 1];
    if ((f0 & 0x01) === 0) continue; // !active
    if ((f1 & 0x20) !== 0) continue; // invisible
    if (i === playerObjEventId) continue;

    const spriteId = u8[addr + 4];
    if (spriteId >= 64) continue;
    const sp = spritesAddr + spriteId * SPRITE_SIZE;
    const spFlags = u8[sp + 0x3e];
    if ((spFlags & 0x01) === 0) continue; // !inUse
    if ((spFlags & 0x04) !== 0) continue; // sprite invisible

    const attr0 = u16[sp >>> 1];
    const attr1 = u16[(sp + 2) >>> 1];
    const attr2 = u16[(sp + 4) >>> 1];
    const shape = (attr0 >> 14) & 0x03;
    const size = (attr1 >> 14) & 0x03;
    if (shape > 2) continue;
    const [w, h] = OAM_SIZE_TABLE[shape][size];
    if (w > SPRITE_SLOT_SIZE || h > SPRITE_SLOT_SIZE) continue;

    const tileNum = attr2 & 0x3ff;
    const palNum = (attr2 >> 12) & 0x0f;
    const hFlip = (((attr1 >> 12) & 1) ^ (u8[sp + 0x3f] & 1)) !== 0;
    const vFlip = (((attr1 >> 13) & 1) ^ ((u8[sp + 0x3f] >> 1) & 1)) !== 0;

    // Decode 1D OBJ tiles into dedicated slot
    const sx0 = (slot % SPRITE_SLOT_COLS) * SPRITE_SLOT_SIZE;
    const sy0 = Math.floor(slot / SPRITE_SLOT_COLS) * SPRITE_SLOT_SIZE;
    const tilesWide = w >> 3;
    let visiblePixels = 0;

    for (let py = 0; py < h; py++) {
      const sy = vFlip ? h - 1 - py : py;
      const tileY = sy >> 3;
      const inY = sy & 7;
      const dstRow = (sy0 + py) * SPRITE_ATLAS_W + sx0;
      for (let px = 0; px < w; px++) {
        const sx = hFlip ? w - 1 - px : px;
        const tileX = sx >> 3;
        const inX = sx & 7;
        const ci = decode4bppTilePixel(
          u8,
          VRAM_OBJ_BASE,
          tileNum + tileY * tilesWide + tileX,
          inX,
          inY,
        );
        if (ci !== 0) {
          atlasPixels[dstRow + px] = objPalette[palNum * 16 + ci];
          visiblePixels++;
        }
      }
    }
    if (visiblePixels === 0) continue;

    // gObjectEvents.currentCoords are already in gBackupMapLayout coordinates (including MAP_OFFSET=7).
    const gx = readS16(u16, addr + 0x10);
    const gz = readS16(u16, addr + 0x12);
    const targetX = gx + 0.5;
    const targetZ = gz + 0.5;

    aliveIds.add(i);
    let sm = smoothMap.get(i);
    if (!sm || Math.abs(targetX - sm.x) > 2.5 || Math.abs(targetZ - sm.z) > 2.5) {
      sm = { x: targetX, z: targetZ };
      smoothMap.set(i, sm);
    } else {
      sm.x += (targetX - sm.x) * 0.28;
      sm.z += (targetZ - sm.z) * 0.28;
    }

    entries.push({
      slot,
      wx: sm.x,
      wz: sm.z,
      width: w,
      height: h,
      u0: sx0 / SPRITE_ATLAS_W,
      v0: sy0 / SPRITE_ATLAS_H,
      u1: (sx0 + w) / SPRITE_ATLAS_W,
      v1: (sy0 + h) / SPRITE_ATLAS_H,
      isPlayer: false,
      hasShadow: (u8[addr + 2] & 0x40) !== 0 || h >= 24,
      localId: u8[addr + 8],
      elevation: u8[addr + 0x0b] & 0x0f,
      graphicsId: u8[addr + 0x05],
      facingDir: u8[addr + 0x18] & 0x0f,
    });
    slot++;
  }

  for (const key of Array.from(smoothMap.keys())) {
    if (!aliveIds.has(key)) smoothMap.delete(key);
  }

  return { entries, dirty: entries.length > 0 };
}

function inWindowRange(coordinate: number, range: number): boolean {
  const start = range >>> 8;
  const end = range & 0xff;
  // Equal endpoints describe an empty range, including Emerald's closed windows.
  return start > end
    ? coordinate >= start || coordinate < end
    : coordinate >= start && coordinate < end;
}

export function decodeBg0Overlay(
  views: WasmMemoryViews,
  bgPalette: Uint32Array,
  outPixels: Uint32Array,
): boolean {
  const { u8, u16 } = views;
  const dispcnt = u16[REG_DISPCNT >>> 1];
  if ((dispcnt & 0x0100) === 0) {
    outPixels.fill(0);
    return false;
  }

  const rawBg0cnt = u16[REG_BG0CNT >>> 1];
  // Match Emerald sOverworldBgTemplates[0] (charBase=2, mapBase=31) if BG0CNT is unset in synthetic memory.
  const bg0cnt = rawBg0cnt === 0 ? (31 << 8) | (2 << 2) : rawBg0cnt;
  // NOTE: BG priority lives in BG0CNT bits 0..1 (entry >> 12 is palette index).
  const priority = bg0cnt & 0x03;
  if (priority > 1) {
    outPixels.fill(0);
    return false;
  }

  // UI palettes may change independently of the world textures.
  for (let i = 0; i < bgPalette.length; i++) {
    bgPalette[i] = bgr555ToRgba(u16[(PLTT_BG_BASE >>> 1) + i]);
  }

  const charBase = VRAM_BG_BASE + ((bg0cnt >> 2) & 0x03) * 0x4000;
  const is8bpp = (bg0cnt & 0x0080) !== 0;
  const screenBase = VRAM_BG_BASE + ((bg0cnt >> 8) & 0x1f) * 0x0800;
  const screenSize = (bg0cnt >> 14) & 0x03;
  const mapW = screenSize & 1 ? 64 : 32;
  const mapH = screenSize & 2 ? 64 : 32;
  const hofs = u16[REG_BG0HOFS >>> 1] & 0x1ff;
  const vofs = u16[REG_BG0VOFS >>> 1] & 0x1ff;

  const win0Enabled = (dispcnt & 0x2000) !== 0;
  const win1Enabled = (dispcnt & 0x4000) !== 0;
  const rectangularWindowsEnabled = win0Enabled || win1Enabled;
  const win0H = u16[REG_WIN0H >>> 1];
  const win1H = u16[REG_WIN1H >>> 1];
  const win0V = u16[REG_WIN0V >>> 1];
  const win1V = u16[REG_WIN1V >>> 1];
  const winIn = u16[REG_WININ >>> 1];
  const showInWin0 = (winIn & 0x0001) !== 0;
  const showInWin1 = (winIn & 0x0100) !== 0;
  // This overlay decoder has no OBJ window coverage. Use WINOUT beyond the
  // rectangular windows and draw BG0 unmasked when only OBJWIN is enabled.
  const showOutside = (u16[REG_WINOUT >>> 1] & 0x0001) !== 0;

  let anyOpaque = false;
  for (let sy = 0; sy < GBA_HEIGHT; sy++) {
    const win0OnRow = win0Enabled && inWindowRange(sy, win0V);
    const win1OnRow = win1Enabled && inWindowRange(sy, win1V);
    const wy = (sy + vofs) % (mapH * 8);
    const tileY = wy >> 3;
    const inY = wy & 7;
    const rowOut = sy * GBA_WIDTH;
    for (let sx = 0; sx < GBA_WIDTH; sx++) {
      if (rectangularWindowsEnabled) {
        const showBg0 = win0OnRow && inWindowRange(sx, win0H)
          ? showInWin0
          : win1OnRow && inWindowRange(sx, win1H)
            ? showInWin1
            : showOutside;
        if (!showBg0) {
          outPixels[rowOut + sx] = 0;
          continue;
        }
      }
      const wx = (sx + hofs) % (mapW * 8);
      const tileX = wx >> 3;
      const inX = wx & 7;

      const sbBlock = (tileX >= 32 ? 1 : 0) + (tileY >= 32 ? (screenSize & 1 ? 2 : 1) : 0);
      const entryAddr = screenBase + sbBlock * 0x0800 + ((tileY & 31) * 32 + (tileX & 31)) * 2;
      if (entryAddr + 1 >= u8.length) {
        outPixels[rowOut + sx] = 0;
        continue;
      }
      const entry = u16[entryAddr >>> 1];
      const tileIndex = entry & 0x3ff;
      const tx = (entry >> 10) & 1 ? 7 - inX : inX;
      const ty = (entry >> 11) & 1 ? 7 - inY : inY;

      if (is8bpp) {
        const ci = decode8bppTilePixel(u8, charBase, tileIndex, tx, ty);
        if (ci !== 0) {
          outPixels[rowOut + sx] = bgPalette[ci];
          anyOpaque = true;
        } else {
          outPixels[rowOut + sx] = 0;
        }
      } else {
        const pal = (entry >> 12) & 0x0f;
        const ci = decode4bppTilePixel(u8, charBase, tileIndex, tx, ty);
        if (ci !== 0) {
          outPixels[rowOut + sx] = bgPalette[pal * 16 + ci];
          anyOpaque = true;
        } else {
          outPixels[rowOut + sx] = 0;
        }
      }
    }
  }
  return anyOpaque;
}
