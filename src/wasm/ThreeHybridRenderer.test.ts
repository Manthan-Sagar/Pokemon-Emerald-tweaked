import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThreeHybridRenderer } from './ThreeHybridRenderer';
import { STYLIZED_TREE_ROLES } from './stylizedTrees';
import { FIELD_PLANTS } from './fieldPlants';
import { VERTEX_FLOATS, type BuiltVoxelScene, type PropPlacement } from './voxelSceneBuilder';
import {
  WEATHER_FOG_HORIZONTAL,
  WEATHER_NONE,
  WEATHER_UNDERWATER,
  getWeatherProfile,
} from './voxelWeather';

const rendererMocks = vi.hoisted(() => ({
  getContext: () => null as { isContextLost: () => boolean } | null,
  clear: vi.fn(),
  clearDepth: vi.fn(),
  render: vi.fn(),
  dispose: vi.fn(),
  stylizedDispose: vi.fn(),
}));

vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof THREE>();
  return {
    ...three,
    WebGLRenderer: class {
      shadowMap = {};
      setPixelRatio() {}
      setSize() {}
      getContext() {
        return rendererMocks.getContext();
      }
      clear() {
        rendererMocks.clear();
      }
      clearDepth() {
        rendererMocks.clearDepth();
      }
      render() {
        rendererMocks.render();
      }
      dispose() {
        rendererMocks.dispose();
      }
    },
  };
});

vi.mock('./stylizedMaterials', () => ({
  STYLED_KEYS: [],
  createStylizedMaterialSet: () => ({ materials: {}, particleTex: null, dispose: rendererMocks.stylizedDispose }),
}));

interface ModelRequest {
  url: string;
  load: (gltf: GLTF) => void;
  fail: NonNullable<Parameters<GLTFLoader['load']>[3]>;
}

function makeModel() {
  const bitmap = new ImageBitmap();
  const texture = new THREE.Texture(bitmap);
  const secondTexture = texture.clone();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ map: texture, roughnessMap: secondTexture });
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  const gltf: GLTF = {
    scene,
    scenes: [scene],
    animations: [],
    cameras: [],
    asset: {},
    parser: {} as GLTF['parser'],
    userData: {},
  };
  return { gltf, bitmap, texture, secondTexture, geometry, material };
}

function makeScene(x?: number): BuiltVoxelScene {
  return {
    width: 1,
    height: 1,
    minimap: new Uint8Array(1),
    ceilColor: [0, 0, 0],
    isOutdoor: true,
    isCave: false,
    isUnderwater: false,
    solid: new Float32Array(VERTEX_FLOATS * 3),
    solidCount: 3,
    cutout: new Float32Array(),
    cutoutCount: 0,
    water: new Float32Array(),
    waterCount: 0,
    shadows: new Float32Array(),
    shadowsCount: 0,
    propPlacements: x === undefined ? [] : [{ role: 'rock', x, y: 0, z: 0, yaw: 0, scale: 1, height: 1, cellX: 0, cellZ: 0 }],
  };
}

function makePropScene(propPlacements: PropPlacement[]): BuiltVoxelScene {
  return { ...makeScene(), propPlacements };
}

function computeSignedVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const idx = geometry.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let sum = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cross.crossVectors(b, c);
    sum += a.dot(cross) / 6;
  }
  return sum;
}

function instanceX(instance: THREE.InstancedMesh): number {
  const matrix = new THREE.Matrix4();
  instance.getMatrixAt(0, matrix);
  return new THREE.Vector3().setFromMatrixPosition(matrix).x;
}

describe('ThreeHybridRenderer resource cleanup', () => {
  let requests: ModelRequest[];
  let renderer: ThreeHybridRenderer;

  beforeEach(() => {
    requests = [];
    rendererMocks.getContext = () => null;
    rendererMocks.clear.mockClear();
    rendererMocks.clearDepth.mockClear();
    rendererMocks.render.mockClear();
    rendererMocks.dispose.mockClear();
    rendererMocks.stylizedDispose.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('ImageBitmap', class {
      close = vi.fn();
    });
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation((url, load, _progress, fail) => {
      requests.push({ url, load, fail: fail! });
    });
  });

  afterEach(() => {
    renderer?.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function finishLoads(model: GLTF): void {
    for (const request of requests) {
      if (request.url.endsWith('/rock_largeA.glb')) request.load(model);
      else request.fail(new Error('Missing test asset'));
    }
  }

  it('joins counter bays front to back without raising the worktop', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const scene = makeScene(0);
    scene.propPlacements![0].role = 'counter';
    renderer.uploadScene(scene);
    for (const request of requests) {
      if (request.url.endsWith('/kitchenCabinet.glb')) request.load(makeModel().gltf);
      else request.fail(new Error('Missing test asset'));
    }
    const mesh = renderer['propGroup'].children[0] as THREE.InstancedMesh;
    mesh.geometry.computeBoundingBox();
    const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(1);
    expect(size.y).toBeCloseTo(0.36);
  });

  it('refreshes props for the latest map when assets finish loading', async () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    renderer.uploadScene(makeScene(2));
    renderer.uploadScene(makeScene(7));

    finishLoads(makeModel().gltf);
    await renderer.whenAssetsReady();

    const instances = renderer['propGroup'].children as THREE.InstancedMesh[];
    expect(instances).toHaveLength(2);
    expect(instances.map(instanceX)).toEqual([7, 7]);
  });

  it('detaches old meshes and disposes per-map resources while retaining shared prop templates', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const model = makeModel();
    const sourceGeometryDispose = vi.spyOn(model.geometry, 'dispose');
    const sourceMaterialDispose = vi.spyOn(model.material, 'dispose');
    const textureDispose = vi.spyOn(model.texture, 'dispose');
    const secondTextureDispose = vi.spyOn(model.secondTexture, 'dispose');
    finishLoads(model.gltf);
    expect(sourceGeometryDispose).toHaveBeenCalledTimes(1);
    expect(sourceMaterialDispose).toHaveBeenCalledTimes(1);
    renderer.uploadScene(makeScene(2));

    const world = renderer['worldGroup'].children[0] as THREE.Mesh;
    const instance = renderer['propGroup'].children[0] as THREE.InstancedMesh;
    const worldDispose = vi.spyOn(world.geometry, 'dispose');
    const instanceDispose = vi.spyOn(instance, 'dispose');
    const templateDispose = vi.spyOn(instance.geometry, 'dispose');

    renderer.uploadScene(makeScene(7));
    const replacement = renderer['propGroup'].children[0] as THREE.InstancedMesh;
    expect(world.parent).toBeNull();
    expect(instance.parent).toBeNull();
    expect(worldDispose).toHaveBeenCalledTimes(1);
    expect(instanceDispose).toHaveBeenCalledTimes(1);
    expect(replacement.geometry).toBe(instance.geometry);
    expect(instanceX(replacement)).toBe(7);
    expect(templateDispose).toHaveBeenCalledTimes(0);
    expect(textureDispose).toHaveBeenCalledTimes(0);
    expect(model.bitmap.close).toHaveBeenCalledTimes(0);

    renderer.uploadScene(makeScene());
    expect(renderer['propGroup'].children).toHaveLength(0);
    renderer.dispose();
    renderer.dispose();

    expect(templateDispose).toHaveBeenCalledTimes(1);
    expect(textureDispose).toHaveBeenCalledTimes(1);
    expect(secondTextureDispose).toHaveBeenCalledTimes(1);
    expect(model.bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('keeps the latest map and pixel data when uploads arrive during context loss', async () => {
    const canvas = document.createElement('canvas');
    renderer = new ThreeHybridRenderer(canvas);
    renderer.uploadScene(makeScene(2));

    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(renderer.isContextLost()).toBe(true);
    renderer.uploadScene(makeScene(7));
    const pixels = new Uint32Array(new Uint8Array([1, 2, 3, 4]).buffer);
    renderer.uploadAtlas(pixels, pixels);
    renderer.uploadSprites(pixels);
    renderer.uploadBg0(pixels);
    finishLoads(makeModel().gltf);
    await renderer.whenAssetsReady();
    canvas.dispatchEvent(new Event('webglcontextrestored'));

    expect(renderer.isContextLost()).toBe(false);
    expect(renderer.needsRebuild()).toBe(true);
    const instances = renderer['propGroup'].children as THREE.InstancedMesh[];
    expect(instances.map(instanceX)).toEqual([7, 7]);
    for (const bytes of [renderer['atlasBytes'], renderer['cutoutBytes'], renderer['spriteBytes'], renderer['bg0Bytes']]) {
      expect(Array.from(bytes.subarray(0, 4))).toEqual([1, 2, 3, 4]);
    }
  });

  it('releases shadow and vignette resources on disposal and cleans up late GLTFs', async () => {
    const onAssetsUpdated = vi.fn();
    renderer = new ThreeHybridRenderer(document.createElement('canvas'), undefined, undefined, { onAssetsUpdated });
    const model = makeModel();
    const sourceGeometryDispose = vi.spyOn(model.geometry, 'dispose');
    const sourceMaterialDispose = vi.spyOn(model.material, 'dispose');
    const textureDispose = vi.spyOn(model.texture, 'dispose');
    const vignette = renderer['overlayScene'].children[0] as THREE.Mesh;
    const vignetteDispose = vi.spyOn(vignette.geometry, 'dispose');
    const shadowMap = new THREE.WebGLRenderTarget();
    const shadowDispose = vi.spyOn(shadowMap, 'dispose');
    renderer['sunLight'].shadow.map = shadowMap;

    renderer.dispose();
    finishLoads(model.gltf);
    await renderer.whenAssetsReady();

    expect(vignetteDispose).toHaveBeenCalledTimes(1);
    expect(shadowDispose).toHaveBeenCalledTimes(1);
    expect(sourceGeometryDispose).toHaveBeenCalledTimes(1);
    expect(sourceMaterialDispose).toHaveBeenCalledTimes(1);
    expect(textureDispose).toHaveBeenCalledTimes(1);
    expect(model.bitmap.close).toHaveBeenCalledTimes(1);
    expect(onAssetsUpdated).toHaveBeenCalledTimes(0);
    expect(renderer.getLoadedAssetCount()).toBe(0);
    expect(rendererMocks.stylizedDispose).toHaveBeenCalledTimes(1);
    expect(rendererMocks.dispose).toHaveBeenCalledTimes(1);
  });

  function makeTrackedGl() {
    let generation = 0;
    let lost = false;
    let queuedError = 0;
    const handles = new WeakMap<object, number>();
    const allocate = () => {
      const handle = {};
      handles.set(handle, generation);
      return handle;
    };
    const deleteHandle = vi.fn((handle: object) => {
      if (handles.get(handle) !== generation) {
        queuedError = 1282; // GL_INVALID_OPERATION
      }
    });
    return {
      allocate,
      deleteHandle,
      isContextLost: vi.fn(() => lost),
      setLost(next: boolean) {
        lost = next;
      },
      restore() {
        lost = false;
        generation++;
      },
      getError() {
        const error = queuedError;
        queuedError = 0;
        return error;
      },
    };
  }

  function attachStaleDisposeListeners(
    target: ThreeHybridRenderer,
    model: ReturnType<typeof makeModel>,
    gl: ReturnType<typeof makeTrackedGl>,
  ) {
    const bind = (obj: { addEventListener(type: 'dispose', listener: () => void): void }) => {
      const handle = gl.allocate();
      obj.addEventListener('dispose', () => gl.deleteHandle(handle));
    };
    const worldMesh = target['worldGroup'].children[0] as THREE.Mesh;
    const propInstance = target['propGroup'].children[0] as THREE.InstancedMesh;
    const shadowMap = new THREE.WebGLRenderTarget();
    const shadowMapPass = new THREE.WebGLRenderTarget();
    target['sunLight'].shadow.map = shadowMap;
    target['sunLight'].shadow.mapPass = shadowMapPass;

    // Mimic Three.js listeners that remain attached to pre-loss allocations after initGLContext().
    bind(worldMesh.geometry);
    bind(propInstance);
    bind(propInstance.geometry);
    bind(propInstance.material as THREE.Material);
    bind(model.texture);
    bind(model.secondTexture);
    bind(target['atlasTex']);
    bind(target['cutoutTex']);
    bind(target['spriteTex']);
    bind(target['bg0Tex']);
    bind(target['minimapTex']);
    bind(target['shadowBlobTex']);
    bind(target['skyMesh'].geometry);
    bind(target['weatherGeo']);
    bind(target['billboardGeo']);
    bind(target['dynShadowGeo']);
    bind(target['vignetteMesh'].geometry);
    bind(target['bg0Mesh'].geometry);
    bind(target['minimapMesh'].geometry);
    bind(target['solidMat']);
    bind(shadowMap);
    bind(shadowMapPass);
  }

  const idleFrame = {
    camX: 0,
    camY: 0.72,
    camZ: 0,
    camYaw: 0,
    timeSec: 0,
    weather: 0,
    fadeAmount: 0,
    fadeColor: [0, 0, 0] as [number, number, number],
    hasBg0: false,
    playerGridX: 0,
    playerGridZ: 0,
    facingDir: 1,
  };

  it('skips stale GPU disposes and rendering after context restore', () => {
    const gl = makeTrackedGl();
    rendererMocks.getContext = () => gl;
    const canvas = document.createElement('canvas');
    const removeListener = vi.spyOn(canvas, 'removeEventListener');
    renderer = new ThreeHybridRenderer(canvas);
    const model = makeModel();
    finishLoads(model.gltf);
    renderer.uploadScene(makeScene(2));
    attachStaleDisposeListeners(renderer, model, gl);

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);
    gl.setLost(true);

    gl.restore();
    canvas.dispatchEvent(new Event('webglcontextrestored'));

    expect(renderer.isContextLost()).toBe(false);
    expect(renderer.needsRebuild()).toBe(true);

    renderer.render(idleFrame, []);
    expect(rendererMocks.clear).not.toHaveBeenCalled();
    expect(rendererMocks.render).not.toHaveBeenCalled();

    renderer.uploadScene(makeScene(7));
    expect(gl.deleteHandle).not.toHaveBeenCalled();
    expect(gl.getError()).toBe(0);

    renderer.dispose();
    expect(gl.deleteHandle).not.toHaveBeenCalled();
    expect(gl.getError()).toBe(0);
    expect(rendererMocks.stylizedDispose).not.toHaveBeenCalled();
    expect(model.bitmap.close).toHaveBeenCalledTimes(1);
    expect(renderer['worldGroup'].children).toHaveLength(0);
    expect(renderer['propGroup'].children).toHaveLength(0);
    expect(renderer['assetTemplates'].size).toBe(0);
    expect(renderer['propTextures'].size).toBe(0);
    expect(renderer.getLoadedAssetCount()).toBe(0);
    expect(renderer['sunLight'].shadow.map).toBeNull();
    expect(renderer['sunLight'].shadow.mapPass).toBeNull();
    expect(rendererMocks.dispose).toHaveBeenCalledTimes(1);
    expect(removeListener).toHaveBeenCalledWith('webglcontextlost', expect.any(Function), false);
    expect(removeListener).toHaveBeenCalledWith('webglcontextrestored', expect.any(Function), false);
  });

  it('skips GPU disposes when disposed while the WebGL context is lost', () => {
    const gl = makeTrackedGl();
    rendererMocks.getContext = () => gl;
    const canvas = document.createElement('canvas');
    renderer = new ThreeHybridRenderer(canvas);
    const model = makeModel();
    finishLoads(model.gltf);
    renderer.uploadScene(makeScene(2));
    attachStaleDisposeListeners(renderer, model, gl);

    // Simulate context loss reported directly by the GL context before any DOM event.
    gl.setLost(true);
    expect(renderer.isContextLost()).toBe(true);

    renderer.render(idleFrame, []);
    expect(rendererMocks.clear).not.toHaveBeenCalled();
    expect(rendererMocks.render).not.toHaveBeenCalled();

    renderer.dispose();
    expect(gl.deleteHandle).not.toHaveBeenCalled();
    expect(gl.getError()).toBe(0);
    expect(rendererMocks.stylizedDispose).not.toHaveBeenCalled();
    expect(model.bitmap.close).toHaveBeenCalledTimes(1);
    expect(rendererMocks.dispose).toHaveBeenCalledTimes(1);
  });

  it('starts with trees and ground plants ready and skips their placeholder downloads', async () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const loadedUrls = requests.map((r) => r.url);
    expect(loadedUrls).toHaveLength(15);
    expect(loadedUrls.some((url) => /\/(tree_|plant_bush|grass_|hedge)/.test(url))).toBe(false);
    for (const role of [...STYLIZED_TREE_ROLES, ...FIELD_PLANTS]) {
      expect(renderer.getLoadedPropRoles().has(role)).toBe(true);
    }
    expect(renderer.getLoadedAssetCount()).toBe(STYLIZED_TREE_ROLES.length + FIELD_PLANTS.length);

    for (const request of requests) {
      request.load(makeModel().gltf);
    }
    await renderer.whenAssetsReady();
    expect(renderer.getLoadedAssetCount()).toBe(22);
  });

  it('groups nearby ground plants and keeps their appearance stable between uploads', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const patches: PropPlacement[] = [2, 3, 35].map(x => ({
      role: 'grass', x, y: 0.42, z: 1, yaw: 0.45, scale: 1, height: 0.38, cellX: x, cellZ: 1,
    }));
    const upload = () => {
      renderer.uploadScene(makePropScene(patches));
      const meshes = renderer!['propGroup'].children as THREE.InstancedMesh[];
      expect(meshes.map(m => m.count)).toEqual([2, 1]);
      expect(meshes[0].geometry).toBe(meshes[1].geometry);
      const tint = meshes[0].instanceColor!.array;
      expect(tint.slice(0, 3)).not.toEqual(tint.slice(3, 6));
      expect(meshes[0].instanceMatrix.array[13]).toBeCloseTo(0.42);
      return [tint.slice(), meshes[0].instanceMatrix.array.slice()];
    };
    expect(upload()).toEqual(upload());
  });

  it('replaces flower GLBs with procedural petaled blooms and non-owning restrained contact shadows', async () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const shadowTex = renderer['shadowBlobTex'];
    const shadowTexDispose = vi.spyOn(shadowTex, 'dispose');
    const flowerModel = makeModel();
    const srcGeoDispose = vi.spyOn(flowerModel.geometry, 'dispose');
    const srcMatDispose = vi.spyOn(flowerModel.material, 'dispose');

    renderer.uploadScene(makePropScene([
      { role: 'flowerRed', x: 1.5, y: 0, z: 2.5, yaw: 0.2, scale: 0.9, height: 0.34, cellX: 1, cellZ: 2 },
      { role: 'flowerYellow', x: 3.5, y: 0, z: 4.5, yaw: 1.1, scale: 0.9, height: 0.34, cellX: 3, cellZ: 4 },
    ]));
    for (const request of requests) {
      if (/\/flower_(red|yellow)A\.glb$/.test(request.url)) request.load(flowerModel.gltf);
      else request.fail(new Error('Missing test asset'));
    }
    await renderer.whenAssetsReady();

    expect(srcGeoDispose).toHaveBeenCalledTimes(2);
    expect(srcMatDispose).toHaveBeenCalledTimes(2);
    expect(renderer['propTextures'].has(shadowTex)).toBe(false);
    const instances = renderer['propGroup'].children as THREE.InstancedMesh[];
    expect(instances).toHaveLength(4);
    for (const inst of instances) {
      expect(inst.castShadow).toBe(false);
      expect(inst.receiveShadow).toBe(true);
    }
    expect(instances.filter((m) => (m.material as THREE.MeshBasicMaterial).map === shadowTex)).toHaveLength(2);
    renderer.dispose();
    expect(shadowTexDispose).toHaveBeenCalledTimes(1);
  });

  it('culls distant stands independently and shares geometry between them', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const trees: PropPlacement[] = [2, 5, 62, 63].map(x => ({
      role: 'treeOak', x, y: 0, z: 1, yaw: 0, scale: 1, height: 2, cellX: x, cellZ: 1,
    }));
    renderer.uploadScene(makePropScene(trees));
    const meshes = renderer['propGroup'].children as THREE.InstancedMesh[];
    expect(meshes).toHaveLength(4);
    expect(new Set(meshes.map(m => m.geometry)).size).toBe(2);
    for (const mesh of meshes) {
      expect(mesh.count).toBe(2);
      expect(mesh.frustumCulled).toBe(true);
      expect(mesh.boundingSphere!.radius).toBeLessThan(6);
    }
  });

  it('builds grounded outward-wound lush stylized trees with cool undersides, yellow-green tops, shadows, and varied transforms', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const placements: PropPlacement[] = [];
    for (const role of STYLIZED_TREE_ROLES) {
      placements.push(
        { role, x: 2, y: 0, z: 3, yaw: 0, scale: 1.0, height: 2.4, cellX: 2, cellZ: 3 },
        { role, x: 6, y: 0, z: 7, yaw: 0.4, scale: 1.18, height: 2.8, cellX: 6, cellZ: 7 },
      );
    }
    renderer.uploadScene(makePropScene(placements));

    const meshes = renderer['propGroup'].children as THREE.InstancedMesh[];
    expect(meshes).toHaveLength(STYLIZED_TREE_ROLES.length * 2);

    const matA = new THREE.Matrix4();
    const matB = new THREE.Matrix4();
    const posA = new THREE.Vector3();
    const quatA = new THREE.Quaternion();
    const scaleA = new THREE.Vector3();
    const posB = new THREE.Vector3();
    const quatB = new THREE.Quaternion();
    const scaleB = new THREE.Vector3();
    const colA = new THREE.Color();
    const colB = new THREE.Color();

    for (const mesh of meshes) {
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
      expect(mesh.count).toBe(2);

      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const norm = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const col = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
        const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
        expect(nLen).toBeCloseTo(1, 2);
        expect(Number.isFinite(col.getX(i))).toBe(true);
        expect(Number.isFinite(col.getY(i))).toBe(true);
        expect(Number.isFinite(col.getZ(i))).toBe(true);
      }

      expect(computeSignedVolume(mesh.geometry)).toBeGreaterThan(0);

      mesh.getMatrixAt(0, matA);
      mesh.getMatrixAt(1, matB);
      matA.decompose(posA, quatA, scaleA);
      matB.decompose(posB, quatB, scaleB);
      expect(posA.x).toBeCloseTo(2);
      expect(posB.x).toBeCloseTo(6);
      expect(scaleA.equals(scaleB)).toBe(false);
      expect(quatA.equals(quatB)).toBe(false);

      if (mesh.instanceColor) {
        mesh.getColorAt(0, colA);
        mesh.getColorAt(1, colB);
        expect(colA.equals(colB)).toBe(false);
      }
    }

    for (const role of STYLIZED_TREE_ROLES) {
      const tpl = renderer['assetTemplates'].get(role)!;
      expect(tpl.parts).toHaveLength(2);
      const trunkGeo = tpl.parts[0].geometry;
      const canopyGeo = tpl.parts[1].geometry;
      trunkGeo.computeBoundingBox();
      canopyGeo.computeBoundingBox();
      expect(trunkGeo.boundingBox!.min.y).toBeLessThanOrEqual(0);
      expect(canopyGeo.boundingBox!.max.y).toBeGreaterThan(2.1);

      const pos = canopyGeo.getAttribute('position') as THREE.BufferAttribute;
      const norm = canopyGeo.getAttribute('normal') as THREE.BufferAttribute;
      const col = canopyGeo.getAttribute('color') as THREE.BufferAttribute;
      const yMin = canopyGeo.boundingBox!.min.y;
      const yMax = canopyGeo.boundingBox!.max.y;
      const ySpan = yMax - yMin;
      let lowR = 0, lowG = 0, lowB = 0, lowN = 0;
      let highR = 0, highG = 0, highB = 0, highN = 0;
      let downR = 0, downG = 0, downB = 0, downN = 0;
      let upR = 0, upG = 0, upB = 0, upN = 0;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const ny = norm.getY(i);
        if (y < yMin + ySpan * 0.25) {
          lowR += col.getX(i); lowG += col.getY(i); lowB += col.getZ(i); lowN++;
        } else if (y > yMax - ySpan * 0.25) {
          highR += col.getX(i); highG += col.getY(i); highB += col.getZ(i); highN++;
        }
        if (ny < -0.25) {
          downR += col.getX(i); downG += col.getY(i); downB += col.getZ(i); downN++;
        } else if (ny > 0.25) {
          upR += col.getX(i); upG += col.getY(i); upB += col.getZ(i); upN++;
        }
      }
      expect(lowN).toBeGreaterThan(0);
      expect(highN).toBeGreaterThan(0);
      expect(downN).toBeGreaterThan(0);
      expect(upN).toBeGreaterThan(0);
      const lowLuma = (lowR + lowG + lowB) / (3 * lowN);
      const highLuma = (highR + highG + highB) / (3 * highN);
      expect(highLuma).toBeGreaterThan(lowLuma);
      // Warm yellow-green bounce on top vs cooler blue-green underside.
      expect(highR / Math.max(1e-4, highB)).toBeGreaterThan(lowR / Math.max(1e-4, lowB));
      const downLuma = (downR + downG + downB) / (3 * downN);
      const upLuma = (upR + upG + upB) / (3 * upN);
      expect(upLuma).toBeGreaterThan(downLuma);
      expect(upR / Math.max(1e-4, upB)).toBeGreaterThan(downR / Math.max(1e-4, downB));
    }
  });

  it('disposes stylized tree resources once on normal dispose and skips stale GL disposes after context loss', () => {
    const gl = makeTrackedGl();
    rendererMocks.getContext = () => gl;
    const canvas = document.createElement('canvas');
    renderer = new ThreeHybridRenderer(canvas);
    const oak = renderer['assetTemplates'].get('treeOak')!;
    const trunkDispose = vi.spyOn(oak.parts[0].geometry, 'dispose');
    const canopyDispose = vi.spyOn(oak.parts[1].geometry, 'dispose');
    const leafMatDispose = vi.spyOn(oak.parts[1].material, 'dispose');
    const texSpies = [...renderer['propTextures']].map((tex) => vi.spyOn(tex, 'dispose'));
    expect(texSpies).toHaveLength(4);

    renderer.uploadScene(makePropScene([{ role: 'treeOak', x: 1, y: 0, z: 1, yaw: 0, scale: 1, height: 2.3, cellX: 1, cellZ: 1 }]));
    renderer.uploadScene(makePropScene([]));
    expect(trunkDispose).not.toHaveBeenCalled();
    expect(canopyDispose).not.toHaveBeenCalled();
    expect(leafMatDispose).not.toHaveBeenCalled();
    for (const spy of texSpies) expect(spy).not.toHaveBeenCalled();

    renderer.dispose();
    expect(trunkDispose).toHaveBeenCalledTimes(1);
    expect(canopyDispose).toHaveBeenCalledTimes(1);
    expect(leafMatDispose).toHaveBeenCalledTimes(1);
    for (const spy of texSpies) expect(spy).toHaveBeenCalledTimes(1);
    expect(renderer.getLoadedAssetCount()).toBe(0);

    // Also verify context-loss skips GPU disposal for stylized tree textures/geometries/materials.
    const lostRenderer = new ThreeHybridRenderer(canvas);
    const lostOak = lostRenderer['assetTemplates'].get('treeOak')!;
    const bind = (obj: { addEventListener(type: 'dispose', listener: () => void): void }) => {
      const handle = gl.allocate();
      obj.addEventListener('dispose', () => gl.deleteHandle(handle));
    };
    bind(lostOak.parts[0].geometry);
    bind(lostOak.parts[1].geometry);
    bind(lostOak.parts[1].material);
    for (const tex of lostRenderer['propTextures']) bind(tex);
    gl.setLost(true);
    lostRenderer.dispose();
    expect(gl.deleteHandle).not.toHaveBeenCalled();
    expect(gl.getError()).toBe(0);
    expect(lostRenderer.getLoadedAssetCount()).toBe(0);
  });

  it('renders whitelisted villagers as 3D rigs and keeps named/non-human/unknown actors on billboard fallback', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    renderer.uploadScene(makeScene());

    const sprites = [
      {
        slot: 0, wx: 4.5, wz: 5.5, width: 16, height: 32,
        u0: 0, v0: 0, u1: 0.1, v1: 0.1, isPlayer: false, hasShadow: true,
        localId: 1, elevation: 3, graphicsId: 14, facingDir: 3, // GIRL_3 facing West
      },
      {
        slot: 1, wx: 6.5, wz: 5.5, width: 16, height: 32,
        u0: 0.1, v0: 0, u1: 0.2, v1: 0.1, isPlayer: false, hasShadow: true,
        localId: 2, elevation: 3, graphicsId: 64, facingDir: 1, // PROF_BIRCH -> billboard fallback
      },
      {
        slot: 2, wx: 7.5, wz: 5.5, width: 16, height: 16,
        u0: 0.2, v0: 0, u1: 0.3, v1: 0.1, isPlayer: false, hasShadow: false,
        localId: 3, elevation: 3, graphicsId: 59, facingDir: 1, // ITEM_BALL -> billboard fallback
      },
    ];

    renderer.render({ ...idleFrame, timeSec: 0 }, sprites);
    expect(renderer['villagerLibrary'].getActiveCount()).toBe(1);
    expect(renderer['villagerGroup'].children).toHaveLength(1);
    expect(renderer['villagerGroup'].children[0].rotation.y).toBeCloseTo(-Math.PI * 0.5, 4);
    // Only PROF_BIRCH and ITEM_BALL remain on the billboard buffer (2 * 6 = 12 vertices)
    expect(renderer['billboardGeo'].drawRange.count).toBe(12);
    // Only PROF_BIRCH uses the billboard shadow buffer (1 * 6 = 6 vertices)
    expect(renderer['dynShadowGeo'].drawRange.count).toBe(6);

    // Same tile during a scripted handoff or test warp. Don't leave the
    // character's hands on screen or permanently remove their rig.
    renderer.render({...idleFrame,camX:4.5,camZ:5.5,timeSec:0.1},sprites);
    expect(renderer['villagerLibrary'].getActiveCount()).toBe(0);
    expect(renderer['billboardGeo'].drawRange.count).toBe(12);
    renderer.render({...idleFrame,camX:5.5,camZ:5.5,timeSec:0.2},sprites);
    expect(renderer['villagerLibrary'].getActiveCount()).toBe(1);
    renderer.render({...idleFrame,camX:6.5,camZ:5.5,timeSec:0.3},sprites);
    expect(renderer['billboardGeo'].drawRange.count).toBe(6);
    expect(renderer['dynShadowGeo'].drawRange.count).toBe(0);
    renderer.render({...idleFrame,camX:6.5,camZ:5.5,camY:2.2,timeSec:0.4},sprites);
    expect(renderer['billboardGeo'].drawRange.count).toBe(12);

    const tpl = renderer['villagerLibrary'].getTemplate(14)!;
    const faceDispose = vi.spyOn(tpl.faceGeo, 'dispose');

    // Scene reload clears active villagers while preserving shared template
    renderer.uploadScene(makeScene());
    expect(renderer['villagerLibrary'].getActiveCount()).toBe(0);
    expect(faceDispose).not.toHaveBeenCalled();

    // Renderer disposal disposes villager template once
    renderer.dispose();
    expect(faceDispose).toHaveBeenCalledTimes(1);
  });

  it('splits indoor siding and atlas walls onto dedicated materials without blurring atlasTex or affecting outdoor scenes', () => {
    const pushQuad = (
      out: number[],
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      x2: number, y2: number, z2: number,
      x3: number, y3: number, z3: number,
      nx: number, ny: number, nz: number,
      u0: number, v0: number, u1: number, v1: number,
      aoBot: number, aoTop: number,
    ) => {
      out.push(x0, y0, z0, nx, ny, nz, u0, v1, aoBot, 0);
      out.push(x1, y1, z1, nx, ny, nz, u1, v1, aoBot, 0);
      out.push(x2, y2, z2, nx, ny, nz, u1, v0, aoTop, 0);
      out.push(x0, y0, z0, nx, ny, nz, u0, v1, aoBot, 0);
      out.push(x2, y2, z2, nx, ny, nz, u1, v0, aoTop, 0);
      out.push(x3, y3, z3, nx, ny, nz, u0, v0, aoTop, 0);
    };

    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const mtSpan = (16 - 0.08) / 512;
    const verts: number[] = [];
    // Siding panel (Mossdeep-style flat wall)
    pushQuad(verts, 1, 0.15, 2, 2, 0.15, 2, 2, 1.88, 2, 1, 1.88, 2, 0, 0, 1, 0.1, 0.2, 0.1, 0.2, 0.82, 0.89);
    // Full-tile indoorWall quad (Fortree/Sootopolis/EverGrande style)
    pushQuad(verts, 2, 0, 2, 3, 0, 2, 3, 2.02, 2, 2, 2.02, 2, 0, 0, 1, 0.0313, 0.0313, 0.0313 + mtSpan, 0.0313 + mtSpan, 0.82, 0.98);
    // Recessed door stays in solidMat
    pushQuad(verts, 3, 0, 2.92, 4, 0, 2.92, 4, 1.7372, 2.92, 3, 1.7372, 2.92, 0, 0, 1, 0.0313, 0.0313, 0.0313 + mtSpan, 0.0313 + mtSpan, 0.85, 1.0);

    const indoorScene: BuiltVoxelScene = {
      width: 6,
      height: 6,
      minimap: new Uint8Array(36).fill(1),
      ceilColor: [0.85, 0.84, 0.8],
      isOutdoor: false,
      isCave: false,
      isUnderwater: false,
      solid: new Float32Array(verts),
      solidCount: verts.length / VERTEX_FLOATS,
      cutout: new Float32Array(),
      cutoutCount: 0,
      water: new Float32Array(),
      waterCount: 0,
      shadows: new Float32Array(),
      shadowsCount: 0,
    };

    renderer.uploadScene(indoorScene);
    const meshes = renderer['worldGroup'].children as THREE.Mesh[];
    expect(meshes).toHaveLength(3);
    expect(meshes.map((m) => m.material)).toEqual([
      renderer['solidMat'],
      renderer['indoorWallMats'].sidingMat,
      renderer['indoorWallMats'].atlasWallMat,
    ]);
    expect(renderer['atlasTex'].magFilter).toBe(THREE.NearestFilter);
    expect(renderer['atlasTex'].minFilter).toBe(THREE.NearestFilter);

    // Outdoor scene keeps everything on solidMat without indoor partitioning
    renderer.uploadScene({ ...indoorScene, isOutdoor: true });
    const outdoorMeshes = renderer['worldGroup'].children as THREE.Mesh[];
    expect(outdoorMeshes).toHaveLength(1);
    expect(outdoorMeshes[0].material).toBe(renderer['solidMat']);

    const sidingDispose = vi.spyOn(renderer['indoorWallMats'].sidingMat, 'dispose');
    const atlasDispose = vi.spyOn(renderer['indoorWallMats'].atlasWallMat, 'dispose');
    renderer.dispose();
    expect(sidingDispose).toHaveBeenCalledTimes(1);
    expect(atlasDispose).toHaveBeenCalledTimes(1);
  });
});

describe('ThreeHybridRenderer sun shadow caching', () => {
  let requests: ModelRequest[];
  let renderer: ThreeHybridRenderer;

  const baseFrame = {
    camX: 0,
    camY: 0.72,
    camZ: 0,
    camYaw: 0,
    timeSec: 0,
    weather: 0,
    fadeAmount: 0,
    fadeColor: [0, 0, 0] as [number, number, number],
    hasBg0: false,
    playerGridX: 0,
    playerGridZ: 0,
    facingDir: 1,
  };

  function makeVillagerSprite(overrides: Partial<{
    wx: number;
    wz: number;
    elevation: number;
    facingDir: number;
    localId: number;
    graphicsId: number;
  }> = {}) {
    return {
      slot: 0,
      wx: overrides.wx ?? 4.5,
      wz: overrides.wz ?? 5.5,
      width: 16,
      height: 32,
      u0: 0,
      v0: 0,
      u1: 0.1,
      v1: 0.1,
      isPlayer: false,
      hasShadow: true,
      localId: overrides.localId ?? 1,
      elevation: overrides.elevation ?? 3,
      graphicsId: overrides.graphicsId ?? 14, // GIRL_3
      facingDir: overrides.facingDir ?? 1,
    };
  }

  function makeBillboardNpc(wx: number, wz: number) {
    return {
      slot: 1,
      wx,
      wz,
      width: 16,
      height: 32,
      u0: 0.1,
      v0: 0,
      u1: 0.2,
      v1: 0.1,
      isPlayer: false,
      hasShadow: true,
      localId: 2,
      elevation: 3,
      graphicsId: 64, // PROF_BIRCH -> billboard fallback
      facingDir: 1,
    };
  }

  /**
   * Simulates Three.js WebGLShadowMap.render() flag consumption and shadow.map
   * allocation on the main scene pass.
   */
  function trackShadowBuilds(target: ThreeHybridRenderer) {
    const events: Array<{ isMainScene: boolean; built: boolean; shadowMapNeedsUpdate: boolean; sunShadowNeedsUpdate: boolean }> = [];
    const glRenderer = target['renderer'];
    const sunShadow = target['sunLight'].shadow;
    const allocatedTargets: THREE.WebGLRenderTarget[] = [];
    const spy = vi.spyOn(glRenderer, 'render').mockImplementation((scene) => {
      const isMainScene = scene === target['scene'];
      const shadowMapNeedsUpdate = Boolean(glRenderer.shadowMap.needsUpdate);
      const sunShadowNeedsUpdate = Boolean(sunShadow.needsUpdate);
      const shouldBuild =
        isMainScene &&
        Boolean(glRenderer.shadowMap.enabled) &&
        Boolean(glRenderer.shadowMap.autoUpdate || glRenderer.shadowMap.needsUpdate) &&
        Boolean(target['sunLight'].castShadow) &&
        Boolean(sunShadow.autoUpdate || sunShadow.needsUpdate);
      if (shouldBuild) {
        if (!sunShadow.map) {
          const rt = new THREE.WebGLRenderTarget(sunShadow.mapSize.x, sunShadow.mapSize.y);
          allocatedTargets.push(rt);
          sunShadow.map = rt;
        }
        sunShadow.needsUpdate = false;
        glRenderer.shadowMap.needsUpdate = false;
      }
      events.push({ isMainScene, built: shouldBuild, shadowMapNeedsUpdate, sunShadowNeedsUpdate });
    });
    return {
      events,
      get buildCount() {
        return events.filter((e) => e.built).length;
      },
      get overlayBuilds() {
        return events.filter((e) => !e.isMainScene && e.built).length;
      },
      cleanup() {
        spy.mockRestore();
        for (const rt of allocatedTargets) rt.dispose();
        sunShadow.map = null;
      },
    };
  }

  beforeEach(() => {
    requests = [];
    rendererMocks.getContext = () => null;
    rendererMocks.clear.mockClear();
    rendererMocks.clearDepth.mockClear();
    rendererMocks.render.mockClear();
    rendererMocks.dispose.mockClear();
    rendererMocks.stylizedDispose.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('ImageBitmap', class {
      close = vi.fn();
    });
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation((url, load, _progress, fail) => {
      requests.push({ url, load, fail: fail! });
    });
  });

  afterEach(() => {
    renderer?.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps first-frame shadows and reuses the sun shadow map on same-view renders while updating contact shadows', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const tracker = trackShadowBuilds(renderer);
    try {
      expect(renderer['renderer'].shadowMap.enabled).toBe(true);
      expect(renderer['renderer'].shadowMap.type).toBe(THREE.PCFShadowMap);
      expect(renderer['renderer'].shadowMap.autoUpdate).toBe(false);
      expect(renderer['sunLight'].shadow.autoUpdate).toBe(false);
      expect(renderer['sunLight'].shadow.mapSize.x).toBe(1024);
      expect(renderer['sunLight'].shadow.mapSize.y).toBe(1024);

      renderer.uploadScene(makeScene());
      renderer.render(baseFrame, [makeBillboardNpc(3.5, 4.5)]);
      expect(tracker.buildCount).toBe(1);
      expect(tracker.overlayBuilds).toBe(0);
      expect(renderer['sunLight'].shadow.map).not.toBeNull();
      const firstShadowPosX = (renderer['dynShadowGeo'].getAttribute('position') as THREE.BufferAttribute).getX(0);

      // Identical render reuses shadow map.
      renderer.render(baseFrame, [makeBillboardNpc(3.5, 4.5)]);
      expect(tracker.buildCount).toBe(1);

      // Camera yaw, sub-tile motion within the same snap cell, advancing timeSec,
      // and moving billboard contact shadow all reuse the cached static sun shadow map.
      renderer.render(
        { ...baseFrame, camX: 0.4, camZ: -0.4, camYaw: 1.2, timeSec: 2.5 },
        [makeBillboardNpc(6.5, 4.5)],
      );
      expect(tracker.buildCount).toBe(1);
      expect(tracker.overlayBuilds).toBe(0);
      const updatedShadowPosX = (renderer['dynShadowGeo'].getAttribute('position') as THREE.BufferAttribute).getX(0);
      expect(updatedShadowPosX).toBeGreaterThan(firstShadowPosX);
    } finally {
      tracker.cleanup();
    }
  });

  it('rebuilds the sun shadow map when snap position, light/shadow config, geometry, assets, indoor state, or shadow target change', async () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const tracker = trackShadowBuilds(renderer);
    try {
      renderer.uploadScene(makeScene(2));
      renderer.render(baseFrame, []);
      expect(tracker.buildCount).toBe(1);

      // Crossing the integer snap boundary rebuilds once.
      renderer.render({ ...baseFrame, camX: 0.6 }, []);
      expect(tracker.buildCount).toBe(2);
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(2);

      // Changing shadow camera/light settings rebuilds.
      renderer['sunLight'].shadow.camera.left = -16;
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(3);

      renderer['sunLight'].shadow.mapSize.set(2048, 2048);
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(4);
      renderer['sunLight'].shadow.mapSize.set(1024, 1024);
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(5);

      renderer['renderer'].shadowMap.type = THREE.BasicShadowMap;
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(6);

      // Re-uploading scene geometry rebuilds.
      renderer.uploadScene(makeScene(5));
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(7);

      // Late GLTF prop asset completion rebuilds prop instances and invalidates shadows.
      for (const request of requests) {
        if (request.url.endsWith('/rock_largeA.glb')) request.load(makeModel().gltf);
        else request.fail(new Error('Missing test asset'));
      }
      await renderer.whenAssetsReady();
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(8);

      // Indoor scenes skip shadow builds; returning outdoor rebuilds on the first outdoor frame.
      renderer.uploadScene({ ...makeScene(5), isOutdoor: false });
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(8);
      renderer.uploadScene(makeScene(5));
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(9);

      // Externally cleared shadow.map forces a rebuild.
      renderer['sunLight'].shadow.map = null;
      renderer.render({ ...baseFrame, camX: 0.8 }, []);
      expect(tracker.buildCount).toBe(10);
    } finally {
      tracker.cleanup();
    }
  });

  it('rebuilds shadows when villagers spawn, move, turn, walk, or despawn, while reusing during idle breathing', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const tracker = trackShadowBuilds(renderer);
    try {
      renderer.uploadScene(makeScene());

      // Frame 1: villager spawns -> builds shadow map.
      renderer.render({ ...baseFrame, timeSec: 0 }, [makeVillagerSprite()]);
      expect(tracker.buildCount).toBe(1);

      // Advancing timeSec while villager stands idle (sub-texel breathing) reuses shadow map.
      renderer.render({ ...baseFrame, timeSec: 0.1 }, [makeVillagerSprite()]);
      renderer.render({ ...baseFrame, timeSec: 0.25 }, [makeVillagerSprite()]);
      renderer.render({ ...baseFrame, timeSec: 0.4 }, [makeVillagerSprite()]);
      expect(tracker.buildCount).toBe(1);

      // Moving villager triggers shadow rebuilds and settles back to cached once stopped.
      renderer.render({ ...baseFrame, timeSec: 0.5 }, [makeVillagerSprite({ wx: 4.8 })]);
      expect(tracker.buildCount).toBe(2);
      const afterMove = tracker.buildCount;
      // Step time forward at the new stationary position until walkBlend decays below threshold.
      let t = 0.5;
      for (let i = 0; i < 12; i++) {
        t += 0.1;
        renderer.render({ ...baseFrame, timeSec: t }, [makeVillagerSprite({ wx: 4.8 })]);
      }
      const settledCount = tracker.buildCount;
      expect(settledCount).toBeGreaterThan(afterMove);
      renderer.render({ ...baseFrame, timeSec: t + 0.1 }, [makeVillagerSprite({ wx: 4.8 })]);
      renderer.render({ ...baseFrame, timeSec: t + 0.2 }, [makeVillagerSprite({ wx: 4.8 })]);
      expect(tracker.buildCount).toBe(settledCount);

      // Turning villager rebuilds shadow map.
      renderer.render({ ...baseFrame, timeSec: t + 0.3 }, [makeVillagerSprite({ wx: 4.8, facingDir: 3 })]);
      expect(tracker.buildCount).toBe(settledCount + 1);

      // Despawning villager clears its directional shadow on the next render.
      renderer.render({ ...baseFrame, timeSec: t + 0.4 }, []);
      expect(tracker.buildCount).toBe(settledCount + 2);
      renderer.render({ ...baseFrame, timeSec: t + 0.5 }, []);
      expect(tracker.buildCount).toBe(settledCount + 2);

      // Re-spawning villager rebuilds again.
      renderer.render({ ...baseFrame, timeSec: t + 0.6 }, [makeVillagerSprite({ wx: 4.8, facingDir: 3 })]);
      expect(tracker.buildCount).toBe(settledCount + 3);
    } finally {
      tracker.cleanup();
    }
  });

  it('invalidates cached shadow state on context loss and disposal', () => {
    const canvas = document.createElement('canvas');
    renderer = new ThreeHybridRenderer(canvas);
    const tracker = trackShadowBuilds(renderer);
    try {
      renderer.uploadScene(makeScene());
      renderer.render(baseFrame, []);
      expect(tracker.buildCount).toBe(1);
      expect(renderer['shadowDirty']).toBe(false);
      expect(renderer['lastShadowKey']).not.toBe('');

      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
      expect(renderer['shadowDirty']).toBe(true);
      expect(renderer['lastShadowKey']).toBe('');

      canvas.dispatchEvent(new Event('webglcontextrestored'));
      expect(renderer['shadowDirty']).toBe(true);
      expect(renderer['lastShadowKey']).toBe('');

      renderer.dispose();
      expect(renderer['shadowDirty']).toBe(true);
      expect(renderer['lastShadowKey']).toBe('');
      expect(renderer['sunLight'].shadow.needsUpdate).toBe(false);
      expect(renderer['renderer'].shadowMap.needsUpdate).toBe(false);
    } finally {
      tracker.cleanup();
    }
  });
});

describe('ThreeHybridRenderer sky and fog color-space compositing', () => {
  let renderer: ThreeHybridRenderer;

  const baseFrame = {
    camX: 0,
    camY: 0.72,
    camZ: 0,
    camYaw: 0,
    timeSec: 0,
    weather: WEATHER_NONE,
    fadeAmount: 0,
    fadeColor: [0, 0, 0] as [number, number, number],
    hasBg0: false,
    playerGridX: 0,
    playerGridZ: 0,
    facingDir: 1,
  };

  beforeEach(() => {
    rendererMocks.getContext = () => null;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('ImageBitmap', class {
      close = vi.fn();
    });
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => {});
  });

  afterEach(() => {
    renderer?.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function expectFogMatchesProfile(expectedSrgb: [number, number, number]): void {
    const out = { r: 0, g: 0, b: 0 };
    renderer['fog'].color.getRGB(out, THREE.SRGBColorSpace);
    expect(out.r).toBeCloseTo(expectedSrgb[0], 4);
    expect(out.g).toBeCloseTo(expectedSrgb[1], 4);
    expect(out.b).toBeCloseTo(expectedSrgb[2], 4);

    // ShaderMaterial uniforms receive raw sRGB because sky/water shaders skip linearToOutputTexel.
    expect(renderer['skyUniforms'].uFogColor.value.r).toBeCloseTo(expectedSrgb[0], 4);
    expect(renderer['skyUniforms'].uFogColor.value.g).toBeCloseTo(expectedSrgb[1], 4);
    expect(renderer['skyUniforms'].uFogColor.value.b).toBeCloseTo(expectedSrgb[2], 4);
    expect(renderer['waterMat'].uniforms.uFogColor.value.r).toBeCloseTo(expectedSrgb[0], 4);
    expect(renderer['waterMat'].uniforms.uFogColor.value.g).toBeCloseTo(expectedSrgb[1], 4);
    expect(renderer['waterMat'].uniforms.uFogColor.value.b).toBeCloseTo(expectedSrgb[2], 4);
  }

  it('draws the sky dome first without depth clipping distant terrain', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));
    const skyMat = renderer['skyMesh'].material as THREE.ShaderMaterial;
    expect(renderer['skyMesh'].renderOrder).toBe(-1);
    expect(skyMat.depthTest).toBe(false);
    expect(skyMat.depthWrite).toBe(false);
    expect(skyMat.fog).toBe(false);
  });

  it('keeps fog colors in matching sRGB space across clear outdoor, fog weather, indoor, and underwater scenes', () => {
    renderer = new ThreeHybridRenderer(document.createElement('canvas'));

    // Clear outdoor
    renderer.uploadScene(makeScene());
    renderer.render(baseFrame, []);
    const clearProfile = getWeatherProfile(WEATHER_NONE, true, false, false);
    expectFogMatchesProfile(clearProfile.fogColor);
    expect(renderer['skyUniforms'].uIsOutdoor.value).toBe(1);
    const clearVeilFade = renderer['skyUniforms'].uFogVeilFade.value;

    // Dense horizontal fog lifts the sky horizon veil to match fogged far geometry.
    renderer.render({ ...baseFrame, weather: WEATHER_FOG_HORIZONTAL }, []);
    const fogProfile = getWeatherProfile(WEATHER_FOG_HORIZONTAL, true, false, false);
    expectFogMatchesProfile(fogProfile.fogColor);
    expect(renderer['skyUniforms'].uFogVeilFade.value).toBeGreaterThan(clearVeilFade);

    // Indoor uses ceiling-tinted fog without outdoor sky compositing.
    const ceilColor: [number, number, number] = [0.8, 0.72, 0.64];
    renderer.uploadScene({ ...makeScene(), isOutdoor: false, ceilColor });
    renderer.render(baseFrame, []);
    expectFogMatchesProfile([ceilColor[0] * 0.88, ceilColor[1] * 0.85, ceilColor[2] * 0.8]);
    expect(renderer['skyUniforms'].uIsOutdoor.value).toBe(0);

    // Underwater keeps deep blue-teal fog without double-gamma brightening.
    renderer.uploadScene({ ...makeScene(), isOutdoor: false, isUnderwater: true });
    renderer.render({ ...baseFrame, weather: WEATHER_UNDERWATER }, []);
    const uwProfile = getWeatherProfile(WEATHER_UNDERWATER, false, false, true);
    expectFogMatchesProfile(uwProfile.fogColor);
    expect(renderer['skyUniforms'].uIsOutdoor.value).toBe(0);
  });
});
