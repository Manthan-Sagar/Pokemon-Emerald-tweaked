import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('door redraw waits for all three tile buffers during Continue', () => {
  const wasm = new WebAssembly.Module(readFileSync(new URL('../public/pokeemerald.wasm', import.meta.url)));
  const imports = {};
  for (const { module, name } of WebAssembly.Module.imports(wasm)) {
    (imports[module] ??= {})[name] = () => assert.fail(`Unexpected host call ${name}`);
  }
  const e = new WebAssembly.Instance(wasm, imports).exports;
  const bytes = new Uint8Array(e.memory.buffer);
  const words = new Uint32Array(e.memory.buffer);
  const base = e.__heap_base.value;
  words[e.gSaveBlock1Ptr.value / 4] = base; // Fresh memory puts the camera at (0, 0).
  const tiles = new Uint16Array(e.memory.buffer, base + 16, 8);
  tiles.set([1, 2, 3, 4, 5, 6, 7, 8]);
  const layers = [1, 2, 3].map(i => new Uint16Array(e.memory.buffer, base + i * 2048, 1024));
  const lowMemory = bytes.slice(0, 2048);
  // Row 8 reaches byte 1024 through a null layer pointer, inside static data.
  for (let mask = 0; mask <= 7; mask++) {
    layers.forEach((layer, i) => {
      layer.fill(99);
      words[e[`gOverworldTilemapBuffer_Bg${i + 1}`].value / 4] = mask & (1 << i) ? layer.byteOffset : 0;
    });
    e.DrawDoorMetatileAt(0, 8, tiles.byteOffset);
    assert.ok(bytes.subarray(0, 2048).every((v, i) => v === lowMemory[i]), `low memory changed for mask ${mask}`);
    assert.deepEqual(layers.map(layer => layer[512]), mask === 7 ? [0, 5, 1] : [99, 99, 99]);
  }
});
