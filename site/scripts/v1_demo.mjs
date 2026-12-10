/** v1's own code, run for the demo window's briefs, for export_demo.py (which calls it): who v1's brief reader reads
 *  from each brief (web/src/brief.ts `readBrief`, ADR 0117: people, types, an activity word to a pose, a wheelchair),
 *  said as v1's workbench says it once read (`summarise`), and, for each type and pose read, the posed mannequin's eyes
 *  as v1's Sense step casts them (web/src/mannequin/planFigure.ts `figureEyes`: the posed head's eyes, line of sight
 *  and top, in the figure's own frame: +z the way it faces, +x its left, +y up), at the type's height
 *  (web/src/userTypes.ts `heightOf`). Prints one JSON document.
 *
 *      node site/scripts/v1_demo.mjs <web> '<["brief", ...]>'
 *
 *  As v1_household.mjs: v1's modules import one another without extensions, as Vite resolves them, so a resolve hook
 *  adds them; the mannequin library starts loading a texture when imported, which asks for `document`, so a stand-in
 *  answers (nothing here draws). */

import { register } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const HOOKS = `
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export async function resolve(spec, ctx, next) {
  if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL && ctx.parentURL.startsWith('file:')) {
    const url = new URL(spec, ctx.parentURL)
    const file = fileURLToPath(url)
    if (!/\\.[cm]?[jt]s$/.test(file)) for (const ext of ['.ts', '.js']) if (existsSync(file + ext)) return next(url.href + ext, ctx)
  }
  return next(spec, ctx)
}`
register('data:text/javascript,' + encodeURIComponent(HOOKS))
const stub = () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => null })
globalThis.document ??= { createElementNS: stub, createElement: stub }

const web = path.resolve(process.argv[2] ?? 'web')
const briefs = JSON.parse(process.argv[3] ?? '[]')
const load = (rel) => import(pathToFileURL(path.join(web, rel)).href)
const { readBrief, summarise } = await load('src/brief.ts')
const { posture } = await load('src/mannequin/poses.ts')
const { figureCache } = await load('src/mannequin/figure.ts')
const { eyesOf } = await load('src/mannequin/head.ts')
const { heightOf } = await load('src/userTypes.ts')

const r4 = (v) => Math.round(v * 1e4) / 1e4
const figures = figureCache('arctic', 4)
/** v1's figureEyes (planFigure.ts), without its painter: the mannequin of `type` at `height`, in `pose` (null: its rest) */
function figureEyes(type, height, pose) {
  const { fig, rest } = figures.get(type, height)
  fig.posture = pose ?? rest
  fig.updateMatrixWorld(true)
  const { at, gaze, up } = eyesOf(fig)
  fig.posture = rest
  return { at: at.toArray().map(r4), gaze: gaze.toArray().map(r4), up: up.toArray().map(r4) }
}

const eyes = {}
const read = briefs.map((brief) => {
  const { people, notes } = readBrief(brief)
  for (const p of people) {
    const height = heightOf(p.type)
    const key = `${p.type}|${p.pose}|${p.aid ? 1 : 0}`
    // v1's Automatic Populate: a wheelchair user keeps the default posture (App.tsx `autoPopulate`)
    eyes[key] ??= { type: p.type, pose: p.pose, aid: p.aid, height, ...figureEyes(p.type, height, p.aid ? null : posture(p.type, height, p.pose)) }
  }
  return { brief, people: people.map((p) => ({ ...p, height: heightOf(p.type) })), notes, summary: summarise(people) }
})

// every type in every pose the reader deals, for the demo window's Populate and its Pose list (site/src/demo/sight.ts
// works out a figure's view in the browser from these eyes, turned to its heading and set on its spot)
const TYPES = ['child', 'teenager', 'adult', 'elderly']
const POSES = ['stand', 'walk', 'reach', 'read', 'crouch', 'talk']
const heights = {}
for (const type of TYPES) {
  const height = heightOf(type)
  heights[type] = height
  for (const pose of POSES) {
    const key = `${type}|${pose}|0`
    eyes[key] ??= { type, pose, aid: false, height, ...figureEyes(type, height, posture(type, height, pose)) }
  }
}

console.log(JSON.stringify({ read, eyes, heights }))
