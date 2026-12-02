import {
  addItem,
  addPokemonToPartyOrPC,
  consumeItem,
  createEggInstance,
  createPokemonInstance,
  healParty,
  recordPokedexCaught,
  type Rng,
} from '../core';
import { EMERALD_DATA, getItem } from '../data';
import type { OverworldEmote, OverworldTransition } from '../render';
import { resolveTrainerBattleBgKey } from '../render/battleRenderer';
import type {
  AudioTrackId,
  BadgeId,
  BattleConfig,
  BattleOutcome,
  Direction,
  PlayerSaveState,
  ScriptAction,
  SfxId,
  StarterId,
} from '../types';
import type { DialogueOpenOptions } from '../ui';
import { TRAINERS_BY_ID, getRivalTrainerForStarter } from '../world';
import { buildTrainerParty, createWildPokemon } from './adapters';

export interface ScriptBattleLaunch {
  config: BattleConfig;
  isTutorial: boolean;
  trainerId?: string;
  onFinished: (outcome: BattleOutcome) => void;
}

export interface ScriptRunnerHost {
  getSaveState(): PlayerSaveState | null;
  getCurrentBattleBgKey(): string;
  getCurrentRegionName(): string;
  getRng(): Rng;
  openDialogue(lines: string[], options?: DialogueOpenOptions): void;
  openStarterSelect(onSelect: (starterId: StarterId) => void): void;
  startBattle(launch: ScriptBattleLaunch): void;
  openShop(items: string[], onClose: () => void): void;
  openPc(onClose: () => void): void;
  openHallOfFame?(onComplete: () => void): void;
  warpTo(mapId: string, x: number, y: number, facing?: Direction): void;
  movePlayerOneStep(direction: Direction): void;
  moveNpcOneStep(npcId: string, direction: Direction): void;
  faceTarget(target: 'player' | string, direction: Direction): void;
  setEmote(emote: OverworldEmote | null): void;
  setFade(transition: OverworldTransition | null): void;
  playSfx(sfx: SfxId): void;
  playBgm(track: AudioTrackId): void;
  onHealParty(): void;
  onBlackout(): void;
  onCustomAction?(
    action: string,
    data: Record<string, string | number | boolean> | undefined,
    done: () => void,
  ): void;
}

interface ScriptFrame {
  actions: readonly ScriptAction[];
  index: number;
}

type PendingStep =
  | { kind: 'dialogue' }
  | { kind: 'starter_select' }
  | { kind: 'battle' }
  | { kind: 'shop' }
  | { kind: 'pc' }
  | { kind: 'hall_of_fame' }
  | { kind: 'custom' }
  | { kind: 'wait'; remainingMs: number }
  | { kind: 'fade'; fadeKind: 'in' | 'out'; color: 'black' | 'white'; elapsedMs: number; durationMs: number }
  | { kind: 'move_player'; path: readonly Direction[]; stepIndex: number; elapsedMs: number }
  | { kind: 'move_npc'; npcId: string; path: readonly Direction[]; stepIndex: number; elapsedMs: number };

const SCRIPT_STEP_DURATION_MS = 140;

/**
 * Executes declarative Emerald DialogueScript sequences step-by-step across
 * dialogue boxes, choices, starter selection, trainer/wild battles, fades, and movement.
 */
export class ScriptRunner {
  private readonly host: ScriptRunnerHost;
  private stack: ScriptFrame[] = [];
  private pending: PendingStep | null = null;
  private onCompleteCallback: (() => void) | null = null;
  private active = false;

  constructor(host: ScriptRunnerHost) {
    this.host = host;
  }

  isRunning(): boolean {
    return this.active;
  }

  start(actions: readonly ScriptAction[], onComplete?: () => void): void {
    this.stack = [{ actions, index: 0 }];
    this.pending = null;
    this.onCompleteCallback = onComplete ?? null;
    this.active = true;
    this.pump();
  }

  abort(): void {
    this.stack = [];
    this.pending = null;
    this.active = false;
    this.host.setEmote(null);
    this.host.setFade(null);
    const done = this.onCompleteCallback;
    this.onCompleteCallback = null;
    done?.();
  }

  update(dtMs: number): void {
    if (!this.active || !this.pending) return;

    switch (this.pending.kind) {
      case 'wait':
        this.pending.remainingMs -= dtMs;
        if (this.pending.remainingMs <= 0) {
          this.host.setEmote(null);
          this.pending = null;
          this.pump();
        }
        break;

      case 'fade': {
        this.pending.elapsedMs += dtMs;
        const t = Math.min(1, this.pending.elapsedMs / Math.max(1, this.pending.durationMs));
        const progress = this.pending.fadeKind === 'out' ? t : 1 - t;
        this.host.setFade({
          kind: this.pending.color === 'white' ? 'fade_white' : 'fade_black',
          progress,
        });
        if (t >= 1) {
          if (this.pending.fadeKind === 'in') {
            this.host.setFade(null);
          }
          this.pending = null;
          this.pump();
        }
        break;
      }

      case 'move_player': {
        this.pending.elapsedMs += dtMs;
        while (
          this.pending.elapsedMs >= SCRIPT_STEP_DURATION_MS &&
          this.pending.stepIndex < this.pending.path.length
        ) {
          this.pending.elapsedMs -= SCRIPT_STEP_DURATION_MS;
          const dir = this.pending.path[this.pending.stepIndex];
          this.host.movePlayerOneStep(dir);
          this.pending.stepIndex += 1;
        }
        if (this.pending.stepIndex >= this.pending.path.length) {
          this.pending = null;
          this.pump();
        }
        break;
      }

      case 'move_npc': {
        this.pending.elapsedMs += dtMs;
        while (
          this.pending.elapsedMs >= SCRIPT_STEP_DURATION_MS &&
          this.pending.stepIndex < this.pending.path.length
        ) {
          this.pending.elapsedMs -= SCRIPT_STEP_DURATION_MS;
          const dir = this.pending.path[this.pending.stepIndex];
          this.host.moveNpcOneStep(this.pending.npcId, dir);
          this.pending.stepIndex += 1;
        }
        if (this.pending.stepIndex >= this.pending.path.length) {
          this.pending = null;
          this.pump();
        }
        break;
      }

      case 'dialogue':
      case 'starter_select':
      case 'battle':
      case 'shop':
      case 'pc':
        // Driven by scene completion callbacks.
        break;
    }
  }

  private pump(): void {
    while (this.stack.length > 0) {
      const top = this.stack[this.stack.length - 1];
      if (top.index >= top.actions.length) {
        this.stack.pop();
        continue;
      }

      const action = top.actions[top.index];
      top.index += 1;

      const blocked = this.executeAction(action);
      if (blocked) {
        return;
      }
    }

    this.active = false;
    this.host.setEmote(null);
    const done = this.onCompleteCallback;
    this.onCompleteCallback = null;
    done?.();
  }

  private executeAction(action: ScriptAction): boolean {
    const save = this.host.getSaveState();
    const rng = this.host.getRng();

    switch (action.type) {
      case 'dialogue':
        this.pending = { kind: 'dialogue' };
        this.host.openDialogue(action.lines, {
          speaker: action.speaker,
          textSpeed: save?.options.textSpeed ?? 'medium',
          onComplete: () => {
            if (!this.active) return;
            this.pending = null;
            this.pump();
          },
        });
        return true;

      case 'choice': {
        this.pending = { kind: 'dialogue' };
        this.host.openDialogue([action.prompt], {
          textSpeed: save?.options.textSpeed ?? 'fast',
          instant: true,
          choices: action.options.map((opt) => opt.label),
          onChoice: (idx) => {
            if (!this.active) return;
            this.pending = null;
            const chosen = action.options[idx];
            if (chosen && chosen.actions.length > 0) {
              this.stack.push({ actions: chosen.actions, index: 0 });
            }
            this.pump();
          },
          onChoiceCancel: () => {
            if (!this.active) return;
            this.pending = null;
            const last = action.options[action.options.length - 1];
            if (last && last.actions.length > 0) {
              this.stack.push({ actions: last.actions, index: 0 });
            }
            this.pump();
          },
        });
        return true;
      }

      case 'set_flag':
        if (save) {
          save.flags[action.flag] = action.value ?? true;
        }
        return false;

      case 'check_flag': {
        const isSet = Boolean(save?.flags[action.flag]);
        const branch = isSet ? action.ifTrue : action.ifFalse;
        if (branch && branch.length > 0) {
          this.stack.push({ actions: branch, index: 0 });
        }
        return false;
      }

      case 'give_item': {
        if (!save) return false;
        const qty = action.quantity ?? 1;
        addItem(save, action.itemId, qty);
        if (action.itemId === 'mach_bike') {
          save.flags.has_mach_bike = true;
        }
        if (action.silent) {
          return false;
        }
        const itemName = (getItem(action.itemId)?.name ?? action.itemId).toUpperCase();
        const msg =
          qty > 1
            ? `${save.name.toUpperCase()} obtained ${qty} ${itemName}s!`
            : `${save.name.toUpperCase()} obtained the ${itemName}!`;
        this.pending = { kind: 'dialogue' };
        this.host.playSfx('item_get');
        this.host.openDialogue([msg], {
          textSpeed: save.options.textSpeed,
          onComplete: () => {
            if (!this.active) return;
            this.pending = null;
            this.pump();
          },
        });
        return true;
      }

      case 'remove_item':
        if (save) {
          consumeItem(save, action.itemId, action.quantity ?? 1);
        }
        return false;

      case 'give_pokemon': {
        if (!save) return false;
        const species = EMERALD_DATA.getSpecies(action.speciesId);
        const mon = action.isEgg
          ? createEggInstance({
              species,
              eggSteps: action.eggSteps,
              heldItemId: action.heldItemId ?? null,
              rng,
              moveDataById: EMERALD_DATA.movesById,
              metLocation: this.host.getCurrentRegionName(),
              otName: save.name,
              otId: save.trainerId,
            })
          : createPokemonInstance({
              species,
              level: action.level,
              nickname: action.nickname,
              heldItemId: action.heldItemId ?? null,
              rng,
              moveDataById: EMERALD_DATA.movesById,
              metLocation: this.host.getCurrentRegionName(),
              otName: save.name,
              otId: save.trainerId,
            });
        const placement = addPokemonToPartyOrPC(save, mon);
        this.pending = { kind: 'dialogue' };
        this.host.playSfx('item_get');
        const label = action.isEgg ? 'POKéMON EGG' : species.name;
        const msg =
          placement.destination === 'pc'
            ? `${label} was sent to SOMEONE'S PC!`
            : `${save.name.toUpperCase()} received ${action.isEgg ? 'the POKéMON EGG' : species.name}!`;
        this.host.openDialogue([msg], {
          textSpeed: save.options.textSpeed,
          onComplete: () => {
            if (!this.active) return;
            this.pending = null;
            this.pump();
          },
        });
        return true;
      }

      case 'heal_party':
        if (save) {
          healParty(save);
          this.host.onHealParty();
        }
        return false;

      case 'starter_select':
        this.pending = { kind: 'starter_select' };
        this.host.openStarterSelect((starterId) => {
          if (save) {
            save.starterId = starterId;
            save.rivalStarterId =
              starterId === 'treecko'
                ? 'torchic'
                : starterId === 'torchic'
                  ? 'mudkip'
                  : 'treecko';
            save.flags[`chose_${starterId}`] = true;

            const starterSpecies = EMERALD_DATA.getSpecies(starterId);
            const starterMon = createPokemonInstance({
              species: starterSpecies,
              level: 5,
              rng,
              moveDataById: EMERALD_DATA.movesById,
              metLocation: 'ROUTE 101',
              otName: save.name,
              otId: save.trainerId,
            });
            addPokemonToPartyOrPC(save, starterMon);
            recordPokedexCaught(save, starterId);
          }
          if (!this.active) return;
          this.pending = null;
          this.pump();
        });
        return true;

      case 'start_battle': {
        const cfg = action.config;
        const isTutorial = cfg.type === 'tutorial';

        let resolvedTrainerId = cfg.trainerId;
        if (
          resolvedTrainerId === 'rival_1' ||
          resolvedTrainerId === 'rival_2' ||
          resolvedTrainerId === 'rival_3' ||
          resolvedTrainerId === 'rival_4'
        ) {
          const enc =
            resolvedTrainerId === 'rival_1'
              ? 1
              : resolvedTrainerId === 'rival_2'
                ? 2
                : resolvedTrainerId === 'rival_3'
                  ? 3
                  : 4;
          resolvedTrainerId = getRivalTrainerForStarter(
            enc,
            save?.starterId ?? null,
          ).trainerId;
        }

        const trainer = resolvedTrainerId
          ? TRAINERS_BY_ID[resolvedTrainerId]
          : undefined;

        const launchBattle = (): void => {
          if (!isTutorial && save && !save.party.some((m) => m.currentHp > 0 && !m.isEgg)) {
            this.stack = [];
            this.pending = { kind: 'dialogue' };
            this.host.openDialogue(['You have no POKéMON that can battle!'], {
              textSpeed: save.options.textSpeed ?? 'medium',
              onComplete: () => {
                if (!this.active) return;
                this.pending = null;
                this.pump();
              },
            });
            return;
          }
          let battleConfig: BattleConfig;
          if (trainer) {
            const trainerBg =
              cfg.bgKey ??
              resolveTrainerBattleBgKey(
                trainer.trainerId,
                trainer.isBoss,
                this.host.getCurrentBattleBgKey(),
              );
            battleConfig = {
              type: trainer.isDoubleBattle ? 'double' : 'trainer',
              enemyParty: buildTrainerParty(trainer, rng),
              trainer: {
                id: trainer.trainerId,
                name: trainer.name,
                trainerClass: trainer.trainerClass,
                spriteKey: trainer.spriteKey,
                prizeMoney: trainer.prizeMoney,
                introDialogue: trainer.introDialogue,
                defeatDialogue: trainer.defeatDialogue,
                aiLevel: trainer.isBoss ? 'boss' : 'smart',
              },
              weather: cfg.weather,
              canRun: false,
              canCatch: false,
              bgKey: trainerBg,
              bgmKey:
                cfg.bgmKey ??
                trainer.bgmKey ??
                (trainer.isBoss ? 'gym_leader_battle' : 'trainer_battle'),
            };
          } else {
            const speciesId = cfg.wildSpeciesId ?? 'zigzagoon';
            const level = cfg.wildLevel ?? 2;
            const wildMon = createWildPokemon(
              speciesId,
              level,
              this.host.getCurrentRegionName(),
              rng,
            );
            battleConfig = {
              type: cfg.type ?? 'wild',
              enemyParty: cfg.enemyParty ?? [wildMon],
              weather: cfg.weather,
              canRun: cfg.canRun ?? !isTutorial,
              canCatch: cfg.canCatch ?? true,
              bgKey: cfg.bgKey ?? this.host.getCurrentBattleBgKey(),
              bgmKey: cfg.bgmKey ?? 'wild_battle',
              tutorialScriptId: cfg.tutorialScriptId,
            };
          }

          this.pending = { kind: 'battle' };
          this.host.startBattle({
            config: battleConfig,
            isTutorial,
            trainerId: trainer?.trainerId,
            onFinished: (outcome) => {
              if (!this.active) return;
              if (outcome === 'player_lose' && !isTutorial) {
                this.stack = [];
                this.pending = null;
                this.active = false;
                this.host.onBlackout();
                const done = this.onCompleteCallback;
                this.onCompleteCallback = null;
                done?.();
                return;
              }

              if (!trainer && !isTutorial && (outcome === 'fled' || outcome === 'enemy_fled')) {
                this.stack = [];
                this.pending = null;
                this.active = false;
                const done = this.onCompleteCallback;
                this.onCompleteCallback = null;
                done?.();
                return;
              }

              if (trainer && outcome === 'player_win' && trainer.defeatDialogue.length > 0) {
                this.pending = { kind: 'dialogue' };
                this.host.openDialogue(trainer.defeatDialogue, {
                  speaker: trainer.name,
                  textSpeed: save?.options.textSpeed ?? 'medium',
                  onComplete: () => {
                    if (!this.active) return;
                    this.pending = null;
                    this.pump();
                  },
                });
                return;
              }

              this.pending = null;
              this.pump();
            },
          });
        };

        if (trainer && trainer.introDialogue.length > 0) {
          this.pending = { kind: 'dialogue' };
          this.host.openDialogue(trainer.introDialogue, {
            speaker: trainer.name,
            textSpeed: save?.options.textSpeed ?? 'medium',
            onComplete: () => {
              if (!this.active) return;
              launchBattle();
            },
          });
        } else {
          launchBattle();
        }
        return true;
      }

      case 'warp':
        this.host.warpTo(action.mapId, action.x, action.y, action.facing);
        return false;

      case 'move_player':
        if (action.path.length === 0) return false;
        this.pending = {
          kind: 'move_player',
          path: action.path,
          stepIndex: 0,
          elapsedMs: 0,
        };
        return true;

      case 'move_npc':
        if (action.path.length === 0) return false;
        this.pending = {
          kind: 'move_npc',
          npcId: action.npcId,
          path: action.path,
          stepIndex: 0,
          elapsedMs: 0,
        };
        return true;

      case 'face':
        this.host.faceTarget(action.target, action.direction);
        return false;

      case 'emote':
        this.host.setEmote({
          target: action.target,
          emote: action.emote,
          progress: 0.45,
        });
        this.pending = { kind: 'wait', remainingMs: 320 };
        return true;

      case 'play_sfx':
        this.host.playSfx(action.sfx);
        return false;

      case 'play_bgm':
        this.host.playBgm(action.track);
        return false;

      case 'award_badge':
        if (save && !save.badges.includes(action.badge as BadgeId)) {
          save.badges.push(action.badge as BadgeId);
        }
        return false;

      case 'open_shop':
        this.pending = { kind: 'shop' };
        this.host.openShop(action.items, () => {
          if (!this.active) return;
          this.pending = null;
          this.pump();
        });
        return true;

      case 'open_pc':
        this.pending = { kind: 'pc' };
        this.host.openPc(() => {
          if (!this.active) return;
          this.pending = null;
          this.pump();
        });
        return true;

      case 'wait':
        this.pending = { kind: 'wait', remainingMs: action.ms };
        return true;

      case 'fade':
        this.pending = {
          kind: 'fade',
          fadeKind: action.kind,
          color: action.color ?? 'black',
          elapsedMs: 0,
          durationMs: Math.max(1, action.ms ?? 250),
        };
        return true;

      case 'hall_of_fame':
        if (this.host.openHallOfFame) {
          this.pending = { kind: 'hall_of_fame' };
          this.host.openHallOfFame(() => {
            if (!this.active) return;
            this.pending = null;
            this.pump();
          });
          return true;
        }
        return false;

      case 'custom':
        if (this.host.onCustomAction) {
          this.pending = { kind: 'custom' };
          this.host.onCustomAction(action.action, action.data, () => {
            if (!this.active) return;
            this.pending = null;
            this.pump();
          });
          return true;
        }
        return false;
    }
  }
}
