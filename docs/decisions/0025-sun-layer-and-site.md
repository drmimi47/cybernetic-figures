# 0025 Sun: direct sunlight at the project's place, date and time; plans carry a site

Status: superseded by 0026 (Sun layer and plan site removed; the Swiss orientation finding stands) (2026-10-19). Amended 0013 (View out stays timeless; the sun is its own layer).

## Context
The author asked for geolocation and sun position so figures can settle where the sun is at the
project's time and date. Folding it into View out would make a timeless measure (EN 17037 sight
angle) change with the hour and the season, and hide which of the two moved a spot, so it is a
separate attractor that the role rule (ADR 0023) averages with the other reasons.

The plan frame's orientation is the hard input. The Swiss Dwellings ingest docstring claimed "+x east,
+y north". Checking that against the dataset's own per-room sun simulations (`simulations.csv`, 18
timestamps; `runs/layer_review/sun_orientation.py`, `sun_north_fit.py`): assuming +y north, the
correlation of our window-facing estimate with the simulated sun has a median of -0.03 over 38
apartments. Fitting a bearing per apartment, 13 of 38 fit strongly, and their bearings cluster near 0
and near 150-210 deg. The frame is site-local and not north-up, and the dataset records no location.

## Decision
- **`PlanModel.site`** (`Site`: latitude, longitude, north = compass bearing of the plan's +y,
  clockwise from true north; each None when not recorded).
  - IFC: IfcSite RefLatitude / RefLongitude (compound angles) and the 3D model context's TrueNorth
    (true north as a plan direction (tx, ty): north = -atan2(tx, ty)). A rotated site or building
    placement is not applied (SourceInfo note). Missing values are noted.
  - Swiss Dwellings: None; the docstring and notes now say the frame is not north-up.
  - Synthetic: `PlanSpec.site`; view_flat records Zurich, north 30 (round trip tested).
- **`load_layer_params`**: dataclass defaults <- layers.yaml <- the plan's records (`plan_overrides`)
  <- request overrides. A plan's site replaces the Sun layer's latitude / longitude / north; the
  workbench and the API can still override them.
- **Sun position** (`field/solar.py`): NOAA general solar position equations (about a degree; no
  refraction), clock time in a zone `utc_offset` hours ahead of UTC, dates in a fixed year (2026).
- **Sun layer** (`sun`, attractor, no facing): from each floor cell one ray runs toward the sun,
  rising at its altitude. It reaches the sun if it gets outside the plan, passing room floor below
  `ceiling` (open-air floor at any height), windows between sill and head, glazed balcony doors below
  their head, and walls of known height (railings, half walls) above their top. Walls of unknown
  height, closed doors and tall obstacles block it. value = seek on sunlit floor, 1 - seek in shade
  (`seek` 1: white = sun; 0: white = shade; 0.5: no preference). Below the horizon: all shade, warning.
  Defaults: Zurich, north 0, 21 March 10:00, UTC+1, ceiling 2.6 m, unknown windows 0.9-2.1 m.
- Thin railings are rasterised with the one-cell wall cores the contexts use (ADR 0005), or a 5 cm
  railing would fall between cell centres and read as a solid block.

## Consequences
- Cost is about half of View out's: 0.7 s at 2", 4.5 s at 1" on the largest Swiss fixture
  (736 x 1053 cells), against 1.7 s / 9.2 s.
- Neighbouring buildings, overhangs, balconies above, frames and glazing transmittance are not in the
  plan: the layer marks where direct sun can fall through the openings, an upper bound. Reveal depth is
  in it (the ray crosses the opening's footprint through the wall): on view_flat at 10:00, with the sun
  77 deg off the window's normal, only a thin band behind the window is lit.
- On Swiss plans the layer is only as right as the `north` the user sets. The dataset's per-room sun
  simulations could fit `north` per apartment, or validate the layer, later.
- The time, date and `seek` are hypotheses about the project, not measurements of the plan: they
  belong to the scenario being drawn, and like weights they need annotated evidence before being
  defaulted per season.
