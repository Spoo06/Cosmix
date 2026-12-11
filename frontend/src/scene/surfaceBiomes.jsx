import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RealisticWater } from "./RealisticWater";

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

/**
 * Builds an organic displaced sphere geometry for realistic boulders, coral heads, or foliage clusters.
 */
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
 * Indian Ocean: animated tropical ocean surface, rippled sandy seabed with live
 * underwater caustic shimmer, organic reef coral formations, and schooling fish.
 */
export function IndianOceanBiome({ vis, isPaused, surfaceTextures }) {
  const coralRef = useRef(null);
  const tableCoralRef = useRef(null);
  const fishRef = useRef(null);
  const causticUniform = useMemo(() => ({ uTime: { value: 0 } }), []);

  const seabedGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(150, 150, 128, 128);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color("#cbb793");
    const reefShelf = new THREE.Color("#496e72");
    const deepFloor = new THREE.Color("#0d283d");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const reefMound = Math.exp(-((x * x) / 310 + ((z + 6) * (z + 6)) / 250)) * 5.2;
      const undulation = (fbm2(x * 0.09, z * 0.09, 4) - 0.5) * 2.1;
      const microRipple = Math.sin(x * 1.4 + fbm2(x * 0.3, z * 0.3, 2) * 2.5) * 0.08;
      const y = -8.2 + reefMound + undulation + microRipple;
      pos.setY(i, y);

      c.copy(deepFloor).lerp(reefShelf, THREE.MathUtils.clamp((y + 7.8) / 3.4, 0, 1));
      c.lerp(sand, THREE.MathUtils.clamp((y + 4.9) / 2.3, 0, 1));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  const seabedMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: surfaceTextures.sandNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.02,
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
          `float depthFade = clamp(1.0 + vReefWorldPos.y / 11.0, 0.0, 1.0);
           float caustics = causticPattern(vReefWorldPos.xz * 0.22, uTime * 0.55) * depthFade;
           gl_FragColor.rgb += vec3(0.28, 0.58, 0.72) * caustics * 0.55;
           #include <dithering_fragment>`
        );
    };
    mat.customProgramCacheKey = () => "cosmix-seabed-caustics-v1";
    return mat;
  }, [surfaceTextures.sandNormal, causticUniform]);

  // Organic brain/mound coral and table/plate coral geometries
  const moundCoralGeo = useMemo(() => createOrganicDisplacedGeo(0.75, 2, 2.2, 0.42, 3.1), []);
  const tableCoralGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(1.05, 0.28, 0.42, 18, 3);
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

  // Sleek tropical fish geometry
  const fishGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.08, 0.34, 8);
    g.rotateX(Math.PI / 2);
    g.scale(0.55, 1.0, 1.0);
    return g;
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
    for (let i = 0; i < 140; i++) {
      const ang = hash2(i, 1.7) * Math.PI * 2;
      const dist = 1.6 + hash2(2.3, i) * 20;
      const x = Math.cos(ang) * dist;
      const z = -6 + Math.sin(ang) * dist * 0.85;
      const reefY =
        -8.2 +
        Math.exp(-((x * x) / 310 + ((z + 6) * (z + 6)) / 250)) * 5.2 +
        (fbm2(x * 0.09, z * 0.09, 4) - 0.5) * 2.1;
      const scale = 0.28 + hash2(i, 9.4) * 0.72;
      const item = {
        pos: [x, reefY + scale * 0.28, z],
        scale: [scale, scale * (0.72 + hash2(i, 4.1) * 0.8), scale],
        rot: [(hash2(i, 3.1) - 0.5) * 0.35, hash2(5.2, i) * Math.PI * 2, (hash2(7.1, i) - 0.5) * 0.3],
        baseColor: vibrant[i % vibrant.length],
      };
      if (i % 3 === 0) tableItems.push(item);
      else moundItems.push(item);
    }
    return { moundItems, tableItems };
  }, []);

  const fishSchool = useMemo(() => {
    const list = [];
    for (let i = 0; i < 48; i++) {
      list.push({
        radius: 3.5 + hash2(i, 4.2) * 9.5,
        speed: 0.28 + hash2(2.1, i) * 0.35,
        phase: hash2(i, 8.8) * Math.PI * 2,
        y: -4.2 + hash2(i, 3.3) * 2.6,
      });
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const bleached = useMemo(() => new THREE.Color("#e5e7eb"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const vit = vis.coral_vitality ?? 0.9;
    const apply = (mesh, items) => {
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
    apply(coralRef.current, coralData.moundItems);
    apply(tableCoralRef.current, coralData.tableItems);
  }, [coralData, vis.coral_vitality, dummy, bleached, tmpColor]);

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
        const x = Math.cos(ang) * f.radius;
        const z = -6 + Math.sin(ang) * f.radius * 0.78;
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

  return (
    <group>
      <mesh geometry={seabedGeo} material={seabedMaterial} receiveShadow />

      <instancedMesh
        ref={coralRef}
        args={[moundCoralGeo, null, coralData.moundItems.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.7, 0.7)}
          roughness={0.78}
          metalness={0.03}
        />
      </instancedMesh>

      <instancedMesh
        ref={tableCoralRef}
        args={[tableCoralGeo, null, coralData.tableItems.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          roughness={0.72}
          metalness={0.04}
        />
      </instancedMesh>

      <instancedMesh ref={fishRef} args={[fishGeo, null, fishSchool.length]}>
        <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.25} />
      </instancedMesh>

      {/* Underwater volumetric sunbeams / god-rays */}
      {[-6, -1.5, 3.5, 7.5].map((rx, idx) => (
        <mesh
          key={idx}
          position={[rx, -2.5, -6 - idx * 2.2]}
          rotation={[0.18, 0, -0.22]}
        >
          <coneGeometry args={[2.6 + idx * 0.3, 11.5, 16, 1, true]} />
          <meshBasicMaterial
            color="#7dd3fc"
            transparent
            opacity={0.075}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={150}
        segments={88}
        baseY={0}
        color="#046c9c"
        opacity={0.76}
        roughness={0.07}
        swellScale={vis.tidal_swell_scale}
        windIntensity={vis.wind_intensity}
        doubleSide
        isPaused={isPaused}
      />
    </group>
  );
}

/**
 * Himalayas: high-resolution domain-warped ridged multifractal peaks,
 * slope-aware snow/ice accumulation, exposed granite cliffs, and drifting valley mist.
 */
export function HimalayasBiome({ vis, isPaused, surfaceTextures }) {
  const mistRef = useRef(null);

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(170, 170, 192, 192);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // Domain warp for realistic tectonic folding
      const wx = x + (fbm2(x * 0.025, z * 0.025, 3) - 0.5) * 14.0;
      const wz = z + (fbm2(x * 0.025 + 5.2, z * 0.025 - 3.1, 3) - 0.5) * 14.0;

      const valley = Math.exp(-Math.pow(wx / 13.5, 2)) * 0.74;
      const mass = Math.min(1, Math.hypot(wx * 0.72, wz - 10) / 56) * 18.5;
      const sharp = ridgeMultifractal(wx * 0.036 + 2.1, wz * 0.036 - 1.4, 5) * 23.0;
      const micro = (fbm2(x * 0.22, z * 0.22, 4) - 0.5) * 2.2;
      const y = (mass + sharp) * (1.0 - valley * 0.62) + micro - 2.4;
      pos.setY(i, y);
    }

    // Compute normals first so snow accumulation is slope-aware (steep cliffs stay dark rock!)
    g.computeVertexNormals();
    const norm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const granite = new THREE.Color("#2a2f38");
    const darkSlate = new THREE.Color("#1c2028");
    const alpineTundra = new THREE.Color("#495443");
    const glacierBlue = new THREE.Color("#8ecae6");
    const snow = new THREE.Color("#f3f7fc");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const ny = norm.getY(i); // 1.0 = flat, 0.0 = vertical cliff

      const snowLine = 3.0 + vis.melt_water_intensity * 9.5 - vis.ice_cover_fraction * 2.5;
      const slopeFactor = THREE.MathUtils.smoothstep(ny, 0.42, 0.78);
      const altSnow = THREE.MathUtils.clamp((y - snowLine) / 2.6, 0, 1);
      const snowBlend = THREE.MathUtils.clamp(altSnow * (0.25 + 0.75 * slopeFactor), 0, 1);
      const isGlacierTongue = Math.abs(x) < 8.5 && y < snowLine + 2.4 && vis.ice_cover_fraction > 0.22;

      c.copy(alpineTundra).lerp(granite, THREE.MathUtils.clamp((y - 1.2) / 4.2, 0, 1));
      c.lerp(darkSlate, THREE.MathUtils.clamp((0.68 - ny) * 1.4, 0, 0.75));
      if (isGlacierTongue && slopeFactor > 0.35) {
        c.lerp(glacierBlue, 0.62 * vis.ice_cover_fraction);
      }
      c.lerp(snow, snowBlend);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, [vis.ice_cover_fraction, vis.melt_water_intensity]);

  useFrame(({ clock }) => {
    if (isPaused || !mistRef.current) return;
    const t = clock.getElapsedTime();
    mistRef.current.position.x = Math.sin(t * 0.08) * 6;
  });

  return (
    <group>
      <mesh geometry={geo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(1.15, 1.15)}
          roughnessMap={surfaceTextures.rockRoughness}
          roughness={0.86 - vis.ice_cover_fraction * 0.14}
          metalness={0.03}
        />
      </mesh>

      {/* Drifting alpine valley mist */}
      <mesh ref={mistRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.4, -14]}>
        <planeGeometry args={[120, 120]} />
        <meshBasicMaterial
          color="#dbeafe"
          transparent
          opacity={0.08 + vis.cloud_density * 0.1}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Builds a multi-card crossed foliage cluster geometry (5 angled botanical leaf planes)
 * so rainforest canopies have real leaf silhouettes and dappled light instead of solid blobs.
 */
function createLeafCanopyClusterGeo() {
  const planes = [];
  const configs = [
    { rx: 0.15, ry: 0.0, rz: 0.1, py: 0.15, s: 1.15 },
    { rx: -0.35, ry: 1.05, rz: 0.25, py: 0.0, s: 1.05 },
    { rx: 0.38, ry: 2.1, rz: -0.22, py: -0.08, s: 1.05 },
    { rx: -0.2, ry: 0.55, rz: -0.35, py: 0.32, s: 0.9 },
    { rx: 0.45, ry: 1.65, rz: 0.3, py: -0.22, s: 0.95 },
  ];

  const dummy = new THREE.Object3D();
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vertOffset = 0;

  for (const cfg of configs) {
    const p = new THREE.PlaneGeometry(2.2 * cfg.s, 2.2 * cfg.s);
    dummy.position.set(0, cfg.py, 0);
    dummy.rotation.set(cfg.rx, cfg.ry, cfg.rz);
    dummy.updateMatrix();
    p.applyMatrix4(dummy.matrix);

    const posAttr = p.attributes.position;
    const normAttr = p.attributes.normal;
    const uvAttr = p.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      uvs.push(uvAttr.getX(i), uvAttr.getY(i));
    }
    const idx = p.index;
    for (let i = 0; i < idx.count; i++) {
      indices.push(idx.getX(i) + vertOffset);
    }
    vertOffset += posAttr.count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * Amazon Rainforest: winding sediment-rich river basin + multi-tiered botanical leaf-cluster canopy.
 */
export function AmazonBiome({ vis, isPaused, surfaceTextures }) {
  const trunksRef = useRef(null);
  const crownsRef = useRef(null);

  const terrainGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(155, 155, 128, 128);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const soil = new THREE.Color("#5a4430");
    const moss = new THREE.Color("#8ab37a");
    const dryFloor = new THREE.Color("#9e8356");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const riverCenter = Math.sin(z * 0.06) * 9.0;
      const distRiver = Math.abs(x - riverCenter);
      const riverCut = Math.exp(-Math.pow(distRiver / 6.4, 2)) * 3.8;
      const hills = fbm2(x * 0.05 + 4.1, z * 0.05, 4) * 5.4;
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

  // Sculpted buttress trunk geometry
  const trunkGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.45, 1.45, 1.0, 10, 4);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const flare = y < -0.15 ? 1.0 + Math.pow(Math.sin(ang * 5), 2) * 0.38 * (-y) : 1.0;
      pos.setXYZ(i, x * flare, y, z * flare);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  // Multi-card botanical leaf cluster geometry (replaces solid green blob)
  const crownGeo = useMemo(() => createLeafCanopyClusterGeo(), []);

  const trees = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 240; i++) {
      const x = (hash2(i * 1.3, 4.7) - 0.5) * 76;
      const z = -52 + hash2(7.1, i * 1.9) * 72;
      const riverCenter = Math.sin(z * 0.06) * 9.0;
      if (Math.abs(x - riverCenter) < 6.8) continue;
      const yBase = fbm2(x * 0.05 + 4.1, z * 0.05, 4) * 5.4 - 0.35;
      const h = 2.4 + hash2(i, 9.2) * 3.4;
      const r = 1.25 + hash2(3.4, i) * 1.55;
      arr.push({
        x,
        y: yBase,
        z,
        h,
        r,
        rotY: hash2(i, 1.1) * Math.PI * 2,
        tintShift: (hash2(2.7, i) - 0.5) * 0.16,
      });
    }
    return arr;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lush = useMemo(() => new THREE.Color("#b4e3a8"), []);
  const canopyHighlight = useMemo(() => new THREE.Color("#e1f5d3"), []);
  const stressed = useMemo(() => new THREE.Color("#c99d4b"), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!trunksRef.current || !crownsRef.current) return;
    const health = vis.vegetation_health ?? 0.85;
    trunksRef.current.count = trees.length;
    crownsRef.current.count = trees.length;

    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      dummy.position.set(t.x, t.y + t.h * 0.5, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(0.21, t.h, 0.21);
      dummy.updateMatrix();
      trunksRef.current.setMatrixAt(i, dummy.matrix);

      const crownScale = 0.78 + 0.36 * health;
      dummy.position.set(t.x, t.y + t.h + t.r * 0.18, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.r * crownScale, t.r * 0.85 * crownScale, t.r * crownScale);
      dummy.updateMatrix();
      crownsRef.current.setMatrixAt(i, dummy.matrix);

      tmpColor.copy(lush).lerp(canopyHighlight, 0.5 + t.tintShift * 2.5);
      tmpColor.lerp(stressed, 1.0 - health);
      crownsRef.current.setColorAt(i, tmpColor);
    }
    trunksRef.current.instanceMatrix.needsUpdate = true;
    crownsRef.current.instanceMatrix.needsUpdate = true;
    if (crownsRef.current.instanceColor) crownsRef.current.instanceColor.needsUpdate = true;
  }, [trees, vis.vegetation_health, dummy, lush, canopyHighlight, stressed, tmpColor]);

  return (
    <group>
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.grassAlbedo}
          vertexColors
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          roughness={0.94}
        />
      </mesh>

      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={155}
        segments={72}
        baseY={-0.22}
        color="#1b5e7a"
        opacity={0.92}
        roughness={0.1}
        swellScale={vis.tidal_swell_scale * 0.45}
        windIntensity={vis.wind_intensity}
        flowSpeed={0.8}
        isPaused={isPaused}
      />

      <instancedMesh ref={trunksRef} args={[trunkGeo, null, trees.length]} castShadow>
        <meshStandardMaterial
          map={surfaceTextures.barkAlbedo}
          normalMap={surfaceTextures.barkNormal}
          normalScale={new THREE.Vector2(1.1, 1.1)}
          roughness={0.94}
        />
      </instancedMesh>

      <instancedMesh ref={crownsRef} args={[crownGeo, null, trees.length]} castShadow receiveShadow>
        <meshStandardMaterial
          map={surfaceTextures.leafClusterTex}
          alphaTest={0.35}
          side={THREE.DoubleSide}
          roughness={0.82}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Pacific Coast: stratified basalt headlands, wet-sand beach shelf, eroded sea stacks,
 * and animated Pacific swells with dynamic tidal sea level.
 */
export function PacificCoastBiome({ vis, isPaused, surfaceTextures }) {
  const coastGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(160, 160, 160, 160);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const shoreCoord = x * 0.45 - z * 0.75;
      const cliffRise = Math.max(0, (shoreCoord + 4) / 26);
      const ridge = ridgeMultifractal(x * 0.045, z * 0.045, 4) * 9.5 * Math.min(1, cliffRise * 1.45);
      const beachSlope = shoreCoord * 0.14;
      const y = beachSlope + ridge + (fbm2(x * 0.14, z * 0.14, 3) - 0.5) * 1.5;
      pos.setY(i, y);
    }
    g.computeVertexNormals();
    const norm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const wetSand = new THREE.Color("#7f725b");
    const drySand = new THREE.Color("#cbb792");
    const basalt = new THREE.Color("#363f4b");
    const scrub = new THREE.Color("#45613e");
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      c.copy(wetSand).lerp(drySand, THREE.MathUtils.clamp((y - 0.15) / 0.85, 0, 1));
      const rockMix = THREE.MathUtils.clamp((y - 1.1) / 2.8 + (0.72 - ny) * 1.3, 0, 1);
      c.lerp(basalt, rockMix);
      if (y > 3.8 && ny > 0.65) {
        c.lerp(scrub, 0.72);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, []);

  // Eroded stratified sea stack geometry (wave-cut notch near base)
  const seaStackGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.75, 1.15, 2.2, 20, 10);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const notch = 1.0 - 0.28 * Math.exp(-Math.pow((y + 0.45) / 0.35, 2));
      const strata = 1.0 + (ridge2(x * 1.5 + y * 2.2, z * 1.5) - 0.5) * 0.45;
      pos.setXYZ(i, x * notch * strata, y, z * notch * strata);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const baseLevel = (vis.sea_level_offset_m ?? 0.0) * 0.45;

  const seaStacks = useMemo(
    () => [
      { pos: [-10, 1.4, -14], scale: [1.9, 2.4, 1.6], rotY: 0.4 },
      { pos: [-4, 1.8, -22], scale: [2.5, 3.1, 2.1], rotY: 1.5 },
    ],
    []
  );

  return (
    <group>
      <mesh geometry={coastGeo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          normalMap={surfaceTextures.rockNormal}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={surfaceTextures.rockRoughness}
          roughness={0.86}
        />
      </mesh>

      {seaStacks.map((s, i) => (
        <mesh
          key={i}
          geometry={seaStackGeo}
          position={s.pos}
          scale={s.scale}
          rotation={[0, s.rotY, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color="#363f4b"
            normalMap={surfaceTextures.rockNormal}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            roughnessMap={surfaceTextures.rockRoughness}
            roughness={0.88}
          />
        </mesh>
      ))}

      <RealisticWater
        waterNormal={surfaceTextures.waterNormal}
        size={160}
        segments={96}
        baseY={baseLevel}
        color="#0c4463"
        opacity={0.91}
        roughness={0.07}
        swellScale={vis.tidal_swell_scale}
        windIntensity={vis.wind_intensity}
        isPaused={isPaused}
      />
    </group>
  );
}
