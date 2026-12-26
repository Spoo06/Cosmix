import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";

/**
 * Non-intrusive R3F FPS, frame-time, draw-call, and JS heap tracker.
 * Publishes live telemetry to window.__COSMIX_PERF__ and an optional callback
 * without causing per-frame React re-renders.
 */
export function PerfSampler({ onSample }) {
  const { gl } = useThree();
  const stateRef = useRef({ frames: 0, elapsed: 0, lastPush: 0 });

  useFrame((_, delta) => {
    const s = stateRef.current;
    s.frames += 1;
    s.elapsed += delta;
    if (s.elapsed >= 0.75) {
      const fps = Math.round(s.frames / s.elapsed);
      const frameMs = Number(((s.elapsed / s.frames) * 1000).toFixed(1));
      const info = gl.info;
      const heapMb =
        typeof performance !== "undefined" && performance.memory
          ? Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))
          : null;

      const snapshot = {
        fps,
        frameMs,
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        heapMb,
      };
      if (typeof window !== "undefined") {
        window.__COSMIX_PERF__ = snapshot;
      }
      if (onSample) onSample(snapshot);
      s.frames = 0;
      s.elapsed = 0;
    }
  });

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined") {
        delete window.__COSMIX_PERF__;
      }
    };
  }, []);

  return null;
}
