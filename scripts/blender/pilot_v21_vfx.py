"""
Anime Coil 2.1 — Blender 5.2 Mesh-Assisted Ability VFX Pilot:
  1) KiLanceMesh: Twisted triple-helix plasma spearhead + shock rings for Kairo's Ki Cannon.
  2) FoxMantleMesh: Swept twin-ribbon chakra flame cowl for Kitsu's Fox Rush.

Clean cylindrical/longitudinal UVs authored directly for AbilityVfx2's custom GLSL shaders.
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


def add_twisted_tube(bm: bmesh.types.BMesh, uv_layer, length: float, z_start: float, r_start: float, r_end: float, twist: float, u_segs: int, v_segs: int, offset_r: float = 0.0, phase: float = 0.0, rib_amp: float = 0.0):
    """Builds a sculpted mesh along -Y_b (+Z_3 forward) with continuous UV (u around, v along length)."""
    rings = []
    for iv in range(v_segs + 1):
        v_frac = iv / v_segs
        # Map v_frac=0 (tail) -> v_frac=1 (tip pointing -Y_b / +Z_3)
        y_pos = -(z_start + v_frac * length)
        # Smooth aerodynamic teardrop profile
        profile = math.sin(v_frac * math.pi) ** 0.55 if r_end < 0.08 else (1.0 - v_frac) * r_start + v_frac * r_end
        rad = max(0.025, (r_start * (1.0 - v_frac) + r_end * v_frac) * (0.45 + 0.55 * profile))
        cx = math.cos(v_frac * twist + phase) * offset_r * (1.0 - v_frac * 0.72)
        cz = math.sin(v_frac * twist + phase) * offset_r * (1.0 - v_frac * 0.72)
        ring = []
        for iu in range(u_segs):
            u_frac = iu / u_segs
            a = u_frac * math.tau + v_frac * twist
            flute = 1.0 + rib_amp * math.sin(u_frac * math.tau * 3.0)
            x = cx + math.cos(a) * rad * flute
            z = cz + math.sin(a) * rad * flute
            ring.append(bm.verts.new(Vector((x, y_pos, z))))
        rings.append((ring, v_frac))

    for iv in range(v_segs):
        ra, va = rings[iv]
        rb, vb = rings[iv + 1]
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            ua = iu / u_segs
            ub = (iu + 1) / u_segs
            f = bm.faces.new((ra[iu], ra[iun], rb[iun], rb[iu]))
            uvs = [(ua, va), (ub, va), (ub, vb), (ua, vb)]
            for lp, uv in zip(f.loops, uvs):
                lp[uv_layer].uv = uv


def build_ki_lance(parent, mobile: bool):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    # Central aerodynamic spear core pointing +Z in Three.js (-Y in Blender)
    add_twisted_tube(
        bm, uv_layer,
        length=4.8, z_start=-2.4, r_start=0.58, r_end=0.04,
        twist=4.2, u_segs=10 if mobile else 14, v_segs=8 if mobile else 14,
        rib_amp=0.14,
    )
    # 3 orbiting helical plasma ribbons
    ribbon_count = 2 if mobile else 3
    for k in range(ribbon_count):
        add_twisted_tube(
            bm, uv_layer,
            length=4.4, z_start=-2.5, r_start=0.16, r_end=0.03,
            twist=6.8, u_segs=5 if mobile else 6, v_segs=8 if mobile else 14,
            offset_r=0.72, phase=k * (math.tau / ribbon_count),
        )
    # Twin trailing shock collars
    for idx, y_off in enumerate((-0.4, 0.9)):
        u_segs = 12 if mobile else 18
        r_inner = 0.65 + idx * 0.25
        r_outer = r_inner + 0.26
        v_prev = None
        for iu in range(u_segs + 1):
            u_frac = iu / u_segs
            a = u_frac * math.tau
            v0 = bm.verts.new(Vector((math.cos(a) * r_inner, y_off, math.sin(a) * r_inner)))
            v1 = bm.verts.new(Vector((math.cos(a) * r_outer, y_off + 0.18, math.sin(a) * r_outer)))
            if v_prev:
                f = bm.faces.new((v_prev[0], v0, v1, v_prev[1]))
                for lp, uv in zip(f.loops, [(u_frac, 0.25), (u_frac, 0.25), (u_frac, 0.75), (u_frac, 0.75)]):
                    lp[uv_layer].uv = uv
            v_prev = (v0, v1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("KiLanceMesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new("KiLanceMesh", mesh)
    obj.parent = parent
    obj["vfxRole"] = "kiLance"
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_fox_mantle(parent, mobile: bool):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    # Swept aerodynamic chakra cowl wrapping around head/shoulders and streaming backward (+Y_b -> -Z_3)
    u_segs = 12 if mobile else 18
    v_segs = 8 if mobile else 12
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs  # 0 at front nose tip (-Y_b), 1 at trailing jagged fire skirt (+Y_b)
        y_pos = -1.25 + vf * 4.35
        radius_x = 0.28 + math.sin(min(1.0, vf * 1.15) * math.pi * 0.65) * 1.38
        radius_z = radius_x * 0.76
        ring = []
        for iu in range(u_segs):
            uf = iu / u_segs
            a = uf * math.tau
            # Sculpted fox-ear crests & flame flutes along the mantle
            crest = 1.0 + 0.24 * math.sin(a * 5.0 + vf * 3.8) * vf
            ear_bump = 0.32 * math.exp(-((abs(math.cos(a)) - 0.65) ** 2) * 18.0) * max(0.0, math.sin(a)) * vf
            x = math.cos(a) * radius_x * crest
            z = math.sin(a) * radius_z * crest + ear_bump + 0.15
            ring.append(bm.verts.new(Vector((x, y_pos, z))))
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

    # Twin sweeping outer chakra flame ribbons streaming off left & right flanks
    for side in (-1.0, 1.0):
        r_prev = None
        steps = 7 if mobile else 11
        for iv in range(steps + 1):
            vf = iv / steps
            y_pos = -0.35 + vf * 4.1
            x_base = side * (1.15 + math.sin(vf * math.pi * 0.85) * 0.75)
            z_base = 0.35 + math.sin(vf * math.pi) * 0.55 - vf * 0.25
            half_w = 0.38 * (1.0 - vf * 0.72)
            v0 = bm.verts.new(Vector((x_base, y_pos, z_base - half_w)))
            v1 = bm.verts.new(Vector((x_base + side * 0.15, y_pos, z_base + half_w)))
            if r_prev:
                f = bm.faces.new((r_prev[0], v0, v1, r_prev[1]))
                for lp, uv in zip(f.loops, [(0.0, vf), (0.0, vf), (1.0, vf), (1.0, vf)]):
                    lp[uv_layer].uv = uv
            r_prev = (v0, v1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("FoxMantleMesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new("FoxMantleMesh", mesh)
    obj.parent = parent
    obj["vfxRole"] = "foxMantle"
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_profile(profile: str):
    clear_scene()
    mobile = profile == "mobile"
    root = bpy.data.objects.new(f"PilotVfx_{profile}", None)
    root["schemaVersion"] = 1
    root["profile"] = profile
    bpy.context.scene.collection.objects.link(root)

    build_ki_lance(root, mobile)
    build_fox_mantle(root, mobile)

    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"[PILOT] ability-vfx-v21-{profile}: {tris} tris")

    if profile == "desktop":
        blend_path = BLEND_DIR / "ability-vfx-v21.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
        print(f"  Saved master .blend -> {blend_path}")

    glb_path = GLB_DIR / f"ability-vfx-v21-{profile}.glb"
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
    print(f"  Exported GLB -> {glb_path} ({glb_path.stat().st_size} bytes)")


def main():
    for profile in ("desktop", "mobile"):
        build_profile(profile)


if __name__ == "__main__":
    main()
