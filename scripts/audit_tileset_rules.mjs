import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const headersPath = path.join(root, 'pokeemerald', 'src', 'data', 'tilesets', 'headers.h');
const rulesPath = path.join(root, 'src', 'wasm', 'emeraldTilesetRules.ts');
const layoutsPath = path.join(root, 'pokeemerald', 'data', 'layouts', 'layouts.json');

function tilesetExportToKey(exportName) {
  return exportName
    .replace(/^gTileset_/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase();
}

function parseHeaders(src) {
  const tilesets = [];
  const re = /const struct Tileset (gTileset_\w+)\s*=\s*\{([\s\S]*?)\};/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const symbol = m[1];
    const body = m[2];
    const isSecondary = /\.isSecondary\s*=\s*TRUE/.test(body);
    tilesets.push({
      symbol,
      key: tilesetExportToKey(symbol),
      isSecondary,
    });
  }
  return tilesets;
}

function extractConstBlock(src, marker) {
  const idx = src.indexOf(marker);
  if (idx < 0) throw new Error(`Could not find marker: ${marker}`);
  const eqIdx = src.indexOf('= {', idx);
  if (eqIdx < 0) throw new Error(`Could not find '= {' after ${marker}`);
  const start = eqIdx + 2;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        return src.slice(start + 1, i);
      }
    }
  }
  throw new Error(`Unclosed block for ${marker}`);
}

function parseRuleKeysAndStats(block, kind) {
  const entries = new Map();
  const keyRe = /^\s{2}([a-z0-9_]+):\s*\{/gm;
  let m;
  while ((m = keyRe.exec(block)) !== null) {
    const key = m[1];
    let depth = 1;
    let i = m.index + m[0].length;
    const bodyStart = i;
    while (i < block.length && depth > 0) {
      if (block[i] === '{') depth++;
      else if (block[i] === '}') depth--;
      i++;
    }
    const body = block.slice(bodyStart, i - 1);
    const floorMatch = body.match(/floor:\s*(-?(?:0x[0-9a-fA-F]+|\d+))/);
    const floor = floorMatch ? Number(floorMatch[1]) : -1;

    if (kind === 'outdoor') {
      const fields = [
        'roof', 'wall', 'cliff', 'rock', 'shrub', 'caveWall',
        'flowers', 'hedge', 'fence', 'treeTop', 'treeRootLeft', 'treeRootRight', 'treeOverhang',
      ];
      const counts = {};
      let total = 0;
      for (const f of fields) {
        const fm = body.match(new RegExp(`${f}:\\s*S\\(\\[([^\\]]*)\\]\\)`));
        const n = fm && fm[1].trim() ? fm[1].split(',').length : 0;
        counts[f] = n;
        total += n;
      }
      entries.set(key, { floor, counts, total });
    } else {
      const wm = body.match(/walls:\s*S\(\[([^\]]*)\]\)/);
      const pm = body.match(/props:\s*P\(\[(.*)\]\)/);
      const walls = wm && wm[1].trim() ? wm[1].split(',').length : 0;
      const props = pm && pm[1].trim() ? (pm[1].match(/\[0x[0-9a-fA-F]+,/g) || []).length : 0;
      entries.set(key, { floor, counts: { walls, props }, total: walls + props });
    }
  }
  return entries;
}

const headersSrc = fs.readFileSync(headersPath, 'utf8');
const rulesSrc = fs.readFileSync(rulesPath, 'utf8');
const layoutsJson = JSON.parse(fs.readFileSync(layoutsPath, 'utf8'));

const allTilesets = parseHeaders(headersSrc);
const primaryTilesets = allTilesets.filter((t) => !t.isSecondary);
const secondaryTilesets = allTilesets.filter((t) => t.isSecondary);

const outdoorRules = parseRuleKeysAndStats(
  extractConstBlock(rulesSrc, 'export const OUTDOOR_TILESET_RULES'),
  'outdoor',
);
const interiorRules = parseRuleKeysAndStats(
  extractConstBlock(rulesSrc, 'export const INTERIOR_TILESET_RULES'),
  'interior',
);

const secondaryUsage = new Map();
const primaryUsage = new Map();
for (const layout of layoutsJson.layouts || []) {
  if (layout.secondary_tileset) {
    const list = secondaryUsage.get(layout.secondary_tileset) || [];
    list.push(layout.id);
    secondaryUsage.set(layout.secondary_tileset, list);
  }
  if (layout.primary_tileset) {
    const list = primaryUsage.get(layout.primary_tileset) || [];
    list.push(layout.id);
    primaryUsage.set(layout.primary_tileset, list);
  }
}

const coveredOutdoor = [];
const coveredInterior = [];
const coveredBoth = [];
const uncovered = [];

for (const ts of secondaryTilesets) {
  const hasOut = outdoorRules.has(ts.key);
  const hasIn = interiorRules.has(ts.key);
  const layouts = secondaryUsage.get(ts.symbol) || [];
  const item = {
    symbol: ts.symbol,
    key: ts.key,
    usageCount: layouts.length,
    layouts,
    outStats: outdoorRules.get(ts.key) || null,
    inStats: interiorRules.get(ts.key) || null,
  };
  if (hasOut && hasIn) coveredBoth.push(item);
  if (hasOut) coveredOutdoor.push(item);
  if (hasIn) coveredInterior.push(item);
  if (!hasOut && !hasIn) uncovered.push(item);
}

const secondaryKeySet = new Set(secondaryTilesets.map((t) => t.key));
const orphanOutdoorKeys = [...outdoorRules.keys()].filter((k) => !secondaryKeySet.has(k));
const orphanInteriorKeys = [...interiorRules.keys()].filter((k) => !secondaryKeySet.has(k));

const sortByUsageDesc = (a, b) => b.usageCount - a.usageCount || a.symbol.localeCompare(b.symbol);
coveredOutdoor.sort(sortByUsageDesc);
coveredInterior.sort(sortByUsageDesc);
uncovered.sort(sortByUsageDesc);

const totalLayouts = (layoutsJson.layouts || []).length;
const coveredLayoutCount = [...coveredOutdoor, ...coveredInterior].reduce((acc, item) => acc + item.usageCount, 0)
  - coveredBoth.reduce((acc, item) => acc + item.usageCount, 0);

console.log('=== EMERALD TILESET RULES AUDIT ===');
console.log(`Total layouts in layouts.json: ${totalLayouts}`);
console.log(`Primary tilesets in headers.h: ${primaryTilesets.length} (${primaryTilesets.map((t) => t.symbol).join(', ')})`);
console.log(`Secondary tilesets in headers.h: ${secondaryTilesets.length}`);
console.log(`Covered outdoor rules: ${coveredOutdoor.length} (total OUTDOOR_TILESET_RULES keys: ${outdoorRules.size})`);
console.log(`Covered interior rules: ${coveredInterior.length} (total INTERIOR_TILESET_RULES keys: ${interiorRules.size})`);
console.log(`Covered in both: ${coveredBoth.length}`);
console.log(`Uncovered secondary tilesets: ${uncovered.length}`);
console.log(`Layouts using a covered secondary tileset: ${coveredLayoutCount}/${totalLayouts} (${((coveredLayoutCount / totalLayouts) * 100).toFixed(1)}%)`);
if (orphanOutdoorKeys.length || orphanInteriorKeys.length) {
  console.log(`Orphan keys -> outdoor: [${orphanOutdoorKeys.join(', ')}], interior: [${orphanInteriorKeys.join(', ')}]`);
}

console.log('\n--- COVERED OUTDOOR TILESETS (sorted by layout count) ---');
for (const item of coveredOutdoor) {
  const c = item.outStats.counts;
  console.log(
    `${item.symbol} (${item.key}): ${item.usageCount} layouts | floor=0x${item.outStats.floor.toString(16)} | ` +
    `total=${item.outStats.total} (roof=${c.roof}, wall=${c.wall}, cliff=${c.cliff}, rock=${c.rock}, shrub=${c.shrub}, ` +
    `caveWall=${c.caveWall}, flowers=${c.flowers}, hedge=${c.hedge}, fence=${c.fence}, trees=${c.treeTop + c.treeRootLeft + c.treeRootRight + c.treeOverhang})`,
  );
}

console.log('\n--- COVERED INTERIOR TILESETS (sorted by layout count) ---');
for (const item of coveredInterior) {
  const c = item.inStats.counts;
  console.log(
    `${item.symbol} (${item.key}): ${item.usageCount} layouts | floor=0x${item.inStats.floor.toString(16)} | ` +
    `total=${item.inStats.total} (walls=${c.walls}, props=${c.props})`,
  );
}

console.log('\n--- UNCOVERED SECONDARY TILESETS (sorted by layout count) ---');
for (const item of uncovered) {
  const sample = item.layouts.slice(0, 4).join(', ');
  console.log(
    `${item.symbol} (${item.key}): ${item.usageCount} layouts${sample ? ` [${sample}${item.layouts.length > 4 ? ', ...' : ''}]` : ''}`,
  );
}
