/**
 * Browser asset loader & cache for authentic Pokémon Emerald pixel art PNGs
 * extracted from pret/pokeemerald into public/assets/emerald/.
 *
 * Safe in headless/Vitest environments where Image or ctx.drawImage may be absent.
 */

const imageCache = new Map<string, HTMLImageElement>();
const failedAssets = new Set<string>();
let corePreloaded = false;

/** Species with extracted pret/pokeemerald PNGs under public/assets/emerald/pokemon/. */
const EXTRACTED_POKEMON_SPECIES = new Set<string>([
  'abra', 'absol', 'aggron', 'alakazam', 'altaria', 'anorith', 'armaldo', 'aron', 'azumarill', 'azurill',
  'bagon', 'baltoy', 'banette', 'barboach', 'beautifly', 'beldum', 'bellossom', 'blaziken', 'breloom', 'cacnea',
  'cacturne', 'camerupt', 'carvanha', 'cascoon', 'castform', 'chimecho', 'chinchou', 'clamperl', 'claydol', 'combusken',
  'corphish', 'corsola', 'cradily', 'crawdaunt', 'crobat', 'delcatty', 'deoxys', 'dodrio', 'doduo', 'donphan',
  'dusclops', 'duskull', 'dustox', 'electrike', 'electrode', 'exploud', 'feebas', 'flygon', 'gardevoir', 'geodude',
  'girafarig', 'glalie', 'gloom', 'golbat', 'goldeen', 'golduck', 'golem', 'gorebyss', 'graveler', 'grimer',
  'groudon', 'grovyle', 'grumpig', 'gulpin', 'gyarados', 'hariyama', 'heracross', 'horsea', 'huntail', 'igglybuff',
  'illumise', 'jigglypuff', 'jirachi', 'kadabra', 'kecleon', 'kingdra', 'kirlia', 'koffing', 'kyogre', 'lairon',
  'lanturn', 'latias', 'latios', 'lileep', 'linoone', 'lombre', 'lotad', 'loudred', 'ludicolo', 'lunatone',
  'luvdisc', 'machamp', 'machoke', 'machop', 'magcargo', 'magikarp', 'magnemite', 'magneton', 'makuhita', 'manectric',
  'marill', 'marshtomp', 'masquerain', 'mawile', 'medicham', 'meditite', 'metagross', 'metang', 'mightyena', 'milotic',
  'minun', 'mudkip', 'muk', 'natu', 'nincada', 'ninetales', 'ninjask', 'nosepass', 'numel', 'nuzleaf',
  'oddish', 'pelipper', 'phanpy', 'pichu', 'pikachu', 'pinsir', 'plusle', 'poochyena', 'psyduck', 'raichu',
  'ralts', 'rayquaza', 'regice', 'regirock', 'registeel', 'relicanth', 'rhydon', 'rhyhorn', 'roselia', 'sableye',
  'salamence', 'sandshrew', 'sandslash', 'sceptile', 'seadra', 'seaking', 'sealeo', 'seedot', 'seviper', 'sharpedo', 'shedinja', 'shelgon',
  'shiftry', 'shroomish', 'shuppet', 'silcoon', 'skarmory', 'skitty', 'slaking', 'slakoth', 'slugma', 'snorunt',
  'solrock', 'spheal', 'spinda', 'spoink', 'starmie', 'staryu', 'surskit', 'swablu', 'swalot', 'swampert',
  'swellow', 'taillow', 'tentacool', 'tentacruel', 'torchic', 'torkoal', 'trapinch', 'treecko', 'tropius', 'vibrava',
  'vigoroth', 'vileplume', 'voltorb', 'volbeat', 'vulpix', 'wailmer', 'wailord', 'walrein', 'weezing', 'whiscash',
  'whismur', 'wigglytuff', 'wingull', 'wobbuffet', 'wurmple', 'wynaut', 'xatu', 'zangoose', 'zigzagoon', 'zubat',
]);

function resolveBaseUrl(): string {
  try {
    const meta = import.meta as unknown as { env?: { BASE_URL?: string } };
    const base = meta?.env?.BASE_URL ?? './';
    return base.endsWith('/') ? base : `${base}/`;
  } catch {
    return './';
  }
}

export function canDrawEmeraldImage(
  ctx: CanvasRenderingContext2D,
): ctx is CanvasRenderingContext2D {
  return (
    typeof ctx === 'object' &&
    ctx !== null &&
    typeof (ctx as unknown as { drawImage?: unknown }).drawImage === 'function'
  );
}

/**
 * Requests an Emerald PNG asset relative to `assets/emerald/` (e.g. `title/rayquaza.png`).
 * Returns the HTMLImageElement once loaded and decoded, or null while loading / in Node.
 */
export function getEmeraldAsset(relPath: string): HTMLImageElement | null {
  if (typeof Image === 'undefined' || failedAssets.has(relPath)) {
    return null;
  }

  let img = imageCache.get(relPath);
  if (!img) {
    img = new Image();
    img.onerror = () => {
      failedAssets.add(relPath);
    };
    img.src = `${resolveBaseUrl()}assets/emerald/${relPath}`;
    imageCache.set(relPath, img);
  }

  if (!img.complete || img.naturalWidth <= 0) {
    return null;
  }
  return img;
}

export function hasExtractedPokemonEmeraldSprite(speciesId: string): boolean {
  return EXTRACTED_POKEMON_SPECIES.has(speciesId);
}

export function getPokemonEmeraldSprite(
  speciesId: string,
  variant: 'front' | 'front_shiny' | 'back' | 'back_shiny' | 'icon',
): HTMLImageElement | null {
  if (!EXTRACTED_POKEMON_SPECIES.has(speciesId)) {
    return null;
  }
  return getEmeraldAsset(`pokemon/${variant}/${speciesId}.png`);
}

const CORE_PRELOAD_PATHS: readonly string[] = [
  // Title & Intro
  'title/rayquaza.png',
  'title/clouds.png',
  'title/pokemon_logo.png',
  'title/emerald_version.png',
  'title/press_start.png',
  'title/copyright.png',
  'title/logo_shine.png',
  'intro/birch.png',
  'intro/shadow.png',
  'intro/starter_bg.png',
  'intro/starter_bag.png',
  'intro/pokeball_selection.png',
  'intro/starter_circle.png',
  'intro/bag_male.png',
  'intro/bag_female.png',
  'intro/party_bg.png',
  'intro/party_pokeball.png',
  'intro/party_slot_main.png',
  'intro/party_slot_main_sel.png',
  'intro/party_slot_wide.png',
  'intro/party_slot_wide_sel.png',
  'intro/party_slot_empty.png',
  'intro/bag_bg_male.png',
  'intro/bag_bg_female.png',
  'intro/trainer_card_bg.png',
  'intro/badges.png',

  // Battle UI & Windows
  'battle_ui/healthbox_player.png',
  'battle_ui/healthbox_enemy.png',
  'battle_ui/healthbox_doubles_player.png',
  'battle_ui/healthbox_doubles_opponent.png',
  'battle_ui/hpbar.png',
  'battle_ui/expbar.png',
  'battle_ui/status.png',
  'battle_ui/ball_display.png',
  'battle_ui/enemy_shadow.png',
  'battle_ui/message_box.png',
  'battle_ui/window_frame.png',
  'battle_ui/map_popup_wood.png',
  'battle_ui/map_popup_stone.png',
  'battle_ui/map_popup_brick.png',
  'battle_ui/map_popup_marble.png',

  // Battle Backgrounds
  'battle_bg/grass.png',
  'battle_bg/tall_grass.png',
  'battle_bg/long_grass.png',
  'battle_bg/sand.png',
  'battle_bg/water.png',
  'battle_bg/underwater.png',
  'battle_bg/cave.png',
  'battle_bg/rock.png',
  'battle_bg/gym.png',
  'battle_bg/gym_leader.png',
  'battle_bg/indoor.png',
  'battle_bg/stadium_sidney.png',
  'battle_bg/stadium_phoebe.png',
  'battle_bg/stadium_glacia.png',
  'battle_bg/stadium_drake.png',
  'battle_bg/stadium_wallace.png',
  'battle_bg/stadium_magma.png',
  'battle_bg/stadium_aqua.png',
  'battle_bg/sky_pillar.png',

  // Overworld Player & Key NPCs
  'overworld/brendan_walk.png',
  'overworld/brendan_run.png',
  'overworld/brendan_bike.png',
  'overworld/brendan_surf.png',
  'overworld/may_walk.png',
  'overworld/may_run.png',
  'overworld/may_bike.png',
  'overworld/may_surf.png',
  'overworld/birch.png',
  'overworld/mom.png',
  'overworld/nurse.png',
  'overworld/mart.png',
  'overworld/aide.png',
  'overworld/rival.png',
  'overworld/wally.png',
  'overworld/steven.png',
  'overworld/roxanne.png',
  'overworld/brawly.png',
  'overworld/wattson.png',
  'overworld/flannery.png',
  'overworld/norman.png',
  'overworld/winona.png',
  'overworld/tate_liza.png',
  'overworld/juan.png',
  'overworld/sidney.png',
  'overworld/phoebe.png',
  'overworld/glacia.png',
  'overworld/drake.png',
  'overworld/wallace.png',
  'overworld/aqua_grunt.png',
  'overworld/aqua_admin.png',
  'overworld/archie.png',
  'overworld/magma_grunt.png',
  'overworld/magma_admin.png',
  'overworld/maxie.png',
  'overworld/scott.png',
  'overworld/anabel.png',
  'overworld/groudon.png',
  'overworld/kyogre.png',
  'overworld/regi.png',
  'overworld/latias_latios.png',
  'overworld/deoxys.png',
  'overworld/youngster.png',
  'overworld/bug_catcher.png',
  'overworld/lass.png',
  'overworld/hiker.png',
  'overworld/fisherman.png',
  'overworld/gentleman.png',
  'overworld/sailor.png',
  'overworld/twin.png',
  'overworld/swimmer.png',
  'overworld/tuber.png',
  'overworld/cooltrainer.png',
  'overworld/camper.png',
  'overworld/picnicker.png',
  'overworld/ninja_boy.png',
  'overworld/psychic.png',
  'overworld/hex_maniac.png',
  'overworld/black_belt.png',
  'overworld/beauty.png',
  'overworld/aroma_lady.png',
  'overworld/bird_keeper.png',
  'overworld/collector.png',
  'overworld/lady.png',
  'overworld/scientist.png',
  'overworld/briney.png',
  'overworld/kecleon.png',
  'overworld/hot_springs_old_woman.png',
  'overworld/rayquaza.png',
  'overworld/item_ball.png',
  'overworld/cut_tree.png',
  'overworld/rock_smash.png',
  'overworld/boulder.png',

  // Trainers
  'trainers/brendan.png',
  'trainers/may.png',
  'trainers/birch.png',
  'trainers/rival.png',
  'trainers/wally.png',
  'trainers/roxanne.png',
  'trainers/brawly.png',
  'trainers/wattson.png',
  'trainers/flannery.png',
  'trainers/norman.png',
  'trainers/winona.png',
  'trainers/tate_liza.png',
  'trainers/juan.png',
  'trainers/sidney.png',
  'trainers/phoebe.png',
  'trainers/glacia.png',
  'trainers/drake.png',
  'trainers/wallace.png',
  'trainers/aqua_grunt.png',
  'trainers/aqua_admin.png',
  'trainers/archie.png',
  'trainers/magma_grunt.png',
  'trainers/magma_admin.png',
  'trainers/maxie.png',
  'trainers/anabel.png',
  'trainers/dragon_tamer.png',
  'trainers/ruin_maniac.png',
  'trainers/youngster.png',
  'trainers/bug_catcher.png',
  'trainers/lass.png',
  'trainers/hiker.png',
  'trainers/gentleman.png',
  'trainers/swimmer.png',
  'trainers/tuber.png',
  'trainers/cooltrainer.png',
  'trainers/camper.png',
  'trainers/picnicker.png',
  'trainers/ninja_boy.png',
  'trainers/psychic.png',
  'trainers/hex_maniac.png',
  'trainers/black_belt.png',
  'trainers/beauty.png',
  'trainers/aroma_lady.png',
  'trainers/bird_keeper.png',
  'trainers/collector.png',
  'trainers/lady.png',
  'trainers/scientist.png',

  // Tilesets & Multi-tile Buildings
  'tilesets/grass.png',
  'tilesets/path.png',
  'tilesets/tall_grass.png',
  'tilesets/long_grass.png',
  'tilesets/flower.png',
  'tilesets/flower_frames.png',
  'tilesets/water.png',
  'tilesets/water_frames.png',
  'tilesets/deep_water.png',
  'tilesets/sand.png',
  'tilesets/ledge_down.png',
  'tilesets/ledge_left.png',
  'tilesets/ledge_right.png',
  'tilesets/bridge.png',
  'tilesets/sign.png',
  'tilesets/mailbox.png',
  'tilesets/tree_1x1.png',
  'tilesets/tree_2x2.png',
  'tilesets/house_red.png',
  'tilesets/house_blue.png',
  'tilesets/birch_lab.png',
  'tilesets/pokecenter.png',
  'tilesets/mart.png',
  'tilesets/roof_red.png',
  'tilesets/roof_blue.png',
  'tilesets/wall_house.png',
  'tilesets/window_house.png',
  'tilesets/door_wood.png',
  'tilesets/door_auto.png',
  'tilesets/roof_pc.png',
  'tilesets/wall_pc.png',
  'tilesets/roof_mart.png',
  'tilesets/wall_mart.png',
  'tilesets/indoor_wood.png',
  'tilesets/indoor_clinic.png',
  'tilesets/indoor_lab.png',
  'tilesets/indoor_wall.png',
  'tilesets/rug_exit.png',
  'tilesets/stairs.png',
  'tilesets/tv.png',
  'tilesets/bed.png',
  'tilesets/pc_terminal.png',
  'tilesets/table.png',
  'tilesets/table_pink.png',
  'tilesets/counter.png',
  'tilesets/heal_machine.png',
  'tilesets/bookshelf.png',
  'tilesets/mart_shelf.png',
  'tilesets/cave_floor.png',
  'tilesets/cave_wall.png',
  'tilesets/gym_floor.png',
  'tilesets/gym_wall.png',
  'tilesets/gym_facade.png',
  'tilesets/house_lavaridge.png',
  'tilesets/lavaridge_sand.png',
  'tilesets/hot_spring_water.png',
  'tilesets/ash_grass.png',
  'tilesets/ash_tall_grass.png',
  'tilesets/ash_path.png',
  'tilesets/treehouse.png',
  'tilesets/fortree_bridge.png',
  'tilesets/fortree_grass.png',
  'tilesets/fortree_path.png',
  'tilesets/house_mossdeep.png',
  'tilesets/mossdeep_stair.png',
  'tilesets/sootopolis_ground.png',
  'tilesets/sootopolis_path.png',
  'tilesets/sootopolis_wall.png',
  'tilesets/sootopolis_water.png',
  'tilesets/sootopolis_gym_ice.png',
  'tilesets/sootopolis_gym_floor.png',
  'tilesets/sootopolis_gym_wall.png',
  'tilesets/ship_deck.png',
  'tilesets/ship_wall.png',
  'tilesets/ship_stairs.png',
  'tilesets/e4_floor.png',
  'tilesets/e4_carpet.png',
  'tilesets/e4_wall.png',
  'tilesets/waterfall.png',

  // Early-game Pokémon sprites
  'pokemon/front/treecko.png',
  'pokemon/back/treecko.png',
  'pokemon/icon/treecko.png',
  'pokemon/front/torchic.png',
  'pokemon/back/torchic.png',
  'pokemon/icon/torchic.png',
  'pokemon/front/mudkip.png',
  'pokemon/back/mudkip.png',
  'pokemon/icon/mudkip.png',
  'pokemon/front/zigzagoon.png',
  'pokemon/back/zigzagoon.png',
  'pokemon/front/poochyena.png',
  'pokemon/front/wurmple.png',
  'pokemon/front/lotad.png',
  'pokemon/front/rayquaza.png',
];

export function preloadEmeraldAssets(): void {
  if (corePreloaded || typeof Image === 'undefined') {
    return;
  }
  corePreloaded = true;
  for (const path of CORE_PRELOAD_PATHS) {
    getEmeraldAsset(path);
  }
}
