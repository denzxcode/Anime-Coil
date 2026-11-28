"""
Anime Coil v3 — Crimson Torii Courtyard Modular Architectural Kit Builder (Blender 5.2 LTS)
Faithfully matched to approved GPT Image production references:
  - 05_torii_courtyard_architecture_layout.png
  - 06_torii_modular_assets_breakdown.png
  - 07_torii_materials_lighting_atmosphere.png

Exports 6 clean, cel-shaded modular architectural assets in shrine-section-v22-{desktop,mobile}.glb:
  1. Shrine_Torii    — Curved vermilion Myojin Torii gate + braided shimenawa rope + 5 shide + granite stairs
  2. Shrine_Haiden   — Cedar Haiden worship hall + glowing shoji screens + curved copper-patina irimoya roof
  3. Shrine_Chozuya  — Open 4-post cedar water pavilion + carved mossy granite tsukubai basin + bamboo spout
  4. Shrine_Lantern  — Hexagonal carved mossy granite Ishi-doro stone lantern + warm glowing firebox
  5. Shrine_Wall     — Beveled stacked mossy Ishigaki stone retaining wall module
  6. Shrine_Maple    — Gnarled dark-bark Japanese Momiji autumn maple with layered crimson/amber canopy shelves
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
BLEND_DIR = os.path.join(REPO, "assets", "pilot-v3")
GLB_DIR = os.path.join(REPO, "public", "assets", "pilot")
QA_DIR = r"C:\Users\denze\.gemini\antigravity\brain\85a19cc9-20d1-4184-b0ed-d89b3770a910\evidence_v3"

os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(GLB_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def hex_rgba(h: str, a: float = 1.0):
    h = h.lstrip('#')
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    # sRGB to linear for Blender 5.2 float_color!
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), a)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'


def make_vcol_mat(name: str, glow: bool = False, roughness: float = 0.65):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    if glow and "Emission Color" in bsdf.inputs:
        nt.links.new(vcol.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.85
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def paint_faces(bm, faces, col_hex: str):
    layer = bm.loops.layers.float_color.get("Col") or bm.loops.layers.float_color.new("Col")
    rgba = hex_rgba(col_hex)
    for f in faces:
        for l in f.loops:
            l[layer] = rgba


def add_box(bm, cx, cy, cz, sx, sy, sz, col_hex: str, rot=(0, 0, 0)):
    prev = set(bm.faces)
    mat = Matrix.Translation((cx, cy, cz)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    new_f = set(bm.faces) - prev
    paint_faces(bm, new_f, col_hex)
    return new_f


def add_cyl(bm, cx, cy, cz, r1, r2, depth, segs, col_hex: str, rot=(0, 0, 0)):
    prev = set(bm.faces)
    mat = Matrix.Translation((cx, cy, cz)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat)
    new_f = set(bm.faces) - prev
    paint_faces(bm, new_f, col_hex)
    return new_f


def add_curved_roof_beam(bm, span_x, y_center, z_base, height, depth, curve_lift, segs, col_hex: str, top_flare=1.0):
    """Creates a true gracefully upturned Japanese shrine kasagi beam / curved roof tier."""
    prev = set(bm.faces)
    rings = []
    for i in range(segs + 1):
        t = (i / segs) * 2.0 - 1.0  # -1..1
        x = t * (span_x * 0.5)
        lift = curve_lift * (t * t) ** 1.25
        # Slight upward flare at ends
        end_w = 1.0 + 0.14 * (t * t)
        hw = depth * 0.5 * end_w
        hh = height * 0.5
        zc = z_base + lift
        ring = [
            bm.verts.new((x, y_center - hw, zc - hh)),
            bm.verts.new((x, y_center + hw, zc - hh)),
            bm.verts.new((x, y_center + hw * top_flare, zc + hh)),
            bm.verts.new((x, y_center - hw * top_flare, zc + hh)),
        ]
        rings.append(ring)
    for i in range(segs):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
    bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
    bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))
    new_f = set(bm.faces) - prev
    paint_faces(bm, new_f, col_hex)
    return new_f


def add_curved_shrine_roof(bm, w, d, z_eave, ridge_h, eave_curl, segs_x, col_tile, col_ridge, col_eave):
    """Builds a sculpted upturned curved irimoya/kawara tiled Japanese shrine roof."""
    prev_tile = set(bm.faces)
    rows = 5
    # Left-to-right grid across front & back slopes
    for side_y in (-1, 1):
        grid = []
        for ix in range(segs_x + 1):
            tx = (ix / segs_x) * 2.0 - 1.0  # -1..1
            row = []
            for ir in range(rows + 1):
                tr = ir / rows  # 0 = ridge, 1 = outer eave!
                # Irimoya hip taper at top + sweeping outward flare at eaves
                x_span = (w * 0.5) * (0.68 + 0.32 * (tr ** 0.72))
                x = tx * x_span
                y = side_y * (d * 0.5) * (tr ** 0.92)
                # Concave Japanese roof curve + upturned corner eaves!
                slope_z = ridge_h * ((1.0 - tr) ** 1.45)
                corner_up = eave_curl * (tx * tx) * (tr ** 1.3)
                z = z_eave + slope_z + corner_up
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        for ix in range(segs_x):
            for ir in range(rows):
                v00, v01 = grid[ix][ir], grid[ix][ir + 1]
                v10, v11 = grid[ix + 1][ir], grid[ix + 1][ir + 1]
                if side_y > 0:
                    bm.faces.new((v00, v01, v11, v10))
                else:
                    bm.faces.new((v00, v10, v11, v01))
        # Subtle underside soffit rim
        for ix in range(segs_x):
            a = grid[ix][rows]
            b = grid[ix + 1][rows]
            a2 = bm.verts.new((a.co.x, a.co.y * 0.90, a.co.z - 0.35))
            b2 = bm.verts.new((b.co.x, b.co.y * 0.90, b.co.z - 0.35))
            if side_y > 0:
                bm.faces.new((a, a2, b2, b))
            else:
                bm.faces.new((a, b, b2, a2))

    # End hip gables sealing left & right sides cleanly (kept low inside roof curve so zero corner poke!)
    for sx in (-1, 1):
        add_box(bm, sx * w * 0.30, 0, z_eave + ridge_h * 0.24, 0.42, d * 0.46, ridge_h * 0.40, col_eave)

    paint_faces(bm, set(bm.faces) - prev_tile, col_tile)
    # Main curved roof ridge beam + gold finials
    add_curved_roof_beam(bm, w * 0.76, 0, z_eave + ridge_h + 0.22, 0.58, 0.72, 0.55, max(6, segs_x // 2), col_ridge)
    for sx in (-1, 1):
        add_box(bm, sx * w * 0.38, 0, z_eave + ridge_h + 0.76, 0.55, 0.55, 0.75, "#e2b254")


def commit_mesh(name, bm, mat, parent, batch):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    ca = mesh.color_attributes[0]
    mesh.color_attributes.active_color = ca
    if hasattr(mesh.color_attributes, "render_color_index"):
        mesh.color_attributes.render_color_index = 0
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(mat)
    obj["batch"] = batch
    return obj


# ---------------------------------------------------------------------------
# 1. MYOJIN TORII GATE (Hero North Landmark — matched to 06 Panel 01)
# ---------------------------------------------------------------------------
def build_torii(parent, mat_solid, mat_glow, mobile=False):
    bm = bmesh.new()
    bm_g = bmesh.new()
    segs = 8 if mobile else 12
    # Stepped Kyoto granite entry stairs leading up to the Torii
    for st in range(4):
        w_st = 14.0 - st * 0.5
        d_st = 6.2 - st * 1.1
        add_box(bm, 0, -0.6 + st * 0.35, 0.22 + st * 0.44, w_st, d_st, 0.46, "#4c5464" if st % 2 == 0 else "#424a59")
    # Flanking low mossy granite cheek walls on stairs
    for sx in (-1, 1):
        add_box(bm, sx * 7.2, 0.0, 1.0, 1.1, 6.4, 2.0, "#3b4250")
        add_box(bm, sx * 7.2, 0.0, 2.08, 1.2, 6.5, 0.24, "#4b6a44")

    # Twin vermilion lacquered Hashira pillars on dark basalt Nemaki plinths (slight korobi tilt!)
    pillar_h = 13.6
    for sx in (-1, 1):
        px = sx * 5.6
        add_cyl(bm, px, 0, 2.35, 1.18, 1.02, 2.5, segs, "#252a36")  # basalt plinth
        add_cyl(bm, px, 0, 2.0 + pillar_h * 0.5, 0.78, 0.68, pillar_h, segs, "#c83824", rot=(0, -sx * 0.035, 0))
        # Pillar neck collar ring (daiwa)
        add_cyl(bm, px * 0.94, 0, 14.3, 0.88, 0.88, 0.52, segs, "#1e222e")

    # Lower Nuki tie beam + dark wedges (kusabi)
    add_box(bm, 0, 0, 12.1, 15.2, 0.78, 1.02, "#be3220")
    for sx in (-1, 1):
        add_box(bm, sx * 5.4, 0, 12.1, 1.8, 0.95, 0.36, "#1f2430")

    # Sweeping upturned Kasagi upper lintel + dark black-slate protective roof cap!
    add_curved_roof_beam(bm, 18.8, 0, 14.65, 0.92, 1.25, 1.35, 10 if mobile else 14, "#c93824", top_flare=1.18)
    add_curved_roof_beam(bm, 20.0, 0, 15.32, 0.62, 1.72, 1.55, 10 if mobile else 14, "#1d222f", top_flare=1.22)

    # Central Gakuzuka nameplate tablet (dark lacquered frame + warm gold calligraphic panel!)
    add_box(bm, 0, 0, 13.35, 1.65, 0.86, 2.25, "#1d222f")
    add_box(bm_g, 0, -0.46, 13.35, 1.25, 0.14, 1.82, "#f5c25c")
    add_box(bm_g, 0, 0.46, 13.35, 1.25, 0.14, 1.82, "#f5c25c")

    # Sculpted braided golden-hemp Shimenawa rope hanging gracefully across Nuki + 5 white zig-zag Shide!
    rope_segs = 10 if mobile else 14
    for i in range(rope_segs):
        t0 = (i / rope_segs) * 2.0 - 1.0
        t1 = ((i + 1) / rope_segs) * 2.0 - 1.0
        tm = 0.5 * (t0 + t1)
        x0, x1 = t0 * 5.2, t1 * 5.2
        z0 = 11.4 - 1.35 * (1.0 - t0 * t0)
        z1 = 11.4 - 1.35 * (1.0 - t1 * t1)
        thick = 0.38 - 0.14 * abs(tm)
        seg_len = math.hypot(x1 - x0, z1 - z0) + 0.12
        ang = math.atan2(z1 - z0, x1 - x0)
        add_cyl(bm, 0.5 * (x0 + x1), -0.58, 0.5 * (z0 + z1), thick, thick * 0.95, seg_len, 6, "#d4a656" if i % 2 == 0 else "#be8c3c", rot=(0, math.pi * 0.5 - ang, 0))

    # 5 crisp white zig-zag Shide paper streamers
    for sx_t in (-0.64, -0.32, 0.0, 0.32, 0.64):
        sx = sx_t * 4.8
        sz = 11.2 - 1.35 * (1.0 - sx_t * sx_t)
        add_box(bm_g, sx, -0.78, sz - 0.55, 0.34, 0.08, 0.72, "#f8f4e8", rot=(0, 0.16, 0))
        add_box(bm_g, sx + 0.12, -0.78, sz - 1.15, 0.30, 0.08, 0.65, "#f0e8d4", rot=(0, -0.18, 0))

    commit_mesh("Shrine_Torii_Body", bm, mat_solid, parent, "Stone")
    commit_mesh("Shrine_Torii_Glow", bm_g, mat_glow, parent, "Windows")


# ---------------------------------------------------------------------------
# 2. HAIDEN SHRINE HALL (Northeast Landmark — matched to 06 Panel 02)
# ---------------------------------------------------------------------------
def build_haiden(parent, mat_solid, mat_glow, mobile=False):
    bm = bmesh.new()
    bm_g = bmesh.new()
    # Elevated mossy granite foundation & stone entry stairs
    add_box(bm, 0, 0, 1.1, 24.5, 14.5, 2.2, "#464e5e")
    for st in range(4):
        add_box(bm, 0, -7.8 - st * 0.55, 1.85 - st * 0.45, 7.6, 1.1, 0.48, "#525b6c")

    # Cedar engawa veranda deck & vermilion perimeter railings
    add_box(bm, 0, 0, 2.45, 23.6, 13.6, 0.55, "#68402a")
    for sx in (-1, 1):
        add_box(bm, sx * 8.0, -6.5, 3.45, 7.4, 0.28, 0.24, "#bf3624")
        add_box(bm, sx * 8.0, -6.5, 2.95, 7.4, 0.24, 0.18, "#bf3624")
        add_box(bm, sx * 11.6, 0, 3.45, 0.28, 13.2, 0.24, "#bf3624")

    # Main timber sanctuary core + glowing warm backlit shoji lattice screens!
    add_box(bm, 0, 0.4, 5.2, 19.6, 10.2, 5.1, "#4d2f22")
    # Glowing Shoji front & side panels (warm #ffbe63 tungsten glow!)
    for ix in (-6.6, -3.2, 0.0, 3.2, 6.6):
        add_box(bm_g, ix, -4.78, 5.05, 2.55, 0.18, 3.6, "#ffbe63")
        # Dark cedar vertical lattice mullion strips
        add_box(bm, ix, -4.88, 5.05, 0.14, 0.12, 3.65, "#362018")
        add_box(bm, ix, -4.88, 5.05, 2.6, 0.12, 0.14, "#362018")
    for sx in (-1, 1):
        for iy in (-2.2, 1.6):
            add_box(bm_g, sx * 9.88, iy, 5.05, 0.18, 3.0, 3.5, "#ffba5a")

    # Vermilion sanctuary pillars supporting front eaves
    for px in (-9.6, -4.8, 4.8, 9.6):
        add_cyl(bm, px, -5.8, 5.2, 0.36, 0.34, 5.4, 8, "#bd3522")

    # Grand sweeping curved copper-patina Irimoya Kawara roof + front Chidori gable dormer!
    add_curved_shrine_roof(bm, 26.5, 16.5, 7.75, 4.6, 1.35, 8 if mobile else 12, "#2f4e54", "#1d2430", "#422a1e")
    # Curved front entry porch awning gable
    add_curved_shrine_roof(bm, 9.8, 5.8, 6.95, 2.2, 0.65, 6, "#365a60", "#222a36", "#422a1e")

    commit_mesh("Shrine_Haiden_Body", bm, mat_solid, parent, "Stone")
    commit_mesh("Shrine_Haiden_Glow", bm_g, mat_glow, parent, "Windows")


# ---------------------------------------------------------------------------
# 3. CHOZUYA WATER PAVILION (Northwest Landmark — matched to 06 Panel 03)
# ---------------------------------------------------------------------------
def build_chozuya(parent, mat_solid, mat_glow, mobile=False):
    bm = bmesh.new()
    bm_g = bmesh.new()
    # Stepped granite plinth
    add_box(bm, 0, 0, 0.35, 8.4, 6.8, 0.7, "#4b5463")
    # 4 corner cedar posts with vermilion collar ties
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, sx * 3.1, sy * 2.3, 2.6, 0.28, 0.26, 4.2, 8, "#6a3d27")
    add_box(bm, 0, -2.3, 4.3, 6.8, 0.28, 0.32, "#bd3522")
    add_box(bm, 0, 2.3, 4.3, 6.8, 0.28, 0.32, "#bd3522")
    add_box(bm, -3.1, 0, 4.3, 0.28, 5.2, 0.32, "#bd3522")
    add_box(bm, 3.1, 0, 4.3, 0.28, 5.2, 0.32, "#bd3522")

    # Carved mossy granite Tsukubai water basin + glistening water sheen + bamboo spout
    add_box(bm, 0, 0, 1.35, 3.4, 2.0, 1.3, "#545d6d")
    add_box(bm, 0, 0, 1.98, 3.55, 2.15, 0.16, "#4d6e46")  # mossy rim
    add_box(bm_g, 0, 0, 1.96, 2.8, 1.45, 0.12, "#6ec8e8")  # glistening water surface
    add_cyl(bm, 0, 0.72, 2.45, 0.10, 0.10, 2.6, 6, "#8fa658", rot=(0, math.pi * 0.5, 0))  # bamboo crossbar

    # Curved copper-patina gable roof
    add_curved_shrine_roof(bm, 9.6, 7.6, 4.55, 2.35, 0.62, 6 if mobile else 8, "#304e54", "#1d2430", "#4d2f22")

    commit_mesh("Shrine_Chozuya_Body", bm, mat_solid, parent, "Stone")
    commit_mesh("Shrine_Chozuya_Glow", bm_g, mat_glow, parent, "Windows")


# ---------------------------------------------------------------------------
# 4. ISHI-DORO STONE LANTERN (Octagonal Vertices — matched to 06 Panel 04)
# ---------------------------------------------------------------------------
def build_lantern(parent, mat_solid, mat_glow, mobile=False):
    bm = bmesh.new()
    bm_g = bmesh.new()
    segs = 6
    # Stepped mossy hexagonal granite base
    add_cyl(bm, 0, 0, 0.32, 1.45, 1.32, 0.64, segs, "#474f5f")
    add_cyl(bm, 0, 0, 0.72, 1.15, 1.05, 0.22, segs, "#4a6c44")  # moss band
    # Tapered shaft
    add_cyl(bm, 0, 0, 1.75, 0.52, 0.44, 1.95, segs, "#5a6374")
    # Flared lotus platform (chudai)
    add_cyl(bm, 0, 0, 2.88, 0.56, 1.18, 0.48, segs, "#4c5566")
    # Glowing warm tungsten-amber firebox (hibukuro) + corner granite mullions
    add_cyl(bm_g, 0, 0, 3.68, 0.72, 0.72, 1.18, segs, "#ffbd59")
    for i in range(6):
        a = (i / 6) * math.tau
        add_box(bm, math.cos(a) * 0.74, math.sin(a) * 0.74, 3.68, 0.16, 0.16, 1.24, "#3b4250", rot=(0, 0, a))
    # Flared curved hexagonal pagoda roof cap (kasa) + lotus finial (hoju)
    add_cyl(bm, 0, 0, 4.55, 1.58, 0.68, 0.74, segs, "#3c4454")
    add_cyl(bm, 0, 0, 4.96, 0.68, 0.28, 0.22, segs, "#4b6c44")  # mossy upper cap
    add_cyl(bm, 0, 0, 5.26, 0.26, 0.04, 0.44, segs, "#565f70")

    commit_mesh("Shrine_Lantern_Body", bm, mat_solid, parent, "Stone")
    commit_mesh("Shrine_Lantern_Glow", bm_g, mat_glow, parent, "Windows")


# ---------------------------------------------------------------------------
# 5. MOSSY ISHIGAKI STACKED RETAINING WALL (Perimeter — matched to 06 Panel 04)
# ---------------------------------------------------------------------------
def build_wall(parent, mat_solid, mobile=False):
    bm = bmesh.new()
    # 3 staggered courses of beveled Kyoto basalt stones + mossy coping cap
    courses = 3
    stones_per = 5 if mobile else 7
    total_w = 18.0
    sw = total_w / stones_per
    for c in range(courses):
        z = 0.55 + c * 1.12
        offset = (sw * 0.45) if c % 2 == 1 else 0.0
        for i in range(stones_per):
            x = -total_w * 0.5 + (i + 0.5) * sw + (offset if i < stones_per - 1 else -offset * 0.3)
            jitter_y = ((i * 37 + c * 17) % 7 - 3) * 0.06
            col = ("#464e5e", "#3d4554", "#50596a")[(i + c) % 3]
            add_box(bm, x, jitter_y, z, sw * 0.94, 2.1 + abs(jitter_y), 1.02, col)
    # Mossy ashlar stone coping top
    add_box(bm, 0, 0, 3.52, total_w * 1.02, 2.35, 0.38, "#476942")
    add_box(bm, 0, 0, 3.74, total_w * 1.00, 2.10, 0.16, "#556070")
    commit_mesh("Shrine_Wall_Body", bm, mat_solid, parent, "Stone")


# ---------------------------------------------------------------------------
# 6. AUTUMN MOMIJI JAPANESE MAPLE OVERHANG (Matched to 06 Panel 06)
# ---------------------------------------------------------------------------
def build_maple(parent, mat_solid, mobile=False):
    bm = bmesh.new()
    segs = 6 if mobile else 8
    # Sculpted twisting gnarled dark-bark trunk + 3 overhanging boughs
    trunk_pts = [
        (0.0, 0.0, 0.0, 1.15),
        (0.35, -0.25, 2.2, 0.92),
        (0.95, -0.55, 4.4, 0.72),
        (1.65, -0.85, 6.4, 0.52),
    ]
    for i in range(len(trunk_pts) - 1):
        x0, y0, z0, r0 = trunk_pts[i]
        x1, y1, z1, r1 = trunk_pts[i + 1]
        v = Vector((x1 - x0, y1 - y0, z1 - z0))
        mid = Vector((0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)))
        q = Vector((0, 0, 1)).rotation_difference(v.normalized())
        add_cyl(bm, mid.x, mid.y, mid.z, r0, r1, v.length + 0.25, segs, "#332624", rot=q.to_euler())

    # 3 graceful spreading boughs
    boughs = [
        ((1.2, -0.6, 5.4), (4.6, -2.6, 7.6), 0.42, 0.16),
        ((1.4, -0.7, 5.8), (-2.6, -2.2, 8.2), 0.40, 0.16),
        ((1.6, -0.8, 6.2), (0.8, 2.6, 8.6), 0.36, 0.15),
    ]
    for p0, p1, r0, r1 in boughs:
        v = Vector(p1) - Vector(p0)
        mid = (Vector(p0) + Vector(p1)) * 0.5
        q = Vector((0, 0, 1)).rotation_difference(v.normalized())
        add_cyl(bm, mid.x, mid.y, mid.z, r0, r1, v.length + 0.2, 6, "#3a2b28", rot=q.to_euler())

    # Layered stylized broad flattened Momiji autumn crimson/scarlet/gold canopy shelves (NOT spheres/cones!)
    canopies = [
        (4.6, -2.8, 7.9, 3.6, 2.9, 0.95, "#c82c22"),
        (3.4, -1.9, 8.7, 2.8, 2.3, 0.85, "#e64e24"),
        (-2.6, -2.2, 8.4, 3.4, 2.7, 0.92, "#b8241e"),
        (-1.4, -1.2, 9.2, 2.7, 2.2, 0.80, "#ec6228"),
        (0.8, 2.5, 8.8, 3.3, 2.8, 0.92, "#c62c22"),
        (1.6, -0.6, 9.6, 3.8, 3.1, 1.05, "#e04224"),
        (2.4, 0.2, 10.3, 2.5, 2.0, 0.72, "#f2942c"),  # golden sunlit crown accent!
        (-0.5, 0.8, 9.8, 2.4, 2.1, 0.74, "#f07228"),
    ]
    for cx, cy, cz, sx, sy, sz, col in canopies:
        prev = set(bm.faces)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        for v in ret["verts"]:
            # Flatten underside & scallop rim slightly for painterly layered Japanese maple shelf!
            vx, vy, vz = v.co.x * sx, v.co.y * sy, v.co.z * sz
            if vz < 0:
                vz *= 0.45
            v.co = Vector((cx + vx, cy + vy, cz + vz))
        paint_faces(bm, set(bm.faces) - prev, col)

    commit_mesh("Shrine_Maple_Body", bm, mat_solid, parent, "Stone")


def build_kit(profile: str):
    reset_scene()
    mobile = profile == "mobile"

    mat_solid = make_vcol_mat("ShrineV3_Solid", glow=False, roughness=0.68)
    mat_glow = make_vcol_mat("ShrineV3_Glow", glow=True, roughness=0.35)

    parts = [
        ("Shrine_Torii", build_torii, (mat_solid, mat_glow, mobile)),
        ("Shrine_Haiden", build_haiden, (mat_solid, mat_glow, mobile)),
        ("Shrine_Chozuya", build_chozuya, (mat_solid, mat_glow, mobile)),
        ("Shrine_Lantern", build_lantern, (mat_solid, mat_glow, mobile)),
        ("Shrine_Wall", build_wall, (mat_solid, mobile)),
        ("Shrine_Maple", build_maple, (mat_solid, mobile)),
    ]

    groups = []
    for name, fn, args in parts:
        g = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(g)
        fn(g, *args)
        groups.append(g)

    glb_path = os.path.join(GLB_DIR, f"shrine-section-v22-{profile}.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials='EXPORT',
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        use_selection=True,
    )

    tris = 0
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            obj.data.calc_loop_triangles()
            tris += len(obj.data.loop_triangles)
    print(f"[v3_shrine] Exported {glb_path} ({os.path.getsize(glb_path)} B, {tris} tris)")

    if profile == "desktop":
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "shrine-v3.blend"))
        render_shrine_kit_qa(groups)


def render_shrine_kit_qa(groups):
    """Spread the 6 shrine kit modules in a clean lineup and render a studio Blender EEVEE QA sheet."""
    offsets = [
        (-28, 0, 0),   # Torii
        (0, 6, 0),     # Haiden
        (26, 0, 0),    # Chozuya
        (-15, -16, 0), # Lantern
        (2, -16, 0),   # Wall
        (22, -14, 0),  # Maple
    ]
    for g, off in zip(groups, offsets):
        g.location = off

    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = 'PNG'

    world = bpy.data.worlds.new("ShrineQAWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.045, 0.055, 0.095, 1.0)
        bg.inputs[1].default_value = 0.85

    key = bpy.data.lights.new("DuskKey", 'SUN')
    key.energy = 2.6
    key.color = (1.0, 0.88, 0.72)
    key_obj = bpy.data.objects.new("DuskKey", key)
    key_obj.rotation_euler = Euler((math.radians(48), 0, math.radians(-32)), 'XYZ')
    bpy.context.collection.objects.link(key_obj)

    rim = bpy.data.lights.new("MoonRim", 'SUN')
    rim.energy = 1.6
    rim.color = (0.55, 0.68, 1.0)
    rim_obj = bpy.data.objects.new("MoonRim", rim)
    rim_obj.rotation_euler = Euler((math.radians(35), 0, math.radians(145)), 'XYZ')
    bpy.context.collection.objects.link(rim_obj)

    cam_data = bpy.data.cameras.new("ShrineQACam")
    cam_data.lens = 42
    cam_obj = bpy.data.objects.new("ShrineQACam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    cam_obj.location = Vector((0, -56, 36))
    cam_obj.rotation_euler = (Vector((0, -4, 5)) - cam_obj.location).normalized().to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(QA_DIR, "shrine_v3_kit_lineup.png")
    bpy.ops.render.render(write_still=True)


def main():
    for profile in ("desktop", "mobile"):
        build_kit(profile)


if __name__ == "__main__":
    main()
