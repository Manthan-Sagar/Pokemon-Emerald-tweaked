import { describe, it, expect } from 'vitest';
import { deckPitch, deckStyle, fieldFloors, floorAt, isBridgeShadow, resolveDecks, SPAN_HEIGHT, type DeckCell } from './fieldDecks';
import { emitDeck } from './fieldDeckGeometry';

function cell(mt: number, beh: number, elev: number, key = 'fortree'): DeckCell {
  const style = deckStyle(key, mt, beh, elev, 0);
  return { mt, beh, elev, col: 0, isWater: beh === 0x10, surfaceY: 0, deck: style ? { style, dx: 0, dz: 0 } : undefined };
}

describe('multi-level field crossings', () => {
  it('keeps both ends of a timber span flush with the banks and leaves room to pass under it', () => {
    const row = [cell(1,0,3), cell(0x2fe,0,4),cell(0x211,0,4),cell(0x210,0x70,15),
      cell(0x2f5,0,15), cell(0x215,0,4),cell(0x2fe,0,4),cell(1,0,3)];
    resolveDecks(row, row.length);
    const f = fieldFloors(row.length, row);
    for (let x = 1; x < row.length; x++) {
      expect(floorAt(f,x-1e-6,0.5,4)).toBeCloseTo(floorAt(f,x,0.5,4)!,5);
    }
    expect(floorAt(f,3.5,0.5,4)).toBeCloseTo(SPAN_HEIGHT);
    expect(floorAt(f,3.5,0.5,1)).toBeCloseTo(-0.09);
    expect(floorAt(f,4.5,0.5,1)).toBeCloseTo(-0.09);
    expect(floorAt(f,3.5,0.5,0)).toBeCloseTo(SPAN_HEIGHT);
    expect(floorAt(f,1.5,0.5,4)).toBeCloseTo(SPAN_HEIGHT/4);
    expect(deckPitch(f,1.5,0.5,0)).toBeGreaterThan(0.29);
    expect(deckPitch(f,1.5,0.5,Math.PI)).toBeLessThan(-0.18);
    expect(deckPitch(f,1.5,0.5,Math.PI/2)).toBeCloseTo(0);
    expect(deckPitch(f,3.5,0.5,0)).toBe(0);
    expect(deckPitch(f,0.75,0.5,0)).toBeLessThan(deckPitch(f,1,0.5,0));
    expect(floorAt(f,8,0.5,3)).toBeUndefined();
    expect(floorAt(f,0.5,-0.2,3)).toBeUndefined();
  });

  it('leaves the ground path open below the treetop walkway and connects the two flights of steps', () => {
    const cells = [cell(0x24e,0x78,15),cell(0x245,0x0a,0),cell(0x24d,0x0a,0),cell(1,0,3)];
    resolveDecks(cells, 1);
    const f = fieldFloors(1, cells);
    expect(floorAt(f,0.5,0.5,3)).toBe(0);
    expect(floorAt(f,0.5,0.5,4)).toBeCloseTo(SPAN_HEIGHT);
    for (let z = 1; z < 3; z += 0.0625) {
      expect(floorAt(f,0.5,z,3)).toBeCloseTo((3-z)*SPAN_HEIGHT/2,5);
    }
    const verts: number[] = [];
    emitDeck({ tri: (...args) => { verts.push(...args); } },cells,1,0,0);
    expect(verts.length).toBeGreaterThan(0);
    for (let i=0; i<verts.length; i+=19) {
      for (const j of [1,5,9]) expect(verts[i+j]).toBeGreaterThan(1.1);
      expect(Math.hypot(...verts.slice(i+12,i+15))).toBeCloseTo(1);
    }
  });

  it('distinguishes bridge shadow tiles and stairs from the upper cycling road', () => {
    expect(isBridgeShadow(0x70,1)).toBe(true);
    expect(deckStyle('mauville',0x334,0x70,1,0)).toBeUndefined();
    expect(deckStyle('mauville',0x334,0x70,0,1)).toBeUndefined();
    const list = [0x2fe,0x2d4,0x2d4,0x2d4].map((mt,i) => cell(mt,0x70,i === 3 ? 0 : 4,'mauville'));
    resolveDecks(list,1);
    const f = fieldFloors(1,list);
    for (let j=0; j<=46; j++) expect(floorAt(f,0.5,1+j/16,4)).toBeCloseTo(SPAN_HEIGHT*(1-j/48));
  });

  it('uses the elevated plain tiles beside both short pond ramps and preserves the trail beneath planks', () => {
    const row = [cell(1,0,0),cell(1,0,4),cell(0x2fb,0x7a,4),cell(0x285,0x72,15),
      cell(0x286,0x72,15),cell(0x2fc,0x7b,4),cell(1,0,4),cell(1,0,0)];
    resolveDecks(row,row.length);
    const f = fieldFloors(row.length,row);
    for (let x=1; x<row.length; x++) {
      expect(floorAt(f,x-1e-6,0.5,4)).toBeCloseTo(floorAt(f,x,0.5,4)!,5);
    }
    expect(floorAt(f,1.5,0.5,4)).toBeCloseTo(SPAN_HEIGHT/4);
    expect(floorAt(f,6.5,0.5,4)).toBeCloseTo(SPAN_HEIGHT/4);
    const land = [cell(0x213,0,15),cell(0x21b,0,15)];
    resolveDecks(land,1);
    expect(floorAt(fieldFloors(1,land),0.5,0.5,3)).toBe(0);
  });
});
