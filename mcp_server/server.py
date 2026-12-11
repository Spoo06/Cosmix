"""COSMIX MCP Server exposing controlled simulation and Blender 5.2 tools."""

from __future__ import annotations

from typing import Any, Literal

from mcp.server import MCPServer
from pydantic import ValidationError

from mcp_server.state_store import PlanetSessionStore, serialize_snapshot_summary
from sim.schemas import MoonBody, RingSystem


def create_cosmix_mcp_server(store: PlanetSessionStore | None = None) -> tuple[MCPServer, PlanetSessionStore]:
    """Build a configured MCPServer instance bound to a PlanetSessionStore."""
    session_store = store or PlanetSessionStore()
    server = MCPServer(
        name="cosmix-mcp",
        title="COSMIX Planetary Simulation & Blender MCP Server",
        description=(
            "Controlled MCP interface exposing COSMIX PlanetState, scientific simulation, "
            "and Blender 5.2 scene update/GLB export tools."
        ),
        version="0.1.0",
    )

    @server.tool(
        name="get_planet_state",
        description="Return the current canonical PlanetState configuration.",
    )
    def get_planet_state() -> dict[str, Any]:
        return {
            "status": "ok",
            "planet_state": session_store.get_state().model_dump(mode="json"),
        }

    @server.tool(
        name="simulate_planet",
        description=(
            "Run the deterministic Python scientific simulation engine on the current PlanetState "
            "and return physics metrics plus the 7-domain ConsequenceReport and ScientificConfidence."
        ),
    )
    def simulate_planet(time_myr: float | None = None) -> dict[str, Any]:
        try:
            snap = session_store.simulate(time_myr=time_myr)
            return {"status": "ok", **serialize_snapshot_summary(snap)}
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="update_planet_state",
        description=(
            "Merge validated partial updates onto the active PlanetState (e.g. orbit.semi_major_axis_au, "
            "rotation, physical, label, time_myr) and return the updated PlanetState."
        ),
    )
    def update_planet_state(patch: dict[str, Any]) -> dict[str, Any]:
        try:
            updated = session_store.patch_state(patch)
            return {"status": "ok", "planet_state": updated.model_dump(mode="json")}
        except (ValidationError, ValueError, TypeError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="add_moon",
        description="Add or update a natural satellite on the simulated Earth.",
    )
    def add_moon(
        moon_id: str,
        name: str,
        mass_lunar: float = 1.0,
        radius_km: float = 1737.4,
        semi_major_axis_km: float = 384400.0,
        eccentricity: float = 0.0549,
        inclination_deg: float = 5.145,
        color_hex: str = "#c9ccd1",
    ) -> dict[str, Any]:
        try:
            moon = MoonBody(
                id=moon_id,
                name=name,
                mass_lunar=mass_lunar,
                radius_km=radius_km,
                semi_major_axis_km=semi_major_axis_km,
                eccentricity=eccentricity,
                inclination_deg=inclination_deg,
                color_hex=color_hex,
            )
            updated = session_store.add_or_update_moon(moon)
            return {
                "status": "ok",
                "moon_count": len(updated.moons),
                "planet_state": updated.model_dump(mode="json"),
            }
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="remove_moon",
        description="Remove a specific moon by id/name, or remove all moons with remove_all=True.",
    )
    def remove_moon(moon_id: str | None = None, remove_all: bool = False) -> dict[str, Any]:
        try:
            updated, removed_count = session_store.remove_moon(moon_id=moon_id, remove_all=remove_all)
            return {
                "status": "ok",
                "removed_count": removed_count,
                "moon_count": len(updated.moons),
                "planet_state": updated.model_dump(mode="json"),
            }
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="update_axial_tilt",
        description="Set Earth's axial tilt (obliquity) in degrees [0, 180].",
    )
    def update_axial_tilt(axial_tilt_deg: float) -> dict[str, Any]:
        try:
            updated = session_store.update_axial_tilt(axial_tilt_deg)
            return {"status": "ok", "planet_state": updated.model_dump(mode="json")}
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="update_rotation",
        description="Set Earth's sidereal rotation period in hours and optional retrograde flag.",
    )
    def update_rotation(rotation_period_hours: float, retrograde: bool | None = None) -> dict[str, Any]:
        try:
            updated = session_store.update_rotation(rotation_period_hours, retrograde=retrograde)
            return {"status": "ok", "planet_state": updated.model_dump(mode="json")}
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="update_rings",
        description="Create, modify, or remove (enabled=False) planetary rings around Earth.",
    )
    def update_rings(
        enabled: bool = True,
        inner_radius_earth_radii: float = 1.45,
        outer_radius_earth_radii: float = 2.35,
        optical_depth: float = 0.45,
        composition: Literal["ice", "silicate", "mixed"] = "ice",
        inclination_deg: float = 0.0,
    ) -> dict[str, Any]:
        try:
            if not enabled:
                updated = session_store.update_rings(None)
            else:
                ring = RingSystem(
                    enabled=True,
                    inner_radius_earth_radii=inner_radius_earth_radii,
                    outer_radius_earth_radii=outer_radius_earth_radii,
                    optical_depth=optical_depth,
                    composition=composition,
                    inclination_deg=inclination_deg,
                )
                updated = session_store.update_rings(ring)
            return {"status": "ok", "planet_state": updated.model_dump(mode="json")}
        except (ValidationError, ValueError) as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="update_blender_scene",
        description=(
            "Synchronize the current PlanetState into Blender 5.2 (live socket when running, "
            "otherwise deterministic subprocess CLI) and return verified scene inventory."
        ),
    )
    def update_blender_scene(prefer_live_socket: bool = False) -> dict[str, Any]:
        try:
            return session_store.sync_blender(prefer_live_socket=prefer_live_socket)
        except Exception as exc:
            return {"status": "error", "error": str(exc)}

    @server.tool(
        name="export_planet_glb",
        description=(
            "Export the active PlanetState Blender scene to a GLB file inside assets/glb/. "
            "Only safe alphanumeric filenames are accepted."
        ),
    )
    def export_planet_glb(filename: str | None = None) -> dict[str, Any]:
        try:
            return session_store.sync_blender(filename=filename, prefer_live_socket=False)
        except Exception as exc:
            return {"status": "error", "error": str(exc)}

    return server, session_store


def main() -> None:
    server, _ = create_cosmix_mcp_server()
    server.run(transport="stdio")


if __name__ == "__main__":
    main()
