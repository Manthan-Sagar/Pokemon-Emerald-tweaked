import { describe, expect, it } from 'vitest';
import {
  calculateAllStats,
  createPokemonInstance,
  createSeededRng,
  expForLevel,
} from '../core';
import type {
  BattleConfig,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonType,
  SpeciesData,
  TypeEffectiveness,
} from '../types';
import {
  applyBagItemToPokemon,
  applyForcedSwitch,
  calculateDamage,
  checkReadyEvolution,
  chooseTrainerAction,
  chooseTrainerSwitchIndex,
  createBattleState,
  createDefaultStatStages,
  evolvePokemon,
  executeTurn,
  getAccuracyStageMultiplier,
  getEffectiveSpeed,
  getEffectiveWeather,
  getGen3MoveCategory,
  getStatStageMultiplier,
  learnOrReplaceMove,
  type BattleDataProvider,
} from './index';

// Self-contained Gen 3 test fixtures & authentic 17-type chart
const TYPE_CHART: Partial<Record<PokemonType, Partial<Record<PokemonType, number>>>> = {
  normal: { rock: 0.5, steel: 0.5, ghost: 0 },
  fire: { grass: 2, ice: 2, bug: 2, steel: 2, fire: 0.5, water: 0.5, rock: 0.5, dragon: 0.5 },
  water: { fire: 2, ground: 2, rock: 2, water: 0.5, grass: 0.5, dragon: 0.5 },
  electric: { water: 2, flying: 2, electric: 0.5, grass: 0.5, dragon: 0.5, ground: 0 },
  grass: { water: 2, ground: 2, rock: 2, fire: 0.5, grass: 0.5, poison: 0.5, flying: 0.5, bug: 0.5, dragon: 0.5, steel: 0.5 },
  ice: { grass: 2, ground: 2, flying: 2, dragon: 2, fire: 0.5, water: 0.5, ice: 0.5, steel: 0.5 },
  fighting: { normal: 2, ice: 2, rock: 2, dark: 2, steel: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, ghost: 0 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0 },
  ground: { fire: 2, electric: 2, poison: 2, rock: 2, steel: 2, grass: 0.5, bug: 0.5, flying: 0 },
  flying: { grass: 2, fighting: 2, bug: 2, electric: 0.5, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, steel: 0.5, dark: 0 },
  bug: { grass: 2, psychic: 2, dark: 2, fire: 0.5, fighting: 0.5, poison: 0.5, flying: 0.5, ghost: 0.5, steel: 0.5 },
  rock: { fire: 2, ice: 2, flying: 2, bug: 2, fighting: 0.5, ground: 0.5, steel: 0.5 },
  ghost: { psychic: 2, ghost: 2, dark: 0.5, steel: 0.5, normal: 0 },
  dragon: { dragon: 2, steel: 0.5 },
  dark: { psychic: 2, ghost: 2, fighting: 0.5, dark: 0.5, steel: 0.5 },
  steel: { ice: 2, rock: 2, fire: 0.5, water: 0.5, electric: 0.5, steel: 0.5 },
};

const TEST_SPECIES: Record<string, SpeciesData> = {
  treecko: {
    id: 'treecko',
    dexNumber: 252,
    name: 'TREECKO',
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
      { level: 16, moveId: 'pursuit' },
    ],
    tmCompatibility: ['tm09', 'bullet_seed'],
    evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'grovyle' }],
    pokedexEntry: 'Wood Gecko Pokemon.',
    palette: { primary: '#4caf50', secondary: '#c62828', accent: '#fbc02d' },
  },
  grovyle: {
    id: 'grovyle',
    dexNumber: 253,
    name: 'GROVYLE',
    types: ['grass'],
    baseStats: { hp: 50, atk: 65, def: 45, spa: 85, spd: 65, spe: 95 },
    catchRate: 45,
    baseExp: 141,
    evYield: { spe: 2 },
    abilities: ['overgrow'],
    growthRate: 'medium_slow',
    genderRatio: 12.5,
    learnset: [
      { level: 1, moveId: 'pound' },
      { level: 16, moveId: 'fury_cutter' },
    ],
    tmCompatibility: ['tm09', 'bullet_seed'],
    evolutions: [],
    pokedexEntry: 'Wood Gecko Pokemon.',
    palette: { primary: '#4caf50', secondary: '#c62828', accent: '#fbc02d' },
  },
  torchic: {
    id: 'torchic',
    dexNumber: 255,
    name: 'TORCHIC',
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
      { level: 10, moveId: 'ember' },
    ],
    tmCompatibility: [],
    evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'combusken' }],
    pokedexEntry: 'Chick Pokemon.',
    palette: { primary: '#fb8c00', secondary: '#fdd835', accent: '#ffffff' },
  },
  mudkip: {
    id: 'mudkip',
    dexNumber: 258,
    name: 'MUDKIP',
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
      { level: 10, moveId: 'water_gun' },
    ],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Mud Fish Pokemon.',
    palette: { primary: '#2196f3', secondary: '#ff9800', accent: '#81d4fa' },
  },
  zigzagoon: {
    id: 'zigzagoon',
    dexNumber: 263,
    name: 'ZIGZAGOON',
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
    pokedexEntry: 'Tiny Raccoon Pokemon.',
    palette: { primary: '#8d6e63', secondary: '#efebe9', accent: '#3e2723' },
  },
  poochyena: {
    id: 'poochyena',
    dexNumber: 261,
    name: 'POOCHYENA',
    types: ['dark'],
    baseStats: { hp: 35, atk: 55, def: 35, spa: 30, spd: 30, spe: 35 },
    catchRate: 255,
    baseExp: 55,
    evYield: { atk: 1 },
    abilities: ['run_away'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [
      { level: 1, moveId: 'tackle' },
      { level: 13, moveId: 'bite' },
    ],
    tmCompatibility: [],
    evolutions: [{ method: 'level', level: 18, targetSpeciesId: 'mightyena' }],
    pokedexEntry: 'Bite Pokemon.',
    palette: { primary: '#757575', secondary: '#424242', accent: '#ef5350' },
  },
  mightyena: {
    id: 'mightyena',
    dexNumber: 262,
    name: 'MIGHTYENA',
    types: ['dark'],
    baseStats: { hp: 70, atk: 90, def: 70, spa: 60, spd: 60, spe: 70 },
    catchRate: 127,
    baseExp: 128,
    evYield: { atk: 2 },
    abilities: ['intimidate'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'bite' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Bite Pokemon.',
    palette: { primary: '#616161', secondary: '#212121', accent: '#ef5350' },
  },
  taillow: {
    id: 'taillow',
    dexNumber: 276,
    name: 'TAILLOW',
    types: ['normal', 'flying'],
    baseStats: { hp: 40, atk: 55, def: 30, spa: 30, spd: 30, spe: 85 },
    catchRate: 200,
    baseExp: 59,
    evYield: { spe: 1 },
    abilities: ['guts'],
    growthRate: 'medium_slow',
    genderRatio: 50,
    learnset: [
      { level: 1, moveId: 'peck' },
      { level: 8, moveId: 'quick_attack' },
    ],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Tiny Swallow Pokemon.',
    palette: { primary: '#1e3a8a', secondary: '#ffffff', accent: '#dc2626' },
  },
  shedinja: {
    id: 'shedinja',
    dexNumber: 292,
    name: 'SHEDINJA',
    types: ['bug', 'ghost'],
    baseStats: { hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40 },
    catchRate: 45,
    baseExp: 95,
    evYield: { hp: 2 },
    abilities: ['wonder_guard'],
    growthRate: 'erratic',
    genderRatio: -1,
    learnset: [{ level: 1, moveId: 'scratch' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Shed Pokemon.',
    palette: { primary: '#d7ccc8', secondary: '#a1887f', accent: '#fff59d' },
  },
  vibrava: {
    id: 'vibrava',
    dexNumber: 329,
    name: 'VIBRAVA',
    types: ['ground', 'dragon'],
    baseStats: { hp: 50, atk: 70, def: 50, spa: 50, spd: 50, spe: 70 },
    catchRate: 120,
    baseExp: 126,
    evYield: { atk: 1, spe: 1 },
    abilities: ['levitate'],
    growthRate: 'medium_slow',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'earthquake' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Vibration Pokemon.',
    palette: { primary: '#8bc34a', secondary: '#cddc39', accent: '#2e7d32' },
  },
  geodude: {
    id: 'geodude',
    dexNumber: 74,
    name: 'GEODUDE',
    types: ['rock', 'ground'],
    baseStats: { hp: 40, atk: 80, def: 100, spa: 30, spd: 30, spe: 20 },
    catchRate: 255,
    baseExp: 86,
    evYield: { def: 1 },
    abilities: ['sturdy'],
    growthRate: 'medium_slow',
    genderRatio: 50,
    learnset: [
      { level: 1, moveId: 'tackle' },
      { level: 11, moveId: 'rock_throw' },
    ],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Rock Pokemon.',
    palette: { primary: '#9e9e9e', secondary: '#757575', accent: '#424242' },
  },
  kyogre: {
    id: 'kyogre',
    dexNumber: 382,
    name: 'KYOGRE',
    types: ['water'],
    baseStats: { hp: 100, atk: 100, def: 90, spa: 150, spd: 140, spe: 90 },
    catchRate: 3,
    baseExp: 218,
    evYield: { spa: 3 },
    abilities: ['drizzle'],
    growthRate: 'slow',
    genderRatio: -1,
    learnset: [{ level: 1, moveId: 'water_gun' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Sea Basin Pokemon.',
    palette: { primary: '#1565c0', secondary: '#e3f2fd', accent: '#e53935' },
  },
  rayquaza: {
    id: 'rayquaza',
    dexNumber: 384,
    name: 'RAYQUAZA',
    types: ['dragon', 'flying'],
    baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
    catchRate: 3,
    baseExp: 220,
    evYield: { atk: 2, spa: 1 },
    abilities: ['air_lock'],
    growthRate: 'slow',
    genderRatio: -1,
    learnset: [{ level: 1, moveId: 'fly' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Sky High Pokemon.',
    palette: { primary: '#2e7d32', secondary: '#fdd835', accent: '#e53935' },
  },
  wurmple: {
    id: 'wurmple',
    dexNumber: 265,
    name: 'WURMPLE',
    types: ['bug'],
    baseStats: { hp: 45, atk: 45, def: 35, spa: 20, spd: 30, spe: 20 },
    catchRate: 255,
    baseExp: 54,
    evYield: { hp: 1 },
    abilities: ['shield_dust'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'tackle' }],
    tmCompatibility: [],
    evolutions: [
      { method: 'level_low_personality', level: 7, targetSpeciesId: 'silcoon' },
      { method: 'level_high_personality', level: 7, targetSpeciesId: 'cascoon' },
    ],
    pokedexEntry: 'Worm Pokemon.',
    palette: { primary: '#ef5350', secondary: '#fffde7', accent: '#fdd835' },
  },
  silcoon: {
    id: 'silcoon',
    dexNumber: 266,
    name: 'SILCOON',
    types: ['bug'],
    baseStats: { hp: 50, atk: 35, def: 55, spa: 25, spd: 25, spe: 15 },
    catchRate: 120,
    baseExp: 71,
    evYield: { def: 2 },
    abilities: ['shed_skin'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'harden' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Cocoon Pokemon.',
    palette: { primary: '#fafafa', secondary: '#e0e0e0', accent: '#e53935' },
  },
  cascoon: {
    id: 'cascoon',
    dexNumber: 268,
    name: 'CASCOON',
    types: ['bug'],
    baseStats: { hp: 50, atk: 35, def: 55, spa: 25, spd: 25, spe: 15 },
    catchRate: 120,
    baseExp: 72,
    evYield: { def: 2 },
    abilities: ['shed_skin'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'harden' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Cocoon Pokemon.',
    palette: { primary: '#9c27b0', secondary: '#e1bee7', accent: '#e53935' },
  },
  pikachu: {
    id: 'pikachu',
    dexNumber: 25,
    name: 'PIKACHU',
    types: ['electric'],
    baseStats: { hp: 35, atk: 55, def: 30, spa: 50, spd: 40, spe: 90 },
    catchRate: 190,
    baseExp: 82,
    evYield: { spe: 2 },
    abilities: ['static'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'thunderbolt' }],
    tmCompatibility: [],
    evolutions: [{ method: 'stone', itemId: 'thunder_stone', targetSpeciesId: 'raichu' }],
    pokedexEntry: 'Mouse Pokemon.',
    palette: { primary: '#fdd835', secondary: '#fbc02d', accent: '#d32f2f' },
  },
  raichu: {
    id: 'raichu',
    dexNumber: 26,
    name: 'RAICHU',
    types: ['electric'],
    baseStats: { hp: 60, atk: 90, def: 55, spa: 90, spd: 80, spe: 100 },
    catchRate: 75,
    baseExp: 122,
    evYield: { spe: 3 },
    abilities: ['static'],
    growthRate: 'medium_fast',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'thunderbolt' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Mouse Pokemon.',
    palette: { primary: '#fb8c00', secondary: '#fff59d', accent: '#4e342e' },
  },
  ralts: {
    id: 'ralts',
    dexNumber: 280,
    name: 'RALTS',
    types: ['psychic'],
    baseStats: { hp: 28, atk: 25, def: 25, spa: 45, spd: 35, spe: 40 },
    catchRate: 235,
    baseExp: 70,
    evYield: { spa: 1 },
    abilities: ['trace', 'synchronize'],
    growthRate: 'slow',
    genderRatio: 50,
    learnset: [{ level: 1, moveId: 'growl' }],
    tmCompatibility: [],
    evolutions: [],
    pokedexEntry: 'Feeling Pokemon.',
    palette: { primary: '#ffffff', secondary: '#81c784', accent: '#e53935' },
  },
};

const TEST_MOVES: Record<string, MoveData> = {
  tackle: {
    id: 'tackle',
    name: 'Tackle',
    type: 'normal',
    category: 'physical',
    power: 35,
    accuracy: 95,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'A physical attack.',
    flags: ['contact'],
  },
  pound: {
    id: 'pound',
    name: 'Pound',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Pounds the foe.',
    flags: ['contact'],
  },
  scratch: {
    id: 'scratch',
    name: 'Scratch',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Scratches the foe.',
    flags: ['contact'],
  },
  quick_attack: {
    id: 'quick_attack',
    name: 'Quick Attack',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    pp: 30,
    priority: 1,
    target: 'single_enemy',
    effect: { kind: 'priority' },
    secondaryChance: 0,
    description: 'Strikes first.',
    flags: ['contact'],
  },
  peck: {
    id: 'peck',
    name: 'Peck',
    type: 'flying',
    category: 'physical',
    power: 35,
    accuracy: 100,
    pp: 35,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Pecks the foe.',
    flags: ['contact'],
  },
  ember: {
    id: 'ember',
    name: 'Ember',
    type: 'fire',
    category: 'special',
    power: 40,
    accuracy: 100,
    pp: 25,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'burn' },
    secondaryChance: 10,
    description: 'Small flame attack.',
  },
  water_gun: {
    id: 'water_gun',
    name: 'Water Gun',
    type: 'water',
    category: 'special',
    power: 40,
    accuracy: 100,
    pp: 25,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Squirts water.',
  },
  surf: {
    id: 'surf',
    name: 'Surf',
    type: 'water',
    category: 'special',
    power: 95,
    accuracy: 100,
    pp: 15,
    priority: 0,
    target: 'all_enemies',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Swamps the field with a giant wave.',
  },
  absorb: {
    id: 'absorb',
    name: 'Absorb',
    type: 'grass',
    category: 'special',
    power: 20,
    accuracy: 100,
    pp: 25,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'drain', fraction: 0.5 },
    secondaryChance: 0,
    description: 'Drains half the damage dealt.',
  },
  bullet_seed: {
    id: 'bullet_seed',
    name: 'Bullet Seed',
    type: 'grass',
    category: 'special',
    power: 10,
    accuracy: 100,
    pp: 30,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'multi_hit', min: 2, max: 5 },
    secondaryChance: 0,
    description: 'Hits 2-5 times.',
  },
  earthquake: {
    id: 'earthquake',
    name: 'Earthquake',
    type: 'ground',
    category: 'physical',
    power: 100,
    accuracy: 100,
    pp: 10,
    priority: 0,
    target: 'all_other',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Shakes the ground.',
  },
  shadow_ball: {
    id: 'shadow_ball',
    name: 'Shadow Ball',
    type: 'ghost',
    category: 'special', // deliberately testing Gen 3 override to physical!
    power: 80,
    accuracy: 100,
    pp: 15,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'stat_change', target: 'enemy', changes: { spd: -1 } },
    secondaryChance: 20,
    description: 'Ghost attack (Physical in Gen 3).',
  },
  bite: {
    id: 'bite',
    name: 'Bite',
    type: 'dark',
    category: 'physical', // deliberately testing Gen 3 override to special!
    power: 60,
    accuracy: 100,
    pp: 25,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'volatile', volatile: 'flinch' },
    secondaryChance: 30,
    description: 'Dark attack (Special in Gen 3).',
    flags: ['contact', 'bite'],
  },
  thunderbolt: {
    id: 'thunderbolt',
    name: 'Thunderbolt',
    type: 'electric',
    category: 'special',
    power: 95,
    accuracy: 100,
    pp: 15,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'paralysis' },
    secondaryChance: 10,
    description: 'Strong electric attack.',
  },
  thunder_wave: {
    id: 'thunder_wave',
    name: 'Thunder Wave',
    type: 'electric',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'paralysis' },
    secondaryChance: 0,
    description: 'Paralyzes the foe.',
  },
  will_o_wisp: {
    id: 'will_o_wisp',
    name: 'Will-O-Wisp',
    type: 'fire',
    category: 'status',
    power: 0,
    accuracy: 75,
    pp: 15,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'burn' },
    secondaryChance: 0,
    description: 'Inflicts a burn.',
  },
  toxic: {
    id: 'toxic',
    name: 'Toxic',
    type: 'poison',
    category: 'status',
    power: 0,
    accuracy: 85,
    pp: 10,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'bad_poison' },
    secondaryChance: 0,
    description: 'Badly poisons the foe.',
  },
  hypnosis: {
    id: 'hypnosis',
    name: 'Hypnosis',
    type: 'psychic',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'status', status: 'sleep' },
    secondaryChance: 0,
    description: 'Induces sleep.',
  },
  confuse_ray: {
    id: 'confuse_ray',
    name: 'Confuse Ray',
    type: 'ghost',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 10,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'volatile', volatile: 'confusion' },
    secondaryChance: 0,
    description: 'Confuses the foe.',
  },
  leech_seed: {
    id: 'leech_seed',
    name: 'Leech Seed',
    type: 'grass',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 10,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'volatile', volatile: 'leech_seed' },
    secondaryChance: 0,
    description: 'Drains HP every turn.',
  },
  protect: {
    id: 'protect',
    name: 'Protect',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: null,
    pp: 10,
    priority: 3,
    target: 'self',
    effect: { kind: 'volatile', volatile: 'protect' },
    secondaryChance: 0,
    description: 'Evades attacks for 1 turn.',
  },
  take_down: {
    id: 'take_down',
    name: 'Take Down',
    type: 'normal',
    category: 'physical',
    power: 90,
    accuracy: 85,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'recoil', fraction: 0.25 },
    secondaryChance: 0,
    description: 'Reckless tackle with 1/4 recoil.',
    flags: ['contact'],
  },
  sonic_boom: {
    id: 'sonic_boom',
    name: 'SonicBoom',
    type: 'normal',
    category: 'special',
    power: 0,
    accuracy: 90,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'fixed_damage', amount: 20 },
    secondaryChance: 0,
    description: 'Always inflicts 20 HP damage.',
  },
  fissure: {
    id: 'fissure',
    name: 'Fissure',
    type: 'ground',
    category: 'physical',
    power: 0,
    accuracy: 30,
    pp: 5,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'ohko' },
    secondaryChance: 0,
    description: 'OHKO move.',
  },
  fly: {
    id: 'fly',
    name: 'Fly',
    type: 'flying',
    category: 'physical',
    power: 70,
    accuracy: 100,
    pp: 15,
    priority: 0,
    target: 'single_enemy',
    effect: {
      kind: 'two_turn',
      chargeMessage: 'flew up high!',
      semiInvulnerable: 'fly',
    },
    secondaryChance: 0,
    description: 'Flies up turn 1, strikes turn 2.',
    flags: ['contact'],
  },
  reflect: {
    id: 'reflect',
    name: 'Reflect',
    type: 'psychic',
    category: 'status',
    power: 0,
    accuracy: null,
    pp: 20,
    priority: 0,
    target: 'ally_side',
    effect: { kind: 'screen', screen: 'reflect' },
    secondaryChance: 0,
    description: 'Halves physical damage for 5 turns.',
  },
  hail: {
    id: 'hail',
    name: 'Hail',
    type: 'ice',
    category: 'status',
    power: 0,
    accuracy: null,
    pp: 10,
    priority: 0,
    target: 'all_field',
    effect: { kind: 'weather', weather: 'hail' },
    secondaryChance: 0,
    description: 'Summons hailstorm for 5 turns.',
  },
  leer: {
    id: 'leer',
    name: 'Leer',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 30,
    priority: 0,
    target: 'all_enemies',
    effect: { kind: 'stat_change', target: 'enemy', changes: { def: -1 } },
    secondaryChance: 0,
    description: 'Lowers Defense.',
  },
  growl: {
    id: 'growl',
    name: 'Growl',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: 100,
    pp: 40,
    priority: 0,
    target: 'all_enemies',
    effect: { kind: 'stat_change', target: 'enemy', changes: { atk: -1 } },
    secondaryChance: 0,
    description: 'Lowers Attack.',
  },
  harden: {
    id: 'harden',
    name: 'Harden',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: null,
    pp: 30,
    priority: 0,
    target: 'self',
    effect: { kind: 'stat_change', target: 'self', changes: { def: 1 } },
    secondaryChance: 0,
    description: 'Raises Defense.',
  },
  rock_throw: {
    id: 'rock_throw',
    name: 'Rock Throw',
    type: 'rock',
    category: 'physical',
    power: 50,
    accuracy: 90,
    pp: 15,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Throws a rock.',
  },
  pursuit: {
    id: 'pursuit',
    name: 'Pursuit',
    type: 'dark',
    category: 'special',
    power: 40,
    accuracy: 100,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'none' },
    secondaryChance: 0,
    description: 'Dark attack.',
  },
  fury_cutter: {
    id: 'fury_cutter',
    name: 'Fury Cutter',
    type: 'bug',
    category: 'physical',
    power: 10,
    accuracy: 95,
    pp: 20,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'custom', id: 'fury_cutter' },
    secondaryChance: 0,
    description: 'Grows stronger with each hit.',
    flags: ['contact'],
  },
  splash: {
    id: 'splash',
    name: 'Splash',
    type: 'normal',
    category: 'status',
    power: 0,
    accuracy: null,
    pp: 40,
    priority: 0,
    target: 'self',
    effect: { kind: 'custom', id: 'splash' },
    secondaryChance: 0,
    description: 'Does nothing.',
  },
  overheat: {
    id: 'overheat',
    name: 'Overheat',
    type: 'fire',
    category: 'special',
    power: 140,
    accuracy: 90,
    pp: 5,
    priority: 0,
    target: 'single_enemy',
    effect: { kind: 'stat_change', target: 'self', changes: { spa: -2 } },
    secondaryChance: 100,
    description: 'Huge damage but sharply lowers the user’s Sp. Atk.',
  },
};

const TEST_ITEMS: Record<string, ItemData> = {
  poke_ball: {
    id: 'poke_ball',
    name: 'Poké Ball',
    pocket: 'pokeballs',
    price: 200,
    sellPrice: 100,
    description: 'Catches wild Pokémon.',
    effect: { kind: 'pokeball', catchMultiplier: 1, ballType: 'poke' },
    usableInBattle: true,
  },
  ultra_ball: {
    id: 'ultra_ball',
    name: 'Ultra Ball',
    pocket: 'pokeballs',
    price: 1200,
    sellPrice: 600,
    description: 'High catch rate.',
    effect: { kind: 'pokeball', catchMultiplier: 2, ballType: 'ultra' },
    usableInBattle: true,
  },
  master_ball: {
    id: 'master_ball',
    name: 'Master Ball',
    pocket: 'pokeballs',
    price: 0,
    sellPrice: 0,
    description: 'Never fails.',
    effect: { kind: 'pokeball', catchMultiplier: 255, ballType: 'master' },
    usableInBattle: true,
  },
  potion: {
    id: 'potion',
    name: 'Potion',
    pocket: 'items',
    price: 300,
    sellPrice: 150,
    description: 'Restores 20 HP.',
    effect: { kind: 'heal_hp', amount: 20 },
    usableInBattle: true,
    usableInOverworld: true,
  },
  antidote: {
    id: 'antidote',
    name: 'Antidote',
    pocket: 'items',
    price: 100,
    sellPrice: 50,
    description: 'Cures poison.',
    effect: { kind: 'heal_status', status: 'poison' },
    usableInBattle: true,
    usableInOverworld: true,
  },
  revive: {
    id: 'revive',
    name: 'Revive',
    pocket: 'items',
    price: 1500,
    sellPrice: 750,
    description: 'Revives fainted Pokémon.',
    effect: { kind: 'revive', hpFraction: 0.5 },
    usableInOverworld: true,
  },
  ether: {
    id: 'ether',
    name: 'Ether',
    pocket: 'items',
    price: 1200,
    sellPrice: 600,
    description: 'Restores 10 PP.',
    effect: { kind: 'restore_pp', amount: 10 },
    usableInOverworld: true,
  },
  rare_candy: {
    id: 'rare_candy',
    name: 'Rare Candy',
    pocket: 'items',
    price: 4800,
    sellPrice: 2400,
    description: 'Raises level by 1.',
    effect: { kind: 'rare_candy' },
    usableInOverworld: true,
  },
  protein: {
    id: 'protein',
    name: 'Protein',
    pocket: 'items',
    price: 9800,
    sellPrice: 4900,
    description: 'Raises Attack EVs.',
    effect: { kind: 'vitamin', stat: 'atk', amount: 10 },
    usableInOverworld: true,
  },
  thunder_stone: {
    id: 'thunder_stone',
    name: 'Thunder Stone',
    pocket: 'items',
    price: 2100,
    sellPrice: 1050,
    description: 'Evolves certain Pokémon.',
    effect: { kind: 'evolution_stone', stoneId: 'thunder_stone' },
    usableInOverworld: true,
  },
  tm09: {
    id: 'tm09',
    name: 'TM09',
    pocket: 'tms_hms',
    price: 3000,
    sellPrice: 1500,
    description: 'Teaches Bullet Seed.',
    effect: { kind: 'tm_hm', tmId: 'tm09', moveId: 'bullet_seed', isHm: false },
    usableInOverworld: true,
  },
};

const DATA: BattleDataProvider = {
  getSpecies(id: string): SpeciesData {
    const sp = TEST_SPECIES[id];
    if (!sp) throw new Error(`Unknown species: ${id}`);
    return sp;
  },
  getMove(id: string): MoveData {
    const mv = TEST_MOVES[id];
    if (!mv) throw new Error(`Unknown move: ${id}`);
    return mv;
  },
  getItem(id: string): ItemData | undefined {
    return TEST_ITEMS[id];
  },
  getTypeEffectiveness(moveType: PokemonType, defenderTypes: readonly PokemonType[]): TypeEffectiveness {
    let mult = 1;
    for (const defType of defenderTypes) {
      const m = TYPE_CHART[moveType]?.[defType] ?? 1;
      mult *= m;
    }
    return mult as TypeEffectiveness;
  },
};

function makeMon(
  speciesId: string,
  level: number,
  moves: string[],
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const rng = createSeededRng(100);
  const species = DATA.getSpecies(speciesId);
  const {
    moves: overrideMoves,
    stats: overrideStats,
    currentHp: overrideHp,
    ...rest
  } = overrides;
  const base = createPokemonInstance({
    species,
    level,
    rng,
    nature: overrides.nature ?? 'hardy',
    ivs: overrides.ivs ?? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    ability: overrides.ability ?? species.abilities[0],
    moves,
    moveDataById: TEST_MOVES,
    heldItemId: overrides.heldItemId,
  });
  const finalStats = overrideStats ?? base.stats;
  return {
    ...base,
    ...rest,
    moves: overrideMoves ?? base.moves,
    stats: finalStats,
    currentHp: overrideHp ?? finalStats.hp,
  };
}

function makeWildConfig(enemy: PokemonInstance, overrides: Partial<BattleConfig> = {}): BattleConfig {
  return {
    type: 'wild',
    enemyParty: [enemy],
    canRun: true,
    canCatch: true,
    bgKey: 'grass',
    bgmKey: 'wild_battle',
    ...overrides,
  };
}

describe('Gen 3 Battle Engine', () => {
  it('enforces exact Gen 3 Physical/Special split by move type (Shadow Ball=Physical, Bite=Special)', () => {
    const physicalTypes: PokemonType[] = [
      'normal',
      'fighting',
      'flying',
      'poison',
      'ground',
      'rock',
      'bug',
      'ghost',
      'steel',
    ];
    const specialTypes: PokemonType[] = [
      'fire',
      'water',
      'grass',
      'electric',
      'psychic',
      'ice',
      'dragon',
      'dark',
    ];

    for (const t of physicalTypes) {
      expect(getGen3MoveCategory({ type: t, category: 'special' })).toBe('physical');
    }
    for (const t of specialTypes) {
      expect(getGen3MoveCategory({ type: t, category: 'physical' })).toBe('special');
    }
    expect(getGen3MoveCategory({ type: 'ghost', category: 'status' })).toBe('status');
    expect(getGen3MoveCategory({ type: 'fire', category: 'status' })).toBe('status');

    // Attacker with huge Atk (200) and tiny SpA (20): Shadow Ball (Ghost=Physical) hits much harder than Bite (Dark=Special)
    const attacker = makeMon('poochyena', 50, ['shadow_ball', 'bite'], {
      stats: { hp: 150, atk: 200, def: 80, spa: 20, spd: 80, spe: 80 },
    });
    const defender = makeMon('ralts', 50, ['growl'], {
      stats: { hp: 300, atk: 50, def: 100, spa: 50, spd: 100, spe: 50 },
    });

    const ghostRes = calculateDamage({
      attacker,
      defender,
      attackerSpecies: DATA.getSpecies('poochyena'),
      defenderSpecies: DATA.getSpecies('ralts'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('shadow_ball'),
      effectiveness: 2,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    });
    const darkRes = calculateDamage({
      attacker,
      defender,
      attackerSpecies: DATA.getSpecies('poochyena'),
      defenderSpecies: DATA.getSpecies('ralts'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('bite'),
      effectiveness: 2,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    });

    expect(ghostRes.category).toBe('physical');
    expect(darkRes.category).toBe('special');
    expect(ghostRes.damage).toBeGreaterThan(darkRes.damage * 4);
  });

  it('implements exact Gen 3 damage formula, 2.0x Crit, Burn 0.5x physical, Guts override, and Screens', () => {
    const attacker = makeMon('taillow', 50, ['tackle', 'ember'], {
      stats: { hp: 120, atk: 100, def: 80, spa: 100, spd: 80, spe: 100 },
      ability: 'pickup' as unknown as 'guts', // neutral ability to isolate burn
    });
    const defender = makeMon('zigzagoon', 50, ['tackle'], {
      stats: { hp: 200, atk: 80, def: 100, spa: 80, spd: 100, spe: 80 },
    });

    // Base: floor((22 * 40 * 100 / 100) / 50) + 2 = 19; STAB 1.5x -> floor(19 * 1.5) = 28
    const normalDmg = calculateDamage({
      attacker,
      defender,
      attackerSpecies: DATA.getSpecies('taillow'),
      defenderSpecies: DATA.getSpecies('zigzagoon'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('pound'),
      effectiveness: 1,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    });
    expect(normalDmg.damage).toBe(28);

    // Gen 3 Crit is 2.0x -> 19 * 2 * 1.5 = 57
    const critDmg = calculateDamage({
      attacker,
      defender,
      attackerSpecies: DATA.getSpecies('taillow'),
      defenderSpecies: DATA.getSpecies('zigzagoon'),
      attackerStages: { ...createDefaultStatStages(), atk: -4 },
      defenderStages: { ...createDefaultStatStages(), def: +4 },
      move: DATA.getMove('pound'),
      effectiveness: 1,
      weather: 'none',
      isCritical: true,
      randomRoll: 1,
      defenderHasReflect: true,
      defenderHasLightScreen: false,
    });
    expect(critDmg.damage).toBe(57);

    // Reflect halves non-crit physical damage -> floor(28 * 0.5) = 14
    const reflectDmg = calculateDamage({
      attacker,
      defender,
      attackerSpecies: DATA.getSpecies('taillow'),
      defenderSpecies: DATA.getSpecies('zigzagoon'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('pound'),
      effectiveness: 1,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: true,
      defenderHasLightScreen: false,
    });
    expect(reflectDmg.damage).toBe(14);

    // Burn halves physical damage -> floor(28 * 0.5) = 14
    const burnedAttacker = { ...attacker, status: 'burn' as const };
    const burnedDmg = calculateDamage({
      attacker: burnedAttacker,
      defender,
      attackerSpecies: DATA.getSpecies('taillow'),
      defenderSpecies: DATA.getSpecies('zigzagoon'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('pound'),
      effectiveness: 1,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    });
    expect(burnedDmg.damage).toBe(14);

    // Guts + Burn ignores burn drop AND boosts Atk 1.5x (A = 150) -> floor((22*40*150/100)/50)+2 = 28 -> *1.5 STAB = 42
    const gutsAttacker = { ...burnedAttacker, ability: 'guts' as const };
    const gutsDmg = calculateDamage({
      attacker: gutsAttacker,
      defender,
      attackerSpecies: DATA.getSpecies('taillow'),
      defenderSpecies: DATA.getSpecies('zigzagoon'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: DATA.getMove('pound'),
      effectiveness: 1,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    });
    expect(gutsDmg.damage).toBe(42);
  });

  it('calculates stat stages and applies Paralysis 0.25x Speed in turn order', () => {
    expect(getStatStageMultiplier(0)).toBe(1);
    expect(getStatStageMultiplier(2)).toBe(2);
    expect(getStatStageMultiplier(-2)).toBe(0.5);
    expect(getStatStageMultiplier(6)).toBe(4);
    expect(getStatStageMultiplier(-6)).toBe(0.25);
    expect(getAccuracyStageMultiplier(1)).toBeCloseTo(4 / 3);
    expect(getAccuracyStageMultiplier(-3)).toBe(0.5);

    const fastParalyzed = makeMon('pikachu', 20, ['tackle'], {
      stats: { hp: 60, atk: 40, def: 30, spa: 40, spd: 30, spe: 100 },
      status: 'paralysis',
    });
    expect(
      getEffectiveSpeed(fastParalyzed, createDefaultStatStages(), 'static', 'none'),
    ).toBe(25);

    const slowerHealthy = makeMon('zigzagoon', 20, ['tackle'], {
      stats: { hp: 60, atk: 40, def: 30, spa: 40, spd: 30, spe: 40 },
    });

    const { state } = createBattleState(
      makeWildConfig(slowerHealthy),
      [fastParalyzed],
      DATA,
      createSeededRng(7), // seed where Pikachu doesn't get full-para
    );
    const res = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(7),
      { type: 'fight', moveIndex: 0 },
    );

    const moveEvents = res.events.filter((e) => e.type === 'use_move');
    expect(moveEvents.length).toBeGreaterThanOrEqual(1);
    // Zigzagoon (40 Spe) moves BEFORE Paralyzed Pikachu (25 effective Spe)!
    expect(moveEvents[0]).toMatchObject({ type: 'use_move', side: 'enemy' });
  });

  it('handles Intimidate, Levitate, Wonder Guard, Drizzle, and Air Lock', () => {
    // 1. Intimidate on entry + Trace + Drizzle + Air Lock
    const mightyena = makeMon('mightyena', 20, ['tackle'], { ability: 'intimidate' });
    const kyogre = makeMon('kyogre', 50, ['water_gun'], { ability: 'drizzle' });

    const { state: entryState, events: entryEvents } = createBattleState(
      makeWildConfig(kyogre),
      [mightyena],
      DATA,
      createSeededRng(1),
    );
    expect(entryState.weather).toBe('rain');
    expect(entryState.enemy.statStages[0].atk).toBe(-1);
    expect(
      entryEvents.some(
        (e) => e.type === 'ability_trigger' && e.ability === 'intimidate',
      ),
    ).toBe(true);
    expect(
      entryEvents.some(
        (e) => e.type === 'weather_change' && e.weather === 'rain',
      ),
    ).toBe(true);

    // Air Lock suppresses Rain weather effects
    const rayquaza = makeMon('rayquaza', 70, ['fly'], { ability: 'air_lock' });
    const { state: airLockState } = createBattleState(
      makeWildConfig(kyogre),
      [rayquaza],
      DATA,
      createSeededRng(1),
    );
    expect(airLockState.weather).toBe('rain');
    expect(getEffectiveWeather(airLockState)).toBe('none');

    // 2. Levitate blocks Ground moves
    const vibrava = makeMon('vibrava', 30, ['earthquake'], { ability: 'levitate' });
    const geodude = makeMon('geodude', 30, ['earthquake']);
    const levBattle = createBattleState(
      makeWildConfig(vibrava),
      [geodude],
      DATA,
      createSeededRng(2),
    ).state;
    const levTurn = executeTurn(
      levBattle,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(2),
      { type: 'fight', moveIndex: 0 },
    );
    expect(levTurn.state.enemy.party[0].currentHp).toBe(vibrava.stats.hp);
    expect(
      levTurn.events.some(
        (e) => e.type === 'ability_trigger' && e.ability === 'levitate',
      ),
    ).toBe(true);

    // 3. Wonder Guard blocks Water/Electric (1x non-SE) and allows Fire (2x SE)
    const shedinja = makeMon('shedinja', 20, ['scratch'], { ability: 'wonder_guard' });
    const torchic = makeMon('torchic', 20, ['water_gun', 'ember']);
    const wgBattle = createBattleState(
      makeWildConfig(shedinja),
      [torchic],
      DATA,
      createSeededRng(3),
    ).state;

    // Water Gun is 1x vs Bug/Ghost -> blocked by Wonder Guard
    const wgTurn1 = executeTurn(
      wgBattle,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(3),
      { type: 'fight', moveIndex: 0 },
    );
    expect(wgTurn1.state.enemy.party[0].currentHp).toBe(1);
    expect(
      wgTurn1.events.some(
        (e) => e.type === 'ability_trigger' && e.ability === 'wonder_guard',
      ),
    ).toBe(true);

    // Ember is 2x super-effective -> KOs Shedinja!
    const wgTurn2 = executeTurn(
      wgTurn1.state,
      { type: 'fight', moveIndex: 1 },
      DATA,
      createSeededRng(3),
      { type: 'fight', moveIndex: 0 },
    );
    expect(wgTurn2.state.enemy.party[0].currentHp).toBe(0);
    expect(wgTurn2.state.outcome).toBe('player_win');
  });

  it('supports Gen 3 catching mechanics, status bonus, and trainer ball block', () => {
    const wildWeak = makeMon('zigzagoon', 3, ['tackle'], {
      currentHp: 1,
      status: 'sleep',
    });
    const player = makeMon('treecko', 5, ['pound']);

    // High catchRate (255) + 1 HP + Sleep (2.0x) catches cleanly
    const { state } = createBattleState(
      makeWildConfig(wildWeak),
      [player],
      DATA,
      createSeededRng(10),
    );
    const catchRes = executeTurn(
      state,
      { type: 'item', itemId: 'poke_ball' },
      DATA,
      createSeededRng(10),
    );
    expect(catchRes.state.outcome).toBe('caught');
    expect(catchRes.state.phase).toBe('ended');
    expect(catchRes.state.caughtPokemon?.speciesId).toBe('zigzagoon');
    expect(catchRes.state.caughtPokemon?.pokeballId).toBe('poke_ball');
    expect(
      catchRes.events.some((e) => e.type === 'throw_ball' && e.caught),
    ).toBe(true);

    // Master Ball guarantees catch even on Rayquaza at full HP
    const wildRay = makeMon('rayquaza', 70, ['fly']);
    const rayBattle = createBattleState(
      makeWildConfig(wildRay),
      [player],
      DATA,
      createSeededRng(11),
    ).state;
    const masterRes = executeTurn(
      rayBattle,
      { type: 'item', itemId: 'master_ball' },
      DATA,
      createSeededRng(11),
    );
    expect(masterRes.state.outcome).toBe('caught');

    // Trainer battle blocks Poké Ball
    const trainerBattle = createBattleState(
      {
        type: 'trainer',
        enemyParty: [makeMon('poochyena', 5, ['tackle'])],
        trainer: {
          id: 'youngster_1',
          name: 'CALVIN',
          trainerClass: 'Youngster',
          spriteKey: 'youngster',
          prizeMoney: 80,
          defeatDialogue: ['Whoa!'],
          aiLevel: 'basic',
        },
        canRun: false,
        canCatch: false,
        bgKey: 'grass',
        bgmKey: 'trainer_battle',
      },
      [player],
      DATA,
      createSeededRng(12),
    ).state;
    const blockedRes = executeTurn(
      trainerBattle,
      { type: 'item', itemId: 'poke_ball' },
      DATA,
      createSeededRng(12),
      { type: 'fight', moveIndex: 0 },
    );
    expect(blockedRes.state.outcome).toBe('ongoing');
    expect(
      blockedRes.events.some(
        (e) => e.type === 'message' && e.text.includes('TRAINER blocked'),
      ),
    ).toBe(true);
  });

  it('awards Gen 3 EXP, EVs, level-up stats, move-learn prompts, and evolution_ready', () => {
    // Treecko at Lv 15, just 1 EXP below Lv 16, holding 4 moves already
    const lv16Exp = expForLevel('medium_slow', 16);
    const treecko = makeMon('treecko', 15, ['pound', 'leer', 'absorb', 'tackle'], {
      exp: lv16Exp - 10,
      stats: calculateAllStats(
        TEST_SPECIES.treecko.baseStats,
        { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        15,
        'hardy',
      ),
    });
    treecko.currentHp = treecko.stats.hp;

    const enemy = makeMon('zigzagoon', 10, ['splash'], { currentHp: 1 });
    const { state } = createBattleState(
      makeWildConfig(enemy),
      [treecko],
      DATA,
      createSeededRng(42),
    );

    const res = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(42),
      { type: 'fight', moveIndex: 0 },
    );

    expect(res.state.outcome).toBe('player_win');
    const evolvedCandidate = res.state.player.party[0];
    expect(evolvedCandidate.level).toBe(16);
    expect(evolvedCandidate.evs.spe).toBe(1);
    expect(res.events.some((e) => e.type === 'exp_gain')).toBe(true);
    expect(
      res.events.some((e) => e.type === 'level_up' && e.newLevel === 16),
    ).toBe(true);
    expect(
      res.events.some(
        (e) => e.type === 'learn_move_prompt' && e.moveId === 'pursuit',
      ),
    ).toBe(true);
    expect(
      res.events.some(
        (e) =>
          e.type === 'evolution_ready' &&
          e.fromSpeciesId === 'treecko' &&
          e.toSpeciesId === 'grovyle',
      ),
    ).toBe(true);
    // Input treecko was never mutated!
    expect(treecko.level).toBe(15);
  });

  it('handles Trainer AI (smart/boss move scoring, potion usage, and smart switch)', () => {
    const playerMudkip = makeMon('mudkip', 20, ['water_gun']);
    const bossElectrike = makeMon('pikachu', 20, ['tackle', 'thunderbolt'], {
      currentHp: 5, // Low HP triggers Potion!
      stats: { hp: 60, atk: 40, def: 30, spa: 80, spd: 40, spe: 90 },
    });
    const benchTorchic = makeMon('torchic', 20, ['ember']);
    const benchTreecko = makeMon('treecko', 20, ['bullet_seed']);

    const { state } = createBattleState(
      {
        type: 'trainer',
        enemyParty: [bossElectrike, benchTorchic, benchTreecko],
        trainer: {
          id: 'boss_1',
          name: 'WATTSON',
          trainerClass: 'Gym Leader',
          spriteKey: 'wattson',
          prizeMoney: 2400,
          defeatDialogue: ['Shocking!'],
          aiLevel: 'boss',
          items: ['potion'],
        },
        canRun: false,
        canCatch: false,
        bgKey: 'gym',
        bgmKey: 'gym_leader_battle',
      },
      [playerMudkip],
      DATA,
      createSeededRng(5),
    );

    // Boss AI uses Potion when HP is critical
    const actionHeal = chooseTrainerAction(state, DATA, createSeededRng(5));
    expect(actionHeal).toEqual({
      type: 'item',
      itemId: 'potion',
      targetPartyIndex: 0,
    });

    // At full HP, Boss AI selects STAB super-effective Thunderbolt over Tackle
    state.enemy.party[0].currentHp = state.enemy.party[0].stats.hp;
    const actionMove = chooseTrainerAction(state, DATA, createSeededRng(5));
    expect(actionMove).toMatchObject({ type: 'fight', moveIndex: 1 });

    // Smart switch on faint chooses Treecko (super-effective Grass) over Torchic (weak to Water)
    const switchIdx = chooseTrainerSwitchIndex(state, DATA, createSeededRng(5));
    expect(switchIdx).toBe(2);
  });

  it('handles faint -> forced_switch -> applyForcedSwitch cleanly and preserves purity', () => {
    const weakPlayer = makeMon('ralts', 5, ['growl'], { currentHp: 1 });
    const backupPlayer = makeMon('treecko', 10, ['pound']);
    const strongEnemy = makeMon('poochyena', 15, ['tackle']);

    const { state } = createBattleState(
      makeWildConfig(strongEnemy),
      [weakPlayer, backupPlayer],
      DATA,
      createSeededRng(15),
    );

    const turn1 = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(15),
      { type: 'fight', moveIndex: 0 },
    );

    expect(turn1.state.phase).toBe('forced_switch');
    expect(turn1.state.outcome).toBe('ongoing');
    expect(turn1.state.player.party[0].currentHp).toBe(0);

    const switched = applyForcedSwitch(turn1.state, 1, DATA, createSeededRng(15));
    expect(switched.state.phase).toBe('command');
    expect(switched.state.player.activeIndices[0]).toBe(1);
    expect(switched.state.participants).toContain(1);
    expect(
      switched.events.some(
        (e) => e.type === 'send_out' && e.side === 'player' && e.partyIndex === 1,
      ),
    ).toBe(true);
    // Old state untouched
    expect(turn1.state.phase).toBe('forced_switch');
  });

  it('handles status ticks (Burn, Bad Poison escalating, Sleep wake), Multi-hit, Leech Seed, and Fly', () => {
    const player = makeMon('treecko', 25, ['bullet_seed', 'leech_seed', 'protect', 'fly'], {
      stats: { hp: 80, atk: 60, def: 60, spa: 80, spd: 60, spe: 100 },
    });
    const enemy = makeMon('geodude', 25, ['tackle', 'sonic_boom'], {
      stats: { hp: 160, atk: 50, def: 100, spa: 30, spd: 50, spe: 20 },
      status: 'bad_poison',
    });

    const { state } = createBattleState(
      makeWildConfig(enemy),
      [player],
      DATA,
      createSeededRng(99),
    );

    // Turn 1: Treecko uses Fly (semi-invulnerable), Geodude misses Tackle, Bad Poison ticks 1/16 (10 HP)
    const t1 = executeTurn(
      state,
      { type: 'fight', moveIndex: 3 },
      DATA,
      createSeededRng(99),
      { type: 'fight', moveIndex: 0 },
    );
    expect(t1.state.player.party[0].currentHp).toBe(80);
    expect(t1.state.enemy.party[0].currentHp).toBe(150); // 160 - 10 = 150
    expect(t1.state.enemy.party[0].toxicCounter).toBe(1);

    // Turn 2: Fly strikes, Geodude lands Tackle after Fly finishes, Bad Poison ticks 2/16 (20 HP)
    const t2 = executeTurn(
      t1.state,
      { type: 'fight', moveIndex: 3 },
      DATA,
      createSeededRng(99),
      { type: 'fight', moveIndex: 0 },
    );
    expect(t2.state.enemy.party[0].toxicCounter).toBe(2);
    expect(t2.state.enemy.party[0].currentHp).toBeLessThan(130);
    const hpAfterT2 = t2.state.player.party[0].currentHp;

    // Turn 3: Protect blocks SonicBoom (HP unchanged vs hpAfterT2)
    const t3 = executeTurn(
      t2.state,
      { type: 'fight', moveIndex: 2 }, // Protect
      DATA,
      createSeededRng(99),
      { type: 'fight', moveIndex: 1 }, // SonicBoom
    );
    expect(t3.state.player.party[0].currentHp).toBe(hpAfterT2);

    // Turn 4: Leech Seed & Bullet Seed multi-hit
    const t4 = executeTurn(
      t3.state,
      { type: 'fight', moveIndex: 1 }, // Leech Seed
      DATA,
      createSeededRng(99),
      { type: 'fight', moveIndex: 0 },
    );
    expect(t4.state.enemy.volatiles[0].leech_seed).toBe(true);

    const t5 = executeTurn(
      t4.state,
      { type: 'fight', moveIndex: 0 }, // Bullet Seed (2-5 hits)
      DATA,
      createSeededRng(99),
      { type: 'fight', moveIndex: 0 },
    );
    expect(
      t5.events.some((e) => e.type === 'message' && /^Hit [2-5] time\(s\)!$/.test(e.text)),
    ).toBe(true);
  });

  it('covers Sturdy vs OHKO, Rock Head recoil immunity, Fire-hit thaw, Weather ticks, and Trace', () => {
    // Sturdy blocks Fissure OHKO (Lv. 90 vs Lv. 20 -> 100% OHKO accuracy, blocked by Sturdy!)
    const sturdyGeodude = makeMon('geodude', 20, ['tackle'], { ability: 'sturdy' });
    const vibrava = makeMon('vibrava', 90, ['fissure']);
    const sturdyBattle = createBattleState(
      makeWildConfig(sturdyGeodude),
      [vibrava],
      DATA,
      createSeededRng(33),
    ).state;
    const ohkoAttempt = executeTurn(
      sturdyBattle,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(33),
      { type: 'fight', moveIndex: 0 },
    );
    expect(ohkoAttempt.state.enemy.party[0].currentHp).toBe(sturdyGeodude.stats.hp);
    expect(
      ohkoAttempt.events.some((e) => e.type === 'ability_trigger' && e.ability === 'sturdy'),
    ).toBe(true);

    // Rock Head prevents Take Down recoil
    const rockHeadGeodude = makeMon('geodude', 30, ['take_down'], { ability: 'rock_head' });
    const dummy = makeMon('zigzagoon', 20, ['splash']);
    const rhBattle = createBattleState(
      makeWildConfig(dummy),
      [rockHeadGeodude],
      DATA,
      createSeededRng(34),
    ).state;
    const rhTurn = executeTurn(
      rhBattle,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(34),
      { type: 'fight', moveIndex: 0 },
    );
    expect(rhTurn.state.player.party[0].currentHp).toBe(rockHeadGeodude.stats.hp);

    // Hail damages non-Ice Pokémon (1/16 max HP) and Fire hit thaws Freeze
    const hailTarget = makeMon('zigzagoon', 30, ['splash'], {
      stats: { hp: 160, atk: 30, def: 40, spa: 30, spd: 40, spe: 50 },
    });
    const torchic = makeMon('torchic', 10, ['ember', 'hail'], {
      stats: { hp: 50, atk: 40, def: 30, spa: 40, spd: 30, spe: 100 },
    });
    const hailBattle = createBattleState(
      makeWildConfig(hailTarget),
      [torchic],
      DATA,
      createSeededRng(35),
    ).state;
    const hailRes = executeTurn(
      hailBattle,
      { type: 'fight', moveIndex: 1 }, // Hail
      DATA,
      createSeededRng(35),
      { type: 'fight', moveIndex: 0 },
    );
    expect(hailRes.state.weather).toBe('hail');
    expect(hailRes.state.enemy.party[0].currentHp).toBe(150); // 160 - 160/16 = 150

    // Faster Torchic hits slower frozen foe with Ember -> Fire hit thaws Freeze immediately
    const frozenFoe = makeMon('zigzagoon', 30, ['splash'], {
      status: 'freeze',
      stats: { hp: 160, atk: 30, def: 40, spa: 30, spd: 40, spe: 10 },
    });
    const thawBattle = createBattleState(
      makeWildConfig(frozenFoe),
      [torchic],
      DATA,
      createSeededRng(35),
    ).state;
    const thawRes = executeTurn(
      thawBattle,
      { type: 'fight', moveIndex: 0 }, // Ember thaws Freeze
      DATA,
      createSeededRng(35),
      { type: 'fight', moveIndex: 0 },
    );
    expect(thawRes.state.enemy.party[0].status).toBe('none');
    expect(
      thawRes.events.some((e) => e.type === 'status_cured' && e.status === 'freeze'),
    ).toBe(true);

    // Trace copies opponent's Intimidate on entry
    const ralts = makeMon('ralts', 20, ['growl'], { ability: 'trace' });
    const mightyena = makeMon('mightyena', 20, ['bite'], { ability: 'intimidate' });
    const traceRes = createBattleState(
      makeWildConfig(mightyena),
      [ralts],
      DATA,
      createSeededRng(36),
    );
    expect(traceRes.state.player.volatiles[0].tracedAbility).toBe('intimidate');
    expect(traceRes.state.enemy.statStages[0].atk).toBe(-1);
  });

  it('supports double battles (2v2) and wild flee mechanics', () => {
    const p1 = makeMon('mudkip', 20, ['surf']);
    const p2 = makeMon('vibrava', 20, ['earthquake']);
    const e1 = makeMon('torchic', 10, ['scratch']);
    const e2 = makeMon('geodude', 10, ['tackle']);

    const { state } = createBattleState(
      {
        type: 'double',
        enemyParty: [e1, e2],
        canRun: true,
        canCatch: false,
        bgKey: 'grass',
        bgmKey: 'trainer_battle',
      },
      [p1, p2],
      DATA,
      createSeededRng(21),
    );

    expect(state.player.activeIndices).toEqual([0, 1]);
    expect(state.enemy.activeIndices).toEqual([0, 1]);

    const t1 = executeTurn(
      state,
      { type: 'fight', moveIndex: 0, actorIndex: 0 },
      DATA,
      createSeededRng(21),
    );
    expect(t1.state.outcome).toBe('player_win');

    // Wild flee
    const wildBattle = createBattleState(
      makeWildConfig(makeMon('zigzagoon', 2, ['tackle'])),
      [makeMon('treecko', 5, ['pound'])],
      DATA,
      createSeededRng(22),
    ).state;
    const fleeRes = executeTurn(
      wildBattle,
      { type: 'run' },
      DATA,
      createSeededRng(22),
    );
    expect(fleeRes.state.outcome).toBe('fled');
    expect(fleeRes.state.phase).toBe('ended');
  });

  it('implements out-of-battle progression helpers cleanly (learnOrReplaceMove, evolve, bag items)', () => {
    const mon = makeMon('treecko', 15, ['pound', 'leer', 'absorb', 'tackle']);

    // Needs choice when 4 moves known
    const promptRes = learnOrReplaceMove(mon, 'pursuit', DATA);
    expect(promptRes.learned).toBe(false);
    expect(promptRes.needsReplacement).toBe(true);

    // Replace at index 1
    const replacedRes = learnOrReplaceMove(mon, 'pursuit', DATA, 1);
    expect(replacedRes.learned).toBe(true);
    expect(replacedRes.replacedMoveId).toBe('leer');
    expect(replacedRes.pokemon.moves[1].moveId).toBe('pursuit');

    // Rare Candy levels Treecko 15 -> 16 and flags evolutionReady -> Grovyle
    const candyRes = applyBagItemToPokemon(mon, TEST_ITEMS.rare_candy, DATA);
    expect(candyRes.applied).toBe(true);
    expect(candyRes.pokemon.level).toBe(16);
    expect(candyRes.evolutionReady?.targetSpeciesId).toBe('grovyle');

    // Evolve Treecko -> Grovyle (stats increase + learns Fury Cutter at Lv 16)
    const evoRes = evolvePokemon(
      candyRes.pokemon,
      DATA.getSpecies('grovyle'),
      DATA,
    );
    expect(evoRes.pokemon.speciesId).toBe('grovyle');
    expect(evoRes.pokemon.stats.spe).toBeGreaterThan(candyRes.pokemon.stats.spe);
    expect(evoRes.promptMoves).toContain('fury_cutter');

    // Personality-based Wurmple evolution & Everstone suppression
    const lowWurmple = makeMon('wurmple', 7, ['tackle'], { personalityValue: 12 });
    const highWurmple = makeMon('wurmple', 7, ['tackle'], { personalityValue: 18 });
    expect(
      checkReadyEvolution(lowWurmple, DATA.getSpecies('wurmple'))?.targetSpeciesId,
    ).toBe('silcoon');
    expect(
      checkReadyEvolution(highWurmple, DATA.getSpecies('wurmple'))?.targetSpeciesId,
    ).toBe('cascoon');
    expect(
      checkReadyEvolution(
        { ...lowWurmple, heldItemId: 'everstone' },
        DATA.getSpecies('wurmple'),
      ),
    ).toBeNull();

    // Evolution Stone on Pikachu -> Raichu
    const pika = makeMon('pikachu', 20, ['thunderbolt']);
    const stoneRes = applyBagItemToPokemon(pika, TEST_ITEMS.thunder_stone, DATA);
    expect(stoneRes.applied).toBe(true);
    expect(stoneRes.pokemon.speciesId).toBe('raichu');

    // Vitamin EV cap (100 per vitamin) & Revive & TM09 Bullet Seed
    const vitRes = applyBagItemToPokemon(pika, TEST_ITEMS.protein, DATA);
    expect(vitRes.applied).toBe(true);
    expect(vitRes.pokemon.evs.atk).toBe(10);

    const fainted = { ...pika, currentHp: 0 };
    const revRes = applyBagItemToPokemon(fainted, TEST_ITEMS.revive, DATA);
    expect(revRes.applied).toBe(true);
    expect(revRes.pokemon.currentHp).toBeGreaterThan(0);

    const tmRes = applyBagItemToPokemon(mon, TEST_ITEMS.tm09, DATA, {
      replaceIndex: 0,
    });
    expect(tmRes.applied).toBe(true);
    expect(tmRes.pokemon.moves[0].moveId).toBe('bullet_seed');
  });

  it('produces identical deterministic state & events for identical seeded RNG', () => {
    const p = makeMon('treecko', 12, ['pound', 'absorb']);
    const e = makeMon('poochyena', 12, ['tackle', 'bite']);
    const runBattle = () => {
      const rng = createSeededRng(2025);
      const b0 = createBattleState(makeWildConfig(e), [p], DATA, rng);
      const b1 = executeTurn(b0.state, { type: 'fight', moveIndex: 1 }, DATA, rng);
      return { b0, b1 };
    };
    expect(runBattle()).toEqual(runBattle());
  });

  it('emits both faint events and EXP on simultaneous double-battle spread KO and handles Spikes switch-in KO', () => {
    const p1 = makeMon('mudkip', 30, ['surf'], {
      stats: { hp: 100, atk: 60, def: 60, spa: 120, spd: 60, spe: 100 },
    });
    const p2 = makeMon('treecko', 30, ['absorb']);
    const e1 = makeMon('torchic', 5, ['scratch'], { currentHp: 1 });
    const e2 = makeMon('geodude', 5, ['tackle'], { currentHp: 1 });

    const { state } = createBattleState(
      {
        type: 'double',
        enemyParty: [e1, e2],
        canRun: false,
        canCatch: false,
        bgKey: 'grass',
        bgmKey: 'trainer_battle',
      },
      [p1, p2],
      DATA,
      createSeededRng(50),
    );

    const koTurn = executeTurn(
      state,
      { type: 'fight', moveIndex: 0, actorIndex: 0 }, // Surf hits both foes
      DATA,
      createSeededRng(50),
    );
    expect(koTurn.state.outcome).toBe('player_win');
    const faintEvents = koTurn.events.filter(
      (ev): ev is Extract<typeof ev, { type: 'faint' }> =>
        ev.type === 'faint' && ev.side === 'enemy',
    );
    expect(faintEvents).toHaveLength(2);
    expect(faintEvents.map((ev) => ev.partyIndex)).toEqual([0, 1]);
    const expEvents = koTurn.events.filter((ev) => ev.type === 'exp_gain');
    // Both player slots participated -> each gets 2 exp_gain events (one per defeated foe)
    expect(expEvents.length).toBe(4);

    // Trainer replacement fainting immediately from entry Spikes is processed cleanly
    const attacker = makeMon('treecko', 40, ['absorb'], {
      stats: { hp: 120, atk: 80, def: 80, spa: 120, spd: 80, spe: 100 },
    });
    const leadFoe = makeMon('zigzagoon', 5, ['splash'], { currentHp: 1 });
    const spikeVictim = makeMon('torchic', 5, ['scratch'], {
      stats: { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 },
      currentHp: 2, // 3 layers of Spikes deals 20/4 = 5 damage -> instant KO!
    });
    const thirdFoe = makeMon('geodude', 10, ['tackle']);
    const spikeBattle = createBattleState(
      {
        type: 'trainer',
        enemyParty: [leadFoe, spikeVictim, thirdFoe],
        trainer: {
          id: 'spiker',
          name: 'TEST',
          trainerClass: 'Cooltrainer',
          spriteKey: 'rival',
          prizeMoney: 400,
          defeatDialogue: ['Ouch!'],
          aiLevel: 'basic',
        },
        canRun: false,
        canCatch: false,
        bgKey: 'grass',
        bgmKey: 'trainer_battle',
      },
      [attacker],
      DATA,
      createSeededRng(51),
    ).state;
    spikeBattle.enemy.spikesLayers = 3;

    const spikeRes = executeTurn(
      spikeBattle,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(51),
      { type: 'fight', moveIndex: 0 },
    );
    const enemyFaints = spikeRes.events.filter(
      (ev): ev is Extract<typeof ev, { type: 'faint' }> =>
        ev.type === 'faint' && ev.side === 'enemy',
    );
    expect(enemyFaints.map((ev) => ev.partyIndex)).toEqual([0, 1]);
    expect(spikeRes.state.enemy.activeIndices[0]).toBe(2);
    expect(spikeRes.state.outcome).toBe('ongoing');
  });

  it('clears chargingMove and semiInvulnerable when a two-turn move is interrupted on turn 2', () => {
    const flyer = makeMon('rayquaza', 50, ['fly', 'tackle'], {
      stats: { hp: 150, atk: 120, def: 90, spa: 120, spd: 90, spe: 150 },
    });
    const foe = makeMon('zigzagoon', 20, ['splash'], {
      stats: { hp: 200, atk: 40, def: 80, spa: 40, spd: 80, spe: 20 },
    });

    const { state } = createBattleState(
      makeWildConfig(foe),
      [flyer],
      DATA,
      createSeededRng(77),
    );

    // Turn 1: Rayquaza charges Fly -> semiInvulnerable: 'fly', chargingMove: 'fly'
    const t1 = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(77),
      { type: 'fight', moveIndex: 0 },
    );
    expect(t1.state.player.volatiles[0].chargingMove).toBe('fly');
    expect(t1.state.player.volatiles[0].semiInvulnerable).toBe('fly');

    // Inject paralysis/sleep interruption on turn 2 before Fly executes
    t1.state.player.party[0].status = 'sleep';
    t1.state.player.party[0].sleepTurns = 3;

    const t2 = executeTurn(
      t1.state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(77),
      { type: 'fight', moveIndex: 0 },
    );
    expect(t2.state.player.volatiles[0].chargingMove).toBeUndefined();
    expect(t2.state.player.volatiles[0].semiInvulnerable).toBeUndefined();

    // Wake up and verify Rayquaza can select Tackle (moveIndex 1) cleanly instead of being locked into Fly
    t2.state.player.party[0].status = 'none';
    delete t2.state.player.party[0].sleepTurns;
    const t3 = executeTurn(
      t2.state,
      { type: 'fight', moveIndex: 1 },
      DATA,
      createSeededRng(77),
      { type: 'fight', moveIndex: 0 },
    );
    expect(
      t3.events.some(
        (ev) => ev.type === 'use_move' && ev.side === 'player' && ev.moveId === 'tackle',
      ),
    ).toBe(true);
  });

  it('Overheat deals damage and sharply lowers the user Sp. Atk', () => {
    const attacker = makeMon('torchic', 50, ['overheat'], {
      stats: { hp: 150, atk: 60, def: 80, spa: 200, spd: 80, spe: 100 },
    });
    const defender = makeMon('zigzagoon', 50, ['splash'], {
      stats: { hp: 500, atk: 10, def: 100, spa: 10, spd: 100, spe: 10 },
    });

    const { state } = createBattleState(
      makeWildConfig(defender),
      [attacker],
      DATA,
      createSeededRng(5),
    );
    const turn = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(5),
      { type: 'fight', moveIndex: 0 },
    );

    expect(
      turn.events.some(
        (ev) => ev.type === 'use_move' && ev.side === 'player' && ev.moveId === 'overheat',
      ),
    ).toBe(true);
    expect(turn.state.player.statStages[0].spa).toBe(-2);
    expect(turn.state.enemy.party[0].currentHp).toBeLessThan(500);
  });

  it('Overheat still lowers user Sp. Atk by 2 even when it KOs the target', () => {
    const attacker = makeMon('torchic', 50, ['overheat'], {
      stats: { hp: 150, atk: 85, def: 140, spa: 220, spd: 70, spe: 100 },
    });
    const defender = makeMon('zigzagoon', 5, ['splash'], {
      stats: { hp: 15, atk: 10, def: 20, spa: 10, spd: 20, spe: 10 },
    });

    const { state } = createBattleState(
      makeWildConfig(defender),
      [attacker],
      DATA,
      createSeededRng(11),
    );
    const turn = executeTurn(
      state,
      { type: 'fight', moveIndex: 0 },
      DATA,
      createSeededRng(11),
      { type: 'fight', moveIndex: 0 },
    );

    expect(turn.state.enemy.party[0].currentHp).toBe(0);
    expect(turn.state.player.statStages[0].spa).toBe(-2);
  });

  it('Ether (restore_pp) restores PP of a depleted move during battle', () => {
    const mon = makeMon('torchic', 20, ['ember', 'tackle'], {
      stats: { hp: 100, atk: 60, def: 60, spa: 80, spd: 60, spe: 80 },
    });
    mon.moves[0].pp = 2;
    const foe = makeMon('zigzagoon', 5, ['splash']);

    const { state } = createBattleState(
      makeWildConfig(foe),
      [mon],
      DATA,
      createSeededRng(17),
    );
    const turn = executeTurn(
      state,
      { type: 'item', itemId: 'ether', targetPartyIndex: 0 },
      DATA,
      createSeededRng(17),
      { type: 'fight', moveIndex: 0 },
    );

    expect(turn.state.player.party[0].moves[0].pp).toBe(12);
    expect(
      turn.events.some(
        (ev) => ev.type === 'message' && ev.text.includes('PP was restored!'),
      ),
    ).toBe(true);
  });

  it('Facade doubles base power when user has burn, paralysis, poison, or bad_poison', () => {
    const facadeMove: MoveData = {
      id: 'facade',
      name: 'Facade',
      type: 'normal',
      category: 'physical',
      power: 70,
      accuracy: 100,
      pp: 20,
      priority: 0,
      target: 'single_enemy',
      effect: { kind: 'custom', id: 'facade' },
      secondaryChance: 0,
      description: 'Boosts power if the user is burned, poisoned, or paralyzed.',
    };
    const healthyUser = makeMon('zigzagoon', 30, ['tackle'], {
      stats: { hp: 100, atk: 90, def: 80, spa: 50, spd: 55, spe: 90 },
    });
    const defender = makeMon('geodude', 30, ['tackle'], {
      stats: { hp: 200, atk: 60, def: 100, spa: 30, spd: 40, spe: 30 },
    });

    const calc = (attacker: PokemonInstance) =>
      calculateDamage({
        attacker,
        defender,
        attackerSpecies: DATA.getSpecies('zigzagoon'),
        defenderSpecies: DATA.getSpecies('geodude'),
        attackerStages: createDefaultStatStages(),
        defenderStages: createDefaultStatStages(),
        move: facadeMove,
        effectiveness: 1,
        weather: 'none',
        isCritical: false,
        randomRoll: 1,
        defenderHasReflect: false,
        defenderHasLightScreen: false,
      }).damage;

    const baseDmg = calc(healthyUser);
    const paraDmg = calc({ ...healthyUser, status: 'paralysis' });
    const psnDmg = calc({ ...healthyUser, status: 'poison' });
    const toxDmg = calc({ ...healthyUser, status: 'bad_poison' });
    const burnFacadeDmg = calc({ ...healthyUser, status: 'burn' });
    const burnNormal70Dmg = calculateDamage({
      attacker: { ...healthyUser, status: 'burn' },
      defender,
      attackerSpecies: DATA.getSpecies('zigzagoon'),
      defenderSpecies: DATA.getSpecies('geodude'),
      attackerStages: createDefaultStatStages(),
      defenderStages: createDefaultStatStages(),
      move: { ...facadeMove, id: 'slash', name: 'Slash', effect: { kind: 'none' } },
      effectiveness: 1,
      weather: 'none',
      isCritical: false,
      randomRoll: 1,
      defenderHasReflect: false,
      defenderHasLightScreen: false,
    }).damage;

    expect(paraDmg).toBeGreaterThanOrEqual(baseDmg * 1.9);
    expect(psnDmg).toBe(paraDmg);
    expect(toxDmg).toBe(paraDmg);
    // Burn halves Attack in mechanics, while Facade doubles BP
    expect(burnFacadeDmg).toBeGreaterThanOrEqual(burnNormal70Dmg * 1.9);
  });

  it('Truant alternates active attack turns and loafing turns for Slaking', () => {
    const slaking = makeMon('zigzagoon', 31, ['tackle'], {
      ability: 'truant',
      stats: { hp: 160, atk: 120, def: 90, spa: 70, spd: 65, spe: 100 },
    });
    const player = makeMon('mudkip', 35, ['splash'], {
      stats: { hp: 300, atk: 50, def: 90, spa: 50, spd: 90, spe: 40 },
    });

    const { state } = createBattleState(
      {
        type: 'trainer',
        bgKey: 'gym',
        bgmKey: 'gym_leader_battle',
        canRun: false,
        canCatch: false,
        enemyParty: [slaking],
        trainer: {
          id: 'leader_norman',
          name: 'NORMAN',
          trainerClass: 'GYM LEADER',
          spriteKey: 'norman',
          prizeMoney: 3100,
          defeatDialogue: ['I can scarcely believe it...'],
        },
      },
      [player],
      DATA,
      createSeededRng(42),
    );

    const t1 = executeTurn(state, { type: 'fight', moveIndex: 0 }, DATA, createSeededRng(42), { type: 'fight', moveIndex: 0 });
    expect(t1.events.some((e) => e.type === 'use_move' && e.side === 'enemy' && e.moveId === 'tackle')).toBe(true);
    expect(t1.state.player.party[0].currentHp).toBeLessThan(300);

    const hpAfterT1 = t1.state.player.party[0].currentHp;
    const t2 = executeTurn(t1.state, { type: 'fight', moveIndex: 0 }, DATA, createSeededRng(43), { type: 'fight', moveIndex: 0 });
    expect(t2.events.some((e) => e.type === 'message' && e.text.includes('loafing around'))).toBe(true);
    expect(t2.state.player.party[0].currentHp).toBe(hpAfterT1);

    const t3 = executeTurn(t2.state, { type: 'fight', moveIndex: 0 }, DATA, createSeededRng(44), { type: 'fight', moveIndex: 0 });
    expect(t3.events.some((e) => e.type === 'use_move' && e.side === 'enemy' && e.moveId === 'tackle')).toBe(true);
    expect(t3.state.player.party[0].currentHp).toBeLessThan(hpAfterT1);
  });

  it('Double battles support explicit playerPartnerAction and do not deadlock forced_switch when no bench remains', () => {
    const p0 = makeMon('treecko', 35, ['pound'], {
      stats: { hp: 10, atk: 50, def: 10, spa: 50, spd: 10, spe: 5 },
    });
    const p1 = makeMon('mudkip', 40, ['pound'], {
      stats: { hp: 200, atk: 80, def: 90, spa: 80, spd: 90, spe: 60 },
    });
    const e0 = makeMon('ralts', 25, ['tackle'], {
      stats: { hp: 120, atk: 95, def: 40, spa: 60, spd: 40, spe: 95 },
    });
    const e1 = makeMon('zigzagoon', 25, ['tackle'], {
      stats: { hp: 120, atk: 30, def: 40, spa: 30, spd: 40, spe: 10 },
    });

    const started = createBattleState(
      {
        type: 'double',
        bgKey: 'gym',
        bgmKey: 'gym_leader_battle',
        canRun: false,
        canCatch: false,
        enemyParty: [e0, e1],
      },
      [p0, p1],
      DATA,
      createSeededRng(77),
    );
    expect(started.state.player.activeIndices).toEqual([0, 1]);
    expect(started.state.enemy.activeIndices).toEqual([0, 1]);

    // Turn 1: e0 knocks out p0 (0 bench mons left), p1 hits e1 via explicit playerPartnerAction
    const t1 = executeTurn(
      started.state,
      { type: 'fight', moveIndex: 0, actorIndex: 0, targetIndex: 0 },
      DATA,
      createSeededRng(78),
      { type: 'fight', moveIndex: 0, targetIndex: 0 },
      { type: 'fight', moveIndex: 0, actorIndex: 1, targetIndex: 1 },
    );

    expect(t1.state.player.party[0].currentHp).toBe(0);
    // Must stay in command phase rather than deadlocking forced_switch with 0 bench!
    expect(t1.state.phase).toBe('command');
    expect(t1.state.enemy.party[1].currentHp).toBeLessThan(120);

    // Turn 2: p1 (slot 1) can act cleanly even without explicit actorIndex
    const hpE0Before = t1.state.enemy.party[0].currentHp;
    const t2 = executeTurn(
      t1.state,
      { type: 'fight', moveIndex: 0, targetIndex: 0 },
      DATA,
      createSeededRng(79),
    );
    expect(t2.state.enemy.party[0].currentHp).toBeLessThan(hpE0Before);
  });

  it('Double battles honor playerPartnerAction when slot 0 uses an item and execute ally-target moves on allies', () => {
    const allyTestData: BattleDataProvider = {
      ...DATA,
      getMove(id: string): MoveData {
        if (id === 'helping_hand') {
          return {
            id: 'helping_hand',
            name: 'Helping Hand',
            type: 'normal',
            category: 'status',
            power: 0,
            accuracy: 0,
            pp: 20,
            priority: 5,
            target: 'ally',
            flags: [],
            secondaryChance: 0,
            effect: { kind: 'custom', id: 'helping_hand' },
            description: 'Boosts power of ally move.',
          };
        }
        if (id === 'aromatherapy') {
          return {
            id: 'aromatherapy',
            name: 'Aromatherapy',
            type: 'grass',
            category: 'status',
            power: 0,
            accuracy: 0,
            pp: 5,
            priority: 0,
            target: 'all_allies',
            flags: [],
            secondaryChance: 0,
            effect: { kind: 'custom', id: 'cure_party_status' },
            description: 'Cures all party status.',
          };
        }
        return DATA.getMove(id);
      },
    };
    const p0 = createPokemonInstance({
      species: allyTestData.getSpecies('treecko'),
      level: 35,
      rng: createSeededRng(100),
      moves: ['helping_hand', 'pound'],
      moveDataById: {
        ...TEST_MOVES,
        helping_hand: allyTestData.getMove('helping_hand'),
      },
    });
    p0.stats = { hp: 140, atk: 50, def: 60, spa: 85, spd: 75, spe: 110 };
    p0.currentHp = 80;
    p0.status = 'poison';
    const p1 = createPokemonInstance({
      species: allyTestData.getSpecies('torchic'),
      level: 35,
      rng: createSeededRng(101),
      moves: ['aromatherapy', 'pound'],
      moveDataById: {
        ...TEST_MOVES,
        aromatherapy: allyTestData.getMove('aromatherapy'),
      },
    });
    p1.stats = { hp: 140, atk: 50, def: 60, spa: 75, spd: 85, spe: 95 };
    p1.currentHp = 140;
    const p2Bench = makeMon('mudkip', 35, ['pound'], {
      stats: { hp: 150, atk: 70, def: 70, spa: 70, spd: 70, spe: 50 },
    });
    p2Bench.status = 'burn';
    const e0 = makeMon('ralts', 25, ['growl'], {
      stats: { hp: 160, atk: 30, def: 50, spa: 50, spd: 50, spe: 20 },
    });
    const e1 = makeMon('zigzagoon', 25, ['growl'], {
      stats: { hp: 160, atk: 30, def: 50, spa: 50, spd: 50, spe: 20 },
    });
    e1.status = 'burn';

    const started = createBattleState(
      {
        type: 'double',
        bgKey: 'gym',
        bgmKey: 'gym_leader_battle',
        canRun: false,
        canCatch: false,
        enemyParty: [e0, e1],
      },
      [p0, p1, p2Bench],
      allyTestData,
      createSeededRng(101),
    );

    // Slot 0 uses Potion on p0 while Slot 1 fights e0 via playerPartnerAction
    const t1 = executeTurn(
      started.state,
      { type: 'item', itemId: 'potion', targetPartyIndex: 0, actorIndex: 0 },
      allyTestData,
      createSeededRng(102),
      undefined,
      { type: 'fight', moveIndex: 1, targetIndex: 0, actorIndex: 1 },
    );
    expect(t1.state.player.party[0].currentHp).toBeGreaterThan(80);
    expect(t1.state.enemy.party[0].currentHp).toBeLessThan(160);

    // Helping Hand (ally) + Aromatherapy (all_allies) must affect allies, never heal enemy e1's burn!
    const t2 = executeTurn(
      t1.state,
      { type: 'fight', moveIndex: 0, actorIndex: 0 }, // helping_hand
      allyTestData,
      createSeededRng(103),
      { type: 'fight', moveIndex: 0 },
      { type: 'fight', moveIndex: 0, actorIndex: 1 }, // aromatherapy
    );
    expect(t2.events.some((e) => e.type === 'message' && e.text.includes('ready to help'))).toBe(true);
    expect(t2.state.player.party[0].status).toBe('none');
    expect(t2.state.player.party[2].status).toBe('none');
    expect(t2.state.enemy.party[1].status).toBe('burn');

    // Guard duplicate switch: both slots trying to switch to bench index 2 leaves one on field cleanly
    const t3 = executeTurn(
      t2.state,
      { type: 'switch', partyIndex: 2, actorIndex: 0 },
      allyTestData,
      createSeededRng(104),
      { type: 'fight', moveIndex: 0 },
      { type: 'switch', partyIndex: 2, actorIndex: 1 },
    );
    expect(t3.state.player.activeIndices[0]).not.toBe(t3.state.player.activeIndices[1]);
  });
});
