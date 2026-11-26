import type { ItemData, MoveData, SpeciesData } from '../types';
import { ITEMS_BY_ID, ITEMS_LIST } from './items';
import { MOVES_BY_ID, MOVES_LIST } from './moves';
import { SPECIES_BY_ID, SPECIES_LIST } from './species';
import {
  ALL_TYPES,
  PHYSICAL_TYPES,
  SPECIAL_TYPES,
  TYPE_CHART,
  getMoveCategoryForType,
  getTypeEffectiveness,
  isPhysicalType,
} from './typeChart';

export {
  ALL_TYPES,
  ITEMS_BY_ID,
  ITEMS_LIST,
  MOVES_BY_ID,
  MOVES_LIST,
  PHYSICAL_TYPES,
  SPECIAL_TYPES,
  SPECIES_BY_ID,
  SPECIES_LIST,
  TYPE_CHART,
  getMoveCategoryForType,
  getTypeEffectiveness,
  isPhysicalType,
};

/** Returns a species definition by ID, throwing if not found. */
export function getSpecies(speciesId: string): SpeciesData {
  const species = SPECIES_BY_ID[speciesId];
  if (!species) {
    throw new Error(`Unknown species ID: "${speciesId}"`);
  }
  return species;
}

/** Optional non-throwing lookup for species data. */
export function findSpecies(speciesId: string): SpeciesData | undefined {
  return SPECIES_BY_ID[speciesId];
}

/** Returns a move definition by ID, throwing if not found. */
export function getMove(moveId: string): MoveData {
  const move = MOVES_BY_ID[moveId];
  if (!move) {
    throw new Error(`Unknown move ID: "${moveId}"`);
  }
  return move;
}

/** Optional non-throwing lookup for move data. */
export function findMove(moveId: string): MoveData | undefined {
  return MOVES_BY_ID[moveId];
}

/** Returns an item definition by ID, or undefined if not found. */
export function getItem(itemId: string): ItemData | undefined {
  return ITEMS_BY_ID[itemId];
}

/**
 * Combined Gen 3 Pokémon Emerald data provider compatible with
 * BattleDataProvider and ProgressionDataProvider contracts.
 */
export const EMERALD_DATA = {
  speciesById: SPECIES_BY_ID,
  speciesList: SPECIES_LIST,
  movesById: MOVES_BY_ID,
  movesList: MOVES_LIST,
  itemsById: ITEMS_BY_ID,
  itemsList: ITEMS_LIST,
  typeChart: TYPE_CHART,
  getSpecies,
  findSpecies,
  getMove,
  findMove,
  getItem,
  getTypeEffectiveness,
  isPhysicalType,
  getMoveCategoryForType,
} as const;
