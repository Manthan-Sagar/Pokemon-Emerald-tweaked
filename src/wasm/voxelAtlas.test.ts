import { beforeEach, describe, expect, it } from 'vitest';
import { GBA_HEIGHT, GBA_WIDTH, type WasmMemoryViews } from './types';
import {
  decodeBg0Overlay,
  decodeLiveObjectSprites,
  PLTT_BG_BASE,
  REG_BG0CNT,
  REG_DISPCNT,
  VRAM_BG_BASE,
  VRAM_OBJ_BASE,
} from './voxelAtlas';
import type { EmeraldWasmExports } from './types';

const WIN0H = 0x04000040;
const WIN1H = 0x04000042;
const WIN0V = 0x04000044;
const WIN1V = 0x04000046;
const WININ = 0x04000048;
const WINOUT = 0x0400004a;
const SCREEN_BASE = VRAM_BG_BASE + 31 * 0x0800;
const RED = 0xff0000ff;

describe('decodeBg0Overlay window masking', () => {
  const memory = new ArrayBuffer(VRAM_BG_BASE + 0x10000);
  const views: WasmMemoryViews = {
    u8: new Uint8Array(memory),
    u16: new Uint16Array(memory),
    u32: new Uint32Array(memory),
  };
  const palette = new Uint32Array(256);
  const pixels = new Uint32Array(GBA_WIDTH * GBA_HEIGHT);

  function write16(address: number, value: number): void {
    views.u16[address >>> 1] = value;
  }

  function pixel(x: number, y: number): number {
    return pixels[y * GBA_WIDTH + x];
  }

  beforeEach(() => {
    views.u16.fill(0, REG_DISPCNT >>> 1, (WINOUT >>> 1) + 1);
    write16(REG_DISPCNT, 0x0100);
    write16(REG_BG0CNT, 31 << 8);
    write16(PLTT_BG_BASE + 2, 0x001f);
    write16(SCREEN_BASE, 0);
    views.u8.fill(0x11, VRAM_BG_BASE, VRAM_BG_BASE + 32);
    pixels.fill(0xffffffff);
  });

  it.each([0x0100, 0x8100])('draws the full screen without a rectangular window (DISPCNT %i)', (dispcnt) => {
    write16(REG_DISPCNT, dispcnt);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixels.every((color) => color === RED)).toBe(true);
  });

  it('draws BG0 only inside WIN0 with inclusive starts and exclusive ends', () => {
    write16(REG_DISPCNT, 0x2100);
    write16(WIN0H, (3 << 8) | 12);
    write16(WIN0V, (5 << 8) | 17);
    write16(WININ, 1);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixel(3, 5)).toBe(RED);
    expect(pixel(11, 16)).toBe(RED);
    expect(pixel(2, 5)).toBe(0);
    expect(pixel(12, 5)).toBe(0);
    expect(pixel(3, 4)).toBe(0);
    expect(pixel(3, 17)).toBe(0);
  });

  it('returns false when WIN0 exposes only transparent tiles', () => {
    write16(REG_DISPCNT, 0x2100);
    write16(WIN0H, 8);
    write16(WIN0V, 8);
    write16(WININ, 1);
    write16(SCREEN_BASE, 1);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(false);
    expect(pixels.every((color) => color === 0)).toBe(true);
  });

  it('punches out WIN0 when only WINOUT enables BG0', () => {
    write16(REG_DISPCNT, 0x2100);
    write16(WIN0H, (4 << 8) | 16);
    write16(WIN0V, (8 << 8) | 24);
    write16(WINOUT, 1);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixel(4, 8)).toBe(0);
    expect(pixel(15, 23)).toBe(0);
    expect(pixel(3, 8)).toBe(RED);
    expect(pixel(16, 8)).toBe(RED);
    expect(pixel(4, 7)).toBe(RED);
    expect(pixel(4, 24)).toBe(RED);
  });

  it('uses WIN0 over WIN1 in overlapping regions', () => {
    write16(REG_DISPCNT, 0x6100);
    write16(WIN0H, (4 << 8) | 16);
    write16(WIN0V, (4 << 8) | 16);
    write16(WIN1H, (8 << 8) | 24);
    write16(WIN1V, (8 << 8) | 24);
    write16(WININ, 0x0100);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixel(8, 8)).toBe(0);
    expect(pixel(16, 8)).toBe(RED);
    expect(pixel(8, 16)).toBe(RED);
    expect(pixel(24, 8)).toBe(0);
  });

  it('wraps a WIN1 range across both screen edges on each axis', () => {
    write16(REG_DISPCNT, 0x4100);
    write16(WIN1H, (230 << 8) | 10);
    write16(WIN1V, (150 << 8) | 6);
    write16(WININ, 0x0100);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixel(9, 5)).toBe(RED);
    expect(pixel(230, 5)).toBe(RED);
    expect(pixel(9, 150)).toBe(RED);
    expect(pixel(230, 150)).toBe(RED);
    expect(pixel(10, 5)).toBe(0);
    expect(pixel(229, 5)).toBe(0);
    expect(pixel(9, 6)).toBe(0);
    expect(pixel(9, 149)).toBe(0);
  });

  it.each([
    [0, GBA_HEIGHT],
    [GBA_WIDTH, 0],
    [(12 << 8) | 12, GBA_HEIGHT],
    [GBA_WIDTH, (12 << 8) | 12],
  ])('falls back to WINOUT when either WIN0 range is closed (%i, %i)', (horizontal, vertical) => {
    write16(REG_DISPCNT, 0x2100);
    write16(WIN0H, horizontal);
    write16(WIN0V, vertical);
    write16(WININ, 1);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(false);
    expect(pixels.every((color) => color === 0)).toBe(true);

    write16(WININ, 0);
    write16(WINOUT, 1);

    expect(decodeBg0Overlay(views, palette, pixels)).toBe(true);
    expect(pixels.every((color) => color === RED)).toBe(true);
  });
});

describe('decodeLiveObjectSprites graphicsId and facingDir', () => {
  it('reads graphicsId from offset 0x05 and facingDir from offset 0x18 low nibble', () => {
    const objectEventsAddr = 0x2000;
    const spritesAddr = 0x3000;
    const memory = new ArrayBuffer(VRAM_OBJ_BASE + 0x4000);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(memory),
      u16: new Uint16Array(memory),
      u32: new Uint32Array(memory),
    };
    const exports = {
      gObjectEvents: new WebAssembly.Global({ value: 'i32', mutable: false }, objectEventsAddr),
      gSprites: new WebAssembly.Global({ value: 'i32', mutable: false }, spritesAddr),
    } as unknown as EmeraldWasmExports;

    // Populate one active, visible object event (GIRL_3 = 14, facing EAST = 4 with movementDir = 2 in high nibble).
    views.u8[objectEventsAddr + 0x00] = 0x01; // active
    views.u8[objectEventsAddr + 0x04] = 0; // spriteId
    views.u8[objectEventsAddr + 0x05] = 14; // graphicsId
    views.u8[objectEventsAddr + 0x08] = 3; // localId
    views.u8[objectEventsAddr + 0x0b] = 3; // elevation
    views.u16[(objectEventsAddr + 0x10) >>> 1] = 16; // currentCoords.x
    views.u16[(objectEventsAddr + 0x12) >>> 1] = 11; // currentCoords.y
    views.u8[objectEventsAddr + 0x18] = 0x24; // facingDir=4 (low nibble), movementDir=2 (high nibble)

    // Matching inUse sprite (16x16 square, tile 0, palette 0)
    views.u16[(spritesAddr + 0) >>> 1] = 0;
    views.u16[(spritesAddr + 2) >>> 1] = 1 << 14; // 16x16
    views.u16[(spritesAddr + 4) >>> 1] = 0;
    views.u8[spritesAddr + 0x3e] = 0x01; // inUse
    views.u8.fill(0x11, VRAM_OBJ_BASE, VRAM_OBJ_BASE + 32);

    const objPalette = new Uint32Array(256).fill(0xff112233);
    const atlas = new Uint32Array(512 * 256);
    const smooth = new Map<number, { x: number; z: number }>();

    const result = decodeLiveObjectSprites(exports, views, objPalette, atlas, smooth, 15);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].graphicsId).toBe(14);
    expect(result.entries[0].facingDir).toBe(4);
    expect(result.entries[0].localId).toBe(3);
  });
});
