/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { reportedOf, type DemoData } from '../src/demo/data'
import { decodeField, fitsAt, type FieldJson } from '../src/demo/field'
import { chordOf, emptyHistory, HISTORY_MAX, record, redo, undo } from '../src/demo/history'
import { planLine, SCALES, sheetBox, sheetOf, SHEET, type SamplePlan } from '../src/demo/plans'
import { clearLine, fitNear, headingAlong, pointAlong, wayAhead, wayTo } from '../src/demo/route'
import { BODY_RADIUS_OF } from '../src/demo/live'
import { reportOf } from '../src/perceive/reports'
import { DEMO_COPY } from '../src/sections/demoCopy'
import { HOW_COPY } from '../src/sections/howCopy'
import { PLUGINS } from '../src/sections/pluginsCopy'

/** The demo window's new face (2026-12-09: demo/DemoApp.tsx, demo/DemoStage.tsx, sections/demo.css): the rail of six
 *  plugins and their panels, the prompt pill, undo and redo (demo/history.ts), the sheet at a true scale per plan
 *  (demo/plans.ts), the walk's way (demo/route.ts), the sample plans' export (public/data/demo/, scripts/export_demo.py)
 *  and the classic window kept on the dev server only (?demo=classic). */

const SITE = resolve(__dirname, '..')
const read = (p: string) => readFileSync(resolve(SITE, p), 'utf8')
const app = read('src/demo/DemoApp.tsx')
const stage = read('src/demo/DemoStage.tsx')
const section = read('src/sections/Demo.tsx')
const css = read('src/sections/demo.css')
const { plans, source } = JSON.parse(read('public/data/demo/plans.json')) as { source: string; plans: SamplePlan[] }
const dataOf = (p: SamplePlan) => JSON.parse(read(`public${p.src}`)) as DemoData
const fieldOf = (p: SamplePlan) => decodeField(JSON.parse(read(`public${p.field}`)) as FieldJson)
/** a slice of the app's source: from one function to the next */
const at = (name: string) => {
  const k = app.search(new RegExp(`function ${name}[(<]`))
  if (k < 0) throw new Error(`no function ${name} in DemoApp.tsx`)
  return k
}
const fn = (from: string, to: string) => app.slice(at(from), at(to))

describe('the rail', () => {
  it("holds the six plugins in the site's order (How it works' steps): Compose, Populate, Pose, Animate, Perceive, Render", () => {
    const order = HOW_COPY.steps.flatMap((s) => s.plugins)
    expect(order).toEqual(['compose', 'populate', 'pose', 'animate', 'perceive', 'render'])
    expect(stage).toMatch(/export const RAIL: readonly PluginId\[\] = HOW_COPY\.steps\.flatMap\(\(s\) => s\.plugins\)/)
    for (const id of order) expect(PLUGINS.find((p) => p.id === id), id).toBeDefined()
    // each a button named by its plugin, opening its panel; the open one pressed in a round light
    expect(app).toMatch(/RAIL\.map\(\(id, k\) =>/)
    expect(app).toMatch(/aria-label=\{NAME\[id\]\}/)
    expect(app).toMatch(/aria-expanded=\{on\}/)
    expect(app).toMatch(/className=\{`ws-rail__btn\$\{on \? ' is-on' : ''\}`\}/)
    expect(css).toMatch(/\.ws-rail__btn\.is-on\s*\{[^}]*border-radius|\.ws-rail__btn\s*\{[^}]*border-radius: 50%/)
    // a click again closes it, Esc closes it and gives the focus back to its icon, the arrow keys walk the rail
    expect(app).toMatch(/setPanel\(\(p\) => \(p === id \? null : id\)\)/)
    expect(app).toMatch(/e\.key === 'Escape' && panel/)
    expect(app).toMatch(/e\.key === 'ArrowDown' \? 1 : e\.key === 'ArrowUp' \? -1 : 0/)
    // its name on hover or focus, frosted
    expect(css).toMatch(/\.ws-rail__btn:hover \.ws-tip,\s*\.ws-rail__btn:focus-visible \.ws-tip\s*\{[^}]*opacity: 1/)
  })

  it('opens a panel for each, and those that work on a figure ask for one when none is selected', () => {
    for (const id of ['compose', 'populate', 'pose', 'animate', 'perceive', 'render']) expect(app, id).toMatch(new RegExp(`panel === '${id}'`))
    expect(app).toMatch(/const NEEDS_FIGURE: readonly PluginId\[\] = \['pose', 'animate', 'perceive'\]/)
    expect(DEMO_COPY.pickOne).toBe('Click a figure on the plan.')
    // Compose: the plans and the scale; Populate: the layers and Again
    const compose = fn('ComposePanel', 'Seg')
    expect(compose).toMatch(/plans\.map/)
    expect(compose).toMatch(/SCALES\.map/)
    const populate = fn('PopulatePanel', 'LensPick')
    for (const k of ['DEMO_COPY.again', 'onClick={onAgain}', 'data.layers.map', 'type="range"', '<EyeIcon']) expect(populate, k).toContain(k)
    // the layers sit under Populate (they weigh where it places), not under Compose
    expect(compose).not.toMatch(/layers/)
    // Animate: the walk's readout; Perceive: the report as the agent's log (the lens in its head); Pose: the player
    // (tests/demo_pose.test.ts)
    expect(fn('AnimatePanel', 'RenderPanel')).toMatch(/DEMO_COPY\.walking/)
    expect(fn('PerceivePanel', 'AnimatePanel')).toMatch(/<PerceiveLog r=\{rep\} \/>/)
    expect(fn('PosePanel', 'PlanArea')).toMatch(/new PoseView\(gl, canvas, \{ turning: false, halfH: POSE_HALF_H, lookY: POSE_LOOK_Y \}\)/)
  })

  it('reads at a glance: the plugin’s name over its controls, no line restating it, no facts nobody acts on', () => {
    // no line under a panel's title (2026-12-09 cleaning pass): the title and the controls say what it is for
    expect('panel' in DEMO_COPY).toBe(false)
    expect(app).not.toMatch(/ws-panel__lead/)
    expect(css).not.toMatch(/ws-panel__lead/)
    // Compose: no labels over the thumbnails and the scale, no list of the plan's facts, no shape word on a card
    const compose = fn('ComposePanel', 'Seg')
    expect(compose).not.toMatch(/<Label|SheetFacts|sheetOf/)
    expect(app).not.toMatch(/function SheetFacts/)
    for (const k of ['floorArea', 'planSize', 'sheet']) expect(k in DEMO_COPY, k).toBe(false)
    expect(planLine({ area: 126 })).toBe('126 m²')
    // Populate: the layers and Again, no list of the figures (the author's ask, 2026-12-09: a figure is picked on the
    // plan), no counts by type, no seed shown; Again at the foot, under the layers it places by
    const populate = fn('PopulatePanel', 'LensPick')
    expect(populate).not.toMatch(/typeCounts|ws-counts|ws-seed|DEMO_COPY\.read\b|run\.people\.(length|map)|ws-figs|ws-fig\b|DEMO_COPY\.figures|onPick/)
    for (const k of ['seed', 'asPlaced']) expect(k in DEMO_COPY, k).toBe(false)
    expect(populate.indexOf('className="ws-btn ws-btn--again"')).toBeGreaterThan(populate.indexOf('</ul>'))
    expect(css).not.toMatch(/\.ws-figs|\.ws-fig\b|\.ws-label-row/)
    // a figure is still picked on the plan
    expect(app).toMatch(/onPick=\{select\}/)
    // a figure's line is its number and type (its height and eyes are not acted on here; eyes are Perceive's)
    expect(fn('Who', 'ComposePanel')).not.toMatch(/height|eye_height|fmtFtIn/)
    // Pose: the hint in the view's foot; no line for a wheelchair user
    expect(fn('PosePanel', 'PlanArea')).toMatch(/<span className="ws-pose__hint" aria-hidden="true">/)
    expect(app).not.toMatch(/Seated in a wheelchair/)
    // Animate: one line of help before a walk, in the readout's place
    expect(fn('AnimatePanel', 'RenderPanel')).toMatch(/DEMO_COPY\.walkHint/)
    expect(DEMO_COPY.walkHint).toBe('Click the floor to walk there.')
    // Render: the four styles, no note and no "Drawn as" line
    const render = fn('RenderPanel', 'PosePanel')
    expect(render).not.toMatch(/styleNote|drawnK|ws-drawn|ws-note/)
    expect(app).not.toMatch(/function drawnAs/)
    expect('styleNote' in DEMO_COPY).toBe(false)
  })
})

describe('the opening', () => {
  it('is the drawing with its older person selected (gumball and sightlines), no panel open, the sheet in the stage’s middle', () => {
    expect(app).toMatch(/const \[panel, setPanel\] = useState<PluginId \| null>\(null\)/)
    // the window's first plan opens on its older person (figure 5 on the Zurich flat, since 2026-12-09); a plan picked
    // after it opens on its figure that sees most
    expect(app).toMatch(/const OPENING_TYPE = 'elderly'/)
    expect(app).toMatch(/selected: keep \? openingFigure\(run\) : run\.people\.findIndex\(\(p\) => p\.type === OPENING_TYPE\),/)
    expect(app).toMatch(/const d = docFor\(list\[0\]\.key, first\.data, null\)/)
    // with no panel the fit leaves the rail's room on both sides, so the sheet sits in the stage's middle
    expect(app).toMatch(/const left = at\.current\.panelOpen \? px\('--ws-fit-panel', 392\) : rail/)
    expect(app).toMatch(/const right = at\.current\.panelOpen \? px\('--ws-fit-side', 28\) : rail/)
  })
})

describe('the Perceive panel', () => {
  const data = dataOf(plans[0])
  const run = data.runs[0]

  it("draws the report as the agent's log for the dark panel: READ, CHECK, CODE, SUGGEST in order on one trunk, no LENS branch", async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: PerceiveLog, splitValue } = await import('../src/demo/PerceiveLog')
    const { LENSES } = await import('../src/perceive/reports')
    const tones = new Set<string>()
    for (const l of LENSES)
      run.people.forEach((_, i) => {
        const rep = reportOf(reportedOf(run, i, data.entrances.length), l.id)
        const html = renderToStaticMarkup(createElement(PerceiveLog, { r: rep }))
        expect([...html.matchAll(/class="ws-log__row is-(\w+)/g)].map((m) => m[1])).toEqual(['read', 'check', 'code', 'suggest'])
        expect(html).not.toMatch(/is-lens|>Lens</)
        // the readings as figures, one each; the marks and the status chip as the report has them
        expect(html.match(/class="ws-log__stat"/g)).toHaveLength(rep.stats.length)
        expect(html).toContain(`ws-log__mark is-${rep.flag.tone}`)
        expect(html).toContain(`ws-log__mark is-${rep.suggest.tone}`)
        expect(html).toMatch(new RegExp(`ws-log__chip is-[a-z]+">${rep.code.status}<`))
        tones.add(rep.suggest.tone)
      })
    expect([...tones].sort()).toEqual(['change', 'keep', 'none'])
    expect(splitValue('2.2 m')).toEqual({ n: '2.2', unit: 'm' })
    expect(splitValue('75%')).toEqual({ n: '75', unit: '%' })
    expect(splitValue('2')).toEqual({ n: '2', unit: '' })
    expect(splitValue('none')).toEqual({ n: 'none', unit: '' })
    // drawn as part of the panel: no white slip, no black header bar, the figure's badge and type as Pose's and Animate's
    const panel = fn('PerceivePanel', 'AnimatePanel')
    expect(panel).toMatch(/<Who\s+i=\{i\}\s+person=\{person\}/)
    expect(app).not.toMatch(/ReportTree|perceive\.css|ws-slip|pmsg/)
    expect(css).not.toMatch(/ws-slip|ws-pmsg/)
    // the trunk thin and quiet, from the badge down, the last branch's stopping at its tick
    const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.:-]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`))?.[1] ?? ''
    expect(rule('.ws-log__row::before')).toMatch(/width: 1px/)
    expect(rule('.ws-log__row:last-child::before')).toMatch(/height: var\(--ws-log-tick\)/)
  })

  it('takes the lens from one small menu in its head, not a row of chips; a lens picked is one step of undo', () => {
    expect(app).toMatch(/tools=\{panel === 'perceive' && person \? <LensPick lens=\{doc\.lens\} onLens=\{\(l\) => edit\(\(d\) => \(\{ \.\.\.d, lens: l \}\)\)\} \/> : null\}/)
    expect(fn('Panel', 'Pill')).toMatch(/\{tools\}\s*<button type="button" className="ws-x"/)
    const pick = fn('LensPick', 'PerceivePanel')
    expect(pick).toMatch(/aria-haspopup="menu"/)
    expect(pick).toMatch(/className="ws-menu--lens"/)
    expect(pick).toMatch(/LENSES\.map\(\(l\) => \(\{ id: l\.id, name: l\.name, note: l\.says, on: l\.id === lens \}\)\)/)
    expect(DEMO_COPY.lens).toBe('Lens')
    // the chips are gone, and the panel no longer repeats the lens in the report
    expect(app).not.toMatch(/function Lenses|ws-chips|ws-chip\b/)
    expect(css).not.toMatch(/\.ws-chips?\b/)
    // the menu opens over the panel's content
    expect(css).toMatch(/\.ws-panel__head \{[^}]*position: relative;[^}]*z-index: 2/)
  })

  it("leaves the Plugins section's Perceive window as it was: the boxed tree, LENS its first branch", async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: ReportTree } = await import('../src/sections/ReportTree')
    expect(read('src/sections/PerceiveWindow.tsx')).toMatch(/<ReportTree r=\{r\} brief=\{!open\} \/>/)
    const html = renderToStaticMarkup(createElement(ReportTree, { r: reportOf(reportedOf(run, 0, data.entrances.length)) }))
    expect([...html.matchAll(/class="ptree__row is-(\w+)/g)].map((m) => m[1])).toEqual(['lens', 'read', 'check', 'code', 'suggest'])
  })
})

describe('the panel', () => {
  it('sits beside the rail with its middle on the rail’s: the same room at its top and foot, auto margins, a fixed gap', () => {
    const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.-]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`))?.[1] ?? ''
    const rail = rule('.ws-rail')
    expect(rail).toMatch(/top: 50%/)
    expect(rail).toMatch(/transform: translateY\(-50%\)/)
    const panel = rule('.ws-panel')
    expect(panel).toMatch(/top: var\(--ws-panel-m\)/)
    expect(panel).toMatch(/bottom: var\(--ws-panel-m\)/)
    expect(panel).toMatch(/margin: auto 0/)
    expect(panel).toMatch(/max-height: calc\(100% - 2 \* var\(--ws-panel-m\)\)/)
    expect(panel).toMatch(/left: calc\(var\(--ws-gap\) \+ var\(--ws-rail-w\) \+ var\(--ws-group-gap\)\)/)
    // its height eased as the plugin or its content changes; its body never stretched, so its content's height reads
    expect(panel).toMatch(/transition: height/)
    expect(rule('.ws-panel__body')).toMatch(/flex: 0 1 auto/)
    // one inner padding for the head (and its close button) and the sections
    expect(rule('.ws-panel__head')).toMatch(/padding: var\(--ws-pad\) var\(--ws-pad\) 0/)
    expect(rule('.ws-panel__body')).toMatch(/padding: 2px var\(--ws-pad\) var\(--ws-pad\)/)
    // one panel kept as the plugin changes (not keyed by it), its content keyed so it fades in
    expect(app).toMatch(/<Panel\s+id=\{panel\}\s+onClose=/)
    expect(fn('Panel', 'Pill')).toMatch(/<div className="ws-panel__fill" key=\{id\}>/)
    expect(fn('Panel', 'Pill')).toMatch(/style=\{fit \? \(\{ height: fit\.h, '--ws-panel-m': `\$\{fit\.m\}px` \} as CSSProperties\) : undefined\}/)
    // it hears the pill grow too
    expect(fn('Panel', 'Pill')).toMatch(/if \(pill\) ro\.observe\(pill\)/)
  })

  it('takes its content’s height, held to the room the stage leaves it', async () => {
    const { panelHeight, panelRoom, PANEL_PILL_GAP } = await import('../src/demo/layout')
    expect(panelHeight(412.3, 600)).toBe(413)
    expect(panelHeight(900, 595.6)).toBe(595)
    expect(panelHeight(10, -4)).toBe(0)
    // the same room at top and foot: the inset, or clear of the pill where the pill reaches under the panel
    expect(PANEL_PILL_GAP).toBe(12)
    expect(panelRoom(1080, 380, { left: 640, top: 980 }, 16)).toBe(16)
    expect(panelRoom(755, 380, { left: 284, top: 687 }, 16)).toBe(755 - 687 + 12)
    expect(panelRoom(755, 380, { left: 284, top: 655 }, 16)).toBe(755 - 655 + 12)
    expect(panelRoom(755, 380, null, 16)).toBe(16)
  })
})

describe('the window’s edges', () => {
  it('the rail, the pill, undo and redo and the zoom all stand one inset from the window’s edges', () => {
    const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.-]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`))?.[1] ?? ''
    expect(rule('.ws-history')).toMatch(/top: var\(--ws-gap\);\s*right: var\(--ws-gap\)/)
    expect(rule('.ws-zoom')).toMatch(/right: var\(--ws-gap\);\s*bottom: var\(--ws-gap\);/)
    expect(rule('.ws-rail')).toMatch(/left: var\(--ws-gap\)/)
    expect(rule('.ws-foot')).toMatch(/bottom: var\(--ws-gap\)/)
    // the pill in the stage's middle, not the sheet's
    expect(rule('.ws-foot')).toMatch(/left: 50%/)
    expect(rule('.ws-foot')).toMatch(/transform: translateX\(-50%\)/)
  })
})

describe('full screen', () => {
  it('puts the whole window (its frame) in the browser’s full screen and takes it out, quietly if refused', async () => {
    const { fullElement, toggleFull, watchFull } = await import('../src/demo/fullscreen')
    const calls: string[] = []
    const listeners = new Map<string, () => void>()
    const doc = {
      fullscreenElement: null as unknown,
      exitFullscreen: () => (calls.push('exit'), Promise.resolve()),
      addEventListener: (t: string, f: () => void) => listeners.set(t, f),
      removeEventListener: (t: string) => listeners.delete(t),
    }
    const frame = { requestFullscreen: () => (calls.push('enter'), Promise.reject(new Error('refused'))) }
    // refused: no throw, nothing shown
    expect(() => toggleFull(frame as unknown as Element, doc as never)).not.toThrow()
    expect(calls).toEqual(['enter'])
    // Safari's prefixed call where the plain one is missing
    const old = { webkitRequestFullscreen: () => calls.push('webkit') }
    toggleFull(old as unknown as Element, doc as never)
    expect(calls).toEqual(['enter', 'webkit'])
    // shown: the button takes it out; the change is heard, Esc's too
    let full = false
    const stop = watchFull(() => frame as unknown as Element, (f) => (full = f), doc as never)
    doc.fullscreenElement = frame
    expect(fullElement(doc as never)).toBe(frame)
    listeners.get('fullscreenchange')!()
    expect(full).toBe(true)
    toggleFull(frame as unknown as Element, doc as never)
    expect(calls.at(-1)).toBe('exit')
    doc.fullscreenElement = null
    listeners.get('webkitfullscreenchange')!()
    expect(full).toBe(false)
    stop()
    expect(listeners.size).toBe(0)
  })

  it('is the round button under the zoom, on the window’s frame; the stage fills the screen and the sheet fits again', () => {
    const area = app.slice(at('PlanArea'))
    expect(area).toMatch(/aria-label=\{full \? DEMO_COPY\.leaveFull : DEMO_COPY\.full\}/)
    expect(area).toMatch(/\{full \? <LeaveFullIcon \/> : <FullIcon \/>\}/)
    expect(area).toMatch(/onClick=\{onFull\}/)
    expect(app).toMatch(/closest\('\.demo__frame'\)/)
    expect(app).toMatch(/onFull=\{\(\) => toggleFull\(frameOf\(\)\)\}/)
    expect(app).toMatch(/watchFull\(frameOf, setFull\)/)
    expect(app).toMatch(/className=\{`ws\$\{full \? ' is-full' : ''\}`\}/)
    expect(css).toMatch(/\.ws\.is-full \{[^}]*height: 100%;[^}]*max-height: none;[^}]*aspect-ratio: auto/)
    expect(css).toMatch(/\.demo__frame:fullscreen \{/)
    // into full screen or out: fitted again, panned or zoomed before or not
    expect(area).toMatch(/if \(wasFull\.current === full\) return\s*wasFull\.current = full\s*fitted\.current = true/)
    expect(DEMO_COPY.full).toBe('Full screen')
    expect(DEMO_COPY.leaveFull).toBe('Exit full screen')
  })

  it('stands the window on the paper with a static ground under it, none of it in full screen', () => {
    const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.:()-]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`))?.[1] ?? ''
    // the ground: a pseudo-element behind the frame (its own stacking context), gradients only: no image, no filter
    expect(rule('.demo__frame')).toMatch(/isolation: isolate/)
    expect(rule('.demo__frame')).toMatch(/box-shadow: var\(--demo-lift\)/)
    const ground = rule('.demo__frame::before')
    expect(ground).toMatch(/z-index: -1/)
    expect(ground).toMatch(/pointer-events: none/)
    expect(ground).toMatch(/radial-gradient\(/)
    expect(ground).not.toMatch(/url\(|filter|transform|animation|transition/)
    // Chrome drops a radial gradient sized by calc(): the tiles carry the calc(), the ellipses closest-side
    expect(ground).not.toMatch(/radial-gradient\(\s*calc/)
    // its colours tokens (colour-ready), its reach never past the screen's edge
    expect(ground).toMatch(/var\(--demo-shade\)/)
    expect(ground).toMatch(/var\(--demo-light\)/)
    expect(css).toMatch(/--demo-reach: min\(/)
    // the rim on the window, gone with its box-shadow in full screen
    expect(rule('.ws')).toMatch(/inset 0 1px 0 var\(--demo-rim\)/)
    expect(rule('.ws.is-full')).toMatch(/box-shadow: none/)
    // full screen: no lift, no ground (both the plain and Safari's prefixed selectors)
    for (const fs of [':fullscreen', ':-webkit-full-screen']) {
      expect(css).toMatch(new RegExp(`\\.demo__frame${fs} \\{\\s*box-shadow: none;\\s*\\}`))
      expect(css).toMatch(new RegExp(`\\.demo__frame${fs}::before \\{\\s*display: none;\\s*\\}`))
    }
  })

  it('leaves the fit to 0 (never Ctrl/Cmd+0, the browser’s zoom) and a double-click on the empty floor', () => {
    const key = app.slice(app.indexOf('const onKey = '), app.indexOf("if (e.key === 'Escape' && panel)"))
    expect(key.indexOf('if (withCommand(e)) return')).toBeLessThan(key.indexOf("e.key === '0'"))
    expect(key).toMatch(/fitter\.current\(\)/)
    expect(app).toMatch(/canvas\.addEventListener\('dblclick', twice\)/)
    expect(app).toMatch(/if \(at\.current\.animate \|\| pc\.handleAt\(e\.offsetX, e\.offsetY\) \|\| pc\.pick\(e\.offsetX, e\.offsetY\) >= 0\) return/)
    // the window takes the focus from a click on its stage, so its keys answer
    expect(app).toMatch(/role="region" aria-label=\{DEMO_COPY\.label\} tabIndex=\{-1\}/)
  })
})

describe('the prompt pill', () => {
  const pill = fn('Pill', 'Who')
  it('is the brief and Populate, no more: Enter places them, Shift+Enter breaks the line', () => {
    expect(pill).not.toMatch(/ws-pill__plus|PlusIcon|onPlus/)
    expect(stage).not.toMatch(/ws-pill__plus|PlusIcon/)
    expect(css).not.toMatch(/ws-pill__plus/)
    expect('plus' in DEMO_COPY).toBe(false)
    expect(pill).toMatch(/<textarea/)
    expect(pill).toMatch(/e\.key !== 'Enter' \|\| e\.shiftKey/)
    expect(pill).toMatch(/type="submit"/)
  })

  it('grows with the brief from one line to three, then scrolls with no bar; Populate in its middle throughout', async () => {
    const { boxHeight, PILL_LINES } = await import('../src/demo/layout')
    expect(PILL_LINES).toBe(3)
    // one line (an empty box too), two, three, and past three it holds and scrolls
    expect(boxHeight(28, 20, 8)).toEqual({ h: 28, scrolls: false })
    expect(boxHeight(0, 20, 8)).toEqual({ h: 28, scrolls: false })
    expect(boxHeight(48, 20, 8)).toEqual({ h: 48, scrolls: false })
    expect(boxHeight(68, 20, 8)).toEqual({ h: 68, scrolls: false })
    expect(boxHeight(108, 20, 8)).toEqual({ h: 68, scrolls: true })
    expect(pill).toMatch(/t\.style\.height = '0px'/)
    expect(pill).toMatch(/t\.classList\.toggle\('is-scrolling', scrolls\)/)
    const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.-]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`))?.[1] ?? ''
    // no native bar or arrows, ever
    expect(rule('.ws-pill__box')).toMatch(/overflow-y: hidden/)
    expect(rule('.ws-pill__box')).toMatch(/scrollbar-width: none/)
    expect(css).toMatch(/\.ws-pill__box::-webkit-scrollbar \{\s*display: none/)
    // the box and the button both in the pill's middle; the pill's padding even all round
    expect(rule('.ws-pill')).toMatch(/align-items: center/)
    expect(rule('.ws-pill')).toMatch(/padding: var\(--ws-pill-pad\);/)
    expect(rule('.ws-pill__box')).toMatch(/line-height: var\(--ws-pill-line\)/)
  })

  it('says so above the pill when the brief names no one, and places no one', () => {
    const populate = app.slice(app.indexOf('const onPopulate = '), app.indexOf('const onPlan = '))
    expect(populate).toMatch(/if \(!read\.people\.length\) \{\s*setSaid\(DEMO_COPY\.noOne\)\s*return\s*\}/)
    expect(app).toMatch(/className="ws-said" role="status"/)
  })
})

describe('undo and redo', () => {
  it('step back and forward through the edits, a new one dropping what could be redone', () => {
    let h = emptyHistory<number>()
    let now = 0
    for (const next of [1, 2, 3]) {
      h = record(h, now)
      now = next
    }
    expect(h.past).toEqual([0, 1, 2])
    let r = undo(h, now)!
    expect(r.to).toBe(2)
    ;[h, now] = [r.h, r.to]
    r = undo(h, now)!
    ;[h, now] = [r.h, r.to]
    expect(now).toBe(1)
    expect(h.future).toEqual([2, 3])
    r = redo(h, now)!
    ;[h, now] = [r.h, r.to]
    expect(now).toBe(2)
    // the round trip: back to the start, then forward to the end, as it was
    while ((r = undo(h, now)!)) [h, now] = [r.h, r.to]
    expect(now).toBe(0)
    while ((r = redo(h, now)!)) [h, now] = [r.h, r.to]
    expect(now).toBe(3)
    expect(undo(emptyHistory<number>(), 0)).toBeNull()
    expect(redo(h, now)).toBeNull()
    // an edit after an undo: nothing to redo
    r = undo(h, now)!
    h = record(r.h, r.to)
    expect(h.future).toEqual([])
    // only the last HISTORY_MAX kept
    let long = emptyHistory<number>()
    for (let i = 0; i < HISTORY_MAX + 20; i++) long = record(long, i)
    expect(long.past).toHaveLength(HISTORY_MAX)
    expect(long.past[0]).toBe(20)
  })

  it('answer Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y, and leave the zoom chords to the browser', () => {
    const k = (key: string, m: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...m })
    expect(chordOf(k('z', { ctrlKey: true }))).toBe('undo')
    expect(chordOf(k('z', { metaKey: true }))).toBe('undo')
    expect(chordOf(k('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo')
    expect(chordOf(k('Z', { metaKey: true, shiftKey: true }))).toBe('redo')
    expect(chordOf(k('y', { ctrlKey: true }))).toBe('redo')
    expect(chordOf(k('z'))).toBeNull()
    expect(chordOf(k('z', { ctrlKey: true, altKey: true }))).toBeNull()
    for (const key of ['+', '=', '-', '0']) expect(chordOf(k(key, { ctrlKey: true })), key).toBeNull()
    // the window's keys: undo and redo but in the brief's box, which keeps its own
    expect(app).toMatch(/const chord = chordOf\(e\)/)
    expect(app).toMatch(/t\.closest\('textarea, input\[type="text"\]'\)/)
    // the buttons at the top right
    expect(app).toMatch(/aria-label=\{DEMO_COPY\.undo\}[^>]*disabled=\{!hist\.past\.length\}/)
    expect(app).toMatch(/aria-label=\{DEMO_COPY\.redo\}[^>]*disabled=\{!hist\.future\.length\}/)
  })

  it('cover every edit: Populate, a plan, a move or turn, a bend, a behaviour, a frame, the style, the lens, the layers, a walk', () => {
    // a one-off edit goes through edit(); a drag or a slider through begin(), kept once however long
    expect(app).toMatch(/const onPopulate = [\s\S]*?edit\(\(dd\) => \(\{ \.\.\.dd, seed: dd\.seed \+ 1/)
    expect(app).toMatch(/const onPlan = [\s\S]*?edit\(\(dd\) => docFor\(key, got\.data, dd\)\)/)
    expect(app).toMatch(/const onMove = [\s\S]*?begin\(\)/)
    expect(app).toMatch(/const onSpec = [\s\S]*?begin\(\)/)
    expect(app).toMatch(/const onBehaviour = [\s\S]*?edit\(/)
    expect(app).toMatch(/const onFrame = [\s\S]*?begin\(\)[\s\S]*?else edit\(set\)/)
    expect(app).toMatch(/const onResetPose = [\s\S]*?edit\(/)
    expect(app).toMatch(/const startPlay = [\s\S]*?if \(record\) edit\(\(dd\) => dd\)/)
    expect(app).toMatch(/onLook=\{\(l\) => edit\(/)
    expect(app).toMatch(/onLens=\{\(l\) => edit\(/)
    expect(app).toMatch(/onLayers=\{\(layers, gesture\) => \(gesture \? \(begin\(\)/)
    expect(app).toMatch(/const onSend = [\s\S]*?edit\(\(dd\) => dd\)/)
  })
})

describe('the sample plans (public/data/demo/plans.json)', () => {
  it('are the Zurich flat first, then three more Swiss Dwellings flats of other shapes', () => {
    expect(source).toMatch(/Swiss Dwellings.*CC BY 4\.0/)
    expect(plans.map((p) => p.key)).toEqual(['zurich', 'wide', 'narrow', 'compact'])
    expect(plans[0]).toMatchObject({ plan_id: 'swiss/swiss_8af7d4bf82', src: '/data/demo.json', field: '/data/demo_field.json', place: 'Zurich' })
    expect(new Set(plans.map((p) => p.plan_id)).size).toBe(plans.length)
    // a portrait one and a near-square one among them
    expect(plans.map((p) => p.shape)).toEqual(expect.arrayContaining(['portrait', 'square', 'wide']))
    for (const p of plans) {
      expect(p.plan_id).toMatch(/^swiss\/swiss_[0-9a-f]{10}$/)
      expect(p.src.startsWith('/data/') && p.field.startsWith('/data/')).toBe(true)
      expect(existsSync(resolve(SITE, `public${p.src}`)), p.src).toBe(true)
      expect(existsSync(resolve(SITE, `public${p.field}`)), p.field).toBe(true)
      expect(p.area).toBeGreaterThan(30)
      expect(p.rooms).toBeGreaterThan(1)
      expect(p.outline).toMatch(/^M[\d. -]+L/)
      const r = p.w / p.h
      expect(p.shape).toBe(r < 0.8 ? 'portrait' : r < 1.25 ? 'square' : 'wide')
    }
  })

  it('each holds its plan, its layers, its entrance doors and a run of v1 output, the live demo’s brief placed by Populate', () => {
    const zurich = dataOf(plans[0])
    for (const p of plans) {
      const d = dataOf(p)
      expect(d.plan_id, p.key).toBe(p.plan_id)
      expect(d.layers.map((l) => l.name)).toEqual(['path_activity', 'exterior_visibility'])
      for (const l of d.layers) expect(existsSync(resolve(SITE, `public${l.src}`)), l.src).toBe(true)
      expect(d.entrances.length, p.key).toBeGreaterThanOrEqual(1)
      expect(d.entrances).toEqual(d.plan.doors.flatMap((x, i) => (x.exterior ? [i] : [])))
      expect(d.drawings.length).toBeGreaterThan(0)
      const run = d.runs[0]
      expect(run.people.length).toBe(run.read)
      if (p.key !== 'zurich') {
        expect(d.runs).toHaveLength(1)
        expect([run.placed, run.seed, run.brief]).toEqual(['populate', 0, zurich.runs[0].brief])
      }
      const [x0, y0, x1, y1] = d.plan.bounds
      run.people.forEach((q, i) => {
        expect(q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1, `${p.key} ${i}`).toBe(true)
        expect(q.sense.readings.map((r) => r.measure)).toEqual(expect.arrayContaining(['view_depth', 'floor_seen']))
        expect(Object.keys(q.sense.checks)).toEqual(['entrance'])
        // its report reads, its entrance named as the plan has them (one door, or more)
        const rep = reportOf(reportedOf(run, i, d.entrances.length))
        expect(rep.n).toBe(i + 1)
        if (d.entrances.length === 1) expect(rep.flag.text).toMatch(/^(The entrance door in sight, \d+\.\d m|Entrance door out of sight)$/)
      })
    }
  })

  it('each figure stands where its body fits on its plan', () => {
    for (const p of plans) {
      const f = fieldOf(p)
      const run = dataOf(p).runs[0]
      for (const q of run.people) expect(fitNear(f.fits, BODY_RADIUS_OF[q.type], q.x, q.y), `${p.key} ${q.type}`).not.toBeNull()
    }
  })
})

describe('the sheet', () => {
  it('holds the drawing only: the plan at a true scale with an even margin, the paper the drawing’s own shape', () => {
    for (const p of plans)
      for (const scale of SCALES) {
        const s = sheetOf(p.w, p.h, scale)
        expect(s.plan.w).toBeCloseTo((p.w * 1000) / scale, 6)
        expect(s.plan.h).toBeCloseTo((p.h * 1000) / scale, 6)
        expect([s.plan.x, s.plan.y]).toEqual([SHEET.margin, SHEET.margin])
        expect(s.w).toBeCloseTo(s.plan.w + 2 * SHEET.margin, 6)
        expect(s.h).toBeCloseTo(s.plan.h + 2 * SHEET.margin, 6)
        expect(Object.keys(s).sort()).toEqual(['h', 'plan', 'w'])
      }
    // its proportions follow the plan: the wide flat's sheet lies wide, the narrow flat's stands up, the others near square
    const ratio = (key: string) => {
      const p = plans.find((x) => x.key === key)!
      const s = sheetOf(p.w, p.h, 100)
      return s.w / s.h
    }
    expect(ratio('wide')).toBeGreaterThan(1.3)
    expect(ratio('narrow')).toBeLessThan(0.6)
    for (const k of ['zurich', 'compact']) expect(Math.abs(ratio(k) - 1), k).toBeLessThan(0.1)
    // nothing printed on it: no title strip, no name, area or scale on the paper; the plan's name and area are on its
    // card in the Compose panel, the scale is the switch under them
    const area = app.slice(at('PlanArea'))
    expect(area).toMatch(/<div className="ws-sheet" ref=\{sheetEl\} \/>/)
    expect(app).not.toMatch(/ws-title|barOf/)
    expect(css).not.toMatch(/ws-title|data-strip/)
    const compose = fn('ComposePanel', 'Seg')
    for (const k of ['{p.name}', '{p.place', 'planLine(p)', 'SCALES.map']) expect(compose, k).toContain(k)
  })
  it('lies round the plan in the frame it is drawn, the plan inside its margin', () => {
    const box = { u0: -3, v0: 2, u1: 10.71, v1: 15.39 }
    const b = sheetBox(box, 100)
    expect(b.u0).toBeCloseTo(box.u0 - SHEET.margin / 10, 6)
    expect(b.v1).toBeCloseTo(box.v1 + SHEET.margin / 10, 6)
    expect(b.u1 - b.u0).toBeCloseTo(b.sheet.w / 10, 6)
    expect(b.v1 - b.v0).toBeCloseTo(b.sheet.h / 10, 6)
    // the app lays the sheet under the plan from it, and eases it to a new plan's shape
    expect(app).toMatch(/sheetBox\(pc\.turnedBox\(\), at\.current\.scale\)/)
    expect(app).toMatch(/sheet\.classList\.add\('is-morph'\)/)
    expect(css).toMatch(/\.ws-sheet\.is-morph/)
  })
})

describe("the walk's way (Animate)", () => {
  const p = plans[0]
  const f = fieldOf(p)
  const run = dataOf(p).runs[0]

  it('runs from the figure to the spot by a way its body fits along, no shorter than the straight line', () => {
    let n = 0
    for (const a of run.people)
      for (const b of run.people) {
        if (a === b) continue
        const r = BODY_RADIUS_OF[a.type]
        if (!fitsAt(f.fits, r, b.x, b.y)) continue
        const way = wayTo(f.fits, r, a.x, a.y, b.x, b.y)
        expect(way, `${a.type} to ${b.type}`).not.toBeNull()
        n++
        const pts = way!.points
        expect(pts[0][0]).toBeCloseTo(a.x, 6)
        expect(pts[0][1]).toBeCloseTo(a.y, 6)
        expect(Math.hypot(pts[pts.length - 1][0] - b.x, pts[pts.length - 1][1] - b.y)).toBeLessThan(0.31)
        expect(way!.length + 1e-6).toBeGreaterThanOrEqual(Math.hypot(b.x - a.x, b.y - a.y) - 0.31)
        // every leg but the first (from where it stands) clear for its body
        for (let k = 1; k + 1 < pts.length; k++) expect(clearLine(f.fits, r, pts[k], pts[k + 1]), `leg ${k}`).toBe(true)
        // along it: the end at the end, a heading, the way ahead shrinking
        const end = pointAlong(way!, way!.length)
        expect(end.x).toBeCloseTo(pts[pts.length - 1][0], 6)
        expect(Number.isFinite(headingAlong(way!, way!.length / 2))).toBe(true)
        expect(wayAhead(way!, way!.length / 2).length).toBeLessThanOrEqual(pts.length + 1)
      }
    expect(n).toBeGreaterThan(5)
  })

  it('finds no way to a spot out of the plan', () => {
    const [x0, y0] = dataOf(p).plan.bounds
    const a = run.people[0]
    expect(wayTo(f.fits, BODY_RADIUS_OF[a.type], a.x, a.y, x0 - 5, y0 - 5)).toBeNull()
    expect(DEMO_COPY.noWay).toBe('No way there for its body.')
  })
})

describe('the classic window', () => {
  it('stays on the dev server only, at ?demo=classic; a build leaves it out', async () => {
    expect(section).toMatch(/const ClassicApp = import\.meta\.env\.DEV \? lazy\(\(\) => import\('\.\.\/demo\/classic\/ClassicApp'\)\) : null/)
    expect(section).toMatch(/ClassicApp && wantsClassic\(window\.location\.search\)/)
    const { wantsClassic } = await import('../src/sections/Demo')
    expect(wantsClassic('?demo=classic')).toBe(true)
    expect(wantsClassic('?demo=classic&x=1')).toBe(true)
    for (const s of ['', '?demo=new', '?classic', '?demo=Classic']) expect(wantsClassic(s), s).toBe(false)
    // the new window loads lazily, near and wide, as before
    expect(section).toMatch(/lazy\(\(\) => import\('\.\.\/demo\/DemoApp'\)\)/)
  })

  it('keeps its own rules, every one under .demo-classic, so neither window styles the other', () => {
    const classic = read('src/demo/classic/classic.css').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of classic.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
      const sel = m[2].trim()
      if (/^(from|to|\d+%)$/.test(sel)) continue
      for (const s of sel.split(',')) expect(s.trim(), s).toMatch(/^\.demo-classic\b/)
    }
    expect(read('src/demo/classic/ClassicApp.tsx')).toMatch(/import '\.\/classic\.css'/)
    expect(read('src/demo/classic/ClassicApp.tsx')).toMatch(/className="demo-win demo-classic"/)
    // the new window's stylesheet has none of the classic's classes
    expect(css).not.toMatch(/\.demo-win\b|\.demo-rail\b|\.demo-insp\b/)
  })
})
