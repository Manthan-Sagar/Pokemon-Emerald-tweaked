import { block, pole, rounded, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';

const stone: Ink = [0.9,0.765,0.51];
const gold: Ink = [1.23,0.667,0.148];
const bronze: Ink = [0.45,0.193,0.055];
const slate: Ink = [0.053,0.068,0.124];
const midnight: Ink = [0.014,0.031,0.069];
const glass: Ink = [1.87,1.44,0.766];

export interface Hall {
  color: Ink;
  glow: Ink;
  height: number;
  corridor: boolean;
  archive?: boolean;
  center: number;
  front: number;
  end: number;
}

type Cell = { mt: number; col: number; isDoor: boolean };

// Pick up the room's floor family rather than the mutable gate. The game
// changes the opening tile after a victory while the rest of the hall stays.
export function hallPlan(cells: Cell[], w: number, key: string): Hall | undefined {
  // The record console shares a tileset with several unrelated rooms.
  // Match both rows so a single panel or desk cannot claim the room.
  if (key==='cable_club') {
    const desk = cells.findIndex((c,i)=> c.mt===0x2f2 && i%w>0 && i%w<w-1 &&
      cells[i-1]?.mt===0x2f1 && cells[i+1]?.mt===0x2f3 && cells[i-w]?.mt===0x2ea);
    if (desk<0) return;
    const front = Math.floor(desk/w);
    return {color:[0.163,0.085,0.441],glow:[0.28,1.633,1.904],corridor:false,archive:true,
      height:3.205,front,center:desk%w,end:front+10};
  }
  if (key!=='elite_four') return;
  const gate = cells.findIndex(c=> (c.mt===0x20a || c.mt===0x326) && c.col ||
    (c.mt===0x345 || c.mt===0x347) && c.isDoor);
  if (gate<0) return;
  const variants: [number,Ink,Ink][] = [
    [0x212,[0.49,0.083,0.114],[1.9,0.548,0.183]],
    [0x242,[0.257,0.083,0.53],[1.19,0.579,1.973]],
    [0x272,[0.073,0.333,0.68],[0.48,1.72,1.945]],
    [0x2a2,[0.655,0.149,0.035],[2.21,0.949,0.139]],
    [0x33e,[0.036,0.394,0.308],[0.59,1.89,1.361]],
  ];
  const variant = variants.find(([mt])=>cells.some(c=>c.mt===mt && !c.col));
  const front = Math.floor(gate/w), center = gate%w;
  let end=front;
  while (end+1<cells.length/w && !cells[(end+1)*w+center].col && cells[(end+1)*w+center].mt!==0x3ff) end++;
  return {color:variant?.[1]??[0.086,0.178,0.404],glow:variant?.[2]??glass,
    corridor:!variant, height:variant?3.41:2.32, front, center, end};
}

function diamond(s: Surface,p: Frame, h:number, u:number, r:number, v:number, depth:number, ink:Ink) {
  strip(s,p(u-r,h,depth),p(u,h-v,depth),p(u+r,h,depth),p(u,h+v,depth),ink,0.76,1.21);
}

function lantern(s:Surface,p:Frame,h:number,glow:Ink) {
  block(s,p,-0.128,h-0.305,0,0.128,h+0.298,0.074,midnight);
  for (const side of [-1,1]) {
    const v=h+side*0.207;
    pole(s,p(0,v-0.034,0.136),p(0,v+0.032,0.136),0.121,0.121,gold,6);
    pole(s,p(0,v,0.136),p(0,v+0.118*side,0.136),0.122,0.023,bronze,6);
  }
  pole(s,p(0,h-0.18,0.136),p(0,h+0.18,0.136),0.101,0.101,glow,8,false);
  for (const u of [-0.081,0.081]) pole(s,p(u,h-0.182,0.196),p(u,h+0.182,0.196),0.009,0.009,gold,4,false);
}

export function hallWall(s: Surface, p: Frame, plan: Hall, slot: number, edge: boolean) {
  const {height:h,color,glow} = plan;
  const band = (y:number, top:number, ink:Ink, a:number,b:number) =>
    strip(s,p(-0.5,y,0),p(0.5,y,0),p(0.5,top,0),p(-0.5,top,0),ink,a,b);
  band(0,0.13,slate,0.24,0.83);
  band(0.13,0.48,midnight,0.59,1.24);
  band(0.48,0.516,gold,0.66,1.22);
  band(0.516,h-0.45,color,1.05,0.47);
  band(h-0.45,h-0.28,slate,0.98,0.44);
  band(h-0.28,h,midnight,1.1,0.36);
  block(s,p,-0.5,0.064,0,0.5,0.139,0.045,bronze);
  block(s,p,-0.5,h-0.49,0,0.5,h-0.415,0.071,gold);
  if (plan.corridor && !edge) return;
  if (slot%2===0) {
    block(s,p,-0.346,0.142,0.002,0.346,h-0.49,0.039,slate);
    block(s,p,-0.299,0.188,0.04,0.299,h-0.53,0.055,midnight);
    const mid = (h-0.32)/2;
    diamond(s,p,mid,0,0.271,mid-0.28,0.059,gold);
    diamond(s,p,mid,0,0.247,mid-0.338,0.062,color);
    diamond(s,p,mid,0,0.165,mid-0.448,0.065,glow);
    for (const side of [-1,1]) {
      const x = side*0.105;
      diamond(s,p,mid,x,0.057,0.237,0.068,stone);
    }
  } else {
    const column: Frame = (u,y,d) => p(u,y,d-0.039);
    pole(s,column(0,0.093,0),column(0,h-0.295,0),0.18,0.136,stone,8,false);
    for (const v of [0.089,0.313,h-0.503,h-0.324]) {
      pole(s,column(0,v-0.045,0),column(0,v+0.046,0),0.217,0.217,gold,8);
    }
    if (slot%4===1 || edge) lantern(s,(u,v,d)=>p(u,v,d+0.124),1.186,glow);
  }
}

// The portico wraps the actual door tile. An open gate uses the full tile
// as a short, lit passage. There is no billboard across the entrance.
export function gate(s: Surface, p: Frame, plan: Hall, open: boolean) {
  const {height:h,color,glow} = plan;
  const lintel = 1.533;
  block(s,p,-0.5,lintel,-0.064,0.5,h,0.009,slate);
  if (open) {
    strip(s,p(-0.5,0,-0.988),p(0.5,0,-0.988),p(0.5,lintel,-0.988),p(-0.5,lintel,-0.988),
      midnight,0.22,0.5);
    for (let i=0; i<3; i++) {
      const a = -0.27-0.297*i;
      block(s,p,-0.494,1.376,a-0.038,0.494,1.64,a,bronze);
      block(s,p,-0.292,1.355,a-0.042,0.292,1.406,a+0.006,glow);
      for (const side of [-1,1]) {
        const x = side*0.461;
        block(s,p,x-0.034,0,a-0.058,x+0.034,1.491,a,stone);
        block(s,p,x-0.039,0.096,a-0.057,x+0.039,0.173,a+0.002,glow);
      }
    }
    for (const a of [-0.708,-0.401,-0.102]) {
      strip(s,p(-0.204,0.009,a+0.063),p(0,0.009,a-0.063),p(0,0.009,a-0.126),p(-0.204,0.009,a),glow);
      strip(s,p(0.204,0.009,a+0.063),p(0.204,0.009,a),p(0,0.009,a-0.126),p(0,0.009,a-0.063),glow);
    }
  } else {
    block(s,p,-0.5,0,-0.042,0.5,lintel,0.015,midnight);
    for (const side of [-1,1]) {
      const u=side*0.207;
      block(s,p,u-0.198,0.061,0.013,u+0.198,1.489,0.037,color);
      block(s,p,u-0.161,0.146,0.039,u+0.161,1.421,0.051,slate);
      block(s,p,u-0.141,0.172,0.052,u+0.141,1.388,0.063,color);
    }
    diamond(s,p,0.768,0,0.255,0.398,0.068,gold);
    diamond(s,p,0.768,0,0.198,0.312,0.072,midnight);
    diamond(s,p,0.768,0,0.131,0.236,0.076,glow);
  }
  for (const sign of [-1,1]) {
    const x=0.458*sign;
    block(s,p,x-0.06,0,-0.063,x+0.06,lintel,0.075,bronze);
    block(s,p,x-0.038,0.08,0.074,x+0.038,lintel,0.11,gold);
    pole(s,p(x,1.391,0.12),p(0,1.806,0.12),0.074,0.074,stone,6);
  }
  block(s,p,-0.538,1.496,0,0.538,1.603,0.123,bronze);
  block(s,p,-0.552,1.587,0,0.552,1.622,0.133,gold);
  diamond(s,p,1.672,0,0.161,0.201,0.206,gold);
  diamond(s,p,1.672,0,0.112,0.151,0.207,glow);
}

// The final room is a field map until the native recording sequence takes
// over. The platform stays below the lens for the last scripted step.
export function recordConsole(s:Surface, plan:Hall) {
  const p = wallFrame(plan.center+0.5,0,plan.front,0,1);
  rounded(s,p,-1.452,0,0.042,1.452,0.368,0.977,0.252,slate);
  rounded(s,p,-1.462,0.286,0.036,1.462,0.34,0.988,0.256,gold);
  rounded(s,p,-1.376,0.366,0.081,1.376,0.417,0.909,0.228,stone);
  rounded(s,p,-1.197,0.416,0.166,1.197,0.448,0.817,0.14,midnight);
  for (let i=0;i<6;i++) {
    const u = (i-2.5)*0.364;
    for (const [a,b,ra,rb,ink] of [[0.446,0.491,0.165,0.154,bronze],[0.491,0.534,0.138,0.117,gold],
      [0.534,0.578,0.113,0.084,plan.glow]] as const) {
      pole(s,p(u,a,0.506),p(u,b,0.506),ra,rb,ink,10);
    }
    block(s,p,u-0.037,0.175,0.978,u+0.037,0.215,0.986,plan.glow);
  }
  block(s,p,-1.458,0.453,0.012,1.458,2.463,0.233,slate);
  block(s,p,-1.392,0.536,0.229,1.392,2.393,0.254,gold);
  block(s,p,-1.35,0.583,0.251,1.35,2.337,0.269,midnight);
  // A single compass rose, with lights for the occupied pedestals below.
  for (let i=0;i<16;i++) {
    const tip = (a:number,r:number,d:number) => p(r*Math.cos(a*Math.PI/8),1.426+r*Math.sin(a*Math.PI/8),d);
    strip(s,tip(i,0.644,0.27),tip(i,0.676,0.27),tip(i+1,0.676,0.27),tip(i+1,0.644,0.27),gold);
    triangle(s,tip(i-0.5,0.19,0.271),tip(i,i%2?0.381:0.556,0.271),tip(i+0.5,0.19,0.271),i%2?gold:plan.glow);
  }
  pole(s,p(0,1.426,0.269),p(0,1.426,0.295),0.195,0.157,glass,12);
  for (const side of [-1,1]) for (let i=0;i<3;i++) {
    const v = 1.426+(i-1)*0.357;
    diamond(s,p,v,side*1.036,0.151,0.162,0.275,bronze);
    diamond(s,p,v,side*1.036,0.101,0.118,0.278,plan.glow);
  }
}

// A mosaic set into the central floor. Its outer ring remains three tiles
// clear of the wall so it never obscures the entry and exit markers.
export function emitMosaic(s: Surface, hall: Hall) {
  if (hall.corridor || hall.end-hall.front<8) return;
  const {center,front,end,color,glow}=hall;
  const p=wallFrame(center+0.5,0,(front+end)/2+0.5,0,1);
  const at=(i:number,r:number)=>p(r*Math.cos(i*Math.PI/12),0.014,r*Math.sin(i*Math.PI/12));
  for (let i=0;i<24;i++) {
    for (const [lo,hi,ink] of [[1.77,1.87,midnight],[1.72,1.77,gold],[1.57,1.72,color],[1.53,1.57,gold]] as const) {
      strip(s,at(i,lo),at(i+1,lo),at(i+1,hi),at(i,hi),ink);
    }
    const r=i%6===0?1.512:i%2===0?1.026:0.667;
    triangle(s,at(i,0.392),at(i+1,0.392),at(i+0.5,r),i%2?color:bronze);
    triangle(s,at(i,0.395),p(0,0.014,0),at(i+1,0.395),i%2?glow:gold);
  }
}
