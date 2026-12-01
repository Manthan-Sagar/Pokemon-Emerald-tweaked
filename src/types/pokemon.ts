/**
 * Core Pokémon species, moves, items, and live instance contracts
 * following authentic Gen 3 (Pokémon Emerald) mechanics.
 */

/** All 17 Pokémon types present in Generation III. */
export type PokemonType =
  | 'normal'
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'bug'
  | 'rock'
  | 'ghost'
  | 'dragon'
  | 'dark'
  | 'steel';

/** Gen 3 move damage category (determined by move type for damaging moves). */
export type MoveCategory = 'physical' | 'special' | 'status';

/** Six core Pokémon stats used for base stats, IVs, EVs, and calculated stats. */
export interface StatBlock {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/** Union of stat keys in a StatBlock. */
export type StatKey = keyof StatBlock;

/** All seven battle stats that can undergo stage modifications (-6 to +6). */
export type BattleStatKey = 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'acc' | 'eva';

/** Current in-battle stat stage multipliers (-6 to +6 inclusive). */
export type StatStages = Record<BattleStatKey, number>;

/** All 25 Pokémon natures in Generation III. */
export type NatureId =
  | 'hardy'
  | 'lonely'
  | 'brave'
  | 'adamant'
  | 'naughty'
  | 'bold'
  | 'docile'
  | 'relaxed'
  | 'impish'
  | 'lax'
  | 'timid'
  | 'hasty'
  | 'serious'
  | 'jolly'
  | 'naive'
  | 'modest'
  | 'mild'
  | 'quiet'
  | 'bashful'
  | 'rash'
  | 'calm'
  | 'gentle'
  | 'sassy'
  | 'careful'
  | 'quirky';

/** All 76 Generation III abilities. */
export type AbilityId =
  | 'stench'
  | 'drizzle'
  | 'speed_boost'
  | 'battle_armor'
  | 'sturdy'
  | 'damp'
  | 'limber'
  | 'sand_veil'
  | 'static'
  | 'volt_absorb'
  | 'water_absorb'
  | 'oblivious'
  | 'cloud_nine'
  | 'compound_eyes'
  | 'insomnia'
  | 'color_change'
  | 'immunity'
  | 'flash_fire'
  | 'shield_dust'
  | 'own_tempo'
  | 'suction_cups'
  | 'intimidate'
  | 'shadow_tag'
  | 'rough_skin'
  | 'wonder_guard'
  | 'levitate'
  | 'effect_spore'
  | 'synchronize'
  | 'clear_body'
  | 'natural_cure'
  | 'lightning_rod'
  | 'serene_grace'
  | 'swift_swim'
  | 'chlorophyll'
  | 'illuminate'
  | 'trace'
  | 'huge_power'
  | 'poison_point'
  | 'inner_focus'
  | 'magma_armor'
  | 'water_veil'
  | 'magnet_pull'
  | 'soundproof'
  | 'rain_dish'
  | 'sand_stream'
  | 'pressure'
  | 'thick_fat'
  | 'early_bird'
  | 'flame_body'
  | 'run_away'
  | 'keen_eye'
  | 'hyper_cutter'
  | 'pickup'
  | 'truant'
  | 'hustle'
  | 'cute_charm'
  | 'plus'
  | 'minus'
  | 'forecast'
  | 'sticky_hold'
  | 'shed_skin'
  | 'guts'
  | 'marvel_scale'
  | 'liquid_ooze'
  | 'overgrow'
  | 'blaze'
  | 'torrent'
  | 'swarm'
  | 'rock_head'
  | 'drought'
  | 'arena_trap'
  | 'vital_spirit'
  | 'white_smoke'
  | 'pure_power'
  | 'shell_armor'
  | 'air_lock';

/** Primary non-volatile status conditions persisting outside battle. */
export type StatusCondition =
  | 'none'
  | 'burn'
  | 'freeze'
  | 'paralysis'
  | 'poison'
  | 'bad_poison'
  | 'sleep';

/** Pokémon biological gender. */
export type PokemonGender = 'male' | 'female' | 'genderless';

/** Gen 3 experience curve formulas. */
export type GrowthRate =
  | 'erratic'
  | 'fast'
  | 'medium_fast'
  | 'medium_slow'
  | 'slow'
  | 'fluctuating';

/** Level-up move entry in a species learnset. */
export interface LearnsetEntry {
  level: number;
  moveId: string;
}

/** Supported Gen 3 evolution triggers. */
export type EvolutionMethod =
  | 'level'
  | 'stone'
  | 'trade'
  | 'friendship'
  | 'beauty'
  | 'shed'
  | 'level_atk_gt_def'
  | 'level_atk_lt_def'
  | 'level_atk_eq_def'
  | 'level_high_personality'
  | 'level_low_personality';

/** Evolution rule linking a species to its evolved form. */
export interface EvolutionRule {
  method: EvolutionMethod;
  targetSpeciesId: string;
  level?: number;
  itemId?: string;
  minFriendship?: number;
  condition?: string;
}

/** Color & silhouette metadata used by procedural pixel-art sprite renderers. */
export interface SpeciesVisualHint {
  primary: string;
  secondary: string;
  accent: string;
  bodyShape?: 'biped' | 'quadruped' | 'bird' | 'serpent' | 'fish' | 'bug' | 'blob' | 'winged' | 'humanoid';
  visualHint?: string;
}

/** Static species definition in the Hoenn / National Pokédex. */
export interface SpeciesData {
  id: string;
  /** National Pokédex number (e.g., 252 for Treecko, 384 for Rayquaza). */
  dexNumber: number;
  /** Optional Hoenn Pokédex number (1..202). */
  hoennDexNumber?: number;
  name: string;
  category?: string;
  types: [PokemonType] | [PokemonType, PokemonType];
  baseStats: StatBlock;
  catchRate: number;
  baseExp: number;
  evYield: Partial<StatBlock>;
  abilities: [AbilityId] | [AbilityId, AbilityId];
  growthRate: GrowthRate;
  /**
   * Percentage chance of being female (0..100), or -1 for genderless species.
   * Starters use 12.5 (87.5% male / 12.5% female).
   */
  genderRatio: number;
  learnset: LearnsetEntry[];
  /** Compatible TM/HM IDs or move IDs (e.g. 'tm39', 'hm01'). */
  tmCompatibility: string[];
  evolutions: EvolutionRule[];
  pokedexEntry: string;
  palette: SpeciesVisualHint;
}

/** Valid move targeting modes in single and double battles. */
export type MoveTarget =
  | 'single_enemy'
  | 'all_enemies'
  | 'self'
  | 'ally'
  | 'all_allies'
  | 'all_other'
  | 'all_field'
  | 'enemy_side'
  | 'ally_side'
  | 'random_enemy';

/** Optional Gen 3 move behavioral flags. */
export type MoveFlag =
  | 'contact'
  | 'sound'
  | 'punch'
  | 'bite'
  | 'high_crit'
  | 'never_miss'
  | 'ignores_protect'
  | 'magic_coat'
  | 'snatch';

/** Volatile in-battle statuses cleared on switch-out. */
export type VolatileStatus =
  | 'confusion'
  | 'flinch'
  | 'leech_seed'
  | 'focus_energy'
  | 'protect'
  | 'endure'
  | 'ingrain'
  | 'taunt'
  | 'encore'
  | 'yawn'
  | 'curse'
  | 'attract'
  | 'trapped'
  | 'recharging'
  | 'charging'
  | 'bide'
  | 'rollout'
  | 'fury_cutter';

/** Structured move effect payload executed by the pure battle engine. */
export type MoveEffect =
  | { kind: 'none' }
  | { kind: 'status'; status: Exclude<StatusCondition, 'none'> }
  | { kind: 'volatile'; volatile: VolatileStatus; turns?: number }
  | { kind: 'stat_change'; target: 'self' | 'enemy'; changes: Partial<StatStages> }
  | { kind: 'heal'; fraction: number }
  | { kind: 'drain'; fraction: number }
  | { kind: 'recoil'; fraction: number }
  | { kind: 'multi_hit'; min: number; max: number }
  | { kind: 'fixed_damage'; amount?: number; levelBased?: boolean }
  | { kind: 'ohko' }
  | { kind: 'weather'; weather: 'sun' | 'rain' | 'sandstorm' | 'hail' }
  | { kind: 'screen'; screen: 'reflect' | 'light_screen' | 'safeguard' | 'mist' }
  | { kind: 'hazard'; hazard: 'spikes' }
  | { kind: 'recharging' }
  | { kind: 'two_turn'; chargeMessage: string; semiInvulnerable?: 'fly' | 'dig' | 'dive' | 'bounce' }
  | { kind: 'force_switch' }
  | { kind: 'switch_self' }
  | { kind: 'high_crit' }
  | { kind: 'never_miss' }
  | { kind: 'priority' }
  | { kind: 'custom'; id: string; params?: Record<string, number | string | boolean> };

/** Static move definition. */
export interface MoveData {
  id: string;
  name: string;
  type: PokemonType;
  category: MoveCategory;
  /** Base power (0 for status or variable-power moves). */
  power: number;
  /** Accuracy percentage (1..100), or null for moves that bypass accuracy checks. */
  accuracy: number | null;
  pp: number;
  /** Move priority bracket (-7 to +5, standard = 0). */
  priority: number;
  target: MoveTarget;
  effect: MoveEffect;
  /** Secondary effect trigger chance (0..100). */
  secondaryChance: number;
  description: string;
  flags?: MoveFlag[];
  critStage?: number;
}

/** Gen 3 Bag pocket identifiers. */
export type ItemPocket = 'items' | 'pokeballs' | 'tms_hms' | 'berries' | 'key_items';

/** Structured item effect descriptor. */
export type ItemEffect =
  | { kind: 'none' }
  | { kind: 'heal_hp'; amount: number | 'full' }
  | { kind: 'heal_status'; status: Exclude<StatusCondition, 'none'> | 'all' }
  | { kind: 'heal_hp_status'; hp: number | 'full'; status: 'all' }
  | { kind: 'revive'; hpFraction: number }
  | { kind: 'restore_pp'; amount: number | 'full'; allMoves?: boolean }
  | { kind: 'pokeball'; catchMultiplier: number; ballType: string }
  | { kind: 'repel'; steps: number }
  | { kind: 'escape_rope' }
  | { kind: 'evolution_stone'; stoneId: string }
  | { kind: 'rare_candy' }
  | { kind: 'vitamin'; stat: StatKey; amount: number }
  | { kind: 'tm_hm'; tmId: string; moveId: string; isHm: boolean }
  | { kind: 'held_boost'; boostType: string; value: number }
  | { kind: 'key_item'; keyAction: string };

/** Static item definition. */
export interface ItemData {
  id: string;
  name: string;
  pocket: ItemPocket;
  price: number;
  sellPrice: number;
  description: string;
  effect: ItemEffect;
  usableInBattle?: boolean;
  usableInOverworld?: boolean;
  holdable?: boolean;
}

/** A move currently known by a Pokémon instance. */
export interface MoveSlot {
  moveId: string;
  pp: number;
  maxPp: number;
  ppUps: number;
}

/** Concrete, serializable Pokémon instance stored in party or PC boxes. */
export interface PokemonInstance {
  uid: string;
  speciesId: string;
  nickname?: string;
  level: number;
  exp: number;
  nature: NatureId;
  ability: AbilityId;
  gender: PokemonGender;
  shiny: boolean;
  ivs: StatBlock;
  evs: StatBlock;
  stats: StatBlock;
  currentHp: number;
  status: StatusCondition;
  sleepTurns?: number;
  toxicCounter?: number;
  moves: MoveSlot[];
  heldItemId?: string | null;
  friendship: number;
  metLocation: string;
  metLevel: number;
  pokeballId: string;
  otName: string;
  otId: number;
  isEgg?: boolean;
  eggStepsRemaining?: number;
  personalityValue?: number;
}
