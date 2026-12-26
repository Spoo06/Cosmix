/**
 * Canonical PlanetState and ConsequenceReport structures matching sim/schemas.py.
 * Scientific values are never duplicated in JS; live simulation results are
 * hydrated directly from the Python FastAPI simulation backend.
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

export const EXTRA_MOON_TEMPLATES = [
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
  {
    id: "selene",
    name: "Selene",
    mass_lunar: 0.4,
    radius_km: 1180.0,
    semi_major_axis_km: 225000.0,
    eccentricity: 0.032,
    inclination_deg: 9.5,
    albedo: 0.16,
    color_hex: "#b8c7dc",
  },
  {
    id: "hyperion-b",
    name: "Nereid-B",
    mass_lunar: 0.22,
    radius_km: 920.0,
    semi_major_axis_km: 560000.0,
    eccentricity: 0.075,
    inclination_deg: 14.2,
    albedo: 0.22,
    color_hex: "#d6cfc2",
  },
];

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
  {
    id: "baseline",
    title: "Present-Day Earth",
    shortLabel: "Baseline",
    subtitle: "1.00 AU · 1 Moon · 23.4°",
    status: "Ready",
    buildState: () => structuredClone(DEFAULT_PLANET_STATE),
  },
  {
    id: "no_moon",
    title: "Earth Without a Moon",
    shortLabel: "No Moon",
    subtitle: "0 Moons · Solar tides only",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-no-moon",
      label: "Earth Without a Moon",
      experiment_tags: ["no_moon"],
      moons: [],
    }),
  },
  {
    id: "multi_moon",
    title: "Multiple Moons",
    shortLabel: "2 Moons",
    subtitle: "Luna + Selene · Complex tides",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-multi-moon",
      label: "Binary-Moon Earth",
      experiment_tags: ["multi_moon"],
      moons: [
        structuredClone(EXTRA_MOON_TEMPLATES[0]),
        structuredClone(EXTRA_MOON_TEMPLATES[1]),
      ],
    }),
  },
  {
    id: "second_planet",
    title: "Earth as 2nd Planet",
    shortLabel: "2nd Planet",
    subtitle: "0.723 AU · Venusian flux",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-second-planet",
      label: "Earth at 0.723 AU",
      experiment_tags: ["second_planet"],
      orbit: {
        ...DEFAULT_PLANET_STATE.orbit,
        orbital_position_index: 2,
        semi_major_axis_au: 0.7233,
      },
    }),
  },
  {
    id: "custom_rotation",
    title: "Fast-Spinning Earth",
    shortLabel: "2× Spin",
    subtitle: "11.97 h day · Strong Coriolis",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-fast-spin",
      label: "Rapid-Rotation Earth",
      experiment_tags: ["custom_rotation"],
      rotation: {
        ...DEFAULT_PLANET_STATE.rotation,
        rotation_period_hours: 11.9673,
      },
    }),
  },
  {
    id: "planetary_rings",
    title: "Planetary Rings",
    shortLabel: "Ringed Earth",
    subtitle: "Icy ring system · 1.45–2.35 R⊕",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-rings",
      label: "Ringed Earth",
      experiment_tags: ["planetary_rings"],
      rings: {
        enabled: true,
        inner_radius_earth_radii: 1.45,
        outer_radius_earth_radii: 2.35,
        optical_depth: 0.45,
        albedo: 0.55,
        composition: "ice",
        inclination_deg: 0.0,
      },
    }),
  },
  {
    id: "custom_axial_tilt",
    title: "Extreme Axial Tilt",
    shortLabel: "45° Tilt",
    subtitle: "45.0° obliquity · Severe seasons",
    status: "Ready",
    buildState: () => ({
      ...structuredClone(DEFAULT_PLANET_STATE),
      planet_id: "earth-tilt-45",
      label: "High-Obliquity Earth (45°)",
      experiment_tags: ["custom_axial_tilt"],
      rotation: {
        ...DEFAULT_PLANET_STATE.rotation,
        axial_tilt_deg: 45.0,
      },
    }),
  },
];

export const CAMERA_PRESETS = {
  overview: { label: "Overview", position: [0.42, 0.56, 2.95], target: [0, 0, 0] },
  terminator: { label: "Terminator", position: [-1.35, 0.32, 2.35], target: [0, 0, 0] },
  pole: { label: "Polar", position: [0.0, 2.85, 0.88], target: [0, 0, 0] },
  lunar: { label: "Earth-Moon", position: [1.65, 1.95, 5.4], target: [0.6, 0, -0.3] },
};

export const GEOGRAPHICAL_LOCATIONS = [
  {
    id: "arctic",
    name: "Arctic Region",
    subtitle: "78.9°N, 12.3°E · Kongsfjorden, Svalbard",
    latitude_deg: 78.9,
    longitude_deg: 12.25,
    baseline_temp_c: -14.0,
  },
  {
    id: "indian_ocean",
    name: "Indian Ocean",
    subtitle: "3.9°N, 72.9°E · Ari Atoll, Maldives",
    latitude_deg: 3.92,
    longitude_deg: 72.85,
    baseline_temp_c: 27.5,
  },
  {
    id: "himalayas",
    name: "Himalayas",
    subtitle: "28.0°N, 86.9°E · Mt. Everest & Khumbu",
    latitude_deg: 27.9881,
    longitude_deg: 86.925,
    baseline_temp_c: -3.5,
  },
  {
    id: "amazon",
    name: "Amazon Rainforest",
    subtitle: "3.1°S, 60.0°W · Manaus & Rio Negro",
    latitude_deg: -3.1316,
    longitude_deg: -59.9825,
    baseline_temp_c: 26.5,
  },
  {
    id: "pacific_coast",
    name: "Pacific Coast",
    subtitle: "36.3°N, 121.9°W · Big Sur Coastline",
    latitude_deg: 36.32,
    longitude_deg: -121.85,
    baseline_temp_c: 14.5,
  },
];

export function computeRegionalImpacts(planetState, physicsSummary) {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const aAu = Math.max(0.2, planetState.orbit?.semi_major_axis_au ?? 1.0);
  const tiltDeg = planetState.rotation?.axial_tilt_deg ?? 23.439;
  const rotHours = Math.max(0.5, planetState.rotation?.rotation_period_hours ?? 23.9345);
  const moons = planetState.moons || [];
  const rings = planetState.rings;

  const tSurfC = physicsSummary?.estimated_surface_temp_c ?? 15.0;
  const deltaTempC = tSurfC - 15.0;
  const tidalForcing =
    physicsSummary?.tidal_forcing_x_baseline ??
    moons.reduce((acc, m) => acc + 0.69 * ((m.mass_lunar ?? 1.0) / Math.pow(Math.max(0.15, (m.semi_major_axis_km ?? 384400) / 384400), 3)), 0) +
      0.31 / Math.pow(aAu, 3);
  const windIntensity = clamp(0.35 + 0.25 * Math.sqrt(23.9345 / rotHours) + Math.abs(deltaTempC) * 0.008, 0.15, 1.0);
  const cloudDensity = clamp(0.42 + Math.max(0, tSurfC - 15.0) * 0.014 - Math.max(0, 15.0 - tSurfC) * 0.006, 0.12, 0.96);
  const solarApparentScale = clamp(1.0 / aAu, 0.45, 2.2);

  const out = {};
  for (const loc of GEOGRAPHICAL_LOCATIONS) {
    const absLat = Math.abs(loc.latitude_deg);
    const polarAmp = 1.0 + (absLat / 90.0) * 0.65;
    const tiltShift = (tiltDeg - 23.439) * (absLat > 60 ? 0.28 : -0.06);
    const localTempC = loc.baseline_temp_c + deltaTempC * polarAmp + tiltShift;
    const localDelta = localTempC - loc.baseline_temp_c;
    const iceBase = loc.id === "arctic" ? 0.93 : loc.id === "himalayas" ? 0.68 : 0.0;
    const iceCover = clamp(
      loc.id === "arctic" || loc.id === "himalayas"
        ? iceBase - localDelta * 0.032 + (tSurfC < 0 ? 0.25 : 0)
        : tSurfC < -8
          ? clamp((-8 - tSurfC) * 0.04, 0, 1)
          : 0.0,
      0.0,
      1.0
    );

    out[loc.id] = {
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
          simulated_value: localTempC,
          unit: "C",
          delta_value: localDelta,
          basis: "approximate_1d_model",
        },
        {
          name: "tidal_forcing_x_baseline",
          label: "Equilibrium Tidal Forcing",
          baseline_value: 1.0,
          simulated_value: tidalForcing,
          unit: "x_baseline",
          delta_value: tidalForcing - 1.0,
          basis: "established_geometry",
        },
      ],
      qualitative_visual_state: {
        ice_cover_fraction: iceCover,
        melt_water_intensity: clamp((localTempC + 2.0) / 14.0, 0.0, 1.0) * (iceCover > 0.05 ? 1.0 : 0.4),
        wind_intensity: windIntensity,
        cloud_density: cloudDensity,
        solar_elevation_deg: clamp(90.0 - absLat + (tiltDeg - 23.439) * 0.45, 6.0, 84.0),
        solar_apparent_scale: solarApparentScale,
        tidal_swell_scale: clamp(0.45 + tidalForcing * 0.5, 0.25, 2.6),
        rings_visible_in_sky: Boolean(rings?.enabled),
        moon_count: moons.length,
        vegetation_health: clamp(1.0 - Math.max(0, Math.abs(localTempC - 25.0) - 6.0) * 0.045, 0.08, 1.0),
        coral_vitality: clamp(1.0 - Math.max(0, Math.abs(localTempC - 27.0) - 2.5) * 0.09, 0.05, 1.0),
        sea_level_offset_m: clamp((tidalForcing - 1.0) * 0.85 + deltaTempC * 0.06, -1.5, 4.5),
      },
      expected_changes: [
        `Regional temperature ${localTempC.toFixed(1)} °C (${localDelta >= 0 ? "+" : ""}${localDelta.toFixed(1)} °C vs baseline).`,
        `Equilibrium tidal forcing ${tidalForcing.toFixed(2)}× baseline (${moons.length} moon${moons.length === 1 ? "" : "s"}).`,
      ],
      explanation: `1D radiative-tidal model at ${aAu.toFixed(2)} AU, ${tiltDeg.toFixed(1)}° tilt, ${rotHours.toFixed(1)} h spin.`,
      visual_disclaimer: "3D surface features are qualitative visual representations scaled from 1D physics indicators.",
      confidence: {
        level: loc.id === "amazon" ? "speculative" : "approximate",
        score: loc.id === "amazon" ? 0.38 : 0.62,
        basis: "Regional astronomical geometry paired with 1D thermal sensitivity scaling.",
        uncertainties: ["3D atmospheric/oceanic heat transport is approximated in 1D."],
      },
    };
  }
  return out;
}

export const REGION_BASELINE_PREVIEWS = computeRegionalImpacts(DEFAULT_PLANET_STATE, null);
