import { useMemo, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { getRealPlanetaryTextures } from "../textures/planetaryTextures";
import { SpaceEnvironment, SUN_POSITION } from "./SpaceEnvironment";
import { EarthModel } from "./EarthModel";
import { MoonModel } from "./MoonModel";
import { CameraControls } from "./CameraControls";
import { EarthConsequenceLayers } from "./EarthConsequenceLayers";
import { XRBridge } from "./XRBridge";
import { PerfSampler } from "../utils/perfMonitor";
import { CAMERA_PRESETS } from "../state/planetDefaults";

/**
 * Full-screen COSMIX 3D viewport combining deep-space environment,
 * Earth, moons, environmental consequence layers, hotspots, and camera controls.
 */
export function PlanetaryScene({
  planetState,
  physicsSummary,
  showOrbits,
  showAtmosphere,
  showMoon,
  showClouds,
  isPaused,
  cameraCommand,
  seasonAngleDeg = null,
  consequenceMode = false,
  consequenceLayers = null,
  selectedHotspotId = null,
  onSelectHotspot = () => {},
  onSelectLocation = null,
  activeRegionId = "arctic",
  showMarkers = true,
  onXRReady,
  onXRStateChange,
}) {
  const textures = useMemo(() => getRealPlanetaryTextures(), []);
  const moonAnglesRef = useRef([]);

  const sunPosition = useMemo(() => {
    if (seasonAngleDeg === null || seasonAngleDeg === undefined) {
      return SUN_POSITION;
    }
    const rad = THREE.MathUtils.degToRad(seasonAngleDeg);
    const dist = 23.0;
    return [Math.cos(rad) * dist, 0.0, Math.sin(rad) * dist];
  }, [seasonAngleDeg]);

  // Subtle solar-orbit reference arc passing through Earth's position
  const heliocentricArc = useMemo(() => {
    const pts = [];
    const r = 24;
    for (let i = -36; i <= 36; i++) {
      const ang = (i / 36) * 0.52;
      pts.push(new THREE.Vector3(Math.sin(ang) * r, 0, (Math.cos(ang) - 1) * r));
    }
    return pts;
  }, []);

  return (
    <div className="cosmix-canvas-wrap">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          position: CAMERA_PRESETS.overview.position,
          fov: 40,
          near: 0.1,
          far: 240,
        }}
        gl={{
          alpha: true,
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <XRBridge onXRReady={onXRReady} onXRStateChange={onXRStateChange} />
        <PerfSampler />
        <SpaceEnvironment orbit={planetState.orbit} sunPosition={sunPosition} />

        {showOrbits && (
          <Line
            points={heliocentricArc}
            color="#22d3ee"
            transparent
            opacity={0.14}
            lineWidth={1}
          />
        )}

        <EarthModel
          planetState={planetState}
          physicsSummary={physicsSummary}
          textures={textures}
          sunPosition={sunPosition}
          showAtmosphere={showAtmosphere}
          showClouds={showClouds}
          showOrbits={showOrbits}
          isPaused={isPaused}
          onSelectLocation={onSelectLocation}
          activeRegionId={activeRegionId}
          showMarkers={showMarkers}
        />

        <MoonModel
          moons={planetState.moons}
          planetRadiusScale={planetState.physical?.radius_earth ?? 1.0}
          textures={textures}
          showMoon={showMoon}
          showOrbits={showOrbits}
          isPaused={isPaused}
          moonAnglesRef={moonAnglesRef}
        />

        {consequenceMode && consequenceLayers && (
          <EarthConsequenceLayers
            planetState={planetState}
            physicsSummary={physicsSummary}
            sunPosition={sunPosition}
            moonAnglesRef={moonAnglesRef}
            activeLayers={consequenceLayers}
            selectedHotspotId={selectedHotspotId}
            onSelectHotspot={onSelectHotspot}
            isPaused={isPaused}
          />
        )}

        <CameraControls cameraCommand={cameraCommand} />
      </Canvas>
    </div>
  );
}
