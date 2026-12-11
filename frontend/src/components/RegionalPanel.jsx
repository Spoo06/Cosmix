import { GEOGRAPHICAL_LOCATIONS } from "../state/planetDefaults";

/**
 * Collapsible Regional Exploration Panel shown in Surface Mode.
 * Clearly separates calculated Python metrics from qualitative 3D visual indicators.
 */
export function RegionalPanel({
  regionData,
  collapsed,
  onToggleCollapse,
  onReturnToOrbit,
  onSelectRegion,
  backendOnline,
}) {
  const conf = regionData.confidence;
  const confPct = conf ? Math.round(conf.score * 100) : 58;
  const vis = regionData.qualitative_visual_state;

  return (
    <aside className={`cosmix-panel cosmix-panel-right ${collapsed ? "is-collapsed" : ""}`}>
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">SURFACE EXPLORATION</span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand regional panel" : "Collapse regional panel"}
        >
          {collapsed ? "+" : "−"}
        </button>
      </div>

      {!collapsed && (
        <div className="cosmix-panel-body">
          <div className="cosmix-region-head">
            <div>
              <div className="cosmix-entity-name">{regionData.name}</div>
              <div className="cosmix-entity-id" style={{ marginTop: 2 }}>
                {regionData.subtitle}
              </div>
            </div>
            <div className="cosmix-chip-row">
              {GEOGRAPHICAL_LOCATIONS.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={`cosmix-chip-btn ${regionData.region_id === loc.id ? "is-selected" : ""}`}
                  onClick={() => onSelectRegion(loc.id)}
                >
                  {loc.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="cosmix-return-btn"
              onClick={onReturnToOrbit}
            >
              Return to Orbit
            </button>
          </div>

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              Calculated Indicators
              <span className="cosmix-tag">{backendOnline ? "Python Sim" : "Baseline"}</span>
            </div>
            <div className="cosmix-metric-list">
              {(regionData.calculated_metrics || []).map((m) => (
                <div key={m.name} className="cosmix-metric-row">
                  <div className="cosmix-metric-top">
                    <span className="cosmix-metric-name">{m.label}</span>
                    <span className={`cosmix-basis-pill is-${m.basis}`}>
                      {m.basis === "established_geometry" ? "Geometry" : "1D Approx"}
                    </span>
                  </div>
                  <div className="cosmix-metric-vals">
                    <span>
                      {formatMetricVal(m.simulated_value, m.unit)} {m.unit}
                    </span>
                    <span className="cosmix-muted">
                      vs {formatMetricVal(m.baseline_value, m.unit)} ({m.delta_value >= 0 ? "+" : ""}
                      {formatMetricVal(m.delta_value, m.unit)})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              3D Surface Visuals <span className="cosmix-tag">Qualitative</span>
            </div>
            <dl className="cosmix-kv-list">
              <div>
                <dt>Visual Sea-Ice Cover</dt>
                <dd>{Math.round(vis.ice_cover_fraction * 100)}%</dd>
              </div>
              <div>
                <dt>Melt Indicator</dt>
                <dd>{Math.round(vis.melt_water_intensity * 100)}%</dd>
              </div>
              <div>
                <dt>Sky Moons / Rings</dt>
                <dd>
                  {vis.moon_count} / {vis.rings_visible_in_sky ? "Yes" : "No"}
                </dd>
              </div>
            </dl>
            <div className="cosmix-disclaimer">{regionData.visual_disclaimer}</div>
          </section>

          <section className="cosmix-section">
            <div className="cosmix-section-title">Expected Changes & Why</div>
            <ul className="cosmix-change-list">
              {(regionData.expected_changes || []).map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
            <div className="cosmix-exp-meta">{regionData.explanation}</div>
          </section>

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              Scientific Confidence
              {conf && <span className={`cosmix-conf-pill is-${conf.level}`}>{conf.level}</span>}
            </div>
            <div className="cosmix-confidence-bar">
              <div className="cosmix-confidence-fill" style={{ width: `${confPct}%` }} />
            </div>
            <div className="cosmix-confidence-caption">
              {conf?.basis} ({confPct}%)
            </div>
            {conf?.uncertainties?.length > 0 && (
              <details className="cosmix-uncertainties">
                <summary>Model Uncertainties ({conf.uncertainties.length})</summary>
                <ul>
                  {conf.uncertainties.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}

function formatMetricVal(val, unit) {
  if (unit === "s^-1") return Number(val).toExponential(2);
  return Number(val).toFixed(1);
}
