import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const requireWebGL = process.argv.includes('--webgl');
const SHOT_DIR = path.join(process.env.TEMP || '.', requireWebGL ? 'emerald_wasm_webgl_shots' : 'emerald_wasm_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const previewProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', '4174', '--strictPort', '--host', '127.0.0.1'],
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

const userDataDir = path.join(SHOT_DIR, 'chrome_profile');
fs.mkdirSync(userDataDir, { recursive: true });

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
      '--remote-debugging-port=9231',
      `--user-data-dir=${userDataDir}`,
      '--window-size=960,820',
      'http://127.0.0.1:4174/',
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = '';
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9231/json');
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

  // Parse full mudkip_starter.txt replay through Mudkip battle (frame 27228)
  const replayEvents = fs
    .readFileSync(path.join(process.cwd(), 'pokeemerald/tools/wasm_replays/mudkip_starter.txt'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/))
    .map((f) => ({ frame: Number(f[0]), type: f[1], arg1: f[2], arg2: f[3] }))
    .sort((a, b) => a.frame - b.frame || (a.type === 'button' ? -1 : 1));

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
  const replayState = await evalJs(`(async () => {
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
          const loseContext = canvas3d.getContext('webgl2')?.getExtension('WEBGL_lose_context');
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

    return { outside, clockAfter, overworldView, overworldPng, captures, contextRecovery, mudkipBattle, inBattle,
      battle2d: !host.isFirstPersonActive() && !document.getElementById('game-canvas').hidden };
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
    for (let tap = 0; tap < 240 && inBattle(); tap++) {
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
    const { TrySavingData } = window.pokeemerald.instance.exports;
    const tap = (button, wait = 24) => {
      host.setButton(button, true);
      host.runFrames(2);
      host.setButton(button, false);
      host.runFrames(wait);
    };
    const inLab = (state) => state?.mapGroup === 1 && state.mapNum === 4;
    for (let i = 0; i < 100 && !inLab(host.getState()); i++) tap('a', 32);
    const before = host.getState();
    if (!inLab(before)) return { stage: 'lab arrival', before };

    // Use the engine's normal Flash write so this round-trip is independent of menu timing.
    host.setViewMode('2d', false);
    const status = TrySavingData(0);
    if (status !== 1) return { stage: 'flash write', status, before };
    const bytes = host.getFlashBytes();
    const uploaded = await host.uploadSave(bytes);
    if (!uploaded.ok) return { stage: 'save validation', uploaded, before };
    host.runFrames(620);
    tap('start', 60);
    for (let i = 0; i < 45 && !inLab(host.getState()); i++) tap('a', 32);
    const continued = host.getState();
    host.renderFrame();
    return { stage: 'continue', before, continued,
      matched: inLab(continued) && continued.trainerId === before.trainerId && continued.starterMon === before.starterMon };
  })()`);
  const saveShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '05_save_continue.png'), Buffer.from(saveShot.data, 'base64'));

  const softResetState = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
    host.setViewMode('2d', false);
    // Test SoftReset (A+B+Start+Select = 0x0f) returns cleanly to boot and reaches intro
    host.runFrames(2, 0x0f);
    await new Promise((r) => setTimeout(r, 400));
    const afterSoftResetFrame = host.getState()?.frame ?? -1;
    host.runFrames(620);
    host.renderFrame();
    const data = host.ctx.getImageData(0, 0, 240, 160).data;
    let nonZero = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i+1] !== 0 || data[i+2] !== 0) nonZero++;
    }
    return { afterSoftResetFrame, nonZero };
  })()`);

  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '03_after_soft_reset.png'), Buffer.from(shot3.data, 'base64'));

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
    softResetState,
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
  if (!replayState?.inBattle || !replayState.battle2d || replayState.mudkipBattle?.starterMon !== 2) {
    throw new Error(`Expected Mudkip starter battle (starterMon=2), got ${JSON.stringify(replayState)}`);
  }
  if (!firstVictory.finished || firstVictory.outcome !== 1) {
    throw new Error(`The first battle did not end in a win: ${JSON.stringify(firstVictory)}`);
  }
  if (!saveRoundTrip.matched) throw new Error(`Save/Continue check failed: ${JSON.stringify(saveRoundTrip)}`);
  const overworld = replayState.overworldView;
  if (overworld.active3d !== requireWebGL || overworld.visible3d !== requireWebGL || overworld.visible2d === requireWebGL) {
    throw new Error(`Unexpected overworld render mode: ${JSON.stringify(overworld)}`);
  }
  if (requireWebGL && (!replayState.contextRecovery?.fellBack || !replayState.contextRecovery.resumed)) {
    throw new Error(`Unexpected WebGL recovery: ${JSON.stringify(replayState.contextRecovery)}`);
  }
  if (!softResetState || softResetState.afterSoftResetFrame < 0 || softResetState.nonZero < 1000) {
    throw new Error(`SoftReset failed to return to intro: ${JSON.stringify(softResetState)}`);
  }
  for (const layout of mobileLayouts) {
    if (layout.touchDisplay !== 'flex' || layout.scrollWidth > layout.width) {
      throw new Error(`Mobile touch layout broken: ${JSON.stringify(layout)}`);
    }
  }
} finally {
  await closeBrowser?.();
  try { ws?.close(); } catch {}
  try { chromeProc?.kill(); } catch {}
  try { previewProc.kill(); } catch {}
}
