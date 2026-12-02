import type { MapData, TileType } from '../types';
import { canDrawEmeraldImage, getEmeraldAsset } from './emeraldAssets';
import { shadeColor } from './pixelCanvas';

/** Native GBA overworld tile dimensions in pixels. */
export const TILE_SIZE = 16;

/** Exhaustive list of every supported overworld/interior TileType. */
export const ALL_TILE_TYPES: readonly TileType[] = [
  'ground',
  'path',
  'tall_grass',
  'long_grass',
  'water',
  'deep_water',
  'waterfall',
  'sand',
  'ledge_down',
  'ledge_left',
  'ledge_right',
  'tree',
  'cut_tree',
  'rock_smash',
  'boulder',
  'wall',
  'building',
  'door',
  'sign',
  'flower',
  'bridge',
  'cave_floor',
  'cave_wall',
  'gym_floor',
  'gym_wall',
  'counter',
  'heal_machine',
  'pc_terminal',
  'rug_exit',
  'stairs',
  'void',
  'mailbox',
  'bed',
  'tv',
  'table',
  'bookshelf',
  'puddle',
  'bike_slope',
  'thin_ice',
  'cracked_ice',
  'warp_pad',
  'switch_pad',
  'electric_barrier',
  'gate_tile',
  'underwater_floor',
  'underwater_kelp',
  'underwater_wall',
] as const;

/** Context supplied when drawing a 16x16 tile so animations and map themes align seamlessly. */
export interface TileDrawContext {
  timeMs?: number;
  tileX?: number;
  tileY?: number;
  mapType?: MapData['mapType'];
  mapId?: string;
  isOverlay?: boolean;
  treeQuadX?: number;
  treeQuadY?: number;
  northWall?: boolean;
  interiorWall?: boolean;
}

type TilePainter = (
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  info: Required<TileDrawContext>,
) => void;

function pxFill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawOutdoorGrassBase(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  tileX: number,
  tileY: number,
): void {
  pxFill(ctx, px, py, 16, 16, '#64c454');
  // Subtle Hoenn turf speckling deterministic by tile coordinates
  const variant = ((tileX * 7 + tileY * 13) & 3);
  pxFill(ctx, px + 2, py + 3, 2, 1, '#54b044');
  pxFill(ctx, px + 10, py + 11, 2, 1, '#54b044');
  pxFill(ctx, px + 6, py + 7, 1, 1, '#7cd868');
  pxFill(ctx, px + 13, py + 4, 1, 1, '#7cd868');
  if (variant === 0) {
    pxFill(ctx, px + 3, py + 12, 1, 2, '#4c9c3c');
    pxFill(ctx, px + 5, py + 13, 1, 1, '#4c9c3c');
  } else if (variant === 1) {
    pxFill(ctx, px + 11, py + 2, 1, 2, '#4c9c3c');
    pxFill(ctx, px + 9, py + 9, 2, 1, '#7cd868');
  } else if (variant === 2) {
    pxFill(ctx, px + 1, py + 8, 1, 2, '#4c9c3c');
    pxFill(ctx, px + 12, py + 13, 2, 1, '#54b044');
  } else {
    pxFill(ctx, px + 7, py + 2, 2, 1, '#54b044');
    pxFill(ctx, px + 4, py + 10, 1, 1, '#84e070');
  }
}

function drawIndoorFloorBase(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  mapId: string,
): void {
  const isClinic = mapId.includes('center') || mapId.includes('lab') || mapId.includes('mart');
  if (isClinic) {
    pxFill(ctx, px, py, 16, 16, '#e4ecf0');
    pxFill(ctx, px, py + 15, 16, 1, '#c8d6de');
    pxFill(ctx, px + 15, py, 1, 16, '#c8d6de');
    pxFill(ctx, px + 7, py + 7, 2, 2, '#d4e2ea');
    return;
  }
  // Warm Littleroot / Hoenn wooden floorboards
  pxFill(ctx, px, py, 16, 16, '#dec090');
  pxFill(ctx, px, py + 4, 16, 1, '#caa670');
  pxFill(ctx, px, py + 9, 16, 1, '#caa670');
  pxFill(ctx, px, py + 14, 16, 1, '#caa670');
  pxFill(ctx, px + 5, py, 1, 4, '#caa670');
  pxFill(ctx, px + 12, py + 5, 1, 4, '#caa670');
  pxFill(ctx, px + 3, py + 10, 1, 4, '#caa670');
  pxFill(ctx, px + 1, py + 1, 3, 1, '#ecd4aa');
  pxFill(ctx, px + 8, py + 6, 3, 1, '#ecd4aa');
}

function drawGroundBaseIfNeeded(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  info: Required<TileDrawContext>,
): void {
  if (info.isOverlay) return;
  if (info.mapType === 'indoor') {
    drawIndoorFloorBase(ctx, px, py, info.mapId);
  } else if (info.mapType === 'cave') {
    TILE_PAINTERS.cave_floor(ctx, px, py, info);
  } else if (info.mapType === 'gym') {
    TILE_PAINTERS.gym_floor(ctx, px, py, info);
  } else {
    drawOutdoorGrassBase(ctx, px, py, info.tileX, info.tileY);
  }
}

function drawWaterBase(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  info: Required<TileDrawContext>,
  deep: boolean,
): void {
  const frame = Math.floor(info.timeMs / 360) % 4;
  const base = deep ? '#1a4898' : '#348cf0';
  const mid = deep ? '#245cb4' : '#4ca4f8';
  const crest = deep ? '#4084dc' : '#a0e4ff';
  const trough = deep ? '#103070' : '#246cc8';

  pxFill(ctx, px, py, 16, 16, base);

  // Horizontal wave troughs
  const shift = (frame * 2 + (info.tileX % 2) * 3) % 16;
  pxFill(ctx, px + ((2 + shift) % 12), py + 3, 4, 1, trough);
  pxFill(ctx, px + ((8 + shift) % 11), py + 11, 5, 1, trough);

  // Shimmering highlights
  const gleamX1 = (1 + frame * 3 + info.tileY * 2) % 11;
  const gleamX2 = (7 + frame * 2 + info.tileX * 3) % 11;
  pxFill(ctx, px + gleamX1, py + 5, 4, 1, mid);
  pxFill(ctx, px + gleamX1 + 1, py + 5, 2, 1, crest);
  pxFill(ctx, px + gleamX2, py + 13, 4, 1, mid);
  if (frame % 2 === 0) {
    pxFill(ctx, px + gleamX2 + 1, py + 13, 2, 1, crest);
  }
}

function resolveBuildingColors(mapId: string, tileX: number): {
  roofDark: string;
  roofMid: string;
  roofHi: string;
  wall: string;
  trim: string;
} {
  if (mapId.includes('center')) {
    return {
      roofDark: '#982030',
      roofMid: '#d83c48',
      roofHi: '#f46874',
      wall: '#f0ece4',
      trim: '#d06068',
    };
  }
  if (mapId.includes('mart') || mapId.includes('shop')) {
    return {
      roofDark: '#1c4c98',
      roofMid: '#3078d4',
      roofHi: '#60a4f4',
      wall: '#eef0f4',
      trim: '#4088d8',
    };
  }
  if (mapId.includes('gym')) {
    return {
      roofDark: '#145040',
      roofMid: '#248868',
      roofHi: '#48b88c',
      wall: '#e4ece8',
      trim: '#e4b838',
    };
  }
  if (mapId.includes('lab')) {
    return {
      roofDark: '#245864',
      roofMid: '#388494',
      roofHi: '#60b4c4',
      wall: '#ecece4',
      trim: '#509ca8',
    };
  }
  // Alternate warm terracotta & coastal blue houses across Hoenn towns
  const blueHouse = (Math.floor(tileX / 4) % 2) === 1;
  if (blueHouse) {
    return {
      roofDark: '#204880',
      roofMid: '#3870b8',
      roofHi: '#609ce0',
      wall: '#f0ead8',
      trim: '#a09070',
    };
  }
  return {
    roofDark: '#8c2c24',
    roofMid: '#c84838',
    roofHi: '#e87058',
    wall: '#f2ead8',
    trim: '#988868',
  };
}

const TILE_PAINTERS: Record<TileType, TilePainter> = {
  ground: (ctx, px, py, info) => {
    if (info.mapType === 'indoor') {
      drawIndoorFloorBase(ctx, px, py, info.mapId);
      return;
    }
    drawOutdoorGrassBase(ctx, px, py, info.tileX, info.tileY);
  },

  path: (ctx, px, py, info) => {
    if (info.mapType === 'indoor') {
      pxFill(ctx, px, py, 16, 16, '#d8b47c');
      pxFill(ctx, px + 1, py + 1, 14, 14, '#e6c894');
      pxFill(ctx, px + 4, py + 5, 2, 1, '#c89e64');
      pxFill(ctx, px + 10, py + 11, 2, 1, '#c89e64');
      return;
    }
    // Warm Hoenn Emerald sandy-tan dirt path (#e0c898 / #d0b480)
    pxFill(ctx, px, py, 16, 16, '#e0c898');
    pxFill(ctx, px + 1, py + 2, 3, 2, '#d0b480');
    pxFill(ctx, px + 10, py + 1, 2, 2, '#d0b480');
    pxFill(ctx, px + 5, py + 6, 3, 2, '#d0b480');
    pxFill(ctx, px + 13, py + 5, 2, 2, '#d0b480');
    pxFill(ctx, px + 1, py + 10, 2, 2, '#d0b480');
    pxFill(ctx, px + 9, py + 10, 2, 2, '#d0b480');
    pxFill(ctx, px + 5, py + 13, 2, 2, '#d0b480');
    pxFill(ctx, px + 13, py + 13, 2, 2, '#d0b480');
    pxFill(ctx, px + 2, py + 3, 1, 1, '#ba9862');
    pxFill(ctx, px + 6, py + 7, 1, 1, '#ba9862');
    pxFill(ctx, px + 10, py + 11, 1, 1, '#ba9862');
    pxFill(ctx, px + 4, py + 1, 2, 1, '#eedaae');
    pxFill(ctx, px + 8, py + 5, 2, 1, '#eedaae');
    pxFill(ctx, px + 3, py + 8, 2, 1, '#eedaae');
    pxFill(ctx, px + 12, py + 11, 2, 1, '#eedaae');
  },

  tall_grass: (ctx, px, py, info) => {
    if (!info.isOverlay) {
      drawOutdoorGrassBase(ctx, px, py, info.tileX, info.tileY);
    }
    const sway = ((Math.floor(info.timeMs / 460) + info.tileX + info.tileY) % 2) === 0 ? 0 : 1;
    // Two rows of crisp Emerald wild-encounter grass blades
    for (let row = 0; row < 2; row++) {
      const baseY = py + (row === 0 ? 7 : 14);
      pxFill(ctx, px + 1, baseY - 1, 14, 2, '#1c6c2c');
      for (let i = 0; i < 4; i++) {
        const bx = px + 1 + i * 4 + sway;
        const clampedX = Math.min(px + 13, bx);
        pxFill(ctx, clampedX, baseY - 4, 2, 4, '#2c8838');
        pxFill(ctx, clampedX, baseY - 5, 1, 2, '#58c050');
        pxFill(ctx, clampedX + 1, baseY - 3, 1, 2, '#3ca044');
      }
    }
  },

  long_grass: (ctx, px, py, info) => {
    if (!info.isOverlay) {
      pxFill(ctx, px, py, 16, 16, '#1c6428');
    }
    const sway = Math.floor(info.timeMs / 380) % 2;
    for (let row = 0; row < 3; row++) {
      const yBase = py + 5 + row * 5;
      for (let col = 0; col < 4; col++) {
        const bx = px + col * 4 + (row % 2 === 0 ? sway : 1 - sway);
        pxFill(ctx, Math.min(px + 14, bx), yBase - 4, 2, 5, '#288438');
        pxFill(ctx, Math.min(px + 14, bx), yBase - 5, 1, 2, '#64cc5c');
        pxFill(ctx, Math.min(px + 14, bx + 1), yBase - 3, 1, 2, '#40a448');
      }
    }
  },

  water: (ctx, px, py, info) => {
    drawWaterBase(ctx, px, py, info, false);
  },

  deep_water: (ctx, px, py, info) => {
    drawWaterBase(ctx, px, py, info, true);
  },

  waterfall: (ctx, px, py, info) => {
    const phase = Math.floor(info.timeMs / 95) % 8;
    pxFill(ctx, px, py, 16, 16, '#2478d8');
    pxFill(ctx, px + 2, py, 12, 16, '#48a4f4');
    // Vertical rushing foam streaks
    for (let s = 0; s < 4; s++) {
      const sx = px + 2 + s * 3;
      const sy = (phase * 2 + s * 4) % 16;
      pxFill(ctx, sx, py + sy, 2, Math.min(5, 16 - sy), '#d0f4ff');
      if (sy + 5 > 16) {
        pxFill(ctx, sx, py, 2, (sy + 5) - 16, '#d0f4ff');
      }
    }
    // Frothy top & bottom whitecaps
    pxFill(ctx, px + 1, py, 14, 2, '#e8fcff');
    pxFill(ctx, px + (phase % 3), py + 13, 12, 3, '#ffffff');
  },

  sand: (ctx, px, py, info) => {
    pxFill(ctx, px, py, 16, 16, '#f0d894');
    pxFill(ctx, px + 2, py + 4, 5, 1, '#dec074');
    pxFill(ctx, px + 6, py + 5, 3, 1, '#dec074');
    pxFill(ctx, px + 9, py + 11, 5, 1, '#dec074');
    pxFill(ctx, px + 1, py + 2, 2, 1, '#fcf0c4');
    pxFill(ctx, px + 11, py + 7, 2, 1, '#fcf0c4');
    if ((info.tileX + info.tileY) % 3 === 0) {
      pxFill(ctx, px + 4, py + 13, 2, 1, '#c8a860');
    }
  },

  ledge_down: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    // Raised Hoenn cliff lip blocking upward climb, jumpable downward
    pxFill(ctx, px, py + 7, 16, 1, '#a48458');
    pxFill(ctx, px, py + 8, 16, 3, '#745434');
    pxFill(ctx, px, py + 11, 16, 2, '#3c2814');
    pxFill(ctx, px + 3, py + 8, 2, 1, '#907048');
    pxFill(ctx, px + 11, py + 9, 2, 1, '#583c24');
  },

  ledge_left: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 4, py, 2, 16, '#3c2814');
    pxFill(ctx, px + 6, py, 3, 16, '#745434');
    pxFill(ctx, px + 9, py, 1, 16, '#a48458');
    pxFill(ctx, px + 7, py + 4, 1, 3, '#583c24');
    pxFill(ctx, px + 7, py + 11, 1, 2, '#907048');
  },

  ledge_right: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 6, py, 1, 16, '#a48458');
    pxFill(ctx, px + 7, py, 3, 16, '#745434');
    pxFill(ctx, px + 10, py, 2, 16, '#3c2814');
    pxFill(ctx, px + 8, py + 3, 1, 3, '#907048');
    pxFill(ctx, px + 8, py + 10, 1, 3, '#583c24');
  },

  tree: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    // Ground shadow
    pxFill(ctx, px + 3, py + 14, 10, 2, '#347434');
    // Trunk
    pxFill(ctx, px + 6, py + 11, 4, 4, '#603c20');
    pxFill(ctx, px + 7, py + 11, 2, 4, '#885c34');
    // Dark outline canopy
    pxFill(ctx, px + 3, py + 1, 10, 11, '#183820');
    pxFill(ctx, px + 1, py + 3, 14, 8, '#183820');
    // Deep pine layer
    pxFill(ctx, px + 2, py + 3, 12, 8, '#246430');
    pxFill(ctx, px + 4, py + 2, 8, 9, '#246430');
    // Mid emerald canopy
    pxFill(ctx, px + 3, py + 2, 10, 7, '#389040');
    pxFill(ctx, px + 2, py + 4, 12, 4, '#389040');
    // Sunlit crown clusters
    pxFill(ctx, px + 4, py + 2, 7, 4, '#58bc50');
    pxFill(ctx, px + 5, py + 2, 4, 2, '#84e06c');
    pxFill(ctx, px + 3, py + 6, 3, 2, '#58bc50');
    pxFill(ctx, px + 10, py + 5, 3, 2, '#4ca848');
  },

  cut_tree: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 4, py + 13, 8, 2, '#387c34');
    // Spiky round cuttable sapling silhouette
    pxFill(ctx, px + 3, py + 3, 10, 10, '#183c1c');
    pxFill(ctx, px + 2, py + 5, 12, 6, '#183c1c');
    pxFill(ctx, px + 4, py + 2, 8, 12, '#183c1c');
    pxFill(ctx, px + 4, py + 4, 8, 8, '#308438');
    pxFill(ctx, px + 3, py + 6, 10, 4, '#308438');
    // Bright cut-able leaf highlights + pale stem bud
    pxFill(ctx, px + 5, py + 4, 5, 4, '#60c454');
    pxFill(ctx, px + 6, py + 5, 2, 2, '#94ec7c');
    pxFill(ctx, px + 7, py + 9, 2, 3, '#c8a464');
  },

  rock_smash: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 2, py + 4, 12, 10, '#4c2c18');
    pxFill(ctx, px + 4, py + 2, 8, 12, '#4c2c18');
    pxFill(ctx, px + 3, py + 4, 10, 9, '#986840');
    pxFill(ctx, px + 5, py + 3, 6, 10, '#986840');
    pxFill(ctx, px + 4, py + 4, 5, 4, '#c89464');
    pxFill(ctx, px + 5, py + 4, 2, 2, '#e4b888');
    // Distinct diagonal crack fissures
    pxFill(ctx, px + 6, py + 6, 1, 2, '#3c2010');
    pxFill(ctx, px + 7, py + 7, 2, 2, '#3c2010');
    pxFill(ctx, px + 9, py + 9, 2, 2, '#3c2010');
    pxFill(ctx, px + 10, py + 6, 2, 1, '#3c2010');
  },

  boulder: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 3, py + 2, 10, 12, '#38404c');
    pxFill(ctx, px + 2, py + 4, 12, 8, '#38404c');
    pxFill(ctx, px + 3, py + 4, 10, 8, '#747e8e');
    pxFill(ctx, px + 4, py + 3, 8, 10, '#747e8e');
    pxFill(ctx, px + 4, py + 4, 5, 4, '#a8b4c8');
    pxFill(ctx, px + 5, py + 4, 2, 2, '#dce4f4');
    pxFill(ctx, px + 5, py + 11, 7, 2, '#505864');
  },

  wall: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#505c68');
    pxFill(ctx, px, py, 16, 2, '#b4c0cc');
    pxFill(ctx, px + 1, py + 3, 6, 5, '#8c98a4');
    pxFill(ctx, px + 8, py + 3, 7, 5, '#8c98a4');
    pxFill(ctx, px + 1, py + 9, 4, 6, '#7c8894');
    pxFill(ctx, px + 6, py + 9, 9, 6, '#7c8894');
    pxFill(ctx, px + 1, py + 3, 6, 1, '#a8b4c0');
    pxFill(ctx, px + 8, py + 3, 7, 1, '#a8b4c0');
  },

  building: (ctx, px, py, info) => {
    const pal = resolveBuildingColors(info.mapId, info.tileX);
    // Shingled Hoenn roof top half + clean stucco facade & paned window bottom half
    pxFill(ctx, px, py, 16, 2, pal.roofDark);
    pxFill(ctx, px, py + 2, 16, 4, pal.roofMid);
    pxFill(ctx, px, py + 2, 16, 1, pal.roofHi);
    for (let sx = 1; sx < 16; sx += 4) {
      pxFill(ctx, px + sx, py + 3, 1, 2, pal.roofDark);
    }
    // Roof overhang trim
    pxFill(ctx, px, py + 6, 16, 1, pal.roofDark);
    pxFill(ctx, px, py + 7, 16, 1, shadeColor(pal.wall, 0.85));
    // Stucco wall
    pxFill(ctx, px, py + 8, 16, 7, pal.wall);
    pxFill(ctx, px, py + 15, 16, 1, pal.trim);
    // Framed window on alternating/center tiles
    pxFill(ctx, px + 4, py + 9, 8, 5, '#384454');
    pxFill(ctx, px + 5, py + 10, 6, 3, '#68b8f0');
    pxFill(ctx, px + 5, py + 10, 2, 2, '#b8ecff');
    pxFill(ctx, px + 8, py + 10, 1, 3, '#384454');
  },

  door: (ctx, px, py, info) => {
    const pal = resolveBuildingColors(info.mapId, info.tileX);
    const isAutoGlass =
      info.mapId.includes('center') ||
      info.mapId.includes('mart') ||
      info.mapId.includes('gym') ||
      info.mapId.includes('lab');
    pxFill(ctx, px, py, 16, 16, pal.wall);
    pxFill(ctx, px, py, 16, 2, pal.trim);
    // Door frame
    pxFill(ctx, px + 3, py + 2, 10, 13, '#302420');
    if (isAutoGlass) {
      pxFill(ctx, px + 4, py + 3, 8, 11, '#58b0e8');
      pxFill(ctx, px + 7, py + 3, 2, 11, '#306898');
      pxFill(ctx, px + 5, py + 4, 2, 4, '#b8ecff');
      pxFill(ctx, px + 10, py + 4, 1, 4, '#b8ecff');
    } else {
      pxFill(ctx, px + 4, py + 3, 8, 11, '#946236');
      pxFill(ctx, px + 5, py + 4, 6, 4, '#b07848');
      pxFill(ctx, px + 5, py + 9, 6, 4, '#7c502c');
      pxFill(ctx, px + 10, py + 8, 1, 2, '#f4cc48');
    }
    // Stone threshold step
    pxFill(ctx, px + 2, py + 14, 12, 2, '#c0c8d0');
  },

  sign: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 4, py + 13, 8, 2, '#3c7834');
    // Post
    pxFill(ctx, px + 6, py + 10, 4, 4, '#4c2c14');
    pxFill(ctx, px + 7, py + 10, 2, 4, '#885830');
    // Wooden signboard
    pxFill(ctx, px + 2, py + 2, 12, 9, '#4c2c14');
    pxFill(ctx, px + 3, py + 3, 10, 7, '#c89050');
    pxFill(ctx, px + 3, py + 3, 10, 1, '#e8b470');
    // Carved text lines
    pxFill(ctx, px + 4, py + 5, 8, 1, '#704420');
    pxFill(ctx, px + 4, py + 7, 6, 1, '#704420');
  },

  flower: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const frame = Math.floor(info.timeMs / 420) % 2;
    const redVariant = (info.tileX + info.tileY) % 2 === 0;
    const petal = redVariant ? '#f84848' : '#f8d840';
    const petalHi = redVariant ? '#ff8888' : '#fff898';
    const center = redVariant ? '#f8e048' : '#f07820';

    const drawBlossom = (bx: number, by: number): void => {
      pxFill(ctx, bx + 2, by + 4, 1, 3, '#287830');
      pxFill(ctx, bx + 1, by + 1, 3, 3, petal);
      pxFill(ctx, bx, by + 2, 5, 1, petal);
      pxFill(ctx, bx + 2, by, 1, 5, petal);
      pxFill(ctx, bx + 2, by + 1, 1, 1, petalHi);
      pxFill(ctx, bx + 2, by + 2, 1, 1, center);
    };

    drawBlossom(px + 2 + frame, py + 2);
    drawBlossom(px + 9 - frame, py + 8);
  },

  bridge: (ctx, px, py) => {
    // Water edge peeking top/bottom
    pxFill(ctx, px, py, 16, 16, '#348cf0');
    // Wooden boardwalk rails
    pxFill(ctx, px, py + 1, 16, 14, '#5c3818');
    pxFill(ctx, px, py + 2, 16, 12, '#b88048');
    pxFill(ctx, px, py + 2, 16, 2, '#d8a064');
    // Vertical planks
    for (let x = 0; x < 16; x += 4) {
      pxFill(ctx, px + x, py + 4, 3, 9, '#c88c50');
      pxFill(ctx, px + x + 3, py + 4, 1, 9, '#5c3818');
      pxFill(ctx, px + x + 1, py + 5, 1, 1, '#7c4c24');
      pxFill(ctx, px + x + 1, py + 11, 1, 1, '#7c4c24');
    }
    pxFill(ctx, px, py + 13, 16, 1, '#7c4c24');
  },

  cave_floor: (ctx, px, py, info) => {
    pxFill(ctx, px, py, 16, 16, '#b48c5c');
    pxFill(ctx, px + 2, py + 3, 3, 2, '#9c7448');
    pxFill(ctx, px + 10, py + 10, 3, 2, '#9c7448');
    pxFill(ctx, px + 6, py + 7, 2, 1, '#cca474');
    pxFill(ctx, px + 12, py + 3, 2, 1, '#cca474');
    if ((info.tileX + info.tileY) % 2 === 0) {
      pxFill(ctx, px + 4, py + 13, 2, 1, '#7c5830');
    }
  },

  cave_wall: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#5c4024');
    pxFill(ctx, px + 1, py + 1, 14, 5, '#8c6640');
    pxFill(ctx, px + 2, py + 1, 12, 2, '#a88058');
    pxFill(ctx, px, py + 6, 16, 2, '#3c2614');
    pxFill(ctx, px + 1, py + 8, 6, 6, '#705030');
    pxFill(ctx, px + 8, py + 8, 7, 6, '#705030');
    pxFill(ctx, px, py + 14, 16, 2, '#2c1c0c');
  },

  gym_floor: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#d8e4ec');
    pxFill(ctx, px, py + 15, 16, 1, '#a8bcc8');
    pxFill(ctx, px + 15, py, 1, 16, '#a8bcc8');
    pxFill(ctx, px + 1, py + 1, 14, 1, '#eff6fc');
    pxFill(ctx, px + 6, py + 6, 4, 4, '#c4d4e0');
    pxFill(ctx, px + 7, py + 7, 2, 2, '#e8f4fc');
  },

  gym_wall: (ctx, px, py, info) => {
    pxFill(ctx, px, py, 16, 16, '#384858');
    pxFill(ctx, px, py, 16, 3, '#586c7c');
    pxFill(ctx, px, py + 13, 16, 3, '#24303c');
    // Emerald & gold Hoenn gym trim band
    pxFill(ctx, px, py + 5, 16, 3, '#248c70');
    pxFill(ctx, px, py + 8, 16, 1, '#e8b838');
    if (info.tileX % 2 === 0) {
      // Gym Poké-emblem badge ornament
      pxFill(ctx, px + 6, py + 4, 4, 4, '#f4cc48');
      pxFill(ctx, px + 7, py + 5, 2, 2, '#38a888');
    }
  },

  counter: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const isMart = info.mapId.includes('mart') || info.mapId.includes('shop');
    const accent = isMart ? '#3080d0' : '#d84858';
    pxFill(ctx, px, py + 1, 16, 14, '#24303c');
    // Polished counter top
    pxFill(ctx, px + 1, py + 2, 14, 5, '#f4ecd8');
    pxFill(ctx, px + 1, py + 2, 14, 1, '#ffffff');
    // Accent front panel
    pxFill(ctx, px + 1, py + 7, 14, 6, accent);
    pxFill(ctx, px + 1, py + 7, 14, 1, shadeColor(accent, 1.25));
    pxFill(ctx, px + 1, py + 13, 14, 2, '#505864');
  },

  heal_machine: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const pulse = Math.floor(info.timeMs / 400) % 2 === 0;
    pxFill(ctx, px + 1, py + 1, 14, 14, '#303c48');
    pxFill(ctx, px + 2, py + 2, 12, 12, '#c8d6e4');
    pxFill(ctx, px + 3, py + 3, 10, 9, '#7c90a4');
    // Six Poké Ball healing sockets (3x2)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const bx = px + 4 + col * 3;
        const by = py + 4 + row * 4;
        pxFill(ctx, bx, by, 2, 2, pulse ? '#f8d848' : '#f06060');
      }
    }
    pxFill(ctx, px + 3, py + 12, 10, 2, '#506070');
  },

  pc_terminal: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const blink = Math.floor(info.timeMs / 550) % 2 === 0;
    pxFill(ctx, px + 2, py + 1, 12, 14, '#283440');
    pxFill(ctx, px + 3, py + 2, 10, 8, '#8c9aa8');
    // Glowing blue CRT screen
    pxFill(ctx, px + 4, py + 3, 8, 6, '#30a4f0');
    pxFill(ctx, px + 4, py + 3, 4, 2, '#a4e8ff');
    // Keyboard & LED
    pxFill(ctx, px + 3, py + 10, 10, 4, '#647080');
    pxFill(ctx, px + 4, py + 11, 6, 2, '#b8c4d0');
    pxFill(ctx, px + 11, py + 11, 1, 1, blink ? '#58f078' : '#287838');
  },

  rug_exit: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 1, py + 3, 14, 11, '#841c24');
    pxFill(ctx, px + 2, py + 4, 12, 9, '#d83840');
    pxFill(ctx, px + 3, py + 5, 10, 7, '#f0c040');
    pxFill(ctx, px + 4, py + 6, 8, 5, '#c83038');
    // Fringe tassels
    pxFill(ctx, px + 2, py + 14, 2, 1, '#f0c040');
    pxFill(ctx, px + 7, py + 14, 2, 1, '#f0c040');
    pxFill(ctx, px + 12, py + 14, 2, 1, '#f0c040');
  },

  stairs: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#483420');
    // 4 crisp stepped treads
    for (let step = 0; step < 4; step++) {
      const sy = py + 1 + step * 4;
      pxFill(ctx, px + 2, sy, 12, 2, '#d8c4a0');
      pxFill(ctx, px + 2, sy + 2, 12, 1, '#8c7458');
    }
    // Side handrails
    pxFill(ctx, px + 1, py, 1, 16, '#704828');
    pxFill(ctx, px + 14, py, 1, 16, '#704828');
  },

  void: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#101820');
  },

  mailbox: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 5, py + 13, 6, 2, '#3c7834');
    pxFill(ctx, px + 7, py + 8, 2, 6, '#6c4424');
    pxFill(ctx, px + 4, py + 3, 8, 6, '#384454');
    pxFill(ctx, px + 5, py + 4, 6, 4, '#98a6b8');
    pxFill(ctx, px + 5, py + 4, 5, 1, '#dce6f2');
    // Red mail flag
    pxFill(ctx, px + 11, py + 2, 2, 3, '#e44040');
  },

  bed: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 2, py + 1, 12, 14, '#5c3418');
    // Headboard & mattress
    pxFill(ctx, px + 3, py + 2, 10, 2, '#8c542c');
    // White pillow
    pxFill(ctx, px + 4, py + 4, 8, 3, '#f8f8f8');
    pxFill(ctx, px + 5, py + 6, 6, 1, '#ccd6e4');
    // Emerald / red blanket
    pxFill(ctx, px + 3, py + 7, 10, 7, '#d84444');
    pxFill(ctx, px + 3, py + 7, 10, 2, '#f07068');
    pxFill(ctx, px + 3, py + 13, 10, 1, '#9c2424');
  },

  tv: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const shimmer = Math.floor(info.timeMs / 280) % 2 === 0;
    // Antennae
    pxFill(ctx, px + 5, py + 1, 1, 2, '#788494');
    pxFill(ctx, px + 10, py + 1, 1, 2, '#788494');
    // CRT casing
    pxFill(ctx, px + 2, py + 3, 12, 11, '#2c3440');
    pxFill(ctx, px + 3, py + 4, 10, 7, '#4898e0');
    pxFill(ctx, px + 4, py + 5, 4, 3, shimmer ? '#a8e4ff' : '#78c8f8');
    // Control knobs
    pxFill(ctx, px + 3, py + 12, 6, 1, '#687484');
    pxFill(ctx, px + 11, py + 12, 1, 1, '#f05050');
  },

  table: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 1, py + 3, 14, 11, '#583418');
    pxFill(ctx, px + 2, py + 4, 12, 7, '#a86c34');
    pxFill(ctx, px + 2, py + 4, 12, 2, '#d09050');
    // Legs
    pxFill(ctx, px + 2, py + 11, 2, 3, '#744824');
    pxFill(ctx, px + 12, py + 11, 2, 3, '#744824');
    // Tiny notebook / cup accent
    pxFill(ctx, px + 5, py + 6, 4, 3, '#f4f0e0');
    pxFill(ctx, px + 10, py + 6, 2, 2, '#4898d8');
  },

  bookshelf: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 1, py + 1, 14, 14, '#442610');
    pxFill(ctx, px + 2, py + 2, 12, 12, '#7c4c24');
    // Shelf bays
    pxFill(ctx, px + 3, py + 3, 10, 4, '#341c0c');
    pxFill(ctx, px + 3, py + 9, 10, 4, '#341c0c');
    // Colorful book spines top shelf
    pxFill(ctx, px + 3, py + 3, 2, 4, '#e04848');
    pxFill(ctx, px + 5, py + 4, 2, 3, '#4888e0');
    pxFill(ctx, px + 7, py + 3, 2, 4, '#50b858');
    pxFill(ctx, px + 9, py + 3, 2, 4, '#f0c840');
    pxFill(ctx, px + 11, py + 4, 2, 3, '#d068b8');
    // Bottom shelf
    pxFill(ctx, px + 3, py + 9, 2, 4, '#48a898');
    pxFill(ctx, px + 5, py + 10, 2, 3, '#e87838');
    pxFill(ctx, px + 8, py + 9, 2, 4, '#5078d8');
    pxFill(ctx, px + 10, py + 9, 3, 4, '#d84050');
  },

  puddle: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const shimmer = Math.floor(info.timeMs / 440) % 2;
    pxFill(ctx, px + 3, py + 4, 10, 8, '#4094dc');
    pxFill(ctx, px + 2, py + 6, 12, 4, '#4094dc');
    pxFill(ctx, px + 4, py + 5, 8, 6, '#64b8f8');
    pxFill(ctx, px + 5 + shimmer, py + 6, 4, 1, '#c8f0ff');
    pxFill(ctx, px + 6 - shimmer, py + 9, 3, 1, '#a0e0ff');
  },

  bike_slope: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#906030');
    pxFill(ctx, px + 1, py, 14, 16, '#b47c44');
    // Sloped grooves & downward chevron hint
    for (let y = 2; y < 14; y += 5) {
      pxFill(ctx, px + 3, py + y, 3, 1, '#68401c');
      pxFill(ctx, px + 10, py + y, 3, 1, '#68401c');
      pxFill(ctx, px + 6, py + y + 1, 4, 1, '#583414');
      pxFill(ctx, px + 7, py + y + 2, 2, 1, '#583414');
    }
    pxFill(ctx, px + 1, py, 1, 16, '#cca064');
    pxFill(ctx, px + 14, py, 1, 16, '#6c441c');
  },

  thin_ice: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#a4e4fc');
    pxFill(ctx, px + 1, py + 1, 14, 14, '#c4f2ff');
    pxFill(ctx, px + 2, py + 2, 5, 2, '#eefcff');
    pxFill(ctx, px + 9, py + 10, 4, 2, '#eefcff');
    pxFill(ctx, px, py + 15, 16, 1, '#78c4e8');
    pxFill(ctx, px + 15, py, 1, 16, '#78c4e8');
  },

  cracked_ice: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#70b8dc');
    pxFill(ctx, px + 1, py + 1, 14, 14, '#88d0f0');
    // Distinct fracture lines
    pxFill(ctx, px + 3, py + 3, 2, 1, '#1c4c78');
    pxFill(ctx, px + 5, py + 4, 2, 2, '#1c4c78');
    pxFill(ctx, px + 7, py + 6, 3, 2, '#1c4c78');
    pxFill(ctx, px + 10, py + 8, 3, 1, '#1c4c78');
    pxFill(ctx, px + 6, py + 8, 1, 4, '#1c4c78');
    pxFill(ctx, px + 9, py + 3, 2, 3, '#286498');
  },

  warp_pad: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const pulse = Math.floor(info.timeMs / 260) % 2 === 0;
    pxFill(ctx, px + 2, py + 2, 12, 12, '#344868');
    pxFill(ctx, px + 3, py + 3, 10, 10, pulse ? '#58c0f8' : '#3888d0');
    pxFill(ctx, px + 5, py + 5, 6, 6, pulse ? '#d8f8ff' : '#88e0ff');
    pxFill(ctx, px + 7, py + 7, 2, 2, '#ffffff');
  },

  switch_pad: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 2, py + 2, 12, 12, '#2c3440');
    pxFill(ctx, px + 3, py + 3, 10, 10, '#e84848');
    pxFill(ctx, px + 4, py + 4, 8, 8, '#f88858');
    pxFill(ctx, px + 6, py + 6, 4, 4, '#fff0a8');
  },

  electric_barrier: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    const spark = Math.floor(info.timeMs / 150) % 2 === 0;
    pxFill(ctx, px + 1, py + 6, 14, 4, '#183868');
    pxFill(ctx, px + 2, py + 7, 12, 2, spark ? '#f8e848' : '#78d8ff');
    pxFill(ctx, px + 0, py + 4, 3, 8, '#485868');
    pxFill(ctx, px + 13, py + 4, 3, 8, '#485868');
  },

  gate_tile: (ctx, px, py, info) => {
    drawGroundBaseIfNeeded(ctx, px, py, info);
    pxFill(ctx, px + 6, py + 5, 4, 6, '#384858');
    pxFill(ctx, px + 1, py + 7, 14, 2, '#48a8e8');
    pxFill(ctx, px + 7, py + 1, 2, 14, '#f0c840');
    pxFill(ctx, px + 7, py + 7, 2, 2, '#ffffff');
  },

  underwater_floor: (ctx, px, py, info) => {
    pxFill(ctx, px, py, 16, 16, '#144c80');
    pxFill(ctx, px + 2, py + 3, 4, 1, '#1c64a0');
    pxFill(ctx, px + 9, py + 10, 5, 1, '#1c64a0');
    if ((info.tileX + info.tileY) % 3 === 0) {
      pxFill(ctx, px + 5, py + 7, 2, 2, '#0e3864');
    }
  },

  underwater_kelp: (ctx, px, py, info) => {
    pxFill(ctx, px, py, 16, 16, '#104474');
    const sway = Math.floor(info.timeMs / 400) % 2;
    for (let i = 0; i < 3; i++) {
      const kx = px + 2 + i * 5 + sway;
      pxFill(ctx, Math.min(px + 13, kx), py + 2, 2, 12, '#147858');
      pxFill(ctx, Math.min(px + 13, kx + 1), py + 4, 1, 8, '#28a878');
    }
  },

  underwater_wall: (ctx, px, py) => {
    pxFill(ctx, px, py, 16, 16, '#0a2444');
    pxFill(ctx, px + 1, py + 1, 14, 6, '#184470');
    pxFill(ctx, px + 2, py + 2, 10, 3, '#286094');
    pxFill(ctx, px + 1, py + 9, 6, 5, '#12385c');
    pxFill(ctx, px + 9, py + 9, 6, 5, '#12385c');
  },
};

function drawEmeraldTileImage(
  ctx: CanvasRenderingContext2D,
  tileType: TileType,
  px: number,
  py: number,
  info: Required<TileDrawContext>,
): boolean {
  if (!canDrawEmeraldImage(ctx)) return false;

  const drawBaseGround = (): boolean => {
    let baseKey = 'tilesets/grass.png';
    if (info.mapType === 'indoor') {
      baseKey = info.mapId.includes('center') || info.mapId.includes('mart')
        ? 'tilesets/indoor_clinic.png'
        : info.mapId.includes('lab')
          ? 'tilesets/indoor_lab.png'
          : 'tilesets/indoor_wood.png';
    } else if (info.mapType === 'cave') {
      baseKey = 'tilesets/cave_floor.png';
    } else if (info.mapType === 'gym') {
      baseKey = info.mapId.includes('sootopolis')
        ? 'tilesets/sootopolis_gym_floor.png'
        : 'tilesets/gym_floor.png';
    } else if (info.mapId === 'fortree_city') {
      baseKey = 'tilesets/fortree_grass.png';
    } else if (info.mapId === 'route_113' || info.mapId.startsWith('fallarbor')) {
      baseKey = 'tilesets/ash_grass.png';
    } else if (info.mapId === 'sootopolis_city') {
      baseKey = 'tilesets/sootopolis_ground.png';
    } else if (
      info.mapId.startsWith('elite_four') ||
      info.mapId.startsWith('champion_') ||
      info.mapId === 'pokemon_league_lobby' ||
      info.mapId === 'hall_of_fame'
    ) {
      baseKey = 'tilesets/e4_floor.png';
    }
    const baseImg = getEmeraldAsset(baseKey) ?? getEmeraldAsset('tilesets/grass.png');
    if (!baseImg) return false;
    ctx.drawImage(baseImg, px, py);
    return true;
  };

  switch (tileType) {
    case 'ground':
      return info.isOverlay ? true : drawBaseGround();
    case 'path': {
      const pKey =
        info.mapType === 'indoor'
          ? 'tilesets/indoor_wood.png'
          : info.mapId === 'fortree_city'
            ? 'tilesets/fortree_path.png'
            : info.mapId === 'route_113' || info.mapId.startsWith('fallarbor')
              ? 'tilesets/ash_path.png'
              : info.mapId === 'sootopolis_city'
                ? 'tilesets/sootopolis_path.png'
                : info.mapId.startsWith('elite_four') ||
                    info.mapId.startsWith('champion_') ||
                    info.mapId === 'pokemon_league_lobby'
                  ? 'tilesets/e4_carpet.png'
                  : 'tilesets/path.png';
      const img = getEmeraldAsset(pKey) ?? getEmeraldAsset('tilesets/path.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'tall_grass': {
      if (!info.isOverlay) drawBaseGround();
      const gKey =
        info.mapId === 'route_113' ? 'tilesets/ash_tall_grass.png' : 'tilesets/tall_grass.png';
      const img = getEmeraldAsset(gKey) ?? getEmeraldAsset('tilesets/tall_grass.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'long_grass': {
      if (!info.isOverlay) drawBaseGround();
      const img = getEmeraldAsset('tilesets/long_grass.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'flower': {
      const strip = getEmeraldAsset('tilesets/flower_frames.png');
      if (!strip) return false;
      const frame = (Math.floor(info.timeMs / 280) + info.tileX + info.tileY) % 3;
      ctx.drawImage(strip, frame * 16, 0, 16, 16, px, py, 16, 16);
      return true;
    }
    case 'water': {
      if (info.mapId === 'lavaridge_town') {
        const hs = getEmeraldAsset('tilesets/hot_spring_water.png');
        if (hs) {
          ctx.drawImage(hs, px, py);
          return true;
        }
      } else if (info.mapId === 'sootopolis_city') {
        const sw = getEmeraldAsset('tilesets/sootopolis_water.png');
        if (sw) {
          ctx.drawImage(sw, px, py);
          return true;
        }
      }
      const strip = getEmeraldAsset('tilesets/water_frames.png');
      if (!strip) return false;
      const frame = Math.floor(info.timeMs / 240) % 8;
      ctx.drawImage(strip, frame * 16, 0, 16, 16, px, py, 16, 16);
      return true;
    }
    case 'waterfall': {
      const img = getEmeraldAsset('tilesets/waterfall.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'deep_water': {
      const strip = getEmeraldAsset('tilesets/water_frames.png');
      if (!strip) return false;
      const frame = Math.floor(info.timeMs / 260) % 8;
      ctx.drawImage(strip, frame * 16, 0, 16, 16, px, py, 16, 16);
      ctx.fillStyle = 'rgba(12, 36, 112, 0.34)';
      ctx.fillRect(px, py, 16, 16);
      return true;
    }
    case 'sand': {
      const sKey =
        info.mapId === 'lavaridge_town' ? 'tilesets/lavaridge_sand.png' : 'tilesets/sand.png';
      const img = getEmeraldAsset(sKey) ?? getEmeraldAsset('tilesets/sand.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'bridge': {
      const bKey =
        info.mapId === 'fortree_city'
          ? 'tilesets/fortree_bridge.png'
          : info.mapId === 'route_108'
            ? 'tilesets/ship_deck.png'
            : 'tilesets/bridge.png';
      const img = getEmeraldAsset(bKey) ?? getEmeraldAsset('tilesets/bridge.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'ledge_down': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/ledge_down.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'ledge_left': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/ledge_left.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'ledge_right': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/ledge_right.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'tree': {
      drawBaseGround();
      if (info.treeQuadX >= 0 && info.treeQuadY >= 0) {
        const img = getEmeraldAsset('tilesets/tree_2x2.png');
        if (img) {
          ctx.drawImage(
            img,
            info.treeQuadX * 16,
            info.treeQuadY * 16,
            16,
            16,
            px,
            py,
            16,
            16,
          );
          return true;
        }
      }
      const singleImg = getEmeraldAsset('tilesets/tree_1x1.png');
      if (!singleImg) return false;
      ctx.drawImage(singleImg, px, py);
      return true;
    }
    case 'cut_tree': {
      drawBaseGround();
      const img = getEmeraldAsset('overworld/cut_tree.png');
      if (!img) return false;
      ctx.drawImage(img, 0, 0, 16, 16, px, py, 16, 16);
      return true;
    }
    case 'rock_smash': {
      drawBaseGround();
      const img = getEmeraldAsset('overworld/rock_smash.png');
      if (!img) return false;
      ctx.drawImage(img, 0, 0, 16, 16, px, py, 16, 16);
      return true;
    }
    case 'boulder': {
      drawBaseGround();
      const img = getEmeraldAsset('overworld/boulder.png');
      if (!img) return false;
      ctx.drawImage(img, 0, 0, 16, 16, px, py, 16, 16);
      return true;
    }
    case 'sign': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/sign.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'mailbox': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/mailbox.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'wall': {
      if (info.mapId === 'route_108') {
        const img = getEmeraldAsset('tilesets/ship_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      } else if (info.mapId === 'sootopolis_city') {
        const img = getEmeraldAsset('tilesets/sootopolis_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      } else if (info.mapId === 'sootopolis_gym') {
        const img = getEmeraldAsset('tilesets/sootopolis_gym_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      } else if (
        info.mapId.startsWith('elite_four') ||
        info.mapId.startsWith('champion_') ||
        info.mapId === 'pokemon_league_lobby'
      ) {
        const img = getEmeraldAsset('tilesets/e4_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      }
      if (info.mapType === 'cave') {
        const img = getEmeraldAsset('tilesets/cave_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      } else if (info.mapType === 'gym') {
        const img = getEmeraldAsset('tilesets/gym_wall.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      } else if (info.mapType === 'indoor') {
        if (info.northWall) {
          const img = getEmeraldAsset('tilesets/indoor_wall.png');
          if (img) {
            ctx.drawImage(img, px, py);
            return true;
          }
        } else if (info.interiorWall) {
          // Crisp interior room divider/pillar matching indoor_wall palette
          ctx.fillStyle = '#384458';
          ctx.fillRect(px, py, 16, 16);
          ctx.fillStyle = '#e8ecc8';
          ctx.fillRect(px + 1, py + 1, 14, 10);
          ctx.fillStyle = '#d4d8b4';
          ctx.fillRect(px + 1, py + 7, 14, 4);
          ctx.fillStyle = '#485470';
          ctx.fillRect(px + 1, py + 11, 14, 1);
          ctx.fillStyle = '#d4bc4c';
          ctx.fillRect(px + 1, py + 12, 14, 2);
          ctx.fillStyle = '#384458';
          ctx.fillRect(px + 1, py + 14, 14, 2);
          return true;
        } else {
          ctx.fillStyle = '#181c24';
          ctx.fillRect(px, py, 16, 16);
          return true;
        }
      }
      return false;
    }
    case 'cave_floor': {
      const img = getEmeraldAsset('tilesets/cave_floor.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'cave_wall': {
      const wKey =
        info.mapId === 'sootopolis_city' ? 'tilesets/sootopolis_wall.png' : 'tilesets/cave_wall.png';
      const img = getEmeraldAsset(wKey) ?? getEmeraldAsset('tilesets/cave_wall.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'gym_floor': {
      const key =
        info.mapId === 'route_108'
          ? 'tilesets/ship_deck.png'
          : info.mapId === 'sootopolis_gym'
            ? 'tilesets/sootopolis_gym_floor.png'
            : info.mapId.startsWith('elite_four') || info.mapId.startsWith('champion_')
              ? 'tilesets/e4_floor.png'
              : info.mapId.includes('center') || info.mapId.includes('mart') || info.mapId.includes('shop')
                ? 'tilesets/indoor_clinic.png'
                : 'tilesets/gym_floor.png';
      const img = getEmeraldAsset(key) ?? getEmeraldAsset('tilesets/gym_floor.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'gym_wall': {
      const key =
        info.mapId === 'route_108'
          ? 'tilesets/ship_wall.png'
          : info.mapId === 'sootopolis_gym'
            ? 'tilesets/sootopolis_gym_wall.png'
            : info.mapId.startsWith('elite_four') || info.mapId.startsWith('champion_')
              ? 'tilesets/e4_wall.png'
              : 'tilesets/gym_wall.png';
      const img = getEmeraldAsset(key) ?? getEmeraldAsset('tilesets/gym_wall.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'puddle': {
      if (info.mapId === 'sootopolis_gym') {
        const img = getEmeraldAsset('tilesets/sootopolis_gym_ice.png');
        if (img) {
          ctx.drawImage(img, px, py);
          return true;
        }
      }
      return false;
    }
    case 'rug_exit': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/rug_exit.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'stairs': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/stairs.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'tv': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/tv.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'bed': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/bed.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'pc_terminal': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/pc_terminal.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'table': {
      drawBaseGround();
      const tKey =
        info.mapId.includes('house') || info.mapId.includes('cycles')
          ? 'tilesets/table_pink.png'
          : 'tilesets/table.png';
      const img = getEmeraldAsset(tKey) ?? getEmeraldAsset('tilesets/table.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'counter': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/counter.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'heal_machine': {
      drawBaseGround();
      const img = getEmeraldAsset('tilesets/heal_machine.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    case 'bookshelf': {
      drawBaseGround();
      const bKey =
        info.mapId.includes('mart') || info.mapId.includes('shop')
          ? 'tilesets/mart_shelf.png'
          : 'tilesets/bookshelf.png';
      const img = getEmeraldAsset(bKey) ?? getEmeraldAsset('tilesets/bookshelf.png');
      if (!img) return false;
      ctx.drawImage(img, px, py);
      return true;
    }
    default:
      return false;
  }
}

/**
 * Draws a single 16x16 GBA overworld/interior tile at pixel coordinates (px, py).
 */
export function drawOverworldTile(
  ctx: CanvasRenderingContext2D,
  tileType: TileType,
  px: number,
  py: number,
  context: TileDrawContext = {},
): void {
  const info: Required<TileDrawContext> = {
    timeMs: context.timeMs ?? 0,
    tileX: context.tileX ?? 0,
    tileY: context.tileY ?? 0,
    mapType: context.mapType ?? 'route',
    mapId: context.mapId ?? '',
    isOverlay: context.isOverlay ?? false,
    treeQuadX: context.treeQuadX ?? -1,
    treeQuadY: context.treeQuadY ?? -1,
    northWall: context.northWall ?? false,
    interiorWall: context.interiorWall ?? false,
  };
  const rx = Math.round(px);
  const ry = Math.round(py);
  if (drawEmeraldTileImage(ctx, tileType, rx, ry, info)) {
    return;
  }
  const painter = TILE_PAINTERS[tileType] ?? TILE_PAINTERS.ground;
  painter(ctx, rx, ry, info);
}
