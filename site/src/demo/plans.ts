/** The new demo window's sample plans and its sheet (demo/DemoApp.tsx; the Compose panel picks a plan, no upload):
 *  public/data/demo/plans.json (scripts/export_demo.py `listed`) lists the Zurich flat and three more Swiss Dwellings
 *  flats of other shapes, each with its files; and the sheet the plan is drawn on, paper space as Rhino's Layout or
 *  AutoCAD's paper space has it: the drawing alone at a true scale (1:50, 1:100, 1:200) with an even margin round it.
 *  Kept free of components and of three.js, so the tests can read it. Paper in mm, plan in m. */

export type PlanShape = 'wide' | 'square' | 'portrait'

export interface SamplePlan {
  key: string
  plan_id: string
  /** the picker's name for it, and its place where it is known */
  name: string
  place: string | null
  /** m2: its rooms' floors less the walls, balconies and loggias left out */
  area: number
  /** rooms other than corridors, baths and stores */
  rooms: number
  shape: PlanShape
  /** m: its size as the window turns it (its main walls across and up the screen) */
  w: number
  h: number
  /** its walls as one SVG path in a 100-unit box (y down), for the picker's thumbnail */
  outline: string
  /** its files under /data/ */
  src: string
  field: string
}

export const PLANS_SRC = '/data/demo/plans.json'

let loaded: Promise<SamplePlan[]> | null = null
/** The sample plans, the Zurich flat first. */
export const loadPlans = () => (loaded ??= fetch('/data/demo/plans.json').then(async (r) => ((await r.json()) as { plans: SamplePlan[] }).plans))

/** the drawing scales the Compose panel offers (1:n), the one the window opens at */
export const SCALES = [50, 100, 200] as const
export type Scale = (typeof SCALES)[number]
export const SCALE_DEFAULT: Scale = 100

/** mm on the paper: the even margin round the drawing. The sheet holds the drawing only (the author, 2026-12-09): no
 *  title strip, no names or numbers on it; the plan's name, place, area and scale are the Compose panel's. */
export const SHEET = { margin: 14 } as const

export interface Sheet {
  /** mm: the paper's size */
  w: number
  h: number
  /** mm from the paper's top left: the plan's box (its walls' extent) */
  plan: { x: number; y: number; w: number; h: number }
}

/** The sheet a plan `w` x `h` m (as turned) is drawn on at 1:`scale`: the drawing with an even margin round it, so the
 *  paper takes the drawing's own shape. Pure. */
export function sheetOf(w: number, h: number, scale: number): Sheet {
  const pw = (w * 1000) / scale
  const ph = (h * 1000) / scale
  const m = SHEET.margin
  return { w: pw + 2 * m, h: ph + 2 * m, plan: { x: m, y: m, w: pw, h: ph } }
}

/** The sheet's box in the plan's turned frame (m: u across the screen, v up it), given the walls' box there. */
export function sheetBox(box: { u0: number; v0: number; u1: number; v1: number }, scale: number): { u0: number; v0: number; u1: number; v1: number; sheet: Sheet } {
  const sheet = sheetOf(box.u1 - box.u0, box.v1 - box.v0, scale)
  const k = scale / 1000
  // the paper's top left, in m of the turned frame
  const left = box.u0 - sheet.plan.x * k
  const top = box.v1 + sheet.plan.y * k
  return { u0: left, v0: top - sheet.h * k, u1: left + sheet.w * k, v1: top, sheet }
}

/** a plan's line on the picker: its floor area (its shape is the thumbnail's to show) */
export const planLine = (p: Pick<SamplePlan, 'area'>) => `${p.area} m²`
