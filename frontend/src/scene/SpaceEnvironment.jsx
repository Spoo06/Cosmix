import { useMemo } from "react";
import * as THREE from "three";

export const SUN_POSITION = [18, 4.2, 14];

/**
 * Deep-space starfield and directional solar lighting.
 * Uses realistic blackbody-inspired star tint distribution and subtle cosmic fill.
 */
export function SpaceEnvironment() {
  const starGeo = useMemo(() => {
    const count = 3200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const palette = [
      new THREE.Color("#dbeafe"),
      new THREE.Color("#ffffff"),
      new THREE.Color("#bfdbfe"),
      new THREE.Color("#fef3c7"),
      new THREE.Color("#93c5fd"),
    ];

    for (let i = 0; i < count; i++) {
      // Spherical shell far beyond orbital zone
      const r = 45 + rand() * 55;
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const sqrtOneMinusU2 = Math.sqrt(Math.max(0, 1 - u * u));

      positions[i * 3] = r * sqrtOneMinusU2 * Math.cos(theta);
      positions[i * 3 + 1] = r * u;
      positions[i * 3 + 2] = r * sqrtOneMinusU2 * Math.sin(theta);

      const tint = palette[Math.floor(rand() * palette.length)];
      const brightness = 0.45 + rand() * 0.55;
      colors[i * 3] = tint.r * brightness;
      colors[i * 3 + 1] = tint.g * brightness;
      colors[i * 3 + 2] = tint.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, []);

  return (
    <group>
      <color attach="background" args={["#02050d"]} />
      <fog attach="fog" args={["#02050d", 55, 125]} />

      {/* Realistic directional sunlight */}
      <directionalLight
        position={SUN_POSITION}
        intensity={3.65}
        color="#fff8ea"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      {/* Deep-space cosmic fill kept low so night hemisphere retains high contrast */}
      <ambientLight intensity={0.04} color="#60a5fa" />
      <hemisphereLight args={["#1e3a5f", "#02040a", 0.09]} />

      {/* Starfield */}
      <points geometry={starGeo} frustumCulled={false}>
        <pointsMaterial
          size={0.14}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.92}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
