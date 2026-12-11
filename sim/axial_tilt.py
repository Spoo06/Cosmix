"""Axial tilt (obliquity) and seasonal solar illumination modelling."""

from __future__ import annotations

import math
from dataclasses import dataclass

from sim.schemas import MoonBody, RotationParameters


@dataclass(frozen=True)
class AxialTiltResult:
    """Seasonal insolation distribution and polar illumination metrics."""

    axial_tilt_deg: float
    effective_obliquity_deg: float
    is_retrograde_by_tilt: bool
    polar_circle_latitude_deg: float
    tropic_latitude_deg: float
    equator_annual_fraction: float
    midlat_45_annual_fraction: float
    pole_annual_fraction: float
    midlat_45_summer_solstice_fraction: float
    midlat_45_winter_solstice_fraction: float
    pole_summer_solstice_fraction: float
    seasonal_contrast_ratio_45: float
    polar_day_max_duration_days: float
    obliquity_stability_risk: str
    limitations: tuple[str, ...]


def daily_mean_insolation_factor(latitude_deg: float, declination_deg: float) -> float:
    """Daily mean normalized insolation Q / S_0 at latitude phi and solar declination delta.

    Uses the standard Milankovitch/Berger daily insolation integral:
      Q / S_0 = (1 / pi) * (H_0 * sin(phi) * sin(delta) + cos(phi) * cos(delta) * sin(H_0))
    where cos(H_0) = clamp(-tan(phi) * tan(delta), -1, 1).
    """
    phi = math.radians(latitude_deg)
    delta = math.radians(declination_deg)

    cos_phi = math.cos(phi)
    cos_delta = math.cos(delta)
    if abs(cos_phi) < 1e-12 or abs(cos_delta) < 1e-12:
        # Pole or exact 90 deg declination edge case
        val = math.sin(phi) * math.sin(delta)
        return max(0.0, val)

    cos_h0 = -math.tan(phi) * math.tan(delta)
    if cos_h0 <= -1.0:
        h0 = math.pi  # Polar day (24h sunlight)
    elif cos_h0 >= 1.0:
        h0 = 0.0  # Polar night (0h sunlight)
    else:
        h0 = math.acos(cos_h0)

    return max(0.0, (h0 * math.sin(phi) * math.sin(delta) + cos_phi * cos_delta * math.sin(h0)) / math.pi)


def _annual_mean_insolation_factor(latitude_deg: float, eff_obliquity_deg: float, steps: int = 72) -> float:
    """Numerical average of daily insolation factor over a circular orbit."""
    eps_rad = math.radians(eff_obliquity_deg)
    total = 0.0
    for i in range(steps):
        solar_lon = (2.0 * math.pi * i) / steps
        decl_deg = math.degrees(math.asin(max(-1.0, min(1.0, math.sin(eps_rad) * math.sin(solar_lon)))))
        total += daily_mean_insolation_factor(latitude_deg, decl_deg)
    return total / steps


def compute_axial_tilt(
    rotation: RotationParameters,
    moons: list[MoonBody],
    orbital_period_days: float,
    time_myr: float,
) -> AxialTiltResult:
    """Compute seasonal insolation patterns and polar lighting for a given axial tilt."""
    tilt = rotation.axial_tilt_deg
    eff_obliq = min(tilt, 180.0 - tilt)
    retro_tilt = tilt > 90.0

    polar_circle = 90.0 - eff_obliq
    tropic_lat = eff_obliq

    eq_annual = _annual_mean_insolation_factor(0.0, eff_obliq)
    mid_annual = _annual_mean_insolation_factor(45.0, eff_obliq)
    pole_annual = _annual_mean_insolation_factor(89.9, eff_obliq)

    mid_summer = daily_mean_insolation_factor(45.0, eff_obliq)
    mid_winter = daily_mean_insolation_factor(45.0, -eff_obliq)
    pole_summer = daily_mean_insolation_factor(89.9, eff_obliq)

    if mid_winter > 1e-6:
        contrast_45 = mid_summer / mid_winter
    else:
        contrast_45 = float("inf") if mid_summer > 0.0 else 1.0

    # Approximate fraction of orbit where the pole receives continuous sunlight (~half-year when tilt > 0)
    polar_day_days = 0.5 * orbital_period_days if eff_obliq > 0.5 else 0.0

    total_lunar_mass = sum(m.mass_lunar for m in moons)
    if total_lunar_mass < 0.15 and time_myr >= 10.0:
        stability_risk = "chaotic_obliquity_drift_risk_over_tens_of_myr"
    elif total_lunar_mass < 0.15:
        stability_risk = "reduced_spin_axis_stabilization_long_term_drift_possible"
    elif eff_obliq > 54.0:
        stability_risk = "high_obliquity_reversed_pole_equator_insolation_gradient"
    else:
        stability_risk = "stabilized_by_lunar_precession_torque"

    limitations = (
        "Annual insolation assumes uniform circular orbital longitude spacing; Keplerian eccentricity modulates hemisphere season lengths.",
        "Long-term obliquity stability without a large moon depends on secular spin-orbit resonances requiring symplectic N-body integration.",
    )

    return AxialTiltResult(
        axial_tilt_deg=tilt,
        effective_obliquity_deg=eff_obliq,
        is_retrograde_by_tilt=retro_tilt,
        polar_circle_latitude_deg=polar_circle,
        tropic_latitude_deg=tropic_lat,
        equator_annual_fraction=eq_annual,
        midlat_45_annual_fraction=mid_annual,
        pole_annual_fraction=pole_annual,
        midlat_45_summer_solstice_fraction=mid_summer,
        midlat_45_winter_solstice_fraction=mid_winter,
        pole_summer_solstice_fraction=pole_summer,
        seasonal_contrast_ratio_45=contrast_45,
        polar_day_max_duration_days=polar_day_days,
        obliquity_stability_risk=stability_risk,
        limitations=limitations,
    )
