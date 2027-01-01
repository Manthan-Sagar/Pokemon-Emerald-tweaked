# First-person project handoff

## Read this section first

The user wants a polished first-person world across the full existing game. Keep the original view switchable with V or View. The art reference is the warm, colorful, modeled look of the 3DS Hoenn games. Use original geometry and materials. Work solo, commit small changes locally, keep updates brief. Show actual in-game views from several places. The user rejected repeated campaign testing and single-room screenshots as proof of a visual overhaul.

**First person applies to exploration only.** Keep battles, menus and special screens in native 2D. The user explicitly rejected the battle overlay. Commit `339187d` removed it. Make changes to the existing WASM host and original Three.js field art. Segmented inputs reached postgame, mostly in 2D. Visual review and device testing remain incomplete.

**Start in** `src/main.ts` → `src/wasm/EmeraldWasmHost.ts` → `FirstPersonRenderer.ts` → `ThreeHybridRenderer.ts`. The older `src/App.ts` prototype and its tests do not exercise this path. Run `git status --short` and `git log -5 --oneline` for live state.

**Current checks.** Local survey folders are under `%LOCALAPPDATA%/T3CampaignQA/basics/field-solo/`. Compare matching positions, turns and walk frames. Watch for missing passages, flat actor sprites and facades, room fixtures, cave corners and cliffs. Keep ordinary controls, collision and the 2D fallback working.

Stop reading here for routine work. Details below replace the need to reload the long chat.

## Where changes take effect

| Task | Files under src/wasm | Watch for |
| --- | --- | --- |
| Host, input, save | EmeraldWasmHost.ts, plus ../main.ts and ../app/touchControls.ts | Separate keyboard, touch and focus sources. Clear stale presses on blur. Preserve Flash on reload. |
| Camera and transitions | FirstPersonRenderer.ts | View eligibility, camera height, orientation, turn grace, map handoffs. A selected 3D mode doesn't prove an active 3D frame. |
| Scene and materials | voxelSceneBuilder.ts, voxelAtlas.ts, stylizedMaterials.ts, indoorWallMaterial.ts | Map classification, collision, actor decoding, generated geometry, UVs and lighting. Check neighboring tiles and both directions. |
| Live hybrid draw | ThreeHybridRenderer.ts, fieldLighting.ts, gallery.ts | Mesh and texture ownership, context recovery, shadows, overlay ordering. Some actors still use billboards. |
| Other paths | VoxelWebGLRenderer.ts, voxelWeather.ts | Check the reported backend before tuning shaders. The independent WebGL path has separate materials. |

## Recent evidence

- The initial field survey loaded 516 of 518 targets. Union Room and the Pike challenge require special sessions. Isolated entry can trigger scripts or load into a wall. Read the review flags and inspect the images.
- `dde1a25` and `24dc8c1` extend the horizon and add vegetation. `3945928` tracks partial steps. `8337de0`, `cff0f25`, `cf9dbd8` and `8c50e96` cover reefs, water, sloped falls and submerged exits.
- `06e9e92` and `ed90d70` draw separate bridge levels, connect cabin landings and align the live camera with the actor's floor. In the `trails1` browser check, both Fortree routes passed through the same grid cell. The elevated walk kept eye height 2.18, the trail below kept 0.72. The Route 110 underpass also stayed at 0.72.
- The `trails2` run crossed the south Route 120 bridge both ways. Add `--spot=Route120,21,67,E13 --spot=Route120,34,68,W13` to a survey for 13 steps each way. Use `--spot=FortreeCity,30,13,S3 --spot=FortreeCity,29,14,E5` to test both levels. For individual spots without a path, use `--turn-views` for four directions or `--walk-views` for a step and turns.

- `4e990ac` blends adjacent meadow colors and gives homes timber ceilings and round lamps. `728c214` adds drag-to-look across the 3D field. Releasing the pointer returns the camera to the unchanged game heading. Add `--look` to the checkpoint command for a 90-degree mouse drag and pitch test. Real touch hardware remains untested.
- `c412c43` fixes lounge tables, potted plants and a black perimeter triangle exposed by the drag test. Local comparisons live at `%LOCALAPPDATA%/T3CampaignQA/basics/visual-review/index.html`. The 20-map run preceded the final corner fix. A separate lobby drag verified that fix.

- `549d5ba` addressed a camera obstruction. `886f0c7` and `a84d0fc` added runner, arches and lanterns to long, straight three-wide passages. The hallway example alone covers a small fraction of the game.
- `9cbf85a` bakes a map-space contact texture for walls, buildings and trees on scene upload. The styled material shader also lights indoor floors and ceilings. One light pattern currently covers all ordinary interiors. Check upper floors, elevated surfaces and props misclassified as walls.
- Production build, typecheck and 250 tests across 25 WASM test files passed. The 20-map paired Chromium survey rendered 20, walked 14, found no clear side in six and reported zero GL failures or review flags. These are automated checks. They miss visible texture seams, repetition and camera framing.
- `3bd2ddd` verified five battles from a trained lobby save through credits, automatic save, Continue and movement. The lead was level 100 after retries. Save counters advanced 178 → 179 → 180. Continuous replay from new game reaches badge two. Later evidence comes from separate checkpoints. See [FIRST_PERSON_QA.md](FIRST_PERSON_QA.md) for exact stages, limitations and commands.

## Reproduce the visual check

PowerShell from the repository root. Use a copy of a local 128 KiB save. Keep saves, browser profiles and captured game images out of Git. The survey loads scenes directly for inspection. It cannot establish story progression.

~~~powershell
$save = "$env:LOCALAPPDATA/T3CampaignQA/basics/549d5ba/league_lobby.sav"
npm run build
if ($LASTEXITCODE) { throw 'Build failed' }
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint "$save" --survey --paired "--maps=^(DewfordTown|Route101|RustboroCity|FortreeCity|VictoryRoad_1F|EverGrandeCity_PokemonLeague_1F|EverGrandeCity_Hall4|LittlerootTown|MauvilleCity|SlateportCity|GraniteCave_1F|Route109|LittlerootTown_BrendansHouse_2F|PetalburgCity_Gym|SootopolisCity_Gym_1F|LilycoveCity|Route119|Route120|Route104|OldaleTown)$"
~~~

The harness serves built files on port 4174. Use the printed scenes.jsonl path. Each map has a native and a hybrid PNG. Confirm backend three-hybrid, nonblank view, movement result, console errors and manual visual quality. Compare the same camera direction before and after. Check real-time movement and transitions separately. Run the smoke harness without a checkpoint with and without `--webgl` for host changes.

Local evidence may expire. The last gallery is under `%LOCALAPPDATA%/Temp/dewford_solo_610/light1/emerald_wasm_webgl_shots/field-8ZDrM4/`. The same temp root has run15 for the five wins and run17 for the gallery corridor. Durable local checkpoints are under `%LOCALAPPDATA%/T3CampaignQA/basics/549d5ba/`. Never overwrite personal saves.

## Context maintenance

Keep the first section short. Replace stale evidence when verified. Use [FIRST_PERSON_QA.md](FIRST_PERSON_QA.md) for deeper QA and [HANDOFF.md](HANDOFF.md) for historical architecture only. Old swarm instructions, prior model choices and completion labels are superseded by the user's solo request and current evidence.
