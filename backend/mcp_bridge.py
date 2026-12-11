"""MCP client bridge connecting COSMIX backend / Claude to mcp_server."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from mcp import ClientSession, StdioServerParameters, stdio_client
from mcp.server import MCPServer

from mcp_server.server import create_cosmix_mcp_server
from mcp_server.state_store import PlanetSessionStore

REPO_ROOT = Path(__file__).resolve().parent.parent


def _extract_result_payload(call_result: Any) -> dict[str, Any]:
    """Normalize MCP CallToolResult into a plain Python dictionary."""
    structured = getattr(call_result, "structuredContent", None)
    if isinstance(structured, dict):
        if "result" in structured and len(structured) == 1 and isinstance(structured["result"], dict):
            return structured["result"]
        return structured

    content = getattr(call_result, "content", None) or []
    for block in content:
        text = getattr(block, "text", None)
        if text:
            try:
                parsed = json.loads(text)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                return {"status": "ok", "text": text}
    return {"status": "ok"}


class InProcessMCPBridge:
    """Stateful MCP bridge wrapping the official MCPServer instance directly."""

    def __init__(self, store: PlanetSessionStore | None = None) -> None:
        self.server: MCPServer
        self.store: PlanetSessionStore
        self.server, self.store = create_cosmix_mcp_server(store)

    async def list_tools_for_claude(self) -> list[dict[str, Any]]:
        tools = await self.server.list_tools()
        return [
            {
                "name": tool.name,
                "description": tool.description or "",
                "input_schema": getattr(tool, "input_schema", None) or getattr(tool, "inputSchema", {}),
            }
            for tool in tools
        ]

    async def call_tool(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        res = await self.server.call_tool(name, arguments or {})
        return _extract_result_payload(res)


async def probe_stdio_mcp_tools(python_exe: str | None = None) -> list[str]:
    """Spawn mcp_server.server over real MCP stdio transport and list tool names."""
    params = StdioServerParameters(
        command=python_exe or sys.executable,
        args=["-m", "mcp_server.server"],
        cwd=str(REPO_ROOT),
    )
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            return [t.name for t in listed.tools]
