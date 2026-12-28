import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PREVIEW_PORT = 4177;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`;
const SHOT_DIR = path.join(os.tmpdir(), 'emerald_campaign_ext_shots');

// mapGroup, mapNum from pokeemerald/include/constants/map_groups.h.
const MAP = {
  lab: [1, 4],
  littleroot: [0, 9],
  route101: [0, 16],
  oldale: [0, 10],
  oldaleCenter: [2, 2],
  route103: [0, 18],
  route102: [0, 17],
  petalburg: [0, 0],
  petalburgCenter: [8, 4],
  gym: [8, 1],
  route104: [0, 19],
  woods: [24, 11],
  rustboro: [0, 3],
  rustboroCenter: [11, 5],
  rustboroGym: [11, 3],
};

const resumeFlagIdx = process.argv.indexOf('--resume');
const RESUME_SAVE_PATH = resumeFlagIdx >= 0 ? process.argv[resumeFlagIdx + 1] : null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Installed in Chrome. Only exported getters and read-only memory views observe
// game state. All progression runs through host button and frame input.
function installCampaign(map) {
  const host = window.__EMERALD_WASM__;
  const e = window.pokeemerald.instance.exports;
  const border = 7;
  const directions = { up: [0, -1], left: [-1, 0], right: [1, 0], down: [0, 1] };
  const ledges = { right: 0x38, left: 0x39, up: 0x3a, down: 0x3b };
  const arrowWarps = { 0x62: 'right', 0x63: 'left', 0x64: 'up', 0x65: 'down' };
  const flags = {
    adventureStarted: 0x74,
    defeatedRivalRoute103: 0x82,
    runningShoes: 0x112,
    rivalLeftForRoute103: 0x12d,
    hideRoute103Rival: 0x2d3,
    hidePetalburgWally: 0x2d6,
    pokedex: 0x861,
    pokedexFromBirch: 0x8e4,
  };
  const battleOutcomes = { 1: 'won', 2: 'lost', 4: 'ran', 6: 'wild_fled', 7: 'caught' };
  const stats = { stepsTaken: 0, cutscenesCleared: 0, battles: [] };
  const battleShots = [];
  const state = () => host.getState();
  const addr = (name) => Number(e[name].value);
  const memory = () => new DataView(e.memory.buffer);
  const u8 = (offset) => memory().getUint8(offset);
  const s16 = (offset) => memory().getInt16(offset, true);
  const u32 = (offset) => memory().getUint32(offset, true);
  const inBattle = () => (u8(addr('gMain') + 0x439) & 2) !== 0;
  const locked = () => Boolean(e.ArePlayerFieldControlsLocked() || e.ScriptContext_IsEnabled());
  const at = (target, s = state()) => s.mapGroup === target[0] && s.mapNum === target[1];
  const grass = (behavior) => [2, 3, 9, 0x24].includes(behavior);
  const door = (behavior) => behavior === 8 || (behavior >= 0x60 && behavior <= 0x6e);
  const flag = (name) => Boolean(e.FlagGet(flags[name]));
  const party = () => {
    const mon = addr('gPlayerParty');
    return {
      level: e.GetMonData2(mon, 56),
      hp: e.GetMonData2(mon, 57),
      maxHP: e.GetMonData2(mon, 58),
    };
  };

  function snapshot() {
    return {
      ...state(),
      facing: e.GetPlayerFacingDirection(),
      fieldLocked: locked(),
      inBattle: inBattle(),
      flags: Object.fromEntries(Object.keys(flags).map((name) => [name, flag(name)])),
      oldaleTownState: e.VarGet(0x4051),
      petalburgCityState: e.VarGet(0x4057),
      petalburgGymState: e.VarGet(0x4085),
      hasFivePokeBalls: Boolean(e.CheckBagHasItem(4, 5)),
      party: party(),
    };
  }

  function tap(button, holdFrames = 2, waitFrames = 24) {
    host.setButton(button, true);
    host.runFrames(holdFrames);
    host.setButton(button, false);
    host.runFrames(waitFrames);
  }

  function settleFade(maxChunks = 12) {
    const fade = addr('gPaletteFade');
    host.runFrames(8);
    for (let i = 0; i < maxChunks && (u8(fade + 7) & 0x80); i++) host.runFrames(10);
  }

  function capture(name) {
    settleFade();
    const cur = state();
    const canvas2d = document.getElementById('game-canvas');
    const canvas3d = document.getElementById('game-canvas-3d');
    host.setViewMode('fp', false);
    const gl = canvas3d?.getContext('webgl2');
    const active3d = Boolean(gl && host.isFirstPersonActive() && !canvas3d.hidden);
    host.renderFrame();
    if (active3d) gl.finish();
    const samples = [];
    for (let i = 0; i < 15; i++) {
      const start = performance.now();
      host.renderFrame();
      if (active3d) gl.finish();
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    const png3d = (active3d ? canvas3d : canvas2d).toDataURL('image/png').split(',')[1];
    host.setViewMode('2d', false);
    host.renderFrame();
    return {
      meta: {
        name, ...cur, facing: e.GetPlayerFacingDirection(),
        weather: u8(addr('gMapHeader') + 0x16),
        mapType: u8(addr('gMapHeader') + 0x17),
        active3d,
        renderMsMedian: Number(samples[7].toFixed(2)),
        renderMsP95: Number(samples[14].toFixed(2)),
      },
      png3d,
      png2d: canvas2d.toDataURL('image/png').split(',')[1],
    };
  }

  function finishBattle({ tryWildVictory = false } = {}) {
    const origin = state();
    const typeFlags = u32(addr('gBattleTypeFlags'));
    const trainer = Boolean(typeFlags & (1 << 3));
    const tutorial = Boolean(typeFlags & (1 << 9));
    const rescue = Boolean(typeFlags & (1 << 4));
    const wild = !trainer && !tutorial && !rescue;
    const log = { mapGroup: origin.mapGroup, mapNum: origin.mapNum, x: origin.x, y: origin.y,
      frame: origin.frame, typeFlags, kind: tutorial ? 'wally' : trainer ? 'trainer' : rescue ? 'rescue' : 'wild' };
    stats.battles.push(log);
    const shotName = wild && at(map.route102, origin) ? 'route_102_wild'
      : trainer && at(map.route103, origin) ? 'route_103_rival_battle' : null;
    // Controller 18 is CHOOSEACTION; 19 is CHOOSEMOVE. Wait for the battle menu before using its D-pad.
    const battleCmd = () => ((u32(addr('gBattleControllerExecFlags')) & 1) !== 0 ? u8(addr('gBattleBufferA')) : -1);
    for (let i = 0; i < 700 && inBattle(); i++) {
      const cmd = battleCmd();
      if (cmd === 18) {
        host.runFrames(20);
        if (shotName && !battleShots.some(({ meta }) => meta.name === shotName)) {
          battleShots.push(capture(shotName));
        }
        if (wild && (!tryWildVictory || party().hp <= 10 || i > 65)) {
          tap('right', 2, 2);
          tap('down', 2, 2);
        }
      } else if (cmd === 19 && i > 120) {
        // Rotate move slots only when a battle runs long (e.g. 0 PP or repeated misses).
        tap(i % 2 === 0 ? 'down' : 'right', 2, 2);
      }
      tap('a', 2, 16);
    }
    if (inBattle()) return 'battle_timeout';
    log.outcomeCode = u8(addr('gBattleOutcome'));
    log.outcome = battleOutcomes[log.outcomeCode] ?? 'other';
    settleFade();
    if (log.outcome === 'lost') return 'battle_lost';
    if (trainer && log.outcome !== 'won') return 'trainer_outcome_not_won';
    return null;
  }

  function resolve(options) {
    let cutscene = false;
    for (let i = 0; i < 360; i++) {
      if (inBattle()) {
        const reason = finishBattle(options);
        if (reason) return reason;
      } else if (locked()) {
        cutscene = true;
        tap('a', 2, 20);
      } else {
        if (cutscene) stats.cutscenesCleared++;
        return null;
      }
    }
    return 'script_or_control_lock_timeout';
  }

  function step(button) {
    const start = state();
    let status = 'blocked';
    host.setButton(button, true);
    for (let i = 0; i < 44; i += 4) {
      host.runFrames(4);
      const cur = state();
      if (!at([start.mapGroup, start.mapNum], cur)) {
        status = 'map_change';
        break;
      }
      if (locked() || inBattle()) {
        status = 'locked';
        break;
      }
      if (cur.objectX !== start.objectX || cur.objectY !== start.objectY) {
        status = 'moved';
        break;
      }
    }
    host.setButton(button, false);
    if (status === 'map_change') settleFade();
    else host.runFrames(status === 'moved' ? 14 : 4);
    stats.stepsTaken++;
    return status;
  }

  function occupiedTiles(playerId) {
    const occupied = new Set();
    const base = addr('gObjectEvents');
    for (let i = 0; i < 16; i++) {
      const obj = base + i * 0x24;
      if (i !== playerId && (u8(obj) & 1) && !(u8(obj + 1) & 0x20)) {
        occupied.add(`${s16(obj + 0x10)},${s16(obj + 0x12)}`);
      }
    }
    return occupied;
  }

  function findStep(start, goal, blocked) {
    const layout = addr('gBackupMapLayout');
    const east = s16(layout) - border - 1;
    const south = s16(layout + 4) - border;
    const inside = (x, y) => x >= border && x < east && y >= border && y < south;
    const isTileGoal = (x, y) => goal.tiles.some(([tx, ty]) => x === tx + border && y === ty + border);
    const isGoal = (x, y, dir) => {
      if (goal.edge) {
        if (dir !== goal.edge) return false;
        if (dir === 'up') return y === border - 1 && x >= border && x < east;
        if (dir === 'down') return y === south && x >= border && x < east;
        return x === (dir === 'left' ? border - 1 : east) && y >= border && y < south;
      }
      if (goal.grass) return inside(x, y) && grass(e.MapGridGetMetatileBehaviorAt(x, y));
      return isTileGoal(x, y);
    };
    if (goal.tiles && isTileGoal(start.objectX, start.objectY)) {
      if (!goal.door) return {};
      // Indoor exits activate on a direction press from the warp tile itself.
      const dir = arrowWarps[e.MapGridGetMetatileBehaviorAt(start.objectX, start.objectY)];
      if (dir) return { dir, key: `${start.objectX},${start.objectY}`, onArrowWarp: true };
    }

    const occupied = occupiedTiles(start.objectEventId);
    const queue = [{ x: start.objectX, y: start.objectY, cost: 0 }];
    const costs = new Map([[`${start.objectX},${start.objectY}`, 0]]);
    // Weighted breadth-first search prioritizes paved paths and replans around NPCs.
    while (queue.length) {
      let min = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[min].cost) min = i;
      const cur = queue.splice(min, 1)[0];
      if (cur.cost !== costs.get(`${cur.x},${cur.y}`)) continue;
      if (cur.done) return cur.first;
      for (const [dir, [dx, dy]] of Object.entries(directions)) {
        let x = cur.x + dx;
        let y = cur.y + dy;
        let behavior = e.MapGridGetMetatileBehaviorAt(x, y);
        if (behavior === ledges[dir] && inside(x, y)) {
          x += dx;
          y += dy;
          behavior = e.MapGridGetMetatileBehaviorAt(x, y);
        }
        const done = isGoal(x, y, dir);
        const key = `${x},${y}`;
        if ((!inside(x, y) && !done) || occupied.has(key) || blocked.has(key)) continue;
        const opensDoor = done && goal.door;
        if (e.MapGridGetCollisionAt(x, y) !== 0 && !(opensDoor && door(behavior))) continue;
        if (behavior >= 0x10 && behavior <= 0x15) continue;
        if ((behavior >= 0x30 && behavior <= 0x3f) || (door(behavior) && !opensDoor)) continue;
        const cost = cur.cost + (grass(behavior) && !goal.grass ? 18 : 1);
        if (cost >= (costs.get(key) ?? Infinity)) continue;
        costs.set(key, cost);
        queue.push({ x, y, cost, done, first: cur.first ?? { dir, key } });
      }
    }
    return null;
  }

  function navigate(target, goal, limit = 180) {
    const start = state();
    const origin = [start.mapGroup, start.mapNum];
    const blocked = new Set();
    let retries = 0;
    for (let i = 0; i < limit; i++) {
      const reason = resolve();
      if (reason) return reason;
      const cur = state();
      if (target && at(target, cur)) return null;
      if (!at(origin, cur)) return 'unexpected_map_transition';
      const next = findStep(cur, goal, blocked);
      if (!next) {
        if (retries++ >= 4) return 'no_path_found';
        blocked.clear();
        host.runFrames(44);
        continue;
      }
      if (!next.dir) return null;
      if (step(next.dir) === 'blocked') {
        if (next.onArrowWarp) return 'directional_warp_blocked';
        blocked.add(next.key);
      }
      else if (stats.stepsTaken % 8 === 0) blocked.clear();
    }
    return 'navigation_budget_exhausted';
  }

  function interact(x, y) {
    const tiles = Object.values(directions).map(([dx, dy]) => [x - dx, y - dy]);
    const reason = navigate(null, { tiles });
    if (reason) return reason;
    const cur = state();
    const dir = Object.keys(directions).find((key) => {
      const [dx, dy] = directions[key];
      return cur.objectX + dx === x + border && cur.objectY + dy === y + border;
    });
    if (!dir) return 'npc_out_of_reach';
    tap(dir, 2, 10);
    tap('a', 2, 16);
    return resolve();
  }

  function healAtCenter(centerMap, doorTiles, exitMap, exitTiles) {
    if (party().hp >= party().maxHP) return null;
    // All standard Hoenn Pokemon Centers place Nurse Joy at (7, 2) behind counter (7, 3).
    return navigate(centerMap, { tiles: doorTiles, door: true })
      ?? navigate(null, { tiles: [[7, 4]] })
      ?? (() => {
        tap('up', 2, 10);
        tap('a', 2, 16);
        const reason = resolve();
        return reason ?? (party().hp < party().maxHP ? 'pokemon_center_heal_unverified' : null);
      })()
      ?? navigate(exitMap, { tiles: exitTiles, door: true });
  }

  function healOldale() {
    return healAtCenter(map.oldaleCenter, [[6, 16]], map.oldale, [[7, 8], [6, 8]]);
  }

  function healPetalburg() {
    return healAtCenter(map.petalburgCenter, [[20, 16]], map.petalburg, [[7, 8], [6, 8]]);
  }

  function healRustboro() {
    return healAtCenter(map.rustboroCenter, [[16, 38]], map.rustboro, [[7, 8], [6, 8]]);
  }

  function navigateRoute102ToPetalburg() {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (party().hp < Math.ceil(party().maxHP * 0.65)) {
        const healErr = navigate(map.oldale, { edge: 'right' })
          ?? healOldale()
          ?? navigate(map.route102, { edge: 'left' });
        if (healErr) return healErr;
      }
      const startBattles = stats.battles.length;
      for (let i = 0; i < 180; i++) {
        const reason = resolve();
        if (reason) return reason;
        const cur = state();
        if (at(map.petalburg, cur)) return null;
        if (!at(map.route102, cur)) return 'unexpected_map_transition';
        if (stats.battles.length > startBattles && party().hp < Math.ceil(party().maxHP * 0.65)) {
          break; // Retreat to Oldale Pokemon Center to heal before continuing west
        }
        const next = findStep(cur, { edge: 'left' }, new Set());
        if (!next) {
          host.runFrames(44);
          continue;
        }
        step(next.dir);
      }
    }
    return 'route_102_heal_loop_exhausted';
  }

  function continueFromSave() {
    host.setViewMode('2d', false);
    for (let i = 0; i < 180; i++) {
      if (!locked() && !inBattle()) {
        const s = state();
        if (s.mapGroup !== 0 || s.mapNum !== 0 || s.x !== 0 || s.y !== 0) {
          if (
            at(map.route102, s) ||
            at(map.petalburg, s) ||
            at(map.gym, s) ||
            at(map.route104, s) ||
            at(map.woods, s) ||
            at(map.rustboro, s) ||
            at(map.rustboroCenter, s) ||
            at(map.rustboroGym, s) ||
            at(map.oldale, s) ||
            at(map.lab, s) ||
            at(map.route103, s)
          ) {
            return null;
          }
        }
      }
      tap('a', 2, 24);
    }
    return 'continue_from_save_failed';
  }

  function opening(events) {
    host.setViewMode('2d', false);
    let frame = 0;
    for (const event of events) {
      if (event.frame > frame) host.runFrames(event.frame - frame);
      frame = event.frame;
      host.setButton(event.button, event.held);
    }
    const reason = inBattle() ? finishBattle() : null;
    if (reason) return reason;
    for (let i = 0; i < 100 && !at(map.lab); i++) tap('a', 2, 32);
    if (!at(map.lab)) return 'birch_lab_arrival_failed';
    for (let i = 0; i < 45; i++) tap('b', 2, 32);
    for (let i = 0; i < 100 && (locked() || state().birchLabState !== 3); i++) tap('a', 2, 32);
    return locked() || state().birchLabState !== 3 ? 'opening_lab_dialogue_incomplete' : null;
  }

  function encounterRoute102() {
    const start = stats.battles.length;
    for (let i = 0; i < 140; i++) {
      if (inBattle() || locked()) {
        const reason = resolve({ tryWildVictory: true });
        if (reason) return reason;
        const wild = stats.battles.slice(start).find(({ kind }) => kind === 'wild');
        if (wild) return ['won', 'ran', 'wild_fled'].includes(wild.outcome) ? null : 'wild_outcome_unverified';
      }
      const cur = state();
      if (!at(map.route102, cur)) return 'unexpected_map_transition';
      const next = findStep(cur, { grass: true }, new Set());
      if (!next) return 'no_route_102_grass_path';
      step(next.dir);
    }
    return 'route_102_wild_encounter_budget_exhausted';
  }

  function saveGame() {
    const cur = snapshot();
    if (cur.fieldLocked || cur.inBattle) return { reason: 'field_locked', state: cur };
    const before = u32(addr('gSaveCounter'));
    tap('start', 2, 40);
    const saveIndex = 2 + e.FlagGet(0x860) + e.FlagGet(0x861) + e.FlagGet(0x862);
    for (let i = 0; i < 9 && e.Menu_GetCursorPos() !== saveIndex; i++) tap('down', 2, 16);
    if (e.Menu_GetCursorPos() !== saveIndex) return { reason: 'save_menu_cursor_unverified', state: snapshot() };
    tap('a', 2, 180);
    for (let i = 0; i < 24 && u32(addr('gSaveCounter')) === before; i++) tap('a', 2, 60);
    if (u32(addr('gSaveCounter')) === before) {
      for (let i = 0; i < 6 && locked(); i++) tap('b', 2, 16);
      return { reason: 'save_timeout', state: snapshot() };
    }
    for (let i = 0; i < 12 && locked(); i++) tap('a', 2, 24);
    const bytes = host.getFlashBytes();
    const nonFfBytes = bytes.reduce((count, byte) => count + Number(byte !== 0xff), 0);
    if (bytes.length !== 128 * 1024 || !nonFfBytes || locked()) {
      return { reason: 'flash_save_unverified', state: snapshot() };
    }
    let data = '';
    for (const byte of bytes) data += String.fromCharCode(byte);
    return { data: btoa(data), byteLength: bytes.length, nonFfBytes,
      saveCounter: u32(addr('gSaveCounter')), state: cur };
  }

  window.__CAMPAIGN_EXT__ = {
    opening, continueFromSave, navigate, resolve, interact, healOldale, healPetalburg, healRustboro,
    navigateRoute102ToPetalburg, encounterRoute102, saveGame, capture,
    snapshot, step, tap, at, flag, party, stats, drainShots: () => battleShots.splice(0),
  };
}

if (!fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))) {
  throw new Error('dist/index.html is missing');
}

fs.mkdirSync(SHOT_DIR, { recursive: true });
const userDataDir = fs.mkdtempSync(path.join(SHOT_DIR, 'chrome_profile_'));
const previewProc = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT),
  '--strictPort', '--host', '127.0.0.1',
], { cwd: process.cwd(), stdio: 'ignore' });

const summary = {
  reachedMilestones: [],
  battleScreenshots: [],
  furthestMap: null,
  saveDump: null,
  stats: null,
  blockers: [],
  finalState: null,
  consoleErrors: [],
  consoleWarnings: [],
  failedRequests: [],
  shotsDir: SHOT_DIR,
};

let chromeProc;
let ws;
let send;
let stage = 'vite_preview';

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(PREVIEW_URL)).ok) return;
    } catch {}
    if (previewProc.exitCode !== null) break;
    await sleep(200);
  }
  throw new Error(`Vite preview did not start on ${PREVIEW_PORT}`);
}

async function openChrome() {
  chromeProc = spawn(CHROME_PATH, [
    '--headless=new', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`, '--window-size=960,820', PREVIEW_URL,
  ], { stdio: 'ignore' });
  let launchError;
  chromeProc.on('error', (error) => { launchError = error; });
  for (let i = 0; i < 40; i++) {
    if (launchError) throw launchError;
    try {
      const portFile = fs.readFileSync(path.join(userDataDir, 'DevToolsActivePort'), 'utf8');
      const port = Number(portFile.split(/\r?\n/, 1)[0]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid CDP port');
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const targets = await res.json();
      const page = targets.find((target) => target.type === 'page' && target.url === PREVIEW_URL);
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch {}
    await sleep(250);
  }
  throw new Error('Chrome CDP target did not appear');
}

function connectCdp(socket) {
  let nextId = 1;
  const pending = new Map();
  const requests = new Map();
  socket.addEventListener('close', () => {
    for (const { reject } of pending.values()) reject(new Error('Chrome CDP connection closed'));
    pending.clear();
  });
  socket.addEventListener('message', (event) => {
    const { id, error, result, method, params } = JSON.parse(String(event.data));
    if (id && pending.has(id)) {
      const { resolve, reject } = pending.get(id);
      pending.delete(id);
      if (error) reject(new Error(error.message));
      else resolve(result);
    } else if (method === 'Runtime.exceptionThrown') {
      const detail = params.exceptionDetails;
      summary.consoleErrors.push(detail.exception?.description ?? detail.text);
    } else if (method === 'Runtime.consoleAPICalled') {
      const message = params.args.map((arg) => arg.value ?? arg.description).join(' ');
      if (params.type === 'error') summary.consoleErrors.push(message);
      if (params.type === 'warning') summary.consoleWarnings.push(message);
    } else if (method === 'Network.requestWillBeSent') {
      requests.set(params.requestId, params.request.url);
    } else if (method === 'Network.responseReceived' && params.response.status >= 400) {
      summary.failedRequests.push(`${params.response.status} ${params.response.url}`);
    } else if (method === 'Network.loadingFailed') {
      summary.failedRequests.push(`${params.errorText} ${requests.get(params.requestId) ?? params.requestId}`);
      requests.delete(params.requestId);
    } else if (method === 'Network.loadingFinished') {
      requests.delete(params.requestId);
    }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) return reject(new Error('Chrome CDP is closed'));
    const id = nextId++;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
  }
  return res.result?.value;
}

const campaign = (expression) => evaluate(`(() => {
  const h = window.__CAMPAIGN_EXT__;
  const map = ${JSON.stringify(MAP)};
  return ${expression};
})()`);

function writeShots(shot) {
  const { name, mapGroup, mapNum, x, y, frame, active3d, renderMsMedian, renderMsP95 } = shot.meta;
  const screenshot3d = `${name}_3d.png`;
  const screenshot2d = `${name}_2d.png`;
  fs.writeFileSync(path.join(SHOT_DIR, screenshot3d), Buffer.from(shot.png3d, 'base64'));
  fs.writeFileSync(path.join(SHOT_DIR, screenshot2d), Buffer.from(shot.png2d, 'base64'));
  return { name, mapGroup, mapNum, x, y, frame, active3d, renderMsMedian, renderMsP95,
    screenshot3d, screenshot2d };
}

async function checkpoint(name, save) {
  await campaign('window.__EMERALD_WASM__.waitFor3dBackend?.()');
  const shot = writeShots(await campaign(`h.capture(${JSON.stringify(name)})`));
  summary.reachedMilestones.push(shot);
  const { mapGroup, mapNum, x, y } = shot;
  summary.furthestMap = { name, mapGroup, mapNum, x, y };
  if (!shot.active3d) summary.blockers.push({ stage: name, reason: 'first_person_inactive', state: await campaign('h.snapshot()') });
  if (!save) return;

  const { data, reason, state, ...flash } = await campaign('h.saveGame()');
  if (reason) {
    summary.blockers.push({ stage: `${name}_save`, reason, state });
    return;
  }
  const bytes = Buffer.from(data, 'base64');
  // Verify a complete save slot with the latest counter and the saved player location.
  const sections = new Map();
  for (let offset = 0; offset < bytes.length; offset += 0x1000) {
    if (bytes.readUInt32LE(offset + 0xff8) === 0x08012025
      && bytes.readUInt32LE(offset + 0xffc) === flash.saveCounter) {
      sections.set(bytes.readUInt16LE(offset + 0xff4), offset);
    }
  }
  const location = sections.get(1);
  if (sections.size !== 14 || location === undefined || bytes.readInt16LE(location) !== state.x
    || bytes.readInt16LE(location + 2) !== state.y || bytes[location + 4] !== state.mapGroup
    || bytes[location + 5] !== state.mapNum) {
    summary.blockers.push({ stage: `${name}_save`, reason: 'flash_slot_location_unverified', state });
    return;
  }
  const savePath = path.join(SHOT_DIR, 'extended_save.sav');
  fs.writeFileSync(savePath, bytes);
  summary.saveDump = { name, path: savePath, ...flash, mapGroup, mapNum, x: state.x, y: state.y };
}

async function runStage(name, action, { capture = true, save = false, optional = false } = {}) {
  stage = name;
  const reason = await campaign(action);
  if (reason) {
    summary.blockers.push({ stage: name, reason, optional, state: await campaign('h.snapshot()') });
    return false;
  }
  if (capture) await checkpoint(name, save);
  console.error(`Reached ${name}`);
  return true;
}

async function runCampaign(events, resuming = false) {
  if (resuming) {
    if (!await runStage('resume_save', 'h.continueFromSave()', { capture: false })) return;
  } else {
    if (!await runStage('birch_lab', `h.opening(${JSON.stringify(events)})`, { save: true })) return;
    if (!await runStage('littleroot_town', 'h.navigate(map.littleroot, { tiles: [[6, 12], [7, 12]], door: true })')) return;
    if (!await runStage('route_101', 'h.navigate(map.route101, { edge: "up" })')) return;
    if (!await runStage('oldale_town', 'h.navigate(map.oldale, { edge: "up" })')) return;
    if (!await runStage('oldale_heal_before_rival', 'h.healOldale()', { capture: false })) return;
    if (!await runStage('route_103', 'h.navigate(map.route103, { edge: "up" })', { save: true })) return;
    if (!await runStage('route_103_rival', `h.interact(10, 3)
      ?? (h.flag('defeatedRivalRoute103') && h.stats.battles.some((battle) => battle.mapNum === 18
        && battle.kind === 'trainer' && battle.outcome === 'won') ? null : 'rival_victory_unverified')`, { save: true })) return;
    if (!await runStage('return_to_birch', `h.navigate(map.oldale, { edge: 'down' })
      ?? h.navigate(map.route101, { edge: 'down' }) ?? h.navigate(map.littleroot, { edge: 'down' })
      ?? h.navigate(map.lab, { tiles: [[7, 16]], door: true })`, { capture: false })) return;
    if (!await runStage('birch_lab_pokedex', `h.resolve() ?? (() => {
      const s = h.snapshot();
      return s.birchLabState === 5 && s.flags.pokedex && s.flags.pokedexFromBirch && s.hasFivePokeBalls
        ? null : 'pokedex_or_five_poke_balls_unverified';
    })()`, { save: true })) return;
    if (!await runStage('return_to_oldale', `h.navigate(map.littleroot, { tiles: [[6, 12], [7, 12]], door: true })
      ?? h.navigate(map.route101, { edge: 'up' }) ?? h.navigate(map.oldale, { edge: 'up' })
      ?? h.healOldale()`, { capture: false })) return;
    if (!await runStage('route_102', 'h.navigate(map.route102, { edge: "left" })', { save: true })) return;
  }

  if (await campaign('h.at(map.route102)')) {
    if (!resuming) {
      const clearedWild = await runStage('route_102_wild_encounter', 'h.encounterRoute102()', { capture: false });
      if (!clearedWild && !await campaign('h.at(map.route102) && !h.snapshot().inBattle')) return;
    }
    if (!await runStage('petalburg_city', 'h.navigateRoute102ToPetalburg()', { save: true })) return;
  }
  if (await campaign('h.at(map.petalburg)')) {
    await runStage('petalburg_heal', 'h.healPetalburg()', { capture: false, optional: true });
    await runStage('petalburg_gym', 'h.navigate(map.gym, { tiles: [[15, 8]], door: true })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.gym)')) {
    await runStage('petalburg_gym_wally', `(() => {
      if (h.snapshot().petalburgGymState >= 2) return null;
      const err = h.interact(4, 107);
      if (err && err !== 'unexpected_map_transition') return err;
      for (let k = 0; k < 12 && h.snapshot().petalburgGymState < 2; k++) {
        window.__EMERALD_WASM__.runFrames(60);
        const err2 = h.resolve();
        if (err2) return err2;
      }
      return h.snapshot().petalburgGymState >= 2 ? null : 'wally_tutorial_unverified';
    })()`, { save: true, optional: true });
    if (await campaign('h.at(map.gym)')) {
      await runStage('petalburg_gym_exit',
        'h.navigate(map.petalburg, { tiles: [[4, 111], [5, 111]], door: true })', { capture: false, optional: true });
    }
  }
  if (await campaign('h.at(map.petalburg)')) {
    await runStage('route_104', 'h.navigate(map.route104, { edge: "left" })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.route104)')) {
    await runStage('petalburg_woods', 'h.navigate(map.woods, { tiles: [[10, 38], [11, 38]], door: true })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.woods)')) {
    await runStage('route_104_north', 'h.navigate(map.route104, { tiles: [[14, 5], [15, 5]], door: true })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.route104)')) {
    await runStage('rustboro_city', 'h.navigate(map.rustboro, { edge: "up" })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.rustboro)')) {
    if (await runStage('rustboro_center', 'h.navigate(map.rustboroCenter, { tiles: [[16, 38]], door: true })', { optional: true })) {
      await runStage('rustboro_heal_and_exit', `h.navigate(null, { tiles: [[7, 4]] }) ?? (() => {
        h.tap('up', 2, 10); h.tap('a', 2, 16);
        const r = h.resolve();
        return r ?? (h.party().hp < h.party().maxHP ? 'rustboro_heal_unverified' : null);
      })() ?? h.navigate(map.rustboro, { tiles: [[7, 8], [6, 8]], door: true })`, { capture: false, optional: true });
    }
    await runStage('rustboro_gym', 'h.navigate(map.rustboroGym, { tiles: [[27, 19]], door: true })', { save: true, optional: true });
  }
}

let helpersReady = false;
try {
  await waitForServer();
  stage = 'chrome_cdp';
  ws = await openChrome();
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  send = connectCdp(ws);
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.enable');
  stage = 'wasm_boot';
  // Start from a fresh boot (or preloaded Flash save), with the normal host animation clock paused before frame zero.
  const preloadSaveB64 = RESUME_SAVE_PATH
    ? fs.readFileSync(RESUME_SAVE_PATH).toString('base64')
    : null;
  const initScript = preloadSaveB64
    ? `window.requestAnimationFrame = () => 0; localStorage.setItem('pokeemerald.wasm.flash.v1', ${JSON.stringify(preloadSaveB64)});`
    : 'window.requestAnimationFrame = () => 0';
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
  await send('Page.reload');
  let booted = false;
  for (let i = 0; i < 60; i++) {
    try {
      booted = await evaluate('Boolean(window.pokeemerald?.instance && window.__EMERALD_WASM__?.getState()?.frame === 0)');
    } catch (error) {
      if (!/context|navigat/i.test(error.message)) throw error;
    }
    if (booted) break;
    await sleep(250);
  }
  if (!booted) throw new Error('pokeemerald.wasm did not boot at frame zero');
  await evaluate(`(${installCampaign.toString()})(${JSON.stringify(MAP)})`);
  helpersReady = true;

  const events = fs.readFileSync('pokeemerald/tools/wasm_replays/mudkip_starter.txt', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim().split(/\s+/))
    .filter(([, type]) => type === 'button')
    .map(([frame, , button, value]) => ({ frame: Number(frame), button, held: value === 'on' }))
    .sort((a, b) => a.frame - b.frame);
  await runCampaign(events, Boolean(preloadSaveB64));
} catch (error) {
  summary.blockers.push({ stage, reason: error.message });
} finally {
  if (helpersReady && ws?.readyState === WebSocket.OPEN) {
    try {
      summary.finalState = await campaign('h.snapshot()');
      summary.stats = await campaign('h.stats');
      summary.battleScreenshots = (await campaign('h.drainShots()')).map(writeShots);
    } catch (error) {
      summary.blockers.push({ stage: 'final_state', reason: error.message });
    }
  }
  if (ws?.readyState === WebSocket.OPEN) {
    await Promise.race([send('Browser.close'), sleep(1500)]).catch(() => {});
  }
  ws?.close();
  chromeProc?.kill();
  previewProc.kill();
  await sleep(300);
  try {
    const profilePath = fs.realpathSync(userDataDir);
    if (path.dirname(profilePath) === fs.realpathSync(SHOT_DIR)
      && path.basename(profilePath).startsWith('chrome_profile_')) {
      await fs.promises.rm(profilePath, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    }
  } catch (error) {
    summary.consoleWarnings.push(`Temporary Chrome profile cleanup failed: ${error.message}`);
  }
}

console.log(JSON.stringify(summary, null, 2));
if (summary.blockers.some(({ optional }) => !optional) || summary.consoleErrors.length
  || summary.failedRequests.some((msg) => !msg.startsWith('net::ERR_ABORTED '))
  || (!RESUME_SAVE_PATH && !summary.reachedMilestones.some(({ name }) => name === 'petalburg_city'))
  || !summary.saveDump) {
  process.exitCode = 1;
}
