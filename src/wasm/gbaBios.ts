import type { WasmMemoryViews } from './types';

export function createMemoryViews(buffer: ArrayBufferLike): WasmMemoryViews {
  return {
    u8: new Uint8Array(buffer),
    u16: new Uint16Array(buffer),
    u32: new Uint32Array(buffer),
  };
}

export function readCString(u8: Uint8Array, ptr: number): string {
  let out = '';
  let p = ptr >>> 0;
  while (p < u8.length && u8[p] !== 0) {
    out += String.fromCharCode(u8[p++]);
  }
  return out;
}

export function readS16(u16: Uint16Array, ptr: number): number {
  return (u16[ptr >>> 1] << 16) >> 16;
}

export function readS32(u16: Uint16Array, ptr: number): number {
  return (u16[ptr >>> 1] | (u16[(ptr + 2) >>> 1] << 16)) | 0;
}

export function readU32(u16: Uint16Array, ptr: number): number {
  return (u16[ptr >>> 1] | (u16[(ptr + 2) >>> 1] << 16)) >>> 0;
}

export function writeS16(u16: Uint16Array, ptr: number, value: number): void {
  u16[ptr >>> 1] = value & 0xffff;
}

export function writeS32(u16: Uint16Array, ptr: number, value: number): void {
  u16[ptr >>> 1] = value & 0xffff;
  u16[(ptr + 2) >>> 1] = (value >>> 16) & 0xffff;
}

export function cpuCopy(
  views: WasmMemoryViews,
  src: number,
  dst: number,
  count: number,
  size: number,
  fill: boolean,
): void {
  const { u8 } = views;
  const s = src >>> 0;
  const d = dst >>> 0;
  for (let i = 0; i < count; i++) {
    const from = fill ? s : s + i * size;
    u8.set(u8.subarray(from, from + size), d + i * size);
  }
}

export function lz77UnComp(views: WasmMemoryViews, src: number, dst: number): void {
  const { u8 } = views;
  const size = u8[src + 1] | (u8[src + 2] << 8) | (u8[src + 3] << 16);
  let s = src + 4;
  let d = dst;
  const end = dst + size;
  while (d < end) {
    const flags = u8[s++];
    for (let bit = 7; bit >= 0 && d < end; bit--) {
      if (flags & (1 << bit)) {
        const pair = (u8[s] << 8) | u8[s + 1];
        s += 2;
        let length = (pair >> 12) + 3;
        const disp = (pair & 0xfff) + 1;
        while (length-- && d < end) {
          u8[d] = u8[d - disp];
          d++;
        }
      } else {
        u8[d++] = u8[s++];
      }
    }
  }
}

export function rlUnComp(views: WasmMemoryViews, src: number, dst: number): void {
  const { u8 } = views;
  const size = u8[src + 1] | (u8[src + 2] << 8) | (u8[src + 3] << 16);
  let s = src + 4;
  let d = dst;
  const end = dst + size;
  while (d < end) {
    const flag = u8[s++];
    if (flag & 0x80) {
      let count = (flag & 0x7f) + 3;
      const value = u8[s++];
      while (count-- && d < end) {
        u8[d++] = value;
      }
    } else {
      let count = (flag & 0x7f) + 1;
      while (count-- && d < end) {
        u8[d++] = u8[s++];
      }
    }
  }
}

function affineTerms(xScale: number, yScale: number, rotation: number) {
  const angle = (rotation * Math.PI * 2) / 0x10000;
  const sin = Math.sin(angle) * 256;
  const cos = Math.cos(angle) * 256;
  return {
    pa: (cos * xScale) / 256,
    pb: (-sin * xScale) / 256,
    pc: (sin * yScale) / 256,
    pd: (cos * yScale) / 256,
  };
}

export function bgAffineSet(
  views: WasmMemoryViews,
  src: number,
  dest: number,
  count: number,
): void {
  const { u16 } = views;
  for (let i = 0; i < count; i++) {
    const s = src + i * 20;
    const d = dest + i * 16;
    const texX = readS32(u16, s);
    const texY = readS32(u16, s + 4);
    const scrX = readS16(u16, s + 8);
    const scrY = readS16(u16, s + 10);
    const { pa, pb, pc, pd } = affineTerms(
      readS16(u16, s + 12),
      readS16(u16, s + 14),
      u16[(s + 16) >>> 1],
    );
    const a = pa | 0;
    const b = pb | 0;
    const c = pc | 0;
    const e = pd | 0;
    writeS16(u16, d, a);
    writeS16(u16, d + 2, b);
    writeS16(u16, d + 4, c);
    writeS16(u16, d + 6, e);
    writeS32(u16, d + 8, (texX - scrX * a - scrY * b) | 0);
    writeS32(u16, d + 12, (texY - scrX * c - scrY * e) | 0);
  }
}

export function objAffineSet(
  views: WasmMemoryViews,
  src: number,
  dest: number,
  count: number,
  offset: number,
): void {
  const { u16 } = views;
  for (let i = 0; i < count; i++) {
    const s = src + i * 6;
    const d = dest + i * offset * 4;
    const { pa, pb, pc, pd } = affineTerms(
      readS16(u16, s),
      readS16(u16, s + 2),
      u16[(s + 4) >>> 1],
    );
    writeS16(u16, d, pa | 0);
    writeS16(u16, d + offset, pb | 0);
    writeS16(u16, d + offset * 2, pc | 0);
    writeS16(u16, d + offset * 3, pd | 0);
  }
}

export function copyOamMatrices(
  views: WasmMemoryViews,
  src: number,
  dest: number,
  dummy: number,
  oamCount: number,
  oamLimit: number,
  oamEnd: number,
): void {
  const { u16, u32 } = views;
  const dummyWord0 = u32[dummy >>> 2];
  const dummyWord1 = u32[(dummy + 4) >>> 2];
  for (let entry = oamCount; entry < oamLimit; entry++) {
    const output = (dest + entry * 8) >>> 2;
    u32[output] = dummyWord0;
    u32[output + 1] = dummyWord1;
  }
  const wholeMatrices = oamEnd >>> 2;
  for (let matrix = 0; matrix < wholeMatrices; matrix++) {
    const source = (src + matrix * 8) >>> 1;
    const output = (dest + matrix * 32 + 6) >>> 1;
    u16[output] = u16[source];
    u16[output + 4] = u16[source + 1];
    u16[output + 8] = u16[source + 2];
    u16[output + 12] = u16[source + 3];
  }
  for (let entry = wholeMatrices * 4; entry < oamEnd; entry++) {
    u16[(dest + entry * 8 + 6) >>> 1] = u16[(src + entry * 2) >>> 1];
  }
}

export function arcTan2(x: number, y: number): number {
  const sx = (x << 16) >> 16;
  const sy = (y << 16) >> 16;
  return Math.round((Math.atan2(sy, sx) * 0x10000) / (Math.PI * 2)) & 0xffff;
}

export function memcmpBytes(
  u8: Uint8Array,
  ptr1: number,
  ptr2: number,
  count: number,
): number {
  const p1 = ptr1 >>> 0;
  const p2 = ptr2 >>> 0;
  const n = count >>> 0;
  for (let i = 0; i < n; i++) {
    const a = u8[p1 + i] ?? 0;
    const b = u8[p2 + i] ?? 0;
    if (a !== b) return a - b;
  }
  return 0;
}

export function strcmpBytes(u8: Uint8Array, ptr1: number, ptr2: number): number {
  let p1 = ptr1 >>> 0;
  let p2 = ptr2 >>> 0;
  while (p1 < u8.length && p2 < u8.length) {
    const a = u8[p1];
    const b = u8[p2];
    if (a !== b || a === 0) return a - b;
    p1++;
    p2++;
  }
  return (u8[p1] ?? 0) - (u8[p2] ?? 0);
}

const EWRAM_START = 0x02000000;
const EWRAM_END = 0x02040000;
const IWRAM_START = 0x03000000;
const IWRAM_USER_END = 0x03007e00;
const PLTT_START = 0x05000000;
const PLTT_END = 0x05000400;
const VRAM_START = 0x06000000;
const VRAM_END = 0x06018000;
const OAM_START = 0x07000000;
const OAM_END = 0x07000400;
const DISPCNT_ADDR = 0x04000000;
const DISPCNT_FORCED_BLANK = 0x0080;

const RAM_RESET_RANGES: ReadonlyArray<readonly [number, number, number]> = [
  [0x01, EWRAM_START, EWRAM_END],
  [0x02, IWRAM_START, IWRAM_USER_END],
  [0x04, PLTT_START, PLTT_END],
  [0x08, VRAM_START, VRAM_END],
  [0x10, OAM_START, OAM_END],
  [0x20, 0x04000120, 0x0400012e],
  [0x20, 0x04000134, 0x0400015a],
  [0x40, 0x04000060, 0x04000088],
  [0x80, 0x04000000, 0x04000060],
];

export function registerRamReset(views: WasmMemoryViews, resetFlags: number): void {
  const flags = resetFlags & 0xff;
  const { u8, u16 } = views;
  for (const [flag, start, end] of RAM_RESET_RANGES) {
    // WASM C stack, .rodata, and globals live below EWRAM_START (0x02000000).
    if ((flags & flag) === 0 || start < EWRAM_START || start >= u8.length) continue;
    u8.fill(0, start, Math.min(end, u8.length));
  }
  if ((flags & 0x80) !== 0 && DISPCNT_ADDR + 2 <= u8.length) {
    u16[DISPCNT_ADDR >>> 1] = DISPCNT_FORCED_BLANK;
  }
}

export function cpuFastSet(
  views: WasmMemoryViews,
  src: number,
  dst: number,
  control: number,
): void {
  const rawWordCount = control & 0x1fffff;
  const roundedWordCount = (rawWordCount + 7) & ~7;
  cpuCopy(views, src, dst, roundedWordCount, 4, Boolean((control >>> 24) & 1));
}

export function getWasmMicros(): number {
  return (
    typeof performance !== 'undefined'
      ? Math.floor(performance.now() * 1000)
      : Date.now() * 1000
  ) >>> 0;
}

export interface GbaWasmImportHandlers {
  onSoftReset?: (resetFlags: number) => void;
}

export function createGbaWasmImports(
  module: WebAssembly.Module,
  getViews: () => WasmMemoryViews,
  handlers?: GbaWasmImportHandlers,
): WebAssembly.Imports {
  const env: Record<string, WebAssembly.ImportValue> = {};
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.kind !== 'function') continue;
    env[item.name] = (...args: number[]) => {
      const views = getViews();
      switch (item.name) {
        case 'CpuSet':
          cpuCopy(
            views,
            args[0],
            args[1],
            args[2] & 0x1fffff,
            (args[2] >>> 26) & 1 ? 4 : 2,
            Boolean((args[2] >>> 24) & 1),
          );
          return 0;
        case 'CpuFastSet':
          cpuFastSet(views, args[0], args[1], args[2]);
          return 0;
        case 'RegisterRamReset':
          registerRamReset(views, args[0] ?? 0);
          return 0;
        case 'WasmGetMicros':
          return getWasmMicros();
        case 'LZ77UnCompWram':
        case 'LZ77UnCompVram':
          lz77UnComp(views, args[0], args[1]);
          return 0;
        case 'RLUnCompWram':
        case 'RLUnCompVram':
          rlUnComp(views, args[0], args[1]);
          return 0;
        case 'BgAffineSet':
          bgAffineSet(views, args[0], args[1], args[2]);
          return 0;
        case 'ObjAffineSet':
          objAffineSet(views, args[0], args[1], args[2], args[3]);
          return 0;
        case 'WasmCopyOamMatrices':
          copyOamMatrices(views, args[0], args[1], args[2], args[3], args[4], args[5]);
          return 0;
        case 'Div':
          return args[1] ? (args[0] / args[1]) | 0 : 0;
        case 'Sqrt':
          return Math.sqrt(args[0] >>> 0) | 0;
        case 'ArcTan2':
          return arcTan2(args[0], args[1]);
        case 'memcmp':
          return memcmpBytes(views.u8, args[0], args[1], args[2]);
        case 'strcmp':
          return strcmpBytes(views.u8, args[0], args[1]);
        case 'SoftReset':
          handlers?.onSoftReset?.(args[0] ?? 0xff);
          return 0;
        default:
          return 0;
      }
    };
  }
  return { env };
}
