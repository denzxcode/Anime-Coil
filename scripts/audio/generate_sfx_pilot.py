"""
Anime Coil 2.1 — ElevenLabs SFX v3 Representative Sound Pack Producer & Mastering Pipeline.

Follows the official ElevenLabs Text-to-Sound Effects API:
  POST https://api.elevenlabs.io/v1/sound-generation
  model_id: "eleven_text_to_sound_v3"

Features:
- Concrete acoustic prompts (<450 chars) with strict isolation instructions.
- Per-stem duration & prompt_influence matched to actual in-game ability timing.
- Requests raw PCM 44.1kHz (falling back cleanly to mp3_44100_128 if plan restricts PCM).
- Masters PCM stems in Python: trims leading/trailing silence (8ms pre-roll), applies
  1-pole high-pass rumble guard (32Hz) where appropriate, normalizes peak to -1.5 dBFS,
  applies smooth cosine fade-out to prevent end-of-clip clicks, and writes 16-bit WAV.
- Emits complete production manifest at assets/audio-pilot-v21/sfx-manifest.json.
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
import urllib.error
import urllib.request
import wave
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "audio" / "sfx-v21"
MANIFEST_PATH = ROOT / "assets" / "audio-pilot-v21" / "sfx-manifest.json"
API_URL = "https://api.elevenlabs.io/v1/sound-generation"

# Representative 8-stem pilot pack covering all 4 normal abilities, Graze Surge,
# and two contrasting post-explosion ultimate aftermath tails.
STEMS = [
    {
        "id": "fox-rush-cast",
        "gameplay_event": "ability:ember (Kitsu Fox Rush cast & sprint ignition)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 1.6,
        "prompt_influence": 0.35,
        "target_peak_db": -1.8,
        "text": (
            "Sharp ignition burst of focused flame jet followed by a fast, airy whoosh "
            "accelerating forward, crisp crackling ember sparks in the high mids, warm "
            "tight low-end thump on attack, fading cleanly into hot rushing wind. "
            "Close studio perspective, dry, isolated sound effect, no music, no voice, no dialogue."
        ),
    },
    {
        "id": "ki-cannon-fire",
        "gameplay_event": "ki-launch:nova (Kairo Ki Cannon plasma lance discharge)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 1.1,
        "prompt_influence": 0.35,
        "target_peak_db": -1.6,
        "text": (
            "Tight 150ms high-voltage capacitor whine snapping immediately into a punchy "
            "directed plasma energy beam discharge, crackling electric static arcs with a "
            "clean focused midrange laser resonance and short dry metallic tail. "
            "Close punchy perspective, isolated sound effect, no music, no voice, no ambience."
        ),
    },
    {
        "id": "ki-cannon-impact",
        "gameplay_event": "ki-impact:nova (Kairo Ki Cannon kinetic impact & electric scatter)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 1.2,
        "prompt_influence": 0.35,
        "target_peak_db": -1.5,
        "text": (
            "Hard kinetic plasma shockwave punch on concrete, crisp instantaneous crack "
            "with tight sub-bass thump followed immediately by scattered high-voltage "
            "electric sparks sizzling and decaying rapidly. Close dry perspective, "
            "isolated sound effect, no music, no voice, no crowd."
        ),
    },
    {
        "id": "elastic-twist",
        "gameplay_event": "ability:cloud (Pomu Elastic Twist agile snap & cartoon air-whip)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 1.3,
        "prompt_influence": 0.35,
        "target_peak_db": -2.0,
        "text": (
            "Taut thick rubber band stretching rapidly then snapping into a crisp agile "
            "air-whip swoosh with a short pressurized steam puff release, clean playful "
            "midrange elastic resonance, snappy attack and fast decay. Dry studio perspective, "
            "isolated sound effect, no music, no voice, no background noise."
        ),
    },
    {
        "id": "infinity-veil",
        "gameplay_event": "ability:eclipse (Shiro Infinity Veil spatial barrier expansion)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 2.2,
        "prompt_influence": 0.35,
        "target_peak_db": -2.2,
        "text": (
            "Deep resonant crystalline bell harmonic expanding outward into a shimmering "
            "spatial force-field dome, low controlled sub-bass gravity pressure hum with "
            "delicate glass-like high-frequency refraction waves gently tapering out. "
            "Clean stereo studio perspective, isolated sound effect, no music, no voice."
        ),
    },
    {
        "id": "graze-surge",
        "gameplay_event": "graze (Player high-speed near-miss coil graze reward)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 0.7,
        "prompt_influence": 0.30,
        "target_peak_db": -2.4,
        "text": (
            "Ultra-fast razor air-slice zip past the ear paired with a bright metallic "
            "electric spark glint and crisp upward harmonic chime, immediate transient "
            "attack and clean 400ms tail. Close dry perspective, isolated sound effect, "
            "no music, no voice, no ambience."
        ),
    },
    {
        "id": "ult-aftermath-fire",
        "gameplay_event": "blast-aftermath:fox|skybreaker (Post-explosion crater ember & debris settle)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 4.2,
        "prompt_influence": 0.35,
        "target_peak_db": -2.5,
        "text": (
            "Post-explosion aftermath tail: heavy low seismic rumble dissipating across "
            "open asphalt, scattered gravel and concrete debris pebbles tumbling and "
            "settling, layered with warm crackling fire embers and slow rising hot wind "
            "fading smoothly to silence. Wide outdoor perspective, isolated sound effect, "
            "no music, no voice, no sirens."
        ),
    },
    {
        "id": "ult-aftermath-void",
        "gameplay_event": "blast-aftermath:purple|spirit (Post-explosion ionized vacuum & spatial decay)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 4.2,
        "prompt_influence": 0.35,
        "target_peak_db": -2.5,
        "text": (
            "Post-explosion energy aftermath tail: deep sub-bass vacuum pressure slowly "
            "releasing, delicate ionized plasma crackles and eerie glass-like spatial "
            "refraction shimmer decaying gradually into stillness. Wide atmospheric "
            "perspective, clean isolated sound effect, no music, no voice, no dialogue."
        ),
    },
]


def call_elevenlabs(api_key: str, stem: dict, output_format: str) -> bytes:
    url = f"{API_URL}?output_format={output_format}"
    payload = json.dumps(
        {
            "text": stem["text"],
            "model_id": stem["model_id"],
            "duration_seconds": stem["duration_seconds"],
            "prompt_influence": stem["prompt_influence"],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/octet-stream",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def master_pcm_to_wav(raw: bytes, sample_rate: int, expected_duration: float, target_peak_db: float, out_path: Path) -> dict:
    total_samples = len(raw) // 2
    # Auto-detect channel count by comparing total frames to expected duration.
    mono_dur = total_samples / sample_rate
    channels = 2 if abs((total_samples / 2) / sample_rate - expected_duration) < abs(mono_dur - expected_duration) else 1
    samples = list(struct.unpack(f"<{total_samples}h", raw[: total_samples * 2]))
    if channels == 2:
        # Downmix cleanly to mono for lightweight, phase-coherent web SFX playback.
        samples = [(samples[i] + samples[i + 1]) * 0.5 for i in range(0, len(samples) - 1, 2)]
    else:
        samples = [float(s) for s in samples]

    orig_dur = len(samples) / sample_rate
    if not samples:
        raise RuntimeError("Empty PCM response")

    # Find peak for thresholded silence trim.
    raw_peak = max(abs(s) for s in samples) or 1.0
    lead_thresh = raw_peak * 0.015  # ~ -36 dB below peak
    tail_thresh = raw_peak * 0.008  # ~ -42 dB below peak

    start = 0
    for i, s in enumerate(samples):
        if abs(s) >= lead_thresh:
            start = max(0, i - int(sample_rate * 0.008))  # 8ms pre-roll
            break

    end = len(samples)
    for i in range(len(samples) - 1, start, -1):
        if abs(samples[i]) >= tail_thresh:
            end = min(len(samples), i + int(sample_rate * 0.045))
            break

    trimmed = samples[start:end]
    if len(trimmed) < int(sample_rate * 0.12):
        trimmed = samples

    # Simple DC-offset removal + subtle 1-pole highpass (~28 Hz) to eliminate subsonic mud.
    alpha = 0.996
    hp = []
    prev_x = 0.0
    prev_y = 0.0
    for x in trimmed:
        y = alpha * (prev_y + x - prev_x)
        hp.append(y)
        prev_x = x
        prev_y = y

    # Smooth 4ms fade-in & 45ms cosine fade-out for click-free triggers and tails.
    fade_in = min(int(sample_rate * 0.004), len(hp) // 8)
    for i in range(fade_in):
        hp[i] *= i / max(1, fade_in)
    fade_out = min(int(sample_rate * 0.045), len(hp) // 4)
    for i in range(fade_out):
        idx = len(hp) - 1 - i
        hp[idx] *= 0.5 * (1.0 - math.cos(math.pi * (i / max(1, fade_out))))

    # Normalize to target peak dBFS.
    peak = max(abs(s) for s in hp) or 1.0
    target_amp = 32767.0 * (10.0 ** (target_peak_db / 20.0))
    gain = target_amp / peak
    out_ints = [max(-32767, min(32767, int(round(s * gain)))) for s in hp]

    out_peak = max(abs(s) for s in out_ints) / 32767.0
    rms = math.sqrt(sum((s / 32767.0) ** 2 for s in out_ints) / len(out_ints))
    peak_db = 20.0 * math.log10(max(1e-6, out_peak))
    rms_db = 20.0 * math.log10(max(1e-6, rms))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack(f"<{len(out_ints)}h", *out_ints))

    return {
        "format": "wav_pcm16_44100_mono",
        "source_channels": channels,
        "original_duration_s": round(orig_dur, 3),
        "mastered_duration_s": round(len(out_ints) / sample_rate, 3),
        "trimmed_lead_ms": round((start / sample_rate) * 1000.0, 1),
        "trimmed_tail_ms": round(((len(samples) - end) / sample_rate) * 1000.0, 1),
        "peak_dbfs": round(peak_db, 2),
        "rms_dbfs": round(rms_db, 2),
        "file_bytes": out_path.stat().st_size,
    }


def main() -> int:
    api_key = os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("XI_API_KEY")
    if not api_key:
        print("ERROR: ELEVENLABS_API_KEY is not set.", file=sys.stderr)
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)

    manifest = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "endpoint": API_URL,
        "defaultModel": "eleven_text_to_sound_v3",
        "mastering": {
            "highpassHz": 28,
            "leadPreRollMs": 8,
            "fadeInMs": 4,
            "fadeOutMs": 45,
            "normalization": "per-stem target peak dBFS (-1.5 to -2.5 dBFS)",
        },
        "stems": [],
    }

    for stem in STEMS:
        assert len(stem["text"]) < 450, f"Prompt too long for {stem['id']}: {len(stem['text'])}"
        print(f"Generating {stem['id']} ({stem['duration_seconds']}s, influence={stem['prompt_influence']})...")
        used_format = "pcm_44100"
        try:
            raw = call_elevenlabs(api_key, stem, "pcm_44100")
            out_file = OUT_DIR / f"{stem['id']}.wav"
            metrics = master_pcm_to_wav(raw, 44100, stem["duration_seconds"], stem["target_peak_db"], out_file)
            rel_path = f"public/audio/sfx-v21/{stem['id']}.wav"
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace")
            if err.code in (400, 403) and ("pcm" in body.lower() or "output_format" in body.lower() or "tier" in body.lower()):
                print(f"  PCM restricted on tier ({err.code}); falling back to mp3_44100_128...")
                used_format = "mp3_44100_128"
                raw = call_elevenlabs(api_key, stem, "mp3_44100_128")
                out_file = OUT_DIR / f"{stem['id']}.mp3"
                out_file.write_bytes(raw)
                metrics = {
                    "format": "mp3_44100_128",
                    "mastered_duration_s": stem["duration_seconds"],
                    "file_bytes": out_file.stat().st_size,
                }
                rel_path = f"public/audio/sfx-v21/{stem['id']}.mp3"
            else:
                print(f"  HTTP {err.code} for {stem['id']}: {body}", file=sys.stderr)
                return 1

        entry = {
            "id": stem["id"],
            "gameplayEvent": stem["gameplay_event"],
            "modelId": stem["model_id"],
            "outputFormatRequested": used_format,
            "durationSecondsRequested": stem["duration_seconds"],
            "promptInfluence": stem["prompt_influence"],
            "promptChars": len(stem["text"]),
            "prompt": stem["text"],
            "assetPath": rel_path,
            "selected": True,
            "metrics": metrics,
        }
        manifest["stems"].append(entry)
        print(f"  OK -> {rel_path} ({metrics})")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Wrote manifest: {MANIFEST_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
