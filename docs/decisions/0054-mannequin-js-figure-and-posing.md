# 0054 mannequin.js replaces the hand-built mannequin; one figure in the viewer, posable

Status: accepted (2026-10-20). Amends 0053: its Mannequin and Seeds card viewer decisions are replaced;
its sizes, look and plan-figure decisions stand. The API and the backend are unchanged.
Amended by 0079: a gumball replaces the axis chips, the mouse-button axes and the rotation gauge.
Amended by 0081: the limits hold no axis still with biological constraints off, and inverse kinematics turns the parts above only when ticked.
Amended by 0055: a seed keeps the posture given in the viewer, and the plan figures show it.
Amended by 0057: in debug view the parts are coloured by material ID, the ball joints black.
Amended by 0059: the library's head and neck are replaced by a featureless sculpted head on a ball joint,
and the surfaces' normals are recomputed.

## Context
The author found [mannequin.js](https://github.com/boytchev/mannequin.js) (Pavel Boytchev, GPL-3.0): an
articulated figure for three.js with a posture editor. It is a better figure than ADR 0053's
procedural one, and it can be posed. The author asked that it replace the hand-built mannequin, with:
- the viewer showing one mannequin at a time; of several selected seeds, one picked at random;
- its controls in the workbench's style;
- its posture Get / Set / Export, figure Add / Remove and Move X / Y / Z controls hidden for now;
- typed seeds still drawn on the plan as the mannequin from above, turned to their facing.

## Decision
- **Vendored, not installed** (`web/src/vendor/mannequin/`, version 5.2.3, commit `cfeebed`). The npm
  package's entry imports `scene.js`, which on import puts a full-window renderer on the page and adds a
  favicon and a viewport tag. Only the figure is copied: `globals.js`, `bodies/Mannequin.js`,
  `bodies/Child.js`, `organs/`, `shapes/`, with the licence. Two changes, each marked at the top of the file:
  the figure no longer adds itself to `scene.js`'s scene, and `Joint.label()` is removed with the 44 KB
  font it needs. `index.js` / `index.d.ts` are the entry and its types. The folder is left out of Prettier
  and oxlint so it stays diffable against upstream (`README.md` there).
- **Figure** (`mannequin/figure.ts`):
  - The library's generic body (`new Mannequin(false, height)`: neither its Male nor its Female) for
    adult, teenager and elderly, and its `Child` for a child, at the type's height (ADR 0053's table).
  - The library scales the head with the height, so a shorter figure gets a child's larger head; it
    replaces 0053's head count, so `heads` is removed from `userTypes.ts`.
  - The library scales a figure evenly. Its upper arms then span 12.8″ (child), 17.6″ (teenager and
    elderly) and 18.1″ (adult), against the types' 12″, 16″, 18″ and 19″, and the teenager and elderly
    figures would be identical. The shoulder joints are moved in or out, and the chest widened with them,
    until the upper arms span the type's shoulder width. The limbs keep their shape, so posing does not
    shear them, as a non-uniform scale of the body would.
  - The Arctic look: the library's limb stripes are removed and every part is one matte off-white, the
    ball joints a shade darker so the articulation reads.
  - Feet on y = 0, facing +z, as 0053's figure, so the plan figures' pipeline is unchanged.
- **Viewer** (`MannequinView`, `mannequin/stage.ts`):
  - One mannequin: with seeds selected, one of those with a participant type, picked at random. The pick
    is fixed for a given selection and changes when the selection does (a hash of the selection with a
    salt drawn once per page load, so a re-render never draws a new one). With nothing selected, the type
    of the seeds generated, as before. The caption gives the type's height and width, and "1 of N
    selected" when there are several.
  - The pick only chooses what the viewer shows: a batch edit still applies to every selected seed.
  - The lens widens from 16° to 20° (a side-by-side comparison of heights no longer needs it).
  - Lights, ambient occlusion, background and the wheel are 0053's.
- **Posing** (`mannequin/poser.ts`): the library's posture editor (`src/editor/posture-editor.js`)
  ported to TypeScript for one figure in a canvas that is not the page.
  - A press on the figure grabs the part under the cursor. Its listener runs on the canvas's host in the
    capture phase, so the orbit controls never see it. A press beside the figure turns or pans the view.
  - Dragging turns the part toward the cursor about the chosen axis. With no axis chosen, the mouse
    button picks one (left z, right x, middle y), as in the editor.
  - Kept from the editor's left panel: Inverse kinematics (off by default; the parts above the dragged
    one turn too, up to the torso or pelvis) and Biological constraints (on by default; each part stays
    within its limits).
  - Kept too, as the editor's three rotation toggles, shown as Display-style chips that a second click
    turns off: the axes, named for the grabbed part (bend, tilt, turn; raise, straddle; nod), "n/a" where
    it does not turn. The grabbed part is named in the "rotate" row.
  - The selected part takes the seeds' accent colour (index.css `--accent`) instead of the library's
    magenta, and so does the editor's rotation gauge.
  - Hidden: posture Get / Set / Export and figure Add / Remove are not ported. Move X / Y / Z is ported
    (`PoseMode` `move-*`) but not offered.
- **Removed**: `mannequin/body.ts` (0053's procedural figure) and `arcticMaterial` (`arctic.ts` keeps
  the lights and background).

## Consequences
- **GPL-3.0.** The vendored files and `poser.ts` (a port of the editor) are GPL-3.0. The workbench's web
  bundle is a combined work with them. Shared beyond academic use, it would have to be released under
  the GPL too.
- A pose lives only in the viewer. It is not saved per seed, not carried to the plan figures (they stay
  in the default posture), and lost when the shown type changes. A different seed of the same type keeps
  the figure, and its pose. Carrying a pose to a seed is left for the rig milestone, as in 0053.
- The plan figures are mannequin.js's figure from above: more joints and a rounder head than 0053's.
- The vendored copy does not follow upstream. An update means copying again and re-applying the two
  marked changes.
