import { describe, expect, it } from 'vitest';
import { createNewGameState, createSeededRng } from '../core';
import { ITEMS_BY_ID, MOVES_BY_ID, SPECIES_BY_ID } from '../data';
import type { Direction, MapData, ScriptAction } from '../types';
import {
  ALL_MAPS,
  MAPS_BY_ID,
  SCRIPTS_BY_ID,
  TRAINERS_BY_ID,
  canStepTo,
  getActiveItemBalls,
  getActiveNpcs,
  getLedgeDirection,
  getRivalTrainerForStarter,
  getSignAt,
  getTileAt,
  getTrainerSightHit,
  getTriggerAt,
  getWarpAt,
  isCutTree,
  isInBounds,
  isRockSmash,
  isStrengthBoulder,
  isTilePassable,
  isWaterTile,
  rollWildEncounter,
} from './index';

const EXPECTED_CORE_MAP_IDS = [
  'littleroot_player_house_2f',
  'littleroot_player_house_1f',
  'littleroot_rival_house',
  'littleroot_birch_lab',
  'littleroot_town',
  'route_101',
  'oldale_town',
  'oldale_pokecenter',
  'oldale_mart',
  'route_103',
  'route_102',
  'petalburg_city',
  'petalburg_pokecenter',
  'petalburg_mart',
  'petalburg_gym',
  'route_104',
  'petalburg_woods',
  'rustboro_city',
  'rustboro_pokecenter',
  'rustboro_mart',
  'rustboro_gym',
  'rustboro_devon_corp',
  'cutter_house',
  'rustboro_school',
  'route_116',
  'rusturf_tunnel',
  'dewford_town',
  'dewford_pokecenter',
  'dewford_gym',
  'granite_cave_1f',
  'granite_cave_b1f',
  'slateport_city',
  'slateport_pokecenter',
  'slateport_mart',
  'oceanic_museum',
  'route_110',
  'mauville_city',
  'mauville_pokecenter',
  'mauville_mart',
  'rydel_cycles',
  'mauville_gym',
  'sky_pillar_summit',
  'route_111',
  'route_112',
  'lavaridge_town',
  'lavaridge_pokecenter',
  'lavaridge_mart',
  'lavaridge_gym',
  'route_113',
  'fallarbor_town',
  'fallarbor_pokecenter',
  'fallarbor_mart',
  'meteor_falls_entrance',
  'mt_chimney',
  'jagged_pass',
  'route_105',
  'route_106',
  'route_107',
  'route_108',
  'route_109',
  'route_118',
  'route_119',
  'weather_institute',
  'fortree_city',
  'fortree_pokecenter',
  'fortree_mart',
  'fortree_gym',
  'route_120',
  'route_121',
  'mossdeep_city',
  'mossdeep_pokecenter',
  'mossdeep_mart',
  'mossdeep_space_center',
  'mossdeep_gym',
  'route_122',
  'route_123',
  'route_124',
  'sootopolis_city',
  'sootopolis_pokecenter',
  'sootopolis_mart',
  'sootopolis_gym',
  'sootopolis_gym_b1f',
  'lavaridge_gym_b1f',
  'ever_grande_city',
  'ever_grande_pokecenter',
  'victory_road',
  'pokemon_league_lobby',
  'elite_four_sidney',
  'elite_four_phoebe',
  'elite_four_glacia',
  'elite_four_drake',
  'champion_wallace',
  'hall_of_fame',
  'route_117',
  'verdanturf_town',
  'verdanturf_pokecenter',
  'verdanturf_mart',
  'trick_house',
  'new_mauville',
  'mirage_tower',
  'abandoned_ship',
  'meteor_falls_1f',
  'meteor_falls_b1f',
  'safari_zone',
  'lilycove_city',
  'lilycove_pokecenter',
  'lilycove_dept_store',
  'aqua_hideout',
  'mt_pyre_1f',
  'mt_pyre_summit',
  'magma_hideout',
  'route_126',
  'route_128',
  'underwater_route126',
  'underwater_route128',
  'seafloor_cavern',
  'cave_of_origin',
  'route_129',
  'route_131',
  'pacifidlog_town',
  'pacifidlog_pokecenter',
  'sky_pillar_1f',
  'battle_frontier',
  'battle_tower',
  'terra_cave',
  'marine_cave',
  'southern_island',
] as const;

const KNOWN_SPECIES_IDS = new Set(Object.keys(SPECIES_BY_ID));

const KNOWN_ITEM_IDS = new Set(Object.keys(ITEMS_BY_ID));

function flattenScriptActions(actions: readonly ScriptAction[]): ScriptAction[] {
  const flat: ScriptAction[] = [];
  for (const action of actions) {
    flat.push(action);
    if (action.type === 'choice') {
      for (const opt of action.options) {
        flat.push(...flattenScriptActions(opt.actions));
      }
    } else if (action.type === 'check_flag') {
      if (action.ifTrue) flat.push(...flattenScriptActions(action.ifTrue));
      if (action.ifFalse) flat.push(...flattenScriptActions(action.ifFalse));
    }
  }
  return flat;
}

describe('src/world map integrity & Emerald story checks', () => {
  it('contains all required Hoenn maps from Littleroot through Mauville + Sky Pillar', () => {
    for (const id of EXPECTED_CORE_MAP_IDS) {
      expect(MAPS_BY_ID[id], `Missing map ${id}`).toBeDefined();
    }
    expect(ALL_MAPS.length).toBe(Object.keys(MAPS_BY_ID).length);
  });

  it('matches every map tile grid dimensions with width and height', () => {
    for (const map of ALL_MAPS) {
      expect(map.width).toBeGreaterThan(0);
      expect(map.height).toBeGreaterThan(0);
      expect(map.tiles.length, `${map.id} row count`).toBe(map.height);
      for (let y = 0; y < map.height; y++) {
        expect(map.tiles[y].length, `${map.id} row ${y} width`).toBe(map.width);
      }
    }
  });

  it('keeps core/gameState start position and lastHeal walkable and unobstructed', () => {
    const newGame = createNewGameState();
    const startMap = MAPS_BY_ID[newGame.mapId];
    expect(startMap).toBeDefined();
    expect(isInBounds(startMap, newGame.x, newGame.y)).toBe(true);
    expect(isTilePassable(getTileAt(startMap, newGame.x, newGame.y))).toBe(true);
    expect(canStepTo(startMap, newGame.x, newGame.y, {})).toBe(true);
    expect(getWarpAt(startMap, newGame.x, newGame.y, {})).toBeUndefined();

    const healMap = MAPS_BY_ID[newGame.lastHeal.mapId];
    expect(healMap).toBeDefined();
    expect(isInBounds(healMap, newGame.lastHeal.x, newGame.lastHeal.y)).toBe(true);
    expect(
      isTilePassable(getTileAt(healMap, newGame.lastHeal.x, newGame.lastHeal.y)),
    ).toBe(true);
    expect(canStepTo(healMap, newGame.lastHeal.x, newGame.lastHeal.y, {})).toBe(true);
    expect(
      getWarpAt(healMap, newGame.lastHeal.x, newGame.lastHeal.y, {}),
    ).toBeUndefined();
  });

  it('has valid, passable, non-looping warps across every map', () => {
    for (const map of ALL_MAPS) {
      for (const warp of map.warps) {
        expect(
          isInBounds(map, warp.x, warp.y),
          `${map.id} warp (${warp.x},${warp.y}) out of bounds`,
        ).toBe(true);
        const warpTile = getTileAt(map, warp.x, warp.y);
        expect(
          isTilePassable(
            warpTile,
            isWaterTile(warpTile) ? { canSurf: true } : undefined,
          ),
          `${map.id} warp (${warp.x},${warp.y}) sits on impassable tile`,
        ).toBe(true);

        const targetMap = MAPS_BY_ID[warp.targetMapId];
        expect(
          targetMap,
          `${map.id} warp targetMapId '${warp.targetMapId}' missing`,
        ).toBeDefined();
        expect(
          isInBounds(targetMap, warp.targetX, warp.targetY),
          `${map.id} -> ${warp.targetMapId} (${warp.targetX},${warp.targetY}) out of bounds`,
        ).toBe(true);
        const targetTile = getTileAt(targetMap, warp.targetX, warp.targetY);
        expect(
          isTilePassable(
            targetTile,
            isWaterTile(targetTile)
              ? { direction: warp.targetFacing, canSurf: true }
              : warp.targetFacing,
          ),
          `${map.id} -> ${warp.targetMapId} (${warp.targetX},${warp.targetY}) not passable`,
        ).toBe(true);
        expect(
          getWarpAt(targetMap, warp.targetX, warp.targetY, {}),
          `${map.id} -> ${warp.targetMapId} (${warp.targetX},${warp.targetY}) lands directly on a return warp`,
        ).toBeUndefined();
      }
    }
  });

  it('validates all NPCs, item balls, signs, triggers, scripts, and trainers', () => {
    for (const map of ALL_MAPS) {
      for (const npc of map.npcs) {
        expect(
          isInBounds(map, npc.x, npc.y),
          `${map.id} NPC ${npc.id} out of bounds`,
        ).toBe(true);
        if (npc.scriptId) {
          expect(
            SCRIPTS_BY_ID[npc.scriptId],
            `${map.id} NPC ${npc.id} missing script ${npc.scriptId}`,
          ).toBeDefined();
        }
        if (npc.shopItems) {
          for (const itemId of npc.shopItems) {
            expect(
              KNOWN_ITEM_IDS.has(itemId),
              `${map.id} NPC ${npc.id} unknown shop item ${itemId}`,
            ).toBe(true);
          }
        }
        if (npc.trainerConfig) {
          expect(
            TRAINERS_BY_ID[npc.trainerConfig.trainerId],
            `${map.id} NPC ${npc.id} trainer missing in TRAINERS_BY_ID`,
          ).toBeDefined();
        }
      }

      for (const ball of map.itemBalls) {
        expect(isInBounds(map, ball.x, ball.y)).toBe(true);
        expect(
          isTilePassable(getTileAt(map, ball.x, ball.y)),
          `${map.id} itemBall ${ball.id} on impassable tile`,
        ).toBe(true);
        expect(
          KNOWN_ITEM_IDS.has(ball.itemId),
          `${map.id} itemBall ${ball.id} unknown item ${ball.itemId}`,
        ).toBe(true);
      }

      for (const sign of map.signs ?? []) {
        expect(isInBounds(map, sign.x, sign.y)).toBe(true);
      }

      for (const trigger of map.triggers ?? []) {
        expect(isInBounds(map, trigger.x, trigger.y)).toBe(true);
        expect(
          isInBounds(
            map,
            trigger.x + (trigger.width ?? 1) - 1,
            trigger.y + (trigger.height ?? 1) - 1,
          ),
        ).toBe(true);
        expect(
          SCRIPTS_BY_ID[trigger.scriptId],
          `${map.id} trigger ${trigger.id} missing script ${trigger.scriptId}`,
        ).toBeDefined();
      }

      // Check wild encounters species validity & positive weights
      if (map.encounters) {
        const pools = [
          map.encounters.land,
          map.encounters.surf,
          map.encounters.oldRod,
          map.encounters.goodRod,
          map.encounters.superRod,
          map.encounters.rockSmash,
        ];
        for (const pool of pools) {
          if (!pool) continue;
          for (const entry of pool) {
            expect(
              KNOWN_SPECIES_IDS.has(entry.speciesId),
              `${map.id} encounter unknown species ${entry.speciesId}`,
            ).toBe(true);
            expect(entry.weight).toBeGreaterThan(0);
            expect(entry.maxLevel).toBeGreaterThanOrEqual(entry.minLevel);
          }
        }
      }
    }

    // Verify TRAINERS_BY_ID species & held items
    for (const trainer of Object.values(TRAINERS_BY_ID)) {
      expect(trainer.party.length).toBeGreaterThan(0);
      for (const mon of trainer.party) {
        expect(
          KNOWN_SPECIES_IDS.has(mon.speciesId),
          `Trainer ${trainer.trainerId} unknown species ${mon.speciesId}`,
        ).toBe(true);
        for (const moveId of mon.moves ?? []) {
          expect(
            MOVES_BY_ID[moveId],
            `Trainer ${trainer.trainerId} (${mon.speciesId}) unknown move ${moveId}`,
          ).toBeDefined();
        }
        if (mon.heldItemId) {
          expect(KNOWN_ITEM_IDS.has(mon.heldItemId)).toBe(true);
        }
      }
      if (trainer.rewardItemId) {
        expect(KNOWN_ITEM_IDS.has(trainer.rewardItemId)).toBe(true);
      }
    }

    // Verify SCRIPTS_BY_ID references
    for (const script of Object.values(SCRIPTS_BY_ID)) {
      const actions = flattenScriptActions(script.actions);
      for (const act of actions) {
        if (act.type === 'give_item' || act.type === 'remove_item') {
          expect(
            KNOWN_ITEM_IDS.has(act.itemId),
            `Script ${script.id} unknown item ${act.itemId}`,
          ).toBe(true);
        }
        if (act.type === 'open_shop') {
          for (const itemId of act.items) {
            expect(
              KNOWN_ITEM_IDS.has(itemId),
              `Script ${script.id} shop unknown item ${itemId}`,
            ).toBe(true);
          }
        }
        if (act.type === 'warp') {
          const targetMap = MAPS_BY_ID[act.mapId];
          expect(targetMap, `Script ${script.id} warp map ${act.mapId}`).toBeDefined();
          expect(
            isTilePassable(getTileAt(targetMap, act.x, act.y), act.facing),
            `Script ${script.id} warp target ${act.mapId} (${act.x},${act.y}) not passable`,
          ).toBe(true);
        }
        if (act.type === 'start_battle') {
          if (act.config.trainerId && !/^rival_[1-4]$/.test(act.config.trainerId)) {
            expect(
              TRAINERS_BY_ID[act.config.trainerId],
              `Script ${script.id} trainer ${act.config.trainerId}`,
            ).toBeDefined();
          }
          if (act.config.wildSpeciesId) {
            expect(
              KNOWN_SPECIES_IDS.has(act.config.wildSpeciesId),
              `Script ${script.id} wild species ${act.config.wildSpeciesId}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it('reaches EVERY map in MAPS_BY_ID via BFS through warps from littleroot_player_house_2f', () => {
    const visited = new Set<string>(['littleroot_player_house_2f']);
    const queue: string[] = ['littleroot_player_house_2f'];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const map = MAPS_BY_ID[currentId];
      for (const warp of map.warps) {
        if (!visited.has(warp.targetMapId)) {
          visited.add(warp.targetMapId);
          queue.push(warp.targetMapId);
        }
      }
      for (const dive of map.diveSpots ?? []) {
        if (!visited.has(dive.targetMapId)) {
          visited.add(dive.targetMapId);
          queue.push(dive.targetMapId);
        }
      }
      for (const pad of map.warpPads ?? []) {
        if (pad.targetMapId && !visited.has(pad.targetMapId)) {
          visited.add(pad.targetMapId);
          queue.push(pad.targetMapId);
        }
      }
    }

    const unreachable = ALL_MAPS.map((m) => m.id).filter((id) => !visited.has(id));
    expect(unreachable).toEqual([]);
  });

  it('verifies internal tile walkability from entry points to all warps within each map', () => {
    const entryPointsByMap = new Map<string, { x: number; y: number }[]>();
    entryPointsByMap.set('littleroot_player_house_2f', [{ x: 3, y: 4 }]);
    for (const map of ALL_MAPS) {
      for (const warp of map.warps) {
        const list = entryPointsByMap.get(warp.targetMapId) ?? [];
        list.push({ x: warp.targetX, y: warp.targetY });
        entryPointsByMap.set(warp.targetMapId, list);
      }
      for (const dive of map.diveSpots ?? []) {
        const list = entryPointsByMap.get(dive.targetMapId) ?? [];
        list.push({ x: dive.targetX, y: dive.targetY });
        entryPointsByMap.set(dive.targetMapId, list);
      }
      for (const pad of map.warpPads ?? []) {
        const targetId = pad.targetMapId ?? map.id;
        const list = entryPointsByMap.get(targetId) ?? [];
        list.push({ x: pad.targetX, y: pad.targetY });
        entryPointsByMap.set(targetId, list);
      }
    }

    const dirs: Direction[] = ['up', 'down', 'left', 'right'];
    const deltas: Record<Direction, [number, number]> = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };

    for (const map of ALL_MAPS) {
      const starts = entryPointsByMap.get(map.id) ?? [];
      expect(starts.length, `${map.id} has no entry points`).toBeGreaterThan(0);

      const seen = new Set<string>();
      const q: [number, number][] = [];
      for (const s of starts) {
        const key = `${s.x},${s.y}`;
        if (!seen.has(key)) {
          seen.add(key);
          q.push([s.x, s.y]);
        }
      }
      while (q.length > 0) {
        const [cx, cy] = q.shift()!;
        for (const d of dirs) {
          const [dx, dy] = deltas[d];
          const nx = cx + dx;
          const ny = cy + dy;
          const key = `${nx},${ny}`;
          if (seen.has(key)) continue;
          const tile = getTileAt(map, nx, ny);
          if (
            isTilePassable(tile, {
              direction: d,
              canCut: true,
              canRockSmash: true,
              canSurf: true,
              canStrength: true,
              canWaterfall: true,
              canPassElectricBarrier: map.gymPuzzle === 'mauville_switches',
              canPassGate: map.gymPuzzle === 'fortree_gates',
            })
          ) {
            seen.add(key);
            q.push([nx, ny]);
          }
        }
      }

      if (map.gymPuzzle === 'mauville_switches') {
        const preSwitch = new Set<string>();
        const sq: [number, number][] = starts.map((s) => [s.x, s.y]);
        for (const [sx, sy] of sq) preSwitch.add(`${sx},${sy}`);
        while (sq.length > 0) {
          const [cx, cy] = sq.shift()!;
          for (const d of dirs) {
            const [dx, dy] = deltas[d];
            const nx = cx + dx;
            const ny = cy + dy;
            const key = `${nx},${ny}`;
            if (preSwitch.has(key)) continue;
            const tile = getTileAt(map, nx, ny);
            if (isTilePassable(tile, { direction: d, canPassElectricBarrier: false })) {
              preSwitch.add(key);
              sq.push([nx, ny]);
            }
          }
        }
        const hasReachableSwitch = map.tiles.some((row, y) =>
          row.some((t, x) => t === 'switch_pad' && preSwitch.has(`${x},${y}`)),
        );
        expect(hasReachableSwitch, `${map.id} must have a reachable switch_pad before electric barriers`).toBe(true);
      }

      for (const warp of map.warps) {
        expect(
          seen.has(`${warp.x},${warp.y}`),
          `${map.id} warp (${warp.x},${warp.y}) -> ${warp.targetMapId} is not walkable from map entries`,
        ).toBe(true);
      }

      for (const npc of map.npcs) {
        const adj = dirs.some((d) => {
          const [dx, dy] = deltas[d];
          return seen.has(`${npc.x + dx},${npc.y + dy}`);
        });
        expect(
          adj || seen.has(`${npc.x},${npc.y}`),
          `${map.id} NPC ${npc.id} at (${npc.x},${npc.y}) is unreachable`,
        ).toBe(true);
      }

      for (const ball of map.itemBalls) {
        const adj = dirs.some((d) => {
          const [dx, dy] = deltas[d];
          return seen.has(`${ball.x + dx},${ball.y + dy}`);
        });
        expect(
          adj,
          `${map.id} itemBall ${ball.id} at (${ball.x},${ball.y}) is unreachable`,
        ).toBe(true);
      }

      for (const trigger of map.triggers ?? []) {
        expect(
          seen.has(`${trigger.x},${trigger.y}`),
          `${map.id} trigger ${trigger.id} at (${trigger.x},${trigger.y}) is unreachable`,
        ).toBe(true);
      }
    }
  });

  it('verifies Emerald-specific progression details (Birch Zigzagoon Lv.2, Roxanne, Brawly, Wattson, Rivals, Rayquaza)', () => {
    const r101 = MAPS_BY_ID.route_101;
    const r101Trigger = getTriggerAt(r101, 9, 16, {});
    expect(r101Trigger?.scriptId).toBe('script_birch_rescue');

    // Regression: entering route_101 from littleroot_town cannot reach any tall grass
    // before crossing trigger_birch_rescue.
    const seenBeforeBirch = new Set<string>(['9,18', '10,18']);
    const q: [number, number][] = [
      [9, 18],
      [10, 18],
    ];
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      expect(getTileAt(r101, cx, cy)).not.toBe('tall_grass');
      expect(getTileAt(r101, cx, cy)).not.toBe('long_grass');
      for (const [dir, dx, dy] of [
        ['up', 0, -1],
        ['down', 0, 1],
        ['left', -1, 0],
        ['right', 1, 0],
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        const key = `${nx},${ny}`;
        if (seenBeforeBirch.has(key)) continue;
        if (!isTilePassable(getTileAt(r101, nx, ny), dir)) continue;
        if (getTriggerAt(r101, nx, ny, {})?.scriptId === 'script_birch_rescue') continue;
        seenBeforeBirch.add(key);
        q.push([nx, ny]);
      }
    }

    // Regression: Wattson Voltorb uses 'selfdestruct' (matching src/data/moves.ts)
    expect(TRAINERS_BY_ID.leader_wattson.party[0].moves).toContain('selfdestruct');
    for (const trainer of Object.values(TRAINERS_BY_ID)) {
      for (const mon of trainer.party) {
        expect(mon.moves ?? []).not.toContain('self_destruct');
      }
    }

    const rival1T = getRivalTrainerForStarter(1, 'treecko');
    expect(rival1T.party[0]).toMatchObject({ speciesId: 'torchic', level: 5 });
    const rival1F = getRivalTrainerForStarter(1, 'torchic');
    expect(rival1F.party[0]).toMatchObject({ speciesId: 'mudkip', level: 5 });
    const rival1W = getRivalTrainerForStarter(1, 'mudkip');
    expect(rival1W.party[0]).toMatchObject({ speciesId: 'treecko', level: 5 });

    const rival2T = getRivalTrainerForStarter(2, 'treecko');
    expect(rival2T.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'wingull:18',
      'lombre:18',
      'combusken:20',
    ]);
    const rival2F = getRivalTrainerForStarter(2, 'torchic');
    expect(rival2F.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'lombre:18',
      'slugma:18',
      'marshtomp:20',
    ]);
    const rival2W = getRivalTrainerForStarter(2, 'mudkip');
    expect(rival2W.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'slugma:18',
      'wingull:18',
      'grovyle:20',
    ]);

    expect(TRAINERS_BY_ID.leader_roxanne.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'geodude:12',
      'geodude:12',
      'nosepass:15',
    ]);
    expect(TRAINERS_BY_ID.leader_brawly.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'machop:16',
      'meditite:16',
      'makuhita:19',
    ]);
    expect(TRAINERS_BY_ID.leader_wattson.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'voltorb:20',
      'electrike:20',
      'magneton:22',
      'manectric:24',
    ]);
    expect(TRAINERS_BY_ID.leader_flannery.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'numel:24',
      'slugma:24',
      'camerupt:26',
      'torkoal:29',
    ]);
    expect(TRAINERS_BY_ID.leader_flannery.rewardBadge).toBe('heat');
    expect(TRAINERS_BY_ID.leader_flannery.rewardItemId).toBe('tm50_overheat');
    expect(TRAINERS_BY_ID.leader_flannery.spriteKey).toBe('flannery');
    expect(
      MAPS_BY_ID.lavaridge_gym.npcs.find((n) => n.id === 'lavaridge_flannery')?.spriteKey,
    ).toBe('flannery');
    expect(MAPS_BY_ID.route_111.bgmKey).toBe('route_111');
    expect(MAPS_BY_ID.route_112.bgmKey).toBe('route_112');
    expect(MAPS_BY_ID.lavaridge_town.bgmKey).toBe('lavaridge');

    const flanneryActions = flattenScriptActions(SCRIPTS_BY_ID.script_flannery_gym.actions);
    expect(
      flanneryActions.some((action) => action.type === 'award_badge' && action.badge === 'heat'),
    ).toBe(true);
    expect(
      flanneryActions.some(
        (action) => action.type === 'give_item' && action.itemId === 'tm50_overheat',
      ),
    ).toBe(true);

    const hotSpringActions = flattenScriptActions(SCRIPTS_BY_ID.script_lavaridge_hot_spring.actions);
    expect(hotSpringActions.some((action) => action.type === 'heal_party')).toBe(true);

    const herbShopActions = flattenScriptActions(SCRIPTS_BY_ID.script_lavaridge_herb_shop.actions);
    expect(
      herbShopActions.some(
        (action) =>
          action.type === 'open_shop' &&
          action.items.includes('energy_root') &&
          action.items.includes('revival_herb'),
      ),
    ).toBe(true);

    const eggActions = flattenScriptActions(SCRIPTS_BY_ID.script_lavaridge_wynaut_egg.actions);
    expect(
      eggActions.some(
        (action) => action.type === 'give_pokemon' && action.speciesId === 'wynaut' && action.isEgg === true,
      ),
    ).toBe(true);
    expect(
      eggActions.some((action) => action.type === 'set_flag' && action.flag === 'got_wynaut_egg'),
    ).toBe(true);

    const cozmoActions = flattenScriptActions(SCRIPTS_BY_ID.script_fallarbor_cozmo.actions);
    expect(
      cozmoActions.some((action) => action.type === 'set_flag' && action.flag === 'cozmo_met'),
    ).toBe(true);
    // Sequence-break check: top-level check_flag must inspect mt_chimney_cleared before cozmo_met
    expect(SCRIPTS_BY_ID.script_fallarbor_cozmo.actions[0]).toMatchObject({
      type: 'check_flag',
      flag: 'mt_chimney_cleared',
    });
    expect(MAPS_BY_ID.mt_chimney.mapType).toBe('cave');
    expect(MAPS_BY_ID.route_113.warps.some((w) => w.targetMapId === 'fallarbor_town')).toBe(true);
    expect(
      MAPS_BY_ID.fallarbor_town.warps.some((w) => w.targetMapId === 'meteor_falls_entrance'),
    ).toBe(true);

    // C11 Mt. Chimney & C12 Jagged Pass story, trainers, warps, and bidirectional traversal
    expect(MAPS_BY_ID.route_112.warps.some((w) => w.targetMapId === 'mt_chimney')).toBe(true);
    expect(MAPS_BY_ID.mt_chimney.warps.some((w) => w.targetMapId === 'route_112')).toBe(true);
    expect(MAPS_BY_ID.mt_chimney.warps.some((w) => w.targetMapId === 'jagged_pass')).toBe(true);
    expect(MAPS_BY_ID.jagged_pass.warps.some((w) => w.targetMapId === 'mt_chimney')).toBe(true);
    expect(MAPS_BY_ID.jagged_pass.warps.some((w) => w.targetMapId === 'lavaridge_town')).toBe(true);
    expect(MAPS_BY_ID.lavaridge_town.warps.some((w) => w.targetMapId === 'jagged_pass')).toBe(true);

    expect(TRAINERS_BY_ID.magma_admin_tabitha.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'mightyena:22',
      'numel:22',
      'camerupt:24',
    ]);
    const chimneyActions = flattenScriptActions(SCRIPTS_BY_ID.script_mt_chimney_magma.actions);
    expect(
      chimneyActions.some(
        (action) => action.type === 'start_battle' && action.config.trainerId === 'magma_admin_tabitha',
      ),
    ).toBe(true);
    expect(
      chimneyActions.some((action) => action.type === 'set_flag' && action.flag === 'mt_chimney_cleared'),
    ).toBe(true);

    // Jagged Pass must be traversable in BOTH directions (southbound from Mt. Chimney AND northbound from Lavaridge)
    const jp = MAPS_BY_ID.jagged_pass;
    const jpDirs: Direction[] = ['up', 'down', 'left', 'right'];
    const jpDeltas: Record<Direction, [number, number]> = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };
    const canTraverse = (start: [number, number], goal: [number, number]): boolean => {
      const visited = new Set<string>([`${start[0]},${start[1]}`]);
      const queue: [number, number][] = [start];
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        if (cx === goal[0] && cy === goal[1]) return true;
        for (const d of jpDirs) {
          const [dx, dy] = jpDeltas[d];
          const nx = cx + dx;
          const ny = cy + dy;
          const k = `${nx},${ny}`;
          if (visited.has(k)) continue;
          if (isTilePassable(getTileAt(jp, nx, ny), d)) {
            visited.add(k);
            queue.push([nx, ny]);
          }
        }
      }
      return false;
    };
    expect(canTraverse([9, 1], [9, 23])).toBe(true); // North -> South
    expect(canTraverse([9, 22], [9, 0])).toBe(true); // South -> North

    // Every outdoor/cave sign on the new Phase 1/2 maps must sit on a visible 'sign' tile
    for (const mapId of [
      'route_111',
      'route_112',
      'lavaridge_town',
      'route_113',
      'fallarbor_town',
      'meteor_falls_entrance',
      'mt_chimney',
      'jagged_pass',
      'route_105',
      'route_106',
      'route_107',
      'route_108',
      'route_109',
    ] as const) {
      const m = MAPS_BY_ID[mapId];
      for (const sign of m.signs ?? []) {
        if (sign.kind === 'sign') {
          expect(getTileAt(m, sign.x, sign.y)).toBe('sign');
        }
      }
    }

    // Sea routes 105–109 loop connects Dewford Town <-> Slateport City reciprocally
    const seaLoop = [
      ['dewford_town', 'route_105'],
      ['route_105', 'route_106'],
      ['route_106', 'route_107'],
      ['route_107', 'route_108'],
      ['route_108', 'route_109'],
      ['route_109', 'slateport_city'],
    ] as const;
    for (const [a, b] of seaLoop) {
      expect(MAPS_BY_ID[a].warps.some((w) => w.targetMapId === b)).toBe(true);
      expect(MAPS_BY_ID[b].warps.some((w) => w.targetMapId === a)).toBe(true);
    }

    // Norman Gym 5 & Surf HM script wiring
    const norman = TRAINERS_BY_ID.leader_norman;
    expect(norman.rewardBadge).toBe('balance');
    expect(norman.rewardItemId).toBe('tm42_facade');
    expect(norman.spriteKey).toBe('norman');
    expect(norman.party.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'spinda:27',
      'vigoroth:27',
      'linoone:29',
      'slaking:31',
    ]);
    expect(MAPS_BY_ID.petalburg_gym.npcs.find((n) => n.id === 'petalburg_norman')?.spriteKey).toBe('norman');
    const normanActs = flattenScriptActions(SCRIPTS_BY_ID.script_norman_gym.actions);
    expect(normanActs.some((a) => a.type === 'award_badge' && a.badge === 'balance')).toBe(true);
    expect(normanActs.some((a) => a.type === 'give_item' && a.itemId === 'tm42_facade')).toBe(true);
    const surfActs = flattenScriptActions(SCRIPTS_BY_ID.script_petalburg_surf.actions);
    expect(surfActs.some((a) => a.type === 'give_item' && a.itemId === 'hm03_surf')).toBe(true);

    // Late Hoenn C17–C24 Gym Leaders, Rival #3, Elite Four, Champion & Hall of Fame
    expect(getRivalTrainerForStarter(3, 'treecko').trainerId).toBe('rival_3_treecko');
    expect(TRAINERS_BY_ID.leader_winona.rewardBadge).toBe('feather');
    expect(TRAINERS_BY_ID.leader_winona.rewardItemId).toBe('tm40_aerial_ace');
    expect(TRAINERS_BY_ID.leader_tate_liza.isDoubleBattle).toBe(true);
    expect(TRAINERS_BY_ID.leader_tate_liza.rewardBadge).toBe('mind');
    expect(TRAINERS_BY_ID.leader_tate_liza.rewardItemId).toBe('tm04_calm_mind');
    expect(TRAINERS_BY_ID.leader_juan.rewardBadge).toBe('rain');
    expect(TRAINERS_BY_ID.leader_juan.rewardItemId).toBe('tm03_water_pulse');
    expect(TRAINERS_BY_ID.leader_juan.party.map((p) => p.speciesId)).toEqual([
      'luvdisc', 'whiscash', 'sealeo', 'crawdaunt', 'kingdra',
    ]);
    expect(TRAINERS_BY_ID.e4_sidney.party).toHaveLength(5);
    expect(TRAINERS_BY_ID.e4_phoebe.party).toHaveLength(5);
    expect(TRAINERS_BY_ID.e4_glacia.party).toHaveLength(5);
    expect(TRAINERS_BY_ID.e4_drake.party).toHaveLength(5);
    expect(TRAINERS_BY_ID.champion_wallace.party).toHaveLength(6);
    expect(
      flattenScriptActions(SCRIPTS_BY_ID.script_hall_of_fame.actions).some(
        (a) => a.type === 'hall_of_fame',
      ),
    ).toBe(true);
    expect(isStrengthBoulder('boulder')).toBe(true);
    expect(isTilePassable('boulder')).toBe(false);
    expect(isTilePassable('boulder', { canStrength: true })).toBe(true);
  });

  it('verifies collision, ledge, HM tile, flag visibility, sight, and encounter helpers', () => {
    const r101 = MAPS_BY_ID.route_101;
    expect(getTileAt(r101, -1, 0)).toBeNull();
    expect(getTileAt(r101, 9, 5)).toBe('path');
    expect(getTileAt(r101, 3, 5)).toBe('ledge_down');
    expect(getLedgeDirection('ledge_down')).toBe('down');
    expect(getLedgeDirection('ledge_left')).toBe('left');
    expect(getLedgeDirection('ledge_right')).toBe('right');
    expect(getLedgeDirection('ground')).toBeNull();

    expect(isTilePassable('ledge_down', 'down')).toBe(true);
    expect(isTilePassable('ledge_down', 'up')).toBe(false);
    expect(isTilePassable('ledge_down')).toBe(false);
    expect(isTilePassable('water')).toBe(false);
    expect(isTilePassable('water', { canSurf: true })).toBe(true);
    expect(isCutTree('cut_tree')).toBe(true);
    expect(isTilePassable('cut_tree')).toBe(false);
    expect(isTilePassable('cut_tree', { canCut: true })).toBe(true);
    expect(isRockSmash('rock_smash')).toBe(true);
    expect(isTilePassable('rock_smash')).toBe(false);
    expect(isTilePassable('rock_smash', { canRockSmash: true })).toBe(true);

    // Flag-gated NPCs and item balls
    expect(getActiveNpcs(r101, {}).some((n) => n.id === 'route_101_birch')).toBe(true);
    expect(
      getActiveNpcs(r101, { rescued_birch: true }).some(
        (n) => n.id === 'route_101_birch',
      ),
    ).toBe(false);

    const r103 = MAPS_BY_ID.route_103;
    expect(getActiveItemBalls(r103, {})).toHaveLength(1);
    expect(getActiveItemBalls(r103, { item_r103_potion: true })).toHaveLength(0);

    // Signs & warps
    expect(getSignAt(MAPS_BY_ID.littleroot_town, 7, 15)?.text[0]).toContain(
      'LITTLEROOT TOWN',
    );
    expect(
      getWarpAt(MAPS_BY_ID.route_104, 6, 29, {}),
    ).toBeUndefined();
    expect(
      getWarpAt(MAPS_BY_ID.route_104, 6, 29, { rescued_peeko: true })?.targetMapId,
    ).toBe('dewford_town');

    // Trainer line-of-sight
    const r102 = MAPS_BY_ID.route_102;
    const hit = getTrainerSightHit(r102, 22, 8, {}, []);
    expect(hit?.trainer.trainerId).toBe('r102_youngster_calvin');
    expect(hit?.distance).toBe(2);
    expect(
      getTrainerSightHit(r102, 22, 8, {}, ['r102_youngster_calvin']),
    ).toBeNull();

    // Deterministic wild encounter rolling
    const rngA = createSeededRng(12345);
    const rngB = createSeededRng(12345);
    const encA = rollWildEncounter(r101.encounters, 'land', rngA);
    const encB = rollWildEncounter(r101.encounters, 'land', rngB);
    expect(encA).toEqual(encB);
    expect(encA).not.toBeNull();
    expect(['poochyena', 'zigzagoon', 'wurmple']).toContain(encA!.speciesId);
    expect(encA!.level).toBeGreaterThanOrEqual(2);
    expect(encA!.level).toBeLessThanOrEqual(3);
    expect(rollWildEncounter(undefined, 'land', rngA)).toBeNull();
    expect(rollWildEncounter(r101.encounters, 'surf', rngA)).toBeNull();

    // Dummy usage check on MapData type
    const sampleMap: MapData = r101;
    expect(sampleMap.id).toBe('route_101');
  });

  it('hardens C17-C24 signs, HM04 Strength availability, trainer move validity, and Tabitha sprite', () => {
    // 1. All signs across C17-C24 maps sit on 'sign' tiles
    const lateMapIds = [
      'route_118', 'route_119', 'fortree_city', 'fortree_gym',
      'route_120', 'route_121', 'mossdeep_city', 'mossdeep_space_center', 'mossdeep_gym',
      'route_122', 'route_123', 'route_124', 'sootopolis_city', 'sootopolis_gym',
      'ever_grande_city', 'victory_road', 'pokemon_league_lobby',
    ];
    for (const id of lateMapIds) {
      const map = MAPS_BY_ID[id];
      expect(map).toBeDefined();
      for (const s of map.signs ?? []) {
        expect(getTileAt(map, s.x, s.y)).toBe('sign');
      }
    }

    // 2. HM04 Strength is obtainable via scripts and Victory Road uses boulder tiles
    expect(JSON.stringify(SCRIPTS_BY_ID.script_rusturf_strength)).toContain('hm04_strength');
    expect(JSON.stringify(SCRIPTS_BY_ID.script_ever_grande_guide)).toContain('hm04_strength');
    expect(
      MAPS_BY_ID.victory_road.tiles.some((row) => row.some((t) => isStrengthBoulder(t))),
    ).toBe(true);

    // 3. Tabitha uses magma_admin spriteKey on both Space Center NPC and TrainerConfig
    const tabithaNpc = MAPS_BY_ID.mossdeep_space_center.npcs.find((n) => n.id === 'space_center_tabitha');
    expect(tabithaNpc?.spriteKey).toBe('magma_admin');
    expect(TRAINERS_BY_ID.space_center_tabitha.spriteKey).toBe('magma_admin');

    // 4. Every trainer move in TRAINERS_BY_ID resolves in MOVES_BY_ID
    for (const trainer of Object.values(TRAINERS_BY_ID)) {
      for (const mon of trainer.party) {
        for (const moveId of mon.moves ?? []) {
          expect(MOVES_BY_ID[moveId], `${trainer.trainerId}:${mon.speciesId}:${moveId}`).toBeDefined();
        }
      }
    }

    // 5. Wave 15: Regi chambers, Birth Island, hidden items, and full Hoenn Fly coverage
    expect(MAPS_BY_ID.desert_ruins).toBeDefined();
    expect(MAPS_BY_ID.island_cave).toBeDefined();
    expect(MAPS_BY_ID.ancient_tomb).toBeDefined();
    expect(MAPS_BY_ID.birth_island).toBeDefined();
    const hiddenItems = ALL_MAPS.flatMap((m) => m.itemBalls.filter((b) => b.hidden));
    expect(hiddenItems.length).toBeGreaterThanOrEqual(10);
    for (const flyMapId of [
      'littleroot_town',
      'oldale_town',
      'petalburg_city',
      'rustboro_city',
      'dewford_town',
      'slateport_city',
      'mauville_city',
      'verdanturf_town',
      'fallarbor_town',
      'lavaridge_town',
      'fortree_city',
      'lilycove_city',
      'mossdeep_city',
      'sootopolis_city',
      'pacifidlog_town',
      'ever_grande_city',
      'battle_frontier',
    ]) {
      expect(MAPS_BY_ID[flyMapId]?.canFly, `${flyMapId}.canFly`).toBe(true);
    }
  });
});
