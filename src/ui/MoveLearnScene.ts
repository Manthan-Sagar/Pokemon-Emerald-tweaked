import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonInstance,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCategoryBadge,
  drawCursorArrow,
  drawPixelText,
  drawTypeBadge,
  drawWindow,
  renderPokemonSprite,
  wrapPixelText,
} from './primitives';
import {
  getMoveDisplayName,
  getPokemonDisplayName,
  safePlaySfx,
  type MoveLearnOutcome,
  type UiContext,
} from './types';

export interface MoveLearnPayload {
  pokemon: PokemonInstance;
  moveId: string;
  allowCancel?: boolean;
  mutatePokemon?: boolean;
  onComplete?: (outcome: MoveLearnOutcome) => void;
}

/** 4-Move Replacement Scene for level-up move prompts and TM/HM teaching. */
export class MoveLearnScene implements GameScene<'move_learn'> {
  readonly mode = 'move_learn' as const;

  private readonly context: UiContext;
  private readonly confirmOverlay: DialogueOverlay;
  private payload: MoveLearnPayload | null = null;
  private cursorIndex = 0;

  constructor(context: UiContext) {
    this.context = context;
    this.confirmOverlay = new DialogueOverlay(context);
  }

  enter(payload?: MoveLearnPayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    if (payload && typeof payload === 'object') {
      this.payload = payload as MoveLearnPayload;
    } else {
      this.payload = null;
    }
    this.cursorIndex = 0;
    this.confirmOverlay.close();
  }

  exit(): void {
    this.confirmOverlay.close();
  }

  getCursorIndex(): number {
    return this.cursorIndex;
  }

  private finish(outcome: MoveLearnOutcome): void {
    const cb = this.payload?.onComplete;
    this.confirmOverlay.close();
    if (cb) {
      cb(outcome);
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private applyReplacement(replaceIndex: number): void {
    if (!this.payload) return;
    const { pokemon, moveId, mutatePokemon = true } = this.payload;
    const oldMoveId = pokemon.moves[replaceIndex]?.moveId;
    const newMove = this.context.data.getMove(moveId);
    const monName = getPokemonDisplayName(pokemon, this.context.data);
    const oldName = oldMoveId ? getMoveDisplayName(oldMoveId, this.context.data) : 'MOVE';
    const newName = getMoveDisplayName(moveId, this.context.data);

    let result: MoveLearnOutcome;
    if (this.context.teachMove) {
      result = this.context.teachMove(pokemon, moveId, replaceIndex);
    } else {
      if (mutatePokemon) {
        const pp = newMove?.pp ?? 20;
        pokemon.moves[replaceIndex] = {
          moveId,
          pp,
          maxPp: pp,
          ppUps: 0,
        };
      }
      result = {
        learned: true,
        replaceIndex,
        replacedMoveId: oldMoveId,
        message: `${monName} forgot ${oldName} and learned ${newName}!`,
      };
    }

    safePlaySfx(this.context, 'item_get');
    this.confirmOverlay.open(
      [result.message ?? `1, 2, and... Poof! ${monName} learned ${newName}!`],
      {
        textSpeed: 'fast',
        onComplete: () => {
          this.finish({ ...result, replaceIndex, replacedMoveId: oldMoveId });
        },
      },
    );
  }

  private promptReplace(index: number): void {
    if (!this.payload) return;
    const newName = getMoveDisplayName(this.payload.moveId, this.context.data);

    if (index >= this.payload.pokemon.moves.length) {
      if (this.payload.allowCancel === false) {
        safePlaySfx(this.context, 'bump');
        return;
      }
      safePlaySfx(this.context, 'cancel');
      this.confirmOverlay.open([`Give up on learning ${newName}?`], {
        textSpeed: 'fast',
        instant: true,
        choices: ['YES', 'NO'],
        onChoice: (choiceIdx) => {
          if (choiceIdx === 0) {
            this.finish({ learned: false });
          }
        },
      });
      return;
    }

    const oldName = getMoveDisplayName(
      this.payload.pokemon.moves[index].moveId,
      this.context.data,
    );
    safePlaySfx(this.context, 'confirm');
    this.confirmOverlay.open([`Forget ${oldName} to learn ${newName}?`], {
      textSpeed: 'fast',
      instant: true,
      choices: ['YES', 'NO'],
      onChoice: (choiceIdx) => {
        if (choiceIdx === 0) {
          this.applyReplacement(index);
        }
      },
    });
  }

  update(dtMs: number, input: InputState): void {
    if (!this.payload) return;

    if (this.confirmOverlay.isActive()) {
      this.confirmOverlay.update(dtMs, input);
      return;
    }

    const totalSlots = this.payload.pokemon.moves.length + 1;
    if (input.justPressed.up) {
      this.cursorIndex = (this.cursorIndex + totalSlots - 1) % totalSlots;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % totalSlots;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a) {
      this.promptReplace(this.cursorIndex);
      return;
    }
    if (input.justPressed.b && this.payload.allowCancel !== false) {
      this.promptReplace(this.payload.pokemon.moves.length);
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#183848';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    if (!this.payload) return;
    const { pokemon, moveId } = this.payload;
    const species = this.context.data.getSpecies(pokemon.speciesId);
    const monName = getPokemonDisplayName(pokemon, this.context.data);

    // Header
    drawWindow(ctx, 4, 4, 232, 20, { style: 'emerald' });
    drawPixelText(ctx, 'WHICH MOVE SHOULD BE FORGOTTEN?', 120, 11, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });

    // Left Pokémon card
    drawWindow(ctx, 4, 26, 92, 68, { style: 'standard' });
    renderPokemonSprite(
      ctx,
      this.context.sprites,
      species,
      pokemon.speciesId,
      30,
      29,
      40,
      { shiny: pokemon.shiny },
    );
    drawPixelText(ctx, monName.slice(0, 10), 50, 70, {
      color: EMERALD_PALETTE.textDark,
      align: 'center',
    });
    drawPixelText(ctx, `Lv${pokemon.level}`, 50, 80, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });

    // Right Move list (4 known + NEW/KEEP)
    drawWindow(ctx, 98, 26, 138, 86, { style: 'standard' });
    for (let i = 0; i < pokemon.moves.length; i++) {
      const slot = pokemon.moves[i];
      const ry = 33 + i * 15;
      const selected = i === this.cursorIndex;
      if (selected) {
        drawCursorArrow(ctx, 104, ry);
      }
      drawPixelText(
        ctx,
        getMoveDisplayName(slot.moveId, this.context.data).slice(0, 12),
        113,
        ry,
        {
          color: selected ? EMERALD_PALETTE.textBlue : EMERALD_PALETTE.textDark,
        },
      );
      drawPixelText(ctx, `${slot.pp}/${slot.maxPp}`, 228, ry, {
        color: EMERALD_PALETTE.borderMid,
        align: 'right',
      });
    }

    const cancelIdx = pokemon.moves.length;
    const cancelY = 33 + cancelIdx * 15;
    if (this.cursorIndex === cancelIdx) {
      drawCursorArrow(ctx, 104, cancelY);
    }
    const newMoveName = getMoveDisplayName(moveId, this.context.data);
    drawPixelText(ctx, `NEW: ${newMoveName.slice(0, 11)}`, 113, cancelY, {
      color: EMERALD_PALETTE.textRed,
    });

    // Bottom move inspector
    const inspectedMoveId =
      this.cursorIndex < pokemon.moves.length
        ? pokemon.moves[this.cursorIndex].moveId
        : moveId;
    const inspected = this.context.data.getMove(inspectedMoveId);
    drawWindow(ctx, 4, 114, 232, 42, { style: 'hud' });
    if (inspected) {
      drawTypeBadge(ctx, inspected.type, 10, 119, 42);
      drawCategoryBadge(ctx, inspected.category, 55, 119);
      const pwr = inspected.power > 0 ? `${inspected.power}` : '--';
      const acc = inspected.accuracy !== null ? `${inspected.accuracy}` : '--';
      drawPixelText(ctx, `PWR:${pwr} ACC:${acc} PP:${inspected.pp}`, 82, 120, {
        color: EMERALD_PALETTE.textDark,
      });
      const desc = wrapPixelText(inspected.description, 35);
      drawPixelText(ctx, desc[0] ?? '', 10, 133, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, desc[1] ?? '', 10, 143, {
        color: EMERALD_PALETTE.borderMid,
      });
    }

    if (this.confirmOverlay.isActive()) {
      this.confirmOverlay.render(ctx);
    }
  }
}
