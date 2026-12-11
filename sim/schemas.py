"""Canonical COSMIX data schemas shared across simulation, MCP, Blender, and UI."""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class ExperimentPreset(str, Enum):
    """Supported flagship experiments and custom combinations."""

    BASELINE = "baseline"
    NO_MOON = "no_moon"
    MULTI_MOON = "multi_moon"
    SECOND_PLANET = "second_planet"
    CUSTOM_ROTATION = "custom_rotation"
    PLANETARY_RINGS = "planetary_rings"
    CUSTOM_AXIAL_TILT = "custom_axial_tilt"
    CUSTOM = "custom"


class ConfidenceLevel(str, Enum):
    """Epistemic confidence tier for simulation outputs."""

    ESTABLISHED = "established"
    APPROXIMATE = "approximate"
    SPECULATIVE = "speculative"


class ScientificConfidence(BaseModel):
    """Structured confidence metadata accompanying every scientific claim."""

    level: ConfidenceLevel
    score: float = Field(ge=0.0, le=1.0, description="Normalized confidence score in [0, 1].")
    basis: str = Field(min_length=1, description="Physical law or model basis for the estimate.")
    uncertainties: list[str] = Field(
        default_factory=list,
        description="Explicit model assumptions, omitted feedbacks, or regime limits.",
    )


class MoonBody(BaseModel):
    """Single natural satellite orbiting the simulated Earth."""

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    mass_lunar: float = Field(default=1.0, gt=0.0, description="Mass in Earth-Moon units (1.0 = Luna).")
    radius_km: float = Field(default=1737.4, gt=0.0)
    semi_major_axis_km: float = Field(default=384400.0, gt=6371.0)
    eccentricity: float = Field(default=0.0549, ge=0.0, lt=1.0)
    inclination_deg: float = Field(default=5.145, ge=0.0, le=180.0)
    albedo: float = Field(default=0.12, ge=0.0, le=1.0)
    color_hex: str = Field(default="#c9ccd1", pattern=r"^#[0-9a-fA-F]{6}$")


def default_luna() -> MoonBody:
    """Return baseline Earth's Moon."""
    return MoonBody(id="luna", name="Moon")


class RingSystem(BaseModel):
    """Planetary ring system surrounding Earth."""

    enabled: bool = True
    inner_radius_earth_radii: float = Field(default=1.45, ge=1.05)
    outer_radius_earth_radii: float = Field(default=2.35, gt=1.05)
    optical_depth: float = Field(default=0.45, ge=0.01, le=3.0)
    albedo: float = Field(default=0.55, ge=0.0, le=1.0)
    composition: Literal["ice", "silicate", "mixed"] = "ice"
    inclination_deg: float = Field(default=0.0, ge=0.0, le=90.0)

    @model_validator(mode="after")
    def validate_radial_bounds(self) -> RingSystem:
        if self.outer_radius_earth_radii <= self.inner_radius_earth_radii:
            raise ValueError("outer_radius_earth_radii must exceed inner_radius_earth_radii")
        return self


class OrbitalParameters(BaseModel):
    """Heliocentric orbital configuration."""

    orbital_position_index: int = Field(
        default=3, ge=1, le=8, description="Planet index from the Sun (3 = Earth, 2 = Venus orbit)."
    )
    semi_major_axis_au: float = Field(default=1.0, gt=0.05, le=50.0)
    eccentricity: float = Field(default=0.0167, ge=0.0, lt=0.95)
    solar_luminosity_solar: float = Field(default=1.0, gt=0.1, le=10.0)


class RotationParameters(BaseModel):
    """Planetary spin and obliquity configuration."""

    rotation_period_hours: float = Field(default=23.9345, gt=0.5, le=10000.0)
    axial_tilt_deg: float = Field(default=23.439, ge=0.0, le=180.0)
    retrograde: bool = False


class PhysicalParameters(BaseModel):
    """Bulk planetary, surface, and atmospheric baselines."""

    mass_earth: float = Field(default=1.0, gt=0.05, le=20.0)
    radius_earth: float = Field(default=1.0, gt=0.2, le=5.0)
    surface_albedo: float = Field(default=0.30, ge=0.0, le=1.0)
    ocean_coverage_fraction: float = Field(default=0.71, ge=0.0, le=1.0)
    atmosphere_pressure_atm: float = Field(default=1.0, ge=0.0, le=100.0)
    greenhouse_factor: float = Field(default=1.0, ge=0.0, le=10.0)


class PlanetState(BaseModel):
    """Canonical planetary state consumed by simulation, MCP, Blender, and 3D UI."""

    planet_id: str = Field(default="earth-baseline", min_length=1)
    label: str = Field(default="Present-Day Earth", min_length=1)
    time_myr: float = Field(
        default=0.0,
        ge=0.0,
        description="Elapsed simulation epoch in millions of years from present.",
    )
    experiment_tags: list[ExperimentPreset] = Field(default_factory=lambda: [ExperimentPreset.BASELINE])
    physical: PhysicalParameters = Field(default_factory=PhysicalParameters)
    orbit: OrbitalParameters = Field(default_factory=OrbitalParameters)
    rotation: RotationParameters = Field(default_factory=RotationParameters)
    moons: list[MoonBody] = Field(default_factory=lambda: [default_luna()])
    rings: RingSystem | None = None


class ConsequenceDomain(str, Enum):
    """The seven planetary consequence domains."""

    ATMOSPHERE = "atmosphere"
    OCEANS = "oceans"
    CLIMATE = "climate"
    WINDS = "winds"
    BIODIVERSITY = "biodiversity"
    ICE_COVERAGE = "ice_coverage"
    HABITABILITY = "habitability"


class ConsequenceMetric(BaseModel):
    """Quantitative comparison metric for a consequence domain."""

    name: str = Field(min_length=1)
    baseline_value: float
    simulated_value: float
    unit: str = Field(min_length=1)
    delta_percent: float | None = None


class DomainConsequence(BaseModel):
    """Predicted planetary consequence for a single domain with confidence metadata."""

    domain: ConsequenceDomain
    summary: str = Field(min_length=1)
    severity: Literal["negligible", "minor", "moderate", "major", "extreme"]
    metrics: list[ConsequenceMetric] = Field(default_factory=list)
    confidence: ScientificConfidence
    model_notes: str | None = None


class ConsequenceReport(BaseModel):
    """Complete planetary consequence report returned by the simulation engine."""

    planet_id: str = Field(min_length=1)
    time_myr: float = Field(ge=0.0)
    applied_modifications: list[str] = Field(default_factory=list)
    habitability_index: float = Field(ge=0.0, le=1.0)
    domains: dict[ConsequenceDomain, DomainConsequence]
    overall_confidence: ScientificConfidence
    key_uncertainties: list[str] = Field(default_factory=list)
    model_version: str = Field(default="0.1.0")

    @model_validator(mode="after")
    def validate_all_domains_present(self) -> ConsequenceReport:
        missing = set(ConsequenceDomain) - set(self.domains.keys())
        if missing:
            missing_names = ", ".join(sorted(d.value for d in missing))
            raise ValueError(f"ConsequenceReport missing required domains: {missing_names}")
        for key, value in self.domains.items():
            if value.domain != key:
                raise ValueError(f"Domain key {key.value} does not match entry domain {value.domain.value}")
        return self
