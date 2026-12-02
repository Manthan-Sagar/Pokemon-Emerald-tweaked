import type {
  AbilityId,
  BattleStatKey,
  PokemonInstance,
  PokemonType,
  StatBlock,
  StatStages,
  StatusCondition,
} from './pokemon';
import type { AudioTrackId, SfxId } from './ui';

/** Battle encounter format. */
export type BattleType = 'wild' | 'trainer' | 'double' | 'tutorial';

/** Active weather condition in battle or overworld. */
export type WeatherType = 'none' | 'sun' | 'rain' | 'sandstorm' | 'hail';

/** Opponent trainer metadata supplied when starting a trainer battle. */
export interface TrainerBattleInfo {
  id: string;
  name: string;
  trainerClass: string;
  spriteKey: string;
  prizeMoney: number;
  introDialogue?: string[];
  defeatDialogue: string[];
  aiLevel?: 'basic' | 'smart' | 'boss';
  items?: string[];
}

/** Configuration required to initialize a battle. */
export interface BattleConfig {
  type: BattleType;
  enemyParty: PokemonInstance[];
  trainer?: TrainerBattleInfo;
  weather?: WeatherType;
  canRun: boolean;
  canCatch: boolean;
  bgKey: string;
  bgmKey: AudioTrackId;
  tutorialScriptId?: string;
  expMultiplier?: number;
}

/** Command selected by a battler for the current turn. */
export type BattleAction =
  | { type: 'fight'; moveIndex: number; targetIndex?: number; actorIndex?: number }
  | { type: 'switch'; partyIndex: number; actorIndex?: number }
  | { type: 'item'; itemId: string; targetPartyIndex?: number; actorIndex?: number }
  | { type: 'run' };

/** Per-side mutable state within an active battle. */
export interface BattleSideState {
  /** Party indices currently on the field (1 entry in singles, up to 2 in doubles). */
  activeIndices: number[];
  party: PokemonInstance[];
  /** Stat stages per active slot. */
  statStages: StatStages[];
  /** Volatile statuses & turn counters per active slot. */
  volatiles: Record<string, number | boolean | string>[];
  reflectTurns: number;
  lightScreenTurns: number;
  safeguardTurns: number;
  mistTurns: number;
  spikesLayers: number;
  itemsUsed?: string[];
}

/** High-level battle phase used by UI/state machines. */
export type BattlePhase =
  | 'intro'
  | 'command'
  | 'executing'
  | 'forced_switch'
  | 'move_learn'
  | 'evolution'
  | 'ended';

/** Final or active outcome of a battle. */
export type BattleOutcome =
  | 'ongoing'
  | 'player_win'
  | 'player_lose'
  | 'caught'
  | 'fled'
  | 'enemy_fled';

/** Complete pure state snapshot for an in-progress or finished battle. */
export interface BattleState {
  config: BattleConfig;
  turn: number;
  phase: BattlePhase;
  player: BattleSideState;
  enemy: BattleSideState;
  weather: WeatherType;
  weatherTurns: number;
  escapeAttempts: number;
  outcome: BattleOutcome;
  caughtPokemon?: PokemonInstance;
  /** Party indices that participated against the current active enemy for EXP split. */
  participants: number[];
  log: string[];
}

/** Type effectiveness multipliers possible in Gen 3. */
export type TypeEffectiveness = 0 | 0.25 | 0.5 | 1 | 2 | 4;

/**
 * Structured animation, audio, and UI events emitted by the pure battle engine.
 * Render and UI layers consume these sequentially without coupling battle rules to DOM/Canvas.
 */
export type BattleEvent =
  | { type: 'message'; text: string }
  | {
      type: 'send_out';
      side: 'player' | 'enemy';
      partyIndex: number;
      speciesId: string;
      nickname: string;
      level: number;
    }
  | { type: 'recall'; side: 'player' | 'enemy'; partyIndex: number }
  | {
      type: 'use_move';
      side: 'player' | 'enemy';
      activeSlot: number;
      moveId: string;
      moveName: string;
      moveType: PokemonType;
    }
  | { type: 'move_missed'; side: 'player' | 'enemy'; attackerName: string }
  | { type: 'move_failed'; reason?: string }
  | {
      type: 'damage';
      side: 'player' | 'enemy';
      partyIndex: number;
      amount: number;
      hpBefore: number;
      hpAfter: number;
      maxHp: number;
      effectiveness: TypeEffectiveness;
      isCritical: boolean;
    }
  | {
      type: 'heal';
      side: 'player' | 'enemy';
      partyIndex: number;
      amount: number;
      hpBefore: number;
      hpAfter: number;
      maxHp: number;
      source?: string;
    }
  | {
      type: 'hp_bar_animate';
      side: 'player' | 'enemy';
      partyIndex: number;
      fromHp: number;
      toHp: number;
      maxHp: number;
    }
  | {
      type: 'stat_change';
      side: 'player' | 'enemy';
      partyIndex: number;
      stat: BattleStatKey;
      stages: number;
      clamped?: boolean;
    }
  | {
      type: 'status_applied';
      side: 'player' | 'enemy';
      partyIndex: number;
      status: Exclude<StatusCondition, 'none'>;
    }
  | {
      type: 'status_cured';
      side: 'player' | 'enemy';
      partyIndex: number;
      status: StatusCondition;
    }
  | {
      type: 'status_tick';
      side: 'player' | 'enemy';
      partyIndex: number;
      status: StatusCondition;
    }
  | {
      type: 'ability_trigger';
      side: 'player' | 'enemy';
      partyIndex: number;
      ability: AbilityId;
      message?: string;
    }
  | { type: 'weather_change'; weather: WeatherType }
  | { type: 'weather_tick'; weather: WeatherType }
  | { type: 'faint'; side: 'player' | 'enemy'; partyIndex: number; name: string }
  | {
      type: 'exp_gain';
      partyIndex: number;
      amount: number;
      expBefore: number;
      expAfter: number;
    }
  | {
      type: 'level_up';
      partyIndex: number;
      newLevel: number;
      statDeltas: StatBlock;
      statsAfter: StatBlock;
    }
  | { type: 'learn_move_prompt'; partyIndex: number; moveId: string }
  | { type: 'move_learned'; partyIndex: number; moveId: string; replacedMoveId?: string }
  | {
      type: 'evolution_ready';
      partyIndex: number;
      fromSpeciesId: string;
      toSpeciesId: string;
    }
  | {
      type: 'evolution_complete';
      partyIndex: number;
      fromSpeciesId: string;
      toSpeciesId: string;
    }
  | { type: 'throw_ball'; itemId: string; shakes: 0 | 1 | 2 | 3; caught: boolean }
  | { type: 'run_attempt'; success: boolean }
  | { type: 'sfx'; sfx: SfxId }
  | { type: 'battle_end'; outcome: BattleOutcome; prizeMoney?: number };
