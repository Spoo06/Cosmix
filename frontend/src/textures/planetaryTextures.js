import * as THREE from "three";

let cachedTextures = null;

function configureTexture(tex, colorSpace = THREE.SRGBColorSpace) {
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Progressively upgrades a base Texture in-place once a higher-resolution image loads,
 * preserving instant startup with zero material recompilation.
 */
function loadProgressiveTexture(loader, baseUrl, hiResUrl, colorSpace = THREE.SRGBColorSpace) {
  const tex = configureTexture(loader.load(baseUrl), colorSpace);
  if (hiResUrl) {
    const hiImg = new Image();
    hiImg.crossOrigin = "anonymous";
    hiImg.onload = async () => {
      try {
        if (typeof hiImg.decode === "function") {
          await hiImg.decode();
        }
      } catch {
        // Fallback to direct swap if decode() rejects
      }
      tex.image = hiImg;
      tex.needsUpdate = true;
    };
    hiImg.src = hiResUrl;
  }
  return tex;
}

/**
 * Converts a specular mask (white = ocean, black = land) into a clean PBR roughness map
 * and simultaneously removes 8x8 JPEG DCT block noise from earthNormal over open oceans.
 */
function buildOceanCleanMaps(specularUrl, normalUrl) {
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = 1024;
  roughCanvas.height = 512;
  const roughCtx = roughCanvas.getContext("2d");
  roughCtx.fillStyle = "#e6e6e6";
  roughCtx.fillRect(0, 0, 1024, 512);
  const earthRoughness = configureTexture(new THREE.CanvasTexture(roughCanvas), THREE.NoColorSpace);

  const normCanvas = document.createElement("canvas");
  normCanvas.width = 1024;
  normCanvas.height = 512;
  const normCtx = normCanvas.getContext("2d");
  normCtx.fillStyle = "#8080ff";
  normCtx.fillRect(0, 0, 1024, 512);
  const earthNormal = configureTexture(new THREE.CanvasTexture(normCanvas), THREE.NoColorSpace);

  const loadImg = (src) =>
    new Promise((res, rej) => {
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = src;
    });

  Promise.all([loadImg(specularUrl), loadImg(normalUrl)])
    .then(([specImg, normImg]) => {
      const w = Math.min(1024, specImg.width);
      const h = Math.min(512, specImg.height);
      roughCanvas.width = w;
      roughCanvas.height = h;
      roughCtx.drawImage(specImg, 0, 0, w, h);
      const specData = roughCtx.getImageData(0, 0, w, h);
      const spx = specData.data;

      normCanvas.width = w;
      normCanvas.height = h;
      normCtx.drawImage(normImg, 0, 0, w, h);
      const normData = normCtx.getImageData(0, 0, w, h);
      const npx = normData.data;

      for (let i = 0; i < spx.length; i += 4) {
        const spec = spx[i] / 255; // 1 = ocean, 0 = land
        const oceanMask = spec > 0.58 ? 1.0 : spec < 0.22 ? 0.0 : (spec - 0.22) / 0.36;
        const rough = Math.round((0.90 - oceanMask * 0.66) * 255);
        spx[i] = rough;
        spx[i + 1] = rough;
        spx[i + 2] = rough;
        spx[i + 3] = 255;

        // Suppress JPEG DCT blocks in normal map over open water while keeping land relief crisp
        if (oceanMask > 0.01) {
          const flat = oceanMask * 0.96;
          npx[i] = Math.round(npx[i] * (1 - flat) + 128 * flat);
          npx[i + 1] = Math.round(npx[i + 1] * (1 - flat) + 128 * flat);
          npx[i + 2] = Math.round(npx[i + 2] * (1 - flat) + 255 * flat);
        }
      }
      roughCtx.putImageData(specData, 0, 0);
      normCtx.putImageData(normData, 0, 0);
      earthRoughness.needsUpdate = true;
      earthNormal.needsUpdate = true;
    })
    .catch(() => {});

  return { earthRoughness, earthNormal };
}

/**
 * Extracts global elevation (Red channel) from Three.js packed earth_bump_roughness_clouds_4096.jpg
 * into a compact 1024x512 grayscale displacement texture for close-zoom 3D mountain relief.
 */
function buildEarthElevationMap(packedUrl) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#202020";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const elev = px[i]; // Red channel holds topography height
      px[i] = elev;
      px[i + 1] = elev;
      px[i + 2] = elev;
      px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = packedUrl;
  return tex;
}

/**
 * Derives a crisp Sobel normal map from lunar LRO albedo so Moon craters cast realistic shadows.
 */
function buildLunarNormalMap(moonUrl) {
  const sizeW = 1024;
  const sizeH = 512;
  const canvas = document.createElement("canvas");
  canvas.width = sizeW;
  canvas.height = sizeH;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#8080ff";
  ctx.fillRect(0, 0, sizeW, sizeH);

  const tex = configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    const tmp = document.createElement("canvas");
    tmp.width = sizeW;
    tmp.height = sizeH;
    const tctx = tmp.getContext("2d");
    tctx.drawImage(img, 0, 0, sizeW, sizeH);
    const src = tctx.getImageData(0, 0, sizeW, sizeH).data;
    const dst = ctx.createImageData(sizeW, sizeH);
    const out = dst.data;

    const lum = (x, y) => {
      const wx = ((x % sizeW) + sizeW) % sizeW;
      const wy = Math.max(0, Math.min(sizeH - 1, y));
      const idx = (wy * sizeW + wx) * 4;
      return (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
    };

    const strength = 2.8;
    for (let y = 0; y < sizeH; y++) {
      for (let x = 0; x < sizeW; x++) {
        const tl = lum(x - 1, y - 1);
        const t = lum(x, y - 1);
        const tr = lum(x + 1, y - 1);
        const l = lum(x - 1, y);
        const r = lum(x + 1, y);
        const bl = lum(x - 1, y + 1);
        const b = lum(x, y + 1);
        const br = lum(x + 1, y + 1);

        const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        const dz = 1.0;
        const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        const idx = (y * sizeW + x) * 4;
        out[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        out[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        out[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        out[idx + 3] = 255;
      }
    }
    ctx.putImageData(dst, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = moonUrl;
  return tex;
}

/**
 * Progressively upgrades 1K cloud texture using the 4K Blue channel of
 * earth_bump_roughness_clouds_4096.jpg for sharp close-zoom cloud formations.
 */
function loadProgressiveClouds(loader, baseUrl, packed4kUrl) {
  const tex = configureTexture(loader.load(baseUrl), THREE.SRGBColorSpace);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = async () => {
    try {
      if (typeof img.decode === "function") await img.decode();
    } catch {}
    const w = 2048;
    const h = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const c = px[i + 2]; // Blue channel holds global cloud cover
      px[i] = c;
      px[i + 1] = c;
      px[i + 2] = c;
      px[i + 3] = c;
    }
    ctx.putImageData(data, 0, 0);
    tex.image = canvas;
    tex.needsUpdate = true;
  };
  img.src = packed4kUrl;
  return tex;
}

/**
 * Loads progressive 2K -> 4K NASA Blue Marble / Black Marble, 2K SDO Sun,
 * and 2K LRO Moon textures from local /textures/ assets.
 */
export function getRealPlanetaryTextures() {
  if (cachedTextures) return cachedTextures;

  const loader = new THREE.TextureLoader();

  const earthDay = loadProgressiveTexture(
    loader,
    "/textures/earth_day.jpg",
    "/textures/earth_day_4096.jpg",
    THREE.SRGBColorSpace
  );
  const { earthRoughness, earthNormal } = buildOceanCleanMaps(
    "/textures/earth_specular.jpg",
    "/textures/earth_normal.jpg"
  );
  const earthSpecular = configureTexture(loader.load("/textures/earth_specular.jpg"), THREE.NoColorSpace);
  const earthBump = buildEarthElevationMap("/textures/earth_bump_roughness_clouds_4096.jpg");
  const earthClouds = loadProgressiveClouds(
    loader,
    "/textures/earth_clouds.png",
    "/textures/earth_bump_roughness_clouds_4096.jpg"
  );
  const earthNight = loadProgressiveTexture(
    loader,
    "/textures/earth_lights.png",
    "/textures/earth_night_4096.jpg",
    THREE.SRGBColorSpace
  );
  const moonColor = loadProgressiveTexture(
    loader,
    "/textures/moon_color.jpg",
    "/textures/moon_2k.jpg",
    THREE.SRGBColorSpace
  );
  const moonNormal = buildLunarNormalMap("/textures/moon_2k.jpg");
  const sunColor = configureTexture(loader.load("/textures/sun_2k.jpg"), THREE.SRGBColorSpace);

  cachedTextures = {
    earthDay,
    earthNormal,
    earthSpecular,
    earthRoughness,
    earthBump,
    earthClouds,
    earthNight,
    moonColor,
    moonNormal,
    moonBump: moonColor,
    sunColor,
  };

  return cachedTextures;
}
