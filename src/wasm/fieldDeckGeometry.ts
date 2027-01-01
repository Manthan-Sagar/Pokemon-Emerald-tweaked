import type { DeckCell } from './fieldDecks';
import { block, pole, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';

const cedar: Ink = [0.46, 0.185, 0.057];
const endGrain: Ink = [0.72, 0.372, 0.121];
const dark: Ink = [0.16, 0.067, 0.037];
const twine: Ink = [0.91, 0.65, 0.28];
const paint: Ink = [0.97, 0.89, 0.72];
const blueSteel: Ink = [0.13, 0.30, 0.46];
const sky: Ink = [0.32, 0.59, 0.78];
const bronze: Ink = [0.94, 0.42, 0.075];

function boardwalk(s: Surface, p: Frame, x: number, z: number, pale: boolean) {
  block(s,p,-0.5,-0.106,-0.5,0.5,-0.028,0.5,dark);
  for (let j=0; j<4; j++) {
    const back = j*0.25 - 0.493, front = back + 0.236;
    const q = 0.5 + 0.5 * Math.sin(x*87 + z*32 + j*41);
    const plank: Ink = pale ? [0.76+q*0.17, 0.46+q*0.1, 0.18+q*0.05]
      : [0.53+q*0.15, 0.229+q*0.09, 0.084+q*0.04];
    block(s,p,-0.5,-0.03,back,0.5,0,front,plank);
    // A narrow highlight at the bevel and two tapered strokes along
    // the grain keep close boards readable when viewed along the deck.
    strip(s,p(-0.5,0.001,front),p(0.5,0.001,front),p(0.5,0.001,front-0.012),p(-0.5,0.001,front-0.012),
      plank,1.36,1.11);
    for (const dir of [-1,1]) {
      const u = (0.46 - q*0.15) * dir, d = back + (dir < 0 ? 0.053 : 0.167);
      triangle(s,p(u,0.002,d),p(u,0.002,d-0.014*dir),p(u-(0.32+0.25*q)*dir,0.002,d+0.013*dir),
        plank,0.77,0.77,1.0);
    }
  }
}

function logFloat(s: Surface, p: Frame, atEnd: boolean) {
  for (let i=0; i<4; i++) {
    const u = (i-1.5)*0.241;
    const a = p(u,-0.109,-0.498), b = p(u,-0.109,0.498);
    pole(s,a,b,0.123,0.122,i%2 === 0 ? cedar : endGrain,8);
    for (const d of atEnd ? [0.36,0.416] : [-0.416,-0.36]) {
      pole(s,p(u,-0.109,d-0.02),p(u,-0.109,d+0.02),0.132,0.132,twine,8,false);
    }
  }
  for (const dir of [-1,1]) {
    const d = atEnd ? 0.39 : -0.39;
    pole(s,p(0.385*dir,-0.047,d),p(0.49*dir,-0.047,d),0.037,0.037,twine);
  }
}

function rail(s: Surface, p: Frame, style: 'wood' | 'steel' | 'low', first: boolean, last: boolean, pier: boolean) {
  const metal = style === 'steel', low = style === 'low', h = low ? 0.17 : 0.55;
  const post = (u: number) => {
    const a = p(u,-0.12,-0.062);
    if (pier) a[1] = -0.19;
    pole(s,a,p(u,h,-0.062),0.056,0.046,metal ? blueSteel : cedar,8);
    pole(s,p(u,h-0.056,-0.062),p(u,h+0.012,-0.062),0.054,0.054,metal ? paint : endGrain,8);
    if (!metal) pole(s,p(u,h-0.128,-0.062),p(u,h-0.072,-0.062),0.052,0.053,twine,8,false);
  };
  post(first ? -0.443 : -0.5);
  if (last) post(0.443);
  block(s,p,-0.5,-0.151,-0.105,0.5,-0.029,0.014,metal ? blueSteel : cedar);
  if (low) return;
  const a = first ? -0.443 : -0.5, b = last ? 0.443 : 0.5;
  if (metal) {
    block(s,p,a,0.13,-0.079,b,0.19,-0.037,sky);
    block(s,p,a,0.43,-0.101,b,0.51,-0.02,paint);
    block(s,p,a,0.029,-0.09,b,0.068,-0.024,bronze);
  } else {
    // Overlapping rope ends hide the joins at the two posts.
    for (const y of [0.25,0.45]) {
      const span = (t:number) => p(a+(b-a)*t,y-0.28*t*(1-t),-0.062);
      for (let j=0; j<3; j++) {
        pole(s,span(j/3),span((j+1)/3),0.018,0.018,y>0.3 ? twine : endGrain,5,false);
      }
    }
  }
}

export function emitDeck(s: Surface, cells: DeckCell[], width: number, x: number, z: number) {
  const c = cells[z*width+x], { style,dx,dz } = c.deck!;
  const neighbor = (u:number,v:number) =>
    x+u < 0 || x+u >= width ? undefined : cells[(z+v)*width+x+u];
  const eastWest = style === 'logs' ? c.beh >= 0x76 : style === 'pier'
    ? c.mt === 0x344 || c.mt === 0x34c : style === 'span' || style === 'canopy';
  const frame = (nx: number, nz: number): Frame => {
    const p = wallFrame(x+0.5,c.surfaceY,z+0.5,nx,nz);
    return (u, v, d) => p(u,v+dx*(nz*u+nx*d)+dz*(-nx*u+nz*d),d);
  };
  const p = eastWest ? frame(1,0) : frame(0,1);
  if (style === 'logs') {
    logFloat(s,p,(c.beh & 1) === 1);
    return;
  }
  if (style === 'cycle') {
    block(s,p,-0.5,-0.135,-0.5,0.5,-0.028,0.5,blueSteel);
    block(s,p,-0.499,-0.028,-0.499,0.499,0,0.499,[0.39,0.57,0.68]);
    const sides = [[0,-1],[0,1],[1,0],[-1,0]].map(([u,v]) => neighbor(u,v)?.deck?.style === 'cycle');
    if (sides.every(Boolean)) {
      const long = neighbor(2,0)?.deck || neighbor(-2,0)?.deck;
      const q = long ? frame(1,0) : p;
      strip(s,q(-0.027,0.003,0.22),q(0.027,0.003,0.22),q(0.027,0.003,-0.22),q(-0.027,0.003,-0.22),paint);
    }
  } else if (style === 'steps') {
    const flat = wallFrame(x+0.5,c.surfaceY,z+0.5,0,1);
    for (let i=0; i<5; i++) {
      const a = i*0.2 - 0.5, y = (a+0.1)*dz;
      block(s,flat,-0.492,y-0.185,a,0.492,y,a+0.20,cedar);
      block(s,flat,-0.5,y-0.042,a,0.5,y+0.012,a+0.226,endGrain);
    }
  } else {
    boardwalk(s,p,x,z,style === 'pier' || style === 'raft' || style === 'landing');
  }
  for (const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const n = neighbor(nx,nz);
    if (n?.deck || !n || (style === 'steps' && nz) || (style === 'span' && nx) ||
        (style === 'canopy' && nx) || (style === 'landing' && nz < 0)) continue;
    if (!n.col && !n.isWater && n.elev !== 1 && c.elev !== 15) continue;
    const edge = frame(nx,nz);
    const side: Frame = (u,v,d) => edge(u,v,d+0.5);
    const start = neighbor(-nz,nx)?.deck?.style !== style;
    const end = neighbor(nz,-nx)?.deck?.style !== style;
    const support = c.elev !== 15 && (c.surfaceY < 0.4 || (nx ? z : x)%3 === 0);
    rail(s,side,style === 'cycle' ? 'steel' : style === 'pier' || style === 'raft' ? 'low' : 'wood',
      start,end,support);
  }
}
