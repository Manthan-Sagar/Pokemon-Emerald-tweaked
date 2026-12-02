import {
  addItem,
  consumeItem,
  createPokemonInstance,
  recordPokedexCaught,
  type Rng,
} from '../core';
import {
  EMERALD_DATA,
  SPECIES_LIST,
  findMove,
  findSpecies,
  getItem,
  getTypeEffectiveness,
} from '../data';
import {
  applyBagItemToPokemon,
  applyForcedSwitch,
  checkReadyEvolution,
  createBattleState,
  evolvePokemon,
  executeTurn,
  learnOrReplaceMove,
} from '../engine';
import type {
  BattleSceneRenderer,
  OverworldRenderer,
  PokemonSpriteRenderer,
} from '../render';
import { drawCompiledSprite } from '../render';
import type {
  BattleAction,
  BattleConfig,
  BattleEvent,
  BattleState,
  PlayerSaveState,
  PokemonInstance,
  TrainerConfig,
} from '../types';
import type {
  BagUseResult,
  BattleRunner,
  BattleStepResult,
  MoveLearnOutcome,
  SpriteDrawer,
  UiContext,
  UiDataLookup,
} from '../ui';
import { MAPS_BY_ID } from '../world';

/** Creates the read-only UI data lookup backed by EMERALD_DATA and MAPS_BY_ID. */
export function createUiDataLookup(): UiDataLookup {
  return {
    getSpecies: (speciesId) => findSpecies(speciesId),
    getMove: (moveId) => findMove(moveId),
    getItem: (itemId) => getItem(itemId),
    getAllSpecies: () => SPECIES_LIST,
    getMapName: (mapId) => MAPS_BY_ID[mapId]?.name ?? mapId.toUpperCase(),
    getTypeEffectiveness: (moveType, defenderTypes) =>
      getTypeEffectiveness(moveType, defenderTypes),
  };
}

/** Creates the SpriteDrawer adapter connecting UI scenes to src/render/ pixel-art renderers. */
export function createSpriteDrawer(
  pokemonSprites: PokemonSpriteRenderer,
  overworldRenderer: OverworldRenderer,
  battleRenderer: BattleSceneRenderer,
): SpriteDrawer {
  return {
    drawPokemonSprite: (ctx, speciesId, x, y, options) => {
      const species = findSpecies(speciesId);
      const targetSize = options?.width ?? options?.height ?? 32;
      const scale = Math.max(
        1,
        Math.round(options?.scale ?? (targetSize >= 56 ? 2 : 1)),
      );
      const renderedSize = 32 * scale;
      const dx = Math.round(x + (targetSize - renderedSize) / 2);
      const dy = Math.round(y + (targetSize - renderedSize) / 2);

      pokemonSprites.drawPokemon(ctx, species ?? speciesId, dx, dy, {
        view: options?.back ? 'back' : 'front',
        shiny: options?.shiny,
        visualHint: species?.palette,
        types: species?.types,
        scale,
        alpha: options?.alpha,
      });
    },
    drawTrainerSprite: (ctx, spriteKey, x, y, options) => {
      const targetSize = options?.width ?? options?.height ?? 32;
      const scale = Math.max(
        1,
        Math.round(options?.scale ?? (targetSize >= 56 ? 2 : 1)),
      );
      const renderedSize = 32 * scale;
      const dx = Math.round(x + (targetSize - renderedSize) / 2);
      const dy = Math.round(y + (targetSize - renderedSize) / 2);

      pokemonSprites.drawTrainer(ctx, spriteKey, dx, dy, {
        back: options?.back,
        scale,
      });
    },
    drawOverworldSprite: (ctx, spriteKey, x, y, options) => {
      const sprite = overworldRenderer.getCharacterSprite(
        spriteKey,
        options?.direction ?? 'down',
        options?.frame ?? 0,
      );
      drawCompiledSprite(ctx, sprite, x, y);
    },
    drawBattleBackground: (ctx, bgKey, _width, height) => {
      battleRenderer.renderBackground(ctx, bgKey, 0, height);
    },
    drawPokeball: (ctx, ballId, x, y, options) => {
      const scale = Math.max(1, Math.round(options?.scale ?? 1));
      const frame = options?.open ? 'open' : 'closed';
      const dx = Math.round(x - 8 * scale);
      const dy = Math.round(y - 8 * scale);
      pokemonSprites.drawPokeball(ctx, ballId, dx, dy, { frame, scale });
    },
  };
}

/** Instantiates a trainer's full party using authentic species, moves, held items, and abilities. */
export function buildTrainerParty(
  trainer: TrainerConfig,
  rng: Rng,
): PokemonInstance[] {
  return trainer.party.map((spec) => {
    const species = EMERALD_DATA.getSpecies(spec.speciesId);
    return createPokemonInstance({
      species,
      level: spec.level,
      rng,
      moves: spec.moves,
      moveDataById: EMERALD_DATA.movesById,
      heldItemId: spec.heldItemId ?? null,
      ability: spec.ability,
      ivs: spec.ivs,
      shiny: false,
      metLocation: 'HOENN',
      otName: trainer.name,
    });
  });
}

/** Instantiates a wild Pokémon encounter at the given species, level, and location. */
export function createWildPokemon(
  speciesId: string,
  level: number,
  metLocation: string,
  rng: Rng,
): PokemonInstance {
  const species = EMERALD_DATA.getSpecies(speciesId);
  return createPokemonInstance({
    species,
    level,
    rng,
    moveDataById: EMERALD_DATA.movesById,
    metLocation,
  });
}

/** Handles overworld bag item usage including Repel, Escape Rope, Vitamins, Rare Candy, and Stones. */
export function useOverworldBagItem(
  state: PlayerSaveState,
  itemId: string,
  targetPartyIndex?: number,
  options?: {
    isCave?: boolean;
    onEscapeRope?: () => void;
    onMachBike?: () => void;
    onAcroBike?: () => void;
    onFish?: (rodId: 'old_rod' | 'good_rod' | 'super_rod') => BagUseResult;
    onItemfinder?: () => BagUseResult;
    onWailmerPail?: () => BagUseResult;
    onFrontierPass?: () => BagUseResult;
  },
): BagUseResult {
  const item = getItem(itemId);
  if (!item) {
    return { used: false, message: "It won't have any effect." };
  }

  if (item.effect.kind === 'repel') {
    consumeItem(state, itemId, 1);
    state.repelSteps = Math.max(state.repelSteps, item.effect.steps);
    return {
      used: true,
      message: `${state.name.toUpperCase()} used ${item.name}! Wild POKéMON will stay away.`,
    };
  }

  if (item.effect.kind === 'escape_rope') {
    if (!options?.isCave) {
      return { used: false, message: "Can't use that here!" };
    }
    consumeItem(state, itemId, 1);
    options.onEscapeRope?.();
    return {
      used: true,
      message: `${state.name.toUpperCase()} used ESCAPE ROPE!`,
    };
  }

  if (item.effect.kind === 'key_item') {
    if (item.id === 'mach_bike') {
      options?.onMachBike?.();
      return {
        used: true,
        message: 'Switched the MACH BIKE mode!',
      };
    }
    if (item.id === 'acro_bike') {
      options?.onAcroBike?.();
      return {
        used: true,
        message: 'Switched the ACRO BIKE mode!',
      };
    }
    if (item.id === 'old_rod' || item.id === 'good_rod' || item.id === 'super_rod') {
      if (options?.onFish) {
        return options.onFish(item.id);
      }
      return { used: false, message: "Can't use the rod here! Face water first." };
    }
    if (item.id === 'itemfinder') {
      if (options?.onItemfinder) {
        return options.onItemfinder();
      }
      return { used: true, message: 'The ITEMFINDER is silent.' };
    }
    if (item.id === 'wailmer_pail') {
      if (options?.onWailmerPail) {
        return options.onWailmerPail();
      }
      return { used: true, message: 'Watered nearby soil with the WAILMER PAIL.' };
    }
    if (item.id === 'frontier_pass') {
      if (options?.onFrontierPass) {
        return options.onFrontierPass();
      }
      const bp = state.battlePoints ?? 0;
      const streak = state.frontierStreak ?? 0;
      return {
        used: true,
        message: `FRONTIER PASS — BP: ${bp}, Best Streak: ${streak} wins.`,
      };
    }
    return { used: true, message: `${item.name}: ${item.description}` };
  }

  if (targetPartyIndex === undefined) {
    return { used: false, message: 'Select a POKéMON first.' };
  }

  const mon = state.party[targetPartyIndex];
  if (!mon || mon.isEgg) {
    return { used: false, message: "It won't have any effect." };
  }

  // Intercept evolution stones before instant mutation so EvolutionScene can animate the morph.
  if (item.effect.kind === 'evolution_stone') {
    const species = EMERALD_DATA.getSpecies(mon.speciesId);
    const rule = checkReadyEvolution(mon, species, {
      trigger: 'stone',
      itemId: item.effect.stoneId,
    }) ?? checkReadyEvolution(mon, species, {
      trigger: 'stone',
      itemId: item.id,
    });
    if (!rule) {
      return { used: false, message: "It won't have any effect." };
    }
    consumeItem(state, itemId, 1);
    const monName = (mon.nickname || species.name).toUpperCase();
    return {
      used: true,
      message: `${monName} is reacting to the ${item.name}!`,
      triggerEvolution: {
        partyIndex: targetPartyIndex,
        targetSpeciesId: rule.targetSpeciesId,
      },
    };
  }

  const result = applyBagItemToPokemon(mon, item, EMERALD_DATA);
  if (!result.applied) {
    return { used: false, message: result.message };
  }

  state.party[targetPartyIndex] = result.pokemon;
  consumeItem(state, itemId, 1);

  return {
    used: true,
    message: result.message,
    triggerEvolution: result.evolutionReady
      ? {
          partyIndex: targetPartyIndex,
          targetSpeciesId: result.evolutionReady.targetSpeciesId,
        }
      : undefined,
  };
}

/** Gives a bag item to a party Pokémon (returning any previously held item back to the bag). */
export function givePartyHeldItem(
  state: PlayerSaveState,
  itemId: string,
  partyIndex: number,
): { ok: boolean; message: string } {
  const mon = state.party[partyIndex];
  const item = getItem(itemId);
  if (!mon || !item) {
    return { ok: false, message: 'Unable to give item.' };
  }
  if (mon.isEgg) {
    return { ok: false, message: "EGGs can't hold items!" };
  }
  if (!consumeItem(state, itemId, 1)) {
    return { ok: false, message: 'No items remaining.' };
  }
  if (mon.heldItemId) {
    addItem(state, mon.heldItemId, 1);
  }
  mon.heldItemId = itemId;
  const monName = (mon.nickname || EMERALD_DATA.getSpecies(mon.speciesId).name).toUpperCase();
  return {
    ok: true,
    message: `${monName} was given ${item.name} to hold!`,
  };
}

/** Teaches a move cleanly using the pure progression engine while preserving instance identity. */
export function teachPartyMove(
  pokemon: PokemonInstance,
  moveId: string,
  replaceIndex?: number,
): MoveLearnOutcome {
  const res = learnOrReplaceMove(pokemon, moveId, EMERALD_DATA, replaceIndex);
  if (res.learned) {
    pokemon.moves = res.pokemon.moves;
  }
  return {
    learned: res.learned,
    replacedMoveId: res.replacedMoveId,
    replaceIndex,
    message: res.alreadyKnown
      ? 'Already knows that move!'
      : res.needsReplacement
        ? 'Needs replacement.'
        : undefined,
  };
}

/** Evolves a party Pokémon in-place on `save.party` and updates Pokédex caught data. */
export function evolvePartyPokemon(
  state: PlayerSaveState,
  partyIndex: number,
  targetSpeciesId: string,
): { evolved: boolean; message: string } {
  const mon = state.party[partyIndex];
  const targetSpecies = findSpecies(targetSpeciesId);
  if (!mon || !targetSpecies) {
    return { evolved: false, message: 'Evolution failed.' };
  }
  const evo = evolvePokemon(mon, targetSpecies, EMERALD_DATA);
  state.party[partyIndex] = evo.pokemon;
  recordPokedexCaught(state, targetSpeciesId);
  return {
    evolved: true,
    message: `Evolved into ${targetSpecies.name}!`,
  };
}

/** Creates the BattleRunner adapter bridging BattleSceneController to src/engine/. */
export function createAppBattleRunner(
  getSaveState: () => PlayerSaveState | null,
  rng: Rng,
  onAfterBattleEnd?: (state: BattleState) => void,
): BattleRunner {
  return {
    startBattle: (config: BattleConfig, playerParty: PokemonInstance[]): BattleStepResult => {
      return createBattleState(config, playerParty, EMERALD_DATA, rng);
    },
    executeTurn: (
      state: BattleState,
      action: BattleAction,
      playerPartnerAction?: BattleAction,
    ): BattleStepResult => {
      const save = getSaveState();
      if (save && state.config.type !== 'tutorial') {
        for (const act of [action, playerPartnerAction]) {
          if (act?.type !== 'item') continue;
          const item = getItem(act.itemId);
          const isBall =
            item?.pocket === 'pokeballs' || item?.effect.kind === 'pokeball';
          if (!isBall || state.config.canCatch) {
            consumeItem(save, act.itemId, 1);
          }
        }
      }
      return executeTurn(state, action, EMERALD_DATA, rng, undefined, playerPartnerAction);
    },
    applyForcedSwitch: (state: BattleState, partyIndex: number): BattleStepResult => {
      return applyForcedSwitch(state, partyIndex, EMERALD_DATA, rng);
    },
    onMoveLearnChoice: (
      state: BattleState,
      partyIndex: number,
      moveId: string,
      replaceIndex: number | null,
    ): BattleStepResult => {
      const nextState: BattleState = {
        ...state,
        player: {
          ...state.player,
          party: state.player.party.map((mon) => ({
            ...mon,
            ivs: { ...mon.ivs },
            evs: { ...mon.evs },
            stats: { ...mon.stats },
            moves: mon.moves.map((m) => ({ ...m })),
          })),
        },
      };
      const events: BattleEvent[] = [];
      const mon = nextState.player.party[partyIndex];
      if (mon && replaceIndex !== null && replaceIndex >= 0 && replaceIndex < 4) {
        const res = learnOrReplaceMove(mon, moveId, EMERALD_DATA, replaceIndex);
        nextState.player.party[partyIndex] = res.pokemon;
        if (res.learned) {
          events.push({
            type: 'move_learned',
            partyIndex,
            moveId,
            replacedMoveId: res.replacedMoveId,
          });
        }
      }
      return { state: nextState, events };
    },
    onEvolutionChoice: (
      state: BattleState,
      partyIndex: number,
      fromSpeciesId: string,
      toSpeciesId: string,
      accepted: boolean,
    ): BattleStepResult => {
      if (!accepted) {
        return { state, events: [] };
      }
      const nextState: BattleState = {
        ...state,
        player: {
          ...state.player,
          party: state.player.party.map((mon) => ({
            ...mon,
            ivs: { ...mon.ivs },
            evs: { ...mon.evs },
            stats: { ...mon.stats },
            moves: mon.moves.map((m) => ({ ...m })),
          })),
        },
      };
      const events: BattleEvent[] = [];
      const mon = nextState.player.party[partyIndex];
      const targetSpecies = findSpecies(toSpeciesId);
      if (mon && targetSpecies) {
        const evo = evolvePokemon(mon, targetSpecies, EMERALD_DATA);
        nextState.player.party[partyIndex] = evo.pokemon;
        events.push({
          type: 'evolution_complete',
          partyIndex,
          fromSpeciesId,
          toSpeciesId,
        });
        for (const learnedMove of evo.learnedMoves) {
          events.push({
            type: 'move_learned',
            partyIndex,
            moveId: learnedMove,
          });
          events.push({
            type: 'message',
            text: `${targetSpecies.name} learned ${EMERALD_DATA.getMove(learnedMove).name}!`,
          });
        }
        for (const promptMove of evo.promptMoves) {
          events.push({
            type: 'learn_move_prompt',
            partyIndex,
            moveId: promptMove,
          });
        }
      }
      return { state: nextState, events };
    },
    onBattleEnd: (state: BattleState) => {
      onAfterBattleEnd?.(state);
    },
  };
}

export type AppUiContextBuilder = () => UiContext;
