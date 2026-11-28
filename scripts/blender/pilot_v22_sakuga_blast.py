"""
Anime Coil 2.2 — Blender 5.2 Sakuga Catastrophic Ultimate Blast Meshes (modeled from ref_fox_ult_sakuga_v22):
  1) SakugaPillarMesh    — Sculpted twisting molten chakra flame pillar rising from the blast core.
  2) SakugaShockRingMesh — Razor-sharp beveled horizontal Mach ground shockwave disc/skirt tearing outward.
Clean UVs authored for custom real-time GLSL erosion/turbulence shaders.
"""

import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
BLEND_DIR = ROOT / "assets" / "pilot-v21"
GLB_DIR = ROOT / "public" / "assets" / "pilot"
BLEND_DIR.mkdir(parents=True, exist_ok=True)
GLB_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_pillar(parent, mobile: bool):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    u_segs = 14 if mobile else 22
    v_segs = 10 if mobile else 16
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        z = vf * 24.0
        # Hourglass blast base -> swelling billowing mid-column -> tapering crown
        base_r = 4.6 * (1.0 - vf * 0.45) + math.sin(vf * math.pi) * 3.8 + (1.0 - min(1.0, vf * 4.0)) * 3.2
        ring = []
        for iu in range(u_segs):
            uf = iu / u_segs
            a = uf * math.tau + vf * 4.5
            flute = 1.0 + 0.24 * math.sin(uf * math.tau * 4.0 + vf * 6.0)
            ring.append(bm.verts.new(Vector((math.cos(a) * base_r * flute, math.sin(a) * base_r * flute, z))))
        rings.append((ring, vf))
    for iv in range(v_segs):
        ra, va = rings[iv]
        rb, vb = rings[iv + 1]
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            ua, ub = iu / u_segs, (iu + 1) / u_segs
            f = bm.faces.new((ra[iu], ra[iun], rb[iun], rb[iu]))
            for lp, uv in zip(f.loops, [(ua, va), (ub, va), (ub, vb), (ua, vb)]):
                lp[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("SakugaPillarMesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new("SakugaPillarMesh", mesh)
    obj.parent = parent
    obj["vfxRole"] = "sakugaPillar"
    bpy.context.scene.collection.objects.link(obj)


def build_shock_ring(parent, mobile: bool):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    u_segs = 20 if mobile else 32
    # Beveled horizontal Mach disc skirt (inner r=4.5 -> ridge r=9.5, z=1.6 -> outer razor lip r=13.5, z=0.2)
    profile = [(4.2, 0.15, 0.0), (7.6, 1.75, 0.38), (11.2, 1.05, 0.72), (13.8, 0.12, 1.0)]
    rings = []
    for (r, z, vf) in profile:
        ring = []
        for iu in range(u_segs):
            uf = iu / u_segs
            a = uf * math.tau
            jagged = 1.0 + (0.09 * math.sin(a * 7.0) * vf)
            ring.append(bm.verts.new(Vector((math.cos(a) * r * jagged, math.sin(a) * r * jagged, z))))
        rings.append((ring, vf))
    for iv in range(len(rings) - 1):
        ra, va = rings[iv]
        rb, vb = rings[iv + 1]
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            ua, ub = iu / u_segs, (iu + 1) / u_segs
            f = bm.faces.new((ra[iu], ra[iun], rb[iun], rb[iu]))
            for lp, uv in zip(f.loops, [(ua, va), (ub, va), (ub, vb), (ua, vb)]):
                lp[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("SakugaShockRingMesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new("SakugaShockRingMesh", mesh)
    obj.parent = parent
    obj["vfxRole"] = "sakugaShockRing"
    bpy.context.scene.collection.objects.link(obj)


def build_profile(profile: str):
    clear_scene()
    mobile = profile == "mobile"
    root = bpy.data.objects.new(f"SakugaBlastV22_{profile}", None)
    root["schemaVersion"] = 2
    root["profile"] = profile
    bpy.context.scene.collection.objects.link(root)

    build_pillar(root, mobile)
    build_shock_ring(root, mobile)

    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"[PILOT-v22] fox-blast-v22-{profile}: {tris} tris")

    if profile == "desktop":
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_DIR / "fox-blast-v22.blend"))

    glb_path = GLB_DIR / f"fox-blast-v22-{profile}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="NONE",
    )
    print(f"  Exported -> {glb_path} ({glb_path.stat().st_size} bytes)")


def main():
    for profile in ("desktop", "mobile"):
        build_profile(profile)


if __name__ == "__main__":
    main()
