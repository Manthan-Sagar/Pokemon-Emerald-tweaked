import { recomputePokemonStats, recordPokedexCaught } from '../core';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonInstance,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import { drawPixelText, renderPokemonSprite } from './primitives';
import {
  getPokemonDisplayName,
  safePlayBgm,
  safePlaySfx,
  type EvolutionOutcome,
  type UiContext,
} from './types';

export interface EvolutionScenePayload {
  pokemon: PokemonInstance;
  fromSpeciesId?: string;
  toSpeciesId: string;
  partyIndex?: number;
  canCancel?: boolean;
  onComplete?: (outcome: EvolutionOutcome) => void;
}

/** Sparkling Gen 3 Evolution Cutscene supporting B-button cancel. */
export class EvolutionScene implements GameScene<'evolution'> {
  readonly mode = 'evolution' as const;

  private readonly context: UiContext;
  private readonly dialogue: DialogueOverlay;
  private payload: EvolutionScenePayload | null = null;
  private fromSpeciesId = '';
  private toSpeciesId = '';
  private phase: 'intro' | 'morphing' | 'complete' | 'cancelled' = 'intro';
  private timerMs = 0;

  private static readonly MORPH_DURATION_MS = 2200;

  constructor(context: UiContext) {
    this.context = context;
    this.dialogue = new DialogueOverlay(context);
  }

  enter(payload?: EvolutionScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    if (!payload || typeof payload !== 'object') {
      this.payload = null;
      return;
    }
    this.payload = payload as EvolutionScenePayload;
    this.fromSpeciesId =
      this.payload.fromSpeciesId ?? this.payload.pokemon.speciesId;
    this.toSpeciesId = this.payload.toSpeciesId;
    this.phase = 'intro';
    this.timerMs = 0;

    safePlayBgm(this.context, 'evolution');
    const monName = getPokemonDisplayName(this.payload.pokemon, this.context.data);
    this.dialogue.open([`What? ${monName} is evolving!`], {
      textSpeed: 'fast',
      onComplete: () => {
        this.phase = 'morphing';
        this.timerMs = 0;
        safePlaySfx(this.context, 'shiny');
      },
    });
  }

  exit(): void {
    this.dialogue.close();
  }

  getPhase(): 'intro' | 'morphing' | 'complete' | 'cancelled' {
    return this.phase;
  }

  private finish(evolved: boolean): void {
    const outcome: EvolutionOutcome = {
      evolved,
      fromSpeciesId: this.fromSpeciesId,
      toSpeciesId: this.toSpeciesId,
    };
    if (this.payload?.onComplete) {
      this.payload.onComplete(outcome);
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private cancelEvolution(): void {
    if (!this.payload) return;
    this.phase = 'cancelled';
    safePlaySfx(this.context, 'cancel');
    const monName = getPokemonDisplayName(this.payload.pokemon, this.context.data);
    this.dialogue.open([`...Huh? ${monName} stopped evolving!`], {
      textSpeed: 'fast',
      onComplete: () => this.finish(false),
    });
  }

  private completeEvolution(): void {
    if (!this.payload) return;
    this.phase = 'complete';
    safePlaySfx(this.context, 'catch_success');
    this.context.playCry?.(this.toSpeciesId);

    const save = this.context.getSaveState();
    const partyIdx = this.payload.partyIndex ?? 0;
    if (save && this.context.evolvePokemon) {
      this.context.evolvePokemon(save, partyIdx, this.toSpeciesId);
    } else {
      this.payload.pokemon.speciesId = this.toSpeciesId;
      const targetSpecies = this.context.data.getSpecies(this.toSpeciesId);
      if (targetSpecies) {
        recomputePokemonStats(this.payload.pokemon, targetSpecies);
      }
      if (save) {
        recordPokedexCaught(save, this.toSpeciesId);
      }
    }

    const oldName = getPokemonDisplayName(this.payload.pokemon, this.context.data);
    const newSpecies = this.context.data.getSpecies(this.toSpeciesId);
    const newName = (newSpecies?.name ?? this.toSpeciesId).toUpperCase();

    this.dialogue.open(
      [`Congratulations! Your ${oldName} evolved into ${newName}!`],
      {
        textSpeed: 'fast',
        onComplete: () => this.finish(true),
      },
    );
  }

  update(dtMs: number, input: InputState): void {
    if (!this.payload) return;
    this.timerMs += dtMs;

    if (this.phase === 'morphing') {
      if (input.justPressed.b && this.payload.canCancel !== false) {
        this.cancelEvolution();
        return;
      }
      if (this.timerMs >= EvolutionScene.MORPH_DURATION_MS) {
        this.completeEvolution();
      }
      return;
    }

    this.dialogue.update(dtMs, input);
  }

  render(ctx: CanvasRenderingContext2D): void {
    // Deep emerald/violet evolution stage
    ctx.fillStyle = '#0c1c2c';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    ctx.fillStyle = '#183850';
    ctx.fillRect(0, 24, GBA_WIDTH, 76);

    if (!this.payload) return;

    const showTarget =
      this.phase === 'complete' ||
      (this.phase === 'morphing' &&
        Math.floor(this.timerMs / Math.max(60, 220 - this.timerMs * 0.08)) % 2 === 1);

    const displayId = showTarget ? this.toSpeciesId : this.fromSpeciesId;
    const species = this.context.data.getSpecies(displayId);

    // Pedestal glow
    ctx.fillStyle = this.phase === 'morphing' ? '#48c8a0' : '#286078';
    ctx.fillRect(82, 82, 76, 12);

    renderPokemonSprite(
      ctx,
      this.context.sprites,
      species,
      displayId,
      92,
      36,
      56,
      { shiny: this.payload.pokemon.shiny },
    );

    // Orbiting evolution sparkles
    if (this.phase === 'morphing' || this.phase === 'complete') {
      const count = 8;
      for (let i = 0; i < count; i++) {
        const angle = this.timerMs * 0.005 + (i * Math.PI * 2) / count;
        const radius = this.phase === 'complete' ? 42 : 28 + Math.sin(this.timerMs * 0.008) * 8;
        const sx = Math.round(120 + Math.cos(angle) * radius);
        const sy = Math.round(62 + Math.sin(angle) * (radius * 0.55));
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#8ef5c0';
        ctx.fillRect(sx, sy, 3, 3);
      }
    }

    if (this.phase === 'morphing' && this.payload.canCancel !== false) {
      drawPixelText(ctx, 'PRESS B TO CANCEL', 120, 128, {
        color: '#a8d8c8',
        shadowColor: '#081018',
        align: 'center',
      });
    } else {
      this.dialogue.render(ctx);
    }
  }
}
