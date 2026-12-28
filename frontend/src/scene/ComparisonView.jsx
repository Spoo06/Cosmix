import { useCallback, useMemo, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { DEFAULT_PLANET_STATE } from "../state/planetDefaults";
import { getRealPlanetaryTextures } from "../textures/planetaryTextures";
import { SpaceEnvironment, SUN_POSITION } from "./SpaceEnvironment";
import { EarthModel } from "./EarthModel";
import { MoonModel } from "./MoonModel";

/**
 * Side-by-side synchronized Baseline Earth vs. Modified Earth comparison viewport.
 * Camera rotation/zoom on either globe synchronizes to the other in real time.
 */
export function ComparisonView({
  planetState,
  physicsSummary,
  baselinePhysics,
  showOrbits,
  showAtmosphere,
  showMoon,
  showClouds,
  isPaused,
}) {
  const textures = useMemo(() => getRealPlanetaryTextures(), []);
  const leftControlsRef = useRef(null);
  const rightControlsRef = useRef(null);
  const syncingRef = useRef(false);

  const syncCamera = useCallback((sourceRef, targetRef) => {
    if (syncingRef.current || !sourceRef.current || !targetRef.current) return;
    syncingRef.current = true;
    targetRef.current.object.position.copy(sourceRef.current.object.position);
    targetRef.current.target.copy(sourceRef.current.target);
    targetRef.current.update();
    syncingRef.current = false;
  }, []);

  const baseTemp = baselinePhysics?.estimated_surface_temp_c ?? 15.0;
  const modTemp = physicsSummary?.estimated_surface_temp_c ?? baseTemp;
  const deltaT = modTemp - baseTemp;
  const modTide = physicsSummary?.tidal_forcing_x_baseline ?? 1.0;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: "2px",
        background: "#0b1526",
        zIndex: 1,
      }}
    >
      {/* Left: Baseline Present-Day Earth */}
      <div style={{ position: "relative", width: "100%", height: "100%" }}>
        <div
          style={{
            position: "absolute",
            top: "5.2rem",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 5,
            padding: "0.35rem 0.85rem",
            borderRadius: "999px",
            background: "rgba(6, 15, 30, 0.78)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            color: "#e2e8f0",
            fontSize: "0.75rem",
            letterSpacing: "0.06em",
            pointerEvents: "none",
          }}
        >
          BASELINE EARTH · 1.00 AU · 23.4° TILT · {baseTemp.toFixed(1)} °C
        </div>
        <Canvas
          shadows
          dpr={[1, 1.35]}
          camera={{ position: [0.42, 0.56, 2.95], fov: 40, near: 0.1, far: 200 }}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
        >
          <SpaceEnvironment orbit={DEFAULT_PLANET_STATE.orbit} sunPosition={SUN_POSITION} />
          <EarthModel
            planetState={DEFAULT_PLANET_STATE}
            physicsSummary={baselinePhysics}
            textures={textures}
            sunPosition={SUN_POSITION}
            showAtmosphere={showAtmosphere}
            showClouds={showClouds}
            showOrbits={showOrbits}
            isPaused={isPaused}
          />
          <MoonModel
            moons={DEFAULT_PLANET_STATE.moons}
            planetRadiusScale={1.0}
            textures={textures}
            showMoon={showMoon}
            showOrbits={showOrbits}
            isPaused={isPaused}
          />
          <OrbitControls
            ref={leftControlsRef}
            enableDamping
            dampingFactor={0.07}
            minDistance={1.55}
            maxDistance={18}
            onChange={() => syncCamera(leftControlsRef, rightControlsRef)}
          />
        </Canvas>
      </div>

      {/* Right: Modified Experimental Earth */}
      <div style={{ position: "relative", width: "100%", height: "100%" }}>
        <div
          style={{
            position: "absolute",
            top: "5.2rem",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 5,
            padding: "0.35rem 0.85rem",
            borderRadius: "999px",
            background: "rgba(6, 15, 30, 0.78)",
            border: "1px solid rgba(34, 211, 238, 0.55)",
            color: "#f8fafc",
            fontSize: "0.75rem",
            letterSpacing: "0.06em",
            pointerEvents: "none",
          }}
        >
          MODIFIED EARTH · {(planetState.orbit?.semi_major_axis_au ?? 1).toFixed(2)} AU ·{" "}
          {(planetState.rotation?.axial_tilt_deg ?? 23.4).toFixed(1)}° · {modTemp.toFixed(1)} °C (
          {deltaT >= 0 ? "+" : ""}
          {deltaT.toFixed(1)} °C) · {modTide.toFixed(2)}× TIDES
        </div>
        <Canvas
          shadows
          dpr={[1, 1.35]}
          camera={{ position: [0.42, 0.56, 2.95], fov: 40, near: 0.1, far: 200 }}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
        >
          <SpaceEnvironment orbit={planetState.orbit} sunPosition={SUN_POSITION} />
          <EarthModel
            planetState={planetState}
            physicsSummary={physicsSummary}
            textures={textures}
            sunPosition={SUN_POSITION}
            showAtmosphere={showAtmosphere}
            showClouds={showClouds}
            showOrbits={showOrbits}
            isPaused={isPaused}
          />
          <MoonModel
            moons={planetState.moons}
            planetRadiusScale={planetState.physical?.radius_earth ?? 1.0}
            textures={textures}
            showMoon={showMoon}
            showOrbits={showOrbits}
            isPaused={isPaused}
          />
          <OrbitControls
            ref={rightControlsRef}
            enableDamping
            dampingFactor={0.07}
            minDistance={1.55}
            maxDistance={18}
            onChange={() => syncCamera(rightControlsRef, leftControlsRef)}
          />
        </Canvas>
      </div>
    </div>
  );
}
