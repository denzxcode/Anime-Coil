"""
Anime Coil 2.2 — Blender 5.2 Character Pilot: Kitsu Base Head & Nine-Tail Chakra Cloak Form.
Modeled from approved concept sheet ref_kitsu_pilot.

CRITICAL BLENDER 5.2 FIX:
- Uses `bm.loops.layers.float_color.new("Col")` (preserved across triangulate & bm.to_mesh)
- Tracks newly created faces via `prev_faces` instead of alpha checks
- Explicitly sets `mesh.color_attributes.active_color` and `render_color_index = 0`
  so glTF 2.0 exports rich non-white COLOR_0 attributes verified by Three.js GLTFLoader.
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


def get_col_layer(bm: bmesh.types.BMesh):
    return bm.loops.layers.float_color.get("Col") or bm.loops.layers.float_color.new("Col")


def paint_faces(bm: bmesh.types.BMesh, faces, color_or_fn):
    layer = get_col_layer(bm)
    is_fn = callable(color_or_fn)
    for f in faces:
        for lp in f.loops:
            lp[layer] = color_or_fn(lp.vert.co, lp.vert.normal) if is_fn else color_or_fn


def make_material(name: str, rough: float = 0.72, metal: float = 0.0, emissive_strength: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive_strength > 0.0:
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def finalize_mesh(name: str, bm: bmesh.types.BMesh, mat, parent, batch: str, silhouette: bool = False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color = mesh.color_attributes[0]
        mesh.color_attributes.render_color_index = 0
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.parent = parent
    obj["batch"] = batch
    obj["silhouette"] = silhouette
    return obj


def add_sculpted_head_base(bm: bmesh.types.BMesh, segs: int, rings: int, transformed: bool):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    for v in res["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        if z < 0.0:
            t = min(1.0, -z)
            x *= 1.0 - 0.28 * (t ** 1.35)
            y *= 1.0 - 0.16 * (t ** 1.2)
            if y < -0.2:
                y -= 0.07 * (t ** 1.6) * max(0.0, 1.0 - abs(x) * 1.6)
        else:
            x *= 1.03
            y *= 0.92
        if y < -0.35 and -0.45 < z < 0.45:
            y = -0.35 + (y + 0.35) * 0.84
        nose_d = math.hypot(x * 4.5, (z + 0.08) * 3.8)
        if y < -0.5 and nose_d < 1.0:
            y -= (1.0 - nose_d * nose_d) * 0.085
        v.co = Vector((x * 0.94, y * 0.86, z * 0.92 + 1.24))

    for side in (-1.0, 1.0):
        ear = bmesh.ops.create_uvsphere(bm, u_segments=max(8, segs // 2), v_segments=max(6, rings // 2), radius=1.0)
        for v in ear["verts"]:
            v.co = Vector((side * 0.90 + v.co.x * 0.16, 0.04 + v.co.y * 0.14, 1.18 + v.co.z * 0.24))

    skin_key = hex_rgba("#ffd7b3" if not transformed else "#ffe0b8")
    skin_shadow = hex_rgba("#d99876" if not transformed else "#d98258")
    cheek_blush = hex_rgba("#f58d7c")

    def skin_col(co: Vector, n: Vector):
        t_shadow = max(0.0, min(1.0, (1.25 - co.z) * 0.55 + max(0.0, n.y) * 0.35))
        c = lerp_rgba(skin_key, skin_shadow, t_shadow * 0.65)
        if co.y < -0.45:
            d_cheek = min(
                math.hypot((co.x - 0.52) * 2.6, (co.z - 1.04) * 3.4),
                math.hypot((co.x + 0.52) * 2.6, (co.z - 1.04) * 3.4),
            )
            if d_cheek < 1.0:
                c = lerp_rgba(c, cheek_blush, (1.0 - d_cheek) * 0.42)
        return c

    paint_faces(bm, bm.faces, skin_col)


def add_tapered_lock(bm: bmesh.types.BMesh, points: list[Vector], radii: list[tuple[float, float]], sides: int, root_col, tip_col):
    rings_verts = []
    n_pts = len(points)
    for i, pt in enumerate(points):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n_pts - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()
        up_ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        right = tangent.cross(up_ref).normalized()
        up = right.cross(tangent).normalized()
        rx, ry = radii[i]
        ring = []
        for s in range(sides):
            a = (s / sides) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            pinch = 1.0 + 0.14 * abs(ca)
            ring.append(bm.verts.new(pt + right * (ca * rx * pinch) + up * (sa * ry)))
        rings_verts.append((ring, i / max(1, n_pts - 1)))

    col_layer = get_col_layer(bm)
    for r_idx in range(len(rings_verts) - 1):
        ring_a, ta = rings_verts[r_idx]
        ring_b, tb = rings_verts[r_idx + 1]
        ca = lerp_rgba(root_col, tip_col, ta)
        cb = lerp_rgba(root_col, tip_col, tb)
        for s in range(sides):
            sn = (s + 1) % sides
            try:
                f = bm.faces.new((ring_a[s], ring_a[sn], ring_b[sn], ring_b[s]))
                for lp in f.loops:
                    lp[col_layer] = ca if lp.vert in ring_a else cb
            except ValueError:
                pass
    tip_v = bm.verts.new(points[-1] + (points[-1] - points[-2]).normalized() * 0.08)
    last_ring, _ = rings_verts[-1]
    for s in range(sides):
        sn = (s + 1) % sides
        try:
            f = bm.faces.new((last_ring[s], last_ring[sn], tip_v))
            for lp in f.loops:
                lp[col_layer] = tip_col
        except ValueError:
            pass
    root_ring, _ = rings_verts[0]
    try:
        f = bm.faces.new(list(reversed(root_ring)))
        for lp in f.loops:
            lp[col_layer] = root_col
    except ValueError:
        pass


def build_hair_mesh(parent, mobile: bool, transformed: bool):
    bm = bmesh.new()
    sides = 5 if mobile else 6
    dome = bmesh.ops.create_uvsphere(bm, u_segments=12 if mobile else 18, v_segments=8 if mobile else 11, radius=1.0)
    root_col = hex_rgba("#d98518" if not transformed else "#ff550c")
    tip_col = hex_rgba("#ffe45c" if not transformed else "#fff59e")
    for v in dome["verts"]:
        z = max(-0.15, v.co.z)
        v.co = Vector((v.co.x * 0.99, v.co.y * 0.94 + 0.08, z * 0.72 + 1.66))
    paint_faces(bm, bm.faces, lambda co, _n: lerp_rgba(root_col, tip_col, max(0.0, min(1.0, (co.z - 1.45) / 0.85)) * 0.75))

    lock_specs = [
        (0.0, 2.18, 0.08, 0.0, 2.78, 0.25, 0.34, 0.24),
        (-0.38, 2.12, 0.02, -0.82, 2.66, 0.14, 0.32, 0.22),
        (0.38, 2.12, 0.02, 0.82, 2.66, 0.14, 0.32, 0.22),
        (-0.68, 1.94, 0.12, -1.24, 2.34, 0.36, 0.30, 0.21),
        (0.68, 1.94, 0.12, 1.24, 2.34, 0.36, 0.30, 0.21),
        (-0.82, 1.65, 0.22, -1.32, 1.88, 0.52, 0.28, 0.20),
        (0.82, 1.65, 0.22, 1.32, 1.88, 0.52, 0.28, 0.20),
        (-0.46, 1.98, 0.58, -0.86, 2.38, 1.15, 0.31, 0.22),
        (0.46, 1.98, 0.58, 0.86, 2.38, 1.15, 0.31, 0.22),
        (0.0, 1.92, 0.66, 0.0, 2.26, 1.28, 0.33, 0.23),
        (-0.55, 1.38, 0.62, -0.92, 1.28, 1.12, 0.26, 0.19),
        (0.55, 1.38, 0.62, 0.92, 1.28, 1.12, 0.26, 0.19),
        (0.0, 1.34, 0.68, 0.0, 1.20, 1.18, 0.28, 0.20),
        (-0.86, 1.66, -0.26, -1.04, 1.18, -0.58, 0.22, 0.16),
        (0.86, 1.66, -0.26, 1.04, 1.18, -0.58, 0.22, 0.16),
        (-0.44, 2.02, -0.45, -0.64, 2.34, -0.82, 0.26, 0.18),
        (0.44, 2.02, -0.45, 0.64, 2.34, -0.82, 0.26, 0.18),
        (0.0, 2.08, -0.44, 0.05, 2.48, -0.84, 0.28, 0.19),
    ]
    stretch = 1.14 if transformed else 1.0
    for (x0, z0, y0, x1, z1, y1, rx, ry) in lock_specs:
        p0 = Vector((x0, y0, z0))
        p2 = Vector((x1 * stretch, y1 * stretch, z0 + (z1 - z0) * stretch))
        mid = p0.lerp(p2, 0.52) + Vector((0, 0, 0.12 if z1 >= z0 else -0.05))
        add_tapered_lock(bm, [p0, mid, p2], [(rx, ry), (rx * 0.72, ry * 0.68), (rx * 0.18, ry * 0.16)], sides, root_col, tip_col)

    if transformed:
        ear_root = hex_rgba("#ff460c")
        ear_tip = hex_rgba("#fff9bf")
        for side in (-1.0, 1.0):
            add_tapered_lock(
                bm,
                [Vector((side * 0.58, 0.02, 2.04)), Vector((side * 0.86, 0.14, 2.58)), Vector((side * 0.98, 0.28, 3.06))],
                [(0.32, 0.22), (0.24, 0.16), (0.06, 0.05)],
                sides,
                ear_root,
                ear_tip,
            )

    mat = make_material("Kitsu_Hair_Mat", rough=0.58, emissive_strength=0.55 if transformed else 0.12)
    return finalize_mesh("Kitsu_Hair", bm, mat, parent, "Hair", silhouette=True)


def build_headband_and_collar(parent, mobile: bool, transformed: bool):
    bm_fab = bmesh.new()
    col_layer = get_col_layer(bm_fab)
    segs = 20 if mobile else 30

    band_base = hex_rgba("#1b2847" if not transformed else "#c23b0e")
    band_hi = hex_rgba("#304875" if not transformed else "#ffa32b")

    ring_prev = None
    for i in range(segs + 1):
        a = (i / segs) * math.tau
        rx = 0.98 * math.sin(a)
        ry = -0.92 * math.cos(a)
        z_bot = 1.66 + 0.05 * math.cos(a)
        z_top = 1.91 + 0.05 * math.cos(a)
        curr = (
            bm_fab.verts.new(Vector((rx * 0.94, ry * 0.94, z_bot))),
            bm_fab.verts.new(Vector((rx * 1.03, ry * 1.03, z_bot))),
            bm_fab.verts.new(Vector((rx * 1.03, ry * 1.03, z_top))),
            bm_fab.verts.new(Vector((rx * 0.94, ry * 0.94, z_top))),
        )
        if ring_prev:
            for k in range(4):
                kn = (k + 1) % 4
                try:
                    f = bm_fab.faces.new((ring_prev[k], curr[k], curr[kn], ring_prev[kn]))
                    for lp in f.loops:
                        lp[col_layer] = band_hi if lp.vert.co.z > 1.78 else band_base
                except ValueError:
                    pass
        ring_prev = curr

    for side in (-1.0, 1.0):
        pts = [Vector((side * 0.14, 0.94, 1.78)), Vector((side * 0.42, 1.38, 1.70)), Vector((side * 0.72, 1.78, 1.54))]
        add_tapered_lock(bm_fab, pts, [(0.14, 0.045), (0.12, 0.035), (0.04, 0.02)], 4, band_base, band_hi)

    collar_outer = hex_rgba("#1b2133" if not transformed else "#ff5e12")
    collar_accent = hex_rgba("#ff7a26" if not transformed else "#ffeb80")
    c_segs = 18 if mobile else 26
    c_prev = None
    for i in range(c_segs + 1):
        a = (i / c_segs) * math.tau
        notch = 0.22 * max(0.0, math.cos(a) - 0.55)
        sx, sy = math.sin(a), -math.cos(a)
        curr = (
            bm_fab.verts.new(Vector((sx * 0.86, sy * 0.82, 0.16))),
            bm_fab.verts.new(Vector((sx * 1.08, sy * 1.02, 0.62 - notch))),
            bm_fab.verts.new(Vector((sx * 0.96, sy * 0.92, 0.68 - notch))),
            bm_fab.verts.new(Vector((sx * 0.76, sy * 0.72, 0.20))),
        )
        if c_prev:
            for k in range(4):
                kn = (k + 1) % 4
                try:
                    f = bm_fab.faces.new((c_prev[k], curr[k], curr[kn], c_prev[kn]))
                    c_val = collar_accent if k in (1, 2) else collar_outer
                    for lp in f.loops:
                        lp[col_layer] = c_val
                except ValueError:
                    pass
        c_prev = curr

    if transformed:
        for i in range(8):
            a = (i / 8.0) * math.tau + 0.2
            add_tapered_lock(
                bm_fab,
                [
                    Vector((math.sin(a) * 1.02, -math.cos(a) * 0.96, 0.56)),
                    Vector((math.sin(a) * 1.24, -math.cos(a) * 1.15, 0.96)),
                    Vector((math.sin(a) * 1.36, -math.cos(a) * 1.25, 1.34)),
                ],
                [(0.16, 0.10), (0.11, 0.08), (0.03, 0.03)],
                4,
                hex_rgba("#ff460c"),
                hex_rgba("#fff291"),
            )

    mat_fab = make_material("Kitsu_Fabric_Mat", rough=0.78, emissive_strength=0.4 if transformed else 0.0)
    finalize_mesh("Kitsu_Fabric", bm_fab, mat_fab, parent, "Fabric", silhouette=False)

    # Metal forehead plate + 6 rivets + zipper
    bm_met = bmesh.new()
    m_layer = get_col_layer(bm_met)
    metal_hi = hex_rgba("#dde7f2" if not transformed else "#fff2a3")
    metal_lo = hex_rgba("#7d8ea6" if not transformed else "#e89a1e")

    p_segs = 8 if mobile else 12
    prev_p = None
    for i in range(p_segs + 1):
        t = (i / p_segs) * 2.0 - 1.0
        a = t * 0.42
        x, y = math.sin(a) * 0.98, -math.cos(a) * 0.98
        curr = (
            bm_met.verts.new(Vector((x * 0.97, y * 0.97, 1.69))),
            bm_met.verts.new(Vector((x * 1.03, y * 1.03, 1.69))),
            bm_met.verts.new(Vector((x * 1.03, y * 1.03, 1.90))),
            bm_met.verts.new(Vector((x * 0.97, y * 0.97, 1.90))),
        )
        if prev_p:
            for k in range(4):
                kn = (k + 1) % 4
                try:
                    f = bm_met.faces.new((prev_p[k], curr[k], curr[kn], prev_p[kn]))
                    for lp in f.loops:
                        lp[m_layer] = lerp_rgba(metal_lo, metal_hi, (lp.vert.co.z - 1.68) / 0.24)
                except ValueError:
                    pass
        prev_p = curr

    for sx in (-0.34, 0.34):
        for sz in (1.73, 1.795, 1.86):
            prev = set(bm_met.faces)
            riv = bmesh.ops.create_icosphere(bm_met, subdivisions=1, radius=0.022)
            rx, ry = math.sin(sx) * 1.015, -math.cos(sx) * 1.015
            for v in riv["verts"]:
                v.co += Vector((rx, ry, sz))
            paint_faces(bm_met, [f for f in bm_met.faces if f not in prev], metal_hi)

    prev = set(bm_met.faces)
    emblem = bmesh.ops.create_cube(bm_met, size=1.0)
    for v in emblem["verts"]:
        v.co = Vector((v.co.x * 0.22, v.co.y * 0.03 - 1.02, v.co.z * 0.08 + 1.795))
    zipper = bmesh.ops.create_cube(bm_met, size=1.0)
    for v in zipper["verts"]:
        v.co = Vector((v.co.x * 0.09, v.co.y * 0.08 - 0.94, v.co.z * 0.34 + 0.36))
    paint_faces(bm_met, [f for f in bm_met.faces if f not in prev], metal_lo)

    mat_met = make_material("Kitsu_Metal_Mat", rough=0.28, metal=0.65, emissive_strength=0.4 if transformed else 0.0)
    finalize_mesh("Kitsu_Metal", bm_met, mat_met, parent, "Metal", silhouette=False)


def build_face_details_and_eyes(parent, mobile: bool, transformed: bool):
    bm_det = bmesh.new()
    ink_col = hex_rgba("#24191e" if not transformed else "#180b0e")
    whisker_col = hex_rgba("#8a4b3d" if not transformed else "#1e0e10")
    mouth_col = hex_rgba("#8a3f34" if not transformed else "#571a16")

    for side in (-1.0, 1.0):
        for row in range(3):
            prev = set(bm_det.faces)
            bar = bmesh.ops.create_cube(bm_det, size=1.0)
            rot = Matrix.Rotation(side * (-0.12 + row * 0.08), 4, "Y") @ Matrix.Rotation(side * 0.42, 4, "Z")
            for v in bar["verts"]:
                p = Vector((v.co.x * 0.24, v.co.y * 0.035, v.co.z * (0.028 if not transformed else 0.038)))
                v.co = (rot @ p) + Vector((side * 0.58, -0.71, 1.12 - row * 0.095))
            paint_faces(bm_det, [f for f in bm_det.faces if f not in prev], whisker_col)

        prev = set(bm_det.faces)
        brow = bmesh.ops.create_cube(bm_det, size=1.0)
        rot_b = Matrix.Rotation(side * (0.24 if transformed else 0.16), 4, "Y") @ Matrix.Rotation(side * 0.16, 4, "Z")
        for v in brow["verts"]:
            p = Vector((v.co.x * 0.34, v.co.y * 0.05, v.co.z * 0.055))
            v.co = (rot_b @ p) + Vector((side * 0.34, -0.82, 1.54))
        paint_faces(bm_det, [f for f in bm_det.faces if f not in prev], ink_col)

    prev = set(bm_det.faces)
    mouth = bmesh.ops.create_cube(bm_det, size=1.0)
    rot_m = Matrix.Rotation(0.08, 4, "Y")
    for v in mouth["verts"]:
        p = Vector((v.co.x * 0.24, v.co.y * 0.04, v.co.z * 0.032))
        v.co = (rot_m @ p) + Vector((0.02, -0.81, 0.84))
    paint_faces(bm_det, [f for f in bm_det.faces if f not in prev], mouth_col)

    mat_det = make_material("Kitsu_Details_Mat", rough=0.75)
    finalize_mesh("Kitsu_Details", bm_det, mat_det, parent, "Details", silhouette=False)

    eyes_pivot = bpy.data.objects.new("EyesPivot", None)
    eyes_pivot.location = Vector((0.0, 0.0, 1.28))
    eyes_pivot.parent = parent
    eyes_pivot["previewEye"] = True
    bpy.context.scene.collection.objects.link(eyes_pivot)

    bm_eyes = bmesh.new()
    sclera_col = hex_rgba("#fffaf5")
    iris_col = hex_rgba("#249de0" if not transformed else "#ff3018")
    pupil_col = hex_rgba("#101726" if not transformed else "#180404")
    hi_col = hex_rgba("#ffffff")
    lash_col = hex_rgba("#191522")
    e_segs = 10 if mobile else 14

    for side in (-1.0, 1.0):
        prev = set(bm_eyes.faces)
        lash = bmesh.ops.create_cube(bm_eyes, size=1.0)
        for v in lash["verts"]:
            v.co = Vector((side * 0.34 + v.co.x * 0.34, -0.805 + v.co.y * 0.06, 0.145 + v.co.z * 0.048))
        paint_faces(bm_eyes, [f for f in bm_eyes.faces if f not in prev], lash_col)

        prev = set(bm_eyes.faces)
        sc = bmesh.ops.create_uvsphere(bm_eyes, u_segments=e_segs, v_segments=8, radius=1.0)
        for v in sc["verts"]:
            v.co = Vector((side * 0.34 + v.co.x * 0.21, -0.77 + v.co.y * 0.09, v.co.z * 0.18))
        paint_faces(bm_eyes, [f for f in bm_eyes.faces if f not in prev], sclera_col)

        prev = set(bm_eyes.faces)
        ir = bmesh.ops.create_uvsphere(bm_eyes, u_segments=e_segs, v_segments=8, radius=1.0)
        for v in ir["verts"]:
            v.co = Vector((side * 0.33 + v.co.x * 0.135, -0.845 + v.co.y * 0.045, -0.01 + v.co.z * 0.145))
        paint_faces(bm_eyes, [f for f in bm_eyes.faces if f not in prev], iris_col)

        prev = set(bm_eyes.faces)
        pu = bmesh.ops.create_uvsphere(bm_eyes, u_segments=8, v_segments=6, radius=1.0)
        px = 0.032 if transformed else 0.072
        pz = 0.125 if transformed else 0.088
        for v in pu["verts"]:
            v.co = Vector((side * 0.33 + v.co.x * px, -0.885 + v.co.y * 0.025, -0.01 + v.co.z * pz))
        paint_faces(bm_eyes, [f for f in bm_eyes.faces if f not in prev], pupil_col)

        prev = set(bm_eyes.faces)
        hi = bmesh.ops.create_icosphere(bm_eyes, subdivisions=1, radius=0.042)
        for v in hi["verts"]:
            v.co += Vector((side * 0.28, -0.905, 0.065))
        paint_faces(bm_eyes, [f for f in bm_eyes.faces if f not in prev], hi_col)

    mat_eyes = make_material("Kitsu_Eyes_Mat", rough=0.25, emissive_strength=0.6 if transformed else 0.12)
    finalize_mesh("Kitsu_Eyes", bm_eyes, mat_eyes, eyes_pivot, "Eyes", silhouette=False)


def build_variant(profile: str, transformed: bool):
    clear_scene()
    mobile = profile == "mobile"
    prefix = "kitsu-form-v21" if transformed else "kitsu-v21"

    root = bpy.data.objects.new(f"Pilot_{prefix}_{profile}", None)
    root["schemaVersion"] = 2
    root["pilotKind"] = "kitsu-form" if transformed else "kitsu-base"
    root["profile"] = profile
    bpy.context.scene.collection.objects.link(root)

    bm_skin = bmesh.new()
    add_sculpted_head_base(bm_skin, 18 if mobile else 26, 12 if mobile else 18, transformed)
    mat_skin = make_material("Kitsu_Skin_Mat", rough=0.72, emissive_strength=0.08)
    finalize_mesh("Kitsu_Skin", bm_skin, mat_skin, root, "Skin", silhouette=False)

    build_hair_mesh(root, mobile, transformed)
    build_headband_and_collar(root, mobile, transformed)
    build_face_details_and_eyes(root, mobile, transformed)

    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    draws = sum(1 for o in bpy.data.objects if o.type == "MESH")
    print(f"[PILOT-v22] {prefix}-{profile}: {draws} meshes, {tris} tris")

    if profile == "desktop":
        blend_path = BLEND_DIR / f"{prefix}.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    glb_path = GLB_DIR / f"{prefix}-{profile}.glb"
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
    for transformed in (False, True):
        for profile in ("desktop", "mobile"):
            build_variant(profile, transformed)


if __name__ == "__main__":
    main()
