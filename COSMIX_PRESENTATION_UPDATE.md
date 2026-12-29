# COSMIX presentation update

This update modifies the existing React/Three.js project in place; it does not replace the application architecture.

## Surface solar response added

- Surface scenes now calculate solar declination from the selected season and current axial tilt.
- A continuous accelerated local solar clock moves the Sun across the sky. At the reference 23.9345-hour rotation period, one visual day takes about 92 seconds; changing the rotation-period slider changes that pace.
- Solar elevation and daylight transition through daytime, twilight, sunset, and night.
- Directional sunlight, ambient/hemisphere illumination, sky shader colours, fog tint, and environment-map intensity respond to solar elevation.
- Solar irradiance is scaled using stellar luminosity divided by orbital distance squared (`L / r²`). The surface HUD displays local solar time, Sun elevation, daylight fraction, and relative solar flux.
- These effects are shared by Arctic, Indian Ocean, Himalayas, Amazon, and Pacific Coast surface scenes. The underwater view retains its underwater lighting.
- The previously requested floating in-world context tags are no longer mounted; geographic markers in the globe scene are untouched.

## Run on Windows

1. Extract this ZIP.
2. Open a terminal in `Cosmix/frontend`.
3. Run `npm install` (do not copy another operating system's `node_modules`).
4. Run `npm run dev`.
5. Open the local URL printed by Vite.

## Presentation check

Open a surface region, select June/Equinox/December, then move the Axial Tilt and Orbital Distance sliders in the left panel. Watch the Sun angle, sky, terrain illumination, shadows, local solar time, and solar-flux readout. Pause/resume using the existing pause control.

## Scientific scope

The solar direction uses standard local solar geometry for latitude, declination, and hour angle. Irradiance follows the inverse-square law. The environment's terrain, clouds, temperature, snow, and ecological appearance remain illustrative visual models unless separately driven by validated physical models. The accelerated local solar clock is for interactive visualization, not real elapsed planetary time.
