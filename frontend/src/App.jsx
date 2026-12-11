import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_PLANET_STATE,
  GEOGRAPHICAL_LOCATIONS,
  REGION_BASELINE_PREVIEWS,
} from "./state/planetDefaults";
import { PlanetaryScene } from "./scene/PlanetaryScene";
import {
  getDefaultViewpointForRegion,
  SurfaceEnvironment,
} from "./scene/SurfaceEnvironment";
import { latLonToSphereVec3 } from "./scene/GlobeMarkers";
import { TopBar } from "./components/TopBar";
import { LeftPanel } from "./components/LeftPanel";
import { RightPanel } from "./components/RightPanel";
import { RegionalPanel } from "./components/RegionalPanel";
import { TimelineBar } from "./components/TimelineBar";

export default function App() {
  const [planetState, setPlanetState] = useState(DEFAULT_PLANET_STATE);
  const [consequenceReport, setConsequenceReport] = useState(null);
  const [regionalImpacts, setRegionalImpacts] = useState(REGION_BASELINE_PREVIEWS);
  const [backendOnline, setBackendOnline] = useState(false);

  const [activeTab, setActiveTab] = useState("explore");
  const [exploreMode, setExploreMode] = useState("orbit"); // "orbit" | "entering" | "surface"
  const [activeRegionId, setActiveRegionId] = useState("arctic");
  const [surfaceViewpoint, setSurfaceViewpoint] = useState("fjord");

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
  const [experimentError, setExperimentError] = useState(null);

  const [cameraCommand, setCameraCommand] = useState({ type: "preset", preset: "overview", seq: 0 });
  const simDebounceRef = useRef(null);

  const syncSimulation = useCallback(async (nextState) => {
    try {
      const resp = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planet_state: nextState }),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      setBackendOnline(true);
      if (data.consequence_report) setConsequenceReport(data.consequence_report);
      if (data.regional_impacts) setRegionalImpacts(data.regional_impacts);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/planet")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setBackendOnline(true);
        if (data.planet_state) setPlanetState(data.planet_state);
        if (data.consequence_report) setConsequenceReport(data.consequence_report);
        if (data.regional_impacts) setRegionalImpacts(data.regional_impacts);
      })
      .catch(() => setBackendOnline(false));
  }, []);

  const handleUpdateParams = (patch) => {
    setPlanetState((prev) => {
      const next = { ...prev, ...patch };
      if (simDebounceRef.current) clearTimeout(simDebounceRef.current);
      simDebounceRef.current = setTimeout(() => {
        syncSimulation(next);
      }, 150);
      return next;
    });
  };

  const handleSelectCamera = (preset) => {
    setCameraCommand((prev) => ({ type: "preset", preset, seq: prev.seq + 1 }));
  };

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    if (!panelsVisible) setPanelsVisible(true);
    if (tab === "experiments") setRightCollapsed(false);
  };

  const handleTimeTravelChange = (myr) => {
    handleUpdateParams({ time_myr: myr });
  };

  const handleSelectLocation = (location, worldPos) => {
    setActiveRegionId(location.id);
    setSurfaceViewpoint(getDefaultViewpointForRegion(location.id));
    setRightCollapsed(false);
    setPanelsVisible(true);
    if (exploreMode === "surface") {
      return;
    }
    setExploreMode("entering");
    setCameraCommand((prev) => ({
      type: "flyToSurface",
      worldPos: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
      seq: prev.seq + 1,
    }));
  };

  const handleSelectRegionById = (regionId) => {
    const loc = GEOGRAPHICAL_LOCATIONS.find((l) => l.id === regionId) || GEOGRAPHICAL_LOCATIONS[0];
    const approxWorldPos = latLonToSphereVec3(loc.latitude_deg, loc.longitude_deg, 1.018);
    handleSelectLocation(loc, approxWorldPos);
  };

  const handleFlyComplete = useCallback(() => {
    setExploreMode("surface");
  }, []);

  const handleReturnToOrbit = () => {
    setExploreMode("orbit");
    setCameraCommand((prev) => ({ type: "preset", preset: "overview", seq: prev.seq + 1 }));
  };

  const handleRunExperiment = async (prompt, syncBlender = false) => {
    setIsRunningExperiment(true);
    setExperimentError(null);
    try {
      const resp = await fetch("/api/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          sync_blender: syncBlender,
          use_live_claude: false,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `Backend returned HTTP ${resp.status}`);
      }
      const data = await resp.json();
      setBackendOnline(true);
      setPlanetState(data.planet_state);
      setConsequenceReport(data.consequence_report);
      if (data.regional_impacts) setRegionalImpacts(data.regional_impacts);
      setExperimentResult(data);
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
    setExperimentError(null);
    setExperimentResult(null);
    setPlanetState(DEFAULT_PLANET_STATE);
    setRegionalImpacts(REGION_BASELINE_PREVIEWS);
    try {
      const resp = await fetch("/api/planet/reset", { method: "POST" });
      if (resp.ok) {
        const data = await resp.json();
        setBackendOnline(true);
        if (data.consequence_report) setConsequenceReport(data.consequence_report);
        if (data.regional_impacts) setRegionalImpacts(data.regional_impacts);
      }
    } catch {
      setBackendOnline(false);
    }
  };

  const activeRegionData =
    regionalImpacts[activeRegionId] || REGION_BASELINE_PREVIEWS[activeRegionId] || REGION_BASELINE_PREVIEWS.arctic;

  return (
    <div className="cosmix-root">
      {exploreMode === "surface" ? (
        <SurfaceEnvironment
          planetState={planetState}
          regionData={activeRegionData}
          surfaceViewpoint={surfaceViewpoint}
          isPaused={isPaused}
        />
      ) : (
        <PlanetaryScene
          planetState={planetState}
          showOrbits={showOrbits}
          showAtmosphere={showAtmosphere}
          showMoon={showMoon}
          showClouds={showClouds}
          isPaused={isPaused}
          cameraCommand={cameraCommand}
          onSelectLocation={handleSelectLocation}
          activeRegionId={activeRegionId}
          onFlyComplete={handleFlyComplete}
          exploreMode={exploreMode}
        />
      )}

      {exploreMode === "entering" && (
        <div className="cosmix-entering-banner">
          Descending to {activeRegionData.name} ({activeRegionData.subtitle})...
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        showClouds={showClouds}
        onToggleClouds={() => setShowClouds((v) => !v)}
        panelsVisible={panelsVisible}
        onTogglePanels={() => setPanelsVisible((v) => !v)}
      />

      {panelsVisible && (
        <>
          <LeftPanel
            planetState={planetState}
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            onUpdateParams={handleUpdateParams}
            onResetPlanet={handleResetPlanet}
            exploreMode={exploreMode}
            activeRegionId={activeRegionId}
            onSelectRegion={handleSelectRegionById}
            onReturnToOrbit={handleReturnToOrbit}
            backendOnline={backendOnline}
          />
          {exploreMode === "surface" ? (
            <RegionalPanel
              regionData={activeRegionData}
              collapsed={rightCollapsed}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              onReturnToOrbit={handleReturnToOrbit}
              onSelectRegion={handleSelectRegionById}
              backendOnline={backendOnline}
            />
          ) : (
            <RightPanel
              activeTab={activeTab}
              collapsed={rightCollapsed}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              consequenceReport={consequenceReport}
              activeRegionData={activeRegionData}
              onEnterSurface={handleSelectRegionById}
              experimentResult={experimentResult}
              isRunning={isRunningExperiment}
              error={experimentError}
              onRunExperiment={handleRunExperiment}
              onResetPlanet={handleResetPlanet}
            />
          )}
        </>
      )}

      <TimelineBar
        exploreMode={exploreMode}
        activeRegionId={activeRegionId}
        surfaceViewpoint={surfaceViewpoint}
        onSelectSurfaceViewpoint={setSurfaceViewpoint}
        onReturnToOrbit={handleReturnToOrbit}
        isPaused={isPaused}
        onTogglePause={() => setIsPaused((v) => !v)}
        showOrbits={showOrbits}
        onToggleOrbits={() => setShowOrbits((v) => !v)}
        showAtmosphere={showAtmosphere}
        onToggleAtmosphere={() => setShowAtmosphere((v) => !v)}
        showMoon={showMoon}
        onToggleMoon={() => setShowMoon((v) => !v)}
        onSelectCamera={handleSelectCamera}
        timeMyr={planetState.time_myr}
        onChangeTimeMyr={handleTimeTravelChange}
      />
    </div>
  );
}
