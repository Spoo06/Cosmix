import { CAMERA_PRESETS } from "../state/planetDefaults";

const EPOCH_STOPS = [
  { myr: 0, label: "Now" },
  { myr: 100, label: "+100M" },
  { myr: 250, label: "+250M" },
  { myr: 500, label: "+500M" },
  { myr: 1000, label: "+1Gyr" },
];

/**
 * Bottom HUD dock: Camera/scene exploration controls + Interactive Geological Time Navigation.
 */
export function TimelineBar({
  isPaused,
  onTogglePause,
  showOrbits,
  onToggleOrbits,
  showAtmosphere,
  onToggleAtmosphere,
  showMoon,
  onToggleMoon,
  activeCameraPreset = "overview",
  onSelectCamera,
  timeMyr,
  onChangeTimeMyr,
}) {
  const sliderPct = Math.max(0, Math.min(100, (timeMyr / 1000) * 100));

  return (
    <footer className="cosmix-bottom-bar">
      <div className="cosmix-controls-row">
        <div className="cosmix-control-group">
          <button
            type="button"
            className={`cosmix-ctrl-btn ${!isPaused ? "is-active" : ""}`}
            onClick={onTogglePause}
          >
            {isPaused ? "▶ Resume Spin" : "❚❚ Pause Spin"}
          </button>
          <button
            type="button"
            className="cosmix-ctrl-btn"
            onClick={() => onSelectCamera("overview")}
          >
            Reset Camera
          </button>
        </div>

        <div className="cosmix-control-group" role="group" aria-label="Camera presets">
          {Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              className={`cosmix-ctrl-btn cosmix-ctrl-subtle ${
                activeCameraPreset === key ? "is-active" : ""
              }`}
              onClick={() => onSelectCamera(key)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="cosmix-control-group" role="group" aria-label="Scene layers">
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
      </div>

      <div className="cosmix-timeline-row">
        <span className="cosmix-timeline-label">GEOLOGICAL EPOCH</span>

        <div className="cosmix-epoch-stops" role="group" aria-label="Epoch quick jumps">
          {EPOCH_STOPS.map((stop) => (
            <button
              key={stop.myr}
              type="button"
              className={`cosmix-epoch-chip ${timeMyr === stop.myr ? "is-active" : ""}`}
              onClick={() => onChangeTimeMyr(stop.myr, true)}
            >
              {stop.label}
            </button>
          ))}
        </div>

        <input
          type="range"
          min={0}
          max={1000}
          step={10}
          value={timeMyr}
          style={{ "--slider-pct": `${sliderPct}%` }}
          onChange={(e) => onChangeTimeMyr(Number(e.target.value), false)}
          className="cosmix-range-input cosmix-timeline-slider"
          aria-label="Geological time travel horizon in millions of years"
        />

        <span className="cosmix-timeline-readout">
          {timeMyr === 0 ? "0 Myr · Present" : `+${timeMyr} Myr · Solar Drift`}
        </span>
      </div>
    </footer>
  );
}
