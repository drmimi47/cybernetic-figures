# 0046 Entrance traffic is a fixed share of all trips

Status: accepted (2026-10-20). Amends 0006 (circulation as room trips), 0024 and 0028 (entrance weight).

## Context
Circulation counts one trip per pair of rooms and treated the outside as `entrance_weight` = 4 more rooms.
Room-pair trips grow with the square of the room count, outside trips only in step with it. So the
outside's share of all trips was 2w / (n − 1 + 2w): 80% on 3 trip rooms, 50% on 9, 36% on 15, 22% on 30
and 12% on 60. The building gives no reason for that drop; it is a side effect of the counting. A large
plan's entrance would read dim although everyone enters through it. The setting also read as an odd
unit ("rooms").

A size study of the 50 Swiss plans (`runs/scale_review/study.py`; 17–127 m², 3–15 trip rooms) showed:
- View out does not depend on plan size (Spearman ρ ≈ 0 with area); it measures angles.
- Circulation darkens with size: mean 0.78 → 0.39, ρ = −0.84 with area. Part of this is real: walking
  lanes have a physical width, so they cover less of a big plan's floor. Part is this drop in the
  entrance's share.

## Decision
- **`entrance_share`** (label "Entrance traffic", default 50%, 0–95% in 5% steps) replaces
  `entrance_weight`. Trips to and from the outside are that share of all trips on every plan. They are
  still shared equally among the rooms, and every room pair still exchanges one trip.
  - Each room exchanges `S (n − 1) / (2 (1 − S))` trips with the outside (`circulation.outside_per_room`).
  - A single room has no room pairs, so all of its trips are to the outside.
- **Why 50%.** It equals the old 4 rooms on a 9-room plan; the median plan has 8. Compared with the old
  rendering on the 50 plans (`runs/scale_review/entrance_share.py`), 50% changed it least of 40–60%:
  - **Typical spot:** changed by 0.011 on the 0–1 scale (about 3 grey levels).
  - **Worst plan:** changed by 0.037 (the 3-room plan).
  - **Mean brightness:** shifted by +0.005 in the median.
  - **Smallest plans (3–5 rooms):** about 0.03 brighter. Their entrance share falls from 67–80% to 50%,
    and room-to-room routes cover more floor.
  - **Largest plans (12–15 rooms):** about 0.015 darker.

## Consequences
- The entrance and the routes from it stay bright on plans of any size.
- Room-to-room routes in very large plans (tens of rooms) still dim, because each pair is a smaller share
  of trips. That and the fixed 30% "White at" point would need a look with a large test plan; no fixture
  goes past 15 rooms.
- Workbench overrides and saved YAML of `entrance_weight` no longer apply (`load_layer_params` rejects
  the old key).
