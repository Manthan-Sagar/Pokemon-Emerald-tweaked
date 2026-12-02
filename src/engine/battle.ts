import { expForLevel } from '../core/gameState';
import { defaultRng, type Rng } from '../core/rng';
import type {
  AbilityId,
  BattleAction,
  BattleConfig,
  BattleEvent,
  BattleSideState,
  BattleState,
  BattleStatKey,
  ItemData,
  MoveData,
  PokemonInstance,
  StatStages,
  StatusCondition,
  TypeEffectiveness,
} from '../types';
import { chooseTrainerAction, chooseTrainerSwitchIndex } from './ai';
import {
  applyEvYield,
  calculateCatchResult,
  calculateDamage,
  clampStage,
  computeExpGain,
  createDefaultStatStages,
  getAccuracyStageMultiplier,
  getCriticalHitRate,
  getCriticalHitStage,
  getEffectiveAbility,
  getEffectiveSpeed,
  getEffectiveWeather,
  getGen3MoveCategory,
  recomputeStatsWithDeltas,
  resolveMoveType,
} from './mechanics';
import { checkReadyEvolution, clonePokemonInstance } from './progression';
import type { BattleDataProvider, BattleSideKey, BattleStepResult } from './types';

function cloneSideState(side: BattleSideState): BattleSideState {
  return {
    activeIndices: [...side.activeIndices],
    party: side.party.map(clonePokemonInstance),
    statStages: side.statStages.map((stages) => ({ ...stages })),
    volatiles: side.volatiles.map((v) => ({ ...v })),
    reflectTurns: side.reflectTurns,
    lightScreenTurns: side.lightScreenTurns,
    safeguardTurns: side.safeguardTurns,
    mistTurns: side.mistTurns,
    spikesLayers: side.spikesLayers,
    itemsUsed: side.itemsUsed ? [...side.itemsUsed] : undefined,
  };
}

/** Deeply clones a BattleState so all engine operations remain pure. */
export function cloneBattleState(state: BattleState): BattleState {
  return {
    config: {
      ...state.config,
      enemyParty: state.config.enemyParty.map(clonePokemonInstance),
      trainer: state.config.trainer
        ? {
            ...state.config.trainer,
            introDialogue: state.config.trainer.introDialogue
              ? [...state.config.trainer.introDialogue]
              : undefined,
            defeatDialogue: [...state.config.trainer.defeatDialogue],
            items: state.config.trainer.items
              ? [...state.config.trainer.items]
              : undefined,
          }
        : undefined,
    },
    turn: state.turn,
    phase: state.phase,
    player: cloneSideState(state.player),
    enemy: cloneSideState(state.enemy),
    weather: state.weather,
    weatherTurns: state.weatherTurns,
    escapeAttempts: state.escapeAttempts,
    outcome: state.outcome,
    caughtPokemon: state.caughtPokemon
      ? clonePokemonInstance(state.caughtPokemon)
      : undefined,
    participants: [...state.participants],
    log: [...state.log],
  };
}

function getSide(state: BattleState, key: BattleSideKey): BattleSideState {
  return key === 'player' ? state.player : state.enemy;
}

function otherSideKey(key: BattleSideKey): BattleSideKey {
  return key === 'player' ? 'enemy' : 'player';
}

function getMonName(
  mon: PokemonInstance,
  sideKey: BattleSideKey,
  data: BattleDataProvider,
): string {
  const base = mon.nickname || data.getSpecies(mon.speciesId).name;
  return sideKey === 'enemy' ? `Foe ${base}` : base;
}

function pushMessage(
  state: BattleState,
  events: BattleEvent[],
  text: string,
): void {
  state.log.push(text);
  events.push({ type: 'message', text });
}

function getFirstAliveIndices(
  party: readonly PokemonInstance[],
  count: number,
): number[] {
  const result: number[] = [];
  for (let i = 0; i < party.length && result.length < count; i++) {
    if (party[i].currentHp > 0 && !party[i].isEgg) {
      result.push(i);
    }
  }
  if (result.length === 0 && party.length > 0) {
    result.push(0);
  }
  return result;
}

function isSideAlive(side: BattleSideState): boolean {
  return side.party.some((mon) => mon.currentHp > 0 && !mon.isEgg);
}

function getAliveActiveSlots(side: BattleSideState): number[] {
  const slots: number[] = [];
  for (let s = 0; s < side.activeIndices.length; s++) {
    const mon = side.party[side.activeIndices[s]];
    if (mon && mon.currentHp > 0) {
      slots.push(s);
    }
  }
  return slots;
}

const STAT_LABELS: Record<BattleStatKey, string> = {
  atk: 'Attack',
  def: 'Defense',
  spa: 'Sp. Atk',
  spd: 'Sp. Def',
  spe: 'Speed',
  acc: 'accuracy',
  eva: 'evasiveness',
};

function applyStatChanges(params: {
  state: BattleState;
  events: BattleEvent[];
  targetSideKey: BattleSideKey;
  targetSlot: number;
  changes: Partial<StatStages>;
  fromOpponent: boolean;
  data: BattleDataProvider;
}): void {
  const {
    state,
    events,
    targetSideKey,
    targetSlot,
    changes,
    fromOpponent,
    data,
  } = params;
  const side = getSide(state, targetSideKey);
  const partyIdx = side.activeIndices[targetSlot];
  const target = side.party[partyIdx];
  if (!target || target.currentHp <= 0) return;

  const targetName = getMonName(target, targetSideKey, data);
  const ability = getEffectiveAbility(side, targetSlot);
  const stages = side.statStages[targetSlot];

  for (const [rawKey, rawDelta] of Object.entries(changes)) {
    if (rawDelta === undefined || rawDelta === 0) continue;
    const stat = rawKey as BattleStatKey;

    if (fromOpponent && rawDelta < 0) {
      if (side.mistTurns > 0) {
        pushMessage(state, events, `${targetName} is protected by Mist!`);
        continue;
      }
      if (ability === 'clear_body' || ability === 'white_smoke') {
        events.push({
          type: 'ability_trigger',
          side: targetSideKey,
          partyIndex: partyIdx,
          ability,
        });
        pushMessage(
          state,
          events,
          `${targetName}'s stats cannot be lowered!`,
        );
        continue;
      }
      if (ability === 'hyper_cutter' && stat === 'atk') {
        events.push({
          type: 'ability_trigger',
          side: targetSideKey,
          partyIndex: partyIdx,
          ability,
        });
        pushMessage(
          state,
          events,
          `${targetName}'s Hyper Cutter prevents Attack loss!`,
        );
        continue;
      }
      if (ability === 'keen_eye' && stat === 'acc') {
        events.push({
          type: 'ability_trigger',
          side: targetSideKey,
          partyIndex: partyIdx,
          ability,
        });
        pushMessage(
          state,
          events,
          `${targetName}'s Keen Eye prevents accuracy loss!`,
        );
        continue;
      }
    }

    const before = stages[stat];
    const after = clampStage(before + rawDelta);
    const actual = after - before;

    if (actual === 0) {
      events.push({
        type: 'stat_change',
        side: targetSideKey,
        partyIndex: partyIdx,
        stat,
        stages: 0,
        clamped: true,
      });
      pushMessage(
        state,
        events,
        `${targetName}'s ${STAT_LABELS[stat]} won't go any ${rawDelta > 0 ? 'higher' : 'lower'}!`,
      );
      continue;
    }

    stages[stat] = after;
    events.push({
      type: 'stat_change',
      side: targetSideKey,
      partyIndex: partyIdx,
      stat,
      stages: actual,
    });
    events.push({ type: 'sfx', sfx: actual > 0 ? 'stat_up' : 'stat_down' });
    const adverb =
      Math.abs(actual) >= 2 ? (actual > 0 ? 'sharply rose' : 'harshly fell') : actual > 0 ? 'rose' : 'fell';
    pushMessage(state, events, `${targetName}'s ${STAT_LABELS[stat]} ${adverb}!`);
  }
}

function tryInflictStatus(params: {
  state: BattleState;
  events: BattleEvent[];
  targetSideKey: BattleSideKey;
  targetSlot: number;
  status: Exclude<StatusCondition, 'none'>;
  data: BattleDataProvider;
  rng: Rng;
  fromMoveType?: string;
  sourceSideKey?: BattleSideKey;
  sourceSlot?: number;
  silentOnFail?: boolean;
}): boolean {
  const {
    state,
    events,
    targetSideKey,
    targetSlot,
    status,
    data,
    rng,
    fromMoveType,
    sourceSideKey,
    sourceSlot,
    silentOnFail = false,
  } = params;
  const side = getSide(state, targetSideKey);
  const partyIdx = side.activeIndices[targetSlot];
  const target = side.party[partyIdx];
  if (!target || target.currentHp <= 0) return false;

  const targetName = getMonName(target, targetSideKey, data);
  const species = data.getSpecies(target.speciesId);
  const ability = getEffectiveAbility(side, targetSlot);

  if (target.status !== 'none') {
    if (!silentOnFail) {
      pushMessage(state, events, `${targetName} is already affected by a status condition!`);
    }
    return false;
  }

  if (side.safeguardTurns > 0) {
    if (!silentOnFail) {
      pushMessage(state, events, `${targetName} is protected by Safeguard!`);
    }
    return false;
  }

  // Type & ability immunities
  if (
    status === 'burn' &&
    (species.types.includes('fire') || ability === 'water_veil')
  ) {
    if (!silentOnFail) pushMessage(state, events, `It doesn't affect ${targetName}...`);
    return false;
  }
  if (
    status === 'freeze' &&
    (species.types.includes('ice') || ability === 'magma_armor')
  ) {
    if (!silentOnFail) pushMessage(state, events, `It doesn't affect ${targetName}...`);
    return false;
  }
  if (
    (status === 'poison' || status === 'bad_poison') &&
    (species.types.includes('poison') ||
      species.types.includes('steel') ||
      ability === 'immunity')
  ) {
    if (!silentOnFail) pushMessage(state, events, `It doesn't affect ${targetName}...`);
    return false;
  }
  if (status === 'paralysis') {
    if (ability === 'limber') {
      if (!silentOnFail) {
        events.push({
          type: 'ability_trigger',
          side: targetSideKey,
          partyIndex: partyIdx,
          ability: 'limber',
        });
        pushMessage(state, events, `${targetName}'s Limber prevents paralysis!`);
      }
      return false;
    }
    if (fromMoveType === 'electric' && species.types.includes('ground')) {
      if (!silentOnFail) pushMessage(state, events, `It doesn't affect ${targetName}...`);
      return false;
    }
  }
  if (
    status === 'sleep' &&
    (ability === 'insomnia' || ability === 'vital_spirit')
  ) {
    if (!silentOnFail) {
      events.push({
        type: 'ability_trigger',
        side: targetSideKey,
        partyIndex: partyIdx,
        ability,
      });
      pushMessage(state, events, `${targetName} stayed awake!`);
    }
    return false;
  }

  target.status = status;
  if (status === 'sleep') {
    target.sleepTurns = rng.int(1, 4);
  } else if (status === 'bad_poison') {
    target.toxicCounter = 0;
  }

  events.push({
    type: 'status_applied',
    side: targetSideKey,
    partyIndex: partyIdx,
    status,
  });

  const statusText: Record<Exclude<StatusCondition, 'none'>, string> = {
    burn: `${targetName} was burned!`,
    freeze: `${targetName} was frozen solid!`,
    paralysis: `${targetName} is paralyzed! It may be unable to move!`,
    poison: `${targetName} was poisoned!`,
    bad_poison: `${targetName} was badly poisoned!`,
    sleep: `${targetName} fell asleep!`,
  };
  pushMessage(state, events, statusText[status]);

  // Synchronize reflects burn/paralysis/poison back to the source
  if (
    ability === 'synchronize' &&
    sourceSideKey &&
    sourceSlot !== undefined &&
    (status === 'burn' ||
      status === 'paralysis' ||
      status === 'poison' ||
      status === 'bad_poison')
  ) {
    const syncStatus = status === 'bad_poison' ? 'poison' : status;
    events.push({
      type: 'ability_trigger',
      side: targetSideKey,
      partyIndex: partyIdx,
      ability: 'synchronize',
    });
    tryInflictStatus({
      state,
      events,
      targetSideKey: sourceSideKey,
      targetSlot: sourceSlot,
      status: syncStatus,
      data,
      rng,
      silentOnFail: true,
    });
  }

  return true;
}

function tryCureStatus(
  state: BattleState,
  events: BattleEvent[],
  sideKey: BattleSideKey,
  slot: number,
  data: BattleDataProvider,
  reasonText?: string,
): void {
  const side = getSide(state, sideKey);
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  if (!mon || mon.status === 'none') return;
  const old = mon.status;
  mon.status = 'none';
  delete mon.sleepTurns;
  delete mon.toxicCounter;
  events.push({
    type: 'status_cured',
    side: sideKey,
    partyIndex: partyIdx,
    status: old,
  });
  if (reasonText) {
    pushMessage(state, events, reasonText);
  } else {
    pushMessage(
      state,
      events,
      `${getMonName(mon, sideKey, data)} was cured of its status problem!`,
    );
  }
}

function isBattleEnded(state: BattleState): boolean {
  return state.phase === 'ended';
}

function applyDirectDamage(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  amount: number;
  effectiveness?: TypeEffectiveness;
  isCritical?: boolean;
  respectEndure?: boolean;
  data: BattleDataProvider;
}): number {
  const {
    state,
    events,
    sideKey,
    slot,
    amount,
    effectiveness = 1,
    isCritical = false,
    respectEndure = false,
    data,
  } = params;
  const side = getSide(state, sideKey);
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  if (!mon || mon.currentHp <= 0) return 0;

  const hpBefore = mon.currentHp;
  let nextHp = Math.max(0, hpBefore - Math.max(1, Math.floor(amount)));

  let endured = false;
  if (nextHp === 0 && respectEndure && side.volatiles[slot]?.endure) {
    nextHp = 1;
    endured = true;
  }

  const dealt = hpBefore - nextHp;
  mon.currentHp = nextHp;
  if (side.volatiles[slot]) {
    side.volatiles[slot].tookDamageThisTurn = true;
  }

  events.push({
    type: 'damage',
    side: sideKey,
    partyIndex: partyIdx,
    amount: dealt,
    hpBefore,
    hpAfter: nextHp,
    maxHp: mon.stats.hp,
    effectiveness,
    isCritical,
  });
  events.push({
    type: 'hp_bar_animate',
    side: sideKey,
    partyIndex: partyIdx,
    fromHp: hpBefore,
    toHp: nextHp,
    maxHp: mon.stats.hp,
  });

  if (endured) {
    pushMessage(
      state,
      events,
      `${getMonName(mon, sideKey, data)} endured the hit!`,
    );
  }

  // Check held healing berry (Oran Berry / Sitrus Berry) after surviving damage
  if (mon.currentHp > 0 && mon.currentHp <= Math.floor(mon.stats.hp / 2) && mon.heldItemId) {
    const heldItem = data.getItem(mon.heldItemId);
    if (heldItem && heldItem.effect.kind === 'heal_hp') {
      const healAmt =
        heldItem.effect.amount === 'full' ? mon.stats.hp : heldItem.effect.amount;
      const beforeBerry = mon.currentHp;
      mon.currentHp = Math.min(mon.stats.hp, mon.currentHp + healAmt);
      mon.heldItemId = null;
      events.push({
        type: 'heal',
        side: sideKey,
        partyIndex: partyIdx,
        amount: mon.currentHp - beforeBerry,
        hpBefore: beforeBerry,
        hpAfter: mon.currentHp,
        maxHp: mon.stats.hp,
        source: heldItem.name,
      });
      events.push({
        type: 'hp_bar_animate',
        side: sideKey,
        partyIndex: partyIdx,
        fromHp: beforeBerry,
        toHp: mon.currentHp,
        maxHp: mon.stats.hp,
      });
      pushMessage(
        state,
        events,
        `${getMonName(mon, sideKey, data)} restored HP using its ${heldItem.name}!`,
      );
    }
  }

  return dealt;
}

function applyHeal(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  amount: number;
  source?: string;
  data: BattleDataProvider;
}): number {
  const { state, events, sideKey, slot, amount, source, data } = params;
  const side = getSide(state, sideKey);
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  if (!mon || mon.currentHp <= 0 || mon.currentHp >= mon.stats.hp) return 0;

  const hpBefore = mon.currentHp;
  const hpAfter = Math.min(mon.stats.hp, hpBefore + Math.max(1, Math.floor(amount)));
  const healed = hpAfter - hpBefore;
  mon.currentHp = hpAfter;

  events.push({
    type: 'heal',
    side: sideKey,
    partyIndex: partyIdx,
    amount: healed,
    hpBefore,
    hpAfter,
    maxHp: mon.stats.hp,
    source,
  });
  events.push({
    type: 'hp_bar_animate',
    side: sideKey,
    partyIndex: partyIdx,
    fromHp: hpBefore,
    toHp: hpAfter,
    maxHp: mon.stats.hp,
  });
  events.push({ type: 'sfx', sfx: 'heal' });
  pushMessage(
    state,
    events,
    `${getMonName(mon, sideKey, data)} regained health!`,
  );

  return healed;
}

function triggerEntryAbilitiesForSlot(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  data: BattleDataProvider;
}): void {
  const { state, events, sideKey, slot, data } = params;
  const side = getSide(state, sideKey);
  const foeKey = otherSideKey(sideKey);
  const foeSide = getSide(state, foeKey);
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  if (!mon || mon.currentHp <= 0) return;

  const monName = getMonName(mon, sideKey, data);
  let ability = getEffectiveAbility(side, slot);

  // Trace copies opposing active Pokémon's ability first
  if (ability === 'trace') {
    const aliveFoeSlot = getAliveActiveSlots(foeSide)[0];
    if (aliveFoeSlot !== undefined) {
      const foeAbility = getEffectiveAbility(foeSide, aliveFoeSlot);
      if (foeAbility !== 'trace' && foeAbility !== 'forecast') {
        side.volatiles[slot].tracedAbility = foeAbility;
        ability = foeAbility;
        const foeMon = foeSide.party[foeSide.activeIndices[aliveFoeSlot]];
        events.push({
          type: 'ability_trigger',
          side: sideKey,
          partyIndex: partyIdx,
          ability: 'trace',
        });
        pushMessage(
          state,
          events,
          `${monName} traced ${getMonName(foeMon, foeKey, data)}'s ${foeAbility}!`,
        );
      }
    }
  }

  switch (ability) {
    case 'intimidate': {
      const foeSlots = getAliveActiveSlots(foeSide);
      if (foeSlots.length > 0) {
        events.push({
          type: 'ability_trigger',
          side: sideKey,
          partyIndex: partyIdx,
          ability: 'intimidate',
        });
        for (const fSlot of foeSlots) {
          applyStatChanges({
            state,
            events,
            targetSideKey: foeKey,
            targetSlot: fSlot,
            changes: { atk: -1 },
            fromOpponent: true,
            data,
          });
        }
      }
      break;
    }

    case 'drizzle':
      if (state.weather !== 'rain') {
        state.weather = 'rain';
        state.weatherTurns = -1;
        events.push({
          type: 'ability_trigger',
          side: sideKey,
          partyIndex: partyIdx,
          ability: 'drizzle',
        });
        events.push({ type: 'weather_change', weather: 'rain' });
        pushMessage(state, events, `${monName}'s Drizzle made it rain!`);
      }
      break;

    case 'drought':
      if (state.weather !== 'sun') {
        state.weather = 'sun';
        state.weatherTurns = -1;
        events.push({
          type: 'ability_trigger',
          side: sideKey,
          partyIndex: partyIdx,
          ability: 'drought',
        });
        events.push({ type: 'weather_change', weather: 'sun' });
        pushMessage(state, events, `${monName}'s Drought intensified the sun's rays!`);
      }
      break;

    case 'sand_stream':
      if (state.weather !== 'sandstorm') {
        state.weather = 'sandstorm';
        state.weatherTurns = -1;
        events.push({
          type: 'ability_trigger',
          side: sideKey,
          partyIndex: partyIdx,
          ability: 'sand_stream',
        });
        events.push({ type: 'weather_change', weather: 'sandstorm' });
        pushMessage(state, events, `${monName}'s Sand Stream whipped up a sandstorm!`);
      }
      break;

    case 'air_lock':
    case 'cloud_nine':
      events.push({
        type: 'ability_trigger',
        side: sideKey,
        partyIndex: partyIdx,
        ability,
      });
      pushMessage(state, events, 'The effects of weather disappeared.');
      break;

    default:
      break;
  }
}

function triggerAllActiveEntryAbilities(
  state: BattleState,
  events: BattleEvent[],
  data: BattleDataProvider,
  rng: Rng,
): void {
  const entries: Array<{
    sideKey: BattleSideKey;
    slot: number;
    speed: number;
  }> = [];

  for (const sideKey of ['player', 'enemy'] as const) {
    const side = getSide(state, sideKey);
    const effectiveWeather = getEffectiveWeather(state);
    for (const slot of getAliveActiveSlots(side)) {
      const mon = side.party[side.activeIndices[slot]];
      entries.push({
        sideKey,
        slot,
        speed: getEffectiveSpeed(
          mon,
          side.statStages[slot],
          getEffectiveAbility(side, slot),
          effectiveWeather,
        ),
      });
    }
  }

  entries.sort((a, b) => {
    if (b.speed !== a.speed) return b.speed - a.speed;
    return rng.chance(0.5) ? -1 : 1;
  });

  for (const entry of entries) {
    triggerEntryAbilitiesForSlot({
      state,
      events,
      sideKey: entry.sideKey,
      slot: entry.slot,
      data,
    });
  }
}

function applyEntryHazards(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  data: BattleDataProvider;
}): void {
  const { state, events, sideKey, slot, data } = params;
  const side = getSide(state, sideKey);
  if (side.spikesLayers <= 0) return;

  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  if (!mon || mon.currentHp <= 0) return;

  const species = data.getSpecies(mon.speciesId);
  const ability = getEffectiveAbility(side, slot);
  if (species.types.includes('flying') || ability === 'levitate') {
    return;
  }

  const divisor = side.spikesLayers === 1 ? 8 : side.spikesLayers === 2 ? 6 : 4;
  const dmg = Math.max(1, Math.floor(mon.stats.hp / divisor));
  pushMessage(state, events, `${getMonName(mon, sideKey, data)} is hurt by the spikes!`);
  applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
}

function switchInSlot(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  newPartyIndex: number;
  data: BattleDataProvider;
}): void {
  const { state, events, sideKey, slot, newPartyIndex, data } = params;
  const side = getSide(state, sideKey);
  const candidate = side.party[newPartyIndex];
  if (
    !candidate ||
    candidate.isEgg ||
    candidate.currentHp <= 0 ||
    side.activeIndices.some((idx, s) => s !== slot && idx === newPartyIndex)
  ) {
    pushMessage(state, events, 'But it failed!');
    return;
  }
  const oldPartyIdx = side.activeIndices[slot];
  const oldMon = side.party[oldPartyIdx];

  // Clean up outgoing Pokémon volatiles & Natural Cure
  if (oldMon) {
    if (oldMon.currentHp > 0) {
      events.push({ type: 'recall', side: sideKey, partyIndex: oldPartyIdx });
      if (getEffectiveAbility(side, slot) === 'natural_cure' && oldMon.status !== 'none') {
        oldMon.status = 'none';
        delete oldMon.sleepTurns;
        delete oldMon.toxicCounter;
      }
    }
    if (oldMon.toxicCounter !== undefined) {
      oldMon.toxicCounter = 0;
    }
  }

  side.activeIndices[slot] = newPartyIndex;
  side.statStages[slot] = createDefaultStatStages();
  side.volatiles[slot] = {};

  const nextMon = side.party[newPartyIndex];
  const species = data.getSpecies(nextMon.speciesId);
  const nickname = nextMon.nickname || species.name;

  if (sideKey === 'player' && !state.participants.includes(newPartyIndex)) {
    state.participants.push(newPartyIndex);
  }

  events.push({
    type: 'send_out',
    side: sideKey,
    partyIndex: newPartyIndex,
    speciesId: nextMon.speciesId,
    nickname,
    level: nextMon.level,
  });

  if (sideKey === 'player') {
    pushMessage(state, events, `Go! ${nickname}!`);
  } else {
    const trainerPrefix = state.config.trainer
      ? `${state.config.trainer.trainerClass} ${state.config.trainer.name} sent out`
      : 'Foe sent out';
    pushMessage(state, events, `${trainerPrefix} ${nickname}!`);
  }

  applyEntryHazards({ state, events, sideKey, slot, data });
  if (nextMon.currentHp > 0) {
    triggerEntryAbilitiesForSlot({ state, events, sideKey, slot, data });
  }
}

function awardExpAndLevelUps(params: {
  state: BattleState;
  events: BattleEvent[];
  defeatedEnemy: PokemonInstance;
  data: BattleDataProvider;
}): void {
  const { state, events, defeatedEnemy, data } = params;
  const defeatedSpecies = data.getSpecies(defeatedEnemy.speciesId);
  const isTrainerBattle =
    state.config.type === 'trainer' ||
    (state.config.type === 'double' && Boolean(state.config.trainer));

  const aliveParticipants = state.participants.filter((idx) => {
    const mon = state.player.party[idx];
    return mon && mon.currentHp > 0 && !mon.isEgg;
  });

  const activeFallback =
    aliveParticipants.length > 0
      ? aliveParticipants
      : state.player.activeIndices.filter((idx) => {
          const mon = state.player.party[idx];
          return mon && mon.currentHp > 0 && !mon.isEgg;
        });

  if (activeFallback.length === 0) return;

  const expShareHolders = state.player.party
    .map((mon, idx) => ({ mon, idx }))
    .filter(
      ({ mon, idx }) =>
        mon.currentHp > 0 &&
        !mon.isEgg &&
        mon.heldItemId === 'exp_share' &&
        !activeFallback.includes(idx),
    )
    .map(({ idx }) => idx);

  const hasExpShare = expShareHolders.length > 0;
  const poolMult = hasExpShare ? 0.5 : 1;

  const grantToIndex = (partyIndex: number, countInPool: number, fraction: number): void => {
    const mon = state.player.party[partyIndex];
    const species = data.getSpecies(mon.speciesId);
    const monName = mon.nickname || species.name;

    applyEvYield(mon, defeatedSpecies.evYield);

    if (mon.level >= 100) return;

    const baseExp = computeExpGain({
      defeatedSpecies,
      defeatedLevel: defeatedEnemy.level,
      isTrainerBattle,
      participantCount: countInPool,
      expMultiplier: (state.config.expMultiplier ?? 1) * fraction,
      hasLuckyEgg: mon.heldItemId === 'lucky_egg',
    });

    const expBefore = mon.exp;
    const expAfter = expBefore + baseExp;
    mon.exp = expAfter;

    events.push({
      type: 'exp_gain',
      partyIndex,
      amount: baseExp,
      expBefore,
      expAfter,
    });
    events.push({ type: 'sfx', sfx: 'exp_tick' });
    pushMessage(state, events, `${monName} gained ${baseExp} EXP. Points!`);

    let gainedLevel = false;
    while (
      mon.level < 100 &&
      mon.exp >= expForLevel(species.growthRate, mon.level + 1)
    ) {
      mon.level += 1;
      gainedLevel = true;
      const statDeltas = recomputeStatsWithDeltas(mon, species);
      events.push({
        type: 'level_up',
        partyIndex,
        newLevel: mon.level,
        statDeltas,
        statsAfter: { ...mon.stats },
      });
      events.push({ type: 'sfx', sfx: 'level_up' });
      pushMessage(state, events, `${monName} grew to Lv. ${mon.level}!`);

      for (const entry of species.learnset) {
        if (entry.level === mon.level) {
          if (mon.moves.some((m) => m.moveId === entry.moveId)) continue;
          const moveData = data.getMove(entry.moveId);
          if (mon.moves.length < 4) {
            mon.moves.push({
              moveId: entry.moveId,
              pp: moveData.pp,
              maxPp: moveData.pp,
              ppUps: 0,
            });
            events.push({
              type: 'move_learned',
              partyIndex,
              moveId: entry.moveId,
            });
            pushMessage(state, events, `${monName} learned ${moveData.name}!`);
          } else {
            events.push({
              type: 'learn_move_prompt',
              partyIndex,
              moveId: entry.moveId,
            });
            pushMessage(
              state,
              events,
              `${monName} wants to learn ${moveData.name}!`,
            );
          }
        }
      }
    }

    if (gainedLevel) {
      const hasEmptySlot = state.player.party.length < 6;
      const evoRule = checkReadyEvolution(mon, species, {
        trigger: 'level_up',
        hasEmptyPartySlot: hasEmptySlot,
      });
      if (evoRule) {
        events.push({
          type: 'evolution_ready',
          partyIndex,
          fromSpeciesId: mon.speciesId,
          toSpeciesId: evoRule.targetSpeciesId,
        });
      }
    }
  };

  for (const idx of activeFallback) {
    grantToIndex(idx, activeFallback.length, poolMult);
  }
  for (const idx of expShareHolders) {
    grantToIndex(idx, expShareHolders.length, 0.5);
  }
}

function handleFaints(
  state: BattleState,
  events: BattleEvent[],
  data: BattleDataProvider,
  rng: Rng,
): void {
  // Check enemy faints first (process all newly fainted slots before ending/switching;
  // loop handles replacements that immediately faint to entry Spikes).
  while (true) {
    const slotsNeedingReplacement: number[] = [];

    for (let slot = 0; slot < state.enemy.activeIndices.length; slot++) {
      const partyIdx = state.enemy.activeIndices[slot];
      const enemyMon = state.enemy.party[partyIdx];
      const processedKey = `faintProcessed_${partyIdx}`;
      if (
        enemyMon &&
        enemyMon.currentHp <= 0 &&
        !state.enemy.volatiles[slot]?.[processedKey]
      ) {
        if (state.enemy.volatiles[slot]) {
          state.enemy.volatiles[slot][processedKey] = true;
        }
        const enemyName = getMonName(enemyMon, 'enemy', data);
        events.push({
          type: 'faint',
          side: 'enemy',
          partyIndex: partyIdx,
          name: enemyName,
        });
        events.push({ type: 'sfx', sfx: 'faint' });
        pushMessage(state, events, `${enemyName} fainted!`);

        awardExpAndLevelUps({
          state,
          events,
          defeatedEnemy: enemyMon,
          data,
        });

        slotsNeedingReplacement.push(slot);
      }
    }

    if (slotsNeedingReplacement.length === 0) {
      break;
    }

    if (!isSideAlive(state.enemy)) {
      state.outcome = 'player_win';
      state.phase = 'ended';
      const prizeMoney = state.config.trainer?.prizeMoney ?? 0;
      if (state.config.trainer) {
        pushMessage(
          state,
          events,
          `Player defeated ${state.config.trainer.trainerClass} ${state.config.trainer.name}!`,
        );
        for (const line of state.config.trainer.defeatDialogue) {
          pushMessage(state, events, line);
        }
      }
      events.push({
        type: 'battle_end',
        outcome: 'player_win',
        prizeMoney: prizeMoney > 0 ? prizeMoney : undefined,
      });
      return;
    }

    let switchedAny = false;
    for (const slot of slotsNeedingReplacement) {
      const nextEnemyIdx = chooseTrainerSwitchIndex(state, data, rng);
      if (nextEnemyIdx !== null) {
        switchedAny = true;
        switchInSlot({
          state,
          events,
          sideKey: 'enemy',
          slot,
          newPartyIndex: nextEnemyIdx,
          data,
        });
      }
    }

    if (switchedAny) {
      // Reset participants to active alive player slots for the new foe(s)
      state.participants = state.player.activeIndices.filter((idx) => {
        const p = state.player.party[idx];
        return p && p.currentHp > 0;
      });
    } else {
      break;
    }
  }

  // Check player faints
  for (let slot = 0; slot < state.player.activeIndices.length; slot++) {
    const partyIdx = state.player.activeIndices[slot];
    const playerMon = state.player.party[partyIdx];
    const processedKey = `faintProcessed_${partyIdx}`;
    if (playerMon && playerMon.currentHp <= 0 && !state.player.volatiles[slot]?.[processedKey]) {
      if (state.player.volatiles[slot]) {
        state.player.volatiles[slot][processedKey] = true;
      }
      const playerName = getMonName(playerMon, 'player', data);
      events.push({
        type: 'faint',
        side: 'player',
        partyIndex: partyIdx,
        name: playerName,
      });
      events.push({ type: 'sfx', sfx: 'faint' });
      pushMessage(state, events, `${playerName} fainted!`);
    }
  }

  if (!isSideAlive(state.player)) {
    state.outcome = 'player_lose';
    state.phase = 'ended';
    pushMessage(state, events, 'Player is out of usable Pokémon!');
    events.push({ type: 'battle_end', outcome: 'player_lose' });
  }
}

const STRUGGLE_MOVE: MoveData = {
  id: 'struggle',
  name: 'Struggle',
  type: 'normal',
  category: 'physical',
  power: 50,
  accuracy: null,
  pp: 1,
  priority: 0,
  target: 'single_enemy',
  effect: { kind: 'recoil', fraction: 0.25 },
  secondaryChance: 0,
  description: 'A desperate attack used when out of PP.',
  flags: ['contact'],
};

function clearTwoTurnCharge(
  volatiles: Record<string, number | boolean | string>,
): void {
  delete volatiles.chargingMove;
  delete volatiles.semiInvulnerable;
}

function executeSingleMove(params: {
  state: BattleState;
  events: BattleEvent[];
  attackerSideKey: BattleSideKey;
  attackerSlot: number;
  requestedMoveIndex: number;
  requestedTargetSlot?: number;
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const {
    state,
    events,
    attackerSideKey,
    attackerSlot,
    requestedMoveIndex,
    requestedTargetSlot,
    data,
    rng,
  } = params;

  const attackerSide = getSide(state, attackerSideKey);
  const defenderSideKey = otherSideKey(attackerSideKey);
  const defenderSide = getSide(state, defenderSideKey);
  const attackerPartyIdx = attackerSide.activeIndices[attackerSlot];
  const attacker = attackerSide.party[attackerPartyIdx];

  if (!attacker || attacker.currentHp <= 0) return;

  const attackerVols = attackerSide.volatiles[attackerSlot];
  const attackerName = getMonName(attacker, attackerSideKey, data);
  const attackerAbility = getEffectiveAbility(attackerSide, attackerSlot);

  // 1. Recharging turn (Hyper Beam)
  if (attackerVols.recharging) {
    delete attackerVols.recharging;
    clearTwoTurnCharge(attackerVols);
    pushMessage(state, events, `${attackerName} must recharge!`);
    return;
  }

  // 2. Sleep check
  if (attacker.status === 'sleep') {
    const decrement = attackerAbility === 'early_bird' ? 2 : 1;
    attacker.sleepTurns = (attacker.sleepTurns ?? 1) - decrement;
    if (attacker.sleepTurns <= 0) {
      tryCureStatus(
        state,
        events,
        attackerSideKey,
        attackerSlot,
        data,
        `${attackerName} woke up!`,
      );
    } else {
      clearTwoTurnCharge(attackerVols);
      pushMessage(state, events, `${attackerName} is fast asleep.`);
      return;
    }
  }

  // 3. Freeze check (20% thaw)
  if (attacker.status === 'freeze') {
    if (rng.chance(0.2)) {
      tryCureStatus(
        state,
        events,
        attackerSideKey,
        attackerSlot,
        data,
        `${attackerName} thawed out!`,
      );
    } else {
      clearTwoTurnCharge(attackerVols);
      pushMessage(state, events, `${attackerName} is frozen solid!`);
      return;
    }
  }

  // 4. Truant check
  if (attackerAbility === 'truant') {
    if (attackerVols.truantLoafing) {
      attackerVols.truantLoafing = false;
      clearTwoTurnCharge(attackerVols);
      events.push({
        type: 'ability_trigger',
        side: attackerSideKey,
        partyIndex: attackerPartyIdx,
        ability: 'truant',
      });
      pushMessage(state, events, `${attackerName} is loafing around!`);
      return;
    }
    attackerVols.truantLoafing = true;
  }

  // 5. Flinch check
  if (attackerVols.flinch) {
    delete attackerVols.flinch;
    if (attackerAbility === 'inner_focus') {
      events.push({
        type: 'ability_trigger',
        side: attackerSideKey,
        partyIndex: attackerPartyIdx,
        ability: 'inner_focus',
      });
      pushMessage(
        state,
        events,
        `${attackerName} won't flinch because of its Inner Focus!`,
      );
    } else {
      clearTwoTurnCharge(attackerVols);
      pushMessage(state, events, `${attackerName} flinched!`);
      return;
    }
  }

  // 6. Paralysis full-para check (25%)
  if (attacker.status === 'paralysis' && rng.chance(0.25)) {
    clearTwoTurnCharge(attackerVols);
    pushMessage(
      state,
      events,
      `${attackerName} is paralyzed! It can't move!`,
    );
    return;
  }

  // 7. Confusion check (1-4 turns, 50% self-hit 40BP typeless physical)
  if (typeof attackerVols.confusion === 'number') {
    attackerVols.confusion -= 1;
    if (attackerVols.confusion <= 0) {
      delete attackerVols.confusion;
      pushMessage(state, events, `${attackerName} snapped out of confusion!`);
    } else {
      pushMessage(state, events, `${attackerName} is confused!`);
      if (rng.chance(0.5)) {
        clearTwoTurnCharge(attackerVols);
        const stages = attackerSide.statStages[attackerSlot];
        const atkMult =
          stages.atk >= 0 ? (2 + stages.atk) / 2 : 2 / (2 - stages.atk);
        const defMult =
          stages.def >= 0 ? (2 + stages.def) / 2 : 2 / (2 - stages.def);
        const A = Math.max(1, Math.floor(attacker.stats.atk * atkMult));
        const D = Math.max(1, Math.floor(attacker.stats.def * defMult));
        const lvFactor = Math.floor((2 * attacker.level) / 5) + 2;
        const rawSelfDmg = Math.floor(Math.floor((lvFactor * 40 * A) / D) / 50) + 2;
        const selfDmg = Math.max(
          1,
          Math.floor(rawSelfDmg * (rng.int(85, 100) / 100)),
        );
        pushMessage(state, events, 'It hurt itself in its confusion!');
        applyDirectDamage({
          state,
          events,
          sideKey: attackerSideKey,
          slot: attackerSlot,
          amount: selfDmg,
          data,
        });
        return;
      }
    }
  }

  // Resolve move (charging continuation, normal move, or Struggle)
  let move: MoveData;
  let isStruggle = false;
  let moveSlot = attacker.moves[requestedMoveIndex];

  if (typeof attackerVols.chargingMove === 'string') {
    move = data.getMove(attackerVols.chargingMove);
  } else if (attacker.moves.every((m) => m.pp <= 0)) {
    move = STRUGGLE_MOVE;
    isStruggle = true;
  } else {
    if (!moveSlot || moveSlot.pp <= 0) {
      const fallbackIdx = attacker.moves.findIndex((m) => m.pp > 0);
      moveSlot = attacker.moves[fallbackIdx >= 0 ? fallbackIdx : 0];
    }
    move = data.getMove(moveSlot.moveId);
  }

  const effectiveWeather = getEffectiveWeather(state);
  const moveType = resolveMoveType(move, effectiveWeather);

  // Focus Punch interruption check
  if (move.effect.kind === 'custom' && move.effect.id === 'focus_punch' && attackerVols.tookDamageThisTurn) {
    pushMessage(state, events, `${attackerName} lost its focus and couldn't move!`);
    return;
  }

  // Two-turn move charging turn
  if (move.effect.kind === 'two_turn') {
    const skipChargeForSun =
      (move.id === 'solar_beam' || move.id === 'solarbeam') &&
      effectiveWeather === 'sun';
    if (!attackerVols.chargingMove && !skipChargeForSun) {
      if (moveSlot && moveSlot.pp > 0) moveSlot.pp -= 1;
      attackerVols.chargingMove = move.id;
      if (move.effect.semiInvulnerable) {
        attackerVols.semiInvulnerable = move.effect.semiInvulnerable;
      }
      pushMessage(state, events, `${attackerName} ${move.effect.chargeMessage}`);
      return;
    }
    delete attackerVols.chargingMove;
    delete attackerVols.semiInvulnerable;
  } else if (!isStruggle && moveSlot && moveSlot.pp > 0) {
    moveSlot.pp -= 1;
  }

  // Reset Protect/Endure consecutive streak when another move is used
  const isProtectLike =
    move.effect.kind === 'volatile' &&
    (move.effect.volatile === 'protect' || move.effect.volatile === 'endure');
  if (!isProtectLike) {
    attackerVols.protectStreak = 0;
  }

  events.push({
    type: 'use_move',
    side: attackerSideKey,
    activeSlot: attackerSlot,
    moveId: move.id,
    moveName: move.name,
    moveType,
  });
  pushMessage(state, events, `${attackerName} used ${move.name}!`);

  // Damp check for self-destruct / explosion
  if (
    move.effect.kind === 'custom' &&
    (move.effect.id === 'explosion' || move.effect.id === 'selfdestruct')
  ) {
    const dampPresent = [...getAliveActiveSlots(attackerSide), ...getAliveActiveSlots(defenderSide)].some(
      (s) =>
        getEffectiveAbility(attackerSide, s) === 'damp' ||
        getEffectiveAbility(defenderSide, s) === 'damp',
    );
    if (dampPresent) {
      events.push({ type: 'move_failed', reason: 'damp' });
      pushMessage(state, events, `${attackerName} cannot use ${move.name} because of Damp!`);
      return;
    }
  }

  // Self/Side/Field moves
  if (move.target === 'self') {
    handleSelfOrFieldMove({
      state,
      events,
      sideKey: attackerSideKey,
      slot: attackerSlot,
      move,
      effectiveWeather,
      data,
      rng,
    });
    return;
  }
  if (move.target === 'ally_side') {
    handleAllySideMove(state, events, attackerSideKey, move);
    return;
  }
  if (move.target === 'enemy_side') {
    handleEnemySideHazard(state, events, defenderSideKey, move);
    return;
  }
  if (move.target === 'all_field') {
    handleAllFieldMove(state, events, move);
    return;
  }
  if (move.target === 'all_allies') {
    if (move.effect.kind === 'custom' && move.effect.id === 'cure_party_status') {
      for (let i = 0; i < attackerSide.party.length; i++) {
        const allyMon = attackerSide.party[i];
        if (!allyMon || allyMon.isEgg || allyMon.status === 'none') continue;
        const old = allyMon.status;
        allyMon.status = 'none';
        delete allyMon.sleepTurns;
        delete allyMon.toxicCounter;
        events.push({
          type: 'status_cured',
          side: attackerSideKey,
          partyIndex: i,
          status: old,
        });
      }
      pushMessage(state, events, 'A soothing aroma wafted through the area!');
    } else {
      pushMessage(state, events, `${attackerName} used ${move.name}!`);
    }
    return;
  }
  if (move.target === 'ally') {
    const allySlot = getAliveActiveSlots(attackerSide).find(
      (s) => s !== attackerSlot,
    );
    if (allySlot === undefined) {
      pushMessage(state, events, 'But it failed!');
      return;
    }
    const allyPartyIdx = attackerSide.activeIndices[allySlot];
    const allyMon = attackerSide.party[allyPartyIdx];
    const allyName = allyMon
      ? getMonName(allyMon, attackerSideKey, data)
      : 'its ally';
    attackerSide.volatiles[allySlot].helping_hand = true;
    pushMessage(state, events, `${attackerName} is ready to help ${allyName}!`);
    return;
  }

  // Determine target slots
  const aliveFoeSlots = getAliveActiveSlots(defenderSide);
  if (aliveFoeSlots.length === 0) {
    events.push({ type: 'move_failed', reason: 'no_target' });
    return;
  }

  const targetSlots: number[] =
    move.target === 'all_enemies' || move.target === 'all_other'
      ? aliveFoeSlots
      : [
          requestedTargetSlot !== undefined &&
          aliveFoeSlots.includes(requestedTargetSlot)
            ? requestedTargetSlot
            : aliveFoeSlots[0],
        ];

  const isSpread = targetSlots.length > 1;
  const attackerSpecies = data.getSpecies(attacker.speciesId);

  for (const targetSlot of targetSlots) {
    const defenderPartyIdx = defenderSide.activeIndices[targetSlot];
    const defender = defenderSide.party[defenderPartyIdx];
    if (!defender || defender.currentHp <= 0) continue;

    const defenderName = getMonName(defender, defenderSideKey, data);
    const defenderSpecies = data.getSpecies(defender.speciesId);
    const defenderVols = defenderSide.volatiles[targetSlot];
    const defenderAbility = getEffectiveAbility(defenderSide, targetSlot);

    // Protect check
    if (defenderVols.protect && !move.flags?.includes('ignores_protect')) {
      pushMessage(state, events, `${defenderName} protected itself!`);
      continue;
    }

    // Soundproof check
    if (defenderAbility === 'soundproof' && move.flags?.includes('sound')) {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'soundproof',
      });
      pushMessage(state, events, `${defenderName}'s Soundproof blocks ${move.name}!`);
      continue;
    }

    // Semi-invulnerable check (Fly, Dig, Dive, Bounce)
    const semi = defenderVols.semiInvulnerable;
    if (typeof semi === 'string') {
      const hitsFly = ['gust', 'twister', 'thunder', 'sky_uppercut', 'whirlwind'].includes(
        move.id,
      );
      const hitsDig = ['earthquake', 'magnitude', 'fissure'].includes(move.id);
      const hitsDive = ['surf', 'whirlpool'].includes(move.id);
      const canHit =
        (semi === 'fly' || semi === 'bounce')
          ? hitsFly
          : semi === 'dig'
            ? hitsDig
            : semi === 'dive'
              ? hitsDive
              : false;
      if (!canHit) {
        events.push({
          type: 'move_missed',
          side: attackerSideKey,
          attackerName,
        });
        pushMessage(state, events, `${attackerName}'s attack missed!`);
        continue;
      }
    }

    // Accuracy check
    if (!checkMoveAccuracy({
      move,
      attacker,
      defender,
      attackerAbility,
      defenderAbility,
      attackerStages: attackerSide.statStages[attackerSlot],
      defenderStages: defenderSide.statStages[targetSlot],
      effectiveWeather,
      rng,
    })) {
      events.push({
        type: 'move_missed',
        side: attackerSideKey,
        attackerName,
      });
      pushMessage(state, events, `${attackerName}'s attack missed!`);
      continue;
    }

    const category = getGen3MoveCategory({ type: moveType, category: move.category });

    // Status-category moves targeting enemy
    if (category === 'status') {
      executeTargetedStatusMove({
        state,
        events,
        attackerSideKey,
        attackerSlot,
        defenderSideKey,
        targetSlot,
        move,
        moveType,
        data,
        rng,
      });
      continue;
    }

    // OHKO moves
    if (move.effect.kind === 'ohko') {
      const eff = isStruggle
        ? 1
        : data.getTypeEffectiveness(moveType, defenderSpecies.types);
      if (eff === 0 || (defenderAbility === 'levitate' && moveType === 'ground')) {
        pushMessage(state, events, `It doesn't affect ${defenderName}...`);
        continue;
      }
      if (defenderAbility === 'sturdy') {
        events.push({
          type: 'ability_trigger',
          side: defenderSideKey,
          partyIndex: defenderPartyIdx,
          ability: 'sturdy',
        });
        pushMessage(state, events, `${defenderName} is protected by Sturdy!`);
        continue;
      }
      if (attacker.level < defender.level) {
        pushMessage(state, events, 'But it failed!');
        continue;
      }
      applyDirectDamage({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        amount: defender.currentHp,
        effectiveness: eff,
        respectEndure: true,
        data,
      });
      if (defender.currentHp === 0) {
        pushMessage(state, events, "It's a one-hit KO!");
      }
      continue;
    }

    // Fixed-damage moves
    if (move.effect.kind === 'fixed_damage') {
      const eff = isStruggle
        ? 1
        : data.getTypeEffectiveness(moveType, defenderSpecies.types);
      if (eff === 0) {
        pushMessage(state, events, `It doesn't affect ${defenderName}...`);
        continue;
      }
      if (defenderAbility === 'wonder_guard') {
        events.push({
          type: 'ability_trigger',
          side: defenderSideKey,
          partyIndex: defenderPartyIdx,
          ability: 'wonder_guard',
        });
        pushMessage(state, events, `${defenderName} avoided damage with Wonder Guard!`);
        continue;
      }
      const fixedAmount = move.effect.levelBased
        ? attacker.level
        : move.effect.amount ?? 20;
      events.push({ type: 'sfx', sfx: 'hit_normal' });
      applyDirectDamage({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        amount: fixedAmount,
        effectiveness: 1,
        respectEndure: true,
        data,
      });
      continue;
    }

    // Damaging moves (single or multi-hit)
    const effectiveness = isStruggle
      ? 1
      : data.getTypeEffectiveness(moveType, defenderSpecies.types);

    // Pre-check ability absorptions / immunities for clean event emission
    if (effectiveness === 0) {
      pushMessage(state, events, `It doesn't affect ${defenderName}...`);
      continue;
    }
    if (defenderAbility === 'levitate' && moveType === 'ground') {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'levitate',
      });
      pushMessage(state, events, `${defenderName}'s Levitate makes Ground moves miss!`);
      continue;
    }
    if (defenderAbility === 'wonder_guard' && effectiveness < 2 && !isStruggle) {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'wonder_guard',
      });
      pushMessage(state, events, `${defenderName} avoided damage with Wonder Guard!`);
      continue;
    }
    if (defenderAbility === 'volt_absorb' && moveType === 'electric') {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'volt_absorb',
      });
      applyHeal({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        amount: Math.max(1, Math.floor(defender.stats.hp / 4)),
        source: 'Volt Absorb',
        data,
      });
      continue;
    }
    if (defenderAbility === 'water_absorb' && moveType === 'water') {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'water_absorb',
      });
      applyHeal({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        amount: Math.max(1, Math.floor(defender.stats.hp / 4)),
        source: 'Water Absorb',
        data,
      });
      continue;
    }
    if (defenderAbility === 'flash_fire' && moveType === 'fire') {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderPartyIdx,
        ability: 'flash_fire',
      });
      defenderVols.flash_fire = true;
      pushMessage(state, events, `${defenderName}'s Flash Fire raised its Fire power!`);
      continue;
    }

    // Brick Break shatters screens before dealing damage
    if (move.effect.kind === 'custom' && move.effect.id === 'brick_break') {
      if (defenderSide.reflectTurns > 0 || defenderSide.lightScreenTurns > 0) {
        defenderSide.reflectTurns = 0;
        defenderSide.lightScreenTurns = 0;
        pushMessage(state, events, 'It shattered the barrier!');
      }
    }

    // Determine hit count (Multi-hit vs single hit)
    let hitCount = 1;
    if (move.effect.kind === 'multi_hit') {
      if (move.effect.min === 2 && move.effect.max === 5) {
        const roll = rng.int(0, 7);
        hitCount = roll < 3 ? 2 : roll < 6 ? 3 : roll === 6 ? 4 : 5;
      } else if (move.effect.min === move.effect.max) {
        hitCount = move.effect.min;
      } else {
        hitCount = rng.int(move.effect.min, move.effect.max);
      }
    }

    let powerOverride: number | undefined;
    if (move.effect.kind === 'custom' && move.effect.id === 'magnitude') {
      const magPowers = [10, 30, 50, 70, 90, 110, 150];
      const magRoll = rng.int(0, magPowers.length - 1);
      powerOverride = magPowers[magRoll];
      pushMessage(state, events, `Magnitude ${magRoll + 4}!`);
    } else if (move.effect.kind === 'custom' && move.effect.id === 'fury_cutter') {
      const prevStreak = Number(attackerVols.furyCutterStreak ?? 0);
      const streak = Math.min(4, prevStreak);
      powerOverride = move.power * Math.pow(2, streak);
      attackerVols.furyCutterStreak = prevStreak + 1;
    }
    if (attackerVols.helping_hand && move.power > 0) {
      powerOverride = Math.round((powerOverride ?? move.power) * 1.5);
    }

    let totalDamageDealt = 0;
    let hitsLanded = 0;
    let hadCrit = false;

    const heldItem = attacker.heldItemId ? data.getItem(attacker.heldItemId) : undefined;

    for (let h = 0; h < hitCount; h++) {
      if (defender.currentHp <= 0) break;

      const critPrevented =
        defenderAbility === 'battle_armor' || defenderAbility === 'shell_armor';
      const critStage = getCriticalHitStage(move, attackerVols, attacker.heldItemId);
      const isCritical =
        !critPrevented && rng.chance(getCriticalHitRate(critStage));
      if (isCritical) hadCrit = true;

      const randomRoll = rng.int(85, 100) / 100;
      const dmgRes = calculateDamage({
        attacker,
        defender,
        attackerSpecies,
        defenderSpecies,
        attackerStages: attackerSide.statStages[attackerSlot],
        defenderStages: defenderSide.statStages[targetSlot],
        attackerVolatiles: attackerVols,
        defenderVolatiles: defenderVols,
        move,
        effectiveness,
        weather: effectiveWeather,
        isCritical,
        randomRoll,
        defenderHasReflect: defenderSide.reflectTurns > 0,
        defenderHasLightScreen: defenderSide.lightScreenTurns > 0,
        isSpread,
        powerOverride,
        attackerHeldItem: heldItem,
      });

      let actualAmount = dmgRes.damage;
      if (
        move.effect.kind === 'custom' &&
        move.effect.id === 'false_swipe' &&
        actualAmount >= defender.currentHp
      ) {
        actualAmount = Math.max(0, defender.currentHp - 1);
      }

      if (hitsLanded === 0) {
        events.push({
          type: 'sfx',
          sfx:
            effectiveness >= 2
              ? 'hit_super'
              : effectiveness < 1
                ? 'hit_weak'
                : 'hit_normal',
        });
      }

      const dealt = applyDirectDamage({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        amount: actualAmount,
        effectiveness,
        isCritical,
        respectEndure: true,
        data,
      });

      totalDamageDealt += dealt;
      hitsLanded += 1;

      // Fire hit thaws frozen defender
      if (moveType === 'fire' && defender.status === 'freeze' && defender.currentHp > 0) {
        tryCureStatus(
          state,
          events,
          defenderSideKey,
          targetSlot,
          data,
          `${defenderName} thawed out!`,
        );
      }

      // Contact abilities on defender
      if (move.flags?.includes('contact') && attacker.currentHp > 0) {
        applyContactAbilities({
          state,
          events,
          attackerSideKey,
          attackerSlot,
          defenderSideKey,
          defenderSlot: targetSlot,
          defenderAbility,
          data,
          rng,
        });
      }
    }

    if (hadCrit) {
      pushMessage(state, events, 'A critical hit!');
    }
    if (effectiveness >= 2) {
      pushMessage(state, events, "It's super effective!");
    } else if (effectiveness > 0 && effectiveness < 1) {
      pushMessage(state, events, "It's not very effective...");
    }
    if (hitCount > 1) {
      pushMessage(state, events, `Hit ${hitsLanded} time(s)!`);
    }

    // Post-damage move effects (drain, recoil, recharging, secondary effects, self-KO)
    applyPostHitEffects({
      state,
      events,
      attackerSideKey,
      attackerSlot,
      defenderSideKey,
      targetSlot,
      move,
      moveType,
      totalDamageDealt,
      isStruggle,
      data,
      rng,
    });
  }

  // Self-destruct / Explosion user faints
  if (
    move.effect.kind === 'custom' &&
    (move.effect.id === 'explosion' || move.effect.id === 'selfdestruct') &&
    attacker.currentHp > 0
  ) {
    applyDirectDamage({
      state,
      events,
      sideKey: attackerSideKey,
      slot: attackerSlot,
      amount: attacker.currentHp,
      data,
    });
  }
}

function checkMoveAccuracy(params: {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerAbility: AbilityId;
  defenderAbility: AbilityId;
  attackerStages: StatStages;
  defenderStages: StatStages;
  effectiveWeather: BattleState['weather'];
  rng: Rng;
}): boolean {
  const {
    move,
    attacker,
    defender,
    attackerAbility,
    defenderAbility,
    attackerStages,
    defenderStages,
    effectiveWeather,
    rng,
  } = params;

  if (move.effect.kind === 'ohko') {
    const chance = Math.max(0, 30 + (attacker.level - defender.level)) / 100;
    return rng.chance(chance);
  }

  if (
    move.accuracy === null ||
    move.flags?.includes('never_miss') ||
    move.effect.kind === 'never_miss'
  ) {
    return true;
  }

  if (move.id === 'thunder' && effectiveWeather === 'rain') {
    return true;
  }

  let baseAcc = move.accuracy;
  if (move.id === 'thunder' && effectiveWeather === 'sun') {
    baseAcc = 50;
  }

  const netStage = clampStage(attackerStages.acc - defenderStages.eva);
  const stageMult = getAccuracyStageMultiplier(netStage);

  let abilityMult = 1;
  if (attackerAbility === 'compound_eyes') abilityMult *= 1.3;
  if (
    attackerAbility === 'hustle' &&
    getGen3MoveCategory({ type: move.type, category: move.category }) === 'physical'
  ) {
    abilityMult *= 0.8;
  }
  if (defenderAbility === 'sand_veil' && effectiveWeather === 'sandstorm') {
    abilityMult *= 0.8;
  }

  return rng.chance((baseAcc / 100) * stageMult * abilityMult);
}

function handleSelfOrFieldMove(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  slot: number;
  move: MoveData;
  effectiveWeather: BattleState['weather'];
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const { state, events, sideKey, slot, move, effectiveWeather, data, rng } = params;
  const side = getSide(state, sideKey);
  const partyIdx = side.activeIndices[slot];
  const mon = side.party[partyIdx];
  const monName = getMonName(mon, sideKey, data);
  const ability = getEffectiveAbility(side, slot);
  const effect = move.effect;

  switch (effect.kind) {
    case 'stat_change':
      applyStatChanges({
        state,
        events,
        targetSideKey: sideKey,
        targetSlot: slot,
        changes: effect.changes,
        fromOpponent: false,
        data,
      });
      break;

    case 'heal': {
      let fraction = effect.fraction;
      if (['synthesis', 'morning_sun', 'moonlight'].includes(move.id)) {
        fraction =
          effectiveWeather === 'sun'
            ? 2 / 3
            : effectiveWeather === 'none'
              ? 0.5
              : 0.25;
      }
      if (mon.currentHp >= mon.stats.hp) {
        pushMessage(state, events, `${monName}'s HP is already full!`);
      } else {
        applyHeal({
          state,
          events,
          sideKey,
          slot,
          amount: Math.max(1, Math.floor(mon.stats.hp * fraction)),
          source: move.name,
          data,
        });
      }
      break;
    }

    case 'volatile': {
      if (effect.volatile === 'protect' || effect.volatile === 'endure') {
        const streak = Number(side.volatiles[slot].protectStreak ?? 0);
        const successRate = 1 / Math.pow(2, streak);
        if (rng.chance(successRate)) {
          side.volatiles[slot][effect.volatile] = true;
          side.volatiles[slot].protectStreak = streak + 1;
          pushMessage(
            state,
            events,
            effect.volatile === 'protect'
              ? `${monName} protected itself!`
              : `${monName} braced itself!`,
          );
        } else {
          side.volatiles[slot].protectStreak = 0;
          events.push({ type: 'move_failed', reason: 'consecutive_protect' });
          pushMessage(state, events, 'But it failed!');
        }
      } else if (effect.volatile === 'focus_energy') {
        side.volatiles[slot].focus_energy = true;
        pushMessage(state, events, `${monName} is getting pumped!`);
      } else {
        side.volatiles[slot][effect.volatile] = effect.turns ?? true;
        pushMessage(state, events, `${monName} used ${move.name}!`);
      }
      break;
    }

    case 'custom': {
      if (effect.id === 'rest') {
        if (ability === 'insomnia' || ability === 'vital_spirit') {
          events.push({
            type: 'ability_trigger',
            side: sideKey,
            partyIndex: partyIdx,
            ability,
          });
          pushMessage(state, events, `${monName} stayed awake!`);
        } else if (mon.currentHp >= mon.stats.hp) {
          pushMessage(state, events, 'But it failed!');
        } else {
          applyHeal({
            state,
            events,
            sideKey,
            slot,
            amount: mon.stats.hp,
            source: 'Rest',
            data,
          });
          mon.status = 'sleep';
          mon.sleepTurns = 2;
          events.push({
            type: 'status_applied',
            side: sideKey,
            partyIndex: partyIdx,
            status: 'sleep',
          });
          pushMessage(state, events, `${monName} slept and became healthy!`);
        }
      } else if (effect.id === 'splash') {
        pushMessage(state, events, 'But nothing happened!');
      } else if (effect.id === 'rapid_spin') {
        side.spikesLayers = 0;
        delete side.volatiles[slot].leech_seed;
        pushMessage(state, events, `${monName} blew away hazards!`);
      } else {
        pushMessage(state, events, `${monName} used ${move.name}!`);
      }
      break;
    }

    default:
      pushMessage(state, events, 'But nothing happened!');
      break;
  }
}

function handleAllySideMove(
  state: BattleState,
  events: BattleEvent[],
  sideKey: BattleSideKey,
  move: MoveData,
): void {
  const side = getSide(state, sideKey);
  if (move.effect.kind !== 'screen') return;
  const screen = move.effect.screen;

  if (screen === 'reflect') {
    if (side.reflectTurns > 0) {
      pushMessage(state, events, 'But it failed!');
    } else {
      side.reflectTurns = 5;
      pushMessage(state, events, `Reflect raised ${sideKey === 'player' ? "your team's" : "the foe's"} Defense!`);
    }
  } else if (screen === 'light_screen') {
    if (side.lightScreenTurns > 0) {
      pushMessage(state, events, 'But it failed!');
    } else {
      side.lightScreenTurns = 5;
      pushMessage(state, events, `Light Screen raised ${sideKey === 'player' ? "your team's" : "the foe's"} Sp. Def!`);
    }
  } else if (screen === 'safeguard') {
    if (side.safeguardTurns > 0) {
      pushMessage(state, events, 'But it failed!');
    } else {
      side.safeguardTurns = 5;
      pushMessage(state, events, 'Your team became cloaked in a mystical veil!');
    }
  } else if (screen === 'mist') {
    if (side.mistTurns > 0) {
      pushMessage(state, events, 'But it failed!');
    } else {
      side.mistTurns = 5;
      pushMessage(state, events, 'Your team became shrouded in mist!');
    }
  }
}

function handleEnemySideHazard(
  state: BattleState,
  events: BattleEvent[],
  defenderSideKey: BattleSideKey,
  move: MoveData,
): void {
  const defenderSide = getSide(state, defenderSideKey);
  if (move.effect.kind === 'hazard' && move.effect.hazard === 'spikes') {
    if (defenderSide.spikesLayers >= 3) {
      pushMessage(state, events, 'But it failed!');
    } else {
      defenderSide.spikesLayers += 1;
      pushMessage(
        state,
        events,
        `Spikes were scattered around the ${defenderSideKey === 'enemy' ? "foe's" : "player's"} feet!`,
      );
    }
  }
}

function handleAllFieldMove(
  state: BattleState,
  events: BattleEvent[],
  move: MoveData,
): void {
  if (move.effect.kind === 'weather') {
    if (state.weather === move.effect.weather) {
      pushMessage(state, events, 'But it failed!');
      return;
    }
    state.weather = move.effect.weather;
    state.weatherTurns = 5;
    events.push({ type: 'weather_change', weather: move.effect.weather });
    const msgMap = {
      sun: 'The sunlight turned harsh!',
      rain: 'It started to rain!',
      sandstorm: 'A sandstorm brewed!',
      hail: 'It started to hail!',
    };
    pushMessage(state, events, msgMap[move.effect.weather]);
  } else if (move.effect.kind === 'custom' && move.effect.id === 'haze') {
    for (const side of [state.player, state.enemy]) {
      for (let i = 0; i < side.statStages.length; i++) {
        side.statStages[i] = createDefaultStatStages();
      }
    }
    pushMessage(state, events, 'All stat changes were eliminated!');
  }
}

function executeTargetedStatusMove(params: {
  state: BattleState;
  events: BattleEvent[];
  attackerSideKey: BattleSideKey;
  attackerSlot: number;
  defenderSideKey: BattleSideKey;
  targetSlot: number;
  move: MoveData;
  moveType: MoveData['type'];
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const {
    state,
    events,
    attackerSideKey,
    attackerSlot,
    defenderSideKey,
    targetSlot,
    move,
    moveType,
    data,
    rng,
  } = params;

  const defenderSide = getSide(state, defenderSideKey);
  const defenderPartyIdx = defenderSide.activeIndices[targetSlot];
  const defender = defenderSide.party[defenderPartyIdx];
  const defenderName = getMonName(defender, defenderSideKey, data);
  const defenderSpecies = data.getSpecies(defender.speciesId);
  const defenderAbility = getEffectiveAbility(defenderSide, targetSlot);
  const effect = move.effect;

  switch (effect.kind) {
    case 'status':
      tryInflictStatus({
        state,
        events,
        targetSideKey: defenderSideKey,
        targetSlot,
        status: effect.status,
        data,
        rng,
        fromMoveType: moveType,
        sourceSideKey: attackerSideKey,
        sourceSlot: attackerSlot,
      });
      break;

    case 'stat_change':
      applyStatChanges({
        state,
        events,
        targetSideKey: effect.target === 'self' ? attackerSideKey : defenderSideKey,
        targetSlot: effect.target === 'self' ? attackerSlot : targetSlot,
        changes: effect.changes,
        fromOpponent: effect.target === 'enemy',
        data,
      });
      break;

    case 'volatile': {
      if (effect.volatile === 'leech_seed') {
        if (defenderSpecies.types.includes('grass')) {
          pushMessage(state, events, `It doesn't affect ${defenderName}...`);
        } else if (defenderSide.volatiles[targetSlot].leech_seed) {
          pushMessage(state, events, `${defenderName} is already seeded!`);
        } else {
          defenderSide.volatiles[targetSlot].leech_seed = true;
          pushMessage(state, events, `${defenderName} was seeded!`);
        }
      } else if (effect.volatile === 'confusion') {
        if (defenderAbility === 'own_tempo') {
          events.push({
            type: 'ability_trigger',
            side: defenderSideKey,
            partyIndex: defenderPartyIdx,
            ability: 'own_tempo',
          });
          pushMessage(state, events, `${defenderName} cannot be confused!`);
        } else if (defenderSide.safeguardTurns > 0) {
          pushMessage(state, events, `${defenderName} is protected by Safeguard!`);
        } else if (defenderSide.volatiles[targetSlot].confusion) {
          pushMessage(state, events, `${defenderName} is already confused!`);
        } else {
          defenderSide.volatiles[targetSlot].confusion = effect.turns ?? rng.int(1, 4);
          pushMessage(state, events, `${defenderName} became confused!`);
        }
      } else if (effect.volatile === 'yawn') {
        if (defender.status !== 'none' || defenderSide.volatiles[targetSlot].yawn) {
          pushMessage(state, events, 'But it failed!');
        } else {
          defenderSide.volatiles[targetSlot].yawn = 2;
          pushMessage(state, events, `${defenderName} grew drowsy!`);
        }
      } else {
        defenderSide.volatiles[targetSlot][effect.volatile] = effect.turns ?? true;
        pushMessage(state, events, `${defenderName} was afflicted by ${move.name}!`);
      }
      break;
    }

    case 'force_switch': {
      if (
        defenderAbility === 'suction_cups' ||
        defenderSide.volatiles[targetSlot].ingrain
      ) {
        pushMessage(state, events, `${defenderName} anchored itself!`);
        return;
      }
      if (state.config.type === 'wild' && defenderSideKey === 'enemy') {
        state.outcome = 'enemy_fled';
        state.phase = 'ended';
        pushMessage(state, events, `The wild ${defenderSpecies.name} fled!`);
        events.push({ type: 'battle_end', outcome: 'enemy_fled' });
        return;
      }
      const bench = defenderSide.party
        .map((m, i) => ({ m, i }))
        .filter(
          ({ m, i }) => m.currentHp > 0 && !defenderSide.activeIndices.includes(i),
        );
      if (bench.length === 0) {
        pushMessage(state, events, 'But it failed!');
        return;
      }
      const nextIdx = rng.pick(bench).i;
      switchInSlot({
        state,
        events,
        sideKey: defenderSideKey,
        slot: targetSlot,
        newPartyIndex: nextIdx,
        data,
      });
      break;
    }

    default:
      pushMessage(state, events, 'But it failed!');
      break;
  }
}

function applyContactAbilities(params: {
  state: BattleState;
  events: BattleEvent[];
  attackerSideKey: BattleSideKey;
  attackerSlot: number;
  defenderSideKey: BattleSideKey;
  defenderSlot: number;
  defenderAbility: AbilityId;
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const {
    state,
    events,
    attackerSideKey,
    attackerSlot,
    defenderSideKey,
    defenderSlot,
    defenderAbility,
    data,
    rng,
  } = params;
  const attackerSide = getSide(state, attackerSideKey);
  const attacker = attackerSide.party[attackerSide.activeIndices[attackerSlot]];
  const defenderSide = getSide(state, defenderSideKey);
  const defenderPartyIdx = defenderSide.activeIndices[defenderSlot];

  if (!attacker || attacker.currentHp <= 0) return;

  if (defenderAbility === 'rough_skin') {
    const recoil = Math.max(1, Math.floor(attacker.stats.hp / 16));
    events.push({
      type: 'ability_trigger',
      side: defenderSideKey,
      partyIndex: defenderPartyIdx,
      ability: 'rough_skin',
    });
    pushMessage(
      state,
      events,
      `${getMonName(attacker, attackerSideKey, data)} was hurt by Rough Skin!`,
    );
    applyDirectDamage({
      state,
      events,
      sideKey: attackerSideKey,
      slot: attackerSlot,
      amount: recoil,
      data,
    });
    return;
  }

  const contactStatusMap: Partial<Record<AbilityId, Exclude<StatusCondition, 'none'>>> = {
    static: 'paralysis',
    poison_point: 'poison',
    flame_body: 'burn',
  };
  const directStatus = contactStatusMap[defenderAbility];
  if (directStatus && rng.chance(0.3)) {
    events.push({
      type: 'ability_trigger',
      side: defenderSideKey,
      partyIndex: defenderPartyIdx,
      ability: defenderAbility,
    });
    tryInflictStatus({
      state,
      events,
      targetSideKey: attackerSideKey,
      targetSlot: attackerSlot,
      status: directStatus,
      data,
      rng,
      silentOnFail: true,
    });
    return;
  }

  if (defenderAbility === 'effect_spore' && rng.chance(0.3)) {
    const pickedStatus = rng.pick(['sleep', 'poison', 'paralysis'] as const);
    events.push({
      type: 'ability_trigger',
      side: defenderSideKey,
      partyIndex: defenderPartyIdx,
      ability: 'effect_spore',
    });
    tryInflictStatus({
      state,
      events,
      targetSideKey: attackerSideKey,
      targetSlot: attackerSlot,
      status: pickedStatus,
      data,
      rng,
      silentOnFail: true,
    });
  }
}

function applyPostHitEffects(params: {
  state: BattleState;
  events: BattleEvent[];
  attackerSideKey: BattleSideKey;
  attackerSlot: number;
  defenderSideKey: BattleSideKey;
  targetSlot: number;
  move: MoveData;
  moveType: MoveData['type'];
  totalDamageDealt: number;
  isStruggle: boolean;
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const {
    state,
    events,
    attackerSideKey,
    attackerSlot,
    defenderSideKey,
    targetSlot,
    move,
    moveType,
    totalDamageDealt,
    isStruggle,
    data,
    rng,
  } = params;

  const attackerSide = getSide(state, attackerSideKey);
  const attacker = attackerSide.party[attackerSide.activeIndices[attackerSlot]];
  const attackerAbility = getEffectiveAbility(attackerSide, attackerSlot);
  const defenderSide = getSide(state, defenderSideKey);
  const defender = defenderSide.party[defenderSide.activeIndices[targetSlot]];
  const defenderAbility = getEffectiveAbility(defenderSide, targetSlot);
  const effect = move.effect;

  if (effect.kind === 'recharging' && totalDamageDealt > 0) {
    attackerSide.volatiles[attackerSlot].recharging = true;
  }

  if (effect.kind === 'drain' && totalDamageDealt > 0 && attacker.currentHp > 0) {
    const drainAmount = Math.max(1, Math.floor(totalDamageDealt * effect.fraction));
    if (defenderAbility === 'liquid_ooze') {
      events.push({
        type: 'ability_trigger',
        side: defenderSideKey,
        partyIndex: defenderSide.activeIndices[targetSlot],
        ability: 'liquid_ooze',
      });
      pushMessage(
        state,
        events,
        `${getMonName(attacker, attackerSideKey, data)} sucked up the liquid ooze!`,
      );
      applyDirectDamage({
        state,
        events,
        sideKey: attackerSideKey,
        slot: attackerSlot,
        amount: drainAmount,
        data,
      });
    } else {
      applyHeal({
        state,
        events,
        sideKey: attackerSideKey,
        slot: attackerSlot,
        amount: drainAmount,
        source: move.name,
        data,
      });
    }
  }

  if (
    effect.kind === 'recoil' &&
    totalDamageDealt > 0 &&
    attacker.currentHp > 0 &&
    (isStruggle || attackerAbility !== 'rock_head')
  ) {
    const recoilAmount = Math.max(1, Math.floor(totalDamageDealt * effect.fraction));
    pushMessage(
      state,
      events,
      `${getMonName(attacker, attackerSideKey, data)} was hit with recoil!`,
    );
    applyDirectDamage({
      state,
      events,
      sideKey: attackerSideKey,
      slot: attackerSlot,
      amount: recoilAmount,
      data,
    });
  }

  if (effect.kind === 'custom' && effect.id === 'rapid_spin' && attacker.currentHp > 0) {
    attackerSide.spikesLayers = 0;
    delete attackerSide.volatiles[attackerSlot].leech_seed;
  }

  // Secondary effect chances on damaging moves
  if (move.secondaryChance <= 0) return;

  const chanceMult = attackerAbility === 'serene_grace' ? 2 : 1;
  const secondaryRate = Math.min(1, (move.secondaryChance / 100) * chanceMult);

  // Self-targeted stat changes (e.g. Overheat Sp. Atk -2) still trigger even if the hit KO'd the foe.
  if (effect.kind === 'stat_change' && effect.target === 'self') {
    if (attacker.currentHp > 0 && rng.chance(secondaryRate)) {
      applyStatChanges({
        state,
        events,
        targetSideKey: attackerSideKey,
        targetSlot: attackerSlot,
        changes: effect.changes,
        fromOpponent: false,
        data,
      });
    }
    return;
  }

  if (!defender || defender.currentHp <= 0) return;

  if (defenderAbility === 'shield_dust') return;
  if (!rng.chance(secondaryRate)) return;

  if (effect.kind === 'status') {
    tryInflictStatus({
      state,
      events,
      targetSideKey: defenderSideKey,
      targetSlot,
      status: effect.status,
      data,
      rng,
      fromMoveType: moveType,
      sourceSideKey: attackerSideKey,
      sourceSlot: attackerSlot,
      silentOnFail: true,
    });
  } else if (effect.kind === 'stat_change' && effect.target === 'enemy') {
    applyStatChanges({
      state,
      events,
      targetSideKey: defenderSideKey,
      targetSlot,
      changes: effect.changes,
      fromOpponent: true,
      data,
    });
  } else if (effect.kind === 'volatile') {
    if (effect.volatile === 'flinch') {
      defenderSide.volatiles[targetSlot].flinch = true;
    } else if (effect.volatile === 'confusion' && defenderAbility !== 'own_tempo') {
      if (!defenderSide.volatiles[targetSlot].confusion && defenderSide.safeguardTurns <= 0) {
        defenderSide.volatiles[targetSlot].confusion = rng.int(1, 4);
        pushMessage(
          state,
          events,
          `${getMonName(defender, defenderSideKey, data)} became confused!`,
        );
      }
    }
  }
}

function getEffectiveBallMultiplier(
  item: ItemData,
  state: BattleState,
  targetSpecies: ReturnType<BattleDataProvider['getSpecies']>,
): { multiplier: number; ballType: string } {
  if (item.effect.kind !== 'pokeball') {
    return { multiplier: 1, ballType: 'poke' };
  }
  const ballType = item.effect.ballType;
  let multiplier = item.effect.catchMultiplier;

  if (ballType === 'net') {
    multiplier =
      targetSpecies.types.includes('water') || targetSpecies.types.includes('bug')
        ? 3
        : 1;
  } else if (ballType === 'timer') {
    multiplier = Math.min(4, (state.turn + 10) / 10);
  }
  return { multiplier, ballType };
}

function executeItemAction(params: {
  state: BattleState;
  events: BattleEvent[];
  sideKey: BattleSideKey;
  itemId: string;
  targetPartyIndex?: number;
  data: BattleDataProvider;
  rng: Rng;
}): void {
  const { state, events, sideKey, itemId, targetPartyIndex, data, rng } = params;
  const item = data.getItem(itemId);
  if (!item) {
    pushMessage(state, events, 'But it failed!');
    return;
  }

  const side = getSide(state, sideKey);

  if (item.effect.kind === 'pokeball') {
    if (!state.config.canCatch) {
      pushMessage(state, events, "The TRAINER blocked the BALL! Don't be a thief!");
      return;
    }
    const targetSlot = getAliveActiveSlots(state.enemy)[0] ?? 0;
    const target = state.enemy.party[state.enemy.activeIndices[targetSlot]];
    if (!target || target.currentHp <= 0) {
      pushMessage(state, events, 'There is no Pokémon to catch!');
      return;
    }

    const targetSpecies = data.getSpecies(target.speciesId);
    const { multiplier, ballType } = getEffectiveBallMultiplier(
      item,
      state,
      targetSpecies,
    );
    const catchRes = calculateCatchResult({
      target,
      targetSpecies,
      ballMultiplier: multiplier,
      ballType,
      rng,
    });

    events.push({ type: 'sfx', sfx: 'pokeball_throw' });
    pushMessage(state, events, `Player used ${item.name}!`);
    events.push({
      type: 'throw_ball',
      itemId,
      shakes: catchRes.shakes,
      caught: catchRes.caught,
    });
    for (let s = 0; s < catchRes.shakes; s++) {
      events.push({ type: 'sfx', sfx: 'pokeball_shake' });
    }

    if (catchRes.caught) {
      events.push({ type: 'sfx', sfx: 'pokeball_click' });
      events.push({ type: 'sfx', sfx: 'catch_success' });
      const caught = clonePokemonInstance(target);
      caught.pokeballId = itemId;
      state.caughtPokemon = caught;
      state.outcome = 'caught';
      state.phase = 'ended';
      pushMessage(state, events, `Gotcha! ${targetSpecies.name} was caught!`);
      events.push({ type: 'battle_end', outcome: 'caught' });
    } else {
      const failMsgs = [
        'Oh no! The wild Pokémon broke free!',
        'Aww! It appeared to be caught!',
        'Aargh! Almost had it!',
        'Gah! It was so close, too!',
      ];
      pushMessage(state, events, failMsgs[catchRes.shakes]);
    }
    return;
  }

  // Medicine / Healing item
  const idx = targetPartyIndex ?? side.activeIndices[0] ?? 0;
  const target = side.party[idx];
  if (!target) return;

  const isActive = side.activeIndices.includes(idx);
  const activeSlot = side.activeIndices.indexOf(idx);

  if (sideKey === 'enemy') {
    side.itemsUsed = side.itemsUsed ?? [];
    side.itemsUsed.push(itemId);
    const trainerName = state.config.trainer?.name ?? 'FOE';
    pushMessage(state, events, `${trainerName} used ${item.name}!`);
  } else {
    pushMessage(state, events, `Player used ${item.name}!`);
  }

  switch (item.effect.kind) {
    case 'heal_hp': {
      if (target.currentHp <= 0) break;
      const amount =
        item.effect.amount === 'full' ? target.stats.hp : item.effect.amount;
      if (isActive) {
        applyHeal({
          state,
          events,
          sideKey,
          slot: activeSlot,
          amount,
          source: item.name,
          data,
        });
      } else {
        target.currentHp = Math.min(target.stats.hp, target.currentHp + amount);
      }
      break;
    }

    case 'heal_status': {
      if (target.currentHp <= 0) break;
      const matches =
        item.effect.status === 'all' ||
        target.status === item.effect.status ||
        (item.effect.status === 'poison' && target.status === 'bad_poison');
      if (matches && target.status !== 'none') {
        if (isActive) {
          tryCureStatus(state, events, sideKey, activeSlot, data);
        } else {
          target.status = 'none';
          delete target.sleepTurns;
          delete target.toxicCounter;
        }
      }
      if (item.effect.status === 'all' && isActive) {
        delete side.volatiles[activeSlot].confusion;
      }
      break;
    }

    case 'heal_hp_status': {
      if (target.currentHp <= 0) break;
      const amount =
        item.effect.hp === 'full' ? target.stats.hp : item.effect.hp;
      if (isActive) {
        applyHeal({
          state,
          events,
          sideKey,
          slot: activeSlot,
          amount,
          source: item.name,
          data,
        });
        tryCureStatus(state, events, sideKey, activeSlot, data);
        delete side.volatiles[activeSlot].confusion;
      } else {
        target.currentHp = Math.min(target.stats.hp, target.currentHp + amount);
        target.status = 'none';
        delete target.sleepTurns;
        delete target.toxicCounter;
      }
      break;
    }

    case 'revive': {
      if (target.currentHp > 0) break;
      target.currentHp = Math.max(
        1,
        Math.floor(target.stats.hp * item.effect.hpFraction),
      );
      target.status = 'none';
      delete target.sleepTurns;
      delete target.toxicCounter;
      pushMessage(
        state,
        events,
        `${getMonName(target, sideKey, data)} was revived!`,
      );
      break;
    }

    case 'restore_pp': {
      let restored = false;
      for (const move of target.moves) {
        if (move.pp < move.maxPp) {
          move.pp =
            item.effect.amount === 'full'
              ? move.maxPp
              : Math.min(move.maxPp, move.pp + item.effect.amount);
          restored = true;
          if (!item.effect.allMoves) break;
        }
      }
      pushMessage(
        state,
        events,
        restored
          ? `${getMonName(target, sideKey, data)}'s PP was restored!`
          : "It won't have any effect.",
      );
      break;
    }

    default:
      break;
  }
}

function executeEndOfTurnResiduals(
  state: BattleState,
  events: BattleEvent[],
  data: BattleDataProvider,
  rng: Rng,
): void {
  if (state.phase === 'ended') return;

  // 1. Weather decrement / weather damage
  if (state.weatherTurns > 0) {
    state.weatherTurns -= 1;
    if (state.weatherTurns === 0) {
      state.weather = 'none';
      events.push({ type: 'weather_change', weather: 'none' });
      pushMessage(state, events, 'The weather returned to normal.');
    }
  }

  const effectiveWeather = getEffectiveWeather(state);
  if (effectiveWeather !== 'none') {
    if (effectiveWeather === 'sandstorm' || effectiveWeather === 'hail') {
      events.push({ type: 'weather_tick', weather: effectiveWeather });
    }

    for (const sideKey of ['player', 'enemy'] as const) {
      const side = getSide(state, sideKey);
      for (const slot of getAliveActiveSlots(side)) {
        const mon = side.party[side.activeIndices[slot]];
        const species = data.getSpecies(mon.speciesId);
        const ability = getEffectiveAbility(side, slot);
        const semi = side.volatiles[slot]?.semiInvulnerable;

        if (
          effectiveWeather === 'sandstorm' &&
          !species.types.includes('rock') &&
          !species.types.includes('ground') &&
          !species.types.includes('steel') &&
          semi !== 'dig' &&
          semi !== 'dive'
        ) {
          const dmg = Math.max(1, Math.floor(mon.stats.hp / 16));
          pushMessage(
            state,
            events,
            `${getMonName(mon, sideKey, data)} is buffeted by the sandstorm!`,
          );
          applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
        } else if (
          effectiveWeather === 'hail' &&
          !species.types.includes('ice') &&
          semi !== 'dig' &&
          semi !== 'dive'
        ) {
          const dmg = Math.max(1, Math.floor(mon.stats.hp / 16));
          pushMessage(
            state,
            events,
            `${getMonName(mon, sideKey, data)} is pelted by hail!`,
          );
          applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
        } else if (
          effectiveWeather === 'rain' &&
          ability === 'rain_dish' &&
          mon.currentHp < mon.stats.hp
        ) {
          events.push({
            type: 'ability_trigger',
            side: sideKey,
            partyIndex: side.activeIndices[slot],
            ability: 'rain_dish',
          });
          applyHeal({
            state,
            events,
            sideKey,
            slot,
            amount: Math.max(1, Math.floor(mon.stats.hp / 16)),
            source: 'Rain Dish',
            data,
          });
        }
      }
    }
  }

  // 2. Per-battler end-of-turn effects (Ingrain, Leech Seed, Burn/Poison, Yawn, Shed Skin, Speed Boost)
  for (const sideKey of ['player', 'enemy'] as const) {
    const side = getSide(state, sideKey);
    const foeKey = otherSideKey(sideKey);
    const foeSide = getSide(state, foeKey);

    for (const slot of getAliveActiveSlots(side)) {
      const partyIdx = side.activeIndices[slot];
      const mon = side.party[partyIdx];
      if (!mon || mon.currentHp <= 0) continue;

      const vols = side.volatiles[slot];
      const ability = getEffectiveAbility(side, slot);
      const monName = getMonName(mon, sideKey, data);

      if (vols.ingrain && mon.currentHp < mon.stats.hp) {
        applyHeal({
          state,
          events,
          sideKey,
          slot,
          amount: Math.max(1, Math.floor(mon.stats.hp / 16)),
          source: 'Ingrain',
          data,
        });
      }

      if (vols.leech_seed && mon.currentHp > 0) {
        const foeAliveSlot = getAliveActiveSlots(foeSide)[0];
        if (foeAliveSlot !== undefined) {
          const drain = Math.max(1, Math.floor(mon.stats.hp / 8));
          pushMessage(state, events, `${monName}'s health is sapped by Leech Seed!`);
          const dealt = applyDirectDamage({
            state,
            events,
            sideKey,
            slot,
            amount: drain,
            data,
          });
          if (dealt > 0) {
            const foeAbility = getEffectiveAbility(foeSide, foeAliveSlot);
            if (foeAbility === 'liquid_ooze') {
              applyDirectDamage({
                state,
                events,
                sideKey: foeKey,
                slot: foeAliveSlot,
                amount: dealt,
                data,
              });
            } else {
              applyHeal({
                state,
                events,
                sideKey: foeKey,
                slot: foeAliveSlot,
                amount: dealt,
                source: 'Leech Seed',
                data,
              });
            }
          }
        }
      }

      if (mon.currentHp > 0 && mon.status !== 'none') {
        if (mon.status === 'burn') {
          const dmg = Math.max(1, Math.floor(mon.stats.hp / 8));
          events.push({
            type: 'status_tick',
            side: sideKey,
            partyIndex: partyIdx,
            status: 'burn',
          });
          pushMessage(state, events, `${monName} is hurt by its burn!`);
          applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
        } else if (mon.status === 'poison') {
          const dmg = Math.max(1, Math.floor(mon.stats.hp / 8));
          events.push({
            type: 'status_tick',
            side: sideKey,
            partyIndex: partyIdx,
            status: 'poison',
          });
          pushMessage(state, events, `${monName} is hurt by poison!`);
          applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
        } else if (mon.status === 'bad_poison') {
          mon.toxicCounter = (mon.toxicCounter ?? 0) + 1;
          const dmg = Math.max(
            1,
            Math.floor((mon.stats.hp * mon.toxicCounter) / 16),
          );
          events.push({
            type: 'status_tick',
            side: sideKey,
            partyIndex: partyIdx,
            status: 'bad_poison',
          });
          pushMessage(state, events, `${monName} is hurt by poison!`);
          applyDirectDamage({ state, events, sideKey, slot, amount: dmg, data });
        }
      }

      if (mon.currentHp > 0 && typeof vols.yawn === 'number') {
        vols.yawn -= 1;
        if (vols.yawn <= 0) {
          delete vols.yawn;
          tryInflictStatus({
            state,
            events,
            targetSideKey: sideKey,
            targetSlot: slot,
            status: 'sleep',
            data,
            rng,
            silentOnFail: true,
          });
        }
      }

      if (mon.currentHp > 0 && ability === 'shed_skin' && mon.status !== 'none') {
        if (rng.chance(0.3)) {
          events.push({
            type: 'ability_trigger',
            side: sideKey,
            partyIndex: partyIdx,
            ability: 'shed_skin',
          });
          tryCureStatus(
            state,
            events,
            sideKey,
            slot,
            data,
            `${monName}'s Shed Skin cured its status problem!`,
          );
        }
      }

      if (mon.currentHp > 0 && ability === 'speed_boost') {
        if (side.statStages[slot].spe < 6) {
          events.push({
            type: 'ability_trigger',
            side: sideKey,
            partyIndex: partyIdx,
            ability: 'speed_boost',
          });
          applyStatChanges({
            state,
            events,
            targetSideKey: sideKey,
            targetSlot: slot,
            changes: { spe: 1 },
            fromOpponent: false,
            data,
          });
        }
      }
    }
  }

  // 3. Decrement screens & clear single-turn volatiles
  for (const sideKey of ['player', 'enemy'] as const) {
    const side = getSide(state, sideKey);
    if (side.reflectTurns > 0) {
      side.reflectTurns -= 1;
      if (side.reflectTurns === 0) {
        pushMessage(state, events, `${sideKey === 'player' ? "Your team's" : "Foe's"} Reflect wore off!`);
      }
    }
    if (side.lightScreenTurns > 0) {
      side.lightScreenTurns -= 1;
      if (side.lightScreenTurns === 0) {
        pushMessage(state, events, `${sideKey === 'player' ? "Your team's" : "Foe's"} Light Screen wore off!`);
      }
    }
    if (side.safeguardTurns > 0) {
      side.safeguardTurns -= 1;
      if (side.safeguardTurns === 0) {
        pushMessage(state, events, `${sideKey === 'player' ? "Your team's" : "Foe's"} Safeguard wore off!`);
      }
    }
    if (side.mistTurns > 0) {
      side.mistTurns -= 1;
    }

    for (const vols of side.volatiles) {
      delete vols.protect;
      delete vols.endure;
      delete vols.flinch;
      delete vols.tookDamageThisTurn;
      delete vols.helping_hand;
    }
  }

  handleFaints(state, events, data, rng);
}

/**
 * Initializes a pure Gen 3 battle state from config and playerParty,
 * emitting initial send_out events and entry abilities.
 */
export function createBattleState(
  config: BattleConfig,
  playerParty: PokemonInstance[],
  data: BattleDataProvider,
  rng: Rng = defaultRng,
): BattleStepResult {
  const clonedPlayerParty = playerParty.map(clonePokemonInstance);
  const clonedEnemyParty = config.enemyParty.map(clonePokemonInstance);

  const desiredSlots = config.type === 'double' ? 2 : 1;
  const playerActive = getFirstAliveIndices(clonedPlayerParty, desiredSlots);
  const enemyActive = getFirstAliveIndices(clonedEnemyParty, desiredSlots);

  const initialWeather = config.weather ?? 'none';

  const state: BattleState = {
    config: {
      ...config,
      enemyParty: clonedEnemyParty,
    },
    turn: 0,
    phase: 'command',
    player: {
      activeIndices: playerActive,
      party: clonedPlayerParty,
      statStages: playerActive.map(() => createDefaultStatStages()),
      volatiles: playerActive.map(() => ({})),
      reflectTurns: 0,
      lightScreenTurns: 0,
      safeguardTurns: 0,
      mistTurns: 0,
      spikesLayers: 0,
    },
    enemy: {
      activeIndices: enemyActive,
      party: clonedEnemyParty,
      statStages: enemyActive.map(() => createDefaultStatStages()),
      volatiles: enemyActive.map(() => ({})),
      reflectTurns: 0,
      lightScreenTurns: 0,
      safeguardTurns: 0,
      mistTurns: 0,
      spikesLayers: 0,
      itemsUsed: [],
    },
    weather: initialWeather,
    weatherTurns: initialWeather === 'none' ? 0 : -1,
    escapeAttempts: 0,
    outcome: 'ongoing',
    participants: [...playerActive],
    log: [],
  };

  const events: BattleEvent[] = [];

  if (!isSideAlive(state.player)) {
    state.outcome = 'player_lose';
    state.phase = 'ended';
    events.push({ type: 'battle_end', outcome: 'player_lose' });
    return { state, events };
  }

  if (!isSideAlive(state.enemy)) {
    state.outcome = 'player_win';
    state.phase = 'ended';
    events.push({ type: 'battle_end', outcome: 'player_win' });
    return { state, events };
  }

  // Emit enemy appearance / send-outs
  if (config.type === 'wild' || config.type === 'tutorial') {
    const wildMon = state.enemy.party[enemyActive[0]];
    const wildName = wildMon.nickname || data.getSpecies(wildMon.speciesId).name;
    pushMessage(state, events, `A wild ${wildName} appeared!`);
    events.push({
      type: 'send_out',
      side: 'enemy',
      partyIndex: enemyActive[0],
      speciesId: wildMon.speciesId,
      nickname: wildName,
      level: wildMon.level,
    });
  } else {
    const trainer = config.trainer;
    if (trainer) {
      pushMessage(
        state,
        events,
        `${trainer.trainerClass} ${trainer.name} would like to battle!`,
      );
    }
    for (const enemyIdx of enemyActive) {
      const mon = state.enemy.party[enemyIdx];
      const nickname = mon.nickname || data.getSpecies(mon.speciesId).name;
      if (trainer) {
        pushMessage(
          state,
          events,
          `${trainer.trainerClass} ${trainer.name} sent out ${nickname}!`,
        );
      }
      events.push({
        type: 'send_out',
        side: 'enemy',
        partyIndex: enemyIdx,
        speciesId: mon.speciesId,
        nickname,
        level: mon.level,
      });
    }
  }

  // Emit player send-outs
  for (const pIdx of playerActive) {
    const mon = state.player.party[pIdx];
    const nickname = mon.nickname || data.getSpecies(mon.speciesId).name;
    pushMessage(state, events, `Go! ${nickname}!`);
    events.push({
      type: 'send_out',
      side: 'player',
      partyIndex: pIdx,
      speciesId: mon.speciesId,
      nickname,
      level: mon.level,
    });
  }

  // Trigger initial entry abilities (Weather, Intimidate, Trace, Air Lock/Cloud Nine)
  triggerAllActiveEntryAbilities(state, events, data, rng);

  return { state, events };
}

interface QueuedTurnAction {
  sideKey: BattleSideKey;
  slot: number;
  actorPartyIndex: number;
  action: BattleAction;
  priority: number;
  speed: number;
  quickClawProc: boolean;
}

function resolveActionPriority(
  state: BattleState,
  sideKey: BattleSideKey,
  slot: number,
  action: BattleAction,
  data: BattleDataProvider,
  rng: Rng,
): QueuedTurnAction {
  const side = getSide(state, sideKey);
  const actorPartyIndex = side.activeIndices[slot];
  const mon = side.party[actorPartyIndex];
  const effectiveWeather = getEffectiveWeather(state);
  const speed = mon
    ? getEffectiveSpeed(
        mon,
        side.statStages[slot],
        getEffectiveAbility(side, slot),
        effectiveWeather,
      )
    : 0;

  if (action.type === 'run') {
    return {
      sideKey,
      slot,
      actorPartyIndex,
      action,
      priority: 7,
      speed,
      quickClawProc: false,
    };
  }
  if (action.type === 'switch' || action.type === 'item') {
    return {
      sideKey,
      slot,
      actorPartyIndex,
      action,
      priority: 6,
      speed,
      quickClawProc: false,
    };
  }

  // Fight action priority
  let priority = 0;
  if (mon) {
    const chargingMoveId = side.volatiles[slot]?.chargingMove;
    const moveSlot = mon.moves[action.moveIndex];
    const move =
      typeof chargingMoveId === 'string'
        ? data.getMove(chargingMoveId)
        : moveSlot && moveSlot.pp > 0
          ? data.getMove(moveSlot.moveId)
          : STRUGGLE_MOVE;

    priority = move.priority;
    if (priority === 0 && move.effect.kind === 'priority') {
      priority = 1;
    }
  }

  const quickClawProc =
    mon?.heldItemId === 'quick_claw' ? rng.chance(0.2) : false;

  return {
    sideKey,
    slot,
    actorPartyIndex,
    action,
    priority,
    speed,
    quickClawProc,
  };
}

function hasAvailableBenchPlayer(state: BattleState): boolean {
  return state.player.party.some(
    (mon, idx) =>
      mon.currentHp > 0 &&
      !mon.isEgg &&
      !state.player.activeIndices.includes(idx),
  );
}

/**
 * Executes a single full battle turn purely and deterministically.
 */
export function executeTurn(
  prevState: BattleState,
  playerAction: BattleAction,
  data: BattleDataProvider,
  rng: Rng = defaultRng,
  trainerActionOverride?: BattleAction,
  playerPartnerAction?: BattleAction,
): BattleStepResult {
  const state = cloneBattleState(prevState);
  const events: BattleEvent[] = [];

  if (state.phase === 'ended') {
    return { state, events };
  }

  if (state.phase === 'forced_switch') {
    if (playerAction.type === 'switch') {
      return applyForcedSwitch(state, playerAction.partyIndex, data, rng);
    }
    return { state, events };
  }

  // Reject illegal Run from Trainer battle without consuming turn
  if (playerAction.type === 'run' && (!state.config.canRun || state.config.type === 'trainer')) {
    events.push({ type: 'run_attempt', success: false });
    pushMessage(state, events, "No! There's no running from a TRAINER battle!");
    return { state, events };
  }

  state.turn += 1;
  state.phase = 'executing';

  // Build actions for active player slots and enemy slots
  const queued: QueuedTurnAction[] = [];

  const alivePlayerSlots = getAliveActiveSlots(state.player);
  const rawPrimarySlot =
    playerAction.type === 'fight' ||
    playerAction.type === 'switch' ||
    playerAction.type === 'item'
      ? Math.max(
          0,
          Math.min(
            state.player.activeIndices.length - 1,
            playerAction.actorIndex ?? (alivePlayerSlots[0] ?? 0),
          ),
        )
      : (alivePlayerSlots[0] ?? 0);
  const primaryPlayerSlot = alivePlayerSlots.includes(rawPrimarySlot)
    ? rawPrimarySlot
    : (alivePlayerSlots[0] ?? rawPrimarySlot);

  queued.push(
    resolveActionPriority(state, 'player', primaryPlayerSlot, playerAction, data, rng),
  );

  // If double battle has a second alive player slot, use playerPartnerAction or auto-select its move
  if (
    state.player.activeIndices.length > 1 &&
    playerAction.type !== 'run' &&
    (playerAction.type !== 'item' || playerPartnerAction !== undefined)
  ) {
    for (const slot of alivePlayerSlots) {
      if (slot === primaryPlayerSlot) continue;
      const partnerAction = playerPartnerAction
        ? playerPartnerAction.type === 'fight' ||
          playerPartnerAction.type === 'switch' ||
          playerPartnerAction.type === 'item'
          ? { ...playerPartnerAction, actorIndex: slot }
          : playerPartnerAction
        : chooseTrainerAction(state, data, rng, slot, 'player');
      queued.push(
        resolveActionPriority(state, 'player', slot, partnerAction, data, rng),
      );
    }
  }

  for (const enemySlot of getAliveActiveSlots(state.enemy)) {
    const enemyAction =
      enemySlot === 0 && trainerActionOverride
        ? trainerActionOverride
        : chooseTrainerAction(state, data, rng, enemySlot, 'enemy');
    queued.push(
      resolveActionPriority(state, 'enemy', enemySlot, enemyAction, data, rng),
    );
  }

  // Sort by Priority desc -> Quick Claw -> Speed desc -> coin flip
  queued.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.quickClawProc !== b.quickClawProc) return a.quickClawProc ? -1 : 1;
    if (b.speed !== a.speed) return b.speed - a.speed;
    return rng.chance(0.5) ? -1 : 1;
  });

  // Execute each action sequentially
  for (const item of queued) {
    if (isBattleEnded(state)) break;

    const side = getSide(state, item.sideKey);
    const activePartyIdx = side.activeIndices[item.slot];
    const actor = side.party[activePartyIdx];

    if (item.action.type === 'run') {
      state.escapeAttempts += 1;
      const enemySlot = getAliveActiveSlots(state.enemy)[0] ?? 0;
      const enemyMon = state.enemy.party[state.enemy.activeIndices[enemySlot]];
      const effectiveWeather = getEffectiveWeather(state);

      const playerSpeed = actor
        ? getEffectiveSpeed(
            actor,
            side.statStages[item.slot],
            getEffectiveAbility(side, item.slot),
            effectiveWeather,
          )
        : 1;
      const enemySpeed = enemyMon
        ? getEffectiveSpeed(
            enemyMon,
            state.enemy.statStages[enemySlot],
            getEffectiveAbility(state.enemy, enemySlot),
            effectiveWeather,
          )
        : 1;

      const actorAbility = actor ? getEffectiveAbility(side, item.slot) : undefined;
      const guaranteedRun =
        actorAbility === 'run_away' ||
        actor?.heldItemId === 'smoke_ball' ||
        playerSpeed >= enemySpeed;

      const f =
        Math.floor((playerSpeed * 128) / Math.max(1, enemySpeed)) +
        30 * state.escapeAttempts;
      const escaped = guaranteedRun || f >= 256 || rng.int(0, 255) < f;

      events.push({ type: 'run_attempt', success: escaped });
      if (escaped) {
        events.push({ type: 'sfx', sfx: 'run' });
        pushMessage(state, events, 'Got away safely!');
        state.outcome = 'fled';
        state.phase = 'ended';
        events.push({ type: 'battle_end', outcome: 'fled' });
        return { state, events };
      }

      pushMessage(state, events, "Can't escape!");
      continue;
    }

    if (item.action.type === 'item') {
      executeItemAction({
        state,
        events,
        sideKey: item.sideKey,
        itemId: item.action.itemId,
        targetPartyIndex: item.action.targetPartyIndex,
        data,
        rng,
      });
      if (isBattleEnded(state)) {
        return { state, events };
      }
      continue;
    }

    if (item.action.type === 'switch') {
      const targetIdx = item.action.partyIndex;
      if (
        targetIdx >= 0 &&
        targetIdx < side.party.length &&
        side.party[targetIdx].currentHp > 0 &&
        !side.activeIndices.includes(targetIdx)
      ) {
        switchInSlot({
          state,
          events,
          sideKey: item.sideKey,
          slot: item.slot,
          newPartyIndex: targetIdx,
          data,
        });
        handleFaints(state, events, data, rng);
      }
      continue;
    }

    // Fight action
    if (
      activePartyIdx !== item.actorPartyIndex ||
      !actor ||
      actor.currentHp <= 0
    ) {
      continue;
    }

    executeSingleMove({
      state,
      events,
      attackerSideKey: item.sideKey,
      attackerSlot: item.slot,
      requestedMoveIndex: item.action.moveIndex,
      requestedTargetSlot: item.action.targetIndex,
      data,
      rng,
    });

    handleFaints(state, events, data, rng);
    if (isBattleEnded(state)) {
      return { state, events };
    }
  }

  // End-of-turn weather, status ticks, Leech Seed, Shed Skin, Screens
  if (!isBattleEnded(state)) {
    executeEndOfTurnResiduals(state, events, data, rng);
  }

  if (isBattleEnded(state)) {
    return { state, events };
  }

  // Check if any active player slot fainted and needs a forced switch
  const hasFaintedActivePlayer = state.player.activeIndices.some((idx) => {
    const mon = state.player.party[idx];
    return !mon || mon.currentHp <= 0;
  });

  if (hasFaintedActivePlayer && isSideAlive(state.player) && hasAvailableBenchPlayer(state)) {
    state.phase = 'forced_switch';
    pushMessage(state, events, 'Choose next Pokémon.');
  } else {
    state.phase = 'command';
  }

  return { state, events };
}

/**
 * Switches in `partyIndex` to replace a fainted active player Pokémon
 * while `state.phase === 'forced_switch'`.
 */
export function applyForcedSwitch(
  prevState: BattleState,
  partyIndex: number,
  data: BattleDataProvider,
  rng: Rng = defaultRng,
): BattleStepResult {
  const state = cloneBattleState(prevState);
  const events: BattleEvent[] = [];

  if (state.phase === 'ended') {
    return { state, events };
  }

  const candidate = state.player.party[partyIndex];
  if (
    !candidate ||
    candidate.currentHp <= 0 ||
    candidate.isEgg ||
    state.player.activeIndices.includes(partyIndex)
  ) {
    pushMessage(state, events, 'Invalid Pokémon selection.');
    return { state, events };
  }

  let faintedSlot = state.player.activeIndices.findIndex((idx) => {
    const mon = state.player.party[idx];
    return !mon || mon.currentHp <= 0;
  });
  if (faintedSlot < 0) {
    faintedSlot = 0;
  }

  switchInSlot({
    state,
    events,
    sideKey: 'player',
    slot: faintedSlot,
    newPartyIndex: partyIndex,
    data,
  });

  handleFaints(state, events, data, rng);

  if (isBattleEnded(state)) {
    return { state, events };
  }

  const stillNeedsSwitch = state.player.activeIndices.some((idx) => {
    const mon = state.player.party[idx];
    return !mon || mon.currentHp <= 0;
  });
  state.phase =
    stillNeedsSwitch && isSideAlive(state.player) && hasAvailableBenchPlayer(state)
      ? 'forced_switch'
      : 'command';

  return { state, events };
}
