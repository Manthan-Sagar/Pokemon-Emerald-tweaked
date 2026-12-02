import { GBA_WIDTH, type GameScene, type InputState } from '../types';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawWindow,
  measurePixelText,
  wrapPixelText,
} from './primitives';
import { safePlaySfx, type UiContext } from './types';

export interface ChoiceMenuConfig {
  onSelect?: (index: number, label: string) => void;
  onCancel?: () => void;
  initialIndex?: number;
  x?: number;
  y?: number;
  width?: number;
  cancelIndex?: number;
}

/** Floating GBA Emerald multi-option selection box (YES/NO or arbitrary choices). */
export class ChoiceMenu {
  private static readonly MAX_VISIBLE_ROWS = 7;

  private context?: UiContext;
  private active = false;
  private options: string[] = [];
  private cursorIndex = 0;
  private scrollOffset = 0;
  private config: ChoiceMenuConfig = {};

  constructor(context?: UiContext) {
    this.context = context;
  }

  setContext(context: UiContext): void {
    this.context = context;
  }

  private clampScroll(): void {
    const maxVis = ChoiceMenu.MAX_VISIBLE_ROWS;
    if (this.cursorIndex < this.scrollOffset) {
      this.scrollOffset = this.cursorIndex;
    } else if (this.cursorIndex >= this.scrollOffset + maxVis) {
      this.scrollOffset = this.cursorIndex - maxVis + 1;
    }
    const maxOffset = Math.max(0, this.options.length - maxVis);
    this.scrollOffset = Math.max(0, Math.min(maxOffset, this.scrollOffset));
  }

  open(options: string[], config: ChoiceMenuConfig = {}): void {
    this.options = options.length > 0 ? [...options] : ['OK'];
    this.cursorIndex = Math.max(
      0,
      Math.min(this.options.length - 1, config.initialIndex ?? 0),
    );
    this.scrollOffset = 0;
    this.clampScroll();
    this.config = config;
    this.active = true;
  }

  close(): void {
    this.active = false;
    this.options = [];
    this.scrollOffset = 0;
  }

  isActive(): boolean {
    return this.active;
  }

  getSelectedIndex(): number {
    return this.cursorIndex;
  }

  getOptions(): readonly string[] {
    return this.options;
  }

  update(_dtMs: number, input: InputState): void {
    if (!this.active || this.options.length === 0) return;

    if (input.justPressed.up) {
      this.cursorIndex =
        (this.cursorIndex - 1 + this.options.length) % this.options.length;
      this.clampScroll();
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % this.options.length;
      this.clampScroll();
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.a || input.justPressed.start) {
      const idx = this.cursorIndex;
      const label = this.options[idx];
      const onSelect = this.config.onSelect;
      safePlaySfx(this.context, 'confirm');
      this.close();
      onSelect?.(idx, label);
      return;
    }

    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      const { onCancel, cancelIndex, onSelect } = this.config;
      if (onCancel) {
        this.close();
        onCancel();
      } else if (cancelIndex !== undefined && this.options[cancelIndex] !== undefined) {
        const label = this.options[cancelIndex];
        this.close();
        onSelect?.(cancelIndex, label);
      } else {
        this.close();
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.active || this.options.length === 0) return;

    const maxLabelWidth = this.options.reduce(
      (max, opt) => Math.max(max, measurePixelText(opt)),
      0,
    );
    const w = this.config.width ?? Math.max(54, maxLabelWidth + 28);
    const rowH = 13;
    const visibleCount = Math.min(ChoiceMenu.MAX_VISIBLE_ROWS, this.options.length);
    const h = visibleCount * rowH + 12;
    const x = this.config.x ?? GBA_WIDTH - w - 6;
    const y = Math.max(4, this.config.y ?? 112 - h - 2);

    drawWindow(ctx, x, y, w, h, { style: 'standard' });

    for (let i = 0; i < visibleCount; i++) {
      const optIdx = this.scrollOffset + i;
      if (optIdx >= this.options.length) break;
      const rowY = y + 8 + i * rowH;
      if (optIdx === this.cursorIndex) {
        drawCursorArrow(ctx, x + 7, rowY);
      }
      drawPixelText(ctx, this.options[optIdx], x + 15, rowY, {
        color: EMERALD_PALETTE.textDark,
      });
    }

    if (this.scrollOffset > 0) {
      drawPixelText(ctx, '^', x + w - 12, y + 4, { color: EMERALD_PALETTE.borderMid });
    }
    if (this.scrollOffset + visibleCount < this.options.length) {
      drawPixelText(ctx, 'v', x + w - 12, y + h - 11, { color: EMERALD_PALETTE.borderMid });
    }
  }
}

export interface DialogueOpenOptions {
  speaker?: string;
  textSpeed?: 'slow' | 'medium' | 'fast';
  instant?: boolean;
  onComplete?: () => void;
  choices?: string[];
  onChoice?: (index: number, label: string) => void;
  onChoiceCancel?: () => void;
  allowBAdvance?: boolean;
  boxY?: number;
}

const CHARS_PER_SECOND: Record<'slow' | 'medium' | 'fast', number> = {
  slow: 22,
  medium: 48,
  fast: 96,
};

/** Authentic Emerald bottom dialogue box with typewriter text speed, prompt arrow, and choice support. */
export class DialogueOverlay implements GameScene<'dialogue'> {
  readonly mode = 'dialogue' as const;

  private context?: UiContext;
  private readonly choiceMenu: ChoiceMenu;
  private active = false;
  private pages: [string, string][] = [];
  private pageIndex = 0;
  private revealedChars = 0;
  private charAccumulator = 0;
  private blinkTimerMs = 0;
  private options: DialogueOpenOptions = {};

  constructor(context?: UiContext) {
    this.context = context;
    this.choiceMenu = new ChoiceMenu(context);
  }

  setContext(context: UiContext): void {
    this.context = context;
    this.choiceMenu.setContext(context);
  }

  enter(payload?: unknown): void {
    if (payload && typeof payload === 'object') {
      const p = payload as Partial<DialogueOpenOptions> & { lines?: string[] };
      if (Array.isArray(p.lines)) {
        this.open(p.lines, p);
      }
    }
  }

  exit(): void {
    this.close();
  }

  open(lines: readonly string[], options: DialogueOpenOptions = {}): void {
    const wrappedPages: [string, string][] = [];
    for (const rawLine of lines) {
      const wrapped = wrapPixelText(rawLine, 33);
      for (let i = 0; i < wrapped.length; i += 2) {
        wrappedPages.push([wrapped[i] ?? '', wrapped[i + 1] ?? '']);
      }
    }
    this.pages = wrappedPages.length > 0 ? wrappedPages : [['', '']];
    this.pageIndex = 0;
    this.revealedChars = options.instant ? this.getCurrentPageTotalChars() : 0;
    this.charAccumulator = 0;
    this.blinkTimerMs = 0;
    this.options = options;
    this.choiceMenu.close();
    this.active = true;

    if (
      options.instant &&
      this.pages.length === 1 &&
      options.choices &&
      options.choices.length > 0
    ) {
      const boxY = options.boxY ?? 112;
      this.choiceMenu.open(options.choices, {
        y: boxY - (options.choices.length * 13 + 12) - 2,
        onSelect: (idx, label) => {
          const cb = this.options.onChoice;
          const doneCb = this.options.onComplete;
          this.close();
          cb?.(idx, label);
          doneCb?.();
        },
        onCancel: () => {
          const cancelCb = this.options.onChoiceCancel;
          const doneCb = this.options.onComplete;
          this.close();
          cancelCb?.();
          doneCb?.();
        },
      });
    }
  }

  openChoice(
    prompt: string | null,
    choices: string[],
    onSelect: (index: number, label: string) => void,
    onCancel?: () => void,
  ): void {
    if (prompt !== null && prompt.length > 0) {
      this.open([prompt], {
        choices,
        onChoice: onSelect,
        onChoiceCancel: onCancel,
      });
    } else {
      this.active = true;
      this.pages = [['', '']];
      this.pageIndex = 0;
      this.revealedChars = 0;
      this.options = {};
      this.choiceMenu.open(choices, {
        onSelect: (idx, label) => {
          this.active = false;
          onSelect(idx, label);
        },
        onCancel: () => {
          this.active = false;
          onCancel?.();
        },
      });
    }
  }

  close(): void {
    this.active = false;
    this.pages = [];
    this.pageIndex = 0;
    this.revealedChars = 0;
    this.choiceMenu.close();
  }

  isActive(): boolean {
    return this.active;
  }

  getChoiceMenu(): ChoiceMenu {
    return this.choiceMenu;
  }

  getPageCount(): number {
    return this.pages.length;
  }

  getCurrentPageIndex(): number {
    return this.pageIndex;
  }

  private getCurrentPageTotalChars(): number {
    const page = this.pages[this.pageIndex];
    if (!page) return 0;
    return page[0].length + page[1].length;
  }

  isPageComplete(): boolean {
    return this.revealedChars >= this.getCurrentPageTotalChars();
  }

  getVisibleLines(): [string, string] {
    const page = this.pages[this.pageIndex];
    if (!page) return ['', ''];
    const line0 = page[0].slice(0, Math.min(page[0].length, this.revealedChars));
    const rem = Math.max(0, this.revealedChars - page[0].length);
    const line1 = page[1].slice(0, Math.min(page[1].length, rem));
    return [line0, line1];
  }

  getVisibleText(): string {
    const [a, b] = this.getVisibleLines();
    return b.length > 0 ? `${a}\n${b}` : a;
  }

  private resolveTextSpeed(): 'slow' | 'medium' | 'fast' {
    return (
      this.options.textSpeed ??
      this.context?.getSaveState()?.options.textSpeed ??
      'medium'
    );
  }

  update(dtMs: number, input: InputState): void {
    if (!this.active) return;
    this.blinkTimerMs += dtMs;

    if (this.choiceMenu.isActive()) {
      this.choiceMenu.update(dtMs, input);
      return;
    }

    const total = this.getCurrentPageTotalChars();
    const wasIncomplete = this.revealedChars < total;
    if (wasIncomplete) {
      if (input.justPressed.a || input.justPressed.b) {
        this.revealedChars = total;
        this.charAccumulator = 0;
      } else {
        const rate = CHARS_PER_SECOND[this.resolveTextSpeed()];
        this.charAccumulator += (dtMs / 1000) * rate;
        if (this.charAccumulator >= 1) {
          const step = Math.floor(this.charAccumulator);
          this.charAccumulator -= step;
          this.revealedChars = Math.min(total, this.revealedChars + step);
        }
      }
    }

    const complete = this.revealedChars >= total;
    const isLastPage = this.pageIndex >= this.pages.length - 1;

    if (complete && isLastPage && this.options.choices && this.options.choices.length > 0) {
      const boxY = this.options.boxY ?? 112;
      const visibleCount = Math.min(7, this.options.choices.length);
      this.choiceMenu.open(this.options.choices, {
        y: Math.max(4, boxY - (visibleCount * 13 + 12) - 2),
        onSelect: (idx, label) => {
          const cb = this.options.onChoice;
          const doneCb = this.options.onComplete;
          this.close();
          cb?.(idx, label);
          doneCb?.();
        },
        onCancel: () => {
          const cancelCb = this.options.onChoiceCancel;
          const doneCb = this.options.onComplete;
          this.close();
          cancelCb?.();
          doneCb?.();
        },
      });
      return;
    }

    if (wasIncomplete) {
      return;
    }

    const advancePressed =
      input.justPressed.a ||
      (this.options.allowBAdvance !== false && input.justPressed.b);

    if (complete && advancePressed) {
      safePlaySfx(this.context, 'confirm');
      if (!isLastPage) {
        this.pageIndex++;
        this.revealedChars = 0;
        this.charAccumulator = 0;
      } else {
        const done = this.options.onComplete;
        this.close();
        done?.();
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.active) return;

    const boxX = 4;
    const boxY = this.options.boxY ?? 112;
    const boxW = 232;
    const boxH = 44;

    if (this.options.speaker && this.options.speaker.trim().length > 0) {
      const label = this.options.speaker.toUpperCase();
      const tagW = Math.max(48, measurePixelText(label) + 18);
      drawWindow(ctx, boxX + 2, boxY - 15, tagW, 16, { style: 'standard' });
      drawPixelText(ctx, label, boxX + 11, boxY - 11, {
        color: EMERALD_PALETTE.textDark,
      });
    }

    drawWindow(ctx, boxX, boxY, boxW, boxH, { style: 'standard' });

    const [line0, line1] = this.getVisibleLines();
    drawPixelText(ctx, line0, boxX + 10, boxY + 9, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, line1, boxX + 10, boxY + 23, {
      color: EMERALD_PALETTE.textDark,
    });

    if (this.isPageComplete() && !this.choiceMenu.isActive()) {
      const blinkOffset = Math.floor(this.blinkTimerMs / 260) % 2 === 0 ? 0 : 1;
      drawPixelText(ctx, '▼', boxX + boxW - 14, boxY + boxH - 13 + blinkOffset, {
        color: EMERALD_PALETTE.cursorRed,
        shadowColor: null,
      });
    }

    if (this.choiceMenu.isActive()) {
      this.choiceMenu.render(ctx);
    }
  }
}
