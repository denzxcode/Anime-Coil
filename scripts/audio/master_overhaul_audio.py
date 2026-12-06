"""Master zero-cost, 100% CC0 + VOICEVOX Nemo audio assets for Anime Coil Quality Overhaul.

Strictly zero paid API calls:
- `public/audio/skybreaker.wav`: Derived from licensed VOICEVOX Nemo `public/audio/cloud.wav`
  (speaker 10007, Pomu) pitched & compressed into a commanding ultimate shout, layered with
  CC0-1.0 Conqueror's-Haki thunder-crack and gong/slam pressure from Rubberduck packs.
- `public/audio/sfx-v21/combat-hit-confirm.wav`: Crisp anime KO / hit-confirm ink-slash
  from CC0-1.0 blade + physical hit + metallic snap layers.
- `public/audio/sfx-v21/combat-wall-slam.wav`: Heavy knockback / wall-slam / multi-KO impact
  from CC0-1.0 slam + stone + sub-thump layers.
- `public/audio/sfx-v21/convergence-burst.wav`: Radiant Spirit Convergence chime & surge
  from CC0-1.0 gong + bell + arcane shimmer + swish layers.

All outputs are PCM 16-bit WAV, normalized cleanly below -1.8 dBFS peak (zero clipping).
"""
from __future__ import annotations

import json
import math
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AUDIO_DIR = ROOT / "public" / "audio"
SFX_DIR = AUDIO_DIR / "sfx-v21"
CC0_ROOT = Path(
    r"C:\Users\denze\.gemini\antigravity\brain\85a19cc9-20d1-4184-b0ed-d89b3770a910\scratch\cc0_sfx"
)
FFMPEG = Path(r"C:\Users\denze\.cache\bj\bin\ffmpeg.exe")


def run_ffmpeg(args: list[str]) -> str:
    cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", *args]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return res.stderr + res.stdout


def measure_wav(path: Path) -> dict[str, float | int]:
    with wave.open(str(path), "rb") as w:
        channels = w.getnchannels()
        sampwidth = w.getsampwidth()
        rate = w.getframerate()
        nframes = w.getnframes()
        raw = w.readframes(nframes)
    assert sampwidth == 2, f"{path}: expected 16-bit PCM"
    samples = struct.unpack(f"<{len(raw) // 2}h", raw)
    peak = max((abs(s) for s in samples), default=0)
    sq_sum = sum(s * s for s in samples)
    rms = math.sqrt(sq_sum / max(1, len(samples)))
    peak_dbfs = 20.0 * math.log10(max(1, peak) / 32768.0)
    rms_dbfs = 20.0 * math.log10(max(1e-6, rms) / 32768.0)
    clipped = sum(1 for s in samples if abs(s) >= 32767)
    return {
        "channels": channels,
        "sampleRate": rate,
        "duration": round(nframes / rate, 3),
        "peakSample": peak,
        "peakDbfs": round(peak_dbfs, 2),
        "rmsDbfs": round(rms_dbfs, 2),
        "clippedSamples": clipped,
        "bytes": path.stat().st_size,
    }


def normalize_peak_wav(src: Path, dst: Path, target_dbfs: float = -2.0) -> dict[str, float | int]:
    """Read PCM16 WAV, apply exact linear peak normalization to target_dbfs, write PCM16 WAV."""
    with wave.open(str(src), "rb") as w:
        params = w.getparams()
        raw = w.readframes(params.nframes)
    samples = struct.unpack(f"<{len(raw) // 2}h", raw)
    peak = max((abs(s) for s in samples), default=1)
    target_amp = 32767.0 * (10.0 ** (target_dbfs / 20.0))
    gain = target_amp / max(1, peak)
    out = [max(-32766, min(32766, int(round(s * gain)))) for s in samples]
    dst.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(dst), "wb") as w:
        w.setparams(params)
        w.writeframes(struct.pack(f"<{len(out)}h", *out))
    return measure_wav(dst)


def master_skybreaker_voice(tmp: Path) -> dict[str, float | int]:
    """Build Pomu's Skybreaker ultimate vocal + Conqueror's-Haki thunder-crack signature."""
    voice_src = AUDIO_DIR / "cloud.wav"
    thunder_src = CC0_ROOT / "oga_100_sfx2" / "sfx100v2_thunder_01.ogg"
    gong_src = CC0_ROOT / "oga_100_sfx1" / "gong_02.ogg"
    slam_src = CC0_ROOT / "oga_100_sfx1" / "slam_05.ogg"
    for p in (voice_src, thunder_src, gong_src, slam_src):
        assert p.exists(), f"Missing required source: {p}"

    raw_mix = tmp / "skybreaker_raw.wav"
    # 1) Vocal: Pomu's VOICEVOX Nemo voice pitched down slightly (0.91x) for heavier ultimate gravitas,
    #    presence EQ (+3.5 dB @ 2.8 kHz), crisp shout compression, and tight arena echo.
    # 2) Haki crack: sharp thunder transient right at 0.04s + sub-resonant gong bloom ducked underneath voice.
    # 3) Elastic/impact punch: tight low slam at 0.0s for immediate Conqueror's-Haki pressure snap.
    filter_complex = (
        "[0:a]aresample=44100,asetrate=44100*0.91,aresample=44100,atempo=1.04,"
        "highpass=f=120,equalizer=f=2800:t=q:w=1.2:g=3.5,equalizer=f=450:t=q:w=1.4:g=-2.0,"
        "acompressor=threshold=-16dB:ratio=4.5:attack=4:release=70,"
        "aecho=0.85:0.75:42|96:0.26|0.12,adelay=45|45,volume=1.35[vox];"
        "[1:a]aresample=44100,atrim=0:1.15,highpass=f=900,lowpass=f=8800,"
        "afade=t=in:st=0:d=0.015,afade=t=out:st=0.55:d=0.58,adelay=20|20,volume=0.42[crack];"
        "[2:a]aresample=44100,atrim=0:1.25,lowpass=f=680,highpass=f=38,"
        "afade=t=in:st=0:d=0.02,afade=t=out:st=0.65:d=0.58,volume=0.36[haki];"
        "[3:a]aresample=44100,atrim=0:0.42,lowpass=f=420,highpass=f=35,"
        "afade=t=out:st=0.18:d=0.22,volume=0.44[thump];"
        "[vox][crack][haki][thump]amix=inputs=4:duration=longest:normalize=0,"
        "atrim=0:1.38,afade=t=out:st=1.18:d=0.20,alimiter=limit=0.88:attack=2:release=40[out]"
    )
    run_ffmpeg([
        "-i", str(voice_src),
        "-i", str(thunder_src),
        "-i", str(gong_src),
        "-i", str(slam_src),
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ar", "24000",
        "-ac", "1",
        "-c:a", "pcm_s16le",
        str(raw_mix),
    ])
    return normalize_peak_wav(raw_mix, AUDIO_DIR / "skybreaker.wav", target_dbfs=-2.0)


def master_hit_confirm(tmp: Path) -> dict[str, float | int]:
    """Crisp anime KO / hit-confirm ink-slash + tight kinetic snap."""
    blade = CC0_ROOT / "oga_80_rpg" / "blade_01.ogg"
    hit = CC0_ROOT / "oga_100_sfx2" / "sfx100v2_hit_01.ogg"
    metal = CC0_ROOT / "oga_100_sfx2" / "sfx100v2_metal_hit_01.ogg"
    for p in (blade, hit, metal):
        assert p.exists(), f"Missing required source: {p}"

    raw_mix = tmp / "hit_confirm_raw.wav"
    filter_complex = (
        "[0:a]aresample=44100,atrim=0:0.38,highpass=f=650,equalizer=f=3600:t=q:w=1.2:g=4.0,"
        "afade=t=out:st=0.22:d=0.16,volume=0.85[s0];"
        "[1:a]aresample=44100,atrim=0:0.32,lowpass=f=950,highpass=f=42,"
        "afade=t=out:st=0.16:d=0.15,volume=1.05[s1];"
        "[2:a]aresample=44100,atrim=0:0.34,highpass=f=1800,adelay=18|18,"
        "afade=t=out:st=0.18:d=0.15,volume=0.45[s2];"
        "[s0][s1][s2]amix=inputs=3:duration=longest:normalize=0,"
        "pan=stereo|c0=0.95*c0+0.15*c1|c1=0.15*c0+0.95*c1,"
        "highpass=f=32,atrim=0:0.46,afade=t=out:st=0.34:d=0.12,"
        "alimiter=limit=0.86:attack=2:release=35[out]"
    )
    run_ffmpeg([
        "-i", str(blade),
        "-i", str(hit),
        "-i", str(metal),
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "pcm_s16le",
        str(raw_mix),
    ])
    return normalize_peak_wav(raw_mix, SFX_DIR / "combat-hit-confirm.wav", target_dbfs=-2.0)


def master_wall_slam(tmp: Path) -> dict[str, float | int]:
    """Heavy knockback / wall-slam / multi-KO seismic crunch."""
    slam = CC0_ROOT / "oga_100_sfx1" / "slam_03.ogg"
    stones = CC0_ROOT / "oga_100_sfx2" / "sfx100v2_stones_02.ogg"
    hit = CC0_ROOT / "oga_100_sfx2" / "sfx100v2_hit_03.ogg"
    for p in (slam, stones, hit):
        assert p.exists(), f"Missing required source: {p}"

    raw_mix = tmp / "wall_slam_raw.wav"
    filter_complex = (
        "[0:a]aresample=44100,atrim=0:0.58,highpass=f=32,lowpass=f=1400,"
        "equalizer=f=95:t=q:w=1.1:g=4.0,afade=t=out:st=0.36:d=0.22,volume=1.0[s0];"
        "[1:a]aresample=44100,atrim=0:0.62,highpass=f=320,adelay=28|28,"
        "afade=t=out:st=0.38:d=0.23,volume=0.58[s1];"
        "[2:a]aresample=44100,atrim=0:0.36,highpass=f=140,"
        "afade=t=out:st=0.18:d=0.17,volume=0.72[s2];"
        "[s0][s1][s2]amix=inputs=3:duration=longest:normalize=0,"
        "highpass=f=30,atrim=0:0.68,afade=t=out:st=0.52:d=0.16,"
        "alimiter=limit=0.86:attack=2:release=40[out]"
    )
    run_ffmpeg([
        "-i", str(slam),
        "-i", str(stones),
        "-i", str(hit),
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "pcm_s16le",
        str(raw_mix),
    ])
    return normalize_peak_wav(raw_mix, SFX_DIR / "combat-wall-slam.wav", target_dbfs=-2.0)


def master_convergence_burst(tmp: Path) -> dict[str, float | int]:
    """Radiant Spirit Convergence arena burst chime & harmonic swell."""
    gong = CC0_ROOT / "oga_100_sfx1" / "gong_01.ogg"
    bell = CC0_ROOT / "oga_100_sfx1" / "bell_02.ogg"
    spell = CC0_ROOT / "oga_80_rpg" / "spell_01.ogg"
    swish = CC0_ROOT / "oga_whoosh_cc0" / "swishes" / "swish-6.wav"
    for p in (gong, bell, spell, swish):
        assert p.exists(), f"Missing required source: {p}"

    raw_mix = tmp / "convergence_raw.wav"
    filter_complex = (
        "[0:a]aresample=44100,atrim=0:1.05,highpass=f=85,lowpass=f=3200,"
        "afade=t=out:st=0.68:d=0.36,volume=0.62[s0];"
        "[1:a]aresample=44100,atrim=0:0.85,highpass=f=600,adelay=30|30,"
        "afade=t=out:st=0.52:d=0.32,volume=0.72[s1];"
        "[2:a]aresample=44100,atrim=0:0.95,highpass=f=220,adelay=15|15,"
        "afade=t=out:st=0.62:d=0.32,volume=0.68[s2];"
        "[3:a]aresample=44100,atrim=0:0.42,highpass=f=400,"
        "afade=t=out:st=0.22:d=0.19,volume=0.45[s3];"
        "[s0][s1][s2][s3]amix=inputs=4:duration=longest:normalize=0,"
        "highpass=f=36,atrim=0:1.12,afade=t=out:st=0.88:d=0.24,"
        "alimiter=limit=0.84:attack=3:release=50[out]"
    )
    run_ffmpeg([
        "-i", str(gong),
        "-i", str(bell),
        "-i", str(spell),
        "-i", str(swish),
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "pcm_s16le",
        str(raw_mix),
    ])
    return normalize_peak_wav(raw_mix, SFX_DIR / "convergence-burst.wav", target_dbfs=-2.2)


def main() -> None:
    assert FFMPEG.exists(), f"FFmpeg missing at {FFMPEG}"
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        report = {
            "skybreaker": master_skybreaker_voice(tmp),
            "combat-hit-confirm": master_hit_confirm(tmp),
            "combat-wall-slam": master_wall_slam(tmp),
            "convergence-burst": master_convergence_burst(tmp),
        }
    print(json.dumps(report, indent=2))
    for name, m in report.items():
        assert m["clippedSamples"] == 0, f"{name} clipped!"
        assert m["peakDbfs"] <= -1.5, f"{name} peak too hot: {m['peakDbfs']}"
        assert m["peakSample"] > 1000, f"{name} too quiet!"


if __name__ == "__main__":
    main()
