import * as THREE from "three";

/**
 * Deterministic 2D/3D procedural planetary texture synthesizer.
 * Generates high-resolution equirectangular Earth (day albedo, ocean roughness,
 * bump relief, night city lights, cloud layer) and cratered Moon textures with
 * zero external network or broken-asset dependencies.
 */

let cachedTextures = null;

function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function fbm3(x, y, z, octaves = 5) {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise3(x * freq, y * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

// Rough terrestrial continental lobes in (lonDeg, latDeg, rx, ry, weight, angleRad)
const CONTINENT_LOBES = [
  // North America
  [-105, 48, 28, 17, 0.92, -0.35],
  [-95, 32, 17, 13, 0.72, 0.2],
  [-132, 60, 18, 9, 0.65, 0.1],
  [-102, 19, 8, 9, 0.52, -0.5],
  // Greenland
  [-42, 72, 14, 9, 0.85, 0.2],
  // South America
  [-61, -8, 17, 15, 0.94, -0.25],
  [-66, -32, 9, 17, 0.82, 0.12],
  // Europe
  [14, 51, 20, 10, 0.78, 0.1],
  [18, 63, 12, 7, 0.66, 0.3],
  [-4, 40, 7, 6, 0.58, 0.0],
  // Africa
  [15, 16, 22, 14, 0.96, 0.05],
  [25, -10, 14, 18, 0.9, -0.1],
  [47, -19, 3.5, 6, 0.54, 0.2], // Madagascar
  // Asia
  [65, 56, 36, 15, 0.92, 0.05],
  [105, 54, 34, 14, 0.9, -0.1],
  [92, 34, 26, 15, 0.98, 0.1], // Tibetan plateau / China
  [78, 20, 10, 11, 0.78, 0.0], // India
  [46, 24, 12, 10, 0.75, -0.2], // Arabia
  [104, 12, 10, 10, 0.6, 0.1], // SE Asia
  [138, 36, 4.5, 8, 0.52, 0.5], // Japan
  [114, 0, 11, 6, 0.45, -0.2], // Maritime SE Asia
  // Australia
  [134, -25, 17, 11, 0.88, -0.1],
  // Antarctica
  [0, -83, 180, 12, 0.95, 0.0],
];

function continentalMask(lonDeg, latDeg) {
  let val = 0;
  for (let i = 0; i < CONTINENT_LOBES.length; i++) {
    const [cx, cy, rx, ry, w, ang] = CONTINENT_LOBES[i];
    let dx = lonDeg - cx;
    if (dx > 180) dx -= 360;
    if (dx < -180) dx += 360;
    const dy = latDeg - cy;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const u = (dx * cosA + dy * sinA) / rx;
    const v = (-dx * sinA + dy * cosA) / ry;
    const d2 = u * u + v * v;
    if (d2 < 2.2) {
      const lobe = w * Math.exp(-d2 * 1.45);
      if (lobe > val) val = lobe;
      else val += lobe * 0.28;
    }
  }
  return Math.min(1.25, val);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function mixRgb(a, b, t) {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function createCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function toTexture(canvas, colorSpace = THREE.SRGBColorSpace) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getPlanetaryTextures() {
  if (cachedTextures) return cachedTextures;

  const w = 1536;
  const h = 768;

  const dayCanvas = createCanvas(w, h);
  const roughCanvas = createCanvas(w, h);
  const bumpCanvas = createCanvas(w, h);
  const nightCanvas = createCanvas(w, h);
  const cloudCanvas = createCanvas(w, h);

  const dayCtx = dayCanvas.getContext("2d");
  const roughCtx = roughCanvas.getContext("2d");
  const bumpCtx = bumpCanvas.getContext("2d");
  const nightCtx = nightCanvas.getContext("2d");
  const cloudCtx = cloudCanvas.getContext("2d");

  const dayImg = dayCtx.createImageData(w, h);
  const roughImg = roughCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const nightImg = nightCtx.createImageData(w, h);
  const cloudImg = cloudCtx.createImageData(w, h);

  const deepOcean = [8, 28, 66];
  const midOcean = [15, 58, 108];
  const shelfOcean = [28, 108, 148];
  const forestColor = [34, 78, 44];
  const savannaColor = [96, 114, 58];
  const desertColor = [178, 152, 106];
  const mountainColor = [110, 106, 98];
  const snowColor = [234, 240, 248];

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const latDeg = 90 - v * 180;
    const latRad = (latDeg * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    const absLat = Math.abs(latDeg);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lonDeg = u * 360 - 180;
      const lonRad = (lonDeg * Math.PI) / 180;

      const sx = cosLat * Math.cos(lonRad);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lonRad);

      const warp = fbm3(sx * 3.1 + 4.2, sy * 3.1, sz * 3.1 - 1.7, 4);
      const detail = fbm3(sx * 9.5 - 2.1, sy * 9.5 + 3.4, sz * 9.5, 5);
      const ridge = 1.0 - Math.abs(fbm3(sx * 7.2, sy * 7.2, sz * 7.2, 4) * 2.0 - 1.0);

      const baseMask = continentalMask(lonDeg + (warp - 0.5) * 18, latDeg + (detail - 0.5) * 12);
      const elevation = baseMask + (detail - 0.5) * 0.42 + (ridge - 0.45) * 0.16;

      const idx = (y * w + x) * 4;
      const seaLevel = 0.46;

      let rgb;
      let roughVal;
      let bumpVal;
      let nightR = 0;
      let nightG = 0;
      let nightB = 0;

      if (elevation < seaLevel) {
        const depth = Math.min(1, (seaLevel - elevation) / 0.38);
        const shelfT = Math.max(0, 1 - depth * 3.6);
        rgb = mixRgb(midOcean, deepOcean, depth);
        rgb = mixRgb(rgb, shelfOcean, shelfT * 0.72);
        // Polar sea ice
        if (absLat > 75 + (detail - 0.5) * 8) {
          rgb = mixRgb(rgb, snowColor, 0.85);
          roughVal = 215;
        } else {
          roughVal = 34; // crisp ocean specular reflection
        }
        bumpVal = 90 - depth * 40;
      } else {
        const landAlt = Math.min(1, (elevation - seaLevel) / 0.65);
        const aridBand = Math.exp(-Math.pow((absLat - 25) / 13, 2));
        const moisture = fbm3(sx * 4.5 + 10, sy * 4.5, sz * 4.5, 3);

        rgb = mixRgb(forestColor, savannaColor, Math.min(1, moisture * 1.15));
        rgb = mixRgb(rgb, desertColor, Math.min(1, aridBand * 0.85 + (1 - moisture) * 0.35));
        if (landAlt > 0.45) {
          rgb = mixRgb(rgb, mountainColor, (landAlt - 0.45) / 0.4);
        }
        if (landAlt > 0.74 || absLat > 68 + (detail - 0.5) * 9) {
          rgb = mixRgb(rgb, snowColor, Math.min(1, (landAlt - 0.65) * 2.5 + (absLat > 70 ? 0.9 : 0)));
        }

        roughVal = 235;
        bumpVal = 128 + landAlt * 125;

        // Coastal / temperate night lights
        if (absLat < 58 && landAlt < 0.38) {
          const cityNoise = fbm3(sx * 24.0, sy * 24.0, sz * 24.0, 3);
          const coastalBoost = landAlt < 0.14 ? 0.14 : 0.0;
          if (cityNoise + coastalBoost > 0.74) {
            const intensity = Math.min(1, (cityNoise + coastalBoost - 0.74) * 5.0);
            nightR = 255 * intensity;
            nightG = 198 * intensity;
            nightB = 115 * intensity;
          }
        }
      }

      dayImg.data[idx] = clampByte(rgb[0]);
      dayImg.data[idx + 1] = clampByte(rgb[1]);
      dayImg.data[idx + 2] = clampByte(rgb[2]);
      dayImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;

      bumpImg.data[idx] = clampByte(bumpVal);
      bumpImg.data[idx + 1] = clampByte(bumpVal);
      bumpImg.data[idx + 2] = clampByte(bumpVal);
      bumpImg.data[idx + 3] = 255;

      nightImg.data[idx] = clampByte(nightR);
      nightImg.data[idx + 1] = clampByte(nightG);
      nightImg.data[idx + 2] = clampByte(nightB);
      nightImg.data[idx + 3] = 255;

      // Swirling cloud layer with zonal Coriolis shear & wispy filaments
      const swirl = Math.sin(latRad * 3.0) * 0.55;
      const cloudMacro = fbm3(
        (sx + swirl * sz) * 4.4 + 12.4,
        sy * 6.8,
        (sz - swirl * sx) * 4.4,
        5
      );
      const cloudWisp = fbm3(sx * 13.5 - 4.1, sy * 15.0, sz * 13.5 + 2.3, 3);
      const cloudField = cloudMacro * 0.72 + cloudWisp * 0.28;
      const cloudAlpha = Math.max(0, (cloudField - 0.50) * 2.5);
      cloudImg.data[idx] = 246;
      cloudImg.data[idx + 1] = 250;
      cloudImg.data[idx + 2] = 255;
      cloudImg.data[idx + 3] = clampByte(cloudAlpha * 238);
    }
  }

  dayCtx.putImageData(dayImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);
  cloudCtx.putImageData(cloudImg, 0, 0);

  // Moon texture (512x256)
  const mw = 512;
  const mh = 256;
  const moonCanvas = createCanvas(mw, mh);
  const moonBumpCanvas = createCanvas(mw, mh);
  const moonCtx = moonCanvas.getContext("2d");
  const moonBumpCtx = moonBumpCanvas.getContext("2d");
  const moonImg = moonCtx.createImageData(mw, mh);
  const moonBumpImg = moonBumpCtx.createImageData(mw, mh);

  for (let y = 0; y < mh; y++) {
    const latRad = ((90 - (y / (mh - 1)) * 180) * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    for (let x = 0; x < mw; x++) {
      const lonRad = ((x / mw) * 360 * Math.PI) / 180;
      const sx = cosLat * Math.cos(lonRad);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lonRad);

      const maria = fbm3(sx * 2.4 + 1.1, sy * 2.4, sz * 2.4, 4);
      const craters = fbm3(sx * 14.0, sy * 14.0, sz * 14.0, 4);
      const micro = fbm3(sx * 32.0, sy * 32.0, sz * 32.0, 2);

      const baseGray = maria > 0.53 ? 112 : 168;
      const shade = baseGray + (craters - 0.5) * 65 + (micro - 0.5) * 28;
      const idx = (y * mw + x) * 4;

      moonImg.data[idx] = clampByte(shade);
      moonImg.data[idx + 1] = clampByte(shade + 2);
      moonImg.data[idx + 2] = clampByte(shade + 5);
      moonImg.data[idx + 3] = 255;

      const bump = 128 + (craters - 0.5) * 140 + (micro - 0.5) * 55;
      moonBumpImg.data[idx] = clampByte(bump);
      moonBumpImg.data[idx + 1] = clampByte(bump);
      moonBumpImg.data[idx + 2] = clampByte(bump);
      moonBumpImg.data[idx + 3] = 255;
    }
  }
  moonCtx.putImageData(moonImg, 0, 0);
  moonBumpCtx.putImageData(moonBumpImg, 0, 0);

  cachedTextures = {
    earthDay: toTexture(dayCanvas, THREE.SRGBColorSpace),
    earthRoughness: toTexture(roughCanvas, THREE.NoColorSpace),
    earthBump: toTexture(bumpCanvas, THREE.NoColorSpace),
    earthNight: toTexture(nightCanvas, THREE.SRGBColorSpace),
    earthClouds: toTexture(cloudCanvas, THREE.SRGBColorSpace),
    moonColor: toTexture(moonCanvas, THREE.SRGBColorSpace),
    moonBump: toTexture(moonBumpCanvas, THREE.NoColorSpace),
  };

  return cachedTextures;
}
