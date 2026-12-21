import { describe, expect, it, vi } from 'vitest';
import { FirstPersonRenderer } from './FirstPersonRenderer';
import { VoxelWebGLRenderer } from './VoxelWebGLRenderer';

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
