import { api, type LayersRequest, type Meta, type PlanEntry } from '../api'
import { gridRes, LARGE_FIGURE_PX } from '../gridRes'
import { prefetch } from '../prefetch'
import { fetchRevision } from '../revision'
import { eyeFrame } from '../sense/gaze'
import { prefetchViews } from '../sense/views'
import { fetchWalk, walkRequest } from '../sense/walk'
import { heightOf, radiusOf, type UserTypeId } from '../userTypes'
import { CAST, DEMO_PLAN, HOSPITAL_PLAN, OPEN_PLAN, SIGHT_PEOPLE, sightCheck } from './script'

/** The live demo's plan made ready ahead (ADR 0115), so its steps don't wait on the server: its layers
 *  (~15 s to compute cold) and every layer's lines (Path Activity's trips, ~4 s, recomputed on each ask), kept
 *  in the client (prefetch.ts) for the requests the demo will make; the mannequin viewer's code and the cast's
 *  figures. With `hospital` (the demo opened), the hospital ward's layers after them (~28 s cold on its 4" grid,
 *  ADR 0130; its lines are not drawn in the demo), then the nurse station example's (ADR 0151, 0152): the
 *  patient's routes and the nurse's view at the desk on the ward and on its revised drawing, with the revision's
 *  drawing and change (~4 s in all, the revision's file read once), and the figures built ahead (ADR 0150).
 *  Nothing of the revision's layers is asked for: it is drawn and sensed, never computed (~28 s). Each plan's
 *  grid is App's (`gridRes` of its area, from
 *  `plans`), and `bodyRadius` App's (the demo starts with the default body). Safe to call again: what is kept is
 *  not fetched twice. */
export function preloadDemo(meta: Meta, plans: PlanEntry[], bodyRadius: number, hospital = false) {
  const requestFor = (plan: string): LayersRequest => ({
    plan_id: plan,
    res: gridRes(plans.find((p) => p.id === plan)?.area),
    body_radius: bodyRadius,
    layer_params: {},
  })
  const request = requestFor(DEMO_PLAN)
  const layers = prefetch('layers', request, () => api.layers(request))
  // the lines after the layers: they need the same engine, and the server takes one request at a time
  const lines = layers.then(() =>
    Promise.all(
      meta.layers.flatMap((l) => {
        if (!l.lines) return []
        const req = { ...request, layer: l.name, count: l.lines.count, seed: 0 }
        return [prefetch('lines', req, () => api.lines(req))]
      }),
    ),
  )
  void lines.catch(() => {}) // the demo fetches as usual instead
  // the hospital last, so the demo plan's steps never queue behind it
  if (hospital && plans.some((p) => p.id === HOSPITAL_PLAN)) {
    const ward = requestFor(HOSPITAL_PLAN)
    void lines
      .catch(() => {})
      .then(() => prefetch('layers', ward, () => api.layers(ward)))
      .then(() => prefetchSight(ward.res))
      .catch(() => {})
  }
  const cast = [...new Set(CAST.map((p) => p.type))].map((t): [UserTypeId, number] => [t, heightOf(t)])
  void import('../components/MannequinView').catch(() => {})
  void import('../mannequin/viewer').then((m) => m.prepareMannequins(cast)).catch(() => {})
  if (hospital) prepareFigures(cast) // the demo opened: behind its title sheet
}

/** The nurse station example's answers (script.ts SIGHT_PEOPLE, ADR 0151, 0152), asked for as the workbench
 *  will ask (sense/walk.ts walkRequest; the nurse's eyes from its figure as sense/gaze.ts casts them): on the
 *  ward, then on its revision (its drawing and change first, so its file is read once), the patient's routes
 *  and the nurse's view at the desk; kept in the client and on the server. The view from where the demo drags
 *  the nurse is not: a drag lands where the pointer lets go, and a view takes a few ms once the plan is read. */
async function prefetchSight(res: number) {
  const [{ posture }, { figureEyes }] = await Promise.all([
    import('../mannequin/poses'),
    import('../mannequin/planFigure'),
  ])
  const ids = SIGHT_PEOPLE.map((_, i) => i)
  const at = SIGHT_PEOPLE.map((q) => ({ x: q.x, y: q.y, heading: q.heading, value: 0 }))
  const nurse = SIGHT_PEOPLE[1]
  const h = heightOf(nurse.type)
  const eyes = figureEyes(nurse.type, h, nurse.pose ? posture(nurse.type, h, nurse.pose) : null)
  const req = (plan: string) =>
    walkRequest(
      plan,
      res,
      sightCheck(ids, 'walk'),
      at,
      SIGHT_PEOPLE.map((q) => radiusOf(q.type)),
    )
  for (const plan of [HOSPITAL_PLAN, OPEN_PLAN]) {
    if (plan === OPEN_PLAN) await fetchRevision(HOSPITAL_PLAN, OPEN_PLAN)
    const walk = req(plan)
    if (walk) await fetchWalk(walk) // builds the plan's context on the layers' grid, for the view after it
    await prefetchViews(plan, [eyeFrame(1, at[1], eyes)])
  }
}

// what the first Generate and the first plan figures would otherwise build on the main thread as the cursor
// plays (ADR 0150), built one piece per idle moment instead, while the demo's title sheet is up: the household's
// mannequins for its postures and for its plan figures (~0.1 s each), and the plan figures' painters for the
// flat and for the hospital's smaller figures (~0.4 s each: a WebGL context, its shaders; the hospital's people
// are the household's types). Each once per page.
const prepared = new Set<string>()
function prepareFigures(cast: [UserTypeId, number][]) {
  void Promise.all([import('../mannequin/poses'), import('../mannequin/planFigure')])
    .then(([poses, plan]) => {
      const tasks: [string, () => unknown][] = []
      for (const [t, h] of cast) tasks.push([`posture ${t} ${h}`, () => poses.preparePosture(t, h)])
      for (const [t, h] of cast) tasks.push([`figure ${t} ${h}`, () => plan.preparePlanFigure(t, h)])
      for (const px of [plan.PLAN_FIGURE_PX, LARGE_FIGURE_PX])
        tasks.push([`painter ${px}`, () => plan.preparePlanFigure(...cast[0], px)])
      const todo = tasks.filter(([k]) => !prepared.has(k))
      for (const [k] of todo) prepared.add(k)
      const next = (i: number) => {
        if (i >= todo.length) return
        idle(async () => {
          try {
            await todo[i][1]()
          } catch {
            // built when first wanted instead
          }
          next(i + 1)
        })
      }
      next(0)
    })
    .catch(() => {})
}
const idle = (f: () => void) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 200)
