import * as THREE from 'three';
import type { HybridPropRole, PropPlacement } from './voxelSceneBuilder';

export type TreePropRole = 'treeOak' | 'treeDetailed' | 'treePine' | 'treePalm';

export const STYLIZED_TREE_ROLES: readonly TreePropRole[] = [
  'treeOak',
  'treeDetailed',
  'treePine',
  'treePalm',
];

const TREE_ROLE_SET = new Set<string>(STYLIZED_TREE_ROLES);

export function isStylizedTreeRole(role: HybridPropRole): role is TreePropRole {
  return TREE_ROLE_SET.has(role);
}

export interface StylizedTreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  partKind: 'trunk' | 'canopy';
}

export interface StylizedTreeTemplate {
  parts: StylizedTreePart[];
  castShadow: true;
  receiveShadow: true;
}

export interface StylizedTreeLibrary {
  templates: Record<TreePropRole, StylizedTreeTemplate>;
  textures: THREE.Texture[];
}

export interface TreeInstanceTransform {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  canopyTint: THREE.Color;
}

interface TreePalette {
  under: readonly [number, number, number];
  mid: readonly [number, number, number];
  top: readonly [number, number, number];
  barkBot: readonly [number, number, number];
  barkMid: readonly [number, number, number];
  barkTop: readonly [number, number, number];
}

interface LobeSpec {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  segU?: number;
  segV?: number;
  bumpAmp?: number;
  bumpFreq?: number;
  phase?: number;
  /** Subtle warm/cool brightness offset per cluster (-0.08..0.08). */
  tintShift?: number;
  /** Extra AO darkening factor (used for inner gap-plugging core domes). */
  aoScale?: number;
}

interface MeshAccumulator {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

function createAccumulator(): MeshAccumulator {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function finalizeGeometry(acc: MeshAccumulator): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  geo.setIndex(acc.idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function mixSrgbToLinear(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  mul = 1,
): [number, number, number] {
  const k = clamp01(t);
  return [
    srgbToLinear(clamp01(lerp(a[0], b[0], k) * mul)),
    srgbToLinear(clamp01(lerp(a[1], b[1], k) * mul)),
    srgbToLinear(clamp01(lerp(a[2], b[2], k) * mul)),
  ];
}

function hashInt(a: number, b: number, seed: number): number {
  let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Deterministic per-placement transform and foliage tint variation so groves
 * feel varied and lush while staying firmly anchored on their exact tile origin.
 */
export function computeTreeInstanceTransform(p: PropPlacement): TreeInstanceTransform {
  const ix = Math.round(p.cellX * 13 + p.x * 7);
  const iz = Math.round(p.cellZ * 17 + p.z * 11);
  const hScaleW = hashInt(ix, iz, 101);
  const hScaleH = hashInt(ix, iz, 211);
  const hYaw = hashInt(ix, iz, 307);
  const hTiltX = hashInt(ix, iz, 409);
  const hTiltZ = hashInt(ix, iz, 503);
  const hHue = hashInt(ix, iz, 613);
  const hVal = hashInt(ix, iz, 727);

  const isPalm = p.role === 'treePalm';
  const scaleXZ = p.scale * (0.94 + hScaleW * 0.16);
  const scaleY = p.scale * (isPalm ? 0.90 + hScaleH * 0.24 : 0.92 + hScaleH * 0.22);
  const yaw = p.yaw + (hYaw - 0.5) * 0.85;
  const tiltAmp = isPalm ? 0.055 : 0.032;
  const tiltX = (hTiltX - 0.5) * tiltAmp * 2;
  const tiltZ = (hTiltZ - 0.5) * tiltAmp * 2;

  // Keep tint near white so vertex-color shadows/highlights dominate cleanly.
  const lum = 0.92 + hVal * 0.14;
  const warm = (hHue - 0.5) * 0.10;
  const canopyTint = new THREE.Color().setRGB(
    Math.min(1.06, Math.max(0.84, lum + warm * 0.8)),
    Math.min(1.06, Math.max(0.86, lum + warm * 0.25)),
    Math.min(1.04, Math.max(0.82, lum - warm * 0.9)),
    THREE.SRGBColorSpace,
  );

  return {
    scaleX: scaleXZ,
    scaleY,
    scaleZ: scaleXZ,
    yaw,
    tiltX,
    tiltZ,
    canopyTint,
  };
}

function buildNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const o = (y * size + x) * 4;
      d[o] = clampByte((nx * 0.5 + 0.5) * 255);
      d[o + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      d[o + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function configureTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable soft painterly leaf-tuft albedo + normal map. Values remain bright
 * neutral sage so vertex colors drive the rich cool-under / yellow-green-top ramp.
 */
function createLeafTexturePair(size = 128): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const heights = new Float32Array(size * size);
  heights.fill(0.45);

  if (ctx) {
    // Neutral bright sage-white canvas base
    ctx.fillStyle = '#cfdec9';
    ctx.fillRect(0, 0, size, size);

    const drawWrappedEllipse = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rot: number,
      fill: string,
    ) => {
      ctx.fillStyle = fill;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = cx + ox;
          const y = cy + oy;
          if (x + rx + ry < 0 || x - rx - ry > size || y + rx + ry < 0 || y - rx - ry > size) continue;
          ctx.beginPath();
          ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const stamps = 110;
    for (let i = 0; i < stamps; i++) {
      const cx = hashInt(i, 1, 907) * size;
      const cy = hashInt(i, 2, 919) * size;
      const rx = 6 + hashInt(i, 3, 929) * 8;
      const ry = 4.2 + hashInt(i, 4, 937) * 5.2;
      const rot = hashInt(i, 5, 941) * Math.PI * 2;
      const shade = hashInt(i, 6, 947);

      // Soft recessed pocket just underneath each leaf tuft
      drawWrappedEllipse(cx + 1.2, cy + 2.2, rx * 0.96, ry * 0.92, rot, '#9bb4a2');
      // Soft rounded leaf stroke
      const fill = shade > 0.68 ? '#f1f9dc' : shade > 0.34 ? '#dcecd0' : '#c0d9bc';
      drawWrappedEllipse(cx, cy, rx, ry, rot, fill);

      // Paint subtle height dome for tactile normal shading
      const cr = Math.cos(-rot);
      const sr = Math.sin(-rot);
      const rad = Math.ceil(Math.max(rx, ry)) + 1;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const lx = (dx * cr - dy * sr) / rx;
          const ly = (dx * sr + dy * cr) / ry;
          const d2 = lx * lx + ly * ly;
          if (d2 >= 1) continue;
          const px = ((Math.floor(cx) + dx) % size + size) % size;
          const py = ((Math.floor(cy) + dy) % size + size) % size;
          const h = 0.42 + (1 - d2) * 0.56 * (0.75 + shade * 0.25);
          const idx = py * size + px;
          if (h > heights[idx]) heights[idx] = h;
        }
      }
    }
  }

  return {
    map: configureTexture(colorCanvas, true),
    normalMap: configureTexture(buildNormalCanvas(heights, size, 2.2), false),
  };
}

/**
 * Tileable warm fibrous bark grooves with gentle rounded ridges.
 */
function createBarkTexturePair(size = 128): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  const heights = new Float32Array(size * size);

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const warp = Math.sin(v * Math.PI * 2 + u * Math.PI * 4) * 0.14;
        const ridge = Math.sin((u + warp * 0.08) * Math.PI * 16) * 0.5 + 0.5;
        const fine = Math.sin(u * Math.PI * 38 + Math.cos(v * Math.PI * 6) * 1.4) * 0.5 + 0.5;
        const band = Math.sin(v * Math.PI * 10 + ridge * 1.3) * 0.5 + 0.5;
        const h = ridge * 0.58 + fine * 0.24 + band * 0.18;
        heights[y * size + x] = h;
        const l = 0.72 + h * 0.30;
        const o = (y * size + x) * 4;
        d[o] = clampByte(l * 245);
        d[o + 1] = clampByte(l * 232);
        d[o + 2] = clampByte(l * 218);
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  return {
    map: configureTexture(colorCanvas, true),
    normalMap: configureTexture(buildNormalCanvas(heights, size, 3.0), false),
  };
}

function stitchSeamNormals(norm: Float32Array, rows: number, radialSegs: number): void {
  const stride = radialSegs + 1;
  for (let j = 0; j < rows; j++) {
    const a = (j * stride) * 3;
    const b = (j * stride + radialSegs) * 3;
    let nx = norm[a] + norm[b];
    let ny = norm[a + 1] + norm[b + 1];
    let nz = norm[a + 2] + norm[b + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      nx /= len;
      ny /= len;
      nz /= len;
      norm[a] = nx; norm[a + 1] = ny; norm[a + 2] = nz;
      norm[b] = nx; norm[b + 1] = ny; norm[b + 2] = nz;
    }
  }
}

/**
 * Computes unit-length vertex normals from triangle geometry using area-weighted accumulation.
 */
function computeSmoothNormals(pos: readonly number[], idx: readonly number[]): Float32Array {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t] * 3;
    const i1 = idx[t + 1] * 3;
    const i2 = idx[t + 2] * 3;
    const ax = pos[i1] - pos[i0];
    const ay = pos[i1 + 1] - pos[i0 + 1];
    const az = pos[i1 + 2] - pos[i0 + 2];
    const bx = pos[i2] - pos[i0];
    const by = pos[i2 + 1] - pos[i0 + 1];
    const bz = pos[i2 + 2] - pos[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    n[i0] += nx; n[i0 + 1] += ny; n[i0 + 2] += nz;
    n[i1] += nx; n[i1 + 1] += ny; n[i1 + 2] += nz;
    n[i2] += nx; n[i2 + 1] += ny; n[i2 + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const len = Math.hypot(n[i], n[i + 1], n[i + 2]);
    if (len > 1e-6) {
      n[i] /= len;
      n[i + 1] /= len;
      n[i + 2] /= len;
    } else {
      n[i] = 0;
      n[i + 1] = 1;
      n[i + 2] = 0;
    }
  }
  return n;
}

/**
 * Appends a softly scalloped outward-wound UV-sphere foliage lobe to `acc`,
 * storing lobe metadata so a unified crown pass can blend normals and crevices.
 */
function appendFoliageLobe(
  acc: MeshAccumulator,
  meta: { lobeIndex: number; aoScale: number; tintShift: number }[],
  lobe: LobeSpec,
): void {
  const segU = lobe.segU ?? 10;
  const segV = lobe.segV ?? 6;
  const bumpAmp = lobe.bumpAmp ?? 0.06;
  const bumpFreq = lobe.bumpFreq ?? 3;
  const phase = lobe.phase ?? 0;
  const lobeIndex = meta.length > 0 ? meta[meta.length - 1].lobeIndex + 1 : 0;
  const baseVert = acc.pos.length / 3;
  const localPos: number[] = [];
  const localIdx: number[] = [];

  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Gentle pillowy harmonic bulge keeps lobes organic without sharp facets.
      const wave =
        Math.sin(theta * bumpFreq + phase) * Math.sin(phi * 2 + phase * 0.5) * 0.65 +
        Math.cos(theta * (bumpFreq + 2) - phase * 0.8) * Math.sin(phi) * 0.35;
      const radialMod = 1 + bumpAmp * wave * sinP;

      // Slightly plump upper shoulders and flatter tucked bottom cushion.
      const squashY = cosP < 0 ? 0.84 : 1.02;
      const lx = sinP * cosT * lobe.rx * radialMod;
      const ly = cosP * lobe.ry * radialMod * squashY;
      const lz = sinP * sinT * lobe.rz * radialMod;

      localPos.push(lobe.cx + lx, lobe.cy + ly, lobe.cz + lz);
      acc.pos.push(lobe.cx + lx, lobe.cy + ly, lobe.cz + lz);
      acc.uv.push(u * 1.6, v * 1.2);
      meta.push({
        lobeIndex,
        aoScale: lobe.aoScale ?? 1,
        tintShift: lobe.tintShift ?? 0,
      });
    }
  }

  const stride = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      // Verified outward CCW winding: (p10 - p00) x (p01 - p00) = T_u x T_v = outward.
      if (j > 0) {
        localIdx.push(p00, p10, p01);
        acc.idx.push(baseVert + p00, baseVert + p10, baseVert + p01);
      }
      if (j < segV - 1) {
        localIdx.push(p10, p11, p01);
        acc.idx.push(baseVert + p10, baseVert + p11, baseVert + p01);
      }
    }
  }

  const localNorm = computeSmoothNormals(localPos, localIdx);
  stitchSeamNormals(localNorm, segV + 1, segU);
  for (let i = 0; i < localNorm.length; i++) {
    acc.norm.push(localNorm[i]);
  }
}

/**
 * Shades a multi-lobe crown cohesively: blends local normals toward a soft crown
 * dome origin (erasing balloon seams) and bakes cool underside + yellow-green
 * top bounce + inter-lobe crevice AO directly into vertex colors.
 */
function shadeLobeCrown(
  acc: MeshAccumulator,
  lobes: readonly LobeSpec[],
  meta: readonly { lobeIndex: number; aoScale: number; tintShift: number }[],
  palette: TreePalette,
  domeCenterY: number,
  domeWeight: number,
  yFlatten = 0.88,
): void {
  const vCount = acc.pos.length / 3;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const y = acc.pos[i * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.01, maxY - minY);

  for (let i = 0; i < vCount; i++) {
    const x = acc.pos[i * 3];
    const y = acc.pos[i * 3 + 1];
    const z = acc.pos[i * 3 + 2];
    const info = meta[i];

    // Blend lobe normal with dome normal for cohesive stylized plush shading.
    let dx = x;
    let dy = (y - domeCenterY) * yFlatten;
    let dz = z;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;

    let nx = lerp(acc.norm[i * 3], dx, domeWeight);
    let ny = lerp(acc.norm[i * 3 + 1], dy, domeWeight);
    let nz = lerp(acc.norm[i * 3 + 2], dz, domeWeight);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
    acc.norm[i * 3] = nx;
    acc.norm[i * 3 + 1] = ny;
    acc.norm[i * 3 + 2] = nz;

    // Inter-lobe crevice AO: darken vertices tucked close beneath/inside neighboring lobes.
    let occ = 0;
    for (let li = 0; li < lobes.length; li++) {
      if (li === info.lobeIndex) continue;
      const other = lobes[li];
      const ox = (x - other.cx) / other.rx;
      const oy = (y - other.cy) / other.ry;
      const oz = (z - other.cz) / other.rz;
      const dist = Math.hypot(ox, oy, oz);
      if (dist < 1.24) {
        const proximity = clamp01((1.24 - dist) / 0.56);
        const overheadBonus = other.cy > y ? 0.16 : 0;
        occ = Math.max(occ, proximity * 0.28 + overheadBonus * proximity);
      }
    }

    const hT = clamp01((y - minY) / spanY);
    const upT = clamp01(ny * 0.5 + 0.5);
    const sunT = clamp01(hT * 0.56 + upT * 0.44 - occ * 0.28 + info.tintShift);
    const ao = clamp01((0.76 + 0.24 * hT) * (1 - occ * 0.42)) * info.aoScale;

    const rgb =
      sunT < 0.48
        ? mixSrgbToLinear(palette.under, palette.mid, sunT / 0.48, ao)
        : mixSrgbToLinear(palette.mid, palette.top, (sunT - 0.48) / 0.52, ao);
    acc.col.push(rgb[0], rgb[1], rgb[2]);
  }
}

interface TrunkRingSpec {
  y: number;
  r: number;
  ox?: number;
  oz?: number;
  flare?: number;
  ao?: number;
}

/**
 * Closed outward-wound tapered trunk with optional organic root buttress flares
 * and gentle curved spine.
 */
function buildTaperedTrunkGeometry(
  rings: readonly TrunkRingSpec[],
  radialSegs: number,
  palette: TreePalette,
  flareLobes = 4,
  flarePhase = 0.4,
  ringRipple = 0,
): THREE.BufferGeometry {
  const acc = createAccumulator();
  const minY = rings[0].y;
  const maxY = rings[rings.length - 1].y;
  const spanY = Math.max(0.01, maxY - minY);
  const stride = radialSegs + 1;

  for (let j = 0; j < rings.length; j++) {
    const ring = rings[j];
    const t = clamp01((ring.y - minY) / spanY);
    const ox = ring.ox ?? 0;
    const oz = ring.oz ?? 0;
    const flare = ring.flare ?? 0;
    const ao = ring.ao ?? 1;
    const ripple = ringRipple > 0 ? 1 + ringRipple * Math.sin(j * Math.PI * 1.0) : 1;

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const buttress = flare > 0 ? 1 + flare * Math.cos(theta * flareLobes + flarePhase) : 1;
      const r = ring.r * buttress * ripple;
      acc.pos.push(ox + Math.cos(theta) * r, ring.y, oz + Math.sin(theta) * r);
      acc.uv.push(u * 1.5, (ring.y - minY) * 1.1);

      // Rich warm bark darkened at root contact and deep beneath the leafy canopy collar.
      const rgb =
        t < 0.32
          ? mixSrgbToLinear(palette.barkBot, palette.barkMid, t / 0.32, ao)
          : mixSrgbToLinear(palette.barkMid, palette.barkTop, (t - 0.32) / 0.68, ao);
      acc.col.push(rgb[0], rgb[1], rgb[2]);
    }
  }

  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      // Verified outward CCW winding: (p01 - p00) x (p10 - p00) = T_y x T_theta = outward.
      acc.idx.push(p00, p01, p10, p10, p01, p11);
    }
  }

  // Cap bottom and top so trunk stays a closed positive-volume solid.
  const botCenterIdx = acc.pos.length / 3;
  const botRgb = mixSrgbToLinear(palette.barkBot, palette.barkBot, 0, rings[0].ao ?? 0.72);
  acc.pos.push(rings[0].ox ?? 0, rings[0].y, rings[0].oz ?? 0);
  acc.uv.push(0.5, 0.5);
  acc.col.push(botRgb[0], botRgb[1], botRgb[2]);
  for (let i = 0; i < radialSegs; i++) {
    // Normal -Y: (p10 - c) x (p00 - c) points down.
    acc.idx.push(botCenterIdx, i, i + 1);
  }

  const topRingStart = (rings.length - 1) * stride;
  const topRing = rings[rings.length - 1];
  const topCenterIdx = acc.pos.length / 3;
  const topRgb = mixSrgbToLinear(palette.barkTop, palette.barkTop, 0, topRing.ao ?? 0.58);
  acc.pos.push(topRing.ox ?? 0, topRing.y, topRing.oz ?? 0);
  acc.uv.push(0.5, 0.5);
  acc.col.push(topRgb[0], topRgb[1], topRgb[2]);
  for (let i = 0; i < radialSegs; i++) {
    // Normal +Y: (p00 - c) x (p10 - c) points up.
    acc.idx.push(topCenterIdx, topRingStart + i + 1, topRingStart + i);
  }

  const norms = computeSmoothNormals(acc.pos, acc.idx);
  stitchSeamNormals(norms, rings.length, radialSegs);
  for (let i = 0; i < norms.length; i++) acc.norm.push(norms[i]);
  return finalizeGeometry(acc);
}

/**
 * Adds a closed plush scalloped evergreen bough tier (no sharp paper cones or
 * exposed gaps between tiers) to `acc`.
 */
function appendScallopedPineTier(
  acc: MeshAccumulator,
  yBottom: number,
  yTop: number,
  outerRadius: number,
  lobeCount: number,
  lobeDepth: number,
  phase: number,
  palette: TreePalette,
  tierT: number,
  radialSegs: number,
): void {
  const baseVert = acc.pos.length / 3;
  const localPos: number[] = [];
  const localIdx: number[] = [];

  // Ring profile: [heightFrac, radiusFrac, underAO] — soft rounded cushion skirt curling under.
  const profile: readonly (readonly [number, number, number])[] = [
    [0.0, 0.30, 0.56],
    [0.06, 0.72, 0.66],
    [0.20, 0.99, 0.80],
    [0.36, 1.00, 0.94],
    [0.58, 0.80, 1.00],
    [0.82, 0.48, 1.03],
    [1.0, 0.04, 1.06],
  ];

  const spanY = yTop - yBottom;
  const stride = radialSegs + 1;
  const vRows = profile.length;

  for (let j = 0; j < vRows; j++) {
    const [hf, rf] = profile[j];
    const yBase = yBottom + hf * spanY;
    // Scalloping peaks along the wide fluffy lower belly and softens gently toward the crown peak.
    const scallopAmp = lobeDepth * (1 - hf * 0.72) * (j === 0 ? 0.45 : 1);
    const droopAmp = spanY * 0.095 * (1 - hf) * Math.sin(hf * Math.PI);

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      // Smooth rounded pillow wave (cos+abs lobe contour reads like soft bundled boughs).
      const lobe = 0.5 + 0.5 * Math.cos(theta * lobeCount + phase);
      const plump = Math.pow(lobe, 0.72) * 2 - 1;
      const r = outerRadius * rf * (1 + scallopAmp * plump);
      const y = yBase - droopAmp * plump * 0.85;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      localPos.push(x, y, z);
      acc.pos.push(x, y, z);
      acc.uv.push(u * 2.0, (1 - hf) * 1.15);
    }
  }

  for (let j = 0; j < vRows - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      // Same outward winding as trunk: (p01 - p00) x (p10 - p00) = T_y x T_theta = outward.
      localIdx.push(p00, p01, p10, p10, p01, p11);
      acc.idx.push(baseVert + p00, baseVert + p01, baseVert + p10, baseVert + p10, baseVert + p01, baseVert + p11);
    }
  }

  // Cap bottom and top rings so each pine tier stays a closed positive-volume solid.
  const botCenterLocal = localPos.length / 3;
  localPos.push(0, yBottom, 0);
  acc.pos.push(0, yBottom, 0);
  acc.uv.push(0.5, 1.0);
  for (let i = 0; i < radialSegs; i++) {
    localIdx.push(botCenterLocal, i, i + 1);
    acc.idx.push(baseVert + botCenterLocal, baseVert + i, baseVert + i + 1);
  }
  const topRingStart = (vRows - 1) * stride;
  const topCenterLocal = localPos.length / 3;
  localPos.push(0, yTop, 0);
  acc.pos.push(0, yTop, 0);
  acc.uv.push(0.5, 0.0);
  for (let i = 0; i < radialSegs; i++) {
    localIdx.push(topCenterLocal, topRingStart + i + 1, topRingStart + i);
    acc.idx.push(baseVert + topCenterLocal, baseVert + topRingStart + i + 1, baseVert + topRingStart + i);
  }

  const localNorm = computeSmoothNormals(localPos, localIdx);
  stitchSeamNormals(localNorm, vRows, radialSegs);
  for (let j = 0; j < vRows; j++) {
    const [hf, , underAo] = profile[j];
    for (let i = 0; i <= radialSegs; i++) {
      const li = j * stride + i;
      const lx = localPos[li * 3];
      const ly = localPos[li * 3 + 1];
      const lz = localPos[li * 3 + 2];

      // Blend outward normal toward tier dome so scalloped lobes catch lush volumetric light.
      const dy = ly - (yBottom + spanY * 0.16);
      const dLen = Math.hypot(lx, dy, lz) || 1;
      let nx = lerp(localNorm[li * 3], lx / dLen, 0.42);
      let ny = lerp(localNorm[li * 3 + 1], dy / dLen, 0.42);
      let nz = lerp(localNorm[li * 3 + 2], lz / dLen, 0.42);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;
      acc.norm.push(nx, ny, nz);

      const theta = (i / radialSegs) * Math.PI * 2;
      const crease = 0.5 + 0.5 * Math.cos(theta * lobeCount + phase);
      const creviceAo = lerp(0.84, 1.04, Math.pow(crease, 0.6));
      const upT = clamp01(ny * 0.5 + 0.5);
      const sunT = clamp01(hf * 0.48 + upT * 0.36 + tierT * 0.24 - (1 - crease) * 0.08);
      const ao = clamp01(underAo * creviceAo * lerp(0.86, 1.02, tierT));

      const rgb =
        sunT < 0.48
          ? mixSrgbToLinear(palette.under, palette.mid, sunT / 0.48, ao)
          : mixSrgbToLinear(palette.mid, palette.top, (sunT - 0.48) / 0.52, ao);
      acc.col.push(rgb[0], rgb[1], rgb[2]);
    }
  }

  // Normals and colors for the bottom and top center cap vertices.
  const botRgb = mixSrgbToLinear(palette.under, palette.under, 0, profile[0][2] * 0.9);
  acc.norm.push(0, -1, 0);
  acc.col.push(botRgb[0], botRgb[1], botRgb[2]);
  const topRgb = mixSrgbToLinear(palette.mid, palette.top, clamp01(0.68 + tierT * 0.32), 1.0);
  acc.norm.push(0, 1, 0);
  acc.col.push(topRgb[0], topRgb[1], topRgb[2]);
}

/**
 * Builds a solid closed arched palm frond with rounded chevron volume so it looks
 * lush from underneath at first-person eye height.
 */
function appendPalmFrond(
  acc: MeshAccumulator,
  originY: number,
  yaw: number,
  length: number,
  width: number,
  archRise: number,
  droop: number,
  palette: TreePalette,
): void {
  const baseVert = acc.pos.length / 3;
  const localPos: number[] = [];
  const localIdx: number[] = [];
  const stations = 8;
  const crossSegs = 6;
  const stride = crossSegs + 1;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const spineAt = (t: number): [number, number] => {
    const r = t * length;
    const y = originY + Math.sin(t * Math.PI * 0.68) * archRise - t * t * droop;
    return [r, y];
  };

  for (let j = 0; j < stations; j++) {
    const t = j / (stations - 1);
    const [sr, sy] = spineAt(t);
    const [nr, ny] = spineAt(Math.min(1, t + 0.02));
    const [pr, py] = spineAt(Math.max(0, t - 0.02));
    let tr = nr - pr;
    let ty = ny - py;
    const tLen = Math.hypot(tr, ty) || 1;
    tr /= tLen;
    ty /= tLen;
    // Perpendicular "up" normal in the radial-Y plane.
    const ur = -ty;
    const uy = tr;

    // Rounded leaf taper: lush wide midsection, plump rounded tip (never a zero-width razor).
    const wFrac = Math.pow(Math.sin(Math.min(1, 0.14 + t * 0.84) * Math.PI), 0.72);
    const halfW = Math.max(0.022, width * 0.5 * wFrac);
    const halfThick = Math.max(0.018, 0.075 * wFrac * (1 - t * 0.35));

    for (let i = 0; i <= crossSegs; i++) {
      const u = i / crossSegs;
      const theta = u * Math.PI * 2;
      const side = Math.cos(theta) * halfW;
      // Soft pillowy chevron droop across blade width.
      const archAcross = Math.sin(theta) * halfThick - Math.abs(Math.cos(theta)) * halfW * 0.14;
      const rLocal = sr + ur * archAcross;
      const yLocal = sy + uy * archAcross;
      const wx = rLocal * cosY - side * sinY;
      const wz = rLocal * sinY + side * cosY;

      localPos.push(wx, yLocal, wz);
      acc.pos.push(wx, yLocal, wz);
      acc.uv.push(t * 1.4, u * 0.85);
    }
  }

  for (let j = 0; j < stations - 1; j++) {
    for (let i = 0; i < crossSegs; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      // Verified outward CCW winding: (p01 - p00) x (p10 - p00) = T_spine x T_theta = outward.
      localIdx.push(p00, p01, p10, p10, p01, p11);
      acc.idx.push(baseVert + p00, baseVert + p01, baseVert + p10, baseVert + p10, baseVert + p01, baseVert + p11);
    }
  }

  // Cap base and tip rings so every frond is a closed positive-volume blade.
  const [baseR, baseY] = spineAt(0);
  const baseCenterLocal = localPos.length / 3;
  localPos.push(baseR * cosY, baseY, baseR * sinY);
  acc.pos.push(baseR * cosY, baseY, baseR * sinY);
  acc.uv.push(0, 0.5);
  for (let i = 0; i < crossSegs; i++) {
    localIdx.push(baseCenterLocal, i, i + 1);
    acc.idx.push(baseVert + baseCenterLocal, baseVert + i, baseVert + i + 1);
  }
  const [tipR, tipY] = spineAt(1);
  const tipRingStart = (stations - 1) * stride;
  const tipCenterLocal = localPos.length / 3;
  localPos.push(tipR * cosY, tipY, tipR * sinY);
  acc.pos.push(tipR * cosY, tipY, tipR * sinY);
  acc.uv.push(1.4, 0.5);
  for (let i = 0; i < crossSegs; i++) {
    localIdx.push(tipCenterLocal, tipRingStart + i + 1, tipRingStart + i);
    acc.idx.push(baseVert + tipCenterLocal, baseVert + tipRingStart + i + 1, baseVert + tipRingStart + i);
  }

  const localNorm = computeSmoothNormals(localPos, localIdx);
  stitchSeamNormals(localNorm, stations, crossSegs);
  for (let j = 0; j < stations; j++) {
    const t = j / (stations - 1);
    for (let i = 0; i <= crossSegs; i++) {
      const li = j * stride + i;
      const nx = localNorm[li * 3];
      const ny = localNorm[li * 3 + 1];
      const nz = localNorm[li * 3 + 2];
      acc.norm.push(nx, ny, nz);

      const upT = clamp01(ny * 0.5 + 0.5);
      const heightT = clamp01((localPos[li * 3 + 1] - (originY - 0.76)) / 1.32);
      // Upward-facing arch surfaces catch warm yellow-green sunlight while undersides stay cool and shaded.
      const sunT = clamp01(upT * 0.58 + heightT * 0.36 + t * 0.12 - (1 - heightT) * 0.10);
      const ao = clamp01(lerp(0.68, 1.0, heightT) * lerp(0.76, 1.04, upT));
      const rgb =
        sunT < 0.48
          ? mixSrgbToLinear(palette.under, palette.mid, sunT / 0.48, ao)
          : mixSrgbToLinear(palette.mid, palette.top, (sunT - 0.48) / 0.52, ao);
      acc.col.push(rgb[0], rgb[1], rgb[2]);
    }
  }

  // Cap vertex normals and colors (base faces back toward hub, tip faces outward).
  const baseRgb = mixSrgbToLinear(palette.under, palette.mid, 0.15, 0.72);
  acc.norm.push(-cosY, 0, -sinY);
  acc.col.push(baseRgb[0], baseRgb[1], baseRgb[2]);
  const tipRgb = mixSrgbToLinear(palette.mid, palette.top, 0.78, 1.0);
  const tipNormLen = Math.hypot(1, -0.35);
  acc.norm.push(cosY / tipNormLen, -0.35 / tipNormLen, sinY / tipNormLen);
  acc.col.push(tipRgb[0], tipRgb[1], tipRgb[2]);
}

function buildBroadleafTree(
  palette: TreePalette,
  trunkRings: readonly TrunkRingSpec[],
  lobes: readonly LobeSpec[],
  domeCenterY: number,
  domeWeight: number,
  flarePhase: number,
  leafMat: THREE.MeshStandardMaterial,
  barkMat: THREE.MeshStandardMaterial,
): StylizedTreeTemplate {
  const trunkGeo = buildTaperedTrunkGeometry(trunkRings, 10, palette, 4, flarePhase, 0);

  const canopyAcc = createAccumulator();
  const meta: { lobeIndex: number; aoScale: number; tintShift: number }[] = [];
  for (const lobe of lobes) {
    appendFoliageLobe(canopyAcc, meta, lobe);
  }
  shadeLobeCrown(canopyAcc, lobes, meta, palette, domeCenterY, domeWeight);
  const canopyGeo = finalizeGeometry(canopyAcc);

  return {
    parts: [
      { geometry: trunkGeo, material: barkMat, partKind: 'trunk' },
      { geometry: canopyGeo, material: leafMat, partKind: 'canopy' },
    ],
    castShadow: true,
    receiveShadow: true,
  };
}

function buildOakTree(
  leafMat: THREE.MeshStandardMaterial,
  barkMat: THREE.MeshStandardMaterial,
): StylizedTreeTemplate {
  // Lush emerald oak with cool deep teal-green underside and warm yellow-green top bounce.
  const palette: TreePalette = {
    under: [0.11, 0.31, 0.25],
    mid: [0.22, 0.54, 0.22],
    top: [0.60, 0.82, 0.27],
    barkBot: [0.26, 0.17, 0.12],
    barkMid: [0.45, 0.30, 0.20],
    barkTop: [0.30, 0.20, 0.14],
  };

  const trunkRings: TrunkRingSpec[] = [
    { y: -0.06, r: 0.29, ox: 0.0, oz: 0.0, flare: 0.14, ao: 0.72 },
    { y: 0.16, r: 0.23, ox: 0.01, oz: 0.0, flare: 0.09, ao: 0.88 },
    { y: 0.44, r: 0.18, ox: 0.02, oz: -0.01, flare: 0.02, ao: 1.0 },
    { y: 0.78, r: 0.16, ox: 0.01, oz: -0.01, flare: 0, ao: 0.90 },
    { y: 1.08, r: 0.14, ox: 0.0, oz: 0.0, flare: 0, ao: 0.66 },
    { y: 1.42, r: 0.11, ox: 0.0, oz: 0.0, flare: 0, ao: 0.52 },
  ];

  const lobes: LobeSpec[] = [
    // Inner gap-plugging core dome keeps sky from poking through mid-canopy.
    { cx: 0.0, cy: 1.46, cz: 0.0, rx: 0.62, ry: 0.50, rz: 0.62, segU: 8, segV: 5, bumpAmp: 0.03, aoScale: 0.74 },
  ];

  // Lower skirt ring (6 plush rounded clusters wrapping closely down over trunk top).
  const lowerCount = 6;
  for (let i = 0; i < lowerCount; i++) {
    const a = (i / lowerCount) * Math.PI * 2 + 0.18;
    const dist = 0.44 + (i % 2) * 0.04;
    lobes.push({
      cx: Math.cos(a) * dist,
      cy: 1.24 + (i % 2) * 0.06,
      cz: Math.sin(a) * dist,
      rx: 0.42,
      ry: 0.34,
      rz: 0.40,
      segU: 10,
      segV: 6,
      bumpAmp: 0.055,
      bumpFreq: 3,
      phase: i * 1.1,
      tintShift: (i % 2 === 0 ? -0.03 : 0.02),
    });
  }

  // Mid fuller shoulder ring rotated between lower clusters for dense rounded volume.
  const midCount = 4;
  for (let i = 0; i < midCount; i++) {
    const a = (i / midCount) * Math.PI * 2 + Math.PI / 4 + 0.25;
    lobes.push({
      cx: Math.cos(a) * 0.32,
      cy: 1.66 + (i % 2) * 0.07,
      cz: Math.sin(a) * 0.32,
      rx: 0.44,
      ry: 0.38,
      rz: 0.42,
      segU: 10,
      segV: 6,
      bumpAmp: 0.06,
      bumpFreq: 3,
      phase: i * 1.6 + 0.7,
      tintShift: i % 2 === 0 ? 0.02 : -0.015,
    });
  }

  // Lush asymmetric crown top puffs catch sunny yellow-green bounce.
  lobes.push(
    { cx: 0.04, cy: 1.98, cz: -0.03, rx: 0.50, ry: 0.42, rz: 0.48, segU: 10, segV: 6, bumpAmp: 0.06, bumpFreq: 3, phase: 0.9, tintShift: 0.05 },
    { cx: -0.18, cy: 1.90, cz: 0.14, rx: 0.34, ry: 0.30, rz: 0.33, segU: 9, segV: 5, bumpAmp: 0.055, bumpFreq: 3, phase: 2.3, tintShift: 0.03 },
  );

  return buildBroadleafTree(palette, trunkRings, lobes, 1.38, 0.56, 0.4, leafMat, barkMat);
}

function buildDetailedTree(
  leafMat: THREE.MeshStandardMaterial,
  barkMat: THREE.MeshStandardMaterial,
): StylizedTreeTemplate {
  // Slightly warmer two-tiered broadleaf companion so mixed groves read rich and layered.
  const palette: TreePalette = {
    under: [0.12, 0.33, 0.24],
    mid: [0.24, 0.57, 0.21],
    top: [0.64, 0.85, 0.29],
    barkBot: [0.24, 0.16, 0.11],
    barkMid: [0.42, 0.28, 0.19],
    barkTop: [0.27, 0.18, 0.12],
  };

  const trunkRings: TrunkRingSpec[] = [
    { y: -0.06, r: 0.31, ox: 0.0, oz: 0.0, flare: 0.15, ao: 0.72 },
    { y: 0.18, r: 0.24, ox: -0.01, oz: 0.01, flare: 0.09, ao: 0.88 },
    { y: 0.50, r: 0.19, ox: -0.02, oz: 0.02, flare: 0.02, ao: 1.0 },
    { y: 0.88, r: 0.16, ox: -0.01, oz: 0.01, flare: 0, ao: 0.88 },
    { y: 1.24, r: 0.14, ox: 0.0, oz: 0.0, flare: 0, ao: 0.62 },
    { y: 1.66, r: 0.11, ox: 0.0, oz: 0.0, flare: 0, ao: 0.50 },
  ];

  const lobes: LobeSpec[] = [
    { cx: 0.0, cy: 1.54, cz: 0.0, rx: 0.60, ry: 0.54, rz: 0.60, segU: 8, segV: 5, bumpAmp: 0.03, aoScale: 0.74 },
  ];

  // Broad lush lower cloud collar.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    const dist = 0.48 + (i % 2) * 0.05;
    lobes.push({
      cx: Math.cos(a) * dist,
      cy: 1.28 + (i % 2) * 0.05,
      cz: Math.sin(a) * dist,
      rx: 0.43,
      ry: 0.34,
      rz: 0.41,
      segU: 10,
      segV: 6,
      bumpAmp: 0.06,
      bumpFreq: 3,
      phase: i * 1.3 + 0.4,
      tintShift: i % 2 === 0 ? -0.02 : 0.02,
    });
  }

  // Bridging mid-waist tier keeps zero stick gap between lower and upper crowns.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    lobes.push({
      cx: Math.cos(a) * 0.30,
      cy: 1.78 + i * 0.04,
      cz: Math.sin(a) * 0.30,
      rx: 0.42,
      ry: 0.35,
      rz: 0.40,
      segU: 9,
      segV: 5,
      bumpAmp: 0.055,
      bumpFreq: 3,
      phase: i * 2.0 + 0.2,
      tintShift: 0.015,
    });
  }

  // Distinct taller rounded upper puff crown.
  lobes.push(
    { cx: 0.02, cy: 2.18, cz: 0.02, rx: 0.48, ry: 0.43, rz: 0.46, segU: 10, segV: 6, bumpAmp: 0.06, bumpFreq: 3, phase: 1.5, tintShift: 0.06 },
    { cx: 0.20, cy: 2.06, cz: -0.14, rx: 0.32, ry: 0.28, rz: 0.31, segU: 9, segV: 5, bumpAmp: 0.05, bumpFreq: 3, phase: 3.1, tintShift: 0.03 },
    { cx: -0.16, cy: 2.02, cz: 0.16, rx: 0.30, ry: 0.27, rz: 0.30, segU: 9, segV: 5, bumpAmp: 0.05, bumpFreq: 3, phase: 4.4, tintShift: 0.02 },
  );

  return buildBroadleafTree(palette, trunkRings, lobes, 1.52, 0.54, 1.15, leafMat, barkMat);
}

function buildPineTree(
  leafMat: THREE.MeshStandardMaterial,
  barkMat: THREE.MeshStandardMaterial,
): StylizedTreeTemplate {
  // Cool blue-spruce conifer with rich teal shadow undersides and fresh yellow-green crests.
  const palette: TreePalette = {
    under: [0.09, 0.27, 0.26],
    mid: [0.16, 0.45, 0.30],
    top: [0.46, 0.72, 0.30],
    barkBot: [0.24, 0.16, 0.12],
    barkMid: [0.40, 0.27, 0.19],
    barkTop: [0.25, 0.17, 0.12],
  };

  const trunkRings: TrunkRingSpec[] = [
    { y: -0.06, r: 0.27, flare: 0.13, ao: 0.72 },
    { y: 0.18, r: 0.21, flare: 0.08, ao: 0.88 },
    { y: 0.50, r: 0.16, flare: 0, ao: 0.96 },
    { y: 0.84, r: 0.14, flare: 0, ao: 0.64 },
    { y: 1.85, r: 0.09, flare: 0, ao: 0.48 },
  ];
  const trunkGeo = buildTaperedTrunkGeometry(trunkRings, 10, palette, 4, 0.7, 0);

  const canopyAcc = createAccumulator();
  // 4 overlapping puffy scalloped bough cushions — zero exposed stick gaps or razor cones.
  appendScallopedPineTier(canopyAcc, 0.62, 1.36, 0.82, 7, 0.14, 0.2, palette, 0.12, 21);
  appendScallopedPineTier(canopyAcc, 1.08, 1.80, 0.68, 6, 0.14, 0.72, palette, 0.38, 18);
  appendScallopedPineTier(canopyAcc, 1.52, 2.20, 0.52, 5, 0.13, 1.25, palette, 0.66, 15);
  appendScallopedPineTier(canopyAcc, 1.94, 2.66, 0.34, 4, 0.11, 1.80, palette, 0.92, 12);

  return {
    parts: [
      { geometry: trunkGeo, material: barkMat, partKind: 'trunk' },
      { geometry: finalizeGeometry(canopyAcc), material: leafMat, partKind: 'canopy' },
    ],
    castShadow: true,
    receiveShadow: true,
  };
}

function buildPalmTree(
  leafMat: THREE.MeshStandardMaterial,
  barkMat: THREE.MeshStandardMaterial,
): StylizedTreeTemplate {
  const palette: TreePalette = {
    under: [0.13, 0.39, 0.22],
    mid: [0.29, 0.63, 0.23],
    top: [0.68, 0.87, 0.29],
    barkBot: [0.30, 0.21, 0.14],
    barkMid: [0.50, 0.36, 0.24],
    barkTop: [0.34, 0.24, 0.16],
  };

  // Graceful sturdy ringed coastal trunk leaning gently along +X.
  const trunkRings: TrunkRingSpec[] = [
    { y: -0.06, r: 0.26, ox: 0.0, flare: 0.13, ao: 0.74 },
    { y: 0.24, r: 0.20, ox: 0.03, flare: 0.07, ao: 0.90 },
    { y: 0.60, r: 0.165, ox: 0.08, ao: 1.0 },
    { y: 0.98, r: 0.15, ox: 0.14, ao: 1.0 },
    { y: 1.38, r: 0.135, ox: 0.19, ao: 0.98 },
    { y: 1.76, r: 0.125, ox: 0.22, ao: 0.88 },
    { y: 2.12, r: 0.115, ox: 0.24, ao: 0.70 },
    { y: 2.38, r: 0.10, ox: 0.24, ao: 0.56 },
  ];
  const trunkGeo = buildTaperedTrunkGeometry(trunkRings, 10, palette, 4, 0.5, 0.055);

  const canopyAcc = createAccumulator();
  const crownX = 0.24;
  const crownY = 2.34;
  // Translate fronds into crown origin by temporarily building at (0, crownY, 0), then shifting X.
  const lowerFronds = 4;
  for (let i = 0; i < lowerFronds; i++) {
    const yaw = (i / lowerFronds) * Math.PI * 2 + 0.35;
    appendPalmFrond(canopyAcc, crownY - 0.04, yaw, 1.08 + (i % 2) * 0.08, 0.48, 0.42, 0.72, palette);
  }
  const upperFronds = 3;
  for (let i = 0; i < upperFronds; i++) {
    const yaw = (i / upperFronds) * Math.PI * 2 + Math.PI / 3 + 0.15;
    appendPalmFrond(canopyAcc, crownY + 0.04, yaw, 0.90 + (i % 2) * 0.06, 0.42, 0.58, 0.42, palette);
  }
  // Small lush leafy crown cap hides the frond hub cleanly.
  const capMeta: { lobeIndex: number; aoScale: number; tintShift: number }[] = [];
  const capAcc = createAccumulator();
  const capLobes: LobeSpec[] = [
    { cx: 0, cy: crownY + 0.08, cz: 0, rx: 0.26, ry: 0.20, rz: 0.26, segU: 8, segV: 5, bumpAmp: 0.05, tintShift: 0.04 },
  ];
  appendFoliageLobe(capAcc, capMeta, capLobes[0]);
  shadeLobeCrown(capAcc, capLobes, capMeta, palette, crownY - 0.05, 0.5);

  // Merge cap into canopy and shift X to follow curved palm top.
  const baseV = canopyAcc.pos.length / 3;
  for (let i = 0; i < capAcc.pos.length; i++) canopyAcc.pos.push(capAcc.pos[i]);
  for (let i = 0; i < capAcc.norm.length; i++) canopyAcc.norm.push(capAcc.norm[i]);
  for (let i = 0; i < capAcc.uv.length; i++) canopyAcc.uv.push(capAcc.uv[i]);
  for (let i = 0; i < capAcc.col.length; i++) canopyAcc.col.push(capAcc.col[i]);
  for (let i = 0; i < capAcc.idx.length; i++) canopyAcc.idx.push(capAcc.idx[i] + baseV);
  for (let i = 0; i < canopyAcc.pos.length; i += 3) {
    canopyAcc.pos[i] += crownX;
  }

  return {
    parts: [
      { geometry: trunkGeo, material: barkMat, partKind: 'trunk' },
      { geometry: finalizeGeometry(canopyAcc), material: leafMat, partKind: 'canopy' },
    ],
    castShadow: true,
    receiveShadow: true,
  };
}

function makeCanopyMaterial(
  map: THREE.CanvasTexture,
  normalMap: THREE.CanvasTexture,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.25,
    side: THREE.FrontSide,
  });
}

function makeBarkMaterial(
  map: THREE.CanvasTexture,
  normalMap: THREE.CanvasTexture,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.2,
    side: THREE.FrontSide,
  });
}

export function createStylizedTreeLibrary(): StylizedTreeLibrary {
  const leafTex = createLeafTexturePair(128);
  const barkTex = createBarkTexturePair(128);

  const templates: Record<TreePropRole, StylizedTreeTemplate> = {
    treeOak: buildOakTree(
      makeCanopyMaterial(leafTex.map, leafTex.normalMap),
      makeBarkMaterial(barkTex.map, barkTex.normalMap),
    ),
    treeDetailed: buildDetailedTree(
      makeCanopyMaterial(leafTex.map, leafTex.normalMap),
      makeBarkMaterial(barkTex.map, barkTex.normalMap),
    ),
    treePine: buildPineTree(
      makeCanopyMaterial(leafTex.map, leafTex.normalMap),
      makeBarkMaterial(barkTex.map, barkTex.normalMap),
    ),
    treePalm: buildPalmTree(
      makeCanopyMaterial(leafTex.map, leafTex.normalMap),
      makeBarkMaterial(barkTex.map, barkTex.normalMap),
    ),
  };

  return {
    templates,
    textures: [leafTex.map, leafTex.normalMap, barkTex.map, barkTex.normalMap],
  };
}
