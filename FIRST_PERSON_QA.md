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

The campaign probe verified active-host play from Birch's Lab through Littleroot, Route 101, Oldale Town, Oldale Pokémon Center, Oldale Poké Mart, and Route 103 (2 battles completed, 5 cutscenes cleared, 133 steps, real 128 KiB `.sav` dump, zero console errors/warnings/failed requests). The first-person renderer now integrates 3D weather particles and storm lightning (`voxelWeather.ts`), bespoke multi-part voxel props (`voxelProps.ts`), conservative GBA surface/sprite elevation (`elev=0/3/15` grounded), `caveWall`/`inside_of_truck`/`inside_ship`/`bike_shop` tileset routing, framed interior doors, exit daylight apertures, cave ladders, underwater open surface/kelp, live `SaveBlock1` weather, normal-vs-fast palette fade scaling, and `preventStep` turn gating. Progression beyond Route 103 through badges, Elite Four, credits, and postgame still needs active-host replay/checkpoint verification.

## Work order

| Area | Pain point | Work and verification |
| --- | --- | --- |
| Progression and saves | The repeatable replay wins the opening battle, saves, continues, and exits the lab. Later progression and side modes lack equivalent active-host runs. | Add input replays or known-good local save checkpoints for midgame, endgame, and postgame. Complete a continuous start-to-credits run through normal inputs and capture a save/Continue round trip after each major segment. Use checkpoints separately to isolate failures. |
| Terrain and camera | The renderer reads elevation but draws the ground at a fixed height. Fixed eye height can make slopes, bridges, cliffs, stairs, and actors look detached. | Establish a shared surface-height representation for original environments. Bind the camera, actors, props, and occlusion to it. Verify ascent, descent, bridge decks and underpasses, and transitions from both directions. |
| Neighboring scenes | The mesh comes from the current grid and border padding. A connected boundary can expose repetitive scenery or a rebuild hitch. | Prepare adjacent geometry before entering a connected area and align both sides in world space. Replay both crossing directions with frame captures to check continuity, frametime spikes, and input. |
| Scene appearance | Tileset heuristics and fixed-size props work unevenly across scene types. A clean capture of one town says little about caves, narrow interiors, or water. | Review representative daylight, low-light, interior, rocky, coastal, underwater, and effects-heavy scenes. For each, review the view in motion and at close range for scale, silhouette, lighting, sorting, and readability. Use reusable geometry and materials for original environments. |
| Presentation transitions | Title, battle, and other special callbacks can use 2D. Dialogue compositing, particles, weather, and transition timing need wider visual review. | Verify legible menus, overlays, and fades in both views. Check that the mode, focus, and input recover after a transition. Test weather and field effects with matched before, during, and after captures. |
| Devices and performance | Software Chrome exercises the graphics path. It does not measure frame pacing, memory use, or touch usability on real hardware. | Run the same checkpoints on the devices intended for play, including touch portrait and landscape. Measure frame pacing on busy scenes, check controls and audio after backgrounding, and confirm that 2D remains playable when 3D is unavailable. |

## Reference techniques

- Resolve heights explicitly and prepare adjacent terrain before crossing. [DJMAccie’s voxel renderer](https://github.com/DJMAccie/pokemon-emerald-3d-voxel-mod#what-it-does)
- Use map metadata for connected scenes and camera cutaways. Evaluate keyboard, touch, and controller behavior per platform. [gradenGnostic’s multiplatform renderer](https://github.com/gradenGnostic/pokeemerald-multiplatform#voxel-engine-experimental)
