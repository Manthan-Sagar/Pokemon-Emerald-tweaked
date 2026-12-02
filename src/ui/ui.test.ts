import { describe, expect, it, vi } from 'vitest';
import {
  createEggInstance,
  createInputManager,
  createNewGameState,
  createPokemonInstance,
  createSeededRng,
} from '../core';
import type {
  AudioController,
  AudioTrackId,
  BattleAction,
  BattleState,
  ButtonKey,
  ItemData,
  MoveData,
  PlayerSaveState,
  SfxId,
  SpeciesData,
  StatStages,
} from '../types';
import {
  BagScene,
  BattleSceneController,
  ChoiceMenu,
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
  getPokemonDisplayName,
  type BattleRunner,
  type UiContext,
  type UiDataLookup,
} from './index';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const calls: { fillRect: number } = { fillRect: 0 };
  return new Proxy(
    {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '10px monospace',
      fillRect: () => {
        calls.fillRect++;
      },
      strokeRect: () => {},
      clearRect: () => {},
      fillText: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      save: () => {},
      restore: () => {},
    },
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop as keyof typeof target];
        }
        return () => {};
      },
    },
  ) as unknown as CanvasRenderingContext2D;
}

const TEST_SPECIES: Record<string, SpeciesData> = {
  treecko: {
    id: 'treecko',
    dexNumber: 252,
    hoennDexNumber: 1,
    name: 'TREECKO',
    category: 'WOOD GECKO POKéMON',
    types: ['grass'],
    baseStats: { hp: 40, atk: 45, def: 35, spa: 65, spd: 55, spe: 70 },
    catchRate: 45,
    baseExp: 65,
    evYield: { spe: 1 },
    abilities: ['overgrow'],
    growthRate: 'medium_slow',
    genderRatio: 12.5,
    learnset: [
      { level: 1, moveId: 'pound' },
      { level: 1, moveId: 'leer' },
      { level: 6, moveId: 'absorb' },
    ],
    tmCompatibility: ['tm09'],
    evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'grovyle' }],
    pokedexEntry: 'Treecko has small hooks on the bottom of its feet.',
    palette: { primary: '#48b058', secondary: '#c83838', accent: '#f8d030' },
  },
  grovyle: {
    id: 'grovyle',
    dexNumber: 253,
    hoennDexNumber: 2,
    name: 'GROVYLE',
    category: 'WOOD GECKO POKéMON',
    types: ['grass'],
    baseStats: { hp: 50, atk: 65, def: 45, spa: 85, spd: 65, spe: 95 },
    catchRate: 45,
    baseExp: 141,
    evYield: { spe: 2 },
    abilities: ['overgrow'],
    growthRate: 'medium_slow',
    genderRatio: 12.5,
    learnset: [{ level: 1, moveId: 'pound' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Leaves grow out of Grovyle body to camouflage it in forests.',
    palette: { primary: '#389848', secondary: '#d04038', accent: '#f8d840' },
  },
  torchic: {
    id: 'torchic',
    dexNumber: 255,
    hoennDexNumber: 4,
    name: 'TORCHIC',
    category: 'CHICK POKéMON',
    types: ['fire'],
    baseStats: { hp: 45, atk: 60, def: 40, spa: 70, spd: 50, spe: 45 },
    catchRate: 45,
    baseExp: 65,
    evYield: { spa: 1 },
    abilities: ['blaze'],
    growthRate: 'medium_slow',
    genderRatio: 12.5,
    learnset: [
      { level: 1, moveId: 'scratch' },
      { level: 1, moveId: 'growl' },
    ],
    tmCompatibility: [],
    evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'combusken' }],
    pokedexEntry: 'Torchic sticks with its Trainer, following behind with unsteady steps.',
    palette: { primary: '#f08030', secondary: '#f8d030', accent: '#e04038' },
  },
  mudkip: {
    id: 'mudkip',
    dexNumber: 258,
    hoennDexNumber: 7,
    name: 'MUDKIP',
    category: 'MUD FISH POKéMON',
    types: ['water'],
    baseStats: { hp: 50, atk: 70, def: 50, spa: 50, spd: 50, spe: 40 },
    catchRate: 45,
    baseExp: 65,
    evYield: { atk: 1 },
    abilities: ['torrent'],
    growthRate: 'medium_slow',
    genderRatio: 12.5,
    learnset: [
      { level: 1, moveId: 'tackle' },
      { level: 1, moveId: 'growl' },
    ],
    tmCompatibility: [],
    evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'marshtomp' }],
    pokedexEntry: 'The fin on Mudkip head acts as highly sensitive radar.',
    palette: { primary: '#5098e8', secondary: '#f09030', accent: '#d8e8f8' },
  },
  zigzagoon: {
    id: 'zigzagoon',
    dexNumber: 263,
    hoennDexNumber: 12,
    name: 'ZIGZAGOON',
    category: 'TINY RACCOON POKéMON',
    types: ['normal'],
    baseStats: { hp: 38, atk: 30, def: 41, spa: 30, spd: 41, spe: 60 },
    catchRate: 255,
    baseExp: 60,
    evYield: { spe: 1 },
    abilities: ['pickup'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'tackle' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Zigzagoon restlessly wanders everywhere at all times.',
    palette: { primary: '#a87848', secondary: '#f8f0e0', accent: '#383028' },
  },
};

const TEST_MOVES: Record<string, MoveData> = {
  pound: {
    id: 'pound',
    name: 'POUND',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Pounds the foe with forelegs or tail.',
  },
  leer: {
    id: 'leer',
    name: 'LEER',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 30,
    priority: 0,
    target: 'all_enemies',
    effect: { kind: 'stat_change', target: 'enemy', changes: { def: -1 } },
    secondaryChance: 0,
    description: 'Frightens the foe with a leer to lower DEFENSE.',
  },
  absorb: {
    id: 'absorb',
    name: 'ABSORB',
    type: 'grass',
    category: 'special',
    power: 20,
    accuracy: 100,
    pp: 25,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'drain', fraction: 0.5 },
    secondaryChance: 0,
    description: 'An attack that absorbs half the damage inflicted.',
  },
  quick_attack: {
    id: 'quick_attack',
    name: 'QUICK ATTACK',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 30,
    priority: 1,
    target: 'single_enemy',
    effect: { kind: 'priority' },
    secondaryChance: 0,
    description: 'Hurls at the foe at blinding speed. Always strikes first.',
  },
  pursuit: {
    id: 'pursuit',
    name: 'PURSUIT',
    type: 'dark',
    category: 'special',
    power: 40,
    accuracy: 100,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Inflicts double damage if used on a foe switching out.',
  },
  tackle: {
    id: 'tackle',
    name: 'TACKLE',
    type: 'normal',
    category: 'physical',
    power: 35,
    accuracy: 95,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Charges the foe with a full-body tackle.',
  },
  scratch: {
    id: 'scratch',
    name: 'SCRATCH',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Scratches the foe with sharp claws.',
  },
  growl: {
    id: 'growl',
    name: 'GROWL',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 40,
    priority: 0,
    target: 'all_enemies',
    effect: { kind: 'stat_change', target: 'enemy', changes: { atk: -1 } },
    secondaryChance: 0,
    description: 'Growls cutely to lower the foe ATTACK.',
  },
};

const TEST_ITEMS: Record<string, ItemData> = {
  potion: {
    id: 'potion',
    name: 'POTION',
    pocket: 'items',
    price: 300,
    sellPrice: 150,
    description: 'Restores the HP of a POKéMON by 20 points.',
    effect: { kind: 'heal_hp', amount: 20 },
    usableInBattle: true,
    usableInOverworld: true,
    holdable: true,
  },
  antidote: {
    id: 'antidote',
    name: 'ANTIDOTE',
    pocket: 'items',
    price: 100,
    sellPrice: 50,
    description: 'Heals a poisoned POKéMON.',
    effect: { kind: 'heal_status', status: 'poison' },
    usableInBattle: true,
    usableInOverworld: true,
    holdable: true,
  },
  poke_ball: {
    id: 'poke_ball',
    name: 'POKé BALL',
    pocket: 'pokeballs',
    price: 200,
    sellPrice: 100,
    description: 'A tool used for catching wild POKéMON.',
    effect: { kind: 'pokeball', catchMultiplier: 1, ballType: 'poke_ball' },
    usableInBattle: true,
    usableInOverworld: false,
    holdable: true,
  },
  tm09: {
    id: 'tm09',
    name: 'TM09',
    pocket: 'tms_hms',
    price: 3000,
    sellPrice: 1500,
    description: 'Fires seeds in rapid succession.',
    effect: { kind: 'tm_hm', tmId: 'tm09', moveId: 'absorb', isHm: false },
    usableInOverworld: true,
  },
  hm01: {
    id: 'hm01',
    name: 'HM01',
    pocket: 'tms_hms',
    price: 0,
    sellPrice: 0,
    description: 'Cuts down thin trees with sharp claws.',
    effect: { kind: 'tm_hm', tmId: 'hm01', moveId: 'scratch', isHm: true },
    usableInOverworld: true,
  },
  protein: {
    id: 'protein',
    name: 'PROTEIN',
    pocket: 'items',
    price: 9800,
    sellPrice: 4900,
    description: 'Raises base ATTACK of one POKéMON.',
    effect: { kind: 'vitamin', stat: 'atk', amount: 10 },
    holdable: true,
  },
  rare_candy: {
    id: 'rare_candy',
    name: 'RARE CANDY',
    pocket: 'items',
    price: 4800,
    sellPrice: 2400,
    description: 'Raises the level of one POKéMON by 1.',
    effect: { kind: 'rare_candy' },
    usableInOverworld: true,
    holdable: true,
  },
  leaf_stone: {
    id: 'leaf_stone',
    name: 'LEAF STONE',
    pocket: 'items',
    price: 2100,
    sellPrice: 1050,
    description: 'Makes certain species of POKéMON evolve.',
    effect: { kind: 'evolution_stone', stoneId: 'leaf_stone' },
    usableInOverworld: true,
    holdable: true,
  },
  oran_berry: {
    id: 'oran_berry',
    name: 'ORAN BERRY',
    pocket: 'berries',
    price: 20,
    sellPrice: 10,
    description: 'A hold item that restores 10 HP in battle.',
    effect: { kind: 'heal_hp', amount: 10 },
    usableInBattle: true,
    usableInOverworld: true,
    holdable: true,
  },
  revival_herb: {
    id: 'revival_herb',
    name: 'REVIVAL HERB',
    pocket: 'items',
    price: 2800,
    sellPrice: 1400,
    description: 'A very bitter medicinal herb. It revives a fainted POKéMON.',
    effect: { kind: 'revive', hpFraction: 1 },
    usableInBattle: true,
    usableInOverworld: true,
    holdable: true,
  },
  ether: {
    id: 'ether',
    name: 'ETHER',
    pocket: 'items',
    price: 1200,
    sellPrice: 600,
    description: 'Restores the PP of a selected move by 10.',
    effect: { kind: 'restore_pp', amount: 10, allMoves: false },
    usableInBattle: true,
    usableInOverworld: true,
    holdable: true,
  },
  running_shoes: {
    id: 'running_shoes',
    name: 'RUNNING SHOES',
    pocket: 'key_items',
    price: 0,
    sellPrice: 0,
    description: 'Allows faster movement across Hoenn.',
    effect: { kind: 'key_item', keyAction: 'running_shoes' },
    usableInOverworld: true,
    holdable: false,
  },
};

function createTestData(): UiDataLookup {
  return {
    getSpecies: (id) => TEST_SPECIES[id],
    getMove: (id) => TEST_MOVES[id],
    getItem: (id) => TEST_ITEMS[id],
    getAllSpecies: () => Object.values(TEST_SPECIES),
  };
}

function createMockAudio(): AudioController & { sfxPlayed: SfxId[]; bgmPlayed: AudioTrackId[] } {
  let muted = false;
  let volume = 0.7;
  let current: AudioTrackId = 'none';
  const sfxPlayed: SfxId[] = [];
  const bgmPlayed: AudioTrackId[] = [];
  return {
    sfxPlayed,
    bgmPlayed,
    playBgm(track) {
      current = track;
      bgmPlayed.push(track);
    },
    stopBgm() {
      current = 'none';
    },
    playSfx(sfx) {
      sfxPlayed.push(sfx);
    },
    setMuted(m) {
      muted = m;
    },
    isMuted() {
      return muted;
    },
    setVolume(v) {
      volume = v;
    },
    getVolume() {
      return volume;
    },
    getCurrentTrack() {
      return current;
    },
    unlock() {},
  };
}

function createTestContext(saveState: PlayerSaveState | null): {
  context: UiContext;
  audio: ReturnType<typeof createMockAudio>;
  screenChanges: { mode: string; payload?: unknown }[];
} {
  const audio = createMockAudio();
  const screenChanges: { mode: string; payload?: unknown }[] = [];
  const context: UiContext = {
    data: createTestData(),
    audio,
    getSaveState: () => saveState,
    setScreen: (mode, payload) => {
      screenChanges.push({ mode, payload });
    },
  };
  return { context, audio, screenChanges };
}

function stepKey(
  inputMgr: ReturnType<typeof createInputManager>,
  scene: { update: (dtMs: number, input: ReturnType<typeof inputMgr.snapshot>) => void },
  key?: ButtonKey,
  dtMs: number = 16,
): void {
  if (key) inputMgr.tapButton(key);
  scene.update(dtMs, inputMgr.snapshot());
}

function emptyStages(): StatStages {
  return { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
}

describe('src/ui scenes and menus', () => {
  it('TitleScene handles Splash -> Main Menu for New Game vs Continue with save summary', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();

    // Case 1: No save present -> only NEW GAME and OPTIONS
    const { context: noSaveCtx } = createTestContext(null);
    noSaveCtx.hasSave = () => false;
    const onNewGame = vi.fn();
    const titleNoSave = new TitleScene(noSaveCtx, { onNewGame });
    titleNoSave.enter();

    expect(titleNoSave.getPhase()).toBe('splash');
    stepKey(input, titleNoSave, 'start');
    expect(titleNoSave.getPhase()).toBe('menu');
    expect(titleNoSave.getMenuItems()).toEqual(['new_game', 'options']);
    expect(titleNoSave.getSelectedOption()).toBe('new_game');
    titleNoSave.render(ctx2d);

    stepKey(input, titleNoSave, 'a');
    expect(onNewGame).toHaveBeenCalledTimes(1);

    // Case 2: Save present -> CONTINUE shows summary + selects Continue
    const save = createNewGameState({
      name: 'MAY',
      gender: 'girl',
      rng: createSeededRng(10),
    });
    save.badges = ['stone', 'knuckle'];
    save.pokedexCaught = ['torchic', 'zigzagoon'];
    save.playTimeSeconds = 3720; // 1:02

    const { context: saveCtx } = createTestContext(save);
    saveCtx.hasSave = () => true;
    const onContinue = vi.fn();
    const titleWithSave = new TitleScene(saveCtx, { onContinue });
    titleWithSave.enter();
    stepKey(input, titleWithSave, 'a');

    expect(titleWithSave.getMenuItems()).toEqual(['continue', 'new_game', 'options']);
    expect(titleWithSave.getSaveSummary()).toEqual({
      name: 'MAY',
      gender: 'girl',
      badgesCount: 2,
      pokedexCount: 2,
      playTimeSeconds: 3720,
    });
    titleWithSave.render(ctx2d);

    stepKey(input, titleWithSave, 'a');
    expect(onContinue).toHaveBeenCalledTimes(1);

    // Move down to NEW GAME and verify selection
    stepKey(input, titleWithSave, 'down');
    expect(titleWithSave.getSelectedOption()).toBe('new_game');
  });

  it('IntroScene progresses Birch dialogue -> Boy/Girl selector -> A-Z keyboard + preset naming', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ rng: createSeededRng(1) });
    const { context } = createTestContext(save);
    const onComplete = vi.fn();

    const intro = new IntroScene(context);
    intro.enter({ onComplete });
    expect(intro.getStep()).toBe('birch_intro');

    // Advance all Birch intro pages via A taps
    for (let i = 0; i < 12 && intro.getStep() === 'birch_intro'; i++) {
      stepKey(input, intro, 'a');
    }
    expect(intro.getStep()).toBe('gender');
    expect(intro.getSelectedGender()).toBe('boy');

    // Switch to Girl and confirm
    stepKey(input, intro, 'right');
    expect(intro.getSelectedGender()).toBe('girl');
    intro.render(ctx2d);
    stepKey(input, intro, 'a');
    expect(intro.getStep()).toBe('name');
    expect(intro.getName()).toBe('MAY');

    // Clear default name with B x3, move to keyboard, type 'A' + 'B' -> 'AB'
    stepKey(input, intro, 'b');
    stepKey(input, intro, 'b');
    stepKey(input, intro, 'b');
    expect(intro.getName()).toBe('');

    // Move right from presets to keyboard ('A' at [0][0]), tap A, right to 'B', tap A
    stepKey(input, intro, 'right');
    stepKey(input, intro, 'a');
    stepKey(input, intro, 'right');
    stepKey(input, intro, 'a');
    expect(intro.getName()).toBe('AB');
    intro.render(ctx2d);

    // Press Start to confirm name and finish Birch outro
    stepKey(input, intro, 'start');
    expect(intro.getStep()).toBe('birch_outro');
    for (let i = 0; i < 10; i++) {
      stepKey(input, intro, 'a');
    }
    expect(onComplete).toHaveBeenCalledWith({ name: 'AB', gender: 'girl' });
  });

  it('DialogueOverlay & ChoiceMenu support text speeds, typewriter skip, paging, and choice input', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ rng: createSeededRng(2) });
    const { context } = createTestContext(save);

    const dialogue = new DialogueOverlay(context);
    const onChoice = vi.fn();
    const onComplete = vi.fn();

    // Slow speed reveals fewer characters than fast speed over same dtMs
    dialogue.open(['Hello Hoenn trainer! Welcome to Littleroot Town!'], {
      speaker: 'MOM',
      textSpeed: 'slow',
    });
    dialogue.update(100, input.snapshot());
    const slowCount = dialogue.getVisibleText().length;

    dialogue.open(['Hello Hoenn trainer! Welcome to Littleroot Town!'], {
      textSpeed: 'fast',
    });
    dialogue.update(100, input.snapshot());
    const fastCount = dialogue.getVisibleText().length;
    expect(fastCount).toBeGreaterThan(slowCount);

    // Press A while typing finishes current page, A again advances/opens choice
    dialogue.open(['Choose your path!'], {
      textSpeed: 'slow',
      choices: ['YES', 'NO'],
      onChoice,
      onComplete,
    });
    expect(dialogue.isPageComplete()).toBe(false);
    stepKey(input, dialogue, 'a');
    expect(dialogue.isPageComplete()).toBe(true);
    expect(dialogue.getChoiceMenu().isActive()).toBe(true);
    dialogue.render(ctx2d);

    // Move down to NO and select
    stepKey(input, dialogue, 'down');
    expect(dialogue.getChoiceMenu().getSelectedIndex()).toBe(1);
    stepKey(input, dialogue, 'a');
    expect(onChoice).toHaveBeenCalledWith(1, 'NO');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(dialogue.isActive()).toBe(false);

    // Standalone ChoiceMenu cancel with B
    const onCancel = vi.fn();
    const choice = new ChoiceMenu(context);
    choice.open(['ATTACK', 'DEFEND'], { onCancel });
    stepKey(input, choice, 'b');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('StartMenuOverlay navigates all 7 items, executes SAVE, and MapPopupBanner animates', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ name: 'BRENDAN', rng: createSeededRng(3) });
    const { context } = createTestContext(save);
    const saveSpy = vi.fn(() => true);
    context.saveGame = saveSpy;

    const popup = new MapPopupBanner();
    popup.show('LITTLEROOT TOWN');
    expect(popup.isVisible()).toBe(true);
    expect(popup.getCurrentY()).toBe(-28);
    popup.update(250);
    expect(popup.getCurrentY()).toBe(4);
    popup.render(ctx2d);
    popup.update(2500);
    expect(popup.isVisible()).toBe(false);

    const onSelect = vi.fn();
    const onClose = vi.fn();
    const menu = new StartMenuOverlay(context, { onSelect, onClose });
    menu.open();
    expect(menu.getEntries().map((e) => e.id)).toEqual([
      'pokedex',
      'pokemon',
      'bag',
      'card',
      'save',
      'option',
      'exit',
    ]);

    // Move to BAG (index 2) and activate
    stepKey(input, menu, 'down');
    stepKey(input, menu, 'down');
    expect(menu.getSelectedItem()).toBe('bag');
    stepKey(input, menu, 'a');
    expect(onSelect).toHaveBeenCalledWith('bag');

    // Move to SAVE (index 4) and save game
    stepKey(input, menu, 'down');
    stepKey(input, menu, 'down');
    expect(menu.getSelectedItem()).toBe('save');
    stepKey(input, menu, 'a'); // Opens save confirmation
    stepKey(input, menu, 'a'); // Confirm YES
    expect(saveSpy).toHaveBeenCalledTimes(1);
    menu.render(ctx2d);
    // Advance saved confirmation message
    stepKey(input, menu, 'a');
    stepKey(input, menu, 'a');
    expect(onClose).toHaveBeenCalled();
  });

  it('StarterSelectScene lets player preview Treecko/Torchic/Mudkip and confirm selection', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ rng: createSeededRng(4) });
    const { context } = createTestContext(save);
    const onSelect = vi.fn();

    const scene = new StarterSelectScene(context);
    scene.enter({ onSelect });
    expect(scene.getSelectedStarter()).toBe('treecko');

    stepKey(input, scene, 'right');
    expect(scene.getSelectedStarter()).toBe('torchic');
    stepKey(input, scene, 'right');
    expect(scene.getSelectedStarter()).toBe('mudkip');
    scene.render(ctx2d);

    // Open confirm, pick NO first, then reopen and pick YES
    stepKey(input, scene, 'a');
    expect(scene.isConfirming()).toBe(true);
    stepKey(input, scene, 'down'); // NO
    stepKey(input, scene, 'a');
    expect(onSelect).not.toHaveBeenCalled();
    expect(scene.isConfirming()).toBe(false);

    stepKey(input, scene, 'a');
    stepKey(input, scene, 'a'); // YES
    expect(onSelect).toHaveBeenCalledWith('mudkip');
  });

  it('BagScene switches across all 5 pockets with Left/Right and handles Use/Give/Cancel', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(5);
    const save = createNewGameState({ rng });
    const mon = createPokemonInstance({ species: TEST_SPECIES.treecko, level: 5, rng });
    mon.currentHp = 8;
    save.party.push(mon);
    save.bag = {
      potion: 2,
      poke_ball: 5,
      tm09: 1,
      oran_berry: 3,
      running_shoes: 1,
    };

    const { context } = createTestContext(save);
    const bag = new BagScene(context);
    bag.enter();

    expect(bag.getActivePocket()).toBe('items');
    expect(bag.getItemsInPocket().map((s) => s.itemId)).toEqual(['potion']);

    stepKey(input, bag, 'right');
    expect(bag.getActivePocket()).toBe('pokeballs');
    expect(bag.getItemsInPocket().map((s) => s.itemId)).toEqual(['poke_ball']);

    stepKey(input, bag, 'right');
    expect(bag.getActivePocket()).toBe('tms_hms');
    stepKey(input, bag, 'right');
    expect(bag.getActivePocket()).toBe('berries');
    stepKey(input, bag, 'right');
    expect(bag.getActivePocket()).toBe('key_items');
    stepKey(input, bag, 'right');
    expect(bag.getActivePocket()).toBe('items');

    // Use Potion on party member 0
    stepKey(input, bag, 'a'); // Action menu
    expect(bag.isActionMenuOpen()).toBe(true);
    stepKey(input, bag, 'a'); // USE -> opens party target picker
    bag.render(ctx2d);
    stepKey(input, bag, 'a'); // Pick slot 0
    expect(save.party[0].currentHp).toBe(mon.stats.hp);
    expect(save.bag.potion).toBe(1);
    stepKey(input, bag, 'a'); // Dismiss healed message
  });

  it('ShopScene executes Buy and Sell flows with quantity selection and money/bag updates', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ rng: createSeededRng(6) });
    save.money = 1000;
    const { context } = createTestContext(save);

    const shop = new ShopScene(context);
    shop.enter({ items: ['potion', 'poke_ball'] });
    expect(shop.getPhase()).toBe('menu');

    // Enter BUY -> select POTION ($300) -> qty 2 ($600)
    stepKey(input, shop, 'a');
    expect(shop.getPhase()).toBe('buy');
    stepKey(input, shop, 'a');
    expect(shop.getPhase()).toBe('buy_qty');
    stepKey(input, shop, 'up');
    expect(shop.getQuantity()).toBe(2);
    shop.render(ctx2d);
    stepKey(input, shop, 'a'); // Confirm buy
    expect(save.money).toBe(400);
    expect(save.bag.potion).toBe(2);
    stepKey(input, shop, 'a'); // Dismiss thank you
    stepKey(input, shop, 'b'); // Back to BUY/SELL menu

    // Enter SELL -> sell 1 POTION (+$150)
    stepKey(input, shop, 'down'); // SELL
    stepKey(input, shop, 'a');
    expect(shop.getPhase()).toBe('sell');
    stepKey(input, shop, 'a');
    expect(shop.getPhase()).toBe('sell_qty');
    stepKey(input, shop, 'a'); // Sell 1
    expect(save.money).toBe(550);
    expect(save.bag.potion).toBe(1);
  });

  it('PokedexScene, TrainerCardScene, PartyScene, PcBoxScene, MoveLearnScene, EvolutionScene, and OptionsScene work cleanly', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(7);
    const save = createNewGameState({ rng });
    const starter = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 5,
      rng,
      moves: ['pound', 'leer', 'absorb', 'quick_attack'],
      moveDataById: TEST_MOVES,
    });
    const zig = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 3, rng });
    save.party.push(starter, zig);
    save.pokedexSeen = ['treecko', 'zigzagoon'];
    save.pokedexCaught = ['treecko'];
    save.badges = ['stone', 'knuckle', 'dynamo'];

    const { context } = createTestContext(save);

    // Pokedex
    const pokedex = new PokedexScene(context);
    pokedex.enter();
    expect(pokedex.getSpeciesList().length).toBeGreaterThan(0);
    stepKey(input, pokedex, 'a');
    expect(pokedex.isDetailOpen()).toBe(true);
    pokedex.render(ctx2d);
    stepKey(input, pokedex, 'b');
    expect(pokedex.isDetailOpen()).toBe(false);

    // Trainer Card
    const card = new TrainerCardScene(context);
    card.enter();
    stepKey(input, card, 'right');
    expect(card.getSelectedBadgeIndex()).toBe(1);
    card.render(ctx2d);

    // Party Summary & Switch
    const party = new PartyScene(context);
    party.enter({ mode: 'menu' });
    stepKey(input, party, 'a'); // Submenu on slot 0
    stepKey(input, party, 'a'); // SUMMARY
    expect(party.isSummaryOpen()).toBe(true);
    stepKey(input, party, 'right'); // Tab 1 Stats & Moves
    party.render(ctx2d);
    stepKey(input, party, 'b');
    expect(party.isSummaryOpen()).toBe(false);

    // PC Box Deposit & Withdraw + last-mon guard
    const pc = new PcBoxScene(context);
    pc.enter();
    stepKey(input, pc, 'down'); // Party slot 1 (Zigzagoon)
    stepKey(input, pc, 'a'); // Open menu
    stepKey(input, pc, 'a'); // DEPOSIT
    stepKey(input, pc, 'a'); // Dismiss message
    expect(save.party).toHaveLength(1);
    expect(save.pcBoxes[0]).toHaveLength(1);

    // Attempt depositing last party mon -> blocked!
    stepKey(input, pc, 'a');
    stepKey(input, pc, 'a');
    stepKey(input, pc, 'a');
    expect(save.party).toHaveLength(1);

    // Withdraw back from Box 1
    stepKey(input, pc, 'right');
    expect(pc.getPane()).toBe('box');
    stepKey(input, pc, 'a'); // Action menu
    stepKey(input, pc, 'a'); // WITHDRAW
    stepKey(input, pc, 'a'); // Dismiss message
    expect(save.party).toHaveLength(2);

    // Move Learn replacement
    const moveLearn = new MoveLearnScene(context);
    const learnCb = vi.fn();
    moveLearn.enter({
      pokemon: starter,
      moveId: 'pursuit',
      onComplete: learnCb,
    });
    stepKey(input, moveLearn, 'down'); // Select slot 1 (LEER)
    stepKey(input, moveLearn, 'a'); // Prompt confirm
    stepKey(input, moveLearn, 'a'); // YES
    stepKey(input, moveLearn, 'a'); // Skip typing "forgot LEER..."
    stepKey(input, moveLearn, 'a'); // Dismiss "forgot LEER..."
    expect(starter.moves[1].moveId).toBe('pursuit');
    expect(learnCb).toHaveBeenCalledWith(
      expect.objectContaining({ learned: true, replaceIndex: 1, replacedMoveId: 'leer' }),
    );

    // Evolution cancel with B
    const evo = new EvolutionScene(context);
    const evoCb = vi.fn();
    evo.enter({
      pokemon: starter,
      fromSpeciesId: 'treecko',
      toSpeciesId: 'grovyle',
      onComplete: evoCb,
    });
    stepKey(input, evo, 'a'); // Skip typing "What? TREECKO is evolving!"
    stepKey(input, evo, 'a'); // Advance to morphing
    expect(evo.getPhase()).toBe('morphing');
    stepKey(input, evo, 'b'); // Cancel evolution!
    expect(evo.getPhase()).toBe('cancelled');
    stepKey(input, evo, 'a'); // Skip cancelled dialogue
    stepKey(input, evo, 'a'); // Dismiss cancelled dialogue
    expect(evoCb).toHaveBeenCalledWith({
      evolved: false,
      fromSpeciesId: 'treecko',
      toSpeciesId: 'grovyle',
    });

    // OptionsScene mute + volume sync
    const options = new OptionsScene(context);
    options.enter();
    stepKey(input, options, 'right'); // textSpeed -> fast
    stepKey(input, options, 'down');
    stepKey(input, options, 'down');
    stepKey(input, options, 'down');
    stepKey(input, options, 'down'); // MUTE
    stepKey(input, options, 'right'); // muted -> true
    expect(context.audio?.isMuted()).toBe(true);
    stepKey(input, options, 'start'); // Confirm & save
    expect(save.options.textSpeed).toBe('fast');
    expect(save.options.muted).toBe(true);
  });

  it('BattleSceneController handles Fight -> Move selection, BattleEvents, Catching, and Forced Switch', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(11);
    const save = createNewGameState({ rng });
    const playerStarter = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 5,
      rng,
      moves: ['pound', 'leer'],
      moveDataById: TEST_MOVES,
    });
    const backupMon = createPokemonInstance({
      species: TEST_SPECIES.torchic,
      level: 5,
      rng,
      moves: ['scratch'],
      moveDataById: TEST_MOVES,
    });
    const enemyWild = createPokemonInstance({
      species: TEST_SPECIES.zigzagoon,
      level: 2,
      rng,
      moves: ['tackle'],
      moveDataById: TEST_MOVES,
    });
    save.party.push(playerStarter, backupMon);
    save.bag = { poke_ball: 3, potion: 1 };

    const { context } = createTestContext(save);

    const makeState = (overrides: Partial<BattleState> = {}): BattleState => ({
      config: {
        type: 'wild',
        enemyParty: [enemyWild],
        canRun: true,
        canCatch: true,
        bgKey: 'grass',
        bgmKey: 'wild_battle',
      },
      turn: 1,
      phase: 'command',
      player: {
        activeIndices: [0],
        party: [playerStarter, backupMon],
        statStages: [emptyStages()],
        volatiles: [{}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      enemy: {
        activeIndices: [0],
        party: [enemyWild],
        statStages: [emptyStages()],
        volatiles: [{}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      weather: 'none',
      weatherTurns: 0,
      escapeAttempts: 0,
      outcome: 'ongoing',
      participants: [0],
      log: [],
      ...overrides,
    });

    const submittedActions: BattleAction[] = [];
    const runner: BattleRunner = {
      executeTurn(state, action) {
        submittedActions.push(action);
        if (action.type === 'fight') {
          const nextEnemyHp = Math.max(1, enemyWild.currentHp - 7);
          enemyWild.currentHp = nextEnemyHp;
          return {
            state: makeState({ turn: state.turn + 1 }),
            events: [
              { type: 'message', text: 'TREECKO used POUND!' },
              {
                type: 'use_move',
                side: 'player',
                activeSlot: 0,
                moveId: 'pound',
                moveName: 'POUND',
                moveType: 'normal',
              },
              {
                type: 'damage',
                side: 'enemy',
                partyIndex: 0,
                amount: 7,
                hpBefore: nextEnemyHp + 7,
                hpAfter: nextEnemyHp,
                maxHp: enemyWild.stats.hp,
                effectiveness: 1,
                isCritical: false,
              },
            ],
          };
        }
        if (action.type === 'item' && action.itemId === 'poke_ball') {
          return {
            state: makeState({ phase: 'ended', outcome: 'caught', caughtPokemon: enemyWild }),
            events: [
              { type: 'message', text: 'BRENDAN threw a POKé BALL!' },
              { type: 'throw_ball', itemId: 'poke_ball', shakes: 3, caught: true },
              { type: 'message', text: 'Gotcha! ZIGZAGOON was caught!' },
              { type: 'battle_end', outcome: 'caught' },
            ],
          };
        }
        return { state, events: [] };
      },
      applyForcedSwitch(state, partyIndex) {
        return {
          state: makeState({
            phase: 'command',
            player: { ...state.player, activeIndices: [partyIndex] },
          }),
          events: [
            {
              type: 'send_out',
              side: 'player',
              partyIndex,
              speciesId: 'torchic',
              nickname: 'TORCHIC',
              level: 5,
            },
          ],
        };
      },
    };

    const battle = new BattleSceneController(context);
    const onBattleEnd = vi.fn();
    battle.enter({
      state: makeState(),
      events: [{ type: 'message', text: 'A wild ZIGZAGOON appeared!' }],
      runner,
      onBattleEnd,
    });

    // Dismiss intro message
    expect(battle.getUiMode()).toBe('playing');
    stepKey(input, battle, 'a');
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('command');

    // Open FIGHT -> move 0 (POUND)
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('fight');
    battle.render(ctx2d);
    stepKey(input, battle, 'a');
    expect(submittedActions[0]).toEqual({ type: 'fight', moveIndex: 0 });

    // Step through turn events (message -> use_move -> damage HP bar)
    for (let i = 0; i < 6 && battle.getUiMode() === 'playing'; i++) {
      stepKey(input, battle, 'a', 400);
    }
    expect(battle.getUiMode()).toBe('command');
    expect(battle.getDisplayedHp().enemy).toBe(enemyWild.currentHp);

    // Open BAG -> Poké Ball pocket -> throw POKé BALL
    stepKey(input, battle, 'right'); // BAG
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('bag');
    stepKey(input, battle, 'right'); // pokeballs pocket
    stepKey(input, battle, 'a'); // action menu
    stepKey(input, battle, 'a'); // USE poke_ball

    expect(submittedActions[1]).toEqual({
      type: 'item',
      itemId: 'poke_ball',
      targetPartyIndex: undefined,
    });

    for (let i = 0; i < 10 && battle.getUiMode() === 'playing'; i++) {
      stepKey(input, battle, 'a', 500);
    }
    expect(battle.getUiMode()).toBe('ended');
    expect(onBattleEnd).toHaveBeenCalledTimes(1);

    // Verify forced switch on faint
    playerStarter.currentHp = 0;
    battle.enter({
      state: makeState({ phase: 'forced_switch' }),
      runner,
    });
    expect(battle.getUiMode()).toBe('forced_switch');
    stepKey(input, battle, 'down'); // Select TORCHIC (index 1)
    stepKey(input, battle, 'a'); // Submenu: SHIFT
    stepKey(input, battle, 'a'); // Confirm SHIFT
    stepKey(input, battle, 'a', 300); // Finish send_out flash
    expect(battle.getUiMode()).toBe('command');
    expect(battle.getBattleState()?.player.activeIndices[0]).toBe(1);
  });

  it('BattleSceneController handles EXP gain, level up popup, learn_move_prompt, evolution_ready, battle Potion & Run block', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(21);
    const save = createNewGameState({ rng });
    const mon = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 15,
      rng,
      moves: ['pound', 'leer', 'absorb', 'quick_attack'],
      moveDataById: TEST_MOVES,
    });
    const foe = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 4, rng });
    save.party.push(mon);
    save.bag = { potion: 2, poke_ball: 1 };
    const { context } = createTestContext(save);

    const makeTrainerState = (overrides: Partial<BattleState> = {}): BattleState => ({
      config: {
        type: 'trainer',
        enemyParty: [foe],
        canRun: false,
        canCatch: false,
        bgKey: 'grass',
        bgmKey: 'trainer_battle',
      },
      turn: 1,
      phase: 'command',
      player: {
        activeIndices: [0],
        party: [mon],
        statStages: [emptyStages()],
        volatiles: [{}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      enemy: {
        activeIndices: [0],
        party: [foe],
        statStages: [emptyStages()],
        volatiles: [{}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      weather: 'none',
      weatherTurns: 0,
      escapeAttempts: 0,
      outcome: 'ongoing',
      participants: [0],
      log: [],
      ...overrides,
    });

    const moveChoiceSpy = vi.fn();
    const evoChoiceSpy = vi.fn();
    const itemActions: BattleAction[] = [];

    const runner: BattleRunner = {
      executeTurn(state, action) {
        itemActions.push(action);
        if (action.type === 'item') {
          return { state: makeTrainerState({ turn: state.turn + 1 }), events: [] };
        }
        return {
          state: makeTrainerState({ phase: 'ended', outcome: 'player_win' }),
          events: [
            {
              type: 'exp_gain',
              partyIndex: 0,
              amount: 200,
              expBefore: mon.exp,
              expAfter: mon.exp + 200,
            },
            {
              type: 'level_up',
              partyIndex: 0,
              newLevel: 16,
              statDeltas: { hp: 3, atk: 2, def: 1, spa: 3, spd: 2, spe: 3 },
              statsAfter: { ...mon.stats, hp: mon.stats.hp + 3 },
            },
            { type: 'learn_move_prompt', partyIndex: 0, moveId: 'pursuit' },
            {
              type: 'evolution_ready',
              partyIndex: 0,
              fromSpeciesId: 'treecko',
              toSpeciesId: 'grovyle',
            },
            { type: 'battle_end', outcome: 'player_win', prizeMoney: 200 },
          ],
        };
      },
      applyForcedSwitch(state) {
        return { state, events: [] };
      },
      onMoveLearnChoice(state, partyIndex, moveId, replaceIndex) {
        moveChoiceSpy(partyIndex, moveId, replaceIndex);
        if (replaceIndex !== null) {
          mon.moves[replaceIndex].moveId = moveId;
        }
        return { state, events: [] };
      },
      onEvolutionChoice(state, partyIndex, fromId, toId, accepted) {
        evoChoiceSpy(partyIndex, fromId, toId, accepted);
        return { state, events: [] };
      },
    };

    const battle = new BattleSceneController(context);
    battle.enter({ state: makeTrainerState(), runner });

    // Try RUN in trainer battle -> blocked message, stays in command after message
    stepKey(input, battle, 'down'); // POKéMON
    stepKey(input, battle, 'right'); // RUN
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('playing');
    stepKey(input, battle, 'a');
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('command');

    // Use Potion from BAG in battle -> opens party target selector -> submits item action with targetPartyIndex 0
    stepKey(input, battle, 'up'); // BAG
    stepKey(input, battle, 'a');
    expect(battle.getUiMode()).toBe('bag');
    stepKey(input, battle, 'a'); // Potion action menu
    stepKey(input, battle, 'a'); // USE -> Party target
    stepKey(input, battle, 'a'); // Party index 0
    expect(itemActions[0]).toEqual({
      type: 'item',
      itemId: 'potion',
      targetPartyIndex: 0,
    });
    expect(battle.getUiMode()).toBe('command');

    // FIGHT -> win battle -> EXP -> Level Up -> Learn Move -> Evolution
    stepKey(input, battle, 'left'); // FIGHT
    stepKey(input, battle, 'a');
    stepKey(input, battle, 'a'); // Move 0

    // EXP gain
    stepKey(input, battle, 'a', 400);
    // Level Up popup (render it too)
    battle.render(ctx2d);
    stepKey(input, battle, 'a', 100);
    // Now in MoveLearnScene
    expect(battle.getUiMode()).toBe('move_learn');
    battle.render(ctx2d);
    stepKey(input, battle, 'a'); // Select slot 0 (POUND)
    stepKey(input, battle, 'a'); // Confirm YES
    stepKey(input, battle, 'a'); // Skip "learned PURSUIT"
    stepKey(input, battle, 'a'); // Dismiss "learned PURSUIT"
    expect(moveChoiceSpy).toHaveBeenCalledWith(0, 'pursuit', 0);

    // Now in EvolutionScene
    expect(battle.getUiMode()).toBe('evolution');
    battle.render(ctx2d);
    stepKey(input, battle, 'a'); // Skip typing "What? TREECKO is evolving!"
    stepKey(input, battle, 'a'); // Advance to morphing
    expect(battle.getUiMode()).toBe('evolution');
    // Let morphing finish (2200ms+)
    stepKey(input, battle, undefined, 2300);
    battle.render(ctx2d);
    stepKey(input, battle, 'a'); // Skip "Congratulations!"
    stepKey(input, battle, 'a'); // Dismiss "Congratulations!"
    expect(evoChoiceSpy).toHaveBeenCalledWith(0, 'treecko', 'grovyle', true);
    expect(battle.getUiMode()).toBe('ended');
  });

  it('BagScene GIVE & REGISTER, PartyScene swap & faint guard, ShopScene insufficient funds, and IntroScene presets', () => {
    const input = createInputManager();
    const rng = createSeededRng(33);
    const save = createNewGameState({ rng });
    const m1 = createPokemonInstance({ species: TEST_SPECIES.treecko, level: 5, rng });
    const m2 = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 5, rng });
    m2.currentHp = 0; // fainted
    save.party.push(m1, m2);
    save.bag = { oran_berry: 2, running_shoes: 1, potion: 1 };
    save.money = 50; // Too broke for $300 Potion
    const { context } = createTestContext(save);

    // Bag GIVE held item & REGISTER key item
    const bag = new BagScene(context);
    bag.enter({ initialPocket: 'berries' });
    stepKey(input, bag, 'a'); // Action menu for oran_berry
    stepKey(input, bag, 'down'); // GIVE (after USE)
    stepKey(input, bag, 'a'); // Opens party give_item
    stepKey(input, bag, 'a'); // Give to slot 0
    stepKey(input, bag, 'a'); // Dismiss message
    expect(m1.heldItemId).toBe('oran_berry');
    expect(save.bag.oran_berry).toBe(1);

    stepKey(input, bag, 'right'); // key_items pocket
    stepKey(input, bag, 'a'); // Action menu for running_shoes
    stepKey(input, bag, 'down'); // REGISTER (after USE)
    stepKey(input, bag, 'a');
    expect(save.registeredKeyItemId).toBe('running_shoes');

    // PartyScene swap & forced_switch fainted guard
    const party = new PartyScene(context);
    party.enter({ mode: 'menu' });
    stepKey(input, party, 'a'); // Submenu on slot 0
    stepKey(input, party, 'down'); // SWITCH
    stepKey(input, party, 'a');
    stepKey(input, party, 'down'); // Target slot 1
    stepKey(input, party, 'a'); // Swap!
    expect(save.party[0].speciesId).toBe('torchic');
    expect(save.party[1].speciesId).toBe('treecko');

    const onSwitchSelect = vi.fn();
    party.enter({ mode: 'forced_switch', onSelect: onSwitchSelect });
    stepKey(input, party, 'a'); // Slot 0 (fainted torchic)
    stepKey(input, party, 'a'); // SHIFT -> blocked!
    expect(onSwitchSelect).not.toHaveBeenCalled();

    // ShopScene insufficient funds
    const shop = new ShopScene(context);
    shop.enter({ items: ['potion'] });
    stepKey(input, shop, 'a'); // BUY
    stepKey(input, shop, 'a'); // Try buying $300 Potion with $50
    expect(shop.getPhase()).toBe('buy'); // Blocked before buy_qty
    expect(save.money).toBe(50);

    // IntroScene preset quick selection
    const intro = new IntroScene(context);
    const onIntroDone = vi.fn();
    intro.enter({ skipDialogue: true, onComplete: onIntroDone });
    stepKey(input, intro, 'a'); // Pick boy -> name screen
    stepKey(input, intro, 'down'); // Preset index 1 ('ASH')
    stepKey(input, intro, 'a'); // Select 'ASH', jumps to OK
    expect(intro.getName()).toBe('ASH');
    stepKey(input, intro, 'a'); // Confirm OK
    expect(onIntroDone).toHaveBeenCalledWith({ name: 'ASH', gender: 'boy' });
  });

  it('BagScene TM/HM teaching handles compatibility, 4-move MoveLearnScene, and HM retention', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(41);
    const save = createNewGameState({ rng });
    const compatTreecko = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 5,
      rng,
      moves: ['pound', 'leer'],
      moveDataById: TEST_MOVES,
    });
    const fullTreecko = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 8,
      rng,
      moves: ['pound', 'leer', 'quick_attack', 'pursuit'],
      moveDataById: TEST_MOVES,
    });
    const incompZig = createPokemonInstance({
      species: TEST_SPECIES.zigzagoon,
      level: 3,
      rng,
      moves: ['tackle'],
      moveDataById: TEST_MOVES,
    });
    save.party.push(incompZig, compatTreecko, fullTreecko);
    save.bag = { tm09: 2 };

    const { context } = createTestContext(save);
    const bag = new BagScene(context);
    bag.enter({ initialPocket: 'tms_hms' });

    // 1. Incompatible target (slot 0 = zigzagoon) -> blocked, TM not consumed
    stepKey(input, bag, 'a'); // Action menu
    stepKey(input, bag, 'a'); // USE -> party move_teach
    bag.render(ctx2d);
    stepKey(input, bag, 'a'); // Pick zigzagoon
    stepKey(input, bag, 'a'); // Dismiss "cannot learn"
    expect(save.bag.tm09).toBe(2);
    expect(incompZig.moves.some((m) => m.moveId === 'absorb')).toBe(false);

    // 2. Compatible with < 4 moves (slot 1 = compatTreecko) -> learns directly & consumes TM
    stepKey(input, bag, 'a'); // Action menu
    stepKey(input, bag, 'a'); // USE
    stepKey(input, bag, 'down'); // Slot 1
    stepKey(input, bag, 'a'); // Pick compatTreecko
    stepKey(input, bag, 'a'); // Dismiss "learned ABSORB"
    expect(compatTreecko.moves.map((m) => m.moveId)).toContain('absorb');
    expect(save.bag.tm09).toBe(1);

    // 3. Compatible with 4 moves (slot 2 = fullTreecko) -> opens MoveLearnScene & replaces slot
    stepKey(input, bag, 'a'); // Action menu
    stepKey(input, bag, 'a'); // USE
    stepKey(input, bag, 'down');
    stepKey(input, bag, 'down'); // Slot 2
    stepKey(input, bag, 'a'); // Opens MoveLearnScene
    bag.render(ctx2d);
    stepKey(input, bag, 'down'); // Select slot 1 (LEER)
    stepKey(input, bag, 'a'); // Prompt confirm
    stepKey(input, bag, 'a'); // YES
    stepKey(input, bag, 'a'); // Skip "forgot LEER..."
    stepKey(input, bag, 'a'); // Dismiss
    expect(fullTreecko.moves[1].moveId).toBe('absorb');
    expect(save.bag.tm09 ?? 0).toBe(0);

    // 4. HM is NOT consumed when used
    TEST_SPECIES.treecko.tmCompatibility = ['tm09', 'hm01'];
    save.bag = { hm01: 1 };
    bag.enter({ initialPocket: 'tms_hms' });
    stepKey(input, bag, 'a');
    stepKey(input, bag, 'a');
    stepKey(input, bag, 'down'); // compatTreecko (3 moves)
    stepKey(input, bag, 'a');
    stepKey(input, bag, 'a');
    expect(compatTreecko.moves.map((m) => m.moveId)).toContain('scratch');
    expect(save.bag.hm01).toBe(1);
    TEST_SPECIES.treecko.tmCompatibility = ['tm09'];
  });

  it('PartyScene & BagScene handle bad_poison Antidote, Vitamins, and overworld triggerEvolution', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(52);
    const save = createNewGameState({ rng });
    const mon = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 15,
      rng,
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    });
    mon.status = 'bad_poison';
    mon.toxicCounter = 3;
    save.party.push(mon);
    save.bag = { antidote: 1, protein: 1, rare_candy: 1 };

    const { context } = createTestContext(save);
    const bag = new BagScene(context);

    // 1. Antidote cures bad_poison
    bag.enter({ initialPocket: 'items' });
    stepKey(input, bag, 'a'); // antidote menu
    stepKey(input, bag, 'a'); // USE
    stepKey(input, bag, 'a'); // slot 0
    stepKey(input, bag, 'a'); // dismiss toast
    expect(mon.status).toBe('none');
    expect(mon.toxicCounter).toBeUndefined();
    expect(save.bag.antidote ?? 0).toBe(0);

    // 2. Protein vitamin is usable in overworld & raises Atk EV
    const atkBefore = mon.evs.atk;
    stepKey(input, bag, 'a'); // protein menu
    stepKey(input, bag, 'a'); // USE
    stepKey(input, bag, 'a'); // slot 0
    stepKey(input, bag, 'a'); // dismiss toast
    expect(mon.evs.atk).toBe(atkBefore + 10);
    expect(save.bag.protein ?? 0).toBe(0);

    // 3. Rare Candy Lv.15 -> Lv.16 triggers overworld EvolutionScene
    stepKey(input, bag, 'a'); // rare_candy menu
    stepKey(input, bag, 'a'); // USE
    stepKey(input, bag, 'a'); // slot 0
    expect(mon.level).toBe(16);
    stepKey(input, bag, 'a'); // Dismiss "grew to Lv. 16!" -> opens EvolutionScene
    bag.render(ctx2d);
    stepKey(input, bag, 'a'); // Skip "What? TREECKO is evolving!"
    stepKey(input, bag, 'a'); // Start morphing
    stepKey(input, bag, undefined, 2300); // Finish morph
    stepKey(input, bag, 'a'); // Skip "Congratulations!"
    stepKey(input, bag, 'a'); // Dismiss -> finishes evolution
    expect(mon.speciesId).toBe('grovyle');
    expect(save.pokedexCaught).toContain('grovyle');
  });

  it('PokedexScene detail view skips unseen species when cycling with Up/Down', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const save = createNewGameState({ rng: createSeededRng(63) });
    // Treecko (#1 Hoenn) and Mudkip (#7 Hoenn) seen; Grovyle (#2), Torchic (#4), Zigzagoon (#12) unseen
    save.pokedexSeen = ['treecko', 'mudkip'];
    save.pokedexCaught = ['treecko'];

    const { context } = createTestContext(save);
    const pokedex = new PokedexScene(context);
    pokedex.enter();

    // Open Treecko (index 0) detail view
    stepKey(input, pokedex, 'a');
    expect(pokedex.isDetailOpen()).toBe(true);
    expect(pokedex.getSpeciesList()[pokedex.getCursorIndex()].id).toBe('treecko');

    // Pressing Down must skip Grovyle & Torchic and jump straight to Mudkip
    stepKey(input, pokedex, 'down');
    expect(pokedex.getSpeciesList()[pokedex.getCursorIndex()].id).toBe('mudkip');
    pokedex.render(ctx2d);

    // Pressing Down again wraps back to Treecko (skipping Zigzagoon)
    stepKey(input, pokedex, 'down');
    expect(pokedex.getSpeciesList()[pokedex.getCursorIndex()].id).toBe('treecko');

    // With only 1 seen species, Up/Down never lands on an unseen entry
    save.pokedexSeen = ['treecko'];
    stepKey(input, pokedex, 'up');
    expect(pokedex.getSpeciesList()[pokedex.getCursorIndex()].id).toBe('treecko');
  });

  it('TitleScene, IntroScene, BagScene, PartyScene, BattleSceneController, and PcBoxScene render layout polish without clipping', () => {
    const input = createInputManager();
    const rects: { x: number; y: number; w: number; h: number; fillStyle: string }[] = [];
    const texts: { text: string; x: number; y: number }[] = [];
    const ctx2d = {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '10px monospace',
      fillRect(this: { fillStyle: string }, x: number, y: number, w: number, h: number) {
        rects.push({ x, y, w, h, fillStyle: String(this.fillStyle) });
      },
      strokeRect: () => {},
      clearRect: () => {},
      fillText(text: string, x: number, y: number) {
        texts.push({ text, x, y });
      },
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      save: () => {},
      restore: () => {},
    } as unknown as CanvasRenderingContext2D;

    const save = createNewGameState({ rng: createSeededRng(77) });
    const mon = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 5,
      rng: createSeededRng(78),
    });
    save.party.push(mon);
    save.bag = { potion: 2, poke_ball: 3 };
    const { context } = createTestContext(save);

    // TitleScene fallback keeps PRESS START / Z visible across blink phases
    const title = new TitleScene(context);
    title.enter();
    rects.length = 0;
    title.render(ctx2d);
    const pressRectsAt0 = rects.filter((r) => r.y >= 124 && r.y <= 142).length;
    expect(pressRectsAt0).toBeGreaterThan(20);
    stepKey(input, title, undefined, 750);
    rects.length = 0;
    title.render(ctx2d);
    const pressRectsAt750 = rects.filter((r) => r.y >= 124 && r.y <= 142).length;
    expect(pressRectsAt750).toBe(pressRectsAt0);

    // IntroScene renders pixel-stepped oval spotlight (multiple 1px-tall scanline rects) & standard nameplate
    const intro = new IntroScene(context);
    intro.enter();
    rects.length = 0;
    intro.render(ctx2d);
    const ovalScanlines = rects.filter((r) => r.h === 1 && r.w > 20 && r.y >= 70 && r.y <= 97);
    expect(ovalScanlines.length).toBeGreaterThan(10);

    // BagScene draws item icon via drawItemIcon or fallback
    const drawItemIcon = vi.fn();
    const bag = new BagScene({ ...context, sprites: { drawItemIcon } });
    bag.enter();
    bag.render(ctx2d);

    // PcBoxScene holding prompt never exceeds 240px width
    const pc = new PcBoxScene(context);
    save.party.push(
      createPokemonInstance({
        species: TEST_SPECIES.torchic,
        level: 5,
        rng: createSeededRng(79),
      }),
    );
    pc.enter();
    stepKey(input, pc, 'a'); // action menu
    stepKey(input, pc, 'down'); // MOVE
    stepKey(input, pc, 'a'); // holding mon
    rects.length = 0;
    pc.render(ctx2d);
    for (const r of rects) {
      expect(r.x + r.w).toBeLessThanOrEqual(240);
    }
  });

  it('PartyScene displays Eggs as EGG, hides species identity, and blocks battle switching, TM teaching, held items, and cry leaks on Eggs', () => {
    const input = createInputManager();
    const save = createNewGameState({ rng: createSeededRng(88) });
    const egg = createEggInstance({
      species: TEST_SPECIES.treecko,
      eggSteps: 150,
      rng: createSeededRng(89),
      metLocation: 'LAVARIDGE TOWN',
    });
    save.party.push(egg);
    save.bag = { potion: 1, tm09: 1 };
    const { context } = createTestContext(save);
    const playCry = vi.fn();
    context.playCry = playCry;

    expect(getPokemonDisplayName(egg, context.data)).toBe('EGG');

    const partyScene = new PartyScene(context);
    const onSelect = vi.fn();
    partyScene.enter({ mode: 'battle_switch', onSelect });
    stepKey(input, partyScene, 'a'); // opens submenu
    stepKey(input, partyScene, 'a'); // chooses SHIFT
    expect(onSelect).not.toHaveBeenCalled();

    // Summary on Egg must NOT play species cry
    partyScene.enter({ mode: 'menu' });
    stepKey(input, partyScene, 'a'); // submenu: SUMMARY, SWITCH, CANCEL
    stepKey(input, partyScene, 'a'); // SUMMARY
    expect(partyScene.isSummaryOpen()).toBe(true);
    expect(playCry).not.toHaveBeenCalled();

    // Overworld & battle item use on Egg must be rejected
    partyScene.enter({ mode: 'item_target', itemId: 'potion', onSelect });
    stepKey(input, partyScene, 'a');
    expect(onSelect).not.toHaveBeenCalled();
    expect(save.bag.potion).toBe(1);

    partyScene.enter({ mode: 'battle_item_target', itemId: 'potion', onSelect });
    stepKey(input, partyScene, 'a');
    expect(onSelect).not.toHaveBeenCalled();
    expect(save.bag.potion).toBe(1);

    // Giving held item or teaching TM to an Egg (even when underlying species is TM-compatible) must be blocked
    partyScene.enter({ mode: 'give_item', itemId: 'potion', onSelect });
    stepKey(input, partyScene, 'a');
    expect(onSelect).not.toHaveBeenCalled();
    expect(egg.heldItemId).toBeNull();
    expect(save.bag.potion).toBe(1);

    partyScene.enter({ mode: 'move_teach', itemId: 'tm09', moveId: 'bullet_seed', onSelect });
    stepKey(input, partyScene, 'a');
    expect(onSelect).not.toHaveBeenCalled();

    // BagScene TM/HM teaching must also reject Eggs
    const bagScene = new BagScene(context);
    bagScene.enter({ mode: 'overworld' });
    stepKey(input, bagScene, 'right'); // pokeballs
    stepKey(input, bagScene, 'right'); // tms_hms
    stepKey(input, bagScene, 'a'); // open TM09 action menu
    stepKey(input, bagScene, 'a'); // USE -> opens party selector
    stepKey(input, bagScene, 'a'); // try teaching TM09 to Egg
    expect(egg.moves.some((m) => m.moveId === 'bullet_seed')).toBe(false);
    expect(save.bag.tm09).toBe(1);
  });

  it('PcBoxScene blocks depositing the last non-Egg Pokémon and hides Egg species identity in Box/Inspector', () => {
    const input = createInputManager();
    const save = createNewGameState({ rng: createSeededRng(91) });
    const starter = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 5,
      rng: createSeededRng(92),
    });
    const egg = createEggInstance({
      species: TEST_SPECIES.torchic,
      eggSteps: 100,
      rng: createSeededRng(93),
    });
    save.party.push(starter, egg);
    const drawPokemonSprite = vi.fn();
    const { context } = createTestContext(save);
    context.sprites = { drawPokemonSprite };

    const pc = new PcBoxScene(context);
    pc.enter();

    // Try to deposit Treecko while only an Egg remains -> must be blocked
    stepKey(input, pc, 'a'); // action menu on slot 0 (Treecko)
    stepKey(input, pc, 'a'); // DEPOSIT
    expect(save.party).toHaveLength(2);
    expect(save.pcBoxes[0]).toHaveLength(0);

    // Dismiss error and try MOVE pickup on Treecko -> must also be blocked
    stepKey(input, pc, 'a');
    stepKey(input, pc, 'a'); // action menu
    stepKey(input, pc, 'down'); // MOVE
    stepKey(input, pc, 'a');
    expect(save.party).toHaveLength(2);

    // Depositing the Egg itself IS allowed while Treecko remains in party
    stepKey(input, pc, 'a'); // dismiss message
    stepKey(input, pc, 'down'); // cursor to Egg (slot 1)
    stepKey(input, pc, 'a'); // action menu on Egg
    stepKey(input, pc, 'a'); // DEPOSIT
    expect(save.party).toHaveLength(1);
    expect(save.party[0].speciesId).toBe('treecko');
    expect(save.pcBoxes[0]).toHaveLength(1);
    expect(save.pcBoxes[0][0].isEgg).toBe(true);

    // Inspecting the Egg in the PC Box must not call drawPokemonSprite (no species sprite leak)
    stepKey(input, pc, 'a'); // dismiss deposited message
    stepKey(input, pc, 'right'); // switch focus to Box pane slot 0 (Egg)
    drawPokemonSprite.mockClear();
    const ctx2d = createMockCanvasContext();
    pc.render(ctx2d);
    expect(drawPokemonSprite).not.toHaveBeenCalled();
  });

  it('BattleSceneController reads live battle party for Bag/Party target guards (revival_herb on fainted mon vs alive mon)', () => {
    const input = createInputManager();
    const rng = createSeededRng(105);
    const save = createNewGameState({ rng });
    const saveLead = createPokemonInstance({ species: TEST_SPECIES.treecko, level: 5, rng });
    const saveBench = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 5, rng });
    // saveBench is alive in save.party, while battleBench fainted mid-battle!
    save.party.push(saveLead, saveBench);
    save.bag = { revival_herb: 1, potion: 1 };

    const battleLead = createPokemonInstance({ species: TEST_SPECIES.treecko, level: 5, rng });
    const battleBench = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 5, rng });
    battleBench.currentHp = 0; // fainted mid-battle
    const foe = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 3, rng });

    const { context } = createTestContext(save);
    const submitted: BattleAction[] = [];
    const runner: BattleRunner = {
      executeTurn(state, action) {
        submitted.push(action);
        return { state, events: [] };
      },
      applyForcedSwitch(state) {
        return { state, events: [] };
      },
    };

    const battle = new BattleSceneController(context);
    battle.enter({
      state: {
        config: {
          type: 'wild',
          enemyParty: [foe],
          canRun: true,
          canCatch: true,
          bgKey: 'grass',
          bgmKey: 'wild_battle',
        },
        turn: 1,
        phase: 'command',
        player: {
          activeIndices: [0],
          party: [battleLead, battleBench],
          statStages: [emptyStages()],
          volatiles: [{}],
          reflectTurns: 0,
          lightScreenTurns: 0,
          safeguardTurns: 0,
          mistTurns: 0,
          spikesLayers: 0,
        },
        enemy: {
          activeIndices: [0],
          party: [foe],
          statStages: [emptyStages()],
          volatiles: [{}],
          reflectTurns: 0,
          lightScreenTurns: 0,
          safeguardTurns: 0,
          mistTurns: 0,
          spikesLayers: 0,
        },
        weather: 'none',
        weatherTurns: 0,
        escapeAttempts: 0,
        outcome: 'ongoing',
        participants: [0],
        log: [],
      },
      runner,
    });

    // Open BAG -> revival_herb -> USE
    stepKey(input, battle, 'right'); // BAG
    stepKey(input, battle, 'a');
    stepKey(input, battle, 'a'); // action menu
    stepKey(input, battle, 'a'); // USE -> party target

    // Trying revival_herb on alive slot 0 must be blocked
    stepKey(input, battle, 'a');
    expect(submitted).toHaveLength(0);
    stepKey(input, battle, 'a'); // dismiss "It won't have any effect."

    // Trying revival_herb on fainted battleBench (slot 1) succeeds even though saveBench.currentHp > 0
    stepKey(input, battle, 'down');
    stepKey(input, battle, 'a');
    expect(submitted).toEqual([
      { type: 'item', itemId: 'revival_herb', targetPartyIndex: 1 },
    ]);

    // Potion on fainted battleBench must be blocked (rootCursor is still on BAG = 1)
    stepKey(input, battle, 'a'); // reopen BAG
    stepKey(input, battle, 'down'); // potion
    stepKey(input, battle, 'a'); // action menu
    stepKey(input, battle, 'a'); // USE
    stepKey(input, battle, 'down'); // fainted battleBench
    stepKey(input, battle, 'a'); // blocked!
    expect(submitted).toHaveLength(1);
    stepKey(input, battle, 'a'); // dismiss "It won't have any effect."
    stepKey(input, battle, 'b'); // close party selector
    stepKey(input, battle, 'b'); // close bag

    // Verify battle_switch also reads live battle party (cannot SHIFT into fainted battleBench)
    stepKey(input, battle, 'left'); // FIGHT (0)
    stepKey(input, battle, 'down'); // POKéMON (2)
    stepKey(input, battle, 'a'); // opens PartyScene (battle_switch)
    expect(battle.getUiMode()).toBe('party');
    stepKey(input, battle, 'down'); // fainted battleBench
    stepKey(input, battle, 'a'); // submenu -> SHIFT
    stepKey(input, battle, 'a'); // blocked!
    expect(submitted).toHaveLength(1);

    // Verify battle_item_target blocks restore_pp (ether) when all moves have full PP, and allows when PP is missing
    const etherOnSelect = vi.fn();
    const partyScene = new PartyScene(context);
    partyScene.enter({
      mode: 'battle_item_target',
      itemId: 'ether',
      party: [battleLead, battleBench],
      onSelect: etherOnSelect,
    });
    stepKey(input, partyScene, 'a'); // battleLead has full PP -> blocked!
    expect(etherOnSelect).not.toHaveBeenCalled();
    stepKey(input, partyScene, 'a'); // dismiss message
    battleLead.moves[0].pp = Math.max(0, battleLead.moves[0].pp - 1);
    stepKey(input, partyScene, 'a'); // now missing PP -> allowed!
    expect(etherOnSelect).toHaveBeenCalledWith(0);
  });

  it('BattleSceneController handles 2v2 Double Battles and HallOfFameScene runs through confetti -> party -> credits', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(33);
    const save = createNewGameState({ rng });
    const p0 = createPokemonInstance({
      species: TEST_SPECIES.treecko,
      level: 40,
      rng,
      moves: ['pound'],
      moveDataById: TEST_MOVES,
    });
    const p1 = createPokemonInstance({
      species: TEST_SPECIES.torchic,
      level: 40,
      rng,
      moves: ['scratch'],
      moveDataById: TEST_MOVES,
    });
    const e0 = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 40, rng, moves: ['tackle'], moveDataById: TEST_MOVES });
    const e1 = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 40, rng, moves: ['scratch'], moveDataById: TEST_MOVES });
    save.party.push(p0, p1);
    save.badges = ['stone', 'knuckle', 'dynamo', 'heat', 'balance', 'feather', 'mind', 'rain'];
    const { context } = createTestContext(save);

    const calls: Array<{ primary: BattleAction; partner?: BattleAction }> = [];
    const runner: BattleRunner = {
      executeTurn(state, action, partnerAction) {
        calls.push({ primary: action, partner: partnerAction });
        return { state, events: [] };
      },
      applyForcedSwitch(state) {
        return { state, events: [] };
      },
    };

    const doubleState: BattleState = {
      config: {
        type: 'double',
        enemyParty: [e0, e1],
        canRun: false,
        canCatch: false,
        bgKey: 'gym',
        bgmKey: 'gym_leader_battle',
      },
      turn: 1,
      phase: 'command',
      player: {
        activeIndices: [0, 1],
        party: [p0, p1],
        statStages: [emptyStages(), emptyStages()],
        volatiles: [{}, {}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      enemy: {
        activeIndices: [0, 1],
        party: [e0, e1],
        statStages: [emptyStages(), emptyStages()],
        volatiles: [{}, {}],
        reflectTurns: 0,
        lightScreenTurns: 0,
        safeguardTurns: 0,
        mistTurns: 0,
        spikesLayers: 0,
      },
      weather: 'none',
      weatherTurns: 0,
      escapeAttempts: 0,
      outcome: 'ongoing',
      participants: [0, 1],
      log: [],
    };

    const battle = new BattleSceneController(context);
    battle.enter({ state: doubleState, runner });
    battle.render(ctx2d);

    // Slot 0: FIGHT -> move 0 -> target enemy slot 1
    stepKey(input, battle, 'a'); // fight
    stepKey(input, battle, 'a'); // move 0 -> target mode
    expect(battle.getUiMode()).toBe('target');
    battle.render(ctx2d);
    stepKey(input, battle, 'right'); // target slot 1
    stepKey(input, battle, 'a'); // confirm slot 0 -> now command slot 1
    expect(battle.getUiMode()).toBe('command');

    // Slot 1: FIGHT -> move 0 -> target enemy slot 0 -> executes turn!
    stepKey(input, battle, 'a'); // fight
    stepKey(input, battle, 'a'); // move 0 -> target
    stepKey(input, battle, 'a'); // confirm target slot 0
    expect(calls).toHaveLength(1);
    expect(calls[0].primary).toEqual({ type: 'fight', moveIndex: 0, targetIndex: 1, actorIndex: 0 });
    expect(calls[0].partner).toEqual({ type: 'fight', moveIndex: 0, targetIndex: 0, actorIndex: 1 });

    // HallOfFameScene confetti -> party -> credits -> onComplete
    const hof = new HallOfFameScene(context);
    const onHofDone = vi.fn();
    hof.enter({ onComplete: onHofDone });
    expect(hof.getStage()).toBe('confetti');
    hof.render(ctx2d);
    stepKey(input, hof, 'a');
    expect(hof.getStage()).toBe('party');
    hof.render(ctx2d);
    stepKey(input, hof, 'a'); // party[0] -> party[1]
    stepKey(input, hof, 'a'); // party[1] -> credits
    expect(hof.getStage()).toBe('credits');
    hof.render(ctx2d);
    stepKey(input, hof, 'start');
    expect(onHofDone).toHaveBeenCalledTimes(1);
  });

  it('Double battle Bag and Switch preserve slot 0 actions, reserve single-qty items, block trainer Poké Balls cleanly, and reject duplicate bench switch', () => {
    const input = createInputManager();
    const ctx2d = createMockCanvasContext();
    const rng = createSeededRng(41);
    const save = createNewGameState({ rng });
    const p0 = createPokemonInstance({ species: TEST_SPECIES.treecko, level: 40, rng, moves: ['pound'], moveDataById: TEST_MOVES });
    p0.currentHp = Math.max(1, p0.stats.hp - 15);
    const p1 = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 40, rng, moves: ['scratch'], moveDataById: TEST_MOVES });
    const p2Bench = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 30, rng, moves: ['tackle'], moveDataById: TEST_MOVES });
    const e0 = createPokemonInstance({ species: TEST_SPECIES.zigzagoon, level: 40, rng, moves: ['tackle'], moveDataById: TEST_MOVES });
    const e1 = createPokemonInstance({ species: TEST_SPECIES.torchic, level: 40, rng, moves: ['scratch'], moveDataById: TEST_MOVES });
    save.party.push(p0, p1, p2Bench);
    save.bag = { potion: 1, poke_ball: 2 };
    const { context } = createTestContext(save);

    const calls: Array<{ primary: BattleAction; partner?: BattleAction }> = [];
    const runner: BattleRunner = {
      executeTurn(state, action, partnerAction) {
        calls.push({ primary: action, partner: partnerAction });
        return { state, events: [] };
      },
      applyForcedSwitch(state) {
        return { state, events: [] };
      },
    };
    const doubleState: BattleState = {
      config: { type: 'double', enemyParty: [e0, e1], canRun: false, canCatch: false, bgKey: 'gym', bgmKey: 'gym_leader_battle' },
      turn: 1,
      phase: 'command',
      player: { activeIndices: [0, 1], party: [p0, p1, p2Bench], statStages: [emptyStages(), emptyStages()], volatiles: [{}, {}], reflectTurns: 0, lightScreenTurns: 0, safeguardTurns: 0, mistTurns: 0, spikesLayers: 0 },
      enemy: { activeIndices: [0, 1], party: [e0, e1], statStages: [emptyStages(), emptyStages()], volatiles: [{}, {}], reflectTurns: 0, lightScreenTurns: 0, safeguardTurns: 0, mistTurns: 0, spikesLayers: 0 },
      weather: 'none',
      weatherTurns: 0,
      escapeAttempts: 0,
      outcome: 'ongoing',
      participants: [0, 1],
      log: [],
    };

    const battle = new BattleSceneController(context);
    battle.enter({ state: doubleState, runner });
    battle.render(ctx2d);

    // Slot 0 uses the sole Potion on p0 -> advances to slot 1 command bar (does NOT fire turn prematurely!)
    stepKey(input, battle, 'right'); // BAG
    stepKey(input, battle, 'a'); // open Bag
    expect(battle.getUiMode()).toBe('bag');
    stepKey(input, battle, 'a'); // potion -> action menu
    stepKey(input, battle, 'a'); // USE -> party target
    stepKey(input, battle, 'a'); // slot 0 target
    expect(calls).toHaveLength(0);
    expect(battle.getUiMode()).toBe('command');

    // Slot 1 opens Bag: the 1 Potion was reserved by slot 0 so items pocket is empty; try Poké Ball -> blocked inside Bag without losing slot 0!
    stepKey(input, battle, 'right'); // BAG
    stepKey(input, battle, 'a'); // open Bag
    stepKey(input, battle, 'right'); // POKé BALLS pocket
    stepKey(input, battle, 'a'); // poke_ball -> action menu
    stepKey(input, battle, 'a'); // USE -> blocked!
    expect(battle.getUiMode()).toBe('bag');
    stepKey(input, battle, 'a'); // dismiss blocked message inside Bag
    stepKey(input, battle, 'b'); // close Bag back to command for slot 1
    expect(battle.getUiMode()).toBe('command');

    // Slot 1 FIGHT -> executes BOTH slot 0 item AND slot 1 fight!
    stepKey(input, battle, 'left'); // FIGHT
    stepKey(input, battle, 'a'); // fight menu
    stepKey(input, battle, 'a'); // move 0 -> target
    stepKey(input, battle, 'a'); // target 0 -> submit!
    expect(calls).toHaveLength(1);
    expect(calls[0].primary).toEqual({ type: 'item', itemId: 'potion', targetPartyIndex: 0, actorIndex: 0 });
    expect(calls[0].partner).toEqual({ type: 'fight', moveIndex: 0, targetIndex: 0, actorIndex: 1 });

    // Next: Slot 0 queues switch -> p2Bench (index 2); Slot 1 must be blocked from also picking p2Bench!
    battle.enter({ state: doubleState, runner });
    stepKey(input, battle, 'down'); // POKéMON
    stepKey(input, battle, 'a'); // party
    stepKey(input, battle, 'down'); // slot 1
    stepKey(input, battle, 'down'); // slot 2 (p2Bench)
    stepKey(input, battle, 'a'); // submenu -> SHIFT
    stepKey(input, battle, 'a'); // confirm switch for slot 0 -> now slot 1 command
    expect(battle.getUiMode()).toBe('command');

    stepKey(input, battle, 'down'); // POKéMON
    stepKey(input, battle, 'a'); // party
    stepKey(input, battle, 'down'); // slot 1
    stepKey(input, battle, 'down'); // slot 2 (p2Bench)
    stepKey(input, battle, 'a'); // submenu -> SHIFT
    stepKey(input, battle, 'a'); // blocked ("already switching in")!
    expect(calls).toHaveLength(1);
  });
});
