import { describe, expect, it } from 'vitest';
import {
  ALL_TYPES,
  EMERALD_DATA,
  ITEMS_BY_ID,
  ITEMS_LIST,
  MOVES_BY_ID,
  MOVES_LIST,
  PHYSICAL_TYPES,
  SPECIAL_TYPES,
  SPECIES_BY_ID,
  SPECIES_LIST,
  findMove,
  findSpecies,
  getItem,
  getMove,
  getTypeEffectiveness,
  getSpecies,
  isPhysicalType,
} from './index';

const SNAKE_CASE_RE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

describe('src/data referential integrity and Gen 3 mechanics', () => {
  it('covers all 17 Gen 3 types with authentic type-based physical/special split', () => {
    expect(ALL_TYPES).toHaveLength(17);
    expect(PHYSICAL_TYPES.size + SPECIAL_TYPES.size).toBe(17);

    const expectedPhysical = [
      'normal',
      'fighting',
      'flying',
      'poison',
      'ground',
      'rock',
      'bug',
      'ghost',
      'steel',
    ] as const;
    const expectedSpecial = [
      'fire',
      'water',
      'grass',
      'electric',
      'psychic',
      'ice',
      'dragon',
      'dark',
    ] as const;

    for (const type of expectedPhysical) {
      expect(isPhysicalType(type)).toBe(true);
    }
    for (const type of expectedSpecial) {
      expect(isPhysicalType(type)).toBe(false);
    }
  });

  it('enforces Gen 3 type chart rules including Steel resisting Ghost and Dark', () => {
    expect(getTypeEffectiveness('ghost', ['steel'])).toBe(0.5);
    expect(getTypeEffectiveness('dark', ['steel'])).toBe(0.5);
    expect(getTypeEffectiveness('ghost', ['steel', 'psychic'])).toBe(1);
    expect(getTypeEffectiveness('electric', ['water', 'flying'])).toBe(4);
    expect(getTypeEffectiveness('ground', ['water', 'flying'])).toBe(0);
    expect(getTypeEffectiveness('fighting', ['dark', 'ghost'])).toBe(0);
    expect(getTypeEffectiveness('grass', ['water', 'ground'])).toBe(4);
    expect(getTypeEffectiveness('fighting', ['rock', 'steel'])).toBe(4);
    expect(getTypeEffectiveness('psychic', ['dark'])).toBe(0);
    expect(getTypeEffectiveness('ghost', ['normal'])).toBe(0);

    // Gen 3 Sableye (Dark/Ghost) has zero weaknesses across all 17 types
    for (const atkType of ALL_TYPES) {
      expect(getTypeEffectiveness(atkType, ['dark', 'ghost'])).toBeLessThanOrEqual(1);
    }
  });

  it('maintains complete referential integrity across species, moves, evolutions, and TMs', () => {
    expect(SPECIES_LIST.length).toBeGreaterThanOrEqual(58);
    expect(Object.keys(SPECIES_BY_ID)).toHaveLength(SPECIES_LIST.length);
    expect(Object.keys(MOVES_BY_ID)).toHaveLength(MOVES_LIST.length);
    expect(Object.keys(ITEMS_BY_ID)).toHaveLength(ITEMS_LIST.length);

    const tmItemIds = new Set<string>();
    for (const item of ITEMS_LIST) {
      expect(item.id).toMatch(SNAKE_CASE_RE);
      expect(ITEMS_BY_ID[item.id]).toBe(item);
      expect(item.sellPrice).toBeLessThanOrEqual(item.price === 0 ? 0 : item.price);
      if (item.effect.kind === 'tm_hm') {
        expect(MOVES_BY_ID[item.effect.moveId]).toBeDefined();
        tmItemIds.add(item.effect.tmId);
      }
    }

    for (const move of MOVES_LIST) {
      expect(move.id).toMatch(SNAKE_CASE_RE);
      expect(MOVES_BY_ID[move.id]).toBe(move);
      if (move.category !== 'status') {
        expect(move.category).toBe(isPhysicalType(move.type) ? 'physical' : 'special');
      }
    }

    for (const species of SPECIES_LIST) {
      expect(species.id).toMatch(SNAKE_CASE_RE);
      expect(SPECIES_BY_ID[species.id]).toBe(species);
      expect(species.catchRate).toBeGreaterThanOrEqual(1);
      expect(species.catchRate).toBeLessThanOrEqual(255);
      expect(species.baseExp).toBeGreaterThan(0);
      expect(species.learnset.length).toBeGreaterThan(0);

      for (const entry of species.learnset) {
        expect(entry.level).toBeGreaterThanOrEqual(1);
        expect(MOVES_BY_ID[entry.moveId]).toBeDefined();
      }

      for (const evo of species.evolutions) {
        expect(SPECIES_BY_ID[evo.targetSpeciesId]).toBeDefined();
        if (evo.itemId) {
          expect(ITEMS_BY_ID[evo.itemId]).toBeDefined();
        }
      }

      for (const tmId of species.tmCompatibility) {
        expect(tmItemIds.has(tmId)).toBe(true);
      }
    }
  });

  it('matches exact Gen 3 move specs for key early/mid Hoenn and boss moves', () => {
    expect(getMove('tackle')).toMatchObject({ type: 'normal', category: 'physical', power: 35, accuracy: 95, pp: 35 });
    expect(getMove('rock_tomb')).toMatchObject({ type: 'rock', category: 'physical', power: 50, accuracy: 80, pp: 10 });
    expect(getMove('rock_smash')).toMatchObject({ type: 'fighting', category: 'physical', power: 20, accuracy: 100, pp: 15 });
    expect(getMove('flash')).toMatchObject({ type: 'normal', category: 'status', accuracy: 70, pp: 20 });
    expect(getMove('bullet_seed')).toMatchObject({ type: 'grass', category: 'special', power: 10, accuracy: 100, pp: 30 });
    expect(getMove('leaf_blade')).toMatchObject({ type: 'grass', category: 'special', power: 70, critStage: 1 });
    expect(getMove('blaze_kick')).toMatchObject({ type: 'fire', category: 'special', power: 85, accuracy: 90, critStage: 1 });
    expect(getMove('crunch')).toMatchObject({
      type: 'dark',
      category: 'special',
      power: 80,
      effect: { kind: 'stat_change', target: 'enemy', changes: { spd: -1 } },
      secondaryChance: 20,
    });
    expect(getMove('outrage')).toMatchObject({ type: 'dragon', category: 'special', power: 90, pp: 15 });
    expect(getMove('shock_wave')).toMatchObject({ type: 'electric', category: 'special', power: 60, accuracy: null });
    expect(getMove('extreme_speed')).toMatchObject({ type: 'normal', category: 'physical', power: 80, priority: 1 });
    expect(getMove('vital_throw')).toMatchObject({ type: 'fighting', category: 'physical', power: 70, priority: -1, accuracy: null });
    expect(getMove('focus_punch')).toMatchObject({ type: 'fighting', category: 'physical', power: 150, priority: -3 });
    expect(getMove('giga_drain')).toMatchObject({ type: 'grass', category: 'special', power: 60, pp: 5 });
    expect(getMove('fly')).toMatchObject({ type: 'flying', category: 'physical', power: 70, accuracy: 95 });
    expect(getMove('surf')).toMatchObject({ type: 'water', category: 'special', power: 95, pp: 15 });
    expect(getMove('overheat')).toMatchObject({
      type: 'fire',
      category: 'special',
      power: 140,
      accuracy: 90,
      pp: 5,
      effect: { kind: 'stat_change', target: 'self', changes: { spa: -2 } },
      secondaryChance: 100,
    });
    expect(getMove('selfdestruct')).toMatchObject({
      type: 'normal',
      category: 'physical',
      power: 200,
      effect: { kind: 'custom', id: 'selfdestruct' },
    });
    expect(getMove('explosion')).toMatchObject({
      type: 'normal',
      category: 'physical',
      power: 250,
      effect: { kind: 'custom', id: 'explosion' },
    });
    expect(getMove('fury_cutter')).toMatchObject({
      type: 'bug',
      category: 'physical',
      power: 10,
      effect: { kind: 'custom', id: 'fury_cutter' },
    });
    expect(getMove('splash')).toMatchObject({
      type: 'normal',
      category: 'status',
      power: 0,
      effect: { kind: 'custom', id: 'splash' },
    });
  });

  it('defines TM50 Overheat as a teachable Fire TM for Fire-type species', () => {
    expect(ITEMS_BY_ID.tm50_overheat).toMatchObject({
      name: 'TM50 Overheat',
      pocket: 'tms_hms',
      effect: { kind: 'tm_hm', tmId: 'tm50', moveId: 'overheat', isHm: false },
    });
    const fireSpecies = [
      'torchic',
      'combusken',
      'blaziken',
      'slugma',
      'magcargo',
      'numel',
      'camerupt',
      'torkoal',
    ];
    for (const speciesId of fireSpecies) {
      expect(SPECIES_BY_ID[speciesId].tmCompatibility).toContain('tm50');
    }
  });

  it('matches exact Gen 3 starter, gym boss, and Rayquaza specs from #12', () => {
    const treecko = getSpecies('treecko');
    expect(treecko).toMatchObject({
      dexNumber: 252,
      types: ['grass'],
      baseStats: { hp: 40, atk: 45, def: 35, spa: 65, spd: 55, spe: 70 },
      catchRate: 45,
      baseExp: 65,
      evYield: { spe: 1 },
      abilities: ['overgrow'],
      growthRate: 'medium_slow',
      genderRatio: 12.5,
    });

    const torchic = getSpecies('torchic');
    expect(torchic).toMatchObject({
      dexNumber: 255,
      types: ['fire'],
      baseStats: { hp: 45, atk: 60, def: 40, spa: 70, spd: 50, spe: 45 },
      catchRate: 45,
      baseExp: 65,
      evYield: { spa: 1 },
      abilities: ['blaze'],
      growthRate: 'medium_slow',
      genderRatio: 12.5,
    });

    const mudkip = getSpecies('mudkip');
    expect(mudkip).toMatchObject({
      dexNumber: 258,
      types: ['water'],
      baseStats: { hp: 50, atk: 70, def: 50, spa: 50, spd: 50, spe: 40 },
      catchRate: 45,
      baseExp: 65,
      evYield: { atk: 1 },
      abilities: ['torrent'],
      growthRate: 'medium_slow',
      genderRatio: 12.5,
    });

    const nosepass = getSpecies('nosepass');
    expect(nosepass).toMatchObject({
      dexNumber: 299,
      types: ['rock'],
      baseStats: { hp: 30, atk: 45, def: 135, spa: 45, spd: 90, spe: 30 },
      baseExp: 108,
      abilities: ['sturdy', 'magnet_pull'],
    });

    const makuhita = getSpecies('makuhita');
    expect(makuhita).toMatchObject({
      dexNumber: 296,
      types: ['fighting'],
      baseStats: { hp: 72, atk: 60, def: 30, spa: 20, spd: 30, spe: 25 },
      baseExp: 87,
      abilities: ['thick_fat', 'guts'],
      growthRate: 'fluctuating',
    });

    const manectric = getSpecies('manectric');
    expect(manectric).toMatchObject({
      dexNumber: 310,
      types: ['electric'],
      baseStats: { hp: 70, atk: 75, def: 60, spa: 105, spd: 60, spe: 105 },
      catchRate: 45,
      baseExp: 168,
      abilities: ['static', 'lightning_rod'],
      growthRate: 'slow',
    });

    const rayquaza = getSpecies('rayquaza');
    expect(rayquaza).toMatchObject({
      dexNumber: 384,
      types: ['dragon', 'flying'],
      baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
      catchRate: 3,
      baseExp: 220,
      evYield: { atk: 2, spa: 1 },
      abilities: ['air_lock'],
      growthRate: 'slow',
      genderRatio: -1,
    });
    const rayquazaMovesUpTo70 = new Set(
      rayquaza.learnset.filter((entry) => entry.level <= 70).map((entry) => entry.moveId),
    );
    expect(rayquazaMovesUpTo70.has('fly')).toBe(true);
    expect(rayquazaMovesUpTo70.has('rest')).toBe(true);
    expect(rayquazaMovesUpTo70.has('extreme_speed')).toBe(true);
    expect(rayquazaMovesUpTo70.has('outrage')).toBe(true);
  });

  it('includes all required items with authentic Gen 3 prices and effects', () => {
    const requiredItemIds = [
      'poke_ball',
      'great_ball',
      'ultra_ball',
      'premier_ball',
      'repeat_ball',
      'net_ball',
      'timer_ball',
      'potion',
      'super_potion',
      'hyper_potion',
      'max_potion',
      'full_restore',
      'antidote',
      'paralyz_heal',
      'awakening',
      'burn_heal',
      'ice_heal',
      'full_heal',
      'revive',
      'energy_powder',
      'energy_root',
      'heal_powder',
      'revival_herb',
      'oran_berry',
      'sitrus_berry',
      'pecha_berry',
      'cheri_berry',
      'chesto_berry',
      'repel',
      'super_repel',
      'escape_rope',
      'miracle_seed',
      'silk_scarf',
      'quick_claw',
      'exp_share',
      'pokedex',
      'running_shoes',
      'letter',
      'devon_goods',
      'pokenav',
      'old_rod',
      'wailmer_pail',
      'mach_bike',
      'itemfinder',
      'hm01_cut',
      'hm05_flash',
      'hm06_rock_smash',
      'tm08_bulk_up',
      'tm09_bullet_seed',
      'tm34_shock_wave',
      'tm39_rock_tomb',
      'tm42_facade',
      'tm46_thief',
      'tm47_steel_wing',
    ];

    for (const id of requiredItemIds) {
      expect(getItem(id)).toBeDefined();
    }

    expect(getItem('sitrus_berry')?.effect).toEqual({ kind: 'heal_hp', amount: 30 });
    expect(getItem('miracle_seed')?.effect).toEqual({
      kind: 'held_boost',
      boostType: 'grass',
      value: 1.1,
    });
    expect(getItem('silk_scarf')?.effect).toEqual({
      kind: 'held_boost',
      boostType: 'normal',
      value: 1.1,
    });
    expect(getItem('net_ball')?.effect).toEqual({
      kind: 'pokeball',
      catchMultiplier: 1,
      ballType: 'net',
    });
    expect(getItem('timer_ball')?.effect).toEqual({
      kind: 'pokeball',
      catchMultiplier: 1,
      ballType: 'timer',
    });
    expect(getItem('master_ball')?.effect).toEqual({
      kind: 'pokeball',
      catchMultiplier: 255,
      ballType: 'master',
    });
    expect(getItem('tm39_rock_tomb')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'tm39',
      moveId: 'rock_tomb',
      isHm: false,
    });
    expect(getItem('energy_root')?.effect).toEqual({ kind: 'heal_hp', amount: 200 });
    expect(getItem('heal_powder')?.effect).toEqual({ kind: 'heal_status', status: 'all' });
    expect(getItem('revival_herb')?.effect).toEqual({ kind: 'revive', hpFraction: 1 });
    expect(getSpecies('wynaut')).toMatchObject({
      dexNumber: 360,
      hoennDexNumber: 160,
      types: ['psychic'],
    });
    expect(getSpecies('spinda')).toMatchObject({
      dexNumber: 327,
      hoennDexNumber: 114,
      types: ['normal'],
    });
    expect(getSpecies('spinda').tmCompatibility).toContain('tm42');
    expect(getMove('facade')).toMatchObject({
      type: 'normal',
      category: 'physical',
      power: 70,
      accuracy: 100,
      pp: 20,
      effect: { kind: 'custom', id: 'facade' },
    });
    expect(getMove('teeter_dance')).toMatchObject({
      type: 'normal',
      category: 'status',
      accuracy: 100,
      pp: 20,
    });
    expect(getItem('tm42_facade')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'tm42',
      moveId: 'facade',
      isHm: false,
    });
    expect(getItem('tm40_aerial_ace')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'tm40',
      moveId: 'aerial_ace',
      isHm: false,
    });
    expect(getItem('tm04_calm_mind')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'tm04',
      moveId: 'calm_mind',
      isHm: false,
    });
    expect(getItem('tm03_water_pulse')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'tm03',
      moveId: 'water_pulse',
      isHm: false,
    });
    expect(getItem('hm07_dive')?.effect).toEqual({
      kind: 'tm_hm',
      tmId: 'hm07',
      moveId: 'dive',
      isHm: true,
    });
    expect(getItem('devon_scope')?.pocket).toBe('key_items');
    expect(getSpecies('altaria').types).toEqual(['dragon', 'flying']);
    expect(getSpecies('claydol').types).toEqual(['ground', 'psychic']);
    expect(getSpecies('milotic').types).toEqual(['water']);
    expect(getSpecies('salamence').types).toEqual(['dragon', 'flying']);
    expect(getSpecies('flygon').types).toEqual(['ground', 'dragon']);
    expect(getMove('aerial_ace')).toMatchObject({ type: 'flying', category: 'physical', power: 60, accuracy: null });
    expect(getMove('water_pulse')).toMatchObject({ type: 'water', category: 'special', power: 60, accuracy: 100 });
  });

  it('exposes EMERALD_DATA lookup helpers cleanly', () => {
    expect(EMERALD_DATA.getSpecies('treecko').name).toBe('Treecko');
    expect(EMERALD_DATA.getMove('shock_wave').name).toBe('Shock Wave');
    expect(EMERALD_DATA.getItem('poke_ball')?.price).toBe(200);
    expect(findSpecies('missingno')).toBeUndefined();
    expect(findMove('splash_missing')).toBeUndefined();
    expect(getItem('missing_item')).toBeUndefined();
    expect(() => getSpecies('missingno')).toThrow();
    expect(() => getMove('splash_missing')).toThrow();
  });

  it('covers complete 202 Hoenn Dex species, 354 Gen 3 moves, and all 50 TMs + 8 HMs', () => {
    expect(SPECIES_LIST.length).toBeGreaterThanOrEqual(202);
    const hoennNums = new Set(SPECIES_LIST.map((s) => s.hoennDexNumber));
    for (let h = 1; h <= 202; h++) {
      expect(hoennNums.has(h), `Missing Hoenn Dex #${h}`).toBe(true);
    }

    expect(MOVES_LIST.length).toBeGreaterThanOrEqual(354);

    const tms = new Set(
      ITEMS_LIST.filter((it) => it.effect.kind === 'tm_hm').map((it) =>
        it.effect.kind === 'tm_hm' ? it.effect.tmId : '',
      ),
    );
    for (let i = 1; i <= 50; i++) {
      const id = `tm${String(i).padStart(2, '0')}`;
      expect(tms.has(id), `Missing ${id}`).toBe(true);
    }
    for (let i = 1; i <= 8; i++) {
      const id = `hm0${i}`;
      expect(tms.has(id), `Missing ${id}`).toBe(true);
    }

    expect(getItem('linking_cord')?.effect).toEqual({
      kind: 'evolution_stone',
      stoneId: 'linking_cord',
    });
    expect(getSpecies('deoxys').hoennDexNumber).toBe(202);
    expect(getSpecies('jirachi').hoennDexNumber).toBe(201);
  });
});
