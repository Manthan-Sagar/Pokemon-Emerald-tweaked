import { block, pole, strip, triangle, wallFrame, type Ink, type Surface } from './fieldGeometry';
import { cottageDoor, cream, flowerBox, honey, lantern, oak, roundLight, walnut } from './fieldJoinery';
import { SPAN_HEIGHT } from './fieldDecks';

// The front of the cabin is one tile behind the balcony. Keep its roof
// clear of the staircase, and keep all supports inside the blocked footprint.
export function emitTreehouse(s: Surface, center: number, front: number, seed: number) {
  const p = wallFrame(center, SPAN_HEIGHT, front - 0.18, 0, 1);
  const green: Ink = seed < 0.36 ? [0.032,0.37,0.28] : seed < 0.67 ? [0.27,0.45,0.08] : [0.052,0.29,0.39];
  const trim: Ink = [0.79,0.49,0.19];
  // Tapered trunk, spreading roots and forked braces under the floor.
  pole(s,p(0,-1.51,-1.21),p(-0.08,-0.12,-1.19),0.61,0.38,walnut,10);
  for (let i=0; i<7; i++) {
    const angle = i*2*Math.PI/7+seed;
    const a = Math.cos(angle), b = Math.sin(angle);
    pole(s,p(a*1.12,-1.52,b*0.98-1.21),p(a*0.37,-0.59,b*0.36-1.21),0.18,0.22,oak);
    pole(s,p(a*0.26,-0.98,b*0.24-1.21),p(a*1.26,-0.15,b*1.12-1.21),0.153,0.109,oak);
  }
  block(s,p,-1.49,-0.21,-2.66,1.49,-0.05,0.163,walnut);
  block(s,p,-1.48,-0.072,-2.63,1.48,0,0.18,honey);
  block(s,p,-1.374,0,-2.55,1.374,1.425,0,[0.88,0.57,0.27]);
  for (const side of [-1,1]) {
    const u = side*1.339;
    for (const d of [-2.49,-0.051]) pole(s,p(u,-0.055,d),p(u,1.43,d),0.122,0.099,oak,8);
    pole(s,p(side*1.26,-1.48,-0.18),p(side*1.26,-0.06,-0.18),0.141,0.115,oak,7);
    const wall = wallFrame(center+side*1.374,SPAN_HEIGHT,front-1.455,side,0);
    for (const y of [0.11,0.29,1.265]) block(s,wall,-1.262,y,-0.01,1.262,y+0.061,0.065,oak);
    roundLight(s,wall,0,0.84,0.003,0.314,cream);
    for (const t of [-1,1]) block(s,wall,t*0.73-0.037,0,0,t*0.73+0.037,1.32,0.057,oak);
  }
  block(s,p,-1.398,1.256,0,1.398,1.372,0.105,oak);
  block(s,p,-1.422,1.341,0,1.422,1.387,0.125,trim);
  for (const side of [-1,1]) {
    const u = side*0.848;
    for (let j=0; j<6; j++) {
      const y = 0.038+j*0.194;
      block(s,p,u-0.42,y,0,u+0.42,y+0.177,0.021,j%2 ? trim : [0.89,0.561,0.221]);
    }
    roundLight(s,p,u,0.815,0.022,0.317,cream);
    flowerBox(s,p,u,0.446,0.025,seed + u);
  }
  cottageDoor(s,p,green);
  lantern(s,p,-0.443,0.94,0.221);

  // Stepped overlapping courses on the two planes of a mossy gable.
  const peak = 2.36;
  for (const d of [0,-2.55]) {
    const dir = d === 0 ? 1 : -1;
    triangle(s,p(-1.374*dir,1.425,d),p(1.374*dir,1.425,d),p(0,peak,d),cream,0.83,0.83,0.48);
  }
  roundLight(s,p,0,1.76,0.005,0.226,honey);
  for (const side of [-1,1]) {
    const slope = (t:number, d:number, lift:number) => p(side*t,peak-0.66*t+lift,d);
    const near = side > 0 ? 0.326 : -2.846, far = -2.52 - near;
    strip(s,slope(0,far,-0.048),slope(1.65,far,-0.048),
      slope(1.65,near,-0.048),slope(0,near,-0.048),walnut);
    for (let j=0; j<6; j++) {
      const lo = 0.27*j, hi = lo + 0.296;
      const tint: Ink = j%2 ? green : [green[0]*1.13,green[1]*1.14,green[2]*1.12];
      strip(s,slope(lo,near,0.042),slope(hi,near,0.098),slope(hi,far,0.098),slope(lo,far,0.042),tint,0.74,1.21);
      strip(s,slope(hi,near,-0.006),slope(hi,far,-0.006),slope(hi,far,0.098),slope(hi,near,0.098),tint,0.42,0.94);
    }
    for (const d of [-2.85,0.33]) {
      pole(s,slope(0,d,0.033),slope(1.69,d,0.048),0.101,0.111,oak,8);
      pole(s,slope(0,d+0.072,0.082),slope(1.695,d+0.072,0.092),0.038,0.044,honey,6);
    }
    pole(s,p(side*1.19,1.236,0.031),p(side*1.60,1.374,0.222),0.067,0.075,oak);
  }
  pole(s,p(0,peak+0.047,-2.934),p(0,peak+0.047,0.448),0.135,0.135,green,8);
  pole(s,p(0,peak+0.047,0.448),p(0,peak+0.047,0.489),0.109,0.077,honey,8);
}
