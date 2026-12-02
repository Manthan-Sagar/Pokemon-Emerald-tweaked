import type { PokemonType, SpeciesData, SpeciesVisualHint } from '../types';
import {
  canDrawEmeraldImage,
  getEmeraldAsset,
  getPokemonEmeraldSprite,
} from './emeraldAssets';
import {
  CompiledSprite,
  drawCompiledSprite,
  DrawSpriteOptions,
  PixelGrid,
  shadeColor,
  shiftHue,
} from './pixelCanvas';
import {
  drawPokeballSprite,
  drawTrainerBattleSprite,
  getPokeballSprite,
  getTrainerBattleSprite,
  type PokeballFrame,
} from './trainerAndBallSprites';

export interface PokemonSpriteRequest {
  speciesId: string;
  view?: 'front' | 'back';
  shiny?: boolean;
  visualHint?: SpeciesVisualHint;
  types?: readonly PokemonType[];
}

export interface PokemonDrawOptions extends DrawSpriteOptions {
  view?: 'front' | 'back';
  shiny?: boolean;
  visualHint?: SpeciesVisualHint;
  types?: readonly PokemonType[];
}

interface ResolvedPalette {
  p: string;
  pHi: string;
  pLo: string;
  s: string;
  sHi: string;
  sLo: string;
  a: string;
  aHi: string;
  aLo: string;
  eye: string;
}

interface SpeciesPaletteDef {
  p: string;
  s: string;
  a: string;
  eye?: string;
  sp: string;
  ss: string;
  sa: string;
  seye?: string;
}

const TYPE_ACCENTS: Record<PokemonType, { primary: string; secondary: string; accent: string }> = {
  normal: { primary: '#c8c0a8', secondary: '#f0ece0', accent: '#988870' },
  fire: { primary: '#e85830', secondary: '#f8d048', accent: '#b82818' },
  water: { primary: '#3890e8', secondary: '#a8e0ff', accent: '#f09038' },
  grass: { primary: '#48b848', secondary: '#a8e878', accent: '#d84848' },
  electric: { primary: '#f0c828', secondary: '#fff098', accent: '#e04838' },
  ice: { primary: '#78d0e8', secondary: '#e0f8ff', accent: '#3888c0' },
  fighting: { primary: '#c04838', secondary: '#e8c898', accent: '#283038' },
  poison: { primary: '#9848b8', secondary: '#d898e8', accent: '#48c868' },
  ground: { primary: '#c89850', secondary: '#ecd498', accent: '#704824' },
  flying: { primary: '#6898d8', secondary: '#f4f8fc', accent: '#d85040' },
  psychic: { primary: '#e06898', secondary: '#f8f8f8', accent: '#48a868' },
  bug: { primary: '#78b038', secondary: '#d8e888', accent: '#d84040' },
  rock: { primary: '#988868', secondary: '#c8b898', accent: '#d84038' },
  ghost: { primary: '#684898', secondary: '#b898d8', accent: '#e84858' },
  dragon: { primary: '#389868', secondary: '#f0c838', accent: '#e04848' },
  dark: { primary: '#404050', secondary: '#808898', accent: '#e04040' },
  steel: { primary: '#98a8b8', secondary: '#dce4ec', accent: '#4898e0' },
};

const SPECIES_PALETTES: Record<string, SpeciesPaletteDef> = {
  treecko: { p: '#58b848', s: '#d84048', a: '#f0d038', sp: '#38b8a8', ss: '#e84858', sa: '#f8e058' },
  grovyle: { p: '#40a848', s: '#d84048', a: '#f0d038', sp: '#28a898', ss: '#e84858', sa: '#f8e058' },
  sceptile: { p: '#389844', s: '#d83844', a: '#f0c838', sp: '#249890', ss: '#e84858', sa: '#f8d848' },
  torchic: { p: '#f07830', s: '#f8d048', a: '#f8e898', sp: '#f8d040', ss: '#f06828', sa: '#fff0a8' },
  combusken: { p: '#e85828', s: '#f8d048', a: '#f8f0c8', sp: '#f0b828', ss: '#e04028', sa: '#fff4d0' },
  blaziken: { p: '#d83830', s: '#f4ece0', a: '#f8c838', sp: '#a82028', ss: '#e8d8b8', sa: '#f8d850' },
  mudkip: { p: '#4898e0', s: '#f08830', a: '#b0dcf8', sp: '#b848b8', ss: '#f09038', sa: '#f0b8e8' },
  marshtomp: { p: '#50a0d8', s: '#f08830', a: '#dcecf8', sp: '#a848b0', ss: '#f09038', sa: '#f0d0f0' },
  swampert: { p: '#3888c8', s: '#e87828', a: '#d0e4f4', sp: '#983ca8', ss: '#f09038', sa: '#e8c8e8' },

  poochyena: { p: '#707884', s: '#282c34', a: '#e84040', sp: '#d8a830', ss: '#383028', sa: '#48b8f0' },
  mightyena: { p: '#68707c', s: '#242830', a: '#e84040', sp: '#d09828', ss: '#302820', sa: '#48b8f0' },
  zigzagoon: { p: '#e8d4b8', s: '#785038', a: '#302824', sp: '#f4e0c8', ss: '#d86038', sa: '#382820' },
  linoone: { p: '#f0e8d8', s: '#7c543c', a: '#e85838', sp: '#f8eee0', ss: '#d85838', sa: '#4898e0' },
  wurmple: { p: '#d84048', s: '#f0e4c8', a: '#f0d858', sp: '#9840b8', ss: '#f0e4c8', sa: '#f8e068' },
  silcoon: { p: '#ececf4', s: '#b8c0d0', a: '#e03848', sp: '#e8d888', ss: '#c8b860', sa: '#e03848' },
  beautifly: { p: '#f0d848', s: '#283038', a: '#e84858', sp: '#f0b0d8', ss: '#382840', sa: '#58c0e8' },
  cascoon: { p: '#b888c8', s: '#785088', a: '#e03848', sp: '#78c858', ss: '#488838', sa: '#e03848' },
  dustox: { p: '#68a848', s: '#7c5088', a: '#f0d848', sp: '#d8b050', ss: '#805040', sa: '#e84848' },

  lotad: { p: '#4890d8', s: '#48a848', a: '#f0d040', sp: '#703878', ss: '#38a088', sa: '#f8d858' },
  lombre: { p: '#489878', s: '#40a840', a: '#e85848', sp: '#5860a8', ss: '#389888', sa: '#f08840' },
  seedot: { p: '#987048', s: '#e0c098', a: '#684828', sp: '#c84840', ss: '#e8c8a0', sa: '#802820' },
  nuzleaf: { p: '#b88048', s: '#48a848', a: '#f4ecd8', sp: '#c85038', ss: '#48a848', sa: '#f4ecd8' },
  taillow: { p: '#2c4478', s: '#f4f4f8', a: '#d84040', sp: '#38a850', ss: '#f4f4f8', sa: '#f07828' },
  swellow: { p: '#284078', s: '#f4f4f8', a: '#d83838', sp: '#309848', ss: '#f4f4f8', sa: '#f07828' },
  wingull: { p: '#f4f8fc', s: '#4898e0', a: '#f09830', sp: '#f4f8fc', ss: '#50c858', sa: '#f09830' },
  pelipper: { p: '#f4f8fc', s: '#f8d040', a: '#4898d8', sp: '#f4f8fc', ss: '#f8d040', sa: '#50b868' },
  ralts: { p: '#f4f8f4', s: '#50b860', a: '#e85058', sp: '#f4f8fc', ss: '#50a8e8', sa: '#f08830' },
  kirlia: { p: '#f4f8f4', s: '#48b858', a: '#e84858', sp: '#f4f8fc', ss: '#50a8e8', sa: '#f08830' },
  gardevoir: { p: '#f4f8f4', s: '#48b058', a: '#e84858', sp: '#f4f8fc', ss: '#50a8e8', sa: '#f08830' },
  surskit: { p: '#58a8e8', s: '#f0d040', a: '#f07090', sp: '#2c4078', ss: '#f0d040', sa: '#f07090' },
  shroomish: { p: '#e8d8b0', s: '#609840', a: '#98a848', sp: '#e8d8b0', ss: '#d85038', sa: '#f08048' },
  breloom: { p: '#50a848', s: '#e8d8b0', a: '#d84040', sp: '#d85038', ss: '#e8d8b0', sa: '#f09840' },
  slakoth: { p: '#d0b088', s: '#7c5438', a: '#f098a0', sp: '#e0a8c8', ss: '#784868', sa: '#f8c8d8' },
  vigoroth: { p: '#f0ece4', s: '#d83838', a: '#504840', sp: '#dce8f0', ss: '#e86828', sa: '#404850' },
  nincada: { p: '#d8d0b8', s: '#986c40', a: '#508848', sp: '#e8d080', ss: '#c08830', sa: '#78b048' },
  whismur: { p: '#e898c8', s: '#f0d848', a: '#282834', sp: '#e898c8', ss: '#68c878', sa: '#282834' },

  makuhita: { p: '#f0c838', s: '#282c38', a: '#d84040', sp: '#f0b050', ss: '#282c38', sa: '#9040b8' },
  hariyama: { p: '#e8b878', s: '#283868', a: '#e88828', sp: '#d8a878', ss: '#683088', sa: '#f0b838' },
  machop: { p: '#7898b0', s: '#d0b880', a: '#e04040', sp: '#78a058', ss: '#d0b880', sa: '#e04040' },
  meditite: { p: '#5898d8', s: '#f4f4f8', a: '#d8c8a8', sp: '#d84858', ss: '#f4f4f8', sa: '#e8d8b8' },
  abra: { p: '#f0c840', s: '#986838', a: '#282830', sp: '#f8dc78', ss: '#805060', sa: '#282830' },
  kadabra: { p: '#f0c840', s: '#986838', a: '#d83848', sp: '#f8dc78', ss: '#804888', sa: '#d83848' },
  geodude: { p: '#989080', s: '#686050', a: '#302820', sp: '#d8a830', ss: '#987020', sa: '#302820' },
  graveler: { p: '#8c8478', s: '#605848', a: '#302820', sp: '#b87838', ss: '#885020', sa: '#302820' },
  nosepass: { p: '#6078a8', s: '#e03838', a: '#384868', sp: '#d8b030', ss: '#e84838', sa: '#886820' },
  skitty: { p: '#f09098', s: '#f4e8c8', a: '#382830', sp: '#f08050', ss: '#f8ecc8', sa: '#382830' },
  zubat: { p: '#5080d0', s: '#9850b0', a: '#f8f8f8', sp: '#58c048', ss: '#789840', sa: '#f8f8f8' },
  golbat: { p: '#4878c8', s: '#9048a8', a: '#f8f8f8', sp: '#50b840', ss: '#688838', sa: '#f8f8f8' },
  aron: { p: '#b8c4d0', s: '#485058', a: '#48a8f0', sp: '#c8d8d0', ss: '#385858', sa: '#e84040' },
  sableye: { p: '#8060b8', s: '#68d8f0', a: '#e83848', sp: '#d8a830', ss: '#50e878', sa: '#e83848' },
  mawile: { p: '#2c2c34', s: '#f0d058', a: '#505864', sp: '#483058', ss: '#e880a8', sa: '#685878' },

  electrike: { p: '#68c848', s: '#f0d838', a: '#e03838', sp: '#3898e8', ss: '#f0d838', sa: '#e03838' },
  manectric: { p: '#3878c8', s: '#f4d838', a: '#e04040', sp: '#30343c', ss: '#f8d840', sa: '#e04040' },
  plusle: { p: '#f8f0c8', s: '#e84040', a: '#302828', sp: '#f8f0c8', ss: '#c82028', sa: '#302828' },
  minun: { p: '#f8f0c8', s: '#4090e8', a: '#302828', sp: '#f8f0c8', ss: '#48c858', sa: '#302828' },
  voltorb: { p: '#e03838', s: '#f4f4f8', a: '#242830', sp: '#3878e0', ss: '#f4f4f8', sa: '#242830' },
  magnemite: { p: '#b0bcc8', s: '#d84040', a: '#3878d8', sp: '#c8a840', ss: '#30343c', sa: '#30343c' },
  magneton: { p: '#b0bcc8', s: '#d84040', a: '#3878d8', sp: '#c8a840', ss: '#30343c', sa: '#30343c' },
  gulpin: { p: '#70c850', s: '#f0d038', a: '#283028', sp: '#48a0e8', ss: '#f0d038', sa: '#283028' },
  carvanha: { p: '#d83840', s: '#3870c8', a: '#f0d038', sp: '#50b868', ss: '#387898', sa: '#f8d840' },
  numel: { p: '#e8c848', s: '#58a848', a: '#886838', sp: '#f0d058', ss: '#4888d8', sa: '#886838' },
  spinda: { p: '#e8d8b0', s: '#d04840', a: '#f8e8c8', sp: '#d8e0a8', ss: '#68a840', sa: '#f8e8c8' },
  magikarp: { p: '#e85830', s: '#f0c838', a: '#f8f0d8', sp: '#f8c828', ss: '#f8e880', sa: '#f8f8f8' },
  gyarados: { p: '#3080d8', s: '#e8e0b8', a: '#d84040', sp: '#d83030', ss: '#f4e0a0', sa: '#f0c830' },
  tentacool: { p: '#48a0e0', s: '#e03850', a: '#8898b0', sp: '#6868c8', ss: '#40d068', sa: '#90a0b8' },
  marill: { p: '#4088e0', s: '#f8f8f8', a: '#e85870', sp: '#48b848', ss: '#f8f8f8', sa: '#f09040' },
  azumarill: { p: '#4088e0', s: '#f8f8f8', a: '#e85870', sp: '#f0c830', ss: '#f8f8f8', sa: '#f07840' },
  slugma: { p: '#e04828', s: '#f8c838', a: '#f8f078', sp: '#9098a8', ss: '#e0e4ec', sa: '#f8f0a0' },
  oddish: { p: '#3858a8', s: '#48a848', a: '#e04040', sp: '#50a848', ss: '#78d058', sa: '#f06840' },
  gloom: { p: '#405898', s: '#a84830', a: '#e88830', sp: '#589848', ss: '#c87038', sa: '#f0b840' },
  rayquaza: { p: '#289858', s: '#f4c830', a: '#e04850', sp: '#2c3038', ss: '#f8d038', sa: '#e04850' },
  swablu: { p: '#58a8e8', s: '#f8f8f8', a: '#e8a848', sp: '#f0c840', ss: '#f8f8f8', sa: '#e8a848' },
  altaria: { p: '#58a8e8', s: '#f8f8f8', a: '#e8a848', sp: '#f0c840', ss: '#f8f8f8', sa: '#e8a848' },
  tropius: { p: '#689848', s: '#58b848', a: '#e8d048', sp: '#88a840', ss: '#98d050', sa: '#e8d048' },
  skarmory: { p: '#98a8b8', s: '#d04040', a: '#f0c840', sp: '#98a878', ss: '#68b058', sa: '#f0c840' },
  kecleon: { p: '#58b848', s: '#e04848', a: '#f0d858', sp: '#58c058', ss: '#4090e8', sa: '#f0d858' },
  castform: { p: '#d8e0e8', s: '#f8f8f8', a: '#80b0e0', sp: '#d8b8e0', ss: '#f8f8f8', sa: '#a090d8' },
  natu: { p: '#58b850', s: '#e8c838', a: '#d84040', sp: '#88c850', ss: '#f0a838', sa: '#d84040' },
  xatu: { p: '#58b850', s: '#e8c838', a: '#d84040', sp: '#88c850', ss: '#f0a838', sa: '#d84040' },
  baltoy: { p: '#c8a868', s: '#d85040', a: '#484850', sp: '#d0b878', ss: '#d8a840', sa: '#484850' },
  claydol: { p: '#383840', s: '#d04848', a: '#f4f4f8', sp: '#484858', ss: '#e8c848', sa: '#f4f4f8' },
  lunatone: { p: '#c8b878', s: '#d84848', a: '#786848', sp: '#c8c088', ss: '#4888e0', sa: '#786848' },
  solrock: { p: '#e88838', s: '#f0d048', a: '#d84038', sp: '#d86840', ss: '#f0d860', sa: '#4888e0' },
  absol: { p: '#f0f0f4', s: '#384858', a: '#d84048', sp: '#f4e8e8', ss: '#c85048', sa: '#4088d8' },
  shuppet: { p: '#485068', s: '#f0d040', a: '#8898b0', sp: '#388898', ss: '#f0d040', sa: '#88b8c0' },
  banette: { p: '#383848', s: '#f0d040', a: '#d84058', sp: '#306078', ss: '#f0d040', sa: '#e05068' },
  duskull: { p: '#383844', s: '#d8d0b8', a: '#e83838', sp: '#984048', ss: '#e8d8c0', sa: '#e83838' },
  dusclops: { p: '#585868', s: '#c8c0b0', a: '#e83838', sp: '#a84858', ss: '#d8c8b8', sa: '#e83838' },
  wailmer: { p: '#4888d8', s: '#e8d8b0', a: '#f8f8f8', sp: '#9858c8', ss: '#f0e0c0', sa: '#f8f8f8' },
  wailord: { p: '#4078c8', s: '#d8d0b8', a: '#f8f8f8', sp: '#9850c8', ss: '#e8e0c8', sa: '#f8f8f8' },
  corphish: { p: '#d84838', s: '#e8d0a8', a: '#f8f8f8', sp: '#d86838', ss: '#e8d8b8', sa: '#f8f8f8' },
  crawdaunt: { p: '#d03830', s: '#f0d048', a: '#384868', sp: '#c85038', ss: '#f0d048', sa: '#485878' },
  barboach: { p: '#a8b0b8', s: '#485878', a: '#e89070', sp: '#c0b880', ss: '#485878', sa: '#e8a850' },
  whiscash: { p: '#3860a0', s: '#f0d040', a: '#7890b8', sp: '#486090', ss: '#f0b838', sa: '#8898c0' },
  spheal: { p: '#5898d8', s: '#f0e0c0', a: '#f8f8f8', sp: '#9858c8', ss: '#f0e0c0', sa: '#f8f8f8' },
  sealeo: { p: '#5898d8', s: '#f0e0c0', a: '#f8f8f8', sp: '#9858c8', ss: '#f0e0c0', sa: '#f8f8f8' },
  walrein: { p: '#4878b8', s: '#e8e8f0', a: '#384878', sp: '#8848b8', ss: '#e8e8f0', sa: '#483878' },
  horsea: { p: '#58a8e0', s: '#f0e0b0', a: '#3878b8', sp: '#48b8b0', ss: '#f0e0b0', sa: '#388880' },
  seadra: { p: '#4888d0', s: '#f0e0a8', a: '#3060a0', sp: '#7878c8', ss: '#f0e0b0', sa: '#c84888' },
  kingdra: { p: '#4878b8', s: '#f0d898', a: '#305898', sp: '#8858b8', ss: '#f0d898', sa: '#583888' },
  luvdisc: { p: '#f088a8', s: '#f8c8d8', a: '#f8f8f8', sp: '#f0d048', ss: '#f8e898', sa: '#f8f8f8' },
  cacnea: { p: '#58b048', s: '#f0d040', a: '#387830', sp: '#c87038', ss: '#58a848', sa: '#884820' },
  cacturne: { p: '#488838', s: '#284828', a: '#f0d040', sp: '#a86038', ss: '#583828', sa: '#f0d040' },
  snorunt: { p: '#383848', s: '#f0a838', a: '#68b8e8', sp: '#386098', ss: '#f0a838', sa: '#68b8e8' },
  glalie: { p: '#c8d0d8', s: '#383848', a: '#68b8e8', sp: '#d8d8e8', ss: '#383848', sa: '#e84848' },
  trapinch: { p: '#e07838', s: '#f0e0c0', a: '#a85020', sp: '#489888', ss: '#f0e0c0', sa: '#306858' },
  vibrava: { p: '#a8d048', s: '#488838', a: '#f0e058', sp: '#d87838', ss: '#c84828', sa: '#f0d858' },
  flygon: { p: '#58b850', s: '#d84040', a: '#98d868', sp: '#48a8a8', ss: '#f0a838', sa: '#78d8d0' },
  bagon: { p: '#5898d8', s: '#b8c0c8', a: '#e8d8b0', sp: '#58b848', ss: '#b8c0c8', sa: '#f0c850' },
  shelgon: { p: '#c8c8d0', s: '#4878b8', a: '#788090', sp: '#68b858', ss: '#4878b8', sa: '#788090' },
  salamence: { p: '#4888c8', s: '#d84040', a: '#e8d8b0', sp: '#58b848', ss: '#e88838', sa: '#e8d8b0' },
  feebas: { p: '#c8a870', s: '#5898d0', a: '#786848', sp: '#9870b8', ss: '#68b8e0', sa: '#584878' },
  milotic: { p: '#e8d8c0', s: '#d85078', a: '#4898c8', sp: '#e8d8c0', ss: '#4878d0', sa: '#f0c848' },
};

function buildResolvedPalette(
  speciesId: string,
  shiny: boolean,
  hint?: SpeciesVisualHint,
  types?: readonly PokemonType[],
): ResolvedPalette {
  const def = SPECIES_PALETTES[speciesId];
  let p: string;
  let s: string;
  let a: string;
  let eye: string;

  if (def) {
    p = shiny ? def.sp : def.p;
    s = shiny ? def.ss : def.s;
    a = shiny ? def.sa : def.a;
    eye = (shiny ? def.seye : def.eye) ?? '#182028';
  } else {
    const typeFallback = TYPE_ACCENTS[types?.[0] ?? 'normal'];
    const baseP = hint?.primary ?? typeFallback.primary;
    const baseS = hint?.secondary ?? typeFallback.secondary;
    const baseA = hint?.accent ?? typeFallback.accent;
    p = shiny ? shiftHue(baseP, 135, 1.1, 1.04) : baseP;
    s = shiny ? shiftHue(baseS, 110, 1.05, 1.0) : baseS;
    a = shiny ? shiftHue(baseA, 90, 1.1, 1.0) : baseA;
    eye = '#182028';
  }

  return {
    p,
    pHi: shadeColor(p, 1.24),
    pLo: shadeColor(p, 0.74),
    s,
    sHi: shadeColor(s, 1.22),
    sLo: shadeColor(s, 0.76),
    a,
    aHi: shadeColor(a, 1.2),
    aLo: shadeColor(a, 0.75),
    eye,
  };
}

interface DrawCtx {
  g: PixelGrid;
  pal: ResolvedPalette;
  back: boolean;
  drawEyes: (lx: number, rx: number, y: number, w?: number, h?: number, sclera?: boolean) => void;
  finish: () => CompiledSprite;
}

function makeDrawCtx(pal: ResolvedPalette, back: boolean): DrawCtx {
  const g = new PixelGrid(32, 32);
  const eyeQueue: (() => void)[] = [];

  return {
    g,
    pal,
    back,
    drawEyes: (lx, rx, y, w = 2, h = 2, sclera = true) => {
      eyeQueue.push(() => {
        if (back) return;
        if (sclera) {
          g.fillRect(lx, y, w, h, '#ffffff');
          g.fillRect(rx, y, w, h, '#ffffff');
          g.set(lx + (w > 1 ? 1 : 0), y + (h > 1 ? 1 : 0), pal.eye);
          g.set(rx, y + (h > 1 ? 1 : 0), pal.eye);
        } else {
          g.fillRect(lx, y, w, h, pal.eye);
          g.fillRect(rx, y, w, h, pal.eye);
        }
      });
    },
    finish: () => {
      g.applyCelShading(pal.p, pal.pHi, pal.pLo);
      g.applyCelShading(pal.s, pal.sHi, pal.sLo);
      for (const fn of eyeQueue) fn();
      g.applyOutline('#141c24');
      return g.compile();
    },
  };
}

type PokemonPainter = (c: DrawCtx) => void;

const CUSTOM_PAINTERS: Record<string, PokemonPainter> = {
  treecko: ({ g, pal, back, drawEyes }) => {
    // Big forked tail + red chest/belly + gecko head with yellow slit eyes
    g.fillPolygon([[19, 21], [27, 13], [29, 17], [25, 25], [19, 25]], pal.pLo);
    g.fillEllipse(15, 21, 4.5, 5.5, pal.p);
    if (!back) g.fillEllipse(14, 21, 2.5, 4, pal.s);
    g.fillRect(11, 25, 3, 4, pal.p);
    g.fillRect(16, 25, 3, 4, pal.p);
    g.fillEllipse(14, 11, 6, 5.5, pal.p);
    if (!back) {
      g.drawLine(10, 17, 7, 21, pal.p, 2);
      g.drawLine(18, 17, 21, 20, pal.p, 2);
      // Golden gecko eyes
      g.fillRect(10, 9, 3, 3, pal.a);
      g.fillRect(16, 9, 3, 3, pal.a);
      g.fillRect(11, 10, 1, 2, pal.eye);
      g.fillRect(17, 10, 1, 2, pal.eye);
    } else {
      g.fillRect(13, 6, 2, 10, pal.pLo);
    }
    void drawEyes;
  },

  grovyle: ({ g, pal, back, drawEyes }) => {
    // Swept head leaf + wrist blades + lean raptor pose
    g.fillPolygon([[16, 8], [27, 3], [25, 9], [16, 11]], pal.p);
    g.fillPolygon([[18, 22], [28, 15], [27, 22], [19, 26]], pal.p);
    g.fillEllipse(15, 19, 4.5, 6, pal.p);
    if (!back) g.fillEllipse(14, 19, 2.5, 4, pal.s);
    g.fillEllipse(14, 10, 4.5, 4, pal.p);
    g.drawLine(11, 16, 6, 13, pal.p, 2);
    g.fillPolygon([[6, 13], [3, 9], [7, 11]], pal.a);
    g.fillRect(12, 24, 3, 5, pal.p);
    g.fillRect(16, 24, 3, 5, pal.p);
    drawEyes(11, 15, 9, 2, 2, true);
  },

  sceptile: ({ g, pal, back, drawEyes }) => {
    // Huge pine-leaf tail + yellow back seed orbs + fierce dragon-gecko
    g.fillPolygon([[18, 22], [29, 9], [30, 18], [26, 25], [18, 26]], pal.p);
    g.fillCircle(19, 16, 1.5, pal.a);
    g.fillCircle(20, 20, 1.5, pal.a);
    g.fillEllipse(15, 19, 5, 7, pal.p);
    if (!back) g.fillRect(13, 14, 4, 4, pal.s);
    g.fillEllipse(13, 10, 4.5, 4, pal.p);
    g.drawLine(11, 16, 6, 15, pal.p, 2);
    g.fillPolygon([[6, 15], [3, 12], [6, 18]], pal.p);
    g.fillRect(12, 25, 3, 5, pal.p);
    g.fillRect(17, 25, 3, 5, pal.p);
    drawEyes(10, 14, 9, 2, 2, true);
  },

  torchic: ({ g, pal, back, drawEyes }) => {
    // Plump orange chick with 3-plume crest & fluffy neck ruff
    g.fillPolygon([[14, 7], [13, 3], [16, 5], [18, 3], [18, 7]], pal.s);
    g.fillEllipse(16, 19, 5.5, 5.5, pal.p);
    g.fillEllipse(16, 15, 6, 2.5, pal.s);
    g.fillEllipse(16, 11, 5, 4.5, pal.p);
    if (!back) {
      g.fillRect(15, 12, 2, 2, pal.s);
    }
    g.drawLine(13, 24, 12, 28, pal.s, 1);
    g.drawLine(18, 24, 19, 28, pal.s, 1);
    drawEyes(13, 17, 10, 2, 2, true);
  },

  combusken: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[13, 8], [13, 3], [16, 6], [19, 3], [18, 8]], pal.s);
    g.fillEllipse(16, 10, 4, 4, pal.s);
    g.fillEllipse(16, 18, 5, 6, pal.p);
    if (!back) g.fillEllipse(16, 17, 3, 4, pal.s);
    g.drawLine(11, 16, 7, 19, pal.p, 2);
    g.drawLine(21, 16, 25, 19, pal.p, 2);
    g.fillRect(12, 23, 3, 6, pal.s);
    g.fillRect(17, 23, 3, 6, pal.s);
    drawEyes(13, 17, 9, 2, 2, true);
  },

  blaziken: ({ g, pal, back, drawEyes }) => {
    // Swept cream V-crest + fiery coat + strong legs
    g.fillPolygon([[16, 8], [9, 3], [14, 10]], pal.s);
    g.fillPolygon([[16, 8], [23, 3], [18, 10]], pal.s);
    g.fillEllipse(16, 10, 3.8, 3.8, pal.p);
    g.fillEllipse(16, 17, 5, 6, pal.p);
    g.fillEllipse(16, 16, 3.5, 4, pal.s);
    g.drawLine(11, 15, 6, 19, pal.p, 2);
    g.drawLine(21, 15, 26, 13, pal.p, 2);
    g.fillCircle(6, 19, 2, pal.a);
    g.fillCircle(26, 13, 2, pal.a);
    g.fillRect(11, 22, 4, 7, pal.p);
    g.fillRect(17, 22, 4, 7, pal.p);
    g.fillRect(11, 26, 4, 2, pal.s);
    g.fillRect(17, 26, 4, 2, pal.s);
    drawEyes(14, 17, 9, 2, 2, true);
    void back;
  },

  mudkip: ({ g, pal, back, drawEyes }) => {
    // Tall dorsal blue fin + orange star cheek gills + paddle tail
    g.fillPolygon([[14, 9], [16, 3], [19, 9]], pal.p);
    g.fillPolygon([[21, 20], [28, 14], [28, 24], [22, 24]], pal.a);
    g.fillEllipse(16, 21, 5.5, 4.5, pal.p);
    if (!back) g.fillEllipse(15, 22, 3.5, 2.5, pal.a);
    g.fillEllipse(15, 13, 6, 5, pal.p);
    // Orange star cheek gills
    g.fillRect(8, 12, 3, 3, pal.s);
    g.fillRect(20, 12, 3, 3, pal.s);
    g.fillRect(11, 25, 3, 4, pal.p);
    g.fillRect(17, 25, 3, 4, pal.p);
    drawEyes(12, 16, 12, 2, 2, true);
  },

  marshtomp: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[13, 9], [14, 3], [16, 8], [18, 4], [19, 9]], pal.p);
    g.fillEllipse(16, 19, 5.5, 6, pal.p);
    if (!back) g.fillEllipse(16, 20, 3.5, 4.5, pal.a);
    g.fillEllipse(16, 11, 5.5, 4.5, pal.p);
    g.fillRect(9, 10, 3, 3, pal.s);
    g.fillRect(20, 10, 3, 3, pal.s);
    g.drawLine(11, 17, 7, 20, pal.p, 2);
    g.drawLine(21, 17, 25, 20, pal.p, 2);
    g.fillRect(11, 24, 4, 5, pal.p);
    g.fillRect(17, 24, 4, 5, pal.p);
    drawEyes(13, 17, 10, 2, 2, true);
  },

  swampert: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[12, 10], [8, 4], [15, 9]], pal.p);
    g.fillPolygon([[20, 10], [24, 4], [17, 9]], pal.p);
    g.fillEllipse(16, 19, 7.5, 6.5, pal.p);
    if (!back) g.fillEllipse(16, 20, 4.5, 4.5, pal.a);
    g.fillEllipse(16, 11, 6, 4.5, pal.p);
    g.fillRect(8, 10, 3, 3, pal.s);
    g.fillRect(21, 10, 3, 3, pal.s);
    g.drawLine(9, 17, 4, 22, pal.p, 3);
    g.drawLine(23, 17, 28, 22, pal.p, 3);
    g.fillCircle(5, 23, 2, pal.s);
    g.fillCircle(27, 23, 2, pal.s);
    g.fillRect(10, 25, 4, 4, pal.p);
    g.fillRect(18, 25, 4, 4, pal.p);
    drawEyes(13, 17, 10, 2, 2, true);
  },

  poochyena: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[20, 18], [28, 12], [27, 19]], pal.s);
    g.fillEllipse(16, 20, 6.5, 4.5, pal.p);
    g.fillEllipse(12, 13, 5, 4.5, pal.p);
    g.fillPolygon([[9, 9], [8, 5], [12, 8]], pal.s);
    g.fillPolygon([[14, 9], [16, 5], [17, 9]], pal.s);
    if (!back) g.fillRect(7, 13, 4, 3, pal.s);
    g.fillRect(10, 24, 3, 4, pal.s);
    g.fillRect(18, 24, 3, 4, pal.s);
    if (!back) {
      g.fillRect(10, 11, 2, 2, pal.a);
      g.fillRect(14, 11, 2, 2, pal.a);
    }
    void drawEyes;
  },

  mightyena: ({ g, pal, back }) => {
    g.fillPolygon([[21, 17], [29, 10], [28, 18]], pal.s);
    g.fillEllipse(16, 19, 7, 5, pal.p);
    g.fillEllipse(14, 15, 6, 4.5, pal.s);
    g.fillEllipse(11, 11, 4.8, 4, pal.p);
    g.fillPolygon([[8, 8], [7, 4], [11, 7]], pal.s);
    g.fillPolygon([[13, 8], [15, 4], [16, 8]], pal.s);
    g.fillRect(10, 23, 3, 6, pal.s);
    g.fillRect(19, 23, 3, 6, pal.s);
    if (!back) {
      g.fillRect(9, 10, 2, 2, pal.a);
      g.fillRect(13, 10, 2, 2, pal.a);
    }
  },

  zigzagoon: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[20, 19], [28, 13], [26, 18], [29, 20], [22, 23]], pal.s);
    g.fillEllipse(16, 20, 6.5, 4.5, pal.p);
    g.fillRect(13, 16, 4, 4, pal.s);
    g.fillEllipse(12, 14, 5.5, 4.5, pal.p);
    g.fillPolygon([[8, 12], [11, 9], [14, 13], [16, 10]], pal.s);
    g.fillRect(10, 24, 3, 4, pal.s);
    g.fillRect(19, 24, 3, 4, pal.s);
    drawEyes(9, 13, 13, 2, 2, true);
    void back;
  },

  linoone: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[22, 18], [29, 14], [28, 21]], pal.p);
    g.fillEllipse(16, 19, 8.5, 4.5, pal.p);
    g.fillRect(9, 16, 14, 3, pal.s);
    g.fillEllipse(9, 14, 4.5, 3.8, pal.p);
    g.fillRect(8, 23, 3, 4, pal.s);
    g.fillRect(20, 23, 3, 4, pal.s);
    drawEyes(7, 10, 13, 2, 2, true);
    void back;
  },

  wurmple: ({ g, pal, back, drawEyes }) => {
    g.fillCircle(23, 22, 3.5, pal.p);
    g.fillCircle(19, 21, 4, pal.p);
    g.fillCircle(14, 19, 4.5, pal.p);
    g.fillCircle(11, 14, 4.5, pal.p);
    if (!back) g.fillRect(10, 22, 11, 2, pal.s);
    g.fillPolygon([[10, 10], [8, 6], [12, 9]], pal.a);
    g.fillPolygon([[24, 19], [28, 15], [26, 21]], pal.a);
    drawEyes(9, 12, 13, 2, 2, true);
  },

  silcoon: ({ g, pal, back }) => {
    g.fillEllipse(16, 17, 8, 7.5, pal.p);
    g.fillPolygon([[9, 13], [6, 9], [12, 11]], pal.s);
    g.fillPolygon([[23, 13], [26, 9], [20, 11]], pal.s);
    if (!back) {
      g.fillRect(11, 16, 10, 3, '#20242c');
      g.fillRect(12, 17, 2, 2, pal.a);
      g.fillRect(18, 17, 2, 2, pal.a);
    }
  },

  cascoon: ({ g, pal, back }) => {
    g.fillEllipse(16, 17, 8, 7.5, pal.p);
    g.fillPolygon([[9, 13], [6, 9], [12, 11]], pal.s);
    g.fillPolygon([[23, 13], [26, 9], [20, 11]], pal.s);
    if (!back) {
      g.fillRect(11, 16, 10, 3, '#20242c');
      g.fillRect(12, 17, 2, 2, pal.a);
      g.fillRect(18, 17, 2, 2, pal.a);
    }
  },

  beautifly: ({ g, pal, back, drawEyes }) => {
    // Stained-glass butterfly wings
    g.fillEllipse(9, 12, 6, 5.5, pal.p);
    g.fillEllipse(23, 12, 6, 5.5, pal.p);
    g.fillEllipse(10, 20, 4.5, 4, pal.p);
    g.fillEllipse(22, 20, 4.5, 4, pal.p);
    g.fillCircle(8, 11, 2, pal.a);
    g.fillCircle(24, 11, 2, pal.a);
    g.fillCircle(10, 20, 1.5, '#48a8f0');
    g.fillCircle(22, 20, 1.5, '#48a8f0');
    g.fillEllipse(16, 16, 2.2, 6, pal.s);
    drawEyes(14, 17, 11, 1, 2, false);
    void back;
  },

  dustox: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(8, 13, 6.5, 5, pal.p);
    g.fillEllipse(24, 13, 6.5, 5, pal.p);
    g.fillEllipse(9, 20, 4.5, 3.5, pal.p);
    g.fillEllipse(23, 20, 4.5, 3.5, pal.p);
    g.fillCircle(8, 13, 2, pal.a);
    g.fillCircle(24, 13, 2, pal.a);
    g.fillEllipse(16, 16, 3, 5.5, pal.s);
    g.drawLine(14, 10, 11, 5, '#d84040', 1);
    g.drawLine(18, 10, 21, 5, '#d84040', 1);
    drawEyes(14, 17, 12, 2, 2, false);
    void back;
  },

  lotad: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 20, 6.5, 5, pal.p);
    g.fillEllipse(16, 12, 9.5, 4, pal.s);
    g.fillRect(15, 9, 3, 2, pal.p);
    if (!back) g.fillRect(14, 19, 4, 2, pal.a);
    g.fillRect(11, 24, 2, 3, pal.p);
    g.fillRect(19, 24, 2, 3, pal.p);
    drawEyes(12, 18, 17, 2, 2, true);
  },

  lombre: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 19, 5.5, 6, pal.p);
    g.fillEllipse(16, 10, 8.5, 3.5, pal.s);
    if (!back) g.fillRect(13, 15, 6, 2, pal.a);
    g.drawLine(10, 18, 6, 15, pal.p, 2);
    g.drawLine(22, 18, 26, 15, pal.p, 2);
    g.fillRect(12, 25, 3, 4, pal.p);
    g.fillRect(17, 25, 3, 4, pal.p);
    drawEyes(13, 17, 13, 2, 2, true);
  },

  seedot: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 19, 6.5, 6.5, pal.s);
    g.fillEllipse(16, 12, 7.5, 4, pal.p);
    g.fillRect(15, 6, 2, 3, pal.a);
    g.fillRect(12, 25, 3, 3, pal.a);
    g.fillRect(17, 25, 3, 3, pal.a);
    drawEyes(12, 17, 18, 2, 2, true);
    void back;
  },

  nuzleaf: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[16, 8], [16, 3], [22, 5]], pal.s);
    g.fillEllipse(16, 11, 4.5, 4.5, pal.p);
    if (!back) g.fillRect(14, 12, 5, 2, pal.a);
    g.fillEllipse(16, 20, 4.5, 5, pal.p);
    g.fillRect(12, 24, 3, 5, pal.p);
    g.fillRect(17, 24, 3, 5, pal.p);
    drawEyes(13, 17, 10, 2, 2, true);
  },

  taillow: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[18, 21], [27, 25], [24, 20], [28, 17]], pal.p);
    g.fillPolygon([[12, 17], [4, 11], [13, 14]], pal.p);
    g.fillPolygon([[19, 17], [27, 11], [19, 14]], pal.p);
    g.fillEllipse(16, 17, 5, 5.5, pal.p);
    if (!back) {
      g.fillEllipse(16, 19, 3.5, 4, pal.s);
      g.fillRect(13, 12, 6, 4, pal.a);
      g.fillRect(14, 10, 4, 2, pal.a);
    }
    drawEyes(12, 17, 11, 2, 2, true);
  },

  swellow: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[17, 21], [27, 27], [22, 20], [28, 17]], pal.p);
    g.fillPolygon([[12, 16], [3, 8], [13, 12]], pal.p);
    g.fillPolygon([[20, 16], [29, 8], [19, 12]], pal.p);
    g.fillEllipse(16, 17, 5.5, 6, pal.p);
    if (!back) {
      g.fillEllipse(16, 19, 3.5, 4.5, pal.s);
      g.fillRect(13, 12, 6, 4, pal.a);
    }
    drawEyes(12, 17, 10, 2, 2, true);
  },

  wingull: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[12, 17], [3, 11], [6, 16], [13, 19]], pal.p);
    g.fillPolygon([[20, 17], [29, 11], [26, 16], [19, 19]], pal.p);
    g.fillRect(5, 13, 4, 2, pal.s);
    g.fillRect(23, 13, 4, 2, pal.s);
    g.fillEllipse(16, 18, 4.5, 4.5, pal.p);
    if (!back) g.fillRect(14, 17, 4, 2, pal.a);
    drawEyes(13, 17, 15, 2, 2, true);
  },

  pelipper: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 17, 7, 6.5, pal.p);
    g.fillPolygon([[9, 16], [4, 12], [9, 20]], pal.a);
    g.fillPolygon([[23, 16], [28, 12], [23, 20]], pal.a);
    if (!back) {
      g.fillEllipse(16, 19, 6, 4.5, pal.s);
    }
    g.fillPolygon([[14, 9], [16, 5], [18, 9]], pal.a);
    drawEyes(13, 17, 12, 2, 2, true);
  },

  ralts: ({ g, pal, back }) => {
    g.fillPolygon([[16, 14], [10, 28], [22, 28]], pal.p);
    g.fillEllipse(16, 11, 5.5, 5, pal.s);
    g.fillRect(12, 14, 8, 2, pal.p);
    g.fillPolygon([[15, 8], [16, 4], [17, 8]], pal.a);
    if (!back) g.fillRect(12, 12, 8, 2, pal.s);
  },

  kirlia: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[16, 15], [9, 28], [23, 28]], pal.p);
    g.fillEllipse(16, 10, 4.5, 4.5, pal.s);
    g.fillPolygon([[11, 10], [8, 15], [12, 14]], pal.s);
    g.fillPolygon([[21, 10], [24, 15], [20, 14]], pal.s);
    g.fillRect(10, 8, 2, 2, pal.a);
    g.fillRect(20, 8, 2, 2, pal.a);
    drawEyes(13, 17, 11, 2, 2, true);
    void back;
  },

  gardevoir: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[16, 14], [8, 29], [24, 29]], pal.p);
    g.fillEllipse(16, 17, 4, 4, pal.s);
    if (!back) g.fillPolygon([[15, 14], [17, 14], [16, 18]], pal.a);
    g.fillEllipse(16, 8, 4.5, 4.5, pal.s);
    g.fillPolygon([[11, 9], [8, 14], [13, 12]], pal.s);
    drawEyes(13, 17, 9, 2, 2, true);
  },

  surskit: ({ g, pal, back, drawEyes }) => {
    g.drawLine(13, 20, 7, 27, pal.p, 1);
    g.drawLine(14, 21, 11, 28, pal.p, 1);
    g.drawLine(18, 21, 21, 28, pal.p, 1);
    g.drawLine(19, 20, 25, 27, pal.p, 1);
    g.fillCircle(16, 16, 5.5, pal.p);
    g.fillRect(15, 8, 2, 3, pal.s);
    if (!back) {
      g.set(12, 18, pal.a);
      g.set(19, 18, pal.a);
    }
    drawEyes(13, 17, 15, 2, 2, true);
  },

  shroomish: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 20, 6.5, 5.5, pal.p);
    g.fillEllipse(16, 13, 7.5, 4.5, pal.s);
    g.fillCircle(12, 12, 1.5, pal.p);
    g.fillCircle(20, 12, 1.5, pal.p);
    if (!back) g.fillRect(14, 22, 4, 1, pal.eye);
    drawEyes(12, 18, 18, 2, 2, false);
  },

  breloom: ({ g, pal, drawEyes }) => {
    g.fillPolygon([[19, 21], [28, 18], [26, 25], [18, 25]], pal.p);
    g.fillEllipse(15, 19, 5, 6, pal.s);
    g.fillEllipse(15, 9, 7.5, 4, pal.p);
    g.fillCircle(11, 8, 1.5, pal.a);
    g.fillCircle(19, 8, 1.5, pal.a);
    g.drawLine(11, 17, 6, 19, pal.p, 2);
    g.fillCircle(6, 19, 2, pal.p);
    g.fillRect(11, 24, 3, 5, pal.p);
    g.fillRect(17, 24, 3, 5, pal.p);
    drawEyes(12, 16, 13, 2, 2, true);
  },

  slakoth: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 20, 8.5, 4.5, pal.p);
    g.fillEllipse(11, 16, 5, 4.5, pal.p);
    g.fillRect(8, 14, 6, 3, pal.s);
    if (!back) g.fillRect(9, 17, 2, 2, pal.a);
    g.fillRect(9, 24, 3, 3, pal.p);
    g.fillRect(20, 24, 3, 3, pal.p);
    drawEyes(9, 12, 15, 2, 1, false);
  },

  vigoroth: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[14, 9], [16, 3], [19, 9]], pal.s);
    g.fillEllipse(16, 17, 6, 6.5, pal.p);
    g.fillEllipse(16, 10, 4.5, 4, pal.p);
    g.drawLine(10, 15, 5, 11, pal.p, 2);
    g.drawLine(22, 15, 27, 11, pal.p, 2);
    g.fillRect(11, 23, 3, 5, pal.p);
    g.fillRect(18, 23, 3, 5, pal.p);
    drawEyes(13, 17, 9, 2, 2, true);
    void back;
  },

  nincada: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 19, 7.5, 5, pal.p);
    g.fillEllipse(16, 15, 6.5, 3, pal.s);
    g.drawLine(9, 20, 5, 24, pal.p, 2);
    g.drawLine(23, 20, 27, 24, pal.p, 2);
    drawEyes(11, 19, 17, 2, 2, false);
    void back;
  },

  whismur: ({ g, pal, back }) => {
    g.fillEllipse(11, 8, 2.5, 5, pal.p);
    g.fillEllipse(21, 8, 2.5, 5, pal.p);
    g.fillRect(10, 5, 2, 2, pal.s);
    g.fillRect(20, 5, 2, 2, pal.s);
    g.fillEllipse(16, 18, 7, 6.5, pal.p);
    if (!back) {
      g.fillRect(12, 15, 2, 3, pal.a);
      g.fillRect(11, 16, 4, 1, pal.a);
      g.fillRect(18, 15, 2, 3, pal.a);
      g.fillRect(17, 16, 4, 1, pal.a);
      g.fillCircle(16, 20, 2, '#982040');
    } else {
      g.fillCircle(16, 21, 2, pal.s);
    }
  },

  makuhita: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 18, 8, 7.5, pal.p);
    g.fillPolygon([[14, 10], [16, 5], [18, 10]], pal.p);
    if (!back) g.fillRect(12, 20, 8, 2, pal.s);
    g.fillCircle(7, 18, 3, pal.a);
    g.fillCircle(25, 18, 3, pal.a);
    g.fillRect(11, 25, 3, 3, pal.p);
    g.fillRect(18, 25, 3, 3, pal.p);
    drawEyes(12, 18, 14, 2, 1, false);
  },

  hariyama: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 16, 9, 8.5, pal.p);
    g.fillRect(8, 20, 16, 5, pal.s);
    g.fillPolygon([[9, 23], [23, 23], [25, 27], [7, 27]], pal.a);
    g.fillCircle(5, 15, 3.5, '#f8f8f8');
    g.fillCircle(27, 15, 3.5, '#f8f8f8');
    g.fillRect(10, 26, 4, 3, pal.s);
    g.fillRect(18, 26, 4, 3, pal.s);
    drawEyes(13, 18, 11, 2, 2, false);
    void back;
  },

  machop: ({ g, pal, back, drawEyes }) => {
    g.fillRect(13, 5, 1, 3, pal.s);
    g.fillRect(16, 4, 1, 4, pal.s);
    g.fillRect(19, 5, 1, 3, pal.s);
    g.fillEllipse(16, 10, 4.5, 4, pal.p);
    g.fillEllipse(16, 19, 5, 6, pal.p);
    g.drawLine(11, 16, 6, 13, pal.p, 2);
    g.drawLine(21, 16, 26, 13, pal.p, 2);
    g.fillRect(11, 24, 4, 5, pal.p);
    g.fillRect(17, 24, 4, 5, pal.p);
    drawEyes(13, 17, 9, 2, 2, true);
    void back;
  },

  meditite: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 9, 6.5, 5, pal.s);
    g.fillEllipse(16, 13, 4, 3, pal.p);
    g.fillEllipse(16, 21, 6, 5.5, pal.s);
    g.fillRect(12, 16, 8, 3, pal.p);
    g.drawLine(11, 18, 7, 22, pal.p, 2);
    g.drawLine(21, 18, 25, 22, pal.p, 2);
    drawEyes(13, 17, 12, 2, 2, true);
    void back;
  },

  abra: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[10, 9], [8, 4], [13, 7]], pal.p);
    g.fillPolygon([[22, 9], [24, 4], [19, 7]], pal.p);
    g.fillEllipse(16, 11, 5, 4.5, pal.p);
    g.fillEllipse(16, 20, 5.5, 5.5, pal.p);
    g.fillRect(11, 15, 10, 4, pal.s);
    g.fillPolygon([[20, 22], [28, 17], [26, 24]], pal.p);
    drawEyes(13, 17, 11, 2, 1, false);
    void back;
  },

  kadabra: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[10, 9], [7, 3], [13, 7]], pal.p);
    g.fillPolygon([[22, 9], [25, 3], [19, 7]], pal.p);
    g.fillEllipse(16, 10, 5, 4.5, pal.p);
    if (!back) g.set(16, 8, pal.a);
    g.fillEllipse(16, 19, 5, 6, pal.p);
    g.fillRect(12, 15, 8, 4, pal.s);
    g.drawLine(10, 17, 5, 13, pal.p, 2);
    g.drawLine(5, 13, 4, 7, '#d8e4f0', 1);
    g.fillPolygon([[20, 21], [29, 17], [28, 25], [20, 26]], pal.p);
    drawEyes(13, 17, 10, 2, 2, true);
  },

  geodude: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 16, 6.5, 6, pal.p);
    g.drawLine(10, 15, 4, 12, pal.p, 3);
    g.fillCircle(4, 11, 2.5, pal.s);
    g.drawLine(22, 15, 28, 12, pal.p, 3);
    g.fillCircle(28, 11, 2.5, pal.s);
    drawEyes(12, 18, 14, 2, 2, true);
    void back;
  },

  graveler: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 16, 8.5, 8, pal.p);
    g.drawLine(8, 13, 3, 10, pal.p, 2);
    g.drawLine(24, 13, 29, 10, pal.p, 2);
    g.drawLine(8, 19, 4, 22, pal.s, 2);
    g.drawLine(24, 19, 28, 22, pal.s, 2);
    g.fillRect(11, 23, 3, 4, pal.p);
    g.fillRect(18, 23, 3, 4, pal.p);
    drawEyes(12, 18, 13, 2, 2, true);
    void back;
  },

  nosepass: ({ g, pal, back, drawEyes }) => {
    g.fillRect(10, 7, 12, 18, pal.p);
    g.fillRect(8, 15, 3, 5, pal.p);
    g.fillRect(21, 15, 3, 5, pal.p);
    if (!back) {
      g.fillPolygon([[16, 11], [13, 19], [19, 19]], pal.s);
    }
    g.fillRect(11, 25, 4, 3, pal.a);
    g.fillRect(17, 25, 4, 3, pal.a);
    drawEyes(12, 18, 10, 2, 2, true);
  },

  skitty: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[10, 9], [8, 4], [13, 7]], pal.p);
    g.fillPolygon([[22, 9], [24, 4], [19, 7]], pal.p);
    g.fillEllipse(16, 13, 6, 5, pal.p);
    if (!back) g.fillEllipse(16, 14, 4, 3, pal.s);
    g.fillEllipse(16, 22, 5, 4.5, pal.p);
    g.fillPolygon([[20, 22], [28, 14], [28, 19]], pal.p);
    g.fillCircle(28, 14, 2, pal.s);
    drawEyes(12, 18, 12, 2, 1, false);
  },

  zubat: ({ g, pal, back }) => {
    g.fillPolygon([[11, 14], [2, 8], [4, 18], [11, 18]], pal.p);
    g.fillPolygon([[21, 14], [30, 8], [28, 18], [21, 18]], pal.p);
    g.fillPolygon([[10, 15], [4, 11], [6, 17]], pal.s);
    g.fillPolygon([[22, 15], [28, 11], [26, 17]], pal.s);
    g.fillEllipse(16, 15, 4.5, 5, pal.p);
    g.fillPolygon([[13, 10], [11, 5], [15, 9]], pal.p);
    g.fillPolygon([[19, 10], [21, 5], [17, 9]], pal.p);
    g.drawLine(14, 20, 12, 27, pal.p, 1);
    g.drawLine(18, 20, 20, 27, pal.p, 1);
    if (!back) {
      g.fillRect(14, 16, 4, 2, '#982040');
      g.set(14, 16, pal.a);
      g.set(17, 16, pal.a);
    }
  },

  golbat: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[10, 13], [2, 6], [4, 19], [10, 19]], pal.p);
    g.fillPolygon([[22, 13], [30, 6], [28, 19], [22, 19]], pal.p);
    g.fillPolygon([[9, 14], [4, 9], [6, 17]], pal.s);
    g.fillPolygon([[23, 14], [28, 9], [26, 17]], pal.s);
    g.fillEllipse(16, 16, 6, 7, pal.p);
    if (!back) {
      g.fillRect(12, 16, 8, 5, '#881838');
      g.set(12, 16, pal.a);
      g.set(19, 16, pal.a);
      g.set(12, 20, pal.a);
      g.set(19, 20, pal.a);
    }
    drawEyes(12, 18, 11, 2, 2, true);
  },

  aron: ({ g, pal, back }) => {
    g.fillEllipse(16, 20, 6.5, 5, pal.s);
    g.fillEllipse(14, 14, 6.5, 5.5, pal.p);
    g.fillRect(10, 24, 3, 4, pal.s);
    g.fillRect(18, 24, 3, 4, pal.s);
    if (!back) {
      g.fillRect(10, 13, 2, 2, pal.a);
      g.fillRect(15, 13, 2, 2, pal.a);
    }
  },

  sableye: ({ g, pal, back }) => {
    g.fillPolygon([[10, 9], [5, 5], [9, 12]], pal.p);
    g.fillPolygon([[22, 9], [27, 5], [23, 12]], pal.p);
    g.fillEllipse(16, 11, 5.5, 4.5, pal.p);
    g.fillEllipse(16, 20, 5, 5.5, pal.p);
    g.drawLine(11, 17, 7, 21, pal.p, 2);
    g.drawLine(21, 17, 25, 21, pal.p, 2);
    g.fillRect(11, 25, 3, 4, pal.p);
    g.fillRect(18, 25, 3, 4, pal.p);
    if (!back) {
      g.fillRect(12, 10, 3, 3, pal.s);
      g.fillRect(17, 10, 3, 3, pal.s);
      g.fillRect(15, 18, 2, 2, pal.a);
    } else {
      g.fillRect(15, 18, 2, 2, pal.s);
    }
  },

  mawile: ({ g, pal, back, drawEyes }) => {
    // Giant curved steel jaw attached behind head
    g.fillPolygon([[17, 9], [28, 5], [30, 14], [23, 18], [17, 14]], pal.a);
    g.fillRect(25, 10, 2, 2, '#ffffff');
    g.fillRect(25, 14, 2, 2, '#ffffff');
    g.fillEllipse(12, 12, 4.5, 4.5, pal.p);
    g.fillPolygon([[12, 16], [7, 26], [17, 26]], pal.s);
    g.fillRect(9, 25, 2, 4, pal.p);
    g.fillRect(13, 25, 2, 4, pal.p);
    drawEyes(10, 14, 11, 2, 2, true);
    void back;
  },

  electrike: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[12, 9], [16, 4], [18, 10]], pal.s);
    g.fillEllipse(16, 19, 6.5, 4.5, pal.p);
    g.fillEllipse(12, 13, 5, 4.5, pal.p);
    g.fillRect(9, 10, 6, 2, pal.s);
    g.fillRect(10, 23, 3, 5, pal.p);
    g.fillRect(19, 23, 3, 5, pal.p);
    drawEyes(10, 14, 13, 2, 2, true);
    void back;
  },

  manectric: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[12, 10], [8, 3], [14, 7], [17, 2], [20, 8]], pal.s);
    g.fillEllipse(16, 19, 7, 5, pal.p);
    g.fillEllipse(12, 13, 5, 4, pal.p);
    g.fillRect(9, 10, 5, 3, pal.s);
    g.fillRect(10, 24, 3, 5, pal.p);
    g.fillRect(19, 24, 3, 5, pal.p);
    drawEyes(10, 14, 12, 2, 2, true);
    void back;
  },

  plusle: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(11, 7, 2.2, 5, pal.s);
    g.fillEllipse(21, 7, 2.2, 5, pal.s);
    g.fillEllipse(16, 14, 5, 4.5, pal.p);
    g.fillEllipse(16, 22, 4.5, 4.5, pal.p);
    if (!back) {
      g.fillCircle(11, 15, 1.5, pal.s);
      g.fillCircle(21, 15, 1.5, pal.s);
    }
    g.fillRect(22, 21, 5, 1, pal.s);
    g.fillRect(24, 19, 1, 5, pal.s);
    drawEyes(13, 17, 13, 2, 2, false);
  },

  minun: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(11, 7, 2.2, 5, pal.s);
    g.fillEllipse(21, 7, 2.2, 5, pal.s);
    g.fillEllipse(16, 14, 5, 4.5, pal.p);
    g.fillEllipse(16, 22, 4.5, 4.5, pal.p);
    if (!back) {
      g.fillCircle(11, 15, 1.5, pal.s);
      g.fillCircle(21, 15, 1.5, pal.s);
    }
    g.fillRect(22, 21, 5, 1, pal.s);
    drawEyes(13, 17, 13, 2, 2, false);
  },

  voltorb: ({ g, pal, back, drawEyes }) => {
    for (let y = 7; y <= 24; y++) {
      for (let x = 7; x <= 24; x++) {
        const dx = x + 0.5 - 16;
        const dy = y + 0.5 - 16;
        if (dx * dx + dy * dy <= 76) {
          g.set(x, y, y < 16 ? pal.p : pal.s);
        }
      }
    }
    g.fillRect(8, 15, 16, 1, pal.a);
    drawEyes(11, 18, 12, 3, 2, true);
    void back;
  },

  magnemite: ({ g, pal, back }) => {
    // Horseshoe magnets left & right
    g.fillRect(5, 11, 5, 2, pal.s);
    g.fillRect(5, 19, 5, 2, pal.a);
    g.fillRect(4, 12, 2, 8, pal.p);
    g.fillRect(22, 11, 5, 2, pal.a);
    g.fillRect(22, 19, 5, 2, pal.s);
    g.fillRect(26, 12, 2, 8, pal.p);
    g.fillRect(15, 6, 2, 4, pal.p);
    g.fillRect(13, 6, 6, 2, pal.p);
    g.fillCircle(16, 16, 6, pal.p);
    if (!back) {
      g.fillCircle(16, 16, 2.5, '#ffffff');
      g.fillRect(15, 15, 2, 2, '#182028');
    }
  },

  magneton: ({ g, pal, back }) => {
    g.fillCircle(16, 11, 4.8, pal.p);
    g.fillCircle(10, 21, 4.5, pal.p);
    g.fillCircle(22, 21, 4.5, pal.p);
    g.fillRect(4, 19, 3, 4, pal.s);
    g.fillRect(25, 19, 3, 4, pal.a);
    if (!back) {
      g.fillCircle(16, 11, 1.8, '#ffffff');
      g.set(16, 11, '#182028');
      g.fillCircle(10, 21, 1.6, '#ffffff');
      g.set(10, 21, '#182028');
      g.fillCircle(22, 21, 1.6, '#ffffff');
      g.set(22, 21, '#182028');
    }
  },

  gulpin: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[15, 8], [16, 3], [19, 8]], pal.s);
    g.fillEllipse(16, 18, 8, 7.5, pal.p);
    if (!back) g.fillRect(14, 18, 4, 2, pal.a);
    drawEyes(12, 18, 14, 2, 2, false);
  },

  carvanha: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[15, 8], [16, 3], [19, 8]], pal.p);
    g.fillCircle(16, 16, 7.5, pal.p);
    g.fillRect(9, 17, 14, 7, pal.s);
    g.fillPolygon([[23, 15], [29, 10], [27, 16], [29, 22], [23, 18]], pal.p);
    if (!back) {
      g.fillRect(15, 10, 2, 2, pal.a);
      g.fillRect(11, 18, 10, 3, '#ffffff');
    }
    drawEyes(11, 19, 13, 2, 2, true);
  },

  numel: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(17, 13, 4.5, 5, pal.s);
    g.fillEllipse(16, 20, 7.5, 5, pal.p);
    g.fillEllipse(9, 17, 4.5, 4, pal.p);
    g.fillRect(10, 24, 3, 4, pal.p);
    g.fillRect(19, 24, 3, 4, pal.p);
    drawEyes(7, 10, 16, 2, 2, false);
    void back;
  },

  spinda: ({ g, pal, back, drawEyes }) => {
    // Tall bunny-like spotted ears
    g.fillEllipse(11, 7, 2.5, 5, pal.p);
    g.fillEllipse(21, 7, 2.5, 5, pal.p);
    g.fillCircle(11, 6, 1.5, pal.s);
    g.fillCircle(21, 6, 1.5, pal.s);
    // Round head & chubby panda torso
    g.fillEllipse(16, 12, 6, 5, pal.p);
    g.fillEllipse(16, 21, 5.5, 5.5, pal.p);
    if (!back) {
      // Signature red swirl spots on face & belly
      g.fillCircle(12, 11, 1.6, pal.s);
      g.fillCircle(19, 14, 1.5, pal.s);
      g.fillCircle(16, 21, 1.8, pal.s);
    } else {
      g.fillCircle(14, 20, 1.8, pal.s);
      g.fillCircle(18, 12, 1.5, pal.s);
    }
    g.drawLine(10, 19, 6, 16, pal.p, 2);
    g.drawLine(22, 19, 26, 21, pal.p, 2);
    g.fillRect(11, 26, 3, 3, pal.p);
    g.fillRect(18, 26, 3, 3, pal.p);
    drawEyes(12, 18, 11, 2, 2, false);
  },

  magikarp: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[15, 9], [14, 4], [18, 6], [19, 9]], pal.s);
    g.fillPolygon([[22, 16], [29, 10], [27, 16], [29, 22], [22, 18]], pal.a);
    g.fillEllipse(15, 17, 7, 5.5, pal.p);
    if (!back) {
      g.drawLine(10, 19, 6, 24, pal.s, 1);
      g.drawLine(14, 20, 12, 25, pal.s, 1);
    }
    drawEyes(10, 14, 15, 2, 2, true);
  },

  gyarados: ({ g, pal, back, drawEyes }) => {
    // Coiled sea dragon with golden horn crest & red fins
    g.fillPolygon([[11, 8], [8, 3], [14, 6], [17, 2], [18, 8]], pal.a);
    g.fillEllipse(13, 11, 5, 4.5, pal.p);
    g.fillPolygon([[12, 15], [16, 25], [24, 26], [27, 17], [22, 15]], pal.p);
    g.fillRect(14, 17, 4, 8, pal.s);
    g.fillPolygon([[24, 14], [29, 9], [28, 16]], pal.s);
    drawEyes(10, 14, 10, 2, 2, true);
    void back;
  },

  tentacool: ({ g, pal, back }) => {
    g.fillEllipse(16, 11, 6, 6, pal.p);
    g.fillCircle(12, 11, 2.2, pal.s);
    g.fillCircle(20, 11, 2.2, pal.s);
    g.fillCircle(16, 8, 1.8, pal.s);
    g.drawLine(12, 17, 9, 28, pal.a, 2);
    g.drawLine(16, 17, 16, 28, pal.a, 2);
    g.drawLine(20, 17, 23, 28, pal.a, 2);
    if (!back) {
      g.fillRect(14, 14, 4, 2, '#182028');
    }
  },

  marill: ({ g, pal, back, drawEyes }) => {
    g.fillCircle(10, 10, 3, pal.p);
    g.fillCircle(22, 10, 3, pal.p);
    g.fillCircle(10, 10, 1.5, pal.a);
    g.fillCircle(22, 10, 1.5, pal.a);
    g.fillCircle(16, 18, 6.5, pal.p);
    if (!back) g.fillEllipse(16, 21, 4.5, 2.5, pal.s);
    g.drawLine(22, 20, 27, 15, '#242830', 1);
    g.fillCircle(27, 14, 2.2, pal.p);
    drawEyes(12, 18, 16, 2, 2, true);
  },

  azumarill: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(12, 7, 2, 5, pal.p);
    g.fillEllipse(20, 7, 2, 5, pal.p);
    g.fillEllipse(16, 18, 6.5, 7, pal.p);
    if (!back) g.fillEllipse(16, 21, 4.5, 3.5, pal.s);
    g.drawLine(22, 21, 28, 16, '#242830', 1);
    g.fillCircle(28, 15, 2.2, pal.p);
    drawEyes(13, 17, 14, 2, 2, true);
  },

  slugma: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 22, 8, 4.5, pal.p);
    g.fillEllipse(14, 15, 5, 5.5, pal.p);
    g.fillCircle(12, 8, 2, pal.p);
    g.fillCircle(16, 9, 2, pal.p);
    if (!back) {
      g.fillCircle(12, 14, 2.2, pal.s);
      g.fillCircle(16, 14, 2.2, pal.s);
      g.set(12, 14, pal.eye);
      g.set(16, 14, pal.eye);
    }
    void drawEyes;
  },

  oddish: ({ g, pal, back, drawEyes }) => {
    g.fillPolygon([[15, 13], [8, 5], [13, 12]], pal.s);
    g.fillPolygon([[16, 13], [16, 3], [18, 12]], pal.s);
    g.fillPolygon([[17, 13], [24, 5], [19, 12]], pal.s);
    g.fillEllipse(16, 19, 6, 5.5, pal.p);
    g.fillRect(12, 24, 3, 4, pal.p);
    g.fillRect(17, 24, 3, 4, pal.p);
    if (!back) {
      g.fillRect(13, 18, 2, 2, pal.a);
      g.fillRect(17, 18, 2, 2, pal.a);
    }
    void drawEyes;
  },

  gloom: ({ g, pal, back, drawEyes }) => {
    g.fillEllipse(16, 10, 7, 4, pal.s);
    g.fillCircle(12, 9, 1.5, pal.a);
    g.fillCircle(19, 9, 1.5, pal.a);
    g.fillEllipse(16, 19, 5.5, 5.5, pal.p);
    g.fillRect(12, 24, 3, 4, pal.p);
    g.fillRect(17, 24, 3, 4, pal.p);
    if (!back) g.fillRect(14, 20, 4, 2, '#d84050');
    drawEyes(12, 18, 17, 2, 1, false);
  },

  rayquaza: ({ g, pal, back, drawEyes }) => {
    // Legendary coiled sky serpent with golden rings, delta horns & crimson jaw
    g.fillPolygon([[18, 25], [28, 20], [29, 11], [23, 12], [24, 21]], pal.p);
    g.fillEllipse(17, 23, 6.5, 4, pal.p);
    g.fillEllipse(11, 18, 5, 4.5, pal.p);
    // Iconic golden rings along body coils
    g.fillRect(10, 17, 2, 3, pal.s);
    g.fillRect(16, 22, 2, 3, pal.s);
    g.fillRect(25, 16, 2, 3, pal.s);
    // Dragon head & delta horns
    g.fillPolygon([[10, 8], [4, 4], [11, 6]], pal.p);
    g.fillPolygon([[16, 7], [21, 3], [17, 8]], pal.p);
    g.fillEllipse(12, 10, 5.5, 4, pal.p);
    if (!back) {
      g.fillRect(8, 12, 6, 2, pal.a);
      g.fillRect(9, 8, 2, 2, pal.s);
      g.fillRect(13, 8, 2, 2, pal.s);
    }
    void drawEyes;
  },
};

function synthesizeProcedural(
  shape: NonNullable<SpeciesVisualHint['bodyShape']>,
  c: DrawCtx,
): void {
  const { g, pal, back, drawEyes } = c;
  switch (shape) {
    case 'bird': {
      g.fillPolygon([[11, 15], [3, 9], [6, 18], [12, 18]], pal.p);
      g.fillPolygon([[21, 15], [29, 9], [26, 18], [20, 18]], pal.p);
      g.fillEllipse(16, 16, 5, 6, pal.p);
      if (!back) g.fillEllipse(16, 18, 3, 4, pal.s);
      g.fillPolygon([[15, 13], [17, 13], [16, 16]], pal.a);
      drawEyes(13, 17, 11, 2, 2, true);
      break;
    }
    case 'winged': {
      g.fillPolygon([[12, 14], [2, 6], [4, 17], [11, 18]], pal.s);
      g.fillPolygon([[20, 14], [30, 6], [28, 17], [21, 18]], pal.s);
      g.fillEllipse(16, 17, 4.5, 5.5, pal.p);
      g.fillPolygon([[13, 11], [11, 5], [15, 10]], pal.a);
      g.fillPolygon([[19, 11], [21, 5], [17, 10]], pal.a);
      drawEyes(13, 17, 13, 2, 2, true);
      break;
    }
    case 'serpent': {
      g.fillEllipse(18, 23, 7, 4, pal.p);
      g.fillEllipse(14, 17, 5, 4, pal.p);
      g.fillEllipse(12, 11, 4.5, 4, pal.p);
      g.fillRect(14, 16, 2, 4, pal.s);
      g.fillPolygon([[11, 7], [13, 3], [15, 7]], pal.a);
      drawEyes(10, 13, 10, 2, 2, true);
      break;
    }
    case 'fish': {
      g.fillPolygon([[22, 16], [29, 10], [27, 16], [29, 22], [22, 18]], pal.s);
      g.fillPolygon([[14, 10], [17, 5], [19, 10]], pal.a);
      g.fillEllipse(15, 16, 7.5, 5.5, pal.p);
      drawEyes(10, 14, 14, 2, 2, true);
      break;
    }
    case 'bug': {
      g.drawLine(13, 9, 10, 4, pal.a, 1);
      g.drawLine(19, 9, 22, 4, pal.a, 1);
      g.fillEllipse(16, 14, 5.5, 4.5, pal.p);
      g.fillEllipse(16, 21, 6, 5, pal.s);
      g.drawLine(10, 19, 6, 22, pal.p, 1);
      g.drawLine(22, 19, 26, 22, pal.p, 1);
      drawEyes(12, 18, 13, 2, 2, true);
      break;
    }
    case 'quadruped': {
      g.fillPolygon([[21, 18], [28, 12], [26, 20]], pal.s);
      g.fillEllipse(17, 19, 6.5, 4.5, pal.p);
      g.fillEllipse(12, 13, 5, 4.5, pal.p);
      g.fillPolygon([[9, 9], [8, 4], [12, 8]], pal.a);
      g.fillPolygon([[14, 9], [16, 4], [17, 9]], pal.a);
      g.fillRect(11, 23, 3, 5, pal.p);
      g.fillRect(19, 23, 3, 5, pal.p);
      drawEyes(9, 13, 12, 2, 2, true);
      break;
    }
    case 'blob': {
      g.fillEllipse(16, 18, 8, 7, pal.p);
      g.fillEllipse(16, 13, 5, 3, pal.s);
      drawEyes(12, 18, 16, 2, 2, true);
      break;
    }
    case 'humanoid': {
      g.fillEllipse(16, 8, 4, 4, pal.p);
      g.fillRect(10, 13, 12, 3, pal.s);
      g.fillPolygon([[12, 15], [20, 15], [22, 27], [10, 27]], pal.p);
      if (!back) g.fillRect(14, 16, 4, 6, pal.a);
      g.drawLine(10, 14, 6, 20, pal.p, 2);
      g.drawLine(22, 14, 26, 20, pal.p, 2);
      g.fillRect(12, 26, 3, 4, pal.s);
      g.fillRect(17, 26, 3, 4, pal.s);
      drawEyes(13, 17, 8, 2, 2, true);
      break;
    }
    case 'biped':
    default: {
      g.fillPolygon([[19, 22], [27, 17], [25, 25], [18, 25]], pal.p);
      g.fillEllipse(15, 10, 5, 4.5, pal.p);
      g.fillEllipse(15, 19, 5.5, 6, pal.p);
      if (!back) g.fillEllipse(14, 19, 3.2, 4, pal.s);
      g.fillPolygon([[14, 6], [15, 2], [17, 6]], pal.a);
      g.drawLine(10, 16, 6, 20, pal.p, 2);
      g.drawLine(20, 16, 24, 20, pal.p, 2);
      g.fillRect(11, 24, 3, 5, pal.p);
      g.fillRect(17, 24, 3, 5, pal.p);
      drawEyes(12, 16, 9, 2, 2, true);
      break;
    }
  }
}

function inferBodyShape(speciesId: string, hint?: SpeciesVisualHint, types?: readonly PokemonType[]): NonNullable<SpeciesVisualHint['bodyShape']> {
  if (hint?.bodyShape) return hint.bodyShape;
  const text = `${speciesId} ${hint?.visualHint ?? ''}`.toLowerCase();
  if (text.includes('dragon') || text.includes('serpent') || text.includes('snake')) return 'serpent';
  if (types?.includes('flying')) return 'bird';
  if (types?.includes('bug')) return 'bug';
  if (types?.includes('water') && !types?.includes('ground')) return 'fish';
  return 'biped';
}

/**
 * Compiles and caches recognizable GBA pixel-art Pokémon front/back sprites (with shiny variants),
 * trainer battle sprites, and Poké Ball animation sprites.
 */
export class PokemonSpriteRenderer {
  private readonly cache = new Map<string, CompiledSprite>();

  getPokemonSprite(
    speciesOrRequest: string | SpeciesData | PokemonSpriteRequest,
    options: {
      view?: 'front' | 'back';
      shiny?: boolean;
      visualHint?: SpeciesVisualHint;
      types?: readonly PokemonType[];
    } = {},
  ): CompiledSprite {
    let speciesId: string;
    let view: 'front' | 'back' = options.view ?? 'front';
    let shiny = Boolean(options.shiny);
    let visualHint = options.visualHint;
    let types = options.types;

    if (typeof speciesOrRequest === 'string') {
      speciesId = speciesOrRequest;
    } else if ('dexNumber' in speciesOrRequest) {
      speciesId = speciesOrRequest.id;
      visualHint = visualHint ?? speciesOrRequest.palette;
      types = types ?? speciesOrRequest.types;
    } else {
      speciesId = speciesOrRequest.speciesId;
      view = speciesOrRequest.view ?? view;
      shiny = speciesOrRequest.shiny ?? shiny;
      visualHint = speciesOrRequest.visualHint ?? visualHint;
      types = speciesOrRequest.types ?? types;
    }

    const key = speciesId.trim().toLowerCase();
    const hintKey = visualHint
      ? `${visualHint.primary}_${visualHint.secondary}_${visualHint.accent}_${visualHint.bodyShape ?? ''}`
      : (types?.join('_') ?? '');
    const cacheKey = `${key}:${view}:${shiny ? 'shiny' : 'norm'}:${hintKey}`;

    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const pal = buildResolvedPalette(key, shiny, visualHint, types);
    const ctx = makeDrawCtx(pal, view === 'back');
    const custom = CUSTOM_PAINTERS[key];
    if (custom) {
      custom(ctx);
    } else {
      const shape = inferBodyShape(key, visualHint, types);
      synthesizeProcedural(shape, ctx);
    }
    const compiled = ctx.finish();
    this.cache.set(cacheKey, compiled);
    return compiled;
  }

  drawPokemon(
    ctx: CanvasRenderingContext2D,
    speciesOrRequest: string | SpeciesData | PokemonSpriteRequest,
    x: number,
    y: number,
    options: PokemonDrawOptions & { animFrame?: number } = {},
  ): void {
    const speciesId =
      typeof speciesOrRequest === 'string'
        ? speciesOrRequest
        : 'dexNumber' in speciesOrRequest
          ? speciesOrRequest.id
          : speciesOrRequest.speciesId;
    const key = speciesId.trim().toLowerCase();
    const view =
      options.view ??
      (typeof speciesOrRequest === 'object' && !('dexNumber' in speciesOrRequest)
        ? speciesOrRequest.view
        : undefined) ??
      'front';
    const shiny =
      options.shiny ??
      (typeof speciesOrRequest === 'object' && !('dexNumber' in speciesOrRequest)
        ? speciesOrRequest.shiny
        : undefined) ??
      false;

    if (canDrawEmeraldImage(ctx) && !options.tintColor) {
      const variant =
        view === 'back'
          ? shiny
            ? 'back_shiny'
            : 'back'
          : shiny
            ? 'front_shiny'
            : 'front';
      const img = getPokemonEmeraldSprite(key, variant);
      if (img) {
        const scale = Math.max(1, Math.round(options.scale ?? 1));
        const destSize = 32 * scale;
        const srcFrameH = view === 'front' && img.height >= 128 ? 64 : img.height;
        const frameIdx =
          view === 'front' && img.height >= 128 ? ((options.animFrame ?? 0) & 1) : 0;
        const clipBottom = Math.max(0, Math.floor(options.clipBottomRows ?? 0));
        const visibleRatio = Math.max(0, 1 - clipBottom / 32);
        const srcDrawH = Math.max(0, Math.round(srcFrameH * visibleRatio));
        const destDrawH = Math.max(0, Math.round(destSize * visibleRatio));

        if (srcDrawH > 0 && destDrawH > 0) {
          const prevAlpha = ctx.globalAlpha;
          if (options.alpha !== undefined && options.alpha < 1) {
            ctx.globalAlpha = Math.max(0, Math.min(1, options.alpha)) * prevAlpha;
          }
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            img,
            0,
            frameIdx * 64,
            img.width,
            srcDrawH,
            Math.round(x),
            Math.round(y),
            destSize,
            destDrawH,
          );
          if (options.alpha !== undefined && options.alpha < 1) {
            ctx.globalAlpha = prevAlpha;
          }
        }
        return;
      }
    }

    const sprite = this.getPokemonSprite(speciesOrRequest, {
      view: options.view,
      shiny: options.shiny,
      visualHint: options.visualHint,
      types: options.types,
    });
    drawCompiledSprite(ctx, sprite, x, y, options);
  }

  getTrainerSprite(trainerKey: string, options: { back?: boolean } = {}): CompiledSprite {
    return getTrainerBattleSprite(trainerKey, options);
  }

  drawTrainer(
    ctx: CanvasRenderingContext2D,
    trainerKey: string,
    x: number,
    y: number,
    options: DrawSpriteOptions & { back?: boolean } = {},
  ): void {
    if (canDrawEmeraldImage(ctx) && !options.back && !options.tintColor) {
      const k = trainerKey.trim().toLowerCase();
      const mapped = k.includes('roxanne')
        ? 'roxanne'
        : k.includes('brawly')
          ? 'brawly'
          : k.includes('wattson')
            ? 'wattson'
            : k.includes('flannery')
              ? 'flannery'
              : k.includes('norman')
                ? 'norman'
                : k.includes('winona')
                  ? 'winona'
                  : k.includes('tate') || k.includes('liza')
                    ? 'tate_liza'
                    : k.includes('juan')
                      ? 'juan'
                      : k.includes('sidney')
                        ? 'sidney'
                        : k.includes('phoebe')
                          ? 'phoebe'
                          : k.includes('glacia')
                            ? 'glacia'
                            : k.includes('drake')
                              ? 'drake'
                              : k.includes('wallace')
                                ? 'wallace'
                                : k.includes('maxie')
                                  ? 'maxie'
                                  : k.includes('archie')
                                    ? 'archie'
                                    : k.includes('aqua_admin') || k.includes('matt') || k.includes('shelly')
                                      ? 'aqua_admin'
                                      : k.includes('anabel')
                                        ? 'anabel'
                                        : k.includes('dragon_tamer')
                                          ? 'dragon_tamer'
                                          : k.includes('ruin_maniac')
                                            ? 'ruin_maniac'
                                            : k.includes('magma_admin') || k.includes('tabitha')
                                              ? 'magma_admin'
                                              : k.includes('magma')
                                                ? 'magma_grunt'
                                                : k.includes('aqua')
                                                  ? 'aqua_grunt'
                                        : k.includes('wally')
                                          ? 'wally'
                                          : k.includes('birch')
                                            ? 'birch'
                                            : k.includes('may') || k === 'rival' || k === 'rival_girl'
                                              ? 'may'
                                              : k.includes('brendan') || k === 'rival_boy'
                                                ? 'brendan'
                                                : k.includes('swimmer_f')
                                                  ? 'swimmer_f'
                                                  : k.includes('swimmer')
                                                    ? 'swimmer'
                                                    : k.includes('tuber')
                                                      ? 'tuber'
                                                      : k.includes('cooltrainer_f')
                                                        ? 'cooltrainer_f'
                                                        : k.includes('cooltrainer')
                                                          ? 'cooltrainer'
                                                          : k.includes('camper')
                                                            ? 'camper'
                                                            : k.includes('picnicker')
                                                              ? 'picnicker'
                                                              : k.includes('ninja')
                                                                ? 'ninja_boy'
                                                                : k.includes('psychic')
                                                                  ? 'psychic'
                                                                  : k.includes('hex')
                                                                    ? 'hex_maniac'
                                                                    : k.includes('black_belt')
                                                                      ? 'black_belt'
                                                                      : k.includes('beauty')
                                                                        ? 'beauty'
                                                                        : k.includes('aroma')
                                                                          ? 'aroma_lady'
                                                                          : k.includes('bird')
                                                                            ? 'bird_keeper'
                                                                            : k.includes('collector')
                                                                              ? 'collector'
                                                                              : k === 'lady'
                                                                                ? 'lady'
                                                                                : k.includes('scientist')
                                                                                  ? 'scientist'
                                                                                  : k.includes('bug')
                                                                                    ? 'bug_catcher'
                                                                                    : k.includes('lass')
                                                                                      ? 'lass'
                                                                                      : k.includes('hiker')
                                                                                        ? 'hiker'
                                                                                        : k.includes('gentleman')
                                                                                          ? 'gentleman'
                                                                                          : k.includes('sailor')
                                                                                            ? 'sailor'
                                                                                            : k.includes('steven')
                                                                                              ? 'steven'
                                                                                              : k.includes('fisherman')
                                                                                                ? 'fisherman'
                                                                                                : k.includes('twin')
                                                                                                  ? 'twin'
                                                                                                  : 'youngster';
      const img = mapped ? getEmeraldAsset(`trainers/${mapped}.png`) : null;
      if (img) {
        const scale = Math.max(1, Math.round(options.scale ?? 1));
        const destSize = 32 * scale;
        const clipBottom = Math.max(0, Math.floor(options.clipBottomRows ?? 0));
        const visibleRatio = Math.max(0, 1 - clipBottom / 32);
        const srcDrawH = Math.max(0, Math.round(img.height * visibleRatio));
        const destDrawH = Math.max(0, Math.round(destSize * visibleRatio));
        if (srcDrawH > 0 && destDrawH > 0) {
          const prevAlpha = ctx.globalAlpha;
          if (options.alpha !== undefined && options.alpha < 1) {
            ctx.globalAlpha = Math.max(0, Math.min(1, options.alpha)) * prevAlpha;
          }
          ctx.imageSmoothingEnabled = false;
          const dx = Math.round(x);
          const dy = Math.round(y);
          if (options.flipX) {
            ctx.save();
            ctx.translate(dx + destSize, dy);
            ctx.scale(-1, 1);
            ctx.drawImage(img, 0, 0, img.width, srcDrawH, 0, 0, destSize, destDrawH);
            ctx.restore();
          } else {
            ctx.drawImage(img, 0, 0, img.width, srcDrawH, dx, dy, destSize, destDrawH);
          }
          if (options.alpha !== undefined && options.alpha < 1) {
            ctx.globalAlpha = prevAlpha;
          }
        }
        return;
      }
    }
    drawTrainerBattleSprite(ctx, trainerKey, x, y, options);
  }

  getPokeballSprite(ballId = 'poke_ball', frame: PokeballFrame = 'closed'): CompiledSprite {
    return getPokeballSprite(ballId, frame);
  }

  drawPokeball(
    ctx: CanvasRenderingContext2D,
    ballId: string,
    x: number,
    y: number,
    options: DrawSpriteOptions & { frame?: PokeballFrame } = {},
  ): void {
    drawPokeballSprite(ctx, ballId, x, y, options);
  }
}

export {
  drawPokeballSprite,
  drawTrainerBattleSprite,
  getPokeballSprite,
  getTrainerBattleSprite,
  type PokeballFrame,
};
