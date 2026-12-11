import { CAMERA_PRESETS } from "../state/planetDefaults";
import { SURFACE_VIEWPOINTS_BY_REGION } from "../scene/SurfaceEnvironment";

/**
 * Bottom HUD bar: switches cleanly between Orbital Space Controls and Surface Viewpoints.
 */
export function TimelineBar({
  exploreMode,
  activeRegionId,
  surfaceViewpoint,
  onSelectSurfaceViewpoint,
  onReturnToOrbit,
  isPaused,
  onTogglePause,
  showOrbits,
  onToggleOrbits,
  showAtmosphere,
  onToggleAtmosphere,
  showMoon,
  onToggleMoon,
  onSelectCamera,
  timeMyr,
  onChangeTimeMyr,
}) {
  const activeViewpoints =
    SURFACE_VIEWPOINTS_BY_REGION[activeRegionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic;
  return (
    <footer className="cosmix-bottom-bar">
      <div className="cosmix-controls-row">
        <div className="cosmix-control-group">
          <button
            type="button"
            className={`cosmix-ctrl-btn ${!isPaused ? "is-active" : ""}`}
            onClick={onTogglePause}
          >
            {isPaused ? "Resume Motion" : "Pause Motion"}
          </button>

          {exploreMode === "surface" ? (
            <button
              type="button"
              className="cosmix-return-btn"
              onClick={onReturnToOrbit}
            >
              Return to Orbit
            </button>
          ) : (
            <button
              type="button"
              className="cosmix-ctrl-btn"
              onClick={() => onSelectCamera("overview")}
            >
              Reset Camera
            </button>
          )}
        </div>

        <div className="cosmix-control-group">
          {exploreMode === "surface"
            ? Object.entries(activeViewpoints).map(([key, vp]) => (
                <button
                  key={key}
                  type="button"
                  className={`cosmix-ctrl-btn cosmix-ctrl-subtle ${
                    surfaceViewpoint === key ? "is-active" : ""
                  }`}
                  onClick={() => onSelectSurfaceViewpoint(key)}
                >
                  {vp.label}
                </button>
              ))
            : Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  className="cosmix-ctrl-btn cosmix-ctrl-subtle"
                  onClick={() => onSelectCamera(key)}
                >
                  {preset.label}
                </button>
              ))}
        </div>

        {exploreMode !== "surface" && (
          <div className="cosmix-control-group">
            <button
              type="button"
              className={`cosmix-ctrl-btn ${showOrbits ? "is-active" : ""}`}
              onClick={onToggleOrbits}
            >
              Orbits
            </button>
            <button
              type="button"
              className={`cosmix-ctrl-btn ${showAtmosphere ? "is-active" : ""}`}
              onClick={onToggleAtmosphere}
            >
              Atmosphere
            </button>
            <button
              type="button"
              className={`cosmix-ctrl-btn ${showMoon ? "is-active" : ""}`}
              onClick={onToggleMoon}
            >
              Moon
            </button>
          </div>
        )}
      </div>

      <div className="cosmix-timeline-row">
        <span className="cosmix-timeline-label">TIME TRAVEL · EPOCH</span>
        <input
          type="range"
          min={0}
          max={1000}
          step={10}
          value={timeMyr}
          onChange={(e) => onChangeTimeMyr(Number(e.target.value))}
          className="cosmix-timeline-slider"
          aria-label="Geological time travel horizon in millions of years"
        />
        <span className="cosmix-timeline-readout">
          {timeMyr === 0 ? "0 Myr (Present)" : `+${timeMyr} Myr`}
        </span>
      </div>
    </footer>
  );
}
