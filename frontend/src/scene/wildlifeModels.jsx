import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { hash2 } from "./surfaceBiomes";

/**
 * Animated articulated seabird / macaw / eagle wingbeat + gliding flight group.
 * Uses instanced bodies + animated dual wings for high FPS in desktop & VR.
 */
function FlyingBirds({ count, color, wingColor, center, spreadXZ, minY, maxY, speed, scale = 1, isPaused }) {
  const groupRef = useRef(null);

  const birds = useMemo(() => {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        radius: 4.5 + hash2(i, 1.3) * spreadXZ,
        y: minY + hash2(2.7, i) * (maxY - minY),
        speed: speed * (0.75 + hash2(i, 5.1) * 0.5),
        phase: hash2(3.9, i) * Math.PI * 2,
        flapFreq: 4.2 + hash2(i, 8.2) * 2.2,
      });
    }
    return arr;
  }, [count, spreadXZ, minY, maxY, speed]);

  useFrame(({ clock }) => {
    if (isPaused || !groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.children.forEach((bird, idx) => {
      const b = birds[idx];
      if (!b) return;
      const ang = t * b.speed + b.phase;
      const x = center[0] + Math.cos(ang) * b.radius;
      const z = center[2] + Math.sin(ang) * b.radius * 0.72;
      const y = b.y + Math.sin(t * 1.4 + b.phase) * 0.45;
      bird.position.set(x, y, z);
      bird.rotation.set(0, -ang + Math.PI / 2, Math.sin(t * 1.2 + b.phase) * 0.12);

      // Wingbeat animation (alternates flapping and gliding)
      const flapAmp = Math.sin(t * 0.5 + b.phase) > -0.25 ? 0.55 : 0.08;
      const flap = Math.sin(t * b.flapFreq + b.phase) * flapAmp;
      const leftWing = bird.children[1];
      const rightWing = bird.children[2];
      if (leftWing) leftWing.rotation.z = flap;
      if (rightWing) rightWing.rotation.z = -flap;
    });
  });

  return (
    <group ref={groupRef}>
      {birds.map((_, idx) => (
        <group key={idx} scale={scale}>
          {/* Streamlined bird body */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <capsuleGeometry args={[0.06, 0.24, 4, 8]} />
            <meshStandardMaterial color={color} roughness={0.65} />
          </mesh>
          {/* Left wing */}
          <mesh position={[-0.22, 0.02, 0]} rotation={[0, 0, 0.1]}>
            <boxGeometry args={[0.42, 0.02, 0.14]} />
            <meshStandardMaterial color={wingColor} roughness={0.7} />
          </mesh>
          {/* Right wing */}
          <mesh position={[0.22, 0.02, 0]} rotation={[0, 0, -0.1]}>
            <boxGeometry args={[0.42, 0.02, 0.14]} />
            <meshStandardMaterial color={wingColor} roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Arctic Wildlife: Polar bears walking/resting on sea-ice, seals swimming/basking,
 * and Arctic terns gliding overhead. Respects iceCover (polar bears & ice-seals
 * require sea-ice habitat).
 */
export function ArcticWildlife({ iceCover = 0.9, isPaused = false, visible = true }) {
  const bearsRef = useRef(null);
  const sealsRef = useRef(null);

  const bearPaths = useMemo(
    () => [
      { cx: -3.2, cz: -11.5, r: 1.4, speed: 0.16, phase: 0.4, resting: false },
      { cx: 4.5, cz: -18.0, r: 1.1, speed: 0.12, phase: 2.3, resting: true },
    ],
    []
  );

  const sealSpots = useMemo(
    () => [
      { x: 1.8, z: -9.5, swimming: false, phase: 0.0 },
      { x: -1.4, z: -15.0, swimming: true, phase: 1.8 },
      { x: 3.1, z: -13.2, swimming: true, phase: 3.5 },
    ],
    []
  );

  const foxPaths = useMemo(
    () => [
      { cx: -12.5, cz: -6.0, r: 2.2, speed: 0.28, phase: 0.9 },
      { cx: 11.2, cz: -10.5, r: 1.8, speed: 0.24, phase: 2.7 },
    ],
    []
  );
  const foxesRef = useRef(null);

  useFrame(({ clock }) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();

    if (bearsRef.current) {
      bearsRef.current.children.forEach((bear, idx) => {
        const p = bearPaths[idx];
        if (!p) return;
        if (p.resting) {
          bear.position.set(p.cx, 0.34, p.cz);
          bear.rotation.y = p.phase;
        } else {
          const ang = t * p.speed + p.phase;
          bear.position.set(p.cx + Math.cos(ang) * p.r, 0.38 + Math.abs(Math.sin(t * 2.4)) * 0.03, p.cz + Math.sin(ang) * p.r);
          bear.rotation.y = -ang;
          // Subtle leg stride
          for (let li = 0; li < 4; li++) {
            const leg = bear.children[4 + li];
            if (leg) leg.rotation.x = Math.sin(t * 3.6 + (li % 2 === 0 ? 0 : Math.PI)) * 0.28;
          }
        }
      });
    }

    if (foxesRef.current) {
      foxesRef.current.children.forEach((fox, idx) => {
        const p = foxPaths[idx];
        if (!p) return;
        const ang = t * p.speed + p.phase;
        fox.position.set(p.cx + Math.cos(ang) * p.r, 1.45, p.cz + Math.sin(ang) * p.r);
        fox.rotation.y = -ang;
      });
    }

    if (sealsRef.current) {
      sealsRef.current.children.forEach((seal, idx) => {
        const s = sealSpots[idx];
        if (!s) return;
        if (s.swimming) {
          const ang = t * 0.32 + s.phase;
          seal.position.set(s.x + Math.cos(ang) * 2.4, -0.02 + Math.sin(t * 2.0 + s.phase) * 0.06, s.z + Math.sin(ang) * 2.4);
          seal.rotation.y = -ang;
        } else {
          seal.position.set(s.x, 0.24, s.z);
          seal.rotation.y = 0.8 + Math.sin(t * 0.5) * 0.08;
        }
      });
    }
  });

  if (!visible) return null;

  return (
    <group>
      {/* Polar bears on sea ice */}
      {iceCover > 0.25 && (
        <group ref={bearsRef}>
          {bearPaths.map((_, idx) => (
            <group key={idx} scale={0.78}>
              {/* Torso */}
              <mesh position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <capsuleGeometry args={[0.29, 0.68, 8, 12]} />
                <meshStandardMaterial color="#f5f3ee" roughness={0.92} />
              </mesh>
              {/* Head & snout & ears */}
              <mesh position={[0, 0.45, 0.56]} castShadow>
                <sphereGeometry args={[0.19, 12, 12]} />
                <meshStandardMaterial color="#f5f3ee" roughness={0.92} />
              </mesh>
              <mesh position={[0, 0.41, 0.74]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.06, 0.1, 0.16, 8]} />
                <meshStandardMaterial color="#eae6dd" roughness={0.9} />
              </mesh>
              <mesh position={[0, 0.42, 0.82]}>
                <sphereGeometry args={[0.035, 8, 8]} />
                <meshStandardMaterial color="#1e293b" roughness={0.4} />
              </mesh>
              {/* 4 legs */}
              {[[-0.16, 0.14, 0.26], [0.16, 0.14, 0.26], [-0.16, 0.14, -0.26], [0.16, 0.14, -0.26]].map((lp, li) => (
                <mesh key={li} position={lp} castShadow>
                  <cylinderGeometry args={[0.085, 0.075, 0.34, 8]} />
                  <meshStandardMaterial color="#edeae2" roughness={0.92} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}

      {/* Arctic foxes along snowy fjord ridges */}
      <group ref={foxesRef}>
        {foxPaths.map((_, idx) => (
          <group key={idx} scale={0.46}>
            <mesh position={[0, 0.22, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.14, 0.42, 6, 8]} />
              <meshStandardMaterial color={iceCover > 0.45 ? "#f8fafc" : "#78716c"} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.28, 0.34]} castShadow>
              <sphereGeometry args={[0.11, 8, 8]} />
              <meshStandardMaterial color={iceCover > 0.45 ? "#f8fafc" : "#78716c"} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.24, -0.38]} rotation={[Math.PI / 3, 0, 0]}>
              <capsuleGeometry args={[0.06, 0.28, 4, 6]} />
              <meshStandardMaterial color={iceCover > 0.45 ? "#f1f5f9" : "#a8a29e"} roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Ringed seals */}
      <group ref={sealsRef}>
        {sealSpots.map((s, idx) => (
          <group key={idx} scale={0.62}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.18, 0.55, 6, 10]} />
              <meshStandardMaterial color={s.swimming ? "#475569" : "#94a3b8"} roughness={0.45} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Arctic seabirds */}
      <FlyingBirds
        count={8}
        color="#f8fafc"
        wingColor="#cbd5e1"
        center={[0, 0, -14]}
        spreadXZ={14}
        minY={4.5}
        maxY={8.5}
        speed={0.35}
        scale={0.85}
        isPaused={isPaused}
      />
    </group>
  );
}

/**
 * Amazon Wildlife: Scarlet macaws flying over the canopy + riverfront jaguars.
 */
export function AmazonWildlife({ vegetationHealth = 0.85, isPaused = false, visible = true }) {
  const jaguarsRef = useRef(null);

  const jaguarPaths = useMemo(
    () => [
      { xOffset: -8.5, zBase: -8.0, rangeZ: 5.5, speed: 0.24, phase: 0.2 },
      { xOffset: 9.2, zBase: -16.0, rangeZ: 4.5, speed: 0.19, phase: 2.1 },
    ],
    []
  );

  useFrame(({ clock }) => {
    if (isPaused || !jaguarsRef.current) return;
    const t = clock.getElapsedTime();
    jaguarsRef.current.children.forEach((jag, idx) => {
      const p = jaguarPaths[idx];
      if (!p) return;
      const z = p.zBase + Math.sin(t * p.speed + p.phase) * p.rangeZ;
      const dir = Math.cos(t * p.speed + p.phase) >= 0 ? 0 : Math.PI;
      jag.position.set(p.xOffset, 0.72 + Math.abs(Math.sin(t * 3.0)) * 0.02, z);
      jag.rotation.y = dir;
    });
  });

  if (!visible || vegetationHealth < 0.2) return null;

  return (
    <group>
      {/* Scarlet Macaws & Toucans flying above rainforest canopy */}
      <FlyingBirds
        count={10}
        color="#dc2626"
        wingColor="#eab308"
        center={[0, 0, -14]}
        spreadXZ={16}
        minY={6.8}
        maxY={11.5}
        speed={0.42}
        scale={0.9}
        isPaused={isPaused}
      />
      <FlyingBirds
        count={5}
        color="#18181b"
        wingColor="#f59e0b"
        center={[2, 0, -11]}
        spreadXZ={13}
        minY={5.6}
        maxY={9.2}
        speed={0.34}
        scale={0.82}
        isPaused={isPaused}
      />

      {/* Jaguars prowling along riverbanks */}
      <group ref={jaguarsRef}>
        {jaguarPaths.map((_, idx) => (
          <group key={idx} scale={0.62}>
            <mesh position={[0, 0.32, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.2, 0.68, 6, 10]} />
              <meshStandardMaterial color="#d99b38" roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.4, 0.52]} castShadow>
              <sphereGeometry args={[0.15, 10, 10]} />
              <meshStandardMaterial color="#d99b38" roughness={0.78} />
            </mesh>
            {[[-0.12, 0.14, 0.24], [0.12, 0.14, 0.24], [-0.12, 0.14, -0.24], [0.12, 0.14, -0.24]].map((lp, li) => (
              <mesh key={li} position={lp} castShadow>
                <cylinderGeometry args={[0.055, 0.05, 0.28, 8]} />
                <meshStandardMaterial color="#c4872c" roughness={0.82} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * Indian Ocean Marine Wildlife: Sea turtles swimming above the coral reef.
 */
export function IndianOceanWildlife({ coralVitality = 0.9, isPaused = false, visible = true }) {
  const turtlesRef = useRef(null);

  const turtles = useMemo(
    () => [
      { cx: 1.5, cz: -7.5, r: 4.5, y: -2.6, speed: 0.22, phase: 0.0 },
      { cx: -2.0, cz: -10.5, r: 5.8, y: -3.4, speed: 0.18, phase: 2.4 },
    ],
    []
  );

  useFrame(({ clock }) => {
    if (isPaused || !turtlesRef.current) return;
    const t = clock.getElapsedTime();
    turtlesRef.current.children.forEach((turtle, idx) => {
      const cfg = turtles[idx];
      if (!cfg) return;
      const ang = t * cfg.speed + cfg.phase;
      turtle.position.set(
        cfg.cx + Math.cos(ang) * cfg.r,
        cfg.y + Math.sin(t * 0.9 + cfg.phase) * 0.25,
        cfg.cz + Math.sin(ang) * cfg.r * 0.8
      );
      turtle.rotation.y = -ang;
      const leftFlipper = turtle.children[2];
      const rightFlipper = turtle.children[3];
      const stroke = Math.sin(t * 2.8 + cfg.phase) * 0.35;
      if (leftFlipper) leftFlipper.rotation.z = 0.1 + stroke;
      if (rightFlipper) rightFlipper.rotation.z = -0.1 - stroke;
    });
  });

  if (!visible || coralVitality < 0.2) return null;

  return (
    <group ref={turtlesRef}>
      {turtles.map((_, idx) => (
        <group key={idx} scale={0.75}>
          {/* Carapace shell */}
          <mesh scale={[1.0, 0.42, 1.35]} castShadow>
            <sphereGeometry args={[0.42, 12, 10]} />
            <meshStandardMaterial color="#3f6212" roughness={0.55} />
          </mesh>
          {/* Head */}
          <mesh position={[0, 0.04, 0.62]}>
            <sphereGeometry args={[0.12, 8, 8]} />
            <meshStandardMaterial color="#65a30d" roughness={0.6} />
          </mesh>
          {/* Flippers */}
          <mesh position={[-0.45, -0.02, 0.2]} rotation={[0, 0.4, 0.1]}>
            <boxGeometry args={[0.48, 0.04, 0.18]} />
            <meshStandardMaterial color="#4d7c0f" roughness={0.6} />
          </mesh>
          <mesh position={[0.45, -0.02, 0.2]} rotation={[0, -0.4, -0.1]}>
            <boxGeometry args={[0.48, 0.04, 0.18]} />
            <meshStandardMaterial color="#4d7c0f" roughness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function HimalayasWildlife({ isPaused = false, visible = true }) {
  if (!visible) return null;
  return (
    <FlyingBirds
      count={4}
      color="#44403c"
      wingColor="#292524"
      center={[0, 0, -14]}
      spreadXZ={16}
      minY={8.5}
      maxY={13.5}
      speed={0.25}
      scale={1.15}
      isPaused={isPaused}
    />
  );
}

export function PacificCoastWildlife({ isPaused = false, visible = true }) {
  if (!visible) return null;
  return (
    <FlyingBirds
      count={7}
      color="#f8fafc"
      wingColor="#94a3b8"
      center={[-3, 0, -12]}
      spreadXZ={15}
      minY={4.0}
      maxY={9.0}
      speed={0.38}
      scale={0.85}
      isPaused={isPaused}
    />
  );
}
