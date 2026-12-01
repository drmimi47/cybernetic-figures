# 0120 Furniture outlines on every step

Status: proposed (2026-11-10). Amends 0077 (furniture outlined in Parse only). Display only: the layers and
Populate still read the plan without furniture (server.py `without_furniture`).

## Context
The plan's furniture (the obstacles the server strips before the layers run, ADR 0077) was outlined in Parse
alone. From Syntax on, the plan showed rooms with no kitchens or baths, and figures placed or posed there
(a parent cooking, a child in the bathroom) stood in empty rooms. The author asked for the furniture back
on the plans.

## Decision
- The furniture outlines (`PlanOverlay` `FurnitureOutlines`, thin ink lines, no clicks) are drawn on every
  step: Parse, Syntax, Populate and Umwelt.
- Nothing else changes: the layers, Populate and the Umwelt reports read the furniture-free plan, and only
  Parse lists the items and highlights them.

## Consequences
- What the plan shows comes from the source. Swiss Dwellings records only fixed features (kitchen counters,
  sinks, toilets, baths, showers, stairs; no beds, sofas or tables: `ingest/swiss.py`), so the demo plan
  shows those ten items; IFC and synthetic plans show all their furniture.
- A figure can be drawn standing over a counter or in a bath, since placement does not see them. That is
  the furniture-free thesis made visible, not a fault to hide.
