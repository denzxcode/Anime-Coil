"""
Oversampled 2048x2048 -> 1024x1024 Crisp 2D Anime UV Texture Atlas Painter for Kitsu v3 (Pass 2)
True Arc System Works / CyberConnect2 curved Bezier anime eye & expression craft.
Features a sleek, heroic ORIGINAL Anime Coil Fox-Flame Vortex Crest on the headband plate.
"""

import math
import os
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 2048


def p(u, v):
    return (int(round(u * S)), int(round(v * S)))


def cubic_bezier(p0, p1, p2, p3, steps=28):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = (mt**3)*p0[0] + 3*(mt**2)*t*p1[0] + 3*mt*(t**2)*p2[0] + (t**3)*p3[0]
        y = (mt**3)*p0[1] + 3*(mt**2)*t*p1[1] + 3*mt*(t**2)*p2[1] + (t**3)*p3[1]
        pts.append((x, y))
    return pts


def draw_linear_grad(img, box, c_top, c_bot):
    x0, y0, x1, y1 = [int(round(c * S)) for c in box]
    draw = ImageDraw.Draw(img)
    h = max(1, y1 - y0)
    for y in range(y0, y1):
        t = (y - y0) / h
        r = int(c_top[0] + (c_bot[0] - c_top[0]) * t)
        g = int(c_top[1] + (c_bot[1] - c_top[1]) * t)
        b = int(c_top[2] + (c_bot[2] - c_top[2]) * t)
        draw.line([(x0, y), (x1, y)], fill=(r, g, b, 255))


def draw_curved_anime_eye(img, box, side: int, transformed: bool):
    """
    Smooth curved Bezier shonen anime eye matching 01_kitsu_master_turnaround.png
    and 02_kitsu_transformed_ninetailed.png.
    side = -1 (viewer's left eye), +1 (viewer's right eye).
    """
    draw = ImageDraw.Draw(img)
    x0, y0, x1, y1 = [c * S for c in box]
    w, h = x1 - x0, y1 - y0
    cx = x0 + w * 0.50
    cy = y0 + h * 0.54
    rx = w * 0.43
    ry = h * 0.36

    # Mirror helper so inner corner is toward center of face and outer corner flares up slightly!
    def mp(nx, ny):
        # nx in [-1, 1] where -1 = inner corner, +1 = outer corner
        sx = cx + side * nx * rx
        sy = cy + ny * ry
        return (sx, sy)

    # Smooth Bezier upper arch & lower curve for crisp almond-shonen sclera
    upper_curve = cubic_bezier(mp(-0.96, 0.16), mp(-0.42, -1.04), mp(0.55, -1.06), mp(1.02, -0.06), 28)
    lower_curve = cubic_bezier(mp(0.94, 0.08), mp(0.42, 0.88), mp(-0.42, 0.90), mp(-0.92, 0.24), 24)
    sclera_poly = upper_curve + lower_curve

    # Paint sclera + subtle cool upper shadow onto an eye mask so iris clips cleanly inside sclera!
    eye_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ed = ImageDraw.Draw(eye_layer)
    ed.polygon(sclera_poly, fill=(252, 250, 247, 255))

    # Build sclera alpha mask
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).polygon(sclera_poly, fill=255)

    # Paint shaded iris + pupil + highlights onto clipped layer
    iris_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    idraw = ImageDraw.Draw(iris_layer)

    # Subtle cool shadow along top 28% of sclera
    idraw.rectangle([x0, y0, x1, cy - ry * 0.22], fill=(214, 224, 238, 210))

    # Tall oval expressive anime iris
    icx, icy = mp(-0.04, 0.04)
    ir_x = rx * 0.52
    ir_y = ry * 0.96

    if transformed:
        ring_col = (146, 34, 8, 255)
        mid_col = (248, 148, 20, 255)
        glow_col = (255, 244, 134, 255)
    else:
        ring_col = (18, 52, 122, 255)
        mid_col = (36, 132, 232, 255)
        glow_col = (128, 224, 255, 255)

    idraw.ellipse([icx - ir_x, icy - ir_y, icx + ir_x, icy + ir_y], fill=ring_col)
    idraw.ellipse([icx - ir_x * 0.86, icy - ir_y * 0.88, icx + ir_x * 0.86, icy + ir_y * 0.88], fill=mid_col)
    # Bright anime lower crescent bounce light
    idraw.ellipse([icx - ir_x * 0.66, icy - ir_y * 0.02, icx + ir_x * 0.66, icy + ir_y * 0.78], fill=glow_col)
    # Upper deep iris shadow under upper lash
    idraw.pieslice([icx - ir_x * 1.05, icy - ir_y * 1.05, icx + ir_x * 1.05, icy + ir_y * 1.05], start=195, end=345, fill=ring_col)

    # Pupil
    if transformed:
        slit = [
            (icx, icy - ir_y * 0.78),
            (icx + ir_x * 0.20, icy),
            (icx, icy + ir_y * 0.78),
            (icx - ir_x * 0.20, icy),
        ]
        idraw.polygon(slit, fill=(22, 14, 14, 255))
    else:
        px = ir_x * 0.42
        py = ir_y * 0.48
        idraw.ellipse([icx - px, icy - py, icx + px, icy + py], fill=(14, 22, 42, 255))

    # Crisp double anime catchlight highlights
    h1x, h1y = icx - side * ir_x * 0.36, icy - ir_y * 0.32
    h1r = ir_x * 0.28
    idraw.ellipse([h1x - h1r, h1y - h1r * 0.9, h1x + h1r, h1y + h1r * 0.9], fill=(255, 255, 255, 255))
    h2x, h2y = icx + side * ir_x * 0.34, icy + ir_y * 0.34
    h2r = ir_x * 0.13
    idraw.ellipse([h2x - h2r, h2y - h2r, h2x + h2r, h2y + h2r], fill=(255, 255, 255, 255))

    eye_layer.paste(iris_layer, (0, 0), mask)
    img.alpha_composite(eye_layer)

    # Bold tapered curved anime upper eyelash wing + subtle crease + lower lid
    draw = ImageDraw.Draw(img)
    lash_outer = cubic_bezier(mp(-1.04, 0.16), mp(-0.46, -1.22), mp(0.62, -1.24), mp(1.14, -0.14), 28)
    lash_inner = list(reversed(cubic_bezier(mp(-0.94, 0.22), mp(-0.38, -0.84), mp(0.54, -0.84), mp(0.98, 0.04), 28)))
    draw.polygon(lash_outer + lash_inner, fill=(18, 16, 26, 255))

    # Crisp thin eyelid crease arc above upper lash
    crease = cubic_bezier(mp(-0.72, -0.84), mp(-0.18, -1.30), mp(0.44, -1.26), mp(0.84, -0.78), 18)
    draw.line(crease, fill=(156, 102, 78, 220), width=max(4, int(h * 0.028)))

    # Subtle curved lower lash line
    low_line = cubic_bezier(mp(-0.56, 0.80), mp(-0.08, 0.92), mp(0.42, 0.88), mp(0.86, 0.42), 18)
    draw.line(low_line, fill=(32, 24, 34, 255), width=max(5, int(h * 0.036)))


def draw_original_fox_coil_crest(draw, cx, cy, r):
    """
    Heroic, original engraved shinobi emblem for Anime Coil:
    Interlocking calligraphic Kitsune Flame-Coil Vortex (sharp blade-like twin-tail coil,
    zero cute cat-face!). Looks authentic on brushed steel at both close-up and gameplay distance.
    """
    ink = (26, 32, 46, 255)
    ember = (218, 80, 28, 255)

    # Sleek double-bladed S-coil crest sweeping diagonally across center
    for s in (-1, 1):
        # Sweeping sharp flame-tail crescent blade
        outer = cubic_bezier(
            (cx + s * r * 1.15, cy - s * r * 0.48),
            (cx + s * r * 0.55, cy - s * r * 0.92),
            (cx - s * r * 0.35, cy - s * r * 0.65),
            (cx - s * r * 0.42, cy + s * r * 0.02),
            20,
        )
        inner = list(reversed(cubic_bezier(
            (cx + s * r * 1.15, cy - s * r * 0.48),
            (cx + s * r * 0.48, cy - s * r * 0.52),
            (cx - s * r * 0.08, cy - s * r * 0.34),
            (cx - s * r * 0.16, cy + s * r * 0.04),
            20,
        )))
        draw.polygon(outer + inner, fill=ink)

    # Sharp horizontal shinobi accent slashes flanking crest
    for s in (-1, 1):
        draw.polygon([
            (cx + s * r * 1.24, cy),
            (cx + s * r * 1.78, cy - r * 0.12),
            (cx + s * r * 1.66, cy + r * 0.10),
        ], fill=ink)

    # Crisp geometric crimson-vermilion diamond core
    dr = r * 0.28
    draw.polygon([(cx, cy - dr), (cx + dr * 0.82, cy), (cx, cy + dr), (cx - dr * 0.82, cy)], fill=ember, outline=ink)


def paint_atlas(out_path: str, transformed: bool):
    skin_light = (255, 214, 178) if not transformed else (255, 204, 162)
    img = Image.new("RGBA", (S, S), (*skin_light, 255))
    draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 1: FACE FRONT [0.00, 0.00, 0.51, 0.51] (Maps z in [0.60, 1.80])
    # ------------------------------------------------------------------
    # Soft cel forehead shadow cast by headband (top of face tile)
    draw.rectangle([p(0.00, 0.00), p(0.51, 0.155)], fill=(228, 172, 138, 255))
    # Subtle warm cel jaw/chin underside shadow
    draw.pieslice([p(0.08, 0.40), p(0.44, 0.54)], start=12, end=168, fill=(238, 182, 148, 255))

    # Subtle warm anime cheek tint
    blush = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(blush)
    for cx_u in (0.155, 0.365):
        bd.ellipse([p(cx_u - 0.042, 0.285), p(cx_u + 0.042, 0.330)], fill=(246, 142, 120, 62))
    blush = blush.filter(ImageFilter.GaussianBlur(radius=22))
    img.alpha_composite(blush)
    draw = ImageDraw.Draw(img)

    # Determined curved shonen eyebrows (cleanly above eye line, crisp dark ink!)
    brow_col = (158, 86, 24, 255) if not transformed else (196, 54, 14, 255)
    brow_ink = (26, 20, 26, 255)
    for side in (-1, 1):
        cx = 0.26 + side * 0.078
        top_b = cubic_bezier(p(cx - side * 0.048, 0.205), p(cx - side * 0.01, 0.188), p(cx + side * 0.025, 0.175), p(cx + side * 0.056, 0.182), 14)
        bot_b = list(reversed(cubic_bezier(p(cx - side * 0.046, 0.219), p(cx - side * 0.01, 0.200), p(cx + side * 0.025, 0.187), p(cx + side * 0.052, 0.192), 14)))
        draw.polygon(top_b + bot_b, fill=brow_col, outline=brow_ink)
        draw.line(top_b + bot_b + [top_b[0]], fill=brow_ink, width=4)

    # Minimal crisp anime nose shadow dot/dash (subtle & clean, NOT a heavy brown triangle!)
    draw.polygon([p(0.258, 0.312), p(0.268, 0.330), p(0.255, 0.333)], fill=(214, 152, 120, 255))
    draw.line([p(0.260, 0.314), p(0.266, 0.329)], fill=(138, 84, 62, 220), width=4)

    # Twin crisp fox-whisker cheek marks
    w_col = (142, 74, 48, 255) if not transformed else (40, 18, 16, 255)
    w_thick = 7 if not transformed else 13
    for side in (-1, 1):
        bx = 0.26 + side * 0.118
        for row_i, vy in enumerate((0.318, 0.350)):
            x_a = bx - side * 0.032
            x_b = bx + side * 0.038
            y_a = vy + row_i * 0.004
            y_b = vy - 0.012 + row_i * 0.004
            draw.line([p(x_a, y_a), p(x_b, y_b)], fill=w_col, width=w_thick)

    # Expressive anime mouth (confident shonen smirk / fierce Nine-Tail battle grin!)
    if transformed:
        top_m = cubic_bezier(p(0.202, 0.398), p(0.242, 0.394), p(0.285, 0.386), p(0.324, 0.374), 16)
        bot_m = list(reversed(cubic_bezier(p(0.214, 0.412), p(0.255, 0.422), p(0.292, 0.416), p(0.316, 0.394), 16)))
        draw.polygon(top_m + bot_m, fill=(255, 252, 246, 255))
        draw.line(top_m + bot_m + [top_m[0]], fill=(24, 16, 22, 255), width=6)
    else:
        smirk_top = cubic_bezier(p(0.214, 0.402), p(0.248, 0.406), p(0.284, 0.398), p(0.312, 0.382), 18)
        smirk_bot = list(reversed(cubic_bezier(p(0.232, 0.405), p(0.258, 0.417), p(0.286, 0.412), p(0.302, 0.392), 16)))
        draw.polygon(smirk_top[4:] + smirk_bot, fill=(255, 252, 248, 255))
        draw.line(smirk_top, fill=(44, 24, 24, 255), width=7)
        draw.line(smirk_bot, fill=(58, 32, 30, 255), width=5)
        draw.line([p(0.252, 0.428), p(0.270, 0.428)], fill=(208, 148, 118, 255), width=5)

    # ------------------------------------------------------------------
    # REGION 2: SOLID PURE SKIN CORNER [0.02, 0.44, 0.08, 0.50] (for ears/neck!)
    # (Already filled with pure skin_light!)
    # ------------------------------------------------------------------

    # ------------------------------------------------------------------
    # REGION 3: BRUSHED-STEEL FOREHEAD PLATE & ORIGINAL FOX-COIL CREST
    #           [0.52, 0.02, 0.98, 0.18]
    # ------------------------------------------------------------------
    draw_linear_grad(img, (0.52, 0.02, 0.98, 0.18), (226, 234, 244), (162, 174, 192))
    draw.polygon([p(0.57, 0.02), p(0.64, 0.02), p(0.58, 0.18), p(0.53, 0.18)], fill=(248, 251, 255, 195))
    draw.polygon([p(0.83, 0.02), p(0.87, 0.02), p(0.82, 0.18), p(0.79, 0.18)], fill=(244, 249, 255, 165))
    draw.rectangle([p(0.525, 0.025), p(0.975, 0.175)], outline=(34, 40, 54, 255), width=8)
    for rx in (0.555, 0.945):
        for ry in (0.055, 0.145):
            r_px = 13
            cx_px, cy_px = p(rx, ry)
            draw.ellipse([cx_px - r_px, cy_px - r_px, cx_px + r_px, cy_px + r_px], fill=(124, 134, 152, 255), outline=(30, 36, 48, 255), width=4)
    c_px, c_py = p(0.75, 0.100)
    draw_original_fox_coil_crest(draw, c_px, c_py, int(0.052 * S))

    # ------------------------------------------------------------------
    # REGION 4: SMOOTH CURVED ANIME EYES CUTOUTS (TRANSPARENT ALPHA!)
    #           Left Eye [0.54, 0.20, 0.74, 0.36] | Right Eye [0.76, 0.20, 0.96, 0.36]
    # ------------------------------------------------------------------
    draw.rectangle([p(0.52, 0.19), p(0.98, 0.38)], fill=(0, 0, 0, 0))
    draw_curved_anime_eye(img, (0.54, 0.20, 0.74, 0.36), side=-1, transformed=transformed)
    draw_curved_anime_eye(img, (0.76, 0.20, 0.96, 0.36), side=1, transformed=transformed)
    draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 5: NAVY HEADBAND CLOTH [0.52, 0.39, 0.74, 0.58]
    # ------------------------------------------------------------------
    draw_linear_grad(img, (0.52, 0.39, 0.74, 0.58), (56, 74, 128), (30, 42, 78))
    draw.line([p(0.52, 0.415), p(0.74, 0.415)], fill=(88, 110, 172, 255), width=5)
    draw.line([p(0.52, 0.555), p(0.74, 0.555)], fill=(18, 26, 52, 255), width=6)

    # ------------------------------------------------------------------
    # REGION 6: CLEAN GOLDEN SHONEN HAIR GRADIENT [0.02, 0.52, 0.48, 0.98]
    #           Smooth warm root-to-tip cel gradient (NO ugly tip stripe!)
    # ------------------------------------------------------------------
    if transformed:
        # Blazing fiery Nine-Tail flame hair: crimson-orange root -> bright gold mid -> glowing pale-gold tip
        draw_linear_grad(img, (0.02, 0.52, 0.48, 0.72), (255, 240, 152), (255, 162, 30))
        draw_linear_grad(img, (0.02, 0.72, 0.48, 0.98), (255, 162, 30), (206, 54, 16))
    else:
        # Matched to 01_kitsu_master_turnaround.png GOLDEN HAIR cel ramp:
        # Shadow #B45A16 -> Base #F29824 -> Highlight #FFD260 (clean smooth root-to-tip gradient!)
        draw_linear_grad(img, (0.02, 0.52, 0.48, 0.70), (255, 214, 96), (242, 152, 34))
        draw_linear_grad(img, (0.02, 0.70, 0.48, 0.98), (242, 152, 34), (186, 98, 22))
        # Subtle delicate warm anime highlight sheen along mid-strand (soft, NOT a hard band!)
        sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        ImageDraw.Draw(sheen).rectangle([p(0.02, 0.64), p(0.48, 0.69)], fill=(255, 236, 152, 105))
        sheen = sheen.filter(ImageFilter.GaussianBlur(radius=28))
        img.alpha_composite(sheen)
        draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 7: VERMILION & CHARCOAL HIGH-COLLARED SHINOBI JACKET [0.52, 0.60, 0.98, 0.98]
    #           Crisp narrow metallic zipper + gold fox-flame clasp + charcoal inner lapel
    # ------------------------------------------------------------------
    c_hi = (238, 86, 36) if not transformed else (255, 104, 32)
    c_lo = (188, 56, 24) if not transformed else (216, 58, 18)
    draw_linear_grad(img, (0.52, 0.67, 0.98, 0.98), c_hi, c_lo)
    # Charcoal inner lining (top band)
    draw.rectangle([p(0.52, 0.60), p(0.98, 0.675)], fill=(34, 38, 50, 255))
    # Crisp charcoal outer piping trim along collar lip & lower trim
    draw.rectangle([p(0.52, 0.668), p(0.98, 0.684)], fill=(24, 26, 36, 255))
    draw.rectangle([p(0.52, 0.922), p(0.98, 0.946)], fill=(34, 38, 50, 255))
    # Narrow, sleek vertical silver front zipper at u=0.75 (3x slimmer than draft 1!)
    draw.rectangle([p(0.741, 0.67), p(0.759, 0.98)], fill=(34, 38, 50, 255))
    draw.rectangle([p(0.745, 0.675), p(0.755, 0.98)], fill=(208, 216, 228, 255))
    for zt in range(16):
        vy = 0.686 + zt * 0.018
        draw.line([p(0.744, vy), p(0.756, vy)], fill=(64, 72, 88, 255), width=3)
    # Sleek gold zipper pull tag
    draw.polygon([p(0.750, 0.708), p(0.759, 0.725), p(0.750, 0.746), p(0.741, 0.725)], fill=(255, 208, 86, 255), outline=(36, 24, 18, 255))

    final = img.resize((1024, 1024), Image.Resampling.LANCZOS)
    final.save(out_path, "PNG", optimize=True)
    print(f"[painter] Wrote {out_path} ({os.path.getsize(out_path)} B)")


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out_dir, exist_ok=True)
    paint_atlas(os.path.join(out_dir, "kitsu_v3_base_atlas.png"), transformed=False)
    paint_atlas(os.path.join(out_dir, "kitsu_v3_form_atlas.png"), transformed=True)


if __name__ == "__main__":
    main()
