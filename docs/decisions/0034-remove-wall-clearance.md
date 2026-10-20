# 0034 Remove the Wall clearance layer

Status: accepted (2026-10-19). Supersedes 0011 and 0012; removes the layer introduced in 0005 (its
entrances and open aprons stay). Builds on 0020 (keeping figures off walls is Populate's job).

## Context
The author asked whether Wall clearance is needed at all, since placed figures already avoid walls,
and found that averaging it in lowered the composite, which reads well from Circulation flow and View
out alone. Measured on the 50 Swiss fixtures, body-fit floor (`runs/clearance_review/worth.py`),
medians:

- It is in effect a wall-distance band: 1.00 on floor more than 2'-0" from a wall (46% of the floor
  reads > 0.95), 0.57 within 2'-0" of one (68% of the floor).
- Correlation with the mean of Circulation and View out: 0.35. Adding it changes the composite's
  spread little (0.181 -> 0.190) and that change is the wall band; the composite keeps only 0.84
  correlation with Circulation + View out.

## Decision
Remove the layer: `field/layers/clearance.py`, its `layers.yaml` block, the `baseline_clearance`
profile and its tests.
- Its hard part (0 where a body does not fit) is Populate's body-fit test (`Context.floor_mask`,
  ADR 0020), unchanged, so figures still never overlap walls or obstacles.
- Its soft part (a 2'-0" comfort margin off walls) pushed figures toward room middles. People stand,
  wait and lean at edges (Gehl's edge effect); the middle of a room is where they walk, which
  Circulation already shows. Lanes keep off walls through Circulation's own `centering`.
- Its tight-space signal (narrow gaps and small rooms reading less clear) is not replaced: Populate
  keeps figures out of what they do not fit, and Wheelchair turning space shows narrowness.

## Consequences
- Layers: Circulation flow, View out, Wheelchair turning space. Composite and Populate average
  whichever are shown (ADR 0026).
- Tests that used clearance as a generic layer (seeds, composition probes, gates) use the turning
  layer; the entrance tests check the open floor (`edt_free`, body fit) instead of clearance values.
- A figure may now stand with its body edge at a wall. If that reads wrong for some figures, a fixed
  margin belongs in Populate's fit test, not in a layer.
- The M4 evaluation loses `baseline_clearance`; a distance-from-walls baseline can be made from
  `Context.edt_free` if wanted.
