"""
Anime Coil v3.2 — Wide-Stereo Cinema-Grade 100% Real CC0 Non-AI SFX Mastering Pipeline
Uses curated public-domain (CC0 1.0) human-recorded studio & field foley from OpenGameArt
(Rubberduck 100-CC0-SFX, 100-CC0-SFX-2, 80-CC0-RPG-SFX, 50-CC0-Sci-Fi-SFX, Swishes CC0)
and Kenney RPG Audio CC0, layered in wide 44.1kHz stereo with multi-octave cinema sub-booms,
crisp transient cracks, broadband shockwaves, and stereo Schroeder stadium reverb tails.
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


def load_stereo(rel_path: str, pitch: float = 1.0, reverse: bool = False, pan: float = 0.0, width: float = 0.25) -> np.ndarray:
    """Losslessly decodes any CC0 .ogg/.wav via Blender Audaspace to float32 stereo (N, 2) 44.1kHz."""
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
    if arr.ndim == 1 or arr.shape[1] == 1:
        mono = arr.reshape(-1)
        if len(mono) > 0:
            mono = mono - float(np.mean(mono))
        # Subtle Haas micro-decorrelation for organic stereo width without phase cancellation
        delay = max(1, int(width * 0.011 * SR))
        right = np.zeros_like(mono)
        if delay < len(mono):
            right[delay:] = mono[:-delay]
        else:
            right[:] = mono
        st = np.stack([mono, right * 0.96 + mono * 0.04], axis=1)
    else:
        st = arr[:, :2].copy()
        st[:, 0] -= float(np.mean(st[:, 0]))
        st[:, 1] -= float(np.mean(st[:, 1]))
    # Equal-power pan (-1..+1)
    ang = (pan * 0.5 + 0.5) * math.pi * 0.5
    st[:, 0] *= math.cos(ang) * 1.4142
    st[:, 1] *= math.sin(ang) * 1.4142
    return st


def one_pole_highpass_st(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    if len(x) == 0:
        return x
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SR
    a = rc / (rc + dt)
    out = np.empty_like(x)
    for ch in range(2):
        s = x[:, ch]
        y = np.empty_like(s)
        y[0] = s[0]
        for i in range(1, len(s)):
            y[i] = a * (y[i - 1] + s[i] - s[i - 1])
        out[:, ch] = y
    return out


def one_pole_lowpass_st(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    if len(x) == 0:
        return x
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SR
    a = dt / (rc + dt)
    out = np.empty_like(x)
    for ch in range(2):
        s = x[:, ch]
        y = np.empty_like(s)
        y[0] = a * s[0]
        for i in range(1, len(s)):
            y[i] = y[i - 1] + a * (s[i] - y[i - 1])
        out[:, ch] = y
    return out


def cinema_sub_boom(duration_s: float, f_start: float = 128.0, f_end: float = 31.0, amp: float = 0.90) -> np.ndarray:
    """Multi-octave cinema sub-bass chest-thump (fundamental + 2nd harmonic warmth + punch transient)."""
    n = int(SR * duration_s)
    t = np.linspace(0.0, duration_s, n, dtype=np.float32)
    freqs = f_end + (f_start - f_end) * np.exp(-t * 7.8)
    phase = 2.0 * math.pi * np.cumsum(freqs) / SR
    env = np.minimum(1.0, t / 0.004) * np.exp(-t * (2.6 / max(0.25, duration_s)))
    # Fundamental sub + rich 2nd harmonic + gentle 3rd harmonic punch so laptop speakers feel it too!
    wave_sig = (
        np.sin(phase) * 0.68
        + np.sin(phase * 2.0 + 0.3) * 0.24 * np.exp(-t * 3.8)
        + np.sin(phase * 3.0) * 0.08 * np.exp(-t * 8.0)
    ) * env * amp
    return np.stack([wave_sig, wave_sig], axis=1).astype(np.float32)


def transient_crack(duration_s: float = 0.14, bright_hz: float = 4200.0, amp: float = 0.72, seed: int = 11) -> np.ndarray:
    """Razor-sharp supersonic whip/detonation transient snap for explosive anime impact."""
    rng = np.random.default_rng(seed)
    n = int(SR * duration_s)
    t = np.linspace(0.0, duration_s, n, dtype=np.float32)
    noise = rng.standard_normal((n, 2)).astype(np.float32)
    env = np.minimum(1.0, t / 0.0015) * np.exp(-t * (24.0 / max(0.06, duration_s)))
    sig = one_pole_lowpass_st(noise, bright_hz) * env[:, None] * amp
    return sig.astype(np.float32)


def pressure_roar(duration_s: float = 2.4, f_start: float = 1600.0, f_end: float = 180.0, amp: float = 0.45, seed: int = 33) -> np.ndarray:
    """Wide-stereo turbulent shockwave rumble tail (adds huge cinematic scale after explosions)."""
    rng = np.random.default_rng(seed)
    n = int(SR * duration_s)
    t = np.linspace(0.0, duration_s, n, dtype=np.float32)
    raw = rng.standard_normal((n, 2)).astype(np.float32)
    lo = one_pole_lowpass_st(raw, f_end)
    hi = one_pole_lowpass_st(raw, f_start)
    blend = np.exp(-t * 2.6)[:, None]
    env = np.minimum(1.0, t / 0.015) * np.exp(-t * (1.85 / max(0.4, duration_s)))
    return ((hi * blend + lo * (1.0 - blend)) * env[:, None] * amp).astype(np.float32)


def stereo_stadium_reverb(x: np.ndarray, wet: float = 0.28, decay: float = 0.56) -> np.ndarray:
    """Fast vectorized multi-tap stereo Schroeder comb-delay network for huge cinema arena space."""
    if wet <= 0.001 or len(x) == 0:
        return x
    n = len(x)
    tail = int(0.85 * SR)
    pad = np.zeros((n + tail, 2), dtype=np.float32)
    pad[:n] = x
    rev = np.zeros_like(pad)
    # Prime-spaced stereo reflection taps (L and R offset for wide 3D immersion)
    taps_l = [(0.029, 0.62), (0.067, 0.50), (0.127, 0.42), (0.211, 0.34), (0.331, 0.25), (0.487, 0.17), (0.673, 0.11)]
    taps_r = [(0.037, 0.62), (0.079, 0.50), (0.149, 0.42), (0.239, 0.34), (0.367, 0.25), (0.523, 0.17), (0.719, 0.11)]
    for d_s, g in taps_l:
        d = int(d_s * SR)
        if d < len(pad):
            rev[d:, 0] += pad[:-d, 0] * (g * decay) + pad[:-d, 1] * (g * decay * 0.35)
    for d_s, g in taps_r:
        d = int(d_s * SR)
        if d < len(pad):
            rev[d:, 1] += pad[:-d, 1] * (g * decay) + pad[:-d, 0] * (g * decay * 0.35)
    rev = one_pole_lowpass_st(rev, 3600.0)
    return pad * (1.0 - wet * 0.22) + rev * wet


def mix_layers(layers, max_dur_s: float) -> np.ndarray:
    total = int(SR * max_dur_s)
    out = np.zeros((total, 2), dtype=np.float32)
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
    target_peak_dbfs: float = -1.0,
    fade_in_ms: float = 2.0,
    fade_out_ms: float = 65.0,
    is_loop: bool = False,
    drive: float = 1.25,
    reverb_wet: float = 0.0,
    reverb_decay: float = 0.55,
) -> tuple[np.ndarray, dict]:
    if reverb_wet > 0.001 and not is_loop:
        x = stereo_stadium_reverb(x, wet=reverb_wet, decay=reverb_decay)
    x = one_pole_highpass_st(x, 26.0)

    if not is_loop:
        mono_env = np.max(np.abs(x), axis=1)
        peak_raw = float(np.max(mono_env)) + 1e-9
        thresh = peak_raw * (10.0 ** (-48.0 / 20.0))
        nz = np.where(mono_env > thresh)[0]
        if len(nz) > 0:
            s0 = max(0, int(nz[0]) - int(0.004 * SR))
            s1 = min(len(x), int(nz[-1]) + int(0.06 * SR))
            x = x[s0:s1]

    if drive > 1.0:
        peak0 = float(np.max(np.abs(x))) + 1e-9
        x = np.tanh((x / peak0) * drive) / math.tanh(drive)

    if is_loop:
        xf = min(int(0.65 * SR), len(x) // 4)
        if xf > 32:
            t = np.linspace(0.0, math.pi * 0.5, xf, dtype=np.float32)[:, None]
            body = x[:-xf].copy()
            body[:xf] = body[:xf] * np.sin(t) + x[-xf:] * np.cos(t)
            x = body
    else:
        fi = min(len(x) // 4, int(fade_in_ms * 0.001 * SR))
        fo = min(len(x) // 2, int(fade_out_ms * 0.001 * SR))
        if fi > 1:
            x[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
        if fo > 1:
            x[-fo:] *= (np.linspace(1.0, 0.0, fo, dtype=np.float32) ** 1.35)[:, None]

    peak = float(np.max(np.abs(x))) + 1e-9
    target_lin = 10.0 ** (target_peak_dbfs / 20.0)
    x = np.clip(x * (target_lin / peak), -0.99, 0.99)
    rms = float(np.sqrt(np.mean(x * x)) + 1e-9)
    peak_db = round(20.0 * math.log10(float(np.max(np.abs(x))) + 1e-9), 2)
    rms_db = round(20.0 * math.log10(rms), 2)
    return x, {
        "format": "wav_pcm16_44100_stereo",
        "channels": 2,
        "loop": is_loop,
        "mastered_duration_s": round(len(x) / SR, 3),
        "peak_dbfs": peak_db,
        "rms_dbfs": rms_db,
    }


def write_wav_stereo(path: str, samples: np.ndarray) -> int:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    return os.path.getsize(path)


def build_all():
    specs = []

    def emit(
        stem_id,
        event,
        sources,
        mixed,
        peak_db=-1.0,
        fade_out_ms=70.0,
        is_loop=False,
        drive=1.28,
        reverb_wet=0.14,
        reverb_decay=0.52,
    ):
        mastered, metrics = trim_and_master(
            mixed,
            target_peak_dbfs=peak_db,
            fade_out_ms=fade_out_ms,
            is_loop=is_loop,
            drive=drive,
            reverb_wet=reverb_wet,
            reverb_decay=reverb_decay,
        )
        out_path = os.path.join(OUT_WAV_DIR, f"{stem_id}.wav")
        nbytes = write_wav_stereo(out_path, mastered)
        metrics["file_bytes"] = nbytes
        specs.append({
            "id": stem_id,
            "gameplayEvent": event,
            "sourceType": "cc0_human_recorded_foley_wide_stereo",
            "license": "CC0-1.0",
            "sources": sources,
            "loop": is_loop,
            "assetPath": f"public/audio/sfx-v21/{stem_id}.wav",
            "selected": True,
            "metrics": metrics,
        })
        print(f"[CC0 STEREO] {stem_id:26s} {metrics['mastered_duration_s']:5.2f}s  peak={metrics['peak_dbfs']:5.2f}dB  rms={metrics['rms_dbfs']:6.2f}dB  ({nbytes} B)")

    # 1. Fox Rush Cast (Kitsu E): Punchy fireburst ignition + twin stereo whip whooshes + tight sub-thump!
    emit(
        "fox-rush-cast",
        "ability:ember (Kitsu Fox Rush cast & sprint ignition)",
        ["oga_80_rpg/spell_fire_03.ogg", "oga_whoosh_cc0/swishes/swish-6.wav", "oga_whoosh_cc0/swishes/swish-9.wav", "oga_100_sfx2/sfx100v2_air_01.ogg"],
        mix_layers([
            (transient_crack(0.08, 4800, 0.55, seed=1), 0.0, 1.0),
            (cinema_sub_boom(0.32, 150, 44, 0.62), 0.0, 1.0),
            (load_stereo("oga_80_rpg/spell_fire_03.ogg", pitch=1.15, pan=-0.12, width=0.55), 0.0, 1.15),
            (load_stereo("oga_whoosh_cc0/swishes/swish-6.wav", pitch=1.12, pan=-0.35, width=0.45), 0.015, 1.05),
            (load_stereo("oga_whoosh_cc0/swishes/swish-9.wav", pitch=1.22, pan=0.35, width=0.45), 0.035, 0.85),
            (load_stereo("oga_100_sfx2/sfx100v2_air_01.ogg", pitch=1.25, pan=0.0, width=0.65), 0.06, 0.60),
        ], 1.55),
        peak_db=-1.0,
        drive=1.35,
        reverb_wet=0.18,
    )

    # 2. Ki Cannon Fire (Kairo E): Crisp plasma railgun snap + supersonic lance slice!
    emit(
        "ki-cannon-fire",
        "ki-launch:nova (Kairo Ki Cannon plasma lance discharge)",
        ["oga_50_scifi/shoot_01.ogg", "oga_50_scifi/teleport_01.ogg", "oga_whoosh_cc0/swishes/swish-3.wav"],
        mix_layers([
            (transient_crack(0.07, 6500, 0.68, seed=2), 0.0, 1.0),
            (cinema_sub_boom(0.24, 185, 56, 0.55), 0.0, 1.0),
            (load_stereo("oga_50_scifi/shoot_01.ogg", pitch=1.12, pan=-0.15, width=0.5), 0.0, 1.15),
            (load_stereo("oga_50_scifi/teleport_01.ogg", pitch=1.42, pan=0.22, width=0.6), 0.0, 0.58),
            (load_stereo("oga_whoosh_cc0/swishes/swish-3.wav", pitch=1.32, pan=0.0, width=0.5), 0.01, 0.78),
        ], 1.10),
        peak_db=-1.0,
        drive=1.35,
        reverb_wet=0.16,
    )

    # 3. Ki Cannon Impact (Kairo E hit): Heavy kinetic slam + wide glass/electric shatter!
    emit(
        "ki-cannon-impact",
        "ki-impact:nova (Kairo Ki Cannon kinetic impact & electric scatter)",
        ["oga_50_scifi/explosion_01.ogg", "oga_100_sfx2/sfx100v2_hit_02.ogg", "oga_100_sfx2/sfx100v2_glass_02.ogg"],
        mix_layers([
            (transient_crack(0.09, 5500, 0.72, seed=3), 0.0, 1.0),
            (cinema_sub_boom(0.42, 148, 38, 0.78), 0.0, 1.0),
            (load_stereo("oga_50_scifi/explosion_01.ogg", pitch=1.22, pan=-0.18, width=0.55), 0.0, 1.10),
            (load_stereo("oga_100_sfx2/sfx100v2_hit_02.ogg", pitch=0.98, pan=0.15, width=0.45), 0.0, 1.05),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_02.ogg", pitch=1.30, pan=0.35, width=0.75), 0.025, 0.65),
        ], 1.35),
        peak_db=-0.9,
        drive=1.42,
        reverb_wet=0.22,
    )

    # 4. Elastic Twist (Pomu E): Bouncy anime spring twang + stereo double whip + steam pop!
    emit(
        "elastic-twist",
        "ability:cloud (Pomu Elastic Twist agile snap & cartoon air-whip)",
        ["oga_100_sfx1/spring_03.ogg", "oga_whoosh_cc0/swishes/swish-11.wav", "oga_100_sfx2/sfx100v2_air_02.ogg"],
        mix_layers([
            (load_stereo("oga_100_sfx1/spring_03.ogg", pitch=1.18, pan=-0.2, width=0.4), 0.0, 0.95),
            (load_stereo("oga_whoosh_cc0/swishes/swish-11.wav", pitch=1.14, pan=0.25, width=0.55), 0.035, 1.15),
            (load_stereo("oga_100_sfx2/sfx100v2_air_02.ogg", pitch=1.38, pan=-0.15, width=0.6), 0.06, 0.55),
            (cinema_sub_boom(0.18, 165, 62, 0.42), 0.02, 1.0),
        ], 1.05),
        peak_db=-1.2,
        drive=1.22,
        reverb_wet=0.14,
    )

    # 5. Infinity Veil (Shiro E): Resonant Kyoto temple bronze gong + shimmering spatial glass halo!
    emit(
        "infinity-veil",
        "ability:eclipse (Shiro Infinity Veil spatial barrier expansion)",
        ["oga_100_sfx1/gong_01.ogg", "oga_50_scifi/teleport_02.ogg", "oga_100_sfx1/glass_03.ogg"],
        mix_layers([
            (cinema_sub_boom(0.65, 92, 42, 0.52), 0.0, 1.0),
            (load_stereo("oga_100_sfx1/gong_01.ogg", pitch=0.76, pan=-0.18, width=0.7), 0.0, 1.05),
            (load_stereo("oga_50_scifi/teleport_02.ogg", pitch=0.90, pan=0.22, width=0.8), 0.0, 0.78),
            (load_stereo("oga_100_sfx1/glass_03.ogg", pitch=1.42, pan=0.35, width=0.7), 0.04, 0.45),
        ], 2.2),
        peak_db=-1.4,
        fade_out_ms=180.0,
        drive=1.15,
        reverb_wet=0.28,
    )

    # 6. Graze Surge: Ultra-crisp katana draw slash + stereo swish + crystalline spark!
    emit(
        "graze-surge",
        "graze (Player high-speed near-miss coil graze reward)",
        ["oga_80_rpg/blade_02.ogg", "oga_whoosh_cc0/swishes/swish-1.wav", "oga_80_rpg/item_gem_02.ogg"],
        mix_layers([
            (load_stereo("oga_80_rpg/blade_02.ogg", pitch=1.22, pan=-0.22, width=0.45), 0.0, 1.05),
            (load_stereo("oga_whoosh_cc0/swishes/swish-1.wav", pitch=1.36, pan=0.22, width=0.45), 0.0, 0.85),
            (load_stereo("oga_80_rpg/item_gem_02.ogg", pitch=1.25, pan=0.0, width=0.55), 0.025, 0.72),
        ], 0.68),
        peak_db=-1.6,
        drive=1.14,
        reverb_wet=0.14,
    )

    # 7. Orb Collect 1 & 2: Clean sparkly stereo crystal chime!
    emit(
        "orb-collect-1",
        "collect (Orb pickup variation A)",
        ["oga_80_rpg/item_gem_01.ogg", "oga_100_sfx1/bell_01.ogg"],
        mix_layers([
            (load_stereo("oga_80_rpg/item_gem_01.ogg", pitch=1.12, pan=-0.12, width=0.45), 0.0, 1.0),
            (load_stereo("oga_100_sfx1/bell_01.ogg", pitch=1.55, pan=0.18, width=0.5), 0.0, 0.30),
        ], 0.46),
        peak_db=-2.8,
        fade_out_ms=75.0,
        drive=1.06,
        reverb_wet=0.10,
    )
    emit(
        "orb-collect-2",
        "collect (Orb pickup variation B / high-value orb)",
        ["oga_80_rpg/item_gem_03.ogg", "oga_100_sfx1/bell_02.ogg"],
        mix_layers([
            (load_stereo("oga_80_rpg/item_gem_03.ogg", pitch=1.18, pan=0.12, width=0.45), 0.0, 1.0),
            (load_stereo("oga_100_sfx1/bell_02.ogg", pitch=1.62, pan=-0.18, width=0.5), 0.01, 0.32),
        ], 0.50),
        peak_db=-2.6,
        fade_out_ms=75.0,
        drive=1.06,
        reverb_wet=0.10,
    )

    # 8. UI Select: Tactile Japanese wooden lacquer click + crisp metal snap!
    emit(
        "ui-select",
        "select (Nintendo-tactile UI click & fighter selection)",
        ["oga_100_sfx1/wooden_01.ogg", "oga_50_rpg_magic/OGG/metalClick.ogg"],
        mix_layers([
            (load_stereo("oga_100_sfx1/wooden_01.ogg", pitch=1.42, pan=-0.08, width=0.3), 0.0, 1.0),
            (load_stereo("oga_50_rpg_magic/OGG/metalClick.ogg", pitch=1.55, pan=0.08, width=0.3), 0.0, 0.46),
        ], 0.28),
        peak_db=-3.0,
        fade_out_ms=40.0,
        drive=1.05,
        reverb_wet=0.06,
    )

    # 9. Ult Fox Charge: Rising wide-stereo reverse-fire suction + deep pressure vortex cutting dead at 2.86s!
    rev_fire_l = load_stereo("oga_80_rpg/spell_fire_05.ogg", pitch=0.70, reverse=True, pan=-0.28, width=0.7)
    rev_fire_r = load_stereo("oga_80_rpg/spell_fire_06.ogg", pitch=0.76, reverse=True, pan=0.28, width=0.7)
    rock = load_stereo("oga_50_scifi/rocket_01.ogg", pitch=0.64, pan=0.0, width=0.85)
    spell_build = load_stereo("oga_80_rpg/spell_02.ogg", pitch=0.82, reverse=True, pan=0.0, width=0.75)
    charge_mix = mix_layers([
        (rock, 0.0, 0.85),
        (rev_fire_l, 0.45, 1.05),
        (rev_fire_r, 0.62, 0.95),
        (spell_build, 1.05, 0.88),
    ], 2.88)
    ramp = (np.linspace(0.24, 1.25, len(charge_mix), dtype=np.float32) ** 1.35)[:, None]
    charge_mix *= ramp
    emit(
        "ult-fox-charge",
        "nuke:fox (Nine-Tail Fox Spirit Bomb suspense & chakra compression)",
        ["oga_80_rpg/spell_fire_05.ogg", "oga_80_rpg/spell_fire_06.ogg", "oga_50_scifi/rocket_01.ogg", "oga_80_rpg/spell_02.ogg"],
        charge_mix,
        peak_db=-1.2,
        fade_out_ms=18.0,
        drive=1.32,
        reverb_wet=0.18,
    )

    # =========================================================================
    # ALL 4 CINEMA-GRADE WIDE-STEREO ULTIMATE DETONATIONS (3.2s - 3.7s!)
    # =========================================================================

    # 10. ULTIMATE #1 — KITSU (FOX): Cataclysmic Nine-Tail Fire-Spirit Detonation!
    # Twin supersonic shock-cracks + earth-shaking 32Hz sub-boom + twin stereo explosions +
    # thunderbolt + roaring inferno + deep mythic beast roar + huge arena stadium shock tail!
    emit(
        "ult-fox-detonation",
        "blast:fox (Nine-Tail Fox Spirit Bomb catastrophic wide-stereo inferno)",
        [
            "oga_100_sfx1/explosion.ogg",
            "oga_50_scifi/explosion_02.ogg",
            "oga_100_sfx2/sfx100v2_thunder_01.ogg",
            "oga_80_rpg/spell_fire_06.ogg",
            "oga_80_rpg/creature_roar_02.ogg",
        ],
        mix_layers([
            (transient_crack(0.14, 5800, 0.95, seed=10), 0.0, 1.0),
            (cinema_sub_boom(1.85, 118, 30, 1.08), 0.0, 1.0),
            (cinema_sub_boom(1.40, 86, 28, 0.72), 0.16, 1.0),
            (load_stereo("oga_100_sfx1/explosion.ogg", pitch=0.72, pan=-0.30, width=0.8), 0.0, 1.25),
            (load_stereo("oga_50_scifi/explosion_02.ogg", pitch=0.66, pan=0.30, width=0.8), 0.025, 1.15),
            (load_stereo("oga_100_sfx2/sfx100v2_thunder_01.ogg", pitch=0.82, pan=-0.22, width=0.9), 0.015, 1.12),
            (load_stereo("oga_80_rpg/spell_fire_06.ogg", pitch=0.70, pan=0.25, width=0.85), 0.03, 1.18),
            (load_stereo("oga_80_rpg/creature_roar_02.ogg", pitch=0.62, pan=0.0, width=0.75), 0.07, 0.52),
            (pressure_roar(2.8, 2200, 140, 0.62, seed=101), 0.04, 1.0),
        ], 3.35),
        peak_db=-0.6,
        fade_out_ms=320.0,
        drive=1.62,
        reverb_wet=0.32,
        reverb_decay=0.66,
    )

    # 11. ULTIMATE #2 — KAIRO (SPIRIT BOMB): Orbital Heavenly Plasma Beam + Crystal Prism Shatter!
    emit(
        "ult-spirit-detonation",
        "blast:spirit (Kairo Orbital Spirit Bomb heavenly plasma beam & prism dome)",
        [
            "oga_50_scifi/explosion_02.ogg",
            "oga_100_sfx2/sfx100v2_thunder_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_04.ogg",
            "oga_100_sfx2/sfx100v2_glass_02.ogg",
            "oga_50_scifi/teleport_01.ogg",
        ],
        mix_layers([
            (transient_crack(0.12, 7800, 0.92, seed=20), 0.0, 1.0),
            (cinema_sub_boom(1.65, 148, 34, 0.98), 0.0, 1.0),
            (load_stereo("oga_50_scifi/explosion_02.ogg", pitch=0.86, pan=-0.24, width=0.85), 0.0, 1.22),
            (load_stereo("oga_100_sfx2/sfx100v2_thunder_01.ogg", pitch=1.18, pan=0.28, width=0.9), 0.0, 1.10),
            (load_stereo("oga_50_scifi/teleport_01.ogg", pitch=0.68, pan=0.0, width=0.8), 0.02, 0.95),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_04.ogg", pitch=0.92, pan=-0.38, width=0.85), 0.06, 0.95),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_02.ogg", pitch=1.12, pan=0.38, width=0.85), 0.14, 0.82),
            (pressure_roar(2.6, 3600, 240, 0.55, seed=102), 0.03, 1.0),
        ], 3.25),
        peak_db=-0.6,
        fade_out_ms=300.0,
        drive=1.55,
        reverb_wet=0.34,
        reverb_decay=0.68,
    )

    # 12. ULTIMATE #3 — POMU (SKYBREAKER): Colossal Manga Giant Fist Seismic Slam + Taiko Gong + Earth Smash!
    emit(
        "ult-skybreaker-detonation",
        "blast:skybreaker (Pomu Skybreaker giant fist seismic slam & manga shockwave)",
        [
            "oga_100_sfx1/slam_05.ogg",
            "oga_100_sfx1/slam_07.ogg",
            "oga_100_sfx1/gong_02.ogg",
            "oga_100_sfx2/sfx100v2_stones_02.ogg",
            "oga_100_sfx2/sfx100v2_air_03.ogg",
            "oga_100_sfx1/explosion.ogg",
        ],
        mix_layers([
            (transient_crack(0.11, 5200, 0.98, seed=30), 0.0, 1.0),
            (cinema_sub_boom(1.55, 168, 28, 1.15), 0.0, 1.0),
            (load_stereo("oga_100_sfx1/slam_05.ogg", pitch=0.58, pan=-0.22, width=0.75), 0.0, 1.38),
            (load_stereo("oga_100_sfx1/slam_07.ogg", pitch=0.68, pan=0.22, width=0.75), 0.02, 1.18),
            (load_stereo("oga_100_sfx1/explosion.ogg", pitch=0.84, pan=0.0, width=0.85), 0.01, 0.85),
            (load_stereo("oga_100_sfx1/gong_02.ogg", pitch=0.54, pan=0.0, width=0.9), 0.015, 0.95),
            (load_stereo("oga_100_sfx2/sfx100v2_stones_02.ogg", pitch=0.78, pan=-0.35, width=0.85), 0.07, 1.05),
            (load_stereo("oga_100_sfx2/sfx100v2_air_03.ogg", pitch=0.72, pan=0.35, width=0.85), 0.04, 0.92),
            (pressure_roar(2.4, 1800, 120, 0.56, seed=103), 0.05, 1.0),
        ], 3.15),
        peak_db=-0.6,
        fade_out_ms=280.0,
        drive=1.64,
        reverb_wet=0.30,
        reverb_decay=0.64,
    )

    # 13. ULTIMATE #4 — SHIRO (HOLLOW PURPLE): 270ms Gravitational Vacuum Implosion -> Reality-Splitting Rift!
    rev_imp = load_stereo("oga_50_scifi/explosion_01.ogg", pitch=0.82, reverse=True, pan=0.0, width=0.85)
    rev_imp = rev_imp[-int(0.30 * SR):] if len(rev_imp) > int(0.30 * SR) else rev_imp
    emit(
        "ult-purple-detonation",
        "blast:purple (Shiro Hollow Purple gravitational implosion & reality-shatter rift)",
        [
            "oga_50_scifi/explosion_01.ogg",
            "oga_100_sfx1/gong_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_01.ogg",
            "oga_100_sfx2/sfx100v2_glass_05.ogg",
            "oga_50_scifi/loop_ambient_weird.ogg",
        ],
        mix_layers([
            (rev_imp, 0.0, 1.05),
            (transient_crack(0.14, 7000, 0.92, seed=40), 0.25, 1.0),
            (cinema_sub_boom(1.95, 98, 25, 1.12), 0.25, 1.0),
            (load_stereo("oga_100_sfx1/gong_01.ogg", pitch=0.44, pan=0.0, width=0.95), 0.25, 1.25),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_01.ogg", pitch=0.80, pan=-0.42, width=0.9), 0.26, 1.12),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_05.ogg", pitch=0.68, pan=0.42, width=0.9), 0.32, 1.02),
            (load_stereo("oga_50_scifi/loop_ambient_weird.ogg", pitch=0.76, pan=0.0, width=0.95), 0.28, 0.62),
            (pressure_roar(2.7, 2600, 110, 0.58, seed=104), 0.26, 1.0),
        ], 3.45),
        peak_db=-0.6,
        fade_out_ms=340.0,
        drive=1.58,
        reverb_wet=0.36,
        reverb_decay=0.70,
    )

    # 14. Ult Aftermath Fire (wide-stereo tumbling Kyoto stones + crackling fire embers)
    emit(
        "ult-aftermath-fire",
        "blast-aftermath:fox|skybreaker (Post-explosion crater ember & stone debris settle)",
        ["oga_100_sfx2/sfx100v2_stones_01.ogg", "oga_80_rpg/stones_02.ogg", "oga_80_rpg/spell_fire_02.ogg"],
        mix_layers([
            (load_stereo("oga_100_sfx2/sfx100v2_stones_01.ogg", pitch=0.80, pan=-0.32, width=0.8), 0.0, 0.95),
            (load_stereo("oga_80_rpg/stones_02.ogg", pitch=0.90, pan=0.32, width=0.8), 0.30, 0.82),
            (load_stereo("oga_80_rpg/spell_fire_02.ogg", pitch=0.74, pan=0.0, width=0.9), 0.08, 0.85),
        ], 3.2),
        peak_db=-2.2,
        fade_out_ms=380.0,
        drive=1.14,
        reverb_wet=0.22,
    )

    # 15. Ult Aftermath Void (wide-stereo spatial decay + shimmering zero-G crystal chimes)
    emit(
        "ult-aftermath-void",
        "blast-aftermath:purple|spirit (Post-explosion ionized vacuum & spatial decay)",
        ["oga_50_scifi/loop_ambient_weird.ogg", "oga_100_sfx2/sfx100v2_glass_03.ogg"],
        mix_layers([
            (load_stereo("oga_50_scifi/loop_ambient_weird.ogg", pitch=0.76, pan=0.0, width=0.95), 0.0, 0.85),
            (load_stereo("oga_100_sfx2/sfx100v2_glass_03.ogg", pitch=1.14, pan=0.35, width=0.85), 0.14, 0.50),
        ], 3.3),
        peak_db=-2.2,
        fade_out_ms=440.0,
        drive=1.10,
        reverb_wet=0.28,
    )

    # 16. Shrine Dusk Ambience (real CC0 outdoor dusk breeze seamless wide-stereo loop!)
    amb = one_pole_lowpass_st(load_stereo("oga_100_sfx2/sfx100v2_loop_ambient_02.ogg", pitch=0.94, width=0.95), 3400.0)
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
        reverb_wet=0.0,
    )

    manifest = {
        "schemaVersion": 3,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "sourcePipeline": "CC0-1.0 Wide-Stereo Cinema Foley + Physical Sub/Reverb Mastering (Non-AI)",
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
            "channels": 2,
            "format": "PCM 16-bit Stereo WAV",
            "highpassHz": 26,
            "reverb": "Stereo Schroeder Stadium Reflections",
            "softSaturation": "warm analog tanh",
            "normalization": "per-stem target peak dBFS (-0.6 to -3.0 dBFS; ambience -8.5 dBFS)",
        },
        "stems": specs,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"\n[DONE] Mastered {len(specs)} Wide-Stereo Cinema CC0 Non-AI WAV stems -> {OUT_WAV_DIR}")


if __name__ == "__main__":
    build_all()
