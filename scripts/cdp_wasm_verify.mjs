import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const requireWebGL = process.argv.includes('--webgl');
const survey = process.argv.includes('--survey');
const checkpointFlag = process.argv.indexOf('--checkpoint');
const checkpointFile = checkpointFlag === -1 ? null : process.argv[checkpointFlag + 1];
if (checkpointFlag !== -1 && (!checkpointFile || checkpointFile.startsWith('--'))) {
  throw new Error('Pass a local .sav path after --checkpoint');
}
if (checkpointFile && fs.statSync(checkpointFile).size !== 0x20000) {
  throw new Error('The checkpoint must be a 128 KiB Flash save');
}
if (survey && (!requireWebGL || !checkpointFile)) throw new Error('Use --survey with --webgl --checkpoint <local.sav>');
const SHOT_DIR = path.join(os.tmpdir(), requireWebGL ? 'emerald_wasm_webgl_shots' : 'emerald_wasm_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const previewProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', '4174', '--strictPort', '--host', '127.0.0.1',
    ...(process.env.SURVEY_DIST ? ['--outDir', process.env.SURVEY_DIST] : [])],
  { cwd: process.cwd(), stdio: 'ignore' },
);

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:4174/');
      if (r.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error('Vite preview did not start on 4174');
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
      ...(requireWebGL
        ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : ['--disable-webgl']),
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--window-size=960,820',
      'http://127.0.0.1:4174/',
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = '';
  for (let i = 0; i < 40; i++) {
    try {
      const portFile = fs.readFileSync(path.join(userDataDir, 'DevToolsActivePort'), 'utf8');
      const port = Number(portFile.split(/\r?\n/, 1)[0]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid CDP port');
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('4174'));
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

  async function evalJs(expression, timeout) {
    const res = await send('Runtime.evaluate', {
      expression,
      timeout,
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

  // Wait for window.pokeemerald to boot
  let booted = false;
  for (let i = 0; i < 60; i++) {
    booted = await evalJs('Boolean(window.pokeemerald && window.__EMERALD_WASM__)');
    if (booted) break;
    await sleep(250);
  }
  if (!booted) throw new Error('pokeemerald.wasm failed to boot in Chrome');
  // The replay advances exact emulated frame counts, so pause the display loop.
  await evalJs('window.requestAnimationFrame = () => 0');

  // The opening seeds its RNG from WasmGetMicros. Match the campaign replay's
  // emulated clock so slower GPUs do not change NPC paths between button presses.
  const replayOpening = expression => evalJs(`(async () => {
    const clock = Object.getOwnPropertyDescriptor(performance, 'now');
    Object.defineProperty(performance, 'now', {
      configurable: true, value: () => (window.__EMERALD_WASM__.getState()?.frame ?? 0) * 1000 / 60,
    });
    try { return await ${expression}; }
    finally {
      if (clock) Object.defineProperty(performance, 'now', clock);
      else delete performance.now;
    }
  })()`);

  // Parse full mudkip_starter.txt replay through Mudkip battle (frame 27228)
  const replayEvents = fs
    .readFileSync(path.join(process.cwd(), 'pokeemerald/tools/wasm_replays/mudkip_starter.txt'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/))
    .map((f) => ({ frame: Number(f[0]), type: f[1], arg1: f[2], arg2: f[3] }))
    // Preserve file order on ties. A capture swaps view modes, which clears
    // held directions, so keep it before the next movement on the same frame.
    .sort((a, b) => a.frame - b.frame);

  const titleCheck = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
    await host.resetSave();
    host.runFrames(620);
    host.renderFrame();
    const data = host.ctx.getImageData(0, 0, 240, 160).data;
    let nonZero = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i+1] !== 0 || data[i+2] !== 0) nonZero++;
    }
    const audioStatus = await fetch('./emerald-audio-index.json').then((r) => r.ok ? r.json() : null);
    const soundBtn = document.getElementById('toggle-sound');
    const beforeMute = soundBtn?.textContent;
    soundBtn?.click();
    const afterMute = soundBtn?.textContent;
    soundBtn?.click();
    return {
      nonZero,
      status: document.getElementById('wasm-status')?.textContent,
      audioSongs: audioStatus?.songs?.length ?? 0,
      audioCries: audioStatus?.cries?.length ?? 0,
      soundToggle: [beforeMute, afterMute],
      rtcMinutes: window.pokeemerald.instance.exports.RtcGetMinuteCount?.() ?? 0,
    };
  })()`);

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '01_title.png'), Buffer.from(shot1.data, 'base64'));

  // Reset cleanly and replay full mudkip_starter.txt through Birch rescue & Mudkip battle
  const replayState = await replayOpening(`(async () => {
    const host = window.__EMERALD_WASM__;
    await host.resetSave();
    host.setViewMode('2d', false);
    const events = ${JSON.stringify(replayEvents)};
    let cur = 0;
    let outside = null;
    let clockAfter = null;
    let overworldView = null;
    let overworldPng = null;
    let contextRecovery = null;
    const captures = [];
    const visualCheckpoints = new Set(['truck-clear', 'after-clock', 'rival-room', 'route-blocker-cleared', 'bag-open']);
    for (const ev of events) {
      if (ev.frame > cur) {
        host.runFrames(ev.frame - cur);
        cur = ev.frame;
      }
      if (!outside && cur >= 4998) {
        outside = host.getState();
        host.setViewMode('fp', false);
        const canvas3d = document.getElementById('game-canvas-3d');
        const canvas2d = document.getElementById('game-canvas');
        overworldView = {
          active3d: host.isFirstPersonActive(),
          visible3d: !canvas3d.hidden,
          visible2d: !canvas2d.hidden,
        };
        const activeCanvas = canvas3d.hidden ? canvas2d : canvas3d;
        overworldPng = activeCanvas.toDataURL('image/png').split(',')[1];
        if (${requireWebGL}) {
          const gl = canvas3d.getContext('webgl2');
          const beforeLoss = gl.getError();
          const loseContext = gl.getExtension('WEBGL_lose_context');
          if (!loseContext) throw new Error('Cannot verify WebGL context recovery');
          const waitFor = (type) => new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(type + ' timed out')), 8000);
            canvas3d.addEventListener(type, () => { clearTimeout(timer); resolve(); }, { once: true });
          });
          const lost = waitFor('webglcontextlost');
          loseContext.loseContext();
          await lost;
          host.renderFrame();
          const fellBack = !host.isFirstPersonActive() && !canvas2d.hidden && canvas3d.hidden;
          await new Promise(resolve => setTimeout(resolve, 100));
          const restored = waitFor('webglcontextrestored');
          loseContext.restoreContext();
          await restored;
          host.renderFrame();
          contextRecovery = {
            beforeLoss, afterRestore: gl.getError(),
            fellBack,
            resumed: host.isFirstPersonActive() && canvas2d.hidden && !canvas3d.hidden,
            webglAvailable: window.pokeemerald.isWebGLActive(),
          };
        }
        host.setViewMode('2d', false);
      }
      if (!clockAfter && cur >= 11320) {
        clockAfter = host.getState();
      }
      if (ev.type === 'button') {
        host.setButton(ev.arg1, ev.arg2 === 'on');
      } else if (${requireWebGL} && ev.type === 'screenshot' && visualCheckpoints.has(ev.arg1)) {
        host.setViewMode('fp', false);
        const canvas2d = document.getElementById('game-canvas');
        const canvas3d = document.getElementById('game-canvas-3d');
        const canvas = canvas3d.hidden ? canvas2d : canvas3d;
        captures.push({
          name: ev.arg1,
          active3d: host.isFirstPersonActive(),
          png: canvas.toDataURL('image/png').split(',')[1],
        });
        host.setViewMode('2d', false);
      }
    }
    host.setViewMode('fp', false);
    const mudkipBattle = host.getState();
    const { gMain, memory } = window.pokeemerald.instance.exports;
    const inBattle = (new Uint8Array(memory.buffer)[Number(gMain.value) + 0x439] & 0x02) !== 0;

    const cursor = () => new Uint8Array(memory.buffer)[window.pokeemerald.instance.exports.gMoveSelectionCursor.value];
    const selected = cursor();
    host.setViewMode('2d', false);
    const battle2d = !host.isFirstPersonActive() && !document.getElementById('game-canvas').hidden;
    host.setViewMode('fp', false);
    const battle3d = host.isFirstPersonActive() && !document.getElementById('game-canvas-3d').hidden;
    return { outside, clockAfter, overworldView, overworldPng, captures, contextRecovery, mudkipBattle, inBattle,
      battle2d, battle3d, movePreserved: selected === cursor() };
  })()`);
  const { overworldPng, captures, ...replaySummary } = replayState;
  fs.writeFileSync(path.join(SHOT_DIR, '04_overworld.png'), Buffer.from(overworldPng, 'base64'));
  for (const { name, png } of captures) {
    fs.writeFileSync(path.join(SHOT_DIR, `checkpoint_${name}.png`), Buffer.from(png, 'base64'));
  }

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '02_mudkip_battle.png'), Buffer.from(shot2.data, 'base64'));

  const firstVictory = await evalJs(`(() => {
    const host = window.__EMERALD_WASM__;
    const { gMain, gBattleOutcome, memory } = window.pokeemerald.instance.exports;
    const bytes = new Uint8Array(memory.buffer);
    const inBattle = () => (bytes[Number(gMain.value) + 0x439] & 0x02) !== 0;
    // Misses and debuffs can push a winning fight past 6,240 frames.
    // Stop on the actual battle exit, before the lab dialogue starts.
    for (let tap = 0; tap < 600 && inBattle(); tap++) {
      host.setButton('a', true);
      host.runFrames(2);
      host.setButton('a', false);
      host.runFrames(24);
    }
    host.renderFrame();
    return { finished: !inBattle(), outcome: bytes[Number(gBattleOutcome.value)], state: host.getState() };
  })()`);

  const saveRoundTrip = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
    const exports = window.pokeemerald.instance.exports;
    const { ArePlayerFieldControlsLocked, ScriptContext_IsEnabled, FlagGet } = exports;
    const tap = (button, wait = 24) => {
      host.setButton(button, true);
      host.runFrames(2);
      host.setButton(button, false);
      host.runFrames(wait);
    };
    const inLab = (state) => state?.mapGroup === 1 && state.mapNum === 4;
    const fieldReady = () => !ArePlayerFieldControlsLocked() && !ScriptContext_IsEnabled();
    const isOverworld = () => host.firstPerson.isInOverworld(window.pokeemerald.instance.exports, host.views);
    host.setViewMode('2d', false);
    for (let i = 0; i < 100 && !inLab(host.getState()); i++) tap('a', 32);
    if (!inLab(host.getState())) return { stage: 'lab arrival', state: host.getState() };

    // Decline the nickname, then accept the rival prompt to restore field controls.
    for (let i = 0; i < 45; i++) tap('b', 32);
    for (let i = 0; i < 100 && !(fieldReady() && host.getState().birchLabState === 3); i++) tap('a', 32);
    if (!fieldReady() || host.getState().birchLabState !== 3) {
      return { stage: 'post-battle dialogue', state: host.getState() };
    }
    const beforeStep = host.getState();
    host.setButton('down', true);
    host.runFrames(16);
    host.setButton('down', false);
    host.runFrames(16);
    const before = host.getState();
    if (before.objectY !== beforeStep.objectY + 1) return { stage: 'lab movement', beforeStep, before };

    tap('start', 40);
    // Save follows the Bag, trainer card, and any unlocked list entries.
    const saveIndex = 2 + FlagGet(0x860) + FlagGet(0x861) + FlagGet(0x862);
    for (let i = 0; i < saveIndex; i++) tap('down', 16);
    tap('a', 200);
    for (let i = 0; i < 16 && !host.getFlashBytes().some(byte => byte !== 0xff); i++) tap('a', 80);
    const bytes = host.getFlashBytes();
    const uploaded = await host.uploadSave(bytes);
    if (!uploaded.ok) return { stage: 'in-game Save or import', uploaded, before };
    host.runFrames(620);
    tap('start', 60);
    for (let i = 0; i < 45 && !isOverworld(); i++) tap('a', 32);
    const continued = host.getState();
    host.renderFrame();
    return { stage: 'continue', before, continued,
      matched: isOverworld() && inLab(continued) && continued.objectX === before.objectX && continued.objectY === before.objectY &&
        continued.trainerId === before.trainerId && continued.starterMon === before.starterMon };
  })()`);
  const saveShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '05_save_continue.png'), Buffer.from(saveShot.data, 'base64'));

  const labExit = saveRoundTrip.matched ? await evalJs(`(() => {
    const host = window.__EMERALD_WASM__;
    host.setViewMode(${requireWebGL} ? 'fp' : '2d', false);
    const walk = ${requireWebGL} ? 'up' : 'down';
    for (let i = 0; i < 12 && host.getState().mapGroup === 1; i++) {
      host.setButton(walk, true);
      host.runFrames(16);
      host.setButton(walk, false);
      host.runFrames(12);
      host.renderFrame();
    }
    host.runFrames(90);
    host.renderFrame();
    const state = host.getState();
    const active3d = host.isFirstPersonActive();
    return { passed: state.mapGroup === 0 && state.mapNum === 9 && active3d === ${requireWebGL}, active3d, state };
  })()`) : null;
  if (labExit?.passed) {
    const exitShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, '05b_lab_exit.png'), Buffer.from(exitShot.data, 'base64'));
  }

  const softResetState = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
    host.setViewMode('2d', false);
    const beforeReset = window.pokeemerald.instance;
    // SoftReset (A+B+Start+Select) must replace the running WASM instance.
    host.runFrames(2, 0x0f);
    for (let i = 0; i < 40 && window.pokeemerald.instance === beforeReset; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const rebooted = window.pokeemerald.instance !== beforeReset;
    const afterSoftResetFrame = host.getState()?.frame ?? -1;
    host.runFrames(620);
    host.renderFrame();
    const data = host.ctx.getImageData(0, 0, 240, 160).data;
    let nonZero = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i+1] !== 0 || data[i+2] !== 0) nonZero++;
    }
    return { rebooted, afterSoftResetFrame, nonZero };
  })()`);

  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '03_after_soft_reset.png'), Buffer.from(shot3.data, 'base64'));

  let firstPersonMovement = null;
  if (requireWebGL) {
    const branchFrames = [20574, 20652, 20756, 20886, 23126, 23152];
    const checkpointButtons = replayEvents.filter((ev) => ev.type === 'button' && ev.frame < branchFrames.at(-1));
    firstPersonMovement = await replayOpening(`(async () => {
      const host = window.__EMERALD_WASM__;
      const keys = ${JSON.stringify(checkpointButtons)};
      await host.resetSave();
      const { ArePlayerFieldControlsLocked, GetPlayerFacingDirection, MapGridGetCollisionAt,
        MapGridGetMetatileBehaviorAt, ScriptContext_IsEnabled } = window.pokeemerald.instance.exports;
      const directions = [null, [0, 1], [0, -1], [-1, 0], [1, 0]];
      let frame = 0;
      let nextKey = 0;
      let before;
      let turn;
      for (const branch of ${JSON.stringify(branchFrames)}) {
        while (nextKey < keys.length && keys[nextKey].frame < branch) {
          const key = keys[nextKey++];
          host.runFrames(key.frame - frame);
          host.setButton(key.arg1, key.arg2 === 'on');
          frame = key.frame;
        }
        host.runFrames(branch - frame);
        frame = branch;
        before = host.getState();
        const facing = directions[GetPlayerFacingDirection()];
        if (!facing || before.mapGroup !== 0 || before.mapNum !== 9 ||
            ArePlayerFieldControlsLocked() || ScriptContext_IsEnabled()) continue;
        const [fx, fy] = facing;
        turn = [
          { key: 'ArrowLeft', dx: fy, dy: -fx },
          { key: 'ArrowRight', dx: -fy, dy: fx },
        ].find(({ dx, dy }) => {
          const x = before.objectX + dx;
          const y = before.objectY + dy;
          return MapGridGetCollisionAt(x, y) === 0 && MapGridGetMetatileBehaviorAt(x, y) === 0;
        });
        if (turn) break;
      }
      if (!turn) return { passed: false, stage: 'find an unlocked outdoor checkpoint', before };

      const sendKey = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
      sendKey('keydown', 'KeyV');
      sendKey('keyup', 'KeyV');
      const active3d = host.isFirstPersonActive();
      if (!active3d) return { passed: false, stage: 'activate first-person', before };

      const { key, dx, dy } = turn;
      sendKey('keydown', key);
      sendKey('keyup', key);
      host.runFrames(8);
      host.renderFrame();
      const afterTurn = host.getState();

      sendKey('keydown', 'ArrowUp');
      host.runFrames(16);
      sendKey('keyup', 'ArrowUp');
      host.runFrames(12);
      host.renderFrame();
      const afterWalk = host.getState();
      const turnedInPlace = before.objectX === afterTurn.objectX && before.objectY === afterTurn.objectY;
      const walkedForward = afterWalk.objectX === before.objectX + dx && afterWalk.objectY === before.objectY + dy;
      return {
        passed: turnedInPlace && walkedForward && host.isFirstPersonActive(),
        turnedInPlace, walkedForward, frame, turn,
        before: [before.objectX, before.objectY],
        afterTurn: [afterTurn.objectX, afterTurn.objectY],
        afterWalk: [afterWalk.objectX, afterWalk.objectY],
      };
    })()`);
    const movementShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, '06_first_person_movement.png'), Buffer.from(movementShot.data, 'base64'));
  }

  let importedCheckpoint = null;
  if (checkpointFile) {
    const encoded = fs.readFileSync(checkpointFile).toString('base64');
    importedCheckpoint = await evalJs(`(async () => {
      const host = window.__EMERALD_WASM__;
      const save = Uint8Array.from(atob(${JSON.stringify(encoded)}), byte => byte.charCodeAt(0));
      const result = await host.uploadSave(save);
      if (!result.ok) return { passed: false, stage: 'import', error: result.error };
      const exports = window.pokeemerald.instance.exports;

      const tap = (button) => {
        host.setButton(button, true);
        host.runFrames(2);
        host.setButton(button, false);
        host.runFrames(60);
      };
      host.setViewMode('2d', false);
      host.runFrames(620);
      tap('start');
      const isOverworld = () => host.firstPerson.isInOverworld(exports, host.views);
      for (let i = 0; i < 30 && !isOverworld(); i++) tap('a');
      if (!isOverworld()) return { passed: false, stage: 'continue into overworld' };

      host.setViewMode('fp', false);
      host.renderFrame();
      const active3d = host.isFirstPersonActive();
      const { mapGroup, mapNum, objectX, objectY } = host.getState();
      return { passed: active3d === ${requireWebGL}, stage: 'render checkpoint', active3d,
        mapGroup, mapNum, objectX, objectY };
    })()`);
    const checkpointShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, '07_imported_checkpoint.png'), Buffer.from(checkpointShot.data, 'base64'));
    if (importedCheckpoint.active3d && process.argv.includes('--look')) {
      const bounds = await evalJs("document.getElementById('game-canvas-3d').getBoundingClientRect().toJSON()");
      const mouse = (type, u, v) => send('Input.dispatchMouseEvent', {
        type, x: bounds.x + u*bounds.width, y: bounds.y + v*bounds.height,
        button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1,
      });
      const readLook = () => evalJs(`(() => {
        const host = window.__EMERALD_WASM__;
        host.renderFrame();
        const {yaw, pitch} = host.firstPerson.look;
        return { yaw, pitch, facing: host.firstPerson.getFacing(), active: host.isFirstPersonActive() };
      })()`);
      const before = await readLook();
      await mouse('mousePressed',0.25,0.6);
      await mouse('mouseMoved',0.75,0.42);
      const during = await readLook();
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOT_DIR, '08_look.png'), Buffer.from(shot.data,'base64'));
      await mouse('mouseReleased',0.75,0.42);
      await sleep(300);
      for (let i=0;i<5;i++) { await readLook(); await sleep(70); }
      const after = await readLook();
      importedCheckpoint.look = { before, during, after };
      if (!during.active || during.yaw < 1.4 || during.pitch < 0.25 ||
          Math.abs(after.yaw) > 0.1 || before.facing !== during.facing || before.facing !== after.facing) {
        throw new Error('Drag look failed ' + JSON.stringify(importedCheckpoint.look));
      }
    }
  }

  let fieldSurvey;
  if (survey && importedCheckpoint?.passed) {
    const { runFieldSurvey } = await import('./fieldSurvey.mjs');
    fieldSurvey = await runFieldSurvey(evalJs, SHOT_DIR,
      process.argv.find(arg => arg.startsWith('--maps='))?.slice(7), process.argv.includes('--paired'));
  }
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const mobileLayouts = [];
  for (const [width, height] of [[390, 844], [844, 390]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    mobileLayouts.push(await evalJs(`(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      touchDisplay: getComputedStyle(document.querySelector('.touch-controls')).display,
    }))()`));
  }

  console.log(JSON.stringify({
    titleCheck,
    replayState: { ...replaySummary, checkpoints: captures.map(({ name, active3d }) => ({ name, active3d })) },
    firstVictory,
    saveRoundTrip,
    labExit,
    softResetState,
    firstPersonMovement,
    importedCheckpoint,
    fieldSurvey,
    mobileLayouts,
    consoleErrors,
    consoleWarnings,
    failedRequests,
    shotsDir: SHOT_DIR,
  }, null, 2));

  if (consoleErrors.length > 0) throw new Error(`Console errors: ${consoleErrors.join('; ')}`);
  if (failedRequests.length > 0) throw new Error(`HTTP errors: ${failedRequests.join('; ')}`);
  if (titleCheck.nonZero < 1000) throw new Error(`Canvas appears blank: nonZero=${titleCheck.nonZero}`);
  if (titleCheck.audioSongs < 500 || titleCheck.audioCries < 380) {
    throw new Error(`Audio pack incomplete: ${JSON.stringify(titleCheck)}`);
  }
  if (titleCheck.rtcMinutes <= 0) {
    throw new Error(`RTC appears frozen: rtcMinutes=${titleCheck.rtcMinutes}`);
  }
  if (!replayState?.inBattle || !replayState.battle2d || replayState.battle3d !== requireWebGL
    || !replayState.movePreserved || replayState.mudkipBattle?.starterMon !== 2) {
    throw new Error(`Expected Mudkip starter battle (starterMon=2), got ${JSON.stringify(replaySummary)}`);
  }
  if (!firstVictory.finished || firstVictory.outcome !== 1) {
    throw new Error(`The first battle did not end in a win: ${JSON.stringify(firstVictory)}`);
  }
  if (!saveRoundTrip.matched) throw new Error(`Save/Continue check failed: ${JSON.stringify(saveRoundTrip)}`);
  if (!labExit?.passed) throw new Error(`Lab exit check failed: ${JSON.stringify(labExit)}`);
  const overworld = replayState.overworldView;
  if (overworld.active3d !== requireWebGL || overworld.visible3d !== requireWebGL || overworld.visible2d === requireWebGL) {
    throw new Error(`Unexpected overworld render mode: ${JSON.stringify(overworld)}`);
  }
  if (requireWebGL && (!replayState.contextRecovery?.fellBack || !replayState.contextRecovery.resumed ||
      replayState.contextRecovery.beforeLoss || replayState.contextRecovery.afterRestore)) {
    throw new Error(`Unexpected WebGL recovery: ${JSON.stringify(replayState.contextRecovery)}`);
  }
  if (requireWebGL && !firstPersonMovement?.passed) {
    throw new Error(`First-person turn/walk check failed: ${JSON.stringify(firstPersonMovement)}`);
  }
  if (checkpointFile && !importedCheckpoint?.passed) {
    throw new Error(`Checkpoint check failed: ${JSON.stringify(importedCheckpoint)}`);
  }
  if (fieldSurvey?.initialError) throw new Error('GL error before survey: ' + fieldSurvey.initialError);
  if (fieldSurvey?.failures.length) throw new Error('Scene failures recorded in ' + fieldSurvey.report);
  if (!softResetState.rebooted || softResetState.afterSoftResetFrame !== 0 || softResetState.nonZero < 1000) {
    throw new Error(`SoftReset failed to return to intro: ${JSON.stringify(softResetState)}`);
  }
  for (const layout of mobileLayouts) {
    if (layout.touchDisplay !== 'flex' || layout.scrollWidth > layout.width) {
      throw new Error(`Mobile touch layout broken: ${JSON.stringify(layout)}`);
    }
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closeBrowser?.();
  try { ws?.close(); } catch {}
  try { chromeProc?.kill(); } catch {}
  try { previewProc.kill(); } catch {}
  try {
    const profilePath = fs.realpathSync(userDataDir);
    if (path.dirname(profilePath) === fs.realpathSync(SHOT_DIR) && path.basename(profilePath).startsWith('chrome_profile_')) {
      await fs.promises.rm(profilePath, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    }
  } catch (error) {
    console.warn('Temporary Chrome profile cleanup failed:', error.message);
  }
}

// A closing CDP socket may keep the Node event loop alive after Chrome exits.
await Promise.all([process.stdout, process.stderr].map(
  (stream) => new Promise((resolve) => stream.write('', resolve)),
));
process.exit(process.exitCode ?? 0);
