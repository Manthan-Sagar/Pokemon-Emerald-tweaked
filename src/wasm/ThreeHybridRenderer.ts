import { FIELD_SKY } from './fieldSky';
import { FieldLighting } from './fieldLighting';
import { fieldLiftAt, type FieldRelief } from './fieldRelief';
import { floorAt, type FieldFloors } from './fieldDecks';
import { buildGallery, galleryMaterial } from './gallery';
import { FIELD_WATER_FS, FIELD_WATER_VS } from './fieldWater';
import { composeHybridSkyShader, computeSkyHorizonFog } from './hybridSkyFog';
import * as THREE from 'three';
import { createFieldPlant, FIELD_PLANTS, isFieldPlant, plantVariation } from './fieldPlants';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ATLAS_SIZE,
  SPRITE_ATLAS_H,
  SPRITE_ATLAS_W,
  type SpriteAtlasEntry,
} from './voxelAtlas';
import {
  MAX_WEATHER_PARTICLES,
  WEATHER_FLOATS_PER_PARTICLE,
  computeLightningFlash,
  fillWeatherVertices,
  getWeatherProfile,
} from './voxelWeather';
import {
  STYLED_FLOATS,
  VERTEX_FLOATS,
  type BuiltVoxelScene,
  type HybridPropRole,
  type PropPlacement,
} from './voxelSceneBuilder';
import {
  STYLED_KEYS,
  createStylizedMaterialSet,
  type StylizedMaterialSet,
} from './stylizedMaterials';
import {
  createIndoorWallMaterials,
  partitionIndoorSolidGeometry,
  type IndoorWallMaterialSet,
} from './indoorWallMaterial';
import {
  computeTreeInstanceTransform,
  createStylizedTreeLibrary,
  isStylizedTreeRole,
} from './stylizedTrees';
import {
  createStylizedRoadsideParts,
  isStylizedRoadsideRole,
} from './stylizedRoadside';
import {
  createStylizedFlowerParts,
  isStylizedFlowerRole,
} from './stylizedFlowers';
import { applyStylizedRockStyle } from './stylizedRocks';
import { StylizedVillagerLibrary } from './stylizedVillagers';
import { resolveSurfaceY } from './voxelProps';
import type { VoxelFrameParams } from './VoxelWebGLRenderer';
import { GBA_HEIGHT, GBA_WIDTH } from './types';

const MINIMAP_SIZE = 19;
const MAX_FLASH_LEVEL = 8;
const MAX_FLASH_DARKNESS = 0.92;
const SPRITE_PX_SCALE = 0.036;
const MAX_BILLBOARD_SPRITES = 32;

function computeBillboardScale(dist: number): number {
  if (dist >= 1.8) return 1;
  return Math.max(0.76, Math.min(1, 0.72 + dist * 0.16));
}

interface PropAssetSpec {
  url: string;
  targetHeight: number;
  targetWidth?: number;
  castShadow: boolean;
  receiveShadow: boolean;
  yOffset?: number;
}

const PROP_ASSET_SPECS: Readonly<Record<HybridPropRole, PropAssetSpec>> = {
  treeOak: { url: '/assets/3d/tree_oak.glb', targetHeight: 2.35, targetWidth: 1.75, castShadow: true, receiveShadow: true },
  treeDetailed: { url: '/assets/3d/tree_detailed.glb', targetHeight: 2.55, targetWidth: 1.85, castShadow: true, receiveShadow: true },
  treePine: { url: '/assets/3d/tree_pineRoundA.glb', targetHeight: 2.55, targetWidth: 1.65, castShadow: true, receiveShadow: true },
  treePalm: { url: '/assets/3d/tree_palm.glb', targetHeight: 2.85, targetWidth: 1.95, castShadow: true, receiveShadow: true },
  bush: { url: '/assets/3d/plant_bushDetailed.glb', targetHeight: 0.72, targetWidth: 0.92, castShadow: true, receiveShadow: true },
  hedge: { url: '/assets/3d/hedge.glb', targetHeight: 0.90, targetWidth: 1.0, castShadow: true, receiveShadow: true },
  grass: { url: '/assets/3d/grass_large.glb', targetHeight: 0.38, targetWidth: 0.88, castShadow: false, receiveShadow: true },
  flowerRed: { url: '/assets/3d/flower_redA.glb', targetHeight: 0.34, targetWidth: 0.56, castShadow: false, receiveShadow: true },
  flowerYellow: { url: '/assets/3d/flower_yellowA.glb', targetHeight: 0.34, targetWidth: 0.56, castShadow: false, receiveShadow: true },
  rock: { url: '/assets/3d/rock_largeA.glb', targetHeight: 0.68, targetWidth: 0.88, castShadow: true, receiveShadow: true },
  cactus: { url: '/assets/3d/cactus_tall.glb', targetHeight: 1.18, targetWidth: 0.76, castShadow: true, receiveShadow: true },
  sign: { url: '/assets/3d/sign.glb', targetHeight: 0.94, targetWidth: 0.76, castShadow: true, receiveShadow: true },
  fence: { url: '/assets/3d/fence.glb', targetHeight: 0.78, targetWidth: 1.02, castShadow: true, receiveShadow: true },
  lantern: { url: '/assets/3d/lantern.glb', targetHeight: 1.48, targetWidth: 0.48, castShadow: true, receiveShadow: false },
  bookshelf: { url: '/assets/3d/bookcaseOpen.glb', targetHeight: 1.20, targetWidth: 0.94, castShadow: true, receiveShadow: true },
  pc: { url: '/assets/3d/desk.glb', targetHeight: 0.62, targetWidth: 0.94, castShadow: true, receiveShadow: true },
  tv: { url: '/assets/3d/televisionVintage.glb', targetHeight: 0.84, targetWidth: 0.84, castShadow: true, receiveShadow: true },
  counter: { url: '/assets/3d/kitchenCabinet.glb', targetHeight: 0.36, targetWidth: 1.02, castShadow: true, receiveShadow: true },
  vase: { url: '/assets/3d/pot_large.glb', targetHeight: 0.60, targetWidth: 0.56, castShadow: true, receiveShadow: true },
  trashCan: { url: '/assets/3d/trashcan.glb', targetHeight: 0.56, targetWidth: 0.52, castShadow: true, receiveShadow: true },
  crate: { url: '/assets/3d/cardboardBoxClosed.glb', targetHeight: 0.62, targetWidth: 0.86, castShadow: true, receiveShadow: true },
  pottedPlant: { url: '/assets/3d/pottedPlant.glb', targetHeight: 0.94, targetWidth: 0.68, castShadow: true, receiveShadow: true },
};

interface PropPartTemplate {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  partKind?: 'trunk' | 'canopy';
}

interface PropAssetTemplate {
  spec: PropAssetSpec;
  parts: PropPartTemplate[];
}

interface SceneMeta {
  relief?: FieldRelief;
  floors?: FieldFloors;
  width: number;
  height: number;
  minimap: Uint8Array;
  ceilColor: [number, number, number];
  isOutdoor: boolean;
  isCave: boolean;
  isUnderwater: boolean;
}

const SKY_DOME_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const OVERLAY_VIGNETTE_FS = /* glsl */ `
uniform float uFlashDarkness;
uniform float uFadeAmount;
uniform vec3 uFadeColor;
varying vec2 vUv;
void main() {
  vec4 outCol = vec4(0.0);
  if (uFlashDarkness > 0.005) {
    vec2 p = (vUv - 0.5) * vec2(1.5, 1.0);
    float r = length(p);
    float radius = mix(0.62, 0.16, uFlashDarkness);
    float dark = smoothstep(radius, radius + 0.24, r) * uFlashDarkness;
    outCol = vec4(0.0, 0.0, 0.0, dark);
  }
  if (uFadeAmount > 0.002) {
    outCol.rgb = mix(outCol.rgb, uFadeColor, uFadeAmount);
    outCol.a = max(outCol.a, uFadeAmount);
  }
  if (outCol.a < 0.004) discard;
  gl_FragColor = outCol;
}
`;

const OVERLAY_PASSTHROUGH_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

function buildBufferGeometryFromInterleaved(
  interleaved: Float32Array,
  vertCount: number,
  clampAo = true,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const col = new Float32Array(vertCount * 3);
  const aoAttr = new Float32Array(vertCount);
  const waterAttr = clampAo ? null : new Float32Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    const o = i * VERTEX_FLOATS;
    pos[i * 3] = interleaved[o];
    pos[i * 3 + 1] = interleaved[o + 1];
    pos[i * 3 + 2] = interleaved[o + 2];
    norm[i * 3] = interleaved[o + 3];
    norm[i * 3 + 1] = interleaved[o + 4];
    norm[i * 3 + 2] = interleaved[o + 5];
    uv[i * 2] = interleaved[o + 6];
    uv[i * 2 + 1] = interleaved[o + 7];
    const ao = interleaved[o + 8];
    aoAttr[i] = ao;
    if (waterAttr) waterAttr[i] = interleaved[o + 9];
    const shade = clampAo ? Math.max(0.45, Math.min(1.06, ao)) : ao;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aAo', new THREE.BufferAttribute(aoAttr, 1));
  if (waterAttr) geo.setAttribute('aWaterTag', new THREE.BufferAttribute(waterAttr, 1));
  geo.computeBoundingSphere();
  return geo;
}

function buildStyledBufferGeometry(interleaved: Float32Array, vertCount: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const col = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    const o = i * STYLED_FLOATS;
    pos[i * 3] = interleaved[o];
    pos[i * 3 + 1] = interleaved[o + 1];
    pos[i * 3 + 2] = interleaved[o + 2];
    norm[i * 3] = interleaved[o + 3];
    norm[i * 3 + 1] = interleaved[o + 4];
    norm[i * 3 + 2] = interleaved[o + 5];
    uv[i * 2] = interleaved[o + 6];
    uv[i * 2 + 1] = interleaved[o + 7];
    col[i * 3] = interleaved[o + 8];
    col[i * 3 + 1] = interleaved[o + 9];
    col[i * 3 + 2] = interleaved[o + 10];
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

function makeShadowBlobTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(12, 20, 26, 0.55)');
    g.addColorStop(0.55, 'rgba(12, 20, 26, 0.25)');
    g.addColorStop(1, 'rgba(12, 20, 26, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizeLoadedModel(
  root: THREE.Object3D,
  spec: PropAssetSpec,
  role: HybridPropRole,
  shadowTex?: THREE.Texture,
): PropPartTemplate[] {
  if (isStylizedRoadsideRole(role)) return createStylizedRoadsideParts(role);
  if (isStylizedFlowerRole(role)) return createStylizedFlowerParts(role, shadowTex);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const safeH = Math.max(0.001, size.y);
  const safeW = Math.max(0.001, Math.max(size.x, size.z));
  const scaleY = spec.targetHeight / safeH;
  // Counters stretch horizontally to join seamlessly across reception bays while keeping waist height clear for NPCs.
  const scaleXZ = role === 'counter' && spec.targetWidth ? spec.targetWidth / Math.max(0.001, size.x) : 0;
  const scale = spec.targetWidth ? Math.min(spec.targetWidth / safeW, scaleY) : scaleY;
  const yOffset = spec.yOffset ?? 0;

  // Counter bays can join along either axis, including two-deep office desks.
  const scaleZ = role === 'counter' ? 1 / Math.max(0.001, size.z) : scale;
  const bakeMat = new THREE.Matrix4()
    .makeTranslation(0, yOffset, 0)
    .multiply(new THREE.Matrix4().makeScale(scaleXZ || scale, scaleY, scaleZ))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

  const parts: PropPartTemplate[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geo = obj.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(bakeMat, obj.matrixWorld));
    geo.computeBoundingSphere();

    const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    let mat: THREE.Material;
    if (srcMat instanceof THREE.MeshStandardMaterial) {
      const m = srcMat.clone();
      m.roughness = 0.88;
      m.metalness = 0.04;
      m.envMapIntensity = 0.35;
      if (role === 'rock') {
        applyStylizedRockStyle(geo, m, spec.targetHeight, spec.targetWidth);
      } else if (role === 'counter') {
        // Warm bright ORAS Poké Center ivory/coral-trimmed counter styling instead of dark taupe cabinet.
        m.color.lerp(new THREE.Color(0.95, 0.92, 0.88), 0.55);
      }
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.magFilter = THREE.LinearFilter;
        m.map.minFilter = THREE.LinearMipmapLinearFilter;
      }
      mat = m;
    } else if (srcMat) {
      mat = srcMat.clone();
    } else {
      mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.04 });
    }
    parts.push({ geometry: geo, material: mat });
  });
  return parts;
}

function releaseLoadedScenes(scenes: readonly THREE.Object3D[], textures: Set<THREE.Texture>): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  for (const scene of scenes) {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
      }
    });
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
    material.dispose();
  }
}

function disposePropTextures(textures: ReadonlySet<THREE.Texture>, disposeTextures = true): void {
  const bitmaps = new Set<ImageBitmap>();
  for (const texture of textures) {
    const image = texture.image;
    // ImageBitmapLoader can share cached images with other renderers.
    if (!THREE.Cache.enabled && typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
      bitmaps.add(image);
    }
    if (disposeTextures) texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
}

function makePixelDataTexture(width: number, height: number): {
  tex: THREE.DataTexture;
  bytes: Uint8Array;
} {
  const bytes = new Uint8Array(width * height * 4);
  const tex = new THREE.DataTexture(bytes, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { tex, bytes };
}

function makeTopDownFlippedPlane(w: number, h: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, 1 - uv.getY(i));
  }
  uv.needsUpdate = true;
  return geo;
}

export interface ThreeHybridRendererOptions {
  onAssetsUpdated?: () => void;
}

export class ThreeHybridRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly overlayScene = new THREE.Scene();
  private readonly overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);

  private readonly worldGroup = new THREE.Group();
  private readonly propGroup = new THREE.Group();
  private readonly spriteGroup = new THREE.Group();
  private readonly villagerGroup = new THREE.Group();
  private readonly villagerLibrary: StylizedVillagerLibrary;
  private readonly villagerSeenKeys = new Set<string>();
  private readonly villagerDynamicCounts = new Map<string, number>();
  private lastVillagerTimeSec: number | null = null;

  private readonly skyUniforms: {
    uSkyTop: { value: THREE.Color };
    uSkyMid: { value: THREE.Color };
    uSkyBot: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogVeilFull: { value: number };
    uFogVeilFade: { value: number };
    uFogVeilStrength: { value: number };
    uTime: { value: number };
    uIsOutdoor: { value: number };
  };
  private readonly skyMesh: THREE.Mesh;

  private readonly hemiLight = new THREE.HemisphereLight(0xdbefff, 0x7a8a68, 1.05);
  private readonly sunLight = new THREE.DirectionalLight(0xfff1d0, 1.35);
  private readonly caveLight = new THREE.PointLight(0xffd699, 0, 9.0, 1.6);
  private readonly fog = new THREE.Fog(0x94bfd8, 16, 40);

  private readonly atlasTex: THREE.DataTexture;
  private readonly atlasBytes: Uint8Array;
  private readonly cutoutTex: THREE.DataTexture;
  private readonly cutoutBytes: Uint8Array;
  private readonly spriteTex: THREE.DataTexture;
  private readonly spriteBytes: Uint8Array;
  private readonly bg0Tex: THREE.DataTexture;
  private readonly bg0Bytes: Uint8Array;
  private readonly minimapTex: THREE.DataTexture;
  private readonly minimapBytes: Uint8Array;
  private readonly shadowBlobTex: THREE.CanvasTexture;

  private readonly solidMat: THREE.MeshStandardMaterial;
  private readonly indoorWallMats: IndoorWallMaterialSet;
  private readonly galleryMaterial = galleryMaterial();
  private hasGallery = false;
  private readonly cutoutMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly spriteMat: THREE.MeshBasicMaterial;
  private readonly stylizedMats: StylizedMaterialSet;
  private readonly fieldLighting: FieldLighting;
  private readonly bg0Mesh: THREE.Mesh;
  private readonly minimapMesh: THREE.Mesh;
  private readonly vignetteMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  private readonly weatherScratch = new Float32Array(MAX_WEATHER_PARTICLES * WEATHER_FLOATS_PER_PARTICLE);
  private readonly weatherPos = new Float32Array(MAX_WEATHER_PARTICLES * 6 * 3);
  private readonly weatherGeo = new THREE.BufferGeometry();
  private readonly weatherMat: THREE.MeshBasicMaterial;
  private readonly weatherMesh: THREE.Mesh;

  private readonly billboardGeo = new THREE.BufferGeometry();
  private readonly billboardPos = new Float32Array(MAX_BILLBOARD_SPRITES * 6 * 3);
  private readonly billboardUv = new Float32Array(MAX_BILLBOARD_SPRITES * 6 * 2);
  private readonly billboardMesh: THREE.Mesh;
  private readonly dynShadowGeo = new THREE.BufferGeometry();
  private readonly dynShadowPos = new Float32Array(MAX_BILLBOARD_SPRITES * 6 * 3);
  private readonly dynShadowUv = new Float32Array(MAX_BILLBOARD_SPRITES * 6 * 2);
  private readonly dynShadowMesh: THREE.Mesh;

  private readonly assetTemplates = new Map<HybridPropRole, PropAssetTemplate>();
  private readonly propTextures = new Set<THREE.Texture>();
  private readonly loadedRoles = new Set<HybridPropRole>();
  private readonly instDummy = new THREE.Object3D();

  private propPlacements: readonly PropPlacement[] = [];
  private sceneMeta: SceneMeta | null = null;

  private contextLost = false;
  private contextNeedsRebuild = false;
  private disposed = false;
  private assetLoadStarted = false;
  private assetsReadyPromise: Promise<void> = Promise.resolve();
  private readonly onAssetsUpdated?: () => void;
  private shadowDirty = true;
  private lastShadowKey = '';

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.invalidateShadowMap();
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.contextNeedsRebuild = true;
    this.invalidateShadowMap();
  };

  constructor(
    canvas: HTMLCanvasElement,
    width = GBA_WIDTH * 2,
    height = GBA_HEIGHT * 2,
    options: ThreeHybridRendererOptions = {},
  ) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    this.onAssetsUpdated = options.onAssetsUpdated;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = false;
    this.renderer.autoClear = false;

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    // Horizontal FOV ~67° at 3:2 GBA aspect matches VoxelWebGLRenderer tanHalfFovX=0.66
    const aspect = width / height;
    // Frame an adjacent actor from head to ground at the standard 3:2 aspect.
    const vFovDeg = (2 * Math.atan(0.88 / aspect) * 180) / Math.PI;
    this.camera = new THREE.PerspectiveCamera(vFovDeg, aspect, 0.12, 48.0);
    this.camera.rotation.order = 'YXZ';

    this.scene.fog = this.fog;

    // Sky dome centered on player camera, drawn first so far terrain never clips against the sphere.
    this.skyUniforms = {
      uSkyTop: { value: new THREE.Color(0.16, 0.42, 0.78) },
      uSkyMid: { value: new THREE.Color(0.32, 0.60, 0.86) },
      uSkyBot: { value: new THREE.Color(0.58, 0.75, 0.86) },
      uFogColor: { value: new THREE.Color(0.58, 0.75, 0.86) },
      uFogVeilFull: { value: 0.024 },
      uFogVeilFade: { value: 0.098 },
      uFogVeilStrength: { value: 1 },
      uTime: { value: 0 },
      uIsOutdoor: { value: 1 },
    };
    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(40, 20, 14),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_DOME_VS,
        fragmentShader: composeHybridSkyShader(FIELD_SKY),
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
    );
    this.skyMesh.renderOrder = -1;
    this.scene.add(this.skyMesh);

    // Lighting rig with snapping directional shadow frustum
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 42;
    this.sunLight.shadow.camera.left = -15;
    this.sunLight.shadow.camera.right = 15;
    this.sunLight.shadow.camera.top = 15;
    this.sunLight.shadow.camera.bottom = -15;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.autoUpdate = false;
    this.sunLight.shadow.needsUpdate = false;
    this.scene.add(this.hemiLight);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.caveLight);

    // Pixel-crisp DataTextures for Emerald's live ROM assets
    const atlas = makePixelDataTexture(ATLAS_SIZE, ATLAS_SIZE);
    this.atlasTex = atlas.tex;
    this.atlasBytes = atlas.bytes;
    const cutout = makePixelDataTexture(ATLAS_SIZE, ATLAS_SIZE);
    this.cutoutTex = cutout.tex;
    this.cutoutBytes = cutout.bytes;
    const sprite = makePixelDataTexture(SPRITE_ATLAS_W, SPRITE_ATLAS_H);
    this.spriteTex = sprite.tex;
    this.spriteBytes = sprite.bytes;
    const bg0 = makePixelDataTexture(GBA_WIDTH, GBA_HEIGHT);
    this.bg0Tex = bg0.tex;
    this.bg0Bytes = bg0.bytes;
    const minimap = makePixelDataTexture(MINIMAP_SIZE, MINIMAP_SIZE);
    this.minimapTex = minimap.tex;
    this.minimapBytes = minimap.bytes;
    this.shadowBlobTex = makeShadowBlobTexture();

    this.solidMat = new THREE.MeshStandardMaterial({
      map: this.atlasTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    this.indoorWallMats = createIndoorWallMaterials(this.atlasTex);
    this.cutoutMat = new THREE.MeshStandardMaterial({
      map: this.cutoutTex,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: this.atlasTex },
        uSkyHorizon: { value: new THREE.Color(0.58, 0.75, 0.86) },
        uSkyZenith: { value: new THREE.Color(0.16, 0.42, 0.78) },
        uFogColor: { value: new THREE.Color(0.58, 0.75, 0.86) },
        uFogStart: { value: 16 },
        uFogEnd: { value: 40 },
        uTime: { value: 0 },
      },
      vertexShader: FIELD_WATER_VS,
      fragmentShader: FIELD_WATER_FS,
      // There is no underwater geometry backing surface maps. The water
      // must occlude the far bank, especially when looking up a waterfall.
      transparent: false,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowBlobTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    this.spriteMat = new THREE.MeshBasicMaterial({
      map: this.spriteTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.stylizedMats = createStylizedMaterialSet(192);
    this.fieldLighting = new FieldLighting(this.stylizedMats.materials);

    this.scene.add(this.worldGroup);
    this.scene.add(this.propGroup);
    this.scene.add(this.spriteGroup);
    this.scene.add(this.villagerGroup);
    this.villagerLibrary = new StylizedVillagerLibrary(this.villagerGroup, this.shadowBlobTex);

    // Dynamic NPC billboards + grounded shadow ovals
    this.billboardGeo.setAttribute('position', new THREE.BufferAttribute(this.billboardPos, 3));
    this.billboardGeo.setAttribute('uv', new THREE.BufferAttribute(this.billboardUv, 2));
    this.billboardGeo.setDrawRange(0, 0);
    this.billboardMesh = new THREE.Mesh(this.billboardGeo, this.spriteMat);
    this.billboardMesh.frustumCulled = false;
    this.spriteGroup.add(this.billboardMesh);

    this.dynShadowGeo.setAttribute('position', new THREE.BufferAttribute(this.dynShadowPos, 3));
    this.dynShadowGeo.setAttribute('uv', new THREE.BufferAttribute(this.dynShadowUv, 2));
    this.dynShadowGeo.setDrawRange(0, 0);
    this.dynShadowMesh = new THREE.Mesh(this.dynShadowGeo, this.shadowMat);
    this.dynShadowMesh.frustumCulled = false;
    this.spriteGroup.add(this.dynShadowMesh);

    // Dynamic weather particle buffer (soft circular texture prevents square motes)
    this.weatherGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPos, 3));
    const weatherUv = new Float32Array(MAX_WEATHER_PARTICLES * 6 * 2);
    for (let i = 0; i < MAX_WEATHER_PARTICLES; i++) {
      const b = i * 12;
      weatherUv[b] = 0; weatherUv[b + 1] = 1;
      weatherUv[b + 2] = 1; weatherUv[b + 3] = 1;
      weatherUv[b + 4] = 1; weatherUv[b + 5] = 0;
      weatherUv[b + 6] = 0; weatherUv[b + 7] = 1;
      weatherUv[b + 8] = 1; weatherUv[b + 9] = 0;
      weatherUv[b + 10] = 0; weatherUv[b + 11] = 0;
    }
    this.weatherGeo.setAttribute('uv', new THREE.BufferAttribute(weatherUv, 2));
    this.weatherGeo.setDrawRange(0, 0);
    this.weatherMat = new THREE.MeshBasicMaterial({
      map: this.stylizedMats.particleTex,
      color: 0xd0e8ff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.weatherMesh = new THREE.Mesh(this.weatherGeo, this.weatherMat);
    this.weatherMesh.frustumCulled = false;
    this.scene.add(this.weatherMesh);

    // Orthographic overlay scene: Flash vignette/fade -> BG0 UI -> corner minimap
    const vignetteMat = new THREE.ShaderMaterial({
      uniforms: {
        uFlashDarkness: { value: 0 },
        uFadeAmount: { value: 0 },
        uFadeColor: { value: new THREE.Color(0, 0, 0) },
      },
      vertexShader: OVERLAY_PASSTHROUGH_VS,
      fragmentShader: OVERLAY_VIGNETTE_FS,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.vignetteMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), vignetteMat);
    this.vignetteMesh.position.z = -3;
    this.overlayScene.add(this.vignetteMesh);

    this.bg0Mesh = new THREE.Mesh(
      makeTopDownFlippedPlane(2, 2),
      new THREE.MeshBasicMaterial({
        map: this.bg0Tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.bg0Mesh.position.z = -2;
    this.bg0Mesh.visible = false;
    this.overlayScene.add(this.bg0Mesh);

    const mmW = 0.25;
    const mmH = mmW * aspect;
    this.minimapMesh = new THREE.Mesh(
      makeTopDownFlippedPlane(mmW, mmH),
      new THREE.MeshBasicMaterial({
        map: this.minimapTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.minimapMesh.position.set(1 - mmW * 0.5 - 0.03, 1 - mmH * 0.5 - 0.04, -1);
    this.overlayScene.add(this.minimapMesh);

    this.registerStylizedTrees();
    for (const role of FIELD_PLANTS) {
      this.assetTemplates.set(role, { spec: PROP_ASSET_SPECS[role], parts: [createFieldPlant(role)] });
      this.loadedRoles.add(role);
    }
    this.loadPropAssets();
  }

  private registerStylizedTrees(): void {
    const library = createStylizedTreeLibrary();
    for (const tex of library.textures) this.propTextures.add(tex);
    for (const [role, tpl] of Object.entries(library.templates) as Array<
      [keyof typeof library.templates, (typeof library.templates)[keyof typeof library.templates]]
    >) {
      this.assetTemplates.set(role, {
        spec: PROP_ASSET_SPECS[role],
        parts: tpl.parts.map((part) => ({
          geometry: part.geometry,
          material: part.material,
          partKind: part.partKind,
        })),
      });
      this.loadedRoles.add(role);
    }
  }

  private loadPropAssets(): void {
    if (this.assetLoadStarted || this.disposed) return;
    this.assetLoadStarted = true;
    const loader = new GLTFLoader();
    const entries = (Object.entries(PROP_ASSET_SPECS) as Array<[HybridPropRole, PropAssetSpec]>).filter(
      ([role]) => !this.loadedRoles.has(role),
    );
    let pending = entries.length;
    if (pending === 0) {
      this.assetsReadyPromise = Promise.resolve();
      return;
    }
    let loadedAny = false;
    let resolveReady: (() => void) | null = null;
    this.assetsReadyPromise = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });

    const finishOne = (): void => {
      pending--;
      if (pending === 0) {
        resolveReady?.();
        if (loadedAny && !this.disposed) {
          this.rebuildPropInstances(this.propPlacements);
          this.onAssetsUpdated?.();
        }
      }
    };

    for (const [role, spec] of entries) {
      loader.load(
        spec.url,
        (gltf) => {
          const scenes = [...new Set([gltf.scene, ...gltf.scenes])];
          const parts = this.disposed ? [] : normalizeLoadedModel(gltf.scene, spec, role, this.shadowBlobTex);
          if (parts.length > 0) {
            releaseLoadedScenes(scenes, this.propTextures);
            this.assetTemplates.set(role, { spec, parts });
            this.loadedRoles.add(role);
            loadedAny = true;
          } else {
            const textures = new Set<THREE.Texture>();
            releaseLoadedScenes(scenes, textures);
            disposePropTextures(textures);
          }
          finishOne();
        },
        undefined,
        () => {
          // Keep procedural voxel fallback silently for any missing GLB.
          finishOne();
        },
      );
    }
  }

  whenAssetsReady(): Promise<void> {
    return this.assetsReadyPromise;
  }

  getLoadedPropRoles(): ReadonlySet<HybridPropRole> {
    return this.loadedRoles;
  }

  getLoadedAssetCount(): number {
    return this.loadedRoles.size;
  }

  usesStylizedMaterials(): boolean {
    return true;
  }

  isContextLost(): boolean {
    const gl = typeof this.renderer.getContext === 'function' ? this.renderer.getContext() : null;
    return this.contextLost || Boolean(gl && typeof gl.isContextLost === 'function' && gl.isContextLost());
  }

  private isContextInvalidated(): boolean {
    return this.contextNeedsRebuild || this.isContextLost();
  }

  needsRebuild(): boolean {
    return this.contextNeedsRebuild;
  }

  uploadAtlas(composite: Uint32Array, cutout: Uint32Array): void {
    if (this.disposed) return;
    this.atlasBytes.set(new Uint8Array(composite.buffer, composite.byteOffset, composite.byteLength));
    this.atlasTex.needsUpdate = true;
    this.cutoutBytes.set(new Uint8Array(cutout.buffer, cutout.byteOffset, cutout.byteLength));
    this.cutoutTex.needsUpdate = true;
  }

  private clearGroupMeshes(
    group: THREE.Group,
    disposeGpuResources = !this.isContextInvalidated(),
  ): void {
    for (const child of [...group.children]) {
      group.remove(child);
      if (!disposeGpuResources) continue;
      if (child instanceof THREE.InstancedMesh) {
        // Each prop instance owns its buffers and shares its template geometry and material.
        child.dispose();
      } else if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  }

  private invalidateShadowMap(): void {
    this.shadowDirty = true;
    this.lastShadowKey = '';
  }

  private computeShadowKey(): string {
    const light = this.sunLight;
    const shadow = light.shadow;
    const sc = shadow.camera;
    const targetX = light.target.position.x;
    const targetZ = light.target.position.z;
    let key =
      `${this.renderer.shadowMap.type}|` +
      `${light.position.x},${light.position.y},${light.position.z}|` +
      `${targetX},${light.target.position.y},${targetZ}|` +
      `${sc.left},${sc.right},${sc.top},${sc.bottom},${sc.near},${sc.far},${sc.zoom}|` +
      `${shadow.mapSize.x},${shadow.mapSize.y},${shadow.bias},${shadow.normalBias}`;

    // Track active villager shadow casters near the sun frustum so moving, spawning,
    // turning, or walking villagers refresh directional shadows while idle sub-texel
    // breathing reuses the cached shadow map.
    const cullDist =
      Math.max(Math.abs(sc.left), Math.abs(sc.right), Math.abs(sc.top), Math.abs(sc.bottom)) * 2 + 4;
    const villagers = this.villagerLibrary.getActiveInstances();
    for (let i = 0; i < villagers.length; i++) {
      const inst = villagers[i];
      if (!inst.root.visible) continue;
      if (Math.abs(inst.wx - targetX) > cullDist || Math.abs(inst.wz - targetZ) > cullDist) continue;
      const wxQ = Math.round(inst.wx * 64);
      const wyQ = Math.round(inst.root.position.y * 64);
      const wzQ = Math.round(inst.wz * 64);
      const yawQ = Math.round(inst.yaw * 64);
      const walking = inst.walkBlend > 0.02;
      const walkQ = walking ? 1 + Math.round(inst.walkBlend * 16) : 0;
      const phaseQ = walking ? Math.round(inst.walkPhase * 8) : 0;
      key += `;${inst.key}:${inst.graphicsId}:${wxQ},${wyQ},${wzQ},${yawQ},${walkQ},${phaseQ}`;
    }
    return key;
  }

  private rebuildPropInstances(placements: readonly PropPlacement[]): void {
    this.invalidateShadowMap();
    this.clearGroupMeshes(this.propGroup);
    if (placements.length === 0 || this.loadedRoles.size === 0) return;

    // A single bounding sphere for an entire forest submits every tree to
    // both the camera and shadow pass. Keep local stands independently cullable.
    const batches = new Map<string, PropPlacement[]>();
    for (const p of placements) {
      if (!this.assetTemplates.has(p.role)) continue;
      const key = isStylizedTreeRole(p.role) || isFieldPlant(p.role) || p.role === 'rock'
        ? `${p.role}:${Math.floor(p.x / 12)}:${Math.floor(p.z / 12)}` : p.role;
      let list = batches.get(key);
      if (!list) {
        list = [];
        batches.set(key, list);
      }
      list.push(p);
    }

    for (const list of batches.values()) {
      const role = list[0].role;
      const tpl = this.assetTemplates.get(role)!;
      const isTree = isStylizedTreeRole(role);
      for (const part of tpl.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = tpl.spec.castShadow;
        inst.receiveShadow = tpl.spec.receiveShadow;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          this.instDummy.position.set(p.x, p.y, p.z);
          if (isTree) {
            const xf = computeTreeInstanceTransform(p);
            this.instDummy.rotation.set(xf.tiltX, xf.yaw, xf.tiltZ, 'YXZ');
            this.instDummy.scale.set(xf.scaleX, xf.scaleY, xf.scaleZ);
            if (part.partKind === 'canopy') {
              inst.setColorAt(i, xf.canopyTint);
            }
          } else if (isFieldPlant(role)) {
            const plant = plantVariation(p);
            this.instDummy.rotation.set(0, plant.yaw, 0);
            this.instDummy.scale.set(plant.width * p.scale, plant.height * p.scale, plant.width * p.scale);
            inst.setColorAt(i, plant.tint);
          } else if (role === 'rock') {
            // Vary the exposed height and silhouette without shifting the
            // collision footprint. Bury the tilted base below the waterline.
            const a = Math.sin(p.cellX * 12.81 + p.cellZ * 7.43);
            const b = Math.cos(p.cellX * 5.8 - p.cellZ * 13.79);
            this.instDummy.position.y -= p.height < 0.7 ? 0.115 : 0.076;
            this.instDummy.rotation.set(0.13 * b,p.yaw,0.11 * a,'YXZ');
            this.instDummy.scale.set(p.scale * (1.01 + 0.14 * a),
              p.height / tpl.spec.targetHeight * (0.93 + 0.26 * b), p.scale * (0.99 - 0.12 * a));
            inst.setColorAt(i,new THREE.Color(1 + a*0.11, 1 + b*0.04, 0.92 - a*0.09));
          } else {
            this.instDummy.rotation.set(0, p.yaw, 0);
            this.instDummy.scale.setScalar(p.scale);
          }
          this.instDummy.updateMatrix();
          inst.setMatrixAt(i, this.instDummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        this.propGroup.add(inst);
      }
    }
  }

  uploadScene(scene: BuiltVoxelScene): void {
    // Scene and texture uploads update CPU-side data even while WebGL is unavailable.
    if (this.disposed) return;
    this.invalidateShadowMap();
    this.clearGroupMeshes(this.worldGroup);
    this.hasGallery = false;

    const indoors = !scene.isOutdoor && !scene.isCave && !scene.isUnderwater;
    if (indoors) {
      const gallery = buildGallery(scene, this.galleryMaterial);
      if (gallery) {
        this.worldGroup.add(gallery);
        this.hasGallery = true;
      }
    }
    if (scene.solidCount > 0) {
      if (indoors) {
        const partitioned = partitionIndoorSolidGeometry(scene.solid, scene.solidCount, {
          width: scene.width,
          height: scene.height,
          minimap: scene.minimap,
          isOutdoor: scene.isOutdoor,
          isCave: scene.isCave,
          isUnderwater: scene.isUnderwater,
        });
        this.indoorWallMats.setWallBounds(
          partitioned.wallHeight,
          partitioned.sidingMinY,
          partitioned.sidingMaxY,
        );
        if (partitioned.solidCount > 0) {
          const solidMesh = new THREE.Mesh(
            buildBufferGeometryFromInterleaved(partitioned.solid, partitioned.solidCount, true),
            this.solidMat,
          );
          solidMesh.castShadow = true;
          solidMesh.receiveShadow = true;
          this.worldGroup.add(solidMesh);
        }
        if (partitioned.sidingCount > 0) {
          const sidingMesh = new THREE.Mesh(
            buildBufferGeometryFromInterleaved(partitioned.sidingWalls, partitioned.sidingCount, true),
            this.indoorWallMats.sidingMat,
          );
          sidingMesh.castShadow = true;
          sidingMesh.receiveShadow = true;
          this.worldGroup.add(sidingMesh);
        }
        if (partitioned.atlasCount > 0) {
          const atlasWallMesh = new THREE.Mesh(
            buildBufferGeometryFromInterleaved(partitioned.atlasWalls, partitioned.atlasCount, true),
            this.indoorWallMats.atlasWallMat,
          );
          atlasWallMesh.castShadow = true;
          atlasWallMesh.receiveShadow = true;
          this.worldGroup.add(atlasWallMesh);
        }
      } else {
        const solidMesh = new THREE.Mesh(
          buildBufferGeometryFromInterleaved(scene.solid, scene.solidCount, true),
          this.solidMat,
        );
        solidMesh.castShadow = true;
        solidMesh.receiveShadow = true;
        this.worldGroup.add(solidMesh);
      }
    }
    if (scene.cutoutCount > 0) {
      const cutoutMesh = new THREE.Mesh(
        buildBufferGeometryFromInterleaved(scene.cutout, scene.cutoutCount, true),
        this.cutoutMat,
      );
      cutoutMesh.castShadow = false;
      cutoutMesh.receiveShadow = true;
      this.worldGroup.add(cutoutMesh);
    }
    if (scene.waterCount > 0) {
      const waterMesh = new THREE.Mesh(
        buildBufferGeometryFromInterleaved(scene.water, scene.waterCount, false),
        this.waterMat,
      );
      waterMesh.receiveShadow = true;
      this.worldGroup.add(waterMesh);
    }
    if (scene.shadowsCount > 0) {
      const staticShadowMesh = new THREE.Mesh(
        buildBufferGeometryFromInterleaved(scene.shadows, scene.shadowsCount, true),
        this.shadowMat,
      );
      this.worldGroup.add(staticShadowMesh);
    }
    if (scene.stylized) {
      this.fieldLighting.update(scene);
      for (const key of STYLED_KEYS) {
        const count = scene.stylized.counts[key];
        if (count <= 0) continue;
        const mesh = new THREE.Mesh(
          buildStyledBufferGeometry(scene.stylized.buffers[key], count),
          this.stylizedMats.materials[key],
        );
        mesh.receiveShadow = true;
        mesh.castShadow = key === 'cliff' || key === 'roof' || key === 'wall';
        this.worldGroup.add(mesh);
      }
    }

    this.propPlacements = scene.propPlacements ?? [];
    this.rebuildPropInstances(this.propPlacements);
    this.villagerLibrary.clearInstances();
    this.lastVillagerTimeSec = null;

    this.sceneMeta = {
      relief: scene.relief,
      floors: scene.floors,
      width: scene.width,
      height: scene.height,
      minimap: scene.minimap,
      ceilColor: scene.ceilColor,
      isOutdoor: scene.isOutdoor,
      isCave: scene.isCave,
      isUnderwater: scene.isUnderwater,
    };
  }

  uploadSprites(pixels: Uint32Array): void {
    if (this.disposed) return;
    this.spriteBytes.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
    this.spriteTex.needsUpdate = true;
  }

  uploadBg0(pixels: Uint32Array): void {
    if (this.disposed) return;
    this.bg0Bytes.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
    this.bg0Tex.needsUpdate = true;
  }

  private updateMinimap(playerX: number, playerZ: number, facingDir: number): void {
    if (!this.sceneMeta) return;
    const { width, height, minimap } = this.sceneMeta;
    const half = MINIMAP_SIZE >> 1;
    const out = this.minimapBytes;

    for (let dy = -half; dy <= half; dy++) {
      for (let dx = -half; dx <= half; dx++) {
        const mx = playerX + dx;
        const mz = playerZ + dy;
        const idx = ((dy + half) * MINIMAP_SIZE + (dx + half)) * 4;
        const isBorder = dx === -half || dx === half || dy === -half || dy === half;
        if (isBorder) { out[idx] = 28; out[idx + 1] = 42; out[idx + 2] = 56; out[idx + 3] = 230; continue; }
        if (mx < 0 || mz < 0 || mx >= width || mz >= height) {
          out[idx] = 24; out[idx + 1] = 36; out[idx + 2] = 46; out[idx + 3] = 135;
          continue;
        }
        const k = minimap[mz * width + mx];
        if (k === 2) { out[idx] = 48; out[idx + 1] = 148; out[idx + 2] = 228; out[idx + 3] = 225; }
        else if (k === 3) { out[idx] = 38; out[idx + 1] = 108; out[idx + 2] = 52; out[idx + 3] = 235; }
        else if (k === 4) { out[idx] = 196; out[idx + 1] = 88; out[idx + 2] = 74; out[idx + 3] = 240; }
        else if (k === 5) { out[idx] = 250; out[idx + 1] = 212; out[idx + 2] = 74; out[idx + 3] = 255; }
        else if (k === 6) { out[idx] = 68; out[idx + 1] = 158; out[idx + 2] = 72; out[idx + 3] = 225; }
        else if (k === 1) { out[idx] = 112; out[idx + 1] = 118; out[idx + 2] = 130; out[idx + 3] = 165; }
        else { out[idx] = 156; out[idx + 1] = 210; out[idx + 2] = 136; out[idx + 3] = 210; }
      }
    }
    const cx = half;
    const cy = half;
    const pIdx = (cy * MINIMAP_SIZE + cx) * 4;
    out[pIdx] = 255; out[pIdx + 1] = 255; out[pIdx + 2] = 255; out[pIdx + 3] = 255;
    const fx = facingDir === 4 ? 1 : facingDir === 3 ? -1 : 0;
    const fy = facingDir === 1 ? 1 : facingDir === 2 ? -1 : 0;
    const fIdx = ((cy + fy) * MINIMAP_SIZE + (cx + fx)) * 4;
    out[fIdx] = 255; out[fIdx + 1] = 86; out[fIdx + 2] = 64; out[fIdx + 3] = 255;
    this.minimapTex.needsUpdate = true;
  }

  render(params: VoxelFrameParams, sprites: readonly SpriteAtlasEntry[]): void {
    if (this.disposed || this.isContextInvalidated() || !this.sceneMeta) return;
    const meta = this.sceneMeta;
    const flashDarkness = params.isFlashCave && meta.isCave && !meta.isOutdoor && !meta.isUnderwater
      ? (Math.max(0, Math.min(params.flashLevel ?? 0, MAX_FLASH_LEVEL)) / MAX_FLASH_LEVEL) * MAX_FLASH_DARKNESS
      : 0;

    // Match VoxelWebGLRenderer camera basis: yaw 0=+X east, PI/2=+Z south, -PI/2=-Z north
    const fx = Math.cos(params.camYaw);
    const fy = params.lookPitch ? Math.tan(Math.atan(-0.145) + params.lookPitch) : -0.145;
    const fz = Math.sin(params.camYaw);
    const rLen = Math.hypot(-fz, fx) || 1;
    const rnx = -fz / rLen;
    const rnz = fx / rLen;
    this.camera.position.set(params.camX, params.camY, params.camZ);
    this.camera.lookAt(params.camX + fx, params.camY + fy, params.camZ + fz);

    // Weather & Atmosphere profile
    const wp = getWeatherProfile(params.weather, meta.isOutdoor, meta.isCave, meta.isUnderwater);
    const lightning = computeLightningFlash(params.weather, params.timeSec);
    const boost = (c: [number, number, number], k: number): [number, number, number] =>
      lightning > 0
        ? [
            Math.min(1, c[0] + (0.9 - c[0]) * lightning * k),
            Math.min(1, c[1] + (0.94 - c[1]) * lightning * k),
            Math.min(1, c[2] + (1 - c[2]) * lightning * k),
          ]
        : c;

    let skyTop = boost(wp.skyTop, 0.72);
    let skyMid = boost(wp.skyMid, 0.65);
    let skyBot = boost(wp.skyBot, 0.58);
    let fogColor = boost(wp.fogColor, 0.52);
    const sunColor = boost(wp.sunColor, 0.85);
    const ambientColor = boost(wp.ambientColor, 0.60);

    if (!meta.isOutdoor && !meta.isCave && !meta.isUnderwater) {
      skyTop = meta.ceilColor;
      skyMid = meta.ceilColor;
      skyBot = meta.ceilColor;
      fogColor = [meta.ceilColor[0] * 0.88, meta.ceilColor[1] * 0.85, meta.ceilColor[2] * 0.80];
    }

    const horizonFog = computeSkyHorizonFog(wp.fogEnd);
    this.skyMesh.position.set(params.camX, params.camY, params.camZ);
    this.skyUniforms.uSkyTop.value.setRGB(skyTop[0], skyTop[1], skyTop[2]);
    this.skyUniforms.uSkyMid.value.setRGB(skyMid[0], skyMid[1], skyMid[2]);
    this.skyUniforms.uSkyBot.value.setRGB(skyBot[0], skyBot[1], skyBot[2]);
    this.skyUniforms.uFogColor.value.setRGB(fogColor[0], fogColor[1], fogColor[2]);
    this.skyUniforms.uFogVeilFull.value = horizonFog.fullHeight;
    this.skyUniforms.uFogVeilFade.value = horizonFog.fadeHeight;
    this.skyUniforms.uFogVeilStrength.value = horizonFog.strength;
    this.skyUniforms.uTime.value = params.timeSec;
    this.skyUniforms.uIsOutdoor.value = meta.isOutdoor ? 1 : 0;

    // Weather and ceiling colors are sRGB; convert so Three.js fog matches sky and water shaders.
    this.fog.color.setRGB(fogColor[0], fogColor[1], fogColor[2], THREE.SRGBColorSpace);
    this.fog.near = this.hasGallery ? 11 : wp.fogStart;
    this.fog.far = this.hasGallery ? 42 : wp.fogEnd;

    const ambScale = 1 - flashDarkness * 0.76;
    this.hemiLight.color.setRGB(
      ambientColor[0] * 1.24 * ambScale,
      ambientColor[1] * 1.26 * ambScale,
      ambientColor[2] * 1.28 * ambScale,
    );
    this.hemiLight.groundColor.setRGB(
      ambientColor[0] * 0.76 * ambScale,
      ambientColor[1] * 0.80 * ambScale,
      ambientColor[2] * 0.68 * ambScale,
    );
    this.hemiLight.intensity = meta.isOutdoor ? 1.32 : 1.22;

    // Snap directional shadow camera to integer grid to stop shadow shimmer while walking
    const snapX = Math.round(params.camX);
    const snapZ = Math.round(params.camZ);
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(snapX + 9, 15, snapZ - 9);
    this.sunLight.color.setRGB(
      Math.min(1, sunColor[0] * 1.04),
      Math.min(1, sunColor[1] * 1.02),
      sunColor[2] * 0.96,
    );
    this.sunLight.intensity = meta.isOutdoor ? 1.72 : meta.isUnderwater ? 1.18 : meta.isCave ? 0.35 * ambScale : 0.92;
    this.sunLight.castShadow = meta.isOutdoor;

    if (meta.isCave && !meta.isUnderwater) {
      this.caveLight.position.set(params.camX, params.camY + 0.1, params.camZ);
      this.caveLight.intensity = 2.6;
      this.caveLight.distance = 12 - flashDarkness * 7;
    } else {
      this.caveLight.intensity = 0;
    }

    this.fieldLighting.time.value = params.timeSec;
    this.waterMat.uniforms.uTime.value = params.timeSec;
    this.waterMat.uniforms.uSkyHorizon.value.setRGB(skyBot[0], skyBot[1], skyBot[2]);
    this.waterMat.uniforms.uSkyZenith.value.setRGB(skyTop[0], skyTop[1], skyTop[2]);
    this.waterMat.uniforms.uFogColor.value.setRGB(fogColor[0], fogColor[1], fogColor[2]);
    this.waterMat.uniforms.uFogStart.value = wp.fogStart;
    this.waterMat.uniforms.uFogEnd.value = wp.fogEnd;

    // Generic town villagers use stylized 3D rigs; all other actors stay on flat billboards.
    const spriteCount = Math.min(sprites.length, MAX_BILLBOARD_SPRITES);
    let spVert = 0;
    let shVert = 0;
    const spTint = Math.max(0.28, 1 - flashDarkness * 0.68);
    this.spriteMat.color.setRGB(spTint, spTint, spTint);

    const villagerDt = this.lastVillagerTimeSec === null
      ? 0
      : Math.max(0, Math.min(0.1, params.timeSec - this.lastVillagerTimeSec));
    this.lastVillagerTimeSec = params.timeSec;
    this.villagerSeenKeys.clear();
    this.villagerDynamicCounts.clear();

    for (let i = 0; i < spriteCount; i++) {
      const sp = sprites[i];
      const spY = (floorAt(meta.floors, sp.wx, sp.wz, sp.elevation) ??
        resolveSurfaceY(sp.elevation, false, meta.isOutdoor, meta.isCave)) +
        fieldLiftAt(meta.relief, sp.wx, sp.wz);
      // A scripted overlap can put the lens inside a character. Clipping
      // just the near face leaves isolated hands and hair across the view.
      const spDist = Math.hypot(sp.wx - params.camX, sp.wz - params.camZ);
      if (spDist < 0.3 && params.camY > spY && params.camY < spY+1.42) continue;
      if (
        this.villagerLibrary.syncAndAnimate(
          sp,
          spY,
          params.timeSec,
          villagerDt,
          this.villagerSeenKeys,
          this.villagerDynamicCounts,
        )
      ) {
        continue;
      }

      const spScale = computeBillboardScale(spDist);
      const halfW = sp.width * SPRITE_PX_SCALE * 0.5 * spScale;
      const hWorld = sp.height * SPRITE_PX_SCALE * spScale;
      const lx = sp.wx - rnx * halfW;
      const lz = sp.wz - rnz * halfW;
      const rx = sp.wx + rnx * halfW;
      const rz = sp.wz + rnz * halfW;

      const bp = this.billboardPos;
      const bu = this.billboardUv;
      const pushV = (x: number, y: number, z: number, u: number, v: number) => {
        bp[spVert * 3] = x; bp[spVert * 3 + 1] = y; bp[spVert * 3 + 2] = z;
        bu[spVert * 2] = u; bu[spVert * 2 + 1] = v;
        spVert++;
      };
      pushV(lx, spY, lz, sp.u0, sp.v1);
      pushV(rx, spY, rz, sp.u1, sp.v1);
      pushV(rx, spY + hWorld, rz, sp.u1, sp.v0);
      pushV(lx, spY, lz, sp.u0, sp.v1);
      pushV(rx, spY + hWorld, rz, sp.u1, sp.v0);
      pushV(lx, spY + hWorld, lz, sp.u0, sp.v0);

      if (sp.hasShadow) {
        const srx = 0.24 * (sp.width / 16) * spScale;
        const srz = srx * 0.85;
        const dp = this.dynShadowPos;
        const du = this.dynShadowUv;
        const pushS = (x: number, z: number, u: number, v: number) => {
          dp[shVert * 3] = x; dp[shVert * 3 + 1] = spY + 0.016; dp[shVert * 3 + 2] = z;
          du[shVert * 2] = u; du[shVert * 2 + 1] = v;
          shVert++;
        };
        pushS(sp.wx - srx, sp.wz + srz, 0, 1);
        pushS(sp.wx + srx, sp.wz + srz, 1, 1);
        pushS(sp.wx + srx, sp.wz - srz, 1, 0);
        pushS(sp.wx - srx, sp.wz + srz, 0, 1);
        pushS(sp.wx + srx, sp.wz - srz, 1, 0);
        pushS(sp.wx - srx, sp.wz - srz, 0, 0);
      }
    }
    this.villagerLibrary.endFrame(this.villagerSeenKeys);
    this.billboardGeo.setDrawRange(0, spVert);
    (this.billboardGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.billboardGeo.getAttribute('uv') as THREE.BufferAttribute).needsUpdate = true;
    this.dynShadowGeo.setDrawRange(0, shVert);
    (this.dynShadowGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.dynShadowGeo.getAttribute('uv') as THREE.BufferAttribute).needsUpdate = true;

    // Weather particles
    if (wp.particleKind !== 'none' && wp.particleCount > 0) {
      const verts = fillWeatherVertices(
        this.weatherScratch,
        wp.particleKind,
        params.camX,
        params.camY,
        params.camZ,
        rnx,
        rnz,
        params.timeSec,
        wp.particleCount,
      );
      for (let i = 0; i < verts; i++) {
        const o = i * VERTEX_FLOATS;
        this.weatherPos[i * 3] = this.weatherScratch[o];
        this.weatherPos[i * 3 + 1] = this.weatherScratch[o + 1];
        this.weatherPos[i * 3 + 2] = this.weatherScratch[o + 2];
      }
      this.weatherMat.color.setRGB(wp.particleColor[0], wp.particleColor[1], wp.particleColor[2]);
      this.weatherMat.opacity = wp.particleColor[3];
      this.weatherGeo.setDrawRange(0, verts);
      (this.weatherGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.weatherMesh.visible = verts > 0;
    } else {
      this.weatherMesh.visible = false;
    }

    // Overlay pass: Flash vignette + fade + BG0 UI + minimap
    this.vignetteMesh.material.uniforms.uFlashDarkness.value = flashDarkness;
    this.vignetteMesh.material.uniforms.uFadeAmount.value = params.fadeAmount;
    this.vignetteMesh.material.uniforms.uFadeColor.value.setRGB(
      params.fadeColor[0],
      params.fadeColor[1],
      params.fadeColor[2],
    );
    this.bg0Mesh.visible = params.hasBg0;
    this.updateMinimap(params.playerGridX, params.playerGridZ, params.facingDir);

    const shadowEnabled = this.sunLight.castShadow && this.renderer.shadowMap.enabled;
    let shadowKey = '';
    let needsShadowUpdate = false;
    if (shadowEnabled) {
      shadowKey = this.computeShadowKey();
      needsShadowUpdate =
        this.shadowDirty ||
        this.sunLight.shadow.map === null ||
        shadowKey !== this.lastShadowKey;
    } else {
      this.invalidateShadowMap();
    }
    this.sunLight.shadow.needsUpdate = needsShadowUpdate;
    this.renderer.shadowMap.needsUpdate = needsShadowUpdate;

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (needsShadowUpdate && this.sunLight.shadow.map !== null) {
      this.lastShadowKey = shadowKey;
      this.shadowDirty = false;
    }
    this.renderer.clearDepth();
    this.renderer.render(this.overlayScene, this.overlayCam);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored, false);

    // Three keeps pre-loss handles behind dispose listeners after context restore.
    const disposeGpuResources = !this.isContextInvalidated();
    this.clearGroupMeshes(this.worldGroup, disposeGpuResources);
    this.clearGroupMeshes(this.propGroup, disposeGpuResources);
    this.villagerLibrary.dispose(disposeGpuResources);
    this.lastVillagerTimeSec = null;
    this.propPlacements = [];
    this.sceneMeta = null;

    for (const tpl of this.assetTemplates.values()) {
      if (!disposeGpuResources) continue;
      for (const part of tpl.parts) {
        part.geometry.dispose();
        part.material.dispose();
      }
    }
    this.assetTemplates.clear();
    disposePropTextures(this.propTextures, disposeGpuResources);
    this.propTextures.clear();
    this.loadedRoles.clear();

    if (disposeGpuResources) {
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
      this.solidMat.dispose();
      this.indoorWallMats.dispose();
      this.galleryMaterial.dispose();
      this.cutoutMat.dispose();
      this.waterMat.dispose();
      this.shadowMat.dispose();
      this.spriteMat.dispose();
      this.stylizedMats.dispose();
      this.fieldLighting.dispose();
      this.weatherGeo.dispose();
      this.weatherMat.dispose();
      this.billboardGeo.dispose();
      this.dynShadowGeo.dispose();
      this.vignetteMesh.geometry.dispose();
      this.vignetteMesh.material.dispose();
      this.bg0Mesh.geometry.dispose();
      (this.bg0Mesh.material as THREE.Material).dispose();
      this.minimapMesh.geometry.dispose();
      (this.minimapMesh.material as THREE.Material).dispose();

      this.atlasTex.dispose();
      this.cutoutTex.dispose();
      this.spriteTex.dispose();
      this.bg0Tex.dispose();
      this.minimapTex.dispose();
      this.shadowBlobTex.dispose();
      this.sunLight.shadow.dispose();
    }
    this.invalidateShadowMap();
    this.sunLight.shadow.needsUpdate = false;
    this.renderer.shadowMap.needsUpdate = false;
    this.sunLight.shadow.map = null;
    this.sunLight.shadow.mapPass = null;
    this.renderer.dispose();
  }
}
