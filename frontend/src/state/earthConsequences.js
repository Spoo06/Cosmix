import { DEFAULT_PLANET_STATE } from "./planetDefaults.js";

export const SEASON_PRESETS = [
  { id: "default", label: "Oblique Sun", angleDeg: null, desc: "Default oblique studio lighting" },
  { id: "vernal", label: "Equinox", angleDeg: 90, desc: "Equal 12h illumination from pole to pole" },
  { id: "n_solstice", label: "N. Solstice", angleDeg: 0, desc: "North Pole tilted toward the Sun" },
  { id: "autumnal", label: "Autumnal", angleDeg: 270, desc: "Equal illumination (opposite orbital side)" },
  { id: "s_solstice", label: "S. Solstice", angleDeg: 180, desc: "North Pole tilted away from the Sun" },
];

export const MODEL_TIME_MILESTONES = [
  {
    myr: 0,
    label: "0 Myr (Present)",
    note: "Reference solar luminosity (1.000 L☉) and current lunar orbital configuration.",
  },
  {
    myr: 10,
    label: "+10 Myr",
    note: "Obliquity-drift threshold: without a massive moon (<0.15 M☽), chaotic spin-axis drift risk activates.",
  },
  {
    myr: 50,
    label: "+50 Myr",
    note: "Secular orbital & carbon-weathering feedbacks accumulate; habitability confidence shifts to Speculative.",
  },
  {
    myr: 100,
    label: "+100 Myr",
    note: "Main-sequence solar luminosity ~+0.88% brighter; overall report confidence shifts to Speculative.",
  },
  {
    myr: 500,
    label: "+500 Myr",
    note: "Solar luminosity ~+4.6% higher (Gough 1981 scaling); unmodeled carbonate-silicate weathering limits precision.",
  },
  {
    myr: 1000,
    label: "+1000 Myr (+1 Gyr)",
    note: "Solar luminosity ~+9.6% higher; moist-greenhouse risk cannot be resolved reliably by 1D radiative box models.",
  },
];

function formatRegimeText(str) {
  if (!str) return "Baseline nominal";
  return str.replace(/_/g, " ");
}

function getBaselineSummaryDefaults() {
  return {
    estimated_surface_temp_c: 14.9,
    estimated_surface_temp_k: 288.0,
    equilibrium_temp_k: 254.6,
    solar_flux_w_m2: 1361.2,
    relative_tidal_to_baseline: 1.0,
    lunar_tidal_fraction: 0.686,
    polar_circle_latitude_deg: 66.56,
    coriolis_45deg_s_inv: 1.031e-4,
    equatorial_velocity_m_s: 465.1,
    solar_day_hours: 24.0,
    orbital_period_days: 365.256,
    habitability_index: 0.98,
  };
}

/**
 * Derive exact latitudinal & geometric boundaries directly from PlanetState
 * (always mathematically valid even before Python telemetry arrives).
 */
export function getGeometricBoundaries(planetState) {
  const tilt = planetState.rotation?.axial_tilt_deg ?? 23.439;
  const effObliquity = Math.min(tilt, 180 - tilt);
  const polarCircleLat = Math.max(0, 90 - effObliquity);
  const tropicLat = effObliquity;
  const moonCount = planetState.moons?.length ?? 0;
  const totalLunarMass = (planetState.moons || []).reduce((acc, m) => acc + (m.mass_lunar ?? 1), 0);
  const baseHours = DEFAULT_PLANET_STATE.rotation.rotation_period_hours;
  const periodHours = planetState.rotation?.rotation_period_hours ?? baseHours;
  const relSpin = baseHours / Math.max(0.5, periodHours);

  return {
    tiltDeg: tilt,
    effObliquity,
    polarCircleLat,
    tropicLat,
    moonCount,
    totalLunarMass,
    relSpin,
    retrograde: Boolean(planetState.rotation?.retrograde),
  };
}

/**
 * Build the 6 Earth Consequence Mode categories:
 * Climate, Oceans, Atmosphere (quantitative from Python sim when online)
 * + Ecosystems, Wildlife, Human Impact (explicitly labelled qualitative explanations).
 */
export function buildConsequenceCategories(planetState, physicsSummary, consequenceReport) {
  const geom = getGeometricBoundaries(planetState);
  const domains = consequenceReport?.domains || {};
  const hasSim = Boolean(physicsSummary && consequenceReport);

  const tempC = physicsSummary?.estimated_surface_temp_c;
  const flux = physicsSummary?.solar_flux_w_m2;
  const tidalRel = physicsSummary?.relative_tidal_to_baseline;
  const lunarFrac = physicsSummary?.lunar_tidal_fraction;
  const solarDay = physicsSummary?.solar_day_hours;
  const coriolis45 = physicsSummary?.coriolis_45deg_s_inv;
  const iceTendency = physicsSummary?.ice_tendency;
  const climateRegime = physicsSummary?.climate_regime;
  const circRegime = physicsSummary?.circulation_regime;
  const obliquityRisk = physicsSummary?.obliquity_stability_risk;

  // 1. Climate
  const climateConf = domains.climate?.confidence?.level || "approximate";
  const climateFacts = [];
  if (hasSim) {
    climateFacts.push(
      `Solar flux: ${flux.toFixed(1)} W/m² (${((flux / 1361.2) * 100).toFixed(0)}% of present Earth).`,
      `1D surface estimate: ${tempC.toFixed(1)} °C (${physicsSummary.estimated_surface_temp_k.toFixed(1)} K); regime: ${formatRegimeText(climateRegime)}.`,
      `Cryosphere tendency: ${formatRegimeText(iceTendency)}; polar circle at ±${geom.polarCircleLat.toFixed(1)}° latitude.`
    );
    if (planetState.rings?.enabled && physicsSummary.ring_attenuation_factor != null) {
      climateFacts.push(
        `Ring shading transmits ${(physicsSummary.ring_attenuation_factor * 100).toFixed(1)}% of annual orbit-averaged sunlight.`
      );
    }
  } else {
    climateFacts.push(
      `Orbital semi-major axis set to ${planetState.orbit.semi_major_axis_au.toFixed(2)} AU; polar circle geometry at ±${geom.polarCircleLat.toFixed(1)}°.`,
      "Connect the FastAPI backend on port 8000 to compute radiative equilibrium and 1D Eddington surface temperatures."
    );
  }

  // 2. Oceans
  const oceanConf = domains.oceans?.confidence?.level || (geom.moonCount <= 1 ? "established" : "approximate");
  const oceanFacts = [];
  if (hasSim) {
    oceanFacts.push(
      `Equilibrium tidal forcing is ${tidalRel.toFixed(2)}× baseline Earth (${(lunarFrac * 100).toFixed(1)}% lunar, ${((1 - lunarFrac) * 100).toFixed(1)}% solar).`,
      domains.oceans?.summary || "Ocean tidal state computed from quadrupole lunar-solar forcing."
    );
    if (physicsSummary.tidal_stability_notes?.length) {
      oceanFacts.push(...physicsSummary.tidal_stability_notes);
    }
  } else {
    oceanFacts.push(
      geom.moonCount === 0
        ? "No natural satellites: lunar tides vanish, leaving only solar tidal forcing (~31% of baseline Earth)."
        : `${geom.moonCount} satellite(s) configured across ${Math.round(planetState.physical.ocean_coverage_fraction * 100)}% ocean surface coverage.`
    );
  }

  // 3. Atmosphere
  const atmConf = domains.atmosphere?.confidence?.level || "approximate";
  const atmFacts = [];
  if (hasSim) {
    atmFacts.push(
      domains.atmosphere?.summary || `Surface pressure ${planetState.physical.atmosphere_pressure_atm.toFixed(2)} atm.`,
      `Coriolis @ 45°: ${coriolis45.toExponential(2)} s⁻¹ (${(physicsSummary.relative_spin_rate ?? geom.relSpin).toFixed(2)}× spin); circulation shifts toward ${formatRegimeText(circRegime)}.`,
      `Solar day length: ${solarDay !== null && solarDay !== undefined ? `${solarDay.toFixed(2)} h` : "1:1 tidally synchronized"}.`
    );
  } else {
    atmFacts.push(
      `Surface pressure ${planetState.physical.atmosphere_pressure_atm.toFixed(2)} atm; greenhouse factor ${(planetState.physical.greenhouse_factor ?? 1).toFixed(2)}×.`,
      `Sidereal spin ${planetState.rotation.rotation_period_hours.toFixed(1)} h (${geom.retrograde ? "retrograde" : "prograde"}).`
    );
  }

  // 4. Ecosystems (Qualitative only — never fabricated)
  const ecoBullets = [];
  if (geom.moonCount === 0) {
    ecoBullets.push(
      "Reduced intertidal mixing (~31% tidal forcing) shrinks coastal tidal flats and weakens nutrient exchange between estuaries and continental shelves."
    );
    if (planetState.time_myr >= 10 || geom.totalLunarMass < 0.15) {
      ecoBullets.push(
        "Over tens of millions of years without lunar spin-axis stabilization, chaotic obliquity swings could repeatedly reorganize biome latitude belts."
      );
    }
  } else if (geom.moonCount > 1) {
    ecoBullets.push(
      "Multi-moon constructive/destructive tidal beats widen intertidal inundation zones and intensify estuarine salinity & sediment turnover."
    );
  }
  if (Math.abs(geom.tiltDeg - 23.439) > 12) {
    ecoBullets.push(
      `High seasonal contrast (polar circles at ±${geom.polarCircleLat.toFixed(1)}°) forces severe summer-winter thermal and photoperiod swings across mid-latitude biomes.`
    );
  }
  if (Math.abs(geom.relSpin - 1.0) > 0.45 || geom.retrograde) {
    ecoBullets.push(
      "Altered day/night duration and Coriolis jet-band structure shift storm tracks, moisture transport corridors, and upwelling zones."
    );
  }
  if (hasSim && (tempC < 2 || tempC > 32)) {
    ecoBullets.push(
      tempC < 2
        ? "Sub-freezing global thermal balance favors tundra/cryospheric expansion and contracted tropical primary productivity."
        : "Elevated planetary heat stress shifts liquid-water and thermal tolerance envelopes poleward."
    );
  }
  if (ecoBullets.length === 0) {
    ecoBullets.push(
      "Physical climate, tidal, and photoperiod drivers remain near Earth's present-day Holocene ecological envelope."
    );
  }

  // 5. Wildlife (Qualitative only — never fabricated)
  const wildBullets = [];
  if (geom.moonCount === 0) {
    wildBullets.push(
      "Loss of lunar illumination cycles disrupts nocturnal predator-prey vision dynamics and eliminates moonlight-synchronized spawning (e.g., coral & marine worm reproductive cues)."
    );
    wildBullets.push(
      "Intertidal organisms (barnacles, shorebirds, mangrove crabs) face compressed tidal ranges governed solely by weaker solar tides."
    );
  } else if (geom.moonCount > 1) {
    wildBullets.push(
      "Complex overlapping lunar phases and amplified spring tides reshape nocturnal foraging windows and coastal nesting elevations."
    );
  }
  if (Math.abs(geom.relSpin - 1.0) > 0.35) {
    wildBullets.push(
      `A ${planetState.rotation.rotation_period_hours.toFixed(1)}-hour day challenges endogenous ~24h circadian clocks governing sleep, foraging, and hormonal cycles.`
    );
  }
  if (Math.abs(geom.tiltDeg - 23.439) > 12) {
    wildBullets.push(
      "Prolonged polar darkness and extreme mid-latitude summer/winter contrasts select strongly for long-distance migration, dormancy, or burrowing behaviors."
    );
  }
  if (wildBullets.length === 0) {
    wildBullets.push(
      "Circadian, lunar-spawning, and seasonal migration cues stay aligned with present-day terrestrial fauna adaptations."
    );
  }

  // 6. Human Impact (Qualitative only — never fabricated)
  const humanBullets = [];
  if (hasSim && (tempC < 5 || tempC > 28)) {
    humanBullets.push(
      tempC < 5
        ? "Shorter frost-free growing seasons and expanded mid-latitude cold stress would constrain rain-fed staple agriculture and increase heating energy demand."
        : "Elevated global heat indices would push equatorial and lowland regions toward wet-bulb thermal stress limits and alter freshwater availability."
    );
  }
  if (geom.moonCount === 0) {
    humanBullets.push(
      "Smaller coastal tidal ranges alter harbor dredging, tidal-energy generation, and coastal fisheries that depend on strong lunar tidal flushing."
    );
  } else if (hasSim && tidalRel > 1.4) {
    humanBullets.push(
      `Tidal forcing at ${tidalRel.toFixed(2)}× baseline increases flood risk for low-lying coastal ports, seawalls, and delta settlements during moon alignments.`
    );
  }
  if (Math.abs(geom.relSpin - 1.0) > 0.35) {
    humanBullets.push(
      `A ${planetState.rotation.rotation_period_hours.toFixed(1)}-hour solar day decouples human circadian biology (~24.2h intrinsic rhythm) and reshapes solar power generation cycles.`
    );
  }
  if (Math.abs(geom.tiltDeg - 23.439) > 12) {
    humanBullets.push(
      `Polar circles reaching ±${geom.polarCircleLat.toFixed(1)}° expose populated mid-latitude zones to multi-week continuous daylight/darkness cycles and sharper seasonal energy swings.`
    );
  }
  if (planetState.physical.atmosphere_pressure_atm < 0.5) {
    humanBullets.push(
      "Low surface atmospheric pressure (<0.5 atm) induces hypoxia at sea level and diminishes aerodynamic lift and convective cooling."
    );
  }
  if (humanBullets.length === 0) {
    humanBullets.push(
      "Coastal tidal infrastructure, agricultural photoperiods, and circadian schedules remain within present-day terrestrial tolerances."
    );
  }

  return [
    {
      id: "climate",
      label: "Climate",
      modeled: hasSim,
      modeTag: hasSim ? "Simulated 1D Physics" : "Geometric Preview",
      confidence: climateConf,
      severity: domains.climate?.severity || "negligible",
      bullets: climateFacts,
      limitation:
        "1D gray-atmosphere radiative balance omits 3D clouds, regional continents, and ocean heat transport.",
    },
    {
      id: "oceans",
      label: "Oceans",
      modeled: hasSim,
      modeTag: hasSim ? "Simulated Quadrupole Tides" : "Orbital Config",
      confidence: oceanConf,
      severity: domains.oceans?.severity || "negligible",
      bullets: oceanFacts,
      limitation:
        "Equilibrium tidal forcing does not resolve local coastline bathymetry or ocean-basin resonance.",
    },
    {
      id: "atmosphere",
      label: "Atmosphere",
      modeled: hasSim,
      modeTag: hasSim ? "Simulated Coriolis & Scale Height" : "Rotational Config",
      confidence: atmConf,
      severity: domains.atmosphere?.severity || "negligible",
      bullets: atmFacts,
      limitation:
        "Hydrostatic scale height and Coriolis scaling classify regimes qualitatively rather than running a 3D GCM.",
    },
    {
      id: "ecosystems",
      label: "Ecosystems",
      modeled: false,
      modeTag: "Qualitative Only · Not Simulated",
      confidence: "speculative",
      severity: domains.biodiversity?.severity || "negligible",
      bullets: ecoBullets,
      limitation:
        "No quantitative ecosystem or species-abundance model is run; statements are qualitative deductions from physical habitat shifts.",
    },
    {
      id: "wildlife",
      label: "Wildlife",
      modeled: false,
      modeTag: "Qualitative Explanation · No Wildlife Model",
      confidence: "speculative",
      severity: domains.biodiversity?.severity || "negligible",
      bullets: wildBullets,
      limitation:
        "Biological adaptation and behavioral plasticity cannot be predicted quantitatively from planetary physics equations.",
    },
    {
      id: "human_impact",
      label: "Human Impact",
      modeled: false,
      modeTag: "Qualitative Explanation · No Socioeconomic Model",
      confidence: "speculative",
      severity: domains.habitability?.severity || "negligible",
      bullets: humanBullets,
      limitation:
        "Technological adaptation, infrastructure resilience, and regional demographics are unmodeled.",
    },
  ];
}

/**
 * Build interactive 3D hotspots placed strictly on physically & mathematically
 * supported planetary zones (axial pole, polar circle, mid-latitude Coriolis belt,
 * equatorial insolation zone, and equilibrium tidal axis).
 */
export function buildEarthHotspots(planetState, physicsSummary) {
  const geom = getGeometricBoundaries(planetState);
  const r = 1.045;

  const latPoint = (latDeg, lonDeg = 22) => {
    const phi = (latDeg * Math.PI) / 180;
    const lam = (lonDeg * Math.PI) / 180;
    return [
      r * Math.cos(phi) * Math.sin(lam),
      r * Math.sin(phi),
      r * Math.cos(phi) * Math.cos(lam),
    ];
  };

  const obRisk = physicsSummary?.obliquity_stability_risk
    ? formatRegimeText(physicsSummary.obliquity_stability_risk)
    : geom.totalLunarMass < 0.15
      ? "reduced spin-axis stabilization (long-term drift possible)"
      : "stabilized by lunar precession torque";

  return [
    {
      id: "spin_axis",
      frame: "tilted",
      position: [0, 1.36, 0],
      shortLabel: "Axis",
      title: "Rotational Axis & Obliquity Stability",
      confidence: geom.totalLunarMass < 0.15 && planetState.time_myr >= 10 ? "speculative" : "approximate",
      metrics: [
        { k: "Axial Tilt", v: `${geom.tiltDeg.toFixed(1)}°` },
        { k: "Lunar Mass", v: `${geom.totalLunarMass.toFixed(2)} M☽` },
        { k: "Epoch", v: `+${planetState.time_myr} Myr` },
      ],
      summary: `Obliquity status: ${obRisk}. ${
        geom.moonCount === 0
          ? "Without a large moon, solar and planetary perturbations can drive chaotic axial-tilt excursions over tens of millions of years."
          : "Lunar gravitational torque stabilizes Earth's spin axis against large chaotic obliquity swings."
      }`,
      scope: "Axis-frame kinematics & lunar-precession stability regime (N-body chaos amplitudes unmodeled).",
    },
    {
      id: "polar_circle",
      frame: "tilted",
      position: latPoint(Math.min(82, Math.max(8, geom.polarCircleLat)), -24),
      shortLabel: `${geom.polarCircleLat.toFixed(0)}°N Polar`,
      title: "Polar Circle & Cryosphere Zone",
      confidence: "approximate",
      metrics: [
        { k: "Polar Circle", v: `±${geom.polarCircleLat.toFixed(1)}°` },
        {
          k: "Polar Insolation",
          v:
            physicsSummary?.pole_annual_fraction != null
              ? `${physicsSummary.pole_annual_fraction.toFixed(3)} S/S₀`
              : "Live w/ backend",
        },
        {
          k: "Ice Tendency",
          v: physicsSummary?.ice_tendency ? formatRegimeText(physicsSummary.ice_tendency) : "Tilt-coupled",
        },
      ],
      summary: `At ${geom.tiltDeg.toFixed(1)}° axial tilt, 24-hour polar day and polar night extend down to ±${geom.polarCircleLat.toFixed(1)}° latitude${
        physicsSummary?.polar_day_max_duration_days != null
          ? ` (up to ~${physicsSummary.polar_day_max_duration_days} days at the pole)`
          : ""
      }.`,
      scope: "Exact Milankovitch daily-mean insolation boundary; local glacier/ice-sheet topography is not resolved.",
    },
    {
      id: "midlat_band",
      frame: "tilted",
      position: latPoint(45, 34),
      shortLabel: "45°N Jet",
      title: "Mid-Latitude Coriolis & Seasonal Belt (45°N)",
      confidence: "approximate",
      metrics: [
        {
          k: "Coriolis f(45°)",
          v:
            physicsSummary?.coriolis_45deg_s_inv != null
              ? `${physicsSummary.coriolis_45deg_s_inv.toExponential(2)} s⁻¹`
              : `${geom.relSpin.toFixed(2)}× baseline`,
        },
        {
          k: "Solstice Ratio",
          v:
            physicsSummary?.seasonal_contrast_ratio_45 != null
              ? `${physicsSummary.seasonal_contrast_ratio_45.toFixed(2)}×`
              : "Tilt-driven",
        },
        {
          k: "Wind Regime",
          v: physicsSummary?.circulation_regime
            ? formatRegimeText(physicsSummary.circulation_regime)
            : geom.relSpin >= 1.8
              ? "Rapid multi-band jets"
              : "3-cell baroclinic",
        },
      ],
      summary: `Spin rate is ${geom.relSpin.toFixed(2)}× baseline (${planetState.rotation.rotation_period_hours.toFixed(1)} h ${
        geom.retrograde ? "retrograde" : "prograde"
      }). Faster spin strengthens Coriolis deflection and compresses storm tracks into narrower bands.`,
      scope: "Latitude-band Coriolis parameter f = 2Ω sin(45°) and zonal insolation ratio; not a 3D weather forecast.",
    },
    {
      id: "equator_flux",
      frame: "tilted",
      position: latPoint(0, 12),
      shortLabel: "0° Flux",
      title: "Equatorial Insolation & Surface Speed (0°)",
      confidence: "established",
      metrics: [
        {
          k: "Solar Flux",
          v:
            physicsSummary?.solar_flux_w_m2 != null
              ? `${physicsSummary.solar_flux_w_m2.toFixed(0)} W/m²`
              : `${planetState.orbit.semi_major_axis_au.toFixed(2)} AU`,
        },
        { k: "Tropics Band", v: `±${geom.tropicLat.toFixed(1)}°` },
        {
          k: "Eq. Speed",
          v:
            physicsSummary?.equatorial_velocity_m_s != null
              ? `${physicsSummary.equatorial_velocity_m_s.toFixed(0)} m/s`
              : `${(465.1 * geom.relSpin).toFixed(0)} m/s`,
        },
      ],
      summary: `Direct overhead sunlight migrates between ±${geom.tropicLat.toFixed(1)}° latitude over each orbit.${
        planetState.rings?.enabled
          ? " Equatorial planetary rings cast seasonal shadows across low latitudes."
          : ""
      }`,
      scope: "Exact inverse-square solar irradiance and solid-body equatorial rotational velocity.",
    },
    {
      id: "tidal_bulge",
      frame: "orbital",
      position: [1.14, 0.04, 0.32],
      shortLabel: "Tides",
      title: "Equilibrium Ocean Tidal Envelope",
      confidence: geom.moonCount <= 1 ? "established" : "approximate",
      metrics: [
        {
          k: "Tidal Forcing",
          v:
            physicsSummary?.relative_tidal_to_baseline != null
              ? `${physicsSummary.relative_tidal_to_baseline.toFixed(2)}× baseline`
              : geom.moonCount === 0
                ? "~0.31× (solar)"
                : `${geom.moonCount} moon(s)`,
        },
        {
          k: "Lunar Share",
          v:
            physicsSummary?.lunar_tidal_fraction != null
              ? `${(physicsSummary.lunar_tidal_fraction * 100).toFixed(1)}%`
              : geom.moonCount === 0
                ? "0.0%"
                : "Dominant",
        },
        { k: "Ocean Cover", v: `${Math.round(planetState.physical.ocean_coverage_fraction * 100)}%` },
      ],
      summary:
        geom.moonCount === 0
          ? "With the Moon removed, the lunar tidal bulge disappears and ocean tides fall to ~31% of baseline Earth, driven only by the Sun."
          : geom.moonCount > 1
            ? "Multiple satellites generate overlapping tidal bulges that produce constructive spring surges and complex beat periods."
            : "Gravitational gradient stretches the ocean envelope along the Earth-Moon axis (~69% lunar, ~31% solar).",
      scope: "Equilibrium quadrupole tidal acceleration (2GM·R/r³); real coastal tide heights depend on basin bathymetry.",
    },
  ];
}

/**
 * Build Baseline Earth vs Modified Earth comparison table rows
 * strictly from PlanetState + live Python physics_summary/consequence_report.
 */
export function buildBaselineComparison(planetState, physicsSummary, consequenceReport) {
  const base = getBaselineSummaryDefaults();
  const geom = getGeometricBoundaries(planetState);
  const hasSim = Boolean(physicsSummary);

  const fmtDeltaPct = (b, v) => {
    if (v == null || b == null || Math.abs(b) < 1e-12) return "—";
    const pct = ((v - b) / Math.abs(b)) * 100;
    if (Math.abs(pct) < 0.05) return "0.0%";
    return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
  };

  const rows = [
    {
      key: "orbit_au",
      label: "Orbital Distance",
      baseline: "1.000 AU",
      modified: `${planetState.orbit.semi_major_axis_au.toFixed(3)} AU`,
      delta: fmtDeltaPct(1.0, planetState.orbit.semi_major_axis_au),
      confidence: "established",
    },
    {
      key: "axial_tilt",
      label: "Axial Tilt",
      baseline: "23.4°",
      modified: `${geom.tiltDeg.toFixed(1)}°`,
      delta: `${geom.tiltDeg - 23.439 >= 0 ? "+" : ""}${(geom.tiltDeg - 23.439).toFixed(1)}°`,
      confidence: "established",
    },
    {
      key: "rotation",
      label: "Sidereal Rotation",
      baseline: "23.93 h (Pro)",
      modified: `${planetState.rotation.rotation_period_hours.toFixed(2)} h (${geom.retrograde ? "Retro" : "Pro"})`,
      delta: fmtDeltaPct(23.9345, planetState.rotation.rotation_period_hours),
      confidence: "established",
    },
    {
      key: "moons",
      label: "Natural Moons",
      baseline: "1 (Luna)",
      modified:
        planetState.moons.length === 0
          ? "0 (None)"
          : `${planetState.moons.length} (${planetState.moons.map((m) => m.name).join(", ")})`,
      delta: `${planetState.moons.length - 1 >= 0 ? "+" : ""}${planetState.moons.length - 1}`,
      confidence: "established",
    },
    {
      key: "rings",
      label: "Planetary Rings",
      baseline: "None",
      modified: planetState.rings?.enabled ? `Active (${planetState.rings.composition})` : "None",
      delta: planetState.rings?.enabled ? "Added" : "0",
      confidence: "established",
    },
    {
      key: "polar_circle",
      label: "Polar Circle Lat.",
      baseline: "66.6°",
      modified: `${geom.polarCircleLat.toFixed(1)}°`,
      delta: `${geom.polarCircleLat - 66.56 >= 0 ? "+" : ""}${(geom.polarCircleLat - 66.56).toFixed(1)}°`,
      confidence: "established",
    },
  ];

  if (hasSim) {
    rows.push(
      {
        key: "solar_flux",
        label: "Solar Flux",
        baseline: `${base.solar_flux_w_m2.toFixed(0)} W/m²`,
        modified: `${physicsSummary.solar_flux_w_m2.toFixed(0)} W/m²`,
        delta: fmtDeltaPct(base.solar_flux_w_m2, physicsSummary.solar_flux_w_m2),
        confidence: "established",
      },
      {
        key: "surface_temp",
        label: "1D Surface Temp",
        baseline: `${base.estimated_surface_temp_c.toFixed(1)} °C`,
        modified: `${physicsSummary.estimated_surface_temp_c.toFixed(1)} °C`,
        delta: `${physicsSummary.estimated_surface_temp_c - base.estimated_surface_temp_c >= 0 ? "+" : ""}${(
          physicsSummary.estimated_surface_temp_c - base.estimated_surface_temp_c
        ).toFixed(1)} °C`,
        confidence: "approximate",
      },
      {
        key: "tides",
        label: "Tidal Forcing",
        baseline: "1.00× (68.6% Lunar)",
        modified: `${physicsSummary.relative_tidal_to_baseline.toFixed(2)}× (${(
          physicsSummary.lunar_tidal_fraction * 100
        ).toFixed(0)}% Lunar)`,
        delta: fmtDeltaPct(1.0, physicsSummary.relative_tidal_to_baseline),
        confidence: geom.moonCount <= 1 ? "established" : "approximate",
      },
      {
        key: "coriolis",
        label: "Coriolis @ 45°",
        baseline: "1.03e-4 s⁻¹",
        modified: `${physicsSummary.coriolis_45deg_s_inv.toExponential(2)} s⁻¹`,
        delta: fmtDeltaPct(base.coriolis_45deg_s_inv, physicsSummary.coriolis_45deg_s_inv),
        confidence: "established",
      },
      {
        key: "habitability",
        label: "Habitability Index",
        baseline: `${base.habitability_index.toFixed(2)} / 1.00`,
        modified: `${(consequenceReport?.habitability_index ?? physicsSummary.habitability_index ?? 0).toFixed(2)} / 1.00`,
        delta: fmtDeltaPct(
          base.habitability_index,
          consequenceReport?.habitability_index ?? physicsSummary.habitability_index
        ),
        confidence: planetState.time_myr >= 50 ? "speculative" : "approximate",
      }
    );
  }

  return rows;
}
