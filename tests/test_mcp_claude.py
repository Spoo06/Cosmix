"""Local & mock integration tests for Phase 5 MCP server, Claude orchestrator, and FastAPI."""

from __future__ import annotations

import asyncio
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from backend.app import create_app
from backend.claude_orchestrator import ClaudeOrchestrator
from backend.config import BackendSettings
from backend.mcp_bridge import InProcessMCPBridge, probe_stdio_mcp_tools
from mcp_server.state_store import sanitize_glb_path

EXPECTED_TOOLS = {
    "get_planet_state",
    "simulate_planet",
    "update_planet_state",
    "add_moon",
    "remove_moon",
    "update_axial_tilt",
    "update_rotation",
    "update_rings",
    "update_blender_scene",
    "export_planet_glb",
}


class TestMCPAndMockClaude(unittest.TestCase):
    def test_1_2_stdio_mcp_server_starts_and_lists_all_10_tools(self) -> None:
        tools = asyncio.run(probe_stdio_mcp_tools(sys.executable))
        self.assertEqual(set(tools), EXPECTED_TOOLS)

    def test_3_to_9_mcp_tools_planet_state_and_simulation(self) -> None:
        bridge = InProcessMCPBridge()

        async def run_flow() -> None:
            # 3. get_planet_state
            st = await bridge.call_tool("get_planet_state")
            self.assertEqual(st["status"], "ok")
            self.assertEqual(len(st["planet_state"]["moons"]), 1)

            # 4. simulate_planet
            sim0 = await bridge.call_tool("simulate_planet")
            self.assertEqual(sim0["status"], "ok")
            self.assertAlmostEqual(sim0["physics_summary"]["orbital_period_days"], 365.256, delta=0.2)

            # 5. add_moon
            added = await bridge.call_tool(
                "add_moon",
                {"moon_id": "selene", "name": "Selene", "mass_lunar": 0.4, "semi_major_axis_km": 220000.0},
            )
            self.assertEqual(added["moon_count"], 2)

            # 6. remove_moon (single, then all)
            rem1 = await bridge.call_tool("remove_moon", {"moon_id": "selene"})
            self.assertEqual(rem1["moon_count"], 1)
            rem_all = await bridge.call_tool("remove_moon", {"remove_all": True})
            self.assertEqual(rem_all["moon_count"], 0)

            # 7. update_axial_tilt
            tilt = await bridge.call_tool("update_axial_tilt", {"axial_tilt_deg": 45.0})
            self.assertEqual(tilt["planet_state"]["rotation"]["axial_tilt_deg"], 45.0)

            # 8. update_rotation
            rot = await bridge.call_tool("update_rotation", {"rotation_period_hours": 12.0, "retrograde": True})
            self.assertEqual(rot["planet_state"]["rotation"]["rotation_period_hours"], 12.0)
            self.assertTrue(rot["planet_state"]["rotation"]["retrograde"])

            # 9. update_rings (add + remove)
            rings_on = await bridge.call_tool("update_rings", {"enabled": True, "composition": "ice"})
            self.assertIsNotNone(rings_on["planet_state"]["rings"])
            rings_off = await bridge.call_tool("update_rings", {"enabled": False})
            self.assertIsNone(rings_off["planet_state"]["rings"])

        asyncio.run(run_flow())

    def test_10_11_blender_scene_update_and_safe_glb_export(self) -> None:
        bridge = InProcessMCPBridge()

        async def run_blender_tools() -> None:
            await bridge.call_tool("update_axial_tilt", {"axial_tilt_deg": 38.0})
            await bridge.call_tool("update_rings", {"enabled": True, "composition": "mixed"})

            updated = await bridge.call_tool("update_blender_scene", {"prefer_live_socket": False})
            self.assertEqual(updated["status"], "ok")
            self.assertTrue(updated["scene"]["earth_exists"])
            self.assertTrue(updated["scene"]["rings_exist"])
            self.assertAlmostEqual(updated["scene"]["axial_tilt_deg"], 38.0, places=2)

            exported = await bridge.call_tool("export_planet_glb", {"filename": "phase5_mcp_test"})
            self.assertEqual(exported["status"], "ok")
            glb = Path(exported["export"]["glb_path"])
            self.assertTrue(glb.exists())
            self.assertGreater(exported["export"]["size_bytes"], 1024)

            # Security check: reject path traversal
            bad = await bridge.call_tool("export_planet_glb", {"filename": "../../outside"})
            self.assertEqual(bad["status"], "error")

        asyncio.run(run_blender_tools())
        with self.assertRaises(ValueError):
            sanitize_glb_path("../evil", "fallback")

    def test_12_13_mock_claude_orchestration_and_cost_guardrail(self) -> None:
        settings = BackendSettings(
            claude_api_enabled=False,
            anthropic_api_key=None,
            claude_model="claude-sonnet-4-20250514",
            allowed_origins=("http://localhost:5173",),
            host="127.0.0.1",
            port=8000,
        )
        bridge = InProcessMCPBridge()
        orch = ClaudeOrchestrator(bridge=bridge, settings=settings)

        # Live Claude must refuse cleanly when disabled
        with self.assertRaises(RuntimeError):
            asyncio.run(orch.run_experiment("Remove the Moon", use_live_claude=True))

        # Mock orchestration: combined natural-language request
        res1 = asyncio.run(
            orch.run_experiment("What if Earth had two moons and an axial tilt of 45 degrees?")
        )
        self.assertEqual(res1.mode, "mock_local")
        self.assertEqual(len(res1.planet_state["moons"]), 2)
        self.assertEqual(res1.planet_state["rotation"]["axial_tilt_deg"], 45.0)
        self.assertIn("consequence_report", res1.model_dump())
        self.assertIn("approximate", res1.explanation.lower())
        self.assertTrue(len(res1.uncertainties) > 0)

        # Sequential state persistence: add rings onto the already-modified 2-moon 45-deg Earth
        res2 = asyncio.run(orch.run_experiment("Add planetary rings."))
        self.assertEqual(len(res2.planet_state["moons"]), 2)
        self.assertEqual(res2.planet_state["rotation"]["axial_tilt_deg"], 45.0)
        self.assertIsNotNone(res2.planet_state["rings"])

    def test_fastapi_endpoints_without_api_key(self) -> None:
        settings = BackendSettings(
            claude_api_enabled=False,
            anthropic_api_key=None,
            claude_model="claude-sonnet-4-20250514",
            allowed_origins=("http://localhost:5173",),
            host="127.0.0.1",
            port=8000,
        )
        client = TestClient(create_app(settings))

        h = client.get("/api/health")
        self.assertEqual(h.status_code, 200)
        self.assertFalse(h.json()["claude_api_enabled"])
        self.assertEqual(h.json()["mcp_tool_count"], 10)

        exp = client.post("/api/experiment", json={"prompt": "Remove the Moon."})
        self.assertEqual(exp.status_code, 200)
        self.assertEqual(len(exp.json()["planet_state"]["moons"]), 0)

        rst = client.post("/api/planet/reset")
        self.assertEqual(rst.status_code, 200)
        self.assertEqual(len(rst.json()["planet_state"]["moons"]), 1)
        self.assertIn("arctic", rst.json().get("regional_impacts", {}))

        # Direct /api/simulate parameter update works without Claude API calls
        sim_resp = client.post(
            "/api/simulate",
            json={
                "planet_state": {
                    "rotation": {"axial_tilt_deg": 45.0, "rotation_period_hours": 12.0},
                    "orbit": {"semi_major_axis_au": 0.78},
                    "moons": [],
                    "rings": {"enabled": True},
                }
            },
        )
        self.assertEqual(sim_resp.status_code, 200)
        payload = sim_resp.json()
        self.assertEqual(payload["planet_state"]["rotation"]["axial_tilt_deg"], 45.0)
        self.assertIn("arctic", payload["regional_impacts"])
        self.assertGreater(
            payload["regional_impacts"]["arctic"]["qualitative_visual_state"]["melt_water_intensity"],
            0.5,
        )


if __name__ == "__main__":
    unittest.main()
