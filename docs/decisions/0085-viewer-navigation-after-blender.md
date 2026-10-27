# 0085 The mannequin viewer's navigation, rebuilt after Blender's viewport

Status: proposed (2026-10-26). Replaces the viewer's controls of 0084, and three.js's OrbitControls with
`navigation.ts`. Amends 0080 (the viewer's zoom range and pan bounds) and 0082 (no easing: the viewer now
eases its jumps between views and a mouse wheel's notches, never a drag). The plan's controls, posing
(0079, 0081) and the plan camera shown (0084) are unchanged. The backend is unchanged.

## Context
The author found the viewer still clunky after 0084: orbiting, zooming and panning should feel like a
professional 3D tool, after Blender's viewport. They asked for:
- smooth orbiting;
- natural pinch to zoom and two-finger panning on a trackpad;
- intuitive mouse controls;
- seamless moves from one camera move to the next.

Blender's viewport (manual: 3D Viewport > Navigation, and Preferences > Navigation):
- Turntable orbit: the horizon stays level, the speed is an angle per pixel (0.4°), and there is no inertia.
- Mouse: a middle drag orbits, Shift + middle drag pans, Ctrl + middle drag zooms, and the wheel zooms.
- Framing: Home frames everything, Numpad . frames the selection. Numpad 1, 3 and 7 look along the axes,
  Ctrl the opposite way, and Numpad 0 looks through the camera. Numpad 2, 4, 6 and 8 orbit in steps.
- Smooth View: those jumps are eased over 200 ms.
- Options: Zoom to Mouse Position, and Auto Depth (the depth under the cursor) for zooming toward what is
  under it.
- Trackpad: a two-finger scroll orbits, Shift pans, a pinch zooms.

Causes found in the old controls (OrbitControls, `stage.ts`):
- **The orbit's speed depended on the viewer's size.** OrbitControls turns 0.7 × 360° per viewer height.
  The viewer is 360 to 620 px high (56% of the window), so the speed ran from 0.41° to 0.7° per pixel: up
  to 1.75 times Blender's on a small window.
- **The orbit stopped short of looking straight down** (7° off), so the plan camera's own view could not be
  reached.
- **Every wheel event zoomed,** a trackpad's two-finger scroll too, so a trackpad had no pan but a right
  drag. Each event zoomed at once, so a mouse's notches jumped.
- **Zoom only went toward the middle** (0084's fix for zoom at the cursor fighting the pan bounds). Looking
  closely at a hand took a pan and then a zoom.
- **Nothing framed a part, or returned to the starting view smoothly.** The double-click reset jumped.

Rendering is not the cause: a frame of the figure with ambient occlusion costs ~1.4 ms of the CPU (97
draw calls, 27k triangles), and the scene is drawn only when the view or the figure changes.

The decision was to rebuild rather than refactor. A zoom anchored on the figure, eased jumps and a
trackpad pan each meant working round OrbitControls' own state. That state (spherical coordinates rebuilt
from the camera every frame, a target moved under it) is where the old clamp fought the zoom.

## Decision
- **One state, one camera.** `navigation.ts` keeps a pivot, a distance, a yaw and a pitch.
  - The camera is put from them after every move (a turntable, no roll), so nothing drifts between frames.
  - Straight above and below are reachable, without a flip.
- **Mouse:**

  | Input | Move |
  | --- | --- |
  | Left or middle drag | Orbit, 0.45° per pixel at any viewer size |
  | Shift + drag, or a right drag | Pan, keeping the point under the cursor under it |
  | Ctrl / Cmd + drag | Zoom, up to come closer |
  | Wheel | Zoom |

  - A left drag orbits here, as Blender's middle drag does: the left button has nothing else to do beside
    the figure, and a trackpad has no middle button.
  - The modifier read at the press holds for the whole drag.
  - A left press that moves under 4 px is a click (it selects), and does not orbit. The press on a gumball
    ring still poses first (0081).
  - A right press opens no menu, and a middle press no autoscroll.
- **Trackpad:** a click and drag orbits, a two-finger scroll pans, and a pinch zooms.
  - Wheel events are read as on the plan (`wheel.ts`, 0041): a gesture's first event tells a trackpad's
    pixels from a mouse's notches.
  - A sideways delta later in a gesture read as a mouse's now marks it a trackpad's.
  - The two-finger scroll pans rather than orbits as Blender's does: the author asked for it, and it is what
    the plan does.
- **Touch:** one finger orbits, and a tap selects. Two fingers pinch and pan at once. A finger left down
  after a pinch does nothing until all are lifted.
- **Zoom toward the figure.** Zooming in (wheel, pinch or Ctrl + drag) goes toward the point of the figure
  under the cursor, which stays under it.
  - The pivot moves with that point, so the next orbit turns about what was zoomed into: Blender's Zoom to
    Mouse Position with Auto Depth.
  - Off the figure, it zooms straight in.
  - Zooming out brings the pivot back to the figure's home, reached at the home distance. A zoom out never
    strands the view beside the figure.
  - A pinch keeps one anchor while it goes on.
- **Limits.**
  - The distance stays within 0.08 to 2.5 times the home view's. At the nearest, the view is ~25 cm high,
    a hand's size.
  - The pivot stays within the figure and its camera's box, grown by 5% of its height.
  - A move that would pass a limit stops there, and nothing pulls the view back afterwards.
- **Easing, only where nothing is held** (0082 keeps drags direct):
  - Jumps between views are eased over 280 ms, in and out.
  - A mouse wheel's notch (and Ctrl + wheel's) is eased with a 60 ms time constant. Notches add up while
    the wheel turns, and a turn the other way drops what was left.
  - Any input stops an eased move where it is.
- **Keys**, with the viewer focused (a press on it focuses it), the number row standing in for the numpad:

  | Key | View |
  | --- | --- |
  | Home | Frames the figure and its camera |
  | F, or Numpad . | Frames the selected part |
  | 1, 3, 7 | Front, the figure's right side, above with its front up; pressed again, the opposite side |
  | 0 | Through the plan camera: straight down, its square in the view |
  | 2, 4, 6, 8 | Orbit by 15° |
  | +, − | Zoom |
  | Esc | Deselects the part, before the page's Esc clears the seeds |

  - Pressed again stands in for Blender's Ctrl + numpad, since Ctrl + a digit switches the browser's tabs.
  - Ctrl / Cmd keys stay the page's (undo, redo).
- **Show camera**, a checkbox under the viewer beside Biological constraints and Inverse kinematics (on by
  default):
  - Off, it hides the plan figure's camera (0084). Home and the starting view then frame the figure alone,
    larger; the view in place stays.
  - On, the view eases out to take the camera in, since it stands above the figure, often out of view.
  - The stage keeps the setting for the page, so it holds from one seed to the next.
- **Double-click** beside the figure eases back to the starting view, and on the figure keeps the view (0084).
  Reset pose eases back too.

Checked in the browser, with scripted input and a real wheel and drag, with an adult mannequin:
- A drag of 100 px orbited 45°, and 40 px down tilted 18°. Pitch stopped at ±90°.
- A 2 px press orbited nothing and selected.
- A right drag and a Shift drag each moved the pivot's point exactly with the cursor (50, −30 px).
- Eight two-finger scroll events (3.5, 6.25 px each) panned the content by (−28, −50) px.
- A 3000 px pan stopped at the bounds.
- A pinch on the chest kept that point under the cursor (within 1 px) all the way to the nearest distance.
  Pinching out returned the pivot exactly home, and a pinch beside the figure kept it.
- A mouse notch eased in over ~150 ms. Three notches added up, and a turn the other way stopped the rest.
  Firefox's 3 lines zoomed out 7.5%.
- A real 3-notch wheel event over the head zoomed toward it; the head stayed under the cursor, and the page
  did not scroll. A real 124 px drag orbited 55.8°, keeping the part selected.
- Touch:
  - one finger, 50 px, orbited 22.5°;
  - spreading two fingers from 60 to 120 px halved the distance, panned by their middle and did not orbit;
  - the finger left down did nothing;
  - a tap on the chest selected the torso.
- A gumball ring held turned the torso (spin), and the view did not move.
- The keys:
  - 1, 1, 3, 3, 7, 7 and 0 turned to 0°, 180°, −90°, 90°, above and below, and then through the camera;
  - Ctrl + 1 was left to the browser;
  - Esc deselected the part;
  - F framed the torso;
  - a double-click beside the figure eased back in 280 ms, and a drag during an eased move stopped it.
- The console showed no errors.
- How smooth it feels on the author's trackpad was not seen: the test tab ran in the background, where
  Chrome throttles frames, and the events were synthesised. Rendering's own cost (above) leaves the frame
  budget to the input.

## Consequences
- The view orbits, pans and zooms the same at any viewer size, and nothing glides after a drag.
- A trackpad pans with two fingers and zooms with a pinch, as on the plan. Orbiting takes a click and drag.
- Zooming in follows the cursor onto the figure. Zooming beside it, or out, keeps the figure centred.
- A mouse whose fine scrolling sends small deltas (some high-resolution wheels) may be read as a trackpad
  and pan. The plan reads it the same way (0041).
- Blender's own trackpad mapping (two fingers orbit) and Ctrl + numpad views are not copied, for the
  reasons above.
