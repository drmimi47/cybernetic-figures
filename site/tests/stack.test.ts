import { describe, expect, it } from 'vitest'
import { STACK_COPY } from '../src/sections/stackCopy'

/** Under the hood (sections/Stack.tsx, stackCopy.ts): its words say only what the page may say, and each row has its
 *  number, name, one short line and what it runs on, as Elephant's stack table does. */

const rows = STACK_COPY.rows
const all = [STACK_COPY.title, STACK_COPY.soft, ...rows.flatMap((r) => [r.n, r.name, r.line, r.tech])].join(' ')

describe('Under the hood', () => {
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
      /coming soon/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('lists a handful of steps, numbered in order, each with a name, one short line and its tech', () => {
    expect(rows.length).toBeGreaterThanOrEqual(5)
    expect(rows.length).toBeLessThanOrEqual(8)
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length)
    rows.forEach((r, i) => {
      expect(r.n).toBe(String(i + 1).padStart(2, '0'))
      expect(r.name.trim(), r.n).toMatch(/^[A-Z][\w -]*$/)
      expect(r.name.length, r.name).toBeLessThanOrEqual(20)
      // one sentence, short
      expect(r.line, r.name).toMatch(/^[A-Z][^.?!]*\.$/)
      expect(r.line.length, r.name).toBeLessThanOrEqual(90)
      // the tech: a few parts between middle dots, none empty
      const parts = r.tech.split(' · ')
      expect(parts.length, r.name).toBeGreaterThanOrEqual(2)
      for (const p of parts) expect(p.trim().length, r.name).toBeGreaterThan(0)
      expect(r.tech.length, r.name).toBeLessThanOrEqual(64)
    })
  })

  it('names the image model the Render stage really calls, and no other', () => {
    // backend render/providers.py: GEMINI_MODEL = "gemini-3.1-flash-image"
    expect(rows.find((r) => r.name === 'Render')!.tech).toMatch(/^Gemini 3\.1 Flash Image\b/)
  })
})
