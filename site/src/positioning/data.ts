import { NAME } from '../brand'

/** Where it stands (sections/Positioning.tsx): the author's reading, 0 to 10, of 30 tools and the product on nine
 *  criteria, for one job, putting people into architectural drawings (checked Dec 2026). Ported from the positioning
 *  prototype (v1-plane.html, 2026-12-04). A reading listed in a tool's `aim` is a goal, not yet a measured fact. */

export type CritKey = 'plan' | 'people' | 'sight' | 'control' | 'speed' | 'ease' | 'afford' | 'finish' | 'flow'

export interface Criterion {
  key: CritKey
  /** the reading's name in a dot's label and the hidden table */
  name: string
  /** a one-word name */
  short: string
  /** the axis's ends: 0 and 10 */
  lo: string
  hi: string
}

export const CRITERIA: readonly Criterion[] = [
  { key: 'plan', name: 'Reads the drawing', short: 'Drawing', lo: 'Blind to the drawing', hi: 'Reads the drawing' },
  { key: 'people', name: 'The project’s people', short: 'People', lo: 'Stock people', hi: 'The project’s people' },
  { key: 'sight', name: 'What people see', short: 'Sight', lo: 'No view', hi: 'Each one’s view' },
  { key: 'control', name: 'Control', short: 'Control', lo: 'Fixed result', hi: 'Fully editable' },
  { key: 'speed', name: 'Time per drawing', short: 'Speed', lo: 'Hours to days', hi: 'Seconds' },
  { key: 'ease', name: 'Skill needed', short: 'Ease', lo: 'Needs an expert', hi: 'Anyone can use it' },
  { key: 'afford', name: 'Cost', short: 'Cost', lo: 'Enterprise licence', hi: 'Free' },
  { key: 'finish', name: 'Image finish', short: 'Finish', lo: 'Diagram', hi: 'Photoreal' },
  { key: 'flow', name: 'Movement and egress', short: 'Flow', lo: 'Static', hi: 'Crowd flow, egress' },
]

export type Kind = 'us' | 'cutout' | 'lib3d' | 'ai' | 'crowd' | 'ergo' | 'vis' | 'gen'

export const KINDS: Record<Kind, string> = {
  us: 'Project-specific entourage',
  cutout: 'Cut-out library',
  lib3d: '3D people in a renderer',
  ai: 'AI image tool',
  crowd: 'Crowd simulation',
  ergo: 'Human factors',
  vis: 'Visibility analysis',
  gen: 'Plan generator',
}

export interface Tool {
  id: string
  /** in the tooltip */
  name: string
  /** by its dot, wide */
  label: string
  /** by its dot, on a phone */
  short: string
  kind: Kind
  /** one line, in the tooltip */
  one: string
  /** the nine readings, in CRITERIA's order */
  s: readonly number[]
  /** readings that are goals */
  aim?: readonly CritKey[]
}

export const US = 'figurant'

const T = (
  id: string,
  name: string,
  label: string,
  short: string,
  kind: Kind,
  one: string,
  s: number[],
  aim?: CritKey[],
): Tool => (aim ? { id, name, label, short, kind, one, s, aim } : { id, name, label, short, kind, one, s })

export const TOOLS: readonly Tool[] = [
  T(US, NAME, NAME, NAME, 'us', 'Reads the plan and places the brief’s people where a body could stand.', [9, 9, 9, 10, 8, 9.5, 7, 5, 3], ['speed', 'ease', 'afford']),
  T('skalgubbar', 'Skalgubbar', 'Skalgubbar', 'Skalgubbar', 'cutout', 'Free photographed people with real character, the go-to for student collages.', [1, 3, 0, 0.83, 3, 9.45, 10, 6, 0]),
  T('nonscandinavia', 'Nonscandinavia', 'Nonscandinavia', 'Nonscandinavia', 'cutout', 'A wider range of people than most free sets.', [1, 4, 0, 0.53, 3, 9.14, 9, 6, 0]),
  T('packs', 'Paid cut-out packs', 'Cut-out packs', 'Cut-out packs', 'cutout', 'Stylised, high-resolution sets that suit a board’s mood.', [1, 3, 0, 0, 3, 9.5, 7, 7, 0]),
  T('compositing', 'Hand compositing', 'Hand compositing', 'Compositing', 'cutout', 'Total control: a skilled hand can match any brief, light and style.', [2, 5, 0, 8.91, 1, 0.86, 6, 8, 0]),
  T('cosmos', 'Chaos Cosmos', 'Chaos Cosmos', 'Cosmos', 'lib3d', 'Render-ready 3D people inside V-Ray and Enscape, lit with the scene.', [4, 3, 0, 5.6, 6, 6.8, 6, 9, 1]),
  T('lumion', 'Lumion', 'Lumion', 'Lumion', 'lib3d', 'Fast, atmospheric stills and films with animated people.', [4, 3, 0, 4.5, 6, 7, 5, 9, 2]),
  T('twinmotion', 'Twinmotion', 'Twinmotion', 'Twinmotion', 'lib3d', 'Free for small practices and students, with animated characters and crowds.', [4, 3, 0, 4.6, 6, 7.7, 9, 8, 3]),
  T('renderpeople', 'RenderPeople', 'RenderPeople', 'RenderPeople', 'lib3d', 'Scanned, photoreal people, posed or rigged.', [3, 4, 0, 5.6, 5, 4.5, 5, 10, 1]),
  T('anima', 'anima', 'anima', 'anima', 'lib3d', 'Animated crowds of 4D people along paths in 3ds Max, Cinema 4D and Unreal.', [4, 3, 0, 5.7, 5, 5.5, 7, 9, 4]),
  T('rpc', 'Revit RPC people', 'Revit RPC people', 'Revit RPC', 'lib3d', 'Lives in the BIM model, so one person shows in plan, section and render.', [5, 2, 0, 5.5, 6, 7.56, 8, 4, 0]),
  T('midjourney', 'Midjourney', 'Midjourney', 'Midjourney', 'ai', 'Mood and atmosphere in seconds.', [0, 4, 0, 3.4, 8, 9.23, 8, 9, 0]),
  T('controlnet', 'Stable Diffusion + ControlNet', 'ControlNet', 'ControlNet', 'ai', 'Open and free: follows a drawing’s lines and runs on your own machine.', [4, 4, 0, 6, 6, 2.9, 9, 8, 0]),
  T('firefly', 'Firefly Generative Fill', 'Firefly', 'Firefly', 'ai', 'Adds a person to an existing render in seconds, lit to match.', [1, 5, 0, 3.74, 8, 8.56, 6, 8, 0]),
  T('veras', 'Veras', 'Veras', 'Veras', 'ai', 'Renders straight from the Revit, SketchUp or Rhino view.', [5, 3, 0, 4, 8, 8, 7, 8, 0]),
  T('lookx', 'LookX', 'LookX', 'LookX', 'ai', 'Architecture-tuned models, sketch to render, with custom studio styles.', [3, 3, 0, 3.8, 8, 6.9, 7, 8, 0]),
  T('mnml', 'mnml.ai', 'mnml.ai', 'mnml.ai', 'ai', 'Polishes renders and turns sketches into images, with a free tier.', [3, 3, 0, 4.57, 8, 8.77, 7, 8, 0]),
  T('massmotion', 'MassMotion', 'MassMotion', 'MassMotion', 'crowd', 'The reference for stations and stadia: flow, density and level of service.', [8, 4, 1, 5.6, 2, 2, 2, 2, 10]),
  T('legion', 'LEGION', 'LEGION', 'LEGION', 'crowd', 'Industry-standard pedestrian modelling for transport hubs and events.', [8, 4, 1, 6.2, 2, 1.6, 1, 2, 10]),
  T('pathfinder', 'Pathfinder', 'Pathfinder', 'Pathfinder', 'crowd', 'Egress modelling for fire engineers, wheelchair and bed evacuation included.', [8, 5, 1, 6.22, 3, 3.63, 4, 3, 9]),
  T('anylogic', 'AnyLogic', 'AnyLogic', 'AnyLogic', 'crowd', 'Couples pedestrians with process and queue models.', [6, 4, 0, 7.2, 2, 2, 3, 2, 9]),
  T('viswalk', 'PTV Viswalk', 'PTV Viswalk', 'Viswalk', 'crowd', 'Pedestrians and vehicles in one model.', [7, 4, 0, 6.5, 2, 2.3, 2, 3, 9]),
  T('unreal', 'Unreal + MetaHuman', 'Unreal + MetaHuman', 'MetaHuman', 'crowd', 'Cinematic crowds of photoreal MetaHumans.', [4, 5, 2, 9.31, 2, 1.29, 8, 10, 5]),
  T('jack', 'Siemens Jack', 'Siemens Jack', 'Siemens Jack', 'ergo', 'Body-size populations that test reach, fit and view.', [3, 9, 8, 9.99, 2, 0.5, 1, 2, 2]),
  T('ramsis', 'RAMSIS', 'RAMSIS', 'RAMSIS', 'ergo', 'The automotive standard for occupant posture, reach and vision.', [2, 9, 7, 8.23, 2, 1.82, 1, 2, 1]),
  T('depthmapx', 'depthmapX', 'depthmapX', 'depthmapX', 'vis', 'Free, open and rigorous: visibility graphs, isovists and space syntax.', [8, 0, 8, 4.6, 5, 3, 10, 2, 3]),
  T('isovist', 'Isovist_App', 'Isovist_App', 'Isovist_App', 'vis', 'Free point, path and region isovists.', [7, 0, 7, 3.9, 6, 5.5, 10, 3, 1]),
  T('forma', 'Autodesk Forma', 'Forma', 'Forma', 'gen', 'Early massing with live daylight, wind and noise analysis.', [8, 1, 1, 4.5, 7, 6, 4, 4, 1]),
  T('testfit', 'TestFit', 'TestFit', 'TestFit', 'gen', 'Site feasibility in seconds: units, parking and yield.', [8, 0, 0, 6.2, 9, 5.8, 2, 3, 1]),
  T('finch', 'Finch3D', 'Finch3D', 'Finch3D', 'gen', 'Floor-plan layouts that adapt in seconds, with code checks.', [9, 0, 0, 6.7, 8, 6.4, 5, 3, 1]),
  T('hypar', 'Hypar', 'Hypar', 'Hypar', 'gen', 'Programme-driven space planning, laid out from rules.', [9, 1, 0, 7.3, 7, 5.5, 7, 3, 1]),
]

/** The chart's pair, fixed: skill needed across, control up (the author's choice, 2026-12-04). The other seven
 *  criteria stay in the data; the layout takes any pair, and the tests lay out all of them. */
export const AXES: Axes = { x: 'ease', y: 'control' }

export interface Axes {
  x: CritKey
  y: CritKey
}

export const CRIT: Readonly<Record<CritKey, Criterion & { i: number }>> = Object.fromEntries(
  CRITERIA.map((c, i) => [c.key, { ...c, i }]),
) as Record<CritKey, Criterion & { i: number }>

export const BY_ID: ReadonlyMap<string, Tool> = new Map(TOOLS.map((t) => [t.id, t]))

/** A tool's reading on one criterion. */
export const val = (t: Tool, k: CritKey) => t.s[CRIT[k].i]

/** Whether a tool's reading on one criterion is a goal. */
export const isAim = (t: Tool, k: CritKey) => !!t.aim && t.aim.includes(k)

/** What a dot says to a screen reader on the pair shown. */
export const reading = (t: Tool, ax: Axes) => {
  const one = (k: CritKey) => `${CRIT[k].name}: ${val(t, k)} of 10${isAim(t, k) ? ', an aim' : ''}.`
  return `${t.name}, ${KINDS[t.kind].toLowerCase()}. ${one(ax.x)} ${one(ax.y)}`
}
