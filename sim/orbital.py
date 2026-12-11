"""Orbital mechanics module (two-body Keplerian approximation)."""

from __future__ import annotations

import math
from dataclasses import dataclass

from sim.constants import AU_M, G_SI, M_EARTH, M_SUN, SECONDS_PER_DAY
from sim.schemas import OrbitalParameters, PhysicalParameters


@dataclass(frozen=True)
class OrbitalResult:
    """Keplerian orbital metrics in SI and standard astronomical units."""

    semi_major_axis_m: float
    orbital_period_s: float
    orbital_period_days: float
    orbital_period_years: float
    mean_orbital_velocity_m_s: float
    perihelion_au: float
    aphelion_au: float
    perihelion_velocity_m_s: float
    aphelion_velocity_m_s: float
    hill_sphere_radius_km: float
    orbit_stability_status: str
    limitations: tuple[str, ...]


def compute_orbital_mechanics(
    orbit: OrbitalParameters,
    physical: PhysicalParameters,
) -> OrbitalResult:
    """Compute orbital period, velocities, and Hill sphere using Kepler's third law.

    Equations:
      - T = 2 * pi * sqrt(a^3 / (G * (M_sun + M_p)))
      - v_circ = sqrt(G * (M_sun + M_p) / a)
      - v(r) = sqrt(G * (M_sun + M_p) * (2/r - 1/a))
      - R_Hill = a * (1 - e) * (M_p / (3 * M_sun))^(1/3)

    Assumptions & Limitations:
      - Two-body Keplerian model around a single 1 M_sun host star.
      - Ignores secular perturbations from Venus, Mars, and Jupiter, which govern
        long-term eccentricity and inclination oscillations.
    """
    a_m = orbit.semi_major_axis_au * AU_M
    m_planet = physical.mass_earth * M_EARTH
    mu = G_SI * (M_SUN + m_planet)

    period_s = 2.0 * math.pi * math.sqrt((a_m**3) / mu)
    period_days = period_s / SECONDS_PER_DAY
    period_years = period_days / 365.256363

    v_mean = math.sqrt(mu / a_m)
    e = orbit.eccentricity
    r_peri_m = a_m * (1.0 - e)
    r_aph_m = a_m * (1.0 + e)

    v_peri = math.sqrt(mu * (2.0 / r_peri_m - 1.0 / a_m))
    v_aph = math.sqrt(mu * (2.0 / r_aph_m - 1.0 / a_m))

    hill_m = r_peri_m * ((m_planet / (3.0 * M_SUN)) ** (1.0 / 3.0))
    hill_km = hill_m / 1000.0

    peri_au = orbit.semi_major_axis_au * (1.0 - e)
    aph_au = orbit.semi_major_axis_au * (1.0 + e)

    if peri_au < 0.25:
        stability = "high_eccentric_inner_crossing_risk"
    elif e > 0.35:
        stability = "eccentric_planet_crossing_risk"
    elif orbit.orbital_position_index == 2 or abs(orbit.semi_major_axis_au - 0.723) < 0.08:
        stability = "keplerian_bound_inner_zone_perturbation_unmodeled"
    else:
        stability = "keplerian_bound_nominal"

    limitations = (
        "Two-body Keplerian solution; planetary perturbations (e.g., Jupiter/Venus secular resonances) are omitted.",
        "Host stellar mass is fixed at 1.0 M_sun even if solar_luminosity_solar is varied.",
    )

    return OrbitalResult(
        semi_major_axis_m=a_m,
        orbital_period_s=period_s,
        orbital_period_days=period_days,
        orbital_period_years=period_years,
        mean_orbital_velocity_m_s=v_mean,
        perihelion_au=peri_au,
        aphelion_au=aph_au,
        perihelion_velocity_m_s=v_peri,
        aphelion_velocity_m_s=v_aph,
        hill_sphere_radius_km=hill_km,
        orbit_stability_status=stability,
        limitations=limitations,
    )
