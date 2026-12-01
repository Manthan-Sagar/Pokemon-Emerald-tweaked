import type {
  Direction,
  GrowthRate,
  MoveData,
  MoveSlot,
  NatureId,
  PlayerGender,
  PlayerSaveState,
  PokemonGender,
  PokemonInstance,
  SpeciesData,
  StarterId,
  StatBlock,
  StatKey,
} from '../types';
import { defaultRng, type Rng } from './rng';

export const SAVE_VERSION = 1;
export const MAX_PARTY_SIZE = 6;
export const DEFAULT_PC_BOX_COUNT = 8;
export const DEFAULT_PC_BOX_CAPACITY = 30;
export const MAX_ITEM_QUANTITY = 999;

export interface NatureModifier {
  up: Exclude<StatKey, 'hp'> | null;
  down: Exclude<StatKey, 'hp'> | null;
}

/** Authentic Gen 3 stat modifier lookup for all 25 Natures. */
export const NATURE_MODIFIERS: Record<NatureId, NatureModifier> = {
  hardy: { up: null, down: null },
  lonely: { up: 'atk', down: 'def' },
  brave: { up: 'atk', down: 'spe' },
  adamant: { up: 'atk', down: 'spa' },
  naughty: { up: 'atk', down: 'spd' },
  bold: { up: 'def', down: 'atk' },
  docile: { up: null, down: null },
  relaxed: { up: 'def', down: 'spe' },
  impish: { up: 'def', down: 'spa' },
  lax: { up: 'def', down: 'spd' },
  timid: { up: 'spe', down: 'atk' },
  hasty: { up: 'spe', down: 'def' },
  serious: { up: null, down: null },
  jolly: { up: 'spe', down: 'spa' },
  naive: { up: 'spe', down: 'spd' },
  modest: { up: 'spa', down: 'atk' },
  mild: { up: 'spa', down: 'def' },
  quiet: { up: 'spa', down: 'spe' },
  bashful: { up: null, down: null },
  rash: { up: 'spa', down: 'spd' },
  calm: { up: 'spd', down: 'atk' },
  gentle: { up: 'spd', down: 'def' },
  sassy: { up: 'spd', down: 'spe' },
  careful: { up: 'spd', down: 'spa' },
  quirky: { up: null, down: null },
};

export const ALL_NATURES: readonly NatureId[] = Object.keys(
  NATURE_MODIFIERS,
) as NatureId[];

/** Returns 1.1, 0.9, or 1.0 depending on the nature's effect on the given stat. */
export function getNatureMultiplier(nature: NatureId, stat: StatKey): number {
  if (stat === 'hp') return 1;
  const mod = NATURE_MODIFIERS[nature];
  if (mod.up === stat) return 1.1;
  if (mod.down === stat) return 0.9;
  return 1;
}

/** Calculates a single Gen 3 stat value from base, IV, EV, level, and nature. */
export function calculateStat(params: {
  base: number;
  iv: number;
  ev: number;
  level: number;
  natureMultiplier: number;
  isHp: boolean;
  isShedinja?: boolean;
}): number {
  const { base, iv, ev, level, natureMultiplier, isHp, isShedinja } = params;
  if (isHp && (isShedinja || base === 1)) {
    return 1;
  }
  const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  if (isHp) {
    return core + level + 10;
  }
  return Math.floor((core + 5) * natureMultiplier);
}

/** Computes all six stats for a Pokémon at the given level and nature. */
export function calculateAllStats(
  baseStats: StatBlock,
  ivs: StatBlock,
  evs: StatBlock,
  level: number,
  nature: NatureId,
  speciesId?: string,
): StatBlock {
  const isShedinja = speciesId === 'shedinja';
  return {
    hp: calculateStat({
      base: baseStats.hp,
      iv: ivs.hp,
      ev: evs.hp,
      level,
      natureMultiplier: 1,
      isHp: true,
      isShedinja,
    }),
    atk: calculateStat({
      base: baseStats.atk,
      iv: ivs.atk,
      ev: evs.atk,
      level,
      natureMultiplier: getNatureMultiplier(nature, 'atk'),
      isHp: false,
    }),
    def: calculateStat({
      base: baseStats.def,
      iv: ivs.def,
      ev: evs.def,
      level,
      natureMultiplier: getNatureMultiplier(nature, 'def'),
      isHp: false,
    }),
    spa: calculateStat({
      base: baseStats.spa,
      iv: ivs.spa,
      ev: evs.spa,
      level,
      natureMultiplier: getNatureMultiplier(nature, 'spa'),
      isHp: false,
    }),
    spd: calculateStat({
      base: baseStats.spd,
      iv: ivs.spd,
      ev: evs.spd,
      level,
      natureMultiplier: getNatureMultiplier(nature, 'spd'),
      isHp: false,
    }),
    spe: calculateStat({
      base: baseStats.spe,
      iv: ivs.spe,
      ev: evs.spe,
      level,
      natureMultiplier: getNatureMultiplier(nature, 'spe'),
      isHp: false,
    }),
  };
}

/** Recomputes a Pokémon instance's stats in-place and clamps currentHp to max HP. */
export function recomputePokemonStats(
  pokemon: PokemonInstance,
  species: SpeciesData,
): void {
  const previousMaxHp = pokemon.stats.hp;
  const nextStats = calculateAllStats(
    species.baseStats,
    pokemon.ivs,
    pokemon.evs,
    pokemon.level,
    pokemon.nature,
    species.id,
  );
  const hpGain = Math.max(0, nextStats.hp - previousMaxHp);
  pokemon.stats = nextStats;
  if (pokemon.currentHp > 0) {
    pokemon.currentHp = Math.min(nextStats.hp, pokemon.currentHp + hpGain);
  }
}

/** Exact Gen 3 total experience threshold required to reach `level` (1..100). */
export function expForLevel(growthRate: GrowthRate, level: number): number {
  const n = Math.max(1, Math.min(100, Math.floor(level)));
  if (n <= 1) return 0;

  const n3 = n * n * n;
  switch (growthRate) {
    case 'fast':
      return Math.floor((4 * n3) / 5);
    case 'medium_fast':
      return n3;
    case 'medium_slow':
      return Math.floor((6 * n3) / 5) - 15 * n * n + 100 * n - 140;
    case 'slow':
      return Math.floor((5 * n3) / 4);
    case 'erratic':
      if (n < 50) return Math.floor((n3 * (100 - n)) / 50);
      if (n < 68) return Math.floor((n3 * (150 - n)) / 100);
      if (n < 98) return Math.floor((n3 * Math.floor((1911 - 10 * n) / 3)) / 500);
      return Math.floor((n3 * (160 - n)) / 100);
    case 'fluctuating':
      if (n < 15) return Math.floor(n3 * ((Math.floor((n + 1) / 3) + 24) / 50));
      if (n < 36) return Math.floor(n3 * ((n + 14) / 50));
      return Math.floor(n3 * ((Math.floor(n / 2) + 32) / 50));
  }
}

/** Resolves the current level (1..100) for a given total EXP amount. */
export function levelForExp(growthRate: GrowthRate, exp: number): number {
  let level = 1;
  for (let candidate = 2; candidate <= 100; candidate++) {
    if (exp >= expForLevel(growthRate, candidate)) {
      level = candidate;
    } else {
      break;
    }
  }
  return level;
}

export interface CreateNewGameOptions {
  name?: string;
  gender?: PlayerGender;
  starterId?: StarterId | null;
  startMapId?: string;
  startX?: number;
  startY?: number;
  startFacing?: Direction;
  rng?: Rng;
}

/** Creates a fresh, valid PlayerSaveState ready for a new Emerald playthrough. */
export function createNewGameState(
  options: CreateNewGameOptions = {},
): PlayerSaveState {
  const gender: PlayerGender = options.gender ?? 'boy';
  const defaultName = gender === 'girl' ? 'MAY' : 'BRENDAN';
  const rng = options.rng ?? defaultRng;
  const startMapId = options.startMapId ?? 'littleroot_player_house_2f';
  const startX = options.startX ?? 3;
  const startY = options.startY ?? 4;
  const startFacing: Direction = options.startFacing ?? 'down';

  return {
    version: SAVE_VERSION,
    name: options.name ?? defaultName,
    gender,
    trainerId: rng.int(0, 65535),
    mapId: startMapId,
    x: startX,
    y: startY,
    facing: startFacing,
    money: 3000,
    badges: [],
    party: [],
    pcBoxes: Array.from({ length: DEFAULT_PC_BOX_COUNT }, () => []),
    bag: {},
    pokedexSeen: [],
    pokedexCaught: [],
    flags: {},
    defeatedTrainers: [],
    starterId: options.starterId ?? null,
    rivalStarterId: null,
    playTimeSeconds: 0,
    options: {
      textSpeed: 'medium',
      battleScene: true,
      battleStyle: 'shift',
      soundMode: 'stereo',
      muted: false,
      volume: 0.7,
    },
    repelSteps: 0,
    lastHeal: {
      mapId: 'littleroot_town',
      x: 5,
      y: 8,
      facing: 'down',
    },
    registeredKeyItemId: null,
    stepCount: 0,
  };
}

/** Records a species as seen in the Pokédex without duplicates. Returns true if newly added. */
export function recordPokedexSeen(
  state: PlayerSaveState,
  speciesId: string,
): boolean {
  if (state.pokedexSeen.includes(speciesId)) {
    return false;
  }
  state.pokedexSeen.push(speciesId);
  return true;
}

/** Records a species as caught (and seen) without duplicates. Returns true if newly caught. */
export function recordPokedexCaught(
  state: PlayerSaveState,
  speciesId: string,
): boolean {
  recordPokedexSeen(state, speciesId);
  if (state.pokedexCaught.includes(speciesId)) {
    return false;
  }
  state.pokedexCaught.push(speciesId);
  return true;
}

/**
 * Adds a Pokémon to the player's party (up to 6), or overflows into the first open PC box.
 * Automatically updates Pokédex seen & caught entries.
 */
export function addPokemonToPartyOrPC(
  state: PlayerSaveState,
  pokemon: PokemonInstance,
  maxBoxCapacity: number = DEFAULT_PC_BOX_CAPACITY,
): { destination: 'party' | 'pc' | 'full'; boxIndex?: number } {
  if (!pokemon.isEgg) {
    recordPokedexCaught(state, pokemon.speciesId);
  }

  if (state.party.length < MAX_PARTY_SIZE) {
    state.party.push(pokemon);
    return { destination: 'party' };
  }

  for (let i = 0; i < state.pcBoxes.length; i++) {
    if (state.pcBoxes[i].length < maxBoxCapacity) {
      state.pcBoxes[i].push(pokemon);
      return { destination: 'pc', boxIndex: i };
    }
  }

  return { destination: 'full' };
}

/** Fully restores HP, status conditions, and move PP for a single Pokémon. */
export function healPokemon(pokemon: PokemonInstance): void {
  pokemon.currentHp = pokemon.stats.hp;
  pokemon.status = 'none';
  delete pokemon.sleepTurns;
  delete pokemon.toxicCounter;
  for (const move of pokemon.moves) {
    move.pp = move.maxPp;
  }
}

/** Fully heals all Pokémon currently in the player's party. */
export function healParty(state: PlayerSaveState): void {
  for (const member of state.party) {
    healPokemon(member);
  }
}

/** Returns the current quantity of `itemId` in the player's bag. */
export function getItemCount(state: PlayerSaveState, itemId: string): number {
  return state.bag[itemId] ?? 0;
}

/** Adds `quantity` of `itemId` to the bag (clamped to MAX_ITEM_QUANTITY) and returns the new total. */
export function addItem(
  state: PlayerSaveState,
  itemId: string,
  quantity: number = 1,
): number {
  if (quantity <= 0) return getItemCount(state, itemId);
  const nextQty = Math.min(MAX_ITEM_QUANTITY, getItemCount(state, itemId) + Math.floor(quantity));
  state.bag[itemId] = nextQty;
  return nextQty;
}

/** Consumes `quantity` of `itemId` from the bag if available; returns false if insufficient. */
export function consumeItem(
  state: PlayerSaveState,
  itemId: string,
  quantity: number = 1,
): boolean {
  if (quantity <= 0) return true;
  const amount = Math.floor(quantity);
  const current = getItemCount(state, itemId);
  if (current < amount) {
    return false;
  }
  const remaining = current - amount;
  if (remaining <= 0) {
    delete state.bag[itemId];
  } else {
    state.bag[itemId] = remaining;
  }
  return true;
}

export interface CreatePokemonOptions {
  species: SpeciesData;
  level: number;
  rng?: Rng;
  nature?: NatureId;
  ivs?: Partial<StatBlock>;
  evs?: Partial<StatBlock>;
  ability?: SpeciesData['abilities'][number];
  gender?: PokemonGender;
  shiny?: boolean;
  nickname?: string;
  moves?: string[];
  moveDataById?: Record<string, Pick<MoveData, 'pp'>>;
  heldItemId?: string | null;
  friendship?: number;
  metLocation?: string;
  pokeballId?: string;
  otName?: string;
  otId?: number;
}

let nextUidCounter = 1;

function rollGender(genderRatio: number, rng: Rng): PokemonGender {
  if (genderRatio < 0) return 'genderless';
  if (genderRatio <= 0) return 'male';
  if (genderRatio >= 100) return 'female';
  return rng.next() * 100 < genderRatio ? 'female' : 'male';
}

/** Instantiates a complete, stat-computed Pokémon instance from static species data. */
export function createPokemonInstance(
  options: CreatePokemonOptions,
): PokemonInstance {
  const rng = options.rng ?? defaultRng;
  const level = Math.max(1, Math.min(100, Math.floor(options.level)));
  const { species } = options;

  const nature = options.nature ?? rng.pick(ALL_NATURES);
  const ivs: StatBlock = {
    hp: options.ivs?.hp ?? rng.int(0, 31),
    atk: options.ivs?.atk ?? rng.int(0, 31),
    def: options.ivs?.def ?? rng.int(0, 31),
    spa: options.ivs?.spa ?? rng.int(0, 31),
    spd: options.ivs?.spd ?? rng.int(0, 31),
    spe: options.ivs?.spe ?? rng.int(0, 31),
  };
  const evs: StatBlock = {
    hp: options.evs?.hp ?? 0,
    atk: options.evs?.atk ?? 0,
    def: options.evs?.def ?? 0,
    spa: options.evs?.spa ?? 0,
    spd: options.evs?.spd ?? 0,
    spe: options.evs?.spe ?? 0,
  };

  const ability =
    options.ability ??
    (species.abilities.length > 1
      ? rng.pick(species.abilities)
      : species.abilities[0]);

  const gender = options.gender ?? rollGender(species.genderRatio, rng);
  const shiny = options.shiny ?? rng.int(0, 8191) === 0;
  const personalityValue = rng.int(0, 0x7fffffff);

  const learnedIds =
    options.moves && options.moves.length > 0
      ? options.moves.slice(0, 4)
      : species.learnset
          .filter((entry) => entry.level <= level)
          .map((entry) => entry.moveId)
          .filter((moveId, idx, arr) => arr.indexOf(moveId) === idx)
          .slice(-4);

  const moves: MoveSlot[] = learnedIds.map((moveId) => {
    const pp = options.moveDataById?.[moveId]?.pp ?? 20;
    return { moveId, pp, maxPp: pp, ppUps: 0 };
  });

  const stats = calculateAllStats(
    species.baseStats,
    ivs,
    evs,
    level,
    nature,
    species.id,
  );

  const uid = `${species.id}_${Date.now().toString(36)}_${(nextUidCounter++).toString(36)}_${rng.int(1000, 9999)}`;

  return {
    uid,
    speciesId: species.id,
    nickname: options.nickname,
    level,
    exp: expForLevel(species.growthRate, level),
    nature,
    ability,
    gender,
    shiny,
    ivs,
    evs,
    stats,
    currentHp: stats.hp,
    status: 'none',
    moves,
    heldItemId: options.heldItemId ?? null,
    friendship: options.friendship ?? 70,
    metLocation: options.metLocation ?? 'Hoenn',
    metLevel: level,
    pokeballId: options.pokeballId ?? 'poke_ball',
    otName: options.otName ?? 'BRENDAN',
    otId: options.otId ?? 12345,
    personalityValue,
  };
}

export const DEFAULT_EGG_STEPS = 200;

export interface CreateEggOptions extends Omit<CreatePokemonOptions, 'level' | 'nickname'> {
  eggSteps?: number;
}

export interface HatchedEggInfo {
  partyIndex: number;
  speciesId: string;
  name: string;
}

/** Creates an unhatched Pokémon Egg instance at Lv. 5 with a step hatch counter. */
export function createEggInstance(options: CreateEggOptions): PokemonInstance {
  const egg = createPokemonInstance({
    ...options,
    level: 5,
    nickname: 'EGG',
  });
  egg.isEgg = true;
  egg.eggStepsRemaining = Math.max(1, Math.floor(options.eggSteps ?? DEFAULT_EGG_STEPS));
  return egg;
}

/**
 * Advances step counters for all Eggs in `state.party`.
 * Any Egg reaching 0 steps hatches immediately and is registered in the Pokédex.
 */
export function advancePartyEggs(
  state: PlayerSaveState,
  steps: number = 1,
): HatchedEggInfo[] {
  const stepDelta = Math.max(0, Math.floor(steps));
  if (stepDelta <= 0) return [];
  const hatched: HatchedEggInfo[] = [];

  for (let i = 0; i < state.party.length; i++) {
    const mon = state.party[i];
    if (!mon.isEgg) continue;
    const remaining = Math.max(0, (mon.eggStepsRemaining ?? 1) - stepDelta);
    if (remaining <= 0) {
      mon.isEgg = false;
      delete mon.eggStepsRemaining;
      if (mon.nickname === 'EGG') {
        delete mon.nickname;
      }
      recordPokedexCaught(state, mon.speciesId);
      hatched.push({
        partyIndex: i,
        speciesId: mon.speciesId,
        name: mon.speciesId.toUpperCase(),
      });
    } else {
      mon.eggStepsRemaining = remaining;
    }
  }

  return hatched;
}
