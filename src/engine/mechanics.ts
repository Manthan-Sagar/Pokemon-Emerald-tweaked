import {
  recomputePokemonStats,
} from '../core/gameState';
import type { Rng } from '../core/rng';
import type {
  AbilityId,
  BattleSideState,
  BattleState,
  MoveCategory,
  MoveData,
  PokemonInstance,
  PokemonType,
  SpeciesData,
  StatBlock,
  StatKey,
  StatStages,
  WeatherType,
} from '../types';
import type {
  BattleDataProvider,
  CatchCalculationResult,
  DamageCalculationInput,
  DamageCalculationResult,
} from './types';

/** Gen 3 Physical move types (determined strictly by move type). */
export const PHYSICAL_TYPES: ReadonlySet<PokemonType> = new Set<PokemonType>([
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
]);

/** Gen 3 Special move types (determined strictly by move type). */
export const SPECIAL_TYPES: ReadonlySet<PokemonType> = new Set<PokemonType>([
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
]);

/**
 * Resolves a move's authentic Gen 3 damage category.
 * Status moves remain 'status'; all damaging moves split strictly by type.
 */
export function getGen3MoveCategory(
  move: Pick<MoveData, 'type' | 'category'>,
): MoveCategory {
  if (move.category === 'status') {
    return 'status';
  }
  return PHYSICAL_TYPES.has(move.type) ? 'physical' : 'special';
}

/** Creates neutral (-0-) stat stages for a newly sent-out battler. */
export function createDefaultStatStages(): StatStages {
  return {
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
    acc: 0,
    eva: 0,
  };
}

/** Clamps a battle stat stage to [-6, +6]. */
export function clampStage(stage: number): number {
  return Math.max(-6, Math.min(6, Math.trunc(stage)));
}

/** Gen 3 multiplier for Atk, Def, SpA, SpD, and Spe stages (-6..+6). */
export function getStatStageMultiplier(stage: number): number {
  const s = clampStage(stage);
  return s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
}

/** Gen 3 multiplier for Accuracy and Evasion stages (-6..+6). */
export function getAccuracyStageMultiplier(stage: number): number {
  const s = clampStage(stage);
  return s >= 0 ? (3 + s) / 3 : 3 / (3 - s);
}

/** Resolves effective ability for an active slot (accounting for Trace). */
export function getEffectiveAbility(
  side: BattleSideState,
  slot: number,
): AbilityId {
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  const traced = side.volatiles[slot]?.tracedAbility;
  if (typeof traced === 'string') {
    return traced as AbilityId;
  }
  return mon.ability;
}

/**
 * Returns active battle weather, or 'none' when suppressed by Air Lock / Cloud Nine.
 */
export function getEffectiveWeather(state: BattleState): WeatherType {
  if (state.weather === 'none') {
    return 'none';
  }
  const hasSuppressor = (side: BattleSideState): boolean =>
    side.activeIndices.some((partyIdx, slot) => {
      const mon = side.party[partyIdx];
      if (!mon || mon.currentHp <= 0) return false;
      const ability = getEffectiveAbility(side, slot);
      return ability === 'air_lock' || ability === 'cloud_nine';
    });

  if (hasSuppressor(state.player) || hasSuppressor(state.enemy)) {
    return 'none';
  }
  return state.weather;
}

/**
 * Computes effective battle Speed including stat stages, Paralysis (0.25x in Gen 3),
 * and weather speed abilities (Swift Swim / Chlorophyll).
 */
export function getEffectiveSpeed(
  pokemon: PokemonInstance,
  stages: StatStages,
  ability: AbilityId,
  effectiveWeather: WeatherType,
): number {
  let speed = Math.floor(pokemon.stats.spe * getStatStageMultiplier(stages.spe));
  if (pokemon.status === 'paralysis') {
    speed = Math.floor(speed * 0.25);
  }
  if (ability === 'swift_swim' && effectiveWeather === 'rain') {
    speed *= 2;
  }
  if (ability === 'chlorophyll' && effectiveWeather === 'sun') {
    speed *= 2;
  }
  return Math.max(1, speed);
}

/** Computes Gen 3 critical hit stage (0..4+). */
export function getCriticalHitStage(
  move: MoveData,
  attackerVolatiles?: Record<string, number | boolean | string>,
  attackerHeldItemId?: string | null,
): number {
  let stage = move.critStage ?? 0;
  if (
    stage === 0 &&
    (move.effect.kind === 'high_crit' || move.flags?.includes('high_crit'))
  ) {
    stage += 1;
  }
  if (attackerVolatiles?.focus_energy) {
    stage += 2;
  }
  if (attackerHeldItemId === 'scope_lens') {
    stage += 1;
  }
  return Math.max(0, stage);
}

/** Gen 3 critical hit probability by stage. */
export function getCriticalHitRate(stage: number): number {
  if (stage <= 0) return 1 / 16;
  if (stage === 1) return 1 / 8;
  if (stage === 2) return 1 / 4;
  if (stage === 3) return 1 / 3;
  return 1 / 2;
}

/** Resolves effective move type (e.g. Weather Ball changes type in weather). */
export function resolveMoveType(
  move: MoveData,
  effectiveWeather: WeatherType,
): PokemonType {
  if (move.effect.kind === 'custom' && move.effect.id === 'weather_ball') {
    if (effectiveWeather === 'sun') return 'fire';
    if (effectiveWeather === 'rain') return 'water';
    if (effectiveWeather === 'sandstorm') return 'rock';
    if (effectiveWeather === 'hail') return 'ice';
  }
  return move.type;
}

/** Resolves effective move base power considering pinch abilities, Flash Fire, Facade, etc. */
export function resolveMovePower(params: {
  move: MoveData;
  attacker: PokemonInstance;
  attackerAbility: AbilityId;
  attackerVolatiles?: Record<string, number | boolean | string>;
  effectiveWeather: WeatherType;
  attackerHeldItem?: { effect: { kind: string; boostType?: string; value?: number } };
  powerOverride?: number;
}): number {
  const {
    move,
    attacker,
    attackerAbility,
    attackerVolatiles,
    effectiveWeather,
    attackerHeldItem,
    powerOverride,
  } = params;
  let power = powerOverride ?? move.power;
  if (power <= 0 && move.effect.kind !== 'custom') {
    return power;
  }

  if (move.effect.kind === 'custom') {
    switch (move.effect.id) {
      case 'facade':
        if (
          attacker.status === 'burn' ||
          attacker.status === 'paralysis' ||
          attacker.status === 'poison' ||
          attacker.status === 'bad_poison'
        ) {
          power *= 2;
        }
        break;
      case 'eruption':
      case 'water_spout':
        power = Math.max(
          1,
          Math.floor((150 * attacker.currentHp) / Math.max(1, attacker.stats.hp)),
        );
        break;
      case 'return':
        power = Math.max(1, Math.floor(attacker.friendship / 2.5));
        break;
      case 'frustration':
        power = Math.max(1, Math.floor((255 - attacker.friendship) / 2.5));
        break;
      case 'weather_ball':
        power = effectiveWeather === 'none' ? 50 : 100;
        break;
      default:
        break;
    }
  }

  const moveType = resolveMoveType(move, effectiveWeather);

  // Gen 3 starter / Swarm pinch abilities (HP <= 1/3 max HP -> 1.5x power)
  const pinchMap: Partial<Record<AbilityId, PokemonType>> = {
    overgrow: 'grass',
    blaze: 'fire',
    torrent: 'water',
    swarm: 'bug',
  };
  if (
    pinchMap[attackerAbility] === moveType &&
    attacker.currentHp <= Math.floor(attacker.stats.hp / 3)
  ) {
    power = Math.floor(power * 1.5);
  }

  // Flash Fire active volatile boost
  if (attackerVolatiles?.flash_fire && moveType === 'fire') {
    power = Math.floor(power * 1.5);
  }

  // Held type-boosting items (1.1x in Gen 3)
  if (
    attackerHeldItem?.effect.kind === 'held_boost' &&
    attackerHeldItem.effect.boostType === moveType
  ) {
    const val = attackerHeldItem.effect.value ?? 0.1;
    const mult = val < 1 ? 1 + val : val;
    power = Math.floor(power * mult);
  }

  return Math.max(1, power);
}

/**
 * Pure Gen 3 damage formula:
 * floor(((floor(2*Level/5)+2) * Power * A/D)/50 + 2)
 *   * Weather * Crit(2.0x) * random(0.85..1.00) * STAB(1.5x)
 *   * TypeEffectiveness * Burn(0.5x physical unless Guts) * Screens(0.5x)
 */
export function calculateDamage(
  input: DamageCalculationInput,
): DamageCalculationResult {
  const {
    attacker,
    defender,
    attackerSpecies,
    attackerStages,
    defenderStages,
    attackerVolatiles,
    defenderVolatiles,
    move,
    effectiveness,
    weather,
    isCritical,
    randomRoll,
    defenderHasReflect,
    defenderHasLightScreen,
    isSpread,
    powerOverride,
    attackerHeldItem,
  } = input;

  const moveType = resolveMoveType(move, weather);
  const category = getGen3MoveCategory({ type: moveType, category: move.category });
  if (category === 'status') {
    return { damage: 0, category: 'physical', effectiveness, isCritical: false };
  }

  const attackerAbility =
    (attackerVolatiles?.tracedAbility as AbilityId | undefined) ?? attacker.ability;
  const defenderAbility =
    (defenderVolatiles?.tracedAbility as AbilityId | undefined) ?? defender.ability;

  // Type & ability immunities
  if (effectiveness === 0) {
    return { damage: 0, category, effectiveness: 0, isCritical };
  }
  if (defenderAbility === 'levitate' && moveType === 'ground') {
    return {
      damage: 0,
      category,
      effectiveness: 0,
      isCritical,
      blockedByAbility: 'levitate',
    };
  }
  if (defenderAbility === 'wonder_guard' && effectiveness < 2) {
    return {
      damage: 0,
      category,
      effectiveness: 0,
      isCritical,
      blockedByAbility: 'wonder_guard',
    };
  }
  if (defenderAbility === 'volt_absorb' && moveType === 'electric') {
    return {
      damage: 0,
      category,
      effectiveness: 0,
      isCritical,
      blockedByAbility: 'volt_absorb',
    };
  }
  if (defenderAbility === 'water_absorb' && moveType === 'water') {
    return {
      damage: 0,
      category,
      effectiveness: 0,
      isCritical,
      blockedByAbility: 'water_absorb',
    };
  }
  if (defenderAbility === 'flash_fire' && moveType === 'fire') {
    return {
      damage: 0,
      category,
      effectiveness: 0,
      isCritical,
      blockedByAbility: 'flash_fire',
    };
  }

  const power = resolveMovePower({
    move,
    attacker,
    attackerAbility,
    attackerVolatiles,
    effectiveWeather: weather,
    attackerHeldItem: attackerHeldItem as
      | { effect: { kind: string; boostType?: string; value?: number } }
      | undefined,
    powerOverride,
  });

  // Offensive & defensive stats with Gen 3 critical hit stage ignores
  const rawAtkStage = category === 'physical' ? attackerStages.atk : attackerStages.spa;
  const rawDefStage = category === 'physical' ? defenderStages.def : defenderStages.spd;
  const atkStage = isCritical && rawAtkStage < 0 ? 0 : rawAtkStage;
  const defStage = isCritical && rawDefStage > 0 ? 0 : rawDefStage;

  let atkStat =
    category === 'physical' ? attacker.stats.atk : attacker.stats.spa;
  let defStat =
    category === 'physical' ? defender.stats.def : defender.stats.spd;

  if (category === 'physical') {
    if (attackerAbility === 'huge_power' || attackerAbility === 'pure_power') {
      atkStat *= 2;
    }
    if (attackerAbility === 'hustle') {
      atkStat = Math.floor(atkStat * 1.5);
    }
    if (attackerAbility === 'guts' && attacker.status !== 'none') {
      atkStat = Math.floor(atkStat * 1.5);
    }
  }

  if (
    category === 'physical' &&
    defenderAbility === 'marvel_scale' &&
    defender.status !== 'none'
  ) {
    defStat = Math.floor(defStat * 1.5);
  }

  // Thick Fat halves Fire and Ice attacking power/stat in Gen 3
  if (
    defenderAbility === 'thick_fat' &&
    (moveType === 'fire' || moveType === 'ice')
  ) {
    atkStat = Math.max(1, Math.floor(atkStat * 0.5));
  }

  const A = Math.max(1, Math.floor(atkStat * getStatStageMultiplier(atkStage)));
  const D = Math.max(1, Math.floor(defStat * getStatStageMultiplier(defStage)));

  const levelFactor = Math.floor((2 * attacker.level) / 5) + 2;
  let damage = Math.floor(Math.floor((levelFactor * power * A) / D) / 50) + 2;

  // Weather modifier
  let weatherMult = 1;
  if (weather === 'sun') {
    if (moveType === 'fire') weatherMult = 1.5;
    if (moveType === 'water') weatherMult = 0.5;
  } else if (weather === 'rain') {
    if (moveType === 'water') weatherMult = 1.5;
    if (moveType === 'fire') weatherMult = 0.5;
  }
  damage = Math.floor(damage * weatherMult);

  // Critical hit (2.0x in Gen 3)
  if (isCritical) {
    damage *= 2;
  }

  // Spread penalty in double battles (0.5x in Gen 3 when hitting multiple targets)
  if (isSpread) {
    damage = Math.floor(damage * 0.5);
  }

  // Random factor (0.85..1.00)
  damage = Math.floor(damage * randomRoll);

  // STAB (1.5x)
  if (attackerSpecies.types.includes(moveType)) {
    damage = Math.floor(damage * 1.5);
  }

  // Type effectiveness
  damage = Math.floor(damage * effectiveness);

  // Burn penalty (0.5x on physical moves unless attacker has Guts)
  if (
    category === 'physical' &&
    attacker.status === 'burn' &&
    attackerAbility !== 'guts'
  ) {
    damage = Math.floor(damage * 0.5);
  }

  // Screens (0.5x when non-crit)
  if (!isCritical) {
    if (category === 'physical' && defenderHasReflect) {
      damage = Math.floor(damage * 0.5);
    } else if (category === 'special' && defenderHasLightScreen) {
      damage = Math.floor(damage * 0.5);
    }
  }

  return {
    damage: Math.max(1, damage),
    category,
    effectiveness,
    isCritical,
  };
}

/**
 * Gen 3 Catch Rate formula:
 * a = floor(((3*MaxHP - 2*CurHP) * CatchRate * BallMult) / (3*MaxHP)) * StatusBonus
 * b = floor(1048560 / floor(sqrt(floor(16711680 / a))))
 * 4 shake checks (0..65535 < b).
 */
export function calculateCatchResult(params: {
  target: PokemonInstance;
  targetSpecies: SpeciesData;
  ballMultiplier: number;
  ballType?: string;
  rng: Rng;
}): CatchCalculationResult {
  const { target, targetSpecies, ballMultiplier, ballType, rng } = params;
  if (ballType === 'master' || ballMultiplier >= 255) {
    return { caught: true, shakes: 3, catchValue: 255 };
  }

  const maxHp = Math.max(1, target.stats.hp);
  const curHp = Math.max(1, target.currentHp);

  let statusBonus = 1;
  if (target.status === 'sleep' || target.status === 'freeze') {
    statusBonus = 2.0;
  } else if (
    target.status === 'burn' ||
    target.status === 'poison' ||
    target.status === 'bad_poison' ||
    target.status === 'paralysis'
  ) {
    statusBonus = 1.5;
  }

  const base = Math.floor(
    ((3 * maxHp - 2 * curHp) * targetSpecies.catchRate * ballMultiplier) /
      (3 * maxHp),
  );
  const a = Math.max(1, Math.min(255, Math.floor(base * statusBonus)));

  if (a >= 255) {
    return { caught: true, shakes: 3, catchValue: 255 };
  }

  const b = Math.floor(
    1048560 / Math.floor(Math.sqrt(Math.floor(16711680 / a))),
  );

  for (let check = 0; check < 4; check++) {
    if (rng.int(0, 65535) >= b) {
      return {
        caught: false,
        shakes: check as 0 | 1 | 2 | 3,
        catchValue: a,
      };
    }
  }

  return { caught: true, shakes: 3, catchValue: a };
}

/** Gen 3 EXP formula: floor((a * b * L) / (7 * s)) * expMultiplier. */
export function computeExpGain(params: {
  defeatedSpecies: SpeciesData;
  defeatedLevel: number;
  isTrainerBattle: boolean;
  participantCount: number;
  expMultiplier?: number;
  hasLuckyEgg?: boolean;
}): number {
  const {
    defeatedSpecies,
    defeatedLevel,
    isTrainerBattle,
    participantCount,
    expMultiplier = 1,
    hasLuckyEgg = false,
  } = params;
  const a = isTrainerBattle ? 1.5 : 1;
  const s = Math.max(1, participantCount);
  const raw = Math.floor((a * defeatedSpecies.baseExp * defeatedLevel) / (7 * s));
  const lucky = hasLuckyEgg ? 1.5 : 1;
  return Math.max(1, Math.floor(raw * expMultiplier * lucky));
}

const STAT_KEYS: readonly StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

/** Applies EV yields to a Pokémon respecting Gen 3's 255/stat and 510 total caps. */
export function applyEvYield(
  pokemon: PokemonInstance,
  evYield: Partial<StatBlock>,
): void {
  const multiplier = pokemon.heldItemId === 'macho_brace' ? 2 : 1;
  let totalEvs = STAT_KEYS.reduce((sum, key) => sum + pokemon.evs[key], 0);

  for (const key of STAT_KEYS) {
    const gain = (evYield[key] ?? 0) * multiplier;
    if (gain <= 0) continue;
    const roomTotal = Math.max(0, 510 - totalEvs);
    const roomStat = Math.max(0, 255 - pokemon.evs[key]);
    const actual = Math.min(gain, roomTotal, roomStat);
    if (actual > 0) {
      pokemon.evs[key] += actual;
      totalEvs += actual;
    }
  }
}

/** Recomputes a Pokémon's stats and returns per-stat deltas. */
export function recomputeStatsWithDeltas(
  pokemon: PokemonInstance,
  species: SpeciesData,
): StatBlock {
  const before = { ...pokemon.stats };
  recomputePokemonStats(pokemon, species);
  return {
    hp: pokemon.stats.hp - before.hp,
    atk: pokemon.stats.atk - before.atk,
    def: pokemon.stats.def - before.def,
    spa: pokemon.stats.spa - before.spa,
    spd: pokemon.stats.spd - before.spd,
    spe: pokemon.stats.spe - before.spe,
  };
}

/** Checks if a battler has a specific move type effectiveness against a target, factoring abilities. */
export function getEffectiveMatchupMultiplier(
  moveType: PokemonType,
  defenderSpecies: SpeciesData,
  defenderAbility: AbilityId,
  data: BattleDataProvider,
): number {
  const eff = data.getTypeEffectiveness(moveType, defenderSpecies.types);
  if (eff === 0) return 0;
  if (defenderAbility === 'levitate' && moveType === 'ground') return 0;
  if (defenderAbility === 'wonder_guard' && eff < 2) return 0;
  if (defenderAbility === 'volt_absorb' && moveType === 'electric') return 0;
  if (defenderAbility === 'water_absorb' && moveType === 'water') return 0;
  if (defenderAbility === 'flash_fire' && moveType === 'fire') return 0;
  return eff;
}
