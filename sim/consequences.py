"""Maps physics simulation outputs into the 7-domain ConsequenceReport schema."""

from __future__ import annotations

from sim.axial_tilt import AxialTiltResult
from sim.constants import K_BOLTZMANN, MEAN_AIR_MOLECULE_KG
from sim.energy_climate import EnergyClimateResult
from sim.gravity_tides import GravityTidesResult
from sim.orbital import OrbitalResult
from sim.rotation import RotationResult
from sim.schemas import (
    ConfidenceLevel,
    ConsequenceDomain,
    ConsequenceMetric,
    ConsequenceReport,
    DomainConsequence,
    PlanetState,
    ScientificConfidence,
)


def _pct_delta(base: float, val: float) -> float | None:
    if abs(base) < 1e-12:
        return None
    return ((val - base) / base) * 100.0


def _severity_from_delta(abs_pct: float, thresholds: tuple[float, float, float, float] = (5.0, 20.0, 50.0, 100.0)) -> str:
    t1, t2, t3, t4 = thresholds
    if abs_pct < t1:
        return "negligible"
    if abs_pct < t2:
        return "minor"
    if abs_pct < t3:
        return "moderate"
    if abs_pct < t4:
        return "major"
    return "extreme"


def _describe_modifications(state: PlanetState, baseline: PlanetState) -> list[str]:
    mods: list[str] = []
    if len(state.moons) == 0:
        mods.append("No natural moons")
    elif len(state.moons) > 1:
        mods.append(f"{len(state.moons)} moons configured")
    elif state.moons != baseline.moons:
        mods.append("Modified lunar parameters")

    if abs(state.orbit.semi_major_axis_au - baseline.orbit.semi_major_axis_au) > 1e-3:
        mods.append(f"Orbital distance = {state.orbit.semi_major_axis_au:.3f} AU")
    if abs(state.orbit.eccentricity - baseline.orbit.eccentricity) > 1e-3:
        mods.append(f"Orbital eccentricity = {state.orbit.eccentricity:.3f}")
    if abs(state.rotation.rotation_period_hours - baseline.rotation.rotation_period_hours) > 0.1 or state.rotation.retrograde:
        direction = "retrograde" if state.rotation.retrograde else "prograde"
        mods.append(f"Rotation period = {state.rotation.rotation_period_hours:.2f} h ({direction})")
    if abs(state.rotation.axial_tilt_deg - baseline.rotation.axial_tilt_deg) > 0.5:
        mods.append(f"Axial tilt = {state.rotation.axial_tilt_deg:.1f} deg")
    if state.rings is not None and state.rings.enabled:
        mods.append(
            f"Planetary rings ({state.rings.inner_radius_earth_radii:.2f}-{state.rings.outer_radius_earth_radii:.2f} R_earth)"
        )
    if state.time_myr > 0.0:
        mods.append(f"Time horizon = +{state.time_myr:.1f} Myr")
    return mods or ["Baseline present-day Earth configuration"]


def build_consequence_report(
    state: PlanetState,
    baseline: PlanetState,
    orbital: OrbitalResult,
    base_orbital: OrbitalResult,
    gravity_tides: GravityTidesResult,
    base_gravity_tides: GravityTidesResult,
    rotation: RotationResult,
    base_rotation: RotationResult,
    axial_tilt: AxialTiltResult,
    base_axial_tilt: AxialTiltResult,
    energy: EnergyClimateResult,
    base_energy: EnergyClimateResult,
) -> ConsequenceReport:
    """Construct validated 7-domain ConsequenceReport with explicit confidence & uncertainties."""
    mods = _describe_modifications(state, baseline)

    # 1. Atmosphere
    scale_height_km = (
        (K_BOLTZMANN * energy.estimated_surface_temp_k)
        / (MEAN_AIR_MOLECULE_KG * gravity_tides.surface_gravity_m_s2)
        / 1000.0
    )
    base_scale_height_km = (
        (K_BOLTZMANN * base_energy.estimated_surface_temp_k)
        / (MEAN_AIR_MOLECULE_KG * base_gravity_tides.surface_gravity_m_s2)
        / 1000.0
    )
    atm_delta = abs(_pct_delta(base_scale_height_km, scale_height_km) or 0.0)
    pressure_delta = abs(_pct_delta(baseline.physical.atmosphere_pressure_atm, state.physical.atmosphere_pressure_atm) or 0.0)
    atm_sev = _severity_from_delta(max(atm_delta, pressure_delta))
    if energy.climate_regime == "moist_or_runaway_greenhouse_risk":
        atm_sev = "extreme"

    atmosphere_conseq = DomainConsequence(
        domain=ConsequenceDomain.ATMOSPHERE,
        summary=(
            f"Hydrostatic scale height is {scale_height_km:.2f} km (escape velocity {gravity_tides.escape_velocity_m_s / 1000.0:.2f} km/s); "
            f"pressure is {state.physical.atmosphere_pressure_atm:.2f} atm."
        ),
        severity=atm_sev,
        metrics=[
            ConsequenceMetric(
                name="scale_height",
                baseline_value=round(base_scale_height_km, 3),
                simulated_value=round(scale_height_km, 3),
                unit="km",
                delta_percent=_pct_delta(base_scale_height_km, scale_height_km),
            ),
            ConsequenceMetric(
                name="escape_velocity",
                baseline_value=round(base_gravity_tides.escape_velocity_m_s / 1000.0, 3),
                simulated_value=round(gravity_tides.escape_velocity_m_s / 1000.0, 3),
                unit="km/s",
                delta_percent=_pct_delta(base_gravity_tides.escape_velocity_m_s, gravity_tides.escape_velocity_m_s),
            ),
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE,
            score=0.72,
            basis="Hydrostatic ideal-gas scale height and Newtonian escape velocity.",
            uncertainties=[
                "Does not model photochemical escape, atmospheric chemistry, or volcanic outgassing feedbacks.",
            ],
        ),
    )

    # 2. Oceans
    tidal_pct = _pct_delta(base_gravity_tides.total_tidal_acceleration_m_s2, gravity_tides.total_tidal_acceleration_m_s2) or 0.0
    ocean_sev = _severity_from_delta(abs(tidal_pct), (5.0, 25.0, 60.0, 150.0))
    if energy.estimated_surface_temp_k >= 340.0 or energy.estimated_surface_temp_k < 255.0:
        ocean_sev = "extreme"

    oceans_conseq = DomainConsequence(
        domain=ConsequenceDomain.OCEANS,
        summary=(
            f"Equilibrium tidal forcing is {gravity_tides.relative_tidal_to_baseline:.2f}x baseline Earth "
            f"({gravity_tides.lunar_tidal_fraction * 100.0:.1f}% lunar, {(1.0 - gravity_tides.lunar_tidal_fraction) * 100.0:.1f}% solar). "
            + ("Liquid surface oceans face thermal destabilization." if ocean_sev == "extreme" and energy.estimated_surface_temp_k >= 340.0 else "")
        ).strip(),
        severity=ocean_sev,
        metrics=[
            ConsequenceMetric(
                name="total_tidal_acceleration",
                baseline_value=base_gravity_tides.total_tidal_acceleration_m_s2,
                simulated_value=gravity_tides.total_tidal_acceleration_m_s2,
                unit="m/s^2",
                delta_percent=tidal_pct,
            ),
            ConsequenceMetric(
                name="relative_tidal_forcing",
                baseline_value=1.0,
                simulated_value=round(gravity_tides.relative_tidal_to_baseline, 4),
                unit="x_baseline",
                delta_percent=tidal_pct,
            ),
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.ESTABLISHED if len(state.moons) <= 1 else ConfidenceLevel.APPROXIMATE,
            score=0.88 if len(state.moons) <= 1 else 0.68,
            basis="Newtonian quadrupole differential tidal acceleration (2*G*M*R/r^3).",
            uncertainties=[
                "Local coastal tide heights depend on ocean basin bathymetry and resonance, not equilibrium amplitude alone.",
                *(["Multi-moon constructive/destructive beat periods require N-body integration."] if len(state.moons) > 1 else []),
            ],
        ),
    )

    # 3. Climate
    temp_diff = abs(energy.estimated_surface_temp_k - base_energy.estimated_surface_temp_k)
    flux_pct = _pct_delta(base_energy.orbit_avg_flux_w_m2, energy.orbit_avg_flux_w_m2) or 0.0
    climate_sev = (
        "negligible"
        if temp_diff < 1.5
        else "minor"
        if temp_diff < 5.0
        else "moderate"
        if temp_diff < 15.0
        else "major"
        if temp_diff < 35.0
        else "extreme"
    )
    climate_conseq = DomainConsequence(
        domain=ConsequenceDomain.CLIMATE,
        summary=(
            f"Orbit-averaged solar flux is {energy.orbit_avg_flux_w_m2:.1f} W/m^2 (ring transmittance {energy.ring_attenuation_factor:.2f}); "
            f"radiative equilibrium T_eq = {energy.equilibrium_temp_k:.1f} K and 1D box surface estimate T_s = {energy.estimated_surface_temp_k:.1f} K "
            f"({energy.estimated_surface_temp_c:.1f} C) [{energy.climate_regime}]."
        ),
        severity=climate_sev,
        metrics=[
            ConsequenceMetric(
                name="solar_flux",
                baseline_value=round(base_energy.orbit_avg_flux_w_m2, 2),
                simulated_value=round(energy.orbit_avg_flux_w_m2, 2),
                unit="W/m^2",
                delta_percent=flux_pct,
            ),
            ConsequenceMetric(
                name="equilibrium_temperature",
                baseline_value=round(base_energy.equilibrium_temp_k, 2),
                simulated_value=round(energy.equilibrium_temp_k, 2),
                unit="K",
                delta_percent=_pct_delta(base_energy.equilibrium_temp_k, energy.equilibrium_temp_k),
            ),
            ConsequenceMetric(
                name="estimated_surface_temperature",
                baseline_value=round(base_energy.estimated_surface_temp_k, 2),
                simulated_value=round(energy.estimated_surface_temp_k, 2),
                unit="K",
                delta_percent=_pct_delta(base_energy.estimated_surface_temp_k, energy.estimated_surface_temp_k),
            ),
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE,
            score=0.62,
            basis="Inverse-square irradiance, Stefan-Boltzmann radiative equilibrium, and 1D Eddington gray greenhouse model.",
            uncertainties=list(energy.limitations),
        ),
    )

    # 4. Winds
    base_f45 = abs(base_rotation.coriolis_by_latitude_s_inv[45])
    sim_f45 = abs(rotation.coriolis_by_latitude_s_inv[45])
    coriolis_pct = _pct_delta(base_f45, sim_f45) or 0.0
    wind_sev = _severity_from_delta(abs(coriolis_pct), (10.0, 35.0, 80.0, 150.0))
    if state.rotation.retrograde and wind_sev == "negligible":
        wind_sev = "major"

    winds_conseq = DomainConsequence(
        domain=ConsequenceDomain.WINDS,
        summary=(
            f"Mid-latitude (45 deg) Coriolis parameter f = {rotation.coriolis_by_latitude_s_inv[45]:.3e} s^-1 "
            f"(spin {rotation.relative_spin_rate:.2f}x baseline); regime shifts toward {rotation.circulation_regime}."
        ),
        severity=wind_sev,
        metrics=[
            ConsequenceMetric(
                name="coriolis_45deg",
                baseline_value=base_rotation.coriolis_by_latitude_s_inv[45],
                simulated_value=rotation.coriolis_by_latitude_s_inv[45],
                unit="s^-1",
                delta_percent=_pct_delta(
                    base_rotation.coriolis_by_latitude_s_inv[45],
                    rotation.coriolis_by_latitude_s_inv[45],
                ),
            ),
            ConsequenceMetric(
                name="equatorial_surface_speed",
                baseline_value=round(base_rotation.equatorial_velocity_m_s, 2),
                simulated_value=round(rotation.equatorial_velocity_m_s, 2),
                unit="m/s",
                delta_percent=_pct_delta(base_rotation.equatorial_velocity_m_s, rotation.equatorial_velocity_m_s),
            ),
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE,
            score=0.66,
            basis="Exact rotational Coriolis parameter f = 2*Omega*sin(phi) with qualitative Rossby circulation scaling.",
            uncertainties=[
                "Wind speeds and jet-stream positions require 3D fluid dynamics (GCM), not Coriolis magnitude alone.",
            ],
        ),
    )

    # 5. Ice coverage
    pole_delta_pct = _pct_delta(base_axial_tilt.pole_annual_fraction, axial_tilt.pole_annual_fraction) or 0.0
    ice_sev = "negligible" if (energy.ice_tendency == base_energy.ice_tendency and abs(pole_delta_pct) < 10.0) else "moderate"
    if energy.ice_tendency in ("global_snowball_glaciation_risk", "largely_ice_free_planet"):
        ice_sev = "major" if temp_diff < 30.0 else "extreme"

    ice_conseq = DomainConsequence(
        domain=ConsequenceDomain.ICE_COVERAGE,
        summary=(
            f"Polar annual insolation fraction is {axial_tilt.pole_annual_fraction:.3f} (polar circle at {axial_tilt.polar_circle_latitude_deg:.1f} deg); "
            f"1D thermal tendency indicates '{energy.ice_tendency}'."
        ),
        severity=ice_sev,
        metrics=[
            ConsequenceMetric(
                name="pole_annual_insolation_fraction",
                baseline_value=round(base_axial_tilt.pole_annual_fraction, 4),
                simulated_value=round(axial_tilt.pole_annual_fraction, 4),
                unit="S/S0",
                delta_percent=pole_delta_pct,
            ),
            ConsequenceMetric(
                name="polar_circle_latitude",
                baseline_value=round(base_axial_tilt.polar_circle_latitude_deg, 2),
                simulated_value=round(axial_tilt.polar_circle_latitude_deg, 2),
                unit="deg",
                delta_percent=_pct_delta(base_axial_tilt.polar_circle_latitude_deg, axial_tilt.polar_circle_latitude_deg),
            ),
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE,
            score=0.58,
            basis="Milankovitch daily-mean insolation geometry paired with 1D surface temperature thresholds.",
            uncertainties=[
                "Actual glaciation depends strongly on ice-albedo hysteresis, continent distribution, and ocean heat transport.",
            ],
        ),
    )

    # 6. Biodiversity (qualitative stress indicators only—no invented numerical biodiversity counts)
    bio_stressors: list[str] = []
    if len(state.moons) == 0:
        bio_stressors.append("loss of lunar intertidal rhythms and nocturnal moonlight cues")
    if abs(tidal_pct) > 50.0 and len(state.moons) > 1:
        bio_stressors.append("amplified coastal tidal inundation cycles")
    if abs(axial_tilt.axial_tilt_deg - baseline.rotation.axial_tilt_deg) > 15.0:
        bio_stressors.append("extreme seasonal daylight/thermal swings")
    if abs(rotation.relative_spin_rate - 1.0) > 0.5:
        bio_stressors.append("altered circadian day-night cycle")
    if climate_sev in ("major", "extreme"):
        bio_stressors.append("severe planetary thermal regime shift")

    bio_sev = (
        "extreme"
        if energy.habitability_index < 0.25
        else "major"
        if len(bio_stressors) >= 2 or energy.habitability_index < 0.55
        else "moderate"
        if len(bio_stressors) == 1
        else "negligible"
    )
    bio_summary = (
        "Qualitative ecological stressors identified: " + "; ".join(bio_stressors) + "."
        if bio_stressors
        else "Physical environmental envelope stays close to present-day Earth baseline."
    )

    biodiversity_conseq = DomainConsequence(
        domain=ConsequenceDomain.BIODIVERSITY,
        summary=bio_summary,
        severity=bio_sev,
        metrics=[],  # Intentionally empty: numerical species/extinction counts are unsupported by physical equations.
        confidence=ScientificConfidence(
            level=ConfidenceLevel.SPECULATIVE,
            score=0.28,
            basis="Qualitative ecological stressor mapping from physical habitat shifts.",
            uncertainties=[
                "Biological adaptation, evolutionary plasticity, and food-web resilience cannot be predicted quantitatively from planetary physics models.",
            ],
        ),
        model_notes="Numerical biodiversity metrics omitted to avoid inventing unsupported ecological precision.",
    )

    # 7. Habitability
    hab_delta = _pct_delta(base_energy.habitability_index, energy.habitability_index) or 0.0
    hab_sev = (
        "negligible"
        if abs(hab_delta) < 5.0
        else "minor"
        if abs(hab_delta) < 15.0
        else "moderate"
        if abs(hab_delta) < 35.0
        else "major"
        if abs(hab_delta) < 65.0
        else "extreme"
    )
    habitability_conseq = DomainConsequence(
        domain=ConsequenceDomain.HABITABILITY,
        summary=(
            f"Mathematical habitability envelope index is {energy.habitability_index:.2f}/1.00 "
            f"(orbit stability: {orbital.orbit_stability_status}; obliquity note: {axial_tilt.obliquity_stability_risk})."
        ),
        severity=hab_sev,
        metrics=[
            ConsequenceMetric(
                name="habitability_index",
                baseline_value=round(base_energy.habitability_index, 3),
                simulated_value=round(energy.habitability_index, 3),
                unit="index_0_1",
                delta_percent=hab_delta,
            )
        ],
        confidence=ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE if state.time_myr < 50.0 else ConfidenceLevel.SPECULATIVE,
            score=0.55 if state.time_myr < 50.0 else 0.35,
            basis="Composite physical envelope metric (1D surface temperature, atmospheric pressure, ocean fraction).",
            uncertainties=[
                "Habitability index is a simplified physical metric and omits magnetic shielding, plate tectonics, and geochemical carbon-silicate feedbacks.",
                *(["Multi-million-year projections accumulate secular orbital and climate-feedback uncertainties."] if state.time_myr > 0.0 else []),
            ],
        ),
    )

    all_uncertainties = [
        *orbital.limitations,
        *gravity_tides.limitations,
        *energy.limitations,
    ]
    if state.time_myr > 0.0:
        all_uncertainties.append(
            f"Time-travel epoch (+{state.time_myr:.1f} Myr) uses simplified main-sequence solar brightening without coupled carbonate-silicate weathering."
        )

    overall_level = ConfidenceLevel.SPECULATIVE if state.time_myr >= 100.0 or len(state.moons) > 2 else ConfidenceLevel.APPROXIMATE
    overall_score = 0.42 if overall_level == ConfidenceLevel.SPECULATIVE else 0.64

    return ConsequenceReport(
        planet_id=state.planet_id,
        time_myr=state.time_myr,
        applied_modifications=mods,
        habitability_index=round(energy.habitability_index, 4),
        domains={
            ConsequenceDomain.ATMOSPHERE: atmosphere_conseq,
            ConsequenceDomain.OCEANS: oceans_conseq,
            ConsequenceDomain.CLIMATE: climate_conseq,
            ConsequenceDomain.WINDS: winds_conseq,
            ConsequenceDomain.BIODIVERSITY: biodiversity_conseq,
            ConsequenceDomain.ICE_COVERAGE: ice_conseq,
            ConsequenceDomain.HABITABILITY: habitability_conseq,
        },
        overall_confidence=ScientificConfidence(
            level=overall_level,
            score=overall_score,
            basis="Combined analytical Keplerian/tidal/rotational mechanics with 1D radiative energy-balance modeling.",
            uncertainties=all_uncertainties,
        ),
        key_uncertainties=all_uncertainties,
    )
