import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameOptions,
  type GameScene,
  type InputState,
} from '../types';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawWindow,
} from './primitives';
import { safePlaySfx, type UiContext } from './types';

export interface OptionsScenePayload {
  options?: GameOptions;
  onSave?: (options: GameOptions) => void;
  onCancel?: () => void;
}

const OPTION_ROWS = [
  'TEXT SPEED',
  'BATTLE SCENE',
  'BATTLE STYLE',
  'SOUND',
  'MUTE',
  'VOLUME',
  'CONFIRM',
] as const;

const TEXT_SPEEDS: readonly GameOptions['textSpeed'][] = ['slow', 'medium', 'fast'];
const BATTLE_STYLES: readonly GameOptions['battleStyle'][] = ['shift', 'set'];
const SOUND_MODES: readonly GameOptions['soundMode'][] = ['mono', 'stereo'];

/** GBA Emerald Options Menu configuring text speed, battle scene/style, sound, mute, and volume. */
export class OptionsScene implements GameScene<'options'> {
  readonly mode = 'options' as const;

  private readonly context: UiContext;
  private cursor = 0;
  private draft: GameOptions = {
    textSpeed: 'medium',
    battleScene: true,
    battleStyle: 'shift',
    soundMode: 'stereo',
    muted: false,
    volume: 0.7,
  };
  private original: GameOptions = { ...this.draft };
  private payload: OptionsScenePayload = {};

  constructor(context: UiContext) {
    this.context = context;
  }

  enter(payload?: OptionsScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    this.payload =
      payload && typeof payload === 'object' ? (payload as OptionsScenePayload) : {};
    const saveOptions = this.context.getSaveState()?.options;
    const source = this.payload.options ?? saveOptions ?? this.draft;
    this.original = { ...source };
    this.draft = { ...source };
    this.cursor = 0;
  }

  exit(): void {
    // Nothing persistent outside save options
  }

  getCursorIndex(): number {
    return this.cursor;
  }

  getDraftOptions(): GameOptions {
    return { ...this.draft };
  }

  private applyAudioPreview(): void {
    this.context.audio?.setMuted(this.draft.muted);
    this.context.audio?.setVolume(this.draft.volume);
  }

  private adjustRow(delta: -1 | 1): void {
    const row = OPTION_ROWS[this.cursor];
    switch (row) {
      case 'TEXT SPEED': {
        const idx = TEXT_SPEEDS.indexOf(this.draft.textSpeed);
        const next = (idx + delta + TEXT_SPEEDS.length) % TEXT_SPEEDS.length;
        this.draft.textSpeed = TEXT_SPEEDS[next];
        break;
      }
      case 'BATTLE SCENE':
        this.draft.battleScene = !this.draft.battleScene;
        break;
      case 'BATTLE STYLE': {
        const idx = BATTLE_STYLES.indexOf(this.draft.battleStyle);
        const next = (idx + delta + BATTLE_STYLES.length) % BATTLE_STYLES.length;
        this.draft.battleStyle = BATTLE_STYLES[next];
        break;
      }
      case 'SOUND': {
        const idx = SOUND_MODES.indexOf(this.draft.soundMode);
        const next = (idx + delta + SOUND_MODES.length) % SOUND_MODES.length;
        this.draft.soundMode = SOUND_MODES[next];
        break;
      }
      case 'MUTE':
        this.draft.muted = !this.draft.muted;
        this.applyAudioPreview();
        break;
      case 'VOLUME': {
        const pct = Math.round(this.draft.volume * 10);
        const nextPct = Math.max(0, Math.min(10, pct + delta));
        this.draft.volume = nextPct / 10;
        this.applyAudioPreview();
        break;
      }
      case 'CONFIRM':
        return;
    }
    safePlaySfx(this.context, 'cursor');
  }

  private commitAndClose(): void {
    const save = this.context.getSaveState();
    if (save) {
      save.options = { ...this.draft };
    }
    this.applyAudioPreview();
    safePlaySfx(this.context, 'confirm');
    if (this.payload.onSave) {
      this.payload.onSave({ ...this.draft });
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private cancelAndClose(): void {
    this.draft = { ...this.original };
    this.applyAudioPreview();
    safePlaySfx(this.context, 'cancel');
    if (this.payload.onCancel) {
      this.payload.onCancel();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  update(_dtMs: number, input: InputState): void {
    if (input.justPressed.up) {
      this.cursor = (this.cursor - 1 + OPTION_ROWS.length) % OPTION_ROWS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursor = (this.cursor + 1) % OPTION_ROWS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.left) {
      this.adjustRow(-1);
      return;
    }
    if (input.justPressed.right) {
      this.adjustRow(1);
      return;
    }
    if (input.justPressed.start) {
      this.commitAndClose();
      return;
    }
    if (input.justPressed.a) {
      if (OPTION_ROWS[this.cursor] === 'CONFIRM') {
        this.commitAndClose();
      } else {
        this.adjustRow(1);
      }
      return;
    }
    if (input.justPressed.b) {
      this.cancelAndClose();
    }
  }

  private getValueLabel(row: (typeof OPTION_ROWS)[number]): string {
    switch (row) {
      case 'TEXT SPEED':
        return this.draft.textSpeed.toUpperCase();
      case 'BATTLE SCENE':
        return this.draft.battleScene ? 'ON' : 'OFF';
      case 'BATTLE STYLE':
        return this.draft.battleStyle.toUpperCase();
      case 'SOUND':
        return this.draft.soundMode.toUpperCase();
      case 'MUTE':
        return this.draft.muted ? 'ON' : 'OFF';
      case 'VOLUME':
        return `${Math.round(this.draft.volume * 100)}%`;
      case 'CONFIRM':
        return 'SAVE & EXIT';
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#183830';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    drawWindow(ctx, 8, 6, 224, 24, { style: 'emerald' });
    drawPixelText(ctx, 'OPTION', 18, 14, { color: EMERALD_PALETTE.emeraldDeep });
    drawPixelText(ctx, 'LEFT/RIGHT: CHANGE', 222, 14, {
      color: EMERALD_PALETTE.borderMid,
      align: 'right',
    });

    drawWindow(ctx, 8, 34, 224, 118, { style: 'standard' });

    for (let i = 0; i < OPTION_ROWS.length; i++) {
      const row = OPTION_ROWS[i];
      const y = 43 + i * 15;
      const selected = i === this.cursor;
      if (selected) {
        ctx.fillStyle = '#e0f2ea';
        ctx.fillRect(14, y - 2, 212, 11);
        drawCursorArrow(ctx, 16, y);
      }

      drawPixelText(ctx, row, 26, y, {
        color: selected ? EMERALD_PALETTE.emeraldDeep : EMERALD_PALETTE.textDark,
      });

      const val = this.getValueLabel(row);
      drawPixelText(ctx, val, 218, y, {
        color: selected ? EMERALD_PALETTE.textRed : EMERALD_PALETTE.textBlue,
        align: 'right',
      });
    }
  }
}
