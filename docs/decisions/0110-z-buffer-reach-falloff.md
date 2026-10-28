# 0110 The vision z-buffer falls off within reach

Status: proposed (2026-10-28). Amends 0091 (how the vision z-buffer is drawn). The backend's
`View.priority` and the workbench's texts are unchanged.

## Context
The vision z-buffer (0091) was drawn fading linearly from the nearest floor seen to the farthest. A field
of view can reach many metres, so the colour spread thinly across the room and read as unrealistic. The
author wants it to say what is near enough to act on. It will later help decide what a mannequin does, so
it should hold close to the body: about arm's reach, a little beyond for things a step or two away, and
clear past that.

## Decision
- The drawn z-buffer depends on the **distance along the floor from the eyes' plan point**, not on the
  field's depth (`fov.ts`: `zbufferStops`, `ZBUFFER_REACH`, `ZBUFFER_CLEAR`):
  - full strength out to **0.875 m** (`ZBUFFER_REACH`, arm's reach and a little more);
  - then falling as the cube of the way across, so it is down to an eighth halfway;
  - **clear at 2.5 m** (`ZBUFFER_CLEAR`) and beyond.

  These are 25% longer than first set (0.7 m and 2 m), which the author found too short.

  It is still drawn only over the floor the field of view sees.
- Its opacity within reach is **75%** (was 60%), so the colour sits strongly by the person.
- The gradient spans 2.5 m in 24 stops (was the whole field in 16), about 10 cm apart.
- **Unchanged:**
  - the backend's `View.priority`, which still ranks the whole field linearly by straight distance from
    the eyes;
  - the Display card's tooltip, which still describes the linear fade. The author asked for the effect
    only, not the text.
