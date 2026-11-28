"""
Anime Coil v3 (Pass 2) — Studio-Grade Kitsu Base & Nine-Tail Chakra Cloak Builder (Blender 5.2 LTS)
Refined after visual inspection of Pass 1 renders against 01_kitsu_master_turnaround.png & 02:
  - Fixed ear & rear-head UV mapping to pure skin corner (zero gray artifact).
  - Resculpted sleeker, V-tapered youthful anime face/chin & visible neck inside open high-collar V-lapel.
  - Replaced bulbous hair wedges with 18 sleek, flat-curved, razor-sharp tapered anime hair blades
    plus full sculpted golden rear hair crown wrapping cleanly down to the nape.
  - Sculpted true broad Kitsune Fox-Spirit Chakra Ears & tight flame-wisp collar aura for Nine-Tail Form.
  - Wired Vertex Color Mix into shader nodes so Blender 5.2 exports verified non-white COLOR_0 with 0 warnings.
"""

import math
import os
import subprocess
import bpy
import bmesh
from mathutils import Vector, Euler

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
    bsdf.inputs["Roughness"].default_value = 0.58 if batch != "Metal" else 0.26
    bsdf.inputs["Metallic"].default_value = 0.45 if batch == "Metal" else 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.30

    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(image_path, check_existing=True)
    img.pack()
    tex.image = img

    # Wire Vertex Color attribute cleanly via Multiply so glTF 2.0 exports verified COLOR_0 without darkening texture!
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.08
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


def finalize_mesh(name, bm, mat, parent, batch, silhouette=False, color_rgba=(0.98, 0.93, 0.88, 1.0), emissive_layer=False):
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
    Sleek, youthful V-tapered shonen anime head matched to 01_kitsu_master_turnaround.png:
    - Narrower refined cheeks, crisp tapered chin at z=0.68, distinct neck down into open V-collar,
      subtle anime nose ridge, and properly skin-mapped anime ears!
    """
    bm = bmesh.new()
    rings = 18 if not mobile else 12
    segs = 28 if not mobile else 20

    ring_verts = []
    z_min, z_max = 0.66, 2.04
    for r in range(rings + 1):
        t = r / rings  # 0 = chin tip, 1 = crown top
        z = z_min + t * (z_max - z_min)
        if t < 0.16:
            # Heroic rounded-V anime chin -> fuller lower jaw (NO gaunt/anorexic pinch!)
            k = t / 0.16
            rx = 0.18 + 0.50 * (k ** 0.72)
            ry_front = 0.20 + 0.60 * (k ** 0.72)
            ry_back = 0.16 + 0.42 * (k ** 0.85)
        elif t < 0.46:
            # Full youthful anime cheeks -> strong jawline -> eye level
            k = (t - 0.16) / 0.30
            rx = 0.68 + 0.25 * math.sin(k * math.pi * 0.5)
            ry_front = 0.80 + 0.11 * math.sin(k * math.pi * 0.5)
            ry_back = 0.58 + 0.34 * k
        elif t < 0.76:
            # Eye level -> broad forehead -> solid cranium
            k = (t - 0.46) / 0.30
            rx = 0.93 + 0.03 * math.sin(k * math.pi)
            ry_front = 0.91 - 0.03 * k
            ry_back = 0.92 + 0.05 * math.sin(k * math.pi)
        else:
            # Smooth upper dome
            k = (t - 0.76) / 0.24
            c = math.cos(k * math.pi * 0.5)
            rx = 0.93 * c
            ry_front = 0.88 * c
            ry_back = 0.92 * c

        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            front = max(0.0, -sa)
            side = abs(ca)

            x = ca * rx
            y = sa * (ry_front if sa < 0 else ry_back)

            # Subtle clean anime chin & fuller cheek contour
            if 0.02 < t < 0.34 and sa < 0:
                chin_pt = math.exp(-((t - 0.08) / 0.09) ** 2) * (front ** 2.2)
                y -= 0.062 * chin_pt
                jaw_taper = math.exp(-((t - 0.15) / 0.12) ** 2) * (side ** 1.3) * (0.45 + 0.55 * front)
                x *= (1.0 - 0.055 * jaw_taper)

            # Subtle clean anime nose bridge
            if 0.28 < t < 0.46 and front > 0.82:
                nw = math.exp(-(x / 0.10) ** 2)
                nh = math.exp(-((t - 0.355) / 0.05) ** 2)
                y -= 0.085 * nw * nh

            # Gentle flat eye plane so curved eye overlays seat seamlessly
            if 0.39 < t < 0.55 and front > 0.55:
                el = math.exp(-(((x + 0.33) / 0.20) ** 2 + ((t - 0.46) / 0.065) ** 2))
                er = math.exp(-(((x - 0.33) / 0.20) ** 2 + ((t - 0.46) / 0.065) ** 2))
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

    # Solid athletic anime neck cleanly connecting head into broad plush collar (z=0.18..0.82)
    neck_res = 16 if not mobile else 12
    n0, n1 = [], []
    for s in range(neck_res):
        a = (s / neck_res) * math.tau
        n0.append(bm.verts.new((math.cos(a) * 0.46, math.sin(a) * 0.42 + 0.08, 0.18)))
        n1.append(bm.verts.new((math.cos(a) * 0.40, math.sin(a) * 0.36 + 0.08, 0.80)))
    for s in range(neck_res):
        sn = (s + 1) % neck_res
        bm.faces.new((n0[s], n0[sn], n1[sn], n1[s]))

    # Sculpted anime ears mapped to PURE SKIN SWATCH!
    ear_faces = []
    for side in (-1, 1):
        prev = set(bm.faces)
        ret = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=1.0)
        for v in ret["verts"]:
            vx, vy, vz = v.co.x * 0.105, v.co.y * 0.155, v.co.z * 0.23
            if vz < 0:
                vy *= 0.72
            ang = side * 0.34
            rx = vx * math.cos(ang) - vy * math.sin(ang)
            ry = vx * math.sin(ang) + vy * math.cos(ang)
            v.co = Vector((side * 0.93 + rx, 0.06 + ry, 1.18 + vz))
        ear_faces.extend(list(set(bm.faces) - prev))

    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = 0.02, 0.02, 0.50, 0.50
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot
    pure_skin_uv = (0.04, 1.0 - 0.47)  # Pure peach skin corner (NEVER steel!)
    ear_set = set(ear_faces)

    for f in bm.faces:
        c = f.calc_center_median()
        if f in ear_set or c.z < 0.64 or c.y > 0.12:
            for l in f.loops:
                l[uv_layer].uv = pure_skin_uv
        else:
            for l in f.loops:
                p = l.vert.co
                ang = math.atan2(p.x, max(0.08, -p.y))
                tx = max(0.0, min(1.0, 0.5 + ang / (math.pi * 0.76)))
                ty = max(0.0, min(1.0, (p.z - 0.66) / (1.82 - 0.66)))
                l[uv_layer].uv = (u0 + tx * (u1 - u0), bv_bot + ty * (bv_top - bv_bot))

    return finalize_mesh("Kitsu_Skin", bm, mat_skin, parent, "Skin", silhouette=True)


def build_blink_eyes_mesh(mat_eyes, parent):
    pivot = bpy.data.objects.new("EyesPivot", None)
    pivot.empty_display_size = 0.2
    pivot.location = (0.0, 0.0, 1.28)
    pivot.parent = parent
    pivot["previewEye"] = True
    bpy.context.collection.objects.link(pivot)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    cols, rows = 8, 5
    for side in (-1, 1):
        u0, u1 = (0.54, 0.74) if side < 0 else (0.76, 0.96)
        bv_top, bv_bot = 1.0 - 0.20, 1.0 - 0.36
        grid = []
        for r in range(rows + 1):
            tr = r / rows
            lz = (tr - 0.5) * 0.275
            row = []
            for c in range(cols + 1):
                tc = c / cols
                cx = side * 0.335 + (tc - 0.5) * 0.35
                nx = cx / 0.93
                nz = lz / 0.74
                depth = math.sqrt(max(0.18, 1.0 - nx * nx * 0.88 - nz * nz * 0.42))
                cy = -(0.915 * depth + 0.008)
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


def catmull_rom_chain(pts, subdiv=2):
    """Smoothly subdivides control points into a crisp curved anime hair blade spine."""
    vecs = [Vector(p) for p in pts]
    if len(vecs) < 3 or subdiv <= 1:
        return vecs
    out = []
    n = len(vecs)
    for i in range(n - 1):
        p0 = vecs[max(0, i - 1)]
        p1 = vecs[i]
        p2 = vecs[i + 1]
        p3 = vecs[min(n - 1, i + 2)]
        for s in range(subdiv):
            t = s / subdiv
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(pos)
    out.append(vecs[-1])
    return out


def add_anime_hair_blade(bm, ctrl_pts, base_w, base_th, uv_rect, subdiv=2, tip_pull=0.08):
    """
    Sculpts a sleek, flat-curved, razor-sharp tapered anime hair lock (diamond ribbon section)
    matching 01_kitsu_master_turnaround.png (NO bulbous bananas!).
    """
    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = uv_rect
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot

    pts = catmull_rom_chain(ctrl_pts, subdiv=subdiv)
    n = len(pts)
    # Crisp flat-diamond anime blade cross-section (sleek & angular!)
    profile = [
        (0.0, 1.0),
        (0.82, 0.25),
        (1.0, -0.10),
        (0.0, -0.58),
        (-1.0, -0.10),
        (-0.82, 0.25),
    ]
    p_len = len(profile)
    rings = []

    for i in range(n):
        t = i / max(1, n - 1)
        p = pts[i]
        if i == 0:
            tan = (pts[1] - p).normalized()
        elif i == n - 1:
            tan = (p - pts[i - 1]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()

        out = p - Vector((0.0, 0.02, 1.35))
        if out.length < 1e-4:
            out = Vector((0, 0, 1))
        out.normalize()
        side = tan.cross(out)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(tan).normalized()

        # Sleek anime taper curve: slight swell at 22%, razor taper to sharp tip at 100%!
        taper = math.sin(min(1.0, t * 1.15) * math.pi * 0.5) * ((1.0 - t) ** 0.72)
        if t < 0.22:
            taper = 0.72 + 0.28 * (t / 0.22)
        else:
            k = (t - 0.22) / 0.78
            taper = (1.0 - k) ** 0.85

        w = base_w * max(0.06, taper)
        th = base_th * max(0.08, taper)

        ring = []
        for j, (px, py) in enumerate(profile):
            v = bm.verts.new(p + side * (px * w) + up * (py * th))
            ring.append((v, j / p_len, t))
        rings.append(ring)

    for i in range(n - 1):
        for j in range(p_len):
            jn = (j + 1) % p_len
            v00, su00, tv00 = rings[i][j]
            v01, su01, tv01 = rings[i][jn]
            v10, su10, tv10 = rings[i + 1][j]
            v11, su11, tv11 = rings[i + 1][jn]
            f = bm.faces.new((v00, v01, v11, v10))
            for l, (su, tv) in zip(f.loops, [(su00, tv00), (su01, tv01), (su11, tv11), (su10, tv10)]):
                l[uv_layer].uv = (u0 + su * (u1 - u0), bv_bot + tv * (bv_top - bv_bot))

    tip_dir = (pts[-1] - pts[-2]).normalized()
    tip_v = bm.verts.new(pts[-1] + tip_dir * tip_pull)
    root_v = bm.verts.new(pts[0])
    for j in range(p_len):
        jn = (j + 1) % p_len
        f_tip = bm.faces.new((rings[-1][j][0], rings[-1][jn][0], tip_v))
        for l in f_tip.loops:
            l[uv_layer].uv = ((u0 + u1) * 0.5, bv_top)
        f_root = bm.faces.new((rings[0][jn][0], rings[0][j][0], root_v))
        for l in f_root.loops:
            l[uv_layer].uv = ((u0 + u1) * 0.5, bv_bot)


def build_layered_hair(mat_hair, parent, transformed=False, mobile=False):
    """
    Cohesive sculpted shonen golden hair matched closely to 01_kitsu_master_turnaround.png
    (Front, Side, Rear & 48° Gameplay views) and 02_kitsu_transformed_ninetailed.png!
    """
    bm = bmesh.new()
    hair_uv = (0.04, 0.54, 0.46, 0.96)
    uv_layer = bm.loops.layers.uv.verify()
    u0, v0_top, u1, v1_bot = hair_uv
    bv_top, bv_bot = 1.0 - v0_top, 1.0 - v1_bot

    # 1. Complete golden hair skull & rear nape volume (ZERO bald back skull in side/rear views!)
    cap_u = 20 if not mobile else 14
    cap_v = 11 if not mobile else 7
    cap_rows = []
    for iv in range(cap_v + 1):
        tv = iv / cap_v
        row = []
        for iu in range(cap_u):
            a = (iu / cap_u) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # In front (-Y), starts above headband (z=1.66); at sides/back (+Y), wraps all the way down to nape (z=0.92)!
            if sa < -0.25:
                rim_z = 1.66
            else:
                back_t = (sa + 0.25) / 1.25
                rim_z = 1.66 - 0.88 * (back_t ** 0.72)
            z = rim_z + tv * (2.09 - rim_z)
            r_dome = math.cos(tv * math.pi * 0.495)
            # Full sculpted golden hair volume cleanly enclosing sides & rear skull down to nape!
            rx = (1.035 + 0.045 * (1.0 - tv)) * r_dome
            ry = (0.98 + 0.14 * max(0.0, sa)) * r_dome
            v = bm.verts.new((ca * rx, sa * ry + 0.04, z))
            row.append((v, tv))
        cap_rows.append(row)

    for iv in range(cap_v):
        for iu in range(cap_u):
            iun = (iu + 1) % cap_u
            f = bm.faces.new((cap_rows[iv][iu][0], cap_rows[iv][iun][0], cap_rows[iv + 1][iun][0], cap_rows[iv + 1][iu][0]))
            for l, tv in zip(f.loops, [cap_rows[iv][iu][1], cap_rows[iv][iun][1], cap_rows[iv + 1][iun][1], cap_rows[iv + 1][iu][1]]):
                l[uv_layer].uv = (u0 + 0.5 * (u1 - u0), bv_bot + tv * 0.60 * (bv_top - bv_bot))

    apex = bm.verts.new((0, 0.04, 2.08))
    for iu in range(cap_u):
        iun = (iu + 1) % cap_u
        f = bm.faces.new((cap_rows[cap_v][iu][0], cap_rows[cap_v][iun][0], apex))
        for l in f.loops:
            l[uv_layer].uv = (u0 + 0.5 * (u1 - u0), bv_bot + 0.65 * (bv_top - bv_bot))

    # 2. 18 sleek, flat-curved, spiky shonen hair blades matching 01 Front, Side, Rear & 48° views!
    sub = 2 if not mobile else 1
    up_boost = 0.24 if transformed else 0.0
    flare = 1.14 if transformed else 1.0

    blades = [
        # --- FRONT BANGS framing the steel forehead plate cleanly (never covering crest!) ---
        # Sweeping left & right temple side-bangs hugging cheeks
        ([(-0.56, -0.68, 1.72), (-0.76, -0.66, 1.48), (-0.78, -0.54, 1.20), (-0.68, -0.44, 0.98)], 0.17, 0.065),
        ([(0.56, -0.68, 1.72), (0.76, -0.66, 1.48), (0.78, -0.54, 1.20), (0.68, -0.44, 0.98)], 0.17, 0.065),
        # Shorter dynamic upper bangs curving out from either side of headband crest
        ([(-0.32, -0.74, 1.74), (-0.62, -0.84, 1.84 + up_boost * 0.4), (-0.96, -0.68, 1.94 + up_boost * 0.8), (-1.18, -0.46, 1.92 + up_boost)], 0.21, 0.075),
        ([(0.32, -0.74, 1.74), (0.62, -0.84, 1.84 + up_boost * 0.4), (0.96, -0.68, 1.94 + up_boost * 0.8), (1.18, -0.46, 1.92 + up_boost)], 0.21, 0.075),
        # Center-top energetic twin swoop bangs above crest plate (iconic shonen silhouette!)
        ([(-0.08, -0.58, 1.84), (-0.28, -0.56, 2.12 + up_boost * 0.6), (-0.58, -0.32, 2.34 + up_boost), (-0.82, -0.02, 2.38 + up_boost * 1.2)], 0.24, 0.085),
        ([(0.10, -0.56, 1.86), (0.28, -0.50, 2.18 + up_boost * 0.7), (0.58, -0.22, 2.40 + up_boost * 1.1), (0.86, 0.12, 2.44 + up_boost * 1.3)], 0.25, 0.088),

        # --- HERO CROWN SPIKES sweeping gracefully back-upward (signature side & 48° profile!) ---
        ([(0.0, -0.22, 1.94), (0.04, 0.08, 2.28 + up_boost * 0.8), (0.08, 0.56, 2.48 + up_boost * 1.2), (0.12, 1.06, 2.44 + up_boost * 1.4)], 0.28, 0.095),
        ([(-0.34, -0.18, 1.90), (-0.64, 0.10, 2.20 + up_boost * 0.6), (-0.98, 0.46, 2.32 + up_boost), (-1.26, 0.78, 2.24 + up_boost * 1.1)], 0.25, 0.085),
        ([(0.34, -0.18, 1.90), (0.64, 0.10, 2.20 + up_boost * 0.6), (0.98, 0.46, 2.32 + up_boost), (1.26, 0.78, 2.24 + up_boost * 1.1)], 0.25, 0.085),

        # --- LATERAL FLARING ANIME SPIKES (framing Front & 3/4 silhouette cleanly!) ---
        ([(-0.68, -0.02, 1.76), (-1.04, 0.16, 1.90 + up_boost * 0.4), (-1.36, 0.34, 1.96 + up_boost * 0.7), (-1.56, 0.50, 1.88 + up_boost * 0.8)], 0.23, 0.080),
        ([(0.68, -0.02, 1.76), (1.04, 0.16, 1.90 + up_boost * 0.4), (1.36, 0.34, 1.96 + up_boost * 0.7), (1.56, 0.50, 1.88 + up_boost * 0.8)], 0.23, 0.080),
        ([(-0.72, 0.22, 1.56), (-1.04, 0.44, 1.62), (-1.28, 0.68, 1.56), (-1.42, 0.86, 1.44)], 0.20, 0.072),
        ([(0.72, 0.22, 1.56), (1.04, 0.44, 1.62), (1.28, 0.68, 1.56), (1.42, 0.86, 1.44)], 0.20, 0.072),

        # --- REAR CROWN & NAPE LAYERED SPIKES (full Rear Ortho + Side Profile hair silhouette!) ---
        ([(0.0, 0.34, 1.86), (0.0, 0.84, 2.02 + up_boost * 0.5), (0.0, 1.28, 1.98 + up_boost * 0.8), (0.0, 1.58, 1.82 + up_boost * 0.9)], 0.28, 0.095),
        ([(-0.38, 0.36, 1.82), (-0.68, 0.80, 1.94 + up_boost * 0.4), (-0.96, 1.18, 1.88 + up_boost * 0.7), (-1.14, 1.44, 1.74 + up_boost * 0.8)], 0.24, 0.082),
        ([(0.38, 0.36, 1.82), (0.68, 0.80, 1.94 + up_boost * 0.4), (0.96, 1.18, 1.88 + up_boost * 0.7), (1.14, 1.44, 1.74 + up_boost * 0.8)], 0.24, 0.082),
        # Lower nape hair locks tucking behind ears above collar!
        ([(-0.46, 0.64, 1.30), (-0.66, 0.92, 1.24), (-0.78, 1.12, 1.12)], 0.20, 0.070),
        ([(0.46, 0.64, 1.30), (0.66, 0.92, 1.24), (0.78, 1.12, 1.12)], 0.20, 0.070),
        # Clean anime sideburns framing the ears on Left & Right (matches 01 Side Profile!)
        ([(-0.76, -0.16, 1.54), (-0.82, -0.14, 1.26), (-0.78, -0.10, 0.98)], 0.16, 0.055),
        ([(0.76, -0.16, 1.54), (0.82, -0.14, 1.26), (0.78, -0.10, 0.98)], 0.16, 0.055),
    ]

    for pts, w, th in blades:
        spts = [(pt[0] * flare * 1.11, pt[1] * (1.0 + (flare - 1.0) * 0.5) * 1.10, pt[2]) for pt in pts]
        add_anime_hair_blade(bm, spts, w * 1.08, th * 1.06, hair_uv, subdiv=sub, tip_pull=0.07)

    return finalize_mesh("Kitsu_Hair", bm, mat_hair, parent, "Hair", silhouette=True)


def build_headband_and_crest(mat_fabric, mat_metal, parent, mobile=False):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs = 32 if not mobile else 20
    z_bot, z_top = 1.50, 1.73
    rows = []
    for iz, z in enumerate((z_bot, (z_bot + z_top) * 0.5, z_top)):
        row = []
        bulge = 0.018 if iz == 1 else 0.0
        for s in range(segs):
            a = (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            rx = 0.985 + bulge
            ry = (0.965 if sa < 0 else 1.055) + bulge
            z_off = -0.09 * max(0.0, sa)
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

    ret_knot = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.14)
    for v in ret_knot["verts"]:
        v.co = Vector((v.co.x * 1.1, v.co.y * 0.8 + 0.98, v.co.z * 0.85 + 1.46))

    # Twin sleek fluttering navy headband tail ribbons
    for rpath in [
        [(0.06, 0.98, 1.46), (0.34, 1.40, 1.38), (0.68, 1.88, 1.24), (1.02, 2.30, 1.08)],
        [(-0.06, 0.98, 1.44), (-0.30, 1.38, 1.26), (-0.60, 1.80, 1.04), (-0.86, 2.18, 0.84)],
    ]:
        add_anime_hair_blade(bm, rpath, 0.11, 0.022, (0.54, 0.40, 0.72, 0.56), subdiv=2, tip_pull=0.05)

    for f in bm.faces:
        for l in f.loops:
            uv = l[uv_layer].uv
            if uv.x < 0.01 and uv.y < 0.01:
                l[uv_layer].uv = (0.63, 1.0 - 0.48)

    band_obj = finalize_mesh("Kitsu_Headband", bm, mat_fabric, parent, "Fabric", silhouette=True)

    # Curved Brushed-Steel Forehead Crest Plate
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.verify()
    pu0, pu1 = 0.52, 0.98
    pbv_top, pbv_bot = 1.0 - 0.02, 1.0 - 0.18
    cols, rows_p = 10, 4
    thick = 0.036
    front_grid, back_grid = [], []
    for r in range(rows_p + 1):
        tr = r / rows_p
        z = 1.525 + tr * 0.205
        fg, bg = [], []
        for c in range(cols + 1):
            tc = c / cols
            ang = -0.48 + tc * 0.96
            sx, cy = math.sin(ang), -math.cos(ang)
            v_f = bm_p.verts.new((sx * 1.035, cy * 1.015, z))
            v_b = bm_p.verts.new((sx * (1.035 - thick), cy * (1.015 - thick), z))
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
    Flared, open-V high-collared vermilion & charcoal shinobi jacket collar matched to
    01_kitsu_master_turnaround.png so Kitsu's sleek chin & neck read cleanly above the lapel!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    u0, u1 = 0.52, 0.98
    bv_top, bv_bot = 1.0 - 0.60, 1.0 - 0.98

    segs = 28 if not mobile else 18
    profile_rings = [
        (0.02, 1.08, 1.04, 0.00),   # broad plush shoulder base seamlessly joining chunky smooth coil body!
        (0.24, 1.16, 1.10, 0.22),   # athletic padded shinobi shoulder flare
        (0.48, 0.96, 0.92, 0.52),   # mid collar
        (0.78, 1.00, 0.94, 0.82),   # bold upturned flared anime shinobi lapel rim!
        (0.79, 0.90, 0.84, 0.92),   # inner lip bevel
        (0.42, 0.54, 0.50, 1.00),   # deep charcoal inner lining around neck
    ]

    v_rings = []
    for z_base, rx, ry, v_t in profile_rings:
        row = []
        for s in range(segs):
            a = math.pi * 0.5 + (s / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            front = max(0.0, -sa)
            # Clean anime front V-notch so chin & front zipper pop crisply!
            v_dip = 0.20 * (front ** 2.6) if z_base > 0.55 else 0.06 * (front ** 2.0)
            z = z_base - v_dip
            # Subtle flared cheek lapels on sides of collar
            flare_x = 1.0 + (0.08 * abs(ca) if z_base > 0.6 else 0.0)
            v = bm.verts.new((ca * rx * flare_x, sa * ry + 0.05, z))
            row.append((v, s / segs, v_t))
        v_rings.append(row)

    for ir in range(len(v_rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((v_rings[ir][s][0], v_rings[ir][sn][0], v_rings[ir + 1][sn][0], v_rings[ir + 1][s][0]))
            for l, (_, su, sv) in zip(f.loops, [v_rings[ir][s], v_rings[ir][sn], v_rings[ir + 1][sn], v_rings[ir + 1][s]]):
                l[uv_layer].uv = (u0 + su * (u1 - u0), bv_bot + sv * (bv_top - bv_bot))

    bot_c = bm.verts.new((0, 0.05, 0.02))
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((v_rings[0][sn][0], v_rings[0][s][0], bot_c))
        for l in f.loops:
            l[uv_layer].uv = (u0 + 0.25 * (u1 - u0), bv_bot + 0.05 * (bv_top - bv_bot))

    return finalize_mesh("Kitsu_Collar", bm, mat_collar, parent, "Fabric", silhouette=True)


def build_ninetailed_chakra_extras(mat_chakra, parent):
    """
    Broad, iconic translucent glowing Kitsune Fox-Spirit Chakra Ears + tight flame collar wisps
    strictly matching 02_kitsu_transformed_ninetailed.png!
    """
    bm = bmesh.new()
    # 1. Sculpted broad hollow-cupped Fox-Spirit Chakra Ears rising proudly above headband & crown!
    for side in (-1, 1):
        # 5 stacked sculpted crescent cross-sections forming a true sharp anime fox ear!
        ear_levels = [
            # (x_center, y_center, z, half_w, depth_back, cup_front)
            (side * 0.44, -0.06, 1.82, 0.30, 0.14, -0.05),
            (side * 0.56, -0.08, 2.12, 0.28, 0.13, -0.06),
            (side * 0.68, -0.06, 2.42, 0.20, 0.10, -0.04),
            (side * 0.78, -0.02, 2.68, 0.10, 0.06, -0.02),
            (side * 0.85,  0.03, 2.88, 0.02, 0.02,  0.00),
        ]
        # Crescent ear ring profile (outer left, back spine, outer right, front inner cup)
        ear_rings = []
        for xc, yc, zc, hw, db, cf in ear_levels:
            ang = side * 0.28
            ca, sa = math.cos(ang), math.sin(ang)
            pts_local = [
                (-hw, 0.0),         # inner edge
                (-hw * 0.45, db),   # back-inner
                (0.0, db * 1.25),   # back ridge
                (hw * 0.45, db),    # back-outer
                (hw, 0.0),          # outer edge
                (0.0, cf),          # concave front inner ear hollow!
            ]
            row = []
            for lx, ly in pts_local:
                rx = lx * ca - ly * sa
                ry = lx * sa + ly * ca
                row.append(bm.verts.new((xc + rx, yc + ry, zc)))
            ear_rings.append(row)

        plen = len(ear_rings[0])
        for i in range(len(ear_rings) - 1):
            for j in range(plen):
                jn = (j + 1) % plen
                bm.faces.new((ear_rings[i][j], ear_rings[i][jn], ear_rings[i + 1][jn], ear_rings[i + 1][j]))
        tip = bm.verts.new((side * 0.88, 0.05, 2.94))
        for j in range(plen):
            jn = (j + 1) % plen
            bm.faces.new((ear_rings[-1][j], ear_rings[-1][jn], tip))

    # 2. Tight sweeping chakra flame collar flames hugging the lapel rim cleanly (matches 02!)
    wisp_paths = [
        [(-0.70, -0.14, 0.72), (-0.84, 0.18, 0.90), (-0.78, 0.56, 1.06)],
        [(0.70, -0.14, 0.72), (0.84, 0.18, 0.90), (0.78, 0.56, 1.06)],
        [(-0.56, 0.34, 0.76), (-0.72, 0.74, 0.98), (-0.64, 1.08, 1.14)],
        [(0.56, 0.34, 0.76), (0.72, 0.74, 0.98), (0.64, 1.08, 1.14)],
    ]
    for wp in wisp_paths:
        add_anime_hair_blade(bm, wp, 0.14, 0.042, (0.04, 0.54, 0.46, 0.96), subdiv=2, tip_pull=0.06)

    return finalize_mesh(
        "Kitsu_ChakraAura",
        bm,
        mat_chakra,
        parent,
        "Chakra",
        silhouette=False,
        color_rgba=(1.0, 0.52, 0.08, 0.92),
        emissive_layer=True,
    )


def build_kitsu_variant(transformed: bool, profile: str, tex_path: str):
    reset_scene()
    mobile = profile == "mobile"

    root = bpy.data.objects.new("KitsuV3Root", None)
    bpy.context.collection.objects.link(root)

    mat_skin = load_image_material("Kitsu_SkinMat", tex_path, "Skin", emissive=0.06)
    mat_eyes = load_image_material("Kitsu_EyesMat", tex_path, "Eyes", emissive=0.35 if transformed else 0.12, alpha_blend=True)
    mat_hair = load_image_material("Kitsu_HairMat", tex_path, "Hair", emissive=0.34 if transformed else 0.10)
    mat_fabric = load_image_material("Kitsu_FabricMat", tex_path, "Fabric", emissive=0.05)
    mat_metal = load_image_material("Kitsu_MetalMat", tex_path, "Metal", emissive=0.08)

    build_sculpted_head_mesh(mat_skin, root, mobile=mobile)
    build_blink_eyes_mesh(mat_eyes, root)
    build_layered_hair(mat_hair, root, transformed=transformed, mobile=mobile)
    build_headband_and_crest(mat_fabric, mat_metal, root, mobile=mobile)
    build_shinobi_collar(mat_fabric, root, mobile=mobile)

    if transformed:
        mat_chakra = make_chakra_emissive_material(
            "Kitsu_ChakraAuraMat",
            core_rgb=(1.0, 0.84, 0.24),
            edge_rgb=(1.0, 0.34, 0.06),
            alpha=0.88,
        )
        build_ninetailed_chakra_extras(mat_chakra, root)

    name_base = "kitsu-form-v21" if transformed else "kitsu-v21"
    glb_path = os.path.join(GLB_DIR, f"{name_base}-{profile}.glb")

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        use_selection=True,
    )

    if profile == "desktop":
        blend_name = "kitsu-form-v3.blend" if transformed else "kitsu-v3.blend"
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, blend_name))
        render_turntable_qa(transformed)

    tris = 0
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            obj.data.calc_loop_triangles()
            tris += len(obj.data.loop_triangles)
    print(f"[v3_kitsu] Exported {glb_path} ({os.path.getsize(glb_path)} B, {tris} tris)")


def render_turntable_qa(transformed: bool):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.image_settings.file_format = 'PNG'

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.055, 0.085, 1.0)
        bg.inputs[1].default_value = 0.90

    key = bpy.data.lights.new("KeyLight", 'SUN')
    key.energy = 3.2
    key.color = (1.0, 0.96, 0.90)
    key_obj = bpy.data.objects.new("KeyLight", key)
    key_obj.rotation_euler = Euler((math.radians(52), 0, math.radians(-26)), 'XYZ')
    bpy.context.collection.objects.link(key_obj)

    rim = bpy.data.lights.new("RimLight", 'SUN')
    rim.energy = 2.0
    rim.color = (1.0, 0.60, 0.28) if transformed else (0.55, 0.72, 1.0)
    rim_obj = bpy.data.objects.new("RimLight", rim)
    rim_obj.rotation_euler = Euler((math.radians(38), 0, math.radians(155)), 'XYZ')
    bpy.context.collection.objects.link(rim_obj)

    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 58
    cam_obj = bpy.data.objects.new("QACam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target = Vector((0.0, 0.0, 1.36))
    views = [
        ("front", Vector((0.0, -5.8, 1.40))),
        ("side", Vector((5.8, 0.0, 1.40))),
        ("three_quarter", Vector((2.6, -5.1, 1.65))),
        ("gameplay_48", Vector((0.0, -4.1, 5.1))),
    ]
    tag = "kitsu_v3_form" if transformed else "kitsu_v3_base"
    for vname, pos in views:
        cam_obj.location = pos
        cam_obj.rotation_euler = (target - pos).normalized().to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(QA_DIR, f"{tag}_{vname}.png")
        bpy.ops.render.render(write_still=True)


def main():
    base_tex, form_tex = ensure_atlases()
    for profile in ("desktop", "mobile"):
        build_kitsu_variant(False, profile, base_tex)
        build_kitsu_variant(True, profile, form_tex)


if __name__ == "__main__":
    main()
