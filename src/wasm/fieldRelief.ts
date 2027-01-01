// A corner belongs to all adjacent tiles. Sharing its height keeps the top
// pool, the falling sheet, and the riverbank together at every camera angle.
type Cell = { beh: number; isWater: boolean; kind?: string; overWater?: boolean };
const poolCell = (c?: Cell) => !!c && (c.isWater || c.overWater || c.kind === 'seaRock') && c.beh !== WATERFALL;
export interface FieldRelief {
  width: number;
  height: number;
  rise: Float32Array;
}

export const WATERFALL = 0x13;
export function fallRise(length: number) {
  return Math.min(3.8, length * 0.82);
}

export function buildFieldRelief(width: number, height: number, cells: readonly Cell[]): FieldRelief | undefined {
  if (!cells.some(c => c.beh === WATERFALL)) return;
  const stride = width + 1;
  const rise = new Float32Array(stride * (height + 1));
  const wet = new Uint8Array(rise.length);
  const pool = new Set<number>();
  const falls: { x: number; endX: number; z: number; endZ: number; lift: number }[] = [];
  const pin = (i: number, value: number) => {
    rise[i] = Math.max(rise[i], value);
    wet[i] = 1;
  };
  const poolTile = (i: number, value: number) => {
    const a = i + Math.floor(i / width);
    pin(a, value); pin(a + 1, value); pin(a + stride, value); pin(a + stride + 1, value);
  };

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.beh !== WATERFALL) {
      if (poolCell(c)) poolTile(i, 0);
      continue;
    }
    if (i >= width && cells[i - width].beh === WATERFALL) continue;
    const x = i % width, z = Math.floor(i / width);
    let endZ = z + 1;
    while (endZ < height && cells[endZ * width + x].beh === WATERFALL) endZ++;
    const last = falls[falls.length - 1];
    if (last && last.endX === x && last.z === z && last.endZ === endZ) last.endX++;
    else falls.push({ x, endX: x + 1, z, endZ, lift: fallRise(endZ - z) });
  }

  // Falls flow south. Work upstream so the base of an upper fall can sit
  // on the raised pool of the next one, including beneath a bridge.
  for (const { x, endX, z, endZ, lift } of falls.reverse()) {
    let base = 0;
    for (let col = x; col <= endX; col++) base = Math.max(base, rise[endZ * stride + col]);
    // Only the connected upstream pool is lifted. A lake beside a waterfall
    // or an ocean around an island must not turn into a sloping plane.
    pool.clear();
    const visit = (i: number) => {
      if (poolCell(cells[i])) pool.add(i);
    };
    for (let col = x; col < endX; col++) visit((z - 1) * width + col);
    let wrapsAround = false;
    for (const i of pool) {
      if (i >= endZ * width + x && i < endZ * width + endX) { wrapsAround = true; break; }
      if (i % width !== 0) visit(i - 1);
      if (i % width !== width - 1) visit(i + 1);
      visit(i - width); visit(i + width);
    }
    if (!wrapsAround) for (const i of pool) poolTile(i, base + lift);
    for (let row = z; row <= endZ; row++) {
      const heightHere = base + lift * (endZ - row) / (endZ - z);
      for (let col = x; col <= endX; col++) pin(row * stride + col, heightHere);
    }
  }

  // Start each dry bank at the level of its nearest water, then smooth the
  // divides. Starting at sea level gives the upper pool an artificial hump
  // and forces a path above a waterfall to climb toward the drop.
  const queue = new Int32Array(rise.length);
  const seen = new Uint8Array(wet);
  let head = 0, tail = 0;
  for (let i = 0; i < wet.length; i++) if (wet[i]) queue[tail++] = i;
  const extend = (from: number, to: number) => {
    if (seen[to]) return;
    seen[to] = 1;
    rise[to] = rise[from];
    queue[tail++] = to;
  };
  while (head < tail) {
    const i = queue[head++];
    if (i >= stride) extend(i, i - stride);
    if (i + stride < rise.length) extend(i, i + stride);
    if (i % stride !== 0) extend(i, i - 1);
    if (i % stride !== width) extend(i, i + 1);
  }
  const next = new Float32Array(rise);
  for (let pass = 0; pass < 36; pass++) {
    for (let z = 0; z <= height; z++) for (let x = 0; x <= width; x++) {
      const i = z * stride + x;
      if (wet[i]) continue;
      next[i] = 0.25 * (rise[x ? i-1 : i] + rise[x < width ? i+1 : i]
        + rise[z ? i-stride : i] + rise[z < height ? i+stride : i]);
    }
    rise.set(next);
  }
  return { width, height, rise };
}

export function fieldLiftAt(field: FieldRelief | undefined, x: number, z: number): number {
  if (!field) return 0;
  const { width, height, rise } = field;
  const gx = Math.max(0, Math.min(width, x)), gz = Math.max(0, Math.min(height, z));
  const tx = Math.min(width - 1, Math.floor(gx)), tz = Math.min(height - 1, Math.floor(gz));
  const stride = width + 1, i = tz * stride + tx;
  const u = gx - tx, v = gz - tz;
  // Same SW to NE diagonal as the ground buffer.
  return u + v <= 1
    ? (1 - u - v) * rise[i] + u * rise[i + 1] + v * rise[i + stride]
    : (u + v - 1) * rise[i + stride + 1] + (1 - v) * rise[i + 1] + (1 - u) * rise[i + stride];
}

export function liftMesh(field: FieldRelief, data: Float32Array, stride: number) {
  for (let i = 0; i < data.length; i += stride) {
    data[i + 1] += fieldLiftAt(field, data[i], data[i + 2]);
  }
  // Reorient horizontal faces on the newly sloping banks. Preserve the
  // authored smooth normals on plants and the bevels on the cliff faces.
  for (let i = 0; i < data.length; i += 3 * stride) {
    const j = i + stride, k = j + stride;
    if (data[i + 4] !== 1 || data[j + 4] !== 1 || data[k + 4] !== 1) continue;
    const uY = data[j + 1] - data[i + 1], vY = data[k + 1] - data[i + 1];
    if (!uY && !vY) continue;
    const uX = data[j] - data[i], uZ = data[j + 2] - data[i + 2];
    const vX = data[k] - data[i], vZ = data[k + 2] - data[i + 2];
    const x = uY * vZ - uZ * vY, y = uZ * vX - uX * vZ, z = uX * vY - uY * vX;
    if (y <= 0) continue;
    const length = Math.hypot(x, y, z);
    for (let p = i; p <= k; p += stride) {
      data[p + 3] = x / length;
      data[p + 4] = y / length;
      data[p + 5] = z / length;
    }
  }
}
