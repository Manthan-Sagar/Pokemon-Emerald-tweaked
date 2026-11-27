import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import { GBA_HEIGHT, GBA_WIDTH, type GameScene, type InputState } from '../types';
import { loadGame, hasSave as storageHasSave } from '../core';
import { OptionsScene } from './OptionsScene';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawWindow,
  renderPokemonSprite,
} from './primitives';
import {
  formatPlayTime,
  safePlayBgm,
  safePlaySfx,
  type TitleSaveSummary,
  type UiContext,
} from './types';

export type TitleMenuOption = 'continue' | 'new_game' | 'options';

export interface TitleScenePayload {
  saveSummary?: TitleSaveSummary | null;
  onContinue?: () => void;
  onNewGame?: () => void;
  onOptions?: () => void;
}

/** Emerald Rayquaza-themed Title Screen with shimmering animation, Press Start prompt, and Continue/New Game/Options menu. */
export class TitleScene implements GameScene<'title'> {
  readonly mode = 'title' as const;

  private readonly context: UiContext;
  private readonly optionsOverlay: OptionsScene;
  private phase: 'splash' | 'menu' | 'options' = 'splash';
  private cursorIndex = 0;
  private timerMs = 0;
  private saveSummary: TitleSaveSummary | null = null;
  private payload: TitleScenePayload = {};

  constructor(context: UiContext, payload: TitleScenePayload = {}) {
    this.context = context;
    this.payload = payload;
    this.optionsOverlay = new OptionsScene(context);
  }

  enter(payload?: TitleScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    if (payload && typeof payload === 'object') {
      this.payload = { ...this.payload, ...(payload as TitleScenePayload) };
    }
    this.phase = 'splash';
    this.cursorIndex = 0;
    this.timerMs = 0;
    this.refreshSaveSummary();
    safePlayBgm(this.context, 'title');
  }

  exit(): void {
    // Nothing to dispose
  }

  refreshSaveSummary(): void {
    if (this.payload.saveSummary !== undefined) {
      this.saveSummary = this.payload.saveSummary;
      return;
    }
    if (this.context.loadSaveSummary) {
      this.saveSummary = this.context.loadSaveSummary();
      return;
    }
    if (this.context.hasSave) {
      if (!this.context.hasSave()) {
        this.saveSummary = null;
        return;
      }
      const state = this.context.getSaveState() ?? loadGame();
      this.saveSummary = state
        ? {
            name: state.name,
            gender: state.gender,
            badgesCount: state.badges.length,
            pokedexCount: state.pokedexCaught.length,
            playTimeSeconds: state.playTimeSeconds,
          }
        : null;
      return;
    }
    const existing = this.context.getSaveState();
    if (existing && (existing.party.length > 0 || existing.playTimeSeconds > 0)) {
      this.saveSummary = {
        name: existing.name,
        gender: existing.gender,
        badgesCount: existing.badges.length,
        pokedexCount: existing.pokedexCaught.length,
        playTimeSeconds: existing.playTimeSeconds,
      };
      return;
    }
    if (storageHasSave()) {
      const loaded = loadGame();
      if (loaded) {
        this.saveSummary = {
          name: loaded.name,
          gender: loaded.gender,
          badgesCount: loaded.badges.length,
          pokedexCount: loaded.pokedexCaught.length,
          playTimeSeconds: loaded.playTimeSeconds,
        };
        return;
      }
    }
    this.saveSummary = null;
  }

  getPhase(): 'splash' | 'menu' | 'options' {
    return this.phase;
  }

  getSaveSummary(): TitleSaveSummary | null {
    return this.saveSummary;
  }

  getMenuItems(): TitleMenuOption[] {
    return this.saveSummary
      ? ['continue', 'new_game', 'options']
      : ['new_game', 'options'];
  }

  getSelectedOption(): TitleMenuOption {
    const items = this.getMenuItems();
    return items[Math.max(0, Math.min(items.length - 1, this.cursorIndex))];
  }

  private activateOption(option: TitleMenuOption): void {
    safePlaySfx(this.context, 'confirm');
    switch (option) {
      case 'continue':
        if (this.payload.onContinue) {
          this.payload.onContinue();
        } else {
          this.context.setScreen?.('overworld');
        }
        break;
      case 'new_game':
        if (this.payload.onNewGame) {
          this.payload.onNewGame();
        } else {
          this.context.setScreen?.('intro');
        }
        break;
      case 'options':
        if (this.payload.onOptions) {
          this.payload.onOptions();
        } else {
          this.phase = 'options';
          this.optionsOverlay.enter({
            onSave: () => {
              this.phase = 'menu';
            },
            onCancel: () => {
              this.phase = 'menu';
            },
          });
        }
        break;
    }
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;

    if (this.phase === 'options') {
      this.optionsOverlay.update(dtMs, input);
      return;
    }

    if (this.phase === 'splash') {
      if (input.justPressed.a || input.justPressed.start) {
        safePlaySfx(this.context, 'confirm');
        this.refreshSaveSummary();
        this.cursorIndex = 0;
        this.phase = 'menu';
      }
      return;
    }

    const items = this.getMenuItems();
    if (input.justPressed.up) {
      this.cursorIndex = (this.cursorIndex - 1 + items.length) % items.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % items.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a || input.justPressed.start) {
      this.activateOption(this.getSelectedOption());
      return;
    }
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.phase = 'splash';
    }
  }

  private renderRayquazaBackdrop(ctx: CanvasRenderingContext2D): void {
    // Deep cosmic emerald gradient bands
    const bands = ['#04150e', '#072217', '#0b3424', '#104932', '#0b3424', '#04150e'];
    const bandH = Math.ceil(GBA_HEIGHT / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bandH, GBA_WIDTH, bandH);
    }

    // Animated emerald energy sweep ribbons
    const phase = this.timerMs * 0.002;
    ctx.fillStyle = '#1a7a52';
    for (let x = 0; x < GBA_WIDTH; x += 6) {
      const wave = Math.round(Math.sin(x * 0.05 + phase) * 8);
      ctx.fillRect(x, 86 + wave, 4, 2);
      ctx.fillRect(x, 102 - wave, 4, 1);
    }

    // Shimmering stars / emerald particles
    const stars = [
      [22, 18],
      [58, 42],
      [96, 14],
      [148, 22],
      [204, 16],
      [224, 52],
      [34, 128],
      [196, 134],
      [172, 92],
    ] as const;
    for (let i = 0; i < stars.length; i++) {
      const [sx, sy] = stars[i];
      const pulse = Math.floor((this.timerMs + i * 170) / 240) % 3;
      ctx.fillStyle = pulse === 0 ? '#a8ffd0' : pulse === 1 ? '#48d890' : '#187850';
      ctx.fillRect(sx, sy, pulse === 0 ? 2 : 1, pulse === 0 ? 2 : 1);
    }

    // Rayquaza silhouette / sprite centerpiece
    const floatY = Math.round(Math.sin(this.timerMs * 0.003) * 3);
    const rayquaza = this.context.data.getSpecies('rayquaza');
    if (this.context.sprites?.drawPokemonSprite) {
      this.context.sprites.drawPokemonSprite(ctx, 'rayquaza', 88, 60 + floatY, {
        width: 64,
        height: 64,
        scale: 2,
      });
    } else {
      // Iconic Emerald Rayquaza crest & silhouette
      renderPokemonSprite(
        ctx,
        undefined,
        rayquaza ?? {
          id: 'rayquaza',
          dexNumber: 384,
          name: 'RAYQUAZA',
          types: ['dragon', 'flying'],
          baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
          catchRate: 45,
          baseExp: 220,
          evYield: { atk: 2, spa: 1 },
          abilities: ['air_lock'],
          growthRate: 'slow',
          genderRatio: -1,
          learnset: [],
          tmCompatibility: [],
          evolutions: [],
          pokedexEntry: '',
          palette: { primary: '#1e8a50', secondary: '#e8c838', accent: '#e04838' },
        },
        'rayquaza',
        96,
        66 + floatY,
        48,
      );
      // Glowing golden rings along Rayquaza aura
      ctx.fillStyle = '#f8d848';
      ctx.fillRect(88, 86 + floatY, 6, 2);
      ctx.fillRect(146, 86 + floatY, 6, 2);
      ctx.fillRect(114, 62 + floatY, 12, 2);
    }
  }

  private renderSplash(ctx: CanvasRenderingContext2D): void {
    if (canDrawEmeraldImage(ctx)) {
      const rayImg = getEmeraldAsset('title/rayquaza.png');
      const logoImg = getEmeraldAsset('title/pokemon_logo.png');
      const emeraldImg = getEmeraldAsset('title/emerald_version.png');
      const pressImg = getEmeraldAsset('title/press_start.png');
      const copyImg = getEmeraldAsset('title/copyright.png');
      const cloudsImg = getEmeraldAsset('title/clouds.png');

      if (rayImg && logoImg && emeraldImg && pressImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(rayImg, 0, 0);

        // Scrolling translucent emerald mist clouds
        if (cloudsImg) {
          const scrollY = Math.floor((this.timerMs * 0.018) % cloudsImg.height);
          const prevAlpha = ctx.globalAlpha;
          ctx.globalAlpha = 0.4;
          ctx.drawImage(cloudsImg, 0, -scrollY);
          ctx.drawImage(cloudsImg, 0, cloudsImg.height - scrollY);
          ctx.globalAlpha = prevAlpha;
        }

        // Authentic Pokémon logo (artwork spans x=3..169 of 256x64)
        ctx.drawImage(logoImg, 34, 4);
        // Glossy EMERALD VERSION crystal badge
        ctx.drawImage(emeraldImg, 74, 54);

        // Always-legible PRESS START below EMERALD VERSION and above copyright with crisp GBA pulse
        const pressY = 128;
        const pulsePhase = (this.timerMs % 960) / 960;
        const pressAlpha = pulsePhase < 0.72 ? 1 : 0.65;
        const prevAlpha = ctx.globalAlpha;
        ctx.fillStyle = 'rgba(4, 21, 14, 0.45)';
        ctx.fillRect(72, pressY - 1, 96, 10);
        ctx.globalAlpha = pressAlpha;
        ctx.drawImage(pressImg, 40, pressY);
        ctx.globalAlpha = prevAlpha;

        if (copyImg) {
          ctx.drawImage(copyImg, 40, 146);
        }
        return;
      }
    }

    this.renderRayquazaBackdrop(ctx);

    // Title Logo: POKéMON
    drawPixelText(ctx, 'POKéMON', 120, 14, {
      color: '#f8d030',
      shadowColor: '#284898',
      scale: 2,
      align: 'center',
    });

    // Shimmering EMERALD VERSION banner
    const shimmerX = Math.floor((this.timerMs * 0.14) % 210);
    drawWindow(ctx, 36, 36, 168, 22, {
      style: 'emerald',
      fill: '#0e5c3e',
    });
    if (shimmerX >= 40 && shimmerX <= 194) {
      ctx.fillStyle = '#38c888';
      ctx.fillRect(shimmerX, 40, 8, 14);
    }
    drawPixelText(ctx, 'EMERALD VERSION', 120, 43, {
      color: '#a8ffd0',
      shadowColor: '#072a1c',
      align: 'center',
    });

    // Crisp pulsing Press Start prompt (kept visible at all times for legibility)
    const pulseBright = (this.timerMs % 900) < 620;
    drawWindow(ctx, 48, 124, 144, 18, {
      style: 'dark',
      fill: '#0b261b',
    });
    drawPixelText(ctx, 'PRESS START / Z', 120, 130, {
      color: pulseBright ? '#f8f8f8' : '#88d8b0',
      shadowColor: '#071a12',
      align: 'center',
    });

    drawPixelText(ctx, 'HOENN EDITION 240x160', 120, 149, {
      color: '#78b898',
      shadowColor: null,
      align: 'center',
    });
  }

  private renderMainMenu(ctx: CanvasRenderingContext2D): void {
    // Authentic Emerald Slate-Blue Main Menu backdrop
    ctx.fillStyle = '#4c5c7c';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    ctx.fillStyle = '#3c4c6c';
    ctx.fillRect(0, 0, GBA_WIDTH, 16);
    drawPixelText(ctx, 'POKéMON EMERALD', 120, 4, {
      color: '#f8f8f8',
      shadowColor: '#1c2438',
      align: 'center',
    });

    const items = this.getMenuItems();
    const selected = this.getSelectedOption();
    let y = 24;

    if (this.saveSummary) {
      const isSelected = selected === 'continue';
      drawWindow(ctx, 16, y, 208, 60, {
        style: isSelected ? 'emerald' : 'standard',
        fill: isSelected ? '#f4fff8' : '#e4ecf0',
      });
      if (isSelected) {
        drawCursorArrow(ctx, 22, y + 9);
      }
      drawPixelText(ctx, 'CONTINUE', 32, y + 9, {
        color: EMERALD_PALETTE.textBlue,
      });

      const nameColor =
        this.saveSummary.gender === 'girl'
          ? EMERALD_PALETTE.textRed
          : EMERALD_PALETTE.textBlue;
      drawPixelText(ctx, `PLAYER  ${this.saveSummary.name.toUpperCase()}`, 32, y + 23, {
        color: nameColor,
      });
      drawPixelText(ctx, `BADGES  ${this.saveSummary.badgesCount}`, 32, y + 35, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, `POKéDEX ${this.saveSummary.pokedexCount}`, 128, y + 23, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(
        ctx,
        `TIME    ${formatPlayTime(this.saveSummary.playTimeSeconds)}`,
        128,
        y + 35,
        { color: EMERALD_PALETTE.textDark },
      );
      y += 66;
    }

    for (const item of items) {
      if (item === 'continue') continue;
      const isSelected = selected === item;
      const label = item === 'new_game' ? 'NEW GAME' : 'OPTIONS';
      drawWindow(ctx, 16, y, 208, 24, {
        style: isSelected ? 'emerald' : 'standard',
        fill: isSelected ? '#f4fff8' : '#e4ecf0',
      });
      if (isSelected) {
        drawCursorArrow(ctx, 22, y + 8);
      }
      drawPixelText(ctx, label, 34, y + 8, {
        color: EMERALD_PALETTE.textDark,
      });
      y += 28;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'options') {
      this.optionsOverlay.render(ctx);
      return;
    }
    if (this.phase === 'splash') {
      this.renderSplash(ctx);
      return;
    }
    this.renderMainMenu(ctx);
  }
}
