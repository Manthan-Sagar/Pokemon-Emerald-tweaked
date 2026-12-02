"""Extracts authentic Pokémon Emerald pixel assets from pret/pokeemerald into public/assets/emerald/
and generates src/render/emeraldFontData.ts from latin_short.png + src/fonts.c.
"""
from __future__ import annotations

import json
import os
import re
import struct
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
POKEEMERALD = Path(os.environ.get("POKEEMERALD_DIR", os.path.join(os.environ["TEMP"], "pokeemerald")))
OUT_DIR = REPO_ROOT / "public" / "assets" / "emerald"


def read_jasc_pal(path: Path) -> list[tuple[int, int, int]]:
    with open(path, "r", encoding="utf-8") as f:
        lines = [line.strip() for line in f if line.strip()]
    count = int(lines[2])
    return [tuple(map(int, line.split())) for line in lines[3 : 3 + count]]  # type: ignore[misc]


def img_to_rgba(
    img_path: Path,
    pal_override: list[tuple[int, int, int]] | None = None,
    transparent_index: int | None = 0,
) -> Image.Image:
    im = Image.open(img_path)
    if im.mode != "P":
        return im.convert("RGBA")
    raw_pal = im.getpalette() or []
    pal: list[tuple[int, int, int]] = pal_override or [
        (raw_pal[i], raw_pal[i + 1], raw_pal[i + 2]) for i in range(0, len(raw_pal), 3)
    ]
    w, h = im.size
    src = im.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            ci = src[x, y]
            if transparent_index is not None and ci == transparent_index:
                continue
            if ci < len(pal):
                r, g, b = pal[ci]
                dst[x, y] = (r, g, b, 255)
    return out


def render_gba_tilemap_4bpp(
    tiles_png: Path,
    map_bin: Path,
    pal_cols: list[tuple[int, int, int]],
    width_tiles: int,
    height_tiles: int,
    bank_offset: int = 0,
    transparent_idx0: bool = True,
    bg_color: tuple[int, int, int, int] = (0, 0, 0, 0),
) -> Image.Image:
    im = Image.open(tiles_png)
    assert im.mode == "P", f"Expected indexed PNG for {tiles_png}, got {im.mode}"
    tw, th = im.size
    tpr = tw // 8
    src = im.load()
    with open(map_bin, "rb") as f:
        data = f.read()
    entries = struct.unpack(f"<{len(data) // 2}H", data)
    out = Image.new("RGBA", (width_tiles * 8, height_tiles * 8), bg_color)
    dst = out.load()
    for idx in range(min(len(entries), width_tiles * height_tiles)):
        e = entries[idx]
        tid = e & 0x3FF
        hflip = (e >> 10) & 1
        vflip = (e >> 11) & 1
        pbank = ((e >> 12) & 0xF) - bank_offset
        if pbank < 0:
            pbank = 0
        tx = (tid % tpr) * 8
        ty = (tid // tpr) * 8
        if ty + 8 > th:
            continue
        dx = (idx % width_tiles) * 8
        dy = (idx // width_tiles) * 8
        for py in range(8):
            sy = ty + (7 - py if vflip else py)
            for px in range(8):
                sx = tx + (7 - px if hflip else px)
                ci = src[sx, sy]
                if transparent_idx0 and ci == 0:
                    continue
                pal_idx = pbank * 16 + (ci & 0xF)
                if pal_idx < len(pal_cols):
                    r, g, b = pal_cols[pal_idx]
                    dst[dx + px, dy + py] = (r, g, b, 255)
    return out


def extract_title_screen() -> None:
    out_dir = OUT_DIR / "title"
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = POKEEMERALD / "graphics" / "title_screen"
    bg_pal = read_jasc_pal(ts / "pokemon_logo.pal")
    ray_pal = read_jasc_pal(ts / "rayquaza_and_clouds.pal")
    # Put rayquaza_and_clouds.pal into bank 14 and all fallback banks
    ray_full_pal = ray_pal * 16

    # Rayquaza (32x32 tiles = 256x256, crop top-left 240x160)
    ray = render_gba_tilemap_4bpp(
        ts / "rayquaza.png",
        ts / "rayquaza.bin",
        ray_full_pal,
        32,
        32,
        bank_offset=0,
        transparent_idx0=True,
        bg_color=(0, 32, 24, 255),
    ).crop((0, 0, 240, 160))
    ray.save(out_dir / "rayquaza.png")

    # Clouds (32x32 tiles = 256x256, mist layer)
    clouds = render_gba_tilemap_4bpp(
        ts / "clouds.png",
        ts / "clouds.bin",
        ray_full_pal,
        32,
        32,
        bank_offset=0,
        transparent_idx0=True,
    ).crop((0, 0, 240, 256))
    clouds.save(out_dir / "clouds.png")

    # Pokemon logo (8bpp 256x64)
    logo = img_to_rgba(ts / "pokemon_logo.png", bg_pal, transparent_index=0)
    logo.save(out_dir / "pokemon_logo.png")

    # Emerald version badge (128x32)
    ev = img_to_rgba(ts / "emerald_version.png", transparent_index=0)
    ev.save(out_dir / "emerald_version.png")

    # Press Start (y=0..8) & Copyright (y=8..16)
    ps_full = img_to_rgba(ts / "press_start.png", transparent_index=0)
    ps_full.crop((0, 0, 160, 8)).save(out_dir / "press_start.png")
    ps_full.crop((0, 8, 160, 16)).save(out_dir / "copyright.png")
    ps_full.save(out_dir / "press_start_sheet.png")

    shine = img_to_rgba(ts / "logo_shine.png", transparent_index=0)
    shine.save(out_dir / "logo_shine.png")


def extract_battle_bgs() -> None:
    out_dir = OUT_DIR / "battle_bg"
    out_dir.mkdir(parents=True, exist_ok=True)
    be = POKEEMERALD / "graphics" / "battle_environment"

    mapping = {
        "grass": (be / "tall_grass" / "tiles.png", be / "tall_grass" / "map.bin", be / "plain" / "palette.pal"),
        "tall_grass": (be / "tall_grass" / "tiles.png", be / "tall_grass" / "map.bin", be / "tall_grass" / "palette.pal"),
        "long_grass": (be / "long_grass" / "tiles.png", be / "long_grass" / "map.bin", be / "long_grass" / "palette.pal"),
        "sand": (be / "sand" / "tiles.png", be / "sand" / "map.bin", be / "sand" / "palette.pal"),
        "water": (be / "water" / "tiles.png", be / "water" / "map.bin", be / "water" / "palette.pal"),
        "underwater": (be / "underwater" / "tiles.png", be / "underwater" / "map.bin", be / "underwater" / "palette.pal"),
        "cave": (be / "cave" / "tiles.png", be / "cave" / "map.bin", be / "cave" / "palette.pal"),
        "rock": (be / "rock" / "tiles.png", be / "rock" / "map.bin", be / "rock" / "palette.pal"),
        "indoor": (be / "building" / "tiles.png", be / "building" / "map.bin", be / "building" / "palette.pal"),
        "gym": (be / "building" / "tiles.png", be / "building" / "map.bin", be / "building" / "gym.pal"),
        "gym_leader": (be / "building" / "tiles.png", be / "building" / "map.bin", be / "building" / "leader.pal"),
        "stadium_sidney": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "sidney.pal"),
        "stadium_phoebe": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "phoebe.pal"),
        "stadium_glacia": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "glacia.pal"),
        "stadium_drake": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "drake.pal"),
        "stadium_wallace": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "wallace.pal"),
        "stadium_magma": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "magma.pal"),
        "stadium_aqua": (be / "stadium" / "tiles.png", be / "stadium" / "map.bin", be / "stadium" / "aqua.pal"),
        "sky_pillar": (be / "sky" / "tiles.png", be / "sky" / "map.bin", be / "sky" / "palette.pal"),
    }
    for key, (tiles_p, map_p, pal_p) in mapping.items():
        pal = read_jasc_pal(pal_p)
        # map.bin is 32x32 screenblock(s); visible area is 30x14 (240x112)
        bg_fill = (*pal[1], 255) if len(pal) > 1 else (120, 180, 120, 255)
        img = render_gba_tilemap_4bpp(
            tiles_p,
            map_p,
            pal,
            32,
            16,
            bank_offset=2,
            transparent_idx0=True,
            bg_color=bg_fill,
        ).crop((0, 0, 240, 112))
        img.save(out_dir / f"{key}.png")


def extract_battle_and_ui() -> None:
    out_dir = OUT_DIR / "battle_ui"
    out_dir.mkdir(parents=True, exist_ok=True)
    bi = POKEEMERALD / "graphics" / "battle_interface"
    tw = POKEEMERALD / "graphics" / "text_window"
    mp = POKEEMERALD / "graphics" / "map_popup"

    for dst_name, src_path in [
        ("healthbox_player.png", bi / "healthbox_singles_player.png"),
        ("healthbox_enemy.png", bi / "healthbox_singles_opponent.png"),
        ("healthbox_doubles_player.png", bi / "healthbox_doubles_player.png"),
        ("healthbox_doubles_opponent.png", bi / "healthbox_doubles_opponent.png"),
        ("hpbar.png", bi / "hpbar.png"),
        ("expbar.png", bi / "expbar.png"),
        ("status.png", bi / "status.png"),
        ("ball_display.png", bi / "ball_display.png"),
        ("enemy_shadow.png", bi / "enemy_mon_shadow.png"),
        ("message_box.png", tw / "message_box.png"),
        ("window_frame.png", tw / "1.png"),
        ("map_popup_wood.png", mp / "wood.png"),
        ("map_popup_stone.png", mp / "stone.png"),
        ("map_popup_brick.png", mp / "brick.png"),
        ("map_popup_marble.png", mp / "marble.png"),
    ]:
        img_to_rgba(src_path, transparent_index=0).save(out_dir / dst_name)


def extract_intro_and_menus() -> None:
    out_dir = OUT_DIR / "intro"
    out_dir.mkdir(parents=True, exist_ok=True)
    bs = POKEEMERALD / "graphics" / "birch_speech"
    sc = POKEEMERALD / "graphics" / "starter_choose"
    bag = POKEEMERALD / "graphics" / "bag"
    pm = POKEEMERALD / "graphics" / "party_menu"

    img_to_rgba(bs / "birch.png", transparent_index=0).save(out_dir / "birch.png")
    img_to_rgba(bs / "shadow.png", transparent_index=0).save(out_dir / "shadow.png")
    img_to_rgba(sc / "pokeball_selection.png", transparent_index=0).save(out_dir / "pokeball_selection.png")
    img_to_rgba(sc / "starter_circle.png", transparent_index=0).save(out_dir / "starter_circle.png")
    img_to_rgba(bag / "bag_male.png", transparent_index=0).save(out_dir / "bag_male.png")
    img_to_rgba(bag / "bag_female.png", transparent_index=0).save(out_dir / "bag_female.png")

    # Authentic Party Menu background, Poké Ball icon, and card slots
    pm_im = Image.open(pm / "bg.png")
    pm_raw = pm_im.getpalette() or []
    pm_pal = [(pm_raw[i], pm_raw[i + 1], pm_raw[i + 2]) for i in range(0, len(pm_raw), 3)]
    pm_bg = render_gba_tilemap_4bpp(
        pm / "bg.png",
        pm / "bg.bin",
        pm_pal,
        32,
        20,
        bank_offset=0,
        transparent_idx0=False,
    ).crop((0, 0, 240, 160))
    pm_bg.save(out_dir / "party_bg.png")

    # Pokeball icon in party menu (uses its own embedded palette)
    img_to_rgba(pm / "pokeball.png", None, transparent_index=0).save(out_dir / "party_pokeball.png")

    # Render party card templates (sSlotTilemap_* are 8-bit tile indices into bg.png)
    pm_px = pm_im.load()
    pm_tpr = pm_im.size[0] // 8

    def render_party_card(bin_name: str, cols: int, rows: int, pal_bank: int, out_name: str) -> None:
        raw = (pm / bin_name).read_bytes()
        card = Image.new("RGBA", (cols * 8, rows * 8), (0, 0, 0, 0))
        cdst = card.load()
        bank_cols = pm_pal[pal_bank * 16 : (pal_bank + 1) * 16]
        for idx, tid in enumerate(raw[: cols * rows]):
            tx = (tid % pm_tpr) * 8
            ty = (tid // pm_tpr) * 8
            if ty + 8 > pm_im.size[1]:
                continue
            dx = (idx % cols) * 8
            dy = (idx // cols) * 8
            for py in range(8):
                for px in range(8):
                    raw_ci = pm_px[tx + px, ty + py]
                    ci = raw_ci & 0xF
                    if ci == 0:
                        continue
                    if ci < len(bank_cols):
                        r, g, b = bank_cols[ci]
                        cdst[dx + px, dy + py] = (r, g, b, 255)
        card.save(out_dir / out_name)

    # Bank 3 = standard blue/teal slot, Bank 7 = selected cyan/gold slot, Bank 1 = empty dark slot
    render_party_card("slot_main.bin", 10, 7, 3, "party_slot_main.png")
    render_party_card("slot_main.bin", 10, 7, 7, "party_slot_main_sel.png")
    render_party_card("slot_wide.bin", 18, 3, 3, "party_slot_wide.png")
    render_party_card("slot_wide.bin", 18, 3, 7, "party_slot_wide_sel.png")
    render_party_card("slot_wide_empty.bin", 18, 3, 1, "party_slot_empty.png")

    # Authentic Bag Screen backgrounds (male & female)
    for gname, pal_file in [("bag_bg_male.png", "menu_male.pal"), ("bag_bg_female.png", "menu_female.pal")]:
        bpal = read_jasc_pal(bag / pal_file)
        bbg = render_gba_tilemap_4bpp(
            bag / "menu.png",
            bag / "menu.bin",
            bpal,
            32,
            20,
            bank_offset=0,
            transparent_idx0=False,
        ).crop((0, 0, 240, 160))
        bbg.save(out_dir / gname)

    # Authentic Trainer Card front background & 8 Hoenn Badges
    tc = POKEEMERALD / "graphics" / "trainer_card"
    tc_pal = read_jasc_pal(tc / "green.pal")
    tc_bg = render_gba_tilemap_4bpp(
        tc / "tiles.png",
        tc / "front.bin",
        tc_pal,
        30,
        20,
        bank_offset=0,
        transparent_idx0=False,
    )
    tc_bg.save(out_dir / "trainer_card_bg.png")
    img_to_rgba(tc / "badges.png", transparent_index=0).save(out_dir / "badges.png")

    # Starter selection background (birch_grass.bin + tiles.png)
    sc_pal = Image.open(sc / "tiles.png").getpalette()
    sc_pal_tuples = [(sc_pal[i], sc_pal[i + 1], sc_pal[i + 2]) for i in range(0, len(sc_pal), 3)]
    starter_bg = render_gba_tilemap_4bpp(
        sc / "tiles.png",
        sc / "birch_grass.bin",
        sc_pal_tuples,
        32,
        20,
        bank_offset=0,
        transparent_idx0=False,
    ).crop((0, 0, 240, 160))
    starter_bg.save(out_dir / "starter_bg.png")

    # Birch bag overlay (birch_bag.bin)
    birch_bag = render_gba_tilemap_4bpp(
        sc / "tiles.png",
        sc / "birch_bag.bin",
        sc_pal_tuples,
        32,
        20,
        bank_offset=0,
        transparent_idx0=True,
    ).crop((0, 0, 240, 160))
    birch_bag.save(out_dir / "starter_bag.png")


def extract_pokemon_sprites() -> None:
    species_ids: list[str] = []
    for rel in ["species.ts", "lateHoennSpecies.ts", "remainingHoennSpecies.ts"]:
        path = REPO_ROOT / "src" / "data" / rel
        if path.exists():
            for sid in re.findall(r"id:\s*'([a-z0-9_]+)'", path.read_text(encoding="utf-8")):
                if sid not in species_ids:
                    species_ids.append(sid)

    for sub in ["front", "front_shiny", "back", "back_shiny", "icon"]:
        (OUT_DIR / "pokemon" / sub).mkdir(parents=True, exist_ok=True)

    for sid in species_ids:
        sdir = POKEEMERALD / "graphics" / "pokemon" / sid
        art_dir = (sdir / "normal") if (sdir / "normal").is_dir() else sdir
        normal_pal = read_jasc_pal(art_dir / "normal.pal")
        shiny_pal = read_jasc_pal(art_dir / "shiny.pal")

        front_src = art_dir / "anim_front.png"
        if not front_src.exists():
            front_src = art_dir / "front.png"
        img_to_rgba(front_src, normal_pal, transparent_index=0).save(OUT_DIR / "pokemon" / "front" / f"{sid}.png")
        img_to_rgba(front_src, shiny_pal, transparent_index=0).save(OUT_DIR / "pokemon" / "front_shiny" / f"{sid}.png")

        back_src = art_dir / "back.png"
        img_to_rgba(back_src, normal_pal, transparent_index=0).save(OUT_DIR / "pokemon" / "back" / f"{sid}.png")
        img_to_rgba(back_src, shiny_pal, transparent_index=0).save(OUT_DIR / "pokemon" / "back_shiny" / f"{sid}.png")

        icon_src = sdir / "icon.png"
        img_to_rgba(icon_src, transparent_index=0).save(OUT_DIR / "pokemon" / "icon" / f"{sid}.png")


def extract_trainers() -> None:
    out_dir = OUT_DIR / "trainers"
    out_dir.mkdir(parents=True, exist_ok=True)
    fp = POKEEMERALD / "graphics" / "trainers" / "front_pics"

    mapping = {
        "brendan": fp / "brendan.png",
        "may": fp / "may.png",
        "birch": POKEEMERALD / "graphics" / "birch_speech" / "birch.png",
        "rival": fp / "may.png",
        "rival_girl": fp / "may.png",
        "rival_boy": fp / "brendan.png",
        "wally": fp / "wally.png",
        "roxanne": fp / "leader_roxanne.png",
        "brawly": fp / "leader_brawly.png",
        "wattson": fp / "leader_wattson.png",
        "flannery": fp / "leader_flannery.png",
        "norman": fp / "leader_norman.png",
        "winona": fp / "leader_winona.png",
        "tate_liza": fp / "leader_tate_and_liza.png",
        "juan": fp / "leader_juan.png",
        "sidney": fp / "elite_four_sidney.png",
        "phoebe": fp / "elite_four_phoebe.png",
        "glacia": fp / "elite_four_glacia.png",
        "drake": fp / "elite_four_drake.png",
        "wallace": fp / "champion_wallace.png",
        "aqua_grunt": fp / "aqua_grunt_m.png",
        "aqua_admin": fp / "aqua_admin_m.png",
        "archie": fp / "aqua_leader_archie.png",
        "magma_grunt": fp / "magma_grunt_m.png",
        "magma_admin": fp / "magma_admin.png",
        "maxie": fp / "magma_leader_maxie.png",
        "anabel": fp / "salon_maiden_anabel.png",
        "dragon_tamer": fp / "dragon_tamer.png",
        "ruin_maniac": fp / "ruin_maniac.png",
        "youngster": fp / "youngster.png",
        "bug_catcher": fp / "bug_catcher.png",
        "lass": fp / "lass.png",
        "hiker": fp / "hiker.png",
        "gentleman": fp / "gentleman.png",
        "sailor": fp / "sailor.png",
        "steven": fp / "steven.png",
        "fisherman": fp / "fisherman.png",
        "twin": fp / "twins.png",
        "swimmer": fp / "swimmer_m.png",
        "swimmer_f": fp / "swimmer_f.png",
        "tuber": fp / "tuber_m.png",
        "cooltrainer": fp / "cooltrainer_m.png",
        "cooltrainer_f": fp / "cooltrainer_f.png",
        "camper": fp / "camper.png",
        "picnicker": fp / "picnicker.png",
        "ninja_boy": fp / "ninja_boy.png",
        "psychic": fp / "psychic_m.png",
        "hex_maniac": fp / "hex_maniac.png",
        "black_belt": fp / "black_belt.png",
        "beauty": fp / "beauty.png",
        "aroma_lady": fp / "aroma_lady.png",
        "bird_keeper": fp / "bird_keeper.png",
        "collector": fp / "collector.png",
        "lady": fp / "lady.png",
        "scientist": fp / "pokemaniac.png",
    }
    for key, src in mapping.items():
        img_to_rgba(src, transparent_index=0).save(out_dir / f"{key}.png")


def extract_overworld_sprites() -> None:
    out_dir = OUT_DIR / "overworld"
    out_dir.mkdir(parents=True, exist_ok=True)
    ppl = POKEEMERALD / "graphics" / "object_events" / "pics" / "people"
    misc = POKEEMERALD / "graphics" / "object_events" / "pics" / "misc"
    poke_ow = POKEEMERALD / "graphics" / "object_events" / "pics" / "pokemon"

    mapping = {
        "brendan_walk": ppl / "brendan" / "walking.png",
        "brendan_run": ppl / "brendan" / "running.png",
        "brendan_bike": ppl / "brendan" / "mach_bike.png",
        "brendan_surf": ppl / "brendan" / "surfing.png",
        "may_walk": ppl / "may" / "walking.png",
        "may_run": ppl / "may" / "running.png",
        "may_bike": ppl / "may" / "mach_bike.png",
        "may_surf": ppl / "may" / "surfing.png",
        "birch": ppl / "prof_birch.png",
        "mom": ppl / "mom.png",
        "nurse": ppl / "nurse.png",
        "mart": ppl / "mart_employee.png",
        "aide": ppl / "scientist_1.png",
        "scientist": ppl / "scientist_2.png",
        "rival": ppl / "may" / "walking.png",
        "rival_girl": ppl / "may" / "walking.png",
        "rival_boy": ppl / "brendan" / "walking.png",
        "wally": ppl / "wally.png",
        "steven": ppl / "steven.png",
        "briney": ppl / "old_man.png",
        "roxanne": ppl / "gym_leaders" / "roxanne.png",
        "brawly": ppl / "gym_leaders" / "brawly.png",
        "wattson": ppl / "gym_leaders" / "wattson.png",
        "flannery": ppl / "gym_leaders" / "flannery.png",
        "norman": ppl / "gym_leaders" / "norman.png",
        "winona": ppl / "gym_leaders" / "winona.png",
        "tate_liza": ppl / "gym_leaders" / "tate.png",
        "juan": ppl / "gym_leaders" / "juan.png",
        "sidney": ppl / "elite_four" / "sidney.png",
        "phoebe": ppl / "elite_four" / "phoebe.png",
        "glacia": ppl / "elite_four" / "glacia.png",
        "drake": ppl / "elite_four" / "drake.png",
        "wallace": ppl / "wallace.png",
        "aqua_grunt": ppl / "team_aqua" / "aqua_member_m.png",
        "aqua_admin": ppl / "team_aqua" / "aqua_member_m.png",
        "archie": ppl / "team_aqua" / "archie.png",
        "magma_grunt": ppl / "team_magma" / "magma_member_m.png",
        "magma_admin": ppl / "team_magma" / "magma_member_m.png",
        "maxie": ppl / "team_magma" / "maxie.png",
        "scott": ppl / "scott.png",
        "anabel": ppl / "frontier_brains" / "anabel.png",
        "youngster": ppl / "youngster.png",
        "bug_catcher": ppl / "bug_catcher.png",
        "lass": ppl / "lass.png",
        "hiker": ppl / "hiker.png",
        "fisherman": ppl / "fisherman.png",
        "gentleman": ppl / "gentleman.png",
        "sailor": ppl / "sailor.png",
        "twin": ppl / "twin.png",
        "swimmer": ppl / "swimmer_m.png",
        "swimmer_f": ppl / "swimmer_f.png",
        "tuber": ppl / "tuber_m.png",
        "cooltrainer": ppl / "man_3.png",
        "camper": ppl / "camper.png",
        "picnicker": ppl / "picnicker.png",
        "ninja_boy": ppl / "ninja_boy.png",
        "psychic": ppl / "psychic_m.png",
        "hex_maniac": ppl / "hex_maniac.png",
        "black_belt": ppl / "black_belt.png",
        "beauty": ppl / "beauty.png",
        "aroma_lady": ppl / "woman_2.png",
        "bird_keeper": ppl / "boy_2.png",
        "collector": ppl / "maniac.png",
        "lady": ppl / "woman_1.png",
        "hot_springs_old_woman": ppl / "hot_springs_old_woman.png",
        "rayquaza": poke_ow / "rayquaza.png",
        "groudon": poke_ow / "groudon.png",
        "kyogre": poke_ow / "kyogre.png",
        "regi": poke_ow / "regi.png",
        "latias_latios": poke_ow / "latias_latios.png",
        "deoxys": poke_ow / "deoxys.png",
        "kecleon": poke_ow / "kecleon.png",
        "item_ball": misc / "item_ball.png",
        "cut_tree": misc / "cuttable_tree.png",
        "rock_smash": misc / "breakable_rock.png",
        "boulder": misc / "pushable_boulder.png",
    }
    for key, src in mapping.items():
        img_to_rgba(src, transparent_index=0).save(out_dir / f"{key}.png")


class MetatileBank:
    def __init__(self, prim_dir: Path, sec_dir: Path | None = None):
        self.p_img = Image.open(prim_dir / "tiles.png")
        self.p_px = self.p_img.load()
        self.p_w = self.p_img.size[0] // 8

        self.s_img = Image.open(sec_dir / "tiles.png") if sec_dir else None
        self.s_px = self.s_img.load() if self.s_img else None
        self.s_w = (self.s_img.size[0] // 8) if self.s_img else 16

        self.pals: dict[int, list[tuple[int, int, int]]] = {}
        for b in range(0, 13):
            fp = prim_dir / "palettes" / f"{b:02d}.pal"
            if fp.exists():
                self.pals[b] = read_jasc_pal(fp)
        if sec_dir:
            for b in range(6, 13):
                fp = sec_dir / "palettes" / f"{b:02d}.pal"
                if fp.exists():
                    self.pals[b] = read_jasc_pal(fp)

        with open(prim_dir / "metatiles.bin", "rb") as f:
            self.prim_meta = f.read()
        self.sec_meta = b""
        if sec_dir:
            with open(sec_dir / "metatiles.bin", "rb") as f:
                self.sec_meta = f.read()

    def render_metatile(self, mid: int, bg_rgb: tuple[int, int, int] | None = None) -> Image.Image:
        out = Image.new("RGBA", (16, 16), (*bg_rgb, 255) if bg_rgb else (0, 0, 0, 0))
        opx = out.load()
        if mid < 512:
            meta_buf = self.prim_meta
            off = mid * 16
        else:
            meta_buf = self.sec_meta
            off = (mid - 512) * 16
        if off + 16 > len(meta_buf):
            return out
        vals = struct.unpack("<8H", meta_buf[off : off + 16])
        for layer in range(2):
            for q in range(4):
                entry = vals[layer * 4 + q]
                tid = entry & 0x3FF
                hflip = (entry >> 10) & 1
                vflip = (entry >> 11) & 1
                pbank = (entry >> 12) & 0xF
                pal = self.pals.get(pbank, self.pals.get(0, []))
                if tid < 512:
                    px_src, tpr, max_h, ltid = self.p_px, self.p_w, self.p_img.size[1], tid
                elif self.s_px is not None and self.s_img is not None:
                    px_src, tpr, max_h, ltid = self.s_px, self.s_w, self.s_img.size[1], tid - 512
                else:
                    continue
                tx = (ltid % tpr) * 8
                ty = (ltid // tpr) * 8
                if ty + 8 > max_h:
                    continue
                qx = (q % 2) * 8
                qy = (q // 2) * 8
                for py in range(8):
                    sy = ty + (7 - py if vflip else py)
                    for px in range(8):
                        sx = tx + (7 - px if hflip else px)
                        ci = px_src[sx, sy]
                        if ci == 0:
                            continue
                        if ci < len(pal):
                            r, g, b = pal[ci]
                            opx[qx + px, qy + py] = (r, g, b, 255)
        return out

    def render_region(self, layout_name: str, w: int, h: int, x0: int, y0: int, rw: int, rh: int) -> Image.Image:
        with open(POKEEMERALD / "data" / "layouts" / layout_name / "map.bin", "rb") as f:
            vals = struct.unpack(f"<{w * h}H", f.read(w * h * 2))
        out = Image.new("RGBA", (rw * 16, rh * 16), (0, 0, 0, 0))
        for ry in range(rh):
            for rx in range(rw):
                mid = vals[(y0 + ry) * w + (x0 + rx)] & 0x3FF
                tile = self.render_metatile(mid)
                out.paste(tile, (rx * 16, ry * 16), tile)
        return out


def extract_tilesets_and_buildings() -> None:
    out_dir = OUT_DIR / "tilesets"
    out_dir.mkdir(parents=True, exist_ok=True)
    ts_root = POKEEMERALD / "data" / "tilesets"

    gen = ts_root / "primary" / "general"
    bld = ts_root / "primary" / "building"
    pet = MetatileBank(gen, ts_root / "secondary" / "petalburg")
    rus = MetatileBank(gen, ts_root / "secondary" / "rustboro")
    cave_bank = MetatileBank(gen, ts_root / "secondary" / "cave")
    house_bank = MetatileBank(bld, ts_root / "secondary" / "brendans_mays_house")
    lab_bank = MetatileBank(bld, ts_root / "secondary" / "lab")
    pc_bank = MetatileBank(bld, ts_root / "secondary" / "pokemon_center")
    mart_bank = MetatileBank(bld, ts_root / "secondary" / "shop")
    gym_bank = MetatileBank(bld, ts_root / "secondary" / "rustboro_gym")

    # Individual 16x16 general metatiles (LittlerootTown / OldaleTown / Petalburg verified IDs)
    pet.render_metatile(1).save(out_dir / "grass.png")
    pet.render_metatile(13).save(out_dir / "tall_grass.png")
    pet.render_metatile(21).save(out_dir / "long_grass.png")
    pet.render_metatile(4).save(out_dir / "flower.png")
    pet.render_metatile(473).save(out_dir / "path.png")
    pet.render_metatile(27).save(out_dir / "sign.png")
    pet.render_metatile(3).save(out_dir / "mailbox.png")
    pet.render_metatile(368).save(out_dir / "water.png")
    pet.render_metatile(369).save(out_dir / "deep_water.png")
    pet.render_metatile(288).save(out_dir / "sand.png")
    pet.render_metatile(22).save(out_dir / "tree_1x1.png")

    # 2x2 Hoenn Pine Tree (32x32 from LittlerootTown top-left (0,0)-(1,1) = 468,469,476,477)
    tree_2x2 = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    for dy, row_ids in enumerate([(468, 469), (476, 477)]):
        for dx, mid in enumerate(row_ids):
            t = pet.render_metatile(mid)
            tree_2x2.paste(t, (dx * 16, dy * 16), t)
    tree_2x2.save(out_dir / "tree_2x2.png")

    # Animated flower (3 frames) & animated water (8 frames)
    flower_anim = [Image.open(gen / "anim" / "flower" / f"{i}.png") for i in range(3)]
    flower_strip = Image.new("RGBA", (16 * 3, 16), (0, 0, 0, 0))
    pal2 = read_jasc_pal(gen / "palettes" / "02.pal")
    for fi in range(len(flower_anim)):
        f_rgba = img_to_rgba(gen / "anim" / "flower" / f"{fi}.png", pal2, transparent_index=0)
        base = pet.render_metatile(1)
        base.paste(f_rgba, (0, 0), f_rgba)
        flower_strip.paste(base, (fi * 16, 0))
    flower_strip.save(out_dir / "flower_frames.png")

    # Animated water strip (8 frames of 16x16 using tiles 22,23 at y=88 of anim/water/*.png with 04.pal)
    water_strip = Image.new("RGBA", (16 * 8, 16), (0, 0, 0, 0))
    pal_w = read_jasc_pal(gen / "palettes" / "04.pal")
    for wi in range(8):
        w_rgba = img_to_rgba(gen / "anim" / "water" / f"{wi}.png", pal_w, transparent_index=None)
        t22 = w_rgba.crop((0, 88, 8, 96))
        t23 = w_rgba.crop((8, 88, 16, 96))
        tile = Image.new("RGBA", (16, 16))
        tile.paste(t22, (0, 0))
        tile.paste(t23, (8, 0))
        tile.paste(t23, (0, 8))
        tile.paste(t22, (8, 8))
        water_strip.paste(tile, (wi * 16, 0))
    water_strip.save(out_dir / "water_frames.png")

    # Multi-tile real Emerald buildings!
    pet.render_region("LittlerootTown", 20, 20, 2, 4, 5, 5).save(out_dir / "house_red.png")
    pet.render_region("LittlerootTown", 20, 20, 13, 4, 5, 5).save(out_dir / "house_blue.png")
    pet.render_region("LittlerootTown", 20, 20, 3, 12, 7, 5).save(out_dir / "birch_lab.png")

    # Modular 16x16 Emerald building parts for arbitrary building sizes & exact door alignment
    pet.render_metatile(17).save(out_dir / "roof_red.png")
    pet.render_metatile(56).save(out_dir / "roof_blue.png")
    pet.render_metatile(20).save(out_dir / "wall_house.png")
    pet.render_metatile(19).save(out_dir / "window_house.png")
    pet.render_metatile(33).save(out_dir / "door_wood.png")
    pet.render_metatile(97).save(out_dir / "door_auto.png")
    pet.render_metatile(73).save(out_dir / "roof_pc.png")
    pet.render_metatile(81).save(out_dir / "wall_pc.png")
    pet.render_metatile(41).save(out_dir / "roof_mart.png")
    pet.render_metatile(49).save(out_dir / "wall_mart.png")

    # Clean PokeCenter (4x4 from general metatiles: 072..075 / 080..083 / 088..091 / 096..099)
    pc_img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    pc_grid = [
        [72, 73, 74, 75],
        [80, 81, 82, 83],
        [88, 89, 90, 91],
        [96, 97, 98, 99],
    ]
    for ry, row in enumerate(pc_grid):
        for rx, mid in enumerate(row):
            t = pet.render_metatile(mid)
            pc_img.paste(t, (rx * 16, ry * 16), t)
    pc_img.save(out_dir / "pokecenter.png")

    # Clean Mart (4x4 from general metatiles: 040,041,041,043 / 048..051 / 056..059 / 096,065,066,067)
    mart_img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    mart_grid = [
        [40, 41, 41, 43],
        [48, 49, 50, 51],
        [56, 57, 58, 59],
        [96, 65, 66, 67],
    ]
    for ry, row in enumerate(mart_grid):
        for rx, mid in enumerate(row):
            t = pet.render_metatile(mid)
            mart_img.paste(t, (rx * 16, ry * 16), t)
    mart_img.save(out_dir / "mart.png")

    # Ledges & bridges from general metatiles
    pet.render_metatile(25).save(out_dir / "ledge_down.png")
    pet.render_metatile(24).save(out_dir / "ledge_left.png")
    pet.render_metatile(26).save(out_dir / "ledge_right.png")
    pet.render_metatile(256).save(out_dir / "bridge.png")

    # Interiors! (verified against contact sheets)
    house_bank.render_metatile(513).save(out_dir / "indoor_wood.png")
    house_bank.render_metatile(524).save(out_dir / "indoor_wall.png")
    house_bank.render_metatile(514).save(out_dir / "rug_exit.png")
    house_bank.render_metatile(529).save(out_dir / "stairs.png")
    house_bank.render_metatile(546).save(out_dir / "table_pink.png")

    # Composite crisp 16x16 CRT TV (top screen 592 + stand 600 cropped/fitted onto wood floor)
    tv_tile = house_bank.render_metatile(513)
    tv_top = house_bank.render_metatile(592).crop((0, 4, 16, 16))
    tv_tile.paste(tv_top, (0, 2), tv_top)
    tv_tile.save(out_dir / "tv.png")

    # Composite crisp 16x16 Bed (pillow 636 top + blanket 644 bottom)
    bed_tile = house_bank.render_metatile(513)
    bed_top = house_bank.render_metatile(636).crop((0, 8, 16, 16))
    bed_bot = house_bank.render_metatile(644).crop((0, 0, 16, 8))
    bed_tile.paste(bed_top, (0, 0), bed_top)
    bed_tile.paste(bed_bot, (0, 8), bed_bot)
    bed_tile.save(out_dir / "bed.png")

    # Real blue CRT PC terminal (612 in pokemon_center, transparent bg)
    pc_bank.render_metatile(612).save(out_dir / "pc_terminal.png")

    # Clean wooden table (603 in lab)
    lab_bank.render_metatile(603).save(out_dir / "table.png")

    # Clean PokeCenter floor, Poké-ball healing machine (2x2 scaled cleanly to 16x16), and Nurse counter
    pc_bank.render_metatile(514).save(out_dir / "indoor_clinic.png")
    hm_full = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    hm_full.paste(pc_bank.render_metatile(546), (0, 0))
    hm_full.paste(pc_bank.render_metatile(547), (16, 0))
    hm_full.paste(pc_bank.render_metatile(554), (0, 16))
    hm_full.paste(pc_bank.render_metatile(555), (16, 16))
    hm_full.resize((16, 16), Image.Resampling.NEAREST).save(out_dir / "heal_machine.png")
    pc_bank.render_metatile(595).save(out_dir / "counter.png")

    lab_bank.render_metatile(514).save(out_dir / "indoor_lab.png")
    lab_bank.render_metatile(535).save(out_dir / "bookshelf.png")
    mart_bank.render_metatile(552).save(out_dir / "mart_shelf.png")
    cave_bank.render_metatile(513).save(out_dir / "cave_floor.png")
    cave_bank.render_metatile(553).save(out_dir / "cave_wall.png")
    gym_bank.render_metatile(513).save(out_dir / "gym_floor.png")
    gym_bank.render_metatile(545).save(out_dir / "gym_wall.png")

    # Authentic late-Hoenn secondary tilesets & multi-tile buildings
    lav_bank = MetatileBank(gen, ts_root / "secondary" / "lavaridge")
    fal_bank = MetatileBank(gen, ts_root / "secondary" / "fallarbor")
    for_bank = MetatileBank(gen, ts_root / "secondary" / "fortree")
    mos_bank = MetatileBank(gen, ts_root / "secondary" / "mossdeep")
    soo_bank = MetatileBank(gen, ts_root / "secondary" / "sootopolis")
    ship_bank = MetatileBank(gen, ts_root / "secondary" / "facility")
    evg_bank = MetatileBank(gen, ts_root / "secondary" / "ever_grande")
    e4_bank = MetatileBank(bld, ts_root / "secondary" / "elite_four")
    s_gym_bank = MetatileBank(bld, ts_root / "secondary" / "sootopolis_gym")

    lav_bank.render_region("LavaridgeTown", 20, 20, 2, 11, 5, 4).save(out_dir / "gym_facade.png")
    lav_bank.render_region("LavaridgeTown", 20, 20, 11, 12, 4, 4).save(out_dir / "house_lavaridge.png")
    lav_bank.render_region("LavaridgeTown", 20, 20, 3, 7, 1, 1).save(out_dir / "lavaridge_sand.png")
    lav_bank.render_region("LavaridgeTown", 20, 20, 3, 3, 1, 1).save(out_dir / "hot_spring_water.png")

    fal_bank.render_region("Route113", 80, 20, 16, 7, 1, 1).save(out_dir / "ash_grass.png")
    fal_bank.render_region("Route113", 80, 20, 4, 8, 1, 1).save(out_dir / "ash_tall_grass.png")
    fal_bank.render_region("Route113", 80, 20, 16, 10, 1, 1).save(out_dir / "ash_path.png")

    for_bank.render_region("FortreeCity", 40, 20, 8, 1, 5, 4).save(out_dir / "treehouse.png")
    for_bank.render_region("FortreeCity", 40, 20, 14, 4, 1, 1).save(out_dir / "fortree_bridge.png")
    for_bank.render_region("FortreeCity", 40, 20, 2, 10, 1, 1).save(out_dir / "fortree_grass.png")
    for_bank.render_region("FortreeCity", 40, 20, 10, 10, 1, 1).save(out_dir / "fortree_path.png")

    mos_bank.render_region("MossdeepCity", 80, 40, 35, 20, 5, 5).save(out_dir / "house_mossdeep.png")
    mos_bank.render_region("MossdeepCity", 80, 40, 32, 27, 1, 1).save(out_dir / "mossdeep_stair.png")

    soo_bank.render_region("SootopolisCity", 60, 60, 22, 15, 1, 1).save(out_dir / "sootopolis_ground.png")
    soo_bank.render_region("SootopolisCity", 60, 60, 27, 20, 1, 1).save(out_dir / "sootopolis_path.png")
    soo_bank.render_region("SootopolisCity", 60, 60, 18, 13, 1, 1).save(out_dir / "sootopolis_wall.png")
    soo_bank.render_region("SootopolisCity", 60, 60, 27, 26, 1, 1).save(out_dir / "sootopolis_water.png")

    s_gym_bank.render_region("SootopolisCity_Gym_1F", 17, 26, 8, 15, 1, 1).save(out_dir / "sootopolis_gym_ice.png")
    s_gym_bank.render_region("SootopolisCity_Gym_1F", 17, 26, 7, 22, 1, 1).save(out_dir / "sootopolis_gym_floor.png")
    s_gym_bank.render_region("SootopolisCity_Gym_1F", 17, 26, 1, 16, 1, 1).save(out_dir / "sootopolis_gym_wall.png")

    ship_bank.render_region("AbandonedShip_Deck", 23, 21, 1, 1, 1, 1).save(out_dir / "ship_deck.png")
    ship_bank.render_region("AbandonedShip_Deck", 23, 21, 5, 13, 1, 1).save(out_dir / "ship_wall.png")
    ship_bank.render_region("AbandonedShip_Deck", 23, 21, 10, 8, 1, 1).save(out_dir / "ship_stairs.png")

    e4_bank.render_region("EverGrandeCity_SidneysRoom", 13, 14, 2, 6, 1, 1).save(out_dir / "e4_floor.png")
    e4_bank.render_region("EverGrandeCity_SidneysRoom", 13, 14, 6, 12, 1, 1).save(out_dir / "e4_carpet.png")
    e4_bank.render_region("EverGrandeCity_SidneysRoom", 13, 14, 0, 1, 1, 1).save(out_dir / "e4_wall.png")

    evg_bank.render_region("EverGrandeCity", 40, 80, 18, 60, 1, 1).save(out_dir / "waterfall.png")


def extract_font_ts() -> None:
    # Extract latin_short.png + gFontShortLatinGlyphWidths into src/render/emeraldFontData.ts
    im = Image.open(POKEEMERALD / "graphics" / "fonts" / "latin_short.png")
    px = im.load()
    with open(POKEEMERALD / "src" / "fonts.c", encoding="utf-8") as f:
        txt = f.read()
    m = re.search(r"gFontShortLatinGlyphWidths\[\]\s*=\s*\{(.*?)\};", txt, re.S)
    assert m is not None
    widths = [int(x) for x in re.findall(r"\d+", m.group(1))]

    # Map Unicode characters -> pokeemerald glyph index
    char_to_idx: dict[str, int] = {
        " ": 0x00,
        "É": 0x06,
        "é": 0x1B,
        "&": 0x2D,
        "+": 0x2E,
        "=": 0x35,
        ";": 0x36,
        "%": 0x5B,
        "(": 0x5C,
        ")": 0x5D,
        "<": 0x85,
        ">": 0x86,
        "!": 0xAB,
        "?": 0xAC,
        ".": 0xAD,
        "-": 0xAE,
        "\u2014": 0xAE,
        "\u2013": 0xAE,
        "…": 0xB0,
        "“": 0xB1,
        "”": 0xB1,
        '"': 0xB1,
        "‘": 0xB3,
        "’": 0xB4,
        "'": 0xB4,
        "♂": 0xB5,
        "♀": 0xB6,
        "¥": 0xB7,
        "₽": 0xB7,
        "$": 0xB7,
        ",": 0xB8,
        "×": 0xB9,
        "/": 0xBA,
        "▶": 0xEF,
        ":": 0xF0,
    }
    for i in range(10):
        char_to_idx[str(i)] = 0xA1 + i
    for i in range(26):
        char_to_idx[chr(ord("A") + i)] = 0xBB + i
        char_to_idx[chr(ord("a") + i)] = 0xD5 + i

    # Rows 1..13 (13 rows so top of 0/1/?/!/(/) and bottom descenders g/y/p/q/j are intact;
    # row index 2 in this 0..12 slice corresponds to original row 3, so renderers draw at y - 2)
    glyphs: dict[str, dict[str, object]] = {}
    for ch, idx in char_to_idx.items():
        w = max(3, min(10, widths[idx] if idx < len(widths) else 6))
        gx = (idx % 16) * 16
        gy = (idx // 16) * 16
        fg_rows: list[int] = []
        sh_rows: list[int] = []
        for r in range(1, 14):
            fg_mask = 0
            sh_mask = 0
            for c in range(w):
                val = px[gx + c, gy + r]
                if val == 1:
                    fg_mask |= 1 << (w - 1 - c)
                elif val == 2:
                    sh_mask |= 1 << (w - 1 - c)
            fg_rows.append(fg_mask)
            sh_rows.append(sh_mask)
        glyphs[ch] = {"w": w, "fg": fg_rows, "sh": sh_rows}

    # Crisp curved '(' and ')' aligned to rows 1..13 (row 2 = original row 3)
    glyphs["("] = {
        "w": 4,
        "fg": [0x0, 0x2, 0x4, 0x4, 0x4, 0x4, 0x4, 0x4, 0x4, 0x2, 0x0, 0x0, 0x0],
        "sh": [0x0, 0x0, 0x1, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x1, 0x0, 0x0, 0x0],
    }
    glyphs[")"] = {
        "w": 4,
        "fg": [0x0, 0x8, 0x4, 0x4, 0x4, 0x4, 0x4, 0x4, 0x4, 0x8, 0x0, 0x0, 0x0],
        "sh": [0x0, 0x0, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x4, 0x0, 0x0, 0x0],
    }
    # Crisp directional arrows matching '▶'
    glyphs["◀"] = {
        "w": 6,
        "fg": [0x0, 0x0, 0x02, 0x06, 0x0E, 0x1E, 0x0E, 0x06, 0x02, 0x0, 0x0, 0x0, 0x0],
        "sh": [0x0, 0x0, 0x01, 0x01, 0x01, 0x01, 0x11, 0x09, 0x05, 0x0, 0x0, 0x0, 0x0],
    }
    glyphs["▲"] = {
        "w": 6,
        "fg": [0x0, 0x0, 0x0, 0x08, 0x1C, 0x3E, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0],
        "sh": [0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x1F, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0],
    }
    glyphs["▼"] = {
        "w": 6,
        "fg": [0x0, 0x0, 0x0, 0x3E, 0x1C, 0x08, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0],
        "sh": [0x0, 0x0, 0x0, 0x0, 0x01, 0x02, 0x04, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0],
    }

    out_ts = REPO_ROOT / "src" / "render" / "emeraldFontData.ts"
    lines = [
        "/** Auto-generated from pret/pokeemerald graphics/fonts/latin_short.png & src/fonts.c */",
        "export interface EmeraldGlyph {",
        "  readonly w: number;",
        "  readonly fg: readonly number[];",
        "  readonly sh: readonly number[];",
        "}",
        "",
        "export const EMERALD_FONT_HEIGHT = 13;",
        "export const EMERALD_FONT_BASELINE_Y_OFFSET = -2;",
        "",
        "export const EMERALD_GLYPHS: Record<string, EmeraldGlyph> = " + json.dumps(glyphs, ensure_ascii=False, indent=2) + ";",
        "",
    ]
    out_ts.write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    extract_title_screen()
    extract_battle_bgs()
    extract_battle_and_ui()
    extract_intro_and_menus()
    extract_pokemon_sprites()
    extract_trainers()
    extract_overworld_sprites()
    extract_tilesets_and_buildings()
    extract_font_ts()
    print("Extracted all Emerald assets to", OUT_DIR)
