import { expect, it } from 'vitest';
import { emitFitting, fitting } from './fieldInteriors';

const home = 'brendans_mays_house';
it('keeps mirrored desk interactions distinct, including both live power states', () => {
  for (const [off, on, notebook, device, wall] of [
    [0x25a,0x27f,0x25b,0x265,0x28f],
    [0x259,0x27e,0x258,0x257,0x22f],
  ]) {
    expect([off,on,notebook,device,wall].map(mt=>fitting(home,mt,0)))
      .toEqual(['pcOff','pc','journal','console','clock']);
    expect(fitting('lab',wall,0)).toBeUndefined();
  }
  expect(fitting('lab',2,0)).toBeUndefined();
  expect(fitting('generic_building',2,0x86)).toBe('tv');
  expect(fitting(home,0x255,0x85)).toBe('chart');
});

it('keeps every fixture on its interaction cell, with only wall decor proud of the wall', () => {
  for (const name of ['pc','pcOff','tv','journal','console','box','openBox','sink','oven','dish','low','cabinet','clock','chart'] as const) {
    const faces: number[][] = [];
    emitFitting({tri:(...v)=>faces.push(v)},0,0,0,name,[0.2,0.5,0.8]);
    const wall = name==='clock'||name==='chart';
    expect(faces.length,name).toBeGreaterThan(24);
    expect(faces.every(t=> t.every(Number.isFinite) && [0,4,8].every(i=>
      t[i]>=0 && t[i]<=1 && t[i+1]>=0 && t[i+1]<1.6 &&
      t[i+2]>=(wall?1:0) && t[i+2]<=(wall?1.16:1))),name).toBe(true);
  }
});
