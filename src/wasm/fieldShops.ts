import { block, pole, rounded, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';
import { cream, honey, oak, walnut } from './fieldJoinery';

const porcelain: Ink = [1,0.963,0.874];
const frosted: Ink = [0.55,0.80,0.84];
const dark: Ink = [0.042,0.12,0.194];
const sky: Ink = [0.123,0.6,0.867];
const marine: Ink = [0.05,0.31,0.59];
const shell: Ink = [1.07,0.245,0.16];
const spruce: Ink = [0.067,0.538,0.409];
const gold: Ink = [1.22,0.692,0.121];
const navy: Ink = [0.053,0.196,0.361];
const plum: Ink = [0.491,0.236,0.676];
const cartons = [shell,marine,gold,plum,spruce,sky];
const binding = [spruce,navy,honey,shell,oak,plum,marine];

// The wall racks face south. Doubled gondolas face both aisles, while
// single racks against the eastern wall show stock on their west side.
export function shelfDirection(mt: number) {
  switch (mt) {
    case 0x22b: case 0x233: case 0x23b: case 0x2aa: case 0x2b2: return -1;
    case 0x22c: case 0x234: case 0x23c: case 0x2ab: case 0x2b3: return 1;
    default: return 0;
  }
}

function stockedRow(s: Surface, p: Frame, v: number, n: number) {
  const tint = cartons[n%cartons.length];
  for (let j=0; j<4; j++) {
    const u = (j-1.5)*0.203;
    const shade = j===3 || (j===2 && n%3===2) ? cartons[(n+1)%cartons.length] : tint;
    const h = n%3===0 ? 0.217 : 0.252;
    if (n%4===1) {
      pole(s,p(u,v,0.148),p(u,v+0.179,0.148),0.073,0.073,shade,7,false);
      pole(s,p(u,v+0.178,0.148),p(u,v+0.213,0.148),0.073,0.042,shade,7,false);
      pole(s,p(u,v+0.21,0.148),p(u,v+0.25,0.148),0.048,0.048,porcelain,7);
      pole(s,p(u,v+0.049,0.148),p(u,v+0.118,0.148),0.076,0.076,cream,7,false);
    } else {
      block(s,p,u-0.088,v,-0.031,u+0.088,v+h,0.254,shade);
      block(s,p,u-0.087,v+h-0.049,0.253,u+0.087,v+h-0.022,0.256,porcelain);
      const a = v+h*0.44;
      strip(s,p(u,a-0.038,0.258),p(u+0.038,a,0.258),p(u,a+0.038,0.258),p(u-0.038,a,0.258),cream);
    }
  }
}

export function shelf(s: Surface, x: number, y: number, z: number, mt: number, shop: boolean) {
  const nx = shop ? shelfDirection(mt) : 0;
  const p = wallFrame(x+0.5,y,z+0.5,nx,nx ? 0 : 1);
  const short = nx!==0, rows = short ? 3 : 4, height = 0.112+0.34*rows;
  const base = shop ? navy : oak;
  const rim = shop ? porcelain : honey;
  const back = short ? -0.495 : -0.425;
  block(s,p,-0.494,0.034,back,0.494,height,-0.09,shop ? dark : walnut);
  block(s,p,-0.498,0,back,0.498,0.135,0.337,base);
  for (const u of [-0.464,0.464]) {
    block(s,p,u-0.03,0.117,back,u+0.03,height,0.299,base);
    block(s,p,u-0.029,0.135,0.293,u+0.029,height,0.319,rim);
  }
  for (let i=0; i<rows; i++) {
    const n = (x*7+z*11+3*i)%61, v = 0.101+i*0.34;
    block(s,p,-0.441,v,-0.128,0.441,v+0.044,0.32,rim);
    if (shop) {
      stockedRow(s,p,v+0.044,n);
      block(s,p,-0.428,v+0.006,0.319,0.428,v+0.033,0.327,sky);
      block(s,p,-0.092,v-0.009,0.325,0.092,v+0.042,0.335,gold);
    } else {
      for (let j=0; j<8; j++) {
        const a = -0.415+j*0.104, top=v+0.262+0.014*((n+j*3)%5);
        const ink = binding[(n+3*j)%binding.length];
        block(s,p,a,v+0.044,-0.039,a+0.092,top,0.226,ink);
        block(s,p,a+0.005,top-0.052,0.225,a+0.087,top-0.036,0.229,cream);
      }
    }
  }
  rounded(s,p,-0.499,height-0.013,back,0.499,height+0.061,0.36,0.062,rim);
  block(s,p,-0.433,height-0.039,0.28,0.433,height+0.037,0.361,shop?marine:oak);
  if (shop) block(s,p,-0.419,height-0.024,0.36,0.419,height-0.009,0.364,frosted);
}

export interface CounterCell { mt: number; col: number; propKind: string | null; beh: number }

export function retailCorner(mt: number) {
  return mt===0x320 || mt===0x242 || mt===0x2de || mt===0x2d1;
}

function till(s: Surface,p: Frame,v: number) {
  rounded(s,p,-0.249,v,-0.206,0.222,v+0.1,0.227,0.035,porcelain);
  block(s,p,-0.161,v+0.058,-0.138,0.17,v+0.257,-0.024,dark);
  block(s,p,-0.139,v+0.128,-0.027,0.14,v+0.237,-0.018,[0.17,0.987,0.864]);
  for (let i=0; i<4; i++) block(s,p,-0.11+i*0.055,v+0.153,-0.019,-0.076+i*0.055,v+0.215,-0.014,navy);
  for (let i=0;i<3;i++) block(s,p,-0.13,v+0.099,0.021+i*0.051,0.144,v+0.113,0.054+i*0.051,marine);
}

export function counter(s: Surface, cells: CounterCell[], w: number, x: number, y: number, z: number, key: string) {
  const center = key==='pokemon_center', shop = key==='shop';
  const accent = center ? shell : shop ? marine : spruce;
  const cell = cells[z*w+x];
  const joins = (dx:number,dz:number) => {
    const c = x+dx>=0 && x+dx<w && cells[(z+dz)*w+x+dx];
    return !!c && c.col && c.propKind==='counter';
  };
  const wJoin = joins(-1,0), eJoin = joins(1,0), nJoin = joins(0,-1), sJoin = joins(0,1);
  const left = wJoin ? -0.5 : -0.419, right = eJoin ? 0.5 : 0.419;
  const back = nJoin ? -0.5 : -0.379, front = sJoin ? 0.5 : 0.379;
  const p = wallFrame(x+0.5,y,z+0.5,0,1);
  const h = center ? 0.365 : shop ? 0.455 : 0.403;
  const edge = (a:number) => Math.abs(a)===0.5 ? a : a+Math.sign(a)*0.048;
  block(s,p,left,0,back,right,0.068,front,dark);
  block(s,p,left,0.068,back,right,h-0.064,front,center ? porcelain : frosted);
  block(s,p,edge(left),h-0.112,edge(back),edge(right),h-0.045,edge(front),accent);
  block(s,p,edge(left),h-0.045,edge(back),edge(right),h,edge(front),porcelain);
  if (shop) {
    block(s,p,left,h-0.005,back,right,h+0.007,front,[0.31,0.777,0.86]);
    for (const side of [-1,1]) {
      const u=0.125*side;
      strip(s,p(u-0.208,h+0.009,0.272),p(u-0.103,h+0.009,0.272),
        p(u+0.212,h+0.009,-0.272),p(u+0.106,h+0.009,-0.272),frosted);
    }
    if (cell.mt===0x242 || cell.mt===0x2a5 || cell.mt===0x29e && !wJoin && eJoin) till(s,p,h+0.012);
  }
  if (center) {
    if (cell.mt===0x205) {
      // A leaf medallion on the service side, below the attendant's face.
      block(s,p,-0.239,0.044,front-0.01,0.239,h-0.029,front+0.058,shell);
      for (const a of [-1,1]) {
        const l = p(0,0.117,front+0.06), t=p(0.124*a,0.271,front+0.06);
        const b=p(0.014*a,0.238,front+0.06), c=p(0.113*a,0.131,front+0.06);
        if (a>0) strip(s,l,c,t,b,cream); else strip(s,l,b,t,c,cream);
      }
    } else if (cell.mt===0x258||cell.mt===0x259) {
      pole(s,p(0,h,0),p(0,h+0.045,0),0.194,0.217,dark,12);
      pole(s,p(0,h+0.045,0),p(0,h+0.171,0),0.207,0.175,shell,12);
      pole(s,p(0,h+0.169,0),p(0,h+0.202,0),0.176,0.145,cream,12);
    } else if (cell.mt===0x25b) {
      till(s,p,h);
    } else if (cell.mt===0x22a||cell.mt===0x22b) {
      rounded(s,p,-0.431,h,-0.278,0.431,h+0.24,0.314,0.098,dark);
      rounded(s,p,-0.456,h+0.211,-0.303,0.456,h+0.288,0.342,0.113,porcelain);
      for (const a of [-0.24,0,0.24]) {
        pole(s,p(a,h+0.285,0.051),p(a,h+0.331,0.051),0.106,0.088,marine,10);
        pole(s,p(a,h+0.33,0.051),p(a,h+0.366,0.051),0.09,0.072,[0.47,1.31,1.42],10);
      }
    }
  }
}

// Large wall-mounted panel behind a staffed service desk. Keep all of the
// raised trim within a single bay to avoid catching the queue on either side.
export function servicePanel(s: Surface, p: Frame, accent: Ink) {
  rounded(s,p,-0.479,0.84,0.006,0.479,1.478,0.071,0.036,porcelain);
  block(s,p,-0.422,0.889,0.07,0.422,1.424,0.091,dark);
  block(s,p,-0.395,0.918,0.09,0.395,1.396,0.095,accent);
  const points = [[-0.33,1.149],[-0.192,1.149],[-0.11,1.24],[0,1.024],[0.102,1.309],[0.188,1.149],[0.325,1.149]];
  let prev = p(points[0][0],points[0][1],0.105);
  for (const [x,v] of points.slice(1)) {
    const next = p(x,v,0.105);
    pole(s,prev,next,0.016,0.016,[1.36,1.22,1],6);
    prev=next;
  }
}

export function displayProducts(s:Surface,p:Frame) {
  block(s,p,-0.445,0.91,0,0.445,1.403,0.045,marine);
  block(s,p,-0.409,0.941,0.04,0.409,1.372,0.049,sky);
  for (const side of [-1,1]) {
    const x = 0.176*side;
    triangle(s,p(x-0.099,1.03,0.05),p(x+0.082,1.03,0.05),p(x,1.319,0.05),gold);
    block(s,p,x-0.158,1.095,0.049,x+0.158,1.134,0.054,porcelain);
  }
}
