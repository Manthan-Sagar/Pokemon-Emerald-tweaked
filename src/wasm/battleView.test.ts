import { describe, expect, it } from 'vitest';
import { createMemoryViews } from './gbaBios';
import type { EmeraldWasmExports } from './types';
import { readDuel } from './battleView';

function fixture() {
  const v = createMemoryViews(new ArrayBuffer(4096));
  const ptr = (address: number) => new WebAssembly.Global({value:'i32'},address);
  const e: Partial<EmeraldWasmExports> = {
    gMain: ptr(16), gBattleTypeFlags: ptr(1200), gBattleControllerExecFlags: ptr(1204),
    gBattleBufferA: ptr(1210), gBattleMons: ptr(2000),
  };
  v.u8[16+0x439] = 2;
  v.u8[1204] = 1;
  v.u8[1210] = 18;
  v.u8[2000+0x21] = 11;
  v.u8[2000+0x58+0x21] = 0;
  v.u8[2000+0x28] = v.u8[2000+0x58+0x28] = 12;
  return {e,v};
}

describe('live duel view', () => {
  it.each([18,20])('reads command %i without changing simulation state', command => {
    const {e,v} = fixture();
    v.u8[1210] = command;
    const before = v.u8.slice();
    expect(readDuel(e,v)).toEqual({ally:11,rival:0,command});
    expect(v.u8).toEqual(before);
  });
  it.each([[16+0x439,0],[1200,1],[1200,2],[1200,128],[1201,2],[1204,2],
    [1210,22],[1210,19],[2000+0x28,0],[2000+0x58+0x28,0]])(
    'leaves unsupported state at %i=%i in the native view', (address,value) => {
      const {e,v} = fixture();
      v.u8[address] = value;
      expect(readDuel(e,v)).toBeNull();
    });
  it('requires the battle exports', () => {
    const {e,v} = fixture();
    delete e.gBattleMons;
    expect(readDuel(e,v)).toBeNull();
  });
});
