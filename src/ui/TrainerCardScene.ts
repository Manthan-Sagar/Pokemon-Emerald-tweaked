import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type BadgeId,
  type GameScene,
  type InputState,
} from '../types';
import {
  EMERALD_PALETTE,
  drawPixelText,
  drawWindow,
  renderTrainerSprite,
} from './primitives';
import {
  formatPlayTime,
  formatTrainerId,
  safePlaySfx,
  type UiContext,
} from './types';

export interface BadgeDisplayMeta {
  id: BadgeId;
  name: string;
  leader: string;
  city: string;
  color: string;
  highlight: string;
}

export const HOENN_BADGES: readonly BadgeDisplayMeta[] = [
  {
    id: 'stone',
    name: 'STONE BADGE',
    leader: 'ROXANNE',
    city: 'RUSTBORO',
    color: '#988878',
    highlight: '#d8c8b0',
  },
  {
    id: 'knuckle',
    name: 'KNUCKLE BADGE',
    leader: 'BRAWLY',
    city: 'DEWFORD',
    color: '#c85038',
    highlight: '#f89870',
  },
  {
    id: 'dynamo',
    name: 'DYNAMO BADGE',
    leader: 'WATTSON',
    city: 'MAUVILLE',
    color: '#e8c028',
    highlight: '#fff080',
  },
  {
    id: 'heat',
    name: 'HEAT BADGE',
    leader: 'FLANNERY',
    city: 'LAVARIDGE',
    color: '#e85828',
    highlight: '#f8a060',
  },
  {
    id: 'balance',
    name: 'BALANCE BADGE',
    leader: 'NORMAN',
    city: 'PETALBURG',
    color: '#8898b0',
    highlight: '#d8e4f8',
  },
  {
    id: 'feather',
    name: 'FEATHER BADGE',
    leader: 'WINONA',
    city: 'FORTREE',
    color: '#70a8e8',
    highlight: '#b8e0ff',
  },
  {
    id: 'mind',
    name: 'MIND BADGE',
    leader: 'TATE & LIZA',
    city: 'MOSSDEEP',
    color: '#d060b0',
    highlight: '#f8a8e0',
  },
  {
    id: 'rain',
    name: 'RAIN BADGE',
    leader: 'JUAN',
    city: 'SOOTOPOLIS',
    color: '#3880e0',
    highlight: '#88d0ff',
  },
];

export interface TrainerCardPayload {
  onClose?: () => void;
}

/** Authentic Emerald Trainer Card showing Player Info, Money, Pokédex, Play Time, and Hoenn Badges grid. */
export class TrainerCardScene implements GameScene<'trainer_card'> {
  readonly mode = 'trainer_card' as const;

  private readonly context: UiContext;
  private selectedBadgeIdx = 0;
  private onClose?: () => void;

  constructor(context: UiContext) {
    this.context = context;
  }

  enter(payload?: TrainerCardPayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as TrainerCardPayload) : {};
    this.onClose = p.onClose;
    this.selectedBadgeIdx = 0;
  }

  exit(): void {
    // No cleanup required
  }

  getSelectedBadgeIndex(): number {
    return this.selectedBadgeIdx;
  }

  private close(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.onClose) {
      this.onClose();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  update(_dtMs: number, input: InputState): void {
    if (input.justPressed.left) {
      this.selectedBadgeIdx = (this.selectedBadgeIdx + 7) % 8;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.right) {
      this.selectedBadgeIdx = (this.selectedBadgeIdx + 1) % 8;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.up || input.justPressed.down) {
      this.selectedBadgeIdx = (this.selectedBadgeIdx + 4) % 8;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b || input.justPressed.start) {
      this.close();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const save = this.context.getSaveState();
    const badges = save?.badges ?? [];

    const name = (save?.name ?? 'BRENDAN').toUpperCase();
    const money = save?.money ?? 0;
    const dexCaught = save?.pokedexCaught.length ?? 0;
    const playTime = formatPlayTime(save?.playTimeSeconds ?? 0);
    const spriteKey = save?.gender === 'girl' ? 'may' : 'brendan';

    const cardBg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/trainer_card_bg.png')
      : null;
    const badgesImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/badges.png')
      : null;

    if (cardBg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(cardBg, 0, 0);

      drawPixelText(
        ctx,
        `IDNo.${formatTrainerId(save?.trainerId ?? 0)}`,
        220,
        21,
        { color: EMERALD_PALETTE.textDark, align: 'right' },
      );

      drawPixelText(ctx, `NAME: ${name}`, 24, 42, { color: EMERALD_PALETTE.textDark });
      drawPixelText(ctx, `MONEY: $${money}`, 24, 62, { color: EMERALD_PALETTE.textDark });
      drawPixelText(ctx, `POKéDEX: ${dexCaught}`, 24, 78, { color: EMERALD_PALETTE.textDark });
      drawPixelText(ctx, `TIME: ${playTime}`, 24, 94, { color: EMERALD_PALETTE.textDark });

      renderTrainerSprite(ctx, this.context.sprites, spriteKey, 160, 42, 48);

      // 8 Hoenn badge slots along bottom row (x = 32 + i*24, y = 120)
      for (let i = 0; i < HOENN_BADGES.length; i++) {
        const meta = HOENN_BADGES[i];
        const earned = badges.includes(meta.id);
        const bx = 32 + i * 24;
        const by = 120;
        if (i === this.selectedBadgeIdx) {
          ctx.strokeStyle = '#f8e040';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx - 1, by - 1, 18, 18);
        }
        if (earned && badgesImg) {
          ctx.drawImage(badgesImg, i * 16, 0, 16, 16, bx, by, 16, 16);
        }
      }

      const activeBadge = HOENN_BADGES[this.selectedBadgeIdx];
      const hasActive = badges.includes(activeBadge.id);
      const footer = hasActive
        ? `${activeBadge.name} - ${activeBadge.leader} (${activeBadge.city})`
        : `${activeBadge.city} GYM - UNEARNED`;
      drawPixelText(ctx, footer, 224, 110, {
        color: '#ffffff',
        shadowColor: '#205030',
        align: 'right',
      });
      return;
    }

    ctx.fillStyle = '#0f3f30';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    // Outer Trainer Card frame
    const cardFill = badges.length >= 3 ? '#d8f4e4' : '#e8f4ec';
    drawWindow(ctx, 8, 6, 224, 148, { style: 'emerald', fill: cardFill });

    // Top banner strip
    ctx.fillStyle = '#187854';
    ctx.fillRect(14, 12, 212, 15);
    drawPixelText(ctx, 'TRAINER CARD', 20, 16, {
      color: '#ffffff',
      shadowColor: '#0c3c28',
    });
    drawPixelText(
      ctx,
      `IDNo.${formatTrainerId(save?.trainerId ?? 0)}`,
      220,
      16,
      {
        color: '#f8e880',
        shadowColor: '#0c3c28',
        align: 'right',
      },
    );

    drawPixelText(ctx, `NAME: ${name}`, 20, 33, { color: EMERALD_PALETTE.textDark });
    drawPixelText(ctx, `MONEY: $${money}`, 20, 45, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, `POKéDEX: ${dexCaught}`, 20, 57, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, `TIME: ${playTime}`, 20, 69, {
      color: EMERALD_PALETTE.textDark,
    });

    // Right Trainer portrait frame
    drawWindow(ctx, 164, 31, 56, 48, { style: 'standard', fill: '#f8f8f0' });
    renderTrainerSprite(ctx, this.context.sprites, spriteKey, 176, 37, 34);

    // Badges grid (2 rows x 4 cols)
    drawWindow(ctx, 16, 82, 208, 64, { style: 'hud', fill: '#e8e4d0' });
    drawPixelText(ctx, `HOENN BADGES (${badges.length}/8)`, 22, 87, {
      color: EMERALD_PALETTE.emeraldDeep,
    });

    for (let i = 0; i < HOENN_BADGES.length; i++) {
      const meta = HOENN_BADGES[i];
      const earned = badges.includes(meta.id);
      const col = i % 4;
      const row = Math.floor(i / 4);
      const bx = 24 + col * 48;
      const by = 98 + row * 17;
      const selected = i === this.selectedBadgeIdx;

      ctx.fillStyle = selected ? '#38b880' : '#b8b098';
      ctx.fillRect(bx - 2, by - 1, 44, 15);
      ctx.fillStyle = earned ? '#f8f8f0' : '#c8c4b4';
      ctx.fillRect(bx - 1, by, 42, 13);

      // Badge emblem pixel icon
      if (earned) {
        ctx.fillStyle = '#202830';
        ctx.fillRect(bx + 2, by + 2, 9, 9);
        ctx.fillStyle = meta.color;
        ctx.fillRect(bx + 3, by + 3, 7, 7);
        ctx.fillStyle = meta.highlight;
        ctx.fillRect(bx + 4, by + 4, 3, 3);
      } else {
        ctx.fillStyle = '#908c80';
        ctx.fillRect(bx + 3, by + 3, 7, 7);
      }

      drawPixelText(ctx, meta.id.slice(0, 4).toUpperCase(), bx + 13, by + 3, {
        color: earned ? EMERALD_PALETTE.textDark : '#807c70',
        shadowColor: null,
      });
    }

    const activeBadge = HOENN_BADGES[this.selectedBadgeIdx];
    const hasActive = badges.includes(activeBadge.id);
    const fullFooter = `${activeBadge.name} - ${activeBadge.leader} (${activeBadge.city})`;
    const footer = hasActive
      ? fullFooter.length > 32
        ? `${activeBadge.name} - ${activeBadge.leader}`
        : fullFooter
      : `${activeBadge.city} GYM - UNEARNED`;
    drawPixelText(ctx, footer, 120, 135, {
      color: hasActive ? EMERALD_PALETTE.emeraldDeep : '#706c60',
      align: 'center',
      shadowColor: null,
    });
  }
}
