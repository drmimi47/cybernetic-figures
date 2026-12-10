/** The Demo section's words (sections/Demo.tsx, demo/DemoApp.tsx): its head, the window's chrome and its quiet lines.
 *  The numbers it shows come from public/data/demo.json, never from here. */
export const DEMO_COPY = {
  /** the author's head since 2026-12-09 (until then "Now try it. Write a brief, weigh the layers, move any figure and
   *  ask what it sees.", over "A family flat in Zurich, open in Figurant. Write a brief and place it, weigh the field,
   *  move, turn and bend any figure: what it sees follows it.") */
  title: 'One platform, six plugins.',
  lead: 'Try the demo.',
  /** the window's title bar: the product, then the drawing (v1's live-demo flat, Swiss Dwellings) */
  app: 'Figurant',
  file: 'Family flat · Zurich',
  /** shown instead of the window below the desktop and tablet widths */
  small: 'Open on a larger screen to try it.',
  label: 'An interactive replica of Figurant on a family flat: a brief to place, layers, and figures to move, pose and inspect.',
  brief: 'Brief',
  /** the brief's button: v1's reader reads it and Populate places its people */
  populate: 'Populate',
  read: 'Read',
  /** Populate with a brief that names no one */
  noOne: 'No one to place: name the people, as in “two adults and a child”.',
  /** Populate placing fewer than the brief names ({k} of {n}) */
  short: 'Placed {k} of {n}: the flat holds no more at this spacing.',
  layers: 'Layers',
  /** the layers' header's tooltip: what the sliders change */
  layersNote: 'The field shown, and the one Populate places by. The figures stay where they stand until placed again.',
  /** the title bar's switch: every figure drawn in one style */
  style: 'Style',
  figures: 'Figures',
  pick: 'Pick a figure on the plan or in the list.',
  tabs: { sees: 'Perceive', pose: 'Pose' },
  /** the inspector's line naming what the figure is drawn as in the style chosen */
  drawnK: 'Drawn as',
  drawn: {
    mannequin: 'Mannequin',
    own: 'its own render',
    type: 'a render of its type, turned to its heading',
    /** a type with no render (a wheelchair user) */
    none: 'Mannequin: no render of this type',
  },
  /** the Pose tab's line under the figure: before a joint is taken, and once one is */
  poseJoint: 'Click a joint to bend it',
  poseRing: 'Drag a ring to bend the joint',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit the plan',

  /* ---- the window's new face (2026-12-09: demo/DemoApp.tsx; the words above stay the classic window's too) ---- */
  /** the rail, its name to a screen reader */
  rail: 'Plugins',
  /** where a panel needs a figure and none is selected */
  pickOne: 'Click a figure on the plan.',
  close: 'Close',
  /** the Compose panel's two groups, named to a screen reader only (the thumbnails and 1:100 say what they are) */
  plans: 'Plan',
  scale: 'Scale',
  /** the prompt pill: its box's name and the words it shows when empty */
  promptLabel: 'Brief',
  placeholder: 'Describe who the space is for',
  /** the Populate panel's re-roll, beside the figures: the same brief from the next seed */
  again: 'Again',
  againLabel: 'Place them again, from the next seed',
  /** undo and redo, top right */
  undo: 'Undo',
  redo: 'Redo',
  /** the round button under the zoom: the whole window in the browser's full screen, and out of it */
  full: 'Full screen',
  leaveFull: 'Exit full screen',
  /** the Animate panel's readout: before a walk (the panel's one line of help), walking, and done */
  walkHint: 'Click the floor to walk there.',
  walking: 'Walking',
  walked: 'Walked',
  /** a spot clicked that the figure's body cannot reach */
  noWay: 'No way there for its body.',
  /** the plan being fetched */
  loading: 'Opening the plan',
  /** the Pose panel's player: its dropdown's name, the orbit, the ⋮ menu and what it holds, the transport, the scrub */
  behaviour: 'Behaviour',
  orbit: 'Orbit',
  more: 'More',
  resetPose: 'Reset pose',
  resetView: 'Reset view',
  play: 'Play',
  pause: 'Pause',
  prevFrame: 'Previous frame',
  nextFrame: 'Next frame',
  frame: 'Frame',
  /** the Perceive panel's head: the lens's menu, its name; and the eye height beside the figure's type */
  lens: 'Lens',
  eyes: 'Eyes',
} as const
