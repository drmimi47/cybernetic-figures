# 0059 A featureless sculpted head on a ball joint

Status: accepted (2026-10-20). Amends 0054 (the figure). The API and the backend are unchanged.

## Context
mannequin.js's head has eye sockets, a nose and ear lumps. It is also oversized: the library scales it up
as the figure gets shorter, and widens its crown. The author asked for a sleek, modern display-mannequin
head with no eyes, nose, ears or mouth and no cartoonish proportions, after a reference of egg heads on
stands. A first attempt (a smooth egg on the library's neck, thickened to a real neck's width) was turned
down. The neck was bad, so the author asked for a symmetrical ball placed like the other joints, and for a
more sculpted head after a second reference: a round crown, sculpted at the jaw, on a ball. They also found dark
ovals on the feet.

## Decision
- **Head** (`mannequin/head.ts`). The head mesh's geometry is replaced; the vendored library is untouched,
  and posing, picking and the plan figures use the same mesh. It is built from a sphere, with its seam's
  vertices merged so it shades smoothly. A second attempt (a rounded, tapered block with a flat crown)
  was turned down: the author wanted the top round and the sculpting at the jaw, after the reference.
  The form, in superellipse exponents (2: round; higher: flatter, with tighter rounded edges):
  - the cranium is a round dome (2) down to the head's widest level, 0.6 of its height up from the chin;
  - below it the profile flattens (to 6), so the sides stay full almost to a flat jaw line; the change is
    gradual, so no crease shows where the dome meets the jaw;
  - across, the face becomes a flat plane with a defined edge at the cheeks (5), while the back stays
    nearly round (2.6);
  - toward the jaw line the head narrows by 22%, the chin by a further 22% (a rounded trapezoid in plan),
    and the back of the jaw is 20% shallower than the skull; these start gently from the widest level;
  - the jaw line rises toward the back, 12% of the head's height higher under the ears than at the chin,
    so the neck ball shows beneath it;
  - it leans back by 0.04 of its height, so the face is upright and the skull rounds out behind.
- **Proportions** are measured ones, not the library's. Head height (chin to crown) is 1/7.5 of stature
  for the adult, teenager and elderly types, and 1/6.4 for the child, whose head is larger for its height.
  Width is 0.66 of the head's height and depth 0.8. The adult (1.676 m) has a head 22.3 cm tall; its jaw
  line is 4.1 cm higher at the back than at the chin.
- **Neck.** The library's neck (a thin stalk hidden inside its head) is removed; its joint stays, so the
  posture format and the head's turns are unchanged.
  - In its place is a ball joint, as at the shoulders and knees: a sphere half the head's width across
    (7.4 cm for the adult), coloured as the other joints.
  - The head's joint is moved to the ball's centre, 0.2 of the ball's diameter above the top of the
    shoulders, and the ball hangs from it, so the head turns about the ball and stays seated on it.
  - The jaw's lowest point is 0.2 of the ball's diameter above its centre.
  - The library's standing posture tips the head back 8°, so the head is built upright in that posture.
- **Height.** The new head changes the figure's height, so the figure is scaled back to its stature and
  the head made again at the new scale (three passes). The height is measured from the vertices
  (`Box3.setFromObject(m, true)`): the parts' rotated bounding boxes overstated it by about 2.5 cm.
  Every type now stands at its stature to the millimetre.
- **Normals** (`figure.ts smoothNormals`). The library shades its parametric surfaces with normals taken
  by finite differences, which fail at a surface's poles: the shoes' poles are on their sides, where a
  dark oval showed. Every part drawn in one material has its coincident vertices merged and its normals
  worked out again from the mesh. Parts with a joint sphere merged in, which have two materials, keep the
  library's normals.

## Consequences
- The face has no features to read a facing from; the figure's facing reads from the body.
