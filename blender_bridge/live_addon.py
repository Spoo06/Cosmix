"""Lightweight Blender 5.2 live socket addon executing scene updates on main thread.

Run inside an interactive Blender session to receive real-time PlanetState JSON
commands over localhost TCP (default 127.0.0.1:9876), queued safely onto
bpy.app.timers so bpy is never mutated from background threads.
"""

from __future__ import annotations

import json
import os
import queue
import socket
import sys
import threading
from pathlib import Path
from typing import Any

bl_info = {
    "name": "COSMIX Live Planetary Bridge",
    "author": "COSMIX",
    "version": (0, 1, 0),
    "blender": (5, 2, 0),
    "location": "Background Socket Server",
    "description": "Synchronizes COSMIX PlanetState JSON into the active Blender scene",
    "category": "System",
}

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import bpy  # noqa: E402
from blender_bridge.scene_controller import (  # noqa: E402
    apply_planet_state,
    export_scene_glb,
    inspect_scene,
)

_COMMAND_QUEUE: queue.Queue[tuple[dict[str, Any], queue.Queue[dict[str, Any]]]] = queue.Queue()
_STOP_EVENT = threading.Event()
_SERVER_THREAD: threading.Thread | None = None
_SERVER_SOCKET: socket.socket | None = None


def _handle_command_main_thread(payload: dict[str, Any]) -> dict[str, Any]:
    cmd = payload.get("command", "apply_state")
    if cmd == "apply_state":
        state = payload.get("state", {})
        scene_info = apply_planet_state(state)
        export_path = payload.get("export_path")
        export_info = export_scene_glb(export_path) if export_path else None
        return {"status": "ok", "scene": scene_info, "export": export_info}
    if cmd == "inspect":
        return {"status": "ok", "scene": inspect_scene()}
    if cmd == "export_glb":
        export_path = payload.get("export_path")
        if not export_path:
            return {"status": "error", "error": "export_path is required"}
        return {"status": "ok", "export": export_scene_glb(export_path)}
    return {"status": "error", "error": f"Unknown command: {cmd}"}


def _process_queue_timer() -> float | None:
    if _STOP_EVENT.is_set():
        return None
    while not _COMMAND_QUEUE.empty():
        payload, reply_q = _COMMAND_QUEUE.get_nowait()
        try:
            res = _handle_command_main_thread(payload)
        except Exception as exc:  # pragma: no cover - runtime safety inside Blender
            res = {"status": "error", "error": str(exc)}
        reply_q.put(res)
    return 0.05


def _socket_worker(host: str, port: int) -> None:
    global _SERVER_SOCKET
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(4)
    srv.settimeout(0.5)
    _SERVER_SOCKET = srv

    while not _STOP_EVENT.is_set():
        try:
            conn, _ = srv.accept()
        except TimeoutError:
            continue
        except OSError:
            break

        with conn:
            raw = b""
            while not _STOP_EVENT.is_set():
                chunk = conn.recv(65536)
                if not chunk:
                    break
                raw += chunk
                if b"\n" in raw:
                    break
            line = raw.decode("utf-8", errors="replace").strip()
            if not line:
                continue
            try:
                payload = json.loads(line)
            except json.JSONDecodeError as exc:
                conn.sendall((json.dumps({"status": "error", "error": str(exc)}) + "\n").encode("utf-8"))
                continue

            reply_q: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=1)
            _COMMAND_QUEUE.put((payload, reply_q))
            try:
                result = reply_q.get(timeout=30.0)
            except queue.Empty:
                result = {"status": "error", "error": "Blender main-thread execution timed out"}
            conn.sendall((json.dumps(result) + "\n").encode("utf-8"))

    srv.close()


def register() -> None:
    global _SERVER_THREAD
    _STOP_EVENT.clear()
    host = os.environ.get("BLENDER_MCP_HOST", "127.0.0.1")
    port = int(os.environ.get("BLENDER_MCP_PORT", "9876"))
    if not bpy.app.timers.is_registered(_process_queue_timer):
        bpy.app.timers.register(_process_queue_timer, persistent=True)
    if _SERVER_THREAD is None or not _SERVER_THREAD.is_alive():
        _SERVER_THREAD = threading.Thread(target=_socket_worker, args=(host, port), daemon=True)
        _SERVER_THREAD.start()


def unregister() -> None:
    _STOP_EVENT.set()
    if _SERVER_SOCKET is not None:
        try:
            _SERVER_SOCKET.close()
        except OSError:
            pass
    if bpy.app.timers.is_registered(_process_queue_timer):
        bpy.app.timers.unregister(_process_queue_timer)


if __name__ == "__main__":
    register()
