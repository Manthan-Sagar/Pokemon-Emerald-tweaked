import { expect, it } from 'vitest';
import { counter, shelf } from './fieldShops';

function collect() {
  const points: number[][] = [];
  const colors = new Set<string>();
  return {points,colors,tri(...v:number[]) {
    colors.add(v.slice(15,18).join(','));
    for (const i of [0,4,8]) points.push(v.slice(i,i+3));
  }};
}

it.each([[0x22b,-1],[0x233,-1],[0x2b3,1],[0x23c,1],[0x229,0]])(
  'orients stocked shelf %i toward its open aisle', (mt,direction) => {
    const data = collect();
    shelf(data,0,0,0,mt,true);
    expect(data.colors.size).toBeGreaterThan(7);
    expect(data.points.every(([x,y,z])=>x>=0 && y>=0 && z>=0 && x<=1 && z<=1)).toBe(true);
    const items = data.points.filter(([,y])=>y>0.15 && y<0.39);
    const depth = items.map(([x,,z])=>direction ? (x-0.5)*direction : z-0.5);
    expect(depth.reduce((a,b)=>a+b)/depth.length).toBeGreaterThan(0.05);
  });

it('joins counters across cells and keeps the attendant visible above the service point', () => {
  const cells = [0x221,0x205,0x221].map(mt=>({mt,propKind:'counter',col:1,beh:0x80}));
  const data = collect();
  counter(data,cells,3,1,0,0,'pokemon_center');
  const upper = data.points.filter(([,y])=>y>0.33);
  expect(Math.max(...upper.map(v=>v[1]))).toBeLessThan(0.4);
  expect(Math.min(...upper.map(v=>v[0]))).toBe(1);
  expect(Math.max(...upper.map(v=>v[0]))).toBe(2);
});
