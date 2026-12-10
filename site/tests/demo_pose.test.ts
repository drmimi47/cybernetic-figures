/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  behavioursFor,
  counterOf,
  defaultBehaviour,
  figureAt,
  frameAt,
  FRAMES,
  framesPerSecond,
  loopSeconds,
  poseAt,
  SEATED,
  STANDING,
  stepFrame,
  type BehaviourId,
} from '../src/demo/behaviours'
import type { DemoData, V1Pose } from '../src/demo/data'
import { eyesOf } from '../src/demo/live'
import { baseSpec } from '../src/demo/poseEdit'
import { DEMO_COPY } from '../src/sections/demoCopy'
import type { BodyType } from '../src/three/body'
import { evalPose, outOfLimits, type PoseSpec } from '../src/three/poses'
import { Rig } from '../src/three/rig'
import { BODIES } from '../src/three/body'

/** The Pose panel's player (the author's ask, 2026-12-09: demo/behaviours.ts, DemoApp.tsx PosePanel): the behaviours a
 *  body is offered (a wheelchair user's a seated body's only), their loops of FRAMES frames within the rig's limits,
 *  ▶ / ⏸ / ⏮ / ⏭ / the scrub and the counter, a paused frame one step of undo and the figure's pose (its eye height
 *  follows), the orbit and the ⋮ menu. */

const SITE = resolve(__dirname, '..')
const read = (p: string) => readFileSync(resolve(SITE, p), 'utf8')
const app = read('src/demo/DemoApp.tsx')
const css = read('src/sections/demo.css')
const demo = JSON.parse(read('public/data/demo.json')) as DemoData
const fn = (from: string, to: string) => app.slice(app.search(new RegExp(`function ${from}[(<]`)), app.search(new RegExp(`function ${to}[(<]`)))
const TYPES: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']

/** the rig's joint quaternions and pelvis height for a pose, to compare two poses as the mannequin takes them */
const rigs = new Map<BodyType, Rig>()
function taken(type: BodyType, s: PoseSpec): number[] {
  let r = rigs.get(type)
  if (!r) rigs.set(type, (r = new Rig(BODIES[type])))
  const q = evalPose(s, r)
  return [...Object.values(q.q).flatMap((x) => [x.x, x.y, x.z, x.w]), q.pelvisY]
}
const near = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) < tol)

describe('the behaviours', () => {
  it('offers a standing body seven, named plainly, and a wheelchair user only what a seated body does', () => {
    expect(STANDING.map((b) => b.name)).toEqual(['Standing', 'Looking around', 'Walking', 'Talking', 'Reading', 'Reaching up', 'Crouching'])
    expect(SEATED.map((b) => b.name)).toEqual(['Seated', 'Looking around', 'Talking', 'Reading', 'Reaching up'])
    for (const t of ['child', 'teen', 'adult', 'elderly'] as const) expect(behavioursFor(t)).toBe(STANDING)
    const seated = behavioursFor('wheelchair').map((b) => b.id)
    expect(seated).toEqual(['sit', 'look', 'talk', 'read', 'reach'])
    // no walk, no crouch, no standing for a seated body
    for (const id of ['walk', 'crouch', 'stand'] as BehaviourId[]) expect(seated).not.toContain(id)
    // v1's six poses each have the behaviour they start, the brief's activity word picking it (no other reading)
    const v1: V1Pose[] = ['stand', 'walk', 'talk', 'reach', 'read', 'crouch']
    expect(v1.map((p) => defaultBehaviour('adult', p))).toEqual(['stand', 'walk', 'talk', 'reach', 'read', 'crouch'])
    for (const p of v1) expect(defaultBehaviour('wheelchair', p)).toBe('sit')
  })

  it('holds every frame of every behaviour, for every body, within the rig’s joint limits', () => {
    for (const t of TYPES)
      for (const b of behavioursFor(t))
        for (let k = 0; k < FRAMES; k++) {
          const s = frameAt(t, b.id, k)
          expect(outOfLimits(s), `${t} ${b.id} ${k}`).toEqual([])
          // seated throughout for a wheelchair user, never for anyone else
          expect(s.seat !== undefined, `${t} ${b.id} ${k}`).toBe(t === 'wheelchair')
        }
  })

  it('starts each behaviour a v1 pose gives on that pose as the plan shows it, so a figure set going starts where it stood', () => {
    for (const t of ['child', 'adult', 'elderly'] as const)
      for (const p of ['stand', 'talk', 'reach', 'read', 'crouch'] as V1Pose[]) expect(near(taken(t, frameAt(t, defaultBehaviour(t, p), 0)), taken(t, baseSpec(t, p)), 1e-9), `${t} ${p}`).toBe(true)
    expect(near(taken('wheelchair', frameAt('wheelchair', 'sit', 0)), taken('wheelchair', baseSpec('wheelchair', 'stand')), 1e-9)).toBe(true)
  })

  it('loops: the frame after the last is the first again, smoothly, and every behaviour moves', () => {
    for (const t of TYPES)
      for (const b of behavioursFor(t)) {
        const first = taken(t, poseAt(t, b.id, 0))
        // the loop's end meets its start
        expect(near(taken(t, poseAt(t, b.id, 0.99999)), first, 1e-3), `${t} ${b.id} closes`).toBe(true)
        expect(frameAt(t, b.id, FRAMES)).toEqual(frameAt(t, b.id, 0))
        // something moves in it
        let moved = 0
        for (let k = 1; k < FRAMES; k++) moved = Math.max(moved, ...taken(t, frameAt(t, b.id, k)).map((v, i) => Math.abs(v - first[i])))
        expect(moved, `${t} ${b.id} moves`).toBeGreaterThan(0.005)
      }
  })

  it('walks the gait every walker on the site walks, one cycle a loop at v1’s pace, on the spot', () => {
    const behaviours = read('src/demo/behaviours.ts')
    expect(behaviours).toMatch(/walkPose\(u \+ 0\.25, 1, elderly\)/)
    expect(behaviours).toMatch(/gaitOf\(type\)\.gait\.legs\(u, s, pitch\)/)
    // the loop as long as a stride takes at 1.2 m/s (an adult's ~1.1 m: about a second)
    const T = loopSeconds('adult', 'walk')
    expect(T).toBeGreaterThan(0.6)
    expect(T).toBeLessThan(1.6)
    expect(framesPerSecond('adult', 'walk')).toBeCloseTo(FRAMES / T, 9)
    // the legs swing: a knee folds through the swing and straightens on the floor
    const knees = Array.from({ length: FRAMES }, (_, k) => frameAt('adult', 'walk', k).legL!.bend!)
    expect(Math.max(...knees) - Math.min(...knees)).toBeGreaterThan(25)
    // no motion data: nothing downloaded, nothing from Mixamo
    expect(behaviours).not.toMatch(/mixamo|\.fbx|\.bvh|fetch\(|import\(.*\.json/i)
  })

  it('counts frames from 01 to 32 and steps round the loop', () => {
    expect(FRAMES).toBe(32)
    expect(counterOf(0)).toBe('01/32')
    expect(counterOf(7)).toBe('08/32')
    expect(counterOf(31)).toBe('32/32')
    expect(stepFrame(0, -1)).toBe(31)
    expect(stepFrame(31, 1)).toBe(0)
    expect(stepFrame(7, 1)).toBe(8)
  })
})

describe('a frame held is the figure’s pose', () => {
  it('moves its eyes as the mannequin’s move: its eye height and its line of sight follow the frame', () => {
    const at = (type: BodyType, aid: boolean, own: V1Pose, id: BehaviourId, k: number) => {
      const f = figureAt(type, aid, own, id, k / FRAMES)
      return { f, eyes: eyesOf(demo, { type: type === 'teen' ? 'teenager' : type === 'wheelchair' ? 'adult' : type, aid }, f.pose, 0, 0, 0, f.delta) }
    }
    // a crouch's eyes stand lower than a stand's; the behaviour takes the v1 pose its eyes are read from
    const stand = at('adult', false, 'stand', 'stand', 0)
    const crouch = at('adult', false, 'stand', 'crouch', 0)
    expect([stand.f.pose, crouch.f.pose]).toEqual(['stand', 'crouch'])
    expect(crouch.eyes.eye[2]).toBeLessThan(stand.eyes.eye[2] - 0.3)
    // frame 0 of the pose it stood in moves nothing
    expect(stand.f.delta).toBeNull()
    // looking around: the head turned to the left at a quarter of the loop, to the right at three quarters
    const left = at('adult', false, 'stand', 'look', 11)
    const right = at('adult', false, 'stand', 'look', 22)
    const side = (e: typeof left) => e.eyes.forward[1]
    expect(side(left)).toBeGreaterThan(0.3)
    expect(side(right)).toBeLessThan(-0.3)
    // the walk bobs: its eye height changes through the cycle
    const heights = Array.from({ length: FRAMES }, (_, k) => at('adult', false, 'walk', 'walk', k).eyes.eye[2])
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.005)
    // a wheelchair user keeps its pose (its eyes are the wheelchair's whatever it does) and its eyes move with its head
    const sat = at('wheelchair', true, 'read', 'look', 11)
    expect(sat.f.pose).toBe('read')
    expect(sat.f.delta).not.toBeNull()
  })

  it('pauses to a step of undo: ▶ keeps the window before it once, frames are never recorded, ⏸ holds the frame', () => {
    const start = app.slice(app.indexOf('const startPlay = '), app.indexOf('// the panel closed or another figure picked'))
    // the window before it kept once, then each frame through setDoc (no record)
    expect(start).toMatch(/if \(record\) edit\(\(dd\) => dd\)/)
    expect(start).toMatch(/setDoc\(\(dd\) => \{\s*const next = withFrame\(dd, i, pl\.id, frame, pl\.f \/ FRAMES\)/)
    expect(start).not.toMatch(/\bbegin\(\)|record\(histRef/)
    // what it sees worked out again with each frame (the moved one's only), and in full once it is held
    expect(start).toMatch(/queue\.current\?\.update\(next\.base\.people, next\.live, i, false\)/)
    const stop = app.slice(app.indexOf('const stopPlay = '), app.indexOf('const startPlay = '))
    expect(stop).toMatch(/cancelAnimationFrame\(pl\.raf\)/)
    expect(stop).toMatch(/const frame = Math\.floor\(pl\.f\) % FRAMES/)
    expect(stop).toMatch(/withFrame\(d, pl\.i, pl\.id, frame\)/)
    expect(stop).toMatch(/queue\.current\?\.update\(next\.base\.people, next\.live, pl\.i, true\)/)
    expect(stop).not.toMatch(/edit\(|begin\(\)/)
    // the frame held is the figure's joints, its v1 pose and its eyes' move (what Perceive reads)
    const withFrame = app.slice(app.indexOf('function withFrame('), app.indexOf('/** m a walk'))
    expect(withFrame).toMatch(/figureAt\(who\.type, who\.v1\.aid, f\.pose, id, u\)/)
    expect(withFrame).toMatch(/\{ \.\.\.g, pose: at\.pose, delta: at\.delta \}/)
    expect(withFrame).toMatch(/acts: d\.acts\.map/)
    // the loop stops when paused, the panel closes, another figure is picked, and before undo, a walk, Populate or a plan
    expect(app).toMatch(/if \(play\.current && \(panel !== 'pose' \|\| play\.current\.i !== selected\)\) stopPlay\(\)/)
    for (const at of ["const step = (which: 'undo' | 'redo')", 'const onSend = ', 'const onPopulate = ', 'const onPlan = ']) {
      const body = app.slice(app.indexOf(at), app.indexOf(at) + 900)
      expect(body, at).toMatch(/stopPlay\(\)/)
    }
    expect(app).toMatch(/onPlay=\{\(\) => \(playing === selected \? stopPlay\(\) : startPlay\(selected\)\)\}/)
    // the history keeps each figure's behaviour and frame
    expect(app).toMatch(/acts: \(Act \| null\)\[\]/)
  })
})

describe('the player', () => {
  const panel = fn('PosePanel', 'PlanArea')

  it('is a 3D view with a bar over its top (the behaviour, the orbit, ⋮) and one over its foot (⏮ ▶/⏸ ⏭, scrub, counter)', () => {
    const top = panel.slice(panel.indexOf('ws-player__bar--top'), panel.indexOf('ws-player__bar--foot'))
    expect(top).toMatch(/className="ws-pick"/)
    expect(top).toMatch(/aria-label=\{DEMO_COPY\.orbit\}/)
    expect(top).toMatch(/<OrbitIcon \/>/)
    expect(top).toMatch(/<MoreIcon \/>/)
    const foot = panel.slice(panel.indexOf('ws-player__bar--foot'))
    const order = ['<PrevFrameIcon />', '{playing ? <PauseIcon /> : <PlayIcon />}', '<NextFrameIcon />', 'className="ws-scrub"', 'counterOf(frame)']
    for (let k = 1; k < order.length; k++) expect(foot.indexOf(order[k]), order[k]).toBeGreaterThan(foot.indexOf(order[k - 1]))
    expect(foot).toMatch(/max=\{FRAMES - 1\}/)
    expect(foot).toMatch(/onFrame\(stepFrame\(frame, -1\), false\)/)
    expect(foot).toMatch(/onFrame\(stepFrame\(frame, 1\), false\)/)
    // the scrub is one step of undo however long it is pulled
    expect(foot).toMatch(/onChange=\{\(e\) => onFrame\(Number\(e\.currentTarget\.value\), true\)\}/)
    // the dropdown lists the body's behaviours, the chosen one ticked; ⋮ holds reset pose and reset view only
    expect(panel).toMatch(/items=\{list\.map\(\(b\) => \(\{ id: b\.id, name: b\.name, on: b\.id === now\.id \}\)\)\}/)
    expect(panel).toMatch(/\{ id: 'pose', name: DEMO_COPY\.resetPose \},\s*\{ id: 'view', name: DEMO_COPY\.resetView \},\s*\]/)
    expect([DEMO_COPY.resetPose, DEMO_COPY.resetView, DEMO_COPY.play, DEMO_COPY.pause]).toEqual(['Reset pose', 'Reset view', 'Play', 'Pause'])
    // the old row of v1's poses under the view is gone: the dropdown is it
    expect(panel).not.toMatch(/ws-pose__poses|POSES\.map/)
    // bars in the chrome's frosted dark, one inset and one height, over the view's top and foot
    expect(css).toMatch(/\.ws-player__bar \{[^}]*position: absolute;[^}]*left: var\(--ws-bar-in\);[^}]*right: var\(--ws-bar-in\);[^}]*height: var\(--ws-bar-h\);[^}]*background: var\(--ws-glass\);/)
    expect(css).toMatch(/\.ws-player__bar--top \{\s*top: var\(--ws-bar-in\);/)
    expect(css).toMatch(/\.ws-player__bar--foot \{\s*bottom: var\(--ws-bar-in\);/)
  })

  it('orbits by a drag with the orbit on, and else (paused) takes a joint as before; one renderer, a loop only while seen', () => {
    expect(panel).toMatch(/if \(!mode\.current\.orbit\) \{\s*if \(mode\.current\.playing\) return\s*kind = v\.press\(e\.offsetX, e\.offsetY\)/)
    expect(panel).toMatch(/v\.orbit\(e\.offsetX - press\.x, e\.offsetY - press\.y\)/)
    expect(panel).toMatch(/view\.current\?\.resetView\(\)/)
    // playing lets the joint go
    expect(panel).toMatch(/if \(!playing\) return\s*view\.current\?\.letGo\(\)/)
    // the window's one WebGL renderer (gl.ts), drawn only while the view is on screen
    expect(panel).toMatch(/void demoGL\(box\)/)
    expect(panel).toMatch(/loopWhileVisible\(box/)
    const view = read('src/demo/poseView.ts')
    expect(view).toMatch(/orbit\(dx: number, dy: number\): void/)
    expect(view).toMatch(/resetView\(\): void \{\s*this\.turn = START\s*this\.pitch = PITCH/)
  })

  it('keeps its menus small and frosted: the arrow keys walk them, Esc closes the menu and not the panel', () => {
    const menu = app.slice(app.indexOf('function Menu('), app.indexOf('function PlanArea('))
    expect(menu).toMatch(/role="menu"/)
    expect(menu).toMatch(/role=\{radio \? 'menuitemradio' : 'menuitem'\}/)
    expect(menu).toMatch(/e\.key === 'Escape'\) \{\s*\/\/ the menu closes, not the panel\s*e\.preventDefault\(\)\s*e\.stopPropagation\(\)/)
    expect(menu).toMatch(/if \(withCommand\(e\)\) return/)
    expect(css).toMatch(/\.ws-menu \{[^}]*background: var\(--ws-glass-solid\);[^}]*backdrop-filter: var\(--ws-blur\);/)
  })
})
