/** v1's own code, run for the live demo's household, for export_household.py (which calls it): the demo's plan, brief,
 *  style and hand-placed household (web/src/demo/script.ts), the people v1's brief reader reads from the brief
 *  (web/src/brief.ts), and each one's mannequin posed as v1 poses it (web/src/mannequin/poses.ts `posture`): the
 *  posture record the render cache keys by, the named joint angles of the posed figure, where its joints are, its line
 *  of sight (web/src/mannequin/head.ts `eyesOf`), and its plan figure's square (web/src/mannequin/planView.ts). Prints
 *  one JSON document.
 *
 *      node site/scripts/v1_household.mjs [web]
 *
 *  v1's modules import one another without extensions, as Vite resolves them; a resolve hook adds them here. The
 *  mannequin library starts loading a texture when imported, which asks for `document`: a stand-in answers (the image
 *  never loads; nothing here draws). */

import { readFileSync } from 'node:fs'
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
const load = (rel) => import(pathToFileURL(path.join(web, rel)).href)
const THREE = await load('node_modules/three/build/three.module.js')
const demo = await load('src/demo/script.ts')
const { readBrief } = await load('src/brief.ts')
const { POSES, posture } = await load('src/mannequin/poses.ts')
const { figureCache } = await load('src/mannequin/figure.ts')
const { planView } = await load('src/mannequin/planView.ts')
const { eyesOf } = await load('src/mannequin/head.ts')
const { heightOf } = await load('src/userTypes.ts')

// the household's own appearance notes are the demo script's, not exported: read from its source
const source = readFileSync(path.join(web, 'src/demo/script.ts'), 'utf8')
const notesText = /const DEMO_NOTES[^=]*=\s*(\{[^}]*\})/.exec(source)?.[1]
if (!notesText) throw new Error('DEMO_NOTES not found in web/src/demo/script.ts')
const DEMO_NOTES = Function(`return (${notesText})`)()

/** the named angles v1's mannequin exposes (mannequin.js: README.md), read back from the posed figure */
const ANGLES = {
  torso: ['bend', 'tilt', 'turn'],
  head: ['nod', 'tilt', 'turn'],
  l_arm: ['raise', 'straddle', 'turn'],
  r_arm: ['raise', 'straddle', 'turn'],
  l_elbow: ['bend'],
  r_elbow: ['bend'],
  l_wrist: ['bend', 'tilt', 'turn'],
  r_wrist: ['bend', 'tilt', 'turn'],
  l_leg: ['raise', 'straddle', 'turn'],
  r_leg: ['raise', 'straddle', 'turn'],
  l_knee: ['bend'],
  r_knee: ['bend'],
  l_ankle: ['bend', 'tilt', 'turn'],
  r_ankle: ['bend', 'tilt', 'turn'],
}
/** the joints whose places are read (m, the figure's own frame: feet on y = 0, facing +z, its left +x): each limb's
 *  pivots from the shoulder or hip down (l_arm and l_leg are the shoulder and the hip) */
const JOINTS = [
  'pelvis',
  'torso',
  'neck',
  'head',
  'l_arm',
  'r_arm',
  'l_elbow',
  'r_elbow',
  'l_wrist',
  'r_wrist',
  'l_leg',
  'r_leg',
  'l_knee',
  'r_knee',
  'l_ankle',
  'r_ankle',
]

const r1 = (v) => Math.round(v * 10) / 10
const r3 = (v) => Math.round(v * 1000) / 1000
const figures = figureCache('arctic', 4)
const people = readBrief(demo.BRIEF).people.map((p, i) => {
  const height = heightOf(p.type)
  const pose = posture(p.type, height, p.pose)
  const { fig, rest } = figures.get(p.type, height)
  fig.posture = pose ?? rest
  fig.updateMatrixWorld(true)
  const angles = {}
  for (const [joint, names] of Object.entries(ANGLES)) {
    angles[joint] = {}
    for (const n of names) angles[joint][n] = r1(fig[joint][n] ?? 0)
  }
  const at = {}
  for (const j of JOINTS) {
    const v = fig[j].getWorldPosition(new THREE.Vector3())
    at[j] = [r3(v.x), r3(v.y), r3(v.z)]
  }
  const { half } = planView(new THREE.Box3().setFromObject(fig))
  const { gaze } = eyesOf(fig)
  fig.posture = rest
  return {
    row: i,
    phrase: p.phrase,
    type: p.type,
    pose: p.pose,
    aid: p.aid,
    note: DEMO_NOTES[i] ?? '',
    height,
    at: demo.HOUSEHOLD_AT?.[i] ?? null,
    posture: pose ? pose.data : null,
    angles,
    joints: at,
    gaze: [r3(gaze.x), r3(gaze.y), r3(gaze.z)],
    half,
  }
})

console.log(
  JSON.stringify({
    plan: demo.DEMO_PLAN,
    brief: demo.BRIEF,
    style: demo.DEMO_STYLE,
    cast: demo.CAST,
    poses: POSES,
    people,
  }),
)
