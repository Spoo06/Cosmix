/**
 * Canonical PlanetState and ConsequenceReport structures matching sim/schemas.py.
 * Scientific values are never duplicated in JS; Phase 5/6 will hydrate these
 * directly from the Python FastAPI simulation backend.
 */

export const DEFAULT_PLANET_STATE = {
  planet_id: "earth-baseline",
  label: "Present-Day Earth",
  time_myr: 0.0,
  experiment_tags: ["baseline"],
  physical: {
    mass_earth: 1.0,
    radius_earth: 1.0,
    surface_albedo: 0.3,
    ocean_coverage_fraction: 0.71,
    atmosphere_pressure_atm: 1.0,
    greenhouse_factor: 1.0,
  },
  orbit: {
    orbital_position_index: 3,
    semi_major_axis_au: 1.0,
    eccentricity: 0.0167,
    solar_luminosity_solar: 1.0,
  },
  rotation: {
    rotation_period_hours: 23.9345,
    axial_tilt_deg: 23.439,
    retrograde: false,
  },
  moons: [
    {
      id: "luna",
      name: "Moon",
      mass_lunar: 1.0,
      radius_km: 1737.4,
      semi_major_axis_km: 384400.0,
      eccentricity: 0.0549,
      inclination_deg: 5.145,
      albedo: 0.12,
      color_hex: "#c9ccd1",
    },
  ],
  rings: null,
};

export const CONSEQUENCE_DOMAINS = [
  { key: "atmosphere", label: "Atmosphere", status: "1.00 atm · Nominal N₂/O₂ envelope" },
  { key: "oceans", label: "Oceans", status: "71% coverage · Lunar-solar tidal baseline" },
  { key: "climate", label: "Climate", status: "1.00 AU · Temperate radiative balance" },
  { key: "winds", label: "Winds", status: "23.93 h spin · 3-cell baroclinic circulation" },
  { key: "ice_coverage", label: "Ice Coverage", status: "23.4° tilt · Polar cap equilibrium" },
  { key: "biodiversity", label: "Biodiversity", status: "Baseline ecological envelope" },
  { key: "habitability", label: "Habitability", status: "Reference terrestrial baseline" },
];

export const EXPERIMENT_SLOTS = [
  { id: "no_moon", title: "Earth Without a Moon", status: "Not implemented" },
  { id: "multi_moon", title: "Multiple Moons", status: "Not implemented" },
  { id: "second_planet", title: "Earth as 2nd Planet", status: "Not implemented" },
  { id: "custom_rotation", title: "Modified Rotation Rate", status: "Not implemented" },
  { id: "planetary_rings", title: "Planetary Rings", status: "Not implemented" },
  { id: "custom_axial_tilt", title: "Modified Axial Tilt", status: "Not implemented" },
];

export const CAMERA_PRESETS = {
  overview: { label: "Overview", position: [0.42, 0.56, 2.72], target: [0, 0, 0] },
  terminator: { label: "Terminator", position: [-1.25, 0.3, 2.2], target: [0, 0, 0] },
  pole: { label: "Polar", position: [0.0, 2.75, 0.85], target: [0, 0, 0] },
  lunar: { label: "Earth-Moon", position: [1.5, 1.85, 5.2], target: [0.65, 0, -0.35] },
};

export const GEOGRAPHICAL_LOCATIONS = [
  {
    id: "arctic",
    name: "Arctic Region",
    subtitle: "78°N, 15°E · Polar Sea-Ice & Fjord",
    latitude_deg: 78.0,
    longitude_deg: 15.0,
    baseline_temp_c: -14.0,
  },
  {
    id: "indian_ocean",
    name: "Indian Ocean",
    subtitle: "12°S, 76°E · Coral Reef & Tropical Basin",
    latitude_deg: -12.0,
    longitude_deg: 76.0,
    baseline_temp_c: 27.5,
  },
  {
    id: "himalayas",
    name: "Himalayas",
    subtitle: "28°N, 86.9°E · Alpine Glacier Range",
    latitude_deg: 28.0,
    longitude_deg: 86.9,
    baseline_temp_c: -3.5,
  },
  {
    id: "amazon",
    name: "Amazon Rainforest",
    subtitle: "3.4°S, 62.2°W · Tropical River Basin",
    latitude_deg: -3.4,
    longitude_deg: -62.2,
    baseline_temp_c: 26.5,
  },
  {
    id: "pacific_coast",
    name: "Pacific Coast",
    subtitle: "36.6°N, 121.9°W · Coastal Tidal Shelf",
    latitude_deg: 36.6,
    longitude_deg: -121.9,
    baseline_temp_c: 14.5,
  },
];

function makeBaselinePreview(loc, extras = {}) {
  return {
    region_id: loc.id,
    name: loc.name,
    subtitle: loc.subtitle,
    latitude_deg: loc.latitude_deg,
    longitude_deg: loc.longitude_deg,
    environment_type: loc.id,
    calculated_metrics: [
      {
        name: "estimated_regional_temp_c",
        label: `Estimated ${loc.name} Temp`,
        baseline_value: loc.baseline_temp_c,
        simulated_value: loc.baseline_temp_c,
        unit: "C",
        delta_value: 0.0,
        basis: "approximate_1d_model",
      },
      {
        name: "tidal_forcing_x_baseline",
        label: "Equilibrium Tidal Forcing",
        baseline_value: 1.0,
        simulated_value: 1.0,
        unit: "x_baseline",
        delta_value: 0.0,
        basis: "established_geometry",
      },
    ],
    qualitative_visual_state: {
      ice_cover_fraction: loc.id === "arctic" ? 0.93 : loc.id === "himalayas" ? 0.68 : 0.0,
      melt_water_intensity: 0.0,
      wind_intensity: 0.5,
      cloud_density: 0.42,
      solar_elevation_deg: 42.0,
      solar_apparent_scale: 1.0,
      tidal_swell_scale: 0.9,
      rings_visible_in_sky: false,
      moon_count: 1,
      vegetation_health: 0.85,
      coral_vitality: 0.9,
      sea_level_offset_m: 0.0,
      ...extras,
    },
    expected_changes: [
      `Present-day Earth baseline for ${loc.name}. Connect Python backend on port 8000 for live regional calculations.`,
    ],
    explanation: `Baseline reference state for ${loc.name}.`,
    visual_disclaimer:
      "3D surface features are qualitative visual representations scaled from 1D physics indicators.",
    confidence: {
      level: loc.id === "amazon" ? "speculative" : "approximate",
      score: loc.id === "amazon" ? 0.34 : 0.58,
      basis: "Regional astronomical geometry paired with 1D thermal sensitivity scaling.",
      uncertainties: ["Connect Python backend to compute live regional uncertainties."],
    },
  };
}

export const REGION_BASELINE_PREVIEWS = Object.fromEntries(
  GEOGRAPHICAL_LOCATIONS.map((loc) => [loc.id, makeBaselinePreview(loc)])
);

export const ARCTIC_BASELINE_PREVIEW = REGION_BASELINE_PREVIEWS.arctic;
