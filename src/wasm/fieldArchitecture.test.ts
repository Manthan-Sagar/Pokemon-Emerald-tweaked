import { describe, expect, it } from 'vitest';
import { architecture, chimney, houseFront, publicBay, publicEntry, residential } from './fieldArchitecture';
import { wallFrame, type Surface } from './fieldGeometry';
import type { BuildingStyle } from './fieldBuildings';

const styles: BuildingStyle[]=['cottage','garden','clinic','shop','arena','laboratory','pier','gallery',
  'hall','brick','office','market','observatory','island','coast','bungalow','lodge','station',
  'festival','workshop','league','inn'];
const front=wallFrame(0,0,0,0,1);
function mesh() {
  const tris:number[][]=[];
  const surface:Surface={tri:(...v)=>tris.push(v)};
  return {tris,surface};
}

describe('street-level entrances',()=>{
  it.each(styles)('%s has finite outward faces and keeps its entrance out of the approach tile centre',style=>{
    const {tris,surface}=mesh(), scheme=architecture(style,0);
    if (residential(style)) houseFront(surface,front,scheme,true,false,1);
    else publicEntry(surface,front,scheme,1);
    const points=tris.flatMap(t=>[t.slice(0,3),t.slice(4,7),t.slice(8,11)]);
    const frontGlass=tris.filter(t=>t[14]>0.98 && t[17]>0.65 && t[15]<0.3 && t[1]<1.1);
    expect(frontGlass.length).toBeGreaterThan(0);
    expect(Math.min(...points.map(q=>q[1]))).toBeCloseTo(0);
    expect(Math.max(...points.map(q=>q[2]))).toBeLessThan(0.51);
    expect(Math.max(...points.filter(q=>q[1]<1.05).map(q=>q[2]))).toBeLessThan(0.3);
    expect(tris.every(t=>t.length===19 && t.every(Number.isFinite) &&
      Math.abs(Math.hypot(t[12],t[13],t[14])-1)<1e-6)).toBe(true);
    expect(tris.length).toBeLessThan(1400);
  });
  it('spans a two-tile opening with one pair of glass panels and the handles at the centre',()=>{
    const {tris,surface}=mesh();
    publicEntry(surface,front,architecture('gallery',0),2);
    const panes=tris.filter(t=>t[14]===1 && t[15]===0.087);
    expect(panes).toHaveLength(4);
    expect(Math.max(...panes.map(t=>t[4]))).toBeGreaterThan(0.82);
    const grips=tris.filter(t=>t[14]===1 && t[1]===0.43 && t[2]===0.127);
    expect(grips).toHaveLength(4);
    expect(grips.every(t=>Math.abs(t[0])<0.1)).toBe(true);
  });
  it('keeps upper floors and roof ornaments out of side streets',()=>{
    const {tris,surface}=mesh(),scheme=architecture('office',2);
    const east=wallFrame(3,0,2,1,0);
    publicBay(surface,east,scheme,false,false,1,2,true,true);
    const panes=tris.filter(t=>t[17]>0.85 && t[15]<0.3);
    expect(panes.some(t=>t[1]>2.6 && t[12]>0.99)).toBe(true);
    expect(tris.every(t=>t[0]>=3 && t[0]<3.3 && t[2]>=1.5 && t[2]<=2.5)).toBe(true);
    const cap=mesh();
    chimney(cap.surface,front,2.65);
    expect(cap.tris.some(t=>t[1]>2.65)).toBe(true);
    expect(cap.tris.some(t=>t[1]<2.65)).toBe(true);
  });
});
