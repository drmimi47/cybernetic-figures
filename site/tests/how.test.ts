/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import HowItWorks from '../src/sections/HowItWorks'
import { HOW_COPY } from '../src/sections/howCopy'
import { PLUGINS } from '../src/sections/pluginsCopy'

/** How it works (sections/HowItWorks.tsx, howCopy.ts): four steps, the whole product's map (since 2026-12-09), each
 *  naming only real plugins and drawn by one icon of a hand-drawn family (no pictures since 2026-12-09, the author's
 *  ask); its words say only what the page may say. */

const all = [HOW_COPY.title, HOW_COPY.cta, HOW_COPY.tagLead, ...HOW_COPY.steps.flatMap((s) => [s.title, s.body])].join(' ')

const step = (title: string) => HOW_COPY.steps.find((s) => s.title === title)!

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
const html = renderToStaticMarkup(createElement(HowItWorks))

describe('How it works', () => {
  it('says what the page may say', () => {
    expect(HOW_COPY.title).toBe('How it works')
    // no subtitle since 2026-12-09 (the author's edit)
    expect(HOW_COPY).not.toHaveProperty('subtitle')
    expect(HOW_COPY.cta).toBe('Write a brief')
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimated/i,
      /exact match/i,
      /centred/i,
      /in the project['’]s style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /\b(built|tested|proposed)\b/i,
      /coming soon/i,
      /\b(official|certified|partner)\b/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('has four steps, in order: Read, Populate, Perceive, Present', () => {
    expect(HOW_COPY.steps.map((s) => s.n)).toEqual([1, 2, 3, 4])
    expect(HOW_COPY.steps.map((s) => s.title)).toEqual(['Read', 'Populate', 'Perceive', 'Present'])
    // each body about two or three lines on a wide card
    for (const s of HOW_COPY.steps) expect(s.body.length).toBeLessThanOrEqual(140)
  })

  it('names only real plugins, each once, all six among the four', () => {
    const ids = PLUGINS.map((p) => p.id as string)
    for (const s of HOW_COPY.steps) {
      expect(s.plugins.length).toBeGreaterThan(0)
      for (const p of s.plugins) expect(ids).toContain(p)
    }
    const named = HOW_COPY.steps.flatMap((s) => s.plugins)
    expect(new Set(named).size).toBe(named.length)
    expect([...named].sort()).toEqual([...ids].sort())
    expect(step('Read').plugins).toEqual(['compose'])
    expect(step('Populate').plugins).toEqual(['populate', 'pose', 'animate'])
    expect(step('Perceive').plugins).toEqual(['perceive'])
    expect(step('Present').plugins).toEqual(['render'])
  })

  it('draws each step with one icon, in order, and shows no picture', () => {
    const icons = [...html.matchAll(/<svg class="how__icon how__icon--([a-z]+)"/g)].map((m) => m[1])
    expect(icons).toEqual(['read', 'populate', 'perceive', 'present'])
    // one per card: each card's slot holds its own
    const cards = html.split('<li class="how__card').slice(1)
    expect(cards).toHaveLength(4)
    cards.forEach((c, i) => expect(c.match(/<svg /g), `card ${i + 1}`).toHaveLength(1))
    expect(html).not.toMatch(/<img\b|<image\b|<canvas\b/)
  })

  it('keeps the icons decorative, the step’s words carrying it', () => {
    for (const m of html.matchAll(/<svg class="how__icon[^>]*>/g)) expect(m[0]).toContain('aria-hidden="true"')
    expect(html).not.toMatch(/role="img"/)
    // every step's title and body are on the page as text
    for (const s of HOW_COPY.steps) {
      expect(html).toContain(s.title)
      expect(html).toContain(s.body)
    }
    // no plugins' line under the words since 2026-12-09 (the author's ask)
    expect(html).not.toMatch(/class="how__tag"/)
  })

  it('draws the icons as one family: one line weight, square caps, the ink and its tokens', () => {
    const css = read('../src/sections/how.css')
    const icon = css.match(/\.how__icon\s*\{[^}]*\}/)![0]
    expect(icon).toMatch(/stroke-width: var\(--how-icon-stroke\);/)
    expect(icon).toMatch(/stroke-linecap: square;/)
    expect(icon).toMatch(/color: var\(--how-icon-ink\);/)
    // no stroke width set anywhere but the family's
    expect(css.match(/stroke-width:/g)).toHaveLength(1)
    expect(html).not.toMatch(/stroke-width=/)
    // the icons' colours are only the ink (currentColor), the second grey and the paper
    const tokens = read('../src/styles/tokens.css')
    for (const t of ['--how-icon-ink', '--how-icon-accent', '--how-icon-paper', '--how-icon-size', '--how-pic-height']) {
      expect(tokens).toContain(`${t}:`)
    }
    const fills = [...css.matchAll(/(?:fill|stroke): ([^;]+);/g)].map((m) => m[1])
    for (const f of fills) expect(f).toMatch(/^(none|currentColor|var\(--how-(icon-accent|icon-paper|ground)\))$/)
  })

  it('moves only by CSS, once, and not at all for a reader who asks for none', () => {
    const css = read('../src/sections/how.css')
    const reduce = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    for (const c of ['.how__scan', '.how__land', '.how__sight path', '.how__sight .how__dot', '.how__past', '.how__ring', '.how__sheet']) {
      expect(reduce).toContain(c)
    }
    expect(reduce).toMatch(/transition: none;/)
    expect(css).not.toMatch(/infinite/)
    const src = read('../src/sections/HowItWorks.tsx')
    expect(src).not.toMatch(/requestAnimationFrame|getBoundingClientRect\(\)\.(width|height)|ResizeObserver/)
  })

  it('perceives nothing of what anyone does or wants', () => {
    expect(step('Perceive').body).not.toMatch(/\b(wants?|wanting|intends?|intention|waiting for|working|doing|busy|looking for|tries|trying)\b/i)
  })

  it('names the styles as the site draws them', () => {
    for (const name of ['sketch', 'outline', 'poché']) expect(step('Present').body).toContain(name)
  })
})
