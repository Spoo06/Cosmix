"""Geographical regional impact models derived from COSMIX simulation outputs.

Supports five representative geographical impact locations:
  - arctic        (78.0 N,  15.0 E) : Polar Sea-Ice & Fjord Margin
  - indian_ocean  (-12.0 S, 76.0 E) : Tropical Ocean & Coral Reef Basin
  - himalayas     (28.0 N,  86.9 E) : High-Altitude Alpine Glacier Range
  - amazon        (-3.4 S, -62.2 W) : Equatorial Rainforest & River Basin
  - pacific_coast (36.6 N,-121.9 W) : Temperate Coastal Margin & Tidal Shelf

All numerical metrics derive from existing Phase 2 physics modules and clearly
distinguish established geometry from 1D approximate thermal indicators and
qualitative 3D visual parameters.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field

from sim.axial_tilt import daily_mean_insolation_factor
from sim.engine import SimulationSnapshot
from sim.rotation import coriolis_parameter
from sim.schemas import ConfidenceLevel, PlanetState, ScientificConfidence


class RegionalMetric(BaseModel):
    """Single regional metric comparing modified Earth against present-day Earth."""

    name: str
    label: str
    baseline_value: float
    simulated_value: float
    unit: str
    delta_value: float
    basis: Literal["established_geometry", "approximate_1d_model"]


class RegionalVisualState(BaseModel):
    """Qualitative parameters driving the 3D surface environment (not local weather forecasts)."""

    ice_cover_fraction: float = Field(ge=0.0, le=1.0)
    melt_water_intensity: float = Field(ge=0.0, le=1.0)
    wind_intensity: float = Field(ge=0.0, le=1.0)
    cloud_density: float = Field(ge=0.0, le=1.0)
    solar_elevation_deg: float
    solar_apparent_scale: float = Field(gt=0.1)
    tidal_swell_scale: float = Field(ge=0.05)
    rings_visible_in_sky: bool
    moon_count: int = Field(ge=0)
    vegetation_health: float = Field(default=0.85, ge=0.0, le=1.0)
    coral_vitality: float = Field(default=0.9, ge=0.0, le=1.0)
    sea_level_offset_m: float = Field(default=0.0)


class RegionalImpactReport(BaseModel):
    """Complete regional analysis for one geographical impact location."""

    region_id: str
    name: str
    subtitle: str
    latitude_deg: float
    longitude_deg: float
    environment_type: str
    calculated_metrics: list[RegionalMetric]
    qualitative_visual_state: RegionalVisualState
    expected_changes: list[str]
    explanation: str
    visual_disclaimer: str
    confidence: ScientificConfidence


@dataclass(frozen=True)
class RegionSpec:
    region_id: str
    name: str
    subtitle: str
    latitude_deg: float
    longitude_deg: float
    environment_type: str
    baseline_temp_c: float
    local_insolation_sensitivity: float  # K per (W/m^2) local annual insolation shift
    visual_disclaimer: str


REGION_SPECS: tuple[RegionSpec, ...] = (
    RegionSpec(
        region_id="arctic",
        name="Arctic Region",
        subtitle="78°N, 15°E · Polar Sea-Ice & Fjord Margin",
        latitude_deg=78.0,
        longitude_deg=15.0,
        environment_type="polar_sea_ice_fjord",
        baseline_temp_c=-14.0,
        local_insolation_sensitivity=0.10,
        visual_disclaimer=(
            "3D terrain ice cover, melt water, and ocean swell are qualitative visual indicators scaled from "
            "1D energy-balance and tidal metrics—not a 3D Arctic climate or ocean forecast."
        ),
    ),
    RegionSpec(
        region_id="indian_ocean",
        name="Indian Ocean",
        subtitle="12°S, 76°E · Tropical Ocean & Coral Reef Basin",
        latitude_deg=-12.0,
        longitude_deg=76.0,
        environment_type="tropical_ocean_coral_reef",
        baseline_temp_c=27.5,
        local_insolation_sensitivity=0.07,
        visual_disclaimer=(
            "Underwater wave swell and coral bleaching tint are qualitative visual indicators tied to 1D sea-surface "
            "temperature estimates and equilibrium tidal forcing—not a hydrodynamic reef model."
        ),
    ),
    RegionSpec(
        region_id="himalayas",
        name="Himalayas",
        subtitle="28°N, 86.9°E · High-Altitude Alpine Glacier Range",
        latitude_deg=28.0,
        longitude_deg=86.9,
        environment_type="alpine_glacier_range",
        baseline_temp_c=-3.5,
        local_insolation_sensitivity=0.08,
        visual_disclaimer=(
            "Alpine snowline and glacier extent are qualitative visual representations driven by 1D temperature "
            "and standard atmospheric lapse-rate scaling (~6.5 C/km)—not a regional cryosphere simulation."
        ),
    ),
    RegionSpec(
        region_id="amazon",
        name="Amazon Rainforest",
        subtitle="3.4°S, 62.2°W · Equatorial Rainforest & River Basin",
        latitude_deg=-3.4,
        longitude_deg=-62.2,
        environment_type="tropical_rainforest_basin",
        baseline_temp_c=26.5,
        local_insolation_sensitivity=0.06,
        visual_disclaimer=(
            "Canopy color and mist density represent qualitative ecological stress indicators; rainfall and "
            "ecosystem resilience cannot be predicted quantitatively without a 3D coupled biosphere-climate GCM."
        ),
    ),
    RegionSpec(
        region_id="pacific_coast",
        name="Pacific Coast",
        subtitle="36.6°N, 121.9°W · Temperate Coastline & Tidal Shelf",
        latitude_deg=36.6,
        longitude_deg=-121.9,
        environment_type="temperate_coastal_margin",
        baseline_temp_c=14.5,
        local_insolation_sensitivity=0.075,
        visual_disclaimer=(
            "Shoreline water level and wave energy visualize equilibrium tidal forcing and simplified thermal/ice "
            "tendencies rather than local bathymetric storm-surge predictions."
        ),
    ),
)


def _annual_mean_insolation_w_m2(
    latitude_deg: float,
    eff_obliquity_deg: float,
    effective_flux_w_m2: float,
    steps: int = 36,
) -> float:
    eps_rad = math.radians(eff_obliquity_deg)
    total = 0.0
    for i in range(steps):
        solar_lon = (2.0 * math.pi * i) / steps
        decl_deg = math.degrees(math.asin(max(-1.0, min(1.0, math.sin(eps_rad) * math.sin(solar_lon)))))
        total += daily_mean_insolation_factor(latitude_deg, decl_deg)
    return (total / steps) * effective_flux_w_m2


def _local_solstice_fluxes(
    lat_deg: float,
    eff_obliquity_deg: float,
    flux_w_m2: float,
) -> tuple[float, float]:
    """Return (local_summer_solstice_flux, local_winter_solstice_flux) respecting hemisphere."""
    summer_decl = eff_obliquity_deg if lat_deg >= 0.0 else -eff_obliquity_deg
    winter_decl = -summer_decl
    return (
        daily_mean_insolation_factor(lat_deg, summer_decl) * flux_w_m2,
        daily_mean_insolation_factor(lat_deg, winter_decl) * flux_w_m2,
    )


def _compute_region(
    spec: RegionSpec,
    snapshot: SimulationSnapshot,
    baseline: SimulationSnapshot,
) -> RegionalImpactReport:
    lat = spec.latitude_deg
    state: PlanetState = snapshot.planet_state

    sim_flux = snapshot.energy_climate.orbit_avg_flux_w_m2 * snapshot.energy_climate.ring_attenuation_factor
    base_flux = baseline.energy_climate.orbit_avg_flux_w_m2 * baseline.energy_climate.ring_attenuation_factor

    sim_eff_obliq = snapshot.axial_tilt.effective_obliquity_deg
    base_eff_obliq = baseline.axial_tilt.effective_obliquity_deg

    sim_annual_ins = _annual_mean_insolation_w_m2(lat, sim_eff_obliq, sim_flux)
    base_annual_ins = _annual_mean_insolation_w_m2(lat, base_eff_obliq, base_flux)

    sim_summer_ins, sim_winter_ins = _local_solstice_fluxes(lat, sim_eff_obliq, sim_flux)
    base_summer_ins, base_winter_ins = _local_solstice_fluxes(lat, base_eff_obliq, base_flux)

    global_temp_delta = (
        snapshot.energy_climate.estimated_surface_temp_k - baseline.energy_climate.estimated_surface_temp_k
    )
    local_ins_delta = sim_annual_ins - base_annual_ins
    reg_temp_delta = global_temp_delta + spec.local_insolation_sensitivity * local_ins_delta
    sim_temp_c = spec.baseline_temp_c + reg_temp_delta

    sim_coriolis = coriolis_parameter(snapshot.rotation.signed_angular_velocity_rad_s, lat)
    base_coriolis = coriolis_parameter(baseline.rotation.signed_angular_velocity_rad_s, lat)

    sim_tidal = snapshot.gravity_tides.relative_tidal_to_baseline
    base_tidal = baseline.gravity_tides.relative_tidal_to_baseline

    # Shared physical & visual parameters
    wind_intensity = max(0.15, min(1.0, 0.35 * snapshot.rotation.relative_spin_rate + 0.15))
    cloud_density = max(0.1, min(0.9, 0.42 if state.physical.atmosphere_pressure_atm > 0.1 else 0.05))
    solar_elev = max(4.0, min(88.0, (90.0 - abs(lat)) + sim_eff_obliq * 0.65))
    solar_scale = max(0.4, min(2.2, 1.0 / max(0.3, state.orbit.semi_major_axis_au)))
    tidal_swell = max(0.15, min(2.6, 0.35 + 0.55 * sim_tidal))

    # Region-specific metrics, visual indicators, and scientific commentary
    extra_metrics: list[RegionalMetric] = []
    changes: list[str] = []
    ice_cover = 0.0
    melt_intensity = max(0.0, min(1.0, (reg_temp_delta + 6.0) / 18.0))
    vegetation_health = 0.85
    coral_vitality = 0.90
    sea_level_offset_m = 0.0

    if spec.region_id == "arctic":
        ice_cover = max(0.02, min(0.98, 1.0 / (1.0 + math.exp((sim_temp_c + 2.0) / 4.5))))
        melt_intensity = max(0.0, min(1.0, (sim_temp_c + 12.0) / 18.0))
        if abs(sim_eff_obliq - base_eff_obliq) >= 3.0:
            changes.append(
                f"Axial tilt ({state.rotation.axial_tilt_deg:.1f} deg) shifts 78 N summer solstice insolation "
                f"to {sim_summer_ins:.0f} W/m^2 (vs {base_summer_ins:.0f} W/m^2 baseline)."
            )
        if abs(global_temp_delta) >= 1.5:
            changes.append(
                f"Planetary radiative shift alters estimated Arctic mean by {reg_temp_delta:+.1f} C (to {sim_temp_c:.1f} C)."
            )
        if len(state.moons) == 0:
            changes.append(
                f"Without the Moon, Arctic tidal forcing comes solely from solar tides ({sim_tidal:.2f}x baseline), "
                "reducing lunar sea-ice fracturing and long-term obliquity stability."
            )
        elif len(state.moons) > 1:
            changes.append(
                f"With {len(state.moons)} moons, equilibrium tidal forcing rises to {sim_tidal:.2f}x baseline, intensifying ice-edge breakup."
            )

    elif spec.region_id == "indian_ocean":
        # Coral thermal bleaching envelope above ~29.5 C or extreme cooling below ~19 C
        thermal_stress = max(0.0, (sim_temp_c - 29.2) / 5.5) + max(0.0, (19.5 - sim_temp_c) / 6.0)
        coral_vitality = max(0.05, min(1.0, 1.0 - thermal_stress))
        ice_cover = 1.0 if sim_temp_c < -2.0 else 0.0
        extra_metrics.append(
            RegionalMetric(
                name="coral_thermal_margin_c",
                label="Margin Below 29.5 C Bleaching",
                baseline_value=round(29.5 - spec.baseline_temp_c, 2),
                simulated_value=round(29.5 - sim_temp_c, 2),
                unit="C",
                delta_value=round(-reg_temp_delta, 2),
                basis="approximate_1d_model",
            )
        )
        if sim_temp_c > 29.5:
            changes.append(
                f"Estimated SST ({sim_temp_c:.1f} C) exceeds the ~29.5 C tropical coral thermal threshold, indicating elevated bleaching stress."
            )
        elif sim_temp_c < 18.0:
            changes.append(
                f"Cooling to {sim_temp_c:.1f} C drops tropical ocean waters below shallow reef-building thresholds."
            )
        if abs(sim_tidal - 1.0) >= 0.2:
            changes.append(
                f"Equilibrium tidal forcing shifts to {sim_tidal:.2f}x baseline, altering reef-lagoon flushing and intertidal exposure."
            )
        if abs(snapshot.rotation.relative_spin_rate - 1.0) >= 0.25 or state.rotation.retrograde:
            changes.append(
                f"Rotation change shifts 12 S Coriolis to {sim_coriolis:.2e} s^-1, altering tropical monsoon and gyre deflection."
            )

    elif spec.region_id == "himalayas":
        # Moist atmospheric lapse rate ~6.5 C/km -> 153.8 m snowline shift per +1 C
        snowline_shift_m = reg_temp_delta * (1000.0 / 6.5)
        ice_cover = max(0.04, min(0.98, 1.0 / (1.0 + math.exp((sim_temp_c - 1.5) / 4.2))))
        melt_intensity = max(0.0, min(1.0, (sim_temp_c + 4.0) / 14.0))
        extra_metrics.append(
            RegionalMetric(
                name="estimated_snowline_shift_m",
                label="Lapse-Rate Snowline Shift",
                baseline_value=0.0,
                simulated_value=round(snowline_shift_m, 0),
                unit="m",
                delta_value=round(snowline_shift_m, 0),
                basis="approximate_1d_model",
            )
        )
        if abs(snowline_shift_m) >= 150.0:
            direction = "upslope (glacier retreat)" if snowline_shift_m > 0 else "downslope (glacier advance)"
            changes.append(
                f"Using ~6.5 C/km lapse scaling, {reg_temp_delta:+.1f} C shifts the equilibrium snowline ~{abs(snowline_shift_m):.0f} m {direction}."
            )
        if abs(sim_eff_obliq - base_eff_obliq) >= 3.0:
            changes.append(
                f"Axial tilt change alters 28 N summer solstice insolation to {sim_summer_ins:.0f} W/m^2 vs {sim_winter_ins:.0f} W/m^2 in winter."
            )

    elif spec.region_id == "amazon":
        # Clausius-Clapeyron saturation vapor pressure scaling (~7% per K)
        cc_vapor_pct = (math.exp(0.068 * reg_temp_delta) - 1.0) * 100.0
        # Vegetation thermal stress envelope outside ~[14 C, 33 C]
        heat_stress = max(0.0, (sim_temp_c - 31.0) / 8.0) + max(0.0, (16.0 - sim_temp_c) / 10.0)
        vegetation_health = max(0.1, min(1.0, 0.92 - heat_stress))
        extra_metrics.append(
            RegionalMetric(
                name="clausius_clapeyron_vapor_pct",
                label="Clausius-Clapeyron Moisture Scaling",
                baseline_value=0.0,
                simulated_value=round(cc_vapor_pct, 1),
                unit="%",
                delta_value=round(cc_vapor_pct, 1),
                basis="approximate_1d_model",
            )
        )
        if abs(reg_temp_delta) >= 1.5:
            changes.append(
                f"Estimated basin temperature shifts by {reg_temp_delta:+.1f} C (to {sim_temp_c:.1f} C); saturation vapor capacity scales by {cc_vapor_pct:+.1f}%."
            )
        if abs(sim_eff_obliq - base_eff_obliq) >= 5.0:
            changes.append(
                f"Obliquity shift ({state.rotation.axial_tilt_deg:.1f} deg) alters equatorial solstice contrast ({sim_summer_ins:.0f} vs {sim_winter_ins:.0f} W/m^2)."
            )
        if abs(snapshot.rotation.relative_spin_rate - 1.0) >= 0.3:
            changes.append(
                f"Modified rotation ({state.rotation.rotation_period_hours:.1f} h) alters Hadley cell width and tropical trade-wind moisture transport."
            )

    elif spec.region_id == "pacific_coast":
        # Qualitative coastal sea-level indicator from tidal forcing + global thermal expansion/ice tendency
        sea_level_offset_m = max(-1.5, min(4.5, (sim_tidal - 1.0) * 0.9 + max(-0.8, global_temp_delta * 0.08)))
        ice_cover = 0.7 if sim_temp_c < -1.5 else 0.0
        extra_metrics.append(
            RegionalMetric(
                name="coastal_sea_level_indicator_m",
                label="Qualitative Tidal/Thermal Level Shift",
                baseline_value=0.0,
                simulated_value=round(sea_level_offset_m, 2),
                unit="m",
                delta_value=round(sea_level_offset_m, 2),
                basis="approximate_1d_model",
            )
        )
        if len(state.moons) == 0:
            changes.append(
                f"Without the Moon, coastal tidal forcing drops to {sim_tidal:.2f}x baseline (solar tides only), shrinking intertidal zones."
            )
        elif len(state.moons) > 1:
            changes.append(
                f"Multiple moons elevate equilibrium tidal forcing to {sim_tidal:.2f}x baseline, intensifying coastal tidal range and shoreline inundation."
            )
        if abs(snapshot.rotation.relative_spin_rate - 1.0) >= 0.25 or state.rotation.retrograde:
            changes.append(
                f"36.6 N Coriolis shifts to {sim_coriolis:.2e} s^-1, modifying Ekman coastal upwelling and eastern-boundary currents."
            )

    if state.rings is not None and state.rings.enabled:
        changes.append(
            f"Planetary rings reduce orbit-averaged solar transmittance (factor {snapshot.energy_climate.ring_attenuation_factor:.2f}) and arc across the sky."
        )

    if not changes:
        changes.append(
            f"Present-day Earth baseline for {spec.name}: seasonal solar flux, tidal forcing, and thermal envelope match reference conditions."
        )

    lat_label = f"{abs(lat):.1f}{'N' if lat >= 0 else 'S'}"
    explanation = (
        f"At {lat_label}, solar geometry fixes seasonal solstice irradiance ({sim_summer_ins:.0f} W/m^2 summer, "
        f"{sim_winter_ins:.0f} W/m^2 winter), while orbital distance ({state.orbit.semi_major_axis_au:.3f} AU) and 1D "
        f"energy balance shift regional temperature by {reg_temp_delta:+.1f} C (to {sim_temp_c:.1f} C). "
        f"Local Coriolis ({sim_coriolis:.2e} s^-1) and tidal forcing ({sim_tidal:.2f}x baseline) are computed directly from planetary spin and gravity."
    )

    is_speculative = (
        spec.region_id == "amazon"
        or abs(reg_temp_delta) > 20.0
        or len(state.moons) > 2
        or state.time_myr >= 50.0
    )
    conf_level = ConfidenceLevel.SPECULATIVE if is_speculative else ConfidenceLevel.APPROXIMATE
    conf_score = 0.34 if is_speculative else 0.58

    metrics = [
        RegionalMetric(
            name="estimated_regional_temp_c",
            label=f"Estimated {spec.name} Temp",
            baseline_value=round(spec.baseline_temp_c, 2),
            simulated_value=round(sim_temp_c, 2),
            unit="C",
            delta_value=round(reg_temp_delta, 2),
            basis="approximate_1d_model",
        ),
        RegionalMetric(
            name="annual_insolation_w_m2",
            label=f"{lat_label} Annual Mean Insolation",
            baseline_value=round(base_annual_ins, 1),
            simulated_value=round(sim_annual_ins, 1),
            unit="W/m^2",
            delta_value=round(sim_annual_ins - base_annual_ins, 1),
            basis="established_geometry",
        ),
        RegionalMetric(
            name="summer_solstice_w_m2",
            label=f"{lat_label} Local Summer Solstice",
            baseline_value=round(base_summer_ins, 1),
            simulated_value=round(sim_summer_ins, 1),
            unit="W/m^2",
            delta_value=round(sim_summer_ins - base_summer_ins, 1),
            basis="established_geometry",
        ),
        RegionalMetric(
            name="winter_solstice_w_m2",
            label=f"{lat_label} Local Winter Solstice",
            baseline_value=round(base_winter_ins, 1),
            simulated_value=round(sim_winter_ins, 1),
            unit="W/m^2",
            delta_value=round(sim_winter_ins - base_winter_ins, 1),
            basis="established_geometry",
        ),
        RegionalMetric(
            name="coriolis_local_s_inv",
            label=f"{lat_label} Coriolis Parameter",
            baseline_value=base_coriolis,
            simulated_value=sim_coriolis,
            unit="s^-1",
            delta_value=sim_coriolis - base_coriolis,
            basis="established_geometry",
        ),
        RegionalMetric(
            name="tidal_forcing_x_baseline",
            label="Equilibrium Tidal Forcing",
            baseline_value=round(base_tidal, 3),
            simulated_value=round(sim_tidal, 3),
            unit="x_baseline",
            delta_value=round(sim_tidal - base_tidal, 3),
            basis="established_geometry",
        ),
        *extra_metrics,
    ]

    uncertainties = [
        f"Regional temperature uses a linearized 1D radiative forcing sensitivity anchored at {spec.baseline_temp_c:.1f} C.",
        "Omits 3D ocean currents, cloud feedbacks, and local topography-driven microclimates.",
    ]
    if spec.region_id == "amazon":
        uncertainties.append(
            "Tropical precipitation and rainforest dieback thresholds depend strongly on 3D monsoon dynamics and ecological adaptation."
        )
    elif spec.region_id in ("indian_ocean", "pacific_coast"):
        uncertainties.append(
            "Local coastal tide range and wave height depend on shelf bathymetry and basin resonance beyond equilibrium tidal forcing."
        )

    return RegionalImpactReport(
        region_id=spec.region_id,
        name=spec.name,
        subtitle=spec.subtitle,
        latitude_deg=spec.latitude_deg,
        longitude_deg=spec.longitude_deg,
        environment_type=spec.environment_type,
        calculated_metrics=metrics,
        qualitative_visual_state=RegionalVisualState(
            ice_cover_fraction=round(ice_cover, 3),
            melt_water_intensity=round(melt_intensity, 3),
            wind_intensity=round(wind_intensity, 3),
            cloud_density=round(cloud_density, 3),
            solar_elevation_deg=round(solar_elev, 1),
            solar_apparent_scale=round(solar_scale, 3),
            tidal_swell_scale=round(tidal_swell, 3),
            rings_visible_in_sky=bool(state.rings and state.rings.enabled),
            moon_count=len(state.moons),
            vegetation_health=round(vegetation_health, 3),
            coral_vitality=round(coral_vitality, 3),
            sea_level_offset_m=round(sea_level_offset_m, 3),
        ),
        expected_changes=changes,
        explanation=explanation,
        visual_disclaimer=spec.visual_disclaimer,
        confidence=ScientificConfidence(
            level=conf_level,
            score=conf_score,
            basis="Exact regional solar/Coriolis/tidal physics paired with 1D thermal sensitivity scaling.",
            uncertainties=uncertainties,
        ),
    )


def compute_regional_impacts(
    snapshot: SimulationSnapshot,
    baseline: SimulationSnapshot | None = None,
) -> dict[str, RegionalImpactReport]:
    """Compute deterministic regional impact reports for all five geographical locations."""
    from sim.engine import simulate_planet

    base_snap = baseline or simulate_planet(PlanetState())
    return {
        spec.region_id: _compute_region(spec, snapshot, base_snap)
        for spec in REGION_SPECS
    }
