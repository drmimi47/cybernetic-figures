# 0055 Seeds keep their mannequin's posture; plan figures drawn as clean line figures on the GPU

Status: accepted (2026-10-20). Amends 0053 (plan figures) and 0054 (a pose no longer lives only in the
viewer). The API and the backend are unchanged.
Amended by 0057: the viewer shows only while a seed with a participant type is selected, and posing
sets the selected seeds' postures only (no arrangement-wide default posture).

## Context
The author found the plan figures low quality: zoomed in, the ink lines broke into dots and dashes,
hands turned into black blots, and the image was coarse. They also asked that posing the mannequin in
the Seeds card's viewer update the person on the floor plan.

The broken lines came from 0053's edge test. It inked pixels where neighbouring surface normals differed
by more than a set angle, on a 384 px image. On mannequin.js's figure that picks up the facets of its
parametric surfaces and the many small fingers, nails and joint spheres, and gives no continuous line.

## Decision
- **Plan figures** (`mannequin/planFigure.ts`) are drawn on the GPU at 2048 px and scaled down to
  1024 px (was 384), so the lines are continuous and smooth.
  - Lines come from geometry, never from shading. Each part gets an ID colour: a hand (wrist, fingers,
    nails) counts as one part, and a mesh with a joint sphere merged in counts as two.
  - A shader inks a 2.6 px outline (in the 1024 px image) round the figure, and where a part passes
    over another (a depth step of over 2.5 cm). Where two parts meet it inks a 1.3 px seam.
  - Lines fade over one pixel, and the outline straddles the figure's edge.
  - The shading is the same matte white lit from the front left, now tone-mapped as on screen.
  - The silhouette for the screen-pixel outline behind it (0053) comes from the same pass.
  - Images are PNG object URLs, freed when no seed shows them.
  - One WebGL context is kept for the page, with one figure per type, re-posed for each draw. Draws
    run one at a time.
- **A seed keeps a posture** (mannequin.js's own posture record, `mannequin/posture.ts`).
  - Posing in the viewer sets it the way the Seeds card's other settings are set: for every selected
    seed (the viewer shows one of them), or, with none selected, for the arrangement and the seeds placed
    next.
  - A seed's own posture (`Edits.poses`) wins over the arrangement's (`defaultPose`). Null is the
    default standing posture. A new arrangement starts with none, and deleting seeds renumbers them.
  - The posture is type-independent, so it survives a change of participant type.
- **Viewer → plan**: the stage reports the posture about every 150 ms while a drag goes on, and once
  more when it ends.
  - The plan draws a figure for each type and posture pair a seed needs (`PeopleLayer`).
  - A seed whose new figure is not drawn yet shows the last one drawn of its type, so a seed being
    posed does not flicker.
  - The viewer shows the shown seed's posture, so selecting another seed loads its posture. "reset
    pose" returns the seeds the card edits to the default posture.

## Consequences
- The plan shows each person in their posture, seen from above, turned to their facing. The body circle
  is unchanged: a raised arm or leg reaches past it, and Populate still spaces bodies by the circle.
- Postures are per arrangement: Generate starts again from the arrangement's posture. They are not
  saved with the plan, exported or sent to the API.
- A seed reset to the default posture keeps it (it is its own posture), and no longer follows a posture
  later given to the arrangement.
- Each distinct posture costs one draw: 60–130 ms on the author's machine (measured in Chrome) for a 2048 px render, two
  composites and two PNG encodings.
