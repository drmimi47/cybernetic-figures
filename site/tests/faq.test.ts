import { describe, expect, it } from 'vitest'
import { NAME } from '../src/brand'
import { FAQ_COPY } from '../src/sections/faqCopy'

/** Questions, answered (sections/Faq.tsx, faqCopy.ts): its words say only what the page may say, and each question and
 *  answer stays short. */

const words = (f: { q: string; a: string }) => `${f.q} ${f.a}`
const all = [FAQ_COPY.label, FAQ_COPY.title, FAQ_COPY.soft, ...FAQ_COPY.items.map(words)].join(' ')

describe('Questions, answered', () => {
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
    expect(items.length).toBeGreaterThanOrEqual(4)
    expect(items.length).toBeLessThanOrEqual(10)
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

  it('says who it is for, what happens to the drawings and why its places are right, first the who (2026-12-06)', () => {
    const at = (id: string) => FAQ_COPY.items.find((f) => f.id === id)
    expect(FAQ_COPY.items[0].id).toBe('who')
    expect(at('who')!.a).toMatch(/clinics/)
    // no prices or tiers: the pitch is for the work, not the plan
    expect(at('who')!.a).not.toMatch(/price|pricing|tier|licen[cs]e|subscription|\$|€/i)
    // the drawing never leaves: only a posed figure and its style line do
    expect(at('privacy')!.a).toMatch(/never the drawing/)
    // the evidence is the plans the page shows, and no study promised
    expect(at('evidence')!.a).toMatch(/50 real apartment plans/)
    expect(at('evidence')!.a).not.toMatch(/study/i)
  })

  it('answers for a picture as well as a model, through Compose (2026-12-05)', () => {
    const at = (id: string) => FAQ_COPY.items.find((f) => f.id === id)
    const drawings = at('drawings')!
    expect(drawings.a).toMatch(/building model/)
    expect(drawings.a).toContain('Compose')
    const pictures = at('pictures')!
    expect(pictures.q).toMatch(/photo.*render.*sketch/)
    expect(pictures.a).toMatch(/horizon/)
    expect(pictures.a).toMatch(/by hand/)
    // the picture follows the model's question, as Compose follows the plan
    const ids = FAQ_COPY.items.map((f) => f.id)
    expect(ids.indexOf('pictures')).toBe(ids.indexOf('drawings') + 1)
  })
})
