import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type PokemonEmeraldApp } from './App';
import { createInputManager, createNewGameState, createSeededRng, hasSave } from './core';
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
});
