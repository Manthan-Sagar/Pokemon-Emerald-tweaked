import { describe, expect, it } from 'vitest';
import { identifyBuildings } from './fieldBuildings';

const W = 8;
function block() {
  const cells=Array.from({length:W*5},(_,i)=>({
    kind:'rock', mt:0x328, col:i>=W*3 ? 0 : 1, isDoor:false, isWater:false, isSolid:true, surfaceY:0,
  }));
  const door=(i:number,mt:number,lintel:number)=>{
    Object.assign(cells[i],{mt,col:0,isDoor:true,kind:'door'});
    cells[i-W].mt=lintel;
  };
  return {cells,door,seam:new Uint8Array(cells.length)};
}

describe('outdoor building lots',()=>{
  it('splits attached houses by their own thresholds and keeps walkable cut-outs',()=>{
    const {cells,door,seam}=block();
    door(17,0x21,0x19);
    door(21,0x21,0x19);
    cells[25].surfaceY=0.88;
    cells[20].col=0;
    cells[6].kind='sign';
    const lots=identifyBuildings(cells,W,seam,'lavaridge');
    expect(lots.get(19)).toBe(lots.get(17));
    expect(lots.get(4)).toBe(lots.get(21));
    expect(lots.get(19)).not.toBe(lots.get(21));
    expect(cells[19].surfaceY).toBe(0.88);
    expect(cells[4].surfaceY).toBe(0);
    expect(lots.has(20)).toBe(false);
    expect(lots.has(6)).toBe(false);
  });
  it('leaves an unconfirmed doorway and adjacent foreign tiles untouched',()=>{
    const {cells,door,seam}=block();
    door(18,0x32a,0x321);
    expect(identifyBuildings(cells,W,seam,'slateport').size).toBe(0);
    cells[10].mt=0x322;
    expect(identifyBuildings(cells,W,seam,'mossdeep').size).toBe(0);
    seam[10]=1;
    expect(identifyBuildings(cells,W,seam,'slateport').size).toBe(0);
    seam[10]=0;
    seam[0]=1;
    cells[2].isWater=true;
    const lots=identifyBuildings(cells,W,seam,'slateport');
    expect(lots.get(18)?.style).toBe('gallery');
    expect(cells[0].kind).toBe('rock');
    expect(cells[2].kind).toBe('rock');
    expect(cells[1].kind).toBe('roof');
    expect(cells[11].kind).toBe('wall');
  });
});
