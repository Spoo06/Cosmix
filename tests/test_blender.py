"""Integration tests verifying Blender 5.2 scene generation, edits, and GLB export."""

from __future__ import annotations

import unittest
from pathlib import Path

from blender_bridge.runner import DEFAULT_GLB_DIR, generate_planet_glb
from sim.schemas import MoonBody, PlanetState, RingSystem, RotationParameters


class TestBlenderIntegration(unittest.TestCase):
    def test_1_generate_earth_scene_with_moon_and_orbits(self) -> None:
        earth = PlanetState(planet_id="test1-earth-baseline")
        glb_out = DEFAULT_GLB_DIR / "test1_earth_baseline.glb"
        res = generate_planet_glb(earth, output_glb=glb_out)

        self.assertEqual(res.status, "ok")
        self.assertTrue(res.scene["earth_exists"])
        self.assertTrue(res.scene["atmosphere_exists"])
        self.assertEqual(res.scene["moon_count"], 1)
        self.assertEqual(res.scene["moon_orbit_count"], 1)
        self.assertTrue(res.scene["heliocentric_arc_exists"])
        self.assertFalse(res.scene["rings_exist"])
        self.assertTrue(Path(res.export["glb_path"]).exists())

    def test_2_add_second_moon(self) -> None:
        two_moons = PlanetState(
            planet_id="test2-two-moons",
            moons=[
                MoonBody(id="luna", name="Luna", semi_major_axis_km=384400.0),
                MoonBody(id="selene", name="Selene", mass_lunar=0.4, radius_km=1100.0, semi_major_axis_km=220000.0),
            ],
        )
        res = generate_planet_glb(two_moons, output_glb=DEFAULT_GLB_DIR / "test2_two_moons.glb")
        self.assertEqual(res.scene["moon_count"], 2)
        self.assertEqual(res.scene["moon_orbit_count"], 2)
        self.assertEqual(res.scene["moons"], ["COSMIX_Moon_luna", "COSMIX_Moon_selene"])

    def test_3_remove_all_moons(self) -> None:
        no_moon = PlanetState(planet_id="test3-no-moon", moons=[])
        res = generate_planet_glb(no_moon, output_glb=DEFAULT_GLB_DIR / "test3_no_moon.glb")
        self.assertTrue(res.scene["earth_exists"])
        self.assertEqual(res.scene["moon_count"], 0)
        self.assertEqual(res.scene["moon_orbit_count"], 0)

    def test_4_change_axial_tilt(self) -> None:
        tilted = PlanetState(
            planet_id="test4-axial-tilt",
            rotation=RotationParameters(axial_tilt_deg=52.5, rotation_period_hours=18.0),
        )
        res = generate_planet_glb(tilted, output_glb=DEFAULT_GLB_DIR / "test4_axial_tilt.glb")
        self.assertAlmostEqual(res.scene["axial_tilt_deg"], 52.5, places=2)

    def test_5_generate_and_verify_planetary_rings(self) -> None:
        ringed = PlanetState(
            planet_id="test5-rings",
            rings=RingSystem(
                enabled=True,
                inner_radius_earth_radii=1.45,
                outer_radius_earth_radii=2.35,
                composition="ice",
            ),
        )
        res = generate_planet_glb(ringed, output_glb=DEFAULT_GLB_DIR / "test5_rings.glb")
        self.assertTrue(res.scene["rings_exist"])

        # Also verify rings can be removed cleanly when disabled/None
        no_rings = PlanetState(planet_id="test5-no-rings", rings=None)
        res_removed = generate_planet_glb(no_rings, output_glb=DEFAULT_GLB_DIR / "test5_no_rings.glb")
        self.assertFalse(res_removed.scene["rings_exist"])

    def test_6_glb_export_exists_non_empty_and_valid_header(self) -> None:
        custom = PlanetState(
            planet_id="cosmix-earth-demo",
            rotation=RotationParameters(axial_tilt_deg=23.439),
            rings=RingSystem(enabled=True),
        )
        glb_path = DEFAULT_GLB_DIR / "cosmix_earth_demo.glb"
        res = generate_planet_glb(custom, output_glb=glb_path)

        self.assertTrue(res.export["exists"])
        self.assertGreater(res.export["size_bytes"], 1024)
        self.assertTrue(glb_path.exists())
        self.assertEqual(glb_path.read_bytes()[:4], b"glTF")


if __name__ == "__main__":
    unittest.main()
