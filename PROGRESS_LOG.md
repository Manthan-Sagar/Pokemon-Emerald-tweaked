# Pokémon Emerald Web — Post-Handoff Progress Log

> **Purpose:** Track everything that happened **after** [HANDOFF.md](HANDOFF.md) was written, so the next human or subagent can pick up without re-reading the whole thread history.
>
> **Companion docs:**
> - [HANDOFF.md](HANDOFF.md) — architecture + state at commit `08f78cf` (Wave 3).
> - [SWARM_LOG.md](SWARM_LOG.md) — swarm activity through Wave 5.
> - **This file** — Wave 4 onward, plus the live working-tree state. Append a new entry here after every work session.

---

## 0. Current Status Snapshot (last updated 2026-11-28)

| Item | Value |
|---|---|
| Branch | `main` (ahead of `origin/main` by 1 commit) |
| Last commit | `849e155` — `chore(render,assets): commit Wave 5 cleaned tileset PNGs and overworld base` |
| Working tree | **Dirty** — 37 modified files (render, audio, UI, assets, one script). Nothing reset or stashed. |
| Typecheck | `npx tsc --noEmit` → **0 errors** |
| Tests | **75 / 75 passing** across 8 suites |
| Production build | `npm run build` → **clean** (`dist/assets/index-*.js` ≈ 775 kB, 185 kB gzip) |
| Gameplay coverage | Littleroot → Route 101/103 → Petalburg → Rustboro → Dewford → Slateport → Mauville (Gyms 1–3) + Sky Pillar summit |

> ⚠️ **Do not run `git reset`, `git checkout -- .`, or `git clean` on this repo.** The dirty working tree *is* the latest work (Wave 6). Commit it before any risky operation.

### Test breakdown (8 files, 75 tests)

| Suite | Tests |
|---|---|
| `src/core/core.test.ts` | 4 |
| `src/data/data.test.ts` | 7 |
| `src/engine/battle.test.ts` | 15 |
| `src/world/world.test.ts` | 9 |
| `src/audio/audio.test.ts` | 12 |
| `src/render/render.test.ts` | 10 |
| `src/ui/ui.test.ts` | 15 |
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

### Wave 6 — Visual fidelity pass (2026-11-28, **uncommitted**)
The current dirty tree. Focus: make the canvas actually read as Emerald instead of "close enough".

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

---

## 2. Working-Tree Inventory (Wave 6, uncommitted)

```
public/assets/emerald/tilesets/  13 PNGs re-cleaned
scripts/extract_emerald_midi.py  register clamp + melodic quantizer
src/audio/                       WebAudioController, emeraldMidiTracks, sfx, synth, audio.test
src/render/                      battleRenderer, overworldRenderer, overworldTiles,
                                 pokemonSprites, render.test
src/ui/                          Bag, BattleSceneController, DialogueOverlay, Intro,
                                 MoveLearn, Party, PcBox, Pokedex, Shop, Title,
                                 TrainerCard, primitives, ui.test
```

Suggested commit split when you commit:
1. `feat(render): 9-slice buildings, battle shadows, tileset cleanup`
2. `fix(ui): layout clipping, fallback item icons, title/intro polish`
3. `fix(audio): MIDI register clamping, synth envelopes, track validation`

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

1. **Commit Wave 6** (see split above) — the tree has been dirty across a quota interruption.
2. **Live playtest Wave 6** — re-run `node scripts/cdp_visual_check.mjs` and eyeball roofs, doors, battle shadows, and the title screen.
3. **World expansion past Mauville** — Route 111 desert, Fallarbor, Mt. Chimney, Lavaridge (Gym 4 Flannery), Route 105–109 sea routes.
4. **Mobile touch D-pad** — `InputManager` already exposes `pressButton`/`releaseButton`/`tapButton`.
5. **Bundle size** — 775 kB single chunk; split by screen or lazy-load audio/render modules if it matters.
6. **Save migration** — no version field in `localStorage` saves yet; adding one is cheap insurance.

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
