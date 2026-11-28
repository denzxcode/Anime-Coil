"""
Anime Coil v4 — True Shippuden Naruto-Inspired Kitsu 2048->1024 Anime UV Atlas Painter
Directly matched to the owner's Shippuden reference:
  - Clean bright lemon-blonde yellow spiky hair (#f8e64a -> #ebd028 -> #cca01a)
  - Sleek jet-black Shippuden headband cloth (#23262e) + brushed silver forehead plate w/ 6 rivets & spiral-coil crest
  - Large, clear cerulean-blue anime eyes (#2894f0) with sharp black upper lashes & crisp highlights
  - Warm clean anime peach skin (#ffd2b2), minimal clean nose shadow, 3 thin crisp whisker lines per cheek
  - Confident closed-mouth anime smirk (authentic Naruto expression — NO floating white tooth banana!)
  - Fitted jet-black Shippuden high-collar turtleneck with crisp vertical silver zipper & vibrant orange lower trim
"""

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


def draw_naruto_anime_eye(img, box, side: int, transformed: bool):
    """
    Sharp, clean, expressive Shippuden Naruto anime eye:
    - Bold tapered black upper eyelid arch sloping cleanly outward
    - Crisp white sclera with cool upper lid shadow
    - Vibrant cerulean-blue round-oval iris (or fiery crimson-amber Kyuubi slit when transformed)
    - Crisp double anime catchlight highlights
    """
    x0, y0, x1, y1 = [c * S for c in box]
    w, h = x1 - x0, y1 - y0
    cx = x0 + w * 0.50
    cy = y0 + h * 0.54
    rx = w * 0.45
    ry = h * 0.39

    def mp(nx, ny):
        # nx = -1 inner corner (toward nose), +1 outer corner (toward temple)
        return (cx + side * nx * rx, cy + ny * ry)

    upper_curve = cubic_bezier(mp(-0.96, 0.14), mp(-0.38, -0.96), mp(0.56, -0.98), mp(1.02, -0.10), 28)
    lower_curve = cubic_bezier(mp(0.92, 0.12), mp(0.40, 0.88), mp(-0.42, 0.88), mp(-0.90, 0.24), 24)
    sclera_poly = upper_curve + lower_curve

    eye_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(eye_layer).polygon(sclera_poly, fill=(254, 253, 252, 255))

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).polygon(sclera_poly, fill=255)

    iris_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    idraw = ImageDraw.Draw(iris_layer)

    # Subtle cool top sclera shadow beneath upper lash
    idraw.rectangle([x0, y0, x1, cy - ry * 0.28], fill=(214, 224, 240, 195))

    # Crisp centered cerulean-blue anime iris
    icx, icy = mp(-0.02, 0.04)
    ir_x = rx * 0.52
    ir_y = ry * 0.94

    if transformed:
        ring_col = (158, 22, 10, 255)
        mid_col = (242, 86, 16, 255)
        glow_col = (255, 228, 96, 255)
    else:
        ring_col = (14, 62, 146, 255)
        mid_col = (44, 152, 245, 255)
        glow_col = (138, 222, 255, 255)

    idraw.ellipse([icx - ir_x, icy - ir_y, icx + ir_x, icy + ir_y], fill=ring_col)
    idraw.ellipse([icx - ir_x * 0.84, icy - ir_y * 0.84, icx + ir_x * 0.84, icy + ir_y * 0.84], fill=mid_col)
    idraw.ellipse([icx - ir_x * 0.62, icy + ir_y * 0.04, icx + ir_x * 0.62, icy + ir_y * 0.74], fill=glow_col)
    idraw.pieslice([icx - ir_x * 1.02, icy - ir_y * 1.02, icx + ir_x * 1.02, icy + ir_y * 1.02], start=200, end=340, fill=ring_col)

    if transformed:
        slit = [
            (icx, icy - ir_y * 0.82),
            (icx + ir_x * 0.18, icy),
            (icx, icy + ir_y * 0.82),
            (icx - ir_x * 0.18, icy),
        ]
        idraw.polygon(slit, fill=(18, 12, 14, 255))
    else:
        px = ir_x * 0.36
        py = ir_y * 0.42
        idraw.ellipse([icx - px, icy - py, icx + px, icy + py], fill=(14, 20, 36, 255))

    # Crisp anime white catchlights
    h1x, h1y = icx - side * ir_x * 0.34, icy - ir_y * 0.30
    h1r = ir_x * 0.26
    idraw.ellipse([h1x - h1r, h1y - h1r * 0.9, h1x + h1r, h1y + h1r * 0.9], fill=(255, 255, 255, 255))
    h2x, h2y = icx + side * ir_x * 0.30, icy + ir_y * 0.34
    h2r = ir_x * 0.12
    idraw.ellipse([h2x - h2r, h2y - h2r, h2x + h2r, h2y + h2r], fill=(255, 255, 255, 255))

    eye_layer.paste(iris_layer, (0, 0), mask)
    img.alpha_composite(eye_layer)

    draw = ImageDraw.Draw(img)
    # Bold sharp Naruto upper lash line with crisp outer corner flick
    lash_outer = cubic_bezier(mp(-1.04, 0.16), mp(-0.42, -1.20), mp(0.60, -1.22), mp(1.12, -0.18), 28)
    lash_inner = list(reversed(cubic_bezier(mp(-0.92, 0.22), mp(-0.34, -0.82), mp(0.54, -0.84), mp(0.96, 0.02), 28)))
    draw.polygon(lash_outer + lash_inner, fill=(16, 16, 22, 255))

    # Clean thin eyelid crease
    crease = cubic_bezier(mp(-0.68, -0.92), mp(-0.14, -1.28), mp(0.46, -1.24), mp(0.84, -0.82), 16)
    draw.line(crease, fill=(176, 118, 92, 220), width=max(4, int(h * 0.024)))

    # Crisp delicate lower lash line
    low_line = cubic_bezier(mp(-0.52, 0.80), mp(-0.04, 0.90), mp(0.44, 0.86), mp(0.84, 0.40), 16)
    draw.line(low_line, fill=(36, 26, 32, 255), width=max(5, int(h * 0.032)))


def draw_shinobi_spiral_crest(draw, cx, cy, r):
    """Crisp engraved shinobi spiral-whirl crest on brushed steel headband plate."""
    ink = (26, 30, 38, 255)
    pts = []
    steps = 46
    for i in range(steps + 1):
        t = i / steps
        ang = t * 14.5 + 0.4
        rad = r * (0.06 + 0.84 * t)
        pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    draw.line(pts, fill=ink, width=max(8, int(r * 0.12)), joint="curve")
    # Classic sweeping pointed leaf-blade flourish coming off outer spiral
    tail = [
        (cx - r * 0.96, cy + r * 0.46),
        (cx - r * 1.48, cy + r * 0.22),
        (cx - r * 0.84, cy - r * 0.22),
    ]
    draw.line(tail, fill=ink, width=max(8, int(r * 0.12)), joint="curve")
    # Small triangle nib at top-right
    draw.polygon([
        (cx + r * 0.62, cy - r * 0.54),
        (cx + r * 1.10, cy - r * 0.72),
        (cx + r * 0.84, cy - r * 0.26),
    ], fill=ink)


import math


def paint_atlas(out_path: str, transformed: bool):
    # Clean warm anime peach-tan skin matching the Shippuden reference!
    skin_light = (255, 212, 180) if not transformed else (255, 202, 162)
    img = Image.new("RGBA", (S, S), (*skin_light, 255))
    draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 1: FACE FRONT [0.00, 0.00, 0.51, 0.51] (Maps z in [0.50, 1.72])
    # ------------------------------------------------------------------
    # Subtle soft cel shadow under headband along very top forehead edge
    draw.rectangle([p(0.00, 0.00), p(0.51, 0.115)], fill=(234, 182, 148, 255))
    # Subtle warm cel chin/neck underside shadow
    draw.pieslice([p(0.10, 0.42), p(0.42, 0.54)], start=14, end=166, fill=(238, 186, 152, 255))

    # Determined, crisp Naruto blonde eyebrows positioned cleanly ABOVE the large blue eyes!
    brow_col = (218, 174, 34, 255) if not transformed else (222, 68, 16, 255)
    brow_ink = (34, 26, 24, 255)
    for side in (-1, 1):
        cx = 0.26 + side * 0.088
        top_b = cubic_bezier(p(cx - side * 0.056, 0.142), p(cx - side * 0.01, 0.126), p(cx + side * 0.032, 0.116), p(cx + side * 0.062, 0.128), 14)
        bot_b = list(reversed(cubic_bezier(p(cx - side * 0.052, 0.156), p(cx - side * 0.01, 0.140), p(cx + side * 0.032, 0.130), p(cx + side * 0.058, 0.140), 14)))
        draw.polygon(top_b + bot_b, fill=brow_col, outline=brow_ink)
        draw.line(top_b + bot_b + [top_b[0]], fill=brow_ink, width=4)

    # Clean minimal anime nose (delicate angled line + soft peach shadow — NO dark blotch!)
    draw.polygon([p(0.258, 0.296), p(0.270, 0.324), p(0.256, 0.328)], fill=(230, 174, 140, 255))
    draw.line([p(0.261, 0.300), p(0.267, 0.323), p(0.257, 0.327)], fill=(142, 92, 72, 235), width=4)

    # ICONIC 3 THIN CRISP NARUTO WHISKER MARKS ON EACH CHEEK (sleek & tapered like the anime!)
    w_col = (118, 72, 54, 255) if not transformed else (36, 14, 14, 255)
    w_thick = 7 if not transformed else 13
    for side in (-1, 1):
        bx = 0.26 + side * 0.132
        for vy, tilt in ((0.300, -0.014), (0.332, -0.004), (0.364, 0.008)):
            x_a = bx - side * 0.044
            x_b = bx + side * 0.046
            draw.line([p(x_a, vy), p(x_b, vy + tilt)], fill=w_col, width=w_thick)

    # AUTHENTIC CONFIDENT NARUTO CLOSED-MOUTH SMIRK (from uploaded Shippuden reference!)
    if transformed:
        # Fierce Kyuubi fang grin when transformed!
        top_m = cubic_bezier(p(0.194, 0.400), p(0.242, 0.394), p(0.285, 0.386), p(0.328, 0.372), 16)
        bot_m = list(reversed(cubic_bezier(p(0.208, 0.422), p(0.256, 0.434), p(0.296, 0.424), p(0.322, 0.396), 16)))
        draw.polygon(top_m + bot_m, fill=(255, 252, 246, 255))
        draw.line(top_m + bot_m + [top_m[0]], fill=(24, 16, 20, 255), width=7)
    else:
        smirk = cubic_bezier(p(0.214, 0.402), p(0.246, 0.406), p(0.280, 0.400), p(0.312, 0.384), 20)
        draw.line(smirk, fill=(88, 48, 38, 255), width=8, joint="curve")
        # Crisp subtle lower lip shadow dash
        draw.line([p(0.250, 0.422), p(0.270, 0.420)], fill=(214, 156, 126, 255), width=5)

    # ------------------------------------------------------------------
    # REGION 3: BRUSHED-SILVER FOREHEAD PLATE + 6 RIVETS + SPIRAL CREST
    # ------------------------------------------------------------------
    draw_linear_grad(img, (0.52, 0.02, 0.98, 0.18), (228, 234, 242), (168, 178, 192))
    draw.polygon([p(0.57, 0.02), p(0.64, 0.02), p(0.58, 0.18), p(0.53, 0.18)], fill=(250, 252, 255, 205))
    draw.polygon([p(0.83, 0.02), p(0.87, 0.02), p(0.82, 0.18), p(0.79, 0.18)], fill=(246, 250, 255, 175))
    draw.rectangle([p(0.525, 0.025), p(0.975, 0.175)], outline=(24, 26, 34, 255), width=9)
    for rx in (0.552, 0.948):
        for ry in (0.048, 0.100, 0.152):
            cx_px, cy_px = p(rx, ry)
            draw.ellipse([cx_px - 11, cy_px - 11, cx_px + 11, cy_px + 11], fill=(122, 130, 144, 255), outline=(22, 24, 32, 255), width=4)
    c_px, c_py = p(0.75, 0.100)
    draw_shinobi_spiral_crest(draw, c_px, c_py, int(0.052 * S))

    # ------------------------------------------------------------------
    # REGION 4: EXPRESSIVE LARGE CERULEAN-BLUE NARUTO EYES (ALPHA CUTOUT)
    # ------------------------------------------------------------------
    draw.rectangle([p(0.52, 0.19), p(0.98, 0.38)], fill=(0, 0, 0, 0))
    draw_naruto_anime_eye(img, (0.53, 0.195, 0.745, 0.37), side=-1, transformed=transformed)
    draw_naruto_anime_eye(img, (0.755, 0.195, 0.97, 0.37), side=1, transformed=transformed)
    draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 5: SHIPPUDEN JET-BLACK HEADBAND CLOTH (#23262E)
    # ------------------------------------------------------------------
    draw_linear_grad(img, (0.52, 0.39, 0.74, 0.58), (44, 48, 56), (24, 26, 34))
    draw.line([p(0.52, 0.415), p(0.74, 0.415)], fill=(68, 72, 84, 255), width=5)
    draw.line([p(0.52, 0.555), p(0.74, 0.555)], fill=(14, 16, 22, 255), width=6)

    # ------------------------------------------------------------------
    # REGION 6: PURE COHESIVE SHIPPUDEN NARUTO LEMON-BLONDE HAIR (NO pencil-tip band!)
    # ------------------------------------------------------------------
    if transformed:
        draw_linear_grad(img, (0.02, 0.52, 0.48, 0.98), (255, 206, 52), (236, 94, 18))
    else:
        # Cohesive vibrant Shippuden Naruto lemon-blonde yellow (#FCE94F -> #ECC822)
        draw_linear_grad(img, (0.02, 0.52, 0.48, 0.98), (254, 238, 72), (234, 198, 28))
        sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        ImageDraw.Draw(sheen).rectangle([p(0.02, 0.64), p(0.48, 0.72)], fill=(255, 252, 168, 115))
        sheen = sheen.filter(ImageFilter.GaussianBlur(radius=28))
        img.alpha_composite(sheen)
        draw = ImageDraw.Draw(img)

    # ------------------------------------------------------------------
    # REGION 7: SLEEK FITTED SHIPPUDEN JET-BLACK COLLAR + ORANGE CHEST + SILVER ZIPPER
    # ------------------------------------------------------------------
    # Lower chest: iconic Naruto Shippuden vibrant orange (#F2742C)
    draw_linear_grad(img, (0.52, 0.80, 0.98, 0.98), (246, 122, 48), (224, 96, 32))
    # Upper collar & shoulders: sleek fitted Shippuden charcoal-black (#282C34)
    draw_linear_grad(img, (0.52, 0.60, 0.98, 0.80), (46, 50, 58), (32, 35, 42))
    # Crisp dark outline trim at top collar rim & black-orange seam
    draw.rectangle([p(0.52, 0.60), p(0.98, 0.625)], fill=(20, 22, 28, 255))
    draw.rectangle([p(0.52, 0.79), p(0.98, 0.81)], fill=(18, 20, 26, 255))
    # Iconic sleek light-grey/silver vertical front zipper straight down the collar!
    draw.rectangle([p(0.738, 0.61), p(0.762, 0.98)], fill=(22, 24, 30, 255))
    draw.rectangle([p(0.744, 0.61), p(0.756, 0.98)], fill=(214, 220, 228, 255))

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
