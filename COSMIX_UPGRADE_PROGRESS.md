# COSMIX – Photorealistic Upgrade Progress Tracker

**Repository:** `https://github.com/Spoo06/Cosmix.git`  
**Local Workspace:** `C:\Users\Varsha\.gemini\antigravity\scratch\cosmix`  
**Current Branch / HEAD:** `main` at `876c8fd` (`Update COSMIX project`)

---

## 1. Overall Project Objectives

Transform **COSMIX: Beyond Our Reality** into a photorealistic, geographically accurate planetary exploration and simulation platform comparable to NASA Eyes on the Solar System and Google Earth, while preserving all scientific models (`PlanetState`, `ConsequenceReport`, `ScientificConfidence`), Blender 5.2 integration, MCP tools, Claude AI orchestration, and targeting smooth 60 FPS performance.

---

## 2. Current Architecture

- **Scientific Core (`sim/`)**: Python 3.13 + Pydantic (`schemas.py`, `constants.py`, `orbital.py`, `gravity_tides.py`, `rotation.py`, `axial_tilt.py`, `energy_climate.py`, `consequences.py`, `engine.py`). Note: `sim/regions.py` was removed in upstream commit `876c8fd` and regional indicators currently compute in JS (`frontend/src/state/planetDefaults.js`).
- **Backend & MCP (`backend/`, `mcp_server/`)**: FastAPI (`app.py`), `InProcessMCPBridge` (`mcp_bridge.py`), `ClaudeOrchestrator` (`claude_orchestrator.py`, live Claude disabled by default), 10 controlled MCP tools (`mcp_server/server.py`, `state_store.py`).
- **3D DCC Bridge (`blender_bridge/`)**: Blender 5.2.3 LTS headless CLI (`runner.py`, `scene_cli.py`, `scene_controller.py`), live main-thread `bpy.app.timers` socket addon (`live_addon.py`), plus ecosystem GLB builder (`generate_ecosystems_glb.py`).
- **Interactive Frontend (`frontend/`)**: React 18 + Three.js (`0.170`) + React Three Fiber (`8.17`) + Drei (`9.117`) + Vite 6 + WebXR (`XRBridge.jsx`), supporting Orbit Mode, Consequence Visualization Mode (`EarthConsequenceLayers.jsx`), Dual-Earth Comparison (`ComparisonView.jsx`), and 5 Surface Biomes (`SurfaceEnvironment.jsx`, `surfaceBiomes.jsx`, `wildlifeModels.jsx`).

---

## 3. Upgrade Phase Status

| Phase | Scope | Status |
|---|---|---|
| **Inspection & Planning** | Pull `origin/main` (`876c8fd`), audit architecture & assets, write progress tracker & Phase 1 plan | **Completed** |
| **Phase 1 – Earth Rendering** | 4K NASA Blue Marble/Black Marble, elevation displacement, clouds + surface cloud shadows, Rayleigh/Mie atmosphere, day/night terminator, FPS/console verification | **Planned (Drafted in working tree — awaiting verification & polish)** |
| **Phase 2 – Real Geographical Terrain** | Wire real Mapzen Terrarium DEM (`*_dem.png`) + Sentinel-2 satellite imagery (`*_sat.jpg`) into all 5 biomes with GPU climate uniforms | **Assets staged; code pending** |
| **Phase 3 – Sun, Moon & Planetary Realism** | 3D SDO granulated Sun + corona, LRO 2K Moon + Sobel crater normal map, planetary proportions & lighting verification | **Drafted in working tree — awaiting Phase 3 testing** |
| **Phase 4 – Realistic Ecosystems** | Wire animated GLB birds (`Parrot.glb`, `Stork.glb`, `Flamingo.glb`) + Blender-sculpted wildlife/flora GLBs into `wildlifeModels.jsx` & `surfaceBiomes.jsx` | **GLB assets staged; integration pending** |
| **Phase 5 – Camera & Exploration** | Smooth space-to-surface descent (`flyToSurface`), exact coordinate alignment, progressive terrain loading, return-to-orbit transition | **Hook drafted in `CameraControls.jsx`; `App.jsx` wiring pending** |
| **Phase 6 – Existing COSMIX Experiments** | Verify all 6 experiments, Build Your Own Earth, Consequence Mapping, Dual Comparison, and restore Python-backed regional sync (`sim/regions.py`) | **Pending** |
| **Phase 7 – Performance Optimization** | GPU wave shader (`RealisticWater.jsx` drafted), LOD, lazy loading, `.dispose()` cleanup, adaptive quality preset, measured FPS & memory benchmarks | **Drafted; benchmarking pending** |

---

## 4. Files Added / Modified in Working Tree (Uncommitted, Pre-Verification)

- **Modified:**
  - `ASSET_INVENTORY.md` — Documented 4K Earth, 2K Sun/Moon, Terrarium DEM, Sentinel-2, and GLB assets + licenses.
  - `frontend/src/textures/planetaryTextures.js` — Progressive 2K→4K Earth day/night loading, elevation heightmap extraction, 2K Sun, 2K Moon + Sobel crater normal map.
  - `frontend/src/scene/EarthModel.jsx` — Far (`72×54`) / Near (`160×128`) LOD geometry + `displacementMap` topographic relief.
  - `frontend/src/scene/SpaceEnvironment.jsx` — 3D rotating Sun sphere (`sun_2k.jpg`) with granulation & limb-darkening shader + corona.
  - `frontend/src/scene/MoonModel.jsx` — LRO 2K albedo + crater normal map.
  - `frontend/src/scene/RealisticWater.jsx` — Replaced per-frame CPU vertex/normal loop with GPU vertex-shader Gerstner waves + analytical normals + `.dispose()`.
  - `frontend/src/scene/CameraControls.jsx` — Added `flyToSurface` transition support (`minDistance={1.12}`).
  - `frontend/src/state/planetDefaults.js` — Aligned 5 `GEOGRAPHICAL_LOCATIONS` to real DEM coordinates.
- **Added (untracked):**
  - `blender_bridge/generate_ecosystems_glb.py`
  - `frontend/public/textures/{earth_day_4096.jpg, earth_night_4096.jpg, earth_bump_roughness_clouds_4096.jpg, sun_2k.jpg, moon_2k.jpg}`
  - `frontend/public/regions/{arctic,himalayas,amazon,indian_ocean,pacific_coast}_{dem.png,sat.jpg}`
  - `frontend/public/models/{Parrot,Stork,Flamingo,polar_bear,jaguar,sea_turtle,reef_fish,tropical_tree,alpine_pine}.glb`
  - `frontend/src/textures/regionDemLoader.js`
  - `frontend/src/utils/perfMonitor.jsx`

---

## 5. Assets & Data Sources Used

- **NASA Visible Earth / Three.js (Public Domain / MIT)**: 2K & 4K Earth day albedo, night city lights, normal, specular, packed elevation/roughness/clouds, cloud alpha.
- **Solar System Scope (CC-BY 4.0, NASA SDO & LRO derived)**: `sun_2k.jpg`, `moon_2k.jpg`.
- **Mapzen / Tilezen Terrain Tiles on AWS Open Data (SRTM, ArcticDEM, GEBCO)**: 256×256 real Terrarium elevation PNGs for Everest/Khumbu (`4,337–8,741 m`), Manaus (`-81–140 m`), Kongsfjorden (`1–792 m`), Ari Atoll (`-607–58 m`), and Big Sur (`-8–1,164 m`).
- **EOX::Maps Sentinel-2 Cloudless 2021 (CC-BY 4.0)**: Matching 256×256 satellite imagery tiles for all 5 regions.
- **Three.js MIT/CC-BY Models & Local Blender 5.2 GLBs**: `Parrot.glb`, `Stork.glb`, `Flamingo.glb`, plus 6 organic wildlife/tree GLBs.

---

## 6. Known Bugs & Gaps

1. **Phase 1 gaps**: `EarthModel.jsx` needs subtle cloud-layer shadow attenuation on the day surface, normal/displacement tuning against seam artifacts, and `PerfSampler` mounted in `PlanetaryScene.jsx` for FPS/memory verification.
2. **Phase 2 gap**: `regionDemLoader.js` is not yet wired into `surfaceBiomes.jsx` (which still uses synthetic noise terrain).
3. **Phase 4 gap**: `wildlifeModels.jsx` still renders primitive capsules/boxes instead of loading the staged `.glb` models.
4. **Phase 5 gap**: `App.jsx` switches immediately to `"surface"` on location click instead of triggering smooth `flyToSurface` orbital descent.
5. **Architecture gap**: `sim/regions.py` was removed in `876c8fd`, leaving `planetDefaults.js` computing regional temperature estimates locally in JS.
6. **Git noise**: `assets/glb/*.glb` shows dirty timestamps from test runs (`266,412` bytes unchanged).

---

## 7. Performance Baseline

- **Python Suite (`876c8fd`)**: `26/26` tests passing (`93.16s`, includes Blender 5.2 subprocess tests).
- **Frontend Build (`876c8fd`)**: `vite build` passed (`636` modules, `17.84s`).
- **Browser FPS & Memory**: *Not yet measured* — to be measured with headless Chrome/Edge + `PerfSampler` during Phase 1 verification.

---

## 8. Exact Next Step: Phase 1 Plan (Earth Rendering)

1. Polish [EarthModel.jsx](file:///C:/Users/Varsha/.gemini/antigravity/scratch/cosmix/frontend/src/scene/EarthModel.jsx):
   - Add subtle cloud-shadow projection onto Earth's lit surface (using `earthClouds` shifted slightly along `sunDir`).
   - Verify 4K progressive `earthDay` / `earthNight` / `earthBump` displacement + ocean specular reflections + Rayleigh/Mie twilight glow + axial tilt/rotation.
   - Mount `PerfSampler` in [PlanetaryScene.jsx](file:///C:/Users/Varsha/.gemini/antigravity/scratch/cosmix/frontend/src/scene/PlanetaryScene.jsx) to measure FPS & memory at orbital & close zoom levels.
2. Run `npm run build` and headless Edge/Chrome verification on `http://127.0.0.1:5173/` (check zero console errors, 4K texture load, close-zoom LOD switch, FPS & heap memory).
3. Run Python test suite to ensure zero regressions.
4. Update `COSMIX_UPGRADE_PROGRESS.md` with measured Phase 1 FPS/results and commit Phase 1 cleanly (leaving later phases cleanly staged or separated).
5. Stop and await approval before Phase 2.
