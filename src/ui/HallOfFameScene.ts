import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonInstance,
} from '../types';
import {
  EMERALD_PALETTE,
  drawPixelText,
  drawWindow,
  renderPokemonSprite,
} from './primitives';
import {
  formatPlayTime,
  formatTrainerId,
  getPokemonDisplayName,
  safePlayBgm,
  safePlaySfx,
  type UiContext,
} from './types';

export interface HallOfFamePayload {
  onComplete?: () => void;
}

type HofStage = 'confetti' | 'party' | 'credits';

const CREDITS_LINES: readonly string[] = [
  'POKéMON EMERALD',
  'WEB EDITION',
  '',
  'HOENN LEAGUE CHAMPION',
  '',
  'PRODUCED IN HOENN',
  'LITTLEROOT TO EVER GRANDE',
  '',
  'GYM LEADERS',
  'ROXANNE  - RUSTBORO',
  'BRAWLY   - DEWFORD',
  'WATTSON  - MAUVILLE',
  'FLANNERY - LAVARIDGE',
  'NORMAN   - PETALBURG',
  'WINONA   - FORTREE',
  'TATE & LIZA - MOSSDEEP',
  'JUAN     - SOOTOPOLIS',
  '',
  'ELITE FOUR',
  'SIDNEY  - DARK',
  'PHOEBE  - GHOST',
  'GLACIA  - ICE',
  'DRAKE   - DRAGON',
  '',
  'CHAMPION WALLACE',
  '',
  'THANK YOU FOR PLAYING!',
  'PRESS A OR START TO CONTINUE',
];

export class HallOfFameScene implements GameScene<'credits'> {
  readonly mode = 'credits' as const;

  private readonly context: UiContext;
  private onCompleteCallback?: () => void;
  private stage: HofStage = 'confetti';
  private timerMs = 0;
  private partyIndex = 0;
  private scrollY = GBA_HEIGHT;

  constructor(context: UiContext) {
    this.context = context;
  }

  enter(payload?: HallOfFamePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as HallOfFamePayload) : null;
    this.onCompleteCallback = p?.onComplete;
    this.stage = 'confetti';
    this.timerMs = 0;
    this.partyIndex = 0;
    this.scrollY = GBA_HEIGHT;
    safePlayBgm(this.context, 'hall_of_fame');
    safePlaySfx(this.context, 'level_up');
  }

  exit(): void {
    this.onCompleteCallback = undefined;
  }

  getStage(): HofStage {
    return this.stage;
  }

  private getParty(): readonly PokemonInstance[] {
    const save = this.context.getSaveState();
    return save ? save.party.filter((m) => !m.isEgg) : [];
  }

  private finishCredits(): void {
    safePlaySfx(this.context, 'confirm');
    const cb = this.onCompleteCallback;
    this.onCompleteCallback = undefined;
    cb?.();
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;
    const party = this.getParty();

    if (this.stage === 'confetti') {
      if (input.justPressed.a || input.justPressed.start || this.timerMs >= 1600) {
        this.stage = party.length > 0 ? 'party' : 'credits';
        this.timerMs = 0;
        this.partyIndex = 0;
        if (this.stage === 'party') {
          safePlaySfx(this.context, 'confirm');
        }
      }
      return;
    }

    if (this.stage === 'party') {
      const advance = input.justPressed.a || input.justPressed.right || this.timerMs >= 1800;
      if (advance) {
        this.timerMs = 0;
        if (this.partyIndex + 1 < party.length) {
          this.partyIndex += 1;
          safePlaySfx(this.context, 'cursor');
        } else {
          this.stage = 'credits';
          this.scrollY = GBA_HEIGHT;
          safePlaySfx(this.context, 'confirm');
        }
      } else if (input.justPressed.start) {
        this.stage = 'credits';
        this.scrollY = GBA_HEIGHT;
      }
      return;
    }

    // credits roll
    this.scrollY -= (dtMs / 1000) * 18;
    const endScrollY = -(CREDITS_LINES.length * 13 + 30);
    if (input.justPressed.a || input.justPressed.start || this.scrollY <= endScrollY) {
      this.finishCredits();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const save = this.context.getSaveState();
    const party = this.getParty();

    // Rich Emerald Hall of Fame gradient backdrop
    ctx.fillStyle = '#0c2820';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    ctx.fillStyle = '#144838';
    ctx.fillRect(0, 18, GBA_WIDTH, GBA_HEIGHT - 36);

    // Subtle animated sparkles
    for (let i = 0; i < 14; i++) {
      const sx = (i * 37 + Math.floor(this.timerMs * 0.02)) % GBA_WIDTH;
      const sy = (i * 23 + Math.floor(this.timerMs * 0.03)) % GBA_HEIGHT;
      ctx.fillStyle = i % 2 === 0 ? '#f8e058' : '#78e8b0';
      ctx.fillRect(sx, sy, 2, 2);
    }

    if (this.stage === 'confetti') {
      drawWindow(ctx, 18, 28, GBA_WIDTH - 36, 104, { style: 'emerald' });
      drawPixelText(ctx, 'WELCOME TO THE', GBA_WIDTH / 2, 46, {
        align: 'center',
        color: EMERALD_PALETTE.emeraldDeep,
      });
      drawPixelText(ctx, 'HALL OF FAME!', GBA_WIDTH / 2, 62, {
        align: 'center',
        color: EMERALD_PALETTE.textGold,
      });
      if (save) {
        drawPixelText(ctx, `CHAMPION ${save.name.toUpperCase()}`, GBA_WIDTH / 2, 84, {
          align: 'center',
          color: EMERALD_PALETTE.textDark,
        });
        drawPixelText(
          ctx,
          `BADGES ${save.badges.length}  TIME ${formatPlayTime(save.playTimeSeconds)}`,
          GBA_WIDTH / 2,
          102,
          { align: 'center', color: EMERALD_PALETTE.borderMid },
        );
      }
      return;
    }

    if (this.stage === 'party') {
      const mon = party[Math.min(this.partyIndex, Math.max(0, party.length - 1))];
      drawWindow(ctx, 14, 14, GBA_WIDTH - 28, GBA_HEIGHT - 28, { style: 'emerald' });
      drawPixelText(ctx, `HALL OF FAME NO. ${this.partyIndex + 1}`, GBA_WIDTH / 2, 22, {
        align: 'center',
        color: EMERALD_PALETTE.emeraldDeep,
      });

      if (mon) {
        const sp = this.context.data.getSpecies(mon.speciesId);
        renderPokemonSprite(
          ctx,
          this.context.sprites,
          sp,
          mon.speciesId,
          GBA_WIDTH / 2 - 28,
          36,
          56,
          { shiny: mon.shiny },
        );
        const name = getPokemonDisplayName(mon, this.context.data);
        drawPixelText(ctx, `${name}  Lv.${mon.level}`, GBA_WIDTH / 2, 98, {
          align: 'center',
          color: EMERALD_PALETTE.textDark,
        });
        if (save) {
          drawPixelText(
            ctx,
            `OT/${save.name.toUpperCase()}  IDNo.${formatTrainerId(save.trainerId)}`,
            GBA_WIDTH / 2,
            114,
            { align: 'center', color: EMERALD_PALETTE.borderMid },
          );
        }
      }
      drawPixelText(ctx, 'A: NEXT   START: SKIP', GBA_WIDTH / 2, 130, {
        align: 'center',
        color: EMERALD_PALETTE.textBlue,
      });
      return;
    }

    // Credits stage
    ctx.fillStyle = '#081812';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    for (let i = 0; i < CREDITS_LINES.length; i++) {
      const line = CREDITS_LINES[i];
      if (!line) continue;
      const ly = Math.round(this.scrollY + i * 13);
      if (ly < -12 || ly > GBA_HEIGHT + 12) continue;
      const isHeader =
        line.includes('POKéMON') ||
        line.includes('CHAMPION') ||
        line.includes('LEADERS') ||
        line.includes('ELITE FOUR') ||
        line.includes('THANK YOU');
      drawPixelText(ctx, line, GBA_WIDTH / 2, ly, {
        align: 'center',
        color: isHeader ? '#f8e058' : '#f0f8f4',
        shadowColor: '#040c08',
      });
    }
  }
}
