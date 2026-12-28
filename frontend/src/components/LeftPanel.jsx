import { useState } from "react";
import { EXPERIMENT_SLOTS, EXTRA_MOON_TEMPLATES } from "../state/planetDefaults";

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <label className="cosmix-slider-field">
      <div className="cosmix-slider-head">
        <span className="cosmix-slider-label">{label}</span>
        <span className="cosmix-slider-val">{displayValue}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--slider-pct": `${pct}%` }}
        className="cosmix-range-input"
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

/**
 * Collapsible Left Panel: Interactive Planetary Controls, Flagship Experiment Presets,
 * and Canonical PlanetState Telemetry readout.
 */
export function LeftPanel({
  planetState,
  collapsed,
  onToggleCollapse,
  onUpdatePlanetState,
  onApplyPreset,
  onResetPlanet,
}) {
  const [panelView, setPanelView] = useState("controls");
  const { physical, orbit, rotation, moons, rings } = planetState;
  const activeTag = planetState.experiment_tags?.[0] || "baseline";

  const updateRotation = (patch, immediate = false) => {
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        label: prev.label === "Present-Day Earth" ? "Custom Earth" : "One-Moon Earth",
        experiment_tags: ["custom"],
        rotation: { ...prev.rotation, ...patch },
      }),
      { immediate }
    );
  };

  const updateOrbit = (patch, immediate = false) => {
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        label: prev.label === "Present-Day Earth" ? "Custom Earth" : prev.label,
        experiment_tags: ["custom"],
        orbit: { ...prev.orbit, ...patch },
      }),
      { immediate }
    );
  };

  const updatePhysical = (patch, immediate = false) => {
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        label: prev.label === "Present-Day Earth" ? "Custom Earth" : prev.label,
        experiment_tags: ["custom"],
        physical: { ...prev.physical, ...patch },
      }),
      { immediate }
    );
  };

  const handleSetMoonCount = (count) => {
    const nextMoons = EXTRA_MOON_TEMPLATES.slice(0, count).map((m) =>
      structuredClone(m)
    );
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        label:
          count === 0
            ? "Moonless Earth"
            : count > 1
              ? `${count}-Moon System`
              : prev.label,
        experiment_tags: [
          count === 0 ? "no_moon" : count > 1 ? "multi_moon" : "custom",
        ],
        moons: nextMoons,
      }),
      { immediate: true }
    );
  };

  const handleToggleRings = () => {
    onUpdatePlanetState(
      (prev) => {
        const currentlyOn = Boolean(prev.rings?.enabled);
        return {
          ...prev,
          experiment_tags: [!currentlyOn ? "planetary_rings" : "custom"],
          rings: currentlyOn
            ? null
            : {
                enabled: true,
                inner_radius_earth_radii: 1.45,
                outer_radius_earth_radii: 2.35,
                optical_depth: 0.45,
                albedo: 0.55,
                composition: "ice",
                inclination_deg: 0.0,
              },
        };
      },
      { immediate: true }
    );
  };

  const handleRingPatch = (patch, immediate = false) => {
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        rings: {
          enabled: true,
          inner_radius_earth_radii: 1.45,
          outer_radius_earth_radii: 2.35,
          optical_depth: 0.45,
          albedo: 0.55,
          composition: "ice",
          inclination_deg: 0.0,
          ...prev.rings,
          ...patch,
        },
      }),
      { immediate }
    );
  };

  return (
    <aside
      className={`cosmix-panel cosmix-panel-left ${collapsed ? "is-collapsed" : ""}`}
    >
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">PLANETARY LAB</span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand planetary lab" : "Collapse planetary lab"}
        >
          {collapsed ? "+" : "−"}
        </button>
      </div>

      {!collapsed && (
        <div className="cosmix-panel-body">
          <div className="cosmix-subtabs" role="tablist" aria-label="Left panel view">
            <button
              type="button"
              role="tab"
              aria-selected={panelView === "controls"}
              className={`cosmix-subtab ${panelView === "controls" ? "is-active" : ""}`}
              onClick={() => setPanelView("controls")}
            >
              Controls & Presets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelView === "telemetry"}
              className={`cosmix-subtab ${panelView === "telemetry" ? "is-active" : ""}`}
              onClick={() => setPanelView("telemetry")}
            >
              Telemetry
            </button>
          </div>

          {panelView === "controls" ? (
            <>
              <section className="cosmix-section">
                <div className="cosmix-section-title">
                  <span>Experiment Presets</span>
                  <button
                    type="button"
                    className="cosmix-inline-link"
                    onClick={onResetPlanet}
                  >
                    Reset
                  </button>
                </div>
                <div className="cosmix-preset-grid">
                  {EXPERIMENT_SLOTS.map((slot) => {
                    const isSelected = activeTag === slot.id;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        className={`cosmix-preset-card ${isSelected ? "is-active" : ""}`}
                        onClick={() => onApplyPreset(slot)}
                        title={slot.title}
                      >
                        <span className="cosmix-preset-name">{slot.shortLabel}</span>
                        <span className="cosmix-preset-sub">{slot.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="cosmix-section">
                <div className="cosmix-section-title">
                  <span>Orbit & Spin</span>
                  <button
                    type="button"
                    className={`cosmix-mini-toggle ${rotation.retrograde ? "is-on" : ""}`}
                    onClick={() =>
                      updateRotation({ retrograde: !rotation.retrograde }, true)
                    }
                    title="Toggle retrograde planetary rotation"
                  >
                    {rotation.retrograde ? "Retrograde" : "Prograde"}
                  </button>
                </div>

                <SliderControl
                  label="Axial Tilt"
                  min={0}
                  max={180}
                  step={0.5}
                  value={rotation.axial_tilt_deg}
                  displayValue={`${rotation.axial_tilt_deg.toFixed(1)}°`}
                  onChange={(v) => updateRotation({ axial_tilt_deg: v })}
                />

                <SliderControl
                  label="Rotation Period"
                  min={2}
                  max={72}
                  step={0.5}
                  value={Math.min(72, Math.max(2, rotation.rotation_period_hours))}
                  displayValue={`${rotation.rotation_period_hours.toFixed(1)} h`}
                  onChange={(v) => updateRotation({ rotation_period_hours: v })}
                />

                <SliderControl
                  label="Orbital Distance"
                  min={0.4}
                  max={2.5}
                  step={0.01}
                  value={Math.min(2.5, Math.max(0.4, orbit.semi_major_axis_au))}
                  displayValue={`${orbit.semi_major_axis_au.toFixed(2)} AU`}
                  onChange={(v) => updateOrbit({ semi_major_axis_au: v })}
                />

                <div className="cosmix-control-row-inline">
                  <span className="cosmix-slider-label">Natural Moons</span>
                  <div className="cosmix-seg-group" role="group" aria-label="Moon count">
                    {[0, 1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`cosmix-seg-btn ${moons.length === n ? "is-active" : ""}`}
                        onClick={() => handleSetMoonCount(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cosmix-control-row-inline">
                  <span className="cosmix-slider-label">Planetary Rings</span>
                  <button
                    type="button"
                    className={`cosmix-mini-toggle ${rings?.enabled ? "is-on" : ""}`}
                    onClick={handleToggleRings}
                  >
                    {rings?.enabled ? "Enabled" : "None"}
                  </button>
                </div>

                {rings?.enabled && (
                  <div className="cosmix-ring-drawer">
                    <div className="cosmix-seg-group" role="group" aria-label="Ring composition">
                      {["ice", "silicate", "mixed"].map((comp) => (
                        <button
                          key={comp}
                          type="button"
                          className={`cosmix-seg-btn ${rings.composition === comp ? "is-active" : ""}`}
                          onClick={() => handleRingPatch({ composition: comp }, true)}
                        >
                          {comp}
                        </button>
                      ))}
                    </div>
                    <SliderControl
                      label="Optical Depth"
                      min={0.1}
                      max={1.2}
                      step={0.05}
                      value={Math.min(1.2, Math.max(0.1, rings.optical_depth ?? 0.45))}
                      displayValue={(rings.optical_depth ?? 0.45).toFixed(2)}
                      onChange={(v) => handleRingPatch({ optical_depth: v })}
                    />
                  </div>
                )}
              </section>

              <section className="cosmix-section">
                <div className="cosmix-section-title">Atmosphere & Surface</div>

                <SliderControl
                  label="Ocean Cover"
                  min={0}
                  max={1}
                  step={0.01}
                  value={physical.ocean_coverage_fraction}
                  displayValue={`${Math.round(physical.ocean_coverage_fraction * 100)}%`}
                  onChange={(v) => updatePhysical({ ocean_coverage_fraction: v })}
                />

                <SliderControl
                  label="Surface Pressure"
                  min={0}
                  max={5}
                  step={0.05}
                  value={Math.min(5, physical.atmosphere_pressure_atm)}
                  displayValue={`${physical.atmosphere_pressure_atm.toFixed(2)} atm`}
                  onChange={(v) => updatePhysical({ atmosphere_pressure_atm: v })}
                />

                <SliderControl
                  label="Greenhouse"
                  min={0.2}
                  max={3}
                  step={0.05}
                  value={Math.min(3, Math.max(0.2, physical.greenhouse_factor ?? 1.0))}
                  displayValue={`${(physical.greenhouse_factor ?? 1.0).toFixed(2)}×`}
                  onChange={(v) => updatePhysical({ greenhouse_factor: v })}
                />

                <SliderControl
                  label="Bond Albedo"
                  min={0.08}
                  max={0.85}
                  step={0.01}
                  value={physical.surface_albedo}
                  displayValue={physical.surface_albedo.toFixed(2)}
                  onChange={(v) => updatePhysical({ surface_albedo: v })}
                />
              </section>
            </>
          ) : (
            <>
              <div>
                <div className="cosmix-entity-name">{planetState.label}</div>
                <div className="cosmix-entity-id">ID · {planetState.planet_id}</div>
              </div>

              <section className="cosmix-section">
                <div className="cosmix-section-title">Configuration</div>
                <dl className="cosmix-kv-list">
                  <div>
                    <dt>Orbit Slot</dt>
                    <dd>
                      #{orbit.orbital_position_index} ({orbit.semi_major_axis_au.toFixed(3)} AU)
                    </dd>
                  </div>
                  <div>
                    <dt>Eccentricity</dt>
                    <dd>{orbit.eccentricity.toFixed(4)}</dd>
                  </div>
                  <div>
                    <dt>Sidereal Spin</dt>
                    <dd>
                      {rotation.rotation_period_hours.toFixed(2)} h{" "}
                      <span className="cosmix-muted">
                        ({rotation.retrograde ? "Retro" : "Pro"})
                      </span>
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
                    <dd>{rings?.enabled ? `Active (${rings.composition})` : "None"}</dd>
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
                  <div>
                    <dt>Greenhouse</dt>
                    <dd>{(physical.greenhouse_factor ?? 1.0).toFixed(2)}×</dd>
                  </div>
                </dl>
              </section>

              {moons.length > 0 && (
                <section className="cosmix-section">
                  <div className="cosmix-section-title">Satellite Roster</div>
                  <ul className="cosmix-slot-list">
                    {moons.map((m) => (
                      <li key={m.id} className="cosmix-slot-item">
                        <span>{m.name}</span>
                        <span className="cosmix-slot-badge">
                          {Math.round(m.semi_major_axis_km / 1000)}k km · {m.mass_lunar.toFixed(2)} M☽
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
