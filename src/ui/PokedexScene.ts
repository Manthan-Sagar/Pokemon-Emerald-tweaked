import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type SpeciesData,
} from '../types';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawFallbackPokeball,
  drawPixelText,
  drawScrollArrows,
  drawTypeBadge,
  drawWindow,
  renderPokemonSprite,
  wrapPixelText,
} from './primitives';
import { safePlaySfx, type UiContext } from './types';

export interface PokedexScenePayload {
  onClose?: () => void;
}

/** Gen 3 Hoenn Pokédex Scene with Seen/Caught counters, scrollable list, and detail view with stats & lore. */
export class PokedexScene implements GameScene<'pokedex'> {
  readonly mode = 'pokedex' as const;

  private readonly context: UiContext;
  private speciesList: SpeciesData[] = [];
  private cursorIndex = 0;
  private scrollOffset = 0;
  private detailOpen = false;
  private showShiny = false;
  private timerMs = 0;
  private onClose?: () => void;

  private static readonly VISIBLE_ROWS = 7;

  constructor(context: UiContext) {
    this.context = context;
  }

  enter(payload?: PokedexScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as PokedexScenePayload) : {};
    this.onClose = p.onClose;
    this.cursorIndex = 0;
    this.scrollOffset = 0;
    this.detailOpen = false;
    this.showShiny = false;
    this.timerMs = 0;
    this.refreshSpeciesList();
  }

  exit(): void {
    // No persistent resources
  }

  private refreshSpeciesList(): void {
    const raw = this.context.data.getAllSpecies?.() ?? [];
    this.speciesList = [...raw].sort((a, b) => {
      const ha = a.hoennDexNumber ?? a.dexNumber + 1000;
      const hb = b.hoennDexNumber ?? b.dexNumber + 1000;
      return ha - hb;
    });
  }

  getCursorIndex(): number {
    return this.cursorIndex;
  }

  isDetailOpen(): boolean {
    return this.detailOpen;
  }

  getSpeciesList(): readonly SpeciesData[] {
    return this.speciesList;
  }

  private clampScroll(): void {
    if (this.cursorIndex < this.scrollOffset) {
      this.scrollOffset = this.cursorIndex;
    } else if (this.cursorIndex >= this.scrollOffset + PokedexScene.VISIBLE_ROWS) {
      this.scrollOffset = this.cursorIndex - PokedexScene.VISIBLE_ROWS + 1;
    }
  }

  private close(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.onClose) {
      this.onClose();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private isSpeciesSeen(species: SpeciesData): boolean {
    const save = this.context.getSaveState();
    return Boolean(
      save?.pokedexSeen.includes(species.id) ||
        save?.pokedexCaught.includes(species.id),
    );
  }

  private moveDetailToAdjacentSeen(delta: -1 | 1): void {
    const len = this.speciesList.length;
    if (len === 0) return;
    for (let step = 1; step <= len; step++) {
      const candidate = (this.cursorIndex + delta * step + len * 2) % len;
      if (this.isSpeciesSeen(this.speciesList[candidate])) {
        if (candidate !== this.cursorIndex) {
          this.cursorIndex = candidate;
          this.clampScroll();
          safePlaySfx(this.context, 'cursor');
        }
        return;
      }
    }
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;

    if (this.detailOpen) {
      if (input.justPressed.b) {
        safePlaySfx(this.context, 'cancel');
        this.detailOpen = false;
        return;
      }
      if (input.justPressed.select) {
        this.showShiny = !this.showShiny;
        safePlaySfx(this.context, 'shiny');
        return;
      }
      if (input.justPressed.a) {
        const current = this.speciesList[this.cursorIndex];
        if (current && this.isSpeciesSeen(current)) {
          safePlaySfx(this.context, 'cry');
          this.context.playCry?.(current.id);
        }
        return;
      }
      if (input.justPressed.up && this.speciesList.length > 0) {
        this.moveDetailToAdjacentSeen(-1);
        return;
      }
      if (input.justPressed.down && this.speciesList.length > 0) {
        this.moveDetailToAdjacentSeen(1);
      }
      return;
    }

    if (input.justPressed.b) {
      this.close();
      return;
    }

    if (this.speciesList.length === 0) {
      if (input.justPressed.a) this.close();
      return;
    }

    if (input.justPressed.up) {
      this.cursorIndex =
        (this.cursorIndex + this.speciesList.length - 1) % this.speciesList.length;
      this.clampScroll();
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % this.speciesList.length;
      this.clampScroll();
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a) {
      const selected = this.speciesList[this.cursorIndex];
      const save = this.context.getSaveState();
      const seen =
        save?.pokedexSeen.includes(selected.id) ||
        save?.pokedexCaught.includes(selected.id);
      if (seen) {
        safePlaySfx(this.context, 'confirm');
        this.context.playCry?.(selected.id);
        this.detailOpen = true;
      } else {
        safePlaySfx(this.context, 'bump');
      }
    }
  }

  private renderDetail(ctx: CanvasRenderingContext2D, species: SpeciesData): void {
    const save = this.context.getSaveState();
    const caught = save?.pokedexCaught.includes(species.id) ?? false;

    ctx.fillStyle = '#a82028';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    drawWindow(ctx, 4, 4, 232, 22, { style: 'standard', fill: '#f8f0f0' });
    const dexLabel = (species.hoennDexNumber ?? species.dexNumber)
      .toString()
      .padStart(3, '0');
    drawPixelText(ctx, `No.${dexLabel} ${species.name.toUpperCase()}`, 12, 11, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, caught ? 'CAUGHT' : 'SEEN', 228, 11, {
      color: caught ? EMERALD_PALETTE.emeraldDeep : EMERALD_PALETTE.textRed,
      align: 'right',
    });

    // Sprite preview
    drawWindow(ctx, 4, 28, 82, 74, { style: 'standard' });
    renderPokemonSprite(
      ctx,
      this.context.sprites,
      species,
      species.id,
      20,
      32,
      48,
      { shiny: this.showShiny },
    );
    drawTypeBadge(ctx, species.types[0], 10, 85, 33);
    if (species.types[1]) {
      drawTypeBadge(ctx, species.types[1], 45, 85, 33);
    }

    // Stats & Category
    drawWindow(ctx, 88, 28, 148, 74, { style: 'standard' });
    drawPixelText(
      ctx,
      (species.category ?? 'POKéMON').toUpperCase().slice(0, 20),
      95,
      34,
      { color: EMERALD_PALETTE.emeraldDeep },
    );
    const s = species.baseStats;
    const rows: readonly [string, number, string][] = [
      ['HP ', s.hp, '#50c860'],
      ['ATK', s.atk, '#e86840'],
      ['DEF', s.def, '#e8b838'],
      ['SPA', s.spa, '#5898e8'],
      ['SPD', s.spd, '#68c8a8'],
      ['SPE', s.spe, '#c868c8'],
    ];
    for (let i = 0; i < rows.length; i++) {
      const [label, val, color] = rows[i];
      const ry = 44 + i * 8;
      drawPixelText(ctx, label, 95, ry, { color: EMERALD_PALETTE.textDark });
      ctx.fillStyle = '#d0d8e0';
      ctx.fillRect(118, ry + 1, 84, 5);
      ctx.fillStyle = color;
      ctx.fillRect(118, ry + 1, Math.min(84, Math.round((val / 160) * 84)), 5);
      drawPixelText(ctx, `${val}`, 227, ry, {
        color: EMERALD_PALETTE.textDark,
        align: 'right',
      });
    }

    // Lore description
    drawWindow(ctx, 4, 104, 232, 52, { style: 'emerald', fill: '#f8f8f4' });
    const lines = wrapPixelText(species.pokedexEntry, 35);
    drawPixelText(ctx, lines[0] ?? '', 12, 111, { color: EMERALD_PALETTE.textDark });
    drawPixelText(ctx, lines[1] ?? '', 12, 123, { color: EMERALD_PALETTE.textDark });
    drawPixelText(ctx, lines[2] ?? '', 12, 135, { color: EMERALD_PALETTE.borderMid });
  }

  render(ctx: CanvasRenderingContext2D): void {
    const activeDetail = this.speciesList[this.cursorIndex];
    if (this.detailOpen && activeDetail && this.isSpeciesSeen(activeDetail)) {
      this.renderDetail(ctx, activeDetail);
      return;
    }

    const save = this.context.getSaveState();
    const seenList = save?.pokedexSeen ?? [];
    const caughtList = save?.pokedexCaught ?? [];

    ctx.fillStyle = '#a82028';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    // Top bar
    drawWindow(ctx, 4, 4, 232, 22, { style: 'standard' });
    drawPixelText(ctx, 'HOENN POKéDEX', 12, 11, {
      color: EMERALD_PALETTE.textRed,
    });
    drawPixelText(
      ctx,
      `SEEN:${seenList.length} CAUGHT:${caughtList.length}`,
      228,
      11,
      { color: EMERALD_PALETTE.textDark, align: 'right' },
    );

    // Left preview card
    const highlighted = this.speciesList[this.cursorIndex];
    const highlightedSeen =
      highlighted &&
      (seenList.includes(highlighted.id) || caughtList.includes(highlighted.id));
    drawWindow(ctx, 4, 28, 82, 104, { style: 'standard' });
    if (highlighted && highlightedSeen) {
      renderPokemonSprite(
        ctx,
        this.context.sprites,
        highlighted,
        highlighted.id,
        18,
        38,
        52,
      );
      drawTypeBadge(ctx, highlighted.types[0], 10, 98, 33);
      if (highlighted.types[1]) {
        drawTypeBadge(ctx, highlighted.types[1], 45, 98, 33);
      }
    } else {
      drawPixelText(ctx, '?', 45, 68, {
        color: EMERALD_PALETTE.borderMid,
        scale: 2,
        align: 'center',
      });
    }

    // Scrollable Hoenn list
    drawWindow(ctx, 88, 28, 148, 104, { style: 'standard' });
    if (this.speciesList.length === 0) {
      drawPixelText(ctx, 'NO SPECIES DATA', 162, 74, {
        color: EMERALD_PALETTE.borderMid,
        align: 'center',
      });
    } else {
      const end = Math.min(
        this.speciesList.length,
        this.scrollOffset + PokedexScene.VISIBLE_ROWS,
      );
      for (let i = this.scrollOffset; i < end; i++) {
        const sp = this.speciesList[i];
        const ry = 35 + (i - this.scrollOffset) * 13;
        const selected = i === this.cursorIndex;
        const caught = caughtList.includes(sp.id);
        const seen = seenList.includes(sp.id) || caught;

        if (selected) {
          drawCursorArrow(ctx, 94, ry);
        }
        const num = (sp.hoennDexNumber ?? sp.dexNumber)
          .toString()
          .padStart(3, '0');
        drawPixelText(ctx, num, 103, ry, {
          color: EMERALD_PALETTE.borderMid,
        });
        if (caught) {
          drawFallbackPokeball(ctx, 'poke_ball', 127, ry + 3, 4);
        }
        drawPixelText(
          ctx,
          seen ? sp.name.toUpperCase().slice(0, 12) : '-----',
          135,
          ry,
          {
            color: selected ? EMERALD_PALETTE.textRed : EMERALD_PALETTE.textDark,
          },
        );
      }
      drawScrollArrows(
        ctx,
        223,
        34,
        120,
        this.scrollOffset > 0,
        end < this.speciesList.length,
        this.timerMs,
      );
    }

    drawWindow(ctx, 4, 134, 232, 22, { style: 'emerald' });
    drawPixelText(ctx, 'A: DATA   B: BACK', 120, 141, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });
  }
}
