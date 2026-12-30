# First-person playability and visual plan

## Current evidence

The browser runs the WASM host in `src/main.ts`. The longer tests for `src/App.ts` exercise a separate TypeScript prototype. Use active-host runs as evidence for progression and screenshots.

Run the production smoke test in both modes. It drives inputs at emulated frame boundaries, asserts the first battle outcome, advances the lab dialogue, saves from the in-game menu, imports the resulting Flash data, and uses Continue before walking out into town. It also records screenshots and checks portrait and landscape layout. The WebGL run exercises a lost and restored context.

```sh
npm test
npm run build
node scripts/cdp_wasm_verify.mjs
node scripts/cdp_wasm_verify.mjs --webgl
```

The default run explicitly disables WebGL. The WebGL run uses Chromium's software rendering for repeatability. It checks that the view toggle, an in-place turn, and a forward step work during live play. Set `CHROME_PATH` if Chrome lives outside the default Windows install path.

For a broader active-host check past Birch's Lab (Littleroot → Route 101 → Oldale Town → Pokémon Center → Poké Mart → Route 103, with 2D/3D side-by-side screenshots, a real 128 KiB `.sav` dump, and SwiftShader render-time stats):

```sh
node scripts/cdp_campaign_verify.mjs
```

See also [TILESET_COVERAGE_REPORT.md](TILESET_COVERAGE_REPORT.md) (`node scripts/audit_tileset_rules.mjs`) and [WORLD_READABILITY_AUDIT.md](WORLD_READABILITY_AUDIT.md) for full-Hoenn secondary tileset, elevation, lighting, and biome coverage details.

For an isolated scene check, pass a local 128 KiB Flash save. The test reads the file and imports it into the browser test profile. It checks Continue and captures the resulting scene.

```sh
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/checkpoint.sav
```

An imported scene checks that the build can load and render that checkpoint. Progression between checkpoints still needs continuous play.

## Live map survey

Run the following against a local test save. The survey uses direct map loads inside a disposable Chrome profile. It checks the active renderer, GL errors and contrast in the center of the frame. When a clear side tile is available it sends a keyboard turn and a forward step, then checks the facing and player coordinates. A blank center can also mean a nearby featureless wall. Inspect the PNG before diagnosing a failed frame.

```sh
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/dynamo_badge.sav --survey
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/dynamo_badge.sav --survey "--maps=^(PetalburgCity|Route119)$"
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/balance_badge.sav --survey --paired "--maps=^(Route109|FortreeCity_Gym|EverGrandeCity_ChampionsRoom|EverGrandeCity_HallOfFame)$"
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/lilycove_city_b7.sav --survey --paired "--maps=^(LilycoveCity|AquaHideout_.*|MossdeepCity|MossdeepCity_Gym|Route124|Route125|ShoalCave_.*)$"
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/lilycove_city_b7.sav --survey --paired --ice-check "--maps=^SootopolisCity_Gym_1F$"
```

Use `--paired` to save a native view alongside each first-person capture before any movement probe. Compare `<map>.native.png` with `<map>.png`. In `scenes.jsonl`, `arrival` records the position, facing and collision after entry scripts have run for 150 frames. The top-level coordinates are the requested warp target. Check `fieldSurvey.review` for arrivals on solid tiles or views with a featureless upper half. A plain wall or clear sky can trigger a review.

The JSON report gives the path to `scenes.jsonl` and the screenshots. Each line records a map's outcome. The full survey reports two unavailable maps separately. Direct entry into Union Room and the normal Battle Pike challenge room stalled without a link or challenge session. A matching `--maps` filter explicitly retries those cases. Use `SURVEY_DIST` to point the test at a separate production build.

The three-badge checkpoint run on `765f0d5` rendered 516 of 518 maps with no reported failures. It verified 279 keyboard turns followed by forward steps. The other captures included 85 control locks and 152 positions without a safe lateral step. The run also recovered from forced WebGL context loss. These numbers describe individual viewpoints and inputs. They cannot establish the visual quality of every angle, normal access to the maps, or campaign completion.

A previous run encountered a blocked step in Oldale Town House 1. Replaying the first 63 maps in order showed that a wandering character occupied the destination during that input. The survey reports those cases as `blocked-by-actor` and fails on unexplained blocks.

## Reviewing first-person art

On `fa9e162`, the checkpoint from the interrupted seventh-badge run loaded in Lilycove in a fresh Chrome profile. The survey rendered 18 scenes, including three unused hideout layouts. Eight turn-and-step probes passed, including three in unused layouts. Ten positions lacked a clear side tile. WebGL recovered after forced context loss. Direct loads do not establish normal access to Mossdeep or victory at the gym.

Use a pre-puzzle save for `--ice-check`. After direct entry at (8, 13), the probe uses keyboard turns and steps to crack three tiles, revisit the center and fall into the basement. It checks tile behavior, coordinates and the active 3D view. Look for `ice-fall` in the movement report and inspect `SootopolisCity_Gym_1F.cracked.png` for visible fractures.

After the ice material change, `ShoalCave_LowTideIceRoom` showed a pale frosted floor while `ShoalCave_HighTideInnerRoom` retained its brown floor. For outdoor fog, inspect the horizon behind the houses at the Lilycove checkpoint and the bright strip below the hills at the summit checkpoint.

Use the same checkpoint and target for both captures. Compare the scene at its native resolution. The hybrid renderer uses a 720 × 480 buffer for viewports at least 800 CSS pixels wide and 480 × 320 on narrower screens. Native 2D keeps its original pixel scaling.

| View | What to inspect |
| --- | --- |
| Petalburg City | Check that the grass tufts follow the trail boundary, window boxes stay close to their walls, and distant trees have continuous crowns. |
| Oldale Town | Check the silhouette of the eaves against the background hills, the direction of light across the foliage and the colors of the roof tiles. |
| Rustboro and Littleroot | Check that faces meet collars, arms clear the torso, and feet stay on the ground. Approach from the side and verify the resident faces the direction of travel. |
| Route 103 | Turn without walking, then walk into the next tile. Tree shadows should stay still while the camera turns. A moving resident should carry its own contact shadow. |
| Route 109 | Check the south-facing beach view at the return checkpoint. Striped parasols and loungers should stand on sand. Earlier captures showed grass squares and raised stone strips. |
| Jagged Pass | The ledges and cliff walls should stay free of cottage roofs, siding and window boxes. Cable car entrances still use generic stone frames. |
| Lavaridge Town | From (10, 10), the lane between the buildings should open to the sky. A single roof spanning the entire group previously covered the lane. |
| Oldale Town House 1 | The two exit tiles should share a frame with the handles facing each other. Check that both sides of the entrance remain visible. |
| Bedroom | Check for a continuous rug border on the wood floor and window trim that stays on the wall. |
| Route 119 | Look for gaps in the waterfall, horizontal platforms between rows, and foam disappearing into the lower pool. |
| Seafloor Cavern Room 9 and Victory Road 1F | Inspect the rock joints and bevels at eye level. A sloping edge can stretch the texture at close range. |
| SS Tidal rooms and Route 110 trick-house corridor | Check that the dark space between rooms has finished walls on every exposed side. |

The hybrid view uses four procedural tree types and 18 other prop roles. Check the original roadside boards and fence joints from both sides on Route 104 and in Slateport. Check the slate rocks against both water and grass on Route 119. Compare the lawn and path colors with the [Petalburg screenshots](https://oraswiki.com/locations/towns-cities/petalburg-city/). Battles and transitions can switch to native 2D.

The renderer uses 3D models for 35 generic human graphics IDs. Named characters, creatures and other unsupported objects keep their sprites. The two views share object positions and facing. The 2D renderer keeps the original sprite data.

The four-badge save loaded at the same position in both renderer modes. A 40-map survey from that save rendered all 40 scenes with no GL errors, including Ever Grande, Victory Road, Sky Pillar and underwater Route 126. Of those views, 22 accepted a turn and step, 17 had no clear side and one had locked controls. Some views face a nearby wall. Check other angles before judging the room.

After the waterfall and rock material changes, a separate survey from the three-badge save rendered 50 selected scenes. It verified 25 turns and steps. Another 23 positions had no clear side, and two had locked controls. WebGL recovered after forced context loss. The full 516-map run predates these material changes.

The five-badge save on `081ef30` rendered 36 selected maps, including the last three gyms, Victory Road, Ever Grande and the Battle Frontier. The browser completed 21 turns and steps. Eight positions had no clear side and seven had locked controls.

The first paired survey put the camera inside the north wall in Sidney's room, the Champion's Room and the Hall of Fame. Starting in the center let the entry scripts walk through solid tiles. The survey now uses the entrance warp for the Elite Four and Champion and the scripted destination (7, 16) for the Hall of Fame. The upper-frame check flagged all three original captures. Repeating the same 36 maps from the corrected positions produced no review flags and the same movement counts.

For a stationary rendering benchmark, run `node scripts/cdp_campaign_verify.mjs`. The script times 15 repeated renders at each checkpoint in Chromium with software WebGL. Route 103 measured a 1.9 ms median with sun shadow reuse enabled. This sample excludes travel and scene construction. It cannot predict frame rates on phones or other GPUs.

## Extended campaign

A continuous Chromium run from a new game reached the second gym badge. Separate runs resumed the saves from badges two, three and four. The fourth-badge segment rendered all 14 field checkpoints in first person. The fifth-badge segment rendered all nine, earned the Balance Badge and received Surf. Continue loaded the 128 KiB save with five badge flags at tile (2, 4) in Wally's house.

Resuming from `petalburg_gym_b5.sav` previously timed out at `balance_badge_save`. A door redraw during Continue wrote through unallocated tile buffers into Flash metadata. The rebuilt runtime skips those writes. A replay from the same gym file passed the rematch, saved with counter 58 and reloaded in Wally's house with Surf. The runner checks the Flash descriptor after Continue and before each save. Use copies of the original files for both starting points.

The sixth-badge segment resumed the fifth-badge save in Wally's house. It took 1,790 steps and recorded 35 battles. All 12 field checkpoints rendered in first person. The final 128 KiB save reloaded in Fortree Gym at (15, 3) with counter 68, six badges, Fly and the Devon Scope.

On `c0d2495`, the seventh-badge segment resumed in Lilycove, crossed the hideout and Route 124, and reached Mossdeep Gym in 851 steps with 21 battle encounters. Continue restored the 128 KiB save at (23, 8), counter 83, with the seventh badge and reward flags set. The browser logged one aborted request and no console errors or warnings.

All six captures reported an active hybrid renderer. Visual review failed both `mind_badge` and `mind_badge_continue`. A pink surface hid the two adjacent actors visible in 2D. The hideout also showed a pixel sprite at close range, and the city shoreline had a square green edge.

On `a74bdf2`, a fresh build resumed `mossdeep_gym_b7.sav` at (6, 35). The occupied platform rendered as floor. Both badge captures passed the stricter camera check from `8eabf53` and produced identical PNG hashes before and after Continue at (23, 8). The right actor remained partially outside the frame. This rerun covered the gym only.

The initial eighth-badge checks used separate saves. On the previous runtime the final trainer dialogue stalled even with double the timeout. With the WASM text buffer change in `b2161a5` and the original timeout, the gym replay from (8, 25) lost once, returned and won.

On `64d99ac`, a single run from `mind_badge.sav` through badge eight took 2,273 steps and recorded 40 encounters (14 wins, 25 escapes, one loss). Continue restored all eight badges at (8, 3) in Sootopolis Gym, save counter 99. All 18 field captures passed the hybrid scene check. The run exited 0 with no blockers, console errors, warnings or failed requests. Visual spot checks showed a dark far wall in Seafloor Cavern, a clear corridor at the Sky Pillar entrance and a flat actor sprite after Continue. The local WASM SHA-256 was `75C1E2BD5BC18EABCF6337400BE06A13BC9493961827F4890BD21D26AB43A26B`.

The driver moves with normal button inputs in 2D, switches to first person for each field capture, and returns to 2D. The shorter WebGL smoke test separately checks first-person turns and walking. These runs do not establish continuous first-person play through the campaign.

~~~sh
node --test scripts/frameQuality.test.mjs scripts/wasmTileBuffers.test.mjs
node scripts/cdp_campaign_extended.mjs
node scripts/cdp_campaign_extended.mjs --two-badges
node scripts/cdp_campaign_extended.mjs --resume path/to/knuckle_badge.sav
node scripts/cdp_campaign_extended.mjs --resume path/to/letter_delivered.sav
node scripts/cdp_campaign_extended.mjs --four-badges --resume path/to/dynamo_badge.sav
node scripts/cdp_campaign_extended.mjs --five-badges --resume path/to/heat_badge.sav --port 4188
node scripts/cdp_campaign_extended.mjs --five-badges --resume path/to/petalburg_gym_b5.sav --port 4188
node scripts/cdp_campaign_extended.mjs --six-badges --resume path/to/balance_badge.sav --port 4188
node scripts/cdp_campaign_extended.mjs --seven-badges --resume path/to/lilycove_city_b7.sav --port 4188
node scripts/cdp_campaign_extended.mjs --eight-badges --resume path/to/sootopolis_gym_b8.sav --port 4188
node scripts/cdp_campaign_extended.mjs --eight-badges --resume path/to/mind_badge.sav --port 4197
node scripts/cdp_wasm_verify.mjs --webgl --checkpoint path/to/heat_badge.sav
npm run test:scenes
~~~

The extended runner uses a 60 Hz test clock for the recorded opening inputs. Later render samples use the browser clock. It checks the badge flags, deliveries, and a complete 128 KiB Flash save with the expected location. It reports individual battle outcomes, including losses. A failed stage, blank capture, missing hybrid backend or incomplete final save fails the command.

The JSON output lists the temporary screenshots directory. It contains paired PNGs and a save named after each successful save stage. Copy any checkpoint you need to retain outside that directory before another run. Use a generated checkpoint from Route 102 onward to resume a segment. A resumed run checks only the route from that save.

## Geometry coverage

The scene audit read 518 map headers referencing 406 distinct layouts. It exercised both geometry paths over all 441 layouts, including 35 alternate or unused layouts, for 882 builds. It checked vertex counts, finite values, prop placement data and minimap lengths. It uses synthetic colors and inferred environment types for layouts without headers. It cannot detect incorrect art, visual obstructions, broken scripts or missing encounters.

## Outdoor camera and eighth gym exit

On `549d5ba`, the Dewford arrival camera at (3, 0) framed the building from 1.67 tiles away instead of 0.51. All 13 arrival, turn and walk samples matched the original player coordinates and maps, including the crossing to Route 106. The window and ground are visible on arrival. A direct survey of Dewford, Ever Grande and Victory Road rendered 20 views without WebGL errors. Eleven accepted a turn and step, six had locked controls and three lacked a clear side.

The default League segment takes 25 steps through the ice fall and basement stairs, captures five first-person views and checks Continue at (31, 33) with all eight badges. The verified run advanced the save counter from 99 to 100. Adding `--probe` stops after inspecting the input save.

~~~sh
node scripts/cdp_campaign_league_tmp.mjs --league --resume path/to/rain_badge.sav --shot-dir path/to/qa-output --port 4196
~~~

## League and postgame

Use a separate output directory for each run and pass a copy of the previous save to `--resume`. Add one option per run to the League command above.

| Option | Starting save | Verified output |
| --- | --- | --- |
| `--travel` | gym_exit.sav | waterfall_ready.sav after changing the lead's moves |
| `--road` | waterfall_ready.sav | road_entry.sav |
| `--cave` | road_entry.sav | league_lobby.sav after 373 steps, 10 wins and 19 escapes |
| `--supplies` | Trained lobby party with an empty items pocket and at least 15,000 | stocked.sav with five Full Restores after Continue |
| `--finals` | stocked.sav | ending.sav from the automatic save, then postgame.sav after Continue and movement |

The lobby arrival was level 60. Separate battle retries raised the lead to level 100 before the shop test. On `3bd2ddd`, one run from stocked.sav won all five battles. The Hall of Fame save advanced the counter from 178 to 179. Credits were visible in the captures. A fresh page loaded the automatic save with the completion flag, walked from (4, 2) to (4, 4) and saved at counter 180. Input runs use the native view between hybrid captures. This leaves first-person navigation through the entire route unverified.

## Remaining playability checks

| Area | Pain point | Work and verification |
| --- | --- | --- |
| Progression and saves | Continuous replay from a new game ends at badge two. Verified segments reach postgame movement. | Check typical party levels, optional areas and a continuous run from a new game. |
| Terrain and camera | The camera and actors use a shared height resolver. Bridges, slopes and caves can still hide the path. | Verify ascent, descent and underpasses in both directions. |
| Neighboring scenes | The renderer uses connection strips, and some boundary tiles can be misclassified. | Inspect crossings in motion and check for blank frames, stalls and geometry covering walkable lanes. |
| Scene appearance | Tileset heuristics and fixed-size props work unevenly across scene types. A clean capture of one town says little about caves, narrow interiors, or water. | Review representative daylight, low-light, interior, rocky, coastal, underwater, and effects-heavy scenes. For each, review the view in motion and at close range for scale, silhouette, lighting, sorting, and readability. Use reusable geometry and materials for original environments. |
| Presentation transitions | Title, battle, and other special callbacks can use 2D. Dialogue compositing, particles, weather, and transition timing need wider visual review. | Verify legible menus, overlays, and fades in both views. Check that the mode, focus, and input recover after a transition. Test weather and field effects with matched before, during, and after captures. |
| Devices and performance | Software Chrome exercises the graphics path. It does not measure frame pacing, memory use, or touch usability on real hardware. | Run the same checkpoints on the devices intended for play, including touch portrait and landscape. Measure frame pacing on busy scenes, check controls and audio after backgrounding, and confirm that 2D remains playable when 3D is unavailable. |

## Reference techniques

- Resolve heights explicitly and prepare adjacent terrain before crossing. [DJMAccie’s voxel renderer](https://github.com/DJMAccie/pokemon-emerald-3d-voxel-mod#what-it-does)
- Use map metadata for connected scenes and camera cutaways. Evaluate keyboard, touch, and controller behavior per platform. [gradenGnostic’s multiplatform renderer](https://github.com/gradenGnostic/pokeemerald-multiplatform#voxel-engine-experimental)
