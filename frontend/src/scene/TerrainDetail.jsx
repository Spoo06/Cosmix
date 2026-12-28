import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

export const season = { uSnow: { value: 0 }, uDry: { value: 0 } };

const NOISE = `
  uniform float uSnow, uDry;
  varying vec3 vDetailPos;
  float dh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float dn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x), mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x), f.y),
               mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x), mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x), f.y), f.z); }`;

function addDetail(mat) {
  if (mat.userData.detail || !mat.isMeshStandardMaterial || mat.transparent) return;
  if (mat.customProgramCacheKey && mat.customProgramCacheKey() !== "") return;
  mat.userData.detail = true;
  const previous = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, season);
    shader.vertexShader = "varying vec3 vDetailPos;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
       vec4 dp = vec4(transformed, 1.0);
       #ifdef USE_INSTANCING
         dp = instanceMatrix * dp;
       #endif
       vDetailPos = (modelMatrix * dp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>" + NOISE)
      // Lightweight distance-faded micro-grain + seasonal snow/dryness without expensive per-pixel derivatives
      .replace("#include <color_fragment>",
        `#include <color_fragment>
         float near = 1.0 - smoothstep(14.0, 56.0, length(vViewPosition));
         float grain = dn(vDetailPos * 0.4) * 0.55 + mix(0.5, dn(vDetailPos * 2.1), near) * 0.45;
         diffuseColor.rgb *= 0.74 + 0.52 * grain;
         float sl = dot(diffuseColor.rgb, vec3(0.3,0.6,0.1));
         diffuseColor.rgb = mix(diffuseColor.rgb, sl*vec3(1.7,1.1,0.5), uDry);
         float su = smoothstep(-0.1, 0.7, dot(normalize(vNormal), viewMatrix[1].xyz));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78,0.82,0.88), uSnow*su);`);
  };
  mat.customProgramCacheKey = () => key() + "-detail-v2";
  mat.needsUpdate = true;
}

/** Adds surface detail to large static meshes (terrain, cliffs, ice); leaves water and animals alone. */
export function TerrainDetail({ regionId }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const apply = () => scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere.radius < (regionId === "arctic" ? 0.9 : 6)) return;
      [].concat(o.material).forEach(addDetail);
    });
    const rafId = requestAnimationFrame(apply);
    const t = setTimeout(apply, 180);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t);
    };
  }, [scene, regionId]);
  return null;
}
