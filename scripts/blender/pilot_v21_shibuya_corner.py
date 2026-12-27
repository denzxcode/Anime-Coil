"""
Anime Coil 2.1 — Blender 5.2 Environment Section Pilot:
Neo-Shibuya Hero Crossing Corner Block (modeled directly from ref_shibuya_corner_pilot).

Architectural hero features:
- Curved corner glass curtain tower with charcoal structural mullions & recessed spandrels.
- Rooftop open-truss NEO SHIBUYA neon crown frame + mechanical penthouse.
- Ground-floor Japanese ramen shopfront (cedar trim, striped awning, warm amber interior,
  4 glowing red paper chochin lanterns) + cyan/magenta ARCADE entrance bay.
- Stacked AC condensers, 3 protruding vertical neon sign blades (coral, cyan, violet),
  curved white pedestrian guardrail, and overhead traffic signal gantry.
- Batched cleanly into 3 meshes (Stone, Glass, Windows) -> only 3 draw calls!

Base dimensions in Three.js space: width 26, height 38, depth 18, base y = 0, front facing +Z (-Y in Blender).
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


def add_box(bm: bmesh.types.BMesh, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float, col_top, col_bot=None, rot_z: float = 0.0):
    col_bot = col_bot or col_top
    layer = bm.loops.layers.float_color.get("Col") or bm.loops.layers.float_color.new("Col")
    prev = set(bm.faces)
    res = bmesh.ops.create_cube(bm, size=1.0)
    rot = Matrix.Rotation(rot_z, 4, "Z")
    z_min, z_max = cz - sz * 0.5, cz + sz * 0.5
    for v in res["verts"]:
        p = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        v.co = (rot @ p) + Vector((cx, cy, cz))
    for f in bm.faces:
        if f not in prev:
            for lp in f.loops:
                t = (lp.vert.co.z - z_min) / max(0.001, z_max - z_min)
                lp[layer] = lerp_rgba(col_bot, col_top, t)


def add_cylinder(bm: bmesh.types.BMesh, cx: float, cy: float, cz: float, rx: float, ry: float, h: float, segs: int, col_top, col_bot=None):
    col_bot = col_bot or col_top
    layer = bm.loops.layers.float_color.get("Col") or bm.loops.layers.float_color.new("Col")
    prev = set(bm.faces)
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=1.0, radius2=1.0, depth=h)
    z_min, z_max = cz - h * 0.5, cz + h * 0.5
    for v in res["verts"]:
        v.co = Vector((cx + v.co.x * rx, cy + v.co.y * ry, cz + v.co.z))
    for f in bm.faces:
        if f not in prev:
            for lp in f.loops:
                t = (lp.vert.co.z - z_min) / max(0.001, z_max - z_min)
                lp[layer] = lerp_rgba(col_bot, col_top, t)


def make_mat(name: str, rough: float, emissive_strength: float = 0.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive_strength > 0.0:
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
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


def build_profile(profile: str):
    clear_scene()
    mobile = profile == "mobile"

    root = bpy.data.objects.new(f"ShibuyaCornerPilot_{profile}", None)
    root["schemaVersion"] = 1
    root["profile"] = profile
    root["baseSize"] = [26.0, 38.0, 18.0]
    bpy.context.scene.collection.objects.link(root)

    bm_stone = bmesh.new()
    bm_glow = bmesh.new()

    # Palette matched to ref_shibuya_corner_pilot (twilight Shibuya concrete + warm ramen + cyan/coral neon)
    concrete_hi = hex_rgba("#4b5870")
    concrete_lo = hex_rgba("#273145")
    dark_steel = hex_rgba("#1b2434")
    cedar_wood = hex_rgba("#7a462a")
    awning_red = hex_rgba("#c73842")
    awning_cream = hex_rgba("#e8dcc8")
    guard_white = hex_rgba("#c8d4e0")
    ac_gray = hex_rgba("#707d8e")

    glass_cyan = hex_rgba("#3b739c")
    glass_warm = hex_rgba("#e8b674")
    glass_dark = hex_rgba("#1e3148")
    neon_coral = hex_rgba("#ff4d5a")
    neon_cyan = hex_rgba("#38e4ff")
    neon_violet = hex_rgba("#c75cff")
    ramen_amber = hex_rgba("#ffba5c")
    lantern_red = hex_rgba("#ff3d2e")

    # 1. Ground concrete plinth & sidewalk apron
    add_box(bm_stone, 0.0, 0.0, 0.3, 25.4, 17.4, 0.6, concrete_hi, concrete_lo)

    # 2. Main L-shaped twilight tower massing (back-right & back-left wings + curved front corner)
    # Rear structural core
    add_box(bm_stone, 0.0, 1.4, 17.5, 22.8, 12.6, 34.0, concrete_hi, concrete_lo)
    # Recessed upper setback crown & rooftop penthouse
    add_box(bm_stone, -3.5, 2.2, 36.4, 11.5, 9.2, 4.2, concrete_hi, concrete_lo)
    add_box(bm_stone, 4.8, 2.8, 35.8, 6.2, 5.8, 3.0, dark_steel, concrete_lo)

    # 3. Signature Curved Corner Glass Curtain Wall (front-center/left bulging toward -Y_b = +Z_3)
    curve_segs = 10 if mobile else 16
    add_cylinder(bm_stone, 0.0, -4.4, 18.2, 8.6, 4.2, 32.8, curve_segs, dark_steel, dark_steel)

    # Horizontal concrete floor slab spandrels wrapping the tower & curved bay
    floor_levels = [6.6, 11.8, 17.0, 22.2, 27.4, 32.6]
    for z in floor_levels:
        add_box(bm_stone, 0.0, 0.8, z, 23.4, 13.4, 0.85, concrete_hi, concrete_lo)
        add_cylinder(bm_stone, 0.0, -4.4, z, 8.95, 4.45, 0.72, curve_segs, concrete_hi, concrete_lo)

    # Curved glass illuminated office windows & vertical dark mullions across 5 upper stories
    win_cols = 6 if mobile else 9
    for fi in range(len(floor_levels) - 1):
        z_mid = (floor_levels[fi] + floor_levels[fi + 1]) * 0.5
        for ci in range(win_cols):
            t = (ci + 0.5) / win_cols
            ang = -math.pi * 0.88 + t * (math.pi * 0.76)  # wraps around -Y front curve
            wx = math.cos(ang) * 8.75
            wy = -4.4 + math.sin(ang) * 4.32
            lit_kind = (fi * 5 + ci * 3) % 7
            wcol = glass_warm if lit_kind in (0, 2) else glass_cyan if lit_kind in (1, 4) else glass_dark
            add_box(bm_glow, wx, wy, z_mid, 1.85 if mobile else 1.42, 0.25, 3.6, wcol, wcol, rot_z=ang + math.pi * 0.5)
            # Vertical structural mullion fin beside each bay
            if not mobile or ci % 2 == 0:
                mx = math.cos(ang + 0.09) * 8.92
                my = -4.4 + math.sin(ang + 0.09) * 4.42
                add_box(bm_stone, mx, my, z_mid, 0.26, 0.45, 4.4, dark_steel, dark_steel, rot_z=ang + math.pi * 0.5)

    # Flank window strips on left & right wings (so side camera angles look detailed too)
    for side in (-1.0, 1.0):
        for fi in range(len(floor_levels) - 1):
            z_mid = (floor_levels[fi] + floor_levels[fi + 1]) * 0.5
            for bi in range(2):
                wy = -2.2 + bi * 4.8
                wcol = glass_warm if (fi + bi + (1 if side > 0 else 0)) % 3 == 0 else glass_cyan
                add_box(bm_glow, side * 11.48, wy, z_mid, 0.18, 3.2, 3.2, wcol, wcol)

    # 4. Rooftop Iconic "NEO SHIBUYA" Neon Crown Frame (structural truss + coral/cyan neon bars)
    # Truss columns
    for sx in (-6.8, -2.2, 2.2, 6.8):
        add_box(bm_stone, sx, -4.6, 36.2, 0.42, 0.42, 5.2, dark_steel, dark_steel)
    # Dark header billboard backing
    add_box(bm_stone, 0.0, -4.75, 36.8, 15.2, 0.55, 3.4, dark_steel, concrete_lo)
    # Neon top & bottom border strips + stylized glowing rooftop bars
    add_box(bm_glow, 0.0, -5.1, 38.3, 15.4, 0.24, 0.32, neon_coral, neon_coral)
    add_box(bm_glow, 0.0, -5.1, 35.3, 15.4, 0.24, 0.32, neon_cyan, neon_cyan)
    for bx in (-5.6, -3.4, -1.2, 1.2, 3.4, 5.6):
        add_box(bm_glow, bx, -5.1, 36.8, 1.45, 0.22, 1.45, neon_coral if bx < 0 else neon_cyan, neon_coral if bx < 0 else neon_cyan)

    # 5. Ground-Floor Left Bay: Warm Japanese RAMEN Shopfront + Striped Awning + 4 Red Lanterns
    add_box(bm_stone, -6.4, -7.2, 3.3, 9.6, 2.2, 5.8, cedar_wood, dark_steel)
    add_box(bm_glow, -6.4, -8.35, 2.9, 8.2, 0.16, 3.9, ramen_amber, glass_warm)
    # Vertical wooden mullions on ramen window
    for mx in (-9.2, -6.4, -3.6):
        add_box(bm_stone, mx, -8.45, 2.9, 0.28, 0.26, 4.1, cedar_wood, dark_steel)
    # Angled striped shop awning
    stripe_n = 5 if mobile else 7
    for si in range(stripe_n):
        sx = -10.4 + (si + 0.5) * (8.4 / stripe_n)
        scol = awning_red if si % 2 == 0 else awning_cream
        add_box(bm_stone, sx, -9.15, 5.55, (8.4 / stripe_n) - 0.04, 1.85, 0.32, scol, scol)
    # 4 Glowing vermilion chochin paper lanterns hanging under ramen eaves!
    for li in range(4):
        lx = -9.4 + li * 2.0
        add_cylinder(bm_glow, lx, -9.35, 4.55, 0.36, 0.36, 0.88, 6 if mobile else 8, lantern_red, ramen_amber)
        add_box(bm_stone, lx, -9.35, 5.08, 0.24, 0.24, 0.18, dark_steel, dark_steel)

    # 6. Ground-Floor Right Bay: Neon Cyan/Magenta ARCADE Entrance
    add_box(bm_stone, 6.4, -7.2, 3.3, 9.6, 2.2, 5.8, dark_steel, concrete_lo)
    add_box(bm_glow, 6.4, -8.35, 2.9, 7.8, 0.16, 4.1, neon_cyan, glass_cyan)
    add_box(bm_glow, 6.4, -8.52, 5.3, 8.8, 0.22, 0.42, neon_violet, neon_violet)
    add_box(bm_glow, 6.4, -8.52, 0.9, 8.8, 0.22, 0.28, neon_cyan, neon_cyan)
    # Entrance canopy slab
    add_box(bm_stone, 6.4, -9.1, 5.7, 9.2, 1.9, 0.42, dark_steel, dark_steel)

    # 7. Protruding Vertical Tokyo Neon Sign Blades (Coral, Cyan, Violet) with brackets
    blades = [
        (-11.8, -5.8, 19.5, 0.55, 2.4, 13.5, neon_coral),
        (11.8, -5.2, 23.5, 0.55, 2.6, 15.0, neon_cyan),
        (-9.4, -7.6, 14.5, 0.48, 2.1, 9.2, neon_violet),
    ]
    for (bx, by, bz, sx, sy, sz, col) in blades:
        # Frame + glowing faces
        add_box(bm_stone, bx, by, bz, sx + 0.18, sy + 0.24, sz + 0.28, dark_steel, dark_steel)
        add_box(bm_glow, bx, by - 0.05, bz, sx + 0.28, sy - 0.15, sz - 0.35, col, col)
        # Brackets back to wall
        for bzo in (-sz * 0.32, sz * 0.32):
            add_box(bm_stone, bx * 0.94, by + 0.9, bz + bzo, 1.4, 0.28, 0.28, dark_steel, dark_steel)

    # 8. Urban Rooftop & Side AC Condenser Units
    ac_positions = [
        (-7.4, 4.2, 35.1, 2.4, 1.8, 1.6),
        (-4.6, 4.2, 35.1, 2.4, 1.8, 1.6),
        (11.9, 2.6, 11.2, 1.1, 1.9, 1.3),
        (11.9, 2.6, 16.4, 1.1, 1.9, 1.3),
    ]
    for (ax, ay, az, sx, sy, sz) in ac_positions:
        add_box(bm_stone, ax, ay, az, sx, sy, sz, ac_gray, dark_steel)

    # 9. Curved White Pedestrian Guardrail & Overhead Traffic Signal Arm along front curb
    rail_posts = 7 if mobile else 11
    for ri in range(rail_posts):
        t = (ri / (rail_posts - 1)) * 2.0 - 1.0
        rx = t * 11.2
        ry = -10.2 - (1.0 - t * t) * 1.1
        add_box(bm_stone, rx, ry, 0.65, 0.16, 0.16, 1.1, guard_white, ac_gray)
    # Continuous top guardrail bar segments
    for ri in range(rail_posts - 1):
        t0 = (ri / (rail_posts - 1)) * 2.0 - 1.0
        t1 = ((ri + 1) / (rail_posts - 1)) * 2.0 - 1.0
        x0, y0 = t0 * 11.2, -10.2 - (1.0 - t0 * t0) * 1.1
        x1, y1 = t1 * 11.2, -10.2 - (1.0 - t1 * t1) * 1.1
        seg_len = math.hypot(x1 - x0, y1 - y0)
        ang = math.atan2(y1 - y0, x1 - x0)
        add_box(bm_stone, (x0 + x1) * 0.5, (y0 + y1) * 0.5, 1.05, seg_len + 0.08, 0.12, 0.14, guard_white, guard_white, rot_z=ang)

    # Overhead Traffic Signal Pole & Arm on right corner
    add_cylinder(bm_stone, 11.4, -10.1, 4.4, 0.22, 0.22, 8.8, 6, dark_steel, dark_steel)
    add_box(bm_stone, 8.4, -10.1, 8.1, 6.2, 0.22, 0.24, dark_steel, dark_steel)
    add_box(bm_stone, 6.2, -10.25, 8.1, 1.9, 0.42, 0.72, dark_steel, dark_steel)
    add_box(bm_glow, 5.65, -10.48, 8.1, 0.36, 0.12, 0.36, neon_coral, neon_coral)
    add_box(bm_glow, 6.2, -10.48, 8.1, 0.36, 0.12, 0.36, ramen_amber, ramen_amber)
    add_box(bm_glow, 6.75, -10.48, 8.1, 0.36, 0.12, 0.36, neon_cyan, neon_cyan)

    mat_stone = make_mat("ShibuyaCorner_Stone_Mat", rough=0.82, emissive_strength=0.0)
    mat_glow = make_mat("ShibuyaCorner_Glow_Mat", rough=0.35, emissive_strength=1.15)
    finalize("ShibuyaCorner_Stone", bm_stone, mat_stone, root, "Stone")
    finalize("ShibuyaCorner_Windows", bm_glow, mat_glow, root, "Windows")

    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    draws = sum(1 for o in bpy.data.objects if o.type == "MESH")
    print(f"[PILOT] shibuya-corner-v21-{profile}: {draws} meshes, {tris} tris")

    if profile == "desktop":
        blend_path = BLEND_DIR / "shibuya-corner-v21.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
        print(f"  Saved master .blend -> {blend_path}")

    glb_path = GLB_DIR / f"shibuya-corner-v21-{profile}.glb"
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
    print(f"  Exported GLB -> {glb_path} ({glb_path.stat().st_size} bytes)")


def main():
    for profile in ("desktop", "mobile"):
        build_profile(profile)


if __name__ == "__main__":
    main()
