import { NAME } from '../brand'

/** Where it stands (sections/Positioning.tsx): the author's reading, 0 to 10, of 30 tools and the product on nine
 *  criteria, for one job, putting people into architectural drawings (checked Dec 2026). Ported from the positioning
 *  prototype (v1-plane.html, 2026-12-04). A reading listed in a tool's `aim` is a goal, not yet a measured fact. */

export type CritKey = 'plan' | 'people' | 'sight' | 'control' | 'speed' | 'ease' | 'afford' | 'finish' | 'flow'

export interface Criterion {
  key: CritKey
  /** the select's option, and the reading's name in a dot's label */
  name: string
  /** the option on a phone */
  short: string
  /** the axis's ends: 0 and 10 */
  lo: string
  hi: string
}

export const CRITERIA: readonly Criterion[] = [
  { key: 'plan', name: 'Reads the drawing', short: 'Drawing', lo: 'Blind to the drawing', hi: 'Reads the drawing' },
  { key: 'people', name: 'The project’s people', short: 'People', lo: 'Stock people', hi: 'The project’s people' },
  { key: 'sight', name: 'What people see', short: 'Sight', lo: 'No view', hi: 'Each one’s view' },
  { key: 'control', name: 'Control', short: 'Control', lo: 'Take it or leave it', hi: 'Every figure editable' },
  { key: 'speed', name: 'Time per drawing', short: 'Speed', lo: 'Hours to days', hi: 'Seconds' },
  { key: 'ease', name: 'Skill needed', short: 'Ease', lo: 'Specialist', hi: 'Anyone in the studio' },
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
  T(US, NAME, NAME, NAME, 'us', 'Reads the plan and places the brief’s people where a body could stand.', [9, 9, 9, 8, 8, 7, 7, 5, 3], ['speed', 'ease', 'afford']),
  T('skalgubbar', 'Skalgubbar', 'Skalgubbar', 'Skalgubbar', 'cutout', 'Free photographed people with real character, the go-to for student collages.', [1, 3, 0, 4, 3, 8, 10, 6, 0]),
  T('nonscandinavia', 'Nonscandinavia', 'Nonscandinavia', 'Nonscandinavia', 'cutout', 'A wider range of people than most free sets.', [1, 4, 0, 4, 3, 8, 9, 6, 0]),
  T('packs', 'Paid cut-out packs', 'Cut-out packs', 'Cut-out packs', 'cutout', 'Stylised, high-resolution sets that suit a board’s mood.', [1, 3, 0, 4, 3, 8, 7, 7, 0]),
  T('compositing', 'Hand compositing', 'Hand compositing', 'Compositing', 'cutout', 'Total control: a skilled hand can match any brief, light and style.', [2, 5, 0, 9, 1, 4, 6, 8, 0]),
  T('cosmos', 'Chaos Cosmos', 'Chaos Cosmos', 'Cosmos', 'lib3d', 'Render-ready 3D people inside V-Ray and Enscape, lit with the scene.', [4, 3, 0, 5, 6, 7, 6, 9, 1]),
  T('lumion', 'Lumion', 'Lumion', 'Lumion', 'lib3d', 'Fast, atmospheric stills and films with animated people.', [4, 3, 0, 5, 6, 7, 5, 9, 2]),
  T('twinmotion', 'Twinmotion', 'Twinmotion', 'Twinmotion', 'lib3d', 'Free for small practices and students, with animated characters and crowds.', [4, 3, 0, 5, 6, 7, 9, 8, 3]),
  T('renderpeople', 'RenderPeople', 'RenderPeople', 'RenderPeople', 'lib3d', 'Scanned, photoreal people, posed or rigged.', [3, 4, 0, 6, 5, 5, 5, 10, 1]),
  T('anima', 'anima', 'anima', 'anima', 'lib3d', 'Animated crowds of 4D people along paths in 3ds Max, Cinema 4D and Unreal.', [4, 3, 0, 6, 5, 5, 7, 9, 4]),
  T('rpc', 'Revit RPC people', 'Revit RPC people', 'Revit RPC', 'lib3d', 'Lives in the BIM model, so one person shows in plan, section and render.', [5, 2, 0, 3, 6, 8, 8, 4, 0]),
  T('midjourney', 'Midjourney', 'Midjourney', 'Midjourney', 'ai', 'Mood and atmosphere in seconds.', [0, 4, 0, 2, 8, 8, 8, 9, 0]),
  T('controlnet', 'Stable Diffusion + ControlNet', 'ControlNet', 'ControlNet', 'ai', 'Open and free: follows a drawing’s lines and runs on your own machine.', [4, 4, 0, 6, 6, 2, 9, 8, 0]),
  T('firefly', 'Firefly Generative Fill', 'Firefly', 'Firefly', 'ai', 'Adds a person to an existing render in seconds, lit to match.', [1, 5, 0, 4, 8, 8, 6, 8, 0]),
  T('veras', 'Veras', 'Veras', 'Veras', 'ai', 'Renders straight from the Revit, SketchUp or Rhino view.', [5, 3, 0, 4, 8, 8, 7, 8, 0]),
  T('lookx', 'LookX', 'LookX', 'LookX', 'ai', 'Architecture-tuned models, sketch to render, with custom studio styles.', [3, 3, 0, 4, 8, 7, 7, 8, 0]),
  T('mnml', 'mnml.ai', 'mnml.ai', 'mnml.ai', 'ai', 'Polishes renders and turns sketches into images, with a free tier.', [3, 3, 0, 3, 8, 8, 7, 8, 0]),
  T('massmotion', 'MassMotion', 'MassMotion', 'MassMotion', 'crowd', 'The reference for stations and stadia: flow, density and level of service.', [8, 4, 1, 6, 2, 2, 2, 2, 10]),
  T('legion', 'LEGION', 'LEGION', 'LEGION', 'crowd', 'Industry-standard pedestrian modelling for transport hubs and events.', [8, 4, 1, 6, 2, 2, 1, 2, 10]),
  T('pathfinder', 'Pathfinder', 'Pathfinder', 'Pathfinder', 'crowd', 'Egress modelling for fire engineers, wheelchair and bed evacuation included.', [8, 5, 1, 6, 3, 4, 4, 3, 9]),
  T('anylogic', 'AnyLogic', 'AnyLogic', 'AnyLogic', 'crowd', 'Couples pedestrians with process and queue models.', [6, 4, 0, 7, 2, 2, 3, 2, 9]),
  T('viswalk', 'PTV Viswalk', 'PTV Viswalk', 'Viswalk', 'crowd', 'Pedestrians and vehicles in one model.', [7, 4, 0, 6, 2, 2, 2, 3, 9]),
  T('unreal', 'Unreal + MetaHuman', 'Unreal + MetaHuman', 'MetaHuman', 'crowd', 'Cinematic crowds of photoreal MetaHumans.', [4, 5, 2, 9, 2, 1, 8, 10, 5]),
  T('jack', 'Siemens Jack', 'Siemens Jack', 'Siemens Jack', 'ergo', 'Body-size populations that test reach, fit and view.', [3, 9, 8, 8, 2, 2, 1, 2, 2]),
  T('ramsis', 'RAMSIS', 'RAMSIS', 'RAMSIS', 'ergo', 'The automotive standard for occupant posture, reach and vision.', [2, 9, 7, 8, 2, 2, 1, 2, 1]),
  T('depthmapx', 'depthmapX', 'depthmapX', 'depthmapX', 'vis', 'Free, open and rigorous: visibility graphs, isovists and space syntax.', [8, 0, 8, 5, 5, 3, 10, 2, 3]),
  T('isovist', 'Isovist_App', 'Isovist_App', 'Isovist_App', 'vis', 'Free point, path and region isovists.', [7, 0, 7, 4, 6, 5, 10, 3, 1]),
  T('forma', 'Autodesk Forma', 'Forma', 'Forma', 'gen', 'Early massing with live daylight, wind and noise analysis.', [8, 1, 1, 5, 7, 6, 4, 4, 1]),
  T('testfit', 'TestFit', 'TestFit', 'TestFit', 'gen', 'Site feasibility in seconds: units, parking and yield.', [8, 0, 0, 6, 9, 6, 2, 3, 1]),
  T('finch', 'Finch3D', 'Finch3D', 'Finch3D', 'gen', 'Floor-plan layouts that adapt in seconds, with code checks.', [9, 0, 0, 6, 8, 6, 5, 3, 1]),
  T('hypar', 'Hypar', 'Hypar', 'Hypar', 'gen', 'Programme-driven space planning, laid out from rules.', [9, 1, 0, 7, 7, 5, 7, 3, 1]),
]

/** The pair the chapter opens on: skill needed across, control up (the author's choice, 2026-12-04). */
export const DEFAULT_AXES: Axes = { x: 'ease', y: 'control' }

export interface Axes {
  x: CritKey
  y: CritKey
}

/** The cube (sections/Positioning.tsx): skill needed across and control up, fixed; the reader picks the depth. */
export interface Axes3 extends Axes {
  z: CritKey
}

/** The depth the cube opens on: what people see. Of the seven, it and the project's people are the two that leave the
 *  product alone in its corner of the cube (high on all three); sight is the one the product is named for. */
export const DEFAULT_Z: CritKey = 'sight'

/** The depths on offer: every criterion but the two fixed axes, in CRITERIA's order. */
export const DEPTHS: readonly Criterion[] = CRITERIA.filter((c) => c.key !== DEFAULT_AXES.x && c.key !== DEFAULT_AXES.y)

/** A corner's name, one or two lines: top left, top right, bottom left, bottom right. */
export interface Quads {
  tl: readonly string[]
  tr: readonly string[]
  bl: readonly string[]
  br: readonly string[]
}

/** The pairs whose corners have written names (wide, and on a phone); any other pair names its corners from its
 *  axes' ends. Keyed `across/up`. */
export const WRITTEN_QUADS: Readonly<Record<string, { wide: Quads; phone: Quads }>> = {
  'ease/control': {
    wide: {
      tl: ['Every figure editable,', 'by a specialist'],
      tr: ['Every figure editable,', 'by anyone in the studio'],
      bl: ['A specialist’s tool,', 'hard to change'],
      br: ['Anyone can use it,', 'hard to change'],
    },
    phone: {
      tl: ['Every figure editable,', 'by a specialist'],
      tr: ['Every figure editable,', 'by anyone'],
      bl: ['A specialist’s tool,', 'hard to change'],
      br: ['Anyone can use it,', 'hard to change'],
    },
  },
  'plan/people': {
    wide: {
      tl: ['Specific people,', 'blind to the plan'],
      tr: ['The project’s people,', 'placed by its drawing'],
      bl: ['Stock people,', 'placed by hand'],
      br: ['Reads the plan,', 'nobody in it'],
    },
    phone: {
      tl: ['Specific people,', 'blind to the plan'],
      tr: ['Its people,', 'in its drawing'],
      bl: ['Stock people,', 'placed by hand'],
      br: ['Reads the plan,', 'nobody in it'],
    },
  },
}

export const CRIT: Readonly<Record<CritKey, Criterion & { i: number }>> = Object.fromEntries(
  CRITERIA.map((c, i) => [c.key, { ...c, i }]),
) as Record<CritKey, Criterion & { i: number }>

export const BY_ID: ReadonlyMap<string, Tool> = new Map(TOOLS.map((t) => [t.id, t]))

/** A tool's reading on one criterion. */
export const val = (t: Tool, k: CritKey) => t.s[CRIT[k].i]

/** Whether a tool's reading on one criterion is a goal. */
export const isAim = (t: Tool, k: CritKey) => !!t.aim && t.aim.includes(k)

/** One reading in words: "Skill needed: 7 of 10, an aim." */
export const readingOf = (t: Tool, k: CritKey) => `${CRIT[k].name}: ${val(t, k)} of 10${isAim(t, k) ? ', an aim' : ''}.`

/** What a dot says to a screen reader on the axes shown (the depth too, on the cube). */
export const reading = (t: Tool, ax: Axes & { z?: CritKey }) =>
  `${t.name}, ${KINDS[t.kind].toLowerCase()}. ${readingOf(t, ax.x)} ${readingOf(t, ax.y)}${ax.z ? ' ' + readingOf(t, ax.z) : ''}`

/** The chapter's notes under the chart. */
export const FOOTNOTE =
  'Positions are the author’s reading of each tool for one job, putting people into architectural drawings. Checked Dec 2026.'
export const AIM_NOTE = `A hollow ${NAME} marks an aim, not yet a measured fact.`
