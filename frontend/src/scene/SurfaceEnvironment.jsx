import { TerrainDetail, season as season_ } from "./TerrainDetail";
import { seasonalSun } from "../state/seasons";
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
  uniform vec3 uSunDir, uZenithColor, uHorizonColor, uSunGlowColor;
  uniform float uSolarScale, uCloudDensity, uTime, uIsUnderwater;
  varying vec3 vWorldDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*n(p); p=p*2.03+17.1; a*=0.5; } return v; }
  void main(){
    vec3 d = normalize(vWorldDir), sun = normalize(uSunDir);
    if (uIsUnderwater > 0.5) {
      float upY = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 abyss = vec3(0.008, 0.05, 0.16);
      vec3 midSea = vec3(0.018, 0.21, 0.44);
      vec3 shallowTurq = vec3(0.07, 0.56, 0.76);
      vec3 sunlitWindow = vec3(0.45, 0.94, 0.98);
      vec3 col = mix(abyss, midSea, smoothstep(0.05, 0.54, upY));
      col = mix(col, shallowTurq, smoothstep(0.48, 0.80, upY));
      float snell = smoothstep(0.42, 0.95, d.y);
      float caustics = fbm(d.xz * 8.0 + vec2(uTime * 0.22, -uTime * 0.16));
      col = mix(col, sunlitWindow, snell * (0.42 + caustics * 0.48));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    float up = max(d.y, 0.0), mu = max(dot(d, sun), 0.0);
    vec3 col = mix(uHorizonColor, uZenithColor, pow(up, 0.45));
    col += uSunGlowColor * (pow(mu, 8.0)*0.22 + pow(mu, 64.0)*0.45);
    col += uSunGlowColor * smoothstep(0.99985 - 0.00008*uSolarScale, 0.99995, mu) * 8.0;
    vec2 p = d.xz / (up + 0.12) * 1.4 + vec2(uTime*0.006, 0.0);
    float base = fbm(p + fbm(p*1.7)*0.8);
    float cover = smoothstep(0.78 - uCloudDensity*0.45, 0.95 - uCloudDensity*0.3, base);
    float lit = clamp((base - fbm(p + sun.xz*0.18))*3.0 + 0.6, 0.0, 1.0);
    vec3 cloud = mix(uHorizonColor*0.62, uSunGlowColor*1.1, lit) + uSunGlowColor*pow(mu,12.0)*0.35;
    col = mix(col, cloud, cover * smoothstep(0.01, 0.16, d.y) * 0.92);
    col = mix(uHorizonColor, col, smoothstep(-0.05, 0.08, d.y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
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
    underwater: { label: "Underwater Reef", pos: [-4.0, -2.0, 2.8], target: [-8.5, -2.3, -10.5] },
    cosmos: { label: "Sky & Cosmos", pos: [2.0, 3.2, 12.0], target: [-2.0, 11.0, -24] },
  },
  himalayas: {
    ridge: { label: "Gokyo Ridge", pos: [11.0, 9.5, 19.5], target: [-1.5, 4.2, -24] },
    glacier: { label: "Khumbu Glacier", pos: [-10.0, 5.4, 12.0], target: [-8.0, 3.4, -24] },
    cosmos: { label: "Sky & Cosmos", pos: [-4.0, 7.2, 16.0], target: [2.0, 14.0, -24] },
  },
  amazon: {
    canopy: { label: "Sunset River", pos: [1.8, 12.5, 24.5], target: [-0.8, 1.2, -28] },
    river: { label: "River Basin", pos: [5.4, 4.2, 16.2], target: [-1.8, 1.2, -18] },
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

  const [season, setSeason] = useState("june");
  // One accelerated local solar day. At Earth's rotation period, a full day takes
  // about 92 seconds on screen, matching the orbital-view spin rate.
  const [solarClockHours, setSolarClockHours] = useState(12);
  const rotationHours = Math.max(0.5, planetState.rotation?.rotation_period_hours ?? 23.9345);
  const axialTiltDeg = planetState.rotation?.axial_tilt_deg ?? 23.439;
  const orbitalDistanceAu = Math.max(0.05, planetState.orbit?.semi_major_axis_au ?? 1.0);
  const stellarLuminosity = Math.max(0.01, planetState.orbit?.solar_luminosity_solar ?? 1.0);
  const solarFlux = stellarLuminosity / (orbitalDistanceAu * orbitalDistanceAu);
  const sky = seasonalSun(regionData.latitude_deg, axialTiltDeg, season);
  season_.uSnow.value = sky.snow;
  season_.uDry.value = sky.dry;

  useEffect(() => {
    if (isPaused || isUnderwater) return undefined;
    const timer = window.setInterval(() => {
      setSolarClockHours((hours) => {
        const visualDaySeconds = 92.4 * (rotationHours / 23.9345);
        return (hours + (24 * 0.1) / visualDaySeconds) % 24;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPaused, isUnderwater, rotationHours]);

  // Solar declination follows axial tilt and orbital season. The hour angle then
  // moves the Sun continuously across the local sky as the planet rotates.
  const solar = useMemo(() => {
    const lat = THREE.MathUtils.degToRad(regionData.latitude_deg ?? 0);
    const tilt = THREE.MathUtils.degToRad(axialTiltDeg);
    const seasonLongitude = { june: 90, equinox: 0, december: 270 }[season] ?? 90;
    const declination = Math.asin(Math.sin(tilt) * Math.sin(THREE.MathUtils.degToRad(seasonLongitude)));
    const hourAngle = THREE.MathUtils.degToRad((solarClockHours - 12) * 15);
    const east = -Math.cos(declination) * Math.sin(hourAngle);
    const north = Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(hourAngle);
    const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
    const sun = new THREE.Vector3(east, up, -north).normalize();
    const elevationDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(up, -1, 1)));
    const daylight = THREE.MathUtils.smoothstep(up, -0.12, 0.10);
    return { sun, elevationDeg, daylight };
  }, [regionData.latitude_deg, axialTiltDeg, season, solarClockHours]);
  const sunVec = solar.sun;

  return (
    <div className="cosmix-canvas-wrap">
      <div style={{ position: "absolute", top: "8.4rem", left: "50%", transform: "translateX(-50%)", zIndex: 5,
        padding: 8, borderRadius: 10, background: "rgba(8,15,30,0.85)", color: "#e2e8f0", fontSize: 12, textAlign: "center" }}>
        {[["june", "June"], ["equinox", "Equinox"], ["december", "December"]].map(([key, text]) => (
          <button key={key} type="button" className={`cosmix-layer-chip ${season === key ? "is-on" : ""}`}
            onClick={() => setSeason(key)}>{text}</button>
        ))}
        <div>Local solar time {`${String(Math.floor(solarClockHours)).padStart(2, "0")}:${String(Math.floor((solarClockHours % 1) * 60)).padStart(2, "0")}`} · Sun elevation {Math.round(solar.elevationDeg)}°</div>
        <div>Daylight {sky.hoursFraction === 0 ? "none (polar night)" : sky.hoursFraction === 1 ? "all day (midnight sun)" : `${Math.round(sky.hoursFraction * 100)}% of the day`} · Solar flux {solarFlux.toFixed(2)}× Earth</div>
      </div>
      <Canvas
        shadows
        dpr={[1, 1.25]}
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
        <TerrainDetail regionId={regionId} />
        <Exposure value={isUnderwater ? 0.72 : 0.34 + 0.70 * solar.daylight * THREE.MathUtils.clamp(solarFlux, 0.15, 2.5)} />
        <XRBridge onXRReady={onXRReady} onXRStateChange={onXRStateChange} />
        <PerfSampler />

        <BiomeSkyAndLighting
          regionId={regionId}
          isUnderwater={isUnderwater}
          sunVec={sunVec}
          solarElevationDeg={solar.elevationDeg}
          solarDaylight={solar.daylight}
          solarFlux={solarFlux}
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
              iceCover={THREE.MathUtils.clamp((vis.ice_cover_fraction) + (0.7 - sky.insolation) * 0.6, 0.03, 1)}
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
            <IndianOceanBiome
              vis={vis}
              isPaused={isPaused}
              isUnderwater={isUnderwater}
              surfaceTextures={surfaceTextures}
            />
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

        <SurfaceCameraController
          regionId={regionId}
          viewpointKey={surfaceViewpoint}
          allowUnderwater={regionId === "indian_ocean"}
        />
      </Canvas>
    </div>
  );
}

function Exposure({ value }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMappingExposure = value;
  }, [gl, value]);
  return null;
}

function BiomeSkyAndLighting({
  regionId,
  isUnderwater,
  sunVec,
  solarElevationDeg,
  solarDaylight,
  solarFlux,
  vis,
  planetState,
  textures,
  isPaused,
  arMode,
}) {
  const { gl, scene } = useThree();
  const sunPos = useMemo(() => sunVec.clone().multiplyScalar(92), [sunVec]);
  const sunLightRef = useRef(null);
  const ambientRef = useRef(null);
  const hemisphereRef = useRef(null);
  const sunMeshRef = useRef(null);

  const skyPalette = useMemo(() => {
    const palettes = {
      arctic: { zenith: "#3f72a8", horizon: "#d5e0e8", fog: "#bdd0de", sunGlow: "#fff7e6", lightCol: "#fffaf0" },
      indian_ocean: { zenith: "#1b74bc", horizon: "#cbe9fa", fog: "#a5d8f2", sunGlow: "#fff4d6", lightCol: "#fff5e0" },
      himalayas: { zenith: "#0d3678", horizon: "#9ec2ea", fog: "#5e83b8", sunGlow: "#fff5df", lightCol: "#fff8eb" },
      amazon: { zenith: "#4f86b8", horizon: "#f3d3a0", fog: "#c9c4a4", sunGlow: "#ffcc70", lightCol: "#ffd291" },
      pacific_coast: { zenith: "#366fa8", horizon: "#c7dfef", fog: "#9db9ce", sunGlow: "#fff5e0", lightCol: "#fff6e5" },
    };
    return palettes[regionId] || palettes.arctic;
  }, [regionId]);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(isUnderwater ? "#073b56" : skyPalette.horizon);

    const upperGeo = new THREE.SphereGeometry(20, 16, 16);
    const upperMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isUnderwater ? "#0ea5e9" : skyPalette.zenith),
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(upperGeo, upperMat));

    const bounceGeo = new THREE.SphereGeometry(2.8, 12, 12);
    const bounceMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(skyPalette.sunGlow).multiplyScalar(3.4),
    });
    const sunBounce = new THREE.Mesh(bounceGeo, bounceMat);
    sunBounce.position.copy(sunVec).multiplyScalar(15);
    envScene.add(sunBounce);

    const rt = pmrem.fromScene(envScene, 0.05);
    scene.environment = rt.texture;
    upperGeo.dispose();
    upperMat.dispose();
    bounceGeo.dispose();
    bounceMat.dispose();

    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, skyPalette, isUnderwater]);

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
      uIsUnderwater: { value: isUnderwater ? 1.0 : 0.0 },
      uTime: { value: 0 },
    };
  }, [sunVec, skyPalette, vis.melt_water_intensity, vis.solar_apparent_scale, vis.cloud_density, isUnderwater]);

  useFrame((_, delta) => {
    if (!isPaused) skyUniforms.uTime.value += delta;

    if (isUnderwater) return;
    const sunHeight = Math.sin(THREE.MathUtils.degToRad(solarElevationDeg));
    const day = THREE.MathUtils.smoothstep(sunHeight, -0.12, 0.10);
    const twilight = THREE.MathUtils.smoothstep(sunHeight, -0.22, -0.035) *
      (1 - THREE.MathUtils.smoothstep(sunHeight, 0.015, 0.16));
    const flux = THREE.MathUtils.clamp(solarFlux, 0.08, 5.0);
    const nightZenith = new THREE.Color("#030817");
    const nightHorizon = new THREE.Color("#101a35");
    const twilightZenith = new THREE.Color("#51334f");
    const twilightHorizon = new THREE.Color("#e28b62");
    const dayZenith = new THREE.Color(skyPalette.zenith);
    const dayHorizon = new THREE.Color(skyPalette.horizon);
    const glow = new THREE.Color(skyPalette.sunGlow);
    const warmGlow = new THREE.Color("#ff8b55");

    skyUniforms.uZenithColor.value.copy(nightZenith).lerp(twilightZenith, twilight).lerp(dayZenith, day);
    skyUniforms.uHorizonColor.value.copy(nightHorizon).lerp(twilightHorizon, twilight).lerp(dayHorizon, day);
    skyUniforms.uSunGlowColor.value.copy(warmGlow).lerp(glow, day);
    skyUniforms.uSolarScale.value = vis.solar_apparent_scale * Math.sqrt(flux);

    if (sunLightRef.current) {
      sunLightRef.current.position.copy(sunVec).multiplyScalar(92);
      sunLightRef.current.intensity = (0.025 + 2.8 * day) * flux;
      sunLightRef.current.color.copy(new THREE.Color("#ff9b69")).lerp(new THREE.Color(skyPalette.lightCol), day);
    }
    if (ambientRef.current) {
      ambientRef.current.intensity = (0.075 + (regionId === "amazon" ? 0.48 : 0.24) * day) * Math.min(1.6, Math.sqrt(flux));
      ambientRef.current.color.set(day > 0.35 ? (regionId === "amazon" ? "#fde68a" : "#93c5fd") : "#26365e");
    }
    if (hemisphereRef.current) {
      hemisphereRef.current.intensity = 0.10 + (regionId === "amazon" ? 0.48 : 0.38) * day;
      hemisphereRef.current.color.copy(new THREE.Color("#26365e")).lerp(new THREE.Color(skyPalette.horizon), day);
    }
    if (sunMeshRef.current) {
      sunMeshRef.current.position.copy(sunVec).multiplyScalar(92);
      sunMeshRef.current.visible = solarElevationDeg > -12;
      sunMeshRef.current.scale.setScalar(0.25 + 0.75 * THREE.MathUtils.smoothstep(solarElevationDeg, -12, 2));
    }
    if (scene.environment) scene.environmentIntensity = 0.12 + 0.88 * day * Math.min(1.5, Math.sqrt(flux));
    if (scene.fog && !arMode) {
      scene.fog.color.copy(nightHorizon).lerp(twilightHorizon, twilight).lerp(dayHorizon, day);
    }
  });

  const fogColor = isUnderwater ? "#032d54" : skyPalette.fog;
  const fogDensity = isUnderwater
    ? 0.036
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
        ref={sunLightRef}
        position={sunPos.toArray()}
        intensity={isUnderwater ? 1.7 : 2.8 * solarFlux * solarDaylight}
        color={isUnderwater ? "#67e8f9" : skyPalette.lightCol}
        castShadow={!isUnderwater}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-camera-near={10}
        shadow-camera-far={200}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
        shadow-radius={2}
      />
      <ambientLight
        ref={ambientRef}
        intensity={isUnderwater ? 0.18 : 0.075 + (regionId === "amazon" ? 0.48 : 0.24) * solarDaylight}
        color={isUnderwater ? "#0369a1" : regionId === "amazon" ? "#fde68a" : "#93c5fd"}
      />
      <hemisphereLight
        ref={hemisphereRef}
        args={[
          isUnderwater ? "#22d3ee" : skyPalette.horizon,
          isUnderwater ? "#02142b" : regionId === "amazon" ? "#2d5a27" : "#1e293b",
          isUnderwater ? 0.42 : regionId === "amazon" ? 0.78 : 0.48,
        ]}
      />

      <mesh ref={sunMeshRef} position={sunPos.toArray()}>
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
    const segs = 112;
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

// white snow on top, blue glacial ice on the sides and in the hollows
function paintIce(g, snowLine = 0.1) {
  const pos = g.attributes.position, nor = g.attributes.normal, colors = [];
  const ice = new THREE.Color("#5f9fbd"), snow = new THREE.Color("#ffffff"), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const streak = fbm2(x * 3.0 + z, y * 9.0, 4);
    const t = THREE.MathUtils.clamp((y - snowLine) * 2.5 + nor.getY(i) * 0.6 + (streak - 0.5) * 1.6, 0, 1);
    c.lerpColors(ice, snow, t).multiplyScalar(0.88 + streak * 0.24);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

function createSeaIceFloeGeo(seed = 1.0) {
  const g = new THREE.CylinderGeometry(1.0, 1.07, 0.26, 40, 3);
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
  return paintIce(g);
}

function createGlacialIcebergGeo(seed = 1.0) {
  const g = new THREE.IcosahedronGeometry(1.0, 9);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge = ridge2(x * 1.7 + seed, z * 1.7 - seed);
    const crag = fbm2(x * 2.8 + y * 1.5, z * 2.8, 3);
    const yClamp = y > 0.3 ? 0.3 + (y - 0.3) * 0.45 : y;
    const scale = 0.64 + ridge * 0.58 + crag * 0.26 + (fbm2(x * 7 + y * 6, z * 7 - y * 5, 3) - 0.5) * 0.14;
    pos.setXYZ(i, x * scale, yClamp * (0.85 + ridge * 0.55), z * scale);
  }
  g.computeVertexNormals();
  return paintIce(g, -0.05);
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
    return paintIce(g, 0.6);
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
        segments={72}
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
          color="#4f93a3"
          emissive="#0e7490"
          emissiveIntensity={0.06}
          transparent
          opacity={0.38}
          roughness={0.3}
        />
      </instancedMesh>

      {/* Surface jagged snow-white ice floes */}
      <instancedMesh ref={floesRef} args={floeArgs} frustumCulled={false} receiveShadow castShadow>
        <meshStandardMaterial vertexColors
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
            <meshPhysicalMaterial vertexColors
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
          <meshPhysicalMaterial vertexColors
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
  const count = 240;
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uVx: { value: 1.5 },
      uVy: { value: -0.4 },
      uMinY: { value: 0.1 },
      uHeight: { value: 14.0 },
      uColor: { value: new THREE.Color("#cbd5e1") },
    }),
    []
  );

  useEffect(() => {
    uniforms.uVx.value = isUnderwater ? 0.45 : 1.4 + windIntensity * 6.5;
    uniforms.uVy.value = isUnderwater ? 0.55 : -(0.35 + windIntensity * 0.75);
    uniforms.uMinY.value = isUnderwater ? -5.0 : 0.1;
    uniforms.uHeight.value = isUnderwater ? 4.75 : 13.9;
    uniforms.uColor.value.set(
      isUnderwater
        ? "#bae6fd"
        : regionId === "amazon"
          ? "#fde68a"
          : iceCover > 0.35
            ? "#f0f9ff"
            : "#cbd5e1"
    );
  }, [uniforms, isUnderwater, windIntensity, regionId, iceCover]);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (hash2(i * 1.1, 2.2) - 0.5) * 44;
      arr[i * 3 + 1] = isUnderwater ? -5 + hash2(3.3, i * 1.7) * 4.7 : 0.1 + hash2(3.3, i * 1.7) * 13.9;
      arr[i * 3 + 2] = (hash2(i * 2.9, 5.5) - 0.5) * 44;
    }
    return arr;
  }, [isUnderwater]);

  useFrame((_, delta) => {
    if (!isPaused) uniforms.uTime.value += delta;
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <shaderMaterial
        uniforms={uniforms}
        transparent
        depthWrite={false}
        vertexShader={`
          uniform float uTime, uVx, uVy, uMinY, uHeight;
          void main() {
            vec3 p = position;
            p.x = mod(p.x + uTime * uVx + 22.0, 44.0) - 22.0;
            p.y = mod(p.y - uMinY + uTime * uVy, uHeight) + uMinY;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(24.0 / -mv.z, 1.5, 4.5);
            gl_Position = projectionMatrix * mv;
          }
        `}
        fragmentShader={`
          uniform vec3 uColor;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            gl_FragColor = vec4(uColor, smoothstep(0.5, 0.15, d) * 0.42);
          }
        `}
      />
    </points>
  );
}

function InWorldAnnotations({ regionData, vis, planetState, isUnderwater = false }) {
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
      pos: isUnderwater ? [-12, -2.2, -10] : [-6, 1.1, -9],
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

      <Html position={isUnderwater ? [-4.5, -3.2, -12] : [-10, 5.2, -16]} center distanceFactor={26} zIndexRange={[2, 0]}>
        <div className="cosmix-surface-tag">
          <div className="cosmix-surface-tag-title">{regionData.name} Temp (1D Model)</div>
          <div className="cosmix-surface-tag-body">
            {tempM
              ? `${tempM.simulated_value.toFixed(1)} °C (${tempM.delta_value >= 0 ? "+" : ""}${tempM.delta_value.toFixed(1)} °C)`
              : "Baseline"}
          </div>
        </div>
      </Html>

      <Html position={isUnderwater ? [-8, 1.2, -18] : [6, 8.5, -24]} center distanceFactor={28} zIndexRange={[2, 0]}>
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
