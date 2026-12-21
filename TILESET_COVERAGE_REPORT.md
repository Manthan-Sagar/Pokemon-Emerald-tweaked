# Pokémon Emerald Secondary Tileset Coverage Report

Audit of `pokeemerald/src/data/tilesets/headers.h` and `pokeemerald/data/layouts/layouts.json` against `OUTDOOR_TILESET_RULES` and `INTERIOR_TILESET_RULES` in [`src/wasm/emeraldTilesetRules.ts`](file:///C:/Users/manth/.t3/projects/basics/src/wasm/emeraldTilesetRules.ts) and their consumption in [`src/wasm/voxelSceneBuilder.ts`](file:///C:/Users/manth/.t3/projects/basics/src/wasm/voxelSceneBuilder.ts).

Generated/verified via [`scripts/audit_tileset_rules.mjs`](file:///C:/Users/manth/.t3/projects/basics/scripts/audit_tileset_rules.mjs) (`node scripts/audit_tileset_rules.mjs`).

## 1. Summary Counts

| Metric | Count | Notes |
| --- | ---: | --- |
| Primary tilesets (`headers.h`) | 3 | `gTileset_General`, `gTileset_Building`, `gTileset_SecretBase` |
| Total secondary tilesets (`headers.h`) | 72 | `isSecondary = TRUE` |
| Covered in `OUTDOOR_TILESET_RULES` | 29 | 25 outdoor-only + 4 shared with interior |
| Covered in `INTERIOR_TILESET_RULES` | 45 | 41 interior-only + 4 shared with outdoor |
| Covered in both maps | 4 | `battle_frontier`, `battle_palace`, `contest`, `facility` |
| Uncovered secondary tilesets | 2 | `gTileset_Unused1`, `gTileset_Unused2` |
| Total layouts (`layouts.json`) | 441 | 440/441 (99.8%) use a covered secondary tileset |

### Uncovered Secondary Tilesets (Sorted by Layout Usage Descending)

| Symbol | Rule Key | Layouts | Notes |
| --- | --- | ---: | --- |
| `gTileset_Unused1` | `unused1` | 0 | Unused placeholder tileset in `headers.h` |
| `gTileset_Unused2` | `unused2` | 0 | Unused placeholder tileset in `headers.h` |

*(Note: 1 layout in `layouts.json`, `LAYOUT_UNUSED_OUTDOOR_AREA`, has `"secondary_tileset": "0"`.)*

### Covered Tilesets by Layout Usage (Top & Notable)

**Outdoor (`OUTDOOR_TILESET_RULES`, 29 keys):**
- `gTileset_Cave` (`cave`): **61** layouts (`total=199`, `caveWall=199`, all other sets `0`)
- `gTileset_Facility` (`facility`): **26** layouts (`total=267`, `cliff=38, rock=215, shrub=14`)
- `gTileset_Pacifidlog` (`pacifidlog`): **21** layouts (`total=121`, `roof=6, wall=8, cliff=36, rock=47, caveWall=24`)
- `gTileset_Contest` (`contest`): **19** layouts (`total=20`, `rock=19, shrub=1`)
- `gTileset_InsideShip` (`inside_ship`): **14** layouts (`total=97`, `roof=3, wall=27, cliff=26, rock=35, shrub=6`)
- `gTileset_Lavaridge` (`lavaridge`): **13** layouts (`total=199`, `roof=11, wall=9, cliff=65, rock=95, shrub=10, flowers=2, fence=7`)
- `gTileset_BattleFrontier` (`battle_frontier`): **12** layouts (`total=21`, `cliff=8, rock=13`)
- `gTileset_Underwater` (`underwater`): **12** layouts (`total=61`, `caveWall=61`)
- `gTileset_Lilycove` (`lilycove`): **10** layouts (`total=217`)
- `gTileset_Rustboro` (`rustboro`): **8** layouts (`total=218`)
- `gTileset_Mauville` (`mauville`): **7** layouts (`total=278`)
- `gTileset_Mossdeep` (`mossdeep`): **7** layouts (`total=154`, `cliff=0`)
- `gTileset_NavelRock` (`navel_rock`): **7** layouts (`total=66`, `caveWall=66`)
- `gTileset_Dewford` (`dewford`): **6** layouts (`total=97`)
- `gTileset_Petalburg` (`petalburg`): **6** layouts (`total=103`, `cliff=0`)
- `gTileset_Fallarbor` (`fallarbor`): **5** layouts (`total=151`)
- `gTileset_MeteorFalls` (`meteor_falls`): **5** layouts (`total=85`, `caveWall=85`)
- `gTileset_Fortree` (`fortree`): **4** layouts (`total=127`, `roof=3, wall=0, cliff=33, rock=43, shrub=48`)
- `gTileset_MirageTower` (`mirage_tower`): **4** layouts (`total=23`, `caveWall=23`)
- Remaining 10 outdoor keys (`battle_palace` 3, `slateport` 3, `bike_shop` 2, `sootopolis` 2, `battle_frontier_outside_east` 1, `battle_frontier_outside_west` 1, `ever_grande` 1, `inside_of_truck` 1, `island_harbor` 1, `rusturf_tunnel` 1).

**Interior (`INTERIOR_TILESET_RULES`, 45 keys):**
- Highest usage: `generic_building` (**38**, `total=256`), `facility` (**26**, `total=31`: `walls=28, props=3`), `battle_pyramid` (**19**, `total=95`), `contest` (**19**, `total=75`), `battle_frontier` (**12**, `total=106`), `shop` (**10**, `total=138`), `trick_house_puzzle` (**8**, `total=61`), `battle_pike` (**7**, `total=54`), `elite_four` (**7**, `total=144`), `trainer_hill` (**6**, `total=176`).

---

## 2. High-Impact Rule Gaps & Classification Risks by Biome

Even though 70/72 secondary tilesets have *an* entry, [`voxelSceneBuilder.ts`](file:///C:/Users/manth/.t3/projects/basics/src/wasm/voxelSceneBuilder.ts#L978-L1150) routes `isOutdoor` vs Interior/Cave/Underwater strictly by `mapType`, which causes **90+ layouts** to miss their rules completely:

1. **Moving Truck (`gTileset_InsideOfTruck`, 1 layout: `LAYOUT_INSIDE_OF_TRUCK`)**
   - **Gap:** Present only in `OUTDOOR_TILESET_RULES` (`rock=15`), **missing from `INTERIOR_TILESET_RULES`**.
   - **Risk:** `mapType === 8` (indoor) sets `isOutdoor = false`, so `inRule` is `null`. All solid truck walls and cargo boxes fall back to `col !== 0 ? 'indoorWall' : 'floor'` at full `wallH = 1.62` instead of low `prop` boxes.

2. **Bedrooms & Player Houses (`gTileset_BrendansMaysHouse`, 4 layouts)**
   - **Gap:** Hand-tuned in `INTERIOR_TILESET_RULES` (`walls=72, props=15`), but `props` only covers 15 metatiles.
   - **Risk:** Unmapped furniture/decor with `col !== 0` (unless tagged `MB_PC`/`MB_TELEVISION`) extrudes as full-height `indoorWall` instead of `prop`.

3. **Poké Centers & Marts (`gTileset_PokemonCenter` 4, `gTileset_Shop` 10, `gTileset_CableClub` 5, `gTileset_UnionRoom` 1)**
   - **Gap:** `union_room` has `props=0` (`walls=12`); `cable_club` has `props=11`.
   - **Risk:** Counters/PCs rely on `MB_COUNTER`/`MB_PC` behavior checks, while decorative machines, plants, or display stands not in `props` become full-height `indoorWall`.

4. **Caves (`gTileset_Cave` 61, `gTileset_NavelRock` 7, `gTileset_MeteorFalls` 5, `gTileset_MirageTower` 4, `gTileset_RusturfTunnel` 1 — 78 layouts)**
   - **Critical Gap:** All 5 cave tilesets exist **only** in `OUTDOOR_TILESET_RULES` (populating `caveWall` exclusively) and are **absent from `INTERIOR_TILESET_RULES`**.
   - **Risk:** `isCave = mapType === 4 || isUnderwater` forces `isOutdoor = false`, so `outRule` is ignored and **`caveWall` has 0 references in `voxelSceneBuilder.ts`**. Granite Cave, Meteor Falls, Rusturf Tunnel, Mirage Tower, Navel Rock, and Victory Road all have `inRule === null` and render every solid metatile as generic `indoorWall` (`wallH = 1.95`) with no boulder/pillar/rock distinction.

5. **Underwater (`gTileset_Underwater` 12 layouts, plus 2 `gTileset_InsideShip` underwater layouts)**
   - **Critical Gap:** `underwater` is **only** in `OUTDOOR_TILESET_RULES` (`caveWall=61`), not `INTERIOR_TILESET_RULES`. `inside_ship` (14 layouts total) is also **only** in `OUTDOOR_TILESET_RULES` (`wall=27, rock=35, cliff=26`).
   - **Risk:** `mapType === 5` sets `isUnderwater = true`, `isCave = true`, `isOutdoor = false`, so both `underwater` and `inside_ship` hit `inRule === null`. Seabed coral/kelp/trench walls and Abandoned Ship/S.S. Tidal interiors fall back to plain `indoorWall`.

6. **Coastal & Water Routes (Route 103 `petalburg`, Routes 105–107 `dewford`, Routes 108–109 `slateport`, Routes 124–129 `mossdeep`)**
   - **Gap:** `petalburg` (`cliff=0, rock=1`) and `mossdeep` (`cliff=0, rock=42`) have zero `cliff` rules.
   - **Risk:** `voxelSceneBuilder.ts` relies on `analyzeWaterTilePixels` to reclassify `cliff`/`rock`/`wall` touching water into `water` or `seaRock`, but tiles marked `explicitWallFlags[idx] === 1` are skipped. Unmapped coastal rocks/ledges that hit the `wall` fallback (`greenness <= 10`) get `explicitWallFlags = 1` and extrude as vertical walls instead of `seaRock`.

7. **Bridges & Elevated Paths (Route 110 `mauville`, Routes 119–120 & Fortree `fortree`, `pacifidlog`)**
   - **Gap:** `fortree` has `wall=0, fence=0` (`cliff=33, rock=43, shrub=48`); `pacifidlog` has `roof=6, wall=8, cliff=36, rock=47, caveWall=24`; `mauville` has `rock=113, fence=18`. There is no `bridge`/`walkway` `CellKind` in `voxelSceneBuilder.ts`.
   - **Risk:** Walkable elevated bridges (`col === 0`) flatten to `y=0`, while bridge railings/supports (`col !== 0`) are classified as `cliff`/`rock` or fall back to `tree`/`wall`. Fortree treehouse walls (`wall=0`) also lack explicit `wall` rules.

8. **Desert (Route 111 `mauville`)**
   - **Gap:** Shares `mauville` (`rock=113, cliff=6, shrub=32`).
   - **Risk:** Desert sand dunes/mesas not in `cliff`/`rock` fall back to `wall` when `col !== 0`, which can form spurious `buildingId` clusters if `>= 3` tiles are adjacent.

9. **Volcano & Ash (Route 112 & Mt. Chimney `lavaridge` 13 layouts; Route 113 `fallarbor` 5 layouts)**
   - **Gap:** `lavaridge` (`cliff=65, rock=95`) and `fallarbor` (`cliff=49, rock=25`).
   - **Risk:** `MB_ASHGRASS` (`0x24`) correctly maps to `'grass'`, but volcanic crater rims, cable-car station structures, and ash-covered rocks rely on `cliff`/`rock` without distinct volcanic/ash prop heights.

10. **Gyms (8 tilesets, 10 layouts)**
    - **Gap:** `sootopolis_gym` (`walls=53, props=4`), `petalburg_gym` (`walls=23, props=5`), and `fortree_gym` (`walls=29, props=6`) have very few `props` entries.
    - **Risk:** Gym puzzle obstacles (ice/cracked floor borders, rotating gates, switches) with `col !== 0` render as full-height `indoorWall` (`1.62`).

11. **Elite Four (`gTileset_EliteFour`, 7 layouts)**
    - **Gap:** Well-populated (`walls=53, props=91`), but all auto-extracted props use uniform `1.13` height.

12. **Battle Frontier (`gTileset_BattleFrontier` 12, `Facility` 26, `BattlePyramid` 19, `BattlePike` 7, `BattleDome` 4, `BattleTent` 4, `BattleArena` 3, `BattleFactory` 3, `BattlePalace` 3, `BattleFrontierOutsideEast` 1, `BattleFrontierOutsideWest` 1, `BattleFrontierRankingHall` 1)**
    - **Gap:** `facility` interior (26 layouts) has only `walls=28, props=3`. `battle_frontier` outdoor has `roof=0, wall=0, cliff=8, rock=13`.
    - **Risk:** Facility rooms lack prop differentiation; outdoor `battle_frontier` tileset maps rely on `wall` fallback for any unmapped structures.

---

## 3. Prioritized Upgrade Plan

1. **P0 — Wire Caves & Underwater (`voxelSceneBuilder.ts` + `emeraldTilesetRules.ts`) — 90 layouts**
   - Read `outRule.caveWall` in `voxelSceneBuilder.ts` when `isCave || isUnderwater` (currently 0 references), **or** generate `INTERIOR_TILESET_RULES` entries for `cave` (61), `underwater` (12), `navel_rock` (7), `meteor_falls` (5), `mirage_tower` (4), and `rusturf_tunnel` (1).
2. **P0 — Move/Add Indoor-Only Tilesets to `INTERIOR_TILESET_RULES` — 17 layouts**
   - Add `inside_ship` (14 layouts), `bike_shop` (2 layouts), and `inside_of_truck` (1 layout, mapping cargo boxes/crates to `prop` heights `0.65–1.10`) to `INTERIOR_TILESET_RULES`.
3. **P1 — Enrich Sparse High-Impact Interiors (`emeraldTilesetRules.ts`)**
   - Expand `props` for `facility` (26 layouts, currently 3 props), `sootopolis_gym` (2 layouts, 4 props), `petalburg_gym` (1 layout, 5 props), `fortree_gym` (1 layout, 6 props), `union_room` (1 layout, 0 props), and `brendans_mays_house` (4 layouts, 15 props).
4. **P1 — Add Elevated Bridge / Walkway Support (`voxelSceneBuilder.ts` + `fortree`, `pacifidlog`, `mauville`, `island_harbor`)**
   - Introduce a `bridge` / `fence` distinction for Fortree treetop bridges, Pacifidlog log walkways, Route 110 Cycling Road, and Island Harbor piers so railings don't extrude as `cliff`/`rock`.
5. **P2 — Fill Coastal `cliff` & Frontier `roof`/`wall` Gaps (`petalburg`, `mossdeep`, `battle_frontier`)**
   - Populate `cliff` for `petalburg` and `mossdeep` (currently `0`) and `roof`/`wall` for `battle_frontier` outdoor (currently `0`) to prevent `wall` fallback and spurious `buildingId` clustering.
