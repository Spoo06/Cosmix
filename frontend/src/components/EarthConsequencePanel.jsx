import { useState } from "react";
import {
  buildBaselineComparison,
  buildConsequenceCategories,
  buildEarthHotspots,
  MODEL_TIME_MILESTONES,
  SEASON_PRESETS,
} from "../state/earthConsequences";

/**
 * Right-hand inspector for EARTH CONSEQUENCE MODE:
 * - 6 Impact Categories (Climate, Oceans, Atmosphere, Ecosystems, Wildlife, Human Impact)
 * - Baseline Earth vs Modified Earth comparison
 * - Supported Time Progression (Seasonal Milankovitch Cycle + Myr Solar/Obliquity Evolution)
 * - Supported 3D Zone Hotspots
 */
export function EarthConsequencePanel({
  planetState,
  physicsSummary,
  consequenceReport,
  collapsed,
  onToggleCollapse,
  backendOnline,
  isSimulating,
  activeSubTab,
  onChangeSubTab,
  selectedHotspotId,
  onSelectHotspot,
  seasonAngleDeg,
  onChangeSeasonAngle,
  isSeasonPlaying,
  onToggleSeasonPlay,
  isEpochPlaying,
  onToggleEpochPlay,
  onChangeTimeMyr,
  previewBaseline,
  onTogglePreviewBaseline,
  consequenceLayers,
  onToggleLayer,
}) {
  const [expandedCat, setExpandedCat] = useState("climate");

  const categories = buildConsequenceCategories(
    planetState,
    physicsSummary,
    consequenceReport
  );
  const comparisonRows = buildBaselineComparison(
    planetState,
    physicsSummary,
    consequenceReport
  );
  const hotspots = buildEarthHotspots(planetState, physicsSummary);
  const selectedHotspot = hotspots.find((h) => h.id === selectedHotspotId) || null;

  const overallConf = consequenceReport?.overall_confidence;

  return (
    <aside
      className={`cosmix-panel cosmix-panel-right cosmix-consequence-panel ${
        collapsed ? "is-collapsed" : ""
      }`}
    >
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">EARTH CONSEQUENCE MODE</span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand consequence mode" : "Collapse consequence mode"}
        >
          {collapsed ? "+" : "−"}
        </button>
      </div>

      {!collapsed && (
        <div className="cosmix-panel-body">
          {/* Epistemic confidence legend & backend indicator */}
          <div className="cosmix-epistemic-banner">
            <div className="cosmix-epistemic-row">
              <span className="cosmix-tag">
                {backendOnline ? "Python Engine Live" : "Geometric Preview"}
              </span>
              {overallConf && (
                <span className={`cosmix-conf-pill is-${overallConf.level}`}>
                  Overall: {overallConf.level} ({Math.round(overallConf.score * 100)}%)
                </span>
              )}
              {isSimulating && <span className="cosmix-tag">Syncing</span>}
            </div>
            <div className="cosmix-conf-legend">
              <span className="cosmix-conf-pill is-established">Established</span>
              <span className="cosmix-conf-pill is-approximate">Approximate</span>
              <span className="cosmix-conf-pill is-speculative">Speculative</span>
            </div>
          </div>

          {!backendOnline && (
            <div className="cosmix-offline-note">
              Backend offline (:8000). Showing exact 3D orbital/axial geometry & qualitative science; start FastAPI for full radiative & tidal metrics.
            </div>
          )}

          {/* 4-tab mode switcher */}
          <div className="cosmix-subtabs cosmix-subtabs-4" role="tablist">
            {[
              { id: "impacts", label: "Impacts" },
              { id: "compare", label: "Compare" },
              { id: "timeline", label: "Time" },
              { id: "hotspots", label: "Zones" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeSubTab === tab.id}
                className={`cosmix-subtab ${activeSubTab === tab.id ? "is-active" : ""}`}
                onClick={() => onChangeSubTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Selected 3D hotspot banner when clicked on globe */}
          {selectedHotspot && activeSubTab !== "hotspots" && (
            <div className="cosmix-selected-hotspot-banner">
              <div className="cosmix-domain-head">
                <span className="cosmix-domain-label">{selectedHotspot.title}</span>
                <button
                  type="button"
                  className="cosmix-inline-link"
                  onClick={() => onChangeSubTab("hotspots")}
                >
                  Inspect
                </button>
              </div>
              <p className="cosmix-domain-status">{selectedHotspot.summary}</p>
            </div>
          )}

          {/* TAB 1: 6 Consequence Categories */}
          {activeSubTab === "impacts" && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                <span>6 Consequence Categories</span>
                <span className="cosmix-tag">Scope-Labeled</span>
              </div>
              <div className="cosmix-cat-list">
                {categories.map((cat) => {
                  const isOpen = expandedCat === cat.id;
                  return (
                    <div
                      key={cat.id}
                      className={`cosmix-cat-card ${isOpen ? "is-open" : ""} ${
                        !cat.modeled ? "is-qualitative" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="cosmix-cat-trigger"
                        onClick={() => setExpandedCat(isOpen ? null : cat.id)}
                        aria-expanded={isOpen}
                      >
                        <div className="cosmix-domain-head">
                          <span className="cosmix-domain-title-wrap">
                            <span
                              className={`cosmix-sev-dot is-${cat.severity}`}
                              aria-hidden="true"
                            />
                            <span className="cosmix-domain-label">{cat.label}</span>
                          </span>
                          <span className="cosmix-domain-badges">
                            <span className={`cosmix-conf-pill is-${cat.confidence}`}>
                              {cat.confidence}
                            </span>
                          </span>
                        </div>
                        <div className="cosmix-cat-mode-row">
                          <span
                            className={`cosmix-mode-badge ${
                              cat.modeled ? "is-sim" : "is-qual"
                            }`}
                          >
                            {cat.modeTag}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="cosmix-cat-body">
                          <ul className="cosmix-cat-bullets">
                            {cat.bullets.map((b, idx) => (
                              <li key={idx}>{b}</li>
                            ))}
                          </ul>
                          <div className="cosmix-cat-limit">{cat.limitation}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* TAB 2: Baseline vs Modified Earth Comparison */}
          {activeSubTab === "compare" && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                <span>Baseline vs Modified Earth</span>
                <button
                  type="button"
                  className={`cosmix-mini-toggle ${previewBaseline ? "is-on" : ""}`}
                  onClick={onTogglePreviewBaseline}
                >
                  {previewBaseline ? "Showing Baseline" : "Preview Baseline"}
                </button>
              </div>

              <div className="cosmix-compare-actions">
                <label className="cosmix-check-label">
                  <input
                    type="checkbox"
                    checked={consequenceLayers.baselineGhost}
                    onChange={() => onToggleLayer("baselineGhost")}
                  />
                  <span>Overlay 23.4° Baseline Wireframe on 3D Globe</span>
                </label>
              </div>

              <div className="cosmix-compare-table">
                <div className="cosmix-compare-hdr">
                  <span>Metric</span>
                  <span>Baseline</span>
                  <span>Modified</span>
                </div>
                {comparisonRows.map((row) => (
                  <div key={row.key} className="cosmix-compare-row">
                    <div className="cosmix-compare-label">
                      <span>{row.label}</span>
                      <span className={`cosmix-conf-dot is-${row.confidence}`} title={row.confidence} />
                    </div>
                    <span className="cosmix-compare-base">{row.baseline}</span>
                    <div className="cosmix-compare-mod">
                      <span>{row.modified}</span>
                      {row.delta !== "0" && row.delta !== "0.0%" && row.delta !== "0.0°" && (
                        <span className="cosmix-compare-delta">{row.delta}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB 3: Supported Time Progression */}
          {activeSubTab === "timeline" && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                <span>Seasonal Illumination Cycle</span>
                <button
                  type="button"
                  className={`cosmix-mini-toggle ${isSeasonPlaying ? "is-on" : ""}`}
                  onClick={onToggleSeasonPlay}
                >
                  {isSeasonPlaying ? "Pause Orbit" : "Play Seasons"}
                </button>
              </div>

              <p className="cosmix-helper-copy">
                Exact Milankovitch orbital illumination geometry showing how axial tilt alters polar day/night across the year.
              </p>

              <div className="cosmix-season-chips">
                {SEASON_PRESETS.map((sp) => {
                  const isActive =
                    sp.angleDeg === null
                      ? seasonAngleDeg === null
                      : seasonAngleDeg !== null &&
                        Math.abs(((seasonAngleDeg - sp.angleDeg + 540) % 360) - 180) < 10;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className={`cosmix-chip-btn ${isActive ? "is-active" : ""}`}
                      onClick={() => onChangeSeasonAngle(sp.angleDeg)}
                      title={sp.desc}
                    >
                      {sp.label}
                    </button>
                  );
                })}
              </div>

              <label className="cosmix-slider-field">
                <div className="cosmix-slider-head">
                  <span className="cosmix-slider-label">Solar Longitude</span>
                  <span className="cosmix-slider-val">
                    {seasonAngleDeg === null ? "Default" : `${Math.round(seasonAngleDeg)}°`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={seasonAngleDeg ?? 38}
                  style={{ "--slider-pct": `${((seasonAngleDeg ?? 38) / 360) * 100}%` }}
                  className="cosmix-range-input"
                  onChange={(e) => onChangeSeasonAngle(Number(e.target.value))}
                />
              </label>

              <div className="cosmix-section-title" style={{ marginTop: 6 }}>
                <span>Geological Epochs (Myr)</span>
                <button
                  type="button"
                  className={`cosmix-mini-toggle ${isEpochPlaying ? "is-on" : ""}`}
                  onClick={onToggleEpochPlay}
                >
                  {isEpochPlaying ? "Stop" : "Step Epochs"}
                </button>
              </div>

              <p className="cosmix-helper-copy">
                Supported long-term scale: main-sequence solar brightening (0–4000 Myr) and lunar spin-axis drift risk (&ge;10 Myr). Sub-Myr transients are unmodeled.
              </p>

              <div className="cosmix-milestone-list">
                {MODEL_TIME_MILESTONES.map((ms) => {
                  const active = Math.abs(planetState.time_myr - ms.myr) < 1;
                  return (
                    <button
                      key={ms.myr}
                      type="button"
                      className={`cosmix-milestone-btn ${active ? "is-active" : ""}`}
                      onClick={() => onChangeTimeMyr(ms.myr, true)}
                    >
                      <div className="cosmix-milestone-head">
                        <span>{ms.label}</span>
                        <span
                          className={`cosmix-conf-pill is-${
                            ms.myr >= 50 ? "speculative" : "approximate"
                          }`}
                        >
                          {ms.myr >= 50 ? "Speculative" : "Approximate"}
                        </span>
                      </div>
                      <div className="cosmix-milestone-note">{ms.note}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* TAB 4: Supported 3D Zone Hotspots */}
          {activeSubTab === "hotspots" && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                <span>Supported Planetary Zones</span>
                <span className="cosmix-tag">Click Globe Pins</span>
              </div>
              <p className="cosmix-helper-copy">
                Markers anchor strictly to mathematically supported latitudinal, axial, and tidal zones—not regional city forecasts.
              </p>
              <div className="cosmix-hotspot-list">
                {hotspots.map((spot) => {
                  const isSelected = selectedHotspotId === spot.id;
                  return (
                    <div
                      key={spot.id}
                      className={`cosmix-hotspot-card ${isSelected ? "is-selected" : ""}`}
                    >
                      <button
                        type="button"
                        className="cosmix-hotspot-card-btn"
                        onClick={() => onSelectHotspot(isSelected ? null : spot.id)}
                      >
                        <div className="cosmix-domain-head">
                          <span className="cosmix-domain-label">{spot.title}</span>
                          <span className={`cosmix-conf-pill is-${spot.confidence}`}>
                            {spot.confidence}
                          </span>
                        </div>
                        <div className="cosmix-hotspot-metrics">
                          {spot.metrics.map((m) => (
                            <span key={m.k} className="cosmix-hotspot-chip">
                              {m.k}: <strong>{m.v}</strong>
                            </span>
                          ))}
                        </div>
                        <div className="cosmix-domain-status">{spot.summary}</div>
                        <div className="cosmix-cat-limit">{spot.scope}</div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </aside>
  );
}
