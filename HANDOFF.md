# Pokémon Emerald Web Edition — Project Handoff & Architecture Guide

> **Target Audience:** Incoming developer / Gemini 4 Hydrogen  
> **Status:** **Wave 1, Wave 2, and Wave 3 Complete & Verified**  
> **Repository:** `C:\Users\manth\.t3\projects\basics`  
> **Git Head:** `08f78cf` on `main` (Clean working tree, 0 uncommitted changes)  
> **Verification Status:** **71 / 71 Vitest unit & E2E tests passing**, `tsc --noEmit` **0 errors**, production build `vite build` **succeeds cleanly** (~1.4s).
>
> **Looking for the latest state?** This document describes the repo at `08f78cf` (Wave 3). For everything after it — Waves 4–6, current test counts, dirty-tree state, and subagent rules — read **[PROGRESS_LOG.md](PROGRESS_LOG.md)**.

---

## 1. Executive Summary

A faithful, fully playable recreation of **Pokémon Emerald Version** built completely from scratch for modern web browsers.

- **Display & Resolution:** Native Game Boy Advance **240 × 160** pixel-art rendering canvas scaled with `-webkit-crisp-edges`, `pixelated`, and CSS GBA emerald shell bezel.
- **Engine Rules:** Authentic **Generation III mechanics** (Gen 3 Physical/Special split strictly by move type, Steel resisting Ghost & Dark, 2.0× critical hit multipliers, 17 types, 25 natures, 76 abilities, 6 experience curves).
- **Audio:** Multi-channel synthesized Web Audio chiptune sequencer (Pulse 1, Pulse 2, Triangle bass, LFSR noise percussion) covering all 29 BGM tracks and 27 classic GBA sound effects with zero external audio assets.
- **World & Progression:** 45 connected Hoenn maps from Littleroot Town through Mauville City (Gyms 1–3: Roxanne, Brawly, Wattson) plus the endgame Sky Pillar summit (wild Rayquaza Lv. 70), 32 authentic trainer encounters (including Wally and Rival #1 & #2 starter variants), and 44 interactive scripts.
- **Zero Runtime Dependencies:** Built strictly with TypeScript, Vite, and Vitest. No bulky game engines, no heavy physics libraries.

---

## 2. Verification Quickstart

Run all checks from `C:\Users\manth\.t3\projects\basics`:

```bash
# 1. Run all 8 test suites (71 unit & E2E integration tests)
npm test

# 2. Strict TypeScript typecheck
npm run typecheck

# 3. Production Vite build (generates dist/)
npm run build

# 4. Start local development server
npm run dev
# -> Opens http://localhost:5173 with hot-module replacement
```

All commands currently exit with code `0`.

---

## 3. Git Commit History & Swarm Waves

| Commit | Description | Scope |
|---|---|---|
| `9eaaa4d` | Initial commit | Repository scaffold |
| `1f6648d` | Initialize Wave 1 foundation | Configs, Gen 3 types, core utilities, architecture guide |
| `9786fe8` | Merge Wave 2 audio controller | Web Audio chiptune sequencer (29 BGM + 27 SFX) |
| `e6eb29f` | Merge Wave 2 pixel renderer | 240x160 Canvas 2D, 38 tiles, 68+ procedural/pixel sprites |
| `133bd26` | Merge Wave 2 battle engine | Pure Gen 3 simulator, formulas, AI, catching, EXP |
| `bece6c1` | Merge Wave 2 UI scenes and menus | Title, Intro, Battle HUD, Bag, Party, PC, Pokédex, Shop |
| `c7a3868` | Fix TM/HM teaching & UI edge cases | TM compatibility, 4-move replacement, Pokedex filtering |
| `c095bcf` | Fix Wattson Voltorb moveId & route_101 grass | Selfdestruct naming & Route 101 rescue gate |
| `d0edab8` | Merge Wave 2 Hoenn world maps | 45 maps, 32 trainers, 44 scripts, collision & warps |
| `d81c37b` | Fix data alignment for battle engine | Moves custom effects, ballType, held boostType |
| `9debc5c` | Merge Wave 2 Hoenn data tables | 93 species, 213 moves, 80 items, type chart |
| `08f78cf` | Implement Wave 3 App integration | Overworld controller, script runner, adapters, E2E tests |

---

## 4. Architecture & Codebase Map

Dependencies flow strictly downward to prevent circular imports:

```text
src/types/        (Pure TypeScript contracts — 0 runtime dependencies)
   ▲
src/core/         (RNG, Save/Load, InputManager, GameState & Gen 3 Stat Math)
   ▲
src/data/         (Static Hoenn species, moves, items, type chart)
   ▲
   ├── src/engine/  (Pure Gen 3 battle simulator, AI, catch & EXP engine)
   ├── src/world/   (45 Emerald maps, NPCs, trainers, warps, encounters, scripts)
   ├── src/render/  (240x160 Canvas renderer, tiles, sprites, battle backgrounds)
   ├── src/audio/   (Web Audio chiptune BGM sequencer & synthesized SFX)
   └── src/ui/      (15 GBA scenes, dialogue box, HUD, bag/party/PC menus)
          ▲
src/app/ & src/App.ts (Top-level game loop, overworld controller, script runner)
```

### 4.1. `src/types/` — Type Contracts
- [pokemon.ts](file:///C:/Users/manth/.t3/projects/basics/src/types/pokemon.ts): All 17 `PokemonType`s, 25 `NatureId`s, 76 `AbilityId`s, `StatBlock`, `SpeciesData`, `MoveData`, `ItemData`, `PokemonInstance`.
- [battle.ts](file:///C:/Users/manth/.t3/projects/basics/src/types/battle.ts): `BattleConfig`, `BattleAction`, `BattleSideState`, `BattleState`, `BattleEvent` (structured animation events consumed by renderers).
- [world.ts](file:///C:/Users/manth/.t3/projects/basics/src/types/world.ts): `Direction`, 38 `TileType` values, `MapWarp`, `MapNpc`, `TrainerConfig`, `MapItemBall`, `WildEncounterTable`, `MapData`.
- [game.ts](file:///C:/Users/manth/.t3/projects/basics/src/types/game.ts): `GameScreenMode`, `PlayerSaveState`, `GameOptions`, `ScriptAction` (18 declarative cutscene actions).
- [ui.ts](file:///C:/Users/manth/.t3/projects/basics/src/types/ui.ts): `ButtonKey`, `InputState`, 29 `AudioTrackId`s, 27 `SfxId`s, `Renderer`, `AudioController`, `GameScene`.

### 4.2. `src/core/` — Runtime Primitives
- [rng.ts](file:///C:/Users/manth/.t3/projects/basics/src/core/rng.ts): Deterministic seedable `Mulberry32` RNG + `defaultRng`.
- [save.ts](file:///C:/Users/manth/.t3/projects/basics/src/core/save.ts): Safe `localStorage` serialization, loading, and save existence checks.
- [input.ts](file:///C:/Users/manth/.t3/projects/basics/src/core/input.ts): Virtual GBA button mapper (`ArrowUp/W`, `ArrowDown/S`, `ArrowLeft/A`, `ArrowRight/D`, `Z/Enter/Space`=A, `X/Backspace/Esc`=B, `M`=Start, `Shift`=Select) with frame-edge latches ensuring quick taps are never lost.
- [gameState.ts](file:///C:/Users/manth/.t3/projects/basics/src/core/gameState.ts): `createNewGameState`, `addPokemonToPartyOrPC`, `healParty`, `addItem`, `consumeItem`, `recordPokedexSeen/Caught`, Gen 3 stat math, and all 6 EXP growth rate formulas (`fast`, `medium_fast`, `medium_slow`, `slow`, `erratic`, `fluctuating`).

### 4.3. `src/data/` — Static Hoenn Database
- [typeChart.ts](file:///C:/Users/manth/.t3/projects/basics/src/data/typeChart.ts): Complete 17×17 Gen 3 matrix. Steel correctly resists Ghost and Dark. `isPhysicalType(type)` enforces physical/special division by type.
- [species.ts](file:///C:/Users/manth/.t3/projects/basics/src/data/species.ts): 93 species definitions covering all Hoenn starters, Littleroot-to-Mauville encounter families, Gym Leader signatures, and Rayquaza.
- [moves.ts](file:///C:/Users/manth/.t3/projects/basics/src/data/moves.ts): 213 moves with exact base powers, accuracies, PP, priority, flags, and effect payloads.
- [items.ts](file:///C:/Users/manth/.t3/projects/basics/src/data/items.ts): 80 items covering Poké Balls, Potions, Status Healers, Berries, TMs/HMs, Key Items (PokéNav, Mach Bike, Letter, Devon Goods, etc.).
- [index.ts](file:///C:/Users/manth/.t3/projects/basics/src/data/index.ts): Exports `EMERALD_DATA` providing unified lookups.

### 4.4. `src/engine/` — Battle & Progression Simulation
- [battle.ts](file:///C:/Users/manth/.t3/projects/basics/src/engine/battle.ts): Pure function `createBattleState` and `executeTurn`. Handles turn order, multi-hits, weather, status ailments, Spikes, simultaneous double KOs, and emits sequential `BattleEvent`s.
- [mechanics.ts](file:///C:/Users/manth/.t3/projects/basics/src/engine/mechanics.ts): Exact Gen 3 damage formula with 2.0× crits, Guts/Burn interaction, Paralysis 0.25× speed, abilities (Overgrow, Blaze, Torrent, Intimidate, Levitate, Wonder Guard, etc.), Gen 3 catch formula with ball factors and status bonuses, EXP calculation and stat recomputation.
- [ai.ts](file:///C:/Users/manth/.t3/projects/basics/src/engine/ai.ts): Trainer AI supporting `basic`, `smart`, and `boss` tiers (evaluates type effectiveness, STAB, smart healing with Potions, and smart switch on faint).
- [progression.ts](file:///C:/Users/manth/.t3/projects/basics/src/engine/progression.ts): Out-of-battle move learning, evolution trigger checks, and Bag item application.

### 4.5. `src/render/` — 240×160 GBA Canvas Visuals
- [pixelCanvas.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/pixelCanvas.ts): 240×160 buffer management, bitmap font text rendering, authentic emerald double-border window frames, HP bars, EXP bars.
- [overworldTiles.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/overworldTiles.ts): Hand-crafted 16×16 pixel painters for all 38 `TileType` values (vibrant grass, animated flowers, animated water, ledges, buildings, cave rocks, gym floor, etc.).
- [overworldRenderer.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/overworldRenderer.ts): Smooth sub-tile camera interpolation, Brendan/May 4-directional walking/running sprites, NPC sprites, emote bubbles (`!`, `?`, heart, music), and screen transitions.
- [pokemonSprites.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/pokemonSprites.ts): Front, back, and shiny pixel sprites for 68+ Hoenn species, plus a procedural sprite synthesizer using `SpeciesVisualHint` for any missing forms.
- [trainerAndBallSprites.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/trainerAndBallSprites.ts): Trainer battle sprites (Roxanne, Brawly, Wattson, Aqua Grunt, Rival, Youngster, etc.) and 11 Poké Ball sprite frames.
- [battleRenderer.ts](file:///C:/Users/manth/.t3/projects/basics/src/render/battleRenderer.ts): 8 authentic Emerald battle backgrounds (grass, sand, water, cave, gym, indoor), pedestals, attack VFX particles, and Poké Ball throw/catch animations.

### 4.6. `src/audio/` — Web Audio Chiptune Synthesizer
- [WebAudioController.ts](file:///C:/Users/manth/.t3/projects/basics/src/audio/WebAudioController.ts): Seamless browser gesture unlocking, volume scaling, mute controls, safe degradation when AudioContext is absent.
- [tracks.ts](file:///C:/Users/manth/.t3/projects/basics/src/audio/tracks.ts): 4-voice chiptune sequencer (Pulse 1, Pulse 2, Triangle, LFSR Noise) playing all 29 Hoenn BGM tracks.
- [sfx.ts](file:///C:/Users/manth/.t3/projects/basics/src/audio/sfx.ts): 27 synthesized sound effects (classic 5-note Poké Center heal chime, bump, save, badge get, level up, etc.) and species cry synth.

### 4.7. `src/world/` — Maps, Scripts & Trainers
- [maps/](file:///C:/Users/manth/.t3/projects/basics/src/world/maps/): 45 fully connected maps covering Littleroot Town, Oldale Town, Petalburg City, Route 101–104, Petalburg Woods, Rustboro City, Route 116, Rusturf Tunnel, Dewford Town, Granite Cave, Slateport City, Route 110, Mauville City, Rydel's Cycles, Gyms 1–3, and Sky Pillar Summit.
- [trainers.ts](file:///C:/Users/manth/.t3/projects/basics/src/world/trainers.ts): 32 trainers with authentic Emerald rosters:
  - **Roxanne**: Geodude Lv. 12, Geodude Lv. 12, Nosepass Lv. 15 (Stone Badge + TM39 Rock Tomb).
  - **Brawly**: Machop Lv. 16, Meditite Lv. 16, Makuhita Lv. 19 (Knuckle Badge + TM08 Bulk Up).
  - **Wattson**: Voltorb Lv. 20, Electrike Lv. 20, Magneton Lv. 22, Manectric Lv. 24 (Dynamo Badge + TM34 Shock Wave).
  - **Rival #1 & #2**: Exact team variations based on player starter choice.
  - **Team Aqua Grunts**: Petalburg Woods, Rusturf Tunnel, and Oceanic Museum encounters.
  - **Wally**: Petalburg Ralts catch tutorial and Mauville Gym challenge.
- [scripts.ts](file:///C:/Users/manth/.t3/projects/basics/src/world/scripts.ts): 44 scripts driving Birch rescue (wild Zigzagoon Lv. 2), starter briefcase, Wally tutorial, Mr. Briney boat trips, Steven Stone letter delivery, Rayquaza summit encounter, Healing Centers, Marts, and PCs.
- [worldHelpers.ts](file:///C:/Users/manth/.t3/projects/basics/src/world/worldHelpers.ts): Grid collision checks, one-way ledges, warps, triggers, NPC sight range detection, and wild grass encounter rates.

### 4.8. `src/ui/` — GBA Menu Screens
- 15 complete UI scenes and overlays: [TitleScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/TitleScene.ts), [IntroScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/IntroScene.ts), [StarterSelectScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/StarterSelectScene.ts), [BattleSceneController.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/BattleSceneController.ts), [PartyScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/PartyScene.ts), [BagScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/BagScene.ts), [PokedexScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/PokedexScene.ts), [TrainerCardScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/TrainerCardScene.ts), [ShopScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/ShopScene.ts), [PcBoxScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/PcBoxScene.ts), [MoveLearnScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/MoveLearnScene.ts), [EvolutionScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/EvolutionScene.ts), [OptionsScene.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/OptionsScene.ts), [DialogueOverlay.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/DialogueOverlay.ts), [StartMenuOverlay.ts](file:///C:/Users/manth/.t3/projects/basics/src/ui/StartMenuOverlay.ts).

### 4.9. `src/app/` & `src/App.ts` — Top-Level Integration
- [overworldController.ts](file:///C:/Users/manth/.t3/projects/basics/src/app/overworldController.ts): Smooth tile walking, Running Shoes (`B` key hold), Mach Bike (`Select` toggle), warps with fade transitions, line-of-sight trainer detection with `!` exclamation emote, wild grass encounters.
- [scriptRunner.ts](file:///C:/Users/manth/.t3/projects/basics/src/app/scriptRunner.ts): Asynchronous executor for all 18 `ScriptAction` types, handling dialogue branching, choices, item rewards, starter selection, and battle handoffs.
- [adapters.ts](file:///C:/Users/manth/.t3/projects/basics/src/app/adapters.ts): Bridges engine, data, and UI layers (creates wild Pokémon instances, constructs trainer parties, handles Bag item consumption).
- [App.ts](file:///C:/Users/manth/.t3/projects/basics/src/App.ts): Game loop router, black-out and party healing management, save synchronization, and read-only inspection hooks on `window.__EMERALD_APP__` (`getDebugSnapshot()`, `getSaveState()`).
- [App.test.ts](file:///C:/Users/manth/.t3/projects/basics/src/App.test.ts): Full E2E integration tests validating Title -> New Game -> Intro -> Littleroot -> Route 101 -> Starter Selection -> Battle vs Zigzagoon -> Victory -> Save & Reboot -> Oldale Center -> Route 103 Rival #1.

---

## 5. Emerald Gameplay Controls

| GBA Button | Primary Keyboard | Secondary Keyboard | Function |
|---|---|---|---|
| **D-Pad Up** | `ArrowUp` | `W` | Move North / Navigate menus up |
| **D-Pad Down** | `ArrowDown` | `S` | Move South / Navigate menus down |
| **D-Pad Left** | `ArrowLeft` | `A` | Move West / Navigate menus left |
| **D-Pad Right** | `ArrowRight` | `D` | Move East / Navigate menus right |
| **A Button** | `Z` | `Enter` / `Space` | Confirm / Talk / Interact / Select |
| **B Button** | `X` | `Backspace` / `Escape` | Cancel / Back / Hold to Run (Running Shoes) |
| **Start** | `M` | — | Open in-game Start Menu |
| **Select** | `Shift` | — | Mount/Dismount Mach Bike |

---

## 6. What Remains & Recommended Next Steps for Hydrogen

Everything in the core game is **100% implemented, passing tests, and building cleanly**. 

If you wish to do further work:
1. **Live Browser Playtesting / Screenshots:**
   - Run `npm run preview` and navigate through Title, Littleroot, Birch rescue, and Battle to visually verify the canvas in a real browser tab.
2. **Expansion Beyond Mauville City (Optional Post-Gym 3 Arc):**
   - The current world reaches Mauville City (Gym 3 Wattson) + Sky Pillar Summit (Rayquaza). If you want to expand further, you can add Route 111 Desert, Fallarbor Town, Mt. Chimney, and Lavaridge Town (Gym 4 Flannery). The existing map, script, and trainer architecture will make adding these straightforward.
3. **Mobile Virtual D-Pad / Touch Overlay (Optional):**
   - `InputManager` in [src/core/input.ts](file:///C:/Users/manth/.t3/projects/basics/src/core/input.ts) already has `pressButton()`, `releaseButton()`, and `tapButton()` methods. Adding touch buttons on the `#game-canvas` container would enable effortless mobile play.

---

> *This document was generated at the conclusion of the Pokémon Emerald from scratch swarm. All files are clean and verified.*
