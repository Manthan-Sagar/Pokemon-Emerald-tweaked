import type { PlayerSaveState } from '../types';
import { SAVE_VERSION } from './gameState';

export const SAVE_STORAGE_KEY = 'pokemon_emerald_save_v1';
/** Oldest save schema this build can read. */
export const MIN_SUPPORTED_SAVE_VERSION = 1;

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Rejects saves written by a newer build and applies chained migrations for older
 * schemas. Add a step here whenever SAVE_VERSION is incremented.
 */
function migrateSaveState(raw: unknown): unknown {
  if (!isPlainObject(raw)) return raw;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version < MIN_SUPPORTED_SAVE_VERSION || version > SAVE_VERSION) return null;
  return raw;
}

function isValidSaveState(raw: unknown): raw is PlayerSaveState {
  if (!isPlainObject(raw)) return false;
  if (typeof raw.version !== 'number' || typeof raw.name !== 'string') return false;
  if (raw.gender !== 'boy' && raw.gender !== 'girl') return false;
  if (typeof raw.mapId !== 'string' || typeof raw.x !== 'number' || typeof raw.y !== 'number') {
    return false;
  }
  if (typeof raw.money !== 'number' || !Array.isArray(raw.party) || !Array.isArray(raw.pcBoxes)) {
    return false;
  }
  if (!Array.isArray(raw.badges) || !Array.isArray(raw.pokedexSeen) || !Array.isArray(raw.pokedexCaught)) {
    return false;
  }
  if (!isPlainObject(raw.bag) || !isPlainObject(raw.flags) || !Array.isArray(raw.defeatedTrainers)) {
    return false;
  }
  if (!isPlainObject(raw.options) || !isPlainObject(raw.lastHeal)) return false;
  return true;
}

/** Serializes and stores the player's save state in localStorage. */
export function saveGame(state: PlayerSaveState, storage?: Storage): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Safely reads, migrates, and validates the saved game from localStorage, or returns null. */
export function loadGame(storage?: Storage): PlayerSaveState | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const migrated = migrateSaveState(parsed);
    return isValidSaveState(migrated) ? migrated : null;
  } catch {
    return null;
  }
}

/** Returns true if a valid save file currently exists in localStorage. */
export function hasSave(storage?: Storage): boolean {
  return loadGame(storage) !== null;
}

/** Removes any persisted save state from localStorage. */
export function clearSave(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore restricted storage errors.
  }
}
