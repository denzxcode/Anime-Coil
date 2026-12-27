"""
Anime Coil v4 — True Shippuden Naruto-Inspired Kitsu Head & Nine-Tail Form Sculpt (Blender 5.2 LTS)
Rebuilt directly from the owner's Shippuden reference to fix every proportion issue:
  - True anime head proportion (tall clean jawline & prominent big face — NO squashed wide football!)
  - Sleek fitted Shippuden black turtleneck collar sitting neatly BELOW the jaw (NO oversized funnel eating the face!)
  - Compact, razor-sharp angular Naruto spiky lemon-blonde hair crown + 2 framing forehead bangs (NO giant banana petals!)
  - Iconic jet-black Shippuden headband + curved silver plate + 2 long fluttering black headband tails!
  - Big clear cerulean-blue anime eyes on dedicated blink pivot (`EyesPivot`)!
"""

import math
import os
import subprocess
import bpy
import bmesh
from mathutils import Vector

REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
BLEND_DIR = os.path.join(REPO, "assets", "pilot-v3")
GLB_DIR = os.path.join(REPO, "public", "assets", "pilot")
TEX_DIR = os.path.join(BLEND_DIR, "textures")
QA_DIR = r"C:\Users\denze\.gemini\antigravity\brain\85a19cc9-20d1-4184-b0ed-d89b3770a910\evidence_v3"

os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(GLB_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def ensure_atlases():
    base_tex = os.path.join(TEX_DIR, "kitsu_v3_base_atlas.png")
    form_tex = os.path.join(TEX_DIR, "kitsu_v3_form_atlas.png")
    painter_script = os.path.join(REPO, "scripts", "blender", "v3_paint_kitsu_atlases.py")
    res = subprocess.run(["python", painter_script, TEX_DIR], capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Atlas painter failed:\n{res.stdout}\n{res.stderr}")
    return base_tex, form_tex


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'


def load_image_material(name: str, image_path: str, batch: str, emissive: float = 0.0, alpha_blend: bool = False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.56 if batch != "Metal" else 0.24
    bsdf.inputs["Metallic"].default_value = 0.45 if batch == "Metal" else 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28

    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(image_path, check_existing=True)
    img.pack()
    tex.image = img

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.06
    nt.links.new(tex.outputs["Color"], mix.inputs["A"])
    nt.links.new(vcol.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    if emissive > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive

    if alpha_blend:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_chakra_emissive_material(name: str, core_rgb, edge_rgb, alpha: float = 0.88):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.22
    if "Emission Color" in bsdf.inputs:
        nt.links.new(vcol.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.45
    bsdf.inputs["Alpha"].default_value = alpha
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def set_vertex_color(mesh, rgba):
    if not mesh.color_attributes:
        ca = mesh.color_attributes.new(name="Col", type='FLOAT_COLOR', domain='CORNER')
    else:
        ca = mesh.color_attributes[0]
    for i in range(len(ca.data)):
        ca.data[i].color = rgba
    mesh.color_attributes.active_color = ca
    if hasattr(mesh.color_attributes, "render_color_index"):
        mesh.color_attributes.render_color_index = 0


def finalize_mesh(name, bm, mat, parent, batch, silhouette=False, color_rgba=(0.98, 0.94, 0.90, 1.0), emissive_layer=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    set_vertex_color(mesh, color_rgba)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(mat)
    obj["batch"] = batch
    if silhouette:
        obj["silhouette"] = True
    if emissive_layer:
        obj["emissiveLayer"] = True
    return obj


def build_sculpted_head_mesh(mat_skin, parent, mobile=False):
    """
    True Shippuden Naruto anime head proportions:
    - Tall, clean, prominent face (z = 0.50 .. 2.22, height 1.72 vs width ~1.84) — NOT a squashed wide ball!
    - Clean tapered anime chin & jawline clearly visible ABOVE the sleek fitted black collar!
    - Subtle sculpted anime nose ridge and clean skin-mapped anime ears.
    """
    bm = bmesh.new()
    rings = 20 if not mobile else 13
    segs = 28 if not mobile else 20

    ring_verts = []
    z_min, z_max = 0.50, 2.22
    for r in range(rings + 1):
        t = r / rings
        z = z_min + t * (z_max - z_min)
        if t < 0.16:
            # Clean Naruto pointed-rounded anime chin -> jawline
            k = t / 0.16
            rx = 0.16 + 0.50 * (k ** 0.72)
            ry_front = 0.18 + 0.62 * (k ** 0.72)
            ry_back = 0.15 + 0.42 * (k ** 0.85)
        elif t < 0.48:
            # Clean anime cheek contour up to eye level (big readable face!)
            k = (t - 0.16) / 0.32
            rx = 0.66 + 0.25 * math.sin(k * math.pi * 0.5)
            ry_front = 0.80 + 0.12 * math.sin(k * math.pi * 0.5)
            ry_back = 0.57 + 0.34 * k
        elif t < 0.78:
            # Eye level -> tall clean forehead -> cranium
            k = (t - 0.48) / 0.30
            rx = 0.91 + 0.02 * math.sin(k * math.pi)
            ry_front = 0.92 - 0.04 * k
            ry_back = 0.91 + 0.04 * math.sin(k * math.pi)
        else:
            # Smooth upper skull dome
            k = (t - 0.78) / 0.22
            c = math.cos(k * math.pi * 0.5)
            rx = 0.91 * c
            ry_front = 0.88 * c
            ry_back = 0.91 * c

        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            front = max(0.0, -sa)
            side = abs(ca)

            x = ca * rx
            y = sa * (ry_front if sa < 0 else ry_back)

            # Crisp V-anime chin & jaw taper
            if 0.02 < t < 0.34 and sa < 0:
                chin_pt = math.exp(-((t - 0.08) / 0.08) ** 2) * (front ** 2.4)
                y -= 0.075 * chin_pt
                jaw_taper = math.exp(-((t - 0.16) / 0.12) ** 2) * (side ** 1.3) * (0.4 + 0.6 * front)
                x *= (1.0 - 0.065 * jaw_taper)

            # Subtle anime nose bridge
            if 0.28 < t < 0.46 and front > 0.82:
                nw = math.exp(-(x / 0.095) ** 2)
                nh = math.exp(-((t - 0.355) / 0.048) ** 2)
                y -= 0.082 * nw * nh

            # Clean gentle eye plane for seamless curved eye patches
            if 0.40 < t < 0.58 and front > 0.55:
                el = math.exp(-(((x + 0.35) / 0.22) ** 2 + ((t - 0.49) / 0.075) ** 2))
                er = math.exp(-(((x - 0.35) / 0.22) ** 2 + ((t - 0.49) / 0.075) ** 2))
                y += 0.022 * (el + er)

            row.append(bm.verts.new((x, y, z)))
        ring_verts.append(row)

    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_verts[r][s], ring_verts[r][sn], ring_verts[r + 1][sn], ring_verts[r + 1][s]))

    bottom_c = bm.verts.new((0, -0.02, z_min - 0.02))
    top_c = bm.verts.new((0, 0.0, z_max + 0.01))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((ring_verts[0][sn], ring_verts[0][s], bottom_c))
        bm.faces.new((ring_verts[rings][s], ring_verts[rings][sn], top_c))

    # Clean neck descending into fitted Shippuden turtleneck collar
    neck_res = 16 if not mobile else 12
    n0, n1 = [], []
    for s in range(neck_res):
        a = (s / neck_res) * math.tau
        n0.append(bm.verts.new((math.cos(a) * 0.40, math.sin(a) * 0.36 + 0.08, 0.14)))
        n1.append(bm.verts.new((math.cos(a) * 0.36, math.sin(a) * 0.33 + 0.08, 0.68)))
    for s in range(neck_res):
        sn = (s + 1) % neck_res
        bm.faces.new((n0[s], n0[sn], n1[sn], n1[s]))

    # Clean sculpted anime ears
    ear_faces = []
    for side in (-1, 1):
        prev = set(bm.faces)
        ret = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=1.0)
        for v in ret["verts"]:
            vx, vy, vz = v.co.x * 0.105, v.co.y * 0.155, v.co.z * 0.25
            if vz < 0:
                vy *= 0.72
            ang = side * 0.32
            rx = vx * math.cos(ang) - vy * math.sin(ang)
            ry = vx * math.sin(ang) + vy * math.cos(ang)
            v.co = Vector((side * 0.91 + rx, 0.06 + ry, 1.24 + vz))
        ear_faces.extend(list(set(bm.faces) - prev))

    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = 0.02, 0.02, 0.50, 0.50
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot
    pure_skin_uv = (0.04, 1.0 - 0.47)
    ear_set = set(ear_faces)

    for f in bm.faces:
        c = f.calc_center_median()
        if f in ear_set or c.z < 0.48 or c.y > 0.12:
            for l in f.loops:
                l[uv_layer].uv = pure_skin_uv
        else:
            for l in f.loops:
                p = l.vert.co
                ang = math.atan2(p.x, max(0.08, -p.y))
                tx = max(0.0, min(1.0, 0.5 + ang / (math.pi * 0.74)))
                ty = max(0.0, min(1.0, (p.z - 0.50) / (1.76 - 0.50)))
                l[uv_layer].uv = (u0 + tx * (u1 - u0), bv_bot + ty * (bv_top - bv_bot))

    return finalize_mesh("Kitsu_Skin", bm, mat_skin, parent, "Skin", silhouette=True)


def build_blink_eyes_mesh(mat_eyes, parent):
    """Large, clear Naruto cerulean-blue anime eyes on blink pivot."""
    pivot = bpy.data.objects.new("EyesPivot", None)
    pivot.empty_display_size = 0.2
    pivot.location = (0.0, 0.0, 1.32)
    pivot.parent = parent
    pivot["previewEye"] = True
    bpy.context.collection.objects.link(pivot)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    cols, rows = 8, 5
    for side in (-1, 1):
        u0, u1 = (0.53, 0.745) if side < 0 else (0.755, 0.97)
        bv_top, bv_bot = 1.0 - 0.195, 1.0 - 0.37
        grid = []
        for r in range(rows + 1):
            tr = r / rows
            lz = (tr - 0.5) * 0.365
            row = []
            for c in range(cols + 1):
                tc = c / cols
                cx = side * 0.345 + (tc - 0.5) * 0.41
                nx = cx / 0.92
                nz = lz / 0.85
                depth = math.sqrt(max(0.18, 1.0 - nx * nx * 0.86 - nz * nz * 0.38))
                cy = -(0.925 * depth + 0.010)
                v = bm.verts.new((cx, cy, lz))
                row.append((v, tc, tr))
            grid.append(row)
        for r in range(rows):
            for c in range(cols):
                v00, u00, t00 = grid[r][c]
                v01, u01, t01 = grid[r][c + 1]
                v10, u10, t10 = grid[r + 1][c]
                v11, u11, t11 = grid[r + 1][c + 1]
                f = bm.faces.new((v00, v10, v11, v01))
                for l, (tu, tv) in zip(f.loops, [(u00, t00), (u10, t10), (u11, t11), (u01, t01)]):
                    l[uv_layer].uv = (u0 + tu * (u1 - u0), bv_bot + tv * (bv_top - bv_bot))

    return pivot, finalize_mesh("Kitsu_Eyes", bm, mat_eyes, pivot, "Eyes", silhouette=False)


def add_sharp_naruto_spike(bm, root, mid, tip, base_w, base_th, uv_rect):
    """
    Smoothly curved, flat-bladed anime hair lock (4-ring Bezier sweep — zero rigid pencil tips!).
    """
    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = uv_rect
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot

    p0, p1, p2 = Vector(root), Vector(mid), Vector(tip)
    # 6-sided sleek flat-blade anime lock profile
    prof = [(0.0, 1.0), (0.85, 0.25), (1.0, -0.15), (0.0, -0.58), (-1.0, -0.15), (-0.85, 0.25)]
    p_len = len(prof)
    steps = [0.0, 0.28, 0.56, 0.80]
    tapers = [1.0, 0.82, 0.52, 0.22]
    rings = []

    def eval_q(t):
        mt = 1.0 - t
        return p0 * (mt * mt) + p1 * (2.0 * mt * t) + p2 * (t * t)

    for tv, sc in zip(steps, tapers):
        pt = eval_q(tv)
        pt_next = eval_q(min(1.0, tv + 0.08))
        tan = (pt_next - pt).normalized()
        out = pt - Vector((0.0, 0.02, 1.48))
        if out.length < 1e-4:
            out = Vector((0, 0, 1))
        out.normalize()
        side = tan.cross(out)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(tan).normalized()
        ring = []
        for j, (px, py) in enumerate(prof):
            v = bm.verts.new(pt + side * (px * base_w * sc) + up * (py * base_th * sc))
            ring.append((v, j / p_len, tv))
        rings.append(ring)

    for ir in range(len(rings) - 1):
        for j in range(p_len):
            jn = (j + 1) % p_len
            v00, su00, tv00 = rings[ir][j]
            v01, su01, tv01 = rings[ir][jn]
            v10, su10, tv10 = rings[ir + 1][j]
            v11, su11, tv11 = rings[ir + 1][jn]
            f = bm.faces.new((v00, v01, v11, v10))
            for l, (su, tv) in zip(f.loops, [(su00, tv00), (su01, tv01), (su11, tv11), (su10, tv10)]):
                l[uv_layer].uv = (u0 + su * (u1 - u0), bv_bot + tv * (bv_top - bv_bot))

    tip_v = bm.verts.new(p2)
    root_v = bm.verts.new(p0)
    for j in range(p_len):
        jn = (j + 1) % p_len
        ft = bm.faces.new((rings[-1][j][0], rings[-1][jn][0], tip_v))
        for l in ft.loops:
            l[uv_layer].uv = ((u0 + u1) * 0.5, bv_top)
        fr = bm.faces.new((rings[0][jn][0], rings[0][j][0], root_v))
        for l in fr.loops:
            l[uv_layer].uv = ((u0 + u1) * 0.5, bv_bot)


def build_layered_hair(mat_hair, parent, transformed=False, mobile=False):
    """
    Exact Shippuden Naruto spiky blonde crown silhouette:
    - Sleek lemon-blonde skull dome hugging above the jet-black headband
    - 2 iconic short sharp blonde bangs framing the left & right edges of the steel forehead plate
    - Compact jagged crown of crisp angular Naruto spikes (NO oversized sunflower bananas!)
    - Clean blonde sideburns & layered spiky rear hair down to the nape!
    """
    bm = bmesh.new()
    hair_uv = (0.04, 0.54, 0.46, 0.96)
    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = hair_uv
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot

    # 1. Clean sculpted blonde hair dome + full rear hair volume down to nape
    cap_u = 22 if not mobile else 14
    cap_v = 11 if not mobile else 7
    cap_rows = []
    for iv in range(cap_v + 1):
        tv = iv / cap_v
        row = []
        for iu in range(cap_u):
            a = (iu / cap_u) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            if sa < -0.25:
                rim_z = 1.76
            else:
                back_t = (sa + 0.25) / 1.25
                rim_z = 1.76 - 1.00 * (back_t ** 0.72)
            z = rim_z + tv * (2.36 - rim_z)
            r_dome = math.cos(tv * math.pi * 0.495)
            rx = (1.03 + 0.04 * (1.0 - tv)) * r_dome
            ry = (1.00 + 0.12 * max(0.0, sa)) * r_dome
            v = bm.verts.new((ca * rx, sa * ry + 0.02, z))
            row.append((v, tv))
        cap_rows.append(row)

    for iv in range(cap_v):
        for iu in range(cap_u):
            iun = (iu + 1) % cap_u
            f = bm.faces.new((cap_rows[iv][iu][0], cap_rows[iv][iun][0], cap_rows[iv + 1][iun][0], cap_rows[iv + 1][iu][0]))
            for l, tv in zip(f.loops, [cap_rows[iv][iu][1], cap_rows[iv][iun][1], cap_rows[iv + 1][iun][1], cap_rows[iv + 1][iu][1]]):
                l[uv_layer].uv = (u0 + 0.5 * (u1 - u0), bv_bot + tv * 0.62 * (bv_top - bv_bot))

    apex = bm.verts.new((0, 0.02, 2.35))
    for iu in range(cap_u):
        iun = (iu + 1) % cap_u
        f = bm.faces.new((cap_rows[cap_v][iu][0], cap_rows[cap_v][iun][0], apex))
        for l in f.loops:
            l[uv_layer].uv = (u0 + 0.5 * (u1 - u0), bv_bot + 0.66 * (bv_top - bv_bot))

    # 2. Iconic COMPACT SHARP Shippuden Naruto Spikes (matching uploaded reference silhouette!)
    up_b = 0.18 if transformed else 0.0
    spikes = [
        # --- 2 Iconic Sharp Framing Bangs flanking the steel forehead plate (just like Naruto!) ---
        ((-0.50, -0.78, 1.84), (-0.64, -0.84, 1.62), (-0.68, -0.76, 1.38), 0.15, 0.065),
        (( 0.50, -0.78, 1.84), ( 0.64, -0.84, 1.62), ( 0.68, -0.76, 1.38), 0.15, 0.065),
        # Inner smaller stray forehead spike peeking slightly over left/right of metal plate
        ((-0.36, -0.82, 1.84), (-0.42, -0.90, 1.70), (-0.40, -0.92, 1.54), 0.10, 0.045),
        (( 0.36, -0.82, 1.84), ( 0.42, -0.90, 1.70), ( 0.40, -0.92, 1.54), 0.10, 0.045),

        # --- Compact Crisp Jagged Top Crown (exact Shippuden jagged-star silhouette!) ---
        (( 0.00, -0.44, 2.02), ( 0.02, -0.46, 2.38 + up_b), ( 0.04, -0.34, 2.66 + up_b * 1.2), 0.24, 0.10),
        ((-0.34, -0.38, 1.98), (-0.54, -0.42, 2.34 + up_b), (-0.70, -0.34, 2.58 + up_b * 1.1), 0.22, 0.095),
        (( 0.34, -0.38, 1.98), ( 0.54, -0.42, 2.34 + up_b), ( 0.70, -0.34, 2.58 + up_b * 1.1), 0.22, 0.095),

        # --- Crisp Upper-Side Spikes fanning cleanly out ---
        ((-0.66, -0.22, 1.88), (-0.98, -0.22, 2.12 + up_b * 0.7), (-1.24, -0.14, 2.26 + up_b * 0.9), 0.20, 0.088),
        (( 0.66, -0.22, 1.88), ( 0.98, -0.22, 2.12 + up_b * 0.7), ( 1.24, -0.14, 2.26 + up_b * 0.9), 0.20, 0.088),
        ((-0.78, -0.02, 1.74), (-1.10,  0.02, 1.86 + up_b * 0.4), (-1.32,  0.08, 1.92 + up_b * 0.6), 0.18, 0.082),
        (( 0.78, -0.02, 1.74), ( 1.10,  0.02, 1.86 + up_b * 0.4), ( 1.32,  0.08, 1.92 + up_b * 0.6), 0.18, 0.082),

        # --- Crisp Mid-Crown & Back-Crown Spikes (super clean top-down readability!) ---
        (( 0.00,  0.08, 2.12), ( 0.00,  0.22, 2.48 + up_b), ( 0.00,  0.42, 2.68 + up_b * 1.2), 0.24, 0.105),
        ((-0.44,  0.12, 2.02), (-0.72,  0.30, 2.32 + up_b * 0.7), (-0.96,  0.48, 2.46 + up_b), 0.22, 0.092),
        (( 0.44,  0.12, 2.02), ( 0.72,  0.30, 2.32 + up_b * 0.7), ( 0.96,  0.48, 2.46 + up_b), 0.22, 0.092),

        # --- Rear Layered Spikes + Crisp Blonde Sideburns ---
        (( 0.00,  0.54, 1.96), ( 0.00,  0.94, 2.12 + up_b * 0.5), ( 0.00,  1.26, 2.04 + up_b * 0.7), 0.24, 0.095),
        ((-0.46,  0.50, 1.86), (-0.78,  0.84, 1.96), (-1.04,  1.10, 1.88), 0.20, 0.085),
        (( 0.46,  0.50, 1.86), ( 0.78,  0.84, 1.96), ( 1.04,  1.10, 1.88), 0.20, 0.085),
        ((-0.78,  0.32, 1.52), (-1.04,  0.56, 1.54), (-1.20,  0.74, 1.46), 0.17, 0.072),
        (( 0.78,  0.32, 1.52), ( 1.04,  0.56, 1.54), ( 1.20,  0.74, 1.46), 0.17, 0.072),
        # Lower blonde nape tufts & crisp cheek sideburns cleanly in front of ears
        ((-0.42,  0.72, 1.26), (-0.60,  0.96, 1.18), (-0.70,  1.12, 1.04), 0.17, 0.068),
        (( 0.42,  0.72, 1.26), ( 0.60,  0.96, 1.18), ( 0.70,  1.12, 1.04), 0.17, 0.068),
        ((-0.88, -0.18, 1.62), (-0.95, -0.18, 1.30), (-0.86, -0.14, 0.98), 0.14, 0.052),
        (( 0.88, -0.18, 1.62), ( 0.95, -0.18, 1.30), ( 0.86, -0.14, 0.98), 0.14, 0.052),
    ]

    for root, mid, tip, w, th in spikes:
        add_sharp_naruto_spike(bm, root, mid, tip, w, th, hair_uv)

    return finalize_mesh("Kitsu_Hair", bm, mat_hair, parent, "Hair", silhouette=True)


def build_headband_and_crest(mat_fabric, mat_metal, parent, mobile=False):
    """Jet-black Shippuden headband + brushed silver plate + 2 long fluttering black headband tails!"""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs = 32 if not mobile else 20
    z_bot, z_top = 1.60, 1.84
    rows = []
    for iz, z in enumerate((z_bot, (z_bot + z_top) * 0.5, z_top)):
        row = []
        bulge = 0.016 if iz == 1 else 0.0
        for s in range(segs):
            a = (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            rx = 0.96 + bulge
            ry = (0.945 if sa < 0 else 1.035) + bulge
            z_off = -0.08 * max(0.0, sa)
            v = bm.verts.new((ca * rx, sa * ry + 0.03, z + z_off))
            row.append((v, s / segs, iz / 2.0))
        rows.append(row)

    u0, u1 = 0.54, 0.72
    bv_top, bv_bot = 1.0 - 0.40, 1.0 - 0.56
    for iz in range(2):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rows[iz][s][0], rows[iz][sn][0], rows[iz + 1][sn][0], rows[iz + 1][s][0]))
            for l, (_, su, sv) in zip(f.loops, [rows[iz][s], rows[iz][sn], rows[iz + 1][sn], rows[iz + 1][s]]):
                l[uv_layer].uv = (u0 + su * (u1 - u0), bv_bot + sv * (bv_top - bv_bot))

    ret_knot = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.13)
    for v in ret_knot["verts"]:
        v.co = Vector((v.co.x * 1.1, v.co.y * 0.8 + 0.96, v.co.z * 0.85 + 1.56))

    # Iconic long fluttering Shippuden black headband tails streaming dynamically off to the side/back!
    for r0, r1, r2 in [
        ((0.08, 0.96, 1.56), (0.68, 1.32, 1.48), (1.38, 1.62, 1.32)),
        ((-0.08, 0.96, 1.54), (-0.62, 1.28, 1.38), (-1.28, 1.54, 1.16)),
    ]:
        add_sharp_naruto_spike(bm, r0, r1, r2, 0.11, 0.022, (0.54, 0.40, 0.72, 0.56))

    for f in bm.faces:
        for l in f.loops:
            uv = l[uv_layer].uv
            if uv.x < 0.01 and uv.y < 0.01:
                l[uv_layer].uv = (0.63, 1.0 - 0.48)

    band_obj = finalize_mesh("Kitsu_Headband", bm, mat_fabric, parent, "Fabric", silhouette=True)

    # Curved Brushed-Silver Forehead Plate
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.verify()
    pu0, pu1 = 0.52, 0.98
    pbv_top, pbv_bot = 1.0 - 0.02, 1.0 - 0.18
    cols, rows_p = 10, 4
    thick = 0.035
    front_grid, back_grid = [], []
    for r in range(rows_p + 1):
        tr = r / rows_p
        z = 1.62 + tr * 0.215
        fg, bg = [], []
        for c in range(cols + 1):
            tc = c / cols
            ang = -0.46 + tc * 0.92
            sx, cy = math.sin(ang), -math.cos(ang)
            v_f = bm_p.verts.new((sx * 1.01, cy * 0.995, z))
            v_b = bm_p.verts.new((sx * (1.01 - thick), cy * (0.995 - thick), z))
            fg.append((v_f, tc, tr))
            bg.append((v_b, tc, tr))
        front_grid.append(fg)
        back_grid.append(bg)

    for r in range(rows_p):
        for c in range(cols):
            v00, u00, t00 = front_grid[r][c]
            v01, u01, t01 = front_grid[r][c + 1]
            v10, u10, t10 = front_grid[r + 1][c]
            v11, u11, t11 = front_grid[r + 1][c + 1]
            ff = bm_p.faces.new((v00, v10, v11, v01))
            for l, (tu, tv) in zip(ff.loops, [(u00, t00), (u10, t10), (u11, t11), (u01, t01)]):
                l[uv_p].uv = (pu0 + tu * (pu1 - pu0), pbv_bot + tv * (pbv_top - pbv_bot))
            fb = bm_p.faces.new((back_grid[r][c][0], back_grid[r][c + 1][0], back_grid[r + 1][c + 1][0], back_grid[r + 1][c][0]))
            for l in fb.loops:
                l[uv_p].uv = (pu0 + 0.04 * (pu1 - pu0), pbv_bot + 0.5 * (pbv_top - pbv_bot))

    for c in range(cols):
        for fverts in [
            (front_grid[0][c][0], front_grid[0][c + 1][0], back_grid[0][c + 1][0], back_grid[0][c][0]),
            (back_grid[rows_p][c][0], back_grid[rows_p][c + 1][0], front_grid[rows_p][c + 1][0], front_grid[rows_p][c][0]),
        ]:
            f = bm_p.faces.new(fverts)
            for l in f.loops:
                l[uv_p].uv = (pu0 + 0.04 * (pu1 - pu0), pbv_bot + 0.5 * (pbv_top - pbv_bot))
    for r in range(rows_p):
        for fverts in [
            (back_grid[r][0][0], back_grid[r + 1][0][0], front_grid[r + 1][0][0], front_grid[r][0][0]),
            (front_grid[r][cols][0], front_grid[r + 1][cols][0], back_grid[r + 1][cols][0], back_grid[r][cols][0]),
        ]:
            f = bm_p.faces.new(fverts)
            for l in f.loops:
                l[uv_p].uv = (pu0 + 0.04 * (pu1 - pu0), pbv_bot + 0.5 * (pbv_top - pbv_bot))

    plate_obj = finalize_mesh("Kitsu_CrestPlate", bm_p, mat_metal, parent, "Metal", silhouette=False)
    return band_obj, plate_obj


def build_shinobi_collar(mat_collar, parent, mobile=False):
    """
    Sleek fitted Shippuden black turtleneck jacket collar sitting NEATLY below the jaw (z = 0.00..0.54)
    so Naruto's face is BIG, prominent, and NEVER swallowed by an oversized funnel!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    u0, u1 = 0.52, 0.98
    bv_top, bv_bot = 1.0 - 0.60, 1.0 - 0.98

    segs = 28 if not mobile else 18
    profile_rings = [
        (0.00, 0.84, 0.80, 0.00),   # seamlessly matches canonical coil girth (~0.80)!
        (0.20, 0.86, 0.82, 0.36),   # clean athletic orange-to-black chest transition
        (0.42, 0.62, 0.58, 0.72),   # fitted black turtleneck neck
        (0.56, 0.58, 0.54, 0.92),   # sleek top collar rim (clearly BELOW chin at z=0.50!)
        (0.46, 0.44, 0.40, 1.00),   # inner lining around neck
    ]

    v_rings = []
    for z_base, rx, ry, v_t in profile_rings:
        row = []
        for s in range(segs):
            a = math.pi * 0.5 + (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            front = max(0.0, -sa)
            v_dip = 0.08 * (front ** 2.2) if z_base > 0.38 else 0.0
            v = bm.verts.new((ca * rx, sa * ry + 0.06, z_base - v_dip))
            row.append((v, s / segs, v_t))
        v_rings.append(row)

    for ir in range(len(v_rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((v_rings[ir][s][0], v_rings[ir][sn][0], v_rings[ir + 1][sn][0], v_rings[ir + 1][s][0]))
            for l, (_, su, sv) in zip(f.loops, [v_rings[ir][s], v_rings[ir][sn], v_rings[ir + 1][sn], v_rings[ir + 1][s]]):
                l[uv_layer].uv = (u0 + su * (u1 - u0), bv_bot + sv * (bv_top - bv_bot))

    bot_c = bm.verts.new((0, 0.06, 0.02))
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((v_rings[0][sn][0], v_rings[0][s][0], bot_c))
        for l in f.loops:
            l[uv_layer].uv = (u0 + 0.25 * (u1 - u0), bv_bot + 0.05 * (bv_top - bv_bot))

    return finalize_mesh("Kitsu_Collar", bm, mat_collar, parent, "Fabric", silhouette=True)


def build_ninetailed_chakra_extras(mat_chakra, parent):
    """Translucent glowing Kitsune Fox-Spirit Chakra Ears for Nine-Tail Form."""
    bm = bmesh.new()
    for side in (-1, 1):
        ear_levels = [
            (side * 0.44, -0.06, 1.98, 0.28, 0.14, -0.05),
            (side * 0.56, -0.08, 2.28, 0.26, 0.13, -0.06),
            (side * 0.68, -0.06, 2.58, 0.18, 0.10, -0.04),
            (side * 0.78, -0.02, 2.84, 0.09, 0.06, -0.02),
            (side * 0.85,  0.03, 3.04, 0.02, 0.02,  0.00),
        ]
        ear_rings = []
        for xc, yc, zc, hw, db, cf in ear_levels:
            ang = side * 0.28
            ca, sa = math.cos(ang), math.sin(ang)
            pts_local = [(-hw, 0.0), (-hw * 0.45, db), (0.0, db * 1.25), (hw * 0.45, db), (hw, 0.0), (0.0, cf)]
            ring = []
            for lx, ly in pts_local:
                rx = lx * ca - ly * sa
                ry = lx * sa + ly * ca
                ring.append(bm.verts.new((xc + rx, yc + ry, zc)))
            ear_rings.append(ring)
        for ir in range(len(ear_rings) - 1):
            r0, r1 = ear_rings[ir], ear_rings[ir + 1]
            n = len(r0)
            for j in range(n):
                jn = (j + 1) % n
                bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
        tip = bm.verts.new((side * 0.87, 0.04, 3.12))
        for j in range(len(ear_rings[-1])):
            jn = (j + 1) % len(ear_rings[-1])
            bm.faces.new((ear_rings[-1][j], ear_rings[-1][jn], tip))

    for i in range(6):
        a = (i / 6) * math.tau + 0.35
        ca, sa = math.cos(a), math.sin(a)
        add_sharp_naruto_spike(bm, (ca * 0.78, sa * 0.76, 0.28), (ca * 0.98, sa * 0.96, 0.56), (ca * 1.16, sa * 1.14, 0.92), 0.14, 0.04, (0.04, 0.54, 0.46, 0.96))

    return finalize_mesh("Kitsu_ChakraAura", bm, mat_chakra, parent, "Aura", silhouette=False, color_rgba=(1.0, 0.54, 0.08, 0.90), emissive_layer=True)


def build_kitsu_rig(atlas_path: str, transformed: bool, mobile: bool):
    root = bpy.data.objects.new("KitsuV3Root", None)
    bpy.context.collection.objects.link(root)

    mat_skin = load_image_material("Kitsu_Skin", atlas_path, "Skin", emissive=0.06)
    mat_eyes = load_image_material("Kitsu_Eyes", atlas_path, "Eyes", emissive=0.14 if not transformed else 0.48, alpha_blend=True)
    mat_hair = load_image_material("Kitsu_Hair", atlas_path, "Hair", emissive=0.18 if not transformed else 0.42)
    mat_fabric = load_image_material("Kitsu_Headband", atlas_path, "Fabric", emissive=0.02)
    mat_metal = load_image_material("Kitsu_CrestPlate", atlas_path, "Metal", emissive=0.06)
    mat_collar = load_image_material("Kitsu_Collar", atlas_path, "Fabric", emissive=0.04 if not transformed else 0.20)

    build_sculpted_head_mesh(mat_skin, root, mobile=mobile)
    build_blink_eyes_mesh(mat_eyes, root)
    build_layered_hair(mat_hair, root, transformed=transformed, mobile=mobile)
    build_headband_and_crest(mat_fabric, mat_metal, root, mobile=mobile)
    build_shinobi_collar(mat_collar, root, mobile=mobile)

    if transformed:
        mat_chakra = make_chakra_emissive_material("Kitsu_ChakraAura", (1.0, 0.62, 0.14, 1.0), (1.0, 0.30, 0.04, 1.0), alpha=0.88)
        build_ninetailed_chakra_extras(mat_chakra, root)

    return root


def export_glb(root, out_path: str):
    bpy.ops.object.select_all(action='DESELECT')
    def sel(o):
        o.select_set(True)
        for ch in o.children:
            sel(ch)
    sel(root)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_extras=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_attributes=True,
    )
    tris = 0
    for o in bpy.context.selected_objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
    print(f"[v4_kitsu] Exported {out_path} ({os.path.getsize(out_path)} B, {tris} tris)")


def render_qa_turntable(prefix: str):
    scene = bpy.context.scene
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("QAWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.09, 0.11, 0.16, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    def add_light(name, loc, rot_deg, energy, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type='SUN')
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    add_light("Key", (4, -6, 6), (52, 0, -28), 3.2, (1.0, 0.96, 0.90))
    add_light("Fill", (-5, -4, 3), (68, 0, 38), 1.4, (0.85, 0.92, 1.0))
    add_light("Rim", (0, 6, 4), (-55, 0, 180), 1.8, (1.0, 0.88, 0.72))

    cam_d = bpy.data.cameras.new("QACam")
    cam_d.lens = 52
    cam = bpy.data.objects.new("QACam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    target = Vector((0, 0, 1.38))
    views = [
        ("front", Vector((0.0, -4.4, 1.44))),
        ("three_quarter", Vector((2.6, -3.5, 1.72))),
    ]
    for vname, loc in views:
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(QA_DIR, f"{prefix}_{vname}.png")
        bpy.ops.render.render(write_still=True)


def main():
    base_tex, form_tex = ensure_atlases()

    reset_scene()
    root_d = build_kitsu_rig(base_tex, transformed=False, mobile=False)
    export_glb(root_d, os.path.join(GLB_DIR, "kitsu-v21-desktop.glb"))
    render_qa_turntable("kitsu_v3_base")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "kitsu-v3.blend"))

    reset_scene()
    root_fd = build_kitsu_rig(form_tex, transformed=True, mobile=False)
    export_glb(root_fd, os.path.join(GLB_DIR, "kitsu-form-v21-desktop.glb"))
    render_qa_turntable("kitsu_v3_form")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "kitsu-form-v3.blend"))

    reset_scene()
    root_m = build_kitsu_rig(base_tex, transformed=False, mobile=True)
    export_glb(root_m, os.path.join(GLB_DIR, "kitsu-v21-mobile.glb"))

    reset_scene()
    root_fm = build_kitsu_rig(form_tex, transformed=True, mobile=True)
    export_glb(root_fm, os.path.join(GLB_DIR, "kitsu-form-v21-mobile.glb"))


if __name__ == "__main__":
    main()
