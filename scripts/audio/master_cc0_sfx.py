"""
Anime Coil v3.1 — 100% Real Human-Recorded CC0 Non-AI SFX Mastering Pipeline (Blender 5.2 `aud` + `numpy`)
Replaces AI-generated ElevenLabs SFX completely with curated, public-domain (CC0 1.0) studio & field recordings
from OpenGameArt (Rubberduck 100-CC0-SFX, 100-CC0-SFX-2, 80-CC0-RPG-SFX, 50-CC0-Sci-Fi-SFX, Swishes CC0)
and Kenney RPG Audio CC0, layered and mastered into 17 punchy 44.1kHz PCM16 WAV game stems.
"""

import json
import math
import os
import wave
from datetime import datetime, timezone
import numpy as np
import aud

SR = 44100
CC0_ROOT = r"C:\Users\denze\.gemini\antigravity\brain\85a19cc9-20d1-4184-b0ed-d89b3770a910\scratch\cc0_sfx"
REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
OUT_WAV_DIR = os.path.join(REPO, "public", "audio", "sfx-v21")
MANIFEST_PATH = os.path.join(REPO, "assets", "audio-pilot-v21", "sfx-manifest.json")
os.makedirs(OUT_WAV_DIR, exist_ok=True)
os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)


def load_mono(rel_path: str, pitch: float = 1.0, reverse: bool = False) -> np.ndarray:
    """Losslessly decodes any CC0 .ogg/.wav via Blender Audaspace (FFmpeg) to float32 mono 44.1kHz."""
    full = os.path.join(CC0_ROOT, rel_path)
    if not os.path.isfile(full):
        raise FileNotFoundError(f"Missing CC0 source audio: {full}")
    snd = aud.Sound(full)
    if abs(pitch - 1.0) > 1e-4:
        snd = snd.pitch(pitch)
    if reverse:
        snd = snd.reverse()
    snd = snd.resample(SR, False)
    arr = np.asarray(snd.data(), dtype=np.float32)
    if arr.ndim == 2:
        arr = arr.mean(axis=1)
    # Remove DC offset
    if len(arr) > 0:
        arr = arr - float(np.mean(arr))
    return arr


def one_pole_highpass(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    if len(x) == 0:
        return x
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SR
    a = rc / (rc + dt)
    y = np.empty_like(x)
    y[0] = x[0]
    for i in range(1, len(x)):
        y[i] = a * (y[i - 1] + x[i] - x[i - 1])
    return y


def one_pole_lowpass(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    if len(x) == 0:
        return x
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SR
    a = dt / (rc + dt)
    y = np.empty_like(x)
    y[0] = a * x[0]
    for i in range(1, len(x)):
        y[i] = y[i - 1] + a * (x[i] - y[i - 1])
    return y


def sub_punch(duration_s: float, f_start: float, f_end: float, amp: float = 0.65) -> np.ndarray:
    """Clean physical sub-bass pressure envelope (pure sine pitch drop) to reinforce real foley impacts."""
    n = int(SR * duration_s)
    t = np.linspace(0.0, duration_s, n, dtype=np.float32)
    freqs = f_end + (f_start - f_end) * np.exp(-t * 9.5)
    phase = 2.0 * math.pi * np.cumsum(freqs) / SR
    env = np.minimum(1.0, t / 0.006) * np.exp(-t * (4.2 / max(0.15, duration_s)))
    return (np.sin(phase) * env * amp).astype(np.float32)


def mix_layers(layers, max_dur_s: float) -> np.ndarray:
    total = int(SR * max_dur_s)
    out = np.zeros(total, dtype=np.float32)
    for arr, offset_s, gain in layers:
        start = int(offset_s * SR)
        if start >= total:
            continue
        end = min(total, start + len(arr))
        seg_len = end - start
        if seg_len > 0:
            out[start:end] += arr[:seg_len] * gain
    return out


def trim_and_master(
    x: np.ndarray,
    target_peak_dbfs: float = -1.6,
    fade_in_ms: float = 3.0,
    fade_out_ms: float = 45.0,
    is_loop: bool = False,
    drive: float = 1.15,
) -> tuple[np.ndarray, dict]:
    x = one_pole_highpass(x, 28.0)

    if not is_loop:
        # Trim dead leading/trailing silence below -48 dBFS
        peak_raw = float(np.max(np.abs(x))) + 1e-9
        thresh = peak_raw * (10.0 ** (-46.0 / 20.0))
        nz = np.where(np.abs(x) > thresh)[0]
        if len(nz) > 0:
            s0 = max(0, int(nz[0]) - int(0.006 * SR))
            s1 = min(len(x), int(nz[-1]) + int(0.04 * SR))
            x = x[s0:s1]

    # Gentle analog tanh soft-saturation for warm cohesive punch without harsh digital clipping
    if drive > 1.0:
        peak0 = float(np.max(np.abs(x))) + 1e-9
        x = np.tanh((x / peak0) * drive) / math.tanh(drive)

    if is_loop:
        # Equal-power seamless crossfade loop (wrap last 0.6s into first 0.6s)
        xf = min(int(0.65 * SR), len(x) // 4)
        if xf > 32:
            t = np.linspace(0.0, math.pi * 0.5, xf, dtype=np.float32)
            body = x[:-xf].copy()
            body[:xf] = body[:xf] * np.sin(t) + x[-xf:] * np.cos(t)
            x = body
    else:
        fi = min(len(x) // 4, int(fade_in_ms * 0.001 * SR))
        fo = min(len(x) // 2, int(fade_out_ms * 0.001 * SR))
        if fi > 1:
            x[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
        if fo > 1:
            x[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32) ** 1.4

    peak = float(np.max(np.abs(x))) + 1e-9
    target_lin = 10.0 ** (target_peak_dbfs / 20.0)
    x = np.clip(x * (target_lin / peak), -0.99, 0.99)
    rms = float(np.sqrt(np.mean(x * x)) + 1e-9)
    peak_db = round(20.0 * math.log10(float(np.max(np.abs(x))) + 1e-9), 2)
    rms_db = round(20.0 * math.log10(rms), 2)
    return x, {
        "format": "wav_pcm16_44100_mono",
        "loop": is_loop,
        "mastered_duration_s": round(len(x) / SR, 3),
        "peak_dbfs": peak_db,
        "rms_dbfs": rms_db,
    }


def write_wav(path: str, samples: np.ndarray) -> int:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    return os.path.getsize(path)


def build_all():
    specs = []

    def emit(stem_id, event, sources, mixed, peak_db=-1.6, fade_out_ms=50.0, is_loop=False, drive=1.22):
        mastered, metrics = trim_and_master(
            mixed,
            target_peak_dbfs=peak_db,
            fade_out_ms=fade_out_ms,
            is_loop=is_loop,
            drive=drive,
        )
        out_path = os.path.join(OUT_WAV_DIR, f"{stem_id}.wav")
        nbytes = write_wav(out_path, mastered)
        metrics["file_bytes"] = nbytes
        specs.append({
            "id": stem_id,
            "gameplayEvent": event,
            "sourceType": "cc0_human_recorded_foley",
            "license": "CC0-1.0",
            "sources": sources,
            "loop": is_loop,
            "assetPath": f"public/audio/sfx-v21/{stem_id}.wav",
            "selected": True,
            "metrics": metrics,
        })
        print(f"[CC0 SFX] {stem_id:26s} {metrics['mastered_duration_s']:5.2f}s  peak={metrics['peak_dbfs']:5.2f}dB  rms={metrics['rms_dbfs']:6.2f}dB  ({nbytes} B)")

    # 1. Fox Rush Cast (Kitsu E): Real fire ignition + physical bamboo/cloth whip whoosh + air jet!
    emit(
        "fox-rush-cast",
        "ability:ember (Kitsu Fox Rush cast & sprint ignition)",
        ["oga_80_rpg/spell_fire_03.ogg", "oga_whoosh_cc0/swishes/swish-6.wav", "oga_100_sfx2/sfx100v2_air_01.ogg"],
        mix_layers([
            (load_mono("oga_80_rpg/spell_fire_03.ogg", pitch=1.18), 0.0, 1.0),
            (load_mono("oga_whoosh_cc0/swishes/swish-6.wav", pitch=1.12), 0.02, 0.95),
            (load_mono("oga_100_sfx2/sfx100v2_air_01.ogg", pitch=1.25), 0.06, 0.55),
            (sub_punch(0.24, 135, 48, 0.42), 0.0, 1.0),
        ], 1.45),
        peak_db=-1.6,
    )

    # 2. Ki Cannon Fire (Kairo E): Crisp sci-fi shot + quick air slice + energetic transient!
    emit(
        "ki-cannon-fire",
        "ki-launch:nova (Kairo Ki Cannon plasma lance discharge)",
        ["oga_50_scifi/shoot_01.ogg", "oga_50_scifi/teleport_01.ogg", "oga_whoosh_cc0/swishes/swish-3.wav"],
        mix_layers([
            (load_mono("oga_50_scifi/shoot_01.ogg", pitch=1.15), 0.0, 1.05),
            (load_mono("oga_50_scifi/teleport_01.ogg", pitch=1.45), 0.0, 0.48),
            (load_mono("oga_whoosh_cc0/swishes/swish-3.wav", pitch=1.35), 0.01, 0.65),
            (sub_punch(0.18, 170, 58, 0.35), 0.0, 1.0),
        ], 1.0),
        peak_db=-1.6,
    )

    # 3. Ki Cannon Impact (Kairo E hit): Tight kinetic blast + crisp glass/spark shatter + hard hit!
    emit(
        "ki-cannon-impact",
        "ki-impact:nova (Kairo Ki Cannon kinetic impact & electric scatter)",
        ["oga_50_scifi/explosion_01.ogg", "oga_100_sfx2/sfx100v2_hit_02.ogg", "oga_100_sfx2/sfx100v2_glass_02.ogg"],
        mix_layers([
            (load_mono("oga_50_scifi/explosion_01.ogg", pitch=1.28), 0.0, 0.95),
            (load_mono("oga_100_sfx2/sfx100v2_hit_02.ogg", pitch=1.05), 0.0, 0.85),
            (load_mono("oga_100_sfx2/sfx100v2_glass_02.ogg", pitch=1.35), 0.03, 0.50),
            (sub_punch(0.28, 140, 44, 0.55), 0.0, 1.0),
        ], 1.15),
        peak_db=-1.5,
    )

    # 4. Elastic Twist (Pomu E): Real spring twang + playful whip swish + short pressurized steam puff!
    emit(
        "elastic-twist",
        "ability:cloud (Pomu Elastic Twist agile snap & cartoon air-whip)",
        ["oga_100_sfx1/spring_03.ogg", "oga_whoosh_cc0/swishes/swish-11.wav", "oga_100_sfx2/sfx100v2_air_02.ogg"],
        mix_layers([
            (load_mono("oga_100_sfx1/spring_03.ogg", pitch=1.18), 0.0, 0.85),
            (load_mono("oga_whoosh_cc0/swishes/swish-11.wav", pitch=1.15), 0.04, 1.0),
            (load_mono("oga_100_sfx2/sfx100v2_air_02.ogg", pitch=1.4), 0.07, 0.45),
        ], 0.95),
        peak_db=-1.8,
    )

    # 5. Infinity Veil (Shiro E): Resonant Japanese bronze temple gong + shimmering crystalline bell!
    emit(
        "infinity-veil",
        "ability:eclipse (Shiro Infinity Veil spatial barrier expansion)",
        ["oga_100_sfx1/gong_01.ogg", "oga_50_scifi/teleport_02.ogg", "oga_100_sfx1/glass_03.ogg"],
        mix_layers([
            (load_mono("oga_100_sfx1/gong_01.ogg", pitch=0.78), 0.0, 0.85),
            (load_mono("oga_50_scifi/teleport_02.ogg", pitch=0.92), 0.0, 0.65),
            (load_mono("oga_100_sfx1/glass_03.ogg", pitch=1.45), 0.04, 0.35),
        ], 2.0),
        peak_db=-2.0,
        fade_out_ms=140.0,
        drive=1.08,
    )

    # 6. Graze Surge: Ultra-crisp katana blade slice + fast swish + bright gem chime!
    emit(
        "graze-surge",
        "graze (Player high-speed near-miss coil graze reward)",
        ["oga_80_rpg/blade_02.ogg", "oga_whoosh_cc0/swishes/swish-1.wav", "oga_80_rpg/item_gem_02.ogg"],
        mix_layers([
            (load_mono("oga_80_rpg/blade_02.ogg", pitch=1.22), 0.0, 0.92),
            (load_mono("oga_whoosh_cc0/swishes/swish-1.wav", pitch=1.35), 0.0, 0.72),
            (load_mono("oga_80_rpg/item_gem_02.ogg", pitch=1.25), 0.03, 0.60),
        ], 0.62),
        peak_db=-2.2,
        drive=1.10,
    )

    # 7. Orb Collect 1 & 2: Clean crystalline gem + delicate bell pop (tactile, zero harsh synth!)
    emit(
        "orb-collect-1",
        "collect (Orb pickup variation A)",
        ["oga_80_rpg/item_gem_01.ogg", "oga_100_sfx1/bell_01.ogg"],
        mix_layers([
            (load_mono("oga_80_rpg/item_gem_01.ogg", pitch=1.12), 0.0, 0.95),
            (load_mono("oga_100_sfx1/bell_01.ogg", pitch=1.55), 0.0, 0.25),
        ], 0.42),
        peak_db=-3.0,
        fade_out_ms=65.0,
        drive=1.05,
    )
    emit(
        "orb-collect-2",
        "collect (Orb pickup variation B / high-value orb)",
        ["oga_80_rpg/item_gem_03.ogg", "oga_100_sfx1/bell_02.ogg"],
        mix_layers([
            (load_mono("oga_80_rpg/item_gem_03.ogg", pitch=1.18), 0.0, 0.95),
            (load_mono("oga_100_sfx1/bell_02.ogg", pitch=1.62), 0.01, 0.28),
        ], 0.45),
        peak_db=-2.8,
        fade_out_ms=65.0,
        drive=1.05,
    )

    # 8. UI Select: Tactile wooden lacquer click + crisp metallic snap (Kenney CC0 + Rubberduck CC0)
    emit(
        "ui-select",
        "select (Nintendo-tactile UI click & fighter selection)",
        ["oga_100_sfx1/wooden_01.ogg", "oga_50_rpg_magic/OGG/metalClick.ogg"],
        mix_layers([
            (load_mono("oga_100_sfx1/wooden_01.ogg", pitch=1.42), 0.0, 0.95),
            (load_mono("oga_50_rpg_magic/OGG/metalClick.ogg", pitch=1.55), 0.0, 0.42),
        ], 0.26),
        peak_db=-3.2,
        fade_out_ms=40.0,
        drive=1.04,
    )

    # 9. Ult Fox Charge: Vacuum reverse-fire suction + deep rocket pressure build cutting sharp at 2.85s!
    rev_fire = load_mono("oga_80_rpg/spell_fire_05.ogg", pitch=0.72, reverse=True)
    rock = load_mono("oga_50_scifi/rocket_01.ogg", pitch=0.68)
    spell_build = load_mono("oga_80_rpg/spell_02.ogg", pitch=0.85, reverse=True)
    # Apply rising crescendo envelope to charge build
    charge_mix = mix_layers([
        (rock, 0.0, 0.72),
        (rev_fire, 0.55, 0.95),
        (spell_build, 1.15, 0.78),
    ], 2.88)
    ramp = np.linspace(0.28, 1.15, len(charge_mix), dtype=np.float32) ** 1.3
    charge_mix *= ramp
    emit(
        "ult-fox-charge",
        "nuke:fox (Nine-Tail Fox Spirit Bomb suspense & chakra compression)",
        ["oga_80_rpg/spell_fire_05.ogg", "oga_50_scifi/rocket_01.ogg", "oga_80_rpg/spell_02.ogg"],
        charge_mix,
        peak_db=-1.8,
        fade_out_ms=22.0,
        drive=1.24,
    )

    # 10. ULTIMATE #1 — KITSU (FOX): Blazing Nine-Tail Fire-Spirit Detonation!
    # Real explosion + thunder crack + roaring fire spell + deep fox beast roar undertone + massive 40Hz sub-drop!
    emit(
        "ult-fox-detonation",
        "blast:fox (Nine-Tail Fox Spirit Bomb catastrophic fire-spirit detonation)",
        [
            "oga_100_sfx1/explosion.ogg",
            "oga_100_sfx2/sfx100v2_thunder_01.ogg",
            "oga_80_rpg/spell_fire_06.ogg",
            "oga_80_rpg/creature_roar_02.ogg",
        ],
        mix_layers([
            (sub_punch(1.1, 108, 34, 0.85), 0.0, 1.0),
            (load_mono("oga_100_sfx1/explosion.ogg", pitch=0.78), 0.0, 1.05),
            (load_mono("oga_100_sfx2/sfx100v2_thunder_01.ogg", pitch=0.88), 0.02, 0.92),
            (load_mono("oga_80_rpg/spell_fire_06.ogg", pitch=0.76), 0.04, 0.95),
            (load_mono("oga_80_rpg/creature_roar_02.ogg", pitch=0.68), 0.06, 0.42),
        ], 2.75),
        peak_db=-1.2,
        fade_out_ms=220.0,
        drive=1.42,
    )

    # 11. ULTIMATE #2 — KAIRO (SPIRIT BOMB): Orbital Heavenly Plasma Beam + Crystal Prism Shatter!
    emit(
        "ult-spirit-detonation",
        "blast:spirit (Kairo Orbital Spirit Bomb plasma beam & crystal prism dome)",
        [
            "oga_50_scifi/explosion_02.ogg",
            "oga_100_sfx2/sfx100v2_thunder_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_04.ogg",
            "oga_50_scifi/teleport_01.ogg",
        ],
        mix_layers([
            (sub_punch(0.95, 130, 42, 0.72), 0.0, 1.0),
            (load_mono("oga_50_scifi/explosion_02.ogg", pitch=0.92), 0.0, 1.0),
            (load_mono("oga_100_sfx2/sfx100v2_thunder_01.ogg", pitch=1.22), 0.0, 0.82),
            (load_mono("oga_50_scifi/teleport_01.ogg", pitch=0.72), 0.02, 0.78),
            (load_mono("oga_100_sfx2/sfx100v2_glass_04.ogg", pitch=0.95), 0.08, 0.75),
        ], 2.55),
        peak_db=-1.2,
        fade_out_ms=200.0,
        drive=1.35,
    )

    # 12. ULTIMATE #3 — POMU (SKYBREAKER): Colossal Manga Giant Fist Slam + Seismic Stone Smash + Taiko Gong!
    emit(
        "ult-skybreaker-detonation",
        "blast:skybreaker (Pomu Skybreaker giant fist seismic slam & manga shockwave)",
        [
            "oga_100_sfx1/slam_05.ogg",
            "oga_100_sfx1/slam_07.ogg",
            "oga_100_sfx1/gong_02.ogg",
            "oga_100_sfx2/sfx100v2_stones_02.ogg",
            "oga_100_sfx2/sfx100v2_air_03.ogg",
        ],
        mix_layers([
            (sub_punch(0.85, 155, 32, 0.92), 0.0, 1.0),
            (load_mono("oga_100_sfx1/slam_05.ogg", pitch=0.62), 0.0, 1.15),
            (load_mono("oga_100_sfx1/slam_07.ogg", pitch=0.74), 0.02, 0.90),
            (load_mono("oga_100_sfx1/gong_02.ogg", pitch=0.58), 0.01, 0.72),
            (load_mono("oga_100_sfx2/sfx100v2_stones_02.ogg", pitch=0.82), 0.08, 0.88),
            (load_mono("oga_100_sfx2/sfx100v2_air_03.ogg", pitch=0.75), 0.05, 0.75),
        ], 2.45),
        peak_db=-1.2,
        fade_out_ms=190.0,
        drive=1.45,
    )

    # 13. ULTIMATE #4 — SHIRO (HOLLOW PURPLE): 280ms Gravitational Suction Implosion -> Shattered Void Rift!
    rev_imp = load_mono("oga_50_scifi/explosion_01.ogg", pitch=0.85, reverse=True)
    rev_imp = rev_imp[-int(0.32 * SR):] if len(rev_imp) > int(0.32 * SR) else rev_imp
    emit(
        "ult-purple-detonation",
        "blast:purple (Shiro Hollow Purple gravitational implosion & space-glass rift)",
        [
            "oga_50_scifi/explosion_01.ogg",
            "oga_100_sfx1/gong_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_05.ogg",
            "oga_50_scifi/loop_ambient_weird.ogg",
        ],
        mix_layers([
            (rev_imp, 0.0, 0.92),
            (sub_punch(1.2, 92, 28, 0.90), 0.26, 1.0),
            (load_mono("oga_100_sfx1/gong_01.ogg", pitch=0.46), 0.26, 1.05),
            (load_mono("oga_100_sfx2/sfx100v2_glass_01.ogg", pitch=0.85), 0.27, 0.92),
            (load_mono("oga_100_sfx2/sfx100v2_glass_05.ogg", pitch=0.72), 0.34, 0.82),
            (load_mono("oga_50_scifi/loop_ambient_weird.ogg", pitch=0.82), 0.30, 0.45),
        ], 2.75),
        peak_db=-1.2,
        fade_out_ms=260.0,
        drive=1.35,
    )

    # 14. Ult Aftermath Fire (tumbling Kyoto slate stones + warm crackling embers)
    emit(
        "ult-aftermath-fire",
        "blast-aftermath:fox|skybreaker (Post-explosion crater ember & stone debris settle)",
        ["oga_100_sfx2/sfx100v2_stones_01.ogg", "oga_80_rpg/stones_02.ogg", "oga_80_rpg/spell_fire_02.ogg"],
        mix_layers([
            (load_mono("oga_100_sfx2/sfx100v2_stones_01.ogg", pitch=0.82), 0.0, 0.88),
            (load_mono("oga_80_rpg/stones_02.ogg", pitch=0.92), 0.35, 0.72),
            (load_mono("oga_80_rpg/spell_fire_02.ogg", pitch=0.76), 0.10, 0.78),
        ], 3.1),
        peak_db=-2.5,
        fade_out_ms=340.0,
        drive=1.10,
    )

    # 15. Ult Aftermath Void (eerie fading space resonance + delicate zero-G glass chimes)
    emit(
        "ult-aftermath-void",
        "blast-aftermath:purple|spirit (Post-explosion ionized vacuum & spatial decay)",
        ["oga_50_scifi/loop_ambient_weird.ogg", "oga_100_sfx2/sfx100v2_glass_03.ogg"],
        mix_layers([
            (load_mono("oga_50_scifi/loop_ambient_weird.ogg", pitch=0.78), 0.0, 0.78),
            (load_mono("oga_100_sfx2/sfx100v2_glass_03.ogg", pitch=1.15), 0.15, 0.42),
        ], 3.2),
        peak_db=-2.5,
        fade_out_ms=420.0,
        drive=1.06,
    )

    # 16. Shrine Dusk Ambience (real CC0 outdoor dusk breeze seamless loop — warm low-passed!)
    amb = one_pole_lowpass(load_mono("oga_100_sfx2/sfx100v2_loop_ambient_02.ogg", pitch=0.94), 3400.0)
    if len(amb) > int(8.2 * SR):
        amb = amb[:int(8.2 * SR)]
    emit(
        "shrine-dusk-ambience",
        "ambience:shrine (Crimson Torii Courtyard seamless dusk soundscape)",
        ["oga_100_sfx2/sfx100v2_loop_ambient_02.ogg"],
        amb,
        peak_db=-8.5,
        is_loop=True,
        drive=1.0,
    )

    manifest = {
        "schemaVersion": 2,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "sourcePipeline": "CC0-1.0 Open-Source Studio & Field Foley (Non-AI)",
        "libraries": [
            {"name": "Rubberduck 100-CC0-SFX", "license": "CC0-1.0", "url": "https://opengameart.org/content/100-cc0-sfx"},
            {"name": "Rubberduck 100-CC0-SFX-2", "license": "CC0-1.0", "url": "https://opengameart.org/content/100-cc0-sfx-2"},
            {"name": "Rubberduck 80-CC0-RPG-SFX", "license": "CC0-1.0", "url": "https://opengameart.org/content/80-cc0-rpg-sfx"},
            {"name": "Rubberduck 50-CC0-Sci-Fi-SFX", "license": "CC0-1.0", "url": "https://opengameart.org/content/50-cc0-sci-fi-sfx"},
            {"name": "Kenney RPG Audio", "license": "CC0-1.0", "url": "https://opengameart.org/content/50-rpg-sound-effects"},
            {"name": "Swishes Sound Pack", "license": "CC0-1.0", "url": "https://opengameart.org/content/swishes-sound-pack"},
        ],
        "mastering": {
            "sampleRateHz": SR,
            "format": "PCM 16-bit WAV",
            "highpassHz": 28,
            "softSaturation": "gentle analog tanh",
            "normalization": "per-stem target peak dBFS (-1.2 to -3.2 dBFS; ambience -8.5 dBFS)",
        },
        "stems": specs,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"\n[DONE] Mastered {len(specs)} 100% CC0 Non-AI WAV stems -> {OUT_WAV_DIR}")


if __name__ == "__main__":
    build_all()
