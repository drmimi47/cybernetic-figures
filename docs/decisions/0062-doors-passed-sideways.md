# 0062 Path Activity: doors narrower than the body are passed sideways

Status: accepted (2026-10-21). Amends 0006 and 0020 (the floor Path Activity routes on). Populate's
reachability (`Context.floor_mask` without `sideways`) is unchanged.

## Context
On swiss_5fd3777ee3 the Kitchen was black in Path Activity, even next to the entrance. Its only door
(door-2) is 42 cm wide. Routing closed every door narrower than the body across the shoulders (48 cm for
the adult, radius 0.2413 m). It then left out the floor no body could reach, so the kitchen was neither
crossed nor a trip end. The kitchen itself is roomy (2.27 x 1.28 m, up to 0.64 m from a wall). People
walk through an opening narrower than their shoulders by turning sideways.

## Decision
- **New parameter `sideways`** (Path Activity, Advanced, label "Doors passed sideways", default 0.65,
  0 = off).
  - A room's door too narrow for the body face on, but at least `sideways` of its breadth wide, is
    walked through turned sideways.
  - 0.65 is body depth over breadth (Panero and Zelnik: the 95th-percentile man is 33 cm deep and
    51 cm across), so the adult passes doors from 31 cm.
- **Context.**
  - `sideways_doors` lists such doors.
  - `floor_mask(radius, sideways)` links the floor on either side of each one: in reach of the door,
    the narrower sideways body joins the face-on body centres. The rooms behind are reachable, but body
    centres stay where the full body fits.
  - `door_status(radius, sideways)` calls a door 'too narrow' only if the body cannot get through it
    face on or sideways.
  - Without `sideways` (the default) all three behave as before.
- **Path Activity** routes on floor that includes these doors' gaps, and counts the rooms behind them as
  trip ends.
- **Mobility aid.** A wheelchair does not turn sideways, so with the mobility aid on, the workbench sends
  `sideways: 0` for the heatmap, its trip lines, and Populate.

## Evidence
- swiss_5fd3777ee3: the Kitchen went from 0.00 (mean and max) to a mean of 0.64 (max 0.97); door-2
  carries 0.97.
  - The other rooms dim slightly (Room mean 0.72 -> 0.68), because trips are now shared among five
    rooms instead of four.
  - With the mobility aid on, the kitchen is black again.
- Across the 50 Swiss fixtures this is the only such door. No other plan changes: without such doors
  the floor and the layer are identical.
- Test: `test_narrow_doors_are_passed_sideways`.

## Consequences
- Passing sideways costs no more than walking face on; the door is short, so this changes little.
- Populate still places bodies only on floor reachable face on, so it puts no seeds in the kitchen,
  although the heatmap lights it. Using the same rule for Populate would make the two agree. That is a
  separate decision.
