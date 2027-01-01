import { describe, expect, it } from 'vitest';
import { emitMosaic, gate, hallPlan, hallWall, recordConsole } from './fieldHalls';
import { wallFrame } from './fieldGeometry';

const plan = (mt: number, open = false) => {
  const cells = Array.from({length:7*14},()=>({mt:0x2e2,col:0,isDoor:false}));
  cells[2*7+3] = {mt:open ? 0x345 : 0x20a, col:open?0:1,isDoor:open};
  cells[3*7+3].mt=mt;
  return hallPlan(cells,7,'elite_four')!;
};

describe('ceremonial interiors',()=>{
  it('requires the whole console and keeps its control surface below a standing eye',()=>{
    const cells = Array.from({length:15},()=>({mt:0x2f6,col:1,isDoor:false}));
    cells[2].mt=0x2ea;
    cells[7].mt=0x2f2;
    cells[8].mt=0x2f3;
    expect(hallPlan(cells,5,'cable_club')).toBeUndefined();
    cells[6].mt=0x2f1;
    const hall=hallPlan(cells,5,'cable_club')!;
    expect(hall.archive).toBe(true);
    const p:number[][]=[];
    recordConsole({tri:(...args)=>{for(const j of [0,4,8]) p.push(args.slice(j,j+3));}},hall);
    expect(p.every(([x,y,z])=>x>=1 && x<=4 && y>=0 && y<=hall.height && z>=1 && z<=2)).toBe(true);
    expect(p.filter(([, ,z])=>z>1.33).every(([,y])=>y<0.61)).toBe(true);
  });
  it('uses the same finish on both sides of the gate state change',()=>{
    const colors = new Set<string>();
    for(const mt of [0x212,0x242,0x272,0x2a2,0x33e]) {
      const locked=plan(mt);
      expect(locked.corridor).toBe(false);
      expect(locked).toEqual(plan(mt,true));
      colors.add(locked.color.join(','));
    }
    expect(colors.size).toBe(5);
    expect(plan(0x2d1,true).corridor).toBe(true);
    expect(hallPlan([{mt:0x20a,col:1,isDoor:false}],1,'facility')).toBeUndefined();
  });

  it('reserves a clear center lane up to the rear of an open gate',()=>{
    for(const open of [false,true]) {
      const pts:number[][]=[];
      gate({tri:(...v)=>{for(const j of [0,4,8]) pts.push(v.slice(j,j+3));}},wallFrame(0,0,0,0,1),plan(0x242,open),open);
      expect(pts.every(v=>v.every(Number.isFinite))).toBe(true);
      expect(pts.some(([x,y,z])=> Math.abs(x)<0.34 && y>0.06 && y<1.21 && z>-0.9)).toBe(!open);
    }
  });

  it('keeps the floor inlay upward-facing and the wall trim clear of the adjacent camera',()=>{
    const hall=plan(0x212);
    const faces:number[][]=[];
    const s={tri:(...v:number[])=>faces.push(v)};
    emitMosaic(s,hall);
    expect(faces.length).toBeGreaterThan(50);
    expect(faces.every(v=>v[13]>0.99 && v[1]<0.02)).toBe(true);
    faces.length=0;
    for (let i=0;i<3;i++) hallWall(s,wallFrame(0,0,0,0,1),hall,i,true);
    expect(faces.every(v=>[2,6,10].every(i=>v[i]<0.413))).toBe(true);
  });
});
