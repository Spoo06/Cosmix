import { useState } from "react";
import { CONSEQUENCE_DOMAINS } from "../state/planetDefaults";

const SAMPLE_PROMPTS = [
  "Remove the Moon.",
  "Give Earth two moons.",
  "Increase Earth's axial tilt to 45 degrees.",
  "Make Earth rotate twice as fast.",
  "Add planetary rings.",
];

function formatRegime(regime) {
  if (!regime) return "—";
  return regime.replace(/_/g, " ");
}

function formatMetricName(name) {
  return name.replace(/_/g, " ");
}

function getHabitabilityTone(score) {
  if (score >= 0.72) return "high";
  if (score >= 0.4) return "mid";
  if (score >= 0.18) return "low";
  return "critical";
}

/**
 * Collapsible Right Panel: Natural-language experiment interface,
 * quantitative astrophysical summary, 7-domain Consequence Mapping,
 * and Scientific Confidence Meter.
 */
export function RightPanel({
  activeTab,
  collapsed,
  onToggleCollapse,
  experimentResult,
  consequenceReport,
  physicsSummary,
  isRunning,
  isSimulating,
  error,
  onDismissError,
  onRunExperiment,
  onResetPlanet,
  liveClaudeReady = false,
  useLiveClaude = false,
  onToggleLiveClaude,
}) {
  const [prompt, setPrompt] = useState("");
  const [syncBlender, setSyncBlender] = useState(false);
  const [expandedDomain, setExpandedDomain] = useState(null);

  const report = consequenceReport || experimentResult?.consequence_report || null;
  const overallConf = report?.overall_confidence;
  const confidencePct = overallConf ? Math.round(overallConf.score * 100) : 85;
  const habScore = report?.habitability_index ?? null;
  const habPct = habScore !== null ? Math.round(habScore * 100) : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;
    onRunExperiment(trimmed, syncBlender);
  };

  return (
    <aside
      className={`cosmix-panel cosmix-panel-right ${collapsed ? "is-collapsed" : ""}`}
    >
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">
          {activeTab === "experiments"
            ? "EXPERIMENT WORKSPACE"
            : "SCIENTIFIC CONSEQUENCES"}
        </span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand workspace panel" : "Collapse workspace panel"}
        >
          {collapsed ? "+" : "−"}
        </button>
      </div>

      {!collapsed && (
        <div className="cosmix-panel-body">
          <section className="cosmix-section">
            <div className="cosmix-section-title">
              <span>Ask COSMIX</span>
              <span className="cosmix-tag">
                {experimentResult ? experimentResult.mode : "MCP Ready"}
              </span>
            </div>

            <form className="cosmix-exp-form" onSubmit={handleSubmit}>
              <input
                type="text"
                className="cosmix-exp-input"
                placeholder="e.g. Remove the Moon and add rings..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isRunning}
              />
              <div className="cosmix-exp-actions">
                <div className="cosmix-exp-toggles">
                  <label className="cosmix-check-label">
                    <input
                      type="checkbox"
                      checked={syncBlender}
                      onChange={(e) => setSyncBlender(e.target.checked)}
                      disabled={isRunning}
                    />
                    <span>Sync Blender</span>
                  </label>
                  {liveClaudeReady && (
                    <label
                      className="cosmix-check-label"
                      title="Use live Anthropic Claude MCP orchestration"
                    >
                      <input
                        type="checkbox"
                        checked={useLiveClaude}
                        onChange={onToggleLiveClaude}
                        disabled={isRunning}
                      />
                      <span>Claude AI</span>
                    </label>
                  )}
                </div>
                <div className="cosmix-exp-btns">
                  <button
                    type="button"
                    className="cosmix-ctrl-btn cosmix-ctrl-subtle"
                    onClick={onResetPlanet}
                    disabled={isRunning}
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    className="cosmix-ctrl-btn is-active"
                    disabled={isRunning || !prompt.trim()}
                  >
                    {isRunning ? (
                      <span className="cosmix-btn-loading">
                        <span className="cosmix-spinner" aria-hidden="true" />
                        Running
                      </span>
                    ) : (
                      "Simulate"
                    )}
                  </button>
                </div>
              </div>
            </form>

            <div className="cosmix-chip-row">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="cosmix-chip-btn"
                  onClick={() => setPrompt(sample)}
                  disabled={isRunning}
                >
                  {sample}
                </button>
              ))}
            </div>

            {error && (
              <div className="cosmix-exp-error" role="alert">
                <span>{error}</span>
                {onDismissError && (
                  <button
                    type="button"
                    className="cosmix-error-close"
                    onClick={onDismissError}
                    aria-label="Dismiss error"
                  >
                    ×
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              <span>Assessment & Confidence</span>
              {isSimulating && <span className="cosmix-tag">Updating</span>}
            </div>

            <div className="cosmix-meter-stack">
              <div className="cosmix-meter-card">
                <div className="cosmix-meter-head">
                  <span className="cosmix-meter-label">Habitability Index</span>
                  <span className="cosmix-meter-val">
                    {habScore !== null ? `${habScore.toFixed(2)} / 1.00` : "Preview"}
                  </span>
                </div>
                <div className="cosmix-confidence-bar">
                  <div
                    className={`cosmix-hab-fill is-${habScore !== null ? getHabitabilityTone(habScore) : "high"}`}
                    style={{ width: `${habPct ?? 98}%` }}
                  />
                </div>
              </div>

              <div className="cosmix-meter-card">
                <div className="cosmix-meter-head">
                  <span className="cosmix-meter-label">Scientific Confidence</span>
                  <span className="cosmix-meter-head-right">
                    {overallConf && (
                      <span className={`cosmix-conf-pill is-${overallConf.level}`}>
                        {overallConf.level}
                      </span>
                    )}
                    <span className="cosmix-meter-val">{confidencePct}%</span>
                  </span>
                </div>
                <div className="cosmix-confidence-bar">
                  <div
                    className="cosmix-confidence-fill"
                    style={{ width: `${confidencePct}%` }}
                  />
                </div>
                <div className="cosmix-confidence-caption">
                  {overallConf
                    ? overallConf.basis
                    : "Baseline calibration · Adjust controls or run an experiment"}
                </div>
              </div>
            </div>

            {physicsSummary && (
              <div className="cosmix-physics-grid">
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Surface Temp</span>
                  <span className="cosmix-phys-v">
                    {physicsSummary.estimated_surface_temp_c.toFixed(1)} °C
                  </span>
                </div>
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Solar Flux</span>
                  <span className="cosmix-phys-v">
                    {Math.round(physicsSummary.solar_flux_w_m2)} W/m²
                  </span>
                </div>
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Tidal Forcing</span>
                  <span className="cosmix-phys-v">
                    {physicsSummary.relative_tidal_to_baseline.toFixed(2)}×
                  </span>
                </div>
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Orbital Year</span>
                  <span className="cosmix-phys-v">
                    {physicsSummary.orbital_period_days.toFixed(1)} d
                  </span>
                </div>
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Gravity</span>
                  <span className="cosmix-phys-v">
                    {physicsSummary.surface_gravity_m_s2.toFixed(2)} m/s²
                  </span>
                </div>
                <div className="cosmix-phys-cell">
                  <span className="cosmix-phys-k">Polar Circle</span>
                  <span className="cosmix-phys-v">
                    {physicsSummary.polar_circle_latitude_deg.toFixed(1)}°
                  </span>
                </div>
                <div className="cosmix-phys-cell is-wide">
                  <span className="cosmix-phys-k">Climate Regime</span>
                  <span className="cosmix-phys-v is-text">
                    {formatRegime(physicsSummary.climate_regime)}
                  </span>
                </div>
              </div>
            )}
          </section>

          {experimentResult && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                <span>Experiment Analysis</span>
                <span className="cosmix-tag">
                  {experimentResult.tool_calls_executed?.length || 0} tools
                </span>
              </div>
              <div className="cosmix-exp-block">
                <div className="cosmix-exp-meta">
                  <strong>Interpretation:</strong> {experimentResult.interpretation}
                </div>
                {experimentResult.modifications?.length > 0 && (
                  <div className="cosmix-mod-tags">
                    {experimentResult.modifications.map((m, idx) => (
                      <span key={idx} className="cosmix-mod-tag">
                        {m}
                      </span>
                    ))}
                  </div>
                )}
                <pre className="cosmix-exp-explanation">{experimentResult.explanation}</pre>
                {experimentResult.uncertainties?.length > 0 && (
                  <details className="cosmix-uncertainties">
                    <summary>
                      Model Uncertainties ({experimentResult.uncertainties.length})
                    </summary>
                    <ul>
                      {experimentResult.uncertainties.map((u, idx) => (
                        <li key={idx}>{u}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </section>
          )}

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              <span>7-Domain Consequences</span>
              <span className="cosmix-tag">{report ? "Live Python" : "Preview"}</span>
            </div>
            <div className="cosmix-domain-list">
              {CONSEQUENCE_DOMAINS.map((d) => {
                const liveDomain = report?.domains?.[d.key];
                const isExpanded = expandedDomain === d.key;
                const hasMetrics = Boolean(liveDomain?.metrics?.length);

                return (
                  <div
                    key={d.key}
                    className={`cosmix-domain-card ${isExpanded ? "is-expanded" : ""} ${hasMetrics ? "is-interactive" : ""}`}
                  >
                    <button
                      type="button"
                      className="cosmix-domain-trigger"
                      onClick={() =>
                        hasMetrics &&
                        setExpandedDomain((prev) => (prev === d.key ? null : d.key))
                      }
                      aria-expanded={hasMetrics ? isExpanded : undefined}
                    >
                      <div className="cosmix-domain-head">
                        <span className="cosmix-domain-title-wrap">
                          <span
                            className={`cosmix-sev-dot is-${liveDomain?.severity || "negligible"}`}
                            aria-hidden="true"
                          />
                          <span className="cosmix-domain-label">{d.label}</span>
                        </span>
                        <span className="cosmix-domain-badges">
                          {liveDomain?.severity && (
                            <span className={`cosmix-sev-pill is-${liveDomain.severity}`}>
                              {liveDomain.severity}
                            </span>
                          )}
                          {liveDomain && (
                            <span
                              className={`cosmix-conf-pill is-${liveDomain.confidence.level}`}
                            >
                              {liveDomain.confidence.level}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="cosmix-domain-status">
                        {liveDomain ? liveDomain.summary : d.status}
                      </div>
                    </button>

                    {isExpanded && liveDomain && (
                      <div className="cosmix-domain-details">
                        <div className="cosmix-domain-metrics">
                          {liveDomain.metrics.map((m) => (
                            <div key={m.name} className="cosmix-metric-row">
                              <span className="cosmix-metric-name">
                                {formatMetricName(m.name)}
                              </span>
                              <span className="cosmix-metric-vals">
                                {m.simulated_value} {m.unit}
                                {m.delta_percent !== null &&
                                  m.delta_percent !== undefined && (
                                    <span
                                      className={`cosmix-delta ${
                                        Math.abs(m.delta_percent) < 0.5
                                          ? "is-neutral"
                                          : m.delta_percent > 0
                                            ? "is-pos"
                                            : "is-neg"
                                      }`}
                                    >
                                      {m.delta_percent > 0 ? "+" : ""}
                                      {m.delta_percent.toFixed(1)}%
                                    </span>
                                  )}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="cosmix-domain-basis">
                          Basis: {liveDomain.confidence.basis} (
                          {Math.round(liveDomain.confidence.score * 100)}%)
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </aside>
  );
}
