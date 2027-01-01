import { block, pole, strip, triangle, type Frame, type Ink, type Surface } from './fieldGeometry';
import { brass, cream, honey, oak } from './fieldJoinery';

type Style = 'clinic' | 'store' | 'campus' | 'institute' | 'gallery' | 'auditorium' | 'port' | 'gym' | 'office';
const styles: Record<string,Style> = {
  pokemon_center:'clinic', shop:'store', pokemon_school:'campus', pokemon_day_care:'campus',
  lab:'institute', facility:'office', cable_club:'office', bike_shop:'store',
  battle_frontier_ranking_hall:'gallery', lilycove_museum:'gallery', oceanic_museum:'gallery',
  contest:'auditorium', pokemon_fan_club:'auditorium', pretty_petal_flower_shop:'campus',
  mossdeep_game_corner:'auditorium', mauville_game_corner:'auditorium',
  battle_frontier:'office', battle_arena:'gym', battle_dome:'gym',
  battle_factory:'office', battle_tent:'gym', battle_palace:'gallery',
  island_harbor:'port', trainer_hill:'gym',
};
const accents: Record<Style,Ink> = {
  clinic:[1.16,0.168,0.089],store:[0.069,0.386,0.863],campus:[0.072,0.477,0.247],
  institute:[0.096,0.484,0.787],office:[0.075,0.297,0.539],port:[0.067,0.38,0.4],
  gallery:[0.145,0.22,0.481],auditorium:[0.704,0.098,0.242],gym:[0.243,0.182,0.429],
};

export function publicStyle(key: string) {
  if (key.endsWith('_gym')) return 'gym';
  return styles[key] as Style | undefined;
}

export function publicAccent(style: Style) { return accents[style]; }

const silver: Ink = [0.563,0.652,0.713];
const white: Ink = [1.065,1.04,0.955];
const slate: Ink = [0.068,0.121,0.191];
const pearl: Ink = [0.763,0.866,0.879];
const lamp: Ink = [1.65,1.309,0.784];

export function publicWall(s: Surface, p: Frame, style: Style, h: number, joint: boolean) {
  const color = accents[style];
  const formal = style==='gallery'||style==='auditorium'||style==='gym';
  const warm = style==='campus'||style==='clinic'||formal;
  const base = formal ? slate : style==='clinic' ? [0.97,0.63,0.48] as Ink : style==='campus' ? honey : silver;
  const band = (low:number, high:number, ink:Ink, a:number, b:number) =>
    strip(s,p(-0.5,low,0),p(0.5,low,0),p(0.5,high,0),p(-0.5,high,0),ink,a,b);
  band(0,0.095,slate,0.31,0.84);
  band(0.095,0.458,base,0.68,1.09);
  band(0.458,0.531,color,0.65,1.19);
  band(0.531,0.562,formal ? brass : pearl,0.91,1.23);
  band(0.562,1.688,warm?[1.05,0.954,0.783]:white,1.11,0.896);
  band(1.688,1.777,color,0.92,0.63);
  band(1.777,h,formal?slate:pearl,0.74,0.41);
  block(s,p,-0.5,0.524,0.001,0.5,0.564,0.027,formal?brass:white);
  block(s,p,-0.5,1.776,0.001,0.5,1.848,0.066,formal?brass:color);
  if (joint) {
    block(s,p,-0.496,0.052,0.001,-0.432,1.791,0.036,formal?slate:silver);
    block(s,p,-0.481,0.101,0.035,-0.445,1.742,0.049,formal?brass:pearl);
  }
}

// A layered view through the window. Vary the shoreline, trees and sky
// across a run, using the slot along the wall for deterministic scenery.
export function outlook(s: Surface, p: Frame, side: number, trim: Ink, home=false) {
  const bottom=home ? 0.85 : 0.701, top=home ? 1.694 : 1.559;
  const left=-0.395, right=0.395;
  block(s,p,-0.436,bottom-0.043,0.001,0.436,top+0.041,0.041,home?oak:slate);
  strip(s,p(left,bottom,0.042),p(right,bottom,0.042),p(right,top,0.042),p(left,top,0.042),
    [0.528,1.132,1.75],1.56,0.74);
  for (let i=0; i<3; i++) {
    const a = -0.226+0.046*i+0.15*Math.cos(side);
    const y = top-0.17+0.014*Math.sin(i*2.56);
    pole(s,p(a,y,0.044),p(a,y,0.046+i*0.001),i===1?0.067:0.041,i===1?0.067:0.041,white,8);
  }
  const line=bottom+0.107;
  block(s,p,left,bottom,0.044,right,line+0.026,0.048,[0.172,0.485,0.223]);
  for (let i=0; i<5; i++) {
    const a = -0.39+i*0.152, d=0.049+i*0.001;
    const y = line+0.191+0.132*Math.cos(0.92*side+i*1.79);
    triangle(s,p(Math.max(a-0.24,left),line,d),p(Math.min(a+0.28,right),line,d),
      p(a+0.063,y,d),i%2 ? [0.17,0.62,0.61] : [0.289,0.676,0.369]);
  }
  const u=side%2?0.213:-0.212;
  pole(s,p(u,bottom,0.058),p(u,bottom+0.286,0.058),0.014,0.01,oak,6);
  for (let i=0; i<3; i++) {
    const a=u+0.052*(i-1), y=bottom+0.246+(i===1?0.076:0);
    pole(s,p(a,y,0.061),p(a,y,0.064+i*0.002),0.096,0.096,i===1?[0.43,0.84,0.21]:[0.147,0.493,0.096],8);
  }
  strip(s,p(-0.293,bottom+0.037,0.069),p(-0.247,bottom+0.037,0.069),
    p(0.269,top-0.022,0.069),p(0.201,top-0.022,0.069),[0.928,1.306,1.472]);
  block(s,p,-0.018,bottom,0.069,0.018,top,0.095,white);
  block(s,p,left,top-0.23,0.068,right,top-0.204,0.099,white);
  block(s,p,-0.461,bottom-0.07,0.001,0.461,bottom,0.156,home?honey:pearl);
  block(s,p,-0.449,top+0.021,0.001,0.449,top+0.069,0.113,trim);
  if (home) for (const sign of [-1,1]) {
    const x = sign*0.371;
    const tuck=bottom+0.299;
    for (let i=0; i<3; i++) {
      const a=x-0.091+i*0.06, b=x-0.055+i*0.036;
      const depth=0.116+0.013*(i%2);
      strip(s,p(b,tuck,depth),p(b+0.036,tuck,depth),p(a+0.061,top+0.048,depth),p(a,top+0.048,depth),trim,0.87,1.29-i*0.15);
      strip(s,p(a,bottom-0.001,depth),p(a+0.061,bottom-0.001,depth),p(b+0.036,tuck,depth),p(b,tuck,depth),trim,0.55,1.22-i*0.15);
    }
    block(s,p,x-0.061,tuck-0.023,0.102,x+0.061,tuck+0.027,0.146,cream);
  }
}

export function board(s:Surface, p:Frame) {
  block(s,p,-1.945,0.617,0,1.945,1.573,0.086,oak);
  block(s,p,-1.875,0.672,0.085,1.875,1.516,0.108,[0.055,0.268,0.184]);
  block(s,p,-1.918,0.623,0.074,1.918,0.687,0.207,honey);
  const chalk: Ink = [1.12,1.126,1];
  for (let i=0;i<5;i++) {
    const y=1.369-i*0.129;
    for (let j=0;j<3;j++) {
      const u=-1.639+j*0.502;
      block(s,p,u,y,0.107,u+0.235+0.162*Math.sin(i*3+j),y+0.019,0.111,chalk);
    }
  }
  for (let i=0;i<6;i++) {
    const point = (k:number) => p(0.931+0.527*Math.cos(k*Math.PI/3),1.094+0.296*Math.sin(k*Math.PI/3),0.122);
    const a = point(i);
    pole(s,a,point(i+1),0.009,0.009,chalk,4,false);
    pole(s,a,point(i+2),0.006,0.006,lamp,4,false);
    pole(s,a,p(0.931+0.527*Math.cos(i*Math.PI/3),1.094+0.296*Math.sin(i*Math.PI/3),0.14),0.036,0.036,cream,8);
  }
  block(s,p,-1.404,0.689,0.127,-1.251,0.72,0.154,chalk);
  block(s,p,0.431,0.689,0.127,0.764,0.756,0.201,slate);
}
