# Kinematic Entourage

Architecture thesis prototype: spatially informed, editable entourage for architectural drawings.
A plan (Revit / IFC, or the Swiss Dwellings dataset) is converted to a `PlanModel`, from which a
layered suitability field is computed: where a figure could plausibly be, from plan geometry alone
(no activity, gesture or body-type classification, ADR 0015). Placement seeds are sampled from that
field; editable 3D rigs and plan / section entourage come later (`docs/roadmap.md`).

## Layout

| path | contents |
|---|---|
| `backend/src/kinematic_entourage/` | Python package: `ingest/` (IFC, Swiss Dwellings -> `PlanModel`), `field/` (grid, context, layers, composition, rendering), `seeds/` (Populate), `server.py` (workbench API), `cli.py` (`ke`) |
| `backend/tests/` | pytest suite (fixtures, layers, seeds, API) |
| `web/` | heatmap workbench (React + TypeScript + Vite) |
| `fixtures/` | synthetic IFC plans and a 50-apartment Swiss Dwellings subset (see `fixtures/README.md`) |
| `scripts/` | dataset extraction and profile comparison |
| `docs/` | roadmap, decisions (ADRs), research notes, results |

## Setup

Requires Python 3.12 with [uv](https://docs.astral.sh/uv/) and Node.js.

```sh
uv sync                     # Python environment (python -m uv ... if uv is not on PATH)
cd web && npm install       # UI dependencies
```

## Commands

```sh
uv run pytest -q                                    # all tests
uv run ruff check backend scripts                   # lint (ruff format to format)
uv run ke field <plan.ifc|plan.json> --profile <name>   # compute a field, PNGs to runs/
uv run ke fixtures                                  # regenerate fixtures/synthetic/*.ifc
uv run ke serve                                     # workbench API on :8000
cd web && npm run dev                               # workbench UI on :5173
cd web && npx tsc -b && npm run lint && npm run format:check
```

## Conventions

Architecture rules (what layers may measure, how they are combined, where tunables live) are in
`CLAUDE.md` and the decision records in `docs/decisions/`; read them before changing the pipeline.

## Data and licensing

Academic use. The Swiss Dwellings subset is CC BY 4.0 and requires attribution: Swiss Dwellings
v3.0.0, Archilyse AG, doi:10.5281/zenodo.7788422. Mixamo raw files and SMPL-X models are never
committed. Generated output (`runs/`) and downloaded datasets (`data/external/`) are not tracked.
