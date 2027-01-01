import { expect, it } from 'vitest';
import { board, outlook, publicAccent, publicStyle, publicWall } from './fieldPublicRooms';
import { wallFrame } from './fieldGeometry';

it('keeps the school board inside its four blocked tiles and away from the teacher', () => {
  const verts:number[][]=[];
  board({tri:(...v)=>{for (const i of [0,4,8]) verts.push(v.slice(i,i+3));}},wallFrame(2,0,1,0,1));
  expect(verts.length).toBeGreaterThan(100);
  expect(verts.every(([x,y,z])=>x>=0 && x<=4 && y>=0.5 && y<1.6 && z>=1 && z<1.25)).toBe(true);
});

it('keeps glazing and trim clear of the camera in each wall direction', () => {
  for (const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const p=wallFrame(0,0,0,nx,nz);
    const pts:number[][]=[];
    const s={tri:(...v:number[])=>{for(const i of [0,4,8]) pts.push(v.slice(i,i+3));}};
    publicWall(s,p,'office',2.02,true);
    outlook(s,p,3,publicAccent('office'));
    outlook(s,p,4,publicAccent('campus'),true);
    expect(pts.every(([x,y,z])=>Math.abs(x*nz-z*nx)<=0.5 && x*nx+z*nz>=0 &&
      x*nx+z*nz<0.2 && y>=0 && y<=2.02)).toBe(true);
  }
});

it('selects room trim by function, leaving unfamiliar tile sets alone',()=>{
  expect(publicStyle('shop')).toBe('store');
  expect(publicStyle('oceanic_museum')).toBe('gallery');
  expect(publicStyle('fortree_gym')).toBe('gym');
  expect(publicStyle('test')).toBeUndefined();
});
