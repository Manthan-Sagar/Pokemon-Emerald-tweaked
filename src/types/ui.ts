import type { GameScreenMode } from './game';

/** Native GBA screen resolution constants. */
export const GBA_WIDTH = 240;
export const GBA_HEIGHT = 160;

export interface ViewportDimensions {
  readonly width: number;
  readonly height: number;
}

/** Virtual GBA buttons supported across keyboard, touch, and test injection. */
export type ButtonKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'a'
  | 'b'
  | 'start'
  | 'select';

/** Per-frame snapshot of button states. */
export interface InputState {
  held: Record<ButtonKey, boolean>;
  justPressed: Record<ButtonKey, boolean>;
  justReleased: Record<ButtonKey, boolean>;
}

/** Background music track identifiers for Hoenn areas and battles. */
export type AudioTrackId =
  | 'none'
  | 'title'
  | 'littleroot'
  | 'birch_lab'
  | 'route_101'
  | 'route_104'
  | 'petalburg'
  | 'petalburg_woods'
  | 'rustboro'
  | 'dewford'
  | 'slateport'
  | 'route_110'
  | 'route_111'
  | 'route_112'
  | 'mauville'
  | 'lavaridge'
  | 'verdanturf'
  | 'route_119'
  | 'fortree'
  | 'lilycove'
  | 'mossdeep'
  | 'sootopolis'
  | 'mt_pyre'
  | 'hideout'
  | 'cave_of_origin'
  | 'underwater'
  | 'safari_zone'
  | 'trick_house'
  | 'abandoned_ship'
  | 'abnormal_weather'
  | 'battle_frontier'
  | 'battle_tower'
  | 'victory_road'
  | 'elite_four'
  | 'champion'
  | 'hall_of_fame'
  | 'cave'
  | 'granite_cave'
  | 'sky_pillar'
  | 'pokecenter'
  | 'shop'
  | 'gym'
  | 'surf'
  | 'wild_battle'
  | 'trainer_battle'
  | 'gym_leader_battle'
  | 'rival_battle'
  | 'aqua_battle'
  | 'aqua_magma_leader'
  | 'kyogre_groudon'
  | 'frontier_brain'
  | 'legendary_battle'
  | 'victory_wild'
  | 'victory_trainer'
  | 'victory_gym'
  | 'evolution';

/** Synthesized Web Audio sound effect identifiers. */
export type SfxId =
  | 'cursor'
  | 'confirm'
  | 'cancel'
  | 'bump'
  | 'door'
  | 'stairs'
  | 'ledge'
  | 'save'
  | 'heal'
  | 'item_get'
  | 'badge_get'
  | 'level_up'
  | 'exp_tick'
  | 'hit_normal'
  | 'hit_super'
  | 'hit_weak'
  | 'faint'
  | 'run'
  | 'pokeball_throw'
  | 'pokeball_shake'
  | 'pokeball_click'
  | 'catch_success'
  | 'exclamation'
  | 'stat_up'
  | 'stat_down'
  | 'shiny'
  | 'cry';

/** Contract implemented by the Web Audio chiptune synthesizer in src/audio/. */
export interface AudioController {
  playBgm(track: AudioTrackId, fadeMs?: number): void;
  stopBgm(fadeMs?: number): void;
  playSfx(sfx: SfxId): void;
  playCry?(dexNumber?: number): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setVolume(volume: number): void;
  getVolume(): number;
  getCurrentTrack(): AudioTrackId;
  unlock(): Promise<void> | void;
}

/** Contract implemented by the 240x160 pixel canvas renderer in src/render/. */
export interface Renderer {
  readonly width: number;
  readonly height: number;
  clear(color?: string): void;
  getContext(): CanvasRenderingContext2D;
}

/** Contract implemented by each top-level screen / UI scene. */
export interface GameScene<TMode extends string = GameScreenMode> {
  readonly mode: TMode;
  enter?(payload?: unknown): void;
  exit?(): void;
  update(dtMs: number, input: InputState): void;
  render(ctx: CanvasRenderingContext2D): void;
}
