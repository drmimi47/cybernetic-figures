/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PILOT_HREF } from '../src/brand'
import { drawnPoses, mixField, POSES, renderOf, reportedOf, SITE_POSE, STYLES, typeCounts, weightsOf, type DemoData } from '../src/demo/data'
import { ORDER } from '../src/pages/order'
import { CODE_STATUSES, LENSES, reportOf, tagOf, type Reported } from '../src/perceive/reports'
import { DEMO_COPY } from '../src/sections/demoCopy'
import { LOOKS } from '../src/sections/renderStyles'
import { BODIES } from '../src/three/body'
import { POSES as SITE_POSES } from '../src/three/poses'

/** The demo window (sections/Demo.tsx, demo/): where it stands on the page and what leads to it, the data it shows
 *  (public/data/demo.json, scripts/export_demo.py: v1's live-demo flat, its household and two v1 Populate runs on it),
 *  that its readouts are the Perceive window's, its words, and the small-screen placeholder. */

const SITE = resolve(__dirname, '..')
const ROOT = resolve(SITE, '..')
const read = (p: string) => readFileSync(resolve(SITE, p), 'utf8')
const demo = JSON.parse(read('public/data/demo.json')) as DemoData
type Household = {
  plan_id: string
  brief: string
  plan: unknown
  people: { type: string; pose: string; height: number; x: number; y: number; heading: number; render: string; phrase: string }[]
}
const household = JSON.parse(read('public/data/household.json')) as Household
/** a figure as the inspector reports it: with the flat's door openings (DemoApp.tsx `openings`) */
const asShown = (run: DemoData['runs'][number], i: number): Reported => ({ ...reportedOf(run, i), openings: demo.plan.doors.map((d) => d.width ?? null) })

type V1Reader = {
  readBrief: (b: string) => { people: { type: string; pose: string; aid: boolean }[]; notes: string[] }
  summarise: (people: { type: string; pose: string; aid: boolean }[]) => string
}
const reader = () => import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'web/src/brief.ts')).href) as Promise<V1Reader>

describe('the demo on the page', () => {
  it('stands right after the walk-through, as the "now you try" (placement C)', () => {
    const keys = ORDER.map((s) => s.key)
    expect(keys).toContain('demo')
    expect(keys[keys.indexOf('demo') - 1]).toBe('walk')
  })

  it('is where the call to action leads, in the nav, the closing and the footer', () => {
    expect(PILOT_HREF).toBe('/#demo')
    const section = read('src/sections/Demo.tsx')
    expect(section).toMatch(/anchorOf\('demo'\)/)
    for (const f of ['src/components/Nav.tsx', 'src/sections/Closing.tsx', 'src/components/Footer.tsx']) expect(read(f), f).toMatch(/to\(PILOT_HREF/)
    // the footer keeps its mail link either way
    expect(read('src/components/Footer.tsx')).toMatch(/href=\{`mailto:\$\{CONTACT_EMAIL\}`\}/)
  })

  it('shows only a greyed placeholder below its narrowest screen, with one line asking for a larger one', () => {
    const section = read('src/sections/Demo.tsx')
    expect(section).toMatch(/export const DEMO_MIN_PX = 900\b/)
    expect(section).toMatch(/<DemoStage small=\{!wide\} \/>/)
    expect(read('src/demo/DemoStage.tsx')).toMatch(/\{DEMO_COPY\.small\}/)
    expect(DEMO_COPY.small).toBe('Open on a larger screen to try it.')
    // the app's code is loaded only when wide enough and near
    expect(section).toMatch(/lazy\(\(\) => import\('\.\.\/demo\/DemoApp'\)\)/)
    expect(section).toMatch(/wide && near \?/)
    // the stage greyed: a dark stage with the sheet and the pill, greyed out
    expect(read('src/sections/demo.css')).toMatch(/\.ws\.is-small[^{]*\{[^}]*filter: grayscale\(1\)/)
  })
})

describe("demo.json: v1's live-demo flat and its runs", () => {
  it("is v1's live-demo flat, as household.json has it, with its two layers", () => {
    expect(demo.plan_id).toBe('swiss/swiss_8af7d4bf82')
    expect(demo.plan_id).toBe(household.plan_id)
    expect(demo.plan).toEqual(household.plan)
    expect(demo.layers.map((l) => [l.name, l.influence, l.src])).toEqual([
      ['path_activity', 1, '/data/demo_path_activity.png'],
      ['exterior_visibility', 0.75, '/data/demo_exterior_visibility.png'],
    ])
    for (const l of demo.layers) expect(() => read(`public${l.src}`)).not.toThrow()
    // the flat's two entrance doors (its exterior doors)
    expect(demo.entrances).toEqual(demo.plan.doors.flatMap((d, i) => (d.exterior ? [i] : [])))
    expect(demo.entrances).toHaveLength(2)
  })

  it('has three briefs, each with the shape of v1 output: placements, types, poses, heights and Sense readings', () => {
    expect(demo.runs.map((r) => [r.id, r.placed])).toEqual([
      ['sunday', 'household'],
      ['dinner', 'populate'],
      ['visit', 'populate'],
    ])
    for (const run of demo.runs) {
      expect(run.people.length, run.id).toBe(run.read)
      expect(run.seed === undefined, run.id).toBe(run.placed === 'household')
      for (const p of run.people) {
        for (const k of ['x', 'y', 'h', 'value', 'height'] as const) expect(Number.isFinite(p[k]), `${run.id} ${k}`).toBe(true)
        const [x0, y0, x1, y1] = demo.plan.bounds
        expect(p.x).toBeGreaterThanOrEqual(x0)
        expect(p.x).toBeLessThanOrEqual(x1)
        expect(p.y).toBeGreaterThanOrEqual(y0)
        expect(p.y).toBeLessThanOrEqual(y1)
        expect(BODIES[p.type], p.type).toBeDefined()
        expect(['child', 'teenager', 'adult', 'elderly']).toContain(p.v1.type)
        expect(POSES.map((x) => x.id)).toContain(p.v1.pose)
        expect(p.type === 'wheelchair').toBe(p.v1.aid)
        expect(p.sense.eye).toHaveLength(3)
        expect(p.sense.eye[2]).toBeCloseTo(p.sense.eye_height, 2)
        expect(p.sense.readings.map((r) => r.measure)).toEqual(expect.arrayContaining(['view_depth', 'floor_seen']))
        expect(p.sense.sights.length).toBeGreaterThan(0)
        expect(p.sense.sights.length).toBeLessThanOrEqual(6)
        expect(p.sense.in_view).toBeGreaterThanOrEqual(p.sense.sights.filter((s) => s.kind === 'figure').length)
        // the flat's one check: its entrance doors (no desk, no benches)
        expect(Object.keys(p.sense.checks)).toEqual(['entrance'])
        // nothing of the clinic's
        for (const s of p.sense.sights) expect(s.label).not.toMatch(/bench|desk|front entrance/)
        // no door or counter the figure stands at counts as a sight
        for (const s of p.sense.sights) if (s.kind !== 'figure' && s.kind !== 'wall') expect(s.d, `${run.id} ${s.label}`).toBeGreaterThanOrEqual(0.6)
      }
    }
  })

  it("the first brief is the live demo's household: its brief, where its author placed each, and each one's render", () => {
    const sunday = demo.runs[0]
    expect(sunday.brief).toBe(household.brief)
    expect(sunday.people).toHaveLength(household.people.length)
    sunday.people.forEach((p, i) => {
      const h = household.people[i]
      expect(p.x).toBeCloseTo(h.x, 3)
      expect(p.y).toBeCloseTo(h.y, 3)
      expect(p.h).toBeCloseTo(h.heading, 3)
      expect([p.v1.type, p.v1.pose, p.phrase]).toEqual([h.type, h.pose, h.phrase])
      expect(p.height).toBeCloseTo(h.height, 3)
      expect(p.render).toBe(h.render)
    })
    // the other runs are Populate's, and have no renders
    for (const run of demo.runs.slice(1)) for (const p of run.people) expect(p.render).toBeUndefined()
  })

  it('the wheelchair run places everyone at the wheelchair clearance, as v1 does', () => {
    for (const run of demo.runs.filter((r) => r.placed === 'populate'))
      expect(run.body_radius).toBeCloseTo(run.people.some((p) => p.v1.aid) ? 0.381 : 0.2413, 4)
    expect(demo.runs.some((r) => r.people.some((p) => p.v1.aid))).toBe(true)
  })

  it("the status bar's counts are the run's", () => {
    for (const run of demo.runs) {
      const counts = typeCounts(run)
      expect(counts.reduce((a, c) => a + c.n, 0)).toBe(run.people.length)
      for (const c of counts) expect(c.n).toBe(run.people.filter((p) => p.type === c.type).length)
      expect(counts.every((c) => c.n > 0)).toBe(true)
    }
    expect(typeCounts(demo.runs[0]).map((c) => `${c.label} ${c.n}`)).toEqual(['Adult 2', 'Elderly 1', 'Teenager 1', 'Child 1'])
  })
})

describe("the briefs are ones v1's reader reads", () => {
  it('reads each into exactly the people placed, with no notes', async () => {
    const { readBrief, summarise } = await reader()
    for (const run of demo.runs) {
      const r = readBrief(run.brief)
      expect(r.notes, run.id).toEqual([])
      expect(r.people.length, run.id).toBe(run.people.length)
      expect(summarise(r.people)).toBe(run.summary)
      r.people.forEach((p, i) => {
        expect(run.people[i].v1, `${run.id} ${i}`).toEqual({ type: p.type, pose: p.pose, aid: p.aid })
      })
    }
  })

  it("the first is v1's live demo's own brief (web/src/demo/script.ts BRIEF)", () => {
    const script = readFileSync(resolve(ROOT, 'web/src/demo/script.ts'), 'utf8')
    expect(script).toContain(demo.runs[0].brief)
  })
})

describe("the inspector's readouts", () => {
  it("are the Perceive window's (perceive/reports.ts), built from each figure's own sightlines", () => {
    const app = read('src/demo/DemoApp.tsx')
    expect(app).toMatch(/import \{[^}]*\breportOf\b[^}]*\} from '\.\.\/perceive\/reports'/)
    expect(read('src/demo/planCanvas.ts')).toMatch(/import \{[^}]*tagOf[^}]*\} from '\.\.\/perceive\/reports'/)
    for (const run of demo.runs) {
      run.people.forEach((p, i) => {
        const rep = reportOf(reportedOf(run, i))
        expect(rep.n).toBe(i + 1)
        expect(rep.who).toBe(BODIES[p.type].label)
        expect(rep.eyes).toBe(`${p.sense.eye_height.toFixed(2)} m`)
        // the flat has no benches: no SEAT reading
        expect(rep.stats.map((s) => s.key)).toEqual(['view', 'room', 'people'])
        expect(rep.flag.text).toMatch(p.sense.checks.entrance === null ? /^Both entrance doors out of sight$/ : /^An entrance door in sight, \d+\.\d m$/)
        expect(rep.stats[2].value).toBe(String(p.sense.in_view))
        // a dwelling: SIA 500 or no code, never the clinic's US codes, and no PASS (no clause is met by a reading here)
        for (const l of LENSES) {
          const c = reportOf(asShown(run, i), l.id).code
          expect(CODE_STATUSES).toContain(c.status)
          expect(c.status, `${run.id} ${i} ${l.id}`).not.toBe('PASS')
          expect(c.text).not.toMatch(/IBC|ADA/)
          if (c.status === 'TO CHECK') expect(c.text).toMatch(/^SIA 500, dwellings: usable door width 0\.80 m; the (entrance )?door \d+\.\d m off opens \d\.\d\d m/)
        }
        expect(['check', 'clear']).toContain(rep.flag.tone)
        for (const s of p.sense.sights) expect(tagOf(s)).toMatch(/ \d+\.\d m$/)
      })
    }
  })
})

describe('the pose and the style', () => {
  it("maps v1's poses onto the site's lay figure", () => {
    // walking is the gait cycle (three/crowd.ts), not a held pose
    for (const p of POSES) if (SITE_POSE[p.id] !== 'walk') expect(SITE_POSES[SITE_POSE[p.id] as keyof typeof SITE_POSES], p.id).toBeDefined()
    expect(SITE_POSE.walk).toBe('walk')
  })

  it("draws a figure only from v1's render of it: a household member, in its own pose", () => {
    const [sunday, dinner] = demo.runs
    for (const p of sunday.people) {
      expect(renderOf(p, p.v1.pose)).toBe(p.render)
      expect(drawnPoses(p)).toEqual([p.v1.pose])
      for (const q of POSES) if (q.id !== p.v1.pose) expect(renderOf(p, q.id)).toBeNull()
      // its render and its styles are on the site
      expect(() => read(`public/renders/${p.render}.png`)).not.toThrow()
      for (const s of ['sketch', 'poche']) expect(() => read(`public/renders/styles/${p.render}.${s}.png`)).not.toThrow()
    }
    for (const p of dinner.people) expect(drawnPoses(p)).toEqual([])
    for (const s of STYLES) expect(LOOKS.map((l) => l.id)).toContain(s)
  })
})

describe('the layers', () => {
  it("shows the field as the shown layers' mean weighted by influence, and nothing when none is shown", () => {
    const a = [1, 0, 0.5]
    const b = [0, 1, 0.5]
    const w = weightsOf([
      { influence: 1, shown: true },
      { influence: 0.75, shown: true },
    ])
    expect(w).toEqual([1, 0.75])
    const out = mixField([a, b], w)!
    expect(out[0]).toBeCloseTo(1 / 1.75, 5)
    expect(out[1]).toBeCloseTo(0.75 / 1.75, 5)
    expect(out[2]).toBeCloseTo(0.5, 5)
    expect(
      weightsOf([
        { influence: 1, shown: false },
        { influence: 0.75, shown: true },
      ]),
    ).toEqual([0, 0.75])
    expect(mixField([a, b], [0, 0])).toBeNull()
  })

  it("draws them through v1's ramp (web/src/colormap.ts): its stops, its rounding, its opacity", async () => {
    type V1Colormap = { gradientCss: string; stackOpacity: (w: number[]) => number; combineValues: (v: number[], w: number[]) => number }
    const v1 = (await import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'web/src/colormap.ts')).href)) as V1Colormap
    const { LAYER_RAMP, paintRamp, rampCss, rampLut, stackOpacity } = await import('../src/demo/ramp')
    // the same stops: black at 0, white at 1, as v1 writes its scale bar
    expect(rampCss()).toBe(v1.gradientCss)
    expect(LAYER_RAMP).toEqual([
      { at: 0, color: '#000000' },
      { at: 1, color: '#ffffff' },
    ])
    // v1's grey level for a value: round(clamp(v) * 255), on every channel
    const lut = rampLut()
    for (let k = 0; k < 256; k++) expect([lut[k * 3], lut[k * 3 + 1], lut[k * 3 + 2]], String(k)).toEqual([k, k, k])
    const vals = [0, 0.1, 0.5, 0.502, 1, 1.4, -0.2]
    const region = [1, 1, 1, 1, 1, 1, 0]
    const out = new Uint8ClampedArray(vals.length * 4)
    paintRamp(vals, region, out, lut)
    vals.forEach((v, i) => {
      const g = Math.round(Math.min(1, Math.max(0, v)) * 255)
      expect([...out.slice(i * 4, i * 4 + 4)], String(v)).toEqual(region[i] ? [g, g, g, 255] : [out[i * 4], out[i * 4 + 1], out[i * 4 + 2], 0])
    })
    // the layers laid as sheets of their influence each: v1's opacity, a hidden layer counting as none
    for (const w of [[1, 0], [0.75], [0, 1], [0.5, 0.75], [0, 0], [1, 1]]) expect(stackOpacity(w), w.join()).toBeCloseTo(v1.stackOpacity(w), 12)
    // and mixed as v1 mixes them (its mean weighted by influence), here by data.ts mixField
    for (const w of [[1, 0.75], [0.5, 0.25], [0, 1]]) expect(mixField([[0.2], [0.9]], w)![0], w.join()).toBeCloseTo(v1.combineValues([0.2, 0.9], w), 6)
  })

  it('draws no contour lines (v1 draws none) and smooths the cells as it scales them, never blocks', () => {
    const canvas = read('src/demo/planCanvas.ts')
    const v1 = readFileSync(resolve(ROOT, 'web/src/colormap.ts'), 'utf8')
    expect(v1).not.toMatch(/contour/i)
    expect(canvas).not.toMatch(/contour|graphite|Math\.floor\(v(alues\[[^\]]+\])? \* 10\)/i)
    expect(canvas).toMatch(/paintRamp\(this\.mixed, floor, this\.heatData\.data, this\.lut\)/)
    expect(canvas).toMatch(/ctx\.imageSmoothingEnabled = true\s*ctx\.imageSmoothingQuality = 'high'\s*ctx\.globalAlpha = this\.heatAlpha/)
    // the layer images are v1's own grid (1" cells), not a coarser lattice
    for (const l of demo.layers) expect(demo.field.res, l.name).toBeCloseTo(0.0254, 6)
  })

  it('never moves the figures: the plan takes the field and the people apart', () => {
    const app = read('src/demo/DemoApp.tsx')
    expect(app).toMatch(/pc\.setField\(f\.values, f\.floor, weightsOf\(layers\)\)/)
    expect(app).toMatch(/pc\.setPeople\(run\.people/)
  })
})

describe('the window as it works now: a brief to place, one style for all, nothing fetched but its data', () => {
  const app = read('src/demo/DemoApp.tsx')
  const DEMO_SOURCES = ['src/demo/DemoApp.tsx', 'src/demo/data.ts', 'src/demo/field.ts', 'src/demo/populate.ts', 'src/demo/sight.ts', 'src/demo/live.ts', 'src/demo/poseEdit.ts', 'src/demo/gl.ts', 'src/demo/planFigures.ts', 'src/demo/planCanvas.ts', 'src/demo/poseView.ts', 'src/demo/senseWorker.ts', 'src/demo/senseQueue.ts', 'src/demo/history.ts', 'src/demo/route.ts', 'src/demo/plans.ts', 'src/demo/icons.tsx', 'src/demo/DemoStage.tsx', 'src/demo/fullscreen.ts', 'src/demo/layout.ts', 'src/demo/ramp.ts', 'src/demo/PerceiveLog.tsx', 'src/demo/classic/ClassicApp.tsx']

  // src/demo/brief.ts is left out: it is v1's reader line for line (tests/demo_live.test.ts holds it to v1's), its word
  // lists naming people ("partner") and activities ("fetching") a brief may hold, and it calls nothing

  it("has no brief chips: a pill holding v1's live demo's brief, and Populate", () => {
    const pill = app.slice(app.indexOf('function Pill('), app.indexOf('function Who('))
    expect(pill).not.toMatch(/ws-chips|\.chip\b/)
    expect(pill).toMatch(/<textarea/)
    expect(pill).toMatch(/DEMO_COPY\.populate/)
    // the pill opens on the Zurich flat's first brief, the live demo's
    // (typed in as the window first comes into view since 2026-12-09, tests/demo_typing.test.ts)
    expect(app).toMatch(/briefRef\.current = first\.data\.runs\[0\]\.brief/)
    expect(app).not.toMatch(/\{run\.chip\}/)
    const script = readFileSync(resolve(ROOT, 'web/src/demo/script.ts'), 'utf8')
    expect(script).toContain(demo.runs[0].brief)
  })

  it('opens with Path Activity at 90 % and Exterior Visibility at 25 %, the sample plans placed at them', async () => {
    const { DEFAULT_INFLUENCE } = await import('../src/demo/live')
    expect(DEFAULT_INFLUENCE).toEqual({ path_activity: 0.9, exterior_visibility: 0.25 })
    for (const l of demo.layers) expect(DEFAULT_INFLUENCE[l.name], l.name).toBeDefined()
    expect(app).toMatch(/influence: DEFAULT_INFLUENCE\[l\.name\]/)
    // a plan picked keeps the sliders as they stand (they are not reset to the defaults)
    expect(app).toMatch(/layers: keep\?\.layers \?\?/)
    // the sample plans open on v1's Populate run at those influences, so what stands matches the sliders; the Zurich
    // flat on its hand-placed household (its own two Populate runs at v1's workbench defaults)
    const { plans } = JSON.parse(read('public/data/demo/plans.json')) as { plans: { key: string; src: string }[] }
    for (const p of plans.slice(1)) {
      const run = (JSON.parse(read(`public${p.src}`)) as DemoData).runs[0]
      expect([run.placed, run.influence], p.key).toEqual(['populate', DEFAULT_INFLUENCE])
    }
    expect(demo.runs[0].placed).toBe('household')
    expect(read('scripts/export_demo.py')).toMatch(/DEMO_INFLUENCE = \{"path_activity": 0\.9, "exterior_visibility": 0\.25\}/)
  })

  it('draws every figure in one style, switched in the Render panel: Mannequin, Render, Sketch, Poché', () => {
    expect(app).not.toMatch(/function StylePanel|'style'/)
    const panel = app.slice(app.indexOf('function RenderPanel('), app.indexOf('function PosePanel('))
    expect(panel).toMatch(/PLAN_LOOKS\.map/)
    expect(app).toMatch(/\{ id: 'mannequin', name: 'Mannequin' \}/)
    for (const id of ['render', 'sketch', 'poche']) expect(LOOKS.map((l) => l.id)).toContain(id)
    // the plan crossfades to it (planCanvas.ts setLook)
    expect(app).toMatch(/plan\.current\?\.setLook\(look/)
  })

  it('fetches nothing but its own data under /data/: no API, no image model, no other host', () => {
    for (const f of DEMO_SOURCES) {
      const text = read(f)
      for (const m of text.matchAll(/\bfetch\(\s*(['"`])([^'"`]*)\1/g)) expect(m[2], f).toMatch(/^\/data\//)
      // a file named by the data (a sample plan's) is fetched only once it is held to /data/ in the same file
      for (const m of text.matchAll(/\bfetch\(\s*([^'"`\s)]+)\)/g)) {
        const name = m[1].replace(/[.$]/g, (c) => `\\${c}`)
        expect(text, `${f}: fetch(${m[1]})`).toMatch(new RegExp(`!${name}\\.startsWith\\('/data/'\\)[^\\n]*\\) throw `))
      }
      expect(text, f).not.toMatch(/https?:\/\/|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\/api\//)
    }
  })

  it('and none of the banned words in the sources that work it', () => {
    const BANNED = [/tracked/i, /detected/i, /estimat/i, /exact match/i, /centred/i, /in the project['’]s style/i, /\brain\b/i, /mediapipe/i, /yolo/i, /coming soon/i, /\b(official|certified|partner)\b/i]
    for (const f of DEMO_SOURCES) {
      const text = read(f)
      for (const b of BANNED) expect(text, `${b} in ${f}`).not.toMatch(b)
    }
  })
})

describe("the demo's words", () => {
  const BANNED = [/tracked/i, /detected/i, /estimat/i, /exact match/i, /centred/i, /in the project['’]s style/i, /\brain\b/i, /mediapipe/i, /yolo/i, /coming soon/i, /\b(official|certified|partner)\b/i]
  const UI_BANNED = [...BANNED, /\b(built|tested|proposed)\b/i]

  it("uses none of the site's banned words, in its copy, its data or its readouts", () => {
    const words: string[] = [...Object.values(DEMO_COPY).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)))]
    for (const l of demo.layers) words.push(l.label, l.summary)
    for (const run of demo.runs) {
      words.push(run.chip, run.brief, run.summary)
      run.people.forEach((p, i) => {
        words.push(p.phrase, ...p.sense.sights.map(tagOf))
        for (const l of LENSES) {
          const rep = reportOf(asShown(run, i), l.id)
          words.push(rep.suggest.text, rep.code.text, rep.flag.text, ...rep.stats.map((s) => s.says))
        }
      })
    }
    for (const w of words) for (const b of UI_BANNED) expect(w, `${b} in "${w}"`).not.toMatch(b)
  })

  it('and none in its sources', () => {
    for (const f of ['src/sections/Demo.tsx', 'src/sections/demoCopy.ts', 'src/sections/demo.css', 'src/demo/DemoApp.tsx', 'src/demo/DemoStage.tsx', 'src/demo/data.ts', 'src/demo/planCanvas.ts', 'src/demo/poseView.ts', 'src/demo/plans.ts', 'src/demo/route.ts', 'src/demo/history.ts', 'src/demo/icons.tsx', 'src/demo/classic/ClassicApp.tsx', 'src/demo/classic/classic.css']) {
      const text = read(f)
      for (const b of BANNED) expect(text, `${b} in ${f}`).not.toMatch(b)
    }
  })

  it('infers no activity or intention: the readouts say what is in sight and how far', () => {
    for (const run of demo.runs)
      run.people.forEach((_, i) => {
        for (const l of LENSES) {
          const r = reportOf(asShown(run, i), l.id)
          const text = `${r.flag.text} ${r.code.text} ${r.suggest.text}`
          expect(text).not.toMatch(/\b(wants?|intends?|waiting for|looking for|tries|trying|compliant|compliance)\b/i)
          // the brief's activity words never reach the report
          expect(text).not.toMatch(/\b(talk\w*|play\w*|read(s|ing)?|dinner|visit\w*|sunday|friday|saturday)\b/i)
        }
      })
  })
})

describe("the Perceive tab's lens", () => {
  it('has a lens for every figure, and every lens finds a good spot or nothing to change in each brief', () => {
    const app = read('src/demo/DemoApp.tsx')
    expect(app).toMatch(/LENSES\.map\(\(l\) => \(\{ id: l\.id/)
    expect(app).toMatch(/reportOf\(\{ \.\.\.reportedOf\(run, i, doors\), openings \}, lens\)/)
    for (const run of demo.runs)
      for (const l of LENSES) {
        const tones = run.people.map((_, i) => reportOf(asShown(run, i), l.id).suggest.tone)
        expect(tones.filter((t) => t !== 'change').length, `${run.id} ${l.id}`).toBeGreaterThanOrEqual(1)
      }
    // the Sunday household under the default lens: a mix
    const sunday = demo.runs[0].people.map((_, i) => reportOf(asShown(demo.runs[0], i)).suggest.tone)
    expect(sunday).toContain('change')
    expect(sunday.filter((t) => t !== 'change').length).toBeGreaterThanOrEqual(2)
  })

  it("reads a door by its opening only: one narrower than SIA 500's 0.80 m is a change under Accessibility", () => {
    for (const run of demo.runs)
      run.people.forEach((_, i) => {
        const s = reportOf(asShown(run, i), 'access').suggest
        const w = s.text.match(/opens (\d\.\d\d) m/)
        if (w) expect(s.tone, `${run.id} ${i}: ${s.text}`).toBe(Number(w[1]) < 0.8 ? 'change' : 'keep')
      })
  })
})
