import { block, pole, rounded, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';
import { brass, cream, honey, oak, walnut } from './fieldJoinery';

type Piece = 'tea' | 'linen' | 'book' | 'pine' | 'long' | 'bed' | 'roseBed' | 'work' | 'desk' | 'lectern' | 'computer' | 'station';
type Pattern = [Piece, number[][]];
type Cell = { mt: number; col: number; isWater: boolean; isDoor: boolean; kind: string };
export interface Fixture { piece: Piece; width: number; depth: number; start: number }

// Match the whole blocked footprint. Single tile IDs recur in partitions,
// floor decorations and the walkable chair beside a desk.
const layouts: Record<string, Pattern[]> = {
  brendans_mays_house: [
    ['tea',[[0x21a,0x21b],[0x222,0x223]]],
    ['linen',[[0x2b9,0x2ba],[0x2c1,0x2c2]]],
    ['book',[[0x21a,0x21b],[0x293,0x223]]],
    ['book',[[0x2b9,0x2ba],[0x293,0x2c2]]],
    ['bed',[[0x28c]]], ['roseBed',[[0x291]]],
  ],
  generic_building: [
    ['tea',[[0x248,0x249],[0x250,0x251]]], ['tea',[[0x248,0x25e],[0x250,0x251]]],
    ['linen',[[0x24a,0x24b],[0x252,0x253]]], ['pine',[[0x24c,0x24d],[0x254,0x255]]],
    ['tea',[[0x24e,0x24f],[0x256,0x257]]], ['tea',[[0x24e,0x25f],[0x256,0x257]]],
    ['pine',[[0x3aa,0x3ab],[0x3b2,0x3b3]]], ['linen',[[0x3f3,0x3f4],[0x3fb,0x3fc]]],
    ['tea',[[0x368,0x369],[0x370,0x371]]], ['pine',[[0x36a,0x36b],[0x372,0x373]]],
    ['long',[[0x37e,0x37f,0x38e],[0x386,0x387,0x38f]]],
    ['long',[[0x2e8,0x2e9,0x2ea],[0x2f0,0x2f1,0x2f2]]],
    ['long',[[0x2e8,0x2e9,0x2e9,0x2ea],[0x2f0,0x2f1,0x2d1,0x2f2]]],
    ['long',[[0x2e8,0x2ea],[0x2f0,0x2f2]]], ['bed',[[0x25a,0x25b],[0x262,0x263]]],
  ],
  lab: [['work',[[0x260,0x261],[0x253,0x254],[0x28a,0x28b]]]],
  facility: [
    ['computer',[[0x3ab,0x3ac]]], ['station',[[0x3a5,0x3a6],[0x3ad,0x3ae]]],
    ['computer',[[0x36b,0x36c]]], ['station',[[0x368,0x369],[0x370,0x371]]],
  ],
  pokemon_day_care: [['linen',[[0x229,0x22a],[0x231,0x232]]]],
  pokemon_school: [['lectern',[[0x224,0x225]]], ['desk',[[0x20c]]], ['desk',[[0x20d]]], ['desk',[[0x20e]]]],
};

export function locateFurniture(cells: Cell[], w: number, key: string, foreign: Uint8Array) {
  const patterns = layouts[key];
  if (!patterns) return;
  const slots = new Map<number,Fixture>();
  for (let i=0; i<cells.length; i++) {
    if (!cells[i].col || slots.has(i)) continue;
    for (const [piece, rows] of patterns) {
      if (rows[0][0]!==cells[i].mt || i%w+rows[0].length>w) continue;
      if (!rows.every((row,z) => row.every((mt,x) => {
        const j = i+z*w+x, c = cells[j];
        return c && c.mt===mt && c.col && !c.isWater && !c.isDoor && c.kind!=='warp' && !foreign[j] && !slots.has(j);
      }))) continue;
      const fixture = {piece, width:rows[0].length, depth:rows.length, start:i};
      rows.forEach((row,z) => row.forEach((_,x) => slots.set(i+z*w+x,fixture)));
      break;
    }
  }
  return slots;
}

const white: Ink = [1,0.96,0.82];
const jade: Ink = [0.08,0.48,0.42];
const teal: Ink = [0.054,0.21,0.25];
const iron: Ink = [0.11,0.16,0.2];
const coral: Ink = [0.89,0.24,0.155];
const blue: Ink = [0.195,0.42,0.79];

function bed(s: Surface, p: Frame, w: number, d: number, cover: Ink) {
  for (const sign of [-1,1]) {
    const u = sign*(w-0.075);
    for (const v of [-d+0.07,d-0.07]) pole(s,p(u,0,v),p(u,0.21,v),0.04,0.053,oak);
    pole(s,p(u,0.17,-d+0.07),p(u,0.57,-d+0.07),0.05,0.04,honey);
    pole(s,p(u,0.565,-d+0.07),p(u,0.595,-d+0.07),0.056,0.043,brass);
  }
  rounded(s,p,-w,0.105,-d,w,0.205,d,0.08,oak);
  block(s,p,-w+0.07,0.2,-d+0.03,w-0.07,0.54,-d+0.095,oak);
  block(s,p,-w+0.14,0.27,-d+0.089,w-0.14,0.501,-d+0.105,honey);
  rounded(s,p,-w+0.016,0.19,-d+0.11,w-0.016,0.316,d-0.015,0.1,white,0.037);
  rounded(s,p,-w*0.63,0.307,-d+0.12,w*0.63,0.393,-d*0.23,0.103,white,0.043);
  rounded(s,p,-w+0.007,0.169,-d*0.17,w-0.007,0.349,d,0.093,cover,0.04);
  rounded(s,p,-w+0.014,0.329,-d*0.19,w-0.014,0.375,-d*0.19+0.119,0.045,cream);
  for (const v of [0.57,0.67]) block(s,p,-w+0.058,0.348,v*d,w-0.058,0.351,v*d+0.017,white);
}

// The same terminal can face a customer or sit sideways on a shared bench.
export function terminal(s: Surface, p: Frame, y: number, tv: boolean, on = true) {
  const body: Ink = tv ? iron : [0.82,0.81,0.7];
  const w = tv ? 0.401 : 0.294;
  rounded(s,p,-w,y,-0.22,w,y+0.454,0.125,0.063,body,0.026);
  block(s,p,-w+0.027,y+0.06,0.109,w-0.027,y+0.421,0.144,iron);
  block(s,p,-w+0.05,y+0.082,0.143,w-0.05,y+0.399,0.154,[0.036,0.115,0.162]);
  strip(s,p(-w+0.066,y+0.101,0.156),p(w-0.066,y+0.101,0.156),
    p(w-0.066,y+0.379,0.156),p(-w+0.066,y+0.379,0.156),!on ? [0.056,0.083,0.104] :
      tv ? [0.17,0.56,0.78] : [0.11,0.59,0.53],1.05,0.56);
  if (tv) {
    // Coastal broadcast with a layered mountain ridge and a round setting sun.
    pole(s,p(0.156,y+0.296,0.157),p(0.156,y+0.296,0.159),0.054,0.054,[1.55,1.19,0.58],12);
    for (const side of [-1,1]) {
      const x = side*0.15, d = side<0 ? 0.16 : 0.162;
      triangle(s,p(x-0.18,y+0.139,d),p(x+0.18,y+0.139,d),p(x,y+(side<0?0.33:0.239),d),side<0?jade:teal);
    }
    block(s,p,-0.332,y+0.105,0.156,0.332,y+0.144,0.164,blue);
  } else {
    if (on) for (let i=0; i<4; i++) {
      const v = y+0.312-i*0.054;
      block(s,p,-0.194,v,0.156,i%2?0.031:0.169,v+0.017,0.158,[0.69,1.22,0.89]);
    }
    rounded(s,p,-0.276,y,0.168,0.276,y+0.037,0.359,0.028,body);
    for (let i=0; i<3; i++) block(s,p,-0.243,y+0.036,0.191+i*0.051,0.243,y+0.045,0.226+i*0.051,iron);
  }
  block(s,p,w-0.078,y+0.021,0.119,w-0.044,y+0.04,0.136,on ? [0.2,1.59,0.31] : coral);
  for (let i=0; i<4; i++) block(s,p,-w+0.10,y+0.24+i*0.036,-0.224,w-0.10,y+0.25+i*0.036,-0.219,iron);
}

function tea(s: Surface, p: Frame, u: number, v: number, d: number) {
  pole(s,p(u,v,d),p(u,v+0.023,d),0.109,0.15,white,12);
  pole(s,p(u,v+0.022,d),p(u,v+0.143,d),0.061,0.084,white,12);
  pole(s,p(u,v+0.134,d),p(u,v+0.144,d),0.073,0.074,oak,12);
  for (const sign of [-1,1]) pole(s,p(u+0.064,v+0.082+sign*0.032,d),p(u+0.122,v+0.082,d),0.012,0.015,white);
}

export function emitFurniture(s: Surface, x: number, y: number, z: number, f: Fixture) {
  const {piece, width, depth} = f;
  const cx = x+width/2, cz = z+depth/2, w = width*0.46, d = depth*0.46;
  const p = wallFrame(cx,y,cz,0,1);
  if (piece==='bed' || piece==='roseBed') {
    bed(s,p,w,d,piece==='roseBed' ? coral : blue);
    return;
  }
  const lab = piece==='work' || piece==='computer'||piece==='station', small = piece==='desk' || piece==='lectern';
  const leg = lab || small ? iron : oak;
  for (const u of [-1,1]) for (const v of [-1,1]) {
    const a = (w-0.106)*u, b = (d-0.106)*v;
    pole(s,p(a,0.025,b),p(a*0.95,0.408,b*0.95),0.039,0.061,leg,8,false);
    pole(s,p(a,0,b),p(a,0.055,b),0.045,0.045,lab ? teal : brass,8);
  }
  block(s,p,-w+0.087,0.286,-d+0.09,w-0.087,0.428,d-0.09,leg);
  rounded(s,p,-w,0.385,-d,w,0.471,d,0.098,lab ? [0.68,0.79,0.81] : honey);
  if (piece==='computer'||piece==='station') {
    const side = piece==='station'?1:-1;
    for (const dir of piece==='station'?[1,-1]:[1]) {
      const station = wallFrame(cx+0.46*side*dir,y,cz+(depth-1)*0.459*dir,0,dir);
      terminal(s,station,0.471,false);
      for (let i=0;i<3;i++) {
        const u = dir*side*-0.455;
        const h=0.471+i*0.041;
        block(s,p,u-0.24,h,(depth-1)*dir*0.445-0.235,u+0.24,h+0.041,(depth-1)*dir*0.445+0.21,
          [blue,white,jade][i]);
      }
    }
  } else if (lab) {
    for (const dir of [-1,1]) {
      const frame = wallFrame(cx+0.42*dir,y,cz-0.846,dir,0);
      terminal(s,frame,0.471,false);
      block(s,p,dir*0.41-0.27,0.472,0.24,dir*0.41+0.27,0.48,1.08,teal);
      for (let i=0; i<2; i++) block(s,p,dir*0.41-0.217,0.48+i*0.05,0.5,
        dir*0.41+0.186,0.528+i*0.05,1.021,i ? cream : coral);
    }
  } else if (small) {
    if (piece==='lectern') block(s,p,-w+0.13,0.068,d-0.17,w-0.13,0.41,d-0.09,oak);
    block(s,p,-0.244,0.471,-0.151,0.195,0.504,0.14,jade);
    block(s,p,-0.231,0.502,-0.141,0.185,0.511,0.125,white);
    pole(s,p(0.242,0.488,-0.125),p(0.293,0.488,0.121),0.014,0.014,brass);
  } else {
    const pine = piece==='pine', inset: Ink = pine ? [0.98,0.614,0.237] : [0.991,0.746,0.317];
    rounded(s,p,-w+0.054,0.47,-d+0.054,w-0.054,0.481,d-0.054,0.093,inset);
    if (pine) {
      for (let i=-2; i<=2; i++) block(s,p,0.31*i,0.48,-d+0.113,0.31*i+0.013,0.484,d-0.113,oak);
    } else {
      const cloth = piece==='tea' ? jade : coral;
      block(s,p,-0.268,0.48,-d,0.268,0.487,d,cloth);
      for (const side of [-1,1]) {
        const u = side*0.212;
        block(s,p,u-0.014,0.486,-d,u+0.014,0.491,d,cream);
        block(s,p,-0.268,0.292,d*side-0.006,0.268,0.487,d*side+0.006,cloth);
        block(s,p,-0.268,0.319,d*side-0.008,0.268,0.335,d*side+0.008,cream);
      }
    }
    if (piece==='tea') tea(s,p,0.462,0.481,-0.276);
    if (piece==='book') {
      block(s,p,-0.765,0.482,0.316,-0.138,0.517,0.779,teal);
      for (const a of [-0.592,-0.305]) {
        block(s,p,a-0.136,0.513,0.34,a+0.136,0.55,0.755,white);
        for (let i=0; i<5; i++) block(s,p,a-0.094,0.549,0.404+i*0.061,a+0.093,0.553,0.418+i*0.061,iron);
      }
    }
    if (piece!=='pine') {
      pole(s,p(0,0.487,0),p(0,0.584,0),0.096,0.213,teal,12);
      pole(s,p(0,0.583,0),p(0,0.604,0),0.216,0.218,cream,12);
      for (let i=0; i<3; i++) {
        const u = 0.095*Math.cos(2.094*i), v = 0.095*Math.sin(2.094*i);
        const peel: Ink = i===0 ? [0.49,0.8,0.063] : i===1 ? coral : [1.08,0.495,0.02];
        pole(s,p(u,0.6,v),p(u,0.655,v),0.047,0.082,peel,8,false);
        pole(s,p(u,0.655,v),p(u,0.714,v),0.082,0.042,peel,8);
        pole(s,p(u,0.71,v),p(u+0.014,0.747,v),0.009,0.007,walnut,5);
      }
    }
  }
}
