/** The system, as the author drew it by hand (the workflow diagram of 2026-12-04): its nodes, groups, the three
 *  loops' chevrons and every arrow, with each arrow's route in two layouts, wide (the desktop) and tall (a phone),
 *  for the System section (sections/SystemFlow.tsx). Nothing is computed from the page: the routes are drawn here,
 *  point by point, after the hand diagram's, and tests/flow.test.ts checks them against it.
 *
 *  Text: `**bold**` and `_italic_` mark the hand diagram's own styles; a line break is `\n` and only a layout's
 *  choice (the tall layout breaks some lines again: `tall` on a node). Every word is the author's, except where
 *  WORDING says otherwise.
 *
 *  Colour: each node has the category the author coded it by (sources yellow, environments green, ingestion orange,
 *  the kinematic steps and the solver lilac, feedback blue, the output red, the tools' own logos white). The site is
 *  black and white for now, so each category is drawn through its own tokens, `--flow-<category>-fill / -ink /
 *  -line` in styles/tokens.css, greys today; CATEGORY_HAND keeps the author's colours to put back. */

export type Category = 'tool' | 'source' | 'environment' | 'ingestion' | 'kinematic' | 'feedback' | 'output'
export type Loop = 'live' | 'static' | 'interactive'
export const LOOPS: Loop[] = ['live', 'static', 'interactive']

/** The author's colours, sampled from the hand diagram (for when the site's colour comes back). */
export const CATEGORY_HAND: Record<Category | 'product', string> = {
  tool: '#ffffff (the tools are their own logos on white)',
  source: '#fff6b6 yellow',
  environment: '#adf0c7 green',
  ingestion: '#f8d3af orange',
  kinematic: '#dedaff lilac',
  feedback: '#c6dcff blue',
  output: '#ffc6c6 red',
  product: 'marigold, the site’s people ink (the Kinematic adaptation group: the product itself)',
}

export interface FlowNode {
  id: string
  category: Category
  /** as shown, in the wide layout */
  text: string
  /** the tall layout's line breaks, where they differ */
  tall?: string
}

export interface FlowGroup {
  id: 'ingestion' | 'kinematic'
  title: string
  members: string[]
  /** the product itself: its marker takes --flow-product-mark (marigold) */
  product?: boolean
}

export interface Chevron {
  loop: Loop
  text: string
  tall?: string
}

export interface FlowEdge {
  id: string
  /** a node, a group or a junction */
  from: string
  to: string
  /** which end carries an arrowhead */
  head: 'end' | 'none'
  loops: Loop[]
  /** a feedback edge, closing a loop: drawn in after the forward flow */
  back?: boolean
}

/** A point where lines merge: edges end on it with no arrowhead; it lies on the line it joins. */
export interface Junction {
  id: string
  /** the edge it joins and continues as */
  joins: string
}

export const NODES: FlowNode[] = [
  // row 1: LIVE
  { id: 'rhino', category: 'tool', text: 'Rhinoceros' },
  { id: 'working', category: 'source', text: '**Working**\nPlan/section drawings' },
  { id: 'ghEnv', category: 'environment', text: 'Grasshopper environment\n(_plugin_)', tall: 'Grasshopper\nenvironment\n(_plugin_)' },
  { id: 'cad', category: 'ingestion', text: 'CAD geometry listener', tall: 'CAD geometry\nlistener' },
  { id: 'spatial', category: 'ingestion', text: 'Spatial conditioning', tall: 'Spatial\nconditioning' },
  // row 2: STATIC
  { id: 'revit', category: 'tool', text: 'Revit' },
  { id: 'completed', category: 'source', text: '**Completed**\nPlan/section drawings' },
  { id: 'webEnv', category: 'environment', text: 'Web-based environment\n(_website_)' },
  { id: 'image', category: 'ingestion', text: 'Image recognition', tall: 'Image\nrecognition' },
  { id: 'llm', category: 'ingestion', text: 'LLM' },
  { id: 'swarm', category: 'ingestion', text: 'agent swarm' },
  // row 3: INTERACTIVE
  { id: 'human', category: 'source', text: '**Physical Human**' },
  { id: 'room', category: 'environment', text: 'Physical environment\n(_room_)' },
  { id: 'cameras', category: 'ingestion', text: 'Cameras / Depth Sensors', tall: 'Cameras /\nDepth Sensors' },
  { id: 'pose', category: 'ingestion', text: 'Human pose\n(_OpenCV_)' },
  { id: 'osc', category: 'ingestion', text: 'OSC / UDP streaming', tall: 'OSC / UDP\nstreaming' },
  { id: 'touch', category: 'tool', text: 'TouchDesigner' },
  { id: 'gh', category: 'tool', text: 'Grasshopper' },
  { id: 'solver', category: 'kinematic', text: 'Adaptive geometry &\nSpatial solver' },
  // the shared middle and the output
  { id: 'heatmap', category: 'kinematic', text: 'Occupancy Probability\nMapping (_heatmap_)' },
  { id: 'seed', category: 'kinematic', text: 'Occupancy seed\ngeneration' },
  { id: 'rig', category: 'kinematic', text: 'Skeletal rig\ngeneration' },
  { id: 'entourage', category: 'output', text: 'Human entourage\n(_DWG / SVG / PNG_)' },
  // feedback
  { id: 'dvf', category: 'feedback', text: 'Dynamic viewport\nfeedback' },
  { id: 'uref', category: 'feedback', text: 'User refinement' },
  { id: 'spf', category: 'feedback', text: 'Spatial projection &\nArchitectural feedback' },
]

export const GROUPS: FlowGroup[] = [
  {
    id: 'ingestion',
    title: '_Data ingestion_',
    members: ['cad', 'spatial', 'image', 'llm', 'swarm', 'cameras', 'pose', 'osc'],
  },
  { id: 'kinematic', title: '_Kinematic adaptation_', members: ['seed', 'rig'], product: true },
]

export const CHEVRONS: Chevron[] = [
  { loop: 'live', text: '**_LIVE closed-loop_**\n**_spatial adaptation_**' },
  { loop: 'static', text: '**_STATIC open-loop_**\n**_spatial analysis_**' },
  {
    loop: 'interactive',
    text: '**_INTERACTIVE_**\n**_human-in-the-loop_**\n**_spatial feedback_**',
  },
]

const L: Loop[] = ['live']
const S: Loop[] = ['static']
const I: Loop[] = ['interactive']
const LS: Loop[] = ['live', 'static']
const ALL: Loop[] = ['live', 'static', 'interactive']

export const EDGES: FlowEdge[] = [
  // LIVE
  { id: 'rhino-working', from: 'rhino', to: 'working', head: 'end', loops: L },
  { id: 'working-ghEnv', from: 'working', to: 'ghEnv', head: 'end', loops: L },
  { id: 'ghEnv-cad', from: 'ghEnv', to: 'cad', head: 'end', loops: L },
  { id: 'ghEnv-spatial', from: 'ghEnv', to: 'spatial', head: 'end', loops: L },
  { id: 'cad-bus', from: 'cad', to: 'bus', head: 'none', loops: L },
  { id: 'spatial-bus', from: 'spatial', to: 'bus', head: 'none', loops: L },
  // STATIC
  { id: 'revit-completed', from: 'revit', to: 'completed', head: 'end', loops: S },
  { id: 'completed-webEnv', from: 'completed', to: 'webEnv', head: 'end', loops: S },
  { id: 'webEnv-image', from: 'webEnv', to: 'image', head: 'end', loops: S },
  { id: 'webEnv-llm', from: 'webEnv', to: 'llm', head: 'end', loops: S },
  { id: 'webEnv-swarm', from: 'webEnv', to: 'swarm', head: 'end', loops: S },
  { id: 'image-bus', from: 'image', to: 'bus', head: 'none', loops: S },
  { id: 'llm-bus', from: 'llm', to: 'bus', head: 'none', loops: S },
  { id: 'swarm-bus', from: 'swarm', to: 'bus', head: 'none', loops: S },
  // the merged line into the heatmap, and the kinematic steps every loop runs through
  { id: 'bus-heatmap', from: 'bus', to: 'heatmap', head: 'end', loops: LS },
  { id: 'heatmap-seed', from: 'heatmap', to: 'seed', head: 'end', loops: LS },
  { id: 'seed-rig', from: 'seed', to: 'rig', head: 'end', loops: ALL },
  { id: 'rig-entourage', from: 'rig', to: 'entourage', head: 'end', loops: ALL },
  // feedback: the viewport back to the working drawing, and the user's refinement back to the seeds
  { id: 'kinematic-dvf', from: 'kinematic', to: 'dvf', head: 'end', loops: L, back: true },
  { id: 'dvf-working', from: 'dvf', to: 'working', head: 'end', loops: L, back: true },
  { id: 'entourage-uref', from: 'entourage', to: 'uref', head: 'end', loops: ALL, back: true },
  { id: 'uref-seed', from: 'uref', to: 'seed', head: 'end', loops: ALL, back: true },
  // INTERACTIVE
  { id: 'human-room', from: 'human', to: 'room', head: 'end', loops: I },
  { id: 'room-cameras', from: 'room', to: 'cameras', head: 'end', loops: I },
  { id: 'cameras-pose', from: 'cameras', to: 'pose', head: 'end', loops: I },
  { id: 'pose-osc', from: 'pose', to: 'osc', head: 'end', loops: I },
  { id: 'osc-touch', from: 'osc', to: 'touch', head: 'end', loops: I },
  { id: 'osc-gh', from: 'osc', to: 'gh', head: 'end', loops: I },
  { id: 'touch-solver', from: 'touch', to: 'solver', head: 'end', loops: I },
  { id: 'gh-merge', from: 'gh', to: 'merge', head: 'none', loops: I },
  { id: 'solver-kinematic', from: 'solver', to: 'kinematic', head: 'end', loops: I },
  { id: 'solver-spf', from: 'solver', to: 'spf', head: 'end', loops: I, back: true },
  { id: 'spf-human', from: 'spf', to: 'human', head: 'end', loops: I, back: true },
]

export const JUNCTIONS: Junction[] = [
  /** the five ingestion outputs merge into one line to the heatmap */
  { id: 'bus', joins: 'bus-heatmap' },
  /** Grasshopper's line joins TouchDesigner's, one arrowhead into the solver */
  { id: 'merge', joins: 'touch-solver' },
]

/** Every change from the hand diagram's words, for the author to confirm. */
export const WORDING: { node: string; hand: string; shown: string; why: string }[] = [
  {
    node: 'pose',
    hand: 'Human pose estimation (MediaPipe / OpenCV)',
    shown: 'Human pose (OpenCV)',
    why: 'the site never names MediaPipe nor says "estimated"; the node keeps its subject and its library',
  },
  { node: 'rhino', hand: 'Rhinoceros logo (with its tagline)', shown: 'Rhinoceros', why: 'no third-party logos' },
  { node: 'revit', hand: 'Revit logo', shown: 'Revit', why: 'no third-party logos' },
  { node: 'touch', hand: 'TOUCHDESIGNER BY DERIVATIVE logo', shown: 'TouchDesigner', why: 'no third-party logos' },
  { node: 'gh', hand: 'Grasshopper logo', shown: 'Grasshopper', why: 'no third-party logos' },
]

// ---- layouts ----------------------------------------------------------------------------------------------------

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export type Pt = [number, number]

export interface Layout {
  name: 'wide' | 'tall'
  w: number
  h: number
  /** sizes in the layout's units */
  font: number
  line: number
  chevronFont: number
  titleFont: number
  /** the elbows' radius */
  radius: number
  /** an arrowhead: its length along the line, half its width, and the notch at its back */
  head: { len: number; half: number; notch: number }
  nodes: Record<string, Rect>
  /** a group may be drawn as more than one panel (the tall layout splits Data ingestion in two) */
  groups: Record<FlowGroup['id'], Rect[]>
  chevrons: Record<Loop, Rect & { dir: 'right' | 'down' }>
  junctions: Record<string, Pt>
  routes: Record<string, Pt[]>
}

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h })

/** The desktop: the hand diagram's own arrangement, three rows left to right, its gaps and boxes tightened so the
 *  whole fits the section's frame (about 1100 px across at a 1280 px screen) with its text at 10 px or more. */
export const WIDE: Layout = {
  name: 'wide',
  w: 1506,
  h: 846,
  font: 14.5,
  line: 18,
  chevronFont: 14,
  titleFont: 14,
  radius: 6,
  head: { len: 9, half: 4.4, notch: 2.4 },
  nodes: {
    rhino: r(0, 164, 96, 52),
    working: r(124, 164, 168, 52),
    ghEnv: r(320, 164, 188, 52),
    cad: r(548, 98, 188, 52),
    spatial: r(548, 164, 188, 52),
    revit: r(0, 346, 96, 52),
    completed: r(124, 346, 168, 52),
    webEnv: r(320, 346, 188, 52),
    image: r(548, 280, 188, 52),
    llm: r(548, 346, 188, 52),
    swarm: r(548, 412, 188, 52),
    human: r(124, 548, 168, 52),
    room: r(320, 548, 188, 52),
    cameras: r(548, 548, 188, 52),
    pose: r(548, 620, 188, 52),
    osc: r(548, 692, 188, 52),
    touch: r(802, 548, 176, 52),
    gh: r(802, 620, 144, 52),
    solver: r(1094, 548, 164, 52),
    heatmap: r(802, 222, 176, 52),
    seed: r(1022, 222, 128, 52),
    rig: r(1196, 222, 104, 52),
    entourage: r(1354, 222, 148, 52),
    dvf: r(820, 4, 140, 52),
    uref: r(1196, 346, 124, 52),
    spf: r(802, 786, 176, 52),
  },
  groups: {
    ingestion: [r(516, 84, 258, 678)],
    kinematic: [r(1000, 186, 322, 132)],
  },
  chevrons: {
    live: { ...r(0, 100, 190, 56), dir: 'right' },
    static: { ...r(0, 282, 190, 56), dir: 'right' },
    interactive: { ...r(0, 462, 190, 78), dir: 'right' },
  },
  junctions: { bus: [758, 248], merge: [1036, 574] },
  routes: {
    'rhino-working': [[96, 190], [124, 190]],
    'working-ghEnv': [[292, 190], [320, 190]],
    'ghEnv-cad': [[508, 190], [528, 190], [528, 124], [548, 124]],
    'ghEnv-spatial': [[508, 190], [548, 190]],
    'cad-bus': [[736, 124], [758, 124], [758, 248]],
    'spatial-bus': [[736, 190], [758, 190], [758, 248]],
    'revit-completed': [[96, 372], [124, 372]],
    'completed-webEnv': [[292, 372], [320, 372]],
    'webEnv-image': [[508, 372], [528, 372], [528, 306], [548, 306]],
    'webEnv-llm': [[508, 372], [548, 372]],
    'webEnv-swarm': [[508, 372], [528, 372], [528, 438], [548, 438]],
    'image-bus': [[736, 306], [758, 306], [758, 248]],
    'llm-bus': [[736, 372], [758, 372], [758, 248]],
    'swarm-bus': [[736, 438], [758, 438], [758, 248]],
    'bus-heatmap': [[758, 248], [802, 248]],
    'heatmap-seed': [[978, 248], [1022, 248]],
    'seed-rig': [[1150, 248], [1196, 248]],
    'rig-entourage': [[1300, 248], [1354, 248]],
    'kinematic-dvf': [[1176, 186], [1176, 30], [960, 30]],
    'dvf-working': [[820, 30], [208, 30], [208, 164]],
    'entourage-uref': [[1428, 274], [1428, 372], [1320, 372]],
    'uref-seed': [[1196, 372], [1086, 372], [1086, 274]],
    'human-room': [[292, 574], [320, 574]],
    'room-cameras': [[508, 574], [548, 574]],
    'cameras-pose': [[642, 600], [642, 620]],
    'pose-osc': [[642, 672], [642, 692]],
    'osc-touch': [[736, 718], [758, 718], [758, 574], [802, 574]],
    'osc-gh': [[736, 718], [758, 718], [758, 646], [802, 646]],
    'touch-solver': [[978, 574], [1094, 574]],
    'gh-merge': [[946, 646], [1036, 646], [1036, 574]],
    'solver-kinematic': [[1176, 548], [1176, 318]],
    'solver-spf': [[1176, 600], [1176, 812], [978, 812]],
    'spf-human': [[802, 812], [208, 812], [208, 600]],
  },
}

/** A phone: the same graph re-laid top to bottom. Each row's chain runs down the left column, its ingestion fans out
 *  to the right column, the merged line runs down the right edge to the heatmap; the loops close up the outer rails. */
export const TALL: Layout = {
  name: 'tall',
  w: 378,
  h: 1552,
  font: 13,
  line: 16,
  chevronFont: 13,
  titleFont: 13,
  radius: 5,
  head: { len: 8, half: 4, notch: 2.2 },
  nodes: {
    rhino: r(22, 68, 168, 36),
    working: r(22, 126, 168, 52),
    // a little shorter than Working beside it (its middle on the same line), to leave Data ingestion's title room
    dvf: r(226, 130, 128, 44),
    ghEnv: r(22, 200, 168, 68),
    cad: r(226, 208, 128, 52),
    spatial: r(226, 276, 128, 52),
    revit: r(22, 358, 168, 36),
    completed: r(22, 416, 168, 52),
    webEnv: r(22, 490, 168, 52),
    image: r(226, 422, 128, 52),
    llm: r(226, 498, 128, 36),
    swarm: r(226, 558, 128, 36),
    heatmap: r(22, 614, 168, 52),
    seed: r(22, 714, 168, 52),
    rig: r(22, 788, 168, 52),
    entourage: r(22, 878, 168, 52),
    uref: r(226, 886, 128, 36),
    human: r(22, 1030, 168, 36),
    room: r(22, 1088, 168, 52),
    cameras: r(226, 1088, 128, 52),
    pose: r(226, 1162, 128, 52),
    osc: r(226, 1236, 128, 52),
    touch: r(22, 1244, 168, 36),
    gh: r(226, 1324, 128, 36),
    solver: r(102, 1418, 200, 52),
    spf: r(97, 1492, 210, 52),
  },
  groups: {
    ingestion: [r(214, 200, 144, 406), r(214, 1068, 144, 234)],
    kinematic: [r(12, 698, 210, 158)],
  },
  chevrons: {
    live: { ...r(22, 0, 168, 56), dir: 'down' },
    static: { ...r(22, 290, 168, 56), dir: 'down' },
    interactive: { ...r(22, 950, 168, 68), dir: 'down' },
  },
  junctions: { bus: [364, 640], merge: [202, 1392] },
  routes: {
    'rhino-working': [[106, 104], [106, 126]],
    'working-ghEnv': [[106, 178], [106, 200]],
    'ghEnv-cad': [[190, 234], [226, 234]],
    'ghEnv-spatial': [[190, 234], [208, 234], [208, 302], [226, 302]],
    'cad-bus': [[354, 234], [364, 234], [364, 640]],
    'spatial-bus': [[354, 302], [364, 302], [364, 640]],
    'revit-completed': [[106, 394], [106, 416]],
    'completed-webEnv': [[106, 468], [106, 490]],
    'webEnv-image': [[190, 516], [208, 516], [208, 448], [226, 448]],
    'webEnv-llm': [[190, 516], [226, 516]],
    'webEnv-swarm': [[190, 516], [208, 516], [208, 576], [226, 576]],
    'image-bus': [[354, 448], [364, 448], [364, 640]],
    'llm-bus': [[354, 516], [364, 516], [364, 640]],
    'swarm-bus': [[354, 576], [364, 576], [364, 640]],
    'bus-heatmap': [[364, 640], [190, 640]],
    'heatmap-seed': [[170, 666], [170, 714]],
    'seed-rig': [[106, 766], [106, 788]],
    'rig-entourage': [[106, 840], [106, 878]],
    'kinematic-dvf': [[222, 724], [372, 724], [372, 152], [354, 152]],
    'dvf-working': [[226, 152], [190, 152]],
    'entourage-uref': [[190, 904], [226, 904]],
    'uref-seed': [[290, 886], [290, 740], [190, 740]],
    'human-room': [[106, 1066], [106, 1088]],
    'room-cameras': [[190, 1114], [226, 1114]],
    'cameras-pose': [[290, 1140], [290, 1162]],
    'pose-osc': [[290, 1214], [290, 1236]],
    'osc-touch': [[226, 1262], [190, 1262]],
    'osc-gh': [[290, 1288], [290, 1324]],
    'touch-solver': [[106, 1280], [106, 1392], [202, 1392], [202, 1418]],
    'gh-merge': [[290, 1360], [290, 1392], [202, 1392]],
    'solver-kinematic': [[302, 1444], [364, 1444], [364, 814], [222, 814]],
    'solver-spf': [[202, 1470], [202, 1492]],
    'spf-human': [[97, 1518], [6, 1518], [6, 1048], [22, 1048]],
  },
}

export const LAYOUTS: Layout[] = [WIDE, TALL]

// ---- text -------------------------------------------------------------------------------------------------------

export interface Run {
  text: string
  bold: boolean
  italic: boolean
}

/** One line of the mini markup (`**bold**`, `_italic_`) as runs. */
export function parseLine(line: string): Run[] {
  const runs: Run[] = []
  let bold = false
  let italic = false
  let buf = ''
  const flush = () => {
    if (buf) runs.push({ text: buf, bold, italic })
    buf = ''
  }
  for (let i = 0; i < line.length; i++) {
    if (line.startsWith('**', i)) {
      flush()
      bold = !bold
      i++
    } else if (line[i] === '_') {
      flush()
      italic = !italic
    } else buf += line[i]
  }
  flush()
  return runs
}

export const linesOf = (text: string): Run[][] => text.split('\n').map(parseLine)

/** The words as read: the markup dropped and the lines joined. */
export const plain = (text: string): string =>
  linesOf(text)
    .map((l) => l.map((r) => r.text).join(''))
    .join(' ')

export const nodeText = (n: FlowNode, layout: Layout): string => (layout.name === 'tall' && n.tall) || n.text
export const chevronText = (c: Chevron, layout: Layout): string => (layout.name === 'tall' && c.tall) || c.text

// ---- geometry ---------------------------------------------------------------------------------------------------

export const segLen = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])
export const routeLength = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + segLen(pts[i], p), 0)

/** The route with its last point moved back along its last segment by `by` (to end behind an arrowhead). */
export function shorten(pts: Pt[], by: number): Pt[] {
  if (by <= 0) return pts
  const out = pts.slice()
  const b = out[out.length - 1]
  const a = out[out.length - 2]
  const l = segLen(a, b)
  const k = Math.max(0, (l - by) / l)
  out[out.length - 1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  return out
}

/** SVG path data for an orthogonal route with rounded elbows of radius `rad`. */
export function pathD(pts: Pt[], rad: number): string {
  const f = (v: number) => +v.toFixed(2)
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]]
    const a = Math.min(rad, segLen(p, c) / 2, segLen(c, n) / 2)
    const inDir = [(c[0] - p[0]) / segLen(p, c), (c[1] - p[1]) / segLen(p, c)]
    const outDir = [(n[0] - c[0]) / segLen(c, n), (n[1] - c[1]) / segLen(c, n)]
    d += ` L${f(c[0] - inDir[0] * a)} ${f(c[1] - inDir[1] * a)} Q${f(c[0])} ${f(c[1])} ${f(c[0] + outDir[0] * a)} ${f(c[1] + outDir[1] * a)}`
  }
  const last = pts[pts.length - 1]
  return d + ` L${f(last[0])} ${f(last[1])}`
}

/** The arrowhead at a route's end: a notched head whose tip is the route's last point, as a closed path. */
export function headD(pts: Pt[], head: Layout['head']): string {
  const b = pts[pts.length - 1]
  const a = pts[pts.length - 2]
  const l = segLen(a, b)
  const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  const [nx, ny] = [-uy, ux]
  const back = [b[0] - ux * head.len, b[1] - uy * head.len]
  const notch = [b[0] - ux * (head.len - head.notch), b[1] - uy * (head.len - head.notch)]
  const f = (v: number) => +v.toFixed(2)
  return (
    `M${f(b[0])} ${f(b[1])} L${f(back[0] + nx * head.half)} ${f(back[1] + ny * head.half)} ` +
    `L${f(notch[0])} ${f(notch[1])} L${f(back[0] - nx * head.half)} ${f(back[1] - ny * head.half)} Z`
  )
}

// ---- the graph read as loops and neighbours --------------------------------------------------------------------

const byId = new Map(EDGES.map((e) => [e.id, e]))
export const isJunction = (id: string) => JUNCTIONS.some((j) => j.id === id)
export const isGroup = (id: string) => GROUPS.some((g) => g.id === id)

/** The loops a node (or group) is part of: those of every edge that touches it. */
export function loopsOf(id: string): Loop[] {
  const set = new Set<Loop>()
  for (const e of EDGES) if (e.from === id || e.to === id) e.loops.forEach((l) => set.add(l))
  return LOOPS.filter((l) => set.has(l))
}

/** What lights up when a loop is pointed at: its edges, the nodes, groups and junctions they touch, its chevron. */
export function litByLoop(loop: Loop): Set<string> {
  const lit = new Set<string>([`chevron:${loop}`])
  for (const e of EDGES)
    if (e.loops.includes(loop)) {
      lit.add(e.id)
      lit.add(e.from)
      lit.add(e.to)
    }
  return lit
}

/** The one loop a piece belongs to (a node, a group or junction, or a line by its id), or null when more than one
 *  loop runs through it: pointing at a piece of one loop shows that loop; a shared piece shows nothing. */
export function soleLoop(id: string): Loop | null {
  const e = byId.get(id)
  const loops = e ? e.loops : loopsOf(id)
  return loops.length === 1 ? loops[0] : null
}

/** Where a line of one loop can be pointed at in a layout: its segments less any stretch another line not of only that
 *  loop runs along too (the phone's right rail carries LIVE's and STATIC's lines together down to the heatmap: shared,
 *  so pointing there shows nothing). Straight pieces, [from, to]; empty for a shared line. */
export function hitSegments(layout: Layout, id: string): [Pt, Pt][] {
  const loop = soleLoop(id)
  if (!loop) return []
  const segs = (eid: string): [Pt, Pt][] => layout.routes[eid].slice(1).map((b, i) => [layout.routes[eid][i], b])
  const others = EDGES.filter((e) => e.id !== id && soleLoop(e.id) !== loop).flatMap((e) => segs(e.id))
  const out: [Pt, Pt][] = []
  for (const [a, b] of segs(id)) {
    const vertical = a[0] === b[0]
    const k = vertical ? 1 : 0
    const line = vertical ? a[0] : a[1]
    const [lo, hi] = [Math.min(a[k], b[k]), Math.max(a[k], b[k])]
    // the stretches of this segment other loops' lines run along
    const cut = others
      .filter(([p, q]) => (vertical ? p[0] === q[0] && p[0] === line : p[1] === q[1] && p[1] === line))
      .map(([p, q]) => [Math.max(lo, Math.min(p[k], q[k])), Math.min(hi, Math.max(p[k], q[k]))])
      .filter(([s, e]) => e > s)
      .sort((x, y) => x[0] - y[0])
    let from = lo
    const pt = (v: number): Pt => (vertical ? [line, v] : [v, line])
    for (const [s, e] of cut) {
      if (s > from) out.push([pt(from), pt(s)])
      from = Math.max(from, e)
    }
    if (hi > from) out.push([pt(from), pt(hi)])
  }
  return out
}

/** The order of the forward flow (feedback edges left out): each node's rank, the longest path to it. */
export function ranks(): Map<string, number> {
  const rank = new Map<string, number>()
  const fwd = EDGES.filter((e) => !e.back)
  const ids = new Set(fwd.flatMap((e) => [e.from, e.to]))
  for (const id of ids) rank.set(id, 0)
  for (let pass = 0; pass < ids.size; pass++) {
    let changed = false
    for (const e of fwd) {
      const want = rank.get(e.from)! + 1
      if (want > rank.get(e.to)!) {
        rank.set(e.to, want)
        changed = true
      }
    }
    if (!changed) break
  }
  return rank
}
