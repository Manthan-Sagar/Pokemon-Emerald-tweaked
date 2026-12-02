import { expForLevel, recomputePokemonStats } from '../core/gameState';
import type {
  EvolutionRule,
  ItemData,
  MoveSlot,
  PokemonInstance,
  SpeciesData,
  StatKey,
} from '../types';
import type {
  ApplyBagItemResult,
  BattleDataProvider,
  EvolutionCheckContext,
  EvolvePokemonResult,
  LearnMoveResult,
  ProgressionDataProvider,
} from './types';

/** Clones a Pokémon instance deeply enough for pure functional progression updates. */
export function clonePokemonInstance(pokemon: PokemonInstance): PokemonInstance {
  return {
    ...pokemon,
    ivs: { ...pokemon.ivs },
    evs: { ...pokemon.evs },
    stats: { ...pokemon.stats },
    moves: pokemon.moves.map((slot) => ({ ...slot })),
  };
}

/**
 * Teaches `moveId` to `pokemon` if < 4 moves are known, or replaces slot `replaceIndex`
 * (0..3). Returns `needsReplacement: true` when 4 moves are known and no index was given.
 */
export function learnOrReplaceMove(
  pokemon: PokemonInstance,
  moveId: string,
  data: Pick<BattleDataProvider, 'getMove'>,
  replaceIndex?: number,
): LearnMoveResult {
  const next = clonePokemonInstance(pokemon);
  if (next.moves.some((slot) => slot.moveId === moveId)) {
    return {
      pokemon: next,
      learned: false,
      alreadyKnown: true,
      needsReplacement: false,
    };
  }

  const move = data.getMove(moveId);
  const newSlot: MoveSlot = {
    moveId,
    pp: move.pp,
    maxPp: move.pp,
    ppUps: 0,
  };

  if (next.moves.length < 4) {
    next.moves.push(newSlot);
    return {
      pokemon: next,
      learned: true,
      alreadyKnown: false,
      needsReplacement: false,
    };
  }

  if (replaceIndex !== undefined && replaceIndex >= 0 && replaceIndex < 4) {
    const replacedMoveId = next.moves[replaceIndex].moveId;
    next.moves[replaceIndex] = newSlot;
    return {
      pokemon: next,
      learned: true,
      alreadyKnown: false,
      needsReplacement: false,
      replacedMoveId,
    };
  }

  return {
    pokemon: next,
    learned: false,
    alreadyKnown: false,
    needsReplacement: true,
  };
}

/**
 * Evaluates whether `pokemon` satisfies any evolution rule on `species` for the given trigger.
 */
export function checkReadyEvolution(
  pokemon: PokemonInstance,
  species: SpeciesData,
  context: EvolutionCheckContext = {},
): EvolutionRule | null {
  if (pokemon.isEgg || pokemon.heldItemId === 'everstone') {
    return null;
  }

  const trigger = context.trigger ?? 'level_up';
  const personalityLowMod10 = Math.abs(pokemon.personalityValue ?? 0) % 10;

  for (const rule of species.evolutions) {
    switch (rule.method) {
      case 'level':
        if (trigger === 'level_up' && pokemon.level >= (rule.level ?? 100)) {
          return rule;
        }
        break;
      case 'stone':
        if (
          trigger === 'stone' &&
          context.itemId !== undefined &&
          rule.itemId === context.itemId
        ) {
          return rule;
        }
        break;
      case 'trade':
        if (trigger === 'trade') {
          if (!rule.itemId || rule.itemId === pokemon.heldItemId) {
            return rule;
          }
        } else if (trigger === 'stone' && context.itemId) {
          if (!rule.itemId && context.itemId === 'linking_cord') {
            return rule;
          }
          if (rule.itemId && rule.itemId === context.itemId) {
            return rule;
          }
        }
        break;
      case 'friendship':
        if (
          trigger === 'level_up' &&
          pokemon.friendship >= (rule.minFriendship ?? 220)
        ) {
          return rule;
        }
        break;
      case 'level_atk_gt_def':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 20) &&
          pokemon.stats.atk > pokemon.stats.def
        ) {
          return rule;
        }
        break;
      case 'level_atk_lt_def':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 20) &&
          pokemon.stats.atk < pokemon.stats.def
        ) {
          return rule;
        }
        break;
      case 'level_atk_eq_def':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 20) &&
          pokemon.stats.atk === pokemon.stats.def
        ) {
          return rule;
        }
        break;
      case 'level_high_personality':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 7) &&
          personalityLowMod10 >= 5
        ) {
          return rule;
        }
        break;
      case 'level_low_personality':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 7) &&
          personalityLowMod10 < 5
        ) {
          return rule;
        }
        break;
      case 'shed':
        if (
          trigger === 'level_up' &&
          pokemon.level >= (rule.level ?? 20) &&
          context.hasEmptyPartySlot
        ) {
          return rule;
        }
        break;
      case 'beauty':
        break;
    }
  }

  return null;
}

/**
 * Evolves `pokemon` into `targetSpecies`, updating stats and teaching any
 * evolution-level moves. Returns a new PokemonInstance plus learned/prompt moves.
 */
export function evolvePokemon(
  pokemon: PokemonInstance,
  targetSpecies: SpeciesData,
  data: ProgressionDataProvider,
): EvolvePokemonResult {
  const evolvedFrom = pokemon.speciesId;
  const oldSpecies = data.getSpecies(evolvedFrom);
  let next = clonePokemonInstance(pokemon);
  next.speciesId = targetSpecies.id;

  // Map ability slot cleanly onto evolved species
  if (!targetSpecies.abilities.includes(next.ability)) {
    const oldIdx = oldSpecies.abilities.indexOf(next.ability);
    next.ability =
      oldIdx >= 0 && oldIdx < targetSpecies.abilities.length
        ? targetSpecies.abilities[oldIdx]
        : targetSpecies.abilities[0];
  }

  recomputePokemonStats(next, targetSpecies);

  const learnedMoves: string[] = [];
  const promptMoves: string[] = [];
  for (const entry of targetSpecies.learnset) {
    if (entry.level === next.level || entry.level === 0) {
      const res = learnOrReplaceMove(next, entry.moveId, data);
      next = res.pokemon;
      if (res.learned) {
        learnedMoves.push(entry.moveId);
      } else if (res.needsReplacement) {
        promptMoves.push(entry.moveId);
      }
    }
  }

  return {
    pokemon: next,
    evolvedFrom,
    evolvedTo: targetSpecies.id,
    learnedMoves,
    promptMoves,
  };
}

/**
 * Applies a bag item (Potion, Status Heal, Revive, Ether/Elixir, Rare Candy,
 * Vitamin, Evolution Stone, or TM/HM) to a party Pokémon outside battle.
 */
export function applyBagItemToPokemon(
  pokemon: PokemonInstance,
  item: ItemData,
  data: ProgressionDataProvider,
  options: { moveIndex?: number; replaceIndex?: number } = {},
): ApplyBagItemResult {
  let next = clonePokemonInstance(pokemon);
  if (next.isEgg) {
    return { applied: false, pokemon: next, message: "It won't have any effect." };
  }
  const species = data.getSpecies(next.speciesId);
  const name = next.nickname || species.name;
  const effect = item.effect;

  switch (effect.kind) {
    case 'heal_hp': {
      if (next.currentHp <= 0 || next.currentHp >= next.stats.hp) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      const amount = effect.amount === 'full' ? next.stats.hp : effect.amount;
      const before = next.currentHp;
      next.currentHp = Math.min(next.stats.hp, next.currentHp + amount);
      return {
        applied: true,
        pokemon: next,
        message: `${name}'s HP was restored by ${next.currentHp - before} point(s).`,
      };
    }

    case 'heal_status': {
      if (next.currentHp <= 0 || next.status === 'none') {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      const matches =
        effect.status === 'all' ||
        next.status === effect.status ||
        (effect.status === 'poison' && next.status === 'bad_poison');
      if (!matches) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      next.status = 'none';
      delete next.sleepTurns;
      delete next.toxicCounter;
      return {
        applied: true,
        pokemon: next,
        message: `${name} was cured of its status problem!`,
      };
    }

    case 'heal_hp_status': {
      if (
        next.currentHp <= 0 ||
        (next.currentHp >= next.stats.hp && next.status === 'none')
      ) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      if (effect.hp === 'full') {
        next.currentHp = next.stats.hp;
      } else {
        next.currentHp = Math.min(next.stats.hp, next.currentHp + effect.hp);
      }
      next.status = 'none';
      delete next.sleepTurns;
      delete next.toxicCounter;
      return {
        applied: true,
        pokemon: next,
        message: `${name} regained full health!`,
      };
    }

    case 'revive': {
      if (next.currentHp > 0) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      next.currentHp = Math.max(1, Math.floor(next.stats.hp * effect.hpFraction));
      next.status = 'none';
      delete next.sleepTurns;
      delete next.toxicCounter;
      return {
        applied: true,
        pokemon: next,
        message: `${name} was revived!`,
      };
    }

    case 'restore_pp': {
      if (effect.allMoves) {
        let changed = false;
        for (const slot of next.moves) {
          if (slot.pp < slot.maxPp) {
            slot.pp =
              effect.amount === 'full'
                ? slot.maxPp
                : Math.min(slot.maxPp, slot.pp + effect.amount);
            changed = true;
          }
        }
        if (!changed) {
          return { applied: false, pokemon: next, message: "It won't have any effect." };
        }
        return { applied: true, pokemon: next, message: `${name}'s PP was restored!` };
      }
      const idx = options.moveIndex ?? 0;
      const slot = next.moves[idx];
      if (!slot || slot.pp >= slot.maxPp) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      slot.pp =
        effect.amount === 'full'
          ? slot.maxPp
          : Math.min(slot.maxPp, slot.pp + effect.amount);
      return { applied: true, pokemon: next, message: `${name}'s PP was restored!` };
    }

    case 'rare_candy': {
      if (next.level >= 100) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      next.level += 1;
      next.exp = expForLevel(species.growthRate, next.level);
      recomputePokemonStats(next, species);

      const learnedMoves: string[] = [];
      const promptMoves: string[] = [];
      for (const entry of species.learnset) {
        if (entry.level === next.level) {
          const res = learnOrReplaceMove(next, entry.moveId, data);
          next = res.pokemon;
          if (res.learned) {
            learnedMoves.push(entry.moveId);
          } else if (res.needsReplacement) {
            promptMoves.push(entry.moveId);
          }
        }
      }

      const evolutionReady = checkReadyEvolution(next, species, {
        trigger: 'level_up',
      });
      return {
        applied: true,
        pokemon: next,
        message: `${name} grew to Lv. ${next.level}!`,
        leveledUp: true,
        evolutionReady,
        learnedMoves,
        promptMoves,
      };
    }

    case 'vitamin': {
      const statKeys: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
      const totalEvs = statKeys.reduce((sum, key) => sum + next.evs[key], 0);
      const currentStatEv = next.evs[effect.stat];
      if (currentStatEv >= 100 || totalEvs >= 510) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      const room = Math.min(100 - currentStatEv, 510 - totalEvs);
      const actual = Math.min(effect.amount, room);
      if (actual <= 0) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      next.evs[effect.stat] += actual;
      recomputePokemonStats(next, species);
      return {
        applied: true,
        pokemon: next,
        message: `${name}'s base ${effect.stat.toUpperCase()} rose!`,
      };
    }

    case 'evolution_stone': {
      const rule = checkReadyEvolution(next, species, {
        trigger: 'stone',
        itemId: effect.stoneId,
      });
      if (!rule) {
        return { applied: false, pokemon: next, message: "It won't have any effect." };
      }
      const targetSpecies = data.getSpecies(rule.targetSpeciesId);
      const evoResult = evolvePokemon(next, targetSpecies, data);
      return {
        applied: true,
        pokemon: evoResult.pokemon,
        message: `${name} evolved into ${targetSpecies.name}!`,
        evolutionReady: rule,
        learnedMoves: evoResult.learnedMoves,
        promptMoves: evoResult.promptMoves,
      };
    }

    case 'tm_hm': {
      const compatible =
        species.tmCompatibility.includes(effect.tmId) ||
        species.tmCompatibility.includes(effect.moveId) ||
        species.tmCompatibility.includes(item.id);
      if (!compatible) {
        return {
          applied: false,
          pokemon: next,
          message: `${name} cannot learn ${data.getMove(effect.moveId).name}.`,
        };
      }
      const res = learnOrReplaceMove(
        next,
        effect.moveId,
        data,
        options.replaceIndex,
      );
      if (res.alreadyKnown) {
        return {
          applied: false,
          pokemon: next,
          message: `${name} already knows ${data.getMove(effect.moveId).name}.`,
        };
      }
      if (res.needsReplacement) {
        return {
          applied: false,
          pokemon: next,
          message: `${name} already knows 4 moves.`,
          promptMoves: [effect.moveId],
        };
      }
      return {
        applied: true,
        pokemon: res.pokemon,
        message: `${name} learned ${data.getMove(effect.moveId).name}!`,
        learnedMoves: [effect.moveId],
      };
    }

    default:
      return { applied: false, pokemon: next, message: "It won't have any effect." };
  }
}
