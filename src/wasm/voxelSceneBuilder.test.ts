import { describe, expect, it } from 'vitest';
import { ATLAS_COLS, ATLAS_SIZE, type DecodedAtlas, type TilesetInfo } from './voxelAtlas';
import { GENERAL_OUTDOOR_RULE, GENERAL_TREE_ART } from './emeraldTilesetRules';
import type { WasmMemoryViews } from './types';
import { blendMeadowCorners, buildVoxelScene, STYLED_FLOATS, VERTEX_FLOATS } from './voxelSceneBuilder';
import { CONNECTION_WEST, type SeamTilesetStrip } from './voxelConnections';
import { isSlateportBeachPropTile, isSlateportParasolTile } from './beachProps';
import { fallRise, fieldLiftAt } from './fieldRelief';
import { floorAt, SPAN_HEIGHT } from './fieldDecks';

it('shares meadow edge colors across both triangles without tinting elevated tiles', () => {
  const s = STYLED_FLOATS;
  const buf = new Float32Array(18*s);
  for (const [tile,x,y,color] of [[0,0,0,0.25],[1,1,0,0.75],[2,0,1,1]]) {
    for (const [i,[dx,z]] of [[0,1],[1,1],[1,0],[0,1],[1,0],[0,0]].entries()) {
      buf.set([x+dx,y,z,0,1,0,0,0,color,color,color],(tile*6+i)*s);
    }
  }
  blendMeadowCorners(buf,2,[0,6*s,12*s]);
  for (const i of [1,2,4,6,9,11]) expect(buf[i*s+8]).toBe(0.5);
  expect(buf[8]).toBe(0.25);
  expect(buf[13*s+8]).toBe(1);
});

function rgba(r: number, g: number, b: number, a = 255): number {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

function fillTile(atlas: DecodedAtlas, mt: number, color: number, useOver = false): void {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  const dst = useOver ? atlas.over : atlas.composite;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      dst[row + px] = color;
    }
  }
}

function makeSyntheticAtlas(): DecodedAtlas {
  const size = ATLAS_SIZE * ATLAS_SIZE;
  const atlas: DecodedAtlas = {
    composite: new Uint32Array(size),
    cutout: new Uint32Array(size),
    base: new Uint32Array(size),
    over: new Uint32Array(size),
    bgPalette: new Uint32Array(256),
    objPalette: new Uint32Array(256),
    signature: 1,
  };
  // Floor tile
  fillTile(atlas, GENERAL_OUTDOOR_RULE.floor, rgba(112, 168, 86));
  // Canopy tiles (leafy emerald greens)
  fillTile(atlas, GENERAL_TREE_ART[1][0], rgba(56, 138, 62));
  fillTile(atlas, GENERAL_TREE_ART[1][1], rgba(64, 150, 68));
  fillTile(atlas, GENERAL_TREE_ART[0][0], rgba(74, 162, 74));
  // Trunk bark tiles (warm cedar brown)
  fillTile(atlas, GENERAL_TREE_ART[2][0], rgba(132, 86, 48));
  fillTile(atlas, GENERAL_TREE_ART[2][1], rgba(118, 76, 42));
  return atlas;
}

function makeSyntheticTileset(): TilesetInfo {
  return {
    primaryPtr: 0,
    secondaryPtr: 0,
    primaryMetatiles: 512,
    secondaryMetatiles: 512,
    primaryAttrs: 0,
    secondaryAttrs: 0,
    primaryKey: 'general',
    secondaryKey: 'test',
    outdoorRule: null,
    interiorRule: null,
  };
}

function makeMap(
  w: number,
  h: number,
  entries: Array<{ x: number; z: number; mt: number; col?: number }>,
): { views: WasmMemoryViews; mapPtr: number } {
  const buf = new ArrayBuffer(1024);
  const views: WasmMemoryViews = {
    u8: new Uint8Array(buf),
    u16: new Uint16Array(buf),
    u32: new Uint32Array(buf),
  };
  const mapPtr = 64;
  const baseIdx = mapPtr >>> 1;
  for (let i = 0; i < w * h; i++) {
    views.u16[baseIdx + i] = GENERAL_OUTDOOR_RULE.floor;
  }
  for (const e of entries) {
    const col = e.col ?? 1;
    views.u16[baseIdx + e.z * w + e.x] = (col << 10) | (e.mt & 0x03ff);
  }
  return { views, mapPtr };
}

it('joins the river to one continuous waterfall at the same height the camera follows', () => {
  const { views, mapPtr } = makeMap(3, 5, [0, 1, 2, 3, 4].map(z =>
    ({ x: 1, z, mt: z === 0 || z === 4 ? 12 : 13, col: 0 })));
  const tiles = { ...makeSyntheticTileset(), primaryAttrs: 256 };
  views.u16[128 + 12] = 0x15;
  views.u16[128 + 13] = 0x13;
  const build = () => buildVoxelScene(views, mapPtr, 3, 5, 3, tiles, makeSyntheticAtlas(), null, null, null, true);
  const scene = build();
  expect(scene.relief).toBeDefined();
  let falling = 0;
  for (let i = 0; i < scene.water.length; i += VERTEX_FLOATS) {
    const x = scene.water[i], z = scene.water[i + 2];
    if (scene.water[i + 9] !== -1) continue;
    expect(scene.water[i + 1]).toBeCloseTo(fieldLiftAt(scene.relief, x, z) - 0.09, 5);
    expect(scene.water[i + 1]).toBeCloseTo(fallRise(3) * (4 - z) / 3 - 0.09, 5);
    expect(scene.water[i + 5]).toBeGreaterThan(0);
    falling++;
  }
  expect(falling).toBe(3 * 6);
  views.u16[128 + 13] = 0x15;
  expect(build().relief).toBeUndefined();
});

it('attaches an elevated cabin to its landing without repurposing a different tileset door', () => {
  const { views, mapPtr } = makeMap(5, 6, [
    ...[0x224,0x22c,0x234].flatMap((base, z) => [0,1,2].map(u => ({
      x: 1+u, z, mt: base+u, col: z === 2 && u === 1 ? 0 : 1,
    }))),
    { x: 2, z: 3, mt: 0x23d, col: 0 },
  ]);
  views.u16[128+0x35] = 0x60;
  views.u16[128+0x3d] = 0x0a;
  views.u16[(mapPtr >>> 1)+17] |= 4 << 12;
  const build = (secondaryKey: string) => buildVoxelScene(views,mapPtr,5,6,1,
    { ...makeSyntheticTileset(), secondaryKey, secondaryAttrs: 256 },makeSyntheticAtlas(),null,null,null,true);
  const cabin = build('fortree');
  expect(floorAt(cabin.floors,2.5,2.5,0)).toBeCloseTo(SPAN_HEIGHT);
  expect(floorAt(cabin.floors,2.5,3.5,4)).toBeCloseTo(SPAN_HEIGHT);
  expect([...cabin.minimap.slice(11,14)]).toEqual([4,5,4]);
  expect(cabin.minimap[17]).toBe(0);
  const wall = cabin.stylized!.buffers.wall;
  let top = 0;
  for (let i=1; i<wall.length; i+=STYLED_FLOATS) top = Math.max(top,wall[i]);
  expect(top).toBeGreaterThan(SPAN_HEIGHT+2);
  expect(floorAt(build('test').floors,2.5,2.5,0)).toBe(0);
});

it.each([
  ['brendans_mays_house',0x211,0x60,1], ['brendans_mays_house',0x214,0x60,-1],
  ['generic_building',0x20b,0x60,1], ['generic_building',0x219,0x60,-1],
  ['pokemon_center',0x289,0x6a,1], ['pokemon_center',0x2a1,0x6b,-1],
] as const)('opens the correct flight on a %s landing %i', (secondaryKey, mt, behavior, direction) => {
  const {views,mapPtr} = makeMap(3,3,[{x:1,z:1,mt,col:0}]);
  const tiles = {...makeSyntheticTileset(), secondaryKey, secondaryAttrs:256, primaryAttrs:512};
  views.u16[128 + mt-512] = behavior;
  const build = () => buildVoxelScene(views,mapPtr,3,3,8,tiles,makeSyntheticAtlas(),null,null,null,true);
  const scene = build();
  expect(scene.minimap[4]).toBe(5);
  const treads = new Set<number>();
  const wall = scene.stylized!.buffers.wall;
  for (let i=0; i<wall.length; i+=STYLED_FLOATS) {
    const [x,y,z,,ny] = wall.subarray(i,i+5);
    if (ny < 0.99 || y*direction<0.06 || y*direction>0.8) continue;
    const width = behavior===0x60 ? x : z;
    if (Math.abs(width-1.5-0.397)<0.001) treads.add(Math.round(y*100));
  }
  expect(treads.size).toBeGreaterThanOrEqual(7);
  for (const buf of [wall,scene.stylized!.buffers.interiorFloor]) {
    for (let i=0; i<buf.length; i+=3*STYLED_FLOATS) {
      // A regular quad across the tile would cover the descending steps.
      const verts = [i,i+STYLED_FLOATS,i+2*STYLED_FLOATS];
      if (!verts.every(j => buf[j+4] > 0.99 && buf[j+1]===0)) continue;
      const x = verts.reduce((sum,j)=>sum+buf[j],0)/3, z = verts.reduce((sum,j)=>sum+buf[j+2],0)/3;
      expect(x>1.2 && x<1.8 && z>1.2 && z<1.8).toBe(false);
    }
  }
  views.u16[128 + mt-512] = 0;
  expect(build().minimap[4]).toBe(0);
});

it('recesses the wall clock one cell without changing its interaction or opening a through path', () => {
  const tiles = {...makeSyntheticTileset(),secondaryKey:'brendans_mays_house'};
  for (const backing of [false,true]) {
    const {views,mapPtr} = makeMap(3,3,[{x:1,z:1,mt:0x28f},{x:1,z:0,mt:0x287,col:backing?1:0}]);
    const scene = buildVoxelScene(views,mapPtr,3,3,8,tiles,makeSyntheticAtlas(),null,null,null,true);
    const buf = scene.stylized!.buffers.wall;
    const points = [];
    for (let i=0;i<buf.length;i+=STYLED_FLOATS) {
      if (buf[i+8]>1 && buf[i+9]>1 && buf[i+10]>0.95) points.push(buf[i+2]);
    }
    expect(points.length).toBeGreaterThan(10);
    expect(Math.max(...points)).toBeCloseTo((backing?1:2)+0.105);
    expect(scene.minimap[4]).toBe(1);
    expect(scene.minimap[7]).toBe(0);
  }
});

it('keeps lobby furniture within solid tiles and below the ceiling', () => {
  const {views,mapPtr} = makeMap(5,4,[
    {x:1,z:1,mt:0x23d},{x:2,z:1,mt:0x23e},
    {x:1,z:2,mt:0x245},{x:2,z:2,mt:0x246},
    {x:3,z:1,mt:0x266},{x:3,z:2,mt:0x266,col:0},
  ]);
  const tileset = {...makeSyntheticTileset(),secondaryKey:'pokemon_center'};
  const scene = buildVoxelScene(views,mapPtr,5,4,8,tileset,makeSyntheticAtlas(),null,null,null,true);
  const buffer = scene.stylized!.buffers.interiorFloor;
  const tops = new Map<number,number>();
  for (let i=0;i<buffer.length;i+=STYLED_FLOATS) {
    const [x,y,z] = buffer.subarray(i,i+3);
    if (y<=0.05 || y>=2) continue;
    const cell = Math.floor(x)*10 + Math.floor(z);
    tops.set(cell,Math.max(tops.get(cell) ?? 0,y));
  }
  for (const cell of [11,12,21,22]) expect(tops.get(cell)).toBeCloseTo(0.605);
  expect(tops.get(31)).toBeGreaterThan(1);
  expect(tops.has(32)).toBe(false);
  expect(scene.minimap[13]).toBe(0);
});

it('finishes empty room boundaries on all exposed sides without covering painted walls', () => {
  const { views, mapPtr } = makeMap(3, 3, [{ x: 1, z: 1, mt: 12 }]);
  const atlas = makeSyntheticAtlas();
  const build = () => buildVoxelScene(views, mapPtr, 3, 3, 8, makeSyntheticTileset(), atlas, null, null, null, true);
  for (const color of [rgba(0, 0, 0), rgba(0, 0, 0, 0), rgba(146, 122, 89)]) {
    fillTile(atlas, 12, color);
    const walls = build().stylized!.buffers.wall;
    const normals = new Set<string>();
    const shades = new Set<number>();
    for (let i = 0; i < walls.length; i += STYLED_FLOATS) {
      const [x, , z, nx, ny, nz, , , r, g, b] = walls.subarray(i, i + STYLED_FLOATS);
      expect(ny).toBe(0);
      expect((x - 1.5) * nx + (z - 1.5) * nz).toBeCloseTo(0.5);
      expect(Math.min(r, g, b)).toBeGreaterThan(0);
      normals.add([nx, nz].join(','));
      shades.add(r);
    }
    expect(normals.size).toBe(4);
    expect(shades.size).toBeGreaterThan(4);
  }
  for (let row = 0; row < 8; row++) {
    const start = row * ATLAS_SIZE + 12 * 16;
    atlas.composite.fill(rgba(40, 100, 200), start, start + 16);
  }
  expect(build().stylized!.counts.wall).toBe(0);
});

it.each([
  [0x62, 1, 0], [0x63, -1, 0], [0x64, 0, -1], [0x65, 0, 1],
])('mounts a room exit on the perimeter in warp direction %i', (behavior, dx, dz) => {
  const { views, mapPtr } = makeMap(3, 3, [
    { x: 1, z: 1, mt: 12, col: 0 }, { x: 1 + dx, z: 1 + dz, mt: 0x3ff },
  ]);
  const tiles = { ...makeSyntheticTileset(), secondaryKey: 'generic_building', primaryAttrs: 256 };
  views.u16[128 + 12] = behavior;
  const scene = buildVoxelScene(views, mapPtr, 3, 3, 8, tiles, makeSyntheticAtlas(), null, null, null, true);
  expect(scene.minimap[4]).toBe(5);
  const wall = scene.stylized!.buffers.wall;
  let threshold = false;
  for (let i = 0; i < wall.length; i += STYLED_FLOATS) {
    const [x, y, z, nx, , nz] = wall.subarray(i, i + 6);
    if (nx !== -dx || nz !== -dz || y > 0.033) continue;
    const distance = (x - 1.5) * dx + (z - 1.5) * dz;
    expect(distance).toBeGreaterThan(0.33);
    if (distance < 0.34) threshold = true;
  }
  expect(threshold).toBe(true);
});

it.each([
  [0x62, 1, 0], [0x63, -1, 0], [0x64, 0, -1], [0x65, 0, 1],
])('joins adjacent doors with handles on the inner edges for warp %i', (behavior, dx, dz) => {
  const { views, mapPtr } = makeMap(4, 4, [1, 2].flatMap(i => {
    const x = dx ? 1 : i, z = dz ? 1 : i;
    return [{ x, z, mt: 12, col: 0 }, { x: x + dx, z: z + dz, mt: 0x3ff }];
  }));
  const tiles = { ...makeSyntheticTileset(), secondaryKey: 'generic_building', primaryAttrs: 256 };
  views.u16[128 + 12] = behavior;
  const scene = buildVoxelScene(views, mapPtr, 4, 4, 8, tiles, makeSyntheticAtlas(), null, null, null, true);
  const wall = scene.stylized!.buffers.wall;
  const handles = new Set<number>();
  for (let i = 0; i < wall.length; i += STYLED_FLOATS) {
    const [x, y, z] = wall.subarray(i, i + 3);
    if (Math.abs(y - 0.79) < 0.001 && Math.abs((x - 1.5) * dx + (z - 1.5) * dz - 0.365) < 0.001) {
      handles.add(Math.round(1000 * ((dx ? z : x) - 2)));
    }
  }
  expect(handles).toEqual(new Set([-155, -75, 75, 155]));
});

it('binds only the outer edges of a two-tile rug in a residential room', () => {
  const { views, mapPtr } = makeMap(4, 3, [1, 2].map(x => ({ x, z: 1, mt: 12, col: 0 })));
  const atlas = makeSyntheticAtlas();
  fillTile(atlas, 12, rgba(88, 139, 200));
  const tiles = { ...makeSyntheticTileset(), secondaryKey: 'brendans_mays_house' };
  const build = () => buildVoxelScene(views, mapPtr, 4, 3, 8, tiles, atlas, null, null, null, true).stylized!;
  const room = build();
  expect(room.counts.wall).toBe(10 * 6);
  const floor = room.buffers.interiorFloor;
  let border = 0;
  for (let i = 0; i < floor.length; i += STYLED_FLOATS) {
    if (Math.abs(floor[i + 1] - 0.004) < 1e-5) border++;
  }
  expect(border).toBe(6 * 2 * 6); // six exposed edges with two stripes apiece
  tiles.secondaryKey = 'lab';
  expect(build().counts.wall).toBe(0);
});

it('wraps a freestanding sandstone block in masonry without changing the floor', () => {
  const { views, mapPtr } = makeMap(3, 3, [{ x: 1, z: 1, mt: 0x265 }]);
  const atlas = makeSyntheticAtlas();
  fillTile(atlas, 0x265, rgba(190, 160, 80));
  const tiles = { ...makeSyntheticTileset(), secondaryKey: 'battle_pyramid' };
  const scene = buildVoxelScene(views, mapPtr, 3, 3, 8, tiles, atlas, null, null, null, true);
  expect(scene.stylized!.counts.cliff).toBe(5 * 6);
  expect(scene.stylized!.counts.wall).toBe(0);
  expect(scene.stylized!.counts.interiorFloor).toBeGreaterThanOrEqual(8 * 6);
});

it('separates cave trails from faceted walls and keeps the walking lane clear', () => {
  const { views, mapPtr } = makeMap(3, 3, [{ x: 1, z: 1, mt: 12 }]);
  const atlas = makeSyntheticAtlas();
  fillTile(atlas, 12, rgba(32, 130, 40));
  const scene = buildVoxelScene(views, mapPtr, 3, 3, 4, makeSyntheticTileset(), atlas, null, null, null, true);
  const { buffers, counts } = scene.stylized!;
  expect(counts.sand).toBeGreaterThanOrEqual(8 * 6);
  expect(buffers.sand[8]).toBeGreaterThan(buffers.sand[10]);
  const rock = buffers.cliff;
  let facets = 0;
  for (let i = 0; i < rock.length; i += STYLED_FLOATS) {
    const [x, y, z, nx, ny, nz] = rock.subarray(i, i + 6);
    if (Math.abs(ny) > 0.99) continue;
    expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
    expect((x - 1.5) * nx + (z - 1.5) * nz).toBeGreaterThan(0);
    const extent = Math.max(Math.abs(x - 1.5), Math.abs(z - 1.5));
    expect(extent).toBeLessThanOrEqual(0.651);
    if (extent > 0.51 && y > 0) facets++;
  }
  expect(facets).toBeGreaterThan(0);
});

it('keeps solid office desks below eye height without extending onto walkable tiles', () => {
  const { views, mapPtr } = makeMap(3, 3, [
    { x: 1, z: 0, mt: 0x3b8, col: 0 },
    { x: 1, z: 1, mt: 0x3c0 },
    { x: 1, z: 2, mt: 0x3bb },
  ]);
  const tileset = { ...makeSyntheticTileset(), secondaryKey: 'facility' };
  const scene = buildVoxelScene(views, mapPtr, 3, 3, 8, tileset, makeSyntheticAtlas());
  const desks = scene.propPlacements!.filter(p => p.role === 'counter');
  expect(desks.map(p => p.cellZ)).toEqual([1, 2]);
  for (const desk of desks) expect(desk.height).toBeLessThan(0.5);
});

it('keeps a passable roof overhang outside the solid building footprint', () => {
  const { views, mapPtr } = makeMap(5, 3, [
    { x: 2, z: 0, mt: 0x20c, col: 0 },
    ...[1, 2, 3].map(x => ({ x, z: 1, mt: 0x20c })),
  ]);
  const tileset = { ...makeSyntheticTileset(), outdoorRule: { ...GENERAL_OUTDOOR_RULE, roof: new Set([0x20c]) } };
  const scene = buildVoxelScene(views, mapPtr, 5, 3, 1, tileset, makeSyntheticAtlas());
  expect(scene.minimap[2]).toBe(0);
  expect(scene.minimap[7]).toBe(4);
});

it('leaves open courtyards uncovered when two wings share a back wall', () => {
  const tiles = { ...makeSyntheticTileset(), outdoorRule: { ...GENERAL_OUTDOOR_RULE, roof: new Set([0x20c]) } };
  const entries = [1, 2, 3].flatMap(x => (x === 1 ? [1, 2, 3] : [1, 3]).map(z => ({ x, z, mt: 0x20c })));
  const { views, mapPtr } = makeMap(5, 5, entries);
  for (const styled of [false, true]) {
    const scene = buildVoxelScene(views, mapPtr, 5, 5, 1, tiles, makeSyntheticAtlas(), null, null, null, styled);
    const soffits = extractTriangles(scene.solid, scene.solidCount).filter(t => t.n[1] < -0.99 && t.p0[1] > 1.45);
    expect(soffits.length).toBeGreaterThan(0);
    for (const t of soffits) {
      const pts = [t.p0, t.p1, t.p2];
      const covers = (axis: number) => pts.some(p => p[axis] <= 2.5) && pts.some(p => p[axis] >= 2.5);
      expect(covers(0) && covers(2)).toBe(false);
    }
  }
});

it('faces the shaded window panes outwards on back and side walls', () => {
  const { views, mapPtr } = makeMap(5, 5, [1, 2, 3].flatMap(z =>
    [1, 2, 3].map(x => ({ x, z, mt: 0x20c }))));
  const tiles = { ...makeSyntheticTileset(), outdoorRule: { ...GENERAL_OUTDOOR_RULE, roof: new Set([0x20c]) } };
  const scene = buildVoxelScene(views, mapPtr, 5, 5, 1, tiles, makeSyntheticAtlas(), null, null, null, true);
  const wall = scene.stylized!.buffers.wall;
  const panes = new Set<string>();
  for (let i = 0; i < wall.length; i += STYLED_FLOATS) {
    const [x, y, z, nx, ny, nz, u, v, r, , b] = wall.subarray(i, i + STYLED_FLOATS);
    if (b < 1 || r >= 0.3) continue;
    expect(y).toBeCloseTo(1.075);
    expect(ny).toBe(0);
    expect(u).toBeCloseTo(0);
    expect(v).toBeCloseTo(0);
    expect((x - 2.5) * nx + (z - 2.5) * nz).toBeCloseTo(1.526);
    panes.add([nx, nz].join(','));
  }
  expect(panes).toEqual(new Set(['0,-1', '-1,0', '1,0']));
});

it('marks a porch at the real entrance and keeps its trim clear of the next walking tile', () => {
  const { views, mapPtr } = makeMap(5, 5, [
    ...[1, 2, 3].map(x => ({ x, z: 1, mt: 0x20c })),
    { x: 2, z: 2, mt: 12, col: 0 },
  ]);
  const tiles = { ...makeSyntheticTileset(), primaryAttrs: 256,
    outdoorRule: { ...GENERAL_OUTDOOR_RULE, roof: new Set([0x20c]) } };
  views.u16[128 + 12] = 0x69;
  const scene = buildVoxelScene(views, mapPtr, 5, 5, 1, tiles, makeSyntheticAtlas(), null, null, null, true);
  expect(scene.minimap[12]).toBe(5);
  expect(scene.minimap[17]).toBe(0);
  const wall = scene.stylized!.buffers.wall;
  let threshold = false;
  for (let i = 0; i < wall.length; i += STYLED_FLOATS) {
    const [x, y, z] = wall.subarray(i, i + 3);
    expect(z).toBeLessThan(3.3);
    if (z > 3.285 && y < 0.05 && x > 2 && x < 3) threshold = true;
  }
  expect(threshold).toBe(true);
});

it('keeps blue pier windows next to the ocean inside the same roof span', () => {
  const {views,mapPtr}=makeMap(8,7,[0,1,2,3,4,5].flatMap(z=>Array.from({length:8},(_,x)=>({
    x,z,mt:x===7 ? 0x170 : z===5 && x===3 ? 0x2c6 : z===4 && x===3 ? 0x2be : 0x2ad,
    col:x===7 || z===5 && x===3 ? 0 : 1,
  }))));
  const tiles = {...makeSyntheticTileset(),secondaryKey:'slateport',primaryAttrs:128,secondaryAttrs:512,
    outdoorRule:{...GENERAL_OUTDOOR_RULE,rock:new Set([0x2ad,0x2be])}};
  views.u16[64+0x170]=0x11;
  views.u16[256+0xc6]=0x60;
  const atlas=makeSyntheticAtlas();
  for (const mt of [0x170,0x2be,0x2ad]) fillTile(atlas,mt,rgba(10,91,243));
  const scene=buildVoxelScene(views,mapPtr,8,7,1,tiles,atlas,null,null,null,true);
  expect([...scene.minimap.slice(32,40)]).toEqual([4,4,4,4,4,4,4,2]);
  expect(scene.minimap[43]).toBe(5);
});

it('anchors the roof, foot of a double doorway and its shadow to the raised street even when the wall looks like rock', () => {
  const { views, mapPtr } = makeMap(6, 5, [0,1,2].flatMap(z=>[0,1,2,3,4,5].map(x=>{
    const center=x===2 || x===3;
    return { x,z,mt:center && z>0 ? (z===2 ? 0x32a : 0x322) : 0x328, col:z===2 && center ? 0 : 1 };
  })));
  const tileset = { ...makeSyntheticTileset(), secondaryKey:'slateport', secondaryAttrs:256,
    outdoorRule:{ ...GENERAL_OUTDOOR_RULE, rock:new Set([0x328,0x322]) } };
  views.u16[128+0x12a]=0x69;
  const build = () => buildVoxelScene(views,mapPtr,6,5,1,tileset,makeSyntheticAtlas(),null,null,null,true);
  const low=build();
  for (let i=18; i<30; i++) views.u16[(mapPtr>>1)+i] |= 9<<12;
  const raised=build();
  const lift=1.32;
  expect([...raised.minimap.slice(12,18)]).toEqual([4,4,5,5,4,4]);
  expect(floorAt(raised.floors,2.5,2.5,0)).toBeCloseTo(lift);
  expect(floorAt(raised.floors,2.5,3.5,9)).toBeCloseTo(lift);
  for (const [a,b,stride] of [
    [low.stylized!.buffers.wall,raised.stylized!.buffers.wall,STYLED_FLOATS],
    [low.stylized!.buffers.roof,raised.stylized!.buffers.roof,STYLED_FLOATS],
    [low.shadows,raised.shadows,VERTEX_FLOATS],
  ] as const) {
    expect(b.length).toBeGreaterThan(0);
    expect(a.length).toBe(b.length);
    let maxError=0;
    for (let i=1; i<a.length; i+=stride) maxError=Math.max(maxError,Math.abs(b[i]-a[i]-lift));
    expect(maxError).toBeLessThan(0.00001);
  }
});

it('adds a narrow verge only on the shared grass and sand boundary', () => {
  const { views, mapPtr } = makeMap(2, 1, [{ x: 1, z: 0, mt: 12, col: 0 }]);
  const atlas = makeSyntheticAtlas();
  fillTile(atlas, 12, rgba(232, 190, 113));
  const build = () => buildVoxelScene(views, mapPtr, 2, 1, 1, makeSyntheticTileset(), atlas, null, null, null, true);
  const grass = build().stylized!.buffers.grass;
  let tips = 0;
  for (let i = 0; i < grass.length; i += STYLED_FLOATS) {
    if (grass[i] > 1 && Math.abs(grass[i + 1] - 0.003) < 1e-5) {
      expect(grass[i]).toBeLessThan(1.101);
      tips++;
    }
  }
  expect(tips).toBe(8);
  expect(build().stylized!.buffers.grass).toEqual(grass);
});

interface Tri {
  p0: [number, number, number];
  p1: [number, number, number];
  p2: [number, number, number];
  n: [number, number, number];
  uv: Array<[number, number]>;
  ao: [number, number, number];
  wind: [number, number, number];
}

function extractTriangles(buf: Float32Array, count: number): Tri[] {
  const tris: Tri[] = [];
  for (let i = 0; i < count; i += 3) {
    const o0 = i * VERTEX_FLOATS;
    const o1 = (i + 1) * VERTEX_FLOATS;
    const o2 = (i + 2) * VERTEX_FLOATS;
    tris.push({
      p0: [buf[o0], buf[o0 + 1], buf[o0 + 2]],
      p1: [buf[o1], buf[o1 + 1], buf[o1 + 2]],
      p2: [buf[o2], buf[o2 + 1], buf[o2 + 2]],
      n: [buf[o0 + 3], buf[o0 + 4], buf[o0 + 5]],
      uv: [
        [buf[o0 + 6], buf[o0 + 7]],
        [buf[o1 + 6], buf[o1 + 7]],
        [buf[o2 + 6], buf[o2 + 7]],
      ],
      ao: [buf[o0 + 8], buf[o1 + 8], buf[o2 + 8]],
      wind: [buf[o0 + 9], buf[o1 + 9], buf[o2 + 9]],
    });
  }
  return tris;
}

function extractTreeTriangles(buf: Float32Array, count: number): Tri[] {
  return extractTriangles(buf, count).filter(
    (t) => !(t.p0[1] === 0 && t.p1[1] === 0 && t.p2[1] === 0 && t.n[1] > 0.999),
  );
}

function mtBounds(mt: number): [number, number, number, number] {
  const safe = mt & 0x3ff;
  const col = safe & (ATLAS_COLS - 1);
  const row = safe >> 5;
  const step = 16 / ATLAS_SIZE;
  return [col * step, row * step, (col + 1) * step, (row + 1) * step];
}

function vertKey(p: [number, number, number]): string {
  return `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`;
}

describe('procedural tree geometry', () => {
  it('builds a paired tree with tapered scalloped tiers, valid outward normals, and no duplicate faces', () => {
    const w = 5;
    const h = 5;
    const atlas = makeSyntheticAtlas();
    const tileset = makeSyntheticTileset();
    const crownMt = GENERAL_TREE_ART[1][0];
    const barkMt = GENERAL_TREE_ART[2][0];
    const { views, mapPtr } = makeMap(w, h, [
      { x: 1, z: 1, mt: crownMt, col: 1 },
      { x: 2, z: 1, mt: GENERAL_TREE_ART[1][1], col: 1 },
      { x: 1, z: 2, mt: barkMt, col: 1 },
      { x: 2, z: 2, mt: GENERAL_TREE_ART[2][1], col: 1 },
    ]);

    const scene = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
    const groundVerts = w * h * 6;
    const treeVerts = scene.solidCount - groundVerts;
    // 6-sided trunk (36) + 3 frustum tiers (72 * 3) + 1 apex tier (48) = 300 verts (below old 318).
    expect(treeVerts).toBe(300);
    expect(scene.shadowsCount).toBe(6);

    const treeTris = extractTreeTriangles(scene.solid, scene.solidCount);
    expect(treeTris).toHaveLength(100);

    // Zero duplicate triangles
    const seen = new Set<string>();
    for (const t of treeTris) {
      const key = [vertKey(t.p0), vertKey(t.p1), vertKey(t.p2)].sort().join('|');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }

    // All normals are finite unit vectors agreeing with geometric CCW winding.
    const cx = 2.0; // pairRight centers at x + 1.0
    const cz = 2.5; // z + 0.5
    const scale = 1.18;
    const [cu0, cv0, cu1, cv1] = mtBounds(crownMt);
    const [bu0, bv0, bu1, bv1] = mtBounds(barkMt);

    const windByPos = new Map<string, number>();
    let slopedUpperCount = 0;
    let undersideCount = 0;
    let flatShelfCount = 0;
    let trunkVertsAtGround = 0;
    let maxTrunkY = 0;
    let maxCanopyY = 0;
    let minLowerRadius = Infinity;
    let maxLowerRadius = 0;
    let maxUpperRadius = 0;

    for (const t of treeTris) {
      const ax = t.p1[0] - t.p0[0];
      const ay = t.p1[1] - t.p0[1];
      const az = t.p1[2] - t.p0[2];
      const bx = t.p2[0] - t.p0[0];
      const by = t.p2[1] - t.p0[1];
      const bz = t.p2[2] - t.p0[2];
      const gx = ay * bz - az * by;
      const gy = az * bx - ax * bz;
      const gz = ax * by - ay * bx;
      const glen = Math.hypot(gx, gy, gz);
      expect(glen).toBeGreaterThan(1e-5);

      const nlen = Math.hypot(t.n[0], t.n[1], t.n[2]);
      expect(nlen).toBeCloseTo(1, 4);
      const dot = (t.n[0] * gx + t.n[1] * gy + t.n[2] * gz) / glen;
      expect(dot).toBeGreaterThan(0.999);

      const avgY = (t.p0[1] + t.p1[1] + t.p2[1]) / 3;
      const isTrunk = Math.abs(t.n[1]) < 0.15;
      const pts = [t.p0, t.p1, t.p2];

      for (let k = 0; k < 3; k++) {
        const p = pts[k];
        const uv = t.uv[k];
        const wv = t.wind[k];
        expect(Number.isFinite(wv)).toBe(true);
        const pk = vertKey(p);
        if (windByPos.has(pk)) {
          expect(wv).toBeCloseTo(windByPos.get(pk)!, 5);
        } else {
          windByPos.set(pk, wv);
        }

        if (isTrunk) {
          expect(wv).toBe(0);
          expect(uv[0]).toBeGreaterThan(bu0);
          expect(uv[0]).toBeLessThan(bu1);
          expect(uv[1]).toBeGreaterThan(bv0);
          expect(uv[1]).toBeLessThan(bv1);
          if (p[1] === 0) trunkVertsAtGround++;
          if (p[1] > maxTrunkY) maxTrunkY = p[1];
        } else {
          expect(uv[0]).toBeGreaterThan(cu0);
          expect(uv[0]).toBeLessThan(cu1);
          expect(uv[1]).toBeGreaterThan(cv0);
          expect(uv[1]).toBeLessThan(cv1);
          const r = Math.hypot(p[0] - cx, p[2] - cz);
          if (p[1] > maxCanopyY) maxCanopyY = p[1];
          if (p[1] < 0.9 * scale && r > 0.05) {
            minLowerRadius = Math.min(minLowerRadius, r);
            maxLowerRadius = Math.max(maxLowerRadius, r);
          }
          if (p[1] > 1.75 * scale) {
            maxUpperRadius = Math.max(maxUpperRadius, r);
          }
        }
      }

      if (!isTrunk) {
        if (Math.abs(t.n[1]) > 0.999) flatShelfCount++;
        if (t.n[1] > 0.2 && t.n[1] < 0.9) slopedUpperCount++;
        if (t.n[1] < -0.5) undersideCount++;
        // Check horizontal direction of outward face normals matches vector from trunk axis.
        if (avgY > 0.6 * scale && t.n[1] > 0) {
          const midX = (t.p0[0] + t.p1[0] + t.p2[0]) / 3 - cx;
          const midZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3 - cz;
          expect(t.n[0] * midX + t.n[2] * midZ).toBeGreaterThan(0);
        }
      }
    }

    expect(trunkVertsAtGround).toBeGreaterThanOrEqual(12);
    // Trunk extends inside Tier 0's underside hub (0.70 * scale) so no gap shows from below.
    expect(maxTrunkY).toBeGreaterThan(0.75 * scale);
    expect(maxCanopyY).toBeCloseTo(2.08 * scale, 2);
    // Non-rectangular silhouette: zero flat horizontal shelf quads, rich sloped + underside facets.
    expect(flatShelfCount).toBe(0);
    expect(slopedUpperCount).toBeGreaterThanOrEqual(48);
    expect(undersideCount).toBe(32);
    // Scalloped lower rim + tapered crown profile
    expect(maxLowerRadius - minLowerRadius).toBeGreaterThan(0.08 * scale);
    expect(maxUpperRadius).toBeLessThan(maxLowerRadius * 0.6);
  });

  it('builds valid single-tile trees and falls back safely when the crown metatile is empty', () => {
    const w = 4;
    const h = 4;
    const atlas = makeSyntheticAtlas();
    const tileset = makeSyntheticTileset();
    // Place an empty crown tile (0x1d6 has no painted pixels in atlas) above a single trunk.
    const emptyCrownMt = 0x1d6;
    const barkMt = GENERAL_TREE_ART[2][0];
    const defaultCrownMt = GENERAL_TREE_ART[1][0];
    const { views, mapPtr } = makeMap(w, h, [
      { x: 1, z: 1, mt: emptyCrownMt, col: 1 },
      { x: 1, z: 2, mt: barkMt, col: 1 },
    ]);

    const scene = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
    const treeTris = extractTreeTriangles(scene.solid, scene.solidCount);
    expect(treeTris.length).toBe(100);

    const [cu0, cv0, cu1, cv1] = mtBounds(defaultCrownMt);
    const canopyTris = treeTris.filter((t) => Math.abs(t.n[1]) >= 0.15);
    expect(canopyTris.length).toBe(88);
    for (const t of canopyTris) {
      for (const [u, v] of t.uv) {
        expect(u).toBeGreaterThan(cu0);
        expect(u).toBeLessThan(cu1);
        expect(v).toBeGreaterThan(cv0);
        expect(v).toBeLessThan(cv1);
      }
    }
  });

  it('keeps distinct deterministic yaw orientations across adjacent trees', () => {
    const w = 6;
    const h = 4;
    const atlas = makeSyntheticAtlas();
    const tileset = makeSyntheticTileset();
    const barkMt = GENERAL_TREE_ART[2][0];
    const { views, mapPtr } = makeMap(w, h, [
      { x: 1, z: 1, mt: barkMt, col: 1 },
      { x: 4, z: 1, mt: barkMt, col: 1 },
    ]);

    const s1 = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
    const s2 = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
    expect(s1.solid).toEqual(s2.solid);

    const treeTris = extractTreeTriangles(s1.solid, s1.solidCount);
    const treeA = treeTris.slice(0, 100).filter((t) => t.n[1] > 0.2);
    const treeB = treeTris.slice(100, 200).filter((t) => t.n[1] > 0.2);
    const relAnglesA = treeA.map((t) => Math.atan2(t.n[2], t.n[0])).sort((a, b) => a - b);
    const relAnglesB = treeB.map((t) => Math.atan2(t.n[2], t.n[0])).sort((a, b) => a - b);
    const maxDiff = Math.max(...relAnglesA.map((a, i) => Math.abs(a - relAnglesB[i])));
    expect(maxDiff).toBeGreaterThan(0.05);
  });
});

function makeWaterfallScene(
  w: number,
  h: number,
  entries: Array<{ x: number; z: number; mt: number; beh: number; col?: number; elev?: number }>,
) {
  const buf = new ArrayBuffer(4096);
  const views: WasmMemoryViews = {
    u8: new Uint8Array(buf),
    u16: new Uint16Array(buf),
    u32: new Uint32Array(buf),
  };
  const mapPtr = 64;
  const primaryAttrs = 512;
  const mapIdx = mapPtr >>> 1;
  const attrIdx = primaryAttrs >>> 1;
  for (let i = 0; i < w * h; i++) {
    views.u16[mapIdx + i] = GENERAL_OUTDOOR_RULE.floor;
  }

  const atlas = makeSyntheticAtlas();
  for (const e of entries) {
    const col = e.col ?? 0;
    const elev = e.elev ?? 3;
    const mt = e.mt & 0x03ff;
    views.u16[mapIdx + e.z * w + e.x] = ((elev & 0xf) << 12) | ((col & 0x3) << 10) | mt;
    views.u16[attrIdx + mt] = e.beh;
    fillTile(atlas, mt, rgba(48, 128, 224));
  }

  const tileset: TilesetInfo = {
    ...makeSyntheticTileset(),
    primaryAttrs,
  };
  return buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
}

it('joins all four current directions to deep water and marks only the exposed banks', () => {
  const kinds = [0x50, 0x51, 0x52, 0x53, 0x12];
  const { views, mapPtr } = makeMap(7, 3, kinds.map((mt, i) => ({ x: i + 1, z: 1, mt, col: 0 })));
  const tileset = { ...makeSyntheticTileset(), primaryAttrs: 256 };
  for (const b of kinds) views.u16[128 + b] = b;
  const build = (styled: boolean) =>
    buildVoxelScene(views, mapPtr, 7, 3, 3, tileset, makeSyntheticAtlas(), null, null, null, styled);
  const scene = build(true);
  expect(scene.waterCount).toBe(30);
  const tags = [1 + 7 * 8, 2 + 3 * 8, 3 + 3 * 8, 4 + 3 * 8, 5 + 11 * 8];
  for (let i = 0; i < scene.waterCount; i++) {
    const tile = Math.floor(i / 6);
    expect(scene.minimap[8 + tile]).toBe(2);
    expect(scene.water[i * VERTEX_FLOATS + 1]).toBeCloseTo(-0.09);
    expect(scene.water[i * VERTEX_FLOATS + 9]).toBe(tags[tile]);
  }
  const fallback = build(false);
  expect(fallback.waterCount).toBe(30);
  for (let i = 0; i < fallback.waterCount; i++) expect(fallback.water[i * VERTEX_FLOATS + 9]).toBe(0);
});

describe('submerged fields', () => {
  it('opens one recessed passage across both southbound warp tiles and marks both on the map', () => {
    const { views, mapPtr } = makeMap(4, 3, [1, 2].flatMap(x => [
      { x, z: 1, mt: 12, col: 0 }, { x, z: 2, mt: 13, col: 1 },
    ]));
    views.u16[128 + 12] = 0x6d;
    const tiles = { ...makeSyntheticTileset(), primaryAttrs: 256, secondaryKey: 'inside_ship' };
    const scene = buildVoxelScene(views, mapPtr, 4, 3, 5, tiles, makeSyntheticAtlas(), null, null, null, true);
    expect([...scene.minimap.slice(5, 7)]).toEqual([5, 5]);
    const wall = scene.stylized!.buffers.wall;
    let back = 0, blocked = 0;
    for (let i = 0; i < wall.length; i += STYLED_FLOATS) {
      if (Math.abs(wall[i] - 2) > 0.12 || wall[i + 1] < 0.35 || wall[i + 1] > 1.20) continue;
      if (Math.abs(wall[i + 2] - 2.72) < 0.01) back++;
      if (Math.abs(wall[i + 2] - 2) < 0.08) blocked++;
    }
    expect(back).toBeGreaterThan(0);
    expect(blocked).toBe(0);
  });

  const build = (type: number, secondaryKey: string) => {
    const { views, mapPtr } = makeMap(4, 4, [
      { x: 1, z: 0, mt: 0x3ff }, { x: 2, z: 0, mt: 0x3ff },
      { x: 1, z: 1, mt: 0x10, col: 0 }, { x: 2, z: 1, mt: 0x11, col: 0 },
    ]);
    const tileset = { ...makeSyntheticTileset(), secondaryKey, primaryAttrs: 256 };
    views.u16[128 + 0x10] = 0x12;
    views.u16[128 + 0x11] = 0x22;
    return buildVoxelScene(views, mapPtr, 4, 4, type, tileset, makeSyntheticAtlas(), null, null, null, true);
  };

  it('uses a sandy bottom and modeled seaweed below water while retaining surface water on land', () => {
    const reef = build(5, 'underwater');
    expect(reef.waterCount).toBe(0);
    expect(reef.cutoutCount).toBe(0);
    expect(reef.stylized!.counts.sand).toBeGreaterThanOrEqual(14 * 6);
    expect(reef.stylized!.counts.wall).toBeGreaterThan(100);
    expect(reef.stylized!.buffers.wall.every(Number.isFinite)).toBe(true);
    const dry = build(4, 'test');
    expect(dry.waterCount).toBeGreaterThan(0);
  });

  it('lines wrecks with portholes instead of the open reef material', () => {
    const wreck = build(5, 'inside_ship');
    expect(wreck.waterCount).toBe(0);
    expect(wreck.stylized!.counts.interiorFloor).toBeGreaterThanOrEqual(14 * 6);
    expect(wreck.stylized!.counts.wall).toBeGreaterThan(build(5, 'underwater').stylized!.counts.wall);
    expect(wreck.stylized!.buffers.wall.every(Number.isFinite)).toBe(true);
  });
});

describe('waterfall geometry', () => {
  it('emits vertical +Z water curtain quads and bottom pool water for a single MB_WATERFALL tile', () => {
    const waterfallMt = 0x160;
    const scene = makeWaterfallScene(4, 4, [
      { x: 1, z: 1, mt: waterfallMt, beh: 0x13, col: 1, elev: 3 },
    ]);

    const waterTris = extractTriangles(scene.water, scene.waterCount);
    expect(waterTris.length).toBeGreaterThan(2);

    const verticalZTris = waterTris.filter((t) => Math.abs(t.n[2]) > 0.7);
    expect(verticalZTris.length).toBeGreaterThanOrEqual(2);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const t of verticalZTris) {
      expect(t.n[2]).toBeGreaterThan(0.7);
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }
    }
    expect(maxY - minY).toBeGreaterThanOrEqual(1.0);

    const bottomPoolTris = waterTris.filter(
      (t) => t.n[1] > 0.9 && Math.max(t.p0[1], t.p1[1], t.p2[1]) <= -0.08,
    );
    expect(bottomPoolTris.length).toBeGreaterThanOrEqual(2);

    const hasCrestAo = waterTris.some((t) => t.ao.some((a) => a >= 1.28 && a <= 1.42));
    const hasSplashAo = waterTris.some((t) => t.ao.every((a) => Math.abs(a - 1.32) < 1e-4));
    expect(hasCrestAo).toBe(true);
    expect(hasSplashAo).toBe(true);
  });

  it('steps multi-row north-south MB_WATERFALL cascades higher on northern rows with valid unit normals', () => {
    const waterfallMt = 0x160;
    const pondMt = 0x100;
    const scene = makeWaterfallScene(4, 6, [
      { x: 1, z: 1, mt: waterfallMt, beh: 0x13, col: 1, elev: 3 },
      { x: 1, z: 2, mt: waterfallMt, beh: 0x13, col: 1, elev: 3 },
      { x: 1, z: 3, mt: waterfallMt, beh: 0x13, col: 1, elev: 3 },
      { x: 1, z: 4, mt: pondMt, beh: 0x10, col: 0, elev: 3 },
    ]);

    const waterTris = extractTriangles(scene.water, scene.waterCount);
    expect(waterTris.length).toBeGreaterThan(6);

    for (const t of waterTris) {
      for (const p of [t.p0, t.p1, t.p2]) {
        expect(Number.isFinite(p[0])).toBe(true);
        expect(Number.isFinite(p[1])).toBe(true);
        expect(Number.isFinite(p[2])).toBe(true);
      }
      expect(Math.hypot(t.n[0], t.n[1], t.n[2])).toBeCloseTo(1, 4);
    }

    const rowBounds = (zRow: number) => {
      const tris = waterTris.filter((t) => {
        if (t.n[2] <= 0.7) return false;
        const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
        return avgZ >= zRow && avgZ < zRow + 1;
      });
      expect(tris.length).toBeGreaterThanOrEqual(2);
      const ys = tris.flatMap((t) => [t.p0[1], t.p1[1], t.p2[1]]);
      return { minY: Math.min(...ys), maxY: Math.max(...ys) };
    };

    const northRow = rowBounds(1);
    const midRow = rowBounds(2);
    const southRow = rowBounds(3);

    expect(northRow.minY).toBeGreaterThan(midRow.minY);
    expect(northRow.minY).toBeCloseTo(midRow.maxY, 5);
    expect(midRow.minY).toBeCloseTo(southRow.maxY, 5);
    expect(waterTris.some(t => t.n[1] > 0.9 && t.p0[1] > 0 && t.p0[1] < northRow.maxY - 0.1)).toBe(false);
    expect(northRow.maxY).toBeGreaterThan(midRow.maxY);
    expect(midRow.minY).toBeGreaterThan(southRow.minY);
    expect(midRow.maxY).toBeGreaterThan(southRow.maxY);
    expect(southRow.minY).toBeCloseTo(-0.09, 5);

    const pondTris = waterTris.filter((t) => {
      const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
      return avgZ >= 4 && avgZ < 5;
    });
    expect(pondTris).toHaveLength(2);
    for (const t of pondTris) {
      expect(t.n[1]).toBeCloseTo(1, 4);
    }
  });
});

describe('cross-tileset connection seams', () => {
  it('classifies mismatched neighbor secondary tiles with neighbor attrs and remaps away from foreign atlas UVs', () => {
    const w = 10;
    const h = 4;
    const buf = new ArrayBuffer(4096);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 512;
    const curSecondaryAttrs = 1600;
    const neighborSecondaryAttrs = 2700;
    const mapIdx = mapPtr >>> 1;
    const foreignMt = 0x240;

    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = GENERAL_OUTDOOR_RULE.floor;
    }
    // Cell (1, 1) sits in the west neighbor strip with secondary ID 0x240.
    // Current map thinks 0x240 is solid floor/wall; neighbor says 0x240 is MB_POND_WATER (0x10).
    views.u16[mapIdx + 1 * w + 1] = foreignMt;
    views.u16[(curSecondaryAttrs >>> 1) + (foreignMt - 0x200)] = 0x00;
    views.u16[(neighborSecondaryAttrs >>> 1) + (foreignMt - 0x200)] = 0x10;
    // Active-map water tile provides defaultWaterMt.
    views.u16[mapIdx + 2 * w + 8] = 0x100;
    views.u16[(primaryAttrs >>> 1) + 0x100] = 0x10;

    const atlas = makeSyntheticAtlas();
    fillTile(atlas, 0x100, rgba(40, 120, 220));
    fillTile(atlas, foreignMt, rgba(255, 0, 255)); // wrong secondary art in active atlas

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      primaryPtr: 0x1000,
      secondaryPtr: 0x2000,
      primaryAttrs,
      secondaryAttrs: curSecondaryAttrs,
    };

    const strips: SeamTilesetStrip[] = [
      {
        x0: 0,
        y0: 0,
        x1: 3,
        y1: h,
        direction: CONNECTION_WEST,
        mapGroup: 0,
        mapNum: 18,
        primaryPtr: 0x1000,
        secondaryPtr: 0x3000,
        primaryMetatiles: 0,
        secondaryMetatiles: 0,
        primaryAttrs,
        secondaryAttrs: neighborSecondaryAttrs,
        primaryKey: 'general',
        secondaryKey: 'petalburg',
        outdoorRule: null,
        interiorRule: null,
      },
    ];

    const scene = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas, null, strips);
    // Minimap cell (1,1) must be water (2) from neighbor attrs, not floor (0).
    expect(scene.minimap[1 * w + 1]).toBe(2);

    // Water quad at (1,1) must sample the active atlas's safe water tile (0x100), not foreignMt (0x240).
    const [wu0, wv0, wu1, wv1] = mtBounds(0x100);
    const seamWaterTris = extractTriangles(scene.water, scene.waterCount).filter((t) => {
      const avgX = (t.p0[0] + t.p1[0] + t.p2[0]) / 3;
      const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
      return avgX >= 1 && avgX < 2 && avgZ >= 1 && avgZ < 2;
    });
    expect(seamWaterTris).toHaveLength(2);
    for (const t of seamWaterTris) {
      for (const [u, v] of t.uv) {
        expect(u).toBeGreaterThan(wu0);
        expect(u).toBeLessThan(wu1);
        expect(v).toBeGreaterThan(wv0);
        expect(v).toBeLessThan(wv1);
      }
    }
  });
});

describe('hybrid prop placements and fence orientation', () => {
  it('orients vertical N-S fences along X, corners along both axes, and skips voxel geometry for loaded GLB roles', () => {
    const w = 6;
    const h = 6;
    const atlas = makeSyntheticAtlas();
    const tileset = makeSyntheticTileset();
    const fenceMt = 0x132;
    fillTile(atlas, fenceMt, rgba(80, 90, 120));
    // Vertical N-S run at x=1 (z=1..3), corner at (1,3) branching east to (2,3)
    const { views, mapPtr } = makeMap(w, h, [
      { x: 1, z: 1, mt: fenceMt, col: 1 },
      { x: 1, z: 2, mt: fenceMt, col: 1 },
      { x: 1, z: 3, mt: fenceMt, col: 1 },
      { x: 2, z: 3, mt: fenceMt, col: 1 },
    ]);

    const fullScene = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas);
    const fenceProps = (fullScene.propPlacements ?? []).filter((p) => p.role === 'fence');
    // (1,1), (1,2) -> N-S only (1 each); (1,3) -> corner (2); (2,3) -> E-W only (1) => 5
    expect(fenceProps).toHaveLength(5);
    expect(fenceProps.filter((p) => p.cellX === 1 && p.cellZ === 2).map((p) => p.yaw)).toEqual([Math.PI / 2]);
    expect(fenceProps.filter((p) => p.cellX === 2 && p.cellZ === 3).map((p) => p.yaw)).toEqual([0]);
    expect(fenceProps.filter((p) => p.cellX === 1 && p.cellZ === 3).map((p) => p.yaw)).toEqual([0, Math.PI / 2]);

    const cutoutTris = extractTriangles(fullScene.cutout, fullScene.cutoutCount);
    expect(cutoutTris.some((t) => Math.abs(t.n[0]) > 0.9)).toBe(true); // N-S face present
    expect(cutoutTris.some((t) => Math.abs(t.n[2]) > 0.9)).toBe(true); // E-W face present

    // When fence GLB is loaded, voxel cutout fence quads are skipped while placements remain
    const hybridScene = buildVoxelScene(
      views,
      mapPtr,
      w,
      h,
      0,
      tileset,
      atlas,
      null,
      null,
      new Set(['fence']),
    );
    expect(hybridScene.cutoutCount).toBe(0);
    expect((hybridScene.propPlacements ?? []).filter((p) => p.role === 'fence')).toHaveLength(5);
  });

  it('routes ground and Rustboro streetlamps into stylized PBR buckets and lantern placements when emitStylized is true', () => {
    const w = 5;
    const h = 5;
    const atlas = makeSyntheticAtlas();
    const tileset: TilesetInfo = { ...makeSyntheticTileset(), secondaryKey: 'rustboro' };
    const { views, mapPtr } = makeMap(w, h, [
      { x: 2, z: 2, mt: 0x21a, col: 1 },
    ]);
    const scene = buildVoxelScene(views, mapPtr, w, h, 0, tileset, atlas, null, null, new Set(['lantern']), true);
    expect(scene.stylized).toBeDefined();
    expect(scene.stylized!.counts.grass).toBeGreaterThan(0);
    expect((scene.propPlacements ?? []).filter((p) => p.role === 'lantern')).toHaveLength(1);
    expect(scene.solidCount).toBe(0); // All ground routed to stylized grass, lantern routed to GLB
  });
});

describe('volcanic trail cliff and entrance classification', () => {
  it('classifies solid MB_MOUNTAIN_TOP tiles as cliffs instead of buildings or signs, preserving walkable col=0 ground', () => {
    const w = 6;
    const h = 5;
    const buf = new ArrayBuffer(4096);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 512;
    const secondaryAttrs = 1600;
    const mapIdx = mapPtr >>> 1;
    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = GENERAL_OUTDOOR_RULE.floor;
    }
    const atlas = makeSyntheticAtlas();
    // Volcanic rock tile with MB_MOUNTAIN_TOP (0x0c), not listed in any outdoor cliff/rock rule.
    const cliffMt = 0x274;
    const groundMt = 0x271;
    const diagLedgeMt = 0x2f1;
    fillTile(atlas, cliffMt, rgba(150, 79, 63));
    fillTile(atlas, groundMt, rgba(202, 145, 128));
    fillTile(atlas, diagLedgeMt, rgba(171, 107, 91));
    views.u16[(secondaryAttrs >>> 1) + (cliffMt - 0x200)] = 0x0c;
    views.u16[(secondaryAttrs >>> 1) + (groundMt - 0x200)] = 0x0c;
    views.u16[(secondaryAttrs >>> 1) + (diagLedgeMt - 0x200)] = 0x3e; // MB_JUMP_SOUTHEAST

    // 2x2 solid mountain cliff block + 1 walkable MB_MOUNTAIN_TOP ground tile + 1 diagonal ledge corner
    for (const [x, z] of [[1, 1], [2, 1], [1, 2], [2, 2]]) {
      views.u16[mapIdx + z * w + x] = (1 << 10) | cliffMt;
    }
    views.u16[mapIdx + 3 * w + 1] = groundMt; // col=0 stays floor
    views.u16[mapIdx + 2 * w + 3] = (1 << 10) | diagLedgeMt;

    // Isolated 2-tile unmapped rock cluster (beh=0x00) must become rocks, not signs or cottages.
    const unknownRockMt = 0x290;
    fillTile(atlas, unknownRockMt, rgba(160, 110, 92));
    views.u16[mapIdx + 3 * w + 4] = (1 << 10) | unknownRockMt;
    views.u16[mapIdx + 3 * w + 5] = (1 << 10) | unknownRockMt;

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      secondaryKey: 'lavaridge',
      primaryAttrs,
      secondaryAttrs,
    };

    const scene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, true);
    expect(scene.stylized!.counts.roof).toBe(0);
    expect(scene.stylized!.counts.wall).toBe(0);
    // Walkable col=0 MB_MOUNTAIN_TOP stays floor (0), solid cliffs stay wall/cliff (1), not building (4).
    expect(scene.minimap[1 * w + 1]).toBe(1);
    expect(scene.minimap[2 * w + 2]).toBe(1);
    expect(scene.minimap[3 * w + 1]).toBe(0);
    expect(scene.minimap[2 * w + 3]).toBe(0); // diagonal jump ledge is not a solid cliff or building
    expect(scene.minimap.some((v) => v === 4)).toBe(false);
    // Fallback rock cluster emits rock placements, zero fake sign placements.
    const signs = (scene.propPlacements ?? []).filter((p) => p.role === 'sign');
    expect(signs).toHaveLength(0);
    const rocks = (scene.propPlacements ?? []).filter((p) => p.role === 'rock');
    expect(rocks).toHaveLength(2);
    // Diagonal ledge emits all four vertical side faces (north/south/east/west) in stylized cliff bucket.
    const cliffBuf = scene.stylized!.buffers.cliff;
    const ledgeNormals = new Set<string>();
    // The neighboring bank shares vertices on the boundary. Select only
    // triangles wholly inside the ledge footprint and height range.
    for (let i = 0; i < cliffBuf.length; i += STYLED_FLOATS * 3) {
      const [, , , nx, ny, nz] = cliffBuf.subarray(i, i + 6);
      if (Math.abs(ny) < 0.1 && [i,i+STYLED_FLOATS,i+2*STYLED_FLOATS].every(j =>
        cliffBuf[j] >= 3 && cliffBuf[j] <= 4 && cliffBuf[j+2] >= 2 && cliffBuf[j+2] <= 3 &&
        cliffBuf[j+1] >= 0 && cliffBuf[j+1] <= 0.421)) {
        ledgeNormals.add(`${nx},${nz}`);
      }
    }
    expect(ledgeNormals).toEqual(new Set(['0,1', '0,-1', '1,0', '-1,0']));
  });

  it('preserves standalone cave and station doors as framed recessed portals without cottage roofs or window boxes', () => {
    const w = 6;
    const h = 5;
    const buf = new ArrayBuffer(4096);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 512;
    const secondaryAttrs = 1600;
    const mapIdx = mapPtr >>> 1;
    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = GENERAL_OUTDOOR_RULE.floor;
    }
    const atlas = makeSyntheticAtlas();
    const cliffMt = 0x274;
    const doorMt = 0x25e;
    fillTile(atlas, cliffMt, rgba(150, 79, 63));
    fillTile(atlas, doorMt, rgba(82, 50, 56));
    views.u16[(secondaryAttrs >>> 1) + (cliffMt - 0x200)] = 0x0c; // MB_MOUNTAIN_TOP
    views.u16[(secondaryAttrs >>> 1) + (doorMt - 0x200)] = 0x60; // MB_NON_ANIMATED_DOOR

    // Cliff flanks a single cave entrance at (2, 2) and a double door at (4, 2)..(5, 2)
    views.u16[mapIdx + 2 * w + 1] = (1 << 10) | cliffMt;
    views.u16[mapIdx + 2 * w + 2] = doorMt; // col=0 cave door
    views.u16[mapIdx + 2 * w + 3] = (1 << 10) | cliffMt;
    views.u16[mapIdx + 2 * w + 4] = doorMt;
    views.u16[mapIdx + 2 * w + 5] = doorMt;

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      secondaryKey: 'lavaridge',
      primaryAttrs,
      secondaryAttrs,
    };

    const styledScene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, true);
    expect(styledScene.minimap[2 * w + 2]).toBe(5);
    expect(styledScene.minimap[2 * w + 4]).toBe(5);
    expect(styledScene.minimap[2 * w + 5]).toBe(5);
    expect(styledScene.minimap.some((v) => v === 4)).toBe(false);
    expect(styledScene.stylized!.counts.roof).toBe(0);
    expect(styledScene.stylized!.counts.wall).toBe(0);

    // Check recessed dark aperture on south (+Z) face at z=2.90 for (2,2).
    const cliffBuf = styledScene.stylized!.buffers.cliff;
    let hasDarkAperture = false;
    let hasInnerDoubleSeam = false;
    for (let i = 0; i < cliffBuf.length; i += STYLED_FLOATS) {
      const [x, y, z, , , nz, , , r, g, b] = cliffBuf.subarray(i, i + STYLED_FLOATS);
      if (x > 2.1 && x < 2.9 && Math.abs(z - 2.9) < 1e-4 && nz > 0.9 && y > 0.05 && r < 0.05 && g < 0.05 && b < 0.05) {
        hasDarkAperture = true;
      }
      if (x > 4.95 && x < 5.05 && Math.abs(z - 3.0) < 1e-4 && nz > 0.9) {
        hasInnerDoubleSeam = true;
      }
    }
    expect(hasDarkAperture).toBe(true);
    expect(hasInnerDoubleSeam).toBe(true);

    // Non-styled path also emits solid framed doorway without building roof/wall geometry.
    const plainScene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, false);
    expect(plainScene.minimap[2 * w + 2]).toBe(5);
    expect(plainScene.minimap.some((v) => v === 4)).toBe(false);
    const tris = extractTriangles(plainScene.solid, plainScene.solidCount);
    expect(tris.some((t) => t.n[2] > 0.9 && Math.abs(t.p0[2] - 2.9) < 1e-4 && t.p0[0] >= 2 && t.p0[0] <= 3)).toBe(true);
  });

  it('keeps real buildings with roofs, walls, and doors as buildings even next to MB_MOUNTAIN_TOP cliffs', () => {
    const w = 7;
    const h = 6;
    const buf = new ArrayBuffer(4096);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 512;
    const secondaryAttrs = 1600;
    const mapIdx = mapPtr >>> 1;
    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = GENERAL_OUTDOOR_RULE.floor;
    }
    const atlas = makeSyntheticAtlas();
    const cliffMt = 0x274;
    const roofMt = 0x20c;
    const wallMt = 0x20d;
    const doorMt = 0x20e;
    fillTile(atlas, cliffMt, rgba(150, 79, 63));
    fillTile(atlas, roofMt, rgba(190, 68, 48));
    fillTile(atlas, wallMt, rgba(220, 200, 170));
    fillTile(atlas, doorMt, rgba(96, 62, 42));
    views.u16[(secondaryAttrs >>> 1) + (cliffMt - 0x200)] = 0x0c; // MB_MOUNTAIN_TOP
    views.u16[(secondaryAttrs >>> 1) + (doorMt - 0x200)] = 0x69; // MB_ANIMATED_DOOR

    // Adjacent cliffs along top row (z=1) must not merge into the real building (z=2..3, x=2..4).
    for (let x = 1; x <= 5; x++) {
      views.u16[mapIdx + 1 * w + x] = (1 << 10) | cliffMt;
    }
    for (let x = 2; x <= 4; x++) {
      views.u16[mapIdx + 2 * w + x] = (1 << 10) | roofMt;
      views.u16[mapIdx + 3 * w + x] = (1 << 10) | (x === 3 ? doorMt : wallMt);
    }

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      secondaryKey: 'lavaridge',
      primaryAttrs,
      secondaryAttrs,
      outdoorRule: {
        ...GENERAL_OUTDOOR_RULE,
        roof: new Set([roofMt]),
        wall: new Set([wallMt]),
      },
    };

    const scene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, true);
    expect(scene.minimap[1 * w + 2]).toBe(1); // cliff stays cliff
    expect(scene.minimap[2 * w + 2]).toBe(4); // roof stays building
    expect(scene.minimap[3 * w + 2]).toBe(4); // wall stays building
    expect(scene.minimap[3 * w + 3]).toBe(5); // door stays entrance
    expect(scene.stylized!.counts.roof).toBeGreaterThan(0);
    expect(scene.stylized!.counts.wall).toBeGreaterThan(0);
  });
});

describe('Slateport beach parasols, loungers, and towels', () => {
  function makeBeachFixture(
    w: number,
    h: number,
    entries: Array<{ x: number; z: number; mt: number; col?: number; elev?: number; beh?: number }>,
    opts?: { secondaryKey?: string; withAttrs?: boolean; strips?: SeamTilesetStrip[] },
  ) {
    const buf = new ArrayBuffer(8192);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 1536;
    const secondaryAttrs = 2600;
    const mapIdx = mapPtr >>> 1;
    const sandMt = 0x124;

    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = (3 << 12) | sandMt;
    }
    views.u16[(primaryAttrs >>> 1) + sandMt] = 0x21; // MB_SAND

    const atlas = makeSyntheticAtlas();
    // Real warm sand palette (non-green)
    fillTile(atlas, sandMt, rgba(222, 204, 130));
    // Replicate real Slateport composite colors that previously triggered grass/stone misclassification
    fillTile(atlas, 0x2e2, rgba(193, 207, 188)); // blue parasol top (greenness > 6)
    fillTile(atlas, 0x2e3, rgba(193, 207, 188));
    fillTile(atlas, 0x2ea, rgba(170, 196, 203)); // blue parasol mid (stone-like)
    fillTile(atlas, 0x2eb, rgba(170, 196, 203));
    fillTile(atlas, 0x2f2, rgba(202, 163, 95));  // shadow row
    fillTile(atlas, 0x2f3, rgba(201, 162, 94));
    fillTile(atlas, 0x2e4, rgba(221, 183, 145)); // red parasol
    fillTile(atlas, 0x2e5, rgba(221, 183, 145));
    fillTile(atlas, 0x2ec, rgba(202, 169, 155));
    fillTile(atlas, 0x2ed, rgba(202, 169, 155));
    fillTile(atlas, 0x2f4, rgba(202, 163, 95));
    fillTile(atlas, 0x2f5, rgba(201, 162, 94));
    fillTile(atlas, 0x2e6, rgba(195, 212, 157)); // green parasol (greenness > 6)
    fillTile(atlas, 0x2e7, rgba(195, 212, 157));
    fillTile(atlas, 0x2ee, rgba(174, 201, 167)); // green parasol mid (greenness > 6)
    fillTile(atlas, 0x2ef, rgba(174, 201, 167));
    fillTile(atlas, 0x2f6, rgba(202, 163, 95));
    fillTile(atlas, 0x2f7, rgba(201, 162, 94));
    fillTile(atlas, 0x2e0, rgba(173, 179, 145)); // towel
    fillTile(atlas, 0x2e8, rgba(107, 173, 187)); // towel mid (stone-like)
    fillTile(atlas, 0x2f0, rgba(186, 189, 142));
    fillTile(atlas, 0x2e1, rgba(194, 191, 149)); // lounger
    fillTile(atlas, 0x2e9, rgba(151, 161, 166)); // lounger mid (elev=4, stone-like)
    fillTile(atlas, 0x2f1, rgba(193, 184, 137)); // lounger bot (elev=4)

    // Populate authentic Slateport behaviors (MB_SAND=0x21 on parasols & 0x2e1, 0x00 on rest)
    for (const mt of [
      0x2e2, 0x2e3, 0x2ea, 0x2eb, 0x2f2, 0x2f3,
      0x2e4, 0x2e5, 0x2ec, 0x2ed, 0x2f4, 0x2f5,
      0x2e6, 0x2e7, 0x2ee, 0x2ef, 0x2f6, 0x2f7,
      0x2e1,
    ]) {
      views.u16[(secondaryAttrs >>> 1) + (mt - 0x200)] = 0x21;
    }

    for (const e of entries) {
      const col = e.col ?? 0;
      const elev = e.elev ?? 3;
      views.u16[mapIdx + e.z * w + e.x] = ((elev & 0xf) << 12) | ((col & 0x3) << 10) | (e.mt & 0x3ff);
      if (e.beh !== undefined && e.mt >= 0x200) {
        views.u16[(secondaryAttrs >>> 1) + (e.mt - 0x200)] = e.beh;
      }
    }

    const withAttrs = opts?.withAttrs ?? true;
    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      primaryPtr: 0x1000,
      secondaryPtr: 0x2000,
      primaryAttrs: withAttrs ? primaryAttrs : 0,
      secondaryAttrs: withAttrs ? secondaryAttrs : 0,
      secondaryKey: opts?.secondaryKey ?? 'slateport',
    };
    return { views, mapPtr, tileset, atlas, strips: opts?.strips ?? null };
  }

  function placeParasol(
    x: number,
    z: number,
    ids: readonly [readonly [number, number], readonly [number, number], readonly [number, number]],
  ) {
    const out: Array<{ x: number; z: number; mt: number; col: number; elev: number }> = [];
    for (let dz = 0; dz < 3; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        out.push({ x: x + dx, z: z + dz, mt: ids[dz][dx], col: 0, elev: 3 });
      }
    }
    return out;
  }

  function assertValidStyledWinding(buf: Float32Array, count: number): void {
    expect(count % 3).toBe(0);
    for (let i = 0; i < count; i += 3) {
      const o0 = i * STYLED_FLOATS;
      const o1 = (i + 1) * STYLED_FLOATS;
      const o2 = (i + 2) * STYLED_FLOATS;
      const ax = buf[o1] - buf[o0];
      const ay = buf[o1 + 1] - buf[o0 + 1];
      const az = buf[o1 + 2] - buf[o0 + 2];
      const bx = buf[o2] - buf[o0];
      const by = buf[o2 + 1] - buf[o0 + 1];
      const bz = buf[o2 + 2] - buf[o0 + 2];
      const gx = ay * bz - az * by;
      const gy = az * bx - ax * bz;
      const gz = ax * by - ay * bx;
      const glen = Math.hypot(gx, gy, gz);
      expect(glen).toBeGreaterThan(1e-6);
      const nx = buf[o0 + 3];
      const ny = buf[o0 + 4];
      const nz = buf[o0 + 5];
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 4);
      expect((nx * gx + ny * gy + nz * gz) / glen).toBeGreaterThan(0.999);
    }
  }

  it('replaces blue, red, and green 2x3 parasols with sand ground and stylized segmented umbrellas', () => {
    const w = 10;
    const h = 6;
    const entries = [
      ...placeParasol(1, 1, [[0x2e2, 0x2e3], [0x2ea, 0x2eb], [0x2f2, 0x2f3]]),
      ...placeParasol(4, 1, [[0x2e4, 0x2e5], [0x2ec, 0x2ed], [0x2f4, 0x2f5]]),
      ...placeParasol(7, 1, [[0x2e6, 0x2e7], [0x2ee, 0x2ef], [0x2f6, 0x2f7]]),
    ];
    const { views, mapPtr, tileset, atlas } = makeBeachFixture(w, h, entries);
    const scene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    // Zero stray grass patches, stone pavers, or rocky cliff risers anywhere on the beach.
    expect(st.counts.grass).toBe(0);
    expect(st.counts.stone).toBe(0);
    expect(st.counts.cliff).toBe(0);
    expect(st.counts.sand).toBe(w * h * 6);
    expect(st.counts.wall).toBeGreaterThan(3 * 300);

    // Every umbrella triangle must have valid outward CCW winding for FrontSide rendering.
    assertValidStyledWinding(st.buffers.wall, st.counts.wall);

    // Verify all 3 umbrella anchors: pole at y=0, valance above EYE_HEIGHT (0.72), outer+inner canopy, layered shadows.
    for (const [tx, tz] of [[1, 1], [4, 1], [7, 1]]) {
      const cx = tx + 1.0;
      const cz = tz + 1.85;
      let poleBaseVerts = 0;
      let outerDomeTris = 0;
      let innerLinerTris = 0;
      let minCanopyY = Infinity;
      let maxFinialY = -Infinity;
      let sawCream = false;

      const wb = st.buffers.wall;
      for (let i = 0; i < st.counts.wall; i += 3) {
        const o0 = i * STYLED_FLOATS;
        const avgX = (wb[o0] + wb[o0 + STYLED_FLOATS] + wb[o0 + STYLED_FLOATS * 2]) / 3;
        const avgZ = (wb[o0 + 2] + wb[o0 + STYLED_FLOATS + 2] + wb[o0 + STYLED_FLOATS * 2 + 2]) / 3;
        if (Math.hypot(avgX - cx, avgZ - cz) > 1.2) continue;
        const ny = wb[o0 + 4];
        const r = wb[o0 + 8];
        const g = wb[o0 + 9];
        const b = wb[o0 + 10];
        for (let k = 0; k < 3; k++) {
          const ok = (i + k) * STYLED_FLOATS;
          const vx = wb[ok];
          const vy = wb[ok + 1];
          const vz = wb[ok + 2];
          if (vy === 0 && Math.hypot(vx - cx, vz - cz) < 0.1) poleBaseVerts++;
          if (vy > maxFinialY) maxFinialY = vy;
          if (vy > 1.0 && Math.hypot(vx - cx, vz - cz) > 0.45 && vy < minCanopyY) minCanopyY = vy;
        }
        if (ny > 0.2 && r > 0.8 && g > 0.8 && b > 0.7) sawCream = true;
        if (ny > 0.25 && Math.hypot(avgX - cx, avgZ - cz) > 0.2) outerDomeTris++;
        if (ny < -0.25 && Math.hypot(avgX - cx, avgZ - cz) > 0.2) innerLinerTris++;
      }
      expect(poleBaseVerts).toBeGreaterThanOrEqual(8);
      expect(outerDomeTris).toBeGreaterThanOrEqual(24);
      expect(innerLinerTris).toBeGreaterThanOrEqual(24);
      expect(sawCream).toBe(true);
      expect(minCanopyY).toBeGreaterThanOrEqual(1.25); // clear above eye height & NPC headroom
      expect(maxFinialY).toBeGreaterThanOrEqual(1.90);
    }

    // 2 layered contact shadow blobs per umbrella (canopy + pole base) = 3 * 2 * 6 = 36 verts.
    expect(scene.shadowsCount).toBe(36);
    // All parasol footprint tiles remain walkable in the minimap.
    expect(scene.minimap.every((v) => v === 0)).toBe(true);

    // Non-styled fallback also emits umbrella geometry into solid and keeps shadows grounded.
    const plain = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, false);
    expect(plain.solidCount).toBeGreaterThan(w * h * 6);
    expect(plain.shadowsCount).toBe(36);
  });

  it('flattens elev=4 beach loungers and beach towels without rocky cliff risers or stone pavers', () => {
    const w = 6;
    const h = 5;
    const entries = [
      { x: 1, z: 1, mt: 0x2e1, col: 0, elev: 3 },
      { x: 1, z: 2, mt: 0x2e9, col: 0, elev: 4 },
      { x: 1, z: 3, mt: 0x2f1, col: 0, elev: 4 },
      { x: 3, z: 1, mt: 0x2e0, col: 0, elev: 3 },
      { x: 3, z: 2, mt: 0x2e8, col: 0, elev: 3 },
      { x: 3, z: 3, mt: 0x2f0, col: 0, elev: 3 },
    ];
    const { views, mapPtr, tileset, atlas } = makeBeachFixture(w, h, entries);
    const scene = buildVoxelScene(views, mapPtr, w, h, 1, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    expect(st.counts.grass).toBe(0);
    expect(st.counts.stone).toBe(0);
    expect(st.counts.cliff).toBe(0);
    expect(st.counts.sand).toBe(w * h * 6);
    assertValidStyledWinding(st.buffers.wall, st.counts.wall);

    // Lounger stays low (<= 0.30m) and towel stays flat (<= 0.10m).
    let maxLoungerY = 0;
    let maxTowelY = 0;
    for (let i = 0; i < st.counts.wall; i++) {
      const o = i * STYLED_FLOATS;
      const x = st.buffers.wall[o];
      const y = st.buffers.wall[o + 1];
      if (x >= 1 && x <= 2 && y > maxLoungerY) maxLoungerY = y;
      if (x >= 3 && x <= 4 && y > maxTowelY) maxTowelY = y;
    }
    expect(maxLoungerY).toBeGreaterThan(0.2);
    expect(maxLoungerY).toBeLessThanOrEqual(0.30);
    expect(maxTowelY).toBeGreaterThan(0.03);
    expect(maxTowelY).toBeLessThanOrEqual(0.10);
    expect(scene.shadowsCount).toBe(12); // 1 shadow quad for lounger + 1 for towel
    expect(scene.minimap.every((v) => v === 0)).toBe(true);
  });

  it('rejects blocked, wrong-behavior, wrong-tileset, foreign-seam, and clipped parasols', () => {
    const baseParasol = placeParasol(1, 1, [[0x2e2, 0x2e3], [0x2ea, 0x2eb], [0x2f2, 0x2f3]]);

    // 1. Blocked collision on one tile prevents umbrella emission (that col=1 cell stays solid).
    const blocked = baseParasol.map((e, i) => (i === 2 ? { ...e, col: 1 } : e));
    const blockedFix = makeBeachFixture(5, 5, blocked);
    const blockedScene = buildVoxelScene(blockedFix.views, blockedFix.mapPtr, 5, 5, 1, blockedFix.tileset, blockedFix.atlas, null, null, null, true);
    expect(blockedScene.minimap[2 * 5 + 1]).toBe(1);
    expect(blockedScene.shadowsCount).toBe(6); // single solid rock shadow, not 12 umbrella shadows
    expect(blockedScene.stylized!.counts.wall).toBe(0);

    // 2. Wrong behavior (e.g. 0x00 instead of MB_SAND=0x21) rejects parasol emission.
    const wrongBehFix = makeBeachFixture(5, 5, [...baseParasol, { x: 1, z: 1, mt: 0x2e2, beh: 0x00 }]);
    const wrongBehScene = buildVoxelScene(wrongBehFix.views, wrongBehFix.mapPtr, 5, 5, 1, wrongBehFix.tileset, wrongBehFix.atlas, null, null, null, true);
    expect(wrongBehScene.shadowsCount).toBe(0);
    expect(wrongBehScene.stylized!.counts.wall).toBe(0);

    // 3. Non-Slateport secondary tileset ignores those IDs.
    const otherTsFix = makeBeachFixture(5, 5, baseParasol, { secondaryKey: 'petalburg' });
    const otherTsScene = buildVoxelScene(otherTsFix.views, otherTsFix.mapPtr, 5, 5, 1, otherTsFix.tileset, otherTsFix.atlas, null, null, null, true);
    expect(otherTsScene.shadowsCount).toBe(0);
    expect(otherTsScene.stylized!.counts.wall).toBe(0);

    // 4. Foreign cross-tileset seam strip prevents false Slateport parasol matching.
    const strips: SeamTilesetStrip[] = [{
      x0: 0, y0: 0, x1: 3, y1: 5,
      direction: CONNECTION_WEST,
      mapGroup: 0, mapNum: 1,
      primaryPtr: 0x1000, secondaryPtr: 0x9000,
      primaryMetatiles: 0, secondaryMetatiles: 0,
      primaryAttrs: 1536, secondaryAttrs: 2600,
      primaryKey: 'general', secondaryKey: 'petalburg',
      outdoorRule: null, interiorRule: null,
    }];
    const foreignFix = makeBeachFixture(5, 5, baseParasol, { strips });
    const foreignScene = buildVoxelScene(foreignFix.views, foreignFix.mapPtr, 5, 5, 1, foreignFix.tileset, foreignFix.atlas, null, foreignFix.strips, null, true);
    expect(foreignScene.shadowsCount).toBe(0);
    expect(foreignScene.stylized!.counts.wall).toBe(0);

    // 5. Clipped single walkable parasol tile emits NO umbrella yet keeps sand floor (no isolated grass).
    const clippedFix = makeBeachFixture(5, 5, [{ x: 2, z: 2, mt: 0x2e2, col: 0, elev: 3 }]);
    const clippedScene = buildVoxelScene(clippedFix.views, clippedFix.mapPtr, 5, 5, 1, clippedFix.tileset, clippedFix.atlas, null, null, null, true);
    expect(clippedScene.shadowsCount).toBe(0);
    expect(clippedScene.stylized!.counts.wall).toBe(0);
    expect(clippedScene.stylized!.counts.grass).toBe(0);
    expect(clippedScene.stylized!.counts.sand).toBe(5 * 5 * 6);

    expect(isSlateportParasolTile(0x2e2)).toBe(true);
    expect(isSlateportParasolTile(0x2e9)).toBe(false);
    expect(isSlateportBeachPropTile(0x2e9)).toBe(true);
    expect(isSlateportBeachPropTile(0x124)).toBe(false);
  });
});

describe('indoor cylindrical maze columns', () => {
  function makeGymFixture(
    w: number,
    h: number,
    entries: Array<{ x: number; z: number; mt: number; col?: number; beh?: number }>,
    secondaryKey = 'fortree_gym',
  ) {
    const buf = new ArrayBuffer(8192);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 1024;
    const secondaryAttrs = 2048;
    const mapIdx = mapPtr >>> 1;
    const floorMt = 0x202;

    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = (3 << 12) | floorMt;
    }

    const atlas = makeSyntheticAtlas();
    fillTile(atlas, floorMt, rgba(208, 206, 152));
    for (const mt of [0x210, 0x211, 0x218, 0x220, 0x238, 0x22f, 0x20d, 0x214]) {
      fillTile(atlas, mt, rgba(68, 128, 72));
    }
    // Give column tiles and backing wall multi-tone pixels so solid fallback sampling finds shades
    // and non-column walls emit into scene.solid instead of plainWall paneling.
    for (const mt of [0x210, 0x211, 0x218, 0x220, 0x238, 0x214]) {
      const ox = ((mt & 0x3ff) & (ATLAS_COLS - 1)) * 16;
      const oy = ((mt & 0x3ff) >> 5) * 16;
      for (let py = 0; py < 16; py++) {
        for (let px = 0; px < 16; px++) {
          const idx = (oy + py) * ATLAS_SIZE + ox + px;
          atlas.composite[idx] = py < 5 ? rgba(176, 208, 152) : px % 4 === 0 ? rgba(36, 70, 42) : rgba(72, 132, 74);
        }
      }
    }
    views.u16[(primaryAttrs >>> 1) + 0x006] = 0x65; // MB_SOUTH_ARROW_WARP
    views.u16[(secondaryAttrs >>> 1) + (0x20d - 0x200)] = 0x3b; // MB_JUMP_SOUTH

    for (const e of entries) {
      const col = e.col ?? 1;
      views.u16[mapIdx + e.z * w + e.x] = (3 << 12) | ((col & 3) << 10) | (e.mt & 0x3ff);
      if (e.beh !== undefined) {
        if (e.mt < 0x200) views.u16[(primaryAttrs >>> 1) + e.mt] = e.beh;
        else views.u16[(secondaryAttrs >>> 1) + (e.mt - 0x200)] = e.beh;
      }
    }

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      primaryKey: 'building',
      secondaryKey,
      primaryAttrs,
      secondaryAttrs,
      interiorRule: {
        floor: floorMt,
        walls: new Set([0x211, 0x214, 0x218, 0x220, 0x238]),
        props: new Map([[0x210, 1.13], [0x22f, 1.13]]),
      },
    };
    return { views, mapPtr, tileset, atlas };
  }

  it('models single, 0x210, and cluster columns in styled mode with ceilings, shadows, and backing walls while preserving doors, ledges, statues, and gate floors', () => {
    const w = 7;
    const h = 5;
    const entries = [
      // Backing non-column wall north of column (2, 2)
      { x: 2, z: 1, mt: 0x214, col: 1 },
      // Adjacent columns: 0x210 (formerly stubby prop!), 0x211 single, 0x238 cluster
      { x: 1, z: 2, mt: 0x210, col: 1 },
      { x: 2, z: 2, mt: 0x211, col: 1 },
      { x: 3, z: 2, mt: 0x238, col: 1 },
      // Door warp directly east of column (3, 2)
      { x: 4, z: 2, mt: 0x006, col: 0 },
      // Jump ledge and gym statue stay unaffected
      { x: 5, z: 1, mt: 0x20d, col: 1 },
      { x: 5, z: 3, mt: 0x22f, col: 1 },
    ];
    const { views, mapPtr, tileset, atlas } = makeGymFixture(w, h, entries);
    const scene = buildVoxelScene(views, mapPtr, w, h, 8, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    // Minimap preserves exact collision/warp classification
    expect(scene.minimap[2 * w + 1]).toBe(1);
    expect(scene.minimap[2 * w + 2]).toBe(1);
    expect(scene.minimap[2 * w + 3]).toBe(1);
    expect(scene.minimap[2 * w + 4]).toBe(5); // exit warp
    expect(scene.minimap[2 * w + 0]).toBe(0); // open rotating-gate floor stays clear
    expect(scene.minimap[1 * w + 5]).toBe(0); // jump ledge stays non-solid
    expect(scene.minimap[3 * w + 5]).toBe(1); // statue stays solid

    // 3 visible columns each emit a contact shadow quad (3 * 6 = 18 verts) + 1 statue shadow = 24
    expect(scene.shadowsCount).toBe(24);

    // Every modeled column cell emits a full ceiling quad overhead so rounded corners never leak sky/void
    const floorBuf = st.buffers.interiorFloor;
    for (const cx of [1, 2, 3]) {
      let hasCeil = false;
      for (let i = 0; i < st.counts.interiorFloor; i += 3) {
        const o = i * STYLED_FLOATS;
        const avgX = (floorBuf[o] + floorBuf[o + STYLED_FLOATS] + floorBuf[o + STYLED_FLOATS * 2]) / 3;
        const avgZ = (floorBuf[o + 2] + floorBuf[o + STYLED_FLOATS + 2] + floorBuf[o + STYLED_FLOATS * 2 + 2]) / 3;
        if (floorBuf[o + 4] < -0.9 && Math.abs(floorBuf[o + 1] - 2.02) < 1e-4 && avgX >= cx && avgX <= cx + 1 && avgZ >= 2 && avgZ <= 3) {
          hasCeil = true;
          break;
        }
      }
      expect(hasCeil).toBe(true);
    }

    // 0x210 now reaches full wall height (2.02) as a fluted column instead of a 1.13 prop box
    const wallBuf = st.buffers.wall;
    let maxColX1Y = 0;
    let hasAngledNormalOnX1 = false;
    let hasDoorOverlap = false;
    let hasSharedBaffleX2 = false;
    for (let i = 0; i < st.counts.wall; i++) {
      const o = i * STYLED_FLOATS;
      const x = wallBuf[o];
      const y = wallBuf[o + 1];
      const z = wallBuf[o + 2];
      const nx = wallBuf[o + 3];
      const nz = wallBuf[o + 5];
      if (x >= 1 && x <= 2 && z >= 2 && z <= 3) {
        if (y > maxColX1Y) maxColX1Y = y;
        if (Math.abs(nx) > 0.2 && Math.abs(nz) > 0.2) hasAngledNormalOnX1 = true;
      }
      if (x > 4.01 && x < 4.99 && z > 2.01 && z < 2.99) hasDoorOverlap = true;
      if (Math.abs(x - 2.0) < 1e-4 && z > 2.3 && z < 2.7) hasSharedBaffleX2 = true;
    }
    expect(maxColX1Y).toBeCloseTo(2.02, 4);
    expect(hasAngledNormalOnX1).toBe(true);
    expect(hasDoorOverlap).toBe(false);
    expect(hasSharedBaffleX2).toBe(true);

    // Non-column wall (2,1) emits its south (+Z) backing face at z=2 behind column (2,2)
    const solidTris = extractTriangles(scene.solid, scene.solidCount);
    expect(solidTris.some((t) => t.n[2] > 0.99 && Math.abs(t.p0[2] - 2.0) < 1e-4 && t.p0[0] >= 2 && t.p0[0] <= 3)).toBe(true);
  });

  it('emits valid fluted column geometry into solid when emitStylized is false and ignores non-column tilesets', () => {
    const gym = makeGymFixture(5, 5, [{ x: 2, z: 2, mt: 0x211, col: 1 }]);
    const plain = buildVoxelScene(gym.views, gym.mapPtr, 5, 5, 8, gym.tileset, gym.atlas, null, null, null, false);
    const tris = extractTriangles(plain.solid, plain.solidCount);
    const colTris = tris.filter((t) => {
      const avgX = (t.p0[0] + t.p1[0] + t.p2[0]) / 3;
      const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
      return avgX > 2.02 && avgX < 2.98 && avgZ > 2.02 && avgZ < 2.98 && Math.abs(t.n[1]) < 0.95;
    });
    expect(colTris.length).toBeGreaterThan(200);
    expect(colTris.some((t) => Math.abs(t.n[0]) > 0.25 && Math.abs(t.n[2]) > 0.25)).toBe(true);
    for (const t of colTris) {
      expect(Math.hypot(t.n[0], t.n[1], t.n[2])).toBeCloseTo(1, 4);
    }

    // Other tilesets leave 0x211 as a plain flat wall with zero column shadows
    const other = makeGymFixture(5, 5, [{ x: 2, z: 2, mt: 0x211, col: 1 }], 'rustboro_gym');
    const otherScene = buildVoxelScene(other.views, other.mapPtr, 5, 5, 8, other.tileset, other.atlas, null, null, null, true);
    expect(otherScene.shadowsCount).toBe(0);
    expect(otherScene.stylized!.counts.wall).toBe(0);
  });
});

describe('indoor ice platform edges and ice boulders', () => {
  function makeIceGymFixture(
    w: number,
    h: number,
    entries: Array<{ x: number; z: number; mt: number; col?: number; beh?: number }>,
    secondaryKey = 'sootopolis_gym',
  ) {
    const buf = new ArrayBuffer(8192);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 1024;
    const secondaryAttrs = 2048;
    const mapIdx = mapPtr >>> 1;
    const iceFloorMt = 0x20d;

    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = iceFloorMt;
    }
    views.u16[(secondaryAttrs >>> 1) + (iceFloorMt - 0x200)] = 0x26; // MB_THIN_ICE
    views.u16[(secondaryAttrs >>> 1) + (0x20f - 0x200)] = 0x47; // MB_SLIDE_SOUTH ice bridge
    views.u16[(secondaryAttrs >>> 1) + (0x21c - 0x200)] = 0x61; // MB_LADDER stairs
    views.u16[(primaryAttrs >>> 1) + 0x006] = 0x65; // MB_SOUTH_ARROW_WARP

    const atlas = makeSyntheticAtlas();
    fillTile(atlas, iceFloorMt, rgba(164, 218, 224));
    fillTile(atlas, 0x20f, rgba(176, 224, 232));
    fillTile(atlas, 0x21c, rgba(140, 148, 160));
    fillTile(atlas, 0x006, rgba(120, 140, 155));

    // Multi-tone ice/marble pixels so non-styled fallback sampling finds dark, mid, cobalt, cyan, lilac, and light shades.
    for (const mt of [0x203, 0x216, 0x208, 0x21f, 0x23a, 0x23b, 0x242, 0x243, 0x244, 0x245, 0x248, 0x24a, 0x24d, 0x252]) {
      const ox = ((mt & 0x3ff) & (ATLAS_COLS - 1)) * 16;
      const oy = ((mt & 0x3ff) >> 5) * 16;
      for (let py = 0; py < 16; py++) {
        for (let px = 0; px < 16; px++) {
          const idx = (oy + py) * ATLAS_SIZE + ox + px;
          atlas.composite[idx] =
            py < 4
              ? rgba(235, 244, 252)
              : py < 8
                ? rgba(142, 130, 186)
                : px < 6
                  ? rgba(64, 152, 222)
                  : px < 11
                    ? rgba(32, 74, 148)
                    : rgba(24, 38, 68);
        }
      }
    }

    for (const e of entries) {
      const col = e.col ?? 1;
      views.u16[mapIdx + e.z * w + e.x] = ((col & 3) << 10) | (e.mt & 0x3ff);
      if (e.beh !== undefined) {
        if (e.mt < 0x200) views.u16[(primaryAttrs >>> 1) + e.mt] = e.beh;
        else views.u16[(secondaryAttrs >>> 1) + (e.mt - 0x200)] = e.beh;
      }
    }

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      primaryKey: 'building',
      secondaryKey,
      primaryAttrs,
      secondaryAttrs,
      interiorRule: {
        floor: 0x211,
        walls: new Set([0x203, 0x208, 0x23a, 0x23b, 0x242, 0x243, 0x244, 0x245, 0x248, 0x24a, 0x24d, 0x252]),
        props: new Map([[0x216, 1.13], [0x21f, 1.13]]),
      },
    };
    return { views, mapPtr, tileset, atlas };
  }

  it('models Sootopolis Gym 1F platform edges and both 0x203 and 0x216 boulders while preserving backing walls, stairs, exits, statues, and interactive ice', () => {
    const w = 9;
    const h = 7;
    const entries = [
      // Outer full-height wall backing platform curb (1,2)
      { x: 0, z: 2, mt: 0x208, col: 1 },
      // Platform edge ring with corridor gate piers around bridge (4,1..2)
      { x: 1, z: 1, mt: 0x24a, col: 1 },
      { x: 2, z: 1, mt: 0x24a, col: 1 },
      { x: 3, z: 1, mt: 0x23a, col: 1 },
      { x: 4, z: 1, mt: 0x20f, col: 0 },
      { x: 5, z: 1, mt: 0x23b, col: 1 },
      { x: 6, z: 1, mt: 0x24a, col: 1 },
      { x: 1, z: 2, mt: 0x244, col: 1 },
      { x: 2, z: 2, mt: 0x245, col: 1 },
      { x: 3, z: 2, mt: 0x242, col: 1 },
      { x: 4, z: 2, mt: 0x20f, col: 0 },
      { x: 5, z: 2, mt: 0x243, col: 1 },
      { x: 6, z: 2, mt: 0x252, col: 1 },
      // Both ice boulder variants on thin ice: 0x203 and 0x216 (formerly 1.13 prop box)
      { x: 2, z: 4, mt: 0x203, col: 1 },
      { x: 3, z: 3, mt: 0x216, col: 1 },
      // Preserved stairs, exit arrow warp, and gym statue
      { x: 7, z: 4, mt: 0x21c, col: 0 },
      { x: 4, z: 6, mt: 0x006, col: 0 },
      { x: 6, z: 5, mt: 0x21f, col: 1 },
    ];
    const { views, mapPtr, tileset, atlas } = makeIceGymFixture(w, h, entries);
    const scene = buildVoxelScene(views, mapPtr, w, h, 8, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    // Minimap keeps collision, warps, stairs, statues, and walkable ice bridge completely intact
    expect(scene.minimap[2 * w + 1]).toBe(1);
    expect(scene.minimap[2 * w + 3]).toBe(1);
    expect(scene.minimap[2 * w + 4]).toBe(0); // ice bridge
    expect(scene.minimap[4 * w + 2]).toBe(1); // 0x203 boulder
    expect(scene.minimap[3 * w + 3]).toBe(1); // 0x216 boulder
    expect(scene.minimap[4 * w + 7]).toBe(5); // stairs warp
    expect(scene.minimap[6 * w + 4]).toBe(5); // south exit warp
    expect(scene.minimap[5 * w + 6]).toBe(1); // statue stays solid

    // Modeled platform edges stay at parapet height (0.92m) inside styled.wall with zero doorway overlap,
    // while the preserved gym statue at (6, 5) keeps its original 1.13m prop height.
    const wallBuf = st.buffers.wall;
    let maxEdgeY = 0;
    let maxStatueY = 0;
    let hasBridgeOverlap = false;
    let hasBevelSlope = false;
    for (let i = 0; i < st.counts.wall; i++) {
      const o = i * STYLED_FLOATS;
      const x = wallBuf[o];
      const y = wallBuf[o + 1];
      const z = wallBuf[o + 2];
      const ny = wallBuf[o + 4];
      if (x >= 6 && x <= 7 && z >= 5 && z <= 6) {
        if (y > maxStatueY) maxStatueY = y;
        continue;
      }
      if (y > maxEdgeY) maxEdgeY = y;
      if (x > 4.01 && x < 4.99 && z > 1.01 && z < 2.99) hasBridgeOverlap = true;
      if (ny > 0.25 && ny < 0.85 && z >= 2 && z <= 3) hasBevelSlope = true;
    }
    expect(maxEdgeY).toBeCloseTo(0.92, 4);
    expect(maxStatueY).toBeCloseTo(1.13, 4);
    expect(hasBridgeOverlap).toBe(false);
    expect(hasBevelSlope).toBe(true);

    // Both 0x203 and 0x216 emit faceted crystal boulders into styled.interiorFloor (0.74..0.86m, not 1.13m or 2.02m)
    const floorBuf = st.buffers.interiorFloor;
    for (const [bx, bz] of [[2, 4], [3, 3]]) {
      let maxY = 0;
      let crystalTris = 0;
      let hasCeil = false;
      for (let i = 0; i < st.counts.interiorFloor; i += 3) {
        const o = i * STYLED_FLOATS;
        const avgX = (floorBuf[o] + floorBuf[o + STYLED_FLOATS] + floorBuf[o + STYLED_FLOATS * 2]) / 3;
        const avgZ = (floorBuf[o + 2] + floorBuf[o + STYLED_FLOATS + 2] + floorBuf[o + STYLED_FLOATS * 2 + 2]) / 3;
        if (avgX < bx || avgX > bx + 1 || avgZ < bz || avgZ > bz + 1) continue;
        if (floorBuf[o + 4] < -0.9 && Math.abs(floorBuf[o + 1] - 2.02) < 1e-4) {
          hasCeil = true;
          continue;
        }
        if (floorBuf[o + 1] > 0.001 || floorBuf[o + STYLED_FLOATS + 1] > 0.001 || floorBuf[o + STYLED_FLOATS * 2 + 1] > 0.001) {
          crystalTris++;
          for (let k = 0; k < 3; k++) {
            const y = floorBuf[(i + k) * STYLED_FLOATS + 1];
            if (y > maxY) maxY = y;
          }
        }
      }
      expect(hasCeil).toBe(true);
      expect(crystalTris).toBe(106);
      expect(maxY).toBeGreaterThanOrEqual(0.73);
      expect(maxY).toBeLessThanOrEqual(0.86);
    }

    // Backing wall (0,2)=0x208 emits its east (+X) face at x=1 behind shorter 0.92m platform curb (1,2)
    const solidTris = extractTriangles(scene.solid, scene.solidCount);
    expect(solidTris.some((t) => t.n[0] > 0.99 && Math.abs(t.p0[0] - 1.0) < 1e-4 && t.p0[2] >= 2 && t.p0[2] <= 3)).toBe(true);
    // Contact shadows exist for visible edges, both boulders, and the statue
    expect(scene.shadowsCount).toBeGreaterThanOrEqual(3 * 6);
  });

  it('emits valid beveled ice edges and crystal boulders in non-styled solid mode and ignores other tilesets', () => {
    const gym = makeIceGymFixture(5, 5, [
      { x: 1, z: 1, mt: 0x252, col: 1 },
      { x: 3, z: 3, mt: 0x203, col: 1 },
    ]);
    const plain = buildVoxelScene(gym.views, gym.mapPtr, 5, 5, 8, gym.tileset, gym.atlas, null, null, null, false);
    const tris = extractTriangles(plain.solid, plain.solidCount);
    const edgeTris = tris.filter((t) => {
      const avgX = (t.p0[0] + t.p1[0] + t.p2[0]) / 3;
      const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
      return avgX >= 1 && avgX <= 2 && avgZ >= 1 && avgZ <= 2 && t.p0[1] > 0.001 && t.p0[1] <= 0.93;
    });
    const boulderTris = tris.filter((t) => {
      const avgX = (t.p0[0] + t.p1[0] + t.p2[0]) / 3;
      const avgZ = (t.p0[2] + t.p1[2] + t.p2[2]) / 3;
      return avgX >= 3 && avgX <= 4 && avgZ >= 3 && avgZ <= 4 && Math.abs(t.n[1]) < 0.99;
    });
    expect(edgeTris.length).toBeGreaterThan(20);
    expect(boulderTris).toHaveLength(106);
    for (const t of [...edgeTris, ...boulderTris]) {
      expect(Math.hypot(t.n[0], t.n[1], t.n[2])).toBeCloseTo(1, 4);
    }

    // Wrong tileset leaves 0x252 and 0x203 as plain walls with zero modeled ice shadows
    const other = makeIceGymFixture(5, 5, [
      { x: 1, z: 1, mt: 0x252, col: 1 },
      { x: 3, z: 3, mt: 0x203, col: 1 },
    ], 'rustboro_gym');
    const otherScene = buildVoxelScene(other.views, other.mapPtr, 5, 5, 8, other.tileset, other.atlas, null, null, null, true);
    expect(otherScene.shadowsCount).toBe(0);
    expect(otherScene.stylized!.counts.wall).toBe(0);
    expect(otherScene.stylized!.counts.ice).toBe(0);
  });

  it('routes Sootopolis Gym intact, bridge, cracked, and broken ice to styled.ice while preserving stairs, exits, crystals, and minimap', () => {
    const entries = [
      { x: 1, z: 1, mt: 0x20d, col: 0, beh: 0x26 }, // intact thin ice
      { x: 2, z: 1, mt: 0x215, col: 0, beh: 0x26 }, // shadow-edge intact thin ice
      { x: 3, z: 1, mt: 0x20f, col: 0, beh: 0x47 }, // bridge
      { x: 4, z: 1, mt: 0x20e, col: 0, beh: 0x27 }, // cracked ice
      { x: 5, z: 1, mt: 0x206, col: 0, beh: 0x66 }, // broken ice hole
      { x: 6, z: 1, mt: 0x207, col: 0, beh: 0x00 }, // stairs (non-ice cue)
      { x: 6, z: 2, mt: 0x21c, col: 0, beh: 0x61 }, // ladder (non-ice cue)
      { x: 6, z: 3, mt: 0x006, col: 0, beh: 0x65 }, // exit arrow warp
      { x: 2, z: 3, mt: 0x203, col: 1, beh: 0x00 }, // ice boulder crystal
    ];
    const { views, mapPtr, tileset, atlas } = makeIceGymFixture(8, 5, entries);
    const scene = buildVoxelScene(views, mapPtr, 8, 5, 8, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    expect(st.counts.ice).toBeGreaterThan(0);
    // Navigation/minimap flags stay intact across every tile
    expect(scene.minimap[1 * 8 + 1]).toBe(0);
    expect(scene.minimap[1 * 8 + 4]).toBe(0);
    expect(scene.minimap[1 * 8 + 5]).toBe(0);
    expect(scene.minimap[2 * 8 + 6]).toBe(5);
    expect(scene.minimap[3 * 8 + 6]).toBe(5);
    expect(scene.minimap[3 * 8 + 2]).toBe(1);

    const floorBuf = st.buffers.interiorFloor;
    const iceBuf = st.buffers.ice;
    const wallBuf = st.buffers.wall;
    const hasFloorQuadAt = (buf: Float32Array, count: number, tx: number, tz: number, yMax = 0.01) => {
      for (let i = 0; i < count; i += 3) {
        const o = i * STYLED_FLOATS;
        const ax = (buf[o] + buf[o + STYLED_FLOATS] + buf[o + STYLED_FLOATS * 2]) / 3;
        const ay = (buf[o + 1] + buf[o + STYLED_FLOATS + 1] + buf[o + STYLED_FLOATS * 2 + 1]) / 3;
        const az = (buf[o + 2] + buf[o + STYLED_FLOATS + 2] + buf[o + STYLED_FLOATS * 2 + 2]) / 3;
        if (ax >= tx && ax <= tx + 1 && az >= tz && az <= tz + 1 && ay <= yMax) return true;
      }
      return false;
    };

    // Walkable ice tiles land in styled.ice, not styled.interiorFloor
    for (const tx of [1, 2, 3, 4, 5]) {
      expect(hasFloorQuadAt(iceBuf, st.counts.ice, tx, 1)).toBe(true);
      expect(hasFloorQuadAt(floorBuf, st.counts.interiorFloor, tx, 1)).toBe(false);
    }
    // Stairs, ladder, and exit warp stay on styled.interiorFloor
    expect(hasFloorQuadAt(floorBuf, st.counts.interiorFloor, 6, 1)).toBe(true);
    expect(hasFloorQuadAt(floorBuf, st.counts.interiorFloor, 6, 2)).toBe(true);
    expect(hasFloorQuadAt(floorBuf, st.counts.interiorFloor, 6, 3)).toBe(true);
    expect(hasFloorQuadAt(iceBuf, st.counts.ice, 6, 1)).toBe(false);
    // Cracked tile emits dark fracture quads in styled.wall above y=0
    expect(hasFloorQuadAt(wallBuf, st.counts.wall, 4, 1, 0.01)).toBe(true);
    // Broken hole opens a recessed dark pit below y=-0.30 in styled.wall
    expect(hasFloorQuadAt(wallBuf, st.counts.wall, 5, 1, -0.30)).toBe(true);
    // Intact/cracked/broken vertices on styled.ice keep cool cyan balance (b > g > r)
    let meanR = 0;
    let meanG = 0;
    let meanB = 0;
    for (let i = 0; i < st.counts.ice; i++) {
      const o = i * STYLED_FLOATS;
      meanR += iceBuf[o + 8];
      meanG += iceBuf[o + 9];
      meanB += iceBuf[o + 10];
    }
    expect(meanB).toBeGreaterThan(meanG);
    expect(meanG).toBeGreaterThan(meanR);
  });
});

describe('Shoal Cave ice floor regression', () => {
  it('renders verified ice cave tiles on styled.ice with icy cyan tint while keeping ordinary cave floors brown and water untouched', () => {
    const buf = new ArrayBuffer(8192);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(buf),
      u16: new Uint16Array(buf),
      u32: new Uint32Array(buf),
    };
    const mapPtr = 64;
    const primaryAttrs = 1024;
    const secondaryAttrs = 2048;
    const mapIdx = mapPtr >>> 1;
    const w = 5;
    const h = 3;

    // Default tile: ordinary cave floor 0x211 (beh=0x08)
    for (let i = 0; i < w * h; i++) {
      views.u16[mapIdx + i] = 0x211;
    }
    views.u16[(secondaryAttrs >>> 1) + (0x211 - 0x200)] = 0x08; // MB_CAVE (ordinary)
    views.u16[(secondaryAttrs >>> 1) + (0x38d - 0x200)] = 0x20; // MB_ICE (Shoal Cave)
    views.u16[(secondaryAttrs >>> 1) + (0x381 - 0x200)] = 0x08; // Shoal Cave packed snow
    views.u16[(secondaryAttrs >>> 1) + (0x28f - 0x200)] = 0x00; // Shoal Cave ice-field stop tile
    views.u16[(primaryAttrs >>> 1) + 0x19e] = 0x17; // MB_SHALLOW_WATER

    // Row 1: sliding ice, snow plateau (elev=4), ice-field stop, ordinary cave floor, water
    views.u16[mapIdx + 1 * w + 0] = (3 << 12) | 0x38d;
    views.u16[mapIdx + 1 * w + 1] = (4 << 12) | 0x381;
    views.u16[mapIdx + 1 * w + 2] = (3 << 12) | 0x28f;
    views.u16[mapIdx + 1 * w + 3] = (3 << 12) | 0x211;
    views.u16[mapIdx + 1 * w + 4] = (3 << 12) | 0x19e;

    const atlas = makeSyntheticAtlas();
    fillTile(atlas, 0x38d, rgba(168, 224, 248));
    fillTile(atlas, 0x381, rgba(196, 232, 250));
    fillTile(atlas, 0x28f, rgba(188, 226, 248));
    fillTile(atlas, 0x211, rgba(124, 98, 76));
    fillTile(atlas, 0x19e, rgba(64, 152, 224));

    const tileset: TilesetInfo = {
      ...makeSyntheticTileset(),
      primaryKey: 'general',
      secondaryKey: 'cave',
      primaryAttrs,
      secondaryAttrs,
    };

    const scene = buildVoxelScene(views, mapPtr, w, h, 4, tileset, atlas, null, null, null, true);
    const st = scene.stylized!;

    const hasCell = (bufData: Float32Array, count: number, tx: number, tz: number) => {
      for (let i = 0; i < count; i += 3) {
        const o = i * STYLED_FLOATS;
        const ax = (bufData[o] + bufData[o + STYLED_FLOATS] + bufData[o + STYLED_FLOATS * 2]) / 3;
        const az = (bufData[o + 2] + bufData[o + STYLED_FLOATS + 2] + bufData[o + STYLED_FLOATS * 2 + 2]) / 3;
        if (ax >= tx && ax < tx + 1 && az >= tz && az < tz + 1 && bufData[o + 4] > 0.9) return bufData.subarray(o, o + STYLED_FLOATS);
      }
      return null;
    };

    // Ice, snow, and stop tile render on styled.ice with cool blue-dominant vertex tint
    for (const tx of [0, 1, 2]) {
      const v = hasCell(st.buffers.ice, st.counts.ice, tx, 1);
      expect(v).not.toBeNull();
      expect(v![10]).toBeGreaterThan(v![9]);
      expect(v![9]).toBeGreaterThan(v![8]);
      expect(hasCell(st.buffers.sand, st.counts.sand, tx, 1)).toBeNull();
    }
    // Ordinary cave floor (3,1) remains brown on styled.sand
    const ordinary = hasCell(st.buffers.sand, st.counts.sand, 3, 1);
    expect(ordinary).not.toBeNull();
    expect(ordinary![8]).toBeGreaterThan(ordinary![10]);
    expect(hasCell(st.buffers.ice, st.counts.ice, 3, 1)).toBeNull();
    // Water tile (4,1) remains on water mesh and never enters styled.ice
    expect(scene.waterCount).toBeGreaterThan(0);
    expect(hasCell(st.buffers.ice, st.counts.ice, 4, 1)).toBeNull();
    expect(scene.minimap[1 * w + 4]).toBe(2);
    // Elevated snow plateau riser stays icy blue rather than brown dirt
    let checkedRiser = false;
    for (let i = 0; i < st.counts.cliff; i++) {
      const o = i * STYLED_FLOATS;
      const x = st.buffers.cliff[o];
      const z = st.buffers.cliff[o + 2];
      const ny = st.buffers.cliff[o + 4];
      if (Math.abs(ny) < 0.1 && x >= 1 && x <= 2 && z >= 1 && z <= 2) {
        expect(st.buffers.cliff[o + 10]).toBeGreaterThan(st.buffers.cliff[o + 8]);
        checkedRiser = true;
      }
    }
    expect(checkedRiser).toBe(true);
  });
});

describe('outdoor flower ground blending and fallback', () => {
  it('blends flower ground into adjacent grass (even beside sand paths) and keeps cutout fallback restrained', () => {
    const grassMt = GENERAL_OUTDOOR_RULE.floor;
    const sandMt = 0x020;
    const flowerMt = [...GENERAL_OUTDOOR_RULE.flowers][0];
    const { views, mapPtr } = makeMap(4, 3, [
      // Row 0 & 1: grass on west, sand path on east; flower sits at (1, 1) next to sand.
      { x: 2, z: 0, mt: sandMt, col: 0 },
      { x: 3, z: 0, mt: sandMt, col: 0 },
      { x: 2, z: 1, mt: sandMt, col: 0 },
      { x: 3, z: 1, mt: sandMt, col: 0 },
      { x: 2, z: 2, mt: sandMt, col: 0 },
      { x: 3, z: 2, mt: sandMt, col: 0 },
      { x: 1, z: 1, mt: flowerMt, col: 0 },
    ]);
    const atlas = makeSyntheticAtlas();
    fillTile(atlas, grassMt, rgba(112, 178, 86));
    fillTile(atlas, sandMt, rgba(212, 192, 118));
    // Distinctly darker flower tile average to catch any unblended dark square regression.
    fillTile(atlas, flowerMt, rgba(36, 78, 34));
    const tileset = makeSyntheticTileset();

    const findUpQuadInCell = (buf: Float32Array, count: number, stride: number, cx: number, cz: number) => {
      for (let i = 0; i < count; i += 6) {
        const o = i * stride;
        const x0 = buf[o];
        const y0 = buf[o + 1];
        const x1 = buf[o + stride];
        const z0 = buf[o + 2];
        const z2 = buf[o + stride * 2 + 2];
        const ny = buf[o + 4];
        if (ny > 0.9 && Math.abs(y0) < 1e-4 && x0 === cx && x1 === cx + 1 && z0 === cz + 1 && z2 === cz) {
          return buf.subarray(o, o + stride * 6);
        }
      }
      return null;
    };

    // 1) Stylized renderer path with loaded 3D flower roles.
    const skipFlowers = new Set<'flowerRed' | 'flowerYellow'>(['flowerRed', 'flowerYellow']);
    const styledScene = buildVoxelScene(views, mapPtr, 4, 3, 2, tileset, atlas, null, null, skipFlowers, true);
    const grassBuf = styledScene.stylized!.buffers.grass;
    const grassCount = styledScene.stylized!.counts.grass;
    const neighborGrass = findUpQuadInCell(grassBuf, grassCount, STYLED_FLOATS, 0, 1);
    const flowerGround = findUpQuadInCell(grassBuf, grassCount, STYLED_FLOATS, 1, 1);
    expect(neighborGrass).not.toBeNull();
    expect(flowerGround).not.toBeNull();
    // Shared edge corner (1, 2): neighbor vertex 1 matches flower vertex 0 with zero color seam.
    expect(flowerGround![8]).toBeCloseTo(neighborGrass![STYLED_FLOATS + 8], 5);
    expect(flowerGround![9]).toBeCloseTo(neighborGrass![STYLED_FLOATS + 9], 5);
    expect(flowerGround![10]).toBeCloseTo(neighborGrass![STYLED_FLOATS + 10], 5);

    // Flower border beside sand emits grass verge triangles crossing x = 2.0.
    let hasVergeIntoSand = false;
    for (let i = 0; i < grassCount; i++) {
      const o = i * STYLED_FLOATS;
      if (grassBuf[o] > 2.005 && grassBuf[o + 2] >= 1 && grassBuf[o + 2] <= 2 && grassBuf[o + 1] > 0.001) {
        hasVergeIntoSand = true;
        break;
      }
    }
    expect(hasVergeIntoSand).toBe(true);
    expect((styledScene.propPlacements ?? []).filter((p) => p.role === 'flowerRed' || p.role === 'flowerYellow')).toHaveLength(1);
    expect(styledScene.cutoutCount).toBe(0);
    expect(styledScene.shadowsCount).toBe(0);

    // 2) Cheaper non-stylized fallback path (VoxelWebGLRenderer).
    const fallbackScene = buildVoxelScene(views, mapPtr, 4, 3, 2, tileset, atlas, null, null, null, false);
    const fbGrass = findUpQuadInCell(fallbackScene.solid, fallbackScene.solidCount, VERTEX_FLOATS, 0, 1);
    const fbFlower = findUpQuadInCell(fallbackScene.solid, fallbackScene.solidCount, VERTEX_FLOATS, 1, 1);
    expect(fbGrass).not.toBeNull();
    expect(fbFlower).not.toBeNull();
    expect(fbFlower![6]).toBeCloseTo(fbGrass![6], 5);
    expect(fbFlower![7]).toBeCloseTo(fbGrass![7], 5);
    // Cutout cross-tuft stays active and uses the flower metatile UV.
    expect(fallbackScene.cutoutCount).toBeGreaterThan(0);
    const flowerU0 = ((flowerMt & (ATLAS_COLS - 1)) * 16) / ATLAS_SIZE;
    const flowerU1 = (((flowerMt & (ATLAS_COLS - 1)) * 16) + 16) / ATLAS_SIZE;
    expect(fallbackScene.cutout[6]).toBeGreaterThan(flowerU0);
    expect(fallbackScene.cutout[6]).toBeLessThan(flowerU1);
    // Restrained fallback contact shadow sits just above the ground around (1.5, 1.5).
    expect(fallbackScene.shadowsCount).toBe(6);
    expect(fallbackScene.shadows[1]).toBeCloseTo(0.008, 4);
    expect(fallbackScene.shadows[8]).toBeLessThanOrEqual(0.20);
    expect(fallbackScene.shadows[8]).toBeGreaterThan(0.05);
    expect(Math.abs(fallbackScene.shadows[0] - 1.5)).toBeLessThanOrEqual(0.32);
  });

  it('prefers nearby grass over adjacent sand paths when choosing flower ground and excludes flowers from defaultFloor', () => {
    const grassMt = GENERAL_OUTDOOR_RULE.floor;
    const sandMt = 0x020;
    const flowerMt = [...GENERAL_OUTDOOR_RULE.flowers][0];
    // 3x3 map with mostly flowers and sand, plus one grass tile at (0, 2).
    const { views, mapPtr } = makeMap(3, 3, [
      { x: 0, z: 0, mt: flowerMt, col: 0 },
      { x: 1, z: 0, mt: flowerMt, col: 0 },
      { x: 2, z: 0, mt: sandMt, col: 0 },
      { x: 0, z: 1, mt: sandMt, col: 0 },
      { x: 1, z: 1, mt: flowerMt, col: 0 },
      { x: 2, z: 1, mt: sandMt, col: 0 },
      { x: 0, z: 2, mt: grassMt, col: 0 },
      { x: 1, z: 2, mt: sandMt, col: 0 },
      { x: 2, z: 2, mt: sandMt, col: 0 },
    ]);
    const atlas = makeSyntheticAtlas();
    fillTile(atlas, grassMt, rgba(112, 178, 86));
    fillTile(atlas, sandMt, rgba(212, 192, 118));
    fillTile(atlas, flowerMt, rgba(36, 78, 34));
    const scene = buildVoxelScene(views, mapPtr, 3, 3, 2, makeSyntheticTileset(), atlas, null, null, null, true);
    const grassBuf = scene.stylized!.buffers.grass;
    const grassCount = scene.stylized!.counts.grass;
    const fullGrassCells = new Set<string>();
    for (let i = 0; i < grassCount; i += 6) {
      const o = i * STYLED_FLOATS;
      const x0 = grassBuf[o];
      const y0 = grassBuf[o + 1];
      const z0 = grassBuf[o + 2];
      const x1 = grassBuf[o + STYLED_FLOATS];
      const z2 = grassBuf[o + STYLED_FLOATS * 2 + 2];
      if (grassBuf[o + 4] > 0.9 && Math.abs(y0) < 1e-4 && x1 - x0 === 1 && z0 - z2 === 1) {
        fullGrassCells.add(`${x0},${z2}`);
      }
    }
    // All 3 flower cells resolve to grass even when surrounded mostly by sand.
    expect(fullGrassCells).toEqual(new Set(['0,0', '1,0', '1,1', '0,2']));
  });
});

describe('generic indoor actor platform occlusion', () => {
  const COVERED_LAYER = 1 << 12;

  function makeIndoorPlatformFixture(opts: {
    w?: number;
    h?: number;
    extraTiles?: Array<{ x: number; z: number; mt: number; col: number }>;
    props?: Array<[number, number]>;
    walls?: number[];
    attrs?: Array<[number, number]>;
    bgTiles?: Array<[number, readonly [number, number, number, number]]>;
  } = {}) {
    const w = opts.w ?? 6;
    const h = opts.h ?? 5;
    const mem = new ArrayBuffer(0x10000);
    const views: WasmMemoryViews = {
      u8: new Uint8Array(mem),
      u16: new Uint16Array(mem),
      u32: new Uint32Array(mem),
    };
    const primaryAttrs = 0x0040;
    const secondaryAttrs = 0x0500;
    const primaryMetatiles = 0x0a00;
    const secondaryMetatiles = 0x4a00;
    const mapPtr = 0x9000;

    const writeBg = (mt: number, tiles: readonly [number, number, number, number]) => {
      const base = mt < 512 ? primaryMetatiles : secondaryMetatiles;
      const idx = mt < 512 ? mt : mt - 512;
      const off = (base >>> 1) + idx * 8;
      for (let i = 0; i < 4; i++) views.u16[off + i] = tiles[i];
    };
    const writeAttr = (mt: number, attr: number) => {
      const base = mt < 512 ? primaryAttrs : secondaryAttrs;
      const idx = mt < 512 ? mt : mt - 512;
      views.u16[(base >>> 1) + idx] = attr;
    };

    const floorMt = 0x201;
    const stepMt = 0x221;
    const platformCenterMt = 0x219;
    const platformRimMt = 0x218;
    const wallMt = 0x215;
    const sharedBase: readonly [number, number, number, number] = [0x230, 0x231, 0x231, 0x230];
    const wallBase: readonly [number, number, number, number] = [0x222, 0x222, 0x232, 0x232];

    writeBg(floorMt, [0x201, 0x201, 0x201, 0x201]);
    writeBg(stepMt, sharedBase);
    writeBg(platformCenterMt, sharedBase);
    writeBg(platformRimMt, sharedBase);
    writeBg(wallMt, wallBase);

    writeAttr(floorMt, 0);
    writeAttr(stepMt, COVERED_LAYER);
    writeAttr(platformCenterMt, COVERED_LAYER);
    writeAttr(platformRimMt, COVERED_LAYER);
    writeAttr(wallMt, COVERED_LAYER);

    for (const [mt, tiles] of opts.bgTiles ?? []) writeBg(mt, tiles);
    for (const [mt, attr] of opts.attrs ?? []) writeAttr(mt, attr);

    const gridIdx = mapPtr >>> 1;
    for (let i = 0; i < w * h; i++) views.u16[gridIdx + i] = floorMt;
    const setCell = (x: number, z: number, mt: number, col: number) => {
      views.u16[gridIdx + z * w + x] = (col << 10) | mt;
    };

    // North wall (row 1), 4x2 platform (x=1..4, z=2..3) with walkable south steps at (2,3) and (3,3).
    for (let x = 1; x <= 4; x++) setCell(x, 1, wallMt, 1);
    setCell(1, 2, platformRimMt, 1);
    setCell(2, 2, platformCenterMt, 1);
    setCell(3, 2, platformCenterMt, 1);
    setCell(4, 2, platformRimMt, 1);
    setCell(1, 3, platformRimMt, 1);
    setCell(2, 3, stepMt, 0);
    setCell(3, 3, stepMt, 0);
    setCell(4, 3, platformRimMt, 1);

    for (const extra of opts.extraTiles ?? []) setCell(extra.x, extra.z, extra.mt, extra.col);

    const atlas = makeSyntheticAtlas();
    fillTile(atlas, floorMt, rgba(200, 198, 206));
    fillTile(atlas, stepMt, rgba(110, 148, 210));
    fillTile(atlas, platformCenterMt, rgba(218, 178, 184));
    fillTile(atlas, platformRimMt, rgba(92, 132, 198));
    fillTile(atlas, wallMt, rgba(176, 168, 142));

    const tileset: TilesetInfo = {
      primaryPtr: 1,
      secondaryPtr: 2,
      primaryMetatiles,
      secondaryMetatiles,
      primaryAttrs,
      secondaryAttrs,
      primaryKey: 'building',
      secondaryKey: 'synthetic_indoor',
      outdoorRule: null,
      interiorRule: {
        floor: floorMt,
        walls: new Set(opts.walls ?? [wallMt]),
        props: new Map(opts.props ?? [[platformCenterMt, 1.13], [platformRimMt, 1.13]]),
      },
    };
    return { views, mapPtr, w, h, atlas, tileset, floorMt, stepMt, platformCenterMt, platformRimMt, wallMt };
  }

  function findBlockingFaceInCell(buf: Float32Array, count: number, stride: number, cx: number, cz: number, minHeight = 0.2): string | null {
    for (let i = 0; i < count; i += 3) {
      let yMax = -Infinity;
      let vertical = true;
      let insideX = true;
      let insideZ = true;
      let xMin = Infinity;
      let xMax = -Infinity;
      let zMin = Infinity;
      let zMax = -Infinity;
      const nx = buf[i * stride + 3];
      const nz = buf[i * stride + 5];
      for (let k = 0; k < 3; k++) {
        const o = (i + k) * stride;
        const x = buf[o];
        const y = buf[o + 1];
        const z = buf[o + 2];
        const ny = buf[o + 4];
        if (Math.abs(ny) > 0.2) vertical = false;
        if (x < cx - 0.01 || x > cx + 1.01) insideX = false;
        if (z < cz - 0.01 || z > cz + 1.01) insideZ = false;
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
        if (z < zMin) zMin = z;
        if (z > zMax) zMax = z;
        if (y > yMax) yMax = y;
      }
      if (!vertical || !insideX || !insideZ || yMax <= minHeight) continue;
      // Ignore vertical faces and shallow molding strips owned by adjacent neighbor cells facing INTO (cx, cz).
      if (zMax <= cz + 0.03 && nz > 0.5) continue;
      if (zMin >= cz + 0.97 && nz < -0.5) continue;
      if (xMax <= cx + 0.03 && nx > 0.5) continue;
      if (xMin >= cx + 0.97 && nx < -0.5) continue;
      return `cell=(${cx},${cz}) x=[${xMin.toFixed(3)},${xMax.toFixed(3)}] z=[${zMin.toFixed(3)},${zMax.toFixed(3)}] yMax=${yMax.toFixed(3)} n=(${nx.toFixed(2)},${nz.toFixed(2)})`;
    }
    return null;
  }

  function hasFloorQuadInCell(buf: Float32Array, count: number, stride: number, cx: number, cz: number): boolean {
    for (let i = 0; i < count; i += 6) {
      const o = i * stride;
      if (
        buf[o + 4] > 0.9 &&
        Math.abs(buf[o + 1]) < 1e-4 &&
        Math.abs(buf[o] - cx) < 1e-4 &&
        Math.abs(buf[o + stride] - (cx + 1)) < 1e-4 &&
        Math.abs(buf[o + 2] - (cz + 1)) < 1e-4 &&
        Math.abs(buf[o + stride * 2 + 2] - cz) < 1e-4
      ) {
        return true;
      }
    }
    return false;
  }

  it('flattens actor-occupied raised layer-1 indoor platform and matching rim tiles without touching back walls', () => {
    const fx = makeIndoorPlatformFixture();
    const actors = [
      { x: 2, z: 2, elevation: 0 },
      { x: 3, z: 2, elevation: 0 },
    ];

    // Without actors, the 1.13 prop slab still blocks the center cell (existing static behavior).
    const staticScene = buildVoxelScene(fx.views, fx.mapPtr, fx.w, fx.h, 8, fx.tileset, fx.atlas, null, null, null, true);
    expect(findBlockingFaceInCell(staticScene.stylized!.buffers.wall, staticScene.stylized!.counts.wall, STYLED_FLOATS, 2, 2)).not.toBeNull();
    expect(staticScene.minimap[2 * fx.w + 2]).toBe(1);

    // With adjacent ground-level actors, both stylized and fallback paths flatten all 6 solid platform tiles.
    for (const emitStylized of [true, false]) {
      const scene = buildVoxelScene(fx.views, fx.mapPtr, fx.w, fx.h, 8, fx.tileset, fx.atlas, null, null, null, emitStylized, actors);
      const floorBuf = emitStylized ? scene.stylized!.buffers.interiorFloor : scene.solid;
      const floorCount = emitStylized ? scene.stylized!.counts.interiorFloor : scene.solidCount;
      const wallBuf = emitStylized ? scene.stylized!.buffers.wall : scene.solid;
      const wallCount = emitStylized ? scene.stylized!.counts.wall : scene.solidCount;
      const stride = emitStylized ? STYLED_FLOATS : VERTEX_FLOATS;

      for (const [px, pz] of [[1, 2], [2, 2], [3, 2], [4, 2], [1, 3], [4, 3]]) {
        expect(scene.minimap[pz * fx.w + px]).toBe(0);
        expect(hasFloorQuadInCell(floorBuf, floorCount, stride, px, pz)).toBe(true);
        expect(findBlockingFaceInCell(wallBuf, wallCount, stride, px, pz)).toBeNull();
      }

      // Back wall cells (different layer-0 base) stay solid at full wall height.
      for (const wx of [1, 2, 3, 4]) {
        expect(scene.minimap[1 * fx.w + wx]).toBe(1);
      }
      expect(findBlockingFaceInCell(wallBuf, wallCount, stride, 2, 1, 1.8)).not.toBeNull();
    }
  });

  it('ignores elevated objects and preserves semantic props such as bookshelves', () => {
    const bookshelfMt = 0x240;
    const fx = makeIndoorPlatformFixture({
      extraTiles: [{ x: 2, z: 2, mt: bookshelfMt, col: 1 }],
      attrs: [[bookshelfMt, 0xe1]], // MB_BOOKSHELF
    });

    // Elevated object on (3, 2) must not flatten the cell.
    const elevScene = buildVoxelScene(
      fx.views,
      fx.mapPtr,
      fx.w,
      fx.h,
      8,
      fx.tileset,
      fx.atlas,
      null,
      null,
      null,
      true,
      [{ x: 3, z: 2, elevation: 8 }],
    );
    expect(elevScene.minimap[2 * fx.w + 3]).toBe(1);

    // Bookshelf cell (2, 2) keeps its prop classification even with an actor overlapping it.
    const propScene = buildVoxelScene(
      fx.views,
      fx.mapPtr,
      fx.w,
      fx.h,
      8,
      fx.tileset,
      fx.atlas,
      null,
      null,
      null,
      true,
      [{ x: 2, z: 2, elevation: 0 }],
    );
    expect(propScene.minimap[2 * fx.w + 2]).toBe(1);
    expect((propScene.propPlacements ?? []).some((p) => p.role === 'bookshelf' && p.cellX === 2 && p.cellZ === 2)).toBe(true);
  });

  it('flattens only the occupied tile for layer-0 solid cells and oversized shared-base regions', () => {
    // 1) Layer-0 solid cell occupied by a ground-level actor (e.g. behind a counter).
    const l0 = makeIndoorPlatformFixture({
      attrs: [[0x219, 0], [0x218, 0]],
    });
    const l0Scene = buildVoxelScene(
      l0.views,
      l0.mapPtr,
      l0.w,
      l0.h,
      8,
      l0.tileset,
      l0.atlas,
      null,
      null,
      null,
      true,
      [{ x: 2, z: 2, elevation: 0 }],
    );
    expect(l0Scene.minimap[2 * l0.w + 2]).toBe(0);
    expect(l0Scene.minimap[2 * l0.w + 1]).toBe(1);
    expect(l0Scene.minimap[2 * l0.w + 3]).toBe(1);

    // 2) Oversized (>24 cells) contiguous shared-base solid region flattens only the occupied cell.
    const bigExtras: Array<{ x: number; z: number; mt: number; col: number }> = [];
    for (let z = 2; z <= 6; z++) {
      for (let x = 1; x <= 6; x++) {
        bigExtras.push({ x, z, mt: 0x218, col: 1 });
      }
    }
    bigExtras.push({ x: 3, z: 2, mt: 0x219, col: 1 });
    bigExtras.push({ x: 3, z: 1, mt: 0x221, col: 0 });
    const big = makeIndoorPlatformFixture({ w: 8, h: 8, extraTiles: bigExtras });
    const bigScene = buildVoxelScene(
      big.views,
      big.mapPtr,
      big.w,
      big.h,
      8,
      big.tileset,
      big.atlas,
      null,
      null,
      null,
      true,
      [{ x: 3, z: 2, elevation: 0 }],
    );
    expect(bigScene.minimap[2 * big.w + 3]).toBe(0);
    expect(bigScene.minimap[2 * big.w + 2]).toBe(1);
    expect(bigScene.minimap[5 * big.w + 5]).toBe(1);
  });
});
