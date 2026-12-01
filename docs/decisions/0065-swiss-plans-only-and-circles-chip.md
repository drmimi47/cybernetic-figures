# 0065 The workbench serves Swiss plans only; a Display chip for body circles

Status: accepted (2026-10-21). Amends 0063 (body circles always shown). Layers, fields and Populate
are unchanged. Since 0130 the demo's synthetic hospital ward is served too.

## Context
The author asked for:
- all synthetic plans removed, so that only the Swiss plans are in the workbench's plan list;
- a Display button, with a short name, that turns the seeds' circle boundary on and off.

## Decision
- **Swiss plans only.** The server's `PLAN_DIRS` lists only `fixtures/swiss`, so `/api/plans` and the
  plan picker offer only the Swiss Dwellings plans. The empty `fixtures/revit` entry is dropped as well.
  - The synthetic fixtures stay on disk. They are the tests' ground truth (`synthetic/specs.py`,
    `ke fixtures`), and `ke field` still loads them by path.
  - The API tests add the synthetic folder for their own client and check that the workbench's folders
    find only Swiss plans (`test_workbench_serves_swiss_plans_only`).
- **`circles` chip** (Display, after FOV, on by default). On, every seed shows its body circle at true
  size, as in ADR 0063. Off, a circle shows only while its seed is hovered, selected or overlapping
  another.
  - Those circles are feedback: they are how a mannequin shows it is selected, and how an overlap is
    flagged.
  - The chip deals no colour; circles keep the seeds' colour.

## Consequences
- Bringing a synthetic plan back into the workbench means adding its folder to `PLAN_DIRS`.
- With circles off, Generate and Move still keep each seed's clearance. Only the drawing changes.
