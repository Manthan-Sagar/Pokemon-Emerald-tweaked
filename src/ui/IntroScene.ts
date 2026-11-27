import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PlayerGender,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawWindow,
  renderPokemonSprite,
  renderTrainerSprite,
} from './primitives';
import { safePlayBgm, safePlaySfx, type IntroResult, type UiContext } from './types';

export interface IntroScenePayload {
  onComplete?: (result: IntroResult) => void;
  skipDialogue?: boolean;
}

const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'],
  ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'],
  ['U', 'V', 'W', 'X', 'Y', 'Z', '-', '!', '?', '.'],
  ['0', '1', '2', '3', '4', '5', '6', '7', 'DEL', 'OK'],
];

const MAX_NAME_LENGTH = 7;

export function getPresetNames(gender: PlayerGender): readonly string[] {
  return gender === 'girl'
    ? ['MAY', 'SAPPHIR', 'DAWN', 'EMERALD']
    : ['BRENDAN', 'ASH', 'LANDON', 'EMERALD'];
}

/** Professor Birch Intro -> Boy/Girl Visual Selector -> Preset/A-Z Keyboard Naming Screen. */
export class IntroScene implements GameScene<'intro'> {
  readonly mode = 'intro' as const;

  private readonly context: UiContext;
  private readonly dialogue: DialogueOverlay;
  private step: 'birch_intro' | 'gender' | 'name' | 'birch_outro' = 'birch_intro';
  private gender: PlayerGender = 'boy';
  private nameValue = '';
  private presetCursor = 0;
  private focusArea: 'presets' | 'keyboard' = 'presets';
  private keyRow = 0;
  private keyCol = 0;
  private animTimerMs = 0;
  private payload: IntroScenePayload = {};

  constructor(context: UiContext, payload: IntroScenePayload = {}) {
    this.context = context;
    this.payload = payload;
    this.dialogue = new DialogueOverlay(context);
  }

  enter(payload?: IntroScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    if (payload && typeof payload === 'object') {
      this.payload = { ...this.payload, ...(payload as IntroScenePayload) };
    }
    this.gender = 'boy';
    this.nameValue = 'BRENDAN';
    this.presetCursor = 0;
    this.focusArea = 'presets';
    this.keyRow = 0;
    this.keyCol = 0;
    this.animTimerMs = 0;
    safePlayBgm(this.context, 'birch_lab');

    if (this.payload.skipDialogue) {
      this.step = 'gender';
      this.dialogue.close();
      return;
    }

    this.step = 'birch_intro';
    this.dialogue.open(
      [
        'Hi! Sorry to keep you waiting!',
        'Welcome to the world of POKéMON!',
        'My name is BIRCH. Everyone calls me the POKéMON PROFESSOR.',
        'Tell me about yourself! Are you a boy? Or are you a girl?',
      ],
      {
        speaker: 'PROF. BIRCH',
        onComplete: () => {
          this.step = 'gender';
        },
      },
    );
  }

  exit(): void {
    this.dialogue.close();
  }

  getStep(): 'birch_intro' | 'gender' | 'name' | 'birch_outro' {
    return this.step;
  }

  getSelectedGender(): PlayerGender {
    return this.gender;
  }

  getName(): string {
    return this.nameValue;
  }

  getDialogue(): DialogueOverlay {
    return this.dialogue;
  }

  private startOutro(): void {
    const finalName =
      this.nameValue.trim().length > 0
        ? this.nameValue.trim().slice(0, MAX_NAME_LENGTH).toUpperCase()
        : this.gender === 'girl'
          ? 'MAY'
          : 'BRENDAN';
    this.nameValue = finalName;

    const save = this.context.getSaveState();
    if (save) {
      save.name = finalName;
      save.gender = this.gender;
    }

    if (this.payload.skipDialogue) {
      this.payload.onComplete?.({ name: finalName, gender: this.gender });
      return;
    }

    this.step = 'birch_outro';
    this.dialogue.open(
      [
        `So it's ${finalName}!`,
        `You're moving to my hometown of LITTLEROOT TOWN.`,
        'All right, are you ready? Your very own adventure is about to unfold!',
      ],
      {
        speaker: 'PROF. BIRCH',
        onComplete: () => {
          if (this.payload.onComplete) {
            this.payload.onComplete({ name: finalName, gender: this.gender });
          } else {
            this.context.setScreen?.('overworld');
          }
        },
      },
    );
  }

  private updateGenderStep(input: InputState): void {
    if (input.justPressed.left || input.justPressed.right) {
      this.gender = this.gender === 'boy' ? 'girl' : 'boy';
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a || input.justPressed.start) {
      safePlaySfx(this.context, 'confirm');
      this.nameValue = this.gender === 'girl' ? 'MAY' : 'BRENDAN';
      this.presetCursor = 0;
      this.focusArea = 'presets';
      this.keyRow = 0;
      this.keyCol = 0;
      this.step = 'name';
    }
  }

  private updateNameStep(input: InputState): void {
    const presets = getPresetNames(this.gender);

    if (input.justPressed.start) {
      safePlaySfx(this.context, 'confirm');
      this.startOutro();
      return;
    }

    if (this.focusArea === 'presets') {
      if (input.justPressed.up) {
        this.presetCursor = (this.presetCursor + presets.length - 1) % presets.length;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.down) {
        if (this.presetCursor < presets.length - 1) {
          this.presetCursor++;
        } else {
          this.focusArea = 'keyboard';
          this.keyRow = 0;
          this.keyCol = 0;
        }
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.right) {
        this.focusArea = 'keyboard';
        this.keyRow = 0;
        this.keyCol = 0;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.a) {
        this.nameValue = presets[this.presetCursor];
        safePlaySfx(this.context, 'confirm');
        // Move focus directly to OK button so pressing A again confirms
        this.focusArea = 'keyboard';
        this.keyRow = 3;
        this.keyCol = 9;
        return;
      }
      if (input.justPressed.b) {
        if (this.nameValue.length > 0) {
          this.nameValue = this.nameValue.slice(0, -1);
          safePlaySfx(this.context, 'cancel');
        } else {
          safePlaySfx(this.context, 'cancel');
          this.step = 'gender';
        }
        return;
      }
      return;
    }

    // Keyboard grid navigation
    const cols = KEYBOARD_ROWS[this.keyRow].length;
    if (input.justPressed.left) {
      if (this.keyCol === 0) {
        this.focusArea = 'presets';
      } else {
        this.keyCol--;
      }
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.right) {
      this.keyCol = (this.keyCol + 1) % cols;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.up) {
      this.keyRow = (this.keyRow + KEYBOARD_ROWS.length - 1) % KEYBOARD_ROWS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.keyRow = (this.keyRow + 1) % KEYBOARD_ROWS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b) {
      if (this.nameValue.length > 0) {
        this.nameValue = this.nameValue.slice(0, -1);
        safePlaySfx(this.context, 'cancel');
      } else {
        safePlaySfx(this.context, 'cancel');
        this.step = 'gender';
      }
      return;
    }
    if (input.justPressed.a) {
      const token = KEYBOARD_ROWS[this.keyRow][this.keyCol];
      if (token === 'DEL') {
        if (this.nameValue.length > 0) {
          this.nameValue = this.nameValue.slice(0, -1);
          safePlaySfx(this.context, 'cancel');
        }
      } else if (token === 'OK') {
        safePlaySfx(this.context, 'confirm');
        this.startOutro();
      } else if (this.nameValue.length < MAX_NAME_LENGTH) {
        this.nameValue += token;
        safePlaySfx(this.context, 'confirm');
      } else {
        safePlaySfx(this.context, 'bump');
      }
    }
  }

  update(dtMs: number, input: InputState): void {
    this.animTimerMs += dtMs;

    if (this.step === 'birch_intro' || this.step === 'birch_outro') {
      this.dialogue.update(dtMs, input);
      return;
    }

    if (this.step === 'gender') {
      this.updateGenderStep(input);
      return;
    }

    this.updateNameStep(input);
  }

  private renderBirchStage(ctx: CanvasRenderingContext2D): void {
    // Authentic Emerald Birch Speech emerald-teal backdrop
    ctx.fillStyle = '#387868';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    ctx.fillStyle = '#509880';
    ctx.fillRect(0, 18, GBA_WIDTH, 92);
    ctx.fillStyle = '#68b090';
    ctx.fillRect(0, 40, GBA_WIDTH, 56);

    // Authentic pixel-stepped oval platform/spotlight under Prof. Birch & Lotad
    const drawPixelOval = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      color: string,
    ): void => {
      ctx.fillStyle = color;
      for (let dy = -ry; dy <= ry; dy++) {
        const norm = dy / (ry + 0.5);
        const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - norm * norm)));
        if (span > 0) {
          ctx.fillRect(cx - span, cy + dy, span * 2, 1);
        }
      }
    };

    drawPixelOval(124, 84, 60, 13, '#488870');
    drawPixelOval(124, 83, 56, 11, '#98d8b8');
    drawPixelOval(124, 83, 47, 8, '#c8eed8');
    drawPixelOval(124, 83, 36, 5, '#eefcf4');

    // Subtle ground shadows beneath Birch and Lotad
    drawPixelOval(112, 85, 16, 3, '#78b898');
    drawPixelOval(146, 85, 12, 3, '#78b898');

    const birchImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/birch.png')
      : null;
    if (birchImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(birchImg, 84, 24);
    } else {
      renderTrainerSprite(ctx, this.context.sprites, 'birch', 88, 30, 44);
    }

    const lotad = this.context.data.getSpecies('lotad');
    renderPokemonSprite(ctx, this.context.sprites, lotad, 'lotad', 124, 46, 44);

    this.dialogue.render(ctx);
  }

  private renderGenderStage(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#387868';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    ctx.fillStyle = '#509880';
    ctx.fillRect(0, 28, GBA_WIDTH, 102);

    drawWindow(ctx, 16, 8, 208, 24, { style: 'emerald' });
    drawPixelText(ctx, 'ARE YOU A BOY OR A GIRL?', 120, 16, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });

    const boySelected = this.gender === 'boy';
    drawWindow(ctx, 22, 36, 88, 90, {
      style: boySelected ? 'emerald' : 'standard',
      fill: boySelected ? '#e8f8ff' : '#d8e0e4',
    });
    renderTrainerSprite(ctx, this.context.sprites, 'brendan', 34, 42, 64);
    if (boySelected) {
      drawCursorArrow(ctx, 32, 108);
    }
    drawPixelText(ctx, 'BOY', 68, 108, {
      color: EMERALD_PALETTE.textBlue,
      align: 'center',
    });

    const girlSelected = this.gender === 'girl';
    drawWindow(ctx, 130, 36, 88, 90, {
      style: girlSelected ? 'emerald' : 'standard',
      fill: girlSelected ? '#fff0f4' : '#d8e0e4',
    });
    renderTrainerSprite(ctx, this.context.sprites, 'may', 142, 42, 64);
    if (girlSelected) {
      drawCursorArrow(ctx, 140, 108);
    }
    drawPixelText(ctx, 'GIRL', 176, 108, {
      color: EMERALD_PALETTE.textRed,
      align: 'center',
    });

    drawWindow(ctx, 16, 132, 208, 22, { style: 'standard' });
    drawPixelText(ctx, 'LEFT/RIGHT: PICK   A: CONFIRM', 120, 139, {
      color: EMERALD_PALETTE.textDark,
      align: 'center',
    });
  }

  private renderNameStage(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#143228';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    // Top name input box
    drawWindow(ctx, 8, 6, 224, 42, { style: 'emerald' });
    renderTrainerSprite(
      ctx,
      this.context.sprites,
      this.gender === 'girl' ? 'may' : 'brendan',
      16,
      11,
      32,
    );
    drawPixelText(ctx, 'YOUR NAME?', 58, 13, {
      color: EMERALD_PALETTE.emeraldDeep,
    });

    for (let i = 0; i < MAX_NAME_LENGTH; i++) {
      const slotX = 58 + i * 16;
      const ch = this.nameValue[i] ?? '';
      drawPixelText(ctx, ch, slotX + 2, 26, {
        color: EMERALD_PALETTE.textDark,
      });
      const activeSlot =
        i === this.nameValue.length && Math.floor(this.animTimerMs / 260) % 2 === 0;
      ctx.fillStyle = activeSlot
        ? EMERALD_PALETTE.cursorRed
        : EMERALD_PALETTE.borderMid;
      ctx.fillRect(slotX, 36, 12, 2);
    }

    // Left quick presets
    const presets = getPresetNames(this.gender);
    drawWindow(ctx, 8, 52, 66, 98, { style: 'standard' });
    drawPixelText(ctx, 'PRESETS', 16, 58, {
      color: EMERALD_PALETTE.emeraldDeep,
    });
    for (let i = 0; i < presets.length; i++) {
      const py = 74 + i * 17;
      const selected = this.focusArea === 'presets' && this.presetCursor === i;
      if (selected) {
        drawCursorArrow(ctx, 13, py);
      }
      drawPixelText(ctx, presets[i], 21, py, {
        color: selected ? EMERALD_PALETTE.textRed : EMERALD_PALETTE.textDark,
      });
    }

    // Right A-Z keyboard grid
    drawWindow(ctx, 78, 52, 154, 98, { style: 'standard' });
    for (let r = 0; r < KEYBOARD_ROWS.length; r++) {
      const row = KEYBOARD_ROWS[r];
      for (let c = 0; c < row.length; c++) {
        const token = row[c];
        const kx = 86 + c * 14;
        const ky = 64 + r * 20;
        const selected =
          this.focusArea === 'keyboard' && this.keyRow === r && this.keyCol === c;

        if (selected) {
          ctx.fillStyle = '#c8f0dc';
          ctx.fillRect(kx - 2, ky - 2, token.length > 1 ? 19 : 11, 12);
        }

        const label = token === 'DEL' ? 'DL' : token;
        drawPixelText(ctx, label, kx, ky, {
          color:
            token === 'OK'
              ? EMERALD_PALETTE.emeraldDeep
              : token === 'DEL'
                ? EMERALD_PALETTE.textRed
                : selected
                  ? EMERALD_PALETTE.textBlue
                  : EMERALD_PALETTE.textDark,
        });
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.step === 'birch_intro' || this.step === 'birch_outro') {
      this.renderBirchStage(ctx);
      return;
    }
    if (this.step === 'gender') {
      this.renderGenderStage(ctx);
      return;
    }
    this.renderNameStage(ctx);
  }
}
