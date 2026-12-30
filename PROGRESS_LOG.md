> **Current context is in [START_HERE.md](START_HERE.md).** Earlier task assignments and completion claims below are historical.

# Pokémon Emerald Web — Post-Handoff Progress Log

> **Purpose:** Track everything that happened **after** [HANDOFF.md](HANDOFF.md) was written, so the next human or subagent can pick up without re-reading the whole thread history.
>
> **Companion docs:**
> - [HANDOFF.md](HANDOFF.md) — architecture + state at commit `08f78cf` (Wave 3).
> - [SWARM_LOG.md](SWARM_LOG.md) — swarm activity through Wave 5.
> - **This file** — Wave 4 onward, plus the live working-tree state. Append a new entry here after every work session.

---

## 0. Current Status Snapshot (last updated 2026-12-21)

| Item | Value |
|---|---|
| Branch | `main` (commit `58b0113` + Wave 19/20 1-button WebGL2 voxel first-person mode) |
| Archived branch | `origin/option-a-mgba-rom` (`bc8da6d`, `@thenick775/mgba-wasm` evaluation) |
| Typecheck | `npx tsc --noEmit` → **0 errors** |
| Tests | **150 / 150 passing** across 13 Vitest suites |
| Production build | `npm run build` → **clean** (`vite build`) |
| Gameplay coverage | Complete vanilla `pret/pokeemerald` compiled to `public/pokeemerald.wasm` (`12,305,579` B) + **1-button WebGL2 first-person voxel renderer** (`FirstPersonRenderer.ts`, `VoxelWebGLRenderer.ts`, `voxelAtlas.ts`, `voxelSceneBuilder.ts`, `emeraldTilesetRules.ts`, `#toggle-view` / `V` key) reading live VRAM/PLTT tilesets, map connections & `border.bin`, billboarded NPC sprites, minimap, and `BG0` dialogue/Start menu overlay with automatic 2D battle/intro/fade fallback |
| E2E verification | `scripts/cdp_wasm_verify.mjs`, `tkt11_e2e_verify.mjs`, and headless Chrome WebGL2 FP review probe → **all checks passed** (`0` console errors / `0` console warnings / `0` failed requests) |

> ⚠️ **Do not run `git reset`, `git checkout -- .`, or `git clean` on this repo.** Treat uncommitted files as active work.

### Test breakdown (13 files, 150 tests)

| Suite | Tests |
|---|---|
| `src/core/core.test.ts` | 5 |
| `src/data/data.test.ts` | 9 |
| `src/engine/battle.test.ts` | 22 |
| `src/world/world.test.ts` | 10 |
| `src/audio/audio.test.ts` | 12 |
| `src/render/render.test.ts` | 11 |
| `src/ui/ui.test.ts` | 20 |
| `src/app/touchControls.test.ts` | 6 |
| `src/App.test.ts` | 12 |
| `src/wasm/EmeraldWasmHost.test.ts` | 19 |
| `src/wasm/WasmAudioEngine.test.ts` | 6 |
| `src/wasm/biosAndSave.test.ts` | 6 |
| `src/wasm/FirstPersonRenderer.test.ts` | 12 |

---

## 1. Timeline After HANDOFF.md

### Wave 4 — Live browser verification & UI polish (2026-11-27)
- Headless Chrome CDP playtest of the full flow (`scripts/cdp_visual_check.mjs`), screenshots + console/network capture.
- Found and fixed 3 visual bugs (`9be9d81`):
  1. `StarterSelectScene` header overflowed the right window border by ~11 px.
  2. `StartMenuOverlay` truncated `BRENDAN` → `BRENDA` (hard `slice(0, 6)`).
  3. Curly apostrophe `’` rendered as `?` in the bitmap fonts (plus `MapPopupBanner` sizing polish).
- Tests went 71 → 72; typecheck + build clean; full playtest re-verified with 0 console/runtime errors.

### Wave 5 — Authentic `pret/pokeemerald` assets + MIDI soundtrack (2026-11-27)
Two commits: `0dc1fee` (assets + code) and `849e155` (cleaned tilesets + overworld base).

- **Asset extraction:** `scripts/extract_emerald_assets.py` → `public/assets/emerald/`:
  - Title (`rayquaza`, `clouds`, `pokemon_logo`, `emerald_version`, `press_start`, `copyright`)
  - Intro/starter select (`birch`, `starter_bg`, `starter_bag`, `pokeball_selection`, bags)
  - 8 battle backgrounds (`battle_bg/*.png`) + battle UI (`healthbox_*`, `window_frame`, `map_popup_*`, `enemy_shadow`, bars)
  - All 93 species × 4 sprite sets (`front`, `front_shiny`, `back`, `back_shiny`) + `icon`
  - 20 trainer front pics, 35 overworld sheets, Hoenn metatiles/buildings, interior tiles, animated `water_frames`/`flower_frames`
- **Authentic Gen 3 font:** `src/render/emeraldFontData.ts` (glyph bitmaps + widths extracted from `src/fonts.c`), wired into `src/render/pixelCanvas.ts` and `src/ui/primitives.ts`.
- **Asset plumbing:** `src/render/emeraldAssets.ts` — async PNG preload with **synchronous procedural fallback** so headless Vitest (no `Image`/canvas decode) still renders.
- **Renderer upgrades:** multi-tile building clusters, 16×32 4-directional walk/run/bike/surf sprites, 9-slice PokéCenter/Mart composition.
- **Audio:** `scripts/extract_emerald_midi.py` → `src/audio/emeraldMidiTracks.ts`, all 29 BGM tracks transcribed from `pret/pokeemerald` MIDI and wired into `src/audio/tracks.ts`.
- Verification: 72/72 tests, 0 TS errors, clean build, 10-screenshot live playtest.

### Wave 6 — Visual fidelity pass (2026-11-28, committed on `main`)
Committed in four commits (`2e47444`, `9bdf616`, `338945a`, `1e3e15b`). Focus: make the canvas actually read as Emerald instead of "close enough".

**Render**
- `overworldRenderer.ts` — building cluster detection rewritten (`kind: house_red | house_blue | pokecenter | mart | birch_lab | gym | cave_door`); proper 1:1 9-slice roof/emblem/door composition for PokéCenter & Mart (no stretched roofs, no mirrored `P.C`/`MART` signs); lab/gym/museum/school mapping; door alignment to warp tiles.
- `overworldTiles.ts` — warm Hoenn sandy-tan path palette, tile polish; new render test renders 10 key Hoenn maps.
- `battleRenderer.ts` — `arenaHeight` parameter, faint/alpha-aware shadows for both fighters, enemy shadow asset, shiny sparkle pass, position fixes.
- `pokemonSprites.ts` — sprite scaling/anchoring polish.
- `public/assets/emerald/tilesets/*.png` (13 files) — re-cleaned palette/pixel data: `birch_lab`, `gym_wall`, `house_red`, `house_blue`, `mart`, `pokecenter`, roofs, `path`, `sand`, `sign`, `tree_1x1`, `tree_2x2`.

**UI**
- `primitives.ts` — added `drawFallbackItemIcon` and shared layout helpers; item icons no longer render blank when an asset is missing.
- `TitleScene.ts` — always-legible pulsing `PRESS START / Z` with dark backing plate above copyright.
- `IntroScene.ts` — pixel-stepped oval spotlight/platform under Birch + Lotad, ground shadows.
- `BagScene`, `PartyScene`, `PcBoxScene`, `PokedexScene`, `ShopScene`, `MoveLearnScene`, `TrainerCardScene`, `DialogueOverlay`, `BattleSceneController` — layout/clipping fixes, consistent window frames, asset-vs-procedural fallbacks.
- New UI regression test: Title/Intro/Bag/Party/Battle/PC render without clipping.

**Audio**
- `synth.ts` — envelope/gain fixes, note-register clamping.
- `emeraldMidiTracks.ts` — regenerated patterns (264 lines changed) after `extract_emerald_midi.py` gained `clamp_midi_register` + `quantize_melodic` (keeps lead/harmony in 48–84, bass 31–55, brass 43–81).
- `sfx.ts`, `WebAudioController.ts` — small robustness/volume fixes.
- New audio test: validates `loopStartStep`, non-empty lead patterns, low leading silence, safe gain bounds on all 29 tracks.

**Verification for Wave 6**
```bash
npx tsc --noEmit          # 0 errors
npm test                  # 75/75 passing
npm run build             # clean dist/
```

### Wave 7 — DeepSeek approach: touch, Lavaridge arc, delivery polish (2026-11-30)
Branch `deepseek-approach`, two code commits plus this docs commit.

**World expansion (Gym 4)**
- New `src/world/maps/lavaridge.ts`: Route 111 (desert), Route 112 (mountain climb), Lavaridge Town, PokéCenter, Mart, and Lavaridge Gym.
- Mauville City's north exit opened and wired to Route 111; reciprocal walk connections added for Route 111/112/Lavaridge.
- Added National Dex species **Numel**, **Camerupt**, and **Torkoal** with Emerald-style stats, learnsets, abilities, palettes, and procedural sprites.
- Added six trainers: Route 111 hiker/camper, Route 112 kindler, two Lavaridge Gym trainers, and **Leader Flannery** (Numel 24 / Slugma 24 / Camerupt 26 / Torkoal 29).
- `script_flannery_gym` awards the **Heat Badge** and **TM35 Flamethrower**; `script_lavaridge_guide` and `script_mart_lavaridge` added.
- World tests now assert every new map is reachable, warps are non-looping/passable, Flannery's roster is exact, and the Heat Badge/TM35 script actions exist.

**Mobile / delivery**
- `src/app/touchControls.ts` + `index.html`: coarse-pointer D-pad, A/B, SELECT/START overlay with multi-touch, pointer capture, and keyboard activation. Wired into `App.start()/stop()` with clean detach.
- `src/app/touchControls.test.ts`: 6 tests (press/release, walk+A, multi-finger, right-click ignored, keyboard tap, detach).
- `vite.config.ts`: `manualChunks` split into `audio`, `render`, `data`, `world`, `engine`, `ui`; production build now emits 7 chunks instead of one large bundle.
- `src/core/save.ts`: `MIN_SUPPORTED_SAVE_VERSION` + `migrateSaveState()` guard rejects saves from newer schemas before validation; regression test added.
- `StarterSelectScene`: Torchic ball raised (`ballY` 74 → 68) and labels tightened so TORCHIC clears the preview window.
- `scripts/cdp_visual_check.mjs`: extended to screenshot Route 111, Route 112, Lavaridge Town, Lavaridge Gym, and the Flannery battle, plus the existing mobile touch check.

**Verification for Wave 7**
```bash
npx tsc --noEmit          # 0 errors
npx vitest run            # 81/81 passing
npm run build             # clean, split chunks
node scripts/cdp_visual_check.mjs   # 16 screenshots, 0 console errors
```
Live screenshots confirmed the new maps render, Flannery's Numel battle starts, and touch A press/release works at 390×844.

---

## 2. Wave 7 Commit Inventory

```
0f0d591 feat(world): add Route 111/112 and Lavaridge Gym with Flannery
        src/world/maps/lavaridge.ts (new), maps/index, mauvilleSkyPillar,
        scripts, trainers, data/species, world.test, cdp_visual_check

987dd2d feat(app): add touch controls, save version guard, and chunk splitting
        src/app/touchControls.ts + test (new), App.ts, index.html,
        core/save.ts, core.test, StarterSelectScene, vite.config

<docs>  docs: record Wave 7 progress and next steps
        PROGRESS_LOG.md
```

The Wave 6 work is already committed on `main` (`2e47444`, `9bdf616`, `338945a`, `1e3e15b`).

---

## 3. Subagent Onboarding Rules

Read these before touching anything.

1. **Never destroy the dirty tree.** No `git reset --hard`, `git checkout -- .`, `git stash`, `git clean -fd`.
2. **Stay in your lane.** This is a single-package repo; parallel agents must not edit the same files. Check `git status` before and after.
3. **Always verify with all three gates** before reporting done:
   ```bash
   npx tsc --noEmit && npm test && npm run build
   ```
4. **Keep the fallback path.** Renderers must work with *no* loaded PNGs (Vitest/jsdom has no real canvas decode). Every new asset lookup needs a procedural fallback.
5. **No new runtime dependencies.** TypeScript + Vite + Vitest only. No Phaser/Pixi/physics libs.
6. **No external network assets at runtime.** All art lives in `public/assets/emerald/`; audio is synthesized.
7. **Respect Gen 3 rules.** Physical/special split is **by type**, not per-move. Don't "fix" it to Gen 4+.
8. **Tests are the contract.** Add a regression test with every bug fix; keep the suite at 0 failures.
9. **Pixel discipline.** 240×160 logical canvas, integer coordinates, no anti-aliasing/smoothing (`imageSmoothingEnabled = false`), 16×16 tiles.
10. **Docs:** append a dated entry to this file when your session ends.

---

## 4. Where Things Live (quick map)

| Area | Path |
|---|---|
| Types / contracts | `src/types/` |
| RNG, save, input, stat math | `src/core/` |
| Species / moves / items / type chart | `src/data/` |
| Battle sim, AI, catch, EXP | `src/engine/` |
| Maps, trainers, scripts, collision | `src/world/` |
| Canvas renderers, font, asset loader | `src/render/` |
| Web Audio synth + 29 tracks + SFX | `src/audio/` |
| 15 GBA scenes/overlays | `src/ui/` |
| Game loop, overworld controller, script runner | `src/App.ts`, `src/app/` |
| Asset extraction scripts | `scripts/` |
| Authentic art | `public/assets/emerald/` |
| Live visual check | `scripts/cdp_visual_check.mjs` |

Key render entry points: `emeraldAssets.ts` (asset registry/preload), `overworldTiles.ts` (tile painters + building 9-slice), `overworldRenderer.ts` (camera/sprites/buildings), `battleRenderer.ts` (arena/fighters/VFX), `pokemonSprites.ts` (species sprites), `pixelCanvas.ts` + `emeraldFontData.ts` (text/windows).

### Wave 8 — Phase 1 polish (C02–C07), Fallarbor arc (C08–C10), and correctness fixes (2026-12-01)
- **Commit(s):** `56bb596` (C01 Overheat/TM50) + uncommitted Wave 8 (C02–C10 + fixes)
- **Changed:**
  - **Engine & Asset Fixes:** Fixed `src/engine/battle.ts` so self-targeted `stat_change` effects (e.g. `Overheat` Sp. Atk -2) still trigger when the hit KOs the target; added `EXTRACTED_POKEMON_SPECIES` guard + `onerror` cache in `src/render/emeraldAssets.ts` so missing PNGs (`numel`, `camerupt`, `torkoal`, `wynaut`) fall back procedurally without 404 network errors.
  - **C02 Lavaridge Hot Springs & Herb Shop:** Added `energy_powder`, `energy_root`, `heal_powder`, `revival_herb` in `src/data/items.ts`, plus `script_lavaridge_hot_spring` (`heal_party`) and `script_lavaridge_herb_shop` (`open_shop`) with NPCs in `src/world/maps/lavaridge.ts`.
  - **C03 Wynaut Egg Event:** Added `wynaut` species, `eggStepsRemaining`, `createEggInstance`, `advancePartyEggs`, Egg UI/battle/item guards in `PartyScene`/`progression.ts`/`overworldController.ts`/`scriptRunner.ts`, and `script_lavaridge_wynaut_egg` (`got_wynaut_egg`).
  - **C04 Dedicated Flannery Art:** Added `flannery` to `CHARACTER_APPEARANCES` (`overworldRenderer.ts`) and `TRAINER_PALETTES` (`trainerAndBallSprites.ts`), prevented silent `youngster.png` asset hijack in `overworldRenderer.ts` and `pokemonSprites.ts`, and switched `lavaridge_flannery` + `leader_flannery` to `spriteKey: 'flannery'`.
  - **C05 Unique BGM:** Added `route_111`, `route_112`, and `lavaridge` to `AudioTrackId` (`src/types/ui.ts`), `src/audio/tracks.ts`, `src/world/maps/lavaridge.ts`, and `src/audio/audio.test.ts` (now 32 playable tracks).
  - **C07 Touch Landscape/Tablet Polish:** Added landscape (`844×390` GBA side-by-side grid) and tablet (`1024×768`) coarse-pointer rules at the bottom of `<style>` in `index.html`.
  - **C08–C10 Fallarbor Arc:** Added `src/world/maps/fallarbor.ts` (`route_113`, `fallarbor_town`, `fallarbor_pokecenter`, `fallarbor_mart`, `meteor_falls_entrance`), wired Route 111 west exit, 3 Route 113 trainers (`r113_ninja_boy_lao`, `r113_camper_lawrence`, `r113_lass_madeline`), and `script_fallarbor_cozmo` (`cozmo_met`).
  - **C06 Deeper CDP Checks:** Extended `scripts/cdp_visual_check.mjs` to enforce 0 HTTP >= 400 errors, verify 390×844 / 667×375 / 844×390 / 1024×768 touch layout + 3:2 canvas aspect + press/release, defeat Flannery and assert `heat` badge + `heat_badge` flag + `tm50_overheat`, screenshot Route 113 & Fallarbor Town, and verify save reload + `version: 999` save rejection.
  - **Review & Hardening Pass:** Fixed unhatched-Egg Pokédex registration leak in `App.handleBattleFinished`, Egg identity/last-battler guards in `PcBoxScene`, `battle_item_target` / `move_teach` / `give_item` / cry Egg guards in `PartyScene` / `BagScene` / `adapters.ts`, warp-step Egg hatch announcement swallowing & zero-battler battle launch guards in `OverworldController` / `ScriptRunner`, visible `'S'` sign tiles on C02–C10 maps, and 3:2 canvas aspect preservation across narrow coarse-pointer landscape viewports (`index.html`).
  - **Battle Party Sync & Revival Herb Fix:** Wired live `battleState.player.party` and `activePartyIndices` from `BattleSceneController` through `BagScene` into `PartyScene` (`battle_switch`, `forced_switch`, `battle_item_target`), and added `battle_item_target` guards blocking `revive` items on alive Pokémon and healing/status items on fainted Pokémon without consuming the item or turn; added regression tests in `src/ui/ui.test.ts` and `src/App.test.ts`.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 90/90 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 19 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** Next chunks are **C11 (Mt. Chimney summit)** and **C12 (Jagged Pass)**, followed by **C13–C15 (Routes 105–109)** and **C16 (Norman)**.

### Wave 9 — Mt. Chimney summit (C11) & Jagged Pass (C12) (2026-12-01)
- **Commit(s):** `d0cf3e1` (Wave 8) + `d66048d` (Wave 9 C11–C12) + `274152f` (hardening)
- **Changed:**
  - **C11 Mt. Chimney Summit:** Added `mt_chimney` in `src/world/maps/chimney.ts` (`mapType: 'cave'`) with volcanic crater rock/ash tiles, Cable Car building/warp from `route_112` (`src/world/maps/lavaridge.ts`), two Team Magma Grunts (`magma_grunt_chimney_1`, `magma_grunt_chimney_2`), Admin Tabitha (`magma_admin_tabitha`), `script_mt_chimney_magma` (repeat-safe, sets `mt_chimney_cleared`), meteorite resolution branch in `script_fallarbor_cozmo` (sequence-break safe when clearing Mt. Chimney before meeting Cozmo), and two item balls + signs.
  - **Team Magma Render Polish:** Added `magma_admin` to `CHARACTER_APPEARANCES` (`src/render/overworldRenderer.ts`) and `TRAINER_PALETTES` (`src/render/trainerAndBallSprites.ts`), and blocked `youngster.png` battle asset fallback for `magma_*` keys in `src/render/pokemonSprites.ts` (tested in `src/render/render.test.ts`).
  - **C12 Jagged Pass:** Added `jagged_pass` in `src/world/maps/chimney.ts` connecting `mt_chimney` south ↔ `jagged_pass` north and `jagged_pass` south ↔ `lavaridge_town` north (`src/world/maps/lavaridge.ts`), with one-way ledges, bidirectional mountain switchback trail, `jagged_pass_hiker_eric`, `jagged_pass_picnicker_diana`, item balls, sign, and wild encounters (`numel`, `machop`, `slugma`, `geodude`).
  - **Battle Item Hardening (`restore_pp` & `forced_switch`):** Added `case 'restore_pp'` in `src/engine/battle.ts` so Ether works in battle, guarded `battle_item_target` in `src/ui/PartyScene.ts` against using `restore_pp` when all moves are at full PP, and added deterministic regression tests for in-battle `ether` (`battle.test.ts`, `ui.test.ts`) and `revival_herb` → same-turn lead KO → `forced_switch` into revived bench Pokémon (`App.test.ts`).
  - **Tests & CDP:** Added `mt_chimney` / `jagged_pass` warp, script, and bidirectional traversal assertions in `src/world/world.test.ts`, full Cable Car -> Tabitha -> Jagged Pass -> Lavaridge integration test in `src/App.test.ts`, and interactive browser CDP verification (`19_mt_chimney`, `19b_tabitha_battle`, `20_jagged_pass`, live `revival_herb` battle usage, and Cable Car → Lavaridge traversal) in `scripts/cdp_visual_check.mjs`.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 93/93 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 22 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** Next chunks are **C13–C15 (Routes 105–109 sea routes)** and **C16 (Norman — Petalburg Gym 5)**.

### Wave 10 — Routes 105–109 Sea Loop (C13–C15) & Petalburg Gym 5 Norman (C16) (2026-12-02)
- **Commit(s):** C13–C16 commit on `deepseek-approach`
- **Changed:**
  - **C13–C15 Sea Routes (Routes 105–109):** Added `src/world/maps/seaRoutes.ts` (`route_105`, `route_106`, `route_107`, `route_108` with S.S. Cactus shipwreck deck, `route_109` seashore beach) wired into `src/world/maps/index.ts` and connected reciprocally between `dewford_town` west and `slateport_city` south (`src/world/maps/dewfordSlateport.ts`), with Surf/Old Rod encounters, `'S'` signs, item balls, and Swimmer/Fisherman/Sailor/Tuber trainers (`src/world/trainers.ts`).
  - **C16 Norman — Petalburg Gym 5 & HM03 Surf:** Added `spinda` (`src/data/species.ts`), `facade` and `teeter_dance` (`src/data/moves.ts`), `tm42_facade` (`src/data/items.ts`), Gym Cooltrainers Randall/Mary (`src/world/maps/oldalePetalburg.ts`), `leader_norman` (`spinda` 27 / `vigoroth` 27 / `linoone` 29 / `slaking` 31), `script_norman_gym` Balance Badge + TM42 Facade flow, and `script_petalburg_surf` (`hm03_surf` gift from Wally's Dad in `petalburg_city` after `balance_badge`) in `src/world/scripts.ts`.
  - **Render & UI Polish:** Added `spinda` procedural sprite & palette (`src/render/pokemonSprites.ts`), `norman` / `swimmer` / `tuber` appearances and 404/hijack guards (`src/render/overworldRenderer.ts`, `src/render/trainerAndBallSprites.ts`, `src/render/pokemonSprites.ts`), and `fitHudPokemonName` in `src/ui/BattleSceneController.ts` so long Pokémon names fit cleanly without overlapping `♂/♀` or `Lv`.
  - **Tests & CDP:** Added `spinda` / `facade` / `tm42_facade` checks (`src/data/data.test.ts`), Facade & Truant engine tests (`src/engine/battle.test.ts`), sea-loop/Norman/Surf world checks (`src/world/world.test.ts`), sprite checks (`src/render/render.test.ts`), full Norman + Routes 105–109 Surf integration test (`src/App.test.ts`), and live browser CDP checks (`21_norman_battle`, `22_route105_surf`..`26_route109_beach`, `balance` badge + `tm42_facade` + Surf traversal) in `scripts/cdp_visual_check.mjs`.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 96/96 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 28 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** Next chunk is **C17 (Route 118/119 + Fortree City)** followed by **C18 (Winona — Fortree Gym 6)**.

### Wave 11 — Full Late Hoenn Arc & Ending (C17–C24) (2026-12-02)
- **Commit(s):** C17–C24 completion commit on `deepseek-approach`
- **Changed:**
  - **C17 Route 118/119, Weather Institute & Fortree City:** Opened Mauville east exit (`src/world/maps/mauvilleSkyPillar.ts`), added `src/world/maps/fortree.ts` (`route_118`, `route_119` with Rival #3 bridge trigger + Weather Institute Aqua grunt + Castform Lv.25 gift, `fortree_city` with PokéCenter/Mart and invisible Kecleon Devon Scope gate, `fortree_gym`).
  - **C18 Fortree Gym 6 — Winona:** Added `leader_winona` (Swablu 29, Tropius 29, Pelipper 30, Skarmory 31, Altaria 33), Gym trainers, `feather` badge + `tm40_aerial_ace` reward flow (`script_winona_gym`).
  - **C19 Routes 120/121, Mossdeep City & Space Center:** Added `src/world/maps/mossdeep.ts` (`route_120` with Steven + `devon_scope`, `route_121`, `mossdeep_city` PokéCenter/Mart, `mossdeep_space_center` with Team Magma Tabitha + Steven `hm07_dive` gift, `mossdeep_gym`).
  - **C20 Mossdeep Gym 7 — Tate & Liza & 2v2 Double Battles:** Added `leader_tate_liza` (`isDoubleBattle: true`, Claydol 41, Xatu 41, Lunatone 42, Solrock 42) + `mind` badge + `tm04_calm_mind`; fixed `hasAvailableBenchPlayer` & `playerPartnerAction` routing in `src/engine/battle.ts` and upgraded `src/ui/BattleSceneController.ts` for full interactive 2v2 rendering, per-slot commands, and single-target selection.
  - **C21–C22 Routes 122–124, Sootopolis City & Gym 8 Juan:** Added `src/world/maps/sootopolis.ts` (`route_122`, `route_123`, `route_124`, `sootopolis_city` PokéCenter/Mart, Wallace `hm08_waterfall` gift, `sootopolis_gym`) and Emerald-faithful `leader_juan` (Luvdisc 41, Whiscash 41, Sealeo 43, Crawdaunt 43, Kingdra 46) + `rain` badge + `tm03_water_pulse`.
  - **C23–C24 Ever Grande, Victory Road, Elite Four, Champion Wallace & Hall of Fame:** Added `src/world/maps/pokemonLeague.ts` (`ever_grande_city`, `ever_grande_pokecenter`, `victory_road` with `boulder` HM04 Strength clearing in `worldHelpers.ts`/`overworldController.ts` and `vr_wally`, `pokemon_league_lobby` with 8-badge gate, `elite_four_sidney`, `elite_four_phoebe`, `elite_four_glacia`, `elite_four_drake`, `champion_wallace`, `hall_of_fame`), implemented `src/ui/HallOfFameScene.ts` (`mode: 'credits'`) + `{ type: 'hall_of_fame' }` script action with post-game return to `littleroot_player_house_2f`.
  - **Data, Audio & Sprites:** Added 42 late-Hoenn species (`src/data/lateHoennSpecies.ts` wired into `src/data/species.ts`), 35 moves (`src/data/moves.ts`), TMs/HMs/Devon Scope/Max Elixir (`src/data/items.ts`), 8 Hoenn BGM tracks (`src/audio/tracks.ts`), and 42 species palettes + 13 custom trainer/NPC appearances (`src/render/overworldRenderer.ts`, `src/render/trainerAndBallSprites.ts`, `src/render/pokemonSprites.ts`).
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 99/99 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 0 console errors, 0 HTTP errors.
- **Notes for next agent:** Full Pokémon Emerald story arc (`C01`–`C24`) is complete and playable end-to-end from Littleroot New Game through Hall of Fame & Credits.

### Wave 12 — Adversarial Audit & Hardening Pass on C17–C24 (2026-12-02)
- **Changed:** `src/ui/BattleSceneController.ts`, `src/ui/BagScene.ts`, `src/ui/PartyScene.ts`, `src/engine/battle.ts`, `src/types/battle.ts`, `src/app/adapters.ts`, `src/App.ts`, `src/app/overworldController.ts`, `src/world/scripts.ts`, `src/world/maps/woodsRustboro.ts`, `src/world/maps/mossdeep.ts`, `src/world/maps/pokemonLeague.ts`, `src/world/trainers.ts`, plus regression tests in `battle.test.ts`, `ui.test.ts`, `world.test.ts`, `App.test.ts`.
- **Why:** Fixed 2v2 double-battle player HUD overlap (`Lv`/`HP` spacing & bar width in `29_tate_liza_double.png`), 2v2 Bag slot queueing/item reservation/consumption/`blocked the BALL` isolation, duplicate double-switch bench guard, `helping_hand`/`aromatherapy` ally targeting, double-battle slot recall/send_out/level_up/evolution tracking, Elite Four blackout reset (`e4_*_defeated` + `defeatedTrainers`), League Nurse Joy `lastHeal`, post-Hall-of-Fame Littleroot save persistence, 8-badge League guard, `hm04_strength` obtainment (`rusturf_tunnel` & `ever_grande_city`), Egg HM field guard, Fortree Kecleon pre-battle text, and Tabitha's `magma_admin` spriteKey.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 103/103 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 0 console errors, 0 HTTP errors.
- **Notes for next agent:** C01–C24 full campaign + hardening verified end-to-end.

### Wave 13 — Full `pret/pokeemerald` GBA Sprite, Tileset, Stadium & MIDI Overhaul (2026-12-02)
- **Changed:** `scripts/extract_emerald_assets.py`, `scripts/extract_emerald_midi.py`, `public/assets/emerald/` (all 140 Pokémon sprites × 5 variants, 50 trainers, 67 overworld sheets, 19 battle backgrounds, double opponent healthbox, 28 regional tileset/building PNGs), `src/render/emeraldAssets.ts`, `src/render/pokemonSprites.ts`, `src/render/overworldRenderer.ts`, `src/render/overworldTiles.ts`, `src/render/battleRenderer.ts`, `src/ui/BattleSceneController.ts`, `src/App.ts`, `src/app/scriptRunner.ts`, `src/audio/emeraldMidiTracks.ts`, `src/render/render.test.ts`.
- **Why:** Replaced remaining mid/late-game procedural fallbacks (Spinda, Numel, Claydol, Xatu, Wailord, Luvdisc, Gym Leaders, Elite Four, Champion Wallace, Fortree treehouses, Route 108 S.S. Cactus, Lavaridge hot springs, Route 113 ash, Sootopolis crater/ice, League/Champion stadiums, double battle enemy healthboxes, and all 11 mid/late-Hoenn BGM tracks) with authentic assets extracted straight from `pret/pokeemerald`.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` 104/104 passing / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 39 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** Full Hoenn Emerald experience (`C01`–`C24`) now renders with authentic `pret/pokeemerald` assets and MIDI music end-to-end.

### Wave 14 — Complete Emerald Parity Boost: 202 Hoenn Dex, 354 Moves, Real Gym Puzzles, Story Climax, Underwater Dive & Post-Game (2026-12-02)
- **Commit(s):** `44984de` on `deepseek-approach`
- **Changed:** `scripts/generate_hoenn_dex.py`, `scripts/extract_emerald_assets.py`, `scripts/extract_emerald_midi.py`, `src/data/{species,remainingHoennSpecies,moves,remainingGen3Moves,items}.ts`, `src/audio/{tracks,emeraldMidiTracks}.ts`, `src/render/{emeraldAssets,overworldTiles,overworldRenderer,battleRenderer,pokemonSprites,trainerAndBallSprites}.ts`, `src/engine/progression.ts`, `src/ui/{types,PartyScene,BattleSceneController}.ts`, `src/app/{adapters,overworldController,scriptRunner}.ts`, `src/App.ts`, `src/world/{trainers,scripts,worldHelpers}.ts`, `src/world/maps/{index,mapUtils,dewfordSlateport,mauvilleSkyPillar,lavaridge,oldalePetalburg,fortree,mossdeep,sootopolis,pokemonLeague,woodsRustboro,chimney,fallarbor,seaRoutes,hoennSides,emeraldClimax,postGame}.ts`, `public/assets/emerald/**`, plus tests in `data.test.ts`, `audio.test.ts`, `render.test.ts`, `world.test.ts`, `App.test.ts`, and `scripts/cdp_visual_check.mjs`.
- **Why:** Closed every gameplay/data omission against GBA Pokémon Emerald: completed all 202 Hoenn Pokédex species (sprites, icons, cries) & 354 Gen 3 moves + all 50 TMs, added 15 additional Emerald MIDI tracks (55 total) and all-17-type battle VFX, implemented all real Gym puzzles (Dewford darkness + HM05 Flash, Mauville electric barriers/switches, Lavaridge steam holes + B1F, Petalburg 8-room Stat Doors, Fortree rotating gates, Mossdeep psychic warp pads, Sootopolis 3-tier cracked ice + B1F), wired Old/Good/Super Rods fishing + Acro Bike + Itemfinder + SELECT shortcut + HM02 Fly + HM07 Dive (`underwater_*`) + HM08 Waterfall + trade evolutions (`linking_cord`/`deep_sea_tooth`/`deep_sea_scale`), added 32 new maps (Route 117 Day Care, Verdanturf, Trick House, New Mauville, Mirage Tower, Abandoned Ship, Meteor Falls 1F/B1F, Safari Zone, Lilycove Dept Store/Move Deleter/Rival #4, Mt. Pyre 1F/Summit, Team Magma & Aqua Hideouts, Routes 126/128/129/131 + Underwater Dive trenches, Seafloor Cavern, Cave of Origin, Pacifidlog Town, Sky Pillar 1F, Battle Frontier, Battle Tower 3-round streak w/ Salon Maiden Anabel & BP, Terra Cave Groudon, Marine Cave Kyogre, Southern Island Latios).
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **106 / 106 passing** (9 suites, all 126 maps verified walkable & connected via BFS) / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 42 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** `main` branch still points to `1e3e15b`; active work is on `deepseek-approach`.

### Wave 15 — Wave 14 Deep Audit & Remaining Emerald Detail Fixes (2026-12-02)
- **Commit(s):** Wave 15 commit on `deepseek-approach`
- **Changed:** `src/render/{emeraldAssets,overworldRenderer,render.test}.ts`, `src/world/{worldHelpers,scripts,world.test}.ts`, `src/world/maps/{index,oldalePetalburg,dewfordSlateport,seaRoutes,lavaridge,chimney,fortree,mossdeep,sootopolis,pokemonLeague,hoennSides,emeraldClimax,postGame}.ts`, `src/app/{overworldController,scriptRunner}.ts`, `src/ui/DialogueOverlay.ts`, `src/App.ts`, `src/App.test.ts`, `PROGRESS_LOG.md`.
- **Why:** Fixed subtle omissions/bugs from Wave 14 audit: added `sandshrew`/`sandslash` to `EXTRACTED_POKEMON_SPECIES` (202/202), added `dragon_tamer` overworld appearance, excluded hidden item balls from collision checks and populated hidden items across 12 Hoenn routes/dungeons for Itemfinder, fixed Mach/Acro bike switching and added `bike_slope` climb check, removed unconditional `diveSpots[0]` fallback from dry land in `useDiveFromField`, switched Day Care leveling to real `expForLevel` + `recomputePokemonStats`, preserved stationary legendaries when fleeing (`'fled'`/`'enemy_fled'`), added vertical scrolling to `ChoiceMenu` and expanded `HM02 Fly` to all 17 `canFly` towns/Frontier, replaced auto-pop Day Care / Move Deleter / Game Corner flows with interactive choice pickers, added Battle Frontier BP Exchange clerk, and added Desert Ruins (Regirock), Island Cave (Regice), Ancient Tomb (Registeel), and Birth Island (Deoxys) bringing maps to 130 total.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **107 / 107 passing** (9 suites) / `npm run build` clean / `node scripts/cdp_visual_check.mjs` 42 screenshots, 0 console errors, 0 HTTP errors.
- **Notes for next agent:** `main` branch remains at `1e3e15b`; active completed work is on `deepseek-approach`.

### Wave 16 — Full `pret/pokeemerald` Source + WebAssembly Runtime Integration (2026-12-09)
- **Changed:** Added full `pokeemerald/` decompilation source tree (from `tripplyons/pokeemerald-wasm`, upstream `pret/pokeemerald` + WASM/native port) with `Makefile` / `tools/generate_wasm_assets.py` recursion & `python3` fallback fixes; compiled `public/pokeemerald.wasm` (12,284,899 bytes); created `src/wasm/{types,gbaBios,saveMigration,EmeraldWasmHost,index}.ts`, `src/wasm/EmeraldWasmHost.test.ts`, `src/main.ts`, `scripts/build_pokeemerald_wasm.mjs`, `scripts/cdp_wasm_verify.mjs`; updated `index.html`, `package.json`, `README.md`.
- **Why:** Replaced the active browser entrypoint with the complete, exact vanilla Pokémon Emerald codebase compiled to WebAssembly so future modifications (such as 1-button single-person mode) operate directly on real Emerald source/scripts/data.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **115 / 115 passing** (10 suites) / `npm run build` clean / `node scripts/cdp_wasm_verify.mjs` verified real Game Freak intro, Birch intro, Moving Truck (`mapGroup: 25, mapNum: 40`), and Littleroot Town (`mapGroup: 0, mapNum: 9, trainerId: 36288`) with 0 console or HTTP errors.
- **Notes for next agent:** `pokeemerald/src/m4a.c` tracks WASM song durations so audio-wait scripts never hang, while browser audio synthesis for the WASM build is currently silent/unwired. Use `npm run build:wasm` after editing C/data files in `pokeemerald/`.

### Wave 17 — WASM Audio Engine, Live RTC, SoftReset, & BIOS Completeness (2026-12-09)
- **Commit(s):** Uncommitted on `main` (ready for commit when desired)
- **Changed:** `src/wasm/{WasmAudioEngine,EmeraldWasmHost,gbaBios}.ts`, `src/wasm/EmeraldWasmHost.test.ts`, `src/main.ts`, `index.html`, `package.json`, `scripts/{build_wasm_audio,cdp_wasm_verify}.mjs`, `public/emerald-audio-{midis,cries}.bin`, `public/emerald-audio-index.json`, `pokeemerald/src/{m4a,sound,rtc,librfu_stwi,main}.c`, `README.md`, `PROGRESS_LOG.md`.
- **Why:** Wired full Web Audio MIDI + Pokémon cry playback (`610` songs / `388` cries) with persistent `#toggle-sound` (`Sound: On/Off`), live GBA RTC synchronization (`pokeemerald/src/rtc.c` + `EmeraldWasmHost.ts`), `A+B+Start+Select` SoftReset (`librfu_stwi.c` / `main.c` / `gbaBios.ts` / `EmeraldWasmHost.ts`, including mid-tick batch stop guard in `runFramesForTick`), and missing `ArcTan2`, `memcmp`, and `strcmp` WASM imports.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **118 / 118 passing** (10 suites) / `npm run build` clean / `node scripts/cdp_wasm_verify.mjs` verified title screen, `mudkip_starter.txt` replay through Littleroot outside + Mudkip Lv.5 vs Zigzagoon Lv.2 battle, SoftReset, RTC minutes, audio preload, and 390×844 mobile layout with 0 console or HTTP errors.
- **Notes for next agent:** Run `npm run build:wasm` after editing C/script sources in `pokeemerald/`, and `npm run build:audio` if MIDI/cry assets under `pokeemerald/sound/` change.

### Wave 18 — Option B Complete (`TKT-01`–`TKT-11`) & `RenderTiled` Priority Fix (2026-12-21)
- **Commit(s):** `cd6b1a9` (Waves 16–17 + Option B fixes) + uncommitted `wasm_display.c` / `public/pokeemerald.wasm` / `PROGRESS_LOG.md`
- **Changed:** `pokeemerald/src/wasm_display.c` (`RenderTiled` equal-priority BG loop reversed `BG3 → BG2 → BG1 → BG0` so `BG0` Contest contestant cards/text render above `BG2`), rebuilt `public/pokeemerald.wasm` (`12,305,579` bytes), updated `PROGRESS_LOG.md`. Earlier Option B tickets in `cd6b1a9` fixed `contest_ai_scripts.s` + `wasm_asm_data.py` (`TKT-01`), 10 `SetPokemonCry*`/`IsPokemonCryPlaying` cry timing stubs (`TKT-02`), DirectSound `156` samples / `195` voicegroups / PSG audio synthesis (`TKT-03`), fadeouts/cry modes/pitch bends/Safari unlock (`TKT-04`), Timer 1 `WasmGetMicros` entropy (`TKT-05`), `HBlankIntr`/`VCountIntr`/32-bit HBlank DMA (`TKT-06`), `OBJWIN`/`REG_MOSAIC`/forced blank/Mode 5 (`TKT-07`), `RtcReset`/`RegisterRamReset`/`CpuFastSet`/sector 4 `0x0f08` (`TKT-08`), shell error toast/quota/retry/unlimited budget/`stop()` cleanup (`TKT-09`), and hybrid touch + landscape cap + D-pad thumb-slide + focus-aware `Space`/`Enter` (`TKT-10`).
- **Why:** Closed every ticket from the independent cross-check audit so vanilla Pokémon Emerald runs cleanly as the foundation for a 1-button first-person GBA-style mode; fixed the final visual PPU defect found during `TKT-11` Contest verification (`WIN_CONTESTANT0_NAME..3` obscured by `BG2`).
- **Verification:** `npm run build:wasm` exit 0 (`12,305,579` B) / `npx tsc --noEmit` 0 errors / `npm test` **136 / 136 passing** (12 suites) / `npm run build` clean / `node scripts/cdp_wasm_verify.mjs` exit 0 (`0` console/HTTP errors) / `tkt11_e2e_verify.mjs` exit 0:
  - Trainer ID entropy: `6/6` unique non-multiple-of-64 (`[49582, 1726, 10147, 3617, 65446, 6214]`, mod 64 `[46, 62, 35, 33, 38, 6]`).
  - Cry ducking: `duckDurationFrames: 33` (`frame 26680 → 26713`), `610` songs / `388` cries / `156` samples (`770,820` B) / `195` voicegroups.
  - Save/Continue reload: saved Birch's Lab `(6, 6, mapGroup 1, mapNum 4, trainerId 63355, starterMon 2)` and reloaded cleanly.
  - Pokémon Contest: completed 5 rounds (`returnedToOverworld: true`), visually confirmed all 4 contestant cards (`RONAR / MARIAH`, `RIKELEC / CHANCE`, `WHIRIS / SYDNEY`, `A / AAAAAAA`) and appeal text render properly in `tkt11_01_contest_appeal.png`.
  - Shell/Mobile: invalid `.sav` & `QuotaExceededError` persisted in `#wasm-error`, focus-aware `Space` toggled mute without pressing `A`, D-pad thumb-slide (`right → up → release`) worked, mobile portrait (`390×844`) and landscape (`844×390`) had zero overflow and `0` button overlaps, `0` console/HTTP errors.
- **Notes for next agent:** Ready to implement the **1-button first-person GBA-style mode** directly on top of `pokeemerald/` + `src/wasm/EmeraldWasmHost.ts` (reading live exported symbols like `gSaveBlock1Ptr`, `gMapHeader`, `gObjectEvents`, tilesets, and palettes directly from WASM memory).

### Wave 19 — 1-Button First-Person GBA-Style Mode (2026-12-21)
- **Commit(s):** Uncommitted on `main` on top of `58b0113`
- **Changed:** `src/wasm/FirstPersonRenderer.ts`, `src/wasm/FirstPersonRenderer.test.ts`, `src/wasm/EmeraldWasmHost.ts`, `src/main.ts`, `index.html`, `README.md`, `PROGRESS_LOG.md`.
- **Why:** Built the requested 1-button toggle between standard 2D vanilla Pokémon Emerald and a crisp `240×160` GBA-style first-person 3D mode reading live metatile grids (`gBackupMapLayout` incl. route connections), VRAM tiles (`0x06000000`), live faded palettes (`0x05000000`), animated OBJ sprites (`gObjectEvents` + `gSprites` + `0x06010000`), top-right minimap, and real `BG0` UI (`0x06008000` / `0x0600F800` dialogue boxes & START menu) directly from `public/pokeemerald.wasm` with zero C rebuild required.
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **139 / 139 passing** (13 suites) / `npm run build` clean / headless Chrome E2E verified Littleroot Town 3D outdoor sky/clouds/houses/signs/NPCs, `MOM:` & `"There are no items."` `BG0` dialogue overlays, `START` menu overlay in Moving Truck, and automatic 2D fallback on title screen & Mudkip vs Zigzagoon battle (`0` console/HTTP errors).
- **Notes for next agent:** Next great polish upgrades: 1) vertical multi-tile facade stacking for 2-story houses/trees outdoors, 2) mouse/touch swipe look or optional strafing on `Q`/`E`, and 3) Route 101 battle arena backdrop tinting if desired in 3D mode.

### Wave 20 — WebGL2 Voxel Renderer Polish, Attribution & Cleanup (2026-12-21)
- **Commit(s):** Uncommitted on `main` on top of `58b0113`
- **Changed:** `src/wasm/VoxelWebGLRenderer.ts`, `src/wasm/voxelAtlas.ts`, `src/wasm/voxelSceneBuilder.ts`, `src/wasm/emeraldTilesetRules.ts`, `src/wasm/FirstPersonRenderer.ts`, `src/wasm/FirstPersonRenderer.test.ts`, `src/wasm/EmeraldWasmHost.ts`, `scripts/gen_emerald_tileset_rules.mjs`, `README.md`, `PROGRESS_LOG.md`.
- **Why:** Fixed remaining visual/cleanup defects in the WebGL2 voxel renderer (`VoxelWebGLRenderer.ts`, `voxelAtlas.ts`, `voxelSceneBuilder.ts`, `emeraldTilesetRules.ts`, generated by `scripts/gen_emerald_tileset_rules.mjs`):
  1. Added `computeOutdoorDoorCamZ` pullback framing so standing on (or directly south of) an outdoor house door facing north frames the full wooden door, trim, doorknob, and flanking walls instead of pressing against a flat slab, while clamping against south blockers and preserving exit clearance.
  2. Added subtle horizontal clapboard siding courses, corner trim pilasters, and Emerald-palette framed side windows to windowless outdoor house side walls; replaced blurry radial sky clouds with crisp quantized pixel-art stepped clouds and pixel sun disc; added `readMapBorderBlocks` so outdoor `0x03ff` padding tiles render `mapLayout->border` (restoring Littleroot Town's west/east/south tree border).
  3. Removed water-ripple / sea-boulder tiles (`0x150..0x184`) from `GENERAL_OUTDOOR_RULE.cliff` and added `analyzeWaterTilePixels` water-adjacent reclassification (`water` ripples + stepped non-blue `seaRock` boulders seated over flat water) to eliminate vertical blue-water cliff cubes on Route 103.
  4. Added vertical `upCell` stacking on exposed interior side faces so protruding cabinets (e.g. May's House 1F) no longer stretch single bottom tiles floor-to-ceiling.
  5. Implemented full `VoxelWebGLRenderer.dispose()` resource cleanup (`deleteTexture`, `deleteBuffer`, `deleteVertexArray`, `deleteFramebuffer`, `deleteRenderbuffer`, `deleteProgram`, `deleteShader`), clearing refs and skipping GL deletes on lost contexts; wired `FirstPersonRenderer.dispose()` into `EmeraldWasmHost.stop()` and `attachWebGLCanvas(null)`.
  6. Documented MIT attribution (`DJMAccie/pokemon-emerald-3d-voxel-mod`, `gradenGnostic/pokeemerald-multiplatform` as MIT design references; explicitly confirming no `CC BY-NC-SA 4.0` code from `bravely-emerald` or unlicensed code from `tripplyons/pokeemerald-3d` was copied).
- **Verification:** `npx tsc --noEmit` 0 errors / `npm test` **150 / 150 passing** (13 suites) / `npm run build` clean / headless Chrome WebGL2 review probe (`0` console errors, `0` console warnings, `0` failed requests, `?view=3d` non-persistent in `localStorage`, real `BG0` `START` menu composited over 3D scene, Route 103 sea rocks clean, Littleroot door step & west border trees verified, auto-2D battle fallback & toggle-back-2D verified).

---

## 5. Known Gaps / Good Next Tasks

1. **First-Person Visual Upgrades (Optional):** Multi-tile stacked house facades/trees outdoors, smooth mouse-drag/touch-swipe turning, and dedicated first-person `L`/`R` strafing option.
2. **Optional commit of Wave 19** — Commit the clean Wave 19 files on `main`.

---

## 6. Append Template

Copy this when you finish a session:

```markdown
### Wave N — <short title> (YYYY-MM-DD)
- **Commit(s):** `<sha>` / uncommitted
- **Changed:** <files/areas>
- **Why:** <bug or goal>
- **Verification:** typecheck 0 / tests X-Y / build clean
- **Notes for next agent:** <gotchas, follow-ups>
```
