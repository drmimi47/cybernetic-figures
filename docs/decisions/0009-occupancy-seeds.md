# 0009 Occupancy seeds: N people drawn from per-activity fields

Status: superseded by 0010 (2026-10-18): activity inference removed; placement samples one layer.

## Context
The five layers (clearance, circulation, exterior, threshold, turning) are good enough to start
placing people, though all of them will still change, some may go and more will come, and
furniture / richer plan context arrive later. The workbench needs "type N, press Populate":
N dots in the most informed places. The question is how to merge the layers.

## Decision
- **No single blended map.** The layers mean opposite things for different people: a walker
  belongs on the circulation route a standing group avoids; a doorway is right for walking and
  wrong for waiting. Averaging them into one field would put everyone in a compromise that suits
  nobody. Instead the merge has three readable steps:
  1. **Who**: N is split over activities by `seeds/occupancy.yaml` `mix` (standing_conversing
     0.45, walking 0.35, waiting 0.15, wheelchair_user 0.05, seated 0), largest remainder.
  2. **Where each fits**: each activity's existing profile (`field/profiles.yaml`) combines the
     layers with its weights, gates and room priors via `field/compose.py`, the only
     composition formula. Every layer is used by at least one activity: circulation (walking),
     clearance (all), exterior (waiting), threshold (gate for every stationary activity),
     turning (wheelchair).
  3. **Draw**: people are placed one at a time, activities interleaved in proportion to their
     counts. Each is drawn with density ~ suitability^`sharpness` (3) over floor not taken;
     taken = closer than the two bodies' radii plus `personal_space` (1'-6", Hall's close
     personal distance) to anyone already placed.
- **Drawing, not argmax.** Always taking the best cell stacks everyone in the single best room
  (and depends on ties); drawing spreads people over every good spot, in proportion to how good
  it is, which is what occupancy looks like. Sharpness 3: 3% of people land below suitability
  0.3 on the Swiss sample (2: 9%, 1: 27%).
- **Deterministic**: a fixed `seed` gives the same layout; the workbench increments the seed per
  click so pressing Populate again shows another arrangement.
- **Robust to layer changes**: a profile weight or gate naming a removed layer is ignored with a
  warning; an activity whose field is empty on a plan (seated without furniture) is dropped and
  its share goes to the others; if not everyone fits, as many as fit are placed, with a warning.
  A new layer joins seeding by adding it to the relevant profiles; a new activity by adding a
  profile and a `mix` share.
- API `POST /api/populate {plan_id, count, seed, layer_params}`: uses the workbench's current
  layer parameters, on the same furniture-free plans. The body-radius slider (layer display) is
  not used: each activity has its own radius in its profile.

## Consequences
- Dots are drawn to scale (body radius; wheelchair 0.40 m), coloured by activity.
- 12 people: 0.4-3.9 s on first Populate of a plan (the wheelchair-radius layers are computed
  then), well under 1 s after; 200 people in an 80 m2 apartment: 86 fit at 1'-6" spacing.
- Room priors enter through the sharpness power (a bedroom prior 0.4 weighs 0.064), so bedrooms
  are rarely used with the default mix. Shares, sharpness and priors are hypotheses for M4.
- Not yet: groups (conversing pairs facing each other), orientation, seated people (needs
  furniture), per-room counts. Seeds are positions only; rigs come next.
- Fixed a circulation crash found here: a room touching the rest of the floor only corner to
  corner (at the wheelchair radius) gave fast marching no zero contour.
