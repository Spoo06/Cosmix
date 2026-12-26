import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RealisticWater } from "./RealisticWater";
import { loadRegionDem } from "../textures/regionDemLoader";

export function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x, z, octaves = 5) {
  let v = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, z * freq);
    freq *= 2.07;
    amp *= 0.5;
  }
  return v;
}

export function ridge2(x, z) {
  return 1.0 - Math.abs(fbm2(x, z, 4) * 2.0 - 1.0);
}

export function ridgeMultifractal(x, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2(x * freq, z * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = THREE.MathUtils.clamp(n * 1.8, 0.15, 1.0);
    sum += n * amp;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum;
}

function createOrganicDisplacedGeo(radius, detail, noiseScale, amp, seedOffset = 0) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm2(x * noiseScale + seedOffset, z * noiseScale - seedOffset, 4);
    const ridge = ridge2(y * noiseScale + x * 0.7, z * noiseScale - y * 0.6);
    const scale = 1.0 + (n - 0.5) * amp + (ridge - 0.5) * amp * 0.45;
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved Coconut Palm geometry (merged trunk segments + radiating fronds)
 * for single-draw-call instancing along the Indian Ocean beach.
 */
function createPalmTreeGeos() {
  // Curved segmented trunk
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.22, 1.6, 0.08),
    new THREE.Vector3(0.55, 3.2, 0.18),
    new THREE.Vector3(0.95, 4.6, 0.25),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.13, 7, false);

  // Merge 9 arched palm fronds radiating from crown top (0.95, 4.6, 0.25)
  const positions = [];
  const normals = [];
  const indices = [];
  let vertOffset = 0;
  const frondCount = 9;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18;
    const droop = f % 2 === 0 ? 0.32 : 0.15;
    const len = 2.1 + (f % 3) * 0.25;
    const wid = 0.42;
    const segs = 5;

    const dirX = Math.cos(yaw);
    const dirZ = Math.sin(yaw);
    const sideX = -dirZ;
    const sideZ = dirX;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const archY = Math.sin(t * Math.PI * 0.78) * 0.65 - t * t * (0.85 + droop);
      const cx = 0.95 + dirX * t * len;
      const cy = 4.6 + archY;
      const cz = 0.25 + dirZ * t * len;
      const w = Math.sin(Math.pow(t, 0.65) * Math.PI) * wid + (1 - t) * 0.06;

      positions.push(cx - sideX * w, cy - 0.06 * w, cz - sideZ * w);
      positions.push(cx, cy + 0.06, cz);
      positions.push(cx + sideX * w, cy - 0.06 * w, cz + sideZ * w);

      for (let k = 0; k < 3; k++) normals.push(0, 1, 0);
    }

    for (let s = 0; s < segs; s++) {
      const r0 = vertOffset + s * 3;
      const r1 = vertOffset + (s + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
    vertOffset += (segs + 1) * 3;
  }

  const frondGeo = new THREE.BufferGeometry();
  frondGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  frondGeo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  frondGeo.setIndex(indices);
  frondGeo.computeVertexNormals();
  return { trunkGeo, frondGeo };
}

/**
 * 1. HIMALAYAS (Reference: Gokyo Lakes & Khumbu Glacier vista)
 * Uses real Mt. Everest/Khumbu Terrarium DEM (4,337–8,741 m) blended with
 * sculpted valley glacier, sunlit rocky moraine ridge, and vivid turquoise glacial lakes.
 */
export function HimalayasBiome({ vis, isPaused, surfaceTextures }) {
  const [dem, setDem] = useState(null);
  const mistRef = useRef(null);

  useEffect(() => {
    let active = true;
    loadRegionDem("himalayas")
      .then((d) => {
        if (active) setDem(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const { geo, lakeLevel } = useMemo(() => {
    const size = 185;
    const segs = 192;
    const g = new THREE.PlaneGeometry(size, size, segs, segs);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;

    // Two connected turquoise Gokyo-style lakes sitting along x ~ +5..+22, z ~ -25..+8
    const lakeDist = (x, z) => {
      const d1 = Math.hypot((x - 7.5) / 11.5, (z - 2.0) / 10.5);
      const d2 = Math.hypot((x - 13.0) / 8.5, (z + 18.0) / 9.5);
      return Math.min(d1, d2);
    };

    const lakeY = 1.6;
    const glacierEdgeX = (z) => -8.0 + Math.sin(z * 0.045) * 3.2;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const u = (x + size * 0.5) / size;
      const v = (z + size * 0.5) / size;

      // Real Everest/Khumbu elevation normalized gently for valley relief
      let demBoost = 0;
      if (dem) {
        const raw = dem.sample(u, v);
        const normH = (raw - dem.minElev) / Math.max(1, dem.maxElev - dem.minElev);
        demBoost = normH * 14.5;
      }

      // Towering distant skyline massif + right-side high rocky wall
      const backWall = z < -18 ? Math.pow(THREE.MathUtils.clamp((-z - 18) / 62, 0, 1), 1.32) * 28.0 : 0;
      const rightRidge = x > 22 ? Math.pow(THREE.MathUtils.clamp((x - 22) / 55, 0, 1), 1.25) * 19.0 : 0;
      const leftWall = x < -34 ? Math.pow(THREE.MathUtils.clamp((-x - 34) / 50, 0, 1), 1.3) * 21.0 : 0;

      // Domain-warped sharp Himalayan peaks
      const wx = x + (fbm2(x * 0.024, z * 0.024, 3) - 0.5) * 13.0;
      const wz = z + (fbm2(x * 0.024 + 5.2, z * 0.024 - 3.1, 3) - 0.5) * 13.0;
      const peaks = ridgeMultifractal(wx * 0.032 + 2.1, wz * 0.032 - 1.4, 5) * 22.0;

      // Central Khumbu glacier trough on the left (x in [-30, glacierEdge])
      const gx = glacierEdgeX(z);
      const inGlacierValley = Math.exp(-Math.pow((x - (gx - 13.0)) / 14.0, 2)) * THREE.MathUtils.clamp((z + 42) / 30, 0, 1);
      const moraineRidge = Math.exp(-Math.pow((x - gx) / 3.8, 2)) * (z > -34 && z < 20 ? 3.8 : 0.8);

      let y = (backWall + rightRidge + leftWall) * 0.82 + peaks * (0.28 + 0.72 * THREE.MathUtils.clamp((-z + 8) / 65, 0, 1)) + demBoost * 0.55;
      y = y * (1.0 - inGlacierValley * 0.74) + moraineRidge;

      // Rough hummocky crevasses inside glacier floor
      if (inGlacierValley > 0.35) {
        const seracs = ridge2(x * 0.24, z * 0.24) * 1.45 * vis.ice_cover_fraction;
        y = lakeY + 0.55 + seracs * inGlacierValley;
      }

      // Carve turquoise lake basins cleanly below lakeY
      const ld = lakeDist(x, z);
      if (ld < 1.18) {
        const basin = Math.cos(Math.min(1, ld / 1.18) * Math.PI * 0.5);
        y = THREE.MathUtils.lerp(y, lakeY - 2.6, Math.pow(basin, 0.75));
      }

      // Foreground lookout ridge (z > 9) rises cleanly above lake level so water stays nestled inside valley
      if (z > 9) {
        y = Math.max(y, lakeY + 1.4 + (z - 9) * 0.25 + (fbm2(x * 0.16, z * 0.16, 3) - 0.5) * 1.1);
      }

      pos.setY(i, y);
    }

    g.computeVertexNormals();
    const norm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const warmMoraine = new THREE.Color("#6b4c35");
    const darkGranite = new THREE.Color("#1d212b");
    const scree = new THREE.Color("#876b50");
    const glacierIce = new THREE.Color("#93c5fd");
    const glacierDebris = new THREE.Color("#526071");
    const snow = new THREE.Color("#f6f9fe");
    const lakeBed = new THREE.Color("#0d9488");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i);

      const slopeFactor = THREE.MathUtils.smoothstep(ny, 0.52, 0.84);
      const snowLine = 8.4 + vis.melt_water_intensity * 9.5 - vis.ice_cover_fraction * 2.6;
      const altSnow = THREE.MathUtils.clamp((y - snowLine) / 3.2, 0, 1);
      const snowBlend = THREE.MathUtils.clamp(altSnow * (0.14 + 0.86 * slopeFactor), 0, 1);

      const gx = glacierEdgeX(z);
      const inGlacier = x < gx - 2.2 && x > gx - 28.0 && y < lakeY + 3.2 && z > -42 && z < 16;

      c.copy(warmMoraine).lerp(scree, fbm2(x * 0.15, z * 0.15, 3));
      c.lerp(darkGranite, THREE.MathUtils.clamp((0.70 - ny) * 1.6 + (y - 5.0) / 14.0, 0, 0.85));

      if (inGlacier) {
        const icePatch = ridge2(x * 0.24, z * 0.24);
        c.copy(glacierDebris).lerp(glacierIce, THREE.MathUtils.clamp(icePatch * 1.2 * vis.ice_cover_fraction, 0.1, 0.95));
        if (icePatch > 0.65 && vis.ice_cover_fraction > 0.3) {
          c.lerp(snow, 0.65 * vis.ice_cover_fraction);
        }
      }

      if (y < lakeY + 0.25) {
        c.lerp(lakeBed, THREE.MathUtils.clamp((lakeY + 0.25 - y) / 1.5, 0, 1));
      }

      c.lerp(snow, snowBlend);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return { geo: g, lakeLevel: lakeY };
  }, [dem, vis.ice_cover_fraction, vis.melt_water_intensity]);

  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  useFrame(({ clock }) => {
    if (isPaused || !mistRef.current) return;
    mistRef.current.position.x = Math.sin(clock.getElapsedTime() * 0.06) * 5;
  });

  return (
    <group>
      <mesh geometry={geo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          roughnessMap={surfaceTextures.rockRoughness}
          roughness={0.86 - vis.ice_cover_fraction * 0.12}
          metalness={0.03}
        />
      </mesh>

      {/* Vivid turquoise Gokyo glacial lakes nestled cleanly inside the valley */}
      <group position={[10, 0, -8]}>
        <RealisticWater
          waterNormal={surfaceTextures.waterNormal}
          size={46}
          segments={40}
          baseY={lakeLevel}
          color="#06b6d4"
          opacity={0.94}
          roughness={0.08}
          swellScale={vis.tidal_swell_scale * 0.15}
          windIntensity={vis.wind_intensity * 0.4}
          flowSpeed={0.35}
          isPaused={isPaused}
        />
      </group>

      {/* High-altitude valley haze band pushed deep behind distant massif */}
      <mesh ref={mistRef} position={[0, 7.5, -62]}>
        <planeGeometry args={[170, 22]} />
        <meshBasicMaterial
          color="#93c5fd"
          transparent
          opacity={0.07 + vis.cloud_density * 0.06}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * 2. AMAZON RAINFOREST (Reference: Golden Sunset Meandering River & Vast Canopy)
 * Continuous horizon-to-horizon rainforest canopy (1,450+ multi-shade instanced crowns
 * + 420 emergent giants) parting around a mirror-reflective meandering river.
 */
export function AmazonBiome({ vis, isPaused, surfaceTextures }) {
  const [dem, setDem] = useState(null);
  const trunksRef = useRef(null);
  const canopyRef = useRef(null);
  const emergentRef = useRef(null);

  useEffect(() => {
    let active = true;
    loadRegionDem("amazon")
      .then((d) => {
        if (active) setDem(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const riverCenterX = (z) => Math.sin(z * 0.055) * 12.5 + Math.cos(z * 0.025) * 4.5;
  const riverHalfWidth = (z) => 7.2 + Math.sin(z * 0.09) * 1.1;

  const evalAmazonGround = useMemo(() => {
    const size = 180;
    return (x, z) => {
      const u = THREE.MathUtils.clamp((x + size * 0.5) / size, 0, 1);
      const v = THREE.MathUtils.clamp((z + size * 0.5) / size, 0, 1);
      let demElev = 0;
      if (dem) {
        const raw = dem.sample(u, v);
        demElev = ((raw - dem.minElev) / Math.max(1, dem.maxElev - dem.minElev)) * 2.4;
      }
      const rc = riverCenterX(z);
      const rw = riverHalfWidth(z);
      const dist = Math.abs(x - rc);
      const riverCut = Math.exp(-Math.pow(dist / rw, 2.2)) * 4.5;
      const hills = fbm2(x * 0.045 + 4.1, z * 0.045, 4) * 3.8 + demElev;
      return hills - riverCut - 0.15;
    };
  }, [dem]);

  const terrainGeo = useMemo(() => {
    const size = 180;
    const g = new THREE.PlaneGeometry(size, size, 128, 128);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const bankMud = new THREE.Color("#262218");
    const lushFloor = new THREE.Color("#163d1b");
    const dryFloor = new THREE.Color("#6b5932");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = evalAmazonGround(x, z);
      pos.setY(i, y);

      c.copy(bankMud).lerp(lushFloor, THREE.MathUtils.clamp((y - 0.05) / 1.4, 0, 1));
      c.lerp(dryFloor, 1.0 - (vis.vegetation_health ?? 0.85));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [evalAmazonGround, vis.vegetation_health]);

  // Dense organic foliage crown geometry (displaced icosahedron for leafy canopy volume)
  const canopyGeo = useMemo(() => createOrganicDisplacedGeo(1.0, 2, 2.4, 0.45, 7.2), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.44, 1.0, 7), []);

  const { mainTrees, emergentTrees } = useMemo(() => {
    const main = [];
    const emergent = [];
    const count = 2250;

    for (let i = 0; i < count; i++) {
      const x = (hash2(i * 1.37, 4.71) - 0.5) * 168;
      const z = -86 + Math.pow(hash2(7.13, i * 1.91), 0.88) * 118;
      const rc = riverCenterX(z);
      const rw = riverHalfWidth(z);
      if (Math.abs(x - rc) < rw + 0.35) continue;

      const groundY = evalAmazonGround(x, z);
      if (groundY < -0.25) continue;
      const h = 1.8 + hash2(i, 9.2) * 2.1;
      const r = 2.3 + hash2(3.4, i) * 2.2;
      const entry = {
        x,
        y: groundY,
        z,
        h,
        r,
        rotY: hash2(i, 1.1) * Math.PI * 2,
        tone: hash2(2.7, i),
      };
      main.push(entry);

      if (i % 4 === 0) {
        emergent.push({
          ...entry,
          h: h + 1.3 + hash2(i, 3.8) * 1.5,
          r: r * (0.85 + hash2(5.1, i) * 0.35),
        });
      }
    }
    return { mainTrees: main, emergentTrees: emergent };
  }, [evalAmazonGround]);

  const trunkArgs = useMemo(() => [trunkGeo, null, 360], [trunkGeo]);
  const canopyArgs = useMemo(() => [canopyGeo, null, Math.max(1, mainTrees.length)], [canopyGeo, mainTrees.length]);
  const emergentArgs = useMemo(() => [canopyGeo, null, Math.max(1, emergentTrees.length)], [canopyGeo, emergentTrees.length]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const canopyPalette = useMemo(
    () => [
      new THREE.Color("#215226"),
      new THREE.Color("#2f6e31"),
      new THREE.Color("#3c7f3a"),
      new THREE.Color("#1a421e"),
      new THREE.Color("#529642"),
      new THREE.Color("#28612b"),
    ],
    []
  );
  const stressedCol = useMemo(() => new THREE.Color("#b08c45"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const health = vis.vegetation_health ?? 0.85;
    if (trunksRef.current) {
      trunksRef.current.count = Math.min(360, mainTrees.length);
      for (let i = 0; i < trunksRef.current.count; i++) {
        const t = mainTrees[i];
        dummy.position.set(t.x, t.y + t.h * 0.5, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(1, t.h, 1);
        dummy.updateMatrix();
        trunksRef.current.setMatrixAt(i, dummy.matrix);
      }
      trunksRef.current.instanceMatrix.needsUpdate = true;
    }

    const populateCrowns = (mesh, list, yBoost = 0) => {
      if (!mesh) return;
      mesh.count = list.length;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const scale = (0.76 + 0.34 * health) * t.r;
        dummy.position.set(t.x, t.y + t.h + yBoost, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(scale, scale * 0.68, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        const base = canopyPalette[Math.floor(t.tone * canopyPalette.length) % canopyPalette.length];
        tmpColor.copy(stressedCol).lerp(base, health);
        mesh.setColorAt(i, tmpColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    populateCrowns(canopyRef.current, mainTrees, 0);
    populateCrowns(emergentRef.current, emergentTrees, 0.75);
  }, [mainTrees, emergentTrees, vis.vegetation_health, dummy, canopyPalette, stressedCol, tmpColor]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      canopyGeo.dispose();
      trunkGeo.dispose();
    };
  }, [terrainGeo, canopyGeo, trunkGeo]);

  return (
    <group>
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.grassAlbedo}
          vertexColors
          roughness={0.94}
        />
      </mesh>

      {/* Mirror-reflective winding Amazon River catching golden sunset sky */}
      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={180}
        segments={72}
        baseY={-0.35}
        color="#36271a"
        opacity={0.95}
        roughness={0.03}
        reflectivity={1.0}
        swellScale={vis.tidal_swell_scale * 0.2}
        windIntensity={vis.wind_intensity * 0.4}
        flowSpeed={0.6}
        isPaused={isPaused}
      />

      <instancedMesh ref={trunksRef} args={trunkArgs} frustumCulled={false}>
        <meshStandardMaterial
          map={surfaceTextures.barkAlbedo}
          normalMap={surfaceTextures.barkNormal}
          roughness={0.94}
        />
      </instancedMesh>

      <instancedMesh ref={canopyRef} args={canopyArgs} frustumCulled={false} receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.grassAlbedo}
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.32, 0.32)}
          roughness={0.82}
          metalness={0.02}
        />
      </instancedMesh>

      <instancedMesh ref={emergentRef} args={emergentArgs} frustumCulled={false} receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.grassAlbedo}
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.32, 0.32)}
          roughness={0.8}
          metalness={0.02}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * 3. INDIAN OCEAN (Reference: Shallow Turquoise Lagoon, White Sand Beach, Palms & Distant Peaks)
 * Supports both tropical beach/lagoon surface view and Underwater Reef exploration.
 */
export function IndianOceanBiome({ vis, isPaused, surfaceTextures }) {
  const [dem, setDem] = useState(null);
  const coralRef = useRef(null);
  const tableCoralRef = useRef(null);
  const fishRef = useRef(null);
  const palmTrunkRef = useRef(null);
  const palmFrondRef = useRef(null);
  const bushRef = useRef(null);
  const causticUniform = useMemo(() => ({ uTime: { value: 0 } }), []);

  useEffect(() => {
    let active = true;
    loadRegionDem("indian_ocean")
      .then((d) => {
        if (active) setDem(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const seabedGeo = useMemo(() => {
    const size = 180;
    const geo = new THREE.PlaneGeometry(size, size, 192, 192);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const whiteSand = new THREE.Color("#decda8");
    const lagoonTurquoise = new THREE.Color("#4cd8cc");
    const seagrassPatch = new THREE.Color("#14595c");
    const deepAzure = new THREE.Color("#074d7a");
    const lushCoast = new THREE.Color("#295c30");
    const volcanicPeak = new THREE.Color("#496875");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // Sweeping curving coastline: beach & palms on right (+X), shallow turquoise lagoon (-X),
      // and distant hazy volcanic island peaks across the far bay (z < -50)
      const shorelineX = 5.5 + Math.sin(z * 0.055) * 4.8 + Math.cos(z * 0.028) * 2.5;
      const distFromShore = x - shorelineX;

      let y;
      if (distFromShore >= 0) {
        const gentle = Math.min(2.6, distFromShore * 0.12);
        const berm = distFromShore > 8 ? (distFromShore - 8) * 0.055 : 0;
        y = gentle + berm + (fbm2(x * 0.1, z * 0.1, 3) - 0.5) * 0.25;
      } else {
        const d = -distFromShore;
        const shallowShelf = -Math.pow(d / 34, 1.35) * 5.8;
        const reefMound = Math.exp(-(((x + 8) * (x + 8)) / 240 + ((z + 8) * (z + 8)) / 220)) * 2.0;
        const ripple = Math.sin(x * 1.1 + fbm2(x * 0.25, z * 0.25, 2) * 2.0) * 0.05;
        y = Math.max(-7.5, shallowShelf + reefMound + ripple);
      }

      // Smooth distant volcanic island massif across the far horizon (matching Photo 4)
      if (z < -50 && x > -24) {
        const fade = THREE.MathUtils.clamp((-z - 50) / 14, 0, 1);
        const islandProfile = fade * Math.exp(-Math.pow((z + 72) / 15, 2)) * ridgeMultifractal(x * 0.032 + 1.2, z * 0.035, 4);
        y = Math.max(y, islandProfile * 15.0 - 1.2);
      }

      pos.setY(i, y);

      if (z < -48 && y > -0.2) {
        const islandT = THREE.MathUtils.clamp((y + 0.2) / 7.5, 0, 1);
        c.copy(whiteSand).lerp(lushCoast, THREE.MathUtils.clamp(y / 1.4, 0, 1));
        c.lerp(volcanicPeak, islandT * 0.72);
      } else if (y >= 0.04) {
        c.copy(whiteSand);
        if (distFromShore > 10.5) {
          c.lerp(lushCoast, THREE.MathUtils.clamp((distFromShore - 10.5) / 5.5, 0, 0.9));
        }
      } else {
        // Shallow lagoon turquoise gradient + submerged seagrass/reef patches visible from beach
        const depthT = THREE.MathUtils.clamp(-y / 5.5, 0, 1);
        const patch = fbm2(x * 0.14 + 3.1, z * 0.14 - 1.8, 4);
        c.copy(whiteSand).lerp(lagoonTurquoise, THREE.MathUtils.clamp(depthT * 2.4, 0, 1));
        if (patch > 0.48 && depthT > 0.06) {
          c.lerp(seagrassPatch, Math.min(0.85, (patch - 0.48) * 2.1));
        }
        c.lerp(deepAzure, Math.pow(depthT, 1.35) * 0.85);
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [dem]);

  const seabedMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: surfaceTextures.sandNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.9,
      metalness: 0.01,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = causticUniform.uTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vReefWorldPos;")
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvReefWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uTime;
           varying vec3 vReefWorldPos;
           float causticPattern(vec2 p, float t) {
             vec2 i = p;
             float c = 1.0;
             float inten = 0.05;
             for (int n = 0; n < 3; n++) {
               float tn = t * (1.0 - (3.5 / float(n + 1)));
               i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
               c += 1.0 / length(vec2(p.x / (sin(i.x + tn) / inten), p.y / (cos(i.y + tn) / inten)));
             }
             c /= 3.0;
             c = 1.17 - pow(c, 1.4);
             return pow(abs(c), 7.0);
           }`
        )
        .replace(
          "#include <dithering_fragment>",
          `if (vReefWorldPos.y < -0.05) {
             float depthFade = clamp(1.0 + vReefWorldPos.y / 9.5, 0.0, 1.0);
             float caustics = causticPattern(vReefWorldPos.xz * 0.24, uTime * 0.55) * depthFade;
             gl_FragColor.rgb += vec3(0.32, 0.65, 0.78) * caustics * 0.52;
           }
           #include <dithering_fragment>`
        );
    };
    mat.customProgramCacheKey = () => "cosmix-seabed-caustics-v2";
    return mat;
  }, [surfaceTextures.sandNormal, causticUniform]);

  const { trunkGeo: palmTrunkGeo, frondGeo: palmFrondGeo } = useMemo(() => createPalmTreeGeos(), []);
  const bushGeo = useMemo(() => createOrganicDisplacedGeo(0.78, 2, 2.5, 0.42, 2.2), []);
  const moundCoralGeo = useMemo(() => createOrganicDisplacedGeo(0.75, 2, 2.2, 0.42, 3.1), []);
  const tableCoralGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(1.05, 0.28, 0.42, 16, 3);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = fbm2(x * 2.5 + 1.4, z * 2.5 - 0.8, 3);
      pos.setXYZ(i, x * (0.85 + n * 0.35), y + (n - 0.5) * 0.14, z * (0.85 + n * 0.35));
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const fishGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.08, 0.34, 8);
    g.rotateX(Math.PI / 2);
    g.scale(0.55, 1.0, 1.0);
    return g;
  }, []);

  // Coastal palms + lush bushes along the curving sandy shoreline
  const { palms, bushes } = useMemo(() => {
    const pList = [];
    const bList = [];
    for (let i = 0; i < 95; i++) {
      const z = -42 + hash2(i, 6.2) * 62;
      const shorelineX = 5.5 + Math.sin(z * 0.055) * 4.8 + Math.cos(z * 0.028) * 2.5;
      const offset = 10.5 + hash2(4.1, i) * 24.0;
      const x = shorelineX + offset;
      const y = Math.min(2.8, offset * 0.14) + (offset > 8 ? (offset - 8) * 0.06 : 0);
      pList.push({
        x,
        y,
        z,
        scale: 0.72 + hash2(i, 1.9) * 0.52,
        rotY: hash2(2.4, i) * Math.PI * 2,
      });
    }
    for (let i = 0; i < 160; i++) {
      const z = -44 + hash2(i, 9.1) * 64;
      const shorelineX = 5.5 + Math.sin(z * 0.055) * 4.8 + Math.cos(z * 0.028) * 2.5;
      const offset = 12.0 + hash2(7.3, i) * 32.0;
      const x = shorelineX + offset;
      const y = Math.min(2.8, offset * 0.14) + (offset > 8 ? (offset - 8) * 0.06 : 0);
      bList.push({
        x,
        y: y + 0.65,
        z,
        scale: 1.1 + hash2(i, 2.8) * 1.6,
        rotY: hash2(i, 4.4) * Math.PI * 2,
      });
    }
    return { palms: pList, bushes: bList };
  }, []);

  const coralData = useMemo(() => {
    const moundItems = [];
    const tableItems = [];
    const vibrant = [
      new THREE.Color("#e86f8c"),
      new THREE.Color("#e68a4d"),
      new THREE.Color("#29a89a"),
      new THREE.Color("#8b74c7"),
      new THREE.Color("#d9a84e"),
    ];
    for (let i = 0; i < 110; i++) {
      const ang = hash2(i, 1.7) * Math.PI * 2;
      const dist = 1.6 + hash2(2.3, i) * 14;
      const x = -8.0 + Math.cos(ang) * dist;
      const z = -8.0 + Math.sin(ang) * dist * 0.85;
      const reefY = -3.4 + (fbm2(x * 0.12, z * 0.12, 3) - 0.5) * 0.9;
      const scale = 0.25 + hash2(i, 9.4) * 0.55;
      const item = {
        pos: [x, reefY + scale * 0.22, z],
        scale: [scale, scale * (0.72 + hash2(i, 4.1) * 0.8), scale],
        rot: [(hash2(i, 3.1) - 0.5) * 0.3, hash2(5.2, i) * Math.PI * 2, 0],
        baseColor: vibrant[i % vibrant.length],
      };
      if (i % 3 === 0) tableItems.push(item);
      else moundItems.push(item);
    }
    return { moundItems, tableItems };
  }, []);

  const fishSchool = useMemo(() => {
    const list = [];
    for (let i = 0; i < 42; i++) {
      list.push({
        radius: 3.0 + hash2(i, 4.2) * 8.5,
        speed: 0.28 + hash2(2.1, i) * 0.35,
        phase: hash2(i, 8.8) * Math.PI * 2,
        y: -2.2 + hash2(i, 3.3) * 1.6,
      });
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const bleached = useMemo(() => new THREE.Color("#e5e7eb"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const vit = vis.coral_vitality ?? 0.9;
    const veg = vis.vegetation_health ?? 0.85;

    if (palmTrunkRef.current && palmFrondRef.current) {
      palmTrunkRef.current.count = palms.length;
      palmFrondRef.current.count = palms.length;
      for (let i = 0; i < palms.length; i++) {
        const p = palms[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        palmTrunkRef.current.setMatrixAt(i, dummy.matrix);
        palmFrondRef.current.setMatrixAt(i, dummy.matrix);
      }
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmFrondRef.current.instanceMatrix.needsUpdate = true;
    }

    if (bushRef.current) {
      bushRef.current.count = bushes.length;
      const lushBush = new THREE.Color("#4f8f3f");
      const altBush = new THREE.Color("#366b2d");
      const dryBush = new THREE.Color("#a88f4c");
      for (let i = 0; i < bushes.length; i++) {
        const b = bushes[i];
        dummy.position.set(b.x, b.y - 0.15, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.scale, b.scale * 0.78, b.scale);
        dummy.updateMatrix();
        bushRef.current.setMatrixAt(i, dummy.matrix);
        const shade = i % 2 === 0 ? lushBush : altBush;
        tmpColor.copy(dryBush).lerp(shade, veg);
        bushRef.current.setColorAt(i, tmpColor);
      }
      bushRef.current.instanceMatrix.needsUpdate = true;
      if (bushRef.current.instanceColor) bushRef.current.instanceColor.needsUpdate = true;
    }

    const applyCoral = (mesh, items) => {
      if (!mesh) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        dummy.position.set(...item.pos);
        dummy.rotation.set(...item.rot);
        dummy.scale.set(...item.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        tmpColor.copy(bleached).lerp(item.baseColor, vit);
        mesh.setColorAt(i, tmpColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    applyCoral(coralRef.current, coralData.moundItems);
    applyCoral(tableCoralRef.current, coralData.tableItems);
  }, [palms, bushes, coralData, vis.coral_vitality, vis.vegetation_health, dummy, bleached, tmpColor]);

  useEffect(() => {
    return () => {
      seabedGeo.dispose();
      seabedMaterial.dispose();
      palmTrunkGeo.dispose();
      palmFrondGeo.dispose();
      bushGeo.dispose();
      moundCoralGeo.dispose();
      tableCoralGeo.dispose();
      fishGeo.dispose();
    };
  }, [seabedGeo, seabedMaterial, palmTrunkGeo, palmFrondGeo, bushGeo, moundCoralGeo, tableCoralGeo, fishGeo]);

  useFrame(({ clock }) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    causticUniform.uTime.value = t;

    if (fishRef.current) {
      const vit = vis.coral_vitality ?? 0.9;
      const activeFish = Math.round(fishSchool.length * THREE.MathUtils.clamp(vit, 0.15, 1.0));
      fishRef.current.count = activeFish;
      for (let i = 0; i < activeFish; i++) {
        const f = fishSchool[i];
        const ang = t * f.speed + f.phase;
        const x = -8.0 + Math.cos(ang) * f.radius;
        const z = -8.0 + Math.sin(ang) * f.radius * 0.78;
        const y = f.y + Math.sin(t * 2.1 + f.phase) * 0.18;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, -ang, Math.sin(t * 9 + f.phase) * 0.08);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fishRef.current.setMatrixAt(i, dummy.matrix);
      }
      fishRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const palmTrunkArgs = useMemo(() => [palmTrunkGeo, null, palms.length], [palmTrunkGeo, palms.length]);
  const palmFrondArgs = useMemo(() => [palmFrondGeo, null, palms.length], [palmFrondGeo, palms.length]);
  const bushArgs = useMemo(() => [bushGeo, null, bushes.length], [bushGeo, bushes.length]);
  const coralArgs = useMemo(() => [moundCoralGeo, null, coralData.moundItems.length], [moundCoralGeo, coralData.moundItems.length]);
  const tableCoralArgs = useMemo(() => [tableCoralGeo, null, coralData.tableItems.length], [tableCoralGeo, coralData.tableItems.length]);
  const fishArgs = useMemo(() => [fishGeo, null, fishSchool.length], [fishGeo, fishSchool.length]);

  return (
    <group>
      <mesh geometry={seabedGeo} material={seabedMaterial} receiveShadow />

      {/* Coastal Coconut Palms & Tropical Foliage */}
      <instancedMesh ref={palmTrunkRef} args={palmTrunkArgs} frustumCulled={false} castShadow>
        <meshStandardMaterial map={surfaceTextures.barkAlbedo} roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={palmFrondRef} args={palmFrondArgs} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial
          color={vis.vegetation_health > 0.45 ? "#388034" : "#9e8541"}
          roughness={0.72}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
      <instancedMesh ref={bushRef} args={bushArgs} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial map={surfaceTextures.grassAlbedo} roughness={0.86} />
      </instancedMesh>

      {/* Underwater Coral Colonies & Schooling Fish */}
      <instancedMesh ref={coralRef} args={coralArgs} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial normalMap={surfaceTextures.rockNormal} roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={tableCoralRef} args={tableCoralArgs} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial normalMap={surfaceTextures.rockNormal} roughness={0.72} />
      </instancedMesh>
      <instancedMesh ref={fishRef} args={fishArgs} frustumCulled={false}>
        <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.25} />
      </instancedMesh>

      {/* Crystal-clear shallow turquoise lagoon water */}
      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={180}
        segments={88}
        baseY={0}
        color="#2cd4bf"
        opacity={0.38}
        roughness={0.05}
        swellScale={vis.tidal_swell_scale * 0.65}
        windIntensity={vis.wind_intensity * 0.7}
        doubleSide
        isPaused={isPaused}
      />
    </group>
  );
}

/**
 * 4. PACIFIC COAST (Reference: Big Sur Coastal Cliffs, Sandy Coves, Sea Arch & Breaking Surf)
 * Uses real Big Sur Terrarium DEM (-8–1,164 m) blended with crescent sandy coves,
 * sculpted golden-ochre coastal headlands, offshore rock arch/stacks, and white shoreline surf.
 */
export function PacificCoastBiome({ vis, isPaused, surfaceTextures }) {
  const [dem, setDem] = useState(null);
  const scrubRef = useRef(null);
  const surfUniform = useMemo(() => ({ uTime: { value: 0 }, uWaterLevel: { value: 0 } }), []);

  useEffect(() => {
    let active = true;
    loadRegionDem("pacific_coast")
      .then((d) => {
        if (active) setDem(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const baseLevel = (vis.sea_level_offset_m ?? 0.0) * 0.45;
  useEffect(() => {
    surfUniform.uWaterLevel.value = baseLevel;
  }, [baseLevel, surfUniform]);

  // Sweeping jagged shoreline contour (left = cliffs/coves, right = turquoise-to-deep ocean)
  const shorelineX = (z) => -2.5 + Math.sin(z * 0.085) * 5.0 + Math.cos(z * 0.04) * 2.6;

  const evalCoastHeight = useMemo(() => {
    const size = 180;
    return (x, z) => {
      const u = (x + size * 0.5) / size;
      const v = (z + size * 0.5) / size;
      let demBoost = 0;
      if (dem) {
        const raw = dem.sample(u, v);
        demBoost = ((raw - dem.minElev) / Math.max(1, dem.maxElev - dem.minElev)) * 4.5;
      }
      const sx = shorelineX(z);
      const inland = sx - x; // >0 is land, <0 is ocean
      if (inland < 0) {
        return Math.max(-7.5, inland * 0.22 + (fbm2(x * 0.1, z * 0.1, 3) - 0.5) * 0.35);
      }
      // Sandy crescent beach apron (0..7.2 units inland) -> rugged coastal cliffs
      const beach = Math.min(1.35, inland * 0.19);
      const cliffZone = Math.max(0, inland - 6.8);
      const headland = Math.pow(cliffZone / 28, 1.12) * 16.5;
      const ridge =
        ridgeMultifractal(x * 0.042 + 0.8, z * 0.042 - 1.1, 4) *
        Math.min(1.0, cliffZone / 8.0) *
        8.5;
      return beach + headland + ridge + demBoost * Math.min(1, cliffZone / 12);
    };
  }, [dem]);

  const coastGeo = useMemo(() => {
    const size = 180;
    const g = new THREE.PlaneGeometry(size, size, 176, 176);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, evalCoastHeight(x, z));
    }

    g.computeVertexNormals();
    const norm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const wetSand = new THREE.Color("#9e8b6e");
    const drySand = new THREE.Color("#e3d6ba");
    const ochreCliff = new THREE.Color("#9c784c");
    const slateRock = new THREE.Color("#494e56");
    const scrubGreen = new THREE.Color("#527038");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      c.copy(wetSand).lerp(drySand, THREE.MathUtils.clamp((y - 0.08) / 0.95, 0, 1));
      const cliffMix = THREE.MathUtils.clamp((y - 1.45) / 2.6 + (0.72 - ny) * 1.35, 0, 1);
      c.lerp(ochreCliff, cliffMix);
      c.lerp(slateRock, THREE.MathUtils.clamp((0.62 - ny) * 1.6, 0, 0.78));
      if (y > 2.2 && ny > 0.6) {
        c.lerp(scrubGreen, 0.85 * (vis.vegetation_health ?? 0.85));
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, [evalCoastHeight, vis.vegetation_health]);

  const coastMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: surfaceTextures.rockNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: surfaceTextures.rockRoughness,
      roughness: 0.88,
    });
    // Animated white breaking surf wash along the waterline on the beach
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = surfUniform.uTime;
      shader.uniforms.uWaterLevel = surfUniform.uWaterLevel;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vCoastWorldPos;")
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvCoastWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uTime;
           uniform float uWaterLevel;
           varying vec3 vCoastWorldPos;`
        )
        .replace(
          "#include <dithering_fragment>",
          `float distShore = vCoastWorldPos.y - uWaterLevel;
           if (distShore > -0.35 && distShore < 0.72) {
             float wave = sin(vCoastWorldPos.z * 0.25 + uTime * 1.65) * 0.14;
             float band = 1.0 - smoothstep(0.05, 0.42, abs(distShore - 0.16 - wave));
             float lacy = smoothstep(0.32, 0.75, sin(vCoastWorldPos.x * 2.1 + vCoastWorldPos.z * 1.7 + uTime * 1.2) * 0.5 + 0.5);
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.94, 0.97, 0.99), band * lacy * 0.78);
           }
           #include <dithering_fragment>`
        );
    };
    mat.customProgramCacheKey = () => "cosmix-pacific-surf-v1";
    return mat;
  }, [surfaceTextures.rockNormal, surfaceTextures.rockRoughness, surfUniform]);

  // Offshore rock sea-arch & eroded sea stacks (matching Photo 5 centerpiece)
  const archGeo = useMemo(() => {
    const g = new THREE.TorusGeometry(2.6, 0.92, 12, 24, Math.PI);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const crag = 0.8 + ridge2(x * 0.7 + y * 0.5, z * 0.7) * 0.55;
      pos.setXYZ(i, x * crag, y * (0.9 + crag * 0.22), z * crag * 1.35);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const seaStackGeo = useMemo(() => createOrganicDisplacedGeo(1.3, 2, 1.4, 0.55, 5.4), []);
  const scrubGeo = useMemo(() => createOrganicDisplacedGeo(0.28, 2, 3.2, 0.42, 9.1), []);

  const scrubTransforms = useMemo(() => {
    const list = [];
    for (let i = 0; i < 420; i++) {
      const z = -48 + hash2(i, 3.1) * 62;
      const sx = shorelineX(z);
      const inland = 7.5 + hash2(4.8, i) * 32.0;
      const x = sx - inland;
      const y = evalCoastHeight(x, z);
      if (y < 1.9) continue;
      list.push({ x, y: y - 0.14, z, scale: 0.42 + hash2(i, 7.2) * 0.65, rot: hash2(2.1, i) * Math.PI });
    }
    return list;
  }, [evalCoastHeight]);

  const scrubArgs = useMemo(() => [scrubGeo, null, Math.max(1, scrubTransforms.length)], [scrubGeo, scrubTransforms.length]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!scrubRef.current) return;
    scrubRef.current.count = scrubTransforms.length;
    for (let i = 0; i < scrubTransforms.length; i++) {
      const s = scrubTransforms[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.scale * 1.15, s.scale * 0.6, s.scale);
      dummy.updateMatrix();
      scrubRef.current.setMatrixAt(i, dummy.matrix);
    }
    scrubRef.current.instanceMatrix.needsUpdate = true;
  }, [scrubTransforms, dummy]);

  useEffect(() => {
    return () => {
      coastGeo.dispose();
      coastMaterial.dispose();
      archGeo.dispose();
      seaStackGeo.dispose();
      scrubGeo.dispose();
    };
  }, [coastGeo, coastMaterial, archGeo, seaStackGeo, scrubGeo]);

  useFrame(({ clock }) => {
    if (!isPaused) surfUniform.uTime.value = clock.getElapsedTime();
  });

  return (
    <group>
      <mesh geometry={coastGeo} material={coastMaterial} receiveShadow castShadow />

      <instancedMesh ref={scrubRef} args={scrubArgs} frustumCulled={false} receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.grassAlbedo}
          color={vis.vegetation_health > 0.45 ? "#637538" : "#9c8549"}
          roughness={0.92}
        />
      </instancedMesh>

      {/* Iconic offshore sea arch & rugged sea stacks */}
      <mesh geometry={archGeo} position={[1.5, baseLevel - 0.1, -12.0]} rotation={[0, 0.42, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color="#5c4e41"
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(1.2, 1.2)}
          roughness={0.9}
        />
      </mesh>
      {[
        { pos: [6.2, baseLevel + 0.5, -20.0], scale: [1.7, 1.9, 1.5], rotY: 0.9 },
        { pos: [3.2, baseLevel + 0.2, -6.5], scale: [0.95, 0.75, 0.85], rotY: 2.1 },
      ].map((s, idx) => (
        <mesh key={idx} geometry={seaStackGeo} position={s.pos} scale={s.scale} rotation={[0, s.rotY, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            color="#4a4846"
            normalMap={surfaceTextures.rockNormal}
            roughness={0.9}
          />
        </mesh>
      ))}

      {/* Turquoise-to-deep-cobalt Pacific swells */}
      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={180}
        segments={96}
        baseY={baseLevel}
        color="#0e7490"
        opacity={0.86}
        roughness={0.07}
        swellScale={vis.tidal_swell_scale * 1.1}
        windIntensity={vis.wind_intensity}
        isPaused={isPaused}
      />
    </group>
  );
}
