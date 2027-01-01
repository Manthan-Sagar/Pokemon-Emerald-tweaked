import { block, pole, strip, triangle, type Frame, type Ink, type Surface } from './fieldGeometry';

export const oak: Ink = [0.34,0.123,0.041];
export const walnut: Ink = [0.14,0.056,0.029];
export const honey: Ink = [0.77,0.37,0.105];
export const cream: Ink = [1,0.86,0.58];
export const brass: Ink = [0.96,0.50,0.064];

// Circular glazing with an inset reveal and a projecting, bevelled rim.
export function roundLight(s: Surface, p: Frame, u: number, y: number, d: number, r: number, trim: Ink) {
  const at = (i: number, f: number, depth: number) =>
    p(u + r*f*Math.cos(i*Math.PI/8), y + r*f*Math.sin(i*Math.PI/8), d+depth);
  for (let i=0; i<16; i++) {
    const j = i+1;
    strip(s,at(i,1,0),at(j,1,0),at(j,0.91,0.046),at(i,0.91,0.046),oak,0.7,1.13);
    strip(s,at(i,0.91,0.046),at(j,0.91,0.046),at(j,0.74,0.046),at(i,0.74,0.046),trim);
    strip(s,at(i,0.74,0.046),at(j,0.74,0.046),at(j,0.69,0.013),at(i,0.69,0.013),walnut);
    triangle(s,at(i,0.69,0.013),at(j,0.69,0.013),p(u,y,d+0.013),[0.095,0.48,0.68],
      0.9+0.54*Math.sin(i*Math.PI/8),0.9+0.54*Math.sin(j*Math.PI/8),1);
  }
  const a = 0.704*r;
  block(s,p,u-a,y-0.012,d+0.015,u+a,y+0.012,d+0.036,trim);
  block(s,p,u-0.012,y-a,d+0.015,u+0.012,y+a,d+0.039,trim);
}

export function flowerBox(s: Surface, p: Frame, u: number, y: number, depth: number, seed: number) {
  block(s,p,u-0.30,y-0.13,depth,u+0.30,y,depth+0.148,oak);
  block(s,p,u-0.314,y-0.046,depth,u+0.314,y+0.012,depth+0.168,honey);
  block(s,p,u-0.296,y+0.012,depth+0.015,u+0.296,y+0.018,depth+0.154,walnut);
  for (let i=0; i<9; i++) {
    const x = u-0.25 + i*0.063;
    const lift = 0.064 + 0.042*Math.cos(seed+2.8*i);
    const z = depth + 0.102;
    const color: Ink = i%2 ? [1.35,0.16,0.17] : [1.25,0.85,0.28];
    for (const dir of [-1,1]) {
      const tip = p(x+dir*0.077,y+lift+0.061,z+0.014);
      const center = p(x,y+0.008,z);
      const mid = p(x+dir*0.033,y+lift*0.8,z+0.044);
      const a = dir > 0 ? tip : center, b = dir > 0 ? center : tip;
      triangle(s,a,mid,b,[0.14,0.56,0.085],1.05,1.27,0.73);
      triangle(s,b,mid,a,[0.06,0.37,0.12]);
    }
    if (i%3 === 1) continue;
    for (let j=0; j<5; j++) {
      const t = seed + j*1.25664;
      const cx=x+0.029*Math.cos(t), cy=y+lift+0.03+0.029*Math.sin(t);
      strip(s,p(cx-0.02,cy,z+0.037),p(cx,cy-0.022,z+0.045),
        p(cx+0.02,cy,z+0.037),p(cx,cy+0.022,z+0.033),color,0.88,1.37);
    }
  }
}

export function lantern(s: Surface, p: Frame, x: number, y: number, d: number) {
  block(s,p,x-0.028,y+0.097,0,x+0.028,y+0.144,d+0.03,walnut);
  pole(s,p(x,y-0.09,d),p(x,y+0.055,d),0.061,0.09,[1.67,1.21,0.33],6);
  pole(s,p(x,y+0.055,d),p(x,y+0.124,d),0.118,0.036,oak);
  pole(s,p(x,y-0.13,d),p(x,y-0.086,d),0.039,0.085,walnut);
  for (const dir of [-1,1]) pole(s,p(x+dir*0.053,y-0.09,d+0.028),
    p(x+dir*0.077,y+0.059,d+0.042),0.009,0.011,brass,4,false);
}

export function cottageDoor(s: Surface, p: Frame, accent: Ink) {
  block(s,p,-0.398,0,-0.014,0.398,1.221,0.058,walnut);
  for (const sign of [-1,1]) {
    const u = sign * 0.36;
    block(s,p,u-0.043,0,0.058,u+0.043,1.215,0.108,oak);
    block(s,p,u-0.058,0,0.057,u+0.058,0.172,0.126,honey);
    block(s,p,u-0.061,1.044,0.052,u+0.061,1.123,0.131,honey);
  }
  for (let i=0; i<6; i++) {
    const left = -0.31 + i*0.104;
    block(s,p,left,0.032,0.06,left+0.098,1.112,0.073,accent);
  }
  block(s,p,-0.444,1.12,0.034,0.444,1.208,0.164,honey);
  block(s,p,-0.416,0,0.061,0.416,0.043,0.186,honey);
  block(s,p,-0.293,0.137,0.074,0.294,0.19,0.084,oak);
  roundLight(s,p,0,0.835,0.075,0.209,cream);
  pole(s,p(0.218,0.50,0.084),p(0.218,0.50,0.136),0.053,0.045,brass,8);
}
