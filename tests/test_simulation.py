"""Unit tests for COSMIX Phase 2 scientific simulation modules."""

import math
import unittest

from pydantic import ValidationError

from sim.axial_tilt import compute_axial_tilt
from sim.energy_climate import compute_energy_and_climate
from sim.engine import run_simulation, simulate_planet
from sim.gravity_tides import compute_gravity_and_tides
from sim.orbital import compute_orbital_mechanics
from sim.rotation import compute_rotation
from sim.schemas import (
    ConfidenceLevel,
    ConsequenceDomain,
    MoonBody,
    OrbitalParameters,
    PhysicalParameters,
    PlanetState,
    RingSystem,
    RotationParameters,
)


class TestOrbitalMechanics(unittest.TestCase):
    def test_keplers_third_law_earth_and_second_planet(self) -> None:
        phys = PhysicalParameters()
        earth_orb = compute_orbital_mechanics(OrbitalParameters(semi_major_axis_au=1.0, eccentricity=0.0167), phys)
        self.assertAlmostEqual(earth_orb.orbital_period_days, 365.256, places=1)
        self.assertAlmostEqual(earth_orb.mean_orbital_velocity_m_s / 1000.0, 29.78, delta=0.1)

        # Earth as 2nd planet (~0.7233 AU, Venus orbit)
        second_orb = compute_orbital_mechanics(
            OrbitalParameters(orbital_position_index=2, semi_major_axis_au=0.7233, eccentricity=0.0068),
            phys,
        )
        self.assertAlmostEqual(second_orb.orbital_period_days, 224.7, delta=0.3)
        self.assertGreater(second_orb.mean_orbital_velocity_m_s, earth_orb.mean_orbital_velocity_m_s)

    def test_orbital_distance_scaling_t_squared_a_cubed(self) -> None:
        phys = PhysicalParameters()
        r1 = compute_orbital_mechanics(OrbitalParameters(semi_major_axis_au=1.0), phys)
        r4 = compute_orbital_mechanics(OrbitalParameters(semi_major_axis_au=4.0), phys)
        # a=4 AU -> T = 4^(3/2) = 8 years
        self.assertAlmostEqual(r4.orbital_period_years / r1.orbital_period_years, 8.0, places=3)


class TestGravityAndTides(unittest.TestCase):
    def test_baseline_earth_gravity_and_escape_velocity(self) -> None:
        state = PlanetState()
        orb = compute_orbital_mechanics(state.orbit, state.physical)
        gt = compute_gravity_and_tides(state.physical, state.orbit, state.moons, orb.hill_sphere_radius_km)
        self.assertAlmostEqual(gt.surface_gravity_m_s2, 9.82, delta=0.05)
        self.assertAlmostEqual(gt.escape_velocity_m_s / 1000.0, 11.186, delta=0.05)
        # Lunar share of equilibrium tidal forcing is ~68-69%
        self.assertAlmostEqual(gt.lunar_tidal_fraction, 0.686, delta=0.02)

    def test_zero_moon_scenario(self) -> None:
        state = PlanetState(moons=[])
        orb = compute_orbital_mechanics(state.orbit, state.physical)
        gt = compute_gravity_and_tides(state.physical, state.orbit, state.moons, orb.hill_sphere_radius_km)
        self.assertEqual(gt.lunar_sum_tidal_acceleration_m_s2, 0.0)
        self.assertAlmostEqual(gt.total_tidal_acceleration_m_s2, gt.solar_tidal_acceleration_m_s2)
        self.assertAlmostEqual(gt.relative_tidal_to_baseline, 0.314, delta=0.02)

    def test_multiple_moon_scenario_and_crossing_detection(self) -> None:
        state = PlanetState(
            moons=[
                MoonBody(id="luna", name="Luna", mass_lunar=1.0, semi_major_axis_km=384400.0),
                MoonBody(id="close", name="InnerMoon", mass_lunar=0.5, semi_major_axis_km=350000.0),
            ]
        )
        orb = compute_orbital_mechanics(state.orbit, state.physical)
        gt = compute_gravity_and_tides(state.physical, state.orbit, state.moons, orb.hill_sphere_radius_km)
        self.assertGreater(gt.relative_tidal_to_baseline, 1.4)
        self.assertAlmostEqual(gt.relative_tidal_to_baseline, 1.454, delta=0.02)
        self.assertTrue(gt.multi_moon_crossing_risk)
        self.assertTrue(any("N-body" in note for note in gt.limitations))


class TestRotationAndAxialTilt(unittest.TestCase):
    def test_rotation_solar_day_and_retrograde_coriolis(self) -> None:
        phys = PhysicalParameters()
        base_rot = compute_rotation(RotationParameters(), phys, orbital_period_days=365.256)
        self.assertIsNotNone(base_rot.solar_day_hours)
        self.assertAlmostEqual(base_rot.solar_day_hours, 24.0, delta=0.01)
        self.assertAlmostEqual(base_rot.coriolis_by_latitude_s_inv[45], 1.031e-4, delta=2e-6)

        fast_rot = compute_rotation(RotationParameters(rotation_period_hours=8.0), phys, orbital_period_days=365.256)
        self.assertGreater(fast_rot.coriolis_by_latitude_s_inv[45], base_rot.coriolis_by_latitude_s_inv[45] * 2.5)
        self.assertEqual(fast_rot.circulation_regime, "rapid_rotator_narrow_multi_band_jets")

        retro_rot = compute_rotation(
            RotationParameters(rotation_period_hours=23.9345, retrograde=True),
            phys,
            orbital_period_days=365.256,
        )
        self.assertLess(retro_rot.coriolis_by_latitude_s_inv[45], 0.0)
        self.assertLess(retro_rot.solar_day_hours, 23.9345)

    def test_axial_tilt_insolation_shifts(self) -> None:
        moons = PlanetState().moons
        zero_tilt = compute_axial_tilt(RotationParameters(axial_tilt_deg=0.0), moons, 365.256, 0.0)
        earth_tilt = compute_axial_tilt(RotationParameters(axial_tilt_deg=23.439), moons, 365.256, 0.0)
        high_tilt = compute_axial_tilt(RotationParameters(axial_tilt_deg=60.0), moons, 365.256, 0.0)

        self.assertAlmostEqual(zero_tilt.seasonal_contrast_ratio_45, 1.0, places=4)
        self.assertLess(zero_tilt.pole_annual_fraction, 1e-3)
        self.assertAlmostEqual(earth_tilt.polar_circle_latitude_deg, 66.561, places=2)
        self.assertGreater(high_tilt.pole_annual_fraction, high_tilt.equator_annual_fraction)


class TestEnergyAndClimate(unittest.TestCase):
    def test_solar_flux_inverse_square_and_equilibrium_temp(self) -> None:
        phys = PhysicalParameters()
        e1 = compute_energy_and_climate(OrbitalParameters(semi_major_axis_au=1.0), phys, None, 23.439, 0.0)
        e05 = compute_energy_and_climate(OrbitalParameters(semi_major_axis_au=0.5), phys, None, 23.439, 0.0)
        e2 = compute_energy_and_climate(OrbitalParameters(semi_major_axis_au=2.0), phys, None, 23.439, 0.0)

        self.assertAlmostEqual(e1.solar_flux_w_m2, 1361.2, delta=2.0)
        self.assertAlmostEqual(e05.solar_flux_w_m2 / e1.solar_flux_w_m2, 4.0, places=3)
        self.assertAlmostEqual(e2.solar_flux_w_m2 / e1.solar_flux_w_m2, 0.25, places=4)
        self.assertAlmostEqual(e1.equilibrium_temp_k, 254.6, delta=0.5)
        self.assertAlmostEqual(e1.estimated_surface_temp_k, 288.0, delta=1.0)

    def test_ring_shadow_cools_and_vacuum_equals_equilibrium(self) -> None:
        phys_vac = PhysicalParameters(atmosphere_pressure_atm=0.0)
        e_vac = compute_energy_and_climate(OrbitalParameters(), phys_vac, None, 23.439, 0.0)
        self.assertAlmostEqual(e_vac.estimated_surface_temp_k, e_vac.equilibrium_temp_k, places=6)

        phys = PhysicalParameters()
        no_ring = compute_energy_and_climate(OrbitalParameters(), phys, None, 23.439, 0.0)
        ringed = compute_energy_and_climate(
            OrbitalParameters(),
            phys,
            RingSystem(inner_radius_earth_radii=1.4, outer_radius_earth_radii=2.8, optical_depth=1.2),
            23.439,
            0.0,
        )
        self.assertLess(ringed.estimated_surface_temp_k, no_ring.estimated_surface_temp_k)


class TestSimulationEngineAndReports(unittest.TestCase):
    def test_consequence_report_all_seven_domains_and_determinism(self) -> None:
        state = PlanetState(
            planet_id="earth-2nd-planet-no-moon",
            moons=[],
            orbit=OrbitalParameters(orbital_position_index=2, semi_major_axis_au=0.723),
            rotation=RotationParameters(rotation_period_hours=16.0, axial_tilt_deg=42.0),
            rings=RingSystem(),
        )
        r1 = run_simulation(state)
        r2 = run_simulation(state)
        self.assertEqual(r1.model_dump(), r2.model_dump())
        self.assertEqual(set(r1.domains.keys()), set(ConsequenceDomain))
        self.assertEqual(r1.domains[ConsequenceDomain.BIODIVERSITY].confidence.level, ConfidenceLevel.SPECULATIVE)
        self.assertEqual(r1.domains[ConsequenceDomain.BIODIVERSITY].metrics, [])

    def test_extreme_and_invalid_parameters(self) -> None:
        # Invalid parameters are rejected by schema
        with self.assertRaises(ValidationError):
            PlanetState(orbit=OrbitalParameters(semi_major_axis_au=-1.0))
        with self.assertRaises(ValidationError):
            PlanetState(moons=[MoonBody(id="bad", name="Bad", semi_major_axis_km=5000.0)])

        # Extreme valid edge cases produce finite results without NaN/crash
        extreme = PlanetState(
            planet_id="extreme-test",
            time_myr=2000.0,
            physical=PhysicalParameters(atmosphere_pressure_atm=95.0, greenhouse_factor=6.0, ocean_coverage_fraction=0.0),
            orbit=OrbitalParameters(semi_major_axis_au=0.35, eccentricity=0.45),
            rotation=RotationParameters(rotation_period_hours=2400.0, axial_tilt_deg=175.0, retrograde=True),
            moons=[MoonBody(id="roche-moon", name="CloseMoon", semi_major_axis_km=12000.0)],
        )
        snap = simulate_planet(extreme)
        self.assertTrue(math.isfinite(snap.energy_climate.estimated_surface_temp_k))
        self.assertTrue(snap.gravity_tides.moon_breakdowns[0].within_roche_limit)
        self.assertEqual(snap.report.overall_confidence.level, ConfidenceLevel.SPECULATIVE)


if __name__ == "__main__":
    unittest.main()
