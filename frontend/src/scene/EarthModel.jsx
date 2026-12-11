import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { SUN_POSITION } from "./SpaceEnvironment";
import { GlobeMarkers } from "./GlobeMarkers";

const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ATMOSPHERE_LIMB_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 n = normalize(vWorldNormal);
    float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 3.6);
    float ndotl = dot(n, normalize(uSunDir));
    float sunFactor = smoothstep(-0.28, 0.48, ndotl);
    float twilightBand = exp(-pow((ndotl + 0.04) / 0.16, 2.0)) * 0.45;
    vec3 dayGlow = vec3(0.24, 0.72, 1.0);
    vec3 twilightGlow = vec3(0.88, 0.48, 0.24);
    vec3 col = mix(dayGlow, twilightGlow, twilightBand);
    float alpha = fresnel * (0.06 + 0.74 * sunFactor);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
  }
`;

const ATMOSPHERE_HALO_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 n = normalize(vWorldNormal);
    float rim = pow(clamp(0.68 - dot(n, -viewDir), 0.0, 1.0), 3.2);
    float sunFactor = smoothstep(-0.25, 0.65, dot(n, normalize(uSunDir)));
    vec3 haloColor = vec3(0.22, 0.66, 1.0);
    float alpha = rim * (0.04 + 0.56 * sunFactor);
    gl_FragColor = vec4(haloColor, clamp(alpha, 0.0, 0.65));
  }
`;

/**
 * High-detail 3D Earth driven by canonical PlanetState parameters:
 * axial tilt, rotation speed/direction, planetary rings (when enabled),
 * clouds, ocean specular glint, night-side city lights, and Rayleigh atmosphere.
 */
export function EarthModel({
  planetState,
  textures,
  showAtmosphere,
  showClouds,
  isPaused,
  onSelectLocation,
  activeRegionId,
  showMarkers = true,
}) {
  const spinGroupRef = useRef(null);
  const cloudsRef = useRef(null);

  const sunDir = useMemo(
    () => new THREE.Vector3(...SUN_POSITION).normalize(),
    []
  );

  // Scale angular velocity relative to 23.93h baseline so rotation stays visually smooth
  const spinRateRadPerSec = useMemo(() => {
    const baseHours = 23.9345;
    const hours = Math.max(0.5, planetState.rotation?.rotation_period_hours ?? baseHours);
    const dir = planetState.rotation?.retrograde ? -1 : 1;
    return dir * 0.065 * (baseHours / hours);
  }, [planetState.rotation]);

  const tiltRadians = useMemo(() => {
    const deg = planetState.rotation?.axial_tilt_deg ?? 23.439;
    return -THREE.MathUtils.degToRad(deg);
  }, [planetState.rotation]);

  const atmosphereUniforms = useMemo(
    () => ({
      uSunDir: { value: sunDir },
    }),
    [sunDir]
  );

  // Inject terminator-masked night lights & subtle atmospheric twilight wrap
  const earthMaterial = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      map: textures.earthDay,
      roughnessMap: textures.earthRoughness,
      roughness: 0.98,
      metalness: 0.04,
      specularIntensity: 0.95,
      specularColor: new THREE.Color("#dbeafe"),
      bumpMap: textures.earthBump,
      bumpScale: 0.026,
      emissiveMap: textures.earthNight,
      emissive: new THREE.Color("#ffcf87"),
      emissiveIntensity: 1.05,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = { value: sunDir };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           varying vec3 vCosmixWorldNormal;`
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
           vCosmixWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform vec3 uSunDir;
           varying vec3 vCosmixWorldNormal;`
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
           float cosmixNdotL = dot(normalize(vCosmixWorldNormal), normalize(uSunDir));
           float cosmixNight = smoothstep(0.08, -0.24, cosmixNdotL);
           totalEmissiveRadiance *= cosmixNight * 1.25;
           float cosmixTwilight = exp(-pow((cosmixNdotL + 0.03) / 0.14, 2.0));
           totalEmissiveRadiance += vec3(0.11, 0.055, 0.025) * cosmixTwilight;`
        );
    };
    mat.customProgramCacheKey = () => "cosmix-earth-night-terminator-v2";
    return mat;
  }, [textures, sunDir]);

  useFrame((_, delta) => {
    if (isPaused) return;
    if (spinGroupRef.current) {
      spinGroupRef.current.rotation.y += spinRateRadPerSec * delta;
    }
    if (cloudsRef.current) {
      cloudsRef.current.rotation.y += spinRateRadPerSec * 0.22 * delta;
    }
  });

  const radiusScale = planetState.physical?.radius_earth ?? 1.0;
  const rings = planetState.rings;

  return (
    <group scale={radiusScale}>
      {/* Axial tilt frame */}
      <group rotation={[0, 0, tiltRadians]}>
        <group ref={spinGroupRef}>
          {/* Earth surface */}
          <mesh material={earthMaterial} receiveShadow castShadow>
            <sphereGeometry args={[1, 96, 96]} />
          </mesh>

          {/* Cloud layer */}
          {showClouds && (
            <mesh ref={cloudsRef}>
              <sphereGeometry args={[1.012, 72, 72]} />
              <meshStandardMaterial
                map={textures.earthClouds}
                transparent
                opacity={0.78}
                depthWrite={false}
                roughness={0.95}
              />
            </mesh>
          )}

          {/* Interactive surface impact markers anchored to Earth's rotating crust */}
          {onSelectLocation && (
            <GlobeMarkers
              onSelectLocation={onSelectLocation}
              activeRegionId={activeRegionId}
              visible={showMarkers}
            />
          )}
        </group>

        {/* Optional planetary rings hook for future experiments */}
        {rings && rings.enabled && (
          <mesh rotation={[-Math.PI / 2 + THREE.MathUtils.degToRad(rings.inclination_deg || 0), 0, 0]}>
            <ringGeometry args={[rings.inner_radius_earth_radii, rings.outer_radius_earth_radii, 128]} />
            <meshStandardMaterial
              color="#c8d6e5"
              side={THREE.DoubleSide}
              transparent
              opacity={Math.min(0.85, 0.35 + (rings.optical_depth ?? 0.45) * 0.4)}
              roughness={0.85}
            />
          </mesh>
        )}

        {/* Dual-layer Rayleigh / Fresnel atmospheric scattering */}
        {showAtmosphere && (
          <>
            <mesh>
              <sphereGeometry args={[1.024, 72, 72]} />
              <shaderMaterial
                vertexShader={ATMOSPHERE_VERTEX}
                fragmentShader={ATMOSPHERE_LIMB_FRAGMENT}
                uniforms={atmosphereUniforms}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[1.095, 72, 72]} />
              <shaderMaterial
                vertexShader={ATMOSPHERE_VERTEX}
                fragmentShader={ATMOSPHERE_HALO_FRAGMENT}
                uniforms={atmosphereUniforms}
                side={THREE.BackSide}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
}
