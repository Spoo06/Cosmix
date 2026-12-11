import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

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

/**
 * Indian Ocean: rolling tropical ocean surface, coral reef seabed, and
 * bleaching-responsive coral clusters supporting underwater camera exploration.
 */
export function IndianOceanBiome({ vis, isPaused }) {
  const waterRef = useRef(null);
  const coralRef = useRef(null);

  const seabedGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(140, 140, 96, 96);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color("#b6a786");
    const reefShelf = new THREE.Color("#3b737a");
    const deepFloor = new THREE.Color("#0f2c42");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const reefMound = Math.exp(-((x * x) / 320 + ((z + 6) * (z + 6)) / 260)) * 5.2;
      const undulation = (fbm2(x * 0.08, z * 0.08, 4) - 0.5) * 2.4;
      const y = -8.2 + reefMound + undulation;
      pos.setY(i, y);

      c.copy(deepFloor).lerp(reefShelf, THREE.MathUtils.clamp((y + 7.8) / 3.5, 0, 1));
      c.lerp(sand, THREE.MathUtils.clamp((y + 4.8) / 2.2, 0, 1));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  const coralData = useMemo(() => {
    const items = [];
    const vibrant = [
      new THREE.Color("#f472b6"),
      new THREE.Color("#fb923c"),
      new THREE.Color("#2dd4bf"),
      new THREE.Color("#a78bfa"),
    ];
    for (let i = 0; i < 110; i++) {
      const ang = hash2(i, 1.7) * Math.PI * 2;
      const dist = 2 + hash2(2.3, i) * 18;
      const x = Math.cos(ang) * dist;
      const z = -6 + Math.sin(ang) * dist * 0.85;
      const reefY = -8.2 + Math.exp(-((x * x) / 320 + ((z + 6) * (z + 6)) / 260)) * 5.2;
      const scale = 0.28 + hash2(i, 9.4) * 0.65;
      items.push({
        pos: [x, reefY + scale * 0.45, z],
        scale: [scale, scale * (0.8 + hash2(i, 4.1) * 0.9), scale],
        rot: [hash2(i, 3.1) * 0.25, hash2(5.2, i) * Math.PI, 0],
        baseColor: vibrant[i % vibrant.length],
      });
    }
    return items;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const bleached = useMemo(() => new THREE.Color("#e5e7eb"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!coralRef.current) return;
    const vit = vis.coral_vitality ?? 0.9;
    for (let i = 0; i < coralData.length; i++) {
      const item = coralData[i];
      dummy.position.set(...item.pos);
      dummy.rotation.set(...item.rot);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      coralRef.current.setMatrixAt(i, dummy.matrix);
      tmpColor.copy(bleached).lerp(item.baseColor, vit);
      coralRef.current.setColorAt(i, tmpColor);
    }
    coralRef.current.instanceMatrix.needsUpdate = true;
    if (coralRef.current.instanceColor) coralRef.current.instanceColor.needsUpdate = true;
  }, [coralData, vis.coral_vitality, dummy, bleached, tmpColor]);

  useFrame(({ clock }) => {
    if (isPaused || !waterRef.current) return;
    const t = clock.getElapsedTime();
    const swell = 0.09 * vis.tidal_swell_scale * (0.6 + 0.6 * vis.wind_intensity);
    waterRef.current.position.y = Math.sin(t * (1.0 + vis.wind_intensity * 0.8)) * swell;
  });

  return (
    <group>
      {/* Coral seabed */}
      <mesh geometry={seabedGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} metalness={0.02} />
      </mesh>

      {/* Branching / mound coral colonies */}
      <instancedMesh ref={coralRef} args={[null, null, coralData.length]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.85, 1]} />
        <meshStandardMaterial roughness={0.75} metalness={0.04} />
      </instancedMesh>

      {/* Tropical Ocean Surface (double-sided so underwater camera sees surface shimmer above) */}
      <mesh ref={waterRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[145, 145]} />
        <meshPhysicalMaterial
          color="#0284c7"
          roughness={0.14}
          metalness={0.06}
          clearcoat={0.9}
          transparent
          opacity={0.72}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

/**
 * Himalayas: high-altitude jagged ridges, glacial valley tongue, and dynamic lapse-rate snowline.
 */
export function HimalayasBiome({ vis }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(160, 160, 144, 144);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const slate = new THREE.Color("#2b303a");
    const alpineGrass = new THREE.Color("#4f5d47");
    const glacierBlue = new THREE.Color("#7dd3fc");
    const snow = new THREE.Color("#f8fafc");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      const valley = Math.exp(-Math.pow(x / 12.0, 2)) * 0.72;
      const mass = Math.min(1, Math.hypot(x * 0.75, z - 8) / 54) * 16.0;
      const sharp = ridge2(x * 0.04 + 2.1, z * 0.04 - 1.4) * 18.5;
      const micro = (fbm2(x * 0.16, z * 0.16, 4) - 0.5) * 3.8;
      const y = (mass + sharp) * (1.0 - valley * 0.58) + micro - 2.0;
      pos.setY(i, y);

      // Snowline shifts upslope with melt_water_intensity / warming
      const snowLine = 3.2 + vis.melt_water_intensity * 9.5 - vis.ice_cover_fraction * 2.5;
      const snowBlend = THREE.MathUtils.clamp((y - snowLine) / 2.4, 0, 1);
      const isGlacierTongue = Math.abs(x) < 7.5 && y < snowLine + 2.0 && vis.ice_cover_fraction > 0.25;

      c.copy(alpineGrass).lerp(slate, THREE.MathUtils.clamp((y - 1.5) / 5.0, 0, 1));
      if (isGlacierTongue) c.lerp(glacierBlue, 0.55 * vis.ice_cover_fraction);
      c.lerp(snow, snowBlend);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [vis.ice_cover_fraction, vis.melt_water_intensity]);

  return (
    <mesh geometry={geo} receiveShadow castShadow>
      <meshStandardMaterial vertexColors roughness={0.86 - vis.ice_cover_fraction * 0.12} />
    </mesh>
  );
}

/**
 * Amazon Rainforest: winding river basin + multi-tier rainforest canopy responding to stress.
 */
export function AmazonBiome({ vis, isPaused }) {
  const riverRef = useRef(null);
  const trunksRef = useRef(null);
  const crownsRef = useRef(null);

  const terrainGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(150, 150, 112, 112);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const soil = new THREE.Color("#3b2f23");
    const moss = new THREE.Color("#2d5a27");
    const dryFloor = new THREE.Color("#6b5a3e");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const riverCenter = Math.sin(z * 0.06) * 9.0;
      const distRiver = Math.abs(x - riverCenter);
      const riverCut = Math.exp(-Math.pow(distRiver / 6.2, 2)) * 3.6;
      const hills = fbm2(x * 0.05 + 4.1, z * 0.05, 4) * 5.2;
      const y = hills - riverCut - 0.35;
      pos.setY(i, y);

      c.copy(soil).lerp(moss, THREE.MathUtils.clamp((y + 0.4) / 1.8, 0, 1));
      c.lerp(dryFloor, 1.0 - (vis.vegetation_health ?? 0.85));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [vis.vegetation_health]);

  const trees = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 165; i++) {
      const x = (hash2(i * 1.3, 4.7) - 0.5) * 68;
      const z = -48 + hash2(7.1, i * 1.9) * 66;
      const riverCenter = Math.sin(z * 0.06) * 9.0;
      if (Math.abs(x - riverCenter) < 6.8) continue;
      const yBase = fbm2(x * 0.05 + 4.1, z * 0.05, 4) * 5.2 - 0.35;
      const h = 2.0 + hash2(i, 9.2) * 2.6;
      const r = 1.15 + hash2(3.4, i) * 1.35;
      arr.push({ x, y: yBase, z, h, r });
    }
    return arr;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lush = useMemo(() => new THREE.Color("#15803d"), []);
  const stressed = useMemo(() => new THREE.Color("#a16207"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!trunksRef.current || !crownsRef.current) return;
    const health = vis.vegetation_health ?? 0.85;
    trunksRef.current.count = trees.length;
    crownsRef.current.count = trees.length;

    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      dummy.position.set(t.x, t.y + t.h * 0.5, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.18, t.h, 0.18);
      dummy.updateMatrix();
      trunksRef.current.setMatrixAt(i, dummy.matrix);

      const crownScale = 0.72 + 0.35 * health;
      dummy.position.set(t.x, t.y + t.h + t.r * 0.35, t.z);
      dummy.scale.set(t.r * crownScale, t.r * 0.78 * crownScale, t.r * crownScale);
      dummy.updateMatrix();
      crownsRef.current.setMatrixAt(i, dummy.matrix);

      tmpColor.copy(stressed).lerp(lush, health);
      crownsRef.current.setColorAt(i, tmpColor);
    }
    trunksRef.current.instanceMatrix.needsUpdate = true;
    crownsRef.current.instanceMatrix.needsUpdate = true;
    if (crownsRef.current.instanceColor) crownsRef.current.instanceColor.needsUpdate = true;
  }, [trees, vis.vegetation_health, dummy, lush, stressed, tmpColor]);

  useFrame(({ clock }) => {
    if (isPaused || !riverRef.current) return;
    riverRef.current.position.y = -0.22 + Math.sin(clock.getElapsedTime() * 0.9) * 0.03 * vis.tidal_swell_scale;
  });

  return (
    <group>
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.94} />
      </mesh>
      <mesh ref={riverRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]}>
        <planeGeometry args={[150, 150]} />
        <meshPhysicalMaterial
          color="#365347"
          roughness={0.18}
          metalness={0.05}
          clearcoat={0.85}
          transparent
          opacity={0.92}
        />
      </mesh>
      <instancedMesh ref={trunksRef} args={[null, null, trees.length]} castShadow>
        <cylinderGeometry args={[1, 1.3, 1, 7]} />
        <meshStandardMaterial color="#4a3728" roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={crownsRef} args={[null, null, trees.length]} castShadow receiveShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.88} />
      </instancedMesh>
    </group>
  );
}

/**
 * Pacific Coast: sculpted headlands, sandy beach shelf, sea stacks, and dynamic tidal sea level.
 */
export function PacificCoastBiome({ vis, isPaused }) {
  const waterRef = useRef(null);

  const coastGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(150, 150, 128, 128);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color("#c9b38c");
    const cliff = new THREE.Color("#475569");
    const scrub = new THREE.Color("#4d6b45");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Coastline runs diagonally: ocean on -Z / +X, cliffs on +Z / -X
      const shoreCoord = x * 0.45 - z * 0.75;
      const cliffRise = Math.max(0, (shoreCoord + 4) / 26);
      const ridge = ridge2(x * 0.05, z * 0.05) * 8.5 * Math.min(1, cliffRise * 1.4);
      const beachSlope = shoreCoord * 0.14;
      const y = beachSlope + ridge + (fbm2(x * 0.12, z * 0.12, 3) - 0.5) * 1.6;
      pos.setY(i, y);

      c.copy(sand).lerp(cliff, THREE.MathUtils.clamp((y - 1.2) / 3.2, 0, 1));
      if (y > 4.2) c.lerp(scrub, 0.55);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  const baseLevel = (vis.sea_level_offset_m ?? 0.0) * 0.45;

  useFrame(({ clock }) => {
    if (isPaused || !waterRef.current) return;
    const t = clock.getElapsedTime();
    const swell = 0.08 * vis.tidal_swell_scale * (0.7 + 0.6 * vis.wind_intensity);
    waterRef.current.position.y = baseLevel + Math.sin(t * (1.15 + vis.wind_intensity * 0.8)) * swell;
  });

  const seaStacks = useMemo(
    () => [
      { pos: [-10, 0.4, -14], scale: [1.8, 3.6, 1.5] },
      { pos: [-4, 0.2, -22], scale: [2.4, 4.5, 2.0] },
    ],
    []
  );

  return (
    <group>
      <mesh geometry={coastGeo} receiveShadow castShadow>
        <meshStandardMaterial vertexColors roughness={0.88} />
      </mesh>
      {seaStacks.map((s, i) => (
        <mesh key={i} position={s.pos} scale={s.scale} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#475569" roughness={0.92} />
        </mesh>
      ))}
      <mesh ref={waterRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, baseLevel, 0]}>
        <planeGeometry args={[150, 150]} />
        <meshPhysicalMaterial
          color="#0f4c6c"
          roughness={0.14}
          metalness={0.07}
          clearcoat={0.9}
          transparent
          opacity={0.9}
        />
      </mesh>
    </group>
  );
}
