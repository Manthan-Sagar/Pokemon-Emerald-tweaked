# NEXT_CHUNKS — AI-ready backlog for the DeepSeek branch

> **Purpose:** Break the remaining Hoenn work into small, independently completable chunks. A new AI should be told to do **one chunk per session** (for example: “Do CHUNK C01 from NEXT_CHUNKS.md”).
>
> **Baseline:** branch `deepseek-approach` at `046bb60`, 81/81 tests passing, clean build.
> **Repo:** https://github.com/Manthan-Sagar/Pokemon-Emerald-tweaked

## How to use this file

1. Read [PROGRESS_LOG.md](PROGRESS_LOG.md) and the chunk you were assigned.
2. Implement **only that chunk**. Do not start the next chunk in the same run unless explicitly asked.
3. Keep the existing fallback paths (no runtime PNG decode in Vitest).
4. Run all gates before reporting done:
   ```bash
   npx tsc --noEmit
   npm test
   npm run build
   ```
5. Add a regression test for the chunk.
6. Append a short entry to `PROGRESS_LOG.md`, then commit and push to `deepseek-approach`.
7. **Never** run `git reset --hard`, `git checkout -- .`, `git stash`, or `git clean -fd`.

## Suggested prompt for the next AI

```text
Do CHUNK C01 from NEXT_CHUNKS.md in this repo.
Read the chunk, PROGRESS_LOG.md, and the referenced files first.
Implement only that chunk, add tests, run the three gates, update PROGRESS_LOG.md,
commit, and push to deepseek-approach. Do not start another chunk.
```

## Chunk index

| ID | Title | Size | Depends on |
|---|---|---|---|
| C01 | TM50 Overheat + Flannery reward | S | — |
| C02 | Lavaridge hot springs + herb shop | S | — |
| C03 | Wynaut egg event (optional) | M | — |
| C04 | Dedicated Flannery art | S/M | — |
| C05 | Unique BGM for Route 111/112/Lavaridge | M | — |
| C06 | Deeper CDP checks (badge + save migration) | S | C01 preferred |
| C07 | Touch controls: landscape/tablet polish | S | — |
| C08 | Route 113 | M | — |
| C09 | Fallarbor Town | M | C08 |
| C10 | Fallarbor story + Meteor Falls entrance | S | C09 |
| C11 | Mt. Chimney summit | M | — |
| C12 | Jagged Pass | M | C11 |
| C13 | Route 105/106 sea routes | M | — |
| C14 | Route 107/108 sea routes | M | C13 |
| C15 | Route 109 | S/M | C14 |
| C16 | Norman — Petalburg Gym 5 | S/M | — |
| C17 | Route 118/119 + Fortree City | M | C16 |
| C18 | Fortree Gym — Winona (Gym 6) | M | C17 |
| C19 | Routes 120/121 + Mossdeep City | M | C18 |
| C20 | Mossdeep Gym — Tate & Liza (Gym 7) | M | C19 |
| C21 | Routes 122–124 + Sootopolis City | M | C20 |
| C22 | Sootopolis Gym — Wallace/Juan (Gym 8) | M | C21 |
| C23 | Victory Road + Ever Grande City | M | C22 |
| C24 | Elite Four + Champion | L | C23 |

**S** ≈ one short session, **M** ≈ one focused session, **L** ≈ split further before starting.

---

# Phase 1 — Polish and correctness

## C01 — TM50 Overheat + Flannery reward

**Goal:** Make Flannery’s reward canonical (Heat Badge + TM50 Overheat).

**Files**
- `src/data/moves.ts`
- `src/data/items.ts`
- `src/world/trainers.ts`
- `src/world/scripts.ts`
- `src/world/world.test.ts`
- `src/data/data.test.ts` (only if a new assertion is useful)

**Steps**
1. Add move `overheat` next to `flamethrower`:
   - fire, special, power 140, accuracy 90, PP 5.
   - effect: `{ kind: 'stat_change', target: 'self', changes: { spa: -2 } }`.
   - Use `flamethrower`/existing self-drop moves as the template.
2. Add item `tm50_overheat` near the other TMs:
   - `effect: { kind: 'tm_hm', tmId: 'tm50', moveId: 'overheat' }`.
   - Match the price/sell conventions of `tm35_flamethrower`.
3. Change `leader_flannery.rewardItemId` to `tm50_overheat`.
4. Update `script_flannery_gym`:
   - dialogue says TM50 OVERHEAT.
   - `give_item` uses `tm50_overheat`.
5. Add `tm50_overheat` to `KNOWN_ITEM_IDS` in `src/world/world.test.ts`.
6. Add assertions that Flannery’s reward and script reference TM50.

**Acceptance**
- Flannery awards Heat Badge + TM50 after the battle.
- Overheat can be used in battle and lowers the user’s Sp. Atk by 2.
- Typecheck, tests, and build are clean.

---

## C02 — Lavaridge hot springs + herb shop

**Goal:** Make Lavaridge feel like a hot-spring town and add its herbal medicine shop.

**Files**
- `src/data/items.ts`
- `src/world/maps/lavaridge.ts`
- `src/world/scripts.ts`
- `src/world/world.test.ts`

**Steps**
1. Add herb items using the existing item effect shapes:
   - `energy_root` (heal), `energy_powder` (heal), `heal_powder` (heal), `revival_herb` (revive).
   - Mirror `potion`/`revive` for effect data and pricing.
2. Add a hot-spring NPC in `lavaridgeTown` near the water.
   - Script: dialogue, `play_sfx: 'heal'`, `heal_party`, thank-you line.
   - Script ID: `script_lavaridge_hot_spring`.
3. Add an herb-shop NPC (or a second shop script) with `open_shop` for the herbs.
   - Script ID: `script_lavaridge_herb_shop`.
4. Add the new item IDs to `KNOWN_ITEM_IDS` in `world.test.ts`.
5. Add a test asserting the hot-spring script contains `heal_party`.

**Acceptance**
- Talking to the hot-spring NPC fully heals the party.
- The herb shop opens and sells the new herbs.
- No new tile types or runtime assets are required.

---

## C03 — Wynaut egg event (optional, M)

**Goal:** Add the Lavaridge hot-spring egg event.

> Only start this after deciding to add minimal egg support. The engine already respects `PokemonInstance.isEgg`, but there is no hatch counter or egg UI yet.

**Files**
- `src/types/pokemon.ts`
- `src/core/gameState.ts` or a new `src/core/eggs.ts`
- `src/data/species.ts` (add `wynaut` if missing)
- `src/world/scripts.ts`
- `src/world/maps/lavaridge.ts`
- `src/ui/PartyScene.ts` (egg display)
- tests

**Steps**
1. Add `wynaut` species data (National #360, Hoenn #160, psychic, small blob sprite palette).
2. Add a helper to create an egg instance with `isEgg: true` and a hatch counter.
3. Increment the counter on overworld steps; when it reaches 0, hatch into Wynaut.
4. Show “EGG” instead of the species name in the party UI and block it from battle (already blocked by the engine).
5. Add the hot-spring NPC script that gives the egg once (flag `got_wynaut_egg`).
6. Add tests for creation, hatching, and party display.

**Acceptance**
- The player can receive one egg, walk to hatch it, and use Wynaut.
- No existing party/battle behavior regresses.

---

## C04 — Dedicated Flannery art

**Goal:** Stop using the generic `lass` fallback for Flannery.

**Files**
- `src/render/overworldRenderer.ts`
- `src/render/emeraldAssets.ts` (only if adding PNGs)
- `src/world/maps/lavaridge.ts`
- `src/world/trainers.ts`

**Steps**
1. Add a `flannery` entry to `CHARACTER_APPEARANCES` with red hair and a dark/red outfit.
2. Switch the Lavaridge Gym NPC and `leader_flannery` to `spriteKey: 'flannery'`.
3. If dedicated PNGs are available, add them under `public/assets/emerald/overworld/` and `trainers/`, register them in the asset maps, and keep the procedural fallback.
4. Add a render test that the new appearance compiles in both front/back battle paths.

**Acceptance**
- Flannery is visually distinct from generic lasses.
- Missing-asset fallback still works in Vitest.

---

## C05 — Unique BGM for Route 111/112/Lavaridge

**Goal:** Stop reusing `route_110`/`mauville` for the new areas.

**Files**
- `src/types/ui.ts`
- `src/audio/tracks.ts`
- `src/audio/audio.test.ts`
- `src/world/maps/lavaridge.ts`

**Steps**
1. Add `route_111`, `route_112`, and `lavaridge` to `AudioTrackId`.
2. Add three `TrackDefinition`s in `src/audio/tracks.ts`:
   - Route 111: dry/desert feel, moderate tempo.
   - Route 112: climbing/mountain feel.
   - Lavaridge: warm/relaxed town theme.
   - Copy `route_110`/`mauville` as structural templates; keep patterns valid (no unsupported notes/instruments).
3. Update the map `bgmKey`s.
4. Extend the audio track list in `src/audio/audio.test.ts`.
5. Verify loop starts, non-empty lead patterns, and gain bounds.

**Acceptance**
- Each new map plays its own track.
- All audio tests pass and no console warnings appear in CDP.

---

## C06 — Deeper CDP checks (badge + save migration)

**Goal:** Verify the full Flannery reward flow and save migration in a real browser.

**Files**
- `scripts/cdp_visual_check.mjs`
- `src/App.ts` only if a small debug accessor is needed

**Steps**
1. After the Flannery battle starts, use the battle state to set the enemy’s current HP to 1, then win with the first move.
2. Assert:
   - `getDebugSnapshot().badges` contains `heat`.
   - flag `heat_badge` is true.
   - bag contains `tm50_overheat` (or `tm35_flamethrower` until C01 lands).
3. Save-migration check:
   - write a valid save to `localStorage`, reload, assert Continue/loaded state.
   - write `{ version: 999 }`, reload, assert it is ignored.
4. Keep the run at 0 console errors.

**Acceptance**
- The script proves the badge, reward item, and migration guard.
- Screenshots still save cleanly.

---

## C07 — Touch controls: landscape/tablet polish

**Goal:** Make the touch overlay usable in landscape and on tablets.

**Files**
- `index.html`
- `src/app/touchControls.test.ts` (only if behavior changes)
- `scripts/cdp_visual_check.mjs`

**Steps**
1. Add coarse-pointer media queries for:
   - landscape phones (`orientation: landscape`),
   - tablets/min-width screens.
2. Ensure the D-pad and A/B cluster do not overlap the 240×160 canvas or each other.
3. Add a CDP check at `844×390` and `1024×768` with touch emulation; assert button rectangles are inside the viewport and non-overlapping.
4. Keep desktop keyboard behavior unchanged.

**Acceptance**
- No control overlap at either test size.
- Touch A press/release still works.

---

# Phase 2 — Story and world expansion

> Follow the existing patterns in `src/world/maps/lavaridge.ts`, `src/world/trainers.ts`, and `src/world/scripts.ts`. Every new map must be added to `ALL_MAPS`, `EXPECTED_CORE_MAP_IDS`, and the BFS reachability test. Every warp must be passable, non-looping, and reachable.

## C08 — Route 113

**Goal:** Add the ash-covered route between Route 111 and Fallarbor.

**Files**
- `src/world/maps/fallarbor.ts` (new)
- `src/world/maps/index.ts`
- `src/world/maps/lavaridge.ts` (Route 111 west exit)
- `src/world/trainers.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `route_113` (approx. 24×20) with a walkable east–west path, ash/sand patches, grass, trees, and ledges.
2. Add reciprocal connections/warps:
   - Route 111 west ↔ Route 113 east.
   - Route 113 west ↔ Fallarbor east (C09).
3. Add 2–3 trainers (Ninja Boy/Camper style) with parties using existing species.
4. Add 1–2 item balls and 1–2 signs.
5. Add land encounters using existing species (e.g. spinda is not defined; use zigzagoon, taillow, etc.).
6. Add the map ID to tests and a CDP screenshot.

**Acceptance**
- Route 113 is reachable from Route 111 and all warps validate.

---

## C09 — Fallarbor Town

**Goal:** Add the town west of Route 113.

**Files**
- `src/world/maps/fallarbor.ts`
- `src/world/maps/index.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `fallarbor_town` (approx. 22×18) with a PokéCenter, Mart, houses, paths, and signs.
2. Use `createPokecenterMap`/`createPokemartMap` for interiors and add return warps.
3. Add NPCs with flavor dialogue and one item ball.
4. Add the town connection to Route 113.
5. Add map IDs, BFS coverage, and a CDP screenshot.

**Acceptance**
- Town, PokéCenter, and Mart are reachable and visually coherent.

---

## C10 — Fallarbor story + Meteor Falls entrance

**Goal:** Add the Prof. Cozmo / meteorite hook and a Meteor Falls entrance.

**Files**
- `src/world/maps/fallarbor.ts`
- `src/world/scripts.ts`
- `src/world/world.test.ts`

**Steps**
1. Add Prof. Cozmo’s house or an outdoor NPC with a script.
2. Dialogue: meteorite stolen by Team Magma, point the player toward Mt. Chimney.
3. Set a flag such as `cozmo_met`.
4. Add a locked/stub Meteor Falls entrance warp or a small cave entrance map; do not build the full dungeon in this chunk.
5. Add script/map tests.

**Acceptance**
- The story hook exists, is repeat-safe, and does not block normal play.

---

## C11 — Mt. Chimney summit

**Goal:** Add the summit and the Team Magma confrontation.

**Files**
- `src/world/maps/chimney.ts` (new)
- `src/world/maps/index.ts`
- `src/world/trainers.ts`
- `src/world/scripts.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `mt_chimney` with a summit path, lava/rock borders using existing tiles, and a cable-car/Route 112 entrance.
2. Add Team Magma grunts and one admin-style trainer using existing species.
3. Add a script with a flag `mt_chimney_cleared`; after the battle, dialogue resolves the meteorite plot.
4. Add item balls and signs.
5. Add map/trainer/script tests.

**Acceptance**
- The summit is reachable, the battle triggers once, and the flag persists.

---

## C12 — Jagged Pass

**Goal:** Connect Mt. Chimney to Lavaridge.

**Files**
- `src/world/maps/chimney.ts`
- `src/world/maps/lavaridge.ts`
- `src/world/trainers.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `jagged_pass` with ledges, rocky ground, grass, and a north–south path.
2. Connect Mt. Chimney south ↔ Jagged Pass north and Jagged Pass south ↔ Lavaridge north.
3. Add 2 trainers and 1–2 item balls.
4. Add land encounters using existing species.
5. Add tests and a CDP screenshot.

**Acceptance**
- The pass is traversable in both directions and all ledges/warps validate.

---

## C13 — Route 105/106 sea routes

**Goal:** Add the sea routes west of Dewford.

**Files**
- `src/world/maps/seaRoutes.ts` (new)
- `src/world/maps/index.ts`
- `src/world/trainers.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `route_105` and `route_106` with water, islands, surf encounters, and Swimmers.
2. Connect Dewford west ↔ Route 105 and Route 105 ↔ Route 106.
3. Add surf encounters using existing water species (tentacool, wingull, magikarp, etc.).
4. Add 1–2 item balls and a sign.
5. Add tests and a CDP screenshot with Surf available (use the debug save/state).

**Acceptance**
- Both routes are surfable and reachable; no land-locked warps.

---

## C14 — Route 107/108 sea routes

**Goal:** Continue the sea route toward Route 109.

**Files**
- `src/world/maps/seaRoutes.ts`
- `src/world/maps/index.ts`
- `src/world/trainers.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `route_107` and `route_108` with water, islands, and a small shipwreck/rock landmark.
2. Connect Route 106 ↔ Route 107 ↔ Route 108 ↔ Route 109.
3. Add Swimmers/Sailors and surf encounters.
4. Add item balls and signs.
5. Add tests and a CDP screenshot.

**Acceptance**
- The chain is continuous and every warp target is passable.

---

## C15 — Route 109

**Goal:** Connect the sea routes to Slateport’s beach.

**Files**
- `src/world/maps/seaRoutes.ts`
- `src/world/maps/dewfordSlateport.ts` (Slateport connection)
- `src/world/trainers.ts`
- `src/world/world.test.ts`

**Steps**
1. Create `route_109` with beach sand, water, umbrellas/props using existing tiles, and a north exit to Slateport.
2. Add 2–3 trainers and 1–2 item balls.
3. Add surf/land encounters as appropriate.
4. Add reciprocal connections and tests.
5. Add a CDP screenshot.

**Acceptance**
- Route 109 connects Slateport to the sea chain and all warps validate.

---

## C16 — Norman — Petalburg Gym 5

**Goal:** Implement the fifth gym battle.

**Files**
- `src/world/trainers.ts`
- `src/world/scripts.ts`
- `src/world/maps/oldalePetalburg.ts`
- `src/data/moves.ts` (TM42 Facade)
- `src/data/items.ts` (TM42 item)
- `src/world/world.test.ts`

**Steps**
1. Add `spinda` species data (currently missing; National #327) and `facade` (normal, physical, 70 power, 100 accuracy, 20 PP) plus `tm42_facade`.
2. Add `leader_norman`:
   - Spinda 27, Vigoroth 27, Linoone 29, Slaking 31 (Emerald-style).
   - `rewardBadge: 'balance'`, `rewardItemId: 'tm42_facade'`.
3. Extend `script_norman_gym`:
   - Keep the Wally tutorial branch.
   - After `wally_tutorial_done` and `heat_badge`, start the Norman battle.
   - Award `balance`, set flag `balance_badge`, give TM42.
   - Repeat dialogue when already beaten.
4. Add `tm42_facade` to `KNOWN_ITEM_IDS`.
5. Add roster/reward/script assertions.

**Acceptance**
- Norman can be challenged after the Heat Badge, awards the Balance Badge + TM42, and cannot be re-fought for rewards.

---

# Phase 3 — Later arcs (outline only; split before starting)

These are intentionally coarse. Split each into “maps”, “trainers/scripts”, and “gym” chunks when you reach them.

## C17 — Route 118/119 + Fortree City
- Add Routes 118/119 east of Mauville, water/grass bridges, trainers, encounters.
- Add Fortree City with PokéCenter/Mart and treehouse buildings.
- Gate Route 118 behind the Balance Badge if the story requires it.

## C18 — Fortree Gym — Winona (Gym 6)
- Add `leader_winona` (Swellow, Pelipper, Skarmory, Altaria) and the Feather Badge + TM40 Aerial Ace.
- Add the gym map, trainers, and script.

## C19 — Routes 120/121 + Mossdeep City
- Add the rainy routes east of Fortree, then Mossdeep with PokéCenter/Mart and the Space Center exterior.
- Add surf/sea connections.

## C20 — Mossdeep Gym — Tate & Liza (Gym 7)
- Add the double-battle gym leader pair (Solrock + Lunatone, Claydol, Xatu) and the Mind Badge + TM04 Calm Mind.
- Requires double-battle support verification; if absent, add it as a sub-chunk first.

## C21 — Routes 122–124 + Sootopolis City
- Add the sea routes and Sootopolis entrance.
- Add the city, PokéCenter/Mart, and story flags for the legendary confrontation.

## C22 — Sootopolis Gym — Wallace/Juan (Gym 8)
- Add the Rain Badge leader (Emerald uses Juan; use Juan for Emerald fidelity).
- Add the ice-floor puzzle or a simplified equivalent, trainers, and script.

## C23 — Victory Road + Ever Grande City
- Add Victory Road with Strength/Rock Smash obstacles and trainers.
- Add Ever Grande City/Pokémon League lobby.

## C24 — Elite Four + Champion
- Add Sidney, Phoebe, Glacia, Drake, and Wallace.
- Add the Hall of Fame / ending flow.
- This is L-sized; split into “Elite Four” and “Champion/ending” before starting.

---

> Status: **COMPLETE (`C01`–`C24` all implemented and verified on `deepseek-approach`)**.

## Definition of done for every chunk

- [x] Only the assigned chunk’s files changed.
- [x] New behavior has a regression test.
- [x] `npx tsc --noEmit` → 0 errors.
- [x] `npm test` → all tests pass (99/99 passing).
- [x] `npm run build` → clean.
- [x] `PROGRESS_LOG.md` has a short entry with the chunk ID, commit, and verification.
- [x] Changes are committed and pushed to `deepseek-approach`.
