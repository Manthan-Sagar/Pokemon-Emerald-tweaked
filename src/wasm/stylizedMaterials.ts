import * as THREE from 'three';

export type StylizedSurfaceKey =
  | 'grass'
  | 'sand'
  | 'stone'
  | 'cliff'
  | 'roof'
  | 'wall'
  | 'interiorFloor';

export const STYLED_KEYS: readonly StylizedSurfaceKey[] = [
  'grass',
  'sand',
  'stone',
  'cliff',
  'roof',
  'wall',
  'interiorFloor',
];

export interface StylizedMaterialSet {
  materials: Record<StylizedSurfaceKey, THREE.MeshStandardMaterial>;
  particleTex: THREE.CanvasTexture;
  dispose(): void;
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoiseTileable(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (i: number) => ((i % freq) + freq) % freq;
  const n00 = hash2(wrap(x0), wrap(y0), seed);
  const n10 = hash2(wrap(x0 + 1), wrap(y0), seed);
  const n01 = hash2(wrap(x0), wrap(y0 + 1), seed);
  const n11 = hash2(wrap(x0 + 1), wrap(y0 + 1), seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u: number, v: number, baseFreq: number, seed: number): number {
  return (
    valueNoiseTileable(u, v, baseFreq, seed) * 0.55 +
    valueNoiseTileable(u, v, baseFreq * 2, seed + 17) * 0.30 +
    valueNoiseTileable(u, v, baseFreq * 4, seed + 53) * 0.15
  );
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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

// Signed anti-aliased mask for a single curved, tapered painted grass blade.
// Returns [mask, tAlong] where tAlong is 0 at root and 1 at pointed tip.
function evalCurvedBlade(
  lx: number,
  ly: number,
  height: number,
  baseHalfW: number,
  lean: number,
  curve: number,
  aa: number,
): [number, number] {
  if (ly < -0.025 || ly > height * 1.04) return [0, 0];
  const invH = 1 / height;
  const t = clamp01(ly * invH);
  const cx = (lean * t + curve * t * t) * height;
  const slope = lean + 2 * curve * t;
  const dx = lx - cx;
  const maxCheck = baseHalfW + aa;
  if (Math.abs(dx) > maxCheck * (1 + Math.abs(slope))) return [0, 0];
  const perp = Math.abs(dx) / Math.sqrt(1 + slope * slope);
  const belly = 0.64 + 0.36 * Math.sqrt(1 - t);
  const halfW = baseHalfW * (1 - t * 0.94) * belly;
  if (perp > halfW + aa) return [0, 0];
  const sideMask = 1 - smoothstep01(halfW * 0.32, halfW + aa, perp);
  const rootMask = smoothstep01(-0.02, 0.10, ly * invH);
  const tipMask = 1 - smoothstep01(0.89, 1.01, ly * invH);
  return [sideMask * rootMask * tipMask, t];
}

// Fast seeded LCG helper for multiple independent values per cell without extra hash2 calls.
function nextRand(state: number): number {
  return (Math.imul(state ^ (state >>> 15), 2246822519) >>> 0) / 4294967296;
}

// Composite one tuft layer over a wrapped grid with a 3x3 neighborhood so
// curving blades and base contact pockets cross cell seams without clipping.
function sampleTuftLayer(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
  scaleMin: number,
  scaleMax: number,
  bladeCountMin: number,
  bladeCountSpan: number,
  aa: number,
  breezeBias: number,
  rotSpread: number,
): { shadow: number; mask: number; tipT: number; tint: number; highlight: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let shadow = 0;
  let mask = 0;
  let tipT = 0;
  let tint = 0.5;
  let highlight = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, grid);
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, grid);
      let s = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
      const r0 = nextRand(s);
      if (r0 > occupancy) continue;
      s = Math.imul(s + 1013904223, 1664525);
      const r1 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r2 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r3 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r4 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r5 = nextRand(s);

      const ax = ncx + 0.14 + r1 * 0.72;
      const ay = ncy + 0.14 + r2 * 0.72;
      const rx = gx - ax;
      const ry = gy - ay;
      const scale = lerp(scaleMin, scaleMax, r3);
      const maxR = 0.58 * scale;
      if (rx * rx + ry * ry > maxR * maxR) continue;

      const rot = (r4 - 0.5) * rotSpread + breezeBias * 0.22;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const lx = rx * ca + ry * sa;
      const ly = -rx * sa + ry * ca;

      // Subtle tight contact pocket tucked closely under blade roots
      const sx = lx / (0.14 * scale);
      const sy = (ly + 0.01 * scale) / (0.068 * scale);
      const sDist2 = sx * sx + sy * sy;
      if (sDist2 < 1.35) {
        const sh = (1 - smoothstep01(0.08, 1.15, Math.sqrt(sDist2))) * 0.44;
        if (sh > shadow) shadow = sh;
      }

      const nBlades = bladeCountMin + Math.floor(r5 * bladeCountSpan);
      const tuftDir = (r3 - 0.5) * 0.34;
      s = Math.imul(s + 1013904223, 1664525);
      const tuftTint = nextRand(s);
      for (let b = 0; b < nBlades; b++) {
        s = Math.imul(s + 1013904223, 1664525);
        const rb1 = nextRand(s);
        s = Math.imul(s + 1013904223, 1664525);
        const rb2 = nextRand(s);
        const fan = nBlades === 1 ? 0 : b / (nBlades - 1) - 0.5;
        // Tighter root grouping so blades grow from one natural clump
        const bx = lx - fan * 0.072 * scale - (rb1 - 0.5) * 0.022 * scale;
        const by = ly + (Math.abs(fan) * 0.016 - (rb2 - 0.5) * 0.010) * scale;
        const centerBoost = 1 - Math.abs(fan) * 0.85;
        const bh = (0.26 + centerBoost * 0.21 + rb1 * 0.14) * scale;
        const bw = (0.036 + rb2 * 0.017) * scale;
        const lean = fan * (0.42 + rb1 * 0.28) + tuftDir + (rb2 - 0.5) * 0.16 + breezeBias * 0.26;
        const curve = fan * (0.46 + rb2 * 0.32) + tuftDir * 0.45 + breezeBias * 0.24;
        const [bm, bt] = evalCurvedBlade(bx, by, bh, bw, lean, curve, aa);
        if (bm > mask) {
          mask = bm;
          tipT = bt;
          tint = lerp(tuftTint, rb1, 0.30);
          highlight = bm * smoothstep01(0.38, 0.94, bt) * (0.55 + centerBoost * 0.45);
        } else if (bm > 0.02) {
          mask = mask + bm * (1 - mask);
          if (bt > tipT) tipT = lerp(tipT, bt, bm * 0.48);
        }
      }
    }
  }

  return { shadow, mask, tipT, tint, highlight };
}

function sampleLeafSpeckles(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
): { mask: number; kind: number; tint: number; shade: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let mask = 0;
  let kind = 0;
  let tint = 0.5;
  let shade = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, grid);
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, grid);
      let s = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
      const r0 = nextRand(s);
      if (r0 > occupancy) continue;
      s = Math.imul(s + 1013904223, 1664525);
      const r1 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r2 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r3 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r4 = nextRand(s);

      const ax = ncx + 0.14 + r1 * 0.72;
      const ay = ncy + 0.14 + r2 * 0.72;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.34 * 0.34) continue;

      if (r3 < 0.42) {
        // Three-leaf clover rosette
        const rad = 0.102 + r4 * 0.048;
        const baseRot = r1 * Math.PI * 2;
        for (let p = 0; p < 3; p++) {
          const ang = baseRot + p * 2.0943951;
          const ox = Math.cos(ang) * rad * 0.88;
          const oy = Math.sin(ang) * rad * 0.88;
          const d = Math.sqrt((rx - ox) * (rx - ox) + (ry - oy) * (ry - oy));
          const lm = 1 - smoothstep01(rad * 0.44, rad * 0.86, d);
          if (lm > mask) {
            mask = lm;
            kind = 0;
            tint = r4;
            shade = clamp01(0.56 - ((rx - ox) + (ry - oy)) / (rad * 2.2));
          }
        }
      } else {
        // Scattered oval painted leaf dab or rare tiny sunlit meadow fleck
        const rot = r4 * Math.PI * 2;
        const ca = Math.cos(rot);
        const sa = Math.sin(rot);
        const lx = rx * ca + ry * sa;
        const ly = -rx * sa + ry * ca;
        const isBrightFleck = r3 > 0.90;
        const rxLen = isBrightFleck ? 0.062 + r2 * 0.026 : 0.135 + r2 * 0.058;
        const ryLen = isBrightFleck ? 0.056 + r1 * 0.024 : 0.075 + r1 * 0.034;
        const nx = lx / rxLen;
        const ny = ly / ryLen;
        const d = Math.sqrt(nx * nx + ny * ny);
        const lm = 1 - smoothstep01(0.52, 1.0, d);
        if (lm > mask) {
          mask = lm;
          kind = isBrightFleck ? 2 : 1;
          tint = r4;
          shade = clamp01(0.56 - (nx + ny) * 0.36);
        }
      }
    }
  }

  return { mask, kind, tint, shade };
}

function samplePebbleLayer(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
  radMin: number,
  radMax: number,
  aa: number,
): { shadow: number; mask: number; shade: number; tint: number; dome: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let shadow = 0;
  let mask = 0;
  let shade = 0.5;
  let tint = 0.5;
  let dome = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, grid);
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, grid);
      let s = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
      const r0 = nextRand(s);
      if (r0 > occupancy) continue;
      s = Math.imul(s + 1013904223, 1664525);
      const r1 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r2 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r3 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r4 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r5 = nextRand(s);

      const ax = ncx + 0.14 + r1 * 0.72;
      const ay = ncy + 0.14 + r2 * 0.72;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.30 * 0.30) continue;

      const rot = r3 * Math.PI * 2;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const rad = lerp(radMin, radMax, r4);
      const aspect = lerp(0.60, 0.94, r5);
      const lx = (rx * ca + ry * sa) / rad;
      const ly = (-rx * sa + ry * ca) / (rad * aspect);
      const d2 = lx * lx + ly * ly;
      if (d2 > 2.4) continue;
      // Branchless sin(2*theta + phase) organic contour wobble without atan2
      const invD2 = 1 / Math.max(1e-4, d2);
      const wobble = 1 + 0.08 * ((2 * lx * ly * ca + (lx * lx - ly * ly) * sa) * invD2);
      const dist = Math.sqrt(d2) / wobble;

      // Soft bottom-right cast contact shadow
      const shx = (rx - rad * 0.22) / (rad * 1.15);
      const shy = (ry - rad * 0.24) / (rad * 1.15);
      const sDist2 = shx * shx + shy * shy;
      if (sDist2 < 1.8) {
        const sh = (1 - smoothstep01(0.42, 1.30, Math.sqrt(sDist2))) * 0.52;
        if (sh > shadow) shadow = sh;
      }

      const pm = 1 - smoothstep01(0.80 - aa, 1.0 + aa, dist);
      if (pm > mask) {
        mask = pm;
        const dClamp = clamp01(1 - dist * dist);
        dome = Math.sqrt(dClamp);
        const lit = clamp01(0.55 - (rx * 0.62 + ry * 0.78) / (rad * 1.50));
        shade = lit * 0.70 + dome * 0.30;
        tint = nextRand(Math.imul(s + 1013904223, 1664525));
      }
    }
  }

  return { shadow, mask, shade, tint, dome };
}

// Irregular, seamlessly wrapping flagstone courses (6 staggered rows, 27 unique stones).
const STONE_ROWS = 6;
const STONE_COURSE_STARTS: readonly (readonly number[])[] = [
  [0.0, 0.26, 0.49, 0.76],
  [0.10, 0.30, 0.51, 0.71, 0.90],
  [0.03, 0.28, 0.56, 0.79],
  [0.15, 0.34, 0.53, 0.74, 0.93],
  [0.06, 0.32, 0.54, 0.81],
  [0.12, 0.31, 0.52, 0.72, 0.92],
];

function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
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
      const idx = (y * size + x) * 4;
      d[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function configureRepeatTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSurfaceTexture(
  size: number,
  sample: (u: number, v: number) => [number, number, number, number],
  normalStrength: number,
  roughness: number,
  normalScale: number,
): { mat: THREE.MeshStandardMaterial; textures: THREE.Texture[] } {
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
        const [r, g, b, h] = sample(u, v);
        const idx = (y * size + x) * 4;
        d[idx] = clampByte(r * 255);
        d[idx + 1] = clampByte(g * 255);
        d[idx + 2] = clampByte(b * 255);
        d[idx + 3] = 255;
        heights[y * size + x] = h;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = configureRepeatTexture(colorCanvas, true);
  const normalMap = configureRepeatTexture(heightToNormalCanvas(heights, size, normalStrength), false);
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    vertexColors: true,
    roughness,
    metalness: 0.02,
    side: THREE.FrontSide,
  });
  return { mat, textures: [map, normalMap] };
}

function buildSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.35, 'rgba(255, 255, 255, 0.72)');
    g.addColorStop(0.7, 'rgba(255, 255, 255, 0.18)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Layered hand-painted meadow with sweeping warm-and-cool drifts, curving
// blade tufts crossing cell borders seamlessly, and fine clover/leaf speckles.
export function sampleMeadow(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  // Domain-warped organic broad & medium canopy drifts
  const warpX = (gradNoiseTileable(uw, vw, 3, 7) - 0.5) * 0.095;
  const warpY = (gradNoiseTileable(uw, vw, 3, 19) - 0.5) * 0.095;
  const wu = wrap01(uw + warpX);
  const wv = wrap01(vw + warpY);

  const broad = gradFbmTileable(wu, wv, 2, 11);
  const warmPatch = smoothstep01(0.28, 0.70, gradFbmTileable(wrap01(wu + 0.31), wrap01(wv + 0.17), 3, 61));
  const coolHollow = smoothstep01(0.40, 0.78, gradFbmTileable(wrap01(wu + 0.67), wrap01(wv + 0.53), 4, 83));
  const cluster = gradNoiseTileable(wu, wv, 9, 43);
  const foliageDabs = gradNoiseTileable(wu, wv, 21, 47);
  const microGrass = gradNoiseTileable(uw, vw, 38, 59);

  // Cool emerald-jade hollows vs warm sunlit spring-green drifts + textured foliage bed
  let r = lerp(0.54, 0.73, broad) + warmPatch * 0.14 - coolHollow * 0.09 + (cluster - 0.5) * 0.09 + (foliageDabs - 0.5) * 0.085 + (microGrass - 0.5) * 0.045;
  let g = lerp(0.75, 0.89, broad) + warmPatch * 0.065 - coolHollow * 0.06 + (cluster - 0.5) * 0.07 + (foliageDabs - 0.5) * 0.065 + (microGrass - 0.5) * 0.04;
  let b = lerp(0.49, 0.54, broad) - warmPatch * 0.08 + coolHollow * 0.09 + (cluster - 0.5) * 0.04 + (foliageDabs - 0.5) * 0.035 + (microGrass - 0.5) * 0.025;
  let h = broad * 0.25 + cluster * 0.11 + foliageDabs * 0.085 + microGrass * 0.045 - coolHollow * 0.05;

  const breezeBias = (gradNoiseTileable(uw, vw, 2, 193) - 0.5) * 0.65;

  // Dense crisp undergrowth curved blades (11x11 coprime layer creates continuous lush carpet)
  const under = sampleTuftLayer(uw, vw, 11, 311, 0.86, 0.72, 1.12, 2, 2, 0.032, breezeBias, 1.45);
  if (under.shadow > 0) {
    const s = under.shadow * 0.09;
    r *= 1 - s * 1.15;
    g *= 1 - s * 0.85;
    b *= 1 - s * 0.65;
    h -= s * 0.025;
  }
  if (under.mask > 0) {
    const tCurve = smoothstep01(0.08, 0.92, under.tipT);
    const ur = lerp(0.47, 0.82, tCurve) + (under.tint - 0.5) * 0.12;
    const ug = lerp(0.70, 0.92, tCurve) + (under.tint - 0.5) * 0.07;
    const ub = lerp(0.45, 0.48, tCurve) - (under.tint - 0.5) * 0.06;
    const a = under.mask * 0.78;
    r = lerp(r, ur, a);
    g = lerp(g, ug, a);
    b = lerp(b, ub, a);
    h += a * (0.045 + under.tipT * 0.075);
  }

  // Painted clover rosettes, oval leaf speckles, and sparse sunlit butter-lime flecks
  const leaves = sampleLeafSpeckles(uw, vw, 11, 419, 0.62);
  if (leaves.mask > 0) {
    const a = leaves.mask * 0.88;
    if (leaves.kind === 2) {
      r = lerp(r, 0.92, a * 0.76);
      g = lerp(g, 0.94, a * 0.76);
      b = lerp(b, 0.50, a * 0.70);
      h += a * 0.07;
    } else if (leaves.kind === 0) {
      const cr = lerp(0.44, 0.71, leaves.shade) + (leaves.tint - 0.5) * 0.10;
      const cg = lerp(0.69, 0.88, leaves.shade) + (leaves.tint - 0.5) * 0.06;
      const cb = lerp(0.44, 0.56, leaves.shade) + (leaves.tint - 0.5) * 0.05;
      r = lerp(r, cr, a);
      g = lerp(g, cg, a);
      b = lerp(b, cb, a);
      h += a * 0.085;
    } else {
      const lr = lerp(0.57, 0.86, leaves.shade) + (leaves.tint - 0.5) * 0.14;
      const lg = lerp(0.76, 0.94, leaves.shade) + (leaves.tint - 0.5) * 0.07;
      const lb = lerp(0.40, 0.52, leaves.shade) - (leaves.tint - 0.5) * 0.06;
      r = lerp(r, lr, a);
      g = lerp(g, lg, a);
      b = lerp(b, lb, a);
      h += a * 0.07;
    }
  }

  // Hero curving painted blade tufts (7x7 coprime layer, rich emerald roots -> sunlit lime-gold tips)
  const hero = sampleTuftLayer(uw, vw, 7, 97, 0.82, 0.80, 1.26, 3, 3, 0.028, breezeBias, 1.32);
  if (hero.shadow > 0) {
    const s = hero.shadow * 0.13;
    r *= 1 - s * 1.18;
    g *= 1 - s * 0.86;
    b *= 1 - s * 0.60;
    h -= s * 0.03;
  }
  if (hero.mask > 0) {
    const tipCurve = smoothstep01(0.08, 0.94, hero.tipT);
    const hr = lerp(0.44, 0.88, tipCurve) + (hero.tint - 0.5) * 0.11 + hero.highlight * 0.03;
    const hg = lerp(0.68, 0.95, tipCurve) + (hero.tint - 0.5) * 0.06 + hero.highlight * 0.02;
    const hb = lerp(0.45, 0.43, tipCurve) + (1 - tipCurve) * 0.05 - (hero.tint - 0.5) * 0.06;
    const a = hero.mask * 0.92;
    r = lerp(r, hr, a);
    g = lerp(g, hg, a);
    b = lerp(b, hb, a);
    h += a * (0.07 + hero.tipT * 0.15);
  }

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

// Neutral warm-ivory packed earth / sand path with organic drifted contours,
// subtle warm-and-cool micro-variation, and multi-scale scattered rounded pebbles.
export function sampleSandPath(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  const warpX = (gradNoiseTileable(uw, vw, 3, 211) - 0.5) * 0.105;
  const warpY = (gradNoiseTileable(uw, vw, 3, 227) - 0.5) * 0.105;
  const wu = wrap01(uw + warpX);
  const wv = wrap01(vw + warpY);

  const broad = gradFbmTileable(wu, wv, 2, 71);
  const medium = gradFbmTileable(wrap01(wu + 0.41), wrap01(wv + 0.29), 4, 89);
  const driftDiag = Math.sin((wu * 3 + wv * 2 + broad * 1.35) * Math.PI * 2) * 0.5 + 0.5;
  const drift = lerp(medium, driftDiag, 0.34);
  const grain = gradNoiseTileable(uw, vw, 20, 107);
  const fineDust = gradNoiseTileable(uw, vw, 42, 127);

  // Fine continuous mineral sand bed (no coarse pixel blocks!)
  const baseL = 0.85 + broad * 0.105 + (drift - 0.5) * 0.098 + (grain - 0.5) * 0.052 + (fineDust - 0.5) * 0.038;
  const warmCool = (broad - 0.5) * 0.088 + (drift - 0.5) * 0.068;
  let r = baseL + warmCool * 0.60;
  let g = baseL - 0.012 + warmCool * 0.16;
  let b = baseL - 0.044 - warmCool * 0.56;
  let h = broad * 0.25 + drift * 0.20 + grain * 0.08 + fineDust * 0.04;

  const applyPebbleLayer = (
    grid: number,
    seed: number,
    occupancy: number,
    radMin: number,
    radMax: number,
    aa: number,
    strength: number,
  ): void => {
    const p = samplePebbleLayer(uw, vw, grid, seed, occupancy, radMin, radMax, aa);
    if (p.shadow > 0) {
      const s = p.shadow * 0.34 * strength;
      r *= 1 - s * 1.03;
      g *= 1 - s * 0.99;
      b *= 1 - s * 0.86;
      h -= s * 0.07;
    }
    if (p.mask > 0) {
      // Harmonious warm buff, pale quartz, cool blue-slate, and muted ochre pebbles
      let pr: number;
      let pg: number;
      let pb: number;
      if (p.tint < 0.28) {
        pr = 0.78; pg = 0.81; pb = 0.85; // cool slate pebble
      } else if (p.tint < 0.54) {
        pr = 0.96; pg = 0.94; pb = 0.89; // pale quartz pebble
      } else if (p.tint < 0.82) {
        pr = 0.88; pg = 0.81; pb = 0.71; // warm buff stone
      } else {
        pr = 0.80; pg = 0.71; pb = 0.62; // muted umber fleck
      }
      const mod = lerp(0.72, 1.06, p.shade);
      const a = p.mask * strength;
      r = lerp(r, pr * mod, a);
      g = lerp(g, pg * mod, a);
      b = lerp(b, pb * mod, a);
      h += a * (0.09 + p.dome * 0.18);
    }
  };

  // Three coprime pebble scales + fine rounded mineral grit (no square pixel noise)
  applyPebbleLayer(23, 491, 0.54, 0.085, 0.155, 0.18, 0.48);
  applyPebbleLayer(15, 503, 0.60, 0.078, 0.138, 0.13, 0.74);
  applyPebbleLayer(9, 547, 0.54, 0.072, 0.128, 0.09, 0.90);
  applyPebbleLayer(5, 593, 0.34, 0.062, 0.102, 0.065, 0.94);

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

// Artisan rounded flagstone pavement with varied staggered courses, warm-and-cool
// stone tinting, sunlit top-left bevels, sandy mortar grit, and subtle crevice moss.
export function sampleStonePath(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  // Subtle organic warp so mortar seams feel hand-laid, not ruler-straight
  const warpU = (gradFbmTileable(uw, vw, 4, 607) - 0.5) * 0.017;
  const warpV = (gradFbmTileable(uw, vw, 4, 619) - 0.5) * 0.014;
  const su = wrap01(uw + warpU);
  const sv = wrap01(vw + warpV);

  const ry = sv * STONE_ROWS;
  const row = wrapInt(Math.floor(ry), STONE_ROWS);
  const fy = ry - Math.floor(ry);
  const starts = STONE_COURSE_STARTS[row];
  const n = starts.length;
  const s0 = starts[0];
  const sLast = starts[n - 1];

  let stoneIdx = n - 1;
  let localU = su + 1 - sLast;
  let span = s0 + 1 - sLast;
  if (su >= s0) {
    for (let i = 0; i < n; i++) {
      const start = starts[i];
      const end = i + 1 < n ? starts[i + 1] : s0 + 1;
      if (su >= start && su < end) {
        stoneIdx = i;
        localU = su - start;
        span = end - start;
        break;
      }
    }
  }

  let st = Math.imul(stoneIdx + 1, 374761393) + Math.imul(row + 1, 668265263) + Math.imul(631, 1442695041);
  const r1 = nextRand(st);
  st = Math.imul(st + 1013904223, 1664525);
  const r2 = nextRand(st);
  st = Math.imul(st + 1013904223, 1664525);
  const r3 = nextRand(st);
  st = Math.imul(st + 1013904223, 1664525);
  const r4 = nextRand(st);

  // Isotropic rounded-rectangle SDF in UV space for circular chiseled corners
  const halfCellH = 0.5 / STONE_ROWS;
  const insetU = 0.0085 + r1 * 0.005;
  const insetV = 0.008 + r2 * 0.004;
  const hx = Math.max(0.015, span * 0.5 - insetU);
  const hy = Math.max(0.015, halfCellH - insetV);
  const offX = localU - span * 0.5;
  const offY = (fy - 0.5) / STONE_ROWS;
  const px = Math.abs(offX);
  const py = Math.abs(offY);
  const cornerR = Math.min(hx, hy) * (0.30 + r3 * 0.14);
  const qx = px - (hx - cornerR);
  const qy = py - (hy - cornerR);
  const outside = Math.sqrt(Math.max(qx, 0) * Math.max(qx, 0) + Math.max(qy, 0) * Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  const edgeChip = (gradNoiseTileable(uw, vw, 24, 701) - 0.5) * 0.0032;
  const sdf = outside + inside - cornerR + edgeChip;

  // Packed sandy mortar bed with fine grit and occasional tiny sage crevice fleck
  const mortarNoise = gradFbmTileable(uw, vw, 10, 719);
  const mortarGrit = gradNoiseTileable(uw, vw, 34, 733);
  const mossMask =
    smoothstep01(0.62, 0.84, gradFbmTileable(uw, vw, 7, 751)) *
    smoothstep01(0.018, 0.0, Math.abs(sdf - 0.003)) *
    (r4 > 0.28 ? 1 : 0.25);

  let mr = 0.54 + mortarNoise * 0.11 + (mortarGrit - 0.5) * 0.085;
  let mg = 0.52 + mortarNoise * 0.10 + (mortarGrit - 0.5) * 0.08;
  let mb = 0.48 + mortarNoise * 0.085 + (mortarGrit - 0.5) * 0.07;
  let mh = 0.10 + mortarNoise * 0.08 + mortarGrit * 0.05;

  // Tiny scattered pebbles sitting inside the sandy mortar joints
  const mPebble = samplePebbleLayer(uw, vw, 19, 769, 0.62, 0.10, 0.17, 0.16);
  if (mPebble.mask > 0) {
    const pm = lerp(0.76, 1.10, mPebble.shade);
    const a = mPebble.mask * 0.68;
    mr = lerp(mr, 0.74 * pm, a);
    mg = lerp(mg, 0.71 * pm, a);
    mb = lerp(mb, 0.65 * pm, a);
    mh += a * 0.09;
  }

  if (mossMask > 0) {
    const ma = mossMask * 0.44;
    mr = lerp(mr, 0.48, ma);
    mg = lerp(mg, 0.63, ma);
    mb = lerp(mb, 0.43, ma);
    mh += ma * 0.04;
  }

  // Soft crevice AO immediately outside stone rim
  const rimAo = 1 - (1 - smoothstep01(-0.001, 0.011, sdf)) * 0.24;
  mr *= rimAo;
  mg *= rimAo;
  mb *= rimAo;

  // Stone blend mask (smooth anti-aliased edge into bevel)
  const stoneMask = 1 - smoothstep01(-0.0045, 0.0038, sdf);
  if (stoneMask <= 0) {
    return [clamp01(mr), clamp01(mg), clamp01(mb), clamp01(mh)];
  }

  // Balanced warm-and-cool flagstone palette (refined sandstone vs dove-slate, zero row striping)
  const palIdx = (stoneIdx * 3 + row * 2 + Math.floor(r1 * 5)) % 5;
  let baseR: number;
  let baseG: number;
  let baseB: number;
  if (palIdx === 0) {
    baseR = 0.94; baseG = 0.91; baseB = 0.85; // warm cream limestone
  } else if (palIdx === 1) {
    baseR = 0.86; baseG = 0.89; baseB = 0.92; // soft silver slate
  } else if (palIdx === 2) {
    baseR = 0.92; baseG = 0.87; baseB = 0.81; // warm honey sandstone
  } else if (palIdx === 3) {
    baseR = 0.83; baseG = 0.86; baseB = 0.90; // cool dove granite
  } else {
    baseR = 0.89; baseG = 0.86; baseB = 0.82; // warm taupe cobble
  }
  const valueShift = (r2 - 0.5) * 0.09;

  // Per-stone offset smooth mineral grain & round micro-speckles (zero 3x3 pixel blocks!)
  const grainU = wrap01(uw + r3 * 0.47);
  const grainV = wrap01(vw + r4 * 0.59);
  const mottle = gradFbmTileable(grainU, grainV, 8, 787);
  const pores = gradNoiseTileable(grainU, grainV, 26, 809);
  const microGrain = gradNoiseTileable(grainU, grainV, 48, 827);
  const fleckDot = samplePebbleLayer(grainU, grainV, 21, 839, 0.36, 0.075, 0.13, 0.22);
  const fleckMod = fleckDot.mask > 0 ? (fleckDot.tint > 0.5 ? 0.032 : -0.036) * fleckDot.mask : 0;

  // Smooth rounded convex bevel shoulder + flatter walkable top face
  const depth = Math.max(0, -sdf);
  const bevel = smoothstep01(0.0, 0.022, depth);
  const dome = Math.min(1, depth / 0.052);

  // Outward unit normal of the rounded-rectangle SDF for directional rim light
  const sx = offX < 0 ? -1 : 1;
  const sy = offY < 0 ? -1 : 1;
  let gx = 0;
  let gy = 0;
  if (qx > 0 || qy > 0) {
    const cx = Math.max(qx, 0);
    const cy = Math.max(qy, 0);
    const l = Math.sqrt(cx * cx + cy * cy) || 1;
    gx = (cx / l) * sx;
    gy = (cy / l) * sy;
  } else if (qx > qy) {
    gx = sx;
  } else {
    gy = sy;
  }
  const bevelRim = (1 - bevel) * (gx * -0.64 + gy * -0.77);

  // Subtle weathered hairline crack on ~14% of flagstones
  let crack = 0;
  if (r4 > 0.86) {
    const cAngle = (r3 - 0.5) * 1.4;
    const cu = offX * Math.cos(cAngle) + offY * Math.sin(cAngle);
    const cv = -offX * Math.sin(cAngle) + offY * Math.cos(cAngle);
    const wiggle = Math.sin(cv * 46 + r2 * 6.28318) * 0.0038;
    const cDist = Math.abs(cu - (r1 - 0.5) * 0.026 - wiggle);
    crack = (1 - smoothstep01(0.001, 0.0042, cDist)) * smoothstep01(0.010, 0.028, depth) * 0.36;
  }

  const faceLight =
    (0.90 + bevel * 0.10 + dome * 0.03 + valueShift) *
    (1 + (mottle - 0.5) * 0.095 + (pores - 0.5) * 0.048 + (microGrain - 0.5) * 0.028) +
    fleckMod;
  const sr =
    baseR * faceLight +
    (bevelRim > 0 ? bevelRim * 0.052 : bevelRim * 0.105) -
    crack * 0.14;
  const sg =
    baseG * faceLight +
    (bevelRim > 0 ? bevelRim * 0.044 : bevelRim * 0.088) -
    crack * 0.13;
  const sb =
    baseB * faceLight +
    (bevelRim > 0 ? bevelRim * 0.026 : bevelRim * 0.056) -
    crack * 0.11;
  const sh =
    0.24 + bevel * 0.50 + dome * 0.11 + (r3 - 0.5) * 0.06 + (mottle - 0.5) * 0.045 + (pores - 0.5) * 0.025 - crack * 0.14;

  return [
    clamp01(lerp(mr, sr, stoneMask)),
    clamp01(lerp(mg, sg, stoneMask)),
    clamp01(lerp(mb, sb, stoneMask)),
    clamp01(lerp(mh, sh, stoneMask)),
  ];
}

export function createStylizedMaterialSet(size = 192): StylizedMaterialSet {
  const allTextures: THREE.Texture[] = [];
  const register = (built: { mat: THREE.MeshStandardMaterial; textures: THREE.Texture[] }) => {
    allTextures.push(...built.textures);
    return built.mat;
  };

  // Grass: lush painted meadow with curving blade tufts, leaf speckles, and warm/cool drifts
  const grass = register(
    buildSurfaceTexture(
      size,
      sampleMeadow,
      2.6,
      0.88,
      0.50,
    ),
  );

  // Sand / packed dirt: drifted contours + multi-scale scattered rounded pebbles
  const sand = register(
    buildSurfaceTexture(
      size,
      sampleSandPath,
      2.8,
      0.92,
      0.42,
    ),
  );

  // Stone / cobble pavement: irregular hand-laid rounded flagstones + sandy mortar grit
  const stone = register(
    buildSurfaceTexture(
      size,
      sampleStonePath,
      4.6,
      0.85,
      0.50,
    ),
  );

  // Cliff / granite rock: sculpted faceted strata blocks + soft beveled joints (no squiggly veins)
  const cliff = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const rows = 4;
        const ry = v * rows;
        const row = Math.floor(ry);
        const fy = ry - row;
        const cols = 3;
        const rx = u * cols + (row % 2 === 1 ? 0.5 : 0);
        const col = Math.floor(rx);
        const fx = rx - col;
        const blockVar = hash2(((col % cols) + cols) % cols, row % rows, 211) * 0.14 - 0.07;
        const warp = fbmTileable(u, v, 6, 223) * 0.12 - 0.06;
        const edgeX = Math.min(fx, 1 - fx) * 2 + warp * 0.45;
        const edgeY = Math.min(fy, 1 - fy) * 2 + warp * 0.35;
        const seam = Math.min(edgeX, edgeY);
        const bevel = seam < 0.08 ? 0.78 : seam < 0.24 ? 0.78 + ((seam - 0.08) / 0.16) * 0.22 : 1.0;
        const strata = Math.sin((v * 8 + warp * 2.0) * Math.PI * 2) * 0.05;
        const grain = fbmTileable(u, v, 16, 241) * 0.10 - 0.04;
        const l = Math.max(0.68, Math.min(1.08, (0.94 + blockVar + strata + grain) * (0.86 + bevel * 0.14)));
        const h = bevel * 0.78 + strata * 1.4 + grain * 0.9;
        return [l * 1.03, l * 0.98, l * 0.93, h];
      },
      5.8,
      0.86,
      0.62,
    ),
  );

  // Roof shingles: overlapping scalloped tiles tinted per-building (red Center, blue Mart, warm homes)
  const roof = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const rows = 8;
        const cols = 6;
        const ry = v * rows;
        const row = Math.floor(ry);
        const fy = ry - row;
        const rx = u * cols + (row % 2 === 1 ? 0.5 : 0);
        const col = Math.floor(rx);
        const fx = rx - col;
        const arc = Math.abs(fx - 0.5) * 2;
        const lip = fy < 0.14 ? 0.62 : 0.86 + fy * 0.20;
        const tileVar = hash2(col % cols, row % rows, 307) * 0.12 - 0.06;
        const seam = arc > 0.92 ? 0.78 : 1;
        const l = (lip + tileVar) * seam;
        return [l, l, l, (fy * 0.75 + (1 - arc) * 0.25) * seam];
      },
      5.5,
      0.82,
      0.56,
    ),
  );

  // Wall siding: clean painted clapboard / stucco planks (tinted per-building)
  const wall = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const rows = 8;
        const ry = v * rows;
        const fy = ry - Math.floor(ry);
        const plank = fy < 0.1 ? 0.78 : 0.93 + fy * 0.10;
        const grain = fbmTileable(u, v, 8, 401) * 0.06;
        const l = plank + grain;
        return [l, l, l * 0.99, fy < 0.1 ? 0.2 : 0.55 + fy * 0.45];
      },
      3.6,
      0.88,
      0.34,
    ),
  );

  // Interior floor: satin wood plank / clean architectural tile grid
  const interiorFloor = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const tiles = 4;
        const tx = u * tiles;
        const ty = v * tiles;
        const fx = tx - Math.floor(tx);
        const fy = ty - Math.floor(ty);
        const seam = fx < 0.04 || fy < 0.04 ? 0.84 : 1;
        const tileVar = hash2(Math.floor(tx) % tiles, Math.floor(ty) % tiles, 503) * 0.06 - 0.03;
        const grain = fbmTileable(u, v, 10, 521) * 0.04;
        const l = (0.96 + tileVar + grain) * seam;
        return [l, l * 0.99, l * 0.97, seam < 1 ? 0.2 : 0.85 + grain];
      },
      2.8,
      0.54,
      0.24,
    ),
  );

  const materials: Record<StylizedSurfaceKey, THREE.MeshStandardMaterial> = {
    grass,
    sand,
    stone,
    cliff,
    roof,
    wall,
    interiorFloor,
  };
  const particleTex = buildSoftParticleTexture();
  allTextures.push(particleTex);

  return {
    materials,
    particleTex,
    dispose(): void {
      for (const tex of allTextures) tex.dispose();
      for (const key of STYLED_KEYS) materials[key].dispose();
    },
  };
}
