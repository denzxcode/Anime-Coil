"""
Anime Coil 2.2 — ElevenLabs Milestone B Flagship SFX Completion (6 surgical stems).
Appends directly into assets/audio-pilot-v21/sfx-manifest.json and outputs mastered 44.1kHz WAVs
to public/audio/sfx-v21/.

Uses eleven_text_to_sound_v3 for all one-shots/cinematic stems, and eleven_text_to_sound_v2 with
loop=True for the seamless Crimson Torii Courtyard dusk ambience (per official ElevenLabs SFX v3 docs).
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
import urllib.request
import wave
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "audio" / "sfx-v21"
MANIFEST_PATH = ROOT / "assets" / "audio-pilot-v21" / "sfx-manifest.json"
API_URL = "https://api.elevenlabs.io/v1/sound-generation"

NEW_STEMS = [
    {
        "id": "orb-collect-1",
        "gameplay_event": "collect (Orb pickup variation A)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 0.5,
        "prompt_influence": 0.30,
        "loop": False,
        "target_peak_db": -3.2,
        "text": (
            "Tiny crystalline energy pickup, soft bright glass chime attack, delicate "
            "warm harmonic sparkle and immediate clean 250ms decay. Satisfying understated "
            "arcade game feedback designed for frequent repetition, no harsh beeping, no music, no voice."
        ),
    },
    {
        "id": "orb-collect-2",
        "gameplay_event": "collect (Orb pickup variation B / high-value orb)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 0.5,
        "prompt_influence": 0.30,
        "loop": False,
        "target_peak_db": -3.0,
        "text": (
            "Delicate radiant spirit orb chime, slightly brighter twin bell harmonic glint "
            "with airy crystalline shimmer and crisp clean decay. Understated tactile game "
            "pickup feedback, dry close perspective, no harsh electronics, no music, no voice."
        ),
    },
    {
        "id": "ui-select",
        "gameplay_event": "select (Nintendo-tactile UI click & fighter selection)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 0.5,
        "prompt_influence": 0.35,
        "loop": False,
        "target_peak_db": -3.5,
        "text": (
            "Crisp tactile wooden lacquer click blended with a tiny bright ceramic bell pop, "
            "ultra-clean immediate transient and 140ms dry decay. Playful modern console UI "
            "selection sound, isolated close perspective, no reverb tail, no music, no voice."
        ),
    },
    {
        "id": "ult-fox-charge",
        "gameplay_event": "nuke:fox (Nine-Tail Fox Spirit Bomb suspense & chakra compression)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 3.2,
        "prompt_influence": 0.35,
        "loop": False,
        "target_peak_db": -2.0,
        "text": (
            "Supernatural fire and gravitational energy sphere gathering immense power: "
            "air violently drawn inward, deep pulsating sub-bass pressure rising steadily, "
            "crackling blazing chakra sparks tightening into an intense strained pitch before "
            "abruptly cutting into tense stillness. Cinematic anime game SFX, no music, no voice."
        ),
    },
    {
        "id": "ult-fox-detonation",
        "gameplay_event": "blast:fox (Nine-Tail Fox Spirit Bomb catastrophic detonation)",
        "model_id": "eleven_text_to_sound_v3",
        "duration_seconds": 2.8,
        "prompt_influence": 0.38,
        "loop": False,
        "target_peak_db": -1.2,
        "text": (
            "Sudden sharp vacuum implosion snapping immediately into a colossal supernatural "
            "fire-chakra explosion: razor-sharp initial crack, monumental low-frequency ground "
            "shockwave pressure blast, roaring turbulent flame column and tearing air roar. "
            "Isolated cinematic game sound effect, wide powerful perspective, no music, no voice."
        ),
    },
    {
        "id": "shrine-dusk-ambience",
        "gameplay_event": "ambience:shrine (Crimson Torii Courtyard seamless dusk soundscape)",
        "model_id": "eleven_text_to_sound_v2",
        "duration_seconds": 8.0,
        "prompt_influence": 0.30,
        "loop": True,
        "target_peak_db": -8.5,
        "text": (
            "Quiet wooded Japanese mountain shrine courtyard at autumn dusk, gentle breeze "
            "moving softly through mature cedar and maple trees, subtle rustling dry leaves, "
            "very sparse distant twilight crickets. Peaceful natural atmospheric bed, wide "
            "subtle depth, no music, no voices, no loud foreground transients."
        ),
    },
]


def call_elevenlabs(api_key: str, stem: dict) -> bytes:
    url = f"{API_URL}?output_format=pcm_44100"
    body = {
        "text": stem["text"],
        "model_id": stem["model_id"],
        "duration_seconds": stem["duration_seconds"],
        "prompt_influence": stem["prompt_influence"],
    }
    if stem.get("loop"):
        body["loop"] = True
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/octet-stream",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def master_pcm(raw: bytes, sample_rate: int, expected_duration: float, target_peak_db: float, is_loop: bool, out_path: Path) -> dict:
    total = len(raw) // 2
    channels = 2 if abs((total / 2) / sample_rate - expected_duration) < abs((total / sample_rate) - expected_duration) else 1
    samples = list(struct.unpack(f"<{total}h", raw[: total * 2]))
    if channels == 2:
        samples = [(samples[i] + samples[i + 1]) * 0.5 for i in range(0, len(samples) - 1, 2)]
    else:
        samples = [float(s) for s in samples]

    orig_dur = len(samples) / sample_rate
    start, end = 0, len(samples)
    if not is_loop:
        raw_peak = max(abs(s) for s in samples) or 1.0
        for i, s in enumerate(samples):
            if abs(s) >= raw_peak * 0.015:
                start = max(0, i - int(sample_rate * 0.006))
                break
        for i in range(len(samples) - 1, start, -1):
            if abs(samples[i]) >= raw_peak * 0.008:
                end = min(len(samples), i + int(sample_rate * 0.035))
                break
        trimmed = samples[start:end]
        if len(trimmed) < int(sample_rate * 0.1):
            trimmed = samples
    else:
        trimmed = samples

    # 28Hz DC/rumble high-pass
    hp = []
    px = py = 0.0
    for x in trimmed:
        y = 0.996 * (py + x - px)
        hp.append(y)
        px, py = x, y

    if not is_loop:
        fi = min(int(sample_rate * 0.003), len(hp) // 8)
        for i in range(fi):
            hp[i] *= i / max(1, fi)
        fo = min(int(sample_rate * 0.035), len(hp) // 4)
        for i in range(fo):
            hp[len(hp) - 1 - i] *= 0.5 * (1.0 - math.cos(math.pi * (i / max(1, fo))))
    else:
        # Seamless 120ms equal-power crossfade overlap at loop seam
        xf = min(int(sample_rate * 0.12), len(hp) // 8)
        body = hp[:-xf]
        for i in range(xf):
            t = i / max(1, xf)
            body[i] = body[i] * math.sin(t * math.pi * 0.5) + hp[len(body) + i] * math.cos(t * math.pi * 0.5)
        hp = body

    peak = max(abs(s) for s in hp) or 1.0
    gain = (32767.0 * (10.0 ** (target_peak_db / 20.0))) / peak
    out_ints = [max(-32767, min(32767, int(round(s * gain)))) for s in hp]

    out_peak = max(abs(s) for s in out_ints) / 32767.0
    rms = math.sqrt(sum((s / 32767.0) ** 2 for s in out_ints) / len(out_ints))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack(f"<{len(out_ints)}h", *out_ints))

    return {
        "format": "wav_pcm16_44100_mono",
        "loop": is_loop,
        "original_duration_s": round(orig_dur, 3),
        "mastered_duration_s": round(len(out_ints) / sample_rate, 3),
        "trimmed_lead_ms": round((start / sample_rate) * 1000.0, 1),
        "trimmed_tail_ms": round(((len(samples) - end) / sample_rate) * 1000.0, 1),
        "peak_dbfs": round(20.0 * math.log10(max(1e-6, out_peak)), 2),
        "rms_dbfs": round(20.0 * math.log10(max(1e-6, rms)), 2),
        "file_bytes": out_path.stat().st_size,
    }


def main() -> int:
    api_key = os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("XI_API_KEY")
    if not api_key:
        print("ERROR: ELEVENLABS_API_KEY not set", file=sys.stderr)
        return 1

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    existing = {s["id"]: i for i, s in enumerate(manifest["stems"])}

    for stem in NEW_STEMS:
        assert len(stem["text"]) < 450
        print(f"Generating {stem['id']} ({stem['model_id']}, {stem['duration_seconds']}s, loop={stem['loop']})...")
        raw = call_elevenlabs(api_key, stem)
        out_file = OUT_DIR / f"{stem['id']}.wav"
        metrics = master_pcm(raw, 44100, stem["duration_seconds"], stem["target_peak_db"], stem["loop"], out_file)
        entry = {
            "id": stem["id"],
            "gameplayEvent": stem["gameplay_event"],
            "modelId": stem["model_id"],
            "outputFormatRequested": "pcm_44100",
            "durationSecondsRequested": stem["duration_seconds"],
            "promptInfluence": stem["prompt_influence"],
            "loop": stem["loop"],
            "promptChars": len(stem["text"]),
            "prompt": stem["text"],
            "assetPath": f"public/audio/sfx-v21/{stem['id']}.wav",
            "selected": True,
            "metrics": metrics,
        }
        if stem["id"] in existing:
            manifest["stems"][existing[stem["id"]]] = entry
        else:
            manifest["stems"].append(entry)
        print(f"  OK -> {entry['assetPath']} ({metrics})")

    manifest["updatedAt"] = datetime.now(timezone.utc).isoformat()
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Updated manifest ({len(manifest['stems'])} stems): {MANIFEST_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
