# 0027 View out sees through every doorway

Status: accepted (2026-10-19); the entrance is a view out since 0029. Amends 0013 (door gaps closed for sight unless under `doors_open`).

## Context
View out stopped sight at door gaps: interior doors were closed unless the `doors_open` share (default 0)
opened them, and entrances were always closed. A room without its own window read black even when it
opened straight onto a bright room, which made plans darker than the author wants. A door's state is
not in the plan, and whether it stands open is a guess either way.

## Decision
- **Door gaps never stop sight in View out.** Every door, entrances included, is open for sight:
  `outlook` casts its isovist-like sight through doorways as if all doors stood open
  (`sight.sight_mask` with every door in `open_doors`).
- **`doors_open` is removed** from `outlook` (layers.yaml, Params): there is no closed state left to mix.
- **The outside stays opaque.** Undrawn ground around the plan is not see-through, so an open front
  door does not become a view out. Views still start only at exterior windows and open edges
  (railings), and walls and tall obstacles still block them.

## Consequences
Measured on the 50 Swiss fixtures (body-fit floor, 2" grid; `runs/outlook_doors/whiteness.py`):

| | before | after |
|---|---|---|
| median of plan means | 0.76 | 0.81 |
| median share of floor at 0 | 11.1% | 4.4% |

Mean gain per plan: median +0.04, up to +0.21. No plan got darker anywhere.

- Windowless rooms (baths, storage) now read the view through their doorway, along the line of
  the gap. The test that kept them at 0 is replaced by one checking that the view passes doorways.
  A walled-in balcony and a study with a high-silled interior window also see out through their doors.
- Headings follow: a figure in a windowless room faces the doorway its view comes through.
