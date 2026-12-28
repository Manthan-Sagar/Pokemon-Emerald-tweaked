import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThreeHybridRenderer } from './ThreeHybridRenderer';
import { VERTEX_FLOATS, type BuiltVoxelScene } from './voxelSceneBuilder';

vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof THREE>();
  return {
    ...three,
    WebGLRenderer: class {
      shadowMap = {};
      setPixelRatio() {}
      setSize() {}
      dispose() {}
    },
  };
});

vi.mock('./stylizedMaterials', () => ({
  STYLED_KEYS: [],
  createStylizedMaterialSet: () => ({ particleTex: null, dispose() {} }),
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
    propPlacements: x === undefined ? [] : [{ role: 'treeOak', x, y: 0, z: 0, yaw: 0, scale: 1, height: 1, cellX: 0, cellZ: 0 }],
  };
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
      if (request.url.endsWith('/tree_oak.glb')) request.load(model);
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
  });
});
