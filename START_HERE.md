# First-person project handoff

## Read this section first

The user wants a polished first-person world across the full existing game. Keep the original view switchable with V or View. The art reference is the warm, colorful, modeled look of the 3DS Hoenn games. Use original geometry and materials. Work solo, commit small changes locally, keep updates brief. Show actual in-game views from several places. The user rejected repeated campaign testing and single-room screenshots as proof of a visual overhaul.

**Incomplete.** The browser runs a WASM game with a hybrid Three.js field renderer. Single-battle decisions have a 3D arena with original stand-ins. Attack sequences, party and item screens, doubles and special callbacks still use native 2D. Segmented inputs reached postgame, mostly in 2D. No continuous first-person clear, full visual coverage or hardware release validation. Do not spend another session replaying the League to judge art.

**Start in** `src/main.ts` → `src/wasm/EmeraldWasmHost.ts` → `FirstPersonRenderer.ts` → `ThreeHybridRenderer.ts`. The older `src/App.ts` prototype and its tests do not exercise this path. Run `git status --short` and `git log -5 --oneline` for live state. Latest renderer checkpoint here is `3161155`.

**Next visual work.** Look at Route101's exposed map edges and repeated trees, GraniteCave_1F's flat rock turns and fixtures still using flat art. Compare matching positions and turns in multiple locations. Check doors, actor visibility and collision. Keep the 2D fallback working.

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

- `3161155` uses `battleView.ts` to read battle controller state and `duelStage.ts` to render an over-the-shoulder arena. The two original clay guardians use type colors and share a silhouette. The status panels and command strip are cropped from the live frame. Inspect unusual HUD layouts before expanding coverage. The opening battle smoke test switched modes without changing move selection, won the fight and passed save/Continue with WebGL on and off. Typecheck and 263 tests in 26 WASM files passed.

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
