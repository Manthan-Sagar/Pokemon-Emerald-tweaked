import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonType,
  type StarterId,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawFallbackPokeball,
  drawPixelText,
  drawTypeBadge,
  drawWindow,
  renderPokemonSprite,
} from './primitives';
import { safePlaySfx, type StarterSelectPayload, type UiContext } from './types';

interface StarterDescriptor {
  id: StarterId;
  name: string;
  type: PokemonType;
  category: string;
  ballX: number;
  ballY: number;
}

const STARTERS: readonly StarterDescriptor[] = [
  {
    id: 'treecko',
    name: 'TREECKO',
    type: 'grass',
    category: 'WOOD GECKO',
    ballX: 52,
    ballY: 60,
  },
  {
    id: 'torchic',
    name: 'TORCHIC',
    type: 'fire',
    category: 'CHICK POKéMON',
    ballX: 120,
    ballY: 74,
  },
  {
    id: 'mudkip',
    name: 'MUDKIP',
    type: 'water',
    category: 'MUD FISH',
    ballX: 188,
    ballY: 60,
  },
];

/** Professor Birch's Bag briefcase scene for choosing Treecko, Torchic, or Mudkip. */
export class StarterSelectScene implements GameScene<'starter_select'> {
  readonly mode = 'starter_select' as const;

  private readonly context: UiContext;
  private readonly confirmOverlay: DialogueOverlay;
  private selectedIndex = 0;
  private confirmOpen = false;
  private animTimerMs = 0;
  private onSelectCallback?: (starterId: StarterId) => void;

  constructor(context: UiContext) {
    this.context = context;
    this.confirmOverlay = new DialogueOverlay(context);
  }

  enter(payload?: StarterSelectPayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as StarterSelectPayload) : {};
    this.onSelectCallback = p.onSelect;
    this.selectedIndex = 0;
    this.confirmOpen = false;
    this.animTimerMs = 0;
    this.confirmOverlay.close();
  }

  exit(): void {
    this.confirmOverlay.close();
  }

  getSelectedStarter(): StarterId {
    return STARTERS[this.selectedIndex].id;
  }

  isConfirming(): boolean {
    return this.confirmOpen;
  }

  private openConfirmation(): void {
    const starter = STARTERS[this.selectedIndex];
    const typeLabel = starter.type.toUpperCase();
    this.confirmOpen = true;
    safePlaySfx(this.context, 'confirm');
    this.confirmOverlay.open(
      [`Do you choose this ${typeLabel} POKéMON, ${starter.name}?`],
      {
        textSpeed: 'fast',
        instant: true,
        choices: ['YES', 'NO'],
        onChoice: (idx) => {
          this.confirmOpen = false;
          if (idx === 0) {
            safePlaySfx(this.context, 'item_get');
            this.context.playCry?.(starter.id);
            this.onSelectCallback?.(starter.id);
          } else {
            safePlaySfx(this.context, 'cancel');
          }
        },
        onChoiceCancel: () => {
          this.confirmOpen = false;
        },
      },
    );
  }

  update(dtMs: number, input: InputState): void {
    this.animTimerMs += dtMs;

    if (this.confirmOpen) {
      this.confirmOverlay.update(dtMs, input);
      return;
    }

    if (input.justPressed.left || input.justPressed.up) {
      this.selectedIndex = (this.selectedIndex + STARTERS.length - 1) % STARTERS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.right || input.justPressed.down) {
      this.selectedIndex = (this.selectedIndex + 1) % STARTERS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.a || input.justPressed.start) {
      this.openConfirmation();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const bgImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/starter_bg.png')
      : null;
    const bagImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/starter_bag.png')
      : null;

    if (bgImg && bagImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bgImg, 0, 0);
      ctx.drawImage(bagImg, 0, 0);
    } else {
      // Deep emerald/blue backdrop
      ctx.fillStyle = '#183858';
      ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
      ctx.fillStyle = '#204870';
      ctx.fillRect(0, 0, GBA_WIDTH, 70);

      // Open briefcase container
      ctx.fillStyle = '#482818';
      ctx.fillRect(26, 62, 188, 66);
      ctx.fillStyle = '#784828';
      ctx.fillRect(29, 65, 182, 60);
      ctx.fillStyle = '#c8a878';
      ctx.fillRect(34, 70, 172, 50);
    }

    // Three Poké Balls around Birch's open bag (unobstructed!)
    for (let i = 0; i < STARTERS.length; i++) {
      const s = STARTERS[i];
      const selected = i === this.selectedIndex;
      const bounce = selected && Math.floor(this.animTimerMs / 200) % 2 === 0 ? -3 : 0;

      const ballSheet = canDrawEmeraldImage(ctx)
        ? getEmeraldAsset('intro/pokeball_selection.png')
        : null;
      if (ballSheet) {
        ctx.imageSmoothingEnabled = false;
        const frame = selected ? 1 : 0;
        ctx.drawImage(
          ballSheet,
          0,
          frame * 32,
          32,
          32,
          s.ballX - 16,
          s.ballY + bounce - 16,
          32,
          32,
        );
      } else if (this.context.sprites?.drawPokeball) {
        this.context.sprites.drawPokeball(ctx, 'poke_ball', s.ballX, s.ballY + bounce, {
          open: selected,
        });
      } else {
        drawFallbackPokeball(ctx, 'poke_ball', s.ballX, s.ballY + bounce, 10, selected);
      }

      if (selected) {
        drawCursorArrow(ctx, s.ballX - 18, s.ballY + bounce - 3);
      }

      drawPixelText(ctx, s.name, s.ballX, s.ballY + 14, {
        color: selected ? '#fff078' : '#f8f8f8',
        shadowColor: '#281810',
        align: 'center',
      });
    }

    // Compact selected Pokémon preview strip below the bag (never covering Birch's bag!)
    const current = STARTERS[this.selectedIndex];
    const species = this.context.data.getSpecies(current.id);
    drawWindow(ctx, 8, 99, 224, 30, { style: 'emerald' });

    renderPokemonSprite(
      ctx,
      this.context.sprites,
      species,
      current.id,
      14,
      100,
      28,
    );

    drawPixelText(ctx, species?.name.toUpperCase() ?? current.name, 48, 104, {
      color: EMERALD_PALETTE.textDark,
    });
    drawTypeBadge(
      ctx,
      species?.types[0] ?? current.type,
      178,
      103,
      46,
    );
    drawPixelText(ctx, (species?.category?.toUpperCase() ?? current.category) + ' POKéMON', 48, 116, {
      color: EMERALD_PALETTE.emeraldDeep,
    });

    if (this.confirmOpen) {
      this.confirmOverlay.render(ctx);
    } else {
      drawWindow(ctx, 4, 132, 232, 24, { style: 'standard' });
      drawPixelText(ctx, 'CHOOSE A POKéMON! (LEFT/RIGHT, A)', 120, 140, {
        color: EMERALD_PALETTE.textDark,
        align: 'center',
      });
    }
  }
}
