/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NAME } from '../src/brand'
import { ORDER } from '../src/pages/order'
import { FAQ_COPY } from '../src/sections/faqCopy'

/** Questions, answered (sections/Faq.tsx, faqCopy.ts): its words say only what the page may say, and each question and
 *  answer stays short. */

const words = (f: { q: string; a: string }) => `${f.q} ${f.a}`
const all = [FAQ_COPY.title, ...FAQ_COPY.items.map(words)].join(' ')

describe('Questions, answered', () => {
  // the small "FAQ" label over the heading was taken out on 2026-12-07 (the author's ask); the section is named by its
  // heading, and the footer and the ruler still call it FAQ
  it('has no label over its heading, and is named by the heading', () => {
    expect(Object.keys(FAQ_COPY)).not.toContain('label')
    const tsx = readFileSync(new URL('../src/sections/Faq.tsx', import.meta.url), 'utf8')
    expect(tsx).not.toMatch(/faq__label|FAQ_COPY\.label/)
    expect(tsx).toMatch(/aria-labelledby="faq-title"/)
    expect(tsx).toMatch(/id="faq-title"/)
    const s = ORDER.find((x) => x.key === 'faq')!
    expect(s.footer).toBe('FAQ')
    expect(s.marks).toEqual([{ id: 'faq', label: 'FAQ' }])
  })

  it('says what the page may say', () => {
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
      /\b(built|tested|proposed)\b/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('names the product as the brand does', () => {
    expect(all).toContain(NAME)
    // no other name for it: not the working names it was chosen from, nor v1's
    for (const w of [/onlooker/i, /stand-in/i, /staffage/i, /kinematic.entourage/i]) expect(all).not.toMatch(w)
  })

  it('asks a handful of questions, each once, each short, each answered in one to three sentences', () => {
    const items = FAQ_COPY.items
    // five since 2026-12-08, the author's "the 5 most critical" (eleven that morning)
    expect(items.map((f) => f.id)).toEqual(['who', 'placement', 'ai', 'trust', 'drawings'])
    expect(new Set(items.map((f) => f.id)).size).toBe(items.length)
    expect(new Set(items.map((f) => f.q)).size).toBe(items.length)
    for (const f of items) {
      expect(f.id).toMatch(/^[a-z-]+$/)
      expect(f.q.endsWith('?'), f.q).toBe(true)
      expect(f.q.length, f.q).toBeLessThanOrEqual(56)
      const sentences = f.a.split(/(?<=[.?!])\s+(?=[A-Z0-9])/)
      expect(sentences.length, f.id).toBeGreaterThanOrEqual(1)
      expect(sentences.length, f.id).toBeLessThanOrEqual(3)
      expect(f.a.length, f.id).toBeLessThanOrEqual(320)
    }
  })

  it('says who it is for first (2026-12-06)', () => {
    const at = (id: string) => FAQ_COPY.items.find((f) => f.id === id)
    expect(FAQ_COPY.items[0].id).toBe('who')
    expect(at('who')!.a).toMatch(/clinics/)
    // no prices or tiers: the pitch is for the work, not the plan
    expect(at('who')!.a).not.toMatch(/price|pricing|tier|licen[cs]e|subscription|\$|€/i)
    // the image model is sent the posed figure, never the drawing
    expect(at('ai')!.a).toMatch(/never your drawing/)
  })

  it('says why its results can be trusted, after the image model’s question (2026-12-09, the author’s words; “Is it deterministic?” until then)', () => {
    const ids = FAQ_COPY.items.map((f) => f.id)
    const t = FAQ_COPY.items.find((f) => f.id === 'trust')!
    expect(t.q).toBe('Can I trust the results?')
    expect(t.a).toMatch(/^Trust it the way you trust a measurement\./)
    // the same way every time, the number behind it, and a code check left to a professional (never passed)
    expect(t.a).toMatch(/the same way every time/)
    expect(t.a).toMatch(/code check/)
    expect(t.a).not.toMatch(/complian|certif/i)
    expect(ids.indexOf('trust')).toBe(ids.indexOf('ai') + 1)
  })

  it('answers for a picture as well as a model, through Compose (2026-12-05; one answer since 2026-12-08)', () => {
    const at = (id: string) => FAQ_COPY.items.find((f) => f.id === id)
    const drawings = at('drawings')!
    expect(drawings.a).toMatch(/building model/)
    expect(drawings.a).toContain('Compose')
  })
})
