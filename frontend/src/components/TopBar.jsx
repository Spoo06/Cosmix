/**
 * Top navigation, active scenario readout, simulation status, and global view controls.
 */
export function TopBar({
  activeTab,
  onSelectTab,
  showClouds,
  onToggleClouds,
  panelsVisible,
  onTogglePanels,
  planetLabel = "Present-Day Earth",
  timeMyr = 0,
  backendHealth = { checked: false, online: false, mcp_tool_count: 0 },
  isSimulating = false,
  exploreMode = "orbit",
  showWildlife = true,
  onToggleWildlife,
  onReturnToOrbit,
  xrState,
  onStartVR,
  onStartAR,
  onExitXR,
}) {
  const statusState = isSimulating
    ? "busy"
    : !backendHealth.checked
      ? "checking"
      : backendHealth.online
        ? "online"
        : "offline";

  const statusText = isSimulating
    ? "Simulating Physics"
    : !backendHealth.checked
      ? "Connecting Engine"
      : backendHealth.online
        ? `Engine Online · ${backendHealth.mcp_tool_count || 0} MCP`
        : "3D Preview Mode";

  return (
    <header className="cosmix-topbar">
      <div className="cosmix-brand">
        <span className="cosmix-emblem" aria-hidden="true">
          <svg viewBox="0 0 32 32" className="cosmix-emblem-svg">
            <ellipse
              cx="16"
              cy="16"
              rx="13.5"
              ry="5.2"
              transform="rotate(-24 16 16)"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeOpacity="0.65"
            />
            <circle cx="16" cy="16" r="5.5" fill="currentColor" />
            <circle cx="26.2" cy="11.2" r="1.6" fill="#e0f2fe" />
          </svg>
        </span>
        <div>
          <div className="cosmix-title">COSMIX</div>
          <div className="cosmix-subtitle">BEYOND OUR REALITY</div>
        </div>
      </div>

      <div className="cosmix-topbar-center">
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
            className={`cosmix-nav-btn ${activeTab === "consequences" ? "is-active" : ""}`}
            onClick={() => onSelectTab("consequences")}
          >
            Consequence Mode
          </button>
          <button
            type="button"
            className={`cosmix-nav-btn ${activeTab === "experiments" ? "is-active" : ""}`}
            onClick={() => onSelectTab("experiments")}
          >
            Experiments
          </button>
          <button
            type="button"
            className={`cosmix-nav-btn ${activeTab === "compare" ? "is-active" : ""}`}
            onClick={() => onSelectTab("compare")}
          >
            Compare
          </button>
        </nav>

        <div className="cosmix-world-pill" title="Active simulated planetary configuration">
          <span className="cosmix-world-name">{planetLabel}</span>
          <span className="cosmix-world-sep" aria-hidden="true">·</span>
          <span className="cosmix-world-epoch">
            {timeMyr === 0 ? "t = 0 Myr" : `+${timeMyr} Myr`}
          </span>
        </div>
      </div>

      <div className="cosmix-top-actions">
        <div
          className={`cosmix-status-pill is-${statusState}`}
          title={
            backendHealth.online
              ? "Connected to FastAPI Python simulation & MCP server"
              : "Backend offline — interactive 3D controls remain active"
          }
        >
          <span className="cosmix-status-dot" aria-hidden="true" />
          <span>{statusText}</span>
        </div>

        {exploreMode === "surface" && (
          <>
            <button
              type="button"
              className="cosmix-pill-btn is-on"
              onClick={onReturnToOrbit}
              title="Return to Orbital View"
            >
              Orbit
            </button>
            <button
              type="button"
              className={`cosmix-pill-btn ${showWildlife ? "is-on" : ""}`}
              onClick={onToggleWildlife}
              title="Toggle habitat wildlife"
            >
              Wildlife
            </button>
          </>
        )}

        {xrState?.active ? (
          <button
            type="button"
            className="cosmix-pill-btn is-on"
            onClick={onExitXR}
            title="Exit WebXR session"
          >
            Exit {xrState.mode === "ar" ? "AR" : "VR"}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="cosmix-pill-btn"
              onClick={onStartVR}
              title="Launch immersive WebXR VR session"
            >
              VR
            </button>
            <button
              type="button"
              className="cosmix-pill-btn"
              onClick={onStartAR}
              title="Launch WebXR AR passthrough session"
            >
              AR
            </button>
          </>
        )}

        <button
          type="button"
          className={`cosmix-pill-btn ${showClouds ? "is-on" : ""}`}
          onClick={onToggleClouds}
          title="Toggle atmospheric cloud deck"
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
