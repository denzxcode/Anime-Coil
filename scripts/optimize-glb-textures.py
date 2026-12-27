"""Losslessly recompress the PNG textures inside GLB files.

Usage: python3 scripts/optimize-glb-textures.py public/assets/heads/*/*.glb ...

Every pixel is compared before a texture is replaced, a fully opaque alpha
channel is dropped, and meshes, materials and metadata are left as they are.
Needs Pillow and NumPy.
"""
import io
import json
import struct
import sys
import zlib

import numpy as np
from PIL import Image


def encode_png(image):
    """Return the smallest PNG over every fixed row filter, the adaptive filter and zlib strategy."""
    pixels = np.asarray(image, dtype=np.int16)
    height, width, channels = pixels.shape
    left = np.zeros_like(pixels); left[:, 1:] = pixels[:, :-1]
    up = np.zeros_like(pixels); up[1:] = pixels[:-1]
    corner = np.zeros_like(pixels); corner[1:, 1:] = pixels[:-1, :-1]
    estimate = left + up - corner
    da, db, dc = abs(estimate - left), abs(estimate - up), abs(estimate - corner)
    paeth = np.where((da <= db) & (da <= dc), left, np.where(db <= dc, up, corner))
    rows = [((pixels - guess) & 255).astype(np.uint8).reshape(height, -1)
            for guess in (0, left, up, (left + up) >> 1, paeth)]
    cost = np.stack([np.minimum(r.astype(int), 256 - r.astype(int)).sum(1) for r in rows])
    picks = [np.full(height, i) for i in range(5)] + [cost.argmin(0)]
    best = None
    for pick in picks:
        raw = b"".join(bytes([k]) + rows[k][y].tobytes() for y, k in enumerate(pick))
        for strategy in (zlib.Z_DEFAULT_STRATEGY, zlib.Z_FILTERED):
            packer = zlib.compressobj(9, zlib.DEFLATED, 15, 9, strategy)
            data = packer.compress(raw) + packer.flush()
            if best is None or len(data) < len(best):
                best = data

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", width, height, 8, 6 if channels == 4 else 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", best) + chunk(b"IEND", b"")


def optimize(path):
    blob = open(path, "rb").read()
    json_size = struct.unpack("<I", blob[12:16])[0]
    doc = json.loads(blob[20:20 + json_size])
    binary = blob[28 + json_size:]
    parts = [binary[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    for image in doc.get("images", []):
        if image.get("mimeType") != "image/png" or "bufferView" not in image:
            continue
        old = parts[image["bufferView"]]
        source = Image.open(io.BytesIO(old))
        # An sRGB tag means the same as no tag in a browser. Any other colour tag is left alone.
        tagged = "icc_profile" in source.info or ("gamma" in source.info and "srgb" not in source.info)
        if source.mode not in ("RGB", "RGBA") or tagged:
            continue
        rgba = np.asarray(source.convert("RGBA"))
        slim = source.convert("RGB") if (rgba[..., 3] == 255).all() else source
        new = encode_png(slim)
        if len(new) >= len(old):
            continue
        assert np.array_equal(np.asarray(Image.open(io.BytesIO(new)).convert("RGBA")), rgba), path
        parts[image["bufferView"]] = new
    packed = bytearray()
    for view, part in zip(doc["bufferViews"], parts):
        packed += b"\0" * (-len(packed) % 4)
        view["byteOffset"], view["byteLength"] = len(packed), len(part)
        packed += part
    doc["buffers"][0]["byteLength"] = len(packed)
    packed += b"\0" * (-len(packed) % 4)
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    result = (struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(packed))
              + struct.pack("<I4s", len(text), b"JSON") + text
              + struct.pack("<I4s", len(packed), b"BIN\0") + packed)
    if len(result) < len(blob):
        open(path, "wb").write(result)
    print(f"{path}: {len(blob)} -> {min(len(result), len(blob))} bytes")


for name in sys.argv[1:]:
    optimize(name)
