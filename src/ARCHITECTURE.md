# Pokémon Emerald Web Edition — Architecture & Ownership

Native **240×160** GBA pixel-canvas architecture built with strict TypeScript, Vite, and Vitest.

## Module Dependency Hierarchy

Dependencies flow strictly downward (no circular imports between peer Wave 2 modules):

```text
src/types/        (Pure TypeScript contracts — zero runtime deps)
   ▲
src/core/         (RNG, save/load, input manager, gameState & Gen 3 stat/EXP math)
   ▲
src/data/         (Static Hoenn species, moves, items, type chart)
   ▲
   ├── src/engine/  (Pure Gen 3 battle simulator, AI, catch & EXP/evolution logic)
   ├── src/world/   (Emerald maps, NPCs, trainers, warps, encounters, story scripts)
   ├── src/render/  (240x160 Canvas renderer, tiles, overworld/battle sprites, animations)
   ├── src/audio/   (Web Audio chiptune BGM sequencer & synthesized SFX)
   └── src/ui/      (Title/intro, dialogue box, HUD, party/bag/pokedex/shop/PC/battle menus)
          ▲
     src/App.ts     (Top-level game loop, scene router, system integration)
```

## Wave Ownership

### Wave 1 (Architect)
- Root configs: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `index.html`
- `src/types/*` — `pokemon.ts`, `battle.ts`, `world.ts`, `game.ts`, `ui.ts`, `index.ts`
- `src/core/*` — `rng.ts`, `save.ts`, `input.ts`, `gameState.ts`, `index.ts`, `core.test.ts`
- `src/ARCHITECTURE.md`

### Wave 2 (Parallel Module Owners)
Each Wave 2 worker owns **only** its assigned directory (plus unit tests inside that directory):
- `src/data/` — Gen 3 type chart, moves, items, and Hoenn species definitions (starters + Littleroot through Mauville + Rayquaza).
- `src/engine/` — Pure functional Gen 3 battle engine (`createBattleState`, `executeTurn`, trainer AI, damage, catch rate, EXP, level-up, evolution). Consumes `BattleState`, `BattleAction`, `Rng` and emits `BattleEvent[]`.
- `src/world/` — All Hoenn maps from Littleroot Town through Mauville City (+ Sky Pillar / endgame), tile collision helpers, encounter tables, trainer configs, and Emerald story scripts (Birch rescue, Wally tutorial, Rival #1 & #2, Roxanne, Brawly, Wattson, Team Aqua).
- `src/render/` — `240x160` crisp Canvas 2D renderer, tileset drawing, player/NPC sprites, procedural front/back Pokémon pixel sprites (driven by `SpeciesVisualHint`), battle backgrounds, weather & BattleEvent animations.
- `src/audio/` — Web Audio API chiptune BGM & SFX implementation satisfying `AudioController`.
- `src/ui/` — GBA window-frame renderer, 8px bitmap/crisp text, dialogue box, Start menu, Battle HUD/commands, Party, Bag, Pokédex, Mart, PC, Starter briefcase selection, Move learn & Evolution scenes.

### Wave 3 (Architect Integration)
- `src/App.ts` — Wires `InputManager`, `AudioController`, `Renderer`, `PlayerSaveState`, overworld controller, script runner, battle engine, and all `GameScene` screens into the `requestAnimationFrame` loop.

## Windows Worktree `node_modules` Sharing

When Wave 2 workers run in isolated git worktrees (`workspace: "share"`), do **not** run duplicate slow `npm install` calls if the main workspace already has `node_modules/`. Link it via a Windows directory junction (no admin privileges required):

```powershell
cmd /c mklink /J node_modules "C:\Users\manth\.t3\projects\basics\node_modules"
```

Verify TypeScript and Vitest inside a worktree with:

```powershell
npx tsc --noEmit && npx vitest run
```
