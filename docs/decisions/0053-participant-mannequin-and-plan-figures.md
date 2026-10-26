# 0053 Participant mannequin in the Seeds card; typed seeds drawn as plan figures

Status: accepted (2026-10-20). Amends 0038 / 0039 (typed seeds are no longer dots) and 0049 (Seeds card).
Amended by 0054: the mannequin is mannequin.js's figure, one at a time in the viewer, posable.
Amended by 0055: plan figures drawn on the GPU at 1024 px with lines from part IDs and depth, in each seed's posture.
Amended by 0084: the viewer shows the plan figure's camera above the mannequin, and its controls are those of most 3D viewers.
The API and the backend are unchanged. The viewer zoom eases, between 0.35× and 2×, and pans stay over the figure (0080).

## Context
The author asked for a window in the Seeds panel showing a 3D mannequin whenever one or more seeds have
a participant type. The mannequin should:
- be genderless, with nothing that reads as male or female;
- be sized by the average height and width of a child, teenager, adult or elderly person;
- stand in a default human pose;
- look clean and high-definition, like Rhino's Arctic display mode.

The same figure should then appear on the plan, seen from above. Precedent: Gendo's cutout-people
generator, where the user poses and turns a 3D mannequin before generating a figure
(gendo.ai/blog/free-cutout-people-png-architectural-renders). Its article does not describe how the
mannequin looks or how it is sized.

## Decision
- **Sizes.** Each participant type gets a `height` next to its shoulder width (`userTypes.ts`). The
  height is the mean of the male and female figures, rounded to the inch:

  | Type | Source | Male / female | Mean | Height | Shoulder |
  |---|---|---|---|---|---|
  | Child (age 8) | CDC 2000 stature-for-age median (statage.csv, 96.5 months) | 128.1 / 127.8 cm | 128.0 cm | 50″ | 12″ |
  | Teenager (age 14) | CDC 2000 stature-for-age median (168.5 months) | 164.1 / 160.5 cm | 162.3 cm | 64″ | 16″ |
  | Adult (20 and over) | NHANES 2015–2018 mean (Fryar et al. 2021, NCHS Series 3 No. 46, tables 9 and 11) | 175.3 / 161.3 cm | 168.3 cm | 66″ | 19″ |
  | Elderly (80 and over) | NHANES 2015–2018 mean (same tables) | 170.4 / 155.6 cm | 163.0 cm | 64″ | 18″ |

  - Shoulder widths are unchanged (ADR 0019, 0035).
  - A head count (stature ÷ head height: 6.2, 7, 7.5, 7.3) gives a child a larger head and shorter legs.
    Legs are 46% of the stature at 6.2 heads and 52% at 7.5.
  - Other landmarks follow Drillis & Contini (1966) proportions of the stature. Girths scale with
    shoulder width.
- **Mannequin** (`mannequin/body.ts`):
  - An articulated artist's mannequin with an egg head, neck, chest, waist joint, pelvis, ball joints,
    mitten hands with a thumb, and shoe-shaped feet.
  - Smooth lathed solids with superellipse cross-sections and no seams.
  - One torso for every type: no chest or hip difference, no face, hair or clothing.
  - Every joint is a group, so the default pose is just joint rotations: a relaxed stand, arms slightly
    out and bent at the elbow, feet hip-width apart and turned slightly out. A later rig (roadmap B) can
    replace it.
- **Look** (`mannequin/arctic.ts`): one matte off-white material lit by a soft studio environment, plus
  a key light.
  - The Seeds card viewer adds ambient occlusion (GTAO), 4× MSAA and neutral tone mapping, on a plain
    background with no floor, grid or shadow (they distracted from the figure).
  - Without a floor shadow to ground the figure, the lighting carries the form: a weaker studio
    environment (0.4), a key from the front right above, a soft fill from the left, and a rim light from
    behind.
- **Seeds card viewer** (`MannequinView`):
  - It sits under the participant type dropdown.
  - It appears when the selected seeds include a participant type, or, with nothing selected, when the
    next Generate has one.
  - Several types (a mixed selection) stand side by side at true relative size, under a caption giving
    each type's height and width.
  - A long lens (16°) keeps heights comparable side by side.
  - Drag turns the view. The wheel works as on the plan (`wheel.ts`, shared with the Viewport): pinch and
    mouse wheel zoom at the cursor, a trackpad's two-finger scroll pans, as do right and middle drag.
    Zoom stays between 0.3× and 2.5× the starting distance. A double-click resets. The scene is redrawn
    only when it changes.
- **Plan figures** (`mannequin/planFigure.ts`, `PeopleLayer`):
  - Each type's mannequin is rendered once from straight above by an orthographic camera onto a
    transparent square.
  - Edges where the surface turns sharply (found from a normals pass) are inked in `#232323`, the dots'
    outline colour.
  - A typed seed draws that square centred on the seed, at true size, turned to the seed's facing: the
    layer's heading where it has one, else a direction fixed by the spot.
  - The silhouette is drawn 1.25 screen px larger behind it, so the figure stays outlined on white floor
    at any zoom.
  - Untyped seeds stay dots.
  - The body circle under each figure takes the pointer and shows hover, selection (the seeds' colour)
    and overlaps (red). With a mobility aid it shows the 30″ clear width, dashed.
- **three.js** (0.186) is a new web dependency, loaded on demand. The viewer and plan figures are lazy
  chunks, so the workbench's first load is unchanged.

## Consequences
- A typed seed's footprint on the plan is its mannequin's real outline from above. The ring still shows
  the body circle Generate keeps clear.
- A seed with a mobility aid is still drawn standing. A seated or wheelchair figure is a later pose.
- Poses are fixed. Posing the mannequin in the viewer (as in Gendo) and carrying the pose to the plan is
  left for the rig milestone.
- Heights are population means, rounded. Ages 8, 14, 20+ and 80+ stand for the four types.
