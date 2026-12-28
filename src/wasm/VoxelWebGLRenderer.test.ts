import { describe, expect, it, vi } from 'vitest';
import { FirstPersonRenderer } from './FirstPersonRenderer';
import { SPRITE_PX_SCALE, VoxelWebGLRenderer, computeBillboardScale, type VoxelFrameParams } from './VoxelWebGLRenderer';
import { VERTEX_FLOATS, type BuiltVoxelScene } from './voxelSceneBuilder';

function makeCanvas() {
  const live = new Set<object>();
  let generation = 0;
  let queuedError = 0;
  const listeners = new Map<string, Set<(ev: Event) => void>>();
  const handles = new WeakMap<object, number>();
  const create = () => vi.fn((): object | null => {
    const handle = {};
    live.add(handle);
    handles.set(handle, generation);
    return handle;
  });
  const remove = vi.fn((handle: object) => {
    if (handles.get(handle) !== generation) {
      queuedError = 0x0502;
      return;
    }
    expect(live.delete(handle)).toBe(true);
  });
  const noop = () => {};
  const gl = {
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    NO_ERROR: 0,
    createShader: create(), deleteShader: remove,
    createProgram: create(), deleteProgram: remove,
    createTexture: create(), deleteTexture: remove,
    createFramebuffer: create(), deleteFramebuffer: remove,
    createRenderbuffer: create(), deleteRenderbuffer: remove,
    createVertexArray: create(), deleteVertexArray: remove,
    createBuffer: create(), deleteBuffer: remove,
    shaderSource: noop, compileShader: noop, getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: () => 'test compile error',
    attachShader: noop, linkProgram: noop, getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: () => 'test link error',
    bindTexture: noop, texParameteri: noop, texImage2D: noop,
    bindFramebuffer: noop, framebufferTexture2D: noop,
    bindRenderbuffer: noop, renderbufferStorage: noop, framebufferRenderbuffer: noop,
    checkFramebufferStatus: vi.fn(() => 0x8cd5),
    bindVertexArray: noop, bindBuffer: noop, enableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    getError: vi.fn(() => {
      const error = queuedError;
      queuedError = 0;
      return error;
    }),
    isContextLost: () => false,
  };
  const canvas = {
    getContext: () => gl,
    addEventListener: vi.fn((type: string, listener: (ev: Event) => void) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: (ev: Event) => void) => {
      listeners.get(type)?.delete(listener);
    }),
    dispatchEvent: (ev: Event) => {
      for (const listener of listeners.get(ev.type) ?? []) {
        listener(ev);
      }
      return true;
    },
  };
  const advanceGeneration = () => {
    generation++;
    live.clear();
  };
  return { gl, live, canvas, advanceGeneration, element: canvas as unknown as HTMLCanvasElement };
}

describe('VoxelWebGLRenderer initialization', () => {
  it.each([
    ['scene', 0], ['bloom A', 1], ['bloom B', 2],
  ])('releases resources when the %s framebuffer is incomplete', (name, completeCount) => {
    const { gl, live, canvas, element } = makeCanvas();
    for (let i = 0; i < completeCount; i++) {
      gl.checkFramebufferStatus.mockReturnValueOnce(gl.FRAMEBUFFER_COMPLETE);
    }
    gl.checkFramebufferStatus.mockReturnValueOnce(0x8cd6);

    expect(() => new VoxelWebGLRenderer(element, 480, 320)).toThrow(`${name} framebuffer incomplete`);
    expect(live.size).toBe(0);
    expect(canvas.addEventListener).not.toHaveBeenCalled();
  });

  it.each([
    ['bloom framebuffer', 'createFramebuffer', 2],
    ['fullscreen vertex array', 'createVertexArray', 0],
    ['mesh vertex array', 'createVertexArray', 2],
    ['mesh vertex buffer', 'createBuffer', 1],
  ] as const)('releases resources when allocation fails for a %s', (_name, method, successCount) => {
    const { gl, live, element } = makeCanvas();
    const allocate = gl[method];
    for (let i = 0; i < successCount; i++) {
      allocate.mockImplementationOnce(allocate.getMockImplementation()!);
    }
    allocate.mockReturnValueOnce(null);

    expect(() => new VoxelWebGLRenderer(element, 480, 320)).toThrow('could not create');
    expect(live.size).toBe(0);
  });

  it('releases both shaders when fragment compilation fails', () => {
    const { gl, live, element } = makeCanvas();
    gl.getShaderParameter.mockReturnValueOnce(true).mockReturnValueOnce(false);

    expect(() => new VoxelWebGLRenderer(element, 480, 320)).toThrow('test compile error');
    expect(live.size).toBe(0);
  });

  it('allows the caller to fall back and retry after a GPU setup error', () => {
    const { gl, live, canvas, element } = makeCanvas();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const renderer = new FirstPersonRenderer();
    gl.getError.mockReturnValueOnce(0x0505);

    try {
      expect(renderer.attachWebGLCanvas(element)).toBe(false);
      expect(renderer.hasActiveWebGL()).toBe(false);
      expect(live.size).toBe(0);

      expect(renderer.attachWebGLCanvas(element)).toBe(true);
      expect(renderer.hasActiveWebGL()).toBe(true);
      expect(canvas.addEventListener).toHaveBeenCalledTimes(2);
    } finally {
      renderer.dispose();
      warn.mockRestore();
    }
    expect(live.size).toBe(0);
  });

  it('skips deleting stale handles when rebuilding after context loss and restore', () => {
    const { gl, live, canvas, advanceGeneration, element } = makeCanvas();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const renderer = new FirstPersonRenderer();

    try {
      expect(renderer.attachWebGLCanvas(element)).toBe(true);
      expect(renderer.hasActiveWebGL()).toBe(true);

      const lostEvent = new Event('webglcontextlost', { cancelable: true });
      canvas.dispatchEvent(lostEvent);
      expect(lostEvent.defaultPrevented).toBe(true);
      expect(renderer.hasActiveWebGL()).toBe(false);

      advanceGeneration();
      gl.deleteTexture.mockClear();
      canvas.dispatchEvent(new Event('webglcontextrestored'));

      expect(renderer.attachWebGLCanvas(element)).toBe(true);
      expect(gl.deleteTexture).not.toHaveBeenCalled();
      expect(renderer.hasActiveWebGL()).toBe(true);
      expect(warn).not.toHaveBeenCalled();
      expect(live.size).toBeGreaterThan(0);
    } finally {
      renderer.dispose();
      warn.mockRestore();
    }
    expect(live.size).toBe(0);
  });

  it('skips deleting handles when disposed while context is lost', () => {
    const { gl, canvas, element } = makeCanvas();
    const renderer = new VoxelWebGLRenderer(element, 480, 320);

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);
    gl.deleteTexture.mockClear();

    renderer.dispose();
    expect(gl.deleteTexture).not.toHaveBeenCalled();
    expect(canvas.removeEventListener).toHaveBeenCalledTimes(2);
  });
});

function makeRenderCanvas() {
  const uniformValues = new Map<string, number | number[]>();
  const uniformLocs = new Map<object, Map<string, { name: string }>>();
  const bufferUploads: Float32Array[] = [];
  let activeProg: object | null = null;
  const passRecords: Array<{
    isCutout: number | number[] | undefined;
    isSprite: number | number[] | undefined;
    breeze: number | number[] | undefined;
    wallHeight: number | number[] | undefined;
    skyTop: number | number[] | undefined;
    skyBot: number | number[] | undefined;
  }> = [];
  const noop = () => {};
  const create = () => vi.fn(() => ({}));
  const gl = {
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    NO_ERROR: 0,
    ARRAY_BUFFER: 0x8892,
    TEXTURE_2D: 0x0de1,
    createShader: create(), deleteShader: noop,
    createProgram: create(), deleteProgram: noop,
    createTexture: create(), deleteTexture: noop,
    createFramebuffer: create(), deleteFramebuffer: noop,
    createRenderbuffer: create(), deleteRenderbuffer: noop,
    createVertexArray: create(), deleteVertexArray: noop,
    createBuffer: create(), deleteBuffer: noop,
    shaderSource: noop, compileShader: noop, getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: () => '',
    attachShader: noop, linkProgram: noop, getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: () => '',
    bindTexture: noop, texParameteri: noop, texImage2D: noop, texSubImage2D: noop,
    bindFramebuffer: noop, framebufferTexture2D: noop,
    bindRenderbuffer: noop, renderbufferStorage: noop, framebufferRenderbuffer: noop,
    checkFramebufferStatus: vi.fn(() => 0x8cd5),
    bindVertexArray: noop, bindBuffer: noop, enableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    bufferData: vi.fn((_target: number, data: Float32Array | ArrayBufferView | null) => {
      if (data instanceof Float32Array) {
        bufferUploads.push(data.slice());
      }
    }),
    useProgram: vi.fn((prog: object) => {
      activeProg = prog;
    }),
    getUniformLocation: vi.fn((prog: object, name: string) => {
      let map = uniformLocs.get(prog);
      if (!map) {
        map = new Map();
        uniformLocs.set(prog, map);
      }
      let loc = map.get(name);
      if (!loc) {
        loc = { name };
        map.set(name, loc);
      }
      return loc;
    }),
    uniform1f: vi.fn((loc: { name: string } | null, v: number) => {
      if (loc) uniformValues.set(loc.name, v);
    }),
    uniform1i: noop,
    uniform2f: noop,
    uniform3f: noop,
    uniform3fv: vi.fn((loc: { name: string } | null, v: ArrayLike<number>) => {
      if (loc) uniformValues.set(loc.name, Array.from(v));
    }),
    uniform4fv: vi.fn((loc: { name: string } | null, v: ArrayLike<number>) => {
      if (loc) uniformValues.set(loc.name, Array.from(v));
    }),
    uniformMatrix4fv: noop,
    viewport: noop,
    enable: noop,
    disable: noop,
    depthFunc: noop,
    depthMask: noop,
    clear: noop,
    cullFace: noop,
    activeTexture: noop,
    blendFunc: noop,
    drawArrays: vi.fn(() => {
      if (activeProg) {
        passRecords.push({
          isCutout: uniformValues.get('uIsCutout'),
          isSprite: uniformValues.get('uIsSprite'),
          breeze: uniformValues.get('uBreeze'),
          wallHeight: uniformValues.get('uWallHeight'),
          skyTop: uniformValues.get('uSkyTop'),
          skyBot: uniformValues.get('uSkyBot'),
        });
      }
    }),
    getError: () => 0,
    isContextLost: () => false,
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => gl,
    addEventListener: noop,
    removeEventListener: noop,
  };
  return { element: canvas as unknown as HTMLCanvasElement, bufferUploads, passRecords, gl };
}

describe('VoxelWebGLRenderer visual quality helpers', () => {
  it('passes bounded Flash darkness to the world and composite shaders only for Flash caves', () => {
    const { element, gl } = makeRenderCanvas();
    const renderer = new VoxelWebGLRenderer(element, 480, 320);
    const cave: BuiltVoxelScene = {
      solid: new Float32Array(6 * VERTEX_FLOATS),
      solidCount: 6,
      cutout: new Float32Array(0),
      cutoutCount: 0,
      water: new Float32Array(0),
      waterCount: 0,
      shadows: new Float32Array(0),
      shadowsCount: 0,
      minimap: new Uint8Array(1),
      width: 1,
      height: 1,
      ceilColor: [0.55, 0.5, 0.45],
      isOutdoor: false,
      isCave: true,
      isUnderwater: false,
    };
    const frame: VoxelFrameParams = {
      camX: 0,
      camY: 0.62,
      camZ: 0,
      camYaw: 0,
      timeSec: 0,
      weather: 0,
      fadeAmount: 0,
      fadeColor: [0, 0, 0],
      hasBg0: false,
      playerGridX: 0,
      playerGridZ: 0,
      facingDir: 4,
    };
    const renderDarkness = (params: Partial<VoxelFrameParams>): number => {
      gl.uniform1f.mockClear();
      renderer.render({ ...frame, ...params }, []);
      const writes = gl.uniform1f.mock.calls.filter(([loc]) => loc?.name === 'uFlashDarkness');
      expect(writes).toHaveLength(2);
      const [[worldLoc, worldDarkness], [compositeLoc, compositeDarkness]] = writes;
      expect(worldLoc).not.toBe(compositeLoc);
      expect(compositeDarkness).toBe(worldDarkness);
      return worldDarkness;
    };

    renderer.uploadScene(cave);
    expect(renderDarkness({ flashLevel: 7 })).toBe(0);
    expect(renderDarkness({ isFlashCave: true })).toBe(0);

    let previous = renderDarkness({ isFlashCave: true, flashLevel: 0 });
    expect(previous).toBe(0);
    for (let flashLevel = 1; flashLevel <= 8; flashLevel++) {
      const darkness = renderDarkness({ isFlashCave: true, flashLevel });
      expect(darkness).toBeGreaterThan(previous);
      expect(darkness).toBeLessThan(1);
      previous = darkness;
    }
    expect(previous).toBeCloseTo(0.92);
    expect(renderDarkness({ isFlashCave: true, flashLevel: 255 })).toBe(previous);
    expect(renderDarkness({ isFlashCave: true, flashLevel: 0 })).toBe(0);

    renderer.uploadScene({ ...cave, isOutdoor: true, isCave: false });
    expect(renderDarkness({ isFlashCave: true, flashLevel: 7 })).toBe(0);
    renderer.dispose();
  });

  it('smoothly scales close billboards while keeping mid/far actors full size', () => {
    expect(computeBillboardScale(-1)).toBeCloseTo(0.66, 5);
    expect(computeBillboardScale(0.55)).toBeCloseTo(0.66, 5);
    expect(computeBillboardScale(1.0)).toBeGreaterThan(0.70);
    expect(computeBillboardScale(1.0)).toBeLessThan(0.82);
    expect(computeBillboardScale(1.4)).toBeGreaterThan(computeBillboardScale(1.0));
    expect(computeBillboardScale(1.8)).toBe(1.0);
    expect(computeBillboardScale(4.0)).toBe(1.0);
  });

  it('scales close sprite billboards and contact shadows identically and separates sprite shader mode', () => {
    const { element, bufferUploads, passRecords } = makeRenderCanvas();
    const renderer = new VoxelWebGLRenderer(element, 480, 320);

    renderer.uploadScene({
      solid: new Float32Array(6 * VERTEX_FLOATS),
      solidCount: 6,
      cutout: new Float32Array(6 * VERTEX_FLOATS),
      cutoutCount: 6,
      water: new Float32Array(0),
      waterCount: 0,
      shadows: new Float32Array(0),
      shadowsCount: 0,
      minimap: new Uint8Array(16),
      width: 4,
      height: 4,
      ceilColor: [0.6, 0.56, 0.5],
      isOutdoor: true,
      isCave: false,
      isUnderwater: false,
    });

    const closeDist = 1.0;
    const expectedScale = computeBillboardScale(closeDist);
    renderer.render(
      {
        camX: 0,
        camY: 0.62,
        camZ: 0,
        camYaw: 0,
        timeSec: 1.5,
        weather: 0,
        fadeAmount: 0,
        fadeColor: [0, 0, 0],
        hasBg0: true,
        playerGridX: 0,
        playerGridZ: 0,
        facingDir: 4,
      },
      [
        {
          slot: 0,
          wx: closeDist,
          wz: 0,
          width: 32,
          height: 32,
          u0: 0,
          v0: 0,
          u1: 0.1,
          v1: 0.1,
          isPlayer: false,
          hasShadow: true,
          localId: 1,
          elevation: 3,
        },
      ],
    );

    // First 4 static bufferData uploads are scene meshes; last 2 dynamic uploads are shadow + sprite quads
    const shadowVerts = bufferUploads[bufferUploads.length - 2];
    const spriteVerts = bufferUploads[bufferUploads.length - 1];
    const shadowHalfX = (shadowVerts[VERTEX_FLOATS] - shadowVerts[0]) * 0.5;
    expect(shadowHalfX).toBeCloseTo(0.24 * (32 / 16) * expectedScale, 4);

    // Sprite top vertex Y should match scaled world height and feet stay grounded at y=0
    expect(spriteVerts[1]).toBeCloseTo(0, 5);
    expect(spriteVerts[2 * VERTEX_FLOATS + 1]).toBeCloseTo(32 * SPRITE_PX_SCALE * expectedScale, 4);

    // Verify pass flags: solid (0,0), cutout (1,0), sprite (1,1 with breeze=0)
    const skyPass = passRecords[0];
    expect(skyPass.skyTop).toBeDefined();
    expect(skyPass.skyBot).toBeDefined();
    const skyBot = skyPass.skyBot as number[];
    expect(Math.max(...skyBot)).toBeLessThan(0.87);

    const solidPass = passRecords[1];
    expect(solidPass.isCutout).toBe(0);
    expect(solidPass.isSprite).toBe(0);
    expect(solidPass.wallHeight).toBeCloseTo(1.56, 3);

    const cutoutPass = passRecords[2];
    expect(cutoutPass.isCutout).toBe(1);
    expect(cutoutPass.isSprite).toBe(0);

    const spritePass = passRecords[4];
    expect(spritePass.isCutout).toBe(1);
    expect(spritePass.isSprite).toBe(1);
    expect(spritePass.breeze).toBe(0);

    renderer.dispose();
  });

  it('passes indoor and cave wall heights cleanly', () => {
    const { element, passRecords } = makeRenderCanvas();
    const renderer = new VoxelWebGLRenderer(element, 480, 320);

    for (const [isCave, expectedH] of [
      [false, 2.02],
      [true, 1.95],
    ] as const) {
      passRecords.length = 0;
      renderer.uploadScene({
        solid: new Float32Array(6 * VERTEX_FLOATS),
        solidCount: 6,
        cutout: new Float32Array(0),
        cutoutCount: 0,
        water: new Float32Array(0),
        waterCount: 0,
        shadows: new Float32Array(0),
        shadowsCount: 0,
        minimap: new Uint8Array(16),
        width: 4,
        height: 4,
        ceilColor: [0.55, 0.5, 0.45],
        isOutdoor: false,
        isCave,
        isUnderwater: false,
      });
      renderer.render(
        {
          camX: 0,
          camY: 0.62,
          camZ: 0,
          camYaw: 0,
          timeSec: 0,
          weather: 0,
          fadeAmount: 0,
          fadeColor: [0, 0, 0],
          hasBg0: true,
          playerGridX: 0,
          playerGridZ: 0,
          facingDir: 4,
        },
        [],
      );
      expect(passRecords[1].wallHeight).toBeCloseTo(expectedH, 3);
    }

    renderer.dispose();
  });

  it('renders 3D weather particles and storm lighting for Emerald weather IDs', () => {
    const { element, bufferUploads, passRecords } = makeRenderCanvas();
    const renderer = new VoxelWebGLRenderer(element, 480, 320);

    renderer.uploadScene({
      solid: new Float32Array(6 * VERTEX_FLOATS),
      solidCount: 6,
      cutout: new Float32Array(0),
      cutoutCount: 0,
      water: new Float32Array(0),
      waterCount: 0,
      shadows: new Float32Array(0),
      shadowsCount: 0,
      minimap: new Uint8Array(16),
      width: 4,
      height: 4,
      ceilColor: [0.6, 0.56, 0.5],
      isOutdoor: true,
      isCave: false,
      isUnderwater: false,
    });

    const uploadsBefore = bufferUploads.length;
    renderer.render(
      {
        camX: 5,
        camY: 0.62,
        camZ: 5,
        camYaw: 0,
        timeSec: 1.0,
        weather: 5, // WEATHER_RAIN_THUNDERSTORM
        fadeAmount: 0,
        fadeColor: [0, 0, 0],
        hasBg0: true,
        playerGridX: 5,
        playerGridZ: 5,
        facingDir: 4,
      },
      [],
    );

    expect(bufferUploads.length).toBe(uploadsBefore + 1);
    expect(bufferUploads.at(-1)!.length).toBeGreaterThan(0);
    expect(bufferUploads.at(-1)!.length % (6 * VERTEX_FLOATS)).toBe(0);
    expect(passRecords.some((p) => p.breeze === 0)).toBe(true);

    renderer.dispose();
  });
});
