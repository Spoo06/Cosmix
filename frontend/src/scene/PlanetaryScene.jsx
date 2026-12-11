import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { getPlanetaryTextures } from "../textures/proceduralPlanets";
import { SpaceEnvironment } from "./SpaceEnvironment";
import { EarthModel } from "./EarthModel";
import { MoonModel } from "./MoonModel";
import { CameraControls } from "./CameraControls";
import { CAMERA_PRESETS } from "../state/planetDefaults";

/**
 * Full-screen COSMIX 3D viewport combining deep-space environment,
 * Earth, moons, subtle heliocentric reference trajectory, and camera controls.
 */
export function PlanetaryScene({
  planetState,
  showOrbits,
  showAtmosphere,
  showMoon,
  showClouds,
  isPaused,
  cameraCommand,
  onSelectLocation,
  activeRegionId,
  onFlyComplete,
  exploreMode = "orbit",
}) {
  const textures = useMemo(() => getPlanetaryTextures(), []);

  // Subtle solar-orbit reference arc passing through Earth's position
  const heliocentricArc = useMemo(() => {
    const pts = [];
    const r = 24;
    for (let i = -30; i <= 30; i++) {
      const ang = (i / 30) * 0.48;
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
          far: 200,
        }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
      >
        <SpaceEnvironment />

        {showOrbits && (
          <Line
            points={heliocentricArc}
            color="#22d3ee"
            transparent
            opacity={0.12}
            lineWidth={1}
          />
        )}

        <EarthModel
          planetState={planetState}
          textures={textures}
          showAtmosphere={showAtmosphere}
          showClouds={showClouds}
          isPaused={isPaused || exploreMode !== "orbit"}
          onSelectLocation={onSelectLocation}
          activeRegionId={activeRegionId}
          showMarkers={exploreMode === "orbit"}
        />

        <MoonModel
          moons={planetState.moons}
          textures={textures}
          showMoon={showMoon}
          showOrbits={showOrbits}
          isPaused={isPaused || exploreMode !== "orbit"}
        />

        <CameraControls cameraCommand={cameraCommand} onFlyComplete={onFlyComplete} />
      </Canvas>
    </div>
  );
}
