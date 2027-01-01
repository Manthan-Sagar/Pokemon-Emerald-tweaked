import {
  ATLAS_COLS,
  ATLAS_SIZE,
  getMetatileAttr,
  type DecodedAtlas,
  type TilesetInfo,
} from './voxelAtlas';
import {
  GENERAL_NARROW_TREES,
  GENERAL_OUTDOOR_RULE,
  GENERAL_SIGNS,
  GENERAL_SURFACE,
  GENERAL_TREE_ART,
} from './emeraldTilesetRules';
import {
  classifyPropBehavior,
  emitIndoorWallTrim,
  emitVoxelProp,
  resolveSurfaceY,
  type VoxelPropKind,
} from './voxelProps';
import {
  findMismatchedConnectionStripAt,
  isForeignAtlasMetatile,
  type SeamTilesetStrip,
} from './voxelConnections';
import {
  detectSlateportBeachProps,
  emitBeachLounger,
  emitBeachTowel,
  emitBeachUmbrella,
  isSlateportBeachPropTile,
  type BeachDetectionResult,
  type BeachPartRole,
  type BeachQuadSink,
  type BeachUmbrellaVariant,
} from './beachProps';
import {
  classifyIndoorColumnTile,
  detectIndoorColumnMask,
  emitIndoorColumn,
  getIndoorColumnRule,
  resolveIndoorColumnNeighbors,
  type IndoorColumnPartRole,
  type IndoorColumnQuadSink,
} from './indoorColumns';
import {
  ICE_MASK_BOULDER,
  ICE_MASK_EDGE,
  classifyIndoorIceTile,
  classifyWalkableIceTile,
  detectIndoorIceMask,
  emitIndoorIceBoulder,
  emitIndoorIceEdge,
  emitWalkableIceTile,
  getIndoorIceEdgeRole,
  getIndoorIceRule,
  getWalkableIceTint,
  resolveIndoorIceNeighbors,
  type IndoorIceKind,
  type IndoorIcePartRole,
  type IndoorIceQuadSink,
  type WalkableIceSink,
} from './indoorIceFeatures';
import type { StylizedSurfaceKey } from './stylizedMaterials';
import { emitFieldHorizon } from './fieldHorizon';
import { emitCoral, emitHullPlate, emitKelp } from './fieldReef';
import { emitPassage } from './fieldPassage';
import { deckStyle, fieldFloors, isBridgeShadow, resolveDecks, SPAN_HEIGHT, type Deck, type FieldFloors } from './fieldDecks';
import { emitDeck } from './fieldDeckGeometry';
import { emitTreehouse } from './fieldTreehouses';
import { emitIndoorFlight, indoorFlight } from './fieldStairs';
import { emitFurniture, locateFurniture } from './fieldFurniture';
import { emitFitting, fitting } from './fieldInteriors';
import { counter, displayProducts, retailCorner, servicePanel, shelf } from './fieldShops';
import { wallFrame } from './fieldGeometry';
import { identifyBuildings, type BuildingLot } from './fieldBuildings';
import { architecture, chimney, houseFront, publicBay, publicEntry, residential as homeStyle, roofFeature } from './fieldArchitecture';
import { board, outlook, publicAccent, publicStyle, publicWall } from './fieldPublicRooms';
import { emitMosaic, gate, hallPlan, hallWall, recordConsole } from './fieldHalls';
import { cliffBuilder, terrace } from './fieldCliffs';
import { BOULDER_FOAM, isSurfaceWater, waterTag } from './fieldSurface';
import { buildFieldRelief, fieldLiftAt, liftMesh, WATERFALL as MB_WATERFALL, type FieldRelief } from './fieldRelief';
import type { WasmMemoryViews } from './types';

// Interleaved vertex format: [x, y, z, nx, ny, nz, u, v, ao, wind]
export const VERTEX_FLOATS = 10;
// Stylized PBR vertex format: [x, y, z, nx, ny, nz, u, v, r, g, b]
export const STYLED_FLOATS = 11;

// Metatile behaviors (include/constants/metatile_behaviors.h)
const MB_SECRET_BASE_WALL = 0x01;
const MB_TALL_GRASS = 0x02;
const MB_LONG_GRASS = 0x03;
const MB_MOUNTAIN_TOP = 0x0c;
const MB_ASHGRASS = 0x24;
const MB_SEAWEED = 0x22;
const MB_SEAWEED_NO_SURFACING = 0x2a;
const MB_JUMP_EAST = 0x38;
const MB_JUMP_WEST = 0x39;
const MB_JUMP_NORTH = 0x3a;
const MB_JUMP_SOUTH = 0x3b;
const MB_JUMP_NORTHEAST = 0x3c;
const MB_JUMP_NORTHWEST = 0x3d;
const MB_JUMP_SOUTHEAST = 0x3e;
const MB_JUMP_SOUTHWEST = 0x3f;
const MB_NON_ANIMATED_DOOR = 0x60;
const MB_LADDER = 0x61;
const MB_EAST_ARROW_WARP = 0x62;
const MB_WEST_ARROW_WARP = 0x63;
const MB_NORTH_ARROW_WARP = 0x64;
const MB_SOUTH_ARROW_WARP = 0x65;
const MB_ANIMATED_DOOR = 0x69;
const MB_UP_ESCALATOR = 0x6a;
const MB_DOWN_ESCALATOR = 0x6b;
const MB_WATER_DOOR = 0x6c;
const MB_WATER_SOUTH_ARROW_WARP = 0x6d;
const MB_BRIDGE_OVER_OCEAN = 0x70;
const MB_FORTREE_BRIDGE = 0x78;
const MB_BIKE_BRIDGE_OVER_BARRIER = 0x7f;
const MB_REGION_MAP = 0x85;
const MB_CLOSED_SOOTOPOLIS_DOOR = 0x8b;
const MB_TRICK_HOUSE_PUZZLE_DOOR = 0x8c;
const MB_PETALBURG_GYM_DOOR = 0x8d;
const MB_SKY_PILLAR_CLOSED_DOOR = 0xea;

export type CellKind =
  | 'floor'
  | 'water'
  | 'grass'
  | 'longGrass'
  | 'flower'
  | 'door'
  | 'warp'
  | 'tree'
  | 'treePart'
  | 'shrub'
  | 'hedge'
  | 'fence'
  | 'lantern'
  | 'sign'
  | 'rock'
  | 'seaRock'
  | 'cliff'
  | 'ledge'
  | 'roof'
  | 'wall'
  | 'indoorWall'
  | 'prop'
  | 'truck';

export interface SceneCell {
  mt: number;
  col: number;
  beh: number;
  elev: number;
  surfaceY: number;
  kind: CellKind;
  floorMt: number;
  propHeight: number;
  propKind: VoxelPropKind | null;
  buildingId: number;
  isWater: boolean;
  isDoor: boolean;
  isSolid: boolean;
  isBridgeDeck: boolean;
  deck?: Deck;
  overWater?: boolean;
  treehouse?: boolean;
  fitting?: ReturnType<typeof fitting>;
}

export type HybridPropRole =
  | 'treeOak'
  | 'treeDetailed'
  | 'treePine'
  | 'treePalm'
  | 'bush'
  | 'hedge'
  | 'grass'
  | 'flowerRed'
  | 'flowerYellow'
  | 'rock'
  | 'cactus'
  | 'sign'
  | 'fence'
  | 'lantern'
  | 'bookshelf'
  | 'pc'
  | 'tv'
  | 'counter'
  | 'vase'
  | 'trashCan'
  | 'crate'
  | 'pottedPlant';

export interface PropPlacement {
  role: HybridPropRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  height: number;
  cellX: number;
  cellZ: number;
}

export interface StylizedSurfaceBuffers {
  buffers: Record<StylizedSurfaceKey, Float32Array>;
  counts: Record<StylizedSurfaceKey, number>;
}

export interface IndoorActorCell {
  readonly x: number;
  readonly z: number;
  readonly elevation: number;
}

export interface BuiltVoxelScene {
  solid: Float32Array;
  solidCount: number;
  cutout: Float32Array;
  cutoutCount: number;
  water: Float32Array;
  waterCount: number;
  shadows: Float32Array; // [cx, y, cz, rx, rz, alpha] * count -> actually vertex buffer!
  shadowsCount: number;
  minimap: Uint8Array; // w * h: 0=floor,1=wall/cliff,2=water,3=tree,4=building,5=door,6=grass
  width: number;
  height: number;
  ceilColor: [number, number, number];
  residential?: boolean;
  ceremonial?: boolean;
  isOutdoor: boolean;
  isCave: boolean;
  isUnderwater: boolean;
  propPlacements?: PropPlacement[];
  relief?: FieldRelief;
  floors?: FieldFloors;
  stylized?: StylizedSurfaceBuffers;
}

const srgbToLinear = (c255: number): number => {
  const s = Math.max(0, Math.min(1, c255 / 255));
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

// Equal contribution per tile, independent of the diagonal used to triangulate
// each quad. Skip blades, cliff faces and raised borders sharing the buffer.
export function blendMeadowCorners(data: Float32Array, width: number, quads: number[]): void {
  const stride = STYLED_FLOATS;
  const corners = new Map<number, Map<number, number[]>>();
  for (const i of quads) {
    const height = data[i+1];
    let layer = corners.get(height);
    if (!layer) corners.set(height, layer = new Map());
    for (const index of [0,1,2,5]) {
      const o = i + index * stride;
      const key = data[o+2]*(width+1)+data[o];
      let group = layer.get(key);
      if (!group) layer.set(key, group = []);
      group.push(o+8);
    }
  }
  for (const layer of corners.values()) for (const group of layer.values()) {
    if (group.length < 2) continue;
    for (let channel=0; channel<3; channel++) {
      let sum = 0;
      for (const o of group) sum += data[o+channel];
      for (const o of group) data[o+channel] = sum/group.length;
    }
  }
  for (const i of quads) {
    data.copyWithin(i+3*stride+8,i+8,i+11);
    data.copyWithin(i+4*stride+8,i+2*stride+8,i+2*stride+11);
  }
}

class StyledBuf {
  data: Float32Array;
  len = 0;

  constructor(initialVerts = 2048) {
    this.data = new Float32Array(initialVerts * STYLED_FLOATS);
  }

  private ensure(extraVerts: number): void {
    const need = this.len + extraVerts * STYLED_FLOATS;
    if (need <= this.data.length) return;
    let cap = this.data.length;
    while (cap < need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.data);
    this.data = next;
  }

  vert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
    r: number, g: number, b: number,
  ): void {
    this.ensure(1);
    const d = this.data;
    let i = this.len;
    d[i++] = x; d[i++] = y; d[i++] = z;
    d[i++] = nx; d[i++] = ny; d[i++] = nz;
    d[i++] = u; d[i++] = v;
    d[i++] = r; d[i++] = g; d[i++] = b;
    this.len = i;
  }

  quad(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    x3: number, y3: number, z3: number, ao3: number,
    nx: number, ny: number, nz: number,
    lr: number, lg: number, lb: number,
    uvScale: number,
  ): void {
    const uvOf = (x: number, y: number, z: number): [number, number] =>
      Math.abs(ny) > 0.6
        ? [x * uvScale, z * uvScale]
        : Math.abs(nz) > 0.6
          ? [x * uvScale, y * uvScale]
          : [z * uvScale, y * uvScale];
    const [u0, v0] = uvOf(x0, y0, z0);
    const [u1, v1] = uvOf(x1, y1, z1);
    const [u2, v2] = uvOf(x2, y2, z2);
    const [u3, v3] = uvOf(x3, y3, z3);
    this.ensure(6);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, lr * ao0, lg * ao0, lb * ao0);
    this.vert(x1, y1, z1, nx, ny, nz, u1, v1, lr * ao1, lg * ao1, lb * ao1);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, lr * ao2, lg * ao2, lb * ao2);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, lr * ao0, lg * ao0, lb * ao0);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, lr * ao2, lg * ao2, lb * ao2);
    this.vert(x3, y3, z3, nx, ny, nz, u3, v3, lr * ao3, lg * ao3, lb * ao3);
  }

  tri(
    x0: number, y0: number, z0: number, ao0: number,
    x1: number, y1: number, z1: number, ao1: number,
    x2: number, y2: number, z2: number, ao2: number,
    nx: number, ny: number, nz: number,
    lr: number, lg: number, lb: number,
    uvScale: number,
  ): void {
    const uvOf = (x: number, y: number, z: number): [number, number] =>
      Math.abs(ny) > 0.6
        ? [x * uvScale, z * uvScale]
        : Math.abs(nz) > 0.6
          ? [x * uvScale, y * uvScale]
          : [z * uvScale, y * uvScale];
    const [u0, v0] = uvOf(x0, y0, z0);
    const [u1, v1] = uvOf(x1, y1, z1);
    const [u2, v2] = uvOf(x2, y2, z2);
    this.ensure(3);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, lr * ao0, lg * ao0, lb * ao0);
    this.vert(x1, y1, z1, nx, ny, nz, u1, v1, lr * ao1, lg * ao1, lb * ao1);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, lr * ao2, lg * ao2, lb * ao2);
  }

  finish(): { buf: Float32Array; count: number } {
    return {
      buf: this.data.subarray(0, this.len),
      count: this.len / STYLED_FLOATS,
    };
  }
}

type Paint = [number, number, number];
type FacadePoint = [number, number, number];

// Project a box from the plane of a facade. Its rear face is buried in the
// building, so it has five visible faces regardless of the wall orientation.
function facadeBox(buf: StyledBuf, cx: number, cz: number, nx: number, nz: number,
  left: number, right: number, y0: number, y1: number, depth: number, tint: Paint): void {
  const p = (u: number, y: number, d: number): FacadePoint => [cx + nz * u + nx * d, y, cz - nx * u + nz * d];
  const a = p(left, y0, depth), b = p(right, y0, depth), c = p(right, y1, depth), d = p(left, y1, depth);
  const e = p(left, y0, 0), f = p(right, y0, 0), g = p(right, y1, 0), h = p(left, y1, 0);
  buf.quad(...a, 0.72, ...b, 0.72, ...c, 1, ...d, 1, nx, 0, nz, ...tint, 0);
  buf.quad(...d, 1, ...c, 1, ...g, 0.76, ...h, 0.76, 0, 1, 0, ...tint, 0);
  buf.quad(...e, 0.45, ...f, 0.45, ...b, 0.65, ...a, 0.65, 0, -1, 0, ...tint, 0);
  buf.quad(...e, 0.56, ...a, 0.77, ...d, 0.88, ...h, 0.72, -nz, 0, nx, ...tint, 0);
  buf.quad(...b, 0.77, ...f, 0.56, ...g, 0.72, ...c, 0.88, nz, 0, -nx, ...tint, 0);
}

// The four solid quadrants of a lounge table share one frame. The seats
// around it are walkable and remain outside this footprint.
function loungePiece(mt: number): 'table' | 'fern' | null {
  if (mt === 0x266) return 'fern';
  return [0x23d, 0x23e, 0x245, 0x246].includes(mt) ? 'table' : null;
}

function emitLoungePiece(buf: StyledBuf, x: number, y: number, z: number, mt: number): void {
  const box = (cx: number, cz: number, w: number, d: number, base: number, top: number, color: Paint) => {
    for (const side of [1,-1]) {
      facadeBox(buf,x+cx,z+cz,0,side,-w/2,w/2,y+base,y+top,d/2,color);
    }
  };
  if (loungePiece(mt) === 'fern') {
    box(0.5,0.5,0.46,0.46,0,0.37,[0.51,0.16,0.07]);
    box(0.5,0.5,0.55,0.55,0.32,0.41,[0.89,0.36,0.12]);
    box(0.5,0.5,0.46,0.46,0.41,0.42,[0.12,0.052,0.03]);
    for (let i=0;i<15;i++) {
      const a = i*2.4, dx = Math.cos(a), dz = Math.sin(a);
      const reach = 0.43-i*0.018, height = 0.74+i*0.034;
      const point = (r: number, h: number, s: number): FacadePoint =>
        [x+0.5+dx*r-dz*s,y+h,z+0.5+dz*r+dx*s];
      for (const side of [-1,1]) {
        buf.quad(...point(0,0.41,0),0.32,...point(reach*0.62,height,0.095*side),0.86,
          ...point(reach,height-0.19+0.018*i,0),1.15,...point(reach*0.62,height,-0.095*side),0.92,
          dx*0.8*side,0.6,dz*0.8*side,0.12+0.02*(i%4),0.56,0.095,0);
      }
    }
    return;
  }
  const east = mt === 0x23e || mt === 0x246, south = mt >= 0x245;
  const cx = east ? 0.45 : 0.55, cz = south ? 0.45 : 0.55;
  box(east?0.7:0.3,south?0.7:0.3,0.13,0.13,0,0.53,[0.29,0.12,0.055]);
  box(cx,cz,0.9,0.9,0.48,0.56,[0.37,0.16,0.055]);
  box(cx,cz,0.9,0.9,0.56,0.595,[0.95,0.65,0.27]);
  box(east?0.4:0.6,south?0.4:0.6,0.8,0.8,0.595,0.605,[0.19,0.59,0.59]);
}

function emitFlowerBox(buf: StyledBuf, cx: number, cz: number, nx: number, nz: number): void {
  facadeBox(buf, cx, cz, nx, nz, -0.32, 0.32, 0.31, 0.45, 0.155, [0.58, 0.20, 0.085]);
  facadeBox(buf, cx, cz, nx, nz, -0.345, 0.345, 0.425, 0.47, 0.18, [0.92, 0.4, 0.16]);
  const p = (u: number, y: number, d: number): FacadePoint => [cx + nz * u + nx * d, y, cz - nx * u + nz * d];
  for (let i = -4; i <= 4; i++) {
    const u = i * 0.068;
    const y = 0.55 + 0.045 * Math.cos(i * 2.3);
    const d = 0.14 + 0.028 * Math.sin(i * 2);
    for (const side of [-1, 1]) {
      const leaf = u + side * 0.078;
      buf.quad(...p(u, 0.465, d), 0.38, ...p(u + 0.047, 0.508, d + 0.025), 0.78,
        ...p(leaf, y + 0.005, d + 0.055), 1.1, ...p(u - 0.047, 0.508, d + 0.025), 0.74,
        nx, 0, nz, 0.24, 0.69, 0.07, 0);
    }
    if (i % 2) continue;
    const petal: Paint = i === 0 ? [1, 0.78, 0.14] : i % 4 ? [1, 0.95, 0.78] : [1, 0.11, 0.22];
    for (let j = 0; j < 5; j++) {
      const a = j * Math.PI * 0.4;
      const x = u + Math.cos(a) * 0.029, h = y + Math.sin(a) * 0.029;
      const z = d + 0.063 + j * 0.001;
      buf.quad(...p(x, h - 0.029, z), 0.8, ...p(x + 0.026, h, z), 1,
        ...p(x, h + 0.029, z), 1.15, ...p(x - 0.026, h, z), 1, nx, 0, nz, ...petal, 0);
    }
    buf.quad(...p(u, y - 0.021, d + 0.072), 1, ...p(u + 0.022, y, d + 0.072), 1,
      ...p(u, y + 0.021, d + 0.072), 1, ...p(u - 0.022, y, d + 0.072), 1, nx, 0, nz, 1, 0.53, 0.05, 0);
  }
}

// A handful of folded blades keeps ground cover readable at walking height.
// Each side has its own winding since the terrain material culls back faces.
function emitMeadowTuft(buf: StyledBuf, x: number, y: number, z: number, scale: number, angle: number): void {
  for (let i = 0; i < 4; i++) {
    const a = angle + i * 2.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = scale * (0.062 + i * 0.015), width = scale * 0.023;
    const cx = x + dx * width, cz = z + dz * width;
    const tip = 0.11 * scale - h * 0.4;
    const tx = cx + dx * tip, tz = cz + dz * tip;
    for (const side of [-1, 1]) {
      const rx = dz * width * side, rz = -dx * width * side;
      buf.tri(cx + rx, y, cz + rz, 0.43, cx - rx, y, cz - rz, 0.43, tx, y + h, tz, 1.3,
        -side * dx * 0.6, 0.8, -side * dz * 0.6, 0.28, 0.76, 0.081, 0.36);
    }
  }
}

// Low polygon crowns for the distant tree line. Bake them into the terrain
// buffer, avoiding hundreds of high-detail trees and additional shadow passes.
function emitDistantGrove(buf: StyledBuf, x: number, y: number, z: number, size: number, seed: number) {
  const angle = seed * 23.6;
  const crown = (cx: number, cz: number, radius: number, height: number, phase: number) => {
    type Leaf = Parameters<StyledBuf['vert']>;
    const warmth = 0.5 + 0.5 * Math.sin(phase * 5);
    const peak: Leaf = [cx, y + height, cz, 0, 1, 0, 0, 0, 0.18 + warmth * 0.12, 0.48, 0.16];
    // Smooth normals are shared between facets. Roll the shoulders off before
    // the crown so overlapping bushes don't read as a line of straight walls.
    const ring = (r: number, h: number, ny: number, tint: Paint, twist: number): Leaf[] => {
      const side = Math.sqrt(1 - ny * ny);
      return Array.from({ length: 6 }, (_, i) => {
        const a = phase + i * Math.PI / 3 + twist;
        const dx = Math.cos(a), dz = Math.sin(a);
        const span = radius * r * (1 + 0.12 * Math.sin(a * 3 + phase));
        return [cx + span * dx, y + height * (h + 0.05 * Math.cos(a * 2)), cz + span * dz,
          side * dx, ny, side * dz, 0, 0, ...tint];
      });
    };
    const base = ring(0.85, -0.43, -0.28, [0.035, 0.10, 0.095], 0);
    const waist = ring(1, 0.38, 0.08, [0.063, 0.23, 0.115], 0);
    const rim = ring(0.69, 0.83, 0.70, [0.116 + warmth * 0.09, 0.34 + warmth * 0.08, 0.14], 0.32);
    const tri = (a: Leaf, b: Leaf, c: Leaf) => { buf.vert(...a); buf.vert(...b); buf.vert(...c); };
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      tri(base[j], base[i], waist[i]);
      tri(base[j], waist[i], waist[j]);
      tri(waist[j], waist[i], rim[i]);
      tri(waist[j], rim[i], rim[j]);
      tri(rim[j], rim[i], peak);
    }
  };
  crown(x, z, size * 1.08, size * (1.02 + 0.18 * Math.cos(angle)), angle);
  crown(x + size * Math.cos(angle), z + size * Math.sin(angle), size * 0.79, size * 0.66, angle + 1.5);
}

// Align the trim and handles with the warp direction, including wide exits.
function emitRoomBay(
  buf: StyledBuf, cx: number, cz: number, nx: number, nz: number,
  kind: 'exit' | 'window' | 'shelf', accent: Paint, join: -1 | 0 | 1 = 0,
): void {
  const box = (l: number, r: number, y: number, top: number, d: number, color: Paint) =>
    facadeBox(buf, cx, cz, nx, nz, l, r, y, top, d, color);
  const oak: Paint = [0.41, 0.18, 0.073];
  const trim: Paint = [0.97, 0.86, 0.66];
  if (kind === 'exit') {
    const left = join === -1, right = join === 1;
    box(left ? -0.5 : -0.49, right ? 0.5 : 0.49, 0, 1.76, 0.052, oak);
    box(left ? -0.5 : -0.44, right ? 0.5 : 0.44, 0, 1.69, 0.061, trim);
    box(left ? -0.49 : -0.39, right ? 0.49 : 0.39, 0, 1.64, 0.07, accent);
    box(-0.32, 0.32, 0.1, 0.65, 0.078, oak);
    box(-0.29, 0.29, 0.14, 0.61, 0.084, accent);
    box(-0.33, 0.33, 0.88, 1.54, 0.078, trim);
    box(-0.295, 0.295, 0.92, 1.50, 0.085, [0.34, 0.78, 0.97]);
    box(-0.016, 0.016, 0.92, 1.5, 0.091, trim);
    box(-0.30, 0.30, 1.28, 1.31, 0.092, trim);
    const handle = join ? join * 0.385 : 0.29;
    box(handle - 0.04, handle + 0.04, 0.71, 0.79, 0.135, [1, 0.62, 0.08]);
    box(left ? -0.5 : -0.48, right ? 0.5 : 0.48, 0, 0.032, 0.165, oak);
    return;
  }
  if (kind === 'shelf') {
    box(-0.39, 0.39, 0.96, 1.01, 0.15, oak);
    const bindings: Paint[] = [accent, [0.76, 0.27, 0.13], [0.16, 0.35, 0.5], trim];
    for (let i = 0; i < 6; i++) {
      const u = -0.32 + i * 0.065;
      const top = 1.18 + (i * 7 % 5) * 0.021;
      box(u, u + 0.06, 1.01, top, 0.10, bindings[i % bindings.length]);
      box(u + 0.005, u + 0.055, top - 0.043, top - 0.033, 0.105, trim);
    }
    box(0.14, 0.31, 1.01, 1.14, 0.12, [0.8, 0.31, 0.15]);
    box(0.12, 0.33, 1.12, 1.16, 0.14, trim);
    for (const side of [-1, 0, 1]) {
      const u = 0.225 + side * 0.069;
      const v = 1.34 - Math.abs(side) * 0.064;
      const p = (a: number, y: number): FacadePoint => [cx + nz * a + nx * 0.08, y, cz - nx * a + nz * 0.08];
      buf.tri(...p(0.16, 1.16), 0.5, ...p(0.29, 1.16), 0.5, ...p(u + side * 0.09, v), 1.3,
        nx, 0, nz, 0.14, 0.48, 0.14, 0);
    }
    return;
  }
  outlook(buf,wallFrame(cx,0,cz,nx,nz),cx+cz,accent,true);
}

function emitPorch(buf: StyledBuf, cx: number, z: number, paint: Paint): void {
  const box = (l: number, r: number, y: number, top: number, depth: number, color: Paint) =>
    facadeBox(buf, cx, z, 0, 1, l, r, y, top, depth, color);
  const beam: Paint = [0.31, 0.14, 0.07];
  const cream: Paint = [1, 0.91, 0.68];
  box(-0.41, 0.41, 0, 1.26, 0.025, beam);
  box(-0.335, 0.335, 0, 1.19, 0.038, [0.60, 0.29, 0.10]);
  for (const x of [-0.26, 0, 0.26]) {
    box(x - 0.012, x + 0.012, 0.05, 0.55, 0.048, beam);
  }
  box(-0.30, 0.30, 0.56, 1.12, 0.05, beam);
  box(-0.265, 0.265, 0.60, 1.08, 0.06, [0.19, 0.62, 0.86]);
  box(-0.015, 0.015, 0.58, 1.09, 0.068, cream);
  box(-0.28, 0.28, 0.85, 0.88, 0.07, cream);
  box(0.225, 0.29, 0.44, 0.505, 0.105, [1, 0.68, 0.12]);
  box(-0.48, 0.48, 0, 0.045, 0.29, [0.58, 0.51, 0.41]);
  box(-0.53, 0.53, 1.24, 1.31, 0.25, cream);
  box(-0.55, 0.55, 1.31, 1.395, 0.28, paint);
}

// Build in facade coordinates. A fixed UV keeps siding seams off the glass.
function emitBayWindow(buf: StyledBuf, cx: number, cz: number, nx: number, nz: number): void {
  type Tint = [number, number, number];
  const dark: Tint = [0.046, 0.084, 0.115];
  const ivory: Tint = [0.94, 0.87, 0.69];
  const point = (u: number, y: number, d: number): [number, number, number] =>
    [cx + nz * u + nx * d, y, cz - nx * u + nz * d];
  const face = (left: number, right: number, bottom: number, top: number, depth: number,
    tint: Tint, low = 0.78, high = 1, skew = 0) => {
    buf.quad(...point(left, bottom, depth), low, ...point(right, bottom, depth), low,
      ...point(right + skew, top, depth), high, ...point(left + skew, top, depth), high,
      nx, 0, nz, ...tint, 0);
  };
  face(-0.30, 0.30, 0.51, 1.15, 0.012, dark);
  face(-0.28, 0.28, 0.54, 1.13, 0.018, ivory);
  face(-0.25, 0.25, 0.575, 1.095, 0.022, dark);
  face(-0.23, 0.23, 0.595, 1.075, 0.026, [0.20, 0.65, 0.91], 0.38, 1.18);
  face(-0.23, -0.17, 0.77, 1.075, 0.029, [0.52, 0.88, 1], 0.5, 1.2, 0.20);
  face(0.02, 0.05, 0.66, 0.93, 0.029, [0.43, 0.78, 0.96], 0.5, 1.05, 0.18);
  face(-0.012, 0.012, 0.585, 1.08, 0.034, dark);
  face(-0.24, 0.24, 0.89, 0.915, 0.035, dark);
  // Project the sill with a closed top and end caps, visible from either approach.
  face(-0.34, 0.34, 0.48, 0.55, 0.095, ivory, 0.5, 0.85);
  buf.quad(...point(-0.34, 0.55, 0.095), 1, ...point(0.34, 0.55, 0.095), 1,
    ...point(0.34, 0.55, 0), 0.72, ...point(-0.34, 0.55, 0), 0.72, 0, 1, 0, ...ivory, 0);
  for (const sign of [-1, 1]) {
    const u = sign * 0.34, near = sign > 0 ? 0.095 : 0, far = 0.095 - near;
    buf.quad(...point(u, 0.48, near), 0.44, ...point(u, 0.48, far), 0.44,
      ...point(u, 0.55, far), 0.75, ...point(u, 0.55, near), 0.75,
      sign * nz, 0, -sign * nx, ...ivory, 0);
  }
  emitFlowerBox(buf, cx, cz, nx, nz);
}

// Empty space between rooms often uses a black tile. Give the exposed side
// a skirting board, wainscot and picture rail, all inside the wall footprint.
function emitPanelWall(
  buf: StyledBuf, x0: number, z0: number, x1: number, z1: number,
  nx: number, nz: number, height: number, plaster: [number, number, number],
): void {
  const band = (bottom: number, top: number, low: number, high: number, wood = false) => {
    const [r, g, b] = plaster;
    buf.quad(
      x0, bottom * height, z0, low, x1, bottom * height, z1, low,
      x1, top * height, z1, high, x0, top * height, z0, high,
      nx, 0, nz, r, g * (wood ? 0.75 : 1), b * (wood ? 0.58 : 1), 0.4,
    );
  };
  band(0, 0.065, 0.12, 0.29, true);
  band(0.065, 0.35, 0.39, 0.56, true);
  band(0.35, 0.38, 0.22, 0.42, true);
  band(0.38, 0.39, 0.73, 0.9, true);
  band(0.39, 0.94, 1, 0.78);
  band(0.94, 1, 0.6, 0.33, true);
}

// Preserve the tile perimeter so adjacent faces still meet at bends. The
// inset's uneven corners break up long flat runs without narrowing the lane
// by more than 15 cm on either side.
function emitRockFace(
  buf: StyledBuf, x0: number, z0: number, x1: number, z1: number,
  nx: number, nz: number, height: number, tint: [number, number, number],
): void {
  const dx = x1 - x0, dz = z1 - z0;
  const seed = Math.sin(x0 * 24.37 + z0 * 53.11 + nx * 5 + nz * 7) * 43758.5453;
  const t = seed - Math.floor(seed);
  const depth = 0.075 + t * 0.075;
  const [r, g, b] = tint;
  type Corner = [number, number, number, number];
  const point = (along: number, y: number, d: number, ao: number): Corner =>
    [x0 + dx * along + nx * d, height * y, z0 + dz * along + nz * d, ao];
  const a = point(0, 0, 0, 0.48), b0 = point(1, 0, 0, 0.48);
  const c = point(1, 1, 0, 0.58), d = point(0, 1, 0, 0.58);
  const p = point(0.14 + t * 0.12, 0.09 + t * 0.11, depth, 0.91);
  const q = point(0.76 + t * 0.1, 0.18 - t * 0.1, depth, 0.91);
  const s = point(0.84 - t * 0.1, 0.71 + t * 0.19, depth, 1.08);
  const u = point(0.12 + t * 0.09, 0.87 - t * 0.12, depth, 1.08);
  const face = (v0: Corner, v1: Corner, v2: Corner, v3: Corner) => {
    const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
    const bx = v3[0] - v0[0], by = v3[1] - v0[1], bz = v3[2] - v0[2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const len = Math.hypot(x, y, z);
    buf.quad(...v0, ...v1, ...v2, ...v3, x / len, y / len, z / len, r, g, b, 0.52);
  };
  face(a, b0, q, p);
  face(b0, c, s, q);
  face(c, d, u, s);
  face(d, a, p, u);
  face(p, q, s, u);
}

class MeshBuf {
  data: Float32Array;
  len = 0;

  constructor(initialVerts = 4096) {
    this.data = new Float32Array(initialVerts * VERTEX_FLOATS);
  }

  private ensure(extraVerts: number): void {
    const need = this.len + extraVerts * VERTEX_FLOATS;
    if (need <= this.data.length) return;
    let cap = this.data.length;
    while (cap < need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.data);
    this.data = next;
  }

  vert(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    ao: number,
    wind: number,
  ): void {
    this.ensure(1);
    const d = this.data;
    let i = this.len;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = nx;
    d[i++] = ny;
    d[i++] = nz;
    d[i++] = u;
    d[i++] = v;
    d[i++] = ao;
    d[i++] = wind;
    this.len = i;
  }

  quad(
    x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
    x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
    x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
    x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
    nx: number, ny: number, nz: number,
  ): void {
    this.ensure(6);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, w1);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
    this.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
    this.vert(x3, y3, z3, nx, ny, nz, u3, v3, ao3, w3);
  }

  finish(): { buf: Float32Array; count: number } {
    return {
      buf: this.data.subarray(0, this.len),
      count: this.len / VERTEX_FLOATS,
    };
  }
}

function mtUv(mt: number): [number, number, number, number] {
  const safe = mt & 0x3ff;
  const col = safe & (ATLAS_COLS - 1);
  const row = safe >> 5;
  const eps = 0.04 / ATLAS_SIZE;
  const step = 16 / ATLAS_SIZE;
  return [
    col * step + eps,
    row * step + eps,
    (col + 1) * step - eps,
    (row + 1) * step - eps,
  ];
}

function pxUv(mt: number, px: number, py: number): [number, number, number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  const eps = 0.05 / ATLAS_SIZE;
  return [
    (ox + px) / ATLAS_SIZE + eps,
    (oy + py) / ATLAS_SIZE + eps,
    (ox + px + 1) / ATLAS_SIZE - eps,
    (oy + py + 1) / ATLAS_SIZE - eps,
  ];
}

function sampleTileStats(
  atlas: DecodedAtlas,
  mt: number,
  useOver = false,
): { r: number; g: number; b: number; greenness: number; blueness: number; opaqueCount: number; flat: boolean } {
  const src = useOver ? atlas.over : atlas.composite;
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  const center = src[(oy + 8) * ATLAS_SIZE + ox + 8];
  let centerCount = 0;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = src[row + px];
      const a = (c >>> 24) & 0xff;
      if (a < 128) continue;
      if (c === center) centerCount++;
      sr += c & 0xff;
      sg += (c >> 8) & 0xff;
      sb += (c >> 16) & 0xff;
      n++;
    }
  }
  if (n === 0) return { r: 100, g: 160, b: 90, greenness: 0, blueness: 0, opaqueCount: 0, flat: true };
  const r = sr / n;
  const g = sg / n;
  const b = sb / n;
  return {
    r,
    g,
    b,
    greenness: g - Math.max(r, b),
    blueness: b - Math.max(r, g * 0.85),
    opaqueCount: n,
    flat: centerCount >= 224,
  };
}

function readGrid(views: WasmMemoryViews, ptr: number, w: number, h: number, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= w || z >= h || ptr === 0) return 0x03ff;
  const idx = (ptr >>> 1) + z * w + x;
  return idx < views.u16.length ? views.u16[idx] : 0x03ff;
}

function isDoorBeh(b: number): boolean {
  return (
    b === MB_ANIMATED_DOOR ||
    b === MB_NON_ANIMATED_DOOR ||
    b === MB_WATER_DOOR ||
    b === MB_CLOSED_SOOTOPOLIS_DOOR ||
    b === MB_TRICK_HOUSE_PUZZLE_DOOR ||
    b === MB_PETALBURG_GYM_DOOR ||
    b === MB_SKY_PILLAR_CLOSED_DOOR
  );
}

function isWarpBeh(b: number): boolean {
  return (
    isDoorBeh(b) ||
    b === MB_EAST_ARROW_WARP ||
    b === MB_WEST_ARROW_WARP ||
    b === MB_NORTH_ARROW_WARP ||
    b === MB_SOUTH_ARROW_WARP ||
    b === MB_WATER_SOUTH_ARROW_WARP ||
    b === MB_LADDER ||
    b === MB_UP_ESCALATOR ||
    b === MB_DOWN_ESCALATOR
  );
}

function isBridgeBehavior(b: number): boolean {
  return b === MB_BRIDGE_OVER_OCEAN || b === MB_FORTREE_BRIDGE || b === MB_BIKE_BRIDGE_OVER_BARRIER;
}

const PROP_UV_HELPER = { mtUv, pxUv };

// Emit a backlit daylight doorway/opening frame for interior arrow warps and cave exits
function addExitAperture(
  solid: MeshBuf,
  x: number, yBase: number, z: number,
  wallH: number,
  side: 'east' | 'west' | 'north' | 'south',
  glowUv: [number, number],
  trimUv: [number, number],
): void {
  const [gu, gv] = glowUv;
  const [tu, tv] = trimUv;
  const doorH = wallH * 0.86;
  const inset = 0.08;
  const frameT = 0.07;

  if (side === 'east') {
    const faceX = x + 0.96;
    solid.quad(faceX, yBase, z + 1 - inset, gu, gv, 1.35, 0, faceX, yBase, z + inset, gu, gv, 1.35, 0, faceX, yBase + doorH, z + inset, gu, gv, 1.55, 0, faceX, yBase + doorH, z + 1 - inset, gu, gv, 1.55, 0, -1, 0, 0);
    addSolidTrimStrip(solid, faceX - 0.03, yBase + doorH, z + inset - frameT, faceX + 0.02, yBase + wallH, z + 1 - inset + frameT, tu, tv, 0.72, 0.86);
    addSolidTrimStrip(solid, faceX - 0.03, yBase, z + inset - frameT, faceX + 0.02, yBase + doorH, z + inset, tu, tv, 0.68, 0.82);
    addSolidTrimStrip(solid, faceX - 0.03, yBase, z + 1 - inset, faceX + 0.02, yBase + doorH, z + 1 - inset + frameT, tu, tv, 0.68, 0.82);
  } else if (side === 'west') {
    const faceX = x + 0.04;
    solid.quad(faceX, yBase, z + inset, gu, gv, 1.35, 0, faceX, yBase, z + 1 - inset, gu, gv, 1.35, 0, faceX, yBase + doorH, z + 1 - inset, gu, gv, 1.55, 0, faceX, yBase + doorH, z + inset, gu, gv, 1.55, 0, 1, 0, 0);
    addSolidTrimStrip(solid, faceX - 0.02, yBase + doorH, z + inset - frameT, faceX + 0.03, yBase + wallH, z + 1 - inset + frameT, tu, tv, 0.72, 0.86);
    addSolidTrimStrip(solid, faceX - 0.02, yBase, z + inset - frameT, faceX + 0.03, yBase + doorH, z + inset, tu, tv, 0.68, 0.82);
    addSolidTrimStrip(solid, faceX - 0.02, yBase, z + 1 - inset, faceX + 0.03, yBase + doorH, z + 1 - inset + frameT, tu, tv, 0.68, 0.82);
  } else if (side === 'south') {
    const faceZ = z + 0.96;
    solid.quad(x + inset, yBase, faceZ, gu, gv, 1.35, 0, x + 1 - inset, yBase, faceZ, gu, gv, 1.35, 0, x + 1 - inset, yBase + doorH, faceZ, gu, gv, 1.55, 0, x + inset, yBase + doorH, faceZ, gu, gv, 1.55, 0, 0, 0, -1);
    addSolidTrimStrip(solid, x + inset - frameT, yBase + doorH, faceZ - 0.03, x + 1 - inset + frameT, yBase + wallH, faceZ + 0.02, tu, tv, 0.72, 0.86);
    addSolidTrimStrip(solid, x + inset - frameT, yBase, faceZ - 0.03, x + inset, yBase + doorH, faceZ + 0.02, tu, tv, 0.68, 0.82);
    addSolidTrimStrip(solid, x + 1 - inset, yBase, faceZ - 0.03, x + 1 - inset + frameT, yBase + doorH, faceZ + 0.02, tu, tv, 0.68, 0.82);
  } else {
    const faceZ = z + 0.04;
    solid.quad(x + 1 - inset, yBase, faceZ, gu, gv, 1.35, 0, x + inset, yBase, faceZ, gu, gv, 1.35, 0, x + inset, yBase + doorH, faceZ, gu, gv, 1.55, 0, x + 1 - inset, yBase + doorH, faceZ, gu, gv, 1.55, 0, 0, 0, 1);
    addSolidTrimStrip(solid, x + inset - frameT, yBase + doorH, faceZ - 0.02, x + 1 - inset + frameT, yBase + wallH, faceZ + 0.03, tu, tv, 0.72, 0.86);
    addSolidTrimStrip(solid, x + inset - frameT, yBase, faceZ - 0.02, x + inset, yBase + doorH, faceZ + 0.03, tu, tv, 0.68, 0.82);
    addSolidTrimStrip(solid, x + 1 - inset, yBase, faceZ - 0.02, x + 1 - inset + frameT, yBase + doorH, faceZ + 0.03, tu, tv, 0.68, 0.82);
  }
}

function addSolidTrimStrip(
  buf: MeshBuf,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  u: number, v: number,
  aoBot = 0.74, aoTop = 0.92,
): void {
  buf.quad(x0,y0,z1,u,v,aoBot,0, x1,y0,z1,u,v,aoBot,0, x1,y1,z1,u,v,aoTop,0, x0,y1,z1,u,v,aoTop,0, 0,0,1);
  buf.quad(x1,y0,z0,u,v,aoBot,0, x0,y0,z0,u,v,aoBot,0, x0,y1,z0,u,v,aoTop,0, x1,y1,z0,u,v,aoTop,0, 0,0,-1);
  buf.quad(x1,y0,z1,u,v,aoBot,0, x1,y0,z0,u,v,aoBot,0, x1,y1,z0,u,v,aoTop,0, x1,y1,z1,u,v,aoTop,0, 1,0,0);
  buf.quad(x0,y0,z0,u,v,aoBot,0, x0,y0,z1,u,v,aoBot,0, x0,y1,z1,u,v,aoTop,0, x0,y1,z0,u,v,aoTop,0, -1,0,0);
  buf.quad(x0,y1,z1,u,v,aoTop,0, x1,y1,z1,u,v,aoTop,0, x1,y1,z0,u,v,aoTop,0, x0,y1,z0,u,v,aoTop,0, 0,1,0);
  buf.quad(x0,y0,z0,u,v,aoBot,0, x1,y0,z0,u,v,aoBot,0, x1,y0,z1,u,v,aoBot,0, x0,y0,z1,u,v,aoBot,0, 0,-1,0);
}

// Vertical wooden cave ladder with rungs for MB_LADDER (0x61)
function addCaveLadder(
  solid: MeshBuf,
  cx: number, yBase: number, cz: number,
  wallH: number,
  woodUv: [number, number],
): void {
  const [wu, wv] = woodUv;
  const railW = 0.045;
  const span = 0.24;
  addSolidTrimStrip(solid, cx - span - railW, yBase, cz - 0.04, cx - span + railW, yBase + wallH, cz + 0.04, wu, wv, 0.72, 0.96);
  addSolidTrimStrip(solid, cx + span - railW, yBase, cz - 0.04, cx + span + railW, yBase + wallH, cz + 0.04, wu, wv, 0.72, 0.96);
  const rungs = 6;
  for (let i = 1; i <= rungs; i++) {
    const ry = yBase + (wallH * i) / (rungs + 0.6);
    addSolidTrimStrip(solid, cx - span, ry - 0.025, cz - 0.03, cx + span, ry + 0.025, cz + 0.03, wu, wv, 0.78, 1.0);
  }
}

function findBarkTexPixel(atlas: DecodedAtlas, mt: number): [number, number, number] {
  const candidates = [mt, mt ^ 1, GENERAL_TREE_ART[2][0], GENERAL_TREE_ART[2][1]];
  let bestMt = mt;
  let bestPx = 7;
  let bestPy = 13;
  let bestScore = -1;
  for (const cand of candidates) {
    const safe = cand & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    for (let py = 0; py < 16; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 0; px < 16; px++) {
        const c = atlas.composite[row + px];
        const r = c & 0xff;
        const g = (c >> 8) & 0xff;
        const b = (c >> 16) & 0xff;
        // 2-tile tree trunk sits at the seam (px=13..15 of 0x1dc, px=0..2 of 0x1dd); match warm brown bark!
        if (r >= g + 6 && r >= b + 6 && r >= 60 && r <= 210) {
          const score = r + (r - g) * 3 - Math.abs(g - b);
          if (score > bestScore) {
            bestScore = score;
            bestMt = safe;
            bestPx = px;
            bestPy = py;
          }
        }
      }
    }
    if (bestScore > 0) break;
  }
  return [bestMt, bestPx, bestPy];
}

// Find clean warm/neutral plaster siding & darker foundation/trim pixels inside a building's wall tiles
// so side walls, back walls, and gables never clone front window/pillar columns.
function findBuildingSiding(
  atlas: DecodedAtlas,
  wallMts: readonly number[],
): {
  siding: [number, number, number]; // [mt, px, py]
  trim: [number, number, number];
} {
  const fallbackMt = wallMts[0] ?? 0;
  let bestLight: [number, number, number] = [fallbackMt, 8, 8];
  let bestLightScore = -1;
  let bestTrim: [number, number, number] = [fallbackMt, 8, 14];
  let bestTrimScore = -1;

  for (const mt of wallMts) {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    const freq = new Map<number, { count: number; px: number; py: number }>();
    for (let py = 1; py < 15; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 1; px < 15; px++) {
        const c = atlas.composite[row + px];
        if ((c >>> 24) < 128) continue;
        const entry = freq.get(c);
        if (entry) entry.count++;
        else freq.set(c, { count: 1, px, py });
      }
    }
    for (const [c, info] of freq) {
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      // Clean plaster/clapboard siding: bright, low-to-moderate saturation, common in the wall tile
      if (luma >= 145 && sat <= 70 && b <= Math.max(r, g) + 20) {
        const score = info.count * 2 + luma * 0.4 - sat;
        if (score > bestLightScore) {
          bestLightScore = score;
          bestLight = [mt, info.px, info.py];
        }
      }
      // Foundation / trim / frieze band: darker neutral-warm accent (not pitch black)
      if (luma >= 65 && luma <= 145 && sat <= 65) {
        const score = info.count + (145 - Math.abs(luma - 105)) * 0.5;
        if (score > bestTrimScore) {
          bestTrimScore = score;
          bestTrim = [mt, info.px, info.py];
        }
      }
    }
  }
  return { siding: bestLight, trim: bestTrim };
}

function findRoofTrimPixel(atlas: DecodedAtlas, roofMt: number): [number, number] {
  const safe = roofMt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestPx = 8;
  let bestPy = 8;
  let bestScore = -1;
  for (let py = 2; py < 15; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 2; px < 14; px++) {
      const c = atlas.composite[row + px];
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (g > r + 15 && g > b + 15) continue; // skip any background grass pixels
      if (luma >= 80 && luma <= 215) {
        const score = r * 0.6 + g * 0.3 + b * 0.1;
        if (score > bestScore) {
          bestScore = score;
          bestPx = px;
          bestPy = py;
        }
      }
    }
  }
  return [bestPx, bestPy];
}

export interface WaterTileMetrics {
  bluePx: number;
  rockPx: number;
  greenPx: number;
  opaquePx: number;
}

export function analyzeWaterTilePixels(atlas: DecodedAtlas, mt: number): WaterTileMetrics {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bluePx = 0;
  let rockPx = 0;
  let greenPx = 0;
  let opaquePx = 0;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = atlas.composite[row + px];
      if ((c >>> 24) < 128) continue;
      opaquePx++;
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      if (b > r + 25 && b > g + 5) {
        bluePx++;
      } else if (g > r + 20 && g > b + 10) {
        greenPx++;
      } else {
        rockPx++;
      }
    }
  }
  return { bluePx, rockPx, greenPx, opaquePx };
}

function findRockTexPixel(atlas: DecodedAtlas, mt: number): [number, number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestPx = 8;
  let bestPy = 8;
  let bestScore = -1;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = atlas.composite[row + px];
      if ((c >>> 24) < 128) continue;
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      // Reject blue water and vivid green grass pixels so coastal rock faces stay earthy/grey
      if (b > r + 15 && b > g) continue;
      if (g > r + 20 && g > b + 10) continue;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const warmth = r - b;
      const score = (warmth >= 0 ? warmth * 1.5 : 0) + (180 - Math.abs(luma - 120));
      if (score > bestScore) {
        bestScore = score;
        bestPx = px;
        bestPy = py;
      }
    }
  }
  if (bestScore >= 0) return [safe, bestPx, bestPy];
  return findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
}

function findWindowGlassPixel(
  atlas: DecodedAtlas,
  wallMts: readonly number[],
): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let bestScore = -1;
  for (const mt of wallMts) {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    for (let py = 1; py < 15; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 1; px < 15; px++) {
        const c = atlas.composite[row + px];
        if ((c >>> 24) < 128) continue;
        const r = c & 0xff;
        const g = (c >> 8) & 0xff;
        const b = (c >> 16) & 0xff;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        // Emerald window glass is cool muted blue-slate (higher B than R, moderate luma)
        if (b >= r + 20 && b >= g + 5 && luma >= 95 && luma <= 205) {
          const score = (b - r) * 2 + (170 - Math.abs(luma - 145));
          if (score > bestScore) {
            bestScore = score;
            best = [safe, px, py];
          }
        }
      }
    }
  }
  return best;
}

function addGableSiding(
  mesh: MeshBuf,
  x: number, wallTop: number, ridge: number,
  z0: number, z1: number,
  u: number, v: number, normalX: number,
): void {
  const midZ = (z0 + z1) / 2;
  const courseCount = 4;
  const height = ridge - wallTop;
  const addStrip = (bottom: number, top: number, shade: number): void => {
    const bottomY = wallTop + bottom * height;
    const topY = wallTop + top * height;
    mesh.quad(
      x, bottomY, z0 + (midZ - z0) * bottom, u, v, shade, 0,
      x, bottomY, z1 + (midZ - z1) * bottom, u, v, shade, 0,
      x, topY, z1 + (midZ - z1) * top, u, v, shade, 0,
      x, topY, z0 + (midZ - z0) * top, u, v, shade, 0,
      normalX, 0, 0,
    );
  };
  for (let course = 0; course < courseCount; course++) {
    const bottom = course / courseCount;
    const seamTop = (course + 0.1) / courseCount;
    const top = (course + 1) / courseCount;
    addStrip(bottom, seamTop, 0.77);
    addStrip(seamTop, top, 0.9 + course * 0.025);
  }
}

function addSidingWall(
  buf: MeshBuf,
  x0: number, z0: number, x1: number, z1: number,
  wallTop: number,
  siding: [number, number, number],
  trim: [number, number, number],
  nx: number, nz: number,
  aoBot: number, aoTop: number,
  opts?: {
    clapboard?: boolean;
    cornerLeft?: boolean;
    cornerRight?: boolean;
    windowGlass?: [number, number, number] | null;
  },
): void {
  const [su0, sv0, su1, sv1] = pxUv(siding[0], siding[1], siding[2]);
  const suc = (su0 + su1) * 0.5;
  const svc = (sv0 + sv1) * 0.5;
  const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
  const tuc = (tu0 + tu1) * 0.5;
  const tvc = (tv0 + tv1) * 0.5;

  const baseH = 0.15;
  const friezeY = wallTop - 0.14;
  const aoBase = Math.max(0.66, aoBot - 0.09);
  const aoMid = (aoBot + aoTop) * 0.5;
  const wallSpanX = x1 - x0;
  const wallSpanZ = z1 - z0;
  const off = 0.008;
  const putPanel = (
    uA: number, uB: number, yA: number, yB: number,
    uc: number, vc: number, aoA: number, aoB: number, push = 0,
  ) => {
    const px0 = x0 + wallSpanX * uA + nx * push;
    const pz0 = z0 + wallSpanZ * uA + nz * push;
    const px1 = x0 + wallSpanX * uB + nx * push;
    const pz1 = z0 + wallSpanZ * uB + nz * push;
    buf.quad(
      px0, yA, pz0, uc, vc, aoA, 0,
      px1, yA, pz1, uc, vc, aoA, 0,
      px1, yB, pz1, uc, vc, aoB, 0,
      px0, yB, pz0, uc, vc, aoB, 0,
      nx, 0, nz,
    );
  };

  // Stepped stone foundation strip + subtle cap rail
  putPanel(0, 1, 0, baseH - 0.03, tuc, tvc, aoBase, aoBot * 0.94);
  putPanel(0, 1, baseH - 0.03, baseH, suc, svc, aoBot * 0.88, aoBot * 0.96);

  if (opts?.clapboard) {
    // Crisp, subtle horizontal pixel-art clapboard siding courses matching the building palette
    const courses = 6;
    const bandH = (friezeY - baseH) / courses;
    for (let i = 0; i < courses; i++) {
      const yA = baseH + i * bandH;
      const yB = baseH + (i + 1) * bandH;
      const grad = aoBot + (aoMid - aoBot) * (i / Math.max(1, courses - 1));
      const shade = i % 2 === 0 ? 0.96 : 1.02;
      const seamH = bandH * 0.08;
      putPanel(0, 1, yA, yA + seamH, suc, svc, grad * 0.80, grad * 0.84);
      putPanel(0, 1, yA + seamH, yB, suc, svc, grad * shade * 0.98, grad * shade * 1.02);
    }
  } else {
    putPanel(0, 1, baseH, friezeY, suc, svc, aoBot, aoMid);
  }

  // Upper frieze trim band under roof eave
  putPanel(0, 1, friezeY, friezeY + 0.03, tuc, tvc, aoMid * 0.84, aoMid * 0.88);
  putPanel(0, 1, friezeY + 0.03, wallTop, tuc, tvc, aoMid * 0.94, aoTop);

  // Corner trim boards (only on building outer ends)
  if (opts?.cornerLeft) {
    putPanel(0, 0.08, baseH, friezeY, tuc, tvc, aoBot * 0.92, aoTop * 0.96, off);
  }
  if (opts?.cornerRight) {
    putPanel(0.92, 1, baseH, friezeY, tuc, tvc, aoBot * 0.92, aoTop * 0.96, off);
  }

  // Crisp Emerald-style small side window accent matching building palette
  if (opts?.windowGlass) {
    const [gu0, gv0, gu1, gv1] = pxUv(opts.windowGlass[0], opts.windowGlass[1], opts.windowGlass[2]);
    const guc = (gu0 + gu1) * 0.5;
    const gvc = (gv0 + gv1) * 0.5;
    const w0 = 0.24;
    const w1 = 0.76;
    const y0 = 0.60;
    const y1 = 1.04;
    // Frame + sill
    putPanel(w0 - 0.05, w1 + 0.05, y0 - 0.05, y1 + 0.05, tuc, tvc, 0.78, 0.86, off);
    putPanel(w0 - 0.07, w1 + 0.07, y0 - 0.09, y0 - 0.03, suc, svc, 0.86, 0.98, off * 1.6);
    // Glass pane + subtle upper sheen + crisp cross mullion
    putPanel(w0, w1, y0, y1, guc, gvc, 0.88, 1.06, off * 1.5);
    putPanel(w0 + 0.05, w0 + 0.16, y0 + 0.24, y1 - 0.05, suc, svc, 1.05, 1.12, off * 1.9);
    putPanel(w0 + 0.22, w0 + 0.27, y0 + 0.30, y1 - 0.05, suc, svc, 1.02, 1.08, off * 1.9);
    putPanel((w0 + w1) * 0.5 - 0.025, (w0 + w1) * 0.5 + 0.025, y0, y1, tuc, tvc, 0.80, 0.88, off * 2.1);
    putPanel(w0, w1, (y0 + y1) * 0.5 - 0.025, (y0 + y1) * 0.5 + 0.025, tuc, tvc, 0.80, 0.88, off * 2.1);
  }
}

function findWaterfallFoamPixel(atlas: DecodedAtlas, mt: number): [number, number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestPx = 8;
  let bestPy = 8;
  let bestScore = -1;
  for (let py = 0; py < 16; py++) {
    const row = (oy + py) * ATLAS_SIZE + ox;
    for (let px = 0; px < 16; px++) {
      const c = atlas.composite[row + px];
      if ((c >>> 24) < 128) continue;
      const r = c & 0xff;
      const g = (c >> 8) & 0xff;
      const b = (c >> 16) & 0xff;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const whiteness = luma + Math.min(r, g) * 0.5;
      if (whiteness > bestScore) {
        bestScore = whiteness;
        bestPx = px;
        bestPy = py;
      }
    }
  }
  return [safe, bestPx, bestPy];
}

function emitWaterfallCell(
  water: MeshBuf,
  atlas: DecodedAtlas,
  cells: readonly SceneCell[],
  w: number,
  h: number,
  x: number,
  z: number,
  c: SceneCell,
): void {
  // Resolve a common height profile across contiguous rows in this column.
  let topZ = z;
  while (topZ > 0 && cells[(topZ - 1) * w + x].beh === MB_WATERFALL) topZ--;
  let botZ = z;
  while (botZ + 1 < h && cells[(botZ + 1) * w + x].beh === MB_WATERFALL) botZ++;
  const runLen = botZ - topZ + 1;
  const rowIdxFromBottom = botZ - z;

  const southNeighbor = botZ + 1 < h ? cells[(botZ + 1) * w + x] : null;
  const southSurface = southNeighbor
    ? southNeighbor.isWater
      ? Math.min(southNeighbor.surfaceY, -0.09)
      : southNeighbor.surfaceY
    : -0.09;
  const runBotY = Math.min(cells[botZ * w + x].surfaceY, southSurface, -0.09);

  const northNeighbor = topZ > 0 ? cells[(topZ - 1) * w + x] : null;
  const northSurface = northNeighbor
    ? northNeighbor.kind === 'cliff'
      ? Math.max(northNeighbor.surfaceY, 1.06)
      : northNeighbor.surfaceY
    : -0.09;

  const totalTopY = Math.max(runBotY + runLen * 1.15, northSurface, cells[topZ * w + x].surfaceY);
  const stepH = (totalTopY - runBotY) / runLen;
  const rowBotY = runBotY + rowIdxFromBottom * stepH;
  const rowTopY = runBotY + (rowIdxFromBottom + 1) * stepH;

  const lipEndZ = z + 0.74;
  const sheetZ = z + 0.90;
  const lipDrop = Math.min(0.05, (rowTopY - rowBotY) * 0.045);
  const lipY = rowTopY - lipDrop;

  const [u0, v0, u1, v1] = mtUv(c.mt);
  const [fMt, fpx, fpy] = findWaterfallFoamPixel(atlas, c.mt);
  const [fu0, fv0, fu1, fv1] = pxUv(fMt, fpx, fpy);
  const fuc = (fu0 + fu1) * 0.5;
  const fvc = (fv0 + fv1) * 0.5;

  // Bottom pool water quad so there are zero holes underneath
  water.quad(
    x, runBotY, z + 1, u0, v1, 1, 0,
    x + 1, runBotY, z + 1, u1, v1, 1, 0,
    x + 1, runBotY, z, u1, v0, 1, 0,
    x, runBotY, z, u0, v0, 1, 0,
    0, 1, 0,
  );

  // Top lip connecting north edge (z) forward toward the falling sheet
  if (runLen > 1) {
    // Join rows directly. Horizontal shelves and foam on every row make
    // a tall waterfall look like a staircase from below.
    const start = z === topZ ? z + 0.1 : z;
    const end = z === botZ ? sheetZ : z + 1;
    const topFoam = z === topZ ? 1.32 : 1.0;
    const bottomFoam = z === botZ ? 1.37 : 1.0;
    addFaceQuad(water,
      x, rowBotY, end, u0, v1, bottomFoam, 0, x + 1, rowBotY, end, u1, v1, bottomFoam, 0,
      x + 1, rowTopY, start, u1, v0, topFoam, 0, x, rowTopY, start, u0, v0, topFoam, 0);
    if (z === topZ) {
      water.quad(x, rowTopY, start, fuc, fvc, 1.32, 0, x + 1, rowTopY, start, fuc, fvc, 1.32, 0,
        x + 1, rowTopY, z, fuc, fvc, 1.16, 0, x, rowTopY, z, fuc, fvc, 1.16, 0, 0, 1, 0);
    }
    if (z === botZ) {
      addFaceQuad(water,
        x, rowBotY + 0.012, z + 1, fuc, fvc, 1.32, 0, x + 1, rowBotY + 0.012, z + 1, fuc, fvc, 1.32, 0,
        x + 1, rowBotY + 0.05, end - 0.05, fuc, fvc, 1.32, 0, x, rowBotY + 0.05, end - 0.05, fuc, fvc, 1.32, 0);
    }
    for (const sign of [-1, 1]) {
      if (x + sign >= 0 && x + sign < w && cells[z * w + x + sign].beh === MB_WATERFALL) continue;
      const side = sign < 0 ? x : x + 1;
      const lo = sign < 0 ? start : end, hi = sign < 0 ? end : start;
      const yl = sign < 0 ? rowTopY : rowBotY, yh = sign < 0 ? rowBotY : rowTopY;
      addFaceQuad(water,
        side, runBotY, lo, u0, v1, 0.86, 0, side, runBotY, hi, u1, v1, 0.86, 0,
        side, yh, hi, u1, v0, 1, 0, side, yl, lo, u0, v0, 1, 0);
    }
    return;
  }

  water.quad(
    x, rowTopY, lipEndZ, u0, v1, 1.16, 0,
    x + 1, rowTopY, lipEndZ, u1, v1, 1.16, 0,
    x + 1, rowTopY, z, u1, v0, 1.0, 0,
    x, rowTopY, z, u0, v0, 1.0, 0,
    0, 1, 0,
  );

  // Bright crest highlight / foam bevel turning over the lip down to sheetZ
  addFaceQuad(
    water,
    x, lipY, sheetZ, fuc, fvc, 1.42, 0,
    x + 1, lipY, sheetZ, fuc, fvc, 1.42, 0,
    x + 1, rowTopY, lipEndZ, fuc, fvc, 1.28, 0,
    x, rowTopY, lipEndZ, fuc, fvc, 1.28, 0,
  );

  // Vertical south-facing (+Z) waterfall curtain
  water.quad(
    x, rowBotY, sheetZ, u0, v1, 1.04, 0,
    x + 1, rowBotY, sheetZ, u1, v1, 1.04, 0,
    x + 1, lipY, sheetZ, u1, v0, 1.28, 0,
    x, lipY, sheetZ, u0, v0, 1.28, 0,
    0, 0, 1,
  );

  // Bottom splash base foam strip
  const splashBackY = rowBotY + 0.08;
  const splashFrontY = rowBotY + 0.01;
  addFaceQuad(
    water,
    x, splashFrontY, z + 1, fuc, fvc, 1.32, 0,
    x + 1, splashFrontY, z + 1, fuc, fvc, 1.32, 0,
    x + 1, splashBackY, sheetZ, fuc, fvc, 1.32, 0,
    x, splashBackY, sheetZ, fuc, fvc, 1.32, 0,
  );

  // Outer side water cheeks where not flanked by another MB_WATERFALL column
  const hasWestWaterfall = x > 0 && cells[z * w + (x - 1)].beh === MB_WATERFALL;
  const hasEastWaterfall = x + 1 < w && cells[z * w + (x + 1)].beh === MB_WATERFALL;
  if (!hasWestWaterfall) {
    water.quad(
      x, runBotY, z, u0, v1, 0.90, 0,
      x, runBotY, lipEndZ, u1, v1, 0.90, 0,
      x, rowTopY, lipEndZ, u1, v0, 1.02, 0,
      x, rowTopY, z, u0, v0, 1.02, 0,
      -1, 0, 0,
    );
    water.quad(
      x, runBotY, lipEndZ, u0, v1, 0.90, 0,
      x, runBotY, sheetZ, u1, v1, 0.90, 0,
      x, lipY, sheetZ, u1, v0, 1.02, 0,
      x, rowTopY, lipEndZ, u0, v0, 1.02, 0,
      -1, 0, 0,
    );
  }
  if (!hasEastWaterfall) {
    water.quad(
      x + 1, runBotY, lipEndZ, u0, v1, 0.90, 0,
      x + 1, runBotY, z, u1, v1, 0.90, 0,
      x + 1, rowTopY, z, u1, v0, 1.02, 0,
      x + 1, rowTopY, lipEndZ, u0, v0, 1.02, 0,
      1, 0, 0,
    );
    water.quad(
      x + 1, runBotY, sheetZ, u0, v1, 0.90, 0,
      x + 1, runBotY, lipEndZ, u1, v1, 0.90, 0,
      x + 1, rowTopY, lipEndZ, u1, v0, 1.02, 0,
      x + 1, lipY, sheetZ, u0, v0, 1.02, 0,
      1, 0, 0,
    );
  }
}

function addFaceTri(
  buf: MeshBuf,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
): void {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-6) return;
  nx /= len;
  ny /= len;
  nz /= len;
  buf.vert(x0, y0, z0, nx, ny, nz, u0, v0, ao0, w0);
  buf.vert(x1, y1, z1, nx, ny, nz, u1, v1, ao1, w1);
  buf.vert(x2, y2, z2, nx, ny, nz, u2, v2, ao2, w2);
}

function addFaceQuad(
  buf: MeshBuf,
  x0: number, y0: number, z0: number, u0: number, v0: number, ao0: number, w0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number, ao1: number, w1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number, ao2: number, w2: number,
  x3: number, y3: number, z3: number, u3: number, v3: number, ao3: number, w3: number,
): void {
  addFaceTri(buf, x0, y0, z0, u0, v0, ao0, w0, x1, y1, z1, u1, v1, ao1, w1, x2, y2, z2, u2, v2, ao2, w2);
  addFaceTri(buf, x0, y0, z0, u0, v0, ao0, w0, x2, y2, z2, u2, v2, ao2, w2, x3, y3, z3, u3, v3, ao3, w3);
}

function addSoftShadow(buf: MeshBuf, cx: number, y: number, cz: number, rx: number, rz: number, alpha: number): void {
  buf.quad(
    cx - rx, y, cz + rz, 0, 1, alpha, 0,
    cx + rx, y, cz + rz, 1, 1, alpha, 0,
    cx + rx, y, cz - rz, 1, 0, alpha, 0,
    cx - rx, y, cz - rz, 0, 0, alpha, 0,
    0, 1, 0,
  );
}

function addTexturedBox(
  buf: MeshBuf,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  mt: number,
  aoBot = 0.72,
  aoTop = 1.0,
  skipBottom = true,
  windTop = 0,
): void {
  const [u0, v0, u1, v1] = mtUv(mt);
  // South (+Z)
  buf.quad(
    x0, y0, z1, u0, v1, aoBot, 0,
    x1, y0, z1, u1, v1, aoBot, 0,
    x1, y1, z1, u1, v0, aoTop, windTop,
    x0, y1, z1, u0, v0, aoTop, windTop,
    0, 0, 1,
  );
  // North (-Z)
  buf.quad(
    x1, y0, z0, u0, v1, aoBot, 0,
    x0, y0, z0, u1, v1, aoBot, 0,
    x0, y1, z0, u1, v0, aoTop, windTop,
    x1, y1, z0, u0, v0, aoTop, windTop,
    0, 0, -1,
  );
  // East (+X)
  buf.quad(
    x1, y0, z1, u0, v1, aoBot, 0,
    x1, y0, z0, u1, v1, aoBot, 0,
    x1, y1, z0, u1, v0, aoTop, windTop,
    x1, y1, z1, u0, v0, aoTop, windTop,
    1, 0, 0,
  );
  // West (-X)
  buf.quad(
    x0, y0, z0, u0, v1, aoBot, 0,
    x0, y0, z1, u1, v1, aoBot, 0,
    x0, y1, z1, u1, v0, aoTop, windTop,
    x0, y1, z0, u0, v0, aoTop, windTop,
    -1, 0, 0,
  );
  // Top (+Y)
  buf.quad(
    x0, y1, z1, u0, v1, aoTop, windTop,
    x1, y1, z1, u1, v1, aoTop, windTop,
    x1, y1, z0, u1, v0, aoTop, windTop,
    x0, y1, z0, u0, v0, aoTop, windTop,
    0, 1, 0,
  );
  if (!skipBottom) {
    buf.quad(
      x0, y0, z0, u0, v0, aoBot, 0,
      x1, y0, z0, u1, v0, aoBot, 0,
      x1, y0, z1, u1, v1, aoBot, 0,
      x0, y0, z1, u0, v1, aoBot, 0,
      0, -1, 0,
    );
  }
}

function findPropEdgePixel(atlas: DecodedAtlas, mt: number): [number, number] {
  const safe = mt & 0x3ff;
  const ox = (safe & (ATLAS_COLS - 1)) * 16;
  const oy = (safe >> 5) * 16;
  let bestX = 8;
  let bestY = 8;
  let bestLuma = -1;
  // Prefer a clean mid-tone interior-edge pixel so side/back cabinet faces avoid dark 1px black outlines.
  const coords: Array<[number, number]> = [
    [2, 4], [13, 4], [2, 11], [13, 11],
    [4, 2], [11, 2], [4, 13], [11, 13],
    [8, 8], [3, 8], [12, 8],
  ];
  for (const [px, py] of coords) {
    const c = atlas.composite[(oy + py) * ATLAS_SIZE + (ox + px)];
    if (((c >>> 24) & 0xff) < 128) continue;
    const r = c & 0xff;
    const g = (c >> 8) & 0xff;
    const b = (c >> 16) & 0xff;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma >= 65 && luma > bestLuma) {
      bestLuma = luma;
      bestX = px;
      bestY = py;
    }
  }
  return [bestX, bestY];
}

function addFrontDecalBox(
  buf: MeshBuf,
  atlas: DecodedAtlas,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  mt: number,
  aoBot = 0.78,
  aoTop = 1.0,
): void {
  const [u0, v0, u1, v1] = mtUv(mt);
  const [spx, spy] = findPropEdgePixel(atlas, mt);
  const [su0, sv0, su1, sv1] = pxUv(mt, spx, spy);
  const suc = (su0 + su1) * 0.5;
  const svc = (sv0 + sv1) * 0.5;
  // South (+Z) shows the authentic GBA metatile graphic.
  buf.quad(x0, y0, z1, u0, v1, aoBot, 0, x1, y0, z1, u1, v1, aoBot, 0, x1, y1, z1, u1, v0, aoTop, 0, x0, y1, z1, u0, v0, aoTop, 0, 0, 0, 1);
  // North, East, West, and Top use the clean sampled edge color so decals never clone across 4 sides.
  buf.quad(x1, y0, z0, suc, svc, aoBot * 0.9, 0, x0, y0, z0, suc, svc, aoBot * 0.9, 0, x0, y1, z0, suc, svc, aoTop * 0.92, 0, x1, y1, z0, suc, svc, aoTop * 0.92, 0, 0, 0, -1);
  buf.quad(x1, y0, z1, suc, svc, aoBot * 0.92, 0, x1, y0, z0, suc, svc, aoBot * 0.92, 0, x1, y1, z0, suc, svc, aoTop * 0.94, 0, x1, y1, z1, suc, svc, aoTop * 0.94, 0, 1, 0, 0);
  buf.quad(x0, y0, z0, suc, svc, aoBot * 0.92, 0, x0, y0, z1, suc, svc, aoBot * 0.92, 0, x0, y1, z1, suc, svc, aoTop * 0.94, 0, x0, y1, z0, suc, svc, aoTop * 0.94, 0, -1, 0, 0);
  buf.quad(x0, y1, z1, suc, svc, aoTop, 0, x1, y1, z1, suc, svc, aoTop, 0, x1, y1, z0, suc, svc, aoTop, 0, x0, y1, z0, suc, svc, aoTop, 0, 0, 1, 0);
}

function addCrossTuft(
  buf: MeshBuf,
  cx: number,
  cz: number,
  halfW: number,
  height: number,
  mt: number,
  windAmp: number,
  yBase = 0,
): void {
  const [u0, v0, u1, v1] = mtUv(mt);
  const d = halfW * 0.78;
  // Two crossed vertical planes + a gentle third angled strip for lush 360° density
  buf.quad(
    cx - d, yBase, cz - d, u0, v1, 0.76, 0,
    cx + d, yBase, cz + d, u1, v1, 0.76, 0,
    cx + d, yBase + height, cz + d, u1, v0, 1.0, windAmp,
    cx - d, yBase + height, cz - d, u0, v0, 1.0, windAmp,
    0.7, 0.25, -0.7,
  );
  buf.quad(
    cx - d, yBase, cz + d, u0, v1, 0.76, 0,
    cx + d, yBase, cz - d, u1, v1, 0.76, 0,
    cx + d, yBase + height, cz - d, u1, v0, 1.0, windAmp,
    cx - d, yBase + height, cz + d, u0, v0, 1.0, windAmp,
    0.7, 0.25, 0.7,
  );
  buf.quad(
    cx - halfW, yBase, cz, u0, v1, 0.78, 0,
    cx + halfW, yBase, cz, u1, v1, 0.78, 0,
    cx + halfW, yBase + height, cz, u1, v0, 1.0, windAmp,
    cx - halfW, yBase + height, cz, u0, v0, 1.0, windAmp,
    0, 0.3, 0.95,
  );
}

// Build a clean pixel-color strip voxel box using a single sampled pixel from the Emerald atlas
function addPixelBox(
  buf: MeshBuf,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  mt: number, px: number, py: number,
  aoBot = 0.78, aoTop = 1.0, windTop = 0,
): void {
  const [u0, v0, u1, v1] = pxUv(mt, px, py);
  const uc = (u0 + u1) * 0.5;
  const vc = (v0 + v1) * 0.5;
  buf.quad(x0,y0,z1,uc,vc,aoBot,0, x1,y0,z1,uc,vc,aoBot,0, x1,y1,z1,uc,vc,aoTop,windTop, x0,y1,z1,uc,vc,aoTop,windTop, 0,0,1);
  buf.quad(x1,y0,z0,uc,vc,aoBot,0, x0,y0,z0,uc,vc,aoBot,0, x0,y1,z0,uc,vc,aoTop,windTop, x1,y1,z0,uc,vc,aoTop,windTop, 0,0,-1);
  buf.quad(x1,y0,z1,uc,vc,aoBot,0, x1,y0,z0,uc,vc,aoBot,0, x1,y1,z0,uc,vc,aoTop,windTop, x1,y1,z1,uc,vc,aoTop,windTop, 1,0,0);
  buf.quad(x0,y0,z0,uc,vc,aoBot,0, x0,y0,z1,uc,vc,aoBot,0, x0,y1,z1,uc,vc,aoTop,windTop, x0,y1,z0,uc,vc,aoTop,windTop, -1,0,0);
  buf.quad(x0,y1,z1,uc,vc,aoTop,windTop, x1,y1,z1,uc,vc,aoTop,windTop, x1,y1,z0,uc,vc,aoTop,windTop, x0,y1,z0,uc,vc,aoTop,windTop, 0,1,0);
}

// Builds an original multi-tier scalloped octagonal tree with a tapered trunk, closed undersides,
// accurate outward face normals, continuous height-based sway, and zero duplicate/coplanar faces.
function addHoennTree(
  solid: MeshBuf,
  shadows: MeshBuf,
  atlas: DecodedAtlas,
  cx: number,
  cz: number,
  scale: number,
  crownSampleMt: number,
  barkSampleMt: number,
): void {
  const barkMt = barkSampleMt === 0x03ff ? GENERAL_TREE_ART[2][0] : barkSampleMt;
  const [bMt, bpx, bpy] = findBarkTexPixel(atlas, barkMt);
  const [bu0, bv0, bu1, bv1] = pxUv(bMt, bpx, bpy);
  const buc = (bu0 + bu1) * 0.5;
  const bvc = (bv0 + bv1) * 0.5;

  const defaultCrownMt = GENERAL_TREE_ART[1][0];
  const invalidCrown =
    crownSampleMt === 0x03ff ||
    GENERAL_OUTDOOR_RULE.treeRootLeft.has(crownSampleMt) ||
    GENERAL_OUTDOOR_RULE.treeRootRight.has(crownSampleMt);
  const crownMt =
    invalidCrown ||
    (sampleTileStats(atlas, crownSampleMt).opaqueCount === 0 &&
      sampleTileStats(atlas, defaultCrownMt).opaqueCount > 0)
      ? defaultCrownMt
      : crownSampleMt;

  // Tightly crop inside the leafy canopy metatile so corner ground pixels stay out.
  const [u0, v0, u1, v1] = mtUv(crownMt);
  const cu0 = u0 + (u1 - u0) * 0.16;
  const cv0 = v0 + (v1 - v0) * 0.16;
  const cu1 = u0 + (u1 - u0) * 0.84;
  const cv1 = v0 + (v1 - v0) * 0.84;
  const cum = (cu0 + cu1) * 0.5;

  // Deterministic per-position yaw so adjacent trees break up grid repetition.
  const hash = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
  const baseYaw = (hash - Math.floor(hash)) * Math.PI * 2;

  // Soft grounded shadow matching outer canopy lobe reach.
  addSoftShadow(shadows, cx, 0.012, cz, 0.94 * scale, 0.94 * scale, 0.30);

  // Tapered 6-sided cedar trunk seated cleanly above Tier 0's underside hub (wind = 0).
  const trunkSides = 6;
  const rBase = 0.18 * scale;
  const rTrunkTop = 0.105 * scale;
  const trunkH = 0.84 * scale;
  for (let i = 0; i < trunkSides; i++) {
    const a0 = baseYaw + (i / trunkSides) * Math.PI * 2;
    const a1 = baseYaw + ((i + 1) / trunkSides) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    addFaceQuad(
      solid,
      cx + c1 * rBase, 0, cz + s1 * rBase, buc, bvc, 0.72, 0,
      cx + c0 * rBase, 0, cz + s0 * rBase, buc, bvc, 0.72, 0,
      cx + c0 * rTrunkTop, trunkH, cz + s0 * rTrunkTop, buc, bvc, 0.86, 0,
      cx + c1 * rTrunkTop, trunkH, cz + s1 * rTrunkTop, buc, bvc, 0.86, 0,
    );
  }

  const sides = 8;
  const anchorY = 0.70 * scale;
  const apexY = 2.08 * scale;
  const windAt = (y: number): number =>
    Math.max(0, Math.min(0.34, ((y - anchorY) / Math.max(0.01, apexY - anchorY)) * 0.34));

  const addCanopyTier = (
    yHub: number,
    yRim: number,
    yTop: number,
    rRim: number,
    rTop: number,
    lobeAmp: number,
    droopAmp: number,
    topLobeAmp: number,
    rotOffset: number,
    aoHub: number,
    aoRimUnder: number,
    aoBot: number,
    aoTop: number,
    isApex: boolean,
  ): void => {
    const hubY = yHub * scale;
    const topY = yTop * scale;
    const hubW = windAt(hubY);
    const topW = windAt(topY);

    const rimX = new Float32Array(sides);
    const rimY = new Float32Array(sides);
    const rimZ = new Float32Array(sides);
    const rimW = new Float32Array(sides);
    const shoulderX = isApex ? null : new Float32Array(sides);
    const shoulderZ = isApex ? null : new Float32Array(sides);

    for (let i = 0; i < sides; i++) {
      const lobe = (i & 1) === 0 ? 1 : -1;
      const a = baseYaw + rotOffset + (i / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const r = (rRim + lobe * lobeAmp) * scale;
      const y = (yRim - lobe * droopAmp) * scale;
      rimX[i] = cx + ca * r;
      rimY[i] = y;
      rimZ[i] = cz + sa * r;
      rimW[i] = windAt(y);
      if (shoulderX && shoulderZ) {
        const rt = (rTop + lobe * topLobeAmp) * scale;
        shoulderX[i] = cx + ca * rt;
        shoulderZ[i] = cz + sa * rt;
      }
    }

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const ua = (i & 1) === 0 ? cu0 : cu1;
      const ub = (i & 1) === 0 ? cu1 : cu0;

      // Closed shaded underside sloping inward to hub (no hollow holes from below).
      addFaceTri(
        solid,
        rimX[i], rimY[i], rimZ[i], ua, cv1, aoRimUnder, rimW[i],
        rimX[j], rimY[j], rimZ[j], ub, cv1, aoRimUnder, rimW[j],
        cx, hubY, cz, cum, cv0, aoHub, hubW,
      );

      if (isApex) {
        // Tapered crown peak converging cleanly to the apex.
        addFaceTri(
          solid,
          rimX[j], rimY[j], rimZ[j], ub, cv1, aoBot, rimW[j],
          rimX[i], rimY[i], rimZ[i], ua, cv1, aoBot, rimW[i],
          cx, topY, cz, cum, cv0, aoTop, topW,
        );
      } else if (shoulderX && shoulderZ) {
        // Pitched outer bough slope tapering inward inside the next tier above.
        addFaceQuad(
          solid,
          rimX[j], rimY[j], rimZ[j], ub, cv1, aoBot, rimW[j],
          rimX[i], rimY[i], rimZ[i], ua, cv1, aoBot, rimW[i],
          shoulderX[i], topY, shoulderZ[i], ua, cv0, aoTop, topW,
          shoulderX[j], topY, shoulderZ[j], ub, cv0, aoTop, topW,
        );
      }
    }
  };

  // Staggered 4-tier convex canopy with alternating 22.5° lobe rotation so every upper rim clears
  // the lower slope while every lower upper-ring tucks strictly inside the tier above.
  addCanopyTier(0.70, 0.68, 1.18, 0.88, 0.60, 0.065, 0.048, 0.025, 0, 0.66, 0.78, 0.80, 0.95, false);
  addCanopyTier(1.04, 1.02, 1.50, 0.80, 0.52, 0.060, 0.044, 0.020, Math.PI / 8, 0.70, 0.82, 0.85, 1.00, false);
  addCanopyTier(1.40, 1.38, 1.80, 0.68, 0.33, 0.048, 0.036, 0.015, 0, 0.74, 0.86, 0.90, 1.05, false);
  addCanopyTier(1.72, 1.70, 2.08, 0.51, 0.00, 0.032, 0.026, 0.000, Math.PI / 8, 0.78, 0.90, 0.95, 1.12, true);
}

export function buildVoxelScene(
  views: WasmMemoryViews,
  mapPtr: number,
  w: number,
  h: number,
  mapType: number,
  tileset: TilesetInfo,
  atlas: DecodedAtlas,
  borderBlocks?: readonly [number, number, number, number] | null,
  connectionStrips?: readonly SeamTilesetStrip[] | null,
  skipPropRoles?: ReadonlySet<HybridPropRole> | null,
  emitStylized = false,
  occupiedIndoorActors?: readonly IndoorActorCell[] | null,
  climate: 'ash' | 'sand' | 'normal' = 'normal',
): BuiltVoxelScene {
  const isUnderwater = mapType === 5;
  const isCave = mapType === 4 || isUnderwater;
  const isOutdoor = mapType !== 8 && mapType !== 9 && !isCave;

  const outRule = tileset.outdoorRule;
  const inRule = tileset.interiorRule;

  // Locate valid non-0x03ff bounds so outdoor border.bin tiles fill empty edges around the real map
  // (e.g. Littleroot's west/east/south tree border) without overwriting connected maps.
  let validMinX = w;
  let validMaxX = -1;
  let validMinZ = h;
  let validMaxZ = -1;
  if (isOutdoor && borderBlocks) {
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const raw = readGrid(views, mapPtr, w, h, x, z);
        if ((raw & 0x03ff) !== 0x03ff) {
          if (x < validMinX) validMinX = x;
          if (x > validMaxX) validMaxX = x;
          if (z < validMinZ) validMinZ = z;
          if (z > validMaxZ) validMaxZ = z;
        }
      }
    }
  }
  const hasValidBounds = validMaxX >= validMinX && validMaxZ >= validMinZ;

  const cells: SceneCell[] = new Array(w * h);
  const floorCounts = new Map<number, number>();
  const statsCache = new Map<number, ReturnType<typeof sampleTileStats>>();
  const getStats = (mt: number) => {
    let s = statsCache.get(mt);
    if (!s) {
      s = sampleTileStats(atlas, mt);
      statsCache.set(mt, s);
    }
    return s;
  };
  const explicitWallFlags = new Uint8Array(w * h);
  const isForeignTile = new Uint8Array(w * h);
  const hasSeamStrips = isOutdoor && Boolean(connectionStrips && connectionStrips.length > 0);

  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      let raw = readGrid(views, mapPtr, w, h, x, z);
      let mt = raw & 0x03ff;
      let col = (raw >> 10) & 0x03;
      const elev = (raw >> 12) & 0x0f;

      if (
        mt === 0x03ff &&
        isOutdoor &&
        borderBlocks &&
        hasValidBounds &&
        x >= validMinX - 7 &&
        x <= validMaxX + 7 &&
        z >= validMinZ - 7 &&
        z <= validMaxZ + 7
      ) {
        const bi = ((x - 7) & 1) + (((z - 7) & 1) << 1);
        const bmt = borderBlocks[bi] & 0x03ff;
        if (bmt !== 0x03ff) {
          const bAttr = getMetatileAttr(views, bmt, tileset.primaryAttrs, tileset.secondaryAttrs);
          const isBorderFloor =
            isSurfaceWater(bAttr & 0xff) ||
            GENERAL_SURFACE.has(bmt) ||
            (outRule !== null && outRule.floor === bmt);
          mt = bmt;
          col = isBorderFloor ? 0 : 1;
        }
      }

      const seamStrip =
        hasSeamStrips && mt !== 0x03ff
          ? findMismatchedConnectionStripAt(
              connectionStrips!,
              x,
              z,
              tileset.primaryPtr,
              tileset.secondaryPtr,
            )
          : null;
      const cellPrimaryAttrs = seamStrip ? seamStrip.primaryAttrs : tileset.primaryAttrs;
      const cellSecondaryAttrs = seamStrip ? seamStrip.secondaryAttrs : tileset.secondaryAttrs;
      const cellOutRule = seamStrip ? seamStrip.outdoorRule : outRule;
      const cellIsForeign =
        seamStrip !== null &&
        isForeignAtlasMetatile(seamStrip, mt, tileset.primaryPtr, tileset.secondaryPtr);
      if (cellIsForeign) isForeignTile[z * w + x] = 1;

      const attr = mt === 0x03ff ? 0 : getMetatileAttr(views, mt, cellPrimaryAttrs, cellSecondaryAttrs);
      const beh = mt === 0x03ff ? MB_SECRET_BASE_WALL : attr & 0xff;
      const style = emitStylized && isOutdoor
        ? deckStyle(seamStrip?.secondaryKey ?? tileset.secondaryKey, mt, beh, elev, col) : undefined;
      const isWater = isSurfaceWater(beh) || (emitStylized && isOutdoor && isBridgeShadow(beh, elev));
      const isDoor = isDoorBeh(beh);
      const isWarp = isWarpBeh(beh);
      const fixture = emitStylized && !isOutdoor && !isCave && !cellIsForeign && col && !isWarp && mt!==0x3ff
        ? fitting(tileset.secondaryKey,mt,beh) : undefined;
      const isBridgeDeck = !!style || isBridgeBehavior(beh);
      // The elevated side pixels of a bed cover walkable floor on both sides.
      const bedEdge = tileset.secondaryKey === 'brendans_mays_house' && !col &&
        (mt===0x28b || mt===0x28d || mt===0x290 || mt===0x292);
      const surfaceY = emitStylized && (isUnderwater || bedEdge) ? 0
        : resolveSurfaceY(elev, isWater, isOutdoor, isCave, isBridgeDeck);

      let kind: CellKind = 'floor';
      let propHeight = 0;
      let propKind: VoxelPropKind | null = null;

      if (mt === 0x03ff) {
        // MAPGRID_UNDEFINED border padding around gBackupMapLayout: never decode bogus tile 1023!
        kind = isOutdoor ? 'floor' : 'indoorWall';
      } else if (isDoor) {
        kind = 'door';
      } else if (isWater) {
        kind = 'water';
      } else if (style) {
        kind = 'floor';
      } else if (beh === MB_LONG_GRASS) {
        kind = 'longGrass';
      } else if (beh === MB_TALL_GRASS || beh === MB_ASHGRASS) {
        kind = 'grass';
      } else if (
        beh === MB_JUMP_EAST ||
        beh === MB_JUMP_WEST ||
        beh === MB_JUMP_NORTH ||
        beh === MB_JUMP_SOUTH ||
        beh === MB_JUMP_NORTHEAST ||
        beh === MB_JUMP_NORTHWEST ||
        beh === MB_JUMP_SOUTHEAST ||
        beh === MB_JUMP_SOUTHWEST
      ) {
        kind = 'ledge';
      } else if (isOutdoor) {
        const isFlower = GENERAL_OUTDOOR_RULE.flowers.has(mt) || Boolean(cellOutRule?.flowers.has(mt));
        const isSign = GENERAL_SIGNS.has(mt);
        const isFence = GENERAL_OUTDOOR_RULE.fence.has(mt) || Boolean(cellOutRule?.fence.has(mt));
        const isHedge = Boolean(cellOutRule?.hedge.has(mt));
        const isShrub = GENERAL_OUTDOOR_RULE.shrub.has(mt) || Boolean(cellOutRule?.shrub.has(mt));
        const isTreeTop = GENERAL_OUTDOOR_RULE.treeTop.has(mt) || Boolean(cellOutRule?.treeTop.has(mt));
        const isTreeRL = GENERAL_OUTDOOR_RULE.treeRootLeft.has(mt) || Boolean(cellOutRule?.treeRootLeft.has(mt));
        const isTreeRR = GENERAL_OUTDOOR_RULE.treeRootRight.has(mt) || Boolean(cellOutRule?.treeRootRight.has(mt));
        const isRoof = GENERAL_OUTDOOR_RULE.roof.has(mt) || Boolean(cellOutRule?.roof.has(mt));
        const isWall = GENERAL_OUTDOOR_RULE.wall.has(mt) || Boolean(cellOutRule?.wall.has(mt));
        const isCliff = GENERAL_OUTDOOR_RULE.cliff.has(mt) || Boolean(cellOutRule?.cliff.has(mt));
        const isRock = GENERAL_OUTDOOR_RULE.rock.has(mt) || Boolean(cellOutRule?.rock.has(mt));
        const isOverhang = GENERAL_OUTDOOR_RULE.treeOverhang.has(mt) || Boolean(cellOutRule?.treeOverhang.has(mt));
        const isSurface = GENERAL_SURFACE.has(mt);

        if (isFlower) {
          kind = 'flower';
        } else if (isWarp) {
          kind = 'warp';
        } else if (isTreeRL) {
          kind = 'tree';
        } else if (isTreeRR || isTreeTop) {
          kind = 'treePart';
        } else if (isOverhang && col === 0) {
          kind = 'floor';
        } else if (isSign && col !== 0) {
          kind = 'sign';
        } else if (!cellIsForeign && tileset.secondaryKey === 'rustboro' && mt === 0x21a && col !== 0) {
          kind = 'lantern';
        } else if (isFence && col !== 0) {
          kind = 'fence';
        } else if (isHedge && col !== 0) {
          kind = 'hedge';
        } else if (isShrub && col !== 0) {
          kind = 'shrub';
        } else if (isRoof && col === 0 && !isSurface) {
          // Top-down eaves can cover a walkable approach from the north.
          // Keep that lane outside the enclosed building footprint.
          mt = cellOutRule?.floor ?? GENERAL_OUTDOOR_RULE.floor;
          kind = 'floor';
        } else if (isRoof && col !== 0) {
          kind = 'roof';
        } else if (isWall && col !== 0) {
          kind = 'wall';
          explicitWallFlags[z * w + x] = 1;
        } else if (isCliff && col !== 0) {
          kind = 'cliff';
        } else if (isRock && col !== 0) {
          kind = 'rock';
        } else if (beh === MB_MOUNTAIN_TOP && col !== 0) {
          kind = 'cliff';
        } else if (col !== 0 && !isSurface) {
          // Smart fallback for any unknown outdoor tileset metatile (skip wrong-atlas stats for foreign seam tiles)
          if (GENERAL_NARROW_TREES.has(mt)) {
            kind = 'tree';
          } else if (cellIsForeign) {
            kind = 'wall';
          } else {
            const st = getStats(mt);
            kind = st.greenness > 10 ? 'tree' : 'wall';
          }
        }
      } else {
        // Interior / Cave / Underwater (also falls back cleanly to outRule for caveWall/inside_of_truck/inside_ship/bike_shop)
        const behaviorProp = classifyPropBehavior(beh);
        // The modular desk spans several tiles. A solid collision flag here
        // blocks movement, but the person seated across it must remain visible.
        const officeDesk = tileset.secondaryKey === 'facility' && col !== 0 &&
          ((mt >= 0x3b8 && mt <= 0x3bd) || (mt >= 0x3c0 && mt <= 0x3c5));
        if (emitStylized && !isCave && !cellIsForeign && (beh === MB_UP_ESCALATOR || beh === MB_DOWN_ESCALATOR)) {
          kind = 'warp';
        } else if (fixture) {
          kind = fixture==='chart' || fixture==='clock' ? 'indoorWall' : 'prop';
          propHeight = 0.55;
        } else if (emitStylized && tileset.secondaryKey==='brendans_mays_house' && !cellIsForeign && mt===0x242 && !col) {
          kind = 'floor';
        } else if (emitStylized && tileset.secondaryKey==='brendans_mays_house' && !cellIsForeign && mt===0x216 && col) {
          kind = 'indoorWall';
        } else if (emitStylized && !cellIsForeign && col && tileset.secondaryKey==='pokemon_school' &&
                   mt>=0x230 && mt<=0x233) {
          // The board's lower row is a partition rather than four desks.
          kind = 'indoorWall';
        } else if (emitStylized && !cellIsForeign && !col && !isWarp && !isCave &&
                   (tileset.secondaryKey==='shop' || tileset.secondaryKey==='pokemon_center') && inRule?.props.has(mt)) {
          // A machine or rack can overhang the aisle in the overhead art.
          kind = 'floor';
        } else if (emitStylized && tileset.secondaryKey === 'pokemon_center' && !cellIsForeign && col && loungePiece(mt)) {
          kind = 'prop';
          propHeight = mt === 0x266 ? 1.24 : 0.605;
        } else if (officeDesk || behaviorProp === 'counter' ||
            emitStylized && !cellIsForeign && tileset.secondaryKey==='shop' && col && retailCorner(mt)) {
          kind = 'prop';
          propKind = 'counter';
          propHeight = officeDesk ? 0.37 : 0.56;
        } else if (behaviorProp === 'bookshelf') {
          kind = 'prop';
          propKind = 'bookshelf';
          propHeight = 1.22;
        } else if (behaviorProp === 'pc') {
          kind = 'prop';
          propKind = 'pc';
          propHeight = 0.92;
        } else if (behaviorProp === 'tv') {
          kind = 'prop';
          propKind = 'tv';
          propHeight = 0.90;
        } else if (behaviorProp === 'vase' || behaviorProp === 'trashCan' || behaviorProp === 'berrySoil') {
          kind = 'prop';
          propKind = behaviorProp;
          propHeight = 0.58;
        } else if (beh === MB_REGION_MAP) {
          kind = 'indoorWall';
        } else if (tileset.secondaryKey === 'inside_of_truck' && (mt === 0x21a || mt === 0x21b) && col !== 0) {
          kind = 'prop';
          propKind = 'crate';
          propHeight = 0.62;
        } else if (
          tileset.secondaryKey === 'pokemon_center' &&
          (mt === 0x221 || mt === 0x22a || mt === 0x22b || mt === 0x250 || mt === 0x251 || mt === 0x258 || mt === 0x259 || mt === 0x25b) &&
          col !== 0
        ) {
          kind = 'prop';
          propKind = 'counter';
          propHeight = 0.36;
        } else if (isCave || isUnderwater) {
          if (outRule?.caveWall.has(mt) && col !== 0) {
            kind = 'indoorWall';
          } else if (col !== 0) {
            kind = outRule?.shrub.has(mt) ? 'prop' : 'indoorWall';
            if (kind === 'prop') propHeight = 0.72;
          } else if (isWarp) {
            kind = 'warp';
          }
        } else if (classifyIndoorColumnTile(tileset.secondaryKey, mt, col, beh, cellIsForeign) !== null) {
          // Route verified indoor maze column metatiles to indoorWall before generic prop rules
          // (e.g. gTileset_FortreeGym 0x210) while keeping col, beh, and isSolid unchanged.
          kind = 'indoorWall';
        } else if (classifyIndoorIceTile(tileset.secondaryKey, mt, col, beh, cellIsForeign) !== null) {
          // Route verified indoor ice platform edges and ice boulders to indoorWall before generic
          // prop rules (e.g. gTileset_SootopolisGym 0x216) while keeping col, beh, and isSolid unchanged.
          kind = 'indoorWall';
        } else if (inRule?.props.has(mt)) {
          kind = 'prop';
          propHeight = Math.min(1.18, inRule.props.get(mt) ?? 0.78);
        } else if (inRule?.walls.has(mt)) {
          kind = col !== 0 ? 'indoorWall' : 'floor';
        } else if (!inRule && outRule?.shrub.has(mt) && col !== 0) {
          kind = 'prop';
          propHeight = 0.72;
        } else if (col !== 0) {
          kind = 'indoorWall';
        } else if (isWarp) {
          kind = 'warp';
        }
      }

      const isSlateportBeachTile =
        isOutdoor &&
        tileset.secondaryKey === 'slateport' &&
        isForeignTile[z * w + x] === 0 &&
        isSlateportBeachPropTile(mt);
      if (
        isForeignTile[z * w + x] === 0 &&
        !isSlateportBeachTile &&
        col === 0 &&
        mt !== 0x03ff &&
        !isWater &&
        kind !== 'grass' &&
        kind !== 'longGrass' &&
        kind !== 'flower' &&
        kind !== 'roof'
      ) {
        floorCounts.set(mt, (floorCounts.get(mt) ?? 0) + 1);
      }

      const isSolid =
        kind === 'roof' ||
        kind === 'wall' ||
        kind === 'indoorWall' ||
        kind === 'cliff' ||
        kind === 'tree' ||
        kind === 'treePart' ||
        kind === 'rock' ||
        kind === 'hedge' ||
        kind === 'shrub' ||
        kind === 'fence' ||
        kind === 'sign' ||
        kind === 'prop' ||
        kind === 'door';

      cells[z * w + x] = {
        mt,
        col,
        beh,
        elev,
        surfaceY,
        kind,
        floorMt: mt,
        propHeight,
        propKind,
        buildingId: -1,
        isWater,
        isDoor,
        isSolid,
        isBridgeDeck,
        fitting: fixture,
        deck: style ? { style, dx: 0, dz: 0 } : undefined,
      };
    }
  }

  const hall = emitStylized && !isOutdoor && !isCave ? hallPlan(cells,w,tileset.secondaryKey) : undefined;
  if (hall) for (let i=0;i<cells.length;i++) {
    const c=cells[i];
    // The stepped border of the central hall is one continuous wall.
    const consoleTile = hall.archive && Math.floor(i/w)===hall.front && Math.abs(i%w-hall.center)<=1;
    if (consoleTile) c.kind='prop';
    else if (c.col && c.kind==='prop') c.kind='indoorWall';
  }
  const furniture = emitStylized && !isOutdoor && !isCave && !isUnderwater
    ? locateFurniture(cells, w, tileset.secondaryKey, isForeignTile) : undefined;
  if (emitStylized && !isOutdoor && !isCave) {
    // Use the back row of a two-deep partition for wall fixtures so the
    // full face fits at interaction distance. Keep isolated partitions closed.
    for (let i=w; i<cells.length; i++) {
      const c=cells[i];
      if ((c.fitting==='clock' || c.fitting==='chart') && cells[i-w].kind==='indoorWall' &&
          cells[i+w]?.col===0 && !cells[i-w].fitting) c.kind='prop';
    }
  }
  if (furniture) for (const i of furniture.keys()) {
    const c = cells[i];
    c.kind = 'prop';
    c.propHeight = 0.48;
    c.isSolid = true;
  }

  if (emitStylized && isOutdoor && tileset.secondaryKey === 'fortree') {
    // Reserve only the three blocked rows behind an elevated front door.
    // A nearby canopy or a similarly numbered tile in a seam is unrelated.
    for (let z=2; z<h-1; z++) for (let x=1; x<w-1; x++) {
      const i = z*w+x;
      if (isForeignTile[i] || !cells[i].isDoor || cells[i].mt !== 0x235 ||
          cells[i+w].deck?.style !== 'landing' || cells[i-w].mt !== 0x22d) continue;
      for (let v=0; v<=2; v++) for (let u=-1; u<=1; u++) {
        const c = cells[i-v*w+u];
        if (!c.col && !c.isDoor) continue;
        c.kind = 'floor';
        c.treehouse = true;
        c.isSolid = true;
        c.surfaceY = SPAN_HEIGHT;
      }
    }
  }

  // Resolve the waterfront before searching for water by colour. The blue
  // glass row in a pier building can have more blue pixels than the sea.
  const lots = emitStylized && isOutdoor ? identifyBuildings(cells,w,isForeignTile,tileset.secondaryKey) : undefined;
  // Reclassify outdoor water-surface ripples (e.g. Route 103 0x150/151/158/159) and coastal sea boulders
  // (e.g. 0x164/165/16c/16d/175/176/17d/17e) so ocean rocks never extrude into vertical blue-water cliff walls.
  let defaultWaterMt = -1;
  if (isOutdoor) {
    const waterCounts = new Map<number, number>();
    const waterMetricsCache = new Map<number, WaterTileMetrics>();
    const getWaterMetrics = (mt: number) => {
      let m = waterMetricsCache.get(mt);
      if (!m) {
        m = analyzeWaterTilePixels(atlas, mt);
        waterMetricsCache.set(mt, m);
      }
      return m;
    };
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (isForeignTile[i] === 0 && c.isWater && c.mt !== 0x03ff) {
        const wm = getWaterMetrics(c.mt);
        if (wm.bluePx >= 220) {
          waterCounts.set(c.mt, (waterCounts.get(c.mt) ?? 0) + 1);
        }
      }
    }
    let bestWaterCnt = -1;
    for (const [mt, cnt] of waterCounts) {
      if (cnt > bestWaterCnt) {
        bestWaterCnt = cnt;
        defaultWaterMt = mt;
      }
    }

    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let z = 0; z < h; z++) {
        for (let x = 0; x < w; x++) {
          const idx = z * w + x;
          const c = cells[idx];
          if (c.isWater || c.mt === 0x03ff || explicitWallFlags[idx] === 1 || isForeignTile[idx] === 1 || lots?.has(idx)) continue;
          if (c.kind !== 'cliff' && c.kind !== 'rock' && c.kind !== 'wall') continue;

          let touchesWater = false;
          for (let dz = -1; dz <= 1 && !touchesWater; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dz === 0) continue;
              const nx = x + dx;
              const nz = z + dz;
              if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
              const nc = cells[nz * w + nx];
              if (nc.isWater || nc.kind === 'seaRock') {
                touchesWater = true;
                break;
              }
            }
          }
          if (!touchesWater) continue;

          const wm = getWaterMetrics(c.mt);
          if (wm.bluePx >= 180 && wm.rockPx <= 64 && wm.greenPx <= 24) {
            c.kind = 'water';
            c.isWater = true;
            changed = true;
          } else if (wm.bluePx >= 10 && wm.rockPx >= 32) {
            c.kind = 'seaRock';
            c.isWater = false;
            c.isSolid = true;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
  }

  // Pick dominant clean ground tile for under trees/props/buildings (falls back to outRule.floor for caves/underwater/truck/ship)
  let defaultFloor = isOutdoor
    ? (outRule?.floor ?? GENERAL_OUTDOOR_RULE.floor)
    : (inRule?.floor ?? outRule?.floor ?? 0);
  if (defaultFloor < 0) defaultFloor = 0;
  let bestCount = -1;
  for (const [mt, cnt] of floorCounts) {
    if (cnt > bestCount) {
      bestCount = cnt;
      defaultFloor = mt;
    }
  }

  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const c = cells[z * w + x];
      if (c.kind === 'floor' || c.kind === 'warp' || c.isWater || c.kind === 'grass' || c.kind === 'longGrass') {
        continue;
      }
      const isFlower = c.kind === 'flower';
      let found = defaultFloor;
      let fallback = -1;
      outer: for (let r = 1; r <= 3; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nIdx = nz * w + nx;
            const nc = cells[nIdx];
            if (
              isForeignTile[nIdx] === 0 &&
              !(isOutdoor && tileset.secondaryKey === 'slateport' && isSlateportBeachPropTile(nc.mt)) &&
              nc.col === 0 &&
              !nc.isWater &&
              nc.kind === 'floor' &&
              nc.mt !== 0x03ff
            ) {
              if (!isFlower || getStats(nc.mt).greenness > 6) {
                found = nc.mt;
                fallback = -1;
                break outer;
              }
              if (fallback < 0) fallback = nc.mt;
            }
          }
        }
      }
      c.floorMt = fallback >= 0 ? fallback : found;
    }
  }

  // Remap foreign-tileset seam cells to safe metatiles present in the active atlas after
  // classification has already used the neighbor's real attributes and tileset rules.
  if (hasSeamStrips) {
    let seamGrassMt = -1;
    let seamGrassCount = -1;
    const gCounts = new Map<number, number>();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (isForeignTile[i] === 0 && (c.kind === 'grass' || c.kind === 'longGrass')) {
        const cnt = (gCounts.get(c.mt) ?? 0) + 1;
        gCounts.set(c.mt, cnt);
        if (cnt > seamGrassCount) {
          seamGrassCount = cnt;
          seamGrassMt = c.mt;
        }
      }
    }
    const useGeneralPrimary = tileset.primaryKey === '' || tileset.primaryKey === 'general';
    for (let i = 0; i < cells.length; i++) {
      if (isForeignTile[i] === 0) continue;
      const c = cells[i];
      if (c.kind === 'water') {
        c.mt = defaultWaterMt >= 0 ? defaultWaterMt : defaultFloor;
      } else if (c.kind === 'grass' || c.kind === 'longGrass') {
        c.mt = seamGrassMt >= 0 ? seamGrassMt : defaultFloor;
      } else if (c.kind === 'tree' || c.kind === 'fence' || c.kind === 'sign') {
        c.mt = useGeneralPrimary ? GENERAL_TREE_ART[2][0] : defaultFloor;
      } else if (c.kind === 'treePart' || c.kind === 'shrub' || c.kind === 'hedge') {
        c.mt = useGeneralPrimary ? GENERAL_TREE_ART[1][0] : defaultFloor;
      } else if (c.kind === 'cliff' || c.kind === 'rock') {
        c.mt = useGeneralPrimary ? 0x68 : defaultFloor;
      } else {
        c.mt = defaultFloor;
      }
    }
  }

  const beachProps: BeachDetectionResult | null =
    isOutdoor && tileset.secondaryKey === 'slateport'
      ? detectSlateportBeachProps(cells, w, h, isForeignTile, tileset.secondaryAttrs !== 0)
      : null;
  let beachSandMt = defaultFloor;
  if (beachProps) {
    // Ground validated beach props on actual clean sand so loungers lose elev=4 cliff risers
    // and parasol canopy colors never turn into isolated grass patches or stone pavers.
    let bestSandCnt = -1;
    let bestSandMt = -1;
    for (const [mt, cnt] of floorCounts) {
      const st = getStats(mt);
      if (st.greenness <= 6 && st.r > st.b + 24 && st.g > st.b + 10 && cnt > bestSandCnt) {
        bestSandCnt = cnt;
        bestSandMt = mt;
      }
    }
    if (bestSandMt >= 0) {
      beachSandMt = bestSandMt;
    } else if (outRule && outRule.floor >= 0) {
      beachSandMt = outRule.floor;
    }
    for (let i = 0; i < cells.length; i++) {
      if (beachProps.sandMask[i]) {
        cells[i].surfaceY = 0;
        cells[i].floorMt = beachSandMt;
      }
    }
  }

  // Detect outdoor multi-tile buildings (contiguous roof+wall+door clusters)
  interface BuildingCluster {
    lot?: BuildingLot;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    wallRows: number;
    roofRows: number;
    tiles: Array<{ x: number; z: number }>;
  }
  const buildings: BuildingCluster[] = [];
  if (isOutdoor) {
    const visited = new Uint8Array(w * h);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const idx = z * w + x;
        if (visited[idx]) continue;
        const k = cells[idx].kind;
        if (k !== 'roof' && k !== 'wall' && k !== 'door') continue;

        const q = [{ x, z }];
        const lot = lots?.get(idx);
        const tiles: Array<{ x: number; z: number }> = [];
        visited[idx] = 1;
        let minX = x, maxX = x, minZ = z, maxZ = z;
        let hasDoor = false;
        let hasRoof = false;
        let hasAnyWall = false;
        let hasExplicitWall = false;
        let blueTruck = 0;

        while (q.length > 0) {
          const cur = q.shift()!;
          tiles.push(cur);
          if (cur.x < minX) minX = cur.x;
          if (cur.x > maxX) maxX = cur.x;
          if (cur.z < minZ) minZ = cur.z;
          if (cur.z > maxZ) maxZ = cur.z;
          const cellIdx = cur.z * w + cur.x;
          const cc = cells[cellIdx];
          if (cc.isDoor) hasDoor = true;
          if (cc.kind === 'roof') hasRoof = true;
          if (cc.kind === 'wall') {
            hasAnyWall = true;
            if (explicitWallFlags[cellIdx] === 1) hasExplicitWall = true;
          }
          const st = getStats(cc.mt);
          if (st.blueness > 16) blueTruck++;

          for (const [dx, dz] of dirs) {
            const nx = cur.x + dx;
            const nz = cur.z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nIdx = nz * w + nx;
            if (visited[nIdx]) continue;
            if (lots?.get(nIdx) !== lot) continue;
            const nk = cells[nIdx].kind;
            if (nk === 'roof' || nk === 'wall' || nk === 'door') {
              visited[nIdx] = 1;
              q.push({ x: nx, z: nz });
            }
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxZ - minZ + 1;
        if (!lot && !hasDoor && bw <= 3 && bh <= 2 && blueTruck >= 2) {
          for (const t of tiles) cells[t.z * w + t.x].kind = 'truck';
          continue;
        }
        if (hasDoor && !hasRoof && !hasAnyWall) {
          // Preserve standalone outdoor entrances (cave mouths, station doors, gates) without cottage geometry.
          continue;
        }
        if (!lot && !hasDoor && !hasRoof && !hasExplicitWall) {
          // Fallback-only outdoor solids lacking roof, explicit wall, or door are terrain rock/cliff formations.
          const fallbackKind: CellKind = tiles.length <= 2 ? 'rock' : 'cliff';
          for (const t of tiles) cells[t.z * w + t.x].kind = fallbackKind;
          continue;
        }
        if (!lot && tiles.length <= 2 && !hasDoor) {
          for (const t of tiles) cells[t.z * w + t.x].kind = 'sign';
          continue;
        }

        const bId = buildings.length;
        let roofMinZ = maxZ;
        let roofMaxZ = minZ;
        for (const t of tiles) {
          const cc = cells[t.z * w + t.x];
          cc.buildingId = bId;
          if (cc.kind === 'roof') {
            if (t.z < roofMinZ) roofMinZ = t.z;
            if (t.z > roofMaxZ) roofMaxZ = t.z;
          }
        }
        buildings.push({
          lot,
          minX, maxX, minZ, maxZ,
          roofRows: Math.max(1, roofMaxZ - roofMinZ + 1),
          wallRows: Math.max(1, maxZ - roofMaxZ),
          tiles,
        });
      }
    }
  }

  // Helper: vertex AO darkening on ground corners (huge HD-2D grounding!)
  const occludesGround = (gx: number, gz: number): number => {
    if (gx < 0 || gz < 0 || gx >= w || gz >= h) return 1;
    const c = cells[gz * w + gx];
    return c.isSolid && c.kind !== 'fence' && c.kind !== 'sign' ? 1 : 0;
  };
  const cornerAo = (cx: number, cz: number): number => {
    const occ =
      occludesGround(cx - 1, cz - 1) +
      occludesGround(cx, cz - 1) +
      occludesGround(cx - 1, cz) +
      occludesGround(cx, cz);
    return occ === 0 ? 1.0 : occ === 1 ? 0.88 : occ === 2 ? 0.76 : 0.66;
  };

  const solid = new MeshBuf(16384);
  const cutout = new MeshBuf(4096);
  const water = new MeshBuf(2048);
  const shadows = new MeshBuf(512);
  const minimap = new Uint8Array(w * h);
  const propPlacements: PropPlacement[] = [];
  const meadowQuads: number[] = [];
  const styled: Record<StylizedSurfaceKey, StyledBuf> | null = emitStylized
    ? {
        grass: new StyledBuf(4096),
        sand: new StyledBuf(2048),
        stone: new StyledBuf(2048),
        cliff: new StyledBuf(2048),
        roof: new StyledBuf(2048),
        wall: new StyledBuf(2048),
        interiorFloor: new StyledBuf(2048),
        ice: new StyledBuf(1024),
      }
    : null;
  const walkableIceSink: WalkableIceSink | null = styled
    ? {
        quad(
          x0, y0, z0, ao0,
          x1, y1, z1, ao1,
          x2, y2, z2, ao2,
          x3, y3, z3, ao3,
          nx, ny, nz,
          r, g, b,
          uvScale,
          layer,
        ) {
          const out = layer === 'ice' ? styled.ice : styled.wall;
          const uScale = layer === 'ice' ? uvScale : 0;
          out.quad(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, x3, y3, z3, ao3, nx, ny, nz, r, g, b, uScale);
        },
        tri(
          x0, y0, z0, ao0,
          x1, y1, z1, ao1,
          x2, y2, z2, ao2,
          nx, ny, nz,
          r, g, b,
          uvScale,
          layer,
        ) {
          const out = layer === 'ice' ? styled.ice : styled.wall;
          const uScale = layer === 'ice' ? uvScale : 0;
          out.tri(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, nx, ny, nz, r, g, b, uScale);
        },
      }
    : null;
  const sampleLinTint = (mt: number, boost = 1.04): [number, number, number] => {
    const st = getStats(mt);
    return [
      Math.min(1, srgbToLinear(st.r) * boost),
      Math.min(1, srgbToLinear(st.g) * boost),
      Math.min(1, srgbToLinear(st.b) * boost),
    ];
  };
  const samplePxLin = (pxSpec: [number, number, number], boost = 1.02): [number, number, number] => {
    const safe = pxSpec[0] & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    const rgba = atlas.composite[(oy + pxSpec[2]) * ATLAS_SIZE + (ox + pxSpec[1])];
    return [
      Math.min(1, srgbToLinear(rgba & 0xff) * boost),
      Math.min(1, srgbToLinear((rgba >> 8) & 0xff) * boost),
      Math.min(1, srgbToLinear((rgba >> 16) & 0xff) * boost),
    ];
  };
  const classifyGroundStyle = (mt: number): StylizedSurfaceKey => {
    if (isUnderwater && tileset.secondaryKey === 'inside_ship') return 'interiorFloor';
    if (isCave) return 'sand';
    if (!isOutdoor) return 'interiorFloor';
    const st = getStats(mt);
    if (st.greenness > 6) return 'grass';
    if (st.r > st.b + 24 && st.g > st.b + 10) return 'sand';
    return 'stone';
  };
  // Retain a little local rock color, with distinct value ranges for the
  // packed dirt trail, cool stone walls and unlit ceiling.
  const caveTint = (mt: number, base: [number, number, number]): [number, number, number] => {
    const [r, g, b] = sampleLinTint(mt);
    return [base[0] + r * 0.18, base[1] + g * 0.14, base[2] + b * 0.18];
  };
  const shouldSkipRole = (role: HybridPropRole): boolean => Boolean(skipPropRoles?.has(role));
  const secKey = tileset.secondaryKey;
  const isCoastalBiome =
    secKey === 'dewford' ||
    secKey === 'slateport' ||
    secKey === 'lilycove' ||
    secKey === 'mossdeep' ||
    secKey === 'pacifidlog' ||
    secKey === 'sootopolis';
  const isDesertBiome = secKey === 'lavaridge' || secKey === 'fallarbor';
  const isPineBiome = secKey === 'fortree' || secKey === 'rustboro' || mapType === 2;
  const tileHash = (gx: number, gz: number): number => {
    let n = Math.imul(gx, 374761393) + Math.imul(gz, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const pickTreeRole = (gx: number, gz: number): HybridPropRole => {
    const hVal = tileHash(gx, gz);
    if (isCoastalBiome && hVal < 0.45) return 'treePalm';
    if (isPineBiome && hVal < 0.42) return 'treePine';
    return hVal < 0.5 ? 'treeOak' : 'treeDetailed';
  };

  const wallH = hall?.height ?? (isCave ? 1.95 : isOutdoor ? 1.48 : 2.02);
  if (styled && hall) {
    emitMosaic(styled.interiorFloor,hall);
    if (hall.archive) recordConsole(styled.wall,hall);
  }
  const roomDecor = !isOutdoor && !isCave && secKey!=='inside_of_truck';
  const residential = roomDecor && ['brendans_mays_house', 'generic_building', 'seashore_house'].includes(secKey);
  const style = roomDecor ? publicStyle(secKey) : undefined;
  const rugAt = (x: number, z: number) => {
    if (x < 0 || x >= w || z < 0 || z >= h) return false;
    const tile = cells[z * w + x];
    if (tile.kind !== 'floor' && tile.kind !== 'warp') return false;
    const { r, g, b } = getStats(tile.mt);
    return b > r + 14 || (r > g + 38 && b > g - 16);
  };
  const accent: Paint = style ? publicAccent(style) : [0.09, 0.53, 0.48];
  let ceilSumR = 0;
  let ceilSumG = 0;
  let ceilSumB = 0;
  let ceilSamples = 0;

  // Detect clean outdoor tall-grass blade metatile (e.g. 0x00d) so overhang tiles (0x1c6/0x1c7 with
  // only a few tree-tip pixels in layer 1) still emit lush full grass blades!
  let grassBladeMt = -1;
  let grassBladeCount = -1;
  const grassCounts = new Map<number, number>();
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.kind === 'grass' || c.kind === 'longGrass') {
      const cnt = (grassCounts.get(c.mt) ?? 0) + 1;
      grassCounts.set(c.mt, cnt);
      if (cnt > grassBladeCount) {
        grassBladeCount = cnt;
        grassBladeMt = c.mt;
      }
    }
  }
  const countOverOpaque = (mt: number): number => {
    const safe = mt & 0x3ff;
    const ox = (safe & (ATLAS_COLS - 1)) * 16;
    const oy = (safe >> 5) * 16;
    let n = 0;
    for (let py = 0; py < 16; py++) {
      const row = (oy + py) * ATLAS_SIZE + ox;
      for (let px = 0; px < 16; px++) {
        if (atlas.over[row + px] !== 0) n++;
      }
    }
    return n;
  };
  const indoorSiding = (() => {
    if (isOutdoor) return null;
    const candidates: number[] = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.kind === 'indoorWall' && c.mt !== 0x03ff) {
        const st = getStats(c.mt);
        const luma = 0.299 * st.r + 0.587 * st.g + 0.114 * st.b;
        if (luma >= 75) candidates.push(c.mt);
      }
    }
    if (candidates.length === 0) return findBuildingSiding(atlas, [defaultFloor]);
    return findBuildingSiding(atlas, candidates);
  })();

  const plainWall = (mt: number) => {
    if (isOutdoor || isCave) return false;
    const st = getStats(mt);
    return st.flat || Math.max(st.r, st.g, st.b) < 18;
  };
  const panelTint = (mt: number): [number, number, number] => {
    const st = getStats(mt);
    const color = st.opaqueCount && Math.max(st.r, st.g, st.b) > 48 ? st : getStats(defaultFloor);
    return [0.56 + srgbToLinear(color.r) * 0.32,
      0.51 + srgbToLinear(color.g) * 0.32, 0.43 + srgbToLinear(color.b) * 0.32];
  };

  const indoorColumnRule = !isOutdoor && !isCave && !isUnderwater
    ? getIndoorColumnRule(tileset.secondaryKey)
    : null;
  const indoorColumnMask = detectIndoorColumnMask(
    cells,
    w,
    h,
    tileset.secondaryKey,
    isForeignTile,
    !isOutdoor && !isCave && !isUnderwater,
  );
  const columnFallbackMts = indoorColumnRule ? [...indoorColumnRule.single].slice(0, 3) : [];
  const sampleColumnAtlasUvs = (sampleMt: number): Record<IndoorColumnPartRole, [number, number]> => {
    const candidates = [sampleMt, ...columnFallbackMts];
    let bestMid: [number, number, number] = [sampleMt, 8, 8];
    let bestDark: [number, number, number] = [sampleMt, 8, 8];
    let bestLight: [number, number, number] = [sampleMt, 8, 8];
    let bestPlinth: [number, number, number] = [sampleMt, 8, 14];
    let bestMidScore = -1e9;
    let bestDarkLuma = 1e9;
    let bestLightLuma = -1e9;
    let bestPlinthScore = -1e9;
    for (const cand of candidates) {
      const safe = cand & 0x3ff;
      const ox = (safe & (ATLAS_COLS - 1)) * 16;
      const oy = (safe >> 5) * 16;
      for (let py = 0; py < 16; py++) {
        const row = (oy + py) * ATLAS_SIZE + ox;
        for (let px = 0; px < 16; px++) {
          const c = atlas.composite[row + px];
          if ((c >>> 24) < 128) continue;
          const r = c & 0xff;
          const g = (c >> 8) & 0xff;
          const b = (c >> 16) & 0xff;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const greenness = g - Math.max(r, b);
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (luma >= 45 && luma <= 165) {
            const score = greenness * 3 - Math.abs(luma - 105);
            if (score > bestMidScore) {
              bestMidScore = score;
              bestMid = [safe, px, py];
            }
          }
          if (luma >= 22 && luma < bestDarkLuma && g >= r) {
            bestDarkLuma = luma;
            bestDark = [safe, px, py];
          }
          if (luma <= 235 && luma > bestLightLuma && g >= b) {
            bestLightLuma = luma;
            bestLight = [safe, px, py];
          }
          if (luma >= 55 && luma <= 135) {
            const pScore = (80 - sat) + greenness * 0.5;
            if (pScore > bestPlinthScore) {
              bestPlinthScore = pScore;
              bestPlinth = [safe, px, py];
            }
          }
        }
      }
      if (bestMidScore > -1e8) break;
    }
    const center = (spec: [number, number, number]): [number, number] => {
      const [u0, v0, u1, v1] = pxUv(spec[0], spec[1], spec[2]);
      return [(u0 + u1) * 0.5, (v0 + v1) * 0.5];
    };
    const mid = center(bestMid);
    const dark = center(bestDark);
    const light = center(bestLight);
    const plinth = center(bestPlinth);
    return {
      shaft: mid,
      flute: dark,
      ridge: mid,
      collar: light,
      cap: light,
      plinth,
      seam: dark,
    };
  };
  const columnAtlasUvCache = new Map<number, Record<IndoorColumnPartRole, [number, number]>>();
  const makeColumnSink = (sampleMt: number): IndoorColumnQuadSink => {
    if (styled) {
      const out = styled.wall;
      return {
        quad(
          x0, y0, z0, nx0, ny0, nz0, u0, v0, ao0,
          x1, y1, z1, nx1, ny1, nz1, u1, v1, ao1,
          x2, y2, z2, nx2, ny2, nz2, u2, v2, ao2,
          x3, y3, z3, nx3, ny3, nz3, u3, v3, ao3,
          r, g, b,
        ) {
          out.vert(x0, y0, z0, nx0, ny0, nz0, u0, v0, r * ao0, g * ao0, b * ao0);
          out.vert(x1, y1, z1, nx1, ny1, nz1, u1, v1, r * ao1, g * ao1, b * ao1);
          out.vert(x2, y2, z2, nx2, ny2, nz2, u2, v2, r * ao2, g * ao2, b * ao2);
          out.vert(x0, y0, z0, nx0, ny0, nz0, u0, v0, r * ao0, g * ao0, b * ao0);
          out.vert(x2, y2, z2, nx2, ny2, nz2, u2, v2, r * ao2, g * ao2, b * ao2);
          out.vert(x3, y3, z3, nx3, ny3, nz3, u3, v3, r * ao3, g * ao3, b * ao3);
        },
      };
    }
    let uvs = columnAtlasUvCache.get(sampleMt);
    if (!uvs) {
      uvs = sampleColumnAtlasUvs(sampleMt);
      columnAtlasUvCache.set(sampleMt, uvs);
    }
    return {
      quad(
        x0, y0, z0, nx0, ny0, nz0, _u0, _v0, ao0,
        x1, y1, z1, nx1, ny1, nz1, _u1, _v1, ao1,
        x2, y2, z2, nx2, ny2, nz2, _u2, _v2, ao2,
        x3, y3, z3, nx3, ny3, nz3, _u3, _v3, ao3,
        _r, _g, _b, role,
      ) {
        const [u, v] = uvs![role];
        solid.vert(x0, y0, z0, nx0, ny0, nz0, u, v, ao0, 0);
        solid.vert(x1, y1, z1, nx1, ny1, nz1, u, v, ao1, 0);
        solid.vert(x2, y2, z2, nx2, ny2, nz2, u, v, ao2, 0);
        solid.vert(x0, y0, z0, nx0, ny0, nz0, u, v, ao0, 0);
        solid.vert(x2, y2, z2, nx2, ny2, nz2, u, v, ao2, 0);
        solid.vert(x3, y3, z3, nx3, ny3, nz3, u, v, ao3, 0);
      },
    };
  };

  const indoorIceRule = !isOutdoor && !isCave && !isUnderwater
    ? getIndoorIceRule(tileset.secondaryKey)
    : null;
  const indoorIceMask = detectIndoorIceMask(
    cells,
    w,
    h,
    tileset.secondaryKey,
    isForeignTile,
    !isOutdoor && !isCave && !isUnderwater,
  );
  const sampleIceAtlasUvs = (sampleMt: number): Record<IndoorIcePartRole, [number, number]> => {
    const candidates = indoorIceRule
      ? [sampleMt, ...[...indoorIceRule.boulders].slice(0, 2), 0x24a, 0x252]
      : [sampleMt];
    let bestLight: [number, number, number] = [sampleMt, 8, 8];
    let bestMid: [number, number, number] = [sampleMt, 8, 8];
    let bestDark: [number, number, number] = [sampleMt, 8, 8];
    let bestCyan: [number, number, number] = [sampleMt, 8, 8];
    let bestCobalt: [number, number, number] = [sampleMt, 8, 8];
    let bestLilac: [number, number, number] = [sampleMt, 8, 8];
    let bestLightLuma = -1e9;
    let bestDarkLuma = 1e9;
    let bestMidScore = -1e9;
    let bestCyanScore = -1e9;
    let bestCobaltScore = -1e9;
    let bestLilacScore = -1e9;
    for (const cand of candidates) {
      const safe = cand & 0x3ff;
      const ox = (safe & (ATLAS_COLS - 1)) * 16;
      const oy = (safe >> 5) * 16;
      for (let py = 0; py < 16; py++) {
        const row = (oy + py) * ATLAS_SIZE + ox;
        for (let px = 0; px < 16; px++) {
          const c = atlas.composite[row + px];
          if ((c >>> 24) < 128) continue;
          const r = c & 0xff;
          const g = (c >> 8) & 0xff;
          const b = (c >> 16) & 0xff;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const blueness = b - Math.max(r, g * 0.72);
          if (luma > bestLightLuma) {
            bestLightLuma = luma;
            bestLight = [safe, px, py];
          }
          if (luma >= 18 && luma < bestDarkLuma) {
            bestDarkLuma = luma;
            bestDark = [safe, px, py];
          }
          const mScore = -Math.abs(luma - 155) + (b - r) * 0.4;
          if (mScore > bestMidScore) {
            bestMidScore = mScore;
            bestMid = [safe, px, py];
          }
          const cScore = (b + g) * 0.5 - r + (luma > 130 ? 40 : 0);
          if (cScore > bestCyanScore) {
            bestCyanScore = cScore;
            bestCyan = [safe, px, py];
          }
          const cbScore = blueness * 2 - Math.abs(luma - 88);
          if (cbScore > bestCobaltScore) {
            bestCobaltScore = cbScore;
            bestCobalt = [safe, px, py];
          }
          const lScore = (r + b) * 0.5 - g + (luma >= 90 && luma <= 190 ? 35 : 0);
          if (lScore > bestLilacScore) {
            bestLilacScore = lScore;
            bestLilac = [safe, px, py];
          }
        }
      }
      if (bestLightLuma > 190 && bestCobaltScore > 0) break;
    }
    const center = (spec: [number, number, number]): [number, number] => {
      const [u0, v0, u1, v1] = pxUv(spec[0], spec[1], spec[2]);
      return [(u0 + u1) * 0.5, (v0 + v1) * 0.5];
    };
    const light = center(bestLight);
    const mid = center(bestMid);
    const dark = center(bestDark);
    const cyan = center(bestCyan);
    const cobalt = center(bestCobalt);
    const lilac = center(bestLilac);
    return {
      groove: dark,
      plinth: cobalt,
      lilacBand: lilac,
      lilacHi: mid,
      bevelFace: mid,
      rim: light,
      cap: light,
      highlight: light,
      crystalShadow: dark,
      crystalCore: cobalt,
      crystalMid: cobalt,
      crystalCyan: cyan,
      crystalRim: light,
      crystalPeak: light,
    };
  };
  const iceAtlasUvCache = new Map<number, Record<IndoorIcePartRole, [number, number]>>();
  const makeIceSink = (sampleMt: number, iceKind: IndoorIceKind): IndoorIceQuadSink => {
    if (styled) {
      // Edges use matte frosted-stone wall grain (roughness=0.88); boulders use satin
      // tile-interior grain (roughness=0.54) so crystalline highlights pop cleanly.
      const out = iceKind === 'boulder' ? styled.interiorFloor : styled.wall;
      return {
        quad(
          x0, y0, z0, nx0, ny0, nz0, u0, v0, ao0,
          x1, y1, z1, nx1, ny1, nz1, u1, v1, ao1,
          x2, y2, z2, nx2, ny2, nz2, u2, v2, ao2,
          x3, y3, z3, nx3, ny3, nz3, u3, v3, ao3,
          r, g, b,
        ) {
          out.vert(x0, y0, z0, nx0, ny0, nz0, u0, v0, r * ao0, g * ao0, b * ao0);
          out.vert(x1, y1, z1, nx1, ny1, nz1, u1, v1, r * ao1, g * ao1, b * ao1);
          out.vert(x2, y2, z2, nx2, ny2, nz2, u2, v2, r * ao2, g * ao2, b * ao2);
          out.vert(x0, y0, z0, nx0, ny0, nz0, u0, v0, r * ao0, g * ao0, b * ao0);
          out.vert(x2, y2, z2, nx2, ny2, nz2, u2, v2, r * ao2, g * ao2, b * ao2);
          out.vert(x3, y3, z3, nx3, ny3, nz3, u3, v3, r * ao3, g * ao3, b * ao3);
        },
        tri(
          x0, y0, z0, nx0, ny0, nz0, u0, v0, ao0,
          x1, y1, z1, nx1, ny1, nz1, u1, v1, ao1,
          x2, y2, z2, nx2, ny2, nz2, u2, v2, ao2,
          r, g, b,
        ) {
          out.vert(x0, y0, z0, nx0, ny0, nz0, u0, v0, r * ao0, g * ao0, b * ao0);
          out.vert(x1, y1, z1, nx1, ny1, nz1, u1, v1, r * ao1, g * ao1, b * ao1);
          out.vert(x2, y2, z2, nx2, ny2, nz2, u2, v2, r * ao2, g * ao2, b * ao2);
        },
      };
    }
    let uvs = iceAtlasUvCache.get(sampleMt);
    if (!uvs) {
      uvs = sampleIceAtlasUvs(sampleMt);
      iceAtlasUvCache.set(sampleMt, uvs);
    }
    return {
      quad(
        x0, y0, z0, nx0, ny0, nz0, _u0, _v0, ao0,
        x1, y1, z1, nx1, ny1, nz1, _u1, _v1, ao1,
        x2, y2, z2, nx2, ny2, nz2, _u2, _v2, ao2,
        x3, y3, z3, nx3, ny3, nz3, _u3, _v3, ao3,
        _r, _g, _b, role,
      ) {
        const [u, v] = uvs![role];
        solid.vert(x0, y0, z0, nx0, ny0, nz0, u, v, ao0, 0);
        solid.vert(x1, y1, z1, nx1, ny1, nz1, u, v, ao1, 0);
        solid.vert(x2, y2, z2, nx2, ny2, nz2, u, v, ao2, 0);
        solid.vert(x0, y0, z0, nx0, ny0, nz0, u, v, ao0, 0);
        solid.vert(x2, y2, z2, nx2, ny2, nz2, u, v, ao2, 0);
        solid.vert(x3, y3, z3, nx3, ny3, nz3, u, v, ao3, 0);
      },
      tri(
        x0, y0, z0, nx0, ny0, nz0, _u0, _v0, ao0,
        x1, y1, z1, nx1, ny1, nz1, _u1, _v1, ao1,
        x2, y2, z2, nx2, ny2, nz2, _u2, _v2, ao2,
        _r, _g, _b, role,
      ) {
        const [u, v] = uvs![role];
        solid.vert(x0, y0, z0, nx0, ny0, nz0, u, v, ao0, 0);
        solid.vert(x1, y1, z1, nx1, ny1, nz1, u, v, ao1, 0);
        solid.vert(x2, y2, z2, nx2, ny2, nz2, u, v, ao2, 0);
      },
    };
  };

  // Reclassify solid indoor floor/platform tiles occupied by visible ground-level actors
  // (plus any bounded contiguous same-base covered-layer platform connected to walkable steps)
  // so actors are never occluded behind auto-classified wall or prop slabs.
  if (!isOutdoor && !isCave && !isUnderwater && occupiedIndoorActors && occupiedIndoorActors.length > 0) {
    const MAX_PLATFORM_CELLS = 24;
    const isReclassifiable = (cell: SceneCell, idx: number): boolean =>
      cell.mt !== 0x03ff &&
      cell.beh === 0 &&
      indoorColumnMask[idx] === 0 &&
      indoorIceMask[idx] === 0 &&
      (cell.kind === 'indoorWall' || (cell.kind === 'prop' && cell.propKind === null));
    const getLayerType = (mt: number): number =>
      (getMetatileAttr(views, mt, tileset.primaryAttrs, tileset.secondaryAttrs) >> 12) & 0x03;
    const getLayer0Key = (mt: number): string | null => {
      const ptr = mt < 512 ? tileset.primaryMetatiles : tileset.secondaryMetatiles;
      const localMt = mt < 512 ? mt : mt - 512;
      if (!ptr || localMt < 0 || localMt >= 512) return null;
      const off = (ptr >>> 1) + localMt * 8;
      if (off + 3 >= views.u16.length) return null;
      const t0 = views.u16[off] & 0x03ff;
      const t1 = views.u16[off + 1] & 0x03ff;
      const t2 = views.u16[off + 2] & 0x03ff;
      const t3 = views.u16[off + 3] & 0x03ff;
      if (t0 === 0 && t1 === 0 && t2 === 0 && t3 === 0) return null;
      return `${t0},${t1},${t2},${t3}`;
    };

    const expandedSeeds = new Set<number>();
    const dirs4: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const actor of occupiedIndoorActors) {
      if (actor.x < 0 || actor.z < 0 || actor.x >= w || actor.z >= h) continue;
      const seedIdx = actor.z * w + actor.x;
      const seed = cells[seedIdx];
      if (seed.col === 0 || !isReclassifiable(seed, seedIdx)) continue;
      const actorY = resolveSurfaceY(actor.elevation, false, false, false);
      if (Math.abs(actorY - seed.surfaceY) > 0.12) continue;

      seed.kind = 'floor';
      seed.isSolid = false;

      if (expandedSeeds.has(seedIdx) || getLayerType(seed.mt) !== 1) continue;
      const baseKey = getLayer0Key(seed.mt);
      if (!baseKey) continue;

      const visited = new Uint8Array(w * h);
      const queue: Array<[number, number]> = [[actor.x, actor.z]];
      const component: number[] = [seedIdx];
      visited[seedIdx] = 1;
      expandedSeeds.add(seedIdx);
      let touchesWalkableBase = false;
      let overflow = false;

      while (queue.length > 0 && !overflow) {
        const [cx, cz] = queue.shift()!;
        for (const [dx, dz] of dirs4) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const nIdx = nz * w + nx;
          if (visited[nIdx]) continue;
          const nc = cells[nIdx];
          if (
            nc.mt === 0x03ff ||
            nc.beh !== 0 ||
            Math.abs(nc.surfaceY - seed.surfaceY) > 0.01 ||
            getLayerType(nc.mt) !== 1 ||
            getLayer0Key(nc.mt) !== baseKey
          ) {
            continue;
          }
          visited[nIdx] = 1;
          if (nc.col === 0) {
            touchesWalkableBase = true;
            continue;
          }
          if (!isReclassifiable(nc, nIdx) && nc.kind !== 'floor') continue;
          component.push(nIdx);
          expandedSeeds.add(nIdx);
          if (component.length > MAX_PLATFORM_CELLS) {
            overflow = true;
            break;
          }
          queue.push([nx, nz]);
        }
      }

      if (!overflow && touchesWalkableBase) {
        for (const ci of component) {
          cells[ci].kind = 'floor';
          cells[ci].isSolid = false;
        }
      }
    }
  }

  if (styled && isOutdoor) {
    for (const c of cells) {
      if (c.isWater || c.kind === 'seaRock') c.surfaceY = -0.09;
    }
    resolveDecks(cells, w);
  }

  const drawCliff = styled && isOutdoor ? cliffBuilder(cells, w, h, tileHash,
    isCoastalBiome, climate === 'sand' || isDesertBiome, climate === 'ash') : null;

  // 1) Build terrain floor, water banks, grass tufts, flowers, ceilings & non-building props
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const c = cells[z * w + x];

      // Minimap classification
      if (c.isDoor || c.kind === 'warp' || c.beh === MB_WATER_SOUTH_ARROW_WARP) minimap[z * w + x] = 5;
      else if (c.isWater) minimap[z * w + x] = 2;
      else if (c.kind === 'tree' || c.kind === 'treePart') minimap[z * w + x] = 3;
      else if (c.buildingId >= 0 || c.treehouse) minimap[z * w + x] = 4;
      else if (c.kind === 'grass' || c.kind === 'longGrass') minimap[z * w + x] = 6;
      else if (c.isSolid) minimap[z * w + x] = 1;
      else minimap[z * w + x] = 0;

      if (styled && (c.deck || c.treehouse)) {
        if (c.deck) emitDeck(styled.wall, cells, w, x, z);
        else if (c.isDoor) {
          emitTreehouse(styled.wall, x+0.5, z+1, tileHash(x,z));
          addSoftShadow(shadows, x+0.5, 0.01, z-0.5, 1.63, 1.45, 0.47);
        }
        if (c.overWater) {
          const [u0, v0, u1, v1] = mtUv(defaultWaterMt < 0 ? c.mt : defaultWaterMt);
          water.quad(x, -0.09, z+1, u0,v1,1,0, x+1, -0.09, z+1, u1,v1,1,0,
            x+1, -0.09, z, u1,v0,1,0, x, -0.09, z, u0,v0,1,0, 0,1,0);
        } else {
          styled.grass.quad(x,0,z+1,0.84, x+1,0,z+1,0.84, x+1,0,z,0.84, x,0,z,0.84,
            0,1,0, 0.38,0.63,0.19,0.36);
        }
        // A full riser here would close off the passage beneath the deck.
        continue;
      }

      // Submerged maps use water behaviors for surfacing. The player is
      // already below the waterline, so the visible floor is the seabed.
      if (c.isWater && !(styled && isUnderwater)) {
        const needsBank = (nc: SceneCell) => !nc.isWater && !nc.overWater && nc.kind !== 'seaRock';
        if (c.beh === MB_WATERFALL && styled) {
          // The shared height field below raises both banks and the pool at
          // the head of the fall. Only the exposed lip and foot carry foam.
          const top = z === 0 || cells[(z - 1) * w + x].beh !== MB_WATERFALL ? 1.32 : 1;
          const bottom = z + 1 === h || cells[(z + 1) * w + x].beh !== MB_WATERFALL ? 1.37 : 1;
          const [u0, v0, u1, v1] = mtUv(c.mt);
          water.quad(x, -0.09, z + 1, u0, v1, bottom, -1, x + 1, -0.09, z + 1, u1, v1, bottom, -1,
            x + 1, -0.09, z, u1, v0, top, -1, x, -0.09, z, u0, v0, top, -1, 0, 1, 0);
        } else if (c.beh === MB_WATERFALL) {
          emitWaterfallCell(water, atlas, cells, w, h, x, z, c);
        } else {
          const [u0, v0, u1, v1] = mtUv(c.mt);
          const banks = (z > 0 && needsBank(cells[(z - 1) * w + x]) ? 1 : 0)
            | (z + 1 < h && needsBank(cells[(z + 1) * w + x]) ? 2 : 0)
            | (x > 0 && needsBank(cells[z * w + x - 1]) ? 4 : 0)
            | (x + 1 < w && needsBank(cells[z * w + x + 1]) ? 8 : 0);
          const tag = styled ? waterTag(c.beh, banks) : 0;
          water.quad(
            x, -0.09, z + 1, u0, v1, 1, tag,
            x + 1, -0.09, z + 1, u1, v1, 1, tag,
            x + 1, -0.09, z, u1, v0, 1, tag,
            x, -0.09, z, u0, v0, 1, tag,
            0, 1, 0,
          );
        }
        // Subtle shoreline side walls wherever water meets dry land (skip seaRock, which already sits over water)
        const bankMt = defaultFloor;
        const [bu0, bv0, bu1, bv1] = mtUv(bankMt);
        if (styled) {
          const bankKey: StylizedSurfaceKey = isCave ? 'cliff' : 'sand';
          const [br, bg, bb] = sampleLinTint(bankMt, 0.96);
          if (z > 0 && needsBank(cells[(z - 1) * w + x])) {
            styled[bankKey].quad(x, -0.18, z, 0.58, x + 1, -0.18, z, 0.58, x + 1, 0, z, 0.9, x, 0, z, 0.9, 0, 0, 1, br, bg, bb, 0.45);
          }
          if (z + 1 < h && needsBank(cells[(z + 1) * w + x])) {
            styled[bankKey].quad(x + 1, -0.18, z + 1, 0.58, x, -0.18, z + 1, 0.58, x, 0, z + 1, 0.9, x + 1, 0, z + 1, 0.9, 0, 0, -1, br, bg, bb, 0.45);
          }
          if (x > 0 && needsBank(cells[z * w + (x - 1)])) {
            styled[bankKey].quad(x, -0.18, z + 1, 0.58, x, -0.18, z, 0.58, x, 0, z, 0.9, x, 0, z + 1, 0.9, 1, 0, 0, br, bg, bb, 0.45);
          }
          if (x + 1 < w && needsBank(cells[z * w + (x + 1)])) {
            styled[bankKey].quad(x + 1, -0.18, z, 0.58, x + 1, -0.18, z + 1, 0.58, x + 1, 0, z + 1, 0.9, x + 1, 0, z, 0.9, -1, 0, 0, br, bg, bb, 0.45);
          }
        } else {
          if (z > 0 && needsBank(cells[(z - 1) * w + x])) {
            solid.quad(x, -0.18, z, bu0, bv1, 0.55, 0, x + 1, -0.18, z, bu1, bv1, 0.55, 0, x + 1, 0, z, bu1, bv0, 0.85, 0, x, 0, z, bu0, bv0, 0.85, 0, 0, 0, 1);
          }
          if (z + 1 < h && needsBank(cells[(z + 1) * w + x])) {
            solid.quad(x + 1, -0.18, z + 1, bu0, bv1, 0.55, 0, x, -0.18, z + 1, bu1, bv1, 0.55, 0, x, 0, z + 1, bu1, bv0, 0.85, 0, x + 1, 0, z + 1, bu0, bv0, 0.85, 0, 0, 0, -1);
          }
          if (x > 0 && needsBank(cells[z * w + (x - 1)])) {
            solid.quad(x, -0.18, z + 1, bu0, bv1, 0.55, 0, x, -0.18, z, bu1, bv1, 0.55, 0, x, 0, z, bu1, bv0, 0.85, 0, x, 0, z + 1, bu0, bv0, 0.85, 0, 1, 0, 0);
          }
          if (x + 1 < w && needsBank(cells[z * w + (x + 1)])) {
            solid.quad(x + 1, -0.18, z, bu0, bv1, 0.55, 0, x + 1, -0.18, z + 1, bu1, bv1, 0.55, 0, x + 1, 0, z + 1, bu1, bv0, 0.85, 0, x + 1, 0, z, bu0, bv0, 0.85, 0, -1, 0, 0);
          }
        }
        continue;
      }

      if (c.kind === 'seaRock') {
        // Render clean flat water underneath (no floating grass lip) + low earthy stepped coastal boulder
        const underWaterMt = defaultWaterMt >= 0 ? defaultWaterMt : c.floorMt;
        const [wu0, wv0, wu1, wv1] = mtUv(underWaterMt);
        const ring = styled ? BOULDER_FOAM : 0;
        water.quad(
          x, -0.09, z + 1, wu0, wv1, 1, ring,
          x + 1, -0.09, z + 1, wu1, wv1, 1, ring,
          x + 1, -0.09, z, wu1, wv0, 1, ring,
          x, -0.09, z, wu0, wv0, 1, ring,
          0, 1, 0,
        );
        const wm = analyzeWaterTilePixels(atlas, c.mt);
        const rockRatio = wm.rockPx / Math.max(1, wm.rockPx + wm.bluePx);
        propPlacements.push({
          role: 'rock',
          x: x + 0.5,
          y: -0.09,
          z: z + 0.5,
          yaw: tileHash(x, z) * Math.PI * 2,
          scale: rockRatio < 0.36 ? 0.65 : 0.92,
          height: rockRatio < 0.36 ? 0.36 : 0.62,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole('rock')) {
          const [rMt, rpx, rpy] = findRockTexPixel(atlas, c.mt);
          if (rockRatio < 0.36) {
            // Narrow coastal bank / rocky rim peeking over water
            addPixelBox(solid, x + 0.08, -0.12, z + 0.08, x + 0.92, 0.22, z + 0.92, rMt, rpx, rpy, 0.72, 0.94);
          } else {
            // Stepped natural coastal boulder sitting cleanly in water
            addPixelBox(solid, x + 0.06, -0.12, z + 0.06, x + 0.94, 0.30, z + 0.94, rMt, rpx, rpy, 0.70, 0.92);
            addPixelBox(solid, x + 0.16, 0.28, z + 0.16, x + 0.84, 0.52, z + 0.84, rMt, rpx, rpy, 0.82, 1.02);
          }
        }
        continue;
      }

      const gMt =
        beachProps?.sandMask[z * w + x]
          ? beachSandMt
          : c.mt === 0x03ff
            ? defaultFloor
            : c.kind === 'floor' || c.kind === 'warp' || c.kind === 'grass' || c.kind === 'longGrass'
              ? c.mt
              : c.floorMt;
      const gBeh =
        gMt === c.mt
          ? c.beh
          : getMetatileAttr(views, gMt, tileset.primaryAttrs, tileset.secondaryAttrs) & 0xff;
      const gRawIceState =
        styled && !isOutdoor && !isUnderwater
          ? classifyWalkableIceTile(
              tileset.secondaryKey,
              gMt,
              gMt === c.mt ? c.col : 0,
              gBeh,
              isForeignTile[z * w + x] !== 0,
              isCave,
            )
          : null;
      // Never place a broken pit or cracked fracture underneath a solid boulder/wall/edge.
      const gIceState =
        gMt !== c.mt && (gRawIceState === 'cracked' || gRawIceState === 'broken')
          ? 'intact'
          : gRawIceState;
      const ySurf = c.surfaceY;
      const [gu0, gv0, gu1, gv1] = mtUv(gMt);
      const ao00 = cornerAo(x, z);
      const ao10 = cornerAo(x + 1, z);
      const ao11 = cornerAo(x + 1, z + 1);
      const ao01 = cornerAo(x, z + 1);
      const groundStyleKey = styled ? (gIceState !== null ? 'ice' : classifyGroundStyle(gMt)) : null;
      const iceGroundTint = gIceState !== null ? getWalkableIceTint(gIceState, isCave) : null;
      const groundTint: Paint | null = !styled ? null : iceGroundTint
        ? ([iceGroundTint[0], iceGroundTint[1], iceGroundTint[2]] as [number, number, number])
        : isUnderwater ? (c.beh === 0x19 || c.beh === MB_SEAWEED_NO_SURFACING
          ? [0.14, 0.32, 0.38] : secKey === 'inside_ship' ? [0.41, 0.62, 0.67] : [0.51, 0.77, 0.68])
        : isCave ? caveTint(gMt, [0.44, 0.305, 0.205]) : sampleLinTint(gMt, isOutdoor ? 1.18 : 1.08);
      const flight = styled && !isOutdoor && !isCave && !isForeignTile[z*w+x]
        ? indoorFlight(secKey, c.mt, c.beh) : undefined;
      if (styled && flight) {
        // The flight owns its landing. A regular floor would cap a down staircase.
        emitIndoorFlight(styled.wall, x, ySurf, z, flight, accent);
      } else if (styled && walkableIceSink && gIceState !== null) {
        emitWalkableIceTile(
          walkableIceSink,
          gIceState,
          x,
          ySurf,
          z,
          ao00,
          ao10,
          ao11,
          ao01,
          isCave,
          gMt !== c.mt,
        );
      } else if (styled && groundStyleKey && groundTint) {
        const rug = residential && rugAt(x, z);
        const boards = residential && !rug && groundStyleKey === 'interiorFloor';
        const tint = hall ? hall.color.map((value,i)=>0.268+0.52*value+0.14*groundTint[i]) :
          boards ? [0.83, 0.49, 0.22] : groundTint;
        if (groundStyleKey === 'grass') meadowQuads.push(styled.grass.len);
        styled[boards ? 'wall' : groundStyleKey].quad(
          x, ySurf, z + 1, ao01,
          x + 1, ySurf, z + 1, ao11,
          x + 1, ySurf, z, ao10,
          x, ySurf, z, ao00,
          0, 1, 0,
          tint[0], tint[1], tint[2],
          rug ? 0 : groundStyleKey === 'interiorFloor' ? 0.5 : 0.36,
        );
        if (rug) {
          // Bind only the outside of a contiguous rug, leaving no tile seams.
          const edging = (x0: number, z0: number, x1: number, z1: number) => {
            const y = ySurf + 0.004;
            styled.interiorFloor.quad(x0, y, z1, 1, x1, y, z1, 1, x1, y, z0, 1, x0, y, z0, 1,
              0, 1, 0, 0.98, 0.82, 0.51, 0);
          };
          const west = !rugAt(x - 1, z), east = !rugAt(x + 1, z);
          const north = !rugAt(x, z - 1), south = !rugAt(x, z + 1);
          for (const [offset, width] of [[0.055, 0.042], [0.15, 0.016]]) {
            const x0 = west ? x + offset : x, x1 = east ? x + 1 - offset : x + 1;
            const z0 = north ? z + offset : z, z1 = south ? z + 1 - offset : z + 1;
            if (north) edging(x0, z0, x1, z0 + width);
            if (south) edging(x0, z1 - width, x1, z1);
            if (west) edging(x0, north ? z0 + width : z0, x0 + width, south ? z1 - width : z1);
            if (east) edging(x1 - width, north ? z0 + width : z0, x1, south ? z1 - width : z1);
          }
        }
        if (isOutdoor && (c.kind === 'floor' || c.kind === 'flower') && groundStyleKey === 'grass' && c.mt !== 0x03ff) {
          const seed = tileHash(x, z);
          if (c.kind === 'floor' && seed < 0.32) {
            emitMeadowTuft(styled.grass, x + 0.15 + seed * 2.2, ySurf,
              z + 0.15 + tileHash(x + 9, z) * 0.7, 0.65 + seed, seed * 21);
          }
          // Only the grass side owns a verge. Leave stairs, water, doorways
          // and changes of elevation untouched.
          for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            const xx = x + dx, zz = z + dz;
            if (xx < 0 || xx >= w || zz < 0 || zz >= h) continue;
            const other = cells[zz * w + xx];
            if (other.kind !== 'floor' || other.surfaceY !== ySurf || classifyGroundStyle(other.mt) !== 'sand') continue;
            const ex = x + 0.5 + dx * 0.5, ez = z + 0.5 + dz * 0.5;
            const sy = ySurf + 0.003;
            for (let i = 0; i < 8; i++) {
              const t = (i + 0.5) / 8 - 0.5;
              const px = ex + dz * t, pz = ez - dx * t;
              const jitter = tileHash(x * 8 + i + dx, z * 8 - i + dz);
              const spread = 0.018 + jitter * 0.082;
              styled.grass.tri(px - 0.0625 * dz, sy, pz + 0.0625 * dx, 0.98,
                px + spread * dx, sy, pz + spread * dz, 1.14,
                px + 0.0625 * dz, sy, pz - 0.0625 * dx, 0.98, 0, 1, 0, ...groundTint, 0.36);
              if (jitter > 0.68) emitMeadowTuft(styled.grass, px, ySurf, pz, jitter, 8 * jitter);
            }
          }
        }
      } else {
        solid.quad(
          x, ySurf, z + 1, gu0, gv1, ao01, 0,
          x + 1, ySurf, z + 1, gu1, gv1, ao11, 0,
          x + 1, ySurf, z, gu1, gv0, ao10, 0,
          x, ySurf, z, gu0, gv0, ao00, 0,
          0, 1, 0,
        );
      }

      // Vertical riser skirts wherever elevated ground/bridges step above lower neighbors
      if (ySurf > -0.08) {
        const emitRiser = (nx: number, nz: number, x0: number, z0: number, x1: number, z1: number, rnx: number, rnz: number) => {
          const nc = nx >= 0 && nz >= 0 && nx < w && nz < h ? cells[nz * w + nx] : null;
          const nY = nc ? nc.surfaceY : (c.isBridgeDeck ? -0.09 : 0);
          if (ySurf - nY > 0.04) {
            if (styled && isOutdoor) {
              terrace(styled.cliff, x0, z0, x1, z1, nY, ySurf, groundStyleKey === 'grass',
                groundStyleKey === 'sand', isCoastalBiome);
            } else if (styled && groundTint) {
              const rKey: StylizedSurfaceKey = c.isBridgeDeck ? 'wall' : 'cliff';
              styled[rKey].quad(x0, nY, z0, 0.68, x1, nY, z1, 0.68, x1, ySurf, z1, 0.92, x0, ySurf, z0, 0.92, rnx, 0, rnz, groundTint[0], groundTint[1], groundTint[2], 0.45);
            } else {
              solid.quad(
                x0, nY, z0, gu0, gv1, 0.66, 0,
                x1, nY, z1, gu1, gv1, 0.66, 0,
                x1, ySurf, z1, gu1, gv0, 0.90, 0,
                x0, ySurf, z0, gu0, gv0, 0.90, 0,
                rnx, 0, rnz,
              );
            }
          }
        };
        emitRiser(x, z + 1, x, z + 1, x + 1, z + 1, 0, 1);
        emitRiser(x, z - 1, x + 1, z, x, z, 0, -1);
        emitRiser(x + 1, z, x + 1, z + 1, x + 1, z, 1, 0);
        emitRiser(x - 1, z, x, z, x, z + 1, -1, 0);
      }

      // Cozy interior / cave ceiling (skip underwater so looking up reveals open sunlit ocean surface!)
      // Also cover cylindrical column, ice platform edge, and ice boulder cells so silhouettes never leak sky/void overhead.
      if (!isOutdoor && !isUnderwater && (c.kind !== 'indoorWall' || indoorColumnMask[z * w + x] !== 0 || indoorIceMask[z * w + x] !== 0)) {
        const [cu0, cv0, cu1, cv1] = mtUv(c.floorMt);
        const cAo = 0.84 + 0.12 * cornerAo(x, z);
        const st = getStats(c.mt);
        ceilSumR += st.r;
        ceilSumG += st.g;
        ceilSumB += st.b;
        ceilSamples++;
        if (styled) {
          const ceilKey: StylizedSurfaceKey = isCave ? 'cliff' : 'interiorFloor';
          const [cr, cg, cb] = isCave
            ? caveTint(c.floorMt, [0.115, 0.105, 0.15])
            : [srgbToLinear(234), srgbToLinear(232), srgbToLinear(225)];
          styled[ceilKey].quad(
            x, ySurf + wallH, z, cAo,
            x + 1, ySurf + wallH, z, cAo,
            x + 1, ySurf + wallH, z + 1, cAo,
            x, ySurf + wallH, z + 1, cAo,
            0, -1, 0,
            cr, cg, cb,
            isCave ? 0.42 : residential ? 0 : 0.28,
          );
        } else {
          solid.quad(
            x, ySurf + wallH, z, cu0, cv0, cAo, 0,
            x + 1, ySurf + wallH, z, cu1, cv0, cAo, 0,
            x + 1, ySurf + wallH, z + 1, cu1, cv1, cAo, 0,
            x, ySurf + wallH, z + 1, cu0, cv1, cAo, 0,
            0, -1, 0,
          );
        }
      }

      if (flight || (hall?.archive && z===hall.front && Math.abs(x-hall.center)<=1)) continue;
      if (isUnderwater && c.mt !== 0x03ff) {
        if (styled && (c.isDoor || c.beh === MB_WATER_SOUTH_ARROW_WARP)) {
          if (x === 0 || cells[z * w + x - 1].beh !== c.beh) {
            let end = x + 1;
            while (end < w && cells[z * w + end].beh === c.beh) end++;
            emitPassage(styled.wall, (x + end) / 2, ySurf, z + 1, 0, c.isDoor ? 1 : -1,
              end - x, wallH, secKey === 'inside_ship' ? 'wreck' : 'reef');
          }
          continue;
        }
        const kelp = c.beh === MB_SEAWEED || c.beh === MB_SEAWEED_NO_SURFACING;
        if (styled && !c.isSolid && !isWarpBeh(c.beh)) {
          const seed = tileHash(x, z);
          if (kelp) {
            emitKelp(styled.wall, x + 0.5, ySurf, z + 0.5, seed, 0.56 + 0.34 * seed);
          } else if (seed < 0.62) {
            // Keep the center of each swimming lane clear.
            for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
              if (x + dx < 0 || x + dx >= w || z + dz < 0 || z + dz >= h) continue;
              if (cells[(z + dz) * w + x + dx]?.kind !== 'indoorWall') continue;
              const px = x + 0.5 + dx * 0.30, pz = z + 0.5 + dz * 0.30;
              const hue = tileHash(x + 71, z - 54);
              if (seed < 0.28) emitCoral(styled.wall, px, ySurf, pz, hue);
              else emitKelp(styled.wall, px, ySurf, pz, hue, 0.38 + 0.53 * hue);
              break;
            }
          }
        } else if (!styled && kelp) {
          addCrossTuft(cutout, x + 0.5, z + 0.5, 0.36, 0.82, c.mt, 0.24, ySurf - 0.02);
        }
      }

      // Vertical cave ladder rungs & glowing exit apertures on interior/cave arrow warps
      if (!isOutdoor && c.beh === MB_LADDER) {
        const [lMt, lpx, lpy] = findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
        const [lu0, lv0, lu1, lv1] = pxUv(lMt, lpx, lpy);
        addCaveLadder(solid, x + 0.5, ySurf, z + 0.16, wallH, [(lu0 + lu1) * 0.5, (lv0 + lv1) * 0.5]);
      } else if (!isOutdoor && (c.beh === MB_EAST_ARROW_WARP || c.beh === MB_WEST_ARROW_WARP || c.beh === MB_NORTH_ARROW_WARP || c.beh === MB_SOUTH_ARROW_WARP)) {
        const trimRef = indoorSiding?.trim ?? [defaultFloor, 8, 14];
        const [tu0, tv0, tu1, tv1] = pxUv(trimRef[0], trimRef[1], trimRef[2]);
        const trimUv: [number, number] = [(tu0 + tu1) * 0.5, (tv0 + tv1) * 0.5];
        const glowRef = indoorSiding?.siding ?? [defaultFloor, 8, 8];
        const [gl0, gv0, gl1, gv1] = pxUv(glowRef[0], glowRef[1], glowRef[2]);
        const glowUv: [number, number] = [(gl0 + gl1) * 0.5, (gv0 + gv1) * 0.5];
        const isEdge = (nx: number, nz: number) => nx < 0 || nz < 0 || nx >= w || nz >= h ||
          (!(styled && roomDecor) && cells[nz * w + nx].mt === 0x03ff);
        if (c.beh === MB_EAST_ARROW_WARP && isEdge(x + 1, z)) addExitAperture(solid, x, ySurf, z, wallH, 'east', glowUv, trimUv);
        else if (c.beh === MB_WEST_ARROW_WARP && isEdge(x - 1, z)) addExitAperture(solid, x, ySurf, z, wallH, 'west', glowUv, trimUv);
        else if (c.beh === MB_SOUTH_ARROW_WARP && isEdge(x, z + 1)) addExitAperture(solid, x, ySurf, z, wallH, 'south', glowUv, trimUv);
        else if (c.beh === MB_NORTH_ARROW_WARP && isEdge(x, z - 1)) addExitAperture(solid, x, ySurf, z, wallH, 'north', glowUv, trimUv);
      }

      // Lush animated cutout vegetation (replaced by instanced CC0 GLB clumps when available)
      if (c.kind === 'grass' || c.kind === 'longGrass') {
        const hBlade = c.kind === 'longGrass' ? 0.42 : 0.38;
        propPlacements.push({
          role: 'grass',
          x: x + 0.5,
          y: ySurf - 0.02,
          z: z + 0.5,
          yaw: tileHash(x, z) * Math.PI * 2,
          scale: c.kind === 'longGrass' ? 1.02 : 0.82,
          height: hBlade,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole('grass')) {
          const wAmp = c.kind === 'longGrass' ? 0.20 : 0.15;
          const ov = countOverOpaque(c.mt);
          const bladeMt = ov > 0 && ov < 48 && grassBladeMt >= 0 ? grassBladeMt : c.mt;
          addCrossTuft(cutout, x + 0.28, z + 0.30, 0.34, hBlade, bladeMt, wAmp, ySurf - 0.02);
          addCrossTuft(cutout, x + 0.72, z + 0.70, 0.34, hBlade * 0.94, bladeMt, wAmp * 0.9, ySurf - 0.02);
          addCrossTuft(cutout, x + 0.50, z + 0.50, 0.28, hBlade * 0.88, bladeMt, wAmp, ySurf - 0.02);
        }
      } else if (c.kind === 'flower') {
        const fRole: HybridPropRole = tileHash(x, z) < 0.5 ? 'flowerRed' : 'flowerYellow';
        propPlacements.push({
          role: fRole,
          x: x + 0.5,
          y: ySurf,
          z: z + 0.5,
          yaw: tileHash(x + 7, z + 3) * Math.PI * 2,
          scale: 0.9,
          height: 0.34,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole(fRole)) {
          addSoftShadow(shadows, x + 0.5, ySurf + 0.008, z + 0.5, 0.28, 0.28, 0.16);
          addCrossTuft(cutout, x + 0.5, z + 0.5, 0.30, 0.30, c.mt, 0.14, ySurf - 0.01);
        }
      } else if (c.kind === 'tree') {
        // Place full Hoenn voxel tree centered slightly right when part of a 2-tile trunk pair
        const pairRight = x + 1 < w && cells[z * w + x + 1].kind === 'treePart';
        const tx = pairRight ? x + 1.0 : x + 0.5;
        const tz = z + 0.5;
        const scale = pairRight ? 1.18 : 0.92;
        const treeRole = pickTreeRole(x, z);
        // Break up the straight line of visible trunks with a low understorey.
        // Keep the entire root patch on blocked ground, away from walkable
        // grass, signs, doorsteps and shorelines.
        const understory = tileHash(x + 17, z - 19);
        if (styled && c.col && !isDesertBiome && treeRole !== 'treePalm' &&
            shouldSkipRole('bush') && understory < (pairRight ? 0.55 : 0.25)) {
          const angle = tileHash(x - 19, z + 7) * Math.PI * 2;
          const s = pairRight ? 0.52 + 0.31 * understory : 0.43;
          const offset = pairRight ? 0.07 : 0.19;
          propPlacements.push({
            role: 'bush', x: x + 0.5 + offset * Math.cos(angle), y: ySurf,
            z: tz + offset * Math.sin(angle), yaw: angle, scale: s,
            height: 0.68 * s, cellX: x, cellZ: z,
          });
        }
        propPlacements.push({
          role: treeRole,
          x: tx,
          y: ySurf,
          z: tz,
          yaw: tileHash(x, z) * Math.PI * 2,
          scale,
          height: 2.3 * scale,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole(treeRole)) {
          const northCell = z > 0 ? cells[(z - 1) * w + x] : null;
          const crownMt =
            northCell && (northCell.kind === 'treePart' || GENERAL_OUTDOOR_RULE.treeTop.has(northCell.mt))
              ? northCell.mt
              : GENERAL_TREE_ART[1][0];
          addHoennTree(solid, shadows, atlas, tx, tz, scale, crownMt, c.mt);
        }
      } else if (c.kind === 'treePart') {
        // Standalone tree part whose left root wasn't seen (e.g. map border)
        const hasLeft = x > 0 && (cells[z * w + x - 1].kind === 'tree' || cells[z * w + x - 1].kind === 'treePart');
        const hasSouth = z + 1 < h && (cells[(z + 1) * w + x].kind === 'tree' || cells[(z + 1) * w + x].kind === 'treePart');
        if (!hasLeft && !hasSouth) {
          const treeRole = pickTreeRole(x, z);
          propPlacements.push({
            role: treeRole,
            x: x + 0.5,
            y: ySurf,
            z: z + 0.5,
            yaw: tileHash(x, z) * Math.PI * 2,
            scale: 0.88,
            height: 2.0,
            cellX: x,
            cellZ: z,
          });
          if (!shouldSkipRole(treeRole)) {
            addHoennTree(solid, shadows, atlas, x + 0.5, z + 0.5, 0.88, c.mt, GENERAL_TREE_ART[2][0]);
          }
        }
      } else if (c.kind === 'shrub' || c.kind === 'hedge') {
        const hh = c.kind === 'hedge' ? 0.92 : 0.68;
        const sRole: HybridPropRole = c.kind === 'hedge' ? 'hedge' : isDesertBiome ? 'cactus' : 'bush';
        propPlacements.push({
          role: sRole,
          x: x + 0.5,
          y: ySurf,
          z: z + 0.5,
          yaw: c.kind === 'hedge' ? 0 : tileHash(x, z) * Math.PI * 2,
          scale: 1,
          height: sRole === 'cactus' ? 1.15 : hh,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole(sRole)) {
          addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.56, 0.56, 0.28);
          addTexturedBox(solid, x + 0.04, 0, z + 0.04, x + 0.96, hh, z + 0.96, c.mt, 0.68, 1.0, true, 0.06);
        }
      } else if (c.kind === 'fence') {
        const hasN = z > 0 && cells[(z - 1) * w + x].kind === 'fence';
        const hasS = z + 1 < h && cells[(z + 1) * w + x].kind === 'fence';
        const hasE = x + 1 < w && cells[z * w + x + 1].kind === 'fence';
        const hasW = x > 0 && cells[z * w + x - 1].kind === 'fence';
        const ns = hasN || hasS;
        const ew = hasE || hasW;
        const emitEW = ew || !ns;
        const emitNS = ns;
        if (emitEW) {
          propPlacements.push({ role: 'fence', x: x + 0.5, y: ySurf, z: z + 0.5, yaw: 0, scale: 1, height: 0.72, cellX: x, cellZ: z });
        }
        if (emitNS) {
          propPlacements.push({ role: 'fence', x: x + 0.5, y: ySurf, z: z + 0.5, yaw: Math.PI / 2, scale: 1, height: 0.72, cellX: x, cellZ: z });
        }
        if (!shouldSkipRole('fence')) {
          const [fu0, fv0, fu1, fv1] = mtUv(c.mt);
          if (emitEW) {
            cutout.quad(x, ySurf, z + 0.54, fu0, fv1, 0.78, 0, x + 1, ySurf, z + 0.54, fu1, fv1, 0.78, 0, x + 1, ySurf + 0.72, z + 0.54, fu1, fv0, 1, 0, x, ySurf + 0.72, z + 0.54, fu0, fv0, 1, 0, 0, 0, 1);
            cutout.quad(x + 1, ySurf, z + 0.46, fu0, fv1, 0.78, 0, x, ySurf, z + 0.46, fu1, fv1, 0.78, 0, x, ySurf + 0.72, z + 0.46, fu1, fv0, 1, 0, x + 1, ySurf + 0.72, z + 0.46, fu0, fv0, 1, 0, 0, 0, -1);
          }
          if (emitNS) {
            cutout.quad(x + 0.54, ySurf, z + 1, fu0, fv1, 0.78, 0, x + 0.54, ySurf, z, fu1, fv1, 0.78, 0, x + 0.54, ySurf + 0.72, z, fu1, fv0, 1, 0, x + 0.54, ySurf + 0.72, z + 1, fu0, fv0, 1, 0, 1, 0, 0);
            cutout.quad(x + 0.46, ySurf, z, fu0, fv1, 0.78, 0, x + 0.46, ySurf, z + 1, fu1, fv1, 0.78, 0, x + 0.46, ySurf + 0.72, z + 1, fu1, fv0, 1, 0, x + 0.46, ySurf + 0.72, z, fu0, fv0, 1, 0, -1, 0, 0);
          }
        }
      } else if (c.kind === 'lantern') {
        propPlacements.push({ role: 'lantern', x: x + 0.5, y: ySurf, z: z + 0.5, yaw: 0, scale: 1, height: 1.48, cellX: x, cellZ: z });
        if (!shouldSkipRole('lantern')) {
          addTexturedBox(solid, x + 0.36, ySurf, z + 0.36, x + 0.64, ySurf + 1.38, z + 0.64, c.mt, 0.72, 1.0);
        }
      } else if (c.kind === 'sign') {
        propPlacements.push({ role: 'sign', x: x + 0.5, y: ySurf, z: z + 0.5, yaw: 0, scale: 1, height: 0.96, cellX: x, cellZ: z });
        if (!shouldSkipRole('sign')) {
          addSoftShadow(shadows, x + 0.5, ySurf + 0.01, z + 0.5, 0.42, 0.34, 0.26);
          const wood = findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
          emitVoxelProp(solid, 'sign', x, ySurf, z, c.mt, 0.96, PROP_UV_HELPER, { wood, trim: wood });
        }
      } else if (c.kind === 'rock') {
        propPlacements.push({
          role: 'rock',
          x: x + 0.5,
          y: ySurf,
          z: z + 0.5,
          yaw: tileHash(x, z) * Math.PI * 2,
          scale: 1,
          height: 0.74,
          cellX: x,
          cellZ: z,
        });
        if (!shouldSkipRole('rock')) {
          addSoftShadow(shadows, x + 0.5, 0.01, z + 0.5, 0.52, 0.52, 0.28);
          addTexturedBox(solid, x + 0.08, 0, z + 0.08, x + 0.92, 0.50, z + 0.92, c.mt, 0.68, 0.94);
          addTexturedBox(solid, x + 0.18, 0.48, z + 0.18, x + 0.82, 0.74, z + 0.82, c.mt, 0.82, 1.02);
        }
      } else if (c.kind === 'cliff') {
        // The atlas-only renderer retains its original wedge profile.
        const [ru0, rv0, ru1, rv1] = mtUv(c.mt);
        const openS = z + 1 >= h || cells[(z + 1) * w + x].kind !== 'cliff';
        const hCliff = 1.06;
        if (styled && drawCliff) {
          drawCliff(styled.cliff, styled.grass, x, z, sampleLinTint(c.mt, 1.12));
        } else if (openS) {
          solid.quad(
            x, 0, z + 1, ru0, rv1, 0.66, 0,
            x + 1, 0, z + 1, ru1, rv1, 0.66, 0,
            x + 1, hCliff, z + 0.15, ru1, rv0, 1.0, 0,
            x, hCliff, z + 0.15, ru0, rv0, 1.0, 0,
            0, 0.65, 0.76,
          );
          solid.quad(x, hCliff, z + 0.15, ru0, rv0, 1, 0, x + 1, hCliff, z + 0.15, ru1, rv0, 1, 0, x + 1, hCliff, z, ru1, rv0, 1, 0, x, hCliff, z, ru0, rv0, 1, 0, 0, 1, 0);
          solid.quad(x + 1, 0, z, ru0, rv1, 0.6, 0, x, 0, z, ru1, rv1, 0.6, 0, x, hCliff, z, ru1, rv0, 0.92, 0, x + 1, hCliff, z, ru0, rv0, 0.92, 0, 0, 0, -1);
          solid.quad(x, 0, z, ru0, rv1, 0.65, 0, x, 0, z + 1, ru1, rv1, 0.65, 0, x, hCliff, z + 0.15, ru1, rv0, 0.92, 0, x, hCliff, z, ru0, rv0, 0.92, 0, -1, 0, 0);
          solid.quad(x + 1, 0, z + 1, ru0, rv1, 0.65, 0, x + 1, 0, z, ru1, rv1, 0.65, 0, x + 1, hCliff, z, ru1, rv0, 0.92, 0, x + 1, hCliff, z + 0.15, ru0, rv0, 0.92, 0, 1, 0, 0);
        } else {
          addTexturedBox(solid, x, 0, z, x + 1, hCliff, z + 1, c.mt, 0.68, 1.0);
        }
      } else if (c.kind === 'ledge') {
        // Closed, outward-wound one-way jump ledge ramps for south, east, and west edges
        const [lu0, lv0, lu1, lv1] = mtUv(c.mt);
        const hLedge = 0.42;
        if (styled) {
          const [tr, tg, tb] = sampleLinTint(c.floorMt, 1.08);
          const [dr, dg, db] = sampleLinTint(c.mt, 0.92);
          if (c.beh === MB_JUMP_SOUTH) {
            styled.grass.quad(x + 1, 0, z, 0.94, x, 0, z, 0.94, x, hLedge, z + 0.78, 1.0, x + 1, hLedge, z + 0.78, 1.0, 0, 0.88, -0.47, tr, tg, tb, 0.45);
            styled.cliff.quad(x, 0, z + 1, 0.78, x + 1, 0, z + 1, 0.78, x + 1, hLedge, z + 0.78, 0.96, x, hLedge, z + 0.78, 0.96, 0, 0.46, 0.89, dr, dg, db, 0.55);
            styled.cliff.tri(x, 0, z, 0.82, x, 0, z + 1, 0.82, x, hLedge, z + 0.78, 0.94, -1, 0, 0, dr, dg, db, 0.55);
            styled.cliff.tri(x + 1, 0, z + 1, 0.82, x + 1, 0, z, 0.82, x + 1, hLedge, z + 0.78, 0.94, 1, 0, 0, dr, dg, db, 0.55);
          } else if (c.beh === MB_JUMP_WEST) {
            styled.grass.quad(x + 1, 0, z + 1, 0.94, x + 1, 0, z, 0.94, x + 0.22, hLedge, z, 1.0, x + 0.22, hLedge, z + 1, 1.0, 0.47, 0.88, 0, tr, tg, tb, 0.45);
            styled.cliff.quad(x, 0, z, 0.78, x, 0, z + 1, 0.78, x + 0.22, hLedge, z + 1, 0.96, x + 0.22, hLedge, z, 0.96, -0.89, 0.46, 0, dr, dg, db, 0.55);
            styled.cliff.tri(x + 1, 0, z, 0.82, x, 0, z, 0.82, x + 0.22, hLedge, z, 0.94, 0, 0, -1, dr, dg, db, 0.55);
            styled.cliff.tri(x, 0, z + 1, 0.82, x + 1, 0, z + 1, 0.82, x + 0.22, hLedge, z + 1, 0.94, 0, 0, 1, dr, dg, db, 0.55);
          } else if (c.beh === MB_JUMP_EAST) {
            styled.grass.quad(x, 0, z, 0.94, x, 0, z + 1, 0.94, x + 0.78, hLedge, z + 1, 1.0, x + 0.78, hLedge, z, 1.0, -0.47, 0.88, 0, tr, tg, tb, 0.45);
            styled.cliff.quad(x + 1, 0, z + 1, 0.78, x + 1, 0, z, 0.78, x + 0.78, hLedge, z, 0.96, x + 0.78, hLedge, z + 1, 0.96, 0.89, 0.46, 0, dr, dg, db, 0.55);
            styled.cliff.tri(x + 1, 0, z, 0.82, x, 0, z, 0.82, x + 0.78, hLedge, z, 0.94, 0, 0, -1, dr, dg, db, 0.55);
            styled.cliff.tri(x, 0, z + 1, 0.82, x + 1, 0, z + 1, 0.82, x + 0.78, hLedge, z + 1, 0.94, 0, 0, 1, dr, dg, db, 0.55);
          } else if (c.beh === MB_JUMP_NORTH) {
            styled.grass.quad(x, 0, z + 1, 0.94, x + 1, 0, z + 1, 0.94, x + 1, hLedge, z + 0.22, 1.0, x, hLedge, z + 0.22, 1.0, 0, 0.88, 0.47, tr, tg, tb, 0.45);
            styled.cliff.quad(x + 1, 0, z, 0.78, x, 0, z, 0.78, x, hLedge, z + 0.22, 0.96, x + 1, hLedge, z + 0.22, 0.96, 0, 0.46, -0.89, dr, dg, db, 0.55);
            styled.cliff.tri(x, 0, z, 0.82, x, 0, z + 1, 0.82, x, hLedge, z + 0.22, 0.94, -1, 0, 0, dr, dg, db, 0.55);
            styled.cliff.tri(x + 1, 0, z + 1, 0.82, x + 1, 0, z, 0.82, x + 1, hLedge, z + 0.22, 0.94, 1, 0, 0, dr, dg, db, 0.55);
          } else {
            styled.cliff.quad(x, 0, z + 1, 0.8, x + 1, 0, z + 1, 0.8, x + 1, hLedge, z + 1, 0.96, x, hLedge, z + 1, 0.96, 0, 0, 1, dr, dg, db, 0.55);
            styled.cliff.quad(x + 1, 0, z, 0.78, x, 0, z, 0.78, x, hLedge, z, 0.94, x + 1, hLedge, z, 0.94, 0, 0, -1, dr, dg, db, 0.55);
            styled.cliff.quad(x + 1, 0, z + 1, 0.8, x + 1, 0, z, 0.8, x + 1, hLedge, z, 0.96, x + 1, hLedge, z + 1, 0.96, 1, 0, 0, dr, dg, db, 0.55);
            styled.cliff.quad(x, 0, z, 0.8, x, 0, z + 1, 0.8, x, hLedge, z + 1, 0.96, x, hLedge, z, 0.96, -1, 0, 0, dr, dg, db, 0.55);
            styled.grass.quad(x, hLedge, z + 1, 1.0, x + 1, hLedge, z + 1, 1.0, x + 1, hLedge, z, 1.0, x, hLedge, z, 1.0, 0, 1, 0, tr, tg, tb, 0.45);
          }
        } else if (c.beh === MB_JUMP_SOUTH) {
          // Back (north) ramp (+Y, -Z)
          solid.quad(x + 1, 0, z, lu1, lv0, 0.92, 0, x, 0, z, lu0, lv0, 0.92, 0, x, hLedge, z + 0.78, lu0, lv1, 1, 0, x + 1, hLedge, z + 0.78, lu1, lv1, 1, 0, 0, 0.88, -0.47);
          // Front (south) drop (+Y, +Z)
          solid.quad(x, 0, z + 1, lu0, lv1, 0.78, 0, x + 1, 0, z + 1, lu1, lv1, 0.78, 0, x + 1, hLedge, z + 0.78, lu1, lv0, 0.96, 0, x, hLedge, z + 0.78, lu0, lv0, 0.96, 0, 0, 0.46, 0.89);
          // West (-X) and East (+X) triangular end caps
          solid.vert(x, 0, z, -1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z + 1, -1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x, hLedge, z + 0.78, -1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x + 1, 0, z + 1, 1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z, 1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x + 1, hLedge, z + 0.78, 1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else if (c.beh === MB_JUMP_WEST) {
          // East ramp (+X, +Y)
          solid.quad(x + 1, 0, z + 1, lu1, lv0, 0.92, 0, x + 1, 0, z, lu0, lv0, 0.92, 0, x + 0.22, hLedge, z, lu0, lv1, 1, 0, x + 0.22, hLedge, z + 1, lu1, lv1, 1, 0, 0.47, 0.88, 0);
          // West drop (-X, +Y)
          solid.quad(x, 0, z, lu0, lv1, 0.78, 0, x, 0, z + 1, lu1, lv1, 0.78, 0, x + 0.22, hLedge, z + 1, lu1, lv0, 0.96, 0, x + 0.22, hLedge, z, lu0, lv0, 0.96, 0, -0.89, 0.46, 0);
          // North (-Z) and South (+Z) end caps
          solid.vert(x + 1, 0, z, 0, 0, -1, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z, 0, 0, -1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.22, hLedge, z, 0, 0, -1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x, 0, z + 1, 0, 0, 1, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z + 1, 0, 0, 1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.22, hLedge, z + 1, 0, 0, 1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else if (c.beh === MB_JUMP_EAST) {
          // West ramp (-X, +Y)
          solid.quad(x, 0, z, lu0, lv0, 0.92, 0, x, 0, z + 1, lu1, lv0, 0.92, 0, x + 0.78, hLedge, z + 1, lu1, lv1, 1, 0, x + 0.78, hLedge, z, lu0, lv1, 1, 0, -0.47, 0.88, 0);
          // East drop (+X, +Y)
          solid.quad(x + 1, 0, z + 1, lu1, lv1, 0.78, 0, x + 1, 0, z, lu0, lv1, 0.78, 0, x + 0.78, hLedge, z, lu0, lv0, 0.96, 0, x + 0.78, hLedge, z + 1, lu1, lv0, 0.96, 0, 0.89, 0.46, 0);
          // North (-Z) and South (+Z) end caps
          solid.vert(x + 1, 0, z, 0, 0, -1, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z, 0, 0, -1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.78, hLedge, z, 0, 0, -1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x, 0, z + 1, 0, 0, 1, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z + 1, 0, 0, 1, lu1, lv1, 0.82, 0);
          solid.vert(x + 0.78, hLedge, z + 1, 0, 0, 1, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else if (c.beh === MB_JUMP_NORTH) {
          // South ramp (+Z, +Y)
          solid.quad(x, 0, z + 1, lu0, lv0, 0.92, 0, x + 1, 0, z + 1, lu1, lv0, 0.92, 0, x + 1, hLedge, z + 0.22, lu1, lv1, 1, 0, x, hLedge, z + 0.22, lu0, lv1, 1, 0, 0, 0.88, 0.47);
          // North drop (-Z, +Y)
          solid.quad(x + 1, 0, z, lu1, lv1, 0.78, 0, x, 0, z, lu0, lv1, 0.78, 0, x, hLedge, z + 0.22, lu0, lv0, 0.96, 0, x + 1, hLedge, z + 0.22, lu1, lv0, 0.96, 0, 0, 0.46, -0.89);
          solid.vert(x, 0, z, -1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x, 0, z + 1, -1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x, hLedge, z + 0.22, -1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
          solid.vert(x + 1, 0, z + 1, 1, 0, 0, lu0, lv1, 0.82, 0);
          solid.vert(x + 1, 0, z, 1, 0, 0, lu1, lv1, 0.82, 0);
          solid.vert(x + 1, hLedge, z + 0.22, 1, 0, 0, (lu0 + lu1) * 0.5, lv0, 0.94, 0);
        } else {
          addTexturedBox(solid, x, 0, z, x + 1, hLedge, z + 1, c.mt, 0.80, 1.0);
        }
      } else if ((c.kind as CellKind) === 'truck') {
        addSoftShadow(shadows, x + 0.5, ySurf + 0.01, z + 0.5, 0.64, 0.64, 0.34);
        addTexturedBox(solid, x + 0.02, ySurf + 0.06, z + 0.06, x + 0.98, ySurf + 1.28, z + 0.94, c.mt, 0.78, 1.0);
      } else if (c.kind === 'prop') {
        if (styled && c.fitting) {
          const hung = c.fitting==='chart'||c.fitting==='clock';
          emitFitting(styled.wall,x,ySurf,hung ? z-1 : z,c.fitting,accent);
          if (!hung) addSoftShadow(shadows,x+0.5,ySurf+0.012,z+0.5,0.646,0.54,0.42);
          continue;
        }
        const fixture = furniture?.get(z*w+x);
        if (styled && fixture) {
          if (fixture.start === z*w+x) {
            const {width,depth} = fixture;
            emitFurniture(styled.wall,x,ySurf,z,fixture);
            addSoftShadow(shadows,x+width/2,ySurf+0.013,z+depth/2,width*0.66,depth*0.66,0.53);
          }
          continue;
        }
        addSoftShadow(shadows, x + 0.5, ySurf + 0.01, z + 0.5, 0.54, 0.54, 0.24);
        if (styled && secKey === 'pokemon_center' && !isForeignTile[z*w+x] && c.col && loungePiece(c.mt)) {
          emitLoungePiece(styled.interiorFloor,x,ySurf,z,c.mt);
          continue;
        }
        const resolvedProp = c.propKind ?? classifyPropBehavior(c.beh);
        if (styled && !isCave && c.col && !isForeignTile[z*w+x]) {
          if (resolvedProp==='bookshelf' && (secKey==='shop' || secKey==='pokemon_center' ||
              secKey==='generic_building' || secKey==='pokemon_fan_club')) {
            shelf(styled.wall,x,ySurf,z,c.mt,c.beh===0xe5);
            continue;
          }
          if (resolvedProp==='counter' && (secKey==='shop'||secKey==='pokemon_center'||secKey==='facility' && c.beh===0x80)) {
            counter(styled.wall,cells,w,x,ySurf,z,secKey);
            continue;
          }
        }
        const hybridRole: HybridPropRole | null =
          resolvedProp === 'bookshelf'
            ? 'bookshelf'
            : resolvedProp === 'pc'
              ? 'pc'
              : resolvedProp === 'tv'
                ? 'tv'
                : resolvedProp === 'counter'
                  ? 'counter'
                  : resolvedProp === 'vase'
                    ? 'vase'
                    : resolvedProp === 'trashCan'
                      ? 'trashCan'
                      : resolvedProp === 'crate'
                        ? 'crate'
                        : null;
        if (hybridRole) {
          propPlacements.push({
            role: hybridRole,
            x: x + 0.5,
            y: ySurf,
            z: z + 0.5,
            yaw: 0,
            scale: 1,
            height: c.propHeight,
            cellX: x,
            cellZ: z,
          });
        }
        if (hybridRole && shouldSkipRole(hybridRole)) {
          // Replaced by instanced CC0 GLB in ThreeHybridRenderer.
        } else if (resolvedProp) {
          emitVoxelProp(solid, resolvedProp, x, ySurf, z, c.mt, c.propHeight, PROP_UV_HELPER, indoorSiding ? { wood: indoorSiding.siding, trim: indoorSiding.trim } : undefined);
        } else {
          if (styled) {
            const pKey: StylizedSurfaceKey =
              isCave || tileset.secondaryKey === 'rustboro_gym' || tileset.secondaryKey === 'dewford_gym'
                ? 'cliff'
                : 'wall';
            const [pr, pg, pb] = sampleLinTint(c.mt, 1.08);
            const pad = c.propHeight < 0.7 ? 0.06 : 0.02;
            const x0 = x + pad, z0 = z + pad, x1 = x + 1 - pad, z1 = z + 1 - pad, y1 = ySurf + c.propHeight;
            styled[pKey].quad(x0, ySurf, z1, 0.78, x1, ySurf, z1, 0.78, x1, y1, z1, 1.0, x0, y1, z1, 1.0, 0, 0, 1, pr, pg, pb, 0.48);
            styled[pKey].quad(x1, ySurf, z0, 0.74, x0, ySurf, z0, 0.74, x0, y1, z0, 0.94, x1, y1, z0, 0.94, 0, 0, -1, pr, pg, pb, 0.48);
            styled[pKey].quad(x1, ySurf, z1, 0.76, x1, ySurf, z0, 0.76, x1, y1, z0, 0.96, x1, y1, z1, 0.96, 1, 0, 0, pr, pg, pb, 0.48);
            styled[pKey].quad(x0, ySurf, z0, 0.76, x0, ySurf, z1, 0.76, x0, y1, z1, 0.96, x0, y1, z0, 0.96, -1, 0, 0, pr, pg, pb, 0.48);
            styled[pKey].quad(x0, y1, z1, 1.0, x1, y1, z1, 1.0, x1, y1, z0, 1.0, x0, y1, z0, 1.0, 0, 1, 0, pr, pg, pb, 0.48);
          } else {
            const pad = c.propHeight < 0.7 ? 0.06 : 0.02;
            addFrontDecalBox(solid, atlas, x + pad, ySurf, z + pad, x + 1 - pad, ySurf + c.propHeight, z + 1 - pad, c.mt, 0.80, 1.0);
          }
        }
      } else if (c.kind === 'indoorWall') {
        const colCode = indoorColumnMask[z * w + x];
        if (colCode !== 0 && indoorColumnRule) {
          const colNeighbors = resolveIndoorColumnNeighbors(cells, indoorColumnMask, w, h, x, z);
          if (!colNeighbors.occludedAll) {
            addSoftShadow(shadows, x + 0.5, ySurf + 0.011, z + 0.5, 0.58, 0.58, 0.30);
            emitIndoorColumn(
              makeColumnSink(c.mt),
              colCode === 2 ? 'cluster' : 'single',
              x,
              ySurf,
              z,
              wallH,
              colNeighbors,
              indoorColumnRule.palette,
            );
          }
          continue;
        }
        const iceCode = indoorIceMask[z * w + x];
        if (iceCode !== 0 && indoorIceRule) {
          if (iceCode === ICE_MASK_BOULDER) {
            addSoftShadow(shadows, x + 0.5, ySurf + 0.011, z + 0.5, 0.44, 0.42, 0.34);
            emitIndoorIceBoulder(makeIceSink(c.mt, 'boulder'), x, ySurf, z, indoorIceRule.palette);
          } else if (iceCode === ICE_MASK_EDGE) {
            const edgeRole = getIndoorIceEdgeRole(tileset.secondaryKey, c.mt);
            const iceNeighbors = resolveIndoorIceNeighbors(cells, indoorIceMask, w, h, x, z, tileset.secondaryKey);
            if (edgeRole && !iceNeighbors.occludedAll) {
              const ox = (iceNeighbors.solidW ? 0.08 : 0) - (iceNeighbors.solidE ? 0.08 : 0);
              const oz = (iceNeighbors.solidN ? 0.08 : 0) - (iceNeighbors.solidS ? 0.08 : 0);
              addSoftShadow(shadows, x + 0.5 + ox, ySurf + 0.009, z + 0.5 + oz, 0.58, 0.58, 0.22);
              emitIndoorIceEdge(makeIceSink(c.mt, 'edge'), edgeRole, x, ySurf, z, iceNeighbors, indoorIceRule.palette);
            }
          }
          continue;
        }
        // Real Emerald indoor/cave wall face only where exposed to open room!
        // Stack 2-row interior wall art (upper window/cabinet over lower baseboard/counter) when stacked vertically!
        // Treat adjacent modeled column, ice platform edge, and ice boulder cells as open so backing walls finish cleanly.
        const open = (nx: number, nz: number) =>
          nx >= 0 &&
          nz >= 0 &&
          nx < w &&
          nz < h &&
          (cells[nz * w + nx].kind !== 'indoorWall' || indoorColumnMask[nz * w + nx] !== 0 || indoorIceMask[nz * w + nx] !== 0);
        const hasOpenNeighbor = open(x, z + 1) || open(x, z - 1) || open(x + 1, z) || open(x - 1, z);
        if (styled && hall) {
          const wall = (nx:number,nz:number) => {
            if (!open(x+nx,z+nz)) return;
            // The inner trim must not protrude into an open passage.
            if (nz===1 && x===hall.center && z===hall.front-1 && cells[(z+1)*w+x].isDoor) return;
            const p = wallFrame(x+0.5+nx*0.5,0,z+0.5+nz*0.5,nx,nz);
            if (hall.archive && z===hall.front-1 && nz===1 && Math.abs(x-hall.center)<=1) {
              // Keep the wall behind the screen free of sconces.
              styled.wall.quad(x,0,z+1,1, x+1,0,z+1,1, x+1,wallH,z+1,1, x,wallH,z+1,1,
                0,0,1,0.105,0.083,0.234,0);
            } else if (x===hall.center && z===hall.front && nz===1) gate(styled.wall,p,hall,false);
            else if (c.mt===0x20e && nz===-1) gate(styled.wall,p,hall,false);
            else hallWall(styled.wall,p,hall,nx?z:x,!nx);
          };
          wall(1,0); wall(-1,0); wall(0,1); wall(0,-1);
          continue;
        }
        // The corner tiles contain black triangles outside the top-down room.
        // Finish their exposed sides like the adjacent perimeter, without
        // stretching that unused half of the tile up a full wall.
        const lobbyCorner = secKey === 'pokemon_center' && !isForeignTile[z*w+x] &&
          (c.mt === 0x228 || c.mt === 0x237) && c.col !== 0;
        // Keep interactive barriers, ice edges and puzzle artwork distinct.
        const panelRoom = !isForeignTile[z*w+x] && roomDecor && (c.mt===0x03ff || lobbyCorner ||
          c.beh===0 && (residential || style && style!=='gym' && secKey!=='battle_frontier'));
        if (styled && (panelRoom || c.fitting)) {
          if (!hasOpenNeighbor) continue;
          const bay = (nx: number, nz: number, warp: number) => {
            if (!open(x + nx, z + nz)) return;
            const neighbor = cells[(z + nz) * w + x + nx];
            const cx = x + 0.5 + 0.5 * nx, cz = z + 0.5 + 0.5 * nz;
            const slot = nx ? z : x;
            const frame = wallFrame(cx,0,cz,nx,nz);
            if (style) publicWall(styled.wall,frame,style,wallH,slot%3===0 && neighbor.beh!==warp);
            else emitPanelWall(styled.wall, cx - nz / 2, cz + nx / 2, cx + nz / 2, cz - nx / 2,
              nx, nz, wallH, [0.94, 0.81, 0.59]);
            if (nz===1 && c.fitting) {
              emitFitting(styled.wall,x,ySurf,z,c.fitting,accent);
            } else if (nz===1 && secKey==='pokemon_center' && c.mt===0x252) {
              servicePanel(styled.wall,frame,accent);
            } else if (nz===1 && secKey==='shop' && c.mt===0x244) {
              displayProducts(styled.wall,frame);
            } else if (nz===1 && secKey==='pokemon_school' && c.mt===0x231 && x>=1 && x+2<w &&
                       cells[z*w+x-1].mt===0x230 && cells[z*w+x+1].mt===0x232 && cells[z*w+x+2].mt===0x233) {
              board(styled.wall,wallFrame(cx+0.5,0,cz,nx,nz));
            } else if (nz===1 && secKey==='brendans_mays_house' && c.mt===0x226) {
              emitRoomBay(styled.wall,cx,cz,nx,nz,'window',accent);
            } else if (neighbor.beh === warp) {
              // Join two consecutive exit tiles along the local wall tangent.
              const matches = (offset: number) => {
                const bx = x + nz * offset, bz = z - nx * offset;
                return bx >= 0 && bx < w && bz >= 0 && bz < h && cells[bz * w + bx].mt === 0x03ff &&
                  open(bx + nx, bz + nz) && cells[(bz + nz) * w + bx + nx].beh === warp;
              };
              const left = matches(-1), right = matches(1);
              const join = left && !right && !matches(-2) ? -1 : right && !left && !matches(2) ? 1 : 0;
              emitRoomBay(styled.wall, cx, cz, nx, nz, 'exit', accent, join);
            } else if (neighbor.kind==='floor') {
              if (style && style!=='gym' && (slot%6===1 || slot%6===2) &&
                  (c.mt===0x03ff || nz===1 && (c.mt===0x390 || c.mt===0x391 || c.mt===0x211))) {
                outlook(styled.wall,frame,slot,accent);
              } else if (residential && (c.mt===0x03ff || nz===1) && (slot%6===1 || slot%6===4)) {
                emitRoomBay(styled.wall,cx,cz,nx,nz,slot%6===1?'window':'shelf',accent);
              }
            }
          };
          bay(0, -1, MB_SOUTH_ARROW_WARP);
          bay(0, 1, MB_NORTH_ARROW_WARP);
          bay(-1, 0, MB_EAST_ARROW_WARP);
          bay(1, 0, MB_WEST_ARROW_WARP);
          continue;
        }
        const upCell = z > 0 ? cells[(z - 1) * w + x] : null;
        const upperArt = upCell?.kind === 'indoorWall' && upCell.mt !== 0x03ff && !plainWall(upCell.mt);
        // Freestanding sandstone blocks have a flat painted face at eye
        // level. Keep their footprint and apply the masonry material.
        const masonry = tileset.secondaryKey === 'battle_pyramid' && c.mt === 0x265;
        const panel = !masonry && plainWall(c.mt) && !upperArt;
        if ((c.mt === 0x03ff || panel) && !hasOpenNeighbor) continue;
        if (styled && panel) {
          const tint = panelTint(c.mt);
          if (open(x, z + 1)) emitPanelWall(styled.wall, x, z + 1, x + 1, z + 1, 0, 1, wallH, tint);
          if (open(x, z - 1)) emitPanelWall(styled.wall, x + 1, z, x, z, 0, -1, wallH, tint);
          if (open(x + 1, z)) emitPanelWall(styled.wall, x + 1, z + 1, x + 1, z, 1, 0, wallH, tint);
          if (open(x - 1, z)) emitPanelWall(styled.wall, x, z, x, z + 1, -1, 0, wallH, tint);
          continue;
        }
        if (!(styled && isCave) && (panel || c.mt === 0x03ff || (tileset.secondaryKey === 'inside_of_truck' && c.mt >= 0x220 && c.mt <= 0x224)) && indoorSiding) {
          // Clean warm plaster / cargo wall enclosure with crisp baseboard + crown molding (no black void bands)
          const [tu0, tv0, tu1, tv1] = pxUv(indoorSiding.trim[0], indoorSiding.trim[1], indoorSiding.trim[2]);
          const trimUv: [number, number] = [(tu0 + tu1) * 0.5, (tv0 + tv1) * 0.5];
          if (open(x, z + 1)) {
            addSidingWall(solid, x, z + 1, x + 1, z + 1, wallH, indoorSiding.siding, indoorSiding.trim, 0, 1, 0.82, 0.96);
            emitIndoorWallTrim(solid, x, z + 1, x + 1, z + 1, 0, wallH, 0, 1, trimUv);
          }
          if (open(x, z - 1)) {
            addSidingWall(solid, x + 1, z, x, z, wallH, indoorSiding.siding, indoorSiding.trim, 0, -1, 0.82, 0.96);
            emitIndoorWallTrim(solid, x + 1, z, x, z, 0, wallH, 0, -1, trimUv);
          }
          if (open(x + 1, z)) {
            addSidingWall(solid, x + 1, z + 1, x + 1, z, wallH, indoorSiding.siding, indoorSiding.trim, 1, 0, 0.82, 0.96);
            emitIndoorWallTrim(solid, x + 1, z + 1, x + 1, z, 0, wallH, 1, 0, trimUv);
          }
          if (open(x - 1, z)) {
            addSidingWall(solid, x, z, x, z + 1, wallH, indoorSiding.siding, indoorSiding.trim, -1, 0, 0.82, 0.96);
            emitIndoorWallTrim(solid, x, z, x, z + 1, 0, wallH, -1, 0, trimUv);
          }
          continue;
        }
        const [wu0, wv0, wu1, wv1] = mtUv(c.mt);
        const aoTop = 0.98;
        const aoBot = 0.82;
        const emitIndoorFace = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
          // Leave a real recess in the hull or reef behind a southbound exit.
          if (styled && isUnderwater && nz === -1 && cells[(z - 1) * w + x].beh === MB_WATER_SOUTH_ARROW_WARP) return;
          if (styled && isUnderwater && secKey === 'inside_ship') {
            emitHullPlate(styled.wall, (x0 + x1) / 2, (z0 + z1) / 2, nx, nz, wallH, (nx ? z : x) % 2 === 0);
            return;
          }
          if (styled && isCave) {
            emitRockFace(styled.cliff, x0, z0, x1, z1, nx, nz, wallH,
              isUnderwater ? [0.13, 0.39, 0.42] : caveTint(c.mt === 0x03ff ? defaultFloor : c.mt, [0.225, 0.205, 0.295]));
            return;
          }
          if (styled && (masonry || isCave || tileset.secondaryKey === 'rustboro_gym' || tileset.secondaryKey === 'dewford_gym' || c.mt === 0x03ff)) {
            const wKey: StylizedSurfaceKey =
              masonry || isCave || tileset.secondaryKey === 'rustboro_gym' ? 'cliff' : 'wall';
            const [wr, wg, wb] = sampleLinTint(c.mt === 0x03ff ? defaultFloor : c.mt, 1.04);
            styled[wKey].quad(x0, 0, z0, aoBot, x1, 0, z1, aoBot, x1, wallH, z1, aoTop, x0, wallH, z0, aoTop, nx, 0, nz, wr, wg, wb, 0.45);
            return;
          }
          const canStack = !isCave && c.mt !== 0x03ff && upperArt;
          if (canStack && upCell) {
            const halfH = wallH * 0.5;
            const [uu0, uv0, uu1, uv1] = mtUv(upCell.mt);
            solid.quad(x0, 0, z0, wu0, wv1, aoBot, 0, x1, 0, z1, wu1, wv1, aoBot, 0, x1, halfH, z1, wu1, wv0, 0.92, 0, x0, halfH, z0, wu0, wv0, 0.92, 0, nx, 0, nz);
            solid.quad(x0, halfH, z0, uu0, uv1, 0.92, 0, x1, halfH, z1, uu1, uv1, 0.92, 0, x1, wallH, z1, uu1, uv0, aoTop, 0, x0, wallH, z0, uu0, uv0, aoTop, 0, nx, 0, nz);
          } else {
            solid.quad(x0, 0, z0, wu0, wv1, aoBot, 0, x1, 0, z1, wu1, wv1, aoBot, 0, x1, wallH, z1, wu1, wv0, aoTop, 0, x0, wallH, z0, wu0, wv0, aoTop, 0, nx, 0, nz);
          }
        };
        if (open(x, z + 1)) emitIndoorFace(x, z + 1, x + 1, z + 1, 0, 1);
        if (open(x, z - 1)) emitIndoorFace(x + 1, z, x, z, 0, -1);
        if (open(x + 1, z)) emitIndoorFace(x + 1, z + 1, x + 1, z, 1, 0);
        if (open(x - 1, z)) emitIndoorFace(x, z, x, z + 1, -1, 0);
        if (styled && (masonry || isCave || tileset.secondaryKey === 'rustboro_gym' || c.mt === 0x03ff)) {
          const wKey: StylizedSurfaceKey =
            masonry || isCave || tileset.secondaryKey === 'rustboro_gym' ? 'cliff' : 'wall';
          const [wr, wg, wb] = sampleLinTint(c.mt === 0x03ff ? defaultFloor : c.mt, 1.04);
          styled[wKey].quad(x, wallH, z + 1, 0.9, x + 1, wallH, z + 1, 0.9, x + 1, wallH, z, 0.9, x, wallH, z, 0.9, 0, 1, 0, wr, wg, wb, 0.45);
        } else {
          solid.quad(x, wallH, z + 1, wu0, wv1, 0.88, 0, x + 1, wallH, z + 1, wu1, wv1, 0.88, 0, x + 1, wallH, z, wu1, wv0, 0.88, 0, x, wallH, z, wu0, wv0, 0.88, 0, 0, 1, 0);
        }
      } else if (styled && hall && c.isDoor) {
        gate(styled.wall,wallFrame(x+0.5,0,z+1,0,1),hall,true);
      } else if (!isOutdoor && c.isDoor) {
        // Framed interior door with closed top lintel & side jambs (no open cavity above!)
        const [du0, dv0, du1, dv1] = mtUv(c.mt);
        const doorH = wallH * 0.86;
        const doorZ = z + 0.92;
        const trimRef = indoorSiding?.trim ?? [defaultFloor, 8, 14];
        const [tu0, tv0, tu1, tv1] = pxUv(trimRef[0], trimRef[1], trimRef[2]);
        const tuc = (tu0 + tu1) * 0.5;
        const tvc = (tv0 + tv1) * 0.5;
        solid.quad(x, ySurf, doorZ, du0, dv1, 0.85, 0, x + 1, ySurf, doorZ, du1, dv1, 0.85, 0, x + 1, ySurf + doorH, doorZ, du1, dv0, 1.0, 0, x, ySurf + doorH, doorZ, du0, dv0, 1.0, 0, 0, 0, 1);
        // Closed lintel filling doorH..wallH + side jamb returns
        addSolidTrimStrip(solid, x, ySurf + doorH, doorZ - 0.02, x + 1, ySurf + wallH, z + 1.0, tuc, tvc, 0.72, 0.86);
        addSolidTrimStrip(solid, x, ySurf, doorZ, x + 0.06, ySurf + doorH, z + 1.0, tuc, tvc, 0.68, 0.82);
        addSolidTrimStrip(solid, x + 0.94, ySurf, doorZ, x + 1, ySurf + doorH, z + 1.0, tuc, tvc, 0.68, 0.82);
      } else if (isOutdoor && c.isDoor && c.buildingId < 0) {
        // Stone-framed recessed portal for standalone outdoor entrances (cave mouths, station doors, gates).
        const portalH = 1.06;
        const y1 = ySurf + portalH;
        const joinWest = x > 0 && cells[z * w + x - 1].isDoor && cells[z * w + x - 1].buildingId < 0;
        const joinEast = x + 1 < w && cells[z * w + x + 1].isDoor && cells[z * w + x + 1].buildingId < 0;
        const leftW = joinWest ? 0.03 : 0.14;
        const rightW = joinEast ? 0.03 : 0.14;
        const doorTop = ySurf + portalH * 0.80;
        const faceZ = z + 0.90;
        if (styled) {
          let adjRockMt = -1;
          for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nc = cells[nz * w + nx];
            if ((nc.kind === 'cliff' || nc.kind === 'rock') && nc.mt !== 0x03ff) {
              adjRockMt = nc.mt;
              break;
            }
          }
          const [sr, sg, sb] = adjRockMt >= 0 ? sampleLinTint(adjRockMt, 0.98) : [0.38, 0.30, 0.25];
          const [dr, dg, db] = [0.035, 0.025, 0.03];
          const [tr, tg, tb] = [sr * 0.82, sg * 0.82, sb * 0.82];
          // Top, back, and outer side enclosure
          styled.cliff.quad(x, y1, z + 1, 1.0, x + 1, y1, z + 1, 1.0, x + 1, y1, z, 1.0, x, y1, z, 1.0, 0, 1, 0, sr, sg, sb, 0.45);
          styled.cliff.quad(x + 1, ySurf, z, 0.68, x, ySurf, z, 0.68, x, y1, z, 0.94, x + 1, y1, z, 0.94, 0, 0, -1, sr, sg, sb, 0.45);
          if (!joinEast) {
            styled.cliff.quad(x + 1, ySurf, z + 1, 0.68, x + 1, ySurf, z, 0.68, x + 1, y1, z, 0.94, x + 1, y1, z + 1, 0.94, 1, 0, 0, sr, sg, sb, 0.45);
          }
          if (!joinWest) {
            styled.cliff.quad(x, ySurf, z, 0.68, x, ySurf, z + 1, 0.68, x, y1, z + 1, 0.94, x, y1, z, 0.94, -1, 0, 0, sr, sg, sb, 0.45);
          }
          // Front stone surround (jambs + lintel)
          styled.cliff.quad(x, ySurf, z + 1, 0.70, x + leftW, ySurf, z + 1, 0.70, x + leftW, y1, z + 1, 0.96, x, y1, z + 1, 0.96, 0, 0, 1, sr, sg, sb, 0.45);
          styled.cliff.quad(x + 1 - rightW, ySurf, z + 1, 0.70, x + 1, ySurf, z + 1, 0.70, x + 1, y1, z + 1, 0.96, x + 1 - rightW, y1, z + 1, 0.96, 0, 0, 1, sr, sg, sb, 0.45);
          styled.cliff.quad(x + leftW, doorTop, z + 1, 0.88, x + 1 - rightW, doorTop, z + 1, 0.88, x + 1 - rightW, y1, z + 1, 0.98, x + leftW, y1, z + 1, 0.98, 0, 0, 1, sr, sg, sb, 0.45);
          // Recessed jamb cheeks and lintel soffit
          styled.cliff.quad(x + leftW, ySurf, z + 1, 0.62, x + leftW, ySurf, faceZ, 0.62, x + leftW, doorTop, faceZ, 0.78, x + leftW, doorTop, z + 1, 0.78, 1, 0, 0, tr, tg, tb, 0.45);
          styled.cliff.quad(x + 1 - rightW, ySurf, faceZ, 0.62, x + 1 - rightW, ySurf, z + 1, 0.62, x + 1 - rightW, doorTop, z + 1, 0.78, x + 1 - rightW, doorTop, faceZ, 0.78, -1, 0, 0, tr, tg, tb, 0.45);
          styled.cliff.quad(x + leftW, doorTop, faceZ, 0.58, x + 1 - rightW, doorTop, faceZ, 0.58, x + 1 - rightW, doorTop, z + 1, 0.72, x + leftW, doorTop, z + 1, 0.72, 0, -1, 0, tr, tg, tb, 0.45);
          // Recessed dark doorway aperture and grounding threshold
          styled.cliff.quad(x + leftW, ySurf + 0.03, faceZ, 0.6, x + 1 - rightW, ySurf + 0.03, faceZ, 0.6, x + 1 - rightW, doorTop, faceZ, 0.85, x + leftW, doorTop, faceZ, 0.85, 0, 0, 1, dr, dg, db, 0.0);
          styled.cliff.quad(x + leftW, ySurf + 0.03, z + 1, 0.92, x + 1 - rightW, ySurf + 0.03, z + 1, 0.92, x + 1 - rightW, ySurf + 0.03, faceZ, 0.82, x + leftW, ySurf + 0.03, faceZ, 0.82, 0, 1, 0, sr, sg, sb, 0.45);
          styled.cliff.quad(x + leftW, ySurf, z + 1, 0.72, x + 1 - rightW, ySurf, z + 1, 0.72, x + 1 - rightW, ySurf + 0.03, z + 1, 0.92, x + leftW, ySurf + 0.03, z + 1, 0.92, 0, 0, 1, sr, sg, sb, 0.45);
        } else {
          const [du0, dv0, du1, dv1] = mtUv(c.mt);
          const [rMt, rpx, rpy] = findRockTexPixel(atlas, c.mt);
          const [tu0, tv0, tu1, tv1] = pxUv(rMt, rpx, rpy);
          const tuc = (tu0 + tu1) * 0.5;
          const tvc = (tv0 + tv1) * 0.5;
          solid.quad(x + leftW, ySurf, faceZ, du0, dv1, 0.86, 0, x + 1 - rightW, ySurf, faceZ, du1, dv1, 0.86, 0, x + 1 - rightW, doorTop, faceZ, du1, dv0, 1.0, 0, x + leftW, doorTop, faceZ, du0, dv0, 1.0, 0, 0, 0, 1);
          addSolidTrimStrip(solid, x, doorTop, z, x + 1, y1, z + 1, tuc, tvc, 0.70, 0.92);
          addSolidTrimStrip(solid, x, ySurf, z, x + leftW, doorTop, z + 1, tuc, tvc, 0.68, 0.86);
          addSolidTrimStrip(solid, x + 1 - rightW, ySurf, z, x + 1, doorTop, z + 1, tuc, tvc, 0.68, 0.86);
          addSolidTrimStrip(solid, x + leftW, ySurf, z, x + 1 - rightW, doorTop, faceZ, tuc, tvc, 0.66, 0.84);
        }
      }
    }
  }

  // 2) Build cohesive multi-tile Outdoor Pixel-Voxel Buildings with real Emerald roof art & pitched eaves!
  for (let bId = 0; bId < buildings.length; bId++) {
    const b = buildings[bId];
    // The lintel, eaves, soffits, foundation and its shadow must travel
    // together. A door's own elevation is often the transition marker 0.
    const baseY = b.lot?.base ?? 0;
    const pieces = baseY && styled ? [solid, shadows, styled.wall, styled.stone, styled.roof]
      .map(buf => ({ buf, start:buf.len, stride:buf instanceof StyledBuf ? STYLED_FLOATS : VERTEX_FLOATS })) : [];
    const scheme = b.lot ? architecture(b.lot.style,b.minX*31+b.minZ*13) : null;
    const isHouse = scheme && homeStyle(scheme.style);
    const entrances = b.tiles.filter(t=>cells[t.z*w+t.x].isDoor);
    const wallTop = scheme?.height ?? 1.56;
    const ridgeRise = scheme?.rise ?? (styled ? Math.min(1.36, 0.77 + b.roofRows * 0.18)
      : Math.min(1.08, Math.max(0.72, b.roofRows * 0.36)));
    const eave = styled ? 0.225 : 0.16;

    // Collect non-door wall metatiles for this building and derive clean painted siding + trim colors
    let sampleRoofMt = -1;
    const wallCandidates: number[] = [];
    for (const t of b.tiles) {
      const cc = cells[t.z * w + t.x];
      if (cc.kind === 'roof' && sampleRoofMt < 0) sampleRoofMt = cc.mt;
      if (cc.kind === 'wall' && !cc.isDoor) wallCandidates.push(cc.mt);
    }
    if (sampleRoofMt < 0) sampleRoofMt = cells[b.tiles[0].z * w + b.tiles[0].x].mt;
    if (wallCandidates.length === 0) wallCandidates.push(sampleRoofMt);
    const { siding, trim } = findBuildingSiding(atlas, wallCandidates);
    const windowGlass = findWindowGlassPixel(atlas, wallCandidates);
    const sideWindowZ = b.maxZ - b.minZ >= 2 ? Math.floor((b.minZ + b.maxZ) * 0.5) : -1;
    const [rtx, rty] = findRoofTrimPixel(atlas, sampleRoofMt);
    const [rtu0, rtv0, rtu1, rtv1] = pxUv(sampleRoofMt, rtx, rty);
    const rtuc = (rtu0 + rtu1) * 0.5;
    const rtvc = (rtv0 + rtv1) * 0.5;
    const [su0, sv0, su1, sv1] = pxUv(siding[0], siding[1], siding[2]);
    const guc = (su0 + su1) * 0.5;
    const gvc = (sv0 + sv1) * 0.5;

    // Cast grounding shadow strip right around the building base
    addSoftShadow(
      shadows,
      (b.minX + b.maxX + 1) * 0.5,
      0.011,
      (b.minZ + b.maxZ + 1) * 0.5 + 0.08,
      (b.maxX - b.minX + 1) * 0.55 + 0.24,
      (b.maxZ - b.minZ + 1) * 0.55 + 0.24,
      0.26,
    );

    const hasCell = (gx: number, gz: number) =>
      gx >= b.minX && gx <= b.maxX && gz >= b.minZ && gz <= b.maxZ && cells[gz * w + gx].buildingId === bId;

    // Use one glaze across the whole roof. Per-tile averaging otherwise turns
    // highlight and outline pixels into unrelated panels of muddy paint.
    const roofColor = getStats(sampleRoofMt);
    const glaze: Paint = scheme?.roof ?? (roofColor.b > roofColor.r + 12 ? [0.09, 0.46, 0.72]
      : roofColor.g > roofColor.r + 18 ? [0.09, 0.51, 0.38]
      : roofColor.g > roofColor.b + 35 && roofColor.r - roofColor.g < 50
        ? [0.98, 0.49, 0.07] : [0.9, 0.19, 0.085]);
    const base = samplePxLin(siding);
    const paint: Paint = scheme?.plaster ?? [0.55 + base[0] * 0.45, 0.46 + base[1] * 0.49, 0.32 + base[2] * 0.51];
    const entrance = entrances.length>0;
    const facade = (cx: number, cz: number, nx: number, nz: number, door: boolean,
      window: boolean, left: boolean, right: boolean) => {
      if (!styled) return;
      const wall = styled.wall;
      const x0 = cx - nz * 0.5, x1 = cx + nz * 0.5, z0 = cz + nx * 0.5, z1 = cz - nx * 0.5;
      const topLit = wallTop - 0.39;
      const sidingScale = scheme && (!isHouse || scheme.style==='island') ? 0 : 0.68;
      const surface = scheme?.style==='brick' ? styled.stone : wall;
      const tileScale = surface===wall ? sidingScale : 0.94;
      surface.quad(x0, 0, z0, 0.62, x1, 0, z1, 0.62, x1, topLit, z1, 1, x0, topLit, z0, 1,
        nx, 0, nz, ...paint, tileScale);
      surface.quad(x0, topLit, z0, 1, x1, topLit, z1, 1, x1, wallTop, z1, 0.49, x0, wallTop, z0, 0.49,
        nx, 0, nz, ...paint, tileScale);
      const beam: Paint = scheme?.trim ?? [0.41, 0.24, 0.14];
      const ivory: Paint = [1, 0.9, 0.67];
      const molding = (l: number, r: number, y: number, top: number, depth: number, color: Paint) =>
        facadeBox(wall, cx, cz, nx, nz, l, r, y, top, depth, color);
      const header = wallTop-0.164;
      molding(-0.5, 0.5, header, wallTop-0.07, 0.075, beam);
      if (left) molding(-0.5, -0.405, 0.16, header, 0.041, beam);
      if (right) molding(0.405, 0.5, 0.16, header, 0.041, beam);
      if (!door) {
        styled.stone.quad(x0 + nx * 0.02, 0, z0 + nz * 0.02, 0.49, x1 + nx * 0.02, 0, z1 + nz * 0.02, 0.49,
          x1 + nx * 0.02, 0.175, z1 + nz * 0.02, 0.86, x0 + nx * 0.02, 0.175, z0 + nz * 0.02, 0.86,
          nx, 0, nz, 0.46, 0.39, 0.31, 0.68);
        molding(-0.5, 0.5, 0.16, 0.205, 0.052, ivory);
      }
      if (scheme && isHouse) {
        if (door || window || nz===1) {
          houseFront(wall,wallFrame(cx,0,cz,nx,nz),scheme,door,window,Math.floor(cx+cz));
        }
      } else if (scheme) {
        const nearest = entrances.reduce((n,t)=>Math.min(n,Math.abs(t.x+0.5-cx)),Infinity);
        publicBay(wall,wallFrame(cx,0,cz,nx,nz),scheme,nz===1,door,nearest,
          Math.floor(cx+cz),left||right,window);
      } else if (door) emitPorch(wall,cx,cz,glaze);
      else if (window) emitBayWindow(wall,cx,cz,nx,nz);
    };

    for (let z = b.minZ; z <= b.maxZ; z++) {
      for (let x = b.minX; x <= b.maxX; x++) {
        if (!hasCell(x, z)) continue;
        const cc = cells[z * w + x];

        if (styled) {
          const front = !hasCell(x, z + 1), back = !hasCell(x, z - 1);
          const west = !hasCell(x - 1, z), east = !hasCell(x + 1, z);
          const bay = b.maxX - b.minX >= 2 && (x === b.minX + 1 || x === b.maxX - 1);
          const pane = isHouse && b.lot ? west || east || Math.abs(x-b.lot.door%w)===2 : bay || west || east;
          if (front) facade(x + 0.5, z + 1, 0, 1, cc.isDoor, entrance && pane, west, east);
          if (back) facade(x + 0.5, z, 0, -1, false, bay, east, west);
          if (east) facade(x + 1, z + 0.5, 1, 0, false, z === sideWindowZ, front, back);
          if (west) facade(x, z + 0.5, -1, 0, false, z === sideWindowZ, back, front);
          continue;
        }

        // Exposed SOUTH front wall — stack upper wall/window row (z-1) cleanly OVER lower wall/door row (z)!
        if (!hasCell(x, z + 1)) {
          const botMt = cc.isDoor || cc.kind === 'wall' ? cc.mt : wallCandidates[0];
          const upCell = z > b.minZ ? cells[(z - 1) * w + x] : null;
          const hasUpper = upCell !== null && upCell.buildingId === bId && upCell.kind === 'wall';
          const zFace = cc.isDoor ? z + 0.94 : z + 1;
          if (hasUpper && upCell) {
            const halfH = wallTop * 0.5;
            const [bu0, bv0, bu1, bv1] = mtUv(botMt);
            const [uu0, uv0, uu1, uv1] = mtUv(upCell.mt);
            solid.quad(x, 0, zFace, bu0, bv1, 0.84, 0, x + 1, 0, zFace, bu1, bv1, 0.84, 0, x + 1, halfH, zFace, bu1, bv0, 0.92, 0, x, halfH, zFace, bu0, bv0, 0.92, 0, 0, 0, 1);
            solid.quad(x, halfH, zFace, uu0, uv1, 0.92, 0, x + 1, halfH, zFace, uu1, uv1, 0.92, 0, x + 1, wallTop, zFace, uu1, uv0, 1.0, 0, x, wallTop, zFace, uu0, uv0, 1.0, 0, 0, 0, 1);
          } else {
            const [u0, v0, u1, v1] = mtUv(botMt);
            solid.quad(x, 0, zFace, u0, v1, 0.84, 0, x + 1, 0, zFace, u1, v1, 0.84, 0, x + 1, wallTop, zFace, u1, v0, 0.96, 0, x, wallTop, zFace, u0, v0, 0.96, 0, 0, 0, 1);
          }
          if (cc.isDoor) {
            // Crisp recessed door jambs
            const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
            const tuc = (tu0 + tu1) * 0.5;
            const tvc = (tv0 + tv1) * 0.5;
            solid.quad(x, 0, z + 1, tuc, tvc, 0.65, 0, x, 0, zFace, tuc, tvc, 0.65, 0, x, wallTop, zFace, tuc, tvc, 0.78, 0, x, wallTop, z + 1, tuc, tvc, 0.78, 0, 1, 0, 0);
            solid.quad(x + 1, 0, zFace, tuc, tvc, 0.65, 0, x + 1, 0, z + 1, tuc, tvc, 0.65, 0, x + 1, wallTop, z + 1, tuc, tvc, 0.78, 0, x + 1, wallTop, zFace, tuc, tvc, 0.78, 0, -1, 0, 0);
          }
        }
        // Exposed NORTH back wall (clapboard siding with recessed window on center bay)
        if (!hasCell(x, z - 1)) {
          addSidingWall(solid, x + 1, z, x, z, wallTop, siding, trim, 0, -1, 0.82, 0.94, {
            clapboard: true,
            cornerLeft: !hasCell(x + 1, z),
            cornerRight: !hasCell(x - 1, z),
          });
        }
        // Exposed EAST wall
        if (!hasCell(x + 1, z)) {
          addSidingWall(solid, x + 1, z + 1, x + 1, z, wallTop, siding, trim, 1, 0, 0.84, 0.96, {
            clapboard: true,
            cornerLeft: !hasCell(x, z + 1),
            cornerRight: !hasCell(x, z - 1),
            windowGlass: z === sideWindowZ ? windowGlass : null,
          });
        }
        // Exposed WEST wall
        if (!hasCell(x - 1, z)) {
          addSidingWall(solid, x, z, x, z + 1, wallTop, siding, trim, -1, 0, 0.84, 0.96, {
            clapboard: true,
            cornerLeft: !hasCell(x, z - 1),
            cornerRight: !hasCell(x, z + 1),
            windowGlass: z === sideWindowZ ? windowGlass : null,
          });
        }
      }
    }

    // Keep double-width doors together. The centre handle and the canopy
    // belong to a single opening even when both tiles are usable warps.
    if (styled && scheme && !isHouse) {
      const atDoor=(x:number,z:number)=>hasCell(x,z) && cells[z*w+x].isDoor && !hasCell(x,z+1);
      for (const {x,z} of entrances) {
        if (!atDoor(x,z) || atDoor(x-1,z)) continue;
        let end=x+1;
        while (atDoor(end,z)) end++;
        publicEntry(styled.wall,wallFrame((x+end)/2,0,z+1,0,1),scheme,end-x);
      }
    }

    // Each contiguous column has its own pitch. Neighbouring columns with
    // the same span share a ridge, leaving open lanes and courtyards uncovered.
    const spans = [];
    for (let x = b.minX; x <= b.maxX; x++) {
      for (let z = b.minZ; z <= b.maxZ; z++) {
        if (!hasCell(x, z)) continue;
        const first = z;
        while (hasCell(x, z + 1)) z++;
        const matches = (other: number) => {
          if (hasCell(other, first - 1) || hasCell(other, z + 1)) return false;
          for (let row = first; row <= z; row++) if (!hasCell(other, row)) return false;
          return true;
        };
        spans.push({ x, first, last: z, west: !matches(x - 1), east: !matches(x + 1) });
      }
    }
    const yEave = wallTop - 0.06;
    const yRidge = wallTop + ridgeRise;
    if (styled && scheme && b.lot && (scheme.style==='garden' || scheme.style==='lodge' || scheme.style==='cottage')) {
      const flue = b.lot.door%w <= (b.minX+b.maxX)/2 ? b.maxX : b.minX;
      const run=spans.find(t=>t.x===flue && t.last-t.first>=1);
      if (run) chimney(styled.wall,wallFrame(flue+0.5,0,(run.first+run.last+1)/2,0,1),yRidge);
    }
    if (styled && scheme && entrance && b.maxX-b.minX>=2) {
      const cx = (b.minX+b.maxX+1)/2;
      const run=spans.find(t=>t.x===Math.floor(cx) && t.last-t.first>=2);
      if (run) {
        const mid=(run.first+run.last+1)/2;
        roofFeature(styled.wall,wallFrame(cx,yRidge,mid,0,1),scheme,b.maxX-b.minX+1);
      }
    }

    for (const { x, first, last, west, east } of spans) {
      const zStart = first - eave;
      const zEnd = last + 1 + eave;
      const midZ = (zStart + zEnd) * 0.5;
      const halfD = (zEnd - zStart) * 0.5;
      const colRoofMts: number[] = [];
      for (let z = first; z <= last; z++) {
        const cc = cells[z * w + x];
        if (cc.kind === 'roof') colRoofMts.push(cc.mt);
      }
      if (colRoofMts.length === 0) colRoofMts.push(sampleRoofMt);

      const x0 = west ? x - eave : x;
      const x1 = east ? x + 1 + eave : x + 1;
      const [tu0, tv0, tu1, tv1] = pxUv(trim[0], trim[1], trim[2]);
      const tuc = (tu0 + tu1) * 0.5;
      const tvc = (tv0 + tv1) * 0.5;
      const nySlope = halfD / Math.hypot(halfD, ridgeRise);
      const nzSlope = ridgeRise / Math.hypot(halfD, ridgeRise);
      const nRows = colRoofMts.length;

      // Subdivide front slope top-to-bottom across each roof metatile row
      for (let r = 0; r < nRows; r++) {
        const t0 = r / nRows;
        const t1 = (r + 1) / nRows;
        const rMt = colRoofMts[r];
        const [ru0, rawRv0, ru1, rv1] = mtUv(rMt);
        // Crop past grass border pixels baked into the top strip of roof peak row 0
        const rv0 = r === 0 ? rawRv0 + (rv1 - rawRv0) * 0.24 : rawRv0;
        const z0s = midZ + (zEnd - midZ) * t0;
        const z1s = midZ + (zEnd - midZ) * t1;
        const y0s = yRidge + (yEave - yRidge) * t0;
        const y1s = yRidge + (yEave - yRidge) * t1;
        const ao0s = 1.04 - t0 * 0.12;
        const ao1s = 1.04 - t1 * 0.12;
        if (styled) {
          const [rr, rg, rb] = glaze;
          styled.roof.quad(x0, y1s, z1s, ao1s, x1, y1s, z1s, ao1s, x1, y0s, z0s, ao0s, x0, y0s, z0s, ao0s, 0, nySlope, nzSlope, rr, rg, rb, 0.52);
          const zb0 = midZ + (zStart - midZ) * t0;
          const zb1 = midZ + (zStart - midZ) * t1;
          styled.roof.quad(x1, y1s, zb1, ao1s * 0.94, x0, y1s, zb1, ao1s * 0.94, x0, y0s, zb0, ao0s * 0.94, x1, y0s, zb0, ao0s * 0.94, 0, nySlope, -nzSlope, rr, rg, rb, 0.52);
        } else {
          solid.quad(
            x0, y1s, z1s, ru0, rv1, ao1s, 0,
            x1, y1s, z1s, ru1, rv1, ao1s, 0,
            x1, y0s, z0s, ru1, rv0, ao0s, 0,
            x0, y0s, z0s, ru0, rv0, ao0s, 0,
            0, nySlope, nzSlope,
          );
          // Mirror back (north) slope cleanly
          const zb0 = midZ + (zStart - midZ) * t0;
          const zb1 = midZ + (zStart - midZ) * t1;
          solid.quad(
            x1, y1s, zb1, ru0, rv1, ao1s * 0.94, 0,
            x0, y1s, zb1, ru1, rv1, ao1s * 0.94, 0,
            x0, y0s, zb0, ru1, rv0, ao0s * 0.94, 0,
            x1, y0s, zb0, ru0, rv0, ao0s * 0.94, 0,
            0, nySlope, -nzSlope,
          );
        }
      }
      if (styled) {
        const span = (x1 - x0) / 2, cx = (x0 + x1) / 2;
        for (const sign of [-1, 1]) {
          const edge = sign === 1 ? zEnd : zStart;
          facadeBox(styled.roof, cx, midZ, 0, sign, -span, span, yRidge - 0.03, yRidge + 0.065, 0.095, glaze);
          facadeBox(styled.roof, cx, edge - sign * 0.08, 0, sign, -span, span, yEave - 0.085, yEave + 0.028, 0.092, glaze);
        }
      } else {
        addPixelBox(solid, x0, yRidge - 0.03, midZ - 0.08, x1, yRidge + 0.05, midZ + 0.08, sampleRoofMt, rtx, rty, 0.92, 1.08, 0);
      }

      // Darkened eave soffit underside so overhanging roof casts authentic shadow lip
      solid.quad(
        x0, yEave, zStart, tuc, tvc, 0.72, 0,
        x1, yEave, zStart, tuc, tvc, 0.72, 0,
        x1, yEave, zEnd, tuc, tvc, 0.72, 0,
        x0, yEave, zEnd, tuc, tvc, 0.72, 0,
        0, -1, 0,
      );

      // Left / Right triangular gables with clean siding + flush roof fascia trim (no stray ridge tabs!)
      if (west) {
        if (styled) {
          const [wr, wg, wb] = paint;
          styled.wall.tri(x, wallTop, zStart + eave, 0.9, x, wallTop, zEnd - eave, 0.9, x, yRidge, midZ, 1.0, -1, 0, 0, wr, wg, wb, 0.45);
        } else {
          addGableSiding(solid, x, wallTop, yRidge, zStart + eave, zEnd - eave, guc, gvc, -1);
        }
        solid.quad(x0, yEave - 0.02, zEnd, rtuc, rtvc, 0.82, 0, x0, yRidge - 0.03, midZ, rtuc, rtvc, 0.96, 0, x0, yRidge + 0.02, midZ, rtuc, rtvc, 1.02, 0, x0, yEave + 0.02, zEnd, rtuc, rtvc, 0.90, 0, -1, 0, 0);
        solid.quad(x0, yRidge - 0.03, midZ, rtuc, rtvc, 0.92, 0, x0, yEave - 0.02, zStart, rtuc, rtvc, 0.80, 0, x0, yEave + 0.02, zStart, rtuc, rtvc, 0.88, 0, x0, yRidge + 0.02, midZ, rtuc, rtvc, 1.00, 0, -1, 0, 0);
      }
      if (east) {
        if (styled) {
          const [wr, wg, wb] = paint;
          styled.wall.tri(x + 1, wallTop, zEnd - eave, 0.9, x + 1, wallTop, zStart + eave, 0.9, x + 1, yRidge, midZ, 1.0, 1, 0, 0, wr, wg, wb, 0.45);
        } else {
          addGableSiding(solid, x + 1, wallTop, yRidge, zEnd - eave, zStart + eave, guc, gvc, 1);
        }
        solid.quad(x1, yRidge - 0.03, midZ, rtuc, rtvc, 0.92, 0, x1, yEave - 0.02, zEnd, rtuc, rtvc, 0.82, 0, x1, yEave + 0.02, zEnd, rtuc, rtvc, 0.90, 0, x1, yRidge + 0.02, midZ, rtuc, rtvc, 1.00, 0, 1, 0, 0);
        solid.quad(x1, yEave - 0.02, zStart, rtuc, rtvc, 0.80, 0, x1, yRidge - 0.03, midZ, rtuc, rtvc, 0.92, 0, x1, yRidge + 0.02, midZ, rtuc, rtvc, 0.98, 0, x1, yEave + 0.02, zStart, rtuc, rtvc, 0.88, 0, 1, 0, 0);
      }
    }
    for (const {buf,start,stride} of pieces) {
      for (let i=start+1; i<buf.len; i+=stride) buf.data[i]+=baseY;
    }
  }

  // 3) Emit original stylized beach umbrellas, loungers, and towels at validated Slateport locations
  if (beachProps && beachProps.props.length > 0) {
    const addBeachShadow = (cx: number, y: number, cz: number, rx: number, rz: number, alpha: number) => {
      addSoftShadow(shadows, cx, y, cz, rx, rz, alpha);
    };
    const sampleUmbrellaSolidUvs = (variant: BeachUmbrellaVariant | null): Record<BeachPartRole, [number, number]> => {
      const sampleMt = variant === 'red' ? 0x2e4 : variant === 'green' ? 0x2e6 : 0x2e2;
      const safe = sampleMt & 0x3ff;
      const ox = (safe & (ATLAS_COLS - 1)) * 16;
      const oy = (safe >> 5) * 16;
      let accentPx: [number, number] = [8, 8];
      let accentScore = -1;
      let creamPx: [number, number] = [8, 8];
      let creamScore = -1;
      for (let py = 0; py < 16; py++) {
        const row = (oy + py) * ATLAS_SIZE + ox;
        for (let px = 0; px < 16; px++) {
          const c = atlas.over[row + px];
          if ((c >>> 24) < 128) continue;
          const r = c & 0xff;
          const g = (c >> 8) & 0xff;
          const b = (c >> 16) & 0xff;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (luma > 200 && sat < 45 && luma > creamScore) {
            creamScore = luma;
            creamPx = [px, py];
          }
          const colorMatch =
            variant === 'red' ? r - Math.max(g, b) : variant === 'green' ? g - Math.max(r, b) : b - r;
          if (colorMatch > accentScore) {
            accentScore = colorMatch;
            accentPx = [px, py];
          }
        }
      }
      const center = (u0: number, v0: number, u1: number, v1: number): [number, number] => [
        (u0 + u1) * 0.5,
        (v0 + v1) * 0.5,
      ];
      const accentUv = center(...pxUv(safe, accentPx[0], accentPx[1]));
      const creamUv = center(...pxUv(safe, creamPx[0], creamPx[1]));
      const [wMt, wpx, wpy] = findBarkTexPixel(atlas, GENERAL_TREE_ART[2][0]);
      const woodUv = center(...pxUv(wMt, wpx, wpy));
      return {
        accent: accentUv,
        cream: creamUv,
        liner: accentUv,
        wood: woodUv,
        trim: woodUv,
      };
    };
    const makeBeachSink = (variant: BeachUmbrellaVariant | null): BeachQuadSink => {
      if (styled) {
        return {
          quad(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, x3, y3, z3, ao3, nx, ny, nz, r, g, b) {
            styled.wall.quad(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, x3, y3, z3, ao3, nx, ny, nz, r, g, b, 0);
          },
          tri(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, nx, ny, nz, r, g, b) {
            styled.wall.tri(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, nx, ny, nz, r, g, b, 0);
          },
        };
      }
      const uvs = sampleUmbrellaSolidUvs(variant);
      return {
        quad(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, x3, y3, z3, ao3, nx, ny, nz, _r, _g, _b, role) {
          const [u, v] = uvs[role];
          solid.quad(
            x0, y0, z0, u, v, ao0, 0,
            x1, y1, z1, u, v, ao1, 0,
            x2, y2, z2, u, v, ao2, 0,
            x3, y3, z3, u, v, ao3, 0,
            nx, ny, nz,
          );
        },
        tri(x0, y0, z0, ao0, x1, y1, z1, ao1, x2, y2, z2, ao2, nx, ny, nz, _r, _g, _b, role) {
          const [u, v] = uvs[role];
          solid.vert(x0, y0, z0, nx, ny, nz, u, v, ao0, 0);
          solid.vert(x1, y1, z1, nx, ny, nz, u, v, ao1, 0);
          solid.vert(x2, y2, z2, nx, ny, nz, u, v, ao2, 0);
        },
      };
    };

    for (const bp of beachProps.props) {
      if (bp.kind === 'parasol') {
        emitBeachUmbrella(makeBeachSink(bp.variant), addBeachShadow, bp.x, bp.z, bp.variant, tileHash(bp.x, bp.z) * Math.PI * 2);
      } else if (bp.kind === 'lounger') {
        emitBeachLounger(makeBeachSink(null), addBeachShadow, bp.x, bp.z);
      } else {
        emitBeachTowel(makeBeachSink(null), addBeachShadow, bp.x, bp.z);
      }
    }
  }

  // The live map includes seven rows of padding. Never fill holes *inside*
  // that map or change any pathfinding, actor or minimap data.
  if (styled && isOutdoor && w >= 16 && h >= 15) {
    emitFieldHorizon(w, h, (x,z) => {
      const cell = cells[z*w+x];
      const tile = cell.mt === 0x03ff ? defaultFloor :
        cell.isWater || cell.kind === 'floor' ? cell.mt : cell.floorMt;
      const sand = classifyGroundStyle(tile) === 'sand';
      return {
        tile, y: cell.isWater ? -0.09 : cell.surfaceY, water: cell.isWater, sand,
        tint: sampleLinTint(tile,1.18),
      };
    }, {
      ground(a,b,c,d,sand,tint) {
        styled[sand ? 'sand' : 'grass'].quad(...a,1,...b,1,...c,0.94,...d,0.94,0,1,0,...tint,0.36);
      },
      water(a,b,c,d,tile) {
        const [u0,v0,u1,v1] = mtUv(tile);
        water.quad(...a,u0,v0,1,0,...b,u1,v0,1,0,...c,u1,v1,1,0,...d,u0,v1,1,0,0,1,0);
      },
      bank(a,b,c,normal) {
        styled.cliff.tri(...a,0.95,...b,0.78,...c,1,...normal,0.39,0.32,0.20,0.36);
      },
      grove(x,y,z,size,seed) {
        emitDistantGrove(styled.grass,x,y,z,size,seed);
      },
    });
  }

  const sOut = solid.finish();
  const cOut = cutout.finish();
  const wOut = water.finish();
  const shOut = shadows.finish();

  const ceilColor: [number, number, number] = isUnderwater
    ? [0.09, 0.34, 0.48]
    : isCave
      ? [0.16, 0.13, 0.12]
      : ceilSamples > 0
        ? [
            Math.min(0.95, 0.72 + (ceilSumR / ceilSamples / 255) * 0.18),
            Math.min(0.93, 0.70 + (ceilSumG / ceilSamples / 255) * 0.17),
            Math.min(0.90, 0.65 + (ceilSumB / ceilSamples / 255) * 0.15),
          ]
        : [0.88, 0.84, 0.78];

  let stylizedOut: StylizedSurfaceBuffers | undefined;
  if (styled) {
    const g = styled.grass.finish();
    if (meadowQuads.length) blendMeadowCorners(g.buf, w, meadowQuads);
    const s = styled.sand.finish();
    const st = styled.stone.finish();
    const cl = styled.cliff.finish();
    const rf = styled.roof.finish();
    const wl = styled.wall.finish();
    const fl = styled.interiorFloor.finish();
    const ic = styled.ice.finish();
    stylizedOut = {
      buffers: { grass: g.buf, sand: s.buf, stone: st.buf, cliff: cl.buf, roof: rf.buf, wall: wl.buf, interiorFloor: fl.buf, ice: ic.buf },
      counts: { grass: g.count, sand: s.count, stone: st.count, cliff: cl.count, roof: rf.count, wall: wl.count, interiorFloor: fl.count, ice: ic.count },
    };
  }

  const relief = stylizedOut && !isUnderwater ? buildFieldRelief(w, h, cells) : undefined;
  if (relief && stylizedOut) {
    for (const buf of [sOut.buf, cOut.buf, wOut.buf, shOut.buf]) liftMesh(relief, buf, VERTEX_FLOATS);
    for (const buf of Object.values(stylizedOut.buffers)) liftMesh(relief, buf, STYLED_FLOATS);
    for (const p of propPlacements) p.y += fieldLiftAt(relief, p.x, p.z);
  }

  return {
    relief,
    floors: stylizedOut ? fieldFloors(w, cells) : undefined,
    solid: sOut.buf,
    solidCount: sOut.count,
    cutout: cOut.buf,
    cutoutCount: cOut.count,
    water: wOut.buf,
    waterCount: wOut.count,
    shadows: shOut.buf,
    shadowsCount: shOut.count,
    minimap,
    width: w,
    height: h,
    ceilColor,
    residential,
    ceremonial: !!hall,
    isOutdoor,
    isCave,
    isUnderwater,
    propPlacements,
    stylized: stylizedOut,
  };
}
