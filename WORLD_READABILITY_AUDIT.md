# Hoenn WebGL2 First-Person Geometry & Camera Readability Audit

Read-only audit of representative maps, tileset rules, voxel mesh generation, camera framing, and captured screenshots (`C:\Users\manth\AppData\Local\Temp\emerald_wasm_webgl_shots\`).

---

## Executive Summary — Prioritized Top 5 Defects

| Priority | Defect | Primary Location | Impact |
| :--- | :--- | :--- | :--- |
| **P0** | **`inside_of_truck` is missing from `INTERIOR_TILESET_RULES`**, so crate metatiles `0x21a`/`0x21b` extrude to full ceiling height (`1.62m`) right in front of spawn, and exit light tiles `0x208`/`0x210`/`0x218` (`MB_EAST_ARROW_WARP`) render flat on the floor only | `src/wasm/emeraldTilesetRules.ts:251`, `src/wasm/voxelSceneBuilder.ts:1024-1145,1680-1723` | Players spawn staring into a giant grey striped slab with no visible exit (`checkpoint_truck-clear.png`). |
| **P0** | **Elevation (`elev`) and bridge/rail/waterfall behaviors are parsed then completely discarded**; `MB_LONG_GRASS` tufts (`0.64m`) tower over `EYE_HEIGHT = 0.62m` | `src/wasm/voxelSceneBuilder.ts:1024,1563-1568`, `src/wasm/FirstPersonRenderer.ts:89` | Route 110 Cycling Road (`elev=4`, 592 `MB_BRIDGE_OVER_OCEAN` tiles), Route 119 bridges/waterfalls, Fortree treetops (`elev=4`, 27 `MB_FORTREE_BRIDGE` tiles), and Sootopolis crater all flatten to `y=0`. |
| **P1** | **Broken interior wall stacking, missing door frames/lintels, and unmapped `0x03ff` border walls** turn bedrooms/Poké Centers/Marts/Labs into bare olive/brown boxes with protruding `1.35m` shelf monoliths and gaps above doors | `src/wasm/voxelSceneBuilder.ts:1126-1145,1680-1723,1920`, `src/wasm/VoxelWebGLRenderer.ts:160,178-180` | Confirmed in `checkpoint_rival-room.png`, `checkpoint_after-clock.png`, and `07_imported_checkpoint.png`. |
| **P1** | **Cave exits, ladders, and Underwater surfaces lack vertical readability & Flash/lighting parity**; Underwater emits an opaque muddy floor-averaged ceiling at `y=1.95` with zero ambient fill | `src/wasm/voxelSceneBuilder.ts:978-980,1540-1556,1920`, `src/wasm/VoxelWebGLRenderer.ts:121-125,1069-1076` | Rusturf Tunnel exits (`0x65`) and Granite Cave ladders (`0x61`) are flat floor mats; `GraniteCave_B1F` ignores `requires_flash: true`; Underwater looks like a dark cave box. |
| **P1** | **Border padding (`4` vs `MAP_OFFSET=7`), tileset-blind neighbor seams, Fortree empty `wall` set, and Sootopolis overlapping rule sets** create sky cliff-edge cutoffs, misclassified border blocks, and close-range NPC/roof artifacts | `src/wasm/voxelSceneBuilder.ts:991,1029-1037,1903`, `src/wasm/emeraldTilesetRules.ts:236-249,485-515`, `src/wasm/VoxelWebGLRenderer.ts:583,1066,1225` | Sharp void horizon (`04_overworld.png`, `05b_lab_exit.png`), roof fascia tabs (`04_overworld.png`, `06_first_person_movement.png`), clipped close-range NPCs, and Sootopolis crater wall corruption. |

---

## 1. Moving Truck (`InsideOfTruck`)

### Observed Data (`InsideOfTruck/map.json`, `LAYOUT_INSIDE_OF_TRUCK` 5×5, `scripts.inc:7-9`)
- Tilesets: `gTileset_General` + `gTileset_InsideOfTruck`; `border: [0x206, 0x206, 0x206, 0x206]` (`0x206` attr `0x0000`, `beh=0x00`).
- Block grid (`metatile:col:elev:beh`):
  ```text
  z=0: 201:1:0:00  202:1:0:00  203:1:0:00  204:1:0:00  205:1:0:00   (back wall)
  z=1: 209:1:0:00  20a:0:3:00  20b:0:3:00  20c:0:3:00  208:0:0:62   (ExitLight_Top)
  z=2: 211:1:0:00  212:0:3:00  213:0:3:00  214:0:3:00  210:0:0:62   (ExitLight_Mid)
  z=3: 219:1:0:00  21a:1:0:00  21b:1:0:00  21c:0:3:00  218:0:0:62   (ExitLight_Bottom)
  z=4: 221:1:0:00  222:1:0:00  223:1:0:00  224:1:0:00  220:1:0:00   (south wall)
  ```
- `object_events`: 3 `OBJ_EVENT_GFX_MOVING_BOX` at `(0,0)`, `(0,3)`, `(2,3)` with `elevation: 8`.
- `warp_events`: `(4,1)`, `(4,2)`, `(4,3)` (`MB_EAST_ARROW_WARP = 0x62`).

### Concrete Defects
1. **Tileset rule placed in wrong dictionary (`src/wasm/emeraldTilesetRules.ts:251`)**: `inside_of_truck` is listed under `OUTDOOR_TILESET_RULES`, not `INTERIOR_TILESET_RULES`. Because `InsideOfTruck` is `MAP_TYPE_INDOOR (8)`, `tileset.interiorRule` is `null`.
2. **Crates extrude as full ceiling-height walls (`src/wasm/voxelSceneBuilder.ts:1680-1719`)**: Solid crate tiles `0x21a` (`(1,3)`) and `0x21b` (`(2,3)`) have `col=1, beh=0x00` and fall through to `kind = 'indoorWall'`, creating a `1.62m`-tall monolithic wall directly south of spawn. `checkpoint_truck-clear.png` confirms the camera facing south directly into this flat grey/brown slab less than 1 tile away.
3. **Invisible exit ramp / daylight cue (`src/wasm/voxelSceneBuilder.ts:290,1095-1096`)**: `InsideOfTruck_OnLoad` places `ExitLight_Top/Mid/Bottom` at `(4,1..3)`, all with `beh = 0x62` (`MB_EAST_ARROW_WARP`). The builder classifies `MB_EAST_ARROW_WARP` as `kind = 'warp'` (flat floor quad at `y=0`), emitting **no vertical bright opening or exterior daylight plane** at `x=5`. Looking east shows flat floor meeting an abrupt `0x03ff` warm plaster wall!
4. **Spawn facing & crate sprite elevation mismatch**: `checkpoint_truck-clear.png` minimap shows the player facing South (`DIR_SOUTH`) straight at the `21a/21b` crate slab instead of East toward the open ramp. Furthermore, `OBJ_EVENT_GFX_MOVING_BOX` events carry `elevation: 8` (`(0,0)`, `(0,3)`, `(2,3)`), while `VoxelWebGLRenderer.ts:1225` renders all sprites at `y=0` — and `(2,3)` overlaps the solid `0x21b` wall cube.

### Prioritized Fixes
- Move `inside_of_truck` into `INTERIOR_TILESET_RULES` with `props` entries for crates (`0x21a`, `0x21b`, etc.) at `0.58–0.72m` so you can see the floor/exit over them.
- For `MB_EAST/WEST/NORTH/SOUTH_ARROW_WARP` inside `InsideOfTruck` (or generally when abutting `0x03ff`), emit a vertical backlit/daylight aperture quad (`y = 0..wallH * 0.9`) at the outer edge (`x+1` for east warp) with bright sky-blue/warm-white glow and floor chevron contrast.
- On initial truck load (or `MAP_TYPE_INDOOR` spawn on `InsideOfTruck`), orient the camera east (`DIR_EAST`) or bias `EYE_HEIGHT` slightly up (`0.68m`) so the player immediately reads the ramp on first frame.

---

## 2. Sparse Bedrooms, Poké Centers, Marts & Labs

### Observed Data & Screenshots
- `LAYOUT_LITTLEROOT_TOWN_BRENDANS_HOUSE_2F` (9×8) / `MAYS_HOUSE_2F` (9×8): `elevs: {0: 24, 3: 46, 4: 2}`, `border: [0x21f, 0x21f, 0x21f, 0x21f]`. Wall row `z=0` + row `z=1` (`0x214` `MB_NON_ANIMATED_DOOR = 0x60`, `0x255` `MB_REGION_MAP = 0x85`, `0x002` `MB_TELEVISION = 0x86`).
- `LAYOUT_POKEMON_CENTER_1F` (14×9): `elevs: {0: 45, 3: 80, 4: 1}`, `border: [0x201 × 4]`, south exit `0x65` × 2, `MB_UP_ESCALATOR (0x6a)` × 1 at `(1,6)`, `MB_COUNTER (0x80)` × 1, `MB_PC (0x83)` × 1, `MB_POKEMON_CENTER_BOOKSHELF (0xe2)` × 2, `MB_REGION_MAP (0x85)` × 2.
- `LAYOUT_MART` (11×8): `elevs: {0: 40, 3: 48}`, `border: [0x1 × 4]`, south exit `0x65` × 2, `MB_COUNTER (0x80)` × 3, `MB_SHOP_SHELF (0xe5)` × 16, `0x8f` (`MB_RUNNING_SHOES_INSTRUCTION`?) × 1 at `(0,4)`.
- Screenshots: `checkpoint_rival-room.png`, `checkpoint_after-clock.png`, `07_imported_checkpoint.png`.

### Concrete Defects
1. **Bare plaster replacement for `0x03ff` border tiles (`src/wasm/voxelSceneBuilder.ts:1680-1695`)**: Looking toward the south/east/west edges of `MaysHouse_2F`/`BrendansHouse_2F` hits `mt === 0x03ff`, which calls `addSidingWall` without clapboard, windows, or wall decor. Combined with `topOcc = 0.82` (`VoxelWebGLRenderer.ts:160`), `sideContrast = 0.86..0.94` (`VoxelWebGLRenderer.ts:178-180`), and `ceilColor` derived from floor luminance (`voxelSceneBuilder.ts:1920`), bedrooms look like flat olive-grey concrete boxes under a dark muddy brown ceiling (`checkpoint_rival-room.png`).
2. **Vertical wall stacking (`canStack`) breaks above props (`src/wasm/voxelSceneBuilder.ts:1126-1145,1700-1715`)**: When row `z=1` is a `prop` (`MB_PC = 0x83`, `MB_TELEVISION = 0x86`, `MB_POKEMON_CENTER_BOOKSHELF = 0xe2`, `MB_SHOP_SHELF = 0xe5`) rather than `indoorWall`, `open(x, z+1)` treats `z=1` as open! Row `z=0` pushes its full-height wall back to `z=1.0` while row `z=1` extrudes a freestanding `1.05–1.35m` cube jutting out into the room. Confirmed visually in `07_imported_checkpoint.png` (tall beige monolithic block on the left with stretched cross seam).
3. **Interior doors lack jambs, lintels, and floor thresholds (`src/wasm/voxelSceneBuilder.ts:1720-1723`)**: `door` (`0x214`, `beh=0x60`) renders as a single flat quad at `z + 0.92` with top height `wallH * 0.88` (`1.4256m`), leaving an **open `0.194m` vertical gap** below the `1.62m` ceiling that exposes the `z=0` wall `0.92m` further back. Confirmed in `checkpoint_after-clock.png` (bright grey/white soffit cavity visible above the recessed blue door).
4. **Unhandled interior warp/sign behaviors (`src/wasm/voxelSceneBuilder.ts:38-55,290`)**:
   - `MB_UP_ESCALATOR (0x6a)` in `OldaleTown_PokemonCenter_1F` `(1,6)` is missing from `isWarpBeh()`, so it is neither marked on the minimap (`5`) nor given stair geometry.
   - `MB_REGION_MAP (0x85)` in `BrendansHouse_2F` (`0x255`), `MaysHouse_2F`, and `PokemonCenter_1F` (`0x215/0x216`) is unhandled (falls through to `indoorWall` or `inRule.props`).
   - South arrow exits (`0x65`) in Poké Centers `(6..7, 8)` and Marts `(3..4, 7)` render only as flat floor mats; looking south shows a blank plaster wall with no visible exit door frame.
5. **Low ceiling & weak interior lighting contrast (`src/wasm/voxelSceneBuilder.ts:1540`, `src/wasm/VoxelWebGLRenderer.ts:124,1081`)**: `wallH = 1.62m` with `EYE_HEIGHT = 0.62m` and `ceilColor` tinted from the floor makes wood-floor bedrooms have brown ceilings and tile-floor labs/centers have grey ceilings, flattening figure-ground contrast between wall tops, posters, and ceiling.

### Prioritized Fixes
- Include wall-mounted props/shelves (`0xe0..0xe5`, `0x83`, `0x85`, `0x86`) when computing `canStack` upper-row continuation, OR render `prop`s shallower (`depth = 0.45–0.60m` snapped against the north wall) with the wall tile cleanly behind them at `z=1.0`.
- Close every interior door opening with top lintel (`wallH * 0.88 .. wallH`), left/right jambs (`z+0.92 .. z+1.0`), and a contrasting doormat/threshold strip (`y=0.008`).
- Add vertical exit doorframes/sunlit glass panels on `MB_SOUTH_ARROW_WARP` (`0x65`) tiles facing `0x03ff`, and add `MB_UP_ESCALATOR (0x6a)` / `MB_DOWN_ESCALATOR (0x6b)` to `isWarpBeh()`.
- Raise interior `wallH` to `~2.1–2.3m`, decouple `ceilColor` from floor color (use warm cream/off-white plaster indoors with subtle recessed ceiling light panels above counters/desks), and add a soft baseboard/window treatment on `0x03ff` perimeter walls.

---

## 3. Multi-Elevation Outdoor Maps

### Exact `map.bin` & `map.json` Elevation Breakdown

| Map / Layout | Size | Tileset (`sec`) | `elev` counts (all) | Walkable (`col=0`) by `elev` | Key Unhandled Behaviors | `border` |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **`Route110`** | 40×100 | `mauville` | `0:1382, 1:1203, 3:936, 4:294, 15:185` | `0:16, 1:1200, 3:908, 4:294, 15:185` | `0x70` (`MB_BRIDGE_OVER_OCEAN`): **592**, `0x7f` (`MB_BIKE_BRIDGE_OVER_BARRIER`): **6**, `0x0c` (`MB_MOUNTAIN_TOP`): **28** | `[0x170×4]` (`beh=0x15` water) |
| **`Route119`** | 40×140 | `fortree` | `0:2794, 1:621, 3:1750, 4:413, 15:22` | `0:24, 1:449, 3:1729, 4:413, 15:22` | `0x03` (`MB_LONG_GRASS`): **765**, `0x13` (`MB_WATERFALL`): **24**, `0x70`: **16**, `0xd3..0xd6` (rails): **55**, `0x0c`: **251** | `[0xc6, 0xc7, 0xc7, 0xc6]` (`beh=0x00`) |
| **`FortreeCity`** | 40×20 | `fortree` | `0:560, 3:184, 4:52, 15:4` | `0:18, 3:180, 4:52, 15:4` | `0x78` (`MB_FORTREE_BRIDGE`): **27**, `0x0a` (`MB_NO_RUNNING`): **69** | `[0xc6×4]` (`beh=0x00`) |
| **`SootopolisCity`** | 60×60 | `sootopolis` | `0:2079, 1:603, 3:918` | `1:601, 3:908` | `0x10` (`MB_POND_WATER`): **621**, `0x14` (`MB_SOOTOPOLIS_DEEP_WATER`): **19**, `0x0c`: **174** | `[0x2d9×4]` (`beh=0x00`, in `rock`!) |

### Concrete Defects
1. **Zero vertical heightfield / bridge deck support (`src/wasm/voxelSceneBuilder.ts:1024`)**: `const elev = (raw >> 12) & 0x0f;` is stored on `SceneCell` and **never read again**. All `elev=4` decks (Route 110 Cycling Road `294` walkable tiles + `7` cycling triathlete NPCs, Route 119 `413` walkable tiles + `7` bridge NPCs/items, Fortree treetop bridges `52` walkable tiles + `2` NPCs) flatten onto `y=0`, right next to water at `y=-0.09`. Players can't distinguish upper bike paths from ground routes beneath them, and `elev=15` ramp/transition tiles flatten completely.
2. **NPC sprite elevation ignored (`src/wasm/VoxelWebGLRenderer.ts:1225-1231`)**: `decodeLiveObjectSprites` reads `elevation` (`voxelAtlas.ts:520`), yet the billboard emitter hardcodes `y=0` at the base.
3. **Route 119 `MB_LONG_GRASS` blinds the camera (`src/wasm/voxelSceneBuilder.ts:1563-1568`, `src/wasm/FirstPersonRenderer.ts:89`)**: `765` tiles emit 3× `addCrossTuft` of height **`0.64m`**, which is **taller than `EYE_HEIGHT = 0.62m`**. Walking through Route 119 tall grass completely blocks forward sightlines.
4. **Route 119 `MB_WATERFALL (0x13)` rendered flat (`src/wasm/voxelSceneBuilder.ts:258`)**: `isWaterBeh()` includes `MB_WATERFALL`, so the 24 waterfall tiles draw flat at `y=-0.09` instead of vertical animated water curtains spanning upper/lower tiers.
5. **Fortree City rule set is missing treehouse walls & fences (`src/wasm/emeraldTilesetRules.ts:236-249`)**: `OUTDOOR_TILESET_RULES.fortree` has **`wall: S([])`**, **`fence: S([])`**, and only **3** roof tiles (`0x263, 0x264, 0x265`). Treehouse facades and bridge railings fall through to the generic fallback (`greenness > 10 ? 'tree' : 'wall'` at `voxelSceneBuilder.ts:1066-1073`), turning wooden walkways/treehouses into pine trees or tiny `sign` cubes.
6. **Sootopolis City rule set has conflicting overlapping IDs (`src/wasm/emeraldTilesetRules.ts:485-499`)**:
   - `0x201, 0x202` appear in **both `roof` and `wall`**.
   - `0x209, 0x20a, 0x20b, 0x218` appear in **both `roof` and `rock`**.
   - `0x254` appears in **both `roof` and `cliff`**; `0x255, 0x25f` appear in **both `wall` and `cliff`**.
   - Because `isRoof` is tested before `isWall`/`isCliff`/`isRock`, crater cliffs get sucked into pitched gable house clusters.
   - `far = 42.0` / `fogEnd = 40.0` (`VoxelWebGLRenderer.ts:1066`) also fades out the opposite wall of Sootopolis's 60×60 crater basin.
7. **Ledge orientation & `MB_JUMP_NORTH` gap (`src/wasm/voxelSceneBuilder.ts:1630-1678`)**: `checkpoint_route-blocker-cleared.png` shows the south-facing ledge (`MB_JUMP_SOUTH`) stretching the dark overhanging cliff shadow into a thick scalloped strip mid-slope. Meanwhile `MB_JUMP_NORTH (0x3a)` has no dedicated ramp branch and falls back to a flat box.

### Prioritized Fixes
- Map walkable `elev` values (`1`=water `-0.12`, `3`=ground `0.0`, `4`=elevated deck `+0.95` with underside support pillars on `MB_BRIDGE_OVER_OCEAN`/`MB_FORTREE_BRIDGE`, `15`=stair/ramp interpolator) and apply matching `camY` + billboard base `y` from `gObjectEvents` elevation.
- Lower `MB_LONG_GRASS` tuft height from `0.64m` to `0.40–0.46m` (or raise `EYE_HEIGHT` to `0.78–0.85m`, which also fixes close-range NPC framing below).
- Add explicit `fortree` `wall`/`fence`/`roof` rules and deduplicate `sootopolis` rule sets (`roof` vs `wall`/`cliff`/`rock`).
- Emit vertical waterfall quads with scrolling UV offset for `MB_WATERFALL (0x13)`, and add `MB_JUMP_NORTH (0x3a)` ramp geometry plus cleaner top/front UV split on ledges.

---

## 4. Neighbor Map Connection Seams & Border Padding

### Exact Findings (`pokeemerald/src/fieldmap.c:107-320`, `src/wasm/voxelSceneBuilder.ts:991,1029-1037`, `src/wasm/FirstPersonRenderer.ts:104,663`)
1. **Border padding covers only `4` of the `MAP_OFFSET = 7` margin tiles (`voxelSceneBuilder.ts:1029-1037`)**: When a side has no connection (e.g., Littleroot Town west/east/south), tiles `0..2` and `w-3..w-1` remain `0x03ff` and fall back to flat `defaultFloor` grass. With `fogEnd = 40.0` (`VoxelWebGLRenderer.ts:1066`), the camera easily sees past the `4`-tile tree belt straight onto a knife-edge sky horizon (`04_overworld.png`, `05b_lab_exit.png`).
2. **Hard-coded `col = 1` on non-water border blocks (`voxelSceneBuilder.ts:1037`)**: Any non-water border tile is forced solid (`col=1`). On **Sootopolis City**, `border = [0x2d9 × 4]`, and `0x2d9` is **both `floor` and `rock`** (`emeraldTilesetRules.ts:486,491`), turning the entire outer skirt into solid rock blocks. On **Route 119 / Fortree City**, `border` is `0xc6`/`0xc7` (`beh=0x00`), which is **not** in `GENERAL_OUTDOOR_RULE.treeOverhang` (`0x1c6`/`0x1c7`), so forcing `col=1` sends it through the generic `greenness > 10 ? 'tree' : 'wall'` heuristic.
3. **Cross-tileset connection seam corruption (`fieldmap.c:190-320`, `FirstPersonRenderer.ts:663`)**: Connected margins (`MAP_OFFSET = 7`) copy neighbor metatiles directly into `gBackupMapLayout`, including secondary IDs (`>= 0x200`). `buildVoxelScene` decodes the entire buffer with the *current* map's `secondaryMetatiles` and `OUTDOOR_TILESET_RULES[secondaryKey]`. Examples with mismatched secondary tilesets:
   - `Route110` (`mauville`) ↔ `Route103` (`petalburg`, `offset: 60`)
   - `Route119` (`fortree`) ↔ `Route118` (`mauville`, `offset: -40`)
4. **Roof fascia bargeboard tab artifact (`src/wasm/voxelSceneBuilder.ts:1903-1910`)**: Both `04_overworld.png` (top-left edge + house gable peak) and `06_first_person_movement.png` show jagged diagonal trim tabs poking past the roof ridge/eaves because the bargeboard quads use `yRidge + 0.04` / `yEave - 0.06` at `x0`/`x1` without clipping cleanly against the roof slope plane.
5. **Close-range billboard framing (`src/wasm/VoxelWebGLRenderer.ts:583,1225`, `src/wasm/FirstPersonRenderer.ts:89`)**: At `1.0` tile distance with `EYE_HEIGHT = 0.62`, `tanHalfFovY = 0.44` (`~47.5°` vFOV), the vertical frustum shows `y ∈ [0.18, 1.06]` — cropping NPC bodies below the chest (`04_overworld.png`) and rival heads right at the bottom edge (`checkpoint_route-blocker-cleared.png`).

### Prioritized Fixes
- Extend outdoor border fill to all `7` margin tiles (plus a lightweight distant horizon skirt mesh or ground-plane extension out to `far = 56m` colored to match border tile/fog) so towns never float against bare sky.
- Pass neighbor `MapHeader` tileset metadata (or detect `cMap` secondary tileset per quadrant in `FirstPersonRenderer`) when decoding connected margin strips with non-matching secondary tilesets.
- Remove `0x2d9` from `sootopolis.rock` and explicitly classify `0x0c6`/`0x0c7` in `GENERAL_OUTDOOR_RULE`.
- Trim roof bargeboard quads flush to `(midZ, yRidge)` and outer slope normals so peaks never emit stray floating tabs.
- Raise `EYE_HEIGHT` slightly (`0.72–0.78m`) or widen `tanHalfFovY` slightly (`0.50`) and adjust `computeBillboardScale` floor from `0.66` to `0.56` at `dist <= 1.0` so adjacent NPCs remain framed head-to-waist.

---

## 5. Cave & Underwater Readability

### Exact Map Data
- **`RusturfTunnel`** (`LAYOUT_RUSTURF_TUNNEL` 36×24, `MAP_TYPE_UNDERGROUND = 4`, `weather = WEATHER_FOG_HORIZONTAL`, `requires_flash: false`): `elevs: {0: 687, 3: 177}`, `MB_CAVE (0x08)`: **502**, `MB_SOUTH_ARROW_WARP (0x65)`: **3** (`(4,10)`, `(29,16)`, `(18,20)`), `border: [0x211 × 4]`.
- **`GraniteCave_1F`** (42×15, `MAP_TYPE_UNDERGROUND = 4`, `requires_flash: false`): `elevs: {0: 420, 3: 210}`, `MB_CAVE`: **341**, `MB_LADDER (0x61)`: **2**, `MB_SOUTH_ARROW_WARP (0x65)`: **2**.
- **`GraniteCave_B1F`** (32×26, `MAP_TYPE_UNDERGROUND = 4`, **`requires_flash: true`**): `elevs: {0: 534, 3: 298}`, `MB_CAVE`: **386**, `MB_LADDER (0x61)`: **7**, `MB_CRACKED_FLOOR (0xd2)`: **62**.
- **`Underwater_Route124`** (80×80, `MAP_TYPE_UNDERWATER = 5`, `weather = WEATHER_UNDERWATER_BUBBLES`): `elevs: {0: 5502, 3: 898}`, `MB_NO_SURFACING (0x19)`: **308**, `MB_SEAWEED_NO_SURFACING (0x2a)`: **406**, `border: [0x213 × 4]` (`0x213` is inside `underwater.caveWall`!).

### Concrete Defects
1. **Underwater inherits solid cave ceiling and floor-averaged mud color (`src/wasm/voxelSceneBuilder.ts:978-980,1540-1556,1920`)**: `const isCave = mapType === 4 || isUnderwater;` forces `wallH = 1.95m` and emits an opaque overhead ceiling. At line `1920`, `ceilSamples > 0` **overwrites** the hardcoded underwater fallback `[0.09, 0.34, 0.48]` with `0.45 + avgFloorRGB * 0.50` (a bright sand/teal slab overhead instead of open ocean water surface).
2. **Underwater has zero camera fill light & aggressive fog (`src/wasm/VoxelWebGLRenderer.ts:121-125,1069-1072`)**: The lantern check explicitly skips underwater (`uIsUnderwater < 0.5`), while fog starts at `4.0m` and hits 100% by `14.5m` — making 80×80 seafloor trenches nearly unreadable.
3. **Cave weather fog ignored; exits & ladders invisible (`src/wasm/VoxelWebGLRenderer.ts:1073-1090`, `src/wasm/voxelSceneBuilder.ts:290,1095-1096`)**:
   - `else if (meta.isCave)` short-circuits `WEATHER_FOG_HORIZONTAL` (in `RusturfTunnel`), always locking caves to `fogStart = 4.5, fogEnd = 18.0`, dark brown `[0.16, 0.13, 0.12]`.
   - `MB_LADDER (0x61)` (9 total in Granite Cave 1F/B1F) and `MB_SOUTH_ARROW_WARP (0x65)` (3 in Rusturf Tunnel, 2 in Granite Cave 1F) render as flat floor quads only. There is no vertical ladder prop, shaft hole, or daylight glow at tunnel exits.
4. **No Flash radius / `requires_flash` integration**: `GraniteCave_B1F` (`requires_flash: true`) receives the identical `lantern = exp(-dist * 0.20) * 0.82` (`VoxelWebGLRenderer.ts:122`) as well-lit `RusturfTunnel`.
5. **Unhandled underwater flora & dive/surface cues**: Neither `MB_SEAWEED (0x22)` nor `MB_SEAWEED_NO_SURFACING (0x2a)` (`406` tiles in Route 124) emits swaying kelp cutout tufts, and dive-emerge zones have no vertical sunbeam/bubble column distinguishing them from `MB_NO_SURFACING (0x19)` (`308` tiles).
6. **Disabled `canStack` in caves (`src/wasm/voxelSceneBuilder.ts:1700`)**: `!isCave` disables vertical 2-row wall stacking, so cave archways and multi-tile cliff borders squash a single metatile across `wallH = 1.95m`.

### Prioritized Fixes
- Decouple `isUnderwater` from `isCave`: skip the opaque ceiling (render sunlit animated ocean surface plane at `y = 3.2m` looking up, or underwater sky dome gradient), keep `ceilColor` fixed to deep cerulean `[0.09, 0.34, 0.48]`, push `fogStart/fogEnd` to `6.5 / 24.0`, and add subtle cool headlamp/ambient fill.
- Build vertical geometry for `MB_LADDER (0x61)` (wooden rungs + light shaft) and backlit archway glow quads for cave `MB_SOUTH/NORTH/EAST/WEST_ARROW_WARP` exits (`RusturfTunnel`, `GraniteCave_1F`).
- Pass `requiresFlash` (from `gMapHeader` flags) to `VoxelWebGLRenderer` to modulate cave lantern decay (`0.20` lit vs `0.45` dark / `0.14` Flash active).
- Emit swaying cutout kelp tufts for `MB_SEAWEED`/`MB_SEAWEED_NO_SURFACING` (`0x22`/`0x2a`) and vertical translucent sunbeam columns over surfaceable tiles (non-`0x19`, non-`0x2a` open water).
