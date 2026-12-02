import {
  GBA_WIDTH,
  type PokemonType,
  type SpeciesData,
  type SpeciesVisualHint,
  type WeatherType,
} from '../types';
import { canDrawEmeraldImage, getEmeraldAsset } from './emeraldAssets';
import { drawWeatherOverlay } from './overworldRenderer';
import { hexWithAlpha } from './pixelCanvas';
import { PokemonSpriteRenderer, type PokeballFrame } from './pokemonSprites';

export type BattleBackgroundKind =
  | 'grass'
  | 'tall_grass'
  | 'long_grass'
  | 'sand'
  | 'water'
  | 'underwater'
  | 'cave'
  | 'rock'
  | 'gym'
  | 'gym_leader'
  | 'indoor'
  | 'stadium_sidney'
  | 'stadium_phoebe'
  | 'stadium_glacia'
  | 'stadium_drake'
  | 'stadium_wallace'
  | 'stadium_magma'
  | 'stadium_aqua'
  | 'sky_pillar';

export type AttackEffectKind =
  | 'slash'
  | 'fire'
  | 'water'
  | 'ice'
  | 'grass'
  | 'bug'
  | 'electric'
  | 'rock'
  | 'ground'
  | 'fighting'
  | 'flying'
  | 'steel'
  | 'dark'
  | 'ghost'
  | 'psychic'
  | 'poison'
  | 'dragon'
  | 'status';

export interface BattleFighterRenderState {
  speciesId?: string;
  trainerKey?: string;
  shiny?: boolean;
  visualHint?: SpeciesVisualHint;
  types?: readonly PokemonType[];
  visible?: boolean;
  offsetX?: number;
  offsetY?: number;
  flash?: boolean;
  alpha?: number;
  /** 0..1 faint drop progress clipping rows from bottom. */
  faintProgress?: number;
  /** 0..1 shiny entry sparkle progress. */
  shinySparkleProgress?: number;
  /** Scale multiplier relative to default 2x (64x64) battle sprite size. */
  scaleMultiplier?: number;
}

export interface BattleAttackEffectState {
  kind?: AttackEffectKind;
  moveType?: PokemonType;
  targetSide: 'player' | 'enemy';
  /** Normalized progress in 0..1. */
  progress: number;
}

export interface BattlePokeballAnimationState {
  ballId: string;
  phase: 'throw' | 'open' | 'drop' | 'shake' | 'caught' | 'broke';
  /** Normalized progress within current phase (0..1). */
  progress: number;
}

export interface BattleSceneRenderState {
  bgKey: string;
  player?: BattleFighterRenderState | null;
  enemy?: BattleFighterRenderState | null;
  weather?: WeatherType;
  timeMs?: number;
  attackEffect?: BattleAttackEffectState | null;
  pokeball?: BattlePokeballAnimationState | null;
  arenaHeight?: number;
}

interface BgPalette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  ridge: string;
  ground: string;
  groundStripe: string;
  baseOuter: string;
  baseInner: string;
  baseHighlight: string;
}

const BATTLE_BG_PALETTES: Record<BattleBackgroundKind, BgPalette> = {
  grass: {
    skyTop: '#68b8f8',
    skyMid: '#a0dcff',
    skyHorizon: '#dcf4e8',
    ridge: '#50a848',
    ground: '#98e068',
    groundStripe: '#84cc58',
    baseOuter: '#50a444',
    baseInner: '#78d058',
    baseHighlight: '#a8ec78',
  },
  tall_grass: {
    skyTop: '#307058',
    skyMid: '#589c68',
    skyHorizon: '#98cc80',
    ridge: '#205c30',
    ground: '#58a848',
    groundStripe: '#448c38',
    baseOuter: '#24642c',
    baseInner: '#44983c',
    baseHighlight: '#70c458',
  },
  sand: {
    skyTop: '#58b0f0',
    skyMid: '#a8dcff',
    skyHorizon: '#f8f0d0',
    ridge: '#d0a858',
    ground: '#f0d890',
    groundStripe: '#e0c070',
    baseOuter: '#b89048',
    baseInner: '#e4c478',
    baseHighlight: '#f8e4a8',
  },
  water: {
    skyTop: '#4898ec',
    skyMid: '#94d0fc',
    skyHorizon: '#d8f4ff',
    ridge: '#387488',
    ground: '#3488e0',
    groundStripe: '#48a0f4',
    baseOuter: '#1c54a8',
    baseInner: '#4094e8',
    baseHighlight: '#98e0ff',
  },
  cave: {
    skyTop: '#281c14',
    skyMid: '#483424',
    skyHorizon: '#684c34',
    ridge: '#342418',
    ground: '#a88050',
    groundStripe: '#90683c',
    baseOuter: '#583c24',
    baseInner: '#8c643c',
    baseHighlight: '#c09464',
  },
  gym: {
    skyTop: '#1c3040',
    skyMid: '#2c485c',
    skyHorizon: '#446878',
    ridge: '#284450',
    ground: '#c0d0dc',
    groundStripe: '#aebec8',
    baseOuter: '#486070',
    baseInner: '#8098a8',
    baseHighlight: '#dce8f0',
  },
  indoor: {
    skyTop: '#889cb0',
    skyMid: '#b4c4d4',
    skyHorizon: '#dce4ec',
    ridge: '#98a8b8',
    ground: '#d8c49c',
    groundStripe: '#c8b088',
    baseOuter: '#846c4c',
    baseInner: '#bc9c74',
    baseHighlight: '#e8d4b0',
  },
  sky_pillar: {
    skyTop: '#143830',
    skyMid: '#246858',
    skyHorizon: '#58a888',
    ridge: '#1c483c',
    ground: '#708478',
    groundStripe: '#586c60',
    baseOuter: '#2c4038',
    baseInner: '#5c786c',
    baseHighlight: '#98c4b0',
  },
  long_grass: {
    skyTop: '#286048',
    skyMid: '#4c9058',
    skyHorizon: '#88c070',
    ridge: '#1c5028',
    ground: '#489838',
    groundStripe: '#38802c',
    baseOuter: '#205824',
    baseInner: '#3c8834',
    baseHighlight: '#68b44c',
  },
  underwater: {
    skyTop: '#103060',
    skyMid: '#184c88',
    skyHorizon: '#286cb0',
    ridge: '#143c70',
    ground: '#1c5898',
    groundStripe: '#14447c',
    baseOuter: '#103464',
    baseInner: '#2464a4',
    baseHighlight: '#4c98d8',
  },
  rock: {
    skyTop: '#382c24',
    skyMid: '#584434',
    skyHorizon: '#78604c',
    ridge: '#443428',
    ground: '#988060',
    groundStripe: '#846c4c',
    baseOuter: '#504030',
    baseInner: '#806848',
    baseHighlight: '#b49870',
  },
  gym_leader: {
    skyTop: '#1c3040',
    skyMid: '#2c485c',
    skyHorizon: '#446878',
    ridge: '#284450',
    ground: '#c0d0dc',
    groundStripe: '#aebec8',
    baseOuter: '#486070',
    baseInner: '#8098a8',
    baseHighlight: '#dce8f0',
  },
  stadium_sidney: {
    skyTop: '#183838',
    skyMid: '#285858',
    skyHorizon: '#70b8b0',
    ridge: '#1c4444',
    ground: '#b8e0d8',
    groundStripe: '#a0d0c8',
    baseOuter: '#988058',
    baseInner: '#d8c088',
    baseHighlight: '#f4e0b0',
  },
  stadium_phoebe: {
    skyTop: '#301c40',
    skyMid: '#502c64',
    skyHorizon: '#9868b0',
    ridge: '#3c2050',
    ground: '#d8c0e8',
    groundStripe: '#c4a8d8',
    baseOuter: '#684080',
    baseInner: '#9870b8',
    baseHighlight: '#d0b0e8',
  },
  stadium_glacia: {
    skyTop: '#204870',
    skyMid: '#3874a8',
    skyHorizon: '#90c8f0',
    ridge: '#2c5c8c',
    ground: '#d8f0fc',
    groundStripe: '#bce0f8',
    baseOuter: '#4888b8',
    baseInner: '#88c8f0',
    baseHighlight: '#d8f4ff',
  },
  stadium_drake: {
    skyTop: '#482818',
    skyMid: '#704024',
    skyHorizon: '#c88048',
    ridge: '#58301c',
    ground: '#e8c498',
    groundStripe: '#d4ac7c',
    baseOuter: '#844820',
    baseInner: '#c07840',
    baseHighlight: '#f0b878',
  },
  stadium_wallace: {
    skyTop: '#185080',
    skyMid: '#2c7cb8',
    skyHorizon: '#98d8f8',
    ridge: '#20689c',
    ground: '#d8f0f8',
    groundStripe: '#c0e4f4',
    baseOuter: '#288078',
    baseInner: '#58b4ac',
    baseHighlight: '#a8f0e4',
  },
  stadium_magma: {
    skyTop: '#481818',
    skyMid: '#782820',
    skyHorizon: '#d06038',
    ridge: '#582018',
    ground: '#e0b090',
    groundStripe: '#cc9878',
    baseOuter: '#882820',
    baseInner: '#c04838',
    baseHighlight: '#f08868',
  },
  stadium_aqua: {
    skyTop: '#182858',
    skyMid: '#284888',
    skyHorizon: '#6898d8',
    ridge: '#20386c',
    ground: '#c0d8f0',
    groundStripe: '#a8c4e4',
    baseOuter: '#284c88',
    baseInner: '#4878c0',
    baseHighlight: '#90b8f0',
  },
};

/** Maps arbitrary map battleBgKey strings to canonical Emerald battle backgrounds. */
export function resolveBattleBackgroundKind(bgKey: string): BattleBackgroundKind {
  const key = bgKey.trim().toLowerCase();
  if (key in BATTLE_BG_PALETTES) {
    return key as BattleBackgroundKind;
  }
  if (key.includes('sidney')) return 'stadium_sidney';
  if (key.includes('phoebe')) return 'stadium_phoebe';
  if (key.includes('glacia')) return 'stadium_glacia';
  if (key.includes('drake')) return 'stadium_drake';
  if (key.includes('wallace')) return 'stadium_wallace';
  if (key.includes('magma')) return 'stadium_magma';
  if (key.includes('aqua')) return 'stadium_aqua';
  if (key.includes('leader')) return 'gym_leader';
  if (key.includes('tall') || key.includes('woods') || key.includes('forest')) {
    return 'tall_grass';
  }
  if (key.includes('sand') || key.includes('beach') || key.includes('desert')) {
    return 'sand';
  }
  if (key.includes('water') || key.includes('surf') || key.includes('sea')) {
    return 'water';
  }
  if (key.includes('cave') || key.includes('tunnel')) {
    return 'cave';
  }
  if (key.includes('gym')) {
    return 'gym';
  }
  if (key.includes('indoor') || key.includes('lab') || key.includes('house')) {
    return 'indoor';
  }
  if (key.includes('sky') || key.includes('pillar') || key.includes('legend')) {
    return 'sky_pillar';
  }
  return 'grass';
}

/** Chooses the authentic Emerald stadium/leader battle arena for a trainer battle. */
export function resolveTrainerBattleBgKey(
  trainerId: string,
  isBoss: boolean | undefined,
  fallbackBgKey: string,
): string {
  const tid = trainerId.trim().toLowerCase();
  if (tid.includes('sidney')) return 'stadium_sidney';
  if (tid.includes('phoebe')) return 'stadium_phoebe';
  if (tid.includes('glacia')) return 'stadium_glacia';
  if (tid.includes('drake')) return 'stadium_drake';
  if (tid.includes('wallace')) return 'stadium_wallace';
  if (tid.includes('magma') || tid.includes('tabitha') || tid.includes('maxie')) {
    return 'stadium_magma';
  }
  if (tid.includes('aqua') || tid.includes('archie') || tid.includes('shelly')) {
    return 'stadium_aqua';
  }
  if (isBoss && fallbackBgKey === 'gym') {
    return 'gym_leader';
  }
  return fallbackBgKey;
}

/** Maps a Gen 3 Pokémon move type into a crisp battle particle animation category. */
export function resolveAttackEffectKind(moveType: PokemonType): AttackEffectKind {
  switch (moveType) {
    case 'fire':
      return 'fire';
    case 'water':
      return 'water';
    case 'ice':
      return 'ice';
    case 'grass':
      return 'grass';
    case 'bug':
      return 'bug';
    case 'electric':
      return 'electric';
    case 'rock':
      return 'rock';
    case 'ground':
      return 'ground';
    case 'fighting':
      return 'fighting';
    case 'flying':
      return 'flying';
    case 'steel':
      return 'steel';
    case 'dark':
      return 'dark';
    case 'ghost':
      return 'ghost';
    case 'psychic':
      return 'psychic';
    case 'poison':
      return 'poison';
    case 'dragon':
      return 'dragon';
    case 'normal':
    default:
      return 'slash';
  }
}

function drawOvalBase(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: BgPalette,
): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    if (span <= 0) continue;
    ctx.fillStyle = pal.baseOuter;
    ctx.fillRect(cx - span, cy + dy, span * 2, 1);

    const innerSpan = Math.max(0, span - 3);
    if (Math.abs(dy) <= ry - 2 && innerSpan > 0) {
      ctx.fillStyle = pal.baseInner;
      ctx.fillRect(cx - innerSpan, cy + dy, innerSpan * 2, 1);
    }

    const hiSpan = Math.max(0, span - 8);
    if (dy <= 0 && Math.abs(dy) <= ry - 4 && hiSpan > 0) {
      ctx.fillStyle = pal.baseHighlight;
      ctx.fillRect(cx - hiSpan, cy + dy, hiSpan * 2, 1);
    }
  }
}

function drawShinySparkles(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  const offsets: readonly [number, number][] = [
    [-16, -18],
    [16, -14],
    [-12, 8],
    [14, 10],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const [ox, oy] = offsets[i];
    const phase = (p * 1.4 - i * 0.14);
    if (phase <= 0 || phase >= 1) continue;
    const sx = Math.round(cx + ox * (0.6 + phase * 0.6));
    const sy = Math.round(cy + oy - phase * 6);
    ctx.fillStyle = i % 2 === 0 ? '#f8e048' : '#ffffff';
    ctx.fillRect(sx - 2, sy, 5, 1);
    ctx.fillRect(sx, sy - 2, 1, 5);
  }
}

/** Draws crisp particle VFX for an attack at target center (tx, ty). */
export function drawAttackParticles(
  ctx: CanvasRenderingContext2D,
  kind: AttackEffectKind,
  tx: number,
  ty: number,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return;

  switch (kind) {
    case 'slash': {
      const len = Math.round(28 * Math.min(1, p * 1.6));
      for (let i = 0; i < len; i += 2) {
        ctx.fillStyle = i % 4 === 0 ? '#ffffff' : '#a8e8ff';
        ctx.fillRect(tx - 14 + i, ty - 14 + i, 3, 2);
        if (p > 0.3) {
          ctx.fillStyle = '#f85858';
          ctx.fillRect(tx + 14 - i, ty - 12 + i, 3, 2);
        }
      }
      break;
    }

    case 'fire': {
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + p * 3;
        const r = 6 + p * 14;
        const fx = Math.round(tx + Math.cos(angle) * r);
        const fy = Math.round(ty + Math.sin(angle) * (r * 0.6) - p * 12);
        ctx.fillStyle = i % 3 === 0 ? '#fff488' : i % 2 === 0 ? '#f89828' : '#e03820';
        ctx.fillRect(fx - 2, fy - 2, 4, 5);
      }
      break;
    }

    case 'water': {
      const radius = Math.round(6 + p * 18);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const wx = Math.round(tx + Math.cos(a) * radius);
        const wy = Math.round(ty + Math.sin(a) * (radius * 0.65) - Math.sin(p * Math.PI) * 8);
        ctx.fillStyle = i % 2 === 0 ? '#a8ecff' : '#3088f0';
        ctx.fillRect(wx - 2, wy - 2, 4, 4);
      }
      break;
    }

    case 'grass': {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + p * 5;
        const lx = Math.round(tx + Math.cos(a) * (18 * (1 - p * 0.3)));
        const ly = Math.round(ty + Math.sin(a) * 11 - p * 4);
        ctx.fillStyle = i % 2 === 0 ? '#60e058' : '#289838';
        ctx.fillRect(lx - 3, ly - 1, 6, 2);
        ctx.fillRect(lx - 1, ly - 2, 2, 4);
      }
      break;
    }

    case 'electric': {
      // Jagged lightning bolt from top into target + sparks
      ctx.fillStyle = p % 0.25 < 0.12 ? '#ffffff' : '#f8e030';
      let bx = tx - 4;
      for (let seg = 0; seg < 6; seg++) {
        const by = ty - 34 + seg * 7;
        const nextX = tx + (seg % 2 === 0 ? 5 : -5);
        ctx.fillRect(Math.min(bx, nextX), by, Math.abs(nextX - bx) + 2, 3);
        ctx.fillRect(nextX - 1, by, 3, 7);
        bx = nextX;
      }
      for (let i = 0; i < 4; i++) {
        const sx = tx + (i % 2 === 0 ? -12 : 12);
        const sy = ty + (i < 2 ? -8 : 8);
        ctx.fillRect(sx, sy, 3, 3);
      }
      break;
    }

    case 'rock': {
      for (let i = 0; i < 5; i++) {
        const rx = Math.round(tx - 16 + i * 8);
        const ry = Math.round(ty - 24 + p * 32 + (i % 2) * 5);
        ctx.fillStyle = '#503820';
        ctx.fillRect(rx - 3, ry - 3, 7, 7);
        ctx.fillStyle = i % 2 === 0 ? '#a87848' : '#c89c68';
        ctx.fillRect(rx - 2, ry - 2, 5, 5);
      }
      break;
    }

    case 'fighting': {
      const burst = Math.round(Math.sin(p * Math.PI) * 16);
      ctx.fillStyle = '#f85830';
      ctx.fillRect(tx - burst, ty - 2, burst * 2, 4);
      ctx.fillRect(tx - 2, ty - burst, 4, burst * 2);
      ctx.fillStyle = '#fff068';
      ctx.fillRect(tx - Math.round(burst * 0.5), ty - Math.round(burst * 0.5), burst, burst);
      break;
    }

    case 'dark': {
      ctx.fillStyle = '#201830';
      ctx.fillRect(tx - 16, ty - 14, 32, 28);
      ctx.fillStyle = '#9048b8';
      const bite = Math.round(p * 10);
      for (let t = 0; t < 4; t++) {
        const fx = tx - 12 + t * 7;
        ctx.fillRect(fx, ty - 12 + bite, 3, 6);
        ctx.fillRect(fx, ty + 6 - bite, 3, 6);
      }
      break;
    }

    case 'psychic': {
      const r1 = Math.round(4 + p * 18);
      const r2 = Math.max(2, r1 - 6);
      ctx.fillStyle = '#f068c8';
      ctx.fillRect(tx - r1, ty - 1, r1 * 2, 2);
      ctx.fillRect(tx - 1, ty - r1, 2, r1 * 2);
      ctx.fillStyle = '#98ecff';
      ctx.fillRect(tx - r2, ty - r2, r2 * 2, 2);
      ctx.fillRect(tx - r2, ty + r2 - 2, r2 * 2, 2);
      break;
    }

    case 'ice': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + p * 2;
        const r = Math.round(14 * (1 - p * 0.4));
        const ix = Math.round(tx + Math.cos(a) * r);
        const iy = Math.round(ty + Math.sin(a) * r);
        ctx.fillStyle = i % 2 === 0 ? '#d8f8ff' : '#70d8f8';
        ctx.fillRect(ix - 2, iy - 4, 4, 8);
        ctx.fillRect(ix - 4, iy - 1, 8, 2);
      }
      break;
    }

    case 'dragon': {
      for (let i = 0; i < 10; i++) {
        const a = p * 8 + i * 0.5;
        const r = 4 + (1 - p) * 16;
        const dx = Math.round(tx + Math.cos(a) * r);
        const dy = Math.round(ty + Math.sin(a) * (r * 0.7));
        ctx.fillStyle = i % 2 === 0 ? '#7058f8' : '#e84848';
        ctx.fillRect(dx - 2, dy - 2, 5, 5);
      }
      break;
    }

    case 'ghost': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + p * 6;
        const r = Math.round(6 + Math.sin(p * Math.PI) * 12);
        const gx = Math.round(tx + Math.cos(a) * r);
        const gy = Math.round(ty + Math.sin(a) * (r * 0.65) - p * 6);
        ctx.fillStyle = i % 2 === 0 ? '#704898' : '#c090f0';
        ctx.fillRect(gx - 2, gy - 2, 4, 4);
      }
      break;
    }

    case 'poison': {
      for (let i = 0; i < 7; i++) {
        const bx = Math.round(tx - 14 + i * 4.5);
        const by = Math.round(ty + 10 - p * 22 - (i % 3) * 4);
        ctx.fillStyle = i % 2 === 0 ? '#a848c0' : '#d078e8';
        ctx.fillRect(bx - 2, by - 2, 4, 4);
      }
      break;
    }

    case 'ground': {
      const quake = Math.round(Math.sin(p * Math.PI * 6) * 5);
      ctx.fillStyle = '#a87838';
      ctx.fillRect(tx - 20 + quake, ty + 8, 40, 5);
      ctx.fillStyle = '#e0b868';
      for (let i = 0; i < 5; i++) {
        const rx = tx - 14 + i * 7 + quake;
        const ry = Math.round(ty + 6 - Math.sin(p * Math.PI) * (10 + (i % 2) * 6));
        ctx.fillRect(rx, ry, 4, 5);
      }
      break;
    }

    case 'flying': {
      for (let i = 0; i < 5; i++) {
        const wy = ty - 12 + i * 6;
        const wx = Math.round(tx - 22 + p * 44);
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#90d8f8';
        ctx.fillRect(wx - 6, wy, 12, 2);
      }
      break;
    }

    case 'bug': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + p * 7;
        const r = Math.round(16 * (1 - p * 0.5));
        ctx.fillStyle = i % 2 === 0 ? '#98c828' : '#d8f070';
        ctx.fillRect(Math.round(tx + Math.cos(a) * r), Math.round(ty + Math.sin(a) * r), 3, 3);
      }
      break;
    }

    case 'steel': {
      const flash = Math.floor(p * 8) % 2 === 0;
      ctx.fillStyle = flash ? '#ffffff' : '#b8c8d8';
      const len = Math.round(28 * p);
      ctx.fillRect(tx - len / 2, ty - 2, len, 4);
      ctx.fillRect(tx - 2, ty - len / 2, 4, len);
      break;
    }

    case 'status':
    default: {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + p * 4;
        const sx = Math.round(tx + Math.cos(a) * 12);
        const sy = Math.round(ty + Math.sin(a) * 8 - p * 10);
        ctx.fillStyle = i % 2 === 0 ? '#f8e858' : '#a8f0c8';
        ctx.fillRect(sx - 1, sy - 1, 3, 3);
      }
      break;
    }
  }
}

/**
 * Renders the GBA Pokémon Emerald battle arena:
 * backgrounds, elliptical pedestals, Pokémon/Trainer sprites, hit flash/shake,
 * weather overlays, attack particles, and Poké Ball catch sequences.
 */
export class BattleSceneRenderer {
  private readonly sprites: PokemonSpriteRenderer;

  constructor(sprites: PokemonSpriteRenderer = new PokemonSpriteRenderer()) {
    this.sprites = sprites;
  }

  /** Renders just the Emerald battle background & bases onto the upper arena. */
  renderBackground(
    ctx: CanvasRenderingContext2D,
    bgKey: string,
    timeMs = 0,
    arenaHeight = 112,
  ): void {
    ctx.imageSmoothingEnabled = false;
    const kind = resolveBattleBackgroundKind(bgKey);

    if (canDrawEmeraldImage(ctx)) {
      const bgImg = getEmeraldAsset(`battle_bg/${kind}.png`);
      if (bgImg) {
        ctx.drawImage(
          bgImg,
          0,
          0,
          bgImg.width,
          bgImg.height,
          0,
          0,
          GBA_WIDTH,
          arenaHeight,
        );
        return;
      }
    }

    const pal = BATTLE_BG_PALETTES[kind];

    const horizonY = Math.round(arenaHeight * 0.48);
    const topBand = Math.round(horizonY * 0.45);
    const midBand = Math.round(horizonY * 0.8);

    // Banded GBA sky gradient
    ctx.fillStyle = pal.skyTop;
    ctx.fillRect(0, 0, GBA_WIDTH, topBand);
    ctx.fillStyle = pal.skyMid;
    ctx.fillRect(0, topBand, GBA_WIDTH, midBand - topBand);
    ctx.fillStyle = pal.skyHorizon;
    ctx.fillRect(0, midBand, GBA_WIDTH, horizonY - midBand);

    // Distant ridge / pillars / tree line silhouette
    ctx.fillStyle = pal.ridge;
    for (let x = 0; x < GBA_WIDTH; x += 24) {
      const h = kind === 'gym' ? 16 : 6 + ((x * 7) % 9);
      ctx.fillRect(x, horizonY - h, 20, h);
    }

    // Arena ground floor
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, horizonY, GBA_WIDTH, arenaHeight - horizonY);

    // Subtle perspective stripes across ground
    ctx.fillStyle = pal.groundStripe;
    for (let y = horizonY + 4; y < arenaHeight; y += 9) {
      const shift = kind === 'water' ? Math.round(Math.sin(timeMs / 400 + y) * 6) : 0;
      ctx.fillRect(Math.max(0, shift), y, GBA_WIDTH, 3);
    }

    // Enemy (top-right) & Player (bottom-left) battle pedestals
    drawOvalBase(ctx, 176, 62, 42, 12, pal);
    drawOvalBase(ctx, 62, Math.min(arenaHeight - 8, 108), 50, 14, pal);
  }

  render(ctx: CanvasRenderingContext2D, state: BattleSceneRenderState): void {
    const timeMs = state.timeMs ?? 0;
    const arenaHeight = state.arenaHeight ?? 112;

    this.renderBackground(ctx, state.bgKey, timeMs, arenaHeight);

    // Enemy fighter (top-right pedestal, centered at x=176, bottom near y=68)
    if (state.enemy && state.enemy.visible !== false) {
      const eShadowAlpha =
        state.enemy.alpha !== undefined
          ? state.enemy.alpha
          : state.enemy.faintProgress
            ? Math.max(0, 1 - state.enemy.faintProgress)
            : 1;
      const eShadowX = Math.round(176 + (state.enemy.offsetX ?? 0));
      if (!state.enemy.trainerKey && eShadowAlpha > 0.02) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * eShadowAlpha;
        const shadowImg = canDrawEmeraldImage(ctx)
          ? getEmeraldAsset('battle_ui/enemy_shadow.png')
          : null;
        if (shadowImg) {
          ctx.drawImage(shadowImg, eShadowX - 16, 62);
        } else {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
          ctx.fillRect(eShadowX - 14, 63, 28, 4);
          ctx.fillRect(eShadowX - 10, 62, 20, 6);
        }
        ctx.globalAlpha = prevAlpha;
      }
      this.renderFighter(ctx, state.enemy, 176, 68, false, timeMs);
    }

    // Player fighter (bottom-left pedestal, centered at x=64, bottom near y=112)
    if (state.player && state.player.visible !== false) {
      const pShadowAlpha =
        state.player.alpha !== undefined
          ? state.player.alpha
          : state.player.faintProgress
            ? Math.max(0, 1 - state.player.faintProgress)
            : 1;
      if (pShadowAlpha > 0.02) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * pShadowAlpha;
        const pShadowX = Math.round(64 + (state.player.offsetX ?? 0));
        const pShadowY = Math.min(arenaHeight - 5, 107);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(pShadowX - 20, pShadowY, 40, 4);
        ctx.fillRect(pShadowX - 14, pShadowY - 1, 28, 6);
        ctx.globalAlpha = prevAlpha;
      }
      this.renderFighter(ctx, state.player, 64, Math.min(arenaHeight, 112), true, timeMs);
    }

    // Poké Ball throw / shake / catch burst
    if (state.pokeball) {
      this.renderPokeballSequence(ctx, state.pokeball);
    }

    // Attack move particles
    if (state.attackEffect) {
      const tx = state.attackEffect.targetSide === 'enemy' ? 176 : 64;
      const ty = state.attackEffect.targetSide === 'enemy' ? 42 : 84;
      const kind =
        state.attackEffect.kind ??
        resolveAttackEffectKind(state.attackEffect.moveType ?? 'normal');
      drawAttackParticles(ctx, kind, tx, ty, state.attackEffect.progress);
    }

    // Weather overlay clipped to battle arena area
    if (state.weather && state.weather !== 'none') {
      drawWeatherOverlay(ctx, state.weather, timeMs, GBA_WIDTH, arenaHeight);
    }
  }

  private renderFighter(
    ctx: CanvasRenderingContext2D,
    fighter: BattleFighterRenderState,
    pedestalX: number,
    pedestalBottomY: number,
    isPlayerSide: boolean,
    timeMs: number,
  ): void {
    const scale = Math.max(1, Math.round(2 * (fighter.scaleMultiplier ?? 1)));
    const sprite = fighter.trainerKey
      ? this.sprites.getTrainerSprite(fighter.trainerKey, { back: isPlayerSide })
      : this.sprites.getPokemonSprite(fighter.speciesId ?? 'treecko', {
          view: isPlayerSide ? 'back' : 'front',
          shiny: fighter.shiny,
          visualHint: fighter.visualHint,
          types: fighter.types,
        });

    const w = sprite.width * scale;
    const h = sprite.height * scale;
    const faintDrop = Math.round((fighter.faintProgress ?? 0) * sprite.height);
    const drawX = Math.round(pedestalX - w / 2 + (fighter.offsetX ?? 0));
    const drawY = Math.round(
      pedestalBottomY - h + (fighter.offsetY ?? 0) + faintDrop * scale,
    );

    const flashTint = fighter.flash ? '#ffffff' : undefined;
    const alpha =
      fighter.alpha !== undefined
        ? fighter.alpha
        : fighter.faintProgress
          ? Math.max(0, 1 - fighter.faintProgress)
          : 1;

    if (fighter.trainerKey) {
      this.sprites.drawTrainer(ctx, fighter.trainerKey, drawX, drawY, {
        back: isPlayerSide,
        scale,
        tintColor: flashTint,
        alpha,
        clipBottomRows: faintDrop,
      });
    } else {
      this.sprites.drawPokemon(ctx, fighter.speciesId ?? 'treecko', drawX, drawY, {
        view: isPlayerSide ? 'back' : 'front',
        shiny: fighter.shiny,
        visualHint: fighter.visualHint,
        types: fighter.types,
        scale,
        flipX: isPlayerSide,
        tintColor: flashTint,
        alpha,
        clipBottomRows: faintDrop,
        animFrame: Math.floor(timeMs / 460) % 2,
      } as Parameters<typeof this.sprites.drawPokemon>[4]);
    }

    if (fighter.shiny && fighter.shinySparkleProgress !== undefined) {
      drawShinySparkles(
        ctx,
        pedestalX + (fighter.offsetX ?? 0),
        pedestalBottomY - h / 2,
        fighter.shinySparkleProgress,
      );
    }
    void timeMs;
  }

  private renderPokeballSequence(
    ctx: CanvasRenderingContext2D,
    anim: BattlePokeballAnimationState,
  ): void {
    const p = Math.max(0, Math.min(1, anim.progress));
    let bx = 176;
    let by = 52;
    let frame: PokeballFrame = 'closed';

    if (anim.phase === 'throw') {
      bx = Math.round(64 + (176 - 64) * p);
      const linearY = 92 + (40 - 92) * p;
      const arc = Math.sin(p * Math.PI) * 34;
      by = Math.round(linearY - arc);
      frame = p > 0.7 ? 'tilt_right' : 'closed';
    } else if (anim.phase === 'open') {
      bx = 176;
      by = 42;
      frame = 'open';
      ctx.fillStyle = hexWithAlpha('#fff8a8', 0.45 * (1 - p));
      ctx.fillRect(156, 30, 40, 36);
    } else if (anim.phase === 'drop') {
      bx = 176;
      const bounce = Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p) * 10;
      by = Math.round(44 + 16 * Math.min(1, p * 1.4) - bounce);
      frame = 'closed';
    } else if (anim.phase === 'shake') {
      const wave = Math.sin(p * Math.PI * 2);
      bx = Math.round(176 + wave * 4);
      by = 60;
      frame = wave < -0.35 ? 'tilt_left' : wave > 0.35 ? 'tilt_right' : 'closed';
    } else if (anim.phase === 'caught') {
      bx = 176;
      by = 60;
      frame = 'sparkle';
      drawShinySparkles(ctx, 176, 58, p);
    } else if (anim.phase === 'broke') {
      bx = 176;
      by = 48;
      frame = 'open';
      ctx.fillStyle = hexWithAlpha('#ffffff', 0.65 * (1 - p));
      ctx.fillRect(152, 24, 48, 44);
    }

    this.sprites.drawPokeball(ctx, anim.ballId, bx - 8, by - 8, { frame, scale: 1 });
  }

  /** Helper accepting a SpeciesData directly when building a fighter state. */
  static fighterFromSpecies(
    species: SpeciesData,
    overrides: Partial<BattleFighterRenderState> = {},
  ): BattleFighterRenderState {
    return {
      speciesId: species.id,
      visualHint: species.palette,
      types: species.types,
      ...overrides,
    };
  }
}
