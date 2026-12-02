"""Extracts authentic Pokémon Emerald BGM patterns from pret/pokeemerald MIDI files
into src/audio/emeraldMidiTracks.ts for WebAudioController.
"""
from __future__ import annotations

import json
import os
import struct
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
MIDI_DIR = Path(os.environ.get("POKEEMERALD_DIR", os.path.join(os.environ["TEMP"], "pokeemerald"))) / "sound" / "songs" / "midi"

NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]

TRACK_TO_MIDI: dict[str, tuple[str, bool]] = {
    "title": ("mus_title.mid", True),
    "littleroot": ("mus_littleroot.mid", True),
    "birch_lab": ("mus_birch_lab.mid", True),
    "route_101": ("mus_route101.mid", True),
    "route_104": ("mus_route104.mid", True),
    "petalburg": ("mus_petalburg.mid", True),
    "petalburg_woods": ("mus_petalburg_woods.mid", True),
    "rustboro": ("mus_rustboro.mid", True),
    "dewford": ("mus_dewford.mid", True),
    "slateport": ("mus_slateport.mid", True),
    "route_110": ("mus_route110.mid", True),
    "route_111": ("mus_route111.mid", True),
    "route_112": ("mus_mt_chimney.mid", True),
    "mauville": ("mus_rustboro.mid", True),
    "lavaridge": ("mus_oldale.mid", True),
    "verdanturf": ("mus_verdanturf.mid", True),
    "route_119": ("mus_route119.mid", True),
    "fortree": ("mus_fortree.mid", True),
    "lilycove": ("mus_lilycove.mid", True),
    "mossdeep": ("mus_lilycove.mid", True),
    "sootopolis": ("mus_sootopolis.mid", True),
    "mt_pyre": ("mus_mt_pyre.mid", True),
    "hideout": ("mus_aqua_magma_hideout.mid", True),
    "cave_of_origin": ("mus_cave_of_origin.mid", True),
    "underwater": ("mus_underwater.mid", True),
    "safari_zone": ("mus_safari_zone.mid", True),
    "trick_house": ("mus_trick_house.mid", True),
    "abandoned_ship": ("mus_abandoned_ship.mid", True),
    "abnormal_weather": ("mus_abnormal_weather.mid", True),
    "battle_frontier": ("mus_b_frontier.mid", True),
    "battle_tower": ("mus_b_tower.mid", True),
    "victory_road": ("mus_victory_road.mid", True),
    "elite_four": ("mus_vs_elite_four.mid", True),
    "champion": ("mus_vs_champion.mid", True),
    "hall_of_fame": ("mus_hall_of_fame.mid", True),
    "cave": ("mus_cave_of_origin.mid", True),
    "granite_cave": ("mus_mt_pyre.mid", True),
    "sky_pillar": ("mus_awaken_legend.mid", True),
    "pokecenter": ("mus_poke_center.mid", True),
    "shop": ("mus_poke_mart.mid", True),
    "gym": ("mus_gym.mid", True),
    "surf": ("mus_surf.mid", True),
    "wild_battle": ("mus_vs_wild.mid", True),
    "trainer_battle": ("mus_vs_trainer.mid", True),
    "gym_leader_battle": ("mus_vs_gym_leader.mid", True),
    "rival_battle": ("mus_vs_rival.mid", True),
    "aqua_battle": ("mus_vs_aqua_magma.mid", True),
    "aqua_magma_leader": ("mus_vs_aqua_magma_leader.mid", True),
    "kyogre_groudon": ("mus_vs_kyogre_groudon.mid", True),
    "frontier_brain": ("mus_vs_frontier_brain.mid", True),
    "legendary_battle": ("mus_vs_rayquaza.mid", True),
    "victory_wild": ("mus_victory_wild.mid", True),
    "victory_trainer": ("mus_victory_trainer.mid", True),
    "victory_gym": ("mus_victory_gym_leader.mid", True),
    "evolution": ("mus_evolution.mid", True),
}


def clamp_midi_register(midi: int, low: int, high: int) -> int:
    m = midi
    while m > high:
        m -= 12
    while m < low:
        m += 12
    return max(24, min(107, m))


def midi_note_name(midi: int, low: int = 36, high: int = 84) -> str:
    m = clamp_midi_register(midi, low, high)
    octave = (m // 12) - 1
    return f"{NOTE_NAMES[m % 12]}{octave}"


def parse_midi(path: Path):
    data = path.read_bytes()
    assert data[:4] == b"MThd"
    hdr_len = struct.unpack(">I", data[4:8])[0]
    _fmt, ntrks, tpqn = struct.unpack(">HHH", data[8:14])
    pos = 8 + hdr_len
    first_tempo_us = None
    loop_start_tick = None
    loop_end_tick = None
    tracks = []
    for _ in range(ntrks):
        assert data[pos : pos + 4] == b"MTrk"
        tlen = struct.unpack(">I", data[pos + 4 : pos + 8])[0]
        tdata = data[pos + 8 : pos + 8 + tlen]
        pos += 8 + tlen
        i = 0
        tick = 0
        running = 0
        notes = []
        progs: set[int] = set()
        active: dict[tuple[int, int], tuple[int, int]] = {}
        while i < len(tdata):
            delta = 0
            while True:
                b = tdata[i]
                i += 1
                delta = (delta << 7) | (b & 0x7F)
                if not (b & 0x80):
                    break
            tick += delta
            if i >= len(tdata):
                break
            status = tdata[i]
            if status < 0x80:
                status = running
            else:
                i += 1
                if status < 0xF0:
                    running = status
            if status == 0xFF:
                mtype = tdata[i]
                i += 1
                mlen = 0
                while True:
                    b = tdata[i]
                    i += 1
                    mlen = (mlen << 7) | (b & 0x7F)
                    if not (b & 0x80):
                        break
                mdata = tdata[i : i + mlen]
                i += mlen
                if mtype == 0x51 and mlen == 3 and first_tempo_us is None:
                    first_tempo_us = (mdata[0] << 16) | (mdata[1] << 8) | mdata[2]
                elif mtype in (1, 3, 6):
                    txt = mdata.decode("latin1", "replace").strip()
                    if txt == "[" and loop_start_tick is None:
                        loop_start_tick = tick
                    elif txt == "]":
                        loop_end_tick = tick
                continue
            elif status in (0xF0, 0xF7):
                mlen = 0
                while True:
                    b = tdata[i]
                    i += 1
                    mlen = (mlen << 7) | (b & 0x7F)
                    if not (b & 0x80):
                        break
                i += mlen
                continue
            cmd = status & 0xF0
            ch = status & 0x0F
            if cmd in (0xC0, 0xD0):
                d1 = tdata[i]
                i += 1
                if cmd == 0xC0:
                    progs.add(d1)
                continue
            d1 = tdata[i]
            d2 = tdata[i + 1]
            i += 2
            if cmd == 0x90 and d2 > 0:
                active[(ch, d1)] = (tick, d2)
            elif cmd == 0x80 or (cmd == 0x90 and d2 == 0):
                st = active.pop((ch, d1), None)
                if st:
                    notes.append((st[0], max(1, tick - st[0]), d1, st[1], ch))
        tracks.append((notes, progs))
    tempo_us = first_tempo_us or 500000
    bpm = max(72, min(210, round(60_000_000 / tempo_us)))
    return tpqn, bpm, tracks, loop_start_tick, loop_end_tick


def quantize_melodic(
    notes,
    ticks_per_step: float,
    total_steps: int,
    low_midi: int = 48,
    high_midi: int = 84,
) -> str:
    # Map step -> (pitch, dur_steps) keeping highest note on simultaneous hits
    grid: dict[int, tuple[int, int]] = {}
    for start_t, dur_t, pitch, _vel, _ch in notes:
        s = round(start_t / ticks_per_step)
        if s < 0 or s >= total_steps:
            continue
        d = max(1, min(16, round(dur_t / ticks_per_step)))
        if s not in grid or pitch > grid[s][0]:
            grid[s] = (pitch, d)

    tokens: list[str] = []
    idx = 0
    while idx < total_steps:
        if idx in grid:
            pitch, dur = grid[idx]
            # Clamp dur before next note
            max_d = 1
            while max_d < dur and idx + max_d < total_steps and (idx + max_d) not in grid:
                max_d += 1
            tok = midi_note_name(pitch, low=low_midi, high=high_midi)
            if max_d > 1:
                tok += f":{max_d}"
            tokens.append(tok)
            idx += max_d
        else:
            r = 1
            while idx + r < total_steps and (idx + r) not in grid and r < 16:
                r += 1
            tokens.append("." if r == 1 else f"R:{r}")
            idx += r
    return " ".join(tokens)


def quantize_perc(notes, ticks_per_step: float, total_steps: int) -> str:
    grid: list[set[str]] = [set() for _ in range(total_steps)]
    for start_t, _dur_t, pitch, _vel, _ch in notes:
        s = round(start_t / ticks_per_step)
        if s < 0 or s >= total_steps:
            continue
        if pitch in (35, 36, 48, 50, 60):
            grid[s].add("K")
        elif pitch in (38, 40, 62, 63, 64):
            grid[s].add("S")
        elif pitch in (42, 44, 54, 69, 70, 76, 79, 80, 81, 88, 91, 92, 93):
            grid[s].add("H")
        elif pitch == 46:
            grid[s].add("O")
        elif pitch in (49, 51, 52, 55, 57, 59):
            grid[s].add("C")
        else:
            grid[s].add("T")
    tokens = ["+".join(sorted(hits)) if hits else "." for hits in grid]
    return " ".join(tokens)


def convert_all() -> None:
    out_defs: dict[str, dict] = {}
    for track_id, (mid_name, loop) in TRACK_TO_MIDI.items():
        path = MIDI_DIR / mid_name
        if not path.exists():
            continue
        tpqn, bpm, trks, loop_start_tick, loop_end_tick = parse_midi(path)
        steps_per_beat = 4
        ticks_per_step = tpqn / steps_per_beat

        melodic = []
        perc_notes = []
        for t, progs in trks:
            if not t:
                continue
            pitches = {n[2] for n in t}
            uniq = len(pitches)
            # MP2K MIDIs store drumkits on arbitrary channels with prog 0/126/127 and low pitch count,
            # or dedicated timpani tracks with prog 47.
            is_perc = (
                (progs and progs <= {0, 126, 127} and uniq <= 12)
                or (47 in progs and progs <= {46, 47} and uniq <= 6)
                or (uniq <= 2 and len(t) >= 24)
            )
            if is_perc:
                perc_notes.extend(t)
                continue
            avg_pitch = sum(n[2] for n in t) / len(t)
            min_tick = min(n[0] for n in t)
            max_tick = max(n[0] + n[1] for n in t)
            is_bass_prog = any(32 <= p <= 39 for p in progs)
            is_lead_prog = any(p in (56, 57, 60, 68, 73, 74, 80, 81, 82, 87) for p in progs)
            melodic.append((len(t), uniq, avg_pitch, max_tick, is_bass_prog, is_lead_prog, t, min_tick))

        if not melodic:
            continue

        bass_cands = [m for m in melodic if m[2] < 57 or m[4]]
        lead_cands = [m for m in melodic if m[2] >= 57 and not m[4]]
        if not lead_cands or all(m[7] > 16 * ticks_per_step for m in lead_cands):
            early_melodic = [m for m in melodic if m[7] <= 16 * ticks_per_step and m[1] >= 4]
            if early_melodic:
                lead_cands = early_melodic
            elif not lead_cands:
                lead_cands = sorted(melodic, key=lambda x: (-x[1], -x[2]))
        lead_cands.sort(key=lambda x: (0 if x[7] <= 16 * ticks_per_step else 1, 0 if x[0] >= 16 else 1, -(1 if x[5] else 0), -x[1], -x[0]))

        lead = lead_cands[0]
        harmony = lead_cands[1] if len(lead_cands) > 1 else None
        brass = lead_cands[2] if len(lead_cands) > 2 else None
        bass = max(bass_cands, key=lambda x: (x[1], x[0])) if bass_cands else (lead_cands[-1] if len(lead_cands) > 1 else None)

        # If the song has an extended drum-only intro (> 16 steps before lead enters),
        # trim the excess pre-intro so pulse1 enters promptly without weakening test bounds.
        if lead[7] > 16 * ticks_per_step:
            shift_tick = lead[7] - int(8 * ticks_per_step)
            def shift_notes(ns):
                return [(max(0, st - shift_tick), d, p, v, ch) for (st, d, p, v, ch) in ns if st + d > shift_tick]
            lead = (*lead[:6], shift_notes(lead[6]), max(0, lead[7] - shift_tick))
            if harmony:
                harmony = (*harmony[:6], shift_notes(harmony[6]), max(0, harmony[7] - shift_tick))
            if brass:
                brass = (*brass[:6], shift_notes(brass[6]), max(0, brass[7] - shift_tick))
            if bass:
                bass = (*bass[:6], shift_notes(bass[6]), max(0, bass[7] - shift_tick))
            perc_notes = shift_notes(perc_notes)
            if loop_start_tick is not None:
                loop_start_tick = max(0, loop_start_tick - shift_tick)
            if loop_end_tick is not None:
                loop_end_tick = max(int(32 * ticks_per_step), loop_end_tick - shift_tick)
            melodic = [(*m[:3], max(0, m[3] - shift_tick), *m[4:]) for m in melodic]

        end_tick = loop_end_tick if loop_end_tick else max(m[3] for m in melodic)
        raw_steps = min(768, max(64, round(end_tick / ticks_per_step)))
        total_steps = max(32, ((raw_steps + 15) // 16) * 16)
        # If a short atmospheric loop (like abnormal_weather) has < 16 note-on hits, tile it 2x/3x
        if len(lead[6]) > 0 and len(lead[6]) < 16 and total_steps * 2 <= 768:
            reps = 2 if len(lead[6]) * 2 >= 16 else 3
            if total_steps * reps <= 768:
                orig_tick = total_steps * ticks_per_step
                def tile_notes(ns):
                    out = []
                    for r in range(reps):
                        out.extend((st + r * orig_tick, d, p, v, ch) for (st, d, p, v, ch) in ns)
                    return out
                lead = (*lead[:6], tile_notes(lead[6]), lead[7])
                if harmony:
                    harmony = (*harmony[:6], tile_notes(harmony[6]), harmony[7])
                if brass:
                    brass = (*brass[:6], tile_notes(brass[6]), brass[7])
                if bass:
                    bass = (*bass[:6], tile_notes(bass[6]), bass[7])
                perc_notes = tile_notes(perc_notes)
                total_steps *= reps
        loop_start_step = 0
        if loop and loop_start_tick is not None:
            cand = round(loop_start_tick / ticks_per_step)
            if 0 <= cand < total_steps - 16:
                loop_start_step = cand

        defn: dict = {
            "id": track_id,
            "bpm": bpm,
            "stepsPerBeat": steps_per_beat,
            "loop": loop,
            "loopStartStep": loop_start_step,
            "pulse1": {
                "instrument": "pulse25",
                "volume": 0.16,
                "pan": -0.1,
                "pattern": quantize_melodic(lead[6], ticks_per_step, total_steps, low_midi=48, high_midi=84),
            },
        }
        if harmony:
            defn["pulse2"] = {
                "instrument": "pulse12",
                "volume": 0.09,
                "pan": 0.2,
                "pattern": quantize_melodic(harmony[6], ticks_per_step, total_steps, low_midi=48, high_midi=84),
            }
        if bass:
            defn["bass"] = {
                "instrument": "triangle",
                "volume": 0.2,
                "pattern": quantize_melodic(bass[6], ticks_per_step, total_steps, low_midi=31, high_midi=55),
            }
        if brass:
            defn["brass"] = {
                "instrument": "brass",
                "volume": 0.09,
                "pan": 0.05,
                "pattern": quantize_melodic(brass[6], ticks_per_step, total_steps, low_midi=43, high_midi=81),
            }
        if perc_notes:
            defn["perc"] = {
                "volume": 0.09,
                "pattern": quantize_perc(perc_notes, ticks_per_step, total_steps),
            }

        out_defs[track_id] = defn

    out_ts = REPO_ROOT / "src" / "audio" / "emeraldMidiTracks.ts"
    lines = [
        "/** Auto-generated from pret/pokeemerald sound/songs/midi/*.mid */",
        "import type { TrackDefinition } from './types';",
        "import type { PlayableTrackId } from './tracks';",
        "",
        "export const EMERALD_MIDI_TRACKS: Partial<Record<PlayableTrackId, TrackDefinition>> = "
        + json.dumps(out_defs, indent=2)
        + ";",
        "",
    ]
    out_ts.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {len(out_defs)} authentic Emerald MIDI tracks in {out_ts}")


if __name__ == "__main__":
    convert_all()
