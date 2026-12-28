// Daily sunlight from latitude, axial tilt and season (standard insolation geometry).
// The snow and dryness amounts derived from it are illustrative visuals, not predictions.
const rad = Math.PI / 180;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const LONGITUDE = { june: 90, equinox: 0, december: 270 };

export function seasonalSun(latDeg = 0, tiltDeg = 23.439, season = "june") {
  const lat = clamp(latDeg, -89.5, 89.5) * rad;
  const dec = Math.asin(Math.sin(tiltDeg * rad) * Math.sin(LONGITUDE[season] * rad));
  const H = Math.acos(clamp(-Math.tan(lat) * Math.tan(dec), -1, 1));
  const insolation = H * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(H);
  return {
    noon: 90 - Math.abs(lat - dec) / rad,
    hoursFraction: H / Math.PI,
    insolation,
    snow: 0.7 * clamp((0.75 - insolation) / 0.5),
    dry: Math.abs(latDeg) < 60 ? clamp((insolation - 1.0) / 0.35) : 0,
  };
}
