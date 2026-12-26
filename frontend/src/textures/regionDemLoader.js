import * as THREE from "three";

const demCache = new Map();
const satCache = new Map();

/**
 * Loads and decodes a Mapzen Terrarium DEM PNG (elevation = (R*256 + G + B/256) - 32768)
 * lazily per region, returning bilinear elevation sampler and stats.
 */
export function loadRegionDem(regionId) {
  if (demCache.has(regionId)) return demCache.get(regionId);

  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, w, h).data;
      const grid = new Float32Array(w * h);
      let minElev = Infinity;
      let maxElev = -Infinity;

      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const elev = px[idx] * 256.0 + px[idx + 1] + px[idx + 2] / 256.0 - 32768.0;
        grid[i] = elev;
        if (elev < minElev) minElev = elev;
        if (elev > maxElev) maxElev = elev;
      }

      const sample = (u, v) => {
        const cu = Math.max(0, Math.min(1, u)) * (w - 1);
        const cv = Math.max(0, Math.min(1, v)) * (h - 1);
        const x0 = Math.floor(cu);
        const y0 = Math.floor(cv);
        const x1 = Math.min(w - 1, x0 + 1);
        const y1 = Math.min(h - 1, y0 + 1);
        const fx = cu - x0;
        const fy = cv - y0;
        const e00 = grid[y0 * w + x0];
        const e10 = grid[y0 * w + x1];
        const e01 = grid[y1 * w + x0];
        const e11 = grid[y1 * w + x1];
        return (e00 * (1 - fx) + e10 * fx) * (1 - fy) + (e01 * (1 - fx) + e11 * fx) * fy;
      };

      resolve({ regionId, width: w, height: h, minElev, maxElev, sample });
    };
    img.onerror = () => reject(new Error(`Failed to load DEM for ${regionId}`));
    img.src = `/regions/${regionId}_dem.png`;
  });

  demCache.set(regionId, promise);
  return promise;
}

/**
 * Lazily loads Sentinel-2 cloudless satellite imagery for the active region.
 */
export function loadRegionSatelliteTexture(regionId) {
  if (satCache.has(regionId)) return satCache.get(regionId);
  const loader = new THREE.TextureLoader();
  const tex = loader.load(`/regions/${regionId}_sat.jpg`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  satCache.set(regionId, tex);
  return tex;
}
