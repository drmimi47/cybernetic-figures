import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CHEVRONS,
  EDGES,
  GROUPS,
  JUNCTIONS,
  LAYOUTS,
  NODES,
  TALL,
  WIDE,
  WORDING,
  chevronText,
  linesOf,
  litByLoop,
  nodeText,
  plain,
  hitSegments,
  soleLoop,
  type Layout,
  type Pt,
  type Rect,
} from '../src/flow/graph'

/** The System section (sections/SystemFlow.tsx, flow/graph.ts) against the author's hand-drawn workflow diagram
 *  (2026-12-04), transcribed here a second time, independently of graph.ts: every node and its words, every arrow,
 *  which end carries its head, and which side of each box it leaves and enters by. */

type Side = 'l' | 'r' | 't' | 'b' | 'j'

/** The hand diagram's boxes, word for word (the pose node as reworded, below). */
const HAND_NODES: Record<string, { text: string; category: string }> = {
  rhino: { text: 'Rhinoceros', category: 'tool' },
  working: { text: 'Working Plan/section drawings', category: 'source' },
  ghEnv: { text: 'Grasshopper environment (plugin)', category: 'environment' },
  cad: { text: 'CAD geometry listener', category: 'ingestion' },
  spatial: { text: 'Spatial conditioning', category: 'ingestion' },
  revit: { text: 'Revit', category: 'tool' },
  completed: { text: 'Completed Plan/section drawings', category: 'source' },
  webEnv: { text: 'Web-based environment (website)', category: 'environment' },
  image: { text: 'Image recognition', category: 'ingestion' },
  llm: { text: 'LLM', category: 'ingestion' },
  swarm: { text: 'agent swarm', category: 'ingestion' },
  human: { text: 'Physical Human', category: 'source' },
  room: { text: 'Physical environment (room)', category: 'environment' },
  cameras: { text: 'Cameras / Depth Sensors', category: 'ingestion' },
  pose: { text: 'Human pose estimation (MediaPipe / OpenCV)', category: 'ingestion' },
  osc: { text: 'OSC / UDP streaming', category: 'ingestion' },
  touch: { text: 'TouchDesigner', category: 'tool' },
  gh: { text: 'Grasshopper', category: 'tool' },
  solver: { text: 'Adaptive geometry & Spatial solver', category: 'kinematic' },
  heatmap: { text: 'Occupancy Probability Mapping (heatmap)', category: 'kinematic' },
  seed: { text: 'Occupancy seed generation', category: 'kinematic' },
  rig: { text: 'Skeletal rig generation', category: 'kinematic' },
  entourage: { text: 'Human entourage (DWG / SVG / PNG)', category: 'output' },
  dvf: { text: 'Dynamic viewport feedback', category: 'feedback' },
  uref: { text: 'User refinement', category: 'feedback' },
  spf: { text: 'Spatial projection & Architectural feedback', category: 'feedback' },
}

/** Every arrow: from, to, head at the end or none, the side it leaves by and the side it enters by. Five lines
 *  merge into one into the heatmap (the junction 'bus'), and Grasshopper's line joins TouchDesigner's into the solver
 *  ('merge'). The kinematic group is an end itself: the viewport feedback leaves its top, the solver enters its foot. */
const HAND_EDGES: [string, string, 'end' | 'none', Side, Side][] = [
  ['rhino', 'working', 'end', 'r', 'l'],
  ['working', 'ghEnv', 'end', 'r', 'l'],
  ['ghEnv', 'cad', 'end', 'r', 'l'],
  ['ghEnv', 'spatial', 'end', 'r', 'l'],
  ['cad', 'bus', 'none', 'r', 'j'],
  ['spatial', 'bus', 'none', 'r', 'j'],
  ['revit', 'completed', 'end', 'r', 'l'],
  ['completed', 'webEnv', 'end', 'r', 'l'],
  ['webEnv', 'image', 'end', 'r', 'l'],
  ['webEnv', 'llm', 'end', 'r', 'l'],
  ['webEnv', 'swarm', 'end', 'r', 'l'],
  ['image', 'bus', 'none', 'r', 'j'],
  ['llm', 'bus', 'none', 'r', 'j'],
  ['swarm', 'bus', 'none', 'r', 'j'],
  ['bus', 'heatmap', 'end', 'j', 'l'],
  ['heatmap', 'seed', 'end', 'r', 'l'],
  ['seed', 'rig', 'end', 'r', 'l'],
  ['rig', 'entourage', 'end', 'r', 'l'],
  ['kinematic', 'dvf', 'end', 't', 'r'],
  ['dvf', 'working', 'end', 'l', 't'],
  ['entourage', 'uref', 'end', 'b', 'r'],
  ['uref', 'seed', 'end', 'l', 'b'],
  ['human', 'room', 'end', 'r', 'l'],
  ['room', 'cameras', 'end', 'r', 'l'],
  ['cameras', 'pose', 'end', 'b', 't'],
  ['pose', 'osc', 'end', 'b', 't'],
  ['osc', 'touch', 'end', 'r', 'l'],
  ['osc', 'gh', 'end', 'r', 'l'],
  ['touch', 'solver', 'end', 'r', 'l'],
  ['gh', 'merge', 'none', 'r', 'j'],
  ['solver', 'kinematic', 'end', 't', 'b'],
  ['solver', 'spf', 'end', 'b', 'r'],
  ['spf', 'human', 'end', 'l', 'b'],
]

const HAND_CHEVRONS = [
  'LIVE closed-loop spatial adaptation',
  'STATIC open-loop spatial analysis',
  'INTERACTIVE human-in-the-loop spatial feedback',
]

const BANNED = [/mediapipe/i, /yolo/i, /tracked/i, /detected/i, /estimat/i, /exact match/i, /centred/i, /in the project's style/i, /\brain\b/i]

const shown = (id: string) => WORDING.find((w) => w.node === id)?.shown ?? HAND_NODES[id].text
const rectsOf = (layout: Layout, id: string): Rect[] =>
  layout.nodes[id] ? [layout.nodes[id]] : ((layout.groups as Record<string, Rect[]>)[id] ?? [])
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** the side of a rect a point lies on, or null */
function sideOf(p: Pt, r: Rect): Side | null {
  const inX = p[0] >= r.x - 1e-6 && p[0] <= r.x + r.w + 1e-6
  const inY = p[1] >= r.y - 1e-6 && p[1] <= r.y + r.h + 1e-6
  if (near(p[0], r.x) && inY) return 'l'
  if (near(p[0], r.x + r.w) && inY) return 'r'
  if (near(p[1], r.y) && inX) return 't'
  if (near(p[1], r.y + r.h) && inX) return 'b'
  return null
}

function endSide(layout: Layout, id: string, p: Pt): Side | null {
  if (layout.junctions[id]) return near(layout.junctions[id][0], p[0]) && near(layout.junctions[id][1], p[1]) ? 'j' : null
  for (const r of rectsOf(layout, id)) {
    const s = sideOf(p, r)
    if (s) return s
  }
  return null
}

/** an axis-aligned segment passes through a rect's inside (touching its edge is not crossing) */
function crosses(a: Pt, b: Pt, r: Rect): boolean {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])]
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])]
  const e = 0.5
  if (x0 === x1) return x0 > r.x + e && x0 < r.x + r.w - e && Math.max(y0, r.y + e) < Math.min(y1, r.y + r.h - e)
  return y0 > r.y + e && y0 < r.y + r.h - e && Math.max(x0, r.x + e) < Math.min(x1, r.x + r.w - e)
}

const inside = (p: Pt, r: Rect) => p[0] > r.x + 0.01 && p[0] < r.x + r.w - 0.01 && p[1] > r.y + 0.01 && p[1] < r.y + r.h - 0.01
const onSegment = (p: Pt, a: Pt, b: Pt) =>
  (near(a[0], b[0]) && near(p[0], a[0]) && p[1] >= Math.min(a[1], b[1]) - 1e-6 && p[1] <= Math.max(a[1], b[1]) + 1e-6) ||
  (near(a[1], b[1]) && near(p[1], a[1]) && p[0] >= Math.min(a[0], b[0]) - 1e-6 && p[0] <= Math.max(a[0], b[0]) + 1e-6)
const chipRects = (layout: Layout): [string, Rect][] => [
  ...Object.entries(layout.nodes),
  ...Object.entries(layout.chevrons).map(([k, c]) => [`chevron:${k}`, c] as [string, Rect]),
]

describe('the graph matches the hand diagram', () => {
  it('has every box, word for word, in its category, and no other', () => {
    expect(NODES.map((n) => n.id).sort()).toEqual(Object.keys(HAND_NODES).sort())
    for (const n of NODES) {
      expect(plain(n.text), n.id).toBe(shown(n.id))
      expect(n.category, n.id).toBe(HAND_NODES[n.id].category)
    }
  })

  it('changes only the pose node and the logos, and says so', () => {
    expect(WORDING.map((w) => w.node).sort()).toEqual(['gh', 'pose', 'revit', 'rhino', 'touch'])
    expect(WORDING.find((w) => w.node === 'pose')).toMatchObject({ hand: HAND_NODES.pose.text, shown: 'Human pose (OpenCV)' })
  })

  it('keeps the hand diagram’s bold and italics', () => {
    const styled = (id: string, pick: 'bold' | 'italic') =>
      linesOf(NODES.find((n) => n.id === id)!.text)
        .flat()
        .filter((r) => r[pick])
        .map((r) => r.text)
    expect(styled('working', 'bold')).toEqual(['Working'])
    expect(styled('completed', 'bold')).toEqual(['Completed'])
    expect(styled('human', 'bold')).toEqual(['Physical Human'])
    expect(styled('ghEnv', 'italic')).toEqual(['plugin'])
    expect(styled('webEnv', 'italic')).toEqual(['website'])
    expect(styled('room', 'italic')).toEqual(['room'])
    expect(styled('heatmap', 'italic')).toEqual(['heatmap'])
    expect(styled('entourage', 'italic')).toEqual(['DWG / SVG / PNG'])
    for (const g of GROUPS) expect(linesOf(g.title).flat().every((r) => r.italic)).toBe(true)
    expect(GROUPS.map((g) => plain(g.title))).toEqual(['Data ingestion', 'Kinematic adaptation'])
    expect(GROUPS.find((g) => g.id === 'kinematic')!.members).toEqual(['seed', 'rig'])
    expect(GROUPS.find((g) => g.id === 'ingestion')!.members.sort()).toEqual(
      ['cad', 'spatial', 'image', 'llm', 'swarm', 'cameras', 'pose', 'osc'].sort(),
    )
  })

  it('has the three loops’ chevrons, word for word, bold italic', () => {
    expect(CHEVRONS.map((c) => plain(c.text))).toEqual(HAND_CHEVRONS)
    for (const c of CHEVRONS) expect(linesOf(c.text).flat().every((r) => r.bold && r.italic)).toBe(true)
  })

  it('has every arrow, with its head at the end it is drawn at, and no other', () => {
    const got = EDGES.map((e) => `${e.from}>${e.to}:${e.head}`).sort()
    const want = HAND_EDGES.map(([f, t, h]) => `${f}>${t}:${h}`).sort()
    expect(got).toEqual(want)
    expect(new Set(EDGES.map((e) => e.id)).size).toBe(EDGES.length)
    // a line that merges ends with no arrowhead on the junction; the line it joins carries the one head
    for (const j of JUNCTIONS) {
      expect(EDGES.filter((e) => e.to === j.id).every((e) => e.head === 'none')).toBe(true)
      expect(EDGES.find((e) => e.id === j.joins)!.head).toBe('end')
    }
  })

  it('leaves and enters each box by the side the hand diagram does (the wide layout)', () => {
    for (const [f, t, , fs, ts] of HAND_EDGES) {
      const e = EDGES.find((x) => x.from === f && x.to === t)!
      const pts = WIDE.routes[e.id]
      expect(endSide(WIDE, f, pts[0]), `${e.id} leaves`).toBe(fs)
      expect(endSide(WIDE, t, pts[pts.length - 1]), `${e.id} enters`).toBe(ts)
    }
  })

  it('puts every loop through the kinematic steps, and each loop’s own feedback in it', () => {
    const lit = (l: 'live' | 'static' | 'interactive') => litByLoop(l)
    expect(['rhino', 'working', 'ghEnv', 'dvf', 'seed', 'rig', 'entourage'].every((id) => lit('live').has(id))).toBe(true)
    expect(['revit', 'completed', 'webEnv', 'llm', 'heatmap', 'seed', 'rig', 'entourage', 'uref'].every((id) => lit('static').has(id))).toBe(true)
    expect(['human', 'room', 'cameras', 'osc', 'touch', 'gh', 'solver', 'spf', 'kinematic', 'seed', 'rig', 'entourage'].every((id) => lit('interactive').has(id))).toBe(true)
    expect(lit('static').has('dvf')).toBe(false)
    expect(lit('live').has('spf')).toBe(false)
  })

  it('shows one loop from a piece of only that loop, and nothing from a shared one', () => {
    // read off the hand diagram: each row's chain, its ingestion and its own feedback belong to its loop alone; the
    // heatmap (LIVE and STATIC), the kinematic steps, the output and User refinement (all three) are shared
    const ONE: Record<string, string[]> = {
      live: ['rhino', 'working', 'ghEnv', 'cad', 'spatial', 'dvf'],
      static: ['revit', 'completed', 'webEnv', 'image', 'llm', 'swarm'],
      interactive: ['human', 'room', 'cameras', 'pose', 'osc', 'touch', 'gh', 'solver', 'spf'],
    }
    const SHARED = ['heatmap', 'seed', 'rig', 'entourage', 'uref']
    for (const [loop, ids] of Object.entries(ONE)) for (const id of ids) expect(soleLoop(id), id).toBe(loop)
    for (const id of SHARED) expect(soleLoop(id), id).toBeNull()
    expect([...Object.values(ONE).flat(), ...SHARED].sort()).toEqual(NODES.map((n) => n.id).sort())
    // the groups and the five lines' junction are shared; Grasshopper's merge is INTERACTIVE's own
    expect(soleLoop('kinematic')).toBeNull()
    expect(soleLoop('ingestion')).toBeNull()
    expect(soleLoop('bus')).toBeNull()
    expect(soleLoop('merge')).toBe('interactive')
    // the shared lines: into the heatmap, the kinematic steps, and User refinement's loop back to the seeds
    const sharedLines = EDGES.filter((e) => soleLoop(e.id) === null).map((e) => e.id)
    expect(sharedLines.sort()).toEqual(['bus-heatmap', 'entourage-uref', 'heatmap-seed', 'rig-entourage', 'seed-rig', 'uref-seed'])
  })
})

describe.each(LAYOUTS)('the $name layout', (layout) => {
  it('keeps every node, group, chevron and edge', () => {
    for (const n of NODES) expect(layout.nodes[n.id], n.id).toBeDefined()
    expect(Object.keys(layout.nodes).length).toBe(NODES.length)
    for (const g of GROUPS) expect(layout.groups[g.id].length).toBeGreaterThan(0)
    for (const c of CHEVRONS) expect(layout.chevrons[c.loop]).toBeDefined()
    for (const e of EDGES) expect(layout.routes[e.id], e.id).toBeDefined()
    expect(Object.keys(layout.routes).length).toBe(EDGES.length)
    for (const j of JUNCTIONS) expect(layout.junctions[j.id]).toBeDefined()
  })

  it('says the same words as the other layout', () => {
    for (const n of NODES) expect(plain(nodeText(n, layout))).toBe(plain(n.text))
    for (const c of CHEVRONS) expect(plain(chevronText(c, layout))).toBe(plain(c.text))
  })

  it('starts and ends every edge on a node’s, a group’s or a junction’s edge', () => {
    for (const e of EDGES) {
      const pts = layout.routes[e.id]
      expect(endSide(layout, e.from, pts[0]), `${e.id} start`).not.toBeNull()
      expect(endSide(layout, e.to, pts[pts.length - 1]), `${e.id} end`).not.toBeNull()
    }
    // a junction lies on the line it joins
    for (const j of JUNCTIONS) {
      const pts = layout.routes[j.joins]
      const p = layout.junctions[j.id]
      expect(pts.slice(1).some((b, i) => onSegment(p, pts[i], b)), j.id).toBe(true)
    }
  })

  it('draws every route in right angles, inside the drawing', () => {
    for (const e of EDGES) {
      const pts = layout.routes[e.id]
      expect(pts.length).toBeGreaterThanOrEqual(2)
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]]
        expect(near(a[0], b[0]) !== near(a[1], b[1]), `${e.id} segment ${i}`).toBe(true)
      }
      for (const p of pts) {
        expect(p[0]).toBeGreaterThanOrEqual(0)
        expect(p[0]).toBeLessThanOrEqual(layout.w)
        expect(p[1]).toBeGreaterThanOrEqual(0)
        expect(p[1]).toBeLessThanOrEqual(layout.h)
      }
    }
  })

  it('lets a line be pointed at only where no line of another loop runs along it', () => {
    const along = (s: [Pt, Pt], t: [Pt, Pt]) => {
      const v = near(s[0][0], s[1][0])
      if (v !== near(t[0][0], t[1][0])) return false
      const k = v ? 1 : 0
      if (!near(s[0][1 - k], t[0][1 - k])) return false
      const lo = Math.max(Math.min(s[0][k], s[1][k]), Math.min(t[0][k], t[1][k]))
      const hi = Math.min(Math.max(s[0][k], s[1][k]), Math.max(t[0][k], t[1][k]))
      return hi - lo > 1e-6
    }
    for (const e of EDGES) {
      const hits = hitSegments(layout, e.id)
      if (e.loops.length > 1) expect(hits, e.id).toEqual([])
      else expect(hits.length, e.id).toBeGreaterThan(0)
      for (const o of EDGES.filter((x) => x.id !== e.id && !(x.loops.length === 1 && x.loops[0] === e.loops[0])))
        for (const h of hits)
          for (const [i, b] of layout.routes[o.id].slice(1).entries())
            expect(along(h, [layout.routes[o.id][i], b]), `${e.id} along ${o.id}`).toBe(false)
    }
  })

  it('crosses no chip with any route', () => {
    for (const e of EDGES) {
      const pts = layout.routes[e.id]
      for (let i = 1; i < pts.length; i++)
        for (const [id, r] of chipRects(layout)) expect(crosses(pts[i - 1], pts[i], r), `${e.id} through ${id}`).toBe(false)
    }
  })

  it('sets each arrowhead’s tip on the box’s edge, the head outside every chip', () => {
    for (const e of EDGES.filter((x) => x.head === 'end')) {
      const pts = layout.routes[e.id]
      const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      expect(len, `${e.id}: room for its head`).toBeGreaterThanOrEqual(layout.head.len + 4)
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
      const back: Pt = [b[0] - u[0] * layout.head.len, b[1] - u[1] * layout.head.len]
      const corners: Pt[] = [
        [back[0] - u[1] * layout.head.half, back[1] + u[0] * layout.head.half],
        [back[0] + u[1] * layout.head.half, back[1] - u[0] * layout.head.half],
      ]
      for (const [id, r] of chipRects(layout)) for (const c of corners) expect(inside(c, r), `${e.id} head in ${id}`).toBe(false)
    }
  })

  it('overlaps no two chips, and keeps every chip inside the drawing', () => {
    const all = chipRects(layout)
    for (const [id, r] of all) {
      expect(r.x, id).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w, id).toBeLessThanOrEqual(layout.w)
      expect(r.y + r.h, id).toBeLessThanOrEqual(layout.h)
    }
    for (let i = 0; i < all.length; i++)
      for (let k = i + 1; k < all.length; k++) {
        const [p, q] = [all[i][1], all[k][1]]
        const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y
        expect(apart, `${all[i][0]} and ${all[k][0]}`).toBe(true)
      }
  })

  it('holds each group’s members inside its panels', () => {
    for (const g of GROUPS)
      for (const m of g.members) {
        const n = layout.nodes[m]
        expect(
          layout.groups[g.id].some((p) => n.x >= p.x && n.y >= p.y && n.x + n.w <= p.x + p.w && n.y + n.h <= p.y + p.h),
          `${m} in ${g.id}`,
        ).toBe(true)
      }
  })
})

/** The diagram's room inside the section's frame on a screen this wide: the page's column (--max 1320 px, its
 *  --gutter clamp(16px, 4vw, 56px) each side), less the frame's 1 px edge and its --frame-pad clamp(14px, 2.4vw, 36px)
 *  each side (styles/tokens.css). */
function frameInner(screen: number): number {
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
  const gutter = clamp(screen * 0.04, 16, 56)
  const column = Math.min(screen, 1320) - 2 * gutter
  return column - 2 - 2 * clamp(screen * 0.024, 14, 36)
}

describe('the frame', () => {
  const sizes = (layout: Layout, px: number) => {
    // the viewBox is the layout with 4 units round it (SystemFlow.tsx)
    const scale = px / (layout.w + 8)
    return [layout.font, layout.chevronFont, layout.titleFont].map((f) => f * scale)
  }

  it('holds the phone layout on a 390 px phone with its text at 11 px or more', () => {
    for (const s of sizes(TALL, frameInner(390))) expect(s).toBeGreaterThanOrEqual(11)
  })

  it('holds the whole wide layout, scaled to its width, its text 10 px or more from a 1280 px screen up', () => {
    for (const screen of [1280, 1440, 1920]) for (const s of sizes(WIDE, frameInner(screen))) expect(s, `${screen}`).toBeGreaterThanOrEqual(10)
    // the column stops growing at 1320 px: the diagram is no larger on a wider screen
    expect(frameInner(1920)).toBeCloseTo(frameInner(1500))
  })
})

describe('the words', () => {
  it('never uses a word the site does not use', () => {
    const texts = [
      ...NODES.flatMap((n) => [n.text, n.tall ?? '']),
      ...GROUPS.map((g) => g.title),
      ...CHEVRONS.map((c) => c.text),
    ]
    const page = readFileSync(new URL('../src/sections/SystemFlow.tsx', import.meta.url), 'utf8')
    // the section's own copy: the strings in its JSX (comments and code names aside)
    const copy = [...page.matchAll(/>\s*([^<>{}]+?)\s*</g)].map((m) => m[1])
    for (const t of [...texts, ...copy]) for (const b of BANNED) expect(b.test(t), `${b} in "${t}"`).toBe(false)
  })
})
