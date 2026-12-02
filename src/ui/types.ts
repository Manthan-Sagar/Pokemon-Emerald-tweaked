import type {
  AudioController,
  AudioTrackId,
  BattleAction,
  BattleConfig,
  BattleEvent,
  BattleState,
  Direction,
  GameScreenMode,
  ItemData,
  MoveData,
  PlayerGender,
  PlayerSaveState,
  PokemonInstance,
  PokemonType,
  SfxId,
  SpeciesData,
  StarterId,
  TypeEffectiveness,
} from '../types';

/** Summary displayed on the Title Screen CONTINUE panel. */
export interface TitleSaveSummary {
  name: string;
  gender: PlayerGender;
  badgesCount: number;
  pokedexCount: number;
  playTimeSeconds: number;
}

/** Read-only data provider injected by App/Data layer so src/ui stays decoupled from src/data. */
export interface UiDataLookup {
  getSpecies(speciesId: string): SpeciesData | undefined;
  getMove(moveId: string): MoveData | undefined;
  getItem(itemId: string): ItemData | undefined;
  getAllSpecies?(): readonly SpeciesData[];
  getMapName?(mapId: string): string;
  getTypeEffectiveness?(
    moveType: PokemonType,
    defenderTypes: readonly PokemonType[],
  ): TypeEffectiveness;
}

/** Optional sprite/background drawer injected from src/render/ by App. */
export interface SpriteDrawer {
  drawPokemonSprite?(
    ctx: CanvasRenderingContext2D,
    speciesId: string,
    x: number,
    y: number,
    options?: {
      back?: boolean;
      shiny?: boolean;
      scale?: number;
      width?: number;
      height?: number;
      alpha?: number;
    },
  ): void;
  drawTrainerSprite?(
    ctx: CanvasRenderingContext2D,
    spriteKey: string,
    x: number,
    y: number,
    options?: {
      back?: boolean;
      scale?: number;
      width?: number;
      height?: number;
    },
  ): void;
  drawOverworldSprite?(
    ctx: CanvasRenderingContext2D,
    spriteKey: string,
    x: number,
    y: number,
    options?: {
      direction?: Direction;
      frame?: number;
    },
  ): void;
  drawBattleBackground?(
    ctx: CanvasRenderingContext2D,
    bgKey: string,
    width: number,
    height: number,
  ): void;
  drawPokeball?(
    ctx: CanvasRenderingContext2D,
    ballId: string,
    x: number,
    y: number,
    options?: {
      open?: boolean;
      scale?: number;
      shakeAngle?: number;
    },
  ): void;
  drawItemIcon?(
    ctx: CanvasRenderingContext2D,
    itemId: string,
    x: number,
    y: number,
  ): void;
}

export interface BagUseResult {
  used: boolean;
  message: string;
  triggerEvolution?: {
    partyIndex: number;
    targetSpeciesId: string;
  };
}

export interface MoveLearnOutcome {
  learned: boolean;
  replacedMoveId?: string;
  replaceIndex?: number;
  message?: string;
}

export interface EvolutionOutcome {
  evolved: boolean;
  fromSpeciesId: string;
  toSpeciesId: string;
}

/** Shared dependency-injected UI runtime context provided by App or unit tests. */
export interface UiContext {
  data: UiDataLookup;
  audio?: AudioController;
  sprites?: SpriteDrawer;
  getSaveState(): PlayerSaveState | null;
  hasSave?(): boolean;
  loadSaveSummary?(): TitleSaveSummary | null;
  saveGame?(state: PlayerSaveState): boolean;
  setScreen?(mode: GameScreenMode, payload?: unknown): void;
  playCry?(speciesId: string): void;
  useBagItem?(
    state: PlayerSaveState,
    itemId: string,
    targetPartyIndex?: number,
  ): BagUseResult;
  giveHeldItem?(
    state: PlayerSaveState,
    itemId: string,
    partyIndex: number,
  ): { ok: boolean; message: string };
  teachMove?(
    pokemon: PokemonInstance,
    moveId: string,
    replaceIndex?: number,
  ): MoveLearnOutcome;
  evolvePokemon?(
    state: PlayerSaveState,
    partyIndex: number,
    targetSpeciesId: string,
  ): { evolved: boolean; message: string };
  healParty?(state: PlayerSaveState): void;
  useFieldMove?(moveId: string, partyIndex: number): void;
}

/** Output returned by a battle engine step callback. */
export interface BattleStepResult {
  state: BattleState;
  events: BattleEvent[];
}

/** Battle engine adapter injected into BattleSceneController from App. */
export interface BattleRunner {
  startBattle?(
    config: BattleConfig,
    playerParty: PokemonInstance[],
  ): BattleStepResult;
  executeTurn(
    state: BattleState,
    action: BattleAction,
    playerPartnerAction?: BattleAction,
  ): BattleStepResult;
  applyForcedSwitch(state: BattleState, partyIndex: number): BattleStepResult;
  onMoveLearnChoice?(
    state: BattleState,
    partyIndex: number,
    moveId: string,
    replaceIndex: number | null,
  ): BattleStepResult | MoveLearnOutcome | void;
  onEvolutionChoice?(
    state: BattleState,
    partyIndex: number,
    fromSpeciesId: string,
    toSpeciesId: string,
    accepted: boolean,
  ): BattleStepResult | { evolved: boolean; message?: string } | void;
  onBattleEnd?(state: BattleState): void;
}

export type StartMenuItemId =
  | 'pokedex'
  | 'pokemon'
  | 'bag'
  | 'card'
  | 'save'
  | 'option'
  | 'exit';

export interface IntroResult {
  name: string;
  gender: PlayerGender;
}

export interface StarterSelectPayload {
  onSelect?: (starterId: StarterId) => void;
}

export function safePlaySfx(
  ctx: Pick<UiContext, 'audio'> | undefined,
  sfx: SfxId,
): void {
  try {
    ctx?.audio?.playSfx(sfx);
  } catch {
    // Audio errors should never break UI interaction.
  }
}

export function safePlayBgm(
  ctx: Pick<UiContext, 'audio'> | undefined,
  track: AudioTrackId,
  fadeMs?: number,
): void {
  try {
    ctx?.audio?.playBgm(track, fadeMs);
  } catch {
    // Audio errors should never break UI interaction.
  }
}

export function formatPlayTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.min(999, Math.floor(safe / 3600));
  const minutes = Math.floor((safe % 3600) / 60);
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
}

export function formatTrainerId(id: number): string {
  const clamped = ((Math.floor(id) % 100000) + 100000) % 100000;
  return clamped.toString().padStart(5, '0');
}

export function getPokemonDisplayName(
  pokemon: PokemonInstance,
  data: UiDataLookup,
): string {
  if (pokemon.isEgg) {
    return 'EGG';
  }
  if (pokemon.nickname && pokemon.nickname.trim().length > 0) {
    return pokemon.nickname.toUpperCase();
  }
  const species = data.getSpecies(pokemon.speciesId);
  return (species?.name ?? pokemon.speciesId).toUpperCase();
}

export function getMoveDisplayName(moveId: string, data: UiDataLookup): string {
  const move = data.getMove(moveId);
  return (move?.name ?? moveId.replace(/_/g, ' ')).toUpperCase();
}

export function getItemDisplayName(itemId: string, data: UiDataLookup): string {
  const item = data.getItem(itemId);
  return (item?.name ?? itemId.replace(/_/g, ' ')).toUpperCase();
}
