# Roadmap

Central hypothesis: a spatial field computed from BIM geometry (where a figure could be; activity
profiles removed for now, ADR 0015)
proposes figure placements that architects judge as plausible as their own, and makes
populating a drawing substantially faster (survey, deck slide 8: 65% of 20 respondents
spend > 30 min per drawing).

Current focus (per author, 2026-10-17): **heatmap quality** first; everything after M4 is planned only.

| Milestone | Goal | Status |
|---|---|---|
| M0 Foundations | git, uv env (py3.12), docs, web shell | done |
| M1 Fixtures + ingestion | synthetic IFC (7), Swiss Dwellings (50), IFC/Swiss -> PlanModel, validation | done; Revit plans pending |
| M2 Heatmap v1 | 9 layers, 6 profiles + 3 baselines, CLI, invariants | done; now 6 layers + 3 baselines, activity profiles removed (ADR 0015) |
| M3 Heatmap workbench | web viewer: layers, hover breakdown, weight sliders, A/B, annotation mode | core done (2026-10-17); A/B + annotation mode next |
| M4 Evaluation + tuning | annotation benchmark, saliency metrics vs baselines, fitted weights | after M3 |
| B Seeds + rigs | Poisson-disk seeds, MPFB2/Quaternius rig in three.js, plan SVG | seeds prototyped in the workbench: Populate samples from the displayed layer (ADR 0010, 2026-10-18); rigs planned |
| C Interactive | clearance sensing, alternatives, timed user study | planned |
| D Research | learned placement (GenZI/POSA), prompt -> weights, rig-constrained stylisation | planned |
| E Inputs/outputs | sections/elevations, Rhino, raster plans | planned |

## M3 Heatmap workbench
Now a per-layer tuning tool: composite, weights, gates and contribution view removed from the UI,
furniture stripped from served plans, uniform layer and placement-mask view removed, grid fixed at 2", dimensions shown in feet and inches, IFC upload removed (2026-10-17). Edge band removed (ADR 0004, 2026-10-18). Clearance reviewed: entrances detected from geometry with an open apron, hairline room gaps closed, body radius 9 1/4" (ADR 0005, 2026-10-18). Circulation rebuilt as room-to-room trips with a fixed share scale (ADR 0006, 2026-10-18). Door threshold: swing zones bounded by walls, white = clear, used as a gate (ADR 0007, 2026-10-18). Turning space scored by covering circles and T-turns (ADR 0008, 2026-10-18). Clearance comfort margin relative to the best reachable gap (ADR 0011, 2026-10-18); black-to-white ramp shortens with the space on offer, `sharpness` 1.5 tuned in the workbench (ADR 0012, 2026-10-18). Exterior conditions reviewed (docs/results/2026-10-18-exterior-layer-review.md) and replaced by two view layers at standing eye height: outlook (View out, EN 17037 sight angle) and arrival (Entrance view, Hall distances), with wall / window heights from ingestion, half walls and interior windows passing sight, balconies found from geometry, and a facing field that gives Populate headings (ADR 0013, 2026-10-18). Layer labels renamed for the workbench (ids unchanged): Wall clearance, Entrance sightline, Door swing clearance, Wheelchair turning space; dropdown texts shortened (2026-10-18). Activity profiles (walking, standing_conversing, waiting, seated, wheelchair_user) removed from profiles.yaml; layer-only baselines remain (ADR 0015, 2026-10-18). Colour scale and Populate audited across all 6 layers: one absolute grey scale, sampling proportional (no violations in 5,040 runs); stale placements hidden after parameter changes (2026-10-18); a no-fit hatch was tried and removed. Populate samples by max(value, 0.05) ^ focus (default 2): people stay off circulation's dark tail, and no layer rules a spot out (black is rare, never impossible) (ADR 0016, 2026-10-18). Doors hidden by default; heatmap drawn under the walls to their centre line so it meets angled walls without white steps (2026-10-18). Door swing clearance reviewed and narrowed to Doorway clearance: doorways always, swings only where the IFC records them (operation type + placement), never guessed; layer texts made activity-neutral (ADR 0014, 2026-10-18). Grid refined from 2" to 1" for workbench, API, CLI and Populate, for furniture-scale gaps; turning cached across body radii (ADR 0017, 2026-10-18). Debug view shows every plan feature in its own bright colour; temporary plan-colour controls and the smooth toggle removed (2026-10-18). Circulation routes on the floor a body reaches, up to the walls, instead of copying values into a band one body radius wide; the body's size stays with Populate (ADR 0020, 2026-10-19). Reason layers (Circulation, View out, Entrance sightline) map onto `base`-1 (0.5) so "no reason" dims a multiply instead of blacking it out; Populate's focus renamed tolerance, default 1 (ADR 0021, 2026-10-19). Layer review: Doorway clearance removed (ADR 0022); layers combined by role, attractors averaged, Wall clearance multiplies, Wheelchair turning space a check view, reason base back to 0 (ADR 0023); Entrance sightline replaced by Visibility (isovist area) and the entrance weighs double in Circulation (ADR 0024); Sun layer with the plan's site (IFC location + true north), Swiss frame found not north-up (ADR 0025) (2026-10-19). Visibility and Sun tried and removed; roles dropped, every shown layer averaged alike, Wheelchair turning space an ordinary layer again (ADR 0026, 2026-10-19). View out sees through every doorway, entrances included (`doors_open` removed); floor at 0 down from 11% to 4% on the median Swiss plan (ADR 0027, 2026-10-19). Circulation: trips to the outside end on the entrance gap's outer face and walk through the doorway, entrance weight 4; the floor runs white into the entrance (gap face median 0.68 -> 0.99; ADR 0028, 2026-10-19). View out casts sight from the entrance like a window: floor within 1 m of it 0.34 -> 0.92 (ADR 0029, 2026-10-19). Wheelchair turning space: door gaps and passages at least 32" wide take the value of the turning space a chair rolls to, falling 0.39 per metre rolled; doors with a black spot 20% -> 0% (ADR 0030, 2026-10-19). Circulation routes bow through rooms toward their middle (`room_centering` 3); opacity slider defaults to 1.00 (ADR 0031, 2026-10-19). Earlier: per-layer modules + layers.yaml, `ke serve` API, single/all-layer views, value/contribution
modes, weights + gates (client-side recompose), layer params + body radius (server), cell
breakdown, door/window overlays, Copy YAML, IFC upload. Affordance zones and isovist visibility
removed, entrance view generalised to exterior doors + windows (ADR 0003). Remaining: A/B compare, annotation mode, PNG/SVG export.

Original scope:
- FastAPI: `GET /plans`, `POST /plans` (upload IFC), `GET /field?plan&profile&res`,
  `POST /field` (weights override -> recompute), `GET /breakdown?x&y`, `POST /annotations`.
- Web (Autodesk-Viewer-like): left browser (levels, categories, layer toggles); centre SVG
  plan + colour-mapped field, pan/zoom/measure; right properties panel with per-cell layer
  contributions; profile picker + weight sliders; A/B compare; PNG/SVG export.
- Annotation mode: click "where I would draw a person doing X" -> JSON per plan/profile/annotator.
- Acceptance: slider -> refreshed field < 1 s on fixtures; annotations persist.

## M4 Evaluation
- 20-30 plans (synthetic + Swiss + Revit) x profiles, annotated by the author + 3-5 peers.
- Metrics: AUC-Judd, NSS, KL, hit-rate@k (Bylinskii et al. 2018 saliency methodology).
- Baselines: `baseline_uniform`, `baseline_clearance`, `baseline_circulation` (slide 12 model).
- "Training": logistic regression of layer weights on annotations; held-out plans only.
- Acceptance: a layer or layer mix beats the baselines on held-out NSS/AUC for "where would you draw a
  person" annotations (activity-specific annotations only if activity profiles return, ADR 0015).

## Known limitations of v1 (track in M3/M4)
- Door swings come only from IFC operation types (Swiss Dwellings records none); unverified on a real Revit export yet (ADR 0014).
- View layers: door and wall glazing is not read (doors opaque unless onto open-air floor); undrawn
  courtyards / light wells inside the plan are not outside; Swiss heights are dataset defaults (ADR 0013).
- Profile weights are literature/standards-informed guesses, not yet fitted.
- Single level per run; multi-storey Revit exports produce one PlanModel level each.
