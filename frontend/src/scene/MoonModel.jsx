import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";

/**
 * Renders natural satellites from PlanetState.moons along inclined orbital trajectories.
 * Visual orbital distance is compressed logarithmically so Earth and Moon remain
 * readable together in the exploratory viewport while preserving relative scale ordering.
 */
export function MoonModel({ moons, textures, showMoon, showOrbits, isPaused }) {
  if (!showMoon || !moons || moons.length === 0) return null;

  return (
    <group>
      {moons.map((moon, idx) => (
        <SingleMoon
          key={moon.id || idx}
          moon={moon}
          index={idx}
          textures={textures}
          showOrbits={showOrbits}
          isPaused={isPaused}
        />
      ))}
    </group>
  );
}

function SingleMoon({ moon, index, textures, showOrbits, isPaused }) {
  const moonMeshRef = useRef(null);
  const angleRef = useRef(-0.58 + index * 2.1);

  // Map real semi-major axis (384,400 km baseline -> 3.15 scene units) with safe Earth clearance
  const orbitRadius = useMemo(() => {
    const km = moon.semi_major_axis_km ?? 384400;
    return Math.max(2.2, 1.75 + 1.4 * Math.pow(km / 384400, 0.45));
  }, [moon.semi_major_axis_km]);

  const moonRadius = useMemo(() => {
    const km = moon.radius_km ?? 1737.4;
    return THREE.MathUtils.clamp(0.21 * (km / 1737.4), 0.1, 0.48);
  }, [moon.radius_km]);

  const incRad = THREE.MathUtils.degToRad(moon.inclination_deg ?? 5.145);
  const angularSpeed = useMemo(() => {
    const km = moon.semi_major_axis_km ?? 384400;
    return 0.16 * Math.pow(384400 / km, 1.5);
  }, [moon.semi_major_axis_km]);

  const orbitPoints = useMemo(() => {
    const pts = [];
    const segments = 128;
    const e = moon.eccentricity ?? 0.0549;
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const r = (orbitRadius * (1 - e * e)) / (1 + e * Math.cos(t));
      pts.push(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r));
    }
    return pts;
  }, [orbitRadius, moon.eccentricity]);

  useFrame((_, delta) => {
    if (!isPaused) {
      angleRef.current += angularSpeed * delta;
    }
    if (moonMeshRef.current) {
      const e = moon.eccentricity ?? 0.0549;
      const t = angleRef.current;
      const r = (orbitRadius * (1 - e * e)) / (1 + e * Math.cos(t));
      moonMeshRef.current.position.set(Math.cos(t) * r, 0, Math.sin(t) * r);
      moonMeshRef.current.rotation.y = -t + Math.PI;
    }
  });

  return (
    <group rotation={[incRad, 0, 0]}>
      {showOrbits && (
        <Line
          points={orbitPoints}
          color="#38bdf8"
          transparent
          opacity={0.22}
          lineWidth={1}
        />
      )}
      <mesh ref={moonMeshRef} castShadow receiveShadow>
        <sphereGeometry args={[moonRadius, 48, 48]} />
        <meshStandardMaterial
          map={textures.moonColor}
          bumpMap={textures.moonBump}
          bumpScale={0.015}
          color={moon.color_hex || "#d4d8df"}
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>
    </group>
  );
}
