# 0017 Fields computed on a 1" grid

Status: accepted (2026-10-18).

## Context
The workbench computed every layer and Populate on a fixed 2" grid (0.05 m); `ke field` and
`compare_profiles.py` defaulted to 0.1 m (about 4"). A cell is wall, floor or obstacle by its centre,
so anything narrower than about one cell is resolved only to within a cell. Entourage is meant
to work with furniture (plans are served furniture-free while layers are tuned), and the gaps that
matter there are a few inches: a chair pulled to a table, a passage between a bed and a wardrobe,
a body's clearance to a counter. At 2" a 1'-6" gap can read as 1'-4" or 1'-8" depending on where
it falls on the grid. The tool analyses one plan at a time, so a slower load is acceptable.

Measured on the workbench plan `swiss/swiss_1261c90e22` (133 m2 floor) and `synthetic/apartment`,
all six layers, default parameters, first load:

| | cells | first load | heaviest layers |
|---|---|---|---|
| swiss_1261c90e22 at 2" | 129k | 1.9 s | circulation 0.7 s, turning 0.5 s |
| swiss_1261c90e22 at 1" | 500k | 17.8 s | circulation 6.0 s, turning 5.7 s, outlook 2.7 s |
| apartment at 2" | 46k | 1.0 s | |
| apartment at 1" | 179k | 5.2 s | |
| swiss_3a8dd9c5a0 at 1" (largest fixture, 15 rooms) | 775k | 42 s | |

The 1" fields refine the 2" ones rather than change them: sampled at the 2" cell centres, the mean
absolute difference per layer is 0.002 to 0.018 (on the 0 to 1 scale) on both plans, and every
layer's mean over the floor moves by at most 0.012. Every tunable is in metres, so no parameter
changes meaning; the few constants measured in cells (turning's quarter-cell radius step and
one-cell anti-aliasing blur, the one-cell cores of walls thinner than a cell) get finer with the grid,
as intended.

## Decision
- `DEFAULT_RES = 0.0254` (1") in `field/compose.py` is the grid for the workbench (`web/src/App.tsx`
  `RES`), the API defaults (`/api/layers`, `/api/populate`; requests may ask for 0.02 m to 0.5 m), `ke
  field` and `scripts/compare_profiles.py`.
- Turning does not depend on the body radius, so it is computed once per plan and parameters and
  cached on the context (`ctx.memo`), as the view layers already are. Changing the body radius no
  longer recomputes it (5.7 s saved per change on the workbench plan); its values are unchanged.
- Tests that check invariants and determinism keep an explicit 0.1 m grid so the suite stays fast;
  `test_one_inch_grid_agrees_with_two_inch` checks every layer at 1" against 2".

## Consequences
- A plan's first load takes about 5 to 10 times as long (5 s to 42 s on the fixtures; 18.6 s for the
  workbench plan through the API);
  results are cached per plan, body radius and parameters, so returning to a setting takes about 1 s (the transfer).
  A body-radius change recomputes clearance, circulation and doorway clearance (9 s on the
  workbench plan); a single layer's parameter recomputes that layer only.
- Responses carry about 4 times the data (17 MB for the workbench plan).
- Circulation dominates and grows with rooms x cells (one fast-marching pass and one sparse solve
  per room); it is the first place to optimise if loads become a problem.
- The engine's layer cache keeps every computed setting for the server's lifetime, now 4 times as
  large per entry (2 MB per layer at 1" on the workbench plan); a long tuning session grows memory.
