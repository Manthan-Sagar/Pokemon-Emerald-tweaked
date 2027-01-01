import { strip, triangle, wallFrame, type Ink, type Surface } from './fieldGeometry';

// One continuous vault for a multi-tile threshold. The jambs and vaulted
// ceiling run back into the blocked tile behind it, leaving the path clear.
export function emitPassage(s: Surface, x: number, y: number, z: number, nx: number, nz: number,
  width: number, height: number, finish: 'wreck' | 'reef') {
  const p = wallFrame(x, y, z, nx, nz);
  const steel = finish === 'wreck';
  const w = width / 2;
  const masonry: Ink = steel ? [0.21, 0.40, 0.48] : [0.16, 0.39, 0.39];
  const rim: Ink = steel ? [0.96, 0.53, 0.15] : [0.32, 0.60, 0.51];
  const reveal: Ink = steel ? [0.047, 0.12, 0.18] : [0.056, 0.18, 0.22];
  const heightAt = height * (steel ? 0.84 : 0.76);
  const radius = Math.min(0.56, w * 0.94);
  const shape = (i: number, inset: number, depth: number) => {
    const angle = Math.min(8, Math.max(0, i - 2)) * Math.PI / 8;
    const rock = steel ? 0 : 0.038 * Math.cos(4.7 * i);
    const u = (w - inset + rock) * Math.cos(angle);
    const h = heightAt - radius;
    const v = i === 0 || i === 12 ? 0 : i === 1 || i === 11 ? h * 0.46
      : h + Math.sin(angle) * (radius + 0.08 - inset + rock);
    return p(u, v, depth);
  };
  const edge = (i: number) => {
    const step = Math.min(i, 12 - i);
    return p((i < 6 ? 1 : -1) * w * Math.min(1, (6 - step) / 3),
      [0, 0.25, 0.55, 1, 1, 1, 1][step] * height, 0);
  };
  const light = p(0, heightAt * 0.59, -0.72);
  const distance: Ink = [0.011, 0.10, 0.20];
  for (let i = 0; i < 12; i++) {
    const j = i + 1;
    const tone = steel ? 0.97 : 0.79 + 0.18 * Math.sin(i * 3.9);
    const a = shape(i, 0.039, 0.05), b = shape(j, 0.039, 0.05);
    const c = shape(i, 0.099, 0.082), d = shape(j, 0.099, 0.082);
    const e = shape(i, 0.132, -0.045), f = shape(j, 0.132, -0.045);
    const g = shape(i, 0.171, -0.60), h = shape(j, 0.171, -0.60);
    strip(s, edge(i), edge(j), b, a, masonry, 0.72, tone);
    strip(s, a, b, d, c, rim, tone, tone + 0.26);
    strip(s, c, d, f, e, masonry, 0.99, 0.49);
    strip(s, e, f, h, g, reveal, 0.80, 0.35);
    const aa = shape(i, 0.21, -0.72), bb = shape(j, 0.21, -0.72);
    strip(s, g, h, bb, aa, [0.018, 0.31, 0.36], 0.20, 0.87);
    triangle(s, aa, bb, light, distance, 0.66, 0.66, 3.1);
  }
  triangle(s, shape(12, 0.21, -0.72), shape(0, 0.21, -0.72), light, distance, 0.16, 0.16, 3.1);
  strip(s, p(-w, 0.009, 0.09), p(w, 0.009, 0.09), p(w, 0.016, -0.72), p(-w, 0.016, -0.72), masonry, 0.94, 0.1);
  if (steel) {
    for (const sign of [-1, 1]) {
      for (const level of [0.20, 0.56, 0.92]) {
        const u = sign * (w - 0.068);
        strip(s, p(u - 0.018, level, 0.086), p(u + 0.018, level, 0.086),
          p(u + 0.018, level + 0.04, 0.086), p(u - 0.018, level + 0.04, 0.086), reveal);
      }
    }
  }
  // Small points of reflected light staggered through the opening.
  for (let i = 0; i < 6; i++) {
    const u = (w - 0.24) * 0.77 * Math.cos(5.6 * i);
    const v = 0.27 + i * 0.138, d = -0.4 - 0.17 * Math.sin(i * 7);
    const r = 0.009 + (i % 3) * 0.005;
    strip(s, p(u, v - r, d), p(u + r, v, d), p(u, v + r, d), p(u - r, v, d),
      [0.24, 1.23, 1.15], 0.46, 1.53);
  }
}
