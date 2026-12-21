import fs from 'node:fs';
import path from 'node:path';

const refRoot = process.argv[2] || path.join(process.env.TEMP || '/tmp', 'emerald_3d_refs_terra', 'pokemon-emerald-3d-voxel-mod');
const autoPath = path.join(refRoot, 'mod', 'data', 'gen3_emerald_auto.lua');
const shapesPath = path.join(refRoot, 'mod', 'lib', 'Gen3EmeraldShapes.lua');
const interiorsPath = path.join(refRoot, 'mod', 'lib', 'Gen3EmeraldInteriors.lua');

if (!fs.existsSync(autoPath)) {
  throw new Error(`Missing reference file: ${autoPath}`);
}

const autoSrc = fs.readFileSync(autoPath, 'utf8');
const shapesSrc = fs.existsSync(shapesPath) ? fs.readFileSync(shapesPath, 'utf8') : '';
const interiorsSrc = fs.existsSync(interiorsPath) ? fs.readFileSync(interiorsPath, 'utf8') : '';

function parseHexList(body) {
  const out = [];
  const re = /0x([0-9a-fA-F]+)/g;
  let m;
  while ((m = re.exec(body)) !== null) out.push(parseInt(m[1], 16));
  return [...new Set(out)].sort((a, b) => a - b);
}

function parseSectionBlock(src, sectionName) {
  const idx = src.indexOf(`${sectionName}={`);
  if (idx < 0) return '';
  let depth = 0;
  let start = src.indexOf('{', idx);
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start + 1, i);
    }
  }
  return '';
}

function parseNamedTables(block) {
  const map = {};
  const re = /\['([a-z0-9_]+)'\]=\{/g;
  let m;
  while ((m = re.exec(block)) !== null) {
    const name = m[1];
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < block.length && depth > 0) {
      if (block[i] === '{') depth++;
      else if (block[i] === '}') depth--;
      i++;
    }
    map[name] = block.slice(start, i - 1);
  }
  return map;
}

function extractFieldList(body, field) {
  const re = new RegExp(`\\b${field}=\\{([^}]*)\\}`);
  const m = body.match(re);
  return m ? parseHexList(m[1]) : [];
}

function extractFloor(body) {
  const m = body.match(/\bfloor=0x([0-9a-fA-F]+)/);
  return m ? parseInt(m[1], 16) : -1;
}

function extractProps(body) {
  const props = [];
  const pIdx = body.indexOf('props={');
  if (pIdx < 0) return props;
  let depth = 0;
  const start = body.indexOf('{', pIdx);
  let end = start;
  for (let i = start; i < body.length; i++) {
    if (body[i] === '{') depth++;
    else if (body[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const inner = body.slice(start + 1, end);
  const entryRe = /\{(0x[0-9a-fA-F]+),'([^']+)',(\d+)(?:,'([^']+)')?\}/g;
  let em;
  while ((em = entryRe.exec(inner)) !== null) {
    props.push([parseInt(em[1], 16), em[2], Number(em[3])]);
  }
  return props;
}

// Parse outdoor auto entries
const outdoor = {};
const outdoorBlocks = parseNamedTables(parseSectionBlock(autoSrc, 'outdoor'));
for (const [name, body] of Object.entries(outdoorBlocks)) {
  outdoor[name] = {
    floor: extractFloor(body),
    roof: extractFieldList(body, 'roof'),
    wall: extractFieldList(body, 'wall'),
    cliff: extractFieldList(body, 'cliff'),
    rock: extractFieldList(body, 'rock'),
    shrub: extractFieldList(body, 'shrub'),
    caveWall: extractFieldList(body, 'caveWall'),
    flowers: [],
    hedge: [],
    fence: [],
    treeTop: [],
    treeRootLeft: [],
    treeRootRight: [],
    treeOverhang: [],
  };
}

// Merge curated overrides from Gen3EmeraldShapes.lua (general + key secondaries)
function addUnique(arr, items) {
  const s = new Set(arr);
  for (const x of items) s.add(x);
  return [...s].sort((a, b) => a - b);
}

const genBody = parseSectionBlock(autoSrc, 'general');
const general = {
  floor: 0x001,
  roof: addUnique(extractFieldList(genBody, 'roof'), [
    0x008, 0x009, 0x00a, 0x010, 0x011, 0x012,
    0x028, 0x029, 0x02a, 0x02b, 0x030, 0x031, 0x032, 0x033,
    0x048, 0x049, 0x04a, 0x04b, 0x050, 0x051, 0x052, 0x053,
    0x130, 0x1aa, 0x1ab, 0x1ac, 0x1b2, 0x1b3, 0x1b4,
  ]),
  wall: addUnique(extractFieldList(genBody, 'wall'), [
    0x018, 0x019, 0x01a, 0x020, 0x021, 0x022, 0x00b, 0x00c, 0x013, 0x014,
    0x038, 0x039, 0x03a, 0x03b, 0x040, 0x041, 0x042, 0x043,
    0x058, 0x059, 0x05a, 0x05b, 0x060, 0x061, 0x062, 0x063,
    0x1c0, 0x1c1, 0x1c2, 0x1c3, 0x1c4, 0x1c5, 0x1c8, 0x1c9, 0x1ca, 0x1cb, 0x1cc, 0x1cd,
    0x1b8, 0x1b9, 0x1ba, 0x1bb, 0x1bc,
  ]),
  cliff: addUnique(extractFieldList(genBody, 'cliff'), [
    0x068, 0x069, 0x06a, 0x06b, 0x06c, 0x06d,
    0x070, 0x071, 0x072, 0x073, 0x074, 0x075, 0x076, 0x077, 0x078, 0x079, 0x07a, 0x07b, 0x07c, 0x07d,
    0x080, 0x081, 0x082, 0x083, 0x084, 0x088, 0x089, 0x08a, 0x08b, 0x08c,
    0x090, 0x091, 0x092, 0x093, 0x094, 0x09b, 0x09c, 0x09d, 0x09e,
    0x0a0, 0x0a2, 0x0a3, 0x0a4, 0x0a8, 0x0a9, 0x0aa, 0x0ab, 0x0ac,
    0x0b4, 0x0b5, 0x0b6, 0x0b7, 0x0bd, 0x0be,
    0x0e0, 0x0e1, 0x0e2, 0x0e4, 0x0e7, 0x0ee, 0x0ef,
    0x15c,
    0x177, 0x17a, 0x17b, 0x17c, 0x17f,
    0x183, 0x187,
    0x1ee, 0x1ef, 0x1f0, 0x1f1,
  ]),
  rock: [0x0c5, 0x0cd, 0x0e0, 0x0e1, 0x0e2, 0x164, 0x165, 0x16c, 0x16d, 0x175, 0x176, 0x17d, 0x17e, 0x182, 0x184, 0x18c, 0x194],
  shrub: [0x193],
  caveWall: [],
  flowers: [0x004],
  hedge: [],
  fence: [0x132, 0x138, 0x139, 0x13a, 0x140, 0x142, 0x148, 0x149, 0x14a, 0x03e, 0x03f, 0x045, 0x047],
  treeTop: [0x1d4, 0x1d5, 0x1d6, 0x1d7, 0x00e, 0x00f],
  treeRootLeft: [0x1dc, 0x1e4, 0x1e6, 0x016],
  treeRootRight: [0x1dd, 0x1e5, 0x1e7, 0x017],
  treeOverhang: [0x1ce, 0x1cf, 0x1c6, 0x1c7],
  sign: [0x003, 0x01b, 0x131],
  narrowTree: [0x00e, 0x00f, 0x016, 0x017],
  surface: [
    0x001, 0x11c,
    0x100, 0x101, 0x102, 0x108, 0x109, 0x10a, 0x110, 0x111, 0x112,
    0x1d0, 0x1d1, 0x1d2, 0x1d8, 0x1d9, 0x1da, 0x1e0, 0x1e1, 0x1e2,
  ],
};

// Apply curated secondary overrides from Gen3EmeraldShapes.lua
if (outdoor.petalburg) {
  outdoor.petalburg.roof = addUnique(outdoor.petalburg.roof, [0x208, 0x20a, 0x218, 0x219, 0x21a, 0x282, 0x283]);
  outdoor.petalburg.treeRootLeft = [0x285];
  outdoor.petalburg.shrub = addUnique(outdoor.petalburg.shrub, [0x202, 0x28a, 0x28b]);
  outdoor.petalburg.hedge = [0x23c, 0x23d, 0x23e, 0x244, 0x245, 0x246, 0x24c, 0x24d, 0x254, 0x255, 0x256, 0x264, 0x265, 0x266];
}
if (outdoor.sootopolis) {
  outdoor.sootopolis.cliff = addUnique(outdoor.sootopolis.cliff, [0x254, 0x255, 0x25c, 0x25d, 0x25e, 0x25f]);
  outdoor.sootopolis.roof = addUnique(outdoor.sootopolis.roof, [0x201, 0x202, 0x209, 0x20a, 0x20b, 0x218]);
}
if (outdoor.mauville) {
  outdoor.mauville.flowers = [
    0x205, 0x207, 0x208, 0x209, 0x20a, 0x20b, 0x20c, 0x20d, 0x20e, 0x20f, 0x210, 0x211, 0x212, 0x213, 0x214, 0x215, 0x216, 0x217,
  ];
  outdoor.mauville.fence = [0x04e, 0x04d, 0x03e, 0x03f, 0x045, 0x047, 0x291, 0x292, 0x288, 0x28a, 0x273, 0x282, 0x2b2, 0x290, 0x2b1, 0x2b9, 0x280, 0x2ba];
}
if (outdoor.ever_grande) {
  outdoor.ever_grande.flowers = [0x290, 0x291, 0x292, 0x293, 0x294, 0x295, 0x296, 0x297];
}
if (outdoor.dewford) {
  outdoor.dewford.flowers = [0x2c8];
  outdoor.dewford.treeTop = [0x243];
  outdoor.dewford.treeRootLeft = [0x23a];
}
if (outdoor.lavaridge) {
  outdoor.lavaridge.flowers = [0x21e, 0x21f];
  outdoor.lavaridge.cliff = addUnique(outdoor.lavaridge.cliff, [0x2eb]);
  outdoor.lavaridge.fence = [0x296, 0x293, 0x287, 0x285, 0x294, 0x28e, 0x28f];
}
if (outdoor.fallarbor) {
  outdoor.fallarbor.wall = addUnique(outdoor.fallarbor.wall, [0x2ff]);
  outdoor.fallarbor.cliff = addUnique(outdoor.fallarbor.cliff, [0x223]);
}
if (outdoor.pacifidlog) {
  outdoor.pacifidlog.roof = addUnique(outdoor.pacifidlog.roof, [0x209, 0x20a, 0x20b, 0x211, 0x212, 0x213]);
  outdoor.pacifidlog.caveWall = addUnique(outdoor.pacifidlog.caveWall, [
    0x275, 0x277, 0x278, 0x27a, 0x27d, 0x27f, 0x280, 0x281, 0x282, 0x285, 0x286, 0x287, 0x288, 0x289, 0x28a, 0x28d, 0x28e, 0x28f, 0x290, 0x292, 0x297, 0x29c, 0x2c3, 0x2c5,
  ]);
}
if (outdoor.lilycove) {
  outdoor.lilycove.fence = [0x250, 0x251, 0x252, 0x258, 0x25a, 0x341, 0x03e, 0x045, 0x047];
}
if (outdoor.rustboro) {
  outdoor.rustboro.fence = [
    0x2fc, 0x2a7, 0x2be, 0x2bf, 0x31a, 0x2b7, 0x2de, 0x2df, 0x2ec, 0x318, 0x319, 0x315, 0x320, 0x31d,
    0x2c6, 0x2c7, 0x2d5, 0x321, 0x33f, 0x2d7, 0x31b, 0x32d, 0x2e9, 0x2e7, 0x2e6, 0x32c, 0x352, 0x2dc, 0x2cd, 0x337, 0x33e,
  ];
}

// Parse interiors from gen3_emerald_auto.lua
const interiors = {};
const interiorBlocks = parseNamedTables(parseSectionBlock(autoSrc, 'interiors'));
for (const [name, body] of Object.entries(interiorBlocks)) {
  interiors[name] = {
    floor: extractFloor(body),
    walls: extractFieldList(body, 'walls'),
    props: extractProps(body).map(([id, kind, px]) => [id, kind === 'bin' ? 0.62 : Math.min(1.4, px / 16)]),
  };
}

// Hand-tuned interior overrides from Gen3EmeraldInteriors.lua (MIT)
const handInteriors = {
  brendans_mays_house: {
    floor: 0x201,
    walls: [0x208, 0x209, 0x20a, 0x20b, 0x20c, 0x20d, 0x20e, 0x210, 0x211, 0x212, 0x213, 0x214, 0x215, 0x218, 0x219, 0x21a, 0x21b, 0x21c, 0x21d, 0x220, 0x221, 0x222, 0x223, 0x224, 0x225, 0x228, 0x229, 0x22a, 0x22b, 0x22c, 0x22d, 0x230, 0x231, 0x232, 0x233, 0x234, 0x235, 0x275, 0x276, 0x277],
    dropProps: [0x275, 0x276, 0x277],
    props: [
      [0x002, 1.05],
      [0x240, 0.50], [0x241, 0.50],
      [0x242, 0.65],
    ],
  },
  lab: {
    floor: 0x202,
    walls: [0x208, 0x209, 0x20a, 0x20b, 0x20c, 0x20d, 0x20e, 0x210, 0x211, 0x212, 0x213, 0x218, 0x219, 0x21a, 0x21b, 0x23c, 0x25f, 0x267],
    props: [
      ...([0x220, 0x221, 0x228, 0x224, 0x225, 0x22c, 0x22d, 0x234, 0x235, 0x236, 0x237, 0x23d, 0x23e].map((id) => [id, 1.35])),
      ...([0x214, 0x215, 0x216, 0x21c, 0x21d, 0x21e].map((id) => [id, 1.35])),
      ...([0x230, 0x238, 0x240, 0x248, 0x231, 0x242, 0x243, 0x24b, 0x23a, 0x23b, 0x22e, 0x232, 0x29a, 0x292].map((id) => [id, 0.85])),
      ...([0x226, 0x239, 0x241, 0x249, 0x247, 0x23f].map((id) => [id, 0.52])),
      ...([0x244, 0x24f, 0x24e].map((id) => [id, 1.15])),
    ],
  },
  pokemon_center: {
    floor: 0x202,
    walls: [0x004, 0x208, 0x209, 0x20b, 0x20c, 0x20d, 0x20e, 0x20f, 0x210, 0x211, 0x213, 0x215, 0x216, 0x217, 0x222, 0x223, 0x23f, 0x247, 0x248, 0x249, 0x24a, 0x24b, 0x24f, 0x252, 0x253, 0x25c, 0x269, 0x26a, 0x271, 0x272, 0x2a6],
    props: [
      ...([0x250, 0x22a, 0x22b, 0x25b, 0x251, 0x258, 0x221, 0x205, 0x259].map((id) => [id, 0.82])),
      ...([0x225, 0x23c].map((id) => [id, 0.72])),
    ],
  },
  shop: {
    floor: 0x201,
    walls: [0x210, 0x212, 0x213, 0x215, 0x218, 0x21b, 0x21d, 0x222, 0x223, 0x224, 0x228, 0x229, 0x22a, 0x244],
    props: [
      ...([0x232, 0x23a, 0x241, 0x242, 0x320, 0x22b, 0x22c, 0x233, 0x234, 0x23b, 0x23c, 0x22d].map((id) => [id, 1.15])),
      ...([0x230, 0x231, 0x221].map((id) => [id, 0.65])),
    ],
  },
  pokemon_day_care: {
    floor: 0x201,
    walls: [0x004, 0x208, 0x209, 0x20a, 0x20c, 0x20d, 0x20f, 0x210, 0x211, 0x213, 0x215, 0x217, 0x21c, 0x220, 0x221, 0x223, 0x224, 0x22e, 0x235, 0x236, 0x237, 0x23d, 0x23f],
    props: [
      [0x240, 0.62], [0x241, 0.62], [0x21b, 0.75],
      ...([0x225, 0x229, 0x22a, 0x231, 0x232, 0x234, 0x243].map((id) => [id, 1.1])),
    ],
  },
};

for (const [k, v] of Object.entries(handInteriors)) {
  if (!interiors[k]) {
    interiors[k] = v;
  } else {
    interiors[k].floor = v.floor;
    interiors[k].walls = addUnique(interiors[k].walls, v.walls);
    const propMap = new Map(interiors[k].props);
    if (v.dropProps) {
      for (const id of v.dropProps) propMap.delete(id);
    }
    for (const [id, h] of v.props) propMap.set(id, h);
    interiors[k].props = [...propMap.entries()].sort((a, b) => a[0] - b[0]);
  }
}

function fmtHexArr(arr) {
  return '[' + arr.map((n) => '0x' + n.toString(16)).join(',') + ']';
}

const lines = [
  '// Generated from MIT-licensed DJMAccie/pokemon-emerald-3d-voxel-mod',
  '// (mod/data/gen3_emerald_auto.lua, mod/lib/Gen3EmeraldShapes.lua, mod/lib/Gen3EmeraldInteriors.lua).',
  '// Run `node scripts/gen_emerald_tileset_rules.mjs` to regenerate.',
  '',
  'export interface OutdoorTilesetRule {',
  '  readonly floor: number;',
  '  readonly roof: Set<number>;',
  '  readonly wall: Set<number>;',
  '  readonly cliff: Set<number>;',
  '  readonly rock: Set<number>;',
  '  readonly shrub: Set<number>;',
  '  readonly caveWall: Set<number>;',
  '  readonly flowers: Set<number>;',
  '  readonly hedge: Set<number>;',
  '  readonly fence: Set<number>;',
  '  readonly treeTop: Set<number>;',
  '  readonly treeRootLeft: Set<number>;',
  '  readonly treeRootRight: Set<number>;',
  '  readonly treeOverhang: Set<number>;',
  '}',
  '',
  'export interface InteriorTilesetRule {',
  '  readonly floor: number;',
  '  readonly walls: Set<number>;',
  '  readonly props: Map<number, number>;',
  '}',
  '',
  'const S = (ids: readonly number[]): Set<number> => new Set(ids);',
  'const P = (entries: readonly (readonly [number, number])[]): Map<number, number> => new Map(entries);',
  '',
  'export const GENERAL_TREE_ART = [',
  '  [0x1ce, 0x1cf],',
  '  [0x1d4, 0x1d5],',
  '  [0x1dc, 0x1dd],',
  '] as const;',
  '',
  `export const GENERAL_SIGNS = S(${fmtHexArr(general.sign)});`,
  `export const GENERAL_SURFACE = S(${fmtHexArr(general.surface)});`,
  `export const GENERAL_NARROW_TREES = S(${fmtHexArr(general.narrowTree)});`,
  '',
  'export const GENERAL_OUTDOOR_RULE: OutdoorTilesetRule = {',
  `  floor: 0x${general.floor.toString(16)},`,
  `  roof: S(${fmtHexArr(general.roof)}),`,
  `  wall: S(${fmtHexArr(general.wall)}),`,
  `  cliff: S(${fmtHexArr(general.cliff)}),`,
  `  rock: S(${fmtHexArr(general.rock)}),`,
  `  shrub: S(${fmtHexArr(general.shrub)}),`,
  `  caveWall: S(${fmtHexArr(general.caveWall)}),`,
  `  flowers: S(${fmtHexArr(general.flowers)}),`,
  `  hedge: S(${fmtHexArr(general.hedge)}),`,
  `  fence: S(${fmtHexArr(general.fence)}),`,
  `  treeTop: S(${fmtHexArr(general.treeTop)}),`,
  `  treeRootLeft: S(${fmtHexArr(general.treeRootLeft)}),`,
  `  treeRootRight: S(${fmtHexArr(general.treeRootRight)}),`,
  `  treeOverhang: S(${fmtHexArr(general.treeOverhang)}),`,
  '};',
  '',
  'export const OUTDOOR_TILESET_RULES: Readonly<Record<string, OutdoorTilesetRule>> = {',
];

for (const [name, r] of Object.entries(outdoor).sort(([a], [b]) => a.localeCompare(b))) {
  lines.push(`  ${name}: {`);
  lines.push(`    floor: ${r.floor >= 0 ? '0x' + r.floor.toString(16) : '-1'},`);
  for (const k of ['roof', 'wall', 'cliff', 'rock', 'shrub', 'caveWall', 'flowers', 'hedge', 'fence', 'treeTop', 'treeRootLeft', 'treeRootRight', 'treeOverhang']) {
    lines.push(`    ${k}: S(${fmtHexArr(r[k])}),`);
  }
  lines.push('  },');
}
lines.push('};', '', 'export const INTERIOR_TILESET_RULES: Readonly<Record<string, InteriorTilesetRule>> = {');

for (const [name, r] of Object.entries(interiors).sort(([a], [b]) => a.localeCompare(b))) {
  lines.push(`  ${name}: {`);
  lines.push(`    floor: ${r.floor >= 0 ? '0x' + r.floor.toString(16) : '-1'},`);
  lines.push(`    walls: S(${fmtHexArr(r.walls)}),`);
  lines.push(`    props: P([${r.props.map(([id, h]) => `[0x${id.toString(16)},${Number(h.toFixed(2))}]`).join(',')}]),`);
  lines.push('  },');
}
lines.push('};', '');

// Also check gTileset_X -> key conversion helper
lines.push(
  'export function tilesetExportToKey(exportName: string): string {',
  "  return exportName.replace(/^gTileset_/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();",
  '}',
  '',
);

const outPath = path.resolve('src/wasm/emeraldTilesetRules.ts');
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(`Wrote ${outPath}: ${Object.keys(outdoor).length} outdoor, ${Object.keys(interiors).length} interior tilesets`);
