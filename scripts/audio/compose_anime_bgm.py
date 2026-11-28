"""
Anime Coil v3.2 — Original Studio-Synthesized Anime Soundtrack Composer (Non-AI, CC0 Foley Percussion + Physical Modeling)
Composes two seamless-looping stereo tracks matching Anime Coil's Neo-Shibuya / Naruto-Shonen Kyoto vibe:
  1. `lobby-kyoto-cyber.mp3`       — Stylish 104 BPM Twilight Kyoto Koto/Shamisen + Warm Cyber-Bass + Lo-Fi Shonen Groove (16 bars)
  2. `battle-shonen-shamisen.mp3`  — High-Energy 138 BPM Naruto-Inspired Shamisen Riff + Taiko War Drums + Driving Anime Rock Bass (16 bars)

100% deterministic Python/NumPy physical-modeling synthesis (Karplus-Strong plucked Shamisen/Koto,
shakuhachi breath flute, warm analog supersaw chords, tight punchy drums + real CC0 taiko/gong/wood
hits), encoded to clean universal stereo MP3 via Blender 5.2 Audaspace (FFmpeg).
"""

import math
import os
import wave
import numpy as np
import aud

SR = 44100
CC0_ROOT = r"C:\Users\denze\.gemini\antigravity\brain\85a19cc9-20d1-4184-b0ed-d89b3770a910\scratch\cc0_sfx"
REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
OUT_DIR = os.path.join(REPO, "public", "audio", "music")
os.makedirs(OUT_DIR, exist_ok=True)


def midi_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def load_cc0_mono(rel_path: str, pitch: float = 1.0) -> np.ndarray:
    full = os.path.join(CC0_ROOT, rel_path)
    snd = aud.Sound(full)
    if abs(pitch - 1.0) > 1e-4:
        snd = snd.pitch(pitch)
    snd = snd.resample(SR, False)
    arr = np.asarray(snd.data(), dtype=np.float32)
    if arr.ndim == 2:
        arr = arr.mean(axis=1)
    if len(arr) > 0:
        arr = arr - float(np.mean(arr))
    mx = float(np.max(np.abs(arr))) + 1e-9
    return arr / mx


def karplus_shamisen(freq: float, dur_s: float, bright: float = 0.62, snap: float = 0.35, seed: int = 1) -> np.ndarray:
    """Physical-modeling Karplus-Strong plucked Japanese Shamisen / Koto string with crisp bachi pick attack."""
    n = int(SR * dur_s)
    p = max(4, int(round(SR / max(45.0, freq))))
    rng = np.random.default_rng(seed)
    # Sharp bachi plectrum burst (saw + filtered noise)
    t_exc = np.linspace(0.0, 1.0, p, dtype=np.float32)
    buf = (rng.uniform(-1.0, 1.0, p).astype(np.float32) * 0.62 + (2.0 * t_exc - 1.0) * 0.38)
    # Warm pick body emphasis
    out = np.zeros(n, dtype=np.float32)
    decay = 0.992 - (1.0 - bright) * 0.009
    idx = 0
    for i in range(n):
        nxt = (idx + 1) % p
        val = buf[idx]
        out[i] = val
        # Asymmetric lowpass averaging keeps crisp metallic twang of shamisen skin!
        buf[idx] = decay * (bright * val + (1.0 - bright) * buf[nxt])
        idx = nxt
    # Add short wood/skin bachi slap transient
    slap_n = min(n, int(0.014 * SR))
    slap_t = np.linspace(0.0, 1.0, slap_n, dtype=np.float32)
    out[:slap_n] += rng.uniform(-1.0, 1.0, slap_n).astype(np.float32) * np.exp(-slap_t * 11.0) * snap
    # Gentle tail fade
    env = np.exp(-np.linspace(0.0, dur_s, n, dtype=np.float32) * (1.8 / max(0.18, dur_s)))
    fo = min(n // 3, int(0.03 * SR))
    if fo > 1:
        env[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    return (out * env).astype(np.float32)


def shakuhachi_note(freq: float, dur_s: float, amp: float = 0.35, seed: int = 7) -> np.ndarray:
    """Expressive Japanese bamboo flute (fundamental + airy 2nd harmonic + gentle pitch vibrato + breath)."""
    n = int(SR * dur_s)
    t = np.linspace(0.0, dur_s, n, dtype=np.float32)
    rng = np.random.default_rng(seed)
    # Subtle anime-flute pitch bend up into note + slow vibrato
    vib = 1.0 + 0.008 * np.sin(2.0 * math.pi * 5.2 * t) * np.minimum(1.0, t / 0.25)
    bend = 1.0 - 0.025 * np.exp(-t * 16.0)
    phase = 2.0 * math.pi * np.cumsum(freq * vib * bend) / SR
    tone = np.sin(phase) * 0.72 + np.sin(phase * 2.0) * 0.22 + np.sin(phase * 3.0) * 0.06
    breath = rng.standard_normal(n).astype(np.float32) * 0.09
    env = np.minimum(1.0, t / 0.06) * np.minimum(1.0, np.maximum(0.0, (dur_s - t) / 0.08))
    return ((tone + breath) * env * amp).astype(np.float32)


def synth_bass_note(freq: float, dur_s: float, punch: float = 1.0) -> np.ndarray:
    """Warm anime cyber-rock sub + gritty octave saw bass."""
    n = int(SR * dur_s)
    t = np.linspace(0.0, dur_s, n, dtype=np.float32)
    phase = 2.0 * math.pi * freq * t
    sub = np.sin(phase) * 0.70
    # Warm saturated triangle/saw harmonics
    harm = np.tanh((np.sin(phase) + 0.5 * np.sin(phase * 2.0) + 0.32 * np.sin(phase * 3.0)) * 1.6) * 0.35
    env = np.minimum(1.0, t / 0.008) * np.exp(-t * (2.6 / max(0.15, dur_s))) * np.minimum(1.0, np.maximum(0.0, (dur_s - t) / 0.025))
    return ((sub + harm * punch) * env).astype(np.float32)


def warm_pad_chord(midis: list[float], dur_s: float) -> np.ndarray:
    """Lush wide-stereo anime twilight pad chord (gentle detuned stereo pairs)."""
    n = int(SR * dur_s)
    t = np.linspace(0.0, dur_s, n, dtype=np.float32)
    st = np.zeros((n, 2), dtype=np.float32)
    for idx, m in enumerate(midis):
        f = midi_hz(m)
        p_l = 2.0 * math.pi * f * 0.997 * t + idx * 0.7
        p_r = 2.0 * math.pi * f * 1.003 * t + idx * 1.3
        st[:, 0] += np.sin(p_l) * 0.65 + np.sin(p_l * 2.0) * 0.14
        st[:, 1] += np.sin(p_r) * 0.65 + np.sin(p_r * 2.0) * 0.14
    env = np.minimum(1.0, t / 0.14) * np.minimum(1.0, np.maximum(0.0, (dur_s - t) / 0.22))
    return (st / max(1, len(midis)) * env[:, None]).astype(np.float32)


def punchy_kick(dur_s: float = 0.22, f0: float = 152.0, f1: float = 42.0) -> np.ndarray:
    n = int(SR * dur_s)
    t = np.linspace(0.0, dur_s, n, dtype=np.float32)
    freqs = f1 + (f0 - f1) * np.exp(-t * 28.0)
    phase = 2.0 * math.pi * np.cumsum(freqs) / SR
    env = np.minimum(1.0, t / 0.002) * np.exp(-t * 14.5)
    click = np.exp(-t * 180.0) * 0.28
    return (np.tanh((np.sin(phase) + click) * 1.35) * env).astype(np.float32)


def crisp_snare(dur_s: float = 0.18, seed: int = 5) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(SR * dur_s)
    t = np.linspace(0.0, dur_s, n, dtype=np.float32)
    body = np.sin(2.0 * math.pi * (195.0 - 55.0 * t / dur_s) * t) * np.exp(-t * 24.0) * 0.55
    wires = rng.standard_normal(n).astype(np.float32) * np.exp(-t * 18.0) * 0.62
    return np.tanh((body + wires) * 1.25).astype(np.float32)


def crisp_hat(dur_s: float = 0.055, open_hat: bool = False, seed: int = 9) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(SR * (0.18 if open_hat else dur_s))
    t = np.linspace(0.0, n / SR, n, dtype=np.float32)
    noise = rng.standard_normal(n).astype(np.float32)
    # Crude highpass via first-order difference for metallic shimmer
    hp = np.diff(noise, prepend=noise[0])
    hp = np.diff(hp, prepend=hp[0]) * 0.35
    decay = 16.0 if open_hat else 68.0
    return (hp * np.exp(-t * decay)).astype(np.float32)


def add_stereo(buf: np.ndarray, mono_or_st: np.ndarray, start_s: float, gain: float, pan: float = 0.0, wrap_len: int | None = None):
    n_tot = wrap_len or len(buf)
    start = int(round(start_s * SR)) % n_tot
    if mono_or_st.ndim == 1:
        ang = (pan * 0.5 + 0.5) * math.pi * 0.5
        sig_l = mono_or_st * (math.cos(ang) * 1.4142 * gain)
        sig_r = mono_or_st * (math.sin(ang) * 1.4142 * gain)
        seg = np.stack([sig_l, sig_r], axis=1)
    else:
        seg = mono_or_st * gain
    # Wrap cleanly around loop boundary so the tail seamlessly feeds into bar 1!
    rem = len(seg)
    pos = start
    off = 0
    while rem > 0:
        chunk = min(rem, n_tot - pos)
        buf[pos:pos + chunk] += seg[off:off + chunk]
        pos = (pos + chunk) % n_tot
        off += chunk
        rem -= chunk


def add_stereo_delay(buf: np.ndarray, delay_s: float, feedback: float = 0.24, wet: float = 0.20) -> np.ndarray:
    """Wrap-around ping-pong stereo delay so loop seams stay 100% seamless!"""
    n = len(buf)
    d1 = int(round(delay_s * SR)) % n
    d2 = int(round(delay_s * 1.5 * SR)) % n
    out = buf.copy()
    out[:, 0] += np.roll(buf[:, 1], d1) * wet + np.roll(buf[:, 0], d2) * (wet * feedback)
    out[:, 1] += np.roll(buf[:, 0], d1) * wet + np.roll(buf[:, 1], d2) * (wet * feedback)
    return out


def master_and_export(buf: np.ndarray, stem_name: str, target_peak_db: float = -1.8):
    # Remove DC, warm analog glue saturation, peak normalize
    buf[:, 0] -= float(np.mean(buf[:, 0]))
    buf[:, 1] -= float(np.mean(buf[:, 1]))
    peak0 = float(np.max(np.abs(buf))) + 1e-9
    buf = np.tanh((buf / peak0) * 1.22) / math.tanh(1.22)
    peak = float(np.max(np.abs(buf))) + 1e-9
    target = 10.0 ** (target_peak_db / 20.0)
    buf = np.clip(buf * (target / peak), -0.98, 0.98).astype(np.float32)

    mp3_path = os.path.join(OUT_DIR, f"{stem_name}.mp3")
    wav_tmp = os.path.join(OUT_DIR, f"{stem_name}_tmp.wav")
    # Write temporary PCM16 stereo WAV, then encode clean 160kbps MP3 via Blender Audaspace FFmpeg!
    pcm = (buf * 32767.0).astype(np.int16)
    with wave.open(wav_tmp, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    try:
        snd = aud.Sound(wav_tmp)
        snd.write(
            mp3_path,
            rate=SR,
            channels=aud.CHANNELS_STEREO,
            format=aud.FORMAT_FLOAT32,
            container=aud.CONTAINER_MP3,
            codec=aud.CODEC_MP3,
            bitrate=160000,
        )
        os.remove(wav_tmp)
        sz = os.path.getsize(mp3_path)
        print(f"[ANIME BGM] Exported {mp3_path} ({len(buf)/SR:.2f}s stereo MP3, {sz/1024:.1f} KB)")
    except Exception as ex:
        # Fallback: keep WAV cleanly if MP3 codec unavailable
        final_wav = os.path.join(OUT_DIR, f"{stem_name}.wav")
        os.replace(wav_tmp, final_wav)
        print(f"[ANIME BGM] MP3 encode failed ({ex}); saved WAV {final_wav}")


def compose_lobby_track():
    """
    Track 1: 'Kyoto Twilight Neon' — 104 BPM, 8 bars (18.46s seamless loop)
    Key: D Japanese Yo / Minor Pentatonic (D, E, F, A, C) — stylish Persona / Neo-Shibuya twilight lobby vibe!
    """
    bpm = 104.0
    beat = 60.0 / bpm
    step = beat / 4.0  # 16th note
    bars = 8
    total_s = bars * 4.0 * beat
    n = int(round(total_s * SR))
    mix = np.zeros((n, 2), dtype=np.float32)

    wood_block = load_cc0_mono("oga_100_sfx1/wooden_01.ogg", pitch=1.15)
    soft_gong = load_cc0_mono("oga_100_sfx1/gong_01.ogg", pitch=0.88)
    kick = punchy_kick(0.24, 132, 42)
    snare = crisp_snare(0.16, seed=11)
    hat_c = crisp_hat(0.05, False, seed=12)
    hat_o = crisp_hat(0.14, True, seed=13)

    # Chord progression (2 bars each): Dm9 -> Bbmaj7 -> C6 -> Am7
    chords = [
        (38, [50, 57, 60, 64, 65]),  # Dm9
        (34, [46, 53, 57, 60, 62]),  # Bbmaj7
        (36, [48, 55, 57, 60, 64]),  # C6
        (33, [45, 52, 55, 60, 64]),  # Am7
    ]

    # Delicate Kyoto Koto arpeggio motif (16th-note grid per 2-bar phrase)
    koto_patterns = [
        [(0, 62), (3, 65), (6, 69), (8, 72), (10, 69), (14, 65), (16, 64), (19, 69), (22, 74), (26, 72), (30, 69)],
        [(0, 62), (3, 65), (6, 70), (8, 69), (12, 65), (16, 62), (19, 65), (22, 69), (24, 72), (28, 70), (30, 65)],
        [(0, 64), (3, 67), (6, 72), (8, 74), (12, 72), (16, 67), (19, 69), (22, 72), (26, 76), (30, 72)],
        [(0, 64), (3, 69), (6, 72), (10, 69), (14, 67), (16, 64), (19, 67), (22, 69), (26, 67), (28, 64), (30, 62)],
    ]

    # Expressive Shakuhachi counter-melody on bars 4-7
    flute_notes = [
        (4 * 4.0 + 0.0, 74, 1.5),
        (4 * 4.0 + 1.5, 72, 1.0),
        (4 * 4.0 + 2.5, 69, 1.5),
        (5 * 4.0 + 0.5, 70, 1.5),
        (5 * 4.0 + 2.0, 69, 1.0),
        (5 * 4.0 + 3.0, 65, 1.0),
        (6 * 4.0 + 0.0, 67, 1.75),
        (6 * 4.0 + 2.0, 72, 1.5),
        (7 * 4.0 + 0.0, 69, 2.25),
        (7 * 4.0 + 2.5, 64, 1.25),
    ]

    add_stereo(mix, soft_gong[:int(3.5 * SR)], 0.0, 0.14, pan=0.0, wrap_len=n)

    for p_idx, (bass_m, pad_ms) in enumerate(chords):
        bar0 = p_idx * 2
        t0 = bar0 * 4.0 * beat
        # Lush twilight pad
        add_stereo(mix, warm_pad_chord(pad_ms, 8.0 * beat), t0, 0.24, wrap_len=n)
        # Warm syncopated Neo-Shibuya bass
        for s_off, dur_steps, oct_up in [(0, 6, 0), (6, 4, 0), (10, 4, 12), (16, 6, 0), (22, 4, 0), (28, 4, 7)]:
            bn = synth_bass_note(midi_hz(bass_m + oct_up), dur_steps * step * 0.92, punch=0.65)
            add_stereo(mix, bn, t0 + s_off * step, 0.34, pan=0.0, wrap_len=n)
        # Sparkling Kyoto Koto plucks
        for k_i, (s_off, note_m) in enumerate(koto_patterns[p_idx]):
            plk = karplus_shamisen(midi_hz(note_m), 0.72, bright=0.72, snap=0.14, seed=200 + p_idx * 40 + k_i)
            add_stereo(mix, plk, t0 + s_off * step, 0.28, pan=-0.32 if k_i % 2 == 0 else 0.32, wrap_len=n)

    for b_pos, note_m, dur_b in flute_notes:
        fn = shakuhachi_note(midi_hz(note_m), dur_b * beat, amp=0.22, seed=int(b_pos * 10))
        add_stereo(mix, fn, b_pos * beat, 1.0, pan=0.16, wrap_len=n)

    # Relaxed stylish Kyoto hip-hop / anime lobby beat
    for bar in range(bars):
        bt = bar * 4.0 * beat
        for s in range(16):
            ts = bt + s * step
            if s in (0, 7, 10):
                add_stereo(mix, kick, ts, 0.44 if s == 0 else 0.30, pan=0.0, wrap_len=n)
            if s in (4, 12):
                add_stereo(mix, snare, ts, 0.24, pan=0.04, wrap_len=n)
            if s in (2, 6, 11, 14):
                add_stereo(mix, wood_block[:int(0.12 * SR)], ts, 0.14, pan=-0.28 if s % 4 == 2 else 0.28, wrap_len=n)
            if s % 2 == 0:
                add_stereo(mix, hat_o if s == 14 else hat_c, ts, 0.12 if s == 14 else 0.08, pan=-0.15, wrap_len=n)

    mix = add_stereo_delay(mix, delay_s=beat * 0.75, feedback=0.28, wet=0.22)
    master_and_export(mix, "lobby-kyoto-cyber", target_peak_db=-2.2)


def compose_battle_track():
    """
    Track 2: 'Shonen Shamisen Overdrive' — 138 BPM, 16 bars (27.83s seamless loop!)
    High-energy Naruto-inspired Tsugaru Shamisen battle riff + Taiko War Drums +
    Driving Anime Rock Bass + Heroic Shakuhachi/Lead Chorus!
    """
    bpm = 138.0
    beat = 60.0 / bpm
    step = beat / 4.0  # 16th note
    bars = 16
    total_s = bars * 4.0 * beat
    n = int(round(total_s * SR))
    mix = np.zeros((n, 2), dtype=np.float32)

    taiko_big = load_cc0_mono("oga_100_sfx1/slam_05.ogg", pitch=0.72)
    taiko_mid = load_cc0_mono("oga_100_sfx1/slam_07.ogg", pitch=0.98)
    wood_clack = load_cc0_mono("oga_100_sfx1/wooden_01.ogg", pitch=1.35)
    battle_gong = load_cc0_mono("oga_100_sfx1/gong_02.ogg", pitch=0.74)

    kick = punchy_kick(0.20, 165, 44)
    snare = crisp_snare(0.17, seed=41)
    hat_c = crisp_hat(0.045, False, seed=42)
    hat_o = crisp_hat(0.13, True, seed=43)

    # Epic Shonen Progression (4-bar cycle repeated 4× with escalating intensity!):
    # Bar 0: Dm | Bar 1: Bb | Bar 2: C | Bar 3: A7/Dm turnaround
    roots_4 = [38, 34, 36, 33]  # D2, Bb1, C2, A1
    chords_4 = [
        [50, 57, 62, 65],
        [46, 53, 58, 62],
        [48, 55, 60, 64],
        [45, 52, 57, 61],
    ]

    # Signature fast Naruto-style Shamisen battle ostinato (16th-note riff per bar!)
    # D-minor / Hirajoshi energetic phrasing
    riff_a = [
        (0, 62, 0.38), (2, 62, 0.25), (3, 65, 0.30), (4, 69, 0.35), (6, 67, 0.25), (7, 65, 0.30),
        (8, 62, 0.35), (10, 65, 0.25), (11, 69, 0.35), (12, 74, 0.42), (14, 72, 0.28), (15, 69, 0.28),
    ]
    riff_b = [
        (0, 70, 0.38), (2, 69, 0.28), (3, 65, 0.30), (4, 62, 0.35), (6, 65, 0.28), (8, 69, 0.35),
        (10, 70, 0.28), (12, 72, 0.40), (14, 69, 0.28), (15, 65, 0.28),
    ]
    riff_c = [
        (0, 72, 0.38), (2, 72, 0.25), (3, 74, 0.32), (4, 76, 0.40), (6, 74, 0.28), (8, 72, 0.35),
        (10, 69, 0.28), (12, 67, 0.35), (14, 69, 0.28), (15, 72, 0.28),
    ]
    riff_d = [
        (0, 69, 0.38), (2, 69, 0.26), (4, 67, 0.32), (6, 64, 0.30), (8, 69, 0.36), (10, 72, 0.30),
        (12, 74, 0.42), (13, 72, 0.24), (14, 69, 0.28), (15, 65, 0.28),
    ]
    riffs = [riff_a, riff_b, riff_c, riff_d]

    # Heroic High-Octave Anime Battle Melody (Plays in Bars 8–15 for thrilling chorus lift!)
    chorus_melody = [
        # Bar 8-9 (Dm -> Bb)
        (8 * 4 + 0.0, 74, 0.75), (8 * 4 + 0.75, 77, 0.75), (8 * 4 + 1.5, 81, 1.0), (8 * 4 + 2.5, 79, 0.5), (8 * 4 + 3.0, 77, 1.0),
        (9 * 4 + 0.0, 74, 1.0), (9 * 4 + 1.0, 77, 0.5), (9 * 4 + 1.5, 74, 0.5), (9 * 4 + 2.0, 70, 1.0), (9 * 4 + 3.0, 74, 1.0),
        # Bar 10-11 (C -> A)
        (10 * 4 + 0.0, 76, 1.0), (10 * 4 + 1.0, 79, 0.75), (10 * 4 + 1.75, 76, 0.75), (10 * 4 + 2.5, 74, 0.5), (10 * 4 + 3.0, 72, 1.0),
        (11 * 4 + 0.0, 73, 1.5), (11 * 4 + 1.5, 76, 1.0), (11 * 4 + 2.5, 81, 1.5),
        # Bar 12-13 (Dm -> Bb climax!)
        (12 * 4 + 0.0, 86, 1.0), (12 * 4 + 1.0, 84, 0.5), (12 * 4 + 1.5, 81, 1.0), (12 * 4 + 2.5, 77, 0.5), (12 * 4 + 3.0, 81, 1.0),
        (13 * 4 + 0.0, 82, 1.0), (13 * 4 + 1.0, 81, 0.5), (13 * 4 + 1.5, 77, 1.0), (13 * 4 + 2.5, 74, 1.5),
        # Bar 14-15 (C -> A epic resolve into loop!)
        (14 * 4 + 0.0, 79, 1.0), (14 * 4 + 1.0, 76, 0.5), (14 * 4 + 1.5, 79, 1.0), (14 * 4 + 2.5, 81, 1.5),
        (15 * 4 + 0.0, 81, 1.5), (15 * 4 + 1.5, 79, 0.5), (15 * 4 + 2.0, 76, 0.5), (15 * 4 + 2.5, 73, 1.5),
    ]

    # Epic gong accent on bar 0 and bar 8 (chorus drop!)
    add_stereo(mix, battle_gong[:int(2.6 * SR)], 0.0, 0.24, pan=0.0, wrap_len=n)
    add_stereo(mix, battle_gong[:int(2.6 * SR)], 8 * 4.0 * beat, 0.26, pan=0.0, wrap_len=n)

    for bar in range(bars):
        bt = bar * 4.0 * beat
        c_idx = bar % 4
        root = roots_4[c_idx]
        is_chorus = bar >= 8

        # Power chord pad bed in chorus & bars 4-7
        if bar >= 4:
            add_stereo(mix, warm_pad_chord(chords_4[c_idx], 4.0 * beat), bt, 0.24 if is_chorus else 0.16, wrap_len=n)

        # Driving 8th-note shonen anime bass line with octave pump!
        for e in range(8):
            oct_off = 12 if (e % 2 == 1 and is_chorus) else 0
            bn = synth_bass_note(midi_hz(root + oct_off), step * 1.85, punch=1.15 if is_chorus else 0.85)
            add_stereo(mix, bn, bt + e * 2 * step, 0.38 if e % 2 == 0 else 0.28, pan=0.0, wrap_len=n)

        # Signature double-tracked Tsugaru Shamisen battle riff (L + R slightly detuned for huge anime wall!)
        for r_i, (s_off, m_note, dur_s) in enumerate(riffs[c_idx]):
            f = midi_hz(m_note)
            plk_l = karplus_shamisen(f * 0.998, dur_s, bright=0.76, snap=0.32, seed=500 + bar * 20 + r_i)
            plk_r = karplus_shamisen(f * 1.002, dur_s, bright=0.72, snap=0.28, seed=900 + bar * 20 + r_i)
            g = 0.24 if is_chorus else 0.28
            add_stereo(mix, plk_l, bt + s_off * step, g, pan=-0.42, wrap_len=n)
            add_stereo(mix, plk_r, bt + s_off * step + 0.005, g * 0.88, pan=0.42, wrap_len=n)

        # High-energy Japanese Taiko + Anime Rock Drums!
        for s in range(16):
            ts = bt + s * step
            # Kick pattern (driving syncopated shonen rock)
            if s in (0, 6, 8, 14) or (is_chorus and s == 10):
                add_stereo(mix, kick, ts, 0.56 if s in (0, 8) else 0.42, pan=0.0, wrap_len=n)
            # Crisp backbeat snare + bar-end fills on bars 3, 7, 11, 15
            if s in (4, 12):
                add_stereo(mix, snare, ts, 0.44, pan=0.05, wrap_len=n)
            if bar % 4 == 3 and s in (13, 14, 15):
                add_stereo(mix, taiko_mid[:int(0.18 * SR)], ts, 0.36, pan=-0.3 + (s - 13) * 0.3, wrap_len=n)
            # Thunderous Taiko war-drum accents!
            if s == 0:
                add_stereo(mix, taiko_big[:int(0.32 * SR)], ts, 0.36 if is_chorus else 0.26, pan=-0.18, wrap_len=n)
            if s in (3, 10):
                add_stereo(mix, taiko_mid[:int(0.22 * SR)], ts, 0.22, pan=0.24, wrap_len=n)
            # Kabuki hyoshigi wooden clack accent on offbeats!
            if s in (2, 14):
                add_stereo(mix, wood_clack[:int(0.10 * SR)], ts, 0.16, pan=-0.35 if s == 2 else 0.35, wrap_len=n)
            # Driving 16th/8th hi-hats
            if is_chorus or s % 2 == 0:
                is_op = (s == 14)
                add_stereo(mix, hat_o if is_op else hat_c, ts, 0.14 if is_op else (0.10 if s % 2 == 0 else 0.06), pan=0.18, wrap_len=n)

    # Soaring heroic Shakuhachi + Shamisen octave lead in Chorus (Bars 8–15)!
    for b_pos, m_note, dur_b in chorus_melody:
        fl = shakuhachi_note(midi_hz(m_note), dur_b * beat, amp=0.30, seed=int(b_pos * 17))
        add_stereo(mix, fl, b_pos * beat, 1.0, pan=-0.12, wrap_len=n)
        # Double with bright high Shamisen pluck on note attack for crisp anime lead cut-through!
        atk = karplus_shamisen(midi_hz(m_note), min(0.55, dur_b * beat), bright=0.82, snap=0.22, seed=int(b_pos * 31))
        add_stereo(mix, atk, b_pos * beat, 0.22, pan=0.14, wrap_len=n)

    mix = add_stereo_delay(mix, delay_s=beat * 0.5, feedback=0.22, wet=0.15)
    master_and_export(mix, "battle-shonen-shamisen", target_peak_db=-1.6)


if __name__ == "__main__":
    compose_lobby_track()
    compose_battle_track()
    print("[ANIME BGM] All soundtrack loops composed successfully!")
