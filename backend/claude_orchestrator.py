"""Claude AI & local mock orchestrator driving COSMIX via MCP tools."""

from __future__ import annotations

import json
import re
from typing import Any

from anthropic import Anthropic
from pydantic import BaseModel, Field

from backend.config import BackendSettings
from backend.mcp_bridge import InProcessMCPBridge
from sim.schemas import ConsequenceDomain

SCIENTIFIC_SYSTEM_PROMPT = """You are the scientific AI assistant for COSMIX: Beyond Our Reality.
Rules you must strictly obey:
1. NEVER invent numerical calculations or physical predictions on your own. Always use the provided MCP tools to modify PlanetState and execute `simulate_planet`.
2. Ground every quantitative statement in the returned `physics_summary` and `ConsequenceReport`.
3. Explicitly preserve and report `ScientificConfidence` levels (`established`, `approximate`, `speculative`). Never present approximate or speculative outputs as established fact.
4. Clearly state model assumptions and key uncertainties returned by the simulation engine.
5. Only call `update_blender_scene` when the user asks to update Blender or `sync_blender` is requested.
"""


class ExecutedToolCall(BaseModel):
    tool: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    status: str = "ok"


class ExperimentResponse(BaseModel):
    user_request: str
    mode: str
    interpretation: str
    tool_calls_executed: list[ExecutedToolCall] = Field(default_factory=list)
    modifications: list[str] = Field(default_factory=list)
    planet_state: dict[str, Any]
    physics_summary: dict[str, Any]
    consequence_report: dict[str, Any]
    regional_impacts: dict[str, Any] = Field(default_factory=dict)
    blender_result: dict[str, Any] | None = None
    explanation: str
    uncertainties: list[str] = Field(default_factory=list)


def _plan_mock_tool_calls(prompt: str, current_state: dict[str, Any], sync_blender: bool) -> tuple[str, list[tuple[str, dict[str, Any]]]]:
    """Deterministic NL-to-MCP-tool planner used when Claude API is disabled/mocked."""
    text = prompt.lower().strip()
    actions: list[tuple[str, dict[str, Any]]] = []
    interp_parts: list[str] = []

    if any(p in text for p in ("reset earth", "reset to baseline", "restore earth", "default earth")):
        actions.append(
            (
                "update_planet_state",
                {
                    "patch": {
                        "planet_id": "earth-baseline",
                        "label": "Present-Day Earth",
                        "time_myr": 0.0,
                        "experiment_tags": ["baseline"],
                        "orbit": {
                            "orbital_position_index": 3,
                            "semi_major_axis_au": 1.0,
                            "eccentricity": 0.0167,
                        },
                        "rotation": {
                            "rotation_period_hours": 23.9345,
                            "axial_tilt_deg": 23.439,
                            "retrograde": False,
                        },
                        "moons": [
                            {
                                "id": "luna",
                                "name": "Moon",
                                "mass_lunar": 1.0,
                                "radius_km": 1737.4,
                                "semi_major_axis_km": 384400.0,
                                "eccentricity": 0.0549,
                                "inclination_deg": 5.145,
                                "albedo": 0.12,
                                "color_hex": "#c9ccd1",
                            }
                        ],
                        "rings": None,
                    }
                },
            )
        )
        interp_parts.append("Reset Earth to present-day baseline parameters")
    else:
        # Moons
        if any(p in text for p in ("remove the moon", "without a moon", "no moon", "remove all moons", "zero moons")):
            actions.append(("remove_moon", {"remove_all": True}))
            interp_parts.append("Remove Earth's Moon")
        elif any(p in text for p in ("two moons", "2 moons", "second moon", "multiple moons", "add a moon")):
            if len(current_state.get("moons", [])) == 0:
                actions.append(("add_moon", {"moon_id": "luna", "name": "Luna"}))
            actions.append(
                (
                    "add_moon",
                    {
                        "moon_id": "selene",
                        "name": "Selene",
                        "mass_lunar": 0.4,
                        "radius_km": 1180.0,
                        "semi_major_axis_km": 225000.0,
                        "inclination_deg": 9.5,
                        "color_hex": "#b8c7dc",
                    },
                )
            )
            interp_parts.append("Add a second natural satellite (Selene at 225,000 km)")

        # Axial tilt
        tilt_match = re.search(r"(?:axial\s+tilt|tilt|obliquity)[^0-9]*([0-9]+(?:\.[0-9]+)?)", text)
        if tilt_match:
            tilt_val = max(0.0, min(180.0, float(tilt_match.group(1))))
            actions.append(("update_axial_tilt", {"axial_tilt_deg": tilt_val}))
            interp_parts.append(f"Set axial tilt to {tilt_val:.1f} degrees")

        # Rotation speed / period
        current_hours = float(current_state.get("rotation", {}).get("rotation_period_hours", 23.9345))
        retro = True if "retrograde" in text else None
        hours_match = re.search(r"(?:rotation\s+period|day\s+length|rotate\s+every)[^0-9]*([0-9]+(?:\.[0-9]+)?)\s*(?:h|hr|hrs|hours)", text)
        if hours_match:
            new_h = max(0.5, float(hours_match.group(1)))
            args: dict[str, Any] = {"rotation_period_hours": new_h}
            if retro is not None:
                args["retrograde"] = retro
            actions.append(("update_rotation", args))
            interp_parts.append(f"Set sidereal rotation period to {new_h:.2f} hours")
        elif "twice as fast" in text or "2x faster" in text or "faster rotation" in text:
            new_h = max(0.5, round(current_hours / 2.0, 4))
            actions.append(("update_rotation", {"rotation_period_hours": new_h, **({"retrograde": retro} if retro is not None else {})}))
            interp_parts.append(f"Double rotation speed (period {new_h:.2f} hours)")
        elif "twice as slow" in text or "half as fast" in text or "slower rotation" in text:
            new_h = round(current_hours * 2.0, 4)
            actions.append(("update_rotation", {"rotation_period_hours": new_h, **({"retrograde": retro} if retro is not None else {})}))
            interp_parts.append(f"Halve rotation speed (period {new_h:.2f} hours)")
        elif retro is True:
            actions.append(("update_rotation", {"rotation_period_hours": current_hours, "retrograde": True}))
            interp_parts.append("Switch planetary spin to retrograde")

        # Rings
        if "remove" in text and "ring" in text:
            actions.append(("update_rings", {"enabled": False}))
            interp_parts.append("Remove planetary rings")
        elif "ring" in text:
            actions.append(
                (
                    "update_rings",
                    {
                        "enabled": True,
                        "inner_radius_earth_radii": 1.45,
                        "outer_radius_earth_radii": 2.35,
                        "optical_depth": 0.45,
                        "composition": "ice",
                    },
                )
            )
            interp_parts.append("Add icy planetary ring system (1.45–2.35 R_earth)")

        # Second planet / orbital distance
        if any(p in text for p in ("second planet", "2nd planet", "venus orbit")):
            actions.append(
                (
                    "update_planet_state",
                    {
                        "patch": {
                            "orbit": {"orbital_position_index": 2, "semi_major_axis_au": 0.7233},
                            "experiment_tags": ["second_planet"],
                        }
                    },
                )
            )
            interp_parts.append("Move Earth to 2nd planet orbit (0.723 AU)")

        # Time travel
        myr_match = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*(?:myr|million\s+years)", text)
        if myr_match:
            myr_val = float(myr_match.group(1))
            actions.append(("simulate_planet", {"time_myr": myr_val}))
            interp_parts.append(f"Advance epoch to +{myr_val:.1f} Myr")

    if not any(name == "simulate_planet" for name, _ in actions):
        actions.append(("simulate_planet", {}))

    if sync_blender or "blender" in text or "export glb" in text:
        actions.append(("update_blender_scene", {"prefer_live_socket": False}))
        interp_parts.append("Synchronize Blender 5.2 scene and GLB asset")

    interpretation = "; ".join(interp_parts) if interp_parts else "Evaluate current Earth configuration via simulation"
    return interpretation, actions


def _format_grounded_explanation(sim_payload: dict[str, Any]) -> tuple[str, list[str]]:
    """Build a strictly grounded explanation from Python simulation outputs (no invented numbers)."""
    phys = sim_payload["physics_summary"]
    report = sim_payload["consequence_report"]
    overall_conf = report["overall_confidence"]
    domains = report["domains"]

    lines = [
        f"Modeled outcome (overall confidence: {overall_conf['level'].upper()}, score {overall_conf['score']:.2f}):",
        f"- Orbital & Solar: Period {phys['orbital_period_days']} d, solar flux {phys['solar_flux_w_m2']} W/m^2, "
        f"radiative equilibrium {phys['equilibrium_temp_k']} K, 1D box surface estimate {phys['estimated_surface_temp_k']} K "
        f"({phys['estimated_surface_temp_c']} C, {phys['climate_regime']}).",
        f"- Oceans & Tides [{domains[ConsequenceDomain.OCEANS.value]['confidence']['level']}]: "
        f"Relative tidal forcing is {phys['relative_tidal_to_baseline']}x baseline ({phys['lunar_tidal_fraction'] * 100:.1f}% lunar).",
        f"- Winds & Seasons [{domains[ConsequenceDomain.WINDS.value]['confidence']['level']}]: "
        f"Coriolis at 45 deg is {phys['coriolis_45deg_s_inv']:.3e} s^-1; polar circle at {phys['polar_circle_latitude_deg']} deg.",
        f"- Ice & Habitability [{domains[ConsequenceDomain.ICE_COVERAGE.value]['confidence']['level']}]: "
        f"{phys['ice_tendency']}; mathematical habitability index {report['habitability_index']:.2f}/1.00.",
        f"- Biodiversity [{domains[ConsequenceDomain.BIODIVERSITY.value]['confidence']['level']}]: "
        f"{domains[ConsequenceDomain.BIODIVERSITY.value]['summary']}",
    ]
    return "\n".join(lines), list(report.get("key_uncertainties", []))


class ClaudeOrchestrator:
    """Coordinates natural-language planetary experiments via MCP tools."""

    def __init__(self, bridge: InProcessMCPBridge, settings: BackendSettings) -> None:
        self.bridge = bridge
        self.settings = settings

    async def run_experiment(
        self,
        prompt: str,
        sync_blender: bool = False,
        use_live_claude: bool = False,
    ) -> ExperimentResponse:
        if use_live_claude:
            if not self.settings.claude_api_enabled:
                raise RuntimeError("Live Claude API is disabled (COSMIX_ENABLE_CLAUDE_API=false).")
            if not self.settings.has_valid_api_key:
                raise RuntimeError("ANTHROPIC_API_KEY is missing or placeholder in backend environment.")
            return await self._run_live_claude(prompt, sync_blender=sync_blender)
        return await self._run_mock_local(prompt, sync_blender=sync_blender)

    async def _run_mock_local(self, prompt: str, sync_blender: bool = False) -> ExperimentResponse:
        current = (await self.bridge.call_tool("get_planet_state"))["planet_state"]
        interpretation, planned_calls = _plan_mock_tool_calls(prompt, current, sync_blender=sync_blender)

        executed: list[ExecutedToolCall] = []
        sim_payload: dict[str, Any] | None = None
        blender_result: dict[str, Any] | None = None

        for tool_name, args in planned_calls:
            res = await self.bridge.call_tool(tool_name, args)
            executed.append(ExecutedToolCall(tool=tool_name, arguments=args, status=res.get("status", "ok")))
            if tool_name == "simulate_planet" and res.get("status") == "ok":
                sim_payload = res
            elif tool_name in ("update_blender_scene", "export_planet_glb"):
                blender_result = res

        if sim_payload is None:
            sim_payload = await self.bridge.call_tool("simulate_planet", {})
            executed.append(ExecutedToolCall(tool="simulate_planet", arguments={}, status=sim_payload.get("status", "ok")))

        explanation, uncertainties = _format_grounded_explanation(sim_payload)
        report = sim_payload["consequence_report"]

        return ExperimentResponse(
            user_request=prompt,
            mode="mock_local",
            interpretation=interpretation,
            tool_calls_executed=executed,
            modifications=list(report.get("applied_modifications", [])),
            planet_state=sim_payload["planet_state"],
            physics_summary=sim_payload["physics_summary"],
            consequence_report=report,
            regional_impacts=sim_payload.get("regional_impacts", {}),
            blender_result=blender_result,
            explanation=explanation,
            uncertainties=uncertainties,
        )

    async def _run_live_claude(self, prompt: str, sync_blender: bool = False) -> ExperimentResponse:
        client = Anthropic(api_key=self.settings.anthropic_api_key)
        tools = await self.bridge.list_tools_for_claude()
        user_msg = prompt
        if sync_blender:
            user_msg += "\n(Please also call update_blender_scene after updating and simulating the planet.)"

        messages: list[dict[str, Any]] = [{"role": "user", "content": user_msg}]
        executed: list[ExecutedToolCall] = []
        latest_sim: dict[str, Any] | None = None
        blender_result: dict[str, Any] | None = None
        final_text = ""

        for _ in range(8):
            response = client.messages.create(
                model=self.settings.claude_model,
                max_tokens=1024,
                system=SCIENTIFIC_SYSTEM_PROMPT,
                tools=tools,
                messages=messages,
            )

            assistant_blocks: list[dict[str, Any]] = []
            tool_results: list[dict[str, Any]] = []
            text_chunks: list[str] = []

            for block in response.content:
                if block.type == "text":
                    text_chunks.append(block.text)
                    assistant_blocks.append({"type": "text", "text": block.text})
                elif block.type == "tool_use":
                    assistant_blocks.append(
                        {"type": "tool_use", "id": block.id, "name": block.name, "input": block.input}
                    )
                    res = await self.bridge.call_tool(block.name, dict(block.input))
                    executed.append(
                        ExecutedToolCall(tool=block.name, arguments=dict(block.input), status=res.get("status", "ok"))
                    )
                    if block.name == "simulate_planet" and res.get("status") == "ok":
                        latest_sim = res
                    elif block.name in ("update_blender_scene", "export_planet_glb"):
                        blender_result = res
                    tool_results.append(
                        {"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(res)}
                    )

            messages.append({"role": "assistant", "content": assistant_blocks})
            if not tool_results:
                final_text = "\n".join(text_chunks).strip()
                break
            messages.append({"role": "user", "content": tool_results})

        if latest_sim is None:
            latest_sim = await self.bridge.call_tool("simulate_planet", {})
            executed.append(ExecutedToolCall(tool="simulate_planet", arguments={}, status=latest_sim.get("status", "ok")))

        report = latest_sim["consequence_report"]
        return ExperimentResponse(
            user_request=prompt,
            mode="claude_live",
            interpretation="Interpreted by Claude via COSMIX MCP tools",
            tool_calls_executed=executed,
            modifications=list(report.get("applied_modifications", [])),
            planet_state=latest_sim["planet_state"],
            physics_summary=latest_sim["physics_summary"],
            consequence_report=report,
            regional_impacts=latest_sim.get("regional_impacts", {}),
            blender_result=blender_result,
            explanation=final_text or _format_grounded_explanation(latest_sim)[0],
            uncertainties=list(report.get("key_uncertainties", [])),
        )
