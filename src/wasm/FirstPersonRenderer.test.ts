import { describe, expect, it, vi } from 'vitest';
import {
  FirstPersonRenderer,
  classifyMetatile,
  computeOutdoorDoorCamZ,
  frameOutdoorFacade,
  dirToButton,
  dirToVector,
  dirToYaw,
  normalizeAngleDiff,
  oppositeDir,
  readMapBorderBlocks,
  turnDirLeft,
  turnDirRight,
} from './FirstPersonRenderer';
import { VoxelWebGLRenderer } from './VoxelWebGLRenderer';
import {
  ATLAS_SIZE,
  SPRITE_ATLAS_H,
  SPRITE_ATLAS_W,
  TilesetRegistry,
  decodeAtlasInto,
  decodeLiveObjectSprites,
} from './voxelAtlas';
import { buildVoxelScene } from './voxelSceneBuilder';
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

  return { exports, views, mainAddr, objectEventsAddr, saveBlock1Addr };
}

describe('outdoor facade framing', () => {
  it('backs away from siding only along the viewing axis and leaves turns clear', () => {
    const grid = new Uint8Array(25);
    grid[17] = grid[11] = 4;
    const view = (yaw: number) => frameOutdoorFacade(2.5, 2.5, yaw, 5, grid, () => true);
    expect(view(Math.PI / 2)).toEqual({ x: 2.5, z: 1.35 });
    expect(view(Math.PI)).toEqual({ x: 3.65, z: 2.5 });
    expect(view(0)).toEqual({ x: 2.5, z: 2.5 });
    expect(view(Math.PI / 4)).toEqual({ x: 2.5, z: 2.5 });
  });

  it('respects blocked space, map edges and the existing door camera', () => {
    const grid = new Uint8Array(25);
    grid[13] = 4;
    const view = () => frameOutdoorFacade(2.5, 2.5, 0, 5, grid, () => true);
    expect(frameOutdoorFacade(2.5, 2.5, 0, 5, grid, () => false).x).toBe(2.5);
    grid[11] = 3;
    expect(view().x).toBe(2.5);
    grid[11] = 0;
    grid[13] = 5;
    expect(view().x).toBe(2.5);
    grid[15] = 4;
    expect(frameOutdoorFacade(4.5, 2.5, 0, 5, grid, () => true).x).toBe(4.5);
  });
});

function makeCameraRenderer() {
  const renderer = new FirstPersonRenderer();
  const draw = vi.fn<VoxelWebGLRenderer['render']>();
  Object.assign(renderer, {
    webgl: {
      isContextLost: () => false,
      needsRebuild: () => false,
      uploadAtlas: vi.fn(),
      uploadScene: vi.fn(),
      uploadSprites: vi.fn(),
      uploadBg0: vi.fn(),
      render: draw,
    },
  });
  return { renderer, draw };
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

  it.each(['missing', 'denied'])('keeps the 2D backend when WebGL2 is %s', async mode => {
    const renderer = new FirstPersonRenderer();
    const canvas = document.createElement('canvas');
    const request = vi.spyOn(canvas, 'getContext').mockImplementation(() => {
      if (mode === 'denied') throw new Error('denied');
      return null;
    });
    expect(renderer.attachHybridCanvas(canvas)).toBe(false);
    expect(await renderer.waitForBackend()).toBe(false);
    expect(renderer.getBackendKind()).toBe('none');
    expect(request).toHaveBeenCalledTimes(1);
    request.mockRestore();
  });

  it('uses 2D rendering and controls without a working WebGL context', () => {
    const { exports, views, mainAddr } = makeSyntheticOverworld();
    const renderer = new FirstPersonRenderer();
    expect(renderer.render(exports, views)).toBe(false);
    expect(renderer.isFreeOverworldControl(exports, views)).toBe(false);

    const gl = {
      isContextLost: vi.fn(() => false),
      needsRebuild: () => false,
      uploadAtlas: vi.fn(),
      uploadScene: vi.fn(),
      uploadSprites: vi.fn(),
      uploadBg0: vi.fn((pixels: Uint32Array) => pixels[0]),
      render: vi.fn(),
    };
    Object.assign(renderer, { webgl: gl });

    // Enable BG0 and place one opaque tile at top-left (0, 0)
    views.u16[0x04000000 >>> 1] = 0x0100;
    views.u16[0x0600f800 >>> 1] = 1;

    expect(renderer.render(exports, views)).toBe(true);
    expect(renderer.isFreeOverworldControl(exports, views)).toBe(true);
    expect(gl.render).toHaveBeenCalledTimes(1);
    expect(gl.uploadBg0).toHaveReturnedWith(0xffffffff);

    // Entering battle cleanly falls back to 2D
    views.u8[mainAddr + 0x439] = 0x02;
    expect(renderer.render(exports, views)).toBe(false);

    views.u8[mainAddr + 0x439] = 0;
    gl.isContextLost.mockReturnValue(true);
    expect(renderer.render(exports, views)).toBe(false);
    expect(renderer.isFreeOverworldControl(exports, views)).toBe(false);
    expect(gl.render).toHaveBeenCalledTimes(1);
  });

  it('matches 60 Hz camera easing over the same elapsed time at other refresh rates', () => {
    const { exports, views, objectEventsAddr, saveBlock1Addr } = makeSyntheticOverworld();
    const { renderer, draw } = makeCameraRenderer();
    let nowMs = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

    function drawAtRate(refreshRate: number) {
      renderer.resetCamera();
      writeS16(views.u16, objectEventsAddr + 0x10, 11);
      views.u8[objectEventsAddr + 0x18] = 1;
      expect(renderer.render(exports, views)).toBe(true);
      writeS16(views.u16, objectEventsAddr + 0x10, 12);
      views.u8[objectEventsAddr + 0x18] = 4;

      for (let i = 0; i < refreshRate / 30; i++) {
        nowMs += 1000 / refreshRate;
        expect(renderer.render(exports, views)).toBe(true);
      }
      return draw.mock.lastCall![0];
    }

    try {
      const baseline = drawAtRate(60);
      expect(baseline.camX).toBeCloseTo(11.5 + (1 - 0.76 ** 2), 8);
      expect(baseline.camYaw).toBeCloseTo(dirToYaw(1) * 0.74 ** 2, 8);

      for (const refreshRate of [30, 120]) {
        const camera = drawAtRate(refreshRate);
        expect(camera.camX).toBeCloseTo(baseline.camX, 8);
        expect(camera.camYaw).toBeCloseTo(baseline.camYaw, 8);
        expect(camera.camY).toBeCloseTo(baseline.camY, 8);
      }

      // Map changes must snap immediately, even with no elapsed time.
      views.u8[saveBlock1Addr + 5]++;
      views.u8[objectEventsAddr + 0x18] = 2;
      expect(renderer.render(exports, views)).toBe(true);
      expect(draw.mock.lastCall![0].camX).toBe(12.5);
      expect(draw.mock.lastCall![0].camYaw).toBe(dirToYaw(2));
    } finally {
      clock.mockRestore();
    }
  });

  it.each([30, 60, 120])('follows live signed step offsets and comes to rest at %i Hz', rate => {
    const { exports, views, objectEventsAddr } = makeSyntheticOverworld();
    const camera = 0x00106200;
    exports.gFieldCamera = new WebAssembly.Global({ value: 'i32', mutable: false }, camera);
    writeS32(views.u16, camera, 1);
    const { renderer, draw } = makeCameraRenderer();
    let nowMs = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const drawFrame = () => {
      nowMs += 1000 / rate;
      renderer.render(exports, views);
      return draw.mock.lastCall![0];
    };
    const move = (x: number, z: number, dx: number, dz: number, offset: number) => {
      writeS16(views.u16, objectEventsAddr + 0x10, x);
      writeS16(views.u16, objectEventsAddr + 0x12, z);
      writeS16(views.u16, objectEventsAddr + 0x14, x - dx);
      writeS16(views.u16, objectEventsAddr + 0x16, z - dz);
      writeS32(views.u16, camera + 0x10, dx * offset);
      writeS32(views.u16, camera + 0x14, dz * offset);
      return drawFrame();
    };
    try {
      let x = 11, z = 11;
      const rest = move(x, z, 0, 0, 0);
      for (const [dx, dz] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) {
        x += dx;
        z += dz;
        for (let i = 1; i < 16 * rate / 60; i++) {
          const px = Math.ceil(i * 60 / rate);
          if (px >= 16) break;
          const frame = move(x, z, dx, dz, px);
          expect(frame.camX).toBeCloseTo(x + 0.5 - dx * (1 - px / 16));
          expect(frame.camZ).toBeCloseTo(z + 0.5 - dz * (1 - px / 16));
          if (px === 8) expect(frame.camY).toBeCloseTo(rest.camY - 0.021, 5);
        }
        expect(move(x, z, 0, 0, 0).camY).toBeCloseTo(rest.camY, 6);
      }
      for (let i = 0; i < 15; i++) expect(drawFrame().camY).toBe(rest.camY);
      // An unrelated camera pan cannot drag a standing player.
      writeS32(views.u16, camera + 0x10, -12);
      expect(drawFrame().camX).toBe(rest.camX);
    } finally {
      clock.mockRestore();
    }
  });

  it('holds the input facing for ten emulated frames even when rendering extra frames', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { renderer } = makeCameraRenderer();
    expect(renderer.render(exports, views)).toBe(true);
    renderer.setFacing(4);

    for (let i = 0; i < 9; i++) {
      renderer.tickTurnGrace();
      expect(renderer.render(exports, views)).toBe(true);
      expect(renderer.render(exports, views)).toBe(true);
      expect(renderer.getFacing()).toBe(4);
    }

    renderer.tickTurnGrace();
    expect(renderer.render(exports, views)).toBe(true);
    expect(renderer.getFacing()).toBe(1);
  });

  it('respects BG0CNT priority bits 0..1 and resets facing/yaw in resetCamera()', () => {
    const { exports, views } = makeSyntheticOverworld();
    const renderer = new FirstPersonRenderer();
    const gl = {
      isContextLost: () => false,
      needsRebuild: () => false,
      uploadAtlas: vi.fn(),
      uploadScene: vi.fn(),
      uploadSprites: vi.fn(),
      uploadBg0: vi.fn((pixels: Uint32Array) => pixels[0]),
      render: vi.fn(),
    };
    Object.assign(renderer, { webgl: gl });

    // Enable BG0 with explicit priority 2 (hidden behind world layers) at charBase=2, mapBase=31
    views.u16[0x04000000 >>> 1] = 0x0100;
    views.u16[0x04000008 >>> 1] = (31 << 8) | (2 << 2) | 2;
    views.u16[0x0600f800 >>> 1] = 1;
    expect(renderer.render(exports, views)).toBe(true);
    expect(gl.uploadBg0).not.toHaveBeenCalled();

    // Priority 0 shows crisp opaque white BG0 tile
    views.u16[0x04000008 >>> 1] = (31 << 8) | (2 << 2) | 0;
    expect(renderer.render(exports, views)).toBe(true);
    expect(gl.uploadBg0).toHaveReturnedWith(0xffffffff);

    // A palette-only UI update must appear without waiting for a world atlas refresh.
    views.u16[(0x05000000 >>> 1) + 3] = 0x001f;
    expect(renderer.render(exports, views)).toBe(true);
    expect(gl.uploadBg0).toHaveLastReturnedWith(0xff0000ff);
    expect(gl.uploadAtlas).toHaveBeenCalledTimes(1);

    renderer.setFacing(4);
    expect(renderer.getFacing()).toBe(4);
    renderer.resetCamera();
    expect(renderer.getFacing()).toBe(1);
  });

  it('refreshes voxel geometry when the live grid changes in the same map', () => {
    const { exports, views } = makeSyntheticOverworld();
    const renderer = new FirstPersonRenderer();
    const gl = {
      isContextLost: () => false,
      needsRebuild: () => false,
      uploadAtlas: vi.fn(),
      uploadScene: vi.fn(),
      uploadSprites: vi.fn(),
      uploadBg0: vi.fn(),
      render: vi.fn(),
    };
    Object.assign(renderer, { webgl: gl });

    expect(renderer.render(exports, views)).toBe(true);
    expect(renderer.render(exports, views)).toBe(true);
    expect(gl.uploadScene).toHaveBeenCalledTimes(1);

    // A tile becomes water without loading a new map.
    views.u16[(0x00102000 >>> 1) + 2] = 0x15;
    views.u16[(0x00103100 >>> 1) + 8 * 20 + 11] = 2;
    expect(renderer.render(exports, views)).toBe(true);
    expect(gl.uploadScene).toHaveBeenCalledTimes(2);
    expect(gl.uploadAtlas).toHaveBeenCalledTimes(1);
    expect(gl.uploadScene.mock.calls[0][0].waterCount).toBe(0);
    expect(gl.uploadScene.mock.calls[1][0].waterCount).toBeGreaterThan(0);
  });

  it('uses gObjectEvents coords directly in gBackupMapLayout space without subtracting MAP_OFFSET', () => {
    const { exports, views } = makeSyntheticOverworld();
    const objPal = new Uint32Array(256).fill(0xffffffff);
    const spriteAtlas = new Uint32Array(SPRITE_ATLAS_W * SPRITE_ATLAS_H);
    const smooth = new Map<number, { x: number; z: number }>();

    // NPC object event 1 is placed at (11, 14) in gBackupMapLayout coordinates
    const { entries } = decodeLiveObjectSprites(exports, views, objPal, spriteAtlas, smooth, 0);
    expect(entries).toHaveLength(1);
    expect(entries[0].wx).toBeCloseTo(11.5, 2);
    expect(entries[0].wz).toBeCloseTo(14.5, 2);

    // Encloses indoor rooms bordering 0x03ff undefined padding with solid walls
    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, 0x00101100);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0xff2c2420);
    views.u16[(0x00103100 >>> 1) + 0] = 0x03ff;
    const built = buildVoxelScene(views, 0x00103100, 20, 20, 8, tileset, atlas);
    expect(built.solidCount).toBeGreaterThan(0);
    expect(built.isOutdoor).toBe(false);
    expect(built.minimap[0]).toBe(1);
  });

  it('preserves emerald tall-grass blades when cutting out exact ground-tile RGBs (overOpaque === 0)', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { u8, u16 } = views;
    const primaryMetatiles = 0x00101300;
    // Set palette 0 color 1 = ground grass (115,198,165) approx, color 2 = bright highlight (165,214,198), color 3 = dark blade (24,165,107)
    u16[(0x05000000 >>> 1) + 1] = (20 << 10) | (24 << 5) | 14;
    u16[(0x05000000 >>> 1) + 2] = (24 << 10) | (26 << 5) | 20;
    u16[(0x05000000 >>> 1) + 3] = (13 << 10) | (20 << 5) | 3;

    // Tile 1 = pure ground color 1 (with 4 px of color 2)
    u8.fill(0x11, 0x06000000 + 1 * 32, 0x06000000 + 2 * 32);
    u8[0x06000000 + 1 * 32] = 0x22;
    // Tile 3 = tall grass (left half color 1/2 ground, right half color 3 blade)
    for (let y = 0; y < 8; y++) {
      u8[0x06000000 + 3 * 32 + y * 4 + 0] = 0x11;
      u8[0x06000000 + 3 * 32 + y * 4 + 1] = 0x22;
      u8[0x06000000 + 3 * 32 + y * 4 + 2] = 0x33;
      u8[0x06000000 + 3 * 32 + y * 4 + 3] = 0x33;
    }
    // Metatile 1 = ground reference (tile 1), Metatile 2 = base-only tall grass (tile 3)
    for (let i = 0; i < 4; i++) {
      u16[(primaryMetatiles >>> 1) + 1 * 8 + i] = 1;
      u16[(primaryMetatiles >>> 1) + 1 * 8 + 4 + i] = 0;
      u16[(primaryMetatiles >>> 1) + 2 * 8 + i] = 3;
      u16[(primaryMetatiles >>> 1) + 2 * 8 + 4 + i] = 0;
    }

    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, 0x00101100);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0, 1);

    const slotX = 2 * 16;
    let bladeCount = 0;
    let bgCount = 0;
    for (let py = 0; py < 16; py++) {
      for (let px = 0; px < 16; px++) {
        const c = atlas.cutout[py * ATLAS_SIZE + slotX + px];
        if ((c >>> 24) === 0) continue;
        if (c === atlas.bgPalette[3]) bladeCount++;
        else bgCount++;
      }
    }
    expect(bladeCount).toBe(128);
    expect(bgCount).toBe(0);
  });

  it('uses distinct buildingId wall isolation and assigns roof-top foliage tiles as tree crowns', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { u16 } = views;
    const mapGrid = 0x00103100;
    const w = 20;
    const h = 20;
    // Clear map to walkable grass 0x001
    for (let i = 0; i < w * h; i++) u16[(mapGrid >>> 1) + i] = 0x001;
    // Place a 2-tile tree: crown (0x1d4) north of rootLeft (0x1dc) and rootRight (0x1dd)
    u16[(mapGrid >>> 1) + 4 * w + 5] = 0x1d4 | (1 << 10);
    u16[(mapGrid >>> 1) + 4 * w + 6] = 0x1d5 | (1 << 10);
    u16[(mapGrid >>> 1) + 5 * w + 5] = 0x1dc | (1 << 10);
    u16[(mapGrid >>> 1) + 5 * w + 6] = 0x1dd | (1 << 10);

    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, 0x00101100);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0, 0x001);
    const built = buildVoxelScene(views, mapGrid, w, h, 1, tileset, atlas);
    // Check that emitted tree crown vertices sample UVs in the 0x1d4 row (14 * 16/512 = 0.4375..0.46875), not 0x1dc (0.46875..0.5)
    const crownRowStart = Math.floor(0x1d4 / 32) * (16 / ATLAS_SIZE);
    const crownRowEnd = crownRowStart + 16 / ATLAS_SIZE;
    let foundCrownUv = false;
    for (let i = 0; i < built.solid.length; i += 10) {
      const y = built.solid[i + 1];
      const v = built.solid[i + 7];
      if (y > 1.5 && v >= crownRowStart && v <= crownRowEnd) {
        foundCrownUv = true;
        break;
      }
    }
    expect(foundCrownUv).toBe(true);
  });

  it('emits outward-wound ledge triangles whose geometric normals agree with vertex normals', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { u16 } = views;
    const primaryAttrs = 0x00102000;
    const mapGrid = 0x00103100;
    // Assign MB_JUMP_EAST (0x38), MB_JUMP_WEST (0x39), MB_JUMP_SOUTH (0x3b) to metatiles 2, 3, 4
    u16[(primaryAttrs >>> 1) + 2] = 0x38;
    u16[(primaryAttrs >>> 1) + 3] = 0x39;
    u16[(primaryAttrs >>> 1) + 4] = 0x3b;
    for (let i = 0; i < 400; i++) u16[(mapGrid >>> 1) + i] = 0;
    u16[(mapGrid >>> 1) + 5 * 20 + 5] = 2;
    u16[(mapGrid >>> 1) + 5 * 20 + 8] = 3;
    u16[(mapGrid >>> 1) + 5 * 20 + 11] = 4;

    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, 0x00101100);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0, 0);
    const built = buildVoxelScene(views, mapGrid, 20, 20, 4, tileset, atlas);
    // Every triangle in solid must have (v1-v0)x(v2-v0) . vNormal > 0 (no inside-out culled faces!)
    let bad = 0;
    for (let i = 0; i < built.solid.length; i += 30) {
      const e1x = built.solid[i + 10] - built.solid[i];
      const e1y = built.solid[i + 11] - built.solid[i + 1];
      const e1z = built.solid[i + 12] - built.solid[i + 2];
      const e2x = built.solid[i + 20] - built.solid[i];
      const e2y = built.solid[i + 21] - built.solid[i + 1];
      const e2z = built.solid[i + 22] - built.solid[i + 2];
      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      const dot = cx * built.solid[i + 3] + cy * built.solid[i + 4] + cz * built.solid[i + 5];
      if (dot < -1e-6) bad++;
    }
    expect(bad).toBe(0);
  });

  it('frames outdoor door steps cleanly without clipping into facade or south blockers', () => {
    const noBlock = () => false;
    const doorAt5 = (x: number, z: number) => x === 5 && z === 10;

    // Standing on door tile facing north pulls back to readable distance
    expect(
      computeOutdoorDoorCamZ({
        camZ: 10.5,
        gx: 5,
        gz: 10,
        facing: 2,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: noBlock,
      }),
    ).toBeCloseTo(12.55, 4);

    // Clamps behind when a solid tile sits 2 rows south of the door
    expect(
      computeOutdoorDoorCamZ({
        camZ: 10.5,
        gx: 5,
        gz: 10,
        facing: 2,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: (x, z) => x === 5 && z === 12,
      }),
    ).toBeCloseTo(11.7, 4);

    // Maintains safe minimum clearance even if row immediately south is blocked
    expect(
      computeOutdoorDoorCamZ({
        camZ: 10.5,
        gx: 5,
        gz: 10,
        facing: 2,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: (x, z) => x === 5 && z === 11,
      }),
    ).toBeCloseTo(11.18, 4);

    // Exiting / facing south keeps camera just outside the wall face
    expect(
      computeOutdoorDoorCamZ({
        camZ: 10.5,
        gx: 5,
        gz: 10,
        facing: 1,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: noBlock,
      }),
    ).toBeCloseTo(11.18, 4);

    // Stepping on the tile south of a door facing north also pulls back cleanly
    expect(
      computeOutdoorDoorCamZ({
        camZ: 11.5,
        gx: 5,
        gz: 11,
        facing: 2,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: noBlock,
      }),
    ).toBeCloseTo(12.55, 4);

    // Non-door and indoor tiles leave camZ untouched
    expect(
      computeOutdoorDoorCamZ({
        camZ: 11.5,
        gx: 5,
        gz: 11,
        facing: 2,
        isOutdoor: false,
        isDoorAt: doorAt5,
        isSolidAt: noBlock,
      }),
    ).toBeCloseTo(11.5, 4);
    expect(
      computeOutdoorDoorCamZ({
        camZ: 10.5,
        gx: 3,
        gz: 10,
        facing: 2,
        isOutdoor: true,
        isDoorAt: doorAt5,
        isSolidAt: noBlock,
      }),
    ).toBeCloseTo(10.5, 4);
  });

  it('fills outdoor 0x03ff border padding from mapLayout->border without overwriting valid map tiles', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { u16 } = views;
    const mapLayoutPtr = 0x00101100;
    const borderPtr = 0x00101900;
    const mapGrid = 0x00103100;
    const w = 20;
    const h = 20;

    writeS32(u16, mapLayoutPtr + 0x08, borderPtr);
    u16[(borderPtr >>> 1) + 0] = 0x1d4;
    u16[(borderPtr >>> 1) + 1] = 0x1d5;
    u16[(borderPtr >>> 1) + 2] = 0x1dc;
    u16[(borderPtr >>> 1) + 3] = 0x1dd;

    const border = readMapBorderBlocks(views, mapLayoutPtr);
    expect(border).toEqual([0x1d4, 0x1d5, 0x1dc, 0x1dd]);

    // Put 0x03ff padding west (x=0..6) and walkable grass 0x001 inside (x=7..19)
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        u16[(mapGrid >>> 1) + z * w + x] = x < 7 ? 0x03ff : 0x001;
      }
    }

    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, mapLayoutPtr);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0, 0x001);
    const built = buildVoxelScene(views, mapGrid, w, h, 1, tileset, atlas, border);

    // West border within full MAP_OFFSET (7 tiles) of x=7 (x=0..6) is populated with trees (minimap=3)
    expect(built.minimap[8 * w + 5]).toBe(3);
    expect(built.minimap[8 * w + 6]).toBe(3);
    // Walkable interior map tile at x=7 stays floor (minimap=0)
    expect(built.minimap[8 * w + 7]).toBe(0);
    // Far outer column x=0 also receives border padding so towns never show abrupt sky edges
    expect(built.minimap[8 * w + 0]).toBe(3);
  });

  it('reclassifies Route-103-style water ripples and sea boulders instead of extruding blue cliff walls', () => {
    const { exports, views } = makeSyntheticOverworld();
    const { u8, u16 } = views;
    const primaryMetatiles = 0x00101300;
    const primaryAttrs = 0x00102000;
    const mapGrid = 0x00103100;
    const w = 12;
    const h = 12;

    // Color 1 = pure ocean blue (BGR555: B=28,G=12,R=8)
    // Color 2 = brown coastal rock (BGR555: B=10,G=14,R=20)
    u16[(0x05000000 >>> 1) + 1] = (28 << 10) | (12 << 5) | 8;
    u16[(0x05000000 >>> 1) + 2] = (10 << 10) | (14 << 5) | 20;

    // Tile 1 = pure blue ocean, Tile 2 = ripple (all blue + tiny rock speck), Tile 3 = half blue + half brown rock, Tile 4 = pure brown rock
    u8.fill(0x11, 0x06000000 + 1 * 32, 0x06000000 + 2 * 32);
    u8.fill(0x11, 0x06000000 + 2 * 32, 0x06000000 + 3 * 32);
    u8[0x06000000 + 2 * 32 + 0] = 0x22;
    for (let y = 0; y < 8; y++) {
      u8[0x06000000 + 3 * 32 + y * 4 + 0] = 0x11;
      u8[0x06000000 + 3 * 32 + y * 4 + 1] = 0x11;
      u8[0x06000000 + 3 * 32 + y * 4 + 2] = 0x22;
      u8[0x06000000 + 3 * 32 + y * 4 + 3] = 0x22;
    }
    u8.fill(0x22, 0x06000000 + 4 * 32, 0x06000000 + 5 * 32);

    // Metatiles: 0x001 grass floor, 0x170 ocean water, 0x150 ripple, 0x175 sea rock, 0x068 inland cliff
    for (let i = 0; i < 4; i++) {
      u16[(primaryMetatiles >>> 1) + 0x001 * 8 + i] = 4;
      u16[(primaryMetatiles >>> 1) + 0x170 * 8 + i] = 1;
      u16[(primaryMetatiles >>> 1) + 0x150 * 8 + i] = 2;
      u16[(primaryMetatiles >>> 1) + 0x175 * 8 + i] = 3;
      u16[(primaryMetatiles >>> 1) + 0x068 * 8 + i] = 4;
    }
    u16[(primaryAttrs >>> 1) + 0x170] = 0x15; // MB_OCEAN_WATER
    u16[(primaryAttrs >>> 1) + 0x150] = 0x00;
    u16[(primaryAttrs >>> 1) + 0x175] = 0x00;
    u16[(primaryAttrs >>> 1) + 0x068] = 0x00;

    for (let i = 0; i < w * h; i++) u16[(mapGrid >>> 1) + i] = 0x170;
    u16[(mapGrid >>> 1) + 5 * w + 5] = 0x150 | (1 << 10); // water ripple
    u16[(mapGrid >>> 1) + 5 * w + 7] = 0x175 | (1 << 10); // coastal rock islet
    u16[(mapGrid >>> 1) + 0 * w + 0] = 0x068 | (1 << 10); // surrounded by water too, pure brown

    const registry = new TilesetRegistry();
    const tileset = registry.resolve(exports, views, 0x00101100);
    const atlas = {
      composite: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      cutout: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      base: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      over: new Uint32Array(ATLAS_SIZE * ATLAS_SIZE),
      bgPalette: new Uint32Array(256),
      objPalette: new Uint32Array(256),
      signature: 0,
    };
    decodeAtlasInto(views, tileset, atlas, 0, 0x001);
    const built = buildVoxelScene(views, mapGrid, w, h, 3, tileset, atlas);

    // 0x150 ripple becomes flat water (minimap=2), no tall solid box emitted inside tile (5,5)
    expect(built.minimap[5 * w + 5]).toBe(2);
    let rippleTallVerts = 0;
    for (let i = 0; i < built.solid.length; i += 10) {
      const vx = built.solid[i];
      const vy = built.solid[i + 1];
      const vz = built.solid[i + 2];
      if (vx > 5.01 && vx < 5.99 && vz > 5.01 && vz < 5.99 && vy > 0.05) {
        rippleTallVerts++;
      }
    }
    expect(rippleTallVerts).toBe(0);

    // 0x175 coastal rock stays solid (minimap=1), caps well under full cliff height (<= 0.55), and never samples blue ocean pixels
    expect(built.minimap[5 * w + 7]).toBe(1);
    let seaRockMaxY = -1;
    let seaRockBlueVerts = 0;
    for (let i = 0; i < built.solid.length; i += 10) {
      const vx = built.solid[i];
      const vy = built.solid[i + 1];
      const vz = built.solid[i + 2];
      if (vx > 7.01 && vx < 7.99 && vz > 5.01 && vz < 5.99) {
        if (vy > seaRockMaxY) seaRockMaxY = vy;
        const u = built.solid[i + 6];
        const v = built.solid[i + 7];
        const px = Math.min(ATLAS_SIZE - 1, Math.floor(u * ATLAS_SIZE));
        const py = Math.min(ATLAS_SIZE - 1, Math.floor(v * ATLAS_SIZE));
        const rgba = atlas.composite[py * ATLAS_SIZE + px];
        const r = rgba & 0xff;
        const b = (rgba >> 16) & 0xff;
        if (b > r + 25) seaRockBlueVerts++;
      }
    }
    expect(seaRockMaxY).toBeGreaterThan(0.2);
    expect(seaRockMaxY).toBeLessThanOrEqual(0.55);
    expect(seaRockBlueVerts).toBe(0);
    // Water quad is emitted underneath the seaRock tile at (7, 5)
    let waterUnderRock = false;
    for (let i = 0; i < built.water.length; i += 10) {
      const vx = built.water[i];
      const vz = built.water[i + 2];
      if (vx >= 7 && vx <= 8 && vz >= 5 && vz <= 6) {
        waterUnderRock = true;
        break;
      }
    }
    expect(waterUnderRock).toBe(true);
    // Pure brown rock stays solid cliff
    expect(built.minimap[0]).toBe(1);
  });

  it('releases all WebGL2 handles on dispose() and safely skips GL deletes on lost context', () => {
    const makeFakeGl = (lost: boolean) => ({
      isContextLost: vi.fn(() => lost),
      deleteTexture: vi.fn(),
      deleteBuffer: vi.fn(),
      deleteVertexArray: vi.fn(),
      deleteFramebuffer: vi.fn(),
      deleteRenderbuffer: vi.fn(),
      deleteProgram: vi.fn(),
      deleteShader: vi.fn(),
    });
    const makeInstance = (gl: ReturnType<typeof makeFakeGl>, contextLost: boolean) => {
      const inst = Object.create(VoxelWebGLRenderer.prototype) as Record<string, unknown>;
      const removeEventListener = vi.fn();
      Object.assign(inst, {
        canvas: { removeEventListener },
        gl,
        contextLost,
        disposed: false,
        onContextLost: vi.fn(),
        onContextRestored: vi.fn(),
        uniformCache: new Map([[{}, new Map()]]),
        sceneMeta: { width: 1, height: 1 },
        shaders: Array.from({ length: 14 }, (_, i) => ({ s: i })),
        worldProg: { p: 1 },
        waterProg: { p: 2 },
        shadowProg: { p: 3 },
        skyProg: { p: 4 },
        brightProg: { p: 5 },
        blurProg: { p: 6 },
        compositeProg: { p: 7 },
        atlasTex: { t: 1 },
        cutoutTex: { t: 2 },
        spriteTex: { t: 3 },
        bg0Tex: { t: 4 },
        minimapTex: { t: 5 },
        sceneColorTex: { t: 6 },
        bloomTexA: { t: 7 },
        bloomTexB: { t: 8 },
        sceneFbo: { f: 1 },
        bloomFboA: { f: 2 },
        bloomFboB: { f: 3 },
        depthRb: { r: 1 },
        emptyVao: { v: 1 },
        solidVao: { v: 2 },
        cutoutVao: { v: 3 },
        waterVao: { v: 4 },
        shadowVao: { v: 5 },
        dynVao: { v: 6 },
        solidVbo: { b: 1 },
        cutoutVbo: { b: 2 },
        waterVbo: { b: 3 },
        shadowVbo: { b: 4 },
        dynVbo: { b: 5 },
        solidCount: 12,
        cutoutCount: 6,
        waterCount: 6,
        shadowCount: 6,
      });
      return { inst, removeEventListener };
    };

    const liveGl = makeFakeGl(false);
    const live = makeInstance(liveGl, false);
    VoxelWebGLRenderer.prototype.dispose.call(live.inst);
    expect(live.removeEventListener).toHaveBeenCalledTimes(2);
    expect(liveGl.deleteTexture).toHaveBeenCalledTimes(8);
    expect(liveGl.deleteBuffer).toHaveBeenCalledTimes(5);
    expect(liveGl.deleteVertexArray).toHaveBeenCalledTimes(6);
    expect(liveGl.deleteFramebuffer).toHaveBeenCalledTimes(3);
    expect(liveGl.deleteRenderbuffer).toHaveBeenCalledTimes(1);
    expect(liveGl.deleteProgram).toHaveBeenCalledTimes(7);
    expect(liveGl.deleteShader).toHaveBeenCalledTimes(14);
    expect(live.inst.atlasTex).toBeNull();
    expect(live.inst.worldProg).toBeNull();
    expect(live.inst.depthRb).toBeNull();
    expect(live.inst.shaders).toEqual([]);
    // Idempotent second call
    VoxelWebGLRenderer.prototype.dispose.call(live.inst);
    expect(liveGl.deleteTexture).toHaveBeenCalledTimes(8);

    const lostGl = makeFakeGl(true);
    const lost = makeInstance(lostGl, false);
    VoxelWebGLRenderer.prototype.dispose.call(lost.inst);
    expect(lost.removeEventListener).toHaveBeenCalledTimes(2);
    expect(lostGl.deleteTexture).not.toHaveBeenCalled();
    expect(lostGl.deleteBuffer).not.toHaveBeenCalled();
    expect(lostGl.deleteVertexArray).not.toHaveBeenCalled();
    expect(lostGl.deleteProgram).not.toHaveBeenCalled();
    expect(lostGl.deleteShader).not.toHaveBeenCalled();
    expect(lost.inst.solidVbo).toBeNull();
  });
});
