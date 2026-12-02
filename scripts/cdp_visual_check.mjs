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
    this.httpErrors = [];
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
      } else if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        this.httpErrors.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Network.enable');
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

  // Mobile / touch-control layout + wiring check across portrait, landscape, and tablet
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const checkTouchViewport = async (width, height, shotName) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: width < 900,
    });
    await sleep(250);
    const layout = await cdp.evalExpr(`(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const canvas = document.getElementById('game-canvas');
      const cr = canvas ? canvas.getBoundingClientRect() : null;
      const btns = [...document.querySelectorAll('[data-gba-button]')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-gba-button'),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          w: r.width,
          h: r.height,
        };
      });
      const overlaps = (a, b) =>
        a.left < b.right - 0.5 &&
        a.right > b.left + 0.5 &&
        a.top < b.bottom - 0.5 &&
        a.bottom > b.top + 0.5;
      const outOfBounds = btns.filter(
        (b) => b.w <= 0 || b.h <= 0 || b.left < 0 || b.top < 0 || b.right > vw || b.bottom > vh,
      );
      const canvasOverlaps = cr ? btns.filter((b) => overlaps(b, cr)).map((b) => b.id) : [];
      const pairOverlaps = [];
      for (let i = 0; i < btns.length; i++) {
        for (let j = i + 1; j < btns.length; j++) {
          if (overlaps(btns[i], btns[j])) {
            pairOverlaps.push(btns[i].id + ':' + btns[j].id);
          }
        }
      }
      const aBtn = btns.find((b) => b.id === 'a');
      const canvasAspect = cr && cr.height > 0 ? cr.width / cr.height : 0;
      return { vw, vh, count: btns.length, outOfBounds, canvasOverlaps, pairOverlaps, canvasAspect, aBtn };
    })()`);
    console.log(`Touch layout ${width}x${height}:`, layout);
    if (
      layout.count !== 8 ||
      layout.outOfBounds.length > 0 ||
      layout.canvasOverlaps.length > 0 ||
      layout.pairOverlaps.length > 0 ||
      Math.abs(layout.canvasAspect - 1.5) > 0.03
    ) {
      throw new Error(`Touch layout failed at ${width}x${height}: ${JSON.stringify(layout)}`);
    }
    if (shotName) await cdp.snap(shotName);
    if (layout.aBtn) {
      const x = layout.aBtn.left + layout.aBtn.w / 2;
      const y = layout.aBtn.top + layout.aBtn.h / 2;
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
      console.log(`Touch A (${width}x${height}) pressed/released:`, pressed, released);
      if (!pressed || !released) {
        throw new Error(`Touch A press/release failed at ${width}x${height}`);
      }
    }
    return layout;
  };

  await checkTouchViewport(390, 844, '11_mobile_touch');
  await checkTouchViewport(667, 375, null);
  await checkTouchViewport(844, 390, '11b_mobile_landscape');
  await checkTouchViewport(1024, 768, '11c_tablet_touch');
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // Flannery encounter -> defeat Flannery -> verify Heat Badge + TM50 Overheat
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

  for (let s = 0; s < 160; s++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode !== 'battle') break;
    if (snap.battleUiMode === 'command') {
      await cdp.evalExpr(`(() => {
        const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
        if (bs) {
          const eIdx = bs.enemy.activeIndices[0] ?? 0;
          if (bs.enemy.party[eIdx]) bs.enemy.party[eIdx].currentHp = 1;
          const pIdx = bs.player.activeIndices[0] ?? 0;
          const pMon = bs.player.party[pIdx];
          if (pMon) {
            pMon.stats.hp = 999;
            pMon.stats.atk = 999;
            pMon.stats.spa = 999;
            pMon.stats.spe = 999;
            pMon.currentHp = 999;
          }
        }
      })()`);
      await cdp.tap('a', 2, 50);
      await cdp.tap('a', 2, 50);
    } else {
      await cdp.tap('a', 6, 120);
    }
  }
  for (let i = 0; i < 40; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (!snap.scriptRunning && snap.mode === 'overworld') break;
    await cdp.tap('a', 6, 80);
  }
  const afterFlannery = await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const snap = a.getDebugSnapshot();
    const save = a.getSaveState();
    return {
      mode: snap.mode,
      badges: snap.badges,
      heatBadgeFlag: Boolean(snap.flags.heat_badge),
      tm50Qty: save?.bag?.tm50_overheat ?? 0,
    };
  })()`);
  console.log('After Flannery:', afterFlannery);
  if (
    !afterFlannery.badges.includes('heat') ||
    !afterFlannery.heatBadgeFlag ||
    afterFlannery.tm50Qty < 1
  ) {
    throw new Error(`Flannery reward verification failed: ${JSON.stringify(afterFlannery)}`);
  }

  // Phase 2 maps: Route 113 + Fallarbor Town + Cable Car -> Mt. Chimney (Tabitha) -> Jagged Pass -> Lavaridge
  await warpShot('route_113', 12, 10, 'left', '17_route113');
  await warpShot('fallarbor_town', 10, 10, 'left', '18_fallarbor_town');

  // Walk into Route 112 Cable Car door (15, 3) -> mt_chimney
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_112', 15, 4, 'up', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('up', 1);
  await cdp.waitWarp();
  const afterCableCar = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (afterCableCar !== 'mt_chimney') {
    throw new Error(`Expected Cable Car warp to mt_chimney, got ${afterCableCar}`);
  }
  await warpShot('mt_chimney', 10, 8, 'up', '19_mt_chimney');

  // Interactive Tabitha battle on Mt. Chimney -> verify magma_admin battle & mt_chimney_cleared flag
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('mt_chimney', 10, 4, 'up', false); a.step(50); a.render(); })()`,
  );
  await cdp.tap('a', 6, 80);
  for (let i = 0; i < 24; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.battleUiMode === 'command') break;
    await cdp.tap('a', 6, 100);
  }
  const tabithaId = await cdp.evalExpr(
    `window.__EMERALD_APP__.getBattleScene().getBattleState()?.config.trainer?.id ?? null`,
  );
  if (tabithaId !== 'magma_admin_tabitha') {
    throw new Error(`Expected magma_admin_tabitha battle, got ${tabithaId}`);
  }
  await cdp.evalExpr(`window.__EMERALD_APP__.render()`);
  await cdp.snap('19b_tabitha_battle');

  for (let s = 0; s < 160; s++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode !== 'battle') break;
    if (snap.battleUiMode === 'command') {
      await cdp.evalExpr(`(() => {
        const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
        if (bs) {
          const eIdx = bs.enemy.activeIndices[0] ?? 0;
          if (bs.enemy.party[eIdx]) bs.enemy.party[eIdx].currentHp = 1;
          const pIdx = bs.player.activeIndices[0] ?? 0;
          const pMon = bs.player.party[pIdx];
          if (pMon) {
            pMon.stats.hp = 999;
            pMon.stats.atk = 999;
            pMon.stats.spa = 999;
            pMon.stats.spe = 999;
            pMon.currentHp = 999;
          }
        }
      })()`);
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
  const chimneyCleared = await cdp.evalExpr(
    `Boolean(window.__EMERALD_APP__.getDebugSnapshot().flags.mt_chimney_cleared)`,
  );
  if (!chimneyCleared) {
    throw new Error('Expected mt_chimney_cleared flag after defeating Tabitha');
  }

  // Walk Mt. Chimney south exit -> Jagged Pass -> Lavaridge Town
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('mt_chimney', 9, 18, 'down', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('down', 1);
  await cdp.waitWarp();
  const afterChimneySouth = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (afterChimneySouth !== 'jagged_pass') {
    throw new Error(`Expected jagged_pass south of mt_chimney, got ${afterChimneySouth}`);
  }
  await warpShot('jagged_pass', 9, 12, 'down', '20_jagged_pass');
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('jagged_pass', 9, 22, 'down', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('down', 1);
  await cdp.waitWarp();
  const afterJaggedSouth = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (afterJaggedSouth !== 'lavaridge_town') {
    throw new Error(`Expected lavaridge_town south of jagged_pass, got ${afterJaggedSouth}`);
  }

  // Interactive Revival Herb in-battle check in headless Chrome
  await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const save = a.getSaveState();
    const lead = save.party[0];
    const faintedClone = JSON.parse(JSON.stringify(lead));
    faintedClone.currentHp = 0;
    faintedClone.status = 'burn';
    save.party = [lead, faintedClone];
    save.bag = { ...save.bag, revival_herb: 1 };
    a.launchWildBattle('zigzagoon', 2, { name: 'JAGGED PASS', battleBgKey: 'cave' });
  })()`);
  for (let i = 0; i < 16; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.battleUiMode === 'command') break;
    await cdp.tap('a', 6, 100);
  }
  await cdp.tap('right', 1, 20); // BAG
  await cdp.tap('a', 2, 50);
  // Move down to revival_herb in ITEMS pocket
  const herbIdx = await cdp.evalExpr(`(() => {
    const save = window.__EMERALD_APP__.getSaveState();
    const keys = Object.entries(save.bag).filter(([, q]) => q > 0).map(([k]) => k);
    return keys.indexOf('revival_herb');
  })()`);
  // Navigate to items pocket (index 0) and find revival_herb row
  const herbSlotIdx = await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const bs = a.bagScene;
    return a.uiContext.getSaveState() ? a.bagScene.getItemsInPocket('items').findIndex((e) => e.itemId === 'revival_herb') : -1;
  })()`);
  const targetRow = herbSlotIdx >= 0 ? herbSlotIdx : Math.max(0, herbIdx);
  for (let i = 0; i < targetRow; i++) {
    await cdp.tap('down', 1, 20);
  }
  await cdp.tap('a', 2, 50); // action menu
  await cdp.tap('a', 2, 50); // USE -> PartyScene
  await cdp.tap('a', 4, 60); // alive slot 0 -> blocked!
  const herbQtyAfterBlocked = await cdp.evalExpr(`window.__EMERALD_APP__.getSaveState()?.bag?.revival_herb ?? 0`);
  if (herbQtyAfterBlocked !== 1) {
    throw new Error(`Expected revival_herb not consumed on alive target, qty=${herbQtyAfterBlocked}`);
  }
  await cdp.tap('a', 4, 60); // dismiss "It won't have any effect."
  await cdp.tap('down', 1, 20); // fainted slot 1
  await cdp.tap('a', 4, 60); // revive slot 1!
  const reviveCheck = await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const bs = a.getBattleScene().getBattleState();
    return {
      herbLeft: a.getSaveState()?.bag?.revival_herb ?? 0,
      benchHp: bs?.player.party[1]?.currentHp ?? 0,
      benchStatus: bs?.player.party[1]?.status ?? null,
    };
  })()`);
  console.log('CDP Revival Herb battle check:', reviveCheck);
  if (reviveCheck.herbLeft !== 0 || reviveCheck.benchHp <= 0 || reviveCheck.benchStatus !== 'none') {
    throw new Error(`CDP Revival Herb battle check failed: ${JSON.stringify(reviveCheck)}`);
  }
  // Finish or run from battle so save syncs back to overworld
  for (let s = 0; s < 30; s++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode !== 'battle') break;
    if (snap.battleUiMode === 'command') {
      const rc = await cdp.evalExpr(`window.__EMERALD_APP__.getBattleScene().getRootCursor()`);
      if ((rc & 2) === 0) await cdp.tap('down', 1, 20);
      if ((rc & 1) === 0) await cdp.tap('right', 1, 20);
      await cdp.tap('a', 2, 50);
    } else {
      await cdp.tap('a', 6, 120);
    }
  }
  const syncedBenchHp = await cdp.evalExpr(`window.__EMERALD_APP__.getSaveState()?.party[1]?.currentHp ?? 0`);
  if (syncedBenchHp <= 0) {
    throw new Error(`Expected post-battle save.party[1] HP > 0, got ${syncedBenchHp}`);
  }

  // C13–C16: Petalburg Gym 5 (Norman) -> Balance Badge + TM42 Facade -> Surf Routes 105–109 -> Slateport
  await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const save = a.getSaveState();
    save.flags.wally_tutorial_done = true;
    save.flags.stone_badge = true;
    save.flags.knuckle_badge = true;
    save.flags.dynamo_badge = true;
    if (!save.badges.includes('stone')) save.badges.push('stone');
    if (!save.badges.includes('knuckle')) save.badges.push('knuckle');
    if (!save.badges.includes('dynamo')) save.badges.push('dynamo');
    save.repelSteps = 200;
    a.overworld.warpImmediate('dewford_town', 2, 7, 'left', false);
    a.step(50);
    a.render();
  })()`);
  await cdp.walk('left', 1);
  const dewfordWaterBeforeBalance = await cdp.evalExpr(`(() => {
    const s = window.__EMERALD_APP__.getSaveState();
    return { mapId: s.mapId, x: s.x };
  })()`);
  if (dewfordWaterBeforeBalance.mapId !== 'dewford_town' || dewfordWaterBeforeBalance.x !== 2) {
    throw new Error(`Expected water blocked before Balance Badge, got ${JSON.stringify(dewfordWaterBeforeBalance)}`);
  }

  // Challenge Norman in Petalburg Gym 5
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('petalburg_gym', 6, 3, 'up', false); a.step(1400); a.render(); })()`,
  );
  await cdp.tap('a', 6, 80);
  for (let i = 0; i < 24; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.battleUiMode === 'command') break;
    await cdp.tap('a', 6, 100);
  }
  const normanCheck = await cdp.evalExpr(`(() => {
    const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
    return {
      trainerId: bs?.config.trainer?.id ?? null,
      leadSpecies: bs?.enemy.party[0]?.speciesId ?? null,
    };
  })()`);
  if (normanCheck.trainerId !== 'leader_norman' || normanCheck.leadSpecies !== 'spinda') {
    throw new Error(`Expected leader_norman with Spinda lead, got ${JSON.stringify(normanCheck)}`);
  }
  await cdp.evalExpr(`window.__EMERALD_APP__.render()`);
  await cdp.snap('21_norman_battle');

  for (let s = 0; s < 160; s++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode !== 'battle') break;
    if (snap.battleUiMode === 'command') {
      await cdp.evalExpr(`(() => {
        const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
        if (bs) {
          const eIdx = bs.enemy.activeIndices[0] ?? 0;
          if (bs.enemy.party[eIdx]) bs.enemy.party[eIdx].currentHp = 1;
          const pIdx = bs.player.activeIndices[0] ?? 0;
          const pMon = bs.player.party[pIdx];
          if (pMon) {
            pMon.stats.hp = 999;
            pMon.stats.atk = 999;
            pMon.stats.spa = 999;
            pMon.stats.spe = 999;
            pMon.currentHp = 999;
          }
        }
      })()`);
      await cdp.tap('a', 2, 50);
      await cdp.tap('a', 2, 50);
    } else {
      await cdp.tap('a', 6, 120);
    }
  }
  for (let i = 0; i < 40; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (!snap.scriptRunning && snap.mode === 'overworld') break;
    await cdp.tap('a', 6, 80);
  }
  const afterNorman = await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const snap = a.getDebugSnapshot();
    const save = a.getSaveState();
    return {
      mode: snap.mode,
      badges: snap.badges,
      balanceBadgeFlag: Boolean(snap.flags.balance_badge),
      tm42Qty: save?.bag?.tm42_facade ?? 0,
    };
  })()`);
  console.log('After Norman:', afterNorman);
  if (
    !afterNorman.badges.includes('balance') ||
    !afterNorman.balanceBadgeFlag ||
    afterNorman.tm42Qty < 1
  ) {
    throw new Error(`Norman reward verification failed: ${JSON.stringify(afterNorman)}`);
  }

  // Surf across Dewford -> Routes 105 -> 106 -> 107 -> 108 -> 109 -> Slateport City
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.getSaveState().repelSteps = 200; a.overworld.warpImmediate('dewford_town', 2, 7, 'left', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('left', 2);
  await cdp.waitWarp();
  const atR105 = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atR105 !== 'route_105') {
    throw new Error(`Expected Surf warp to route_105, got ${atR105}`);
  }
  await warpShot('route_105', 14, 9, 'up', '22_route105_surf');

  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_105', 11, 1, 'up', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('up', 1);
  await cdp.waitWarp();
  const atR106 = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atR106 !== 'route_106') {
    throw new Error(`Expected Surf warp to route_106, got ${atR106}`);
  }
  await warpShot('route_106', 12, 10, 'right', '23_route106_surf');

  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_106', 22, 9, 'right', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('right', 1);
  await cdp.waitWarp();
  const atR107 = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atR107 !== 'route_107') {
    throw new Error(`Expected Surf warp to route_107, got ${atR107}`);
  }
  await warpShot('route_107', 12, 9, 'right', '24_route107_surf');

  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_107', 22, 9, 'right', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('right', 1);
  await cdp.waitWarp();
  const atR108 = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atR108 !== 'route_108') {
    throw new Error(`Expected Surf warp to route_108, got ${atR108}`);
  }
  await warpShot('route_108', 11, 7, 'up', '25_route108_shipwreck');

  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_108', 24, 9, 'right', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('right', 1);
  await cdp.waitWarp();
  const atR109 = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atR109 !== 'route_109') {
    throw new Error(`Expected Surf warp to route_109, got ${atR109}`);
  }
  await warpShot('route_109', 11, 5, 'up', '26_route109_beach');

  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('route_109', 11, 1, 'up', false); a.step(50); a.render(); })()`,
  );
  await cdp.walk('up', 1);
  await cdp.waitWarp();
  const atSlateport = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot().mapId`);
  if (atSlateport !== 'slateport_city') {
    throw new Error(`Expected walk warp to slateport_city from route_109, got ${atSlateport}`);
  }

  // Late Hoenn C17–C24: Fortree/Winona, Tate & Liza 2v2, Sootopolis/Juan, Victory Road, Champion Wallace, Hall of Fame
  await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    const s = a.getSaveState();
    s.flags.fortree_kecleon_cleared = true;
    const lead = s.party[0];
    if (lead) {
      lead.level = 75;
      lead.stats.hp = 400; lead.currentHp = 400;
      lead.stats.atk = 400; lead.stats.spa = 400; lead.stats.spe = 400;
    }
    if (s.party.length < 2) {
      const p2 = JSON.parse(JSON.stringify(lead));
      p2.speciesId = 'swampert';
      p2.moves = [
        { moveId: 'surf', pp: 15, maxPp: 15 },
        { moveId: 'earthquake', pp: 10, maxPp: 10 },
        { moveId: 'ice_beam', pp: 10, maxPp: 10 },
        { moveId: 'brick_break', pp: 15, maxPp: 15 },
      ];
      s.party.push(p2);
    }
  })()`);

  const runBossShot = async (mapId, x, y, facing, expectedTrainerId, shotName, checkDouble) => {
    await cdp.evalExpr(
      `(() => { const a = window.__EMERALD_APP__; const s = a.getSaveState(); for (const mon of s.party) { mon.currentHp = mon.stats.hp; mon.status = 'none'; for (const m of mon.moves) m.pp = m.maxPp; } a.overworld.warpImmediate('${mapId}', ${x}, ${y}, '${facing}', false); a.step(1400); a.render(); })()`,
    );
    await cdp.tap('a', 6, 80);
    for (let i = 0; i < 24; i++) {
      const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
      if (snap.battleUiMode === 'command') break;
      await cdp.tap('a', 6, 100);
    }
    const info = await cdp.evalExpr(`(() => {
      const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
      return {
        trainerId: bs?.config.trainer?.id ?? null,
        type: bs?.config.type ?? null,
        eSlots: bs?.enemy.activeIndices.length ?? 0,
        pSlots: bs?.player.activeIndices.length ?? 0,
      };
    })()`);
    if (info.trainerId !== expectedTrainerId) {
      throw new Error(`Expected ${expectedTrainerId}, got ${JSON.stringify(info)}`);
    }
    if (checkDouble && (info.type !== 'double' || info.eSlots !== 2 || info.pSlots !== 2)) {
      throw new Error(`Expected 2v2 double battle for ${expectedTrainerId}, got ${JSON.stringify(info)}`);
    }
    await cdp.evalExpr(`window.__EMERALD_APP__.render()`);
    await cdp.snap(shotName);
    for (let s = 0; s < 160; s++) {
      const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
      if (snap.mode !== 'battle') break;
      if (snap.battleUiMode === 'command' || snap.battleUiMode === 'fight' || snap.battleUiMode === 'target') {
        await cdp.evalExpr(`(() => {
          const bs = window.__EMERALD_APP__.getBattleScene().getBattleState();
          if (bs) {
            for (const eIdx of bs.enemy.activeIndices) {
              const mon = bs.enemy.party[eIdx];
              if (mon && mon.currentHp > 0) mon.currentHp = 1;
            }
          }
        })()`);
        await cdp.tap('a', 2, 50);
      } else {
        await cdp.tap('a', 6, 120);
      }
    }
    for (let i = 0; i < 40; i++) {
      const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
      if (!snap.scriptRunning && snap.mode === 'overworld') break;
      await cdp.tap('a', 6, 80);
    }
  };

  await warpShot('fortree_city', 12, 10, 'down', '27_fortree_city');
  await runBossShot('fortree_gym', 6, 3, 'up', 'leader_winona', '28_winona_battle', false);
  await runBossShot('mossdeep_gym', 6, 3, 'up', 'leader_tate_liza', '29_tate_liza_double', true);
  await runBossShot('sootopolis_gym', 6, 3, 'up', 'leader_juan', '30_juan_battle', false);
  await warpShot('dewford_gym', 6, 12, 'up', '30b_dewford_dark');
  await warpShot('underwater_route128', 8, 8, 'up', '30c_underwater_dive');
  await warpShot('battle_frontier', 12, 11, 'up', '30d_battle_frontier');
  await warpShot('victory_road', 11, 16, 'up', '31_victory_road');
  await runBossShot('champion_wallace', 6, 5, 'up', 'champion_wallace', '32_champion_wallace', false);

  // Hall of Fame -> Credits -> Return to Littleroot 2F
  await cdp.evalExpr(
    `(() => { const a = window.__EMERALD_APP__; a.overworld.warpImmediate('hall_of_fame', 5, 4, 'up', false); a.step(1400); a.render(); })()`,
  );
  await cdp.tap('a', 6, 80);
  for (let i = 0; i < 20; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode === 'credits') break;
    await cdp.tap('a', 6, 80);
  }
  await cdp.evalExpr(`window.__EMERALD_APP__.render()`);
  await cdp.snap('33_hall_of_fame');
  for (let i = 0; i < 20; i++) {
    const snap = await cdp.evalExpr(`window.__EMERALD_APP__.getDebugSnapshot()`);
    if (snap.mode === 'overworld') break;
    await cdp.tap('start', 2, 80);
  }
  const hofCheck = await cdp.evalExpr(`(() => {
    const d = window.__EMERALD_APP__.getDebugSnapshot();
    return { mode: d.mode, mapId: d.mapId, hofCleared: Boolean(d.flags.hall_of_fame_cleared) };
  })()`);
  if (hofCheck.mode !== 'overworld' || hofCheck.mapId !== 'littleroot_player_house_2f' || !hofCheck.hofCleared) {
    throw new Error(`Hall of Fame return check failed: ${JSON.stringify(hofCheck)}`);
  }

  // Save persistence & version migration check
  await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    localStorage.setItem('pokemon_emerald_save_v1', JSON.stringify(a.getSaveState()));
  })()`);
  await cdp.send('Page.reload');
  await sleep(1600);
  await cdp.tap('a', 4, 80); // Continue on Title
  await cdp.tap('a', 4, 80);
  const reloadedState = await cdp.evalExpr(`(() => {
    const a = window.__EMERALD_APP__;
    return {
      mode: a.getMode(),
      badges: a.getDebugSnapshot().badges,
      mapId: a.getDebugSnapshot().mapId,
      tm50Qty: a.getSaveState()?.bag?.tm50_overheat ?? 0,
      tm42Qty: a.getSaveState()?.bag?.tm42_facade ?? 0,
    };
  })()`);
  console.log('Reloaded save:', reloadedState);
  if (
    !reloadedState.badges.includes('heat') ||
    !reloadedState.badges.includes('balance') ||
    reloadedState.tm50Qty < 1 ||
    reloadedState.tm42Qty < 1
  ) {
    throw new Error(`Save reload failed: ${JSON.stringify(reloadedState)}`);
  }

  // Future save version 999 must be rejected cleanly (Title goes New Game -> Intro, not Continue -> Overworld)
  await cdp.evalExpr(
    `localStorage.setItem('pokemon_emerald_save_v1', JSON.stringify({ version: 999, name: 'FUTURE' }))`,
  );
  await cdp.send('Page.reload');
  await sleep(1600);
  await cdp.tap('a', 4, 80);
  await cdp.tap('a', 4, 80);
  const futureSaveCheck = await cdp.evalExpr(`(() => {
    const raw = localStorage.getItem('pokemon_emerald_save_v1');
    const a = window.__EMERALD_APP__;
    return { mode: a.getMode(), rawPresent: raw !== null };
  })()`);
  console.log('Future save v999 check:', futureSaveCheck);
  if (futureSaveCheck.mode !== 'intro') {
    throw new Error(`Expected v999 save to be ignored and start intro, got: ${JSON.stringify(futureSaveCheck)}`);
  }

  console.log('Console errors:', cdp.consoleErrors.length, cdp.consoleErrors);
  console.log('HTTP errors:', cdp.httpErrors.length, cdp.httpErrors);
  if (cdp.consoleErrors.length > 0 || cdp.httpErrors.length > 0) {
    throw new Error('Runtime console or HTTP errors detected');
  }
  cdp.close();
} finally {
  chromeProc.kill();
  previewProc.kill();
}
