import { useState } from "react";
import { DEFAULT_PLANET_STATE, GEOGRAPHICAL_LOCATIONS } from "../state/planetDefaults";

const SECOND_MOON = {
  id: "selene",
  name: "Selene",
  mass_lunar: 0.45,
  radius_km: 1220.0,
  semi_major_axis_km: 225000.0,
  eccentricity: 0.04,
  inclination_deg: 9.5,
  albedo: 0.14,
  color_hex: "#b8c7dc",
};

/**
 * Collapsible Left Panel: Planet Telemetry & Direct Parameter Controls (zero Claude API calls).
 */
export function LeftPanel({
  planetState,
  collapsed,
  onToggleCollapse,
  onUpdateParams,
  onResetPlanet,
  exploreMode,
  activeRegionId,
  onSelectRegion,
  onReturnToOrbit,
  backendOnline,
}) {
  const [mode, setMode] = useState("controls");
  const { physical, orbit, rotation, moons, rings } = planetState;

  const setMoonCount = (count) => {
    const luna = DEFAULT_PLANET_STATE.moons[0];
    if (count === 0) onUpdateParams({ moons: [] });
    else if (count === 1) onUpdateParams({ moons: [luna] });
    else onUpdateParams({ moons: [luna, SECOND_MOON] });
  };

  const toggleRings = () => {
    if (rings?.enabled) {
      onUpdateParams({ rings: null });
    } else {
      onUpdateParams({
        rings: {
          enabled: true,
          inner_radius_earth_radii: 1.45,
          outer_radius_earth_radii: 2.35,
          optical_depth: 0.45,
          albedo: 0.55,
          composition: "ice",
          inclination_deg: 0.0,
        },
      });
    }
  };

  return (
    <aside className={`cosmix-panel cosmix-panel-left ${collapsed ? "is-collapsed" : ""}`}>
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">EARTH LAB</span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand Earth Lab" : "Collapse Earth Lab"}
        >
          {collapsed ? "+" : "−"}
        </button>
      </div>

      {!collapsed && (
        <div className="cosmix-panel-body">
          <div className="cosmix-subtabs">
            <button
              type="button"
              className={`cosmix-subtab ${mode === "controls" ? "is-active" : ""}`}
              onClick={() => setMode("controls")}
            >
              Controls
            </button>
            <button
              type="button"
              className={`cosmix-subtab ${mode === "telemetry" ? "is-active" : ""}`}
              onClick={() => setMode("telemetry")}
            >
              Telemetry
            </button>
            <span className={`cosmix-sim-dot ${backendOnline ? "is-on" : ""}`} title={backendOnline ? "Python engine connected" : "Local preview (backend offline)"} />
          </div>

          <div className="cosmix-region-picker">
            <div className="cosmix-slider-head">
              <span>Explore Surface Location</span>
              {exploreMode !== "orbit" && (
                <button
                  type="button"
                  className="cosmix-chip-btn"
                  onClick={onReturnToOrbit}
                >
                  Orbit
                </button>
              )}
            </div>
            <div className="cosmix-chip-row">
              {GEOGRAPHICAL_LOCATIONS.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={`cosmix-chip-btn ${activeRegionId === loc.id ? "is-selected" : ""}`}
                  onClick={() => onSelectRegion(loc.id)}
                >
                  {loc.name}
                </button>
              ))}
            </div>
          </div>

          {mode === "controls" ? (
            <div className="cosmix-controls-stack">
              <div className="cosmix-slider-group">
                <div className="cosmix-slider-head">
                  <span>Axial Tilt</span>
                  <span className="cosmix-mono">{rotation.axial_tilt_deg.toFixed(1)}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={0.5}
                  value={rotation.axial_tilt_deg}
                  onChange={(e) =>
                    onUpdateParams({
                      rotation: { ...rotation, axial_tilt_deg: Number(e.target.value) },
                    })
                  }
                />
              </div>

              <div className="cosmix-slider-group">
                <div className="cosmix-slider-head">
                  <span>Rotation Period</span>
                  <span className="cosmix-mono">{rotation.rotation_period_hours.toFixed(1)} h</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={72}
                  step={0.5}
                  value={rotation.rotation_period_hours}
                  onChange={(e) =>
                    onUpdateParams({
                      rotation: { ...rotation, rotation_period_hours: Number(e.target.value) },
                    })
                  }
                />
                <label className="cosmix-check-label">
                  <input
                    type="checkbox"
                    checked={rotation.retrograde}
                    onChange={(e) =>
                      onUpdateParams({
                        rotation: { ...rotation, retrograde: e.target.checked },
                      })
                    }
                  />
                  <span>Retrograde spin</span>
                </label>
              </div>

              <div className="cosmix-slider-group">
                <div className="cosmix-slider-head">
                  <span>Orbital Distance</span>
                  <span className="cosmix-mono">{orbit.semi_major_axis_au.toFixed(3)} AU</span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.6}
                  step={0.01}
                  value={orbit.semi_major_axis_au}
                  onChange={(e) => {
                    const au = Number(e.target.value);
                    onUpdateParams({
                      orbit: {
                        ...orbit,
                        semi_major_axis_au: au,
                        orbital_position_index: au < 0.85 ? 2 : au > 1.3 ? 4 : 3,
                      },
                    });
                  }}
                />
                <div className="cosmix-mini-row">
                  <button
                    type="button"
                    className="cosmix-chip-btn"
                    onClick={() =>
                      onUpdateParams({
                        orbit: { ...orbit, semi_major_axis_au: 0.7233, orbital_position_index: 2 },
                      })
                    }
                  >
                    2nd Planet (0.72 AU)
                  </button>
                  <button
                    type="button"
                    className="cosmix-chip-btn"
                    onClick={() =>
                      onUpdateParams({
                        orbit: { ...orbit, semi_major_axis_au: 1.0, orbital_position_index: 3 },
                      })
                    }
                  >
                    1.00 AU
                  </button>
                </div>
              </div>

              <div className="cosmix-slider-group">
                <div className="cosmix-slider-head">
                  <span>Moons</span>
                  <span className="cosmix-mono">{moons.length}</span>
                </div>
                <div className="cosmix-seg-row">
                  {[0, 1, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`cosmix-seg-btn ${moons.length === n ? "is-active" : ""}`}
                      onClick={() => setMoonCount(n)}
                    >
                      {n === 0 ? "None" : n === 1 ? "1 Moon" : "2 Moons"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cosmix-slider-group">
                <div className="cosmix-slider-head">
                  <span>Planetary Rings</span>
                  <button
                    type="button"
                    className={`cosmix-pill-btn ${rings?.enabled ? "is-on" : ""}`}
                    onClick={toggleRings}
                  >
                    {rings?.enabled ? "Active" : "Off"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="cosmix-ctrl-btn cosmix-ctrl-subtle"
                onClick={onResetPlanet}
              >
                Reset to Present Earth
              </button>
            </div>
          ) : (
            <>
              <div className="cosmix-entity-name">{planetState.label}</div>
              <div className="cosmix-entity-id">ID · {planetState.planet_id}</div>

              <section className="cosmix-section">
                <div className="cosmix-section-title">Configuration</div>
                <dl className="cosmix-kv-list">
                  <div>
                    <dt>Orbit Slot</dt>
                    <dd>#{orbit.orbital_position_index} ({orbit.semi_major_axis_au.toFixed(3)} AU)</dd>
                  </div>
                  <div>
                    <dt>Sidereal Spin</dt>
                    <dd>
                      {rotation.rotation_period_hours.toFixed(2)} h{" "}
                      <span className="cosmix-muted">({rotation.retrograde ? "Retro" : "Pro"})</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Axial Tilt</dt>
                    <dd>{rotation.axial_tilt_deg.toFixed(2)}°</dd>
                  </div>
                  <div>
                    <dt>Satellites</dt>
                    <dd>{moons.length}</dd>
                  </div>
                  <div>
                    <dt>Ring System</dt>
                    <dd>{rings?.enabled ? "Active" : "None"}</dd>
                  </div>
                </dl>
              </section>

              <section className="cosmix-section">
                <div className="cosmix-section-title">Physical Baseline</div>
                <dl className="cosmix-kv-list">
                  <div>
                    <dt>Mass</dt>
                    <dd>{physical.mass_earth.toFixed(2)} M⊕</dd>
                  </div>
                  <div>
                    <dt>Radius</dt>
                    <dd>{physical.radius_earth.toFixed(2)} R⊕</dd>
                  </div>
                  <div>
                    <dt>Bond Albedo</dt>
                    <dd>{physical.surface_albedo.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt>Ocean Cover</dt>
                    <dd>{Math.round(physical.ocean_coverage_fraction * 100)}%</dd>
                  </div>
                  <div>
                    <dt>Surface Pressure</dt>
                    <dd>{physical.atmosphere_pressure_atm.toFixed(2)} atm</dd>
                  </div>
                </dl>
              </section>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
