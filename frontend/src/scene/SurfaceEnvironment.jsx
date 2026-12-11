import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { getPlanetaryTextures } from "../textures/proceduralPlanets";
import {
  AmazonBiome,
  fbm2,
  hash2,
  HimalayasBiome,
  IndianOceanBiome,
  PacificCoastBiome,
  ridge2,
} from "./surfaceBiomes";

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
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.55));
    float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
    float mie = pow(sunDot, 14.0) * 0.42 + pow(sunDot, 180.0 / max(0.45, uSolarScale)) * 1.1;
    sky += vec3(1.0, 0.88, 0.72) * mie;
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
 * Immersive 3D planetary surface exploration scene supporting all 5 geographical locations.
 */
export function SurfaceEnvironment({
  planetState,
  regionData,
  surfaceViewpoint,
  isPaused,
}) {
  const textures = useMemo(() => getPlanetaryTextures(), []);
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
          far: 260,
        }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <BiomeSkyAndLighting
          regionId={regionId}
          isUnderwater={isUnderwater}
          sunVec={sunVec}
          vis={vis}
          planetState={planetState}
          textures={textures}
        />

        {regionId === "arctic" && (
          <>
            <ArcticTerrain iceCover={vis.ice_cover_fraction} meltIntensity={vis.melt_water_intensity} />
            <ArcticOceanAndSeaIce
              iceCover={vis.ice_cover_fraction}
              tidalSwell={vis.tidal_swell_scale}
              windIntensity={vis.wind_intensity}
              isPaused={isPaused}
            />
          </>
        )}
        {regionId === "indian_ocean" && <IndianOceanBiome vis={vis} isPaused={isPaused} />}
        {regionId === "himalayas" && <HimalayasBiome vis={vis} />}
        {regionId === "amazon" && <AmazonBiome vis={vis} isPaused={isPaused} />}
        {regionId === "pacific_coast" && <PacificCoastBiome vis={vis} isPaused={isPaused} />}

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

function BiomeSkyAndLighting({ regionId, isUnderwater, sunVec, vis, planetState, textures }) {
  const sunPos = sunVec.clone().multiplyScalar(86);

  const skyPalette = useMemo(() => {
    const palettes = {
      arctic: { zenith: "#0b2548", horizon: "#5b8fb9", fog: "#3a5c7e" },
      indian_ocean: { zenith: "#0c4a6e", horizon: "#7dd3fc", fog: "#38bdf8" },
      himalayas: { zenith: "#081b3a", horizon: "#7ea6cc", fog: "#4f7396" },
      amazon: { zenith: "#164e63", horizon: "#86efac", fog: "#4d7c6f" },
      pacific_coast: { zenith: "#0f2e53", horizon: "#89b2d9", fog: "#4d7294" },
    };
    return palettes[regionId] || palettes.arctic;
  }, [regionId]);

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
    };
  }, [sunVec, skyPalette, vis.melt_water_intensity, vis.solar_apparent_scale]);

  const fogColor = isUnderwater ? "#073b56" : skyPalette.fog;
  const fogDensity = isUnderwater ? 0.032 : 0.009 + vis.cloud_density * 0.006;
  const rings = planetState.rings;
  const moons = planetState.moons || [];

  return (
    <group>
      <fogExp2 attach="fog" args={[fogColor, fogDensity]} />

      <mesh>
        <sphereGeometry args={[125, 48, 32]} />
        <shaderMaterial
          vertexShader={SKY_VERTEX}
          fragmentShader={SKY_FRAGMENT}
          uniforms={skyUniforms}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      <directionalLight
        position={sunPos.toArray()}
        intensity={2.6 + vis.solar_apparent_scale * 0.6}
        color="#fff6e3"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={10}
        shadow-camera-far={180}
        shadow-camera-left={-45}
        shadow-camera-right={45}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
      />
      <ambientLight intensity={isUnderwater ? 0.45 : 0.36} color={isUnderwater ? "#38bdf8" : "#8ab4d8"} />
      <hemisphereLight args={["#7db2db", "#1e293b", 0.45]} />

      <mesh position={sunPos.toArray()}>
        <sphereGeometry args={[2.5 * vis.solar_apparent_scale, 24, 24]} />
        <meshBasicMaterial color="#fffbe6" />
      </mesh>

      {moons.map((moon, idx) => {
        const angle = 0.42 + idx * 0.55;
        const elev = 0.34 + (idx % 2) * 0.16;
        const dist = 74;
        const mx = Math.sin(angle) * Math.cos(elev) * dist;
        const my = Math.sin(elev) * dist;
        const mz = -Math.cos(angle) * Math.cos(elev) * dist;
        const radius = THREE.MathUtils.clamp(2.2 * ((moon.radius_km || 1737.4) / 1737.4), 1.2, 4.2);
        return (
          <mesh key={moon.id || idx} position={[mx, my, mz]}>
            <sphereGeometry args={[radius, 32, 32]} />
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

function ArcticTerrain({ iceCover, meltIntensity }) {
  const geometry = useMemo(() => {
    const size = 150;
    const segs = 136;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const rockDark = new THREE.Color("#293241");
    const tundraWet = new THREE.Color("#4a5859");
    const glacierBlue = new THREE.Color("#8ecae6");
    const snowWhite = new THREE.Color("#eef6fc");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      const fjordChannel =
        Math.exp(-Math.pow(x / 16.5, 2)) * (z < 18 ? 1.0 : Math.exp(-Math.pow((z - 18) / 10, 2)));
      const sideWalls = Math.pow(Math.min(1, Math.abs(x) / 36), 1.45) * 14.5;
      const backMassif = z < -14 ? Math.pow(Math.min(1, (-z - 14) / 42), 1.35) * 11.0 : 0;

      const ridges = ridge2(x * 0.045 + 1.3, z * 0.045 - 0.8) * 11.5;
      const detail = (fbm2(x * 0.14, z * 0.14, 4) - 0.5) * 3.4;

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

      const snowLine = -0.6 + meltIntensity * 7.2;
      const snowFactor = THREE.MathUtils.clamp((y - snowLine) / 2.6 + (iceCover - 0.5) * 0.7, 0, 1);
      const glacierTint = y > 0.2 && y < snowLine + 2.8 ? 0.32 * iceCover : 0.0;

      c.copy(rockDark).lerp(tundraWet, meltIntensity * 0.65);
      c.lerp(glacierBlue, glacierTint);
      c.lerp(snowWhite, snowFactor);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [iceCover, meltIntensity]);

  return (
    <mesh geometry={geometry} receiveShadow castShadow>
      <meshStandardMaterial vertexColors roughness={0.84 - iceCover * 0.16} metalness={0.04} />
    </mesh>
  );
}

function ArcticOceanAndSeaIce({ iceCover, tidalSwell, windIntensity, isPaused }) {
  const waterRef = useRef(null);
  const floesRef = useRef(null);

  const floeTransforms = useMemo(() => {
    const list = [];
    for (let i = 0; i < 64; i++) {
      const rx = (hash2(i * 1.7, 3.1) - 0.5) * 26;
      const rz = -42 + hash2(9.2, i * 2.3) * 52;
      const sx = 0.7 + hash2(i, 11.4) * 2.8;
      const sz = 0.7 + hash2(4.5, i) * 2.6;
      const sy = 0.12 + hash2(i, i * 0.5) * 0.24;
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
      dummy.position.set(f.x, 0.03, f.z);
      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
      dummy.updateMatrix();
      floesRef.current.setMatrixAt(i, dummy.matrix);
    }
    floesRef.current.instanceMatrix.needsUpdate = true;
  }, [activeFloeCount, iceCover, floeTransforms, dummy]);

  useFrame(({ clock }) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    const swell = 0.045 * tidalSwell * (0.7 + 0.6 * windIntensity);
    if (waterRef.current) {
      waterRef.current.position.y = Math.sin(t * (0.9 + windIntensity * 0.9)) * swell;
    }
    if (floesRef.current) {
      for (let i = 0; i < activeFloeCount; i++) {
        const f = floeTransforms[i];
        const shrink = 0.45 + 0.65 * iceCover;
        const bob = Math.sin(t * 1.1 + f.phase) * swell * 1.15;
        dummy.position.set(f.x, 0.03 + bob, f.z);
        dummy.rotation.set(bob * 0.25, f.rot, -bob * 0.2);
        dummy.scale.set(f.sx * shrink, f.sy, f.sz * shrink);
        dummy.updateMatrix();
        floesRef.current.setMatrixAt(i, dummy.matrix);
      }
      floesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const icebergs = useMemo(
    () => [
      { pos: [-5.5, 0.6, -14], scale: [2.6, 1.5, 2.2], rot: 0.4 },
      { pos: [6.8, 0.9, -22], scale: [3.2, 2.1, 2.7], rot: 1.2 },
      { pos: [-2.2, 0.5, -28], scale: [2.1, 1.2, 1.9], rot: 2.1 },
    ],
    []
  );

  return (
    <group>
      <mesh ref={waterRef} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <meshPhysicalMaterial
          color="#0a2744"
          roughness={0.14}
          metalness={0.08}
          clearcoat={0.92}
          clearcoatRoughness={0.12}
          transparent
          opacity={0.94}
        />
      </mesh>
      <instancedMesh ref={floesRef} args={[null, null, floeTransforms.length]} receiveShadow castShadow>
        <cylinderGeometry args={[1, 1.15, 1, 6]} />
        <meshStandardMaterial color="#e6f2fa" roughness={0.62} metalness={0.02} />
      </instancedMesh>
      {iceCover > 0.16 &&
        icebergs.map((b, idx) => (
          <mesh
            key={idx}
            position={[b.pos[0], b.pos[1] * iceCover, b.pos[2]]}
            scale={[b.scale[0] * iceCover, b.scale[1] * iceCover, b.scale[2] * iceCover]}
            rotation={[0.06, b.rot, -0.04]}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#dbeafe" roughness={0.48} metalness={0.03} />
          </mesh>
        ))}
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
      <pointsMaterial size={0.11} color={color} transparent opacity={0.45} depthWrite={false} />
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
