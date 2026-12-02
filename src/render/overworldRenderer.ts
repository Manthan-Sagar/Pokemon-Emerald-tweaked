import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type Direction,
  type MapData,
  type MapItemBall,
  type MapNpc,
  type PlayerGender,
  type TileType,
  type WeatherType,
} from '../types';
import { canDrawEmeraldImage, getEmeraldAsset } from './emeraldAssets';
import {
  CompiledSprite,
  drawCompiledSprite,
  hexWithAlpha,
  PixelGrid,
  shadeColor,
} from './pixelCanvas';
import { drawOverworldTile, TILE_SIZE } from './overworldTiles';

/** Runtime entity override for smooth NPC interpolation/visibility during scripts. */
export interface OverworldNpcOverride {
  x?: number;
  y?: number;
  visualX?: number;
  visualY?: number;
  facing?: Direction;
  hidden?: boolean;
  stepFrame?: number;
}

/** Floating emote bubble state above player or an NPC. */
export interface OverworldEmote {
  target: 'player' | string;
  emote: 'exclamation' | 'question' | 'heart' | 'music';
  progress?: number;
}

/** Screen transition overlay descriptor. */
export interface OverworldTransition {
  kind: 'fade_black' | 'fade_white' | 'encounter_flash' | 'wipe';
  /** Normalized progress in 0..1. */
  progress: number;
}

/** Complete frame snapshot consumed by OverworldRenderer.render(). */
export interface OverworldRenderState {
  map: MapData;
  player: {
    x: number;
    y: number;
    visualX?: number;
    visualY?: number;
    facing: Direction;
    gender: PlayerGender;
    moving?: boolean;
    running?: boolean;
    surfing?: boolean;
    biking?: boolean;
    stepFrame?: number;
  };
  npcs?: MapNpc[];
  npcOverrides?: Record<string, OverworldNpcOverride>;
  flags?: Record<string, boolean>;
  emotes?: OverworldEmote[];
  weather?: WeatherType;
  timeMs?: number;
  transition?: OverworldTransition | null;
  clampCamera?: boolean;
  connectedMaps?: Partial<Record<Direction, MapData>>;
}

interface CharacterAppearance {
  skin: string;
  hair: string;
  hat?: string;
  hatAccent?: string;
  shirt: string;
  shirtAccent?: string;
  pants: string;
  shoes: string;
  hatStyle?: 'none' | 'beanie' | 'bandana' | 'cap' | 'straw' | 'nurse' | 'hood' | 'sailor' | 'bun';
  glasses?: boolean;
  beard?: string;
  short?: boolean;
}

const CHARACTER_APPEARANCES: Record<string, CharacterAppearance> = {
  boy: {
    skin: '#f4c494',
    hair: '#e8ecf0',
    hat: '#209060',
    hatAccent: '#f8f8f8',
    shirt: '#d03838',
    shirtAccent: '#283038',
    pants: '#284888',
    shoes: '#d83838',
    hatStyle: 'beanie',
  },
  brendan: {
    skin: '#f4c494',
    hair: '#e8ecf0',
    hat: '#209060',
    hatAccent: '#f8f8f8',
    shirt: '#d03838',
    shirtAccent: '#283038',
    pants: '#284888',
    shoes: '#d83838',
    hatStyle: 'beanie',
  },
  girl: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    shirt: '#e04040',
    shirtAccent: '#f8c848',
    pants: '#283868',
    shoes: '#f0b830',
    hatStyle: 'bandana',
  },
  may: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    shirt: '#e04040',
    shirtAccent: '#f8c848',
    pants: '#283868',
    shoes: '#f0b830',
    hatStyle: 'bandana',
  },
  rival: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    shirt: '#e04040',
    shirtAccent: '#f8c848',
    pants: '#283868',
    shoes: '#f0b830',
    hatStyle: 'bandana',
  },
  rival_girl: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    shirt: '#e04040',
    shirtAccent: '#f8c848',
    pants: '#283868',
    shoes: '#f0b830',
    hatStyle: 'bandana',
  },
  rival_boy: {
    skin: '#f4c494',
    hair: '#e8ecf0',
    hat: '#209060',
    hatAccent: '#f8f8f8',
    shirt: '#d03838',
    shirtAccent: '#283038',
    pants: '#284888',
    shoes: '#d83838',
    hatStyle: 'beanie',
  },
  birch: {
    skin: '#ecc090',
    hair: '#6c482c',
    shirt: '#f4f4f0',
    shirtAccent: '#388878',
    pants: '#b89868',
    shoes: '#684428',
    hatStyle: 'none',
    beard: '#5c3c24',
  },
  nurse: {
    skin: '#f8d0b0',
    hair: '#f07898',
    hat: '#ffffff',
    hatAccent: '#e85078',
    shirt: '#f8a8c0',
    shirtAccent: '#ffffff',
    pants: '#f8d8e4',
    shoes: '#f07090',
    hatStyle: 'nurse',
  },
  mart: {
    skin: '#f4c498',
    hair: '#3c3028',
    hat: '#2868c8',
    hatAccent: '#ffffff',
    shirt: '#3078d8',
    shirtAccent: '#f8f8f8',
    pants: '#283858',
    shoes: '#283038',
    hatStyle: 'cap',
  },
  clerk: {
    skin: '#f4c498',
    hair: '#3c3028',
    hat: '#2868c8',
    hatAccent: '#ffffff',
    shirt: '#3078d8',
    shirtAccent: '#f8f8f8',
    pants: '#283858',
    shoes: '#283038',
    hatStyle: 'cap',
  },
  aqua_grunt: {
    skin: '#ecc094',
    hair: '#283848',
    hat: '#2454a8',
    hatAccent: '#e8f4ff',
    shirt: '#2c60b8',
    shirtAccent: '#f4f8ff',
    pants: '#1c2848',
    shoes: '#283040',
    hatStyle: 'bandana',
  },
  aqua_admin: {
    skin: '#e8b88c',
    hair: '#203868',
    hat: '#184090',
    hatAccent: '#80d8ff',
    shirt: '#1e4898',
    shirtAccent: '#d8f0ff',
    pants: '#182440',
    shoes: '#202838',
    hatStyle: 'bandana',
  },
  archie: {
    skin: '#d8986c',
    hair: '#1c2430',
    hat: '#184898',
    hatAccent: '#f8f8ff',
    shirt: '#1c3c80',
    shirtAccent: '#e0ecff',
    pants: '#182038',
    shoes: '#1c202c',
    hatStyle: 'bandana',
    beard: '#1c2430',
  },
  maxie: {
    skin: '#ecc094',
    hair: '#782020',
    shirt: '#b82028',
    shirtAccent: '#282020',
    pants: '#282024',
    shoes: '#201818',
    glasses: true,
  },
  scott: {
    skin: '#ecc090',
    hair: '#483424',
    shirt: '#e87830',
    shirtAccent: '#f8d048',
    pants: '#304868',
    shoes: '#302418',
    glasses: true,
  },
  anabel: {
    skin: '#f8d0b0',
    hair: '#7850a8',
    shirt: '#504888',
    shirtAccent: '#f0e8ff',
    pants: '#302c58',
    shoes: '#282440',
  },
  groudon: {
    skin: '#d83830',
    hair: '#a82020',
    shirt: '#d83830',
    shirtAccent: '#f0e8d0',
    pants: '#802020',
    shoes: '#282828',
  },
  kyogre: {
    skin: '#2868c8',
    hair: '#1c4890',
    shirt: '#2868c8',
    shirtAccent: '#e84048',
    pants: '#1c4890',
    shoes: '#183068',
  },
  regi: {
    skin: '#a88868',
    hair: '#806848',
    shirt: '#a88868',
    shirtAccent: '#e87830',
    pants: '#705840',
    shoes: '#504030',
  },
  latias_latios: {
    skin: '#e84848',
    hair: '#f4f4f8',
    shirt: '#4888d8',
    shirtAccent: '#f4f4f8',
    pants: '#3068b8',
    shoes: '#284898',
  },
  deoxys: {
    skin: '#e86840',
    hair: '#489098',
    shirt: '#e86840',
    shirtAccent: '#8050b8',
    pants: '#387880',
    shoes: '#285860',
  },
  magma_grunt: {
    skin: '#ecc094',
    hair: '#382020',
    hat: '#b82828',
    hatAccent: '#282020',
    shirt: '#c83030',
    shirtAccent: '#282020',
    pants: '#282028',
    shoes: '#302424',
    hatStyle: 'hood',
  },
  magma_admin: {
    skin: '#ecc094',
    hair: '#482020',
    hat: '#981c20',
    hatAccent: '#f8d048',
    shirt: '#a82024',
    shirtAccent: '#1c181c',
    pants: '#241c24',
    shoes: '#281c1c',
    hatStyle: 'hood',
  },
  youngster: {
    skin: '#f4c498',
    hair: '#483424',
    hat: '#e05830',
    hatAccent: '#f8d848',
    shirt: '#f0c838',
    shirtAccent: '#e87828',
    pants: '#3068b8',
    shoes: '#d84040',
    hatStyle: 'cap',
    short: true,
  },
  bug_catcher: {
    skin: '#f4c498',
    hair: '#5c4028',
    hat: '#e0b858',
    hatAccent: '#388838',
    shirt: '#48a048',
    shirtAccent: '#c8a050',
    pants: '#705838',
    shoes: '#584028',
    hatStyle: 'straw',
    short: true,
  },
  lass: {
    skin: '#f8ccaa',
    hair: '#884c28',
    shirt: '#f0f0f8',
    shirtAccent: '#d85078',
    pants: '#3068b8',
    shoes: '#c83858',
    hatStyle: 'bun',
  },
  hiker: {
    skin: '#e0a878',
    hair: '#4c3420',
    hat: '#785028',
    hatAccent: '#d88838',
    shirt: '#587840',
    shirtAccent: '#986c38',
    pants: '#484030',
    shoes: '#503018',
    hatStyle: 'beanie',
    beard: '#3c2818',
  },
  roxanne: {
    skin: '#f8cca8',
    hair: '#5c3424',
    hat: '#d83848',
    hatAccent: '#f8f8f8',
    shirt: '#2c4478',
    shirtAccent: '#e04040',
    pants: '#243050',
    shoes: '#5c3428',
    hatStyle: 'bun',
  },
  flannery: {
    skin: '#f8cca8',
    hair: '#e04828',
    hat: '#e85830',
    hatAccent: '#f8d048',
    shirt: '#302830',
    shirtAccent: '#e84830',
    pants: '#304880',
    shoes: '#d83838',
    hatStyle: 'bun',
  },
  norman: {
    skin: '#f0c094',
    hair: '#543824',
    shirt: '#2c4870',
    shirtAccent: '#f0ece4',
    pants: '#242c3c',
    shoes: '#1c2028',
    hatStyle: 'none',
  },
  swimmer: {
    skin: '#e8b488',
    hair: '#382c24',
    hat: '#2888e0',
    hatAccent: '#a8e8ff',
    shirt: '#3090e8',
    shirtAccent: '#f8d840',
    pants: '#2468b8',
    shoes: '#e8b488',
    hatStyle: 'bandana',
  },
  brawly: {
    skin: '#d8986c',
    hair: '#2868c8',
    shirt: '#203048',
    shirtAccent: '#f08030',
    pants: '#203048',
    shoes: '#f08030',
    hatStyle: 'none',
  },
  wattson: {
    skin: '#f4c498',
    hair: '#dce4ec',
    shirt: '#f0b828',
    shirtAccent: '#305080',
    pants: '#584838',
    shoes: '#403428',
    hatStyle: 'none',
    beard: '#dce4ec',
  },
  wally: {
    skin: '#f8d4b8',
    hair: '#70c888',
    shirt: '#f4f8f4',
    shirtAccent: '#389858',
    pants: '#2c6848',
    shoes: '#388858',
    hatStyle: 'none',
  },
  steven: {
    skin: '#f4d0b8',
    hair: '#98b4d8',
    shirt: '#283458',
    shirtAccent: '#c83848',
    pants: '#202840',
    shoes: '#1c202c',
    hatStyle: 'none',
  },
  mom: {
    skin: '#f8ccaa',
    hair: '#985030',
    shirt: '#d078b0',
    shirtAccent: '#f8f0e8',
    pants: '#685078',
    shoes: '#884868',
    hatStyle: 'bun',
  },
  briney: {
    skin: '#f0be90',
    hair: '#eef2f6',
    hat: '#f4f8fc',
    hatAccent: '#2868b8',
    shirt: '#2c5898',
    shirtAccent: '#f0c840',
    pants: '#243858',
    shoes: '#382c24',
    hatStyle: 'sailor',
    beard: '#eef2f6',
  },
  aide: {
    skin: '#f4c498',
    hair: '#483424',
    shirt: '#f0f4f8',
    shirtAccent: '#4888b8',
    pants: '#384458',
    shoes: '#30343c',
    glasses: true,
  },
  twin: {
    skin: '#f8ccaa',
    hair: '#f0c850',
    shirt: '#f86890',
    shirtAccent: '#f8e050',
    pants: '#f08840',
    shoes: '#e04868',
    hatStyle: 'bun',
    short: true,
  },
  gentleman: {
    skin: '#f0be94',
    hair: '#c8d0dc',
    shirt: '#2c3444',
    shirtAccent: '#e0d8c0',
    pants: '#242834',
    shoes: '#1c1c24',
    beard: '#c8d0dc',
  },
  fisherman: {
    skin: '#ecc090',
    hair: '#483828',
    hat: '#e8a828',
    hatAccent: '#385888',
    shirt: '#3068a8',
    shirtAccent: '#e0a830',
    pants: '#385060',
    shoes: '#304048',
    hatStyle: 'straw',
  },
  sailor: {
    skin: '#ecc090',
    hair: '#382c24',
    hat: '#f4f8fc',
    hatAccent: '#285090',
    shirt: '#f4f8fc',
    shirtAccent: '#2858a8',
    pants: '#203c78',
    shoes: '#20242c',
    hatStyle: 'sailor',
  },
  rich_boy: {
    skin: '#f8ccaa',
    hair: '#c89840',
    shirt: '#2858a8',
    shirtAccent: '#f4cc48',
    pants: '#e8e0c8',
    shoes: '#583c24',
    short: true,
  },
  lady: {
    skin: '#f8d0b0',
    hair: '#d09c48',
    shirt: '#f4a0c8',
    shirtAccent: '#fff0f8',
    pants: '#b84070',
    shoes: '#c04878',
    hatStyle: 'bun',
  },
  picnicker: {
    skin: '#f8c89c',
    hair: '#884c28',
    hat: '#389848',
    hatAccent: '#f8f8f8',
    shirt: '#58b858',
    shirtAccent: '#f8d848',
    pants: '#3060a0',
    shoes: '#c84838',
    hatStyle: 'cap',
  },
  camper: {
    skin: '#f4c498',
    hair: '#483424',
    hat: '#288040',
    hatAccent: '#f8d848',
    shirt: '#389850',
    shirtAccent: '#e0b048',
    pants: '#705838',
    shoes: '#503820',
    hatStyle: 'cap',
  },
  triathlete: {
    skin: '#ecc090',
    hair: '#382820',
    hat: '#2888d8',
    hatAccent: '#f8f8f8',
    shirt: '#3098e8',
    shirtAccent: '#f8e040',
    pants: '#202838',
    shoes: '#e84848',
    hatStyle: 'cap',
  },
  guitarist: {
    skin: '#f4c498',
    hair: '#f0c030',
    shirt: '#9038c8',
    shirtAccent: '#f8d840',
    pants: '#242838',
    shoes: '#483058',
    glasses: true,
  },
  black_belt: {
    skin: '#ecc090',
    hair: '#242020',
    hat: '#f4f4f4',
    hatAccent: '#d83838',
    shirt: '#f4f0e8',
    shirtAccent: '#202028',
    pants: '#e8e4dc',
    shoes: '#242020',
    hatStyle: 'bandana',
  },
  battle_girl: {
    skin: '#f4c498',
    hair: '#b84028',
    hat: '#f8f8f8',
    hatAccent: '#d83838',
    shirt: '#d84040',
    shirtAccent: '#f8e050',
    pants: '#283048',
    shoes: '#f0f0f0',
    hatStyle: 'bandana',
  },
  aroma_lady: {
    skin: '#f8d0b0',
    hair: '#689848',
    shirt: '#f4b0c8',
    shirtAccent: '#68b858',
    pants: '#88c868',
    shoes: '#688848',
    hatStyle: 'straw',
    hat: '#f0d878',
    hatAccent: '#f06088',
  },
  poke_fan: {
    skin: '#f4c498',
    hair: '#684830',
    shirt: '#e888a8',
    shirtAccent: '#f8d848',
    pants: '#486098',
    shoes: '#583828',
  },
  school_kid: {
    skin: '#f4c498',
    hair: '#382c24',
    shirt: '#386098',
    shirtAccent: '#f8f8f8',
    pants: '#2c3c58',
    shoes: '#403028',
    short: true,
  },
  tuber: {
    skin: '#f4c498',
    hair: '#583824',
    shirt: '#f8c838',
    shirtAccent: '#f86830',
    pants: '#3890d8',
    shoes: '#f4c498',
    short: true,
  },
  beauty: {
    skin: '#f8d0b0',
    hair: '#c87838',
    shirt: '#d84898',
    shirtAccent: '#f8d0e0',
    pants: '#402850',
    shoes: '#a02860',
  },
  collector: {
    skin: '#f0be94',
    hair: '#504068',
    shirt: '#586898',
    shirtAccent: '#f0c048',
    pants: '#383c4c',
    shoes: '#282834',
    glasses: true,
  },
  winona: {
    skin: '#f8d0b0',
    hair: '#b0b8d0',
    hat: '#f4f4f8',
    hatAccent: '#5898e0',
    shirt: '#f0f0f8',
    shirtAccent: '#7860b8',
    pants: '#405088',
    shoes: '#5898e0',
    hatStyle: 'cap',
  },
  tate_liza: {
    skin: '#f8d0b0',
    hair: '#304078',
    shirt: '#e86888',
    shirtAccent: '#f8d050',
    pants: '#384888',
    shoes: '#483060',
    short: true,
  },
  juan: {
    skin: '#ecc090',
    hair: '#507090',
    shirt: '#f4f8fc',
    shirtAccent: '#2878c8',
    pants: '#284880',
    shoes: '#203058',
  },
  sidney: {
    skin: '#ecc090',
    hair: '#c85038',
    shirt: '#282c38',
    shirtAccent: '#d83848',
    pants: '#202430',
    shoes: '#181820',
  },
  phoebe: {
    skin: '#e0a878',
    hair: '#2c2430',
    hat: '#f06888',
    hatAccent: '#f8d048',
    shirt: '#c84068',
    shirtAccent: '#f8d048',
    pants: '#903050',
    shoes: '#502030',
  },
  glacia: {
    skin: '#f8d8c0',
    hair: '#f0d870',
    shirt: '#4878c8',
    shirtAccent: '#c0e8f8',
    pants: '#305898',
    shoes: '#284070',
  },
  drake: {
    skin: '#ecc090',
    hair: '#e8e8e8',
    hat: '#f4f4f8',
    hatAccent: '#c83838',
    shirt: '#b83030',
    shirtAccent: '#f4d040',
    pants: '#283048',
    shoes: '#202028',
    hatStyle: 'cap',
  },
  wallace: {
    skin: '#f8d0b0',
    hair: '#48b8a8',
    hat: '#f4f8fc',
    hatAccent: '#3890d8',
    shirt: '#f4f8fc',
    shirtAccent: '#38a8c8',
    pants: '#2c5888',
    shoes: '#2878b8',
    hatStyle: 'cap',
  },
  bird_keeper: {
    skin: '#ecc090',
    hair: '#583820',
    hat: '#3870b8',
    hatAccent: '#f0f0f0',
    shirt: '#4888d0',
    shirtAccent: '#f0c848',
    pants: '#385888',
    shoes: '#483020',
    hatStyle: 'cap',
  },
  hex_maniac: {
    skin: '#f4d8e0',
    hair: '#583088',
    shirt: '#482868',
    shirtAccent: '#b070e0',
    pants: '#301848',
    shoes: '#201030',
  },
  cooltrainer: {
    skin: '#f4c498',
    hair: '#b83830',
    shirt: '#d03840',
    shirtAccent: '#f4f4f8',
    pants: '#243048',
    shoes: '#c83030',
  },
  castform: {
    skin: '#d8e0e8',
    hair: '#c0ccd8',
    shirt: '#e8eef4',
    shirtAccent: '#80b0e0',
    pants: '#98a8b8',
    shoes: '#788898',
    short: true,
  },
  kecleon: {
    skin: '#58b848',
    hair: '#388830',
    shirt: '#68c858',
    shirtAccent: '#e04848',
    pants: '#489838',
    shoes: '#387830',
  },
  dragon_tamer: {
    skin: '#f0c094',
    hair: '#283868',
    hat: '#483898',
    hatAccent: '#f8d048',
    shirt: '#5840a8',
    shirtAccent: '#e85040',
    pants: '#282848',
    shoes: '#302040',
    hatStyle: 'hood',
  },
};

function resolveAppearance(spriteKey: string): CharacterAppearance {
  const key = spriteKey.trim().toLowerCase();
  if (CHARACTER_APPEARANCES[key]) {
    return CHARACTER_APPEARANCES[key];
  }
  if (key.includes('aqua')) return CHARACTER_APPEARANCES.aqua_grunt;
  if (key.includes('magma')) return CHARACTER_APPEARANCES.magma_grunt;
  if (key.includes('nurse')) return CHARACTER_APPEARANCES.nurse;
  if (key.includes('mart') || key.includes('shop')) return CHARACTER_APPEARANCES.mart;
  if (key.includes('rival')) return CHARACTER_APPEARANCES.rival;
  if (key.includes('girl') || key.includes('may')) return CHARACTER_APPEARANCES.girl;
  if (key.includes('boy') || key.includes('brendan')) return CHARACTER_APPEARANCES.boy;

  // Deterministic colorful townsperson fallback for any custom key
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  const shirts = ['#4088c8', '#d05050', '#48a058', '#d89830', '#8858b8'];
  const hairs = ['#483020', '#784828', '#282830', '#b88038', '#904030'];
  return {
    skin: '#f4c498',
    hair: hairs[Math.abs(hash) % hairs.length],
    shirt: shirts[Math.abs(hash >> 3) % shirts.length],
    shirtAccent: '#f0ece4',
    pants: '#304058',
    shoes: '#3c2c20',
  };
}

function buildCharacterSprite(
  spriteKey: string,
  facing: Direction,
  stepFrame: number,
  running: boolean,
): CompiledSprite {
  const app = resolveAppearance(spriteKey);
  const grid = new PixelGrid(16, 22);
  const stride = stepFrame % 4;
  const leftLead = stride === 1;
  const rightLead = stride === 3;
  const bobY = (leftLead || rightLead) ? (running ? -1 : 0) : 0;
  const top = (app.short ? 2 : 0) + bobY;

  const outline = '#182028';
  const skinShadow = shadeColor(app.skin, 0.85);
  const hairShadow = shadeColor(app.hair, 0.78);
  const shirtShadow = shadeColor(app.shirt, 0.8);
  const pantsShadow = shadeColor(app.pants, 0.78);
  const hatColor = app.hat ?? app.hair;
  const hatAccent = app.hatAccent ?? '#f8f8f8';

  // --- Head (y: top+1 .. top+9) ---
  if (facing === 'down' || facing === 'up') {
    grid.fillRect(4, top + 1, 8, 8, app.hair);
    if (facing === 'down') {
      grid.fillRect(4, top + 4, 8, 5, app.skin);
      grid.fillRect(4, top + 4, 1, 2, app.hair);
      grid.fillRect(11, top + 4, 1, 2, app.hair);
      grid.fillRect(5, top + 8, 6, 1, skinShadow);
      // Crisp eyes
      grid.set(5, top + 6, '#182028');
      grid.set(6, top + 6, '#182028');
      grid.set(9, top + 6, '#182028');
      grid.set(10, top + 6, '#182028');
      if (app.glasses) {
        grid.fillRect(4, top + 5, 3, 2, '#98d8f8');
        grid.fillRect(9, top + 5, 3, 2, '#98d8f8');
        grid.set(7, top + 6, '#384858');
        grid.set(8, top + 6, '#384858');
      }
      if (app.beard) {
        grid.fillRect(5, top + 8, 6, 2, app.beard);
      }
    } else {
      // Back of head
      grid.fillRect(4, top + 2, 8, 7, app.hair);
      grid.fillRect(5, top + 7, 6, 2, hairShadow);
    }

    // Headwear styling
    if (app.hatStyle === 'beanie') {
      grid.fillRect(3, top + 1, 10, 3, hatColor);
      grid.fillRect(4, top + 0, 8, 2, hatColor);
      grid.fillRect(4, top + 3, 8, 1, hatAccent);
      if (facing === 'down') {
        grid.fillRect(5, top + 4, 2, 1, app.hair);
        grid.fillRect(9, top + 4, 2, 1, app.hair);
      }
    } else if (app.hatStyle === 'bandana') {
      grid.fillRect(3, top + 1, 10, 3, hatColor);
      grid.fillRect(5, top + 1, 6, 1, hatAccent);
      grid.set(3, top + 2, hatAccent);
      grid.set(12, top + 2, hatAccent);
    } else if (app.hatStyle === 'cap') {
      grid.fillRect(4, top + 0, 8, 3, hatColor);
      grid.fillRect(5, top + 2, 6, 1, hatAccent);
      if (facing === 'down') {
        grid.fillRect(4, top + 3, 8, 1, shadeColor(hatColor, 0.75));
      }
    } else if (app.hatStyle === 'straw') {
      grid.fillRect(2, top + 2, 12, 2, hatColor);
      grid.fillRect(4, top + 0, 8, 2, hatColor);
      grid.fillRect(4, top + 2, 8, 1, hatAccent);
    } else if (app.hatStyle === 'nurse') {
      grid.fillRect(5, top + 0, 6, 3, hatColor);
      grid.fillRect(7, top + 0, 2, 2, hatAccent);
    } else if (app.hatStyle === 'sailor') {
      grid.fillRect(4, top + 0, 8, 3, hatColor);
      grid.fillRect(4, top + 2, 8, 1, hatAccent);
    } else if (app.hatStyle === 'hood') {
      grid.fillRect(3, top + 0, 10, 4, hatColor);
      grid.set(3, top + 0, hatAccent);
      grid.set(12, top + 0, hatAccent);
    } else if (app.hatStyle === 'bun') {
      grid.fillRect(2, top + 2, 2, 3, app.hair);
      grid.fillRect(12, top + 2, 2, 3, app.hair);
      if (app.hat) {
        grid.set(3, top + 2, app.hat);
        grid.set(12, top + 2, app.hat);
      }
    }
  } else {
    // Side profile (left or right, authored facing right then flipped if left)
    const side = new PixelGrid(16, 22);
    side.fillRect(4, top + 1, 8, 8, app.hair);
    side.fillRect(6, top + 4, 6, 5, app.skin);
    side.fillRect(4, top + 4, 3, 4, app.hair);
    side.fillRect(10, top + 6, 1, 2, '#182028');
    if (app.glasses) {
      side.fillRect(9, top + 5, 3, 2, '#98d8f8');
    }
    if (app.beard) {
      side.fillRect(8, top + 8, 4, 2, app.beard);
    }
    if (app.hatStyle && app.hatStyle !== 'none' && app.hatStyle !== 'bun') {
      side.fillRect(4, top + 0, 8, 3, hatColor);
      side.fillRect(5, top + 2, 7, 1, hatAccent);
      if (app.hatStyle === 'cap' || app.hatStyle === 'straw') {
        side.fillRect(9, top + 3, 5, 1, shadeColor(hatColor, 0.78));
      }
    }
    const compiledHead = side.compile();
    for (const s of compiledHead.spans) {
      for (let k = 0; k < s.w; k++) {
        const px = facing === 'left' ? 15 - (s.x + k) : s.x + k;
        grid.set(px, s.y, s.color);
      }
    }
  }

  // --- Torso & Arms (y: top+10 .. top+15) ---
  const torsoTop = top + 10;
  if (facing === 'down' || facing === 'up') {
    grid.fillRect(5, torsoTop, 6, 5, app.shirt);
    grid.fillRect(5, torsoTop + 4, 6, 1, shirtShadow);
    if (app.shirtAccent) {
      if (facing === 'down') {
        grid.fillRect(7, torsoTop, 2, 4, app.shirtAccent);
      } else {
        grid.fillRect(6, torsoTop + 1, 4, 2, app.shirtAccent);
      }
    }
    // Arms swing with stride
    const leftArmY = torsoTop + (leftLead ? 1 : 0);
    const rightArmY = torsoTop + (rightLead ? 1 : 0);
    grid.fillRect(3, leftArmY, 2, 4, app.shirt);
    grid.fillRect(3, leftArmY + 3, 2, 2, app.skin);
    grid.fillRect(11, rightArmY, 2, 4, app.shirt);
    grid.fillRect(11, rightArmY + 3, 2, 2, app.skin);
  } else {
    grid.fillRect(5, torsoTop, 6, 5, app.shirt);
    if (app.shirtAccent) {
      grid.fillRect(facing === 'right' ? 9 : 5, torsoTop + 1, 2, 3, app.shirtAccent);
    }
    // Side arm swing
    const armShift = leftLead ? 2 : rightLead ? -2 : 0;
    grid.fillRect(7 + armShift, torsoTop + 1, 2, 3, shirtShadow);
    grid.fillRect(7 + armShift, torsoTop + 4, 2, 2, app.skin);
  }

  // --- Legs & Shoes (y: top+15 .. top+20) ---
  const legTop = top + 15;
  if (facing === 'down' || facing === 'up') {
    const leftY = legTop + (leftLead ? -1 : 0);
    const rightY = legTop + (rightLead ? -1 : 0);
    grid.fillRect(5, leftY, 3, 3, app.pants);
    grid.fillRect(8, rightY, 3, 3, pantsShadow);
    grid.fillRect(5, leftY + 3, 3, 2, app.shoes);
    grid.fillRect(8, rightY + 3, 3, 2, app.shoes);
  } else {
    const strideShift = leftLead ? 2 : rightLead ? -2 : 0;
    grid.fillRect(6 - strideShift, legTop, 3, 3, pantsShadow);
    grid.fillRect(6 - strideShift, legTop + 3, 3, 2, app.shoes);
    grid.fillRect(6 + strideShift, legTop, 3, 3, app.pants);
    grid.fillRect(6 + strideShift, legTop + 3, 3, 2, app.shoes);
  }

  grid.applyOutline(outline);
  return grid.compile();
}

function buildOverworldItemBallSprite(): CompiledSprite {
  const grid = new PixelGrid(12, 12);
  grid.fillCircle(6, 6, 4.3, '#e83838');
  grid.fillRect(2, 6, 8, 4, '#f8f8f8');
  grid.fillRect(3, 9, 6, 1, '#c8d4e0');
  grid.fillRect(2, 5, 8, 2, '#242830');
  grid.fillRect(5, 5, 2, 2, '#ffffff');
  grid.set(4, 3, '#ff9898');
  grid.applyOutline('#182028');
  return grid.compile();
}

const ITEM_BALL_SPRITE = buildOverworldItemBallSprite();

/** Draws a crisp floating GBA emote bubble (!, ?, ♥, ♪). */
export function drawOverworldEmote(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  emote: OverworldEmote['emote'],
  progress = 0.5,
): void {
  const bounce = progress < 0.35 ? Math.round(Math.sin((progress / 0.35) * Math.PI) * 3) : 0;
  const bx = Math.round(centerX - 6);
  const by = Math.round(topY - 14 - bounce);

  // Dark border & white interior bubble
  ctx.fillStyle = '#182430';
  ctx.fillRect(bx + 1, by, 10, 11);
  ctx.fillRect(bx, by + 1, 12, 9);
  ctx.fillRect(bx + 5, by + 11, 2, 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx + 1, by + 1, 10, 9);

  if (emote === 'exclamation') {
    ctx.fillStyle = '#e03038';
    ctx.fillRect(bx + 5, by + 2, 2, 4);
    ctx.fillRect(bx + 5, by + 7, 2, 2);
  } else if (emote === 'question') {
    ctx.fillStyle = '#2870d8';
    ctx.fillRect(bx + 4, by + 2, 4, 1);
    ctx.fillRect(bx + 7, by + 3, 1, 2);
    ctx.fillRect(bx + 5, by + 5, 2, 1);
    ctx.fillRect(bx + 5, by + 7, 2, 2);
  } else if (emote === 'heart') {
    ctx.fillStyle = '#f04878';
    ctx.fillRect(bx + 3, by + 3, 2, 2);
    ctx.fillRect(bx + 7, by + 3, 2, 2);
    ctx.fillRect(bx + 3, by + 4, 6, 2);
    ctx.fillRect(bx + 4, by + 6, 4, 1);
    ctx.fillRect(bx + 5, by + 7, 2, 1);
  } else {
    ctx.fillStyle = '#e89820';
    ctx.fillRect(bx + 5, by + 2, 4, 1);
    ctx.fillRect(bx + 5, by + 3, 1, 4);
    ctx.fillRect(bx + 8, by + 3, 1, 3);
    ctx.fillRect(bx + 3, by + 6, 3, 2);
    ctx.fillRect(bx + 6, by + 5, 3, 2);
  }
}

/** Draws an atmospheric overworld or battle weather overlay. */
export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  weather: WeatherType,
  timeMs: number,
  width = GBA_WIDTH,
  height = GBA_HEIGHT,
): void {
  if (weather === 'none') return;

  if (weather === 'rain') {
    ctx.fillStyle = hexWithAlpha('#2858a8', 0.14);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#b8e8ff';
    const step = Math.floor(timeMs / 25);
    for (let i = 0; i < 28; i++) {
      const rx = ((i * 37 + step * 3) % (width + 20)) - 10;
      const ry = ((i * 23 + step * 7) % (height + 16)) - 8;
      ctx.fillRect(rx, ry, 1, 3);
      ctx.fillRect(rx - 1, ry + 3, 1, 3);
    }
    return;
  }

  if (weather === 'sun') {
    const pulse = 0.1 + 0.05 * Math.sin(timeMs / 450);
    ctx.fillStyle = hexWithAlpha('#ffe480', pulse);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexWithAlpha('#fff8c0', 0.12);
    for (let i = 0; i < 4; i++) {
      const x0 = 20 + i * 52;
      ctx.fillRect(x0, 0, 14, height);
    }
    return;
  }

  if (weather === 'sandstorm') {
    ctx.fillStyle = hexWithAlpha('#c89c58', 0.22);
    ctx.fillRect(0, 0, width, height);
    const step = Math.floor(timeMs / 30);
    for (let i = 0; i < 32; i++) {
      const sx = (i * 29 + step * 6) % width;
      const sy = (i * 19 + step * 2) % height;
      ctx.fillStyle = i % 2 === 0 ? '#f0d898' : '#b88448';
      ctx.fillRect(sx, sy, 3, 1);
    }
    return;
  }

  if (weather === 'hail') {
    ctx.fillStyle = hexWithAlpha('#a8d8f8', 0.12);
    ctx.fillRect(0, 0, width, height);
    const step = Math.floor(timeMs / 35);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 24; i++) {
      const hx = (i * 31 + step * 2) % width;
      const hy = (i * 27 + step * 5) % height;
      ctx.fillRect(hx, hy, 2, 2);
    }
  }
}

/** Draws a screen transition (fade black/white, encounter flash + shutter, or wipe). */
export function drawScreenTransition(
  ctx: CanvasRenderingContext2D,
  transition: OverworldTransition,
  width = GBA_WIDTH,
  height = GBA_HEIGHT,
): void {
  const p = Math.max(0, Math.min(1, transition.progress));
  if (p <= 0) return;

  if (transition.kind === 'fade_black') {
    const stepped = Math.min(1, Math.ceil(p * 6) / 6);
    ctx.fillStyle = hexWithAlpha('#000000', stepped);
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (transition.kind === 'fade_white') {
    const stepped = Math.min(1, Math.ceil(p * 6) / 6);
    ctx.fillStyle = hexWithAlpha('#ffffff', stepped);
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (transition.kind === 'wipe') {
    const coverH = Math.round((height / 2) * p);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, coverH);
    ctx.fillRect(0, height - coverH, width, coverH);
    return;
  }

  // encounter_flash: rapid white flashes (0..0.42), then alternating horizontal shutter bars (0.42..1.0)
  if (p < 0.42) {
    const flashWave = Math.abs(Math.sin((p / 0.42) * Math.PI * 3));
    ctx.fillStyle = hexWithAlpha('#ffffff', Math.min(0.9, flashWave));
    ctx.fillRect(0, 0, width, height);
  } else {
    const barProgress = (p - 0.42) / 0.58;
    const barW = Math.round(width * barProgress);
    const barH = 16;
    ctx.fillStyle = '#080c10';
    for (let row = 0; row < Math.ceil(height / barH); row++) {
      const y = row * barH;
      if (row % 2 === 0) {
        ctx.fillRect(0, y, barW, barH);
      } else {
        ctx.fillRect(width - barW, y, barW, barH);
      }
    }
  }
}

interface BuildingCluster {
  bx: number;
  by: number;
  bw: number;
  bh: number;
  isRect: boolean;
  assetKey: string;
  kind: 'house_red' | 'house_blue' | 'pokecenter' | 'mart' | 'birch_lab' | 'gym' | 'cave_door';
  doors: { x: number; y: number }[];
}

const buildingClusterCache = new WeakMap<MapData, BuildingCluster[]>();

function getBuildingClusters(map: MapData): BuildingCluster[] {
  const cached = buildingClusterCache.get(map);
  if (cached) return cached;

  const visited = new Uint8Array(map.width * map.height);
  const clusters: BuildingCluster[] = [];
  const isBld = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
    const t = map.tiles[y]?.[x];
    return t === 'building' || t === 'door';
  };

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const idx = y * map.width + x;
      if (visited[idx] || !isBld(x, y)) continue;
      const queue: [number, number][] = [[x, y]];
      visited[idx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let tileCount = 0;
      const doors: { x: number; y: number }[] = [];

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        tileCount++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (map.tiles[cy]?.[cx] === 'door') {
          doors.push({ x: cx, y: cy });
        }
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
          const nIdx = ny * map.width + nx;
          if (!visited[nIdx] && isBld(nx, ny)) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const isRect = tileCount === bw * bh;
      let kind: BuildingCluster['kind'] =
        ((minX + minY) & 1) === 0 ? 'house_red' : 'house_blue';
      let assetKey = `tilesets/${kind}.png`;

      // Match building graphic to door warp target
      for (const d of doors) {
        const warp = map.warps.find((w) => w.x === d.x && w.y === d.y);
        if (warp) {
          const target = warp.targetMapId.toLowerCase();
          if (bw === 1 && bh === 1 && (target.includes('cave') || target.includes('tunnel') || target.includes('route'))) {
            kind = 'cave_door';
            assetKey = 'tilesets/cave_wall.png';
            break;
          }
          if (target.includes('pokecenter') || target.includes('center')) {
            kind = 'pokecenter';
            assetKey = 'tilesets/pokecenter.png';
            break;
          }
          if (target.includes('mart') || target.includes('cycles') || target.includes('shop')) {
            kind = 'mart';
            assetKey = 'tilesets/mart.png';
            break;
          }
          if (target.includes('gym')) {
            kind = 'gym';
            assetKey = 'tilesets/birch_lab.png';
            break;
          }
          if (target.includes('lab') || target.includes('devon') || target.includes('museum') || target.includes('school')) {
            kind = 'birch_lab';
            assetKey = 'tilesets/birch_lab.png';
            break;
          }
          if (target.includes('rival')) {
            kind = 'house_blue';
            assetKey = 'tilesets/house_blue.png';
            break;
          }
          if (target.includes('player_house')) {
            kind = 'house_red';
            assetKey = 'tilesets/house_red.png';
            break;
          }
        }
      }
      clusters.push({ bx: minX, by: minY, bw, bh, isRect, assetKey, kind, doors });
    }
  }

  buildingClusterCache.set(map, clusters);
  return clusters;
}

function shouldDrawMonolithicBuilding(cl: BuildingCluster): boolean {
  if (!cl.isRect || cl.kind === 'cave_door') return false;
  if (cl.bw < 4 || cl.bh < 3) return false;
  // PokéCenter & Mart use 1:1 9-slice composition so Poké Ball emblem, P.C/MART sign, and door align cleanly
  return cl.kind === 'pokecenter' || cl.kind === 'mart';
}

function drawMonolithicBuildingCluster(
  ctx: CanvasRenderingContext2D,
  bImg: HTMLImageElement,
  cl: BuildingCluster,
  bxPx: number,
  byPx: number,
  bwPx: number,
  bhPx: number,
): void {
  // 1:1 9-slice composition for 64x64 PokéCenter & Poké Mart so roofs never stretch,
  // P.C / MART signs are never mirrored or distorted, and sliding doors match warp tiles.
  const groundH = 18;
  const roofTargetH = Math.max(24, bhPx - groundH);
  const groundY = byPx + bhPx - groundH;

  // 1) Upper roof & Poké Ball emblem band (never horizontally stretched)
  const midSpan = Math.max(0, bwPx - 32);
  if (roofTargetH <= 32) {
    // Compact 3-tile-high building (bh=3, roofTargetH=30):
    // 8px skylight crown + 20px Poké Ball emblem (y=21..41) + 2px eaves (y=44..46)
    const capH = 8;
    const midH = Math.max(12, roofTargetH - capH - 2);
    const eavesH = Math.max(2, roofTargetH - capH - midH);
    ctx.drawImage(bImg, 0, 0, 16, capH, bxPx, byPx, 16, capH);
    ctx.drawImage(bImg, 48, 0, 16, capH, bxPx + bwPx - 16, byPx, 16, capH);
    ctx.drawImage(bImg, 0, 21, 16, midH, bxPx, byPx + capH, 16, midH);
    ctx.drawImage(bImg, 48, 21, 16, midH, bxPx + bwPx - 16, byPx + capH, 16, midH);
    ctx.drawImage(bImg, 0, 44, 16, eavesH, bxPx, byPx + capH + midH, 16, eavesH);
    ctx.drawImage(bImg, 48, 44, 16, eavesH, bxPx + bwPx - 16, byPx + capH + midH, 16, eavesH);
    for (let x = 16; x < bwPx - 16; x += 2) {
      const sw = Math.min(2, bwPx - 16 - x);
      ctx.drawImage(bImg, 14, 0, sw, capH, bxPx + x, byPx, sw, capH);
      ctx.drawImage(bImg, 14, 21, sw, midH, bxPx + x, byPx + capH, sw, midH);
      ctx.drawImage(bImg, 14, 44, sw, eavesH, bxPx + x, byPx + capH + midH, sw, eavesH);
    }
    if (midSpan >= 32) {
      const embX = bxPx + Math.round((bwPx - 32) / 2);
      ctx.drawImage(bImg, 16, 0, 32, capH, embX, byPx, 32, capH);
      ctx.drawImage(bImg, 16, 21, 32, midH, embX, byPx + capH, 32, midH);
      ctx.drawImage(bImg, 16, 44, 32, eavesH, embX, byPx + capH + midH, 32, eavesH);
    }
  } else {
    // 4+ tile-high building (bh=4 -> roofTargetH=46, bh=5 -> roofTargetH=62):
    // Keep Poké Ball emblem (y=18..46, 28px) at exact 1:1 at bottom of roof, extend skylight above if taller
    const emblemH = 28;
    const topH = Math.min(18, roofTargetH - emblemH);
    const extH = Math.max(0, roofTargetH - topH - emblemH);

    ctx.drawImage(bImg, 0, 0, 16, topH, bxPx, byPx, 16, topH);
    ctx.drawImage(bImg, 48, 0, 16, topH, bxPx + bwPx - 16, byPx, 16, topH);
    for (let x = 16; x < bwPx - 16; x += 2) {
      const sw = Math.min(2, bwPx - 16 - x);
      ctx.drawImage(bImg, 14, 0, sw, topH, bxPx + x, byPx, sw, topH);
    }
    if (extH > 0) {
      // Repeat vertical skylight rib pattern (y=12..16) cleanly without stretching
      for (let ey = 0; ey < extH; ey += 4) {
        const eh = Math.min(4, extH - ey);
        ctx.drawImage(bImg, 0, 12, 16, eh, bxPx, byPx + topH + ey, 16, eh);
        ctx.drawImage(bImg, 48, 12, 16, eh, bxPx + bwPx - 16, byPx + topH + ey, 16, eh);
        for (let x = 16; x < bwPx - 16; x += 4) {
          const sw = Math.min(4, bwPx - 16 - x);
          ctx.drawImage(bImg, 28, 12, sw, eh, bxPx + x, byPx + topH + ey, sw, eh);
        }
      }
    }
    const embY = byPx + topH + extH;
    ctx.drawImage(bImg, 0, 18, 16, emblemH, bxPx, embY, 16, emblemH);
    ctx.drawImage(bImg, 48, 18, 16, emblemH, bxPx + bwPx - 16, embY, 16, emblemH);
    for (let x = 16; x < bwPx - 16; x += 2) {
      const sw = Math.min(2, bwPx - 16 - x);
      ctx.drawImage(bImg, 14, 18, sw, emblemH, bxPx + x, embY, sw, emblemH);
    }
    if (midSpan >= 32) {
      const embX = bxPx + Math.round((bwPx - 32) / 2);
      ctx.drawImage(bImg, 16, 0, 32, topH, embX, byPx, 32, topH);
      ctx.drawImage(bImg, 16, 18, 32, emblemH, embX, embY, 32, emblemH);
    }
  }

  // 2) Ground floor walls, sliding glass door aligned to warp tile, and un-mirrored P.C / MART sign
  ctx.drawImage(bImg, 0, 46, 16, groundH, bxPx, groundY, 16, groundH);
  ctx.drawImage(bImg, 48, 46, 16, groundH, bxPx + bwPx - 16, groundY, 16, groundH);
  for (let x = 16; x < bwPx - 16; x += 4) {
    const sw = Math.min(4, bwPx - 16 - x);
    ctx.drawImage(bImg, 12, 46, sw, groundH, bxPx + x, groundY, sw, groundH);
  }

  const primaryDoorPx =
    cl.doors.length > 0 ? bxPx + (cl.doors[0].x - cl.bx) * TILE_SIZE : bxPx + 16;

  // Stamp P.C or MART sign cleanly adjacent to the door (never overlapping or mirrored)
  const signX =
    primaryDoorPx + 32 <= bxPx + bwPx - 8 ? primaryDoorPx + 16 : Math.max(bxPx + 8, primaryDoorPx - 16);
  ctx.drawImage(bImg, 32, 46, 16, groundH, signX, groundY, 16, groundH);

  // Stamp sliding door(s) exactly on each door tile
  if (cl.doors.length > 0) {
    for (const d of cl.doors) {
      const dxPx = bxPx + (d.x - cl.bx) * TILE_SIZE;
      ctx.drawImage(bImg, 16, 46, 16, groundH, dxPx, groundY, 16, groundH);
    }
  } else {
    ctx.drawImage(bImg, 16, 46, 16, groundH, primaryDoorPx, groundY, 16, groundH);
  }
}

function drawModularEmeraldBuilding(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  cl: BuildingCluster,
  camX: number,
  camY: number,
): boolean {
  if (cl.kind === 'cave_door') {
    const px = cl.bx * TILE_SIZE - camX;
    const py = cl.by * TILE_SIZE - camY;
    const caveImg = getEmeraldAsset('tilesets/cave_wall.png');
    if (caveImg) {
      ctx.drawImage(caveImg, px, py);
    }
    ctx.fillStyle = '#181410';
    ctx.fillRect(px + 3, py + 4, 10, 12);
    ctx.fillStyle = '#080604';
    ctx.fillRect(px + 4, py + 5, 8, 11);
    return true;
  }

  if (cl.kind === 'gym' && cl.isRect && cl.bw >= 4 && cl.bh >= 3) {
    const gymImg = getEmeraldAsset('tilesets/gym_facade.png');
    if (gymImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        gymImg,
        0,
        0,
        gymImg.width,
        gymImg.height,
        cl.bx * TILE_SIZE - camX,
        cl.by * TILE_SIZE - camY,
        cl.bw * TILE_SIZE,
        cl.bh * TILE_SIZE,
      );
      return true;
    }
  }

  if ((cl.kind === 'house_red' || cl.kind === 'house_blue') && cl.isRect && cl.bw >= 3 && cl.bh >= 3) {
    const regionalAsset =
      map.id === 'fortree_city'
        ? 'tilesets/treehouse.png'
        : map.id === 'lavaridge_town'
          ? 'tilesets/house_lavaridge.png'
          : map.id === 'mossdeep_city'
            ? 'tilesets/house_mossdeep.png'
            : null;
    const regImg = regionalAsset ? getEmeraldAsset(regionalAsset) : null;
    if (regImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        regImg,
        0,
        0,
        regImg.width,
        regImg.height,
        cl.bx * TILE_SIZE - camX,
        cl.by * TILE_SIZE - camY,
        cl.bw * TILE_SIZE,
        cl.bh * TILE_SIZE,
      );
      return true;
    }
  }

  const roofKey =
    cl.kind === 'house_blue' || cl.kind === 'mart'
      ? 'tilesets/roof_blue.png'
      : 'tilesets/roof_red.png';
  const wallKey = 'tilesets/wall_house.png';
  const doorKey =
    cl.kind === 'pokecenter' || cl.kind === 'mart' || cl.kind === 'birch_lab' || cl.kind === 'gym'
      ? 'tilesets/door_auto.png'
      : 'tilesets/door_wood.png';

  const roofImg = getEmeraldAsset(roofKey);
  const wallImg = getEmeraldAsset(wallKey);
  const winImg = getEmeraldAsset('tilesets/window_house.png');
  const doorImg = getEmeraldAsset(doorKey);
  const labImg = cl.kind === 'birch_lab' ? getEmeraldAsset('tilesets/birch_lab.png') : null;
  if (!roofImg || !wallImg || !doorImg) return false;

  const isBldTile = (tx: number, ty: number): boolean => {
    const t = map.tiles[ty]?.[tx];
    return t === 'building' || t === 'door';
  };

  // 1-tile-tall masonry/hedge border (e.g. 4x1 Rustboro retaining wall)
  if (cl.bh === 1) {
    for (let rx = 0; rx < cl.bw; rx++) {
      const tx = cl.bx + rx;
      const ty = cl.by;
      if (!isBldTile(tx, ty)) continue;
      const px = tx * TILE_SIZE - camX;
      const py = ty * TILE_SIZE - camY;
      ctx.drawImage(wallImg, px, py);
      ctx.fillStyle = '#384458';
      ctx.fillRect(px, py, 16, 2);
      ctx.fillStyle = '#8090a4';
      ctx.fillRect(px, py + 2, 16, 1);
    }
    return true;
  }

  const roofRows = cl.bh <= 3 ? Math.max(1, cl.bh - 1) : Math.floor(cl.bh / 2);
  const primaryDoorRx = cl.doors.length > 0 ? cl.doors[0].x - cl.bx : -99;

  for (let ry = 0; ry < cl.bh; ry++) {
    for (let rx = 0; rx < cl.bw; rx++) {
      const tx = cl.bx + rx;
      const ty = cl.by + ry;
      const t = map.tiles[ty]?.[tx];
      if (t !== 'building' && t !== 'door') continue;
      const px = tx * TILE_SIZE - camX;
      const py = ty * TILE_SIZE - camY;

      if (t === 'door') {
        ctx.drawImage(doorImg, px, py);
        // Stone doorstep threshold
        ctx.fillStyle = '#b8c4d0';
        ctx.fillRect(px + 2, py + 15, 12, 1);
        continue;
      }

      if (ry < roofRows) {
        if (cl.kind === 'birch_lab' && labImg) {
          // 1:1 olive-gold lab roof shingle tile from birch_lab.png
          const srcY = ry === 0 ? 0 : 16;
          ctx.drawImage(labImg, 64, srcY, 16, 16, px, py, 16, 16);
        } else if (cl.kind === 'gym') {
          // Crisp Hoenn Emerald Gym slate-teal roof
          ctx.fillStyle = '#246858';
          ctx.fillRect(px, py, 16, 16);
          ctx.fillStyle = '#348870';
          ctx.fillRect(px, py + 1, 16, 13);
          for (let sx = 0; sx < 16; sx += 4) {
            ctx.fillStyle = '#50b090';
            ctx.fillRect(px + sx + 1, py + 2, 2, 10);
            ctx.fillStyle = '#1c483c';
            ctx.fillRect(px + sx, py + 2, 1, 12);
          }
        } else {
          ctx.drawImage(roofImg, px, py);
        }

        // Crisp 3D roof ridge top, side border, and bottom eaves shadow
        if (ry === 0 || !isBldTile(tx, ty - 1)) {
          ctx.fillStyle = '#242c3c';
          ctx.fillRect(px, py, 16, 2);
          ctx.fillStyle =
            cl.kind === 'gym'
              ? '#78d4b0'
              : cl.kind === 'birch_lab'
                ? '#dce49c'
                : cl.kind === 'house_blue'
                  ? '#88b8f4'
                  : '#f88878';
          ctx.fillRect(px, py + 2, 16, 1);
        }
        if (!isBldTile(tx - 1, ty)) {
          ctx.fillStyle = '#242c3c';
          ctx.fillRect(px, py, 1, 16);
        }
        if (!isBldTile(tx + 1, ty)) {
          ctx.fillStyle = '#242c3c';
          ctx.fillRect(px + 15, py, 1, 16);
        }
        if (ry === roofRows - 1 || !isBldTile(tx, ty + 1)) {
          ctx.fillStyle = cl.kind === 'gym' ? '#e8b838' : '#242c3c';
          ctx.fillRect(px, py + 14, 16, 2);
          if (cl.kind === 'gym') {
            ctx.fillStyle = '#182428';
            ctx.fillRect(px, py + 15, 16, 1);
          }
        }
      } else {
        // Wall row
        if (cl.kind === 'gym') {
          // Clean Hoenn Gym light marble-stone facade
          ctx.fillStyle = '#dce4ec';
          ctx.fillRect(px, py, 16, 16);
          ctx.fillStyle = '#b4c2ce';
          ctx.fillRect(px, py + 13, 16, 2);
          ctx.fillStyle = '#485868';
          ctx.fillRect(px, py + 15, 16, 1);
          if (ry === roofRows) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
            ctx.fillRect(px, py, 16, 2);
          }
          // Gym emblem above or beside door; neat windows on side columns
          if (rx === primaryDoorRx && ry === cl.bh - 2) {
            ctx.fillStyle = '#246858';
            ctx.fillRect(px + 2, py + 4, 12, 8);
            ctx.fillStyle = '#f4cc48';
            ctx.fillRect(px + 3, py + 5, 10, 6);
            ctx.fillStyle = '#38a888';
            ctx.fillRect(px + 6, py + 6, 4, 4);
          } else if (ry === cl.bh - 1 && winImg && rx !== primaryDoorRx && Math.abs(rx - primaryDoorRx) % 2 === 1) {
            ctx.drawImage(winImg, 2, 0, 12, 10, px + 2, py + 2, 12, 10);
          }
        } else if (cl.kind === 'birch_lab' && labImg) {
          // Use clean cream/stucco wall from birch_lab.png (x=88..104, y=48..64)
          ctx.drawImage(labImg, 88, 48, 16, 16, px, py, 16, 16);
          if (ry === roofRows) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.fillRect(px, py, 16, 2);
          }
          if (winImg && rx !== primaryDoorRx && (ry === cl.bh - 1 || ry === roofRows) && Math.abs(rx - primaryDoorRx) % 2 === 1) {
            ctx.drawImage(labImg, 16, 52, 16, 16, px, py, 16, 16);
          }
        } else {
          ctx.drawImage(wallImg, px, py);
          if (ry === roofRows) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.fillRect(px, py, 16, 2);
          }
          const isGroundRow = ry === cl.bh - 1;
          const isUpperWinRow = !isGroundRow && cl.bh - roofRows >= 2 && ry === roofRows;
          const placeWin =
            winImg &&
            ((isGroundRow && rx !== primaryDoorRx && Math.abs(rx - primaryDoorRx) % 2 === 1) ||
              (isUpperWinRow && (rx === 1 || (cl.bw >= 4 && rx === cl.bw - 2))));
          if (placeWin) {
            ctx.drawImage(winImg, px, py);
          }
        }
        // Subtle vertical edge pilasters on left/right walls
        if (!isBldTile(tx - 1, ty)) {
          ctx.fillStyle = '#384458';
          ctx.fillRect(px, py, 1, 16);
        }
        if (!isBldTile(tx + 1, ty)) {
          ctx.fillStyle = '#384458';
          ctx.fillRect(px + 15, py, 1, 16);
        }
      }
    }
  }

  // Stamp authentic birch_lab rooftop exhaust vent at top-left of lab roofs when wide enough
  if (cl.kind === 'birch_lab' && labImg && cl.bw >= 5 && roofRows >= 2) {
    const ventX = (cl.bx + 1) * TILE_SIZE - camX;
    const ventY = cl.by * TILE_SIZE - camY;
    ctx.drawImage(labImg, 16, 0, 30, 30, ventX, ventY + 1, 30, 30);
  }

  return true;
}

function resolveOverworldSpriteAsset(
  key: string,
  opts: { running?: boolean; biking?: boolean; surfing?: boolean },
): string | null {
  const k = key.trim().toLowerCase();
  if (k === 'boy' || k === 'brendan') {
    if (opts.surfing) return 'overworld/brendan_surf.png';
    if (opts.biking) return 'overworld/brendan_bike.png';
    if (opts.running) return 'overworld/brendan_run.png';
    return 'overworld/brendan_walk.png';
  }
  if (k === 'girl' || k === 'may') {
    if (opts.surfing) return 'overworld/may_surf.png';
    if (opts.biking) return 'overworld/may_bike.png';
    if (opts.running) return 'overworld/may_run.png';
    return 'overworld/may_walk.png';
  }
  const map: Record<string, string> = {
    birch: 'overworld/birch.png',
    mom: 'overworld/mom.png',
    nurse: 'overworld/nurse.png',
    mart: 'overworld/mart.png',
    aide: 'overworld/aide.png',
    scientist: 'overworld/scientist.png',
    rival: 'overworld/rival.png',
    rival_girl: 'overworld/rival_girl.png',
    rival_boy: 'overworld/rival_boy.png',
    wally: 'overworld/wally.png',
    steven: 'overworld/steven.png',
    briney: 'overworld/briney.png',
    roxanne: 'overworld/roxanne.png',
    brawly: 'overworld/brawly.png',
    wattson: 'overworld/wattson.png',
    flannery: 'overworld/flannery.png',
    norman: 'overworld/norman.png',
    winona: 'overworld/winona.png',
    tate_liza: 'overworld/tate_liza.png',
    juan: 'overworld/juan.png',
    sidney: 'overworld/sidney.png',
    phoebe: 'overworld/phoebe.png',
    glacia: 'overworld/glacia.png',
    drake: 'overworld/drake.png',
    wallace: 'overworld/wallace.png',
    aqua_grunt: 'overworld/aqua_grunt.png',
    aqua_admin: 'overworld/aqua_admin.png',
    archie: 'overworld/archie.png',
    magma_grunt: 'overworld/magma_grunt.png',
    magma_admin: 'overworld/magma_admin.png',
    maxie: 'overworld/maxie.png',
    scott: 'overworld/scott.png',
    anabel: 'overworld/anabel.png',
    groudon: 'overworld/groudon.png',
    kyogre: 'overworld/kyogre.png',
    regi: 'overworld/regi.png',
    latias_latios: 'overworld/latias_latios.png',
    deoxys: 'overworld/deoxys.png',
    youngster: 'overworld/youngster.png',
    bug_catcher: 'overworld/bug_catcher.png',
    lass: 'overworld/lass.png',
    hiker: 'overworld/hiker.png',
    fisherman: 'overworld/fisherman.png',
    gentleman: 'overworld/gentleman.png',
    sailor: 'overworld/sailor.png',
    twin: 'overworld/twin.png',
    swimmer: 'overworld/swimmer.png',
    swimmer_f: 'overworld/swimmer_f.png',
    tuber: 'overworld/tuber.png',
    cooltrainer: 'overworld/cooltrainer.png',
    camper: 'overworld/camper.png',
    picnicker: 'overworld/picnicker.png',
    ninja_boy: 'overworld/ninja_boy.png',
    psychic: 'overworld/psychic.png',
    hex_maniac: 'overworld/hex_maniac.png',
    black_belt: 'overworld/black_belt.png',
    beauty: 'overworld/beauty.png',
    aroma_lady: 'overworld/aroma_lady.png',
    bird_keeper: 'overworld/bird_keeper.png',
    collector: 'overworld/collector.png',
    lady: 'overworld/lady.png',
    hot_springs_old_woman: 'overworld/hot_springs_old_woman.png',
    kecleon: 'overworld/kecleon.png',
    rayquaza: 'overworld/rayquaza.png',
  };
  if (map[k]) return map[k];
  if (k.includes('flannery')) return 'overworld/flannery.png';
  if (k.includes('norman')) return 'overworld/norman.png';
  if (k.includes('winona')) return 'overworld/winona.png';
  if (k.includes('tate') || k.includes('liza')) return 'overworld/tate_liza.png';
  if (k.includes('juan')) return 'overworld/juan.png';
  if (k.includes('wallace')) return 'overworld/wallace.png';
  if (k.includes('sidney')) return 'overworld/sidney.png';
  if (k.includes('phoebe')) return 'overworld/phoebe.png';
  if (k.includes('glacia')) return 'overworld/glacia.png';
  if (k.includes('drake')) return 'overworld/drake.png';
  if (k.includes('maxie')) return 'overworld/maxie.png';
  if (k.includes('archie')) return 'overworld/archie.png';
  if (k.includes('aqua_admin') || k.includes('matt') || k.includes('shelly')) return 'overworld/aqua_admin.png';
  if (k.includes('scott')) return 'overworld/scott.png';
  if (k.includes('anabel')) return 'overworld/anabel.png';
  if (k.includes('magma_admin') || k.includes('tabitha')) return 'overworld/magma_admin.png';
  if (k.includes('magma')) return 'overworld/magma_grunt.png';
  if (k.includes('aqua')) return 'overworld/aqua_grunt.png';
  if (k.includes('swimmer')) return 'overworld/swimmer.png';
  if (k.includes('tuber')) return 'overworld/tuber.png';
  if (k.includes('cooltrainer')) return 'overworld/cooltrainer.png';
  if (k === 'dragon_tamer') return null;
  if (CHARACTER_APPEARANCES[k]) return null;
  return 'overworld/youngster.png';
}

function drawEmeraldActorSprite(
  ctx: CanvasRenderingContext2D,
  spriteKey: string,
  tileScreenX: number,
  tileScreenY: number,
  facing: Direction,
  stepFrame: number,
  opts: { running?: boolean; biking?: boolean; surfing?: boolean },
): boolean {
  if (!canDrawEmeraldImage(ctx)) return false;
  const assetPath = resolveOverworldSpriteAsset(spriteKey, opts);
  if (!assetPath) return false;
  const img = getEmeraldAsset(assetPath);
  if (!img) return false;

  ctx.imageSmoothingEnabled = false;

  // Rayquaza 64x64 overworld sprite
  if (spriteKey === 'rayquaza' && img.height >= 64) {
    ctx.drawImage(img, 0, 0, 64, 64, tileScreenX - 24, tileScreenY - 40, 64, 64);
    return true;
  }

  // Groudon / Kyogre 32x32 overworld sprite
  if ((spriteKey === 'groudon' || spriteKey === 'kyogre') && img.height >= 32 && img.width >= 32) {
    const sq = Math.min(32, img.height);
    const frameX = facing === 'up' ? sq : facing === 'left' || facing === 'right' ? Math.min(sq * 2, img.width - sq) : 0;
    ctx.drawImage(img, frameX, 0, sq, sq, tileScreenX - 8, tileScreenY - 12, sq, sq);
    return true;
  }

  const isWide32 = img.width === 288 || img.width === 192;
  const frameW = isWide32 ? 32 : 16;
  const frameH = img.height; // 32
  const numFrames = Math.floor(img.width / frameW);

  let frameIdx = 0;
  const flipX = facing === 'right';
  const stepPhase = stepFrame % 4;
  const walking = stepPhase === 1 || stepPhase === 3;
  const altStep = stepPhase === 3;

  if (numFrames >= 9) {
    if (facing === 'down') {
      frameIdx = walking ? (altStep ? 4 : 3) : 0;
    } else if (facing === 'up') {
      frameIdx = walking ? (altStep ? 6 : 5) : 1;
    } else {
      frameIdx = walking ? (altStep ? 8 : 7) : 2;
    }
  } else if (numFrames === 6) {
    if (facing === 'down') frameIdx = walking ? 3 : 0;
    else if (facing === 'up') frameIdx = walking ? 4 : 1;
    else frameIdx = walking ? 5 : 2;
  } else {
    frameIdx = facing === 'down' ? 0 : facing === 'up' ? 1 : Math.min(2, numFrames - 1);
  }

  const drawX = tileScreenX - (frameW - 16) / 2;
  const drawY = tileScreenY - (frameH - 16);

  if (flipX) {
    ctx.save();
    ctx.translate(drawX + frameW, drawY);
    ctx.scale(-1, 1);
    ctx.drawImage(img, frameIdx * frameW, 0, frameW, frameH, 0, 0, frameW, frameH);
    ctx.restore();
  } else {
    ctx.drawImage(img, frameIdx * frameW, 0, frameW, frameH, drawX, drawY, frameW, frameH);
  }
  return true;
}

/**
 * Renders the complete GBA Emerald 240x160 overworld scene:
 * camera-centered map tiles, overlay tiles, item balls, depth-sorted NPCs and player,
 * emote bubbles, weather particles, and screen transitions.
 */
export class OverworldRenderer {
  private readonly spriteCache = new Map<string, CompiledSprite>();

  getCharacterSprite(
    spriteKey: string,
    facing: Direction,
    stepFrame = 0,
    running = false,
  ): CompiledSprite {
    const normalizedFrame = stepFrame % 4;
    const cacheKey = `${spriteKey}:${facing}:${normalizedFrame}:${running ? 1 : 0}`;
    let sprite = this.spriteCache.get(cacheKey);
    if (!sprite) {
      sprite = buildCharacterSprite(spriteKey, facing, normalizedFrame, running);
      this.spriteCache.set(cacheKey, sprite);
    }
    return sprite;
  }

  private resolveOutOfBoundsTile(map: MapData): TileType {
    if (map.mapType === 'indoor' || map.mapType === 'gym') return 'void';
    if (map.id.includes('sky_pillar')) return 'void';
    if (map.mapType === 'cave') return 'cave_wall';
    return 'tree';
  }

  private resolveTreeQuad(
    map: MapData,
    tx: number,
    ty: number,
    connectedMaps?: Partial<Record<Direction, MapData>>,
  ): { treeQuadX: number; treeQuadY: number } {
    const isTree = (x: number, y: number): boolean =>
      this.resolveTileAt(map, x, y, connectedMaps).tile === 'tree';
    const qx = ((tx % 2) + 2) % 2;
    const qy = ((ty % 2) + 2) % 2;
    const baseX = tx - qx;
    const baseY = ty - qy;
    if (
      isTree(baseX, baseY) &&
      isTree(baseX + 1, baseY) &&
      isTree(baseX, baseY + 1) &&
      isTree(baseX + 1, baseY + 1)
    ) {
      return { treeQuadX: qx, treeQuadY: qy };
    }
    // Pair 1-tile map border trees with out-of-bounds forest trees for seamless 2x2 canopies
    const altQx = !isTree(tx + 1, ty) && isTree(tx - 1, ty) ? 1 : !isTree(tx - 1, ty) && isTree(tx + 1, ty) ? 0 : qx;
    const altBaseX = tx - altQx;
    for (const tryQy of [qy, 1 - qy]) {
      const altBaseY = ty - tryQy;
      if (
        isTree(altBaseX, altBaseY) &&
        isTree(altBaseX + 1, altBaseY) &&
        isTree(altBaseX, altBaseY + 1) &&
        isTree(altBaseX + 1, altBaseY + 1)
      ) {
        return { treeQuadX: altQx, treeQuadY: tryQy };
      }
    }
    return { treeQuadX: -1, treeQuadY: -1 };
  }

  private resolveTileAt(
    map: MapData,
    tx: number,
    ty: number,
    connectedMaps?: Partial<Record<Direction, MapData>>,
  ): { tile: TileType; overlay: TileType | null; sourceMap: MapData; localX: number; localY: number } {
    if (tx >= 0 && ty >= 0 && tx < map.width && ty < map.height) {
      return {
        tile: map.tiles[ty]?.[tx] ?? 'ground',
        overlay: map.overlayTiles?.[ty]?.[tx] ?? null,
        sourceMap: map,
        localX: tx,
        localY: ty,
      };
    }

    if (connectedMaps) {
      if (ty < 0 && connectedMaps.up) {
        const up = connectedMaps.up;
        const cx = tx;
        const cy = up.height + ty;
        if (cx >= 0 && cx < up.width && cy >= 0 && cy < up.height) {
          return {
            tile: up.tiles[cy]?.[cx] ?? 'ground',
            overlay: up.overlayTiles?.[cy]?.[cx] ?? null,
            sourceMap: up,
            localX: cx,
            localY: cy,
          };
        }
      } else if (ty >= map.height && connectedMaps.down) {
        const down = connectedMaps.down;
        const cx = tx;
        const cy = ty - map.height;
        if (cx >= 0 && cx < down.width && cy >= 0 && cy < down.height) {
          return {
            tile: down.tiles[cy]?.[cx] ?? 'ground',
            overlay: down.overlayTiles?.[cy]?.[cx] ?? null,
            sourceMap: down,
            localX: cx,
            localY: cy,
          };
        }
      } else if (tx < 0 && connectedMaps.left) {
        const left = connectedMaps.left;
        const cx = left.width + tx;
        const cy = ty;
        if (cx >= 0 && cx < left.width && cy >= 0 && cy < left.height) {
          return {
            tile: left.tiles[cy]?.[cx] ?? 'ground',
            overlay: left.overlayTiles?.[cy]?.[cx] ?? null,
            sourceMap: left,
            localX: cx,
            localY: cy,
          };
        }
      } else if (tx >= map.width && connectedMaps.right) {
        const right = connectedMaps.right;
        const cx = tx - map.width;
        const cy = ty;
        if (cx >= 0 && cx < right.width && cy >= 0 && cy < right.height) {
          return {
            tile: right.tiles[cy]?.[cx] ?? 'ground',
            overlay: right.overlayTiles?.[cy]?.[cx] ?? null,
            sourceMap: right,
            localX: cx,
            localY: cy,
          };
        }
      }
    }

    return {
      tile: this.resolveOutOfBoundsTile(map),
      overlay: null,
      sourceMap: map,
      localX: tx,
      localY: ty,
    };
  }

  render(ctx: CanvasRenderingContext2D, state: OverworldRenderState): void {
    ctx.imageSmoothingEnabled = false;

    const timeMs = state.timeMs ?? 0;
    const map = state.map;
    const flags = state.flags ?? {};
    const playerVisualX = state.player.visualX ?? state.player.x;
    const playerVisualY = state.player.visualY ?? state.player.y;

    let camX = Math.round(playerVisualX * TILE_SIZE + TILE_SIZE / 2 - GBA_WIDTH / 2);
    let camY = Math.round(playerVisualY * TILE_SIZE + TILE_SIZE / 2 - GBA_HEIGHT / 2);

    if (state.clampCamera) {
      const maxCamX = Math.max(0, map.width * TILE_SIZE - GBA_WIDTH);
      const maxCamY = Math.max(0, map.height * TILE_SIZE - GBA_HEIGHT);
      if (map.width * TILE_SIZE >= GBA_WIDTH) {
        camX = Math.max(0, Math.min(maxCamX, camX));
      }
      if (map.height * TILE_SIZE >= GBA_HEIGHT) {
        camY = Math.max(0, Math.min(maxCamY, camY));
      }
    }

    // 1. Clear background & draw visible tile grid
    ctx.fillStyle = '#101820';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    const startTileX = Math.floor(camX / TILE_SIZE);
    const endTileX = Math.floor((camX + GBA_WIDTH) / TILE_SIZE);
    const startTileY = Math.floor(camY / TILE_SIZE);
    const endTileY = Math.floor((camY + GBA_HEIGHT) / TILE_SIZE);

    const useEmeraldBuildings =
      canDrawEmeraldImage(ctx) &&
      getEmeraldAsset('tilesets/roof_red.png') !== null &&
      getEmeraldAsset('tilesets/wall_house.png') !== null &&
      getEmeraldAsset('tilesets/grass.png') !== null;

    for (let ty = startTileY; ty <= endTileY; ty++) {
      for (let tx = startTileX; tx <= endTileX; tx++) {
        const px = tx * TILE_SIZE - camX;
        const py = ty * TILE_SIZE - camY;
        const resolved = this.resolveTileAt(map, tx, ty, state.connectedMaps);

        if (
          useEmeraldBuildings &&
          (resolved.tile === 'building' || resolved.tile === 'door')
        ) {
          drawOverworldTile(ctx, 'ground', px, py, {
            timeMs,
            tileX: resolved.localX,
            tileY: resolved.localY,
            mapType: resolved.sourceMap.mapType,
            mapId: resolved.sourceMap.id,
            isOverlay: false,
          });
        } else {
          const treeQuad =
            resolved.tile === 'tree'
              ? this.resolveTreeQuad(map, tx, ty, state.connectedMaps)
              : undefined;
          let northWall = false;
          let interiorWall = false;
          if (resolved.tile === 'wall' && resolved.sourceMap.mapType === 'indoor') {
            const below = resolved.sourceMap.tiles[resolved.localY + 1]?.[resolved.localX];
            const isOuterEdge =
              resolved.localX <= 0 ||
              resolved.localX >= resolved.sourceMap.width - 1 ||
              resolved.localY >= resolved.sourceMap.height - 1;
            const isNorthRowInterior =
              resolved.localY === 0 &&
              resolved.localX > 0 &&
              resolved.localX < resolved.sourceMap.width - 1;
            northWall = Boolean(
              (below && below !== 'wall' && below !== 'void') || isNorthRowInterior,
            );
            interiorWall = !northWall && !isOuterEdge && resolved.localY > 0;
          }
          drawOverworldTile(ctx, resolved.tile, px, py, {
            timeMs,
            tileX: resolved.localX,
            tileY: resolved.localY,
            mapType: resolved.sourceMap.mapType,
            mapId: resolved.sourceMap.id,
            isOverlay: false,
            treeQuadX: treeQuad?.treeQuadX,
            treeQuadY: treeQuad?.treeQuadY,
            northWall,
            interiorWall,
          });
        }

        if (resolved.overlay) {
          drawOverworldTile(ctx, resolved.overlay, px, py, {
            timeMs,
            tileX: resolved.localX,
            tileY: resolved.localY,
            mapType: resolved.sourceMap.mapType,
            mapId: resolved.sourceMap.id,
            isOverlay: true,
          });
        }
      }
    }

    // 1b. Draw multi-tile real Emerald buildings over contiguous building clusters
    if (useEmeraldBuildings) {
      const clusters = getBuildingClusters(map);
      for (const cl of clusters) {
        const bxPx = cl.bx * TILE_SIZE - camX;
        const byPx = cl.by * TILE_SIZE - camY;
        const bwPx = cl.bw * TILE_SIZE;
        const bhPx = cl.bh * TILE_SIZE;
        if (
          bxPx + bwPx < 0 ||
          byPx + bhPx < 0 ||
          bxPx > GBA_WIDTH ||
          byPx > GBA_HEIGHT
        ) {
          continue;
        }
        const bImg = getEmeraldAsset(cl.assetKey);
        if (bImg && shouldDrawMonolithicBuilding(cl)) {
          drawMonolithicBuildingCluster(ctx, bImg, cl, bxPx, byPx, bwPx, bhPx);
        } else {
          drawModularEmeraldBuilding(ctx, map, cl, camX, camY);
        }
      }
    }

    // 2. Draw visible item balls
    const emeraldBallImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('overworld/item_ball.png')
      : null;
    for (const itemBall of map.itemBalls) {
      if (!this.isItemBallVisible(itemBall, flags)) continue;
      const sx = itemBall.x * TILE_SIZE - camX;
      const sy = itemBall.y * TILE_SIZE - camY;
      if (sx < -16 || sy < -16 || sx > GBA_WIDTH + 16 || sy > GBA_HEIGHT + 16) continue;
      if (emeraldBallImg) {
        ctx.drawImage(emeraldBallImg, sx, sy);
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.fillRect(sx + 4, sy + 13, 8, 2);
        drawCompiledSprite(ctx, ITEM_BALL_SPRITE, sx + 2, sy + 3);
      }
    }

    // 3. Gather & depth-sort NPCs + Player by visual Y
    interface DrawableActor {
      id: string;
      sortY: number;
      tileX: number;
      tileY: number;
      screenX: number;
      screenY: number;
      spriteKey: string;
      facing: Direction;
      stepFrame: number;
      running?: boolean;
      biking?: boolean;
      surfing?: boolean;
      sprite: CompiledSprite;
      grassOverlay?: boolean;
    }

    const actors: DrawableActor[] = [];
    const npcList = state.npcs ?? map.npcs;

    for (const npc of npcList) {
      const ov = state.npcOverrides?.[npc.id];
      if (ov?.hidden) continue;
      if (npc.visibleFlag && !flags[npc.visibleFlag]) continue;
      if (npc.hiddenFlag && flags[npc.hiddenFlag]) continue;

      const vx = ov?.visualX ?? ov?.x ?? npc.x;
      const vy = ov?.visualY ?? ov?.y ?? npc.y;
      const facing = ov?.facing ?? npc.facing;
      const stepFrame = ov?.stepFrame ?? 0;

      if (npc.spriteKey === 'item_ball') {
        const sx = Math.round(vx * TILE_SIZE - camX + 2);
        const sy = Math.round(vy * TILE_SIZE - camY + 3);
        actors.push({
          id: npc.id,
          sortY: vy,
          tileX: Math.round(vx * TILE_SIZE - camX),
          tileY: Math.round(vy * TILE_SIZE - camY),
          screenX: sx,
          screenY: sy,
          spriteKey: 'item_ball',
          facing,
          stepFrame,
          sprite: ITEM_BALL_SPRITE,
        });
        continue;
      }

      const sprite = this.getCharacterSprite(npc.spriteKey, facing, stepFrame, false);
      actors.push({
        id: npc.id,
        sortY: vy,
        tileX: Math.round(vx * TILE_SIZE - camX),
        tileY: Math.round(vy * TILE_SIZE - camY),
        screenX: Math.round(vx * TILE_SIZE - camX),
        screenY: Math.round(vy * TILE_SIZE - camY - 6),
        spriteKey: npc.spriteKey,
        facing,
        stepFrame,
        sprite,
      });
    }

    const playerStep = state.player.moving
      ? (state.player.stepFrame ?? Math.floor(timeMs / (state.player.running ? 105 : 150)) % 4)
      : 0;
    const playerSprite = this.getCharacterSprite(
      state.player.gender,
      state.player.facing,
      playerStep,
      Boolean(state.player.running),
    );
    const standingTile = map.tiles[Math.round(state.player.y)]?.[Math.round(state.player.x)];
    actors.push({
      id: 'player',
      sortY: playerVisualY + 0.001,
      tileX: Math.round(playerVisualX * TILE_SIZE - camX),
      tileY: Math.round(playerVisualY * TILE_SIZE - camY),
      screenX: Math.round(playerVisualX * TILE_SIZE - camX),
      screenY: Math.round(playerVisualY * TILE_SIZE - camY - 6),
      spriteKey: state.player.gender,
      facing: state.player.facing,
      stepFrame: playerStep,
      running: Boolean(state.player.running),
      biking: Boolean(state.player.biking),
      surfing: Boolean(state.player.surfing),
      sprite: playerSprite,
      grassOverlay: standingTile === 'tall_grass' || standingTile === 'long_grass',
    });

    actors.sort((a, b) => a.sortY - b.sortY);

    for (const actor of actors) {
      if (
        actor.screenX < -32 ||
        actor.screenY < -48 ||
        actor.screenX > GBA_WIDTH + 32 ||
        actor.screenY > GBA_HEIGHT + 32
      ) {
        continue;
      }

      if (actor.spriteKey === 'item_ball' && emeraldBallImg) {
        ctx.drawImage(emeraldBallImg, actor.tileX, actor.tileY);
        continue;
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(actor.tileX + 3, actor.tileY + 13, 10, 2);

      const drewEmerald =
        actor.spriteKey !== 'item_ball' &&
        drawEmeraldActorSprite(
          ctx,
          actor.spriteKey,
          actor.tileX,
          actor.tileY,
          actor.facing,
          actor.stepFrame,
          {
            running: actor.running,
            biking: actor.biking,
            surfing: actor.surfing,
          },
        );

      if (!drewEmerald) {
        if (actor.surfing) {
          ctx.fillStyle = '#3870c8';
          ctx.fillRect(actor.screenX + 2, actor.screenY + 15, 12, 6);
          ctx.fillStyle = '#78b8f8';
          ctx.fillRect(actor.screenX + 3, actor.screenY + 16, 10, 3);
        }
        drawCompiledSprite(ctx, actor.sprite, actor.screenX, actor.screenY);
      }

      if (actor.grassOverlay) {
        // Lower-body tall-grass blade fringe for authentic GBA depth
        ctx.fillStyle = '#288438';
        ctx.fillRect(actor.tileX + 2, actor.tileY + 12, 2, 3);
        ctx.fillRect(actor.tileX + 7, actor.tileY + 13, 2, 2);
        ctx.fillRect(actor.tileX + 12, actor.tileY + 12, 2, 3);
      }
    }

    // 4. Emote bubbles above target sprite heads
    if (state.emotes && state.emotes.length > 0) {
      for (const emote of state.emotes) {
        const actor = actors.find((a) => a.id === emote.target);
        if (!actor) continue;
        drawOverworldEmote(
          ctx,
          actor.screenX + 8,
          actor.screenY,
          emote.emote,
          emote.progress ?? 0.5,
        );
      }
    }

    // 5. Weather overlay
    const activeWeather = state.weather ?? map.weather ?? 'none';
    if (activeWeather !== 'none') {
      drawWeatherOverlay(ctx, activeWeather, timeMs, GBA_WIDTH, GBA_HEIGHT);
    }

    // 5b. Underwater ocean tint + rising bubbles
    if (map.isUnderwater || map.id.startsWith('underwater_')) {
      ctx.fillStyle = 'rgba(12, 64, 128, 0.28)';
      ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
      for (let i = 0; i < 10; i++) {
        const bx = (i * 29 + Math.floor(timeMs / 180)) % GBA_WIDTH;
        const by = (GBA_HEIGHT - ((Math.floor(timeMs / 35) + i * 23) % GBA_HEIGHT));
        ctx.fillStyle = 'rgba(180, 236, 255, 0.72)';
        ctx.fillRect(bx, by, 2, 2);
      }
    }

    // 5c. Darkness spotlight (Dewford Gym progressive light / Granite Cave B1F Flash)
    const isDarkCave = (map.isDark || map.id === 'granite_cave_b1f') && !flags.flash_lit;
    const isDarkGym = (map.gymPuzzle === 'dewford_dark' || map.id === 'dewford_gym') && !flags.flash_lit;
    if (isDarkCave || isDarkGym) {
      let radiusPx = 30;
      if (isDarkGym) {
        const defeatedCount =
          (flags.defeated_dewford_laura ? 1 : 0) +
          (flags.defeated_dewford_hideki ? 1 : 0) +
          (flags.defeated_dewford_takao ? 1 : 0);
        radiusPx = 30 + defeatedCount * 28;
      }
      if (radiusPx < 130) {
        const cx = Math.round(playerVisualX * TILE_SIZE - camX + 8);
        const cy = Math.round(playerVisualY * TILE_SIZE - camY + 8);
        ctx.fillStyle = 'rgba(4, 6, 16, 0.88)';
        const band = 4;
        for (let sy = 0; sy < GBA_HEIGHT; sy += band) {
          const dy = sy + band / 2 - cy;
          if (Math.abs(dy) >= radiusPx) {
            ctx.fillRect(0, sy, GBA_WIDTH, band);
          } else {
            const halfSpan = Math.round(Math.sqrt(Math.max(0, radiusPx * radiusPx - dy * dy)));
            const leftW = Math.max(0, cx - halfSpan);
            const rightX = Math.min(GBA_WIDTH, cx + halfSpan);
            if (leftW > 0) ctx.fillRect(0, sy, leftW, band);
            if (rightX < GBA_WIDTH) ctx.fillRect(rightX, sy, GBA_WIDTH - rightX, band);
          }
        }
      }
    }

    // 6. Screen fade / encounter flash transition
    if (state.transition) {
      drawScreenTransition(ctx, state.transition, GBA_WIDTH, GBA_HEIGHT);
    }
  }

  private isItemBallVisible(itemBall: MapItemBall, flags: Record<string, boolean>): boolean {
    if (itemBall.hidden) return false;
    return !flags[itemBall.flag];
  }
}
