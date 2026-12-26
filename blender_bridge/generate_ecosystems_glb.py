"""Blender 5.2 script to generate lightweight, smooth-subdivided organic GLB models
for COSMIX ecosystems (wildlife & botanical trees) in frontend/public/models/.
"""

from __future__ import annotations

import math
from pathlib import Path

import bmesh
import bpy
import mathutils


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _make_material(name: str, color: tuple[float, float, float, float], roughness: float = 0.72) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def _join_and_export(objects: list[bpy.types.Object], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
    )


def _add_subdiv_ellipsoid(
    name: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    subdiv: int = 2,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_polar_bear(out_path: Path) -> None:
    _clear_scene()
    fur = _make_material("BearFur", (0.91, 0.90, 0.86, 1.0), roughness=0.88)
    dark = _make_material("BearNose", (0.08, 0.08, 0.09, 1.0), roughness=0.4)
    parts = [
        # Torso & hunched shoulder hump + haunches
        _add_subdiv_ellipsoid("Torso", (0, 0.72, 0), (0.38, 0.36, 0.76), mat=fur),
        _add_subdiv_ellipsoid("Shoulders", (0, 0.82, 0.38), (0.34, 0.34, 0.36), mat=fur),
        _add_subdiv_ellipsoid("Haunches", (0, 0.74, -0.45), (0.37, 0.36, 0.34), mat=fur),
        # Neck, head, tapered snout, ears, nose
        _add_subdiv_ellipsoid("Neck", (0, 0.86, 0.68), (0.22, 0.22, 0.26), (0.35, 0, 0), mat=fur),
        _add_subdiv_ellipsoid("Head", (0, 0.94, 0.92), (0.18, 0.17, 0.22), (0.15, 0, 0), mat=fur),
        _add_subdiv_ellipsoid("Snout", (0, 0.90, 1.12), (0.10, 0.09, 0.16), (0.12, 0, 0), mat=fur),
        _add_subdiv_ellipsoid("Nose", (0, 0.91, 1.26), (0.045, 0.038, 0.04), mat=dark, subdiv=1),
        _add_subdiv_ellipsoid("EarL", (-0.13, 1.08, 0.86), (0.045, 0.055, 0.03), mat=fur, subdiv=1),
        _add_subdiv_ellipsoid("EarR", (0.13, 1.08, 0.86), (0.045, 0.055, 0.03), mat=fur, subdiv=1),
        # 4 muscular legs + broad paws
        _add_subdiv_ellipsoid("LegFL", (-0.22, 0.38, 0.44), (0.12, 0.38, 0.13), mat=fur),
        _add_subdiv_ellipsoid("LegFR", (0.22, 0.38, 0.44), (0.12, 0.38, 0.13), mat=fur),
        _add_subdiv_ellipsoid("LegBL", (-0.23, 0.38, -0.46), (0.13, 0.38, 0.15), mat=fur),
        _add_subdiv_ellipsoid("LegBR", (0.23, 0.38, -0.46), (0.13, 0.38, 0.15), mat=fur),
        _add_subdiv_ellipsoid("PawFL", (-0.22, 0.06, 0.48), (0.12, 0.06, 0.15), mat=fur, subdiv=1),
        _add_subdiv_ellipsoid("PawFR", (0.22, 0.06, 0.48), (0.12, 0.06, 0.15), mat=fur, subdiv=1),
        _add_subdiv_ellipsoid("PawBL", (-0.23, 0.06, -0.42), (0.13, 0.06, 0.16), mat=fur, subdiv=1),
        _add_subdiv_ellipsoid("PawBR", (0.23, 0.06, -0.42), (0.13, 0.06, 0.16), mat=fur, subdiv=1),
    ]
    _join_and_export(parts, out_path)


def build_jaguar(out_path: Path) -> None:
    _clear_scene()
    coat = _make_material("JaguarCoat", (0.76, 0.52, 0.18, 1.0), roughness=0.76)
    belly = _make_material("JaguarBelly", (0.88, 0.80, 0.65, 1.0), roughness=0.8)
    dark = _make_material("JaguarNose", (0.09, 0.07, 0.06, 1.0), roughness=0.45)
    parts = [
        _add_subdiv_ellipsoid("Body", (0, 0.52, 0), (0.22, 0.23, 0.58), mat=coat),
        _add_subdiv_ellipsoid("Chest", (0, 0.50, 0.24), (0.19, 0.20, 0.28), mat=belly),
        _add_subdiv_ellipsoid("Head", (0, 0.64, 0.66), (0.15, 0.14, 0.17), (0.1, 0, 0), mat=coat),
        _add_subdiv_ellipsoid("Muzzle", (0, 0.60, 0.80), (0.085, 0.07, 0.10), mat=belly, subdiv=1),
        _add_subdiv_ellipsoid("Nose", (0, 0.62, 0.89), (0.03, 0.025, 0.025), mat=dark, subdiv=1),
        _add_subdiv_ellipsoid("EarL", (-0.11, 0.76, 0.62), (0.04, 0.05, 0.025), mat=coat, subdiv=1),
        _add_subdiv_ellipsoid("EarR", (0.11, 0.76, 0.62), (0.04, 0.05, 0.025), mat=coat, subdiv=1),
        _add_subdiv_ellipsoid("LegFL", (-0.13, 0.26, 0.36), (0.07, 0.27, 0.08), mat=coat),
        _add_subdiv_ellipsoid("LegFR", (0.13, 0.26, 0.36), (0.07, 0.27, 0.08), mat=coat),
        _add_subdiv_ellipsoid("LegBL", (-0.14, 0.27, -0.38), (0.08, 0.28, 0.10), mat=coat),
        _add_subdiv_ellipsoid("LegBR", (0.14, 0.27, -0.38), (0.08, 0.28, 0.10), mat=coat),
        _add_subdiv_ellipsoid("Tail", (0, 0.44, -0.78), (0.04, 0.04, 0.34), (-0.42, 0, 0), mat=coat, subdiv=1),
    ]
    _join_and_export(parts, out_path)


def build_sea_turtle(out_path: Path) -> None:
    _clear_scene()
    shell = _make_material("Carapace", (0.18, 0.29, 0.14, 1.0), roughness=0.45)
    skin = _make_material("TurtleSkin", (0.34, 0.46, 0.24, 1.0), roughness=0.58)
    parts = [
        _add_subdiv_ellipsoid("Shell", (0, 0.05, 0), (0.46, 0.18, 0.62), mat=shell),
        _add_subdiv_ellipsoid("Plastron", (0, -0.06, 0), (0.40, 0.08, 0.54), mat=skin),
        _add_subdiv_ellipsoid("Head", (0, 0.04, 0.72), (0.12, 0.10, 0.17), mat=skin),
        # Tapered hydrofoil flippers
        _add_subdiv_ellipsoid("FlipFL", (-0.54, 0.0, 0.28), (0.38, 0.03, 0.14), (0, -0.45, -0.08), mat=skin),
        _add_subdiv_ellipsoid("FlipFR", (0.54, 0.0, 0.28), (0.38, 0.03, 0.14), (0, 0.45, 0.08), mat=skin),
        _add_subdiv_ellipsoid("FlipBL", (-0.30, -0.02, -0.56), (0.18, 0.025, 0.11), (0, 0.6, 0), mat=skin, subdiv=1),
        _add_subdiv_ellipsoid("FlipBR", (0.30, -0.02, -0.56), (0.18, 0.025, 0.11), (0, -0.6, 0), mat=skin, subdiv=1),
    ]
    _join_and_export(parts, out_path)


def build_reef_fish(out_path: Path) -> None:
    _clear_scene()
    body = _make_material("FishBody", (0.95, 0.62, 0.14, 1.0), roughness=0.32)
    fin = _make_material("FishFin", (0.98, 0.82, 0.34, 1.0), roughness=0.45)
    parts = [
        _add_subdiv_ellipsoid("Body", (0, 0, 0), (0.11, 0.18, 0.42), mat=body),
        _add_subdiv_ellipsoid("Tail", (0, 0, -0.48), (0.02, 0.17, 0.16), mat=fin, subdiv=1),
        _add_subdiv_ellipsoid("Dorsal", (0, 0.20, -0.04), (0.015, 0.09, 0.20), (-0.25, 0, 0), mat=fin, subdiv=1),
        _add_subdiv_ellipsoid("PecL", (-0.12, -0.04, 0.10), (0.08, 0.02, 0.07), (0, 0.4, -0.3), mat=fin, subdiv=1),
        _add_subdiv_ellipsoid("PecR", (0.12, -0.04, 0.10), (0.08, 0.02, 0.07), (0, -0.4, 0.3), mat=fin, subdiv=1),
    ]
    _join_and_export(parts, out_path)


def build_tropical_tree(out_path: Path) -> None:
    _clear_scene()
    bark = _make_material("Bark", (0.28, 0.21, 0.15, 1.0), roughness=0.92)
    foliage = _make_material("Canopy", (0.16, 0.42, 0.17, 1.0), roughness=0.82)

    parts: list[bpy.types.Object] = []
    # Main trunk + 4 buttress branches
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.38, radius2=0.14, depth=3.2, location=(0, 1.6, 0))
    trunk = bpy.context.active_object
    trunk.data.materials.append(bark)
    parts.append(trunk)

    branches = [
        ((-0.55, 3.05, 0.25), (0.45, 0, 0.55)),
        ((0.60, 3.10, -0.20), (-0.35, 0, -0.60)),
        ((0.15, 3.15, 0.55), (0.55, 0, -0.15)),
        ((-0.20, 3.00, -0.58), (-0.58, 0, 0.20)),
    ]
    for idx, (pos, rot) in enumerate(branches):
        bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.09, depth=1.35, location=pos, rotation=rot)
        br = bpy.context.active_object
        br.data.materials.append(bark)
        parts.append(br)

        # Layered organic canopy crown clusters at branch tips
        cx, cy, cz = pos[0] * 1.65, pos[1] + 0.55, pos[2] * 1.65
        parts.append(_add_subdiv_ellipsoid(f"Crown{idx}", (cx, cy, cz), (1.05, 0.52, 1.05), mat=foliage, subdiv=2))

    parts.append(_add_subdiv_ellipsoid("CrownTop", (0, 3.95, 0), (1.35, 0.62, 1.35), mat=foliage, subdiv=2))
    _join_and_export(parts, out_path)


def build_alpine_pine(out_path: Path) -> None:
    _clear_scene()
    bark = _make_material("PineBark", (0.24, 0.18, 0.14, 1.0), roughness=0.92)
    needles = _make_material("PineNeedles", (0.11, 0.27, 0.16, 1.0), roughness=0.86)
    parts: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.16, radius2=0.04, depth=2.6, location=(0, 1.3, 0))
    trunk = bpy.context.active_object
    trunk.data.materials.append(bark)
    parts.append(trunk)

    tiers = [
        (1.05, 1.05, 0.95),
        (1.55, 0.85, 0.85),
        (2.00, 0.65, 0.78),
        (2.40, 0.45, 0.68),
        (2.74, 0.26, 0.55),
    ]
    for idx, (y, r, h) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=r, radius2=0.05, depth=h, location=(0, y, 0))
        cone = bpy.context.active_object
        cone.rotation_euler = (0, idx * 0.4, 0)
        cone.data.materials.append(needles)
        parts.append(cone)

    _join_and_export(parts, out_path)


def main() -> None:
    out_dir = Path(__file__).resolve().parent.parent / "frontend" / "public" / "models"
    build_polar_bear(out_dir / "polar_bear.glb")
    build_jaguar(out_dir / "jaguar.glb")
    build_sea_turtle(out_dir / "sea_turtle.glb")
    build_reef_fish(out_dir / "reef_fish.glb")
    build_tropical_tree(out_dir / "tropical_tree.glb")
    build_alpine_pine(out_dir / "alpine_pine.glb")
    print("EXPORTED_ECOSYSTEM_GLBS_OK")


if __name__ == "__main__":
    main()
