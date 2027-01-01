import { strip, triangle, type Ink, type P, type Surface } from './fieldGeometry';

type Cell = { kind: string; surfaceY: number; isWater: boolean; overWater?: boolean };
type Corner = { foot: P; base: P; wall: P; rim: P; top: P };
const earth: Ink = [0.525, 0.339, 0.235];
const granite: Ink = [0.51, 0.475, 0.42];
const clay: Ink = [0.716, 0.373, 0.177];
const slate: Ink = [0.324, 0.36, 0.444];
const turf: Ink = [0.258, 0.589, 0.14];

// Every exposed side samples the same column of vertices at a shared
// corner. Convex corners turn in toward the ridge, long banks bow a little,
// and a solid interior needs only the cap, with no hidden vertical faces.
export function cliffBuilder(cells: readonly Cell[], w: number, h: number, hash: (x:number,z:number) => number,
  coast: boolean, dry: boolean, volcanic: boolean) {
  const joins: Array<Corner | undefined> = new Array((w+1)*(h+1));
  const at = (x:number,z:number) => x >= 0 && x < w && z >= 0 && z < h ? cells[z*w+x] : undefined;
  const column = (x:number,z:number): Corner => {
    const index = z*(w+1)+x;
    const old = joins[index];
    if (old) return old;
    let dx=0, dz=0, minY=0, maxY=0;
    for (const u of [-1,1]) for (const v of [-1,1]) {
      const c = at(x+(u-1)/2,z+(v-1)/2);
      if (!c) continue;
      if (c.kind === 'cliff') { dx += u; dz += v; }
      minY = Math.min(minY, c.isWater || c.overWater ? -0.12 : c.surfaceY);
      maxY = Math.max(maxY, Math.min(0.52,c.surfaceY));
    }
    dx = Math.sign(dx);
    dz = Math.sign(dz);
    const t = hash(x+9,z-54), q = hash(x+83,z+2);
    const ridge = 0.875 + 0.27*t + 0.095*Math.cos(0.71*x-0.44*z) + maxY;
    const p = (inset:number,y:number): P => [x+dx*inset,y,z+dz*inset];
    const corner: Corner = {
      foot: p(0,minY-0.09),
      base: p(0.019+q*0.043,0.12+0.14*t),
      wall: p(0.044+q*0.13,ridge-0.257+0.064*q),
      rim: p(0.155+t*0.099,ridge-0.082),
      top: p(0.194+t*0.093,ridge),
    };
    joins[index] = corner;
    return corner;
  };
  const stone = volcanic ? slate : dry ? clay : coast ? granite : earth;
  return (rock: Surface, grass: Surface, x:number,z:number, color:Ink) => {
    const seed = hash(x+7,z+201);
    const mix = Math.min(0.30,0.16+seed*0.1);
    const tint: Ink = [stone[0]*(1-mix)+color[0]*mix, stone[1]*(1-mix)+color[1]*mix, stone[2]*(1-mix)+color[2]*mix];
    const corners = [column(x,z+1),column(x+1,z+1),column(x+1,z),column(x,z)];
    const wild = !dry && !coast && !volcanic;
    const cap = wild ? grass : rock;
    const capColor = wild ? turf : tint;
    for (let side=0; side<4; side++) {
      const nx = [0,1,0,-1][side], nz = [1,0,-1,0][side];
      if (at(x+nx,z+nz)?.kind === 'cliff') continue;
      const a = corners[side], b = corners[(side+1)%4];
      strip(rock,a.foot,b.foot,b.base,a.base,tint,0.43,0.91,0.67);
      strip(rock,a.base,b.base,b.wall,a.wall,tint,0.87,1.08,0.67);
      strip(rock,a.wall,b.wall,b.rim,a.rim,tint,0.97,1.25,0.67);
      strip(cap,a.rim,b.rim,b.top,a.top,capColor,0.65,1.11,0.67);
      if (wild && (seed + 0.21*side)%1 < 0.56) {
        // Clumps of moss taper down from the grass line. Their two
        // endpoints follow the lip, even where the bank changes height.
        const point = (t:number,f:number): P => {
          const l = a.rim, r = b.rim, u = a.wall, v = b.wall;
          return [l[0]*(1-t)*(1-f)+r[0]*t*(1-f)+(u[0]*(1-t)+v[0]*t)*f+nx*0.012,
            (l[1]*(1-t)+r[1]*t)*(1-f)+(u[1]*(1-t)+v[1]*t)*f,
            l[2]*(1-t)*(1-f)+r[2]*t*(1-f)+(u[2]*(1-t)+v[2]*t)*f+nz*0.012];
        };
        const start = 0.06+seed*0.43;
        for (let i=0; i<4; i++) {
          const u = start+0.086*i;
          triangle(grass,point(u,0),point(u+0.046,0.33+hash(x+i,z+side)*0.6),point(u+0.117,0),
            turf,0.89,0.57,1.02,0.4);
        }
      }
    }
    strip(cap,corners[0].top,corners[1].top,corners[2].top,corners[3].top,capColor,1.05,1.07,0.67);
  };
}

// Low terrace steps have a stone core even when the upper ground is lawn.
export function terrace(s: Surface, x0:number,z0:number,x1:number,z1:number, bottom:number,top:number,
  grass: boolean, sand: boolean, coastal: boolean) {
  const stone = coastal ? granite : sand ? clay : earth;
  const edge = Math.max(bottom,top-0.052);
  if (edge > bottom) strip(s,[x0,bottom,z0],[x1,bottom,z1],[x1,edge,z1],[x0,edge,z0],stone,0.48,1,0.42);
  strip(s,[x0,edge,z0],[x1,edge,z1],[x1,top,z1],[x0,top,z0],grass ? turf : stone,0.74,1.19,0.42);
}
