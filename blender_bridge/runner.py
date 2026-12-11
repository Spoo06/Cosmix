"""Host-side Python bridge to invoke Blender 5.2 (subprocess CLI or live socket)."""

from __future__ import annotations

import json
import os
import socket
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sim.schemas import PlanetState

DEFAULT_BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
REPO_ROOT = Path(__file__).resolve().parent.parent
SCENE_CLI_PATH = REPO_ROOT / "blender_bridge" / "scene_cli.py"
DEFAULT_GLB_DIR = REPO_ROOT / "assets" / "glb"


@dataclass(frozen=True)
class BlenderRunResult:
    """Structured result returned after executing Blender 5.2 scene generation."""

    status: str
    scene: dict[str, Any]
    export: dict[str, Any] | None
    returncode: int


def get_blender_executable() -> Path:
    """Resolve configured Blender 5.2 executable path."""
    exe = Path(os.environ.get("BLENDER_EXECUTABLE", DEFAULT_BLENDER_EXE))
    if not exe.exists():
        raise FileNotFoundError(f"Blender executable not found at: {exe}")
    return exe


def generate_planet_glb(
    state: PlanetState,
    output_glb: str | Path | None = None,
    output_blend: str | Path | None = None,
    timeout_seconds: int = 90,
) -> BlenderRunResult:
    """Execute Blender 5.2 headlessly to generate a planetary scene from PlanetState and export GLB."""
    blender_exe = get_blender_executable()
    glb_path = Path(output_glb) if output_glb else (DEFAULT_GLB_DIR / f"{state.planet_id}.glb")
    glb_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as tmp:
        tmp.write(state.model_dump_json(indent=2))
        state_json_path = Path(tmp.name)

    try:
        cmd = [
            str(blender_exe),
            "--background",
            "--factory-startup",
            "--python-exit-code",
            "1",
            "--python",
            str(SCENE_CLI_PATH),
            "--",
            "--state",
            str(state_json_path),
            "--export",
            str(glb_path),
        ]
        if output_blend is not None:
            cmd.extend(["--blend", str(output_blend)])

        proc = subprocess.run(
            cmd,
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
    finally:
        state_json_path.unlink(missing_ok=True)

    if proc.returncode != 0:
        raise RuntimeError(
            f"Blender CLI failed with code {proc.returncode}:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )

    marker = "COSMIX_BLENDER_RESULT:"
    parsed: dict[str, Any] | None = None
    for line in proc.stdout.splitlines():
        if line.startswith(marker):
            parsed = json.loads(line[len(marker) :])
            break

    if parsed is None:
        raise RuntimeError(
            f"Missing COSMIX_BLENDER_RESULT payload in Blender stdout:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )

    return BlenderRunResult(
        status=str(parsed.get("status", "unknown")),
        scene=dict(parsed.get("scene", {})),
        export=parsed.get("export"),
        returncode=proc.returncode,
    )


def send_live_planet_state(
    state: PlanetState,
    export_path: str | Path | None = None,
    host: str | None = None,
    port: int | None = None,
    timeout_seconds: float = 15.0,
) -> dict[str, Any]:
    """Send PlanetState to a running Blender 5.2 session with live_addon enabled."""
    target_host = host or os.environ.get("BLENDER_MCP_HOST", "127.0.0.1")
    target_port = port or int(os.environ.get("BLENDER_MCP_PORT", "9876"))
    payload: dict[str, Any] = {
        "command": "apply_state",
        "state": state.model_dump(mode="json"),
    }
    if export_path is not None:
        payload["export_path"] = str(export_path)

    message = (json.dumps(payload) + "\n").encode("utf-8")
    with socket.create_connection((target_host, target_port), timeout=timeout_seconds) as sock:
        sock.sendall(message)
        raw = b""
        while True:
            chunk = sock.recv(65536)
            if not chunk:
                break
            raw += chunk
            if b"\n" in raw:
                break
    return json.loads(raw.decode("utf-8").strip())
