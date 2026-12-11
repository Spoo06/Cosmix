# COSMIX: Beyond Our Reality

Interactive planetary what-if laboratory connecting a **Python** scientific simulation engine, **Blender 5.2**, **MCP**, **Claude AI**, and a **React + Three.js** 3D exploration interface (with **Unity** AR/VR planned in a later phase).

## Architecture Overview

- `sim/`: Canonical schemas (`PlanetState`, `ConsequenceReport`, `ScientificConfidence`) and upcoming physics/climate models.
- `mcp_server/`: MCP server exposing simulation and Blender scene tools to Claude (Phase 5).
- `blender_bridge/`: Blender 5.2 live addon + headless runner for planetary/moon/ring modeling, animation, and `.glb` export (Phase 4).
- `backend/`: FastAPI orchestrator bridging the 3D web client, simulation engine, and Claude AI via environment variables (Phase 5).
- `frontend/`: React + Three.js NASA Eyes–inspired interactive 3D planetary viewport (Phase 3).
- `tests/`: Unit and integration tests.

## Core Design Principles

1. **Single Canonical State**: `PlanetState` drives simulation math, Blender 3D scenes, and the Three.js viewport uniformly.
2. **Epistemic Transparency**: Every consequence carries a `ScientificConfidence` rating (`established`, `approximate`, `speculative`) plus explicit uncertainties.
3. **Security**: API keys (`ANTHROPIC_API_KEY`) stay strictly in backend environment variables (`.env`), never in frontend code.

## Quick Verification (Phase 1)

```powershell
python -m unittest discover -s tests -v
```
