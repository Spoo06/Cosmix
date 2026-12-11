import * as THREE from "three";

let cachedSurfaceTextures = null;

function hash2Periodic(ix, iy, period) {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const n = Math.sin(px * 127.1 + py * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableNoise(u, v, freq) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2Periodic(ix, iy, freq);
  const b = hash2Periodic(ix + 1, iy, freq);
  const c = hash2Periodic(ix, iy + 1, freq);
  const d = hash2Periodic(ix + 1, iy + 1, freq);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u, v, baseFreq, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileableNoise(u, v, freq);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function heightFieldToNormalCanvas(height, size, strength = 2.6) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const px = img.data;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      px[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      px[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      px[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function toTiledTexture(canvas, colorSpace = THREE.NoColorSpace, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildWaterNormalMap(size = 256) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Directional wind waves + cross-swell + fine capillary ripples
      const w1 = Math.sin((u * 3 + v * 2) * Math.PI * 2) * 0.16;
      const w2 = Math.sin((u * 5 - v * 4) * Math.PI * 2 + 1.1) * 0.11;
      const f1 = tileableFbm(u, v, 8, 4) * 0.55;
      const f2 = tileableFbm(u + 0.37, v + 0.61, 16, 3) * 0.25;
      height[y * size + x] = w1 + w2 + f1 + f2;
    }
  }
  const normalCanvas = heightFieldToNormalCanvas(height, size, 3.4);
  return toTiledTexture(normalCanvas, THREE.NoColorSpace, 1);
}

function buildRockDetailMaps(size = 256) {
  const height = new Float32Array(size * size);
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext("2d");
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = Math.sin((v * 12 + tileableFbm(u, v, 4, 3) * 1.8) * Math.PI * 2) * 0.25;
      const grain = tileableFbm(u, v, 8, 5);
      const cracks = 1.0 - Math.abs(tileableFbm(u + 0.2, v + 0.5, 6, 4) * 2.0 - 1.0);
      const h = grain * 0.65 + cracks * 0.35 + strata * 0.22;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const r = Math.round(THREE.MathUtils.clamp(0.72 + (0.5 - cracks) * 0.24, 0.45, 0.96) * 255);
      roughImg.data[idx] = r;
      roughImg.data[idx + 1] = r;
      roughImg.data[idx + 2] = r;
      roughImg.data[idx + 3] = 255;
    }
  }
  roughCtx.putImageData(roughImg, 0, 0);

  return {
    rockNormal: toTiledTexture(heightFieldToNormalCanvas(height, size, 3.8), THREE.NoColorSpace, 14),
    rockRoughness: toTiledTexture(roughCanvas, THREE.NoColorSpace, 14),
  };
}

function buildIceNormalMap(size = 256) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fractures = 1.0 - Math.abs(tileableFbm(u, v, 6, 4) * 2.0 - 1.0);
      const frost = tileableFbm(u + 0.4, v + 0.2, 16, 3);
      height[y * size + x] = fractures * 0.6 + frost * 0.4;
    }
  }
  return toTiledTexture(heightFieldToNormalCanvas(height, size, 2.5), THREE.NoColorSpace, 6);
}

function buildSandNormalMap(size = 256) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ripple = Math.sin((u * 14 + tileableFbm(u, v, 4, 3) * 1.4) * Math.PI * 2) * 0.35;
      const grain = tileableFbm(u, v, 16, 3) * 0.3;
      height[y * size + x] = ripple + grain;
    }
  }
  return toTiledTexture(heightFieldToNormalCanvas(height, size, 2.2), THREE.NoColorSpace, 16);
}

function buildLeafClusterTexture(size = 512) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Draw twigs radiating from center
  ctx.strokeStyle = "#3f2e1e";
  ctx.lineWidth = 4;
  for (let b = 0; b < 7; b++) {
    const ang = (b / 7) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    const len = size * (0.28 + rand() * 0.14);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.lineTo(size * 0.5 + Math.cos(ang) * len, size * 0.5 + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Draw 68 overlapping botanical tropical leaves with midribs
  for (let i = 0; i < 68; i++) {
    const r = Math.pow(rand(), 0.65) * size * 0.36;
    const theta = rand() * Math.PI * 2;
    const cx = size * 0.5 + Math.cos(theta) * r;
    const cy = size * 0.5 + Math.sin(theta) * r;
    const leafLen = size * (0.09 + rand() * 0.08);
    const leafWid = leafLen * (0.34 + rand() * 0.12);
    const rot = theta + (rand() - 0.5) * 1.1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const g = Math.round(92 + rand() * 68);
    const rCol = Math.round(28 + rand() * 36);
    const bCol = Math.round(24 + rand() * 24);
    ctx.fillStyle = `rgb(${rCol},${g},${bCol})`;

    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.5, 0);
    ctx.quadraticCurveTo(0, -leafWid, leafLen * 0.5, 0);
    ctx.quadraticCurveTo(0, leafWid, -leafLen * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Leaf midrib vein
    ctx.strokeStyle = `rgba(${rCol + 30},${Math.min(255, g + 35)},${bCol + 15},0.55)`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.45, 0);
    ctx.lineTo(leafLen * 0.45, 0);
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildBarkTextures(size = 256) {
  const height = new Float32Array(size * size);
  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext("2d");
  const diffImg = diffCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Vertical bark furrows + lichen/moss patches
      const furrow = Math.sin((u * 14 + tileableFbm(u, v, 4, 3) * 1.6) * Math.PI * 2) * 0.5 + 0.5;
      const grain = tileableFbm(u * 2, v, 8, 4);
      const h = furrow * 0.65 + grain * 0.35;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const shade = 0.45 + h * 0.55;
      diffImg.data[idx] = Math.round(78 * shade);
      diffImg.data[idx + 1] = Math.round(58 * shade);
      diffImg.data[idx + 2] = Math.round(42 * shade);
      diffImg.data[idx + 3] = 255;
    }
  }
  diffCtx.putImageData(diffImg, 0, 0);

  return {
    barkAlbedo: toTiledTexture(diffCanvas, THREE.SRGBColorSpace, 2),
    barkNormal: toTiledTexture(heightFieldToNormalCanvas(height, size, 4.0), THREE.NoColorSpace, 2),
  };
}

export function getSurfaceTextures() {
  if (cachedSurfaceTextures) return cachedSurfaceTextures;
  const loader = new THREE.TextureLoader();

  // Real downloaded photographic ocean normal map & grass/foliage texture
  const realWaterNormal = loader.load("/textures/waternormals.jpg");
  realWaterNormal.wrapS = THREE.RepeatWrapping;
  realWaterNormal.wrapT = THREE.RepeatWrapping;
  realWaterNormal.anisotropy = 8;

  const realGrassAlbedo = loader.load("/textures/grass_diff.jpg");
  realGrassAlbedo.colorSpace = THREE.SRGBColorSpace;
  realGrassAlbedo.wrapS = THREE.RepeatWrapping;
  realGrassAlbedo.wrapT = THREE.RepeatWrapping;
  realGrassAlbedo.repeat.set(18, 18);
  realGrassAlbedo.anisotropy = 8;

  const rock = buildRockDetailMaps(256);
  const bark = buildBarkTextures(256);
  cachedSurfaceTextures = {
    waterNormal: realWaterNormal,
    grassAlbedo: realGrassAlbedo,
    rockNormal: rock.rockNormal,
    rockRoughness: rock.rockRoughness,
    iceNormal: buildIceNormalMap(256),
    sandNormal: buildSandNormalMap(256),
    leafClusterTex: buildLeafClusterTexture(512),
    barkAlbedo: bark.barkAlbedo,
    barkNormal: bark.barkNormal,
  };
  return cachedSurfaceTextures;
}
