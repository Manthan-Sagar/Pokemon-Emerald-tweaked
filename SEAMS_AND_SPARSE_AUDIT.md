# Seam and sparse tileset audit

## Connection seams

**Feasible with the existing binary.** `WebAssembly.Module.exports` on `public/pokeemerald.wasm` reports `memory`, globals `gMapHeader`, `gBackupMapLayout`, `gMapGroups`, and functions `Overworld_GetMapHeaderByGroupAndId` and `GetMapHeaderFromConnection`. The name is `Overworld_GetMapHeaderByGroupAndId`, not `GetMapHeaderByGroupAndId`. `src/wasm/types.ts` permits these through its export index signature, but does not declare them individually. Globals hold linear-memory addresses, not the structs themselves. No runtime rendering test was performed.

WASM32 little-endian struct offsets (bytes):

- `MapHeader`: `mapLayout` pointer +0, `connections` pointer +12.
- `MapConnections`: signed count +0, array pointer +4.
- `MapConnection`: direction u8 +0, signed offset i32 +4, mapGroup u8 +8, mapNum u8 +9, stride 12.
- `MapLayout`: width i32 +0, height i32 +4, border pointer +8, map pointer +12, primary tileset pointer +16, secondary tileset pointer +20.
- `Tileset`: tiles pointer +4, palettes pointer +8, metatiles pointer +12, attributes pointer +16. `BackupMapLayout`: width +0, height +4, map pointer +8.

Algorithm: read `gMapHeader.connections`; for each cardinal connection call `Overworld_GetMapHeaderByGroupAndId(group, num)`, read neighbor layout and tileset pointers, and associate the corresponding backup-grid strip with that neighbor's tilesets. The current map begins at backup (7,7), whose dimensions are current width+15 and height+14. Copy rectangles are north: neighbor bottom 7 rows, south: top 7 rows, west: rightmost 7 columns, east: leftmost 8 columns. On the parallel axis the neighbor starts at `offset+7`; clip to the backup grid and neighbor extent, matching `FillNorth/South/West/EastConnection`. Preserve connection iteration order where strips overlap. For each grid cell use the live `gBackupMapLayout.map` entry, mask ID with `0x3ff`, and select primary for IDs below 0x200, secondary otherwise; index secondary metatiles and attributes by `id-0x200`. Read tiles, palettes, metatile definitions and attributes from that selected neighbor. The grid contains IDs only, so ownership comes from the connection rectangles, not from the entry itself. The original engine's `GetMetatileAttributesById` uses the current map tilesets; decoding using the neighbor is a renderer choice and can differ from game behavior. Validate pointer bounds and account for undefined/border cells and runtime map mutations.

Examples from map JSON: Route110 west to Route103 offset +60 (reverse east -60), Mauville versus Petalburg; Route119 south to Route118 offset -40 (reverse north +40), Fortree versus Mauville.

## Sparse tilesets: verified results and limits

Method: scan all layouts with each named secondary tileset; count distinct secondary IDs with `(mapEntry & 0x0c00) != 0` and occurrences across layout `map.bin` files, including unused layouts. An ID can occur in multiple layouts and with multiple collision values. Attributes describe behavior, not a reliable visual role. The existing report's rule counts do not establish a missing visual feature. Counts below are observations, not claimed counts of misclassifications.

| Tileset | Layouts | Solid secondary IDs | Solid cells | Source-backed finding |
| --- | ---: | ---: | ---: | --- |
| Fortree | 4 | 132 | 716 | `0x271` is a named shrub, 13 cells on Routes 119/120. Named bridge IDs `0x24E`, `0x24F`, `0x256`, `0x257`, `0x297`, `0x29F` have no solid occurrences in these map files. No solid wall, fence, rail or bridge role established. |
| Petalburg | 6 | 68 | 140 | No cliff role established from collision/behavior. Named doors `0x248`, `0x249`, `0x287` occur in 5 solid cells. |
| Mossdeep | 7 | 177 | 2949 | No cliff role established. Named doors `0x2A1`, `0x2ED` occur in 7 solid cells. |
| Battle Frontier | 12 | 123 | 421 | All 21 associated map JSONs are indoor, so the outdoor roof/wall rule gap has no demonstrated map consumer. Interior rule lacks 19 solid IDs (53 cells): `0x20E, 0x2B3, 0x2B4, 0x2B5, 0x328, 0x32A, 0x32C, 0x358, 0x359, 0x35A, 0x35B, 0x35C, 0x369, 0x36A, 0x36C, 0x370, 0x371, 0x372, 0x373`. Source labels identify `0x20E` as elevator door (8 cells) and `0x32A` as elevator top (6 cells), not necessarily props. |
| Facility | 26 | 289 | 4889 | 258 solid IDs (4746 cells) absent from the interior rule; this aggregate includes route and underground layouts, where map-type routing differs. Behavior `MB_COUNTER` identifies `0x219` (68 cells) as a counter, absent from interior sets; `0x38E`, `0x38F`, `0x39C` are counter behavior but already in `walls`. This is behavior evidence, not proof of a particular prop height. |
| Union Room | 1 | 12 | 30 | All 12 solid secondary IDs are already present in the interior rule. No missing solid prop established. |
| Sootopolis Gym | 2 | 57 | 614 | All solid secondary IDs are already present in the interior rule. No misclassified prop established. |
| Petalburg Gym | 1 | 29 | 528 | `0x208` is absent from the interior rule (360 solid cells); its visual role is unverified. `0x218` is explicitly named sliding door frame 0 (12 cells) and is currently in `walls`; do not infer prop treatment from its name. |
| Fortree Gym | 1 | 38 | 299 | Interior rule omits `0x236`, `0x237`, `0x24F` (4 solid cells total); visual roles are unverified. |

`MB_COUNTER` is 0x80 in the attribute low byte. For Battle Frontier, solid counter-behavior IDs absent from its interior rule are `0x359` (2), `0x35A` (2), `0x369` (2), `0x36A` (2); these are candidates for counter rendering. Other solid counter-behavior IDs `0x210`, `0x212`, `0x214`, `0x219`, `0x386`, `0x3F2` already occur in its rule. Check the renderer's behavior precedence before changing any set.

These data do not support exact wall, roof, cliff, fence, rail, bridge, or general prop classifications for the remaining unlabeled IDs. Inspect the actual metatile graphics and map context before adding role rules; collision alone cannot distinguish a wall from a counter, floor boundary, cliff or decorative object. Dynamic metatile changes are not counted.
