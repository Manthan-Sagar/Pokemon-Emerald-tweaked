/**
 * Deterministic seedable PRNG (Mulberry32) and default Math.random wrapper.
 */
export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Returns true with probability p in [0, 1]. */
  chance(probability: number): boolean;
  /** Uniformly picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** Picks one element proportional to positive `.weight` values. */
  weightedPick<T extends { weight: number }>(items: readonly T[]): T;
}

function buildRng(nextFn: () => number): Rng {
  const int = (min: number, max: number): number => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) {
      throw new RangeError(`Invalid integer range [${min}, ${max}]`);
    }
    return Math.floor(nextFn() * (hi - lo + 1)) + lo;
  };

  const chance = (probability: number): boolean => {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return nextFn() < probability;
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    return items[Math.floor(nextFn() * items.length)];
  };

  const weightedPick = <T extends { weight: number }>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new RangeError('Cannot weightedPick from an empty array');
    }
    let total = 0;
    for (const item of items) {
      if (item.weight > 0) {
        total += item.weight;
      }
    }
    if (total <= 0) {
      return items[0];
    }
    let roll = nextFn() * total;
    for (const item of items) {
      if (item.weight <= 0) continue;
      roll -= item.weight;
      if (roll < 0) {
        return item;
      }
    }
    return items[items.length - 1];
  };

  return { next: nextFn, int, chance, pick, weightedPick };
}

/** Creates a fast, deterministic 32-bit seeded RNG (Mulberry32). */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return buildRng(next);
}

/** Default non-deterministic RNG backed by Math.random. */
export const defaultRng: Rng = buildRng(() => Math.random());
