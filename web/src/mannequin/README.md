# Mannequins

The participant mannequins, from the figure to its plan drawing. See ADRs 0053–0055, 0074, 0079, 0081, 0084 and 0085.

| Module                  | What it does                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `figure.ts`             | Builds a type's figure (mannequin.js, `vendor/mannequin`) and dresses it in a look (`LOOKS`).       |
| `head.ts`               | The head and neck that replace the library's own.                                                   |
| `arctic.ts`             | Lighting and environment, shared by the viewer and the plan drawing.                                |
| `planView.ts`           | The plan figure's camera: orthographic, straight down.                                              |
| `planFigure.ts`         | Draws a figure from above, as the plan's image of a seed.                                           |
| `stage.ts`, `viewer.ts` | The Participant type card's viewer.                                                                 |
| `navigation.ts`         | The viewer's orbit, pan and zoom, after Blender's viewport (ADR 0085).                              |
| `cameraGizmo.ts`        | The plan camera shown above the figure in the viewer.                                               |
| `viewCone.ts`           | The figure's field of view shown from its eyes in the viewer, by the plan's rules (ADR 0086, 0088). |
| `poser.ts`              | The gumball that poses a figure.                                                                    |
| `posture.ts`            | A seed's posture: mannequin.js's own record, without three.js (ADR 0055).                           |
| `poses.ts`              | The poses Automatic Populate deals from a brief's activity words (ADR 0117).                        |
| `probe.ts`              | Where the viewer's parts and rings are on screen, for the live demo's cursor (ADR 0118).            |

## The figure's contract

Everything downstream of `createFigure` relies on these:

- **Units and axes:** metres, y up, feet on y = 0, facing +z, its left toward +x.
- **Joints:** named as mannequin.js names them. A look dresses the joints in `PARTS`, and the poser turns the joints in its own table.
- **Posture:** saved and set through mannequin.js's `posture` (`posture.ts`). The plan, the viewer's undo history and the seeds all keep postures in that form.
- **Ball joints:** meshes named `ParametricShape.Sphere`, or the second material of a part that has a joint merged in. A look colours them apart from the rest of the part.

## A new look, made in Blender say

This is not built yet. The seams are in place, so the work can be done one step at a time:

1. **Materials only.**
   - Add a `Look` and its entry in `LOOKS` (`figure.ts`), and pass it where the viewer or the plan builds its figures. The viewer uses `'posing'`; the plan uses `'arctic'`.
   - A material with textures (from a glTF exported from Blender) would add its maps to `LookSpec`, and `colourFigure` would set them.
   - The plan drawing's line work does not depend on the look: it draws its own ID pass.
2. **New part meshes.**
   - Keep mannequin.js's joints, which posing, inverse kinematics and the saved postures need. Replace each part's mesh (`joint.image`) with one modelled in Blender, loaded with `GLTFLoader` (`three/examples/jsm/loaders/GLTFLoader.js`).
   - Name the exported meshes after the joints in `PARTS`, in the axes above, so each mesh can be put in its part's place.
3. **Light and environment.** `arctic.ts`, or an HDR environment from Blender.
4. **The camera shown.** `cameraGizmo.ts` draws it from lines; a model exported from Blender could take its place in the same `object`.

Rules for any of these:

- Put the assets under `web/public/mannequin/` (served at `/mannequin/…`), and load them on demand like three.js.
- The licensing rules in CLAUDE.md apply: no Mixamo raw files or SMPL-X models in the repository.
- A Blender MCP server can drive the modelling and the export. The workbench reads only the exported files, so it does not depend on Blender.
