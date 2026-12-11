import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Photorealistic animated ocean / river surface with multi-directional vertex swells,
 * scrolling capillary normal map, Fresnel sky reflection, and optional double-sided
 * Snell's window for underwater exploration.
 */
export function RealisticWater({
  waterNormal,
  size = 150,
  segments = 96,
  baseY = 0,
  color = "#0a2744",
  opacity = 0.92,
  roughness = 0.08,
  ior = 1.333,
  reflectivity = 0.95,
  swellScale = 1.0,
  windIntensity = 0.5,
  flowSpeed = 1.0,
  doubleSide = false,
  isPaused = false,
}) {
  const meshRef = useRef(null);

  const clonedNormal = useMemo(() => {
    const tex = waterNormal.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.needsUpdate = true;
    return tex;
  }, [waterNormal]);

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, segments, segments);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [size, segments]);

  // Store initial XZ for fast wave animation
  const baseXZ = useMemo(() => {
    const pos = geo.attributes.position;
    const arr = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 2] = pos.getX(i);
      arr[i * 2 + 1] = pos.getZ(i);
    }
    return arr;
  }, [geo]);

  useFrame(({ clock }, delta) => {
    if (isPaused || !meshRef.current) return;
    const t = clock.getElapsedTime();
    const speed = (0.65 + windIntensity * 0.95) * flowSpeed;

    // Scroll capillary wave normal map
    clonedNormal.offset.x = (clonedNormal.offset.x + delta * 0.035 * speed) % 1;
    clonedNormal.offset.y = (clonedNormal.offset.y + delta * 0.024 * speed) % 1;

    // Multi-directional Gerstner-like swell displacement
    const amp = 0.075 * swellScale * (0.45 + 0.75 * windIntensity);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = baseXZ[i * 2];
      const z = baseXZ[i * 2 + 1];
      const w1 = Math.sin(x * 0.24 + z * 0.16 + t * 1.35 * speed);
      const w2 = Math.cos(x * 0.14 - z * 0.28 + t * 1.05 * speed) * 0.65;
      const w3 = Math.sin(x * 0.52 + z * 0.44 - t * 1.9 * speed) * 0.25;
      pos.setY(i, baseY + (w1 + w2 + w3) * amp);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  });

  return (
    <mesh ref={meshRef} geometry={geo} receiveShadow>
      <meshPhysicalMaterial
        color={color}
        normalMap={clonedNormal}
        normalScale={new THREE.Vector2(0.55 + windIntensity * 0.5, 0.55 + windIntensity * 0.5)}
        roughness={roughness}
        metalness={0.04}
        ior={ior}
        reflectivity={reflectivity}
        clearcoat={0.95}
        clearcoatRoughness={0.06}
        envMapIntensity={1.55}
        transparent
        opacity={opacity}
        side={doubleSide ? THREE.DoubleSide : THREE.FrontSide}
      />
    </mesh>
  );
}
