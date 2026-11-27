import { saveGame as defaultSaveGame } from '../core';
import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import { GBA_WIDTH, type GameScene, type InputState } from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawWindow,
} from './primitives';
import { safePlaySfx, type StartMenuItemId, type UiContext } from './types';

/** Slide-down Emerald Hoenn location sign banner (e.g. LITTLEROOT TOWN, ROUTE 101). */
export class MapPopupBanner {
  private locationName = '';
  private subtitle = '';
  private timerMs = 0;
  private visible = false;

  private static readonly ENTER_MS = 240;
  private static readonly HOLD_MS = 2200;
  private static readonly EXIT_MS = 240;

  show(locationName: string, subtitle: string = 'HOENN'): void {
    this.locationName = locationName.toUpperCase();
    this.subtitle = subtitle.toUpperCase();
    this.timerMs = 0;
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
    this.timerMs = 0;
  }

  isVisible(): boolean {
    return this.visible;
  }

  getLocationName(): string {
    return this.locationName;
  }

  getCurrentY(): number {
    if (!this.visible) return -28;
    const total =
      MapPopupBanner.ENTER_MS + MapPopupBanner.HOLD_MS + MapPopupBanner.EXIT_MS;
    if (this.timerMs < MapPopupBanner.ENTER_MS) {
      const t = this.timerMs / MapPopupBanner.ENTER_MS;
      return Math.round(-28 + 32 * t);
    }
    if (this.timerMs < MapPopupBanner.ENTER_MS + MapPopupBanner.HOLD_MS) {
      return 4;
    }
    if (this.timerMs < total) {
      const t =
        (this.timerMs - MapPopupBanner.ENTER_MS - MapPopupBanner.HOLD_MS) /
        MapPopupBanner.EXIT_MS;
      return Math.round(4 - 32 * t);
    }
    return -28;
  }

  update(dtMs: number): void {
    if (!this.visible) return;
    this.timerMs += dtMs;
    const total =
      MapPopupBanner.ENTER_MS + MapPopupBanner.HOLD_MS + MapPopupBanner.EXIT_MS;
    if (this.timerMs >= total) {
      this.visible = false;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.visible) return;
    const y = this.getCurrentY();
    const longest = Math.max(this.locationName.length, this.subtitle.length);
    const w = Math.max(126, Math.min(232, longest * 6 + 24));

    const popupImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('battle_ui/map_popup_wood.png')
      : null;
    if (popupImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#281c10';
      ctx.fillRect(3, y - 1, w + 2, 28);
      for (let tx = 4; tx < 4 + w; tx += popupImg.width) {
        const sw = Math.min(popupImg.width, 4 + w - tx);
        ctx.drawImage(popupImg, 0, 0, sw, 24, tx, y, sw, 26);
      }
      const headerText =
        this.subtitle === this.locationName ? 'HOENN REGION' : this.subtitle;
      ctx.fillStyle = 'rgba(24, 56, 40, 0.78)';
      ctx.fillRect(6, y + 2, w - 4, 9);
      drawPixelText(ctx, headerText, 10, y + 3, {
        color: '#e8ffe8',
        shadowColor: '#0c281c',
      });
      drawPixelText(ctx, this.locationName, 10, y + 13, {
        color: '#281810',
        shadowColor: '#f8e0b8',
      });
      return;
    }

    drawWindow(ctx, 4, y, w, 26, { style: 'sign' });

    ctx.fillStyle = '#187854';
    ctx.fillRect(7, y + 3, w - 6, 8);
    drawPixelText(ctx, this.subtitle, 11, y + 4, {
      color: '#d8ffe8',
      shadowColor: '#0c3c28',
    });
    drawPixelText(ctx, this.locationName, 11, y + 13, {
      color: EMERALD_PALETTE.textDark,
    });
  }
}

export interface StartMenuEntry {
  id: StartMenuItemId;
  label: string;
}

const DEFAULT_MENU_ENTRIES: readonly StartMenuEntry[] = [
  { id: 'pokedex', label: 'POKéDEX' },
  { id: 'pokemon', label: 'POKéMON' },
  { id: 'bag', label: 'BAG' },
  { id: 'card', label: 'CARD' },
  { id: 'save', label: 'SAVE' },
  { id: 'option', label: 'OPTION' },
  { id: 'exit', label: 'EXIT' },
];

export interface StartMenuCallbacks {
  onSelect?: (item: StartMenuItemId) => void;
  onClose?: () => void;
}

/** Right-side GBA Emerald Start Menu with built-in SAVE confirmation flow. */
export class StartMenuOverlay implements GameScene<'menu'> {
  readonly mode = 'menu' as const;

  private readonly context: UiContext;
  private readonly saveDialogue: DialogueOverlay;
  private active = false;
  private cursorIndex = 0;
  private entries: StartMenuEntry[] = [...DEFAULT_MENU_ENTRIES];
  private callbacks: StartMenuCallbacks = {};

  constructor(context: UiContext, callbacks: StartMenuCallbacks = {}) {
    this.context = context;
    this.callbacks = callbacks;
    this.saveDialogue = new DialogueOverlay(context);
  }

  enter(payload?: StartMenuCallbacks): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    if (payload && typeof payload === 'object') {
      const p = payload as StartMenuCallbacks;
      this.callbacks = { ...this.callbacks, ...p };
    }
    this.open(this.callbacks);
  }

  exit(): void {
    this.close();
  }

  open(callbacks?: StartMenuCallbacks): void {
    if (callbacks) {
      this.callbacks = { ...this.callbacks, ...callbacks };
    }
    this.entries = [...DEFAULT_MENU_ENTRIES];
    this.cursorIndex = Math.min(this.cursorIndex, this.entries.length - 1);
    this.saveDialogue.close();
    this.active = true;
  }

  close(): void {
    this.active = false;
    this.saveDialogue.close();
  }

  isActive(): boolean {
    return this.active;
  }

  getCursorIndex(): number {
    return this.cursorIndex;
  }

  getSelectedItem(): StartMenuItemId {
    return this.entries[this.cursorIndex]?.id ?? 'exit';
  }

  getEntries(): readonly StartMenuEntry[] {
    return this.entries;
  }

  private performSaveFlow(): void {
    const save = this.context.getSaveState();
    if (!save) {
      this.saveDialogue.open(['There is no adventure data to save!'], {
        textSpeed: 'fast',
      });
      return;
    }

    this.saveDialogue.open(['Would you like to save the game?'], {
      textSpeed: 'fast',
      instant: true,
      choices: ['YES', 'NO'],
      onChoice: (idx) => {
        if (idx !== 0) {
          safePlaySfx(this.context, 'cancel');
          return;
        }
        const ok = this.context.saveGame
          ? this.context.saveGame(save)
          : defaultSaveGame(save);
        if (ok) {
          safePlaySfx(this.context, 'save');
          this.saveDialogue.open([`${save.name.toUpperCase()} saved the game!`], {
            textSpeed: 'fast',
            onComplete: () => {
              this.close();
              this.callbacks.onClose?.();
            },
          });
        } else {
          safePlaySfx(this.context, 'bump');
          this.saveDialogue.open(['Save failed! Storage may be unavailable.'], {
            textSpeed: 'fast',
          });
        }
      },
    });
  }

  private triggerSelected(): void {
    const item = this.getSelectedItem();
    if (item === 'exit') {
      safePlaySfx(this.context, 'cancel');
      this.close();
      if (this.callbacks.onClose) {
        this.callbacks.onClose();
      } else {
        this.context.setScreen?.('overworld');
      }
      return;
    }

    if (item === 'save') {
      safePlaySfx(this.context, 'confirm');
      this.performSaveFlow();
      return;
    }

    safePlaySfx(this.context, 'confirm');
    if (this.callbacks.onSelect) {
      this.callbacks.onSelect(item);
      return;
    }

    switch (item) {
      case 'pokedex':
        this.context.setScreen?.('pokedex');
        break;
      case 'pokemon':
        this.context.setScreen?.('party');
        break;
      case 'bag':
        this.context.setScreen?.('bag');
        break;
      case 'card':
        this.context.setScreen?.('trainer_card');
        break;
      case 'option':
        this.context.setScreen?.('options');
        break;
    }
  }

  update(dtMs: number, input: InputState): void {
    if (!this.active) return;

    if (this.saveDialogue.isActive()) {
      this.saveDialogue.update(dtMs, input);
      return;
    }

    if (input.justPressed.up) {
      this.cursorIndex =
        (this.cursorIndex - 1 + this.entries.length) % this.entries.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % this.entries.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a) {
      this.triggerSelected();
      return;
    }
    if (input.justPressed.b || input.justPressed.start) {
      safePlaySfx(this.context, 'cancel');
      this.close();
      if (this.callbacks.onClose) {
        this.callbacks.onClose();
      } else {
        this.context.setScreen?.('overworld');
      }
    }
  }

  private getDescription(item: StartMenuItemId): string {
    const save = this.context.getSaveState();
    switch (item) {
      case 'pokedex':
        return `POKéDEX: ${save?.pokedexCaught.length ?? 0} CAUGHT`;
      case 'pokemon':
        return `PARTY: ${save?.party.length ?? 0}/6 POKéMON`;
      case 'bag':
        return 'CHECK ITEMS & BALLS';
      case 'card':
        return `BADGES: ${save?.badges.length ?? 0}  $${save?.money ?? 0}`;
      case 'save':
        return 'RECORD YOUR PROGRESS';
      case 'option':
        return 'TEXT, SOUND & BATTLE';
      case 'exit':
        return 'CLOSE MENU';
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.active) return;

    const menuW = 86;
    const rowH = 14;
    const menuH = this.entries.length * rowH + 12;
    const menuX = GBA_WIDTH - menuW - 4;
    const menuY = 4;

    drawWindow(ctx, menuX, menuY, menuW, menuH, { style: 'emerald' });

    const save = this.context.getSaveState();
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const ry = menuY + 8 + i * rowH;
      const selected = i === this.cursorIndex;
      if (selected) {
        drawCursorArrow(ctx, menuX + 7, ry);
      }
      const label =
        entry.id === 'card' && save?.name
          ? `${save.name.slice(0, 8).toUpperCase()}`
          : entry.label;
      drawPixelText(ctx, label, menuX + 16, ry, {
        color: selected ? EMERALD_PALETTE.emeraldDeep : EMERALD_PALETTE.textDark,
      });
    }

    // Bottom info strip
    if (!this.saveDialogue.isActive()) {
      drawWindow(ctx, 4, 134, 142, 22, { style: 'standard' });
      drawPixelText(ctx, this.getDescription(this.getSelectedItem()), 11, 141, {
        color: EMERALD_PALETTE.textDark,
      });
    } else {
      this.saveDialogue.render(ctx);
    }
  }
}
