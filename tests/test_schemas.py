"""Validation tests for canonical COSMIX schemas across all six experiments."""

import unittest

from pydantic import ValidationError

from sim import (
    ConfidenceLevel,
    ConsequenceDomain,
    ConsequenceMetric,
    ConsequenceReport,
    DomainConsequence,
    ExperimentPreset,
    MoonBody,
    OrbitalParameters,
    PlanetState,
    RingSystem,
    RotationParameters,
    ScientificConfidence,
)


class TestCosmixSchemas(unittest.TestCase):
    def test_baseline_earth_defaults(self) -> None:
        earth = PlanetState()
        self.assertEqual(earth.orbit.orbital_position_index, 3)
        self.assertAlmostEqual(earth.orbit.semi_major_axis_au, 1.0)
        self.assertEqual(len(earth.moons), 1)
        self.assertEqual(earth.moons[0].id, "luna")
        self.assertIsNone(earth.rings)

    def test_all_six_experiments_and_combined_earth(self) -> None:
        # 1. No Moon
        no_moon = PlanetState(
            planet_id="earth-no-moon",
            experiment_tags=[ExperimentPreset.NO_MOON],
            moons=[],
        )
        self.assertEqual(no_moon.moons, [])

        # 2. Multiple Moons + 3. Second Planet + 4. Fast Rotation + 5. Rings + 6. Axial Tilt
        custom_earth = PlanetState(
            planet_id="earth-combined",
            label="Ringed 2nd-Planet Twin-Moon Earth",
            time_myr=50.0,
            experiment_tags=[
                ExperimentPreset.MULTI_MOON,
                ExperimentPreset.SECOND_PLANET,
                ExperimentPreset.CUSTOM_ROTATION,
                ExperimentPreset.PLANETARY_RINGS,
                ExperimentPreset.CUSTOM_AXIAL_TILT,
            ],
            orbit=OrbitalParameters(orbital_position_index=2, semi_major_axis_au=0.723),
            rotation=RotationParameters(rotation_period_hours=10.0, axial_tilt_deg=55.0),
            moons=[
                MoonBody(id="luna", name="Luna"),
                MoonBody(id="selene", name="Selene", mass_lunar=0.35, semi_major_axis_km=210000.0),
            ],
            rings=RingSystem(inner_radius_earth_radii=1.4, outer_radius_earth_radii=2.6, composition="ice"),
        )
        payload = custom_earth.model_dump_json()
        restored = PlanetState.model_validate_json(payload)
        self.assertEqual(len(restored.moons), 2)
        self.assertIsNotNone(restored.rings)
        self.assertEqual(restored.orbit.orbital_position_index, 2)
        self.assertEqual(restored.rotation.axial_tilt_deg, 55.0)
        self.assertEqual(restored.time_myr, 50.0)

    def test_invalid_ring_bounds_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            RingSystem(inner_radius_earth_radii=2.5, outer_radius_earth_radii=2.0)

    def test_consequence_report_requires_all_seven_domains(self) -> None:
        conf = ScientificConfidence(
            level=ConfidenceLevel.APPROXIMATE,
            score=0.65,
            basis="1D radiative-convective and equilibrium tide approximation",
            uncertainties=["3D ocean heat transport omitted"],
        )
        domains = {
            domain: DomainConsequence(
                domain=domain,
                summary=f"Modeled change for {domain.value}.",
                severity="moderate",
                metrics=[
                    ConsequenceMetric(
                        name="index",
                        baseline_value=1.0,
                        simulated_value=0.8,
                        unit="dimensionless",
                        delta_percent=-20.0,
                    )
                ],
                confidence=conf,
            )
            for domain in ConsequenceDomain
        }
        report = ConsequenceReport(
            planet_id="earth-no-moon",
            time_myr=0.0,
            applied_modifications=["Removed Moon"],
            habitability_index=0.78,
            domains=domains,
            overall_confidence=conf,
            key_uncertainties=["Long-term obliquity chaos depends on initial phase."],
        )
        self.assertEqual(len(report.domains), 7)

        incomplete = dict(domains)
        incomplete.pop(ConsequenceDomain.WINDS)
        with self.assertRaises(ValidationError):
            ConsequenceReport(
                planet_id="earth-no-moon",
                time_myr=0.0,
                habitability_index=0.78,
                domains=incomplete,
                overall_confidence=conf,
            )


if __name__ == "__main__":
    unittest.main()
