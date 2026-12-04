# CLAUDE.md

**Cybernetic Figures: Perceptants in an Architecture of Intention** (title, ADR 0114; the code keeps the name
kinematic-entourage, and the UI calls a seed with a participant type a perceptant, e.g. Perceptant 3).
Architecture thesis prototype: Revit plan -> PlanModel -> layered suitability field (where a
figure could be; no activity / gesture / body-type classification, ADR 0015) -> (later) seeds -> editable 3D rigs -> plan/section entourage. `docs/roadmap.md`
is v1's phase history (its log stops at ADR 0113); read `docs/decisions/` before changing architecture.

## Versions (this is the `v2` branch)
- **v1**, the workbench in `backend/` and `web/`, is finished: branch `main`, tag `v1-thesis` (never move the tag).
  On this branch, leave `backend/` and `web/` as v1 left them. v1 fixes are committed to `main`, then `main` is
  merged into `v2`.
- **v2** is a product-style launch page that explores, explains and proposes, built to pitch (a funding panel, a
  pre-seed round, a hackathon). It is hand-built in `site/` with Vite + React + TypeScript, its home page a
  scroll-driven story in the manner of Elephant (not started). **v3**, the working product, is due at the end of
  spring 2027. The plan for both is `docs/v2/review-and-brief.md` (§0, §0b with its design direction, §5): read it
  before any v2 work.
- The site carries no Built / Tested / Proposed labels: the author presents it in person and says what is in
  development. It shows rather than tells; every image and number on it still comes from real v1 output, a spike or
  a clearly drawn proposal.
- To run both workbenches at once: v2 from this folder with `KE_UI_PORT=5180` (API 8000); v1 from the worktree
  `../cybernetic-figures-v1` with `KE_UI_PORT=5181`, `KE_API_PORT=8001` and `dev --port 8001`. Ports 5173 and 5174
  belong to another project.

## Working style
- Subagents by default: when the user asks for a task, run it as a background subagent (one per independent task,
  each with a full brief), so the terminal stays free for the user to keep working and asking for other things at the
  same time. The main session coordinates: it briefs the agents, keeps them out of each other's files, reviews what
  they report (with screenshots), runs the final checks, and commits only when asked. Quick lookups, answers and
  one-line edits can be done directly.
- Parallel agents and git (decided 2026-12-04):
  - Commit often: once the user approves a finished task, offer to commit it to `v2`, so little work lives long
    uncommitted (worktrees start from the last commit and would not see it).
  - Snapshot before each parallel run: before starting agents, save the whole working tree to a hidden ref
    (`git stash create` + `git update-ref refs/wip/<timestamp> <sha>`; nothing in the tree or branch changes), so any
    lost or clobbered edit can be recovered. Untracked files need `git add` to an index copy first, or a note.
  - Shared tree by default: agents work in the main folder so the user can watch changes live on the dev server (v2
    site :5190). Each brief names the files the other running agents own; agents re-read a file right before editing
    it, never swap files in the tree while the dev server serves them, and never restart the dev server.
  - Worktrees only for large or risky refactors, experiments the user may throw away, two tasks that must edit the
    same files, or work that needs no live preview. Each worktree gets its own dev server port (not 5173/5174/5190),
    links the existing `site/node_modules` instead of downloading, and links what it needs from the git-ignored
    `data/external/`, `runs/` and `.env` (never copied into commits). The main session merges it back and resolves
    clashes, `site/README.md` and re-exported images especially.

## Commands
- `uv run pytest -q`: all tests (must pass before finishing any change)
- `uv run ke field <plan.ifc|plan.json> --profile <name>`: compute a field and render PNGs to `runs/`
- `uv run ke fixtures`: regenerate `fixtures/synthetic/*.ifc` from `synthetic/specs.py`
- `uv run python scripts/compare_profiles.py <plan>`: metrics of every profile vs the Path Activity-only baseline
- `uv run ke dev` (or double-click `workbench.cmd`): the whole workbench in one window, API :8000 reloading on
  backend changes + UI :5173, opened in the browser (ADR 0113); `uv run ke serve` + `cd web && npm run dev` still
  run them apart
- `cd web && npx tsc -b && npx oxlint src`: type-check + lint the UI
- `cd web && npm test`: UI unit tests (Vitest, `web/tests/`; must pass before finishing a UI change)
- `uv run ruff check backend scripts` + `uv run ruff format backend scripts`: lint + format Python (config in pyproject.toml)
- `cd web && npm run format`: format the UI (Prettier, `.prettierrc.json`)
- uv may not be on PATH on this Windows machine: `python -m uv ...` works.

## Rules
- Everything downstream of ingestion consumes `PlanModel` only, never a source file.
- Layers measure plan geometry only (no guessed furniture-use zones; see ADR 0003).
- Fields must stay deterministic and interpretable: each layer in `field/layers/` is
  separately inspectable, and tunables live in `layers.yaml` / `profiles.yaml`.
  Weights are hypotheses; change them with evidence (annotations, metrics) and record why.
- Every layer is treated alike (ADR 0026): layers are combined as their mean (`compose.combine`), weighted only
  by the workbench's influence sliders (default 100%, Exterior Visibility 75%: `LayerDef.influence`, ADR 0045, 0051); no layer roles, no layer vetoes a spot.
- Keeping figures off walls is Populate's job (body centres only where the body fits); layers do not
  offset or copy values into a one-body-radius band along walls to do it (ADR 0020).
- Add a layer: new module in `field/layers/` exporting `LAYER = LayerDef(...)` (one-sentence `summary`) with a
  documented `Params` dataclass (each `param` has a plain `label` for the workbench, ADR 0044) and `compute(ctx, radius, params) -> float32 [0,1]` (optionally `facing(ctx, radius, params)`, and `lines(ctx, radius, params,
  count, seed)`: the geometry behind its values, drawn from the real computation, display only, ADR 0052); register it in
  `field/layers/__init__.py`; add its block to `layers.yaml` (tests enforce yaml == params).
  No tunable constants inside `compute`.
- The workbench (`server.py`, `web/`) shows layers on furniture-free plans; each layer's eye only shows or
  hides it, and its influence slider sets its weight in Populate and its opacity (ADR 0045). No other
  weights or blend-mode UI while layers are being tuned. Profile weights live only in `field/profiles.yaml`
  (loaded by `field/compose.py`; used by `ke field` and the M4 evaluation).
- Add a measure (Sense step, ADR 0087, 0089): new module in `sense/measures/` exporting `MEASURE = MeasureDef(...)`
  (one-sentence `summary`, unit m / m2 / share) with a documented `Params` dataclass, `compute(view, at, params)
  -> Reading` and `phrase(reading, params)`; register it in `sense/measures/__init__.py`; add its block to
  `field/sense.yaml` (tests enforce yaml == params). Measures read the view across the plan (`field/vision.py`)
  and plan geometry only, and say only what a floor plan supports; phrases come from fixed templates and
  thresholds and always state their number (no activity inference, ADR 0015).
- Placement seeds (`seeds/`, ADR 0010, 0016, 0018, 0026): Populate samples body centres by
  max(value, 0.05) ^ tolerance (default 1.5, ADR 0021, 0047, 0051), value = every layer's mean weighted by influence
  (ADR 0045), shown or not, black never impossible (`placement_field` builds weights, `place` samples);
  no activity inference.
- Live demo (ADR 0115): the walkthrough is `web/src/demo/script.ts` (steps: title, text, `run` played by the
  fake cursor in `demo/engine.ts` on the real UI); each `run` must work from any state. Keep it under 5 minutes.
- Automatic Populate (ADR 0117): `web/src/brief.ts` reads a brief by fixed word rules (people, types, an activity
  word -> a pose from `mannequin/poses.ts`); no model. Activity reaches posture only, never placement or layers.
- Render stage (ADR 0140): `render/` (backend) sends each posed mannequin's references to an image model through a
  provider adapter (`providers.py`: Gemini, model id one constant; `mock` via KE_RENDER_PROVIDER) and keys out the
  chroma green; the API key lives only in the backend (panel paste in memory > env > `.env`, never returned or
  written); renders are cached in `data/renders/` by pose, type, aid, height, style, model and prompt version;
  appearance comes only from the type, the aid, the one style line and a figure's own note in the user's words (ADR 0143;
  never the brief's activity words); the prompt places each part as the overhead reference shows it and names the
  parts the camera above cannot see (ADR 0144).
- New fixture: add a spec in `synthetic/specs.py` (ground truth), run `ke fixtures`, tests
  pick it up automatically.
- Document information lost at every conversion boundary (`SourceInfo.notes`).
- Licensing: academic use. Never commit Mixamo raw files or SMPL-X models; Swiss
  Dwellings subset requires attribution (fixtures/README.md).
- `runs/` and `data/external/` are generated / downloaded; don't commit them.
