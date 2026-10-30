# 0113 One command to start the workbench

Status: proposed (2026-10-28). Tooling only; the API, the UI and the field are unchanged.

## Context
The workbench took two windows to run: `uv run ke serve` for the API (:8000) and `npm run dev` in `web/` for
the UI (:5173), each in its own PowerShell window beside the Claude Code terminal. `ke serve` didn't reload on
backend changes unless given `--reload`, so a change to a layer or a yaml tunable meant restarting it by hand.
A server started from Claude Code's own background shell is also stopped when the machine runs low on memory
while the session is idle, so the workbench is better run from a window of the author's.

## Decision
- **`ke dev`** runs the whole workbench in one window:
  - Vite's dev server for the UI as a child process, run straight on node (`web/node_modules/vite/bin/vite.js`),
    not through `npm.cmd`, whose batch wrapper asks "Terminate batch job?" on Ctrl+C;
  - the API in the same process, **reloading** when the backend package's `.py` or `.yaml` files change
    (uvicorn's reload, watched by `watchfiles`, now a dependency; without it uvicorn ignores the yaml);
  - the workbench opened in the browser (`--no-open` to skip). Ctrl+C, or closing the window, stops both.
- **`workbench.cmd`** at the repo root runs `python -m uv run ke dev`, so the workbench starts with a
  double-click (or a shortcut to it), and pauses on an error so the message stays readable.
- `ke serve` and `npm run dev` still run the two apart.

## Consequences
- One window instead of two; backend edits take effect without a restart (the UI already hot-reloads).
- If something already holds :5173 (an older `npm run dev`), Vite moves to :5174 and opens that; the API's
  port stays 8000, which the UI's proxy expects.
- The reloader adds one small supervising process to the API.
