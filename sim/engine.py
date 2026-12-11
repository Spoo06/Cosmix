"""Unified deterministic simulation engine entrypoint for COSMIX."""

from __future__ import annotations

from dataclasses import dataclass

from sim.axial_tilt import AxialTiltResult, compute_axial_tilt
from sim.consequences import build_consequence_report
from sim.energy_climate import EnergyClimateResult, compute_energy_and_climate
from sim.gravity_tides import GravityTidesResult, compute_gravity_and_tides
from sim.orbital import OrbitalResult, compute_orbital_mechanics
from sim.rotation import RotationResult, compute_rotation
from sim.schemas import ConsequenceReport, PlanetState


@dataclass(frozen=True)
class SimulationSnapshot:
    """Complete deterministic output combining module physics and ConsequenceReport."""

    planet_state: PlanetState
    orbital: OrbitalResult
    gravity_tides: GravityTidesResult
    rotation: RotationResult
    axial_tilt: AxialTiltResult
    energy_climate: EnergyClimateResult
    report: ConsequenceReport


def _run_physics(state: PlanetState) -> tuple[
    OrbitalResult,
    GravityTidesResult,
    RotationResult,
    AxialTiltResult,
    EnergyClimateResult,
]:
    orbital = compute_orbital_mechanics(state.orbit, state.physical)
    gravity_tides = compute_gravity_and_tides(
        state.physical,
        state.orbit,
        state.moons,
        orbital.hill_sphere_radius_km,
    )
    rotation = compute_rotation(state.rotation, state.physical, orbital.orbital_period_days)
    axial_tilt = compute_axial_tilt(state.rotation, state.moons, orbital.orbital_period_days, state.time_myr)
    energy_climate = compute_energy_and_climate(
        state.orbit,
        state.physical,
        state.rings,
        axial_tilt.effective_obliquity_deg,
        state.time_myr,
    )
    return orbital, gravity_tides, rotation, axial_tilt, energy_climate


def simulate_planet(state: PlanetState, baseline: PlanetState | None = None) -> SimulationSnapshot:
    """Run all scientific modules deterministically on a PlanetState and return SimulationSnapshot."""
    base_state = baseline or PlanetState()
    orbital, gravity_tides, rotation, axial_tilt, energy_climate = _run_physics(state)
    base_orb, base_gt, base_rot, base_tilt, base_energy = _run_physics(base_state)

    report = build_consequence_report(
        state=state,
        baseline=base_state,
        orbital=orbital,
        base_orbital=base_orb,
        gravity_tides=gravity_tides,
        base_gravity_tides=base_gt,
        rotation=rotation,
        base_rotation=base_rot,
        axial_tilt=axial_tilt,
        base_axial_tilt=base_tilt,
        energy=energy_climate,
        base_energy=base_energy,
    )

    return SimulationSnapshot(
        planet_state=state,
        orbital=orbital,
        gravity_tides=gravity_tides,
        rotation=rotation,
        axial_tilt=axial_tilt,
        energy_climate=energy_climate,
        report=report,
    )


def run_simulation(state: PlanetState) -> ConsequenceReport:
    """Convenience entrypoint returning the validated ConsequenceReport directly."""
    return simulate_planet(state).report
