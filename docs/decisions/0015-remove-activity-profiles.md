# 0015 Remove the activity profiles: entourage is placed by where a figure could be

Status: accepted (2026-10-18). Amends 0002 (activity-conditioned fields). Amended by 0117 for posture only:
Automatic Populate poses figures from the activities a brief names; placement still reads none. Amended by 0140 for
appearance: a render's person takes its age from the type, a wheelchair from the aid and its clothes from one
style line, never from activity words.

## Context
`profiles.yaml` held five activity profiles: walking, standing_conversing, waiting, seated and
wheelchair_user. Each was a weighted mix of layers with gates, a body radius and room-type priors.
The author's direction (2026-10-18):
- the prototype is trained on Revit floor plans without furniture;
- for now there should be no walking, standing or sitting treatment of human entourage, only
  where entourage could be;
- figures may have a facing direction (Entrance sightline, View out), but are not classified by
  body type or gesture.

The profiles contradicted this. They encoded activities and gestures, and a body type
(wheelchair_user). They also depended on room-type priors (bath 0.05, bedroom 0.4, …), which the
layers deliberately avoid. The workbench and Populate (ADR 0010) never used them.

## Decision
- Remove the five activity profiles from `profiles.yaml`. Keep the three layer-only baselines
  (`baseline_circulation`, `baseline_clearance`, `baseline_uniform`), so `ke field` and
  `scripts/compare_profiles.py` still run and M4 still has its baselines.
- Keep the composition code (`field/compose.py`: weights, gates, body radius, seat placement,
  room priors). It is how activity profiles would be reintroduced. Tests exercise it with small
  neutral test-only profiles (`PROBES` in `test_field.py`), not activities.
- Keep the Wheelchair turning space layer (author's decision). It measures plan geometry against
  turning-space standards, and it does not classify the figures placed from it.
- Layer texts no longer mention walking, standing, waiting or stationary figures (ADR 0014).

## Consequences
- The fixture-level stability tests now run at 0.05 / 0.1 m instead of 0.1 / 0.2 m. The old
  `standing_conversing` profile passed at 0.2 m mainly because of its room priors: big
  constant steps between rooms correlate easily. The neutral probe at 0.1 vs 0.2 m correlates
  0.79, and the doorway gate alone 0.58, because the ~0.5 m doorway zone (ADR 0014) and
  small-room clearance ramps fall below an 8" cell. At 0.05 vs 0.1 m the probe correlates 0.97.
  The workbench grid is 2" (0.0508 m).
- M4 evaluation asks "where would you draw a person", and compares layers and layer mixes with
  the baselines, not activity profiles.
- Reintroducing activities later means adding profiles back to `profiles.yaml` and a new ADR.
