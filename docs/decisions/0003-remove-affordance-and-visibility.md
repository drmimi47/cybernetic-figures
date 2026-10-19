# 0003 Remove affordance zones and isovist visibility; exterior conditions

Status: accepted (2026-10-17). Amends 0002. The exterior conditions layer is superseded by 0013
(outlook and arrival); the removal of affordance zones and isovist visibility stands.

## Context
The heatmap stage has to be clear and trustworthy before anything is built on it. Two layers
did not meet that bar:
- **Affordance zones** guessed use areas from furniture category, side and depth rules
  (`affordances.yaml`). Those are assertions about intent, not measurements of the plan, and
  they also fed circulation (furniture "destinations") and the `working_at_counter` gate.
- **Visibility (isovist area)** is resolution-sensitive and weakly linked to indoor occupancy
  (see research notes), and in practice it acted as a smooth background term.

The entrance-view layer treated an exterior door as an aperture to the outside. Windows are
the same kind of aperture, so they belong in the same calculation.

## Decision
- Delete the `affordance` and `visibility` layers, `zones.py` and `affordances.yaml`.
  Circulation is door-to-door only (the slide-12 model).
- Drop the `working_at_counter` profile: it was defined by the affordance gate and has no
  measurement left. `seated` is a uniform field on seat footprints (its mask already places
  bodies on seats). The gate mechanism remains in `compose` but no profile uses it.
- Replace `entrance_view` with **`exterior`** ("Exterior conditions"): line of sight to the
  outside through exterior doors *and* windows. Sight origins are spread along each
  opening's width, rays pass through the opening itself, and doors and windows have separate
  strengths (`door_strength`, `window_strength`). Openings come from the `IsExternal` flag;
  if a plan flags none of a kind, all of that kind are used, with a warning.
- Windows are now flagged exterior in the synthetic fixtures and the Swiss subset.

## Consequences
- Every remaining layer is a geometric measurement of the plan (distances, paths, sight lines,
  door zones, turning space).
- Removing the smooth terms exposed a rasterisation bug: walls thinner than a cell could fall
  between cell centres and vanish (3 7/8" vs 7 7/8" grid correlation was 0.51-0.85 on the apartment).
  Walls thinner than a cell now keep a one-cell core (`thin_wall_cores`); correlation is
  0.96-0.98, and nothing changes for walls at least one cell thick.
- `docs/results/2026-10-17-circulation-vs-activity.md` describes the earlier layer set.
