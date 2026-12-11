"""Backend configuration and API cost/security guardrails for COSMIX."""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()

_PLACEHOLDER_KEYS = {"", "your_anthropic_api_key_here", "changeme", "sk-ant-placeholder"}


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class BackendSettings:
    """Environment-backed runtime settings; secrets never leave backend."""

    claude_api_enabled: bool
    anthropic_api_key: str | None
    claude_model: str
    allowed_origins: tuple[str, ...]
    host: str
    port: int

    @property
    def has_valid_api_key(self) -> bool:
        if not self.anthropic_api_key:
            return False
        return self.anthropic_api_key.strip() not in _PLACEHOLDER_KEYS

    @property
    def is_live_claude_ready(self) -> bool:
        return self.claude_api_enabled and self.has_valid_api_key


def load_settings() -> BackendSettings:
    """Load settings from environment variables with live Claude disabled by default."""
    origins_raw = os.environ.get("COSMIX_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = tuple(o.strip() for o in origins_raw.split(",") if o.strip())
    return BackendSettings(
        claude_api_enabled=_env_bool("COSMIX_ENABLE_CLAUDE_API", default=False),
        anthropic_api_key=os.environ.get("ANTHROPIC_API_KEY"),
        claude_model=os.environ.get("CLAUDE_MODEL", "claude-sonnet-4-20250514"),
        allowed_origins=origins,
        host=os.environ.get("COSMIX_BACKEND_HOST", "127.0.0.1"),
        port=int(os.environ.get("COSMIX_BACKEND_PORT", "8000")),
    )
