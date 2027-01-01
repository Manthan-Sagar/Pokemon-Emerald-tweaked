import { block, pole, rounded, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';
import { brass, cream, honey, oak, walnut } from './fieldJoinery';
import { terminal } from './fieldFurniture';

const tile: Ink = [0.89,0.902,0.78];
const milk: Ink = [1.15,1.08,0.956];
const steel: Ink = [0.447,0.56,0.59];
const ink: Ink = [0.05,0.103,0.15];
const moss: Ink = [0.22,0.49,0.34];
const red: Ink = [0.858,0.207,0.124];
const sea: Ink = [0.09,0.48,0.66];

type Fitting = 'clock'|'chart'|'console'|'tv'|'pc'|'pcOff'|'journal'|'sink'|'oven'|'cabinet'|'dish'|'low'|'box'|'openBox';
const homes: Record<number,Fitting> = {
  0x22f:'clock', 0x28f:'clock', 0x255:'chart',
  0x265:'console', 0x257:'console', 0x002:'tv', 0x25a:'pcOff', 0x259:'pcOff',
  0x27f:'pc', 0x27e:'pc', 0x268:'box', 0x270:'openBox',
  0x25b:'journal', 0x258:'journal',
  0x238:'oven', 0x239:'sink', 0x23a:'dish', 0x23b:'cabinet', 0x23c:'cabinet',
  0x24b:'cabinet', 0x24c:'cabinet', 0x240:'low', 0x241:'low',
};

export function fitting(key: string, mt: number, behavior: number): Fitting | undefined {
  if (behavior===0x85) return 'chart';
  if (behavior===0x86) return 'tv';
  if (behavior===0x83) return 'pc';
  if (key==='brendans_mays_house') {
    if (mt===2 && behavior!==0x86) return;
    return homes[mt];
  }
}

export function clock(s: Surface, p: Frame, x: number, height: number, accent: Ink) {
  const point = (a:number, r:number, d:number) => p(x+Math.sin(a)*r,height+Math.cos(a)*r,d);
  pole(s,p(x,height,0.003),p(x,height,0.088),0.282,0.275,accent,24);
  pole(s,p(x,height,0.086),p(x,height,0.099),0.244,0.231,brass,24);
  pole(s,p(x,height,0.098),p(x,height,0.105),0.219,0.219,milk,24);
  for (let i=0; i<12; i++) {
    const t = i*Math.PI/6, heavy = i%3===0;
    pole(s,point(t,heavy?0.158:0.176,0.107),point(t,0.194,0.107),heavy?0.012:0.007,0.008,ink,5);
  }
  pole(s,p(x,height,0.113),point(-1.05,0.117,0.113),0.016,0.013,ink);
  pole(s,p(x,height,0.118),point(0.88,0.156,0.118),0.013,0.008,ink);
  pole(s,p(x,height,0.124),p(x,height,0.141),0.027,0.023,red,8);
}

// Abstract island chart with pins, travel lines, ivory mat and a walnut rail.
export function chart(s: Surface, p: Frame) {
  block(s,p,-0.428,0.72,0.001,0.428,1.345,0.048,oak);
  block(s,p,-0.403,0.745,0.047,0.403,1.32,0.053,milk);
  block(s,p,-0.37,0.778,0.052,0.37,1.287,0.055,sea);
  for (const [x,y,r] of [[-0.173,1.09,0.14],[-0.068,1.14,0.081],[0.005,1.023,0.113],
    [-0.115,0.96,0.071],[0.188,0.912,0.076],[0.274,1.146,0.057]] as const) {
    const d = 0.066+0.022*x;
    pole(s,p(x,y,d-0.007),p(x,y,d),r*1.11,r,cream,7);
    pole(s,p(x,y,d),p(x,y,d+0.003),r*0.86,r*0.86,[0.34,0.702,0.21],7);
  }
  let a = p(-0.217,1.135,0.081);
  for (const [u,v] of [[-0.217,1.135],[-0.102,1.069],[-0.042,1.136],[0.029,1.038],[0.188,0.917]]) {
    const b = p(u,v,0.081);
    pole(s,a,b,0.007,0.007,cream,4,false);
    pole(s,p(u,v,0.082),p(u,v,0.102),0.029,0.021,red,8);
    a=b;
  }
}

function drawer(s: Surface, p: Frame, left: number, right: number, low: number, high: number, depth: number, color: Ink) {
  const x = (left+right)/2;
  block(s,p,left,low,depth-0.015,right,high,depth+0.017,color);
  block(s,p,x-0.093,high-0.069,depth+0.017,x+0.093,high-0.046,depth+0.044,brass);
}

function basin(s: Surface, p: Frame, y: number, stove: boolean) {
  rounded(s,p,-0.377,y,-0.182,0.377,y+0.022,0.23,0.05,steel);
  if (stove) {
    for (const x of [-0.168,0.168]) {
      pole(s,p(x,y+0.012,0.018),p(x,y+0.038,0.018),0.146,0.146,ink,12);
      pole(s,p(x,y+0.037,0.018),p(x,y+0.042,0.018),0.094,0.094,steel,12);
    }
    block(s,p,-0.42,0.095,0.311,0.42,0.462,0.354,steel);
    block(s,p,-0.372,0.124,0.35,0.372,0.365,0.366,ink);
    block(s,p,-0.313,0.148,0.364,0.313,0.32,0.369,[0.12,0.18,0.231]);
    for (const x of [-0.29,-0.19,0.19,0.29]) pole(s,p(x,0.411,0.354),p(x,0.411,0.39),0.028,0.026,ink,8);
  } else {
    rounded(s,p,-0.339,y+0.021,-0.138,0.339,y+0.027,0.186,0.062,ink);
    rounded(s,p,-0.287,y+0.026,-0.124,0.287,y+0.031,0.155,0.06,sea);
    pole(s,p(0,y,-0.234),p(0,y+0.248,-0.234),0.036,0.027,steel,8);
    pole(s,p(0,y+0.24,-0.25),p(0,y+0.253,-0.046),0.033,0.026,steel,8);
    pole(s,p(0,y+0.26,-0.052),p(0,y+0.19,-0.052),0.025,0.031,steel,8);
    for (const a of [-1,1]) pole(s,p(a*0.133,y,-0.235),p(a*0.133,y+0.054,-0.235),0.043,0.043,a===1?sea:red,8);
  }
}

function hutch(s:Surface,p:Frame) {
  block(s,p,-0.484,0.53,-0.439,0.484,1.482,-0.37,walnut);
  for (const u of [-0.457,0.457]) block(s,p,u-0.031,0.53,-0.43,u+0.031,1.508,0.049,oak);
  for (let row=0; row<3; row++) {
    const v=0.538+row*0.309;
    block(s,p,-0.469,v,-0.428,0.469,v+0.034,0.06,honey);
    for (let j=0; j<4; j++) {
      const u=-0.313+0.205*j;
      pole(s,p(u,v+0.034,-0.091),p(u,v+0.161,-0.091),0.065,0.092,row===1?sea:tile,8);
      pole(s,p(u,v+0.158,-0.091),p(u,v+0.174,-0.091),0.093,0.093,cream,8);
    }
  }
  block(s,p,-0.5,1.474,-0.456,0.5,1.55,0.088,oak);
  block(s,p,-0.02,0.54,0.059,0.02,1.5,0.084,honey);
  for (const u of [-0.382,0.118])
    strip(s,p(u,1.207,0.086),p(u+0.058,1.207,0.086),p(u+0.253,1.435,0.086),p(u+0.195,1.435,0.086),[0.58,0.77,0.793]);
}

export function emitFitting(s: Surface, x: number, y: number, z: number, kind: Fitting, accent: Ink) {
  const p = wallFrame(x+0.5,y,z+0.5,0,1);
  if (kind==='clock') return clock(s,wallFrame(x+0.5,y,z+1,0,1),0,0.948,accent);
  if (kind==='chart') return chart(s,wallFrame(x+0.5,y-0.125,z+1,0,1));
  if (kind==='box'||kind==='openBox') {
    const carton: Ink = [0.756,0.444,0.183];
    block(s,p,-0.385,0,-0.334,0.385,0.519,0.334,carton);
    block(s,p,-0.069,0.113,0.332,0.069,0.52,0.338,cream);
    block(s,p,0.123,0.145,0.333,0.325,0.298,0.34,milk);
    if (kind==='box') block(s,p,-0.069,0.516,-0.334,0.069,0.523,0.338,cream);
    else {
      block(s,p,-0.364,0.517,-0.323,0.364,0.521,0.325,walnut);
      for (const a of [-1,1]) strip(s,p(0.36*a,0.519,-0.315*a),p(0.36*a,0.519,0.315*a),
        p(0.47*a,0.693,0.315*a),p(0.47*a,0.693,-0.315*a),carton);
    }
    return;
  }
  const kitchen = kind==='sink'||kind==='oven'||kind==='dish'||kind==='cabinet';
  const work = kind==='pc'||kind==='pcOff'||kind==='journal';
  const level = kitchen ? 0.55 : work ? 0.49 : 0.385;
  const front = kitchen ? 0.315 : 0.302;
  block(s,p,-0.438,0,-0.371,0.438,0.105,front-0.053,walnut);
  block(s,p,-0.49,0.069,-0.392,0.49,level-0.045,front,oak);
  rounded(s,p,-0.499,level-0.056,-0.428,0.499,level,front+0.065,0.044,kitchen ? tile : honey);
  if (kind!=='oven') for (const u of [-0.233,0.233]) {
    drawer(s,p,u-0.221,u+0.221,0.086,level-0.077,front,kitchen ? moss : honey);
  }
  if (kind==='sink'||kind==='oven') basin(s,p,level,kind==='oven');
  if (kind==='cabinet') hutch(s,p);
  if (kind==='dish') for (let i=0;i<4;i++)
    pole(s,p(0,level+i*0.031,0.033),p(0,level+i*0.031+0.043,0.033),0.122,0.203,i%2?milk:sea,12);
  if (kind==='tv'||kind==='pc'||kind==='pcOff') terminal(s,p,level,kind==='tv',kind!=='pcOff');
  if (kind==='journal') {
    block(s,p,-0.356,level,-0.224,0.305,level+0.038,0.222,red);
    for (const sign of [-1,1]) {
      const a = sign*0.142-0.025;
      block(s,p,a-0.135,level+0.035,-0.192,a+0.135,level+0.053,0.19,milk);
      for (let i=0;i<5;i++) block(s,p,a-0.106,level+0.052,-0.132+i*0.059,a+0.086,level+0.055,-0.117+i*0.059,steel);
    }
    pole(s,p(0.331,level+0.018,-0.139),p(0.405,level+0.018,0.142),0.02,0.018,brass);
  }
  if (kind==='console') {
    rounded(s,p,-0.202,level,-0.211,0.185,level+0.226,0.132,0.041,[0.241,0.168,0.491]);
    pole(s,p(0,level+0.225,-0.035),p(0,level+0.234,-0.035),0.123,0.123,ink,12);
    for (const u of [-0.115,-0.04,0.035,0.11]) pole(s,p(u,level+0.076,0.129),p(u,level+0.076,0.142),0.026,0.026,cream,8);
    triangle(s,p(0,level+0.23,0.06),p(-0.03,level+0.23,-0.035),p(0.04,level+0.23,-0.035),milk);
  }
}
