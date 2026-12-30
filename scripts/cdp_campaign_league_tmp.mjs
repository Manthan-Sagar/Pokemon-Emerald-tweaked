import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasSceneDetail } from './frameQuality.mjs';

const CHROME_PATH =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const portFlagIdx = process.argv.indexOf('--port');
const PREVIEW_PORT = Number(
  portFlagIdx >= 0 ? process.argv[portFlagIdx + 1] : process.env.PREVIEW_PORT ?? 4177,
);
if (!Number.isInteger(PREVIEW_PORT) || PREVIEW_PORT < 1 || PREVIEW_PORT > 65535) {
  throw new Error(`Invalid preview port: ${PREVIEW_PORT}`);
}
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`;
const shotDirFlagIdx = process.argv.indexOf('--shot-dir');
const SHOT_DIR = shotDirFlagIdx >= 0
  ? path.resolve(process.argv[shotDirFlagIdx + 1])
  : process.env.SHOT_DIR
    ? path.resolve(process.env.SHOT_DIR)
    : path.join(os.tmpdir(), 'emerald_campaign_ext_shots');
if (shotDirFlagIdx >= 0 && (!process.argv[shotDirFlagIdx + 1] || process.argv[shotDirFlagIdx + 1].startsWith('--'))) {
  throw new Error('Missing directory path after --shot-dir');
}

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
  wallysHouse: [8, 0],
  gym: [8, 1],
  route104: [0, 19],
  woods: [24, 11],
  rustboro: [0, 3],
  rustboroCenter: [11, 5],
  rustboroGym: [11, 3],
  route116: [0, 31],
  rusturfTunnel: [24, 4],
  devonCorp1F: [11, 0],
  devonCorp2F: [11, 1],
  devonCorp3F: [11, 2],
  brineyHouse: [17, 0],
  dewford: [0, 11],
  dewfordCenter: [3, 1],
  dewfordGym: [3, 3],
  route106: [0, 21],
  graniteCave1F: [24, 7],
  graniteCaveB1F: [24, 8],
  graniteCaveB2F: [24, 9],
  stevenRoom: [24, 10],
  route109: [0, 24],
  slateport: [0, 1],
  slateportCenter: [9, 11],
  shipyard: [9, 0],
  museum1F: [9, 7],
  museum2F: [9, 8],
  route110: [0, 25],
  mauville: [0, 2],
  mauvilleGym: [10, 0],
  mauvilleHouse1: [10, 2],
  mauvilleCenter: [10, 5],
  rockSmashHouse: [10, 3],
  route111: [0, 26],
  oldLadyRestStop: [18, 1],
  route112: [0, 27],
  fieryPath: [24, 14],
  route113: [0, 28],
  fallarbor: [0, 13],
  fallarborCenter: [5, 4],
  route114: [0, 29],
  meteorFalls1F1R: [24, 0],
  route112CableCar: [19, 0],
  mtChimneyCableCar: [19, 1],
  mtChimney: [24, 12],
  jaggedPass: [24, 13],
  lavaridge: [0, 12],
  lavaridgeCenter: [4, 5],
  lavaridgeGym1F: [4, 1],
  lavaridgeGymB1F: [4, 2],
  verdanturf: [0, 14],
  route117: [0, 32],
  route118: [0, 33],
  route119: [0, 34],
  route120: [0, 35],
  route121: [0, 36],
  route122: [0, 37],
  route123: [0, 38],
  route124: [0, 39],
  fortree: [0, 4],
  fortreeGym: [12, 1],
  fortreeCenter: [12, 2],
  lilycove: [0, 5],
  lilycoveCenter: [13, 6],
  lilycoveDeptStore1F: [13, 16],
  mossdeep: [0, 6],
  mossdeepGym: [14, 0],
  mossdeepCenter: [14, 3],
  mossdeepStevensHouse: [14, 7],
  mossdeepSpaceCenter1F: [14, 9],
  mossdeepSpaceCenter2F: [14, 10],
  route125: [0, 40],
  route126: [0, 41],
  route127: [0, 42],
  route128: [0, 43],
  route129: [0, 44],
  route130: [0, 45],
  route131: [0, 46],
  pacifidlog: [0, 15],
  underwaterRoute124: [0, 50],
  underwaterRoute126: [0, 51],
  underwaterRoute127: [0, 52],
  underwaterRoute128: [0, 53],
  underwaterRoute129: [0, 54],
  underwaterSootopolis: [24, 5],
  underwaterSeafloorCavern: [24, 26],
  seafloorCavernEntrance: [24, 27],
  seafloorCavernRoom1: [24, 28],
  seafloorCavernRoom2: [24, 29],
  seafloorCavernRoom3: [24, 30],
  seafloorCavernRoom4: [24, 31],
  seafloorCavernRoom5: [24, 32],
  seafloorCavernRoom6: [24, 33],
  seafloorCavernRoom7: [24, 34],
  seafloorCavernRoom8: [24, 35],
  seafloorCavernRoom9: [24, 36],
  sootopolis: [0, 7],
  everGrande: [0, 8],
  everGrandeCenter: [16, 12],
  pokemonLeague1F: [16, 10],
  pokemonLeague2F: [16, 14],
  sidneysRoom: [16, 0],
  phoebesRoom: [16, 1],
  glaciasRoom: [16, 2],
  drakesRoom: [16, 3],
  championsRoom: [16, 4],
  hall1: [16, 5],
  hall2: [16, 6],
  hall3: [16, 7],
  hall4: [16, 8],
  hall5: [16, 9],
  hallOfFame: [16, 11],
  victoryRoad1F: [24, 43],
  victoryRoadB1F: [24, 44],
  victoryRoadB2F: [24, 45],
  brendansHouse1F: [1, 0],
  brendansHouse2F: [1, 1],
  maysHouse1F: [1, 2],
  maysHouse2F: [1, 3],
  lilycoveMoveDeleter: [13, 11],
  lilycoveDeptStore2F: [13, 17],
  lilycoveDeptStore3F: [13, 18],
  lilycoveDeptStore4F: [13, 19],
  lilycoveDeptStore5F: [13, 20],
  sootopolisCenter: [15, 2],
  sootopolisGym1F: [15, 0],
  sootopolisGymB1F: [15, 1],
  caveOfOriginEntrance: [24, 37],
  caveOfOrigin1F: [24, 38],
  caveOfOriginB1F: [24, 42],
  skyPillarEntrance: [24, 77],
  skyPillarOutside: [24, 78],
  skyPillar1F: [24, 79],
  skyPillar2F: [24, 80],
  skyPillar3F: [24, 81],
  skyPillar4F: [24, 82],
  skyPillar5F: [24, 84],
  skyPillarTop: [24, 85],
  weatherInstitute1F: [32, 0],
  weatherInstitute2F: [32, 1],
  mtPyre1F: [24, 15],
  mtPyreExterior: [24, 21],
  mtPyreSummit: [24, 22],
  magmaHideout1F: [24, 86],
  magmaHideout2F1R: [24, 87],
  magmaHideout2F2R: [24, 88],
  magmaHideout3F1R: [24, 89],
  magmaHideout3F2R: [24, 90],
  magmaHideout4F: [24, 91],
  magmaHideout3F3R: [24, 92],
  magmaHideout2F3R: [24, 93],
  slateportHarbor: [9, 9],
  aquaHideout1F: [24, 23],
  aquaHideoutB1F: [24, 24],
  aquaHideoutB2F: [24, 25],
};

const resumeFlagIdx = process.argv.indexOf('--resume');
const RESUME_SAVE_PATH = resumeFlagIdx >= 0 ? process.argv[resumeFlagIdx + 1] : null;
if (resumeFlagIdx >= 0 && (!RESUME_SAVE_PATH || RESUME_SAVE_PATH.startsWith('--'))) {
  throw new Error('Missing save path after --resume');
}
const TWO_BADGES = process.argv.includes('--two-badges');
const FOUR_BADGES = process.argv.includes('--four-badges');
const FIVE_BADGES = process.argv.includes('--five-badges');
const SIX_BADGES = process.argv.includes('--six-badges');
const SEVEN_BADGES = process.argv.includes('--seven-badges');
const EIGHT_BADGES = process.argv.includes('--eight-badges');
const LEAGUE = process.argv.includes('--league');
const TRAVEL = process.argv.includes('--travel');
const ROAD = process.argv.includes('--road');
const CAVE = process.argv.includes('--cave');
const FINALS = process.argv.includes('--finals');
const SUPPLIES = process.argv.includes('--supplies');
const leagueSave = SUPPLIES ? 'stocked' : FINALS ? 'postgame' : CAVE ? 'league_lobby' : ROAD ? 'road_entry' : TRAVEL ? 'waterfall_ready' : 'gym_exit';
const PROBE = process.argv.includes('--probe');
if ([TWO_BADGES, FOUR_BADGES, FIVE_BADGES, SIX_BADGES, SEVEN_BADGES, EIGHT_BADGES, LEAGUE].filter(Boolean).length > 1) {
  throw new Error('Cannot combine --two-badges, --four-badges, --five-badges, --six-badges, --seven-badges, --eight-badges, and --league');
}
const EFFECTIVE_RESUME_SAVE_PATH = RESUME_SAVE_PATH
  ?? (LEAGUE ? path.join(SHOT_DIR, 'rain_badge.sav')
    : EIGHT_BADGES ? path.join(SHOT_DIR, 'mind_badge.sav')
    : SEVEN_BADGES ? path.join(SHOT_DIR, 'feather_badge.sav')
    : SIX_BADGES ? path.join(SHOT_DIR, 'balance_badge.sav')
      : FIVE_BADGES ? path.join(SHOT_DIR, 'heat_badge.sav')
        : FOUR_BADGES ? path.join(SHOT_DIR, 'dynamo_badge.sav') : null);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Installed in Chrome. Only exported getters and read-only memory views observe
// game state. All progression runs through host button and frame input.
function installCampaign(map, hasSceneDetail, sixBadgesMode = false, sevenBadgesMode = false, eightBadgesMode = false, leagueMode = false) {
  const highEightMode = eightBadgesMode || leagueMode;
  const sevenOrEightMode = sevenBadgesMode || highEightMode;
  const highBadgeMode = sixBadgesMode || sevenOrEightMode;
  const host = window.__EMERALD_WASM__;
  const e = window.pokeemerald.instance.exports;
  const border = 7;
  const gymTargetLevel = 24;
  const directions = { up: [0, -1], left: [-1, 0], right: [1, 0], down: [0, 1] };
  const ledges = { right: 0x38, left: 0x39, up: 0x3a, down: 0x3b };
  const arrowWarps = { 0x62: 'right', 0x63: 'left', 0x64: 'up', 0x65: 'down', 0x6d: 'down' };
  const flags = {
    adventureStarted: 0x74,
    defeatedRivalRoute103: 0x82,
    runningShoes: 0x112,
    rivalLeftForRoute103: 0x12d,
    hideRoute103Rival: 0x2d3,
    hidePetalburgWally: 0x2d6,
    pokedex: 0x861,
    pokedexFromBirch: 0x8e4,
    badge1: 0x867,
    badge2: 0x868,
    badge3: 0x869,
    badge4: 0x86a,
    badge5: 0x86b,
    badge6: 0x86c,
    badge7: 0x86d,
    badge8: 0x86e,
    defeatedRustboroGym: 0x4f0,
    defeatedPetalburgGym: 0x4f4,
    defeatedFortreeGym: 0x4f5,
    defeatedMossdeepGym: 0x4f6,
    defeatedSootopolisGym: 0x4f7,
    devonGoodsStolen: 0x8e,
    recoveredDevonGoods: 0x8f,
    returnedDevonGoods: 0x90,
    receivedPokenav: 0xbc,
    matchCallAdded: 0x130,
    deliveredLetter: 0xbd,
    dockRedirect: 0x94,
    deliveredGoods: 0x95,
    defeatedWallyMauville: 0xbe,
    receivedRockSmash: 0x6b,
    metArchieMeteorFalls: 0xcf,
    defeatedMaxieChimney: 0x8b,
    receivedGoGoggles: 0xdd,
    receivedTmFacade: 0xa9,
    receivedHmSurf: 0x7a,
    receivedCastform: 0x97,
    receivedHmFly: 0x6e,
    receivedDevonScope: 0x11d,
    kecleonFledFortree: 0x127,
    receivedTmAerialAce: 0xaa,
    winonaMatchCall: 0x1d7,
    receivedRedOrBlueOrb: 0xd4,
    beatMagmaGruntJaggedPass: 0x139,
    groudonAwakenedMagmaHideout: 0x6f,
    metTeamAquaHarbor: 0x61,
    teamAquaEscapedInSubmarine: 0x70,
    receivedHmStrength: 0x6a,
    receivedTmCalmMind: 0xab,
    tateAndLizaMatchCall: 0x1d8,
    defeatedGruntSpaceCenter1F: 0xbf,
    interactedWithStevenSpaceCenter: 0xcd,
    defeatedMagmaSpaceCenter: 0x75,
    receivedHmDive: 0x7b,
    kyogreEscapedSeafloorCavern: 0x81,
    stevenGuidesToCaveOfOrigin: 0x133,
    wallaceGoesToSkyPillar: 0x137,
    metArchieSootopolis: 0x134,
    metMaxieSootopolis: 0x135,
    sootopolisArchieMaxieLeave: 0x9e,
    receivedHmWaterfall: 0x138,
    receivedTmWaterPulse: 0xac,
    juanMatchCall: 0x1d9,
    defeatedWallyVictoryRoad: 0x7e,
    enteredEliteFour: 0x107,
    defeatedSidney: 0x4fb,
    defeatedPhoebe: 0x4fc,
    defeatedGlacia: 0x4fd,
    defeatedDrake: 0x4fe,
    gameClear: 0x864,
    visitedEverGrande: 0x87e,
    isChampion: 0x87f,
  };
  const battleOutcomes = { 1: 'won', 2: 'lost', 3: 'drew', 4: 'ran', 6: 'wild_fled', 7: 'caught', 10: 'wild_teleported' };
  const stats = { stepsTaken: 0, cutscenesCleared: 0, battles: [] };
  const battleShots = [];
  const state = () => host.getState();
  const addr = (name) => Number(e[name].value);
  const memory = () => new DataView(e.memory.buffer);
  const u8 = (offset) => memory().getUint8(offset);
  const u16 = (offset) => memory().getUint16(offset, true);
  const s16 = (offset) => memory().getInt16(offset, true);
  const u32 = (offset) => memory().getUint32(offset, true);
  const inBattle = () => (u8(addr('gMain') + 0x439) & 2) !== 0;
  const locked = () => Boolean(e.ArePlayerFieldControlsLocked() || e.ScriptContext_IsEnabled());
  const at = (target, s = state()) => s.mapGroup === target[0] && s.mapNum === target[1];
  const mapName = (s = state()) => Object.entries(map).find(([, target]) => at(target, s))?.[0] ?? null;
  const grass = (behavior) => [2, 3, 9, 0x24].includes(behavior);
  // 0x08 is ordinary cave floor. Exclude only warp behaviors (and Lavaridge B1F geysers 0x29, Mossdeep Gym warps 0x0e) from through routes.
  const door = (behavior) => (behavior >= 0x60 && behavior <= 0x6e) || behavior === 0x29 || (sevenOrEightMode && behavior === 0x0e);
  function flag(name) {
    return flags[name] !== undefined ? Boolean(e.FlagGet(flags[name])) : false;
  }
  // wasm32 layout in gba/flash_internal.h. A premature redraw during Continue
  // can overwrite FlashType while leaving gFlash itself intact.
  const hasGlobal = (name) => e[name]?.value !== undefined;
  const inspectFlashDescriptor = () => {
    const s = state();
    const { mapGroup, mapNum, x, y } = s;
    const current = { mapName: mapName(s), mapGroup, mapNum, x, y };
    const memLen = memory().byteLength;
    const readGlobal = (name) => hasGlobal(name) && addr(name) + 4 <= memLen ? u32(addr(name)) : null;
    const flashMemoryPresent = readGlobal('gFlashMemoryPresent');
    const pointer = readGlobal('gFlash');
    const pointerHex = pointer === null ? 'missing' : '0x' + pointer.toString(16);
    // FlashSetupInfo holds six function pointers before its 24-byte FlashType.
    const setups = ['DefaultFlash', 'MX29L010', 'LE26FV10N1TS'].filter(hasGlobal);
    const matchedSetup = setups.find(name => addr(name) + 24 === pointer) ?? null;
    let reason = null;
    let descriptor = null;
    if (pointer === null) reason = 'gflash_export_missing';
    else if (!pointer) reason = 'gflash_pointer_null';
    else if (pointer % 4 || pointer + 24 > memLen) reason = 'gflash_pointer_invalid';
    else {
      const romSize = u32(pointer);
      const sector = { size: u32(pointer + 4), shift: u8(pointer + 8), count: u16(pointer + 10) };
      descriptor = { romSize, sector };
      if (new Uint8Array(e.memory.buffer, pointer, 24).every(value => value === 0)) {
        reason = 'gflash_descriptor_all_zero';
      } else if (setups.length && !matchedSetup) {
        reason = 'gflash_pointer_unexpected';
      } else if (romSize !== 131072 || sector.size !== 4096 || sector.shift !== 12 || sector.count !== 32) {
        reason = 'gflash_descriptor_malformed';
      } else if (flashMemoryPresent !== 1) {
        reason = 'gflash_memory_not_present';
      }
    }
    const message = reason && `${reason} at ${mapGroup},${mapNum} (${x},${y}) gFlash=${pointerHex}`;
    return { ok: !reason, reason, message, map: current, flashMemoryPresent, pointer, pointerHex, matchedSetup, descriptor };
  };
  const party = () => {
    const mon = addr('gPlayerParty');
    return {
      level: e.GetMonData2(mon, 56),
      hp: e.GetMonData2(mon, 57),
      maxHP: e.GetMonData2(mon, 58),
      moves: [13, 14, 15, 16].map((d) => e.GetMonData2(mon, d)),
      pp: [17, 18, 19, 20].map((d) => e.GetMonData2(mon, d)),
    };
  };
  const inspectParty = () => {
    const base = addr('gPlayerParty');
    const out = [];
    // sizeof(struct Pokemon) == 100
    for (let i = 0; i < 6; i++) {
      const mon = base + i * 100;
      const species = e.GetMonData2(mon, 11);
      if (!species) continue;
      out.push({
        slot: i,
        species,
        level: e.GetMonData2(mon, 56),
        hp: e.GetMonData2(mon, 57),
        maxHP: e.GetMonData2(mon, 58),
        heldItem: e.GetMonData2(mon, 12),
        moves: [13, 14, 15, 16].map((d) => e.GetMonData2(mon, d)),
        pp: [17, 18, 19, 20].map((d) => e.GetMonData2(mon, d)),
      });
    }
    return out;
  };

  function snapshot() {
    return {
      ...state(),
      facing: e.GetPlayerFacingDirection(),
      fieldLocked: locked(),
      inBattle: inBattle(),
      flags: Object.fromEntries(Object.keys(flags).map((name) => [name, flag(name)])),
      oldaleTownState: e.VarGet(0x4051),
      lavaridgeTownState: e.VarGet(0x4053),
      petalburgCityState: e.VarGet(0x4057),
      petalburgGymState: e.VarGet(0x4085),
      rustboroCityState: e.VarGet(0x405a),
      route104State: e.VarGet(0x4063),
      route116State: e.VarGet(0x406f),
      route118State: e.VarGet(0x4071),
      route119State: e.VarGet(0x4072),
      route121State: e.VarGet(0x4074),
      rusturfTunnelState: e.VarGet(0x409a),
      slateportHarborState: e.VarGet(0x40a0),
      weatherInstituteState: e.VarGet(0x40b3),
      mtPyreState: e.VarGet(0x40b9),
      jaggedPassState: e.VarGet(0x40c8),
      mossdeepCityState: e.VarGet(0x405d),
      mossdeepSpaceCenterStairGuardState: e.VarGet(0x409e),
      mossdeepSpaceCenterState: e.VarGet(0x409f),
      stevensHouseState: e.VarGet(0x40c6),
      seafloorCavernState: e.VarGet(0x40a2),
      route128State: e.VarGet(0x407b),
      sootopolisCityState: e.VarGet(0x405e),
      sootopolisWallaceState: e.VarGet(0x40d8),
      skyPillarState: e.VarGet(0x40ca),
      skyPillarRayquazaCryDone: e.VarGet(0x40d7),
      iceStepCount: e.VarGet(0x4022),
      victoryRoad1FState: e.VarGet(0x40c3),
      elite4State: e.VarGet(0x409c),
      surfing: Boolean(u8(addr('gPlayerAvatar')) & 0x08),
      underwater: Boolean(u8(addr('gPlayerAvatar')) & 0x10),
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
    let sceneVisible = false;
    if (active3d) {
      const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      sceneVisible = hasSceneDetail(pixels, w, h);
    }
    const png3d = (active3d ? canvas3d : canvas2d).toDataURL('image/png').split(',')[1];
    host.setViewMode('2d', false);
    host.renderFrame();
    return {
      meta: {
        name, ...cur, facing: e.GetPlayerFacingDirection(),
        weather: u8(addr('gMapHeader') + 0x16),
        mapType: u8(addr('gMapHeader') + 0x17),
        active3d, sceneVisible, backend: host.getRendererBackend(), assetCount: host.getLoaded3dAssetCount(),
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
    if (sevenOrEightMode) {
      log.partyStart = inspectParty().map((m) => ({ sp: m.species, lv: m.level, hp: m.hp, maxHP: m.maxHP, pp: m.pp }));
    }
    stats.battles.push(log);
    const shotName = wild && at(map.route102, origin) ? 'route_102_wild'
      : trainer && at(map.route103, origin) ? 'route_103_rival_battle' : null;
    const preferredMoveIdx = (battler = 0) => {
      // struct BattlePokemon size is 0x58: moves[4] at +0x0C, pp[4] at +0x24.
      const isDouble = Boolean(typeFlags & 1);
      const base = addr('gBattleMons');
      const self = base + battler * 0x58;
      const moves = [];
      const pps = [];
      const tormented = leagueMode && (u32(self + 0x50) >>> 31);
      const last = tormented ? u16(addr('gLastMoves') + 2 * battler) : 0;
      const disabled = leagueMode && battler === 0 ? u16(addr('gDisableStructs') + 4) : 0;
      for (let m = 0; m < 4; m++) {
        moves.push(u16(self + 0x0c + m * 2));
        pps.push(moves[m] === last || moves[m] === disabled ? 0 : u8(self + 0x24 + m));
      }
      // Prefer Muddy Water (330), Mud Shot (341), Water Pulse (352), Water Gun (55), Mud-Slap (189), Ember (52), Absorb (71), Tackle (33), Scratch (10), Pound (1).
      const foe = base + 0x58;
      const types = [u8(foe + 0x21), u8(foe + 0x22)];
      const foeAbility = u8(foe + 0x20);
      if (leagueMode && origin.mapGroup === 16) {
        const turn = [u16(foe),u16(foe+0x28),u16(self+0x28),...pps].join(',');
        log.turns ??= [];
        if (log.turns.at(-1) !== turn) log.turns.push(turn);
      }
      const surfIdx = moves.indexOf(57);
      const selfLv = u8(self + 0x2a);
      const foeLv = u8(foe + 0x2a);
      const isNormalResisted = types.includes(5) || types.includes(7) || types.includes(8);
      const saveSurf = sevenOrEightMode && !isDouble && surfIdx >= 0 && pps[surfIdx] <= 10
        && !isNormalResisted && foeAbility !== 22 && (selfLv >= foeLv + 10 || pps[surfIdx] <= 4);
      // In double battles, let Castform open with Rain Dance (240) to boost Surf & Weather Ball
      // and cut SolarBeam/Flamethrower damage.
      if (sevenOrEightMode && isDouble && battler === 2) {
        const rainIdx = moves.indexOf(240);
        const alreadyRaining = hasGlobal('gBattleWeather') ? Boolean(u16(addr('gBattleWeather')) & 0x07) : pps[rainIdx] < 5;
        if (rainIdx >= 0 && pps[rainIdx] > 0 && !alreadyRaining) return rainIdx;
      }
      const priority = leagueMode && origin.mapGroup === 16 && !isDouble
        ? (origin.mapNum === 4 && types.includes(4) ? [57,127,70,249]
          : origin.mapNum === 4 && u16(foe+0x28) < 35 ? [249,70,57,127]
          : origin.mapNum === 0 && types.includes(11) ? [249,127,70,57]
          : origin.mapNum === 1 ? [57,127,311,70,249]
          : origin.mapNum === 2 ? [249,127,57,70,311]
          : origin.mapNum === 3 && !types.includes(11) ? [127,57,70,311,249]
          : origin.mapNum === 3 ? [70,57,127,249]
          : types.some(t => [11,12,16].includes(t)) ? [70,311,57,127,249] : [57,127,70,311,249])
        : sevenOrEightMode && isDouble
        ? [57, 330, 58, 59, 352, 55, 317, 263, 311, 249, 70, 36, 52, 33, 10, 1, 341, 189]
        : highEightMode
          ? (types.includes(11) && types.includes(16)
            ? [351, 70, 249, 311, 317, 263, 58, 59, 57, 291, 33, 10, 1]
            : types.includes(11)
              ? [351, 70, 249, 311, 317, 263, 58, 59, 57, 291, 33, 10, 1]
              : (saveSurf
                ? (types.includes(2) ? [351, 58, 59, 317, 70, 57, 291, 330, 352, 55, 263, 36, 33, 10, 1, 52, 249]
                  : [70, 351, 58, 59, 57, 291, 330, 317, 352, 55, 263, 36, 33, 10, 1, 52, 249])
                : types.includes(12) ? [58, 59, 70, 263, 57, 291, 330, 317, 36, 52, 33, 10, 1, 341, 352, 55, 189]
                : (types.includes(2) || foeAbility === 26) ? [351, 58, 59, 57, 291, 330, 317, 70, 352, 55, 263, 36, 33, 10, 1, 52, 249]
                : (types.includes(10) || types.includes(4) || types.includes(5)) ? [57, 291, 330, 352, 55, 89, 341, 189, 70, 249, 263, 33, 10, 1]
                : [57, 89, 58, 351, 330, 341, 352, 55, 70, 291, 317, 263, 52, 71, 33, 10, 1, 189]))
          : sevenBadgesMode
          ? (saveSurf
            ? (types.includes(2) ? [58, 59, 317, 70, 57, 330, 352, 55, 263, 36, 33, 10, 1, 52, 249]
              : [70, 58, 59, 57, 330, 317, 352, 55, 263, 36, 33, 10, 1, 52, 249])
            : types.includes(12) ? [58, 59, 70, 263, 57, 330, 317, 36, 52, 33, 10, 1, 341, 352, 55, 189]
            : (types.includes(2) || foeAbility === 26) ? [58, 59, 57, 330, 317, 70, 352, 55, 263, 36, 33, 10, 1, 52, 249]
            : (types.includes(10) || types.includes(4) || types.includes(5)) ? [57, 330, 352, 55, 89, 341, 189, 70, 249, 263, 33, 10, 1]
            : [57, 89, 58, 330, 341, 352, 55, 70, 317, 263, 52, 71, 33, 10, 1, 189])
          : highBadgeMode
          ? (types.includes(12) ? [58, 59, 263, 57, 330, 317, 36, 52, 33, 10, 1, 341, 352, 55, 189]
            : (types.includes(2) || foeAbility === 26) ? [58, 59, 57, 330, 317, 352, 55, 263, 36, 33, 10, 1, 52, 249]
            : (types.includes(10) || types.includes(4) || types.includes(5)) ? [57, 330, 352, 55, 89, 341, 189, 249, 263, 33, 10, 1]
            : [57, 89, 58, 330, 341, 352, 55, 317, 263, 52, 71, 33, 10, 1, 189])
          : (types.includes(12) ? [52, 33, 10, 1, 341, 330, 352, 55, 189]
            : (types.includes(2) || foeAbility === 26) ? [330, 352, 55, 33, 10, 1, 52, 249]
            : (types.includes(10) || types.includes(4) || types.includes(5)) ? [330, 352, 55, 341, 189, 249, 33, 10, 1]
            : [330, 341, 352, 55, 52, 71, 33, 10, 1, 189]);
      for (const id of priority) {
        const idx = moves.findIndex((mv, i) => mv === id && pps[i] > 0);
        if (idx >= 0) return idx;
      }
      const anyDamaging = moves.findIndex((mv, i) => mv > 0 && mv !== 45 && mv !== 39 && mv !== 43 && mv !== 182 && pps[i] > 0);
      if (anyDamaging >= 0) return anyDamaging;
      const anyPp = moves.findIndex((mv, i) => mv > 0 && pps[i] > 0);
      return anyPp >= 0 ? anyPp : 0;
    };
    const moveCursorTo = (cursorAddr, targetSlot) => {
      for (let k = 0; k < 6; k++) {
        const curSlot = u8(cursorAddr);
        if (curSlot === targetSlot) return;
        const curCol = curSlot & 1;
        const curRow = curSlot >> 1;
        const tgtCol = targetSlot & 1;
        const tgtRow = targetSlot >> 1;
        if (curCol !== tgtCol) tap(tgtCol > curCol ? 'right' : 'left', 2, 6);
        else if (curRow !== tgtRow) tap(tgtRow > curRow ? 'down' : 'up', 2, 6);
      }
    };
    const actionCursor = addr('gActionSelectionCursor');
    const moveCursor = addr('gMoveSelectionCursor');
    // Controller 18 is CHOOSEACTION; 19 is YESNOBOX; 20 is CHOOSEMOVE; 22 is CHOOSEPOKEMON.
    const activePlayerBattler = () => {
      const flagsExec = u32(addr('gBattleControllerExecFlags'));
      if (flagsExec & 1) return 0;
      if (sevenOrEightMode && (flagsExec & 4)) return 2;
      return -1;
    };
    const battleCmd = (battler) => (battler >= 0 ? u8(addr('gBattleBufferA') + battler * 0x200) : -1);
    const maxBattleSteps = trainer ? 2400 : 900;
    for (let i = 0; i < maxBattleSteps && inBattle(); i++) {
      const battler = activePlayerBattler();
      const cmd = battleCmd(battler);
      // Keep the core attack set when prompted to forget a move for lower-value level-up moves.
      // In seven-badge mode, also decline Earthquake (89) since Tate & Liza's team is all Flying/Levitate
      // and Strength/Rock Smash/Surf are HMs needed for navigation.
      const instr = u32(addr('gBattlescriptCurrInstr'));
      const declineMoves = highEightMode ? [36, 89, 117, 182, 193, 283, 300]
        : sevenBadgesMode ? [36, 89, 117, 182, 193, 300] : [36, 117, 182, 193, 300];
      if (instr && u8(instr) === 0x5a && declineMoves.includes(u16(addr('gMoveToLearn')))) {
        tap('b', 2, 16);
        continue;
      }
      if (highBadgeMode && cmd === 19) {
        host.runFrames(18);
        tap(u16(addr('gBattleMons') + battler * 0x58 + 0x28) > 0 ? 'b' : 'a', 2, 16);
        continue;
      }
      if (highBadgeMode && cmd === 22) {
        host.runFrames(18);
        if (u16(addr('gBattleMons') + battler * 0x58 + 0x28) > 0) {
          tap('b', 2, 16);
        } else {
          tap('down', 2, 10);
          tap('a', 2, 16);
          tap('a', 2, 16);
        }
        continue;
      }
      if (cmd === 18) {
        host.runFrames(18);
        if (shotName && !battleShots.some(({ meta }) => meta.name === shotName)) {
          battleShots.push(capture(shotName));
        }
        const wantRun = wild && (!tryWildVictory || party().hp <= 12 || i > 260);
        moveCursorTo(actionCursor + battler, wantRun ? 3 : 0);
      } else if (cmd === 20) {
        host.runFrames(12);
        moveCursorTo(moveCursor + battler, preferredMoveIdx(battler));
      }
      tap('a', 2, 16);
    }
    if (inBattle()) {
      battleShots.push(capture('battle_timeout'));
      return 'battle_timeout';
    }
    log.outcomeCode = u8(addr('gBattleOutcome'));
    log.outcome = battleOutcomes[log.outcomeCode] ?? 'other';
    if (sevenOrEightMode) {
      log.partyEnd = inspectParty().map((m) => ({ sp: m.species, lv: m.level, hp: m.hp, maxHP: m.maxHP, pp: m.pp }));
    }
    settleFade();
    if (log.outcome === 'lost' || (log.outcome === 'drew' && party().hp === 0)) return 'battle_lost';
    if (trainer && log.outcome !== 'won') return 'trainer_outcome_not_won';
    return null;
  }

  function resolve(options) {
    let cutscene = false;
    let openedTutorial = false;
    for (let i = 0; i < 360; i++) {
      if (inBattle()) {
        const reason = finishBattle(options);
        if (reason) return reason;
      } else if (locked()) {
        cutscene = true;
        if (!openedTutorial && at(map.rustboro) && e.VarGet(0x405a) === 6 && flag('matchCallAdded')) {
          // The forced Start menu only accepts the fourth entry. Match Call is
          // third on the next screen. Back out after the mandatory call.
          openedTutorial = true;
          host.runFrames(30);
          for (let j = 0; j < 3; j++) tap('down', 2, 14);
          if (e.Menu_GetCursorPos() !== 3) return 'tutorial_cursor_unverified';
          tap('a', 2, 240);
          tap('down', 2, 32);
          tap('down', 2, 32);
          tap('a', 2, 180);
          for (let j = 0; j < 32; j++) tap('a', 2, 24);
          for (let j = 0; j < 20 && locked(); j++) tap('b', 2, 40);
          continue;
        }
        // Decline the optional rival rematch on the way to the ferry, and decline nicknaming Castform.
        const declineYesNo = (at(map.rustboro) && e.VarGet(0x405a) === 8)
          || (sixBadgesMode && at(map.weatherInstitute2F) && e.VarGet(0x40b3) >= 1);
        tap(declineYesNo ? 'b' : 'a', 2, 20);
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

  function occupiedTiles(playerId, playerElev = null) {
    const occupied = new Set();
    const base = addr('gObjectEvents');
    for (let i = 0; i < 16; i++) {
      const obj = base + i * 0x24;
      if (i !== playerId && (u8(obj) & 1) && !(u8(obj + 1) & 0x20)) {
        if (playerElev !== null) {
          const objElev = u8(obj + 0x0b) & 0x0f;
          if (playerElev !== 0 && playerElev !== 15 && objElev !== 0 && objElev !== 15 && playerElev !== objElev) {
            continue;
          }
        }
        occupied.add(`${s16(obj + 0x10)},${s16(obj + 0x12)}`);
      }
    }
    return occupied;
  }

  function findStep(start, goal, blocked, extraOccupied = null) {
    const layout = addr('gBackupMapLayout');
    const width = s16(layout);
    const height = s16(layout + 4);
    const mapPtr = u32(layout + 8);
    const east = sevenOrEightMode ? width - border : width - border - 1;
    const south = height - border;
    const inside = (x, y) => x >= border && x < east && y >= border && y < south;
    const elevAt = (x, y) => (x >= 0 && y >= 0 && x < width && y < height
      ? u16(mapPtr + (y * width + x) * 2) >> 12 : 0);
    const startElev = u8(addr('gObjectEvents') + start.objectEventId * 0x24 + 0x0b) & 0x0f;
    const startSurfing = Boolean(u8(addr('gPlayerAvatar')) & 0x08);
    const startUnderwater = Boolean(u8(addr('gPlayerAvatar')) & 0x10);
    const isTileGoal = (x, y) => goal.tiles.some(([tx, ty]) => x === tx + border && y === ty + border);
    const isGoal = (x, y, dir) => {
      if (goal.edge) {
        if (dir !== goal.edge) return false;
        if (dir === 'up') return y === border - 1 && x >= border && x < east;
        if (dir === 'down') return y === south && x >= border && x < east;
        return x === (dir === 'left' ? border - 1 : east) && y >= border && y < south;
      }
      if (goal.grass) return inside(x, y) && grass(e.MapGridGetMetatileBehaviorAt(x, y));
      if (highEightMode && goal.deepWater) return inside(x, y) && e.MapGridGetMetatileBehaviorAt(x, y) === 0x12;
      if (highEightMode && goal.surfaceSpot) return inside(x, y) && ![0x19, 0x2a].includes(e.MapGridGetMetatileBehaviorAt(x, y));
      return isTileGoal(x, y);
    };
    if (highEightMode && (goal.deepWater || goal.surfaceSpot) && isGoal(start.objectX, start.objectY)) return {};
    if (goal.tiles && isTileGoal(start.objectX, start.objectY)) {
      if (!goal.door) return {};
      // Indoor exits activate on a direction press from the warp tile itself.
      const dir = arrowWarps[e.MapGridGetMetatileBehaviorAt(start.objectX, start.objectY)];
      if (dir) return { dir, key: `${start.objectX},${start.objectY}`, onArrowWarp: true };
      if (sevenOrEightMode && goal.arrived) return {};
    }

    const occupied = occupiedTiles(start.objectEventId, startElev);
    if (extraOccupied) for (const k of extraOccupied) occupied.add(k);
    const queue = [{ x: start.objectX, y: start.objectY, elev: startElev, cost: 0 }];
    const costs = new Map([[`${start.objectX},${start.objectY},${startElev}`, 0]]);
    // Weighted breadth-first search prioritizes paved paths and replans around NPCs.
    while (queue.length) {
      let min = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[min].cost) min = i;
      const cur = queue.splice(min, 1)[0];
      if (cur.cost !== costs.get(`${cur.x},${cur.y},${cur.elev}`)) continue;
      if (cur.done) return { ...cur.first, cost: cur.cost, end: `${cur.x - border},${cur.y - border}`, sample: cur.sample };
      const prevTileElev = elevAt(cur.x, cur.y);
      for (const [dir, [dx, dy]] of Object.entries(directions)) {
        let x = cur.x + dx;
        let y = cur.y + dy;
        let behavior = e.MapGridGetMetatileBehaviorAt(x, y);
        let ledgeElev = null;
        if (behavior === ledges[dir] && inside(x, y)) {
          if (sevenOrEightMode) ledgeElev = elevAt(x, y);
          x += dx;
          y += dy;
          behavior = e.MapGridGetMetatileBehaviorAt(x, y);
        }
        const done = isGoal(x, y, dir);
        const key = `${x},${y}`;
        if ((!inside(x, y) && !done) || occupied.has(key) || blocked.has(key)) continue;
        const opensDoor = done && goal.door;
        if (e.MapGridGetCollisionAt(x, y) !== 0 && !(opensDoor && door(behavior))) continue;
        const rawElev = elevAt(x, y);
        const allowWater = Boolean((goal.allowSurf || (highEightMode && startUnderwater)) && behavior >= 0x10 && behavior <= 0x15 && !(highEightMode && behavior === 0x13));
        if (sevenOrEightMode && goal.allowSurf && startSurfing && !allowWater && !done) continue;
        const waterElevTransition = Boolean((goal.allowSurf || (highEightMode && startUnderwater)) && ((cur.elev === 1 && rawElev === 3) || (cur.elev === 3 && rawElev === 1)));
        const effElev = ledgeElev === 0 ? 0 : cur.elev;
        if (inside(x, y) && effElev !== 0 && rawElev !== 0 && rawElev !== 15 && rawElev !== effElev && !waterElevTransition) continue;
        if (behavior >= 0x10 && behavior <= 0x15 && !allowWater) continue;
        if ((behavior >= 0x30 && behavior <= 0x3f) || (door(behavior) && !opensDoor)) continue;
        if (highBadgeMode && (behavior === 0xd0 || (behavior >= 0xd3 && behavior <= 0xd6))) continue;
        if (highEightMode && !goal.allowCurrents && behavior >= 0x50 && behavior <= 0x53) continue;
        if (sevenOrEightMode && at(map.mossdeepGym, start) && !goal.tiles?.some(([tx, ty]) => tx === 21 && ty === 6) && x === border + 21 && y === border + 6) continue;
        // Avoid the optional grass-type trainer's sight line with a solo water starter,
        // and steer clear of the buried Selfdestruct Ninja Boy on Route 113.
        const detour = (at(map.route116, start) && (
          (x === border + 22 && y >= border + 13 && y <= border + 19)
          || (y === border + 13 && x > border + 36 && x < border + 42)
        )) || (at(map.route113, start) && Math.abs(x - (border + 29)) <= 1 && Math.abs(y - (border + 6)) <= 1)
          || (highBadgeMode && at(map.route119, start) && (
            (x === border + 7 && y >= border + 74 && y <= border + 77)
            || (y === border + 74 && x >= border + 7 && x <= border + 10)
          ))
          || (sevenBadgesMode && at(map.route118, start) && (
            Math.abs(x - (border + 39)) <= 2 && y >= border + 13 && y <= border + 17
          ));
        const nextElev = (rawElev === 15 || prevTileElev === 15) ? cur.elev : rawElev;
        const stateKey = `${x},${y},${nextElev}`;
        const isWildSeaweed = highEightMode && (behavior === 0x22 || behavior === 0x2a);
        const cost = cur.cost + ((grass(behavior) || isWildSeaweed) && !goal.grass ? 18 : 1) + (detour ? 200 : 0);
        if (cost >= (costs.get(stateKey) ?? Infinity)) continue;
        costs.set(stateKey, cost);
        queue.push({
          x, y, elev: nextElev, cost, done,
          first: cur.first ?? { dir, key },
          sample: (cur.sample ? cur.sample + '>' : '') + ((cur.sample?.length ?? 0) < 60 ? `${dir[0]}` : ''),
        });
      }
    }
    return null;
  }

  function waitForClearCrossing(cur, next) {
    if (!at(map.route116, cur) || !next.key) return;
    const [x, y] = next.key.split(',').map(Number);
    if (x !== border + 22 || Math.abs(y - (border + 16)) > 3) return;
    // The trainer turns in place. Cross on the side she isn't watching.
    const facingUs = y < border + 16 ? 2 : 1;
    for (let i = 0; i < 16; i++) {
      const obj = addr('gObjectEvents') + i * 0x24;
      if (!(u8(obj) & 1) || s16(obj + 0x10) !== x || s16(obj + 0x12) !== border + 16) continue;
      for (let n = 0; n < 120 && (u8(obj + 0x18) & 15) === facingUs; n++) host.runFrames(4);
      return;
    }
  }

  function navigate(target, goal, limit = 180) {
    const start = state();
    const origin = [start.mapGroup, start.mapNum];
    const blocked = new Set();
    const remembered = new Set();
    const trace = [];
    const pathTrace = [];
    let retries = 0;
    for (let i = 0; i < limit; i++) {
      const reason = resolve({ tryWildVictory: (at(map.graniteCave1F) && party().level < gymTargetLevel)
        || (at(map.woods) && party().level < 15 && party().hp >= 25) });
      if (reason) return reason;
      const cur = state();
      if (target && at(target, cur)) {
        host.runFrames(32);
        return resolve() ?? (at(target) ? null : 'unexpected_map_transition');
      }
      if (goal.arrived && goal.arrived(cur)) {
        settleFade();
        return resolve();
      }
      if (!at(origin, cur)) return 'unexpected_map_transition';
      const curElev = u8(addr('gObjectEvents') + cur.objectEventId * 0x24 + 0x0b) & 0x0f;
      const liveOcc = occupiedTiles(cur.objectEventId, curElev);
      for (const k of remembered) {
        if (liveOcc.has(k)) continue;
        const [ox, oy] = k.split(',').map(Number);
        if (Math.abs(ox - cur.objectX) <= 7 && Math.abs(oy - cur.objectY) <= 6) remembered.delete(k);
      }
      for (const k of liveOcc) remembered.add(k);
      const next = findStep(cur, goal, blocked, remembered);
      if (!next) {
        if (retries++ >= 4) {
          const pElev = u8(addr('gObjectEvents') + cur.objectEventId * 0x24 + 0x0b) & 0x0f;
          const occ = [...remembered].map((k) => {
            const [ox, oy] = k.split(',').map(Number);
            return `${ox - border},${oy - border}`;
          });
          const rows = [];
          const layout = addr('gBackupMapLayout');
          const mw = s16(layout) - border * 2;
          const mh = s16(layout + 4) - border * 2;
          if (mw <= 20 && mh <= 22) {
            for (let ty = 0; ty < mh; ty++) {
              let r = '';
              for (let tx = 0; tx < mw; tx++) {
                const c = e.MapGridGetCollisionAt(tx + border, ty + border);
                const b = e.MapGridGetMetatileBehaviorAt(tx + border, ty + border);
                r += `${c}:${b.toString(16)} `;
              }
              rows.push(`${ty}:${r.trim()}`);
            }
          }
          return `no_path_found:${JSON.stringify(goal)}:at=${cur.x},${cur.y}:elev=${pElev}:occ=${occ.join('|')}:grid=${rows.join('/')}`;
        }
        blocked.clear();
        if (retries >= 2) remembered.clear();
        host.runFrames(44);
        continue;
      }
      if (!next.dir) return null;
      waitForClearCrossing(cur, next);
      const st = step(next.dir);
      trace.push(`${cur.x},${cur.y}:${next.dir}->${st}`);
      if (trace.length > 24) trace.shift();
      pathTrace.push(`${cur.x},${cur.y}(${next.dir},c=${next.cost},end=${next.end},path=${next.sample})`);
      if (pathTrace.length > 6) pathTrace.shift();
      if (st === 'blocked') {
        if (next.onArrowWarp) return 'directional_warp_blocked';
        blocked.add(next.key);
      }
      else if (stats.stepsTaken % 8 === 0) blocked.clear();
      if (trace.length >= 8) {
        const last = trace.slice(-8);
        if (last[0] === last[2] && last[2] === last[4] && last[4] === last[6]
          && last[1] === last[3] && last[3] === last[5] && last[5] === last[7]) {
          const cur2 = state();
          const pElev = u8(addr('gObjectEvents') + cur2.objectEventId * 0x24 + 0x0b) & 0x0f;
          const occ = [...occupiedTiles(cur2.objectEventId, pElev)].map((k) => {
            const [ox, oy] = k.split(',').map(Number);
            return `${ox - border},${oy - border}`;
          });
          const near = [];
          for (let dy = -3; dy <= 3; dy++) {
            let row = '';
            for (let dx = -3; dx <= 3; dx++) {
              const tx = cur2.objectX + dx;
              const ty = cur2.objectY + dy;
              const col = e.MapGridGetCollisionAt(tx, ty);
              const beh = e.MapGridGetMetatileBehaviorAt(tx, ty);
              row += `${col}:${beh.toString(16)} `;
            }
            near.push(row.trim());
          }
          const goalStr = JSON.stringify(goal);
          return `navigation_oscillation:${goalStr}:elev=${pElev}:occ=${occ.join('|')}:paths=${pathTrace.join(' / ')}:last=${last.join(';')}`;
        }
      }
    }
    return `navigation_budget_exhausted:${trace.join(';')}`;
  }

  function interact(x, y, complete = resolve) {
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
    return complete();
  }

  function sailToSlateport() {
    return interact(12, 9, () => {
      // Once Briney's menu opens, move from its Cancel default to Slateport.
      for (let i = 0; i < 30 && locked(); i++) {
        if (e.Menu_GetCursorPos() === 2) {
          tap('up', 2, 16);
          if (e.Menu_GetCursorPos() === 1) {
            tap('a', 2, 24);
            return resolve() ?? (at(map.route109) ? null : 'slateport_arrival_unverified');
          }
        }
        tap('a', 2, 22);
      }
      return 'slateport_ferry_menu_unverified';
    });
  }

  function sailWithBriney(localId, defaultCursor, targetMap, errLabel, approachTiles = null) {
    if (approachTiles) {
      const moveErr = navigate(null, { tiles: approachTiles }, 320);
      if (moveErr) return moveErr;
    }
    let bx = null;
    let by = null;
    for (let i = 0; i < 16; i++) {
      const obj = addr('gObjectEvents') + i * 0x24;
      if ((u8(obj) & 1) && u8(obj + 8) === localId) {
        bx = s16(obj + 0x10) - border;
        by = s16(obj + 0x12) - border;
        break;
      }
    }
    if (bx === null) return `${errLabel}_npc_missing`;
    return interact(bx, by, () => {
      for (let i = 0; i < 40 && locked(); i++) {
        if (e.Menu_GetCursorPos() === defaultCursor) {
          let pos = defaultCursor;
          for (let stepIdx = 0; stepIdx < defaultCursor; stepIdx++) {
            tap('up', 2, 16);
            const nextPos = e.Menu_GetCursorPos();
            if (nextPos >= pos) {
              pos = nextPos;
              break;
            }
            pos = nextPos;
          }
          if (pos === 0) {
            tap('a', 2, 24);
            return resolve() ?? (at(targetMap) ? null : `${errLabel}_arrival_unverified`);
          }
        }
        tap('a', 2, 22);
      }
      return `${errLabel}_menu_unverified`;
    });
  }

  function enterPetalburgGymDoor(doorX, doorY, inDest) {
    if (inDest(state())) return null;
    const err = interact(doorX, doorY, () => {
      for (let i = 0; i < 30 && !inDest(state()); i++) {
        if (!locked()) break;
        tap('a', 2, 22);
      }
      settleFade();
      return resolve() ?? (inDest(state()) ? null : 'door_locked_or_unmoved');
    });
    return err;
  }

  function petalburgGymToNorman() {
    const inEntrance = (s) => s.y >= 105 && s.y <= 111;
    const inSpeed = (s) => s.y >= 79 && s.y <= 85;
    const inDefense = (s) => s.y >= 53 && s.y <= 59;
    const inStrength = (s) => s.y >= 14 && s.y <= 20;
    const inLeader = (s) => s.y <= 8;
    const clearRoom = (inRoom, trainerX, trainerY, doorX, doorY, inNext) => {
      if (!inRoom(state())) return null;
      const firstTry = enterPetalburgGymDoor(doorX, doorY, inNext);
      if (!firstTry) return null;
      if (firstTry !== 'door_locked_or_unmoved') return firstTry;
      const fight = interact(trainerX, trainerY);
      if (fight) return fight;
      return enterPetalburgGymDoor(doorX, doorY, inNext);
    };
    if (inEntrance(state())) {
      const err = enterPetalburgGymDoor(1, 105, inSpeed);
      if (err) return err;
    }
    const r1 = clearRoom(inSpeed, 4, 81, 7, 79, inDefense);
    if (r1) return r1;
    const r2 = clearRoom(inDefense, 4, 55, 1, 53, inStrength);
    if (r2) return r2;
    const r3 = clearRoom(inStrength, 4, 16, 7, 14, inLeader);
    if (r3) return r3;
    return inLeader(state()) ? null : 'petalburg_gym_path_unverified';
  }

  function exitPetalburgGym() {
    const rooms = [
      { test: (s) => s.y <= 8, doors: [[1, 7], [2, 7]] },
      { test: (s) => s.y >= 14 && s.y <= 20, doors: [[1, 20], [2, 20]] },
      { test: (s) => s.y >= 53 && s.y <= 59, doors: [[1, 59], [2, 59]] },
      { test: (s) => s.y >= 79 && s.y <= 85, doors: [[6, 85], [7, 85]] },
      { test: (s) => s.y >= 105 && s.y <= 111, doors: [[4, 111], [5, 111]] },
    ];
    for (let stepIdx = 0; stepIdx < 8 && at(map.gym); stepIdx++) {
      const s = state();
      const room = rooms.find((r) => r.test(s));
      if (!room) return `petalburg_gym_unknown_room_y=${s.y}`;
      const isExit = s.y >= 105;
      const err = isExit
        ? navigate(map.petalburg, { tiles: room.doors, door: true })
        : navigate(null, { tiles: room.doors, door: true });
      if (err && err !== 'unexpected_map_transition') return err;
      settleFade();
      const resErr = resolve();
      if (resErr) return resErr;
    }
    return at(map.petalburg) ? null : `petalburg_gym_exit_unverified_y=${state().y}`;
  }

  function teachMoveFromTmHm(itemId, moveId, replaceOrder, label) {
    if (party().moves.includes(moveId)) return null;
    if (!e.CheckBagHasItem(itemId, 1)) return `${label}_item_missing`;
    if (locked() || inBattle()) return 'field_locked_before_bag';
    const cb2 = () => u32(addr('gMain') + 4);
    const fieldCb = cb2();
    const bagIndex = e.FlagGet(0x860) + e.FlagGet(0x861);
    tap('start', 2, 40);
    for (let i = 0; i < 9 && e.Menu_GetCursorPos() !== bagIndex; i++) tap('down', 2, 16);
    if (e.Menu_GetCursorPos() !== bagIndex) return 'bag_menu_cursor_unverified';
    tap('a', 2, 90);
    settleFade();
    const bagCb = cb2();
    if (bagCb === fieldCb) return 'bag_did_not_open';
    const bagPos = addr('gBagPosition');
    // gBagPosition: pocket u8 at +5 (TMHM_POCKET=2), cursorPosition[2] u16 at +12, scrollPosition[2] u16 at +22.
    for (let i = 0; i < 6 && u8(bagPos + 5) !== 2; i++) tap(u8(bagPos + 5) > 2 ? 'left' : 'right', 2, 24);
    if (u8(bagPos + 5) !== 2) return 'tmhm_pocket_unverified';
    host.runFrames(20);
    const slotItem = () => e.BagGetItemIdByPocketPosition(3, u16(bagPos + 12) + u16(bagPos + 22));
    for (const dir of ['down', 'up']) {
      for (let i = 0; i < 64 && slotItem() !== itemId; i++) {
        const before = u16(bagPos + 12) + u16(bagPos + 22);
        tap(dir, 2, 14);
        if (u16(bagPos + 12) + u16(bagPos + 22) === before) break;
      }
      if (slotItem() === itemId) break;
    }
    if (slotItem() !== itemId) return `${label}_cursor_unverified_got=${slotItem()}`;
    tap('a', 2, 24);
    tap('a', 2, 32);
    for (let i = 0; i < 40 && cb2() === bagCb; i++) tap('a', 2, 24);
    settleFade();
    const partyCb = cb2();
    if (partyCb === bagCb || partyCb === fieldCb) return 'party_menu_did_not_open';
    const moves = party().moves;
    const needsForget = !moves.includes(0);
    const forgetIdx = replaceOrder.map((m) => moves.indexOf(m)).find((idx) => idx >= 0) ?? -1;
    tap('a', 2, 36);
    if (needsForget) {
      if (forgetIdx < 0) return `no_safe_move_to_forget_moves=${moves.join(',')}`;
      for (let i = 0; i < 40 && cb2() === partyCb; i++) tap('a', 2, 24);
      settleFade();
      host.runFrames(60);
      for (let i = 0; i < forgetIdx; i++) tap('down', 2, 20);
      tap('a', 2, 36);
    }
    for (let i = 0; i < 60 && !party().moves.includes(moveId); i++) tap('a', 2, 28);
    if (!party().moves.includes(moveId)) return `teach_${label}_unverified_moves=${party().moves.join(',')}`;
    for (let i = 0; i < 40 && cb2() !== fieldCb; i++) {
      if (cb2() === bagCb) tap('b', 2, 32);
      else tap('a', 2, 28);
    }
    settleFade();
    for (let i = 0; i < 12 && locked(); i++) tap('b', 2, 24);
    return cb2() === fieldCb && !locked() ? null : 'bag_exit_unverified';
  }

  function teachMoveFromTmHmToSlot(slotIdx, itemId, moveId, replaceOrder, label) {
    const monBefore = inspectParty()[slotIdx];
    if (!monBefore) return `${label}_slot_missing_${slotIdx}`;
    if (monBefore.moves.includes(moveId)) return null;
    if (!e.CheckBagHasItem(itemId, 1)) return `${label}_item_missing`;
    if (locked() || inBattle()) return 'field_locked_before_bag';
    const cb2 = () => u32(addr('gMain') + 4);
    const fieldCb = cb2();
    const bagIndex = e.FlagGet(0x860) + e.FlagGet(0x861);
    tap('start', 2, 40);
    for (let i = 0; i < 9 && e.Menu_GetCursorPos() !== bagIndex; i++) tap('down', 2, 16);
    if (e.Menu_GetCursorPos() !== bagIndex) return 'bag_menu_cursor_unverified';
    tap('a', 2, 90);
    settleFade();
    const bagCb = cb2();
    if (bagCb === fieldCb) return 'bag_did_not_open';
    const bagPos = addr('gBagPosition');
    for (let i = 0; i < 6 && u8(bagPos + 5) !== 2; i++) tap(u8(bagPos + 5) > 2 ? 'left' : 'right', 2, 24);
    if (u8(bagPos + 5) !== 2) return 'tmhm_pocket_unverified';
    host.runFrames(20);
    const slotItem = () => e.BagGetItemIdByPocketPosition(3, u16(bagPos + 12) + u16(bagPos + 22));
    for (const dir of ['down', 'up']) {
      for (let i = 0; i < 64 && slotItem() !== itemId; i++) {
        const before = u16(bagPos + 12) + u16(bagPos + 22);
        tap(dir, 2, 14);
        if (u16(bagPos + 12) + u16(bagPos + 22) === before) break;
      }
      if (slotItem() === itemId) break;
    }
    if (slotItem() !== itemId) return `${label}_cursor_unverified_got=${slotItem()}`;
    tap('a', 2, 24);
    tap('a', 2, 32);
    for (let i = 0; i < 40 && cb2() === bagCb; i++) tap('a', 2, 24);
    settleFade();
    const partyCb = cb2();
    if (partyCb === bagCb || partyCb === fieldCb) return 'party_menu_did_not_open';
    for (let i = 0; i < slotIdx; i++) tap('down', 2, 20);
    const moves = monBefore.moves;
    const needsForget = !moves.includes(0);
    const forgetIdx = replaceOrder.map((m) => moves.indexOf(m)).find((idx) => idx >= 0) ?? -1;
    tap('a', 2, 36);
    if (needsForget) {
      if (forgetIdx < 0) return `no_safe_move_to_forget_moves=${moves.join(',')}`;
      for (let i = 0; i < 40 && cb2() === partyCb; i++) tap('a', 2, 24);
      settleFade();
      host.runFrames(60);
      for (let i = 0; i < forgetIdx; i++) tap('down', 2, 20);
      tap('a', 2, 36);
    }
    for (let i = 0; i < 60 && !inspectParty()[slotIdx].moves.includes(moveId); i++) tap('a', 2, 28);
    if (!inspectParty()[slotIdx].moves.includes(moveId)) {
      return `teach_${label}_unverified_moves=${inspectParty()[slotIdx].moves.join(',')}`;
    }
    for (let i = 0; i < 40 && cb2() !== fieldCb; i++) {
      if (cb2() === bagCb) tap('b', 2, 32);
      else tap('a', 2, 28);
    }
    settleFade();
    for (let i = 0; i < 12 && locked(); i++) tap('b', 2, 24);
    return cb2() === fieldCb && !locked() ? null : 'bag_exit_unverified';
  }

  function prepareWaterfall() {
    if (party().moves.includes(127)) return null;
    if (!at(map.lilycoveMoveDeleter) || party().moves.join() !== '70,249,57,291') return 'unexpected_move_set';
    const callback = () => u32(addr('gMain') + 4);
    const field = callback();
    const err = interact(4, 4, () => {
      // Accept the prompt, choose the lead, then wait for the move picker.
      for (let i = 0; i < 60 && callback() === field; i++) tap('a', 2, 22);
      host.runFrames(110);
      const partyMenu = callback();
      if (partyMenu === field) return 'party_picker_missing';
      for (let i = 0; i < 12 && callback() === partyMenu; i++) tap('a', 2, 24);
      host.runFrames(120);
      if (callback() !== field) return 'party_picker_still_open';
      for (let i = 0; i < 40 && callback() === field; i++) tap('a', 2, 22);
      host.runFrames(110);
      if (callback() === field) return 'move_picker_missing';
      for (let i = 0; i < 3; i++) tap('down', 2, 20);
      tap('a', 2, 120);
      for (let i = 0; i < 80 && (callback() !== field || locked()); i++) tap('a', 2, 24);
      if (party().moves.join() !== '70,249,57,0') return 'move_delete_unverified_' + party().moves.join();
      return resolve();
    });
    return err ?? teachMoveFromTmHm(345, 127, [], 'waterfall');
  }

  function useDive() {
    const startMap = [state().mapGroup, state().mapNum];
    const startMode = u8(addr('gPlayerAvatar')) & 0x18;
    if (!flag('receivedHmDive')) return 'hm_dive_missing';
    const r = resolve();
    if (r) return r;
    tap(startMode === 0x10 ? 'b' : 'a', 2, 24);
    for (let i = 0; i < 120; i++) {
      const cur = state();
      const modeNow = u8(addr('gPlayerAvatar')) & 0x18;
      if (!at(startMap, cur) && modeNow !== startMode && !locked()) {
        settleFade();
        host.runFrames(32);
        return resolve();
      }
      if (i > 12 && at(startMap, cur) && !locked() && !inBattle()) {
        const beh = e.MapGridGetMetatileBehaviorAt(cur.objectX, cur.objectY);
        if (i > 30) return `dive_no_transition_at=${cur.mapGroup},${cur.mapNum}@${cur.x},${cur.y}:beh=0x${beh.toString(16)}:av=0x${u8(addr('gPlayerAvatar')).toString(16)}`;
      }
      if (locked() || at(startMap, cur)) tap('a', 2, 18);
      else host.runFrames(12);
    }
    settleFade();
    const end = state();
    return (!at(startMap, end)) ? resolve() : `dive_timeout_at=${end.mapGroup},${end.mapNum}@${end.x},${end.y}`;
  }

  function chooseHalfPartyForMultiBattle() {
    const cb2 = () => u32(addr('gMain') + 4);
    const fieldCb = cb2();
    for (let i = 0; i < 60 && cb2() === fieldCb && !inBattle(); i++) tap('a', 2, 24);
    settleFade();
    if (inBattle()) return finishBattle();
    if (cb2() === fieldCb) return 'multi_party_menu_did_not_open';
    const partyNow = inspectParty();
    const eligibleCount = partyNow.filter((m) => m.hp > 0).length;
    const targetPick = Math.min(3, eligibleCount);
    if (targetPick < 1) return 'no_eligible_mon_for_multi_battle';
    // Cursor starts at slot 0. Walk down through filled slots and select each eligible mon.
    let picked = 0;
    for (let i = 0; i < partyNow.length && picked < targetPick; i++) {
      if (partyNow[i].hp > 0) {
        tap('a', 2, 24);
        tap('a', 2, 28);
        picked++;
      }
      if (picked < targetPick) tap('down', 2, 18);
    }
    // In PARTY_LAYOUT_SINGLE with fewer than 3 mons, pressing UP from slot 0 reaches CANCEL (7),
    // and UP again reaches CONFIRM (6). Fall back cleanly if gPartyMenu is absent.
    const slotIdAddr = hasGlobal('gPartyMenu') ? addr('gPartyMenu') + 0x0c : null;
    if (picked < 3) {
      if (hasGlobal('gSelectedOrderFromParty') && u8(addr('gSelectedOrderFromParty')) === 0) {
        return 'multi_party_order_empty';
      }
      // From last picked slot, press down once to hit CONFIRM (on 2-mon party: 0 -> 1 -> CONFIRM).
      tap('down', 2, 18);
    }
    const waitForBattleOrField = (maxTicks = 80) => {
      for (let i = 0; i < maxTicks && !inBattle(); i++) {
        host.runFrames(12);
        if (cb2() === fieldCb && !locked() && i > 6) break;
      }
    };
    tap('a', 2, 32);
    waitForBattleOrField(80);
    if (!inBattle() && cb2() !== fieldCb) {
      // Try stepping down once more or up twice to hit CONFIRM regardless of starting slot.
      tap('down', 2, 18);
      tap('a', 2, 32);
      waitForBattleOrField(80);
    }
    if (!inBattle() && cb2() !== fieldCb) {
      tap('up', 2, 18);
      tap('up', 2, 18);
      tap('a', 2, 32);
      waitForBattleOrField(80);
    }
    if (!inBattle()) return `multi_battle_did_not_start_cb2=${cb2().toString(16)}_field=${fieldCb.toString(16)}_locked=${locked()}_slot=${slotIdAddr ? u8(slotIdAddr) : 'na'}`;
    const bErr = finishBattle();
    if (bErr) return bErr;
    return resolve();
  }

  function pushBoulderSteps(dir, count, label) {
    for (let i = 0; i < count; i++) {
      const r = resolve();
      if (r) return r;
      const before = state();
      host.setButton(dir, true);
      for (let f = 0; f < 60; f += 4) {
        host.runFrames(4);
        const cur = state();
        if (cur.x !== before.x || cur.y !== before.y) {
          host.runFrames(12);
          break;
        }
        if (inBattle()) break;
      }
      host.setButton(dir, false);
      host.runFrames(24);
      const post = resolve();
      if (post) return post;
      const after = state();
      if (after.x === before.x && after.y === before.y) {
        return `${label}_push_blocked_idx=${i}_dir=${dir}_at=${after.x},${after.y}`;
      }
    }
    return null;
  }

  function followCurrentSequence(dirs, label) {
    const landings = [];
    for (let i = 0; i < dirs.length; i++) {
      const r = resolve();
      if (r) return r;
      const startMap = [state().mapGroup, state().mapNum];
      const before = state();
      const btn = dirs[i];
      // Hold direction until a tile move starts (like step()), since a 4-frame tap can just turn.
      const st = step(btn);
      if (st === 'map_change') return resolve();
      let stillCount = 0;
      let prev = state();
      for (let k = 0; k < 200; k++) {
        if (inBattle() || (locked() && !(u8(addr('gPlayerAvatar')) & 0x40))) {
          const br = resolve();
          if (br) return br;
          stillCount = 0;
          prev = state();
          continue;
        }
        const cur = state();
        if (!at(startMap, cur)) {
          settleFade();
          return resolve();
        }
        host.runFrames(6);
        const nxt = state();
        const forced = Boolean(u8(addr('gPlayerAvatar')) & 0x40);
        if (nxt.x === prev.x && nxt.y === prev.y && !forced && !locked()) {
          if (++stillCount >= 6) break;
        } else {
          stillCount = 0;
          prev = nxt;
        }
      }
      const after = state();
      landings.push(`${btn}:${before.x},${before.y}->${after.x},${after.y}`);
      if (after.x === before.x && after.y === before.y && st === 'blocked') {
        return `${label}_blocked_idx=${i}_log=${landings.join('|')}`;
      }
    }
    return resolve();
  }

  function followIceString(pathStr, label) {
    const dirMap = { U: 'up', D: 'down', L: 'left', R: 'right' };
    for (let i = 0; i < pathStr.length; i++) {
      const r = resolve();
      if (r) return r;
      const before = state();
      const btn = dirMap[pathStr[i]];
      const st = step(btn);
      if (st === 'locked') {
        const r2 = resolve();
        if (r2) return r2;
      }
      if (at(map.sootopolisGymB1F)) return `${label}_fell_to_b1f_at_idx=${i}`;
      const after = state();
      if (after.x === before.x && after.y === before.y) {
        return `${label}_blocked_idx=${i}_dir=${btn}_at=${after.x},${after.y}`;
      }
    }
    return resolve();
  }

  function waitForIceStairs(minStepCount, label) {
    for (let i = 0; i < 40; i++) {
      if (e.VarGet(0x4022) >= minStepCount && !locked()) return null;
      host.runFrames(12);
      const r = resolve();
      if (r) return r;
    }
    return e.VarGet(0x4022) >= minStepCount ? null : `${label}_ice_count=${e.VarGet(0x4022)}_expected>=${minStepCount}`;
  }

  function solveSootopolisGymIce() {
    const s = () => state();
    if (s().y >= 20) {
      const err = navigate(null, { tiles: [[8, 20]] }, 180)
        ?? followIceString('U', 'sooto_enter_r1')
        ?? followIceString('LURRUL', 'sooto_r1')
        ?? waitForIceStairs(9, 'sooto_r1_stairs')
        ?? followIceString('UUU', 'sooto_r1_to_r2');
      if (err) return err;
    }
    if (s().y >= 14 && s().y <= 16) {
      const err = navigate(null, { tiles: [[8, 14]] }, 120)
        ?? followIceString('LLLUURRDRRDRRUULLL', 'sooto_r2')
        ?? waitForIceStairs(29, 'sooto_r2_stairs')
        ?? followIceString('UUU', 'sooto_r2_to_r3');
      if (err) return err;
    }
    if (s().y >= 9 && s().y <= 11) {
      const err = navigate(null, { tiles: [[8, 9]] }, 120)
        ?? followIceString('LLULDLLUUURDRRURDRDRDRUURDRDRUUULLLLL', 'sooto_r3')
        ?? waitForIceStairs(68, 'sooto_r3_stairs')
        ?? followIceString('UUU', 'sooto_r3_to_juan');
      if (err) return err;
    }
    if (s().y <= 5) return navigate(null, { tiles: [[8, 3]] }, 120);
    return `sooto_gym_unexpected_pos=${s().x},${s().y}`;
  }

  function answerWallaceAtCaveOfOrigin() {
    const moveErr = navigate(null, { tiles: [[9, 14], [8, 13], [10, 13]] }, 180);
    if (moveErr) return moveErr;
    const cur = state();
    const dir = Object.keys(directions).find((k) => {
      const [dx, dy] = directions[k];
      return cur.objectX + dx === 9 + border && cur.objectY + dy === 13 + border;
    });
    if (!dir) return 'wallace_out_of_reach';
    tap(dir, 2, 10);
    tap('a', 2, 18);
    // Advance story text and pick option 2 (Sky Pillar) whenever the 4-choice prompt appears.
    for (let i = 0; i < 200; i++) {
      if (flag('wallaceGoesToSkyPillar') && !locked()) return null;
      if (locked()) {
        const pos = e.Menu_GetCursorPos();
        if (pos === 0 || pos === 1) {
          tap('down', 2, 14);
          tap('down', 2, 14);
          tap('a', 2, 22);
        } else {
          tap('a', 2, 20);
        }
      } else {
        host.runFrames(12);
      }
    }
    return flag('wallaceGoesToSkyPillar') ? null : 'wallace_sky_pillar_flag_unverified';
  }

  function startSurf(dir) {
    if (u8(addr('gPlayerAvatar')) & 0x08) {
      if (sevenOrEightMode) {
        for (let i = 0; i < 40 && locked(); i++) host.runFrames(12);
      }
      return null;
    }
    if (!flag('badge5')) return 'badge5_missing_for_surf';
    if (!party().moves.includes(57)) return 'surf_move_missing';
    tap(dir, 2, 10);
    tap('a', 2, 18);
    for (let i = 0; i < 60 && !(u8(addr('gPlayerAvatar')) & 0x08); i++) {
      tap('a', 2, 18);
    }
    if (sevenOrEightMode) {
      for (let i = 0; i < 40 && locked(); i++) host.runFrames(12);
    } else {
      host.runFrames(20);
    }
    return (u8(addr('gPlayerAvatar')) & 0x08) ? null : `surf_mount_unverified_at=${state().x},${state().y}`;
  }

  function pushBoulder(dir) {
    const pre = resolve();
    if (pre) return pre;
    host.setButton(dir, true);
    host.runFrames(28);
    host.setButton(dir, false);
    host.runFrames(28);
    return resolve();
  }

  function activateStrengthFacing(dir) {
    if (!e.FlagGet(0x889)) {
      tap(dir, 2, 10);
      tap('a', 2, 18);
      for (let i = 0; i < 120 && !e.FlagGet(0x889); i++) {
        tap('a', 2, 20);
      }
    }
    const r = resolve();
    if (r) return r;
    for (let i = 0; i < 20 && locked(); i++) tap('a', 2, 18);
    return e.FlagGet(0x889) && !locked() ? null : `strength_activate_unverified_at=${state().x},${state().y}`;
  }

  function warpSameMap(tx, ty, isArrived, label) {
    const err = navigate(null, { tiles: [[tx, ty]], door: true, arrived: isArrived }, 320);
    if (err) return err;
    for (let i = 0; i < 30 && !isArrived(state()); i++) {
      host.runFrames(12);
      const r = resolve();
      if (r) return r;
    }
    settleFade();
    return isArrived(state()) ? null : `${label}_unverified_at=${state().x},${state().y}`;
  }

  function stepOnMossdeepSwitch(tx, ty, times) {
    for (let i = 0; i < times; i++) {
      for (let tries = 0; state().x === tx && state().y === ty; tries++) {
        if (tries >= 4) return `mossdeep_switch_stepoff_retries_exhausted:${tx},${ty}`;
        const cur = state();
        // Step off to any walkable non-switch neighbor, then back on.
        const off = findStep(cur, { tiles: [[tx, ty + 1], [tx + 1, ty], [tx - 1, ty], [tx, ty - 1]] }, new Set());
        if (!off || !off.dir) return `mossdeep_switch_stepoff_failed:${tx},${ty}`;
        const stOff = step(off.dir);
        if (stOff !== 'moved' && stOff !== 'locked') return `mossdeep_switch_stepoff_err:${stOff}`;
        const rOff = resolve();
        if (rOff) return rOff;
      }
      const err = navigate(null, { tiles: [[tx, ty]] }, 220) ?? resolve();
      if (err) return err;
      host.runFrames(40);
      const r = resolve();
      if (r) return r;
    }
    return null;
  }

  function mossdeepGymToTateAndLiza() {
    // Verified rotating-tile waypoints from pokeemerald MossdeepCity_Gym layout & rotating_tile_puzzle.c.
    // Entrance room -> W8(1,33) -> W9(20,24)
    const s = () => state();
    if (s().x <= 9 && s().y >= 28) {
      const err = warpSameMap(1, 33, (p) => p.x >= 19 && p.y >= 20 && p.y <= 27, 'mossdeep_w8_to_w9');
      if (err) return err;
    }
    // Purple room (arrive W9 at 20,24) -> P! x1 -> green corridor -> G! x2 -> back to purple room -> P! x2 -> W7(23,20)->W6(9,18)
    if (s().x >= 19 && s().y >= 20 && s().y <= 27) {
      const err = stepOnMossdeepSwitch(23, 24, 1)
        ?? stepOnMossdeepSwitch(15, 34, 2)
        ?? stepOnMossdeepSwitch(23, 21, 2)
        ?? warpSameMap(23, 20, (p) => p.x >= 6 && p.x <= 10 && p.y >= 17 && p.y <= 20, 'mossdeep_w7_to_w6');
      if (err) return err;
    }
    // Corridor between W6(9,18) and W4(7,18) -> W5(8,12)
    if (s().x >= 6 && s().x <= 10 && s().y >= 17 && s().y <= 20) {
      const err = warpSameMap(7, 18, (p) => p.x >= 4 && p.x <= 12 && p.y <= 12, 'mossdeep_w4_to_w5');
      if (err) return err;
    }
    // North-west room (arrive W5 at 8,12): B!(8,10)x3, R!(8,6)x3, B!(6,7)x4, B!(8,10)x1 -> W10(11,3)->W11(11,35)
    if (s().x >= 4 && s().x <= 12 && s().y <= 12) {
      const err = stepOnMossdeepSwitch(8, 10, 3)
        ?? stepOnMossdeepSwitch(8, 6, 3)
        ?? stepOnMossdeepSwitch(6, 7, 4)
        ?? stepOnMossdeepSwitch(8, 10, 1)
        ?? warpSameMap(11, 3, (p) => p.x >= 11 && p.x <= 14 && p.y >= 31, 'mossdeep_w10_to_w11');
      if (err) return err;
    }
    // Green exit room (arrive W11 at 11,35) -> W12(13,32)->W13(21,10)
    if (s().x >= 11 && s().x <= 14 && s().y >= 31) {
      const err = warpSameMap(13, 32, (p) => p.x >= 20 && p.y <= 11, 'mossdeep_w12_to_w13');
      if (err) return err;
    }
    // Leader room (arrive W13 at 21,10) -> approach Tate & Liza at (23,7)/(24,7)
    if (s().x >= 20 && s().y <= 11) {
      return navigate(null, { tiles: [[23, 8], [24, 8]] }, 180);
    }
    return `mossdeep_gym_unexpected_pos=${s().x},${s().y}`;
  }

  function restoreLead() {
    if (party().hp === party().maxHP) return null;
    if (!hasItem(19)) return 'no_restore';
    const cb = () => u32(addr('gMain') + 4);
    const field = cb();
    const bag = e.FlagGet(0x860) + e.FlagGet(0x861);
    tap('start',2,40);
    for (let i=0;i<9 && e.Menu_GetCursorPos() !== bag;i++) tap('down',2,16);
    if (e.Menu_GetCursorPos() !== bag) return 'bag_cursor';
    tap('a',2,100);
    const pos = addr('gBagPosition');
    for(let i=0;i<5 && u8(pos+5);i++) tap('left',2,32);
    if (cb() === field || u8(pos+5) || e.BagGetItemIdByPocketPosition(1,u16(pos+8)+u16(pos+18)) !== 19) return 'restore_cursor';
    tap('a',2,35);
    tap('a',2,110);
    tap('a',2,220);
    for(let i=0;i<12 && (cb() !== field || locked());i++) tap('b',2,50);
    return cb() === field && !locked() && party().hp === party().maxHP ? null : 'restore_failed';
  }

  function hasItem(itemId, count = 1) {
    return Boolean(e.CheckBagHasItem(itemId, count));
  }

  function followFortreeGymPath() {
    const start = state();
    if (!at(map.fortreeGym, start)) return 'not_in_fortree_gym';
    if (start.y === 24 && (start.x === 15 || start.x === 16)) {
      if (start.x === 16) {
        const err = step('left');
        if (err !== 'moved') return `fortree_gym_align_failed:${err}`;
      }
      const err = step('up');
      if (err !== 'moved' && err !== 'locked') return `fortree_gym_entry_failed:${err}`;
      const res = resolve();
      if (res) return res;
    }
    if (state().x !== 15 || state().y !== 23) {
      return `fortree_gym_unexpected_start=${state().x},${state().y}`;
    }
    const dirMap = { N: 'up', S: 'down', W: 'left', E: 'right' };
    const pathStr = 'NWWWWWWWWWWWNNWWNNNEESEEENNNNEENNWWSSSNEENNNNWNWNWWWWWNWNESSEEENNNNNNWWWSSSSSSEEEEWNNNNEEEEEEEEENE';
    for (let i = 0; i < pathStr.length; i++) {
      const res = resolve();
      if (res) return res;
      const cur = state();
      const btn = dirMap[pathStr[i]];
      let st = step(btn);
      if (st === 'locked') {
        const res2 = resolve();
        if (res2) return res2;
        if (state().x === cur.x && state().y === cur.y) {
          st = step(btn);
        } else {
          st = 'moved';
        }
      }
      if (st !== 'moved') {
        return `fortree_gym_step_failed:idx=${i}:dir=${btn}:st=${st}:at=${state().x},${state().y}`;
      }
    }
    const res = resolve();
    if (res) return res;
    return state().x === 15 && state().y === 3 ? null : `fortree_gym_end_mismatch=${state().x},${state().y}`;
  }

  function healAtWeatherInstituteBed() {
    if (party().hp >= party().maxHP && party().moves.every((mv, i) => !mv || party().pp[i] >= 5)) return null;
    const err = navigate(null, { tiles: [[2, 2], [2, 3]] });
    if (err) return err;
    tap('left', 2, 10);
    tap('a', 2, 18);
    const res = resolve();
    if (res) return res;
    return party().hp < party().maxHP ? 'weather_bed_heal_unverified' : null;
  }

  function inspectBagKeyItems() {
    const items = [327, 328, 330, 341, 344, 340, 288, 339, 342, 345, 346, 375, 291, 292, 301, 312, 314, 317, 318, 4, 3, 2, 19, 21, 22, 24, 25, 34, 35, 36, 37, 83, 84, 86];
    // TM39, TM40, TM42, HM03, HM06, HM02, Devon Scope, HM01, HM04, HM07, HM08, Magma Emblem, TM03, TM04, TM13, TM24, TM26, TM29, TM30, PokeBall, GreatBall, UltraBall, FullRestore, HyperPotion, SuperPotion, Revive, ...
    return Object.fromEntries(items.map((id) => [id, Boolean(e.CheckBagHasItem(id, 1))]));
  }

  function inspectAllBagItems() {
    const out = {};
    for (let id = 1; id < 377; id++) {
      if (e.CheckBagHasItem(id, 1)) {
        let qty = 1;
        for (const q of [2, 3, 5, 10, 20, 50]) {
          if (e.CheckBagHasItem(id, q)) qty = q;
        }
        out[id] = qty === 50 ? '50+' : qty + '+';
      }
    }
    return out;
  }

  function inspectExactBag() {
    const out = [];
    if (!hasGlobal('gBagPockets')) return { error: 'gBagPockets_missing', fallback: inspectAllBagItems() };
    const bagPtr = addr('gBagPockets');
    for (let p = 0; p < 5; p++) {
      const slotsPtr = u32(bagPtr + p * 8);
      const cap = u8(bagPtr + p * 8 + 4);
      const items = [];
      for (let i = 0; i < cap; i++) {
        const itemId = u16(slotsPtr + i * 4);
        const rawQty = u16(slotsPtr + i * 4 + 2);
        if (itemId) items.push({ slot: i, itemId, rawQty });
      }
      out.push({ pocket: p, cap, items });
    }
    return out;
  }

  function inspectLeagueState() {
    const exports = Object.keys(e).filter((k) => /Money|SaveBlock|Bag|Pc|Box|PokemonStorage|Gender|Party|Main|SoftReset|Flash|Continue|HallOfFame|Credits|MapGrid|Move/.test(k));
    const sb1Ptr = hasGlobal('gSaveBlock1Ptr') ? u32(addr('gSaveBlock1Ptr')) : 0;
    const sb2Ptr = hasGlobal('gSaveBlock2Ptr') ? u32(addr('gSaveBlock2Ptr')) : 0;
    const encKey = sb2Ptr ? u32(sb2Ptr + 0xac) : 0;
    // SaveBlock1Ptr money at offset 0x490 in vanilla pokeemerald (verify by checking GetMoney if exported)
    const rawMoney = sb1Ptr ? u32(sb1Ptr + 0x490) : null;
    const money = sb1Ptr && sb2Ptr ? ((rawMoney ^ encKey) >>> 0) : null;
    const moneyGet = sb1Ptr && typeof e.GetMoney === 'function' ? e.GetMoney(sb1Ptr + 0x490) : null;
    const gender = sb2Ptr ? u8(sb2Ptr + 8) : null;
    const partyRich = [];
    const base = addr('gPlayerParty');
    for (let i = 0; i < 6; i++) {
      const mon = base + i * 100;
      const species = e.GetMonData2(mon, 11);
      if (!species) continue;
      partyRich.push({
        slot: i,
        species,
        heldItem: e.GetMonData2(mon, 12),
        level: e.GetMonData2(mon, 56),
        hp: e.GetMonData2(mon, 57),
        maxHP: e.GetMonData2(mon, 58),
        atk: e.GetMonData2(mon, 59),
        def: e.GetMonData2(mon, 60),
        speed: e.GetMonData2(mon, 61),
        spAtk: e.GetMonData2(mon, 62),
        spDef: e.GetMonData2(mon, 63),
        moves: [13, 14, 15, 16].map((d) => e.GetMonData2(mon, d)),
        pp: [17, 18, 19, 20].map((d) => e.GetMonData2(mon, d)),
        exp: e.GetMonData2(mon, 25),
      });
    }
    const cb2 = u32(addr('gMain') + 4);
    const continueMap = sb1Ptr ? {
      mapGroup: u8(sb1Ptr + 0x24), mapNum: u8(sb1Ptr + 0x25),
      warpId: u8(sb1Ptr + 0x26), x: s16(sb1Ptr + 0x28), y: s16(sb1Ptr + 0x2a),
    } : null;
    return {
      snapshot: snapshot(),
      partyRich,
      bag: inspectExactBag(),
      money, moneyGet, gender,
      cb2: '0x' + cb2.toString(16),
      hasHofRecords: hasGlobal('gHasHallOfFameRecords') ? u8(addr('gHasHallOfFameRecords')) : null,
      saveCounter: hasGlobal('gSaveCounter') ? u32(addr('gSaveCounter')) : null,
      continueMap,
      exports: exports.slice(0, 80),
      keyFlagDefs: {
        defeatedWallyVR: Boolean(e.FlagGet(0x7e)),
        enteredE4: Boolean(e.FlagGet(0x107)),
        defeatedSidney: Boolean(e.FlagGet(0x4fb)),
        defeatedPhoebe: Boolean(e.FlagGet(0x4fc)),
        defeatedGlacia: Boolean(e.FlagGet(0x4fd)),
        defeatedDrake: Boolean(e.FlagGet(0x4fe)),
        gameClear: Boolean(e.FlagGet(0x864)),
        isChampion: Boolean(e.FlagGet(0x87f)),
        visitedEverGrande: Boolean(e.FlagGet(0x87e)),
      },
      itemFlags: {
        tmEarthquakeSeafloor: Boolean(e.FlagGet(0x442)),
        tmIceBeamShip: Boolean(e.FlagGet(0x44a)),
        tmShadowBallPyre: Boolean(e.FlagGet(0x441)),
        tmSolarBeamSafari: Boolean(e.FlagGet(0x446)),
        masterBallAqua: Boolean(e.FlagGet(0x464)),
        rareCandyMagma1F: Boolean(e.FlagGet(0x47f)),
        rareCandyR127: Boolean(e.FlagGet(0x483)),
        rareCandyR119: Boolean(e.FlagGet(0x404)),
        rareCandyR114: Boolean(e.FlagGet(0x3f6)),
        rareCandyR110: Boolean(e.FlagGet(0x3ee)),
      },
    };
  }

  function dumpMapBehaviors(filterFn = null) {
    const layout = addr('gBackupMapLayout');
    const width = s16(layout);
    const height = s16(layout + 4);
    const mw = width - border * 2;
    const mh = height - border * 2;
    const out = [];
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const col = e.MapGridGetCollisionAt(x + border, y + border);
        const beh = e.MapGridGetMetatileBehaviorAt(x + border, y + border);
        if (!filterFn || filterFn(x, y, col, beh)) out.push([x, y, col, beh]);
      }
    }
    return { mw, mh, tiles: out };
  }

  function teachRockSmash() {
    if (party().moves.includes(249)) return null;
    if (!e.CheckBagHasItem(344, 1)) return 'hm06_missing';
    if (locked() || inBattle()) return 'field_locked_before_bag';
    const cb2 = () => u32(addr('gMain') + 4);
    const fieldCb = cb2();
    const bagIndex = e.FlagGet(0x860) + e.FlagGet(0x861);
    tap('start', 2, 40);
    for (let i = 0; i < 9 && e.Menu_GetCursorPos() !== bagIndex; i++) tap('down', 2, 16);
    if (e.Menu_GetCursorPos() !== bagIndex) return 'bag_menu_cursor_unverified';
    tap('a', 2, 90);
    settleFade();
    const bagCb = cb2();
    if (bagCb === fieldCb) return 'bag_did_not_open';
    const bagPos = addr('gBagPosition');
    // gBagPosition: pocket u8 at +5 (TMHM_POCKET=2), cursorPosition[2] u16 at +12, scrollPosition[2] u16 at +22.
    for (let i = 0; i < 6 && u8(bagPos + 5) !== 2; i++) tap('right', 2, 24);
    if (u8(bagPos + 5) !== 2) return 'tmhm_pocket_unverified';
    host.runFrames(20);
    const slotItem = () => e.BagGetItemIdByPocketPosition(3, u16(bagPos + 12) + u16(bagPos + 22));
    for (let i = 0; i < 64 && slotItem() !== 344; i++) {
      const before = u16(bagPos + 12) + u16(bagPos + 22);
      tap('down', 2, 14);
      if (u16(bagPos + 12) + u16(bagPos + 22) === before) break;
    }
    if (slotItem() !== 344) return 'hm06_cursor_unverified';
    // Open context menu (USE is slot 0), boot HM06, and wait for Party Menu.
    tap('a', 2, 24);
    tap('a', 2, 32);
    for (let i = 0; i < 40 && cb2() === bagCb; i++) tap('a', 2, 24);
    settleFade();
    const partyCb = cb2();
    if (partyCb === bagCb || partyCb === fieldCb) return 'party_menu_did_not_open';
    const forgetIdx = party().moves.includes(45) ? party().moves.indexOf(45)
      : party().moves.includes(189) ? party().moves.indexOf(189) : -1;
    // Select lead Pokemon (slot 0). If already 4 moves, open summary move chooser and replace Growl/Mud-Slap.
    const needsForget = !party().moves.includes(0);
    tap('a', 2, 36);
    if (needsForget) {
      if (forgetIdx < 0) return 'no_safe_move_to_forget';
      for (let i = 0; i < 40 && cb2() === partyCb; i++) tap('a', 2, 24);
      settleFade();
      host.runFrames(60);
      for (let i = 0; i < forgetIdx; i++) tap('down', 2, 20);
      tap('a', 2, 36);
    }
    for (let i = 0; i < 60 && !party().moves.includes(249); i++) tap('a', 2, 28);
    if (!party().moves.includes(249)) return 'teach_rock_smash_unverified';
    for (let i = 0; i < 40 && cb2() !== fieldCb; i++) {
      if (cb2() === bagCb) tap('b', 2, 32);
      else tap('a', 2, 28);
    }
    settleFade();
    for (let i = 0; i < 12 && locked(); i++) tap('b', 2, 24);
    return cb2() === fieldCb && !locked() ? null : 'bag_exit_unverified';
  }

  function healAtOldLady() {
    const beforeHp = party().hp;
    const beforePp = party().pp.reduce((sum, pp) => sum + pp, 0);
    return navigate(map.oldLadyRestStop, { tiles: [[26, 18]], door: true })
      ?? interact(6, 3, () => {
        const needsHeal = beforeHp < party().maxHP || party().moves.some((mv, i) => mv > 0 && party().pp[i] < 10);
        for (let i = 0; i < 240 && locked(); i++) {
          const p = party();
          const healed = p.hp === p.maxHP && (p.hp > beforeHp || p.pp.reduce((sum, pp) => sum + pp, 0) > beforePp);
          // Once healed (or if already topped up), press B so StillTiredTakeAnotherRest answers NO.
          tap(healed || (!needsHeal && i >= 4) || i >= 120 ? 'b' : 'a', 2, 22);
        }
        if (locked()) return 'old_lady_dialogue_timeout';
        return party().hp < party().maxHP ? 'old_lady_heal_unverified' : null;
      })
      ?? navigate(map.route111, { tiles: [[3, 7], [4, 7]], door: true });
  }

  function rideCableCar(attendantX, attendantY, targetMap) {
    let ax = attendantX;
    let ay = attendantY;
    for (let i = 0; i < 16; i++) {
      const obj = addr('gObjectEvents') + i * 0x24;
      if ((u8(obj) & 1) && u8(obj + 8) === 1) {
        ax = s16(obj + 0x10) - border;
        ay = s16(obj + 0x12) - border;
        break;
      }
    }
    return interact(ax, ay, () => {
      for (let i = 0; i < 180 && !at(targetMap); i++) tap('a', 2, 24);
      settleFade();
      const err = resolve();
      return err ?? (at(targetMap) ? null : 'cable_car_arrival_unverified');
    });
  }

  function healFromMtChimney() {
    return navigate(map.mtChimneyCableCar, { tiles: [[17, 36], [18, 36]], door: true }, 320)
      ?? rideCableCar(6, 7, map.route112CableCar)
      ?? navigate(map.route112, { tiles: [[6, 11], [7, 11]], door: true })
      ?? navigate(map.fieryPath, { tiles: [[11, 36]], door: true }, 320)
      ?? navigate(map.route112, { tiles: [[26, 4]], door: true }, 320)
      ?? navigate(map.route111, { edge: 'right' }, 320)
      ?? healAtOldLady()
      ?? navigate(null, { tiles: [[2, 28], [3, 28]] }, 320)
      ?? navigate(map.route112, { edge: 'left' }, 320)
      ?? navigate(map.fieryPath, { tiles: [[22, 10]], door: true }, 320)
      ?? navigate(map.route112, { tiles: [[26, 36]], door: true }, 320)
      ?? navigate(map.route112CableCar, { tiles: [[28, 27], [29, 27]], door: true }, 320)
      ?? rideCableCar(6, 7, map.mtChimneyCableCar)
      ?? navigate(map.mtChimney, { tiles: [[6, 11], [7, 11]], door: true });
  }

  function returnFromFallarborToMtChimney() {
    return navigate(map.route113, { edge: 'right' }, 320)
      ?? navigate(map.route111, { edge: 'right' }, 450)
      ?? navigate(null, { tiles: [[2, 28], [3, 28]] }, 320)
      ?? navigate(map.route112, { edge: 'left' }, 320)
      ?? navigate(map.fieryPath, { tiles: [[22, 10]], door: true }, 320)
      ?? navigate(map.route112, { tiles: [[26, 36]], door: true }, 320)
      ?? navigate(map.route112CableCar, { tiles: [[28, 27], [29, 27]], door: true }, 320)
      ?? rideCableCar(6, 7, map.mtChimneyCableCar)
      ?? navigate(map.mtChimney, { tiles: [[6, 11], [7, 11]], door: true });
  }

  function lavaridgeGymToFlannery() {
    // 1F(8,9) -> B1F(1,14) -> 1F(0,10) -> B1F(0,6) -> 1F(2,3) -> B1F(7,2) -> 1F(10,6) -> B1F ledge south -> B1F(12,12) -> 1F(12,12).
    if (at(map.lavaridgeGym1F) && state().x >= 8 && state().y >= 9 && !(state().x >= 12 && state().y <= 12)) {
      const err = navigate(map.lavaridgeGymB1F, { tiles: [[8, 9]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGymB1F) && ((state().x === 8 && state().y >= 6) || (state().x <= 8 && state().y >= 13))) {
      const err = navigate(map.lavaridgeGym1F, { tiles: [[1, 14]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGym1F) && state().x <= 3 && state().y >= 9) {
      const err = navigate(map.lavaridgeGymB1F, { tiles: [[0, 10]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGymB1F) && state().x <= 3 && state().y >= 6 && state().y <= 11) {
      const err = navigate(map.lavaridgeGym1F, { tiles: [[0, 6]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGym1F) && state().x <= 5 && state().y <= 6) {
      const err = navigate(map.lavaridgeGymB1F, { tiles: [[2, 3]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGymB1F) && state().y <= 3) {
      const err = navigate(map.lavaridgeGym1F, { tiles: [[7, 2]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGym1F) && state().x >= 7 && state().x <= 10 && state().y <= 6) {
      const err = navigate(map.lavaridgeGymB1F, { tiles: [[10, 6]], door: true });
      if (err) return err;
    }
    if (at(map.lavaridgeGymB1F) && state().x >= 10 && state().x <= 12 && state().y >= 6 && state().y <= 14) {
      const err = navigate(map.lavaridgeGym1F, { tiles: [[12, 12]], door: true });
      if (err) return err;
    }
    return at(map.lavaridgeGym1F) && state().x >= 11 && state().x <= 15 && state().y >= 9 && state().y <= 12
      ? null : 'lavaridge_gym_path_unverified';
  }

  function mauvilleGymPuzzle() {
    // Switches 1 -> 2 -> 3 leave green barriers off so Wattson at (5, 2) is open.
    for (const tile of [[0, 15], [4, 12], [3, 9]]) {
      const reason = navigate(null, { tiles: [tile] });
      if (reason) return reason;
    }
    return null;
  }

  function recoverAfterLoss(center, town) {
    for (let n = 0; n < 100; n++) {
      if ((at(center) || at(town)) && party().hp > 0 && !locked() && !inBattle()) {
        return at(town) ? null : navigate(town, { tiles: [[7, 8], [6, 8]], door: true });
      }
      tap('a', 2, 24);
    }
    return 'unexpected_respawn';
  }

  function challengeLeader(x, y, badge, center, town, gym, entrance) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const fight = interact(x, y);
      if (!fight) return flag(badge) ? null : badge + '_unverified';
      if (fight !== 'battle_lost' || attempt === 3) return fight;
      // Preserve losses and walk back from the healing center without reloading.
      const retry = recoverAfterLoss(center, town)
        ?? navigate(gym, { tiles: [entrance], door: true });
      if (retry) return retry;
    }
  }

  function boardFerry() {
    // Stand in the captain's circuit and face him as he approaches.
    const reason = navigate(null, { tiles: [[5, 6]] });
    if (reason) return reason;
    for (let i = 0; i < 180 && !locked(); i++) {
      const cur = state();
      for (let j = 0; j < 16; j++) {
        const obj = addr('gObjectEvents') + j * 0x24;
        if (!(u8(obj) & 1) || u8(obj + 8) !== 1) continue;
        const dx = s16(obj + 0x10) - cur.objectX;
        const dy = s16(obj + 0x12) - cur.objectY;
        const dir = Object.keys(directions).find(k => directions[k][0] === dx && directions[k][1] === dy);
        if (!dir) break;
        tap(dir, 2, 8);
        tap('a', 2, 8);
        break;
      }
      host.runFrames(4);
    }
    if (!locked()) return 'captain_not_reached';
    const result = resolve();
    return result ?? (at(map.dewford) ? null : 'dewford_arrival_unverified');
  }

  function trainInCave() {
    for (let n = 0; n < 100 && party().level < gymTargetLevel; n++) {
      const p = party();
      const attacks = p.moves.reduce((total, move, i) => total + ([341, 55].includes(move) ? p.pp[i] : 0), 0);
      if (p.hp < p.maxHP / 2 || attacks < 4) {
        const err = navigate(map.route106, { tiles: [[37, 12]], door: true })
          ?? navigate(map.dewford, { edge: 'down' })
          ?? healAtCenter(map.dewfordCenter, [[2, 10]], map.dewford, [[7, 8], [6, 8]], true)
          ?? navigate(map.route106, { edge: 'up' })
          ?? navigate(map.graniteCave1F, { tiles: [[48, 16]], door: true });
        if (err) return err;
      }
      const err = navigate(null, { tiles: n % 2 ? [[37, 11]] : [[17, 9]] });
      if (err) return err;
    }
    return party().level >= gymTargetLevel ? null : 'training_budget_exhausted';
  }

  function healAtCenter(centerMap, doorTiles, exitMap, exitTiles, force = false) {
    if (!force && party().hp >= party().maxHP) return null;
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

  function healRustboro(force = false) {
    return healAtCenter(map.rustboroCenter, [[16, 38]], map.rustboro, [[7, 8], [6, 8]], force);
  }

  function navigateRoute102ToPetalburg() {
    for (let attempt = 0; attempt < 10; attempt++) {
      if (party().hp < Math.ceil(party().maxHP * 0.86)) {
        const healErr = navigate(map.oldale, { edge: 'right' })
          ?? healOldale()
          ?? navigate(map.route102, { edge: 'left' });
        if (healErr) return healErr;
      }
      const startBattles = stats.battles.length;
      for (let i = 0; i < 180; i++) {
        const reason = resolve();
        if (reason === 'battle_lost') {
          const retry = recoverAfterLoss(map.oldaleCenter, map.oldale)
            ?? navigate(map.route102, { edge: 'left' });
          if (retry) return retry;
          break;
        }
        if (reason) return reason;
        const cur = state();
        if (at(map.petalburg, cur)) return null;
        if (!at(map.route102, cur)) return 'unexpected_map_transition';
        if (stats.battles.length > startBattles && party().hp < Math.ceil(party().maxHP * 0.86)) {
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

  function navigateRoute116ToTunnel() {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (party().hp < Math.ceil(party().maxHP * 0.72)) {
        const healErr = navigate(map.rustboro, { edge: 'left' })
          ?? healRustboro(true)
          ?? navigate(map.route116, { edge: 'right' });
        if (healErr) return healErr;
      }
      const startBattles = stats.battles.length;
      for (let i = 0; i < 220; i++) {
        const reason = resolve();
        if (reason) return reason;
        const cur = state();
        if (at(map.rusturfTunnel, cur)) return null;
        if (!at(map.route116, cur)) return 'unexpected_map_transition';
        if (stats.battles.length > startBattles && party().hp < Math.ceil(party().maxHP * 0.72)) break;
        const next = findStep(cur, { tiles: [[47, 8]], door: true }, new Set());
        if (!next) { host.runFrames(44); continue; }
        waitForClearCrossing(cur, next);
        step(next.dir);
      }
    }
    return 'route_116_heal_loop_exhausted';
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
            at(map.wallysHouse, s) ||
            at(map.gym, s) ||
            at(map.route104, s) ||
            at(map.woods, s) ||
            at(map.rustboro, s) ||
            at(map.rustboroCenter, s) ||
            at(map.rustboroGym, s) ||
            at(map.route116, s) ||
            at(map.rusturfTunnel, s) ||
            at(map.devonCorp1F, s) ||
            at(map.devonCorp2F, s) ||
            at(map.devonCorp3F, s) ||
            at(map.brineyHouse, s) ||
            at(map.dewford, s) ||
            at(map.dewfordCenter, s) ||
            at(map.dewfordGym, s) ||
            at(map.route106, s) ||
            at(map.graniteCave1F, s) ||
            at(map.graniteCaveB1F, s) ||
            at(map.graniteCaveB2F, s) ||
            at(map.stevenRoom, s) ||
            at(map.route109, s) ||
            at(map.slateport, s) ||
            at(map.slateportCenter, s) ||
            at(map.route110, s) ||
            at(map.mauville, s) ||
            at(map.mauvilleGym, s) ||
            at(map.mauvilleCenter, s) ||
            at(map.mauvilleHouse1, s) ||
            at(map.route111, s) ||
            at(map.oldLadyRestStop, s) ||
            at(map.route112, s) ||
            at(map.fieryPath, s) ||
            at(map.route113, s) ||
            at(map.fallarbor, s) ||
            at(map.fallarborCenter, s) ||
            at(map.route114, s) ||
            at(map.meteorFalls1F1R, s) ||
            at(map.route112CableCar, s) ||
            at(map.mtChimneyCableCar, s) ||
            at(map.mtChimney, s) ||
            at(map.jaggedPass, s) ||
            at(map.lavaridge, s) ||
            at(map.lavaridgeCenter, s) ||
            at(map.lavaridgeGym1F, s) ||
            at(map.lavaridgeGymB1F, s) ||
            at(map.verdanturf, s) ||
            at(map.route117, s) ||
            at(map.route118, s) ||
            at(map.route119, s) ||
            at(map.route120, s) ||
            at(map.route121, s) ||
            at(map.route122, s) ||
            at(map.route123, s) ||
            at(map.route124, s) ||
            at(map.fortree, s) ||
            at(map.fortreeGym, s) ||
            at(map.fortreeCenter, s) ||
            at(map.lilycove, s) ||
            at(map.lilycoveCenter, s) ||
            at(map.lilycoveDeptStore1F, s) ||
            at(map.mossdeep, s) ||
            at(map.mossdeepGym, s) ||
            at(map.mossdeepCenter, s) ||
            at(map.mossdeepStevensHouse, s) ||
            at(map.mossdeepSpaceCenter1F, s) ||
            at(map.mossdeepSpaceCenter2F, s) ||
            at(map.sootopolis, s) ||
            at(map.sootopolisCenter, s) ||
            at(map.sootopolisGym1F, s) ||
            at(map.sootopolisGymB1F, s) ||
            at(map.everGrande, s) ||
            at(map.everGrandeCenter, s) ||
            at(map.victoryRoad1F, s) ||
            at(map.victoryRoadB1F, s) ||
            at(map.victoryRoadB2F, s) ||
            at(map.pokemonLeague1F, s) ||
            at(map.pokemonLeague2F, s) ||
            at(map.hall5, s) ||
            at(map.sidneysRoom, s) ||
            at(map.hall1, s) ||
            at(map.phoebesRoom, s) ||
            at(map.hall2, s) ||
            at(map.glaciasRoom, s) ||
            at(map.hall3, s) ||
            at(map.drakesRoom, s) ||
            at(map.hall4, s) ||
            at(map.championsRoom, s) ||
            at(map.hallOfFame, s) ||
            at(map.brendansHouse1F, s) ||
            at(map.brendansHouse2F, s) ||
            at(map.maysHouse1F, s) ||
            at(map.maysHouse2F, s) ||
            at(map.lilycoveMoveDeleter, s) ||
            at(map.lilycoveDeptStore2F, s) ||
            at(map.lilycoveDeptStore3F, s) ||
            at(map.lilycoveDeptStore4F, s) ||
            at(map.lilycoveDeptStore5F, s) ||
            at(map.caveOfOriginB1F, s) ||
            at(map.seafloorCavernEntrance, s) ||
            at(map.seafloorCavernRoom3, s) ||
            at(map.seafloorCavernRoom9, s) ||
            at(map.route126, s) ||
            at(map.route127, s) ||
            at(map.route128, s) ||
            at(map.route131, s) ||
            at(map.skyPillarTop, s) ||
            at(map.skyPillarEntrance, s) ||
            at(map.weatherInstitute1F, s) ||
            at(map.weatherInstitute2F, s) ||
            at(map.mtPyre1F, s) ||
            at(map.mtPyreExterior, s) ||
            at(map.mtPyreSummit, s) ||
            at(map.magmaHideout1F, s) ||
            at(map.magmaHideout2F1R, s) ||
            at(map.magmaHideout2F2R, s) ||
            at(map.magmaHideout3F1R, s) ||
            at(map.magmaHideout3F2R, s) ||
            at(map.magmaHideout4F, s) ||
            at(map.magmaHideout3F3R, s) ||
            at(map.magmaHideout2F3R, s) ||
            at(map.slateportHarbor, s) ||
            at(map.aquaHideout1F, s) ||
            at(map.aquaHideoutB1F, s) ||
            at(map.aquaHideoutB2F, s) ||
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
    // The opening samples WasmGetMicros for the trainer ID. Use a 60 Hz
    // test clock during the recorded inputs so host CPU speed doesn't choose
    // the random sequence. Restore real timing before measuring any render.
    const clock = Object.getOwnPropertyDescriptor(performance, 'now');
    Object.defineProperty(performance, 'now', { configurable: true, value: () => state().frame * 1000 / 60 });
    try {
      for (const event of events) {
        if (event.frame > frame) host.runFrames(event.frame - frame);
        frame = event.frame;
        host.setButton(event.button, event.held);
      }
    } finally {
      if (clock) Object.defineProperty(performance, 'now', clock);
      else delete performance.now;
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
    // A doorway can briefly unlock before its automatic step starts.
    for (let i = 0; i < 6 && locked() && !inBattle(); i++) host.runFrames(16);
    const cur = snapshot();
    if (cur.fieldLocked || cur.inBattle) return { reason: 'field_locked', state: cur };
    const preFlashCheck = inspectFlashDescriptor();
    if (!preFlashCheck.ok) {
      return { reason: preFlashCheck.message, flashDescriptor: preFlashCheck, state: cur };
    }
    const before = u32(addr('gSaveCounter'));
    tap('start', 2, 40);
    const saveIndex = 2 + e.FlagGet(0x860) + e.FlagGet(0x861) + e.FlagGet(0x862);
    for (let i = 0; i < 9 && e.Menu_GetCursorPos() !== saveIndex; i++) tap('down', 2, 16);
    if (e.Menu_GetCursorPos() !== saveIndex) return { reason: 'save_menu_cursor_unverified', state: snapshot() };
    tap('a', 2, 180);
    for (let i = 0; i < 24 && u32(addr('gSaveCounter')) === before; i++) tap('a', 2, 60);
    if (u32(addr('gSaveCounter')) === before) {
      const postFlashCheck = inspectFlashDescriptor();
      const damagedSaveSectors = hasGlobal('gDamagedSaveSectors') ? u32(addr('gDamagedSaveSectors')) : null;
      for (let i = 0; i < 6 && locked(); i++) tap('b', 2, 16);
      return {
        reason: postFlashCheck.ok ? 'save_timeout' : postFlashCheck.message,
        flashDescriptor: postFlashCheck,
        damagedSaveSectors,
        state: snapshot(),
      };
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
    opening, continueFromSave, inspectFlashDescriptor, navigate, resolve, interact, challengeLeader, healOldale, healPetalburg, healRustboro,
    navigateRoute102ToPetalburg, navigateRoute116ToTunnel, encounterRoute102, saveGame, capture,
    snapshot, step, tap, at, flag, party, inspectParty, stats, boardFerry, healAtCenter, trainInCave, gymTargetLevel,
    sailToSlateport, sailWithBriney, enterPetalburgGymDoor, petalburgGymToNorman,
    mauvilleGymPuzzle, teachRockSmash, teachMoveFromTmHm, startSurf, exitPetalburgGym,
    pushBoulder, activateStrengthFacing, warpSameMap, mossdeepGymToTateAndLiza, hasItem,
    followFortreeGymPath, healAtWeatherInstituteBed, inspectBagKeyItems, inspectAllBagItems,
    teachMoveFromTmHmToSlot, useDive, chooseHalfPartyForMultiBattle, pushBoulderSteps,
    followCurrentSequence, followIceString, waitForIceStairs, solveSootopolisGymIce,
    answerWallaceAtCaveOfOrigin,
    healAtOldLady, rideCableCar, healFromMtChimney,
    inspectExactBag, inspectLeagueState, dumpMapBehaviors, prepareWaterfall, restoreLead,
    returnFromFallarborToMtChimney, lavaridgeGymToFlannery,
    recoverAfterLoss, drainShots: () => battleShots.splice(0),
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
  flashChecks: [],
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
  for (let i = 0; i < 480; i++) {
    try {
      if ((await fetch(PREVIEW_URL)).ok) return;
    } catch {}
    if (previewProc.exitCode !== null) break;
    await sleep(250);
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
  for (let i = 0; i < 360; i++) {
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
  const { name } = shot.meta;
  const screenshot3d = `${name}_3d.png`;
  const screenshot2d = `${name}_2d.png`;
  fs.writeFileSync(path.join(SHOT_DIR, screenshot3d), Buffer.from(shot.png3d, 'base64'));
  fs.writeFileSync(path.join(SHOT_DIR, screenshot2d), Buffer.from(shot.png2d, 'base64'));
  return { ...shot.meta, screenshot3d, screenshot2d };
}

async function checkpoint(name, save) {
  const ready = await campaign('Promise.race([window.__EMERALD_WASM__.waitFor3dBackend(), new Promise(resolve => setTimeout(() => resolve(false), 15000))])');
  const shot = writeShots(await campaign(`h.capture(${JSON.stringify(name)})`));
  summary.reachedMilestones.push(shot);
  const { mapGroup, mapNum, x, y } = shot;
  summary.furthestMap = { name, mapGroup, mapNum, x, y };
  const failure = !ready || shot.backend !== 'three-hybrid' || shot.assetCount === 0
    ? 'hybrid_backend_unavailable' : !shot.active3d ? 'first_person_inactive'
    : !shot.sceneVisible ? 'blank_scene' : null;
  if (failure) summary.blockers.push({ stage: name, reason: failure, state: await campaign('h.snapshot()') });
  if (!save) return;

  const { data, reason, state, flashDescriptor, damagedSaveSectors, ...flash } = await campaign('h.saveGame()');
  if (reason) {
    const blocker = { stage: `${name}_save`, reason, state };
    if (flashDescriptor !== undefined) blocker.flashDescriptor = flashDescriptor;
    if (damagedSaveSectors !== undefined) blocker.damagedSaveSectors = damagedSaveSectors;
    summary.blockers.push(blocker);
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
  const namedSavePath = path.join(SHOT_DIR, name + '.sav');
  if (!EFFECTIVE_RESUME_SAVE_PATH || path.resolve(EFFECTIVE_RESUME_SAVE_PATH) !== namedSavePath) {
    fs.writeFileSync(namedSavePath, bytes);
  }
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

async function verifyFlashAfterContinue(stageLabel) {
  const flashCheck = await campaign('h.inspectFlashDescriptor()');
  summary.flashChecks.push({ stage: stageLabel, ...flashCheck });
  const m = flashCheck.map;
  const loc = `${m.mapName ?? 'unknown'}(${m.mapGroup},${m.mapNum}@${m.x},${m.y})`;
  if (flashCheck.ok) {
    console.error(`Flash OK after ${stageLabel}: gFlash=${flashCheck.pointerHex} (${flashCheck.matchedSetup ?? 'valid'}) at ${loc}`);
  } else {
    console.error(`Flash INVALID after ${stageLabel}: ${flashCheck.message}`);
    summary.blockers.push({
      stage: `${stageLabel}_flash`,
      reason: flashCheck.message,
      flashDescriptor: flashCheck,
      state: await campaign('h.snapshot()'),
    });
  }
  return flashCheck;
}

async function resumeFromSave() {
  if (!await runStage('resume_save', 'h.continueFromSave()', { capture: false })) return false;
  return (await verifyFlashAfterContinue('resume_save')).ok;
}

async function runAfterBalanceBadge() {
  const initialState = await campaign('({ snapshot: h.snapshot(), bag: h.inspectBagKeyItems() })');
  console.error('SIX_BADGES reload state:', JSON.stringify(initialState));
  await checkpoint('balance_badge_reload', false);

  if (await campaign('h.at(map.wallysHouse) && h.flag("badge5")')) {
    if (!await runStage('wallys_house_exit_b6',
      'h.navigate(map.petalburg, { tiles: [[3, 7], [4, 7]], door: true })', { capture: false })) return;
  }
  if (await campaign('h.at(map.gym) && h.flag("badge5")')) {
    if (!await runStage('petalburg_gym_exit_b6', 'h.exitPetalburgGym()', { capture: false })) return;
  }
  if (await campaign('h.at(map.petalburg) && h.flag("badge5") && !h.flag("receivedCastform")')) {
    if (!await runStage('petalburg_heal_b6',
      'h.healAtCenter(map.petalburgCenter, [[20, 16]], map.petalburg, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('route_104_b6', 'h.navigate(map.route104, { edge: "left" }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route104) && h.snapshot().y >= 34 && !h.flag("receivedCastform")')) {
    if (!await runStage('petalburg_woods_b6',
      'h.navigate(map.woods, { tiles: [[10, 38], [11, 38]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.woods) && !h.flag("receivedCastform")')) {
    if (!await runStage('route_104_north_b6',
      'h.navigate(map.route104, { tiles: [[14, 5], [15, 5]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route104) && h.snapshot().y < 34 && !h.flag("receivedCastform")')) {
    if (!await runStage('rustboro_b6', 'h.navigate(map.rustboro, { edge: "up" }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.rustboro) && h.flag("badge5") && !h.flag("receivedCastform")')) {
    if (!await runStage('rustboro_heal_b6',
      'h.healAtCenter(map.rustboroCenter, [[16, 38]], map.rustboro, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('route_116_b6', 'h.navigate(map.route116, { edge: "right" }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route116) && !h.flag("receivedCastform")')) {
    if (!await runStage('rusturf_tunnel_b6',
      'h.navigate(map.rusturfTunnel, { tiles: [[47, 8]], door: true }, 450)', { capture: false })) return;
  }
  if (await campaign('h.at(map.rusturfTunnel) && !h.flag("receivedCastform")')) {
    if (!await runStage('rusturf_tunnel_break_and_exit', `(() => {
      if (h.snapshot().rusturfTunnelState < 6) {
        const rockErr = h.interact(24, 5) ?? h.resolve();
        if (rockErr && h.snapshot().rusturfTunnelState < 6) {
          const rockErr2 = h.interact(24, 4) ?? h.resolve();
          if (rockErr2 && h.snapshot().rusturfTunnelState < 6) return rockErr2;
        }
        const post = h.resolve();
        if (post) return post;
      }
      return h.navigate(map.verdanturf, { tiles: [[29, 16]], door: true }, 320);
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.verdanturf) && !h.flag("receivedCastform")')) {
    if (!await runStage('route_117_b6',
      'h.navigate(null, { tiles: [[18, 9], [18, 10]] }, 320) ?? h.navigate(map.route117, { edge: "right" }, 320)',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.route117) && !h.flag("receivedCastform")')) {
    if (!await runStage('mauville_b6', 'h.navigate(map.mauville, { edge: "right" }, 450)', { capture: false })) return;
  }
  if (await campaign('h.at(map.mauville) && h.flag("badge5") && !h.flag("receivedCastform")')) {
    if (!await runStage('mauville_heal_and_surf_b6',
      `h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)
        ?? h.teachMoveFromTmHm(341, 57, [189, 45, 33, 36, 55, 352], 'hm03_surf')
        ?? (h.inspectBagKeyItems()[327]
          ? h.teachMoveFromTmHm(327, 317, [55, 189], 'tm39_rock_tomb')
          : null)
        ?? (h.inspectBagKeyItems()[330]
          ? h.teachMoveFromTmHm(330, 263, [330, 55, 189], 'tm42_facade')
          : null)`,
      { capture: false })) return;
    if (!await runStage('route_118_b6', 'h.navigate(map.route118, { edge: "right" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.route118) && !h.flag("receivedCastform")')) {
    if (!await runStage('route_118_surf_and_cross', `(() => {
      const s0 = h.snapshot();
      if (s0.x < 28) {
        const err = h.navigate(null, { tiles: [[17, 9]] }, 320)
          ?? h.startSurf('right')
          ?? h.navigate(null, { tiles: [[28, 9]], allowSurf: true }, 320);
        if (err) return err;
      }
      const err2 = h.navigate(null, { tiles: [[44, 11], [43, 11], [45, 11]] }, 450)
        ?? h.resolve();
      if (err2) return err2;
      return h.navigate(map.route119, { edge: 'up' }, 450);
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.route119) && !h.flag("receivedCastform")')) {
    if (!await runStage('route_119_to_weather_institute', `(() => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const err = h.navigate(map.weatherInstitute1F, { tiles: [[6, 32]], door: true }, 900);
        if (!err) return null;
        if (err !== 'battle_lost' || attempt === 2) return err;
        const retry = h.recoverAfterLoss(map.mauvilleCenter, map.mauville)
          ?? h.navigate(map.route118, { edge: 'right' }, 320)
          ?? h.navigate(null, { tiles: [[17, 9]] }, 320)
          ?? h.startSurf('right')
          ?? h.navigate(null, { tiles: [[28, 9]], allowSurf: true }, 320)
          ?? h.navigate(map.route119, { edge: 'up' }, 450);
        if (retry) return retry;
      }
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.weatherInstitute1F) && !h.flag("receivedCastform")')) {
    if (!await runStage('weather_institute_2f',
      'h.healAtWeatherInstituteBed() ?? h.navigate(map.weatherInstitute2F, { tiles: [[17, 1]], door: true }, 320)',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.weatherInstitute2F) && !h.flag("receivedCastform")')) {
    if (!await runStage('weather_institute_shelly', `(() => {
      const fight = h.interact(4, 6) ?? h.resolve();
      if (fight) return fight;
      for (let k = 0; k < 8 && (h.snapshot().fieldLocked || !h.flag('receivedCastform')); k++) {
        window.__EMERALD_WASM__.runFrames(30);
        const post = h.resolve();
        if (post) return post;
      }
      if (!h.flag('receivedCastform')) return 'castform_unverified';
      return null;
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.weatherInstitute2F) && h.flag("receivedCastform")')) {
    if (!await runStage('weather_institute_exit_2f',
      'h.navigate(map.weatherInstitute1F, { tiles: [[17, 1]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.weatherInstitute1F) && h.flag("receivedCastform")')) {
    if (!await runStage('weather_institute_heal_and_exit',
      'h.healAtWeatherInstituteBed() ?? h.navigate(map.route119, { tiles: [[9, 12], [10, 12]], door: true }, 320)',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.route119) && h.flag("receivedCastform") && !h.flag("receivedHmFly")')) {
    if (!await runStage('route_119_rival_and_fly', `(() => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const err = h.navigate(null, { tiles: [[25, 31], [26, 31]] }, 450) ?? h.resolve();
        if (err) {
          if (err !== 'battle_lost' || attempt === 2) return err;
          const retry = h.recoverAfterLoss(map.mauvilleCenter, map.mauville)
            ?? h.navigate(map.route118, { edge: 'right' }, 320)
            ?? h.navigate(null, { tiles: [[17, 9]] }, 320)
            ?? h.startSurf('right')
            ?? h.navigate(null, { tiles: [[28, 9]], allowSurf: true }, 320)
            ?? h.navigate(map.route119, { edge: 'up' }, 450)
            ?? h.navigate(map.weatherInstitute1F, { tiles: [[6, 32]], door: true }, 900)
            ?? h.healAtWeatherInstituteBed()
            ?? h.navigate(map.route119, { tiles: [[9, 12], [10, 12]], door: true }, 320);
          if (retry) return retry;
          continue;
        }
        for (let k = 0; k < 8 && (h.snapshot().fieldLocked || !h.flag('receivedHmFly')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const post = h.resolve();
          if (post) return post;
        }
        return h.flag('receivedHmFly') ? null : 'hm_fly_unverified';
      }
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.route119) && h.flag("receivedHmFly")')) {
    if (!await runStage('fortree_city', `(() => {
      const healFirst = h.party().hp < Math.ceil(h.party().maxHP * 0.85)
        ? (h.navigate(map.weatherInstitute1F, { tiles: [[6, 32]], door: true }, 450)
          ?? h.healAtWeatherInstituteBed()
          ?? h.navigate(map.route119, { tiles: [[9, 12], [10, 12]], door: true }, 320))
        : null;
      if (healFirst) return healFirst;
      for (let attempt = 0; attempt < 3; attempt++) {
        const err = h.navigate(map.fortree, { edge: 'right' }, 450);
        if (!err) return null;
        if (err !== 'battle_lost' || attempt === 2) return err;
        const retry = h.recoverAfterLoss(map.mauvilleCenter, map.mauville)
          ?? h.navigate(map.route118, { edge: 'right' }, 320)
          ?? h.navigate(null, { tiles: [[17, 9]] }, 320)
          ?? h.startSurf('right')
          ?? h.navigate(null, { tiles: [[28, 9]], allowSurf: true }, 320)
          ?? h.navigate(map.route119, { edge: 'up' }, 450);
        if (retry) return retry;
      }
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.fortree) && !h.flag("receivedDevonScope")')) {
    if (!await runStage('fortree_heal_pre_route120',
      'h.healAtCenter(map.fortreeCenter, [[5, 6]], map.fortree, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('route_120_from_fortree',
      'h.navigate(null, { tiles: [[10, 4]] }, 320) ?? h.navigate(null, { tiles: [[32, 7]] }, 320) ?? h.navigate(map.route120, { edge: "right" }, 320)',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.route120) && !h.flag("receivedDevonScope")')) {
    if (!await runStage('route_120_devon_scope', `(() => {
      const err = h.navigate(null, { tiles: [[28, 15], [28, 16]] }, 450)
        ?? h.interact(13, 15)
        ?? h.resolve();
      if (err) return err;
      for (let k = 0; k < 8 && (h.snapshot().fieldLocked || !h.flag('receivedDevonScope')); k++) {
        window.__EMERALD_WASM__.runFrames(30);
        const post = h.resolve();
        if (post) return post;
      }
      return h.flag('receivedDevonScope') ? null : 'devon_scope_unverified';
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.route120) && h.flag("receivedDevonScope")')) {
    if (!await runStage('fortree_return_after_scope',
      'h.navigate(null, { tiles: [[29, 15], [29, 16]] }, 320) ?? h.navigate(map.fortree, { edge: "left" }, 450)',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.fortree) && h.flag("receivedDevonScope") && !h.flag("kecleonFledFortree")')) {
    if (!await runStage('fortree_clear_kecleon', `(() => {
      const err = h.navigate(null, { tiles: [[25, 4]] }, 320)
        ?? h.interact(25, 8)
        ?? h.resolve();
      if (err) return err;
      return h.flag('kecleonFledFortree') ? null : 'fortree_kecleon_unverified';
    })()`, { capture: false })) return;
  }
  if (await campaign('h.at(map.fortree) && h.flag("kecleonFledFortree") && !h.flag("badge6")')) {
    if (!await runStage('fortree_gym',
      'h.healAtCenter(map.fortreeCenter, [[5, 6]], map.fortree, [[7, 8], [6, 8]], true) ?? h.navigate(map.fortreeGym, { tiles: [[22, 11]], door: true }, 450)',
      { save: true })) return;
  }
  if (await campaign('h.at(map.fortreeGym) && !h.flag("badge6")')) {
    await runStage('feather_badge', `(() => {
      if (h.flag('badge6')) return null;
      for (let attempt = 0; attempt < 4; attempt++) {
        const err = h.followFortreeGymPath();
        if (err) {
          if (err !== 'battle_lost' || attempt === 3) return err;
          const retry = h.recoverAfterLoss(map.fortreeCenter, map.fortree)
            ?? h.navigate(map.fortreeGym, { tiles: [[22, 11]], door: true }, 450);
          if (retry) return retry;
          continue;
        }
        const fight = h.interact(15, 2);
        if (!fight) {
          for (let k = 0; k < 8 && (h.snapshot().fieldLocked || !h.flag('winonaMatchCall')); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
          if (!h.flag('badge6')) return 'winona_victory_unverified';
          if (!h.flag('defeatedFortreeGym')) return 'fortree_gym_flag_unverified';
          if (!h.flag('receivedTmAerialAce')) return 'tm_aerial_ace_unverified';
          return null;
        }
        if (fight !== 'battle_lost' || attempt === 3) return fight;
        const retry = h.recoverAfterLoss(map.fortreeCenter, map.fortree)
          ?? h.navigate(map.fortreeGym, { tiles: [[22, 11]], door: true }, 450);
        if (retry) return retry;
      }
    })()`, { save: true });
  }
}

async function runAfterFeatherBadge() {
  const initialState = await campaign('({ snapshot: h.snapshot(), party: h.inspectParty(), bag: h.inspectBagKeyItems() })');
  console.error('SEVEN_BADGES reload state:', JSON.stringify(initialState));
  await checkpoint('feather_badge_reload', false);

  const ensureFortreeToRoute121 = async (label) => {
    if (await campaign('h.at(map.fortree)')) {
      if (!await runStage(`fortree_heal_${label}`,
        'h.healAtCenter(map.fortreeCenter, [[5, 6]], map.fortree, [[7, 8], [6, 8]], true)',
        { capture: false })) return false;
      if (!await runStage(`route_120_${label}`,
        'h.navigate(map.route120, { edge: "right" }, 320)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.route120)')) {
      if (!await runStage(`route_121_${label}`,
        'h.navigate(map.route121, { edge: "right" }, 900)', { capture: label === 'b7', save: label === 'b7' })) return false;
    }
    return true;
  };

  // 1. Exit Fortree Gym (3 south ledges down col 15) -> Route 120 -> Route 121 -> Route 122 -> Mt. Pyre Summit.
  if (await campaign('h.at(map.fortreeGym)')) {
    if (!await runStage('fortree_gym_exit_b7',
      'h.navigate(map.fortree, { tiles: [[15, 24], [16, 24]], door: true }, 260)', { capture: false })) return;
  }
  if (await campaign('!h.flag("receivedRedOrBlueOrb")')) {
    if (!await ensureFortreeToRoute121('b7')) return;
    if (await campaign('h.at(map.route121)')) {
      if (!await runStage('route_122_b7', `(() => {
        if (h.snapshot().route121State === 0) {
          const trig = h.navigate(null, { tiles: [[25, 5], [25, 6], [25, 7], [25, 8]] }, 320) ?? h.resolve();
          if (trig) return trig;
          for (let k = 0; k < 10 && (h.snapshot().fieldLocked || h.snapshot().route121State === 0); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
        }
        const err = h.navigate(null, { tiles: [[30, 18], [31, 18]] }, 450)
          ?? h.startSurf('down')
          ?? h.navigate(map.route122, { edge: 'down', allowSurf: true }, 320);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.route122)')) {
      if (!await runStage('mt_pyre_1f_b7', `(() => {
        const err = h.navigate(null, { tiles: [[22, 30], [23, 30]], allowSurf: true }, 450)
          ?? h.navigate(map.mtPyre1F, { tiles: [[22, 29]], door: true }, 180);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.mtPyre1F)')) {
      if (!await runStage('mt_pyre_exterior_b7',
        'h.navigate(map.mtPyreExterior, { tiles: [[3, 6], [4, 6]], door: true }, 260)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mtPyreExterior)')) {
      if (!await runStage('mt_pyre_summit_b7',
        'h.navigate(map.mtPyreSummit, { tiles: [[19, 10], [20, 10]], door: true }, 520)', { save: true })) return;
    }
    if (await campaign('h.at(map.mtPyreSummit)')) {
      if (!await runStage('mt_pyre_emblem_b7', `(() => {
        const err = h.navigate(null, { tiles: [[22, 7], [23, 7], [24, 7]] }, 450) ?? h.resolve();
        if (err) return err;
        for (let k = 0; k < 10 && (h.snapshot().fieldLocked || !h.flag('receivedRedOrBlueOrb')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const post = h.resolve();
          if (post) return post;
        }
        if (!h.flag('receivedRedOrBlueOrb')) return 'mt_pyre_orb_flag_unverified';
        if (!h.hasItem(375)) return 'magma_emblem_item_unverified';
        return null;
      })()`, { save: true })) return;
    }
  }

  // 2. Return from Mt. Pyre to Mauville -> Route 111 -> Route 112 Cable Car -> Mt. Chimney -> Jagged Pass -> Magma Hideout.
  if (await campaign('h.flag("receivedRedOrBlueOrb") && !h.flag("groudonAwakenedMagmaHideout")')) {
    if (await campaign('h.at(map.mtPyreSummit)')) {
      if (!await runStage('mt_pyre_exit_summit_b7',
        'h.navigate(map.mtPyreExterior, { tiles: [[22, 31], [23, 31], [24, 31]], door: true }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mtPyreExterior)')) {
      if (!await runStage('mt_pyre_exit_ext_b7',
        'h.navigate(map.mtPyre1F, { tiles: [[10, 42]], door: true }, 520)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mtPyre1F)')) {
      if (!await runStage('route_122_return_b7',
        'h.navigate(map.route122, { tiles: [[17, 18], [18, 18]], door: true }, 260)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route122)')) {
      if (!await runStage('route_123_return_b7', `(() => {
        const err = h.navigate(null, { tiles: [[25, 30]] }, 240)
          ?? h.startSurf('right')
          ?? h.navigate(null, { tiles: [[19, 37], [20, 37]], allowSurf: true }, 450)
          ?? h.navigate(map.route123, { edge: 'down' }, 180);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.route123)')) {
      if (!await runStage('route_118_return_b7',
        'h.navigate(map.route118, { edge: "left" }, 900)', { save: true })) return;
    }
    if (await campaign('h.at(map.route118)')) {
      if (!await runStage('mauville_from_118_b7', `(() => {
        for (let attempt = 0; attempt < 3; attempt++) {
          const s0 = h.snapshot();
          const err = (s0.x > 18
            ? (h.navigate(null, { tiles: [[28, 9]] }, 450)
              ?? h.startSurf('left')
              ?? h.navigate(null, { tiles: [[17, 9]], allowSurf: true }, 320))
            : null) ?? h.navigate(map.mauville, { edge: 'left' }, 320);
          if (!err) return null;
          if (err !== 'battle_lost' || attempt === 2) return err;
          const retry = h.recoverAfterLoss(map.fortreeCenter, map.fortree)
            ?? h.navigate(map.route119, { edge: 'left' }, 320)
            ?? h.navigate(map.route118, { edge: 'down' }, 900);
          if (retry) return retry;
        }
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.mauville)')) {
      if (!await runStage('mauville_heal_pre_magma_b7',
        'h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)', { capture: false })) return;
      if (!await runStage('route_111_pre_magma_b7',
        'h.navigate(map.route111, { edge: "up" }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route111)')) {
      if (!await runStage('route_111_rock_smash_b7', `(() => {
        if (h.snapshot().y <= 100) return null;
        return h.interact(18, 101) ?? h.resolve();
      })()`, { capture: false })) return;
      if (!await runStage('route_112_pre_magma_b7',
        'h.navigate(map.route112, { edge: "left" }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route112)')) {
      if (!await runStage('cable_car_pre_magma_b7',
        'h.navigate(map.route112CableCar, { tiles: [[28, 27], [29, 27]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route112CableCar)')) {
      if (!await runStage('mt_chimney_station_b7',
        'h.rideCableCar(6, 7, map.mtChimneyCableCar)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mtChimneyCableCar)')) {
      if (!await runStage('mt_chimney_pre_magma_b7',
        'h.navigate(map.mtChimney, { tiles: [[6, 11], [7, 11]], door: true }, 260)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mtChimney)')) {
      if (!await runStage('jagged_pass_pre_magma_b7',
        'h.navigate(map.jaggedPass, { tiles: [[20, 41], [21, 41]], door: true }, 320)', { save: true })) return;
    }
    if (await campaign('h.at(map.jaggedPass)')) {
      if (!await runStage('magma_hideout_1f_b7', `(() => {
        if (h.snapshot().jaggedPassState < 2) {
          const trig = h.navigate(null, { tiles: [[13, 15], [14, 15], [21, 15]] }, 320);
          if (trig) return trig;
          for (let k = 0; k < 20 && h.snapshot().jaggedPassState < 2; k++) {
            window.__EMERALD_WASM__.runFrames(16);
            const r = h.resolve();
            if (r) return r;
          }
          if (h.snapshot().jaggedPassState < 2) {
            const trig2 = h.navigate(null, { tiles: [[14, 15]] }, 60);
            if (trig2) return trig2;
            for (let k = 0; k < 20 && h.snapshot().jaggedPassState < 2; k++) {
              window.__EMERALD_WASM__.runFrames(16);
              const r = h.resolve();
              if (r) return r;
            }
          }
          if (h.snapshot().jaggedPassState < 2) return 'magma_hideout_entrance_still_closed';
        }
        return h.navigate(map.magmaHideout1F, { tiles: [[16, 18]], door: true }, 320);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.magmaHideout1F)')) {
      if (!await runStage('magma_hideout_2f1r_b7', `(() => {
        // Teach HM04 Strength over Facade (263), keeping Rock Smash (249), Surf (57), Rock Tomb (317).
        const teachErr = h.teachMoveFromTmHm(342, 70, [263, 189, 45, 33, 36], 'hm04_strength');
        if (teachErr) return teachErr;
        if (h.snapshot().y > 21) {
          const pushErr = h.navigate(null, { tiles: [[7, 23]] }, 240)
            ?? h.activateStrengthFacing('left')
            ?? h.pushBoulder('left')
            ?? h.navigate(null, { tiles: [[6, 22]] }, 120)
            ?? h.pushBoulder('left');
          if (pushErr) return pushErr;
        }
        return h.navigate(map.magmaHideout2F1R, { tiles: [[25, 34]], door: true }, 520);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.magmaHideout2F1R)')) {
      if (!await runStage('magma_hideout_3f1r_b7',
        'h.navigate(map.magmaHideout3F1R, { tiles: [[17, 33]], door: true }, 520)', { capture: false })) return;
    }
    if (await campaign('h.at(map.magmaHideout3F1R)')) {
      if (!await runStage('magma_hideout_4f_b7',
        'h.navigate(map.magmaHideout4F, { tiles: [[7, 21]], door: true }, 520)', { save: true })) return;
    }
    if (await campaign('h.at(map.magmaHideout4F)')) {
      if (!await runStage('magma_hideout_maxie_b7', `(() => {
        const fight = h.interact(16, 21) ?? h.resolve();
        if (fight) return fight;
        for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('groudonAwakenedMagmaHideout')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const post = h.resolve();
          if (post) return post;
        }
        return h.flag('groudonAwakenedMagmaHideout') ? null : 'groudon_awakened_unverified';
      })()`, { save: true })) return;
    }
  }

  // 3. Exit Magma Hideout -> Slateport Harbor (Team Aqua steals submarine).
  if (await campaign('h.flag("groudonAwakenedMagmaHideout") && !h.flag("metTeamAquaHarbor")')) {
    if (await campaign('h.at(map.magmaHideout4F)')) {
      if (!await runStage('magma_exit_4f_b7',
        'h.navigate(map.magmaHideout3F1R, { tiles: [[46, 7]], door: true }, 520)', { capture: false })) return;
    }
    if (await campaign('h.at(map.magmaHideout3F1R)')) {
      if (!await runStage('magma_exit_3f1r_b7',
        'h.navigate(map.magmaHideout2F1R, { tiles: [[23, 3]], door: true }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.magmaHideout2F1R)')) {
      if (!await runStage('magma_exit_2f1r_b7',
        'h.navigate(map.magmaHideout1F, { tiles: [[8, 2]], door: true }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.magmaHideout1F)')) {
      if (!await runStage('magma_exit_1f_b7', `(() => {
        if (h.snapshot().y <= 21 || h.snapshot().x >= 13) {
          const pushErr = h.navigate(null, { tiles: [[5, 21]] }, 520)
            ?? h.activateStrengthFacing('down')
            ?? h.pushBoulder('down')
            ?? h.navigate(null, { tiles: [[6, 22]] }, 120)
            ?? h.pushBoulder('right');
          if (pushErr) return pushErr;
        }
        return h.navigate(map.jaggedPass, { tiles: [[10, 34]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.jaggedPass)')) {
      if (!await runStage('route_112_after_magma_b7',
        'h.navigate(map.route112, { tiles: [[14, 40], [15, 40]], door: true }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route112)')) {
      if (!await runStage('route_111_after_magma_b7',
        'h.navigate(map.route111, { edge: "right" }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route111)')) {
      if (!await runStage('route_111_smash_after_magma_b7', `(() => {
        if (h.snapshot().y >= 102) return null;
        const first = h.interact(19, 100);
        if (first && !first.startsWith('no_path_found')) return first;
        return h.interact(18, 101) ?? h.resolve();
      })()`, { capture: false })) return;
      if (!await runStage('mauville_after_magma_b7',
        'h.navigate(map.mauville, { edge: "down" }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mauville)')) {
      if (!await runStage('mauville_heal_to_slateport_b7',
        'h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)', { capture: false })) return;
      if (!await runStage('route_110_to_slateport_b7',
        'h.navigate(map.route110, { edge: "down" }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route110)')) {
      if (!await runStage('slateport_for_harbor_b7',
        'h.navigate(map.slateport, { edge: "down" }, 450)', { save: true })) return;
    }
    if (await campaign('h.at(map.slateport)')) {
      if (!await runStage('slateport_harbor_b7', `(() => {
        const err = h.healAtCenter(map.slateportCenter, [[19, 19]], map.slateport, [[7, 8], [6, 8]], true);
        if (err) return err;
        if (h.snapshot().slateportHarborState === 1 && !h.flag('metTeamAquaHarbor')) {
          const talk = h.interact(28, 13) ?? h.resolve();
          if (talk && !talk.startsWith('no_path_found')) return talk;
          for (let k = 0; k < 12 && h.snapshot().fieldLocked; k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const r = h.resolve();
            if (r) return r;
          }
        }
        return h.at(map.slateportHarbor) ? null : h.navigate(map.slateportHarbor, { tiles: [[28, 12]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.slateportHarbor)')) {
      if (!await runStage('slateport_harbor_scene_b7', `(() => {
        const err = h.navigate(null, { tiles: [[8, 11], [8, 12], [8, 13], [8, 14]] }, 240) ?? h.resolve();
        if (err) return err;
        for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('metTeamAquaHarbor')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const post = h.resolve();
          if (post) return post;
        }
        return h.flag('metTeamAquaHarbor') ? null : 'slateport_harbor_scene_unverified';
      })()`, { save: true })) return;
    }
  }

  // 4. Slateport -> Mauville -> Route 118 -> Route 119 -> Fortree -> Route 120 -> Route 121 -> Lilycove -> Aqua Hideout.
  if (await campaign('h.flag("metTeamAquaHarbor") && !h.flag("teamAquaEscapedInSubmarine")')) {
    if (await campaign('h.at(map.slateportHarbor)')) {
      if (!await runStage('slateport_harbor_exit_b7',
        'h.navigate(map.slateport, { tiles: [[11, 14], [12, 14]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.slateport)')) {
      if (!await runStage('route_110_to_lilycove_b7',
        'h.navigate(map.route110, { edge: "up" }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route110)')) {
      if (!await runStage('mauville_to_lilycove_b7',
        'h.navigate(map.mauville, { edge: "up" }, 450)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mauville)')) {
      if (!await runStage('mauville_heal_to_lilycove_b7',
        'h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)', { capture: false })) return;
      if (!await runStage('route_118_to_lilycove_b7',
        'h.navigate(map.route118, { edge: "right" }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route118)')) {
      if (!await runStage('route_119_to_lilycove_b7', `(() => {
        if (h.snapshot().x < 28) {
          const err = h.navigate(null, { tiles: [[17, 9]] }, 320)
            ?? h.startSurf('right')
            ?? h.navigate(null, { tiles: [[28, 9]], allowSurf: true }, 320);
          if (err) return err;
        }
        return h.navigate(map.route119, { edge: 'up' }, 450);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.route119)')) {
      if (!await runStage('fortree_to_lilycove_b7',
        'h.navigate(map.fortree, { edge: "right" }, 900)', { capture: false })) return;
    }
    if (!await ensureFortreeToRoute121('lilycove')) return;
    if (await campaign('h.at(map.route121)')) {
      if (!await runStage('lilycove_city_b7',
        'h.navigate(map.lilycove, { edge: "right" }, 900)', { save: true })) return;
    }
    if (await campaign('h.at(map.lilycove)')) {
      if (!await runStage('aqua_hideout_1f_b7', `(() => {
        const err = h.healAtCenter(map.lilycoveCenter, [[24, 14]], map.lilycove, [[7, 8], [6, 8]], true)
          ?? (h.snapshot().surfing ? null : (h.navigate(null, { tiles: [[64, 33]] }, 650) ?? h.startSurf('right')))
          ?? h.navigate(map.aquaHideout1F, { tiles: [[70, 5]], door: true, allowSurf: true }, 650);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.aquaHideout1F)')) {
      if (!await runStage('aqua_hideout_b1f_b7', `(() => {
        const land = h.snapshot().surfing
          ? h.navigate(null, { tiles: [[13, 12], [14, 12]], allowSurf: true }, 260)
          : null;
        return land ?? h.navigate(map.aquaHideoutB1F, { tiles: [[22, 1]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.aquaHideoutB1F) || h.at(map.aquaHideoutB2F)')) {
      if (!await runStage('aqua_hideout_matt_b7', `(() => {
        const s = () => h.snapshot();
        // B1F(29,1) -> 5:(27,4) -> 8:(3,15) -> 10:(32,19) -> 6:(20,4) -> 1:(18,1) -> B2F(18,1)
        if (h.at(map.aquaHideoutB1F) && s().x >= 26 && s().y <= 5) {
          const err = h.warpSameMap(27, 4, (p) => p.y >= 11, 'aqua_b1f_5_to_8');
          if (err) return err;
        }
        if (h.at(map.aquaHideoutB1F) && s().y >= 11) {
          const err = h.warpSameMap(32, 19, (p) => p.x >= 15 && p.x <= 25 && p.y <= 11, 'aqua_b1f_10_to_6');
          if (err) return err;
        }
        if (h.at(map.aquaHideoutB1F) && s().x >= 15 && s().x <= 25 && s().y <= 11) {
          const err = h.navigate(map.aquaHideoutB2F, { tiles: [[18, 1]], door: true }, 260);
          if (err) return err;
        }
        // B2F(18,1) -> 3:(31,8) -> 5:(5,8) -> 2:(3,3) -> B1F(3,3)
        if (h.at(map.aquaHideoutB2F) && s().x >= 15 && s().y <= 14) {
          const err = h.warpSameMap(31, 8, (p) => p.x <= 6 && p.y <= 10, 'aqua_b2f_3_to_5');
          if (err) return err;
        }
        if (h.at(map.aquaHideoutB2F) && s().x <= 6 && s().y <= 10) {
          const err = h.navigate(map.aquaHideoutB1F, { tiles: [[3, 3]], door: true }, 240);
          if (err) return err;
        }
        // B1F(3,3) -> 2:(12,1) -> B2F(12,1)
        if (h.at(map.aquaHideoutB1F) && s().x <= 13 && s().y <= 11) {
          const err = h.navigate(map.aquaHideoutB2F, { tiles: [[12, 1]], door: true }, 260);
          if (err) return err;
        }
        // B2F(12,1) -> 4:(8,8) -> 8:(31,17) -> Matt(23,19)
        if (h.at(map.aquaHideoutB2F) && s().x >= 7 && s().x <= 14 && s().y <= 10) {
          const err = h.warpSameMap(8, 8, (p) => p.y >= 16, 'aqua_b2f_4_to_8');
          if (err) return err;
        }
        if (h.at(map.aquaHideoutB2F) && s().y >= 16) {
          const err = h.navigate(null, { tiles: [[28, 16], [28, 17]] }, 240)
            ?? h.resolve()
            ?? h.interact(23, 19)
            ?? h.resolve();
          if (err) return err;
          for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('teamAquaEscapedInSubmarine')); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
          return h.flag('teamAquaEscapedInSubmarine') ? null : 'aqua_submarine_escape_unverified';
        }
        return 'aqua_hideout_unexpected_pos=' + s().mapGroup + ',' + s().mapNum + ':' + s().x + ',' + s().y;
      })()`, { save: true })) return;
    }
  }

  // 5. Exit Aqua Hideout -> Lilycove -> Route 124 -> Mossdeep City -> Mossdeep Gym -> Mind Badge!
  if (await campaign('h.flag("teamAquaEscapedInSubmarine") && !h.flag("badge7")')) {
    if (await campaign('h.at(map.aquaHideoutB2F)')) {
      if (!await runStage('aqua_exit_b2f_b7',
        'h.navigate(map.aquaHideoutB1F, { tiles: [[32, 20]], door: true }, 260)', { capture: false })) return;
    }
    if (await campaign('h.at(map.aquaHideoutB1F)')) {
      if (!await runStage('aqua_exit_b1f_b7',
        'h.navigate(map.aquaHideout1F, { tiles: [[29, 1]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.aquaHideout1F)')) {
      if (!await runStage('aqua_exit_1f_b7', `(() => {
        const err = (h.snapshot().surfing ? null : (h.navigate(null, { tiles: [[13, 12], [14, 12]] }, 320) ?? h.startSurf('down')))
          ?? h.navigate(map.lilycove, { tiles: [[13, 27]], door: true, allowSurf: true }, 320);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.lilycove)')) {
      if (!await runStage('route_124_b7', `(() => {
        const err = (h.snapshot().surfing ? h.navigate(null, { tiles: [[64, 33]], allowSurf: true }, 520) : null)
          ?? h.healAtCenter(map.lilycoveCenter, [[24, 14]], map.lilycove, [[7, 8], [6, 8]], true)
          ?? h.navigate(null, { tiles: [[64, 33]] }, 650)
          ?? h.startSurf('right')
          ?? h.navigate(map.route124, { edge: 'right', allowSurf: true }, 520);
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.route124)')) {
      if (!await runStage('mossdeep_city_b7', `(() => {
        const err = h.navigate(null, { tiles: [[75, 56], [75, 58], [75, 60]], allowSurf: true }, 900)
          ?? h.navigate(map.mossdeep, { edge: 'right', allowSurf: true }, 320)
          ?? h.navigate(null, { tiles: [[0, 19], [1, 19], [2, 19], [3, 19]], allowSurf: true }, 320);
        return err;
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.mossdeep)')) {
      if (!await runStage('mossdeep_gym_b7',
        'h.healAtCenter(map.mossdeepCenter, [[28, 16]], map.mossdeep, [[7, 8], [6, 8]], true) ?? h.navigate(map.mossdeepGym, { tiles: [[38, 9]], door: true }, 320)',
        { save: true })) return;
    }
    if (await campaign('h.at(map.mossdeepGym)')) {
      await runStage('mind_badge', `(() => {
        if (h.flag('badge7')) return null;
        let healedForTwo = false;
        for (let attempt = 0; attempt < 6; attempt++) {
          const err = h.mossdeepGymToTateAndLiza();
          if (err) {
            if (err !== 'battle_lost' || attempt === 5) return err;
            const retry = h.recoverAfterLoss(map.mossdeepCenter, map.mossdeep)
              ?? h.navigate(map.mossdeepGym, { tiles: [[38, 9]], door: true }, 320);
            if (retry) return retry;
            continue;
          }
          if (h.inspectParty().filter((m) => m.hp > 0).length < 2) {
            if (healedForTwo) return 'tate_and_liza_need_two_able_mons';
            healedForTwo = true;
            attempt--;
            const heal = h.warpSameMap(21, 6, (p) => p.x <= 9 && p.y >= 28, 'mossdeep_leader_to_entrance')
              ?? h.navigate(map.mossdeep, { tiles: [[6, 35], [7, 35]], door: true }, 180)
              ?? h.healAtCenter(map.mossdeepCenter, [[28, 16]], map.mossdeep, [[7, 8], [6, 8]], true)
              ?? h.navigate(map.mossdeepGym, { tiles: [[38, 9]], door: true }, 320);
            if (heal) return heal;
            continue;
          }
          const fight = h.interact(23, 7);
          if (!fight) {
            for (let k = 0; k < 10 && (h.snapshot().fieldLocked || !h.flag('tateAndLizaMatchCall')); k++) {
              window.__EMERALD_WASM__.runFrames(30);
              const post = h.resolve();
              if (post) return post;
            }
            if (!h.flag('badge7')) return 'tate_and_liza_victory_unverified';
            if (!h.flag('defeatedMossdeepGym')) return 'mossdeep_gym_flag_unverified';
            if (!h.flag('receivedTmCalmMind')) return 'tm_calm_mind_unverified';
            return null;
          }
          if (fight !== 'battle_lost' || attempt === 5) return fight;
          const retry = h.recoverAfterLoss(map.mossdeepCenter, map.mossdeep)
            ?? h.navigate(map.mossdeepGym, { tiles: [[38, 9]], door: true }, 320);
          if (retry) return retry;
        }
      })()`, { save: true });
    }
  }
}

async function runAfterMindBadge() {
  await checkpoint('eighth_badge_segment_reload', false);

  const surfToRoute126FromSkyPillar = async (label) => {
    if (await campaign('h.at(map.skyPillarTop)')) {
      if (!await runStage(`sky_exit_top_${label}`, 'h.navigate(map.skyPillar5F, { tiles: [[16, 14]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillar5F)')) {
      if (!await runStage(`sky_exit_5f_${label}`, 'h.navigate(map.skyPillar4F, { tiles: [[3, 1]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillar4F)')) {
      if (!await runStage(`sky_exit_4f_${label}`, 'h.navigate(map.skyPillar3F, { tiles: [[1, 3]] }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillar3F)')) {
      if (!await runStage(`sky_exit_3f_${label}`, 'h.navigate(map.skyPillar2F, { tiles: [[3, 1]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillar2F)')) {
      if (!await runStage(`sky_exit_2f_${label}`, 'h.navigate(map.skyPillar1F, { tiles: [[10, 1]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillar1F)')) {
      if (!await runStage(`sky_exit_1f_${label}`, 'h.navigate(map.skyPillarOutside, { tiles: [[6, 13], [7, 13]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillarOutside)')) {
      if (!await runStage(`sky_exit_out_${label}`, 'h.navigate(map.skyPillarEntrance, { tiles: [[17, 13]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.skyPillarEntrance)')) {
      if (!await runStage(`sky_exit_ent_${label}`, 'h.navigate(map.route131, { tiles: [[6, 16]], door: true }, 260)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.route131)')) {
      if (!await runStage(`route_130_${label}`, `(() => {
        const s0 = h.snapshot();
        return (s0.surfing ? null : (h.navigate(null, { tiles: [[36, 8]] }, 260) ?? h.startSurf('down')))
          ?? h.navigate(map.route130, { edge: 'right', allowSurf: true }, 900);
      })()`, { capture: false })) return false;
    }
    if (await campaign('h.at(map.route130)')) {
      if (!await runStage(`route_129_${label}`, 'h.navigate(map.route129, { edge: "right", allowSurf: true }, 900)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.route129)')) {
      if (!await runStage(`route_128_${label}`, 'h.navigate(map.route128, { edge: "up", allowSurf: true }, 900)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.route128)')) {
      if (!await runStage(`route_127_${label}`, 'h.navigate(map.route127, { edge: "up", allowSurf: true }, 900)', { capture: false })) return false;
    }
    if (await campaign('h.at(map.route127)')) {
      if (!await runStage(`route_126_${label}`, 'h.navigate(map.route126, { edge: "left", allowSurf: true }, 900)', { capture: false })) return false;
    }
    return true;
  };

  // 1. Exit Mossdeep Gym -> trigger Team Magma -> heal & teach Shock Wave -> Space Center 1F & 2F.
  if (await campaign('h.at(map.mossdeepGym)')) {
    if (!await runStage('mossdeep_gym_exit_b8', `(() => {
      const s = h.snapshot();
      if (s.x >= 20 && s.y <= 11) {
        const wErr = h.warpSameMap(21, 6, (p) => p.x <= 9 && p.y >= 28, 'mossdeep_leader_to_entrance');
        if (wErr) return wErr;
      }
      return h.navigate(map.mossdeep, { tiles: [[6, 35], [7, 35]], door: true }, 180);
    })()`, { capture: false })) return;
  }
  if (await campaign('h.snapshot().mossdeepSpaceCenterState < 3')) {
    if (await campaign('h.at(map.mossdeep)')) {
      if (!await runStage('mossdeep_space_center_b8', `(() => {
        const healErr = h.healAtCenter(map.mossdeepCenter, [[28, 16]], map.mossdeep, [[7, 8], [6, 8]], true);
        if (healErr) return healErr;
        if (h.inspectBagKeyItems()[322] && h.inspectParty().length > 1) {
          const swErr = h.teachMoveFromTmHmToSlot(1, 322, 351, [258, 241], 'tm34_shock_wave');
          if (swErr) return swErr;
        }
        if (h.snapshot().mossdeepCityState < 2) {
          const trig = h.navigate(null, { tiles: [[41, 23], [41, 24], [40, 25], [42, 21]] }, 320) ?? h.resolve();
          if (trig) return trig;
          for (let k = 0; k < 20 && (h.snapshot().fieldLocked || h.snapshot().mossdeepCityState < 2); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
          if (h.snapshot().mossdeepCityState < 2) return 'mossdeep_magma_trigger_unverified';
        }
        return h.navigate(map.mossdeepSpaceCenter1F, { tiles: [[64, 15]], door: true }, 450);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.mossdeepSpaceCenter1F)')) {
      if (!await runStage('space_center_2f_b8', `(() => {
        if (!h.flag('defeatedGruntSpaceCenter1F')) {
          const gErr = h.interact(13, 2) ?? h.resolve();
          if (gErr && !h.flag('defeatedGruntSpaceCenter1F')) return gErr;
          for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('defeatedGruntSpaceCenter1F')); k++) {
            window.__EMERALD_WASM__.runFrames(20);
            const post = h.resolve();
            if (post) return post;
          }
        }
        return h.navigate(map.mossdeepSpaceCenter2F, { tiles: [[13, 1]], door: true }, 260);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.mossdeepSpaceCenter2F)')) {
      if (!await runStage('space_center_done_b8', `(() => {
        const pre = h.resolve();
        if (pre) return pre;
        for (let k = 0; k < 10 && (h.snapshot().fieldLocked || h.snapshot().mossdeepSpaceCenterState < 2); k++) {
          window.__EMERALD_WASM__.runFrames(20);
          const post = h.resolve();
          if (post) return post;
        }
        if (h.snapshot().mossdeepSpaceCenterState < 2) return 'space_center_three_grunts_unverified';
        if (!h.flag('interactedWithStevenSpaceCenter')) {
          const st1 = h.interact(1, 8) ?? h.resolve();
          if (st1) return st1;
          for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('interactedWithStevenSpaceCenter')); k++) {
            window.__EMERALD_WASM__.runFrames(20);
            const post = h.resolve();
            if (post) return post;
          }
        }
        // Talk to Steven a second time to launch the multi battle against Maxie & Tabitha.
        const st2 = h.navigate(null, { tiles: [[1, 7], [2, 8]] }, 200);
        if (st2) return st2;
        const cur = h.snapshot();
        h.tap(cur.x === 1 ? 'down' : 'left', 2, 10);
        h.tap('a', 2, 18);
        // Advance dialogue until YES/NO prompt ("Are you ready?"), press A, then pick party.
        const mp = h.chooseHalfPartyForMultiBattle();
        if (mp) return mp;
        const post = h.resolve();
        if (post) return post;
        for (let k = 0; k < 16 && (h.snapshot().fieldLocked || !h.flag('defeatedMagmaSpaceCenter')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p2 = h.resolve();
          if (p2) return p2;
        }
        return h.flag('defeatedMagmaSpaceCenter') ? null : 'space_center_maxie_tabitha_unverified';
      })()`, { save: true })) return;
    }
  }

  // 2. Exit Space Center -> Steven's House (HM08 Dive) -> teach Dive -> Route 127 -> Route 128 -> Seafloor Cavern.
  if (await campaign('h.snapshot().mossdeepSpaceCenterState >= 3 && !h.flag("receivedHmDive")')) {
    if (await campaign('h.at(map.mossdeepSpaceCenter2F)')) {
      if (!await runStage('space_center_exit_2f_b8', 'h.navigate(map.mossdeepSpaceCenter1F, { tiles: [[13, 1]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mossdeepSpaceCenter1F)')) {
      if (!await runStage('space_center_exit_1f_b8', 'h.navigate(map.mossdeep, { tiles: [[7, 9], [8, 9]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mossdeep)')) {
      if (!await runStage('stevens_house_b8', `h.healAtCenter(map.mossdeepCenter, [[28, 16]], map.mossdeep, [[7, 8], [6, 8]], true)
        ?? h.navigate(map.mossdeepStevensHouse, { tiles: [[19, 10]], door: true }, 320)`, { capture: false })) return;
    }
    if (await campaign('h.at(map.mossdeepStevensHouse)')) {
      if (!await runStage('stevens_house_dive_b8', `(() => {
        const err = h.resolve();
        if (err) return err;
        for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('receivedHmDive')); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return h.flag('receivedHmDive') ? null : 'hm_dive_flag_unverified';
      })()`, { save: true })) return;
    }
  }
  if (await campaign('h.flag("receivedHmDive") && !h.flag("kyogreEscapedSeafloorCavern")')) {
    if (await campaign('h.at(map.mossdeepStevensHouse)')) {
      if (!await runStage('stevens_house_exit_b8', 'h.navigate(map.mossdeep, { tiles: [[3, 7], [4, 7]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.mossdeep)')) {
      if (!await runStage('route_127_b8', `(() => {
        const hErr = h.healAtCenter(map.mossdeepCenter, [[28, 16]], map.mossdeep, [[7, 8], [6, 8]], true);
        if (hErr) return hErr;
        if (h.inspectBagKeyItems()[322] && h.inspectParty().length > 1) {
          const swErr = h.teachMoveFromTmHmToSlot(1, 322, 351, [258, 241], 'tm34_shock_wave');
          if (swErr) return swErr;
        }
        const dErr = h.teachMoveFromTmHmToSlot(0, 346, 291, [317, 263, 189], 'hm08_dive');
        if (dErr) return dErr;
        return h.navigate(null, { tiles: [[17, 28], [16, 28]] }, 450)
          ?? h.startSurf('down')
          ?? h.navigate(map.route127, { edge: 'down', allowSurf: true }, 650);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.route127)')) {
      if (!await runStage('route_128_b8', 'h.navigate(map.route128, { edge: "down", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route128)')) {
      if (!await runStage('dive_route_128_b8', `(() => {
        const err = h.navigate(null, { tiles: [[35, 34], [34, 34], [36, 34], [35, 35], [36, 35], [35, 29], [35, 30]], allowSurf: true }, 900)
          ?? h.useDive();
        if (err && err.startsWith('no_path_found')) {
          return h.navigate(null, { deepWater: true, allowSurf: true }, 650) ?? h.useDive();
        }
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterRoute128)')) {
      if (!await runStage('underwater_seafloor_cavern_b8',
        'h.navigate(map.underwaterSeafloorCavern, { tiles: [[38, 26]], door: true }, 650)', { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterSeafloorCavern)')) {
      if (!await runStage('seafloor_cavern_b8',
        'h.navigate(null, { tiles: [[6, 5], [7, 5], [5, 5], [6, 6]] }, 180) ?? h.useDive()',
        { save: true })) return;
    }
    if (await campaign('h.at(map.seafloorCavernEntrance)')) {
      if (!await runStage('seafloor_cavern_r1_b8', `(() => {
        const land = h.snapshot().surfing
          ? h.navigate(null, { tiles: [[10, 10], [9, 10], [11, 10]], allowSurf: true }, 240)
          : null;
        return land ?? h.navigate(map.seafloorCavernRoom1, { tiles: [[10, 1]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom1)')) {
      if (!await runStage('seafloor_cavern_r2_b8', `(() => {
        const s = h.snapshot();
        if (s.y >= 11) {
          const rockErr = h.interact(5, 10) ?? h.resolve();
          if (rockErr && !rockErr.startsWith('no_path_found')) return rockErr;
          const pushErr = h.navigate(null, { tiles: [[5, 12]] }, 240)
            ?? h.activateStrengthFacing('up')
            ?? h.pushBoulderSteps('up', 1, 'sc_r1_b5_11')
            ?? h.navigate(null, { tiles: [[11, 11]] }, 240)
            ?? h.pushBoulderSteps('right', 1, 'sc_r1_b12_11');
          if (pushErr) return pushErr;
        }
        return h.navigate(map.seafloorCavernRoom2, { tiles: [[6, 2]], door: true }, 450);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom2)')) {
      if (!await runStage('seafloor_cavern_r6_b8', `(() => {
        const rockErr = h.interact(8, 7) ?? h.resolve();
        if (rockErr && !rockErr.startsWith('no_path_found')) return rockErr;
        const pushErr = h.navigate(null, { tiles: [[4, 6]] }, 240)
          ?? h.activateStrengthFacing('up')
          ?? h.pushBoulderSteps('up', 3, 'sc_r2_b4_5');
        if (pushErr) return pushErr;
        return h.navigate(map.seafloorCavernRoom6, { tiles: [[6, 1]], door: true }, 240);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom6)')) {
      if (!await runStage('seafloor_cavern_r3_b8', `(() => {
        const s = h.snapshot();
        if (!s.surfing && s.y >= 20) {
          const m = h.navigate(null, { tiles: [[11, 20]] }, 180) ?? h.startSurf('up');
          if (m) return m;
        }
        const cErr = h.followCurrentSequence(['up', 'down', 'up', 'left', 'up', 'up', 'up', 'up', 'up', 'up', 'up'], 'sc_r6_currents');
        if (cErr) return cErr;
        if (h.at(map.seafloorCavernRoom3)) return null;
        return h.navigate(map.seafloorCavernRoom3, { tiles: [[4, 1]], door: true, allowSurf: true }, 240);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom3)')) {
      if (!await runStage('seafloor_cavern_r8_b8', `(() => {
        const pErr = h.navigate(null, { tiles: [[13, 11]] }, 240)
          ?? h.activateStrengthFacing('left')
          ?? h.pushBoulderSteps('left', 1, 'sc_r3_1')
          ?? h.navigate(null, { tiles: [[12, 10]] }, 180)
          ?? h.pushBoulderSteps('up', 1, 'sc_r3_2')
          ?? h.navigate(null, { tiles: [[13, 9]] }, 180)
          ?? h.pushBoulderSteps('up', 1, 'sc_r3_3')
          ?? h.navigate(null, { tiles: [[11, 9]] }, 180)
          ?? h.pushBoulderSteps('up', 1, 'sc_r3_4')
          ?? h.navigate(null, { tiles: [[11, 8]] }, 180)
          ?? h.pushBoulderSteps('right', 1, 'sc_r3_5')
          ?? h.navigate(null, { tiles: [[12, 8]] }, 180)
          ?? h.pushBoulderSteps('up', 2, 'sc_r3_6');
        if (pErr) return pErr;
        return h.navigate(map.seafloorCavernRoom8, { tiles: [[8, 1]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom8)')) {
      if (!await runStage('seafloor_cavern_r9_b8', `(() => {
        const pErr = h.navigate(null, { tiles: [[5, 8]] }, 240)
          ?? h.activateStrengthFacing('up')
          ?? h.pushBoulderSteps('up', 1, 'sc_r8_1')
          ?? h.pushBoulderSteps('left', 1, 'sc_r8_2')
          ?? h.navigate(null, { tiles: [[4, 6]] }, 180)
          ?? h.pushBoulderSteps('right', 1, 'sc_r8_3')
          ?? h.navigate(null, { tiles: [[5, 6]] }, 180)
          ?? h.pushBoulderSteps('up', 1, 'sc_r8_4')
          ?? h.pushBoulderSteps('left', 1, 'sc_r8_5')
          ?? h.pushBoulderSteps('up', 1, 'sc_r8_6')
          ?? h.navigate(null, { tiles: [[5, 5]] }, 180)
          ?? h.pushBoulderSteps('right', 1, 'sc_r8_7')
          ?? h.pushBoulderSteps('up', 1, 'sc_r8_8')
          ?? h.navigate(null, { tiles: [[4, 4]] }, 180)
          ?? h.pushBoulderSteps('right', 1, 'sc_r8_9');
        if (pErr) return pErr;
        return h.navigate(map.seafloorCavernRoom9, { tiles: [[5, 2]], door: true }, 240);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.seafloorCavernRoom9)')) {
      if (!await runStage('kyogre_awakened_b8', `(() => {
        const err = h.navigate(null, { tiles: [[17, 42]] }, 650);
        if (err && err !== 'unexpected_map_transition') return err;
        const post0 = h.resolve();
        if (post0) return post0;
        for (let k = 0; k < 40 && (h.snapshot().fieldLocked || !h.flag('kyogreEscapedSeafloorCavern') || h.at(map.seafloorCavernRoom9) || h.snapshot().route128State < 2); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return (h.flag('kyogreEscapedSeafloorCavern') && h.at(map.route128) && h.snapshot().route128State >= 2)
          ? null : 'kyogre_scene_unverified_r128=' + h.snapshot().route128State + '_at=' + h.snapshot().mapGroup + ',' + h.snapshot().mapNum + '@' + h.snapshot().x + ',' + h.snapshot().y;
      })()`, { save: true })) return;
    }
  }

  // 3. Route 128 -> Route 127 -> Route 126 -> Dive -> Sootopolis -> Cave of Origin (Wallace).
  if (await campaign('h.flag("kyogreEscapedSeafloorCavern") && !h.flag("wallaceGoesToSkyPillar")')) {
    if (await campaign('h.at(map.route128)')) {
      if (!await runStage('route_127_to_sooto_b8', `(() => {
        for (let k = 0; k < 20 && (h.snapshot().fieldLocked || h.snapshot().route128State === 1); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        const s0 = h.snapshot();
        // The north shore leads into an enclosed pool. Launch from the outer shore.
        return (s0.surfing ? null : (h.navigate(null, { tiles: [[38, 23]] }, 180) ?? h.startSurf('down')))
          ?? h.navigate(map.route127, { edge: 'up', allowSurf: true }, 900);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.route127)')) {
      if (!await runStage('route_126_to_sooto_b8', 'h.navigate(map.route126, { edge: "left", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route126)')) {
      if (!await runStage('dive_route_126_b8', `(() => {
        const err = h.navigate(null, { tiles: [[45, 68], [46, 68], [44, 68], [45, 69]], allowSurf: true }, 900)
          ?? h.useDive();
        if (err && err.startsWith('no_path_found')) {
          return h.navigate(null, { deepWater: true, allowSurf: true }, 900) ?? h.useDive();
        }
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterRoute126)')) {
      if (!await runStage('underwater_sootopolis_b8',
        'h.navigate(map.underwaterSootopolis, { tiles: [[45, 65]], door: true }, 650)', { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterSootopolis)')) {
      if (!await runStage('sootopolis_crisis_b8', `(() => {
        const err = h.navigate(null, { tiles: [[9, 6], [10, 6], [9, 5], [10, 5]] }, 180) ?? h.useDive();
        if (err) return err;
        for (let k = 0; k < 20 && (h.snapshot().fieldLocked || h.snapshot().sootopolisCityState < 2); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return h.at(map.sootopolis) && h.snapshot().sootopolisCityState >= 2 ? null : 'sootopolis_crisis_unverified';
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.sootopolis)')) {
      if (!await runStage('sootopolis_steven_b8', `(() => {
        if (!h.flag('stevenGuidesToCaveOfOrigin')) {
          const sErr = h.navigate(null, { tiles: [[22, 36], [21, 36], [20, 37]], allowSurf: true }, 450)
            ?? h.interact(20, 36)
            ?? h.resolve();
          if (sErr) return sErr;
          for (let k = 0; k < 20 && (h.snapshot().fieldLocked || h.at(map.sootopolis)); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const p = h.resolve();
            if (p) return p;
          }
          if (h.at(map.caveOfOriginEntrance)) return null;
        }
        return h.navigate(map.caveOfOriginEntrance, { tiles: [[31, 16]], door: true }, 450);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.caveOfOriginEntrance)')) {
      if (!await runStage('cave_of_origin_1f_b8', 'h.navigate(map.caveOfOrigin1F, { tiles: [[9, 5]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.caveOfOrigin1F)')) {
      if (!await runStage('cave_of_origin_b1f_b8', 'h.navigate(map.caveOfOriginB1F, { tiles: [[14, 5]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.caveOfOriginB1F)')) {
      if (!await runStage('cave_of_origin_wallace_b8', 'h.answerWallaceAtCaveOfOrigin()', { save: true })) return;
    }
  }

  // 4. Exit Cave of Origin -> heal at Sootopolis -> surf to Sky Pillar -> awaken Rayquaza.
  if (await campaign('h.flag("wallaceGoesToSkyPillar") && h.snapshot().skyPillarState < 1')) {
    if (await campaign('h.at(map.caveOfOriginB1F)')) {
      if (!await runStage('coo_exit_b1f_b8', 'h.navigate(map.caveOfOrigin1F, { tiles: [[9, 3]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.caveOfOrigin1F)')) {
      if (!await runStage('coo_exit_1f_b8', 'h.navigate(map.caveOfOriginEntrance, { tiles: [[11, 17]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.caveOfOriginEntrance)')) {
      if (!await runStage('coo_exit_ent_b8', 'h.navigate(map.sootopolis, { tiles: [[9, 20]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.sootopolis)')) {
      if (!await runStage('sooto_exit_to_r126_b8', `(() => {
        // Go to Sootopolis Center if hurt, otherwise dive straight south.
        if (h.party().hp < Math.ceil(h.party().maxHP * 0.9) || h.inspectParty().some((m) => m.hp === 0)) {
          const goCenter = h.navigate(null, { tiles: [[22, 37]] }, 320) ?? h.startSurf('down')
            ?? h.navigate(null, { tiles: [[40, 38]], allowSurf: true }, 650)
            ?? h.healAtCenter(map.sootopolisCenter, [[43, 31]], map.sootopolis, [[7, 8], [6, 8]], true);
          if (goCenter && !goCenter.startsWith('no_path_found')) return goCenter;
        }
        const s0 = h.snapshot();
        return (s0.surfing ? null : (h.navigate(null, { tiles: [[22, 37], [40, 38]] }, 450) ?? h.startSurf(h.snapshot().x === 40 ? 'left' : 'down')))
          ?? h.navigate(null, { deepWater: true, allowSurf: true }, 650)
          ?? h.useDive();
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterSootopolis)')) {
      if (!await runStage('uw_sooto_exit_b8', 'h.navigate(map.underwaterRoute126, { tiles: [[9, 8], [10, 8]], door: true }, 240)', { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterRoute126)')) {
      if (!await runStage('surface_r126_b8',
        'h.navigate(null, { surfaceSpot: true }, 240) ?? h.useDive()', { capture: false })) return;
    }
    if (await campaign('h.at(map.route126)')) {
      if (!await runStage('r127_to_sky_b8', 'h.navigate(map.route127, { edge: "right", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route127)')) {
      if (!await runStage('r128_to_sky_b8', 'h.navigate(map.route128, { edge: "down", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route128)')) {
      if (!await runStage('r129_to_sky_b8', 'h.navigate(map.route129, { edge: "down", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route129)')) {
      if (!await runStage('r130_to_sky_b8', 'h.navigate(map.route130, { edge: "left", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route130)')) {
      if (!await runStage('r131_to_sky_b8', 'h.navigate(map.route131, { edge: "left", allowSurf: true }, 900)', { capture: false })) return;
    }
    if (await campaign('h.at(map.route131)')) {
      if (!await runStage('sky_pillar_entrance_b8', `(() => {
        const land = h.snapshot().surfing
          ? h.navigate(null, { tiles: [[36, 8]], allowSurf: true }, 900)
          : null;
        return land ?? h.navigate(map.skyPillarEntrance, { tiles: [[36, 6]], door: true }, 320);
      })()`, { save: true })) return;
    }
    if (await campaign('h.at(map.skyPillarEntrance)')) {
      if (!await runStage('sky_pillar_outside_b8', 'h.navigate(map.skyPillarOutside, { tiles: [[14, 4]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillarOutside)')) {
      if (!await runStage('sky_pillar_1f_b8', `(() => {
        const pre = h.resolve();
        if (pre) return pre;
        for (let k = 0; k < 20 && (h.snapshot().fieldLocked || h.snapshot().sootopolisCityState < 4); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return h.navigate(map.skyPillar1F, { tiles: [[14, 5]], door: true }, 320);
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillar1F)')) {
      if (!await runStage('sky_pillar_2f_b8', 'h.navigate(map.skyPillar2F, { tiles: [[10, 1]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillar2F)')) {
      if (!await runStage('sky_pillar_3f_b8', 'h.navigate(map.skyPillar3F, { tiles: [[3, 1]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillar3F)')) {
      if (!await runStage('sky_pillar_4f_b8', 'h.navigate(map.skyPillar4F, { tiles: [[11, 1], [7, 1]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillar4F)')) {
      if (!await runStage('sky_pillar_drop_b8', 'h.navigate(map.skyPillar3F, { tiles: [[6, 4]] }, 320)', { capture: false })) return;
      if (!await runStage('sky_pillar_inner_stairs_b8', 'h.navigate(map.skyPillar4F, { tiles: [[7, 1]], door: true }, 320)', { capture: false })) return;
      if (!await runStage('sky_pillar_5f_b8', 'h.navigate(map.skyPillar5F, { tiles: [[3, 1]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillar5F)')) {
      if (!await runStage('sky_pillar_top_b8', 'h.navigate(map.skyPillarTop, { tiles: [[10, 1]], door: true }, 320)', { capture: false })) return;
    }
    if (await campaign('h.at(map.skyPillarTop)')) {
      if (!await runStage('rayquaza_awakened_b8', `(() => {
        const err = h.navigate(null, { tiles: [[14, 9]] }, 320) ?? h.resolve();
        if (err) return err;
        for (let k = 0; k < 24 && (h.snapshot().fieldLocked || h.snapshot().skyPillarState < 1 || h.snapshot().sootopolisCityState < 5); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return (h.snapshot().skyPillarState >= 1 && h.snapshot().sootopolisCityState >= 5)
          ? null : 'rayquaza_awakened_unverified';
      })()`, { save: true })) return;
    }
  }

  // 5. Return from Sky Pillar -> Sootopolis (Rayquaza calms legendaries) -> Archie/Maxie -> Wallace (HM07) -> Sootopolis Gym -> Rain Badge!
  if (await campaign('h.snapshot().skyPillarState === 1 && !h.flag("badge8")')) {
    if (!await surfToRoute126FromSkyPillar('calm')) return;
    if (await campaign('h.at(map.route126)')) {
      if (!await runStage('dive_r126_calm_b8', `(() => {
        const err = h.navigate(null, { tiles: [[45, 68], [46, 68], [44, 68], [45, 69]], allowSurf: true }, 900)
          ?? h.useDive();
        if (err && err.startsWith('no_path_found')) {
          return h.navigate(null, { deepWater: true, allowSurf: true }, 900) ?? h.useDive();
        }
        return err;
      })()`, { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterRoute126)')) {
      if (!await runStage('uw_sooto_calm_b8', 'h.navigate(map.underwaterSootopolis, { tiles: [[45, 65]], door: true }, 650)', { capture: false })) return;
    }
    if (await campaign('h.at(map.underwaterSootopolis)')) {
      if (!await runStage('sootopolis_calmed_b8', `(() => {
        const err = h.navigate(null, { tiles: [[9, 6], [10, 6], [9, 5], [10, 5]] }, 180) ?? h.useDive();
        if (err) return err;
        for (let k = 0; k < 28 && (h.snapshot().fieldLocked || h.snapshot().skyPillarState < 2); k++) {
          window.__EMERALD_WASM__.runFrames(30);
          const p = h.resolve();
          if (p) return p;
        }
        return (h.at(map.sootopolis) && h.snapshot().skyPillarState >= 2) ? null : 'rayquaza_sootopolis_scene_unverified';
      })()`, { save: true })) return;
    }
  }
  if (await campaign('h.at(map.sootopolis) && h.snapshot().skyPillarState >= 2 && !h.flag("receivedHmWaterfall")')) {
    if (!await runStage('sootopolis_waterfall_b8', `(() => {
      if (!h.flag('sootopolisArchieMaxieLeave')) {
        const goLand = h.navigate(null, { tiles: [[31, 36], [32, 36], [33, 36]], allowSurf: true }, 450);
        if (goLand) return goLand;
        if (!h.flag('metMaxieSootopolis')) {
          const mErr = h.interact(33, 35) ?? h.resolve();
          if (mErr) return mErr;
        }
        if (!h.flag('metArchieSootopolis')) {
          const aErr = h.interact(34, 35) ?? h.resolve();
          if (aErr) return aErr;
        }
        for (let k = 0; k < 16 && (h.snapshot().fieldLocked || !h.flag('sootopolisArchieMaxieLeave')); k++) {
          window.__EMERALD_WASM__.runFrames(24);
          const p = h.resolve();
          if (p) return p;
        }
        if (!h.flag('sootopolisArchieMaxieLeave')) return 'maxie_archie_leave_unverified';
      }
      const wErr = h.interact(31, 33) ?? h.resolve();
      if (wErr) return wErr;
      for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('receivedHmWaterfall')); k++) {
        window.__EMERALD_WASM__.runFrames(24);
        const p = h.resolve();
        if (p) return p;
      }
      return h.flag('receivedHmWaterfall') ? null : 'hm_waterfall_unverified';
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.sootopolis) && h.flag("receivedHmWaterfall") && !h.flag("badge8")')) {
    if (!await runStage('sootopolis_gym_b8',
      'h.navigate(map.sootopolisGym1F, { tiles: [[31, 32]], door: true }, 240)', { save: true })) return;
  }
  if (await campaign('(h.at(map.sootopolisGym1F) || h.at(map.sootopolisGymB1F)) && !h.flag("badge8")')) {
    await runStage('rain_badge', `(() => {
      if (h.flag('badge8')) return null;
      for (let attempt = 0; attempt < 6; attempt++) {
        if (h.at(map.sootopolisGymB1F)) {
          const exErr = h.navigate(map.sootopolisGym1F, { tiles: [[11, 22]], door: true }, 320);
          if (exErr) {
            if (exErr !== 'battle_lost' || attempt === 5) return exErr;
            const retry = h.recoverAfterLoss(map.sootopolisCenter, map.sootopolis)
              ?? h.navigate(null, { tiles: [[40, 38]] }, 180)
              ?? h.startSurf('left')
              ?? h.navigate(null, { tiles: [[31, 36], [32, 36]], allowSurf: true }, 450)
              ?? h.navigate(map.sootopolisGym1F, { tiles: [[31, 32]], door: true }, 240);
            if (retry) return retry;
            continue;
          }
        }
        const pErr = h.solveSootopolisGymIce();
        if (pErr) {
          if (pErr.includes('_fell_to_b1f')) continue;
          return pErr;
        }
        const fight = h.interact(8, 2);
        if (!fight) {
          for (let k = 0; k < 12 && (h.snapshot().fieldLocked || !h.flag('juanMatchCall')); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
          if (!h.flag('badge8')) return 'juan_victory_unverified';
          if (!h.flag('defeatedSootopolisGym')) return 'sootopolis_gym_flag_unverified';
          if (!h.flag('receivedTmWaterPulse')) return 'tm_water_pulse_unverified';
          if (h.snapshot().sootopolisCityState !== 6) return 'sootopolis_state_not_6:' + h.snapshot().sootopolisCityState;
          return null;
        }
        if (fight !== 'battle_lost' || attempt === 5) return fight;
        const retry = h.recoverAfterLoss(map.sootopolisCenter, map.sootopolis)
          ?? h.navigate(null, { tiles: [[40, 38]] }, 180)
          ?? h.startSurf('left')
          ?? h.navigate(null, { tiles: [[31, 36], [32, 36], [33, 36]], allowSurf: true }, 450)
          ?? h.navigate(map.sootopolisGym1F, { tiles: [[31, 32]], door: true }, 240);
        if (retry) return retry;
      }
    })()`, { save: true });
  }
}

async function runAfterRainBadge() {
  const probe = await campaign('h.inspectLeagueState()');
  fs.writeFileSync(path.join(SHOT_DIR, 'league_probe.json'), JSON.stringify(probe, null, 2));
  await checkpoint('rain_badge_reload', false);
  summary.probe = probe;
  if (!Array.from({ length: 8 }, (_, i) => probe.snapshot.flags['badge' + (i + 1)]).every(Boolean)) {
    summary.blockers.push({ stage: 'rain_badge_reload', reason: 'missing_badges' });
    return;
  }
  if (PROBE || summary.blockers.length) return;
  if (SUPPLIES) {
    const reason = await campaign(`(() => {
      if (!h.at(map.pokemonLeague1F)) return 'expected_league_lobby';
      const err = h.navigate(null,{tiles:[[16,4]]});
      if (err) return err;
      h.tap('up',2,12);
      h.tap('a',2,180);
      h.tap('a',2,130);
      h.tap('a',2,130);
      for(let i=0;i<3;i++) h.tap('down',2,20);
      h.tap('a',2,180);
      h.tap('a',2,100);
      for(let i=0;i<4;i++) h.tap('up',2,20);
      h.tap('a',2,200);
      h.tap('a',2,180);
      h.tap('a',2,120);
      return h.hasItem(19,5) ? null : 'purchase_failed';
    })()`);
    writeShots(await campaign("h.capture('store')"));
    if(reason) {summary.blockers.push({stage:'store',reason});return;}
    await campaign("Array.from({length:14},()=>h.tap('b',2,40))");
    await checkpoint('stocked',true);
    return;
  }
  if (FINALS) {
    const cleared = new Set();
    const start = ['hall1','hall2','hall3','hall4'].findIndex(key =>
      MAP[key][0] === probe.snapshot.mapGroup && MAP[key][1] === probe.snapshot.mapNum) + 1;
    {
      const error = start ? null : await campaign(`(() => {
        if(!h.at(map.pokemonLeague1F)) return 'expected_league_lobby';
        return h.navigate(null,{tiles:[[3,4]]}) ?? (() => {
          h.tap('up',2,10);
          h.tap('a',2,16);
          return h.resolve() ?? (h.party().hp === h.party().maxHP ? null : 'lobby_heal_failed');
        })() ?? (h.flag('enteredEliteFour') ? null : h.interact(9,2))
          ?? h.navigate(map.hall5,{tiles:[[9,1],[10,1]],door:true});
      })()`);
      if (error) {summary.blockers.push({stage:'lobby',reason:error});return;}
      let loss = false;
      for (const [index, room] of ['sidneysRoom','phoebesRoom','glaciasRoom','drakesRoom','championsRoom'].entries()) {
        if (index < start) continue;
        const reason = await campaign(`(() => {
          const heal = h.restoreLead();
          if (heal) return heal;
          const enter = h.navigate(map.${room},{tiles:[[5,2]],door:true});
          if(enter || ${index} === 4) return enter;
          return h.interact(6,5) ?? h.navigate(map.hall${index + 1},{tiles:[[6,2]],door:true});
        })()`);
        console.error('League', room, reason ?? 'passed', await campaign('h.party()'));
        if (index === 4 && await campaign("h.stats.battles.at(-1)?.outcome === 'won' && h.stats.battles.at(-1)?.mapGroup === 16 && h.stats.battles.at(-1)?.mapNum === 4")) {
          const before = await campaign('h.inspectLeagueState().saveCounter');
          for (let i=0;i<18;i++) {
            const state = await campaign(`(() => {
              for(let j=0;j<40;j++) h.tap('a',2,24);
              const s=h.inspectLeagueState();
              return [s.snapshot.mapNum,s.snapshot.flags.gameClear,s.saveCounter,s.hasHofRecords,s.cb2];
            })()`);
            console.error('Ending',i,state);
            if (i%3 === 0) writeShots(await campaign("h.capture('ending_" + i + "')"));
            if (state[1] && state[2] > before && !summary.ending) {
              const data = await campaign(`(() => {
                let data = '';
                for (const byte of window.__EMERALD_WASM__.getFlashBytes()) data+=String.fromCharCode(byte);
                return btoa(data);
              })()`);
              const bytes = Buffer.from(data,'base64');
              if (bytes.length !== 131072 || ![28,29].every(i => bytes.readUInt32LE(i*4096+0xff8) === 0x08012025)) {
                throw new Error('missing Hall of Fame sectors');
              }
              fs.writeFileSync(path.join(SHOT_DIR,'ending.sav'),bytes);
              summary.ending = {before,saveCounter:state[2]};
            }
          }
          if (!summary.ending) throw new Error('missing automatic completion save');
          return;
        }
        if (reason === 'battle_lost') {loss = true; break;}
        if (reason) {writeShots(await campaign("h.capture('halt')"));summary.blockers.push({stage:room,reason});return;}
        if (index === 3 || (index < 4 && !cleared.has(room))) {
          await checkpoint('after_' + room, true);
          if (summary.blockers.length) return;
          cleared.add(room);
        }
      }
      if (!loss) return;
      if (!await runStage('lobby_retry', 'h.recoverAfterLoss(map.pokemonLeague1F,map.everGrande) ?? h.navigate(map.pokemonLeague1F,{tiles:[[18,5]],door:true})', {save:true})) return;
      if (summary.blockers.length) return;
    }
    summary.blockers.push({stage:'league',reason:'attempt_limit'});
    return;
  }
  if (CAVE) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await crossVictoryRoad();
      if (summary.blockers.at(-1)?.reason !== 'battle_lost' || attempt === 4) return;
      const loss = summary.blockers.pop();
      console.error('Retry after loss at ' + loss.stage);
      if (!await runStage('road_return', `(() => h.recoverAfterLoss(map.everGrandeCenter,map.everGrande)
        ?? h.navigate(map.victoryRoad1F,{tiles:[[18,41]],door:true},300))()`, {save:true})) return;
    }
    return;
  }
  async function crossVictoryRoad() {
    if (await campaign('h.at(map.victoryRoad1F) && h.snapshot().y >= 38')) {
      if (!await runStage('upper_bridge', 'h.navigate(map.victoryRoadB1F,{tiles:[[9,14]],door:true},650)', {save:true})) return;
    }
    if (await campaign('h.at(map.victoryRoadB1F) && h.snapshot().x < 16')) {
      if (!await runStage('lower_pool', `(() => h.navigate(null,{tiles:[[5,7]]})
        ?? h.activateStrengthFacing('left') ?? h.pushBoulderSteps('left',1,'west')
        ?? h.navigate(null,{tiles:[[8,10]]}) ?? h.pushBoulderSteps('right',1,'east')
        ?? h.interact(18,12) ?? h.navigate(map.victoryRoadB2F,{tiles:[[30,25]],door:true},550))()`, {save:true})) return;
    }
    if (await campaign('h.at(map.victoryRoadB2F)')) {

      if (!await runStage('pool_exit', `(() => h.navigate(null,{tiles:[[34,17]]},240)
        ?? h.startSurf('up') ?? h.navigate(null,{tiles:[[33,13]],allowSurf:true},300) ?? h.navigate(null,{tiles:[[6,6]]},450) ?? h.startSurf('right')
        ?? h.navigate(null,{tiles:[[8,10]],allowSurf:true},200)
        ?? (() => {h.tap('down',16,100);return h.resolve();})()
        ?? h.navigate(null,{tiles:[[19,13]],allowSurf:true},250)
        ?? h.navigate(map.victoryRoadB1F,{tiles:[[19,12]],door:true},100))()`, {save:true})) return;
    }
    if (await campaign('h.at(map.victoryRoadB1F) && h.snapshot().x >= 16')) {
      if (!await runStage('last_stairs', `(() => h.interact(20,25)
        ?? h.navigate(null,{tiles:[[19,26]]}) ?? h.activateStrengthFacing('right')
        ?? h.navigate(null,{tiles:[[20,25]]}) ?? h.pushBoulderSteps('down',1,'last')
        ?? h.interact(21,26)
        ?? h.navigate(map.victoryRoad1F,{tiles:[[20,21]],door:true},160))()`, {save:true})) return;
    }
    if (await campaign('h.at(map.victoryRoad1F)')) {
      if (!await runStage('summit', 'h.navigate(map.everGrande,{tiles:[[39,5]],door:true},800)', {save:true})) return;
    }
    if (await campaign('h.at(map.everGrande)')) {
      await runStage('league_lobby','h.navigate(map.pokemonLeague1F,{tiles:[[18,5]],door:true},300)',{save:true});
    }
    return;
  }
  if (ROAD) {
    if (await campaign('h.at(map.lilycoveMoveDeleter)')) {
      if (!await runStage('sea_return', `(() => h.navigate(map.lilycove,{tiles:[[3,7],[4,7]],door:true})
        ?? h.healAtCenter(map.lilycoveCenter, [[24,14]], map.lilycove, [[7,8],[6,8]], true)
        ?? h.navigate(null,{tiles:[[64,33]]},650) ?? h.startSurf('right')
        ?? h.navigate(map.route124,{edge:'right',allowSurf:true},520))()`)) return;
    }
    for (const [from, to, edge] of [['route124','route126','down'],['route126','route127','right'],
      ['route127','route128','down'],['route128','everGrande','right']]) {
      if (await campaign(`h.at(map.${from})`)) {
        if (!await runStage('road_' + to, `h.navigate(map.${to},{edge:"${edge}",allowSurf:true},900)`, {capture:false})) return;
      }
    }
    if (await campaign('h.at(map.everGrande)')) {
      if (!await runStage('falls_base', 'h.navigate(null,{tiles:[[21,68]],allowSurf:true},600)', {save:true})) return;
      if (!await runStage('falls_climb', `(() => {
        if (h.snapshot().facing !== 2) h.tap('up',1,8);
        for(let i=0;i<60 && h.snapshot().y>=60;i++) h.tap('a',2,22);
        if(h.snapshot().y>=60) return 'waterfall_failed_' + h.snapshot().facing;
        return h.resolve() ?? h.navigate(null,{tiles:[[21,55]],allowSurf:true},150);
      })()`)) return;
      await runStage('road_entry', `(() => h.healAtCenter(map.everGrandeCenter,[[27,48]],map.everGrande,[[7,8],[6,8]],true)
        ?? h.navigate(map.victoryRoad1F,{tiles:[[18,41]],door:true},300))()`, {save:true});
    }
    return;
  }
  if (TRAVEL) {
    if (await campaign('h.at(map.sootopolis)')) {
      if (!await runStage('outer_sea', `(() => h.navigate(null, {tiles:[[31,36]]}, 120)
        ?? h.startSurf('down')
        ?? h.navigate(null, {tiles:[[29,53]],allowSurf:true}, 350)
        ?? h.useDive()
        ?? h.navigate(map.underwaterRoute126, {tiles:[[9,8],[10,8]],door:true}, 240)
        ?? h.navigate(null, {surfaceSpot:true}, 240)
        ?? h.useDive())()`)) return;
      if (!await runStage('north_channel', 'h.navigate(map.route124,{edge:"up",allowSurf:true},900)')) return;
      if (!await runStage('west_channel', 'h.navigate(map.lilycove,{edge:"left",allowSurf:true},900)')) return;
      if (!await runStage('lilycove_shore', 'h.navigate(null,{tiles:[[64,33]],allowSurf:true},520)', {save:true})) return;
    }
    if (await campaign('h.at(map.lilycove)')) {
      if (!await runStage('move_deleter', 'h.navigate(map.lilycoveMoveDeleter,{tiles:[[36,6]],door:true},900)', {save:true})) return;
    }
    if (await campaign('h.at(map.lilycoveMoveDeleter)')) {
      await runStage('waterfall_ready', 'h.prepareWaterfall()', { save: true });
    }
    return;
  }
  if (!await campaign('h.at(map.sootopolisGym1F)')) {
    summary.blockers.push({ stage: 'gym_exit', reason: 'expected_eighth_gym_save' });
    return;
  }
  if (!await runStage('gym_ice_descent',
    'h.navigate(map.sootopolisGymB1F, { tiles: [[8, 6]] }, 100)')) return;
  if (!await runStage('gym_return_stairs',
    'h.navigate(map.sootopolisGym1F, { tiles: [[11, 22]], door: true }, 320)')) return;
  await runStage('gym_exit',
    'h.navigate(map.sootopolis, { tiles: [[8, 25], [9, 25]], door: true }, 100)', { save: true });
}

async function runCampaign(events, resuming = false) {
  if (LEAGUE) {
    if (!await resumeFromSave()) return;
    await runAfterRainBadge();
    return;
  }
  if (EIGHT_BADGES) {
    if (!await resumeFromSave()) return;
    await runAfterMindBadge();
    return;
  }
  if (SEVEN_BADGES) {
    if (!await resumeFromSave()) return;
    await runAfterFeatherBadge();
    return;
  }
  if (SIX_BADGES) {
    if (!await resumeFromSave()) return;
    await runAfterBalanceBadge();
    return;
  }
  if (FIVE_BADGES) {
    if (!await resumeFromSave()) return;
    await runAfterLavaridge();
    return;
  }
  if (FOUR_BADGES) {
    if (!await resumeFromSave()) return;
    await runAfterMauville();
    return;
  }
  if (resuming) {
    if (!await resumeFromSave()) return;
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
    if (!await campaign('h.flag("badge1")')) {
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
  if (await campaign('h.at(map.rustboroGym)')) {
    const clearedGym = await runStage('rustboro_gym_roxanne', `(() => {
      if (h.flag('badge1')) return null;
      const healIfLow = () => {
        const p = h.party();
        const waterIdx = p.moves.indexOf(55);
        const lowPp = waterIdx >= 0 && p.pp[waterIdx] <= 2;
        if (!lowPp && p.hp === p.maxHP) return null;
        return h.navigate(map.rustboro, { tiles: [[5, 19], [6, 19]], door: true })
          ?? h.healRustboro(lowPp)
          ?? h.navigate(map.rustboroGym, { tiles: [[27, 19]], door: true });
      };
      // Step up center aisle clearing Josh (5,13) first for EXP, then heal if low before Roxanne (5,2).
      const step1 = h.navigate(null, { tiles: [[5, 14], [4, 13], [6, 13]] }) ?? h.resolve();
      if (step1) return step1;
      const h1 = healIfLow();
      if (h1) return h1;
      const step2 = h.navigate(null, { tiles: [[5, 4], [4, 3], [6, 3]] }) ?? h.resolve();
      if (step2) return step2;
      const h2 = healIfLow();
      if (h2) return h2;
      return h.challengeLeader(5, 2, 'badge1', map.rustboroCenter, map.rustboro, map.rustboroGym, [27, 19]);
    })()`, { save: true, optional: true });
    if (clearedGym && await campaign('h.at(map.rustboroGym)')) {
      await runStage('rustboro_gym_exit', 'h.navigate(map.rustboro, { tiles: [[5, 19], [6, 19]], door: true })', { capture: false, optional: true });
    }
  }
  if (await campaign('h.at(map.rustboro) && h.flag("badge1") && !h.flag("receivedPokenav")')) {
    await runStage('rustboro_heal_post_badge', 'h.healRustboro(true)', { capture: false, optional: true });
    if (await campaign('h.snapshot().rustboroCityState < 2')) {
      await runStage('rustboro_stolen_goods', 'h.navigate(null, { tiles: [[23, 21], [23, 22]] }) ?? h.resolve()', { capture: false, optional: true });
    }
    if (await campaign('h.snapshot().rustboroCityState === 2')) {
      await runStage('rustboro_devon_employee', 'h.navigate(null, { tiles: [[29, 10], [30, 9]] }) ?? h.resolve()', { capture: false, optional: true });
    }
    if (await campaign('h.snapshot().rustboroCityState >= 3 && !h.flag("recoveredDevonGoods")')) {
      await runStage('route_116', 'h.navigate(map.route116, { edge: "right" })', { save: true, optional: true });
    }
  }
  if (await campaign('h.at(map.route116) && !h.flag("recoveredDevonGoods")')) {
    await runStage('route_116_check', 'null', { capture: true, save: false, optional: true });
    await runStage('rusturf_tunnel', `h.navigateRoute116ToTunnel()
      ?? (() => {
        window.__EMERALD_WASM__.runFrames(60);
        return h.navigate(null, { tiles: [[4, 8], [4, 7]] });
      })()`, { save: true, optional: true });
  }
  if (await campaign('h.at(map.rusturfTunnel)')) {
    await runStage('rusturf_tunnel_grunt', `(() => {
      if (h.flag('recoveredDevonGoods')) return null;
      const err = h.navigate(null, { tiles: [[9, 4], [9, 5]] }) ?? h.resolve()
        ?? h.interact(14, 5)
        ?? h.resolve();
      if (err && !h.flag('recoveredDevonGoods')) {
        const err2 = h.interact(13, 5) ?? h.resolve();
        if (err2 && !h.flag('recoveredDevonGoods')) return err2;
      }
      return h.flag('recoveredDevonGoods') ? null : 'devon_goods_unverified';
    })()`, { save: true, optional: true });
    await runStage('rusturf_tunnel_exit', 'h.navigate(map.route116, { tiles: [[4, 10]], door: true })', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.route116) && h.flag("recoveredDevonGoods")')) {
    await runStage('return_rustboro_goods', 'h.navigate(map.rustboro, { edge: "left" })', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.rustboro) && h.flag("recoveredDevonGoods") && !h.flag("returnedDevonGoods")')) {
    await runStage('rustboro_return_goods', 'h.navigate(map.devonCorp3F, { tiles: [[29, 10], [30, 9]] }) ?? (h.flag("returnedDevonGoods") ? null : "goods_not_returned")', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.devonCorp3F)')) {
    await runStage('devon_corp_3f', 'h.resolve()', { save: true, optional: true });
    await runStage('devon_corp_3f_exit', 'h.navigate(map.devonCorp2F, { tiles: [[2, 1]], door: true })', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.devonCorp2F)')) {
    await runStage('devon_corp_2f_exit', 'h.navigate(map.devonCorp1F, { tiles: [[14, 1]], door: true })', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.devonCorp1F)')) {
    await runStage('devon_corp_1f_exit', 'h.navigate(map.rustboro, { tiles: [[5, 8], [6, 8]], door: true })', { capture: false, optional: true });
  }
  if (await campaign('h.at(map.rustboro) && h.flag("receivedPokenav")')) {
    await runStage('rustboro_pokenav_ready', 'h.resolve() ?? (h.snapshot().rustboroCityState >= 7 ? null : "tutorial_incomplete")', { save: true, optional: true });
  }
  if (await campaign('h.at(map.rustboro) && h.flag("receivedPokenav") && h.snapshot().rustboroCityState >= 7')) {
    if (await runStage('route_104_for_briney', 'h.navigate(map.route104, { edge: "down" })', { capture: false, optional: true })) {
      await runStage('briney_house', `h.navigate(map.woods, { tiles: [[10, 30], [11, 30]], door: true })
        ?? h.navigate(map.route104, { tiles: [[16, 38], [17, 38]], door: true })
        ?? h.navigate(map.brineyHouse, { tiles: [[17, 50]], door: true })`, { save: true, optional: true });
    }
  }
  if (await campaign('h.at(map.brineyHouse)')) {
    await runStage('sail_to_dewford', 'h.boardFerry()', { save: true, optional: true });
  }
  if (await campaign('h.at(map.dewford) && !h.flag("deliveredLetter")')) {
    await runStage('route_106', 'h.navigate(map.route106, { edge: "up" })', { save: false, optional: true });
  }
  if (await campaign('h.at(map.route106) && !h.flag("deliveredLetter")')) {
    await runStage('granite_cave_1f', 'h.navigate(map.graniteCave1F, { tiles: [[48, 16]], door: true })', { save: true, optional: true });
  }
  if (await campaign('h.at(map.graniteCave1F) && !h.flag("deliveredLetter") && h.snapshot().y > 5')) {
    if (!await runStage('granite_cave_b1f', 'h.navigate(map.graniteCaveB1F, { tiles: [[17, 11]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.graniteCaveB1F) && h.snapshot().y > 15')) {
    if (!await runStage('granite_cave_b2f', 'h.navigate(map.graniteCaveB2F, { tiles: [[28, 21]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.graniteCaveB2F)')) {
    if (!await runStage('granite_cave_upper_ladder', 'h.navigate(map.graniteCaveB1F, { tiles: [[29, 13]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.graniteCaveB1F)')) {
    if (!await runStage('granite_cave_upper_floor', 'h.navigate(map.graniteCave1F, { tiles: [[25, 13]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.graniteCave1F) && !h.flag("deliveredLetter")')) {
    if (!await runStage('steven_room', 'h.navigate(map.stevenRoom, { tiles: [[5, 10]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.stevenRoom) && !h.flag("deliveredLetter")')) {
    await runStage('letter_delivered', 'h.interact(7, 8) ?? (h.flag("deliveredLetter") ? null : "letter_not_delivered")', { save: true });
  }
  if (!await campaign('h.flag("deliveredLetter")')) return;
  if (await campaign('h.at(map.stevenRoom)')) {
    if (!await runStage('cave_return', 'h.navigate(map.graniteCave1F, { tiles: [[7, 3]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.graniteCave1F)')) {
    if (await campaign('h.party().level < h.gymTargetLevel')) {
      if (!await runStage('cave_training', 'h.trainInCave()', { save: true })) return;
    }
    if (!await runStage('cave_exit', 'h.navigate(map.route106, { tiles: [[37, 12]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.route106)')) {
    if (!await runStage('dewford_return', 'h.navigate(map.dewford, { edge: "down" })', { save: true })) return;
  }
  if (await campaign('h.at(map.dewford) && !h.flag("badge2")')) {
    if (!await runStage('dewford_gym', `h.healAtCenter(map.dewfordCenter, [[2, 10]], map.dewford, [[7, 8], [6, 8]], true)
      ?? h.navigate(map.dewfordGym, { tiles: [[8, 17]], door: true })`, { save: true })) return;
  }
  if (await campaign('h.at(map.dewfordGym)')) {
    await runStage('knuckle_badge', `(() => {
      if (h.flag('badge2')) return null;
      const err = h.navigate(null, { tiles: [[4, 4]] });
      if (err) return err;
      if (h.party().hp < h.party().maxHP) {
        const heal = h.navigate(map.dewford, { tiles: [[5, 27], [6, 27]], door: true })
          ?? h.healAtCenter(map.dewfordCenter, [[2, 10]], map.dewford, [[7, 8], [6, 8]], true)
          ?? h.navigate(map.dewfordGym, { tiles: [[8, 17]], door: true });
        if (heal) return heal;
      }
      return h.challengeLeader(4, 3, 'badge2', map.dewfordCenter, map.dewford, map.dewfordGym, [8, 17]);
    })()`, { save: true });
  }
  if (!TWO_BADGES && await campaign('h.flag("badge2")')) await runAfterDewford();
}

async function runAfterDewford() {
  if (!await runStage('dewford_departure', `h.navigate(map.dewford, { tiles: [[5, 27], [6, 27]], door: true })
    ?? h.healAtCenter(map.dewfordCenter, [[2, 10]], map.dewford, [[7, 8], [6, 8]], true)`, { capture: false })) return;
  if (!await runStage('slateport_ferry', 'h.sailToSlateport()')) return;
  if (!await runStage('slateport_city', 'h.navigate(map.slateport, { edge: "up" })')) return;
  if (!await runStage('sterns_shipyard', `h.navigate(map.shipyard, { tiles: [[26, 38]], door: true })
    ?? h.interact(5, 5) ?? (h.flag('dockRedirect') ? null : 'dock_dialogue_unverified')`)) return;
  if (!await runStage('oceanic_museum', `h.navigate(map.slateport, { tiles: [[2, 14], [3, 14]], door: true })
    ?? h.navigate(map.museum1F, { tiles: [[30, 26], [31, 26]], door: true })
    ?? h.navigate(map.museum2F, { tiles: [[6, 1]], door: true })`)) return;
  if (!await runStage('devon_goods_delivered', `h.interact(13, 6)
    ?? (h.flag('deliveredGoods') ? null : 'devon_goods_delivery_unverified')`, { save: true })) return;
  if (!await runStage('route_110', `h.navigate(map.museum1F, { tiles: [[6, 1]], door: true })
    ?? h.navigate(map.slateport, { tiles: [[9, 8], [10, 8]], door: true })
    ?? h.healAtCenter(map.slateportCenter, [[19, 19]], map.slateport, [[7, 8], [6, 8]], true)
    ?? h.navigate(map.route110, { edge: 'up' })`)) return;
  if (!await runStage('mauville_city', `(() => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const err = h.navigate(map.mauville, { edge: 'up' }, 450);
      if (!err) return null;
      if (err !== 'battle_lost' || attempt === 3) return err;
      const retry = h.recoverAfterLoss(map.slateportCenter, map.slateport)
        ?? h.navigate(map.route110, { edge: 'up' });
      if (retry) return retry;
    }
  })()`)) return;
  if (!await runStage('mauville_wally', `h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)
    ?? h.interact(8, 6) ?? (h.flag('defeatedWallyMauville') ? null : 'wally_victory_unverified')`, { capture: false })) return;
  if (!await runStage('mauville_gym', `h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)
    ?? h.navigate(map.mauvilleGym, { tiles: [[8, 5]], door: true })`)) return;
  await runStage('dynamo_badge', `(() => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const err = h.mauvilleGymPuzzle() ?? h.interact(5, 2);
      if (!err) return h.flag('badge3') ? null : 'wattson_victory_unverified';
      if (err !== 'battle_lost' || attempt === 3) return err;
      const retry = h.recoverAfterLoss(map.mauvilleCenter, map.mauville)
        ?? h.navigate(map.mauvilleGym, { tiles: [[8, 5]], door: true });
      if (retry) return retry;
    }
  })()`, { save: true });
}

async function runAfterMauville() {
  if (await campaign('h.at(map.mauvilleGym)')) {
    if (!await runStage('mauville_gym_exit',
      'h.navigate(map.mauville, { tiles: [[4, 20], [5, 20]], door: true })', { capture: false })) return;
  }
  if (await campaign('h.at(map.mauville) && !h.flag("receivedRockSmash")')) {
    if (!await runStage('mauville_heal_start',
      'h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('rock_smash_house',
      'h.navigate(map.mauvilleHouse1, { tiles: [[32, 14]], door: true })', { capture: false })) return;
  }
  if (await campaign('h.at(map.mauvilleHouse1)')) {
    if (!await runStage('rock_smash_ready', `(() => {
      const got = h.flag('receivedRockSmash') ? null : h.interact(4, 4);
      if (got) return got;
      if (!h.flag('receivedRockSmash')) return 'rock_smash_hm_unverified';
      return h.teachRockSmash()
        ?? h.navigate(map.mauville, { tiles: [[3, 7], [4, 7]], door: true });
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.mauville) && h.flag("receivedRockSmash") && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('ensure_rock_smash_taught', 'h.teachRockSmash()', { capture: false })) return;
    if (!await runStage('route_111', 'h.navigate(map.route111, { edge: "up" })', { capture: false })) return;
  }
  if (await campaign('h.at(map.route111) && !h.flag("metArchieMeteorFalls") && h.snapshot().y > 50')) {
    if (!await runStage('route_111_rock_smash', `(() => {
      if (h.snapshot().y <= 100) return null;
      return h.interact(18, 101) ?? h.resolve();
    })()`, { capture: false })) return;
    if (!await runStage('route_112_south', 'h.navigate(map.route112, { edge: "left" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.route112) && !h.flag("metArchieMeteorFalls") && h.snapshot().y >= 20')) {
    if (!await runStage('fiery_path', 'h.navigate(map.fieryPath, { tiles: [[11, 36]], door: true }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.fieryPath) && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('route_112_north', 'h.navigate(map.route112, { tiles: [[26, 4]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route112) && !h.flag("metArchieMeteorFalls") && h.snapshot().y < 20')) {
    if (!await runStage('route_111_north', 'h.navigate(map.route111, { edge: "right" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.route111) && !h.flag("metArchieMeteorFalls") && h.snapshot().y <= 50')) {
    if (!await runStage('route_111_rest_stop', 'h.healAtOldLady()', { capture: false })) return;
    if (!await runStage('route_113',
      'h.navigate(null, { tiles: [[2, 9], [3, 9]] }, 320) ?? h.navigate(map.route113, { edge: "left" }, 320)',
      { save: true })) return;
  }
  if (await campaign('h.at(map.route113) && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('fallarbor_town', 'h.navigate(map.fallarbor, { edge: "left" }, 450)', { save: true })) return;
  }
  if (await campaign('h.at(map.fallarbor) && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('fallarbor_heal_pre_meteor',
      'h.healAtCenter(map.fallarborCenter, [[14, 7]], map.fallarbor, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('route_114', 'h.navigate(map.route114, { edge: "left" })', { capture: false })) return;
  }
  if (await campaign('h.at(map.route114) && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('meteor_falls', 'h.navigate(map.meteorFalls1F1R, { tiles: [[8, 63]], door: true }, 450)')) return;
  }
  if (await campaign('h.at(map.meteorFalls1F1R) && !h.flag("metArchieMeteorFalls")')) {
    if (!await runStage('meteor_falls_done', `h.navigate(null, { tiles: [[14, 18]] })
      ?? h.resolve() ?? (h.flag('metArchieMeteorFalls') ? null : 'meteor_falls_scene_unverified')`, { save: true })) return;
  }
  if (!await campaign('h.flag("metArchieMeteorFalls")')) return;
  if (await campaign('h.at(map.meteorFalls1F1R)')) {
    if (!await runStage('route_114_return', 'h.navigate(map.route114, { tiles: [[27, 18]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route114)')) {
    if (!await runStage('fallarbor_return', 'h.navigate(map.fallarbor, { edge: "right" }, 450)', { capture: false })) return;
  }
  if (await campaign('h.at(map.fallarbor)')) {
    if (!await runStage('fallarbor_heal_pre_chimney',
      'h.healAtCenter(map.fallarborCenter, [[14, 7]], map.fallarbor, [[7, 8], [6, 8]], true)',
      { capture: false })) return;
    if (!await runStage('route_113_return', 'h.navigate(map.route113, { edge: "right" })', { capture: false })) return;
  }
  if (await campaign('h.at(map.route113)')) {
    if (!await runStage('route_111_north_return', 'h.navigate(map.route111, { edge: "right" }, 450)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route111) && h.flag("metArchieMeteorFalls") && !h.flag("defeatedMaxieChimney")')) {
    if (!await runStage('route_112_north_return',
      'h.navigate(null, { tiles: [[2, 28], [3, 28]] }, 320) ?? h.navigate(map.route112, { edge: "left" })',
      { capture: false })) return;
  }
  if (await campaign('h.at(map.route112) && !h.flag("defeatedMaxieChimney") && h.snapshot().y < 20')) {
    if (!await runStage('fiery_path_return', 'h.navigate(map.fieryPath, { tiles: [[22, 10]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.fieryPath)')) {
    if (!await runStage('route_112_cable_approach', 'h.navigate(map.route112, { tiles: [[26, 36]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route112) && !h.flag("defeatedMaxieChimney") && h.snapshot().y >= 20')) {
    if (!await runStage('route_112_cable_station',
      'h.navigate(map.route112CableCar, { tiles: [[28, 27], [29, 27]], door: true }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route112CableCar)')) {
    if (!await runStage('mt_chimney_cable_station', 'h.rideCableCar(6, 6, map.mtChimneyCableCar)', { capture: false })) return;
  }
  if (await campaign('h.at(map.mtChimneyCableCar)')) {
    if (!await runStage('mt_chimney',
      'h.navigate(map.mtChimney, { tiles: [[6, 11], [7, 11]], door: true })', { save: true })) return;
  }
  if (await campaign('h.at(map.mtChimney) && !h.flag("defeatedMaxieChimney")')) {
    if (!await runStage('mt_chimney_maxie', `(() => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const up = h.navigate(null, { tiles: [[13, 17], [12, 16]] })
          ?? h.resolve()
          ?? h.navigate(null, { tiles: [[10, 11], [11, 11]] })
          ?? h.resolve();
        if (up) {
          if (up === 'battle_lost' && attempt < 2) {
            const retry = h.recoverAfterLoss(map.fallarborCenter, map.fallarbor)
              ?? h.returnFromFallarborToMtChimney();
            if (retry) return retry;
            continue;
          }
          return up;
        }
        const p = h.party();
        if (p.hp < Math.ceil(p.maxHP * 0.85) || p.pp[0] < 4) {
          const heal = h.healFromMtChimney();
          if (heal) return heal;
        }
        const fight = h.interact(13, 6);
        if (!fight) return h.flag('defeatedMaxieChimney') ? null : 'maxie_victory_unverified';
        if (fight !== 'battle_lost' || attempt === 2) return fight;
        const retry = h.recoverAfterLoss(map.fallarborCenter, map.fallarbor)
          ?? h.returnFromFallarborToMtChimney();
        if (retry) return retry;
      }
    })()`, { save: true })) return;
  }
  if (!await campaign('h.flag("defeatedMaxieChimney")')) return;
  if (await campaign('h.at(map.mtChimney)')) {
    if (!await runStage('jagged_pass',
      `(() => {
        const p = h.party();
        if (p.hp < Math.ceil(p.maxHP * 0.85)) {
          const heal = h.healFromMtChimney();
          if (heal) return heal;
        }
        return h.navigate(map.jaggedPass, { tiles: [[20, 41], [21, 41]], door: true }, 320);
      })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.jaggedPass)')) {
    if (!await runStage('route_112_lavaridge_approach',
      `(() => {
        for (let attempt = 0; attempt < 3; attempt++) {
          const err = h.navigate(map.route112, { tiles: [[14, 40], [15, 40]], door: true }, 450);
          if (!err) return null;
          if (err !== 'battle_lost' || attempt === 2) return err;
          const retry = h.recoverAfterLoss(map.fallarborCenter, map.fallarbor)
            ?? h.returnFromFallarborToMtChimney()
            ?? h.navigate(map.jaggedPass, { tiles: [[20, 41], [21, 41]], door: true }, 320);
          if (retry) return retry;
        }
      })()`, { capture: false })) return;
  }
  if (await campaign('h.at(map.route112) && h.flag("defeatedMaxieChimney")')) {
    if (!await runStage('lavaridge_town', 'h.navigate(map.lavaridge, { edge: "left" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.lavaridge) && !h.flag("badge4")')) {
    if (!await runStage('lavaridge_gym',
      `h.healAtCenter(map.lavaridgeCenter, [[9, 6]], map.lavaridge, [[7, 8], [6, 8]], true)
        ?? h.navigate(map.lavaridgeGym1F, { tiles: [[5, 15]], door: true })`, { save: true })) return;
  }
  if (await campaign('h.at(map.lavaridgeGym1F) || h.at(map.lavaridgeGymB1F)')) {
    await runStage('heat_badge', `(() => {
      if (h.flag('badge4')) return null;
      for (let attempt = 0; attempt < 4; attempt++) {
        const err = h.lavaridgeGymToFlannery() ?? h.interact(13, 9);
        if (!err) return h.flag('badge4') ? null : 'flannery_victory_unverified';
        if (err !== 'battle_lost' || attempt === 3) return err;
        const retry = h.recoverAfterLoss(map.lavaridgeCenter, map.lavaridge)
          ?? h.navigate(map.lavaridgeGym1F, { tiles: [[5, 15]], door: true });
        if (retry) return retry;
      }
    })()`, { save: true });
  }
}

async function runAfterLavaridge() {
  if (await campaign('h.at(map.lavaridgeGym1F)')) {
    if (!await runStage('lavaridge_gym_exit',
      'h.navigate(map.lavaridge, { tiles: [[13, 18], [14, 18]], door: true })', { capture: false })) return;
  }
  if (await campaign('h.at(map.lavaridge) && !h.flag("badge5")')) {
    if (!await runStage('lavaridge_goggles',
      'h.resolve() ?? (h.flag("receivedGoGoggles") ? null : "go_goggles_unverified")', { save: true })) return;
  }
  if (await campaign('h.at(map.lavaridge) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('lavaridge_heal',
      'h.healAtCenter(map.lavaridgeCenter, [[9, 6]], map.lavaridge, [[7, 8], [6, 8]])', { capture: false })) return;
    if (!await runStage('route_112_from_lavaridge',
      'h.navigate(map.route112, { edge: "right" }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route112) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('route_111_from_lavaridge',
      'h.navigate(map.route111, { edge: "right" }, 450)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route111) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('route_111_rock_smash_return', `(() => {
      if (h.snapshot().y >= 102) return null;
      const tryRock = (x, y) => {
        const err = h.interact(x, y);
        return err ? err : h.resolve();
      };
      const first = tryRock(19, 100);
      if (first && !first.startsWith('no_path_found')) return first;
      const second = tryRock(18, 101);
      if (second) return second;
      return null;
    })()`, { capture: false })) return;
    if (!await runStage('mauville_return',
      'h.navigate(map.mauville, { edge: "down" }, 450)', { save: true })) return;
  }
  if (await campaign('h.at(map.mauville) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('mauville_heal_return',
      'h.healAtCenter(map.mauvilleCenter, [[22, 5]], map.mauville, [[7, 8], [6, 8]])', { capture: false })) return;
    if (!await runStage('route_110_return',
      'h.navigate(map.route110, { edge: "down" }, 320)', { capture: false })) return;
  }
  if (await campaign('h.at(map.route110) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('slateport_return', `(() => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const err = h.navigate(map.slateport, { edge: "down" }, 450);
        if (!err) return null;
        if (err !== 'battle_lost' || attempt === 2) return err;
        const retry = h.recoverAfterLoss(map.mauvilleCenter, map.mauville)
          ?? h.navigate(map.route110, { edge: "down" }, 320);
        if (retry) return retry;
      }
    })()`, { save: true })) return;
  }
  if (await campaign('h.at(map.slateport) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('slateport_heal_return',
      'h.healAtCenter(map.slateportCenter, [[19, 19]], map.slateport, [[7, 8], [6, 8]])', { capture: false })) return;
    if (!await runStage('route_109_return',
      'h.navigate(map.route109, { edge: "down" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.route109) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('dewford_ferry_return',
      'h.sailWithBriney(2, 1, map.dewford, "dewford_ferry", [[21, 22], [20, 22], [22, 22], [21, 23]])', { save: true })) return;
  }
  if (await campaign('h.at(map.dewford) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('briney_house_return',
      'h.sailWithBriney(2, 2, map.brineyHouse, "petalburg_ferry")', { capture: false })) return;
  }
  if (await campaign('h.at(map.brineyHouse) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('route_104_return',
      'h.navigate(map.route104, { tiles: [[5, 8], [6, 8]], door: true })', { capture: false })) return;
  }
  if (await campaign('h.at(map.route104) && h.flag("receivedGoGoggles") && !h.flag("badge5")')) {
    if (!await runStage('petalburg_return',
      'h.navigate(map.petalburg, { edge: "right" }, 320)', { save: true })) return;
  }
  if (await campaign('h.at(map.petalburg) && !h.flag("badge5")')) {
    if (!await runStage('petalburg_gym_b5', `h.healAtCenter(map.petalburgCenter, [[20, 16]], map.petalburg, [[7, 8], [6, 8]], true)
      ?? h.navigate(map.gym, { tiles: [[15, 8]], door: true })`, { save: true })) return;
  }
  if (await campaign('h.at(map.gym) && !h.flag("badge5")')) {
    await runStage('balance_badge', `(() => {
      if (h.flag('badge5')) return null;
      for (let attempt = 0; attempt < 4; attempt++) {
        const err = h.petalburgGymToNorman();
        if (err) {
          if (err !== 'battle_lost' || attempt === 3) return err;
          const retry = h.recoverAfterLoss(map.petalburgCenter, map.petalburg)
            ?? h.navigate(map.gym, { tiles: [[15, 8]], door: true });
          if (retry) return retry;
          continue;
        }
        const fight = h.interact(4, 2);
        if (!fight) {
          for (let k = 0; k < 6 && (h.snapshot().fieldLocked || !h.flag('receivedHmSurf')); k++) {
            window.__EMERALD_WASM__.runFrames(30);
            const post = h.resolve();
            if (post) return post;
          }
          if (!h.flag('badge5')) return 'norman_victory_unverified';
          if (!h.flag('defeatedPetalburgGym')) return 'petalburg_gym_flag_unverified';
          if (!h.flag('receivedTmFacade')) return 'tm_facade_unverified';
          if (!h.flag('receivedHmSurf')) return 'hm_surf_unverified';
          return null;
        }
        if (fight !== 'battle_lost' || attempt === 3) return fight;
        const retry = h.recoverAfterLoss(map.petalburgCenter, map.petalburg)
          ?? h.navigate(map.gym, { tiles: [[15, 8]], door: true });
        if (retry) return retry;
      }
    })()`, { save: true });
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
  const preloadSaveB64 = EFFECTIVE_RESUME_SAVE_PATH
    ? fs.readFileSync(EFFECTIVE_RESUME_SAVE_PATH).toString('base64')
    : null;
  const initScript = preloadSaveB64
    ? `window.requestAnimationFrame = () => 0; localStorage.setItem('pokeemerald.wasm.flash.v1', ${JSON.stringify(preloadSaveB64)});`
    : 'window.requestAnimationFrame = () => 0';
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
  await send('Page.reload');
  let booted = false;
  for (let i = 0; i < 360; i++) {
    try {
      booted = await evaluate('Boolean(window.pokeemerald?.instance && window.__EMERALD_WASM__?.getState()?.frame === 0)');
    } catch (error) {
      if (!/context|navigat/i.test(error.message)) throw error;
    }
    if (booted) break;
    await sleep(250);
  }
  if (!booted) throw new Error('pokeemerald.wasm did not boot at frame zero');
  await evaluate(`(${installCampaign.toString()})(${JSON.stringify(MAP)}, ${hasSceneDetail.toString()}, ${Boolean(SIX_BADGES)}, ${Boolean(SEVEN_BADGES)}, ${Boolean(EIGHT_BADGES)}, ${Boolean(LEAGUE)})`);
  helpersReady = true;

  const events = fs.readFileSync('pokeemerald/tools/wasm_replays/mudkip_starter.txt', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim().split(/\s+/))
    .filter(([, type]) => type === 'button')
    .map(([frame, , button, value]) => ({ frame: Number(frame), button, held: value === 'on' }))
    .sort((a, b) => a.frame - b.frame);
  await runCampaign(events, Boolean(preloadSaveB64));
  const continueTarget = LEAGUE && FINALS && summary.ending ? {
    stage: 'ending_reload', checkpoint: 'ending_continue', saveFile: 'ending.sav',
    check: r => r.flags.badge8 && r.flags.gameClear && !r.fieldLocked && !r.inBattle &&
      [MAP.brendansHouse2F,MAP.maysHouse2F].some(([g,n])=>r.mapGroup===g && r.mapNum===n),
    extra: r => ({level:r.party.level,gameClear:r.flags.gameClear}),
  } : LEAGUE && SUPPLIES && summary.saveDump?.name === 'stocked' ? {
    stage: 'stocked_reload', checkpoint: 'stocked_continue', saveFile: 'stocked.sav',
    check: r => r.flags.badge8 && summary.stockVerified,
    extra: r => ({level:r.party.level}),
  } : LEAGUE && CAVE && summary.saveDump?.name === 'league_lobby' ? {
    stage: 'lobby_reload', checkpoint: 'lobby_continue', saveFile: 'league_lobby.sav',
    check: r => r.flags.badge8 && r.mapGroup === MAP.pokemonLeague1F[0] && r.mapNum === MAP.pokemonLeague1F[1],
    extra: r => ({level:r.party.level}),
  } : LEAGUE && ROAD && summary.saveDump?.name === 'road_entry' ? {
    stage: 'road_entry_reload',
    checkpoint: 'road_entry_continue',
    saveFile: 'road_entry.sav',
    check: r => r.flags.badge8 && r.party.moves.includes(127) && r.mapGroup === MAP.victoryRoad1F[0] && r.mapNum === MAP.victoryRoad1F[1],
    extra: r => ({moves:r.party.moves}),
  } : LEAGUE && TRAVEL && summary.saveDump?.name === 'waterfall_ready' ? {
    stage: 'waterfall_reload',
    checkpoint: 'waterfall_continue',
    saveFile: 'waterfall_ready.sav',
    check: r => r.flags.badge8 && r.party.moves.join() === '70,249,57,127',
    extra: r => ({moves:r.party.moves}),
  } : LEAGUE && summary.saveDump?.name === 'gym_exit' ? {
    stage: 'gym_exit_continue_validation',
    checkpoint: 'gym_exit_continue',
    saveFile: 'gym_exit.sav',
    check: r => Array.from({ length: 8 }, (_, i) => r.flags['badge' + (i + 1)]).every(Boolean)
      && r.flags.receivedHmWaterfall && r.flags.defeatedSootopolisGym,
    extra: r => ({ badge8: r.flags.badge8, waterfall: r.flags.receivedHmWaterfall }),
  } : FIVE_BADGES && summary.saveDump?.name === 'balance_badge' ? {
    stage: 'balance_badge_continue_validation',
    checkpoint: 'balance_badge_continue',
    saveFile: 'balance_badge.sav',
    check: (r) => r.flags.badge1 && r.flags.badge2 && r.flags.badge3
      && r.flags.badge4 && r.flags.badge5
      && r.flags.receivedGoGoggles && r.flags.defeatedPetalburgGym
      && r.flags.receivedTmFacade && r.flags.receivedHmSurf
      && r.petalburgGymState === 7 && r.petalburgCityState === 5,
    extra: (r) => ({
      petalburgGymState: r.petalburgGymState,
      petalburgCityState: r.petalburgCityState,
      flags: {
        badge5: r.flags.badge5,
        receivedGoGoggles: r.flags.receivedGoGoggles,
        defeatedPetalburgGym: r.flags.defeatedPetalburgGym,
        receivedTmFacade: r.flags.receivedTmFacade,
        receivedHmSurf: r.flags.receivedHmSurf,
      },
    }),
  } : SIX_BADGES && summary.saveDump?.name === 'feather_badge' ? {
    stage: 'feather_badge_continue_validation',
    checkpoint: 'feather_badge_continue',
    saveFile: 'feather_badge.sav',
    check: (r) => r.flags.badge1 && r.flags.badge2 && r.flags.badge3
      && r.flags.badge4 && r.flags.badge5 && r.flags.badge6
      && r.flags.receivedHmSurf && r.flags.receivedCastform
      && r.flags.receivedHmFly && r.flags.receivedDevonScope
      && r.flags.kecleonFledFortree && r.flags.defeatedFortreeGym
      && r.flags.receivedTmAerialAce,
    extra: (r) => ({
      flags: {
        badge6: r.flags.badge6,
        receivedHmSurf: r.flags.receivedHmSurf,
        receivedCastform: r.flags.receivedCastform,
        receivedHmFly: r.flags.receivedHmFly,
        receivedDevonScope: r.flags.receivedDevonScope,
        kecleonFledFortree: r.flags.kecleonFledFortree,
        defeatedFortreeGym: r.flags.defeatedFortreeGym,
        receivedTmAerialAce: r.flags.receivedTmAerialAce,
      },
    }),
  } : SEVEN_BADGES && summary.saveDump?.name === 'mind_badge' ? {
    stage: 'mind_badge_continue_validation',
    checkpoint: 'mind_badge_continue',
    saveFile: 'mind_badge.sav',
    check: (r) => r.flags.badge1 && r.flags.badge2 && r.flags.badge3
      && r.flags.badge4 && r.flags.badge5 && r.flags.badge6 && r.flags.badge7
      && r.flags.receivedRedOrBlueOrb && r.flags.groudonAwakenedMagmaHideout
      && r.flags.metTeamAquaHarbor && r.flags.teamAquaEscapedInSubmarine
      && r.flags.defeatedMossdeepGym && r.flags.receivedTmCalmMind,
    extra: (r) => ({
      flags: {
        badge7: r.flags.badge7,
        receivedRedOrBlueOrb: r.flags.receivedRedOrBlueOrb,
        groudonAwakenedMagmaHideout: r.flags.groudonAwakenedMagmaHideout,
        metTeamAquaHarbor: r.flags.metTeamAquaHarbor,
        teamAquaEscapedInSubmarine: r.flags.teamAquaEscapedInSubmarine,
        defeatedMossdeepGym: r.flags.defeatedMossdeepGym,
        receivedTmCalmMind: r.flags.receivedTmCalmMind,
      },
    }),
  } : EIGHT_BADGES && summary.saveDump?.name === 'rain_badge' ? {
    stage: 'rain_badge_continue_validation',
    checkpoint: 'rain_badge_continue',
    saveFile: 'rain_badge.sav',
    check: (r) => r.flags.badge1 && r.flags.badge2 && r.flags.badge3
      && r.flags.badge4 && r.flags.badge5 && r.flags.badge6 && r.flags.badge7 && r.flags.badge8
      && r.mossdeepCityState >= 3 && r.mossdeepSpaceCenterState >= 3 && r.stevensHouseState >= 2
      && r.flags.receivedHmDive
      && r.flags.kyogreEscapedSeafloorCavern && r.flags.wallaceGoesToSkyPillar
      && r.flags.sootopolisArchieMaxieLeave && r.flags.receivedHmWaterfall
      && r.flags.defeatedSootopolisGym && r.flags.receivedTmWaterPulse
      && r.sootopolisCityState === 6,
    extra: (r) => ({
      mossdeepCityState: r.mossdeepCityState,
      mossdeepSpaceCenterState: r.mossdeepSpaceCenterState,
      stevensHouseState: r.stevensHouseState,
      sootopolisCityState: r.sootopolisCityState,
      flags: {
        badge8: r.flags.badge8,
        receivedHmDive: r.flags.receivedHmDive,
        kyogreEscapedSeafloorCavern: r.flags.kyogreEscapedSeafloorCavern,
        wallaceGoesToSkyPillar: r.flags.wallaceGoesToSkyPillar,
        sootopolisArchieMaxieLeave: r.flags.sootopolisArchieMaxieLeave,
        receivedHmWaterfall: r.flags.receivedHmWaterfall,
        defeatedSootopolisGym: r.flags.defeatedSootopolisGym,
        receivedTmWaterPulse: r.flags.receivedTmWaterPulse,
      },
    }),
  } : null;
  if (continueTarget && summary.blockers.length === 0) {
    summary.stats = await campaign('h.stats');
    summary.battleScreenshots = (await campaign('h.drainShots()')).map(writeShots);
    stage = continueTarget.stage;
    const expected = FINALS ? summary.ending : summary.saveDump;
    const targetSavePath = path.join(SHOT_DIR, continueTarget.saveFile);
    const savedB64 = fs.readFileSync(targetSavePath).toString('base64');
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.requestAnimationFrame = () => 0; localStorage.setItem('pokeemerald.wasm.flash.v1', ${JSON.stringify(savedB64)});`,
    });
    await send('Page.reload');
    let rebooted = false;
    for (let i = 0; i < 360; i++) {
      try {
        rebooted = await evaluate('Boolean(window.pokeemerald?.instance && window.__EMERALD_WASM__?.getState()?.frame === 0)');
      } catch (error) {
        if (!/context|navigat/i.test(error.message)) throw error;
      }
      if (rebooted) break;
      await sleep(250);
    }
    if (!rebooted) throw new Error(`${continueTarget.saveFile} reload did not boot at frame zero`);
    await evaluate(`(${installCampaign.toString()})(${JSON.stringify(MAP)}, ${hasSceneDetail.toString()}, ${Boolean(SIX_BADGES)}, ${Boolean(SEVEN_BADGES)}, ${Boolean(EIGHT_BADGES)}, ${Boolean(LEAGUE)})`);
    const contErr = await campaign('h.continueFromSave()');
    if (contErr) {
      summary.continueValidation = { ok: false, reason: contErr };
      summary.blockers.push({ stage: continueTarget.checkpoint, reason: contErr });
    } else {
      const flashCheck = await verifyFlashAfterContinue(continueTarget.checkpoint);
      if (!flashCheck.ok) {
        summary.continueValidation = { ok: false, reason: flashCheck.message, flashCheck };
      } else {
        await checkpoint(continueTarget.checkpoint, false);
        const reloaded = await campaign('h.snapshot()');
        if (SUPPLIES) summary.stockVerified = await campaign('h.hasItem(19,5)');
        const ok = FINALS ? continueTarget.check(reloaded)
          && await campaign('h.inspectLeagueState().saveCounter') === expected.saveCounter
          : reloaded.mapGroup === expected.mapGroup
          && reloaded.mapNum === expected.mapNum
          && reloaded.x === expected.x
          && reloaded.y === expected.y
          && continueTarget.check(reloaded);
        summary.continueValidation = {
          ok,
          flashCheck,
          expected: { mapGroup: expected.mapGroup, mapNum: expected.mapNum, x: expected.x, y: expected.y, saveCounter: expected.saveCounter },
          actual: {
            mapGroup: reloaded.mapGroup,
            mapNum: reloaded.mapNum,
            x: reloaded.x,
            y: reloaded.y,
            ...continueTarget.extra(reloaded),
          },
        };
        if (ok && FINALS) {
          const moved = await campaign(`(() => {
            const before = h.snapshot();
            h.tap('down',18,24);
            const after = h.snapshot();
            return after.y > before.y && !after.fieldLocked && after.flags.gameClear;
          })()`);
          if (!moved) throw new Error('postgame movement failed');
          await checkpoint('postgame',true);
        }
        if (!ok) {
          summary.blockers.push({ stage: continueTarget.checkpoint, reason: 'continue_state_mismatch', state: reloaded });
        }
      }
    }
  }
} catch (error) {
  summary.blockers.push({ stage, reason: error.message });
} finally {
  if (helpersReady && ws?.readyState === WebSocket.OPEN) {
    try {
      summary.finalState = await campaign('h.snapshot()');
      if (!summary.stats) summary.stats = await campaign('h.stats');
      const drained = (await campaign('h.drainShots()')).map(writeShots);
      summary.battleScreenshots.push(...drained);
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
if (summary.blockers.length || summary.consoleErrors.length
  || summary.failedRequests.some((msg) => !msg.startsWith('net::ERR_ABORTED '))
  || !summary.finalState?.flags.badge1 || !summary.finalState?.flags.badge2
  || !summary.finalState?.flags.deliveredLetter
  || (!TWO_BADGES && (!summary.finalState?.flags.deliveredGoods || !summary.finalState?.flags.badge3))
  || (FOUR_BADGES && (!summary.finalState?.flags.receivedRockSmash
    || !summary.finalState?.flags.metArchieMeteorFalls
    || !summary.finalState?.flags.defeatedMaxieChimney
    || !summary.finalState?.flags.badge4))
  || (FIVE_BADGES && (!summary.finalState?.flags.receivedGoGoggles
    || !summary.finalState?.flags.defeatedPetalburgGym
    || !summary.finalState?.flags.receivedTmFacade
    || !summary.finalState?.flags.receivedHmSurf
    || !summary.finalState?.flags.badge5
    || summary.continueValidation?.ok !== true))
  || (SIX_BADGES && (!summary.finalState?.flags.receivedHmSurf
    || !summary.finalState?.flags.receivedCastform
    || !summary.finalState?.flags.receivedHmFly
    || !summary.finalState?.flags.receivedDevonScope
    || !summary.finalState?.flags.kecleonFledFortree
    || !summary.finalState?.flags.defeatedFortreeGym
    || !summary.finalState?.flags.receivedTmAerialAce
    || !summary.finalState?.flags.badge6
    || summary.continueValidation?.ok !== true))
  || (SEVEN_BADGES && (!summary.finalState?.flags.receivedRedOrBlueOrb
    || !summary.finalState?.flags.groudonAwakenedMagmaHideout
    || !summary.finalState?.flags.metTeamAquaHarbor
    || !summary.finalState?.flags.teamAquaEscapedInSubmarine
    || !summary.finalState?.flags.defeatedMossdeepGym
    || !summary.finalState?.flags.receivedTmCalmMind
    || !summary.finalState?.flags.badge7
    || summary.continueValidation?.ok !== true))
  || (EIGHT_BADGES && ((summary.finalState?.mossdeepCityState ?? 0) < 3
    || (summary.finalState?.mossdeepSpaceCenterState ?? 0) < 3
    || (summary.finalState?.stevensHouseState ?? 0) < 2
    || !summary.finalState?.flags.receivedHmDive
    || !summary.finalState?.flags.kyogreEscapedSeafloorCavern
    || !summary.finalState?.flags.wallaceGoesToSkyPillar
    || !summary.finalState?.flags.sootopolisArchieMaxieLeave
    || !summary.finalState?.flags.receivedHmWaterfall
    || !summary.finalState?.flags.defeatedSootopolisGym
    || !summary.finalState?.flags.receivedTmWaterPulse
    || !summary.finalState?.flags.badge8
    || summary.continueValidation?.ok !== true))
  || (LEAGUE && (!summary.probe || !summary.finalState?.flags.badge8
    || (!PROBE && (summary.saveDump?.name !== leagueSave || summary.continueValidation?.ok !== true))))
  || (!LEAGUE && summary.saveDump?.name !== (EIGHT_BADGES ? 'rain_badge' : SEVEN_BADGES ? 'mind_badge' : SIX_BADGES ? 'feather_badge' : FIVE_BADGES ? 'balance_badge' : FOUR_BADGES ? 'heat_badge' : TWO_BADGES ? 'knuckle_badge' : 'dynamo_badge'))) {
  process.exitCode = 1;
}
