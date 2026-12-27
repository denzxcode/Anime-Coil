"""
Anime Coil v3.1 — Individual Sculpted Ultimate Detonation Meshes for Kairo, Pomu & Shiro (Blender 5.2 LTS)
Eliminates shared/repetitive ultimate explosions so ALL FOUR characters have unmistakable silhouettes:
  - Kitsu (fox):       9 Arching Spectral Fox-Tail Plumes + Helical Fire Vortex (fox-blast-v22-*.glb)
  - Kairo (spirit):    Orbital Heavenly Plasma Beam Column + Geodesic Crystal Prism Dome + Hex Crystal Shards
  - Pomu (skybreaker): Sculpted Stylized Manga Impact Cloud-Billow Torus Crown + Pleated Slam Shock-Cone + 3D Comic Starburst
  - Shiro (purple):    Gravitational Event-Horizon Black Hole + Jagged Reality-Erasure Space Rift + Shattered Void-Glass Shards
Exports:
  - assets/pilot-v3/ultimates-v3.blend
  - public/assets/pilot/ultimates-v3-desktop.glb
  - public/assets/pilot/ultimates-v3-mobile.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

REPO = r"C:\Users\denze\Documents\Codex\2026-09-23\i-want-x20\outputs\anime-coil"
BLEND_DIR = os.path.join(REPO, "assets", "pilot-v3")
GLB_DIR = os.path.join(REPO, "public", "assets", "pilot")
os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(GLB_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, rgba):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
            bsdf.inputs["Emission Strength"].default_value = 1.4
    return mat


def finalize(name, bm, mat, role, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj["vfxRole"] = role
    return obj


# --- KAIRO (SPIRIT BOMB) ---
def build_spirit_beam(mobile=False):
    """Fluted vertical orbital plasma beam column with wide ground impact skirt (Z = 0..38)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    rings = 14 if not mobile else 8
    segs = 18 if not mobile else 12
    grid = []
    for r in range(rings + 1):
        t = r / rings
        z = t * 38.0
        # Wide ground plasma splash skirt at base -> razor-straight orbital energy lance above!
        rad = 1.0 + 2.6 * ((1.0 - t) ** 3.8) + 0.35 * (t ** 2.0)
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            flute = 1.0 + 0.14 * math.sin(a * 6.0)
            row.append((bm.verts.new((math.cos(a) * rad * flute, math.sin(a) * rad * flute, z)), s / segs, t))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[r][s][0], grid[r][sn][0], grid[r + 1][sn][0], grid[r + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]]):
                l[uv].uv = (tu, tv)
    return bm


def build_spirit_prism_dome(mobile=False):
    """Faceted crystalline geodesic dome (hemisphere R=1.0, Z=0..0.85) expanding map-wide!"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    rings = 7 if not mobile else 4
    segs = 16 if not mobile else 10
    grid = []
    for r in range(rings + 1):
        t = r / rings
        phi = t * (math.pi * 0.48)
        rad = math.cos(phi)
        z = math.sin(phi) * 0.82
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau + (0.5 * math.tau / segs if r % 2 else 0.0)
            facet = 1.0 + 0.05 * math.cos(a * 8.0)
            row.append((bm.verts.new((math.cos(a) * rad * facet, math.sin(a) * rad * facet, z)), s / segs, t))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[r][s][0], grid[r][sn][0], grid[r + 1][sn][0], grid[r + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]]):
                l[uv].uv = (tu, tv)
    return bm


def build_spirit_shard():
    """Sharp elongated hexagonal crystal prism shard."""
    bm = bmesh.new()
    segs = 6
    mid = [bm.verts.new((math.cos(i * math.tau / segs) * 0.34, math.sin(i * math.tau / segs) * 0.34, 0.0)) for i in range(segs)]
    top = bm.verts.new((0, 0, 1.25))
    bot = bm.verts.new((0, 0, -0.75))
    for i in range(segs):
        inext = (i + 1) % segs
        bm.faces.new((mid[i], mid[inext], top))
        bm.faces.new((mid[inext], mid[i], bot))
    return bm


# --- POMU (SKYBREAKER — GEAR-5 GIANT FIST SLAM) ---
def build_skybreaker_cloud_crown(mobile=False):
    """Chunky stylized manga impact cloud-billow torus ring (classic One Piece / sakuga shock billow!)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    lobes = 16 if not mobile else 10
    u_seg = 8 if not mobile else 6
    v_seg = 6 if not mobile else 4
    for i in range(lobes):
        a = (i / lobes) * math.tau
        rad = 0.82 + 0.14 * math.sin(i * 2.3)
        puff_r = 0.24 + 0.07 * math.cos(i * 3.1)
        cx, cy = math.cos(a) * rad, math.sin(a) * rad
        cz = puff_r * 0.72 + (0.06 if i % 2 == 0 else 0.0)
        ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=puff_r)
        for v in ret["verts"]:
            v.co = Vector((cx + v.co.x * 1.15, cy + v.co.y * 1.15, max(0.0, cz + v.co.z * 0.92)))
    for f in bm.faces:
        for l in f.loops:
            p = l.vert.co
            l[uv].uv = (math.atan2(p.y, p.x) / math.tau + 0.5, min(1.0, max(0.0, p.z / 0.55)))
    return bm


def build_skybreaker_shock_cone(mobile=False):
    """Upward-blasting manga impact shock cone with sharp pleated grooves & scalloped rim."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    rings = 10 if not mobile else 6
    segs = 20 if not mobile else 12
    grid = []
    for r in range(rings + 1):
        t = r / rings
        z = t * 1.0
        rad = 0.22 + (t ** 0.72) * 0.88
        row = []
        for s in range(segs):
            a = (s / segs) * math.tau
            pleat = 1.0 + 0.22 * math.sin(a * 10.0) * (0.25 + 0.75 * t)
            jag = 0.16 * abs(math.sin(a * 5.0)) * (t ** 2.0)
            row.append((bm.verts.new((math.cos(a) * rad * pleat, math.sin(a) * rad * pleat, z + jag)), s / segs, t))
        grid.append(row)
    for r in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((grid[r][s][0], grid[r][sn][0], grid[r + 1][sn][0], grid[r + 1][s][0]))
            for l, (_, tu, tv) in zip(f.loops, [grid[r][s], grid[r][sn], grid[r + 1][sn], grid[r + 1][s]]):
                l[uv].uv = (tu, tv)
    return bm


def build_skybreaker_starburst():
    """Jagged 16-spike 3D manga comic impact starburst ring hugging the ground."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    spikes = 16
    pts = spikes * 2
    inner, outer = [], []
    for i in range(pts):
        a = (i / pts) * math.tau
        is_tip = (i % 2 == 0)
        r_in = 0.42
        r_out = 1.05 if is_tip else 0.62
        z_out = 0.14 if is_tip else 0.04
        inner.append((bm.verts.new((math.cos(a) * r_in, math.sin(a) * r_in, 0.02)), i / pts, 0.0))
        outer.append((bm.verts.new((math.cos(a) * r_out, math.sin(a) * r_out, z_out)), i / pts, 1.0))
    for i in range(pts):
        inext = (i + 1) % pts
        f = bm.faces.new((inner[i][0], inner[inext][0], outer[inext][0], outer[i][0]))
        for l, (_, tu, tv) in zip(f.loops, [inner[i], inner[inext], outer[inext], outer[i]]):
            l[uv].uv = (tu, tv)
    return bm


# --- SHIRO (HOLLOW PURPLE — GRAVITATIONAL SPACE ERASURE) ---
def build_purple_event_horizon(mobile=False):
    """Pitch-black singularity core sphere (unit radius) for gravitational implosion & erasure pit."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20 if not mobile else 12, v_segments=14 if not mobile else 8, radius=1.0)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops:
            p = l.vert.co.normalized()
            l[uv].uv = (math.atan2(p.y, p.x) / math.tau + 0.5, math.asin(max(-1.0, min(1.0, p.z))) / math.pi + 0.5)
    return bm


def build_purple_space_rift(mobile=False):
    """Colossal jagged reality-erasure space slash tearing 1.0 unit long across the arena (scaled to 120u!)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    segs = 22 if not mobile else 12
    left_v, mid_v, right_v = [], [], []
    for i in range(segs + 1):
        t = i / segs  # 0..1 along the erasure slash
        x = (t - 0.5) * 2.0  # -1..+1
        zig = 0.08 * math.sin(t * 21.0) + 0.04 * math.cos(t * 37.0)
        width = math.sin(t * math.pi) ** 0.72 * 0.24
        arch_z = math.sin(t * math.pi) * 0.28
        left_v.append((bm.verts.new((x, zig - width, arch_z * 0.25)), t, 0.0))
        mid_v.append((bm.verts.new((x, zig, arch_z + 0.08)), t, 0.5))
        right_v.append((bm.verts.new((x, zig + width, arch_z * 0.25)), t, 1.0))
    for i in range(segs):
        for a, b, c, d in [
            (left_v[i], left_v[i + 1], mid_v[i + 1], mid_v[i]),
            (mid_v[i], mid_v[i + 1], right_v[i + 1], right_v[i]),
        ]:
            f = bm.faces.new((a[0], b[0], c[0], d[0]))
            for l, (_, tu, tv) in zip(f.loops, [a, b, c, d]):
                l[uv].uv = (tu, tv)
    return bm


def build_purple_glass_shard():
    """Razor-thin fractured triangular space-glass shard for floating zero-G void debris."""
    bm = bmesh.new()
    v0 = bm.verts.new((0.0, 0.0, 1.15))
    v1 = bm.verts.new((-0.62, 0.14, -0.58))
    v2 = bm.verts.new((0.56, 0.12, -0.44))
    v3 = bm.verts.new((0.02, -0.22, -0.15))
    bm.faces.new((v0, v1, v2))
    bm.faces.new((v0, v2, v3))
    bm.faces.new((v0, v3, v1))
    bm.faces.new((v1, v3, v2))
    return bm


def export_ultimates(profile: str):
    reset_scene()
    mobile = profile == "mobile"

    mat_spirit = make_mat("SpiritPlasmaMat", (0.28, 0.86, 1.0, 0.92))
    mat_sky = make_mat("SkybreakerCloudMat", (0.96, 0.94, 0.90, 0.96))
    mat_purple = make_mat("PurpleVoidMat", (0.64, 0.22, 1.0, 0.95))

    finalize("SpiritBeamMesh", build_spirit_beam(mobile), mat_spirit, "spiritBeam", smooth=True)
    finalize("SpiritPrismDomeMesh", build_spirit_prism_dome(mobile), mat_spirit, "spiritPrismDome", smooth=False)
    finalize("SpiritShardMesh", build_spirit_shard(), mat_spirit, "spiritShard", smooth=False)

    finalize("SkybreakerCloudCrownMesh", build_skybreaker_cloud_crown(mobile), mat_sky, "skybreakerCloudCrown", smooth=True)
    finalize("SkybreakerShockConeMesh", build_skybreaker_shock_cone(mobile), mat_sky, "skybreakerShockCone", smooth=True)
    finalize("SkybreakerStarburstMesh", build_skybreaker_starburst(), mat_sky, "skybreakerStarburst", smooth=False)

    finalize("PurpleEventHorizonMesh", build_purple_event_horizon(mobile), mat_purple, "purpleEventHorizon", smooth=True)
    finalize("PurpleSpaceRiftMesh", build_purple_space_rift(mobile), mat_purple, "purpleSpaceRift", smooth=False)
    finalize("PurpleGlassShardMesh", build_purple_glass_shard(), mat_purple, "purpleGlassShard", smooth=False)

    glb = os.path.join(GLB_DIR, f"ultimates-v3-{profile}.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=glb,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_extras=True,
        use_selection=True,
    )
    if profile == "desktop":
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "ultimates-v3.blend"))
    print(f"[v3_ultimates] Exported {glb} ({os.path.getsize(glb)} B)")


def main():
    for profile in ("desktop", "mobile"):
        export_ultimates(profile)


if __name__ == "__main__":
    main()
