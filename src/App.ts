import { createAudioController } from './audio';
import {
  InputManager,
  addItem,
  addPokemonToPartyOrPC,
  clearSave,
  createInputManager,
  createNewGameState,
  createPokemonInstance,
  defaultRng,
  hasSave,
  healParty,
  loadGame,
  recordPokedexCaught,
  recordPokedexSeen,
  saveGame,
  type Rng,
} from './core';
import { EMERALD_DATA } from './data';
import {
  BattleSceneRenderer,
  OverworldRenderer,
  PixelCanvasRenderer,
  PokemonSpriteRenderer,
} from './render';
import { resolveTrainerBattleBgKey } from './render/battleRenderer';
import { preloadEmeraldAssets } from './render/emeraldAssets';
import {
  type AudioController,
  type BadgeId,
  type BattleConfig,
  type BattleOutcome,
  type BattleState,
  type Direction,
  type GameOptions,
  type GameScene,
  type GameScreenMode,
  type MapData,
  type MapNpc,
  type PlayerSaveState,
  type PokemonInstance,
  type ScriptAction,
  type SfxId,
  type TrainerConfig,
} from './types';
import {
  BagScene,
  BattleSceneController,
  DialogueOverlay,
  EvolutionScene,
  HallOfFameScene,
  IntroScene,
  MapPopupBanner,
  MoveLearnScene,
  OptionsScene,
  PartyScene,
  PcBoxScene,
  PokedexScene,
  ShopScene,
  StartMenuOverlay,
  StarterSelectScene,
  TitleScene,
  TrainerCardScene,
  type UiContext,
} from './ui';
import { getMapById } from './world';
import {
  buildTrainerParty,
  createAppBattleRunner,
  createSpriteDrawer,
  createUiDataLookup,
  createWildPokemon,
  evolvePartyPokemon,
  givePartyHeldItem,
  teachPartyMove,
  useOverworldBagItem,
} from './app/adapters';
import { OverworldController } from './app/overworldController';
import { ScriptRunner } from './app/scriptRunner';
import { attachTouchControls } from './app/touchControls';

export interface CreateAppOptions {
  canvas?: HTMLCanvasElement | CanvasRenderingContext2D;
  input?: InputManager;
  audio?: AudioController;
  rng?: Rng;
  storage?: Storage;
  autoStart?: boolean;
  autoAdvanceBattleMessages?: boolean;
  /** Wires on-screen touch controls found in the DOM. Defaults to true in browsers. */
  touchControls?: boolean;
}

export interface EmeraldDebugSnapshot {
  mode: GameScreenMode;
  mapId: string | null;
  x: number | null;
  y: number | null;
  facing: Direction | null;
  partyCount: number;
  badges: string[];
  flags: Record<string, boolean>;
  battleUiMode: string | null;
  battleOutcome: BattleOutcome | null;
  dialogueActive: boolean;
  startMenuActive: boolean;
  scriptRunning: boolean;
}

declare global {
  interface Window {
    __EMERALD_APP__?: PokemonEmeraldApp;
  }
}

/**
 * Top-level Pokémon Emerald Web Edition application orchestrating the 240x160 GBA loop,
 * all scenes, overworld movement, story script runner, pure battle engine, audio, and persistence.
 */
export class PokemonEmeraldApp {
  readonly renderer: PixelCanvasRenderer;
  readonly input: InputManager;
  readonly audio: AudioController;
  readonly rng: Rng;
  readonly storage?: Storage;

  private readonly pokemonSprites = new PokemonSpriteRenderer();
  private readonly overworldRenderer = new OverworldRenderer();
  private readonly battleRenderer = new BattleSceneRenderer(this.pokemonSprites);

  private readonly mapPopupBanner = new MapPopupBanner();
  private readonly dialogueOverlay: DialogueOverlay;
  private readonly startMenuOverlay: StartMenuOverlay;
  private readonly titleScene: TitleScene;
  private readonly introScene: IntroScene;
  private readonly starterSelectScene: StarterSelectScene;
  private readonly battleScene: BattleSceneController;
  private readonly partyScene: PartyScene;
  private readonly bagScene: BagScene;
  private readonly pokedexScene: PokedexScene;
  private readonly trainerCardScene: TrainerCardScene;
  private readonly shopScene: ShopScene;
  private readonly pcBoxScene: PcBoxScene;
  private readonly moveLearnScene: MoveLearnScene;
  private readonly evolutionScene: EvolutionScene;
  private readonly optionsScene: OptionsScene;
  private readonly hallOfFameScene: HallOfFameScene;

  private readonly overworld: OverworldController;
  private readonly scriptRunner: ScriptRunner;
  private readonly uiContext: UiContext;
  private readonly autoAdvanceBattleMessages: boolean;

  private saveState: PlayerSaveState | null = null;
  private mode: GameScreenMode = 'title';
  private activeBattleMeta: {
    isTutorial: boolean;
    trainerId?: string;
    rewardBadge?: string;
    rewardItemId?: string;
    defeatFlag?: string;
    awardExtrasOnWin: boolean;
    onFinished?: (outcome: BattleOutcome) => void;
  } | null = null;

  private timeMs = 0;
  private playTimeAccumulatorMs = 0;
  private rafId: number | null = null;
  private lastRafTimestamp = 0;
  private detachInput: (() => void) | null = null;
  private detachTouchControls: (() => void) | null = null;
  private readonly touchControlsEnabled: boolean;

  constructor(options: CreateAppOptions = {}) {
    preloadEmeraldAssets();
    this.renderer = new PixelCanvasRenderer(options.canvas);
    this.input = options.input ?? createInputManager();
    this.audio =
      options.audio ??
      createAudioController({
        autoAttachUnlockListeners: typeof window !== 'undefined',
      });
    this.rng = options.rng ?? defaultRng;
    this.storage = options.storage;
    this.autoAdvanceBattleMessages = options.autoAdvanceBattleMessages ?? true;
    this.touchControlsEnabled = options.touchControls ?? true;

    const dataLookup = createUiDataLookup();
    const spriteDrawer = createSpriteDrawer(
      this.pokemonSprites,
      this.overworldRenderer,
      this.battleRenderer,
    );

    this.uiContext = {
      data: dataLookup,
      audio: this.audio,
      sprites: spriteDrawer,
      getSaveState: () => this.saveState,
      hasSave: () => hasSave(this.storage),
      loadSaveSummary: () => {
        const loaded = loadGame(this.storage);
        if (!loaded) return null;
        return {
          name: loaded.name,
          gender: loaded.gender,
          badgesCount: loaded.badges.length,
          pokedexCount: loaded.pokedexCaught.length,
          playTimeSeconds: loaded.playTimeSeconds,
        };
      },
      saveGame: (state) => saveGame(state, this.storage),
      setScreen: (nextMode, payload) => this.setScreen(nextMode, payload),
      playCry: () => {
        this.audio.playSfx('cry');
      },
      useBagItem: (state, itemId, targetPartyIndex) => {
        const curMap = getMapById(state.mapId);
        return useOverworldBagItem(state, itemId, targetPartyIndex, {
          isCave: curMap?.mapType === 'cave',
          onEscapeRope: () => {
            const target = state.lastHeal;
            this.setScreen('overworld');
            this.overworld.warpImmediate(
              target.mapId,
              target.x,
              target.y,
              target.facing,
              true,
            );
          },
          onMachBike: () => {
            this.overworld.toggleBike();
          },
        });
      },
      giveHeldItem: (state, itemId, partyIndex) =>
        givePartyHeldItem(state, itemId, partyIndex),
      teachMove: (pokemon, moveId, replaceIndex) =>
        teachPartyMove(pokemon, moveId, replaceIndex),
      evolvePokemon: (state, partyIndex, targetSpeciesId) =>
        evolvePartyPokemon(state, partyIndex, targetSpeciesId),
      healParty: (state) => healParty(state),
    };

    this.dialogueOverlay = new DialogueOverlay(this.uiContext);
    this.startMenuOverlay = new StartMenuOverlay(this.uiContext, {
      onClose: () => {
        if (this.mode === 'menu') {
          this.mode = 'overworld';
        }
      },
    });
    this.titleScene = new TitleScene(this.uiContext, {
      onContinue: () => this.continueSavedGame(),
      onNewGame: () => this.startNewGameIntro(),
    });
    this.introScene = new IntroScene(this.uiContext, {
      onComplete: (result) => this.finishIntro(result.name, result.gender),
    });
    this.starterSelectScene = new StarterSelectScene(this.uiContext);
    this.battleScene = new BattleSceneController(this.uiContext);
    this.partyScene = new PartyScene(this.uiContext);
    this.bagScene = new BagScene(this.uiContext);
    this.pokedexScene = new PokedexScene(this.uiContext);
    this.trainerCardScene = new TrainerCardScene(this.uiContext);
    this.shopScene = new ShopScene(this.uiContext);
    this.pcBoxScene = new PcBoxScene(this.uiContext);
    this.moveLearnScene = new MoveLearnScene(this.uiContext);
    this.evolutionScene = new EvolutionScene(this.uiContext);
    this.optionsScene = new OptionsScene(this.uiContext);
    this.hallOfFameScene = new HallOfFameScene(this.uiContext);

    this.overworld = new OverworldController(this.overworldRenderer, {
      getSaveState: () => this.saveState,
      getRng: () => this.rng,
      getAudio: () => this.audio,
      getPopupBanner: () => this.mapPopupBanner,
      runScript: (actions, onComplete) => this.runScript(actions, onComplete),
      openDialogue: (lines, speaker, onComplete) =>
        this.openOverworldDialogue(lines, speaker, onComplete),
      startWildBattle: (speciesId, level, map) =>
        this.launchWildBattle(speciesId, level, map),
      startTrainerNpcBattle: (npc, trainer, map) =>
        this.launchTrainerNpcBattle(npc, trainer, map),
      openStartMenu: () => this.openStartMenu(),
      openPc: () => this.openPcFromOverworld(),
    });

    this.scriptRunner = new ScriptRunner({
      getSaveState: () => this.saveState,
      getCurrentBattleBgKey: () =>
        (this.saveState && getMapById(this.saveState.mapId)?.battleBgKey) ?? 'grass',
      getCurrentRegionName: () =>
        (this.saveState && getMapById(this.saveState.mapId)?.name) ?? 'HOENN',
      getRng: () => this.rng,
      openDialogue: (lines, opts) => {
        this.mode = 'dialogue';
        this.dialogueOverlay.open(lines, {
          ...opts,
          onComplete: () => {
            opts?.onComplete?.();
            if (
              this.mode === 'dialogue' &&
              !this.dialogueOverlay.isActive()
            ) {
              this.mode = 'overworld';
            }
          },
        });
      },
      openStarterSelect: (onSelect) => {
        this.setScreen('starter_select', { onSelect });
      },
      startBattle: (launch) => {
        this.activeBattleMeta = {
          isTutorial: launch.isTutorial,
          trainerId: launch.trainerId,
          awardExtrasOnWin: false,
          onFinished: launch.onFinished,
        };
        this.launchBattleConfig(launch.config, launch.isTutorial);
      },
      openShop: (items, onClose) => {
        this.setScreen('shop', {
          items,
          onClose: () => {
            this.restoreOverworldBgm();
            this.mode = 'overworld';
            onClose();
          },
        });
      },
      openPc: (onClose) => {
        this.setScreen('pc', {
          onClose: () => {
            this.mode = 'overworld';
            onClose();
          },
        });
      },
      openHallOfFame: (onComplete) => {
        if (this.saveState) {
          healParty(this.saveState);
          this.saveState.flags.hall_of_fame_cleared = true;
          this.resetEliteFourProgress();
        }
        this.setScreen('credits', {
          onComplete: () => {
            this.mode = 'overworld';
            onComplete();
            if (this.saveState) {
              saveGame(this.saveState, this.storage);
            }
          },
        });
      },
      warpTo: (mapId, x, y, facing) => {
        this.overworld.warpImmediate(mapId, x, y, facing, true);
      },
      movePlayerOneStep: (dir) => this.overworld.movePlayerStepByScript(dir),
      moveNpcOneStep: (npcId, dir) =>
        this.overworld.moveNpcStepByScript(npcId, dir),
      faceTarget: (target, dir) => this.overworld.faceTarget(target, dir),
      setEmote: (emote) => this.overworld.setEmote(emote),
      setFade: (transition) => this.overworld.setFade(transition),
      playSfx: (sfx: SfxId) => this.audio.playSfx(sfx),
      playBgm: (track) => this.audio.playBgm(track),
      onHealParty: () => {
        if (!this.saveState) return;
        const map = getMapById(this.saveState.mapId);
        if (
          map &&
          (map.id.includes('pokecenter') || map.id === 'pokemon_league_lobby')
        ) {
          this.saveState.lastHeal = {
            mapId: this.saveState.mapId,
            x: this.saveState.x,
            y: this.saveState.y,
            facing: this.saveState.facing,
          };
        }
      },
      onBlackout: () => this.handleBlackout(),
    });

    this.titleScene.enter();
  }

  /** Attaches keyboard listeners and begins the requestAnimationFrame loop. */
  start(): void {
    if (typeof window !== 'undefined') {
      this.detachInput?.();
      this.detachInput = this.input.attach(window);
      if (this.touchControlsEnabled && !this.detachTouchControls) {
        this.detachTouchControls = attachTouchControls(this.input);
      }
      window.__EMERALD_APP__ = this;
    }
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this.lastRafTimestamp = 0;
    const tick = (ts: number): void => {
      const dtMs =
        this.lastRafTimestamp === 0 ? 16.67 : Math.min(50, Math.max(0, ts - this.lastRafTimestamp));
      this.lastRafTimestamp = ts;
      this.step(dtMs);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /** Stops the animation loop and detaches input listeners cleanly. */
  stop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachInput?.();
    this.detachInput = null;
    this.detachTouchControls?.();
    this.detachTouchControls = null;
  }

  getMode(): GameScreenMode {
    return this.mode;
  }

  getSaveState(): PlayerSaveState | null {
    return this.saveState;
  }

  getBattleScene(): BattleSceneController {
    return this.battleScene;
  }

  getDebugSnapshot(): EmeraldDebugSnapshot {
    return {
      mode: this.mode,
      mapId: this.saveState?.mapId ?? null,
      x: this.saveState?.x ?? null,
      y: this.saveState?.y ?? null,
      facing: this.saveState?.facing ?? null,
      partyCount: this.saveState?.party.length ?? 0,
      badges: this.saveState ? [...this.saveState.badges] : [],
      flags: this.saveState ? { ...this.saveState.flags } : {},
      battleUiMode: this.mode === 'battle' ? this.battleScene.getUiMode() : null,
      battleOutcome:
        this.mode === 'battle'
          ? (this.battleScene.getBattleState()?.outcome ?? null)
          : null,
      dialogueActive: this.dialogueOverlay.isActive(),
      startMenuActive: this.startMenuOverlay.isActive(),
      scriptRunning: this.scriptRunner.isRunning(),
    };
  }

  /** Advances one simulation tick deterministically using current InputManager state. */
  step(dtMs: number): void {
    this.timeMs += dtMs;
    const input = this.input.snapshot();

    if (
      this.saveState &&
      this.mode !== 'title' &&
      this.mode !== 'intro'
    ) {
      this.playTimeAccumulatorMs += dtMs;
      while (this.playTimeAccumulatorMs >= 1000) {
        this.playTimeAccumulatorMs -= 1000;
        this.saveState.playTimeSeconds += 1;
      }
    }

    this.mapPopupBanner.update(dtMs);

    if (this.scriptRunner.isRunning()) {
      this.scriptRunner.update(dtMs);
    }

    switch (this.mode) {
      case 'title':
        this.titleScene.update(dtMs, input);
        break;
      case 'intro':
        this.introScene.update(dtMs, input);
        break;
      case 'overworld':
        if (!this.scriptRunner.isRunning()) {
          this.overworld.update(dtMs, input);
        }
        break;
      case 'dialogue':
        this.dialogueOverlay.update(dtMs, input);
        if (!this.dialogueOverlay.isActive() && !this.scriptRunner.isRunning()) {
          this.mode = 'overworld';
        }
        break;
      case 'menu':
        this.startMenuOverlay.update(dtMs, input);
        break;
      case 'starter_select':
        this.starterSelectScene.update(dtMs, input);
        break;
      case 'battle':
        this.battleScene.update(dtMs, input);
        break;
      case 'party':
        this.partyScene.update(dtMs, input);
        break;
      case 'bag':
        this.bagScene.update(dtMs, input);
        break;
      case 'pokedex':
        this.pokedexScene.update(dtMs, input);
        break;
      case 'trainer_card':
        this.trainerCardScene.update(dtMs, input);
        break;
      case 'shop':
        this.shopScene.update(dtMs, input);
        break;
      case 'pc':
        this.pcBoxScene.update(dtMs, input);
        break;
      case 'move_learn':
        this.moveLearnScene.update(dtMs, input);
        break;
      case 'evolution':
        this.evolutionScene.update(dtMs, input);
        break;
      case 'options':
        this.optionsScene.update(dtMs, input);
        break;
      case 'map_popup':
        break;
      case 'credits':
        this.hallOfFameScene.update(dtMs, input);
        break;
    }
  }

  /** Renders the active screen onto the 240x160 GBA pixel canvas. */
  render(): void {
    const ctx = this.renderer.getContext();
    this.renderer.clear('#000000');

    switch (this.mode) {
      case 'title':
        this.titleScene.render(ctx);
        break;
      case 'intro':
        this.introScene.render(ctx);
        break;
      case 'overworld':
      case 'dialogue':
      case 'menu':
        this.overworld.render(ctx, this.timeMs);
        this.mapPopupBanner.render(ctx);
        if (this.mode === 'menu') {
          this.startMenuOverlay.render(ctx);
        } else if (this.mode === 'dialogue') {
          this.dialogueOverlay.render(ctx);
        }
        break;
      case 'starter_select':
        this.starterSelectScene.render(ctx);
        break;
      case 'battle':
        this.battleScene.render(ctx);
        break;
      case 'party':
        this.partyScene.render(ctx);
        break;
      case 'bag':
        this.bagScene.render(ctx);
        break;
      case 'pokedex':
        this.pokedexScene.render(ctx);
        break;
      case 'trainer_card':
        this.trainerCardScene.render(ctx);
        break;
      case 'shop':
        this.shopScene.render(ctx);
        break;
      case 'pc':
        this.pcBoxScene.render(ctx);
        break;
      case 'move_learn':
        this.moveLearnScene.render(ctx);
        break;
      case 'evolution':
        this.evolutionScene.render(ctx);
        break;
      case 'options':
        this.optionsScene.render(ctx);
        break;
      case 'map_popup':
        this.overworld.render(ctx, this.timeMs);
        this.mapPopupBanner.render(ctx);
        break;
      case 'credits':
        this.hallOfFameScene.render(ctx);
        break;
    }
  }

  /** Transitions cleanly into a specific GameScreenMode, entering the corresponding scene. */
  setScreen(nextMode: GameScreenMode, payload?: unknown): void {
    this.mode = nextMode;
    const scene = this.getSceneForMode(nextMode);
    if (nextMode === 'options') {
      this.optionsScene.enter({
        options: this.saveState?.options,
        onSave: (opts: GameOptions) => {
          this.applyAudioOptions(opts);
          if (this.saveState) {
            this.saveState.options = { ...opts };
          }
          this.setScreen('overworld');
        },
        onCancel: () => this.setScreen('overworld'),
      });
      return;
    }
    scene?.enter?.(payload);
  }

  private getSceneForMode(mode: GameScreenMode): GameScene<GameScreenMode> | null {
    switch (mode) {
      case 'title':
        return this.titleScene;
      case 'intro':
        return this.introScene;
      case 'starter_select':
        return this.starterSelectScene;
      case 'battle':
        return this.battleScene;
      case 'party':
        return this.partyScene;
      case 'bag':
        return this.bagScene;
      case 'pokedex':
        return this.pokedexScene;
      case 'trainer_card':
        return this.trainerCardScene;
      case 'shop':
        return this.shopScene;
      case 'pc':
        return this.pcBoxScene;
      case 'move_learn':
        return this.moveLearnScene;
      case 'evolution':
        return this.evolutionScene;
      case 'options':
        return this.optionsScene;
      case 'credits':
        return this.hallOfFameScene;
      case 'menu':
        return this.startMenuOverlay;
      case 'dialogue':
        return this.dialogueOverlay;
      default:
        return null;
    }
  }

  private applyAudioOptions(opts: GameOptions): void {
    this.audio.setMuted(opts.muted);
    this.audio.setVolume(opts.volume);
  }

  private continueSavedGame(): void {
    const loaded = loadGame(this.storage);
    if (!loaded) {
      this.startNewGameIntro();
      return;
    }
    this.saveState = loaded;
    this.applyAudioOptions(loaded.options);
    this.mode = 'overworld';
    this.overworld.syncToSave(true);
  }

  private startNewGameIntro(): void {
    this.saveState = createNewGameState({ rng: this.rng });
    this.applyAudioOptions(this.saveState.options);
    this.setScreen('intro');
  }

  private finishIntro(name: string, gender: 'boy' | 'girl'): void {
    const opts = this.saveState?.options;
    this.saveState = createNewGameState({
      name,
      gender,
      rng: this.rng,
    });
    if (opts) {
      this.saveState.options = { ...opts };
    }
    this.applyAudioOptions(this.saveState.options);
    this.mode = 'overworld';
    this.overworld.syncToSave(true);
  }

  private openStartMenu(): void {
    this.mode = 'menu';
    this.startMenuOverlay.open({
      onClose: () => {
        if (this.mode === 'menu') {
          this.mode = 'overworld';
        }
      },
    });
  }

  private openPcFromOverworld(): void {
    this.setScreen('pc', {
      onClose: () => {
        this.mode = 'overworld';
      },
    });
  }

  private openOverworldDialogue(
    lines: string[],
    speaker?: string,
    onComplete?: () => void,
  ): void {
    this.mode = 'dialogue';
    this.dialogueOverlay.open(lines, {
      speaker,
      textSpeed: this.saveState?.options.textSpeed ?? 'medium',
      onComplete: () => {
        if (this.mode === 'dialogue' && !this.scriptRunner.isRunning()) {
          this.mode = 'overworld';
        }
        onComplete?.();
      },
    });
  }

  private runScript(actions: readonly ScriptAction[], onComplete?: () => void): void {
    this.scriptRunner.start(actions, () => {
      if (this.mode === 'dialogue') {
        this.mode = 'overworld';
      }
      onComplete?.();
    });
  }

  private restoreOverworldBgm(): void {
    if (!this.saveState) return;
    const map = getMapById(this.saveState.mapId);
    if (map) {
      this.audio.playBgm(map.bgmKey);
    }
  }

  private launchWildBattle(speciesId: string, level: number, map: MapData): void {
    const wildMon = createWildPokemon(speciesId, level, map.name, this.rng);
    this.activeBattleMeta = {
      isTutorial: false,
      awardExtrasOnWin: false,
    };
    this.launchBattleConfig(
      {
        type: 'wild',
        enemyParty: [wildMon],
        canRun: true,
        canCatch: true,
        bgKey: map.battleBgKey,
        bgmKey: 'wild_battle',
      },
      false,
    );
  }

  private launchTrainerNpcBattle(
    npc: MapNpc,
    trainer: TrainerConfig,
    map: MapData,
  ): void {
    this.activeBattleMeta = {
      isTutorial: false,
      trainerId: trainer.trainerId,
      rewardBadge: trainer.rewardBadge,
      rewardItemId: trainer.rewardItemId,
      defeatFlag: trainer.defeatFlag,
      awardExtrasOnWin: !npc.scriptId,
      onFinished: (outcome) => {
        if (outcome === 'player_lose') {
          this.handleBlackout();
        } else if (outcome === 'player_win' && trainer.defeatDialogue.length > 0) {
          this.openOverworldDialogue(trainer.defeatDialogue, trainer.name);
        }
      },
    };

    const battleBgKey = resolveTrainerBattleBgKey(
      trainer.trainerId,
      trainer.isBoss,
      map.battleBgKey,
    );

    this.launchBattleConfig(
      {
        type: trainer.isDoubleBattle ? 'double' : 'trainer',
        enemyParty: buildTrainerParty(trainer, this.rng),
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
        canRun: false,
        canCatch: false,
        bgKey: battleBgKey,
        bgmKey:
          trainer.bgmKey ??
          (trainer.isBoss ? 'gym_leader_battle' : 'trainer_battle'),
      },
      false,
    );
  }

  private launchBattleConfig(config: BattleConfig, isTutorial: boolean): void {
    const save = this.saveState;
    if (!save) return;

    for (const foe of config.enemyParty) {
      recordPokedexSeen(save, foe.speciesId);
    }

    const battleParty: PokemonInstance[] = isTutorial
      ? [
          createPokemonInstance({
            species: EMERALD_DATA.getSpecies('zigzagoon'),
            level: 7,
            rng: this.rng,
            moveDataById: EMERALD_DATA.movesById,
            metLocation: 'PETALBURG CITY',
            otName: 'NORMAN',
          }),
        ]
      : save.party;

    const runner = createAppBattleRunner(
      () => this.saveState,
      this.rng,
      (finalState) => this.handleBattleFinished(finalState),
    );

    this.mode = 'battle';
    this.battleScene.enter({
      config,
      playerParty: battleParty,
      runner,
      autoAdvanceMessages: this.autoAdvanceBattleMessages,
    });
  }

  private handleBattleFinished(finalState: BattleState): void {
    const save = this.saveState;
    const meta = this.activeBattleMeta;
    this.activeBattleMeta = null;

    if (save && !meta?.isTutorial) {
      // Sync battle party updates (HP, PP, status, EXP, levels, moves, evolutions) back to save
      save.party = finalState.player.party.map((mon) => {
        if (!mon.isEgg) {
          recordPokedexCaught(save, mon.speciesId);
        }
        return mon;
      });

      if (finalState.outcome === 'caught' && finalState.caughtPokemon) {
        addPokemonToPartyOrPC(save, finalState.caughtPokemon);
      }

      if (finalState.outcome === 'player_win' && finalState.config.trainer) {
        save.money += finalState.config.trainer.prizeMoney;
        const tid = meta?.trainerId ?? finalState.config.trainer.id;
        if (tid && !save.defeatedTrainers.includes(tid)) {
          save.defeatedTrainers.push(tid);
        }
        if (meta?.defeatFlag) {
          save.flags[meta.defeatFlag] = true;
        }
        if (meta?.awardExtrasOnWin) {
          if (meta.rewardBadge && !save.badges.includes(meta.rewardBadge as BadgeId)) {
            save.badges.push(meta.rewardBadge as BadgeId);
          }
          if (meta.rewardItemId) {
            addItem(save, meta.rewardItemId, 1);
          }
        }
      }
    }

    this.mode = 'overworld';
    this.restoreOverworldBgm();

    if (meta?.onFinished) {
      meta.onFinished(finalState.outcome);
    } else if (finalState.outcome === 'player_lose' && !meta?.isTutorial) {
      this.handleBlackout();
    }
  }

  private resetEliteFourProgress(): void {
    if (!this.saveState) return;
    this.saveState.flags.e4_sidney_defeated = false;
    this.saveState.flags.e4_phoebe_defeated = false;
    this.saveState.flags.e4_glacia_defeated = false;
    this.saveState.flags.e4_drake_defeated = false;
    this.saveState.flags.champion_wallace_defeated = false;
    for (const id of [
      'e4_sidney',
      'e4_phoebe',
      'e4_glacia',
      'e4_drake',
      'champion_wallace',
    ]) {
      const idx = this.saveState.defeatedTrainers.indexOf(id);
      if (idx >= 0) this.saveState.defeatedTrainers.splice(idx, 1);
    }
  }

  private handleBlackout(): void {
    if (!this.saveState) return;
    healParty(this.saveState);
    this.resetEliteFourProgress();
    const heal = this.saveState.lastHeal;
    this.mode = 'overworld';
    this.overworld.warpImmediate(heal.mapId, heal.x, heal.y, heal.facing, true);
    this.openOverworldDialogue([
      `${this.saveState.name.toUpperCase()} scurried back to safety to protect the exhausted POKéMON!`,
    ]);
  }

  /** Helper exposing clearSave for clean test or UI reset. */
  clearStoredSave(): void {
    clearSave(this.storage);
  }
}

/** Instantiates and optionally starts a Pokémon Emerald application instance. */
export function createApp(options: CreateAppOptions = {}): PokemonEmeraldApp {
  const app = new PokemonEmeraldApp(options);
  if (options.autoStart !== false) {
    app.start();
  }
  return app;
}

if (typeof document !== 'undefined') {
  const canvas = document.getElementById('game-canvas');
  if (canvas instanceof HTMLCanvasElement) {
    createApp({ canvas, autoStart: true });
  }
}
