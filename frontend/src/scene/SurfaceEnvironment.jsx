import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { getRealPlanetaryTextures } from "../textures/planetaryTextures";
import { getSurfaceTextures } from "../textures/surfaceTextures";
import { loadRegionDem } from "../textures/regionDemLoader";
import { RealisticWater } from "./RealisticWater";
import { XRBridge } from "./XRBridge";
import { PerfSampler } from "../utils/perfMonitor";
import {
  AmazonBiome,
  fbm2,
  hash2,
  HimalayasBiome,
  IndianOceanBiome,
  PacificCoastBiome,
  ridge2,
  ridgeMultifractal,
} from "./surfaceBiomes";
import {
  AmazonWildlife,
  ArcticWildlife,
  HimalayasWildlife,
  IndianOceanWildlife,
  PacificCoastWildlife,
} from "./wildlifeModels";

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunGlowColor;
  uniform float uSolarScale;
  uniform float uCloudDensity;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmSky(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2d(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uZenithColor, smoothstep(0.0, 0.72, pow(h, 0.78)));

    float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
    float mie = pow(sunDot, 5.0) * 0.45 + pow(sunDot, 120.0 / max(0.45, uSolarScale)) * 1.35;
    sky += uSunGlowColor * mie;

    if (dir.y > 0.03 && uCloudDensity > 0.02) {
      vec2 cloudUV = dir.xz / (dir.y + 0.14) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbmSky(cloudUV);
      float coverage = mix(0.62, 0.34, clamp(uCloudDensity, 0.0, 1.0));
      float cloudAlpha = smoothstep(coverage, coverage + 0.28, c) * smoothstep(0.03, 0.22, dir.y);
      vec3 cloudBright = mix(vec3(0.92, 0.95, 0.99), uSunGlowColor, pow(sunDot, 2.6) * 0.55);
      vec3 cloudShadow = uHorizonColor * 0.78;
      vec3 cloudCol = mix(cloudShadow, cloudBright, smoothstep(0.35, 0.85, c));
      sky = mix(sky, cloudCol, cloudAlpha * 0.78);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export const SURFACE_VIEWPOINTS_BY_REGION = {
  arctic: {
    fjord: { label: "Ice-Floe Vista", pos: [0, 3.0, 15.0], target: [0, 1.8, -28] },
    sea_ice: { label: "Glacier Front", pos: [5.5, 2.1, -6.0], target: [0, 2.4, -38] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.5, 2.4, 11.5], target: [2.0, 10.5, -24] },
  },
  indian_ocean: {
    surface: { label: "Lagoon & Beach", pos: [14.5, 4.4, 17.5], target: [-6.0, 0.6, -14] },
    underwater: { label: "Underwater Reef", pos: [-5.5, -1.7, 3.5], target: [-8.0, -3.1, -8] },
    cosmos: { label: "Sky & Cosmos", pos: [2.0, 3.2, 12.0], target: [-2.0, 11.0, -24] },
  },
  himalayas: {
    ridge: { label: "Gokyo Ridge", pos: [11.0, 9.5, 19.5], target: [-1.5, 4.2, -24] },
    glacier: { label: "Khumbu Glacier", pos: [-10.0, 5.4, 12.0], target: [-8.0, 3.4, -24] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.0, 7.2, 16.0], target: [2.0, 14.0, -24] },
  },
  amazon: {
    canopy: { label: "Sunset River", pos: [0.8, 17.5, 26.5], target: [0.0, 3.8, -34] },
    river: { label: "River Basin", pos: [-1.5, 3.6, 14.0], target: [0.5, 1.8, -22] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.5, 5.5, 14.0], target: [2.0, 12.5, -24] },
  },
  pacific_coast: {
    cliff: { label: "Headland Cove", pos: [-11.5, 11.2, 22.5], target: [1.2, 0.5, -18] },
    shore: { label: "Surf & Sea Arch", pos: [-2.0, 2.8, 10.0], target: [1.5, 1.0, -13] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.0, 4.2, 12.5], target: [2.0, 11.5, -24] },
  },
};

export function getDefaultViewpointForRegion(regionId) {
  const map = SURFACE_VIEWPOINTS_BY_REGION[regionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic;
  return Object.keys(map)[0];
}

/**
 * Immersive 3D planetary surface exploration scene supporting all 5 geographical locations
 * with real DEM relief, reference-matched biomes, GLB wildlife/flora, and live FPS monitoring.
 */
export function SurfaceEnvironment({
  planetState,
  regionData,
  surfaceViewpoint,
  isPaused,
  showWildlife = true,
  onXRReady,
  onXRStateChange,
  arMode = false,
}) {
  const textures = useMemo(() => getRealPlanetaryTextures(), []);
  const surfaceTextures = useMemo(() => getSurfaceTextures(), []);
  const vis = regionData.qualitative_visual_state;
  const regionId = regionData.region_id || "arctic";
  const isUnderwater = regionId === "indian_ocean" && surfaceViewpoint === "underwater";

  // Amazon uses low golden sunset sun angle (~9 deg) straight over the river horizon
  const effElevDeg =
    regionId === "amazon"
      ? THREE.MathUtils.clamp((vis.solar_elevation_deg || 45) * 0.2, 8.5, 16.0)
      : vis.solar_elevation_deg || 24;
  const elevRad = THREE.MathUtils.degToRad(effElevDeg);
  const sunVec = useMemo(() => {
    const az = regionId === "amazon" ? 0.0 : -0.35;
    return new THREE.Vector3(
      Math.cos(elevRad) * Math.sin(az),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(az)
    ).normalize();
  }, [elevRad, regionId]);

  return (
    <div className="cosmix-canvas-wrap">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          position: (
            SURFACE_VIEWPOINTS_BY_REGION[regionId]?.[surfaceViewpoint] ||
            Object.values(SURFACE_VIEWPOINTS_BY_REGION[regionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic)[0]
          ).pos,
          fov: 50,
          near: 0.1,
          far: 300,
        }}
        gl={{
          alpha: true,
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
        }}
      >
        <XRBridge onXRReady={onXRReady} onXRStateChange={onXRStateChange} />
        <PerfSampler />

        <BiomeSkyAndLighting
          regionId={regionId}
          isUnderwater={isUnderwater}
          sunVec={sunVec}
          vis={vis}
          planetState={planetState}
          textures={textures}
          isPaused={isPaused}
          arMode={arMode}
        />

        {regionId === "arctic" && (
          <>
            <ArcticTerrain
              iceCover={vis.ice_cover_fraction}
              meltIntensity={vis.melt_water_intensity}
              surfaceTextures={surfaceTextures}
            />
            <ArcticOceanAndSeaIce
              iceCover={vis.ice_cover_fraction}
              tidalSwell={vis.tidal_swell_scale}
              windIntensity={vis.wind_intensity}
              isPaused={isPaused}
              surfaceTextures={surfaceTextures}
            />
            <Suspense fallback={null}>
              <ArcticWildlife iceCover={vis.ice_cover_fraction} isPaused={isPaused} visible={showWildlife} />
            </Suspense>
          </>
        )}
        {regionId === "indian_ocean" && (
          <>
            <IndianOceanBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <Suspense fallback={null}>
              <IndianOceanWildlife coralVitality={vis.coral_vitality} isPaused={isPaused} visible={showWildlife} />
            </Suspense>
          </>
        )}
        {regionId === "himalayas" && (
          <>
            <HimalayasBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <Suspense fallback={null}>
              <HimalayasWildlife isPaused={isPaused} visible={showWildlife} />
            </Suspense>
          </>
        )}
        {regionId === "amazon" && (
          <>
            <AmazonBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <Suspense fallback={null}>
              <AmazonWildlife vegetationHealth={vis.vegetation_health} isPaused={isPaused} visible={showWildlife} />
            </Suspense>
          </>
        )}
        {regionId === "pacific_coast" && (
          <>
            <PacificCoastBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <Suspense fallback={null}>
              <PacificCoastWildlife isPaused={isPaused} visible={showWildlife} />
            </Suspense>
          </>
        )}

        <AtmosphericParticles
          regionId={regionId}
          isUnderwater={isUnderwater}
          windIntensity={vis.wind_intensity}
          iceCover={vis.ice_cover_fraction}
          isPaused={isPaused}
        />

        <InWorldAnnotations regionData={regionData} vis={vis} planetState={planetState} />

        <SurfaceCameraController
          regionId={regionId}
          viewpointKey={surfaceViewpoint}
          allowUnderwater={regionId === "indian_ocean"}
        />
      </Canvas>
    </div>
  );
}

function BiomeSkyAndLighting({
  regionId,
  isUnderwater,
  sunVec,
  vis,
  planetState,
  textures,
  isPaused,
  arMode,
}) {
  const { gl, scene } = useThree();
  const sunPos = sunVec.clone().multiplyScalar(92);

  const skyPalette = useMemo(() => {
    const palettes = {
      arctic: { zenith: "#78a6cc", horizon: "#dfecf5", fog: "#cfe2ef", sunGlow: "#fff7e6", lightCol: "#fffaf0" },
      indian_ocean: { zenith: "#1b74bc", horizon: "#cbe9fa", fog: "#a5d8f2", sunGlow: "#fff4d6", lightCol: "#fff5e0" },
      himalayas: { zenith: "#0d3678", horizon: "#9ec2ea", fog: "#5e83b8", sunGlow: "#fff5df", lightCol: "#fff8eb" },
      amazon: { zenith: "#5c605c", horizon: "#f7a236", fog: "#dc8a38", sunGlow: "#ffcc70", lightCol: "#ffd291" },
      pacific_coast: { zenith: "#366fa8", horizon: "#c7dfef", fog: "#9db9ce", sunGlow: "#fff5e0", lightCol: "#fff6e5" },
    };
    return palettes[regionId] || palettes.arctic;
  }, [regionId]);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(isUnderwater ? "#073b56" : skyPalette.horizon);

    const upper = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 16),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(isUnderwater ? "#0c4a6e" : skyPalette.zenith),
        side: THREE.BackSide,
      })
    );
    envScene.add(upper);

    const sunBounce = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(skyPalette.sunGlow).multiplyScalar(3.4) })
    );
    sunBounce.position.copy(sunVec).multiplyScalar(15);
    envScene.add(sunBounce);

    const rt = pmrem.fromScene(envScene, 0.05);
    scene.environment = rt.texture;

    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, skyPalette, isUnderwater, sunVec]);

  const skyUniforms = useMemo(() => {
    const warmShift = vis.melt_water_intensity || 0;
    const zenith = new THREE.Color(skyPalette.zenith);
    const horizon = new THREE.Color(skyPalette.horizon).lerp(
      new THREE.Color("#b4a89a"),
      warmShift * 0.22
    );
    return {
      uSunDir: { value: sunVec },
      uZenithColor: { value: zenith },
      uHorizonColor: { value: horizon },
      uSunGlowColor: { value: new THREE.Color(skyPalette.sunGlow) },
      uSolarScale: { value: vis.solar_apparent_scale },
      uCloudDensity: { value: vis.cloud_density ?? 0.45 },
      uTime: { value: 0 },
    };
  }, [sunVec, skyPalette, vis.melt_water_intensity, vis.solar_apparent_scale, vis.cloud_density]);

  useFrame((_, delta) => {
    if (!isPaused) {
      skyUniforms.uTime.value += delta;
    }
  });

  const fogColor = isUnderwater ? "#073b56" : skyPalette.fog;
  const fogDensity = isUnderwater
    ? 0.03
    : (regionId === "pacific_coast" ? 0.0086 : 0.0068) + vis.cloud_density * 0.0036;
  const rings = planetState.rings;
  const moons = planetState.moons || [];

  return (
    <group>
      {!arMode && <fogExp2 attach="fog" args={[fogColor, fogDensity]} />}

      {!arMode && (
        <mesh>
          <sphereGeometry args={[140, 48, 32]} />
          <shaderMaterial
            vertexShader={SKY_VERTEX}
            fragmentShader={SKY_FRAGMENT}
            uniforms={skyUniforms}
            side={THREE.BackSide}
            depthWrite={false}
          />
        </mesh>
      )}

      <directionalLight
        position={sunPos.toArray()}
        intensity={(regionId === "indian_ocean" ? 2.15 : 2.85) + vis.solar_apparent_scale * 0.55}
        color={skyPalette.lightCol}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={10}
        shadow-camera-far={200}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0003}
      />
      <ambientLight
        intensity={isUnderwater ? 0.46 : regionId === "amazon" ? 0.68 : 0.4}
        color={isUnderwater ? "#38bdf8" : regionId === "amazon" ? "#fde68a" : "#93c5fd"}
      />
      <hemisphereLight
        args={[
          skyPalette.horizon,
          regionId === "amazon" ? "#2d5a27" : "#1e293b",
          regionId === "amazon" ? 0.78 : 0.48,
        ]}
      />

      <mesh position={sunPos.toArray()}>
        <sphereGeometry args={[2.7 * vis.solar_apparent_scale, 24, 24]} />
        <meshBasicMaterial color={skyPalette.sunGlow} />
      </mesh>

      {moons.map((moon, idx) => {
        const angle = 0.46 + idx * 0.55;
        const elev = 0.36 + (idx % 2) * 0.16;
        const dist = 78;
        const mx = Math.sin(angle) * Math.cos(elev) * dist;
        const my = Math.sin(elev) * dist;
        const mz = -Math.cos(angle) * Math.cos(elev) * dist;
        const radius = THREE.MathUtils.clamp(2.2 * ((moon.radius_km || 1737.4) / 1737.4), 1.2, 4.2);
        return (
          <mesh key={moon.id || idx} position={[mx, my, mz]}>
            <sphereGeometry args={[radius, 40, 40]} />
            <meshStandardMaterial
              map={textures.moonColor}
              normalMap={textures.moonNormal}
              bumpMap={textures.moonBump}
              bumpScale={0.08}
              color={moon.color_hex || "#d8dee9"}
              roughness={0.92}
            />
          </mesh>
        );
      })}

      {rings && rings.enabled && (
        <group position={[0, -8, -18]} rotation={[0.58, 0.25, -0.18]}>
          <mesh>
            <ringGeometry
              args={[
                38 * (rings.inner_radius_earth_radii / 1.45),
                56 * (rings.outer_radius_earth_radii / 2.35),
                128,
              ]}
            />
            <meshBasicMaterial
              color="#bae6fd"
              side={THREE.DoubleSide}
              transparent
              opacity={Math.min(0.52, 0.22 + (rings.optical_depth || 0.45) * 0.35)}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Svalbard-inspired Arctic coastline using real ArcticDEM (Kongsfjorden, 1–792 m)
 * with sharp black-and-white snow-streaked coastal mountains behind a calving glacier wall.
 */
function ArcticTerrain({ iceCover, meltIntensity, surfaceTextures }) {
  const [dem, setDem] = useState(null);

  useEffect(() => {
    let active = true;
    loadRegionDem("arctic")
      .then((d) => {
        if (active) setDem(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const geometry = useMemo(() => {
    const size = 185;
    const segs = 160;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const u = (x + size * 0.5) / size;
      const v = (z + size * 0.5) / size;

      let demNorm = 0;
      if (dem) {
        const raw = dem.sample(u, v);
        demNorm = (raw - dem.minElev) / Math.max(1, dem.maxElev - dem.minElev);
      }

      // Open Arctic sea across z > -36; sweeping Svalbard mountain coastline for z <= -36
      const coastRamp = THREE.MathUtils.clamp((-z - 34) / 28, 0, 1);
      const peakShape = ridgeMultifractal(x * 0.036 + 1.4, z * 0.036 - 0.9, 5) * 26.0 + demNorm * 10.0;
      const sideFlanks = Math.pow(THREE.MathUtils.clamp((Math.abs(x) - 52) / 38, 0, 1), 1.4) * 14.0 * THREE.MathUtils.clamp((-z + 10) / 45, 0, 1);
      const y = coastRamp > 0 ? Math.pow(coastRamp, 0.8) * peakShape + sideFlanks - 0.6 : sideFlanks - 3.5;
      pos.setY(i, y);
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const basalt = new THREE.Color("#11161d");
    const tundra = new THREE.Color("#3b444b");
    const snowWhite = new THREE.Color("#f6faff");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const slopeSnow = THREE.MathUtils.smoothstep(ny, 0.66, 0.86);
      const snowLine = -0.2 + meltIntensity * 6.5;
      const snowAmt = THREE.MathUtils.clamp(((y - snowLine) / 2.6) * (0.04 + 0.96 * slopeSnow) * (0.35 + 0.65 * iceCover), 0, 1);

      c.copy(basalt).lerp(tundra, meltIntensity * 0.55);
      c.lerp(snowWhite, snowAmt);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [dem, iceCover, meltIntensity]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow castShadow>
      <meshStandardMaterial
        vertexColors
        normalMap={surfaceTextures.rockNormal}
        normalScale={new THREE.Vector2(1.1, 1.1)}
        roughnessMap={surfaceTextures.rockRoughness}
        roughness={0.84 - iceCover * 0.14}
        metalness={0.04}
      />
    </mesh>
  );
}

function createSeaIceFloeGeo(seed = 1.0) {
  const g = new THREE.CylinderGeometry(1.0, 1.16, 0.34, 16, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const edgeNoise = 0.68 + fbm2(Math.cos(ang) * 2.4 + seed, Math.sin(ang) * 2.4 - seed, 3) * 0.64;
    const topBump = y > 0 ? (fbm2(x * 3.1 + seed, z * 3.1, 3) - 0.45) * 0.2 : 0;
    pos.setXYZ(i, x * edgeNoise, y + topBump, z * edgeNoise);
  }
  g.computeVertexNormals();
  return g;
}

function createGlacialIcebergGeo(seed = 1.0) {
  const g = new THREE.IcosahedronGeometry(1.0, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge = ridge2(x * 1.7 + seed, z * 1.7 - seed);
    const crag = fbm2(x * 2.8 + y * 1.5, z * 2.8, 3);
    const yClamp = y > 0.3 ? 0.3 + (y - 0.3) * 0.45 : y;
    const scale = 0.64 + ridge * 0.58 + crag * 0.26;
    pos.setXYZ(i, x * scale, yClamp * (0.85 + ridge * 0.55), z * scale);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Vast icy Arctic sea with 155+ irregular fractured floes, translucent turquoise
 * waterline ice shelves, sculpted icebergs, and a continuous distant calving glacier wall.
 */
function ArcticOceanAndSeaIce({ iceCover, tidalSwell, windIntensity, isPaused, surfaceTextures }) {
  const floesRef = useRef(null);
  const skirtsRef = useRef(null);

  const floeGeo = useMemo(() => createSeaIceFloeGeo(2.3), []);
  const glacierWallGeo = useMemo(() => {
    const g = new THREE.BoxGeometry(115, 4.8, 6.0, 64, 4, 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const crag = (ridge2(x * 0.14, y * 0.4) - 0.4) * 1.8;
      pos.setXYZ(i, x, y + (y > 0 ? crag * 0.35 : 0), z + (z > 0 ? crag : 0));
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const icebergGeos = useMemo(
    () => [createGlacialIcebergGeo(1.7), createGlacialIcebergGeo(4.3), createGlacialIcebergGeo(8.1)],
    []
  );

  const floeTransforms = useMemo(() => {
    const list = [];
    for (let i = 0; i < 160; i++) {
      const rx = (hash2(i * 1.73, 3.17) - 0.5) * 58;
      const rz = -35 + Math.pow(hash2(9.21, i * 2.33), 1.1) * 48;
      const sx = 0.55 + hash2(i, 11.4) * 2.4;
      const sz = 0.55 + hash2(4.5, i) * 2.2;
      const sy = 0.65 + hash2(i, i * 0.5) * 1.45;
      const rot = hash2(i * 3.3, 1.9) * Math.PI * 2;
      list.push({ x: rx, z: rz, sx, sy, sz, rot, phase: i * 0.65 });
    }
    return list;
  }, []);

  const activeFloeCount = Math.round(floeTransforms.length * THREE.MathUtils.clamp(iceCover, 0.04, 1.0));
  const floeArgs = useMemo(() => [floeGeo, null, floeTransforms.length], [floeGeo, floeTransforms.length]);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const updateMatrices = (time = 0, bobAmp = 0) => {
      if (!floesRef.current || !skirtsRef.current) return;
      floesRef.current.count = activeFloeCount;
      skirtsRef.current.count = activeFloeCount;
      const shrink = 0.45 + 0.65 * iceCover;

      for (let i = 0; i < activeFloeCount; i++) {
        const f = floeTransforms[i];
        const bob = Math.sin(time * 1.1 + f.phase) * bobAmp;
        dummy.position.set(f.x, 0.04 + bob, f.z);
        dummy.rotation.set(bob * 0.18, f.rot, -bob * 0.14);
        dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
        dummy.updateMatrix();
        floesRef.current.setMatrixAt(i, dummy.matrix);

        // Submerged translucent turquoise ice shelf just beneath each floe
        dummy.position.set(f.x, -0.09 + bob, f.z);
        dummy.scale.set(f.sx * shrink * 1.14, f.sy * 0.72, f.sz * shrink * 1.14);
        dummy.updateMatrix();
        skirtsRef.current.setMatrixAt(i, dummy.matrix);
      }
      floesRef.current.instanceMatrix.needsUpdate = true;
      skirtsRef.current.instanceMatrix.needsUpdate = true;
    };

    updateMatrices(0, 0);
  }, [activeFloeCount, iceCover, floeTransforms, dummy]);

  useEffect(() => {
    return () => {
      floeGeo.dispose();
      glacierWallGeo.dispose();
      icebergGeos.forEach((g) => g.dispose());
    };
  }, [floeGeo, glacierWallGeo, icebergGeos]);

  useFrame(({ clock }) => {
    if (isPaused || !floesRef.current || !skirtsRef.current) return;
    const t = clock.getElapsedTime();
    const swell = 0.04 * tidalSwell * (0.7 + 0.6 * windIntensity);
    const shrink = 0.45 + 0.65 * iceCover;
    for (let i = 0; i < activeFloeCount; i++) {
      const f = floeTransforms[i];
      const bob = Math.sin(t * 1.1 + f.phase) * swell * 1.1;
      dummy.position.set(f.x, 0.04 + bob, f.z);
      dummy.rotation.set(bob * 0.18, f.rot, -bob * 0.14);
      dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
      dummy.updateMatrix();
      floesRef.current.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x, -0.09 + bob, f.z);
      dummy.scale.set(f.sx * shrink * 1.14, f.sy * 0.72, f.sz * shrink * 1.14);
      dummy.updateMatrix();
      skirtsRef.current.setMatrixAt(i, dummy.matrix);
    }
    floesRef.current.instanceMatrix.needsUpdate = true;
    skirtsRef.current.instanceMatrix.needsUpdate = true;
  });

  const icebergs = useMemo(
    () => [
      { pos: [-5.8, 0.45, -8.5], scale: [2.4, 1.4, 2.0], rot: 0.4 },
      { pos: [6.5, 0.65, -14.0], scale: [3.0, 1.9, 2.4], rot: 1.2 },
      { pos: [-2.0, 0.55, -22.0], scale: [2.6, 1.6, 2.1], rot: 2.1 },
    ],
    []
  );

  return (
    <group>
      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={185}
        segments={96}
        baseY={0}
        color="#083b54"
        opacity={0.92}
        roughness={0.07}
        swellScale={tidalSwell}
        windIntensity={windIntensity}
        isPaused={isPaused}
      />

      {/* Submerged glowing turquoise ice skirts */}
      <instancedMesh ref={skirtsRef} args={floeArgs} frustumCulled={false}>
        <meshStandardMaterial
          color="#2dd4bf"
          emissive="#0e7490"
          emissiveIntensity={0.45}
          transparent
          opacity={0.55}
          roughness={0.3}
        />
      </instancedMesh>

      {/* Surface jagged snow-white ice floes */}
      <instancedMesh ref={floesRef} args={floeArgs} frustumCulled={false} receiveShadow castShadow>
        <meshStandardMaterial
          color="#edf5fb"
          normalMap={surfaceTextures.iceNormal}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughness={0.54}
          metalness={0.02}
        />
      </instancedMesh>

      {iceCover > 0.16 &&
        icebergs.map((b, idx) => (
          <mesh
            key={idx}
            geometry={icebergGeos[idx % icebergGeos.length]}
            position={[b.pos[0], b.pos[1] * iceCover, b.pos[2]]}
            scale={[b.scale[0] * iceCover, b.scale[1] * iceCover, b.scale[2] * iceCover]}
            rotation={[0.04, b.rot, -0.03]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color="#d6eefc"
              emissive="#0c4a6e"
              emissiveIntensity={0.14}
              normalMap={surfaceTextures.iceNormal}
              normalScale={new THREE.Vector2(0.95, 0.95)}
              roughness={0.32}
              clearcoat={0.5}
            />
          </mesh>
        ))}

      {/* Continuous distant calving glacier wall across the fjord coastline */}
      {iceCover > 0.2 && (
        <mesh
          geometry={glacierWallGeo}
          position={[0, 1.5 * iceCover, -38]}
          scale={[1, iceCover, 1]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#e2f2fc"
            emissive="#0284c7"
            emissiveIntensity={0.16}
            normalMap={surfaceTextures.iceNormal}
            normalScale={new THREE.Vector2(1.1, 1.1)}
            roughness={0.36}
            clearcoat={0.45}
          />
        </mesh>
      )}
    </group>
  );
}

function AtmosphericParticles({ regionId, isUnderwater, windIntensity, iceCover, isPaused }) {
  const ptsRef = useRef(null);
  const count = 280;

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (hash2(i * 1.1, 2.2) - 0.5) * 44;
      arr[i * 3 + 1] = isUnderwater ? -5 + hash2(3.3, i * 1.7) * 4.5 : hash2(3.3, i * 1.7) * 14;
      arr[i * 3 + 2] = (hash2(i * 2.9, 5.5) - 0.5) * 44;
    }
    return arr;
  }, [isUnderwater]);

  useFrame((_, delta) => {
    if (isPaused || !ptsRef.current) return;
    const attr = ptsRef.current.geometry.attributes.position;
    const vx = (isUnderwater ? 0.5 : 1.4 + windIntensity * 6.5) * delta;
    const vy = (isUnderwater ? 0.7 : -(0.35 + windIntensity * 0.75)) * delta;
    for (let i = 0; i < count; i++) {
      let x = attr.getX(i) + vx;
      let y = attr.getY(i) + vy;
      if (x > 22) x = -22;
      if (isUnderwater && y > -0.25) y = -5.0;
      if (!isUnderwater && y < 0.1) y = 14.0;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;
  });

  const color = isUnderwater
    ? "#bae6fd"
    : regionId === "amazon"
      ? "#fde68a"
      : iceCover > 0.35
        ? "#f0f9ff"
        : "#cbd5e1";

  return (
    <points ref={ptsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.09} color={color} transparent opacity={0.34} depthWrite={false} />
    </points>
  );
}

function InWorldAnnotations({ regionData, vis, planetState }) {
  const metrics = Object.fromEntries(
    (regionData.calculated_metrics || []).map((m) => [m.name, m])
  );
  const tempM = metrics.estimated_regional_temp_c;
  const tideM = metrics.tidal_forcing_x_baseline;

  const badgeByRegion = {
    arctic: {
      pos: [0, 1.4, -7],
      title: "Polar Sea-Ice · Visual Model",
      body: `Ice cover ~${Math.round(vis.ice_cover_fraction * 100)}% · Tides ${tideM ? tideM.simulated_value.toFixed(2) : "1.00"}×`,
    },
    indian_ocean: {
      pos: [-6, 1.1, -9],
      title: "Coral Reef & Lagoon · Visual Model",
      body: `Vitality ~${Math.round((vis.coral_vitality ?? 0.9) * 100)}% · Swell ${vis.tidal_swell_scale.toFixed(2)}×`,
    },
    himalayas: {
      pos: [7, 2.8, -6],
      title: "Glacial Lakes & Khumbu · DEM Model",
      body: `Glacier/snow cover ~${Math.round(vis.ice_cover_fraction * 100)}%`,
    },
    amazon: {
      pos: [0, 4.6, -12],
      title: "Rainforest Canopy · Speculative",
      body: `Canopy index ~${Math.round((vis.vegetation_health ?? 0.85) * 100)}%`,
    },
    pacific_coast: {
      pos: [1.5, 2.6, -11],
      title: "Tidal Shoreline · DEM Model",
      body: `Level offset ${(vis.sea_level_offset_m ?? 0) >= 0 ? "+" : ""}${(vis.sea_level_offset_m ?? 0).toFixed(2)} m · Tides ${tideM ? tideM.simulated_value.toFixed(2) : "1.00"}×`,
    },
  }[regionData.region_id || "arctic"];

  return (
    <group>
      <Html position={badgeByRegion.pos} center distanceFactor={24} zIndexRange={[2, 0]}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">{badgeByRegion.title}</div>
          <div className="cosmix-surface-tag-body">{badgeByRegion.body}</div>
        </div>
      </Html>

      <Html position={[-10, 5.2, -16]} center distanceFactor={26} zIndexRange={[2, 0]}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">{regionData.name} Temp (1D Model)</div>
          <div className="cosmix-surface-tag-body">
            {tempM
              ? `${tempM.simulated_value.toFixed(1)} °C (${tempM.delta_value >= 0 ? "+" : ""}${tempM.delta_value.toFixed(1)} °C)`
              : "Baseline"}
          </div>
        </div>
      </Html>

      <Html position={[6, 8.5, -24]} center distanceFactor={28} zIndexRange={[2, 0]}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">Sky & Planetary Context</div>
          <div className="cosmix-surface-tag-body">
            Tilt {planetState.rotation.axial_tilt_deg.toFixed(1)}° · {vis.moon_count} Moon(s) · Rings {vis.rings_visible_in_sky ? "On" : "Off"}
          </div>
        </div>
      </Html>
    </group>
  );
}

function SurfaceCameraController({ regionId, viewpointKey, allowUnderwater }) {
  const controlsRef = useRef(null);
  const { camera } = useThree();
  const regionVps = SURFACE_VIEWPOINTS_BY_REGION[regionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic;
  const firstVp = Object.values(regionVps)[0];

  const trRef = useRef({
    active: false,
    pos: new THREE.Vector3(...firstVp.pos),
    target: new THREE.Vector3(...firstVp.target),
  });

  useEffect(() => {
    const vp = regionVps[viewpointKey] || firstVp;
    trRef.current = {
      active: true,
      pos: new THREE.Vector3(...vp.pos),
      target: new THREE.Vector3(...vp.target),
    };
  }, [regionId, viewpointKey, regionVps, firstVp]);

  useFrame((_, delta) => {
    const tr = trRef.current;
    if (!tr.active || !controlsRef.current) return;
    const alpha = 1 - Math.exp(-5.0 * delta);
    camera.position.lerp(tr.pos, alpha);
    controlsRef.current.target.lerp(tr.target, alpha);
    controlsRef.current.update();
    if (camera.position.distanceTo(tr.pos) < 0.05) {
      tr.active = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.55}
      zoomSpeed={0.75}
      panSpeed={0.6}
      minDistance={2.0}
      maxDistance={38.0}
      maxPolarAngle={allowUnderwater ? Math.PI * 0.92 : Math.PI * 0.485}
      onStart={() => {
        trRef.current.active = false;
      }}
    />
  );
}
