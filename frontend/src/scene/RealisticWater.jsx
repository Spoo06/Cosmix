import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * GPU-accelerated animated ocean / river surface.
 * Uses vertex-shader Gerstner wave displacement + analytical surface normals via
 * onBeforeCompile so zero CPU vertex buffer loops or computeVertexNormals() run per frame.
 */
export function RealisticWater({
  waterNormal,
  size = 155,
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
  const uniformsRef = useRef({
    uTime: { value: 0 },
    uAmp: { value: 0.07 },
    uSpeed: { value: 1.0 },
  });

  const clonedNormal = useMemo(() => {
    const tex = waterNormal.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 18);
    tex.needsUpdate = true;
    return tex;
  }, [waterNormal]);

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, segments, segments);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [size, segments]);

  const material = useMemo(() => {
    const u = uniformsRef.current;
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      normalMap: clonedNormal,
      normalScale: new THREE.Vector2(0.55 + windIntensity * 0.5, 0.55 + windIntensity * 0.5),
      roughness,
      metalness: 0.04,
      ior,
      reflectivity,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55,
      transparent: true,
      opacity,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaveTime = u.uTime;
      shader.uniforms.uWaveAmp = u.uAmp;
      shader.uniforms.uWaveSpeed = u.uSpeed;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uWaveTime;
           uniform float uWaveAmp;
           uniform float uWaveSpeed;`
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
           float wt = uWaveTime * uWaveSpeed;
           float wx = position.x;
           float wz = position.z;
           float dhdx = uWaveAmp * (
             0.24 * cos(wx * 0.24 + wz * 0.16 + wt * 1.35)
             - 0.091 * sin(wx * 0.14 - wz * 0.28 + wt * 1.05)
             + 0.13 * cos(wx * 0.52 + wz * 0.44 - wt * 1.9)
           );
           float dhdz = uWaveAmp * (
             0.16 * cos(wx * 0.24 + wz * 0.16 + wt * 1.35)
             + 0.182 * sin(wx * 0.14 - wz * 0.28 + wt * 1.05)
             + 0.11 * cos(wx * 0.52 + wz * 0.44 - wt * 1.9)
           );
           objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           float w1 = sin(wx * 0.24 + wz * 0.16 + wt * 1.35);
           float w2 = cos(wx * 0.14 - wz * 0.28 + wt * 1.05) * 0.65;
           float w3 = sin(wx * 0.52 + wz * 0.44 - wt * 1.9) * 0.25;
           transformed.y += (w1 + w2 + w3) * uWaveAmp;`
        );
    };
    mat.customProgramCacheKey = () => `cosmix-gpu-water-${doubleSide ? "ds" : "fs"}`;
    return mat;
  }, [color, clonedNormal, roughness, ior, reflectivity, opacity, doubleSide, windIntensity]);

  useEffect(() => {
    const speed = (0.65 + windIntensity * 0.95) * flowSpeed;
    uniformsRef.current.uSpeed.value = speed;
    uniformsRef.current.uAmp.value = 0.075 * swellScale * (0.45 + 0.75 * windIntensity);
  }, [swellScale, windIntensity, flowSpeed]);

  useEffect(() => {
    return () => {
      geo.dispose();
      material.dispose();
      clonedNormal.dispose();
    };
  }, [geo, material, clonedNormal]);

  useFrame((_, delta) => {
    if (isPaused) return;
    const speed = uniformsRef.current.uSpeed.value;
    uniformsRef.current.uTime.value += delta;
    clonedNormal.offset.x = (clonedNormal.offset.x + delta * 0.035 * speed) % 1;
    clonedNormal.offset.y = (clonedNormal.offset.y + delta * 0.024 * speed) % 1;
  });

  return <mesh position={[0, baseY, 0]} geometry={geo} material={material} receiveShadow />;
}
