# 0029 The entrance is a view out

Status: accepted (2026-10-19). Amends 0013 (view sources) and 0027 (front door not a view out).

## Context
With every door open for sight (ADR 0027), View out still read dark around the entrance: the front
door was a see-through gap but not a source, so floor beside it saw only the windows deeper in the
plan, and the heatmap met the white outside with a dark border (as Circulation did before ADR 0028).
The author asked for the entrance to count as a view out, with sight cast from it into the plan.

## Decision
- **Each entrance is a sight source**, like an exterior window: segments along its door gap's centre
  line (`sight.outlook_sources`), scored by the angle they subtend as any window is. Placed figures
  near the entrance face out through it.
- The outside around the plan stays opaque, so views do not wrap round the building from one
  opening to another.

## Consequences
Swiss fixtures (50 plans, 2" grid, body-fit floor; `runs/outlook_entrance/near.py`):

| | within 1 m of the entrance, median of plan means | share at 0 there | all floor, median of plan means |
|---|---|---|---|
| before | 0.34 | 5% | 0.806 |
| after | 0.92 | 0% | 0.860 |

- A test checks that the entrance is a source, that floor inside it reads bright and faces out
  through it, and that the outside beyond it is still not see-through.
- An entrance onto a stairwell or corridor that the plan does not draw counts as a view out too: the
  plan cannot tell a front door to a garden from one to a landing.
