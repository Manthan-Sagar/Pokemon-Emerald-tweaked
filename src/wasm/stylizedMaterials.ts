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

// Each cell owns one little fan of tapered strokes. Keep the tips inside
// the cell so wrapping and mip generation never cut a blade in half.
export function sampleMeadow(u: number, v: number): [number, number, number, number] {
  const broad = fbmTileable(u, v, 3, 11);
  const fine = valueNoiseTileable(u, v, 28, 47);
  const patch = smoothstep01(0.36, 0.68, fbmTileable(u + 0.3, v + 0.2, 6, 61));
  const cols = 8;
  const cx = Math.floor(u * cols), cy = Math.floor(v * cols);
  const seed = hash2((cx % cols + cols) % cols, (cy % cols + cols) % cols, 92);
  const x = u * cols - cx - 0.39 - seed * 0.22;
  const y = (0.66 + (seed * 7 % 1) * 0.21 - (v * cols - cy)) / (0.42 + seed * 0.17);
  let blade = 0;
  if (y > 0 && y < 1 && seed > 0.26) {
    const mid = x - (seed - 0.5) * y * 0.18;
    const side = Math.abs(mid) - y * 0.33;
    const dist = Math.min(Math.abs(mid), y < 0.67 ? Math.abs(side) : 1);
    blade = (1 - smoothstep01(0.01, 0.10 * (1 - y) + 0.035, dist)) * (y - 0.32);
  }
  const l = 0.72 + broad * 0.22 + patch * 0.10 + (fine - 0.5) * 0.06;
  return [l * 0.84 + blade * 0.42, l * 1.02 + blade * 0.16,
    l * 0.74 - patch * 0.045 + blade * 0.07, broad * 0.4 + fine * 0.08 + blade * 0.11];
}

export function createStylizedMaterialSet(size = 192): StylizedMaterialSet {
  const allTextures: THREE.Texture[] = [];
  const register = (built: { mat: THREE.MeshStandardMaterial; textures: THREE.Texture[] }) => {
    allTextures.push(...built.textures);
    return built.mat;
  };

  // Grass: lush painted emerald tufts with sunlit blade contrast modulated by route/biome tint
  const grass = register(
    buildSurfaceTexture(
      size,
      sampleMeadow,
      3.0,
      0.90,
      0.55,
    ),
  );

  // Sand / packed dirt: soft drifted ripples + rounded pebble speckle
  const sand = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const broad = fbmTileable(u, v, 4, 71);
        const ripple = Math.sin((v * 10 + broad * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        const grit = valueNoiseTileable(u, v, 32, 89);
        const pebble = smoothstep01(0.76, 0.95, grit);
        const l = 0.85 + ripple * 0.045 + broad * 0.14 - pebble * 0.11;
        const h = broad * 0.3 + ripple * 0.18 + pebble * 0.13;
        return [l * 1.02, l * 0.99, l * 0.93, h];
      },
      3.2,
      0.90,
      0.38,
    ),
  );

  // Stone / cobble pavement: clean stylized rounded flagstones with subtle mortar grooves
  const stone = register(
    buildSurfaceTexture(
      size,
      (u, v) => {
        const rows = 6;
        const cols = 4;
        const ry = v * rows;
        const row = Math.floor(ry);
        const fy = ry - row;
        const rx = u * cols + (row % 2 === 1 ? 0.5 : 0);
        const col = Math.floor(rx);
        const fx = rx - col;
        const edgeX = Math.min(fx, 1 - fx) * 2;
        const edgeY = Math.min(fy, 1 - fy) * 2;
        const corner = Math.min(edgeX, edgeY);
        const mortar = corner < 0.12 ? 0 : Math.min(1, (corner - 0.12) / 0.14);
        const stoneVar = hash2(col % cols, row % rows, 131) * 0.14 - 0.07;
        const grit = fbmTileable(u, v, 12, 149) * 0.08;
        const l = mortar === 0 ? 0.68 : 0.92 + stoneVar + grit;
        return [l, l * 0.99, l * 0.97, mortar * (0.78 + grit * 2)];
      },
      5.2,
      0.86,
      0.52,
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
