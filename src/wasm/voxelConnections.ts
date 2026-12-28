import { readS16, readU32 } from './gbaBios';
import { globalAddr } from './voxelAtlas';
import type { InteriorTilesetRule, OutdoorTilesetRule } from './emeraldTilesetRules';
import type { EmeraldWasmExports, WasmMemoryViews } from './types';

// Exact constants from pokeemerald/include/constants/global.h & pokeemerald/src/fieldmap.c
export const CONNECTION_SOUTH = 1;
export const CONNECTION_NORTH = 2;
export const CONNECTION_WEST = 3;
export const CONNECTION_EAST = 4;
export const MAP_OFFSET = 7;

const MAP_CONNECTION_STRIDE = 12;
const MAX_REASONABLE_CONNECTIONS = 32;
const NUM_METATILES_IN_PRIMARY = 512;

export interface RawStripRect {
  x0: number;
  y0: number;
  x1: number; // exclusive
  y1: number; // exclusive
}

export interface ConnectionStripRect extends RawStripRect {
  direction: number;
  mapGroup: number;
  mapNum: number;
  primaryPtr: number;
  secondaryPtr: number;
  primaryMetatiles: number;
  secondaryMetatiles: number;
  primaryAttrs: number;
  secondaryAttrs: number;
}

export interface SeamTilesetStrip extends ConnectionStripRect {
  primaryKey: string;
  secondaryKey: string;
  outdoorRule: OutdoorTilesetRule | null;
  interiorRule: InteriorTilesetRule | null;
}

export function isForeignAtlasMetatile(
  strip: ConnectionStripRect,
  metatileId: number,
  currentPrimaryPtr: number,
  currentSecondaryPtr: number,
): boolean {
  if (metatileId === 0x03ff) return false;
  if (metatileId < NUM_METATILES_IN_PRIMARY) {
    return strip.primaryPtr !== currentPrimaryPtr;
  }
  return strip.secondaryPtr !== currentSecondaryPtr;
}

function readI32(u8: Uint8Array, addr: number): number {
  if (addr < 0 || addr + 3 >= u8.length) return 0;
  return (
    (u8[addr] |
      (u8[addr + 1] << 8) |
      (u8[addr + 2] << 16) |
      (u8[addr + 3] << 24)) >>
    0
  );
}

/**
 * Mirrors FillSouthConnection / FillNorthConnection / FillWestConnection / FillEastConnection
 * from pokeemerald/src/fieldmap.c:200-345, returning the clipped rectangle in gBackupMapLayout
 * coordinates (exclusive x1, y1), or null if the strip is empty or off-grid.
 */
export function computeConnectionStripRect(
  direction: number,
  offset: number,
  curWidth: number,
  curHeight: number,
  neighborWidth: number,
  neighborHeight: number,
  backupWidth: number,
  backupHeight: number,
): RawStripRect | null {
  if (
    curWidth <= 0 ||
    curHeight <= 0 ||
    neighborWidth <= 0 ||
    neighborHeight <= 0 ||
    backupWidth <= 0 ||
    backupHeight <= 0
  ) {
    return null;
  }

  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;

  if (direction === CONNECTION_SOUTH || direction === CONNECTION_NORTH) {
    x = offset + MAP_OFFSET;
    y = direction === CONNECTION_SOUTH ? curHeight + MAP_OFFSET : 0;
    height = MAP_OFFSET;
    if (x < 0) {
      const rem = x + neighborWidth;
      width = rem < backupWidth ? rem : backupWidth;
      x = 0;
    } else {
      width = x + neighborWidth < backupWidth ? neighborWidth : backupWidth - x;
    }
  } else if (direction === CONNECTION_WEST || direction === CONNECTION_EAST) {
    x = direction === CONNECTION_WEST ? 0 : curWidth + MAP_OFFSET;
    y = offset + MAP_OFFSET;
    width = direction === CONNECTION_WEST ? MAP_OFFSET : MAP_OFFSET + 1;
    if (y < 0) {
      const rem = y + neighborHeight;
      height = rem < backupHeight ? rem : backupHeight;
      y = 0;
    } else {
      height = y + neighborHeight < backupHeight ? neighborHeight : backupHeight - y;
    }
  } else {
    return null;
  }

  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(backupWidth, x + width);
  const y1 = Math.min(backupHeight, y + height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

function readTilesetHeader(
  views: WasmMemoryViews,
  tilesetPtr: number,
): { metatiles: number; attrs: number } {
  if (tilesetPtr <= 0 || tilesetPtr + 0x13 >= views.u8.length) {
    return { metatiles: 0, attrs: 0 };
  }
  return {
    metatiles: readU32(views.u16, tilesetPtr + 0x0c),
    attrs: readU32(views.u16, tilesetPtr + 0x10),
  };
}

/**
 * Resolves live neighbor map connection strips for the active gMapHeader without
 * rebuilding pokeemerald.wasm. Safely returns [] when exports or pointers are absent.
 */
export function resolveConnectionStrips(
  exports: EmeraldWasmExports,
  views: WasmMemoryViews,
  mapHeaderAddr: number,
  curWidth: number,
  curHeight: number,
  backupWidth: number,
  backupHeight: number,
): ConnectionStripRect[] {
  const lookup = exports.Overworld_GetMapHeaderByGroupAndId;
  if (typeof lookup !== 'function' || mapHeaderAddr <= 0) return [];
  if (mapHeaderAddr + 0x0f >= views.u8.length) return [];

  const connectionsPtr = readU32(views.u16, mapHeaderAddr + 0x0c);
  if (connectionsPtr <= 0 || connectionsPtr + 7 >= views.u8.length) return [];

  const count = readI32(views.u8, connectionsPtr);
  const dataPtr = readU32(views.u16, connectionsPtr + 4);
  if (count <= 0 || count > MAX_REASONABLE_CONNECTIONS || dataPtr <= 0) return [];

  const strips: ConnectionStripRect[] = [];
  for (let i = 0; i < count; i++) {
    const entryAddr = dataPtr + i * MAP_CONNECTION_STRIDE;
    if (entryAddr + MAP_CONNECTION_STRIDE - 1 >= views.u8.length) break;

    const direction = views.u8[entryAddr];
    const offset = readI32(views.u8, entryAddr + 4);
    const mapGroup = views.u8[entryAddr + 8];
    const mapNum = views.u8[entryAddr + 9];

    const neighborHeaderAddr = Number(lookup(mapGroup, mapNum));
    if (neighborHeaderAddr <= 0 || neighborHeaderAddr + 3 >= views.u8.length) continue;

    const neighborLayoutPtr = readU32(views.u16, neighborHeaderAddr);
    if (neighborLayoutPtr <= 0 || neighborLayoutPtr + 0x17 >= views.u8.length) continue;

    const neighborWidth = readS16(views.u16, neighborLayoutPtr);
    const neighborHeight = readS16(views.u16, neighborLayoutPtr + 4);
    const rect = computeConnectionStripRect(
      direction,
      offset,
      curWidth,
      curHeight,
      neighborWidth,
      neighborHeight,
      backupWidth,
      backupHeight,
    );
    if (!rect) continue;

    const primaryPtr = readU32(views.u16, neighborLayoutPtr + 0x10);
    const secondaryPtr = readU32(views.u16, neighborLayoutPtr + 0x14);
    const primary = readTilesetHeader(views, primaryPtr);
    const secondary = readTilesetHeader(views, secondaryPtr);

    strips.push({
      ...rect,
      direction,
      mapGroup,
      mapNum,
      primaryPtr,
      secondaryPtr,
      primaryMetatiles: primary.metatiles,
      secondaryMetatiles: secondary.metatiles,
      primaryAttrs: primary.attrs,
      secondaryAttrs: secondary.attrs,
    });
  }

  return strips;
}

/**
 * Returns the last-written connection strip owning backup cell (x, z) when its tileset
 * differs from the active map's primary or secondary tileset; otherwise returns null.
 */
export function findMismatchedConnectionStripAt<T extends ConnectionStripRect>(
  strips: readonly T[],
  x: number,
  z: number,
  currentPrimaryPtr: number,
  currentSecondaryPtr: number,
): T | null {
  for (let i = strips.length - 1; i >= 0; i--) {
    const s = strips[i];
    if (x >= s.x0 && x < s.x1 && z >= s.y0 && z < s.y1) {
      if (s.primaryPtr !== currentPrimaryPtr || s.secondaryPtr !== currentSecondaryPtr) {
        return s;
      }
      return null;
    }
  }
  return null;
}

/**
 * Collects unique secondary metatile IDs (>= 0x200) actually referenced inside mismatched
 * neighbor border strips so callers know which neighbor tiles need remapping/fallback.
 */
export function collectMismatchedSeamSecondaryIds(
  views: WasmMemoryViews,
  mapPtr: number,
  backupWidth: number,
  backupHeight: number,
  strips: readonly ConnectionStripRect[],
  currentPrimaryPtr: number,
  currentSecondaryPtr: number,
): number[] {
  if (strips.length === 0 || mapPtr <= 0) return [];
  const baseIdx = mapPtr >>> 1;
  const ids = new Set<number>();

  for (let z = 0; z < backupHeight; z++) {
    for (let x = 0; x < backupWidth; x++) {
      const strip = findMismatchedConnectionStripAt(strips, x, z, currentPrimaryPtr, currentSecondaryPtr);
      if (!strip) continue;
      const idx = baseIdx + z * backupWidth + x;
      if (idx >= views.u16.length) continue;
      const mt = views.u16[idx] & 0x03ff;
      if (mt !== 0x03ff && mt >= NUM_METATILES_IN_PRIMARY) {
        ids.add(mt);
      }
    }
  }

  return [...ids].sort((a, b) => a - b);
}

export function resolveActiveConnectionStrips(
  exports: EmeraldWasmExports,
  views: WasmMemoryViews,
  curWidth: number,
  curHeight: number,
  backupWidth: number,
  backupHeight: number,
): ConnectionStripRect[] {
  return resolveConnectionStrips(
    exports,
    views,
    globalAddr(exports.gMapHeader),
    curWidth,
    curHeight,
    backupWidth,
    backupHeight,
  );
}
