import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeRegionalImpacts, DEFAULT_PLANET_STATE, GEOGRAPHICAL_LOCATIONS } from "./state/planetDefaults";
import { MODEL_TIME_MILESTONES } from "./state/earthConsequences";
import { PlanetaryScene } from "./scene/PlanetaryScene";
import { getDefaultViewpointForRegion, SURFACE_VIEWPOINTS_BY_REGION, SurfaceEnvironment } from "./scene/SurfaceEnvironment";
import { ComparisonView } from "./scene/ComparisonView";
import { TopBar } from "./components/TopBar";
import { LeftPanel } from "./components/LeftPanel";
import { RightPanel } from "./components/RightPanel";
import { RegionalPanel } from "./components/RegionalPanel";
import { EarthConsequencePanel } from "./components/EarthConsequencePanel";
import { TidalLab } from "./components/TidalLab";
import { TimelineBar } from "./components/TimelineBar";

const INITIAL_CONSEQUENCE_LAYERS = {
  climateZones: true,
  tidalLayer: true,
  windLayer: true,
  stabilityLayer: true,
  hotspots: true,
  baselineGhost: false,
};

export default function App() {
  const [planetState, setPlanetState] = useState(DEFAULT_PLANET_STATE);
  const [simSnapshot, setSimSnapshot] = useState(null);
  const [backendHealth, setBackendHealth] = useState({
    checked: false,
    online: false,
    live_claude_ready: false,
    mcp_tool_count: 0,
  });

  const [activeTab, setActiveTab] = useState("explore");
  const [showOrbits, setShowOrbits] = useState(true);
  const [showAtmosphere, setShowAtmosphere] = useState(true);
  const [showMoon, setShowMoon] = useState(true);
  const [showClouds, setShowClouds] = useState(true);
  const [isPaused, setIsPaused] = useState(false);

  const [panelsVisible, setPanelsVisible] = useState(true);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  const [experimentResult, setExperimentResult] = useState(null);
  const [isRunningExperiment, setIsRunningExperiment] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [experimentError, setExperimentError] = useState(null);
  const [useLiveClaude, setUseLiveClaude] = useState(false);

  const [cameraCommand, setCameraCommand] = useState({ preset: "overview", seq: 0 });

  // Earth Consequence Mode state
  const [consequenceSubTab, setConsequenceSubTab] = useState("impacts");
  const [consequenceLayers, setConsequenceLayers] = useState(INITIAL_CONSEQUENCE_LAYERS);
  const [selectedHotspotId, setSelectedHotspotId] = useState(null);
  const [seasonAngleDeg, setSeasonAngleDeg] = useState(null);
  const [isSeasonPlaying, setIsSeasonPlaying] = useState(false);
  const [isEpochPlaying, setIsEpochPlaying] = useState(false);
  const [previewBaseline, setPreviewBaseline] = useState(false);

  // Surface Biome & WebXR state
  const [exploreMode, setExploreMode] = useState("orbit"); // "orbit" | "surface"
  const [activeRegionId, setActiveRegionId] = useState("arctic");
  const [surfaceViewpoint, setSurfaceViewpoint] = useState("fjord");
  const [showWildlife, setShowWildlife] = useState(true);
  const xrControllerRef = useRef(null);
  const [xrState, setXrState] = useState({ active: false, mode: null });
  const [xrNotice, setXrNotice] = useState(null);

  const handleXRReady = useCallback((ctrl) => {
    xrControllerRef.current = ctrl;
  }, []);

  const handleStartXR = useCallback(async (sessionMode) => {
    setXrNotice(null);
    try {
      if (!xrControllerRef.current) throw new Error("3D viewport initializing...");
      await xrControllerRef.current.startSession(sessionMode);
    } catch (err) {
      setXrNotice(err instanceof Error ? err.message : "Unable to start WebXR session.");
      setTimeout(() => setXrNotice(null), 5000);
    }
  }, []);

  const handleExitXR = useCallback(async () => {
    await xrControllerRef.current?.endSession();
  }, []);

  const handleSelectLocation = useCallback((location) => {
    setActiveRegionId(location.id);
    setSurfaceViewpoint(getDefaultViewpointForRegion(location.id));
    setExploreMode("surface");
    setRightCollapsed(false);
    setPanelsVisible(true);
  }, []);

  const handleSelectRegionById = useCallback((regionId) => {
    const loc = GEOGRAPHICAL_LOCATIONS.find((l) => l.id === regionId) || GEOGRAPHICAL_LOCATIONS[0];
    handleSelectLocation(loc);
  }, [handleSelectLocation]);

  const handleReturnToOrbit = useCallback(() => {
    setExploreMode("orbit");
  }, []);

  const moonAnglesRef = useRef([]);
  const simTimerRef = useRef(null);
  const simSeqRef = useRef(0);

  const runSimulateRequest = useCallback(async (nextState) => {
    const reqId = ++simSeqRef.current;
    setIsSimulating(true);
    try {
      const resp = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planet_state: nextState,
          time_myr: nextState.time_myr,
        }),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = await resp.json();
      if (reqId !== simSeqRef.current) return;
      if (data.planet_state) setPlanetState(data.planet_state);
      setSimSnapshot({
        physics_summary: data.physics_summary,
        consequence_report: data.consequence_report,
      });
      setBackendHealth((prev) => ({ ...prev, checked: true, online: true }));
    } catch {
      if (reqId === simSeqRef.current) {
        setBackendHealth((prev) => ({ ...prev, checked: true, online: false }));
      }
    } finally {
      if (reqId === simSeqRef.current) {
        setIsSimulating(false);
      }
    }
  }, []);

  const scheduleSimulate = useCallback(
    (nextState, immediate = false) => {
      if (simTimerRef.current) {
        clearTimeout(simTimerRef.current);
        simTimerRef.current = null;
      }
      if (immediate) {
        runSimulateRequest(nextState);
      } else {
        simTimerRef.current = setTimeout(() => {
          runSimulateRequest(nextState);
        }, 200);
      }
    },
    [runSimulateRequest]
  );

  // Hydrate initial backend health and simulation snapshot on mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [healthRes, planetRes] = await Promise.all([
          fetch("/api/health"),
          fetch("/api/planet"),
        ]);
        if (!active) return;

        if (healthRes.ok) {
          const h = await healthRes.json();
          setBackendHealth({
            checked: true,
            online: h.status === "ok",
            live_claude_ready: Boolean(h.live_claude_ready),
            mcp_tool_count: h.mcp_tool_count ?? 0,
          });
        } else {
          setBackendHealth((prev) => ({ ...prev, checked: true, online: false }));
        }

        if (planetRes.ok) {
          const p = await planetRes.json();
          if (p.planet_state) setPlanetState(p.planet_state);
          setSimSnapshot({
            physics_summary: p.physics_summary,
            consequence_report: p.consequence_report,
          });
        }
      } catch {
        if (active) {
          setBackendHealth((prev) => ({ ...prev, checked: true, online: false }));
        }
      }
    })();

    return () => {
      active = false;
      if (simTimerRef.current) clearTimeout(simTimerRef.current);
    };
  }, []);

  // Seasonal cycle animation loop in Earth Consequence Mode
  useEffect(() => {
    if (!isSeasonPlaying || activeTab !== "consequences") return;
    const id = setInterval(() => {
      setSeasonAngleDeg((prev) => {
        const cur = prev === null ? 0 : prev;
        return (cur + 3) % 360;
      });
    }, 60);
    return () => clearInterval(id);
  }, [isSeasonPlaying, activeTab]);

  // Geological epoch progression loop across supported milestones
  useEffect(() => {
    if (!isEpochPlaying || activeTab !== "consequences") return;
    const id = setInterval(() => {
      setPlanetState((prev) => {
        const idx = MODEL_TIME_MILESTONES.findIndex((m) => m.myr > prev.time_myr);
        const nextMyr =
          idx === -1 ? MODEL_TIME_MILESTONES[0].myr : MODEL_TIME_MILESTONES[idx].myr;
        const next = { ...prev, time_myr: nextMyr };
        scheduleSimulate(next, true);
        if (idx === -1) {
          setIsEpochPlaying(false);
        }
        return next;
      });
    }, 1600);
    return () => clearInterval(id);
  }, [isEpochPlaying, activeTab, scheduleSimulate]);

  const handleSelectCamera = (preset) => {
    setCameraCommand((prev) => ({ preset, seq: prev.seq + 1 }));
  };

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    if (!panelsVisible) setPanelsVisible(true);
    if (tab === "experiments" || tab === "consequences") setRightCollapsed(false);
    if (tab !== "consequences") {
      setPreviewBaseline(false);
      setIsSeasonPlaying(false);
      setIsEpochPlaying(false);
    }
  };

  const handleUpdatePlanetState = useCallback(
    (updater, { immediate = false } = {}) => {
      setExperimentError(null);
      setPreviewBaseline(false);
      setExperimentResult(null);
      setSimSnapshot(null);
      setPlanetState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        scheduleSimulate(next, immediate);
        return next;
      });
    },
    [scheduleSimulate]
  );

  const handleApplyPreset = useCallback(
    (presetSlot) => {
      if (!presetSlot?.buildState) return;
      setExperimentError(null);
      setExperimentResult(null);
      setPreviewBaseline(false);
      const next = presetSlot.buildState();
      setPlanetState(next);
      scheduleSimulate(next, true);
    },
    [scheduleSimulate]
  );

  const handleTimeTravelChange = (myr, immediate = false) => {
    handleUpdatePlanetState(
      (prev) => ({ ...prev, time_myr: myr }),
      { immediate }
    );
  };

  const handleRunExperiment = async (prompt, syncBlender = false) => {
    if (simTimerRef.current) {
      clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
    setIsRunningExperiment(true);
    setExperimentError(null);
    setPreviewBaseline(false);
    try {
      const resp = await fetch("/api/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          sync_blender: syncBlender,
          use_live_claude: useLiveClaude,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `Backend returned HTTP ${resp.status}`);
      }
      const data = await resp.json();
      setPlanetState(data.planet_state);
      setSimSnapshot({
        physics_summary: data.physics_summary,
        consequence_report: data.consequence_report,
      });
      setExperimentResult(data);
      setBackendHealth((prev) => ({ ...prev, checked: true, online: true }));
    } catch (err) {
      setExperimentError(
        err instanceof Error
          ? `${err.message} (Ensure FastAPI backend is running on port 8000)`
          : "Unable to reach COSMIX backend on port 8000"
      );
    } finally {
      setIsRunningExperiment(false);
    }
  };

  const handleResetPlanet = async () => {
    if (simTimerRef.current) {
      clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
    setExperimentError(null);
    setExperimentResult(null);
    setPreviewBaseline(false);
    setSeasonAngleDeg(null);
    setIsSeasonPlaying(false);
    setIsEpochPlaying(false);
    const resetBase = structuredClone(DEFAULT_PLANET_STATE);
    setPlanetState(resetBase);
    setIsSimulating(true);
    try {
      const resp = await fetch("/api/planet/reset", { method: "POST" });
      if (resp.ok) {
        const data = await resp.json();
        if (data.planet_state) setPlanetState(data.planet_state);
        setSimSnapshot({
          physics_summary: data.physics_summary,
          consequence_report: data.consequence_report,
        });
        setBackendHealth((prev) => ({ ...prev, checked: true, online: true }));
      }
    } catch {
      setSimSnapshot(null);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleToggleConsequenceLayer = (key) => {
    setConsequenceLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeReport =
    experimentResult?.consequence_report ?? simSnapshot?.consequence_report ?? null;
  const activePhysics =
    experimentResult?.physics_summary ?? simSnapshot?.physics_summary ?? null;

  const isConsequenceMode = activeTab === "consequences";
  const isCompareMode = activeTab === "compare";
  const displayedPlanetState =
    isConsequenceMode && previewBaseline ? DEFAULT_PLANET_STATE : planetState;
  const displayedPhysics =
    isConsequenceMode && previewBaseline ? null : activePhysics;

  const regionalImpacts = useMemo(
    () => computeRegionalImpacts(displayedPlanetState, displayedPhysics),
    [displayedPlanetState, displayedPhysics]
  );
  const activeRegionData = regionalImpacts[activeRegionId] || regionalImpacts.arctic;
  const regionViewpoints = SURFACE_VIEWPOINTS_BY_REGION[activeRegionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic;

  return (
    <div className="cosmix-root">
      {isCompareMode ? (
        <ComparisonView
          planetState={planetState}
          physicsSummary={activePhysics}
          baselinePhysics={null}
          showOrbits={showOrbits}
          showAtmosphere={showAtmosphere}
          showMoon={showMoon}
          showClouds={showClouds}
          isPaused={isPaused}
        />
      ) : exploreMode === "surface" ? (
        <SurfaceEnvironment
          planetState={displayedPlanetState}
          regionData={activeRegionData}
          surfaceViewpoint={surfaceViewpoint}
          isPaused={isPaused}
          showWildlife={showWildlife}
          onXRReady={handleXRReady}
          onXRStateChange={setXrState}
          arMode={xrState.active && xrState.mode === "ar"}
        />
      ) : (
        <PlanetaryScene
          moonAnglesRef={moonAnglesRef}
          planetState={displayedPlanetState}
          physicsSummary={displayedPhysics}
          showOrbits={showOrbits}
          showAtmosphere={showAtmosphere}
          showMoon={showMoon}
          showClouds={showClouds}
          isPaused={isPaused}
          cameraCommand={cameraCommand}
          seasonAngleDeg={isConsequenceMode ? seasonAngleDeg : null}
          consequenceMode={isConsequenceMode}
          consequenceLayers={consequenceLayers}
          selectedHotspotId={selectedHotspotId}
          onSelectHotspot={(id) => {
            setSelectedHotspotId(id);
            if (id) {
              setRightCollapsed(false);
              if (!panelsVisible) setPanelsVisible(true);
            }
          }}
          onSelectLocation={handleSelectLocation}
          activeRegionId={activeRegionId}
          showMarkers={!isConsequenceMode}
          onXRReady={handleXRReady}
          onXRStateChange={setXrState}
        />
      )}

      {xrNotice && (
        <div
          style={{
            position: "fixed",
            top: "4.6rem",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 30,
            padding: "0.45rem 0.9rem",
            borderRadius: "999px",
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(56, 189, 248, 0.45)",
            color: "#e2e8f0",
            fontSize: "0.78rem",
          }}
        >
          {xrNotice}
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === "compare" && exploreMode === "surface") setExploreMode("orbit");
          handleSelectTab(tab);
        }}
        showClouds={showClouds}
        onToggleClouds={() => setShowClouds((v) => !v)}
        panelsVisible={panelsVisible}
        onTogglePanels={() => setPanelsVisible((v) => !v)}
        planetLabel={displayedPlanetState.label}
        timeMyr={displayedPlanetState.time_myr}
        exploreMode={exploreMode}
        showWildlife={showWildlife}
        onToggleWildlife={() => setShowWildlife((v) => !v)}
        onReturnToOrbit={handleReturnToOrbit}
      />

      {/* Surface Biome Viewpoint & Region Strip when inside an Earth environment */}
      {exploreMode === "surface" && !isCompareMode && (
        <div className="cosmix-layer-strip" role="toolbar" aria-label="Surface Biome Viewpoints">
          {Object.entries(regionViewpoints).map(([vpKey, vp]) => (
            <button
              key={vpKey}
              type="button"
              className={`cosmix-layer-chip ${surfaceViewpoint === vpKey ? "is-on" : ""}`}
              onClick={() => setSurfaceViewpoint(vpKey)}
            >
              {vp.label}
            </button>
          ))}
        </div>
      )}

      {/* Floating 3D Layer Strip in Earth Consequence Mode */}
      {isConsequenceMode && (
        <div className="cosmix-layer-strip" role="toolbar" aria-label="Earth Consequence 3D Layers">
          {[
            { key: "climateZones", label: "Climate Zones" },
            { key: "tidalLayer", label: "Tidal Bulge" },
            { key: "windLayer", label: "Coriolis Winds" },
            { key: "stabilityLayer", label: "Axis Drift" },
            { key: "hotspots", label: "Hotspots" },
            { key: "baselineGhost", label: "23.4° Ghost" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              className={`cosmix-layer-chip ${consequenceLayers[item.key] ? "is-on" : ""}`}
              onClick={() => handleToggleConsequenceLayer(item.key)}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className={`cosmix-layer-chip cosmix-layer-ab ${previewBaseline ? "is-baseline" : ""}`}
            onClick={() => setPreviewBaseline((v) => !v)}
            title="Switch 3D view between Baseline Earth and Modified Earth"
          >
            {previewBaseline ? "Viewing: Baseline Earth" : "A/B: Preview Baseline"}
          </button>
        </div>
      )}

      {panelsVisible && (
        <>
          <LeftPanel
            planetState={planetState}
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            onUpdatePlanetState={handleUpdatePlanetState}
            onApplyPreset={handleApplyPreset}
            onResetPlanet={handleResetPlanet}
          />

          {exploreMode === "surface" && !isCompareMode ? (
            <RegionalPanel
              regionData={activeRegionData}
              collapsed={rightCollapsed}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              onReturnToOrbit={handleReturnToOrbit}
              onSelectRegion={handleSelectRegionById}
              backendOnline={backendHealth.online}
            />
          ) : isConsequenceMode ? (
            <EarthConsequencePanel
              planetState={planetState}
              physicsSummary={activePhysics}
              consequenceReport={activeReport}
              collapsed={rightCollapsed}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              backendOnline={backendHealth.online}
              isSimulating={isSimulating}
              activeSubTab={consequenceSubTab}
              onChangeSubTab={setConsequenceSubTab}
              selectedHotspotId={selectedHotspotId}
              onSelectHotspot={setSelectedHotspotId}
              seasonAngleDeg={seasonAngleDeg}
              onChangeSeasonAngle={(deg) => {
                setIsSeasonPlaying(false);
                setSeasonAngleDeg(deg);
              }}
              isSeasonPlaying={isSeasonPlaying}
              onToggleSeasonPlay={() => setIsSeasonPlaying((v) => !v)}
              isEpochPlaying={isEpochPlaying}
              onToggleEpochPlay={() => setIsEpochPlaying((v) => !v)}
              onChangeTimeMyr={handleTimeTravelChange}
              previewBaseline={previewBaseline}
              onTogglePreviewBaseline={() => setPreviewBaseline((v) => !v)}
              consequenceLayers={consequenceLayers}
              onToggleLayer={handleToggleConsequenceLayer}
            />
          ) : (
            <RightPanel
              activeTab={activeTab}
              collapsed={rightCollapsed}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              experimentResult={experimentResult}
              consequenceReport={activeReport}
              physicsSummary={activePhysics}
              isRunning={isRunningExperiment}
              isSimulating={isSimulating}
              error={experimentError}
              onDismissError={() => setExperimentError(null)}
              onRunExperiment={handleRunExperiment}
              onResetPlanet={handleResetPlanet}
              liveClaudeReady={backendHealth.live_claude_ready}
              useLiveClaude={useLiveClaude}
              onToggleLiveClaude={() => setUseLiveClaude((v) => !v)}
            />
          )}
        </>
      )}

      {!isCompareMode && exploreMode === "orbit" && (
        <TidalLab
          planetState={displayedPlanetState}
          moonAnglesRef={moonAnglesRef}
          seasonAngleDeg={isConsequenceMode ? seasonAngleDeg : null}
          isPaused={isPaused}
          onUpdatePlanetState={handleUpdatePlanetState}
        />
      )}

      <TimelineBar
        isPaused={isPaused}
        onTogglePause={() => setIsPaused((v) => !v)}
        showOrbits={showOrbits}
        onToggleOrbits={() => setShowOrbits((v) => !v)}
        showAtmosphere={showAtmosphere}
        onToggleAtmosphere={() => setShowAtmosphere((v) => !v)}
        showMoon={showMoon}
        onToggleMoon={() => setShowMoon((v) => !v)}
        activeCameraPreset={cameraCommand.preset}
        onSelectCamera={handleSelectCamera}
        timeMyr={planetState.time_myr}
        onChangeTimeMyr={handleTimeTravelChange}
      />
    </div>
  );
}
