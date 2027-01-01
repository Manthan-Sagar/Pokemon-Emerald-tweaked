// Small static details share the field's existing vertex buffers and materials.
export type P = [number, number, number];
export type Ink = [number, number, number];
export interface Surface {
  tri(...v: number[]): void;
}

export function triangle(s: Surface, a: P, b: P, c: P, shade: Ink, l = 1, m = 1, h = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const len = Math.hypot(x, y, z);
  if (len > 0.000001) s.tri(...a, l, ...b, m, ...c, h, x / len, y / len, z / len, ...shade, 0);
}

export function strip(s: Surface, a: P, b: P, c: P, d: P, tint: Ink, base = 1, top = 1) {
  triangle(s, a, b, c, tint, base, base, top);
  triangle(s, a, c, d, tint, base, top, top);
}

// Positive depth points out of a wall. Looking at the face, positive u
// points right regardless of which side of the building is exposed.
export function wallFrame(x: number, y: number, z: number, nx: number, nz: number) {
  return (u: number, v: number, d: number): P =>
    [x + nz * u + nx * d, y + v, z - nx * u + nz * d];
}
