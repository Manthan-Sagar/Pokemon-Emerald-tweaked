import { addItem, advancePartyEggs, getItemCount, type Rng } from '../core';
import { EMERALD_DATA, getItem } from '../data';
import {
  OverworldRenderer,
  type OverworldEmote,
  type OverworldNpcOverride,
  type OverworldTransition,
} from '../render';
import type {
  AudioController,
  AudioTrackId,
  Direction,
  InputState,
  MapData,
  MapNpc,
  PlayerSaveState,
  ScriptAction,
  TileType,
  TrainerConfig,
} from '../types';
import { MapPopupBanner } from '../ui';
import {
  SCRIPTS_BY_ID,
  canStepTo,
  getItemBallAt,
  getLedgeDirection,
  getMapById,
  getNpcAt,
  getSignAt,
  getTileAt,
  getTrainerSightHit,
  getTriggerAt,
  getWarpAt,
  isCutTree,
  isRockSmash,
  isStrengthBoulder,
  isTallGrassTile,
  isWaterTile,
  rollWildEncounter,
  type PassabilityOptions,
} from '../world';

const DIR_DELTAS: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

const OPPOSITE_DIR: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const WALK_STEP_MS = 160;
const RUN_STEP_MS = 95;
const BIKE_STEP_MS = 65;
const LEDGE_JUMP_MS = 260;

export interface OverworldHost {
  getSaveState(): PlayerSaveState | null;
  getRng(): Rng;
  getAudio(): AudioController;
  getPopupBanner(): MapPopupBanner;
  runScript(actions: readonly ScriptAction[], onComplete?: () => void): void;
  openDialogue(lines: string[], speaker?: string, onComplete?: () => void): void;
  startWildBattle(speciesId: string, level: number, map: MapData): void;
  startTrainerNpcBattle(npc: MapNpc, trainer: TrainerConfig, map: MapData): void;
  openStartMenu(): void;
  openPc(): void;
}

/**
 * Manages tile movement, running/Mach Bike, ledges, warps, trainer sight lines,
 * wild grass encounters, and A-button interactions on the overworld map.
 */
export class OverworldController {
  private readonly renderer: OverworldRenderer;
  private readonly host: OverworldHost;

  private visualX = 0;
  private visualY = 0;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private toY = 0;
  private moving = false;
  private running = false;
  private biking = false;
  private surfing = false;
  private stepElapsedMs = 0;
  private stepDurationMs = WALK_STEP_MS;
  private isLedgeHop = false;
  private stepFrame = 0;

  private currentBgm: AudioTrackId = 'none';
  private lastRegionShown = '';
  private npcOverrides: Record<string, OverworldNpcOverride> = {};
  private emotes: OverworldEmote[] = [];
  private transition: OverworldTransition | null = null;
  private clearedObstacleKeys = new Set<string>();
  private warpFadeTimer: {
    phase: 'out' | 'in';
    elapsedMs: number;
    durationMs: number;
    targetMapId: string;
    targetX: number;
    targetY: number;
    targetFacing?: Direction;
  } | null = null;
  private encounterFlashTimer: {
    elapsedMs: number;
    durationMs: number;
    onDone: () => void;
  } | null = null;

  constructor(renderer: OverworldRenderer, host: OverworldHost) {
    this.renderer = renderer;
    this.host = host;
  }

  getNpcOverrides(): Record<string, OverworldNpcOverride> {
    return this.npcOverrides;
  }

  isBiking(): boolean {
    return this.biking;
  }

  isMoving(): boolean {
    return this.moving;
  }

  setEmote(emote: OverworldEmote | null): void {
    this.emotes = emote ? [emote] : [];
  }

  setFade(transition: OverworldTransition | null): void {
    this.transition = transition;
  }

  toggleBike(): boolean {
    const save = this.host.getSaveState();
    const map = save ? getMapById(save.mapId) : undefined;
    if (!save || !map) return false;
    const hasBike =
      Boolean(save.flags.has_mach_bike || save.flags.mauville_mach_bike) ||
      getItemCount(save, 'mach_bike') > 0;
    if (!hasBike || map.allowBike === false) {
      return false;
    }
    this.biking = !this.biking;
    this.host.getAudio().playSfx('confirm');
    return true;
  }

  syncToSave(showBanner = true): void {
    const save = this.host.getSaveState();
    if (!save) return;
    this.visualX = save.x;
    this.visualY = save.y;
    this.fromX = save.x;
    this.fromY = save.y;
    this.toX = save.x;
    this.toY = save.y;
    this.moving = false;
    this.isLedgeHop = false;
    this.npcOverrides = {};
    this.clearedObstacleKeys.clear();

    const map = getMapById(save.mapId);
    if (!map) return;

    this.surfing = isWaterTile(getTileAt(map, save.x, save.y));
    if (map.allowBike === false) {
      this.biking = false;
    }

    if (map.bgmKey !== this.currentBgm) {
      this.currentBgm = map.bgmKey;
      this.host.getAudio().playBgm(map.bgmKey);
    }

    if (showBanner) {
      const regionKey = `${map.regionSection ?? map.name}:${map.name}`;
      if (regionKey !== this.lastRegionShown) {
        this.lastRegionShown = regionKey;
        this.host
          .getPopupBanner()
          .show(map.name, map.regionSection ?? 'HOENN');
      }
    }
  }

  warpImmediate(
    mapId: string,
    x: number,
    y: number,
    facing?: Direction,
    showBanner = true,
  ): void {
    const save = this.host.getSaveState();
    if (!save) return;
    save.mapId = mapId;
    save.x = x;
    save.y = y;
    if (facing) {
      save.facing = facing;
    }
    this.syncToSave(showBanner);
  }

  movePlayerStepByScript(direction: Direction): void {
    const save = this.host.getSaveState();
    if (!save) return;
    const map = getMapById(save.mapId);
    save.facing = direction;
    if (!map) return;
    const d = DIR_DELTAS[direction];
    const nx = save.x + d.dx;
    const ny = save.y + d.dy;
    if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height) {
      save.x = nx;
      save.y = ny;
      this.visualX = nx;
      this.visualY = ny;
      this.stepFrame = (this.stepFrame + 1) % 4;
    }
  }

  moveNpcStepByScript(npcId: string, direction: Direction): void {
    const save = this.host.getSaveState();
    const map = save ? getMapById(save.mapId) : undefined;
    const npc = map?.npcs.find((n) => n.id === npcId);
    const cur = this.npcOverrides[npcId];
    const cx = cur?.x ?? npc?.x ?? 0;
    const cy = cur?.y ?? npc?.y ?? 0;
    const d = DIR_DELTAS[direction];
    this.npcOverrides[npcId] = {
      ...cur,
      x: cx + d.dx,
      y: cy + d.dy,
      visualX: cx + d.dx,
      visualY: cy + d.dy,
      facing: direction,
      stepFrame: ((cur?.stepFrame ?? 0) + 1) % 4,
    };
  }

  faceTarget(target: 'player' | string, direction: Direction): void {
    const save = this.host.getSaveState();
    if (!save) return;
    if (target === 'player') {
      save.facing = direction;
      return;
    }
    const cur = this.npcOverrides[target];
    this.npcOverrides[target] = { ...cur, facing: direction };
  }

  private getEffectiveMap(map: MapData): MapData {
    if (this.clearedObstacleKeys.size === 0) return map;
    const replacement: TileType = map.mapType === 'cave' ? 'cave_floor' : 'ground';
    const tiles = map.tiles.map((row, y) =>
      row.map((tile, x) =>
        this.clearedObstacleKeys.has(`${x},${y}`) ? replacement : tile,
      ),
    );
    return { ...map, tiles };
  }

  private getPassabilityOptions(save: PlayerSaveState): PassabilityOptions {
    return {
      canSurf: this.surfing || save.badges.includes('balance'),
    };
  }

  private getPressedDirection(input: InputState): Direction | null {
    if (input.held.up || input.justPressed.up) return 'up';
    if (input.held.down || input.justPressed.down) return 'down';
    if (input.held.left || input.justPressed.left) return 'left';
    if (input.held.right || input.justPressed.right) return 'right';
    return null;
  }

  private isRunningUnlocked(save: PlayerSaveState): boolean {
    return (
      Boolean(save.flags.got_running_shoes) ||
      getItemCount(save, 'running_shoes') > 0
    );
  }

  update(dtMs: number, input: InputState): void {
    const save = this.host.getSaveState();
    if (!save) return;

    if (this.encounterFlashTimer) {
      this.encounterFlashTimer.elapsedMs += dtMs;
      const p = Math.min(
        1,
        this.encounterFlashTimer.elapsedMs / this.encounterFlashTimer.durationMs,
      );
      this.transition = { kind: 'encounter_flash', progress: p };
      if (p >= 1) {
        const cb = this.encounterFlashTimer.onDone;
        this.encounterFlashTimer = null;
        this.transition = null;
        cb();
      }
      return;
    }

    if (this.warpFadeTimer) {
      this.warpFadeTimer.elapsedMs += dtMs;
      const p = Math.min(
        1,
        this.warpFadeTimer.elapsedMs / this.warpFadeTimer.durationMs,
      );
      if (this.warpFadeTimer.phase === 'out') {
        this.transition = { kind: 'fade_black', progress: p };
        if (p >= 1) {
          this.warpImmediate(
            this.warpFadeTimer.targetMapId,
            this.warpFadeTimer.targetX,
            this.warpFadeTimer.targetY,
            this.warpFadeTimer.targetFacing,
            true,
          );
          this.warpFadeTimer.phase = 'in';
          this.warpFadeTimer.elapsedMs = 0;
        }
      } else {
        this.transition = { kind: 'fade_black', progress: 1 - p };
        if (p >= 1) {
          this.warpFadeTimer = null;
          this.transition = null;
        }
      }
      return;
    }

    if (this.moving) {
      this.stepElapsedMs += dtMs;
      const t = Math.min(1, this.stepElapsedMs / this.stepDurationMs);
      this.visualX = this.fromX + (this.toX - this.fromX) * t;
      this.visualY = this.fromY + (this.toY - this.fromY) * t;
      if (this.isLedgeHop) {
        this.visualY -= Math.sin(t * Math.PI) * 0.55;
      }

      if (t >= 1) {
        this.finishStep(save);
      }
      return;
    }

    if (input.justPressed.start) {
      this.host.getAudio().playSfx('confirm');
      this.host.openStartMenu();
      return;
    }

    if (input.justPressed.select) {
      this.toggleBike();
      return;
    }

    if (input.justPressed.a) {
      this.handleInteract(save);
      return;
    }

    const dir = this.getPressedDirection(input);
    if (dir) {
      this.tryBeginStep(dir, save, input.held.b);
    }
  }

  private tryBeginStep(
    dir: Direction,
    save: PlayerSaveState,
    holdB: boolean,
  ): void {
    const rawMap = getMapById(save.mapId);
    if (!rawMap) return;
    const map = this.getEffectiveMap(rawMap);

    save.facing = dir;
    const delta = DIR_DELTAS[dir];
    const nx = save.x + delta.dx;
    const ny = save.y + delta.dy;

    const targetTile = getTileAt(map, nx, ny);
    const ledgeDir = getLedgeDirection(targetTile);
    if (ledgeDir === dir) {
      const landX = nx + delta.dx;
      const landY = ny + delta.dy;
      if (
        canStepTo(map, landX, landY, save.flags, {
          direction: dir,
          ...this.getPassabilityOptions(save),
        })
      ) {
        this.fromX = save.x;
        this.fromY = save.y;
        this.toX = landX;
        this.toY = landY;
        this.moving = true;
        this.isLedgeHop = true;
        this.running = false;
        this.stepElapsedMs = 0;
        this.stepDurationMs = LEDGE_JUMP_MS;
        this.stepFrame = (this.stepFrame + 1) % 4;
        this.host.getAudio().playSfx('ledge');
        return;
      }
    }

    const passOpts: PassabilityOptions = {
      direction: dir,
      ...this.getPassabilityOptions(save),
    };
    if (!canStepTo(map, nx, ny, save.flags, passOpts)) {
      this.host.getAudio().playSfx('bump');
      return;
    }

    const canRun =
      map.allowRunning !== false && holdB && this.isRunningUnlocked(save);
    this.fromX = save.x;
    this.fromY = save.y;
    this.toX = nx;
    this.toY = ny;
    this.moving = true;
    this.isLedgeHop = false;
    this.running = canRun && !this.biking;
    this.stepElapsedMs = 0;
    this.stepDurationMs = this.biking
      ? BIKE_STEP_MS
      : this.running
        ? RUN_STEP_MS
        : WALK_STEP_MS;
    this.stepFrame = (this.stepFrame + 1) % 4;
  }

  private finishStep(save: PlayerSaveState): void {
    this.moving = false;
    this.isLedgeHop = false;
    save.x = this.toX;
    save.y = this.toY;
    this.visualX = this.toX;
    this.visualY = this.toY;
    save.stepCount = (save.stepCount ?? 0) + 1;

    if (save.repelSteps > 0) {
      save.repelSteps -= 1;
      if (save.repelSteps === 0) {
        this.host.openDialogue(["REPEL's effect wore off!"]);
        return;
      }
    }

    const rawMap = getMapById(save.mapId);
    if (!rawMap) return;
    const map = this.getEffectiveMap(rawMap);

    const tile = getTileAt(map, save.x, save.y);
    this.surfing = isWaterTile(tile);

    // 1. Warps (doors, stairs, route transitions)
    const warp = getWarpAt(map, save.x, save.y, save.flags);
    if (warp) {
      const sfx =
        warp.transition === 'stairs'
          ? 'stairs'
          : warp.transition === 'door'
            ? 'door'
            : null;
      if (sfx) {
        this.host.getAudio().playSfx(sfx);
      }
      this.warpFadeTimer = {
        phase: 'out',
        elapsedMs: 0,
        durationMs: 140,
        targetMapId: warp.targetMapId,
        targetX: warp.targetX,
        targetY: warp.targetY,
        targetFacing: warp.targetFacing,
      };
      return;
    }

    // 2. Step triggers (story events like Birch rescue)
    const trigger = getTriggerAt(map, save.x, save.y, save.flags);
    if (trigger) {
      const script = SCRIPTS_BY_ID[trigger.scriptId];
      if (script) {
        this.host.runScript(script.actions);
        return;
      }
    }

    // 2b. Egg hatching announcement (run after early-return checks so hatch dialogue is never swallowed)
    const hatchedEggs = advancePartyEggs(save, 1);
    if (hatchedEggs.length > 0) {
      this.host.getAudio().playSfx('level_up');
      this.host.openDialogue([
        'Huh?',
        `...${hatchedEggs.map((h) => h.name).join(' and ')} hatched from the EGG!`,
      ]);
      return;
    }

    const hasUsableBattler = save.party.some((m) => m.currentHp > 0 && !m.isEgg);

    // 3. Trainer line-of-sight
    const sightHit = hasUsableBattler
      ? getTrainerSightHit(
          map,
          save.x,
          save.y,
          save.flags,
          save.defeatedTrainers,
        )
      : null;
    if (sightHit) {
      this.setEmote({ target: sightHit.npc.id, emote: 'exclamation', progress: 0.5 });
      this.host.getAudio().playSfx('exclamation');
      this.host.openDialogue(
        sightHit.trainer.introDialogue.length > 0
          ? sightHit.trainer.introDialogue
          : [`${sightHit.trainer.trainerClass} ${sightHit.trainer.name} challenges you!`],
        sightHit.trainer.name,
        () => {
          this.setEmote(null);
          this.host.startTrainerNpcBattle(sightHit.npc, sightHit.trainer, map);
        },
      );
      return;
    }

    // 4. Wild tall grass / cave / surf encounters
    if (hasUsableBattler && map.encounters) {
      const method = isTallGrassTile(tile)
        ? 'land'
        : isWaterTile(tile)
          ? 'surf'
          : map.mapType === 'cave' && tile === 'cave_floor'
            ? 'land'
            : null;

      if (method) {
        const rate = map.encounters.encounterRate ?? (map.mapType === 'cave' ? 12 : 20);
        const prob = Math.min(0.35, rate / 180);
        const rng = this.host.getRng();
        if (rng.chance(prob)) {
          const rolled = rollWildEncounter(map.encounters, method, rng);
          if (rolled) {
            const leadLevel = save.party.find((m) => m.currentHp > 0 && !m.isEgg)?.level ?? 1;
            if (save.repelSteps > 0 && rolled.level < leadLevel) {
              return;
            }
            this.host.getAudio().playSfx('exclamation');
            this.encounterFlashTimer = {
              elapsedMs: 0,
              durationMs: 220,
              onDone: () => {
                this.host.startWildBattle(rolled.speciesId, rolled.level, map);
              },
            };
          }
        }
      }
    }
  }

  private handleInteract(save: PlayerSaveState): void {
    const rawMap = getMapById(save.mapId);
    if (!rawMap) return;
    const map = this.getEffectiveMap(rawMap);

    const delta = DIR_DELTAS[save.facing];
    const tx = save.x + delta.dx;
    const ty = save.y + delta.dy;

    // 1. NPC ahead
    const npc = getNpcAt(map, tx, ty, save.flags);
    if (npc) {
      this.interactWithNpc(npc, save, map);
      return;
    }

    // 2. Item ball ahead
    const ball = getItemBallAt(map, tx, ty, save.flags);
    if (ball) {
      save.flags[ball.flag] = true;
      addItem(save, ball.itemId, ball.quantity);
      if (ball.itemId === 'mach_bike') {
        save.flags.has_mach_bike = true;
      }
      const itemName = (getItem(ball.itemId)?.name ?? ball.itemId).toUpperCase();
      this.host.getAudio().playSfx('item_get');
      this.host.openDialogue([
        `${save.name.toUpperCase()} found ${ball.quantity > 1 ? `${ball.quantity} ` : ''}${itemName}!`,
      ]);
      return;
    }

    // 3. Heal machine or NPC behind counter ahead
    const targetTile = getTileAt(map, tx, ty);
    if (targetTile === 'counter') {
      const npcBehindCounter = getNpcAt(
        map,
        tx + delta.dx,
        ty + delta.dy,
        save.flags,
      );
      if (npcBehindCounter) {
        this.interactWithNpc(npcBehindCounter, save, map);
        return;
      }
    }
    if (targetTile === 'heal_machine') {
      const nurseScript = SCRIPTS_BY_ID.script_pokecenter_nurse;
      if (nurseScript) {
        this.host.runScript(nurseScript.actions);
        return;
      }
    }

    // 4. Sign / TV / Bookshelf / Mailbox ahead
    const sign = getSignAt(map, tx, ty);
    if (sign) {
      this.host.getAudio().playSfx('confirm');
      this.host.openDialogue(sign.text);
      return;
    }

    // 5. PC Terminal fallback
    if (targetTile === 'pc_terminal') {
      this.host.getAudio().playSfx('confirm');
      this.host.openPc();
      return;
    }

    // 6. HM01 Cut tree
    if (isCutTree(targetTile)) {
      const cutter = save.party.find(
        (m) => !m.isEgg && m.moves.some((slot) => slot.moveId === 'cut'),
      );
      if (save.badges.includes('stone') && cutter) {
        const monName = (cutter.nickname || EMERALD_DATA.getSpecies(cutter.speciesId).name).toUpperCase();
        this.host.getAudio().playSfx('hit_super');
        this.clearedObstacleKeys.add(`${tx},${ty}`);
        this.host.openDialogue([`${monName} used CUT!`]);
      } else {
        this.host.openDialogue([
          'This tree looks like it can be CUT down with the STONE BADGE and HM01 CUT.',
        ]);
      }
      return;
    }

    // 7. HM06 Rock Smash boulder
    if (isRockSmash(targetTile)) {
      const smasher = save.party.find(
        (m) => !m.isEgg && m.moves.some((slot) => slot.moveId === 'rock_smash'),
      );
      if (save.badges.includes('dynamo') && smasher) {
        const monName = (smasher.nickname || EMERALD_DATA.getSpecies(smasher.speciesId).name).toUpperCase();
        this.host.getAudio().playSfx('hit_super');
        this.clearedObstacleKeys.add(`${tx},${ty}`);
        this.host.openDialogue([`${monName} used ROCK SMASH!`]);
      } else {
        this.host.openDialogue([
          'A cracked boulder! It could be smashed with the DYNAMO BADGE and HM06 ROCK SMASH.',
        ]);
      }
      return;
    }

    // 7b. HM04 Strength boulder
    if (isStrengthBoulder(targetTile)) {
      const pusher = save.party.find(
        (m) => !m.isEgg && m.moves.some((slot) => slot.moveId === 'strength'),
      );
      if (save.badges.includes('heat') && pusher) {
        const monName = (pusher.nickname || EMERALD_DATA.getSpecies(pusher.speciesId).name).toUpperCase();
        this.host.getAudio().playSfx('hit_normal');
        this.clearedObstacleKeys.add(`${tx},${ty}`);
        this.host.openDialogue([`${monName} used STRENGTH! The boulder moved aside!`]);
      } else {
        this.host.openDialogue([
          "It's a big boulder! A POKéMON with HM04 STRENGTH and the HEAT BADGE can move it.",
        ]);
      }
      return;
    }

    // 8. Hidden item ball right under or ahead
    const hiddenBall = map.itemBalls.find(
      (b) => b.hidden && !save.flags[b.flag] && b.x === tx && b.y === ty,
    );
    if (hiddenBall) {
      save.flags[hiddenBall.flag] = true;
      addItem(save, hiddenBall.itemId, hiddenBall.quantity);
      const itemName = (getItem(hiddenBall.itemId)?.name ?? hiddenBall.itemId).toUpperCase();
      this.host.getAudio().playSfx('item_get');
      this.host.openDialogue([
        `${save.name.toUpperCase()} found a hidden ${itemName}!`,
      ]);
    }
  }

  private interactWithNpc(
    npc: MapNpc,
    save: PlayerSaveState,
    map: MapData,
  ): void {
    this.npcOverrides[npc.id] = {
      ...this.npcOverrides[npc.id],
      facing: OPPOSITE_DIR[save.facing],
    };

    if (npc.scriptId && SCRIPTS_BY_ID[npc.scriptId]) {
      this.host.runScript(SCRIPTS_BY_ID[npc.scriptId].actions);
      return;
    }

    if (npc.healCenter) {
      const script = SCRIPTS_BY_ID.script_pokecenter_nurse;
      if (script) {
        this.host.runScript(script.actions);
        return;
      }
    }

    if (npc.pcAccess) {
      const script = SCRIPTS_BY_ID.script_pc_terminal;
      if (script) {
        this.host.runScript(script.actions);
        return;
      }
    }

    if (npc.shopItems && npc.shopItems.length > 0) {
      this.host.runScript([
        { type: 'dialogue', speaker: npc.name, lines: npc.dialogue.length > 0 ? npc.dialogue : ['Welcome!'] },
        { type: 'open_shop', items: npc.shopItems },
      ]);
      return;
    }

    if (npc.givesItem) {
      const gift = npc.givesItem;
      if (!save.flags[gift.flag]) {
        const actions: ScriptAction[] = [];
        if (gift.dialogueBefore && gift.dialogueBefore.length > 0) {
          actions.push({ type: 'dialogue', speaker: npc.name, lines: gift.dialogueBefore });
        }
        actions.push({ type: 'give_item', itemId: gift.itemId, quantity: gift.quantity ?? 1 });
        actions.push({ type: 'set_flag', flag: gift.flag, value: true });
        if (gift.dialogueAfter && gift.dialogueAfter.length > 0) {
          actions.push({ type: 'dialogue', speaker: npc.name, lines: gift.dialogueAfter });
        }
        this.host.runScript(actions);
        return;
      }
      if (gift.dialogueAfter && gift.dialogueAfter.length > 0) {
        this.host.openDialogue(gift.dialogueAfter, npc.name);
        return;
      }
    }

    if (npc.trainerConfig) {
      const trainer = npc.trainerConfig;
      const alreadyDefeated =
        save.defeatedTrainers.includes(trainer.trainerId) ||
        Boolean(trainer.defeatFlag && save.flags[trainer.defeatFlag]);
      if (alreadyDefeated) {
        this.host.openDialogue(
          trainer.postBattleDialogue.length > 0
            ? trainer.postBattleDialogue
            : npc.dialogue,
          trainer.name,
        );
      } else if (!save.party.some((m) => m.currentHp > 0 && !m.isEgg)) {
        this.host.getAudio().playSfx('bump');
        this.host.openDialogue(['You have no POKéMON that can battle!']);
      } else {
        this.host.openDialogue(
          trainer.introDialogue.length > 0
            ? trainer.introDialogue
            : [`${trainer.trainerClass} ${trainer.name} wants to battle!`],
          trainer.name,
          () => {
            this.host.startTrainerNpcBattle(npc, trainer, map);
          },
        );
      }
      return;
    }

    this.host.getAudio().playSfx('confirm');
    this.host.openDialogue(
      npc.dialogue.length > 0 ? npc.dialogue : ['...'],
      npc.name,
    );
  }

  render(ctx: CanvasRenderingContext2D, timeMs: number): void {
    const save = this.host.getSaveState();
    if (!save) return;
    const rawMap = getMapById(save.mapId);
    if (!rawMap) return;
    const map = this.getEffectiveMap(rawMap);

    const connectedMaps: Partial<Record<Direction, MapData>> = {};
    if (map.connections) {
      for (const conn of map.connections) {
        const target = getMapById(conn.targetMapId);
        if (target) {
          connectedMaps[conn.direction] = target;
        }
      }
    }

    this.renderer.render(ctx, {
      map,
      player: {
        x: save.x,
        y: save.y,
        visualX: this.visualX,
        visualY: this.visualY,
        facing: save.facing,
        gender: save.gender,
        moving: this.moving,
        running: this.running,
        surfing: this.surfing,
        biking: this.biking,
        stepFrame: this.stepFrame,
      },
      npcOverrides: this.npcOverrides,
      flags: save.flags,
      emotes: this.emotes,
      weather: map.weather ?? 'none',
      timeMs,
      transition: this.transition,
      clampCamera: true,
      connectedMaps,
    });
  }
}
