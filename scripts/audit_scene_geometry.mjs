// Structural check only. Exercise the production mesh builder with local
// collision/behavior data and synthetic colors. No game frames or map exports.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ATLAS_SIZE } from '../src/wasm/voxelAtlas.ts';
import { buildVoxelScene, STYLED_FLOATS, VERTEX_FLOATS } from '../src/wasm/voxelSceneBuilder.ts';
import { INTERIOR_TILESET_RULES, OUTDOOR_TILESET_RULES, tilesetExportToKey } from '../src/wasm/emeraldTilesetRules.ts';

const read = (...parts) => fs.readFileSync(path.join('pokeemerald', ...parts));
const { layouts } = JSON.parse(read('data/layouts/layouts.json'));
const types = new Map([...read('include/constants/map_types.h').toString()
  .matchAll(/^#define\s+(MAP_TYPE_\w+)\s+(\d+)/gm)].map(([, name, id]) => [name, Number(id)]));
const uses = new Map();
let mapCount = 0;
for (const entry of fs.readdirSync('pokeemerald/data/maps', { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const map = JSON.parse(read('data/maps', entry.name, 'map.json'));
  assert(types.has(map.map_type), entry.name);
  if (!uses.has(map.layout)) uses.set(map.layout, new Set());
  uses.get(map.layout).add(types.get(map.map_type));
  mapCount++;
}
const pixels = () => new Uint32Array(ATLAS_SIZE ** 2);
const atlas = {
  composite: pixels().fill(0xff889977), base: pixels().fill(0xff889977),
  over: pixels(), cutout: pixels(), bgPalette: new Uint32Array(256), objPalette: new Uint32Array(256),
  signature: 1,
};

function attributes(group, key) {
  if (key === '0') return new Uint8Array();
  const folder = key.startsWith('secret_base_') ? 'secret_base' : key;
  return read('data/tilesets', group, folder, 'metatile_attributes.bin');
}

function checkBuffer(buffer, count, stride, label) {
  assert.equal(buffer.length, count * stride, label);
  assert.equal(count % 3, 0, label);
  for (let i = 0; i < buffer.length; i++) {
    if (!Number.isFinite(buffer[i])) throw new Error(label + ' non-finite value at ' + i);
  }
}

function checkLayout(layout) {
  const { width, height, id } = layout;
  const primaryKey = tilesetExportToKey(layout.primary_tileset);
  const secondaryKey = tilesetExportToKey(layout.secondary_tileset);
  const outdoorRule = OUTDOOR_TILESET_RULES[secondaryKey] ?? null;
  const interiorRule = INTERIOR_TILESET_RULES[secondaryKey] ?? null;
  const blocks = read(layout.blockdata_filepath);
  const usedBytes = width * height * 2;
  // Some odd-sized grids have one zero halfword of alignment padding.
  assert(blocks.length === usedBytes || (usedBytes % 4 === 2 && blocks.length === usedBytes + 2 &&
    blocks.readUInt16LE(usedBytes) === 0), id);
  const mapData = blocks.subarray(0, usedBytes);
  const primary = attributes('primary', primaryKey), secondary = attributes('secondary', secondaryKey);
  const primaryAttrs = 4, secondaryAttrs = primaryAttrs + 1024;
  const mapPtr = secondaryAttrs + 1024;
  assert(primary.length <= 1024 && secondary.length <= 1024, id);
  const memory = new ArrayBuffer(mapPtr + mapData.length);
  const views = { u8: new Uint8Array(memory), u16: new Uint16Array(memory), u32: new Uint32Array(memory, 0, memory.byteLength >>> 2) };
  views.u8.set(primary, primaryAttrs);
  views.u8.set(secondary, secondaryAttrs);
  views.u8.set(mapData, mapPtr);
  const tileset = { primaryKey, secondaryKey, primaryAttrs, secondaryAttrs, outdoorRule, interiorRule };
  // Alternate and unused layouts do not always have a map header.
  const fallback = secondaryKey === 'cave' ? 4 : primaryKey === 'general' ? 3 : 8;
  for (const type of uses.get(id) ?? [fallback]) {
    for (const hybrid of [false, true]) {
      const scene = buildVoxelScene(views, mapPtr, width, height, type, tileset, atlas, null, null, null, hybrid);
      assert.equal(scene.minimap.length, width * height, id);
      for (const key of ['solid', 'cutout', 'water', 'shadows']) {
        checkBuffer(scene[key], scene[key + 'Count'], VERTEX_FLOATS, id + ' ' + key);
      }
      if (hybrid) {
        for (const [key, data] of Object.entries(scene.stylized.buffers)) {
          checkBuffer(data, scene.stylized.counts[key], STYLED_FLOATS, id + ' ' + key);
        }
      }
      for (const p of scene.propPlacements) {
        assert([p.x, p.y, p.z, p.yaw, p.scale, p.height].every(Number.isFinite) && p.scale > 0, id + ' ' + p.role);
      }
      builds++;
    }
  }
}

let builds = 0;
const failures = [];
for (const layout of layouts) {
  try { checkLayout(layout); }
  catch (err) { failures.push({ layout: layout.id, message: err.message }); }
}
for (const id of uses.keys()) assert(layouts.some(layout => layout.id === id), id);
console.log(JSON.stringify({ mapCount, layouts: layouts.length, referenced: uses.size, builds, failures }, null, 2));
if (failures.length) process.exitCode = 1;
