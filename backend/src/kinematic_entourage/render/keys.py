"""The image model's API key, held by the local backend only (ADR 0140). Three places, first found wins:
a key pasted in the Render panel (kept in this process's memory, never written anywhere), the real environment
(GEMINI_API_KEY), then a `.env` file at the repository root. The key is never logged, returned or echoed: the
workbench learns only whether one is set and where from.
"""

from __future__ import annotations

import os
import threading
from pathlib import Path

ENV = "GEMINI_API_KEY"


def parse_dotenv(text: str) -> dict[str, str]:
    """KEY=VALUE lines; blank lines and `#` comments skipped; an optional `export ` prefix; a value in matching
    single or double quotes taken as is, an unquoted one up to an inline ` #` comment."""
    out: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        name, eq, value = line.partition("=")
        name = name.strip()
        if not eq or not name.replace("_", "").isalnum():
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        else:
            value = value.split(" #", 1)[0].rstrip()
        out[name] = value
    return out


def load_dotenv(path: Path) -> dict[str, str]:
    """The `.env` file's variables ({} if there is none or it cannot be read)."""
    try:
        return parse_dotenv(Path(path).read_text(encoding="utf-8-sig"))
    except OSError:
        return {}


class KeyStore:
    """Where the key comes from: `pasted` (the panel) > the real environment > `.env` (`dotenv`, read once)."""

    def __init__(self, dotenv: dict[str, str] | None = None, environ=os.environ):
        self._pasted: str | None = None
        self._lock = threading.Lock()
        self.dotenv = dotenv or {}
        self.environ = environ

    def paste(self, key: str | None) -> None:
        with self._lock:
            self._pasted = (key or "").strip() or None

    def get(self) -> tuple[str | None, str | None]:
        """(the key, where it came from: "panel", "env" or ".env"), or (None, None)."""
        with self._lock:
            if self._pasted:
                return self._pasted, "panel"
        if self.environ.get(ENV, "").strip():
            return self.environ[ENV].strip(), "env"
        if self.dotenv.get(ENV, "").strip():
            return self.dotenv[ENV].strip(), ".env"
        return None, None
