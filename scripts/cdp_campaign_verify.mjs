import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PREVIEW_PORT = 4176;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`;
const SHOT_DIR = path.join(os.tmpdir(), 'emerald_campaign_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

// Verified against pokeemerald/include/constants/map_groups.h
const MAPS = {
  BIRCH_LAB: { name: 'birch_lab', mapGroup: 1, mapNum: 4 },
  LITTLEROOT_TOWN: { name: 'littleroot_town', mapGroup: 0, mapNum: 9 },
  ROUTE_101: { name: 'route_101', mapGroup: 0, mapNum: 16 },
  OLDALE_TOWN: { name: 'oldale_town', mapGroup: 0, mapNum: 10 },
  OLDALE_POKECENTER: { name: 'oldale_pokecenter', mapGroup: 2, mapNum: 2 },
  OLDALE_POKEMART: { name: 'oldale_pokemart', mapGroup: 2, mapNum: 4 },
  ROUTE_103: { name: 'route_103', mapGroup: 0, mapNum: 18 },
};

const CAMPAIGN_RANK = new Map([
  ['1:4', 0], // Birch's Lab
  ['0:9', 1], // Littleroot Town
  ['0:16', 2], // Route 101
  ['0:10', 3], // Oldale Town
  ['0:18', 4], // Route 103
]);

function mapKey(group, num) {
  return `${group}:${num}`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

if (!fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))) {
  throw new Error('dist/ is missing. Build the app first with `npm run build`.');
}

const previewProc = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--port',
    String(PREVIEW_PORT),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ],
  { cwd: process.cwd(), stdio: 'ignore' },
);

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(PREVIEW_URL);
      if (r.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error(`Vite preview did not start on ${PREVIEW_PORT}`);
}

const userDataDir = fs.mkdtempSync(path.join(SHOT_DIR, 'chrome_profile_'));

let chromeProc;
let ws;
let closeBrowser;

try {
  await waitForServer();

  chromeProc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--window-size=960,820',
      PREVIEW_URL,
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = '';
  for (let i = 0; i < 40; i++) {
    try {
      const portFile = fs.readFileSync(path.join(userDataDir, 'DevToolsActivePort'), 'utf8');
      const port = Number(portFile.split(/\r?\n/, 1)[0]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid CDP port');
      }
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes(String(PREVIEW_PORT)));
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await sleep(250);
  }
  if (!wsUrl) throw new Error('Chrome CDP target did not appear');

  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });

  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  const consoleWarnings = [];
  const failedRequests = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails?.text || 'exceptionThrown');
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const message = msg.params.args.map((a) => a.value ?? a.description).join(' ');
      if (msg.params.type === 'error') consoleErrors.push(message);
      if (msg.params.type === 'warning') consoleWarnings.push(message);
    } else if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
      failedRequests.push(`${msg.params.response.status} ${msg.params.response.url}`);
    }
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  closeBrowser = () => Promise.race([send('Browser.close'), sleep(1500)]).catch(() => {});

  async function evalJs(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.enable');

  let booted = false;
  for (let i = 0; i < 60; i++) {
    booted = await evalJs('Boolean(window.pokeemerald && window.__EMERALD_WASM__)');
    if (booted) break;
    await sleep(250);
  }
  if (!booted) throw new Error('pokeemerald.wasm failed to boot in Chrome');

  // Pause rAF so emulated frame counts are strictly deterministic.
  await evalJs('window.requestAnimationFrame = () => 0');

  // Parse mudkip_starter.txt replay to legitimately reach Birch rescue battle.
  const replayEvents = fs
    .readFileSync(path.join(process.cwd(), 'pokeemerald/tools/wasm_replays/mudkip_starter.txt'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/))
    .map((f) => ({ frame: Number(f[0]), type: f[1], arg1: f[2], arg2: f[3] }))
    .filter((ev) => ev.type === 'button')
    .sort((a, b) => a.frame - b.frame);

  // Install read-only helpers + BFS navigator inside the page context.
  await evalJs(`(() => {
    const MAP_OFFSET = 7;
    const OBJECT_EVENT_SIZE = 0x24;

    const getExports = () => window.pokeemerald.instance.exports;
    const getBytes = () => new Uint8Array(getExports().memory.buffer);
    const getU16 = () => new Uint16Array(getExports().memory.buffer);
    const readS16 = (addr) => {
      const v = getU16()[addr >>> 1];
      return v & 0x8000 ? v - 0x10000 : v;
    };
    const readU32 = (addr) => {
      const u16 = getU16();
      const idx = addr >>> 1;
      return (u16[idx] | (u16[idx + 1] << 16)) >>> 0;
    };

    const inBattle = () => {
      const e = getExports();
      if (!e.gMain) return false;
      return (getBytes()[Number(e.gMain.value) + 0x439] & 0x02) !== 0;
    };

    const readWeather = () => {
      const e = getExports();
      if (!e.gMapHeader) return -1;
      return getBytes()[Number(e.gMapHeader.value) + 0x16];
    };

    const readMapType = () => {
      const e = getExports();
      if (!e.gMapHeader) return -1;
      return getBytes()[Number(e.gMapHeader.value) + 0x17];
    };

    const readLayoutSize = () => {
      const e = getExports();
      if (!e.gBackupMapLayout) return { width: 0, height: 0 };
      const addr = Number(e.gBackupMapLayout.value);
      return { width: readS16(addr), height: readS16(addr + 4) };
    };

    const readFadeAmount = () => {
      const e = getExports();
      if (!e.gPaletteFade) return 0;
      const pf = Number(e.gPaletteFade.value);
      const active = (getBytes()[pf + 7] & 0x80) !== 0;
      if (!active) return 0;
      return (getU16()[(pf + 4) >>> 1] >> 6) & 0x1f;
    };

    const isFieldLocked = () => {
      const e = getExports();
      return Boolean(e.ArePlayerFieldControlsLocked?.()) || Boolean(e.ScriptContext_IsEnabled?.());
    };

    const getNpcTiles = (playerObjId) => {
      const e = getExports();
      const occupied = new Set();
      if (!e.gObjectEvents) return occupied;
      const base = Number(e.gObjectEvents.value);
      const bytes = getBytes();
      for (let i = 0; i < 16; i++) {
        if (i === playerObjId) continue;
        const addr = base + i * OBJECT_EVENT_SIZE;
        const flags0 = bytes[addr];
        const flags1 = bytes[addr + 1];
        const active = (flags0 & 0x01) !== 0;
        const invisible = (flags1 & 0x20) !== 0;
        if (!active || invisible) continue;
        const ox = readS16(addr + 0x10);
        const oy = readS16(addr + 0x12);
        occupied.add(ox + ',' + oy);
      }
      return occupied;
    };

    const tap = (button, holdFrames = 2, waitFrames = 24) => {
      const host = window.__EMERALD_WASM__;
      host.setButton(button, true);
      host.runFrames(holdFrames);
      host.setButton(button, false);
      host.runFrames(waitFrames);
    };

    const settleFade = (maxChunks = 12) => {
      const host = window.__EMERALD_WASM__;
      host.runFrames(8);
      for (let i = 0; i < maxChunks && readFadeAmount() > 0; i++) {
        host.runFrames(10);
      }
    };

    const isTallGrass = (b) => b === 0x02 || b === 0x03 || b === 0x24;
    const isWater = (b) => b >= 0x10 && b <= 0x17;
    const isLedgeOrImpassable = (b) => b >= 0x30 && b <= 0x3f;
    const isDoorOrWarp = (b) =>
      b === 0x60 || b === 0x61 || (b >= 0x62 && b <= 0x65) || b === 0x69 || b === 0x6c;

    const findPathDijkstra = ({ goalFn, blockedTiles, allowGrass = true, allowDoors = false }) => {
      const host = window.__EMERALD_WASM__;
      const e = getExports();
      const state = host.getState();
      if (!state) return null;
      const { width, height } = readLayoutSize();
      const minX = 0;
      const maxX = Math.max(width - 1, state.objectX + 2);
      const minY = 0;
      const maxY = Math.max(height - 1, state.objectY + 2);
      const npcs = getNpcTiles(state.objectEventId);

      const startKey = state.objectX + ',' + state.objectY;
      const dist = new Map([[startKey, 0]]);
      const prev = new Map();
      const queue = [{ x: state.objectX, y: state.objectY, cost: 0 }];
      const dirs = [
        { dir: 'up', dx: 0, dy: -1 },
        { dir: 'left', dx: -1, dy: 0 },
        { dir: 'right', dx: 1, dy: 0 },
        { dir: 'down', dx: 0, dy: 1 },
      ];

      let goalKey = null;
      while (queue.length > 0) {
        let bestIdx = 0;
        for (let i = 1; i < queue.length; i++) {
          if (queue[i].cost < queue[bestIdx].cost) bestIdx = i;
        }
        const cur = queue.splice(bestIdx, 1)[0];
        const cKey = cur.x + ',' + cur.y;
        if (cur.cost > (dist.get(cKey) ?? Infinity)) continue;
        if (cKey !== startKey && goalFn(cur.x, cur.y)) {
          goalKey = cKey;
          break;
        }
        for (const d of dirs) {
          const nx = cur.x + d.dx;
          const ny = cur.y + d.dy;
          if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
          const nKey = nx + ',' + ny;
          if (blockedTiles.has(nKey)) continue;
          const isGoal = goalFn(nx, ny);
          if (!isGoal) {
            if (npcs.has(nKey)) continue;
          }
          const col = e.MapGridGetCollisionAt(nx, ny);
          const beh = e.MapGridGetMetatileBehaviorAt(nx, ny);
          if (!isGoal) {
            if (col !== 0) continue;
            if (isWater(beh) || isLedgeOrImpassable(beh)) continue;
            if (!allowDoors && isDoorOrWarp(beh)) continue;
            if (!allowGrass && isTallGrass(beh)) continue;
          } else {
            if (isWater(beh) || isLedgeOrImpassable(beh)) continue;
            if (col !== 0 && !(allowDoors && isDoorOrWarp(beh))) continue;
          }
          const stepCost = isTallGrass(beh) ? 18 : 1;
          // Slight preference for moving north when exploring upward
          const nCost = cur.cost + stepCost;
          if (nCost < (dist.get(nKey) ?? Infinity)) {
            dist.set(nKey, nCost);
            prev.set(nKey, { from: cKey, dir: d.dir });
            queue.push({ x: nx, y: ny, cost: nCost });
          }
        }
      }
      if (!goalKey) return null;
      const steps = [];
      let k = goalKey;
      while (k !== startKey) {
        const edge = prev.get(k);
        if (!edge) break;
        steps.push(edge.dir);
        k = edge.from;
      }
      steps.reverse();
      return steps;
    };

    const stepCardinal = (button) => {
      const host = window.__EMERALD_WASM__;
      const start = host.getState();
      if (!start) return { status: 'no_state' };
      const startGroup = start.mapGroup;
      const startNum = start.mapNum;
      const startX = start.objectX;
      const startY = start.objectY;

      host.setButton(button, true);
      let status = 'blocked';
      for (let frames = 0; frames < 44; frames += 4) {
        host.runFrames(4);
        const cur = host.getState();
        if (cur.mapGroup !== startGroup || cur.mapNum !== startNum) {
          status = 'map_change';
          break;
        }
        if (inBattle() || isFieldLocked()) {
          status = 'locked';
          break;
        }
        if (cur.objectX !== startX || cur.objectY !== startY) {
          status = 'moved';
          break;
        }
      }
      host.setButton(button, false);
      if (status === 'moved') {
        // Finish the tile step animation cleanly without overshooting.
        host.runFrames(14);
      } else if (status === 'map_change') {
        settleFade(10);
      } else {
        host.runFrames(4);
      }
      return { status, state: host.getState() };
    };

    const resolveLockOrBattle = (stats) => {
      const host = window.__EMERALD_WASM__;
      if (inBattle()) {
        let won = false;
        for (let t = 0; t < 260 && inBattle(); t++) {
          tap('a', 2, 24);
        }
        if (!inBattle()) {
          won = true;
          stats.battlesCompleted++;
        } else {
          return { cleared: false, reason: 'battle_timeout' };
        }
        settleFade(10);
        return { cleared: won, kind: 'battle' };
      }
      if (isFieldLocked()) {
        for (let t = 0; t < 180 && isFieldLocked() && !inBattle(); t++) {
          tap('a', 2, 20);
        }
        if (inBattle()) {
          return resolveLockOrBattle(stats);
        }
        if (isFieldLocked()) {
          return { cleared: false, reason: 'script_or_control_lock_timeout' };
        }
        stats.cutscenesCleared++;
        settleFade(6);
        return { cleared: true, kind: 'cutscene' };
      }
      return { cleared: true, kind: 'none' };
    };

    const percentile = (sorted, p) => {
      if (sorted.length === 0) return 0;
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((sorted.length - 1) * p)));
      return Number(sorted[idx].toFixed(2));
    };

    const captureMilestone = (name) => {
      const host = window.__EMERALD_WASM__;
      settleFade(12);
      const state = host.getState();
      const weather = readWeather();
      const mapType = readMapType();

      // Switch to FP WebGL2 3D, warm up once, then measure 15 renders with gl.finish().
      host.setViewMode('fp', false);
      const canvas3d = document.getElementById('game-canvas-3d');
      const canvas2d = document.getElementById('game-canvas');
      const gl = canvas3d?.getContext('webgl2');
      const active3d = host.isFirstPersonActive() && !canvas3d.hidden;

      if (active3d) {
        host.renderFrame();
        gl?.finish();
      }
      const samples = [];
      for (let i = 0; i < 15; i++) {
        const t0 = performance.now();
        host.renderFrame();
        if (active3d) gl?.finish();
        samples.push(performance.now() - t0);
      }
      samples.sort((a, b) => a - b);
      const renderMsMedian = percentile(samples, 0.5);
      const renderMsP95 = percentile(samples, 0.95);
      const png3d = (active3d ? canvas3d : canvas2d).toDataURL('image/png').split(',')[1];

      // Matching 2D capture
      host.setViewMode('2d', false);
      host.renderFrame();
      const png2d = canvas2d.toDataURL('image/png').split(',')[1];

      return {
        meta: {
          name,
          mapGroup: state.mapGroup,
          mapNum: state.mapNum,
          x: state.x,
          y: state.y,
          objectX: state.objectX,
          objectY: state.objectY,
          elev: state.elevation,
          weather,
          mapType,
          facing: getExports().GetPlayerFacingDirection?.() ?? -1,
          active3d,
          renderMsMedian,
          renderMsP95,
          frame: state.frame,
        },
        png3d,
        png2d,
      };
    };

    const navigateUntil = ({ targetGroup, targetNum, maxIterations, goalMode, targetTile, stats }) => {
      const host = window.__EMERALD_WASM__;
      const blockedTiles = new Set();
      let stuckCount = 0;
      const startMap = host.getState();
      const origGroup = startMap.mapGroup;
      const origNum = startMap.mapNum;
      host.setViewMode('2d', false);

      for (let iter = 0; iter < maxIterations; iter++) {
        const lockRes = resolveLockOrBattle(stats);
        if (!lockRes.cleared) {
          return { reached: false, reason: lockRes.reason, state: host.getState() };
        }
        const st = host.getState();
        if (st.mapGroup === targetGroup && st.mapNum === targetNum) {
          return { reached: true, state: st };
        }
        // If we transitioned onto an unexpected map (e.g., blackout or wrong warp), report honestly.
        if (st.mapGroup !== origGroup || st.mapNum !== origNum) {
          return { reached: false, reason: 'unexpected_map_transition', state: st };
        }

        const { height } = readLayoutSize();
        const goalFn =
          goalMode === 'north_edge'
            ? (_x, y) => y === MAP_OFFSET - 1
            : goalMode === 'south_edge'
              ? (_x, y) => y === height - MAP_OFFSET
              : (x, y) => x === targetTile.x && y === targetTile.y;

        let path = findPathDijkstra({
          goalFn,
          blockedTiles,
          allowGrass: false,
          allowDoors: goalMode === 'tile',
        });
        if (!path) {
          path = findPathDijkstra({
            goalFn,
            blockedTiles,
            allowGrass: true,
            allowDoors: goalMode === 'tile',
          });
        }
        if (!path || path.length === 0) {
          // If already standing on target approach tile for a door/edge, step onto it.
          if (goalMode === 'north_edge' && st.objectY === MAP_OFFSET) {
            const res = stepCardinal('up');
            stats.stepsTaken++;
            if (res.state.mapGroup === targetGroup && res.state.mapNum === targetNum) {
              return { reached: true, state: res.state };
            }
          }
          if (blockedTiles.size > 0 && stuckCount < 3) {
            blockedTiles.clear();
            stuckCount++;
            host.runFrames(20);
            continue;
          }
          return { reached: false, reason: 'no_path_found', state: st };
        }

        const nextDir = path[0];
        const delta =
          nextDir === 'up'
            ? [0, -1]
            : nextDir === 'down'
              ? [0, 1]
              : nextDir === 'left'
                ? [-1, 0]
                : [1, 0];
        const nx = st.objectX + delta[0];
        const ny = st.objectY + delta[1];
        const res = stepCardinal(nextDir);
        stats.stepsTaken++;

        if (res.status === 'map_change') {
          if (res.state.mapGroup === targetGroup && res.state.mapNum === targetNum) {
            return { reached: true, state: res.state };
          }
          return { reached: false, reason: 'unexpected_map_transition', state: res.state };
        }
        if (res.status === 'blocked') {
          blockedTiles.add(nx + ',' + ny);
          stuckCount++;
          if (stuckCount > 18) {
            return { reached: false, reason: 'repeatedly_blocked', state: res.state };
          }
        } else if (res.status === 'moved') {
          stuckCount = 0;
          // Clear transient NPC blocks after moving a few steps
          if (stats.stepsTaken % 6 === 0) blockedTiles.clear();
        }
      }
      return { reached: false, reason: 'max_iterations', state: host.getState() };
    };

    const trySaveGame = () => {
      const host = window.__EMERALD_WASM__;
      const e = getExports();
      if (inBattle() || isFieldLocked()) return { saved: false, stage: 'field_locked' };
      tap('start', 2, 40);
      const saveIndex = 2 + (e.FlagGet?.(0x860) ?? 0) + (e.FlagGet?.(0x861) ?? 0) + (e.FlagGet?.(0x862) ?? 0);
      for (let i = 0; i < saveIndex; i++) tap('down', 2, 16);
      tap('a', 2, 180);
      for (let i = 0; i < 20; i++) {
        const bytes = host.getFlashBytes();
        if (bytes.some((b) => b !== 0xff)) {
          // Close trailing "saved the game" message cleanly
          for (let k = 0; k < 6 && isFieldLocked(); k++) tap('a', 2, 24);
          return { saved: true, stage: 'saved' };
        }
        tap('a', 2, 60);
      }
      // Back out cleanly if save didn't trigger
      for (let k = 0; k < 6; k++) tap('b', 2, 16);
      return { saved: false, stage: 'save_timeout' };
    };

    window.__CAMPAIGN_HELPERS__ = {
      MAP_OFFSET,
      inBattle,
      readWeather,
      readMapType,
      readLayoutSize,
      isFieldLocked,
      tap,
      settleFade,
      stepCardinal,
      resolveLockOrBattle,
      captureMilestone,
      navigateUntil,
      trySaveGame,
    };
  })()`);

  const reachedMilestones = [];
  const blockers = [];
  const optionalInteriors = {
    oldale_pokecenter: false,
    oldale_pokemart: false,
  };
  let stats = { battlesCompleted: 0, cutscenesCleared: 0, stepsTaken: 0 };

  function saveMilestoneShots(res) {
    const base = res.meta.name;
    const p3d = path.join(SHOT_DIR, `${base}_3d.png`);
    const p2d = path.join(SHOT_DIR, `${base}_2d.png`);
    fs.writeFileSync(p3d, Buffer.from(res.png3d, 'base64'));
    fs.writeFileSync(p2d, Buffer.from(res.png2d, 'base64'));
    reachedMilestones.push({
      name: res.meta.name,
      mapGroup: res.meta.mapGroup,
      mapNum: res.meta.mapNum,
      x: res.meta.x,
      y: res.meta.y,
      elev: res.meta.elev,
      weather: res.meta.weather,
      active3d: res.meta.active3d,
      renderMsMedian: res.meta.renderMsMedian,
      renderMsP95: res.meta.renderMsP95,
      screenshot3d: p3d,
      screenshot2d: p2d,
    });
  }

  // Step 1: Replay opening through Birch rescue battle -> finish battle -> exit Birch's Lab.
  const opening = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
    const h = window.__CAMPAIGN_HELPERS__;
    await host.resetSave();
    host.setViewMode('2d', false);

    const events = ${JSON.stringify(replayEvents)};
    let cur = 0;
    for (const ev of events) {
      if (ev.frame > cur) {
        host.runFrames(ev.frame - cur);
        cur = ev.frame;
      }
      host.setButton(ev.arg1, ev.arg2 === 'on');
    }

    // Complete the opening Birch rescue battle with legitimate A taps.
    const stats = { battlesCompleted: 0, cutscenesCleared: 0, stepsTaken: 0 };
    const battleDone = h.resolveLockOrBattle(stats);
    if (!battleDone.cleared) return { ok: false, stage: 'birch_battle', stats, state: host.getState() };

    const inLab = (s) => s?.mapGroup === 1 && s.mapNum === 4;
    for (let i = 0; i < 100 && !inLab(host.getState()); i++) h.tap('a', 2, 32);
    if (!inLab(host.getState())) return { ok: false, stage: 'lab_arrival', stats, state: host.getState() };

    // Decline nickname and finish post-battle lab dialogue until field control returns.
    for (let i = 0; i < 45; i++) h.tap('b', 2, 32);
    for (let i = 0; i < 100 && (h.isFieldLocked() || host.getState().birchLabState !== 3); i++) {
      h.tap('a', 2, 32);
    }
    if (h.isFieldLocked()) {
      return { ok: false, stage: 'lab_dialogue', stats, state: host.getState() };
    }

    h.settleFade(10);
    // Capture Birch's Lab indoor biome shot before leaving.
    const labShot = h.captureMilestone('birch_lab');

    // Legitimate in-game Save for a real 128 KiB Flash .sav dump.
    const saveRes = h.trySaveGame();
    let saveB64 = null;
    let nonFfBytes = 0;
    if (saveRes.saved) {
      const bytes = host.getFlashBytes();
      for (let i = 0; i < bytes.length; i++) if (bytes[i] !== 0xff) nonFfBytes++;
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      saveB64 = btoa(bin);
    }

    // Walk South out of Birch's Lab into Littleroot Town (0, 9).
    host.setViewMode('2d', false);
    let exited = false;
    for (let i = 0; i < 20; i++) {
      const res = h.stepCardinal('down');
      stats.stepsTaken++;
      if (res.state?.mapGroup === 0 && res.state?.mapNum === 9) {
        exited = true;
        break;
      }
      if (res.status === 'locked') {
        h.resolveLockOrBattle(stats);
      }
    }
    if (!exited) {
      return { ok: false, stage: 'lab_exit', stats, state: host.getState(), labShot, saveRes, saveB64, nonFfBytes };
    }

    // Face north so Littleroot Town shot looks up the main road toward Route 101.
    h.tap('up', 2, 10);
    const littlerootShot = h.captureMilestone('littleroot_town');
    return {
      ok: true,
      stage: 'littleroot_town',
      stats,
      state: host.getState(),
      labShot,
      littlerootShot,
      saveRes,
      saveB64,
      nonFfBytes,
    };
  })()`);

  if (opening.stats) stats = opening.stats;
  if (opening.labShot) saveMilestoneShots(opening.labShot);
  if (opening.littlerootShot) saveMilestoneShots(opening.littlerootShot);

  const saveDump = {
    saved: Boolean(opening.saveRes?.saved && opening.saveB64),
    stage: opening.saveRes?.stage ?? 'not_attempted',
    path: null,
    byteLength: 0,
    nonFfBytes: opening.nonFfBytes ?? 0,
  };
  if (opening.saveB64) {
    const buf = Buffer.from(opening.saveB64, 'base64');
    const savePath = path.join(SHOT_DIR, 'campaign_save.sav');
    fs.writeFileSync(savePath, buf);
    saveDump.path = savePath;
    saveDump.byteLength = buf.length;
  }

  if (!opening.ok) {
    blockers.push({ stage: opening.stage, state: opening.state });
  } else {
    // Step 2: Navigate NORTH from Littleroot Town (0, 9) -> Route 101 (0, 16)
    const r101 = await evalJs(`(() => {
      const h = window.__CAMPAIGN_HELPERS__;
      const stats = ${JSON.stringify(stats)};
      const nav = h.navigateUntil({
        targetGroup: ${MAPS.ROUTE_101.mapGroup},
        targetNum: ${MAPS.ROUTE_101.mapNum},
        maxIterations: 140,
        goalMode: 'north_edge',
        stats,
      });
      if (!nav.reached) return { nav, stats, shot: null };
      // Step 2 tiles north into Route 101 for a clearer view past the map seam.
      for (let i = 0; i < 2; i++) {
        const lock = h.resolveLockOrBattle(stats);
        if (!lock.cleared) break;
        const step = h.stepCardinal('up');
        stats.stepsTaken++;
        if (step.status === 'map_change' || step.status === 'blocked') break;
      }
      h.resolveLockOrBattle(stats);
      const shot = h.captureMilestone('${MAPS.ROUTE_101.name}');
      return { nav, stats, shot };
    })()`);
    stats = r101.stats;
    if (r101.shot) saveMilestoneShots(r101.shot);
    if (!r101.nav.reached) {
      blockers.push({ stage: 'route_101', reason: r101.nav.reason, state: r101.nav.state });
    } else {
      // Step 3: Navigate NORTH from Route 101 (0, 16) -> Oldale Town (0, 10)
      const oldale = await evalJs(`(() => {
        const h = window.__CAMPAIGN_HELPERS__;
        const stats = ${JSON.stringify(stats)};
        const nav = h.navigateUntil({
          targetGroup: ${MAPS.OLDALE_TOWN.mapGroup},
          targetNum: ${MAPS.OLDALE_TOWN.mapNum},
          maxIterations: 200,
          goalMode: 'north_edge',
          stats,
        });
        if (!nav.reached) return { nav, stats, shot: null };
        for (let i = 0; i < 2; i++) {
          const lock = h.resolveLockOrBattle(stats);
          if (!lock.cleared) break;
          const step = h.stepCardinal('up');
          stats.stepsTaken++;
          if (step.status === 'map_change' || step.status === 'blocked') break;
        }
        h.resolveLockOrBattle(stats);
        const shot = h.captureMilestone('${MAPS.OLDALE_TOWN.name}');
        return { nav, stats, shot };
      })()`);
      stats = oldale.stats;
      if (oldale.shot) saveMilestoneShots(oldale.shot);
      if (!oldale.nav.reached) {
        blockers.push({ stage: 'oldale_town', reason: oldale.nav.reason, state: oldale.nav.state });
      } else {
        // Optional Step 3a: Oldale Pokémon Center (door at local 6, 16 -> layout 13, 23)
        const pokeCenter = await evalJs(`(() => {
          const h = window.__CAMPAIGN_HELPERS__;
          const stats = ${JSON.stringify(stats)};
          const nav = h.navigateUntil({
            targetGroup: ${MAPS.OLDALE_POKECENTER.mapGroup},
            targetNum: ${MAPS.OLDALE_POKECENTER.mapNum},
            maxIterations: 90,
            goalMode: 'tile',
            targetTile: { x: h.MAP_OFFSET + 6, y: h.MAP_OFFSET + 16 },
            stats,
          });
          if (!nav.reached) return { nav, stats, shot: null, exited: false };
          h.resolveLockOrBattle(stats);
          // Step north slightly inside for a nicer counter view if clear
          for (let i = 0; i < 2; i++) {
            const step = h.stepCardinal('up');
            stats.stepsTaken++;
            if (step.status !== 'moved') break;
          }
          const shot = h.captureMilestone('${MAPS.OLDALE_POKECENTER.name}');
          // Exit south back to Oldale Town
          const exit = h.navigateUntil({
            targetGroup: ${MAPS.OLDALE_TOWN.mapGroup},
            targetNum: ${MAPS.OLDALE_TOWN.mapNum},
            maxIterations: 40,
            goalMode: 'tile',
            targetTile: { x: h.MAP_OFFSET + 7, y: h.MAP_OFFSET + 8 },
            stats,
          });
          let exited = exit.reached;
          if (!exited) {
            const host = window.__EMERALD_WASM__;
            for (let i = 0; i < 12; i++) {
              const s = h.stepCardinal('down');
              stats.stepsTaken++;
              if (s.state?.mapGroup === 0 && s.state?.mapNum === 10) {
                exited = true;
                break;
              }
            }
            if (host.getState()?.mapGroup === 0 && host.getState()?.mapNum === 10) exited = true;
          }
          return { nav, stats, shot, exited, afterState: window.__EMERALD_WASM__.getState() };
        })()`);
        stats = pokeCenter.stats;
        if (pokeCenter.shot) {
          saveMilestoneShots(pokeCenter.shot);
          optionalInteriors.oldale_pokecenter = true;
        } else {
          blockers.push({
            stage: 'oldale_pokecenter',
            optional: true,
            reason: pokeCenter.nav.reason,
            state: pokeCenter.nav.state,
          });
        }

        // Optional Step 3b: Oldale Poké Mart (only if currently back in Oldale Town)
        if (pokeCenter.afterState?.mapGroup === 0 && pokeCenter.afterState?.mapNum === 10 || !pokeCenter.nav.reached) {
          const pokeMart = await evalJs(`(() => {
            const h = window.__CAMPAIGN_HELPERS__;
            const stats = ${JSON.stringify(stats)};
            const cur = window.__EMERALD_WASM__.getState();
            if (cur.mapGroup !== 0 || cur.mapNum !== 10) {
              return { nav: { reached: false, reason: 'not_in_oldale', state: cur }, stats, shot: null, exited: false, afterState: cur };
            }
            const nav = h.navigateUntil({
              targetGroup: ${MAPS.OLDALE_POKEMART.mapGroup},
              targetNum: ${MAPS.OLDALE_POKEMART.mapNum},
              maxIterations: 110,
              goalMode: 'tile',
              targetTile: { x: h.MAP_OFFSET + 14, y: h.MAP_OFFSET + 6 },
              stats,
            });
            if (!nav.reached) return { nav, stats, shot: null, exited: false, afterState: nav.state };
            h.resolveLockOrBattle(stats);
            for (let i = 0; i < 2; i++) {
              const step = h.stepCardinal('up');
              stats.stepsTaken++;
              if (step.status !== 'moved') break;
            }
            const shot = h.captureMilestone('${MAPS.OLDALE_POKEMART.name}');
            const exit = h.navigateUntil({
              targetGroup: ${MAPS.OLDALE_TOWN.mapGroup},
              targetNum: ${MAPS.OLDALE_TOWN.mapNum},
              maxIterations: 40,
              goalMode: 'tile',
              targetTile: { x: h.MAP_OFFSET + 3, y: h.MAP_OFFSET + 7 },
              stats,
            });
            let exited = exit.reached;
            if (!exited) {
              for (let i = 0; i < 12; i++) {
                const s = h.stepCardinal('down');
                stats.stepsTaken++;
                if (s.state?.mapGroup === 0 && s.state?.mapNum === 10) {
                  exited = true;
                  break;
                }
              }
            }
            return { nav, stats, shot, exited, afterState: window.__EMERALD_WASM__.getState() };
          })()`);
          stats = pokeMart.stats;
          if (pokeMart.shot) {
            saveMilestoneShots(pokeMart.shot);
            optionalInteriors.oldale_pokemart = true;
          } else {
            blockers.push({
              stage: 'oldale_pokemart',
              optional: true,
              reason: pokeMart.nav.reason,
              state: pokeMart.nav.state,
            });
          }
        }

        // Step 4: Navigate NORTH from Oldale Town (0, 10) -> Route 103 (0, 18)
        const r103 = await evalJs(`(() => {
          const h = window.__CAMPAIGN_HELPERS__;
          const stats = ${JSON.stringify(stats)};
          const cur = window.__EMERALD_WASM__.getState();
          if (cur.mapGroup !== 0 || cur.mapNum !== 10) {
            return { nav: { reached: false, reason: 'not_in_oldale', state: cur }, stats, shot: null };
          }
          const nav = h.navigateUntil({
            targetGroup: ${MAPS.ROUTE_103.mapGroup},
            targetNum: ${MAPS.ROUTE_103.mapNum},
            maxIterations: 160,
            goalMode: 'north_edge',
            stats,
          });
          if (!nav.reached) return { nav, stats, shot: null };
          for (let i = 0; i < 3; i++) {
            const lock = h.resolveLockOrBattle(stats);
            if (!lock.cleared) break;
            const step = h.stepCardinal('up');
            stats.stepsTaken++;
            if (step.status === 'map_change' || step.status === 'blocked') break;
          }
          h.resolveLockOrBattle(stats);
          const shot = h.captureMilestone('${MAPS.ROUTE_103.name}');
          return { nav, stats, shot };
        })()`);
        stats = r103.stats;
        if (r103.shot) saveMilestoneShots(r103.shot);
        if (!r103.nav.reached) {
          blockers.push({ stage: 'route_103', reason: r103.nav.reason, state: r103.nav.state });
        }
      }
    }
  }

  // Compute maxProgress by canonical campaign progression order.
  let maxProgress = null;
  let bestRank = -1;
  for (const m of reachedMilestones) {
    const rank = CAMPAIGN_RANK.get(mapKey(m.mapGroup, m.mapNum)) ?? -1;
    if (rank > bestRank) {
      bestRank = rank;
      maxProgress = {
        name: m.name,
        mapGroup: m.mapGroup,
        mapNum: m.mapNum,
        x: m.x,
        y: m.y,
      };
    }
  }

  const summary = {
    reachedMilestones,
    maxProgress,
    optionalInteriors,
    saveDump,
    stats,
    blockers,
    consoleErrors,
    consoleWarnings,
    failedRequests,
    shotsDir: SHOT_DIR,
  };

  console.log(JSON.stringify(summary, null, 2));

  if (consoleErrors.length > 0) throw new Error(`Console errors: ${consoleErrors.join('; ')}`);
  if (failedRequests.length > 0) throw new Error(`HTTP errors: ${failedRequests.join('; ')}`);
  const littleroot = reachedMilestones.find((m) => m.name === 'littleroot_town');
  if (!littleroot) {
    throw new Error('Failed to reach Littleroot Town through legitimate opening replay');
  }
  if (!littleroot.active3d) {
    throw new Error('First-person WebGL2 renderer was not active in Littleroot Town');
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closeBrowser?.();
  try {
    ws?.close();
  } catch {}
  try {
    chromeProc?.kill();
  } catch {}
  try {
    previewProc.kill();
  } catch {}
  await sleep(300);
  try {
    const profilePath = fs.realpathSync(userDataDir);
    if (
      path.dirname(profilePath) === fs.realpathSync(SHOT_DIR) &&
      path.basename(profilePath).startsWith('chrome_profile_')
    ) {
      await fs.promises.rm(profilePath, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 150,
      });
    }
  } catch (error) {
    console.warn('Temporary Chrome profile cleanup failed:', error.message);
  }
}

await Promise.all(
  [process.stdout, process.stderr].map(
    (stream) => new Promise((resolve) => stream.write('', resolve)),
  ),
);
process.exit(process.exitCode ?? 0);
