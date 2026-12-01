/** The live demo's walkthrough (ADR 0115): the pipeline's critical moments, one card each, in order. Edit here:
 *  each step is its card's title and text and a `run` that the fake cursor plays on the real workbench when
 *  the step opens (Next, Back or Replay). A run may start from any state (a step skipped, or come back to), so
 *  each first brings the workbench to what it shows (`goto`, `cast` and the like). The view needs no care:
 *  before every run the plan glides back to its fit and the Select tool returns (Demo.tsx, restoreView). Under
 *  5 minutes in all. */

import type { PoseName } from '../brief'
import type { SightCheck, SightStage } from '../sense/walk'
import { STAGE_LABEL, type Stage } from '../stages'
import type { UserTypeId } from '../userTypes'
import { viewerProbe } from '../mannequin/probe'
import { Aborted, type Ctx } from './engine'

export interface DemoStep {
  id: string
  title: string
  /** A sentence or three, read out or left on screen while the cursor works. */
  text: string
  /** The sources the step drew on (the demo's bibliography, spread over its cards), one reference each; `*words*`
   *  are set in italics (a book's or journal's title). Shown small at the card's foot, not read out. */
  cite?: string[]
  /** Where the card sits: the canvas's top left corner (default) or its centre. */
  place?: 'corner' | 'center'
  /** About how long the run takes (ms), for the card's progress bar until a run has been timed (Demo.tsx
   *  keeps each step's last full run, in this browser, and uses that instead). */
  ms: number
  /** The run goes on from the view the step before left (no glide back to the plan's fit first). */
  keepView?: boolean
  run: (c: Ctx) => Promise<void>
}

// --- the demo's plan and its people ----------------------------------------------
/** A 147 m² Swiss Dwellings flat: four bedrooms, two baths, a kitchen, a living-dining room and a balcony. */
export const DEMO_PLAN = 'swiss/swiss_8af7d4bf82'
/** What Automatic Populate is told: the household the flat's four bedrooms suggest, each doing something
 *  (brief.ts reads their types and poses from it). */
export const BRIEF =
  'A family flat in Zurich on a Sunday afternoon: two parents, one cooking and one talking on the phone, a teenager heading to their room, a young child playing and a grandparent reading.'
/** The perceptants the brief names, as Seed list rows (in order) and their type. */
export const CAST: { rows: number[]; type: UserTypeId }[] = [
  { rows: [0, 1], type: 'adult' },
  { rows: [2], type: 'teenager' },
  { rows: [3], type: 'child' },
  { rows: [4], type: 'elderly' },
]
export const SEEDS = CAST.reduce((n, p) => n + p.rows.length, 0)
/** Where the household stands, in the order the brief names them (plan m; heading: radians counter-clockwise
 *  from +x), placed by hand by the demo's author (ADR 0119); Automatic Populate's Generate puts them here
 *  instead of drawing them. null: drawn from the layers as usual. */
export const HOUSEHOLD_AT: { x: number; y: number; heading: number }[] | null = [
  { x: -5.806, y: 10.057, heading: -1.771 }, // a parent cooking
  { x: -3.836, y: 19.906, heading: -1.967 }, // a parent on the phone
  { x: -7.748, y: 13.47, heading: 2.858 }, // the teenager heading to their room
  { x: -4.872, y: 13.712, heading: 0.22 }, // the child playing
  { x: -9.088, y: 14.917, heading: -0.868 }, // the grandparent reading
]

// --- the very large plan (ADR 0130, 0131) ---------------------------------------------
/** A synthetic hospital ward floor of 2,707 m² (synthetic/specs.py `hospital_ward`): a lobby, two corridors,
 *  40 patient rooms, nurse stations, waiting areas and support rooms. */
export const HOSPITAL_PLAN = 'synthetic/hospital_ward'
/** A hundred people for it, in the brief reader's words (brief.ts): every perceptant type and every pose. */
export const HOSPITAL_BRIEF =
  'A hospital ward at visiting time: 30 patients walking the corridors, 12 elderly patients resting, 16 nurses reading charts, 8 doctors talking, 16 visitors waiting, 6 staff cleaning, 6 teenagers chatting and 6 children playing.'

// --- the nurse station example on the ward (ADR 0151, 0152) ------------------------------------
type Box = [number, number, number, number]
/** The close-up the example is seen in (plan box x0, y0, x1, y1, m): room N06's door, the north corridor, Cross
 *  corridor 1, Nurse station B and the Day room. */
export const SIGHT_FRAME: Box = [27, 5, 50, 28]
/** The ward's crowd taken out of this box (the example's figures are placed in it instead), so the routes and
 *  the nurse's field read; the rest of the crowd faded (not in focus). */
const SIGHT_CLEAR: Box = [31, 4, 53, 29]
/** The example's perceptants, placed by hand (ADR 0119): the patient, the nurse (the one sensed), a visitor. */
export const SIGHT_PEOPLE: { x: number; y: number; heading: number; type: UserTypeId; pose: PoseName | null }[] = [
  { x: 35.6, y: 22.9, heading: 0, type: 'elderly', pose: 'walk' }, // a patient out of room N06's door
  { x: 44.2, y: 18.9, heading: Math.PI / 2, type: 'adult', pose: null }, // the nurse at Nurse station B's desk
  { x: 38.5, y: 20.6, heading: 1.0, type: 'adult', pose: null }, // a visitor just inside Cross corridor 1
]
/** Where the patient's routes go (the designer's what-if destinations, not the patient's inferred intent, ADR
 *  0015; not named on the plan), and the one the patient's ghost walks. */
export const SIGHT_GOALS = [
  { name: 'Visitor WC', x: 36.0, y: 20.4 },
  { name: 'Nurse station B', x: 43.0, y: 21.2 },
  { name: 'Day room', x: 45.0, y: 11.5 },
]
const SIGHT_WALKED = 2
/** The ward as the next step revises it (synthetic/specs.py `hospital_ward(open_station=True)`, ADR 0152): the
 *  wall between Cross corridor 1 and Nurse station B taken out, the station's desk an L. */
export const OPEN_PLAN = 'synthetic/hospital_ward_open'
/** Where the nurse goes in the revision: the L desk's inside corner, turned NURSE_TURN degrees (from facing the
 *  north corridor) to face the cross corridor and the patients' doors. */
export const NURSE_CORNER = { x: 42.6, y: 19.25 }
const NURSE_TURN = 60
/** The wall taken out and the desk's new leg (plan m), pointed at as the change is marked. */
const WALL_OUT = { x: 40.4, y: 18.4 }
const DESK_LEG = { x: 41.85, y: 17.6 }
/** The example on the seeds `ids` (patient, nurse, visitor), shown as far as `stage`. */
export const sightCheck = (ids: number[], stage: SightStage): SightCheck => ({
  walker: ids[0],
  watcher: ids[1],
  focus: ids,
  goals: SIGHT_GOALS,
  walked: SIGHT_WALKED,
  stage,
})

/** The style line the household's renders are made with (ADR 0140): part of each render's cache key, so the
 *  cache made once with a key (the Render step's run, or Render by hand on this household and line) serves
 *  every replay. */
export const DEMO_STYLE = 'casual Sunday clothes at home'
/** The household's own appearance notes for their renders (ADR 0143), by Seed list row: part of those renders'
 *  cache keys, so set before they are looked up. */
const DEMO_NOTES: Record<number, string> = { 0: 'a Black person', 3: 'a boy' }
/** What the cursor types in the Render step's key field (ADR 0142): masked, and never sent anywhere. */
const DEMO_KEY = 'demo-key-never-sent'

// --- getting there ------------------------------------------------------------------
const PLAN_SVG = '.viewport svg'

/** A plan open and computed (the demo's unless told; picked from the plan menu by the cursor when another is
 *  open). The hospital's layers take ~28 s cold if its preload has not finished (preload.ts). */
async function openPlan(c: Ctx, plan = DEMO_PLAN) {
  if (c.app().state.planId !== plan) {
    const menu = (await c.find('select.file-select')) as HTMLSelectElement
    if (![...menu.options].some((o) => o.value === plan)) throw new Error(`${plan} is not in the plan list`)
    await c.spot(menu)
    await c.choose(menu, plan)
    await c.spot(null)
  }
  await c.pause(150)
  await c.until(() => c.app().state.planId === plan && c.app().state.ready, 'the plan to load', 90000)
}

/** A pipeline step shown on a plan (the demo's unless told): clicked in the top bar, or added (Add step) until
 *  it is there. */
async function goto(c: Ctx, stage: Stage, plan = DEMO_PLAN) {
  await openPlan(c, plan)
  if (c.app().state.stage === stage) return
  if (c.app().state.steps.includes(stage)) await c.click(await c.find('.steps .step', STAGE_LABEL[stage]))
  else
    while (!c.app().state.steps.includes(stage)) {
      await c.click(await c.find('.steps .step.add'))
      await c.pause(250)
    }
  await c.until(() => c.app().state.stage === stage, `the ${STAGE_LABEL[stage]} step`)
}

/** A tab of the step's panel (Configuration, Results, Weights). */
async function tab(c: Ctx, label: string) {
  const t = await c.find('.side-panel [role=tab]', label)
  if (t.getAttribute('aria-selected') !== 'true') await c.click(t)
}

/** A Syntax layer's row, by its label. */
const layerRow = (c: Ctx, label: string) => c.find('.layer-row', label)
async function openLayer(c: Ctx, label: string, open: boolean) {
  const disclosure = (await layerRow(c, label)).querySelector('.disclosure')!
  if ((disclosure.textContent ?? '').startsWith('▾') !== open) await c.click(disclosure)
}
async function showLayer(c: Ctx, label: string) {
  const row = await layerRow(c, label)
  if (row.classList.contains('hidden')) await c.click(row.querySelector('.layer-head .row-btn')!)
}
const label = (c: Ctx, name: string) => c.app().state.layers.find((l) => l.name === name)?.label ?? name
const allLinesOff = (c: Ctx) => c.app().state.layers.forEach((l) => c.app().setLines(l.name, false))

/** The household placed by Automatic Populate (its Generate clicked), unless it is already. The household's
 *  brief is put back at once, not typed (the hospital's may be in the box): the steps calling this are not
 *  about the brief. */
async function household(c: Ctx) {
  await goto(c, 'populate')
  if (casted(c)) return
  await tab(c, 'Configuration')
  const brief = (await c.find('.instructions-input')) as HTMLTextAreaElement
  if (brief.value !== BRIEF) {
    c.app().setBrief(BRIEF)
    await c.until(() => brief.value === BRIEF, 'the brief')
  }
  await c.spot('.populate-instructions')
  await generate(c)
}

/** Automatic Populate's Generate clicked on the hospital ward, and waited on until every figure is placed,
 *  typed, posed and drawn on the plan (each its own mannequin, none a stand-in of its type), checked every
 *  16 ms. */
async function populateWard(c: Ctx) {
  const button = await c.find('.populate-instructions button.auto-generate')
  const before = c.app().state.draws
  c.app().placeNext(null)
  await c.click(button)
  const drawn = () => document.querySelectorAll('.viewport .people .person.figure:not([data-stand-in])').length
  const end = performance.now() + 120_000
  for (;;) {
    const s = c.app().state
    if (s.draws > before && !s.populating && s.placed && drawn() === s.placed) break
    if (c.signal.aborted) throw new Aborted()
    if (performance.now() > end) throw new Error('Timed out waiting for the ward to be populated')
    await new Promise((r) => setTimeout(r, 16)) // a frame's time (not requestAnimationFrame: paused in a hidden tab)
  }
}

/** Zoomed in toward plan point (x, y) m, pinched as on a trackpad: `steps` pinches of ~26% each. */
async function zoomAt(c: Ctx, x: number, y: number, steps: number) {
  const svg = (await c.find(PLAN_SVG)) as unknown as SVGSVGElement
  const m = svg.querySelector<SVGGraphicsElement>('.people')?.getScreenCTM() ?? svg.getScreenCTM()
  if (!m) return
  const p = new DOMPoint(x, -y).matrixTransform(m) // the plan is drawn y flipped
  const r = svg.getBoundingClientRect()
  await c.move(svg, { fx: (p.x - r.left) / r.width, fy: (p.y - r.top) / r.height })
  for (let i = 0; i < steps; i++) {
    const init = { deltaY: -30, ctrlKey: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }
    svg.dispatchEvent(new WheelEvent('wheel', init))
    await c.pause(80)
  }
}

/** Automatic Populate's Generate clicked, the household put where its author placed it (HOUSEHOLD_AT). */
async function generate(c: Ctx) {
  c.app().placeNext(HOUSEHOLD_AT)
  try {
    await c.click('.populate-instructions button.auto-generate')
    await c.until(() => !c.app().state.populating && casted(c), 'the household to be placed')
  } finally {
    c.app().placeNext(null)
  }
}

/** Every perceptant of the brief placed, each with its type (CAST). */
const casted = (c: Ctx) =>
  c.app().state.placed === SEEDS && CAST.every((p) => p.rows.every((i) => c.app().state.types[i] === p.type))

/** The perceptant adjusted by hand (a Seed list row), and how far its arm and head are turned (degrees, about
 *  each part's x: out to the side, and the head's tilt). */
const ADJUST = 2
const ARM_TURN = -55
const HEAD_TURN = 14

/** A part selected in the mannequin viewer (clicked) and turned `deg` about `axis` by dragging its ring. */
async function turn(c: Ctx, part: string, toward: string | null, axis: 'x' | 'y' | 'z', deg: number) {
  // the part selected before let go of (Escape in the viewer), so a press near it is not taken by its rings
  if (viewerProbe()?.selected()) {
    const canvas = document.querySelector('.population-card canvas')
    canvas?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await c.pause(250)
  }
  const at = viewerProbe()?.part(part, toward ?? undefined, 0.4)
  if (!at) throw new Error(`The ${part} is not in the viewer`)
  await c.clickAt(at)
  await c.until(() => viewerProbe()?.selected() === part, `the ${part} to be selected`, 3000)
  await c.pause(450)
  const ring = viewerProbe()?.ring(axis)
  if (!ring) throw new Error(`No ${axis} ring on the ${part}`)
  await c.drag([ring.at, ...[0.25, 0.5, 0.75, 1].map((f) => ring.turned(deg * f))], 1200)
  await c.pause(500)
}

// --- the Parse step -------------------------------------------------------------------
/** The Parse elements the cursor points at on the plan, by kind and title (the demo plan has one of each). */
const BATHTUB = { kind: 'furniture', title: 'Bathtub' }
const LIVING = { kind: 'room', title: 'Living Dining' }
const CORRIDOR = { kind: 'room', title: 'Corridor' }
type Point = { x: number; y: number }

/** The plan's own drawing at screen point (x, y), not a bar, panel or button over the canvas (the demo's card
 *  and cursor left out, as the cursor's own hits leave them). */
function onPlan(x: number, y: number) {
  const el = document.elementsFromPoint(x, y).find((e) => !e.closest('.demo-card, .demo-layer'))
  return !!el?.closest(PLAN_SVG)
}
/** The points (px) of a `step` px grid over screen box `b` where `test` holds: by `pad`, those whose neighbours
 *  `pad` steps round hold too. */
function scan(
  b: { left: number; top: number; width: number; height: number },
  step: number,
  test: (p: Point) => boolean,
) {
  const nx = Math.max(1, Math.floor(b.width / step)),
    ny = Math.max(1, Math.floor(b.height / step))
  const at = (i: number, j: number) => ({ x: b.left + (i + 0.5) * step, y: b.top + (j + 0.5) * step })
  const ok = new Uint8Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) ok[j * nx + i] = Number(test(at(i, j)))
  const holds = (u: number, v: number) => u >= 0 && v >= 0 && u < nx && v < ny && ok[v * nx + u] === 1
  return (pad: number) => {
    const out: Point[] = []
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let firm = true
        for (let dj = -pad; dj <= pad && firm; dj++)
          for (let di = -pad; di <= pad && firm; di++) firm = holds(i + di, j + dj)
        if (firm) out.push(at(i, j))
      }
    return out
  }
}
/** Of `points`, the one nearest `to` (default: their middle) that is on the plan's own drawing (onPlan). */
function nearest(points: Point[], to?: Point) {
  const t =
    to ?? points.reduce((a, p) => ({ x: a.x + p.x / points.length, y: a.y + p.y / points.length }), { x: 0, y: 0 })
  return points
    .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))
    .find((p) => onPlan(p.x, p.y))
}
/** A screen point where a hover or click on the plan picks Parse element `what` (null: no element, the canvas
 *  beside the plan, where a click lets the selected one go), each point asked of the workbench's own picking
 *  (DemoApp.parsedAt). An element's is found on a 12 px grid, then a 3 px one round it: the middle-most point
 *  with the widest margin it has (up to 15 px of it each way); the canvas's, ~24 px clear of the plan,
 *  nearest `near`. */
async function parsedPoint(c: Ctx, what: { kind: string; title: string } | null, near?: Point) {
  const svg = (await c.find(PLAN_SVG)) as unknown as SVGSVGElement
  const m = svg.getScreenCTM()
  if (!m) throw new Error('The plan is not drawn')
  const inv = m.inverse()
  const tol = Math.max(0.4, 10 / Math.hypot(m.a, m.b)) // m: doors, windows and texts kept well clear
  const test = ({ x, y }: Point) => {
    const p = new DOMPoint(x, y).matrixTransform(inv)
    const e = c.app().parsedAt(p.x, -p.y, tol)
    return what ? e?.kind === what.kind && e.title === what.title : e === null
  }
  const r = svg.getBoundingClientRect()
  let best: Point | undefined
  if (!what) best = nearest(scan(r, 12, test)(2), near)
  else {
    const rough = scan(r, 12, test)(0)
    if (rough.length) {
      const xs = rough.map((p) => p.x),
        ys = rough.map((p) => p.y)
      const [x0, y0] = [Math.min(...xs) - 12, Math.min(...ys) - 12]
      const fine = scan(
        { left: x0, top: y0, width: Math.max(...xs) + 12 - x0, height: Math.max(...ys) + 12 - y0 },
        3,
        test,
      )
      for (const pad of [5, 4, 3, 2, 1, 0]) if ((best = nearest(fine(pad), near))) break
    }
  }
  if (!best) throw new Error(what ? `No ${what.title} on the plan to point at` : 'No empty canvas beside the plan')
  return best
}
/** The cursor held at screen point `p` for `ms`. */
async function hoverAt(c: Ctx, p: Point, ms: number) {
  const r = (await c.find(PLAN_SVG)).getBoundingClientRect()
  await c.move(PLAN_SVG, { fx: (p.x - r.left) / r.width, fy: (p.y - r.top) / r.height })
  await c.pause(ms)
}
/** The Parse element selected let go: a click on the canvas beside the plan (`near` a point, the last one
 *  pointed at). */
async function letGo(c: Ctx, near?: Point) {
  await c.clickAt(await parsedPoint(c, null, near))
  await c.until(() => c.app().state.element === null, 'the plan element to be let go')
}

// --- the Umwelt step ------------------------------------------------------------------
const PEOPLE = '.viewport .people'

/** The perceptants on the plan (seeds with a type), in their numbers' order. */
const perceptants = (c: Ctx) => c.app().state.types.flatMap((t, i) => (t ? [i] : []))
/** Seed `i`'s figure on the plan. */
const figureOf = (i: number) => `${PEOPLE} .person[data-person="${i}"]`
/** The screen box round seeds `ids`' figures (px). */
function boundsOf(ids: number[]) {
  const rs = ids.flatMap((i) => {
    const el = document.querySelector(figureOf(i))
    return el ? [el.getBoundingClientRect()] : []
  })
  if (!rs.length) throw new Error('No perceptant on the plan')
  return {
    left: Math.min(...rs.map((r) => r.left)),
    top: Math.min(...rs.map((r) => r.top)),
    right: Math.max(...rs.map((r) => r.right)),
    bottom: Math.max(...rs.map((r) => r.bottom)),
  }
}
/** A point (px) is on the plan's floor or walls, not on a figure or on anything drawn over the plan. */
function onFloor(x: number, y: number) {
  const el = document.elementFromPoint(x, y)
  return !!el && !!el.closest(PLAN_SVG) && !el.closest('[data-person]')
}
/** A point on the plan just outside the household, for a click on empty floor (it clears the selection). */
async function floorBeside(c: Ctx) {
  await c.find(PLAN_SVG)
  const b = boundsOf(perceptants(c))
  for (const pad of [40, 70, 100, 140])
    for (const [x, y] of [
      [b.left - pad, b.top - pad],
      [b.right + pad, b.bottom + pad],
      [b.left - pad, b.bottom + pad],
      [b.right + pad, b.top - pad],
    ])
      if (onFloor(x, y)) return { x, y }
  throw new Error('No empty floor beside the household')
}
/** A selection box's stroke round seeds `ids`: pressed on the floor above and left of them, let go below
 *  and right, passing through the middle of the box so it grows as dragged. */
async function around(c: Ctx, ids: number[]) {
  await c.find(PLAN_SVG)
  const b = boundsOf(ids)
  for (const pad of [36, 60, 90]) {
    const a = { x: b.left - pad, y: b.top - pad }
    const z = { x: b.right + pad, y: b.bottom + pad }
    if (onFloor(a.x, a.y)) return [a, { x: (a.x * 2 + z.x) / 3, y: (a.y * 2 + z.y) / 3 }, z]
  }
  throw new Error('No empty floor to start the selection box')
}
/** Sense's Display set to the field of view or the vision z-buffer (its segmented control). */
async function display(c: Ctx, view: 'Field of view' | 'Vision z-buffer') {
  const button = await c.find('.display .segmented [role=radio]', view)
  if (button.getAttribute('aria-checked') !== 'true') await c.click(button)
}

// --- the sight check (ADR 0151) --------------------------------------------------------
/** Plan point (x, y) m on screen (px), as the plan is drawn now. */
async function screenOf(c: Ctx, x: number, y: number): Promise<Point> {
  const svg = (await c.find(PLAN_SVG)) as unknown as SVGSVGElement
  const m = svg.querySelector<SVGGraphicsElement>('.people')?.getScreenCTM() ?? svg.getScreenCTM()
  if (!m) throw new Error('The plan is not drawn')
  const p = new DOMPoint(x, -y).matrixTransform(m) // the plan is drawn y flipped
  return { x: p.x, y: p.y }
}
/** The ward populated (Automatic Populate's Generate, its brief put back at once) unless it is, as drawn (no
 *  revision), the crowd round the example taken out and its perceptants placed by hand (SIGHT_PEOPLE, at their
 *  places whatever a run before moved), the example set on them as far as `stage`, and Umwelt shown. Resolves
 *  to the perceptants' seeds. */
async function sightScene(c: Ctx, stage: SightStage) {
  await openPlan(c, HOSPITAL_PLAN)
  c.app().revise(null)
  const s = c.app().state
  if (s.populating || !s.placed || s.placed < 20) {
    await goto(c, 'populate', HOSPITAL_PLAN)
    await tab(c, 'Configuration')
    const brief = (await c.find('.instructions-input')) as HTMLTextAreaElement
    if (brief.value !== HOSPITAL_BRIEF) {
      c.app().setBrief(HOSPITAL_BRIEF)
      await c.until(() => brief.value === HOSPITAL_BRIEF, 'the brief')
    }
    // placed is enough: the crowd is faded and drawn as it comes
    const before = c.app().state.draws
    c.app().placeNext(null)
    await c.click('.populate-instructions button.auto-generate')
    await c.until(() => c.app().state.draws > before && !c.app().state.populating, 'the ward to be populated', 120000)
  }
  const ids = await c.app().stagePeople(SIGHT_CLEAR, SIGHT_PEOPLE)
  if (ids.length !== SIGHT_PEOPLE.length) throw new Error('The ward is not populated')
  c.app().setSight(sightCheck(ids, stage))
  await c.until(() => c.app().state.sight.on && c.app().state.revision === null, 'the example')
  await goto(c, 'sense', HOSPITAL_PLAN)
  await display(c, 'Field of view')
  return ids
}
/** A plan point (x, y) m hovered by the cursor for `ms`. */
async function hoverPlan(c: Ctx, x: number, y: number, ms: number) {
  await hoverAt(c, await screenOf(c, x, y), ms)
}
const sight = (c: Ctx) => c.app().state.sight

// --- the walkthrough ------------------------------------------------------------------
export const STEPS: DemoStep[] = [
  {
    id: 'drawing',
    ms: 4500,
    title: 'Upload or choose a drawing',
    text: 'A floor plan goes in; figures that perceive it come out. Here: a 147 m², four-bedroom flat from Swiss Dwellings.',
    place: 'center',
    run: async (c) => {
      c.app().reset() // the sidebar collapsed too: the canvas is the demo's width again
      await c.app().restoreView()
      // the plan picked from the menu (already open behind the title sheet, ADR 0123: picked again, for show)
      const menu = (await c.find('select.file-select')) as HTMLSelectElement
      if (![...menu.options].some((o) => o.value === DEMO_PLAN)) throw new Error(`${DEMO_PLAN} is not in the plan list`)
      await c.spot(menu)
      await c.choose(menu, DEMO_PLAN)
      await c.spot(null)
      await c.until(() => c.app().state.planId === DEMO_PLAN && c.app().state.ready, 'the plan to load')
    },
  },
  {
    id: 'parse',
    ms: 10500,
    title: 'Drawing data extraction',
    text: 'The drawing is read into one model: rooms, doors, windows, the entrance and the walkable floor. Each element is listed and highlighted on the plan. This is necessary for the next step, spatial syntax, since each compute layer reads the plan’s geometry.',
    run: async (c) => {
      await goto(c, 'parse')
      await tab(c, 'Results')
      // nothing selected, so every element is highlighted and the one under the cursor is named
      if (c.app().state.element !== null) await letGo(c)
      // on the plan, not in the list: a piece of furniture hovered, then a room, then the corridor clicked
      // (shown alone, its card picked in the Results), then let go: the plan as it was
      await hoverAt(c, await parsedPoint(c, BATHTUB), 1600)
      await hoverAt(c, await parsedPoint(c, LIVING), 1600)
      const corridor = await parsedPoint(c, CORRIDOR)
      await c.clickAt(corridor)
      await c.until(() => c.app().state.element?.startsWith('room:') ?? false, 'the corridor to be selected')
      await c.pause(2200)
      await letGo(c, corridor)
      await c.pause(500)
    },
  },
  {
    id: 'path-activity',
    ms: 7500,
    title: 'Spatial analysis (1): Path Activity',
    text: 'Path Activity traces routes between the rooms and the entrance: the busier, the brighter.',
    cite: ['Space Syntax · B. Hillier & J. Hanson, *The Social Logic of Space* (1984)'],
    run: async (c) => {
      await goto(c, 'syntax')
      allLinesOff(c)
      const pa = label(c, 'path_activity')
      await openLayer(c, label(c, 'exterior_visibility'), false)
      const row = await layerRow(c, pa)
      await c.spot(row)
      await c.click(row.querySelector('.layer-name')!)
      await openLayer(c, pa, true)
      const lines = row.querySelector('[role=switch]')
      if (lines && lines.getAttribute('aria-checked') !== 'true') await c.click(lines)
      await c.pause(2200)
    },
  },
  {
    id: 'exterior-visibility',
    ms: 7000,
    title: 'Spatial analysis (2): Exterior Visibility',
    text: 'How much of the outside each spot can see, through windows, doors and over the balcony railing. The rays shown are the layer’s own calculation.',
    cite: ['M. Benedikt, “To take hold of space: isovists and isovist fields”, *Environment and Planning B* (1979)'],
    run: async (c) => {
      await goto(c, 'syntax')
      allLinesOff(c)
      const ev = label(c, 'exterior_visibility')
      await openLayer(c, label(c, 'path_activity'), false)
      const row = await layerRow(c, ev)
      await c.spot(row)
      await c.click(row.querySelector('.layer-name')!)
      await openLayer(c, ev, true)
      const rays = row.querySelector('[role=switch]')
      if (rays && rays.getAttribute('aria-checked') !== 'true') await c.click(rays)
      await c.pause(2200)
    },
  },
  {
    id: 'mix',
    ms: 13500,
    title: 'Drawings have adjustable weights',
    text: 'The layers combine as a weighted average. Each slider sets a layer’s weight (0–100%) for placing figures and its opacity on the plan. Hovering reads every layer at that spot.',
    cite: ['The Living / Autodesk, “Generative Design for Architectural Space Planning”, Autodesk University'],
    run: async (c) => {
      await goto(c, 'syntax')
      allLinesOff(c)
      const pa = label(c, 'path_activity'),
        ev = label(c, 'exterior_visibility')
      c.app().setInfluence('path_activity', null)
      await openLayer(c, ev, false)
      await showLayer(c, pa)
      await showLayer(c, ev)
      const slider = (await layerRow(c, pa)).querySelector('input[type=range]')!
      await c.spot(slider.closest('.layer-row'))
      await c.slide(slider, 0.25)
      await c.pause(700)
      await c.slide(slider, 1)
      await c.spot('.inspect')
      await c.glide(PLAN_SVG, [
        [0.38, 0.42],
        [0.5, 0.5],
        [0.62, 0.45],
        [0.55, 0.62],
      ])
    },
  },
  {
    id: 'brief',
    ms: 18000,
    title: 'Populate automatically or manually',
    text: 'Write a brief: who, how many and doing what. Generate places each figure on the weighted layers (brighter floor is likelier, and only where a body fits) and poses it from the brief. Figures can also be placed by hand.',
    cite: ['D. Norman, *The Design of Everyday Things* (rev. ed. 2013)'],
    run: async (c) => {
      await goto(c, 'populate')
      await tab(c, 'Configuration')
      await c.spot('.populate-instructions')
      await c.type('.instructions-input', BRIEF)
      await c.pause(400)
      await generate(c)
      await c.spot(null)
      await c.pause(1800)
    },
  },
  {
    id: 'hospital',
    ms: 24000,
    title: 'EXAMPLE: Populating a hospital floor',
    text: 'The same brief at building scale: a 2,700 m² synthetic hospital ward and a hundred people, each typed and posed by what they do. One click places them all; each can still be moved, turned or re-posed.',
    run: async (c) => {
      await goto(c, 'populate', HOSPITAL_PLAN)
      await tab(c, 'Configuration')
      await c.spot('.populate-instructions')
      await c.type('.instructions-input', HOSPITAL_BRIEF)
      await c.pause(300)
      await populateWard(c)
      await c.spot(null)
      await c.pause(900)
      // closer: the lobby by the entrance, the first nurse station and waiting area and the corridors
      await zoomAt(c, 6, 12, 3)
      await c.glide(PLAN_SVG, [
        [0.3, 0.35],
        [0.5, 0.5],
        [0.7, 0.62],
      ])
      await c.pause(1200)
    },
  },
  {
    id: 'adjust',
    ms: 21000,
    title: 'User refinement along every step',
    text: 'Nothing generated is final. Click a figure to open it in the 3D viewer, then drag a ring to turn a limb: the plan figure and its gaze follow.',
    run: async (c) => {
      await household(c)
      await c.app().briefPose(ADJUST) // as the brief posed it, whatever a run before turned
      await tab(c, 'Results') // where the mannequin viewer is
      // the teenager: an arm lifted out to the side, the head tilted a little
      const figure = await c.find(`.people .person[data-person="${ADJUST}"]`)
      if (!figure.classList.contains('selected')) await c.click(figure)
      else await c.hover(figure, 300)
      await c.until(
        () => viewerProbe()?.type === CAST.find((p) => p.rows.includes(ADJUST))?.type,
        'the mannequin viewer',
      )
      await c.spot('.population-card')
      await c.pause(700)
      await turn(c, 'r_arm', 'r_elbow', 'x', ARM_TURN)
      await turn(c, 'head', null, 'x', HEAD_TURN)
      await c.pause(1200)
      // the Weights tab is not shown here (ADR 0118): where it is shown is left for later
    },
  },
  {
    id: 'render',
    ms: 11000,
    title: 'Pick your render style',
    text: 'With an image-model API key, each posed mannequin becomes a person seen from above, in the same pose and in the style you describe.',
    cite: ['T. Paglen & K. Crawford, *ImageNet Roulette* (2019)'],
    run: async (c) => {
      await household(c)
      await c.app().briefPose(ADJUST) // as the brief posed it, so the cached renders fit (ADR 0141)
      for (const [i, note] of Object.entries(DEMO_NOTES)) c.app().setRenderNote(+i, note)
      // played back (ADR 0142), on before the step shows so no cached render flashes: a key typed but never
      // sent, and Render showing the cached renders as if made; the image model is never called, and figures
      // with nothing cached stay mannequins
      c.app().demoRenders(true)
      try {
        await goto(c, 'render')
        await c.spot('.render-panel')
        const style = (await c.find('.render-style')) as HTMLInputElement
        if (style.value !== DEMO_STYLE) await c.type(style, DEMO_STYLE)
        const r = () => c.app().state.renders
        await c.until(() => r().looked && r().keySet !== null && r().figures === SEEDS, 'the cached renders', 15000)
        await c.until(() => r().keySet === false, 'the key field')
        await c.type(await c.find('.render-key input'), DEMO_KEY)
        await c.click('.render-key button[type="submit"]')
        await c.until(() => r().keySet === true, 'the key')
        await c.click('.render-go')
        await c.pause(200)
        await c.until(() => !r().busy, 'the renders', 20000)
        await c.pause(1500)
      } finally {
        c.app().demoRenders(false)
      }
      await c.spot(null)
    },
  },
  {
    id: 'umwelt',
    ms: 16000,
    title: 'Figures generate individual reports',
    text: 'Each perceptant reports what it perceives from where it stands: enclosure, visible floor, view distance and outside view, each with its number.',
    cite: [
      'J. von Uexküll, *A Foray into the Worlds of Animals and Humans* (1934)',
      'P. Lecomte, “Umwelt as the foundation of an ethics of smart environments”, *Humanities and Social Sciences Communications* (2023)',
    ],
    run: async (c) => {
      await household(c)
      await goto(c, 'sense')
      await c.until(() => c.app().state.reportsReady, 'the Umwelt reports', 60000)
      await display(c, 'Field of view')
      // nothing selected to start, so each hover shows that perceptant's field alone
      if (document.querySelector(`${PEOPLE} .person.selected`)) await c.clickAt(await floorBeside(c))
      // each perceptant hovered on the plan, in order: its field of view drawn while the cursor is on it
      const ids = perceptants(c)
      for (const i of ids) await c.hover(figureOf(i), 800)
      // a box dragged over the plan round the whole household: every perceptant selected, every field drawn
      const box = await around(c, ids)
      await c.drag(box, 1500)
      await c.until(
        () => document.querySelectorAll(`${PEOPLE} .person.selected`).length === ids.length,
        'every perceptant to be selected',
        3000,
      )
      await c.pause(1500)
      // then seen as their vision z-buffers
      await display(c, 'Vision z-buffer')
      await c.pause(1700)
      await c.spot(null)
    },
  },
  {
    id: 'sight',
    ms: 16000,
    title: 'EXAMPLE: Can the nurse station see its patients?',
    text: 'A patient comes out of room N06; the dotted lines are the ways they might go. The shaded area is all the nurse at the desk can see.',
    run: async (c) => {
      const [patient, nurse] = await sightScene(c, 'watch')
      await c.app().frame(SIGHT_FRAME)
      await c.until(() => sight(c).watched, "the nurse's view", 15000)
      // the nurse at the desk, and what she sees
      await c.hover(`${PEOPLE} .person[data-person="${nurse}"]`, 1400)
      // the patient at the door of room N06, and the ways they might go
      c.app().updateSight({ stage: 'routes' })
      await c.hover(`${PEOPLE} .person[data-person="${patient}"]`, 300)
      await c.until(() => sight(c).ready, 'the routes', 30000)
      await c.pause(1300)
      // one of them walked: to the day room, out of the nurse's sight
      c.app().updateSight({ stage: 'walk' })
      const n = c.app().playWalk()
      await c.until(() => sight(c).play === n && sight(c).walked, 'the walk', 20000)
      await c.pause(1000)
    },
  },
  {
    id: 'feedback',
    ms: 19500,
    title: 'Perception feeds back into the design',
    text: 'The drawing changes: the wall to the cross corridor comes out and the desk becomes an L. From its corner the nurse sees the patient’s way.',
    cite: ['B. Colomina & M. Wigley, *Are We Human? Notes on an Archaeology of Design* (2016)'],
    keepView: true,
    run: async (c) => {
      const [, nurse] = await sightScene(c, 'routes') // the drawing as it was, the nurse back at the desk
      await c.app().frame(SIGHT_FRAME)
      await c.until(() => sight(c).ready && sight(c).watched, "the nurse's view", 30000)
      await c.pause(600)
      // the change marked: the wall between the cross corridor and the station, and the desk
      await hoverPlan(c, WALL_OUT.x, WALL_OUT.y, 200)
      c.app().revise(OPEN_PLAN, 'mark')
      await c.until(() => c.app().state.revisionReady, 'the revised drawing', 30000)
      await c.pause(1500)
      await hoverPlan(c, DESK_LEG.x, DESK_LEG.y, 900)
      // and made: the wall fades out, the L is drawn in, the nurse's field cast in the new drawing
      c.app().revise(OPEN_PLAN)
      await c.until(
        () => c.app().state.revision === 'made' && sight(c).ready && sight(c).watched,
        'the new drawing',
        15000,
      )
      await c.pause(1700)
      // the nurse to the L's corner
      const from = SIGHT_PEOPLE[1]
      const path = await Promise.all(
        [
          [from.x, from.y],
          [(from.x + NURSE_CORNER.x) / 2, (from.y + NURSE_CORNER.y) / 2 - 0.1],
          [NURSE_CORNER.x, NURSE_CORNER.y],
        ].map(([x, y]) => screenOf(c, x, y)),
      )
      await c.drag(path, 1100)
      await c.pause(250)
      // turned on the gumball's ring toward the cross corridor and the patients' doors
      const at = await screenOf(c, NURSE_CORNER.x, NURSE_CORNER.y)
      const ring = (deg: number) => ({
        x: at.x + 42 * Math.cos((deg * Math.PI) / 180),
        y: at.y - 42 * Math.sin((deg * Math.PI) / 180),
      })
      await c.drag(
        [0, 0.25, 0.5, 0.75, 1].map((f) => ring(225 + f * NURSE_TURN)),
        900,
      )
      await c.pause(200)
      // let go: a click on the day room's floor
      await c.clickAt(await screenOf(c, 47.8, 12.6))
      await c.until(
        () => !document.querySelector(`${PEOPLE} .person[data-person="${nurse}"].selected`) && sight(c).watched,
        "the nurse's new view",
        15000,
      )
      await c.pause(1200)
      // the patient's walk again: now in her sight
      c.app().updateSight({ stage: 'walk' })
      const n = c.app().playWalk()
      await c.until(() => sight(c).play === n && sight(c).walked, 'the walk', 20000)
      await c.pause(1200)
    },
  },
  {
    id: 'end',
    ms: 300,
    title: 'Demo complete',
    text: 'One pass through the pipeline: a plan read, its geometry measured, figures placed, posed and rendered, and each one’s perception reported, all from the plan alone.',
    place: 'center',
    run: async (c) => {
      await c.spot(null)
    },
  },
]
