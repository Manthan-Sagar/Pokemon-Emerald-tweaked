import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type PokemonEmeraldApp } from './App';
import { createEggInstance, createInputManager, createNewGameState, createPokemonInstance, createSeededRng, hasSave, loadGame } from './core';
import { EMERALD_DATA } from './data';
import { drawPixelText as drawRenderPixelText } from './render';
import type { AudioController, AudioTrackId, ButtonKey, SfxId } from './types';
import {
  MapPopupBanner,
  StartMenuOverlay,
  StarterSelectScene,
  drawPixelText,
  measurePixelText,
  type UiContext,
} from './ui';

function createMockCanvas2dContext(): CanvasRenderingContext2D {
  return {
    canvas: null,
    imageSmoothingEnabled: true,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    lineWidth: 1,
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

function createMockAudio(): AudioController & {
  playedBgm: AudioTrackId[];
  playedSfx: SfxId[];
} {
  let muted = false;
  let volume = 0.7;
  let currentTrack: AudioTrackId = 'none';
  const playedBgm: AudioTrackId[] = [];
  const playedSfx: SfxId[] = [];
  return {
    playedBgm,
    playedSfx,
    playBgm: (track) => {
      currentTrack = track;
      playedBgm.push(track);
    },
    stopBgm: () => {
      currentTrack = 'none';
    },
    playSfx: (sfx) => {
      playedSfx.push(sfx);
    },
    setMuted: (m) => {
      muted = m;
    },
    isMuted: () => muted,
    setVolume: (v) => {
      volume = v;
    },
    getVolume: () => volume,
    getCurrentTrack: () => currentTrack,
    unlock: () => {},
  };
}

function stepFrames(app: PokemonEmeraldApp, count: number, dtMs = 50): void {
  for (let i = 0; i < count; i++) {
    app.step(dtMs);
  }
}

function tapAndStep(
  app: PokemonEmeraldApp,
  input: ReturnType<typeof createInputManager>,
  button: ButtonKey,
  steps = 4,
  dtMs = 50,
): void {
  input.tapButton(button);
  stepFrames(app, steps, dtMs);
}

function walkDirection(
  app: PokemonEmeraldApp,
  input: ReturnType<typeof createInputManager>,
  dir: 'up' | 'down' | 'left' | 'right',
  tiles: number,
): void {
  for (let i = 0; i < tiles; i++) {
    input.pressButton(dir);
    // 160ms walk step -> 4 frames of 50ms completes 1 tile and starts/completes cleanly
    stepFrames(app, 4, 50);
    input.releaseButton(dir);
    stepFrames(app, 1, 20);
  }
}

function waitForWarp(app: PokemonEmeraldApp): void {
  stepFrames(app, 10, 50);
}

describe('PokemonEmeraldApp end-to-end integration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('plays from Title -> Intro -> Littleroot 2F -> 1F -> Town -> Route 101 Birch rescue -> Treecko -> Battle -> Victory -> Save & Load', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(20250317);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    expect(app.getMode()).toBe('title');
    app.render();
    expect(ctx.fillRect).toHaveBeenCalled();

    // 1. Title Splash -> Menu -> New Game -> Intro
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    expect(app.getMode()).toBe('intro');

    // Advance Birch intro dialogue to gender step
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      // Once gender selection appears, confirm BOY -> name -> Start confirms BRENDAN
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50); // confirm BOY
        tapAndStep(app, input, 'start', 2, 50); // confirm default BRENDAN
      }
    }

    // Drain any remaining intro outro dialogue
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    expect(app.getMode()).toBe('overworld');
    expect(app.getSaveState()?.mapId).toBe('littleroot_player_house_2f');
    expect(app.getSaveState()?.x).toBe(3);
    expect(app.getSaveState()?.y).toBe(4);

    // 2. Littleroot 2F (3,4) -> stairs (8,1) -> 1F (8,2)
    walkDirection(app, input, 'right', 5);
    walkDirection(app, input, 'up', 3);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('littleroot_player_house_1f');

    // 3. Littleroot 1F (8,2) -> exit rug (5,6) -> Littleroot Town (5,8)
    walkDirection(app, input, 'down', 4);
    walkDirection(app, input, 'left', 3);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('littleroot_town');

    // 4. Littleroot Town (5,8) -> Route 101 north exit (9,0)
    walkDirection(app, input, 'right', 4);
    walkDirection(app, input, 'up', 8);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('route_101');
    expect(app.getSaveState()?.y).toBe(18);

    // 5. Walk north onto Route 101 trigger_birch_rescue at (9,16)
    walkDirection(app, input, 'up', 2);
    stepFrames(app, 10, 50); // emote wait + open dialogue

    // Advance Birch rescue dialogue into StarterSelectScene
    for (let i = 0; i < 10 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('starter_select');

    // 6. Pick Treecko (index 0) and confirm YES
    tapAndStep(app, input, 'a', 2, 50);
    tapAndStep(app, input, 'a', 2, 50);

    const afterStarter = app.getSaveState()!;
    expect(afterStarter.starterId).toBe('treecko');
    expect(afterStarter.rivalStarterId).toBe('torchic');
    expect(afterStarter.flags.chose_treecko).toBe(true);
    expect(afterStarter.party).toHaveLength(1);
    expect(afterStarter.party[0].speciesId).toBe('treecko');
    expect(afterStarter.pokedexCaught).toContain('treecko');

    // 7. Battle vs wild Zigzagoon Lv.2
    expect(app.getMode()).toBe('battle');
    expect(afterStarter.pokedexSeen).toContain('zigzagoon');
    expect(audio.playedBgm).toContain('wild_battle');

    // Fight turns until victory completes and returns to script
    for (let safety = 0; safety < 60 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        tapAndStep(app, input, 'a', 2, 50); // FIGHT
        tapAndStep(app, input, 'a', 2, 50); // Move 0 (Pound)
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }

    // Advance post-battle Birch script (dialogue -> fade out -> warp lab -> fade in -> dialogue)
    for (let i = 0; i < 40; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      if (snap.dialogueActive) {
        tapAndStep(app, input, 'a', 6, 80);
      } else {
        stepFrames(app, 6, 80);
      }
    }

    const afterRescue = app.getSaveState()!;
    expect(afterRescue.flags.rescued_birch).toBe(true);
    expect(afterRescue.mapId).toBe('littleroot_birch_lab');
    expect(afterRescue.party[0].currentHp).toBe(afterRescue.party[0].stats.hp);
    expect(afterRescue.party[0].exp).toBeGreaterThan(135);
    expect(app.getMode()).toBe('overworld');

    // 8. Open Start Menu -> SAVE -> confirm YES
    tapAndStep(app, input, 'start', 2, 50);
    expect(app.getMode()).toBe('menu');

    // Cursor: pokedex(0) -> pokemon(1) -> bag(2) -> card(3) -> save(4)
    tapAndStep(app, input, 'down', 1, 20);
    tapAndStep(app, input, 'down', 1, 20);
    tapAndStep(app, input, 'down', 1, 20);
    tapAndStep(app, input, 'down', 1, 20);
    tapAndStep(app, input, 'a', 2, 40); // open save prompt
    tapAndStep(app, input, 'a', 4, 80); // YES -> saves
    tapAndStep(app, input, 'a', 6, 80); // dismiss "saved the game!"

    expect(hasSave()).toBe(true);
    expect(app.getMode()).toBe('overworld');
    app.render();

    // 9. Reboot a brand-new App instance and verify CONTINUE resumes exact saved state
    const input2 = createInputManager();
    const app2 = createApp({
      canvas: ctx,
      input: input2,
      audio,
      rng: createSeededRng(99),
      autoStart: false,
    });
    expect(app2.getMode()).toBe('title');
    tapAndStep(app2, input2, 'a'); // splash -> menu (CONTINUE is index 0)
    tapAndStep(app2, input2, 'a'); // CONTINUE!

    expect(app2.getMode()).toBe('overworld');
    expect(app2.getSaveState()?.mapId).toBe('littleroot_birch_lab');
    expect(app2.getSaveState()?.flags.rescued_birch).toBe(true);
    expect(app2.getSaveState()?.party[0].speciesId).toBe('treecko');
    expect(app2.getSaveState()?.party[0].exp).toBeGreaterThan(135);
  });

  it('resolves Rival #1 Torchic via chose_treecko flag, aborts script on blackout, and runs Nurse Joy heal + Shop', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(777);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Quick New Game -> Intro -> Overworld
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    // Complete Birch rescue via Route 101 stairs/exit -> get Treecko Lv.5
    walkDirection(app, input, 'right', 5);
    walkDirection(app, input, 'up', 3);
    waitForWarp(app);
    walkDirection(app, input, 'down', 4);
    walkDirection(app, input, 'left', 3);
    waitForWarp(app);
    walkDirection(app, input, 'right', 4);
    walkDirection(app, input, 'up', 8);
    waitForWarp(app);
    walkDirection(app, input, 'up', 2);
    stepFrames(app, 10, 50);
    for (let i = 0; i < 10 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    tapAndStep(app, input, 'a', 2, 50);
    tapAndStep(app, input, 'a', 2, 50);

    // Finish Zigzagoon battle
    for (let safety = 0; safety < 60 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'a', 2, 50);
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    for (let i = 0; i < 40; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      if (snap.dialogueActive) {
        tapAndStep(app, input, 'a', 6, 80);
      } else {
        stepFrames(app, 6, 80);
      }
    }

    // Walk to Oldale Town Poké Center, heal, then talk to May on Route 103
    const save = app.getSaveState()!;
    expect(save.flags.chose_treecko).toBe(true);
    save.party[0].currentHp = 2;
    save.party[0].status = 'paralysis';
    // Walk out of Birch Lab (6,6) -> (6,8) -> Littleroot Town (12,14) -> Route 101 -> Oldale Town
    walkDirection(app, input, 'down', 2);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('littleroot_town');

    walkDirection(app, input, 'left', 2);
    walkDirection(app, input, 'up', 14);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('route_101');

    walkDirection(app, input, 'up', 18);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('oldale_town');

    // Enter Oldale Poké Center at (5,6) from (11,16): walk up 9 to y=7, left 6 to x=5, up 1 to (5,6)
    walkDirection(app, input, 'up', 9);
    walkDirection(app, input, 'left', 6);
    walkDirection(app, input, 'up', 1);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('oldale_pokecenter');

    // Talk to Nurse Joy at (5,2) from (5,7): walk up 4 to (5,3) -> press A
    walkDirection(app, input, 'up', 4);
    tapAndStep(app, input, 'a', 8, 60);
    for (let i = 0; i < 16; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      if (snap.dialogueActive) {
        tapAndStep(app, input, 'a', 6, 80);
      } else {
        stepFrames(app, 6, 80);
      }
    }
    expect(app.getSaveState()?.party[0].currentHp).toBe(
      app.getSaveState()?.party[0].stats.hp,
    );
    expect(app.getSaveState()?.party[0].status).toBe('none');
    expect(app.getSaveState()?.lastHeal.mapId).toBe('oldale_pokecenter');

    // Exit Oldale Poké Center (5,3) -> (5,8) -> Oldale Town (5,7) -> Route 103
    walkDirection(app, input, 'down', 5);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('oldale_town');

    // Walk to (10,7) -> up 7 to (10,0) -> Route 103 (12,14)
    walkDirection(app, input, 'right', 5);
    walkDirection(app, input, 'up', 7);
    waitForWarp(app);
    expect(app.getSaveState()?.mapId).toBe('route_103');

    // Walk from (12,14) to May at (13,3) via the clear center path x=13: right 1, up 10 -> (13,4), press A
    walkDirection(app, input, 'right', 1);
    walkDirection(app, input, 'up', 10);
    tapAndStep(app, input, 'a', 8, 60); // triggers script_rival_1 (emote + sfx + dialogue -> battle)
    for (let i = 0; i < 16 && app.getMode() !== 'battle'; i++) {
      if (app.getDebugSnapshot().dialogueActive) {
        tapAndStep(app, input, 'a', 6, 80);
      } else {
        stepFrames(app, 6, 80);
      }
    }

    expect(app.getMode()).toBe('battle');
    const battleState = app.getBattleScene().getBattleState();
    // In trainers.ts, rival_1_treecko is the Rival #1 team when player chose Treecko (carries Lv.5 Torchic)
    expect(battleState?.config.trainer?.id).toBe('rival_1_treecko');
    expect(battleState?.enemy.party[0].speciesId).toBe('torchic');
  });

  it('renders curly quotes/symbols without ? fallback, keeps StarterSelect header inside bounds, and displays full BRENDAN in StartMenu', () => {
    const captureRects = (
      fn: (ctx: CanvasRenderingContext2D) => void,
    ): unknown[][] => {
      const ctx = createMockCanvas2dContext();
      fn(ctx);
      return (ctx.fillRect as ReturnType<typeof vi.fn>).mock.calls;
    };

    // UI primitives font: curly apostrophe matches straight ', curly quotes match ", em-dash matches -, ₽ differs from ?
    expect(
      captureRects((c) => drawPixelText(c, '’', 0, 0, { shadowColor: null })),
    ).toEqual(
      captureRects((c) => drawPixelText(c, "'", 0, 0, { shadowColor: null })),
    );
    expect(
      captureRects((c) => drawPixelText(c, '“”', 0, 0, { shadowColor: null })),
    ).toEqual(
      captureRects((c) => drawPixelText(c, '""', 0, 0, { shadowColor: null })),
    );
    expect(
      captureRects((c) => drawPixelText(c, '₽', 0, 0, { shadowColor: null })),
    ).not.toEqual(
      captureRects((c) => drawPixelText(c, '?', 0, 0, { shadowColor: null })),
    );

    // Render pixelCanvas font: same curly quote/dash/₽ coverage
    expect(
      captureRects((c) =>
        drawRenderPixelText(c, '’“”₽', 0, 0, { shadowColor: null }),
      ),
    ).not.toEqual(
      captureRects((c) =>
        drawRenderPixelText(c, '????', 0, 0, { shadowColor: null }),
      ),
    );

    // StarterSelectScene header width fits inside preview box (x=16, w=208 -> right edge 224)
    expect(68 + measurePixelText('BIRCH: PICK A POKéMON!')).toBeLessThan(220);

    const save = createNewGameState({ name: 'BRENDAN', rng: createSeededRng(1) });
    const uiCtx: UiContext = {
      data: {
        getSpecies: () => undefined,
        getMove: () => undefined,
        getItem: () => undefined,
      },
      getSaveState: () => save,
    };

    // StartMenuOverlay renders full 7-char 'BRENDAN' (not truncated 'BRENDA')
    const menu = new StartMenuOverlay(uiCtx);
    menu.open();
    const menuCalls = captureRects((c) => menu.render(c));
    const brendanCalls = captureRects((c) =>
      drawPixelText(c, 'BRENDAN', 166, 50, {}),
    );
    expect(menuCalls.length).toBeGreaterThan(brendanCalls.length);
    const has7thCharPixel = menuCalls.some(
      (call) => Number(call[0]) >= 202 && Number(call[1]) >= 50 && Number(call[1]) <= 57,
    );
    expect(has7thCharPixel).toBe(true);

    // StarterSelectScene & MapPopupBanner render cleanly
    const starter = new StarterSelectScene(uiCtx);
    starter.enter();
    expect(captureRects((c) => starter.render(c)).length).toBeGreaterThan(20);

    const banner = new MapPopupBanner();
    banner.show('PROF. BIRCH’S LAB', 'LITTLEROOT TOWN');
    banner.update(300);
    expect(captureRects((c) => banner.render(c)).length).toBeGreaterThan(10);
  });

  it('exercises Lavaridge Hot Spring heal, Herb Shop purchase/use, and full Wynaut Egg lifecycle without Pokédex or warp-swallow bugs', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(4242);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Boot into overworld via Title -> Intro
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    const starter = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('mudkip'),
      level: 16,
      rng: createSeededRng(101),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    starter.currentHp = 5;
    starter.status = 'burn';
    save.party.push(starter);
    save.pokedexCaught.push('mudkip');
    save.money = 10000;

    const internals = app as unknown as {
      overworld: {
        warpImmediate: (
          mapId: string,
          x: number,
          y: number,
          facing: 'up' | 'down' | 'left' | 'right',
          popup?: boolean,
        ) => void;
      };
      launchWildBattle: (speciesId: string, level: number, map: { name: string; battleBgKey: string }) => void;
    };

    // 1. Hot Spring Elder in Lavaridge Town at (4, 15): warp player to (4, 16) facing up
    internals.overworld.warpImmediate('lavaridge_town', 4, 16, 'up', false);
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 20; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(save.party[0].currentHp).toBe(save.party[0].stats.hp);
    expect(save.party[0].status).toBe('none');

    // 2. Herb Shop Keeper at (16, 12): warp player to (16, 13) facing up, buy Energy Root
    internals.overworld.warpImmediate('lavaridge_town', 16, 13, 'up', false);
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 10 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('shop');
    tapAndStep(app, input, 'a', 2, 50); // BUY
    tapAndStep(app, input, 'down', 1, 20); // Energy Root (index 1)
    tapAndStep(app, input, 'a', 2, 50); // select Energy Root
    tapAndStep(app, input, 'a', 2, 50); // confirm qty 1 -> purchases
    tapAndStep(app, input, 'a', 4, 60); // dismiss bought message
    tapAndStep(app, input, 'b', 2, 50); // buy list -> shop menu
    tapAndStep(app, input, 'b', 2, 50); // exit shop
    expect(app.getMode()).toBe('overworld');
    expect(save.bag.energy_root).toBe(1);

    // Use Energy Root from Bag on injured Mudkip
    save.party[0].currentHp = 10;
    tapAndStep(app, input, 'start', 2, 50);
    tapAndStep(app, input, 'down', 1, 20); // POKéMON
    tapAndStep(app, input, 'down', 1, 20); // BAG
    tapAndStep(app, input, 'a', 2, 50);
    expect(app.getMode()).toBe('bag');
    tapAndStep(app, input, 'a', 2, 50); // action menu on energy_root
    tapAndStep(app, input, 'a', 2, 50); // USE -> party target
    tapAndStep(app, input, 'a', 4, 60); // target Mudkip
    tapAndStep(app, input, 'a', 4, 60); // dismiss healed message
    tapAndStep(app, input, 'b', 2, 50); // back to menu
    tapAndStep(app, input, 'b', 2, 50); // back to overworld
    expect(save.party[0].currentHp).toBe(save.party[0].stats.hp);
    expect(save.bag.energy_root ?? 0).toBe(0);

    // 3. Talk to Wynaut Egg Lady at (16, 15) from (16, 16) facing up
    internals.overworld.warpImmediate('lavaridge_town', 16, 16, 'up', false);
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 20; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80); // advances dialogue & picks YES on choice
    }
    expect(save.flags.got_wynaut_egg).toBe(true);
    expect(save.party).toHaveLength(2);
    expect(save.party[1].isEgg).toBe(true);
    expect(save.party[1].speciesId).toBe('wynaut');
    expect(save.pokedexCaught).not.toContain('wynaut');

    // 4. Finish a wild battle while carrying unhatched Egg -> Pokédex MUST NOT mark Wynaut caught
    internals.overworld.warpImmediate('route_111', 10, 10, 'down', false);
    internals.launchWildBattle('zigzagoon', 2, { name: 'ROUTE 111', battleBgKey: 'sand' });
    expect(app.getMode()).toBe('battle');
    for (let safety = 0; safety < 30 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        tapAndStep(app, input, 'down', 1, 20);
        tapAndStep(app, input, 'right', 1, 20); // RUN
        tapAndStep(app, input, 'a', 2, 50);
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    expect(app.getMode()).toBe('overworld');
    expect(save.pokedexCaught).not.toContain('wynaut');

    // 5. Stepping onto a warp tile with eggStepsRemaining === 1 must NOT swallow hatch dialogue
    save.party[1].eggStepsRemaining = 1;
    internals.overworld.warpImmediate('lavaridge_town', 16, 5, 'up', false);
    walkDirection(app, input, 'up', 1); // steps onto PokéCenter door warp (16, 4)
    waitForWarp(app);
    expect(save.mapId).toBe('lavaridge_pokecenter');
    expect(save.party[1].isEgg).toBe(true); // did not silently hatch during warp

    // Walk 1 normal tile inside PokéCenter -> Egg hatches with announcement!
    walkDirection(app, input, 'left', 1);
    expect(app.getMode()).toBe('dialogue');
    expect(save.party[1].isEgg).toBe(false);
    expect(save.pokedexCaught).toContain('wynaut');
    for (let i = 0; i < 10 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('overworld');

    // 6. Talking to a trainer with NO non-Egg alive Pokémon must NOT send an Egg into battle
    save.party[0].currentHp = 0;
    const dummyEgg = createEggInstance({
      species: EMERALD_DATA.getSpecies('wynaut'),
      eggSteps: 50,
      rng: createSeededRng(505),
      metLocation: 'LAVARIDGE TOWN',
    });
    save.party[1] = dummyEgg;
    internals.overworld.warpImmediate('lavaridge_gym', 7, 3, 'up', false);
    tapAndStep(app, input, 'a', 4, 60); // talk to Flannery
    for (let i = 0; i < 12; i++) {
      const snap = app.getDebugSnapshot();
      expect(snap.mode).not.toBe('battle');
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }
  });

  it('uses Revival Herb on a fainted party member during an active battle, blocks alive targets, and allows switching in the revived Pokémon', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(9090);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Boot into overworld via Title -> Intro
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    const lead = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('treecko'),
      level: 5,
      rng: createSeededRng(111),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    const bench = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('torchic'),
      level: 10,
      rng: createSeededRng(222),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    bench.currentHp = 0; // fainted before battle; save.party[1].currentHp is 0!
    bench.status = 'burn';
    save.party.push(lead, bench);
    save.bag = { revival_herb: 1 };

    const internals = app as unknown as {
      launchWildBattle: (speciesId: string, level: number, map: { name: string; battleBgKey: string }) => void;
    };
    internals.launchWildBattle('zigzagoon', 12, { name: 'ROUTE 101', battleBgKey: 'grass' });
    expect(app.getMode()).toBe('battle');

    // Advance intro messages to command prompt
    for (let i = 0; i < 12 && app.getDebugSnapshot().battleUiMode !== 'command'; i++) {
      tapAndStep(app, input, 'a', 6, 100);
    }
    expect(app.getDebugSnapshot().battleUiMode).toBe('command');

    // Open BAG -> Revival Herb -> USE -> try alive lead (slot 0) -> must be blocked without consuming item or turn
    tapAndStep(app, input, 'right', 1, 20); // BAG
    tapAndStep(app, input, 'a', 2, 50);
    expect(app.getDebugSnapshot().battleUiMode).toBe('bag');
    tapAndStep(app, input, 'a', 2, 50); // action menu on revival_herb
    tapAndStep(app, input, 'a', 2, 50); // USE -> party selector
    tapAndStep(app, input, 'a', 4, 60); // pick alive lead (slot 0) -> blocked!
    expect(save.bag.revival_herb).toBe(1);
    tapAndStep(app, input, 'a', 4, 60); // dismiss "It won't have any effect."

    // Now pick fainted bench member (slot 1) -> revives to full HP, clears status, consumes herb, executes turn
    tapAndStep(app, input, 'down', 1, 20);
    tapAndStep(app, input, 'a', 2, 50);
    expect(save.bag.revival_herb ?? 0).toBe(0);

    const battleStateAfterRevive = app.getBattleScene().getBattleState()!;
    expect(battleStateAfterRevive.player.party[1].currentHp).toBe(
      battleStateAfterRevive.player.party[1].stats.hp,
    );
    expect(battleStateAfterRevive.player.party[1].status).toBe('none');

    // Drain turn animations/messages back to command (or forced_switch if Zigzagoon KO'd Treecko)
    for (let i = 0; i < 20; i++) {
      const m = app.getDebugSnapshot().battleUiMode;
      if (m === 'command' || m === 'forced_switch' || app.getMode() !== 'battle') break;
      tapAndStep(app, input, 'a', 6, 120);
    }

    // Force lead to faint if it survived, or switch in the revived Torchic via forced_switch / battle_switch
    if (app.getDebugSnapshot().battleUiMode === 'command') {
      // rootCursor stays on BAG (1), so left->FIGHT (0), down->POKéMON (2)
      tapAndStep(app, input, 'left', 1, 20);
      tapAndStep(app, input, 'down', 1, 20); // POKéMON
      tapAndStep(app, input, 'a', 2, 50); // opens PartyScene (battle_switch)
      expect(app.getDebugSnapshot().battleUiMode).toBe('party');
      tapAndStep(app, input, 'down', 1, 20); // slot 1 (revived Torchic; save.party[1].currentHp is still 0!)
      tapAndStep(app, input, 'a', 2, 50); // submenu -> SHIFT
      tapAndStep(app, input, 'a', 2, 50); // confirm SHIFT!
      for (let i = 0; i < 20 && app.getDebugSnapshot().battleUiMode === 'playing'; i++) {
        tapAndStep(app, input, 'a', 6, 120);
      }
    } else if (app.getDebugSnapshot().battleUiMode === 'forced_switch') {
      tapAndStep(app, input, 'down', 1, 20);
      tapAndStep(app, input, 'a', 2, 50);
      tapAndStep(app, input, 'a', 2, 50);
      for (let i = 0; i < 20 && app.getDebugSnapshot().battleUiMode === 'playing'; i++) {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }

    // Torchic is now the active battler in battleState!
    expect(app.getBattleScene().getBattleState()?.player.activeIndices[0]).toBe(1);

    // Run away from battle and confirm save.party[1] synced as revived
    for (let i = 0; i < 20 && app.getMode() === 'battle'; i++) {
      const m = app.getDebugSnapshot().battleUiMode;
      if (m === 'command') {
        const rc = app.getBattleScene().getRootCursor();
        if ((rc & 2) === 0) tapAndStep(app, input, 'down', 1, 20);
        if ((rc & 1) === 0) tapAndStep(app, input, 'right', 1, 20);
        tapAndStep(app, input, 'a', 2, 50); // RUN
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    expect(app.getMode()).toBe('overworld');
    expect(save.party[1].currentHp).toBeGreaterThan(0);
    expect(save.party[1].status).toBe('none');
  });

  it('forces switch into a bench Pokémon revived with Revival Herb when the lead faints on the same turn', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(42420);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    const lead = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('treecko'),
      level: 2,
      rng: createSeededRng(123),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    lead.currentHp = 1; // guaranteed KO when Lv.30 foe attacks on the same turn!
    const bench = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('mudkip'),
      level: 30,
      rng: createSeededRng(456),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    bench.currentHp = 0; // fainted prior to battle
    save.party.push(lead, bench);
    save.bag = { revival_herb: 1 };

    const internals = app as unknown as {
      launchWildBattle: (speciesId: string, level: number, map: { name: string; battleBgKey: string }) => void;
    };
    internals.launchWildBattle('poochyena', 30, { name: 'ROUTE 101', battleBgKey: 'grass' });
    expect(app.getMode()).toBe('battle');
    // Guarantee the Lv.30 wild Poochyena uses a damaging move on turn 1 to KO the 1-HP lead
    app.getBattleScene().getBattleState()!.enemy.party[0].moves = [
      { moveId: 'tackle', pp: 35, maxPp: 35, ppUps: 0 },
    ];

    for (let i = 0; i < 16 && app.getDebugSnapshot().battleUiMode !== 'command'; i++) {
      tapAndStep(app, input, 'a', 6, 100);
    }
    expect(app.getDebugSnapshot().battleUiMode).toBe('command');

    // Use Revival Herb on fainted bench (slot 1) -> foe KO's 1-HP lead -> triggers forced_switch!
    tapAndStep(app, input, 'right', 1, 20); // BAG
    tapAndStep(app, input, 'a', 2, 50);
    expect(app.getDebugSnapshot().battleUiMode).toBe('bag');
    tapAndStep(app, input, 'a', 2, 50); // action menu on revival_herb
    tapAndStep(app, input, 'a', 2, 50); // USE -> PartyScene
    tapAndStep(app, input, 'down', 1, 20); // slot 1 (fainted Mudkip)
    tapAndStep(app, input, 'a', 2, 50); // confirm!
    expect(app.getDebugSnapshot().battleUiMode).not.toBe('bag');

    for (let i = 0; i < 25; i++) {
      const m = app.getDebugSnapshot().battleUiMode;
      if (m !== 'playing' || app.getMode() !== 'battle') break;
      tapAndStep(app, input, 'a', 6, 120);
    }

    expect(app.getDebugSnapshot().battleUiMode).toBe('forced_switch');
    // Slot 1 (Mudkip) is now alive in battleState even though save.party[1].currentHp is still 0; shift it in!
    tapAndStep(app, input, 'down', 1, 20); // slot 1
    tapAndStep(app, input, 'a', 2, 50); // submenu -> SHIFT
    tapAndStep(app, input, 'a', 2, 50); // confirm SHIFT
    for (let i = 0; i < 20 && app.getDebugSnapshot().battleUiMode === 'playing'; i++) {
      tapAndStep(app, input, 'a', 6, 120);
    }

    expect(app.getDebugSnapshot().battleUiMode).toBe('command');
    expect(app.getBattleScene().getBattleState()?.player.activeIndices[0]).toBe(1);
    expect(app.getBattleScene().getBattleState()?.player.party[1].currentHp).toBe(
      app.getBattleScene().getBattleState()?.player.party[1].stats.hp,
    );
  });

  it('completes Mt. Chimney Tabitha confrontation (mt_chimney_cleared) and traverses Cable Car -> Mt. Chimney -> Jagged Pass -> Lavaridge', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(1112);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Boot into overworld via Title -> Intro
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    const ace = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 50,
      rng: createSeededRng(333),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    save.party.push(ace);

    const internals = app as unknown as {
      overworld: {
        warpImmediate: (
          mapId: string,
          x: number,
          y: number,
          facing: 'up' | 'down' | 'left' | 'right',
          popup?: boolean,
        ) => void;
      };
    };

    // 1. Walk into Route 112 Cable Car door (15, 3) from (15, 4) -> arrives at mt_chimney (4, 16)
    internals.overworld.warpImmediate('route_112', 15, 4, 'up', false);
    walkDirection(app, input, 'up', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('mt_chimney');
    expect(save.x).toBe(4);
    expect(save.y).toBe(16);

    // 2. Talk to Admin Tabitha at (10, 3) from (10, 4) facing up -> battle -> mt_chimney_cleared = true
    internals.overworld.warpImmediate('mt_chimney', 10, 4, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 20 && app.getMode() !== 'battle'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('battle');
    expect(app.getBattleScene().getBattleState()?.config.trainer?.id).toBe('magma_admin_tabitha');

    // Overpower Swampert & win quickly
    for (let safety = 0; safety < 60 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        const bs = app.getBattleScene().getBattleState();
        if (bs) {
          const eIdx = bs.enemy.activeIndices[0] ?? 0;
          if (bs.enemy.party[eIdx]) bs.enemy.party[eIdx].currentHp = 1;
        }
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'a', 2, 50);
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    for (let i = 0; i < 24; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(save.flags.mt_chimney_cleared).toBe(true);
    expect(app.getMode()).toBe('overworld');

    // Re-talking to Tabitha is repeat-safe (no second battle)
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 12; i++) {
      const snap = app.getDebugSnapshot();
      expect(snap.mode).not.toBe('battle');
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }

    // 3. Mt. Chimney south exit (9, 19) -> Jagged Pass (9, 1) -> South exit (9, 23) -> Lavaridge Town (10, 1)
    internals.overworld.warpImmediate('mt_chimney', 9, 18, 'down', false);
    walkDirection(app, input, 'down', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('jagged_pass');
    expect(save.y).toBe(1);

    internals.overworld.warpImmediate('jagged_pass', 9, 22, 'down', false);
    walkDirection(app, input, 'down', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('lavaridge_town');
    expect(save.y).toBe(1);
  });

  it('wins Petalburg Gym 5 vs Norman (Balance Badge + TM42 Facade) and Surfs across Routes 105–109 to Slateport', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const rng = createSeededRng(1316);

    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng,
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Boot into overworld via Title -> Intro
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    save.flags.wally_tutorial_done = true;
    save.flags.stone_badge = true;
    save.flags.knuckle_badge = true;
    save.flags.dynamo_badge = true;
    save.flags.heat_badge = true;
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat'];
    save.repelSteps = 200;

    const ace = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 50,
      rng: createSeededRng(555),
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    save.party.push(ace);

    const internals = app as unknown as {
      overworld: {
        warpImmediate: (
          mapId: string,
          x: number,
          y: number,
          facing: 'up' | 'down' | 'left' | 'right',
          popup?: boolean,
        ) => void;
      };
    };

    // 1. Before Balance Badge, stepping into Dewford's west water is blocked
    internals.overworld.warpImmediate('dewford_town', 2, 7, 'left', false);
    walkDirection(app, input, 'left', 1);
    expect(save.mapId).toBe('dewford_town');
    expect(save.x).toBe(2);

    // 2. Petalburg Gym 5: challenge Norman at (6, 2) from (6, 3) facing up
    internals.overworld.warpImmediate('petalburg_gym', 6, 3, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 20 && app.getMode() !== 'battle'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('battle');
    expect(app.getBattleScene().getBattleState()?.config.trainer?.id).toBe('leader_norman');

    for (let safety = 0; safety < 80 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        const bs = app.getBattleScene().getBattleState();
        if (bs) {
          const eIdx = bs.enemy.activeIndices[0] ?? 0;
          if (bs.enemy.party[eIdx]) bs.enemy.party[eIdx].currentHp = 1;
        }
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'a', 2, 50);
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    for (let i = 0; i < 30; i++) {
      const snap = app.getDebugSnapshot();
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }

    expect(save.badges).toContain('balance');
    expect(save.flags.balance_badge).toBe(true);
    expect(save.bag.tm42_facade ?? 0).toBeGreaterThanOrEqual(1);
    expect(app.getMode()).toBe('overworld');

    // Repeat-safe post-defeat dialogue (no second battle)
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 16; i++) {
      const snap = app.getDebugSnapshot();
      expect(snap.mode).not.toBe('battle');
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      tapAndStep(app, input, 'a', 6, 80);
    }

    // 3. With Balance Badge, Surf continuously from Dewford Town -> Routes 105–109 -> Slateport City
    internals.overworld.warpImmediate('dewford_town', 2, 7, 'left', false);
    walkDirection(app, input, 'left', 1); // enters water at (1, 7)
    expect(save.x).toBe(1);
    walkDirection(app, input, 'left', 1); // steps onto warp (0, 7) -> route_105
    waitForWarp(app);
    expect(save.mapId).toBe('route_105');

    internals.overworld.warpImmediate('route_105', 11, 1, 'up', false);
    walkDirection(app, input, 'up', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('route_106');

    internals.overworld.warpImmediate('route_106', 22, 9, 'right', false);
    walkDirection(app, input, 'right', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('route_107');

    internals.overworld.warpImmediate('route_107', 22, 9, 'right', false);
    walkDirection(app, input, 'right', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('route_108');

    internals.overworld.warpImmediate('route_108', 24, 9, 'right', false);
    walkDirection(app, input, 'right', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('route_109');

    internals.overworld.warpImmediate('route_109', 11, 1, 'up', false);
    walkDirection(app, input, 'up', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('slateport_city');
    expect(save.x).toBe(13);
    expect(save.y).toBe(22);
  });

  it('completes C17–C24: Mauville East -> Fortree/Winona -> Mossdeep/Tate&Liza 2v2 -> Sootopolis/Juan -> Victory Road -> Elite Four -> Champion Wallace -> Hall of Fame', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng: createSeededRng(2026),
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });

    // Title -> Intro -> Overworld
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    save.flags.wally_tutorial_done = true;
    save.flags.stone_badge = true;
    save.flags.knuckle_badge = true;
    save.flags.dynamo_badge = true;
    save.flags.heat_badge = true;
    save.flags.balance_badge = true;
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat', 'balance'];
    save.repelSteps = 200;

    // 2 powerhouse mons so Tate & Liza 2v2 runs a full 2v2 double battle
    const ace1 = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 75,
      rng: createSeededRng(701),
      moves: ['surf', 'earthquake', 'ice_beam', 'brick_break'],
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    const ace2 = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('sceptile'),
      level: 75,
      rng: createSeededRng(702),
      moves: ['leaf_blade', 'dragon_claw', 'aerial_ace', 'crunch'],
      moveDataById: EMERALD_DATA.movesById,
      metLocation: 'ROUTE 101',
    });
    ace1.stats.hp = 400;
    ace1.currentHp = 400;
    ace1.stats.spe = 400;
    ace2.stats.hp = 400;
    ace2.currentHp = 400;
    ace2.stats.spe = 400;
    save.party = [ace1, ace2];

    const internals = app as unknown as {
      overworld: {
        warpImmediate: (
          mapId: string,
          x: number,
          y: number,
          facing: 'up' | 'down' | 'left' | 'right',
          popup?: boolean,
        ) => void;
      };
    };

    const runNpcScriptBattle = (
      mapId: string,
      x: number,
      y: number,
      facing: 'up' | 'down' | 'left' | 'right',
      expectedTrainerId: string,
    ): void => {
      for (const mon of save.party) {
        mon.currentHp = mon.stats.hp;
        mon.status = 'none';
        for (const m of mon.moves) m.pp = m.maxPp;
      }
      internals.overworld.warpImmediate(mapId, x, y, facing, false);
      tapAndStep(app, input, 'a', 6, 60);
      for (let i = 0; i < 24 && app.getMode() !== 'battle'; i++) {
        tapAndStep(app, input, 'a', 6, 80);
      }
      expect(app.getMode()).toBe('battle');
      expect(app.getBattleScene().getBattleState()?.config.trainer?.id).toBe(
        expectedTrainerId,
      );

      for (let safety = 0; safety < 240 && app.getMode() === 'battle'; safety++) {
        const snap = app.getDebugSnapshot();
        if (
          snap.battleUiMode === 'command' ||
          snap.battleUiMode === 'fight' ||
          snap.battleUiMode === 'target'
        ) {
          const bs = app.getBattleScene().getBattleState();
          if (bs) {
            for (const eIdx of bs.enemy.activeIndices) {
              const mon = bs.enemy.party[eIdx];
              if (mon && mon.currentHp > 0) mon.currentHp = 1;
            }
          }
          tapAndStep(app, input, 'a', 2, 50);
        } else {
          tapAndStep(app, input, 'a', 6, 120);
        }
      }
      for (let i = 0; i < 40; i++) {
        const snap = app.getDebugSnapshot();
        if (!snap.scriptRunning && snap.mode === 'overworld') break;
        tapAndStep(app, input, 'a', 6, 80);
      }
      expect(app.getMode()).toBe('overworld');
    };

    // 1. Mauville east gate -> Route 118
    internals.overworld.warpImmediate('mauville_city', 24, 10, 'right', false);
    walkDirection(app, input, 'right', 1);
    waitForWarp(app);
    expect(save.mapId).toBe('route_118');

    // 2. Fortree Gym blocked by Kecleon until Devon Scope from Steven on Route 120
    internals.overworld.warpImmediate('fortree_city', 17, 15, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 16 && app.getDebugSnapshot().scriptRunning; i++) {
      tapAndStep(app, input, 'a', 6, 60);
    }
    expect(save.flags.fortree_kecleon_cleared).not.toBe(true);

    // Get Devon Scope from Steven on Route 120
    internals.overworld.warpImmediate('route_120', 13, 8, 'right', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 16 && app.getDebugSnapshot().scriptRunning; i++) {
      tapAndStep(app, input, 'a', 6, 60);
    }
    expect(save.flags.got_devon_scope).toBe(true);
    expect(save.bag.devon_scope ?? 0).toBeGreaterThanOrEqual(1);

    // Clear Kecleon outside Fortree Gym (flee wild Kecleon or defeat it)
    internals.overworld.warpImmediate('fortree_city', 17, 15, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 16 && app.getMode() !== 'battle'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('battle');
    for (let safety = 0; safety < 60 && app.getMode() === 'battle'; safety++) {
      const snap = app.getDebugSnapshot();
      if (snap.battleUiMode === 'command') {
        const bs = app.getBattleScene().getBattleState();
        if (bs?.enemy.party[0]) bs.enemy.party[0].currentHp = 1;
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'a', 2, 50);
      } else {
        tapAndStep(app, input, 'a', 6, 120);
      }
    }
    for (let i = 0; i < 16 && app.getDebugSnapshot().scriptRunning; i++) {
      tapAndStep(app, input, 'a', 6, 60);
    }
    expect(save.flags.fortree_kecleon_cleared).toBe(true);

    // 3. Gym 6: Winona
    runNpcScriptBattle('fortree_gym', 6, 3, 'up', 'leader_winona');
    expect(save.badges).toContain('feather');
    expect(save.bag.tm40_aerial_ace ?? 0).toBeGreaterThanOrEqual(1);

    // 4. Gym 7: Tate & Liza (2v2 Double Battle!)
    runNpcScriptBattle('mossdeep_gym', 6, 3, 'up', 'leader_tate_liza');
    expect(save.badges).toContain('mind');
    expect(save.bag.tm04_calm_mind ?? 0).toBeGreaterThanOrEqual(1);

    // 5. Gym 8: Juan (Emerald-faithful)
    runNpcScriptBattle('sootopolis_gym', 6, 3, 'up', 'leader_juan');
    expect(save.badges).toContain('rain');
    expect(save.bag.tm03_water_pulse ?? 0).toBeGreaterThanOrEqual(1);

    // 6. Elite Four gauntlet -> Champion Wallace
    runNpcScriptBattle('elite_four_sidney', 6, 5, 'up', 'e4_sidney');
    expect(save.flags.e4_sidney_defeated).toBe(true);

    runNpcScriptBattle('elite_four_phoebe', 6, 5, 'up', 'e4_phoebe');
    expect(save.flags.e4_phoebe_defeated).toBe(true);

    runNpcScriptBattle('elite_four_glacia', 6, 5, 'up', 'e4_glacia');
    expect(save.flags.e4_glacia_defeated).toBe(true);

    runNpcScriptBattle('elite_four_drake', 6, 5, 'up', 'e4_drake');
    expect(save.flags.e4_drake_defeated).toBe(true);

    runNpcScriptBattle('champion_wallace', 6, 5, 'up', 'champion_wallace');
    expect(save.flags.champion_wallace_defeated).toBe(true);

    // 7. Hall of Fame -> Credits -> Post-game return to Littleroot 2F
    internals.overworld.warpImmediate('hall_of_fame', 5, 4, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    for (let i = 0; i < 20 && app.getMode() !== 'credits'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('credits');
    expect(save.flags.hall_of_fame_cleared).toBe(true);

    // Advance Hall of Fame confetti -> party -> credits -> return to littleroot_player_house_2f
    for (let i = 0; i < 20 && app.getMode() === 'credits'; i++) {
      tapAndStep(app, input, 'start', 2, 80);
    }
    expect(app.getMode()).toBe('overworld');
    expect(save.mapId).toBe('littleroot_player_house_2f');
    expect(hasSave()).toBe(true);
    expect(loadGame()?.mapId).toBe('littleroot_player_house_2f');
  });

  it('resets Elite Four flags on mid-League blackout, updates lastHeal at League Nurse Joy, and blocks Egg HM moves', () => {
    const ctx = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const app = createApp({
      canvas: ctx,
      input,
      audio,
      rng: createSeededRng(909),
      autoStart: false,
      autoAdvanceBattleMessages: true,
    });
    const internals = app as unknown as {
      overworld: { warpImmediate: (mapId: string, x: number, y: number, facing: 'up' | 'down' | 'left' | 'right', flush?: boolean) => void };
      handleBlackout: () => void;
    };

    // Title -> Intro -> Overworld
    tapAndStep(app, input, 'a');
    tapAndStep(app, input, 'a');
    for (let i = 0; i < 16 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
      if (i === 5) {
        tapAndStep(app, input, 'a', 2, 50);
        tapAndStep(app, input, 'start', 2, 50);
      }
    }
    for (let i = 0; i < 12 && app.getMode() === 'intro'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }

    const save = app.getSaveState()!;
    const mon = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 60,
      rng: createSeededRng(910),
      moves: ['surf', 'ice_beam', 'earthquake'],
      moveDataById: EMERALD_DATA.movesById,
    });
    const eggCut = createEggInstance({
      species: EMERALD_DATA.getSpecies('treecko'),
      eggSteps: 50,
      rng: createSeededRng(911),
      metLocation: 'ROUTE 101',
    });
    eggCut.moves = [{ moveId: 'cut', pp: 30, maxPp: 30, ppUps: 0 }];
    save.party = [mon, eggCut];
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat', 'balance', 'feather', 'mind', 'rain'];
    save.flags = {
      ...save.flags,
      starter_chosen: true,
      birch_rescued: true,
      stone_badge: true,
      knuckle_badge: true,
      dynamo_badge: true,
      heat_badge: true,
      balance_badge: true,
      feather_badge: true,
      mind_badge: true,
      rain_badge: true,
      e4_sidney_defeated: true,
    };
    save.defeatedTrainers.push('e4_sidney');

    // 1. Egg with 'cut' must NOT clear cut trees in overworld (route_116 c at x=10,y=4)
    internals.overworld.warpImmediate('route_116', 10, 5, 'up', false);
    tapAndStep(app, input, 'a', 6, 60);
    expect(app.getMode()).toBe('dialogue');
    for (let i = 0; i < 6 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('overworld');
    walkDirection(app, input, 'up', 1);
    expect(save.y).toBe(5);

    // 2. Healing at League Lobby Nurse Joy sets lastHeal to pokemon_league_lobby
    internals.overworld.warpImmediate('pokemon_league_lobby', 3, 6, 'up', false);
    tapAndStep(app, input, 'a', 8, 60);
    for (let i = 0; i < 8 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 6, 60);
    }
    expect(save.lastHeal.mapId).toBe('pokemon_league_lobby');

    // 3. Losing mid-Elite Four resets e4_*_defeated flags & defeatedTrainers and respawns in League Lobby
    internals.overworld.warpImmediate('elite_four_phoebe', 6, 6, 'up', false);
    internals.handleBlackout();
    expect(save.mapId).toBe('pokemon_league_lobby');
    expect(save.flags.e4_sidney_defeated).toBe(false);
    expect(save.defeatedTrainers).not.toContain('e4_sidney');
  });

  it('exercises Rods/Itemfinder/AcroBike/Dive/Flash/Fly, Gym Puzzles, Daycare, Trade Evo & Climax', () => {
    const canvas = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const app = createApp({
      canvas,
      input,
      audio,
      rng: createSeededRng(4242),
      autoStart: false,
      touchControls: false,
    });
    const internals = app as unknown as {
      saveState: ReturnType<typeof createNewGameState>;
      mode: string;
      overworld: {
        warpImmediate: (mapId: string, x: number, y: number, facing?: 'up' | 'down' | 'left' | 'right', banner?: boolean) => void;
        tryFish: (rodId: 'old_rod' | 'good_rod' | 'super_rod', save: NonNullable<ReturnType<PokemonEmeraldApp['getSaveState']>>) => { used: boolean; message: string };
        useItemfinder: (save: NonNullable<ReturnType<PokemonEmeraldApp['getSaveState']>>) => { used: boolean; message: string };
        useDiveFromField: (save: NonNullable<ReturnType<PokemonEmeraldApp['getSaveState']>>, idx?: number) => boolean;
        isBiking: () => boolean;
      };
      handlePartyFieldMove: (moveId: string, partyIndex: number) => void;
    };

    const save = createNewGameState({ rng: createSeededRng(100) });
    const swampert = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 50,
      rng: createSeededRng(101),
      moves: ['surf', 'dive', 'waterfall', 'flash'],
      moveDataById: EMERALD_DATA.movesById,
    });
    const swellow = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swellow'),
      level: 45,
      rng: createSeededRng(102),
      moves: ['fly', 'aerial_ace'],
      moveDataById: EMERALD_DATA.movesById,
    });
    const kadabra = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('kadabra'),
      level: 30,
      rng: createSeededRng(103),
      moveDataById: EMERALD_DATA.movesById,
    });
    save.party = [swampert, swellow, kadabra];
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat', 'balance', 'feather', 'mind', 'rain'];
    save.bag = {
      old_rod: 1,
      good_rod: 1,
      super_rod: 1,
      itemfinder: 1,
      acro_bike: 1,
      linking_cord: 1,
    };
    internals.saveState = save;
    internals.mode = 'overworld';

    // 1. Trade evolution via Linking Cord
    const bagEvo = internals as unknown as { uiContext: UiContext };
    const cordRes = bagEvo.uiContext.useBagItem!(save, 'linking_cord', 2);
    expect(cordRes.used).toBe(true);
    expect(cordRes.triggerEvolution?.targetSpeciesId).toBe('alakazam');

    // 2. HM05 Flash clears Dewford Gym darkness
    internals.overworld.warpImmediate('dewford_gym', 6, 13, 'up', false);
    internals.handlePartyFieldMove('flash', 0);
    expect(save.flags.flash_lit).toBe(true);
    for (let i = 0; i < 6 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }
    expect(app.getMode()).toBe('overworld');

    // 3. Mauville Gym switch_pad toggles electric barriers
    internals.overworld.warpImmediate('mauville_gym', 6, 9, 'up', false);
    walkDirection(app, input, 'up', 1); // blocked by electric_barrier at (6,8)
    expect(save.y).toBe(9);
    internals.overworld.warpImmediate('mauville_gym', 6, 11, 'right', false);
    walkDirection(app, input, 'right', 1); // step onto switch_pad at (7, 11)
    internals.overworld.warpImmediate('mauville_gym', 6, 9, 'up', false);
    walkDirection(app, input, 'up', 1); // electric_barrier at (6,8) is now open!
    expect(save.y).toBe(8);

    // 4. Fortree Gym rotating gate opens on A interact
    internals.overworld.warpImmediate('fortree_gym', 6, 10, 'up', false);
    tapAndStep(app, input, 'a', 4, 60); // interact with gate_tile at (6, 9)
    for (let i = 0; i < 6 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }
    walkDirection(app, input, 'up', 1);
    expect(save.y).toBe(9);

    // 5. Sootopolis Gym thin_ice cracks behind player and drops on cracked_ice
    internals.overworld.warpImmediate('sootopolis_gym', 7, 10, 'up', false);
    walkDirection(app, input, 'up', 1); // cracks (7,9)
    walkDirection(app, input, 'up', 1); // onto (7,8)
    walkDirection(app, input, 'down', 1); // back onto cracked (7,9) -> falls to B1F!
    stepFrames(app, 20, 40);
    expect(save.mapId).toBe('sootopolis_gym_b1f');

    // 6. Registered Key Item SELECT toggles Acro Bike & Itemfinder finds hidden items
    save.registeredKeyItemId = 'acro_bike';
    internals.overworld.warpImmediate('route_103', 13, 10, 'down', false);
    tapAndStep(app, input, 'select', 2, 50);
    expect(internals.overworld.isBiking()).toBe(true);

    // 7. Fishing on Dewford Town water triggers a wild bite dialogue
    internals.overworld.warpImmediate('dewford_town', 1, 10, 'left', false);
    const fishRes = internals.overworld.tryFish('super_rod', save);
    expect(fishRes.used).toBe(true);

    // 8. HM07 Dive transitions Route 128 <-> Underwater Route 128
    internals.overworld.warpImmediate('route_128', 11, 6, 'down', false);
    const dived = internals.overworld.useDiveFromField(save, 0);
    expect(dived).toBe(true);
    for (let i = 0; i < 6 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }
    stepFrames(app, 25, 40);
    expect(save.mapId).toBe('underwater_route128');

    // 9. Daycare passive EXP & Egg readiness ticks on movement
    save.daycarePokemon = [createPokemonInstance({ species: EMERALD_DATA.getSpecies('pikachu'), level: 10, rng: createSeededRng(77) }), createPokemonInstance({ species: EMERALD_DATA.getSpecies('pikachu'), level: 10, rng: createSeededRng(78) })];
    save.daycareStepsSinceEgg = 255;
    internals.overworld.warpImmediate('littleroot_town', 10, 10, 'down', false);
    const prevExp = save.daycarePokemon[0].exp;
    walkDirection(app, input, 'down', 1);
    expect(save.daycarePokemon[0].exp).toBe(prevExp + 1);
    expect(save.flags.daycare_egg_ready).toBe(true);

    // 10. Itemfinder finds hidden item on route_103, and Dive rejects dry land / shallow surf
    internals.overworld.warpImmediate('route_103', 13, 10, 'down', false);
    const findRes = internals.overworld.useItemfinder(save);
    expect(findRes.used).toBe(true);
    expect(findRes.message).toContain('responding');

    internals.overworld.warpImmediate('littleroot_town', 10, 10, 'down', false);
    expect(internals.overworld.useDiveFromField(save, 0)).toBe(false);
    for (let i = 0; i < 4 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }

    // 11. Switching Mach <-> Acro Bike stays mounted and toggles acro mode
    save.bag.mach_bike = 1;
    save.bag.acro_bike = 1;
    const owCtrl = internals.overworld as unknown as {
      toggleBike: (k?: 'mach' | 'acro') => boolean;
      isBiking: () => boolean;
      isAcroBiking: () => boolean;
    };
    if (owCtrl.isBiking()) owCtrl.toggleBike('acro'); // dismount if mounted
    expect(owCtrl.toggleBike('mach')).toBe(true);
    expect(owCtrl.isBiking()).toBe(true);
    expect(owCtrl.isAcroBiking()).toBe(false);
    expect(owCtrl.toggleBike('acro')).toBe(true);
    expect(owCtrl.isBiking()).toBe(true);
    expect(owCtrl.isAcroBiking()).toBe(true);
  });

  it('exercises scrollable Fly hubs, interactive Day Care/Move Deleter/BP Exchange, and Regi/flee safety', () => {
    const canvas = createMockCanvas2dContext();
    const input = createInputManager();
    const audio = createMockAudio();
    const app = createApp({
      canvas,
      input,
      audio,
      rng: createSeededRng(5150),
      autoStart: false,
      touchControls: false,
    });
    const internals = app as unknown as {
      saveState: ReturnType<typeof createNewGameState>;
      mode: string;
      overworld: {
        warpImmediate: (mapId: string, x: number, y: number, facing?: 'up' | 'down' | 'left' | 'right', banner?: boolean) => void;
      };
      handlePartyFieldMove: (moveId: string, partyIndex: number) => void;
      scriptRunner: {
        start: (actions: unknown[], onDone?: () => void) => void;
      };
    };

    const save = createNewGameState({ rng: createSeededRng(200) });
    const swellow = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swellow'),
      level: 45,
      rng: createSeededRng(201),
      moves: ['fly', 'aerial_ace', 'quick_attack', 'wing_attack'],
      moveDataById: EMERALD_DATA.movesById,
    });
    const swampert = createPokemonInstance({
      species: EMERALD_DATA.getSpecies('swampert'),
      level: 50,
      rng: createSeededRng(202),
      moves: ['surf', 'muddy_water', 'earthquake'],
      moveDataById: EMERALD_DATA.movesById,
    });
    save.party = [swellow, swampert];
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat', 'balance', 'feather', 'mind', 'rain'];
    save.battlePoints = 25;
    internals.saveState = save;
    internals.mode = 'overworld';

    // 1. Fly opens scrollable dialogue choices cleanly inside 240x160 viewport
    internals.overworld.warpImmediate('littleroot_town', 10, 10, 'down', false);
    internals.handlePartyFieldMove('fly', 0);
    stepFrames(app, 6, 80);
    app.render();
    tapAndStep(app, input, 'down', 2, 50); // scroll down to OLDALE -> confirm!
    tapAndStep(app, input, 'a', 4, 60);
    stepFrames(app, 6, 80);
    expect(save.mapId).toBe('oldale_town');

    // 2. Move Deleter asks instead of blindly deleting, and removes selected move
    internals.overworld.warpImmediate('lilycove_city', 10, 14, 'up', false);
    tapAndStep(app, input, 'a', 6, 60); // talk to Move Deleter
    tapAndStep(app, input, 'a', 6, 60); // pick Swellow (slot 0)
    tapAndStep(app, input, 'a', 6, 60); // pick move 0 ('fly')
    for (let i = 0; i < 6 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }
    expect(swellow.moves.some((m) => m.moveId === 'fly')).toBe(false);

    // 3. Battle Frontier BP Exchange spends 5 BP for Rare Candy
    internals.overworld.warpImmediate('battle_frontier', 16, 11, 'up', false);
    tapAndStep(app, input, 'a', 6, 60); // talk to BP clerk
    tapAndStep(app, input, 'a', 6, 60); // select RARE CANDY (5 BP)
    for (let i = 0; i < 6 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 4, 60);
    }
    expect(save.battlePoints).toBe(20);
    expect(save.bag.rare_candy).toBe(1);

    // 4. Running from stationary legendary battle must NOT mark it caught
    internals.overworld.warpImmediate('desert_ruins', 6, 4, 'up', false);
    tapAndStep(app, input, 'a', 6, 60); // interact with Regirock
    for (let i = 0; i < 8 && app.getMode() === 'dialogue'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(app.getMode()).toBe('battle');
    // Force battle end as 'run' via BattleScene internals or fight escape
    tapAndStep(app, input, 'down', 2, 40);
    tapAndStep(app, input, 'right', 2, 40);
    tapAndStep(app, input, 'a', 4, 60);
    for (let i = 0; i < 20 && app.getMode() !== 'overworld'; i++) {
      tapAndStep(app, input, 'a', 6, 80);
    }
    expect(save.flags.regirock_caught).not.toBe(true);
  });
});
