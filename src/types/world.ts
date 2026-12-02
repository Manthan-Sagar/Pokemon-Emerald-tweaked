import type { WeatherType } from './battle';
import type { AbilityId, StatBlock } from './pokemon';
import type { AudioTrackId } from './ui';

/** Cardinal facing and movement directions. */
export type Direction = 'up' | 'down' | 'left' | 'right';

/** Overworld and interior map tile identifiers. */
export type TileType =
  | 'ground'
  | 'path'
  | 'tall_grass'
  | 'long_grass'
  | 'water'
  | 'deep_water'
  | 'waterfall'
  | 'sand'
  | 'ledge_down'
  | 'ledge_left'
  | 'ledge_right'
  | 'tree'
  | 'cut_tree'
  | 'rock_smash'
  | 'boulder'
  | 'wall'
  | 'building'
  | 'door'
  | 'sign'
  | 'flower'
  | 'bridge'
  | 'cave_floor'
  | 'cave_wall'
  | 'gym_floor'
  | 'gym_wall'
  | 'counter'
  | 'heal_machine'
  | 'pc_terminal'
  | 'rug_exit'
  | 'stairs'
  | 'void'
  | 'mailbox'
  | 'bed'
  | 'tv'
  | 'table'
  | 'bookshelf'
  | 'puddle'
  | 'bike_slope'
  | 'thin_ice'
  | 'cracked_ice'
  | 'warp_pad'
  | 'switch_pad'
  | 'electric_barrier'
  | 'gate_tile'
  | 'underwater_floor'
  | 'underwater_kelp'
  | 'underwater_wall';

/** Teleport / door / stair transition on a map tile. */
export interface MapWarp {
  x: number;
  y: number;
  targetMapId: string;
  targetX: number;
  targetY: number;
  targetFacing?: Direction;
  transition?: 'door' | 'stairs' | 'cave' | 'walk' | 'fade';
  requiredFlag?: string;
}

/** Enemy party slot definition for trainers. */
export interface TrainerPokemonSpec {
  speciesId: string;
  level: number;
  moves?: string[];
  heldItemId?: string;
  ability?: AbilityId;
  ivs?: Partial<StatBlock>;
}

/** Trainer configuration attached to an overworld NPC. */
export interface TrainerConfig {
  trainerId: string;
  name: string;
  trainerClass: string;
  spriteKey: string;
  sightRange: number;
  party: TrainerPokemonSpec[];
  prizeMoney: number;
  introDialogue: string[];
  defeatDialogue: string[];
  postBattleDialogue: string[];
  isDoubleBattle?: boolean;
  isBoss?: boolean;
  rewardItemId?: string;
  rewardBadge?: string;
  defeatFlag?: string;
  bgmKey?: AudioTrackId;
}

/** Overworld NPC definition supporting dialogue, trainers, shops, healing, PCs, and scripts. */
export interface MapNpc {
  id: string;
  name: string;
  x: number;
  y: number;
  facing: Direction;
  spriteKey: string;
  movement?: 'static' | 'look_around' | 'wander' | 'patrol';
  patrolPath?: Direction[];
  dialogue: string[];
  trainerConfig?: TrainerConfig;
  shopItems?: string[];
  healCenter?: boolean;
  pcAccess?: boolean;
  scriptId?: string;
  /** NPC only spawns if this story flag is true. */
  visibleFlag?: string;
  /** NPC disappears once this story flag becomes true. */
  hiddenFlag?: string;
  givesItem?: {
    itemId: string;
    quantity?: number;
    flag: string;
    dialogueBefore?: string[];
    dialogueAfter?: string[];
  };
}

/** Pickable overworld item ball or hidden item. */
export interface MapItemBall {
  id: string;
  x: number;
  y: number;
  itemId: string;
  quantity: number;
  flag: string;
  hidden?: boolean;
}

/** Readable sign, bookshelf, TV, or monument tile metadata. */
export interface MapSign {
  x: number;
  y: number;
  text: string[];
  kind?: 'sign' | 'bookshelf' | 'tv' | 'mailbox' | 'statue';
}

/** Step-on or area cutscene trigger. */
export interface MapTrigger {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  scriptId: string;
  requiredFlag?: string;
  excludedFlag?: string;
}

/** Single wild encounter slot with level range and percentage weight. */
export interface WildEncounterEntry {
  speciesId: string;
  minLevel: number;
  maxLevel: number;
  weight: number;
}

/** Wild encounter tables grouped by terrain / rod method. */
export interface WildEncounterTable {
  land?: WildEncounterEntry[];
  surf?: WildEncounterEntry[];
  oldRod?: WildEncounterEntry[];
  goodRod?: WildEncounterEntry[];
  superRod?: WildEncounterEntry[];
  rockSmash?: WildEncounterEntry[];
  /** Base encounter rate out of 255 / step threshold (default ~20 for grass). */
  encounterRate?: number;
}

/** Seamless border connection between adjacent outdoor maps. */
export interface MapConnection {
  direction: Direction;
  targetMapId: string;
  offset: number;
}

export interface MapDiveSpot {
  x: number;
  y: number;
  targetMapId: string;
  targetX: number;
  targetY: number;
  targetFacing?: Direction;
}

export interface MapWarpPad {
  x: number;
  y: number;
  targetMapId?: string;
  targetX: number;
  targetY: number;
  targetFacing?: Direction;
}

/** Complete map definition for towns, routes, interiors, caves, and gyms. */
export interface MapData {
  id: string;
  name: string;
  regionSection?: string;
  width: number;
  height: number;
  bgmKey: AudioTrackId;
  battleBgKey: string;
  mapType: 'town' | 'route' | 'indoor' | 'cave' | 'gym';
  weather?: WeatherType;
  isDark?: boolean;
  isUnderwater?: boolean;
  gymPuzzle?:
    | 'dewford_dark'
    | 'mauville_switches'
    | 'lavaridge_steam'
    | 'fortree_gates'
    | 'mossdeep_warps'
    | 'sootopolis_ice';
  /** 2D tile grid indexed as tiles[y][x]. */
  tiles: TileType[][];
  /** Optional upper visual overlay layer indexed as overlayTiles[y][x]. */
  overlayTiles?: (TileType | null)[][];
  warps: MapWarp[];
  diveSpots?: MapDiveSpot[];
  warpPads?: MapWarpPad[];
  npcs: MapNpc[];
  itemBalls: MapItemBall[];
  signs?: MapSign[];
  triggers?: MapTrigger[];
  encounters?: WildEncounterTable;
  connections?: MapConnection[];
  canFly?: boolean;
  allowRunning?: boolean;
  allowBike?: boolean;
}
