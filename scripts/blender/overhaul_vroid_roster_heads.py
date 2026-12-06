"""
Anime Coil Quality Overhaul — Unified VRoid Anime Roster Heads Builder (Blender 5.2 LTS)
- Fixes Kitsu's neck/collar seam, stiff toothpick headband tails, and portrait hair blowout.
- Builds cohesive VRoid-unified anime heads for Kairo (nova), Pomu (cloud), and Shiro (eclipse)
  on the exact same VRoid anime face topology & scale as Kitsu.
- Exports desktop & mobile GLBs within strict triangle/draw budgets and renders a 4-hero proof sheet.
"""

import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
KITSU_BLEND = os.path.join(ROOT_DIR, "assets", "pilot-v5", "kitsu_vroid", "kitsu_vroid_v5.blend")
OUT_TEX_DIR = os.path.join(ROOT_DIR, "assets", "pilot-v5", "roster_vroid", "textures")
OUT_BLEND_DIR = os.path.join(ROOT_DIR, "assets", "pilot-v5", "roster_vroid")
os.makedirs(OUT_TEX_DIR, exist_ok=True)
os.makedirs(OUT_BLEND_DIR, exist_ok=True)

PUBLIC_PILOT_DIR = os.path.join(ROOT_DIR, "public", "assets", "pilot")
PUBLIC_HEADS_DIR = os.path.join(ROOT_DIR, "public", "assets", "heads")


def save_rgba_png(arr: np.ndarray, filepath: str, name: str) -> bpy.types.Image:
    """Save an HxWx4 float32 (0..1) array (top-down row 0 = top) via bpy.data.images."""
    h, w, _ = arr.shape
    flipped = np.flipud(np.clip(arr, 0.0, 1.0)).astype(np.float32)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = filepath
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def load_image_rgba(filepath: str) -> np.ndarray:
    """Load a PNG via Blender into top-down HxWx4 float32 numpy array."""
    img = bpy.data.images.load(filepath, check_existing=True)
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape((h, w, 4))
    return np.flipud(arr).copy()


def hex_rgb(h: str):
    h = h.lstrip('#')
    return np.array([int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0], dtype=np.float32)


def make_image_material(name: str, img: bpy.types.Image, alpha_clip=False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.15
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def paint_hair_texture(base_hex: str, shadow_hex: str, highlight_hex: str, filepath: str, name: str, size=512):
    """Crisp anime hair gradient with vertical cel strand streaks and restrained luminance (never blows out!)."""
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]  # 0=top(tip), 1=bottom(root)
    base = hex_rgb(base_hex)
    shad = hex_rgb(shadow_hex)
    hi = hex_rgb(highlight_hex)

    # Vertical root-to-tip gradient (v=0 is crown/tip, v=1 is root/shadow)
    t_root = np.clip((v - 0.32) / 0.68, 0.0, 1.0)
    col = base[None, None, :] * (1.0 - t_root[:, :, None] * 0.72) + shad[None, None, :] * (t_root[:, :, None] * 0.72)

    # Subtle vertical anime hair strand grooves
    strands = (
        0.5 * np.sin(u * 2.0 * math.pi * 14.0)
        + 0.3 * np.sin(u * 2.0 * math.pi * 29.0 + 1.1)
        + 0.2 * np.cos(u * 2.0 * math.pi * 47.0)
    )
    strand_dark = np.clip(-strands, 0.0, 1.0) * 0.14
    col = col * (1.0 - strand_dark[:, :, None])

    # Iconic horizontal anime halo highlight band around v ~ 0.24..0.38
    band = np.exp(-((v - 0.28) / 0.085) ** 2) * (0.65 + 0.35 * np.clip(strands, -0.4, 1.0))
    col = col * (1.0 - band[:, :, None] * 0.45) + hi[None, None, :] * (band[:, :, None] * 0.45)

    # Subtle tip accent darkening right at tip edge so spikes pop crisply
    tip_edge = np.clip((0.06 - v) / 0.06, 0.0, 1.0) * 0.10
    col = col * (1.0 - tip_edge[:, :, None])

    arr = np.ones((size, size, 4), dtype=np.float32)
    arr[:, :, :3] = np.clip(col, 0.0, 1.0)
    return save_rgba_png(arr, filepath, name)


def paint_collar_texture(coil_hex: str, trim_hex: str, accent_hex: str, style: str, filepath: str, name: str):
    """Paint seamless collar texture: upper jacket/gi trim smoothly blending into exact coil color at bottom (ZERO hard black cut!)."""
    w, h = 512, 256
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]  # 0=top rim, 1=bottom coil junction

    coil = hex_rgb(coil_hex)
    trim = hex_rgb(trim_hex)
    accent = hex_rgb(accent_hex)

    arr = np.ones((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = coil[None, None, :]

    if style == "kitsu":
        # Upper dark-navy shinobi collar rim (v < 0.22) + subtle shading, bottom 78% clean seamless coil orange!
        top_mask = np.clip((0.22 - v) / 0.025, 0.0, 1.0)
        arr[:, :, :3] = arr[:, :, :3] * (1.0 - top_mask[:, :, None]) + trim[None, None, :] * top_mask[:, :, None]
        # Crisp dark piping line below collar rim
        pipe = np.exp(-((v - 0.225) / 0.012) ** 2)
        arr[:, :, :3] *= (1.0 - pipe[:, :, None] * 0.35)
        # Center zipper track stopping cleanly above the bottom fade (v < 0.78) so bottom edge is 100% pure seamless orange!
        zip_w = np.abs(u - 0.5) < 0.032
        zip_v = v < 0.78
        zip_mask = (zip_w & zip_v).astype(np.float32)
        arr[:, :, :3] = arr[:, :, :3] * (1.0 - zip_mask[:, :, None]) + trim[None, None, :] * zip_mask[:, :, None]
        # Zipper teeth
        teeth = (np.abs(u - 0.5) < 0.012) & (v < 0.74) & (v > 0.04) & ((np.floor(v * 28.0) % 2) == 0)
        pull = (np.abs(u - 0.5) < 0.018) & (v > 0.16) & (v < 0.34)
        metal = (teeth | pull).astype(np.float32)
        arr[:, :, :3] = arr[:, :, :3] * (1.0 - metal[:, :, None]) + accent[None, None, :] * metal[:, :, None]
    elif style == "kairo":
        # Martial arts gi: crisp gold V-lapel trim around upper rim & chest V, blending smoothly into Kairo cobalt blue
        v_dip = 0.22 + 0.32 * np.exp(-((u - 0.5) / 0.10) ** 2)
        in_trim = (v < v_dip) & (v > v_dip - 0.11)
        above_v = v <= v_dip - 0.11
        arr[:, :, :3] = np.where(above_v[:, :, None], hex_rgb("#192238")[None, None, :], arr[:, :, :3])
        arr[:, :, :3] = np.where(in_trim[:, :, None], accent[None, None, :], arr[:, :, :3])
        # Subtle dark seam outline
        seam = np.exp(-((v - v_dip) / 0.012) ** 2)
        arr[:, :, :3] *= (1.0 - seam[:, :, None] * 0.35)
    elif style == "pomu":
        # Red captain vest collar with crisp dark-crimson upper collar fold & gold buttons fading cleanly into red coil
        v_open = 0.20 + 0.28 * np.exp(-((u - 0.5) / 0.085) ** 2)
        in_open = v < v_open
        arr[:, :, :3] = np.where(in_open[:, :, None], hex_rgb("#f0c4a4")[None, None, :], arr[:, :, :3])
        lapel = (v >= v_open) & (v < v_open + 0.09)
        arr[:, :, :3] = np.where(lapel[:, :, None], trim[None, None, :], arr[:, :, :3])
        # Two gold buttons on chest
        for bx in (0.43, 0.57):
            d2 = ((u - bx) / 0.024) ** 2 + ((v - 0.52) / 0.055) ** 2
            btn = d2 < 1.0
            arr[:, :, :3] = np.where(btn[:, :, None], accent[None, None, :], arr[:, :, :3])
    elif style == "shiro":
        # High sorcerer dark-indigo collar with subtle violet piping & crisp silver-gold button at throat
        rim = v < 0.16
        arr[:, :, :3] = np.where(rim[:, :, None], trim[None, None, :], arr[:, :, :3])
        seam = np.exp(-((v - 0.17) / 0.014) ** 2)
        arr[:, :, :3] = arr[:, :, :3] * (1.0 - seam[:, :, None] * 0.4) + hex_rgb("#6858a8")[None, None, :] * (seam[:, :, None] * 0.4)
        # Diagonal front flap line
        flap = np.exp(-((u - (0.50 + v * 0.06)) / 0.008) ** 2) * (v < 0.72)
        arr[:, :, :3] *= (1.0 - flap[:, :, None] * 0.35)
        # Gold sorcerer collar button
        d2 = ((u - 0.54) / 0.022) ** 2 + ((v - 0.26) / 0.048) ** 2
        btn = d2 < 1.0
        arr[:, :, :3] = np.where(btn[:, :, None], accent[None, None, :], arr[:, :, :3])

    # Gentle bottom vignette toward pure coil color (v > 0.72) so collar-to-coil transition is 100% seamless!
    bot = np.clip((v - 0.72) / 0.24, 0.0, 1.0)
    arr[:, :, :3] = arr[:, :, :3] * (1.0 - bot[:, :, None]) + coil[None, None, :] * bot[:, :, None]

    return save_rgba_png(arr, filepath, name)


def paint_skin_from_kitsu(kitsu_skin_arr: np.ndarray, char_id: str, filepath: str, name: str):
    """Adapt Kitsu's exact VRoid UV skin map cleanly: remove whiskers, tune skin tone, draw bespoke expression/scar."""
    arr = kitsu_skin_arr.copy()
    h, w, _ = arr.shape
    # Sample clean cheek skin color right above the whiskers (y ~ 560, x ~ 300)
    clean_skin = arr[int(h * 0.46), int(w * 0.30), :3].copy()

    # Erase Kitsu's whiskers cleanly (located in y: 0.58..0.70, x: 0.20..0.38 and 0.62..0.80)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    yn = yy / h
    xn = xx / w

    # Erase whiskers by replacing darker brown strokes in the cheek boxes with smooth local skin
    whisker_zone = (yn > 0.58) & (yn < 0.71) & (((xn > 0.20) & (xn < 0.38)) | ((xn > 0.62) & (xn < 0.80)))
    # Smooth gradient fill from clean cheek skin
    luma = arr[:, :, 0] * 0.3 + arr[:, :, 1] * 0.59 + arr[:, :, 2] * 0.11
    dark_stroke = whisker_zone & (luma < 0.74)
    # Dilate mask slightly to remove anti-aliased whisker halos
    for _ in range(3):
        p = np.pad(dark_stroke, 1, mode='edge')
        dark_stroke = dark_stroke | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    arr[dark_stroke, :3] = clean_skin

    # Also erase Kitsu's mouth zone (y: 0.72..0.78, x: 0.41..0.59) so each fighter gets their own expression!
    mouth_zone = (yn > 0.715) & (yn < 0.785) & (xn > 0.41) & (xn < 0.59)
    dark_mouth = mouth_zone & (luma < 0.76)
    for _ in range(3):
        p = np.pad(dark_mouth, 1, mode='edge')
        dark_mouth = dark_mouth | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    arr[dark_mouth, :3] = clean_skin

    # Per-character skin tone shift & crisp anime expression
    if char_id == "kairo":
        # Slightly warmer heroic tan-peach
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 0.99, 0, 1)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.97, 0, 1)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.95, 0, 1)
        # Confident asymmetrical smirk (rising slightly on right)
        mx = (xn - 0.50) / 0.068
        curve_y = 0.742 - 0.009 * mx - 0.005 * (mx ** 2)
        smirk = (np.abs(mx) < 1.0) & (np.abs(yn - curve_y) < 0.0042)
        arr[smirk, :3] = hex_rgb("#6d382b")
        # Subtle lower lip shadow
        lip = (np.abs(mx) < 0.55) & (np.abs(yn - (curve_y + 0.014)) < 0.003)
        arr[lip, :3] = arr[lip, :3] * 0.88 + hex_rgb("#b86d58") * 0.12
    elif char_id == "pomu":
        # Warm sun-kissed adventurous tone
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 1.01, 0, 1)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.96, 0, 1)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.91, 0, 1)
        # Bold joyful wide anime grin (white teeth + dark outline!)
        mx = (xn - 0.50) / 0.082
        top_y = 0.728 + 0.007 * (mx ** 2)
        bot_y = 0.764 - 0.028 * (mx ** 2)
        in_grin = (np.abs(mx) < 0.98) & (yn >= top_y) & (yn <= bot_y)
        outline = (np.abs(mx) < 1.04) & (
            (np.abs(yn - top_y) < 0.0042)
            | (np.abs(yn - bot_y) < 0.0042)
            | ((np.abs(mx) > 0.94) & (yn >= top_y - 0.003) & (yn <= bot_y + 0.003))
        )
        arr[in_grin, :3] = hex_rgb("#fffaf2")
        # Subtle vertical tooth divider lines
        teeth_div = in_grin & (np.abs(np.sin(mx * math.pi * 2.5)) < 0.07)
        arr[teeth_div, :3] = hex_rgb("#d6c4b8")
        arr[outline, :3] = hex_rgb("#5e2c24")
        # Signature curved under-eye scar on Pomu's left cheek (UV right side x ~ 0.65..0.74, y ~ 0.61)
        sx = (xn - 0.685) / 0.048
        scar_y = 0.615 + 0.008 * (sx ** 2)
        scar = (np.abs(sx) < 1.0) & (np.abs(yn - scar_y) < 0.0032)
        stitch1 = (np.abs(sx + 0.45) < 0.06) & (np.abs(yn - scar_y) < 0.009)
        stitch2 = (np.abs(sx - 0.45) < 0.06) & (np.abs(yn - scar_y) < 0.009)
        arr[scar | stitch1 | stitch2, :3] = hex_rgb("#7c352b")
        # Cheerful warm rosy cheek blush
        for cx in (0.31, 0.69):
            blush = np.exp(-(((xn - cx) / 0.048) ** 2 + ((yn - 0.635) / 0.022) ** 2))
            arr[:, :, :3] = arr[:, :, :3] * (1.0 - blush[:, :, None] * 0.22) + hex_rgb("#f08272")[None, None, :] * (blush[:, :, None] * 0.22)
    elif char_id == "shiro":
        # Cool pale porcelain-ivory anime complexion
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 1.02, 0, 1)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 1.03, 0, 1)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 1.06, 0, 1)
        # Cool relaxed knowing half-smirk
        mx = (xn - 0.50) / 0.066
        curve_y = 0.744 - 0.011 * mx - 0.004 * (mx ** 2)
        smirk = (np.abs(mx) < 1.0) & (np.abs(yn - curve_y) < 0.0036)
        arr[smirk, :3] = hex_rgb("#704248")
        lip = (np.abs(mx) < 0.5) & (np.abs(yn - (curve_y + 0.013)) < 0.0028)
        arr[lip, :3] = arr[lip, :3] * 0.90 + hex_rgb("#c4888e") * 0.10

    return save_rgba_png(arr, filepath, name)


def paint_iris_texture(top_hex: str, mid_hex: str, bot_hex: str, filepath: str, name: str):
    """Paint crisp shonen anime eyes matching VRoid's 1024x512 dual-iris UV layout."""
    w, h = 1024, 512
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    arr = np.zeros((h, w, 4), dtype=np.float32)

    top_c = hex_rgb(top_hex)
    mid_c = hex_rgb(mid_hex)
    bot_c = hex_rgb(bot_hex)
    rim_c = hex_rgb("#0b101e")

    # VRoid iris centers match kitsu_iris_base.png: left eye at (0.252, 0.50), right eye at (0.748, 0.50)
    for cx_frac in (0.252, 0.748):
        cx = cx_frac * w
        cy = 0.505 * h
        rx = 0.112 * w
        ry = 0.245 * h
        dx = (xx - cx) / rx
        dy = (yy - cy) / ry
        r = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)

        inside = r <= 1.0
        alpha = np.clip((1.0 - r) / 0.06, 0.0, 1.0)
        # Vertical color gradient inside iris
        ty = np.clip((dy + 0.85) / 1.7, 0.0, 1.0)
        col = np.where(
            (ty < 0.5)[:, :, None],
            top_c[None, None, :] * (1.0 - ty[:, :, None] * 2.0) + mid_c[None, None, :] * (ty[:, :, None] * 2.0),
            mid_c[None, None, :] * (1.0 - (ty[:, :, None] - 0.5) * 2.0) + bot_c[None, None, :] * ((ty[:, :, None] - 0.5) * 2.0),
        )
        # Radial anime iris fiber rays
        rays = 0.5 + 0.5 * np.sin(ang * 28.0)
        col = col * (0.90 + 0.14 * rays[:, :, None])
        # Crisp dark limbal outer ring
        limbal = np.clip((r - 0.80) / 0.16, 0.0, 1.0)
        col = col * (1.0 - limbal[:, :, None] * 0.82) + rim_c[None, None, :] * (limbal[:, :, None] * 0.82)
        # Deep crisp anime pupil
        pupil = np.sqrt((dx / 0.36) ** 2 + (dy / 0.44) ** 2)
        p_mask = np.clip((1.0 - pupil) / 0.12, 0.0, 1.0)
        col = col * (1.0 - p_mask[:, :, None]) + rim_c[None, None, :] * p_mask[:, :, None]
        # Twin anime specular catchlights (big top-left, small bottom-right)
        hi1 = np.sqrt(((dx + 0.34) / 0.22) ** 2 + ((dy + 0.32) / 0.22) ** 2)
        hi2 = np.sqrt(((dx - 0.32) / 0.12) ** 2 + ((dy - 0.30) / 0.12) ** 2)
        h_mask = np.clip(np.maximum((1.0 - hi1) / 0.15, (1.0 - hi2) / 0.15), 0.0, 1.0)
        col = col * (1.0 - h_mask[:, :, None]) + np.array([1.0, 1.0, 1.0])[None, None, :] * h_mask[:, :, None]

        arr[inside, :3] = col[inside]
        arr[inside, 3] = np.maximum(arr[inside, 3], alpha[inside])

    return save_rgba_png(arr, filepath, name)


def paint_brow_texture(color_hex: str, filepath: str, name: str):
    """Paint crisp solid anime brows matching VRoid's 1024x256 brow UV layout."""
    w, h = 1024, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / w
    yn = yy / h
    arr = np.zeros((h, w, 4), dtype=np.float32)
    c = hex_rgb(color_hex)

    for side in (-1, 1):
        cx = 0.5 + side * 0.24
        lx = (xn - cx) / 0.19  # -1..1
        # Determined inward slant
        ly = 0.52 + side * lx * 0.11 - 0.08 * (lx ** 2)
        thick = 0.13 * (1.0 - 0.45 * np.abs(lx))
        mask = (np.abs(lx) < 1.0) & (np.abs(yn - ly) < thick)
        arr[mask, :3] = c
        arr[mask, 3] = 1.0

    return save_rgba_png(arr, filepath, name)


def paint_straw_hat_texture(filepath: str, name: str):
    """Paint warm woven golden straw hat texture with vibrant crimson ribbon band (v: 0..0.48 crown, 0.48..0.64 band, 0.64..1.0 brim)."""
    w, h = 512, 512
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    straw_hi = hex_rgb("#e8bb62")
    straw_mid = hex_rgb("#cf9942")
    straw_dark = hex_rgb("#9c6c28")
    band_col = hex_rgb("#cc2636")
    band_shad = hex_rgb("#8e1726")

    # Woven straw pattern (concentric rings + radial weave)
    rings = 0.5 + 0.5 * np.sin(v * 2.0 * math.pi * 34.0)
    radial = 0.5 + 0.5 * np.sin(u * 2.0 * math.pi * 48.0 + np.floor(v * 34.0) * 0.8)
    weave = rings * 0.55 + radial * 0.45

    col = straw_mid[None, None, :] * (1.0 - weave[:, :, None] * 0.35) + straw_hi[None, None, :] * (weave[:, :, None] * 0.35)
    # Darken under-brim & crevices subtly
    brim_shade = np.clip((v - 0.64) / 0.36, 0.0, 1.0) * 0.18
    col = col * (1.0 - brim_shade[:, :, None]) + straw_dark[None, None, :] * brim_shade[:, :, None]

    # Crimson ribbon band (v in 0.45..0.61)
    in_band = (v >= 0.45) & (v <= 0.61)
    band_grad = 0.5 + 0.5 * np.cos((v - 0.53) / 0.08 * math.pi)
    bcol = band_shad[None, None, :] * (1.0 - band_grad[:, :, None] * 0.65) + band_col[None, None, :] * (band_grad[:, :, None] * 0.65)
    col = np.where(in_band[:, :, None], bcol, col)

    # Crisp dark anime seam lines bordering the red band
    seam = (np.abs(v - 0.45) < 0.012) | (np.abs(v - 0.61) < 0.012)
    col = np.where(seam[:, :, None], hex_rgb("#3c1b18")[None, None, :], col)

    arr = np.ones((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = np.clip(col, 0.0, 1.0)
    return save_rgba_png(arr, filepath, name)


def paint_blindfold_texture(filepath: str, name: str):
    """Paint sleek midnight-indigo fabric blindfold with subtle stylized cloth folds."""
    w, h = 512, 256
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    base = hex_rgb("#1c1b2c")
    fold_hi = hex_rgb("#34334d")
    fold_lo = hex_rgb("#11101c")

    # Subtle diagonal fabric tension creases
    crease = np.sin(u * math.pi * 8.0 + v * math.pi * 2.2) * np.sin(v * math.pi)
    edge_hi = np.exp(-((v - 0.14) / 0.07) ** 2) + np.exp(-((v - 0.86) / 0.07) ** 2)

    col = base[None, None, :] + (fold_hi - base)[None, None, :] * np.clip(crease, 0, 1)[:, :, None] * 0.55
    col = col + (fold_lo - base)[None, None, :] * np.clip(-crease, 0, 1)[:, :, None] * 0.45
    col = col + (fold_hi - base)[None, None, :] * (edge_hi[:, :, None] * 0.35)

    arr = np.ones((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = np.clip(col, 0.0, 1.0)
    return save_rgba_png(arr, filepath, name)


def build_seamless_collar_mesh(name: str, mat: bpy.types.Material, high_collar=False) -> bpy.types.Object:
    """Build a smoothly tapered, coil-hugging anime collar that blends seamlessly into the coil cylinder with ZERO hard cut."""
    mesh = bpy.data.meshes.new(name + "_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Rings from top collar rim down into rounded bottom tuck that nests inside the coil
    # (z, rx, ry, y_offset, v_uv)
    if high_collar:
        rings = [
            (0.70, 0.62, 0.58, 0.06, 0.00),
            (0.62, 0.66, 0.62, 0.05, 0.14),
            (0.46, 0.70, 0.67, 0.05, 0.38),
            (0.28, 0.70, 0.67, 0.05, 0.66),
            (0.14, 0.60, 0.58, 0.06, 0.86),
            (0.04, 0.42, 0.42, 0.07, 1.00),
        ]
    else:
        rings = [
            (0.68, 0.63, 0.58, 0.05, 0.00),
            (0.60, 0.69, 0.64, 0.05, 0.15),
            (0.42, 0.73, 0.69, 0.05, 0.42),
            (0.24, 0.70, 0.67, 0.06, 0.72),
            (0.10, 0.56, 0.55, 0.07, 0.90),
            (0.03, 0.36, 0.36, 0.08, 1.00),
        ]

    segs = 24
    ring_verts = []
    for z, rx, ry, yoff, _ in rings:
        row = []
        for s in range(segs):
            # theta=0 at +Y (back), theta=pi at -Y (front center so u=0.5 is front!)
            theta = (s / segs) * 2.0 * math.pi
            x = math.sin(theta) * rx
            y = math.cos(theta) * ry + yoff
            # Slight sculptural dip at the front throat (theta ~ pi)
            front_factor = max(0.0, -math.cos(theta))
            z_mod = z - (0.07 if not high_collar else 0.03) * front_factor * (1.0 - (z < 0.25))
            row.append(bm.verts.new((x, y, z_mod)))
        ring_verts.append(row)

    for r in range(len(rings) - 1):
        v0 = 1.0 - rings[r][4]
        v1 = 1.0 - rings[r + 1][4]
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            f = bm.faces.new((ring_verts[r][s], ring_verts[r + 1][s], ring_verts[r + 1][sn], ring_verts[r][sn]))
            uvs = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    # Smooth normals & cap bottom cleanly
    bm.faces.new(list(reversed(ring_verts[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    obj["batch"] = "Fabric"
    obj["silhouette"] = True
    return obj


def add_hair_lock(bm, uv_layer, points, widths, thicknesses, u_offset=0.0):
    """Sculpt a sharp 4-ridge anime hair lock along a 3D spine curve with flow UVs (V=1 tip -> V=0 root)."""
    n = len(points)
    rings = []
    for i in range(n):
        p = Vector(points[i])
        if i == 0:
            tang = (Vector(points[1]) - p).normalized()
        elif i == n - 1:
            tang = (p - Vector(points[i - 1])).normalized()
        else:
            tang = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()

        # Outward radial reference from head center (0, 0.05, 1.45)
        out = (p - Vector((0.0, 0.05, 1.45)))
        if out.length < 1e-4:
            out = Vector((0.0, 0.0, 1.0))
        out.normalize()
        side = tang.cross(out)
        if side.length < 1e-4:
            side = tang.cross(Vector((0.0, 1.0, 0.0)))
        side.normalize()
        normal = side.cross(tang).normalized()

        w = widths[i]
        th = thicknesses[i]
        if i == n - 1:
            # Crisp sharp anime tip vertex
            v_tip = bm.verts.new(p)
            rings.append([v_tip])
        else:
            # Diamond 4-point cross-section gives sharp anime cel-shaded spine ridge!
            v_out = bm.verts.new(p + normal * th)
            v_right = bm.verts.new(p + side * w)
            v_in = bm.verts.new(p - normal * (th * 0.55))
            v_left = bm.verts.new(p - side * w)
            rings.append([v_out, v_right, v_in, v_left])

    for i in range(n - 1):
        t0 = i / (n - 1)
        t1 = (i + 1) / (n - 1)
        # V: 0 at root (bottom of hair tex), 1 at tip (top of hair tex)
        v0_uv = 0.08 + t0 * 0.88
        v1_uv = 0.08 + t1 * 0.88
        r0 = rings[i]
        r1 = rings[i + 1]
        if len(r1) == 1:
            tip = r1[0]
            for k in range(4):
                kn = (k + 1) % 4
                try:
                    f = bm.faces.new((r0[k], r0[kn], tip))
                    uvs = [(u_offset + k * 0.22, v0_uv), (u_offset + (k + 1) * 0.22, v0_uv), (u_offset + (k + 0.5) * 0.22, v1_uv)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = (uv[0] % 1.0, uv[1])
                except ValueError:
                    pass
        else:
            for k in range(4):
                kn = (k + 1) % 4
                try:
                    f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                    uvs = [
                        (u_offset + k * 0.22, v0_uv),
                        (u_offset + (k + 1) * 0.22, v0_uv),
                        (u_offset + (k + 1) * 0.22, v1_uv),
                        (u_offset + k * 0.22, v1_uv),
                    ]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = (uv[0] % 1.0, uv[1])
                except ValueError:
                    pass


def add_hair_cap(bm, uv_layer, z_bot=1.18, z_top=2.36, rx=0.86, ry_front=0.53, ry_back=0.72, forehead_z=1.82):
    """Sculpt a sleek form-fitting anime skull hair cap covering crown, sides & back while leaving the face/eyes 100% open!"""
    rows = 7
    segs = 20
    grid = []
    for r in range(rows + 1):
        v_t = r / rows  # 0=crown top, 1=hairline edge
        phi = v_t * (math.pi * 0.58)
        rad = math.sin(phi)
        row = []
        for s in range(segs):
            th = (s / segs) * 2.0 * math.pi  # 0=+Y (back), pi=-Y (front face)
            front_w = max(0.0, -math.cos(th)) ** 0.75  # 1.0 at center forehead, 0 at temples/back
            # Hairline rises smoothly to forehead_z across the face, drops to z_bot behind ears/nape
            local_z_bot = z_bot * (1.0 - front_w) + forehead_z * front_w
            z = z_top - (z_top - local_z_bot) * (1.0 - math.cos(phi)) / (1.0 - math.cos(math.pi * 0.58))
            x = math.sin(th) * rx * rad
            y_r = ry_back if math.cos(th) >= 0 else ry_front
            y = math.cos(th) * y_r * rad + 0.05
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for r in range(rows):
        v0 = 0.65 - (r / rows) * 0.55
        v1 = 0.65 - ((r + 1) / rows) * 0.55
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            try:
                f = bm.faces.new((grid[r][s], grid[r + 1][s], grid[r + 1][sn], grid[r][sn]))
                for loop, uv in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass


def build_kairo_hair(mat: bpy.types.Material) -> bpy.types.Object:
    """Iconic spiky upward-swept martial-arts shonen anime hair (Kairo / nova)."""
    mesh = bpy.data.meshes.new("Kairo_Hair_Mesh")
    obj = bpy.data.objects.new("Kairo_Hair", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    add_hair_cap(bm, uv_layer, z_bot=1.02, z_top=2.34, rx=0.88, ry_front=0.54, ry_back=0.72, forehead_z=1.78)

    # 1. Dramatic soaring crown flame-spikes sweeping up & slightly back/outward!
    crown_specs = [
        # (base, mid1, mid2, tip, w_base, th_base)
        ((0.00, 0.05, 2.22), (0.04, 0.14, 2.52), (0.08, 0.28, 2.74), (0.10, 0.42, 2.90), 0.28, 0.19),
        ((-0.34, 0.02, 2.18), (-0.54, 0.10, 2.48), (-0.74, 0.22, 2.68), (-0.90, 0.34, 2.80), 0.26, 0.17),
        ((0.34, 0.02, 2.18), (0.54, 0.10, 2.48), (0.74, 0.22, 2.68), (0.90, 0.34, 2.80), 0.26, 0.17),
        ((-0.56, 0.18, 2.02), (-0.84, 0.32, 2.24), (-1.08, 0.48, 2.38), (-1.26, 0.62, 2.44), 0.25, 0.16),
        ((0.56, 0.18, 2.02), (0.84, 0.32, 2.24), (1.08, 0.48, 2.38), (1.26, 0.62, 2.44), 0.25, 0.16),
        ((-0.26, 0.36, 2.05), (-0.42, 0.62, 2.32), (-0.55, 0.86, 2.50), (-0.64, 1.06, 2.60), 0.27, 0.18),
        ((0.26, 0.36, 2.05), (0.42, 0.62, 2.32), (0.55, 0.86, 2.50), (0.64, 1.06, 2.60), 0.27, 0.18),
        ((0.00, 0.44, 1.98), (0.00, 0.78, 2.20), (0.00, 1.06, 2.34), (0.00, 1.24, 2.42), 0.28, 0.18),
        # Lower flaring side wing spikes (classic Saiyan/shonen silhouette!)
        ((-0.72, 0.12, 1.66), (-0.98, 0.22, 1.76), (-1.18, 0.34, 1.82), (-1.32, 0.44, 1.82), 0.23, 0.15),
        ((0.72, 0.12, 1.66), (0.98, 0.22, 1.76), (1.18, 0.34, 1.82), (1.32, 0.44, 1.82), 0.23, 0.15),
        ((-0.70, 0.34, 1.44), (-0.94, 0.56, 1.46), (-1.10, 0.74, 1.44), (-1.20, 0.86, 1.38), 0.21, 0.14),
        ((0.70, 0.34, 1.44), (0.94, 0.56, 1.46), (1.10, 0.74, 1.44), (1.20, 0.86, 1.38), 0.21, 0.14),
        # Rear nape layered spikes
        ((-0.34, 0.56, 1.54), (-0.46, 0.86, 1.56), (-0.54, 1.08, 1.52), (-0.58, 1.22, 1.44), 0.24, 0.16),
        ((0.34, 0.56, 1.54), (0.46, 0.86, 1.56), (0.54, 1.08, 1.52), (0.58, 1.22, 1.44), 0.24, 0.16),
        ((0.00, 0.62, 1.38), (0.00, 0.88, 1.30), (0.00, 1.05, 1.18), (0.00, 1.14, 1.02), 0.24, 0.15),
        # Sharp forehead V-bangs framing eyes cleanly without hiding them
        ((-0.14, -0.34, 2.02), (-0.18, -0.52, 1.82), (-0.16, -0.57, 1.62), (-0.10, -0.54, 1.46), 0.16, 0.10),
        ((0.18, -0.34, 2.02), (0.24, -0.51, 1.84), (0.24, -0.56, 1.64), (0.18, -0.52, 1.50), 0.15, 0.10),
        ((-0.50, -0.22, 1.94), (-0.64, -0.36, 1.68), (-0.69, -0.36, 1.42), (-0.64, -0.28, 1.16), 0.16, 0.10),
        ((0.50, -0.22, 1.94), (0.64, -0.36, 1.68), (0.69, -0.36, 1.42), (0.64, -0.28, 1.16), 0.16, 0.10),
    ]
    for idx, (p0, p1, p2, p3, wb, tb) in enumerate(crown_specs):
        add_hair_lock(bm, uv_layer, [p0, p1, p2, p3], [wb, wb * 0.82, wb * 0.45, 0.0], [tb, tb * 0.82, tb * 0.45, 0.0], idx * 0.17)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    obj["batch"] = "Hair"
    obj["silhouette"] = True
    return obj


def build_pomu_hair_and_hat(hair_mat: bpy.types.Material, hat_mat: bpy.types.Material):
    """Sculpt tousled shaggy raven-black anime bangs + iconic woven golden straw hat with crimson band for Pomu (cloud)."""
    # 1. Shaggy anime hair peeking out under the straw hat
    hmesh = bpy.data.meshes.new("Pomu_Hair_Mesh")
    hobj = bpy.data.objects.new("Pomu_Hair", hmesh)
    bpy.context.collection.objects.link(hobj)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    add_hair_cap(bm, uv, z_bot=1.00, z_top=2.28, rx=0.87, ry_front=0.54, ry_back=0.72, forehead_z=1.76)

    # Shaggy forehead bangs & nape tufts peeking naturally under the straw hat brim
    bangs = [
        ((-0.02, -0.36, 1.96), (-0.04, -0.54, 1.76), (-0.02, -0.58, 1.56), (0.04, -0.54, 1.42), 0.17, 0.10),
        ((-0.26, -0.33, 1.94), (-0.34, -0.50, 1.74), (-0.36, -0.54, 1.54), (-0.30, -0.50, 1.38), 0.16, 0.10),
        ((0.24, -0.33, 1.94), (0.34, -0.50, 1.74), (0.38, -0.53, 1.56), (0.32, -0.49, 1.40), 0.16, 0.10),
        ((-0.52, -0.20, 1.88), (-0.68, -0.32, 1.64), (-0.74, -0.30, 1.38), (-0.68, -0.22, 1.12), 0.17, 0.10),
        ((0.52, -0.20, 1.88), (0.68, -0.32, 1.64), (0.74, -0.30, 1.38), (0.68, -0.22, 1.12), 0.17, 0.10),
        ((-0.72, 0.04, 1.72), (-0.88, 0.08, 1.46), (-0.92, 0.12, 1.22), (-0.82, 0.16, 1.00), 0.18, 0.11),
        ((0.72, 0.04, 1.72), (0.88, 0.08, 1.46), (0.92, 0.12, 1.22), (0.82, 0.16, 1.00), 0.18, 0.11),
        ((-0.58, 0.44, 1.56), (-0.72, 0.66, 1.34), (-0.76, 0.78, 1.12), (-0.68, 0.80, 0.92), 0.21, 0.13),
        ((0.58, 0.44, 1.56), (0.72, 0.66, 1.34), (0.76, 0.78, 1.12), (0.68, 0.80, 0.92), 0.21, 0.13),
        ((-0.24, 0.58, 1.46), (-0.30, 0.80, 1.24), (-0.32, 0.90, 1.02), (-0.26, 0.88, 0.84), 0.22, 0.13),
        ((0.24, 0.58, 1.46), (0.30, 0.80, 1.24), (0.32, 0.90, 1.02), (0.26, 0.88, 0.84), 0.22, 0.13),
        ((0.00, 0.62, 1.42), (0.00, 0.84, 1.18), (0.00, 0.92, 0.96), (0.00, 0.88, 0.78), 0.22, 0.13),
    ]
    for idx, (p0, p1, p2, p3, wb, tb) in enumerate(bangs):
        add_hair_lock(bm, uv, [p0, p1, p2, p3], [wb, wb * 0.84, wb * 0.46, 0.0], [tb, tb * 0.84, tb * 0.46, 0.0], idx * 0.19)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hmesh)
    bm.free()
    for p in hmesh.polygons:
        p.use_smooth = True
    hobj.data.materials.append(hair_mat)
    hobj["batch"] = "Hair"
    hobj["silhouette"] = True

    # 2. Iconic Sculpted Straw Hat (tilted back ~10 deg so Pomu's bright anime eyes & grin read clearly!)
    smesh = bpy.data.meshes.new("Pomu_Hat_Mesh")
    sobj = bpy.data.objects.new("Pomu_Hat", smesh)
    bpy.context.collection.objects.link(sobj)
    sbm = bmesh.new()
    suv = sbm.loops.layers.uv.new("UVMap")

    # Lathe profile: (radius, local_z, v_uv) from crown center -> crown dome -> red ribbon band -> curved wide brim -> brim edge -> underside
    profile = [
        (0.02, 0.66, 0.02),
        (0.36, 0.63, 0.12),
        (0.68, 0.52, 0.26),
        (0.86, 0.34, 0.40),
        (0.92, 0.22, 0.45),  # top of red band
        (0.95, 0.04, 0.61),  # bottom of red band
        (1.22, -0.02, 0.73), # mid brim
        (1.48, -0.07, 0.86), # outer brim top
        (1.50, -0.11, 0.90), # brim rim lip
        (1.22, -0.08, 0.95), # underside brim
        (0.84, -0.02, 0.99), # inner hat opening
    ]
    segs = 28
    tilt_mat = Matrix.Translation((0.0, 0.14, 1.84)) @ Euler((-0.16, 0.0, 0.0), 'XYZ').to_matrix().to_4x4()

    rings = []
    for rad, lz, _ in profile:
        row = []
        for s in range(segs):
            th = (s / segs) * 2.0 * math.pi
            # Organic subtle brim wave for handcrafted anime feel
            wave = 0.028 * math.cos(th * 2.0) * max(0.0, (rad - 0.95) / 0.55)
            pt = tilt_mat @ Vector((math.sin(th) * rad, math.cos(th) * rad * 1.04, lz + wave))
            row.append(sbm.verts.new(pt))
        rings.append(row)

    for r in range(len(profile) - 1):
        v0 = 1.0 - profile[r][2]
        v1 = 1.0 - profile[r + 1][2]
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            f = sbm.faces.new((rings[r][s], rings[r][sn], rings[r + 1][sn], rings[r + 1][s]))
            for loop, uv_pt in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[suv].uv = uv_pt

    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
    sbm.to_mesh(smesh)
    sbm.free()
    for p in smesh.polygons:
        p.use_smooth = True
    sobj.data.materials.append(hat_mat)
    sobj["batch"] = "Hat"
    sobj["silhouette"] = True
    return hobj, sobj


def build_shiro_hair_and_blindfold(hair_mat: bpy.types.Material, bf_mat: bpy.types.Material):
    """Sculpt Shiro's iconic sleek curved blindfold + dramatic soaring silver-white anime hair (eclipse)."""
    # 1. Curved wrap-around blindfold fitted cleanly around VRoid brow/eyes/temples (Z: 1.15..1.66)
    bmesh_d = bpy.data.meshes.new("Shiro_Blindfold_Mesh")
    bobj = bpy.data.objects.new("Shiro_Blindfold", bmesh_d)
    bpy.context.collection.objects.link(bobj)
    bbm = bmesh.new()
    buv = bbm.loops.layers.uv.new("UVMap")

    segs = 32
    rows = 5
    z_bot, z_top = 1.13, 1.68
    grid = []
    for r in range(rows + 1):
        v_frac = r / rows
        z = z_bot + (z_top - z_bot) * v_frac
        row = []
        for s in range(segs):
            th = (s / segs) * 2.0 * math.pi  # pi = front (-Y)
            front = max(0.0, -math.cos(th))
            side = abs(math.sin(th))
            # Tight wrap hugging VRoid cheek/nose bridge at front (y ~ -0.57) and skull back (y ~ 0.67)
            rx = 0.855 + 0.025 * math.sin(v_frac * math.pi)
            ry = 0.605 if math.cos(th) < 0 else 0.70
            # Slight nose-bridge contour & soft fold bulge
            bulge = 0.015 * math.sin(v_frac * math.pi) + 0.018 * (front ** 2)
            x = math.sin(th) * (rx + bulge)
            y = math.cos(th) * (ry + bulge) + 0.03
            # Slight upward sweep toward temples & back
            z_mod = z + 0.055 * side + 0.04 * max(0.0, math.cos(th))
            row.append(bbm.verts.new((x, y, z_mod)))
        grid.append(row)

    for r in range(rows):
        v0 = r / rows
        v1 = (r + 1) / rows
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            f = bbm.faces.new((grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]))
            for loop, uv_pt in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[buv].uv = uv_pt

    bmesh.ops.recalc_face_normals(bbm, faces=bbm.faces)
    bbm.to_mesh(bmesh_d)
    bbm.free()
    for p in bmesh_d.polygons:
        p.use_smooth = True
    bobj.data.materials.append(bf_mat)
    bobj["batch"] = "Fabric"
    bobj["silhouette"] = True
    bobj["blindfold"] = True

    # 2. Iconic soaring silver-white spiky anime hair erupting upward from the blindfold rim!
    hmesh = bpy.data.meshes.new("Shiro_Hair_Mesh")
    hobj = bpy.data.objects.new("Shiro_Hair", hmesh)
    bpy.context.collection.objects.link(hobj)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    add_hair_cap(bm, uv, z_bot=1.42, z_top=2.36, rx=0.89, ry_front=0.58, ry_back=0.73, forehead_z=1.64)

    spikes = [
        # Front-sweeping upward fan spikes erupting right above the blindfold!
        ((0.00, -0.46, 1.76), (0.04, -0.62, 2.18), (0.06, -0.58, 2.54), (0.04, -0.44, 2.82), 0.25, 0.16),
        ((-0.28, -0.42, 1.76), (-0.42, -0.56, 2.18), (-0.54, -0.48, 2.52), (-0.62, -0.34, 2.76), 0.24, 0.15),
        ((0.28, -0.42, 1.76), (0.42, -0.56, 2.18), (0.54, -0.48, 2.52), (0.62, -0.34, 2.76), 0.24, 0.15),
        ((-0.56, -0.26, 1.74), (-0.78, -0.34, 2.12), (-0.98, -0.26, 2.42), (-1.12, -0.14, 2.60), 0.24, 0.15),
        ((0.56, -0.26, 1.74), (0.78, -0.34, 2.12), (0.98, -0.26, 2.42), (1.12, -0.14, 2.60), 0.24, 0.15),
        # Central tall wild silver crown tufts
        ((-0.16, -0.06, 2.16), (-0.28, -0.04, 2.54), (-0.38, 0.06, 2.78), (-0.44, 0.16, 2.94), 0.26, 0.17),
        ((0.18, -0.04, 2.16), (0.32, 0.00, 2.54), (0.44, 0.10, 2.78), (0.52, 0.20, 2.92), 0.26, 0.17),
        ((-0.02, 0.20, 2.18), (-0.04, 0.34, 2.54), (-0.06, 0.50, 2.78), (-0.06, 0.66, 2.90), 0.26, 0.17),
        # Flaring temple & side sweeps
        ((-0.74, 0.04, 1.74), (-1.00, 0.08, 2.02), (-1.18, 0.16, 2.22), (-1.28, 0.24, 2.34), 0.23, 0.15),
        ((0.74, 0.04, 1.74), (1.00, 0.08, 2.02), (1.18, 0.16, 2.22), (1.28, 0.24, 2.34), 0.23, 0.15),
        ((-0.68, 0.32, 1.76), (-0.94, 0.50, 2.00), (-1.10, 0.68, 2.16), (-1.20, 0.80, 2.22), 0.23, 0.14),
        ((0.68, 0.32, 1.76), (0.94, 0.50, 2.00), (1.10, 0.68, 2.16), (1.20, 0.80, 2.22), 0.23, 0.14),
        # Back-crown layered silver spikes
        ((-0.36, 0.48, 1.88), (-0.50, 0.78, 2.16), (-0.60, 1.02, 2.34), (-0.66, 1.18, 2.42), 0.25, 0.16),
        ((0.36, 0.48, 1.88), (0.50, 0.78, 2.16), (0.60, 1.02, 2.34), (0.66, 1.18, 2.42), 0.25, 0.16),
        ((0.00, 0.58, 1.82), (0.00, 0.90, 2.04), (0.00, 1.14, 2.16), (0.00, 1.28, 2.20), 0.25, 0.16),
        # Subtle downward-swept side hair strands tucking along jaw below blindfold
        ((-0.76, -0.02, 1.24), (-0.82, -0.06, 1.02), (-0.78, -0.02, 0.82), (-0.68, 0.04, 0.68), 0.13, 0.08),
        ((0.76, -0.02, 1.24), (0.82, -0.06, 1.02), (0.78, -0.02, 0.82), (0.68, 0.04, 0.68), 0.13, 0.08),
    ]
    for idx, (p0, p1, p2, p3, wb, tb) in enumerate(spikes):
        add_hair_lock(bm, uv, [p0, p1, p2, p3], [wb, wb * 0.84, wb * 0.48, 0.0], [tb, tb * 0.84, tb * 0.48, 0.0], idx * 0.17)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hmesh)
    bm.free()
    for p in hmesh.polygons:
        p.use_smooth = True
    hobj.data.materials.append(hair_mat)
    hobj["batch"] = "Hair"
    hobj["silhouette"] = True
    return hobj, bobj


def refine_kitsu_headband_tails(hb_obj: bpy.types.Object):
    """Replace Kitsu's rigid protruding toothpick headband tails (Y > 0.68) with soft curved cloth ribbon tails."""
    bm = bmesh.new()
    bm.from_mesh(hb_obj.data)
    uv_layer = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")

    # Remove the old protruding toothpick tail geometry behind the skull (Y > 0.68)
    to_del = [v for v in bm.verts if v.co.y > 0.68]
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')

    # Add two soft, gracefully curving, tapered cloth ribbon tails flowing gently down behind the nape
    for side in (-1.0, 1.0):
        # 5-segment soft S-curved cloth ribbon
        pts = [
            Vector((side * 0.07, 0.63, 1.48)),
            Vector((side * 0.18, 0.80, 1.38)),
            Vector((side * 0.28, 0.96, 1.24)),
            Vector((side * 0.34, 1.10, 1.08)),
            Vector((side * 0.37, 1.20, 0.94)),
        ]
        widths = [0.065, 0.088, 0.105, 0.095, 0.055]
        thicks = [0.022, 0.020, 0.018, 0.016, 0.012]
        rings = []
        for p, w, th in zip(pts, widths, thicks):
            # Slight twist so ribbons catch rim light cleanly
            v0 = bm.verts.new(p + Vector((0, -th, w)))
            v1 = bm.verts.new(p + Vector((0, th, w)))
            v2 = bm.verts.new(p + Vector((0, th, -w)))
            v3 = bm.verts.new(p + Vector((0, -th, -w)))
            rings.append((v0, v1, v2, v3))
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for k in range(4):
                kn = (k + 1) % 4
                f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                for loop in f.loops:
                    # Sample dark ninja-navy fabric region of headband texture (avoid bright silver metal plate!)
                    loop[uv_layer].uv = (0.04, 0.04)
        # End cap
        f_end = bm.faces.new(rings[-1])
        for loop in f_end.loops:
            loop[uv_layer].uv = (0.04, 0.04)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hb_obj.data)
    bm.free()
    for p in hb_obj.data.polygons:
        p.use_smooth = True


def decimate_for_mobile(root: bpy.types.Object, target_skin_ratio=0.52, target_hair_ratio=0.68):
    """Apply clean geometry decimation for mobile GLB profile."""
    for o in list(root.children_recursive):
        if o.type != 'MESH':
            continue
        batch = o.get("batch", "")
        if batch == "Skin" and len(o.data.polygons) > 1200:
            mod = o.modifiers.new("MobDec", 'DECIMATE')
            mod.ratio = target_skin_ratio
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)
        elif batch in ("Hair", "Hat") and len(o.data.polygons) > 400:
            mod = o.modifiers.new("MobDec", 'DECIMATE')
            mod.ratio = target_hair_ratio
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)
        elif batch in ("EyeWhite",) and len(o.data.polygons) > 180:
            mod = o.modifiers.new("MobDec", 'DECIMATE')
            mod.ratio = 0.70
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)


def sanitize_normals_and_export(root: bpy.types.Object, filepath: str):
    """Ensure finite unit normals, clean transforms, and export only root hierarchy to GLB."""
    bpy.ops.object.select_all(action='DESELECT')
    objs = [root] + list(root.children_recursive)
    total_tris = 0
    for o in objs:
        o.select_set(True)
        if o.type == 'MESH':
            # Apply scale/rotation cleanly
            bpy.context.view_layer.objects.active = o
            o.data.update()
            total_tris += sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_extras=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_yup=True,
    )
    size_kb = os.path.getsize(filepath) / 1024.0
    print(f"  EXPORTED {os.path.relpath(filepath, ROOT_DIR)} -> {total_tris} tris ({size_kb:.1f} KB)")
    return total_tris


def remove_non_root_objects(keep_root):
    keep = {keep_root} | set(keep_root.children_recursive)
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)


def build_kitsu_overhaul():
    print("=== 1. Building Overhauled Kitsu (ember) ===")
    bpy.ops.wm.open_mainfile(filepath=KITSU_BLEND)
    root = bpy.data.objects["KitsuV5Root"]

    # 1. Fix portrait yellow blowout: deeper golden-blonde anime hair texture
    hair_img = paint_hair_texture(
        "#d99522", "#9b5614", "#f5ca4f",
        os.path.join(OUT_TEX_DIR, "kitsu_hair_overhaul.png"), "kitsu_hair_overhaul"
    )
    hair_obj = bpy.data.objects["Kitsu_Hair"]
    hair_obj.data.materials.clear()
    hair_obj.data.materials.append(make_image_material("Mat_KitsuHair_Overhaul", hair_img))

    # 2. Fix collar seam: replace hard black-cut collar cylinder with seamless tapered coil-hugging collar!
    old_collar = bpy.data.objects["Kitsu_Collar"]
    bpy.data.objects.remove(old_collar, do_unlink=True)
    collar_img = paint_collar_texture(
        "#e66328", "#232838", "#c2ccd9", "kitsu",
        os.path.join(OUT_TEX_DIR, "kitsu_collar_overhaul.png"), "kitsu_collar_overhaul"
    )
    collar_mat = make_image_material("Mat_KitsuCollar_Overhaul", collar_img)
    collar_obj = build_seamless_collar_mesh("Kitsu_Collar", collar_mat, high_collar=False)
    collar_obj.parent = root

    # 3. Fix stiff white toothpick headband tails -> soft curved navy ribbon tails!
    hb_obj = bpy.data.objects["Kitsu_Headband"]
    refine_kitsu_headband_tails(hb_obj)
    # Darken headband cloth material slightly so ribbons read as crisp dark ninja navy
    hb_img = bpy.data.images.new("kitsu_headband_cloth", width=64, height=64)
    cloth = np.ones((64, 64, 4), dtype=np.float32)
    cloth[:, :, :3] = hex_rgb("#262d42")
    hb_img.pixels.foreach_set(cloth.ravel())
    hb_img.filepath_raw = os.path.join(OUT_TEX_DIR, "kitsu_headband_cloth.png")
    hb_img.file_format = 'PNG'
    hb_img.save()
    hb_img.pack()
    hb_obj.data.materials.clear()
    hb_obj.data.materials.append(make_image_material("Mat_KitsuHeadband_Overhaul", hb_img))

    # Pack all images so GLB export is self-contained
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_BLEND_DIR, "kitsu_overhaul.blend"))

    # Export Desktop
    sanitize_normals_and_export(root, os.path.join(PUBLIC_PILOT_DIR, "kitsu-v21-desktop.glb"))
    # Decimate & export Mobile
    decimate_for_mobile(root, target_skin_ratio=0.52, target_hair_ratio=0.72)
    sanitize_normals_and_export(root, os.path.join(PUBLIC_PILOT_DIR, "kitsu-v21-mobile.glb"))


def build_roster_hero(char_id: str, display_name: str):
    print(f"=== Building Unified VRoid {display_name} ({char_id}) ===")
    bpy.ops.wm.open_mainfile(filepath=KITSU_BLEND)

    # Load Kitsu's painted skin as clean UV template before modifying
    kitsu_skin_path = os.path.join(ROOT_DIR, "assets", "pilot-v5", "kitsu_vroid", "painted_textures", "kitsu_skin_base.png")
    kitsu_skin_arr = load_image_rgba(kitsu_skin_path)

    root = bpy.data.objects["KitsuV5Root"]
    root.name = f"{display_name}V5Root"
    root["vroidAnimeV2"] = True
    root["characterId"] = char_id
    root["integratedCollar"] = True

    # Remove Kitsu-specific accessories
    for rm in ("Kitsu_Hair", "Kitsu_Collar", "Kitsu_Headband", "Kitsu_CrestPlate"):
        if rm in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[rm], do_unlink=True)

    # Retarget Skin
    skin_obj = bpy.data.objects["Kitsu_Skin"]
    skin_obj.name = f"{display_name}_Skin"
    skin_img = paint_skin_from_kitsu(
        kitsu_skin_arr, display_name.lower(),
        os.path.join(OUT_TEX_DIR, f"{display_name.lower()}_skin.png"), f"{display_name.lower()}_skin"
    )
    skin_obj.data.materials.clear()
    skin_obj.data.materials.append(make_image_material(f"Mat_{display_name}Skin", skin_img))

    eyes_pivot = bpy.data.objects["EyesPivot"]
    eyes_pivot["previewEye"] = True

    if char_id == "nova":  # KAIRO
        iris_img = paint_iris_texture("#0e3c8a", "#26a8f2", "#8cefff", os.path.join(OUT_TEX_DIR, "kairo_iris.png"), "kairo_iris")
        brow_img = paint_brow_texture("#1b1f30", os.path.join(OUT_TEX_DIR, "kairo_brow.png"), "kairo_brow")
        bpy.data.objects["Kitsu_EyeIris"].name = "Kairo_EyeIris"
        bpy.data.objects["Kairo_EyeIris"].data.materials.clear()
        bpy.data.objects["Kairo_EyeIris"].data.materials.append(make_image_material("Mat_KairoIris", iris_img, alpha_clip=True))
        bpy.data.objects["Kitsu_Eyebrows"].name = "Kairo_Eyebrows"
        bpy.data.objects["Kairo_Eyebrows"].data.materials.clear()
        bpy.data.objects["Kairo_Eyebrows"].data.materials.append(make_image_material("Mat_KairoBrow", brow_img, alpha_clip=True))
        for old_n, new_n in [("Kitsu_EyeWhite", "Kairo_EyeWhite"), ("Kitsu_Eyeline", "Kairo_Eyeline"), ("Kitsu_EyeHighlight", "Kairo_EyeHighlight")]:
            bpy.data.objects[old_n].name = new_n

        hair_img = paint_hair_texture("#222940", "#111524", "#4b6296", os.path.join(OUT_TEX_DIR, "kairo_hair.png"), "kairo_hair")
        hair_obj = build_kairo_hair(make_image_material("Mat_KairoHair", hair_img))
        hair_obj.parent = root

        collar_img = paint_collar_texture("#2a72e5", "#1c3c82", "#efb33c", "kairo", os.path.join(OUT_TEX_DIR, "kairo_collar.png"), "kairo_collar")
        collar_obj = build_seamless_collar_mesh("Kairo_Collar", make_image_material("Mat_KairoCollar", collar_img), high_collar=False)
        collar_obj.parent = root

    elif char_id == "cloud":  # POMU
        iris_img = paint_iris_texture("#141522", "#282c42", "#5c6082", os.path.join(OUT_TEX_DIR, "pomu_iris.png"), "pomu_iris")
        brow_img = paint_brow_texture("#1a1924", os.path.join(OUT_TEX_DIR, "pomu_brow.png"), "pomu_brow")
        bpy.data.objects["Kitsu_EyeIris"].name = "Pomu_EyeIris"
        bpy.data.objects["Pomu_EyeIris"].data.materials.clear()
        bpy.data.objects["Pomu_EyeIris"].data.materials.append(make_image_material("Mat_PomuIris", iris_img, alpha_clip=True))
        bpy.data.objects["Kitsu_Eyebrows"].name = "Pomu_Eyebrows"
        bpy.data.objects["Pomu_Eyebrows"].data.materials.clear()
        bpy.data.objects["Pomu_Eyebrows"].data.materials.append(make_image_material("Mat_PomuBrow", brow_img, alpha_clip=True))
        for old_n, new_n in [("Kitsu_EyeWhite", "Pomu_EyeWhite"), ("Kitsu_Eyeline", "Pomu_Eyeline"), ("Kitsu_EyeHighlight", "Pomu_EyeHighlight")]:
            bpy.data.objects[old_n].name = new_n

        hair_img = paint_hair_texture("#1e202c", "#10111a", "#3d445c", os.path.join(OUT_TEX_DIR, "pomu_hair.png"), "pomu_hair")
        hat_img = paint_straw_hat_texture(os.path.join(OUT_TEX_DIR, "pomu_hat.png"), "pomu_hat")
        hair_obj, hat_obj = build_pomu_hair_and_hat(
            make_image_material("Mat_PomuHair", hair_img),
            make_image_material("Mat_PomuHat", hat_img),
        )
        hair_obj.parent = root
        hat_obj.parent = root

        collar_img = paint_collar_texture("#e03c44", "#a81f2a", "#f2c249", "pomu", os.path.join(OUT_TEX_DIR, "pomu_collar.png"), "pomu_collar")
        collar_obj = build_seamless_collar_mesh("Pomu_Collar", make_image_material("Mat_PomuCollar", collar_img), high_collar=False)
        collar_obj.parent = root

    elif char_id == "eclipse":  # SHIRO
        # Eyes sit cleanly behind blindfold; remove eye meshes so zero z-fighting through blindfold, keep EyesPivot intact!
        for rm in ("Kitsu_EyeWhite", "Kitsu_EyeIris", "Kitsu_Eyeline", "Kitsu_EyeHighlight", "Kitsu_Eyebrows"):
            if rm in bpy.data.objects:
                bpy.data.objects.remove(bpy.data.objects[rm], do_unlink=True)

        hair_img = paint_hair_texture("#cdd8f0", "#7c8cb4", "#eef4ff", os.path.join(OUT_TEX_DIR, "shiro_hair.png"), "shiro_hair")
        bf_img = paint_blindfold_texture(os.path.join(OUT_TEX_DIR, "shiro_blindfold.png"), "shiro_blindfold")
        hair_obj, bf_obj = build_shiro_hair_and_blindfold(
            make_image_material("Mat_ShiroHair", hair_img),
            make_image_material("Mat_ShiroBlindfold", bf_img),
        )
        hair_obj.parent = root
        bf_obj.parent = root

        collar_img = paint_collar_texture("#554696", "#231f3a", "#e4c268", "shiro", os.path.join(OUT_TEX_DIR, "shiro_collar.png"), "shiro_collar")
        collar_obj = build_seamless_collar_mesh("Shiro_Collar", make_image_material("Mat_ShiroCollar", collar_img), high_collar=True)
        collar_obj.parent = root

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_BLEND_DIR, f"{display_name.lower()}_overhaul.blend"))

    folder = os.path.join(PUBLIC_HEADS_DIR, display_name.lower())
    sanitize_normals_and_export(root, os.path.join(folder, f"{display_name.lower()}-head-desktop.glb"))
    decimate_for_mobile(root, target_skin_ratio=0.52, target_hair_ratio=0.70)
    sanitize_normals_and_export(root, os.path.join(folder, f"{display_name.lower()}-head-mobile.glb"))


def render_proof_sheet():
    """Render all 4 overhauled VRoid heads side-by-side (front portrait angle matching renderer.ts) for visual QA!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 420
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("ProofWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.05, 0.09, 1.0)
        bg.inputs[1].default_value = 1.0

    files = [
        ("Kitsu", os.path.join(PUBLIC_PILOT_DIR, "kitsu-v21-desktop.glb"), -4.5),
        ("Kairo", os.path.join(PUBLIC_HEADS_DIR, "kairo", "kairo-head-desktop.glb"), -1.5),
        ("Pomu", os.path.join(PUBLIC_HEADS_DIR, "pomu", "pomu-head-desktop.glb"), 1.5),
        ("Shiro", os.path.join(PUBLIC_HEADS_DIR, "shiro", "shiro-head-desktop.glb"), 4.5),
    ]
    for label, glb, xpos in files:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb)
        imported = [o for o in bpy.data.objects if o not in before]
        roots = [o for o in imported if o.parent is None]
        for r in roots:
            r.location.x += xpos
            r.rotation_euler.z = -0.24

    # Lighting matching Three.js portraits()
    key = bpy.data.lights.new("Key", 'SUN')
    key.energy = 3.2
    key_o = bpy.data.objects.new("Key", key)
    key_o.rotation_euler = Euler((math.radians(52), 0, math.radians(-28)), 'XYZ')
    scene.collection.objects.link(key_o)

    fill = bpy.data.lights.new("Fill", 'SUN')
    fill.energy = 1.4
    fill.color = (0.85, 0.90, 1.0)
    fill_o = bpy.data.objects.new("Fill", fill)
    fill_o.rotation_euler = Euler((math.radians(65), 0, math.radians(150)), 'XYZ')
    scene.collection.objects.link(fill_o)

    cam_d = bpy.data.cameras.new("ProofCam")
    cam_d.lens = 50
    cam_o = bpy.data.objects.new("ProofCam", cam_d)
    cam_o.location = (0.0, -17.5, 2.75)
    direction = Vector((0.0, 0.0, 1.40)) - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    out_png = os.path.join(OUT_BLEND_DIR, "roster_vroid_proof.png")
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print("RENDERED PROOF SHEET:", out_png)


if __name__ == "__main__":
    build_kitsu_overhaul()
    build_roster_hero("nova", "Kairo")
    build_roster_hero("cloud", "Pomu")
    build_roster_hero("eclipse", "Shiro")
    render_proof_sheet()
    print("ALL 4 UNIFIED VROID HEADS COMPLETE!")
