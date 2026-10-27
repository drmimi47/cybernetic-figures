# 0084 The plan camera shown in the mannequin viewer, ordinary viewer controls, and seams for a new look

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Amends 0053 (the viewer) and 0081 (a press on a
part or inside the gumball). It amends the viewer's controls in 0080 and 0082 (zoom about the cursor, a
two-finger scroll pans). The plan figures look as before. The backend is unchanged. Its controls are
replaced by 0085 (navigation after Blender's viewport); the camera shown and the seams for a look stand.

## Context
The author asked for three things:
- A visible camera in the mannequin viewer, drawn like Blender's camera in its 3D view, so it is clear the
  plan shows the figure as a camera above it sees it. It is not to be editable for now.
- Preparation in the code for a better-looking mannequin later, perhaps made in Blender (through a Blender
  MCP server, say).
- A fix for the viewer: turning and zooming the view felt buggy.

The glitch could not be watched in the browser: the test tab was in the background, where the browser pauses
animation frames. Reading the code found four causes:
- A press on the mannequin only selected a part. Dragging the figure, the obvious way to turn it, did
  nothing.
- A press inside the gumball's sphere did nothing at all.
- A zoom moved the point the view turns about toward the cursor. The next turn then swung the figure
  sideways, and keeping the view over the figure pulled it back.
- A trackpad's two-finger scroll panned, so a scroll to zoom slid the figure up or down until it stopped.

## Decision
- **The plan camera** (`planView.ts`, `cameraGizmo.ts`):
  - The plan figure's camera is now defined once, in `planView`. Both the plan figure's draw and the viewer
    use it. It is orthographic and looks straight down, with the image's up toward the figure's front.
  - The viewer draws it over the figure as Blender draws a camera: thin black lines from the camera to the
    corners of its frame, the frame, and a filled triangle beyond the frame's top edge. Here the triangle
    points the way the figure faces.
  - The frame is the square the plan figure takes, at true size, 25 cm above the figure's top. It is fitted
    again whenever the posture changes how far the figure reaches.
  - It is hidden where the figure is in front of it: the figure's depth is drawn first, in no colour.
  - Nothing picks it, and it does not move.
  - The camera now stands lower over the figure than before, which does not change an orthographic image.
  - The starting view takes in the figure and the camera. It looks from a little higher (14°) and further to
    the figure's left, so the frame reads.
- **The viewer's controls** (`stage.ts`, `poser.ts`), as in most 3D viewers:
  - A left drag turns the view, whether it starts on the figure, beside it or inside the gumball. Only a
    press on a gumball ring poses.
  - A click selects the part under it. A click inside the gumball keeps the part, and a click beside the
    figure selects nothing. A double-click beside the figure returns to the starting view; a double-click
    on the figure does not.
  - The wheel, a pinch and a two-finger scroll all zoom toward the point the view turns about
    (`wheel.ts` `wheelZoom`). The view keeps turning about the figure.
  - A right or middle drag, or Shift + left drag, pans (OrbitControls). The pan limits of 0080 stand, and
    now take in the camera.
  - The plan keeps its own wheel reading (0082).
- **Seams for a new look** (`figure.ts`, `src/mannequin/README.md`):
  - Each look is one entry of `LOOKS`: a part's surface colour, the ball joints' colour, roughness and
    metalness. `colourFigure` is the one place a figure's materials are set.
  - `PARTS` is exported as the naming contract.
  - The README records the figure's contract: metres, y up, facing +z, mannequin.js's joint names, postures.
    It also gives the steps for a look made in Blender: materials first (texture maps added to `LookSpec`),
    then part meshes loaded with `GLTFLoader` in place of each joint's `image`, then lighting. Assets go
    under `web/public/mannequin/`, within CLAUDE.md's licensing rules.
  - Nothing is loaded from Blender yet.

Checked in the browser, with an adult mannequin:
- The camera showed above the figure as a pyramid with its frame and the filled up triangle.
- A drag that started on the figure turned the view, and selected nothing.
- Three wheel notches beside the figure zoomed toward its middle, and it stayed centred.
- A click on the torso selected it and showed its gumball.
- A drag on its spin ring posed it: reset pose and undo appeared.
- The console showed no errors.
- How smoothly the view moves was not seen: the hidden tab pauses animation frames.

## Consequences
- The view turns from wherever a drag starts. Posing starts only on a ring.
- A part is selected when the mouse is let go, not when it is pressed.
- The viewer zooms toward the figure's middle, not the cursor. To look closely at a hand, pan to it, then
  zoom.
- The starting view shows the figure smaller, to fit the camera above it.
