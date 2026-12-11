import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { CAMERA_PRESETS } from "../state/planetDefaults";

/**
 * Smooth camera controller with OrbitControls and animated preset transitions.
 * Releases lock immediately as soon as transition converges or user grabs controls.
 */
export function CameraControls({ cameraCommand }) {
  const controlsRef = useRef(null);
  const { camera } = useThree();

  const transitionRef = useRef({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.position),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
  });

  useEffect(() => {
    if (!cameraCommand || cameraCommand.seq === 0) return;
    const preset = CAMERA_PRESETS[cameraCommand.preset] || CAMERA_PRESETS.overview;
    transitionRef.current = {
      active: true,
      pos: new THREE.Vector3(...preset.position),
      target: new THREE.Vector3(...preset.target),
    };
  }, [cameraCommand]);

  useFrame((_, delta) => {
    const tr = transitionRef.current;
    if (!tr.active || !controlsRef.current) return;

    const alpha = 1 - Math.exp(-5.5 * delta);
    camera.position.lerp(tr.pos, alpha);
    controlsRef.current.target.lerp(tr.target, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(tr.pos) < 0.02 &&
      controlsRef.current.target.distanceTo(tr.target) < 0.02
    ) {
      tr.active = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.65}
      zoomSpeed={0.85}
      panSpeed={0.65}
      minDistance={1.45}
      maxDistance={22}
      onStart={() => {
        transitionRef.current.active = false;
      }}
    />
  );
}
