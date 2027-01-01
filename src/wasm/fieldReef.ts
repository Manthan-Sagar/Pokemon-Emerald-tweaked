// Original small-scale field geometry. The faces join the existing static
// buffers so a reef does not add any extra draw calls or texture assets.
type P = [number, number, number];
type Ink = [number, number, number];
interface Surface {
  tri(...v: number[]): void;
}

function triangle(s: Surface, a: P, b: P, c: P, shade: Ink, l = 1, m = 1, h = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const len = Math.hypot(x, y, z);
  if (len > 0.000001) s.tri(...a, l, ...b, m, ...c, h, x / len, y / len, z / len, ...shade, 0);
}

function strip(s: Surface, a: P, b: P, c: P, d: P, tint: Ink, base = 1, top = 1) {
  triangle(s, a, b, c, tint, base, base, top);
  triangle(s, a, c, d, tint, base, top, top);
}

// Place the face in the local coordinate system of an exposed wall. A
// raised bronze ring, shadowed inner rim and inset glass give depth even
// when standing beside a porthole and looking along the wall.
export function emitHullPlate(s: Surface, x: number, z: number, nx: number, nz: number, height: number, window: boolean) {
  const p = (u: number, y: number, d: number): P => [x + nz * u + nx * d, y, z - nx * u + nz * d];
  const steel: Ink = [0.26, 0.43, 0.52], teal: Ink = [0.068, 0.18, 0.27];
  const brass: Ink = [0.97, 0.54, 0.16], shade: Ink = [0.062, 0.14, 0.22];
  const band = (l: number, r: number, low: number, high: number, d: number, tint: Ink) =>
    strip(s, p(l, low, d), p(r, low, d), p(r, high, d), p(l, high, d), tint, 0.63, 1.05);
  band(-0.5, 0.5, 0, height, 0, steel);
  band(-0.5, 0.5, 0, 0.44, 0.006, teal);
  for (const y of [0.10, 0.39, height - 0.17]) {
    band(-0.5, 0.5, y, y + 0.077, 0.032, shade);
    band(-0.5, 0.5, y + 0.06, y + 0.08, 0.034, steel);
  }
  for (const side of [-1, 1]) {
    const u = 0.463 * side;
    band(u - 0.037, u + 0.037, 0, height, 0.04, teal);
    band(u - 0.025, u + 0.025, 0, height, 0.043, steel);
    for (const h of [0.24, 0.61, 1.38, 1.72]) band(u - 0.018, u + 0.018, h, h + 0.036, 0.046, brass);
  }
  if (!window) return;
  const rim = (i: number, r: number, d: number) =>
    p(Math.cos(i * Math.PI / 8) * r, 1.06 + Math.sin(i * Math.PI / 8) * r, d);
  for (let i = 0; i < 16; i++) {
    const j = i + 1;
    strip(s, rim(i, 0.344, 0.001), rim(j, 0.344, 0.001), rim(j, 0.32, 0.075), rim(i, 0.32, 0.075), shade);
    strip(s, rim(i, 0.32, 0.075), rim(j, 0.32, 0.075), rim(j, 0.26, 0.085), rim(i, 0.26, 0.085), brass, 0.71, 1.14);
    strip(s, rim(i, 0.26, 0.085), rim(j, 0.26, 0.085), rim(j, 0.24, 0.042), rim(i, 0.24, 0.042), shade);
    triangle(s, rim(i, 0.24, 0.042), rim(j, 0.24, 0.042), p(0, 1.06, 0.043),
      [0.074, 0.71, 0.94], 0.6 + Math.sin(i * Math.PI / 8) * 0.46, 0.6 + Math.sin(j * Math.PI / 8) * 0.46, 0.95);
  }
  for (const u of [-0.13, -0.049]) {
    strip(s, p(u, 1.032, 0.048), p(u + 0.032, 1.032, 0.048),
      p(u + 0.122, 1.224, 0.048), p(u + 0.09, 1.224, 0.048), [0.83, 1, 1]);
  }
}

export function emitKelp(s: Surface, x: number, y: number, z: number, seed: number, scale: number) {
  for (let i = 0; i < 7; i++) {
    const a = seed * 21 + i * 2.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const tint: Ink = i % 2 ? [0.13, 0.67, 0.29] : [0.036, 0.55, 0.43];
    const point = (t: number, side: number): P => {
      const r = (0.082 + t * (0.07 + 0.023 * i)) * scale;
      const u = scale * side * (0.023 + 0.037 * Math.sin(Math.PI * t));
      return [x + dx * r + dz * u + 0.044 * Math.sin(6 * t + a) * scale,
        y + scale * (0.82 - i * 0.068) * t, z + dz * r - dx * u];
    };
    for (let j = 0; j < 3; j++) {
      const t = j / 4, next = (j + 1) / 4;
      const a = point(t, -1), b = point(t, 1), c = point(next, 1), d = point(next, -1);
      strip(s, a, b, c, d, tint, 0.28 + t, 0.28 + next);
      strip(s, b, a, d, c, tint, 0.28 + t, 0.28 + next);
    }
    const left = point(0.75, -1), right = point(0.75, 1), tip = point(1, 0);
    triangle(s, left, right, tip, tint, 1.03, 1.03, 1.34);
    triangle(s, right, left, tip, tint, 1.03, 1.03, 1.34);
  }
}

export function emitCoral(s: Surface, x: number, y: number, z: number, seed: number) {
  const tint: Ink = seed < 0.38 ? [0.89, 0.21, 0.25] : seed < 0.7 ? [0.97, 0.47, 0.15] : [0.54, 0.34, 0.90];
  for (let i = 0; i < 5; i++) {
    const a = seed * 15 + i * Math.PI * 0.4;
    const h = 0.24 + 0.13 * Math.sin(3 * a + seed);
    const pipe = (j: number, t: number, r: number): P => {
      const span = 0.046 + t * 0.095, b = j * Math.PI / 3;
      return [x + Math.cos(a) * span + r * Math.cos(b), y + t * h,
        z + Math.sin(a) * span + r * Math.sin(b)];
    };
    for (let j = 0; j < 6; j++) {
      const left = pipe(j, 1, 0.049), right = pipe(j + 1, 1, 0.049);
      strip(s, pipe(j + 1, 0, 0.036), pipe(j, 0, 0.036), left, right, tint, 0.32, 1.03);
      strip(s, right, left, pipe(j, 1, 0.029), pipe(j + 1, 1, 0.029), tint, 1.22, 1.63);
      triangle(s, pipe(j + 1, 1, 0.029), pipe(j, 1, 0.029), pipe(0, 0.83, 0), tint, 0.63, 0.63, 0.1);
    }
  }
}
