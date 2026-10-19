# Kinematic Entourage

Thesis prototype (Patrick Rodriguez, Colloquium 2, Fall 2026): spatially informed, editable
architectural entourage. Revit floorplans become structured spatial data; a
**layered suitability field** proposes where human figures could be drawn, from plan geometry
alone (no activity, gesture or body-type classification, ADR 0015); later phases attach editable 3D rigs and export plan/section entourage.

See `project-slide-deck.pdf` for the thesis framing and `docs/roadmap.md` for the plan.

## Current state (M0-M2)

| Piece | Status |
|---|---|
| IFC ingestion (Revit export path) -> `PlanModel` | working, tested on synthetic IFC |
| Swiss Dwellings ingestion (50 real apartments, CC BY 4.0) | working |
| Suitability field: 6 separate layer modules, 3 layer-only baseline profiles (activity profiles removed, ADR 0015), reachability-aware masks | working |
| CLI with PNG previews | working |
| Heatmap workbench (web): per-layer views, weights, params, cell breakdown | working (M3 core) |
| Placement seeds: Populate N bodies sampled from the displayed layer (ADR 0010, 0016) | prototype |
| Revit-authored fixtures | waiting on `docs/revit-export-checklist.md` |

## Setup

Requires [uv](https://docs.astral.sh/uv/) (Python 3.12 is installed by uv) and Node 20+ for `web/`.

```sh
uv sync                 # create .venv with pinned dependencies
uv run pytest -q        # full test suite (~35 s)
```

## Heatmap workbench (local)

```sh
uv run ke serve                          # API on http://127.0.0.1:8000  (docs: /docs)
cd web && npm install && npm run dev     # UI on http://localhost:5173 (use --port 5174 if taken)
```

The workbench is for tuning **one layer at a time**; it does not show a composite heatmap.
Furniture is stripped from every plan it serves, so layers respond to walls, rooms and openings only.

- Opens on `swiss/swiss_1261c90e22`; every layer and Populate run on a fixed 1" grid (ADR 0017; a plan's
  first load takes 5 to 40 s, later views of the same settings are cached). All dimensions are
  shown in feet and inches (architectural, to the nearest 1/8"). Internally the backend, `PlanModel`
  and `layers.yaml` store SI values, so Copy YAML exports those.
- **Single layer** in the viewport (radio buttons), or **All layers** side by side.
- **Layer parameters** and **body radius** recompute on the server (changed values are highlighted, ↺ resets).
  Body radius defaults to 9 1/4": half the average (50th-percentile) adult male shoulder breadth, 1'-6 1/2".
- **Hover** any cell to read every layer's value there.
- **Doors / windows** overlays show the openings (doors are off by default). Each **entrance** (a door with floor on one side and
  nothing drawn on the other, detected from geometry; ADR 0005) is drawn heavier with an inward arrow.
  In debug view, doors no walking route can use are dashed (hover for the reason). Walls and their
  outline are black, the same as value 0. The heatmap is drawn on under the walls up to their centre
  line (inner half of exterior walls, door openings, gaps where wall pieces meet) with the nearest
  floor value, so it meets the drawn walls without white steps on angled walls; display only, the
  layers are unchanged (`server.wall_fill`).
- **Debug** shows every plan feature (doors and windows whatever their toggles) in its own
  material-ID colour, to check what ingestion recovered: walls, wall outline, windows, doors, unused
  doors, entrance arrows and every detected wall vertex (joint, a dot). The seven colours are fully
  saturated hues spread evenly around the colour wheel, dealt at random each time debug is switched
  on (`web/src/materialIds.ts`).
- **Entrance arrows** are their own feature: they stay on when doors are turned off.
- **Copy YAML** exports the changed parameters to paste into `layers.yaml`.
- **Populate** (bottom centre): type a number of people and press Populate (or Enter). Body centres
  are sampled from the **displayed layer** (current parameters and body radius), with a chance of
  max(value, 0.05) ^ focus (the focus box, default 2: people gather on the bright floor; 1 =
  proportional). Black floor counts as 5% grey: rare, never impossible, on every layer. Anywhere the
  body fits and can reach is possible; bodies never overlap. Markers keep a fixed screen size
  (QGIS-style); zoomed in, the true body footprint shows as a dashed circle; hover for the layer
  value. If fewer fit than asked, the bar says so. Each click gives a new arrangement. ADR 0010, 0016.

### Heatmap colours
Every layer is drawn in greys, black = 0 to white = 1, in the workbench and the `ke field` PNGs.
Each layer is a one-sided 0-1 suitability score with no meaningful midpoint, so a sequential ramp
fits the data; diverging maps (the old
Red-Yellow-Blue) imply a neutral 0.5 that does not exist. A black-to-white ramp is the plainest
sequential map: lightness alone carries the value, so it is perceptually even, colour-blind safe
and prints unchanged. Walls (0) read as solid black poché as in an architectural plan, and the
only colours on the drawing are the overlays (doors, and the debug colours), so they stand out
from every heatmap value.
The scale is absolute and shared: no layer is stretched, so a grey means the same value on every
layer, and Populate draws people by the same rule on every layer, max(value, 0.05) ^ focus: black
is unlikely, never impossible (ADR 0016; audit:
docs/results/2026-10-18-layer-colour-and-populate-audit.md).

## How the heatmap is built

Each layer is one module in `backend/src/kinematic_entourage/field/layers/` with its rationale,
a typed `Params` dataclass (units, ranges, descriptions) and a `compute` function:

| layer (workbench label) | file | measures |
|---|---|---|
| Wall clearance | `layers/clearance.py` | 0 where the body touches a wall; comfort margin scaled to the space the room offers (ADR 0011, 0012) |
| Circulation flow | `layers/circulation.py` | share of room-to-room trips passing each spot |
| View out | `layers/outlook.py` | horizontal angle of the outside seen at eye height through exterior windows and over railings, EN 17037 levels; facing toward the view (ADR 0013) |
| Entrance sightline | `layers/arrival.py` | share of a detected entrance in sight, Hall distances; facing toward the entrance (ADR 0013) |
| Doorway clearance | `layers/threshold.py` | gate: 1 = clear of doorways; recorded door swings (IFC operation type) grey (ADR 0014) |
| Wheelchair turning space | `layers/turning.py` | inside a turning circle (5'-0" ADA minimum, 5'-7" full credit) or T-shaped turn that fits, brightest where the chair turns on the spot |

Two files hold every tunable: **`layers.yaml`** (each layer's parameters) and **`profiles.yaml`**
(how layers are weighted into one field; only layer-only baselines ship, ADR 0015). The mix is one function, `field/compose.py::compose`:
`S = mask × prior × max(0, Σw₊L/Σw₊ − Σ|w₋|L) × Πgate`, normalised to max 1.
`uv run ke layers` prints every layer with its current parameter values.

## Usage

```sh
uv run ke fixtures                                       # regenerate synthetic IFC fixtures
uv run ke ingest fixtures/synthetic/apartment.ifc        # validation report
uv run ke ingest my_revit_export.ifc -o plan.json        # save normalized plan
uv run ke profiles                                       # list profiles (baselines)
uv run ke field fixtures/synthetic/apartment.ifc --profile baseline_clearance
uv run ke field fixtures/swiss/swiss_241b0741f6.json     # all profiles
```

Each run writes `runs/<plan>/<profile>-r<res>/` containing `heatmap.png`, `layers.png`
(every layer with its weight), `field.npz` (all arrays), `config.yaml` (resolved profile
and grid, enough to reproduce), `plan.json` and `summary.json` (digest, timings, warnings).

Profiles and layer parameters are plain YAML (`backend/src/kinematic_entourage/field/`);
pass `--profiles my.yaml` / `--layer-params my.yaml` to experiment without editing code.

## Layout

```
backend/src/kinematic_entourage/
  model.py            PlanModel (normalized plan, SI lengths, GeoJSON geometry)
  ingest/ifc.py       IFC -> PlanModel (wall cuts, IfcSpace, openings, obstacles)
  ingest/swiss.py     Swiss Dwellings rows -> PlanModel
  ingest/classify.py  name/type -> space & obstacle categories
  validate.py         geometric validation report
  field/layers/*.py   one module per heatmap layer (+ base.py helpers, registry)
  field/              context (shared rasters), zones, compose, layers.yaml, profiles.yaml, affordances.yaml, render
  seeds/              placement seeds: weighted sampling of non-overlapping bodies from one layer
  synthetic/          controlled plan specs + IFC writer (ground truth for tests)
  cli.py              `ke` command
backend/tests/        pytest suite
fixtures/synthetic/   7 generated IFC plans          fixtures/swiss/  50 real apartments
scripts/              dataset extraction, profile comparison
docs/                 roadmap, decisions (ADRs), checklists, research notes, results
backend/src/kinematic_entourage/server.py   workbench API (FastAPI)
web/                  heatmap workbench (React + Vite)
```
