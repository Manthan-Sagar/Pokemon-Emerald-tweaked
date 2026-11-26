import { defaultRng, type Rng } from '../core/rng';
import type {
  BattleAction,
  BattleSideState,
  BattleState,
  MoveData,
  PokemonInstance,
} from '../types';
import {
  getEffectiveAbility,
  getEffectiveMatchupMultiplier,
  getEffectiveWeather,
  getGen3MoveCategory,
  resolveMovePower,
  resolveMoveType,
} from './mechanics';
import type { BattleDataProvider } from './types';

function scoreAiMove(params: {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSlot: number;
  defenderSlot: number;
  attackerSide: BattleSideState;
  defenderSide: BattleSideState;
  state: BattleState;
  data: BattleDataProvider;
  aiLevel: 'basic' | 'smart' | 'boss';
}): number {
  const {
    move,
    attacker,
    defender,
    attackerSlot,
    defenderSlot,
    attackerSide,
    defenderSide,
    state,
    data,
    aiLevel,
  } = params;

  const attackerSpecies = data.getSpecies(attacker.speciesId);
  const defenderSpecies = data.getSpecies(defender.speciesId);
  const attackerAbility = getEffectiveAbility(attackerSide, attackerSlot);
  const defenderAbility = getEffectiveAbility(defenderSide, defenderSlot);
  const effectiveWeather = getEffectiveWeather(state);
  const moveType = resolveMoveType(move, effectiveWeather);
  const category = getGen3MoveCategory({ type: moveType, category: move.category });

  if (category !== 'status') {
    const eff = getEffectiveMatchupMultiplier(
      moveType,
      defenderSpecies,
      defenderAbility,
      data,
    );
    if (eff === 0) return 0;

    if (move.effect.kind === 'fixed_damage') {
      const dmg = move.effect.levelBased
        ? attacker.level
        : move.effect.amount ?? 20;
      return dmg * 1.2;
    }

    if (move.effect.kind === 'ohko') {
      if (defender.level > attacker.level || defenderAbility === 'sturdy') {
        return 0;
      }
      return 45;
    }

    const power = resolveMovePower({
      move,
      attacker,
      attackerAbility,
      attackerVolatiles: attackerSide.volatiles[attackerSlot],
      effectiveWeather,
    });
    const stab = attackerSpecies.types.includes(moveType) ? 1.5 : 1;
    const acc = (move.accuracy ?? 100) / 100;
    const atkStat =
      category === 'physical' ? attacker.stats.atk : attacker.stats.spa;
    const defStat =
      category === 'physical' ? defender.stats.def : defender.stats.spd;
    const statRatio = atkStat / Math.max(1, defStat);

    let score = Math.max(10, power) * eff * stab * acc * (0.7 + 0.3 * statRatio);

    // Boss & Smart AI value priority moves when target is low HP
    if (move.priority > 0 && defender.currentHp <= defender.stats.hp * 0.25) {
      score *= aiLevel === 'boss' ? 1.8 : 1.4;
    }
    return score;
  }

  // Status / Utility moves
  const effect = move.effect;
  switch (effect.kind) {
    case 'status': {
      if (defender.status !== 'none' || defenderSide.safeguardTurns > 0) return 0;
      if (effect.status === 'paralysis' && moveType === 'electric') {
        if (defenderSpecies.types.includes('ground')) return 0;
      }
      if (
        (effect.status === 'poison' || effect.status === 'bad_poison') &&
        (defenderSpecies.types.includes('poison') ||
          defenderSpecies.types.includes('steel') ||
          defenderAbility === 'immunity')
      ) {
        return 0;
      }
      if (
        effect.status === 'burn' &&
        (defenderSpecies.types.includes('fire') || defenderAbility === 'water_veil')
      ) {
        return 0;
      }
      if (
        effect.status === 'sleep' &&
        (defenderAbility === 'insomnia' || defenderAbility === 'vital_spirit')
      ) {
        return 0;
      }
      if (effect.status === 'paralysis' && defenderAbility === 'limber') return 0;
      return aiLevel === 'boss' ? 55 : 42;
    }

    case 'volatile': {
      if (effect.volatile === 'protect') {
        const streak = Number(attackerSide.volatiles[attackerSlot]?.protectStreak ?? 0);
        return streak > 0 ? 5 : 22;
      }
      if (effect.volatile === 'leech_seed') {
        if (
          defenderSpecies.types.includes('grass') ||
          defenderSide.volatiles[defenderSlot]?.leech_seed
        ) {
          return 0;
        }
        return 45;
      }
      if (effect.volatile === 'confusion') {
        if (
          defenderSide.volatiles[defenderSlot]?.confusion ||
          defenderAbility === 'own_tempo'
        ) {
          return 0;
        }
        return 35;
      }
      return 25;
    }

    case 'stat_change': {
      const stages =
        effect.target === 'self'
          ? attackerSide.statStages[attackerSlot]
          : defenderSide.statStages[defenderSlot];
      let useful = false;
      for (const [key, delta] of Object.entries(effect.changes)) {
        const cur = stages[key as keyof typeof stages] ?? 0;
        if (delta && ((delta > 0 && cur < 6) || (delta < 0 && cur > -6))) {
          useful = true;
        }
      }
      if (!useful) return 0;
      if (effect.target === 'self') {
        return attacker.currentHp > attacker.stats.hp * 0.55 ? 50 : 12;
      }
      return 30;
    }

    case 'heal': {
      const ratio = attacker.currentHp / Math.max(1, attacker.stats.hp);
      if (ratio >= 0.75) return 0;
      if (ratio <= 0.35) return 95;
      return 45;
    }

    case 'screen': {
      if (effect.screen === 'reflect' && attackerSide.reflectTurns > 0) return 0;
      if (effect.screen === 'light_screen' && attackerSide.lightScreenTurns > 0) return 0;
      return 48;
    }

    case 'weather': {
      if (effectiveWeather === effect.weather) return 0;
      return 40;
    }

    case 'hazard': {
      if (defenderSide.spikesLayers >= 3) return 0;
      return 42;
    }

    default:
      return 15;
  }
}

/**
 * Selects an action for an opposing AI Pokémon (or auto-slotted partner),
 * respecting trainer `aiLevel` ('basic' | 'smart' | 'boss'), STAB, type matchups,
 * and healing items.
 */
export function chooseTrainerAction(
  state: BattleState,
  data: BattleDataProvider,
  rng: Rng = defaultRng,
  slotIndex: number = 0,
  sideKey: 'enemy' | 'player' = 'enemy',
): BattleAction {
  const actorSide = sideKey === 'enemy' ? state.enemy : state.player;
  const foeSide = sideKey === 'enemy' ? state.player : state.enemy;
  const partyIdx = actorSide.activeIndices[slotIndex];
  const actor = actorSide.party[partyIdx];

  if (!actor || actor.currentHp <= 0) {
    return { type: 'fight', moveIndex: 0, actorIndex: slotIndex };
  }

  // Forced charging move continuation
  const chargingMoveId = actorSide.volatiles[slotIndex]?.chargingMove;
  if (typeof chargingMoveId === 'string') {
    const idx = actor.moves.findIndex((m) => m.moveId === chargingMoveId);
    return {
      type: 'fight',
      moveIndex: idx >= 0 ? idx : 0,
      actorIndex: slotIndex,
    };
  }

  const aiLevel =
    sideKey === 'enemy' && state.config.trainer
      ? state.config.trainer.aiLevel ?? 'basic'
      : 'basic';

  // Smart & Boss trainers may use healing items when HP drops below threshold
  if (sideKey === 'enemy' && aiLevel !== 'basic' && state.config.trainer?.items?.length) {
    const usedCounts = new Map<string, number>();
    for (const usedId of actorSide.itemsUsed ?? []) {
      usedCounts.set(usedId, (usedCounts.get(usedId) ?? 0) + 1);
    }
    const availableCounts = new Map<string, number>();
    for (const itemId of state.config.trainer.items) {
      availableCounts.set(itemId, (availableCounts.get(itemId) ?? 0) + 1);
    }
    const availableHealItem = state.config.trainer.items.find((itemId) => {
      const avail = availableCounts.get(itemId) ?? 0;
      const used = usedCounts.get(itemId) ?? 0;
      if (used >= avail) return false;
      const item = data.getItem(itemId);
      return (
        item?.effect.kind === 'heal_hp' || item?.effect.kind === 'heal_hp_status'
      );
    });

    const hpThreshold = aiLevel === 'boss' ? 0.35 : 0.25;
    if (
      availableHealItem &&
      actor.currentHp > 0 &&
      actor.currentHp <= actor.stats.hp * hpThreshold
    ) {
      return {
        type: 'item',
        itemId: availableHealItem,
        targetPartyIndex: partyIdx,
      };
    }
  }

  const usableMoves = actor.moves
    .map((slot, idx) => ({ slot, idx }))
    .filter(({ slot }) => slot.pp > 0);

  if (usableMoves.length === 0) {
    return { type: 'fight', moveIndex: 0, actorIndex: slotIndex };
  }

  const aliveFoeSlots = foeSide.activeIndices
    .map((pIdx, sIdx) => ({ pIdx, sIdx, mon: foeSide.party[pIdx] }))
    .filter((entry) => entry.mon && entry.mon.currentHp > 0);

  if (aliveFoeSlots.length === 0) {
    return {
      type: 'fight',
      moveIndex: usableMoves[0].idx,
      actorIndex: slotIndex,
    };
  }

  const targetEntry = aliveFoeSlots[0];
  if (aiLevel === 'basic') {
    const chosen = rng.pick(usableMoves);
    return {
      type: 'fight',
      moveIndex: chosen.idx,
      targetIndex: targetEntry.sIdx,
      actorIndex: slotIndex,
    };
  }

  // Score every (move, target) combination for smart/boss AI
  let bestScore = -1;
  let bestChoices: Array<{ moveIndex: number; targetIndex: number; score: number }> = [];

  for (const { slot, idx } of usableMoves) {
    const move = data.getMove(slot.moveId);
    for (const foe of aliveFoeSlots) {
      const score = scoreAiMove({
        move,
        attacker: actor,
        defender: foe.mon,
        attackerSlot: slotIndex,
        defenderSlot: foe.sIdx,
        attackerSide: actorSide,
        defenderSide: foeSide,
        state,
        data,
        aiLevel,
      });
      if (score > bestScore) {
        bestScore = score;
      }
      bestChoices.push({ moveIndex: idx, targetIndex: foe.sIdx, score });
    }
  }

  if (bestScore <= 0) {
    const chosen = rng.pick(usableMoves);
    return {
      type: 'fight',
      moveIndex: chosen.idx,
      targetIndex: targetEntry.sIdx,
      actorIndex: slotIndex,
    };
  }

  const threshold = aiLevel === 'boss' ? bestScore * 0.92 : bestScore * 0.78;
  const topChoices = bestChoices.filter((c) => c.score >= threshold);
  const picked = rng.pick(topChoices);

  return {
    type: 'fight',
    moveIndex: picked.moveIndex,
    targetIndex: picked.targetIndex,
    actorIndex: slotIndex,
  };
}

/**
 * Picks the next bench Pokémon index for an AI trainer after a faint.
 * Smart & Boss trainers pick the strongest matchup vs the active player Pokémon.
 */
export function chooseTrainerSwitchIndex(
  state: BattleState,
  data: BattleDataProvider,
  _rng: Rng = defaultRng,
): number | null {
  const candidates = state.enemy.party
    .map((mon, idx) => ({ mon, idx }))
    .filter(
      ({ mon, idx }) =>
        mon.currentHp > 0 && !state.enemy.activeIndices.includes(idx),
    );

  if (candidates.length === 0) return null;

  const aiLevel = state.config.trainer?.aiLevel ?? 'basic';
  if (aiLevel === 'basic') {
    return candidates[0].idx;
  }

  const playerSlot = 0;
  const playerPartyIdx = state.player.activeIndices[playerSlot];
  const playerMon = state.player.party[playerPartyIdx];
  if (!playerMon || playerMon.currentHp <= 0) {
    return candidates[0].idx;
  }

  const playerSpecies = data.getSpecies(playerMon.speciesId);
  const playerAbility = getEffectiveAbility(state.player, playerSlot);

  let bestIdx = candidates[0].idx;
  let bestMatchup = -Infinity;

  for (const { mon, idx } of candidates) {
    const species = data.getSpecies(mon.speciesId);
    // Offensive score: best effectiveness of candidate's moves vs player
    let offScore = 1;
    for (const slot of mon.moves) {
      if (slot.pp <= 0) continue;
      const move = data.getMove(slot.moveId);
      if (move.category === 'status') continue;
      const eff = getEffectiveMatchupMultiplier(
        move.type,
        playerSpecies,
        playerAbility,
        data,
      );
      const stab = species.types.includes(move.type) ? 1.5 : 1;
      offScore = Math.max(offScore, eff * stab);
    }

    // Defensive penalty: worst effectiveness of player's types vs candidate
    let defPenalty = 1;
    for (const pType of playerSpecies.types) {
      const eff = getEffectiveMatchupMultiplier(pType, species, mon.ability, data);
      defPenalty = Math.max(defPenalty, eff);
    }

    const score = offScore * 2 - defPenalty;
    if (score > bestMatchup) {
      bestMatchup = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
