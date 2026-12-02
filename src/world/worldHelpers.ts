import { defaultRng, type Rng } from '../core';
import type {
  Direction,
  MapData,
  MapItemBall,
  MapNpc,
  MapSign,
  MapTrigger,
  MapWarp,
  TileType,
  TrainerConfig,
  WildEncounterTable,
} from '../types';
import { MAPS_BY_ID } from './maps';

export interface PassabilityOptions {
  direction?: Direction;
  canSurf?: boolean;
  canCut?: boolean;
  canRockSmash?: boolean;
  canStrength?: boolean;
  canWaterfall?: boolean;
  canPassElectricBarrier?: boolean;
  canPassGate?: boolean;
}

export type EncounterMethod =
  | 'land'
  | 'surf'
  | 'oldRod'
  | 'goodRod'
  | 'superRod'
  | 'rockSmash';

export interface WildEncounterResult {
  speciesId: string;
  level: number;
}

export interface TrainerSightHit {
  npc: MapNpc;
  trainer: TrainerConfig;
  distance: number;
}

const PASSABLE_GROUND_TILES = new Set<TileType>([
  'ground',
  'path',
  'tall_grass',
  'long_grass',
  'sand',
  'door',
  'flower',
  'bridge',
  'cave_floor',
  'gym_floor',
  'rug_exit',
  'stairs',
  'puddle',
  'bike_slope',
  'thin_ice',
  'cracked_ice',
  'warp_pad',
  'switch_pad',
  'underwater_floor',
  'underwater_kelp',
]);

const DIRECTION_DELTAS: Readonly<Record<Direction, { dx: number; dy: number }>> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** Looks up a MapData entry by its map ID. */
export function getMapById(mapId: string): MapData | undefined {
  return MAPS_BY_ID[mapId];
}

/** Returns true if (x, y) lies inside the map's tile bounds. */
export function isInBounds(map: MapData, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    x < map.width &&
    y >= 0 &&
    y < map.height
  );
}

/** Returns the TileType at (x, y), or null when out of bounds. */
export function getTileAt(map: MapData, x: number, y: number): TileType | null {
  if (!isInBounds(map, x, y)) {
    return null;
  }
  return map.tiles[y]?.[x] ?? null;
}

/** Returns the one-way jump direction for a ledge tile, or null otherwise. */
export function getLedgeDirection(tile: TileType | null): Direction | null {
  switch (tile) {
    case 'ledge_down':
      return 'down';
    case 'ledge_left':
      return 'left';
    case 'ledge_right':
      return 'right';
    default:
      return null;
  }
}

/** Returns true when the tile is an HM01 Cut bush obstacle. */
export function isCutTree(tile: TileType | null): boolean {
  return tile === 'cut_tree';
}

/** Returns true when the tile is an HM06 Rock Smash boulder obstacle. */
export function isRockSmash(tile: TileType | null): boolean {
  return tile === 'rock_smash';
}

/** Returns true when the tile is an HM04 Strength boulder obstacle. */
export function isStrengthBoulder(tile: TileType | null): boolean {
  return tile === 'boulder';
}

/** Returns true when stepping onto the tile can trigger wild land encounters. */
export function isTallGrassTile(tile: TileType | null): boolean {
  return tile === 'tall_grass' || tile === 'long_grass' || tile === 'underwater_kelp';
}

/** Returns true when the tile is surfable water. */
export function isWaterTile(tile: TileType | null): boolean {
  return tile === 'water' || tile === 'deep_water';
}

/**
 * Checks whether a tile can be traversed given an optional movement direction
 * or HM capability flags.
 */
export function isTilePassable(
  tile: TileType | null,
  options?: PassabilityOptions | Direction,
): boolean {
  if (!tile) return false;

  const opts: PassabilityOptions =
    typeof options === 'string' ? { direction: options } : (options ?? {});

  if (PASSABLE_GROUND_TILES.has(tile)) {
    return true;
  }

  const ledgeDir = getLedgeDirection(tile);
  if (ledgeDir) {
    return opts.direction === ledgeDir;
  }

  if (isWaterTile(tile)) {
    return Boolean(opts.canSurf);
  }

  if (tile === 'waterfall') {
    return Boolean(opts.canSurf && opts.canWaterfall);
  }

  if (tile === 'electric_barrier') {
    return Boolean(opts.canPassElectricBarrier);
  }

  if (tile === 'gate_tile') {
    return Boolean(opts.canPassGate);
  }

  if (isCutTree(tile)) {
    return Boolean(opts.canCut);
  }

  if (isRockSmash(tile)) {
    return Boolean(opts.canRockSmash);
  }

  if (isStrengthBoulder(tile)) {
    return Boolean(opts.canStrength);
  }

  return false;
}

/** Finds an active warp at (x, y) whose requiredFlag (if any) is satisfied. */
export function getWarpAt(
  map: MapData,
  x: number,
  y: number,
  flags: Readonly<Record<string, boolean>> = {},
): MapWarp | undefined {
  return map.warps.find((warp) => {
    if (warp.x !== x || warp.y !== y) return false;
    if (warp.requiredFlag && !flags[warp.requiredFlag]) return false;
    return true;
  });
}

/** Finds a readable sign, TV, mailbox, statue, or bookshelf at (x, y). */
export function getSignAt(
  map: MapData,
  x: number,
  y: number,
): MapSign | undefined {
  return map.signs?.find((sign) => sign.x === x && sign.y === y);
}

/** Finds an active step-on trigger covering (x, y) whose flags match. */
export function getTriggerAt(
  map: MapData,
  x: number,
  y: number,
  flags: Readonly<Record<string, boolean>> = {},
): MapTrigger | undefined {
  return map.triggers?.find((trigger) => {
    const w = trigger.width ?? 1;
    const h = trigger.height ?? 1;
    if (
      x < trigger.x ||
      x >= trigger.x + w ||
      y < trigger.y ||
      y >= trigger.y + h
    ) {
      return false;
    }
    if (trigger.requiredFlag && !flags[trigger.requiredFlag]) return false;
    if (trigger.excludedFlag && flags[trigger.excludedFlag]) return false;
    return true;
  });
}

/** Filters map NPCs to those currently visible given story flags. */
export function getActiveNpcs(
  map: MapData,
  flags: Readonly<Record<string, boolean>> = {},
): MapNpc[] {
  return map.npcs.filter((npc) => {
    if (npc.visibleFlag && !flags[npc.visibleFlag]) return false;
    if (npc.hiddenFlag && flags[npc.hiddenFlag]) return false;
    return true;
  });
}

/** Filters overworld visible item balls to those not hidden and not yet picked up. */
export function getActiveItemBalls(
  map: MapData,
  flags: Readonly<Record<string, boolean>> = {},
  includeHidden = false,
): MapItemBall[] {
  return map.itemBalls.filter((ball) => (includeHidden || !ball.hidden) && !flags[ball.flag]);
}

/** Finds an active NPC standing at (x, y). */
export function getNpcAt(
  map: MapData,
  x: number,
  y: number,
  flags: Readonly<Record<string, boolean>> = {},
): MapNpc | undefined {
  return getActiveNpcs(map, flags).find((npc) => npc.x === x && npc.y === y);
}

/** Finds an uncollected visible item ball at (x, y). */
export function getItemBallAt(
  map: MapData,
  x: number,
  y: number,
  flags: Readonly<Record<string, boolean>> = {},
): MapItemBall | undefined {
  return getActiveItemBalls(map, flags, false).find(
    (ball) => ball.x === x && ball.y === y,
  );
}

/** Checks tile passability AND absence of blocking NPCs/item balls at (x, y). */
export function canStepTo(
  map: MapData,
  x: number,
  y: number,
  flags: Readonly<Record<string, boolean>> = {},
  options?: PassabilityOptions | Direction,
): boolean {
  const tile = getTileAt(map, x, y);
  if (!isTilePassable(tile, options)) {
    return false;
  }
  if (getNpcAt(map, x, y, flags)) {
    return false;
  }
  if (getItemBallAt(map, x, y, flags)) {
    return false;
  }
  return true;
}

/** Rolls a wild Pokémon species and level from a map's encounter table. */
export function rollWildEncounter(
  table: WildEncounterTable | undefined,
  method: EncounterMethod = 'land',
  rng: Rng = defaultRng,
): WildEncounterResult | null {
  const entries = table?.[method];
  if (!entries || entries.length === 0) {
    return null;
  }
  const picked = rng.weightedPick(entries);
  const minLv = Math.min(picked.minLevel, picked.maxLevel);
  const maxLv = Math.max(picked.minLevel, picked.maxLevel);
  return {
    speciesId: picked.speciesId,
    level: rng.int(minLv, maxLv),
  };
}

/**
 * Checks whether any undefeated trainer on `map` has an unobstructed line of sight
 * to the player at `(playerX, playerY)`.
 */
export function getTrainerSightHit(
  map: MapData,
  playerX: number,
  playerY: number,
  flags: Readonly<Record<string, boolean>> = {},
  defeatedTrainers: readonly string[] = [],
): TrainerSightHit | null {
  const activeNpcs = getActiveNpcs(map, flags);
  for (const npc of activeNpcs) {
    const trainer = npc.trainerConfig;
    if (!trainer || trainer.sightRange <= 0) continue;
    if (defeatedTrainers.includes(trainer.trainerId)) continue;
    if (trainer.defeatFlag && flags[trainer.defeatFlag]) continue;

    const delta = DIRECTION_DELTAS[npc.facing];
    for (let step = 1; step <= trainer.sightRange; step++) {
      const tx = npc.x + delta.dx * step;
      const ty = npc.y + delta.dy * step;
      if (!isInBounds(map, tx, ty)) break;

      if (tx === playerX && ty === playerY) {
        return { npc, trainer, distance: step };
      }

      const tile = getTileAt(map, tx, ty);
      if (!isTilePassable(tile, npc.facing)) break;
      if (getNpcAt(map, tx, ty, flags)) break;
      if (getItemBallAt(map, tx, ty, flags)) break;
    }
  }
  return null;
}
