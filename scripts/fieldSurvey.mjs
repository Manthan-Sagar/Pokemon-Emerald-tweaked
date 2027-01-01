import fs from 'node:fs';
import path from 'node:path';
import { hasSceneDetail } from './frameQuality.mjs';

// Isolated renderer QA only. Warp in a disposable browser profile, never
// modify the input save, and never report a directly loaded scene as progress.
function fieldTargets(pattern, spots) {
  const read = file => fs.readFileSync(path.join('pokeemerald', file));
  const groups = JSON.parse(read('data/maps/map_groups.json'));
  const { layouts } = JSON.parse(read('data/layouts/layouts.json'));
  const filter = new RegExp(pattern || '.', 'i');
  return groups.group_order.flatMap((group, mapGroup) => groups[group].flatMap((name, mapNum) => {
    if (!filter.test(name)) return [];
    const map = JSON.parse(read('data/maps/' + name + '/map.json'));
    const layout = layouts.find(item => item.id === map.layout);
    const { width, height } = layout;
    const blocks = read(layout.blockdata_filepath);
    if (spots.length) {
      return spots.filter(spot => spot.name === name).map(({ x, y, walk }) => {
        if (!Number.isInteger(x) || x < 0 || x >= Math.min(128, width) ||
            !Number.isInteger(y) || y < 0 || y >= Math.min(128, height)) {
          throw new Error('Invalid field coordinates for ' + name);
        }
        const open = !(blocks.readUInt16LE((y * width + x) * 2) & 0xc00);
        return { name, mapGroup, mapNum, x, y, open, walk, entry: 'spot', label: name + '.' + x + '-' + y };
      });
    }
    // These rooms can automatically walk north on entry, ignoring collision.
    // Their normal starting point is warp 0. The Hall of Fame has a separate
    // scripted destination in the preceding room, distinct from its exit.
    const entrance = name === 'EverGrandeCity_HallOfFame' ? { x: 7, y: 16 }
      : /^EverGrandeCity_(Sidneys|Phoebes|Glacias|Drakes|Champions)Room$/.test(name)
        ? map.warp_events[0] : null;
    if (entrance) {
      const { x, y } = entrance;
      if (blocks.readUInt16LE((y * width + x) * 2) & 0xc00) throw new Error('Blocked entrance for ' + name);
      return [{ name, mapGroup, mapNum, x, y, open: true, entry: 'scripted' }];
    }
    const occupied = new Set([map.object_events, map.warp_events, map.coord_events].filter(Array.isArray).flat()
      .map(p => p.y * width + p.x));
    const open = (x, y) => {
      const index = y * width + x;
      return x >= 0 && y >= 0 && x < width && y < height && !occupied.has(index)
        && !(blocks.readUInt16LE(index * 2) & 0xc00);
    };
    let best = -Infinity, x = 0, y = 0;
    for (let j = 0; j < Math.min(height, 128); j++) {
      for (let i = 0; i < Math.min(width, 128); i++) {
        if (!open(i, j)) continue;
        const clear = [open(i + 1, j), open(i - 1, j), open(i, j + 1), open(i, j - 1)].filter(Boolean).length;
        const score = clear - Math.hypot(i / width - 0.5, j / height - 0.5);
        if (score > best) { best = score; x = i; y = j; }
      }
    }
    return [{ name, mapGroup, mapNum, x, y, open: Number.isFinite(best) }];
  }));
}

async function installSurvey(hasDetail) {
  const host = window.__EMERALD_WASM__;
  const canvas = document.getElementById('game-canvas-3d');
  const gl = canvas.getContext('webgl2');
  const baseline = host.getFlashBytes().slice();
  let reload = false;
  if (!await host.waitFor3dBackend()) throw new Error('Missing WebGL backend');
  host.runFrames(100);
  const initialError = gl.getError();
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  function tryStep(e, before, record) {
    const facing = [null, [0, 1], [0, -1], [-1, 0], [1, 0]][e.GetPlayerFacingDirection()];
    if (!facing) return 'no-facing';
    const [fx, fy] = facing;
    const { objectX, objectY } = before;
    const sides = [['ArrowLeft', fy, -fx], ['ArrowRight', -fy, fx]].filter(([, dx, dy]) =>
      !e.MapGridGetCollisionAt(objectX + dx, objectY + dy) &&
      !e.MapGridGetMetatileBehaviorAt(objectX + dx, objectY + dy));
    if (!sides.length) return 'no-clear-side';
    // Terrain collision omits NPCs. Moving actors reserve their previous
    // square until the step finishes, so check both sets of coordinates.
    const occupied = (x, y) => {
      const ram = new DataView(e.memory.buffer);
      for (let i = 0; i < 16; i++) {
        const obj = Number(e.gObjectEvents.value) + i * 0x24;
        if (i === before.objectEventId || !(ram.getUint8(obj) & 1)) continue;
        for (const off of [0x10, 0x14]) {
          if (ram.getInt16(obj + off, true) === x && ram.getInt16(obj + off + 2, true) === y) return true;
        }
      }
      return false;
    };
    const step = sides.find(([, dx, dy]) => !occupied(objectX + dx, objectY + dy));
    if (!step) return 'occupied';
    const [code, dx, dy] = step;
    key('keydown', code);
    key('keyup', code);
    host.runFrames(8);
    host.renderFrame();
    record?.('turn');
    const turned = host.getState();
    if (turned.objectX !== objectX || turned.objectY !== objectY) return 'turn-moved';
    if (e.GetPlayerFacingDirection() !== (dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4)) return 'wrong-direction';
    // A wandering actor can move during the turn. Keep sending the step
    // so a transient reservation never hides a successful movement.
    const takenAfterTurn = occupied(objectX + dx, objectY + dy);
    key('keydown', 'ArrowUp');
    try {
      if (record) {
        for (let step = 4; step <= 16; step += 4) {
          host.runFrames(4);
          host.renderFrame();
          record('step' + step);
        }
      } else host.runFrames(16);
    } finally { key('keyup', 'ArrowUp'); }
    const takenDuringStep = occupied(objectX + dx, objectY + dy);
    host.runFrames(12);
    host.renderFrame();
    record?.('rest');
    const after = host.getState();
    if (after.mapGroup !== before.mapGroup || after.mapNum !== before.mapNum) return 'transition';
    if (after.objectX === objectX && after.objectY === objectY) {
      return takenAfterTurn || takenDuringStep ? 'blocked-by-actor' : 'blocked';
    }
    return after.objectX === objectX + dx && after.objectY === objectY + dy ? 'walked' : 'wrong-direction';
  }
  window.prepareField = async () => {
    if (reload) {
      const { ok } = await host.uploadSave(baseline);
      if (!ok) throw new Error('Baseline reload failed');
      host.runFrames(620);
      host.setButton('start', true);
      host.runFrames(2);
      host.setButton('start', false);
      host.runFrames(60);
      for (let i = 0; i < 45; i++) {
        const e = window.pokeemerald.instance.exports;
        if (host.firstPerson.isInOverworld(e, host.views)) break;
        host.setButton('a', true);
        host.runFrames(2);
        host.setButton('a', false);
        host.runFrames(36);
      }
      host.runFrames(100);
      if (!host.firstPerson.isInOverworld(window.pokeemerald.instance.exports, host.views)) {
        throw new Error('Failed to continue the survey checkpoint');
      }
    }
  };
  // Keep native calls synchronous so the CDP execution timeout covers them
  // even on the first map after an asynchronous save reload.
  function checkIce(e) {
    const press = (code, frames = 1, wait = 16) => {
      key('keydown', code);
      try { host.runFrames(frames); } finally { key('keyup', code); }
      host.runFrames(wait);
      host.renderFrame();
    };
    const check = (stage, x, floor, behavior) => {
      const s = host.getState();
      const tile = e.MapGridGetMetatileBehaviorAt(s.objectX, s.objectY);
      if (s.mapGroup !== 15 || s.mapNum !== floor || s.x !== x || s.y !== 13 ||
          (behavior !== undefined && behavior !== tile) || !host.isFirstPersonActive()) {
        throw new Error(`Ice ${stage} failed at ${s.mapGroup},${s.mapNum} (${s.x},${s.y}) tile ${tile}`);
      }
    };
    check('start', 8, 0, 0x26);
    if (e.GetPlayerFacingDirection() !== 1) throw new Error('Ice probe must start facing south');
    press('ArrowRight');
    press('ArrowUp', 14, 30);
    check('west', 7, 0, 0x27);
    press('ArrowRight');
    press('ArrowRight', 1, 30);
    press('ArrowUp', 14, 28);
    check('center', 8, 0, 0x27);
    press('ArrowUp', 14, 30);
    check('east', 9, 0, 0x27);
    press('ArrowRight');
    press('ArrowRight', 1, 30);
    host.setViewMode('fp', false);
    host.renderFrame();
    const crackedPng = canvas.toDataURL('image/png').split(',')[1];
    press('ArrowUp', 14, 12);
    check('hole', 8, 0, 0x66);
    host.runFrames(211);
    host.renderFrame();
    check('basement', 8, 1);
    return crackedPng;
  }
  // Approach a multi-level crossing from an ordinary tile. Entering the
  // crossing directly cannot establish which elevation the actor retains.
  function walkLine(e, walk, record) {
    const dir = walk[0], steps = Number(walk.slice(1));
    const [target,dx,dz] = { N:[2,0,-1], E:[4,1,0], S:[1,0,1], W:[3,-1,0] }[dir];
    for (let i=0; i<3 && e.GetPlayerFacingDirection() !== target; i++) {
      key('keydown','ArrowRight');
      key('keyup','ArrowRight');
      host.runFrames(18);
      host.renderFrame();
    }
    if (e.GetPlayerFacingDirection() !== target) return 'heading';
    const start = host.getState();
    record('approach');
    for (let i=1; i<=steps; i++) {
      key('keydown','ArrowUp');
      try { host.runFrames(12); } finally { key('keyup','ArrowUp'); }
      host.runFrames(14);
      host.renderFrame();
      record('walk'+i);
      const state = host.getState();
      if (!host.isFirstPersonActive()) return 'lost-field-at-'+i;
      if (state.mapGroup !== start.mapGroup || state.mapNum !== start.mapNum) return 'transition-at-'+i;
      if (state.objectX !== start.objectX+dx*i || state.objectY !== start.objectY+dz*i) return 'step-'+i;
    }
    return null;
  }
  window.inspectField = ({ mapGroup, mapNum, x, y, iceCheck, walk }, paired, walkViews, turnsOnly) => {
    reload = true;
    const e = window.pokeemerald.instance.exports;
    e.SetWarpDestination(mapGroup, mapNum, -1, x, y);
    e.DoWarp();
    host.runFrames(150);
    if (walkViews && !iceCheck && host.firstPerson.isFreeOverworldControl(e, host.views)) {
      host.runFrames(140); // let the location banner leave before looking around
    }
    const current = host.getState();
    if (current.mapGroup !== mapGroup || current.mapNum !== mapNum) {
      return { failure: 'redirect', destination: [current.mapGroup, current.mapNum] };
    }
    // Entry scripts can reposition the camera or start a cutscene. Capture
    // the same frame in both modes before the keyboard probe moves anyone.
    const arrival = { x: current.x, y: current.y, facing: e.GetPlayerFacingDirection(),
      collision: e.MapGridGetCollisionAt(current.objectX, current.objectY) };
    let nativePng;
    if (paired) {
      host.setViewMode('2d', false);
      host.renderFrame();
      nativePng = document.getElementById('game-canvas').toDataURL('image/png').split(',')[1];
    }
    host.setViewMode('fp', false);
    host.renderFrame();
    const backend = host.getRendererBackend();
    if (!host.isFirstPersonActive() || backend !== 'three-hybrid') return { failure: 'inactive', backend, nativePng, arrival };
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const visible = hasDetail(pixels, canvas.width, canvas.height);
    // readPixels starts at the bottom. A patterned floor can pass the full
    // check even when the entire wall ahead is absent. Flag for manual review
    // only, since a close plain wall or a clear sky can also be legitimate.
    const upperHeight = Math.floor(canvas.height / 2);
    const upper = pixels.subarray(pixels.length - upperHeight * canvas.width * 4);
    const review = arrival.collision ? 'arrival-in-solid-tile'
      : visible && !hasDetail(upper, canvas.width, upperHeight) ? 'flat-upper-view' : null;
    const locked = !host.firstPerson.isFreeOverworldControl(e, host.views);
    const png = canvas.toDataURL('image/png').split(',')[1];
    const crackedPng = iceCheck ? checkIce(e) : undefined;
    const views = [], frames = {};
    const record = walkViews ? label => {
      const fp = host.firstPerson, state = host.getState();
      const active = host.isFirstPersonActive();
      const camera = Number(e.gFieldCamera.value);
      const ram = new DataView(e.memory.buffer);
      views.push({ label, active, facing: e.GetPlayerFacingDirection(),
        elevation: ram.getUint8(Number(e.gObjectEvents.value) + state.objectEventId * 0x24 + 11) & 15,
        eye: fp.webgl?.camera?.position.toArray(),
        cell: [state.objectX, state.objectY], position: [fp.camX, fp.camY, fp.camZ], yaw: fp.camYaw,
        step: [ram.getInt32(camera + 16, true), ram.getInt32(camera + 20, true)] });
      if (active) frames[label] = canvas.toDataURL('image/png').split(',')[1];
    } : null;
    const movement = iceCheck ? 'ice-fall' : locked ? 'locked' : walk ? 'crossing' : turnsOnly ? 'look-around' : tryStep(e, current, record);
    let turnFailure = walk ? (locked ? 'locked' : walkLine(e,walk,record)) : null;
    if (movement === 'walked' && record) {
      for (const { active, cell, position, step } of views) {
        if (!active) { turnFailure = 'lost-field-during-step'; break; }
        if (step[0] === 0 && step[1] === 0) continue;
        for (let axis = 0; axis < 2; axis++) {
          const expected = cell[axis] + 0.5 - Math.sign(step[axis]) + step[axis] / 16;
          if (Math.abs(position[2 * axis] - expected) > 0.001) turnFailure = 'step-camera-offset';
        }
      }
    }
    if (record && !iceCheck && !locked && ['no-clear-side', 'occupied', 'walked', 'look-around'].includes(movement)) {
      const start = host.getState();
      let facing = e.GetPlayerFacingDirection();
      for (let i = 1; i <= 4; i++) {
        if (!host.firstPerson.isFreeOverworldControl(e, host.views)) break;
        key('keydown', 'ArrowRight');
        key('keyup', 'ArrowRight');
        host.runFrames(18);
        host.renderFrame();
        record('right' + i);
        const after = host.getState();
        facing = [0, 3, 4, 2, 1][facing];
        if (!host.isFirstPersonActive() || after.objectX !== start.objectX || after.objectY !== start.objectY ||
            e.GetPlayerFacingDirection() !== facing) {
          turnFailure = 'turn-' + i;
          break;
        }
      }
    }
    const error = gl.getError();
    reload = Boolean(iceCheck) || !host.firstPerson.isFreeOverworldControl(e, host.views) || Boolean(error) || !visible;
    return {
      backend, locked, visible, error, movement, assets: host.getLoaded3dAssetCount(),
      failure: error ? 'gl_error' : visible ? turnFailure : 'blank',
      png, nativePng, crackedPng, arrival, review, frames, views: walkViews ? views : undefined,
    };
  };
  return initialError;
}

export async function runFieldSurvey(evalJs, output, pattern, paired = false) {
  const spots = process.argv.filter(a => a.startsWith('--spot=')).map(arg => {
    const [name, x, y, walk] = arg.slice(7).split(',');
    if (walk && !/^[NESW]([1-9]|1[0-9]|20)$/.test(walk)) throw new Error('Use a direction and 1-20 tiles, e.g. E6');
    return { name, x: Number(x), y: Number(y), walk };
  });
  const targets = fieldTargets(pattern, spots);
  if (spots.length !== 0 && spots.length !== targets.length) throw new Error('Unknown or filtered survey spot');
  const turnsOnly = process.argv.includes('--turn-views');
  const walkViews = turnsOnly || process.argv.includes('--walk-views') || spots.some(s => s.walk);
  if (process.argv.includes('--ice-check')) {
    const ice = targets.find(target => target.name === 'SootopolisCity_Gym_1F');
    if (!ice) throw new Error('Include SootopolisCity_Gym_1F for --ice-check');
    Object.assign(ice, { x: 8, y: 13, iceCheck: true });
  }
  if (!targets.length) throw new Error('No matching maps');
  const directory = fs.mkdtempSync(path.join(output, 'field-'));
  const report = path.join(directory, 'scenes.jsonl');
  console.error('Survey report', report);
  const initialError = await evalJs('(' + installSurvey.toString() + ')(' + hasSceneDetail.toString() + ')');
  const movements = {};
  const failures = [];
  const review = [];
  const unavailable = [];
  let rendered = 0, attempted = 0;
  for (const target of targets) {
    // These on-entry scripts require a live link or a generated challenge.
    // A direct warp from an ordinary save stalls the WASM loop. Preserve
    // the missing coverage in both reports, and allow explicit repros.
    const session = {
      UnionRoom: 'multiplayer link',
      BattleFrontier_BattlePikeRoomNormal: 'active Pike challenge',
    }[target.name];
    if (session && !pattern) {
      const reason = 'requires ' + session;
      unavailable.push({ name: target.name, reason });
      fs.appendFileSync(report, JSON.stringify({ ...target, unavailable: reason }) + '\n');
      continue;
    }
    let sample;
    attempted++;
    try {
      await evalJs('window.prepareField()', 15000);
      sample = await evalJs('window.inspectField(' + JSON.stringify(target) + ', ' + paired + ', ' + walkViews + ', ' + turnsOnly + ')',
        walkViews ? 60000 : 15000);
    } catch (err) {
      sample = { failure: err.message };
    }
    const { png, nativePng, crackedPng, frames, ...metrics } = sample;
    const label = target.label ?? target.name;
    for (const [view, image] of Object.entries(frames ?? {})) {
      fs.writeFileSync(path.join(directory, label + '.' + view + '.png'), Buffer.from(image, 'base64'));
    }
    if (crackedPng) fs.writeFileSync(path.join(directory, label + '.cracked.png'), Buffer.from(crackedPng, 'base64'));
    if (metrics.movement) movements[metrics.movement] = (movements[metrics.movement] ?? 0) + 1;
    if (png) fs.writeFileSync(path.join(directory, label + '.png'), Buffer.from(png, 'base64'));
    if (nativePng) fs.writeFileSync(path.join(directory, label + '.native.png'), Buffer.from(nativePng, 'base64'));
    if (metrics.visible && !metrics.error) rendered++;
    if (['wrong-direction', 'turn-moved', 'blocked'].includes(metrics.movement)) metrics.failure ??= metrics.movement;
    if (metrics.failure) failures.push({ name: target.name, reason: metrics.failure });
    if (metrics.review) review.push({ name: target.name, reason: metrics.review });
    fs.appendFileSync(report, JSON.stringify({ ...target, ...metrics }) + '\n');
    if (metrics.failure || attempted % 25 === 0) {
      console.error(target.name, metrics.failure || rendered + ' rendered');
    }
  }
  return { report, initialError, total: targets.length, attempted,
    rendered, movements, unavailable, failures, review };
}
