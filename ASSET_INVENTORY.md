# COSMIX External Asset Inventory & Attribution

All external textures, elevation datasets, and 3D models bundled in `frontend/public/` are public-domain, CC0, MIT, or CC-BY-4.0 licensed scientific/open-source assets. No restricted or proprietary map tiles are used.

## Planetary & Surface Textures (`frontend/public/textures/`)

| File | Description | Source | License |
|---|---|---|---|
| `earth_day.jpg` | NASA Blue Marble Earth surface albedo (2048×1024) | NASA Visible Earth / Three.js `earth_atmos_2048.jpg` | Public Domain (NASA) / MIT |
| `earth_day_4096.jpg` | High-resolution Earth surface albedo (4096×2048) | NASA Visible Earth / Three.js `earth_day_4096.jpg` | Public Domain (NASA) / MIT |
| `earth_normal.jpg` | Global topography & bathymetry normal map (2048×1024) | Three.js `earth_normal_2048.jpg` | MIT |
| `earth_specular.jpg` | Ocean/continent water-mask specular map (2048×1024) | Three.js `earth_specular_2048.jpg` | MIT |
| `earth_bump_roughness_clouds_4096.jpg` | Packed 4K elevation (R), roughness (G), clouds (B) | NASA Visible Earth / Three.js | Public Domain (NASA) / MIT |
| `earth_clouds.png` | Global atmospheric cloud cover alpha map (1024×512) | NASA Visible Earth / Three.js `earth_clouds_1024.png` | Public Domain (NASA) / MIT |
| `earth_lights.png` / `earth_night_4096.jpg` | NASA Black Marble night-side city lights (2K & 4K) | NASA Earth Observatory / Three.js | Public Domain (NASA) / MIT |
| `moon_color.jpg` / `moon_2k.jpg` | Lunar Reconnaissance Orbiter global albedo (1K & 2K) | NASA LRO / Three.js / Solar System Scope | Public Domain (NASA) / CC-BY-4.0 |
| `sun_2k.jpg` | Solar photosphere granulation texture (2048×1024) | Solar System Scope (derived from NASA SDO) | CC-BY-4.0 |
| `waternormals.jpg` | Tileable ocean surface capillary/wave normal map | Three.js `waternormals.jpg` | MIT |
| `grass_diff.jpg` | Photographic ground vegetation & foliage albedo | Three.js `grasslight-big.jpg` | MIT |

## Real-World Geographical Datasets (`frontend/public/regions/`)

| Files | Region & Coordinates | Source | License |
|---|---|---|---|
| `himalayas_dem.png`, `himalayas_sat.jpg` | Mt. Everest & Khumbu (`27.99°N, 86.93°E`, `z=11/1518/858`) | Mapzen/Tilezen Terrarium (SRTM/Copernicus) & EOX Sentinel-2 Cloudless 2021 | Open Data / CC-BY-4.0 |
| `amazon_dem.png`, `amazon_sat.jpg` | Manaus & Rio Negro Confluence (`3.13°S, 59.98°W`, `z=10/341/520`) | Mapzen/Tilezen Terrarium & EOX Sentinel-2 Cloudless 2021 | Open Data / CC-BY-4.0 |
| `arctic_dem.png`, `arctic_sat.jpg` | Kongsfjorden, Svalbard (`78.90°N, 12.25°E`, `z=10/546/132`) | Mapzen/Tilezen Terrarium (ArcticDEM) & EOX Sentinel-2 Cloudless 2021 | Open Data / CC-BY-4.0 |
| `indian_ocean_dem.png`, `indian_ocean_sat.jpg` | Ari Atoll, Maldives (`3.92°N, 72.85°E`, `z=10/719/500`) | Mapzen/Tilezen Terrarium (SRTM/GEBCO) & EOX Sentinel-2 Cloudless 2021 | Open Data / CC-BY-4.0 |
| `pacific_coast_dem.png`, `pacific_coast_sat.jpg` | Big Sur / Point Sur, CA (`36.32°N, 121.85°W`, `z=11/330/801`) | Mapzen/Tilezen Terrarium & EOX Sentinel-2 Cloudless 2021 | Open Data / CC-BY-4.0 |

## 3D Ecosystem & Wildlife Models (`frontend/public/models/`)

| File | Description | Source | License |
|---|---|---|---|
| `Parrot.glb`, `Stork.glb`, `Flamingo.glb` | Rigged skeletal-animated bird models | Three.js `examples/models/gltf` (Mirada / ro.me) | MIT / CC-BY |
| `polar_bear.glb`, `sea_turtle.glb`, `reef_fish.glb`, `jaguar.glb`, `alpine_pine.glb`, `tropical_tree.glb` | Subdivision-sculpted organic wildlife & flora GLB meshes | Generated locally via COSMIX Blender 5.2 pipeline | Project Asset (COSMIX) |
