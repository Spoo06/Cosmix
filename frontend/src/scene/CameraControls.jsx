import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { CAMERA_PRESETS } from "../state/planetDefaults";

/**
 * Smooth camera controller supporting orbital presets and space-to-surface approach.
 */
export function CameraControls({ cameraCommand, onFlyComplete }) {
  const controlsRef = useRef(null);
  const { camera } = useThree();

  const transitionRef = useRef({
    active: false,
    isSurfaceApproach: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.position),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
    elapsed: 0,
  });

  useEffect(() => {
    if (!cameraCommand) return;
    if (cameraCommand.type === "flyToSurface" && cameraCommand.worldPos) {
      const normal = new THREE.Vector3(
        cameraCommand.worldPos.x,
        cameraCommand.worldPos.y,
        cameraCommand.worldPos.z
      ).normalize();
      const approachPos = normal.clone().multiplyScalar(1.22);
      const lookTarget = normal.clone().multiplyScalar(0.92);
      transitionRef.current = {
        active: true,
        isSurfaceApproach: true,
        pos: approachPos,
        target: lookTarget,
        elapsed: 0,
      };
      return;
    }

    const preset = CAMERA_PRESETS[cameraCommand.preset] || CAMERA_PRESETS.overview;
    transitionRef.current = {
      active: true,
      isSurfaceApproach: false,
      pos: new THREE.Vector3(...preset.position),
      target: new THREE.Vector3(...preset.target),
      elapsed: 0,
    };
  }, [cameraCommand]);

  useFrame((_, delta) => {
    const tr = transitionRef.current;
    if (!tr.active || !controlsRef.current) return;

    tr.elapsed += delta;
    const speed = tr.isSurfaceApproach ? 3.8 : 5.5;
    const alpha = 1 - Math.exp(-speed * delta);
    camera.position.lerp(tr.pos, alpha);
    controlsRef.current.target.lerp(tr.target, alpha);
    controlsRef.current.update();

    const arrived =
      camera.position.distanceTo(tr.pos) < (tr.isSurfaceApproach ? 0.05 : 0.02) &&
      controlsRef.current.target.distanceTo(tr.target) < (tr.isSurfaceApproach ? 0.05 : 0.02);

    if (arrived || (tr.isSurfaceApproach && tr.elapsed > 1.35)) {
      tr.active = false;
      if (tr.isSurfaceApproach && onFlyComplete) {
        onFlyComplete();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.62}
      zoomSpeed={0.8}
      panSpeed={0.65}
      minDistance={1.15}
      maxDistance={18}
      onStart={() => {
        if (!transitionRef.current.isSurfaceApproach) {
          transitionRef.current.active = false;
        }
      }}
    />
  );
}
