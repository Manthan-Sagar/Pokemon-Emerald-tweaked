export const GBA_WIDTH = 240;
export const GBA_HEIGHT = 160;

export const GBA_REG_BASE = 0x04000000;
export const GBA_KEYINPUT_ADDR = 0x04000130;
export const GBA_KEY_MASK = 0x03ff;

export const GBA_FLASH_BASE = 0x0e000000;
export const GBA_FLASH_SIZE = 128 * 1024;
export const GBA_FLASH_SECTOR_SIZE = 4096;

export type WasmButtonKey =
  | 'a'
  | 'b'
  | 'select'
  | 'start'
  | 'right'
  | 'left'
  | 'up'
  | 'down'
  | 'r'
  | 'l';

export const WASM_BUTTON_BITS: Record<WasmButtonKey, number> = {
  a: 1 << 0,
  b: 1 << 1,
  select: 1 << 2,
  start: 1 << 3,
  right: 1 << 4,
  left: 1 << 5,
  up: 1 << 6,
  down: 1 << 7,
  r: 1 << 8,
  l: 1 << 9,
};

export interface WasmMemoryViews {
  u8: Uint8Array;
  u16: Uint16Array;
  u32: Uint32Array;
}

export interface EmeraldWasmExports {
  memory: WebAssembly.Memory;
  AgbMain: () => void;
  WasmRunFrame: () => void;
  WasmRenderFrame: () => void;
  WasmDisplayBuffer: () => number;
  WasmDisplayBufferSize: () => number;
  WasmAudioEventCount?: () => number;
  WasmAudioEventPtr?: () => number;
  WasmAudioClearEvents?: () => void;
  WasmSetRtcTime?: (
    yearBcd: number,
    monthBcd: number,
    dayBcd: number,
    dayOfWeek: number,
    hourBcd: number,
    minuteBcd: number,
    secondBcd: number,
  ) => void;
  VarGet?: (varId: number) => number;
  gSaveBlock1Ptr?: WebAssembly.Global;
  gSaveBlock2Ptr?: WebAssembly.Global;
  gPlayerAvatar?: WebAssembly.Global;
  gObjectEvents?: WebAssembly.Global;
  gMapHeader?: WebAssembly.Global;
  gBackupMapLayout?: WebAssembly.Global;
  Overworld_GetMapHeaderByGroupAndId?: (mapGroup: number, mapNum: number) => number;
  GetMapHeaderFromConnection?: (connectionPtr: number) => number;
  WasmBattleShortcutCount?: () => number;
  WasmBattleShortcutType?: (index: number) => number;
  WasmBattleShortcutLabel?: (index: number) => number;
  WasmBattleShortcutSelect?: (index: number) => void;
  [key: string]: WebAssembly.ExportValue | undefined;
}

export const WASM_AUDIO_EVENT = {
  SONG_START: 1,
  SONG_STOP: 2,
  PLAYER_STOP: 3,
  PLAYER_PAUSE: 4,
  PLAYER_CONTINUE: 5,
  PLAYER_FADEOUT: 6,
  PLAYER_VOLUME: 7,
  ALL_STOP: 8,
  CRY_PLAY: 9,
  CRY_STOP: 10,
  PLAYER_TEMPO: 11,
  PLAYER_PITCH: 12,
  PLAYER_PAN: 13,
  PLAYER_FADEIN: 14,
  PLAYER_FADEOUT_TEMP: 15,
  CRY_PARAMS: 16,
  PLAYER_MOD_DEPTH: 17,
  PLAYER_LFO_SPEED: 18,
} as const;

export interface EmeraldWasmState {
  frame: number;
  trainerId: number;
  x: number;
  y: number;
  mapGroup: number;
  mapNum: number;
  elevation: number;
  objectX: number;
  objectY: number;
  objectEventId: number;
  littlerootTownState: number;
  birchLabState: number;
  littlerootRivalState: number;
  littlerootIntroState: number;
  oldaleRivalState: number;
  starterMon: number;
}
