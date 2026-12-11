"""Solar energy balance, equilibrium temperature, and qualitative climate indicators."""

from __future__ import annotations

import math
from dataclasses import dataclass

from sim.constants import AU_M, L_SUN, SIGMA_SB
from sim.schemas import OrbitalParameters, PhysicalParameters, RingSystem


@dataclass(frozen=True)
class EnergyClimateResult:
    """Radiative energy balance, temperature estimates, and qualitative climate flags."""

    effective_luminosity_solar: float
    solar_flux_w_m2: float
    orbit_avg_flux_w_m2: float
    ring_attenuation_factor: float
    effective_albedo: float
    equilibrium_temp_k: float
    estimated_surface_temp_k: float
    estimated_surface_temp_c: float
    optical_depth_ir: float
    ice_tendency: str
    climate_regime: str
    habitability_index: float
    assumptions: tuple[str, ...]
    limitations: tuple[str, ...]


def _solar_evolution_factor(time_myr: float) -> float:
    """Main-sequence solar brightening approximation (Gough 1981): L(t) / L0 = 1 / (1 - 0.4 * t / 4570)."""
    if time_myr <= 0.0:
        return 1.0
    # Clamp below stellar post-main-sequence singularity (~4570 Myr remaining -> ~11425 Myr denominator)
    capped_t = min(time_myr, 4000.0)
    return 1.0 / (1.0 - (0.4 * capped_t / 4570.0))


def _ring_shadow_factor(rings: RingSystem | None, eff_obliquity_deg: float) -> float:
    """First-order geometric annual solar attenuation from an equatorial/inclined ring."""
    if rings is None or not rings.enabled:
        return 1.0
    span_factor = min(1.0, (rings.outer_radius_earth_radii - rings.inner_radius_earth_radii) / 3.0)
    tilt_sin = max(0.08, math.sin(math.radians(max(eff_obliquity_deg, rings.inclination_deg))))
    transmittance = math.exp(-rings.optical_depth * 0.35 * tilt_sin)
    shaded_fraction = 0.25 * span_factor
    return max(0.55, 1.0 - shaded_fraction * (1.0 - transmittance))


def compute_energy_and_climate(
    orbit: OrbitalParameters,
    physical: PhysicalParameters,
    rings: RingSystem | None,
    eff_obliquity_deg: float,
    time_myr: float,
) -> EnergyClimateResult:
    """Compute solar irradiance, radiative equilibrium T_eq, and 1D Eddington greenhouse T_s.

    Equations:
      - S = L_eff / (4 * pi * a^2)
      - S_avg = S / sqrt(1 - e^2)
      - T_eq = (S_eff * (1 - A) / (4 * sigma))^(1/4)
      - T_s = T_eq * (1 + 0.75 * tau_IR)^(1/4)   [1D gray-atmosphere Eddington approximation]
    """
    evo_factor = _solar_evolution_factor(time_myr)
    eff_lum_solar = orbit.solar_luminosity_solar * evo_factor
    l_watts = eff_lum_solar * L_SUN

    a_m = orbit.semi_major_axis_au * AU_M
    solar_flux = l_watts / (4.0 * math.pi * (a_m**2))
    orbit_avg_flux = solar_flux / math.sqrt(max(1e-6, 1.0 - (orbit.eccentricity**2)))

    ring_factor = _ring_shadow_factor(rings, eff_obliquity_deg)
    s_effective = orbit_avg_flux * ring_factor

    # Baseline effective Bond albedo uses configured surface_albedo
    albedo = physical.surface_albedo
    t_eq = ((s_effective * (1.0 - albedo)) / (4.0 * SIGMA_SB)) ** 0.25

    # Calibrated gray-atmosphere IR optical depth: tau_0 = 0.85 yields ~288 K at 1 atm, g_f = 1.0
    tau_ir_0 = 0.85
    p_atm = physical.atmosphere_pressure_atm
    if p_atm <= 0.0 or physical.greenhouse_factor <= 0.0:
        tau_ir = 0.0
    else:
        tau_ir = tau_ir_0 * physical.greenhouse_factor * (math.log(1.0 + p_atm) / math.log(2.0))

    t_surf_k = t_eq * ((1.0 + 0.75 * tau_ir) ** 0.25)
    t_surf_c = t_surf_k - 273.15

    # Qualitative ice & climate tendencies (strictly mathematical box-model indicators)
    if t_surf_k < 255.0:
        ice_tendency = "global_snowball_glaciation_risk"
    elif t_surf_k < 276.0:
        ice_tendency = "expanded_midlatitude_glaciation"
    elif t_surf_k < 296.0:
        ice_tendency = "polar_ice_caps_nominal" if eff_obliquity_deg < 45.0 else "seasonal_polar_melt_high_obliquity"
    else:
        ice_tendency = "largely_ice_free_planet"

    if t_surf_k >= 340.0 or s_effective >= 1500.0:
        climate_regime = "moist_or_runaway_greenhouse_risk"
    elif t_surf_k > 310.0:
        climate_regime = "hot_hothouse_regime"
    elif t_surf_k >= 273.15:
        climate_regime = "temperate_liquid_water_window"
    elif t_surf_k >= 255.0:
        climate_regime = "cold_glacial_margin"
    else:
        climate_regime = "cryogenic_snowball_regime"

    # Idealized mathematical habitability score in [0, 1]
    # Gaussian thermal preference centered near 288 K (15 C) with width ~28 K, penalized by vacuum/extreme pressure
    thermal_score = math.exp(-0.5 * ((t_surf_k - 288.0) / 28.0) ** 2)
    if p_atm < 0.05:
        pressure_score = p_atm / 0.05 * 0.2
    elif p_atm <= 10.0:
        pressure_score = 1.0
    else:
        pressure_score = max(0.1, 1.0 - 0.08 * (p_atm - 10.0))

    ocean_score = 0.4 + 0.6 * min(1.0, physical.ocean_coverage_fraction / 0.5) if physical.ocean_coverage_fraction > 0 else 0.25
    hab_index = max(0.0, min(1.0, thermal_score * pressure_score * ocean_score))

    assumptions = (
        f"Uses fixed Bond albedo ({albedo:.2f}) without dynamic ice-albedo or cloud-feedback loops.",
        "Surface temperature uses a 1D gray-atmosphere Eddington relation calibrated to ~288 K at 1.0 atm and greenhouse_factor=1.0.",
        "Ring shading is approximated via a first-order geometric annual transmittance factor.",
    )
    limitations = (
        "This zero-dimensional energy-balance model cannot capture 3D atmospheric heat transport, cloud feedbacks, or runaway water-vapor feedback thresholds accurately.",
        "Habitability index is a simplified physical-envelope indicator, not a biological ecosystem or GCM climate prediction.",
    )

    return EnergyClimateResult(
        effective_luminosity_solar=eff_lum_solar,
        solar_flux_w_m2=solar_flux,
        orbit_avg_flux_w_m2=orbit_avg_flux,
        ring_attenuation_factor=ring_factor,
        effective_albedo=albedo,
        equilibrium_temp_k=t_eq,
        estimated_surface_temp_k=t_surf_k,
        estimated_surface_temp_c=t_surf_c,
        optical_depth_ir=tau_ir,
        ice_tendency=ice_tendency,
        climate_regime=climate_regime,
        habitability_index=hab_index,
        assumptions=assumptions,
        limitations=limitations,
    )
