import { readS16, readU32 } from './gbaBios';
import { FieldLook } from './fieldLook';
import { isSurfaceWater } from './fieldSurface';
import { fieldLiftAt, type FieldRelief } from './fieldRelief';
import { deckPitch, floorAt, type FieldFloors } from './fieldDecks';
import { WEATHER_SANDSTORM, WEATHER_VOLCANIC_ASH } from './voxelWeather';
import {
  ATLAS_SIZE,
  SPRITE_ATLAS_H,
  SPRITE_ATLAS_W,
  TilesetRegistry,
  bgr555ToRgba,
  computeVramSignature,
  decodeAtlasInto,
  decodeBg0Overlay,
  decodeLiveObjectSprites,
  getMetatileAttr,
  globalAddr,
  hashUint32Array,
  type DecodedAtlas,
} from './voxelAtlas';
import { GENERAL_OUTDOOR_RULE } from './emeraldTilesetRules';
import { buildVoxelScene, type BuiltVoxelScene, type HybridPropRole, type IndoorActorCell } from './voxelSceneBuilder';
import { resolveActiveConnectionStrips, type SeamTilesetStrip } from './voxelConnections';
import { resolveSurfaceY } from './voxelProps';
import { VoxelWebGLRenderer, type VoxelFrameParams } from './VoxelWebGLRenderer';
import type { SpriteAtlasEntry } from './voxelAtlas';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type EmeraldWasmExports,
  type WasmButtonKey,
  type WasmMemoryViews,
} from './types';

export type EmeraldViewMode = '2d' | 'fp';
export type CardinalDir = 1 | 2 | 3 | 4; // DIR_SOUTH=1, DIR_NORTH=2, DIR_WEST=3, DIR_EAST=4

export const WASM_VIEW_STORAGE_KEY = 'pokeemerald.wasm.view.v1';

const OBJECT_EVENTS_COUNT = 16;
const OBJECT_EVENT_SIZE = 0x24;
const SPRITE_SIZE = 0x44;

// Metatile behaviors used by classifyMetatile()
const MB_SECRET_BASE_WALL = 0x01;
const MB_TALL_GRASS = 0x02;
const MB_LONG_GRASS = 0x03;
const MB_DEEP_SAND = 0x06;
const MB_SHORT_GRASS = 0x07;
const MB_CAVE = 0x08;
const MB_ICE = 0x20;
const MB_SAND = 0x21;
const MB_ASHGRASS = 0x24;
const MB_JUMP_EAST = 0x38;
const MB_JUMP_WEST = 0x39;
const MB_JUMP_NORTH = 0x3a;
const MB_JUMP_SOUTH = 0x3b;
const MB_NON_ANIMATED_DOOR = 0x60;
const MB_LADDER = 0x61;
const MB_EAST_ARROW_WARP = 0x62;
const MB_WEST_ARROW_WARP = 0x63;
const MB_NORTH_ARROW_WARP = 0x64;
const MB_SOUTH_ARROW_WARP = 0x65;
const MB_ANIMATED_DOOR = 0x69;
const MB_WATER_DOOR = 0x6c;
const MB_COUNTER = 0x80;
const MB_PC = 0x83;
const MB_REGION_MAP = 0x85;
const MB_TELEVISION = 0x86;
const MB_POKEBLOCK_FEEDER = 0x87;
const MB_SLOT_MACHINE = 0x89;
const MB_ROULETTE = 0x8a;
const MB_CLOSED_SOOTOPOLIS_DOOR = 0x8b;
const MB_TRICK_HOUSE_PUZZLE_DOOR = 0x8c;
const MB_PETALBURG_GYM_DOOR = 0x8d;
const MB_BERRY_TREE_SOIL = 0xa0;
const MB_PICTURE_BOOK_SHELF = 0xe0;
const MB_BOOKSHELF = 0xe1;
const MB_POKEMON_CENTER_BOOKSHELF = 0xe2;
const MB_VASE = 0xe3;
const MB_TRASH_CAN = 0xe4;
const MB_SHOP_SHELF = 0xe5;
const MB_SKY_PILLAR_CLOSED_DOOR = 0xea;

const DIR_SOUTH: CardinalDir = 1;
const DIR_NORTH: CardinalDir = 2;
const DIR_WEST: CardinalDir = 3;
const DIR_EAST: CardinalDir = 4;

const EYE_HEIGHT = 0.72;
const CAMERA_FRAME_MS = 1000 / 60;

function isDoorBehavior(behavior: number): boolean {
  return (
    behavior === MB_ANIMATED_DOOR ||
    behavior === MB_NON_ANIMATED_DOOR ||
    behavior === MB_WATER_DOOR ||
    behavior === MB_CLOSED_SOOTOPOLIS_DOOR ||
    behavior === MB_TRICK_HOUSE_PUZZLE_DOOR ||
    behavior === MB_PETALBURG_GYM_DOOR ||
    behavior === MB_SKY_PILLAR_CLOSED_DOOR
  );
}

export function readMapBorderBlocks(
  views: WasmMemoryViews,
  mapLayoutPtr: number,
): readonly [number, number, number, number] | null {
  if (!mapLayoutPtr) return null;
  const borderPtr = readU32(views.u16, mapLayoutPtr + 0x08);
  const idx = borderPtr >>> 1;
  if (!borderPtr || idx + 3 >= views.u16.length) return null;
  return [
    views.u16[idx] & 0x03ff,
    views.u16[idx + 1] & 0x03ff,
    views.u16[idx + 2] & 0x03ff,
    views.u16[idx + 3] & 0x03ff,
  ];
}

export interface DoorCameraInput {
  camZ: number;
  gx: number;
  gz: number;
  facing: CardinalDir;
  isOutdoor: boolean;
  isDoorAt: (x: number, z: number) => boolean;
  isSolidAt: (x: number, z: number) => boolean;
}

export function computeOutdoorDoorCamZ(input: DoorCameraInput): number {
  const { camZ, gx, gz, facing, isOutdoor, isDoorAt, isSolidAt } = input;
  if (!isOutdoor) return camZ;

  const onDoor = isDoorAt(gx, gz);
  const southOfDoor = !onDoor && facing === DIR_NORTH && isDoorAt(gx, gz - 1);
  if (!onDoor && !southOfDoor) return camZ;

  // Exiting/turning on a door tile: keep camera just clear of the front wall face (z = gz + 1.0)
  if (onDoor && facing !== DIR_NORTH) {
    return Math.max(camZ, gz + 1.18);
  }

  // Facing north into an outdoor door: step back so the full door, trim, and flanking wall stay readable
  const doorZ = onDoor ? gz : gz - 1;
  const desiredZ = doorZ + 2.55;
  const minClearZ = doorZ + 1.18;
  let maxSafeZ = desiredZ;
  for (let checkZ = doorZ + 1; checkZ <= doorZ + 2; checkZ++) {
    if (isSolidAt(gx, checkZ)) {
      maxSafeZ = Math.min(maxSafeZ, checkZ - 0.30);
      break;
    }
  }
  const targetZ = Math.max(minClearZ, maxSafeZ);
  return Math.max(camZ, targetZ);
}

// Frame nearby siding without moving the player or looking through the wall behind them.
export function frameOutdoorFacade(
  x: number, z: number, yaw: number, width: number, cells: Uint8Array,
  clear: (x: number, z: number) => boolean,
) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const align = Math.max(Math.abs(cos), Math.abs(sin));
  const unchanged = { x, z };
  if (align <= Math.sqrt(0.75)) return unchanged;
  const dx = Math.round(cos), dz = Math.round(sin);
  const gx = Math.floor(x), gz = Math.floor(z);
  const at = (n: number) => gx + n * dx < 0 || gx + n * dx >= width
    ? undefined : cells[(gz + n * dz) * width + gx + n * dx];
  const steps = at(1) === 4 ? 1 : at(1) === 0 && at(2) === 4 ? 2 : 0;
  if (!steps) return unchanged;
  const behind = gx - dx, backZ = gz - dz;
  if (behind < 0 || behind >= width || cells[backZ * width + behind] !== 0 || !clear(behind, backZ)) return unchanged;
  const distance = (gx + 0.5 - x) * dx + (gz + 0.5 - z) * dz + steps - 0.5;
  const weight = (align * align - 0.75) * 4;
  const offset = Math.min(1.15, (2 - distance) * 0.77) * weight * (2 - weight);
  return { x: x - dx * offset, z: z - dz * offset };
}

function callZeroArg(exp: WebAssembly.ExportValue | undefined): number {
  return typeof exp === 'function' ? Number((exp as () => number)()) : 0;
}

export function dirToVector(dir: CardinalDir): { dx: number; dy: number } {
  switch (dir) {
    case DIR_NORTH:
      return { dx: 0, dy: -1 };
    case DIR_SOUTH:
      return { dx: 0, dy: 1 };
    case DIR_WEST:
      return { dx: -1, dy: 0 };
    default:
      return { dx: 1, dy: 0 };
  }
}

export function dirToYaw(dir: CardinalDir): number {
  switch (dir) {
    case DIR_EAST:
      return 0;
    case DIR_SOUTH:
      return Math.PI * 0.5;
    case DIR_WEST:
      return Math.PI;
    default:
      return -Math.PI * 0.5;
  }
}

export function turnDirLeft(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_WEST;
    case DIR_WEST:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_EAST;
    default:
      return DIR_NORTH;
  }
}

export function turnDirRight(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_EAST;
    case DIR_EAST:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_WEST;
    default:
      return DIR_NORTH;
  }
}

export function oppositeDir(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case DIR_NORTH:
      return DIR_SOUTH;
    case DIR_SOUTH:
      return DIR_NORTH;
    case DIR_WEST:
      return DIR_EAST;
    default:
      return DIR_WEST;
  }
}

export function dirToButton(dir: CardinalDir): WasmButtonKey {
  switch (dir) {
    case DIR_NORTH:
      return 'up';
    case DIR_SOUTH:
      return 'down';
    case DIR_WEST:
      return 'left';
    default:
      return 'right';
  }
}

export function normalizeAngleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export type TileVisualKind =
  | 'floor'
  | 'water'
  | 'grass'
  | 'door'
  | 'half'
  | 'wall'
  | 'tallWall';

export interface TileClassification {
  kind: TileVisualKind;
  height: number;
  isWarp: boolean;
}

export function classifyMetatile(
  collision: number,
  behavior: number,
  isOutdoor: boolean,
): TileClassification {
  if (
    behavior === MB_ANIMATED_DOOR ||
    behavior === MB_NON_ANIMATED_DOOR ||
    behavior === MB_WATER_DOOR ||
    behavior === MB_CLOSED_SOOTOPOLIS_DOOR ||
    behavior === MB_TRICK_HOUSE_PUZZLE_DOOR ||
    behavior === MB_PETALBURG_GYM_DOOR ||
    behavior === MB_SKY_PILLAR_CLOSED_DOOR
  ) {
    return { kind: 'door', height: isOutdoor ? 1.08 : 0.96, isWarp: true };
  }

  if (
    behavior === MB_EAST_ARROW_WARP ||
    behavior === MB_WEST_ARROW_WARP ||
    behavior === MB_NORTH_ARROW_WARP ||
    behavior === MB_SOUTH_ARROW_WARP ||
    behavior === MB_LADDER
  ) {
    return { kind: 'floor', height: 0, isWarp: true };
  }

  if (
    behavior === MB_TALL_GRASS ||
    behavior === MB_LONG_GRASS ||
    behavior === MB_ASHGRASS
  ) {
    return { kind: 'grass', height: 0.24, isWarp: false };
  }

  if (isSurfaceWater(behavior)) {
    return { kind: 'water', height: 0, isWarp: false };
  }

  if (
    behavior === MB_COUNTER ||
    behavior === MB_JUMP_EAST ||
    behavior === MB_JUMP_WEST ||
    behavior === MB_JUMP_NORTH ||
    behavior === MB_JUMP_SOUTH ||
    behavior === MB_VASE ||
    behavior === MB_TRASH_CAN ||
    behavior === MB_BERRY_TREE_SOIL
  ) {
    return { kind: 'half', height: 0.44, isWarp: false };
  }

  if (
    behavior === MB_SECRET_BASE_WALL ||
    behavior === MB_CAVE ||
    behavior === MB_BOOKSHELF ||
    behavior === MB_PICTURE_BOOK_SHELF ||
    behavior === MB_POKEMON_CENTER_BOOKSHELF ||
    behavior === MB_SHOP_SHELF ||
    behavior === MB_PC ||
    behavior === MB_REGION_MAP ||
    behavior === MB_TELEVISION ||
    behavior === MB_POKEBLOCK_FEEDER ||
    behavior === MB_SLOT_MACHINE ||
    behavior === MB_ROULETTE
  ) {
    return { kind: 'wall', height: 1.0, isWarp: false };
  }

  if (collision !== 0) {
    if (
      behavior === MB_SHORT_GRASS ||
      behavior === MB_SAND ||
      behavior === MB_DEEP_SAND ||
      behavior === MB_ICE
    ) {
      return { kind: 'half', height: 0.45, isWarp: false };
    }
    return {
      kind: isOutdoor ? 'tallWall' : 'wall',
      height: isOutdoor ? 1.12 : 0.98,
      isWarp: false,
    };
  }

  return { kind: 'floor', height: 0, isWarp: false };
}

function getCb2OverworldIndex(exports: EmeraldWasmExports): number {
  const table = exports.__indirect_function_table;
  const fn = exports.CB2_Overworld;
  if (!(table instanceof WebAssembly.Table) || typeof fn !== 'function') {
    return -1;
  }
  for (let i = 0; i < table.length; i++) {
    if (table.get(i) === fn) return i;
  }
  return -1;
}

interface VoxelBackend {
  readonly canvas: HTMLCanvasElement;
  isContextLost(): boolean;
  needsRebuild(): boolean;
  uploadAtlas(composite: Uint32Array, cutout: Uint32Array): void;
  uploadScene(scene: BuiltVoxelScene): void;
  uploadSprites(pixels: Uint32Array): void;
  uploadBg0(pixels: Uint32Array): void;
  render(params: VoxelFrameParams, sprites: readonly SpriteAtlasEntry[]): void;
  dispose(): void;
  getLoadedPropRoles?: () => ReadonlySet<HybridPropRole>;
  usesStylizedMaterials?: () => boolean;
  whenAssetsReady?: () => Promise<void>;
}

export class FirstPersonRenderer {
  private webgl: VoxelBackend | null = null;
  private webglFailed = false;
  private backendKind: 'three-hybrid' | 'webgl2-voxel' | 'none' = 'none';
  private pendingCanvas: HTMLCanvasElement | null = null;
  private hybridLoadPromise: Promise<void> | null = null;
  private hybridCtor: (new (
    canvas: HTMLCanvasElement,
    width?: number,
    height?: number,
    options?: { onAssetsUpdated?: () => void },
  ) => VoxelBackend) | null = null;
  private lastAssetRoleCount = -1;
  private hybridMode = false;
  private readonly tilesetRegistry = new TilesetRegistry();

  private readonly atlas: DecodedAtlas = {
    composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
    cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
    base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
    over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
    bgPalette: new Uint32Array(256),
    objPalette: new Uint32Array(256),
    signature: 0,
  };
  private readonly spriteAtlas = new Uint32Array(SPRITE_ATLAS_W * SPRITE_ATLAS_H);
  private readonly bg0Palette = new Uint32Array(256);
  private readonly bg0Pixels = new Uint32Array(GBA_WIDTH * GBA_HEIGHT);

  private cb2OverworldIdx = -1;
  private lastWasmExports: EmeraldWasmExports | null = null;

  private lastSceneKey = '';
  private lastSolidActorKey = '';
  private lastMapBlocks = new Uint16Array(0);
  private sceneCells: Uint8Array = new Uint8Array(0);
  private relief?: FieldRelief;
  private floors?: FieldFloors;
  private lastAtlasSig = 0;
  private lastSpriteHash = 0;
  private lastBg0Hash = 0;
  private frameCounter = 0;
  private startTimeMs = typeof performance !== 'undefined' ? performance.now() : 0;

  private camX = 0;
  private camY = EYE_HEIGHT;
  private camZ = 0;
  readonly look = new FieldLook();
  private camYaw = dirToYaw(DIR_SOUTH);
  private lastCameraTimeMs: number | null = null;
  private facing: CardinalDir = DIR_SOUTH;
  private turnGraceFrames = 0;
  private lastMapKey = -1;
  private initialized = false;
  private readonly npcSmooth = new Map<number, { x: number; z: number }>();

  attachWebGLCanvas(canvas: HTMLCanvasElement | null): boolean {
    if (!canvas) {
      this.pendingCanvas = null;
      this.hybridMode = false;
      this.webgl?.dispose();
      this.webgl = null;
      this.backendKind = 'none';
      this.hybridLoadPromise = null;
      return false;
    }
    if (this.webgl?.canvas === canvas && !this.webgl.isContextLost() && !this.webgl.needsRebuild()) {
      return true;
    }
    this.pendingCanvas = canvas;
    this.hybridMode = false;
    this.hybridLoadPromise = null;
    this.webgl?.dispose();
    this.webgl = null;
    this.backendKind = 'none';
    try {
      this.webgl = new VoxelWebGLRenderer(canvas, GBA_WIDTH * 2, GBA_HEIGHT * 2);
      this.backendKind = 'webgl2-voxel';
      this.webglFailed = false;
      this.lastSceneKey = '';
      this.lastAssetRoleCount = -1;
      this.lastAtlasSig = 0;
      this.lastSpriteHash = 0;
      this.lastBg0Hash = 0;
      return true;
    } catch (err) {
      console.warn('WebGL2 voxel renderer unavailable, falling back to 2D:', err);
      this.webgl = null;
      this.backendKind = 'none';
      this.webglFailed = true;
      return false;
    }
  }

  attachHybridCanvas(canvas: HTMLCanvasElement | null): boolean {
    if (!canvas) {
      return this.attachWebGLCanvas(null);
    }
    if (
      this.hybridMode &&
      this.webgl?.canvas === canvas &&
      !this.webgl.isContextLost() &&
      !this.webgl.needsRebuild()
    ) {
      return true;
    }
    // Three logs errors before throwing on unsupported devices. Check the
    // actual game canvas first, using the attributes needed by its renderer.
    let context: WebGL2RenderingContext | null = null;
    try {
      context = canvas.getContext('webgl2', {
        antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance',
      });
    } catch {
      // Browsers can deny context creation as well as returning null.
    }
    if (!context) return this.attachWebGLCanvas(null);
    // The desktop frame is 720 CSS pixels wide. Render at that width to
    // avoid magnifying a 480px scene. Keep a smaller buffer on narrow screens.
    const scale = typeof window !== 'undefined' && window.innerWidth >= 800 ? 3 : 2;
    const width = GBA_WIDTH * scale;
    const height = GBA_HEIGHT * scale;
    this.pendingCanvas = canvas;
    this.hybridMode = true;
    if (this.webgl) {
      this.webgl.dispose();
      this.webgl = null;
      this.backendKind = 'none';
    }
    this.webglFailed = false;
    this.lastSceneKey = '';
    this.lastSolidActorKey = '';
    this.lastAssetRoleCount = -1;
    this.lastAtlasSig = 0;
    this.lastSpriteHash = 0;
    this.lastBg0Hash = 0;

    if (this.hybridCtor) {
      try {
        this.webgl = new this.hybridCtor(canvas, width, height, {
          onAssetsUpdated: () => {
            this.lastSceneKey = '';
            this.lastAssetRoleCount = -1;
          },
        });
        this.backendKind = 'three-hybrid';
        this.webglFailed = false;
        return true;
      } catch (err) {
        console.warn('ThreeHybridRenderer rebuild failed, falling back to WebGL2 voxel renderer:', err);
        return this.attachWebGLCanvas(canvas);
      }
    }

    if (!this.hybridLoadPromise) {
      this.hybridLoadPromise = import('./ThreeHybridRenderer')
        .then(({ ThreeHybridRenderer }) => {
          this.hybridCtor = ThreeHybridRenderer;
          if (this.pendingCanvas !== canvas || !this.hybridMode) return;
          this.webgl = new ThreeHybridRenderer(canvas, width, height, {
            onAssetsUpdated: () => {
              this.lastSceneKey = '';
              this.lastAssetRoleCount = -1;
            },
          });
          this.backendKind = 'three-hybrid';
          this.webglFailed = false;
        })
        .catch((err) => {
          if (this.pendingCanvas !== canvas || !this.hybridMode) return;
          console.warn('ThreeHybridRenderer unavailable, falling back to WebGL2 voxel renderer:', err);
          this.attachWebGLCanvas(canvas);
        });
    }
    return true;
  }

  getBackendKind(): 'three-hybrid' | 'webgl2-voxel' | 'none' {
    return this.backendKind;
  }

  getLoadedAssetCount(): number {
    return this.webgl?.getLoadedPropRoles?.().size ?? 0;
  }

  async waitForBackend(): Promise<boolean> {
    if (this.hybridLoadPromise) {
      await this.hybridLoadPromise;
    }
    if (this.webgl?.whenAssetsReady) {
      await this.webgl.whenAssetsReady();
    }
    return this.hasActiveWebGL();
  }

  hasActiveWebGL(): boolean {
    return this.webgl !== null &&
      !this.webglFailed &&
      !this.webgl.isContextLost() &&
      !this.webgl.needsRebuild();
  }

  dispose(): void {
    this.pendingCanvas = null;
    this.hybridLoadPromise = null;
    this.webgl?.dispose();
    this.webgl = null;
    this.backendKind = 'none';
    this.resetCamera();
  }

  getFacing(): CardinalDir {
    return this.facing;
  }

  setFacing(dir: CardinalDir): void {
    this.facing = dir;
    this.turnGraceFrames = 10;
  }

  tickTurnGrace(): void {
    if (this.turnGraceFrames > 0) this.turnGraceFrames--;
  }

  resetCamera(): void {
    this.look.reset();
    this.relief = undefined;
    this.floors = undefined;
    this.initialized = false;
    this.lastCameraTimeMs = null;
    this.camY = EYE_HEIGHT;
    this.facing = DIR_SOUTH;
    this.camYaw = dirToYaw(DIR_SOUTH);
    this.lastMapKey = -1;
    this.lastSceneKey = '';
    this.lastSolidActorKey = '';
    this.lastAssetRoleCount = -1;
    this.lastAtlasSig = 0;
    this.lastSpriteHash = 0;
    this.lastBg0Hash = 0;
    this.turnGraceFrames = 0;
    this.npcSmooth.clear();
  }

  isInOverworld(exports: EmeraldWasmExports, views: WasmMemoryViews): boolean {
    if (exports !== this.lastWasmExports) {
      this.lastWasmExports = exports;
      this.cb2OverworldIdx = getCb2OverworldIndex(exports);
      this.resetCamera();
    }
    if (
      !exports.gMain ||
      !exports.gSaveBlock1Ptr ||
      !exports.gMapHeader ||
      !exports.gBackupMapLayout ||
      !exports.gPlayerAvatar ||
      !exports.gObjectEvents
    ) {
      return false;
    }
    const mainAddr = globalAddr(exports.gMain);
    if ((views.u8[mainAddr + 0x439] & 0x02) !== 0) return false; // inBattle

    const cb2 = readU32(views.u16, mainAddr + 4);
    if (this.cb2OverworldIdx >= 0 && cb2 !== this.cb2OverworldIdx) {
      return false;
    }

    const layoutAddr = globalAddr(exports.gBackupMapLayout);
    const width = readS16(views.u16, layoutAddr);
    const height = readS16(views.u16, layoutAddr + 4);
    const mapPtr = readU32(views.u16, layoutAddr + 8);
    if (width <= 0 || height <= 0 || mapPtr === 0) return false;

    const mapHeaderAddr = globalAddr(exports.gMapHeader);
    return readU32(views.u16, mapHeaderAddr) !== 0;
  }

  isFreeOverworldControl(exports: EmeraldWasmExports, views: WasmMemoryViews): boolean {
    if (!this.hasActiveWebGL() || !this.isInOverworld(exports, views)) return false;
    if (callZeroArg(exports.ArePlayerFieldControlsLocked) !== 0) return false;
    if (callZeroArg(exports.ScriptContext_IsEnabled) !== 0) return false;
    const playerAvatar = globalAddr(exports.gPlayerAvatar);
    if (playerAvatar && views.u8[playerAvatar + 6] !== 0) return false; // preventStep during ledges/transitions
    return true;
  }

  private readFadeState(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
  ): { amount: number; color: [number, number, number] } {
    const pf = globalAddr(exports.gPaletteFade);
    if (!pf) return { amount: 0, color: [0, 0, 0] };
    const active = (views.u8[pf + 7] & 0x80) !== 0;
    if (!active) return { amount: 0, color: [0, 0, 0] };
    const word4 = views.u16[(pf + 4) >>> 1];
    const y = (word4 >> 6) & 0x1f;
    if (y === 0) return { amount: 0, color: [0, 0, 0] };
    const word8 = views.u16[(pf + 8) >>> 1];
    const mode = (word8 >> 8) & 0x03; // 0=NORMAL_FADE (0..16), 1=FAST_FADE (0..31)
    const denom = mode === 0 && y <= 16 ? 16 : 31;
    const blendColor = views.u16[(pf + 6) >>> 1] & 0x7fff;
    const rgba = bgr555ToRgba(blendColor);
    return {
      amount: Math.min(1, y / denom),
      color: [(rgba & 0xff) / 255, ((rgba >> 8) & 0xff) / 255, ((rgba >> 16) & 0xff) / 255],
    };
  }

  private collectSolidIndoorActorCells(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    mapPtr: number,
    width: number,
    height: number,
    playerObjId: number,
  ): { cells: IndoorActorCell[]; key: string } {
    const objectEventsAddr = globalAddr(exports.gObjectEvents);
    const spritesAddr = globalAddr(exports.gSprites);
    if (!objectEventsAddr || !spritesAddr || mapPtr === 0) return { cells: [], key: '' };

    const { u8, u16 } = views;
    const mapBase = mapPtr >>> 1;
    const cells: IndoorActorCell[] = [];
    for (let i = 0; i < OBJECT_EVENTS_COUNT; i++) {
      if (i === playerObjId) continue;
      const addr = objectEventsAddr + i * OBJECT_EVENT_SIZE;
      if ((u8[addr] & 0x01) === 0) continue; // !active
      if ((u8[addr + 1] & 0x20) !== 0) continue; // invisible
      const spriteId = u8[addr + 4];
      if (spriteId >= 64) continue;
      const spFlags = u8[spritesAddr + spriteId * SPRITE_SIZE + 0x3e];
      if ((spFlags & 0x01) === 0 || (spFlags & 0x04) !== 0) continue; // !inUse or sprite invisible

      const gx = readS16(u16, addr + 0x10);
      const gz = readS16(u16, addr + 0x12);
      if (gx < 0 || gz < 0 || gx >= width || gz >= height) continue;
      const raw = u16[mapBase + gz * width + gx];
      if ((raw & 0x03ff) === 0x03ff || ((raw >> 10) & 0x03) === 0) continue;
      cells.push({ x: gx, z: gz, elevation: u8[addr + 0x0b] & 0x0f });
    }
    if (cells.length === 0) return { cells, key: '' };
    cells.sort((a, b) => a.z - b.z || a.x - b.x || a.elevation - b.elevation);
    return {
      cells,
      key: cells.map((c) => `${c.x},${c.z},${c.elevation}`).join(';'),
    };
  }

  private updateCamera(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
    mapKey: number,
    elapsedFrames: number,
  ): { gx: number; gz: number; playerObjId: number; snap: boolean } {
    const playerAvatar = globalAddr(exports.gPlayerAvatar);
    const objectEvents = globalAddr(exports.gObjectEvents);
    const playerObjId = views.u8[playerAvatar + 5];
    const pAddr = objectEvents + playerObjId * OBJECT_EVENT_SIZE;

    // gObjectEvents.currentCoords are already in gBackupMapLayout coordinates (includes MAP_OFFSET=7).
    const gx = readS16(views.u16, pAddr + 0x10);
    const gz = readS16(views.u16, pAddr + 0x12);
    const gameDirRaw = views.u8[pAddr + 0x18] & 0x0f;
    const gameDir: CardinalDir =
      gameDirRaw >= 1 && gameDirRaw <= 4 ? (gameDirRaw as CardinalDir) : DIR_SOUTH;

    let targetX = gx + 0.5;
    let targetZ = gz + 0.5;
    // The destination tile changes at the start of a step. The field camera
    // still has the signed pixel offset within that step (s32 x, y). Follow
    // it only when it agrees with the player's own motion. A scripted pan,
    // a multi-tile jump or a build without these exports keeps eased motion.
    const camera = globalAddr(exports.gFieldCamera);
    let tracked = false;
    if (camera && readU32(views.u16, camera) !== 0) {
      const dx = gx - readS16(views.u16, pAddr + 0x14);
      const dz = gz - readS16(views.u16, pAddr + 0x16);
      const px = readU32(views.u16, camera + 0x10) | 0;
      const pz = readU32(views.u16, camera + 0x14) | 0;
      if (Math.abs(dx) + Math.abs(dz) === 1 && Math.sign(px) === dx && Math.sign(pz) === dz &&
          Math.abs(px) < 16 && Math.abs(pz) < 16) {
        targetX += px / 16 - dx;
        targetZ += pz / 16 - dz;
        tracked = true;
      } else if (dx === 0 && dz === 0 && px === 0 && pz === 0 &&
          Math.hypot(targetX - this.camX, targetZ - this.camZ) < 0.51) {
        tracked = true;
      }
    }
    const mapChanged = !this.initialized || mapKey !== this.lastMapKey;
    const teleported =
      Math.abs(targetX - this.camX) > 3.5 || Math.abs(targetZ - this.camZ) > 3.5;

    if (mapChanged || teleported) {
      this.look.reset();
      this.camX = targetX;
      this.camZ = targetZ;
      this.facing = gameDir;
      this.camYaw = dirToYaw(gameDir);
      this.turnGraceFrames = 0;
      this.lastMapKey = mapKey;
      this.initialized = true;
      this.npcSmooth.clear();
    } else {
      const dx = targetX - this.camX;
      const dz = targetZ - this.camZ;
      // Apply the same fraction of remaining distance per 60 Hz interval.
      const positionBlend = tracked ? 1 : 1 - 0.76 ** elapsedFrames;
      this.camX += dx * positionBlend;
      this.camZ += dz * positionBlend;

      if (this.turnGraceFrames === 0) {
        this.facing = gameDir;
      }
      const targetYaw = dirToYaw(this.facing);
      const diff = normalizeAngleDiff(targetYaw, this.camYaw);
      if (Math.abs(diff) < 0.008) {
        this.camYaw = targetYaw;
      } else {
        this.camYaw += diff * (1 - 0.74 ** elapsedFrames);
      }
    }

    return { gx, gz, playerObjId, snap: mapChanged || teleported };
  }

  render(
    exports: EmeraldWasmExports,
    views: WasmMemoryViews,
  ): boolean {
    if (!this.isInOverworld(exports, views)) {
      this.lastCameraTimeMs = null;
      return false;
    }

    if (this.webgl?.needsRebuild()) {
      const canvas = this.webgl.canvas;
      this.hybridLoadPromise = null;
      if (this.hybridMode) this.attachHybridCanvas(canvas);
      else this.attachWebGLCanvas(canvas);
    }
    if (!this.webgl || !this.hasActiveWebGL()) {
      this.lastCameraTimeMs = null;
      return false;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : null;
    const elapsedFrames = nowMs === null || this.lastCameraTimeMs === null
      ? 1
      : Math.max(0, nowMs - this.lastCameraTimeMs) / CAMERA_FRAME_MS;
    this.lastCameraTimeMs = nowMs;

    this.frameCounter++;
    const mapHeaderAddr = globalAddr(exports.gMapHeader);
    const mapLayoutPtr = readU32(views.u16, mapHeaderAddr);
    const mapType = views.u8[mapHeaderAddr + 0x17];
    const isFlashCave = mapType === 4 && views.u8[mapHeaderAddr + 0x15] !== 0;
    const saveBlock1 = readU32(views.u16, globalAddr(exports.gSaveBlock1Ptr));
    const flashLevel = saveBlock1 ? views.u8[saveBlock1 + 0x30] : 0;
    const saveWeather = saveBlock1 ? views.u8[saveBlock1 + 0x2e] : 0;
    const weather = saveWeather !== 0 ? saveWeather : views.u8[mapHeaderAddr + 0x16];
    const layoutAddr = globalAddr(exports.gBackupMapLayout);
    const width = readS16(views.u16, layoutAddr);
    const height = readS16(views.u16, layoutAddr + 4);
    const mapPtr = readU32(views.u16, layoutAddr + 8);
    const mapKey = (views.u8[saveBlock1 + 4] << 8) | views.u8[saveBlock1 + 5];

    const { gx, gz, playerObjId, snap } = this.updateCamera(exports, views, mapKey, elapsedFrames);
    this.look.tick(elapsedFrames);

    try {
      const tileset = this.tilesetRegistry.resolve(exports, views, mapLayoutPtr);
      const isOutdoor = mapType !== 8 && mapType !== 9 && mapType !== 4 && mapType !== 5;
      const climate = weather === WEATHER_SANDSTORM ? 'sand' : weather === WEATHER_VOLCANIC_ASH ? 'ash' : 'normal';
      const sceneKey = `${mapKey}:${mapPtr}:${width}x${height}:${tileset.primaryPtr}:${tileset.secondaryPtr}:${mapType}:${climate}`;
      const mapStart = mapPtr >>> 1;
      const mapBlocks = views.u16.subarray(mapStart, mapStart + width * height);
      const shouldCheckAnim = this.frameCounter % 10 === 1;
      const curSig =
        sceneKey !== this.lastSceneKey || shouldCheckAnim
          ? computeVramSignature(views, tileset)
          : this.lastAtlasSig;

      if (sceneKey !== this.lastSceneKey || curSig !== this.lastAtlasSig) {
        // Use real GBA backdrop color 0 (or warm dark neutral indoors) instead of neon outdoor grass
        const backdrop = mapType === 8 || mapType === 9 ? 0xff2c2420 : mapType === 4 ? 0xff1c1816 : 0;
        const floorRefMt = isOutdoor ? (tileset.outdoorRule?.floor ?? GENERAL_OUTDOOR_RULE.floor) : -1;
        decodeAtlasInto(views, tileset, this.atlas, backdrop, floorRefMt);
        this.webgl.uploadAtlas(this.atlas.composite, this.atlas.cutout);
        this.lastAtlasSig = this.atlas.signature;
      }

      const isCaveOrUnderwater = mapType === 4 || mapType === 5;
      const solidIndoorActors = !isOutdoor && !isCaveOrUnderwater
        ? this.collectSolidIndoorActorCells(exports, views, mapPtr, width, height, playerObjId)
        : { cells: [], key: '' };
      const skipRoles = this.webgl.getLoadedPropRoles?.() ?? null;
      const assetRoleCount = skipRoles ? skipRoles.size : 0;
      if (
        sceneKey !== this.lastSceneKey ||
        assetRoleCount !== this.lastAssetRoleCount ||
        solidIndoorActors.key !== this.lastSolidActorKey ||
        mapBlocks.some((block, index) => block !== this.lastMapBlocks[index])
      ) {
        const borderBlocks = isOutdoor ? readMapBorderBlocks(views, mapLayoutPtr) : null;
        const curMapW = readS16(views.u16, mapLayoutPtr);
        const curMapH = readS16(views.u16, mapLayoutPtr + 4);
        const connectionStrips: SeamTilesetStrip[] | null = isOutdoor
          ? resolveActiveConnectionStrips(exports, views, curMapW, curMapH, width, height).map((s) => {
              const ts = this.tilesetRegistry.resolveByPtr(exports, views, s.primaryPtr, s.secondaryPtr);
              return {
                ...s,
                primaryKey: ts.primaryKey,
                secondaryKey: ts.secondaryKey,
                outdoorRule: ts.outdoorRule,
                interiorRule: ts.interiorRule,
              };
            })
          : null;
        const built = buildVoxelScene(
          views,
          mapPtr,
          width,
          height,
          mapType,
          tileset,
          this.atlas,
          borderBlocks,
          connectionStrips,
          skipRoles,
          this.webgl.usesStylizedMaterials?.() ?? false,
          solidIndoorActors.cells.length > 0 ? solidIndoorActors.cells : null,
          climate,
        );
        this.webgl.uploadScene(built);
        this.sceneCells = built.minimap;
        this.relief = built.relief;
        this.floors = built.floors;
        this.lastSceneKey = sceneKey;
        this.lastSolidActorKey = solidIndoorActors.key;
        this.lastAssetRoleCount = assetRoleCount;
        this.lastMapBlocks = mapBlocks.slice();
      }

      const { entries: sprites } = decodeLiveObjectSprites(
        exports,
        views,
        this.atlas.objPalette,
        this.spriteAtlas,
        this.npcSmooth,
        playerObjId,
      );
      if (sprites.length > 0) {
        const spHash = hashUint32Array(this.spriteAtlas, 1);
        if (spHash !== this.lastSpriteHash) {
          this.webgl.uploadSprites(this.spriteAtlas);
          this.lastSpriteHash = spHash;
        }
      }

      const hasBg0 = decodeBg0Overlay(views, this.bg0Palette, this.bg0Pixels);
      if (hasBg0) {
        const bgHash = hashUint32Array(this.bg0Pixels, 1);
        if (bgHash !== this.lastBg0Hash) {
          this.webgl.uploadBg0(this.bg0Pixels);
          this.lastBg0Hash = bgHash;
        }
      }

      // Frame outdoor house doors at a readable pullback distance and never clip inside facade trim
      const readCellAt = (x: number, z: number): { mt: number; col: number; beh: number } | null => {
        if (x < 0 || z < 0 || x >= width || z >= height || mapPtr === 0) return null;
        const raw = views.u16[(mapPtr >>> 1) + z * width + x];
        const mt = raw & 0x03ff;
        const col = (raw >> 10) & 0x03;
        const beh =
          mt === 0x03ff
            ? 0
            : getMetatileAttr(views, mt, tileset.primaryAttrs, tileset.secondaryAttrs) & 0xff;
        return { mt, col, beh };
      };
      const renderCamZ = computeOutdoorDoorCamZ({
        camZ: this.camZ,
        gx,
        gz,
        facing: this.facing,
        isOutdoor,
        isDoorAt: (x, z) => {
          const cell = readCellAt(x, z);
          return cell !== null && isDoorBehavior(cell.beh);
        },
        isSolidAt: (x, z) => {
          const cell = readCellAt(x, z);
          return cell !== null && cell.mt !== 0x03ff && cell.col !== 0;
        },
      });

      const playerCell = readCellAt(gx, gz);
      const framed = isOutdoor && renderCamZ === this.camZ && !isDoorBehavior(playerCell?.beh ?? 0)
        ? frameOutdoorFacade(this.camX, this.camZ, this.camYaw, width, this.sceneCells, (x, z) => {
            const cell = readCellAt(x, z);
            return !!cell && cell.mt !== 0x03ff && cell.col === 0 &&
              !sprites.some(sprite => Math.floor(sprite.wx) === x && Math.floor(sprite.wz) === z);
          })
        : { x: this.camX, z: renderCamZ };
      const playerBeh = playerCell?.beh ?? 0;
      const isPlayerBridge = playerBeh === 0x70 || playerBeh === 0x78 || playerBeh === 0x7f;
      const isPlayerWater = isSurfaceWater(playerBeh);
      const playerElev = playerCell ? (views.u16[(mapPtr >>> 1) + gz * width + gx] >> 12) & 0x0f : 3;
      const diving = mapType === 5 && this.webgl.usesStylizedMaterials?.();
      const objectLevels = views.u8[globalAddr(exports.gObjectEvents) + playerObjId * OBJECT_EVENT_SIZE + 0x0b];
      const actorElevation = (objectLevels & 15) || (objectLevels >> 4);
      const liveFloor = floorAt(this.floors, this.camX, this.camZ, actorElevation);
      const targetCamY = EYE_HEIGHT + (liveFloor ?? (diving ? 0 :
        resolveSurfaceY(playerElev, isPlayerWater, isOutdoor, mapType === 4 || mapType === 5, isPlayerBridge)));
      const onDeck = this.floors?.crossings && Number.isFinite(this.floors.crossings[
        3 * (Math.floor(this.camX) + width * Math.floor(this.camZ))]);
      if (snap || onDeck || Math.abs(targetCamY - this.camY) > 1.2) {
        this.camY = targetCamY;
      } else {
        this.camY += (targetCamY - this.camY) * (1 - 0.78 ** elapsedFrames);
      }

      const fade = this.readFadeState(exports, views);
      const timeSec = ((nowMs ?? 0) - this.startTimeMs) * 0.001;
      // A single shallow dip per tile returns to rest with zero slope. There
      // is no accumulated phase to unwind after a long walk or a pause.
      const stride = Math.hypot(this.camX % 1 - 0.5, this.camZ % 1 - 0.5);
      const bobY = isPlayerWater || diving ? 0 : -0.021 * Math.sin(Math.PI * stride) ** 2;

      this.webgl.render(
        {
          camX: framed.x,
          camY: this.camY + bobY + fieldLiftAt(this.relief, framed.x, framed.z),
          camZ: framed.z,
          camYaw: this.camYaw + this.look.yaw,
          lookPitch: this.look.pitch + deckPitch(this.floors, this.camX, this.camZ, this.camYaw + this.look.yaw),
          timeSec,
          weather,
          isFlashCave,
          flashLevel,
          fadeAmount: fade.amount,
          fadeColor: fade.color,
          hasBg0,
          playerGridX: gx,
          playerGridZ: gz,
          facingDir: this.facing,
        },
        sprites,
      );
      return this.hasActiveWebGL();
    } catch (err) {
      console.error('FirstPersonRenderer WebGL2 error, falling back to 2D:', err);
      this.webglFailed = true;
      this.lastCameraTimeMs = null;
      return false;
    }
  }
}
