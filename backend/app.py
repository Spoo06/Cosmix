"""FastAPI backend exposing COSMIX simulation, MCP tools, and Claude orchestration."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.claude_orchestrator import ClaudeOrchestrator, ExperimentResponse
from backend.config import BackendSettings, load_settings
from backend.mcp_bridge import InProcessMCPBridge
from sim.schemas import PlanetState


class ExperimentRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)
    sync_blender: bool = False
    use_live_claude: bool = False


class SimulateRequest(BaseModel):
    planet_state: PlanetState | None = None
    time_myr: float | None = None


def create_app(settings: BackendSettings | None = None) -> FastAPI:
    cfg = settings or load_settings()
    bridge = InProcessMCPBridge()
    orchestrator = ClaudeOrchestrator(bridge=bridge, settings=cfg)

    app = FastAPI(title="COSMIX Backend", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        tools = await bridge.list_tools_for_claude()
        return {
            "status": "ok",
            "claude_api_enabled": cfg.claude_api_enabled,
            "live_claude_ready": cfg.is_live_claude_ready,
            "mcp_tool_count": len(tools),
        }

    @app.get("/api/mcp/tools")
    async def list_mcp_tools() -> dict[str, Any]:
        tools = await bridge.list_tools_for_claude()
        return {"tools": [{"name": t["name"], "description": t["description"]} for t in tools]}

    @app.get("/api/planet")
    async def get_planet() -> dict[str, Any]:
        return await bridge.call_tool("simulate_planet", {})

    @app.post("/api/planet/reset")
    async def reset_planet() -> dict[str, Any]:
        bridge.store.reset()
        return await bridge.call_tool("simulate_planet", {})

    @app.post("/api/simulate")
    async def simulate_direct(req: SimulateRequest) -> dict[str, Any]:
        if req.planet_state is not None:
            bridge.store.set_state(req.planet_state)
        return await bridge.call_tool("simulate_planet", {"time_myr": req.time_myr})

    @app.post("/api/experiment", response_model=ExperimentResponse)
    async def run_experiment(req: ExperimentRequest) -> ExperimentResponse:
        try:
            return await orchestrator.run_experiment(
                prompt=req.prompt,
                sync_blender=req.sync_blender,
                use_live_claude=req.use_live_claude,
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return app


app = create_app()
