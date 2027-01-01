// Small static details share the field's existing vertex buffers and materials.
export type P = [number, number, number];
export type Ink = [number, number, number];
export interface Surface {
  tri(...v: number[]): void;
}

export function triangle(s: Surface, a: P, b: P, c: P, shade: Ink, l = 1, m = 1, h = 1, uv = 0) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const len = Math.hypot(x, y, z);
  if (len > 0.000001) s.tri(...a, l, ...b, m, ...c, h, x / len, y / len, z / len, ...shade, uv);
}

export function strip(s: Surface, a: P, b: P, c: P, d: P, tint: Ink, base = 1, top = 1, uv = 0) {
  triangle(s, a, b, c, tint, base, base, top, uv);
  triangle(s, a, c, d, tint, base, top, top, uv);
}

// Positive depth points out of a wall. Looking at the face, positive u
// points right regardless of which side of the building is exposed.
export function wallFrame(x: number, y: number, z: number, nx: number, nz: number) {
  return (u: number, v: number, d: number): P =>
    [x + nz * u + nx * d, y + v, z - nx * u + nz * d];
}

export type Frame = (u: number, v: number, d: number) => P;

export function block(s: Surface, p: Frame, l: number, b: number, back: number,
  r: number, h: number, front: number, ink: Ink) {
  const a = p(l,b,front), c = p(r,b,front), d = p(r,b,back), e = p(l,b,back);
  const f = p(l,h,front), g = p(r,h,front), j = p(r,h,back), k = p(l,h,back);
  strip(s, a,c,g,f, ink, 0.64, 0.92);
  strip(s, c,d,j,g, ink, 0.63, 0.86);
  strip(s, d,e,k,j, ink, 0.64, 0.92);
  strip(s, e,a,f,k, ink, 0.63, 0.86);
  strip(s, f,g,j,k, ink, 1.08, 1.08);
  strip(s, e,d,c,a, ink, 0.48, 0.48);
}

// Rounded outline with a narrow bevel catching the light around the top.
// Radius and bevel are local distances, so wide and short pieces can join.
export function rounded(s: Surface, p: Frame, l: number, b: number, back: number,
  r: number, h: number, front: number, radius: number, ink: Ink, bevel = 0.012) {
  const size = Math.min(radius,(r-l)*0.49,(front-back)*0.49);
  const lip = Math.min(bevel,size*0.91,(h-b)*0.5);
  const ring = (v: number, rad: number): P[] => {
    const pts: P[] = [];
    for (const u of [0,1,2,3]) {
      const x = u===0 || u===3 ? r-size : l+size;
      const z = u<2 ? front-size : back+size;
      for (let i=0; i<=2; i++) {
        const t = (u*2+i)*Math.PI/4;
        pts.push(p(x+Math.cos(t)*rad, v, z+Math.sin(t)*rad));
      }
    }
    return pts;
  };
  const foot = ring(b,size), rim = ring(h-lip,size), top = ring(h,size-lip);
  const low = p((l+r)/2,b,(front+back)/2), high = p((l+r)/2,h,(front+back)/2);
  for (let i=0; i<12; i++) {
    const j = (i+1)%12;
    strip(s,foot[j],foot[i],rim[i],rim[j],ink,0.67,0.96);
    strip(s,rim[j],rim[i],top[i],top[j],ink,1.04,1.16);
    triangle(s,high,top[j],top[i],ink,1.08,1.08,1.08);
    triangle(s,low,foot[i],foot[j],ink,0.51,0.51,0.51);
  }
}

// Tapered round timber, rails and bindings. Construct a ring normal to
// the actual axis so the cross section stays round on sloping spans.
export function pole(s: Surface, a: P, b: P, ra: number, rb: number, ink: Ink, sides = 6, caps = true) {
  const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2], len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  const x = dx/len, y = dy/len, z = dz/len;
  const span = Math.hypot(x, z);
  const ux = span > 1e-6 ? z/span : 1, uz = span > 1e-6 ? -x/span : 0;
  const vx = y * uz, vy = z * ux - x * uz, vz = -y * ux;
  const ring = (i: number, center: P, radius: number): P => {
    const th = (i + 0.5) * 2 * Math.PI / sides;
    const u = Math.cos(th)*radius, v = Math.sin(th)*radius;
    return [center[0]+ux*u+vx*v, center[1]+vy*v, center[2]+uz*u+vz*v];
  };
  let left = ring(0,a,ra), right = ring(0,b,rb);
  for (let i=1; i<=sides; i++) {
    const l = ring(i,a,ra), r = ring(i,b,rb);
    strip(s, left,l,r,right, ink, 0.88, 1.04);
    if (caps) {
      triangle(s, left,a,l, ink, 1, 0.77, 1);
      triangle(s, right,r,b, ink, 1.12, 1.12, 0.82);
    }
    left = l;
    right = r;
  }
}
