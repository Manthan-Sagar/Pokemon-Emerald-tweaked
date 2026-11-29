# Pokémon Emerald Web — Post-Handoff Progress Log

> **Purpose:** Track everything that happened **after** [HANDOFF.md](HANDOFF.md) was written, so the next human or subagent can pick up without re-reading the whole thread history.
>
> **Companion docs:**
> - [HANDOFF.md](HANDOFF.md) — architecture + state at commit `08f78cf` (Wave 3).
> - [SWARM_LOG.md](SWARM_LOG.md) — swarm activity through Wave 5.
> - **This file** — Wave 4 onward, plus the live working-tree state. Append a new entry here after every work session.

---

## 0. Current Status Snapshot (last updated 2026-11-30)

| Item | Value |
|---|---|
| Branch | `deepseek-approach` (tracks `origin/deepseek-approach`) |
| Last code commit | `987dd2d` — `feat(app): add touch controls, save version guard, and chunk splitting` |
| Working tree | **Clean** after Wave 7 + backlog docs |
| Typecheck | `npx tsc --noEmit` → **0 errors** |
| Tests | **81 / 81 passing** across 9 suites |
| Production build | `npm run build` → **clean**; 7 hashed chunks, largest `audio` 174 kB (31 kB gzip) |
| Gameplay coverage | Littleroot → Route 101/103 → Petalburg → Rustboro → Dewford → Slateport → Mauville (Gyms 1–3) → Route 111/112 → Lavaridge (Gym 4 Flannery) + Sky Pillar summit |
| Next backlog | [NEXT_CHUNKS.md](NEXT_CHUNKS.md) — 24 small chunks (C01–C24) |

> ⚠️ **Do not run `git reset`, `git checkout -- .`, or `git clean` on this repo.** Wave 6 is committed on `main`; Wave 7 is committed on `deepseek-approach`. Treat any dirty tree as someone's active work.

### Test breakdown (9 files, 81 tests)

| Suite | Tests |
|---|---|
| `src/core/core.test.ts` | 4 |
| `src/data/data.test.ts` | 7 |
| `src/engine/battle.test.ts` | 15 |
| `src/world/world.test.ts` | 9 |
| `src/audio/audio.test.ts` | 12 |
| `src/render/render.test.ts` | 10 |
| `src/ui/ui.test.ts` | 15 |
| `src/app/touchControls.test.ts` | 6 |
| `src/App.test.ts` | 3 |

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

---

## 5. Known Gaps / Good Next Tasks

> **Detailed AI-ready chunk backlog:** [NEXT_CHUNKS.md](NEXT_CHUNKS.md). Tell the next agent to do one chunk (for example `C01`) and stop.

1. **Continue the Hoenn arc** — Fallarbor Town, Mt. Chimney, Jagged Pass, Routes 105–109 sea routes, and Gyms 5+ (Norman, Winona, Tate & Liza, Wallace/Juan).
2. **Lavaridge extras** — hot-spring egg event, herb shop, and the canonical **TM50 Overheat** (the move/item are not implemented yet; Flannery currently rewards TM35 Flamethrower).
3. **Unique BGM** — Route 111/112 reuse `route_110`, and Lavaridge reuses `mauville`. Add dedicated `AudioTrackId`s when composing new tracks.
4. **Flannery art** — her overworld/battle sprite currently uses the generic `lass` fallback; a dedicated asset would improve fidelity.
5. **Deeper live checks** — the CDP script reaches the Flannery battle; extend it to finish the battle, verify the Heat Badge flag, and exercise save migration.
6. **Touch polish** — test landscape/tablet breakpoints and optional haptics; current overlay targets coarse pointers only.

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
