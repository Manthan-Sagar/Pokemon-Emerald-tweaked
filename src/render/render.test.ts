import { describe, expect, it } from 'vitest';
import type { MapData, PokemonType, SpeciesData, SpeciesVisualHint, TileType } from '../types';
import { LATE_HOENN_SPECIES } from '../data/lateHoennSpecies';
import { resolveTrainerBattleBgKey } from './battleRenderer';
import { hasExtractedPokemonEmeraldSprite } from './emeraldAssets';
import { ALL_MAPS } from '../world';
import {
  ALL_TILE_TYPES,
  BattleSceneRenderer,
  drawExpBar,
  drawGbaWindow,
  drawHpBar,
  drawOverworldTile,
  drawPixelText,
  measurePixelText,
  OverworldRenderer,
  PixelCanvasRenderer,
  PokemonSpriteRenderer,
  resolveAttackEffectKind,
  resolveBattleBackgroundKind,
  TILE_SIZE,
  type BattleBackgroundKind,
} from './index';

interface FillRectOp {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alpha: number;
}

function createMockCanvas2DContext(): {
  ctx: CanvasRenderingContext2D;
  ops: FillRectOp[];
  reset: () => void;
} {
  const ops: FillRectOp[] = [];
  let fillStyle = '#000000';
  let globalAlpha = 1;
  let imageSmoothingEnabled = true;

  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(val: string | CanvasGradient | CanvasPattern) {
      fillStyle = typeof val === 'string' ? val : '#000000';
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(val: number) {
      globalAlpha = val;
    },
    get imageSmoothingEnabled() {
      return imageSmoothingEnabled;
    },
    set imageSmoothingEnabled(val: boolean) {
      imageSmoothingEnabled = val;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      ops.push({ x, y, w, h, color: fillStyle, alpha: globalAlpha });
    },
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    ops,
    reset: () => {
      ops.length = 0;
    },
  };
}

function createSampleMap(overrides: Partial<MapData> = {}): MapData {
  const width = 16;
  const height = 12;
  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      if (y === 0 || x === 0 || y === height - 1 || x === width - 1) return 'tree';
      if (y === 5 && x >= 3 && x <= 10) return 'path';
      if (y >= 2 && y <= 3 && x >= 4 && x <= 7) return 'tall_grass';
      if (y >= 7 && y <= 8 && x >= 9 && x <= 12) return 'water';
      return 'ground';
    }),
  );

  return {
    id: 'littleroot_town',
    name: 'LITTLEROOT TOWN',
    width,
    height,
    bgmKey: 'littleroot',
    battleBgKey: 'grass',
    mapType: 'town',
    tiles,
    warps: [],
    npcs: [
      {
        id: 'birch',
        name: 'PROF. BIRCH',
        x: 6,
        y: 5,
        facing: 'down',
        spriteKey: 'birch',
        dialogue: ['Welcome to Hoenn!'],
      },
      {
        id: 'rival',
        name: 'MAY',
        x: 8,
        y: 5,
        facing: 'left',
        spriteKey: 'rival',
        dialogue: ['Let us battle!'],
      },
      {
        id: 'aqua',
        name: 'GRUNT',
        x: 10,
        y: 5,
        facing: 'down',
        spriteKey: 'aqua_grunt',
        visibleFlag: 'aqua_visible',
        dialogue: ['Team Aqua rules!'],
      },
    ],
    itemBalls: [
      {
        id: 'potion_1',
        x: 4,
        y: 6,
        itemId: 'potion',
        quantity: 1,
        flag: 'got_potion_1',
      },
      {
        id: 'hidden_1',
        x: 5,
        y: 6,
        itemId: 'antidote',
        quantity: 1,
        flag: 'got_hidden_1',
        hidden: true,
      },
    ],
    ...overrides,
  };
}

describe('PixelCanvasRenderer & GBA UI primitives', () => {
  it('initializes at 240x160 with imageSmoothingEnabled forced off', () => {
    const { ctx, ops } = createMockCanvas2DContext();
    expect(ctx.imageSmoothingEnabled).toBe(true);

    const renderer = new PixelCanvasRenderer(ctx);
    expect(renderer.width).toBe(240);
    expect(renderer.height).toBe(160);
    expect(ctx.imageSmoothingEnabled).toBe(false);

    renderer.clear('#103020');
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ x: 0, y: 0, w: 240, h: 160, color: '#103020' });
    expect(renderer.getContext()).toBe(ctx);
  });

  it('measures and draws crisp pixel text with wrapping and alignment', () => {
    const { ctx, ops } = createMockCanvas2DContext();
    const mShort = measurePixelText('TREECKO');
    const mLong = measurePixelText('POKéMON EMERALD VERSION');
    expect(mShort.width).toBeGreaterThan(20);
    expect(mLong.width).toBeGreaterThan(mShort.width);
    expect(mShort.height).toBe(7);

    const wrapped = measurePixelText('What will TREECKO do next?', {
      maxWidth: 70,
      wrap: true,
    });
    expect(wrapped.lines.length).toBeGreaterThan(1);
    expect(wrapped.height).toBeGreaterThan(7);

    drawPixelText(ctx, 'HP 20/20', 120, 12, {
      align: 'center',
      color: '#203038',
      shadowColor: '#d0dcd8',
    });
    expect(ops.length).toBeGreaterThan(30);
    expect(ops.some((op) => op.color === '#203038')).toBe(true);
    expect(ops.some((op) => op.color === '#d0dcd8')).toBe(true);
  });

  it('renders authentic Emerald double-border windows, HP bars, and EXP bars', () => {
    const { ctx, ops, reset } = createMockCanvas2DContext();

    for (const variant of ['emerald', 'dialogue', 'gold', 'dark', 'sign', 'hud'] as const) {
      reset();
      drawGbaWindow(ctx, 8, 112, 224, 44, { variant });
      expect(ops.length).toBeGreaterThanOrEqual(8);
    }

    // Green (>50%), Yellow (20..50%), Red (<=20%) HP thresholds
    reset();
    drawHpBar(ctx, 10, 10, 60, 45, 50, { showLabel: true });
    expect(ops.some((o) => o.color === '#60e870')).toBe(true);

    reset();
    drawHpBar(ctx, 10, 10, 60, 20, 50);
    expect(ops.some((o) => o.color === '#f8d848')).toBe(true);

    reset();
    drawHpBar(ctx, 10, 10, 60, 1, 50);
    expect(ops.some((o) => o.color === '#f86050')).toBe(true);

    reset();
    drawExpBar(ctx, 10, 20, 64, 0.75, { showLabel: true });
    expect(ops.some((o) => o.color === '#68d0f8')).toBe(true);
    expect(ops.some((o) => o.color === '#3088e8')).toBe(true);
  });
});

describe('OverworldRenderer & 16x16 Hoenn Tiles', () => {
  it('draws every TileType in src/types/world.ts within 16x16 bounds', () => {
    expect(ALL_TILE_TYPES).toHaveLength(47);
    const { ctx, ops, reset } = createMockCanvas2DContext();

    for (const tileType of ALL_TILE_TYPES) {
      reset();
      drawOverworldTile(ctx, tileType, 16, 32, {
        timeMs: 0,
        tileX: 1,
        tileY: 2,
        mapType: tileType === 'cave_floor' || tileType === 'cave_wall' ? 'cave' : 'route',
        mapId: 'test_map',
      });
      expect(ops.length, `Expected fillRect ops for tile '${tileType}'`).toBeGreaterThan(0);
      for (const op of ops) {
        expect(op.x).toBeGreaterThanOrEqual(16);
        expect(op.y).toBeGreaterThanOrEqual(32);
        expect(op.x + op.w).toBeLessThanOrEqual(16 + TILE_SIZE);
        expect(op.y + op.h).toBeLessThanOrEqual(32 + TILE_SIZE);
      }
    }

    // Animated water & tall grass change across timeMs
    reset();
    drawOverworldTile(ctx, 'water', 0, 0, { timeMs: 0 });
    const waterFrame0 = JSON.stringify(ops);
    reset();
    drawOverworldTile(ctx, 'water', 0, 0, { timeMs: 500 });
    const waterFrame1 = JSON.stringify(ops);
    expect(waterFrame1).not.toBe(waterFrame0);
  });

  it('renders camera-centered overworld, player genders/directions, NPCs, emotes, weather, and transitions', () => {
    const renderer = new OverworldRenderer();
    const map = createSampleMap();
    const { ctx, ops, reset } = createMockCanvas2DContext();

    renderer.render(ctx, {
      map,
      player: {
        x: 6,
        y: 6,
        visualX: 6.25,
        visualY: 6.0,
        facing: 'down',
        gender: 'boy',
        moving: true,
        running: true,
        stepFrame: 1,
      },
      flags: { got_potion_1: false, aqua_visible: true },
      emotes: [
        { target: 'player', emote: 'exclamation', progress: 0.2 },
        { target: 'rival', emote: 'heart', progress: 0.5 },
      ],
      weather: 'rain',
      timeMs: 250,
      transition: { kind: 'encounter_flash', progress: 0.65 },
    });

    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ops.length).toBeGreaterThan(300);

    // Distinct sprites for player boy vs girl and key NPCs
    const boyDown = renderer.getCharacterSprite('boy', 'down', 0);
    const girlDown = renderer.getCharacterSprite('girl', 'down', 0);
    const roxanne = renderer.getCharacterSprite('roxanne', 'down', 0);
    const flannery = renderer.getCharacterSprite('flannery', 'down', 0);
    const lass = renderer.getCharacterSprite('lass', 'down', 0);
    const magmaGrunt = renderer.getCharacterSprite('magma_grunt', 'down', 0);
    const magmaAdmin = renderer.getCharacterSprite('magma_admin', 'down', 0);
    const wattson = renderer.getCharacterSprite('wattson', 'left', 1);
    const brawly = renderer.getCharacterSprite('brawly', 'right', 3);
    expect(boyDown.spans).not.toEqual(girlDown.spans);
    expect(roxanne.spans).not.toEqual(wattson.spans);
    expect(wattson.spans).not.toEqual(brawly.spans);
    expect(flannery.spans).not.toEqual(lass.spans);
    expect(magmaGrunt.spans).not.toEqual(magmaAdmin.spans);

    // Verify all weather modes and fade transitions execute cleanly
    for (const weather of ['sun', 'sandstorm', 'hail'] as const) {
      reset();
      renderer.render(ctx, {
        map,
        player: { x: 5, y: 5, facing: 'up', gender: 'girl' },
        weather,
        timeMs: 600,
        transition: { kind: 'fade_black', progress: 0.5 },
      });
      expect(ops.length).toBeGreaterThan(200);
    }
  });
});

describe('PokemonSpriteRenderer & Trainers / Poké Balls', () => {
  it('renders distinct front, back, and shiny sprites for starters and Rayquaza', () => {
    const sprites = new PokemonSpriteRenderer();
    const { ctx, ops, reset } = createMockCanvas2DContext();

    const featured = [
      'treecko',
      'grovyle',
      'sceptile',
      'torchic',
      'combusken',
      'blaziken',
      'mudkip',
      'marshtomp',
      'swampert',
      'poochyena',
      'mightyena',
      'zigzagoon',
      'linoone',
      'wurmple',
      'silcoon',
      'beautifly',
      'cascoon',
      'dustox',
      'lotad',
      'lombre',
      'seedot',
      'nuzleaf',
      'taillow',
      'swellow',
      'wingull',
      'pelipper',
      'ralts',
      'kirlia',
      'gardevoir',
      'surskit',
      'shroomish',
      'breloom',
      'slakoth',
      'vigoroth',
      'nincada',
      'whismur',
      'makuhita',
      'hariyama',
      'machop',
      'meditite',
      'abra',
      'kadabra',
      'geodude',
      'graveler',
      'nosepass',
      'skitty',
      'zubat',
      'golbat',
      'aron',
      'sableye',
      'mawile',
      'electrike',
      'manectric',
      'plusle',
      'minun',
      'voltorb',
      'magnemite',
      'magneton',
      'gulpin',
      'carvanha',
      'numel',
      'magikarp',
      'gyarados',
      'tentacool',
      'marill',
      'slugma',
      'oddish',
      'spinda',
      'rayquaza',
    ];

    for (const id of featured) {
      const front = sprites.getPokemonSprite(id, { view: 'front', shiny: false });
      const back = sprites.getPokemonSprite(id, { view: 'back', shiny: false });
      const shiny = sprites.getPokemonSprite(id, { view: 'front', shiny: true });

      expect(front.width).toBe(32);
      expect(front.height).toBe(32);
      expect(front.spans.length, `Front spans for ${id}`).toBeGreaterThan(15);
      expect(back.spans.length, `Back spans for ${id}`).toBeGreaterThan(15);

      // Shiny palette must differ from normal palette
      const normColors = new Set(front.spans.map((s) => s.color));
      const shinyColors = new Set(shiny.spans.map((s) => s.color));
      expect([...shinyColors].some((c) => !normColors.has(c))).toBe(true);
    }

    // Rayquaza normal is emerald green; shiny is dark charcoal/black
    const rayNormal = sprites.getPokemonSprite('rayquaza', { shiny: false });
    const rayShiny = sprites.getPokemonSprite('rayquaza', { shiny: true });
    expect(rayNormal.spans.some((s) => s.color === '#289858')).toBe(true);
    expect(rayShiny.spans.some((s) => s.color === '#2c3038')).toBe(true);

    // Drawing sprite onto mock context scales cleanly
    reset();
    sprites.drawPokemon(ctx, 'mudkip', 20, 30, { scale: 2, view: 'front' });
    expect(ops.length).toBeGreaterThan(20);
    expect(ops.every((o) => o.h === 2 && o.w >= 2)).toBe(true);
  });

  it('synthesizes distinct procedural sprites from SpeciesVisualHint across bodyShapes', () => {
    const sprites = new PokemonSpriteRenderer();
    const shapes: NonNullable<SpeciesVisualHint['bodyShape']>[] = [
      'biped',
      'quadruped',
      'bird',
      'serpent',
      'fish',
      'bug',
      'blob',
      'winged',
      'humanoid',
    ];

    const compiledSignatures = new Set<string>();
    for (const shape of shapes) {
      const customSpecies: SpeciesData = {
        id: `custom_${shape}`,
        dexNumber: 900,
        name: `CUSTOM_${shape.toUpperCase()}`,
        types: ['dragon'],
        baseStats: { hp: 60, atk: 60, def: 60, spa: 60, spd: 60, spe: 60 },
        catchRate: 45,
        baseExp: 100,
        evYield: {},
        abilities: ['intimidate'],
        growthRate: 'medium_fast',
        genderRatio: 50,
        learnset: [],
        tmCompatibility: [],
        evolutions: [],
        pokedexEntry: 'Synthetic test species.',
        palette: {
          primary: '#48a890',
          secondary: '#f0d058',
          accent: '#e04858',
          bodyShape: shape,
        },
      };
      const norm = sprites.getPokemonSprite(customSpecies, { view: 'front', shiny: false });
      const shiny = sprites.getPokemonSprite(customSpecies, { view: 'front', shiny: true });
      expect(norm.spans.length).toBeGreaterThan(15);
      expect(shiny.spans).not.toEqual(norm.spans);
      compiledSignatures.add(JSON.stringify(norm.spans));
    }
    expect(compiledSignatures.size).toBe(9);
  });

  it('exports trainer battle sprites and Poké Ball sprite frames', () => {
    const sprites = new PokemonSpriteRenderer();
    for (const trainer of [
      'brendan',
      'may',
      'roxanne',
      'brawly',
      'wattson',
      'flannery',
      'norman',
      'aqua_grunt',
      'rival',
      'youngster',
      'bug_catcher',
      'lass',
      'hiker',
      'swimmer',
      'tuber',
      'winona',
      'tate_liza',
      'juan',
      'sidney',
      'phoebe',
      'glacia',
      'drake',
      'wallace',
      'bird_keeper',
      'hex_maniac',
      'cooltrainer',
      'aroma_lady',
      'beauty',
    ]) {
      const tFront = sprites.getTrainerSprite(trainer, { back: false });
      const tBack = sprites.getTrainerSprite(trainer, { back: true });
      expect(tFront.spans.length).toBeGreaterThan(20);
      expect(tBack.spans.length).toBeGreaterThan(15);
    }
    for (const boss of ['winona', 'tate_liza', 'juan', 'sidney', 'phoebe', 'glacia', 'drake', 'wallace']) {
      expect(sprites.getTrainerSprite(boss, { back: false }).spans).not.toEqual(
        sprites.getTrainerSprite('youngster', { back: false }).spans,
      );
    }
    for (const sp of LATE_HOENN_SPECIES) {
      const front = sprites.getPokemonSprite(sp, { view: 'front', shiny: false });
      const back = sprites.getPokemonSprite(sp, { view: 'back', shiny: false });
      const shiny = sprites.getPokemonSprite(sp, { view: 'front', shiny: true });
      expect(front.spans.length, `front spans for ${sp.id}`).toBeGreaterThan(10);
      expect(back.spans.length, `back spans for ${sp.id}`).toBeGreaterThan(10);
      expect(shiny.spans, `shiny distinct for ${sp.id}`).not.toEqual(front.spans);
    }
    expect(sprites.getTrainerSprite('flannery', { back: false }).spans).not.toEqual(
      sprites.getTrainerSprite('lass', { back: false }).spans,
    );
    expect(sprites.getTrainerSprite('norman', { back: false }).spans).not.toEqual(
      sprites.getTrainerSprite('youngster', { back: false }).spans,
    );
    expect(sprites.getTrainerSprite('swimmer', { back: false }).spans).not.toEqual(
      sprites.getTrainerSprite('youngster', { back: false }).spans,
    );
    expect(sprites.getTrainerSprite('tuber', { back: false }).spans).not.toEqual(
      sprites.getTrainerSprite('youngster', { back: false }).spans,
    );

    const ballClosed = sprites.getPokeballSprite('ultra_ball', 'closed');
    const ballOpen = sprites.getPokeballSprite('ultra_ball', 'open');
    const ballSparkle = sprites.getPokeballSprite('master_ball', 'sparkle');
    expect(ballClosed.spans).not.toEqual(ballOpen.spans);
    expect(ballSparkle.spans.some((s) => s.color === '#f8e048')).toBe(true);
  });
});

describe('BattleSceneRenderer', () => {
  it('renders all Emerald battle backgrounds, pedestals, flash/shake, particles, and ball throws', () => {
    const battle = new BattleSceneRenderer();
    const { ctx, ops, reset } = createMockCanvas2DContext();

    const bgKinds: BattleBackgroundKind[] = [
      'grass',
      'tall_grass',
      'sand',
      'water',
      'cave',
      'gym',
      'indoor',
      'sky_pillar',
    ];

    const signatures = new Set<string>();
    for (const bg of bgKinds) {
      expect(resolveBattleBackgroundKind(bg)).toBe(bg);
      reset();
      battle.renderBackground(ctx, bg, 120);
      expect(ops.length).toBeGreaterThan(20);
      signatures.add(ops.slice(0, 10).map((o) => o.color).join(','));
    }
    expect(signatures.size).toBe(bgKinds.length);

    // Full battle render with hit flash + attack particles + weather
    const moveTypes: PokemonType[] = [
      'normal',
      'fire',
      'water',
      'grass',
      'electric',
      'rock',
      'fighting',
      'dark',
      'psychic',
    ];
    for (const mType of moveTypes) {
      reset();
      battle.render(ctx, {
        bgKey: 'gym',
        player: {
          speciesId: 'torchic',
          offsetX: -2,
          offsetY: 1,
        },
        enemy: {
          speciesId: 'nosepass',
          flash: true,
          shiny: true,
          shinySparkleProgress: 0.4,
        },
        weather: 'sandstorm',
        timeMs: 320,
        attackEffect: {
          kind: resolveAttackEffectKind(mType),
          moveType: mType,
          targetSide: 'enemy',
          progress: 0.5,
        },
      });
      expect(ops.some((o) => o.color === '#ffffff')).toBe(true);
      expect(ops.length).toBeGreaterThan(100);
    }

    // Poké Ball catch animation phases
    for (const phase of ['throw', 'open', 'drop', 'shake', 'caught', 'broke'] as const) {
      reset();
      battle.render(ctx, {
        bgKey: 'tall_grass',
        player: { speciesId: 'mudkip' },
        enemy: { speciesId: 'ralts', visible: phase === 'throw' },
        pokeball: { ballId: 'great_ball', phase, progress: 0.5 },
      });
      expect(ops.length).toBeGreaterThan(60);
    }
  });

  it('uses warm Hoenn sandy-tan path tones and renders all 10 key Hoenn maps cleanly', () => {
    const { ctx, ops, reset } = createMockCanvas2DContext();
    drawOverworldTile(ctx, 'path', 0, 0, { mapType: 'route', mapId: 'route_101' });
    expect(ops.some((o) => o.color === '#e0c898')).toBe(true);
    expect(ops.some((o) => o.color === '#d0b480')).toBe(true);

    const targetIds = [
      'littleroot_town',
      'oldale_town',
      'petalburg_city',
      'rustboro_city',
      'dewford_town',
      'slateport_city',
      'mauville_city',
      'oldale_pokecenter',
      'oldale_mart',
      'rustboro_gym',
    ];
    const renderer = new OverworldRenderer();
    for (const id of targetIds) {
      const map = ALL_MAPS.find((m) => m.id === id);
      expect(map, `Map ${id} must exist`).toBeDefined();
      reset();
      renderer.render(ctx, {
        map: map!,
        player: { x: Math.floor(map!.width / 2), y: Math.floor(map!.height / 2), facing: 'down', gender: 'boy' },
        timeMs: 300,
      });
      expect(ops.length, `Render ops for ${id}`).toBeGreaterThan(100);
    }

    // Verify enemy & player shadows track offsetX and hide cleanly when fainted
    const battle = new BattleSceneRenderer();
    reset();
    battle.render(ctx, {
      bgKey: 'grass',
      player: { speciesId: 'treecko', offsetX: 4 },
      enemy: { speciesId: 'zigzagoon', offsetX: -6 },
      timeMs: 0,
    });
    expect(ops.some((o) => o.x === 156 && o.y === 63 && o.w === 28)).toBe(true);
    expect(ops.some((o) => o.x === 48 && o.y === 107 && o.w === 40)).toBe(true);
  });

  it('registers extracted Emerald sprites for all late-Hoenn species and maps League/leader stadium arenas', () => {
    for (const sid of ['spinda', 'numel', 'camerupt', 'torkoal', 'wynaut', 'castform', 'claydol', 'xatu', 'luvdisc', 'wailord', 'milotic', 'salamence']) {
      expect(hasExtractedPokemonEmeraldSprite(sid), `missing extracted PNG registration for ${sid}`).toBe(true);
    }
    expect(resolveTrainerBattleBgKey('champion_wallace', true, 'indoor')).toBe('stadium_wallace');
    expect(resolveTrainerBattleBgKey('elite_four_sidney', true, 'indoor')).toBe('stadium_sidney');
    expect(resolveTrainerBattleBgKey('magma_admin_tabitha', false, 'cave')).toBe('stadium_magma');
    expect(resolveTrainerBattleBgKey('leader_winona', true, 'gym')).toBe('gym_leader');
    expect(resolveTrainerBattleBgKey('r102_youngster_calvin', false, 'grass')).toBe('grass');
  });
});
