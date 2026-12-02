import { addItem, advancePartyEggs, expForLevel, getItemCount, recomputePokemonStats, type Rng } from '../core';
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
  private lastMapId = '';
  private npcOverrides: Record<string, OverworldNpcOverride> = {};
  private emotes: OverworldEmote[] = [];
  private transition: OverworldTransition | null = null;
  private clearedObstacleKeys = new Set<string>();
  private crackedIceKeys = new Set<string>();
  private mauvilleSwitchOn = false;
  private fortreeGateOpen = false;
  private acroBiking = false;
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

  isAcroBiking(): boolean {
    return this.acroBiking;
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

  toggleBike(kind: 'mach' | 'acro' = 'mach'): boolean {
    const save = this.host.getSaveState();
    const map = save ? getMapById(save.mapId) : undefined;
    if (!save || !map) return false;
    const hasMach =
      Boolean(save.flags.has_mach_bike || save.flags.mauville_mach_bike) ||
      getItemCount(save, 'mach_bike') > 0;
    const hasAcro =
      Boolean(save.flags.has_acro_bike) || getItemCount(save, 'acro_bike') > 0;
    if ((!hasMach && !hasAcro) || map.allowBike === false) {
      return false;
    }
    const nextAcro = kind === 'acro' ? hasAcro : !hasMach && hasAcro;
    if (this.biking && this.acroBiking !== nextAcro) {
      this.acroBiking = nextAcro;
    } else {
      this.acroBiking = nextAcro;
      this.biking = !this.biking;
    }
    this.host.getAudio().playSfx('confirm');
    return true;
  }

  tryFish(
    rodId: 'old_rod' | 'good_rod' | 'super_rod',
    save: PlayerSaveState,
  ): { used: boolean; message: string } {
    const rawMap = getMapById(save.mapId);
    if (!rawMap) return { used: false, message: "Can't fish here!" };
    const map = this.getEffectiveMap(rawMap);
    const delta = DIR_DELTAS[save.facing];
    const tx = save.x + delta.dx;
    const ty = save.y + delta.dy;
    const targetTile = getTileAt(map, tx, ty);
    if (!isWaterTile(targetTile) && !isWaterTile(getTileAt(map, save.x, save.y))) {
      return { used: false, message: "Can't use that here! Face water first." };
    }
    if (!save.party.some((m) => m.currentHp > 0 && !m.isEgg)) {
      return { used: false, message: 'You have no POKéMON that can battle!' };
    }

    const method =
      rodId === 'old_rod' ? 'oldRod' : rodId === 'good_rod' ? 'goodRod' : 'superRod';
    const rng = this.host.getRng();
    let rolled = map.encounters ? rollWildEncounter(map.encounters, method, rng) : null;
    if (!rolled && map.encounters) {
      rolled = rollWildEncounter(map.encounters, 'surf', rng);
    }
    if (!rolled) {
      const level = rodId === 'old_rod' ? 8 : rodId === 'good_rod' ? 18 : 30;
      const speciesId =
        rodId === 'old_rod'
          ? 'magikarp'
          : rodId === 'good_rod'
            ? 'tentacool'
            : 'wailmer';
      rolled = { speciesId, level };
    }

    const monData = rolled;
    this.host.getAudio().playSfx('exclamation');
    this.host.openDialogue(['Oh! A bite!'], undefined, () => {
      this.encounterFlashTimer = {
        elapsedMs: 0,
        durationMs: 220,
        onDone: () => {
          this.host.startWildBattle(monData.speciesId, monData.level, map);
        },
      };
    });
    return { used: true, message: 'Oh! A bite!' };
  }

  useItemfinder(save: PlayerSaveState): { used: boolean; message: string } {
    const rawMap = getMapById(save.mapId);
    if (!rawMap) return { used: true, message: 'The ITEMFINDER is silent.' };
    const hidden = rawMap.itemBalls.filter((b) => b.hidden && !save.flags[b.flag]);
    if (hidden.length === 0) {
      this.host.getAudio().playSfx('confirm');
      return { used: true, message: "The ITEMFINDER didn't respond." };
    }
    hidden.sort(
      (a, b) =>
        Math.abs(a.x - save.x) +
        Math.abs(a.y - save.y) -
        (Math.abs(b.x - save.x) + Math.abs(b.y - save.y)),
    );
    const nearest = hidden[0];
    const dx = nearest.x - save.x;
    const dy = nearest.y - save.y;
    const dir =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? 'to the east'
          : 'to the west'
        : dy >= 0
          ? 'to the south'
          : 'to the north';
    this.host.getAudio().playSfx('exclamation');
    return {
      used: true,
      message: `The ITEMFINDER's responding! There's a hidden item ${dir}!`,
    };
  }

  useDiveFromField(save: PlayerSaveState, partyIndex?: number): boolean {
    const rawMap = getMapById(save.mapId);
    if (!rawMap || !rawMap.diveSpots || rawMap.diveSpots.length === 0) {
      this.host.openDialogue(["Can't use DIVE here!"]);
      return false;
    }
    if (!save.badges.includes('mind')) {
      this.host.openDialogue(['You need the MIND BADGE to use HM07 DIVE!']);
      return false;
    }
    const diver =
      (partyIndex !== undefined ? save.party[partyIndex] : undefined) ??
      save.party.find((m) => !m.isEgg && m.moves.some((s) => s.moveId === 'dive'));
    if (!diver) {
      this.host.openDialogue(['A POKéMON must know HM07 DIVE!']);
      return false;
    }
    const map = this.getEffectiveMap(rawMap);
    const delta = DIR_DELTAS[save.facing];
    const curTile = getTileAt(map, save.x, save.y);
    const targetTile = getTileAt(map, save.x + delta.dx, save.y + delta.dy);
    const onDeepWater = curTile === 'deep_water' || targetTile === 'deep_water';
    const nearbySpot = rawMap.diveSpots.find(
      (d) =>
        (Math.abs(d.x - save.x) <= 2 && Math.abs(d.y - save.y) <= 2) ||
        (d.x === save.x + delta.dx && d.y === save.y + delta.dy),
    );
    const spot = rawMap.isUnderwater
      ? (nearbySpot ?? rawMap.diveSpots[0])
      : onDeepWater
        ? (nearbySpot ?? rawMap.diveSpots[0])
        : undefined;
    if (!spot) {
      this.host.openDialogue(["Can't use DIVE here! Look for dark deep ocean water."]);
      return false;
    }

    const monName = (diver.nickname || EMERALD_DATA.getSpecies(diver.speciesId).name).toUpperCase();
    this.host.getAudio().playSfx('confirm');
    this.host.openDialogue(
      [
        rawMap.isUnderwater
          ? `${monName} surfaced from the ocean floor!`
          : `${monName} used DIVE!`,
      ],
      undefined,
      () => {
        this.warpFadeTimer = {
          phase: 'out',
          elapsedMs: 0,
          durationMs: 180,
          targetMapId: spot.targetMapId,
          targetX: spot.targetX,
          targetY: spot.targetY,
          targetFacing: spot.targetFacing ?? save.facing,
        };
      },
    );
    return true;
  }

  private useRegisteredKeyItem(save: PlayerSaveState): void {
    const reg = save.registeredKeyItemId;
    if (!reg) {
      this.toggleBike();
      return;
    }
    if (reg === 'mach_bike') {
      this.toggleBike('mach');
      return;
    }
    if (reg === 'acro_bike') {
      this.toggleBike('acro');
      return;
    }
    if (reg === 'old_rod' || reg === 'good_rod' || reg === 'super_rod') {
      const res = this.tryFish(reg, save);
      if (!res.used) {
        this.host.getAudio().playSfx('bump');
        this.host.openDialogue([res.message]);
      }
      return;
    }
    if (reg === 'itemfinder') {
      const res = this.useItemfinder(save);
      this.host.openDialogue([res.message]);
      return;
    }
    this.toggleBike();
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

    if (map.id !== this.lastMapId) {
      this.crackedIceKeys.clear();
      this.mauvilleSwitchOn = false;
      this.fortreeGateOpen = false;
      if (this.lastMapId && save.flags.flash_lit) {
        save.flags.flash_lit = false;
      }
      this.lastMapId = map.id;
    }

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
    const hasCleared = this.clearedObstacleKeys.size > 0;
    const hasIce = this.crackedIceKeys.size > 0;
    const hasSwitch = map.gymPuzzle === 'mauville_switches' && this.mauvilleSwitchOn;
    const hasGate = map.gymPuzzle === 'fortree_gates' && this.fortreeGateOpen;
    if (!hasCleared && !hasIce && !hasSwitch && !hasGate) return map;

    const replacement: TileType =
      map.mapType === 'cave'
        ? 'cave_floor'
        : map.mapType === 'indoor' || map.mapType === 'gym'
          ? 'gym_floor'
          : 'ground';
    const tiles = map.tiles.map((row, y) =>
      row.map((tile, x) => {
        if (this.clearedObstacleKeys.has(`${x},${y}`)) {
          return tile === 'gate_tile' ? 'gym_floor' : replacement;
        }
        if (tile === 'thin_ice' && this.crackedIceKeys.has(`${x},${y}`)) {
          return 'cracked_ice';
        }
        if (hasSwitch && tile === 'electric_barrier') {
          return 'gym_floor';
        }
        if (hasGate && tile === 'gate_tile') {
          return 'gym_floor';
        }
        return tile;
      }),
    );
    return { ...map, tiles };
  }

  private getPassabilityOptions(save: PlayerSaveState): PassabilityOptions {
    const hasWaterfallMon =
      save.badges.includes('rain') &&
      save.party.some((m) => !m.isEgg && m.moves.some((s) => s.moveId === 'waterfall'));
    return {
      canSurf: this.surfing || save.badges.includes('balance'),
      canWaterfall: hasWaterfallMon,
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
      this.useRegisteredKeyItem(save);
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
    if (targetTile === 'bike_slope' && dir === 'up' && (!this.biking || this.acroBiking)) {
      this.host.getAudio().playSfx('bump');
      this.host.openDialogue([
        'This sandy slope is too steep! You need a fast MACH BIKE to climb it.',
      ]);
      return;
    }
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

    if (save.daycarePokemon && save.daycarePokemon.length > 0) {
      for (const dMon of save.daycarePokemon) {
        if (dMon.level < 100) {
          dMon.exp += 1;
          const sp = EMERALD_DATA.getSpecies(dMon.speciesId);
          while (
            dMon.level < 100 &&
            dMon.exp >= expForLevel(sp.growthRate, dMon.level + 1)
          ) {
            dMon.level += 1;
            recomputePokemonStats(dMon, sp);
          }
        }
      }
      if (save.daycarePokemon.length >= 2 && !save.flags.daycare_egg_ready) {
        save.daycareStepsSinceEgg = (save.daycareStepsSinceEgg ?? 0) + 1;
        if (save.daycareStepsSinceEgg >= 256) {
          save.flags.daycare_egg_ready = true;
          save.daycareStepsSinceEgg = 0;
        }
      }
    }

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

    // 1b. Gym & Dungeon Puzzles (Warp Pads, Electric Switches, Cracked Ice)
    if (tile === 'warp_pad' && map.warpPads) {
      const pad = map.warpPads.find((p) => p.x === save.x && p.y === save.y);
      if (pad) {
        this.host.getAudio().playSfx('stairs');
        this.warpFadeTimer = {
          phase: 'out',
          elapsedMs: 0,
          durationMs: 120,
          targetMapId: pad.targetMapId ?? map.id,
          targetX: pad.targetX,
          targetY: pad.targetY,
          targetFacing: pad.targetFacing ?? save.facing,
        };
        return;
      }
    }

    if (tile === 'switch_pad') {
      this.mauvilleSwitchOn = !this.mauvilleSwitchOn;
      this.host.getAudio().playSfx('confirm');
      return;
    }

    if (tile === 'cracked_ice') {
      this.host.getAudio().playSfx('ledge');
      this.warpFadeTimer = {
        phase: 'out',
        elapsedMs: 0,
        durationMs: 160,
        targetMapId: 'sootopolis_gym_b1f',
        targetX: 6,
        targetY: 7,
        targetFacing: 'down',
      };
      return;
    }

    if (tile === 'thin_ice') {
      this.crackedIceKeys.add(`${save.x},${save.y}`);
      this.host.getAudio().playSfx('cursor');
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

    // 7c. Fortree Gym rotating gate tile
    if (targetTile === 'gate_tile') {
      this.host.getAudio().playSfx('stairs');
      this.clearedObstacleKeys.add(`${tx},${ty}`);
      this.host.openDialogue(['The rotating gate turned open!']);
      return;
    }

    // 7d. Underwater / Deep Water HM07 Dive interaction
    const curTile = getTileAt(map, save.x, save.y);
    if (
      map.diveSpots &&
      map.diveSpots.length > 0 &&
      (map.isUnderwater || targetTile === 'deep_water' || curTile === 'deep_water')
    ) {
      if (this.useDiveFromField(save)) {
        return;
      }
    }

    // 8. Hidden item ball right ahead or directly underfoot
    const hiddenBall = map.itemBalls.find(
      (b) =>
        b.hidden &&
        !save.flags[b.flag] &&
        ((b.x === tx && b.y === ty) || (b.x === save.x && b.y === save.y)),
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
