import { describe, expect, it } from 'vitest';
import { emitFurniture, locateFurniture } from './fieldFurniture';
import { rounded, wallFrame } from './fieldGeometry';

const cell = (mt: number) => ({mt,isWater:false,isDoor:false,col:mt ? 1 : 0,kind:mt?'indoorWall':'floor'});

describe('matched furniture footprints', () => {
  it('joins a whole table once and keeps the aisle and a neighboring table separate', () => {
    const grid = [0,0x248,0x249,0x248,0x25e,0,0x250,0x251,0x250,0x251].map(cell);
    const map = locateFurniture(grid,5,'generic_building',new Uint8Array(10))!;
    expect(map.size).toBe(8);
    expect(map.get(1)).toEqual({piece:'tea',width:2,depth:2,start:1});
    expect(map.get(7)).toBe(map.get(1));
    expect(map.get(9)?.start).toBe(3);
    expect(map.has(5)).toBe(false);
  });

  it('rejects partial, row-wrapped, foreign, walkable and warp footprints', () => {
    const grid = [0,0x21a,0x21b,0x222,0x223].map(cell);
    const foreign = new Uint8Array(5);
    const locate = () => locateFurniture(grid,2,'brendans_mays_house',foreign);
    expect(locate()?.size).toBe(0);
    grid.shift();
    expect(locate()?.size).toBe(4);
    foreign[3]=1;
    expect(locate()?.size).toBe(0);
    foreign[3]=0;
    grid[1].col=0;
    expect(locate()?.size).toBe(0);
    grid[1].col=1;
    grid[1].isDoor=true;
    expect(locate()?.size).toBe(0);
    grid.pop();
    expect(locate()?.size).toBe(0);
  });

  it('recognizes the book set by the house script after moving in', () => {
    for (const tiles of [[0x21a,0x21b,0x293,0x223],[0x2b9,0x2ba,0x293,0x2c2]]) {
      expect(locateFurniture(tiles.map(cell),2,'brendans_mays_house',new Uint8Array(4))?.get(0)?.piece).toBe('book');
    }
  });

  it.each(['tea','pine','book','linen','bed','roseBed','long','work','desk','lectern','computer','station'] as const)(
    'keeps %s geometry in the occupied cells with space to see across', piece => {
      const width = piece==='desk'||piece==='bed'||piece==='roseBed'?1:2;
      const depth = piece==='work'?3:piece==='lectern'||piece==='computer'?1:width;
      const vertices: number[][] = [];
      emitFurniture({tri:(...v)=>{vertices.push(v.slice(0,3),v.slice(4,7),v.slice(8,11));}},
        0,0,0,{piece,width,depth,start:0});
      expect(vertices.length).toBeGreaterThan(150);
      expect(vertices.every(([x,y,z])=>x>=0 && x<=width && z>=0 && z<=depth && y>=0)).toBe(true);
      expect(Math.max(...vertices.map(v=>v[1]))).toBeLessThan(['work','station','computer'].includes(piece)?0.98:0.76);
    });
});

it('winds all bevels and caps away from the center even on a rotated frame', () => {
  let faces = 0;
  rounded({tri:(...v)=>{
    expect(v.every(Number.isFinite)).toBe(true);
    expect(v[12]*v[0]+v[13]*v[1]+v[14]*v[2]).toBeGreaterThan(0);
    faces++;
  }},wallFrame(0,0,0,-1,0),-0.31,-0.2,-0.18,0.31,0.2,0.18,0.056,[1,1,1]);
  expect(faces).toBeGreaterThan(40);
});
