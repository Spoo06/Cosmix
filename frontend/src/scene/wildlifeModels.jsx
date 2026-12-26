import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { hash2 } from "./surfaceBiomes";

/**
 * Animated GLB bird flock using Three.js rigged Parrot / Stork / Flamingo models
 * with independent AnimationMixer wingbeat phases.
 */
function AnimatedGlbFlock({
  modelUrl,
  count,
  center,
  spreadXZ,
  minY,
  maxY,
  speed,
  scale = 0.015,
  isPaused = false,
}) {
  const gltf = useGLTF(modelUrl);
  const groupRef = useRef(null);

  const instances = useMemo(() => {
    const arr = [];
    for (let i = 0; i < count; i++) {
      const cloned = cloneSkeleton(gltf.scene);
      cloned.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = false;
        }
      });
      const mixer = new THREE.AnimationMixer(cloned);
      if (gltf.animations && gltf.animations.length > 0) {
        const action = mixer.clipAction(gltf.animations[0]);
        action.timeScale = 0.85 + hash2(i, 4.4) * 0.45;
        action.play();
        mixer.update(hash2(2.1, i) * 2.0);
      }
      arr.push({
        scene: cloned,
        mixer,
        radius: 5.5 + hash2(i, 1.3) * spreadXZ,
        y: minY + hash2(2.7, i) * (maxY - minY),
        speed: speed * (0.75 + hash2(i, 5.1) * 0.5),
        phase: hash2(3.9, i) * Math.PI * 2,
      });
    }
    return arr;
  }, [gltf, count, spreadXZ, minY, maxY, speed]);

  useEffect(() => {
    return () => {
      instances.forEach((inst) => inst.mixer.stopAllAction());
    };
  }, [instances]);

  useFrame(({ clock }, delta) => {
    if (isPaused || !groupRef.current) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      inst.mixer.update(delta);
      const child = groupRef.current.children[i];
      if (!child) continue;
      const ang = t * inst.speed + inst.phase;
      const x = center[0] + Math.cos(ang) * inst.radius;
      const z = center[2] + Math.sin(ang) * inst.radius * 0.72;
      const y = inst.y + Math.sin(t * 1.1 + inst.phase) * 0.55;
      child.position.set(x, y, z);
      // GLTF birds face +Z; tangent of (cos, sin) is (-sin, cos) -> yaw = -ang
      child.rotation.set(0, -ang, Math.sin(t * 0.9 + inst.phase) * 0.14);
    }
  });

  return (
    <group ref={groupRef}>
      {instances.map((inst, idx) => (
        <primitive key={idx} object={inst.scene} scale={scale} />
      ))}
    </group>
  );
}

function StaticGlbInstance({ modelUrl, position, rotation = [0, 0, 0], scale = 1 }) {
  const gltf = useGLTF(modelUrl);
  const cloned = useMemo(() => {
    const c = gltf.scene.clone(true);
    c.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return c;
  }, [gltf]);
  return <primitive object={cloned} position={position} rotation={rotation} scale={scale} />;
}

/**
 * Arctic Wildlife: Blender-sculpted Polar Bears on sea ice + Stork/Tern seabirds.
 */
export function ArcticWildlife({ iceCover = 0.9, isPaused = false, visible = true }) {
  const bearSpots = useMemo(
    () => [
      { pos: [-3.8, 0.24, -11.5], rot: [0, 0.85, 0] },
      { pos: [5.2, 0.22, -17.5], rot: [0, -1.2, 0] },
    ],
    []
  );

  if (!visible) return null;

  return (
    <group>
      {iceCover > 0.3 &&
        bearSpots.map((b, idx) => (
          <StaticGlbInstance
            key={idx}
            modelUrl="/models/polar_bear.glb"
            position={b.pos}
            rotation={b.rot}
            scale={0.85}
          />
        ))}
      <AnimatedGlbFlock
        modelUrl="/models/Stork.glb"
        count={6}
        center={[0, 0, -16]}
        spreadXZ={18}
        minY={5.5}
        maxY={10.5}
        speed={0.28}
        scale={0.014}
        isPaused={isPaused}
      />
    </group>
  );
}

/**
 * Amazon Wildlife: Rigged Scarlet Macaw parrots flying over the river + riverbank Jaguar.
 */
export function AmazonWildlife({ vegetationHealth = 0.85, isPaused = false, visible = true }) {
  const jagRef = useRef(null);

  useFrame(({ clock }) => {
    if (isPaused || !jagRef.current) return;
    const t = clock.getElapsedTime();
    const z = -9.5 + Math.sin(t * 0.22) * 3.8;
    const dir = Math.cos(t * 0.22) >= 0 ? 0 : Math.PI;
    jagRef.current.position.set(-9.6, 0.72, z);
    jagRef.current.rotation.y = dir;
  });

  if (!visible || vegetationHealth < 0.2) return null;

  return (
    <group>
      <AnimatedGlbFlock
        modelUrl="/models/Parrot.glb"
        count={9}
        center={[0, 0, -15]}
        spreadXZ={18}
        minY={6.2}
        maxY={11.0}
        speed={0.34}
        scale={0.018}
        isPaused={isPaused}
      />
      <group ref={jagRef}>
        <StaticGlbInstance modelUrl="/models/jaguar.glb" position={[0, 0, 0]} scale={0.72} />
      </group>
    </group>
  );
}

/**
 * Indian Ocean Marine Wildlife: Sea turtles gliding over the reef + coastal Flamingos.
 */
export function IndianOceanWildlife({ coralVitality = 0.9, isPaused = false, visible = true }) {
  const turtlesRef = useRef(null);
  const gltf = useGLTF("/models/sea_turtle.glb");

  const turtleCfgs = useMemo(
    () => [
      { cx: -6.0, cz: -8.5, r: 4.2, y: -1.65, speed: 0.22, phase: 0.0 },
      { cx: -9.5, cz: -14.0, r: 5.2, y: -2.4, speed: 0.18, phase: 2.3 },
    ],
    []
  );

  const turtleMeshes = useMemo(
    () =>
      turtleCfgs.map(() => {
        const c = gltf.scene.clone(true);
        c.traverse((o) => {
          if (o.isMesh) o.castShadow = true;
        });
        return c;
      }),
    [gltf, turtleCfgs]
  );

  useFrame(({ clock }) => {
    if (isPaused || !turtlesRef.current) return;
    const t = clock.getElapsedTime();
    turtleCfgs.forEach((cfg, idx) => {
      const child = turtlesRef.current.children[idx];
      if (!child) return;
      const ang = t * cfg.speed + cfg.phase;
      child.position.set(
        cfg.cx + Math.cos(ang) * cfg.r,
        cfg.y + Math.sin(t * 0.9 + cfg.phase) * 0.22,
        cfg.cz + Math.sin(ang) * cfg.r * 0.78
      );
      child.rotation.set(0, -ang, Math.sin(t * 1.4 + cfg.phase) * 0.08);
    });
  });

  if (!visible) return null;

  return (
    <group>
      {coralVitality >= 0.2 && (
        <group ref={turtlesRef}>
          {turtleMeshes.map((mesh, idx) => (
            <primitive key={idx} object={mesh} scale={0.95} />
          ))}
        </group>
      )}
      <AnimatedGlbFlock
        modelUrl="/models/Flamingo.glb"
        count={6}
        center={[4, 0, -16]}
        spreadXZ={16}
        minY={5.5}
        maxY={10.0}
        speed={0.28}
        scale={0.015}
        isPaused={isPaused}
      />
    </group>
  );
}

/**
 * Himalayas Wildlife: High-altitude soaring birds over mountain ridges.
 */
export function HimalayasWildlife({ isPaused = false, visible = true }) {
  if (!visible) return null;
  return (
    <AnimatedGlbFlock
      modelUrl="/models/Stork.glb"
      count={4}
      center={[0, 0, -20]}
      spreadXZ={20}
      minY={11.0}
      maxY={16.5}
      speed={0.22}
      scale={0.017}
      isPaused={isPaused}
    />
  );
}

/**
 * Pacific Coast Wildlife: Coastal seabirds gliding above cliffs and surf.
 */
export function PacificCoastWildlife({ isPaused = false, visible = true }) {
  if (!visible) return null;
  return (
    <AnimatedGlbFlock
      modelUrl="/models/Stork.glb"
      count={7}
      center={[4, 0, -14]}
      spreadXZ={16}
      minY={5.5}
      maxY={10.5}
      speed={0.32}
      scale={0.015}
      isPaused={isPaused}
    />
  );
}
