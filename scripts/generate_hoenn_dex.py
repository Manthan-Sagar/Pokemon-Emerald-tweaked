"""One-shot generator extracting the remaining 102 Gen 3 moves and 62 Hoenn Dex species
from pret/pokeemerald into src/data/remainingGen3Moves.ts and src/data/remainingHoennSpecies.ts.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PE = Path(
    os.environ.get(
        "POKEEMERALD_DIR",
        r"C:\Users\manth\.t3\userdata\antigravity-tmp\ac0a3dfd6ddd\run-Jk9Xhk\pokeemerald",
    )
)

MOVE_ID_ALIASES = {
    "SELF_DESTRUCT": "selfdestruct",
    "SMOKESCREEN": "smoke_screen",
}

ABILITY_MAP = {
    "ABILITY_NONE": "run_away",
    "ABILITY_COMPOUNDEYES": "compound_eyes",
    "ABILITY_LIGHTNINGROD": "lightning_rod",
    "ABILITY_NATURAL_CURE": "natural_cure",
    "ABILITY_MAGMA_ARMOR": "magma_armor",
    "ABILITY_FLAME_BODY": "flame_body",
    "ABILITY_WATER_ABSORB": "water_absorb",
    "ABILITY_VOLT_ABSORB": "volt_absorb",
    "ABILITY_SWIFT_SWIM": "swift_swim",
    "ABILITY_SHELL_ARMOR": "shell_armor",
    "ABILITY_BATTLE_ARMOR": "battle_armor",
    "ABILITY_CLEAR_BODY": "clear_body",
    "ABILITY_INNER_FOCUS": "inner_focus",
    "ABILITY_ROCK_HEAD": "rock_head",
    "ABILITY_SAND_VEIL": "sand_veil",
    "ABILITY_HYPER_CUTTER": "hyper_cutter",
    "ABILITY_SHADOW_TAG": "shadow_tag",
    "ABILITY_THICK_FAT": "thick_fat",
    "ABILITY_EARLY_BIRD": "early_bird",
    "ABILITY_EFFECT_SPORE": "effect_spore",
    "ABILITY_SHIELD_DUST": "shield_dust",
    "ABILITY_SHED_SKIN": "shed_skin",
    "ABILITY_OWN_TEMPO": "own_tempo",
    "ABILITY_SUCTION_CUPS": "suction_cups",
    "ABILITY_KEEN_EYE": "keen_eye",
    "ABILITY_CLOUD_NINE": "cloud_nine",
    "ABILITY_SERENE_GRACE": "serene_grace",
    "ABILITY_CHLOROPHYLL": "chlorophyll",
    "ABILITY_HUGE_POWER": "huge_power",
    "ABILITY_POISON_POINT": "poison_point",
    "ABILITY_WATER_VEIL": "water_veil",
    "ABILITY_MAGNET_PULL": "magnet_pull",
    "ABILITY_RAIN_DISH": "rain_dish",
    "ABILITY_SAND_STREAM": "sand_stream",
    "ABILITY_CUTE_CHARM": "cute_charm",
    "ABILITY_STICKY_HOLD": "sticky_hold",
    "ABILITY_MARVEL_SCALE": "marvel_scale",
    "ABILITY_LIQUID_OOZE": "liquid_ooze",
    "ABILITY_ARENA_TRAP": "arena_trap",
    "ABILITY_VITAL_SPIRIT": "vital_spirit",
    "ABILITY_WHITE_SMOKE": "white_smoke",
    "ABILITY_PURE_POWER": "pure_power",
    "ABILITY_AIR_LOCK": "air_lock",
    "ABILITY_RUN_AWAY": "run_away",
    "ABILITY_FLASH_FIRE": "flash_fire",
    "ABILITY_SPEED_BOOST": "speed_boost",
}

KNOWN_ABILITIES = {
    "stench", "drizzle", "speed_boost", "battle_armor", "sturdy", "damp", "limber", "sand_veil",
    "static", "volt_absorb", "water_absorb", "oblivious", "cloud_nine", "compound_eyes", "insomnia",
    "color_change", "immunity", "flash_fire", "shield_dust", "own_tempo", "suction_cups",
    "intimidate", "shadow_tag", "rough_skin", "wonder_guard", "levitate", "effect_spore",
    "synchronize", "clear_body", "natural_cure", "lightning_rod", "serene_grace", "swift_swim",
    "chlorophyll", "illuminate", "trace", "huge_power", "poison_point", "inner_focus",
    "magma_armor", "water_veil", "magnet_pull", "soundproof", "rain_dish", "sand_stream",
    "pressure", "thick_fat", "early_bird", "flame_body", "run_away", "keen_eye", "hyper_cutter",
    "pickup", "truant", "hustle", "cute_charm", "plus", "minus", "forecast", "sticky_hold",
    "shed_skin", "guts", "marvel_scale", "liquid_ooze", "overgrow", "blaze", "torrent", "swarm",
    "rock_head", "drought", "arena_trap", "vital_spirit", "white_smoke", "pure_power",
    "shell_armor", "air_lock",
}

def map_ability(c_ab: str) -> str:
    if c_ab in ABILITY_MAP:
        return ABILITY_MAP[c_ab]
    s = c_ab.removeprefix("ABILITY_").lower()
    if s in KNOWN_ABILITIES:
        return s
    raise ValueError(f"Unknown ability: {c_ab}")

def map_move(c_move: str) -> str:
    raw = c_move.removeprefix("MOVE_")
    if raw in MOVE_ID_ALIASES:
        return MOVE_ID_ALIASES[raw]
    return raw.lower()

def parse_battle_moves() -> dict[str, dict]:
    bm_txt = (PE / "src/data/battle_moves.h").read_text(encoding="utf-8", errors="replace")
    names_txt = (PE / "src/data/text/move_names.h").read_text(encoding="utf-8", errors="replace")
    desc_txt = (PE / "src/data/text/move_descriptions.h").read_text(encoding="utf-8", errors="replace")

    names = {}
    for m in re.finditer(r'\[MOVE_([A-Z0-9_]+)\]\s*=\s*_\("([^"]+)"\)', names_txt):
        names[m.group(1)] = m.group(2).title()

    # Custom nice casing overrides
    pretty_overrides = {
        "FIRE_PUNCH": "Fire Punch",
        "ICE_PUNCH": "Ice Punch",
        "THUNDER_PUNCH": "ThunderPunch",
        "VICE_GRIP": "ViceGrip",
        "DOUBLE_SLAP": "DoubleSlap",
        "SOLAR_BEAM": "SolarBeam",
        "THUNDERBOLT": "Thunderbolt",
        "EGG_BOMB": "Egg Bomb",
        "SOFT_BOILED": "Softboiled",
        "SKY_UPPERCUT": "Sky Uppercut",
        "VOLT_TACKLE": "Volt Tackle",
        "HYDRO_CANNON": "Hydro Cannon",
        "FRENZY_PLANT": "Frenzy Plant",
        "BLAST_BURN": "Blast Burn",
        "METEOR_MASH": "Meteor Mash",
        "LUSTER_PURGE": "Luster Purge",
        "MIST_BALL": "Mist Ball",
        "DOOM_DESIRE": "Doom Desire",
        "PSYCHO_BOOST": "Psycho Boost",
        "CONVERSION_2": "Conversion 2",
    }

    descs = {}
    for m in re.finditer(r"static const u8 s([A-Za-z0-9]+)Description\[\]\s*=\s*_\((.*?)\);", desc_txt, re.S):
        key = m.group(1).lower()
        parts = re.findall(r'"([^"]*)"', m.group(2))
        txt = " ".join(p.replace("\\n", " ").strip() for p in parts)
        txt = re.sub(r"\s+", " ", txt).strip()
        descs[key] = txt

    blocks = re.split(r"(?=\[MOVE_[A-Z0-9_]+\]\s*=)", bm_txt)
    moves = {}
    for blk in blocks:
        hm = re.match(r"\[MOVE_([A-Z0-9_]+)\]\s*=\s*\{(.*)\}", blk, re.S)
        if not hm:
            continue
        cname = hm.group(1)
        if cname == "NONE":
            continue
        body = hm.group(2)
        def get_field(fname: str, default: str = "") -> str:
            fm = re.search(rf"\.{fname}\s*=\s*([^,\n]+)", body)
            return fm.group(1).strip() if fm else default

        effect = get_field("effect", "EFFECT_HIT")
        power = int(get_field("power", "0"))
        mtype = get_field("type", "TYPE_NORMAL").removeprefix("TYPE_").lower()
        if mtype == "mystery":
            mtype = "normal"
        acc = int(get_field("accuracy", "100"))
        pp = int(get_field("pp", "15"))
        sec = int(get_field("secondaryEffectChance", "0"))
        target_raw = get_field("target", "MOVE_TARGET_SELECTED")
        prio = int(get_field("priority", "0"))
        flags_raw = get_field("flags", "0")

        target_map = {
            "MOVE_TARGET_SELECTED": "single_enemy",
            "MOVE_TARGET_BOTH": "all_enemies",
            "MOVE_TARGET_FOES_AND_ALLY": "all_other",
            "MOVE_TARGET_USER": "self",
            "MOVE_TARGET_USER_OR_ALLY": "ally",
            "MOVE_TARGET_RANDOM": "random_enemy",
            "MOVE_TARGET_DEPENDS": "single_enemy",
            "MOVE_TARGET_OPPONENTS_FIELD": "enemy_side",
        }
        target = target_map.get(target_raw, "single_enemy")

        flags = []
        if "FLAG_MAKES_CONTACT" in flags_raw:
            flags.append("contact")
        if "FLAG_MAGIC_COAT_AFFECTED" in flags_raw:
            flags.append("magic_coat")
        if "FLAG_SNATCH_AFFECTED" in flags_raw:
            flags.append("snatch")

        eff_obj = {"kind": "none"}
        crit_stage = None
        if effect == "EFFECT_HIGH_CRITICAL" or effect == "EFFECT_BLAZE_KICK" or effect == "EFFECT_POISON_TAIL":
            eff_obj = {"kind": "high_crit"}
            crit_stage = 1
            if effect == "EFFECT_POISON_TAIL":
                eff_obj = {"kind": "status", "status": "poison"}
        elif effect == "EFFECT_MULTI_HIT":
            eff_obj = {"kind": "multi_hit", "min": 2, "max": 5}
        elif effect in ("EFFECT_DOUBLE_HIT", "EFFECT_TWINEEDLE"):
            eff_obj = {"kind": "multi_hit", "min": 2, "max": 2}
        elif effect == "EFFECT_OHKO":
            eff_obj = {"kind": "ohko"}
        elif effect == "EFFECT_BURN_HIT":
            eff_obj = {"kind": "status", "status": "burn"}
        elif effect == "EFFECT_FREEZE_HIT":
            eff_obj = {"kind": "status", "status": "freeze"}
        elif effect == "EFFECT_PARALYZE_HIT":
            eff_obj = {"kind": "status", "status": "paralysis"}
        elif effect == "EFFECT_POISON_HIT":
            eff_obj = {"kind": "status", "status": "poison"}
        elif effect == "EFFECT_FLINCH_HIT":
            eff_obj = {"kind": "volatile", "volatile": "flinch"}
        elif effect == "EFFECT_CONFUSE_HIT":
            eff_obj = {"kind": "volatile", "volatile": "confusion"}
        elif effect == "EFFECT_CONFUSE":
            eff_obj = {"kind": "volatile", "volatile": "confusion"}
        elif effect == "EFFECT_SLEEP":
            eff_obj = {"kind": "status", "status": "sleep"}
        elif effect == "EFFECT_PARALYZE":
            eff_obj = {"kind": "status", "status": "paralysis"}
        elif effect in ("EFFECT_RESTORE_HP", "EFFECT_SOFTBOILED", "EFFECT_WISH"):
            eff_obj = {"kind": "heal", "fraction": 0.5}
        elif effect in ("EFFECT_RECOIL", "EFFECT_DOUBLE_EDGE", "EFFECT_VOLT_TACKLE"):
            eff_obj = {"kind": "recoil", "fraction": 0.33}
        elif effect == "EFFECT_RECHARGE":
            eff_obj = {"kind": "recharging"}
        elif effect == "EFFECT_TRAP":
            eff_obj = {"kind": "volatile", "volatile": "trapped", "turns": 4}
        elif effect == "EFFECT_ATTACK_UP":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"atk": 1}}
        elif effect == "EFFECT_ATTACK_UP_2":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"atk": 2}}
        elif effect == "EFFECT_DEFENSE_UP":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"def": 1}}
        elif effect == "EFFECT_DEFENSE_UP_2":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"def": 2}}
        elif effect == "EFFECT_SPECIAL_ATTACK_UP_2":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"spa": 2}}
        elif effect == "EFFECT_EVASION_UP":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"eva": 1}}
        elif effect == "EFFECT_ATTACK_DOWN":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"atk": -1}}
        elif effect == "EFFECT_ATTACK_DOWN_2":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"atk": -2}}
        elif effect == "EFFECT_DEFENSE_DOWN_HIT":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"def": -1}}
        elif effect == "EFFECT_SPECIAL_DEFENSE_DOWN_HIT":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"spd": -1}}
        elif effect == "EFFECT_ACCURACY_DOWN_HIT":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"acc": -1}}
        elif effect == "EFFECT_ACCURACY_DOWN":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"acc": -1}}
        elif effect == "EFFECT_OVERHEAT":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"spa": -2}}
        elif effect == "EFFECT_SUPERPOWER":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"atk": -1, "def": -1}}
        elif effect == "EFFECT_TICKLE":
            eff_obj = {"kind": "stat_change", "target": "enemy", "changes": {"atk": -1, "def": -1}}
        elif effect == "EFFECT_TRIPLE_KICK":
            eff_obj = {"kind": "multi_hit", "min": 3, "max": 3}
        elif effect == "EFFECT_SEMI_INVULNERABLE":
            if cname == "DIG":
                eff_obj = {"kind": "two_turn", "chargeMessage": "dug underground!", "semiInvulnerable": "dig"}
            elif cname == "BOUNCE":
                eff_obj = {"kind": "two_turn", "chargeMessage": "sprang up!", "semiInvulnerable": "bounce"}
        elif effect == "EFFECT_SKY_ATTACK":
            eff_obj = {"kind": "two_turn", "chargeMessage": "is glowing!"}
        elif effect == "EFFECT_PSYWAVE":
            eff_obj = {"kind": "fixed_damage", "levelBased": True}
        elif effect == "EFFECT_SUPER_FANG":
            eff_obj = {"kind": "custom", "id": "super_fang"}
        elif effect == "EFFECT_INGRAIN":
            eff_obj = {"kind": "volatile", "volatile": "ingrain"}
        elif effect == "EFFECT_SUBSTITUTE":
            eff_obj = {"kind": "custom", "id": "substitute"}
        elif effect == "EFFECT_BELLY_DRUM":
            eff_obj = {"kind": "stat_change", "target": "self", "changes": {"atk": 6}}
        elif effect == "EFFECT_HEAL_BELL":
            eff_obj = {"kind": "custom", "id": "cure_party_status"}
        elif effect in ("EFFECT_RETURN", "EFFECT_FRUSTRATION"):
            power = 102 if effect == "EFFECT_RETURN" else 80
        elif cname == "ERUPTION":
            eff_obj = {"kind": "custom", "id": "low_hp_power"}

        move_id = map_move(cname)
        pretty = pretty_overrides.get(cname, names.get(cname, move_id.replace("_", " ").title()))
        collapsed = cname.replace("_", "").lower()
        desc = descs.get(collapsed, f"A {mtype.capitalize()}-type Pokémon move.")
        moves[move_id] = {
            "id": move_id,
            "name": pretty,
            "type": mtype,
            "power": power,
            "accuracy": None if acc == 0 else acc,
            "pp": pp,
            "priority": prio,
            "target": target,
            "effect": eff_obj,
            "secondaryChance": sec,
            "flags": flags,
            "critStage": crit_stage,
            "description": desc,
        }
    return moves

def sample_palette(sid: str) -> tuple[str, str, str]:
    sdir = PE / "graphics/pokemon" / sid
    pal_path = (sdir / "normal/normal.pal") if (sdir / "normal/normal.pal").exists() else (sdir / "normal.pal")
    lines = [l.strip() for l in pal_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    cols = []
    for l in lines[3:]:
        parts = l.split()
        if len(parts) == 3:
            r, g, b = map(int, parts)
            # skip near-black and near-white for primary/secondary
            cols.append((r, g, b))
    def hex_of(rgb):
        return f"#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}"
    vivid = [c for c in cols[1:] if 30 < sum(c) < 700]
    p = vivid[1] if len(vivid) > 1 else (vivid[0] if vivid else (120, 140, 180))
    s = vivid[3] if len(vivid) > 3 else (vivid[-1] if vivid else (200, 200, 220))
    a = vivid[-1] if vivid else (240, 200, 80)
    return hex_of(p), hex_of(s), hex_of(a)

def main() -> None:
    cur_moves = set(re.findall(r"id:\s*'([a-z0-9_]+)'", (REPO_ROOT / "src/data/moves.ts").read_text(encoding="utf-8")))
    all_moves = parse_battle_moves()
    missing_moves = [m for mid, m in all_moves.items() if mid not in cur_moves]

    # Write remainingGen3Moves.ts
    lines = [
        "import type { MoveData, MoveEffect, MoveFlag, MoveTarget, PokemonType } from '../types';",
        "import { getMoveCategoryForType } from './typeChart';",
        "",
        "interface MoveInput {",
        "  id: string;",
        "  name: string;",
        "  type: PokemonType;",
        "  power: number;",
        "  accuracy: number | null;",
        "  pp: number;",
        "  description: string;",
        "  priority?: number;",
        "  target?: MoveTarget;",
        "  effect?: MoveEffect;",
        "  secondaryChance?: number;",
        "  flags?: MoveFlag[];",
        "  critStage?: number;",
        "}",
        "",
        "function defineExtraMove(input: MoveInput): MoveData {",
        "  const isFixedOrVar =",
        "    input.effect?.kind === 'fixed_damage' ||",
        "    input.effect?.kind === 'ohko' ||",
        "    (input.effect?.kind === 'custom' && (input.effect.id === 'super_fang' || input.effect.id === 'low_hp_power'));",
        "  const isStatus = input.power === 0 && !isFixedOrVar;",
        "  return {",
        "    id: input.id,",
        "    name: input.name,",
        "    type: input.type,",
        "    category: isStatus ? 'status' : getMoveCategoryForType(input.type),",
        "    power: input.power,",
        "    accuracy: input.accuracy,",
        "    pp: input.pp,",
        "    priority: input.priority ?? 0,",
        "    target: input.target ?? 'single_enemy',",
        "    effect: input.effect ?? { kind: 'none' },",
        "    secondaryChance: input.secondaryChance ?? 0,",
        "    description: input.description,",
        "    flags: input.flags,",
        "    critStage: input.critStage,",
        "  };",
        "}",
        "",
        "export const REMAINING_GEN3_MOVES: readonly MoveData[] = [",
    ]
    for m in missing_moves:
        lines.append("  defineExtraMove({")
        lines.append(f"    id: {m['id']!r},")
        lines.append(f"    name: {m['name']!r},")
        lines.append(f"    type: {m['type']!r},")
        lines.append(f"    power: {m['power']},")
        lines.append(f"    accuracy: {'null' if m['accuracy'] is None else m['accuracy']},")
        lines.append(f"    pp: {m['pp']},")
        if m["priority"] != 0:
            lines.append(f"    priority: {m['priority']},")
        if m["target"] != "single_enemy":
            lines.append(f"    target: {m['target']!r},")
        if m["effect"] != {"kind": "none"}:
            lines.append(f"    effect: {json.dumps(m['effect'])},")
        if m["secondaryChance"] != 0:
            lines.append(f"    secondaryChance: {m['secondaryChance']},")
        if m["flags"]:
            lines.append(f"    flags: {json.dumps(m['flags'])},")
        if m["critStage"] is not None:
            lines.append(f"    critStage: {m['critStage']},")
        lines.append(f"    description: {m['description']!r},")
        lines.append("  }),")
    lines.append("];")
    (REPO_ROOT / "src/data/remainingGen3Moves.ts").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {len(missing_moves)} moves to src/data/remainingGen3Moves.ts")

    # Parse Hoenn Dex order & National Dex order
    dex_h = (PE / "include/constants/pokedex.h").read_text(encoding="utf-8")
    hoenn_list = [x.lower() for x in re.findall(r"^\s*HOENN_DEX_([A-Z0-9_]+),", dex_h, re.M) if x not in ("NONE", "COUNT")][:202]
    nat_list = [x.lower() for x in re.findall(r"^\s*NATIONAL_DEX_([A-Z0-9_]+),", dex_h, re.M) if x not in ("NONE", "COUNT")]
    nat_num = {name: idx + 1 for idx, name in enumerate(nat_list)}
    hoenn_num = {name: idx + 1 for idx, name in enumerate(hoenn_list)}

    cur_species = set()
    for rel in ["src/data/species.ts", "src/data/lateHoennSpecies.ts"]:
        cur_species.update(re.findall(r"id:\s*'([a-z0-9_]+)'", (REPO_ROOT / rel).read_text(encoding="utf-8")))
    missing_species = [s for s in hoenn_list if s not in cur_species]
    print(f"Hoenn list={len(hoenn_list)}, current={len(cur_species)}, missing={len(missing_species)}")

    # Parse species_info.h
    si_txt = (PE / "src/data/pokemon/species_info.h").read_text(encoding="utf-8", errors="replace")
    si_blocks = re.split(r"(?=\[SPECIES_[A-Z0-9_]+\]\s*=)", si_txt)
    species_info = {}
    for blk in si_blocks:
        hm = re.match(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*\{(.*)\}", blk, re.S)
        if not hm:
            continue
        sid = hm.group(1).lower()
        body = hm.group(2)
        def gf(f: str, d: str = "0") -> str:
            fm = re.search(rf"\.{f}\s*=\s*([^,\n]+)", body)
            return fm.group(1).strip() if fm else d
        hp = int(gf("baseHP"))
        atk = int(gf("baseAttack"))
        dfn = int(gf("baseDefense"))
        spe = int(gf("baseSpeed"))
        spa = int(gf("baseSpAttack"))
        spd = int(gf("baseSpDefense"))
        tm = re.search(r"\.types\s*=\s*\{([^}]+)\}", body)
        if not tm:
            continue
        types = [t.strip().removeprefix("TYPE_").lower() for t in tm.group(1).split(",") if t.strip()]
        if len(types) == 2 and types[0] == types[1]:
            types = [types[0]]
        catch_rate = max(1, int(gf("catchRate", "45")))
        base_exp = max(1, int(gf("expYield", "64")))
        ev_map = {}
        for ckey, tkey in [("evYield_HP","hp"),("evYield_Attack","atk"),("evYield_Defense","def"),("evYield_SpAttack","spa"),("evYield_SpDefense","spd"),("evYield_Speed","spe")]:
            v = int(gf(ckey, "0"))
            if v > 0:
                ev_map[tkey] = v
        gr_raw = gf("growthRate", "GROWTH_MEDIUM_FAST").removeprefix("GROWTH_").lower()
        ab_m = re.search(r"\.abilities\s*=\s*\{([^}]+)\}", body)
        abs_raw = [a.strip() for a in ab_m.group(1).split(",") if a.strip() and a.strip() != "ABILITY_NONE"]
        abilities = []
        for a in abs_raw:
            ma = map_ability(a)
            if ma not in abilities:
                abilities.append(ma)
        if not abilities:
            abilities = ["run_away"]
        gender_raw = gf("genderRatio", "PERCENT_FEMALE(50)")
        if "MON_GENDERLESS" in gender_raw:
            gender_ratio = -1
        elif "MON_FEMALE" in gender_raw:
            gender_ratio = 100
        elif "MON_MALE" in gender_raw:
            gender_ratio = 0
        else:
            pm = re.search(r"PERCENT_FEMALE\(([^)]+)\)", gender_raw)
            gender_ratio = float(pm.group(1)) if pm else 50
        species_info[sid] = {
            "stats": [hp, atk, dfn, spa, spd, spe],
            "types": types,
            "catchRate": catch_rate,
            "baseExp": base_exp,
            "evYield": ev_map,
            "growthRate": gr_raw,
            "abilities": abilities,
            "genderRatio": gender_ratio,
        }

    # Parse level_up_learnsets.h
    lu_txt = (PE / "src/data/pokemon/level_up_learnsets.h").read_text(encoding="utf-8", errors="replace")
    lu_ptrs = (PE / "src/data/pokemon/level_up_learnset_pointers.h").read_text(encoding="utf-8", errors="replace")
    ptr_map = {}
    for m in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*(s[A-Za-z0-9_]+LevelUpLearnset)", lu_ptrs):
        ptr_map[m.group(1).lower()] = m.group(2)
    learnsets_by_arr = {}
    for m in re.finditer(r"static const u16 (s[A-Za-z0-9_]+LevelUpLearnset)\[\]\s*=\s*\{(.*?)\};", lu_txt, re.S):
        arr = m.group(1)
        entries = []
        for lm in re.finditer(r"LEVEL_UP_MOVE\(\s*(\d+)\s*,\s*(MOVE_[A-Z0-9_]+)\)", m.group(2)):
            entries.append([int(lm.group(1)), map_move(lm.group(2))])
        learnsets_by_arr[arr] = entries

    # Parse tms_hms.h for TM code mapping
    tms_h = (PE / "include/constants/tms_hms.h").read_text(encoding="utf-8")
    tm_moves_order = re.findall(r"F\(([A-Z0-9_]+)\)", tms_h.split("FOREACH_TM(F)")[1].split("#define FOREACH_HM")[0])
    hm_moves_order = re.findall(r"F\(([A-Z0-9_]+)\)", tms_h.split("FOREACH_HM(F)")[1])
    move_const_to_tm = {}
    for idx, mc in enumerate(tm_moves_order, 1):
        move_const_to_tm[mc] = f"tm{idx:02d}"
    for idx, mc in enumerate(hm_moves_order, 1):
        move_const_to_tm[mc] = f"hm{idx:02d}"

    tmhm_txt = (PE / "src/data/pokemon/tmhm_learnsets.h").read_text(encoding="utf-8", errors="replace")
    tmhm_by_species = {}
    for m in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*\{\s*\.learnset\s*=\s*\{(.*?)\}\s*\}", tmhm_txt, re.S):
        sid = m.group(1).lower()
        learned = re.findall(r"\.([A-Z0-9_]+)\s*=\s*TRUE", m.group(2))
        tmhm_by_species[sid] = [move_const_to_tm[mc] for mc in learned if mc in move_const_to_tm]

    # Parse evolution.h
    evo_txt = (PE / "src/data/pokemon/evolution.h").read_text(encoding="utf-8", errors="replace")
    evos_by_species = {}
    for m in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*\{(.*?)\}\s*(?:,|\n)", evo_txt, re.S):
        sid = m.group(1).lower()
        rules = []
        for em in re.finditer(r"\{(EVO_[A-Z0-9_]+)\s*,\s*([^,]+)\s*,\s*SPECIES_([A-Z0-9_]+)\}", m.group(2)):
            etype = em.group(1)
            param = em.group(2).strip()
            target = em.group(3).lower()
            if target not in hoenn_num:
                continue
            if etype == "EVO_LEVEL":
                rules.append({"method": "level", "level": int(param), "targetSpeciesId": target})
            elif etype == "EVO_ITEM":
                rules.append({"method": "stone", "itemId": param.removeprefix("ITEM_").lower(), "targetSpeciesId": target})
            elif etype == "EVO_FRIENDSHIP":
                rules.append({"method": "friendship", "minFriendship": 220, "targetSpeciesId": target})
            elif etype == "EVO_TRADE":
                rules.append({"method": "trade", "targetSpeciesId": target})
            elif etype == "EVO_TRADE_ITEM":
                rules.append({"method": "trade", "itemId": param.removeprefix("ITEM_").lower(), "targetSpeciesId": target})
        evos_by_species[sid] = rules

    # Parse species_names & pokedex_entries & pokedex_text
    snames_txt = (PE / "src/data/text/species_names.h").read_text(encoding="utf-8", errors="replace")
    snames = {}
    for m in re.finditer(r'\[SPECIES_([A-Z0-9_]+)\]\s*=\s*_\("([^"]+)"\)', snames_txt):
        snames[m.group(1).lower()] = m.group(2).title()

    ptext_txt = (PE / "src/data/pokemon/pokedex_text.h").read_text(encoding="utf-8", errors="replace")
    ptexts = {}
    for m in re.finditer(r"const u8 (g[A-Za-z0-9_]+PokedexText)\[\]\s*=\s*_\((.*?)\);", ptext_txt, re.S):
        parts = re.findall(r'"([^"]*)"', m.group(2))
        ptexts[m.group(1)] = re.sub(r"\s+", " ", " ".join(p.replace("\\n", " ").strip() for p in parts)).strip()

    pentries_txt = (PE / "src/data/pokemon/pokedex_entries.h").read_text(encoding="utf-8", errors="replace")
    categories = {}
    dex_texts = {}
    for blk in re.split(r"(?=\[NATIONAL_DEX_[A-Z0-9_]+\]\s*=)", pentries_txt):
        hm = re.match(r"\[NATIONAL_DEX_([A-Z0-9_]+)\]\s*=\s*\{(.*)\}", blk, re.S)
        if not hm:
            continue
        sid = hm.group(1).lower()
        cm = re.search(r'\.categoryName\s*=\s*_\("([^"]+)"\)', hm.group(2))
        dm = re.search(r"\.description\s*=\s*(g[A-Za-z0-9_]+PokedexText)", hm.group(2))
        if cm:
            categories[sid] = cm.group(1).title()
        if dm and dm.group(1) in ptexts:
            dex_texts[sid] = ptexts[dm.group(1)]

    # Emit remainingHoennSpecies.ts
    sp_lines = [
        "import type {",
        "  AbilityId,",
        "  EvolutionRule,",
        "  GrowthRate,",
        "  LearnsetEntry,",
        "  PokemonType,",
        "  SpeciesData,",
        "  SpeciesVisualHint,",
        "  StatBlock,",
        "} from '../types';",
        "",
        "interface ExtraSpeciesSpec {",
        "  id: string;",
        "  dexNumber: number;",
        "  hoennDexNumber: number;",
        "  name: string;",
        "  category: string;",
        "  types: [PokemonType] | [PokemonType, PokemonType];",
        "  stats: [number, number, number, number, number, number];",
        "  catchRate: number;",
        "  baseExp: number;",
        "  evYield: Partial<StatBlock>;",
        "  abilities: [AbilityId] | [AbilityId, AbilityId];",
        "  growthRate: GrowthRate;",
        "  genderRatio: number;",
        "  learnset: [number, string][];",
        "  tmCompatibility: string[];",
        "  evolutions: EvolutionRule[];",
        "  pokedexEntry: string;",
        "  palette: SpeciesVisualHint;",
        "}",
        "",
        "function makeExtraSpecies(spec: ExtraSpeciesSpec): SpeciesData {",
        "  const [hp, atk, def, spa, spd, spe] = spec.stats;",
        "  const learnset: LearnsetEntry[] = spec.learnset.map(([level, moveId]) => ({ level, moveId }));",
        "  return {",
        "    id: spec.id,",
        "    dexNumber: spec.dexNumber,",
        "    hoennDexNumber: spec.hoennDexNumber,",
        "    name: spec.name,",
        "    category: spec.category,",
        "    types: spec.types,",
        "    baseStats: { hp, atk, def, spa, spd, spe },",
        "    catchRate: spec.catchRate,",
        "    baseExp: spec.baseExp,",
        "    evYield: spec.evYield,",
        "    abilities: spec.abilities,",
        "    growthRate: spec.growthRate,",
        "    genderRatio: spec.genderRatio,",
        "    learnset,",
        "    tmCompatibility: spec.tmCompatibility,",
        "    evolutions: spec.evolutions,",
        "    pokedexEntry: spec.pokedexEntry,",
        "    palette: spec.palette,",
        "  };",
        "}",
        "",
        "export const REMAINING_HOENN_SPECIES: readonly SpeciesData[] = [",
    ]

    for sid in missing_species:
        info = species_info[sid]
        lu_arr = ptr_map[sid]
        learnset = learnsets_by_arr[lu_arr]
        tms = tmhm_by_species.get(sid, [])
        evos = evos_by_species.get(sid, [])
        p1, p2, p3 = sample_palette(sid)
        shape = "serpent" if sid in ("seviper", "huntail", "gorebyss") else "bird" if sid in ("doduo", "dodrio") else "fish" if sid in ("goldeen", "seaking", "chinchou", "lanturn", "relicanth", "clamperl") else "quadruped" if sid in ("vulpix", "ninetales", "phanpy", "donphan", "rhyhorn", "girafarig", "groudon", "kyogre") else "winged" if sid in ("latias", "latios", "volbeat", "illumise") else "biped"
        sp_lines.append("  makeExtraSpecies({")
        sp_lines.append(f"    id: {sid!r},")
        sp_lines.append(f"    dexNumber: {nat_num[sid]},")
        sp_lines.append(f"    hoennDexNumber: {hoenn_num[sid]},")
        sp_lines.append(f"    name: {snames.get(sid, sid.title())!r},")
        sp_lines.append(f"    category: {categories.get(sid, 'Pokémon')!r},")
        sp_lines.append(f"    types: {json.dumps(info['types'])},")
        sp_lines.append(f"    stats: {json.dumps(info['stats'])},")
        sp_lines.append(f"    catchRate: {info['catchRate']},")
        sp_lines.append(f"    baseExp: {info['baseExp']},")
        sp_lines.append(f"    evYield: {json.dumps(info['evYield'])},")
        sp_lines.append(f"    abilities: {json.dumps(info['abilities'])},")
        sp_lines.append(f"    growthRate: {info['growthRate']!r},")
        sp_lines.append(f"    genderRatio: {info['genderRatio']},")
        sp_lines.append(f"    learnset: {json.dumps(learnset)},")
        sp_lines.append(f"    tmCompatibility: {json.dumps(tms)},")
        sp_lines.append(f"    evolutions: {json.dumps(evos)},")
        sp_lines.append(f"    pokedexEntry: {dex_texts.get(sid, 'A Pokémon native to the Hoenn region.')!r},")
        sp_lines.append(f"    palette: {{ primary: {p1!r}, secondary: {p2!r}, accent: {p3!r}, bodyShape: {shape!r} }},")
        sp_lines.append("  }),")
    sp_lines.append("];")
    (REPO_ROOT / "src/data/remainingHoennSpecies.ts").write_text("\n".join(sp_lines) + "\n", encoding="utf-8")
    print(f"Wrote {len(missing_species)} species to src/data/remainingHoennSpecies.ts")
    print("ALL_50_TMS:", [f"tm{i:02d}:{m.lower()}" for i, m in enumerate(tm_moves_order, 1)])

if __name__ == "__main__":
    main()
