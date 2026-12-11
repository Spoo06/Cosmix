import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { getRealPlanetaryTextures } from "../textures/planetaryTextures";
import { getSurfaceTextures } from "../textures/surfaceTextures";
import { RealisticWater } from "./RealisticWater";
import { XRBridge } from "./XRBridge";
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
    vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.52));

    // Mie solar aureole & crisp sun disk
    float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
    float mie = pow(sunDot, 10.0) * 0.36 + pow(sunDot, 160.0 / max(0.45, uSolarScale)) * 1.15;
    sky += vec3(1.0, 0.90, 0.75) * mie;

    // Procedural atmospheric cloud layer above horizon
    if (dir.y > 0.03 && uCloudDensity > 0.02) {
      vec2 cloudUV = dir.xz / (dir.y + 0.14) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbmSky(cloudUV);
      float coverage = mix(0.62, 0.34, clamp(uCloudDensity, 0.0, 1.0));
      float cloudAlpha = smoothstep(coverage, coverage + 0.28, c) * smoothstep(0.03, 0.22, dir.y);
      vec3 cloudBright = mix(vec3(0.88, 0.92, 0.97), vec3(1.0, 0.94, 0.86), pow(sunDot, 3.0));
      vec3 cloudShadow = uHorizonColor * 0.72;
      vec3 cloudCol = mix(cloudShadow, cloudBright, smoothstep(0.35, 0.85, c));
      sky = mix(sky, cloudCol, cloudAlpha * 0.78);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export const SURFACE_VIEWPOINTS_BY_REGION = {
  arctic: {
    fjord: { label: "Fjord Overlook", pos: [0, 4.4, 15.5], target: [0, 1.6, -12] },
    sea_ice: { label: "Sea-Ice Margin", pos: [4.8, 1.7, 7.2], target: [-2.5, 0.8, -10] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.5, 2.4, 11.5], target: [2.0, 10.5, -24] },
  },
  indian_ocean: {
    surface: { label: "Ocean Surface", pos: [0, 3.2, 16.0], target: [0, 0.2, -12] },
    underwater: { label: "Underwater Reef", pos: [2.2, -2.6, 8.5], target: [0, -4.6, -6] },
    cosmos: { label: "Sky & Cosmos", pos: [-3.5, 2.8, 12.0], target: [2.0, 11.0, -24] },
  },
  himalayas: {
    ridge: { label: "Alpine Ridge", pos: [0, 7.5, 19.0], target: [0, 4.5, -14] },
    glacier: { label: "Glacier Valley", pos: [2.5, 3.0, 11.0], target: [0, 3.8, -16] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.0, 5.2, 14.0], target: [2.0, 13.0, -24] },
  },
  amazon: {
    canopy: { label: "Canopy Overlook", pos: [0, 8.2, 17.0], target: [0, 2.6, -14] },
    river: { label: "River Basin", pos: [1.5, 1.9, 12.0], target: [-1.0, 1.5, -14] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.5, 4.5, 13.0], target: [2.0, 12.5, -24] },
  },
  pacific_coast: {
    cliff: { label: "Cliff Overlook", pos: [7.5, 5.6, 14.0], target: [-4.0, 0.8, -10] },
    shore: { label: "Tidal Shoreline", pos: [2.2, 1.8, 9.5], target: [-6.0, 0.3, -12] },
    cosmos: { label: "Sky & Cosmos", pos: [-2.5, 3.2, 11.5], target: [2.0, 11.5, -24] },
  },
};

export function getDefaultViewpointForRegion(regionId) {
  const map = SURFACE_VIEWPOINTS_BY_REGION[regionId] || SURFACE_VIEWPOINTS_BY_REGION.arctic;
  return Object.keys(map)[0];
}

/**
 * Immersive 3D planetary surface exploration scene supporting all 5 geographical locations
 * with photorealistic PBR materials, animated water, procedural sky clouds, and WebXR AR/VR.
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

  const elevRad = THREE.MathUtils.degToRad(vis.solar_elevation_deg || 24);
  const sunVec = useMemo(() => {
    const az = -0.35;
    return new THREE.Vector3(
      Math.cos(elevRad) * Math.sin(az),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(az)
    ).normalize();
  }, [elevRad]);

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
          fov: 52,
          near: 0.1,
          far: 280,
        }}
        gl={{
          alpha: true,
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <XRBridge onXRReady={onXRReady} onXRStateChange={onXRStateChange} />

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
            <ArcticWildlife iceCover={vis.ice_cover_fraction} isPaused={isPaused} visible={showWildlife} />
          </>
        )}
        {regionId === "indian_ocean" && (
          <>
            <IndianOceanBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <IndianOceanWildlife coralVitality={vis.coral_vitality} isPaused={isPaused} visible={showWildlife} />
          </>
        )}
        {regionId === "himalayas" && (
          <>
            <HimalayasBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <HimalayasWildlife isPaused={isPaused} visible={showWildlife} />
          </>
        )}
        {regionId === "amazon" && (
          <>
            <AmazonBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <AmazonWildlife vegetationHealth={vis.vegetation_health} isPaused={isPaused} visible={showWildlife} />
          </>
        )}
        {regionId === "pacific_coast" && (
          <>
            <PacificCoastBiome vis={vis} isPaused={isPaused} surfaceTextures={surfaceTextures} />
            <PacificCoastWildlife isPaused={isPaused} visible={showWildlife} />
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
  const sunPos = sunVec.clone().multiplyScalar(86);

  const skyPalette = useMemo(() => {
    const palettes = {
      arctic: { zenith: "#0b2548", horizon: "#5b8fb9", fog: "#3f6385" },
      indian_ocean: { zenith: "#0c4a6e", horizon: "#7dd3fc", fog: "#38a3d8" },
      himalayas: { zenith: "#071a38", horizon: "#7ea6cc", fog: "#547799" },
      amazon: { zenith: "#14495c", horizon: "#84d9a6", fog: "#4a786b" },
      pacific_coast: { zenith: "#0e2c4f", horizon: "#89b2d9", fog: "#4f7496" },
    };
    return palettes[regionId] || palettes.arctic;
  }, [regionId]);

  // Build PMREM environment map from sky palette so water & glacial ice reflect the real sky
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
      new THREE.SphereGeometry(2.5, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.6, 3.0) })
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
      warmShift * 0.28
    );
    return {
      uSunDir: { value: sunVec },
      uZenithColor: { value: zenith },
      uHorizonColor: { value: horizon },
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
  const fogDensity = isUnderwater ? 0.032 : 0.0075 + vis.cloud_density * 0.005;
  const rings = planetState.rings;
  const moons = planetState.moons || [];

  return (
    <group>
      {!arMode && <fogExp2 attach="fog" args={[fogColor, fogDensity]} />}

      {!arMode && (
        <mesh>
          <sphereGeometry args={[130, 48, 32]} />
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
        intensity={2.8 + vis.solar_apparent_scale * 0.65}
        color="#fff6e3"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={10}
        shadow-camera-far={190}
        shadow-camera-left={-50}
        shadow-camera-right={50}
        shadow-camera-top={50}
        shadow-camera-bottom={-50}
        shadow-bias={-0.0003}
      />
      <ambientLight intensity={isUnderwater ? 0.45 : 0.32} color={isUnderwater ? "#38bdf8" : "#8ab4d8"} />
      <hemisphereLight args={["#7db2db", "#1e293b", 0.42]} />

      <mesh position={sunPos.toArray()}>
        <sphereGeometry args={[2.4 * vis.solar_apparent_scale, 24, 24]} />
        <meshBasicMaterial color="#fffbe6" />
      </mesh>

      {moons.map((moon, idx) => {
        const angle = 0.42 + idx * 0.55;
        const elev = 0.34 + (idx % 2) * 0.16;
        const dist = 76;
        const mx = Math.sin(angle) * Math.cos(elev) * dist;
        const my = Math.sin(elev) * dist;
        const mz = -Math.cos(angle) * Math.cos(elev) * dist;
        const radius = THREE.MathUtils.clamp(2.2 * ((moon.radius_km || 1737.4) / 1737.4), 1.2, 4.2);
        return (
          <mesh key={moon.id || idx} position={[mx, my, mz]}>
            <sphereGeometry args={[radius, 40, 40]} />
            <meshStandardMaterial
              map={textures.moonColor}
              bumpMap={textures.moonBump}
              bumpScale={0.08}
              color={moon.color_hex || "#d8dee9"}
              roughness={0.9}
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

function ArcticTerrain({ iceCover, meltIntensity, surfaceTextures }) {
  const geometry = useMemo(() => {
    const size = 160;
    const segs = 176;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      const fjordChannel =
        Math.exp(-Math.pow(x / 16.5, 2)) * (z < 18 ? 1.0 : Math.exp(-Math.pow((z - 18) / 10, 2)));
      const sideWalls = Math.pow(Math.min(1, Math.abs(x) / 36), 1.45) * 15.2;
      const backMassif = z < -14 ? Math.pow(Math.min(1, (-z - 14) / 42), 1.35) * 11.5 : 0;

      const ridges = ridgeMultifractal(x * 0.042 + 1.3, z * 0.042 - 0.8, 4) * 12.2;
      const detail = (fbm2(x * 0.16, z * 0.16, 4) - 0.5) * 3.1;

      let y =
        sideWalls +
        backMassif +
        ridges * (0.35 + 0.65 * Math.min(1, Math.abs(x) / 28)) +
        detail -
        fjordChannel * 13.5;
      if (z > 10 && Math.abs(x) < 12) {
        y = Math.max(-0.8, y * 0.45 + 0.8);
      }
      pos.setY(i, y);
    }

    // Slope-aware snow/ice accumulation using real vertex normals
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const rockDark = new THREE.Color("#232b36");
    const tundraWet = new THREE.Color("#445050");
    const glacierBlue = new THREE.Color("#7ec2df");
    const snowWhite = new THREE.Color("#edf5fc");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const slopeFactor = THREE.MathUtils.smoothstep(ny, 0.38, 0.76);
      const snowLine = -0.5 + meltIntensity * 7.2;
      const rawSnow = THREE.MathUtils.clamp((y - snowLine) / 2.6 + (iceCover - 0.5) * 0.7, 0, 1);
      const snowFactor = rawSnow * (0.2 + 0.8 * slopeFactor);
      const glacierTint = y > 0.2 && y < snowLine + 2.8 && slopeFactor > 0.35 ? 0.36 * iceCover : 0.0;

      c.copy(rockDark).lerp(tundraWet, meltIntensity * 0.65);
      c.lerp(glacierBlue, glacierTint);
      c.lerp(snowWhite, snowFactor);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [iceCover, meltIntensity]);

  return (
    <mesh geometry={geometry} receiveShadow castShadow>
      <meshStandardMaterial
        vertexColors
        normalMap={surfaceTextures.rockNormal}
        normalScale={new THREE.Vector2(1.1, 1.1)}
        roughnessMap={surfaceTextures.rockRoughness}
        roughness={0.84 - iceCover * 0.16}
        metalness={0.04}
      />
    </mesh>
  );
}

/**
 * Irregular fractured sea-ice floe geometry (replaces flat 6-sided cylinders).
 */
function createSeaIceFloeGeo() {
  const g = new THREE.CylinderGeometry(1.0, 1.12, 0.28, 18, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const edgeNoise = 0.72 + fbm2(Math.cos(ang) * 2.2 + 4.1, Math.sin(ang) * 2.2 - 1.3, 3) * 0.56;
    const topBump = y > 0 ? (fbm2(x * 3.1, z * 3.1, 3) - 0.5) * 0.12 : 0;
    pos.setXYZ(i, x * edgeNoise, y + topBump, z * edgeNoise);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Sculpted fractured glacial iceberg geometry (replaces cartoon dodecahedrons).
 */
function createGlacialIcebergGeo(seed = 1.0) {
  const g = new THREE.IcosahedronGeometry(1.0, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge = ridge2(x * 1.6 + seed, z * 1.6 - seed);
    const crag = fbm2(x * 2.8 + y * 1.5, z * 2.8, 3);
    const yFlatten = y > 0.35 ? 0.35 + (y - 0.35) * 0.45 : y;
    const scale = 0.65 + ridge * 0.55 + crag * 0.25;
    pos.setXYZ(i, x * scale, yFlatten * (0.8 + ridge * 0.5), z * scale);
  }
  g.computeVertexNormals();
  return g;
}

function ArcticOceanAndSeaIce({ iceCover, tidalSwell, windIntensity, isPaused, surfaceTextures }) {
  const floesRef = useRef(null);

  const floeGeo = useMemo(() => createSeaIceFloeGeo(), []);
  const icebergGeos = useMemo(
    () => [createGlacialIcebergGeo(1.7), createGlacialIcebergGeo(4.3), createGlacialIcebergGeo(8.1)],
    []
  );

  const floeTransforms = useMemo(() => {
    const list = [];
    for (let i = 0; i < 72; i++) {
      const rx = (hash2(i * 1.7, 3.1) - 0.5) * 26;
      const rz = -44 + hash2(9.2, i * 2.3) * 54;
      const sx = 0.7 + hash2(i, 11.4) * 2.8;
      const sz = 0.7 + hash2(4.5, i) * 2.6;
      const sy = 0.65 + hash2(i, i * 0.5) * 0.9;
      const rot = hash2(i * 3.3, 1.9) * Math.PI * 2;
      list.push({ x: rx, z: rz, sx, sy, sz, rot, phase: i * 0.7 });
    }
    return list;
  }, []);

  const activeFloeCount = Math.round(floeTransforms.length * THREE.MathUtils.clamp(iceCover, 0.04, 1.0));
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!floesRef.current) return;
    floesRef.current.count = activeFloeCount;
    for (let i = 0; i < activeFloeCount; i++) {
      const f = floeTransforms[i];
      const shrink = 0.45 + 0.65 * iceCover;
      dummy.position.set(f.x, 0.02, f.z);
      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
      dummy.updateMatrix();
      floesRef.current.setMatrixAt(i, dummy.matrix);
    }
    floesRef.current.instanceMatrix.needsUpdate = true;
  }, [activeFloeCount, iceCover, floeTransforms, dummy]);

  useFrame(({ clock }) => {
    if (isPaused || !floesRef.current) return;
    const t = clock.getElapsedTime();
    const swell = 0.045 * tidalSwell * (0.7 + 0.6 * windIntensity);
    for (let i = 0; i < activeFloeCount; i++) {
      const f = floeTransforms[i];
      const shrink = 0.45 + 0.65 * iceCover;
      const bob = Math.sin(t * 1.1 + f.phase) * swell * 1.15;
      dummy.position.set(f.x, 0.02 + bob, f.z);
      dummy.rotation.set(bob * 0.22, f.rot, -bob * 0.18);
      dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
      dummy.updateMatrix();
      floesRef.current.setMatrixAt(i, dummy.matrix);
    }
    floesRef.current.instanceMatrix.needsUpdate = true;
  });

  const icebergs = useMemo(
    () => [
      { pos: [-5.5, 0.55, -14], scale: [2.7, 1.65, 2.3], rot: 0.4 },
      { pos: [6.8, 0.85, -22], scale: [3.3, 2.25, 2.8], rot: 1.2 },
      { pos: [-2.2, 0.45, -28], scale: [2.2, 1.35, 1.9], rot: 2.1 },
    ],
    []
  );

  return (
    <group>
      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={150}
        segments={96}
        baseY={0}
        color="#071f36"
        opacity={0.94}
        roughness={0.07}
        swellScale={tidalSwell}
        windIntensity={windIntensity}
        isPaused={isPaused}
      />

      <instancedMesh ref={floesRef} args={[floeGeo, null, floeTransforms.length]} receiveShadow castShadow>
        <meshStandardMaterial
          color="#e2eff8"
          normalMap={surfaceTextures.iceNormal}
          normalScale={new THREE.Vector2(0.75, 0.75)}
          roughness={0.58}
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
              color="#7dd3fc"
              normalMap={surfaceTextures.iceNormal}
              normalScale={new THREE.Vector2(0.95, 0.95)}
              roughness={0.32}
              metalness={0.02}
              clearcoat={0.55}
              clearcoatRoughness={0.2}
            />
          </mesh>
        ))}

      {/* Calving Arctic glacier wall at the head of the fjord */}
      {iceCover > 0.25 && (
        <mesh
          geometry={icebergGeos[0]}
          position={[0, 2.2 * iceCover, -38]}
          scale={[18, 4.4 * iceCover, 4.5]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#38bdf8"
            emissive="#0c4a6e"
            emissiveIntensity={0.22}
            normalMap={surfaceTextures.iceNormal}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            roughness={0.28}
            clearcoat={0.6}
          />
        </mesh>
      )}
    </group>
  );
}

function AtmosphericParticles({ regionId, isUnderwater, windIntensity, iceCover, isPaused }) {
  const ptsRef = useRef(null);
  const count = 380;

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (hash2(i * 1.1, 2.2) - 0.5) * 44;
      arr[i * 3 + 1] = isUnderwater ? -7 + hash2(3.3, i * 1.7) * 6.5 : hash2(3.3, i * 1.7) * 14;
      arr[i * 3 + 2] = (hash2(i * 2.9, 5.5) - 0.5) * 44;
    }
    return arr;
  }, [isUnderwater]);

  useFrame((_, delta) => {
    if (isPaused || !ptsRef.current) return;
    const attr = ptsRef.current.geometry.attributes.position;
    const vx = (isUnderwater ? 0.6 : 1.5 + windIntensity * 8.0) * delta;
    const vy = (isUnderwater ? 0.8 : -(0.4 + windIntensity * 0.9)) * delta;
    for (let i = 0; i < count; i++) {
      let x = attr.getX(i) + vx;
      let y = attr.getY(i) + vy;
      if (x > 22) x = -22;
      if (isUnderwater && y > -0.3) y = -7.0;
      if (!isUnderwater && y < 0.1) y = 14.0;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;
  });

  const color = isUnderwater
    ? "#bae6fd"
    : regionId === "amazon"
      ? "#bbf7d0"
      : iceCover > 0.35
        ? "#f0f9ff"
        : "#cbd5e1";

  return (
    <points ref={ptsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.11} color={color} transparent opacity={0.42} depthWrite={false} />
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
      pos: [0, -2.1, -6],
      title: "Coral Reef Vitality · Visual Model",
      body: `Vitality ~${Math.round((vis.coral_vitality ?? 0.9) * 100)}% · Swell ${vis.tidal_swell_scale.toFixed(2)}×`,
    },
    himalayas: {
      pos: [0, 6.4, -12],
      title: "Alpine Snowline · Lapse Model",
      body: `Glacier/snow cover ~${Math.round(vis.ice_cover_fraction * 100)}%`,
    },
    amazon: {
      pos: [0, 4.6, -10],
      title: "Rainforest Canopy · Speculative",
      body: `Canopy index ~${Math.round((vis.vegetation_health ?? 0.85) * 100)}%`,
    },
    pacific_coast: {
      pos: [-3, 1.4, -8],
      title: "Tidal Shoreline · Visual Model",
      body: `Level offset ${(vis.sea_level_offset_m ?? 0) >= 0 ? "+" : ""}${(vis.sea_level_offset_m ?? 0).toFixed(2)} m · Tides ${tideM ? tideM.simulated_value.toFixed(2) : "1.00"}×`,
    },
  }[regionData.region_id || "arctic"];

  return (
    <group>
      <Html position={badgeByRegion.pos} center distanceFactor={24}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">{badgeByRegion.title}</div>
          <div className="cosmix-surface-tag-body">{badgeByRegion.body}</div>
        </div>
      </Html>

      <Html position={[-10, 5.2, -16]} center distanceFactor={26}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">{regionData.name} Temp (1D Model)</div>
          <div className="cosmix-surface-tag-body">
            {tempM
              ? `${tempM.simulated_value.toFixed(1)} °C (${tempM.delta_value >= 0 ? "+" : ""}${tempM.delta_value.toFixed(1)} °C)`
              : "Baseline"}
          </div>
        </div>
      </Html>

      <Html position={[6, 8.5, -24]} center distanceFactor={28}>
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
      maxDistance={32.0}
      maxPolarAngle={allowUnderwater ? Math.PI * 0.92 : Math.PI * 0.485}
      onStart={() => {
        trRef.current.active = false;
      }}
    />
  );
}
