import { useState } from "react";
import { CONSEQUENCE_DOMAINS } from "../state/planetDefaults";

const SAMPLE_PROMPTS = [
  "Remove the Moon.",
  "Give Earth two moons.",
  "Increase Earth's axial tilt to 45 degrees.",
  "Make Earth rotate twice as fast.",
  "Add planetary rings.",
];

/**
 * Collapsible Right Panel: Natural-language experiment interface,
 * 7-domain Consequence Mapping, and Scientific Confidence Meter.
 */
export function RightPanel({
  activeTab,
  collapsed,
  onToggleCollapse,
  consequenceReport,
  activeRegionData,
  onEnterSurface,
  experimentResult,
  isRunning,
  error,
  onRunExperiment,
  onResetPlanet,
}) {
  const [prompt, setPrompt] = useState("");
  const [syncBlender, setSyncBlender] = useState(false);

  const report = consequenceReport || experimentResult?.consequence_report;
  const overallConf = report?.overall_confidence;
  const confidencePct = overallConf ? Math.round(overallConf.score * 100) : 85;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;
    onRunExperiment(trimmed, syncBlender);
  };

  return (
    <aside className={`cosmix-panel cosmix-panel-right ${collapsed ? "is-collapsed" : ""}`}>
      <div className="cosmix-panel-header">
        <span className="cosmix-panel-kicker">
          {activeTab === "experiments" ? "EXPERIMENT WORKSPACE" : "CONSEQUENCE MAPPING"}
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
              Ask COSMIX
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
                <label className="cosmix-check-label">
                  <input
                    type="checkbox"
                    checked={syncBlender}
                    onChange={(e) => setSyncBlender(e.target.checked)}
                    disabled={isRunning}
                  />
                  <span>Sync Blender</span>
                </label>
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
                    {isRunning ? "Running..." : "Simulate"}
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

            {error && <div className="cosmix-exp-error">{error}</div>}
          </section>

          {experimentResult && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">Experiment Analysis</div>
              <div className="cosmix-exp-block">
                <div className="cosmix-exp-meta">
                  <strong>Request:</strong> {experimentResult.user_request}
                </div>
                <div className="cosmix-exp-meta">
                  <strong>Interpretation:</strong> {experimentResult.interpretation}
                </div>
                {experimentResult.modifications?.length > 0 && (
                  <div className="cosmix-exp-meta">
                    <strong>Modifications:</strong> {experimentResult.modifications.join(" · ")}
                  </div>
                )}
                <pre className="cosmix-exp-explanation">{experimentResult.explanation}</pre>
                {experimentResult.uncertainties?.length > 0 && (
                  <details className="cosmix-uncertainties">
                    <summary>Uncertainties ({experimentResult.uncertainties.length})</summary>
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

          {activeRegionData && (
            <section className="cosmix-section">
              <div className="cosmix-section-title">
                Selected Region · {activeRegionData.name}
                <span className={`cosmix-conf-pill is-${activeRegionData.confidence?.level || "approximate"}`}>
                  {activeRegionData.confidence?.level || "approximate"}
                </span>
              </div>
              <div className="cosmix-metric-list">
                {(activeRegionData.calculated_metrics || []).slice(0, 3).map((m) => (
                  <div key={m.name} className="cosmix-metric-row">
                    <div className="cosmix-metric-top">
                      <span className="cosmix-metric-name">{m.label}</span>
                      <span className="cosmix-mono">
                        {Number(m.simulated_value).toFixed(1)} {m.unit}
                      </span>
                    </div>
                    <div className="cosmix-metric-vals">
                      <span className="cosmix-muted">Base: {Number(m.baseline_value).toFixed(1)}</span>
                      <span className="cosmix-muted">
                        Δ {m.delta_value >= 0 ? "+" : ""}
                        {Number(m.delta_value).toFixed(1)} {m.unit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {onEnterSurface && (
                <button
                  type="button"
                  className="cosmix-surface-launch-btn"
                  onClick={() => onEnterSurface(activeRegionData.region_id)}
                >
                  Explore {activeRegionData.name}
                </button>
              )}
            </section>
          )}

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              7-Domain Consequences{" "}
              <span className="cosmix-tag">{report ? "Live Python" : "Preview"}</span>
            </div>
            <div className="cosmix-domain-list">
              {CONSEQUENCE_DOMAINS.map((d) => {
                const liveDomain = report?.domains?.[d.key];
                return (
                  <div key={d.key} className="cosmix-domain-row">
                    <div className="cosmix-domain-head">
                      <span className="cosmix-domain-label">{d.label}</span>
                      {liveDomain && (
                        <span className={`cosmix-conf-pill is-${liveDomain.confidence.level}`}>
                          {liveDomain.confidence.level}
                        </span>
                      )}
                    </div>
                    <div className="cosmix-domain-status">
                      {liveDomain ? liveDomain.summary : d.status}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="cosmix-section">
            <div className="cosmix-section-title">
              Scientific Confidence Meter
              {overallConf && (
                <span className={`cosmix-conf-pill is-${overallConf.level}`}>
                  {overallConf.level}
                </span>
              )}
            </div>
            <div className="cosmix-confidence-bar">
              <div className="cosmix-confidence-fill" style={{ width: `${confidencePct}%` }} />
            </div>
            <div className="cosmix-confidence-caption">
              {overallConf
                ? `${overallConf.basis} (${confidencePct}%)`
                : "Available for preview · Run an experiment to compute live confidence"}
            </div>
          </section>
        </div>
      )}
    </aside>
  );
}
