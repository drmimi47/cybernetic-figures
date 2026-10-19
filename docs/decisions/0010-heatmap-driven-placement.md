# 0010 Heatmap-driven placement (no activities)

Status: accepted (2026-10-18). Supersedes 0009. Amended by 0016: Populate samples by max(value, 0.05) ^ focus
(default 2), not linearly, and value 0 no longer rules a spot out.

## Context
ADR 0009 split N people over inferred activities (standing, walking, waiting, wheelchair) with
behavioural shares, a sharpness exponent and a 1'-6" personal-space gap. The author asked to drop
all activity inference for now: placement should answer only "where can a body logically be,
given the suitability values of the heatmap being viewed", and multi-layer aggregation is out of
scope until the layers settle.

## Decision
- **Input: one layer**, the one displayed in the workbench (`POST /api/populate {layer, count,
  body_radius, seed, layer_params}`). Its values are float32 in [0, 1] on an absolute per-layer
  scale; they are used as given (no re-normalisation, no exponent).
- **Valid region**: the layer restricted to `Context.floor_mask(body_radius)`, the floor where the
  body fits and that is reachable from an entrance. Walls, obstacles, slivers and unreachable rooms
  are excluded; cells with value 0 are never chosen. Non-finite values are excluded and negative
  ones set to 0, each reported.
- **Sampler**: weighted random sequential placement of hard discs. Each body centre is drawn
  from the cells still free with P(cell) = w(cell) / sum of free w, then every cell closer than
  two body radii is removed (bodies may touch, never overlap; with radius 0 only the cell itself,
  so no duplicates). Draws are exact: a cell is proposed by binary search on the cumulative
  weights and accepted if still free (rejection sampling); after 32 consecutive rejections the
  cumulative weights are rebuilt over the free cells. Proportional sampling is scale-invariant,
  so any positive rescaling of a layer gives the same placements.
- **Exactly N when feasible; explicit otherwise.** n > number of valid cells is impossible and
  reported. Sequential placement can jam below the true packing capacity (random sequential
  adsorption of discs jams near 55% coverage, hexagonal packing reaches 91%), so a short run is
  retried with up to 5 independent streams derived from the seed; the best is kept and the
  shortfall reported ("only k of N fit without overlap ... a denser arrangement may exist").
  An empty field places nobody, with a warning.
- **Reproducible**: `numpy.random.SeedSequence(seed)` spawns the streams; same request, same
  placements. The workbench increments the seed per click.
- **Modular for later aggregation**: `placement_field(engine, layer, radius, params)` builds the
  weights; `place(weights, grid, n, min_dist, seed)` samples any non-negative raster. A future
  multi-layer field replaces only the first.
- Removed: `seeds/occupancy.yaml` (activity mix, sharpness, personal space), activity fields,
  apportioning, interleaving, per-activity markers and legend.

## Consequences
- Density follows the layer linearly: a large area at 0.2 can attract more people than a small
  area at 1.0, which is what proportional sampling means; a sharper preference would be an
  explicit transform of the field, recorded when introduced.
- Placements are cell centres (2" grid); no sub-cell jitter.
- The body radius is the workbench slider value, the same radius the layers are computed with.
- Profiles and `field/compose.py` are untouched; seeding no longer uses them.
