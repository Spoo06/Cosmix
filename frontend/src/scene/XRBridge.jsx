import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

/**
 * Enables WebXR on the Three.js WebGLRenderer and registers session lifecycle
 * handlers for both immersive-vr and immersive-ar (passthrough) modes.
 */
export function XRBridge({ onXRReady, onXRStateChange }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    gl.xr.enabled = true;

    const handleSessionStart = () => {
      const session = gl.xr.getSession();
      const mode = session?.environmentBlendMode;
      const isAR = mode === "alpha-blend" || mode === "additive";
      if (isAR) {
        gl.setClearAlpha(0);
        scene.background = null;
      }
      onXRStateChange?.({ active: true, mode: isAR ? "ar" : "vr" });
    };

    const handleSessionEnd = () => {
      gl.setClearAlpha(1);
      onXRStateChange?.({ active: false, mode: null });
    };

    gl.xr.addEventListener("sessionstart", handleSessionStart);
    gl.xr.addEventListener("sessionend", handleSessionEnd);

    const startSession = async (sessionMode) => {
      if (!navigator.xr) {
        throw new Error("WebXR is not supported in this browser. Open on a WebXR-capable headset or browser.");
      }
      const supported = await navigator.xr.isSessionSupported(sessionMode);
      if (!supported) {
        throw new Error(`${sessionMode} is not supported on this device/browser.`);
      }
      const current = gl.xr.getSession();
      if (current) {
        await current.end();
      }
      const sessionInit =
        sessionMode === "immersive-ar"
          ? { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking", "hit-test"] }
          : { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
      const session = await navigator.xr.requestSession(sessionMode, sessionInit);
      await gl.xr.setSession(session);
    };

    const endSession = async () => {
      const current = gl.xr.getSession();
      if (current) await current.end();
    };

    onXRReady?.({ startSession, endSession });

    return () => {
      gl.xr.removeEventListener("sessionstart", handleSessionStart);
      gl.xr.removeEventListener("sessionend", handleSessionEnd);
    };
  }, [gl, scene, onXRReady, onXRStateChange]);

  return null;
}
