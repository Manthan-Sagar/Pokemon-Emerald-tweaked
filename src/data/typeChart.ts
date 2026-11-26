import type { PokemonType, TypeEffectiveness } from '../types';

/** All 17 Pokémon types present in Generation III (Pokémon Emerald). */
export const ALL_TYPES: readonly PokemonType[] = [
  'normal',
  'fire',
  'water',
  'grass',
  'electric',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
] as const;

/** Types whose damaging moves are Physical in Generation III. */
export const PHYSICAL_TYPES: ReadonlySet<PokemonType> = new Set<PokemonType>([
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
]);

/** Types whose damaging moves are Special in Generation III. */
export const SPECIAL_TYPES: ReadonlySet<PokemonType> = new Set<PokemonType>([
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
]);

/**
 * Sparse Generation III type effectiveness multipliers (entries omitted default to 1).
 * Note: In Gen 3, Steel resists both Ghost and Dark (0.5x).
 */
export const TYPE_CHART: Record<PokemonType, Partial<Record<PokemonType, 0 | 0.5 | 2>>> = {
  normal: {
    rock: 0.5,
    steel: 0.5,
    ghost: 0,
  },
  fire: {
    grass: 2,
    ice: 2,
    bug: 2,
    steel: 2,
    fire: 0.5,
    water: 0.5,
    rock: 0.5,
    dragon: 0.5,
  },
  water: {
    fire: 2,
    ground: 2,
    rock: 2,
    water: 0.5,
    grass: 0.5,
    dragon: 0.5,
  },
  electric: {
    water: 2,
    flying: 2,
    electric: 0.5,
    grass: 0.5,
    dragon: 0.5,
    ground: 0,
  },
  grass: {
    water: 2,
    ground: 2,
    rock: 2,
    fire: 0.5,
    grass: 0.5,
    poison: 0.5,
    flying: 0.5,
    bug: 0.5,
    dragon: 0.5,
    steel: 0.5,
  },
  ice: {
    grass: 2,
    ground: 2,
    flying: 2,
    dragon: 2,
    fire: 0.5,
    water: 0.5,
    ice: 0.5,
    steel: 0.5,
  },
  fighting: {
    normal: 2,
    ice: 2,
    rock: 2,
    dark: 2,
    steel: 2,
    poison: 0.5,
    flying: 0.5,
    psychic: 0.5,
    bug: 0.5,
    ghost: 0,
  },
  poison: {
    grass: 2,
    poison: 0.5,
    ground: 0.5,
    rock: 0.5,
    ghost: 0.5,
    steel: 0,
  },
  ground: {
    fire: 2,
    electric: 2,
    poison: 2,
    rock: 2,
    steel: 2,
    grass: 0.5,
    bug: 0.5,
    flying: 0,
  },
  flying: {
    grass: 2,
    fighting: 2,
    bug: 2,
    electric: 0.5,
    rock: 0.5,
    steel: 0.5,
  },
  psychic: {
    fighting: 2,
    poison: 2,
    psychic: 0.5,
    steel: 0.5,
    dark: 0,
  },
  bug: {
    grass: 2,
    psychic: 2,
    dark: 2,
    fire: 0.5,
    fighting: 0.5,
    poison: 0.5,
    flying: 0.5,
    ghost: 0.5,
    steel: 0.5,
  },
  rock: {
    fire: 2,
    ice: 2,
    flying: 2,
    bug: 2,
    fighting: 0.5,
    ground: 0.5,
    steel: 0.5,
  },
  ghost: {
    psychic: 2,
    ghost: 2,
    dark: 0.5,
    steel: 0.5,
    normal: 0,
  },
  dragon: {
    dragon: 2,
    steel: 0.5,
  },
  dark: {
    psychic: 2,
    ghost: 2,
    fighting: 0.5,
    dark: 0.5,
    steel: 0.5,
  },
  steel: {
    ice: 2,
    rock: 2,
    fire: 0.5,
    water: 0.5,
    electric: 0.5,
    steel: 0.5,
  },
};

/** Returns true if damaging moves of `type` use Attack/Defense in Gen 3. */
export function isPhysicalType(type: PokemonType): boolean {
  return PHYSICAL_TYPES.has(type);
}

/** Returns 'physical' or 'special' for damaging moves of `type` in Gen 3. */
export function getMoveCategoryForType(type: PokemonType): 'physical' | 'special' {
  return isPhysicalType(type) ? 'physical' : 'special';
}

/**
 * Computes the combined Gen 3 type effectiveness multiplier of `moveType`
 * against one or two defender types.
 */
export function getTypeEffectiveness(
  moveType: PokemonType,
  defenderTypes: readonly PokemonType[],
): TypeEffectiveness {
  const row = TYPE_CHART[moveType];
  let multiplier = 1;
  for (let i = 0; i < defenderTypes.length; i++) {
    const defType = defenderTypes[i];
    const mod = row[defType] ?? 1;
    multiplier *= mod;
  }
  return multiplier as TypeEffectiveness;
}
