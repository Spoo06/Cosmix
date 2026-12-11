"""Modular Blender 5.2 (bpy) planetary scene controller for COSMIX.

Runs inside Blender's bundled Python environment (zero third-party pip packages).
Consumes canonical PlanetState JSON dictionaries (matching sim/schemas.py) and
exposes modular scene manipulation functions for both headless CLI execution and
live main-thread timer execution.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import bpy
import mathutils

COLLECTION_NAME = "COSMIX_System"
AXIAL_FRAME_NAME = "COSMIX_AxialFrame"
EARTH_NAME = "COSMIX_Earth"
ATMO_NAME = "COSMIX_Atmosphere"
RINGS_NAME = "COSMIX_Rings"
SUN_NAME = "COSMIX_Sun"
HELIO_ARC_NAME = "COSMIX_HeliocentricArc"
MOON_PREFIX = "COSMIX_Moon_"
MOON_ORBIT_PREFIX = "COSMIX_MoonOrbit_"


def _ensure_collection() -> bpy.types.Collection:
    col = bpy.data.collections.get(COLLECTION_NAME)
    if col is None:
        col = bpy.data.collections.new(COLLECTION_NAME)
        bpy.context.scene.collection.children.link(col)
    return col


def _link_exclusively(obj: bpy.types.Object, col: bpy.types.Collection) -> None:
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)


def _remove_object_if_exists(name: str) -> bool:
    obj = bpy.data.objects.get(name)
    if obj is None:
        return False
    mesh_or_data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if mesh_or_data is not None and mesh_or_data.users == 0:
        if isinstance(mesh_or_data, bpy.types.Mesh):
            bpy.data.meshes.remove(mesh_or_data)
        elif isinstance(mesh_or_data, bpy.types.Curve):
            bpy.data.curves.remove(mesh_or_data)
        elif isinstance(mesh_or_data, bpy.types.Light):
            bpy.data.lights.remove(mesh_or_data)
    return True


def _ensure_material(name: str) -> tuple[bpy.types.Material, bpy.types.NodeTree]:
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat, mat.node_tree


def _clear_and_get_bsdf(nt: bpy.types.NodeTree) -> tuple[bpy.types.Node, bpy.types.Node]:
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return bsdf, out


def ensure_sun_light() -> bpy.types.Object:
    """Create or update directional sunlight matching COSMIX space lighting."""
    col = _ensure_collection()
    sun = bpy.data.objects.get(SUN_NAME)
    if sun is None:
        light_data = bpy.data.lights.new(name=SUN_NAME, type="SUN")
        sun = bpy.data.objects.new(name=SUN_NAME, object_data=light_data)
        _link_exclusively(sun, col)
    sun.data.energy = 4.5
    sun.data.color = (1.0, 0.97, 0.92)
    sun.data.angle = math.radians(0.53)
    sun.location = (12.0, 2.8, 9.0)
    direction = mathutils.Vector((0.0, 0.0, 0.0)) - sun.location
    sun.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return sun


def _ensure_axial_frame() -> bpy.types.Object:
    col = _ensure_collection()
    frame = bpy.data.objects.get(AXIAL_FRAME_NAME)
    if frame is None:
        frame = bpy.data.objects.new(AXIAL_FRAME_NAME, None)
        frame.empty_display_type = "SINGLE_ARROW"
        frame.empty_display_size = 1.6
        _link_exclusively(frame, col)
    return frame


def set_axial_tilt(axial_tilt_deg: float) -> bpy.types.Object:
    """Apply planetary obliquity (degrees) to the COSMIX axial parent frame."""
    frame = _ensure_axial_frame()
    frame.rotation_mode = "XYZ"
    frame.rotation_euler = (0.0, math.radians(-axial_tilt_deg), 0.0)
    return frame


def create_earth(state: dict[str, Any]) -> bpy.types.Object:
    """Create Earth and atmospheric shell if absent, then apply appearance & tilt."""
    col = _ensure_collection()
    frame = _ensure_axial_frame()

    earth = bpy.data.objects.get(EARTH_NAME)
    if earth is None:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1.0, location=(0.0, 0.0, 0.0))
        earth = bpy.context.active_object
        earth.name = EARTH_NAME
        bpy.ops.object.shade_smooth()
        _link_exclusively(earth, col)
    earth.parent = frame

    atmo = bpy.data.objects.get(ATMO_NAME)
    if atmo is None:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.035, location=(0.0, 0.0, 0.0))
        atmo = bpy.context.active_object
        atmo.name = ATMO_NAME
        bpy.ops.object.shade_smooth()
        _link_exclusively(atmo, col)
    atmo.parent = frame

    update_earth_appearance(state)
    return earth


def update_earth_appearance(state: dict[str, Any]) -> None:
    """Update Earth's scale, procedural continent/ocean shader, and atmosphere."""
    physical = state.get("physical", {})
    radius_scale = float(physical.get("radius_earth", 1.0))
    ocean_frac = float(physical.get("ocean_coverage_fraction", 0.71))
    albedo = float(physical.get("surface_albedo", 0.30))
    pressure_atm = float(physical.get("atmosphere_pressure_atm", 1.0))

    earth = bpy.data.objects.get(EARTH_NAME)
    if earth is not None:
        earth.scale = (radius_scale, radius_scale, radius_scale)
        mat, nt = _ensure_material("COSMIX_Earth_Mat")
        bsdf, _ = _clear_and_get_bsdf(nt)

        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 3.2
        noise.inputs["Detail"].default_value = 8.0
        noise.inputs["Roughness"].default_value = 0.58

        # Threshold noise roughly against ocean fraction to drive land/ocean split
        ramp_col = nt.nodes.new("ShaderNodeValToRGB")
        sea_threshold = max(0.05, min(0.95, 0.32 + ocean_frac * 0.35))
        e0 = ramp_col.color_ramp.elements[0]
        e0.position = max(0.0, sea_threshold - 0.04)
        e0.color = (0.03, 0.14, 0.34, 1.0)  # deep ocean
        e1 = ramp_col.color_ramp.elements[1]
        e1.position = min(1.0, sea_threshold + 0.04)
        land_tint = 0.22 + albedo * 0.45
        e1.color = (0.14 * land_tint + 0.12, 0.32, 0.16, 1.0)  # landmass

        ramp_rough = nt.nodes.new("ShaderNodeValToRGB")
        r0 = ramp_rough.color_ramp.elements[0]
        r0.position = max(0.0, sea_threshold - 0.03)
        r0.color = (0.16, 0.16, 0.16, 1.0)  # glossy ocean
        r1 = ramp_rough.color_ramp.elements[1]
        r1.position = min(1.0, sea_threshold + 0.03)
        r1.color = (0.88, 0.88, 0.88, 1.0)  # matte continents

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.18
        bump.inputs["Distance"].default_value = 0.02

        nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], ramp_col.inputs["Fac"])
        nt.links.new(noise.outputs["Fac"], ramp_rough.inputs["Fac"])
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(ramp_col.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(ramp_rough.outputs["Color"], bsdf.inputs["Roughness"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        if earth.data.materials:
            earth.data.materials[0] = mat
        else:
            earth.data.materials.append(mat)

    atmo = bpy.data.objects.get(ATMO_NAME)
    if atmo is not None:
        atmo_scale = radius_scale
        atmo.scale = (atmo_scale, atmo_scale, atmo_scale)
        atmo.hide_viewport = pressure_atm <= 0.01
        atmo.hide_render = pressure_atm <= 0.01
        mat_a, nt_a = _ensure_material("COSMIX_Atmosphere_Mat")
        bsdf_a, _ = _clear_and_get_bsdf(nt_a)
        bsdf_a.inputs["Base Color"].default_value = (0.20, 0.65, 1.0, 1.0)
        bsdf_a.inputs["Roughness"].default_value = 0.35
        bsdf_a.inputs["Emission Color"].default_value = (0.18, 0.62, 1.0, 1.0)
        bsdf_a.inputs["Emission Strength"].default_value = min(1.4, 0.35 + pressure_atm * 0.2)
        bsdf_a.inputs["Alpha"].default_value = min(0.42, 0.16 + pressure_atm * 0.06)
        if atmo.data.materials:
            atmo.data.materials[0] = mat_a
        else:
            atmo.data.materials.append(mat_a)


def set_earth_rotation(rotation_period_hours: float, retrograde: bool = False) -> None:
    """Configure Earth spin keyframes proportional to rotation rate and direction."""
    earth = bpy.data.objects.get(EARTH_NAME)
    if earth is None:
        return
    earth.rotation_mode = "XYZ"
    if earth.animation_data:
        earth.animation_data_clear()

    base_hours = 23.9345
    turns = max(0.1, min(8.0, base_hours / max(0.5, rotation_period_hours)))
    direction = -1.0 if retrograde else 1.0

    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 240

    earth.rotation_euler = (0.0, 0.0, 0.0)
    earth.keyframe_insert(data_path="rotation_euler", frame=1)
    earth.rotation_euler = (0.0, 0.0, direction * 2.0 * math.pi * turns)
    earth.keyframe_insert(data_path="rotation_euler", frame=240)


def _moon_visual_distance(semi_major_axis_km: float) -> float:
    return max(2.2, 1.75 + 1.4 * ((semi_major_axis_km / 384400.0) ** 0.45))


def _moon_visual_radius(radius_km: float) -> float:
    return max(0.10, min(0.48, 0.21 * (radius_km / 1737.4)))


def add_moon(moon: dict[str, Any], index: int = 0) -> bpy.types.Object:
    """Create or update a single natural satellite from a MoonBody dictionary."""
    col = _ensure_collection()
    moon_id = str(moon["id"])
    obj_name = f"{MOON_PREFIX}{moon_id}"

    r_orbit = _moon_visual_distance(float(moon.get("semi_major_axis_km", 384400.0)))
    r_moon = _moon_visual_radius(float(moon.get("radius_km", 1737.4)))
    inc_rad = math.radians(float(moon.get("inclination_deg", 5.145)))
    angle = -0.58 + index * 2.1

    x = r_orbit * math.cos(angle)
    y = r_orbit * math.sin(angle) * math.cos(inc_rad)
    z = r_orbit * math.sin(angle) * math.sin(inc_rad)

    moon_obj = bpy.data.objects.get(obj_name)
    if moon_obj is None:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=18, radius=1.0, location=(x, y, z))
        moon_obj = bpy.context.active_object
        moon_obj.name = obj_name
        bpy.ops.object.shade_smooth()
        _link_exclusively(moon_obj, col)
    else:
        moon_obj.location = (x, y, z)

    moon_obj.scale = (r_moon, r_moon, r_moon)

    mat, nt = _ensure_material(f"COSMIX_Moon_Mat_{moon_id}")
    bsdf, _ = _clear_and_get_bsdf(nt)
    hex_col = str(moon.get("color_hex", "#c9ccd1")).lstrip("#")
    rgb = tuple(int(hex_col[i : i + 2], 16) / 255.0 for i in (0, 2, 4)) if len(hex_col) == 6 else (0.78, 0.79, 0.82)
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.92
    if moon_obj.data.materials:
        moon_obj.data.materials[0] = mat
    else:
        moon_obj.data.materials.append(mat)

    return moon_obj


def remove_moon(moon_id: str) -> bool:
    """Remove a moon object and its orbital path by MoonBody id."""
    removed_body = _remove_object_if_exists(f"{MOON_PREFIX}{moon_id}")
    removed_orbit = _remove_object_if_exists(f"{MOON_ORBIT_PREFIX}{moon_id}")
    return removed_body or removed_orbit


def clear_moons() -> int:
    """Remove all COSMIX moon objects and their orbital paths."""
    targets = [
        obj.name
        for obj in bpy.data.objects
        if obj.name.startswith(MOON_PREFIX) or obj.name.startswith(MOON_ORBIT_PREFIX)
    ]
    for name in targets:
        _remove_object_if_exists(name)
    return len(targets)


def update_moons(moons: list[dict[str, Any]]) -> list[bpy.types.Object]:
    """Synchronize scene moons strictly to PlanetState.moons."""
    desired_ids = {str(m["id"]) for m in moons}
    for obj in list(bpy.data.objects):
        if obj.name.startswith(MOON_PREFIX):
            mid = obj.name[len(MOON_PREFIX) :]
            if mid not in desired_ids:
                remove_moon(mid)

    return [add_moon(moon, idx) for idx, moon in enumerate(moons)]


def create_planetary_rings(rings: dict[str, Any]) -> bpy.types.Object:
    """Create or update a planetary ring annulus inside the tilted Earth frame."""
    col = _ensure_collection()
    frame = _ensure_axial_frame()
    _remove_object_if_exists(RINGS_NAME)

    inner_r = float(rings.get("inner_radius_earth_radii", 1.45))
    outer_r = float(rings.get("outer_radius_earth_radii", 2.35))
    optical_depth = float(rings.get("optical_depth", 0.45))
    inclination_deg = float(rings.get("inclination_deg", 0.0))
    composition = str(rings.get("composition", "ice"))

    segments = 96
    verts: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    for i in range(segments):
        theta = (2.0 * math.pi * i) / segments
        ct, st = math.cos(theta), math.sin(theta)
        verts.append((inner_r * ct, inner_r * st, 0.0))
        verts.append((outer_r * ct, outer_r * st, 0.0))

    for i in range(segments):
        nxt = (i + 1) % segments
        a, b = 2 * i, 2 * i + 1
        c, d = 2 * nxt + 1, 2 * nxt
        faces.append((a, b, c, d))

    mesh = bpy.data.meshes.new(RINGS_NAME)
    mesh.from_pydata(verts, [], faces)
    mesh.update()

    ring_obj = bpy.data.objects.new(RINGS_NAME, mesh)
    _link_exclusively(ring_obj, col)
    ring_obj.parent = frame
    ring_obj.rotation_euler = (math.radians(inclination_deg), 0.0, 0.0)

    mat, nt = _ensure_material("COSMIX_Rings_Mat")
    bsdf, _ = _clear_and_get_bsdf(nt)
    comp_colors = {
        "ice": (0.82, 0.90, 0.98, 1.0),
        "silicate": (0.64, 0.56, 0.46, 1.0),
        "mixed": (0.74, 0.78, 0.80, 1.0),
    }
    bsdf.inputs["Base Color"].default_value = comp_colors.get(composition, comp_colors["ice"])
    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Alpha"].default_value = max(0.2, min(0.88, 0.25 + optical_depth * 0.42))
    ring_obj.data.materials.append(mat)
    return ring_obj


def remove_planetary_rings() -> bool:
    """Remove planetary rings if present."""
    return _remove_object_if_exists(RINGS_NAME)


def _create_orbit_curve(
    name: str,
    radius: float,
    eccentricity: float,
    inclination_deg: float,
    color_rgba: tuple[float, float, float, float],
    arc_only: bool = False,
) -> bpy.types.Object:
    col = _ensure_collection()
    _remove_object_if_exists(name)

    curve = bpy.data.curves.new(name=name, type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.008
    curve.bevel_resolution = 2

    spline = curve.splines.new("POLY")
    steps = 96
    inc_rad = math.radians(inclination_deg)

    if arc_only:
        angles = [(-0.45 + 0.90 * (i / steps)) for i in range(steps + 1)]
        spline.points.add(len(angles) - 1)
        for i, ang in enumerate(angles):
            x = radius * math.sin(ang)
            y = radius * (math.cos(ang) - 1.0)
            spline.points[i].co = (x, y, 0.0, 1.0)
    else:
        spline.use_cyclic_u = True
        spline.points.add(steps - 1)
        for i in range(steps):
            t = (2.0 * math.pi * i) / steps
            r = (radius * (1.0 - eccentricity * eccentricity)) / (1.0 + eccentricity * math.cos(t))
            x = r * math.cos(t)
            y = r * math.sin(t) * math.cos(inc_rad)
            z = r * math.sin(t) * math.sin(inc_rad)
            spline.points[i].co = (x, y, z, 1.0)

    obj = bpy.data.objects.new(name, curve)
    _link_exclusively(obj, col)

    mat, nt = _ensure_material(f"{name}_Mat")
    bsdf, _ = _clear_and_get_bsdf(nt)
    bsdf.inputs["Base Color"].default_value = color_rgba
    bsdf.inputs["Emission Color"].default_value = color_rgba
    bsdf.inputs["Emission Strength"].default_value = 0.8
    obj.data.materials.append(mat)
    return obj


def update_orbital_paths(state: dict[str, Any]) -> list[str]:
    """Rebuild subtle orbital path curves for Earth reference arc and active moons."""
    for obj in list(bpy.data.objects):
        if obj.name.startswith(MOON_ORBIT_PREFIX) or obj.name == HELIO_ARC_NAME:
            _remove_object_if_exists(obj.name)

    created: list[str] = []
    # Subtle heliocentric orbital arc scaled by semi_major_axis_au
    au = float(state.get("orbit", {}).get("semi_major_axis_au", 1.0))
    _create_orbit_curve(
        HELIO_ARC_NAME,
        radius=12.0 * au,
        eccentricity=0.0,
        inclination_deg=0.0,
        color_rgba=(0.13, 0.83, 0.93, 1.0),
        arc_only=True,
    )
    created.append(HELIO_ARC_NAME)

    for moon in state.get("moons", []):
        mid = str(moon["id"])
        orb_name = f"{MOON_ORBIT_PREFIX}{mid}"
        _create_orbit_curve(
            orb_name,
            radius=_moon_visual_distance(float(moon.get("semi_major_axis_km", 384400.0))),
            eccentricity=float(moon.get("eccentricity", 0.0549)),
            inclination_deg=float(moon.get("inclination_deg", 5.145)),
            color_rgba=(0.22, 0.74, 0.97, 1.0),
            arc_only=False,
        )
        created.append(orb_name)

    return created


def apply_planet_state(state: dict[str, Any]) -> dict[str, Any]:
    """Synchronize the entire Blender 5.2 planetary scene to a canonical PlanetState dict."""
    ensure_sun_light()
    create_earth(state)

    rotation = state.get("rotation", {})
    set_axial_tilt(float(rotation.get("axial_tilt_deg", 23.439)))
    set_earth_rotation(
        float(rotation.get("rotation_period_hours", 23.9345)),
        bool(rotation.get("retrograde", False)),
    )

    moons = state.get("moons", [])
    update_moons(moons)

    rings = state.get("rings")
    if rings and rings.get("enabled", True):
        create_planetary_rings(rings)
    else:
        remove_planetary_rings()

    update_orbital_paths(state)
    return inspect_scene()


def inspect_scene() -> dict[str, Any]:
    """Return structured verification snapshot of current Blender scene objects."""
    earth = bpy.data.objects.get(EARTH_NAME)
    atmo = bpy.data.objects.get(ATMO_NAME)
    frame = bpy.data.objects.get(AXIAL_FRAME_NAME)
    rings = bpy.data.objects.get(RINGS_NAME)
    moons = sorted(obj.name for obj in bpy.data.objects if obj.name.startswith(MOON_PREFIX))
    moon_orbits = sorted(obj.name for obj in bpy.data.objects if obj.name.startswith(MOON_ORBIT_PREFIX))
    helio_arc = bpy.data.objects.get(HELIO_ARC_NAME) is not None

    tilt_deg = math.degrees(-frame.rotation_euler.y) if frame is not None else None
    return {
        "earth_exists": earth is not None,
        "atmosphere_exists": atmo is not None,
        "axial_tilt_deg": round(tilt_deg, 4) if tilt_deg is not None else None,
        "moons": moons,
        "moon_count": len(moons),
        "moon_orbits": moon_orbits,
        "moon_orbit_count": len(moon_orbits),
        "heliocentric_arc_exists": helio_arc,
        "rings_exist": rings is not None,
        "total_cosmix_objects": len(bpy.data.collections.get(COLLECTION_NAME).objects)
        if bpy.data.collections.get(COLLECTION_NAME)
        else 0,
    }


def export_scene_glb(output_path: str | Path) -> dict[str, Any]:
    """Export current COSMIX scene to binary GLB and return path and byte size."""
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        export_apply=True,
        export_materials="EXPORT",
    )
    size = out.stat().st_size if out.exists() else 0
    return {
        "glb_path": str(out),
        "exists": out.exists(),
        "size_bytes": size,
    }
