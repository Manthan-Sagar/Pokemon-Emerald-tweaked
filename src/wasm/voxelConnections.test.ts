import { describe, expect, it } from 'vitest';
import {
  CONNECTION_EAST,
  CONNECTION_NORTH,
  CONNECTION_SOUTH,
  CONNECTION_WEST,
  MAP_OFFSET,
  collectMismatchedSeamSecondaryIds,
  computeConnectionStripRect,
  findMismatchedConnectionStripAt,
  resolveConnectionStrips,
} from './voxelConnections';
import { createMemoryViews } from './gbaBios';
import type { EmeraldWasmExports } from './types';

function writeU32(u8: Uint8Array, addr: number, val: number): void {
  u8[addr] = val & 0xff;
  u8[addr + 1] = (val >>> 8) & 0xff;
  u8[addr + 2] = (val >>> 16) & 0xff;
  u8[addr + 3] = (val >>> 24) & 0xff;
}

function writeI32(u8: Uint8Array, addr: number, val: number): void {
  writeU32(u8, addr, val >>> 0);
}

describe('voxelConnections', () => {
  it('computes clipped north/south/west/east strips matching pokeemerald fieldmap.c', () => {
    // Route110 (40x100 -> backup 55x114) west to Route103 (80x20) offset +60
    const west = computeConnectionStripRect(CONNECTION_WEST, 60, 40, 100, 80, 20, 55, 114);
    expect(west).toEqual({ x0: 0, y0: 67, x1: MAP_OFFSET, y1: 87 });

    // Route119 (40x140 -> backup 55x154) south to Route118 (80x20) offset -40
    const south = computeConnectionStripRect(CONNECTION_SOUTH, -40, 40, 140, 80, 20, 55, 154);
    expect(south).toEqual({ x0: 0, y0: 147, x1: 47, y1: 154 });

    // North strip clipped on right edge
    const north = computeConnectionStripRect(CONNECTION_NORTH, 20, 40, 40, 50, 20, 55, 54);
    expect(north).toEqual({ x0: 27, y0: 0, x1: 55, y1: MAP_OFFSET });

    // East strip uses MAP_OFFSET + 1 (8 cols) and clips negative offset
    const east = computeConnectionStripRect(CONNECTION_EAST, -10, 40, 40, 20, 25, 55, 54);
    expect(east).toEqual({ x0: 47, y0: 0, x1: 55, y1: 22 });

    expect(computeConnectionStripRect(0, 0, 20, 20, 20, 20, 35, 34)).toBeNull();
    expect(computeConnectionStripRect(CONNECTION_NORTH, 200, 20, 20, 20, 20, 35, 34)).toBeNull();
  });

  it('resolves live neighbor strips and mismatched secondary metatile IDs from WASM memory', () => {
    const buf = new ArrayBuffer(0x4000);
    const views = createMemoryViews(buf);
    const { u8, u16 } = views;

    const mapHeader = 0x100;
    const connections = 0x140;
    const connArray = 0x160;
    const neighborHeader = 0x200;
    const neighborLayout = 0x240;
    const primaryTs = 0x300;
    const secondaryTs = 0x340;
    const mapGrid = 0x1000;

    writeU32(u8, mapHeader + 0x0c, connections);
    writeI32(u8, connections, 1);
    writeU32(u8, connections + 4, connArray);

    // West connection to group 0, num 18, offset 0
    u8[connArray] = CONNECTION_WEST;
    writeI32(u8, connArray + 4, 0);
    u8[connArray + 8] = 0;
    u8[connArray + 9] = 18;

    // Neighbor header -> layout (20x20) -> tilesets
    writeU32(u8, neighborHeader, neighborLayout);
    writeI32(u8, neighborLayout, 20);
    writeI32(u8, neighborLayout + 4, 20);
    writeU32(u8, neighborLayout + 0x10, primaryTs);
    writeU32(u8, neighborLayout + 0x14, secondaryTs);

    writeU32(u8, primaryTs + 0x0c, 0x500);
    writeU32(u8, primaryTs + 0x10, 0x600);
    writeU32(u8, secondaryTs + 0x0c, 0x700);
    writeU32(u8, secondaryTs + 0x10, 0x800);

    const exports: EmeraldWasmExports = {
      memory: { buffer: buf } as WebAssembly.Memory,
      AgbMain: () => {},
      WasmRunFrame: () => {},
      WasmRenderFrame: () => {},
      WasmDisplayBuffer: () => 0,
      WasmDisplayBufferSize: () => 0,
      Overworld_GetMapHeaderByGroupAndId: (group: number, num: number) =>
        group === 0 && num === 18 ? neighborHeader : 0,
    };

    const curW = 10;
    const curH = 10;
    const backupW = curW + 15;
    const backupH = curH + 14;
    const strips = resolveConnectionStrips(exports, views, mapHeader, curW, curH, backupW, backupH);
    expect(strips).toHaveLength(1);
    expect(strips[0]).toMatchObject({
      direction: CONNECTION_WEST,
      mapGroup: 0,
      mapNum: 18,
      x0: 0,
      y0: 7,
      x1: 7,
      y1: 24,
      primaryPtr: primaryTs,
      secondaryPtr: secondaryTs,
      primaryMetatiles: 0x500,
      secondaryMetatiles: 0x700,
      primaryAttrs: 0x600,
      secondaryAttrs: 0x800,
    });

    // Populate a mismatched secondary ID inside the west strip and a primary ID
    u16[(mapGrid >>> 1) + 8 * backupW + 2] = 0x255;
    u16[(mapGrid >>> 1) + 9 * backupW + 3] = 0x001;
    u16[(mapGrid >>> 1) + 10 * backupW + 10] = 0x299; // inside current map, not seam

    expect(findMismatchedConnectionStripAt(strips, 2, 8, primaryTs, 0x999)).toBe(strips[0]);
    expect(findMismatchedConnectionStripAt(strips, 2, 8, primaryTs, secondaryTs)).toBeNull();
    expect(
      collectMismatchedSeamSecondaryIds(views, mapGrid, backupW, backupH, strips, primaryTs, 0x999),
    ).toEqual([0x255]);
  });

  it('safely handles missing lookup exports or out-of-bounds pointers', () => {
    const buf = new ArrayBuffer(0x200);
    const views = createMemoryViews(buf);
    const exports: EmeraldWasmExports = {
      memory: { buffer: buf } as WebAssembly.Memory,
      AgbMain: () => {},
      WasmRunFrame: () => {},
      WasmRenderFrame: () => {},
      WasmDisplayBuffer: () => 0,
      WasmDisplayBufferSize: () => 0,
    };
    expect(resolveConnectionStrips(exports, views, 0x100, 10, 10, 25, 24)).toEqual([]);
  });
});
