import type { EmeraldWasmExports, WasmMemoryViews } from './types';
import { globalAddr } from './voxelAtlas';

export type Duel = { ally: number; rival: number; command: number };

// Restrict the arena to live single-battle decisions. Other controllers own
// their entire frame (party, items, scripted effects, special rules).
export function readDuel(e: Partial<EmeraldWasmExports>, v: WasmMemoryViews): Duel | null {
  const main = globalAddr(e.gMain);
  if (!main || !(v.u8[main + 0x439] & 2)) return null;
  const flags = globalAddr(e.gBattleTypeFlags);
  const exec = globalAddr(e.gBattleControllerExecFlags);
  const buffer = globalAddr(e.gBattleBufferA);
  const mons = globalAddr(e.gBattleMons);
  if (!flags || !exec || !buffer || !mons || !(v.u8[exec] & 1)) return null;
  if (v.u32[flags >>> 2] & (1 | 2 | 0x80 | 0x200)) return null;
  const command = v.u8[buffer];
  if (command !== 18 && command !== 20) return null;
  if (!v.u16[(mons+0x28) >>> 1] || !v.u16[(mons+0x58+0x28) >>> 1]) return null;
  return { ally: v.u8[mons+0x21], rival: v.u8[mons+0x58+0x21], command };
}
