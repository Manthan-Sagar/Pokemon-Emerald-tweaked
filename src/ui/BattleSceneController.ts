import { expForLevel } from '../core';
import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type BattleAction,
  type BattleConfig,
  type BattleEvent,
  type BattleState,
  type GameScene,
  type InputState,
  type PokemonInstance,
  type PokemonType,
  type StatBlock,
  type StatusCondition,
  type WeatherType,
} from '../types';
import { BagScene } from './BagScene';
import { DialogueOverlay } from './DialogueOverlay';
import { EvolutionScene } from './EvolutionScene';
import { MoveLearnScene } from './MoveLearnScene';
import { PartyScene } from './PartyScene';
import {
  EMERALD_PALETTE,
  TYPE_COLORS,
  drawCategoryBadge,
  drawCursorArrow,
  drawExpBar,
  drawFallbackPokeball,
  drawGenderSymbol,
  drawHpBar,
  drawPixelText,
  drawStatusBadge,
  drawTypeBadge,
  drawWindow,
  measurePixelText,
  renderPokemonSprite,
} from './primitives';
import {
  getMoveDisplayName,
  getPokemonDisplayName,
  safePlayBgm,
  safePlaySfx,
  type BattleRunner,
  type BattleStepResult,
  type UiContext,
} from './types';

export interface BattleScenePayload {
  state?: BattleState;
  events?: BattleEvent[];
  config?: BattleConfig;
  playerParty?: PokemonInstance[];
  runner: BattleRunner;
  onBattleEnd?: (state: BattleState) => void;
  autoAdvanceMessages?: boolean;
}

export type BattleUiMode =
  | 'command'
  | 'fight'
  | 'target'
  | 'bag'
  | 'party'
  | 'forced_switch'
  | 'playing'
  | 'move_learn'
  | 'evolution'
  | 'ended';

interface SideVisualState {
  activePartyIndex: number;
  displayedHp: number;
  maxHp: number;
  level: number;
  status: StatusCondition;
  speciesId: string;
  fainted: boolean;
}

interface ActiveStep {
  event: BattleEvent;
  elapsedMs: number;
  durationMs: number;
  holdAfterCompleteMs: number;
  type: 'message' | 'hp' | 'exp' | 'ball' | 'level_up' | 'anim';
  hpFrom?: number;
  hpTo?: number;
  hpSide?: 'player' | 'enemy';
  hpPartyIndex?: number;
  expFrom?: number;
  expTo?: number;
  levelUpData?: {
    newLevel: number;
    statDeltas: StatBlock;
    statsAfter: StatBlock;
  };
}

const ROOT_COMMANDS = ['FIGHT', 'BAG', 'POKéMON', 'RUN'] as const;

function fitHudPokemonName(
  rawName: string,
  levelText: string,
  gender: PokemonInstance['gender'],
  nameX: number,
  lvRightX: number,
): string {
  const lvWidth = measurePixelText(levelText);
  const genderWidth = gender === 'genderless' ? 0 : measurePixelText('♂') + 1;
  const maxNameW = Math.max(24, lvRightX - lvWidth - 2 - genderWidth - nameX);
  let fitted = rawName;
  while (fitted.length > 1 && measurePixelText(fitted) > maxNameW) {
    fitted = fitted.slice(0, -1);
  }
  return fitted;
}

/** Full Gen 3 Emerald Battle UI controller consuming BattleRunner and animating queued BattleEvents. */
export class BattleSceneController implements GameScene<'battle'> {
  readonly mode = 'battle' as const;

  private readonly context: UiContext;
  private readonly dialogue: DialogueOverlay;
  private readonly bagSubScene: BagScene;
  private readonly partySubScene: PartyScene;
  private readonly moveLearnSubScene: MoveLearnScene;
  private readonly evolutionSubScene: EvolutionScene;

  private battleState: BattleState | null = null;
  private runner: BattleRunner | null = null;
  private onBattleEndCallback?: (state: BattleState) => void;
  private autoAdvanceMessages = true;

  private uiMode: BattleUiMode = 'command';
  private rootCursor = 0; // 0..3 (FIGHT/BAG/POKEMON/RUN)
  private moveCursor = 0; // 0..3
  private targetCursor = 0;
  private pendingMoveIndex = 0;
  private activeCommandSlotIndex = 0;
  private queuedPrimaryAction: BattleAction | null = null;

  private eventQueue: BattleEvent[] = [];
  private activeStep: ActiveStep | null = null;
  private battleEndDispatched = false;
  private pendingRecallSlot: Record<'player' | 'enemy', number | null> = {
    player: null,
    enemy: null,
  };

  private playerVisuals: [SideVisualState, SideVisualState] = [
    {
      activePartyIndex: 0,
      displayedHp: 1,
      maxHp: 1,
      level: 1,
      status: 'none',
      speciesId: 'treecko',
      fainted: false,
    },
    {
      activePartyIndex: -1,
      displayedHp: 0,
      maxHp: 1,
      level: 1,
      status: 'none',
      speciesId: 'treecko',
      fainted: true,
    },
  ];
  private enemyVisuals: [SideVisualState, SideVisualState] = [
    {
      activePartyIndex: 0,
      displayedHp: 1,
      maxHp: 1,
      level: 1,
      status: 'none',
      speciesId: 'zigzagoon',
      fainted: false,
    },
    {
      activePartyIndex: -1,
      displayedHp: 0,
      maxHp: 1,
      level: 1,
      status: 'none',
      speciesId: 'zigzagoon',
      fainted: true,
    },
  ];
  private get playerVisual(): SideVisualState {
    return this.playerVisuals[0];
  }
  private get enemyVisual(): SideVisualState {
    return this.enemyVisuals[0];
  }
  private displayedPlayerExp = 0;
  private visualWeather: WeatherType = 'none';
  private timerMs = 0;

  // Transient animation states
  private hitFlashSide: 'player' | 'enemy' | null = null;
  private hitFlashSlot = 0;
  private hitFlashTimerMs = 0;
  private attackAnim: {
    side: 'player' | 'enemy';
    slot: number;
    moveType: PokemonType;
    timerMs: number;
  } | null = null;

  constructor(context: UiContext) {
    this.context = context;
    this.dialogue = new DialogueOverlay(context);
    this.bagSubScene = new BagScene(context);
    this.partySubScene = new PartyScene(context);
    this.moveLearnSubScene = new MoveLearnScene(context);
    this.evolutionSubScene = new EvolutionScene(context);
  }

  enter(payload?: BattleScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as BattleScenePayload) : null;
    if (!p) return;

    this.runner = p.runner;
    this.onBattleEndCallback = p.onBattleEnd;
    this.autoAdvanceMessages = p.autoAdvanceMessages ?? true;
    this.battleEndDispatched = false;
    this.rootCursor = 0;
    this.moveCursor = 0;
    this.targetCursor = 0;
    this.pendingMoveIndex = 0;
    this.activeCommandSlotIndex = 0;
    this.queuedPrimaryAction = null;
    this.eventQueue = [];
    this.activeStep = null;
    this.hitFlashSide = null;
    this.attackAnim = null;
    this.pendingRecallSlot = { player: null, enemy: null };
    this.dialogue.close();

    let initialEvents: BattleEvent[] = [];
    if (p.state) {
      this.battleState = p.state;
      initialEvents = p.events ? [...p.events] : [];
    } else if (p.config && p.playerParty && p.runner.startBattle) {
      const started = p.runner.startBattle(p.config, p.playerParty);
      this.battleState = started.state;
      initialEvents = [...started.events];
    }

    if (!this.battleState) return;

    this.syncVisualsFromState(this.battleState);
    safePlayBgm(this.context, this.battleState.config.bgmKey);
    if (this.battleState.config.type === 'wild' && this.enemyVisual.speciesId) {
      this.context.playCry?.(this.enemyVisual.speciesId);
    }

    if (initialEvents.length > 0) {
      this.enqueueEvents(initialEvents);
    } else {
      this.enterNextInteractiveMode();
    }
  }

  exit(): void {
    this.dialogue.close();
    this.eventQueue = [];
    this.activeStep = null;
  }

  getUiMode(): BattleUiMode {
    return this.uiMode;
  }

  getBattleState(): BattleState | null {
    return this.battleState;
  }

  getRootCursor(): number {
    return this.rootCursor;
  }

  getMoveCursor(): number {
    return this.moveCursor;
  }

  getDisplayedHp(): { player: number; enemy: number } {
    return {
      player: Math.round(this.playerVisual.displayedHp),
      enemy: Math.round(this.enemyVisual.displayedHp),
    };
  }

  getQueuedEventCount(): number {
    return this.eventQueue.length + (this.activeStep ? 1 : 0);
  }

  private syncVisualsFromState(state: BattleState): void {
    for (let slot = 0; slot < 2; slot++) {
      const pIdx = state.player.activeIndices[slot];
      const pMon = pIdx !== undefined ? state.player.party[pIdx] : undefined;
      if (pMon) {
        this.playerVisuals[slot] = {
          activePartyIndex: pIdx,
          displayedHp: pMon.currentHp,
          maxHp: pMon.stats.hp,
          level: pMon.level,
          status: pMon.status,
          speciesId: pMon.speciesId,
          fainted: pMon.currentHp <= 0,
        };
        if (slot === 0) {
          this.displayedPlayerExp = pMon.exp;
        }
      } else {
        this.playerVisuals[slot].activePartyIndex = -1;
        this.playerVisuals[slot].fainted = true;
      }

      const eIdx = state.enemy.activeIndices[slot];
      const eMon = eIdx !== undefined ? state.enemy.party[eIdx] : undefined;
      if (eMon) {
        this.enemyVisuals[slot] = {
          activePartyIndex: eIdx,
          displayedHp: eMon.currentHp,
          maxHp: eMon.stats.hp,
          level: eMon.level,
          status: eMon.status,
          speciesId: eMon.speciesId,
          fainted: eMon.currentHp <= 0,
        };
      } else {
        this.enemyVisuals[slot].activePartyIndex = -1;
        this.enemyVisuals[slot].fainted = true;
      }
    }

    this.visualWeather = state.weather;
  }

  private getSideVisual(
    side: 'player' | 'enemy',
    partyIndex?: number,
  ): SideVisualState {
    const arr = side === 'player' ? this.playerVisuals : this.enemyVisuals;
    if (partyIndex !== undefined) {
      const match = arr.find((v) => v.activePartyIndex === partyIndex);
      if (match) return match;
    }
    return arr[0];
  }

  private getSideSlotIndex(side: 'player' | 'enemy', partyIndex?: number): number {
    if (partyIndex === undefined) return 0;
    const visuals = side === 'player' ? this.playerVisuals : this.enemyVisuals;
    const visIdx = visuals.findIndex((v) => v.activePartyIndex === partyIndex);
    if (visIdx >= 0) return visIdx;
    if (!this.battleState) return 0;
    const idx = this.battleState[side].activeIndices.indexOf(partyIndex);
    return idx >= 0 && idx < 2 ? idx : 0;
  }

  private resolveSendOutSlot(side: 'player' | 'enemy', partyIndex: number): number {
    const visuals = side === 'player' ? this.playerVisuals : this.enemyVisuals;
    const visIdx = visuals.findIndex((v) => v.activePartyIndex === partyIndex);
    if (visIdx >= 0) return visIdx;

    if (this.battleState) {
      const idx = this.battleState[side].activeIndices.indexOf(partyIndex);
      if (idx >= 0 && idx < 2) {
        if (this.pendingRecallSlot[side] === idx) {
          this.pendingRecallSlot[side] = null;
        }
        return idx;
      }
    }

    const recalled = this.pendingRecallSlot[side];
    if (recalled !== null) {
      this.pendingRecallSlot[side] = null;
      return recalled;
    }

    const openIdx = visuals.findIndex((v) => v.fainted || v.activePartyIndex < 0);
    return openIdx >= 0 ? openIdx : 0;
  }

  private getAlivePlayerSlots(): number[] {
    if (!this.battleState) return [0];
    const slots: number[] = [];
    for (let s = 0; s < this.battleState.player.activeIndices.length; s++) {
      const mon = this.battleState.player.party[this.battleState.player.activeIndices[s]];
      if (mon && mon.currentHp > 0 && !mon.isEgg) {
        slots.push(s);
      }
    }
    return slots.length > 0 ? slots : [0];
  }

  private getAliveEnemySlots(): number[] {
    if (!this.battleState) return [0];
    const slots: number[] = [];
    for (let s = 0; s < this.battleState.enemy.activeIndices.length; s++) {
      const mon = this.battleState.enemy.party[this.battleState.enemy.activeIndices[s]];
      if (mon && mon.currentHp > 0 && !mon.isEgg) {
        slots.push(s);
      }
    }
    return slots.length > 0 ? slots : [0];
  }

  private getActiveControlSlot(): number {
    const alive = this.getAlivePlayerSlots();
    const clampedIdx = Math.min(this.activeCommandSlotIndex, Math.max(0, alive.length - 1));
    return alive[clampedIdx] ?? 0;
  }

  private enqueueEvents(events: readonly BattleEvent[]): void {
    this.eventQueue.push(...events);
    if (!this.activeStep && this.eventQueue.length > 0) {
      this.uiMode = 'playing';
      this.advanceEventQueue();
    } else if (!this.activeStep && this.eventQueue.length === 0) {
      this.enterNextInteractiveMode();
    }
  }

  private submitTurnAction(
    action: BattleAction,
    partnerAction?: BattleAction,
  ): void {
    if (!this.battleState || !this.runner) return;
    const result: BattleStepResult = this.runner.executeTurn(
      this.battleState,
      action,
      partnerAction,
    );
    this.battleState = result.state;
    this.enqueueEvents(result.events);
  }

  private submitSlotAction(action: BattleAction): void {
    if (!this.battleState) return;
    if (this.battleState.config.type !== 'double') {
      this.activeCommandSlotIndex = 0;
      this.queuedPrimaryAction = null;
      this.submitTurnAction(action);
      return;
    }
    const aliveSlots = this.getAlivePlayerSlots();
    if (action.type === 'run' || aliveSlots.length <= 1) {
      const finalAction: BattleAction =
        action.type === 'fight' || action.type === 'switch' || action.type === 'item'
          ? { ...action, actorIndex: aliveSlots[0] ?? 0 }
          : action;
      this.activeCommandSlotIndex = 0;
      this.queuedPrimaryAction = null;
      this.submitTurnAction(finalAction);
      return;
    }

    const curSlot = this.getActiveControlSlot();
    const slottedAction: BattleAction = { ...action, actorIndex: curSlot };

    if (this.activeCommandSlotIndex === 0) {
      this.queuedPrimaryAction = slottedAction;
      this.activeCommandSlotIndex = 1;
      this.rootCursor = 0;
      this.moveCursor = 0;
      this.uiMode = 'command';
      return;
    }

    const primary = this.queuedPrimaryAction ?? {
      type: 'fight',
      moveIndex: 0,
      actorIndex: aliveSlots[0] ?? 0,
    };
    this.queuedPrimaryAction = null;
    this.activeCommandSlotIndex = 0;
    this.submitTurnAction(primary, slottedAction);
  }

  private submitForcedSwitch(partyIndex: number): void {
    if (!this.battleState || !this.runner) return;
    const result: BattleStepResult = this.runner.applyForcedSwitch(
      this.battleState,
      partyIndex,
    );
    this.battleState = result.state;
    this.enqueueEvents(result.events);
  }

  private enterNextInteractiveMode(): void {
    if (!this.battleState) return;
    this.syncVisualsFromState(this.battleState);

    if (
      this.battleState.outcome !== 'ongoing' ||
      this.battleState.phase === 'ended'
    ) {
      this.uiMode = 'ended';
      this.dispatchBattleEnd();
      return;
    }

    if (this.battleState.phase === 'forced_switch') {
      this.openPartySelector('forced_switch');
      return;
    }

    this.activeCommandSlotIndex = 0;
    this.queuedPrimaryAction = null;
    this.uiMode = 'command';
  }

  private dispatchBattleEnd(): void {
    if (this.battleEndDispatched || !this.battleState) return;
    this.battleEndDispatched = true;
    this.runner?.onBattleEnd?.(this.battleState);
    this.onBattleEndCallback?.(this.battleState);
  }

  private openPartySelector(mode: 'battle_switch' | 'forced_switch'): void {
    if (!this.battleState) return;
    const excludedPartyIndices =
      mode === 'battle_switch' &&
      this.activeCommandSlotIndex === 1 &&
      this.queuedPrimaryAction?.type === 'switch'
        ? [this.queuedPrimaryAction.partyIndex]
        : undefined;
    this.uiMode = mode === 'forced_switch' ? 'forced_switch' : 'party';
    this.partySubScene.enter({
      mode,
      party: this.battleState.player.party,
      activePartyIndices: this.battleState.player.activeIndices,
      excludedPartyIndices,
      onSelect: (partyIndex) => {
        if (mode === 'forced_switch') {
          this.submitForcedSwitch(partyIndex);
        } else {
          this.submitSlotAction({ type: 'switch', partyIndex });
        }
      },
      onCancel: () => {
        if (mode === 'battle_switch') {
          this.uiMode = 'command';
        }
      },
    });
  }

  private openBagSelector(): void {
    if (!this.battleState) return;
    const reservedItems =
      this.activeCommandSlotIndex === 1 &&
      this.queuedPrimaryAction?.type === 'item'
        ? { [this.queuedPrimaryAction.itemId]: 1 }
        : undefined;
    this.uiMode = 'bag';
    this.bagSubScene.enter({
      mode: 'battle',
      party: this.battleState.player.party,
      activePartyIndices: this.battleState.player.activeIndices,
      canCatch: this.battleState.config.canCatch,
      reservedItems,
      onUseInBattle: (itemId, targetPartyIndex) => {
        this.submitSlotAction({
          type: 'item',
          itemId,
          targetPartyIndex,
        });
      },
      onClose: () => {
        this.uiMode = 'command';
      },
    });
  }

  private advanceEventQueue(): void {
    this.activeStep = null;

    while (this.eventQueue.length > 0) {
      const ev = this.eventQueue.shift()!;
      if (this.startEvent(ev)) {
        return;
      }
    }

    this.enterNextInteractiveMode();
  }

  private startEvent(ev: BattleEvent): boolean {
    switch (ev.type) {
      case 'message':
        this.dialogue.open([ev.text], {
          textSpeed: this.context.getSaveState()?.options.textSpeed ?? 'fast',
        });
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 0,
          holdAfterCompleteMs: 0,
          type: 'message',
        };
        return true;

      case 'send_out': {
        const slot = this.resolveSendOutSlot(ev.side, ev.partyIndex);
        const sideVis =
          ev.side === 'player' ? this.playerVisuals[slot] : this.enemyVisuals[slot];
        const party =
          ev.side === 'player'
            ? this.battleState?.player.party
            : this.battleState?.enemy.party;
        const mon = party?.[ev.partyIndex];
        sideVis.activePartyIndex = ev.partyIndex;
        sideVis.speciesId = ev.speciesId;
        sideVis.level = ev.level;
        sideVis.fainted = false;
        if (mon) {
          sideVis.displayedHp = mon.currentHp;
          sideVis.maxHp = mon.stats.hp;
          sideVis.status = mon.status;
          if (ev.side === 'player' && slot === 0) {
            this.displayedPlayerExp = mon.exp;
          }
        }
        safePlaySfx(this.context, 'pokeball_click');
        this.context.playCry?.(ev.speciesId);
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 260,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;
      }

      case 'recall': {
        const visuals = ev.side === 'player' ? this.playerVisuals : this.enemyVisuals;
        const slot = visuals.findIndex((v) => v.activePartyIndex === ev.partyIndex);
        if (slot >= 0) {
          this.pendingRecallSlot[ev.side] = slot;
        }
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 200,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;
      }

      case 'use_move':
        this.attackAnim = {
          side: ev.side,
          slot: ev.activeSlot,
          moveType: ev.moveType,
          timerMs: 0,
        };
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 320,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'move_missed':
      case 'move_failed':
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 180,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'damage': {
        const targetVis = this.getSideVisual(ev.side, ev.partyIndex);
        targetVis.maxHp = ev.maxHp;
        this.hitFlashSide = ev.side;
        this.hitFlashSlot = this.getSideSlotIndex(ev.side, ev.partyIndex);
        this.hitFlashTimerMs = 0;
        const sfx =
          ev.effectiveness >= 2
            ? 'hit_super'
            : ev.effectiveness < 1 && ev.effectiveness > 0
              ? 'hit_weak'
              : 'hit_normal';
        safePlaySfx(this.context, sfx);
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 340,
          holdAfterCompleteMs: 0,
          type: 'hp',
          hpSide: ev.side,
          hpPartyIndex: ev.partyIndex,
          hpFrom: ev.hpBefore,
          hpTo: ev.hpAfter,
        };
        return true;
      }

      case 'heal': {
        const targetVis = this.getSideVisual(ev.side, ev.partyIndex);
        targetVis.maxHp = ev.maxHp;
        safePlaySfx(this.context, 'heal');
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 300,
          holdAfterCompleteMs: 0,
          type: 'hp',
          hpSide: ev.side,
          hpPartyIndex: ev.partyIndex,
          hpFrom: ev.hpBefore,
          hpTo: ev.hpAfter,
        };
        return true;
      }

      case 'hp_bar_animate': {
        const targetVis = this.getSideVisual(ev.side, ev.partyIndex);
        targetVis.maxHp = ev.maxHp;
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 320,
          holdAfterCompleteMs: 0,
          type: 'hp',
          hpSide: ev.side,
          hpPartyIndex: ev.partyIndex,
          hpFrom: ev.fromHp,
          hpTo: ev.toHp,
        };
        return true;
      }

      case 'stat_change':
        safePlaySfx(this.context, ev.stages >= 0 ? 'stat_up' : 'stat_down');
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 220,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'status_applied':
        this.getSideVisual(ev.side, ev.partyIndex).status = ev.status;
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 180,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'status_cured':
        this.getSideVisual(ev.side, ev.partyIndex).status = 'none';
        return false;

      case 'status_tick':
        this.hitFlashSide = ev.side;
        this.hitFlashSlot = this.getSideSlotIndex(ev.side, ev.partyIndex);
        this.hitFlashTimerMs = 0;
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 180,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'ability_trigger':
        if (ev.message) {
          this.dialogue.open([ev.message], { textSpeed: 'fast' });
          this.activeStep = {
            event: ev,
            elapsedMs: 0,
            durationMs: 0,
            holdAfterCompleteMs: 0,
            type: 'message',
          };
          return true;
        }
        return false;

      case 'weather_change':
      case 'weather_tick':
        this.visualWeather = ev.weather;
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 180,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'faint': {
        const visuals = ev.side === 'player' ? this.playerVisuals : this.enemyVisuals;
        const slot = visuals.findIndex((v) => v.activePartyIndex === ev.partyIndex);
        if (slot >= 0) {
          this.pendingRecallSlot[ev.side] = slot;
        }
        const vis = this.getSideVisual(ev.side, ev.partyIndex);
        vis.fainted = true;
        vis.displayedHp = 0;
        safePlaySfx(this.context, 'faint');
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 320,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;
      }

      case 'exp_gain':
        safePlaySfx(this.context, 'exp_tick');
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 380,
          holdAfterCompleteMs: 0,
          type: 'exp',
          expFrom: ev.expBefore,
          expTo: ev.expAfter,
        };
        return true;

      case 'level_up':
        safePlaySfx(this.context, 'level_up');
        for (const vis of this.playerVisuals) {
          if (vis.activePartyIndex === ev.partyIndex) {
            vis.level = ev.newLevel;
            vis.maxHp = ev.statsAfter.hp;
          }
        }
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 900,
          holdAfterCompleteMs: 0,
          type: 'level_up',
          levelUpData: {
            newLevel: ev.newLevel,
            statDeltas: ev.statDeltas,
            statsAfter: ev.statsAfter,
          },
        };
        return true;

      case 'learn_move_prompt': {
        if (!this.battleState) return false;
        const mon = this.battleState.player.party[ev.partyIndex];
        if (!mon) return false;
        this.uiMode = 'move_learn';
        this.moveLearnSubScene.enter({
          pokemon: mon,
          moveId: ev.moveId,
          mutatePokemon: !this.runner?.onMoveLearnChoice,
          onComplete: (outcome) => {
            const replaceIdx = outcome.learned ? (outcome.replaceIndex ?? null) : null;
            const res = this.runner?.onMoveLearnChoice?.(
              this.battleState!,
              ev.partyIndex,
              ev.moveId,
              replaceIdx,
            );
            if (res && 'state' in res && 'events' in res) {
              this.battleState = res.state;
              this.eventQueue.unshift(...res.events);
            }
            this.uiMode = 'playing';
            this.advanceEventQueue();
          },
        });
        return true;
      }

      case 'move_learned':
        return false;

      case 'evolution_ready': {
        if (!this.battleState) return false;
        const mon = this.battleState.player.party[ev.partyIndex];
        if (!mon) return false;
        this.uiMode = 'evolution';
        this.evolutionSubScene.enter({
          pokemon: mon,
          fromSpeciesId: ev.fromSpeciesId,
          toSpeciesId: ev.toSpeciesId,
          partyIndex: ev.partyIndex,
          onComplete: (outcome) => {
            const res = this.runner?.onEvolutionChoice?.(
              this.battleState!,
              ev.partyIndex,
              ev.fromSpeciesId,
              ev.toSpeciesId,
              outcome.evolved,
            );
            if (res && 'state' in res && 'events' in res) {
              this.battleState = res.state;
              this.eventQueue.unshift(...res.events);
            }
            safePlayBgm(this.context, this.battleState!.config.bgmKey);
            this.uiMode = 'playing';
            this.advanceEventQueue();
          },
        });
        return true;
      }

      case 'evolution_complete':
        for (const vis of this.playerVisuals) {
          if (vis.activePartyIndex === ev.partyIndex) {
            vis.speciesId = ev.toSpeciesId;
          }
        }
        return false;

      case 'throw_ball':
        safePlaySfx(this.context, 'pokeball_throw');
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 420 + ev.shakes * 420 + 360,
          holdAfterCompleteMs: 0,
          type: 'ball',
        };
        return true;

      case 'run_attempt':
        if (ev.success) {
          safePlaySfx(this.context, 'run');
        } else {
          safePlaySfx(this.context, 'bump');
        }
        this.activeStep = {
          event: ev,
          elapsedMs: 0,
          durationMs: 220,
          holdAfterCompleteMs: 0,
          type: 'anim',
        };
        return true;

      case 'sfx':
        safePlaySfx(this.context, ev.sfx);
        return false;

      case 'battle_end':
        this.dispatchBattleEnd();
        return false;
    }
  }

  private updatePlayingStep(dtMs: number, input: InputState): void {
    const step = this.activeStep;
    if (!step) {
      this.advanceEventQueue();
      return;
    }

    step.elapsedMs += dtMs;

    if (this.hitFlashSide) {
      this.hitFlashTimerMs += dtMs;
      if (this.hitFlashTimerMs >= 260) {
        this.hitFlashSide = null;
      }
    }
    if (this.attackAnim) {
      this.attackAnim.timerMs += dtMs;
      if (this.attackAnim.timerMs >= 320) {
        this.attackAnim = null;
      }
    }

    if (step.type === 'message') {
      if (this.dialogue.isActive()) {
        this.dialogue.update(dtMs, input);
      }
      if (!this.dialogue.isActive()) {
        this.advanceEventQueue();
      } else if (this.dialogue.isPageComplete()) {
        step.holdAfterCompleteMs += dtMs;
        if (this.autoAdvanceMessages && step.holdAfterCompleteMs >= 650) {
          this.dialogue.close();
          this.advanceEventQueue();
        }
      }
      return;
    }

    if (step.type === 'hp' && step.hpSide) {
      const t = Math.min(1, step.elapsedMs / Math.max(1, step.durationMs));
      const from = step.hpFrom ?? 0;
      const to = step.hpTo ?? 0;
      this.getSideVisual(step.hpSide, step.hpPartyIndex).displayedHp =
        from + (to - from) * t;
      if (t >= 1 || input.justPressed.a) {
        this.getSideVisual(step.hpSide, step.hpPartyIndex).displayedHp = to;
        this.advanceEventQueue();
      }
      return;
    }

    if (step.type === 'exp') {
      const t = Math.min(1, step.elapsedMs / Math.max(1, step.durationMs));
      const from = step.expFrom ?? this.displayedPlayerExp;
      const to = step.expTo ?? this.displayedPlayerExp;
      this.displayedPlayerExp = from + (to - from) * t;
      if (t >= 1 || input.justPressed.a) {
        this.displayedPlayerExp = to;
        this.advanceEventQueue();
      }
      return;
    }

    if (step.type === 'ball' && step.event.type === 'throw_ball') {
      const ev = step.event;
      // Trigger shake / catch SFX milestones
      const prevShakes = Math.floor(Math.max(0, step.elapsedMs - dtMs - 420) / 420);
      const currShakes = Math.floor(Math.max(0, step.elapsedMs - 420) / 420);
      if (
        currShakes > prevShakes &&
        currShakes >= 1 &&
        currShakes <= ev.shakes
      ) {
        safePlaySfx(this.context, 'pokeball_shake');
      }
      if (
        ev.caught &&
        step.elapsedMs - dtMs < 420 + ev.shakes * 420 &&
        step.elapsedMs >= 420 + ev.shakes * 420
      ) {
        safePlaySfx(this.context, 'catch_success');
      }
      if (step.elapsedMs >= step.durationMs || input.justPressed.a) {
        if (ev.caught) {
          safePlaySfx(this.context, 'catch_success');
        }
        this.advanceEventQueue();
      }
      return;
    }

    if (step.type === 'level_up') {
      if (input.justPressed.a || input.justPressed.b || step.elapsedMs >= 1600) {
        this.advanceEventQueue();
      }
      return;
    }

    if (step.elapsedMs >= step.durationMs || input.justPressed.a) {
      this.advanceEventQueue();
    }
  }

  private updateRootCommand(input: InputState): void {
    if (!this.battleState) return;
    if (input.justPressed.b && this.activeCommandSlotIndex > 0) {
      this.activeCommandSlotIndex = 0;
      this.queuedPrimaryAction = null;
      safePlaySfx(this.context, 'cancel');
      return;
    }
    if (input.justPressed.left || input.justPressed.right) {
      this.rootCursor ^= 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.up || input.justPressed.down) {
      this.rootCursor ^= 2;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (!input.justPressed.a) return;

    const cmd = ROOT_COMMANDS[this.rootCursor];
    safePlaySfx(this.context, 'confirm');

    if (cmd === 'FIGHT') {
      this.moveCursor = 0;
      this.uiMode = 'fight';
    } else if (cmd === 'BAG') {
      this.openBagSelector();
    } else if (cmd === 'POKéMON') {
      this.openPartySelector('battle_switch');
    } else if (cmd === 'RUN') {
      if (!this.battleState.config.canRun) {
        safePlaySfx(this.context, 'bump');
        this.enqueueEvents([
          {
            type: 'message',
            text: "No! There's no running from a TRAINER battle!",
          },
        ]);
      } else {
        this.submitTurnAction({ type: 'run' });
      }
    }
  }

  private updateFightMenu(input: InputState): void {
    if (!this.battleState) return;
    const controlSlot = this.getActiveControlSlot();
    const activeMon =
      this.battleState.player.party[
        this.battleState.player.activeIndices[controlSlot] ?? 0
      ];
    if (!activeMon) return;

    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.uiMode = 'command';
      return;
    }
    if (input.justPressed.left || input.justPressed.right) {
      this.moveCursor ^= 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.up || input.justPressed.down) {
      this.moveCursor ^= 2;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (!input.justPressed.a) return;

    const slot = activeMon.moves[this.moveCursor];
    if (!slot) {
      safePlaySfx(this.context, 'bump');
      return;
    }

    const totalPp = activeMon.moves.reduce((sum, m) => sum + m.pp, 0);
    if (slot.pp <= 0 && totalPp > 0) {
      safePlaySfx(this.context, 'bump');
      this.enqueueEvents([
        { type: 'message', text: "There's no PP left for this move!" },
      ]);
      return;
    }

    safePlaySfx(this.context, 'confirm');
    const aliveEnemies = this.getAliveEnemySlots();
    const moveData = this.context.data.getMove(slot.moveId);
    const needsTarget =
      this.battleState.config.type === 'double' &&
      aliveEnemies.length > 1 &&
      (!moveData?.target || moveData.target === 'single_enemy');
    if (needsTarget) {
      this.pendingMoveIndex = this.moveCursor;
      this.targetCursor = aliveEnemies[0] ?? 0;
      this.uiMode = 'target';
      return;
    }
    this.submitSlotAction(
      this.battleState.config.type === 'double'
        ? {
            type: 'fight',
            moveIndex: this.moveCursor,
            targetIndex: aliveEnemies[0] ?? 0,
          }
        : { type: 'fight', moveIndex: this.moveCursor },
    );
  }

  private updateTargetMenu(input: InputState): void {
    if (!this.battleState) return;
    const aliveEnemies = this.getAliveEnemySlots();
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.uiMode = 'fight';
      return;
    }
    if (
      (input.justPressed.left ||
        input.justPressed.right ||
        input.justPressed.up ||
        input.justPressed.down) &&
      aliveEnemies.length > 1
    ) {
      const idx = aliveEnemies.indexOf(this.targetCursor);
      this.targetCursor = aliveEnemies[(idx + 1) % aliveEnemies.length];
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (!input.justPressed.a) return;
    safePlaySfx(this.context, 'confirm');
    this.submitSlotAction({
      type: 'fight',
      moveIndex: this.pendingMoveIndex,
      targetIndex: this.targetCursor,
    });
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;
    if (!this.battleState) return;

    switch (this.uiMode) {
      case 'bag':
        this.bagSubScene.update(dtMs, input);
        break;
      case 'party':
      case 'forced_switch':
        this.partySubScene.update(dtMs, input);
        break;
      case 'move_learn':
        this.moveLearnSubScene.update(dtMs, input);
        break;
      case 'evolution':
        this.evolutionSubScene.update(dtMs, input);
        break;
      case 'playing':
        this.updatePlayingStep(dtMs, input);
        break;
      case 'command':
        this.updateRootCommand(input);
        break;
      case 'fight':
        this.updateFightMenu(input);
        break;
      case 'target':
        this.updateTargetMenu(input);
        break;
      case 'ended':
        this.dispatchBattleEnd();
        break;
    }
  }

  private renderBattlefield(ctx: CanvasRenderingContext2D): void {
    if (!this.battleState) return;
    const bgKey = this.battleState.config.bgKey;

    if (this.context.sprites?.drawBattleBackground) {
      this.context.sprites.drawBattleBackground(ctx, bgKey, GBA_WIDTH, 112);
    } else {
      const isCave = bgKey.includes('cave');
      const isWater = bgKey.includes('water') || bgKey.includes('surf');
      const isGym = bgKey.includes('gym');

      ctx.fillStyle = isCave
        ? '#584c40'
        : isWater
          ? '#60b8f0'
          : isGym
            ? '#d0d8e0'
            : '#c0ece0';
      ctx.fillRect(0, 0, GBA_WIDTH, 112);
      ctx.fillStyle = isCave
        ? '#403830'
        : isWater
          ? '#4090d8'
          : isGym
            ? '#b0bcc8'
            : '#98d890';
      ctx.fillRect(0, 74, GBA_WIDTH, 38);

      // Enemy & Player terrain platforms
      ctx.fillStyle = isCave ? '#88745c' : isWater ? '#90d8f8' : '#78c068';
      ctx.fillRect(140, 52, 86, 16);
      ctx.fillRect(16, 94, 96, 18);
    }

    // Weather particles
    if (this.visualWeather === 'rain') {
      ctx.fillStyle = '#80c8ff';
      for (let i = 0; i < 12; i++) {
        const rx = (i * 23 + Math.floor(this.timerMs * 0.2)) % GBA_WIDTH;
        const ry = (i * 19 + Math.floor(this.timerMs * 0.35)) % 108;
        ctx.fillRect(rx, ry, 1, 6);
      }
    } else if (this.visualWeather === 'sandstorm') {
      ctx.fillStyle = '#e0b868';
      for (let i = 0; i < 12; i++) {
        const sx = (i * 29 + Math.floor(this.timerMs * 0.25)) % GBA_WIDTH;
        const sy = (i * 13) % 104;
        ctx.fillRect(sx, sy, 3, 2);
      }
    } else if (this.visualWeather === 'sun') {
      ctx.fillStyle = 'rgba(255, 240, 140, 0.25)';
      ctx.fillRect(0, 0, GBA_WIDTH, 112);
    } else if (this.visualWeather === 'hail') {
      ctx.fillStyle = '#f0faff';
      for (let i = 0; i < 10; i++) {
        const hx = (i * 27 + Math.floor(this.timerMs * 0.12)) % GBA_WIDTH;
        const hy = (i * 17 + Math.floor(this.timerMs * 0.28)) % 106;
        ctx.fillRect(hx, hy, 2, 2);
      }
    }

    // Sprites (single or 2v2 double battle)
    const isDouble = this.battleState.config.type === 'double';
    const ballStep =
      this.activeStep?.type === 'ball' && this.activeStep.event.type === 'throw_ball'
        ? this.activeStep
        : null;

    if (isDouble) {
      const eCoords = [
        [118, 8],
        [174, 14],
      ] as const;
      for (let slot = 0; slot < 2; slot++) {
        const vis = this.enemyVisuals[slot];
        const mon =
          vis.activePartyIndex >= 0
            ? this.battleState.enemy.party[vis.activePartyIndex]
            : undefined;
        const flashHide =
          this.hitFlashSide === 'enemy' &&
          this.hitFlashSlot === slot &&
          Math.floor(this.hitFlashTimerMs / 45) % 2 === 1;
        if (mon && !vis.fainted && !flashHide && !ballStep) {
          const sp = this.context.data.getSpecies(vis.speciesId);
          const lungeX =
            this.attackAnim?.side === 'enemy' && this.attackAnim.slot === slot ? -5 : 0;
          renderPokemonSprite(
            ctx,
            this.context.sprites,
            sp,
            vis.speciesId,
            eCoords[slot][0] + lungeX,
            eCoords[slot][1],
            48,
            { shiny: mon.shiny },
          );
        }
      }

      const pCoords = [
        [10, 56],
        [62, 62],
      ] as const;
      for (let slot = 0; slot < 2; slot++) {
        const vis = this.playerVisuals[slot];
        const mon =
          vis.activePartyIndex >= 0
            ? this.battleState.player.party[vis.activePartyIndex]
            : undefined;
        const flashHide =
          this.hitFlashSide === 'player' &&
          this.hitFlashSlot === slot &&
          Math.floor(this.hitFlashTimerMs / 45) % 2 === 1;
        if (mon && !vis.fainted && !flashHide) {
          const sp = this.context.data.getSpecies(vis.speciesId);
          const lungeX =
            this.attackAnim?.side === 'player' && this.attackAnim.slot === slot ? 5 : 0;
          renderPokemonSprite(
            ctx,
            this.context.sprites,
            sp,
            vis.speciesId,
            pCoords[slot][0] + lungeX,
            pCoords[slot][1],
            48,
            { back: true, shiny: mon.shiny },
          );
        }
      }
    } else {
      const eMon = this.battleState.enemy.party[this.enemyVisual.activePartyIndex];
      const pMon = this.battleState.player.party[this.playerVisual.activePartyIndex];

      const enemyFlashHide =
        this.hitFlashSide === 'enemy' && Math.floor(this.hitFlashTimerMs / 45) % 2 === 1;

      if (eMon && !this.enemyVisual.fainted && !enemyFlashHide && !ballStep) {
        const sp = this.context.data.getSpecies(this.enemyVisual.speciesId);
        const lungeX = this.attackAnim?.side === 'enemy' ? -6 : 0;
        renderPokemonSprite(
          ctx,
          this.context.sprites,
          sp,
          this.enemyVisual.speciesId,
          144 + lungeX,
          6,
          64,
          { shiny: eMon.shiny },
        );
      }

      if (ballStep && ballStep.event.type === 'throw_ball') {
        const elapsed = ballStep.elapsedMs;
        let bx = 176;
        let by = 48;
        if (elapsed < 420) {
          const t = elapsed / 420;
          bx = Math.round(52 + (176 - 52) * t);
          by = Math.round(86 - Math.sin(t * Math.PI) * 52 + (48 - 86) * t);
        } else {
          const shakeT = (elapsed - 420) % 420;
          const wiggle =
            shakeT < 200 ? Math.round(Math.sin((shakeT / 200) * Math.PI * 2) * 3) : 0;
          bx += wiggle;
        }
        if (this.context.sprites?.drawPokeball) {
          this.context.sprites.drawPokeball(ctx, ballStep.event.itemId, bx, by);
        } else {
          drawFallbackPokeball(ctx, ballStep.event.itemId, bx, by, 7);
        }
      }

      const playerFlashHide =
        this.hitFlashSide === 'player' && Math.floor(this.hitFlashTimerMs / 45) % 2 === 1;
      if (pMon && !this.playerVisual.fainted && !playerFlashHide) {
        const sp = this.context.data.getSpecies(this.playerVisual.speciesId);
        const lungeX = this.attackAnim?.side === 'player' ? 6 : 0;
        renderPokemonSprite(
          ctx,
          this.context.sprites,
          sp,
          this.playerVisual.speciesId,
          30 + lungeX,
          48,
          64,
          { back: true, shiny: pMon.shiny },
        );
      }
    }

    // Attack type burst particles
    if (this.attackAnim) {
      const color = TYPE_COLORS[this.attackAnim.moveType]?.bg ?? '#f8d030';
      const tx = this.attackAnim.side === 'player' ? 178 : 58;
      const ty = this.attackAnim.side === 'player' ? 36 : 78;
      ctx.fillStyle = color;
      for (let i = 0; i < 4; i++) {
        const spread = Math.round((this.attackAnim.timerMs / 320) * 14);
        ctx.fillRect(tx - spread + i * 6, ty - spread + i * 4, 5, 5);
      }
    }
  }

  private renderHuds(ctx: CanvasRenderingContext2D): void {
    if (!this.battleState) return;
    if (this.battleState.config.type === 'double') {
      const controlSlot = this.getActiveControlSlot();
      const dblEnemyBoxImg = canDrawEmeraldImage(ctx)
        ? getEmeraldAsset('battle_ui/healthbox_doubles_opponent.png')
        : null;
      for (let slot = 0; slot < 2; slot++) {
        const vis = this.enemyVisuals[slot];
        const mon =
          vis.activePartyIndex >= 0
            ? this.battleState.enemy.party[vis.activePartyIndex]
            : undefined;
        if (!mon) continue;
        const hy = 3 + slot * 26;
        if (dblEnemyBoxImg) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(dblEnemyBoxImg, 6, hy - 1);
          const lvText = `Lv${vis.level}`;
          const rawName = getPokemonDisplayName(mon, this.context.data);
          const name = fitHudPokemonName(rawName, lvText, mon.gender, 11, 97);
          drawPixelText(ctx, name, 11, hy + 4, { color: EMERALD_PALETTE.textDark });
          drawGenderSymbol(ctx, mon.gender, 11 + measurePixelText(name) + 1, hy + 4);
          drawPixelText(ctx, lvText, 97, hy + 4, {
            color: EMERALD_PALETTE.textDark,
            align: 'right',
          });
          if (vis.status !== 'none') {
            drawStatusBadge(ctx, vis.status, 11, hy + 13);
          }
          drawHpBar(ctx, 35, hy + 14, 48, vis.displayedHp, vis.maxHp, true);
        } else {
          drawWindow(ctx, 6, hy, 104, 24, { style: 'hud' });
          const lvText = `Lv${vis.level}`;
          const rawName = getPokemonDisplayName(mon, this.context.data);
          const name = fitHudPokemonName(rawName, lvText, mon.gender, 12, 104);
          drawPixelText(ctx, name, 12, hy + 4, { color: EMERALD_PALETTE.textDark });
          drawPixelText(ctx, lvText, 104, hy + 4, {
            color: EMERALD_PALETTE.textDark,
            align: 'right',
          });
          if (vis.status !== 'none') {
            drawStatusBadge(ctx, vis.status, 12, hy + 13);
          }
          drawHpBar(ctx, 36, hy + 14, 54, vis.displayedHp, vis.maxHp, true);
        }
        if (this.uiMode === 'target' && this.targetCursor === slot) {
          drawCursorArrow(ctx, 2, hy + 7);
        }
      }

      for (let slot = 0; slot < 2; slot++) {
        const vis = this.playerVisuals[slot];
        const mon =
          vis.activePartyIndex >= 0
            ? this.battleState.player.party[vis.activePartyIndex]
            : undefined;
        if (!mon) continue;
        const hy = 54 + slot * 29;
        drawWindow(ctx, 122, hy, 114, 28, { style: 'hud' });
        const lvText = `Lv${vis.level}`;
        const rawName = getPokemonDisplayName(mon, this.context.data);
        const name = fitHudPokemonName(rawName, lvText, mon.gender, 128, 230);
        drawPixelText(ctx, name, 128, hy + 3, { color: EMERALD_PALETTE.textDark });
        drawGenderSymbol(ctx, mon.gender, 128 + measurePixelText(name) + 1, hy + 3);
        drawPixelText(ctx, lvText, 230, hy + 3, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });
        if (vis.status !== 'none') {
          drawStatusBadge(ctx, vis.status, 127, hy + 15);
          drawHpBar(ctx, 147, hy + 16, 36, vis.displayedHp, vis.maxHp, false);
        } else {
          drawHpBar(ctx, 128, hy + 16, 40, vis.displayedHp, vis.maxHp, true);
        }
        const shownHp = Math.max(0, Math.round(vis.displayedHp));
        drawPixelText(ctx, `${shownHp}/${vis.maxHp}`, 230, hy + 15, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });
        if (
          (this.uiMode === 'command' || this.uiMode === 'fight' || this.uiMode === 'target') &&
          controlSlot === slot
        ) {
          drawCursorArrow(ctx, 114, hy + 9);
        }
      }
      return;
    }

    const eMon = this.battleState.enemy.party[this.enemyVisual.activePartyIndex];
    const pMon = this.battleState.player.party[this.playerVisual.activePartyIndex];
    const save = this.context.getSaveState();

    const enemyBoxImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('battle_ui/healthbox_enemy.png')
      : null;
    const playerBoxImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('battle_ui/healthbox_player.png')
      : null;

    // Enemy HUD (top-left)
    if (eMon) {
      const eLvText = `Lv${this.enemyVisual.level}`;
      const eRawName = getPokemonDisplayName(eMon, this.context.data);
      if (enemyBoxImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(enemyBoxImg, 12, 14);
        const eName = fitHudPokemonName(eRawName, eLvText, eMon.gender, 16, 100);
        drawPixelText(ctx, eName, 16, 19, { color: EMERALD_PALETTE.textDark });
        drawGenderSymbol(ctx, eMon.gender, 16 + measurePixelText(eName) + 1, 19);
        drawPixelText(ctx, eLvText, 100, 19, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });

        if (this.enemyVisual.status !== 'none') {
          drawStatusBadge(ctx, this.enemyVisual.status, 16, 28);
        } else if (
          this.battleState.config.type === 'wild' &&
          save?.pokedexCaught.includes(eMon.speciesId)
        ) {
          drawFallbackPokeball(ctx, 'poke_ball', 20, 32, 3);
        }

        drawHpBar(
          ctx,
          38,
          29,
          46,
          this.enemyVisual.displayedHp,
          this.enemyVisual.maxHp,
          true,
        );
      } else {
        drawWindow(ctx, 6, 6, 108, 30, { style: 'hud' });
        const eName = fitHudPokemonName(eRawName, eLvText, eMon.gender, 12, 108);
        drawPixelText(ctx, eName, 12, 11, { color: EMERALD_PALETTE.textDark });
        drawGenderSymbol(ctx, eMon.gender, 12 + measurePixelText(eName) + 1, 11);
        drawPixelText(ctx, eLvText, 108, 11, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });

        if (this.enemyVisual.status !== 'none') {
          drawStatusBadge(ctx, this.enemyVisual.status, 12, 22);
        } else if (
          this.battleState.config.type === 'wild' &&
          save?.pokedexCaught.includes(eMon.speciesId)
        ) {
          drawFallbackPokeball(ctx, 'poke_ball', 16, 25, 3);
        }

        drawHpBar(
          ctx,
          36,
          23,
          56,
          this.enemyVisual.displayedHp,
          this.enemyVisual.maxHp,
          true,
        );
      }
    }

    // Player HUD (bottom-right above command bar)
    if (pMon) {
      const species = this.context.data.getSpecies(pMon.speciesId);
      const growthRate = species?.growthRate ?? 'medium_slow';
      const curFloor = expForLevel(growthRate, this.playerVisual.level);
      const nextFloor = expForLevel(
        growthRate,
        Math.min(100, this.playerVisual.level + 1),
      );
      const span = Math.max(1, nextFloor - curFloor);
      const expRatio = Math.max(
        0,
        Math.min(1, (this.displayedPlayerExp - curFloor) / span),
      );
      const shownHp = Math.max(0, Math.round(this.playerVisual.displayedHp));

      const pLvText = `Lv${this.playerVisual.level}`;
      const pRawName = getPokemonDisplayName(pMon, this.context.data);

      if (playerBoxImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(playerBoxImg, 128, 72);
        const pName = fitHudPokemonName(pRawName, pLvText, pMon.gender, 141, 224);
        drawPixelText(ctx, pName, 141, 77, { color: EMERALD_PALETTE.textDark });
        drawGenderSymbol(ctx, pMon.gender, 141 + measurePixelText(pName) + 1, 77);
        drawPixelText(ctx, pLvText, 224, 77, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });

        if (this.playerVisual.status !== 'none') {
          drawStatusBadge(ctx, this.playerVisual.status, 139, 86);
        }

        drawHpBar(
          ctx,
          161,
          87,
          46,
          this.playerVisual.displayedHp,
          this.playerVisual.maxHp,
          true,
        );

        drawPixelText(
          ctx,
          `${shownHp}/${this.playerVisual.maxHp}`,
          223,
          94,
          { color: EMERALD_PALETTE.textDark, align: 'right' },
        );

        // Fill strictly inside healthbox_player.png's baked EXP track (x=160..223, y=107..108)
        const expFillW =
          expRatio > 0 ? Math.max(1, Math.min(64, Math.round(64 * expRatio))) : 0;
        if (expFillW > 0) {
          ctx.fillStyle = EMERALD_PALETTE.expBlue;
          ctx.fillRect(160, 107, expFillW, 2);
          ctx.fillStyle = '#88d8ff';
          ctx.fillRect(160, 107, expFillW, 1);
        }
      } else {
        drawWindow(ctx, 122, 68, 114, 41, { style: 'hud' });
        const pName = fitHudPokemonName(pRawName, pLvText, pMon.gender, 128, 230);
        drawPixelText(ctx, pName, 128, 73, { color: EMERALD_PALETTE.textDark });
        drawGenderSymbol(ctx, pMon.gender, 128 + measurePixelText(pName) + 1, 73);
        drawPixelText(ctx, pLvText, 230, 73, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });

        if (this.playerVisual.status !== 'none') {
          drawStatusBadge(ctx, this.playerVisual.status, 128, 82);
        }

        drawHpBar(
          ctx,
          152,
          83,
          62,
          this.playerVisual.displayedHp,
          this.playerVisual.maxHp,
          true,
        );

        drawPixelText(
          ctx,
          `${shownHp}/${this.playerVisual.maxHp}`,
          228,
          91,
          { color: EMERALD_PALETTE.textDark, align: 'right' },
        );

        drawPixelText(ctx, 'EXP', 128, 100, {
          color: '#e8a020',
          shadowColor: null,
        });
        drawExpBar(ctx, 150, 101, 78, expRatio);
      }
    }
  }

  private renderCommandBar(ctx: CanvasRenderingContext2D): void {
    if (!this.battleState) return;
    const controlSlot = this.getActiveControlSlot();
    const controlPartyIndex =
      this.battleState.config.type === 'double'
        ? (this.battleState.player.activeIndices[controlSlot] ??
            this.playerVisual.activePartyIndex)
        : this.playerVisual.activePartyIndex;
    const pMon = this.battleState.player.party[controlPartyIndex];
    const pName = pMon ? getPokemonDisplayName(pMon, this.context.data) : 'POKéMON';

    if (this.uiMode === 'command') {
      // Authentic Emerald GBA double-bevel dark slate-teal battle prompt bar + standard command box
      ctx.fillStyle = '#283038';
      ctx.fillRect(0, 112, GBA_WIDTH, 48);
      drawWindow(ctx, 2, 113, 123, 45, {
        style: 'dark',
        fill: '#284858',
        borderOuter: '#d89830',
        borderInner: '#7898a8',
      });
      // Outer dark pixel rim around left box to match right GBA double-bevel frame
      ctx.fillStyle = '#486070';
      ctx.fillRect(5, 116, 117, 1);
      ctx.fillRect(5, 154, 117, 1);
      drawPixelText(ctx, 'What will', 10, 122, {
        color: '#f8f8f8',
        shadowColor: '#182830',
      });
      drawPixelText(ctx, `${pName.slice(0, 11)} do?`, 10, 136, {
        color: '#f8f8f8',
        shadowColor: '#182830',
      });

      drawWindow(ctx, 127, 113, 111, 45, { style: 'standard' });
      const coords = [
        [136, 122],
        [191, 122],
        [136, 138],
        [191, 138],
      ] as const;
      for (let i = 0; i < ROOT_COMMANDS.length; i++) {
        const [cx, cy] = coords[i];
        if (i === this.rootCursor) {
          drawCursorArrow(ctx, cx - 7, cy);
        }
        drawPixelText(ctx, ROOT_COMMANDS[i], cx, cy, {
          color: EMERALD_PALETTE.textDark,
        });
      }
      return;
    }

    if (this.uiMode === 'fight' && pMon) {
      ctx.fillStyle = '#283038';
      ctx.fillRect(0, 112, GBA_WIDTH, 48);
      drawWindow(ctx, 2, 113, 154, 45, { style: 'standard' });
      const moveCoords = [
        [13, 122],
        [86, 122],
        [13, 138],
        [86, 138],
      ] as const;
      for (let i = 0; i < 4; i++) {
        const [mx, my] = moveCoords[i];
        const slot = pMon.moves[i];
        if (i === this.moveCursor) {
          drawCursorArrow(ctx, mx - 7, my);
        }
        const label = slot
          ? getMoveDisplayName(slot.moveId, this.context.data).slice(0, 10)
          : '-';
        drawPixelText(ctx, label, mx, my, {
          color: slot ? EMERALD_PALETTE.textDark : EMERALD_PALETTE.borderMid,
        });
      }

      // Move inspector panel on right
      const activeSlot = pMon.moves[this.moveCursor];
      const moveData = activeSlot
        ? this.context.data.getMove(activeSlot.moveId)
        : undefined;
      drawWindow(ctx, 158, 113, 80, 45, { style: 'hud' });
      if (activeSlot && moveData) {
        drawPixelText(ctx, `PP ${activeSlot.pp}/${activeSlot.maxPp}`, 165, 119, {
          color:
            activeSlot.pp === 0
              ? EMERALD_PALETTE.textRed
              : EMERALD_PALETTE.textDark,
        });
        drawTypeBadge(ctx, moveData.type, 165, 130, 40);
        drawCategoryBadge(ctx, moveData.category, 209, 130);
        const pwrText = moveData.power > 0 ? `PWR ${moveData.power}` : 'PWR --';
        drawPixelText(ctx, pwrText, 165, 143, {
          color: EMERALD_PALETTE.borderMid,
        });
      }
      return;
    }

    if (this.uiMode === 'target') {
      ctx.fillStyle = '#283038';
      ctx.fillRect(0, 112, GBA_WIDTH, 48);
      drawWindow(ctx, 2, 113, 236, 45, { style: 'standard' });
      const targetIdx = this.battleState.enemy.activeIndices[this.targetCursor] ?? 0;
      const targetMon = this.battleState.enemy.party[targetIdx];
      const tName = targetMon
        ? getPokemonDisplayName(targetMon, this.context.data)
        : 'FOE';
      drawPixelText(ctx, `CHOOSE TARGET FOR ${pName}:`, 12, 122, {
        color: EMERALD_PALETTE.textDark,
      });
      drawCursorArrow(ctx, 12, 138);
      drawPixelText(ctx, `${tName} (SLOT ${this.targetCursor + 1})`, 22, 138, {
        color: EMERALD_PALETTE.textBlue,
      });
      return;
    }

    // Playing / Level-up / Ended
    ctx.fillStyle = '#283038';
    ctx.fillRect(0, 112, GBA_WIDTH, 48);
    if (this.activeStep?.type === 'level_up' && this.activeStep.levelUpData) {
      const { newLevel, statDeltas, statsAfter } = this.activeStep.levelUpData;
      const lvlMon =
        this.activeStep.event.type === 'level_up'
          ? this.battleState?.player.party[this.activeStep.event.partyIndex]
          : undefined;
      const lvlName = lvlMon
        ? getPokemonDisplayName(lvlMon, this.context.data)
        : pName;
      drawWindow(ctx, 2, 113, 236, 45, { style: 'emerald' });
      drawPixelText(
        ctx,
        `${lvlName} grew to Lv. ${newLevel}!`,
        12,
        122,
        { color: EMERALD_PALETTE.emeraldDeep },
      );

      // Classic Gen 3 stat gain popup
      drawWindow(ctx, 132, 30, 104, 80, { style: 'standard' });
      const rows: readonly [string, number, number][] = [
        ['HP', statDeltas.hp, statsAfter.hp],
        ['ATK', statDeltas.atk, statsAfter.atk],
        ['DEF', statDeltas.def, statsAfter.def],
        ['SPA', statDeltas.spa, statsAfter.spa],
        ['SPD', statDeltas.spd, statsAfter.spd],
        ['SPE', statDeltas.spe, statsAfter.spe],
      ];
      for (let i = 0; i < rows.length; i++) {
        const [lbl, d, total] = rows[i];
        const sy = 37 + i * 11;
        drawPixelText(ctx, lbl, 139, sy, { color: EMERALD_PALETTE.textDark });
        drawPixelText(ctx, `+${d}`, 182, sy, { color: EMERALD_PALETTE.emeraldDeep });
        drawPixelText(ctx, `${total}`, 228, sy, {
          color: EMERALD_PALETTE.textBlue,
          align: 'right',
        });
      }
      return;
    }

    if (this.dialogue.isActive()) {
      this.dialogue.render(ctx);
    } else {
      drawWindow(ctx, 2, 112, 236, 46, { style: 'standard' });
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.battleState) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
      return;
    }

    if (this.uiMode === 'bag') {
      this.bagSubScene.render(ctx);
      return;
    }
    if (this.uiMode === 'party' || this.uiMode === 'forced_switch') {
      this.partySubScene.render(ctx);
      return;
    }
    if (this.uiMode === 'move_learn') {
      this.moveLearnSubScene.render(ctx);
      return;
    }
    if (this.uiMode === 'evolution') {
      this.evolutionSubScene.render(ctx);
      return;
    }

    this.renderBattlefield(ctx);
    this.renderHuds(ctx);
    this.renderCommandBar(ctx);
  }
}
