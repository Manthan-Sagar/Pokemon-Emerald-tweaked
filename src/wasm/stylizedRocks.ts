import * as THREE from 'three';

export interface StylizedRockTextureSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose(): void;
}

const MAX_SUBDIVIDE_TRIS = 512;
const DEFAULT_ROCK_HEIGHT = 0.68;
const DEFAULT_ROCK_WIDTH = 0.88;
const ROCK_UV_SCALE = 1.08;
const BASE_SINK_Y = 0.04;

// Palette in sRGB, calibrated against ThreeHybridRenderer outdoor lights
// (hemi 1.32 + sun 1.72 + ACESFilmic 1.08) so slate stays rich, never chalky white.
const SLATE_BASE_COOL: readonly [number, number, number] = [0.21, 0.28, 0.37];
const SLATE_MID_BLUE: readonly [number, number, number] = [0.38, 0.46, 0.55];
const SLATE_UPPER_COOL: readonly [number, number, number] = [0.49, 0.54, 0.59];
const SLATE_WARM_EDGE: readonly [number, number, number] = [0.66, 0.62, 0.55];
const SLATE_MOSS_WHISPER: readonly [number, number, number] = [0.30, 0.43, 0.27];

const GRAD2: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.70710678, 0.70710678],
  [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678],
  [-0.70710678, -0.70710678],
  [0.92387953, 0.38268343],
  [-0.92387953, 0.38268343],
  [0.38268343, 0.92387953],
  [-0.38268343, 0.92387953],
  [0.92387953, -0.38268343],
  [-0.92387953, -0.38268343],
  [0.38268343, -0.92387953],
  [-0.38268343, -0.92387953],
];

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function wrap01(x: number): number {
  const r = x - Math.floor(x);
  return r >= 1 ? 0 : r;
}

function wrapInt(i: number, period: number): number {
  const r = i % period;
  return r < 0 ? r + period : r;
}

function fade5(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function nextRand(state: number): number {
  return (Math.imul(state ^ (state >>> 15), 2246822519) >>> 0) / 4294967296;
}

function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function gradNoiseTileable(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fade5(fx);
  const sy = fade5(fy);
  const ix0 = wrapInt(x0, freq);
  const iy0 = wrapInt(y0, freq);
  const ix1 = wrapInt(x0 + 1, freq);
  const iy1 = wrapInt(y0 + 1, freq);
  const dotAt = (ix: number, iy: number, dx: number, dy: number): number => {
    const g = GRAD2[(hash2(ix, iy, seed) * 16) | 0];
    return g[0] * dx + g[1] * dy;
  };
  const n00 = dotAt(ix0, iy0, fx, fy);
  const n10 = dotAt(ix1, iy0, fx - 1, fy);
  const n01 = dotAt(ix0, iy1, fx, fy - 1);
  const n11 = dotAt(ix1, iy1, fx - 1, fy - 1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return clamp01(0.5 + (nx0 + (nx1 - nx0) * sy) * 0.72);
}

function gradFbmTileable(u: number, v: number, baseFreq: number, seed: number): number {
  return (
    gradNoiseTileable(u, v, baseFreq, seed) * 0.52 +
    gradNoiseTileable(u, v, baseFreq * 2, seed + 31) * 0.31 +
    gradNoiseTileable(u, v, baseFreq * 4, seed + 73) * 0.17
  );
}

// Sparse rounded mineral flecks (pale quartz & dark mica) tiling cleanly across cell seams.
function sampleMineralFlecks(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
): { mask: number; kind: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let mask = 0;
  let kind = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, grid);
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, grid);
      let s = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
      if (nextRand(s) > occupancy) continue;
      s = Math.imul(s + 1013904223, 1664525);
      const r1 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r2 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r3 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r4 = nextRand(s);

      const ax = ncx + 0.15 + r1 * 0.7;
      const ay = ncy + 0.15 + r2 * 0.7;
      const rx = gx - ax;
      const ry = gy - ay;
      const rad = 0.055 + r3 * 0.05;
      const d = Math.hypot(rx, ry);
      if (d > rad * 1.25) continue;
      const m = 1 - smoothstep01(rad * 0.45, rad * 1.15, d);
      if (m > mask) {
        mask = m;
        // 0 = dark mica fleck, 1 = pale quartz grain, 2 = tiny warm iron-oxide speck
        kind = r4 < 0.48 ? 0 : r4 < 0.88 ? 1 : 2;
      }
    }
  }

  return { mask, kind };
}

/**
 * Seamlessly tileable stylized slate boulder detail sample.
 * Albedo stays in neutral bright range (~0.72..0.98 sRGB) so vertex colors
 * drive the cool blue-gray lower plane / warm sunlit edge ramp cleanly.
 * Returns `[r, g, b, height, roughness]` all within `[0, 1]`.
 */
export function sampleSlateRock(u: number, v: number): [number, number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  const warpX = (gradNoiseTileable(uw, vw, 3, 1301) - 0.5) * 0.09;
  const warpY = (gradNoiseTileable(uw, vw, 3, 1319) - 0.5) * 0.065;
  const wu = wrap01(uw + warpX);
  const wv = wrap01(vw + warpY);

  // Broad slate drifts and gentle horizontal sedimentary layering.
  const broad = gradFbmTileable(wu, wv, 2, 1361);
  const strataWave = Math.sin((wv * 4 + broad * 0.95) * Math.PI * 2) * 0.5 + 0.5;
  const strataEdge = smoothstep01(0.18, 0.46, Math.abs(strataWave - 0.5) * 2);
  const planeDrift = gradFbmTileable(wrap01(wu + 0.37), wrap01(wv + 0.21), 5, 1381);
  const fineGrain = gradNoiseTileable(uw, vw, 18, 1409);
  const microGrain = gradNoiseTileable(uw, vw, 36, 1427);

  // Soft occasional cleavage seam (keeps stones carved and layered, not cracked to bits).
  const crackField = Math.abs(gradFbmTileable(wrap01(wu + 0.61), wrap01(wv + 0.13), 4, 1451) - 0.5);
  const crackMask = (1 - smoothstep01(0.012, 0.036, crackField)) * smoothstep01(0.45, 0.72, broad) * 0.72;

  // Neutral-bright slate base with readable sedimentary planes and cool/warm drifts.
  const warmShift = (planeDrift - 0.5) * 0.095 + (strataWave - 0.5) * 0.05;
  let r = 0.84 + (broad - 0.5) * 0.19 + (strataEdge - 0.5) * 0.095 + (fineGrain - 0.5) * 0.06 + (microGrain - 0.5) * 0.025 + warmShift * 0.58;
  let g = 0.86 + (broad - 0.5) * 0.17 + (strataEdge - 0.5) * 0.085 + (fineGrain - 0.5) * 0.055 + (microGrain - 0.5) * 0.025 + warmShift * 0.22;
  let b = 0.89 + (broad - 0.5) * 0.14 + (strataEdge - 0.5) * 0.070 + (fineGrain - 0.5) * 0.048 + (microGrain - 0.5) * 0.022 - warmShift * 0.58;
  let h = 0.48 + (broad - 0.5) * 0.24 + (strataEdge - 0.5) * 0.22 + (planeDrift - 0.5) * 0.15 + (fineGrain - 0.5) * 0.08;
  let rough = 0.88 + (0.5 - planeDrift) * 0.06 + (0.5 - fineGrain) * 0.04;

  // Darken & recess cleavage seam slightly with cool slate shadow.
  if (crackMask > 0) {
    r = lerp(r, 0.46, crackMask * 0.66);
    g = lerp(g, 0.52, crackMask * 0.62);
    b = lerp(b, 0.60, crackMask * 0.56);
    h -= crackMask * 0.32;
    rough = lerp(rough, 0.97, crackMask);
  }

  // Highly restrained mineral flecks (tiny quartz/mica/warm oxide specks).
  const flecks = sampleMineralFlecks(uw, vw, 13, 1483, 0.28);
  if (flecks.mask > 0) {
    const a = flecks.mask * 0.62;
    if (flecks.kind === 1) {
      r = lerp(r, 0.98, a);
      g = lerp(g, 0.96, a);
      b = lerp(b, 0.91, a);
      h += a * 0.07;
      rough = lerp(rough, 0.60, a);
    } else if (flecks.kind === 2) {
      r = lerp(r, 0.82, a * 0.72);
      g = lerp(g, 0.72, a * 0.72);
      b = lerp(b, 0.60, a * 0.72);
      h += a * 0.03;
      rough = lerp(rough, 0.84, a);
    } else {
      r = lerp(r, 0.58, a * 0.78);
      g = lerp(g, 0.63, a * 0.74);
      b = lerp(b, 0.70, a * 0.68);
      h -= a * 0.04;
      rough = lerp(rough, 0.74, a);
    }
  }

  // Faint sage-olive moss dusting only in narrow sheltered seam pockets.
  const mossNoise = gradFbmTileable(wrap01(uw + 0.19), wrap01(vw + 0.47), 6, 1511);
  const seamMoss = crackMask * smoothstep01(0.58, 0.82, mossNoise) * 0.34;
  if (seamMoss > 0) {
    r = lerp(r, 0.68, seamMoss);
    g = lerp(g, 0.82, seamMoss);
    b = lerp(b, 0.62, seamMoss);
    h += seamMoss * 0.05;
    rough = lerp(rough, 0.97, seamMoss);
  }

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h), clamp01(rough)];
}

function makeRepeatDataTexture(
  bytes: Uint8Array,
  size: number,
  isColor: boolean,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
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
 * Generates seamless procedural slate albedo, tangent-space normal, and
 * roughness DataTextures. Works identically in browsers and headless Node/jsdom tests.
 */
export function createStylizedRockTextures(size = 128): StylizedRockTextureSet {
  const pixelCount = size * size;
  const colorBytes = new Uint8Array(pixelCount * 4);
  const normalBytes = new Uint8Array(pixelCount * 4);
  const roughBytes = new Uint8Array(pixelCount * 4);
  const heights = new Float32Array(pixelCount);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const [r, g, b, h, rough] = sampleSlateRock(u, v);
      const i = y * size + x;
      const o = i * 4;
      colorBytes[o] = clampByte(r * 255);
      colorBytes[o + 1] = clampByte(g * 255);
      colorBytes[o + 2] = clampByte(b * 255);
      colorBytes[o + 3] = 255;

      const rv = clampByte(rough * 255);
      roughBytes[o] = rv;
      roughBytes[o + 1] = rv;
      roughBytes[o + 2] = rv;
      roughBytes[o + 3] = 255;

      heights[i] = h;
    }
  }

  const strength = 2.8;
  const at = (x: number, y: number): number =>
    heights[wrapInt(y, size) * size + wrapInt(x, size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(-dx, -dy, 1) || 1;
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1 / len;
      const o = (y * size + x) * 4;
      normalBytes[o] = clampByte((nx * 0.5 + 0.5) * 255);
      normalBytes[o + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normalBytes[o + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      normalBytes[o + 3] = 255;
    }
  }

  const map = makeRepeatDataTexture(colorBytes, size, true);
  const normalMap = makeRepeatDataTexture(normalBytes, size, false);
  const roughnessMap = makeRepeatDataTexture(roughBytes, size, false);

  let disposed = false;
  return {
    map,
    normalMap,
    roughnessMap,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

function posKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
}

// Pure continuous deformation of (x, y, z) so separate rock primitives
// (body and top cap) move identically along their shared seam without cracks.
function sculptRockPoint(
  x: number,
  y: number,
  z: number,
  targetHeight: number,
  targetWidth: number,
): [number, number, number] {
  const safeH = Math.max(0.05, targetHeight);
  const halfR = Math.max(0.05, targetWidth * 0.5);
  const tY = clamp01(y / safeH);
  const r = Math.hypot(x, z);
  const rNorm = clamp01(r / halfR);

  // Broad planted belly tapering softly into a bevelled shoulder crown.
  const belly = Math.sin(clamp01(tY / 0.72) * Math.PI * 0.86) * 0.085;
  const baseSpread = (1 - smoothstep01(0.0, 0.34, tY)) * 0.055;
  const rimBevel = smoothstep01(0.68, 1.0, tY) * 0.095;
  const theta = Math.atan2(z, x);
  const organic =
    Math.sin(theta * 3 + 0.5) * 0.018 * Math.sin(tY * Math.PI) +
    Math.cos(theta * 5 - 0.8) * 0.010 * smoothstep01(0.15, 0.85, tY);

  const radialScale = 1 + belly + baseSpread - rimBevel + organic;
  const sx = x * radialScale;
  const sz = z * radialScale;

  // Keep underside planted slightly below y=0; softly pillow the upper plateau.
  const topCrown = smoothstep01(0.82, 1.0, tY) * (1 - rNorm * rNorm * 0.72) * safeH * 0.055;
  const edgeDrop = smoothstep01(0.86, 1.0, tY) * smoothstep01(0.35, 0.92, rNorm) * safeH * 0.025;
  const sy = lerp(-BASE_SINK_Y, safeH, tY) + topCrown - edgeDrop;
  return [sx, sy, sz];
}

function triangleAreaNormal(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): [number, number, number] {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  return [
    uy * vz - uz * vy,
    uz * vx - ux * vz,
    ux * vy - uy * vx,
  ];
}

/**
 * Transforms an existing normalized rock BufferGeometry in place:
 * - Single-pass outward-wound midpoint subdivision (stays watertight across split primitives)
 * - Continuous grounded bevel sculpting (substantial lower belly, softly pillowed crown)
 * - Clean dominant-axis box-projected UVs (replaces stretched glTF atlas coordinates)
 * - Position-welded bevel normals blended toward a soft stone dome
 * - Linear vertex colors: deep cool blue-gray lower planes, warm sunlit edges, faint moss whisper
 */
export function sculptRockGeometry(
  geo: THREE.BufferGeometry,
  targetHeight = DEFAULT_ROCK_HEIGHT,
  targetWidth = DEFAULT_ROCK_WIDTH,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 3) return;

  const indexAttr = geo.getIndex();
  const srcTriCount = Math.floor((indexAttr ? indexAttr.count : posAttr.count) / 3);
  if (srcTriCount <= 0) return;

  const readVert = (idx: number): [number, number, number] => [
    posAttr.getX(idx),
    posAttr.getY(idx),
    posAttr.getZ(idx),
  ];

  // Build subdivided triangle list in raw coordinates before continuous sculpting.
  const doSubdivide = srcTriCount <= MAX_SUBDIVIDE_TRIS;
  const triCount = doSubdivide ? srcTriCount * 4 : srcTriCount;
  const triPos = new Float32Array(triCount * 9);
  let write = 0;
  const emitTri = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
  ): void => {
    const sa = sculptRockPoint(a[0], a[1], a[2], targetHeight, targetWidth);
    const sb = sculptRockPoint(b[0], b[1], b[2], targetHeight, targetWidth);
    const sc = sculptRockPoint(c[0], c[1], c[2], targetHeight, targetWidth);
    triPos[write++] = sa[0]; triPos[write++] = sa[1]; triPos[write++] = sa[2];
    triPos[write++] = sb[0]; triPos[write++] = sb[1]; triPos[write++] = sb[2];
    triPos[write++] = sc[0]; triPos[write++] = sc[1]; triPos[write++] = sc[2];
  };

  for (let t = 0; t < srcTriCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const a = readVert(i0);
    const b = readVert(i1);
    const c = readVert(i2);
    if (doSubdivide) {
      const ab: [number, number, number] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
      const bc: [number, number, number] = [(b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5, (b[2] + c[2]) * 0.5];
      const ca: [number, number, number] = [(c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5, (c[2] + a[2]) * 0.5];
      emitTri(a, ab, ca);
      emitTri(ab, b, bc);
      emitTri(ca, bc, c);
      emitTri(ab, bc, ca);
    } else {
      emitTri(a, b, c);
    }
  }

  // Accumulate area-weighted face normals by position key for watertight bevel welding.
  const vertCount = triCount * 3;
  const weldedAccum = new Map<string, [number, number, number]>();
  const faceNormals = new Float32Array(triCount * 3);
  const faceUnitNormals = new Float32Array(triCount * 3);

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const [fnx, fny, fnz] = triangleAreaNormal(
      triPos[o], triPos[o + 1], triPos[o + 2],
      triPos[o + 3], triPos[o + 4], triPos[o + 5],
      triPos[o + 6], triPos[o + 7], triPos[o + 8],
    );
    faceNormals[t * 3] = fnx;
    faceNormals[t * 3 + 1] = fny;
    faceNormals[t * 3 + 2] = fnz;
    const fLen = Math.hypot(fnx, fny, fnz) || 1;
    faceUnitNormals[t * 3] = fnx / fLen;
    faceUnitNormals[t * 3 + 1] = fny / fLen;
    faceUnitNormals[t * 3 + 2] = fnz / fLen;

    for (let k = 0; k < 3; k++) {
      const vo = o + k * 3;
      const key = posKey(triPos[vo], triPos[vo + 1], triPos[vo + 2]);
      let acc = weldedAccum.get(key);
      if (!acc) {
        acc = [0, 0, 0];
        weldedAccum.set(key, acc);
      }
      acc[0] += fnx;
      acc[1] += fny;
      acc[2] += fnz;
    }
  }

  // Normalize welded normals and measure incident face divergence per position key.
  const weldedUnit = new Map<string, [number, number, number]>();
  for (const [key, acc] of weldedAccum) {
    const len = Math.hypot(acc[0], acc[1], acc[2]);
    if (len > 1e-6) {
      weldedUnit.set(key, [acc[0] / len, acc[1] / len, acc[2] / len]);
    } else {
      weldedUnit.set(key, [0, 1, 0]);
    }
  }

  const edgeMinDot = new Map<string, number>();
  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const unx = faceUnitNormals[t * 3];
    const uny = faceUnitNormals[t * 3 + 1];
    const unz = faceUnitNormals[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const vo = o + k * 3;
      const key = posKey(triPos[vo], triPos[vo + 1], triPos[vo + 2]);
      const wn = weldedUnit.get(key)!;
      const dot = wn[0] * unx + wn[1] * uny + wn[2] * unz;
      const prev = edgeMinDot.get(key);
      if (prev === undefined || dot < prev) edgeMinDot.set(key, dot);
    }
  }

  const normOut = new Float32Array(vertCount * 3);
  const uvOut = new Float32Array(vertCount * 2);
  const colOut = new Float32Array(vertCount * 3);

  const domeCenterY = targetHeight * 0.34;
  const fullSpanY = Math.max(0.05, targetHeight + BASE_SINK_Y + targetHeight * 0.055);
  const halfR = Math.max(0.05, targetWidth * 0.5);

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const unx = faceUnitNormals[t * 3];
    const uny = faceUnitNormals[t * 3 + 1];
    const unz = faceUnitNormals[t * 3 + 2];
    const ax = Math.abs(unx);
    const ay = Math.abs(uny);
    const az = Math.abs(unz);

    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k;
      const vo = o + k * 3;
      const x = triPos[vo];
      const y = triPos[vo + 1];
      const z = triPos[vo + 2];
      const key = posKey(x, y, z);
      const wn = weldedUnit.get(key)!;

      // Blend welded normal toward a continuous stone dome normal so planes stay
      // distinct yet softly bevelled and seamless across the body/cap primitive rim.
      let dx = x;
      let dy = (y - domeCenterY) * 1.18;
      let dz = z;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      dx /= dLen;
      dy /= dLen;
      dz /= dLen;

      let nx: number;
      let ny: number;
      let nz: number;
      if (uny < -0.65 && y < 0.02) {
        nx = unx;
        ny = uny;
        nz = unz;
      } else {
        const domeWeight = smoothstep01(0.62, 1.0, (y + BASE_SINK_Y) / fullSpanY) * 0.28 + 0.44;
        nx = lerp(wn[0], dx, domeWeight);
        ny = lerp(wn[1], dy, domeWeight);
        nz = lerp(wn[2], dz, domeWeight);
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
      }
      normOut[vi * 3] = nx;
      normOut[vi * 3 + 1] = ny;
      normOut[vi * 3 + 2] = nz;

      // Dominant-axis box-projected UVs: horizontal strata wrap around rock sides.
      let u: number;
      let v: number;
      if (ay >= ax && ay >= az) {
        u = x * ROCK_UV_SCALE;
        v = z * ROCK_UV_SCALE;
      } else if (ax >= az) {
        u = z * ROCK_UV_SCALE;
        v = y * ROCK_UV_SCALE;
      } else {
        u = x * ROCK_UV_SCALE;
        v = y * ROCK_UV_SCALE;
      }
      uvOut[vi * 2] = u;
      uvOut[vi * 2 + 1] = v;

      // Vertex color ramp: cool grounded blue-gray base -> mid slate -> warm sunlit edges.
      const hT = clamp01((y + BASE_SINK_Y) / fullSpanY);
      const upT = clamp01(ny * 0.5 + 0.5);
      const minDot = edgeMinDot.get(key) ?? 1;
      const edgeBevel = clamp01((1 - minDot) * 2.2);
      const shoulderRim = smoothstep01(0.55, 0.94, hT) * smoothstep01(0.18, 0.85, Math.hypot(x, z) / halfR);
      const warmEdgeMask = clamp01(
        (edgeBevel * 0.48 + shoulderRim * 0.72) *
        smoothstep01(0.28, 0.82, hT) *
        smoothstep01(-0.1, 0.72, ny),
      );

      let rgb: [number, number, number];
      const bodyT = clamp01(hT * 0.62 + upT * 0.38);
      if (bodyT < 0.48) {
        rgb = mixRgb(SLATE_BASE_COOL, SLATE_MID_BLUE, bodyT / 0.48);
      } else {
        rgb = mixRgb(SLATE_MID_BLUE, SLATE_UPPER_COOL, (bodyT - 0.48) / 0.52);
      }

      // Warm sunlit bevel edges without bleaching the entire upper plateau.
      rgb = mixRgb(rgb, SLATE_WARM_EDGE, warmEdgeMask * 0.78);

      // Subtle mineral plane variation deterministic in position space.
      const planeNoise =
        Math.sin(x * 7.3 + z * 5.9 + y * 9.1) * 0.5 +
        Math.cos(x * 13.7 - z * 11.3 + y * 6.4) * 0.5;
      const lumVar = 1 + planeNoise * 0.045;

      // Grounded base AO + gentle cool underside falloff.
      const baseAo = lerp(0.72, 1.0, smoothstep01(0.0, 0.38, hT));
      const underAo = lerp(0.84, 1.0, smoothstep01(-0.45, 0.35, ny));
      const ao = baseAo * underAo * lumVar;

      // Highly restrained moss whisper tucked on a few sheltered upper shoulders.
      const mossPatch =
        smoothstep01(0.32, 0.82, Math.sin(x * 6.4 - z * 7.8 + 1.1) * 0.5 + 0.5) *
        smoothstep01(0.46, 0.72, hT) *
        (1 - smoothstep01(0.86, 0.99, hT)) *
        smoothstep01(0.28, 0.76, ny);
      if (mossPatch > 0.01) {
        rgb = mixRgb(rgb, SLATE_MOSS_WHISPER, mossPatch * 0.28);
      }

      colOut[vi * 3] = srgbToLinear(rgb[0] * ao);
      colOut[vi * 3 + 1] = srgbToLinear(rgb[1] * ao);
      colOut[vi * 3 + 2] = srgbToLinear(rgb[2] * ao);
    }
  }

  geo.setIndex(null);
  geo.deleteAttribute('tangent');
  geo.setAttribute('position', new THREE.BufferAttribute(triPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colOut, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

/**
 * Applies original stylized handheld-JRPG slate boulder geometry sculpting,
 * shading normals, vertex colors, and procedural PBR DataTextures to an
 * existing instanced rock part. Disposes its own procedural textures when the
 * material is disposed (so context-loss disposal guards stay respected).
 */
export function applyStylizedRockStyle(
  geo: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial,
  targetHeight = DEFAULT_ROCK_HEIGHT,
  targetWidth = DEFAULT_ROCK_WIDTH,
): StylizedRockTextureSet {
  sculptRockGeometry(geo, targetHeight, targetWidth);
  const textures = createStylizedRockTextures(128);

  mat.color.setRGB(1, 1, 1);
  mat.map = textures.map;
  mat.normalMap = textures.normalMap;
  mat.normalScale = new THREE.Vector2(0.58, 0.58);
  mat.roughnessMap = textures.roughnessMap;
  mat.roughness = 1.0;
  mat.metalness = 0.03;
  mat.envMapIntensity = 0.22;
  mat.vertexColors = true;
  mat.flatShading = false;
  mat.needsUpdate = true;

  mat.addEventListener('dispose', () => {
    textures.dispose();
  });

  return textures;
}
