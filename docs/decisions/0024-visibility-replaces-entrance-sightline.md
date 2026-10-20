# 0024 Visibility (isovist area) replaces Entrance sightline; the entrance weighs double in Circulation

Status: accepted (2026-10-19); Visibility removed by 0026; entrance weight 2 -> 4 by 0028, replaced by a fixed share of trips (50%) by 0046. Supersedes the arrival half of 0013. Amends 0006 (entrance weight).

## Context
The layer review (2026-10-19, `runs/layer_review/overlap.py`) found Entrance sightline (`arrival`) too
simple for its cost: 80% of the floor read 0, and where it did read it overlapped Circulation flow
(correlation +0.56); both are high by the entrance. Its one unique contribution was a facing direction.

## Decision
- **Entrance sightline is removed.** The entrance is favoured through Circulation instead:
  `entrance_weight` 1 -> 2 (the outside counts as two rooms: residents and visitors). Floor within 2'-0" of
  the entrance reads 2.7x Circulation's floor mean (2.1x at 1, 3.0x at 3; `runs/layer_review/visibility_probe.py`,
  25 plans, 1" grid).
- **Visibility** (`visibility`, an attractor with a facing field) is added: the floor area a standing
  person sees from each spot (isovist, Benedikt 1979), the basic measure of space syntax's visibility graph
  analysis, where visual connectivity predicts where people stop and gather (Turner et al. 2001). Sight is the
  view layers' (eye height, closed doors unless `doors_open`); the outside is View out's job and not counted.
  - Isovists are cast from spots 0.2 m apart (`sample_spacing`, 180 `rays`) on a grid of that spacing whose
    cells are transparent only if all their 1" cells are (thin walls never leak); each cell takes the value
    of the nearest spot in the same visible region. 0.4 s per plan median, 1.9 s max.
  - value = visible area / `saturation`, 30 m2: the best spot of a typical apartment sees ~29 m2 (median
    over plans of the per-plan maximum; median spot 18 m2).
  - Facing: toward the centroid of what is seen, length = that centroid's offset / the radius of a disc of
    the same area (a figure by a wall faces into the room; in the middle of a room it has little preference).
- Correlation with the other layers (body-fit floor, median): View out +0.48, Circulation -0.15, Wall clearance
  +0.14, the retired Entrance sightline -0.07: it adds information the set did not have.

## Consequences
- Facing layers are View out and Visibility. Populate's other layers still give random headings.
- The Swiss Dwellings simulations (`simulations.csv`, `view_isovist_*` per room) can validate Visibility's room
  means later.
