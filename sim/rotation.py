"""Planetary rotation, solar day length, and Coriolis modelling."""

from __future__ import annotations

import math
from dataclasses import dataclass

from sim.constants import EARTH_ROTATION_OMEGA, R_EARTH, SECONDS_PER_HOUR
from sim.schemas import PhysicalParameters, RotationParameters


@dataclass(frozen=True)
class RotationResult:
    """Rotational kinematics and latitude-dependent Coriolis parameters."""

    sidereal_period_hours: float
    solar_day_hours: float | None  # None when 1:1 tidally locked (sidereal == orbital period, prograde)
    angular_velocity_rad_s: float
    signed_angular_velocity_rad_s: float
    relative_spin_rate: float
    equatorial_velocity_m_s: float
    equatorial_centrifugal_m_s2: float
    coriolis_by_latitude_s_inv: dict[int, float]
    circulation_regime: str
    limitations: tuple[str, ...]


def coriolis_parameter(signed_omega_rad_s: float, latitude_deg: float) -> float:
    """Compute Coriolis parameter f = 2 * Omega * sin(phi) [s^-1]."""
    return 2.0 * signed_omega_rad_s * math.sin(math.radians(latitude_deg))


def compute_rotation(
    rotation: RotationParameters,
    physical: PhysicalParameters,
    orbital_period_days: float,
    latitudes_deg: tuple[int, ...] = (0, 15, 30, 45, 60, 90),
) -> RotationResult:
    """Compute rotation kinematics, solar day length, and Coriolis parameter.

    Equations:
      - omega = 2 * pi / P_sidereal
      - 1 / P_solar = 1 / P_sidereal - 1 / T_orb   (prograde)
      - 1 / P_solar = 1 / P_sidereal + 1 / T_orb   (retrograde)
      - f(phi) = 2 * omega_signed * sin(phi)
    """
    p_sid_h = rotation.rotation_period_hours
    p_sid_s = p_sid_h * SECONDS_PER_HOUR
    omega_mag = (2.0 * math.pi) / p_sid_s
    signed_omega = -omega_mag if rotation.retrograde else omega_mag

    t_orb_h = orbital_period_days * 24.0
    if rotation.retrograde:
        solar_freq = (1.0 / p_sid_h) + (1.0 / t_orb_h)
        solar_day_h: float | None = 1.0 / solar_freq
    else:
        solar_freq = (1.0 / p_sid_h) - (1.0 / t_orb_h)
        if abs(solar_freq) < 1e-9:
            solar_day_h = None
        else:
            solar_day_h = abs(1.0 / solar_freq)

    r_planet = physical.radius_earth * R_EARTH
    v_eq = omega_mag * r_planet
    a_cent = (omega_mag**2) * r_planet

    coriolis_map = {lat: coriolis_parameter(signed_omega, float(lat)) for lat in latitudes_deg}
    rel_spin = omega_mag / EARTH_ROTATION_OMEGA

    if rel_spin >= 1.8:
        regime = "rapid_rotator_narrow_multi_band_jets"
    elif rel_spin <= 0.4:
        regime = "slow_rotator_expanded_hadley_circulation"
    elif rotation.retrograde:
        regime = "retrograde_reversed_coriolis_deflection"
    else:
        regime = "earth_like_three_cell_baroclinic_regime"

    limitations = (
        "Assumes solid-body spherical rotation; rotational flattening (oblateness) and atmospheric super-rotation are not resolved.",
        "Circulation regime classification is a qualitative dynamical scaling based on Coriolis magnitude, not a 3D GCM fluid simulation.",
    )

    return RotationResult(
        sidereal_period_hours=p_sid_h,
        solar_day_hours=solar_day_h,
        angular_velocity_rad_s=omega_mag,
        signed_angular_velocity_rad_s=signed_omega,
        relative_spin_rate=rel_spin,
        equatorial_velocity_m_s=v_eq,
        equatorial_centrifugal_m_s2=a_cent,
        coriolis_by_latitude_s_inv=coriolis_map,
        circulation_regime=regime,
        limitations=limitations,
    )
