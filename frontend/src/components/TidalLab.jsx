import { useEffect, useMemo, useState } from "react";
import { computeTides } from "../state/tides";
import { EXTRA_MOON_TEMPLATES } from "../state/planetDefaults";
import { SUN_POSITION } from "../scene/SpaceEnvironment";

export function TidalLab({ planetState, moonAnglesRef, seasonAngleDeg, isPaused, onUpdatePlanetState }) {
  const [isOpen, setIsOpen] = useState(false);
  const [lon, setLon] = useState(0);

  // Only advance animated tidal phase when expanded and unpaused
  useEffect(() => {
    if (!isOpen || isPaused) return;
    const id = setInterval(() => {
      setLon((v) => (v + 0.1) % (Math.PI * 2));
    }, 180);
    return () => clearInterval(id);
  }, [isOpen, isPaused]);

  const count = planetState.moons?.length ?? 0;

  const one = useMemo(
    () => computeTides({ ...planetState, moons: EXTRA_MOON_TEMPLATES.slice(0, 1) }),
    [planetState]
  );

  const select = (n) =>
    onUpdatePlanetState(
      (prev) => ({
        ...prev,
        label: n === 2 ? "Binary-Moon Earth" : "One-Moon Earth",
        experiment_tags: [n === 2 ? "multi_moon" : "custom"],
        moons: EXTRA_MOON_TEMPLATES.slice(0, n).map((m) => ({ ...m })),
      }),
      { immediate: true }
    );

  if (!isOpen) {
    return (
      <div className="cosmix-tidal-pill" role="region" aria-label="Tidal lab minimized">
        <span className="cosmix-tidal-pill-title">Tidal Lab</span>
        <span className="cosmix-tidal-pill-meta">
          {count} {count === 1 ? "Moon" : "Moons"}
        </span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={() => setIsOpen(true)}
          aria-expanded="false"
          aria-label="Expand Tidal Lab"
          title="Expand Tidal Lab"
        >
          +
        </button>
      </div>
    );
  }

  const sun = seasonAngleDeg == null
    ? Math.atan2(SUN_POSITION[2], SUN_POSITION[0])
    : (seasonAngleDeg * Math.PI) / 180;
  const tides = computeTides(planetState, moonAnglesRef.current, sun);
  const h = tides.height(lon);
  const waterY = 45 - h * 25;
  const curve = Array.from({ length: 61 }, (_, i) =>
    `${i * 5},${30 - tides.height((i / 60) * Math.PI * 2) * 22}`).join(" ");
  const ratio = tides.forcing / one.forcing;

  return (
    <div style={box} role="region" aria-label="Tidal lab">
      <div style={headerRow}>
        <span style={{ fontWeight: 600 }}>Tidal Lab</span>
        <button
          type="button"
          className="cosmix-collapse-btn"
          onClick={() => setIsOpen(false)}
          aria-expanded="true"
          aria-label="Minimize Tidal Lab"
          title="Minimize Tidal Lab"
        >
          −
        </button>
      </div>
      <div role="group" aria-label="Scenario" style={{ display: "flex", gap: 6, margin: "8px 0" }}>
        {[[2, "Two moons"], [1, "One moon"]].map(([n, text]) => (
          <button key={n} type="button" aria-pressed={count === n} onClick={() => select(n)}
            className={`cosmix-layer-chip ${count === n ? "is-on" : ""}`}>{text}</button>
        ))}
      </div>
      <dl style={grid}>
        <dt>Active moons</dt><dd>{count}</dd>
        <dt>Orbits</dt>
        <dd>{(planetState.moons || []).map((m) =>
          `${m.name} ${Math.round(m.semi_major_axis_km / 1000)}k km, ${m.inclination_deg}°`).join("; ") || "none"}</dd>
        <dt>Influence share</dt>
        <dd>{tides.bodies.map((b) => `${b.name} ${Math.round((100 * b.k) / tides.forcing)}%`).join(", ")}</dd>
        <dt>Mean forcing</dt><dd>{tides.forcing.toFixed(2)} (vs one Moon: {ratio.toFixed(2)}×)</dd>
        <dt>Range now</dt><dd>{tides.range.toFixed(2)} m (amplitude {(tides.range / 2).toFixed(2)} m)</dd>
        <dt>Aligned / opposed</dt><dd>{tides.springRange.toFixed(2)} / {tides.neapRange.toFixed(2)} m</dd>
        <dt>Intertidal strip</dt><dd>{Math.round(tides.intertidalWidth)} m on a 1:100 shore</dd>
      </dl>
      <svg viewBox="0 0 300 90" width="100%" role="img" aria-label="Coast cross-section">
        <rect x="0" y={waterY} width="300" height={90 - waterY} fill="#1d6fa5" />
        <polygon points="80,90 300,5 300,90" fill="#8a7658" />
        <text x="6" y="14" fill="#e2e8f0" fontSize="11">
          {h >= 0 ? "Above" : "Below"} mean sea level: {Math.abs(h).toFixed(2)} m
        </text>
      </svg>
      <svg viewBox="0 0 300 60" width="100%" role="img" aria-label="Water height around the equator">
        <line x1="0" y1="30" x2="300" y2="30" stroke="#64748b" />
        <polyline points={curve} fill="none" stroke="#7dd3fc" strokeWidth="2" />
        <circle cx={(lon / (Math.PI * 2)) * 300} cy={30 - h * 22} r="4" fill="#fff" />
      </svg>
      <p style={{ margin: "6px 0" }}>
        {count > 1
          ? "Likely direction: wider intertidal zones, stronger tidal currents and mixing, higher flood exposure on low coasts."
          : "Reference case: present-day scale of intertidal habitat, mixing and coastal exposure."}
      </p>
      <small>Open-ocean equilibrium estimate. Real coasts depend on basin shape and resonance; ecological effects are qualitative.</small>
    </div>
  );
}

const box = { position: "fixed", bottom: "7rem", left: "50%", transform: "translateX(-50%)",
  zIndex: 25, width: "min(360px, 92vw)", maxHeight: "55vh", overflowY: "auto", padding: 10,
  borderRadius: 10, background: "rgba(8,15,30,0.92)", border: "1px solid rgba(56, 189, 248, 0.22)",
  color: "#e2e8f0", fontSize: 12 };
const headerRow = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 };
const grid = { display: "grid", gridTemplateColumns: "auto 1fr", gap: "3px 10px", margin: 0 };
