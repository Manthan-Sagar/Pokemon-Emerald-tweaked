import * as THREE from 'three';

export type StylizedSurfaceKey =
  | 'grass'
  | 'sand'
  | 'stone'
  | 'cliff'
  | 'roof'
  | 'wall'
  | 'interiorFloor'
  | 'ice';

export const STYLED_KEYS: readonly StylizedSurfaceKey[] = [
  'grass',
  'sand',
  'stone',
  'cliff',
  'roof',
  'wall',
  'interiorFloor',
  'ice',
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

let _lastBladeT = 0;

// Signed anti-aliased mask for a single curved, tapered painted grass blade.
// Writes tAlong (0 at root, 1 at pointed tip) to _lastBladeT to avoid per-blade allocations.
function evalCurvedBlade(
  lx: number,
  ly: number,
  height: number,
  baseHalfW: number,
  lean: number,
  curve: number,
  aa: number,
): number {
  if (ly < -0.02 || ly > height * 1.03) return 0;
  const invH = 1 / height;
  const t = clamp01(ly * invH);
  const cx = (lean * t + curve * t * t) * height;
  const slope = lean + 2 * curve * t;
  const dx = lx - cx;
  const maxCheck = baseHalfW + aa;
  if (Math.abs(dx) > maxCheck * (1 + Math.abs(slope))) return 0;
  const perp = Math.abs(dx) / Math.sqrt(1 + slope * slope);
  const belly = 0.68 + 0.32 * Math.sqrt(1 - t);
  const halfW = baseHalfW * (1 - t * 0.90) * belly;
  if (perp > halfW + aa) return 0;
  // Crisp painterly blade silhouette tapering cleanly into its shaded root base.
  const sideMask = 1 - smoothstep01(halfW * 0.64, halfW + aa, perp);
  const rootMask = smoothstep01(-0.02, 0.22, ly * invH);
  const tipMask = 1 - smoothstep01(0.89, 1.01, ly * invH);
  _lastBladeT = t;
  return sideMask * rootMask * tipMask;
}

// Fast seeded LCG helper for multiple independent values per cell without extra hash2 calls.
function nextRand(state: number): number {
  return (Math.imul(state ^ (state >>> 15), 2246822519) >>> 0) / 4294967296;
}

// Composite one tuft layer over a wrapped grid with a 3x3 neighborhood so
// curving blades and base shadow pockets cross cell seams without clipping.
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
  fanSpread: number,
  bladeWidthBase: number,
  bladeHeightBase: number,
): { shadow: number; mask: number; tipT: number; tint: number; highlight: number; edgeShade: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let shadow = 0;
  let mask = 0;
  let tipT = 0;
  let tint = 0.5;
  let highlight = 0;
  let edgeShade = 0;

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

      // Keep anchors inside [0.18, 0.82] so maxR <= 0.92 never clips at the 3x3 boundary.
      const ax = ncx + 0.18 + r1 * 0.64;
      const ay = ncy + 0.18 + r2 * 0.64;
      const rx = gx - ax;
      const ry = gy - ay;
      const scale = lerp(scaleMin, scaleMax, r3);
      const maxR = Math.min(1.12, 0.72 * scale);
      if (rx * rx + ry * ry > maxR * maxR) continue;

      const rot = (r4 - 0.5) * rotSpread + breezeBias * 0.20;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const lx = rx * ca + ry * sa;
      const ly = -rx * sa + ry * ca;

      // Compact grounding blue-green root stroke tucked right under the pinched base.
      const sx = lx / (0.135 * scale);
      const sy = (ly + 0.008 * scale) / (0.056 * scale);
      const sDist2 = sx * sx + sy * sy;
      if (sDist2 < 1.15) {
        const sh = (1 - smoothstep01(0.16, 1.02, Math.sqrt(sDist2))) * 0.56;
        if (sh > shadow) shadow = sh;
      }

      const nBlades = bladeCountMin + Math.floor(r5 * bladeCountSpan);
      const tuftDir = (r3 - 0.5) * 0.24;
      s = Math.imul(s + 1013904223, 1664525);
      const tuftTint = nextRand(s);
      for (let b = 0; b < nBlades; b++) {
        s = Math.imul(s + 1013904223, 1664525);
        const rb1 = nextRand(s);
        s = Math.imul(s + 1013904223, 1664525);
        const rb2 = nextRand(s);
        const fan = nBlades === 1 ? 0 : b / (nBlades - 1) - 0.5;
        // Tight pinched V-fan base so blades spring together from one tuft instead of splaying apart.
        const bx = lx - fan * fanSpread * scale - (rb1 - 0.5) * 0.014 * scale;
        const by = ly + (Math.abs(fan) * 0.010 - (rb2 - 0.5) * 0.008) * scale;
        const centerBoost = 1 - Math.abs(fan) * 0.68;
        // Asymmetric painterly heights keep clusters natural instead of uniform comb-like brushes.
        const heightJitter = 0.72 + rb1 * 0.58;
        const bh = (bladeHeightBase + centerBoost * 0.14) * heightJitter * scale;
        const bw = (bladeWidthBase + rb2 * 0.015) * scale;
        const lean = fan * (0.34 + rb1 * 0.24) + tuftDir + (rb2 - 0.5) * 0.22 + breezeBias * 0.16;
        const curve = fan * (0.18 + rb2 * 0.20) + (rb1 - 0.5) * 0.18 + breezeBias * 0.12;
        const bm = evalCurvedBlade(bx, by, bh, bw, lean, curve, aa);
        if (bm > mask) {
          const bt = _lastBladeT;
          // Subtle base darkening where a foreground blade crosses behind/beside another.
          edgeShade = mask > 0.15 ? clamp01(mask * 0.55) : 0;
          mask = bm;
          tipT = bt;
          tint = lerp(tuftTint, rb1, 0.32);
          highlight = bm * smoothstep01(0.46, 0.95, bt) * (0.58 + centerBoost * 0.42);
        } else if (bm > 0.02) {
          mask = mask + bm * (1 - mask);
        }
      }
    }
  }

  return { shadow, mask, tipT, tint, highlight, edgeShade };
}

// Deeper blue-green shaded strokes of small tapered leaves woven in loose overlapping sprays.
function sampleShadedLeafStrokes(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
  leafCountMin: number,
  leafCountSpan: number,
  rxBase: number,
  ryBase: number,
  softEdge: number,
): { mask: number; shade: number; tint: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let mask = 0;
  let shade = 0;
  let tint = 0.5;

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

      const ax = ncx + 0.16 + r1 * 0.68;
      const ay = ncy + 0.16 + r2 * 0.68;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.62 * 0.62) continue;

      const count = leafCountMin + Math.floor(r3 * leafCountSpan);
      const groupAngle = (r4 - 0.5) * 2.2;
      for (let i = 0; i < count; i++) {
        s = Math.imul(s + 1013904223, 1664525);
        const ri1 = nextRand(s);
        s = Math.imul(s + 1013904223, 1664525);
        const ri2 = nextRand(s);
        s = Math.imul(s + 1013904223, 1664525);
        const ri3 = nextRand(s);
        // Scatter strokes organically around the cell anchor instead of lining them up in a row.
        const spreadAng = i * 2.399963 + r4 * Math.PI * 2;
        const spreadR = 0.08 + ri3 * 0.24;
        const ox = Math.cos(spreadAng) * spreadR;
        const oy = Math.sin(spreadAng) * spreadR * 0.78;
        const ang = groupAngle + (ri1 - 0.5) * 1.15;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const lx = (rx - ox) * ca + (ry - oy) * sa;
        const ly = -(rx - ox) * sa + (ry - oy) * ca;
        const rxLen = rxBase * (0.78 + ri2 * 0.46);
        const ryLen = ryBase * (0.80 + ri1 * 0.42);
        const nx = lx / rxLen;
        if (Math.abs(nx) > 1.04) continue;
        // Soft tapered leaf stroke pinched toward both tips.
        const pinch = Math.max(0.38, 1 - nx * nx * 0.50);
        const ny = ly / (ryLen * pinch);
        const d = Math.sqrt(nx * nx + ny * ny);
        const lm = 1 - smoothstep01(softEdge, 1.04, d);
        if (lm > mask) {
          mask = lm;
          shade = clamp01(0.52 - ny * 0.36 + (ri3 - 0.5) * 0.22);
          tint = ri2;
        }
      }
    }
  }

  return { mask, shade, tint };
}

// Sparse tiny clustered cream wildflowers tucked onto deep blue-green leaf cushions.
function sampleWildflowerClusters(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
  aa: number,
): { leafMask: number; petalMask: number; petalShade: number; centerMask: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let leafMask = 0;
  let petalMask = 0;
  let petalShade = 0.5;
  let centerMask = 0;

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

      const ax = ncx + 0.24 + r1 * 0.52;
      const ay = ncy + 0.24 + r2 * 0.52;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.34 * 0.34) continue;

      const blooms = r3 > 0.42 ? 3 : 2;
      for (let f = 0; f < blooms; f++) {
        s = Math.imul(s + 1013904223, 1664525);
        const rf1 = nextRand(s);
        s = Math.imul(s + 1013904223, 1664525);
        const rf2 = nextRand(s);
        const fAng = f * 2.15 + r3 * Math.PI * 2;
        const fDist = 0.055 + rf1 * 0.115;
        const fx = rx - Math.cos(fAng) * fDist;
        const fy = ry - Math.sin(fAng) * fDist * 0.85;
        const fRad = 0.068 + rf2 * 0.022;
        const fd2 = fx * fx + fy * fy;
        if (fd2 > (fRad * 2.1) * (fRad * 2.1)) continue;

        // Soft leaf tuck directly beneath blossom cluster (no dark halo ring).
        const lRad = fRad * 1.18;
        const ld = Math.sqrt(fd2) / lRad;
        const lm = (1 - smoothstep01(0.35, 1.0 + aa, ld)) * 0.55;
        if (lm > leafMask) leafMask = lm;

        // Tiny golden-amber flower center dot.
        const cRad = fRad * 0.38;
        const cm = 1 - smoothstep01(cRad * 0.62, cRad + aa * 0.045, Math.sqrt(fd2));
        if (cm > centerMask) centerMask = cm;

        // Four or five crisp rounded cream petals around the center.
        const nPetals = rf1 > 0.45 ? 5 : 4;
        const baseRot = rf2 * Math.PI * 2;
        for (let p = 0; p < nPetals; p++) {
          const pAng = baseRot + (p * Math.PI * 2) / nPetals;
          const px = fx - Math.cos(pAng) * fRad * 0.56;
          const py = fy - Math.sin(pAng) * fRad * 0.56;
          const pRad = fRad * 0.46;
          const pd = Math.sqrt(px * px + py * py);
          const pm = 1 - smoothstep01(pRad * 0.58, pRad + aa * 0.045, pd);
          if (pm > petalMask) {
            petalMask = pm;
            petalShade = clamp01(0.62 - (px * 0.45 + py * 0.65) / (pRad * 1.8));
          }
        }
      }
    }
  }

  return { leafMask, petalMask, petalShade, centerMask };
}

// Sparse flat rounded pebbles with directional muted ochre outlines for footpaths.
// Leaves samplePebbleLayer intact so stone mortar stays unchanged.
function sampleFlatOchrePebbleLayer(
  uw: number,
  vw: number,
  grid: number,
  seed: number,
  occupancy: number,
  radMin: number,
  radMax: number,
  aa: number,
  outlined: boolean,
  withCompanion: boolean,
): { mask: number; outline: number; shade: number; tint: number } {
  const gx = uw * grid;
  const gy = vw * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let mask = 0;
  let outline = 0;
  let shade = 0.5;
  let tint = 0.5;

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

      const ax = ncx + 0.18 + r1 * 0.64;
      const ay = ncy + 0.18 + r2 * 0.64;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.34 * 0.34) continue;

      const stoneCount = withCompanion && r5 > 0.45 ? 2 : 1;
      for (let st = 0; st < stoneCount; st++) {
        const isComp = st === 1;
        const offAng = r3 * Math.PI * 2 + 0.9;
        const offDist = isComp ? lerp(radMin, radMax, r4) * 1.65 : 0;
        const prx = rx - Math.cos(offAng) * offDist;
        const pry = ry - Math.sin(offAng) * offDist;
        const rot = r3 * Math.PI * 2 + (isComp ? 1.15 : 0);
        const ca = Math.cos(rot);
        const sa = Math.sin(rot);
        const rad = lerp(radMin, radMax, r4) * (isComp ? 0.56 : 1);
        const aspect = lerp(0.62, 0.88, isComp ? r1 : r5);
        const lx = (prx * ca + pry * sa) / rad;
        const ly = (-prx * sa + pry * ca) / (rad * aspect);
        const d2 = lx * lx + ly * ly;
        if (d2 > 1.8) continue;
        const invD2 = 1 / Math.max(1e-4, d2);
        const wobble = 1 + 0.06 * ((2 * lx * ly * ca + (lx * lx - ly * ly) * sa) * invD2);
        const dist = Math.sqrt(d2) / wobble;

        const outerMask = 1 - smoothstep01(0.92 - aa * 0.4, 1.06 + aa, dist);
        if (outerMask > mask) {
          mask = outerMask;
          // Sunlit top-left edge stays softer; bottom-right rim catches a delicate painted outline.
          const rimSide = lerp(0.42, 1.0, clamp01(0.5 + (prx * 0.55 + pry * 0.70) / (rad * 1.45)));
          outline = outlined
            ? outerMask * smoothstep01(0.68 - aa * 0.4, 0.84 + aa * 0.3, dist) * rimSide
            : outerMask * smoothstep01(0.76, 1.02, dist) * 0.35 * rimSide;
          shade = clamp01(0.54 - (prx * 0.50 + pry * 0.65) / (rad * 2.4));
          tint = isComp ? r2 : nextRand(Math.imul(s + 1013904223, 1664525));
        }
      }
    }
  }

  return { mask, outline, shade, tint };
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

function heightToNormalCanvas(
  heights: Float32Array,
  size: number,
  strength: number,
  flipY = false,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  const ySign = flipY ? 1 : -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx;
      let ny = dy * ySign;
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
  metalness = 0.02,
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
    metalness,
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

// Cool emerald-green hand-painted lawn with deep blue-green shaded leaf strokes,
// clustered crisp painterly blade fans, and sparse tiny cream wildflowers.
export function sampleMeadow(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  // Clean domain-warped broad drifts without muddy high-frequency noise.
  const warpX = (gradNoiseTileable(uw, vw, 2, 7) - 0.5) * 0.085;
  const warpY = (gradNoiseTileable(uw, vw, 2, 19) - 0.5) * 0.085;
  const wu = wrap01(uw + warpX);
  const wv = wrap01(vw + warpY);

  const broad = gradFbmTileable(wu, wv, 2, 11);
  const coolHollow = smoothstep01(0.36, 0.78, gradNoiseTileable(wrap01(wu + 0.61), wrap01(wv + 0.47), 3, 83));
  const emeraldLift = smoothstep01(0.40, 0.80, gradNoiseTileable(wrap01(wu + 0.27), wrap01(wv + 0.19), 3, 61));
  const brush = gradNoiseTileable(wu, wv, 9, 47);

  // Rich cool emerald base tuned for Emerald's green vertex tint (gentle drifts, no airbrushed blobs).
  let r = lerp(0.16, 0.24, broad) - coolHollow * 0.042 + emeraldLift * 0.036 + (brush - 0.5) * 0.026;
  let g = lerp(0.73, 0.84, broad) - coolHollow * 0.068 + emeraldLift * 0.038 + (brush - 0.5) * 0.032;
  let b = lerp(0.45, 0.40, broad) + coolHollow * 0.062 - emeraldLift * 0.028 + (brush - 0.5) * 0.016;
  let h = broad * 0.22 + emeraldLift * 0.05 - coolHollow * 0.05 + (brush - 0.5) * 0.03;

  // Staggered blue-green shaded strokes of small leaves woven across the lawn bed.
  const leafSprays = sampleShadedLeafStrokes(uw, vw, 7, 419, 0.90, 2, 3, 0.155, 0.082, 0.32);
  if (leafSprays.mask > 0) {
    const a = leafSprays.mask * 0.62;
    const lr = lerp(0.075, 0.155, leafSprays.shade) + (leafSprays.tint - 0.5) * 0.022;
    const lg = lerp(0.50, 0.68, leafSprays.shade) + (leafSprays.tint - 0.5) * 0.04;
    const lb = lerp(0.44, 0.47, leafSprays.shade) + (leafSprays.tint - 0.5) * 0.03;
    r = lerp(r, lr, a);
    g = lerp(g, lg, a);
    b = lerp(b, lb, a);
    h += a * 0.04;
  }

  const breezeBias = (gradNoiseTileable(uw, vw, 2, 193) - 0.5) * 0.30;

  // Dense lush undergrowth of overlapping painted blades across the emerald carpet.
  const under = sampleTuftLayer(uw, vw, 8, 311, 0.94, 0.84, 1.15, 3, 2, 0.020, breezeBias, 1.35, 0.064, 0.048, 0.24);
  if (under.shadow > 0) {
    const s = under.shadow * 0.20;
    r = lerp(r, 0.08, s);
    g = lerp(g, 0.52, s);
    b = lerp(b, 0.44, s);
    h -= s * 0.02;
  }
  if (under.mask > 0) {
    const tCurve = smoothstep01(0.10, 0.92, under.tipT);
    const ur = lerp(0.10, 0.32, tCurve) + (under.tint - 0.5) * 0.035 - under.edgeShade * 0.03;
    const ug = lerp(0.57, 0.88, tCurve) + (under.tint - 0.5) * 0.045 - under.edgeShade * 0.08;
    const ub = lerp(0.44, 0.37, tCurve) - (under.tint - 0.5) * 0.025 - under.edgeShade * 0.02;
    const a = under.mask * 0.62;
    r = lerp(r, ur, a);
    g = lerp(g, ug, a);
    b = lerp(b, ub, a);
    h += a * (0.045 + under.tipT * 0.075);
  }

  // Hero clustered crisp painterly blade fans (coprime 6x6 grid) sprouting cleanly from shaded roots.
  const hero = sampleTuftLayer(uw, vw, 6, 97, 0.82, 0.86, 1.15, 3, 3, 0.017, breezeBias, 1.15, 0.056, 0.050, 0.25);
  if (hero.shadow > 0) {
    const s = hero.shadow * 0.24;
    r = lerp(r, 0.075, s);
    g = lerp(g, 0.49, s);
    b = lerp(b, 0.42, s);
    h -= s * 0.028;
  }
  if (hero.mask > 0) {
    const tipCurve = smoothstep01(0.10, 0.94, hero.tipT);
    const hr = lerp(0.11, 0.46, tipCurve) + (hero.tint - 0.5) * 0.045 + hero.highlight * 0.025 - hero.edgeShade * 0.04;
    const hg = lerp(0.59, 0.95, tipCurve) + (hero.tint - 0.5) * 0.04 + hero.highlight * 0.02 - hero.edgeShade * 0.09;
    const hb = lerp(0.43, 0.35, tipCurve) - (hero.tint - 0.5) * 0.025 - hero.edgeShade * 0.02;
    const a = hero.mask * 0.92;
    r = lerp(r, hr, a);
    g = lerp(g, hg, a);
    b = lerp(b, hb, a);
    h += a * (0.085 + hero.tipT * 0.15);
  }

  // Sparse tiny cream wildflowers (only ~2-3 delicate bouquets per tile repeat).
  const flowers = sampleWildflowerClusters(uw, vw, 4, 521, 0.18, 0.024);
  if (flowers.leafMask > 0) {
    const a = flowers.leafMask * 0.62;
    r = lerp(r, 0.08, a);
    g = lerp(g, 0.53, a);
    b = lerp(b, 0.44, a);
    h += a * 0.06;
  }
  if (flowers.petalMask > 0) {
    const a = flowers.petalMask * 0.94;
    const pr = lerp(0.98, 1.0, flowers.petalShade);
    const pg = lerp(0.82, 0.87, flowers.petalShade);
    const pb = lerp(0.72, 0.78, flowers.petalShade);
    r = lerp(r, pr, a);
    g = lerp(g, pg, a);
    b = lerp(b, pb, a);
    h += a * 0.13;
  }
  if (flowers.centerMask > 0) {
    const a = flowers.centerMask * 0.98;
    r = lerp(r, 1.0, a);
    g = lerp(g, 0.68, a);
    b = lerp(b, 0.28, a);
    h += a * 0.16;
  }

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

// Warm golden ochre footpath / sunlit sand with smooth broad drifts and
// occasional flat rounded pebbles accented by directional muted ochre outlines.
export function sampleSandPath(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  const warpX = (gradNoiseTileable(uw, vw, 2, 211) - 0.5) * 0.095;
  const warpY = (gradNoiseTileable(uw, vw, 2, 227) - 0.5) * 0.095;
  const wu = wrap01(uw + warpX);
  const wv = wrap01(vw + warpY);

  const broad = gradFbmTileable(wu, wv, 2, 71);
  const medium = gradNoiseTileable(wrap01(wu + 0.41), wrap01(wv + 0.29), 3, 89);
  const driftDiag = Math.sin((wu * 2 + wv * 2 + broad * 1.15) * Math.PI * 2) * 0.5 + 0.5;
  const drift = lerp(medium, driftDiag, 0.34);
  const brush = gradNoiseTileable(wu, wv, 11, 107);

  // Clean warm golden ochre base that keeps sand beaches sunlit and bright.
  let r = 0.900 + (broad - 0.5) * 0.102 + (drift - 0.5) * 0.084 + (brush - 0.5) * 0.030;
  let g = 0.788 + (broad - 0.5) * 0.092 + (drift - 0.5) * 0.076 + (brush - 0.5) * 0.026;
  let b = 0.602 + (broad - 0.5) * 0.080 + (drift - 0.5) * 0.064 + (brush - 0.5) * 0.020;
  let h = 0.18 + broad * 0.22 + drift * 0.16 + brush * 0.04;

  const applyFlatPebbles = (
    grid: number,
    seed: number,
    occupancy: number,
    radMin: number,
    radMax: number,
    aa: number,
    fillStrength: number,
    outlineStrength: number,
    outlined: boolean,
    withCompanion: boolean,
  ): void => {
    const p = sampleFlatOchrePebbleLayer(uw, vw, grid, seed, occupancy, radMin, radMax, aa, outlined, withCompanion);
    if (p.mask <= 0) return;
    let pr: number;
    let pg: number;
    let pb: number;
    if (p.tint < 0.38) {
      pr = 0.95; pg = 0.87; pb = 0.70; // pale sunlit buff pebble
    } else if (p.tint < 0.76) {
      pr = 0.88; pg = 0.76; pb = 0.56; // warm ochre pebble
    } else {
      pr = 0.83; pg = 0.70; pb = 0.52; // soft taupe-ochre pebble
    }
    const mod = lerp(0.95, 1.04, p.shade);
    const fillA = p.mask * fillStrength;
    r = lerp(r, pr * mod, fillA);
    g = lerp(g, pg * mod, fillA);
    b = lerp(b, pb * mod, fillA);
    h += fillA * 0.11;

    if (p.outline > 0) {
      const outA = p.outline * outlineStrength;
      r = lerp(r, 0.66, outA);
      g = lerp(g, 0.54, outA);
      b = lerp(b, 0.37, outA);
      h -= outA * 0.14;
    }
  };

  // Sparse small solid warm pebbles + occasional medium flat pebbles with soft ochre outlines.
  applyFlatPebbles(7, 503, 0.24, 0.068, 0.098, 0.08, 0.72, 0.38, false, false);
  applyFlatPebbles(4, 547, 0.38, 0.072, 0.122, 0.055, 0.82, 0.62, true, true);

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

// Extended motif period keeps cave walls and floors free of obvious 1-2 tile repeats
// with zero extra GPU texture memory or shader cost.
export const CLIFF_TILE_REPEAT = 1 / 1.7;

const CLIFF_COLS = 5;
const CLIFF_ROWS = 7;
const CLIFF_JITTER = 0.68;
const CLIFF_MARGIN = (1 - CLIFF_JITTER) * 0.5;
const CLIFF_RX = 1;
const CLIFF_RY = 2;
const CLIFF_MAX_NEIGHBORS = (CLIFF_RX * 2 + 1) * (CLIFF_RY * 2 + 1);

const _vorRx = new Float32Array(CLIFF_MAX_NEIGHBORS);
const _vorRy = new Float32Array(CLIFF_MAX_NEIGHBORS);

// Subtle balanced stone hue palette in sRGB (stays light indoors & harmonizes across biomes).
const CLIFF_PALETTE: readonly (readonly [number, number, number])[] = [
  [0.83, 0.86, 0.90], // cool blue-slate
  [0.91, 0.87, 0.80], // warm buff limestone
  [0.87, 0.86, 0.85], // neutral dove-granite
  [0.89, 0.84, 0.80], // soft rose-taupe mineral
  [0.81, 0.84, 0.88], // soft cool shale
];

// Sparse soft-edged geological mineral flecks (quartz chips, dark mica, muted oxide spots)
// with zero harsh 1-px stars or regular grid dots.
function sampleCliffMineralLayer(
  uw: number,
  vw: number,
  gridX: number,
  gridY: number,
  seed: number,
  occupancy: number,
): { mask: number; kind: number } {
  const gx = uw * gridX;
  const gy = vw * gridY;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let mask = 0;
  let kind = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, gridY);
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, gridX);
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
      s = Math.imul(s + 1013904223, 1664525);
      const r5 = nextRand(s);

      const ax = ncx + 0.16 + r1 * 0.68;
      const ay = ncy + 0.16 + r2 * 0.68;
      const rx = gx - ax;
      const ry = gy - ay;
      if (rx * rx + ry * ry > 0.24 * 0.24) continue;

      const ang = (r3 - 0.5) * 1.6;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const rad = 0.055 + r4 * 0.068;
      const stretch = 0.50 + r5 * 0.42;
      const lx = (rx * ca + ry * sa) / (rad * 1.35);
      const ly = (-rx * sa + ry * ca) / (rad * stretch);
      const d = Math.hypot(lx, ly);
      const m = 1 - smoothstep01(0.32, 1.05, d);
      if (m > mask) {
        mask = m;
        // 0 = soft biotite/mica grain, 1 = muted warm quartz chip, 2 = soft ochre speck
        kind = r5 < 0.46 ? 0 : r5 < 0.80 ? 1 : 2;
      }
    }
  }
  return { mask, kind };
}

// Painterly handheld-JRPG fractured cliff rock:
// - Irregular 5x7 anisotropic Voronoi slabs (paired with 1/1.7 repeat for a wide period)
// - Softened natural rock joints (no thick black grout, no tripod stars)
// - Internal chiseled facet planes, broken strata offsets, directional bevels, and subtle minerals
export function sampleCliffRock(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  // Seamless organic domain warp kinks slab edges naturally without melting the rock shapes.
  const warpMacroX = (gradFbmTileable(uw, vw, 3, 911) - 0.5) * 0.072;
  const warpMacroY = (gradFbmTileable(wrap01(uw + 0.37), wrap01(vw + 0.19), 3, 929) - 0.5) * 0.054;
  const warpFineX = (gradNoiseTileable(uw, vw, 11, 947) - 0.5) * 0.017;
  const warpFineY = (gradNoiseTileable(wrap01(uw + 0.61), wrap01(vw + 0.43), 11, 967) - 0.5) * 0.014;
  const wu = wrap01(uw + warpMacroX + warpFineX);
  const wv = wrap01(vw + warpMacroY + warpFineY);

  // Single cached-neighbor Voronoi pass over 5x7 cells in isotropic UV metric.
  const gx = wu * CLIFF_COLS;
  const gy = wv * CLIFF_ROWS;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  const invCols = 1 / CLIFF_COLS;
  const invRows = 1 / CLIFF_ROWS;

  let count = 0;
  let bestIdx = 0;
  let bestD2 = 1e9;
  let bestWx = 0;
  let bestWy = 0;
  for (let dy = -CLIFF_RY; dy <= CLIFF_RY; dy++) {
    const ncy = cy + dy;
    const wy = wrapInt(ncy, CLIFF_ROWS);
    for (let dx = -CLIFF_RX; dx <= CLIFF_RX; dx++) {
      const ncx = cx + dx;
      const wx = wrapInt(ncx, CLIFF_COLS);
      let s = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(1013, 1442695041);
      const r1 = nextRand(s);
      s = Math.imul(s + 1013904223, 1664525);
      const r2 = nextRand(s);
      const rx = (ncx + CLIFF_MARGIN + r1 * CLIFF_JITTER - gx) * invCols;
      const ry = (ncy + CLIFF_MARGIN + r2 * CLIFF_JITTER - gy) * invRows;
      _vorRx[count] = rx;
      _vorRy[count] = ry;
      const d2 = rx * rx + ry * ry;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = count;
        bestWx = wx;
        bestWy = wy;
      }
      count++;
    }
  }

  const bestRx = _vorRx[bestIdx];
  const bestRy = _vorRy[bestIdx];
  let edgeDist = 1;
  let accEx = 0;
  let accEy = 0;
  let accW = 0;
  const dirCutoff = 0.085;
  const invCutoff = 1 / dirCutoff;

  for (let i = 0; i < count; i++) {
    if (i === bestIdx) continue;
    const rx = _vorRx[i];
    const ry = _vorRy[i];
    const ddx = rx - bestRx;
    const ddy = ry - bestRy;
    const dist2 = ddx * ddx + ddy * ddy;
    if (dist2 < 1e-8) continue;
    const invDist = 1 / Math.sqrt(dist2);
    const nx = ddx * invDist;
    const ny = ddy * invDist;
    const ed = 0.5 * (bestRx + rx) * nx + 0.5 * (bestRy + ry) * ny;
    if (ed < edgeDist) edgeDist = ed;
    if (ed < dirCutoff) {
      const t = 1 - Math.max(0, ed) * invCutoff;
      const w = t * t;
      accEx += nx * w;
      accEy += ny * w;
      accW += w;
    }
  }

  let edgeX = 0;
  let edgeY = -1;
  if (accW > 1e-6) {
    const len = Math.hypot(accEx, accEy);
    if (len > 1e-6) {
      edgeX = accEx / len;
      edgeY = accEy / len;
    }
  }
  const localX = -bestRx * CLIFF_COLS;
  const localY = -bestRy * CLIFF_ROWS;

  // Decorrelated per-slab hashes for hue, depth, strata offset, and internal facet plane.
  let hs = Math.imul(bestWx + 17, 374761393) + Math.imul(bestWy + 31, 668265263) + Math.imul(1103, 1442695041);
  const h1 = nextRand(hs);
  hs = Math.imul(hs + 1013904223, 1664525);
  const h2 = nextRand(hs);
  hs = Math.imul(hs + 1013904223, 1664525);
  const h3 = nextRand(hs);
  hs = Math.imul(hs + 1013904223, 1664525);
  const h4 = nextRand(hs);

  // Chiseled edge bite + softened variable-thickness rock joints (never uniform black grout).
  const chipNoise = gradNoiseTileable(uw, vw, 19, 1091);
  const fineChip = gradNoiseTileable(uw, vw, 34, 1109);
  const edgeChip = (chipNoise - 0.5) * 0.0085 + (fineChip - 0.5) * 0.003;
  const jointMod = gradNoiseTileable(wrap01(uw + 0.17), wrap01(vw + 0.53), 7, 1129);
  const seamEdge = Math.max(0, edgeDist + edgeChip);
  const creviceWidth = lerp(0.0028, 0.0074, jointMod);
  const bevelSpan = lerp(0.022, 0.038, h3 * 0.55 + chipNoise * 0.45);
  const creviceMask = (1 - smoothstep01(creviceWidth * 0.25, creviceWidth * 1.85, seamEdge)) * lerp(0.48, 0.94, jointMod);
  const bevelT = smoothstep01(creviceWidth * 0.5, creviceWidth + bevelSpan, seamEdge);
  const bevelCurve = bevelT * bevelT * (3 - 2 * bevelT);

  // Balanced mineral palette tint + subtle value contrast so no single rock pops out in tiling.
  const pal = CLIFF_PALETTE[Math.floor(h1 * CLIFF_PALETTE.length) % CLIFF_PALETTE.length];
  let r = pal[0];
  let g = pal[1];
  let b = pal[2];

  // Soft internal chiseled facet plane (replaces floating tripod cracks with natural planar shift!).
  const fAng = (h3 - 0.5) * 2.2;
  const facetProj = localX * Math.cos(fAng) + localY * Math.sin(fAng) - (h4 - 0.5) * 0.24;
  const facetSplit = h4 > 0.38 ? smoothstep01(-0.08, 0.08, facetProj) * 2 - 1 : 0;

  const tiltX = (h2 - 0.5) * 0.38;
  const tiltY = (h3 - 0.5) * 0.36;
  const plateElev = lerp(-0.06, 0.09, h4);
  const facetLit = clamp01(0.54 - tiltX * 0.56 - tiltY * 0.80 + facetSplit * 0.075);
  const plateVal = lerp(0.92, 1.07, h2 * 0.40 + facetLit * 0.60);

  // Broken horizontal strata offset per slab (gentle enough for both walls and ceilings/floors).
  const strataPhase = h3 * 6.28318 + warpMacroY * 5.0;
  const strataCoord = (vw * 9.0 + warpFineY * 2.0) * Math.PI * 2 + strataPhase;
  const strataWave = Math.sin(strataCoord) * 0.68 + Math.sin(strataCoord * 2.0 + 1.2 + h1 * 2.5) * 0.32;
  const strataStep = smoothstep01(-0.34, 0.38, strataWave);
  const strataVis = lerp(0.28, 0.78, gradNoiseTileable(uw, vw, 5, 1151));

  // Broad painterly wash + gentle strata-aligned brushwork + matte rock tooth.
  const broadWash = gradFbmTileable(wu, wv, 4, 1171);
  const brush =
    gradNoiseTileable(wrap01(uw + h1 * 0.31), wrap01(vw + h2 * 0.43), 16, 1193) * 0.60 +
    gradNoiseTileable(wrap01(uw + h3 * 0.19), wrap01(vw + h4 * 0.37), 29, 1213) * 0.40;
  const warmWash = smoothstep01(0.46, 0.84, gradFbmTileable(wrap01(wu + 0.53), wrap01(wv + 0.29), 4, 1249));
  const coolWash = smoothstep01(0.48, 0.86, gradFbmTileable(wrap01(wu + 0.11), wrap01(wv + 0.71), 5, 1277));

  r *= plateVal;
  g *= plateVal;
  b *= plateVal;
  const washMod = (broadWash - 0.5) * 0.105 + (brush - 0.5) * 0.072 + (strataStep - 0.5) * 0.072 * strataVis;
  r += washMod + warmWash * 0.048 - coolWash * 0.038;
  g += washMod + warmWash * 0.022 - coolWash * 0.010;
  b += washMod - warmWash * 0.040 + coolWash * 0.044;

  // Heightfield combines slab depth, planar tilt, bevel, broken strata, and internal facet shift.
  const planeTiltH = clamp01(0.5 + localX * tiltX * 0.34 + localY * tiltY * 0.38) - 0.5;
  let h =
    0.58 +
    plateElev +
    planeTiltH * 0.22 +
    facetSplit * 0.052 +
    (strataStep - 0.5) * 0.105 * strataVis +
    (broadWash - 0.5) * 0.058 +
    (brush - 0.5) * 0.042;
  h = lerp(0.20, h, bevelCurve);

  // Directional bevel highlights & cool soft undercut shadows (top-left warm light).
  const rimZone = (1 - bevelT) * (1 - creviceMask * 0.7);
  const topLeftFace = clamp01(-edgeY * 0.86 - edgeX * 0.50);
  const botRightFace = clamp01(edgeY * 0.86 + edgeX * 0.50);
  const crestBand =
    smoothstep01(creviceWidth + bevelSpan * 0.30, creviceWidth + bevelSpan * 0.70, seamEdge) *
    (1 - smoothstep01(creviceWidth + bevelSpan * 0.70, creviceWidth + bevelSpan * 1.45, seamEdge)) *
    lerp(0.45, 1.0, chipNoise);
  const warmRim = clamp01(rimZone * topLeftFace * 0.82 + crestBand * topLeftFace * 0.65);
  const coolShade = clamp01(rimZone * botRightFace * 0.68);

  r = lerp(r, 0.99, warmRim * 0.40);
  g = lerp(g, 0.95, warmRim * 0.36);
  b = lerp(b, 0.88, warmRim * 0.26);

  r = lerp(r, 0.52, coolShade * 0.46);
  g = lerp(g, 0.55, coolShade * 0.42);
  b = lerp(b, 0.62, coolShade * 0.34);

  // Sparse soft mineral flecks (muted quartz, biotite, subtle ochre specks; zero harsh stars).
  const flA = sampleCliffMineralLayer(uw, vw, 17, 21, 1303, 0.32);
  if (flA.mask > 0) {
    const a = flA.mask * 0.52 * (1 - creviceMask);
    if (flA.kind === 1) {
      r = lerp(r, 0.96, a);
      g = lerp(g, 0.93, a);
      b = lerp(b, 0.88, a);
      h += a * 0.028;
    } else if (flA.kind === 2) {
      r = lerp(r, 0.88, a * 0.78);
      g = lerp(g, 0.74, a * 0.78);
      b = lerp(b, 0.62, a * 0.78);
      h += a * 0.014;
    } else {
      r = lerp(r, 0.50, a * 0.74);
      g = lerp(g, 0.54, a * 0.70);
      b = lerp(b, 0.61, a * 0.66);
      h -= a * 0.022;
    }
  }

  // Softened cool-slate joints (moderately recessed & cool-shifted, no heavy black grout).
  if (creviceMask > 0) {
    r = lerp(r, 0.39, creviceMask * 0.80);
    g = lerp(g, 0.42, creviceMask * 0.76);
    b = lerp(b, 0.50, creviceMask * 0.68);
    h = lerp(h, 0.16, creviceMask * 0.72);
  }

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

function buildCliffSurfaceTexture(size: number): {
  mat: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
} {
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
        const [r, g, b, h] = sampleCliffRock(u, v);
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
  // flipY=true aligns normalMap Y with CanvasTexture vertical upload on cliff faces.
  const normalMap = configureRepeatTexture(heightToNormalCanvas(heights, size, 6.2, true), false);
  // Enlarge world-space motif period by 1.7x with zero extra GPU texture/shader cost.
  map.repeat.set(CLIFF_TILE_REPEAT, CLIFF_TILE_REPEAT);
  normalMap.repeat.set(CLIFF_TILE_REPEAT, CLIFF_TILE_REPEAT);
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.76, 0.76),
    vertexColors: true,
    roughness: 0.87,
    metalness: 0.02,
    side: THREE.FrontSide,
  });
  return { mat, textures: [map, normalMap] };
}

// Original seamless procedural ice surface: cool cyan-white glacial body with
// restrained diagonal frost-glint ribbons and faint crystalline subsurface grain.
export function sampleIceSurface(u: number, v: number): [number, number, number, number] {
  const uw = wrap01(u);
  const vw = wrap01(v);

  const driftX = (gradNoiseTileable(uw, vw, 2, 1409) - 0.5) * 0.06;
  const driftY = (gradNoiseTileable(uw, vw, 2, 1423) - 0.5) * 0.06;
  const wu = wrap01(uw + driftX);
  const wv = wrap01(vw + driftY);

  const broad = gradFbmTileable(wu, wv, 2, 1433);
  const crystal = gradNoiseTileable(wu, wv, 6, 1447);
  const fine = gradNoiseTileable(uw, vw, 14, 1459);

  // Periodic diagonal sheen coordinate with gentle glacial warp so glints break up naturally.
  const diag = wrap01(uw + vw + (broad - 0.5) * 0.06);
  const ribbonDist = (phase: number, center: number): number => {
    const d = Math.abs(phase - center);
    return Math.min(d, 1 - d);
  };
  const glintEnv = 0.58 + 0.42 * gradNoiseTileable(wrap01(uw + 0.19), wrap01(vw + 0.53), 2, 1471);
  const wideGlint = (1 - smoothstep01(0.025, 0.135, ribbonDist(diag, 0.24))) * 0.52 * glintEnv;
  const sharpGlint = (1 - smoothstep01(0.008, 0.044, ribbonDist(diag, 0.215))) * 0.72 * glintEnv;
  const secGlint = (1 - smoothstep01(0.014, 0.072, ribbonDist(diag, 0.73))) * 0.38 * glintEnv;
  const sheen = clamp01(wideGlint + sharpGlint * 0.72 + secGlint);

  // Subtle internal frost vein keeps close-up walkable ice tactile without stone/tile grids.
  const veinWave = Math.abs(gradNoiseTileable(wu, wv, 5, 1483) - 0.5);
  const frostVein = (1 - smoothstep01(0.01, 0.075, veinWave)) * 0.22;

  let r = 0.625 + (broad - 0.5) * 0.115 + (crystal - 0.5) * 0.055 + (fine - 0.5) * 0.025;
  let g = 0.855 + (broad - 0.5) * 0.072 + (crystal - 0.5) * 0.036 + (fine - 0.5) * 0.018;
  let b = 0.948 + (broad - 0.5) * 0.040 + (crystal - 0.5) * 0.020 + (fine - 0.5) * 0.010;
  let h = 0.44 + (broad - 0.5) * 0.14 + (crystal - 0.5) * 0.10 + (fine - 0.5) * 0.06;

  r = lerp(r, 0.91, sheen * 0.80);
  g = lerp(g, 0.98, sheen * 0.80);
  b = lerp(b, 0.996, sheen * 0.80);
  h += sheen * 0.18;

  r = lerp(r, 0.86, frostVein * 0.60);
  g = lerp(g, 0.955, frostVein * 0.60);
  b = lerp(b, 0.99, frostVein * 0.60);
  h += frostVein * 0.08;

  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

export function createStylizedMaterialSet(size = 192): StylizedMaterialSet {
  const allTextures: THREE.Texture[] = [];
  const register = (built: { mat: THREE.MeshStandardMaterial; textures: THREE.Texture[] }) => {
    allTextures.push(...built.textures);
    return built.mat;
  };

  // Grass: cool emerald lawn with blue-green shaded leaves, crisp blades, and sparse cream wildflowers
  const grass = register(
    buildSurfaceTexture(
      size,
      sampleMeadow,
      3.2,
      0.90,
      0.54,
    ),
  );

  // Sand / packed dirt: warm golden ochre drifts + occasional flat outlined pebbles
  const sand = register(
    buildSurfaceTexture(
      size,
      sampleSandPath,
      1.8,
      0.93,
      0.22,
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

  // Cliff / granite rock: painterly fractured rock slabs, broken strata, chiseled bevels, and mineral flecks
  const cliff = register(buildCliffSurfaceTexture(size));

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

  // Walkable glacial ice: bright icy cyan body, restrained directional frost glints, satin-gloss sheen
  const ice = register(
    buildSurfaceTexture(
      size,
      sampleIceSurface,
      1.8,
      0.28,
      0.20,
      0.02,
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
    ice,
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
