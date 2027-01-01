import { block, pole, rounded, strip, triangle, type Surface, type Frame, type Ink } from './fieldGeometry';
import { brass, cottageDoor, cream, flowerBox, honey, lantern, oak, roundLight, walnut } from './fieldJoinery';
import type { BuildingStyle } from './fieldBuildings';

const porcelain: Ink=[1.16,1.08,0.92];
const snow: Ink=[1.24,1.27,1.28];
const chalk: Ink=[0.87,0.82,0.66];
const ink: Ink=[0.036,0.063,0.092];
const lagoon: Ink=[0.038,0.40,0.46];
const blue: Ink=[0.039,0.245,0.68];
const indigo: Ink=[0.064,0.121,0.26];
const cedar: Ink=[0.51,0.21,0.061];
const terracotta: Ink=[1.06,0.235,0.066];
const berry: Ink=[1.19,0.067,0.081];
const elm: Ink=[0.045,0.28,0.185];
const mint: Ink=[0.59,0.93,0.82];

export interface Scheme {
  style: BuildingStyle;
  height: number;
  rise: number;
  plaster: Ink;
  trim: Ink;
  roof: Ink;
  accent: Ink;
}

export function architecture(style: BuildingStyle, seed: number): Scheme {
  const make=(height: number, rise: number, plaster: Ink, trim: Ink, roof: Ink, accent: Ink): Scheme =>
    ({style,height,rise,plaster,trim,roof,accent});
  switch (style) {
    case 'garden': return make(1.69,1.16,[1.20,0.91,0.56],oak,seed%2 ? terracotta : [0.91,0.143,0.044],elm);
    case 'lodge': return make(1.64,1.28,[0.94,0.66,0.35],walnut,[0.51,0.14,0.096],cedar);
    case 'coast': return make(1.60,0.86,[1,0.89,0.68],lagoon,seed%2 ? blue : [0.045,0.54,0.57],lagoon);
    case 'island': return make(1.71,0.39,snow,porcelain,blue,blue);
    case 'bungalow': return make(1.48,1.07,[0.96,0.63,0.28],oak,[0.86,0.52,0.105],elm);
    case 'clinic': return make(1.78,0.70,snow,[0.91,0.19,0.12],berry,[0.69,0.042,0.069]);
    case 'shop': return make(1.64,0.78,porcelain,blue,[0.055,0.42,0.96],blue);
    case 'arena': return make(2.25,0.73,[0.63,0.86,0.71],indigo,elm,lagoon);
    case 'laboratory': return make(1.89,0.85,[1.16,1,0.68],indigo,lagoon,[0.024,0.34,0.36]);
    case 'gallery': return make(2.84,0.69,[0.76,0.88,0.86],lagoon,[0.034,0.43,0.49],indigo);
    case 'pier': return make(1.98,0.85,porcelain,indigo,[0.076,0.39,0.76],blue);
    case 'brick': return make(2.80,0.47,[0.93,0.385,0.183],cream,[0.14,0.22,0.29],indigo);
    case 'office': return make(3.99,0.55,[0.86,0.65,0.36],porcelain,indigo,[0.105,0.25,0.29]);
    case 'market': return make(3.92,0.45,[1.02,0.81,0.59],snow,[0.036,0.41,0.51],berry);
    case 'inn': return make(2.85,1.17,[1,0.75,0.53],oak,[0.82,0.195,0.116],elm);
    case 'observatory': return make(2.90,0.36,snow,indigo,[0.36,0.56,0.68],blue);
    case 'league': return make(3.15,0.985,porcelain,[0.94,0.65,0.21],[0.065,0.245,0.38],[0.10,0.20,0.47]);
    case 'festival': return make(1.98,1.14,[1.09,0.70,0.55],[0.63,0.095,0.27],[0.95,0.12,0.25],[0.32,0.15,0.57]);
    case 'station': return make(1.72,0.59,[0.77,0.87,0.81],indigo,blue,lagoon);
    case 'hall': return make(2.03,0.85,[1.08,0.92,0.53],walnut,[0.43,0.22,0.46],berry);
    case 'workshop': return make(1.91,0.79,[0.99,0.72,0.50],ink,[0.67,0.18,0.064],indigo);
    case 'cottage': return make(1.62,1.05,[1.16,0.93,0.59],oak,seed%2 ? [0.10,0.41,0.54] : terracotta,seed%2 ? cedar : elm);
  }
}

// Thin layers of paint are a single face. Only the reveal, fascia, stools
// and projecting frames need the extra surfaces visible at grazing angles.
function paint(s:Surface,p:Frame,l:number,b:number,r:number,t:number,d:number,color:Ink,lo=0.86,hi=1) {
  strip(s,p(l,b,d),p(r,b,d),p(r,t,d),p(l,t,d),color,lo,hi);
}

function glass(s:Surface,p:Frame,l:number,b:number,r:number,t:number,d:number,light=false) {
  const w=r-l, h=t-b;
  paint(s,p,l,b,r,t,d,light?[0.19,0.68,0.91]:[0.087,0.46,0.69],0.32,1.53);
  strip(s,p(l,b+0.36*h,d+0.002),p(l+w*0.17,b+0.36*h,d+0.002),
    p(l+w*0.54,t,d+0.002),p(l+w*0.37,t,d+0.002),[0.61,1.02,1.19],0.38,1.13);
  strip(s,p(l+0.43*w,b+h*0.56,d+0.002),p(l+0.53*w,b+h*0.56,d+0.002),
    p(l+0.78*w,t,d+0.002),p(l+0.68*w,t,d+0.002),[0.46,0.95,1.11],0.56,1.09);
  paint(s,p,l,b,r,b+0.048*h,d+0.003,[0.19,0.54,0.63]);
}

function casement(s:Surface,p:Frame,u:number,y:number,w:number,h:number,trim:Ink,shutters?:Ink) {
  const l=u-w/2,r=u+w/2,top=y+h;
  block(s,p,l-0.048,y-0.05,0,r+0.048,top+0.052,0.071,trim);
  paint(s,p,l-0.014,y-0.018,r+0.014,top+0.017,0.074,ink);
  glass(s,p,l,y,r,top,0.076,true);
  paint(s,p,l,y+h*0.64,r,y+h*0.69,0.082,trim);
  paint(s,p,u-0.013,y,u+0.013,top,0.083,trim);
  block(s,p,l-0.082,y-0.066,0.036,r+0.082,y-0.017,0.115,cream);
  if (!shutters) return;
  for (const sign of [-1,1]) {
    const x=u+sign*(w/2+0.113);
    block(s,p,x-0.065,y-0.024,0.018,x+0.065,top+0.031,0.070,shutters);
    for(let i=0;i<6;i++) {
      const v=y+0.043+i*(h-0.052)/6;
      paint(s,p,x-0.052,v,x+0.052,v+0.045,0.074,shutters,0.61,1.5);
    }
    for(const v of [y+0.01,top-0.019]) paint(s,p,x-0.05,v,x+0.05,v+0.016,0.078,brass);
  }
}

// A crossed roof over the threshold. The rear of each slope penetrates
// the main pitch so the dormer reads as part of the roof from the side.
function gable(s:Surface,p:Frame,y:number,w:number,rise:number,d:number,back:number,scheme:Scheme,oculus:boolean) {
  const peak=y+rise, trim=scheme.style==='lodge'?honey:porcelain;
  triangle(s,p(-w,y,d),p(w,y,d),p(0,peak,d),scheme.plaster,0.77,0.77,1.12);
  strip(s,p(-w,y,back),p(w,y,back),p(w,y,d),p(-w,y,d),oak,0.46,0.77);
  for (const sign of [-1,1]) {
    const x=sign*w;
    const eave=p(x,y,d+0.073), ridge=p(0,peak,d+0.073);
    const far=p(x,y,back), rear=p(0,peak,back);
    if (sign===1) strip(s,ridge,eave,far,rear,scheme.roof,1.04,0.89,0.71);
    else strip(s,eave,ridge,rear,far,scheme.roof,1.04,0.89,0.71);
    const l=sign<0?x:0, r=sign>0?x:0;
    const yl=sign<0?y:peak,yr=sign>0?y:peak;
    strip(s,p(l,yl-0.066,d+0.074),p(r,yr-0.066,d+0.074),p(r,yr,d+0.074),p(l,yl,d+0.074),trim,0.74,1.19);
    pole(s,p(x,y,d+0.074),p(0,peak,d+0.074),0.028,0.037,scheme.roof,5);
  }
  block(s,p,-w,y-0.045,d-0.105,w,y+0.016,d+0.034,trim);
  if (oculus) roundLight(s,p,0,y+rise*0.37,d+0.01,Math.min(0.195,rise*0.29),trim);
}

export function residential(style:BuildingStyle) {
  return style==='garden'||style==='cottage'||style==='lodge'||style==='bungalow'||style==='coast'||style==='island';
}

export function houseFront(s:Surface,p:Frame,scheme:Scheme,door:boolean,window:boolean,seed:number) {
  const {style,accent,trim,height}=scheme;
  const sea=style==='coast'||style==='island';
  if (door) {
    cottageDoor(s,p,accent);
    rounded(s,p,-0.485,0,0.066,0.485,0.062,0.284,0.044,chalk);
    if (style==='island') {
      block(s,p,-0.56,1.221,0,0.56,1.295,0.285,accent);
      block(s,p,-0.59,1.295,0,0.59,1.36,0.298,snow);
    } else {
      if (style==='coast') {
        awning(s,p,1.311,0.593,scheme.roof,7);
      } else if (style==='bungalow') {
        block(s,p,-0.61,1.22,0,0.61,1.302,0.265,honey);
        for (let i=-4;i<=4;i++) {
          const a=0.13*i;
          pole(s,p(a,1.293,0.297),p(a,1.575,0),0.076,0.074,scheme.roof,6);
        }
      } else {
        const rise=style==='lodge'?0.525:height-0.75;
        gable(s,p,1.26,style==='lodge'?0.84:0.66,rise,0.28,-1.06,scheme,style==='garden');
        if (style==='cottage') {
          for (const dir of [-1,1]) {
            pole(s,p(0,1.275,0.305),p(0.34*dir,1.605,0.305),0.029,0.032,oak,5);
          }
          block(s,p,-0.039,1.25,0.28,0.039,1.22+rise,0.329,oak);
        }
      }
      for (const dir of [-1,1]) {
        const x=dir*0.436;
        block(s,p,x-0.033,0.02,0.117,x+0.033,style==='coast'?1.43:1.286,0.205,trim);
        pole(s,p(x,0.97,0.162),p(dir*0.573,1.239,0.231),0.03,0.038,trim,4);
        block(s,p,x-0.049,0.035,0.103,x+0.049,0.202,0.222,chalk);
        block(s,p,x-0.049,1.165,0.103,x+0.049,1.225,0.232,brass);
      }
    }
    return;
  }
  if (window) {
    if (style==='bungalow') roundLight(s,p,0,0.831,0.026,0.325,honey);
    else {
      casement(s,p,0,0.545,0.445,0.57,sea?porcelain:cream,accent);
      if (style==='garden'||style==='cottage' && seed%2===0) flowerBox(s,p,0,0.445,0.047,seed);
      else if (sea) block(s,p,-0.38,1.148,0,0.38,1.191,0.174,accent);
    }
  } else {
    lantern(s,p,0,0.98,0.17);
  }
}

export function chimney(s:Surface,p:Frame,top:number) {
  block(s,p,-0.157,top-1.05,-0.168,0.157,top+0.249,0.168,[0.69,0.215,0.106]);
  for(let i=0;i<4;i++) {
    const y=top-0.293+i*0.14;
    block(s,p,-0.165,y,-0.175,0.165,y+0.012,0.175,[0.87,0.58,0.39]);
  }
  block(s,p,-0.195,top+0.17,-0.203,0.195,top+0.256,0.203,cream);
  block(s,p,-0.134,top+0.256,-0.136,0.134,top+0.36,0.136,walnut);
}

type Emblem = 'leaf'|'compass'|'star'|'gem'|'clock'|'sun';

// Relief signs stay readable from both across the street and right up
// against a counter. The painted enamel floats just above a brass bezel.
function medallion(s:Surface,p:Frame,y:number,d:number,r:number,field:Ink,symbol:Emblem) {
  const q=(a:number,b:number,v=0)=>p(r*a,y+r*b,d+v);
  pole(s,q(0,0),q(0,0,0.054),r,r*0.95,brass,20);
  pole(s,q(0,0,0.052),q(0,0,0.067),r*0.824,r*0.809,field,20);
  if (symbol==='leaf') {
    for (const dir of [-1,1]) {
      const tip=q(dir*0.59,dir>0?0.5:0.29,0.08);
      const root=q(0,-0.24,0.08);
      const a=dir>0 ? root : tip,b=dir>0 ? tip : root;
      triangle(s,a,q(dir*0.515,-0.18,0.087),b,snow);
      triangle(s,b,q(dir*0.058,dir>0?0.45:0.24,0.087),a,mint);
    }
    pole(s,q(0,-0.57,0.085),q(0,0,0.085),r*0.086,r*0.051,snow,5);
    return;
  }
  if (symbol==='clock') {
    for(let i=0;i<12;i++) {
      const t=i*Math.PI/6;
      const ray=(l:number)=>q(Math.sin(t)*l,Math.cos(t)*l,0.08);
      pole(s,ray(i%3?0.59:0.48),ray(0.692),r*0.04,r*0.04,indigo,4,false);
    }
    pole(s,q(0,0,0.084),q(0.41,0.32,0.084),0.016,0.01,ink,5);
    pole(s,q(0,0,0.086),q(-0.27,0.19,0.086),0.023,0.017,ink,5);
    return;
  }
  const points = symbol==='star' ? 5 : symbol==='sun' ? 8 : 4;
  for(let i=0;i<points;i++) {
    const a=i*2*Math.PI/points;
    const corner=(t:number,rad:number)=>q(-Math.sin(t)*rad,Math.cos(t)*rad,0.079);
    const tip=corner(a,symbol==='gem' && i%2===1 ? 0.51 : 0.74);
    const c=q(0,0,0.11);
    triangle(s,c,corner(a-Math.PI/points,0.294),tip,porcelain);
    triangle(s,c,tip,corner(a+Math.PI/points,0.294),symbol==='compass'?mint:brass);
  }
}

// Continuous curved eyebrow above the automatic doors. Each segment has a
// cream lower soffit, a coloured face and a highlight running over its edge.
function canopy(s:Surface,p:Frame,y:number,w:number,rise:number,color:Ink) {
  const point=(n:number,off:number,d:number)=>{
    const a=(n/16-0.5)*Math.PI;
    return p(w*Math.sin(a),y+rise*Math.cos(a)+off,d);
  };
  for (let i=0;i<16;i++) {
    const a=(v:number,d:number)=>point(i,v,d);
    const b=(v:number,d:number)=>point(i+1,v,d);
    strip(s,a(0,0.337),b(0,0.337),b(0.137,0.337),a(0.137,0.337),color,0.73,1.24);
    strip(s,a(-0.044,0.316),b(-0.044,0.316),b(0,0.337),a(0,0.337),porcelain);
    strip(s,a(0.137,0.337),b(0.137,0.337),b(0.137,-0.52),a(0.137,-0.52),color,1.14,0.85);
    strip(s,a(-0.044,0),b(-0.044,0),b(-0.044,0.316),a(-0.044,0.316),cream,0.55,0.76);
  }
  for (const sign of [-1,1]) {
    const x=sign*w;
    block(s,p,x-0.038,y-0.068,0,x+0.038,y+0.129,0.332,color);
  }
}

function awning(s:Surface,p:Frame,y:number,w:number,accent:Ink,bands:number) {
  for (let i=0; i<bands; i++) {
    const l=-w+2*w*i/bands,r=-w+2*w*(i+1)/bands;
    const color=i%2?porcelain:accent;
    strip(s,p(l,y,0.368),p(r,y,0.368),p(r,y+0.248,0),p(l,y+0.248,0),color,1.17,0.86);
    strip(s,p(l,y+0.248,0),p(r,y+0.248,0),p(r,y,0.368),p(l,y,0.368),color,0.5,0.72);
    const hem=(j:number)=>p(l+(r-l)*j/6,y-0.037-0.054*Math.sin(j*Math.PI/6),0.366);
    for (let j=0;j<6;j++) {
      strip(s,hem(j),hem(j+1),p(l+(r-l)*(j+1)/6,y,0.368),p(l+(r-l)*j/6,y,0.368),color,0.71,1);
    }
  }
  for(const d of [-1,1]) {
    const x=w*d;
    pole(s,p(x,y-0.16,0),p(x,y,0.35),0.015,0.013,brass,5,false);
    pole(s,p(x,y+0.25,0),p(x,y,0.364),0.021,0.016,porcelain,5,false);
  }
}

function glazedEntry(s:Surface,p:Frame,w:number,color:Ink) {
  const inset=w-0.066;
  block(s,p,-w,0,0,w,1.26,0.068,ink);
  for (const dir of [-1,1]) {
    const x=dir*(w-0.026);
    block(s,p,x-0.039,0.022,0.066,x+0.039,1.238,0.098,color);
    const l=dir<0?-inset:0.011, r=dir>0?inset:-0.011;
    glass(s,p,l,0.09,r,1.201,0.076);
    paint(s,p,l,0.443,r,0.499,0.082,mint);
    paint(s,p,l,0.411,r,0.431,0.082,porcelain);
    paint(s,p,l,0.106,r,0.167,0.082,color);
    const grip=dir*0.075;
    block(s,p,grip-0.015,0.43,0.078,grip+0.015,0.685,0.127,brass);
  }
  block(s,p,-w-0.033,1.17,0.041,w+0.033,1.25,0.127,color);
  block(s,p,-w,0.013,0.041,w,0.116,0.12,color);
  rounded(s,p,-w-0.06,0,0.065,w+0.06,0.052,0.26,0.037,chalk);
}

function showcase(s:Surface,p:Frame,scheme:Scheme) {
  block(s,p,-0.384,0.295,0,0.384,1.128,0.074,scheme.trim);
  paint(s,p,-0.342,0.332,0.342,1.091,0.079,ink);
  glass(s,p,-0.33,0.347,0.33,1.073,0.082,true);
  if (scheme.style==='shop'||scheme.style==='market') {
    for(const row of [0,1]) {
      const h=0.367+row*0.265;
      for(let i=0; i<5; i++) {
        const x=-0.31+i*0.125;
        const c=[berry,cream,mint,blue,honey][(i+row*3)%5];
        const y=h+0.115+0.039*((i+row)%3);
        paint(s,p,x,h,x+0.1,y,0.087,c);
        paint(s,p,x+0.005,y-0.071,x+0.095,y-0.041,0.09,porcelain);
      }
      paint(s,p,-0.33,h-0.017,0.33,h+0.029,0.094,cream);
    }
    paint(s,p,-0.33,0.881,0.33,0.914,0.091,porcelain);
  } else {
    for (const x of [-0.126,0.126]) paint(s,p,x-0.012,0.332,x+0.012,1.082,0.089,porcelain);
    paint(s,p,-0.33,0.817,0.33,0.855,0.089,porcelain);
  }
  block(s,p,-0.403,0.274,0.039,0.403,0.343,0.138,porcelain);
}

function banner(s:Surface,p:Frame,scheme:Scheme,slot:number) {
  const x=((slot%2)*2-1)*0.04, y=scheme.height-0.3;
  const tip=Math.max(0.38,y-1.09);
  const theme=scheme.style==='league' ? scheme.accent : scheme.roof;
  pole(s,p(x-0.25,y,0.078),p(x+0.25,y,0.078),0.023,0.023,brass,6);
  for(const sign of [-1,1]) pole(s,p(x+sign*0.216,y,0),p(x+sign*0.216,y,0.097),0.024,0.019,brass,5);
  paint(s,p,x-0.182,tip,x+0.182,y,0.094,theme,1.1,0.65);
  triangle(s,p(x-0.182,tip,0.094),p(x,tip-0.158,0.128),p(x+0.182,tip,0.094),theme,1.1,1.17,1.1);
  for (const sign of [-1,1]) {
    const edge=sign*0.161+x;
    paint(s,p,edge-0.009,tip,edge+0.009,y,0.098,brass);
    const a=p(x,tip+0.127,0.104), b=p(edge,tip+0.28,0.104);
    const c=p(edge,tip+0.34,0.104), d=p(x,tip+0.182,0.104);
    if (sign>0) strip(s,a,b,c,d,cream);
    else strip(s,b,a,d,c,cream);
  }
}

function portico(s:Surface,p:Frame,w:number,y:number,scheme:Scheme) {
  const pillar=scheme.style==='arena'?mint:porcelain;
  for (const dir of [-1,1]) {
    const u=(w+0.084)*dir;
    block(s,p,u-0.104,0,0,u+0.104,0.196,0.248,chalk);
    pole(s,p(u,0.19,0.141),p(u,y,0.141),0.095,0.075,pillar,8);
    pole(s,p(u,y-0.139,0.141),p(u,y-0.09,0.141),0.081,0.109,brass,8);
    block(s,p,u-0.12,y-0.085,0,u+0.12,y+0.032,0.267,pillar);
  }
  block(s,p,-w-0.278,y,0,w+0.278,y+0.086,0.315,pillar);
  block(s,p,-w-0.215,y+0.086,0,w+0.215,y+0.282,0.289,scheme.accent);
  block(s,p,-w-0.256,y+0.282,0,w+0.256,y+0.343,0.335,brass);
}

export function publicEntry(s:Surface,p:Frame,scheme:Scheme,count:number) {
  const {style,accent,trim,roof}=scheme;
  const w=count*0.5-0.069;
  glazedEntry(s,p,w,accent);
  switch(style) {
    case 'clinic':
      canopy(s,p,1.246,0.958,0.489,berry);
      medallion(s,p,1.571,0.338,0.248,berry,'leaf');
      break;
    case 'shop':
      awning(s,p,1.292,0.616,blue,7);
      medallion(s,p,1.615,0.282,0.19,blue,'gem');
      break;
    case 'festival':
      canopy(s,p,1.248,0.828,0.64,trim);
      medallion(s,p,1.644,0.348,0.244,accent,'star');
      break;
    case 'station':
    case 'pier':
    case 'laboratory':
    case 'workshop':
      portico(s,p,w,1.26,scheme);
      medallion(s,p,1.564,0.35,0.204,style==='pier'?snow:accent,
        style==='pier'?'clock':style==='laboratory'?'compass':'sun');
      break;
    case 'inn':
    case 'market':
      awning(s,p,1.297,w+0.377,accent,11);
      for (const sign of [-1,1]) lantern(s,p,sign*(w+0.182),0.922,0.155);
      break;
    case 'arena':
    case 'league':
    case 'office':
    case 'hall':
    case 'gallery':
      portico(s,p,w,1.292,scheme);
      gable(s,p,1.679,w+0.345,0.45,0.308,-0.05,scheme,false);
      medallion(s,p,1.683,0.394,0.243,accent,
        style==='league'?'sun':style==='gallery'?'compass':style==='office'?'gem':'star');
      break;
    case 'observatory':
      canopy(s,p,1.259,0.934,0.54,roof);
      medallion(s,p,1.56,0.351,0.23,indigo,'compass');
      break;
    default:
      canopy(s,p,1.22,w+0.19,0.224,accent);
  }
}

// A wall panel is one tile wide, including at inside corners and steps
// in the plan. Keep pilasters and glass on their own side of the seam.
export function publicBay(s:Surface,p:Frame,scheme:Scheme,front:boolean,door:boolean,
  dist:number,slot:number,corner:boolean,window:boolean) {
  const {style,accent,height,trim}=scheme;
  const upper=height>2.6;
  const formal=style==='arena'||style==='league'||style==='gallery'||style==='hall';
  const shop=style==='shop'||style==='market';
  if (!door) {
    if (front && formal && dist===1) banner(s,p,scheme,slot);
    else if (front && shop) {
      showcase(s,p,scheme);
      awning(s,p,1.23,0.452,accent,5);
    } else if (front && style==='clinic') {
      if (dist===1) showcase(s,p,scheme);
      else {
        roundLight(s,p,0,0.791,0.031,0.284,trim);
        flowerBox(s,p,0,0.376,0.03,slot);
      }
    } else if (front && (style==='observatory' || style==='laboratory' || style==='station')) {
      if (dist===1) roundLight(s,p,0,0.81,0.033,0.251,accent);
      else showcase(s,p,scheme);
    } else if (window || front && (!corner || dist%2===0)) {
      if (formal || style==='pier') {
        casement(s,p,0,0.428,0.418,0.695,porcelain);
        block(s,p,-0.313,1.147,0,0.313,1.224,0.149,accent);
      } else if (style==='brick' || style==='inn') {
        casement(s,p,0,0.457,0.436,0.625,porcelain,accent);
        if (slot%2===0 && front) flowerBox(s,p,0,0.345,0.029,slot);
      } else showcase(s,p,scheme);
    } else if (front) lantern(s,p,0,0.939,0.162);
    if (front && (style==='clinic'||style==='station'||style==='laboratory')) {
      block(s,p,-0.5,1.26,0,0.5,1.318,0.066,accent);
    }
  }
  if (upper) {
    const tall=height>3.5;
    const overDoor=front && (door || dist===1 && formal);
    const floorY=1.395;
    if (!overDoor) block(s,p,-0.5,floorY,0,0.5,floorY+0.09,0.118,trim);
    const rowCount=tall?2:1;
    for(let j=0;j<rowCount;j++) {
      if (!j && overDoor && (formal||style==='office'||style==='observatory')) continue;
      const sill=1.692+j*1.073;
      if (front || window || slot%2===0) {
        const wide=style==='office'||style==='market'||style==='observatory';
        casement(s,p,0,sill,wide ? 0.699:0.449,wide?0.587:0.648,wide?accent:porcelain);
        if (!wide) block(s,p,-0.341,sill+0.68,0,0.341,sill+0.743,0.132,trim);
      }
      if (j===1) block(s,p,-0.5,sill-0.186,0,0.5,sill-0.125,0.07,trim);
    }
  }
}

export function cupola(s:Surface,p:Frame,scheme:Scheme,r:number) {
  const {style,accent,trim}=scheme;
  const observatory=style==='observatory', island=style==='island';
  const metal=style==='league'?brass:porcelain;
  // The skirt starts inside the main pitch. It also seals the visible
  // daylight at the foot of the dome on the far side of the roof.
  pole(s,p(0,-1.03,0),p(0,0.04,0),r*0.98,r*0.98,trim,20);
  pole(s,p(0,-0.034,0),p(0,0.104,0),r*1.098,r*1.09,metal,20);
  const layer=(i:number,j:number,bump=0)=>{
    const u=Math.PI*0.1*i,v=Math.PI*0.1*j;
    const radius=r*Math.cos(u)+bump;
    return p(Math.sin(v)*radius,0.104+Math.sin(u)*r,Math.cos(v)*radius);
  };
  for(let j=0;j<20;j++) {
    const angle=observatory && (j===0 || j===19);
    const tint=angle?indigo:observatory?snow:island?blue:scheme.roof;
    for (let i=0;i<5;i++) {
      const a=layer(i,j), b=layer(i,j+1), c=layer(i+1,j+1), d=layer(i+1,j);
      strip(s,a,b,c,d,tint,0.74+i*0.089,0.88+i*0.089);
      if (!island && (observatory ? j===1||j===19 : j%4===0))
        pole(s,layer(i,j,0.019),layer(i+1,j,0.019),r*0.032,r*0.025,metal,5,false);
    }
  }
  if (observatory) {
    const barrel=p(0.37*r,0.984*r,1.28*r);
    pole(s,p(0,r*0.405,r*0.28),barrel,0.31*r,r*0.214,accent,12);
    pole(s,p(0.33*r,0.936*r,1.153*r),barrel,r*0.267,r*0.267,porcelain,12);
    pole(s,barrel,p(0.375*r,r,r*1.31),r*0.216,r*0.216,ink,12);
  } else if (!island) {
    pole(s,p(0,r,0),p(0,r+0.36,0),0.144,0.015,metal,8);
    pole(s,p(0,r+0.138,0),p(0,r+0.244,0),0.111,0.078,brass,8);
  }
}

export function roofFeature(s:Surface,p:Frame,scheme:Scheme,width:number) {
  switch (scheme.style) {
    case 'observatory': cupola(s,p,scheme,Math.min(width*0.32,1.405)); break;
    case 'league': cupola(s,p,scheme,Math.min(width*0.32,1.223)); break;
    case 'laboratory': cupola(s,p,scheme,Math.min(width*0.29,0.687)); break;
    case 'island': cupola(s,p,scheme,Math.min(width*0.29,0.696)); break;
    case 'pier':
    case 'gallery': {
      const w=0.536;
      block(s,p,-w,-1.08,-w,w,0.419,w,scheme.plaster);
      for(const i of [-1,1]) for(const j of [-1,1]) {
        block(s,p,i*w-0.04,-0.95,j*w-0.04,i*w+0.04,0.426,j*w+0.04,scheme.accent);
      }
      roundLight(s,p,0,0.041,w+0.003,0.292,scheme.trim);
      block(s,p,-0.655,0.405,-0.655,0.655,0.49,0.655,scheme.trim);
      pole(s,p(0,0.48,0),p(0,1.014,0),0.95,0.16,scheme.roof,4);
      pole(s,p(0,0.991,0),p(0,1.185,0),0.136,0.015,brass);
      break;
    }
  }
}
