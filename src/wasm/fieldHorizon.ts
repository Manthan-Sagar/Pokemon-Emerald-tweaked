// Only the terrain inside the live grid participates in navigation. Extend
// the outermost edge to the fog distance using the same ground and water
// materials. Connected map strips inside the grid always take precedence.
type Point = [number, number, number];
type Tint = [number, number, number];
type EdgeCell = {
  y: number;
  water: boolean;
  sand: boolean;
  tint: Tint;
  tile: number;
};

interface HorizonSink {
  ground(a: Point, b: Point, c: Point, d: Point, sand: boolean, tint: Tint): void;
  water(a: Point, b: Point, c: Point, d: Point, tile: number): void;
  bank(a: Point, b: Point, c: Point, normal: Point): void;
  grove(x: number, y: number, z: number, size: number, seed: number): void;
}

function hash(i: number) {
  const k = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  const h = Math.imul(k ^ (k >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The four sides have a common clockwise winding and share corner positions
// at every radius. No overlapping corner planes or gaps on rectangular maps.
export function emitFieldHorizon(
  w: number, h: number, edge: (x: number, z: number) => EdgeCell, sink: HorizonSink,
) {
  if (w < 1 || h < 1) return;
  const perimeter: { x: number; z: number; cell: EdgeCell }[] = [];
  for (let x = 0; x < w; x++) perimeter.push({ x, z: 0, cell: edge(x, 0) });
  for (let z = 0; z < h; z++) perimeter.push({ x: w, z, cell: edge(w-1, z) });
  for (let x = w; x > 0; x--) perimeter.push({ x, z: h, cell: edge(x-1, h-1) });
  for (let z = h; z > 0; z--) perimeter.push({ x: 0, z, cell: edge(0, z-1) });
  const count = perimeter.length;
  const project = (i: number, distance: number): Point => {
    const { x, z, cell } = perimeter[i];
    const prev = perimeter[(i + count - 1) % count].cell;
    const px = x + distance * (2*x/w-1);
    const pz = z + distance * (2*z/h-1);
    if (prev.water || cell.water) return [px, -0.09, pz];
    const roll = 0.58 + 0.28 * Math.sin(px*0.39+pz*0.13) + 0.24 * Math.cos(pz*0.64-px*0.22);
    const lift = Math.min(distance*distance*0.019, 2.3);
    return [px, (prev.y + cell.y)*0.5 + roll*lift, pz];
  };
  let ring = perimeter.map(({x,z,cell}): Point => [x,cell.y,z]);
  for (const distance of [1.5, 4, 8, 14, 24, 42]) {
    const next = perimeter.map((_, i) => project(i, distance));
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const {cell} = perimeter[i];
      const a = ring[i], d = next[i], c = next[j];
      const b: Point = distance === 1.5 ? [ring[j][0], cell.y, ring[j][2]] : ring[j];
      if (cell.water) sink.water(a,b,c,d,cell.tile);
      else sink.ground(a,b,c,d,cell.sand,cell.tint);
      if (distance === 1.5 && b[1] !== ring[j][1]) {
        const dx = c[0]-b[0], dz = c[2]-b[2];
        const length = Math.hypot(dx,dz);
        const sign = Math.sign(b[1]-ring[j][1]);
        const normal: Point = [-dz*sign/length,0,dx*sign/length];
        sink.bank(b,ring[j],c,normal);
      }
      // A broken canopy behind inland edges leaves sight lines along the
      // coast. Broad crowns, with no imitation buildings or usable paths.
      if (cell.water || cell.sand || (distance !== 8 && distance !== 14)) continue;
      const seed = hash(Math.imul(i+1, 18271) + distance*31847);
      if (seed < (distance === 8 ? 0.48 : 0.29)) continue;
      const r = 0.32 + 0.36*hash(i+8341);
      sink.grove(d[0]+(c[0]-d[0])*r, d[1]+(c[1]-d[1])*r,
        d[2]+(c[2]-d[2])*r, 1.1+hash(i+513*distance)*1.25, seed);
    }
    ring = next;
  }
}
