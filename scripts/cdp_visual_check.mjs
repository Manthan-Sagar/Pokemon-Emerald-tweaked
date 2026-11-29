import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT_DIR = path.join(process.env.TEMP || '.', 'emerald_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const previewProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort', '--host', '127.0.0.1'],
  {
    cwd: process.cwd(),
    stdio: 'ignore',
  },
);

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:4173/');
      if (r.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error('Vite preview did not start');
}
await waitForServer();

const userDataDir = path.join(SHOT_DIR, 'chrome_profile');
fs.mkdirSync(userDataDir, { recursive: true });

const chromeProc = spawn(
  CHROME_PATH,
  [
    '--headless=new',
    '--disable-gpu',
    '--remote-debugging-port=9229',
    `--user-data-dir=${userDataDir}`,
    '--window-size=900,720',
    'http://127.0.0.1:4173/',
  ],
  { stdio: 'ignore' },
);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9229/json');
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('4173'));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('Chrome CDP target did not appear');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(JSON.stringify(msg.params.exceptionDetails));
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        this.consoleErrors.push(msg.params.entry.text);
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalExpr(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    return r.result?.value;
  }
  async snap(name) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(SHOT_DIR, `${name}.png`);
    fs.writeFileSync(out, Buffer.from(data, 'base64'));
    console.log('Saved', out);
  }
  async tap(btn, steps = 4, dt = 50) {
    await this.evalExpr(`(() => { const a = window.__EMERALD_APP__; a.input.tapButton(${JSON.stringify(btn)}); for (let i=0;i<${steps};i++) a.step(${dt}); a.render(); })()`);
  }
  async walk(dir, tiles) {
    await this.evalExpr(`(() => { const a = window.__EMERALD_APP__; for (let t=0;t<${tiles};t++) { a.input.pressButton(${JSON.stringify(dir)}); for (let i=0;i<4;i++) a.step(50); a.input.releaseButton(${JSON.stringify(dir)}); a.step(20); } a.render(); })()`);
  }
  async waitWarp() {
    await this.evalExpr(`(() => { const a = window.__EMERALD_APP__; for (let i=0;i<12;i++) a.step(50); a.render(); })()`);
  }
  close() {
    this.ws.close();
  }
}

try {
  const wsUrl = await waitForTarget();
  const cdp = new CdpClient(wsUrl);
  await cdp.connect();
  // Wait for all Emerald PNGs to decode
  await sleep(2200);
  await cdp.evalExpr(`(() => { const a = window.__EMERALD_APP__; a.step(16); a.render(); })()`);
  await cdp.snap('01_title');

  // Title -> New Game -> Intro Birch
  await cdp.tap('a');
  await cdp.tap('a');
  await cdp.snap('02_intro_birch');

  // Advance to gender select
  for (let i = 0; i < 6; i++) await cdp.tap('a', 6, 80);
  await cdp.snap('03_intro_gender');

  // Pick Boy -> confirm BRENDAN -> finish outro -> 2F
  await cdp.tap('a', 2, 50);
  await cdp.tap('start', 2, 50);
  for (let i = 0; i < 10; i++) await cdp.tap('a', 6, 80);
  await cdp.snap('04_house_2f');

  // Walk to stairs -> 1F -> exit to Littleroot Town
  await cdp.walk('right', 5);
  await cdp.walk('up', 3);
  await cdp.waitWarp();
  await cdp.walk('down', 4);
  await cdp.walk('left', 3);
  await cdp.waitWarp();
  await cdp.snap('05_littleroot_town');

  // Walk up to Route 101 Birch rescue -> Starter Select
  await cdp.walk('right', 4);
  await cdp.walk('up', 8);
  await cdp.waitWarp();
  await cdp.walk('up', 2);
  await cdp.evalExpr(`(() => { const a = window.__EMERALD_APP__; for (let i=0;i<12;i++) a.step(50); a.render(); })()`);
  for (let i = 0; i < 10; i++) {
    const mode = await cdp.evalExpr(`window.__EMERALD_APP__.getMode()`);
    if (mode !== 'dialogue') break;
    await cdp.tap('a', 6, 80);
  }
  await cdp.snap('06_starter_select');

  // Pick Treecko -> Battle vs Zigzagoon
  await cdp.tap('a', 2, 50);
  await cdp.tap('a', 2, 50);
  await sleep(300);
  for (let i = 0; i < 12; i++) {
    const ui = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().battleUiMode`);
    if (ui === 'command') break;
    await cdp.tap('a', 6, 100);
  }
  await cdp.evalExpr(`window.__EMERALD_APP__.render()`);
  await cdp.snap('07_battle');

  // Win battle -> Birch Lab -> Start Menu -> Bag
  for (let s = 0; s < 50; s++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode !== 'battle') break;
    if (snap.battleUiMode === 'command') {
      await cdp.tap('a', 2, 50);
      await cdp.tap('a', 2, 50);
    } else {
      await cdp.tap('a', 6, 120);
    }
  }
  for (let i = 0; i < 30; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (!snap.scriptRunning && snap.mode === 'overworld') break;
    await cdp.tap('a', 6, 80);
  }
  await cdp.tap('start', 2, 50);
  await cdp.snap('08_start_menu');

  // Open POKéMON (cursor index 1)
  await cdp.tap('down', 1, 20);
  await cdp.tap('a', 2, 50);
  await cdp.snap('09_party');
  await cdp.tap('b', 2, 50);

  // Re-open Start Menu and open BAG (cursor index 2)
  await cdp.tap('start', 2, 50);
  await cdp.tap('down', 1, 20);
  await cdp.tap('a', 2, 50);
  await cdp.snap('10_bag');

  // New Lavaridge arc: Route 111 -> Route 112 -> Lavaridge Town -> Gym
  await cdp.tap('b', 2, 50);
  const warpShot = async (mapId, x, y, facing, name) => {
    await cdp.evalExpr(
      `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate(${JSON.stringify(mapId)}, ${x}, ${y}, ${JSON.stringify(facing)}, true); a.step(1400); a.render(); })()`,
    );
    await sleep(150);
    await cdp.snap(name);
  };
  await warpShot('route_111', 9, 20, 'up', '12_route111');
  await warpShot('route_112', 9, 15, 'up', '13_route112');
  await warpShot('lavaridge_town', 10, 14, 'up', '14_lavaridge_town');
  await warpShot('lavaridge_gym', 7, 4, 'up', '15_lavaridge_gym');

  // Mobile / touch-control layout + wiring check
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(350);
  const mobile = await cdp.evalExpr(`(() => {
    const controls = document.querySelector('.touch-controls');
    const style = controls ? getComputedStyle(controls) : null;
    const a = document.querySelector('[data-gba-button="a"]');
    const rect = a ? a.getBoundingClientRect() : null;
    return {
      display: style ? style.display : null,
      hasA: !!a,
      rect: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
    };
  })()`);
  console.log('Mobile controls:', mobile);
  await cdp.snap('11_mobile_touch');
  if (mobile && mobile.rect) {
    const x = mobile.rect.x + mobile.rect.w / 2;
    const y = mobile.rect.y + mobile.rect.h / 2;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1 }],
    });
    const pressed = await cdp.evalExpr(
      `document.querySelector('[data-gba-button="a"]').classList.contains('is-pressed')`,
    );
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(120);
    const released = await cdp.evalExpr(
      `!document.querySelector('[data-gba-button="a"]').classList.contains('is-pressed')`,
    );
    console.log('Touch A pressed/released:', pressed, released);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // Flannery encounter / battle intro
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('lavaridge_gym', 7, 3, 'up', false); a.step(200); a.render(); })()`,
  );
  await cdp.tap('a', 4, 80);
  for (let i = 0; i < 24; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.battleUiMode === 'command') break;
    await cdp.tap('a', 6, 100);
  }
  await cdp.snap('16_flannery_battle');

  console.log('Console errors:', cdp.consoleErrors.length, cdp.consoleErrors);
  cdp.close();
} finally {
  chromeProc.kill();
  previewProc.kill();
}
