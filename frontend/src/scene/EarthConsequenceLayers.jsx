import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import * as THREE from "three";
import { buildEarthHotspots, getGeometricBoundaries } from "../state/earthConsequences";

function makeLatitudeRing(latDeg, radius, segments = 96) {
  const phi = THREE.MathUtils.degToRad(latDeg);
  const y = Math.sin(phi) * radius;
  const r = Math.cos(phi) * radius;
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r));
  }
  return pts;
}

function makeWindArcs(latDeg, radius, arcCount, arcSpanRad, directionSign) {
  const phi = THREE.MathUtils.degToRad(latDeg);
  const y = Math.sin(phi) * radius;
  const r = Math.cos(phi) * radius;
  const arcs = [];
  for (let a = 0; a < arcCount; a++) {
    const start = (a / arcCount) * Math.PI * 2;
    const pts = [];
    const steps = 14;
    for (let s = 0; s <= steps; s++) {
      const ang = start + (s / steps) * arcSpanRad * directionSign;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
    }
    arcs.push(pts);
  }
  return arcs;
}

/**
 * 3D Environmental Consequence Layers rendered directly onto/around Earth:
 * - Polar circles & tropic illumination boundaries
 * - Real-time Moon-tracking & Solar equilibrium tidal bulge envelopes
 * - Coriolis circulation regime wind belts
 * - Long-term axial obliquity stability cone (when Moon is absent)
 * - Baseline Earth reference ghost
 * - Interactive 3D zone hotspots
 */
export function EarthConsequenceLayers({
  planetState,
  physicsSummary,
  sunPosition,
  moonAnglesRef,
  activeLayers,
  selectedHotspotId,
  onSelectHotspot,
  isPaused,
}) {
  const geom = useMemo(() => getGeometricBoundaries(planetState), [planetState]);
  const radiusScale = planetState.physical?.radius_earth ?? 1.0;
  const tiltRadians = -THREE.MathUtils.degToRad(geom.tiltDeg);
  const baseTiltRadians = -THREE.MathUtils.degToRad(23.439);

  const windGroupRef = useRef(null);
  const lunarBulgeRefs = useRef([]);
  const stabilityConeRef = useRef(null);

  const hotspots = useMemo(
    () => buildEarthHotspots(planetState, physicsSummary),
    [planetState, physicsSummary]
  );

  // Latitude circles (Polar Circles, Tropics, Equator)
  const climateRings = useMemo(() => {
    const r = 1.022;
    return {
      polarN: makeLatitudeRing(geom.polarCircleLat, r),
      polarS: makeLatitudeRing(-geom.polarCircleLat, r),
      tropicN: geom.tropicLat > 1 ? makeLatitudeRing(geom.tropicLat, r) : null,
      tropicS: geom.tropicLat > 1 ? makeLatitudeRing(-geom.tropicLat, r) : null,
      equator: makeLatitudeRing(0, r),
    };
  }, [geom.polarCircleLat, geom.tropicLat]);

  // Baseline 23.4 deg reference rings
  const baselineGhost = useMemo(() => {
    const r = 1.08;
    const meridian = [];
    for (let i = 0; i <= 72; i++) {
      const t = (i / 72) * Math.PI * 2;
      meridian.push(new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r, 0));
    }
    return {
      polarN: makeLatitudeRing(66.56, r),
      polarS: makeLatitudeRing(-66.56, r),
      equator: makeLatitudeRing(0, r),
      meridian,
      axis: [new THREE.Vector3(0, -1.36, 0), new THREE.Vector3(0, 1.36, 0)],
    };
  }, []);

  // Coriolis circulation wind bands scaled by relative spin & retrograde flag
  const windBands = useMemo(() => {
    const dir = geom.retrograde ? -1 : 1;
    const r = 1.036;
    if (geom.relSpin >= 1.8) {
      // Rapid rotator: narrow multi-band zonal jets
      return [
        { lat: 0, arcs: makeWindArcs(0, r, 7, 0.34, -dir), speed: 0.42 * -dir, color: "#38bdf8" },
        { lat: 18, arcs: makeWindArcs(18, r, 7, 0.32, dir), speed: 0.56 * dir, color: "#22d3ee" },
        { lat: -18, arcs: makeWindArcs(-18, r, 7, 0.32, dir), speed: 0.56 * dir, color: "#22d3ee" },
        { lat: 38, arcs: makeWindArcs(38, r, 6, 0.36, -dir), speed: 0.48 * -dir, color: "#60a5fa" },
        { lat: -38, arcs: makeWindArcs(-38, r, 6, 0.36, -dir), speed: 0.48 * -dir, color: "#60a5fa" },
        { lat: 58, arcs: makeWindArcs(58, r, 5, 0.4, dir), speed: 0.38 * dir, color: "#93c5fd" },
        { lat: -58, arcs: makeWindArcs(-58, r, 5, 0.4, dir), speed: 0.38 * dir, color: "#93c5fd" },
      ];
    }
    if (geom.relSpin <= 0.4) {
      // Slow rotator: broad Hadley circulation
      return [
        { lat: 24, arcs: makeWindArcs(24, r, 4, 0.72, -dir), speed: 0.14 * -dir, color: "#38bdf8" },
        { lat: -24, arcs: makeWindArcs(-24, r, 4, 0.72, -dir), speed: 0.14 * -dir, color: "#38bdf8" },
      ];
    }
    // Earth-like 3-cell regime
    return [
      { lat: 14, arcs: makeWindArcs(14, r, 6, 0.42, -dir), speed: 0.24 * -dir, color: "#22d3ee" },
      { lat: -14, arcs: makeWindArcs(-14, r, 6, 0.42, -dir), speed: 0.24 * -dir, color: "#22d3ee" },
      { lat: 45, arcs: makeWindArcs(45, r, 5, 0.46, dir), speed: 0.32 * dir, color: "#38bdf8" },
      { lat: -45, arcs: makeWindArcs(-45, r, 5, 0.46, dir), speed: 0.32 * dir, color: "#38bdf8" },
      { lat: 70, arcs: makeWindArcs(70, r, 4, 0.5, -dir), speed: 0.2 * -dir, color: "#93c5fd" },
      { lat: -70, arcs: makeWindArcs(-70, r, 4, 0.5, -dir), speed: 0.2 * -dir, color: "#93c5fd" },
    ];
  }, [geom.relSpin, geom.retrograde]);

  const solarTidalAngle = useMemo(() => {
    return Math.atan2(sunPosition[2], sunPosition[0]);
  }, [sunPosition]);

  // Individual moon tidal scaling factors (relative to Luna at 384,400 km)
  const moonTidalProfiles = useMemo(() => {
    const moons = planetState.moons || [];
    return moons.map((m, idx) => {
      const ratio = (m.mass_lunar ?? 1.0) / Math.pow((m.semi_major_axis_km ?? 384400) / 384400, 3);
      const stretch = THREE.MathUtils.clamp(0.14 * Math.pow(ratio, 0.45), 0.06, 0.36);
      const incRad = THREE.MathUtils.degToRad(m.inclination_deg ?? 5.145);
      return { id: m.id || idx, name: m.name, stretch, incRad, yawOffset: idx * 0.45 };
    });
  }, [planetState.moons]);

  const hasRocheOrCrossingRisk = useMemo(() => {
    if (physicsSummary?.multi_moon_crossing_risk) return true;
    return Boolean(
      physicsSummary?.moon_breakdowns?.some(
        (mb) => mb.within_roche_limit || mb.beyond_hill_stability
      )
    );
  }, [physicsSummary]);

  const hotspotTilted = useMemo(
    () => hotspots.filter((h) => h.frame === "tilted"),
    [hotspots]
  );
  const hotspotOrbital = useMemo(
    () => hotspots.filter((h) => h.frame === "orbital"),
    [hotspots]
  );

  useFrame((state, delta) => {
    // Animate wind bands
    if (!isPaused && windGroupRef.current) {
      windGroupRef.current.children.forEach((bandGroup, idx) => {
        const band = windBands[idx];
        if (band) {
          bandGroup.rotation.y += band.speed * delta;
        }
      });
    }

    // Orient lunar tidal ellipsoids toward the real-time orbiting moons
    if (moonAnglesRef?.current && lunarBulgeRefs.current) {
      moonTidalProfiles.forEach((profile, idx) => {
        const mesh = lunarBulgeRefs.current[idx];
        if (mesh) {
          const angle = moonAnglesRef.current[idx] ?? -0.58 + idx * 2.1;
          mesh.rotation.y = -(angle - profile.yawOffset);
        }
      });
    }

    // Subtle precession wobble on obliquity instability cone when Moon is absent
    if (!isPaused && stabilityConeRef.current) {
      const wobble = planetState.time_myr >= 10 ? 0.06 : 0.025;
      stabilityConeRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 1.1) * wobble;
    }
  });

  const renderHotspotPin = (spot) => {
    const isSelected = selectedHotspotId === spot.id;
    return (
      <group key={spot.id} position={spot.position}>
        <Html center distanceFactor={6} zIndexRange={[10, 0]}>
          <button
            type="button"
            className={`cosmix-hotspot-pin ${isSelected ? "is-selected" : ""} is-${spot.confidence}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectHotspot(isSelected ? null : spot.id);
            }}
            title={spot.title}
          >
            <span className="cosmix-hotspot-dot" />
            <span className="cosmix-hotspot-text">{spot.shortLabel}</span>
          </button>
        </Html>
      </group>
    );
  };

  return (
    <group scale={radiusScale}>
      {/* Tilted Earth-frame overlays */}
      <group rotation={[0, 0, tiltRadians]}>
        {activeLayers.climateZones && (
          <group>
            <Line points={climateRings.polarN} color="#67e8f9" transparent opacity={0.72} lineWidth={1.5} />
            <Line points={climateRings.polarS} color="#67e8f9" transparent opacity={0.72} lineWidth={1.5} />
            {climateRings.tropicN && (
              <Line points={climateRings.tropicN} color="#fbbf24" transparent opacity={0.45} lineWidth={1.1} />
            )}
            {climateRings.tropicS && (
              <Line points={climateRings.tropicS} color="#fbbf24" transparent opacity={0.45} lineWidth={1.1} />
            )}
            <Line points={climateRings.equator} color="#94a3b8" transparent opacity={0.28} lineWidth={1} />
          </group>
        )}

        {activeLayers.windLayer && (
          <group ref={windGroupRef}>
            {windBands.map((band, bIdx) => (
              <group key={`${band.lat}-${bIdx}`}>
                {band.arcs.map((pts, aIdx) => (
                  <Line
                    key={aIdx}
                    points={pts}
                    color={band.color}
                    transparent
                    opacity={0.58}
                    lineWidth={1.3}
                  />
                ))}
              </group>
            ))}
          </group>
        )}

        {activeLayers.stabilityLayer && geom.totalLunarMass < 0.15 && (
          <group ref={stabilityConeRef}>
            <mesh position={[0, 1.38, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[planetState.time_myr >= 10 ? 0.36 : 0.22, 0.56, 28, 1, true]} />
              <meshBasicMaterial
                color={planetState.time_myr >= 10 ? "#fbbf24" : "#38bdf8"}
                transparent
                opacity={planetState.time_myr >= 10 ? 0.24 : 0.14}
                wireframe
                depthWrite={false}
              />
            </mesh>
          </group>
        )}

        {activeLayers.hotspots && hotspotTilted.map(renderHotspotPin)}
      </group>

      {/* Orbital-plane Tidal Envelope & Roche warning */}
      {activeLayers.tidalLayer && (
        <group>
          {/* Solar tidal component (~0.31x baseline, always present) */}
          <mesh rotation={[0, -solarTidalAngle, 0]} scale={[1.11, 0.99, 0.99]}>
            <sphereGeometry args={[1.055, 40, 24]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={geom.moonCount === 0 ? 0.13 : 0.055}
              wireframe
              depthWrite={false}
            />
          </mesh>

          {/* Lunar tidal ellipsoids tracking each orbiting Moon */}
          {moonTidalProfiles.map((profile, idx) => (
            <group key={profile.id} rotation={[profile.incRad, profile.yawOffset, 0]}>
              <mesh
                ref={(el) => {
                  lunarBulgeRefs.current[idx] = el;
                }}
                scale={[1.09 + profile.stretch, 0.985, 0.985]}
              >
                <sphereGeometry args={[1.06, 44, 28]} />
                <meshBasicMaterial
                  color={idx === 0 ? "#22d3ee" : "#60a5fa"}
                  transparent
                  opacity={0.14}
                  wireframe
                  depthWrite={false}
                />
              </mesh>
            </group>
          ))}

          {hasRocheOrCrossingRisk && (
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.65, 1.69, 96]} />
              <meshBasicMaterial
                color="#f87171"
                side={THREE.DoubleSide}
                transparent
                opacity={0.48}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Baseline 23.4° Reference Ghost Overlay */}
      {activeLayers.baselineGhost && (
        <group rotation={[0, 0, baseTiltRadians]}>
          <Line points={baselineGhost.axis} color="#94a3b8" transparent opacity={0.38} lineWidth={1} />
          <Line points={baselineGhost.equator} color="#94a3b8" transparent opacity={0.28} lineWidth={1} />
          <Line points={baselineGhost.meridian} color="#94a3b8" transparent opacity={0.22} lineWidth={1} />
          <Line points={baselineGhost.polarN} color="#cbd5e1" transparent opacity={0.35} lineWidth={1} />
          <Line points={baselineGhost.polarS} color="#cbd5e1" transparent opacity={0.35} lineWidth={1} />
        </group>
      )}

      {/* Orbital-frame hotspots */}
      {activeLayers.hotspots && hotspotOrbital.map(renderHotspotPin)}
    </group>
  );
}
