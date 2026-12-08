/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FLIP_MS, PLUGINS, PLUGINS_RUN, PLUGINS_TITLE, POSTERS, RENDER_SENT } from '../src/sections/pluginsCopy'
import { STACK_COPY } from '../src/sections/stackCopy'

/** The Plugins section as tiled cards (sections/Plugins.tsx, plugins.css; decided 2026-12-07, after motif.io's "It's
 *  time for AI to do the heavy lifting."), with the Render section folded into the Render card. */

const src = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

describe('the plugins, as cards', () => {
  it('has six cards, in the author\'s order, each a name, a line and a size', () => {
    expect(PLUGINS.map((p) => p.id)).toEqual(['populate', 'compose', 'animate', 'render', 'perceive', 'pose'])
    expect(PLUGINS.map((p) => p.name)).toEqual(['Populate', 'Compose', 'Animate', 'Render', 'Perceive', 'Pose'])
    for (const p of PLUGINS) expect(p.line.length, p.id).toBeGreaterThan(0)
  })

  it('tiles them bento-style: Render the whole row, Perceive two columns, the rest one', () => {
    const tile = Object.fromEntries(PLUGINS.map((p) => [p.id, p.tile]))
    expect(tile).toEqual({ populate: 'small', compose: 'small', animate: 'small', render: 'large', perceive: 'wide', pose: 'small' })
    // three columns: the small three fill the first row, Render the second, Perceive and Pose the third
    const span = { small: 1, wide: 2, large: 3 }
    const rows: number[] = []
    let col = 0
    for (const p of PLUGINS) {
      if (col + span[p.tile] > 3) {
        rows.push(col)
        col = 0
      }
      col += span[p.tile]
    }
    rows.push(col)
    expect(rows).toEqual([3, 3, 3])
  })

  it('draws each card with its own live window, none of them a tab', () => {
    const page = src('sections/Plugins.tsx')
    for (const w of ['PluginsStage', 'ComposeWindow', 'PerceiveWindow', 'PoseWindow', 'RenderWindow']) expect(page).toContain(`<${w}`)
    expect(page).not.toMatch(/role="tab/)
    // the cards' grid: three columns, two on a tablet, one on a phone
    const css = src('sections/plugins.css')
    expect(css).toMatch(/\.plugins__grid\s*{[^}]*repeat\(3, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 1080px\)\s*{\s*\.plugins__grid\s*{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 720px\)\s*{\s*\.plugins__grid\s*{\s*grid-template-columns: minmax\(0, 1fr\)/)
  })

  it('has a poster for every card whose window starts empty', () => {
    expect([...POSTERS].sort()).toEqual(['animate', 'perceive', 'populate', 'pose', 'render'])
    for (const id of POSTERS) expect(existsSync(new URL(`../public/posters/plugins/${id}.webp`, import.meta.url)), id).toBe(true)
  })
})

describe('the Render card carries what reaches the image model', () => {
  it('says that only two pictures and a few words reach it, never the drawing', () => {
    expect(RENDER_SENT.head).toBe('Two pictures and a few words.')
    expect(RENDER_SENT.soft).toBe('Nothing else reaches the image model.')
  })

  it('shows the line, the wipe, the styles, the three figures and the words inside the Render card', () => {
    const page = src('sections/Plugins.tsx')
    const render = page.slice(page.indexOf("p.id === 'render' ?"), page.indexOf(') : (', page.indexOf("p.id === 'render' ?")))
    expect(render).toContain('RENDER_SENT.head')
    expect(render).toContain('RENDER_SENT.soft')
    expect(render).toContain('<RenderSent')
    const sent = src('sections/RenderPrompt.tsx')
    const panel = sent.slice(sent.indexOf('export function RenderSent'))
    for (const part of ['rp-wipe', '<LookSlider', 'rp-pick', 'Who', 'Pose', 'Where', 'Wearing', 'Look']) expect(panel, part).toContain(part)
  })
})

describe('each card turns over to what powers it', () => {
  it('has a back for every card: one short line on how, not the front line again, and two to four things it runs on', () => {
    for (const p of PLUGINS) {
      expect(p.back.how, p.id).toMatch(/^[A-Z][^.?!]*\.$/)
      expect(p.back.how.length, p.id).toBeLessThanOrEqual(120)
      expect(p.back.how, p.id).not.toBe(p.line)
      expect(p.back.tech.length, p.id).toBeGreaterThanOrEqual(2)
      expect(p.back.tech.length, p.id).toBeLessThanOrEqual(4)
      for (const t of p.back.tech) {
        expect(t.tech.trim().length, p.id).toBeGreaterThan(0)
        expect(t.tech.length, `${p.id}: ${t.tech}`).toBeLessThanOrEqual(32)
        // a few words of gloss, no sentence
        expect(t.gloss.split(/\s+/).length, `${p.id}: ${t.gloss}`).toBeLessThanOrEqual(9)
        expect(t.gloss, `${p.id}: ${t.gloss}`).not.toMatch(/\.$/)
      }
    }
  })

  it('turns by a real button that says whether the back is up, the face turned away inert', () => {
    const page = src('sections/Plugins.tsx')
    expect(page).toMatch(/<button[\s\S]*?type="button"[\s\S]*?aria-expanded=\{over\}[\s\S]*?aria-controls=\{controls\}/)
    expect(page).toContain('inert={turned}')
    expect(page).toContain('inert={!turned}')
    // the parts that take input keep their clicks: Perceive's window and the Render card's body
    expect(page).toContain('data-own-input')
    expect(page).toMatch(/'Escape'/)
  })

  it('times the turn in one place for the stylesheet and the script, and cross-fades it for less motion', () => {
    const tokens = src('styles/tokens.css')
    expect(tokens).toContain(`--plugins-flip-time: ${FLIP_MS / 1000}s;`)
    const css = src('sections/plugins.css')
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{[\s\S]*plugin-card__face[\s\S]*transform: none;[\s\S]*opacity/)
  })

  it('names what every plugin runs on once, quietly, under the cards', () => {
    expect(PLUGINS_RUN.tech).toEqual(['Python + FastAPI', 'React + TypeScript', 'three.js', 'Vite'])
    expect(src('sections/Plugins.tsx')).toContain('PLUGINS_RUN.line')
  })
})

/** Under the hood (sections/Stack.tsx, stackCopy.ts) says each step and what it runs on; the cards' backs say it now,
 *  so the section can go. Delete this block with it (README, Plugins: turning over). */
describe('the backs carry Under the hood', () => {
  const parts = (s: string) => s.split(' · ').map((x) => x.toLowerCase())
  const stackTech = new Set(STACK_COPY.rows.flatMap((r) => parts(r.tech)))
  /** the backs' tech not in the stack's words, each with why it is true */
  const OWN: Record<string, string> = {
    // the Pose card's figure is the site's own rig on three.js (src/three/rig.ts); v1's workbench used mannequin.js
    'a jointed figure on three.js': 'site/src/three/rig.ts',
  }
  /** the stack's parts a back says otherwise, and with what */
  const REPLACED: Record<string, string> = { 'mannequin.js on three.js': 'A jointed figure on three.js' }
  const backs = PLUGINS.flatMap((p) => p.back.tech.map((t) => ({ id: p.id, tech: t.tech.toLowerCase(), gloss: t.gloss })))
  const said = [...backs.flatMap((b) => [b.tech, b.gloss.toLowerCase()]), ...PLUGINS_RUN.tech.map((t) => t.toLowerCase())].join(' · ')

  it('names on the backs only what Under the hood names, or what is accounted for', () => {
    for (const b of backs) expect(stackTech.has(b.tech) || b.tech in OWN, `${b.id}: ${b.tech}`).toBe(true)
  })

  it('keeps each plugin’s tech on its own card', () => {
    for (const p of PLUGINS) {
      const row = STACK_COPY.rows.find((r) => r.name === p.name)!
      const mine = new Set(p.back.tech.map((t) => t.tech.toLowerCase()))
      for (const t of parts(row.tech)) if (!(t in REPLACED)) expect(mine.has(t), `${p.id}: ${t}`).toBe(true)
    }
  })

  it('loses nothing of Read or Run: every part of theirs is said somewhere', () => {
    for (const name of ['Read', 'Run']) {
      const row = STACK_COPY.rows.find((r) => r.name === name)!
      for (const t of parts(row.tech)) expect(said, `${name}: ${t}`).toContain(t)
    }
    // Read, folded into Populate's back first
    expect(PLUGINS.find((p) => p.id === 'populate')!.back.tech[0].tech).toBe('IFC from Revit')
  })
})

describe('the plugins say what the page may say', () => {
  it('names no tracker, no detector and no status', () => {
    const words = [
      PLUGINS_TITLE.head,
      PLUGINS_TITLE.soft,
      RENDER_SENT.head,
      RENDER_SENT.soft,
      ...PLUGINS.map((p) => `${p.name} ${p.line} ${p.back.how} ${p.back.tech.map((t) => `${t.tech} ${t.gloss}`).join(' ')}`),
      PLUGINS_RUN.line,
      ...PLUGINS_RUN.tech,
    ].join(' ')
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimat/i,
      /exact match/i,
      /centred/i,
      /in the project's style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /motionbricks/i,
      /coming soon/i,
      /\b(built|tested|proposed|beta|prototype)\b/i,
    ]) {
      expect(words).not.toMatch(w)
    }
  })
})
