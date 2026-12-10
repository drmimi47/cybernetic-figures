/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GROUND, LABEL_AT, LAYERS, MASKS } from '../src/compose/masks'
import {
  ARRIVE_AT,
  COMPOSE_HOLD,
  COMPOSE_S,
  Composer,
  GHOST_TIMES,
  GONE_AT,
  LEAVE_AT,
  REST_AT,
  SIT_AT,
  STILL_T,
  UP_AT,
  WAY_IN,
  WAY_IN_G,
  WAY_OUT,
  WAY_OUT_G,
  ghostsAt,
  mixSpec,
  outlineAt,
  type ComposeFigure,
} from '../src/compose/motion'
import { EYE, HORIZON, PICTURE, groundAt, pxPerMetre, rowOf, toPicture } from '../src/compose/picture'
import { RENDER_HOLD } from '../src/render/wipe'
import { POSE_HOLD } from '../src/pose/moves'
import { PLUGINS, PLUGINS_TITLE } from '../src/sections/pluginsCopy'
import { BODIES } from '../src/three/body'
import { outOfLimits, type PoseSpec } from '../src/three/poses'
import { Rig } from '../src/three/rig'

/** The Compose window (src/compose/): the photo, its camera matched by hand, the masks traced by hand, and one
 *  mannequin's loop, motion blended between key poses, that wraps on the bare picture. And the row of plugins it joins
 *  (sections/pluginsCopy.ts). */

const rig = new Rig(BODIES.adult)
const composer = new Composer(rig)

/** every angle of a spec, by name, as numbers (a limb's left-out angles as 0) */
function angles(s: PoseSpec): Record<string, number> {
  const out: Record<string, number> = { bob: s.bob ?? 0 }
  for (const k of ['pelvis', 'spine', 'neck', 'head'] as const) (s[k] ?? [0, 0, 0]).forEach((v, i) => (out[`${k}.${i}`] = v))
  for (const k of ['armL', 'armR', 'legL', 'legR'] as const) {
    for (const n of ['flex', 'abd', 'twist', 'bend', 'end'] as const) out[`${k}.${n}`] = s[k]?.[n] ?? 0
  }
  return out
}

/** the figure's box in the picture (px): its root's ground point, its width and its height there */
function box(f: ComposeFigure) {
  const at = toPicture(f.x, 0, f.z)!
  const ppm = pxPerMetre(at[1])
  return { left: at[0] - 0.4 * ppm, right: at[0] + 0.4 * ppm, top: at[1] - 1.85 * ppm, bottom: at[1] + 0.1 * ppm }
}
const outside = (b: ReturnType<typeof box>) => b.left > PICTURE.w || b.right < 0 || b.top > PICTURE.h || b.bottom < 0

describe('the camera matched to the photo', () => {
  it('stands level on the horizon: a ground point and its picture point go back and forth', () => {
    for (const [px, py] of [
      [100, 700],
      [409.5, 900],
      [800, 560],
    ]) {
      const g = groundAt(px, py)
      const back = toPicture(g.x, 0, g.z)!
      expect(back[0]).toBeCloseTo(px, 6)
      expect(back[1]).toBeCloseTo(py, 6)
      expect(rowOf(g)).toBeCloseTo(py, 6)
    }
    // a point at the eye's height is on the horizon wherever it is
    expect(toPicture(3, EYE, -40)![1]).toBeCloseTo(HORIZON, 6)
    expect(toPicture(0, 0, 1)).toBeNull()
  })

  it('sizes the column bases alike at the colonnade and the broken column, as the horizon says', () => {
    // the plinths and mouldings: 28 px high at row 668, 55 px at row 815, both about 0.6 m
    const near = 55 / pxPerMetre(815)
    const far = 28 / pxPerMetre(668)
    expect(near).toBeGreaterThan(0.55)
    expect(near).toBeLessThan(0.7)
    expect(Math.abs(near - far)).toBeLessThan(0.05)
  })
})

describe('the masks traced by hand', () => {
  it('lie inside the picture, below the sky line their columns rise to, each standing on the ground below the horizon', () => {
    expect(new Set(MASKS.map((m) => m.id)).size).toBe(MASKS.length)
    for (const m of [...MASKS, { id: 'ground', layer: 'far', depth: PICTURE.h, poly: GROUND }]) {
      expect(m.poly.length, m.id).toBeGreaterThanOrEqual(3)
      for (const [x, y] of m.poly) {
        expect(x, m.id).toBeGreaterThanOrEqual(0)
        expect(x, m.id).toBeLessThanOrEqual(PICTURE.w)
        expect(y, m.id).toBeGreaterThanOrEqual(0)
        expect(y, m.id).toBeLessThanOrEqual(PICTURE.h)
      }
      expect(m.depth, m.id).toBeGreaterThan(HORIZON)
      expect(m.depth, m.id).toBeLessThanOrEqual(PICTURE.h)
    }
  })

  it('put every mask in a layer, the far ones farther than the middle ones, the middle farther than the near', () => {
    const deepest = (l: string) => Math.max(...MASKS.filter((m) => m.layer === l).map((m) => m.depth))
    const nearest = (l: string) => Math.min(...MASKS.filter((m) => m.layer === l).map((m) => m.depth))
    for (const l of LAYERS) expect(MASKS.some((m) => m.layer === l)).toBe(true)
    expect(deepest('far')).toBeLessThan(nearest('middle'))
    expect(deepest('middle')).toBeLessThan(nearest('near'))
    for (const l of LAYERS) {
      const [x, y] = LABEL_AT[l]
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(PICTURE.w)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(PICTURE.h)
    }
  })

  it('wind each polygon one way, without a zero area', () => {
    for (const m of MASKS) {
      let a = 0
      m.poly.forEach(([x, y], i) => {
        const [x2, y2] = m.poly[(i + 1) % m.poly.length]
        a += x * y2 - x2 * y
      })
      expect(Math.abs(a) / 2, m.id).toBeGreaterThan(200)
    }
  })
})

describe('the loop', () => {
  it('walks its ways on the ground below the horizon, off the picture at both ends', () => {
    for (const [, y] of [...WAY_IN, ...WAY_OUT]) expect(y).toBeGreaterThan(HORIZON)
    expect(WAY_IN.at(-1)).toEqual(WAY_OUT[0])
    expect(WAY_IN[0][0]).toBeGreaterThan(PICTURE.w)
    expect(WAY_OUT.at(-1)![0]).toBeGreaterThan(PICTURE.w)
    expect(WAY_IN_G.length).toBeGreaterThan(10)
    expect(WAY_OUT_G.length).toBeGreaterThan(4)
  })

  it('runs its parts in order, and plays one pass in the time the row gives the tab, near the other windows', () => {
    const order = [0, ARRIVE_AT, SIT_AT, REST_AT, UP_AT, LEAVE_AT, GONE_AT, COMPOSE_S]
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1])
    expect(COMPOSE_HOLD).toBe(COMPOSE_S)
    expect(COMPOSE_S).toBeGreaterThan(Math.min(POSE_HOLD, RENDER_HOLD))
    expect(COMPOSE_S).toBeLessThan(30)
  })

  it('wraps seamlessly: the first frame and the last are the bare picture, the figure off it, the ghosts and lines gone', () => {
    for (const t of [0, 0.05, COMPOSE_S - 0.05, COMPOSE_S - 1e-6]) {
      expect(outside(box(composer.at(t))), `t ${t}`).toBe(true)
      expect(ghostsAt(t), `t ${t}`).toBeLessThan(1e-3)
      expect(outlineAt(0, t).drawn, `t ${t}`).toBeLessThan(1e-3)
    }
    // one pass later it is where it was, posed as it was
    for (const t of [0, 3.3, SIT_AT + 0.4, REST_AT + 1]) {
      const a = composer.at(t)
      const b = composer.at(t + COMPOSE_S)
      expect(b.x).toBeCloseTo(a.x, 9)
      expect(b.z).toBeCloseTo(a.z, 9)
      expect(angles(b.spec)).toEqual(angles(a.spec))
    }
  })

  it('moves smoothly from pose to pose: no angle, step or turn jumps between two frames, through every blend', () => {
    const dt = 1 / 60
    let prev = composer.at(0.01)
    let prevA = angles(prev.spec)
    for (let t = 0.01 + dt; t < GONE_AT; t += dt) {
      const f = composer.at(t)
      const a = angles(f.spec)
      for (const k of Object.keys(a)) {
        // a knee folds fast through a step's swing (three/gait.ts), as a walker's does
        const lim = k === 'bob' ? 0.02 : /\.bend$/.test(k) ? 15 : 9
        expect(Math.abs(a[k] - prevA[k]), `${k} at ${t.toFixed(2)}`).toBeLessThan(lim)
      }
      expect(Math.hypot(f.x - prev.x, f.z - prev.z), `step at ${t.toFixed(2)}`).toBeLessThan(0.05)
      let dh = Math.abs(f.heading - prev.heading) % (Math.PI * 2)
      dh = Math.min(dh, Math.PI * 2 - dh)
      expect(dh, `turn at ${t.toFixed(2)}`).toBeLessThan(0.12)
      prev = f
      prevA = a
    }
  })

  it('keeps every pose within the rig’s joint limits (but the walk’s toe-off, the site’s gait’s own)', () => {
    for (let t = 0; t < COMPOSE_S; t += 0.1) {
      const over = outOfLimits(composer.at(t).spec, 0.5)
      const walking = t < ARRIVE_AT + 0.5 || t > LEAVE_AT - 0.5
      expect(walking ? over.filter((o) => !/^leg[LR]\.end /.test(o)) : over, `t ${t.toFixed(1)}`).toEqual([])
    }
  })

  it('sits on the rubble in front, facing the camera, and is in the picture from walking in to walking out', () => {
    const rest = composer.at(STILL_T)
    expect(rest.heading).toBeCloseTo(0, 6)
    const at = toPicture(rest.x, 0, rest.z)!
    // over the seat stones (masks.ts 'seat'), in front of their back
    expect(at[0]).toBeGreaterThan(300)
    expect(at[0]).toBeLessThan(370)
    expect(at[1]).toBeGreaterThan(MASKS.find((m) => m.id === 'seat')!.depth)
    expect(at[1]).toBeLessThan(918)
    expect(outside(box(composer.at(ARRIVE_AT)))).toBe(false)
    expect(outside(box(composer.at(LEAVE_AT + 1)))).toBe(false)
  })

  it('passes behind the broken column, hidden by it, and in front of the colonnade by the sea', () => {
    const column = MASKS.find((m) => m.id === 'column')!
    const xs = column.poly.map(([x]) => x)
    let hidden = false
    let before = false
    for (let t = 0; t < ARRIVE_AT; t += 0.05) {
      const f = composer.at(t)
      const b = box(f)
      // its whole width behind the shaft (220..296), its row above the column's foot
      if (b.left > 222 && b.right < 296 && rowOf(f) < column.depth) hidden = true
      for (const m of MASKS.filter((k) => k.layer === 'far')) if (!outside(b) && rowOf(f) <= m.depth) before = true
    }
    expect(hidden).toBe(true)
    expect(before).toBe(false)
    expect(Math.min(...xs)).toBeLessThan(222)
  })

  it('takes the chronophotograph’s frames from its own loop, the ghosts up while it walks, the picture read', () => {
    expect(GHOST_TIMES.length).toBeGreaterThanOrEqual(6)
    expect(GHOST_TIMES.length).toBeLessThanOrEqual(12)
    for (const t of GHOST_TIMES) {
      expect(t).toBeGreaterThan(0)
      expect(t).toBeLessThan(GONE_AT)
    }
    expect(ghostsAt(STILL_T)).toBe(1)
    expect(ghostsAt(ARRIVE_AT)).toBe(1)
    for (let i = 0; i <= MASKS.length; i++) expect(outlineAt(i, STILL_T).drawn).toBe(1)
  })

  it('blends two poses angle by angle, from the one to the other', () => {
    const a: PoseSpec = { spine: [10, 0, 0], armL: { flex: 20 } }
    const b: PoseSpec = { spine: [30, 4, 0], armL: { flex: 60, bend: 40 } }
    // an angle a spec leaves out is the rig's rest (poses.ts evalPose's own)
    expect(mixSpec(a, b, 0).armL).toEqual({ flex: 20, abd: 7, twist: 0, bend: 10, end: 4 })
    expect(mixSpec(a, b, 0).spine).toEqual([10, 0, 0])
    expect(mixSpec(a, b, 0.5).spine).toEqual([20, 2, 0])
    expect(mixSpec(a, b, 1).armL?.flex).toBe(60)
  })
})

describe('the row of plugins', () => {
  // (the order since the night of 2026-12-07, with the cards' three sizes: tests/plugins.test.ts)
  it('has six, in the order the grid shows them, Compose among them, each with a short line of its own', () => {
    expect(PLUGINS.map((p) => p.id)).toEqual(['perceive', 'compose', 'populate', 'pose', 'animate', 'render'])
    expect(new Set(PLUGINS.map((p) => p.name)).size).toBe(PLUGINS.length)
    for (const p of PLUGINS) expect(p.more.line.split(/\s+/).length, p.id).toBeLessThanOrEqual(14)
    expect(PLUGINS.find((p) => p.id === 'compose')!.more.line.split(/\s+/).length).toBeLessThanOrEqual(12)
  })

  // the author's ask (the night of 2026-12-07): "ensure that the compose plugin is more vertical dimensions so that the
  // video being shown is nice and large to see in detail. crop it better"
  it('gives Compose the one tall card, its picture covering the window edge to edge', () => {
    const c = PLUGINS.find((p) => p.id === 'compose')!
    expect(c.tile).toBe('small')
    expect(PLUGINS.filter((p) => p.tile === 'small')).toHaveLength(1)
    const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
    expect(tokens).toContain('--plugins-aspect-small: 2 / 3;')
    const css = readFileSync(new URL('../src/sections/compose.css', import.meta.url), 'utf8')
    // the window a size container, the picture its own shape and at least as wide and as tall as it
    expect(css).toMatch(/\.compose-win\s*{[^}]*container-type: size;/)
    expect(css).toMatch(/--compose-w: max\(100cqw, 100cqh \* 819 \/ 1024\);/)
    expect(css).toMatch(/\.compose-win__pic\s*{[^}]*aspect-ratio: 819 \/ 1024;/)
    // no margin round it, no print laid on the ground
    expect(css).not.toMatch(/--compose-margin|--compose-shadow|--compose-radius/)
    // the crop's share from the left and the top, each between none and all
    for (const re of [/--compose-focus-x: ([\d.]+);/, /--compose-focus-y: ([\d.]+);/]) {
      const v = Number(re.exec(tokens)![1])
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it("has the author's headline (since 2026-12-09; until then it counted the plugins)", () => {
    expect(PLUGINS_TITLE.head).toBe('Expect more from your entourage.')
  })

  it('says what the page may say', () => {
    // (the head's grey line went on 2026-12-08)
    const words = [PLUGINS_TITLE.head, ...PLUGINS.map((p) => `${p.name} ${p.more.line}`)].join(' ')
    for (const w of [/tracked/i, /detected/i, /estimat/i, /exact match/i, /centred/i, /\brain\b/i, /mediapipe/i, /yolo/i, /motionbricks/i]) {
      expect(words).not.toMatch(w)
    }
  })
})
