// Simplified equilibrium-tide model. Forcing ∝ mass / distance³ (Moon = 0.69, Sun = 0.31,
// the same coefficients planetDefaults.js uses). 0.78 m of open-ocean range per forcing unit
// reproduces the textbook ~0.54 m lunar and ~0.25 m solar equilibrium tides.
const M_PER_UNIT = 0.78;
export const BEACH_SLOPE = 0.01; // assumed 1:100 shore

export function computeTides(planetState, angles = [], sunAngle = 0) {
  const sunK = 0.31 / Math.pow(planetState.orbit?.semi_major_axis_au ?? 1, 3);
  const bodies = (planetState.moons || []).map((m, i) => {
    const e = m.eccentricity ?? 0.0549;
    const t = angles[i] ?? -0.58 + i * 2.1;
    const rOverA = (1 - e * e) / (1 + e * Math.cos(t)); // same ellipse MoonModel draws
    const a = (m.semi_major_axis_km ?? 384400) / 384400;
    const k = (0.69 * (m.mass_lunar ?? 1)) / Math.pow(a, 3);
    return { name: m.name, k, now: k / Math.pow(rOverA, 3), theta: t - i * 0.45 };
  });
  bodies.push({ name: "Sun", k: sunK, now: sunK, theta: sunAngle });

  const forcing = bodies.reduce((s, b) => s + b.k, 0);
  const x = bodies.reduce((s, b) => s + b.now * Math.cos(2 * b.theta), 0);
  const y = bodies.reduce((s, b) => s + b.now * Math.sin(2 * b.theta), 0);
  const range = M_PER_UNIT * Math.hypot(x, y);
  const largest = Math.max(...bodies.map((b) => b.k));
  return {
    bodies,
    forcing,
    range, // high-to-low at the equator for the current geometry
    springRange: M_PER_UNIT * forcing,
    neapRange: M_PER_UNIT * Math.max(0, 2 * largest - forcing),
    intertidalWidth: range / BEACH_SLOPE,
    // water height (m) relative to mean sea level at longitude lon (radians)
    height: (lon) => (range / 2) * Math.cos(2 * lon - Math.atan2(y, x)),
  };
}
