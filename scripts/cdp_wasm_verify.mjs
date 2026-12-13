import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT_DIR = path.join(process.env.TEMP || '.', 'emerald_wasm_shots');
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

try {
  await waitForServer();

  chromeProc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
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
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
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
    const events = ${JSON.stringify(replayEvents)};
    let cur = 0;
    let outside = null;
    let clockAfter = null;
    for (const ev of events) {
      if (ev.frame > cur) {
        host.runFrames(ev.frame - cur);
        cur = ev.frame;
      }
      if (!outside && cur >= 4998) {
        outside = host.getState();
      }
      if (!clockAfter && cur >= 11320) {
        clockAfter = host.getState();
      }
      if (ev.type === 'button') {
        host.setButton(ev.arg1, ev.arg2 === 'on');
      }
    }
    host.renderFrame();
    const mudkipBattle = host.getState();

    return { outside, clockAfter, mudkipBattle };
  })()`);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, '02_mudkip_battle.png'), Buffer.from(shot2.data, 'base64'));

  const softResetState = await evalJs(`(async () => {
    const host = window.__EMERALD_WASM__;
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

  // Mobile touch viewport check
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const mobileLayout = await evalJs(`(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    touchDisplay: getComputedStyle(document.querySelector('.touch-controls')).display,
  }))()`);

  console.log(JSON.stringify({
    titleCheck,
    replayState,
    softResetState,
    mobileLayout,
    consoleErrors,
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
  if (!replayState?.mudkipBattle || replayState.mudkipBattle.starterMon !== 2) {
    throw new Error(`Expected Mudkip starter battle (starterMon=2), got ${JSON.stringify(replayState)}`);
  }
  if (!softResetState || softResetState.afterSoftResetFrame < 0 || softResetState.nonZero < 1000) {
    throw new Error(`SoftReset failed to return to intro: ${JSON.stringify(softResetState)}`);
  }
  if (mobileLayout.touchDisplay !== 'flex' || mobileLayout.scrollWidth > mobileLayout.innerWidth) {
    throw new Error(`Mobile touch layout broken: ${JSON.stringify(mobileLayout)}`);
  }
} finally {
  try { ws?.close(); } catch {}
  try { chromeProc?.kill(); } catch {}
  try { previewProc.kill(); } catch {}
}
