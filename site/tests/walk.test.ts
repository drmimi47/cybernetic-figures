/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ORDER, rulerSegments } from '../src/pages/order'
import { PLUGINS, PLUGINS_TITLE } from '../src/sections/pluginsCopy'
import { WALK_COPY } from '../src/sections/walkCopy'
import { CHAPTERS } from '../src/story/script'
import { leadRemark, type WalkData } from '../src/walk/data'
import * as THREE from 'three'
import { Crowd, CROWD_DETAIL } from '../src/three/crowd'
import { Gumball } from '../src/walk/gumball'
import { VIEW } from '../src/perceive/perceptants'
import {
  bareFigure,
  blankOverlay,
  EYE_SHARE,
  eyeRect,
  figureHeading,
  ghostAt,
  gumScreen,
  LOOK,
  LOOK_PITCH,
  LOOK_YAW,
  mod,
  overlayAt,
  poseFigure,
  Route,
  stillAt,
  Walker,
  WALK_POSE,
  type FigureState,
} from '../src/walk/motion'

/** The walk-through section (sections/WalkThrough.tsx, walk/): its routes and numbers are v1's (export_walk.py), every
 *  print lies under its foot while that foot stands flat, the loop wraps without a jump, Rhino's Gumball and the look
 *  round from the eyes, the figure without its cane, its place in the page's order, its words, and the Plugins row it
 *  does not join. */

const data = JSON.parse(readFileSync(new URL('../public/data/walk.json', import.meta.url), 'utf8')) as WalkData
const walker = new Walker(data)
const { tl } = walker

const state = (): FigureState => ({ x: 0, z: 0, heading: 0, spec: {}, walking: false, phase: 0, alpha: 1 })
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
/** a share as v1's phrases round it: a whole percentage, half up */
const pct = (v: number) => `${Math.floor(v * 100 + 0.5)}%`

describe('the walk: every print under its foot', () => {
  it('lays a print for each step it walks wholly in its stride, and two where it stands at each stop', () => {
    expect(walker.prints.length).toBeGreaterThan(12)
    data.stops.forEach((_, k) => {
      const mine = walker.prints.filter((p) => p.k === k)
      expect(mine.filter((p) => !p.flat)).toHaveLength(2)
      // the walking steps alternate feet
      const steps = mine.filter((p) => p.flat)
      expect(steps.length).toBeGreaterThan(1)
      steps.forEach((p, i) => i > 0 && expect(p.side).not.toBe(steps[i - 1].side))
    })
  })

  it('puts each foot on its print all the while it stands flat (within 1 cm)', () => {
    const out = { x: 0, z: 0, yaw: 0 }
    const f = state()
    let worst = 0
    for (const p of walker.prints) {
      if (!p.flat) continue
      for (let i = 0; i <= 8; i++) {
        const t = p.flat[0] + ((p.flat[1] - p.flat[0]) * i) / 8
        walker.at(t, f)
        expect(f.walking).toBe(true)
        walker.place(f.x, f.z, f.heading, f.spec)
        walker.sole(p.side, out)
        worst = Math.max(worst, Math.hypot(out.x - p.x, out.z - p.z))
      }
    }
    expect(worst).toBeLessThan(0.01)
  })

  it("puts its standing feet on the stop's two prints once it has turned as it was sent", () => {
    const out = { x: 0, z: 0, yaw: 0 }
    const f = state()
    tl.sends.forEach((s, k) => {
      walker.at((s.arriveAt + ghostAt(tl, k)) / 2, f)
      walker.place(f.x, f.z, f.heading, f.spec)
      for (const p of walker.prints.filter((q) => q.k === k && !q.flat)) {
        walker.sole(p.side, out)
        expect(Math.hypot(out.x - p.x, out.z - p.z)).toBeLessThan(0.01)
      }
    })
  })

  it('draws each print in before its foot lands on it, and lands on them in order', () => {
    for (const p of walker.prints) expect(p.showAt).toBeLessThan(p.landAt)
    data.stops.forEach((_, k) => {
      const lands = walker.prints.filter((p) => p.k === k).map((p) => p.landAt)
      expect([...lands].sort((a, b) => a - b)).toEqual(lands)
    })
  })
})

describe("the walk: routes and numbers are v1's", () => {
  it("walks v1's route to each stop, each from where the last one stopped", () => {
    let from = [data.start.x, data.start.y]
    data.stops.forEach((s, k) => {
      const line = s.route.line
      expect(line[0][0]).toBeCloseTo(from[0], 2)
      expect(line[0][1]).toBeCloseTo(from[1], 2)
      expect(line[line.length - 1][0]).toBeCloseTo(s.x, 2)
      expect(line[line.length - 1][1]).toBeCloseTo(s.y, 2)
      expect(new Route(line).length).toBeCloseTo(s.route.length, 1)
      expect(walker.legs[k].len).toBeCloseTo(s.route.length, 1)
      from = [s.x, s.y]
    })
  })

  it('stops where the designer sent it, turned the way the gumball was turned', () => {
    const f = state()
    tl.sends.forEach((s, k) => {
      walker.at(s.arriveAt + 0.01, f)
      expect(f.x).toBeCloseTo(data.stops[k].x, 6)
      expect(f.z).toBeCloseTo(-data.stops[k].y, 6)
      expect(mod(f.heading - figureHeading(data.stops[k].h) + Math.PI, 2 * Math.PI) - Math.PI).toBeCloseTo(0, 6)
    })
  })

  it("tags each stop with the number of v1's reading, and shows v1's own phrase for it", () => {
    for (const s of data.stops) {
      const r = s.readings.find((x) => x.measure === s.lead)!
      expect(r).toBeTruthy()
      const n = s.lead === 'floor_seen' ? pct(Number(r.detail.room_share)) : pct(r.value)
      expect(s.tag).toContain(n)
      expect(leadRemark(s)).toContain(n)
      expect(s.room).toBe('Central waiting')
    }
    // the eyes are the Perceive window's for this body (export_perceptants.py EYES)
    for (const s of data.stops) expect(s.eye_height).toBeCloseTo(1.477, 2)
    expect(data.body).toMatchObject({ type: 'elderly', pose: 'cane' })
  })
})

describe('the walk: the loop', () => {
  const o = blankOverlay(data.stops.length)
  const f = state()

  it('wraps without a jump: the curtain covers the end and the start, and the figure is where it starts on both sides', () => {
    expect(overlayAt(data, tl, tl.period - 1e-4, o).curtain).toBeGreaterThan(0.999)
    expect(overlayAt(data, tl, 0, o).curtain).toBeGreaterThan(0.999)
    expect(overlayAt(data, tl, tl.period, o).curtain).toBeGreaterThan(0.999)
    walker.at(0, f)
    const a = { x: f.x, z: f.z, h: f.heading }
    walker.at(tl.period, f)
    expect([f.x, f.z, f.heading]).toEqual([a.x, a.z, a.h])
    expect(a.x).toBeCloseTo(data.start.x, 6)
    expect(a.z).toBeCloseTo(-data.start.y, 6)
  })

  it('moves the figure smoothly through the loop (no step between frames larger than a fast walk allows)', () => {
    let last: { x: number; z: number } | null = null
    for (let t = 0; t < tl.period; t += 1 / 60) {
      walker.at(t, f)
      if (last) expect(Math.hypot(f.x - last.x, f.z - last.z)).toBeLessThan(2.5 / 60)
      last = { x: f.x, z: f.z }
    }
  })

  it('holds its end still for less motion: three ghosts, every print landed, three tags, no curtain, the figure gone', () => {
    const t = stillAt(tl)
    overlayAt(data, tl, t, o)
    expect(o.ghosts).toEqual([true, true, true])
    expect(o.tags.every((v) => v > 0.999)).toBe(true)
    expect(o.curtain).toBe(0)
    expect(o.eye.open).toBe(0)
    for (const p of walker.prints) expect(p.landAt).toBeLessThan(t)
    expect(walker.at(t, f).alpha).toBe(0)
  })

  it('opens the view from its eyes at the first stop only, once the figure is there', () => {
    expect(tl.insetAt).toBeGreaterThan(tl.sends[0].arriveAt)
    expect(tl.insetEnd).toBeLessThan(tl.sends[1].gumAt)
    expect(tl.insetAt).toBeLessThan(tl.lookAt)
    expect(tl.lookEnd).toBeLessThan(tl.insetEnd)
    for (let t = 0; t < tl.period; t += 1 / 30) {
      const open = overlayAt(data, tl, t, o).eye.open
      if (t < tl.insetAt || t > tl.insetEnd) expect(open).toBe(0)
    }
  })

  it('stays under about 34 s a pass', () => {
    expect(tl.period).toBeLessThan(34)
  })

  it('leaves each ghost where its stop is, after the figure has turned to the ring there', () => {
    tl.sends.forEach((s, k) => expect(ghostAt(tl, k)).toBeGreaterThan(s.arriveAt))
  })
})

describe("the walk: Rhino's Gumball", () => {
  const o = blankOverlay(data.stops.length)

  it("has three arrows, three rotation arcs, three scale boxes, the floor's planar square and a middle, and no target ring", () => {
    const g = new Gumball()
    const names = g.names()
    for (const a of ['x', 'y', 'z']) {
      expect(names).toContain(`arrow-${a}`)
      expect(names).toContain(`arc-${a}`)
      expect(names).toContain(`box-${a}`)
    }
    // only the square the loop takes (the floor's), so nothing crowds the middle
    expect(names.filter((n) => n.startsWith('square-'))).toEqual(['square-xy'])
    expect(names).toContain('ball')
    expect(names.filter((n) => n.startsWith('arrow-'))).toHaveLength(3)
    expect(names.filter((n) => n.startsWith('arc-'))).toHaveLength(3)
    expect(names.some((n) => /ring|target|tick|dot/.test(n))).toBe(false)
    // drawn over the figure, as Rhino draws it over the object
    g.group.traverse((m) => {
      if (m instanceof THREE.Mesh) expect((m.material as THREE.Material).depthTest).toBe(false)
    })
    g.dispose()
    // and nothing of the old target ring is left in the section
    const words = [src('../src/sections/WalkThrough.tsx'), src('../src/sections/walk.css'), src('../src/walk/scene.ts'), src('../src/walk/motion.ts')].join('\n')
    expect(words).not.toMatch(/walk__ring|RING_R|ringDot|--walk-ring/)
    expect(src('../src/styles/tokens.css')).not.toMatch(/--walk-ring/)
  })

  it('drags it to each stop and turns it to the way the figure is to face there, lighting the handle it takes', () => {
    tl.sends.forEach((s, k) => {
      const stop = data.stops[k]
      const from = k === 0 ? data.start : data.stops[k - 1]
      // the first send by its x and y arrows, the next by the floor's square; each ends on the Z arc
      expect(s.grabs.map((g) => g.handle)).toEqual(k === 0 ? ['x', 'y', 'z'] : ['xy', 'z'])
      overlayAt(data, tl, s.releaseAt, o)
      expect(o.gum.x).toBeCloseTo(stop.x, 6)
      expect(o.gum.y).toBeCloseTo(stop.y, 6)
      expect(mod(from.h + o.gum.rot - stop.h + Math.PI, 2 * Math.PI) - Math.PI).toBeCloseTo(0, 6)
      expect(Math.abs(o.gum.rot)).toBeLessThanOrEqual(Math.PI + 1e-9)
      // the preview faces the same way, and the figure turns to it
      expect(o.preview.h).toBeCloseTo(from.h + o.gum.rot, 9)
      for (const g of s.grabs) {
        overlayAt(data, tl, (g.at + g.end) / 2, o)
        expect(o.gum.hot).toBe(g.handle)
        expect(o.gum.lit).toBeGreaterThan(0.99)
        expect(o.cursor.down).toBeGreaterThan(0.99)
      }
      // let go: the gumball goes, and nothing is lit
      overlayAt(data, tl, s.printsEnd, o)
      expect(o.gum.a).toBe(0)
      expect(o.gum.hot).toBeNull()
    })
  })

  it('moves it along the arrow it drags, and lands exactly on the stop once the last move is let go', () => {
    tl.sends.forEach((s, k) => {
      const stop = data.stops[k]
      const from = k === 0 ? data.start : data.stops[k - 1]
      const moves = s.grabs.filter((g) => g.handle !== 'z')
      let at = { x: from.x, y: from.y }
      for (const g of moves) {
        overlayAt(data, tl, g.end, o)
        const d = { x: o.gum.x - at.x, y: o.gum.y - at.y }
        const X = { x: Math.cos(o.gum.yaw), y: Math.sin(o.gum.yaw) }
        const Y = { x: -X.y, y: X.x }
        const onX = d.x * X.x + d.y * X.y
        const onY = d.x * Y.x + d.y * Y.y
        const way = Math.hypot(stop.x - from.x, stop.y - from.y)
        // an arrow's drag runs along its own axis only (forward or back), and the x arrow carries it most of the way
        if (g.handle === 'x') {
          expect(onY).toBeCloseTo(0, 9)
          expect(Math.abs(onX) / way).toBeGreaterThan(0.7)
        }
        if (g.handle === 'y') expect(onX).toBeCloseTo(0, 9)
        at = { x: o.gum.x, y: o.gum.y }
      }
      // exactly the stop, and it stays there through the turn
      overlayAt(data, tl, moves[moves.length - 1].end, o)
      expect([o.gum.x, o.gum.y]).toEqual([stop.x, stop.y])
      overlayAt(data, tl, s.releaseAt, o)
      expect([o.gum.x, o.gum.y]).toEqual([stop.x, stop.y])
      expect(o.preview.h).toBeCloseTo(from.h + o.gum.rot, 9)
    })
  })

  it("is turned for each send so its three arrows lie at least 80° apart on the drawing's screen, and no two nearly opposite", () => {
    // the camera as walk/scene.ts sets it, from the Perceive window's VIEW
    const cam = new THREE.OrthographicCamera(-10, 10, 6, -6, 1, 300)
    const az = (VIEW.az * Math.PI) / 180
    const el = (VIEW.el * Math.PI) / 180
    cam.position.set(80 * Math.cos(el) * Math.sin(az), 80 * Math.sin(el), 80 * Math.cos(el) * Math.cos(az))
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    const screen = (v: THREE.Vector3) => {
      const a = new THREE.Vector3().project(cam)
      const b = v.clone().project(cam)
      // the screen's px are square: the camera's half width and height scale its x and y
      return Math.atan2((b.y - a.y) * 6, (b.x - a.x) * 10)
    }
    const gap = (a: number, b: number) => Math.abs(mod(a - b + Math.PI, 2 * Math.PI) - Math.PI)
    tl.sends.forEach((s) => {
      overlayAt(data, tl, s.grabs[0].at, o)
      const yaw = o.gum.yaw
      // the gumball's X, Y and Z in the world (plan (x, y) is world (x, -z))
      const dirs = [
        new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)),
        new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)),
        new THREE.Vector3(0, 1, 0),
      ].map(screen)
      expect(dirs[2]).toBeCloseTo(Math.PI / 2, 9)
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++) {
          const deg = (gap(dirs[i], dirs[j]) * 180) / Math.PI
          expect(deg).toBeGreaterThanOrEqual(80)
          // nor so nearly opposite that the rotation arc between them is seen edge-on, over their shafts
          expect(deg).toBeLessThanOrEqual(140)
        }
      // and motion.ts's own reckoning agrees with the camera's
      const own = gumScreen(yaw, VIEW, [0, 0, 0])
      for (let i = 0; i < 3; i++) expect(gap(own[i], dirs[i])).toBeLessThan(1e-6)
      // the same way all through the send: the arrows stay put while the Z arc is turned
      overlayAt(data, tl, s.releaseAt, o)
      expect(o.gum.yaw).toBe(yaw)
    })
  })
})

describe('the walk: no cane in this section', () => {
  it('stands in the plain pose, and its crowd draws no cane standing or walking', () => {
    expect(WALK_POSE).not.toBe('cane')
    const crowd = new Crowd(1, { detail: CROWD_DETAIL })
    const fig = bareFigure(crowd.add(data.body.type))
    expect(data.body.type).toBe('elderly')
    expect(fig.poseName).toBe(WALK_POSE)
    // the props (the wheelchair's and the cane's meshes) are the crowd's unnamed instanced meshes
    const props = crowd.group.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && !c.name)
    expect(props.length).toBeGreaterThan(0)
    const m = new THREE.Matrix4()
    const f = state()
    const s = tl.sends[0]
    for (const t of [0.1, (s.walkAt + s.walkEnd) / 2, s.arriveAt + 0.2]) {
      walker.at(t, f)
      poseFigure(fig, f)
      crowd.sync(true)
      for (const p of props) {
        p.getMatrixAt(0, m)
        expect(m.determinant()).toBe(0)
      }
    }
    crowd.dispose()
  })
})

describe('the walk: the view from the eyes', () => {
  const o = blankOverlay(data.stops.length)

  it('opens nearly the window, in its middle, in a wide window and a phone-wide one', () => {
    const out = { x: 0, y: 0, w: 0, h: 0 }
    for (const [w, h] of [
      [1180, 664],
      [358, 358],
    ]) {
      eyeRect(w, h, 1, { x: 40, y: 300 }, out)
      expect(out.w / w).toBeGreaterThanOrEqual(0.85)
      expect(out.h / h).toBeGreaterThanOrEqual(0.85)
      expect(out.w).toBeLessThanOrEqual(w)
      expect(out.h).toBeLessThanOrEqual(h)
      expect(out.x + out.w / 2).toBeCloseTo(w / 2, 6)
      expect(out.y + out.h / 2).toBeCloseTo(h / 2, 6)
      // and grows from the figure
      eyeRect(w, h, 0, { x: 40, y: 300 }, out)
      expect(out.x + out.w / 2).toBeCloseTo(40, 6)
      expect(out.y + out.h / 2).toBeCloseTo(300, 6)
      expect(out.w).toBeLessThan(w * 0.1)
    }
    expect(EYE_SHARE).toBeGreaterThanOrEqual(0.85)
    // open all through the look round
    for (let t = tl.lookAt; t <= tl.lookEnd; t += 0.05) expect(overlayAt(data, tl, t, o).eye.open).toBe(1)
  })

  it('is looked round left, right, up and down within its limits, and comes back to straight ahead', () => {
    expect(LOOK.at(-1)!.slice(1)).toEqual([0, 0])
    let yawMax = 0
    let yawMin = 0
    let pitchMax = 0
    let pitchMin = 0
    for (let t = tl.insetAt; t <= tl.insetEnd; t += 1 / 120) {
      const e = overlayAt(data, tl, t, o).eye
      expect(Math.abs(e.yaw)).toBeLessThanOrEqual(LOOK_YAW + 1e-9)
      expect(Math.abs(e.pitch)).toBeLessThanOrEqual(LOOK_PITCH + 1e-9)
      yawMax = Math.max(yawMax, e.yaw)
      yawMin = Math.min(yawMin, e.yaw)
      pitchMax = Math.max(pitchMax, e.pitch)
      pitchMin = Math.min(pitchMin, e.pitch)
      // the cursor is over the view all the while it is open
      if (e.open > 0) expect(o.cursor.eye).toBe(true)
    }
    expect([yawMax, yawMin, pitchMax, pitchMin].map((v) => Math.round(v))).toEqual([35, -35, 20, -20])
    expect(LOOK_YAW).toBeLessThanOrEqual(35)
    expect(LOOK_PITCH).toBeLessThanOrEqual(20)
    for (const t of [tl.insetAt, tl.lookAt, tl.lookEnd, tl.insetEnd]) {
      const e = overlayAt(data, tl, t, o).eye
      expect(e.yaw).toBeCloseTo(0, 9)
      expect(e.pitch).toBeCloseTo(0, 9)
    }
    // the hints light the way it turns: left first, then right, up, down
    const lit = (t: number) => overlayAt(data, tl, t, o).eye.hint.indexOf(1)
    let at = tl.lookAt
    const order: number[] = []
    for (const [dur] of LOOK) {
      order.push(lit(at + dur / 2))
      at += dur
    }
    expect(order).toEqual([0, 1, 0, 2, 3, 2])
  })
})

describe('the walk: its place and its words', () => {
  // where it stands is ORDER's alone (pages/order.ts; tests/order.test.ts moves it about): here only that it is on the
  // page, on the paper, and numbered by the ruler from its place, whatever that is (until 2026-12-06 this held it
  // right after Render and before the Showcase, numbered 16)
  it('stands on the page, on the paper, numbered by the ruler from its place in the order', () => {
    const sec = ORDER.find((s) => s.key === 'walk')!
    expect(sec).toBeDefined()
    expect(sec.theme).toBe('paper')
    expect(sec.marks).toEqual([{ id: 'walk', label: 'Walk-through' }])
    const segs = rulerSegments(ORDER, CHAPTERS)
    const seg = segs.find((s) => 'id' in s && s.id === 'walk')!
    expect(seg.label).toBe('Walk-through')
    expect(new Set(segs.map((s) => s.n)).size).toBe(segs.length)
    const tsx = src('../src/sections/WalkThrough.tsx')
    expect(tsx).toContain("{...anchorOf('walk')}")
    expect(tsx).not.toContain('data-theme')
  })

  it('leaves the Plugins row at six, its words as they were', () => {
    // (re-ordered with the cards' three sizes on the night of 2026-12-07, its words unchanged; Perceive's line the
    // author's since 2026-12-08, "What each figure sees, measured. Ask a question, get a number, try a revision." until then)
    expect(PLUGINS.map((p) => p.id)).toEqual(['perceive', 'compose', 'populate', 'pose', 'animate', 'render'])
    expect(PLUGINS.map((p) => p.more.line)).toEqual([
      'It measures what someone could see.',
      'Figures in any picture, behind what stands in front of them.',
      'Figures for your project, from a brief in plain words.',
      'Posed by what is around them, or by hand.',
      'A day in the space, played out.',
      'Each figure drawn as a real person, dressed as you describe.',
    ])
    expect(PLUGINS_TITLE.head).toBe('Expect more from your entourage.')
  })

  // the plugins' labels over the window (Pose · the drag, Animate · the walk, Perceive · what it sees) and the three
  // numbered lines under it were taken out on 2026-12-07, the author's ask: unnecessary text on the page
  it('carries no plugin labels and no lines under its window', () => {
    // (the author's band after the window, a day in the space, 2026-12-08, and the soft line were taken out on
    // 2026-12-09 with the author's new head)
    expect(Object.keys(WALK_COPY).sort()).toEqual(['eye', 'label', 'lead', 'title'])
    expect(WALK_COPY.title).toBe('Rapidly simulate inhabitants.')
    expect(WALK_COPY.lead).toBe('Identify oversights. Test sightlines. Feel the space.')
    const tsx = src('../src/sections/WalkThrough.tsx')
    expect(tsx).not.toMatch(/walk__uses|walk__lines|walk__day|WALK_COPY\.(uses|lines|soft|day)/)
    const css = src('../src/sections/walk.css')
    expect(css).not.toMatch(/\.walk__uses|\.walk__lines|\.walk__line-n|\.walk__day/)
    expect(src('../src/styles/tokens.css')).not.toMatch(/--walk-uses|--walk-line:|--walk-day-gap/)
  })

  it('says nothing the page may not say', () => {
    const words = [
      ...Object.values(WALK_COPY),
      ...data.stops.flatMap((s) => [s.tag, leadRemark(s), s.place]),
    ].join('\n')
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimat/i,
      /exact match/i,
      /centred/i,
      /in the project['’]s style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /\b(built|tested|proposed)\b/i,
      /coming soon|in development|soon\b|beta\b/i,
      /\b(safe|unsafe) route/i,
      /egress|evacuat/i,
      /simulates how people use/i,
      /predict/i,
      // (pace as a word: "a day in the space" says nothing of how fast, 2026-12-08)
      /m\/s|km\/h|\bpace\b|speed/i,
    ])
      expect(words).not.toMatch(w)
  })

  it('reads the colours the drawing reads from plain hex tokens', () => {
    const css = src('../src/styles/tokens.css')
    for (const t of ['print', 'gumball-x', 'gumball-y', 'gumball-z', 'gumball-active', 'gumball-centre', 'gumball-edge', 'gumball-line', 'gumball-halo', 'eye-wall', 'eye-floor', 'eye-furniture', 'eye-sky', 'eye-scrim'])
      expect(css).toMatch(new RegExp(`--walk-${t}:\\s*#[0-9a-f]{6};`, 'i'))
  })

  it('draws its prints as a fill only, no outline', () => {
    const scene = src('../src/walk/scene.ts')
    expect(scene).not.toMatch(/PRINT_EDGE|outline|aKind|uInk/)
  })

  it('syncs the pixel ratio before every resize of its drawing (zoom.ts)', () => {
    const scene = src('../src/walk/scene.ts')
    const at = scene.indexOf('renderer.setSize(')
    expect(at).toBeGreaterThan(-1)
    expect(scene.lastIndexOf('syncPixelRatio(', at)).toBeGreaterThan(-1)
  })
})
