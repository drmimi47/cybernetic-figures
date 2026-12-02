/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** What Render was told about three figures, split into tagged segments (scripts/export_render_prompts.py). */
interface Segment {
  text: string
  kind: string
  marks?: string[]
  label?: string
}
interface Figure {
  key: string
  brief: { phrase: string; word: string; pose: string }
  chars: number
  marks: Record<string, { u?: number; v?: number; seen: boolean }>
  segments: Segment[]
}
const data = JSON.parse(readFileSync(new URL('../public/data/render_prompts.json', import.meta.url), 'utf8')) as {
  figures: Figure[]
}

/** The prompt as sent. The backend joins its paragraphs with LF and git stores the file so; a Windows checkout
 *  (core.autocrlf) writes CRLF, which is read back as LF. */
const sent = (key: string) =>
  readFileSync(new URL(`../../image-archive/renders/${key}.prompt.txt`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const KINDS = new Set(['fixed', 'plain', 'type', 'pose', 'marks', 'hidden', 'style', 'note', 'break'])

describe('the Render prompts', () => {
  it('has the three figures whose whole chain is kept', () => {
    expect(data.figures.map((f) => f.key)).toEqual([
      '248d60ed0d3a28af8c8cd1ef',
      '0e5eeee01bb481a2996b3956',
      '9ed233111508a742e5fc4057',
    ])
  })

  for (const f of data.figures) {
    describe(f.key, () => {
      const text = sent(f.key)

      it('joins its segments back to the prompt sent, byte for byte', () => {
        expect(text).not.toContain('\r')
        const joined = f.segments.map((s) => s.text).join('')
        expect(Buffer.from(joined, 'utf8').equals(Buffer.from(text, 'utf8'))).toBe(true)
        expect(f.chars).toBe(text.length)
      })

      it('never names the activity the brief gave it (the site says the word stops at the pose)', () => {
        expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${f.brief.word}\\b`))
      })

      it('tags every segment with a known source, and no segment is empty', () => {
        for (const s of f.segments) {
          expect(KINDS.has(s.kind)).toBe(true)
          expect(s.text.length).toBeGreaterThan(0)
          if (s.kind === 'fixed') expect(s.label).toBeTruthy()
        }
      })

      it('places each part where its words say, and hides the parts the prompt names as hidden', () => {
        for (const [k, m] of Object.entries(f.marks)) {
          const words = f.segments.filter((s) => s.marks?.length === 1 && s.marks[0] === k && s.kind !== 'pose')
          expect(words).toHaveLength(1)
          if (m.seen) {
            expect(words[0].kind).toBe('marks')
            expect(words[0].text).toMatch(new RegExp(` at \\(${m.u}, ${m.v}\\)$`))
            expect(m.u).toBeGreaterThanOrEqual(0)
            expect(m.u).toBeLessThanOrEqual(100)
            expect(m.v).toBeGreaterThanOrEqual(0)
            expect(m.v).toBeLessThanOrEqual(100)
          } else {
            expect(words[0].kind).toBe('hidden')
            expect(m.u).toBeUndefined()
          }
        }
        // the nine parts, each either placed or hidden
        expect(Object.keys(f.marks).sort()).toEqual(
          ['head', 'l_hand', 'r_hand', 'l_elbow', 'r_elbow', 'l_knee', 'r_knee', 'l_foot', 'r_foot'].sort(),
        )
      })
    })
  }
})
