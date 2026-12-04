/** The library section's answer (src/sections/Library.tsx): one figure posed by five drawings in turn, a stair, a
 *  bench, a desk, a rail and a doorway, each a small section drawn for this page. For each drawing the site's own
 *  mannequin (an adult, src/three) is posed from one of the shared poses (three/poses.ts) and its contacts with the
 *  drawing (a hip on the tread, soles on the floor, forearms on the rail) are solved offline by scripts/pose_solve.mjs,
 *  every angle kept within the rig's joint limits. Writes public/data/library.json: each drawing's lines and poché, and
 *  the figure's solved pose and where its contact points ended up, which the tests check against the drawing.
 *
 *      node site/scripts/export_library.mjs
 *
 *  Section metres: x to the right, y up, the floor at y = 0; the figure faces left (-x), turned a little toward the
 *  viewer (HEADING), so it reads as a body in an orthographic view straight into the section. Nothing here is read
 *  from a brief: the poses come from the drawing. */

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const OUT = fileURLToPath(new URL('../public/data/library.json', import.meta.url))

/** degrees: the figure faces left and a little toward the viewer (0 faces the viewer, -90 left) */
const HEADING = -62
/** m: the region every drawing is framed by (x0, x1, y0, y1) beside the library, and closer in once it takes the
 *  whole stage (the answer): the same for all five, so the figure holds still as the drawing changes round it */
const FRAME = [-1.75, 1.45, -0.32, 2.5]
const CLOSE = [-1.4, 1.2, -0.24, 2.2]
/** m: where the slabs end, past any stage's edge, so a drawing is a cut through a building, not a piece of one */
const BLEED = [-5, 5]
/** m: the floor slab's depth in section */
const SLAB = 0.22

const r4 = (v) => Math.round(v * 1e4) / 1e4
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

// ---- the drawings -------------------------------------------------------------------------------------------------

/** the stair: risers and treads, rising to the right; the figure sits on the third tread, its feet on the first */
const STAIR = { x0: -0.62, rise: 0.17, going: 0.28, n: 9, waist: 0.15, rail: 0.9 }
const treadX = (k) => [STAIR.x0 + (k - 1) * STAIR.going, STAIR.x0 + k * STAIR.going]
const treadY = (k) => k * STAIR.rise

function stair() {
  const { x0, rise, going, n, waist, rail } = STAIR
  const slope = rise / going
  const drop = waist / Math.cos(Math.atan(slope))
  const pts = [[x0, 0]]
  for (let k = 1; k <= n; k++) {
    pts.push([x0 + (k - 1) * going, k * rise])
    pts.push([x0 + k * going, k * rise])
  }
  const xe = x0 + n * going
  pts.push([xe, n * rise - drop])
  pts.push([x0 + drop / slope, 0])
  const cut = [pts]
  // the handrail beyond, parallel to the nosings, and its posts on every other tread
  const at = (x) => (x - x0) * slope + rail
  const lines = [
    [
      [x0 - 0.18, at(x0 + 0.02)],
      [x0 + 0.02, at(x0 + 0.02)],
      [xe, at(xe)],
    ],
  ]
  for (let k = 1; k <= n; k += 2) {
    const x = x0 + (k - 1) * going + 0.07
    lines.push([
      [x, k * rise],
      [x, at(x)],
    ])
  }
  // the floor before the stair, and the wall it climbs beside, beyond
  return { cut: [...cut, rect(BLEED[0], -SLAB, x0 + 0.3, 0)], lines, floor: [BLEED[0], x0] }
}

/** a park bench seen end on: slatted seat, back tilted, the figure on it facing left */
const BENCH = { seat: 0.45, x0: -0.24, x1: 0.22, back: 0.86 }
function bench() {
  const { seat, x0, x1, back } = BENCH
  const lines = [
    // the seat's slats, end on
    [
      [x0, seat],
      [x1, seat],
      [x1, seat - 0.045],
      [x0, seat - 0.045],
      [x0, seat],
    ],
    // legs: front and back, a rail between them
    [
      [x0 + 0.05, seat - 0.045],
      [x0 + 0.02, 0],
    ],
    [
      [x1 - 0.05, seat - 0.045],
      [x1 - 0.02, 0],
    ],
    [
      [x0 + 0.035, 0.12],
      [x1 - 0.035, 0.12],
    ],
    // the back, tilted, its top rail
    [
      [x1 - 0.03, seat],
      [x1 + 0.08, back],
      [x1 + 0.12, back],
      [x1 + 0.01, seat],
    ],
    [
      [x1 + 0.02, seat + 0.16],
      [x1 + 0.06, seat + 0.16],
    ],
  ]
  return { cut: [rect(BLEED[0], -SLAB, BLEED[1], 0)], lines }
}

/** a desk and a chair: the figure sits facing the desk on its left, forearms on its top, at a laptop */
const DESK = { top: 0.74, x0: -1.3, x1: -0.42, chair: 0.46, cx0: -0.26, cx1: 0.16 }
function desk() {
  const { top, x0, x1, chair, cx0, cx1 } = DESK
  const lines = [
    // the top and its legs
    [
      [x0, top],
      [x1, top],
      [x1, top - 0.03],
      [x0, top - 0.03],
      [x0, top],
    ],
    [
      [x0 + 0.04, top - 0.03],
      [x0 + 0.04, 0],
    ],
    [
      [x1 - 0.04, top - 0.03],
      [x1 - 0.04, 0],
    ],
    [
      [x0 + 0.04, top - 0.12],
      [x1 - 0.04, top - 0.12],
    ],
    // a laptop: its base and its open screen
    [
      [x1 - 0.42, top],
      [x1 - 0.1, top],
      [x1 - 0.1, top + 0.018],
      [x1 - 0.42, top + 0.018],
      [x1 - 0.42, top],
    ],
    [
      [x1 - 0.42, top + 0.018],
      [x1 - 0.5, top + 0.24],
    ],
    // the chair: seat, legs, back
    [
      [cx0, chair],
      [cx1, chair],
      [cx1, chair - 0.04],
      [cx0, chair - 0.04],
      [cx0, chair],
    ],
    [
      [cx0 + 0.03, chair - 0.04],
      [cx0 + 0.01, 0],
    ],
    [
      [cx1 - 0.03, chair - 0.04],
      [cx1 - 0.01, 0],
    ],
    [
      [cx1 - 0.02, chair],
      [cx1 + 0.04, chair + 0.44],
    ],
    [
      [cx1 + 0.0, chair + 0.22],
      [cx1 + 0.045, chair + 0.44],
      [cx1 + 0.02, chair + 0.47],
    ],
  ]
  return { cut: [rect(BLEED[0], -SLAB, BLEED[1], 0)], lines }
}

/** the edge of a mezzanine: the slab ends at a guard rail and the floor drops away beyond it */
const RAIL = { x: -0.5, top: 1.07, edge: -0.56 }
function rail() {
  const { x, top, edge } = RAIL
  const cut = [
    // the slab, ending at the edge, with a downstand
    [
      [edge, 0],
      [BLEED[1], 0],
      [BLEED[1], -SLAB],
      [edge + 0.2, -SLAB],
      [edge + 0.2, -SLAB - 0.12],
      [edge, -SLAB - 0.12],
    ],
    // the handrail and the glass under it, cut
    rect(x - 0.035, top - 0.06, x + 0.035, top),
    rect(x - 0.009, 0.06, x + 0.009, top - 0.06),
  ]
  const lines = [
    // the glass's shoe on the slab
    [
      [x - 0.03, 0],
      [x - 0.03, 0.06],
      [x + 0.03, 0.06],
      [x + 0.03, 0],
    ],
    // the floor below, far down, seen past the edge: a faint line
    [
      [BLEED[0], -0.3],
      [edge - 0.01, -0.3],
    ],
  ]
  return { cut, lines }
}

/** a doorway in a wall across the section: the lintel cut above, the leaf open beyond, the figure walking through */
const DOOR = { x0: -0.08, x1: 0.08, head: 2.1, ceiling: 2.62, leaf: 0.86 }
function door() {
  const { x0, x1, head, ceiling, leaf } = DOOR
  const cut = [
    rect(BLEED[0], -SLAB, BLEED[1], 0),
    // the lintel and the ceiling slab
    rect(x0, head, x1, ceiling),
    rect(BLEED[0], ceiling, BLEED[1], ceiling + 0.2),
  ]
  const lines = [
    // the jamb beyond
    [
      [x0, 0],
      [x0, head],
    ],
    [
      [x1, 0],
      [x1, head],
    ],
    // the leaf, open, face on beyond, and its handle
    [
      [x1 + 0.02, 0],
      [x1 + 0.02, head - 0.03],
      [x1 + 0.02 + leaf, head - 0.03],
      [x1 + 0.02 + leaf, 0],
    ],
    [
      [x1 + leaf - 0.07, 1.02],
      [x1 + leaf - 0.2, 1.02],
    ],
  ]
  return { cut, lines }
}

// ---- the figure, solved in each ------------------------------------------------------------------------------------

/** every limb angle a solve may move, within the rig's limits (three/poses.ts LIMITS) */
const LEG = (s) => [
  [`leg${s}.flex`, -30, 125],
  [`leg${s}.bend`, 0, 150],
  [`leg${s}.end`, -50, 35],
  [`leg${s}.abd`, -5, 20],
]
const ARM = (s) => [
  [`arm${s}.flex`, -60, 180],
  [`arm${s}.abd`, -10, 120],
  [`arm${s}.bend`, 0, 150],
  [`arm${s}.twist`, -60, 60],
]
const TRUNK = [
  ['pelvis.0', -20, 30],
  ['spine.0', -20, 40],
  ['neck.0', -10, 35],
  ['head.0', -15, 25],
]
/** soles flat on a surface at y, within [x0, x1] */
const soles = (y, x0, x1, w = 4) =>
  ['L', 'R'].flatMap((s) => [
    { eff: `heel${s}`, y, w },
    { eff: `toe${s}`, y, w },
    { eff: `heel${s}`, x: x1, le: true, w },
    { eff: `toe${s}`, x: x0, ge: true, w },
  ])

/** the figure's own left, in the world, at HEADING: points a hand-width apart across the body */
const LEFT = [Math.cos((HEADING * Math.PI) / 180), 0, -Math.sin((HEADING * Math.PI) / 180)]
/** a target either side of a point `c` (x, y; z 0), `d` m to the figure's left (+) or right (-) */
const across = (c, d) => ({ x: c[0] + LEFT[0] * d, y: c[1], z: LEFT[2] * d })

const FIGS = [
  {
    // sits on the third tread, feet on the first, elbows on the knees, hands loosely together
    id: 'stair',
    base: 'sit',
    spec: { seat: treadY(3) },
    heading: HEADING,
    pos: [(treadX(3)[0] + treadX(3)[1]) / 2 + 0.06, 0, 0],
    solve: {
      params: [['pos.x', -0.3, 0.4], ['seat', 0.3, 0.8], ...TRUNK, ...LEG('L'), ...LEG('R'), ...ARM('L'), ...ARM('R')],
      targets: [
        { eff: 'miny:pelvis', y: treadY(3), w: 6 },
        { eff: 'miny:pelvis', x: treadX(3)[0] + 0.02, ge: true, w: 2 },
        ...soles(treadY(1), treadX(1)[0] + 0.02, treadX(1)[1] - 0.02),
        // the shins clear the second tread's nosing
        { eff: 'miny:thighL', y: treadY(2) + 0.06, ge: true },
        { eff: 'kneeL', x: treadX(2)[0] - 0.02, le: true },
        { eff: 'kneeR', x: treadX(2)[0] - 0.02, le: true },
        // elbows on the knees, forearms forward, the trunk leaning into them
        { eff: 'elbowL', ref: { fig: 'stair', eff: 'kneeL', d: [0.07, 0.07, 0] }, w: 2 },
        { eff: 'elbowR', ref: { fig: 'stair', eff: 'kneeR', d: [0.07, 0.07, 0] }, w: 2 },
        { eff: 'handL', ref: { fig: 'stair', eff: 'handR', d: [LEFT[0] * 0.05, 0, LEFT[2] * 0.05] }, w: 1 },
      ],
      iters: 900,
    },
  },
  {
    // sits back on the bench, the near arm along its back, feet flat on the ground
    id: 'bench',
    base: 'sit',
    spec: { seat: BENCH.seat },
    heading: HEADING,
    pos: [0.02, 0, 0],
    solve: {
      params: [['pos.x', -0.2, 0.3], ['seat', 0.3, 0.6], ...TRUNK, ...LEG('L'), ...LEG('R'), ...ARM('L'), ...ARM('R')],
      targets: [
        { eff: 'miny:pelvis', y: BENCH.seat, w: 6 },
        { eff: 'maxx:pelvis', x: BENCH.x1 - 0.01, le: true, w: 3 },
        { eff: 'maxx:chest', x: BENCH.x1 + 0.05, w: 1 },
        ...soles(0, -0.95, -0.2),
        // the near hand on the back's top rail, the far one on the thigh
        { eff: 'handL', x: BENCH.x1 + 0.1, y: BENCH.back + 0.02, w: 3 },
        { eff: 'handR', ref: { fig: 'bench', eff: 'kneeR', d: [0.12, 0.08, 0] }, w: 1 },
      ],
      iters: 900,
    },
  },
  {
    // sits at the desk, forearms on its top, hands at the laptop
    id: 'desk',
    base: 'sit',
    spec: { seat: DESK.chair },
    heading: HEADING,
    pos: [0.1, 0, 0],
    solve: {
      params: [['pos.x', -0.15, 0.3], ['seat', 0.35, 0.6], ...TRUNK, ...LEG('L'), ...LEG('R'), ...ARM('L'), ...ARM('R')],
      targets: [
        { eff: 'miny:pelvis', y: DESK.chair, w: 6 },
        { eff: 'miny:pelvis', x: DESK.cx0 + 0.02, ge: true, w: 3 },
        // on the seat, not perched on its front edge
        { eff: 'miny:pelvis', x: (DESK.cx0 + DESK.cx1) / 2, w: 2 },
        ...soles(0, -0.8, -0.15),
        // knees under the top
        { eff: 'kneeL', y: DESK.top - 0.12, le: true, w: 2 },
        { eff: 'kneeR', y: DESK.top - 0.12, le: true, w: 2 },
        // forearms on the top, hands on the keyboard
        { eff: 'miny:forearmL', y: DESK.top, w: 4 },
        { eff: 'miny:forearmR', y: DESK.top, w: 4 },
        { eff: 'wristL', x: DESK.x1 - 0.06, le: true, w: 3 },
        { eff: 'wristR', x: DESK.x1 - 0.06, le: true, w: 3 },
        { eff: 'handL', ...across([DESK.x1 - 0.24, DESK.top + 0.035], 0.13), w: 2 },
        { eff: 'handR', ...across([DESK.x1 - 0.24, DESK.top + 0.035], -0.13), w: 2 },
      ],
      iters: 900,
    },
  },
  {
    // stands at the rail, both hands on its top, upright, looking out past the edge
    id: 'rail',
    base: 'stand',
    // the arms start reaching forward and down to the rail, and stay nearly straight
    spec: { armL: { flex: 40, abd: 8, bend: 15 }, armR: { flex: 40, abd: 8, bend: 15 } },
    heading: HEADING,
    pos: [-0.1, 0, 0],
    solve: {
      params: [
        ['pos.x', -0.4, 0.4],
        ['pelvis.0', -5, 10],
        ['spine.0', -5, 12],
        ['neck.0', -10, 20],
        ['head.0', -15, 20],
        ...LEG('L'),
        ...LEG('R'),
        ...['L', 'R'].flatMap((sd) => [
          [`arm${sd}.flex`, 10, 80],
          [`arm${sd}.abd`, -5, 30],
          [`arm${sd}.bend`, 0, 45],
          [`arm${sd}.twist`, -40, 40],
        ]),
      ],
      targets: [
        // a step back from the rail
        ...soles(0, -0.3, 0.35, 6),
        // the rail runs into the depth: both hands on its top, a shoulder's width apart along it
        { eff: 'handL', x: RAIL.x + 0.02, y: RAIL.top + 0.03, z: 0.2, w: 3 },
        { eff: 'handR', x: RAIL.x + 0.02, y: RAIL.top + 0.03, z: -0.2, w: 3 },
        // nothing through the rail, and standing up straight
        { eff: 'maxx:chest', x: RAIL.x + 0.48, ge: true, w: 3 },
        { eff: 'eye', y: 1.55, ge: true, w: 4 },
        { eff: 'eye', x: -2, y: 1.3, w: 0.05 },
      ],
      iters: 900,
    },
  },
  {
    // walks through the doorway, mid stride
    id: 'door',
    base: 'stand',
    spec: {
      pelvis: [2, 0, -4],
      spine: [3, 0, 5],
      head: [4, 0, -2],
      legL: { flex: 24, abd: 2, bend: 8, end: 2 },
      legR: { flex: -16, abd: 2, bend: 22, end: -14 },
      armL: { flex: -18, abd: 8, bend: 18 },
      armR: { flex: 22, abd: 8, bend: 26 },
    },
    heading: HEADING,
    pos: [0.02, 0, 0],
    solve: {
      params: [['pos.x', -0.2, 0.2], ['bob', -0.08, 0.02], ['legL.flex', 10, 35], ['legL.end', -20, 20], ['legL.bend', 0, 30], ['legR.flex', -30, -5], ['legR.bend', 0, 50], ['legR.end', -40, 0]],
      targets: [
        // the leading heel down, the trailing toe on the floor
        { eff: 'heelL', y: 0.0, w: 6 },
        { eff: 'toeR', y: 0.0, w: 6 },
        { eff: 'toeL', y: 0.0, ge: true, w: 4 },
        { eff: 'heelR', y: 0.0, ge: true, w: 4 },
        { eff: 'miny:footL', y: 0, ge: true, w: 4 },
        { eff: 'miny:footR', y: 0, ge: true, w: 4 },
        // its middle in the opening
        { eff: 'head', x: 0.0, w: 1 },
      ],
      iters: 900,
    },
  },
]

const drawings = { stair: stair(), bench: bench(), desk: desk(), rail: rail(), door: door() }

const dir = mkdtempSync(join(tmpdir(), 'library-'))
let solved
try {
  const file = join(dir, 'figs.json')
  writeFileSync(file, JSON.stringify(FIGS))
  const out = execFileSync(process.execPath, [join(HERE, 'pose_solve.mjs'), file], { encoding: 'utf8', maxBuffer: 1 << 26 })
  solved = JSON.parse(out)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

const round = (v) => (Array.isArray(v) ? v.map(round) : typeof v === 'number' ? r4(v) : v)
const scenes = FIGS.map((f) => {
  const s = solved.find((o) => o.id === f.id)
  const d = drawings[f.id]
  return {
    id: f.id,
    cut: round(d.cut),
    lines: round(d.lines),
    figure: { body: s.body, spec: s.spec, pos: s.pos, heading: s.heading, cost: s.cost, effs: s.effs },
  }
})

const data = {
  note:
    "One figure posed by five drawings drawn for this page: the site's adult mannequin, from a shared pose, its contacts with each drawing solved offline by scripts/pose_solve.mjs (scripts/export_library.mjs).",
  frame: FRAME,
  close: CLOSE,
  slab: SLAB,
  stair: { ...STAIR, tread: [1, 2, 3].map((k) => ({ k, x: round(treadX(k)), y: r4(treadY(k)) })) },
  bench: BENCH,
  desk: DESK,
  rail: RAIL,
  door: DOOR,
  scenes,
}
writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n')
for (const s of scenes) console.log(s.id.padEnd(6), 'cost', s.figure.cost, 'pos', s.figure.pos.join(', '))
