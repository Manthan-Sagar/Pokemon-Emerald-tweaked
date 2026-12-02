import type { MapData, MapNpc, MapSign, MapWarp, TileType } from '../../types';

/** Compact ASCII-to-TileType mapping for readable map grids. */
export const DEFAULT_TILE_LEGEND: Readonly<Record<string, TileType>> = {
  '.': 'ground',
  ',': 'path',
  'g': 'tall_grass',
  'G': 'long_grass',
  '~': 'water',
  'W': 'deep_water',
  'F': 'waterfall',
  's': 'sand',
  'v': 'ledge_down',
  '<': 'ledge_left',
  '>': 'ledge_right',
  'T': 'tree',
  'c': 'cut_tree',
  'r': 'rock_smash',
  'o': 'boulder',
  '#': 'wall',
  'B': 'building',
  'D': 'door',
  'S': 'sign',
  '*': 'flower',
  '=': 'bridge',
  '_': 'cave_floor',
  'X': 'cave_wall',
  'f': 'gym_floor',
  'w': 'gym_wall',
  'C': 'counter',
  'H': 'heal_machine',
  'P': 'pc_terminal',
  'E': 'rug_exit',
  '^': 'stairs',
  ' ': 'void',
  'M': 'mailbox',
  'b': 'bed',
  'V': 'tv',
  't': 'table',
  'K': 'bookshelf',
  'p': 'puddle',
  '/': 'bike_slope',
  'I': 'thin_ice',
  'J': 'cracked_ice',
  'O': 'warp_pad',
  '+': 'switch_pad',
  '%': 'electric_barrier',
  'L': 'gate_tile',
  'U': 'underwater_floor',
  'k': 'underwater_kelp',
  'u': 'underwater_wall',
};

/** Parses an array of equal-length ASCII strings into a TileType[y][x] grid. */
export function parseTileGrid(
  rows: readonly string[],
  overrides: Readonly<Record<string, TileType>> = {},
): TileType[][] {
  if (rows.length === 0) {
    throw new Error('Map grid must have at least one row');
  }
  const width = rows[0].length;
  return rows.map((row, y) => {
    if (row.length !== width) {
      throw new Error(
        `Row ${y} length ${row.length} does not match expected width ${width}`,
      );
    }
    const tiles: TileType[] = [];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      const tile = overrides[ch] ?? DEFAULT_TILE_LEGEND[ch];
      if (!tile) {
        throw new Error(`Unknown tile symbol '${ch}' at (${x}, ${y})`);
      }
      tiles.push(tile);
    }
    return tiles;
  });
}

export interface PokecenterSpec {
  id: string;
  name: string;
  regionSection: string;
  returnMapId: string;
  returnX: number;
  returnY: number;
}

const POKECENTER_ROWS = [
  '############',
  '#KK#HCH#PPP#',
  '#ff#fff#fff#',
  '#ffffffffff#',
  '#ffttffffff#',
  '#ffffffffff#',
  '#fffffffKKf#',
  '#ffffffffff#',
  '#ffffEEffff#',
  '############',
];

/** Builds a standardized Emerald Pokémon Center interior map. */
export function createPokecenterMap(spec: PokecenterSpec): MapData {
  const tiles = parseTileGrid(POKECENTER_ROWS);
  const warps: MapWarp[] = [
    {
      x: 5,
      y: 8,
      targetMapId: spec.returnMapId,
      targetX: spec.returnX,
      targetY: spec.returnY,
      targetFacing: 'down',
      transition: 'door',
    },
    {
      x: 6,
      y: 8,
      targetMapId: spec.returnMapId,
      targetX: spec.returnX,
      targetY: spec.returnY,
      targetFacing: 'down',
      transition: 'door',
    },
  ];
  const npcs: MapNpc[] = [
    {
      id: `${spec.id}_nurse`,
      name: 'NURSE JOY',
      x: 5,
      y: 2,
      facing: 'down',
      spriteKey: 'nurse',
      movement: 'static',
      healCenter: true,
      scriptId: 'script_pokecenter_nurse',
      dialogue: [
        'Welcome to our POKéMON CENTER!',
        'We restore your tired POKéMON to full health.',
      ],
    },
    {
      id: `${spec.id}_patron`,
      name: 'LASS',
      x: 2,
      y: 5,
      facing: 'right',
      spriteKey: 'lass',
      movement: 'look_around',
      dialogue: [
        'The PC in the corner connects to LANETTE’s storage system.',
        'Any POKéMON you catch beyond six are safely transferred there!',
      ],
    },
  ];
  const signs: MapSign[] = [
    {
      x: 8,
      y: 1,
      kind: 'sign',
      text: ['Accessed SOMEONE’S PC!', 'POKéMON Storage System opened.'],
    },
    {
      x: 9,
      y: 1,
      kind: 'sign',
      text: ['Accessed SOMEONE’S PC!', 'POKéMON Storage System opened.'],
    },
    {
      x: 1,
      y: 1,
      kind: 'bookshelf',
      text: ['POKéMON Trainer’s Tips: Press START to open your Bag and save anytime!'],
    },
  ];
  // Interactive PC NPC right in front of the counter terminal on tile (9,2) would block;
  // instead attach a PC terminal NPC behind the counter or let signs + PC access interact on (9,1).
  // Wait: adding an invisible/terminal interaction NPC or sign? Let's place an accessible PC Aide next to the PC at (10,2)
  // with pcAccess: true AND scriptId: 'script_pc_terminal' so players can always open the PC via NPC interaction too!
  npcs.push({
    id: `${spec.id}_pc_terminal`,
    name: 'PC TERMINAL',
    x: 9,
    y: 1,
    facing: 'down',
    spriteKey: 'aide',
    movement: 'static',
    pcAccess: true,
    scriptId: 'script_pc_terminal',
    dialogue: ['Accessing the POKéMON Storage System...'],
  });

  return {
    id: spec.id,
    name: spec.name,
    regionSection: spec.regionSection,
    width: 12,
    height: 10,
    bgmKey: 'pokecenter',
    battleBgKey: 'indoor',
    mapType: 'indoor',
    tiles,
    warps,
    npcs,
    itemBalls: [],
    signs,
    allowRunning: true,
    allowBike: false,
  };
}

export interface PokemartSpec {
  id: string;
  name: string;
  regionSection: string;
  returnMapId: string;
  returnX: number;
  returnY: number;
  shopItems: string[];
  scriptId: string;
  shopperDialogue?: string[];
}

const POKEMART_ROWS = [
  '##########',
  '#KK#KK#KK#',
  '#Cff.....#',
  '#C.......#',
  '#C...KK..#',
  '#....KK..#',
  '#........#',
  '#...EE...#',
  '##########',
];

/** Builds a standardized Emerald Poké Mart interior map. */
export function createPokemartMap(spec: PokemartSpec): MapData {
  const tiles = parseTileGrid(POKEMART_ROWS);
  const warps: MapWarp[] = [
    {
      x: 4,
      y: 7,
      targetMapId: spec.returnMapId,
      targetX: spec.returnX,
      targetY: spec.returnY,
      targetFacing: 'down',
      transition: 'door',
    },
    {
      x: 5,
      y: 7,
      targetMapId: spec.returnMapId,
      targetX: spec.returnX,
      targetY: spec.returnY,
      targetFacing: 'down',
      transition: 'door',
    },
  ];
  const npcs: MapNpc[] = [
    {
      id: `${spec.id}_clerk`,
      name: 'CLERK',
      x: 2,
      y: 3,
      facing: 'right',
      spriteKey: 'mart',
      movement: 'static',
      shopItems: spec.shopItems,
      scriptId: spec.scriptId,
      dialogue: ['Welcome to the POKé MART! How may I help you?'],
    },
    {
      id: `${spec.id}_shopper`,
      name: 'YOUNGSTER',
      x: 7,
      y: 5,
      facing: 'left',
      spriteKey: 'youngster',
      movement: 'look_around',
      dialogue: spec.shopperDialogue ?? [
        'Stocking up on POTIONs and POKé BALLs before a route is always smart!',
      ],
    },
  ];
  const signs: MapSign[] = [
    {
      x: 5,
      y: 4,
      kind: 'bookshelf',
      text: ['Shelves stacked neatly with POTIONs, ANTIDOTEs, and POKé BALLs.'],
    },
  ];
  return {
    id: spec.id,
    name: spec.name,
    regionSection: spec.regionSection,
    width: 10,
    height: 9,
    bgmKey: 'shop',
    battleBgKey: 'indoor',
    mapType: 'indoor',
    tiles,
    warps,
    npcs,
    itemBalls: [],
    signs,
    allowRunning: true,
    allowBike: false,
  };
}
