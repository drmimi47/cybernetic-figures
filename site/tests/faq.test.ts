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
})
