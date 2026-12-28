import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { GEOGRAPHICAL_LOCATIONS } from "../state/planetDefaults";

/**
 * Convert geographic (lat, lon) to SphereGeometry coordinates matching proceduralPlanets.js UV mapping.
 */
export function latLonToSphereVec3(latDeg, lonDeg, radius = 1.016) {
  const theta = THREE.MathUtils.degToRad(90 - latDeg);
  const phi = THREE.MathUtils.degToRad(lonDeg + 180);
  return new THREE.Vector3(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

/**
 * Interactive 3D geographical impact beacons anchored to Earth's rotating surface frame.
 */
export function GlobeMarkers({ onSelectLocation, activeRegionId, visible = true }) {
  if (!visible) return null;

  return (
    <group>
      {GEOGRAPHICAL_LOCATIONS.map((loc) => (
        <SingleMarker
          key={loc.id}
          location={loc}
          isSelected={activeRegionId === loc.id}
          onSelect={onSelectLocation}
        />
      ))}
    </group>
  );
}

function SingleMarker({ location, isSelected, onSelect }) {
  const ringRef = useRef(null);
  const markerRef = useRef(null);
  const [hovered, setHovered] = useState(false);
  const [isVisibleSide, setIsVisibleSide] = useState(true);
  const visibleSideRef = useRef(true);
  const tmpWorldPos = useRef(new THREE.Vector3());
  const tmpNormal = useRef(new THREE.Vector3());
  const tmpToCam = useRef(new THREE.Vector3());

  const { pos, quat } = useMemo(() => {
    const p = latLonToSphereVec3(location.latitude_deg, location.longitude_deg, 1.018);
    const n = p.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    return { pos: p, quat: q };
  }, [location.latitude_deg, location.longitude_deg]);

  useFrame(({ clock, camera }) => {
    if (ringRef.current) {
      const pulse = 1 + 0.18 * Math.sin(clock.getElapsedTime() * 3.2);
      ringRef.current.scale.set(pulse, pulse, 1);
    }
    if (markerRef.current) {
      markerRef.current.getWorldPosition(tmpWorldPos.current);
      tmpNormal.current.copy(tmpWorldPos.current).normalize();
      tmpToCam.current.copy(camera.position).sub(tmpWorldPos.current).normalize();
      const frontFacing = tmpNormal.current.dot(tmpToCam.current) > 0.12;
      if (frontFacing !== visibleSideRef.current) {
        visibleSideRef.current = frontFacing;
        setIsVisibleSide(frontFacing);
      }
    }
  });

  const handleClick = (e) => {
    e.stopPropagation();
    if (!markerRef.current) return;
    const worldPos = new THREE.Vector3();
    markerRef.current.getWorldPosition(worldPos);
    onSelect(location, worldPos);
  };

  return (
    <group ref={markerRef} position={pos} quaternion={quat}>
      {/* Surface pulse ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <ringGeometry args={[0.032, 0.048, 32]} />
        <meshBasicMaterial
          color={hovered || isSelected ? "#67e8f9" : "#22d3ee"}
          side={THREE.DoubleSide}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Vertical beacon stem */}
      <mesh position={[0, 0.038, 0]}>
        <cylinderGeometry args={[0.004, 0.004, 0.07, 8]} />
        <meshBasicMaterial color="#38bdf8" />
      </mesh>

      {/* Clickable beacon head */}
      <mesh
        position={[0, 0.08, 0]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        <sphereGeometry args={[0.024, 16, 16]} />
        <meshBasicMaterial color={hovered ? "#ffffff" : "#22d3ee"} />
      </mesh>

      {isVisibleSide && (
        <Html
          position={[0, 0.135, 0]}
          center
          distanceFactor={3.4}
          zIndexRange={[2, 0]}
          style={{ pointerEvents: "auto" }}
        >
          <button
            type="button"
            className={`cosmix-globe-pin ${hovered || isSelected ? "is-hot" : ""}`}
            onClick={handleClick}
          >
            <span className="cosmix-globe-pin-dot" />
            <span>{location.name}</span>
            <span className="cosmix-globe-pin-cta">Explore</span>
          </button>
        </Html>
      )}
    </group>
  );
}
