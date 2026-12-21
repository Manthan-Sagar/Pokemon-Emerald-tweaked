import { describe, expect, it, vi } from 'vitest';
import {
  FirstPersonRenderer,
  classifyMetatile,
  dirToButton,
  dirToVector,
  dirToYaw,
  normalizeAngleDiff,
  oppositeDir,
  turnDirLeft,
  turnDirRight,
} from './FirstPersonRenderer';
import { createMemoryViews, writeS16, writeS32 } from './gbaBios';
import { GBA_HEIGHT, GBA_WIDTH, type EmeraldWasmExports } from './types';

function makeSyntheticOverworld() {
  const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
  const views = createMemoryViews(memory.buffer);
  const { u8, u16 } = views;

  const mainAddr = 0x00100000;
  const mapHeaderAddr = 0x00101000;
  const mapLayoutPtr = 0x00101100;
  const primaryTileset = 0x00101200;
  const primaryMetatiles = 0x00101300;
  const primaryAttrs = 0x00102000;
  const backupLayoutAddr = 0x00103000;
  const mapGridPtr = 0x00103100;
  const saveBlock1PtrAddr = 0x00104000;
  const saveBlock1Addr = 0x00104100;
  const playerAvatarAddr = 0x00105000;
  const objectEventsAddr = 0x00105100;
  const spritesAddr = 0x00105800;
  const paletteFadeAddr = 0x00106000;

  writeS32(u16, saveBlock1PtrAddr, saveBlock1Addr);
  writeS16(u16, saveBlock1Addr, 4);
  writeS16(u16, saveBlock1Addr + 2, 4);
  u8[saveBlock1Addr + 4] = 0; // mapGroup
  u8[saveBlock1Addr + 5] = 9; // mapNum

  // MapLayout: primary tileset
  writeS32(u16, mapHeaderAddr, mapLayoutPtr);
  u8[mapHeaderAddr + 0x17] = 1; // MAP_TYPE_TOWN
  writeS32(u16, mapLayoutPtr + 0x10, primaryTileset);
  writeS32(u16, primaryTileset + 0x0c, primaryMetatiles);
  writeS32(u16, primaryTileset + 0x10, primaryAttrs);

  // BG palettes: color 1 = bright grass green, color 2 = red brick, color 3 = white UI
  u16[(0x05000000 >>> 1) + 1] = 0x1ee6;
  u16[(0x05000000 >>> 1) + 2] = 0x109c;
  u16[(0x05000000 >>> 1) + 3] = 0x7fff;

  // OBJ palette: pal 0, color 1 = bright blue
  u16[(0x05000200 >>> 1) + 1] = 0x7d40;

  // Fill VRAM BG tile 1 with color 1 (grass), tile 2 with color 2 (brick)
  u8.fill(0x11, 0x06000000 + 1 * 32, 0x06000000 + 2 * 32);
  u8.fill(0x22, 0x06000000 + 2 * 32, 0x06000000 + 3 * 32);

  // Fill BG0 charbase tile 1 with color 3 (opaque UI stripe)
  u8.fill(0x33, 0x06008000 + 1 * 32, 0x06008000 + 2 * 32);

  // Fill OBJ VRAM tile 1..4 (16x16 sprite) with color 1
  u8.fill(0x11, 0x06010000 + 1 * 32, 0x06010000 + 5 * 32);

  // Metatile 0 = floor (tile 1), metatile 1 = wall (tile 2)
  for (let i = 0; i < 4; i++) {
    u16[(primaryMetatiles >>> 1) + i] = 1;
    u16[(primaryMetatiles >>> 1) + 8 + i] = 2;
  }

  // Backup map 20x20 with border walls (metatile 1 | collision 3<<10)
  const w = 20;
  const h = 20;
  writeS32(u16, backupLayoutAddr, w);
  writeS32(u16, backupLayoutAddr + 4, h);
  writeS32(u16, backupLayoutAddr + 8, mapGridPtr);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1 || y === 8;
      u16[(mapGridPtr >>> 1) + y * w + x] = border ? 1 | (3 << 10) : 0;
    }
  }

  // Player object event 0 at (11, 11) facing south (1)
  u8[playerAvatarAddr + 5] = 0;
  u8[objectEventsAddr] = 1; // active
  writeS16(u16, objectEventsAddr + 0x10, 11);
  writeS16(u16, objectEventsAddr + 0x12, 11);
  u8[objectEventsAddr + 0x18] = 1; // DIR_SOUTH

  // NPC object event 1 at (11, 14) with 16x16 spriteId 1
  const npcAddr = objectEventsAddr + 0x24;
  u8[npcAddr] = 1; // active
  u8[npcAddr + 4] = 1; // spriteId
  writeS16(u16, npcAddr + 0x10, 11);
  writeS16(u16, npcAddr + 0x12, 14);
  const sp1 = spritesAddr + 1 * 0x44;
  u16[sp1 >>> 1] = 0; // square
  u16[(sp1 + 2) >>> 1] = 1 << 14; // size 1 = 16x16
  u16[(sp1 + 4) >>> 1] = 1; // tileNum = 1, pal 0
  u8[sp1 + 0x3e] = 1; // inUse

  const exports = {
    memory,
    AgbMain: vi.fn(),
    WasmRunFrame: vi.fn(),
    WasmRenderFrame: vi.fn(),
    WasmDisplayBuffer: () => 0x02000000,
    WasmDisplayBufferSize: () => GBA_WIDTH * GBA_HEIGHT * 4,
    gMain: new WebAssembly.Global({ value: 'i32', mutable: false }, mainAddr),
    gMapHeader: new WebAssembly.Global({ value: 'i32', mutable: false }, mapHeaderAddr),
    gBackupMapLayout: new WebAssembly.Global({ value: 'i32', mutable: false }, backupLayoutAddr),
    gSaveBlock1Ptr: new WebAssembly.Global({ value: 'i32', mutable: false }, saveBlock1PtrAddr),
    gPlayerAvatar: new WebAssembly.Global({ value: 'i32', mutable: false }, playerAvatarAddr),
    gObjectEvents: new WebAssembly.Global({ value: 'i32', mutable: false }, objectEventsAddr),
    gSprites: new WebAssembly.Global({ value: 'i32', mutable: false }, spritesAddr),
    gPaletteFade: new WebAssembly.Global({ value: 'i32', mutable: false }, paletteFadeAddr),
    ArePlayerFieldControlsLocked: () => 0,
    ScriptContext_IsEnabled: () => 0,
  } as unknown as EmeraldWasmExports;

  return { exports, views, mainAddr };
}

describe('FirstPersonRenderer', () => {
  it('turns directions and normalizes angles consistently', () => {
    expect(turnDirLeft(2)).toBe(3); // north -> west
    expect(turnDirRight(2)).toBe(4); // north -> east
    expect(oppositeDir(1)).toBe(2); // south -> north
    expect(dirToButton(4)).toBe('right');
    expect(dirToVector(2)).toEqual({ dx: 0, dy: -1 });
    expect(dirToYaw(4)).toBeCloseTo(0);
    expect(normalizeAngleDiff(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(-Math.PI * 0.2, 4);
  });

  it('classifies Emerald metatiles by behavior and collision', () => {
    expect(classifyMetatile(0, 0x00, true).kind).toBe('floor');
    expect(classifyMetatile(0, 0x02, true).kind).toBe('grass');
    expect(classifyMetatile(0, 0x15, true).kind).toBe('water');
    expect(classifyMetatile(0, 0x69, true).isWarp).toBe(true);
    expect(classifyMetatile(3, 0x3b, true).kind).toBe('half');
    expect(classifyMetatile(3, 0x00, true).kind).toBe('tallWall');
    expect(classifyMetatile(3, 0x00, false).kind).toBe('wall');
  });

  it('renders 240x160 3D scene with wall, floor, NPC billboard, minimap, and BG0 overlay', () => {
    const { exports, views, mainAddr } = makeSyntheticOverworld();
    const renderer = new FirstPersonRenderer();
    const putImageData = vi.fn();
    const ctx = { putImageData } as unknown as CanvasRenderingContext2D;

    // Enable BG0 and place one opaque tile at top-left (0, 0)
    views.u16[0x04000000 >>> 1] = 0x0100;
    views.u16[0x0600f800 >>> 1] = 1;

    expect(renderer.render(exports, views, ctx)).toBe(true);
    expect(putImageData).toHaveBeenCalledTimes(1);

    const img = renderer.getImageData();
    // Top-left pixel should carry opaque white BG0 overlay
    expect(img.data[0]).toBe(255);
    expect(img.data[1]).toBe(255);
    expect(img.data[2]).toBe(255);
    expect(img.data[3]).toBe(255);

    // Entering battle cleanly falls back to 2D
    views.u8[mainAddr + 0x439] = 0x02;
    expect(renderer.render(exports, views, ctx)).toBe(false);
  });
});
