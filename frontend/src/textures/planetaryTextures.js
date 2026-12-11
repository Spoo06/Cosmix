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
 * Converts a specular mask (white = ocean, black = land) into a PBR roughness map
 * (dark = glossy ocean ~0.16, bright = matte land ~0.92).
 */
function buildRoughnessFromSpecular(specularUrl) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  // Default matte until image loads
  ctx.fillStyle = "#e8e8e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace);

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const spec = px[i] / 255; // 1 = ocean, 0 = land
      // Ocean roughness ~0.17, land roughness ~0.91
      const rough = Math.round((0.91 - spec * 0.74) * 255);
      px[i] = rough;
      px[i + 1] = rough;
      px[i + 2] = rough;
      px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = specularUrl;
  return tex;
}

/**
 * Loads real high-resolution NASA Blue Marble / Black Marble / LRO planetary textures
 * from local /textures/ assets for photorealistic Earth and Moon rendering.
 */
export function getRealPlanetaryTextures() {
  if (cachedTextures) return cachedTextures;

  const loader = new THREE.TextureLoader();

  const earthDay = configureTexture(loader.load("/textures/earth_day.jpg"), THREE.SRGBColorSpace);
  const earthNormal = configureTexture(loader.load("/textures/earth_normal.jpg"), THREE.NoColorSpace);
  const earthSpecular = configureTexture(loader.load("/textures/earth_specular.jpg"), THREE.NoColorSpace);
  const earthRoughness = buildRoughnessFromSpecular("/textures/earth_specular.jpg");
  const earthClouds = configureTexture(loader.load("/textures/earth_clouds.png"), THREE.SRGBColorSpace);
  const earthNight = configureTexture(loader.load("/textures/earth_lights.png"), THREE.SRGBColorSpace);
  const moonColor = configureTexture(loader.load("/textures/moon_color.jpg"), THREE.SRGBColorSpace);

  cachedTextures = {
    earthDay,
    earthNormal,
    earthSpecular,
    earthRoughness,
    earthClouds,
    earthNight,
    moonColor,
    moonBump: moonColor,
  };

  return cachedTextures;
}
