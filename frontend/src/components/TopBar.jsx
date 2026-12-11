/**
 * Top navigation and minimal global view controls for COSMIX.
 */
export function TopBar({
  activeTab,
  onSelectTab,
  showClouds,
  onToggleClouds,
  panelsVisible,
  onTogglePanels,
}) {
  return (
    <header className="cosmix-topbar">
      <div className="cosmix-brand">
        <span className="cosmix-emblem" aria-hidden="true">
          <span className="cosmix-emblem-core" />
        </span>
        <div>
          <div className="cosmix-title">COSMIX</div>
          <div className="cosmix-subtitle">BEYOND OUR REALITY</div>
        </div>
      </div>

      <nav className="cosmix-nav" aria-label="Workspace navigation">
        <button
          type="button"
          className={`cosmix-nav-btn ${activeTab === "explore" ? "is-active" : ""}`}
          onClick={() => onSelectTab("explore")}
        >
          Exploration
        </button>
        <button
          type="button"
          className={`cosmix-nav-btn ${activeTab === "experiments" ? "is-active" : ""}`}
          onClick={() => onSelectTab("experiments")}
        >
          Experiments
        </button>
      </nav>

      <div className="cosmix-top-actions">
        <button
          type="button"
          className={`cosmix-pill-btn ${showClouds ? "is-on" : ""}`}
          onClick={onToggleClouds}
          title="Toggle cloud layer"
        >
          Clouds
        </button>
        <button
          type="button"
          className={`cosmix-pill-btn ${panelsVisible ? "is-on" : ""}`}
          onClick={onTogglePanels}
          title="Show or hide telemetry panels"
        >
          {panelsVisible ? "Hide HUD" : "Show HUD"}
        </button>
      </div>
    </header>
  );
}
