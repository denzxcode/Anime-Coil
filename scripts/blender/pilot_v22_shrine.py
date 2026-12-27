"""
Anime Coil 2.2 — Blender 5.2 Milestone B Flagship Environment Section:
Crimson Torii Courtyard Architectural Kit (modeled from ref_torii_courtyard_v22).

Produces a cohesive modular Shinto shrine sanctuary kit inspired by Ghost of Tsushima & Sekiro:
  1. Shrine_Torii    — Curved Myojin Torii (upturned copper-slate kasagi, vermilion shimaki & nuki,
                       inward-leaning korobi hashira pillars on basalt nemaki plinths, braided straw
                       shimenawa rope & hanging white shide zigzags).
  2. Shrine_Haiden   — Aged-cedar Worship Hall on terraced mossy ishigaki stone plinth with stone
                       stairs, curved irimoya hip-and-gable tile roof, timber veranda & warm shoji.
  3. Shrine_Chozuya  — Open timber purification water pavilion with pitched roof & mossy granite basin.
  4. Shrine_Lantern  — Moss-weathered carved 6-part ishi-doro stone lantern with warm amber firebox.
  5. Shrine_Maple    — Gnarled dark-bark Japanese maple with layered crimson & gold autumn canopies.

Every asset uses verified Blender 5.2 float_color vertex attributes (active_color set) and is
batched cleanly into Structure (MeshLambert/Toon vertex colors) + Glow (emissive lanterns/shoji).
"""

import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[2]
BLEND_DIR = ROOT / "assets" / "pilot-v21"
GLB_DIR = ROOT / "public" / "assets" / "pilot"
BLEND_DIR.mkdir(parents=True, exist_ok=True)
GLB_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str, a: float = 1.0):
    h = h.lstrip("#")
    return (
        srgb_to_linear(int(h[0:2], 16) / 255.0),
        srgb_to_linear(int(h[2:4], 16) / 255.0),
        srgb_to_linear(int(h[4:6], 16) / 255.0),
        a,
    )


def lerp_rgba(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(c1[i] * (1.0 - t) + c2[i] * t for i in range(4))


def col_layer(bm: bmesh.types.BMesh):
    return bm.loops.layers.float_color.get("Col") or bm.loops.layers.float_color.new("Col")


def paint_new(bm: bmesh.types.BMesh, prev, col_top, col_bot=None, z_min=0.0, z_max=1.0):
    col_bot = col_bot or col_top
    layer = col_layer(bm)
    for f in bm.faces:
        if f not in prev:
            for lp in f.loops:
                t = (lp.vert.co.z - z_min) / max(0.001, z_max - z_min)
                lp[layer] = lerp_rgba(col_bot, col_top, t)


def add_box(bm, cx, cy, cz, sx, sy, sz, col_top, col_bot=None, rot_x=0.0, rot_y=0.0, rot_z=0.0):
    prev = set(bm.faces)
    res = bmesh.ops.create_cube(bm, size=1.0)
    rot = Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_y, 4, "Y") @ Matrix.Rotation(rot_x, 4, "X")
    for v in res["verts"]:
        v.co = (rot @ Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))) + Vector((cx, cy, cz))
    paint_new(bm, prev, col_top, col_bot, cz - sz * 0.5, cz + sz * 0.5)


def add_tapered_cyl(bm, cx, cy, cz, r_bot, r_top, h, segs, col_top, col_bot=None, tilt_y=0.0):
    prev = set(bm.faces)
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=h)
    rot = Matrix.Rotation(tilt_y, 4, "Y")
    for v in res["verts"]:
        v.co = (rot @ v.co) + Vector((cx, cy, cz))
    paint_new(bm, prev, col_top, col_bot, cz - h * 0.5, cz + h * 0.5)


def add_curved_beam(bm, span_x, y_off, z_mid, width_y, thick_z, curve_up, segs, col_top, col_bot=None):
    """Creates an authentically upturned Japanese curved lintel (kasagi / shimaki / irimoya eave)."""
    col_bot = col_bot or col_top
    layer = col_layer(bm)
    prev_ring = None
    for i in range(segs + 1):
        t = (i / segs) * 2.0 - 1.0  # -1..+1
        x = t * span_x * 0.5
        lift = (t * t) * curve_up
        flared_w = width_y * (1.0 + 0.12 * abs(t))
        z0 = z_mid + lift - thick_z * 0.5
        z1 = z_mid + lift + thick_z * 0.5
        curr = (
            bm.verts.new(Vector((x, y_off - flared_w * 0.5, z0))),
            bm.verts.new(Vector((x, y_off + flared_w * 0.5, z0))),
            bm.verts.new(Vector((x, y_off + flared_w * 0.5, z1))),
            bm.verts.new(Vector((x, y_off - flared_w * 0.5, z1))),
        )
        if prev_ring:
            for k in range(4):
                kn = (k + 1) % 4
                f = bm.faces.new((prev_ring[k], curr[k], curr[kn], prev_ring[kn]))
                c = col_top if k == 2 else col_bot if k == 0 else lerp_rgba(col_bot, col_top, 0.5)
                for lp in f.loops:
                    lp[layer] = c
        prev_ring = curr
    # Cap both ends
    if prev_ring:
        f_end = bm.faces.new(prev_ring)
        for lp in f_end.loops:
            lp[layer] = col_bot


def make_mat(name: str, rough: float, emissive: float = 0.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive > 0.0:
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def finalize(name: str, bm: bmesh.types.BMesh, mat, parent, batch: str):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color = mesh.color_attributes[0]
        mesh.color_attributes.render_color_index = 0
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    obj.parent = parent
    obj["batch"] = batch
    bpy.context.scene.collection.objects.link(obj)
    return obj


# Shared Shinto Shrine Palette (matched directly to ref_torii_courtyard_v22)
VERMILION_HI = hex_rgba("#d9442c")
VERMILION_LO = hex_rgba("#8e2519")
COPPER_ROOF_HI = hex_rgba("#384354")
COPPER_ROOF_LO = hex_rgba("#1b212d")
CEDAR_HI = hex_rgba("#6b4a36")
CEDAR_LO = hex_rgba("#3b261c")
STONE_HI = hex_rgba("#707a85")
STONE_LO = hex_rgba("#3c444d")
MOSS_STONE = hex_rgba("#4c6148")
STRAW_HI = hex_rgba("#d6ba7d")
STRAW_LO = hex_rgba("#8c7344")
PAPER_WHITE = hex_rgba("#f5efe2")
SHOJI_WARM = hex_rgba("#ffcb78")
LANTERN_AMBER = hex_rgba("#ffd97d")
WATER_TEAL = hex_rgba("#3b8a99")
BARK_HI = hex_rgba("#47352c")
BARK_LO = hex_rgba("#241914")
MAPLE_CRIMSON = hex_rgba("#cf3429")
MAPLE_ORANGE = hex_rgba("#e86c25")
MAPLE_GOLD = hex_rgba("#f0b53e")


def build_myojin_torii(root, mat_stone, mat_glow, mobile: bool):
    """Authentic curved Myojin Torii (base span ~16, height ~16.5)."""
    grp = bpy.data.objects.new("Shrine_Torii", None)
    grp.parent = root
    bpy.context.scene.collection.objects.link(grp)
    bm = bmesh.new()
    segs = 8 if mobile else 12

    span = 6.8
    for side in (-1.0, 1.0):
        # Hexagonal basalt nemaki base plinth + mossy collar
        add_tapered_cyl(bm, side * span, 0.0, 1.0, 1.45, 1.18, 2.0, 6, STONE_HI, MOSS_STONE)
        # Slightly inward-leaning (korobi) vermilion hashira pillar
        add_tapered_cyl(bm, side * (span - 0.25), 0.0, 8.2, 0.92, 0.78, 13.8, segs, VERMILION_HI, VERMILION_LO, tilt_y=-side * 0.035)
        # Daiwa black collar ring at top of pillar
        add_tapered_cyl(bm, side * (span - 0.45), 0.0, 14.3, 0.96, 0.96, 0.55, segs, COPPER_ROOF_HI, COPPER_ROOF_LO)

    # Nuki lower tie beam + wedged kusabi blocks
    add_box(bm, 0.0, 0.0, 12.1, span * 2.55, 0.95, 1.05, VERMILION_HI, VERMILION_LO)
    for side in (-1.0, 1.0):
        add_box(bm, side * (span - 0.35), 0.0, 12.1, 1.85, 1.25, 1.35, COPPER_ROOF_HI, COPPER_ROOF_LO)

    # Curved Shimaki (vermilion under-lintel) & Kasagi (upturned dark copper roof lintel)
    b_segs = 8 if mobile else 14
    add_curved_beam(bm, span * 2.95, 0.0, 14.9, 1.55, 0.95, 1.45, b_segs, VERMILION_HI, VERMILION_LO)
    add_curved_beam(bm, span * 3.18, 0.0, 15.75, 2.25, 0.78, 1.75, b_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)

    # Central gakuzuka strut + framed black-and-gold shrine name plaque
    add_box(bm, 0.0, 0.0, 13.5, 1.15, 0.85, 2.2, COPPER_ROOF_HI, COPPER_ROOF_LO)
    add_box(bm, 0.0, -0.58, 13.5, 1.65, 0.22, 2.1, COPPER_ROOF_LO, COPPER_ROOF_LO)

    # Sacred braided Shimenawa straw rope draped below nuki + 5 hanging white shide zigzags
    rope_segs = 8 if mobile else 12
    prev_p = None
    for i in range(rope_segs + 1):
        t = (i / rope_segs) * 2.0 - 1.0
        x = t * (span - 0.9)
        z = 11.15 - (1.0 - t * t) * 1.15
        r = 0.22 + (1.0 - t * t) * 0.24
        if prev_p:
            mx, mz = (prev_p[0] + x) * 0.5, (prev_p[1] + z) * 0.5
            ang = math.atan2(z - prev_p[1], x - prev_p[0])
            add_box(bm, mx, -0.55, mz, math.hypot(x - prev_p[0], z - prev_p[1]) + 0.12, r * 1.4, r * 1.4, STRAW_HI, STRAW_LO, rot_y=-ang)
        prev_p = (x, z)
    for xi in (-3.2, -1.6, 0.0, 1.6, 3.2):
        t = xi / (span - 0.9)
        z = 10.65 - (1.0 - t * t) * 1.15
        add_box(bm, xi, -0.68, z, 0.26, 0.06, 0.75, PAPER_WHITE, PAPER_WHITE, rot_z=0.22)

    bm_g = bmesh.new()
    add_box(bm_g, 0.0, -0.72, 13.5, 1.25, 0.08, 1.65, LANTERN_AMBER, STRAW_HI)

    finalize("Shrine_Torii_Stone", bm, mat_stone, grp, "Stone")
    finalize("Shrine_Torii_Glow", bm_g, mat_glow, grp, "Windows")


def build_haiden_hall(root, mat_stone, mat_glow, mobile: bool):
    """Elevated aged-cedar Haiden Worship Hall on mossy ishigaki stone terrace (width ~30, depth ~20, height ~22)."""
    grp = bpy.data.objects.new("Shrine_Haiden", None)
    grp.parent = root
    bpy.context.scene.collection.objects.link(grp)
    bm = bmesh.new()
    bm_g = bmesh.new()

    # 1. Terraced mossy ishigaki stone foundation & wide central stone stair approach (facing -Y_b = +Z_3)
    add_box(bm, 0.0, 1.5, 1.8, 30.0, 18.0, 3.6, STONE_HI, MOSS_STONE)
    add_box(bm, 0.0, 1.5, 3.7, 30.8, 18.6, 0.45, STONE_HI, STONE_LO)
    # 5 wide stone steps descending forward (-Y_b)
    for si in range(5):
        sy = -7.8 - si * 1.15
        sz = 3.2 - si * 0.68
        add_box(bm, 0.0, sy, sz * 0.5, 10.2, 1.25, sz, STONE_HI, MOSS_STONE)
    # Stone stair cheek walls
    for side in (-1.0, 1.0):
        add_box(bm, side * 5.5, -10.1, 1.75, 0.95, 5.8, 3.5, STONE_HI, MOSS_STONE)

    # 2. Timber engawa veranda deck + railings + cedar pillars
    add_box(bm, 0.0, 1.2, 4.3, 25.4, 14.8, 0.85, CEDAR_HI, CEDAR_LO)
    for sx in (-12.2, -7.8, -3.6, 3.6, 7.8, 12.2):
        add_tapered_cyl(bm, sx, -5.6, 8.6, 0.48, 0.44, 8.2, 6, CEDAR_HI, CEDAR_LO)
        add_tapered_cyl(bm, sx, 7.8, 8.6, 0.48, 0.44, 8.2, 6, CEDAR_HI, CEDAR_LO)
    # Veranda handrails on left & right of central entry
    for side in (-1.0, 1.0):
        add_box(bm, side * 8.1, -6.0, 5.7, 8.4, 0.35, 0.28, CEDAR_HI, CEDAR_LO)
        add_box(bm, side * 12.5, 1.2, 5.7, 0.35, 14.4, 0.28, CEDAR_HI, CEDAR_LO)

    # 3. Main sanctuary timber walls & warm glowing shoji lattice windows
    add_box(bm, 0.0, 1.5, 8.6, 22.0, 11.4, 7.8, CEDAR_LO, CEDAR_LO)
    # Central glowing sanctuary doorway + side shoji screens
    add_box(bm_g, 0.0, -4.3, 7.8, 6.2, 0.16, 5.2, SHOJI_WARM, LANTERN_AMBER)
    for side in (-1.0, 1.0):
        add_box(bm_g, side * 7.2, -4.3, 8.2, 5.6, 0.16, 4.4, SHOJI_WARM, LANTERN_AMBER)
        # Wooden shoji muntin grid bars over the warm glow
        for mx in (-1.8, 0.0, 1.8):
            add_box(bm, side * 7.2 + mx, -4.42, 8.2, 0.18, 0.18, 4.5, CEDAR_HI, CEDAR_LO)
        add_box(bm, side * 7.2, -4.42, 8.2, 5.8, 0.18, 0.18, CEDAR_HI, CEDAR_LO)

    # Offering box (saisen-bako) + sacred shimenawa across central portico
    add_box(bm, 0.0, -5.0, 5.4, 3.6, 1.5, 1.4, CEDAR_HI, CEDAR_LO)
    add_box(bm, 0.0, -5.85, 10.6, 7.2, 0.65, 0.65, STRAW_HI, STRAW_LO)
    for xi in (-2.2, 0.0, 2.2):
        add_box(bm, xi, -6.1, 9.85, 0.28, 0.08, 0.85, PAPER_WHITE, PAPER_WHITE, rot_z=0.18)

    # 4. Sculpted Curved Irimoya Hip-and-Gable Slate Tile Roof (layered sweeps + upturned eaves + ridge)
    eave_segs = 8 if mobile else 12
    # Lower flaring skirt
    add_curved_beam(bm, 29.6, 1.4, 13.3, 18.4, 1.15, 1.65, eave_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)
    # Upper pitched roof tiers narrowing to main ridge
    for tier, (wx, wy, z, h) in enumerate([
        (26.4, 14.6, 14.9, 1.8),
        (22.8, 10.4, 16.8, 2.0),
        (19.6, 6.2, 18.7, 1.9),
        (17.8, 2.4, 20.2, 1.3),
    ]):
        add_curved_beam(bm, wx, 1.4, z, wy, h, 0.9 - tier * 0.15, eave_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)
    # Main ornamental ridge beam (omune) + upturned chigi/onigawara end caps
    add_box(bm, 0.0, 1.4, 21.3, 19.2, 1.25, 1.15, COPPER_ROOF_HI, COPPER_ROOF_LO)
    for side in (-1.0, 1.0):
        add_box(bm, side * 9.8, 1.4, 22.1, 1.1, 1.5, 1.8, COPPER_ROOF_HI, STRAW_HI)
    # Front curved karahafu portico canopy over central steps
    add_curved_beam(bm, 10.6, -6.6, 12.6, 5.4, 0.95, 1.1, eave_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)

    finalize("Shrine_Haiden_Stone", bm, mat_stone, grp, "Stone")
    finalize("Shrine_Haiden_Glow", bm_g, mat_glow, grp, "Windows")


def build_chozuya(root, mat_stone, mat_glow, mobile: bool):
    """Purification water pavilion (width ~8.5, depth ~6.5, height ~7.8)."""
    grp = bpy.data.objects.new("Shrine_Chozuya", None)
    grp.parent = root
    bpy.context.scene.collection.objects.link(grp)
    bm = bmesh.new()
    bm_g = bmesh.new()

    add_box(bm, 0.0, 0.0, 0.3, 8.6, 6.6, 0.6, STONE_HI, MOSS_STONE)
    for sx in (-3.2, 3.2):
        for sy in (-2.2, 2.2):
            add_tapered_cyl(bm, sx, sy, 2.9, 0.34, 0.30, 4.8, 6, CEDAR_HI, CEDAR_LO)
    # Carved granite water basin + shimmering teal water surface
    add_box(bm, 0.0, 0.0, 1.35, 3.8, 2.2, 1.6, STONE_HI, MOSS_STONE)
    add_box(bm_g, 0.0, 0.0, 2.18, 3.2, 1.6, 0.12, WATER_TEAL, WATER_TEAL)
    # Curved pitched tile roof
    e_segs = 6 if mobile else 10
    add_curved_beam(bm, 10.2, 0.0, 5.6, 8.2, 0.75, 0.85, e_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)
    add_curved_beam(bm, 8.6, 0.0, 6.6, 5.0, 1.15, 0.55, e_segs, COPPER_ROOF_HI, COPPER_ROOF_LO)
    add_box(bm, 0.0, 0.0, 7.5, 8.8, 0.75, 0.75, COPPER_ROOF_HI, COPPER_ROOF_LO)

    finalize("Shrine_Chozuya_Stone", bm, mat_stone, grp, "Stone")
    finalize("Shrine_Chozuya_Glow", bm_g, mat_glow, grp, "Windows")


def build_ishi_doro(root, mat_stone, mat_glow, mobile: bool):
    """Carved moss-weathered 6-part Ishi-doro stone lantern (height ~6.8)."""
    grp = bpy.data.objects.new("Shrine_Lantern", None)
    grp.parent = root
    bpy.context.scene.collection.objects.link(grp)
    bm = bmesh.new()
    bm_g = bmesh.new()
    segs = 6

    # Kiso hexagonal base + mossy foot
    add_tapered_cyl(bm, 0.0, 0.0, 0.45, 1.45, 1.15, 0.9, segs, STONE_HI, MOSS_STONE)
    # Tapered Sao stone shaft
    add_tapered_cyl(bm, 0.0, 0.0, 2.15, 0.46, 0.38, 2.6, segs, STONE_HI, STONE_LO)
    # Chudai lotus platform
    add_tapered_cyl(bm, 0.0, 0.0, 3.65, 0.52, 1.12, 0.65, segs, STONE_HI, MOSS_STONE)
    # Hibukuro carved stone corner posts around warm amber firebox
    add_tapered_cyl(bm_g, 0.0, 0.0, 4.65, 0.62, 0.62, 1.25, segs, LANTERN_AMBER, SHOJI_WARM)
    for k in range(6):
        a = (k / 6.0) * math.tau
        add_box(bm, math.cos(a) * 0.72, math.sin(a) * 0.72, 4.65, 0.16, 0.16, 1.4, STONE_HI, STONE_LO)
    # Sweeping Kasa umbrella roof + Hoju jewel finial
    add_tapered_cyl(bm, 0.0, 0.0, 5.75, 1.68, 0.42, 0.95, segs, STONE_HI, MOSS_STONE)
    add_tapered_cyl(bm, 0.0, 0.0, 6.45, 0.36, 0.08, 0.6, segs, STONE_HI, STONE_LO)

    finalize("Shrine_Lantern_Stone", bm, mat_stone, grp, "Stone")
    finalize("Shrine_Lantern_Glow", bm_g, mat_glow, grp, "Windows")


def build_autumn_maple(root, mat_stone, mobile: bool):
    """Sculpted gnarled Japanese autumn maple with layered crimson/orange/gold canopy clusters."""
    grp = bpy.data.objects.new("Shrine_Maple", None)
    grp.parent = root
    bpy.context.scene.collection.objects.link(grp)
    bm = bmesh.new()
    segs = 6 if mobile else 8

    # Gnarled main trunk + 3 twisted primary limbs
    add_tapered_cyl(bm, 0.0, 0.0, 3.4, 1.15, 0.68, 6.8, segs, BARK_HI, BARK_LO, tilt_y=0.14)
    limbs = [
        (-1.6, 0.4, 7.6, 0.52, 0.24, 5.2, 0.48),
        (1.8, -0.6, 7.2, 0.48, 0.22, 4.8, -0.52),
        (0.2, 1.5, 8.4, 0.44, 0.20, 4.4, 0.22),
    ]
    for (lx, ly, lz, rb, rt, lh, tilt) in limbs:
        add_tapered_cyl(bm, lx, ly, lz, rb, rt, lh, segs, BARK_HI, BARK_LO, tilt_y=tilt)

    # Layered sculptural autumn maple foliage pads (not plain spheres!)
    canopies = [
        (0.0, 0.2, 11.4, 5.2, 4.6, 2.3, MAPLE_CRIMSON, MAPLE_ORANGE),
        (-3.6, 0.8, 9.8, 4.1, 3.6, 1.9, MAPLE_ORANGE, MAPLE_CRIMSON),
        (3.8, -1.0, 9.4, 4.0, 3.8, 1.8, MAPLE_GOLD, MAPLE_ORANGE),
        (0.8, 3.0, 10.2, 3.8, 3.4, 1.8, MAPLE_CRIMSON, MAPLE_GOLD),
        (-2.2, -2.4, 8.6, 3.2, 3.0, 1.6, MAPLE_ORANGE, MAPLE_CRIMSON),
    ]
    sub = 1 if mobile else 2
    for (cx, cy, cz, rx, ry, rz, c_top, c_bot) in canopies:
        prev = set(bm.faces)
        res = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        for v in res["verts"]:
            # Flatten underside & add organic lobe ripple for hand-painted anime maple pads
            ripple = 1.0 + 0.14 * math.sin(v.co.x * 4.2 + v.co.y * 3.7)
            vz = v.co.z * (0.55 if v.co.z < 0 else 1.0)
            v.co = Vector((cx + v.co.x * rx * ripple, cy + v.co.y * ry * ripple, cz + vz * rz))
        paint_new(bm, prev, c_top, c_bot, cz - rz * 0.6, cz + rz)

    finalize("Shrine_Maple_Stone", bm, mat_stone, grp, "Stone")


def build_profile(profile: str):
    clear_scene()
    mobile = profile == "mobile"

    root = bpy.data.objects.new(f"ShrineKitV22_{profile}", None)
    root["schemaVersion"] = 2
    root["profile"] = profile
    bpy.context.scene.collection.objects.link(root)

    mat_stone = make_mat("Shrine_Surface_Mat", rough=0.82, emissive=0.0)
    mat_glow = make_mat("Shrine_Glow_Mat", rough=0.32, emissive=1.15)

    build_myojin_torii(root, mat_stone, mat_glow, mobile)
    build_haiden_hall(root, mat_stone, mat_glow, mobile)
    build_chozuya(root, mat_stone, mat_glow, mobile)
    build_ishi_doro(root, mat_stone, mat_glow, mobile)
    build_autumn_maple(root, mat_stone, mobile)

    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    draws = sum(1 for o in bpy.data.objects if o.type == "MESH")
    print(f"[PILOT-v22] shrine-section-v22-{profile}: {draws} meshes, {tris} tris")

    if profile == "desktop":
        blend_path = BLEND_DIR / "shrine-section-v22.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    glb_path = GLB_DIR / f"shrine-section-v22-{profile}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
    )
    print(f"  Exported -> {glb_path} ({glb_path.stat().st_size} bytes)")


def main():
    for profile in ("desktop", "mobile"):
        build_profile(profile)


if __name__ == "__main__":
    main()
