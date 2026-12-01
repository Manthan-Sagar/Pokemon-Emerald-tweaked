import { describe, expect, it } from 'vitest';
import type { SpeciesData } from '../types';
import {
  addItem,
  addPokemonToPartyOrPC,
  advancePartyEggs,
  calculateAllStats,
  clearSave,
  consumeItem,
  createEggInstance,
  createInputManager,
  createNewGameState,
  createPokemonInstance,
  createSeededRng,
  expForLevel,
  getItemCount,
  hasSave,
  healParty,
  levelForExp,
  loadGame,
  mapKeyEventToButton,
  recordPokedexCaught,
  recordPokedexSeen,
  saveGame,
} from './index';

const SAMPLE_TREECKO: SpeciesData = {
  id: 'treecko',
  dexNumber: 252,
  hoennDexNumber: 1,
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
  ],
  tmCompatibility: ['tm09', 'tm10'],
  evolutions: [{ method: 'level', level: 16, targetSpeciesId: 'grovyle' }],
  pokedexEntry: 'Treecko has small hooks on the bottom of its feet.',
  palette: { primary: '#4caf50', secondary: '#c62828', accent: '#fbc02d' },
};

describe('src/core smoke tests', () => {
  it('produces identical sequences for identical RNG seeds', () => {
    const rngA = createSeededRng(1337);
    const rngB = createSeededRng(1337);

    const seqA = Array.from({ length: 10 }, () => rngA.int(1, 100));
    const seqB = Array.from({ length: 10 }, () => rngB.int(1, 100));

    expect(seqA).toEqual(seqB);
    expect(rngA.pick(['treecko', 'torchic', 'mudkip'])).toBe(
      rngB.pick(['treecko', 'torchic', 'mudkip']),
    );
  });

  it('saves, loads, checks, and clears localStorage cleanly and handles corrupt JSON', () => {
    localStorage.clear();
    expect(hasSave()).toBe(false);
    expect(loadGame()).toBeNull();

    const state = createNewGameState({ name: 'MAY', gender: 'girl', rng: createSeededRng(42) });
    expect(saveGame(state)).toBe(true);
    expect(hasSave()).toBe(true);

    const loaded = loadGame();
    expect(loaded).not.toBeNull();
    expect(loaded?.name).toBe('MAY');
    expect(loaded?.gender).toBe('girl');
    expect(loaded?.money).toBe(3000);

    localStorage.setItem('pokemon_emerald_save_v1', '{broken json');
    expect(loadGame()).toBeNull();
    expect(hasSave()).toBe(false);

    // Saves from a newer schema must not be loaded or silently overwritten.
    localStorage.setItem(
      'pokemon_emerald_save_v1',
      JSON.stringify({ ...state, version: 999 }),
    );
    expect(loadGame()).toBeNull();
    expect(hasSave()).toBe(false);

    saveGame(state);
    clearSave();
    expect(hasSave()).toBe(false);
  });

  it('handles keyboard mapping and programmatic button injection in InputManager', () => {
    expect(mapKeyEventToButton({ code: 'ArrowUp', key: 'ArrowUp' })).toBe('up');
    expect(mapKeyEventToButton({ code: 'KeyW', key: 'w' })).toBe('up');
    expect(mapKeyEventToButton({ code: 'KeyZ', key: 'z' })).toBe('a');
    expect(mapKeyEventToButton({ code: 'Enter', key: 'Enter' })).toBe('a');
    expect(mapKeyEventToButton({ code: 'KeyX', key: 'x' })).toBe('b');
    expect(mapKeyEventToButton({ code: 'Backspace', key: 'Backspace' })).toBe('b');
    expect(mapKeyEventToButton({ code: 'KeyM', key: 'm' })).toBe('start');
    expect(mapKeyEventToButton({ code: 'ShiftLeft', key: 'Shift' })).toBe('select');

    const input = createInputManager();
    input.pressButton('a');
    const frame1 = input.snapshot();
    expect(frame1.held.a).toBe(true);
    expect(frame1.justPressed.a).toBe(true);
    expect(frame1.justReleased.a).toBe(false);

    const frame2 = input.snapshot();
    expect(frame2.held.a).toBe(true);
    expect(frame2.justPressed.a).toBe(false);

    input.releaseButton('a');
    const frame3 = input.snapshot();
    expect(frame3.held.a).toBe(false);
    expect(frame3.justReleased.a).toBe(true);

    input.tapButton('start');
    const frame4 = input.snapshot();
    expect(frame4.justPressed.start).toBe(true);
    expect(frame4.justReleased.start).toBe(true);
  });

  it('calculates Gen 3 stats, EXP curves, party/PC overflow, items, and healing', () => {
    const stats = calculateAllStats(
      SAMPLE_TREECKO.baseStats,
      { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      5,
      'timid',
    );
    expect(stats.hp).toBe(20);
    expect(stats.spe).toBe(14);
    expect(stats.atk).toBe(9);

    expect(expForLevel('medium_slow', 1)).toBe(0);
    expect(expForLevel('medium_slow', 5)).toBe(135);
    expect(expForLevel('medium_slow', 6)).toBe(179);
    expect(expForLevel('medium_slow', 100)).toBe(1059860);
    expect(levelForExp('medium_slow', 135)).toBe(5);
    expect(levelForExp('medium_slow', 178)).toBe(5);
    expect(levelForExp('medium_slow', 179)).toBe(6);

    const shedinjaStats = calculateAllStats(
      { hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40 },
      { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      { hp: 252, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      50,
      'adamant',
      'shedinja',
    );
    expect(shedinjaStats.hp).toBe(1);

    const save = createNewGameState({ rng: createSeededRng(7) });
    const rng = createSeededRng(99);
    for (let i = 0; i < 7; i++) {
      const mon = createPokemonInstance({
        species: SAMPLE_TREECKO,
        level: 5,
        rng,
        moveDataById: { pound: { pp: 35 }, leer: { pp: 30 } },
      });
      const res = addPokemonToPartyOrPC(save, mon);
      if (i < 6) {
        expect(res.destination).toBe('party');
      } else {
        expect(res).toEqual({ destination: 'pc', boxIndex: 0 });
      }
    }
    expect(save.party).toHaveLength(6);
    expect(save.pcBoxes[0]).toHaveLength(1);
    expect(save.pokedexCaught).toEqual(['treecko']);
    expect(recordPokedexSeen(save, 'torchic')).toBe(true);
    expect(recordPokedexSeen(save, 'torchic')).toBe(false);
    expect(recordPokedexCaught(save, 'torchic')).toBe(true);

    save.party[0].currentHp = 1;
    save.party[0].status = 'poison';
    save.party[0].moves[0].pp = 0;
    healParty(save);
    expect(save.party[0].currentHp).toBe(save.party[0].stats.hp);
    expect(save.party[0].status).toBe('none');
    expect(save.party[0].moves[0].pp).toBe(35);

    expect(addItem(save, 'potion', 3)).toBe(3);
    expect(consumeItem(save, 'potion', 2)).toBe(true);
    expect(getItemCount(save, 'potion')).toBe(1);
    expect(consumeItem(save, 'potion', 2)).toBe(false);
    expect(consumeItem(save, 'potion', 1)).toBe(true);
    expect(getItemCount(save, 'potion')).toBe(0);
  });

  it('creates Pokémon Eggs, decrements hatch steps, and hatches into Pokédex-registered species', () => {
    const save = createNewGameState({ rng: createSeededRng(10) });
    const egg = createEggInstance({
      species: SAMPLE_TREECKO,
      eggSteps: 3,
      rng: createSeededRng(11),
      metLocation: 'LAVARIDGE TOWN',
    });
    expect(egg.isEgg).toBe(true);
    expect(egg.eggStepsRemaining).toBe(3);

    addPokemonToPartyOrPC(save, egg);
    expect(save.pokedexCaught).not.toContain('treecko');

    expect(advancePartyEggs(save, 2)).toEqual([]);
    expect(save.party[0].isEgg).toBe(true);
    expect(save.party[0].eggStepsRemaining).toBe(1);

    const hatched = advancePartyEggs(save, 1);
    expect(hatched).toHaveLength(1);
    expect(hatched[0]).toMatchObject({ partyIndex: 0, speciesId: 'treecko' });
    expect(save.party[0].isEgg).toBe(false);
    expect(save.party[0].eggStepsRemaining).toBeUndefined();
    expect(save.pokedexCaught).toContain('treecko');
  });
});
