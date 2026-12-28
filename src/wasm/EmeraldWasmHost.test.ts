import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmeraldWasmHost, formatWasmSpeed } from './EmeraldWasmHost';
import {
  WASM_MUTE_STORAGE_KEY,
  parseMidiBytes,
  parseWavBytes,
} from './WasmAudioEngine';
import {
  arcTan2,
  bgAffineSet,
  copyOamMatrices,
  cpuCopy,
  createGbaWasmImports,
  createMemoryViews,
  lz77UnComp,
  memcmpBytes,
  objAffineSet,
  readCString,
  rlUnComp,
  strcmpBytes,
  writeS16,
  writeS32,
} from './gbaBios';
import {
  WASM_SAVE_STORAGE_KEY,
  base64ToBytes,
  bytesToBase64,
  hasValidEmeraldSaveSlot,
  hashBytes,
  isValidEmeraldSave,
  normalizeSaveForCurrentBuild,
  saveSectorChecksum,
} from './saveMigration';
import {
  GBA_FLASH_BASE,
  GBA_FLASH_SECTOR_SIZE,
  GBA_FLASH_SIZE,
  GBA_HEIGHT,
  GBA_KEYINPUT_ADDR,
  GBA_KEY_MASK,
  GBA_WIDTH,
  WASM_BUTTON_BITS,
} from './types';

function createValidVanillaEmeraldSave(): Uint8Array {
  const save = new Uint8Array(GBA_FLASH_SIZE).fill(0xff);
  const sectorSizes = [
    0x0f2c,
    0x0f80, 0x0f80, 0x0f80, 0x0f08,
    0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
  ];
  for (let id = 0; id < 14; id++) {
    const off = id * GBA_FLASH_SECTOR_SIZE;
    save.fill(0, off, off + 0x0ff4);
    if (id === 0) {
      save[off] = 0xbb; // player name byte
      save[off + 0x00a] = 0x34;
      save[off + 0x00b] = 0x12; // trainerId
    }
    const size = sectorSizes[id];
    const sum = saveSectorChecksum(save, off, size);
    // id @ 0x0ff4, checksum @ 0x0ff6, signature @ 0x0ff8 (0x08012025)
    save[off + 0x0ff4] = id & 0xff;
    save[off + 0x0ff5] = (id >> 8) & 0xff;
    save[off + 0x0ff6] = sum & 0xff;
    save[off + 0x0ff7] = (sum >> 8) & 0xff;
    save[off + 0x0ff8] = 0x25;
    save[off + 0x0ff9] = 0x20;
    save[off + 0x0ffa] = 0x01;
    save[off + 0x0ffb] = 0x08;
  }
  return save;
}

describe('GBA BIOS & memory shims for pokeemerald.wasm', () => {
  it('decompresses GBA LZ77 payloads including back-references', () => {
    const views = createMemoryViews(new ArrayBuffer(256));
    const src = 0;
    const dst = 64;
    // Header: magic 0x10 + 6-byte uncompressed size (6)
    // Flags: 0b00010000 -> literal, literal, literal, back-ref (disp=3, len=3), ...
    views.u8.set([0x10, 0x06, 0x00, 0x00, 0x10, 0x41, 0x42, 0x43, 0x00, 0x02], src);
    lz77UnComp(views, src, dst);
    expect(Array.from(views.u8.subarray(dst, dst + 6))).toEqual([
      0x41, 0x42, 0x43, 0x41, 0x42, 0x43,
    ]);
  });

  it('decompresses GBA Run-Length (RL) payloads with raw and compressed runs', () => {
    const views = createMemoryViews(new ArrayBuffer(256));
    const src = 0;
    const dst = 64;
    // Size = 6: raw 2 bytes [0xaa, 0xbb], then compressed 4 bytes of 0xcc (0x80 | 1)
    views.u8.set([0x30, 0x06, 0x00, 0x00, 0x01, 0xaa, 0xbb, 0x81, 0xcc], src);
    rlUnComp(views, src, dst);
    expect(Array.from(views.u8.subarray(dst, dst + 6))).toEqual([
      0xaa, 0xbb, 0xcc, 0xcc, 0xcc, 0xcc,
    ]);
  });

  it('supports CpuSet copy and fill modes', () => {
    const views = createMemoryViews(new ArrayBuffer(256));
    views.u32[0] = 0x11223344;
    views.u32[1] = 0x55667788;
    cpuCopy(views, 0, 32, 2, 4, false);
    expect(views.u32[8]).toBe(0x11223344);
    expect(views.u32[9]).toBe(0x55667788);

    cpuCopy(views, 0, 64, 3, 4, true);
    expect([views.u32[16], views.u32[17], views.u32[18]]).toEqual([
      0x11223344, 0x11223344, 0x11223344,
    ]);
  });

  it('computes identity BgAffineSet and ObjAffineSet matrices and copies OAM matrices', () => {
    const views = createMemoryViews(new ArrayBuffer(1024));
    // BgAffineSet: texX=0x1000, texY=0x2000, scrX=10, scrY=20, sx=256, sy=256, rot=0
    writeS32(views.u16, 0, 0x1000);
    writeS32(views.u16, 4, 0x2000);
    writeS16(views.u16, 8, 10);
    writeS16(views.u16, 10, 20);
    writeS16(views.u16, 12, 256);
    writeS16(views.u16, 14, 256);
    writeS16(views.u16, 16, 0);
    bgAffineSet(views, 0, 64, 1);
    expect((views.u16[64 >>> 1] << 16) >> 16).toBe(256);
    expect((views.u16[70 >>> 1] << 16) >> 16).toBe(256);
    expect(views.u32[72 >>> 2]).toBe(0x1000 - 10 * 256);
    expect(views.u32[76 >>> 2]).toBe(0x2000 - 20 * 256);

    // ObjAffineSet identity
    writeS16(views.u16, 128, 256);
    writeS16(views.u16, 130, 256);
    writeS16(views.u16, 132, 0);
    objAffineSet(views, 128, 192, 1, 2);
    expect(views.u16[192 >>> 1]).toBe(256);
    expect(views.u16[198 >>> 1]).toBe(256);

    // copyOamMatrices: active sprites=4, OAM limit=5 (entry 4 gets dummy), 4 affine params (entries 0..3)
    views.u16.set([1, 2, 3, 4], 256 >>> 1);
    views.u32[320 >>> 2] = 0xdeadbeef;
    views.u32[324 >>> 2] = 0xcafebabe;
    copyOamMatrices(views, 256, 384, 320, 4, 5, 4);
    expect(views.u32[(384 + 32) >>> 2]).toBe(0xdeadbeef);
    expect(views.u32[(384 + 36) >>> 2]).toBe(0xcafebabe);
    expect(views.u16[(384 + 6) >>> 1]).toBe(1);
    expect(views.u16[(384 + 14) >>> 1]).toBe(2);
    expect(views.u16[(384 + 22) >>> 1]).toBe(3);
    expect(views.u16[(384 + 30) >>> 1]).toBe(4);
  });

  it('reads null-terminated C strings and computes ArcTan2, memcmp, and ASCII strcmp', () => {
    const views = createMemoryViews(new ArrayBuffer(64));
    views.u8.set([69, 77, 69, 82, 65, 76, 68, 0, 88], 4);
    expect(readCString(views.u8, 4)).toBe('EMERALD');

    // GBA ArcTan2(x, y): 0=0, +y=0x4000, -x=0x8000, -y=0xc000
    expect(arcTan2(10, 0)).toBe(0);
    expect(arcTan2(0, 10)).toBe(0x4000);
    expect(arcTan2(-10, 0)).toBe(0x8000);
    expect(arcTan2(0, -10)).toBe(0xc000);
    // 16-bit sign extension check (0xffff == -1)
    expect(arcTan2(0xffff, 0)).toBe(0x8000);

    // memcmp compares unsigned bytes up to n
    views.u8.set([1, 2, 3, 200], 16);
    views.u8.set([1, 2, 4, 10], 24);
    expect(memcmpBytes(views.u8, 16, 24, 2)).toBe(0);
    expect(memcmpBytes(views.u8, 16, 24, 3)).toBeLessThan(0);
    expect(memcmpBytes(views.u8, 24, 16, 3)).toBeGreaterThan(0);

    // strcmp uses ASCII unsigned byte ordering ('a' = 97 > 'B' = 66)
    views.u8.set([97, 0], 32); // "a"
    views.u8.set([66, 0], 40); // "B"
    expect(strcmpBytes(views.u8, 32, 40)).toBeGreaterThan(0);
    expect(strcmpBytes(views.u8, 40, 32)).toBeLessThan(0);
    expect(strcmpBytes(views.u8, 32, 32)).toBe(0);
  });

  it('dispatches SoftReset, ArcTan2, memcmp, and strcmp through WASM imports', () => {
    const views = createMemoryViews(new ArrayBuffer(64));
    views.u8.set([97, 0], 0);
    views.u8.set([66, 0], 8);
    const onSoftReset = vi.fn();
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([
      { module: 'env', name: 'ArcTan2', kind: 'function' },
      { module: 'env', name: 'memcmp', kind: 'function' },
      { module: 'env', name: 'strcmp', kind: 'function' },
      { module: 'env', name: 'SoftReset', kind: 'function' },
    ]);
    const imports = createGbaWasmImports({} as WebAssembly.Module, () => views, {
      onSoftReset,
    });
    const env = imports.env as Record<string, (...args: number[]) => number>;
    expect(env.ArcTan2(0, 10)).toBe(0x4000);
    expect(env.memcmp(0, 8, 1)).toBeGreaterThan(0);
    expect(env.strcmp(0, 8)).toBeGreaterThan(0);
    env.SoftReset(0xff);
    expect(onSoftReset).toHaveBeenCalledWith(0xff);
    vi.restoreAllMocks();
  });

  it('parses SMF MIDI tempo, loop markers, and 8-bit PCM WAV samples', () => {
    // Minimal SMF Type 0: MThd (6 bytes: fmt=0, tracks=1, tpqn=24)
    // Track: tempo 120 BPM (500000us), Marker "[", Prog 80, NoteOn C4, NoteOff C4, Marker "]"
    const trackData = [
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // tempo 500000
      0x00, 0xff, 0x06, 0x01, 0x5b,             // marker "["
      0x00, 0xc0, 80,                           // prog 80 (square)
      0x00, 0x90, 60, 100,                      // note on C4
      0x18, 0x80, 60, 0,                        // delta 24 (0.5s), note off C4
      0x00, 0xff, 0x06, 0x01, 0x5d,             // marker "]"
      0x00, 0xff, 0x2f, 0x00,                   // end of track
    ];
    const midiBytes = new Uint8Array([
      0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x00, 0x18,
      0x4d, 0x54, 0x72, 0x6b, 0x00, 0x00, 0x00, trackData.length,
      ...trackData,
    ]);
    const parsedMidi = parseMidiBytes(midiBytes);
    expect(parsedMidi.notes).toHaveLength(1);
    expect(parsedMidi.notes[0].midiNote).toBe(60);
    expect(parsedMidi.notes[0].program).toBe(80);
    expect(parsedMidi.notes[0].durSec).toBeCloseTo(0.5, 2);
    expect(parsedMidi.loopStartSec).toBeCloseTo(0, 3);
    expect(parsedMidi.loopEndSec).toBeCloseTo(0.5, 2);

    // Minimal 8-bit mono 10512 Hz WAV
    const wavBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 40, 0, 0, 0, // RIFF
      0x57, 0x41, 0x56, 0x45,              // WAVE
      0x66, 0x6d, 0x74, 0x20, 16, 0, 0, 0, // fmt
      1, 0, 1, 0,                          // PCM, 1 ch
      0x10, 0x29, 0x00, 0x00,              // 10512 Hz
      0x10, 0x29, 0x00, 0x00,              // byte rate
      1, 0, 8, 0,                          // align=1, 8 bits
      0x64, 0x61, 0x74, 0x61, 4, 0, 0, 0,  // data (4 bytes)
      0, 128, 255, 128,
    ]);
    const parsedWav = parseWavBytes(wavBytes);
    expect(parsedWav.sampleRate).toBe(10512);
    expect(parsedWav.samples.length).toBe(4);
    expect(parsedWav.samples[0]).toBeCloseTo(-1, 2);
    expect(parsedWav.samples[1]).toBeCloseTo(0, 2);
    expect(parsedWav.samples[2]).toBeCloseTo(127 / 128, 2);
  });
});

describe('Emerald 128 KiB Flash save validation & normalization', () => {
  it('validates vanilla Emerald .sav slot checksums and rejects corrupted saves', () => {
    const save = createValidVanillaEmeraldSave();
    expect(hasValidEmeraldSaveSlot(save, 0, [
      0x0f2c, 0x0f80, 0x0f80, 0x0f80, 0x0f08, 0x0f80, 0x0f80,
      0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
    ])).toBe(true);
    expect(normalizeSaveForCurrentBuild(save)).not.toBeNull();

    const corrupted = new Uint8Array(save);
    corrupted[0] ^= 0xff;
    expect(isValidEmeraldSave(corrupted)).toBe(false);
    expect(normalizeSaveForCurrentBuild(corrupted)).toBeNull();
  });

  it('round-trips Flash bytes through base64 and FNV-1a hash', () => {
    const raw = new Uint8Array(GBA_FLASH_SIZE);
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 31) & 0xff;
    const encoded = bytesToBase64(raw);
    const decoded = base64ToBytes(encoded);
    expect(decoded.length).toBe(GBA_FLASH_SIZE);
    expect(hashBytes(decoded)).toBe(hashBytes(raw));
  });
});

describe('EmeraldWasmHost lifecycle, input, speed, and Flash save persistence', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.innerHTML = '';
    const win = window as unknown as Record<string, unknown>;
    delete win.__EMERALD_WASM__;
    delete win.pokeemerald;
  });

  it('boots, maps KEYINPUT bits, renders 240x160 frames, and validates uploaded .sav files', async () => {
    // 4096 pages = 256 MiB virtual address space covering 0x0e000000 Flash
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const u8 = new Uint8Array(memory.buffer);
    const u16 = new Uint16Array(memory.buffer);
    const displayPtr = 0x02000000;
    const displaySize = GBA_WIDTH * GBA_HEIGHT * 4;
    const observedKeys: number[] = [];

    const agbMain = vi.fn();
    const setRtc = vi.fn();
    let audioCount = 1;
    const audioPtr = 0x02001000;
    // Event: SONG_START (1), songId=351, player=0, frames=0
    u16[audioPtr >>> 1] = 1;
    u16[(audioPtr >>> 1) + 1] = 351;
    u16[(audioPtr >>> 1) + 2] = 0;
    u16[(audioPtr >>> 1) + 3] = 0;

    const runFrame = vi.fn(() => {
      observedKeys.push(u16[GBA_KEYINPUT_ADDR >>> 1]);
    });
    const renderFrame = vi.fn(() => {
      u8[displayPtr] = 0x12;
      u8[displayPtr + 3] = 0xff;
    });

    const fakeModule = {} as WebAssembly.Module;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(1024),
      json: async () => ({ songs: [], cries: [] }),
    } as Response);
    vi.spyOn(WebAssembly, 'compile').mockResolvedValue(fakeModule);
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([]);
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async () => ({
      exports: {
        memory,
        AgbMain: agbMain,
        WasmRunFrame: runFrame,
        WasmRenderFrame: renderFrame,
        WasmDisplayBuffer: () => displayPtr,
        WasmDisplayBufferSize: () => displaySize,
        WasmSetRtcTime: setRtc,
        WasmAudioEventCount: () => audioCount,
        WasmAudioEventPtr: () => audioPtr,
        WasmAudioClearEvents: () => {
          audioCount = 0;
        },
      },
    })) as unknown as typeof WebAssembly.instantiate);

    if (typeof globalThis.ImageData === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).ImageData = class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      };
    }

    const putImageData = vi.fn();
    const canvas = {
      width: GBA_WIDTH,
      height: GBA_HEIGHT,
      getContext: () => ({
        imageSmoothingEnabled: true,
        putImageData,
      }),
    } as unknown as HTMLCanvasElement;

    const statuses: string[] = [];
    const host = new EmeraldWasmHost({
      canvas,
      storage: localStorage,
      onStatus: (s) => statuses.push(s),
    });

    await host.start();
    expect(agbMain).toHaveBeenCalledTimes(1);
    expect(setRtc).toHaveBeenCalledTimes(1);
    expect(audioCount).toBe(0);
    expect(putImageData).toHaveBeenCalled();
    expect(statuses.some((s) => s.includes('Pokémon Emerald'))).toBe(true);

    // Mute preference toggles and persists
    expect(host.isMuted()).toBe(false);
    expect(host.toggleMute()).toBe(true);
    expect(localStorage.getItem(WASM_MUTE_STORAGE_KEY)).toBe('1');
    expect(host.toggleMute()).toBe(false);
    expect(localStorage.getItem(WASM_MUTE_STORAGE_KEY)).toBe('0');

    // Pressing A clears bit 0 in active-low KEYINPUT and stays held after runFrames(1)
    host.setButton('a', true);
    host.runFrames(1);
    expect(observedKeys[0]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);
    host.setButton('a', false);

    // Speed clamping and formatting
    expect(formatWasmSpeed(0.5)).toBe('0.5x');
    expect(formatWasmSpeed(2)).toBe('2.0x');
    expect(formatWasmSpeed(Infinity)).toBe('unlimited');
    host.setSpeed(2);
    expect(host.getSpeed()).toBe(2);
    host.toggleUnlimitedSpeed();
    expect(host.getSpeed()).toBe(Infinity);
    host.toggleUnlimitedSpeed();
    expect(host.getSpeed()).toBe(2);

    // Reject wrong-size or invalid .sav uploads
    const wrongSize = await host.uploadSave(new Uint8Array(1024));
    expect(wrongSize.ok).toBe(false);
    const badSave = await host.uploadSave(new Uint8Array(GBA_FLASH_SIZE).fill(0x00));
    expect(badSave.ok).toBe(false);

    // Valid vanilla Emerald .sav uploads cleanly and populates Flash
    const validSave = createValidVanillaEmeraldSave();
    const okSave = await host.uploadSave(validSave);
    expect(okSave.ok).toBe(true);
    expect(u8[GBA_FLASH_BASE]).toBe(0xbb);
    expect(localStorage.getItem(WASM_SAVE_STORAGE_KEY)).toBeTruthy();

    // Reset clears storage & erases Flash to 0xff
    await host.resetSave();
    expect(localStorage.getItem(WASM_SAVE_STORAGE_KEY)).toBeNull();
    expect(host.getFlashBytes()[0]).toBe(0xff);

    host.stop();
  });

  it('halts remaining frames and reboots cleanly when SoftReset is triggered mid-batch', async () => {
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const u8 = new Uint8Array(memory.buffer);
    const displayPtr = 0x02000000;
    const displaySize = GBA_WIDTH * GBA_HEIGHT * 4;

    const agbMain = vi.fn();
    let softResetCb: ((resetFlags: number) => void) | undefined;
    let frameTicks = 0;
    const runFrame = vi.fn(() => {
      frameTicks++;
      if (frameTicks === 2) {
        u8[GBA_FLASH_BASE] = 0x42;
        softResetCb?.(0xff);
      }
    });

    const fakeModule = {} as WebAssembly.Module;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(1024),
      json: async () => ({ songs: [], cries: [] }),
    } as Response);
    vi.spyOn(WebAssembly, 'compile').mockResolvedValue(fakeModule);
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([
      { module: 'env', name: 'SoftReset', kind: 'function' },
    ]);
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async (
      _mod: WebAssembly.Module,
      importsObj?: WebAssembly.Imports,
    ) => {
      const env = (importsObj as { env?: { SoftReset?: (flags: number) => number } } | undefined)?.env;
      softResetCb = env?.SoftReset;
      return {
        exports: {
          memory,
          AgbMain: agbMain,
          WasmRunFrame: runFrame,
          WasmRenderFrame: vi.fn(),
          WasmDisplayBuffer: () => displayPtr,
          WasmDisplayBufferSize: () => displaySize,
        },
      };
    }) as unknown as typeof WebAssembly.instantiate);

    if (typeof globalThis.ImageData === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).ImageData = class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      };
    }

    const canvas = {
      width: GBA_WIDTH,
      height: GBA_HEIGHT,
      getContext: () => ({
        imageSmoothingEnabled: true,
        putImageData: vi.fn(),
      }),
    } as unknown as HTMLCanvasElement;

    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();
    expect(agbMain).toHaveBeenCalledTimes(1);

    // Ask for 10 frames; SoftReset fires on frame 2, so frames 3..10 must not execute on the old loop.
    host.runFrames(10);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(runFrame).toHaveBeenCalledTimes(2);
    expect(agbMain).toHaveBeenCalledTimes(2);
    expect(u8[GBA_FLASH_BASE]).toBe(0x42);

    host.stop();
  });

  function setupMockWasmEnvironment(opts?: {
    runFrame?: () => void;
    fetchImpl?: typeof fetch;
  }) {
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const u8 = new Uint8Array(memory.buffer);
    const u16 = new Uint16Array(memory.buffer);
    const displayPtr = 0x02000000;
    const displaySize = GBA_WIDTH * GBA_HEIGHT * 4;
    const agbMain = vi.fn();
    const runFrame = opts?.runFrame ?? vi.fn();

    const defaultFetch: typeof fetch = async () =>
      ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(1024),
        json: async () => ({ songs: [], cries: [] }),
      }) as Response;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(opts?.fetchImpl ?? defaultFetch);
    vi.spyOn(WebAssembly, 'compile').mockResolvedValue({} as WebAssembly.Module);
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([]);
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async () => ({
      exports: {
        memory,
        AgbMain: agbMain,
        WasmRunFrame: runFrame,
        WasmRenderFrame: vi.fn(),
        WasmDisplayBuffer: () => displayPtr,
        WasmDisplayBufferSize: () => displaySize,
      },
    })) as unknown as typeof WebAssembly.instantiate);

    if (typeof globalThis.ImageData === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).ImageData = class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      };
    }

    const canvas = {
      width: GBA_WIDTH,
      height: GBA_HEIGHT,
      getContext: () => ({
        imageSmoothingEnabled: true,
        putImageData: vi.fn(),
      }),
    } as unknown as HTMLCanvasElement;

    return { memory, u8, u16, agbMain, runFrame, fetchSpy, canvas };
  }

  it('surfaces storage quota failures without advancing lastSavedFlashHash and retries on recovery', async () => {
    const { u8, canvas } = setupMockWasmEnvironment();
    let shouldFailQuota = true;
    const backing = new Map<string, string>();
    const flakyStorage: Storage = {
      get length() {
        return backing.size;
      },
      clear: () => backing.clear(),
      key: (i) => Array.from(backing.keys())[i] ?? null,
      getItem: (k) => backing.get(k) ?? null,
      removeItem: (k) => {
        backing.delete(k);
      },
      setItem: (k, v) => {
        if (shouldFailQuota && k === WASM_SAVE_STORAGE_KEY) {
          const err = new Error('Storage quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
        backing.set(k, v);
      },
    };

    const errors: string[] = [];
    const host = new EmeraldWasmHost({
      canvas,
      storage: flakyStorage,
      onError: (msg) => errors.push(msg),
    });

    await host.start();

    const validSave = createValidVanillaEmeraldSave();
    const uploadRes = await host.uploadSave(validSave);
    expect(uploadRes.ok).toBe(true);
    expect(u8[GBA_FLASH_BASE]).toBe(0xbb);
    expect(errors.some((e) => e.toLowerCase().includes('quota'))).toBe(true);
    // Because setItem failed, nothing was persisted yet
    expect(backing.has(WASM_SAVE_STORAGE_KEY)).toBe(false);

    // Once quota clears, stop() -> saveFlashIfChanged(true) should still see the hash as unsaved and persist it
    shouldFailQuota = false;
    host.stop();
    expect(backing.has(WASM_SAVE_STORAGE_KEY)).toBe(true);
  });

  it('holds status error notifications against transient updateFps overwrites when onError is absent', async () => {
    let nowMs = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });

    const { canvas } = setupMockWasmEnvironment();
    let failStorage = true;
    const failingStorage: Storage = {
      length: 0,
      clear: () => {},
      key: () => null,
      getItem: () => null,
      removeItem: () => {},
      setItem: (k) => {
        if (failStorage && k === WASM_SAVE_STORAGE_KEY) {
          const err = new Error('QuotaExceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
      },
    };

    const statuses: string[] = [];
    const host = new EmeraldWasmHost({
      canvas,
      storage: failingStorage,
      onStatus: (s) => statuses.push(s),
    });
    await host.start();

    await host.uploadSave(createValidVanillaEmeraldSave());
    const lastErrorStatus = statuses[statuses.length - 1];
    expect(lastErrorStatus.toLowerCase()).toContain('quota');

    // Even if storage stops throwing, updateFps at 1200ms must not overwrite the held error notice
    failStorage = false;
    nowMs = 1200;
    rafCallbacks[rafCallbacks.length - 1](nowMs);
    expect(statuses[statuses.length - 1]).toBe(lastErrorStatus);

    // After the hold window expires, updateFps resumes normal status updates
    nowMs = 6500;
    rafCallbacks[rafCallbacks.length - 1](nowMs);
    expect(statuses[statuses.length - 1]).toContain('FPS');

    host.stop();
  });

  it('clears cached wasmModulePromise on fetch/compile error so retries succeed cleanly', async () => {
    let attempts = 0;
    const { agbMain, fetchSpy, canvas } = setupMockWasmEnvironment({
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('.wasm')) {
          attempts++;
          if (attempts === 1) {
            return { ok: false, status: 503 } as Response;
          }
        }
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(1024),
          json: async () => ({ songs: [], cries: [] }),
        } as Response;
      },
    });

    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await expect(host.start()).rejects.toThrow('HTTP 503');
    expect(agbMain).not.toHaveBeenCalled();

    await host.start();
    expect(agbMain).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('.wasm')).length).toBe(2);

    host.stop();
  });

  it('runs small time-checked batches in Unlimited speed even when elapsedMs is tiny', async () => {
    let nowMs = 100;
    let tickRunCount = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });

    const { canvas } = setupMockWasmEnvironment({
      runFrame: () => {
        tickRunCount++;
        // Advance clock by 0.2ms per emulated frame (3.2ms per 16-frame batch)
        nowMs += 0.2;
      },
    });

    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();
    host.setSpeed(Infinity);
    tickRunCount = 0;

    // Invoke rAF with elapsedMs = 0 (nowMs unchanged at 100)
    rafCallbacks[rafCallbacks.length - 1](nowMs);
    // Must not stall at 0 frames and must stop in small 16-frame batches instead of a 256-frame spike
    expect(tickRunCount).toBeGreaterThanOrEqual(16);
    expect(tickRunCount).toBeLessThan(64);
    expect(tickRunCount % 16).toBe(0);

    host.stop();
  });

  it('tracks D-pad thumb slides across directions without per-button pointer capture trapping', async () => {
    document.body.innerHTML = `
      <div class="dpad">
        <button type="button" data-gba-button="up"></button>
        <button type="button" data-gba-button="left"></button>
        <span class="dpad-hub"></span>
        <button type="button" data-gba-button="right"></button>
        <button type="button" data-gba-button="down"></button>
      </div>
    `;
    const dpadEl = document.querySelector<HTMLElement>('.dpad')!;
    const upBtn = document.querySelector<HTMLElement>('[data-gba-button="up"]')!;
    const rightBtn = document.querySelector<HTMLElement>('[data-gba-button="right"]')!;
    const downBtn = document.querySelector<HTMLElement>('[data-gba-button="down"]')!;

    const upCaptureSpy = vi.fn();
    upBtn.setPointerCapture = upCaptureSpy;
    dpadEl.setPointerCapture = vi.fn();
    dpadEl.hasPointerCapture = vi.fn(() => true);
    dpadEl.releasePointerCapture = vi.fn();

    let hitElement: Element | null = upBtn;
    (document as unknown as { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint =
      () => hitElement;

    const { u16, canvas } = setupMockWasmEnvironment();
    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();

    const makePointerEvent = (type: string, x: number, y: number): Event => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as {
        pointerId: number;
        pointerType: string;
        button: number;
        clientX: number;
        clientY: number;
      };
      ev.pointerId = 42;
      ev.pointerType = 'touch';
      ev.button = 0;
      ev.clientX = x;
      ev.clientY = y;
      return ev as unknown as Event;
    };

    // Press on Up: must NOT trap pointer on upBtn itself
    hitElement = upBtn;
    upBtn.dispatchEvent(makePointerEvent('pointerdown', 10, 10));
    expect(upCaptureSpy).not.toHaveBeenCalled();
    expect(upBtn.classList.contains('is-pressed')).toBe(true);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);

    // Slide thumb to Right without lifting
    hitElement = rightBtn;
    dpadEl.dispatchEvent(makePointerEvent('pointermove', 40, 20));
    expect(upBtn.classList.contains('is-pressed')).toBe(false);
    expect(rightBtn.classList.contains('is-pressed')).toBe(true);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);

    // Slide thumb to Down without lifting
    hitElement = downBtn;
    dpadEl.dispatchEvent(makePointerEvent('pointermove', 20, 50));
    expect(rightBtn.classList.contains('is-pressed')).toBe(false);
    expect(downBtn.classList.contains('is-pressed')).toBe(true);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.down);

    // Lift finger
    dpadEl.dispatchEvent(makePointerEvent('pointerup', 20, 50));
    expect(downBtn.classList.contains('is-pressed')).toBe(false);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    // Slide and cancel
    hitElement = upBtn;
    upBtn.dispatchEvent(makePointerEvent('pointerdown', 10, 10));
    expect(upBtn.classList.contains('is-pressed')).toBe(true);
    dpadEl.dispatchEvent(makePointerEvent('pointercancel', 10, 10));
    expect(upBtn.classList.contains('is-pressed')).toBe(false);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    host.stop();
  });

  it('releases generic held keys, touch buttons, pending pulses, and D-pad tracking on blur/hide while preserving save flush', async () => {
    document.body.innerHTML = `
      <div class="dpad">
        <button type="button" data-gba-button="up"></button>
        <button type="button" data-gba-button="right"></button>
      </div>
      <button type="button" data-gba-button="a"></button>
    `;
    const dpadEl = document.querySelector<HTMLElement>('.dpad')!;
    const upBtn = document.querySelector<HTMLElement>('[data-gba-button="up"]')!;
    const rightBtn = document.querySelector<HTMLElement>('[data-gba-button="right"]')!;
    const aBtn = document.querySelector<HTMLElement>('[data-gba-button="a"]')!;
    const dpadReleaseSpy = vi.fn();
    const aReleaseSpy = vi.fn();
    dpadEl.setPointerCapture = vi.fn();
    dpadEl.hasPointerCapture = vi.fn(() => true);
    dpadEl.releasePointerCapture = dpadReleaseSpy;
    aBtn.setPointerCapture = vi.fn();
    aBtn.hasPointerCapture = vi.fn(() => true);
    aBtn.releasePointerCapture = aReleaseSpy;

    let hitElement: Element | null = upBtn;
    (document as unknown as { elementFromPoint: () => Element | null }).elementFromPoint =
      () => hitElement;

    const { u8, u16, canvas } = setupMockWasmEnvironment();
    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();

    const makePointerEvent = (type: string, pointerId: number): Event => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as {
        pointerId: number;
        pointerType: string;
        button: number;
        clientX: number;
        clientY: number;
      };
      ev.pointerId = pointerId;
      ev.pointerType = 'touch';
      ev.button = 0;
      ev.clientX = 10;
      ev.clientY = 10;
      return ev as unknown as Event;
    };

    // Blur while keyboard A is held (with a pending pulse) and D-pad Up is held.
    host.setButton('a', true, 'key');
    upBtn.dispatchEvent(makePointerEvent('pointerdown', 42));
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a ^ WASM_BUTTON_BITS.up,
    );
    window.dispatchEvent(new Event('blur'));
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    expect(aBtn.classList.contains('is-pressed')).toBe(false);
    expect(upBtn.classList.contains('is-pressed')).toBe(false);
    expect(dpadReleaseSpy).toHaveBeenCalledWith(42);

    // Stale D-pad tracking must not re-press or hold anything after blur.
    hitElement = rightBtn;
    dpadEl.dispatchEvent(makePointerEvent('pointermove', 42));
    dpadEl.dispatchEvent(makePointerEvent('pointerup', 42));
    expect(rightBtn.classList.contains('is-pressed')).toBe(false);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    // Touch button + keyboard input cleared when the page becomes hidden; save flush remains.
    aBtn.dispatchEvent(makePointerEvent('pointerdown', 50));
    host.setButton('b', true, 'key');
    u8[GBA_FLASH_BASE] = 0x5a;
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    expect(aBtn.classList.contains('is-pressed')).toBe(false);
    expect(aReleaseSpy).toHaveBeenCalledWith(50);
    const hiddenSave = localStorage.getItem(WASM_SAVE_STORAGE_KEY);
    expect(hiddenSave).not.toBeNull();
    expect(base64ToBytes(hiddenSave!)[0]).toBe(0x5a);

    // Pagehide also clears held pointer/keyboard input and flushes.
    hitElement = upBtn;
    upBtn.dispatchEvent(makePointerEvent('pointerdown', 60));
    host.setButton('start', true, 'key');
    window.dispatchEvent(new Event('pagehide'));
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    expect(upBtn.classList.contains('is-pressed')).toBe(false);
    expect(dpadReleaseSpy).toHaveBeenCalledWith(60);

    // Fresh input still works after the clear.
    dpadEl.dispatchEvent(makePointerEvent('pointerdown', 70));
    expect(upBtn.classList.contains('is-pressed')).toBe(true);
    document.dispatchEvent(makePointerEvent('pointerup', 70));
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    host.stop();
  });

  it('skips preventDefault on Space/Enter when an interactive UI control has focus and cleans up globals on stop()', async () => {
    document.body.innerHTML = `
      <div class="gba-shell">
        <div class="controls">
          <button type="button" id="ui-btn">Sound</button>
          <input type="text" id="ui-input" />
          <a id="ui-link" href="#help">Help</a>
        </div>
      </div>
    `;
    const btn = document.getElementById('ui-btn') as HTMLButtonElement;
    const input = document.getElementById('ui-input') as HTMLInputElement;
    const link = document.getElementById('ui-link') as HTMLAnchorElement;

    const { u16, canvas } = setupMockWasmEnvironment();
    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();

    const win = window as unknown as Record<string, unknown>;
    expect(win.__EMERALD_WASM__).toBe(host);
    expect(win.pokeemerald).toBeDefined();

    // Focused button: Space & Enter must NOT call preventDefault() or trigger GBA A
    btn.focus();
    const btnSpaceDown = new KeyboardEvent('keydown', {
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(btnSpaceDown);
    expect(btnSpaceDown.defaultPrevented).toBe(false);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    const btnSpaceUp = new KeyboardEvent('keyup', {
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(btnSpaceUp);
    expect(btnSpaceUp.defaultPrevented).toBe(false);

    input.focus();
    const inputEnterDown = new KeyboardEvent('keydown', {
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(inputEnterDown);
    expect(inputEnterDown.defaultPrevented).toBe(false);

    link.focus();
    const linkEnterDown = new KeyboardEvent('keydown', {
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(linkEnterDown);
    expect(linkEnterDown.defaultPrevented).toBe(false);

    // Unfocused (game play): Space DOES preventDefault() and presses GBA A
    link.blur();
    document.body.focus();
    const gameSpaceDown = new KeyboardEvent('keydown', {
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(gameSpaceDown);
    expect(gameSpaceDown.defaultPrevented).toBe(true);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);

    const gameSpaceUp = new KeyboardEvent('keyup', {
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(gameSpaceUp);
    expect(gameSpaceUp.defaultPrevented).toBe(true);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    // stop() removes global debug handles
    host.stop();
    expect(win.__EMERALD_WASM__).toBeUndefined();
    expect(win.pokeemerald).toBeUndefined();
    expect('__EMERALD_WASM__' in window).toBe(false);
    expect('pokeemerald' in window).toBe(false);
  });

  it('tracks keyboard and pointer refcounts independently and clears .is-pressed on stop()', async () => {
    document.body.innerHTML = `<button type="button" data-gba-button="a"></button>`;
    const aBtn = document.querySelector<HTMLElement>('[data-gba-button="a"]')!;
    const { u16, canvas } = setupMockWasmEnvironment();
    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();

    host.setButton('a', true, 'key');
    host.setButton('a', true, 'pointer');
    expect(aBtn.classList.contains('is-pressed')).toBe(true);

    // Releasing keyboard keeps button held while pointer is still down
    host.setButton('a', false, 'key');
    expect(aBtn.classList.contains('is-pressed')).toBe(true);
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);

    // stop() clears pressed state and DOM highlight cleanly
    host.stop();
    expect(aBtn.classList.contains('is-pressed')).toBe(false);
  });

  it('pulses a native touch button on keyboard/AT click for one frame while preserving held input and detaching on stop()', async () => {
    document.body.innerHTML = `<button type="button" data-gba-button="a"><span>A</span></button>`;
    const label = document.querySelector('span')!;
    const observed: number[] = [];
    const env = setupMockWasmEnvironment({
      runFrame: () => observed.push(env.u16[GBA_KEYINPUT_ADDR >>> 1]),
    });
    const host = new EmeraldWasmHost({ canvas: env.canvas, storage: localStorage });
    await host.start();
    host.setButton('b', true, 'pointer');

    label.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(env.u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a ^ WASM_BUTTON_BITS.b,
    );

    host.runFrames(2);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a ^ WASM_BUTTON_BITS.b,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.b,
    ]);

    host.stop();
    const afterStop = env.u16[GBA_KEYINPUT_ADDR >>> 1];
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(env.u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(afterStop);
  });

  it('does not overwrite saved view preference when persist=false, and maps FP forward/turn pulses cleanly', async () => {
    localStorage.setItem('pokeemerald.wasm.view.v1', '2d');
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const views = createMemoryViews(memory.buffer);
    const { u8, u16 } = views;
    const mainAddr = 0x00100000;
    const mapHeaderAddr = 0x00101000;
    const mapLayoutPtr = 0x00101100;
    const backupLayoutAddr = 0x00103000;
    const mapGridPtr = 0x00103100;
    const saveBlock1PtrAddr = 0x00104000;
    const saveBlock1Addr = 0x00104100;
    const playerAvatarAddr = 0x00105000;
    const objectEventsAddr = 0x00105100;

    writeS32(u16, saveBlock1PtrAddr, saveBlock1Addr);
    writeS32(u16, mapHeaderAddr, mapLayoutPtr);
    writeS32(u16, backupLayoutAddr, 20);
    writeS32(u16, backupLayoutAddr + 4, 20);
    writeS32(u16, backupLayoutAddr + 8, mapGridPtr);
    u8[playerAvatarAddr + 5] = 0;
    u8[objectEventsAddr] = 1;
    writeS16(u16, objectEventsAddr + 0x10, 10);
    writeS16(u16, objectEventsAddr + 0x12, 10);
    u8[objectEventsAddr + 0x18] = 1; // DIR_SOUTH

    const observed: number[] = [];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(1024),
      json: async () => ({ songs: [], cries: [] }),
    } as Response);
    vi.spyOn(WebAssembly, 'compile').mockResolvedValue({} as WebAssembly.Module);
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([]);
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async () => ({
      exports: {
        memory,
        AgbMain: vi.fn(),
        WasmRunFrame: () => {
          observed.push(u16[GBA_KEYINPUT_ADDR >>> 1]);
        },
        WasmRenderFrame: vi.fn(),
        WasmDisplayBuffer: () => 0x02000000,
        WasmDisplayBufferSize: () => GBA_WIDTH * GBA_HEIGHT * 4,
        gMain: new WebAssembly.Global({ value: 'i32', mutable: false }, mainAddr),
        gMapHeader: new WebAssembly.Global({ value: 'i32', mutable: false }, mapHeaderAddr),
        gBackupMapLayout: new WebAssembly.Global({ value: 'i32', mutable: false }, backupLayoutAddr),
        gSaveBlock1Ptr: new WebAssembly.Global({ value: 'i32', mutable: false }, saveBlock1PtrAddr),
        gPlayerAvatar: new WebAssembly.Global({ value: 'i32', mutable: false }, playerAvatarAddr),
        gObjectEvents: new WebAssembly.Global({ value: 'i32', mutable: false }, objectEventsAddr),
        ArePlayerFieldControlsLocked: () => 0,
        ScriptContext_IsEnabled: () => 0,
      },
    })) as unknown as typeof WebAssembly.instantiate);

    const canvas = {
      width: GBA_WIDTH,
      height: GBA_HEIGHT,
      getContext: () => ({ imageSmoothingEnabled: true, putImageData: vi.fn() }),
    } as unknown as HTMLCanvasElement;

    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();
    host.setViewMode('fp', false);
    expect(host.getViewMode()).toBe('fp');
    // URL-style non-persisting override must leave saved localStorage value untouched
    expect(localStorage.getItem('pokeemerald.wasm.view.v1')).toBe('2d');

    expect(host.isFirstPersonActive()).toBe(false);
    host.setButton('up', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    host.setButton('up', false, 'key');
    host.runFrames(1);
    observed.length = 0;

    vi.spyOn(host['firstPerson'], 'hasActiveWebGL').mockReturnValue(true);

    // Facing SOUTH (1): pressing 'up' (walk forward) must send ONLY DOWN, never UP|DOWN!
    host.setButton('up', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.down);

    // Pressing 'left' while holding 'up' pivots cleanly (SOUTH -> EAST = RIGHT) with NO forward step!
    host.setButton('left', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);

    // Rapid opposite turn tap ('right' right after 'left' while pulse is live) cancels stale RIGHT pulse -> sends ONLY DOWN!
    host.setButton('right', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.down);

    // Live 2-frame pulse must survive releasing keys immediately and defer A until after the turn finishes
    host.setButton('left', false, 'key');
    host.setButton('right', false, 'key');
    host.setButton('up', false, 'key');
    host.setButton('a', true, 'key');
    host.setButton('a', false, 'key');
    host.runFrames(4);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.down,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.down,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a,
      GBA_KEY_MASK,
    ]);

    host.stop();
  });

  async function setupFpMockHost(initialFacing = 1) {
    const memory = new WebAssembly.Memory({ initial: 4096, maximum: 4096 });
    const views = createMemoryViews(memory.buffer);
    const { u8, u16 } = views;
    const mainAddr = 0x00100000;
    const mapHeaderAddr = 0x00101000;
    const mapLayoutPtr = 0x00101100;
    const backupLayoutAddr = 0x00103000;
    const mapGridPtr = 0x00103100;
    const saveBlock1PtrAddr = 0x00104000;
    const saveBlock1Addr = 0x00104100;
    const playerAvatarAddr = 0x00105000;
    const objectEventsAddr = 0x00105100;

    writeS32(u16, saveBlock1PtrAddr, saveBlock1Addr);
    writeS32(u16, mapHeaderAddr, mapLayoutPtr);
    writeS32(u16, backupLayoutAddr, 20);
    writeS32(u16, backupLayoutAddr + 4, 20);
    writeS32(u16, backupLayoutAddr + 8, mapGridPtr);
    u8[playerAvatarAddr + 5] = 0;
    u8[objectEventsAddr] = 1;
    writeS16(u16, objectEventsAddr + 0x10, 10);
    writeS16(u16, objectEventsAddr + 0x12, 10);
    u8[objectEventsAddr + 0x18] = initialFacing;

    let controlsLocked = 0;
    let scriptEnabled = 0;
    let onFrameHook: ((frameIndex: number) => void) | undefined;
    const observed: number[] = [];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(1024),
      json: async () => ({ songs: [], cries: [] }),
    } as Response);
    vi.spyOn(WebAssembly, 'compile').mockResolvedValue({} as WebAssembly.Module);
    vi.spyOn(WebAssembly.Module, 'imports').mockReturnValue([]);
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async () => ({
      exports: {
        memory,
        AgbMain: vi.fn(),
        WasmRunFrame: () => {
          observed.push(u16[GBA_KEYINPUT_ADDR >>> 1]);
          onFrameHook?.(observed.length - 1);
        },
        WasmRenderFrame: vi.fn(),
        WasmDisplayBuffer: () => 0x02000000,
        WasmDisplayBufferSize: () => GBA_WIDTH * GBA_HEIGHT * 4,
        gMain: new WebAssembly.Global({ value: 'i32', mutable: false }, mainAddr),
        gMapHeader: new WebAssembly.Global({ value: 'i32', mutable: false }, mapHeaderAddr),
        gBackupMapLayout: new WebAssembly.Global({ value: 'i32', mutable: false }, backupLayoutAddr),
        gSaveBlock1Ptr: new WebAssembly.Global({ value: 'i32', mutable: false }, saveBlock1PtrAddr),
        gPlayerAvatar: new WebAssembly.Global({ value: 'i32', mutable: false }, playerAvatarAddr),
        gObjectEvents: new WebAssembly.Global({ value: 'i32', mutable: false }, objectEventsAddr),
        ArePlayerFieldControlsLocked: () => controlsLocked,
        ScriptContext_IsEnabled: () => scriptEnabled,
      },
    })) as unknown as typeof WebAssembly.instantiate);

    const canvas = {
      width: GBA_WIDTH,
      height: GBA_HEIGHT,
      getContext: () => ({ imageSmoothingEnabled: true, putImageData: vi.fn() }),
    } as unknown as HTMLCanvasElement;

    const host = new EmeraldWasmHost({ canvas, storage: localStorage });
    await host.start();
    host.setViewMode('fp', false);
    vi.spyOn(host['firstPerson'], 'hasActiveWebGL').mockReturnValue(true);

    return {
      host,
      u16,
      observed,
      setControlsLocked: (locked: boolean) => {
        controlsLocked = locked ? 1 : 0;
      },
      setScriptEnabled: (enabled: boolean) => {
        scriptEnabled = enabled ? 1 : 0;
      },
      setOnFrameHook: (hook: ((frameIndex: number) => void) | undefined) => {
        onFrameHook = hook;
      },
    };
  }

  it('defers A until an active FP turn pulse finishes in both press orders and avoids phantom forward steps', async () => {
    const { host, u16, observed } = await setupFpMockHost(1); // DIR_SOUTH

    // Turn left (SOUTH -> EAST = RIGHT) then immediately press A (tap)
    host.setButton('left', true, 'key');
    host.setButton('a', true, 'key');
    host.setButton('up', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);
    host.setButton('left', false, 'key');
    host.setButton('a', false, 'key');
    host.setButton('up', false, 'key');
    host.runFrames(4);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.right,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.right,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a,
      GBA_KEY_MASK,
    ]);

    // Reverse order: press A and UP before turning right (EAST -> SOUTH = DOWN); A waits, UP tap is dropped
    observed.length = 0;
    host.setButton('a', true, 'key');
    host.setButton('up', true, 'key');
    host.setButton('right', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.down);
    host.setButton('a', false, 'key');
    host.setButton('up', false, 'key');
    host.setButton('right', false, 'key');
    host.runFrames(4);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.down,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.down,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a,
      GBA_KEY_MASK,
    ]);

    // Holding A and turning key continuously: A waits for the 2-frame pulse, then fires on frame 3
    observed.length = 0;
    host.setButton('a', true, 'key');
    host.setButton('left', true, 'key');
    host.runFrames(3);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.right,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.right,
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.a,
    ]);
    host.setButton('a', false, 'key');
    host.setButton('left', false, 'key');

    host.stop();
  });

  it('drops queued FP turn pulses and blocks held directions across menu/script/view transitions', async () => {
    const { host, u16, observed, setControlsLocked, setScriptEnabled, setOnFrameHook } =
      await setupFpMockHost(1); // DIR_SOUTH

    // Queue a turn pulse and deferred A, then lock controls mid-turn (menu/dialogue opens after frame 1)
    host.setButton('left', true, 'key');
    host.setButton('a', true, 'key');
    host.setButton('left', false, 'key');
    host.setButton('a', false, 'key');
    setOnFrameHook((frameIndex) => {
      if (frameIndex === 0) setControlsLocked(true);
    });
    host.runFrames(3);
    expect(observed).toEqual([
      GBA_KEY_MASK ^ WASM_BUTTON_BITS.right,
      GBA_KEY_MASK,
      GBA_KEY_MASK,
    ]);

    // Returning to FP while holding a menu direction blocks it until release
    setOnFrameHook(undefined);
    host.setButton('right', true, 'key');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);
    setControlsLocked(false);
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK);
    host.setButton('right', false, 'key');

    // Held FP direction (facing EAST after the earlier left turn -> RIGHT) is blocked
    // when a script starts until released, then works in menu/script
    host.setButton('up', true, 'key');
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);
    setScriptEnabled(true);
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK);
    host.setButton('up', false, 'key');
    host.setButton('up', true, 'key');
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    host.setButton('up', false, 'key');
    setScriptEnabled(false);

    // Switching FP -> 2D immediately clears an active turn pulse
    observed.length = 0;
    host.setButton('left', true, 'key');
    host.setButton('left', false, 'key');
    host.setViewMode('2d', false);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    host.runFrames(2);
    expect(observed).toEqual([GBA_KEY_MASK, GBA_KEY_MASK]);

    // Switching back to FP clears any pending turn pulse before rendering
    host.setViewMode('fp', false);
    observed.length = 0;
    host.setButton('left', true, 'key');
    host.setButton('left', false, 'key');
    host.setViewMode('fp', false);
    host.runFrames(2);
    expect(observed).toEqual([GBA_KEY_MASK, GBA_KEY_MASK]);

    host.stop();
  });

  it('keeps aliased keyboard keys held until every bound code is released in 2D and FP modes', async () => {
    document.body.innerHTML = `<button type="button" id="ui-btn">Menu</button>`;
    const uiBtn = document.getElementById('ui-btn') as HTMLButtonElement;
    const { host, u16, observed, setControlsLocked } = await setupFpMockHost(1); // DIR_SOUTH

    const fireKey = (type: 'keydown' | 'keyup', code: string): void => {
      window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    };

    // In 2D/menu: ArrowUp and KeyW both map to 'up' (advance 1 frame to consume the tap pulse)
    setControlsLocked(true);
    fireKey('keydown', 'ArrowUp');
    fireKey('keydown', 'KeyW');
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    fireKey('keyup', 'KeyW');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    fireKey('keyup', 'ArrowUp');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    // Focus moves to interactive control: releasing one bound alias preserves the other,
    // and releasing an unbound alias pressed on the control does not drop the held key
    fireKey('keydown', 'KeyZ');
    fireKey('keydown', 'Space');
    host.runFrames(1);
    uiBtn.focus();
    fireKey('keyup', 'Space');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);
    fireKey('keyup', 'Enter');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.a);
    fireKey('keyup', 'KeyZ');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    uiBtn.blur();
    document.body.focus();

    // In FP mode: pressing KeyA while ArrowLeft is held does not double-turn, and releasing
    // ArrowLeft keeps 'left' held (and blocked if a menu opens) until KeyA is also released
    setControlsLocked(false);
    fireKey('keydown', 'ArrowLeft');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);
    fireKey('keydown', 'KeyA');
    // Still turning SOUTH -> EAST (RIGHT), not a second turn to NORTH (UP)
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.right);
    fireKey('keyup', 'ArrowLeft');
    // Wait out the 2-frame pulse, then enter a menu while KeyA is still held: 'left' stays blocked
    host.runFrames(2);
    setControlsLocked(true);
    observed.length = 0;
    host.runFrames(1);
    expect(observed).toEqual([GBA_KEY_MASK]);
    fireKey('keyup', 'KeyA');
    fireKey('keydown', 'KeyA');
    host.runFrames(1);
    expect(observed[observed.length - 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.left);
    fireKey('keyup', 'KeyA');

    // Blur clears tracked key codes so fresh presses still work cleanly
    fireKey('keydown', 'ArrowUp');
    fireKey('keydown', 'KeyW');
    window.dispatchEvent(new Event('blur'));
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);
    fireKey('keydown', 'ArrowUp');
    host.runFrames(1);
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK ^ WASM_BUTTON_BITS.up);
    fireKey('keyup', 'ArrowUp');
    expect(u16[GBA_KEYINPUT_ADDR >>> 1]).toBe(GBA_KEY_MASK);

    host.stop();
  });
});
