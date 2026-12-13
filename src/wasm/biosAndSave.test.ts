import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cpuFastSet,
  createGbaWasmImports,
  createMemoryViews,
  getWasmMicros,
  registerRamReset,
} from './gbaBios';
import {
  hasValidEmeraldSaveSlot,
  isValidEmeraldSave,
  normalizeSaveForCurrentBuild,
  saveSectorChecksum,
} from './saveMigration';
import {
  GBA_FLASH_BASE,
  GBA_FLASH_SECTOR_SIZE,
  GBA_FLASH_SIZE,
  GBA_KEYINPUT_ADDR,
  GBA_KEY_MASK,
} from './types';

const CURRENT_SECTOR_SIZES = [
  0x0f2c,
  0x0f80, 0x0f80, 0x0f80, 0x0f08,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];

const LEGACY_0F0C_SECTOR_SIZES = [
  0x0f2c,
  0x0f80, 0x0f80, 0x0f80, 0x0f0c,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];

const LEGACY_WASM_SECTOR_SIZES = [
  0x0f08,
  0x0f80, 0x0f80, 0x0f80, 0x0dc4,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];

function writeU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function createSaveWithLayout(
  sectorSizes: readonly number[],
  populate?: (save: Uint8Array, sectorOffset: number, id: number) => void,
): Uint8Array {
  const save = new Uint8Array(GBA_FLASH_SIZE).fill(0xff);
  for (let id = 0; id < 14; id++) {
    const off = id * GBA_FLASH_SECTOR_SIZE;
    save.fill(0, off, off + 0x0ff4);
    populate?.(save, off, id);
    const size = sectorSizes[id];
    const sum = saveSectorChecksum(save, off, size);
    writeU16(save, off + 0x0ff4, id);
    writeU16(save, off + 0x0ff6, sum);
    writeU32(save, off + 0x0ff8, 0x08012025);
    writeU32(save, off + 0x0ffc, 1);
  }
  return save;
}

describe('GBA BIOS TKT-08 & Timer Entropy Shims', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rounds CpuFastSet word counts up to 8-word (32-byte) blocks in copy and fill modes', () => {
    const views = createMemoryViews(new ArrayBuffer(512));
    for (let i = 0; i < 20; i++) {
      views.u32[i] = 0x1000 + i;
    }

    // 1 word requested -> rounds up to 8 words (32 bytes)
    const dst1 = 128;
    views.u32[(dst1 >>> 2) + 8] = 0xdeadbeef;
    cpuFastSet(views, 0, dst1, 1);
    expect(Array.from(views.u32.subarray(dst1 >>> 2, (dst1 >>> 2) + 8))).toEqual([
      0x1000, 0x1001, 0x1002, 0x1003, 0x1004, 0x1005, 0x1006, 0x1007,
    ]);
    expect(views.u32[(dst1 >>> 2) + 8]).toBe(0xdeadbeef);

    // 9 words requested -> rounds up to 16 words (64 bytes)
    const dst2 = 256;
    views.u32[(dst2 >>> 2) + 16] = 0xcafebabe;
    cpuFastSet(views, 0, dst2, 9);
    expect(views.u32[(dst2 >>> 2) + 15]).toBe(0x100f);
    expect(views.u32[(dst2 >>> 2) + 16]).toBe(0xcafebabe);

    // Exact multiple of 8 (8 words) -> copies exactly 8 words
    const dst3 = 384;
    views.u32[(dst3 >>> 2) + 8] = 0x99887766;
    cpuFastSet(views, 0, dst3, 8);
    expect(views.u32[(dst3 >>> 2) + 7]).toBe(0x1007);
    expect(views.u32[(dst3 >>> 2) + 8]).toBe(0x99887766);

    // Fill mode (bit 24) with 3 words -> fills 8 words with src[0]
    const fillDst = 448;
    views.u32[(fillDst >>> 2) + 8] = 0x55443322;
    cpuFastSet(views, 4, fillDst, 0x01000000 | 3);
    expect(Array.from(views.u32.subarray(fillDst >>> 2, (fillDst >>> 2) + 8))).toEqual(
      new Array(8).fill(0x1001),
    );
    expect(views.u32[(fillDst >>> 2) + 8]).toBe(0x55443322);

    // 0 words -> copies nothing
    views.u32[fillDst >>> 2] = 0x12345678;
    cpuFastSet(views, 0, fillDst, 0);
    expect(views.u32[fillDst >>> 2]).toBe(0x12345678);
  });

  it('implements RegisterRamReset safely without clobbering WASM memory below 0x02000000', () => {
    // 256 MiB linear memory covering EWRAM..Flash
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const views = createMemoryViews(memory.buffer);

    // Sentinel bytes in WASM stack/rodata/globals (< 0x02000000), IWRAM BIOS area, KEYINPUT, Flash
    views.u32[0x00500000 >>> 2] = 0xfeedface;
    views.u32[0x01fffffc >>> 2] = 0x13572468;
    views.u32[0x03007ff8 >>> 2] = 0x00000001; // INTR_CHECK
    views.u16[GBA_KEYINPUT_ADDR >>> 1] = GBA_KEY_MASK;
    views.u8[GBA_FLASH_BASE] = 0xab;

    // Populate EWRAM, IWRAM user region, Palette, VRAM, OAM, IO regs
    views.u8[0x02000000] = 0x11;
    views.u8[0x0203ffff] = 0x22;
    views.u8[0x02040000] = 0x33; // Past EWRAM end
    views.u8[0x03000000] = 0x44;
    views.u8[0x03007dff] = 0x55;
    views.u8[0x05000000] = 0x66;
    views.u8[0x050003ff] = 0x77;
    views.u8[0x06000000] = 0x88;
    views.u8[0x06017fff] = 0x99;
    views.u8[0x07000000] = 0xaa;
    views.u8[0x070003ff] = 0xbb;

    // RESET_EWRAM only
    registerRamReset(views, 0x01);
    expect(views.u8[0x02000000]).toBe(0);
    expect(views.u8[0x0203ffff]).toBe(0);
    expect(views.u8[0x02040000]).toBe(0x33);
    expect(views.u8[0x03000000]).toBe(0x44);
    expect(views.u32[0x00500000 >>> 2]).toBe(0xfeedface);
    expect(views.u32[0x01fffffc >>> 2]).toBe(0x13572468);

    // RESET_ALL (0xff): clears IWRAM/PALETTE/VRAM/OAM, sets DISPCNT forced blank, preserves <0x02000000, INTR_CHECK, KEYINPUT, Flash
    registerRamReset(views, 0xff);
    expect(views.u8[0x03000000]).toBe(0);
    expect(views.u8[0x03007dff]).toBe(0);
    expect(views.u32[0x03007ff8 >>> 2]).toBe(0x00000001);
    expect(views.u8[0x05000000]).toBe(0);
    expect(views.u8[0x050003ff]).toBe(0);
    expect(views.u8[0x06000000]).toBe(0);
    expect(views.u8[0x06017fff]).toBe(0);
    expect(views.u8[0x07000000]).toBe(0);
    expect(views.u8[0x070003ff]).toBe(0);
    expect(views.u16[0x04000000 >>> 1]).toBe(0x0080);
    expect(views.u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    expect(views.u8[GBA_FLASH_BASE]).toBe(0xab);
    expect(views.u32[0x00500000 >>> 2]).toBe(0xfeedface);
    expect(views.u32[0x01fffffc >>> 2]).toBe(0x13572468);

    // Small buffer guard (must not throw)
    const tiny = createMemoryViews(new ArrayBuffer(256));
    tiny.u8[0] = 0x7f;
    registerRamReset(tiny, 0xff);
    expect(tiny.u8[0]).toBe(0x7f);
  });

  it('provides WasmGetMicros as unsigned 32-bit microseconds and dispatches new BIOS imports', () => {
    vi.spyOn(performance, 'now').mockReturnValue(4294967.2975); // 4294967297.5 us -> floor & u32 wrap = 1
    expect(getWasmMicros()).toBe(1);

    const views = createMemoryViews(new ArrayBuffer(256));
    views.u32[0] = 0x11223344;
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([
      { module: 'env', name: 'CpuFastSet', kind: 'function' },
      { module: 'env', name: 'RegisterRamReset', kind: 'function' },
      { module: 'env', name: 'WasmGetMicros', kind: 'function' },
    ]);
    const imports = createGbaWasmImports({} as WebAssembly.Module, () => views);
    const env = imports.env as Record<string, (...args: number[]) => number>;

    env.CpuFastSet(0, 64, 0x01000000 | 1);
    expect(views.u32[(64 >>> 2) + 7]).toBe(0x11223344);
    expect(env.WasmGetMicros()).toBe(1);
    expect(env.RegisterRamReset(0x01)).toBe(0);

    // Date.now() fallback when performance is unavailable
    vi.stubGlobal('performance', undefined);
    vi.spyOn(Date, 'now').mockReturnValue(4294968); // 4294968000 us -> mod 2^32 = 704
    expect(getWasmMicros()).toBe(704);
    vi.unstubAllGlobals();
  });
});

describe('Emerald Save Migration & Vanilla Sector 4 Alignment (TKT-08)', () => {
  it('validates 0x0f08 sector 4 saves even when trailing bytes [0x0f08..0x0f0b] are non-zero', () => {
    const save = createSaveWithLayout(CURRENT_SECTOR_SIZES, (buf, off, id) => {
      if (id === 4) {
        buf[off + 0x0f07] = 0x5a; // last valid byte of SaveBlock1 (0x3d87)
        // Non-zero trailing bytes outside 0x0f08 (must NOT be part of checksum)
        buf[off + 0x0f08] = 0xaa;
        buf[off + 0x0f09] = 0xbb;
        buf[off + 0x0f0a] = 0xcc;
        buf[off + 0x0f0b] = 0xdd;
      }
    });

    expect(hasValidEmeraldSaveSlot(save, 0, CURRENT_SECTOR_SIZES)).toBe(true);
    expect(isValidEmeraldSave(save)).toBe(true);
    expect(normalizeSaveForCurrentBuild(save)).toBe(save);
  });

  it('normalizes legacy 0x0f0c-checksummed sector 4 saves to vanilla 0x0f08 layout', () => {
    const legacy0f0c = createSaveWithLayout(LEGACY_0F0C_SECTOR_SIZES, (buf, off, id) => {
      if (id === 4) {
        buf[off + 0x0f07] = 0x42;
        buf[off + 0x0f08] = 0x11;
        buf[off + 0x0f09] = 0x22;
      }
    });

    // Not valid under 0x0f08 yet because [0x0f08..0x0f09] skewed the 0x0f0c checksum
    expect(hasValidEmeraldSaveSlot(legacy0f0c, 0, CURRENT_SECTOR_SIZES)).toBe(false);

    const normalized = normalizeSaveForCurrentBuild(legacy0f0c);
    expect(normalized).not.toBeNull();
    expect(hasValidEmeraldSaveSlot(normalized!, 0, CURRENT_SECTOR_SIZES)).toBe(true);
    expect(normalized![4 * GBA_FLASH_SECTOR_SIZE + 0x0f07]).toBe(0x42);
    expect(normalized![4 * GBA_FLASH_SECTOR_SIZE + 0x0f08]).toBe(0);
  });

  it('migrates legacy WASM saves into 0x0f08 sector 4 with exact SaveBlock1 tail alignment', () => {
    const legacySave = createSaveWithLayout(LEGACY_WASM_SECTOR_SIZES, (buf, off, id) => {
      if (id === 0) {
        // Legacy encryption key at 0x0a8 != current offset 0x0ac
        writeU32(buf, off + 0x0a8, 0x00001234);
      } else if (id === 1) {
        // Encrypted money at 0x490: 5000 ^ 0x1234
        writeU32(buf, off + 0x490, 5000 ^ 0x00001234);
        // Empty bag slots across all 5 pockets with encrypted qty = 0 ^ 0x1234
        for (const [pocketOff, count] of [
          [0x560, 30],
          [0x5d8, 30],
          [0x650, 16],
          [0x690, 64],
          [0x790, 46],
        ] as const) {
          for (let slot = 0; slot < count; slot++) {
            writeU16(buf, off + pocketOff + slot * 4 + 2, 0x1234);
          }
        }
      } else if (id === 4) {
        // Legacy offset 0x3098 = sector 4 offset 0x0218 -> migrates to SaveBlock1 0x31dc = sector 4 offset 0x035c
        buf[off + 0x0218] = 0x7e;
        // Legacy last byte 0x3c43 = sector 4 offset 0x0dc3 -> migrates to SaveBlock1 0x3d87 = sector 4 offset 0x0f07
        buf[off + 0x0dc3] = 0x9b;
      }
    });

    const migrated = normalizeSaveForCurrentBuild(legacySave);
    expect(migrated).not.toBeNull();
    expect(hasValidEmeraldSaveSlot(migrated!, 0, CURRENT_SECTOR_SIZES)).toBe(true);
    expect(migrated![4 * GBA_FLASH_SECTOR_SIZE + 0x035c]).toBe(0x7e);
    expect(migrated![4 * GBA_FLASH_SECTOR_SIZE + 0x0f07]).toBe(0x9b);
  });
});
