# 0030 Wheelchair turning space: doorways and passages roll to a turning space

Status: accepted (2026-10-19). Amends 0008 (turning space coverage). Layer removed in 0042.

## Context
In the workbench the author saw door gaps drawn as dark necks with an hourglass of black between
the jambs, and a hallway wide enough for a chair reading near black in one stretch. Cause: a cell
scored only by the turning spaces covering it. A door gap (about 0.8 m) or a 1 m passage holds no
4'-0" circle and no T, so it read 0, and the mouths in front of it caught only the dim rims of
circles in the rooms. But every standard doorway takes a wheelchair: the chair rolls through and
turns on the far side.

## Decision
- **Passable floor**: where a `pass_width` disc fits (morphological opening; 32" = 0.8128 m, the ADA
  404.2.3 door clear width and the 403.5.1 minimum at a pinch), plus every door gap whatever width
  the plan draws.
- **Rolling**: on passable floor, a cell takes the best turning value it can roll to, less the
  distance rolled times the repositioning rate, (1 - `reposition_value`) per `full_diameter` / 2
  (0.39 per metre): the slope the value already has inside a turning space, continued. It keeps
  its own turning value where that is higher, so open rooms are unchanged.
- One new parameter, `pass_width` (layers.yaml); the rate is derived, not a new tunable.

## Consequences
Swiss fixtures (50 plans, 2" grid; `runs/turning_doors/doors.py`):

| | door gap median | darkest cell per door, median | doors with a cell < 0.1 | free floor mean | free floor < 0.05 |
|---|---|---|---|---|---|
| before | 0.49 | 0.33 | 20% | 0.792 | 2.3% |
| after | 0.66 | 0.57 | 0% | 0.808 | 0.9% |

- Doorways read like the floor along the wall beside them (tested), with no black neck.
- A passage too narrow to turn in grows darker with its distance from a place to turn (tested),
  which reads as "how far must I roll to turn around"; a dead end far from any turning space still
  goes black, and so does a closed-off space with no door.
- Compute is unchanged (median 0.53 s per plan at 2").
