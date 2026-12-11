"""Unit tests for Stage C regional impact modelling across all 5 geographical locations."""

import unittest

from pydantic import ValidationError

from sim.engine import simulate_planet
from sim.regions import compute_regional_impacts
from sim.schemas import (
    ConfidenceLevel,
    MoonBody,
    OrbitalParameters,
    PlanetState,
    RingSystem,
    RotationParameters,
)

EXPECTED_REGIONS = {"arctic", "indian_ocean", "himalayas", "amazon", "pacific_coast"}


class TestRegionalImpacts(unittest.TestCase):
    def test_all_five_regions_present_and_deterministic(self) -> None:
        base = simulate_planet(PlanetState())
        r1 = compute_regional_impacts(base, base)
        r2 = compute_regional_impacts(base, base)

        self.assertEqual(set(r1.keys()), EXPECTED_REGIONS)
        for key in EXPECTED_REGIONS:
            self.assertEqual(r1[key].model_dump(), r2[key].model_dump())
            by_name = {m.name: m for m in r1[key].calculated_metrics}
            self.assertEqual(by_name["estimated_regional_temp_c"].delta_value, 0.0)
            self.assertGreater(len(r1[key].confidence.uncertainties), 0)

    def test_no_moon_and_multi_moon_coastal_and_ocean_impacts(self) -> None:
        base = simulate_planet(PlanetState())

        no_moon_snap = simulate_planet(PlanetState(moons=[]), baseline=PlanetState())
        no_moon_regions = compute_regional_impacts(no_moon_snap, base)
        pacific_no_moon = {m.name: m for m in no_moon_regions["pacific_coast"].calculated_metrics}
        self.assertAlmostEqual(pacific_no_moon["tidal_forcing_x_baseline"].simulated_value, 0.314, delta=0.02)
        self.assertLess(no_moon_regions["pacific_coast"].qualitative_visual_state.sea_level_offset_m, 0.0)

        two_moon_snap = simulate_planet(
            PlanetState(
                moons=[
                    MoonBody(id="luna", name="Luna"),
                    MoonBody(id="selene", name="Selene", mass_lunar=0.6, semi_major_axis_km=240000.0),
                ]
            ),
            baseline=PlanetState(),
        )
        two_moon_regions = compute_regional_impacts(two_moon_snap, base)
        indian_2m = two_moon_regions["indian_ocean"]
        pacific_2m = two_moon_regions["pacific_coast"]
        self.assertEqual(indian_2m.qualitative_visual_state.moon_count, 2)
        self.assertGreater(indian_2m.qualitative_visual_state.tidal_swell_scale, 1.2)
        self.assertGreater(pacific_2m.qualitative_visual_state.sea_level_offset_m, 0.5)

    def test_orbital_distance_warming_affects_arctic_himalayas_indian_ocean_amazon(self) -> None:
        base = simulate_planet(PlanetState())
        inner = simulate_planet(
            PlanetState(
                orbit=OrbitalParameters(orbital_position_index=2, semi_major_axis_au=0.75),
                rotation=RotationParameters(axial_tilt_deg=45.0, rotation_period_hours=12.0),
                moons=[],
                rings=RingSystem(enabled=True),
            ),
            baseline=PlanetState(),
        )
        regions = compute_regional_impacts(inner, base)

        # Arctic warms and melts sea ice
        arctic = regions["arctic"]
        self.assertLess(arctic.qualitative_visual_state.ice_cover_fraction, 0.2)
        self.assertTrue(arctic.qualitative_visual_state.rings_visible_in_sky)

        # Indian Ocean exceeds coral bleaching margin
        indian = regions["indian_ocean"]
        self.assertLess(indian.qualitative_visual_state.coral_vitality, 0.2)

        # Himalayas snowline shifts upslope substantially
        himalayas_m = {m.name: m for m in regions["himalayas"].calculated_metrics}
        self.assertGreater(himalayas_m["estimated_snowline_shift_m"].simulated_value, 2000.0)

        # Amazon stays explicitly SPECULATIVE and shows vegetation stress
        amazon = regions["amazon"]
        self.assertEqual(amazon.confidence.level, ConfidenceLevel.SPECULATIVE)
        self.assertLess(amazon.qualitative_visual_state.vegetation_health, 0.5)

    def test_modified_axial_tilt_changes_solstice_contrast(self) -> None:
        base = simulate_planet(PlanetState())
        high_tilt = simulate_planet(
            PlanetState(rotation=RotationParameters(axial_tilt_deg=55.0)),
            baseline=PlanetState(),
        )
        regions = compute_regional_impacts(high_tilt, base)
        him_m = {m.name: m for m in regions["himalayas"].calculated_metrics}
        self.assertGreater(him_m["summer_solstice_w_m2"].simulated_value, him_m["summer_solstice_w_m2"].baseline_value)
        self.assertLess(him_m["winter_solstice_w_m2"].simulated_value, him_m["winter_solstice_w_m2"].baseline_value)

    def test_invalid_planet_parameters_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            PlanetState(orbit=OrbitalParameters(semi_major_axis_au=-0.5))
        with self.assertRaises(ValidationError):
            PlanetState(rotation=RotationParameters(axial_tilt_deg=250.0))


if __name__ == "__main__":
    unittest.main()
