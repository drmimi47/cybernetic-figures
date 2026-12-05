/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOW_COPY } from '../src/sections/howCopy'
import { LOOKS } from '../src/sections/renderStyles'

/** How it works (sections/HowItWorks.tsx, howCopy.ts): its words say only what the page may say, the brief in its first
 *  card is the opening's own, and the render its third card shows is one the site ships, in each style it draws. */

const all = [HOW_COPY.title, HOW_COPY.subtitle, HOW_COPY.cta, HOW_COPY.brief, HOW_COPY.go, ...HOW_COPY.steps.flatMap((s) => [s.title, s.body, s.label])].join(' ')

describe('How it works', () => {
  it('says what the page may say', () => {
    expect(HOW_COPY.title).toBe('How it works')
    for (const w of [/tracked/i, /detected/i, /estimated/i, /exact match/i, /centred/i, /in the project's style/i, /\brain\b/i, /mediapipe/i, /yolo/i, /\b(built|tested|proposed)\b/i]) {
      expect(all).not.toMatch(w)
    }
  })

  it('has three steps, in order: the brief, Populate, a style', () => {
    expect(HOW_COPY.steps.map((s) => s.n)).toEqual([1, 2, 3])
    expect(HOW_COPY.steps[1].title).toBe('Populate')
    // each body about two or three lines on a card
    for (const s of HOW_COPY.steps) expect(s.body.length).toBeLessThanOrEqual(130)
  })

  it("shows the opening's own brief and button", () => {
    const opening = readFileSync(new URL('../src/story/Opening.tsx', import.meta.url), 'utf8')
    expect(opening).toContain(`brief: '${HOW_COPY.brief}'`)
    expect(opening).toMatch(new RegExp(`>\\s*${HOW_COPY.go}\\s*<`))
  })

  it('names the styles as the site draws them, and shows a render it ships', () => {
    const src = readFileSync(new URL('../src/sections/HowItWorks.tsx', import.meta.url), 'utf8')
    const key = src.match(/key: '([0-9a-f]{24})'/)?.[1]
    expect(key).toBeTruthy()
    for (const l of LOOKS) {
      const file = l.id === 'render' ? `../public/renders/${key}.png` : `../public/renders/styles/${key}.${l.id}.png`
      expect(existsSync(new URL(file, import.meta.url))).toBe(true)
    }
    for (const name of ['sketch', 'outline', 'poché']) expect(HOW_COPY.steps[2].body).toContain(name)
  })
})
