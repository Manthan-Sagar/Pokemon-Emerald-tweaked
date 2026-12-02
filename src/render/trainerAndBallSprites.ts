import {
  CompiledSprite,
  drawCompiledSprite,
  DrawSpriteOptions,
  PixelGrid,
  shadeColor,
} from './pixelCanvas';

export type PokeballFrame = 'closed' | 'tilt_left' | 'tilt_right' | 'open' | 'sparkle';

interface TrainerPalette {
  skin: string;
  hair: string;
  hat?: string;
  hatAccent?: string;
  coat: string;
  coatAccent: string;
  pants: string;
  pose: 'standard' | 'confident' | 'martial' | 'throw' | 'scientist' | 'aqua' | 'hiker';
}

const TRAINER_PALETTES: Record<string, TrainerPalette> = {
  brendan: {
    skin: '#f4c494',
    hair: '#e8ecf0',
    hat: '#209060',
    hatAccent: '#f8f8f8',
    coat: '#d83838',
    coatAccent: '#283038',
    pants: '#284888',
    pose: 'throw',
  },
  boy: {
    skin: '#f4c494',
    hair: '#e8ecf0',
    hat: '#209060',
    hatAccent: '#f8f8f8',
    coat: '#d83838',
    coatAccent: '#283038',
    pants: '#284888',
    pose: 'throw',
  },
  may: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    coat: '#e04040',
    coatAccent: '#f8c848',
    pants: '#283868',
    pose: 'throw',
  },
  girl: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    coat: '#e04040',
    coatAccent: '#f8c848',
    pants: '#283868',
    pose: 'throw',
  },
  rival: {
    skin: '#f8c89c',
    hair: '#7c4828',
    hat: '#28a068',
    hatAccent: '#f8f8f8',
    coat: '#e04040',
    coatAccent: '#f8c848',
    pants: '#283868',
    pose: 'confident',
  },
  birch: {
    skin: '#ecc090',
    hair: '#6c482c',
    coat: '#f4f4f0',
    coatAccent: '#388878',
    pants: '#b89868',
    pose: 'scientist',
  },
  roxanne: {
    skin: '#f8cca8',
    hair: '#5c3424',
    hat: '#d83848',
    hatAccent: '#f8f8f8',
    coat: '#2c4478',
    coatAccent: '#e04040',
    pants: '#243050',
    pose: 'confident',
  },
  brawly: {
    skin: '#d8986c',
    hair: '#2868c8',
    coat: '#203048',
    coatAccent: '#f08030',
    pants: '#203048',
    pose: 'martial',
  },
  wattson: {
    skin: '#f4c498',
    hair: '#dce4ec',
    coat: '#f0b828',
    coatAccent: '#305080',
    pants: '#584838',
    pose: 'confident',
  },
  flannery: {
    skin: '#f8cca8',
    hair: '#e04828',
    hat: '#e85830',
    hatAccent: '#f8d048',
    coat: '#302830',
    coatAccent: '#e84830',
    pants: '#304880',
    pose: 'confident',
  },
  norman: {
    skin: '#f0c094',
    hair: '#543824',
    coat: '#2c4870',
    coatAccent: '#f0ece4',
    pants: '#242c3c',
    pose: 'confident',
  },
  swimmer: {
    skin: '#e8b488',
    hair: '#382c24',
    hat: '#2888e0',
    hatAccent: '#a8e8ff',
    coat: '#3090e8',
    coatAccent: '#f8d840',
    pants: '#2468b8',
    pose: 'martial',
  },
  tuber: {
    skin: '#f4c498',
    hair: '#583824',
    coat: '#f8c838',
    coatAccent: '#f86830',
    pants: '#3890d8',
    pose: 'standard',
  },
  aqua_grunt: {
    skin: '#ecc094',
    hair: '#283848',
    hat: '#2454a8',
    hatAccent: '#e8f4ff',
    coat: '#2c60b8',
    coatAccent: '#f4f8ff',
    pants: '#1c2848',
    pose: 'aqua',
  },
  aqua_admin: {
    skin: '#e8b88c',
    hair: '#203868',
    hat: '#184090',
    hatAccent: '#80d8ff',
    coat: '#1e4898',
    coatAccent: '#d8f0ff',
    pants: '#182440',
    pose: 'confident',
  },
  archie: {
    skin: '#d8986c',
    hair: '#1c2430',
    hat: '#184898',
    hatAccent: '#f8f8ff',
    coat: '#1c3c80',
    coatAccent: '#e0ecff',
    pants: '#182038',
    pose: 'martial',
  },
  maxie: {
    skin: '#ecc094',
    hair: '#782020',
    coat: '#b82028',
    coatAccent: '#282020',
    pants: '#282024',
    pose: 'confident',
  },
  anabel: {
    skin: '#f8d0b0',
    hair: '#7850a8',
    coat: '#504888',
    coatAccent: '#f0e8ff',
    pants: '#302c58',
    pose: 'confident',
  },
  dragon_tamer: {
    skin: '#ecc094',
    hair: '#503878',
    coat: '#6048b8',
    coatAccent: '#f0b838',
    pants: '#282850',
    pose: 'confident',
  },
  ruin_maniac: {
    skin: '#e0a878',
    hair: '#483420',
    hat: '#886838',
    hatAccent: '#d8b058',
    coat: '#786040',
    coatAccent: '#c09860',
    pants: '#483c28',
    pose: 'hiker',
  },
  magma_grunt: {
    skin: '#ecc094',
    hair: '#382020',
    hat: '#b82828',
    hatAccent: '#282020',
    coat: '#c83030',
    coatAccent: '#282020',
    pants: '#282028',
    pose: 'aqua',
  },
  magma_admin: {
    skin: '#ecc094',
    hair: '#482020',
    hat: '#981c20',
    hatAccent: '#f8d048',
    coat: '#a82024',
    coatAccent: '#1c181c',
    pants: '#241c24',
    pose: 'confident',
  },
  youngster: {
    skin: '#f4c498',
    hair: '#483424',
    hat: '#e05830',
    hatAccent: '#f8d848',
    coat: '#f0c838',
    coatAccent: '#e87828',
    pants: '#3068b8',
    pose: 'standard',
  },
  bug_catcher: {
    skin: '#f4c498',
    hair: '#5c4028',
    hat: '#e0b858',
    hatAccent: '#388838',
    coat: '#48a048',
    coatAccent: '#c8a050',
    pants: '#705838',
    pose: 'standard',
  },
  lass: {
    skin: '#f8ccaa',
    hair: '#884c28',
    coat: '#f0f0f8',
    coatAccent: '#d85078',
    pants: '#3068b8',
    pose: 'standard',
  },
  hiker: {
    skin: '#e0a878',
    hair: '#4c3420',
    hat: '#785028',
    hatAccent: '#d88838',
    coat: '#587840',
    coatAccent: '#986c38',
    pants: '#484030',
    pose: 'hiker',
  },
  wally: {
    skin: '#f8d4b8',
    hair: '#70c888',
    coat: '#f4f8f4',
    coatAccent: '#389858',
    pants: '#2c6848',
    pose: 'standard',
  },
  steven: {
    skin: '#f4d0b8',
    hair: '#98b4d8',
    coat: '#283458',
    coatAccent: '#c83848',
    pants: '#202840',
    pose: 'confident',
  },
  fisherman: {
    skin: '#ecc090',
    hair: '#483828',
    hat: '#e8a828',
    hatAccent: '#385888',
    coat: '#3068a8',
    coatAccent: '#e0a830',
    pants: '#385060',
    pose: 'hiker',
  },
  sailor: {
    skin: '#ecc090',
    hair: '#382c24',
    hat: '#f4f8fc',
    hatAccent: '#285090',
    coat: '#f4f8fc',
    coatAccent: '#2858a8',
    pants: '#203c78',
    pose: 'martial',
  },
  rich_boy: {
    skin: '#f8ccaa',
    hair: '#c89840',
    coat: '#2858a8',
    coatAccent: '#f4cc48',
    pants: '#e8e0c8',
    pose: 'confident',
  },
  gentleman: {
    skin: '#f0be94',
    hair: '#c8d0dc',
    coat: '#2c3444',
    coatAccent: '#e0d8c0',
    pants: '#242834',
    pose: 'confident',
  },
  twin: {
    skin: '#f8ccaa',
    hair: '#f0c850',
    coat: '#f86890',
    coatAccent: '#f8e050',
    pants: '#f08840',
    pose: 'standard',
  },
  picnicker: {
    skin: '#f8c89c',
    hair: '#884c28',
    hat: '#389848',
    hatAccent: '#f8f8f8',
    coat: '#58b858',
    coatAccent: '#f8d848',
    pants: '#3060a0',
    pose: 'standard',
  },
  camper: {
    skin: '#f4c498',
    hair: '#483424',
    hat: '#288040',
    hatAccent: '#f8d848',
    coat: '#389850',
    coatAccent: '#e0b048',
    pants: '#705838',
    pose: 'standard',
  },
  black_belt: {
    skin: '#ecc090',
    hair: '#242020',
    hat: '#f4f4f4',
    hatAccent: '#d83838',
    coat: '#f4f0e8',
    coatAccent: '#202028',
    pants: '#e8e4dc',
    pose: 'martial',
  },
  battle_girl: {
    skin: '#f4c498',
    hair: '#b84028',
    hat: '#f8f8f8',
    hatAccent: '#d83838',
    coat: '#d84040',
    coatAccent: '#f8e050',
    pants: '#283048',
    pose: 'martial',
  },
  guitarist: {
    skin: '#f4c498',
    hair: '#f0c030',
    coat: '#9038c8',
    coatAccent: '#f8d840',
    pants: '#242838',
    pose: 'confident',
  },
  triathlete: {
    skin: '#ecc090',
    hair: '#382820',
    hat: '#2888d8',
    hatAccent: '#f8f8f8',
    coat: '#3098e8',
    coatAccent: '#f8e040',
    pants: '#202838',
    pose: 'throw',
  },
  aroma_lady: {
    skin: '#f8d0b0',
    hair: '#689848',
    hat: '#f0d878',
    hatAccent: '#f06088',
    coat: '#f4b0c8',
    coatAccent: '#68b858',
    pants: '#88c868',
    pose: 'standard',
  },
  beauty: {
    skin: '#f8d0b0',
    hair: '#c87838',
    coat: '#d84898',
    coatAccent: '#f8d0e0',
    pants: '#402850',
    pose: 'confident',
  },
  collector: {
    skin: '#f0be94',
    hair: '#504068',
    coat: '#586898',
    coatAccent: '#f0c048',
    pants: '#383c4c',
    pose: 'standard',
  },
  bird_keeper: {
    skin: '#ecc090',
    hair: '#583820',
    hat: '#3870b8',
    hatAccent: '#f0f0f0',
    coat: '#4888d0',
    coatAccent: '#f0c848',
    pants: '#385888',
    pose: 'throw',
  },
  hex_maniac: {
    skin: '#f4d8e0',
    hair: '#583088',
    coat: '#482868',
    coatAccent: '#b070e0',
    pants: '#301848',
    pose: 'confident',
  },
  cooltrainer: {
    skin: '#f4c498',
    hair: '#b83830',
    coat: '#d03840',
    coatAccent: '#f4f4f8',
    pants: '#243048',
    pose: 'confident',
  },
  winona: {
    skin: '#f8d0b0',
    hair: '#b0b8d0',
    hat: '#f4f4f8',
    hatAccent: '#5898e0',
    coat: '#f0f0f8',
    coatAccent: '#7860b8',
    pants: '#405088',
    pose: 'confident',
  },
  tate_liza: {
    skin: '#f8d0b0',
    hair: '#304078',
    coat: '#e86888',
    coatAccent: '#f8d050',
    pants: '#384888',
    pose: 'confident',
  },
  juan: {
    skin: '#ecc090',
    hair: '#507090',
    coat: '#f4f8fc',
    coatAccent: '#2878c8',
    pants: '#284880',
    pose: 'confident',
  },
  sidney: {
    skin: '#ecc090',
    hair: '#c85038',
    coat: '#282c38',
    coatAccent: '#d83848',
    pants: '#202430',
    pose: 'martial',
  },
  phoebe: {
    skin: '#e0a878',
    hair: '#2c2430',
    hat: '#f06888',
    hatAccent: '#f8d048',
    coat: '#c84068',
    coatAccent: '#f8d048',
    pants: '#903050',
    pose: 'standard',
  },
  glacia: {
    skin: '#f8d8c0',
    hair: '#f0d870',
    coat: '#4878c8',
    coatAccent: '#c0e8f8',
    pants: '#305898',
    pose: 'confident',
  },
  drake: {
    skin: '#ecc090',
    hair: '#e8e8e8',
    hat: '#f4f4f8',
    hatAccent: '#c83838',
    coat: '#b83030',
    coatAccent: '#f4d040',
    pants: '#283048',
    pose: 'confident',
  },
  wallace: {
    skin: '#f8d0b0',
    hair: '#48b8a8',
    hat: '#f4f8fc',
    hatAccent: '#3890d8',
    coat: '#f4f8fc',
    coatAccent: '#38a8c8',
    pants: '#2c5888',
    pose: 'confident',
  },
};

function resolveTrainerPalette(trainerKey: string): TrainerPalette {
  const key = trainerKey.trim().toLowerCase().replace(/\s+/g, '_');
  if (TRAINER_PALETTES[key]) return TRAINER_PALETTES[key];
  for (const [k, pal] of Object.entries(TRAINER_PALETTES)) {
    if (key.includes(k)) return pal;
  }
  return TRAINER_PALETTES.youngster;
}

function buildTrainerSprite(trainerKey: string, back: boolean): CompiledSprite {
  const p = resolveTrainerPalette(trainerKey);
  const g = new PixelGrid(32, 32);
  const coatDark = shadeColor(p.coat, 0.78);
  const pantsDark = shadeColor(p.pants, 0.78);
  const skinDark = shadeColor(p.skin, 0.84);

  if (back) {
    // Player back view on bottom-left pedestal
    g.fillEllipse(16, 11, 5.5, 5.5, p.hair);
    if (p.hat) {
      g.fillEllipse(16, 9, 6, 4, p.hat);
      g.fillRect(10, 10, 12, 2, p.hatAccent ?? '#ffffff');
    }
    // Broad shoulders & raised throwing arm
    g.fillPolygon(
      [
        [9, 17],
        [23, 17],
        [21, 29],
        [11, 29],
      ],
      p.coat,
    );
    g.fillRect(14, 17, 4, 10, p.coatAccent);
    // Extended throwing left/right arm
    g.fillPolygon(
      [
        [21, 17],
        [28, 12],
        [29, 15],
        [22, 21],
      ],
      coatDark,
    );
    g.fillCircle(28, 12, 2.2, p.skin);
    // Belt & lower trousers
    g.fillRect(11, 27, 10, 3, p.pants);
    g.applyOutline('#182028');
    return g.compile();
  }

  // Front battle pose (32x32)
  // Backpack for hiker
  if (p.pose === 'hiker') {
    g.fillRect(8, 13, 16, 10, '#885828');
    g.fillRect(9, 14, 14, 2, '#b88044');
  }

  // Legs
  g.fillRect(11, 22, 4, 8, p.pants);
  g.fillRect(17, 22, 4, 8, pantsDark);
  g.fillRect(10, 28, 5, 2, '#282c34');
  g.fillRect(17, 28, 5, 2, '#282c34');

  // Torso
  g.fillRect(10, 14, 12, 9, p.coat);
  g.fillRect(11, 14, 10, 2, shadeColor(p.coat, 1.12));
  g.fillRect(14, 14, 4, 8, p.coatAccent);
  g.fillRect(11, 21, 10, 2, coatDark);

  // Pose-specific arms & props
  if (p.pose === 'martial') {
    g.drawLine(10, 15, 6, 19, p.skin, 2);
    g.drawLine(22, 15, 26, 13, p.skin, 2);
    g.fillCircle(5, 19, 1.8, p.coatAccent);
    g.fillCircle(26, 12, 1.8, p.coatAccent);
  } else if (p.pose === 'throw' || p.pose === 'confident') {
    g.drawLine(10, 15, 7, 21, p.coat, 2);
    g.fillCircle(7, 21, 1.6, p.skin);
    g.drawLine(21, 15, 25, 13, p.coat, 2);
    g.fillCircle(25, 12, 1.8, p.skin);
    // Tiny Poké Ball in hand
    g.fillCircle(26, 11, 1.8, '#e83838');
    g.set(26, 12, '#ffffff');
  } else {
    g.fillRect(8, 15, 2, 6, coatDark);
    g.fillRect(22, 15, 2, 6, coatDark);
    g.fillRect(8, 20, 2, 2, p.skin);
    g.fillRect(22, 20, 2, 2, p.skin);
  }

  // Head
  g.fillEllipse(16, 9, 4.5, 4.8, p.skin);
  g.fillRect(13, 12, 6, 2, skinDark);
  // Hair & headwear
  g.fillEllipse(16, 6.5, 5, 3, p.hair);
  g.fillRect(11, 7, 2, 4, p.hair);
  g.fillRect(19, 7, 2, 4, p.hair);

  if (p.hat) {
    g.fillRect(10, 4, 12, 3, p.hat);
    g.fillRect(11, 6, 10, 1, p.hatAccent ?? '#ffffff');
    if (p.pose === 'aqua') {
      // Aqua/Magma skull/horn emblem
      g.fillRect(15, 4, 2, 2, p.hatAccent ?? '#ffffff');
    }
  }

  // Eyes
  g.set(14, 9, '#182028');
  g.set(18, 9, '#182028');
  if (p.pose === 'scientist') {
    g.fillRect(13, 8, 3, 2, '#98d8f8');
    g.fillRect(17, 8, 3, 2, '#98d8f8');
  }
  if (trainerKey === 'wattson' || trainerKey === 'birch' || trainerKey === 'hiker') {
    g.fillRect(14, 11, 4, 2, p.hair);
  }

  g.applyOutline('#182028');
  return g.compile();
}

interface BallColors {
  top: string;
  bottom: string;
  band: string;
  accent?: string;
}

const BALL_PALETTES: Record<string, BallColors> = {
  poke_ball: { top: '#e83838', bottom: '#f8f8f8', band: '#242830' },
  great_ball: { top: '#3078e0', bottom: '#f8f8f8', band: '#242830', accent: '#e83838' },
  ultra_ball: { top: '#30343c', bottom: '#f8f8f8', band: '#242830', accent: '#f8d030' },
  master_ball: { top: '#7838a8', bottom: '#f8f8f8', band: '#242830', accent: '#f060a0' },
  premier_ball: { top: '#f8f8f8', bottom: '#f8f8f8', band: '#d83038' },
  nest_ball: { top: '#58b848', bottom: '#f0e8c8', band: '#242830', accent: '#c89850' },
  net_ball: { top: '#3898b8', bottom: '#f8f8f8', band: '#242830', accent: '#202830' },
  dive_ball: { top: '#4098e8', bottom: '#f0f8ff', band: '#204880', accent: '#a8e4ff' },
  timer_ball: { top: '#f4f4f8', bottom: '#f8f8f8', band: '#242830', accent: '#e04040' },
  repeat_ball: { top: '#e85830', bottom: '#f8f8f8', band: '#242830', accent: '#f8d840' },
  luxury_ball: { top: '#282830', bottom: '#282830', band: '#e8b838', accent: '#d83838' },
};

function buildPokeballSprite(ballId: string, frame: PokeballFrame): CompiledSprite {
  const key = ballId.toLowerCase();
  const pal = BALL_PALETTES[key] ?? BALL_PALETTES.poke_ball;
  const g = new PixelGrid(16, 16);

  if (frame === 'open') {
    // Upper shell hinged open + glowing capture beam core
    g.fillEllipse(8, 4, 4.5, 2.5, pal.top);
    g.fillRect(4, 6, 8, 2, '#fff8a8');
    g.fillRect(5, 7, 6, 3, '#ffffff');
    g.fillEllipse(8, 11, 4.5, 2.8, pal.bottom);
    g.fillRect(4, 9, 8, 1, pal.band);
    g.applyOutline('#182028');
    return g.compile();
  }

  // Standard 12px-diameter Poké Ball centered at (8, 8)
  for (let y = 3; y <= 12; y++) {
    for (let x = 3; x <= 12; x++) {
      const dx = x + 0.5 - 8;
      const dy = y + 0.5 - 8;
      if (dx * dx + dy * dy <= 22.5) {
        if (y < 7) {
          g.set(x, y, pal.top);
        } else if (y === 7 || y === 8) {
          g.set(x, y, pal.band);
        } else {
          g.set(x, y, pal.bottom);
        }
      }
    }
  }

  // Specialty ball markings
  if (pal.accent) {
    if (key === 'ultra_ball') {
      g.fillRect(5, 4, 1, 3, pal.accent);
      g.fillRect(10, 4, 1, 3, pal.accent);
      g.fillRect(6, 4, 4, 1, pal.accent);
    } else {
      g.fillRect(4, 5, 2, 2, pal.accent);
      g.fillRect(10, 5, 2, 2, pal.accent);
    }
  }

  // Center button
  const btnShift = frame === 'tilt_left' ? -1 : frame === 'tilt_right' ? 1 : 0;
  g.fillRect(7 + btnShift, 7, 2, 2, '#ffffff');
  // Specular gleam
  g.set(5, 4, '#ffffff');
  g.set(6, 4, shadeColor(pal.top, 1.35));

  if (frame === 'sparkle') {
    g.set(2, 2, '#f8e048');
    g.set(13, 3, '#f8e048');
    g.set(3, 13, '#f8e048');
    g.set(13, 12, '#f8e048');
  }

  g.applyOutline('#182028');
  return g.compile();
}

const trainerCache = new Map<string, CompiledSprite>();
const ballCache = new Map<string, CompiledSprite>();

/** Returns a compiled 32x32 GBA trainer battle sprite. */
export function getTrainerBattleSprite(
  trainerKey: string,
  options: { back?: boolean } = {},
): CompiledSprite {
  const back = Boolean(options.back);
  const cacheKey = `${trainerKey}:${back ? 'b' : 'f'}`;
  let cached = trainerCache.get(cacheKey);
  if (!cached) {
    cached = buildTrainerSprite(trainerKey, back);
    trainerCache.set(cacheKey, cached);
  }
  return cached;
}

/** Draws a trainer battle sprite onto CanvasRenderingContext2D. */
export function drawTrainerBattleSprite(
  ctx: CanvasRenderingContext2D,
  trainerKey: string,
  x: number,
  y: number,
  options: DrawSpriteOptions & { back?: boolean } = {},
): void {
  const sprite = getTrainerBattleSprite(trainerKey, { back: options.back });
  drawCompiledSprite(ctx, sprite, x, y, options);
}

/** Returns a compiled 16x16 Poké Ball sprite for the given ball ID and animation frame. */
export function getPokeballSprite(
  ballId = 'poke_ball',
  frame: PokeballFrame = 'closed',
): CompiledSprite {
  const cacheKey = `${ballId}:${frame}`;
  let cached = ballCache.get(cacheKey);
  if (!cached) {
    cached = buildPokeballSprite(ballId, frame);
    ballCache.set(cacheKey, cached);
  }
  return cached;
}

/** Draws a Poké Ball sprite onto CanvasRenderingContext2D. */
export function drawPokeballSprite(
  ctx: CanvasRenderingContext2D,
  ballId: string,
  x: number,
  y: number,
  options: DrawSpriteOptions & { frame?: PokeballFrame } = {},
): void {
  const sprite = getPokeballSprite(ballId, options.frame ?? 'closed');
  drawCompiledSprite(ctx, sprite, x, y, options);
}
