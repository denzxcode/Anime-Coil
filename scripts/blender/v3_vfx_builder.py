"""
Anime Coil v3 — Sculpted Fox Rush & Nine-Tail Fox Spirit Bomb VFX Meshes (Blender 5.2 LTS)
Matched to approved GPT Image production breakdowns:
  - 03_kitsu_fox_rush_vfx_breakdown.png (Fox-Mask Spirit Cowl GLB!)
  - 04b_fox_ult_vfx_technical_breakdown.png + Owner Refinement:
    Distinctive Nine-Tailed-Fox Spirit Detonation (Helical Flame Vortex Pillar +
    9 Arching Spectral Fox-Tail Plumes + Double Parabolic Mach-Bell Shockwaves +
    Angular Yutapon Kyoto Stone Debris Slabs — NO generic mushroom cloud!).
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
BLEND_DIR = os.path.join(REPO, "assets", "pilot-v3")
GLB_DIR = os.path.join(REPO, "public", "assets", "pilot")
os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(GLB_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_emissive_mat(name: str, rgba):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
            bsdf.inputs["Emission Strength"].default_value = 1.5
    return mat


def finalize(name, bm, mat, role):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj["vfxRole"] = role
    return obj


def build_fox_mask_cowl(mobile=False):
    """
    Razor-sharp sculpted Kitsune Spirit-Fox Mask Cowl wrapping around Kitsu's head
    matched to 03_kitsu_fox_rush_vfx_breakdown.png (Layer 01 Fox-Mask Cowl Mesh)!
    Faces -Y in Blender so glTF Y-up export faces +Z (forward heading in Three.js!).
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # 1. Sculpted angular kitsune snout & brow cowl (hollow forward-pointing fox head shell!)
    # Rings from rear cheek wings (y=+0.8) -> brow/cheeks (y=-0.3) -> tapered snout (y=-1.4) -> sharp snout tip (y=-2.25)
    sections = [
        # (y, half_w, top_z, bot_z, v_uv)
        (0.75,  1.22, 1.05, -0.10, 0.00),
        (0.10,  1.14, 1.02, -0.08, 0.25),
        (-0.55, 0.92, 0.86, -0.04, 0.50),
        (-1.25, 0.56, 0.58,  0.04, 0.75),
        (-1.95, 0.22, 0.34,  0.10, 0.94),
        (-2.35, 0.04, 0.22,  0.14, 1.00),
    ]
    # Angular faceted fox-mask upper arch profile (left wing -> cheek ridge -> brow -> center snout ridge -> right)
    profile_u = [
        (-1.00, 0.00),  # left cheek flame edge
        (-0.82, 0.42),  # left cheekbone ridge
        (-0.46, 0.86),  # left brow/eye-ridge arch
        ( 0.00, 1.00),  # crisp central fox nasal ridge!
        ( 0.46, 0.86),  # right brow/eye-ridge arch
        ( 0.82, 0.42),  # right cheekbone ridge
        ( 1.00, 0.00),  # right cheek flame edge
    ]
    plen = len(profile_u)
    rings = []
    for y, hw, tz, bz, vv in sections:
        row = []
        for j, (px, pz) in enumerate(profile_u):
            vx = px * hw
            vz = bz + pz * (tz - bz)
            row.append((bm.verts.new((vx, y, vz)), j / (plen - 1), vv))
        rings.append(row)

    for i in range(len(rings) - 1):
        for j in range(plen - 1):
            v00, u00, tv00 = rings[i][j]
            v01, u01, tv01 = rings[i][j + 1]
            v10, u10, tv10 = rings[i + 1][j]
            v11, u11, tv11 = rings[i + 1][j + 1]
            f = bm.faces.new((v00, v10, v11, v01))
            for l, (tu, tv) in zip(f.loops, [(u00, tv00), (u10, tv10), (u11, tv11), (u01, tv01)]):
                l[uv_layer].uv = (tu, tv)

    # 2. Swept tall pointed Kitsune Spirit-Mask Ears flaring backward-upward!
    for side in (-1, 1):
        ear_rings = []
        levels = [
            (side * 0.56, -0.10, 0.78, 0.36, 0.14, 0.15),
            (side * 0.74,  0.34, 1.18, 0.30, 0.12, 0.45),
            (side * 0.90,  0.84, 1.56, 0.18, 0.08, 0.78),
            (side * 1.02,  1.26, 1.88, 0.03, 0.02, 1.00),
        ]
        for xc, yc, zc, hw, th, vv in levels:
            pts = [
                (xc - side * hw * 0.5, yc, zc),
                (xc, yc + th, zc + hw * 0.35),
                (xc + side * hw * 0.5, yc, zc),
                (xc, yc - th * 0.6, zc - hw * 0.2),
            ]
            ear_rings.append([(bm.verts.new(pt), k / 4.0, vv) for k, pt in enumerate(pts)])
        for i in range(len(ear_rings) - 1):
            for k in range(4):
                kn = (k + 1) % 4
                f = bm.faces.new((ear_rings[i][k][0], ear_rings[i][kn][0], ear_rings[i + 1][kn][0], ear_rings[i + 1][k][0]))
                for l, (_, tu, tv) in zip(f.loops, [ear_rings[i][k], ear_rings[i][kn], ear_rings[i + 1][kn], ear_rings[i + 1][k]]):
                    l[uv_layer].uv = (tu, tv)

    return bm


def build_ki_lance(mobile=False):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = 10 if not mobile else 6
    segs = 12 if not mobile else 8
    grid = []
    for r in range(rings + 1):
        t = r / rings
        y = 2.4 - t * 4.8  # -Y forward
        rad = 0.68 * (1.0 - t) + 0.10 * t
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau + t * 2.6
            flute = 1.0 + 0.18 * math.sin(a * 4.0)
            row.append((bm.verts.new((math.cos(a) * rad * flute, y, math.sin(a) * rad * flute)), s / segs, t))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[r][s][0], grid[r][sn][0], grid[r + 1][sn][0], grid[r + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]]):
                l[uv_layer].uv = (tu, tv)
    return bm


def build_helical_pillar(mobile=False):
    """Twisted multi-strand incandescent helical flame vortex pillar (04b Layer 4)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = 18 if not mobile else 10
    segs = 16 if not mobile else 10
    grid = []
    for r in range(rings + 1):
        t = r / rings  # 0 = base, 1 = top flare
        z = t * 28.0
        # Hourglass vortex pinch at 32%, dramatic flaring crown at top
        rad = 5.4 * (1.0 - 0.36 * math.sin(t * math.pi * 0.85)) + 3.8 * (t ** 2.1)
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            helix = 1.0 + 0.24 * math.sin(a * 3.0 + t * 9.5)
            row.append((bm.verts.new((math.cos(a) * rad * helix, math.sin(a) * rad * helix, z)), s / segs, t))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[r][s][0], grid[r][sn][0], grid[r + 1][sn][0], grid[r + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]]):
                l[uv_layer].uv = (tu, tv)
    return bm


def build_mach_bell_shockwave(mobile=False):
    """Curved parabolic Mach-Bell shockwave ground collar (04b Layer 3)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs = 32 if not mobile else 18
    rows = 6 if not mobile else 4
    grid = []
    for ir in range(rows + 1):
        tr = ir / rows  # 0 = inner trailing lip, 1 = sharp leading parabolic Mach front
        rad = 0.56 + tr * 0.44
        z = 0.28 * math.sin(tr * math.pi) ** 0.72 * (1.0 - 0.35 * tr)
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            row.append((bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, z)), s / segs, tr))
        grid.append(row)
    for ir in range(rows):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[ir][s][0], grid[ir][sn][0], grid[ir + 1][sn][0], grid[ir + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[ir][s], grid[ir][sn], grid[ir + 1][sn], grid[ir + 1][s]]):
                l[uv_layer].uv = (tu, tv)
    return bm


def build_nine_tail_plume(mobile=False):
    """
    Distinctive Nine-Tailed-Fox Spirit Flame Plume (Owner Refinement — replaces generic mushroom cloud!).
    Sweeps upward from the central vortex and arches dramatically outward & curling back at the tip
    like an incandescent spectral fox tail — instanced 9x radially across the arena!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    steps = 14 if not mobile else 8
    segs = 8 if not mobile else 6
    rings = []
    for i in range(steps + 1):
        t = i / steps  # 0 = core base, 1 = whipping arched tail tip!
        # Graceful sweeping outward fox-tail arch along +X and +Z
        x = t * 1.0 + 0.14 * math.sin(t * math.pi)
        z = 0.48 * math.sin(t * math.pi * 0.88) + 0.12 * t
        y = 0.08 * math.sin(t * math.pi * 2.0)  # subtle S-whip curve!
        # Fox tail brush swell: narrow base -> plush full brush mid -> razor flame tip!
        rad = (0.08 + 0.22 * math.sin(t * math.pi) ** 0.75) * (1.0 - 0.85 * (t ** 2.4))
        center = Vector((x, y, z))
        # Compute tangent
        dt = 0.02
        t2 = min(1.0, t + dt)
        nxt = Vector((t2 * 1.0 + 0.14 * math.sin(t2 * math.pi), 0.08 * math.sin(t2 * math.pi * 2.0), 0.48 * math.sin(t2 * math.pi * 0.88) + 0.12 * t2))
        tan = (nxt - center).normalized() if (nxt - center).length > 1e-5 else Vector((1, 0, 0))
        side = tan.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = Vector((0, 1, 0))
        side.normalize()
        up = side.cross(tan).normalized()
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            flute = 1.0 + 0.16 * math.sin(a * 3.0 + t * 5.0)
            p = center + side * (math.cos(a) * rad * flute) + up * (math.sin(a) * rad * 0.85 * flute)
            row.append((bm.verts.new(p), s / segs, t))
        rings.append(row)

    for i in range(steps):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[i][s][0], rings[i][sn][0], rings[i + 1][sn][0], rings[i + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]]):
                l[uv_layer].uv = (tu, tv)
    return bm


def build_yutapon_slab():
    """Angular fractured Kyoto slate stone slab for Yutapon tumbling blast debris."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((1.4, 0.95, 0.42, 1.0)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.08, segments=1, affect='EDGES')
    # Slight organic fracture tilt
    for v in bm.verts:
        v.co.x += 0.12 * math.sin(v.co.y * 3.1 + v.co.z * 2.3)
        v.co.z += 0.06 * math.cos(v.co.x * 2.7)
    return bm


def export_ability_vfx(profile: str):
    reset_scene()
    mobile = profile == "mobile"
    mat_fox = make_emissive_mat("FoxMaskMat", (1.0, 0.56, 0.14, 0.9))
    mat_ki = make_emissive_mat("KiLanceMat", (0.28, 0.82, 1.0, 0.9))
    finalize("FoxMantleMesh", build_fox_mask_cowl(mobile), mat_fox, "foxMantle")
    finalize("KiLanceMesh", build_ki_lance(mobile), mat_ki, "kiLance")

    glb = os.path.join(GLB_DIR, f"ability-vfx-v21-{profile}.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_extras=True, use_selection=True)
    if profile == "desktop":
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "ability-vfx-v3.blend"))
    print(f"[v3_vfx] Exported {glb} ({os.path.getsize(glb)} B)")


def export_sakuga_blast(profile: str):
    reset_scene()
    mobile = profile == "mobile"
    mat_fire = make_emissive_mat("SakugaFireMat", (1.0, 0.42, 0.10, 0.92))
    mat_shock = make_emissive_mat("SakugaShockMat", (1.0, 0.86, 0.46, 0.88))
    mat_tail = make_emissive_mat("NineTailPlumeMat", (1.0, 0.54, 0.12, 0.92))
    mat_slate = make_emissive_mat("YutaponSlabMat", (0.20, 0.24, 0.32, 1.0))

    finalize("SakugaPillarMesh", build_helical_pillar(mobile), mat_fire, "sakugaPillar")
    finalize("SakugaShockRingMesh", build_mach_bell_shockwave(mobile), mat_shock, "sakugaShockRing")
    finalize("NineTailPlumeMesh", build_nine_tail_plume(mobile), mat_tail, "nineTailPlume")
    finalize("YutaponSlabMesh", build_yutapon_slab(), mat_slate, "yutaponSlab")

    glb = os.path.join(GLB_DIR, f"fox-blast-v22-{profile}.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_extras=True, use_selection=True)
    if profile == "desktop":
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "fox-blast-v3.blend"))
    print(f"[v3_vfx] Exported {glb} ({os.path.getsize(glb)} B)")


def main():
    for profile in ("desktop", "mobile"):
        export_ability_vfx(profile)
        export_sakuga_blast(profile)


if __name__ == "__main__":
    main()
