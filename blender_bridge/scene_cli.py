"""Headless Blender 5.2 CLI entrypoint invoked via subprocess."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Ensure repository root is importable inside Blender's bundled Python
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import bpy  # noqa: E402
from blender_bridge.scene_controller import (  # noqa: E402
    apply_planet_state,
    export_scene_glb,
    inspect_scene,
)


def _clear_default_startup_objects() -> None:
    """Remove Blender factory Cube/Light/Camera so exported GLB contains only COSMIX."""
    for name in ("Cube", "Light", "Camera"):
        obj = bpy.data.objects.get(name)
        if obj is not None:
            bpy.data.objects.remove(obj, do_unlink=True)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="COSMIX Blender 5.2 Scene CLI")
    parser.add_argument("--state", required=True, help="Path to PlanetState JSON file")
    parser.add_argument("--export", required=False, help="Optional output .glb path")
    parser.add_argument("--blend", required=False, help="Optional output .blend path")
    args = parser.parse_args(argv)

    _clear_default_startup_objects()

    state_data = json.loads(Path(args.state).read_text(encoding="utf-8"))
    summary = apply_planet_state(state_data)

    export_info = export_scene_glb(args.export) if args.export else None
    if args.blend:
        blend_path = Path(args.blend)
        blend_path.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    result = {
        "status": "ok",
        "scene": inspect_scene() if not summary else summary,
        "export": export_info,
    }
    print("COSMIX_BLENDER_RESULT:" + json.dumps(result))
    return 0


if __name__ == "__main__":
    raw_argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    raise SystemExit(main(raw_argv))
