"""Validated in-memory planetary state store and safe asset-path helpers for COSMIX MCP."""

from __future__ import annotations

import math
import re
import threading
from pathlib import Path
from typing import Any

from blender_bridge.runner import DEFAULT_GLB_DIR, generate_planet_glb, send_live_planet_state
from sim.engine import SimulationSnapshot, simulate_planet
from sim.schemas import (
    ConsequenceReport,
    ExperimentPreset,
    MoonBody,
    PlanetState,
    RingSystem,
)

SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")


def sanitize_glb_path(filename: str | None, fallback_id: str) -> Path:
    """Restrict GLB exports strictly to assets/glb/<safe_name>.glb (no traversal)."""
    raw = (filename or fallback_id).strip()
    if raw.lower().endswith(".glb"):
        raw = raw[:-4]
    if not SAFE_FILENAME_RE.match(raw):
        raise ValueError(
            "Invalid export filename. Use 1-64 alphanumeric, underscore, or hyphen characters without paths."
        )
    DEFAULT_GLB_DIR.mkdir(parents=True, exist_ok=True)
    target = (DEFAULT_GLB_DIR / f"{raw}.glb").resolve()
    if target.parent != DEFAULT_GLB_DIR.resolve():
        raise ValueError("Export path escaped allowed assets/glb directory.")
    return target


class PlanetSessionStore:
    """Thread-safe session state preserving PlanetState across experiment steps."""

    def __init__(self, initial_state: PlanetState | None = None) -> None:
        self._lock = threading.Lock()
        self._state: PlanetState = initial_state or PlanetState()
        self._last_snapshot: SimulationSnapshot | None = None

    def get_state(self) -> PlanetState:
        with self._lock:
            return self._state.model_copy(deep=True)

    def reset(self) -> PlanetState:
        with self._lock:
            self._state = PlanetState()
            self._last_snapshot = None
            return self._state.model_copy(deep=True)

    def set_state(self, new_state: PlanetState) -> PlanetState:
        with self._lock:
            self._state = new_state
            self._last_snapshot = None
            return self._state.model_copy(deep=True)

    def patch_state(self, patch: dict[str, Any]) -> PlanetState:
        """Merge a partial dictionary onto current PlanetState and validate via Pydantic."""
        with self._lock:
            merged = self._state.model_dump(mode="python")
            for key, value in patch.items():
                if key in ("physical", "orbit", "rotation") and isinstance(value, dict) and isinstance(merged.get(key), dict):
                    merged[key].update(value)
                else:
                    merged[key] = value
            validated = PlanetState.model_validate(merged)
            self._state = validated
            self._last_snapshot = None
            return validated.model_copy(deep=True)

    def add_or_update_moon(self, moon: MoonBody) -> PlanetState:
        with self._lock:
            moons = [m for m in self._state.moons if m.id != moon.id]
            moons.append(moon)
            tags = [t for t in self._state.experiment_tags if t not in (ExperimentPreset.BASELINE, ExperimentPreset.NO_MOON)]
            if len(moons) > 1 and ExperimentPreset.MULTI_MOON not in tags:
                tags.append(ExperimentPreset.MULTI_MOON)
            updated = self._state.model_copy(update={"moons": moons, "experiment_tags": tags or [ExperimentPreset.CUSTOM]})
            self._state = PlanetState.model_validate(updated.model_dump(mode="python"))
            self._last_snapshot = None
            return self._state.model_copy(deep=True)

    def remove_moon(self, moon_id: str | None = None, remove_all: bool = False) -> tuple[PlanetState, int]:
        with self._lock:
            before = len(self._state.moons)
            if remove_all or (moon_id is not None and moon_id.strip().lower() == "all"):
                remaining: list[MoonBody] = []
            elif moon_id:
                target = moon_id.strip().lower()
                remaining = [m for m in self._state.moons if m.id.lower() != target and m.name.lower() != target]
            else:
                raise ValueError("Provide moon_id or set remove_all=True.")

            removed_count = before - len(remaining)
            tags = [t for t in self._state.experiment_tags if t != ExperimentPreset.BASELINE]
            if len(remaining) == 0 and ExperimentPreset.NO_MOON not in tags:
                tags.append(ExperimentPreset.NO_MOON)
            updated = self._state.model_copy(
                update={"moons": remaining, "experiment_tags": tags or [ExperimentPreset.CUSTOM]}
            )
            self._state = PlanetState.model_validate(updated.model_dump(mode="python"))
            self._last_snapshot = None
            return self._state.model_copy(deep=True), removed_count

    def update_axial_tilt(self, axial_tilt_deg: float) -> PlanetState:
        return self.patch_state(
            {
                "rotation": {"axial_tilt_deg": axial_tilt_deg},
                "experiment_tags": self._tags_with(ExperimentPreset.CUSTOM_AXIAL_TILT),
            }
        )

    def update_rotation(self, rotation_period_hours: float, retrograde: bool | None = None) -> PlanetState:
        rot_patch: dict[str, Any] = {"rotation_period_hours": rotation_period_hours}
        if retrograde is not None:
            rot_patch["retrograde"] = retrograde
        return self.patch_state(
            {
                "rotation": rot_patch,
                "experiment_tags": self._tags_with(ExperimentPreset.CUSTOM_ROTATION),
            }
        )

    def update_rings(self, rings: RingSystem | None) -> PlanetState:
        tags = [t for t in self._state.experiment_tags if t != ExperimentPreset.BASELINE]
        if rings is not None and rings.enabled:
            if ExperimentPreset.PLANETARY_RINGS not in tags:
                tags.append(ExperimentPreset.PLANETARY_RINGS)
        else:
            tags = [t for t in tags if t != ExperimentPreset.PLANETARY_RINGS]
        return self.patch_state(
            {
                "rings": rings.model_dump(mode="python") if rings is not None else None,
                "experiment_tags": tags or [ExperimentPreset.BASELINE],
            }
        )

    def _tags_with(self, preset: ExperimentPreset) -> list[str]:
        with self._lock:
            tags = [t.value for t in self._state.experiment_tags if t != ExperimentPreset.BASELINE]
            if preset.value not in tags:
                tags.append(preset.value)
            return tags

    def simulate(self, time_myr: float | None = None) -> SimulationSnapshot:
        if time_myr is not None:
            self.patch_state({"time_myr": time_myr})
        state = self.get_state()
        snapshot = simulate_planet(state)
        with self._lock:
            self._last_snapshot = snapshot
        return snapshot

    def sync_blender(
        self,
        filename: str | None = None,
        prefer_live_socket: bool = False,
    ) -> dict[str, Any]:
        state = self.get_state()
        glb_path = sanitize_glb_path(filename, state.planet_id)

        if prefer_live_socket:
            try:
                live_res = send_live_planet_state(state, export_path=glb_path, timeout_seconds=3.0)
                if live_res.get("status") == "ok":
                    return {
                        "transport": "blender_live_socket",
                        "status": "ok",
                        "scene": live_res.get("scene", {}),
                        "export": live_res.get("export"),
                    }
            except OSError:
                pass  # Fall back cleanly to subprocess runner when Blender GUI is not listening

        res = generate_planet_glb(state, output_glb=glb_path)
        return {
            "transport": "blender_subprocess_cli",
            "status": res.status,
            "scene": res.scene,
            "export": res.export,
        }


def serialize_snapshot_summary(snapshot: SimulationSnapshot) -> dict[str, Any]:
    """Return compact JSON-serializable physics metrics + validated ConsequenceReport."""
    report: ConsequenceReport = snapshot.report
    return {
        "planet_state": snapshot.planet_state.model_dump(mode="json"),
        "physics_summary": {
            "orbital_period_days": round(snapshot.orbital.orbital_period_days, 3),
            "mean_orbital_velocity_km_s": round(snapshot.orbital.mean_orbital_velocity_m_s / 1000.0, 3),
            "orbit_stability_status": snapshot.orbital.orbit_stability_status,
            "surface_gravity_m_s2": round(snapshot.gravity_tides.surface_gravity_m_s2, 3),
            "relative_tidal_to_baseline": round(snapshot.gravity_tides.relative_tidal_to_baseline, 4),
            "lunar_tidal_fraction": round(snapshot.gravity_tides.lunar_tidal_fraction, 4),
            "solar_day_hours": round(snapshot.rotation.solar_day_hours, 3)
            if snapshot.rotation.solar_day_hours is not None
            else None,
            "coriolis_45deg_s_inv": snapshot.rotation.coriolis_by_latitude_s_inv[45],
            "polar_circle_latitude_deg": round(snapshot.axial_tilt.polar_circle_latitude_deg, 2),
            "solar_flux_w_m2": round(snapshot.energy_climate.orbit_avg_flux_w_m2, 2),
            "equilibrium_temp_k": round(snapshot.energy_climate.equilibrium_temp_k, 2),
            "estimated_surface_temp_k": round(snapshot.energy_climate.estimated_surface_temp_k, 2),
            "estimated_surface_temp_c": round(snapshot.energy_climate.estimated_surface_temp_c, 2),
            "climate_regime": snapshot.energy_climate.climate_regime,
            "ice_tendency": snapshot.energy_climate.ice_tendency,
            "effective_obliquity_deg": round(snapshot.axial_tilt.effective_obliquity_deg, 2),
            "tropic_latitude_deg": round(snapshot.axial_tilt.tropic_latitude_deg, 2),
            "equator_annual_fraction": round(snapshot.axial_tilt.equator_annual_fraction, 4),
            "midlat_45_annual_fraction": round(snapshot.axial_tilt.midlat_45_annual_fraction, 4),
            "pole_annual_fraction": round(snapshot.axial_tilt.pole_annual_fraction, 4),
            "midlat_45_summer_solstice_fraction": round(
                snapshot.axial_tilt.midlat_45_summer_solstice_fraction, 4
            ),
            "midlat_45_winter_solstice_fraction": round(
                snapshot.axial_tilt.midlat_45_winter_solstice_fraction, 4
            ),
            "seasonal_contrast_ratio_45": round(snapshot.axial_tilt.seasonal_contrast_ratio_45, 3)
            if math.isfinite(snapshot.axial_tilt.seasonal_contrast_ratio_45)
            else None,
            "polar_day_max_duration_days": round(snapshot.axial_tilt.polar_day_max_duration_days, 1),
            "obliquity_stability_risk": snapshot.axial_tilt.obliquity_stability_risk,
            "relative_spin_rate": round(snapshot.rotation.relative_spin_rate, 3),
            "circulation_regime": snapshot.rotation.circulation_regime,
            "equatorial_velocity_m_s": round(snapshot.rotation.equatorial_velocity_m_s, 1),
            "coriolis_by_latitude_s_inv": snapshot.rotation.coriolis_by_latitude_s_inv,
            "multi_moon_crossing_risk": snapshot.gravity_tides.multi_moon_crossing_risk,
            "tidal_stability_notes": list(snapshot.gravity_tides.stability_notes),
            "moon_breakdowns": [
                {
                    "moon_id": mb.moon_id,
                    "name": mb.name,
                    "roche_limit_km": round(mb.roche_limit_km, 0),
                    "within_roche_limit": mb.within_roche_limit,
                    "beyond_hill_stability": mb.beyond_hill_stability,
                }
                for mb in snapshot.gravity_tides.moon_breakdowns
            ],
            "effective_luminosity_solar": round(snapshot.energy_climate.effective_luminosity_solar, 4),
            "ring_attenuation_factor": round(snapshot.energy_climate.ring_attenuation_factor, 4),
            "habitability_index": round(snapshot.energy_climate.habitability_index, 4),
            "perihelion_au": round(snapshot.orbital.perihelion_au, 4),
            "aphelion_au": round(snapshot.orbital.aphelion_au, 4),
            "hill_sphere_radius_km": round(snapshot.orbital.hill_sphere_radius_km, 0),
        },
        "consequence_report": report.model_dump(mode="json"),
    }
