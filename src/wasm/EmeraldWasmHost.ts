import { attachTouchControlActivation } from '../app/touchControls';
import { createGbaWasmImports, createMemoryViews, readS16, readU32 } from './gbaBios';
import {
  FirstPersonRenderer,
  WASM_VIEW_STORAGE_KEY,
  dirToButton,
  oppositeDir,
  turnDirLeft,
  turnDirRight,
  type EmeraldViewMode,
} from './FirstPersonRenderer';
import { WasmAudioEngine } from './WasmAudioEngine';
import {
  WASM_SAVE_STORAGE_KEY,
  base64ToBytes,
  bytesToBase64,
  hashBytes,
  normalizeSaveForCurrentBuild,
} from './saveMigration';
import {
  GBA_FLASH_BASE,
  GBA_FLASH_SIZE,
  GBA_HEIGHT,
  GBA_KEYINPUT_ADDR,
  GBA_KEY_MASK,
  GBA_WIDTH,
  WASM_BUTTON_BITS,
  type EmeraldWasmExports,
  type EmeraldWasmState,
  type WasmButtonKey,
  type WasmMemoryViews,
} from './types';

const MIN_SPEED = 0.1;
const MAX_SPEED = 1000;
const FAST_FRAME_BUDGET_MS = 16;
const MIN_UNLIMITED_FRAME_BUDGET_MS = 4;
const UNLIMITED_FRAME_BATCH = 16;
const MAX_UNLIMITED_FRAMES_PER_TICK = 512;
const ERROR_STATUS_HOLD_MS = 5000;
const SAVE_FLUSH_INTERVAL_MS = 1000;
const DIRECTION_BUTTONS = ['up', 'down', 'left', 'right'] as const;
const INTERACTIVE_CONTROL_SELECTOR =
  'button, input, select, textarea, a[href], [contenteditable=""], [contenteditable="true"]';

const KEY_CODE_MAP: Readonly<Record<string, WasmButtonKey>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyZ: 'a',
  Enter: 'a',
  Space: 'a',
  KeyX: 'b',
  Backspace: 'b',
  Escape: 'b',
  KeyM: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',
  KeyQ: 'l',
  KeyE: 'r',
  BracketLeft: 'l',
  BracketRight: 'r',
};

export interface EmeraldWasmHostOptions {
  canvas: HTMLCanvasElement;
  canvas3d?: HTMLCanvasElement | null;
  wasmUrl?: string;
  storage?: Storage;
  onStatus?: (text: string) => void;
  onError?: (text: string) => void;
  onSpeedChange?: (speed: number, label: string) => void;
  onViewModeChange?: (mode: EmeraldViewMode) => void;
}

export function formatWasmSpeed(value: number): string {
  if (value === Infinity) return 'unlimited';
  if (value < 1) return `${value.toFixed(1)}x`;
  if (value < 100) return `${value.toFixed(value < 10 ? 1 : 0)}x`;
  return `${Math.round(value)}x`;
}

export class EmeraldWasmHost {
  readonly canvas: HTMLCanvasElement;
  readonly canvas3d: HTMLCanvasElement | null;
  readonly ctx: CanvasRenderingContext2D;
  readonly wasmUrl: string;
  readonly storage?: Storage;

  private readonly onStatus?: (text: string) => void;
  private readonly onError?: (text: string) => void;
  private readonly onSpeedChange?: (speed: number, label: string) => void;
  private readonly onViewModeChange?: (mode: EmeraldViewMode) => void;
  private readonly audio: WasmAudioEngine;
  private readonly firstPerson = new FirstPersonRenderer();
  private viewMode: EmeraldViewMode = '2d';
  private fpActive = false;

  private wasmModulePromise: Promise<{ bytes: ArrayBuffer; module: WebAssembly.Module }> | null =
    null;
  private exports: EmeraldWasmExports | null = null;
  private views: WasmMemoryViews | null = null;
  private frameImage: ImageData | null = null;
  private globalDebugHandle: Record<string, unknown> | null = null;

  private readonly keyPressed = new Set<WasmButtonKey>();
  private readonly keyCodesPressed = new Set<string>();
  private readonly pointerPressed = new Set<WasmButtonKey>();
  private readonly pendingPresses = new Map<WasmButtonKey, number>();
  private readonly blockedDirections = new Set<WasmButtonKey>();
  private fpInputActive = false;
  private turnPulse: { button: WasmButtonKey; frames: number } | null = null;

  private bootId = 0;
  private currentFrame = 0;
  private speed = 1;
  private lastFiniteSpeed = 1;
  private statusPrefix = 'loading emerald…';
  private statusHoldUntil = 0;
  private lastFpsUpdate = 0;
  private lastTick = 0;
  private renderedFrames = 0;
  private emulatedFrames = 0;
  private gameFrameAccumulator = 0;
  private lastSavedFlashHash = 0;
  private lastSaveFlushTime = 0;
  private lastRtcSyncTime = 0;
  private softResetPending = false;
  private rafId: number | null = null;
  private cleanups: Array<() => void> = [];

  constructor(options: EmeraldWasmHostOptions) {
    this.canvas = options.canvas;
    this.canvas3d = options.canvas3d ?? null;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context for #game-canvas');
    }
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;
    if (this.canvas3d) {
      this.firstPerson.attachHybridCanvas(this.canvas3d);
    }
    this.wasmUrl = options.wasmUrl ?? './pokeemerald.wasm';
    this.storage =
      options.storage ??
      (typeof localStorage !== 'undefined' ? localStorage : undefined);
    this.onStatus = options.onStatus;
    this.onError = options.onError;
    this.onSpeedChange = options.onSpeedChange;
    this.onViewModeChange = options.onViewModeChange;
    this.audio = new WasmAudioEngine(this.storage);
    try {
      const savedView = this.storage?.getItem(WASM_VIEW_STORAGE_KEY);
      if (savedView === 'fp' || savedView === '3d') {
        this.viewMode = 'fp';
      }
    } catch {
      // Ignore storage errors
    }
  }

  async start(initialSaveBytes?: Uint8Array): Promise<void> {
    this.attachListeners();
    const baseDir = this.wasmUrl.includes('/')
      ? this.wasmUrl.slice(0, this.wasmUrl.lastIndexOf('/') + 1)
      : './';
    this.audio.startPreload(baseDir);
    await this.boot(initialSaveBytes);
  }

  stop(): void {
    this.bootId++;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.saveFlashIfChanged(true);
    this.audio.dispose();
    this.firstPerson.dispose();
    this.fpActive = false;
    this.fpInputActive = false;
    this.keyPressed.clear();
    this.keyCodesPressed.clear();
    this.pointerPressed.clear();
    this.clearPendingInput();
    if (typeof document !== 'undefined') {
      document
        .querySelectorAll('[data-gba-button].is-pressed')
        .forEach((el) => el.classList.remove('is-pressed'));
    }
    this.syncCanvasVisibility(false);
    if (typeof window !== 'undefined') {
      const win = window as unknown as Record<string, unknown>;
      if (win.__EMERALD_WASM__ === this) {
        delete win.__EMERALD_WASM__;
      }
      if (this.globalDebugHandle && win.pokeemerald === this.globalDebugHandle) {
        delete win.pokeemerald;
      }
    }
    this.globalDebugHandle = null;
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  toggleMute(): boolean {
    return this.audio.toggleMute();
  }

  setVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  getViewMode(): EmeraldViewMode {
    return this.viewMode;
  }

  isFirstPersonActive(): boolean {
    return this.fpActive;
  }

  getRendererBackend(): 'three-hybrid' | 'webgl2-voxel' | 'none' {
    return this.firstPerson.getBackendKind();
  }

  getLoaded3dAssetCount(): number {
    return this.firstPerson.getLoadedAssetCount();
  }

  waitFor3dBackend(): Promise<boolean> {
    return this.firstPerson.waitForBackend();
  }

  private syncCanvasVisibility(show3d: boolean): void {
    if (!this.canvas3d) return;
    if (!show3d && !this.canvas3d.hidden) this.firstPerson.look.reset();
    this.canvas3d.hidden = !show3d;
    this.canvas.hidden = show3d;
  }

  private ensureMemoryViews(): void {
    if (!this.exports) return;
    const buf = this.exports.memory.buffer;
    if (!this.views || this.views.u8.buffer !== buf) {
      this.views = createMemoryViews(buf);
      this.refreshFrameImage();
    }
  }

  private isButtonHeld(name: WasmButtonKey): boolean {
    return this.keyPressed.has(name) || this.pointerPressed.has(name);
  }

  private isDirectionButton(name: WasmButtonKey): boolean {
    return DIRECTION_BUTTONS.some((dir) => dir === name);
  }

  private hasKeyCodeForButton(name: WasmButtonKey): boolean {
    for (const code of this.keyCodesPressed) {
      if (KEY_CODE_MAP[code] === name) return true;
    }
    return false;
  }

  private clearKeyCodesForButton(name: WasmButtonKey): void {
    for (const code of this.keyCodesPressed) {
      if (KEY_CODE_MAP[code] === name) {
        this.keyCodesPressed.delete(code);
      }
    }
  }

  private clearPendingInput(): void {
    this.pendingPresses.clear();
    this.blockedDirections.clear();
    this.turnPulse = null;
  }

  private isFpFreeControl(): boolean {
    return (
      this.viewMode === 'fp' &&
      this.exports !== null &&
      this.views !== null &&
      this.firstPerson.isFreeOverworldControl(this.exports, this.views)
    );
  }

  private syncInputMode(): void {
    const nextFp = this.isFpFreeControl();
    if (nextFp === this.fpInputActive) return;
    this.fpInputActive = nextFp;
    this.turnPulse = null;
    this.pendingPresses.clear();
    for (const dir of DIRECTION_BUTTONS) {
      if (this.isButtonHeld(dir)) {
        this.blockedDirections.add(dir);
      } else {
        this.blockedDirections.delete(dir);
      }
    }
  }

  private consumePendingPress(key: WasmButtonKey): void {
    const frames = this.pendingPresses.get(key);
    if (frames === undefined) return;
    if (frames <= 1) {
      this.pendingPresses.delete(key);
    } else {
      this.pendingPresses.set(key, frames - 1);
    }
  }

  setViewMode(mode: EmeraldViewMode, persist = true): void {
    this.viewMode = mode;
    if (mode === '2d') {
      this.fpActive = false;
      this.syncCanvasVisibility(false);
    } else {
      this.firstPerson.resetCamera();
      this.turnPulse = null;
      this.pendingPresses.delete('up');
      this.pendingPresses.delete('down');
    }
    if (persist) {
      try {
        this.storage?.setItem(WASM_VIEW_STORAGE_KEY, mode);
      } catch {
        // Ignore storage errors for view preference
      }
    }
    this.onViewModeChange?.(mode);
    if (this.views) {
      this.ensureMemoryViews();
      this.writeKeys();
      this.renderFrame();
    } else {
      this.syncInputMode();
    }
  }

  toggleViewMode(): EmeraldViewMode {
    const next: EmeraldViewMode = this.viewMode === 'fp' ? '2d' : 'fp';
    this.setViewMode(next, true);
    return next;
  }

  setSpeed(value: number): void {
    this.speed =
      value === Infinity ? Infinity : Math.min(MAX_SPEED, Math.max(MIN_SPEED, value));
    if (this.speed !== Infinity) {
      this.lastFiniteSpeed = this.speed;
    }
    this.resetFpsCounters();
    this.onSpeedChange?.(this.speed, formatWasmSpeed(this.speed));
  }

  getSpeed(): number {
    return this.speed;
  }

  toggleUnlimitedSpeed(): void {
    this.setSpeed(this.speed === Infinity ? this.lastFiniteSpeed : Infinity);
  }

  setButton(
    name: WasmButtonKey,
    isPressed: boolean,
    source: 'key' | 'pointer' = 'key',
  ): void {
    this.ensureMemoryViews();
    this.syncInputMode();
    const set = source === 'pointer' ? this.pointerPressed : this.keyPressed;
    const wasPressed = this.isButtonHeld(name);
    if (isPressed) {
      set.add(name);
      if (!wasPressed && this.fpInputActive && (name === 'left' || name === 'right')) {
        const curFacing = this.firstPerson.getFacing();
        const nextFacing = name === 'left' ? turnDirLeft(curFacing) : turnDirRight(curFacing);
        this.firstPerson.setFacing(nextFacing);
        this.pendingPresses.delete('up');
        this.pendingPresses.delete('down');
        this.turnPulse = { button: dirToButton(nextFacing), frames: 2 };
      } else if (!wasPressed) {
        const suppressFpDirTap =
          this.fpInputActive &&
          (name === 'up' || name === 'down') &&
          (this.turnPulse !== null || this.isButtonHeld('left') || this.isButtonHeld('right'));
        if (!suppressFpDirTap) {
          this.pendingPresses.set(name, 1);
        }
      }
    } else {
      set.delete(name);
      if (source === 'key') {
        this.clearKeyCodesForButton(name);
      }
    }
    const stillHeld = this.isButtonHeld(name);
    if (!stillHeld) this.blockedDirections.delete(name);
    if (typeof document !== 'undefined') {
      document
        .querySelectorAll(`[data-gba-button='${name}']`)
        .forEach((el) => el.classList.toggle('is-pressed', stillHeld));
    }
    this.writeKeys();
  }

  runFrames(frameCount: number, keyMask = 0): void {
    if (!this.exports || !this.views) return;
    const suppressSfx = frameCount > 8 || this.speed > 4;
    for (let i = 0; i < frameCount; i++) {
      this.ensureMemoryViews();
      if (keyMask) {
        this.views.u16[GBA_KEYINPUT_ADDR >>> 1] = GBA_KEY_MASK ^ keyMask;
      } else {
        this.writeKeys(true);
      }
      this.exports.WasmRunFrame();
      this.currentFrame++;
      this.firstPerson.tickTurnGrace();
      this.drainAudioEvents(suppressSfx);
      if (this.softResetPending) {
        this.softResetPending = false;
        const flashCopy = this.getFlashBytes();
        const saved = this.saveFlashIfChanged(true);
        void this.boot(flashCopy, saved);
        return;
      }
    }
    this.ensureMemoryViews();
    if (keyMask) {
      this.views.u16[GBA_KEYINPUT_ADDR >>> 1] = GBA_KEY_MASK;
    } else {
      this.writeKeys();
    }
    this.saveFlashIfChanged(false);
  }

  renderFrame(): void {
    if (!this.exports || !this.views) return;
    this.ensureMemoryViews();
    if (!this.frameImage) return;
    if (this.viewMode === 'fp') {
      try {
        if (this.firstPerson.render(this.exports, this.views, this.frameImage)) {
          this.fpActive = true;
          this.syncCanvasVisibility(true);
          return;
        }
      } catch (err) {
        console.error('First-person render error, falling back to 2D:', err);
      }
    }
    this.fpActive = false;
    this.syncCanvasVisibility(false);
    this.exports.WasmRenderFrame();
    this.ctx.putImageData(this.frameImage, 0, 0);
  }

  getFlashBytes(): Uint8Array {
    if (!this.views) return new Uint8Array(GBA_FLASH_SIZE).fill(0xff);
    return new Uint8Array(
      this.views.u8.subarray(GBA_FLASH_BASE, GBA_FLASH_BASE + GBA_FLASH_SIZE),
    );
  }

  async uploadSave(bytes: Uint8Array): Promise<{ ok: boolean; error?: string }> {
    if (bytes.length !== GBA_FLASH_SIZE) {
      return {
        ok: false,
        error: `Expected a ${GBA_FLASH_SIZE} byte Emerald .sav file, got ${bytes.length} bytes.`,
      };
    }
    const normalized = normalizeSaveForCurrentBuild(bytes);
    if (!normalized) {
      return {
        ok: false,
        error: 'Save file does not contain a valid Pokémon Emerald save slot.',
      };
    }
    let persisted = !this.storage;
    const encoded = bytesToBase64(normalized);
    if (this.storage) {
      try {
        this.storage.setItem(WASM_SAVE_STORAGE_KEY, encoded);
        this.lastSavedFlashHash = hashBytes(normalized);
        persisted = true;
      } catch (err) {
        this.reportStorageError('save upload', err);
      }
    }
    this.keyPressed.clear();
    this.keyCodesPressed.clear();
    this.pointerPressed.clear();
    this.clearPendingInput();
    await this.boot(normalized, persisted);
    return { ok: true };
  }

  async resetSave(): Promise<void> {
    let cleared = true;
    try {
      this.storage?.removeItem(WASM_SAVE_STORAGE_KEY);
    } catch (err) {
      cleared = false;
      this.reportStorageError('save reset', err);
    }
    this.keyPressed.clear();
    this.keyCodesPressed.clear();
    this.pointerPressed.clear();
    this.clearPendingInput();
    const blank = new Uint8Array(GBA_FLASH_SIZE).fill(0xff);
    await this.boot(blank, cleared);
  }

  getState(): EmeraldWasmState | null {
    if (!this.exports || !this.views) return null;
    const { u8, u16 } = this.views;
    const e = this.exports;
    if (
      !e.gSaveBlock1Ptr ||
      !e.gSaveBlock2Ptr ||
      !e.gPlayerAvatar ||
      !e.gObjectEvents ||
      !e.VarGet
    ) {
      return null;
    }
    const saveBlock1 = readU32(u16, e.gSaveBlock1Ptr.value as number);
    const saveBlock2 = readU32(u16, e.gSaveBlock2Ptr.value as number);
    const playerAvatar = e.gPlayerAvatar.value as number;
    const objectEventId = u8[playerAvatar + 5];
    const objectEvent = (e.gObjectEvents.value as number) + objectEventId * 0x24;

    return {
      frame: this.currentFrame,
      trainerId: u16[(saveBlock2 + 0x00a) >>> 1],
      x: readS16(u16, saveBlock1),
      y: readS16(u16, saveBlock1 + 2),
      mapGroup: u8[saveBlock1 + 4],
      mapNum: u8[saveBlock1 + 5],
      elevation: u8[objectEvent + 0x0b] & 0x0f,
      objectX: readS16(u16, objectEvent + 0x10),
      objectY: readS16(u16, objectEvent + 0x12),
      objectEventId,
      littlerootTownState: e.VarGet(0x4050),
      birchLabState: e.VarGet(0x4084),
      littlerootRivalState: e.VarGet(0x408d),
      littlerootIntroState: e.VarGet(0x4092),
      oldaleRivalState: e.VarGet(0x40c7),
      starterMon: e.VarGet(0x4023),
    };
  }

  private async loadModule(): Promise<{ bytes: ArrayBuffer; module: WebAssembly.Module }> {
    if (!this.wasmModulePromise) {
      this.wasmModulePromise = fetch(this.wasmUrl, { cache: 'no-store' })
        .then((res) => {
          if (!res.ok) {
            throw new Error(`Failed to fetch ${this.wasmUrl}: HTTP ${res.status}`);
          }
          return res.arrayBuffer();
        })
        .then(async (bytes) => ({
          bytes,
          module: await WebAssembly.compile(bytes),
        }))
        .catch((err) => {
          this.wasmModulePromise = null;
          throw err;
        });
    }
    return this.wasmModulePromise;
  }

  private async boot(saveBytes?: Uint8Array, markSavePersisted = true): Promise<void> {
    const thisBootId = ++this.bootId;
    this.softResetPending = false;
    this.audio.stopAll();
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.emitStatus('loading emerald wasm…');

    const { bytes, module } = await this.loadModule();
    if (thisBootId !== this.bootId) return;

    const instance = await WebAssembly.instantiate(
      module,
      createGbaWasmImports(
        module,
        () => {
          if (!this.views) {
            throw new Error('WASM memory views not initialized');
          }
          return this.views;
        },
        {
          onSoftReset: () => {
            this.softResetPending = true;
          },
        },
      ),
    );
    if (thisBootId !== this.bootId) return;

    const exports = instance.exports as unknown as EmeraldWasmExports;
    this.exports = exports;
    this.views = createMemoryViews(exports.memory.buffer);
    this.refreshFrameImage();
    this.loadFlashSave(saveBytes, markSavePersisted);
    this.fpInputActive = false;
    this.clearPendingInput();
    this.writeKeys();
    this.syncRtc(true);
    exports.AgbMain();
    this.drainAudioEvents(true);

    this.currentFrame = 0;
    this.gameFrameAccumulator = 0;
    this.resetFpsCounters();

    const sizeMib = (bytes.byteLength / 1024 / 1024).toFixed(1);
    this.statusPrefix = `Pokémon Emerald (${sizeMib} MiB WASM)`;
    this.emitStatus(`${this.statusPrefix} — 60 FPS (1.0x)`);
    this.onSpeedChange?.(this.speed, formatWasmSpeed(this.speed));

    if (typeof window !== 'undefined') {
      const debugHandle: Record<string, unknown> = {
        instance,
        memory: exports.memory,
        runFrames: (count: number, mask?: number) => this.runFrames(count, mask),
        render: () => this.renderFrame(),
        getState: () => this.getState(),
        getViewMode: () => this.getViewMode(),
        setViewMode: (mode: EmeraldViewMode) => this.setViewMode(mode),
        toggleViewMode: () => this.toggleViewMode(),
        isFirstPersonActive: () => this.isFirstPersonActive(),
        isWebGLActive: () => this.firstPerson.hasActiveWebGL(),
        getRendererBackend: () => this.getRendererBackend(),
        getLoaded3dAssetCount: () => this.getLoaded3dAssetCount(),
        waitFor3dBackend: () => this.waitFor3dBackend(),
      };
      this.globalDebugHandle = debugHandle;
      (window as unknown as Record<string, unknown>).__EMERALD_WASM__ = this;
      (window as unknown as Record<string, unknown>).pokeemerald = debugHandle;
    }

    this.renderFrame();
    if (typeof requestAnimationFrame === 'function') {
      this.lastTick = performance.now();
      const loop = (now: number): void => {
        if (thisBootId !== this.bootId) return;
        const elapsedMs = Math.min(100, Math.max(0, now - this.lastTick));
        this.lastTick = now;
        this.syncRtc(false);
        const frames = this.runFramesForTick(elapsedMs);
        if (thisBootId !== this.bootId) return;
        this.renderFrame();
        this.updateFps(frames);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  private drainAudioEvents(suppressSfx: boolean): void {
    const e = this.exports;
    if (
      !e ||
      !this.views ||
      !e.WasmAudioEventCount ||
      !e.WasmAudioEventPtr ||
      !e.WasmAudioClearEvents
    ) {
      return;
    }
    const count = e.WasmAudioEventCount();
    if (count > 0) {
      const ptr = e.WasmAudioEventPtr();
      this.audio.handleWasmEvents(this.views.u16, ptr, count, suppressSfx);
      e.WasmAudioClearEvents();
    }
  }

  private syncRtc(force: boolean): void {
    if (!this.exports?.WasmSetRtcTime) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!force && nowMs - this.lastRtcSyncTime < 1000) return;
    this.lastRtcSyncTime = nowMs;

    const d = new Date();
    const toBcd = (n: number): number => (((Math.floor(n / 10) % 10) << 4) | (n % 10)) & 0xff;
    this.exports.WasmSetRtcTime(
      toBcd(d.getFullYear() % 100),
      toBcd(d.getMonth() + 1),
      toBcd(d.getDate()),
      d.getDay(),
      toBcd(d.getHours()),
      toBcd(d.getMinutes()),
      toBcd(d.getSeconds()),
    );
  }

  private refreshFrameImage(): void {
    if (!this.exports || !this.views) return;
    const ptr = this.exports.WasmDisplayBuffer();
    const size = this.exports.WasmDisplayBufferSize();
    this.frameImage = new ImageData(
      new Uint8ClampedArray(this.exports.memory.buffer, ptr, size),
      GBA_WIDTH,
      GBA_HEIGHT,
    );
  }

  private loadFlashSave(sourceBytes?: Uint8Array, markAsSaved = true): void {
    if (!this.views) return;
    const flash = this.views.u8.subarray(
      GBA_FLASH_BASE,
      GBA_FLASH_BASE + GBA_FLASH_SIZE,
    );
    flash.fill(0xff);

    let shouldUpdateSavedHash = markAsSaved;
    let savedHashOverride: number | null = null;

    if (sourceBytes && sourceBytes.length === GBA_FLASH_SIZE) {
      flash.set(normalizeSaveForCurrentBuild(sourceBytes) ?? sourceBytes);
    } else {
      try {
        const stored = this.storage?.getItem(WASM_SAVE_STORAGE_KEY);
        if (stored) {
          const saved = base64ToBytes(stored);
          if (saved.length === GBA_FLASH_SIZE) {
            const normalized = normalizeSaveForCurrentBuild(saved);
            flash.set(normalized ?? saved);
            if (normalized && normalized !== saved && this.storage) {
              try {
                this.storage.setItem(
                  WASM_SAVE_STORAGE_KEY,
                  bytesToBase64(normalized),
                );
              } catch (err) {
                savedHashOverride = hashBytes(saved);
                this.reportStorageError('save migration', err);
              }
            }
          }
        }
      } catch (err) {
        shouldUpdateSavedHash = false;
        this.reportStorageError('save load', err);
      }
    }

    if (savedHashOverride !== null) {
      this.lastSavedFlashHash = savedHashOverride;
    } else if (shouldUpdateSavedHash) {
      this.lastSavedFlashHash = hashBytes(flash);
    }
    this.lastSaveFlushTime =
      typeof performance !== 'undefined' ? performance.now() : 0;
  }

  private saveFlashIfChanged(force: boolean): boolean {
    if (!this.views) return true;
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!force && now - this.lastSaveFlushTime < SAVE_FLUSH_INTERVAL_MS) {
      return true;
    }
    this.lastSaveFlushTime = now;

    const flash = this.views.u8.subarray(
      GBA_FLASH_BASE,
      GBA_FLASH_BASE + GBA_FLASH_SIZE,
    );
    const hash = hashBytes(flash);
    if (!force && hash === this.lastSavedFlashHash) return true;

    try {
      this.storage?.setItem(WASM_SAVE_STORAGE_KEY, bytesToBase64(flash));
      this.lastSavedFlashHash = hash;
      return true;
    } catch (err) {
      this.reportStorageError('auto-save', err);
      return false;
    }
  }

  private writeKeys(advance = false): void {
    if (!this.views) return;
    this.syncInputMode();
    let held = 0;

    if (this.fpInputActive) {
      if (this.turnPulse) {
        held |= WASM_BUTTON_BITS[this.turnPulse.button];
        if (advance) {
          if (this.turnPulse.frames <= 1) {
            this.turnPulse = null;
          } else {
            this.turnPulse.frames -= 1;
          }
        }
        this.views.u16[GBA_KEYINPUT_ADDR >>> 1] = GBA_KEY_MASK ^ held;
        return;
      }

      const facing = this.firstPerson.getFacing();
      const turningHeld = this.isButtonHeld('left') || this.isButtonHeld('right');
      const emittedPending: WasmButtonKey[] = [];

      for (const key of Object.keys(WASM_BUTTON_BITS) as WasmButtonKey[]) {
        const isHeld = this.isButtonHeld(key);
        const isPending = this.pendingPresses.has(key);
        if (!isHeld && !isPending) continue;
        if (this.isDirectionButton(key) && this.blockedDirections.has(key)) continue;
        if (key === 'left' || key === 'right') {
          // Turning uses the 2-frame pulse in turnPulse so the player pivots cleanly
          continue;
        }
        if ((key === 'up' || key === 'down') && turningHeld) {
          // Prevent stray forward/back step while holding a turn key
          continue;
        }
        if (key === 'up') {
          held |= WASM_BUTTON_BITS[dirToButton(facing)];
        } else if (key === 'down') {
          held |= WASM_BUTTON_BITS[dirToButton(oppositeDir(facing))];
        } else {
          held |= WASM_BUTTON_BITS[key];
        }
        if (isPending) emittedPending.push(key);
      }

      if (advance) {
        for (const key of emittedPending) {
          this.consumePendingPress(key);
        }
      }
    } else {
      const emittedPending: WasmButtonKey[] = [];
      for (const key of Object.keys(WASM_BUTTON_BITS) as WasmButtonKey[]) {
        const isHeld = this.isButtonHeld(key);
        const isPending = this.pendingPresses.has(key);
        if (!isHeld && !isPending) continue;
        if (this.isDirectionButton(key) && this.blockedDirections.has(key)) continue;
        held |= WASM_BUTTON_BITS[key];
        if (isPending) emittedPending.push(key);
      }

      if (advance) {
        for (const key of emittedPending) {
          this.consumePendingPress(key);
        }
      }
    }

    this.views.u16[GBA_KEYINPUT_ADDR >>> 1] = GBA_KEY_MASK ^ held;
  }

  private runFramesForTick(elapsedMs: number): number {
    const start = performance.now();
    const isUnlimited = this.speed === Infinity;
    const frameBudgetMs = isUnlimited
      ? Math.max(MIN_UNLIMITED_FRAME_BUDGET_MS, Math.min(FAST_FRAME_BUDGET_MS, elapsedMs))
      : FAST_FRAME_BUDGET_MS;
    let frameCount: number;

    if (isUnlimited) {
      this.gameFrameAccumulator = 0;
      frameCount = MAX_UNLIMITED_FRAMES_PER_TICK;
    } else {
      this.gameFrameAccumulator += (this.speed * elapsedMs) / (1000 / 60);
      frameCount = Math.floor(this.gameFrameAccumulator);
      this.gameFrameAccumulator -= frameCount;
      if (frameCount === 0) return 0;
    }

    const expectedBootId = this.bootId;
    const maxBatch = isUnlimited ? UNLIMITED_FRAME_BATCH : 64;
    let frames = 0;
    while (
      frames < frameCount &&
      (frames === 0 || performance.now() - start < frameBudgetMs)
    ) {
      const batchSize = Math.min(frameCount - frames, maxBatch);
      this.runFrames(batchSize);
      frames += batchSize;
      if (this.bootId !== expectedBootId) {
        break;
      }
    }
    return frames;
  }

  private resetFpsCounters(): void {
    this.lastFpsUpdate =
      typeof performance !== 'undefined' ? performance.now() : 0;
    this.renderedFrames = 0;
    this.emulatedFrames = 0;
    this.gameFrameAccumulator = 0;
  }

  private updateFps(frameCount: number): void {
    this.renderedFrames++;
    this.emulatedFrames += frameCount;

    const now = performance.now();
    const elapsed = now - this.lastFpsUpdate;
    if (elapsed < 1000) return;

    if (now >= this.statusHoldUntil) {
      const displayFps = Math.round((this.renderedFrames * 1000) / elapsed);
      const gameFps = Math.round((this.emulatedFrames * 1000) / elapsed);
      this.emitStatus(
        `${this.statusPrefix} — Display ${displayFps} FPS, Game ${gameFps} FPS (${(gameFps / 60).toFixed(1)}x)`,
      );
    }
    this.lastFpsUpdate = now;
    this.renderedFrames = 0;
    this.emulatedFrames = 0;
  }

  private emitStatus(text: string): void {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now < this.statusHoldUntil) return;
    this.onStatus?.(text);
  }

  private emitError(text: string): void {
    if (this.onError) {
      this.onError(text);
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    this.statusHoldUntil = now + ERROR_STATUS_HOLD_MS;
    this.onStatus?.(text);
  }

  private reportStorageError(context: string, err: unknown): void {
    const isQuota =
      (err instanceof Error && err.name === 'QuotaExceededError') ||
      (typeof DOMException !== 'undefined' &&
        err instanceof DOMException &&
        err.name === 'QuotaExceededError');
    if (isQuota) {
      this.emitError(
        `Storage quota exceeded during ${context}; save changes remain in memory only.`,
      );
      return;
    }
    const detail = err instanceof Error ? err.message : String(err);
    this.emitError(`Storage failure during ${context}: ${detail}`);
  }

  private isInteractiveControlFocused(event: KeyboardEvent): boolean {
    if (typeof document === 'undefined') return false;
    const activeEl =
      document.activeElement instanceof Element && document.activeElement !== document.body
        ? document.activeElement
        : null;
    const targetEl = event.target instanceof Element ? event.target : null;
    const focused = activeEl ?? targetEl;
    if (!focused) return false;
    return Boolean(focused.closest(INTERACTIVE_CONTROL_SELECTOR));
  }

  private attachListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.cleanups.length > 0) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      this.audio.unlock();
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'KeyV' && !event.repeat && !this.isInteractiveControlFocused(event)) {
        event.preventDefault();
        this.toggleViewMode();
        return;
      }
      const name = KEY_CODE_MAP[event.code];
      if (!name) return;
      if (this.isInteractiveControlFocused(event)) {
        return;
      }
      event.preventDefault();
      this.keyCodesPressed.add(event.code);
      this.setButton(name, true, 'key');
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      const name = KEY_CODE_MAP[event.code];
      if (!name) return;
      const hadCode = this.keyCodesPressed.delete(event.code);
      const aliasStillHeld = this.hasKeyCodeForButton(name);
      if (this.isInteractiveControlFocused(event)) {
        if (hadCode && !aliasStillHeld && this.keyPressed.has(name)) {
          this.setButton(name, false, 'key');
        }
        return;
      }
      event.preventDefault();
      if (!aliasStillHeld) {
        this.setButton(name, false, 'key');
      }
    };

    const pointersByButton = new Map<WasmButtonKey, Set<number>>();
    const dpadEl = document.querySelector<HTMLElement>('.dpad');
    const dpadPointerButtons = new Map<number, WasmButtonKey | null>();
    const touchButtons = Array.from(
      document.querySelectorAll<HTMLElement>('[data-gba-button]'),
    );

    if (this.canvas3d) {
      this.cleanups.push(this.firstPerson.look.attach(this.canvas3d, () => this.fpActive && this.isFpFreeControl()));
    }
    const clearHeldInput = (): void => {
      this.firstPerson.look.reset();
      const activePointerIds = new Set<number>(dpadPointerButtons.keys());
      for (const ids of pointersByButton.values()) {
        for (const id of ids) activePointerIds.add(id);
      }
      this.keyCodesPressed.clear();
      this.clearPendingInput();
      for (const btn of Array.from(this.keyPressed)) {
        this.setButton(btn, false, 'key');
      }
      for (const btn of Array.from(this.pointerPressed)) {
        this.setButton(btn, false, 'pointer');
      }
      this.clearPendingInput();
      dpadPointerButtons.clear();
      pointersByButton.clear();
      for (const pointerId of activePointerIds) {
        for (const el of [dpadEl, ...touchButtons]) {
          if (!el) continue;
          try {
            if (el.hasPointerCapture?.(pointerId)) {
              el.releasePointerCapture?.(pointerId);
            }
          } catch {
            // Best-effort pointer release
          }
        }
      }
      if (this.views) {
        this.ensureMemoryViews();
        this.writeKeys();
      }
    };

    const onBlur = (): void => {
      clearHeldInput();
    };

    const flush = (): void => {
      this.saveFlashIfChanged(true);
    };
    const onVisChange = (): void => {
      if (document.visibilityState === 'hidden') {
        clearHeldInput();
        flush();
      }
    };
    const onPageHide = (): void => {
      clearHeldInput();
      flush();
    };

    const onDocPointerDown = (): void => {
      this.audio.unlock();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisChange);
    document.addEventListener('pointerdown', onDocPointerDown);

    this.cleanups.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisChange);
      document.removeEventListener('pointerdown', onDocPointerDown);
    });

    this.cleanups.push(attachTouchControlActivation((name) => {
      if (!Object.hasOwn(WASM_BUTTON_BITS, name)) return;
      const button = name as WasmButtonKey;
      this.audio.unlock();
      if (this.isButtonHeld(button)) return;
      this.setButton(button, true);
      this.setButton(button, false);
    }, document));

    const addPointerButton = (btn: WasmButtonKey, pointerId: number): void => {
      let ids = pointersByButton.get(btn);
      if (!ids) {
        ids = new Set<number>();
        pointersByButton.set(btn, ids);
      }
      ids.add(pointerId);
      this.setButton(btn, true, 'pointer');
    };

    const removePointerButton = (btn: WasmButtonKey, pointerId: number): void => {
      const ids = pointersByButton.get(btn);
      if (!ids || !ids.delete(pointerId)) return;
      if (ids.size === 0) {
        pointersByButton.delete(btn);
        this.setButton(btn, false, 'pointer');
      }
    };

    const releasePointer = (pointerId: number): void => {
      dpadPointerButtons.delete(pointerId);
      for (const [btn, ids] of pointersByButton) {
        if (!ids.delete(pointerId)) continue;
        if (ids.size === 0) {
          pointersByButton.delete(btn);
          this.setButton(btn, false, 'pointer');
        }
      }
    };

    const resolveDpadButton = (event: PointerEvent): WasmButtonKey | null => {
      if (!dpadEl) return null;
      let hovered: Element | null = null;
      if (typeof document.elementFromPoint === 'function') {
        hovered = document.elementFromPoint(event.clientX, event.clientY);
      } else if (event.target instanceof Element) {
        hovered = event.target;
      }
      const btnEl = hovered?.closest?.('[data-gba-button]');
      if (!btnEl || !(btnEl instanceof HTMLElement) || !dpadEl.contains(btnEl)) {
        return null;
      }
      const raw = btnEl.dataset.gbaButton;
      return raw && raw in WASM_BUTTON_BITS ? (raw as WasmButtonKey) : null;
    };

    const onContextMenu = (event: Event): void => {
      event.preventDefault();
    };

    if (dpadEl) {
      const onDpadPointerDown = (event: Event): void => {
        const pe = event as PointerEvent;
        if (pe.pointerType === 'mouse' && pe.button !== 0) return;
        event.preventDefault();
        this.audio.unlock();
        const prevBtn = dpadPointerButtons.get(pe.pointerId) ?? null;
        const nextBtn = resolveDpadButton(pe);
        if (prevBtn && prevBtn !== nextBtn) {
          removePointerButton(prevBtn, pe.pointerId);
        }
        dpadPointerButtons.set(pe.pointerId, nextBtn);
        if (nextBtn) {
          addPointerButton(nextBtn, pe.pointerId);
        }
        try {
          dpadEl.setPointerCapture?.(pe.pointerId);
        } catch {
          // Best-effort pointer capture on D-pad zone
        }
      };

      const onDpadPointerMove = (event: Event): void => {
        const pe = event as PointerEvent;
        if (!dpadPointerButtons.has(pe.pointerId)) return;
        event.preventDefault();
        const prevBtn = dpadPointerButtons.get(pe.pointerId) ?? null;
        const nextBtn = resolveDpadButton(pe);
        if (prevBtn === nextBtn) return;
        if (prevBtn) {
          removePointerButton(prevBtn, pe.pointerId);
        }
        dpadPointerButtons.set(pe.pointerId, nextBtn);
        if (nextBtn) {
          addPointerButton(nextBtn, pe.pointerId);
        }
      };

      const onDpadPointerEnd = (event: Event): void => {
        const pe = event as PointerEvent;
        if (!dpadPointerButtons.has(pe.pointerId)) return;
        releasePointer(pe.pointerId);
        try {
          if (dpadEl.hasPointerCapture?.(pe.pointerId)) {
            dpadEl.releasePointerCapture?.(pe.pointerId);
          }
        } catch {
          // Best-effort pointer release
        }
      };

      dpadEl.addEventListener('pointerdown', onDpadPointerDown);
      dpadEl.addEventListener('pointermove', onDpadPointerMove);
      dpadEl.addEventListener('pointerup', onDpadPointerEnd);
      dpadEl.addEventListener('pointercancel', onDpadPointerEnd);
      dpadEl.addEventListener('contextmenu', onContextMenu);
      this.cleanups.push(() => {
        dpadEl.removeEventListener('pointerdown', onDpadPointerDown);
        dpadEl.removeEventListener('pointermove', onDpadPointerMove);
        dpadEl.removeEventListener('pointerup', onDpadPointerEnd);
        dpadEl.removeEventListener('pointercancel', onDpadPointerEnd);
        dpadEl.removeEventListener('contextmenu', onContextMenu);
      });
    }

    for (const el of touchButtons) {
      if (dpadEl?.contains(el)) continue;
      const raw = el.dataset.gbaButton;
      if (!raw || !(raw in WASM_BUTTON_BITS)) continue;
      const btn = raw as WasmButtonKey;

      const onPointerDown = (event: Event): void => {
        const pe = event as PointerEvent;
        if (pe.pointerType === 'mouse' && pe.button !== 0) return;
        event.preventDefault();
        addPointerButton(btn, pe.pointerId);
        try {
          el.setPointerCapture?.(pe.pointerId);
        } catch {
          // Best-effort pointer capture
        }
      };

      el.addEventListener('pointerdown', onPointerDown);
      el.addEventListener('contextmenu', onContextMenu);
      this.cleanups.push(() => {
        el.removeEventListener('pointerdown', onPointerDown);
        el.removeEventListener('contextmenu', onContextMenu);
      });
    }

    const onPointerUp = (event: Event): void => {
      releasePointer((event as PointerEvent).pointerId);
    };
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    this.cleanups.push(() => {
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);
    });
  }
}
