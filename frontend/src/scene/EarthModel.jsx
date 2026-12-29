import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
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
  uniform float uDensity;
  uniform float uWarmHaze;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 n = normalize(vWorldNormal);
    float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 3.35);
    float ndotl = dot(n, normalize(uSunDir));
    float sunFactor = smoothstep(-0.32, 0.52, ndotl);
    float twilightBand = exp(-pow((ndotl + 0.04) / 0.17, 2.0)) * 0.48;

    vec3 rayleighBlue = vec3(0.22, 0.72, 1.0);
    vec3 denseVenusian = vec3(0.82, 0.72, 0.46);
    vec3 dayGlow = mix(rayleighBlue, denseVenusian, clamp(uWarmHaze, 0.0, 0.85));
    vec3 twilightGlow = vec3(0.92, 0.46, 0.22);

    vec3 col = mix(dayGlow, twilightGlow, twilightBand);
    float alpha = fresnel * (0.06 + 0.78 * sunFactor) * uDensity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

const ATMOSPHERE_HALO_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uDensity;
  uniform float uWarmHaze;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 n = normalize(vWorldNormal);
    float rim = pow(clamp(0.70 - dot(n, -viewDir), 0.0, 1.0), 3.1);
    float sunFactor = smoothstep(-0.28, 0.65, dot(n, normalize(uSunDir)));
    vec3 rayleighHalo = vec3(0.20, 0.64, 1.0);
    vec3 warmHalo = vec3(0.76, 0.62, 0.42);
    vec3 haloColor = mix(rayleighHalo, warmHalo, clamp(uWarmHaze, 0.0, 0.75));
    float alpha = rim * (0.04 + 0.58 * sunFactor) * min(1.35, uDensity);
    gl_FragColor = vec4(haloColor, clamp(alpha, 0.0, 0.68));
  }
`;

const RING_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const RING_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uInnerR;
  uniform float uOuterR;
  uniform float uOpticalDepth;
  uniform float uPlanetRadius;
  uniform float uComposition; // 0 = ice, 1 = silicate, 2 = mixed
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    float r = length(vLocalPos.xy);
    float t = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);

    // Concentric ringlets + Cassini-inspired resonance gaps
    float fineBands = 0.65 + 0.35 * sin(t * 95.0) * cos(t * 37.0 + 0.8);
    float macroBands = 0.72 + 0.28 * sin(t * 19.0 - 0.5);
    float cassiniGap = smoothstep(0.025, 0.065, abs(t - 0.63));
    float innerGap = smoothstep(0.012, 0.035, abs(t - 0.28));
    float edgeFade = smoothstep(0.0, 0.07, t) * smoothstep(1.0, 0.91, t);

    float density = fineBands * macroBands * (0.18 + 0.82 * cassiniGap) * (0.4 + 0.6 * innerGap) * edgeFade;

    vec3 iceInner = vec3(0.76, 0.88, 0.98);
    vec3 iceOuter = vec3(0.62, 0.78, 0.94);
    vec3 silInner = vec3(0.74, 0.64, 0.52);
    vec3 silOuter = vec3(0.56, 0.50, 0.44);
    vec3 mixInner = vec3(0.78, 0.82, 0.86);
    vec3 mixOuter = vec3(0.64, 0.62, 0.58);

    vec3 iceCol = mix(iceInner, iceOuter, t);
    vec3 silCol = mix(silInner, silOuter, t);
    vec3 mixCol = mix(mixInner, mixOuter, t);

    vec3 baseCol = uComposition < 0.5
      ? iceCol
      : (uComposition < 1.5 ? silCol : mixCol);

    // Subtle brightness variation across ring bands
    baseCol *= (0.78 + 0.36 * fineBands);

    // Real planetary shadow cast onto rings along -uSunDir
    vec3 sunDir = normalize(uSunDir);
    float proj = dot(vWorldPos, sunDir);
    float shadow = 1.0;
    if (proj < 0.0) {
      float distToAxis = length(vWorldPos - sunDir * proj);
      shadow = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.04, distToAxis);
    }

    vec3 litCol = baseCol * (0.12 + 0.98 * shadow);
    float alpha = clamp(density * (0.28 + uOpticalDepth * 0.58), 0.0, 0.92);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(litCol, alpha);
  }
`;

/**
 * High-detail 3D Earth driven by canonical PlanetState parameters:
 * axial tilt, rotation speed/direction, planetary rings with real planetary shadow,
 * clouds, ocean specular glint, night-side city lights, and reactive atmosphere/ice/ocean shaders.
 */
export function EarthModel({
  planetState,
  physicsSummary,
  textures,
  sunPosition = SUN_POSITION,
  showAtmosphere,
  showClouds,
  showOrbits,
  isPaused,
  onSelectLocation,
  activeRegionId,
  showMarkers = false,
}) {
  const spinGroupRef = useRef(null);
  const cloudsRef = useRef(null);
  const farMeshRef = useRef(null);
  const nearMeshRef = useRef(null);

  const sunDir = useMemo(
    () => new THREE.Vector3(...SUN_POSITION).normalize(),
    []
  );

  // Mutable shader uniforms updated without recompiling materials
  const surfaceUniformsRef = useRef({
    uSunDir: { value: sunDir },
    uIceShift: { value: 0.0 },
    uAridShift: { value: 0.0 },
    uOceanLevel: { value: 0.71 },
    uCloudsMap: { value: textures.earthClouds },
    uCloudOffsetU: { value: 0.0 },
    uCloudShadowStrength: { value: 0.24 },
  });

  const atmosphereUniformsRef = useRef({
    uSunDir: { value: sunDir },
    uDensity: { value: 1.0 },
    uWarmHaze: { value: 0.0 },
  });

  const ringUniformsRef = useRef({
    uSunDir: { value: sunDir },
    uInnerR: { value: 1.45 },
    uOuterR: { value: 2.35 },
    uOpticalDepth: { value: 0.45 },
    uPlanetRadius: { value: 1.0 },
    uComposition: { value: 0.0 },
  });

  // Scale angular velocity relative to 23.93h baseline so rotation stays visually smooth
  const spinRateRadPerSec = useMemo(() => {
    const baseHours = 23.9345;
    const hours = Math.max(0.5, planetState.rotation?.rotation_period_hours ?? baseHours);
    const dir = planetState.rotation?.retrograde ? -1 : 1;
    // Clamp extreme fast rotation visually while still visibly accelerating
    return THREE.MathUtils.clamp(dir * 0.068 * (baseHours / hours), -0.95, 0.95);
  }, [planetState.rotation]);

  const tiltRadians = useMemo(() => {
    const deg = planetState.rotation?.axial_tilt_deg ?? 23.439;
    return -THREE.MathUtils.degToRad(deg);
  }, [planetState.rotation]);

  const radiusScale = planetState.physical?.radius_earth ?? 1.0;
  const rings = planetState.rings;

  // Derive visual climate/atmosphere uniforms from PlanetState + PhysicsSummary + sunPosition
  useEffect(() => {
    sunDir.set(...sunPosition).normalize();
    const phys = planetState.physical || {};
    const orbit = planetState.orbit || {};
    const pressure = phys.atmosphere_pressure_atm ?? 1.0;
    const greenhouse = phys.greenhouse_factor ?? 1.0;
    const oceanFrac = phys.ocean_coverage_fraction ?? 0.71;
    const au = orbit.semi_major_axis_au ?? 1.0;

    // Approximate surface temp fallback when offline, or exact Python physics_summary when online
    const estTempK =
      physicsSummary?.estimated_surface_temp_k ??
      288 * Math.pow(1 / Math.max(0.25, au), 0.5) * Math.pow(Math.max(0.4, 0.65 + 0.35 * greenhouse), 0.25);

    // Ice expands smoothly when < 276 K (reaching global glaciation below 245 K), retreats > 296 K
    let iceShift = 0.0;
    if (estTempK < 280) {
      iceShift = THREE.MathUtils.clamp((280 - estTempK) / 38, 0, 1.0);
    } else if (estTempK > 295) {
      iceShift = -THREE.MathUtils.clamp((estTempK - 295) / 28, 0, 0.85);
    }

    // Arid / hothouse warming shift
    const aridShift = THREE.MathUtils.clamp(
      (estTempK - 298) / 48 + Math.max(0, 0.45 - oceanFrac) * 0.85,
      0,
      1
    );

    surfaceUniformsRef.current.uIceShift.value = iceShift;
    surfaceUniformsRef.current.uAridShift.value = aridShift;
    surfaceUniformsRef.current.uOceanLevel.value = oceanFrac;

    // Atmosphere density & warm haze
    const atmDensity =
      pressure <= 0.01 ? 0.0 : THREE.MathUtils.clamp(0.32 + 0.68 * Math.pow(pressure, 0.45), 0.0, 1.55);
    const warmHaze = THREE.MathUtils.clamp(
      (greenhouse - 1.2) * 0.35 + Math.max(0, estTempK - 315) / 70,
      0,
      0.9
    );

    atmosphereUniformsRef.current.uDensity.value = atmDensity;
    atmosphereUniformsRef.current.uWarmHaze.value = warmHaze;

    if (rings && rings.enabled) {
      ringUniformsRef.current.uInnerR.value = rings.inner_radius_earth_radii ?? 1.45;
      ringUniformsRef.current.uOuterR.value = rings.outer_radius_earth_radii ?? 2.35;
      ringUniformsRef.current.uOpticalDepth.value = rings.optical_depth ?? 0.45;
      ringUniformsRef.current.uPlanetRadius.value = radiusScale;
      ringUniformsRef.current.uComposition.value =
        rings.composition === "silicate" ? 1.0 : rings.composition === "mixed" ? 2.0 : 0.0;
    }
  }, [planetState, physicsSummary, radiusScale, rings, sunPosition, sunDir]);

  // Inject terminator-masked night lights, atmospheric twilight wrap, & reactive climate/ocean uniforms
  const earthMaterial = useMemo(() => {
    const uniforms = surfaceUniformsRef.current;
    const mat = new THREE.MeshPhysicalMaterial({
      map: textures.earthDay,
      normalMap: textures.earthNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      displacementMap: textures.earthBump,
      displacementScale: 0.0075,
      displacementBias: -0.002,
      roughnessMap: textures.earthRoughness,
      roughness: 1.0,
      metalness: 0.02,
      specularIntensity: 0.62,
      specularColor: new THREE.Color("#dbeafe"),
      emissiveMap: textures.earthNight,
      emissive: new THREE.Color("#ffd089"),
      emissiveIntensity: 1.85,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = uniforms.uSunDir;
      shader.uniforms.uIceShift = uniforms.uIceShift;
      shader.uniforms.uAridShift = uniforms.uAridShift;
      shader.uniforms.uOceanLevel = uniforms.uOceanLevel;
      shader.uniforms.uCloudsMap = uniforms.uCloudsMap;
      shader.uniforms.uCloudOffsetU = uniforms.uCloudOffsetU;
      shader.uniforms.uCloudShadowStrength = uniforms.uCloudShadowStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           varying vec3 vCosmixWorldNormal;
           varying vec3 vCosmixLocalPos;`
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
           vCosmixWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
           vCosmixLocalPos = normalize(position);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform vec3 uSunDir;
           uniform float uIceShift;
           uniform float uAridShift;
           uniform float uOceanLevel;
           uniform sampler2D uCloudsMap;
           uniform float uCloudOffsetU;
           uniform float uCloudShadowStrength;
           varying vec3 vCosmixWorldNormal;
           varying vec3 vCosmixLocalPos;`
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
           float cosmixAbsLat = abs(vCosmixLocalPos.y);
           bool cosmixIsWater = diffuseColor.b > diffuseColor.r * 1.45 && diffuseColor.b > diffuseColor.g * 0.95 && diffuseColor.b > 0.015;

           // Subtle natural cloud shadows on the sunlit hemisphere
           float cosmixSunLit = smoothstep(0.02, 0.35, dot(normalize(vCosmixWorldNormal), normalize(uSunDir)));
           if (uCloudShadowStrength > 0.005 && cosmixSunLit > 0.005) {
             vec2 shadowUv = vMapUv + vec2(uCloudOffsetU - 0.0032, -0.0024);
             float cloudCover = texture2D(uCloudsMap, shadowUv).r;
             float cloudShadow = smoothstep(0.28, 0.85, cloudCover) * cosmixSunLit * uCloudShadowStrength;
             diffuseColor.rgb *= (1.0 - cloudShadow);
           }

           // Desiccate ocean basins when ocean_coverage_fraction drops significantly
           if (uOceanLevel < 0.68 && cosmixIsWater) {
             float dryT = smoothstep(0.68, 0.05, uOceanLevel);
             vec3 basinTone = vec3(0.065, 0.055, 0.042);
             diffuseColor.rgb = mix(diffuseColor.rgb, basinTone, dryT * 0.85);
           }

           // Warm / arid vegetation shift on high temperatures or low oceans
           if (uAridShift > 0.01 && !cosmixIsWater) {
             vec3 aridCol = vec3(0.42, 0.25, 0.095);
             diffuseColor.rgb = mix(diffuseColor.rgb, aridCol, uAridShift * 0.62);
           }

           // Dynamic polar / snowball glaciation
           if (uIceShift > 0.01) {
             float iceLatEdge = mix(0.88, 0.02, uIceShift);
             float iceMask = smoothstep(iceLatEdge - 0.12, iceLatEdge + 0.08, cosmixAbsLat);
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.86, 0.95), iceMask * 0.92);
           } else if (uIceShift < -0.05 && cosmixAbsLat > 0.72) {
             // Melt polar ice caps under warming
             float meltT = clamp(-uIceShift, 0.0, 1.0);
             vec3 thawedRock = vec3(0.04, 0.055, 0.072);
             diffuseColor.rgb = mix(diffuseColor.rgb, thawedRock, meltT * 0.55);
           }`
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
           if (uIceShift > 0.05) {
             float iceEdgeR = mix(0.88, 0.02, uIceShift);
             float iceMaskR = smoothstep(iceEdgeR - 0.12, iceEdgeR + 0.08, abs(vCosmixLocalPos.y));
             roughnessFactor = mix(roughnessFactor, 0.82, iceMaskR);
           }
           if (uOceanLevel < 0.68 && cosmixIsWater) {
             float dryR = smoothstep(0.68, 0.05, uOceanLevel);
             roughnessFactor = mix(roughnessFactor, 0.88, dryR);
           }`
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
           float cosmixNdotL = dot(normalize(vCosmixWorldNormal), normalize(uSunDir));
          float cosmixNight = 1.0 - smoothstep(-0.20, 0.05, cosmixNdotL);
           totalEmissiveRadiance *= cosmixNight * 1.45;`
        );
    };
    mat.customProgramCacheKey = () => "cosmix-earth-reactive-v3";
    return mat;
  }, [textures]);

  const axisPoints = useMemo(
    () => [new THREE.Vector3(0, -1.32, 0), new THREE.Vector3(0, 1.32, 0)],
    []
  );

  const pressure = planetState.physical?.atmosphere_pressure_atm ?? 1.0;
  const oceanFrac = planetState.physical?.ocean_coverage_fraction ?? 0.71;
  const cloudOpacity =
    pressure <= 0.02
      ? 0
      : THREE.MathUtils.clamp(0.18 + 0.62 * Math.min(1.3, pressure) * (0.35 + 0.65 * oceanFrac), 0.05, 0.92);

  useEffect(() => {
    surfaceUniformsRef.current.uCloudShadowStrength.value =
      showClouds && cloudOpacity > 0.02 ? 0.24 * cloudOpacity : 0.0;
  }, [showClouds, cloudOpacity]);

  useFrame(({ camera }, delta) => {
    const camDist = camera.position.length();
    const useNear = camDist < 2.35;
    if (farMeshRef.current && nearMeshRef.current) {
      farMeshRef.current.visible = !useNear;
      nearMeshRef.current.visible = useNear;
    }
    if (cloudsRef.current) {
      // Negative UV shift matches positive Y rotation of cloud sphere
      surfaceUniformsRef.current.uCloudOffsetU.value =
        -(cloudsRef.current.rotation.y / (Math.PI * 2.0));
    }
    if (isPaused) return;
    if (spinGroupRef.current) {
      spinGroupRef.current.rotation.y += spinRateRadPerSec * delta;
    }
    if (cloudsRef.current) {
      cloudsRef.current.rotation.y += spinRateRadPerSec * 0.24 * delta;
    }
  });

  return (
    <group scale={radiusScale}>
      {/* Axial tilt frame */}
      <group rotation={[0, 0, tiltRadians]}>
        {/* Subtle rotational axis reference when orbits/guides are enabled */}
        {showOrbits && (
          <group>
            <Line
              points={axisPoints}
              color="#38bdf8"
              transparent
              opacity={0.28}
              lineWidth={1}
            />
            <mesh position={[0, 1.32, 0]}>
              <sphereGeometry args={[0.018, 12, 12]} />
              <meshBasicMaterial color="#22d3ee" transparent opacity={0.75} />
            </mesh>
            <mesh position={[0, -1.32, 0]}>
              <sphereGeometry args={[0.015, 12, 12]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.5} />
            </mesh>
          </group>
        )}

        <group ref={spinGroupRef}>
          {/* Far LOD Earth sphere (fast orbital rendering) */}
          <mesh ref={farMeshRef} material={earthMaterial} receiveShadow castShadow>
            <sphereGeometry args={[1, 72, 54]} />
          </mesh>
          {/* Close LOD Earth sphere (high-res topographic displacement) */}
          <mesh ref={nearMeshRef} visible={false} material={earthMaterial} receiveShadow castShadow>
            <sphereGeometry args={[1, 160, 128]} />
          </mesh>

          {/* Cloud layer */}
          {showClouds && cloudOpacity > 0.01 && (
            <mesh ref={cloudsRef}>
              <sphereGeometry args={[1.013, 96, 96]} />
              <meshStandardMaterial
                map={textures.earthClouds}
                alphaMap={textures.earthClouds}
                transparent
                opacity={cloudOpacity}
                depthWrite={false}
                roughness={0.94}
              />
            </mesh>
          )}

          {/* Interactive geographical surface exploration beacons */}
          {onSelectLocation && (
            <GlobeMarkers
              onSelectLocation={onSelectLocation}
              activeRegionId={activeRegionId}
              visible={showMarkers}
            />
          )}
        </group>

        {/* Procedural planetary rings with planetary shadow */}
        {rings && rings.enabled && (
          <mesh
            rotation={[-Math.PI / 2 + THREE.MathUtils.degToRad(rings.inclination_deg || 0), 0, 0]}
          >
            <ringGeometry
              args={[
                rings.inner_radius_earth_radii ?? 1.45,
                rings.outer_radius_earth_radii ?? 2.35,
                160,
                4,
              ]}
            />
            <shaderMaterial
              vertexShader={RING_VERTEX}
              fragmentShader={RING_FRAGMENT}
              uniforms={ringUniformsRef.current}
              side={THREE.DoubleSide}
              transparent
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Dual-layer Rayleigh / Fresnel atmospheric scattering */}
        {showAtmosphere && pressure > 0.01 && (
          <>
            <mesh>
              <sphereGeometry args={[1.026, 72, 72]} />
              <shaderMaterial
                vertexShader={ATMOSPHERE_VERTEX}
                fragmentShader={ATMOSPHERE_LIMB_FRAGMENT}
                uniforms={atmosphereUniformsRef.current}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[1.102, 72, 72]} />
              <shaderMaterial
                vertexShader={ATMOSPHERE_VERTEX}
                fragmentShader={ATMOSPHERE_HALO_FRAGMENT}
                uniforms={atmosphereUniformsRef.current}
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
