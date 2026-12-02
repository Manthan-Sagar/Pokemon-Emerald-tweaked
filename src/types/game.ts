import type { BattleConfig } from './battle';
import type { PokemonInstance } from './pokemon';
import type { AudioTrackId, SfxId } from './ui';
import type { Direction } from './world';

/** Active top-level UI/scene mode. */
export type GameScreenMode =
  | 'title'
  | 'intro'
  | 'overworld'
  | 'dialogue'
  | 'menu'
  | 'battle'
  | 'party'
  | 'bag'
  | 'pokedex'
  | 'trainer_card'
  | 'shop'
  | 'pc'
  | 'starter_select'
  | 'move_learn'
  | 'evolution'
  | 'map_popup'
  | 'options'
  | 'credits';

/** Player avatar gender choice. */
export type PlayerGender = 'boy' | 'girl';

/** Valid Hoenn starter species IDs. */
export type StarterId = 'treecko' | 'torchic' | 'mudkip';

/** Hoenn League Gym badges. */
export type BadgeId =
  | 'stone'
  | 'knuckle'
  | 'dynamo'
  | 'heat'
  | 'balance'
  | 'feather'
  | 'mind'
  | 'rain';

/** Persistent player settings. */
export interface GameOptions {
  textSpeed: 'slow' | 'medium' | 'fast';
  battleScene: boolean;
  battleStyle: 'shift' | 'set';
  soundMode: 'mono' | 'stereo';
  muted: boolean;
  volume: number;
}

/** Last safe blackout / Pokémon Center respawn point. */
export interface HealPoint {
  mapId: string;
  x: number;
  y: number;
  facing: Direction;
}

/** Complete JSON-serializable player save state. */
export interface PlayerSaveState {
  version: number;
  name: string;
  gender: PlayerGender;
  trainerId: number;
  mapId: string;
  x: number;
  y: number;
  facing: Direction;
  money: number;
  badges: BadgeId[];
  party: PokemonInstance[];
  pcBoxes: PokemonInstance[][];
  /** Item ID -> quantity mapping across all pockets. */
  bag: Record<string, number>;
  pokedexSeen: string[];
  pokedexCaught: string[];
  flags: Record<string, boolean>;
  defeatedTrainers: string[];
  starterId: StarterId | null;
  rivalStarterId: StarterId | null;
  playTimeSeconds: number;
  options: GameOptions;
  repelSteps: number;
  lastHeal: HealPoint;
  registeredKeyItemId?: string | null;
  stepCount?: number;
  daycarePokemon?: PokemonInstance[];
  daycareStepsSinceEgg?: number;
  battlePoints?: number;
  frontierStreak?: number;
  gameCornerCoins?: number;
}

/** Declarative cutscene / NPC script action executed by the overworld script runner. */
export type ScriptAction =
  | { type: 'dialogue'; lines: string[]; speaker?: string }
  | {
      type: 'choice';
      prompt: string;
      options: { label: string; actions: ScriptAction[] }[];
    }
  | { type: 'set_flag'; flag: string; value?: boolean }
  | {
      type: 'check_flag';
      flag: string;
      ifTrue?: ScriptAction[];
      ifFalse?: ScriptAction[];
    }
  | { type: 'give_item'; itemId: string; quantity?: number; silent?: boolean }
  | { type: 'remove_item'; itemId: string; quantity?: number }
  | {
      type: 'give_pokemon';
      speciesId: string;
      level: number;
      nickname?: string;
      heldItemId?: string;
      isEgg?: boolean;
      eggSteps?: number;
    }
  | { type: 'heal_party' }
  | {
      type: 'start_battle';
      config: Partial<BattleConfig> & {
        trainerId?: string;
        wildSpeciesId?: string;
        wildLevel?: number;
      };
    }
  | { type: 'starter_select' }
  | { type: 'warp'; mapId: string; x: number; y: number; facing?: Direction }
  | { type: 'move_npc'; npcId: string; path: Direction[] }
  | { type: 'move_player'; path: Direction[] }
  | { type: 'face'; target: 'player' | string; direction: Direction }
  | {
      type: 'emote';
      target: 'player' | string;
      emote: 'exclamation' | 'question' | 'heart' | 'music';
    }
  | { type: 'play_sfx'; sfx: SfxId }
  | { type: 'play_bgm'; track: AudioTrackId }
  | { type: 'award_badge'; badge: BadgeId }
  | { type: 'open_shop'; items: string[] }
  | { type: 'open_pc' }
  | { type: 'hall_of_fame' }
  | { type: 'wait'; ms: number }
  | { type: 'fade'; kind: 'out' | 'in'; color?: 'black' | 'white'; ms?: number }
  | { type: 'custom'; action: string; data?: Record<string, string | number | boolean> };

/** Named script sequence referenced by map triggers or NPCs. */
export interface DialogueScript {
  id: string;
  actions: ScriptAction[];
}
