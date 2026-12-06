"""
Anime Coil Quality Overhaul — Shrine North Threshold PBR -> Stylized Kyoto Golden-Hour Harmonizer & Optimizer (Blender 5.2 LTS)
- Keeps exact 5 required node names: Pilot_JapaneseMaple, Pilot_ToriiGate, Pilot_StoneLantern,
  Pilot_ShrineSection, Pilot_FlagstoneStonework.
- Decimates heavy photogrammetry meshes (~36k -> ~11k tris) and merges child meshes by material
  inside each parent (77 meshes -> ~20 meshes, slashing ~57 draw calls!).
- Color-grades & stylizes embedded diffuse textures to sit seamlessly inside our warm golden-hour
  dusk-slate Kyoto anime courtyard palette (eliminating the jarring dark-photoreal PBR clash!).
"""

import bpy
import os
import numpy as np
from mathutils import Matrix

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_BLEND = os.path.join(ROOT_DIR, "assets", "pilot-v5", "shrine_pilot_v5.blend")
OUT_BLEND = os.path.join(ROOT_DIR, "assets", "pilot-v5", "shrine_pilot_v5_harmonized.blend")
OUT_GLB = os.path.join(ROOT_DIR, "public", "assets", "pilot-v5", "shrine-north-pilot.glb")
TEX_OUT_DIR = os.path.join(ROOT_DIR, "assets", "pilot-v5", "textures_harmonized")
os.makedirs(TEX_OUT_DIR, exist_ok=True)

TARGET_ROOTS = [
    "Pilot_JapaneseMaple",
    "Pilot_ToriiGate",
    "Pilot_StoneLantern",
    "Pilot_ShrineSection",
    "Pilot_FlagstoneStonework",
]


def find_pilot_root(base_name: str):
    for o in bpy.data.objects:
        if o.name == base_name or o.name.startswith(base_name + "."):
            return o
    return None


def resize_and_grade_image(img: bpy.types.Image, mat_name: str, is_color: bool, max_size=512):
    """Resize oversized textures to crisp 512px and harmonize diffuse colors into warm stylized dusk Kyoto palette."""
    if img is None or img.size[0] == 0:
        return img
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape((h, w, 4))

    # Box-downsample if larger than max_size
    while arr.shape[0] > max_size or arr.shape[1] > max_size:
        nh = max(1, arr.shape[0] // 2)
        nw = max(1, arr.shape[1] // 2)
        arr = arr[:nh * 2, :nw * 2, :].reshape(nh, 2, nw, 2, 4).mean(axis=(1, 3))

    if is_color:
        rgb = arr[:, :, :3].copy()
        # Mild painterly smoothing via soft luminance compression (reduces noisy photogrammetry grit!)
        luma = (rgb[:, :, 0] * 0.299 + rgb[:, :, 1] * 0.587 + rgb[:, :, 2] * 0.114)[:, :, None]

        if any(k in mat_name for k in ("Flagstone", "Ishigaki", "Granite", "MossyRock")):
            # Shift cold muddy wet-grey photogrammetry stone -> cohesive twilight indigo-basalt matching our courtyard!
            # Compress contrast slightly, tint toward dusk slate-indigo (#28293c) with subtle warm sunset bounce
            rgb = rgb * 0.58 + luma * 0.42
            # Lift very crushed blacks, tame overly bright moss/grey speckles
            rgb = np.power(np.clip(rgb, 0.02, 1.0), 0.92) * 0.84 + 0.05
            # Tint toward warm dusk indigo-slate (harmonizes seamlessly with courtyard flagstones!)
            tint = np.array([0.84, 0.80, 0.98], dtype=np.float32)[None, None, :]
            rgb = rgb * tint + np.array([0.045, 0.036, 0.068], dtype=np.float32)[None, None, :]
            # Preserve subtle warm moss tint where green dominates
            green_ex = np.clip(arr[:, :, 1] - np.maximum(arr[:, :, 0], arr[:, :, 2]), 0.0, 1.0)[:, :, None]
            rgb = rgb + green_ex * np.array([0.05, 0.14, 0.04], dtype=np.float32)[None, None, :]
        elif "ToriiVermilion" in mat_name:
            # Vibrant stylized Kyoto anime shrine vermilion lacquer!
            rgb = np.power(np.clip(rgb, 0.02, 1.0), 0.85)
            rgb[:, :, 0] = np.clip(rgb[:, :, 0] * 1.28 + 0.14, 0.0, 1.0)
            rgb[:, :, 1] = np.clip(rgb[:, :, 1] * 0.72 + 0.04, 0.0, 1.0)
            rgb[:, :, 2] = np.clip(rgb[:, :, 2] * 0.62 + 0.03, 0.0, 1.0)
        elif "ShrineCedar" in mat_name or "MapleBark" in mat_name:
            # Rich warm twilight cedar timber (never crushed black)
            rgb = np.power(np.clip(rgb, 0.02, 1.0), 0.88) * 0.92 + 0.04
            rgb *= np.array([1.12, 0.86, 0.78], dtype=np.float32)[None, None, :]
        elif "Kawara" in mat_name or "Kasagi" in mat_name:
            # Crisp dark Kyoto slate-indigo ceramic tile roof
            rgb = np.power(np.clip(rgb, 0.02, 1.0), 0.92) * 0.75 + 0.05
            rgb *= np.array([0.78, 0.82, 1.08], dtype=np.float32)[None, None, :]
        elif "Momiji" in mat_name:
            # Luminous sunset-crimson & amber Kyoto autumn maple canopy
            rgb = np.power(np.clip(rgb, 0.02, 1.0), 0.82)
            rgb[:, :, 0] = np.clip(rgb[:, :, 0] * 1.25 + 0.10, 0.0, 1.0)
            rgb[:, :, 1] = np.clip(rgb[:, :, 1] * 0.92 + 0.03, 0.0, 1.0)
            rgb[:, :, 2] = np.clip(rgb[:, :, 2] * 0.72, 0.0, 1.0)

        arr[:, :, :3] = np.clip(rgb, 0.0, 1.0)

    nh, nw, _ = arr.shape
    new_name = f"harm_{img.name[:40]}_{nw}"
    new_img = bpy.data.images.new(name=new_name, width=nw, height=nh, alpha=(not is_color or "Momiji" in mat_name))
    new_img.pixels.foreach_set(arr.astype(np.float32).ravel())
    ext = "png" if "Momiji" in mat_name else "jpg"
    out_path = os.path.join(TEX_OUT_DIR, f"{new_name.replace('.', '_')}.{ext}")
    new_img.filepath_raw = out_path
    new_img.file_format = 'PNG' if ext == "png" else 'JPEG'
    if ext == "jpg":
        bpy.context.scene.render.image_settings.quality = 82
    new_img.save()
    new_img.pack()
    return new_img


def harmonize_materials(pilot_objs):
    """Stylize and harmonize all materials used by the 5 pilot hierarchies."""
    mats = set()
    for o in pilot_objs:
        if o.type == 'MESH':
            for m in o.data.materials:
                if m:
                    mats.add(m)

    processed_imgs = {}
    for mat in mats:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue

        # Soften harsh normal maps & photoreal gloss so surfaces blend into stylized anime world!
        for n in nt.nodes:
            if n.type == 'NORMAL_MAP':
                n.inputs["Strength"].default_value = min(0.38, n.inputs["Strength"].default_value)
            elif n.type == 'TEX_IMAGE' and n.image:
                is_color = n.image.colorspace_settings.name == 'sRGB' or any(
                    l.to_socket.name in ("Base Color", "Emission Color")
                    for l in n.outputs["Color"].links
                )
                key = (n.image.name, mat.name if is_color else "noncolor")
                if key not in processed_imgs:
                    max_sz = 512 if is_color else 256
                    # Keep Momiji leaf alpha crisp at 512
                    processed_imgs[key] = resize_and_grade_image(n.image, mat.name, is_color, max_size=max_sz)
                n.image = processed_imgs[key]
                if not is_color:
                    n.image.colorspace_settings.name = 'Non-Color'

        # Remove roughness texture link on stone/wood for clean stylized matte-satin response (also saves VRAM/bandwidth!)
        rough_in = bsdf.inputs.get("Roughness")
        if rough_in:
            for link in list(rough_in.links):
                nt.links.remove(link)
            if "ToriiVermilion" in mat.name:
                rough_in.default_value = 0.52
            elif "Gold" in mat.name:
                rough_in.default_value = 0.35
            elif "Kawara" in mat.name or "Kasagi" in mat.name:
                rough_in.default_value = 0.58
            else:
                rough_in.default_value = 0.80

        # Add gentle twilight ambient self-bounce so stone never crushes dark without a PointLight!
        em_in = bsdf.inputs.get("Emission Strength")
        em_col = bsdf.inputs.get("Emission Color")
        if "Shoji" in mat.name or "LanternFire" in mat.name:
            if em_in:
                em_in.default_value = 1.65
            if em_col:
                em_col.default_value = (1.0, 0.72, 0.34, 1.0)
        elif "ToriiVermilion" in mat.name:
            if em_col:
                em_col.default_value = (0.55, 0.14, 0.08, 1.0)
            if em_in:
                em_in.default_value = 0.22
        elif "Flagstone" in mat.name or "Ishigaki" in mat.name or "Granite" in mat.name or "MossyRock" in mat.name:
            if em_col:
                em_col.default_value = (0.16, 0.14, 0.22, 1.0)
            if em_in:
                em_in.default_value = 0.26
        elif "ShrineCedar" in mat.name or "MapleBark" in mat.name:
            if em_col:
                em_col.default_value = (0.20, 0.11, 0.09, 1.0)
            if em_in:
                em_in.default_value = 0.18
        elif "Kawara" in mat.name or "Kasagi" in mat.name:
            if em_col:
                em_col.default_value = (0.12, 0.13, 0.22, 1.0)
            if em_in:
                em_in.default_value = 0.20


def decimate_mesh(obj: bpy.types.Object, ratio: float):
    if obj.type != 'MESH' or len(obj.data.polygons) < 80:
        return
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    mod = obj.modifiers.new("OptDecimate", 'DECIMATE')
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def merge_children_by_material(parent_empty: bpy.types.Object):
    """Bake parent-local transforms cleanly into mesh data, then merge child meshes by primary material."""
    children = [o for o in parent_empty.children if o.type == 'MESH']
    inv_parent = parent_empty.matrix_world.inverted()
    for ch in children:
        if ch.data.users > 1:
            ch.data = ch.data.copy()
        local_mat = inv_parent @ ch.matrix_world
        ch.data.transform(local_mat)
        ch.matrix_parent_inverse = Matrix.Identity(4)
        ch.matrix_basis = Matrix.Identity(4)
        ch.data.update()

    by_mat = {}
    for ch in children:
        mat_key = ch.data.materials[0].name if len(ch.data.materials) > 0 and ch.data.materials[0] else "__none__"
        by_mat.setdefault(mat_key, []).append(ch)

    merged_count = 0
    for mat_key, group in by_mat.items():
        if len(group) == 1:
            merged_count += 1
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in group:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
        group[0].name = f"{parent_empty.name}_{mat_key.replace('Mat_', '')}"
        group[0].matrix_parent_inverse = Matrix.Identity(4)
        group[0].matrix_basis = Matrix.Identity(4)
        merged_count += 1
    return merged_count


def main():
    print("=== Optimizing & Harmonizing Shrine North Pilot (v5) ===")
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)

    roots = []
    for base_name in TARGET_ROOTS:
        r = find_pilot_root(base_name)
        if not r:
            raise RuntimeError(f"Missing pilot root {base_name}")
        r.name = base_name
        roots.append(r)

    # Decimate heavy meshes before merging
    for r in roots:
        for ch in list(r.children_recursive):
            if ch.type != 'MESH':
                continue
            n = ch.name
            if "Maple_GnarledTrunk" in n:
                decimate_mesh(ch, 0.22)
            elif "Boulder" in n or "RootRock" in n:
                decimate_mesh(ch, 0.25)
            elif "PagodaPillar" in n:
                decimate_mesh(ch, 0.26)
            elif "PagodaArch" in n:
                decimate_mesh(ch, 0.26)
            elif "CedarWall" in n:
                decimate_mesh(ch, 0.30)
            elif "Lantern_CarvedStone" in n:
                decimate_mesh(ch, 0.32)
            elif "Torii_MainStructure" in n:
                decimate_mesh(ch, 0.65)
            elif "RidgeTile" in n:
                decimate_mesh(ch, 0.45)

    # Merge child meshes by material within each Pilot parent to slash draw calls!
    all_pilot_objs = []
    for r in roots:
        draws = merge_children_by_material(r)
        tris = sum(
            sum(max(1, len(p.vertices) - 2) for p in ch.data.polygons)
            for ch in r.children_recursive if ch.type == 'MESH'
        )
        print(f"  {r.name:26s} -> {draws:2d} meshes, {tris:5d} tris")
        all_pilot_objs.append(r)
        all_pilot_objs.extend(r.children_recursive)

    # Harmonize & resize textures into stylized warm golden-hour Kyoto palette
    harmonize_materials(all_pilot_objs)

    # Clean save & GLB export of ONLY the 5 pilot hierarchies
    bpy.ops.object.select_all(action='DESELECT')
    for o in all_pilot_objs:
        o.select_set(True)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_extras=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_yup=True,
    )
    size_mb = os.path.getsize(OUT_GLB) / (1024.0 * 1024.0)
    total_tris = sum(
        sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
        for o in all_pilot_objs if o.type == 'MESH'
    )
    total_meshes = sum(1 for o in all_pilot_objs if o.type == 'MESH')
    print(f"EXPORTED {os.path.relpath(OUT_GLB, ROOT_DIR)} -> {total_meshes} meshes, {total_tris} tris ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
