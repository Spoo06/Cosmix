"""Gravitational and tidal force modelling for 0, 1, or N moons."""

from __future__ import annotations

import math
from dataclasses import dataclass

from sim.constants import AU_M, A_LUNA_M, G_SI, M_EARTH, M_LUNA, M_SUN, R_EARTH
from sim.schemas import MoonBody, OrbitalParameters, PhysicalParameters


@dataclass(frozen=True)
class MoonTidalBreakdown:
    """Individual satellite tidal contribution and stability check."""

    moon_id: str
    name: str
    tidal_acceleration_m_s2: float
    roche_limit_km: float
    periapsis_km: float
    apoapsis_km: float
    within_roche_limit: bool
    beyond_hill_stability: bool


@dataclass(frozen=True)
class GravityTidesResult:
    """Surface gravity, escape velocity, and tidal forcing summary."""

    surface_gravity_m_s2: float
    surface_gravity_g: float
    escape_velocity_m_s: float
    solar_tidal_acceleration_m_s2: float
    lunar_sum_tidal_acceleration_m_s2: float
    total_tidal_acceleration_m_s2: float
    relative_tidal_to_baseline: float
    lunar_tidal_fraction: float
    moon_breakdowns: tuple[MoonTidalBreakdown, ...]
    multi_moon_crossing_risk: bool
    stability_notes: tuple[str, ...]
    limitations: tuple[str, ...]


def _moon_tidal_accel(mass_kg: float, planet_radius_m: float, distance_m: float) -> float:
    """Leading-order quadrupole differential tidal acceleration: 2 * G * M * R_p / r^3."""
    return (2.0 * G_SI * mass_kg * planet_radius_m) / (distance_m**3)


def _baseline_earth_total_tidal() -> float:
    """Reference Earth+Luna+Sun tidal acceleration magnitude at 1 AU."""
    lunar = _moon_tidal_accel(M_LUNA, R_EARTH, A_LUNA_M)
    solar = _moon_tidal_accel(M_SUN, R_EARTH, AU_M)
    return lunar + solar


BASELINE_TIDAL_M_S2 = _baseline_earth_total_tidal()


def compute_gravity_and_tides(
    physical: PhysicalParameters,
    orbit: OrbitalParameters,
    moons: list[MoonBody],
    hill_sphere_radius_km: float,
) -> GravityTidesResult:
    """Compute planetary gravity and equilibrium tidal acceleration from Sun and moons.

    Equations:
      - g = G * M_p / R_p^2
      - v_esc = sqrt(2 * G * M_p / R_p)
      - a_tidal = 2 * G * M_body * R_p / r^3
      - d_Roche ~= 2.44 * R_p * (rho_p / rho_m)^(1/3)
    """
    m_planet = physical.mass_earth * M_EARTH
    r_planet = physical.radius_earth * R_EARTH
    rho_planet = m_planet / ((4.0 / 3.0) * math.pi * (r_planet**3))

    g_surface = (G_SI * m_planet) / (r_planet**2)
    g_ratio = g_surface / 9.80665
    v_esc = math.sqrt((2.0 * G_SI * m_planet) / r_planet)

    a_sun_m = orbit.semi_major_axis_au * AU_M
    solar_tidal = _moon_tidal_accel(M_SUN, r_planet, a_sun_m)

    breakdowns: list[MoonTidalBreakdown] = []
    lunar_sum = 0.0
    notes: list[str] = []

    # Outer stable prograde satellite limit is roughly ~0.45 * R_Hill
    stable_hill_limit_km = 0.45 * hill_sphere_radius_km
    radial_intervals: list[tuple[float, float, str]] = []

    for moon in moons:
        m_moon = moon.mass_lunar * M_LUNA
        r_moon_m = moon.radius_km * 1000.0
        a_moon_m = moon.semi_major_axis_km * 1000.0
        rho_moon = m_moon / ((4.0 / 3.0) * math.pi * (r_moon_m**3))

        roche_m = 2.44 * r_planet * ((rho_planet / rho_moon) ** (1.0 / 3.0))
        roche_km = roche_m / 1000.0

        peri_km = moon.semi_major_axis_km * (1.0 - moon.eccentricity)
        apo_km = moon.semi_major_axis_km * (1.0 + moon.eccentricity)
        tidal_m = _moon_tidal_accel(m_moon, r_planet, a_moon_m)
        lunar_sum += tidal_m

        within_roche = peri_km <= roche_km
        beyond_hill = apo_km > stable_hill_limit_km

        if within_roche:
            notes.append(
                f"Moon '{moon.name}' periapsis ({peri_km:.0f} km) enters fluid Roche limit (~{roche_km:.0f} km); tidal disruption risk."
            )
        if beyond_hill:
            notes.append(
                f"Moon '{moon.name}' apoapsis ({apo_km:.0f} km) exceeds ~0.45 Hill radius ({stable_hill_limit_km:.0f} km); solar perturbation instability risk."
            )

        radial_intervals.append((peri_km, apo_km, moon.name))
        breakdowns.append(
            MoonTidalBreakdown(
                moon_id=moon.id,
                name=moon.name,
                tidal_acceleration_m_s2=tidal_m,
                roche_limit_km=roche_km,
                periapsis_km=peri_km,
                apoapsis_km=apo_km,
                within_roche_limit=within_roche,
                beyond_hill_stability=beyond_hill,
            )
        )

    crossing_risk = False
    if len(radial_intervals) > 1:
        sorted_intervals = sorted(radial_intervals, key=lambda x: x[0])
        for i in range(len(sorted_intervals) - 1):
            _, apo_a, name_a = sorted_intervals[i]
            peri_b, _, name_b = sorted_intervals[i + 1]
            if apo_a >= peri_b * 0.85:
                crossing_risk = True
                notes.append(
                    f"Moons '{name_a}' and '{name_b}' have overlapping or closely packed orbits; mutual gravitational scattering risk."
                )

    total_tidal = lunar_sum + solar_tidal
    relative_tidal = total_tidal / BASELINE_TIDAL_M_S2
    lunar_fraction = lunar_sum / total_tidal if total_tidal > 0.0 else 0.0

    limitations = [
        "Uses equilibrium quadrupole tidal acceleration at semi-major axis; real ocean tidal amplitudes depend on basin resonance and bathymetry.",
    ]
    if len(moons) > 1:
        limitations.append(
            "Multiple-body moon interactions require numerical N-body integration (e.g., symplectic integrators) for reliable long-term orbital stability predictions."
        )
    elif len(moons) == 0:
        notes.append("No moons present; solar tides alone remain (~31% of baseline Earth tidal forcing).")

    return GravityTidesResult(
        surface_gravity_m_s2=g_surface,
        surface_gravity_g=g_ratio,
        escape_velocity_m_s=v_esc,
        solar_tidal_acceleration_m_s2=solar_tidal,
        lunar_sum_tidal_acceleration_m_s2=lunar_sum,
        total_tidal_acceleration_m_s2=total_tidal,
        relative_tidal_to_baseline=relative_tidal,
        lunar_tidal_fraction=lunar_fraction,
        moon_breakdowns=tuple(breakdowns),
        multi_moon_crossing_risk=crossing_risk,
        stability_notes=tuple(notes),
        limitations=tuple(limitations),
    )
