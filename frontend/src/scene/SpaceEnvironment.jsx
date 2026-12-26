import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getRealPlanetaryTextures } from "../textures/planetaryTextures";

export const SUN_POSITION = [18, 4.2, 14];

const NEBULA_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEBULA_FRAGMENT = /* glsl */ `
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec3(1.7, 9.2, 4.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float plane = dot(d, normalize(vec3(0.28, 0.84, -0.46)));
    float band = exp(-pow(plane * 3.1, 2.0));

    float n1 = fbm(d * 3.2 + vec3(1.2, -0.5, 2.4));
    float n2 = fbm(d * 6.8 - vec3(2.1, 1.4, -0.8));
    float dust = smoothstep(0.36, 0.78, n1 * 0.65 + n2 * 0.35);

    vec3 deepSpace = vec3(0.008, 0.018, 0.048);
    vec3 nebulaNavy = vec3(0.025, 0.062, 0.145);
    vec3 nebulaCyan = vec3(0.035, 0.14, 0.22);
    vec3 nebulaWarm = vec3(0.11, 0.068, 0.095);

    vec3 col = deepSpace;
    col = mix(col, nebulaNavy, band * 0.58 * (0.35 + 0.65 * n1));
    col += nebulaCyan * band * dust * 0.38;
    col += nebulaWarm * pow(band, 1.8) * smoothstep(0.45, 0.85, n2) * 0.26;

    float rift = smoothstep(0.52, 0.75, n2) * exp(-pow(plane * 7.5, 2.0));
    col *= (1.0 - rift * 0.38);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SOLAR_SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SOLAR_SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D uSunTex;
  uniform float uTime;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec2 uv1 = vUv + vec2(uTime * 0.004, 0.0);
    vec2 uv2 = vUv * 2.0 - vec2(uTime * 0.006, uTime * 0.002);
    vec3 texA = texture2D(uSunTex, uv1).rgb;
    vec3 texB = texture2D(uSunTex, uv2).rgb;
    vec3 plasma = mix(texA, texB, 0.28);

    // Solar granulation contrast + limb darkening
    float ndotv = clamp(dot(normalize(vNormalView), normalize(vViewPos)), 0.0, 1.0);
    float limbDarkening = pow(ndotv, 0.48);
    float rimGlow = pow(1.0 - ndotv, 3.2) * 0.65;

    vec3 col = plasma * uTint * (0.85 + 0.85 * limbDarkening) + vec3(1.0, 0.62, 0.22) * rimGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SOLAR_CORONA_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SOLAR_CORONA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float dist = length(p) * 2.0;
    float ang = atan(p.y, p.x);
    float rays = 0.85 + 0.15 * sin(ang * 12.0 + uTime * 0.35) * cos(ang * 7.0 - uTime * 0.2);
    float corona = exp(-dist * 3.8) * 0.62 * rays;
    float halo = smoothstep(1.0, 0.0, dist) * 0.14;
    float alpha = clamp(corona + halo, 0.0, 0.92);
    vec3 col = mix(vec3(1.0, 0.68, 0.32), vec3(1.0, 0.96, 0.86), exp(-dist * 3.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

function buildStarGeometry(count, seedStart, minR, maxR) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  let seed = seedStart;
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
    new THREE.Color("#fde68a"),
  ];

  for (let i = 0; i < count; i++) {
    const r = minR + rand() * (maxR - minR);
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const sqrtOneMinusU2 = Math.sqrt(Math.max(0, 1 - u * u));

    positions[i * 3] = r * sqrtOneMinusU2 * Math.cos(theta);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sqrtOneMinusU2 * Math.sin(theta);

    const tint = palette[Math.floor(rand() * palette.length)];
    const brightness = 0.42 + rand() * 0.58;
    colors[i * 3] = tint.r * brightness;
    colors[i * 3 + 1] = tint.g * brightness;
    colors[i * 3 + 2] = tint.b * brightness;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Deep-space nebula sky dome, multi-tier blackbody starfield, 3D granulated Sun
 * with limb darkening & corona, and physically scaled directional sunlight.
 */
export function SpaceEnvironment({ orbit, sunPosition = SUN_POSITION }) {
  const textures = useMemo(() => getRealPlanetaryTextures(), []);
  const faintStarGeo = useMemo(() => buildStarGeometry(3400, 1337, 52, 105), []);
  const brightStarGeo = useMemo(() => buildStarGeometry(420, 9001, 46, 88), []);
  const sunSphereRef = useRef(null);

  const sunVisualPos = useMemo(() => {
    const dir = new THREE.Vector3(...sunPosition).normalize();
    return dir.multiplyScalar(68).toArray();
  }, [sunPosition]);

  const solarMetrics = useMemo(() => {
    const au = Math.max(0.25, orbit?.semi_major_axis_au ?? 1.0);
    const lum = Math.max(0.1, orbit?.solar_luminosity_solar ?? 1.0);
    const rawRel = lum / (au * au);
    const intensity = THREE.MathUtils.clamp(3.65 * Math.pow(rawRel, 0.35), 1.9, 5.2);
    const color = au < 0.8 ? "#fff3dc" : au > 1.35 ? "#eff6ff" : "#fff8ea";
    const sunRadius = THREE.MathUtils.clamp(1.45 / Math.pow(au, 0.65), 0.75, 2.5);
    const coronaScale = sunRadius * 6.5;
    const tintVec = au < 0.8 ? new THREE.Color("#ffd9a0") : new THREE.Color("#fff3dd");
    return { intensity, color, sunRadius, coronaScale, tintVec };
  }, [orbit?.semi_major_axis_au, orbit?.solar_luminosity_solar]);

  const sunUniforms = useMemo(
    () => ({
      uSunTex: { value: textures.sunColor },
      uTime: { value: 0 },
      uTint: { value: solarMetrics.tintVec },
    }),
    [textures.sunColor, solarMetrics.tintVec]
  );

  const coronaUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
    }),
    []
  );

  const coronaQuaternion = useMemo(() => {
    const q = new THREE.Quaternion();
    const sunDir = new THREE.Vector3(...sunPosition).normalize();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sunDir);
    return q;
  }, [sunPosition]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    sunUniforms.uTime.value = t;
    coronaUniforms.uTime.value = t;
    if (sunSphereRef.current) {
      sunSphereRef.current.rotation.y += delta * 0.04;
    }
  });

  return (
    <group>
      <color attach="background" args={["#02050d"]} />
      <fog attach="fog" args={["#02050d", 72, 150]} />

      <mesh frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[120, 48, 32]} />
        <shaderMaterial
          vertexShader={NEBULA_VERTEX}
          fragmentShader={NEBULA_FRAGMENT}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* 3D Rotating Sun Photosphere with Granulation & Limb Darkening */}
      <group position={sunVisualPos}>
        <mesh ref={sunSphereRef} frustumCulled={false}>
          <sphereGeometry args={[solarMetrics.sunRadius, 48, 48]} />
          <shaderMaterial
            vertexShader={SOLAR_SURFACE_VERTEX}
            fragmentShader={SOLAR_SURFACE_FRAGMENT}
            uniforms={sunUniforms}
          />
        </mesh>

        {/* Volumetric Corona Halo */}
        <mesh quaternion={coronaQuaternion} frustumCulled={false}>
          <planeGeometry args={[solarMetrics.coronaScale, solarMetrics.coronaScale]} />
          <shaderMaterial
            vertexShader={SOLAR_CORONA_VERTEX}
            fragmentShader={SOLAR_CORONA_FRAGMENT}
            uniforms={coronaUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      <directionalLight
        position={sunPosition}
        intensity={solarMetrics.intensity}
        color={solarMetrics.color}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={2}
        shadow-camera-far={45}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-bias={-0.0004}
      />

      <ambientLight intensity={0.045} color="#60a5fa" />
      <hemisphereLight args={["#1e3a5f", "#02040a", 0.1]} />

      <points geometry={faintStarGeo} frustumCulled={false}>
        <pointsMaterial
          size={0.13}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.86}
          depthWrite={false}
        />
      </points>

      <points geometry={brightStarGeo} frustumCulled={false}>
        <pointsMaterial
          size={0.26}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.95}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
