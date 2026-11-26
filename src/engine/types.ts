import type {
  BattleState,
  BattleEvent,
  EvolutionRule,
  ItemData,
  MoveCategory,
  MoveData,
  PokemonInstance,
  PokemonType,
  SpeciesData,
  TypeEffectiveness,
  WeatherType,
} from '../types';

/** Dependency-injected static game data provider required by the battle engine. */
export interface BattleDataProvider {
  getSpecies(speciesId: string): SpeciesData;
  getMove(moveId: string): MoveData;
  getItem(itemId: string): ItemData | undefined;
  getTypeEffectiveness(
    moveType: PokemonType,
    defenderTypes: readonly PokemonType[],
  ): TypeEffectiveness;
}

/** Narrower data lookup needed for out-of-battle progression helpers. */
export type ProgressionDataProvider = Pick<
  BattleDataProvider,
  'getSpecies' | 'getMove'
>;

/** Standard return payload from pure battle engine transitions. */
export interface BattleStepResult {
  state: BattleState;
  events: BattleEvent[];
}

export type BattleSideKey = 'player' | 'enemy';

export interface DamageCalculationInput {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSpecies: SpeciesData;
  defenderSpecies: SpeciesData;
  attackerStages: BattleState['player']['statStages'][number];
  defenderStages: BattleState['player']['statStages'][number];
  attackerVolatiles?: Record<string, number | boolean | string>;
  defenderVolatiles?: Record<string, number | boolean | string>;
  move: MoveData;
  effectiveness: TypeEffectiveness;
  weather: WeatherType;
  isCritical: boolean;
  randomRoll: number;
  defenderHasReflect: boolean;
  defenderHasLightScreen: boolean;
  isSpread?: boolean;
  powerOverride?: number;
  attackerHeldItem?: ItemData;
}

export interface DamageCalculationResult {
  damage: number;
  category: Exclude<MoveCategory, 'status'>;
  effectiveness: TypeEffectiveness;
  isCritical: boolean;
  blockedByAbility?: string;
}

export interface CatchCalculationResult {
  caught: boolean;
  shakes: 0 | 1 | 2 | 3;
  catchValue: number;
}

export interface LearnMoveResult {
  pokemon: PokemonInstance;
  learned: boolean;
  alreadyKnown: boolean;
  needsReplacement: boolean;
  replacedMoveId?: string;
}

export interface EvolutionCheckContext {
  trigger?: 'level_up' | 'stone' | 'trade';
  itemId?: string;
  hasEmptyPartySlot?: boolean;
}

export interface EvolvePokemonResult {
  pokemon: PokemonInstance;
  evolvedFrom: string;
  evolvedTo: string;
  learnedMoves: string[];
  promptMoves: string[];
}

export interface ApplyBagItemResult {
  applied: boolean;
  pokemon: PokemonInstance;
  message: string;
  leveledUp?: boolean;
  evolutionReady?: EvolutionRule | null;
  learnedMoves?: string[];
  promptMoves?: string[];
}
