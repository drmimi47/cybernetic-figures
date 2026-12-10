/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Clinic } from '../src/data'
import { MARK_MIDDLE } from '../src/components/markPath'
import { accessShare } from '../src/library/access'
import { CLINIC_S, CLINIC_T, CLINIC_CUES, SIGHTS, clinicCam, clinicFilmAt, inView, sightsOf } from '../src/library/clinicFilm'
import { FILM_COPY, REEL_COPY } from '../src/library/copy'
import { CORNER, CORNER_T, LOOP_T, TAG_FROM, chairAt, circlePath, clashAreas, clashArcs, cornerAt, cornerWalls, loopAt } from '../src/library/diagrams'
import { FLIP_MS, flipLetter, flipSpan, flipWordAt } from '../src/library/flip'
import {
  EYE,
  FACING_RIGHT,
  INTRO_T,
  MARK_PARTS,
  NAME_CUE,
  RAYS,
  RAY_ORDER,
  WALL,
  introBox,
  introShown,
  markAt,
  markD,
  rayHits,
  raysAt,
  startX,
  wallAt,
  wallEnds,
} from '../src/library/intro'
import {
  COUNTER,
  FILM_LOOKS,
  LINEUP_T,
  MARK_ACROSS,
  MARK_ARMS,
  MERGE_ORDER,
  MIDDLE,
  SECTION_BODIES,
  SIGHT_ORDER,
  lineupAt,
  mergeFrom,
  topFraming,
} from '../src/library/lineupFilm'
import {
  FILM_CUES,
  LAYER_IN,
  LAYER_MOVE,
  LOGO_T,
  PARTS,
  REEL_LAYERS,
  REEL_LENGTH,
  SHOTS,
  STILLS,
  STILL_S,
  bodiesAt,
  clock,
  fillAt,
  layerFrom,
  layersAt,
  logoAt,
  partAt,
  seekKey,
  stillAt,
  timeAtX,
  topAt,
  wrap,
} from '../src/library/reel'
import { FLIP_AT, LIB_CUES, LIB_T, LIBRARY_S, ORBIT, TURN, TURNS, libraryAt } from '../src/library/timeline'
import { LINE_OUT, lineIn, wordAt, wordsOf, type Cue } from '../src/library/titles'
import { ORDER, eyeOf } from '../src/sections/lineupCycle'

/** The library's film (library/reel.ts, sections/Library.tsx): one short pitch, played by time in a rounded frame; the
 *  author's storyboard of 2026-12-09 as re-cut to his notes of 2026-12-10, twelve shots, each into the next by a move
 *  product films use. */

const src = (rel: string) => readFileSync(resolve(__dirname, '../src', rel), 'utf8')
const exists = (rel: string) => {
  try {
    src(rel)
    return true
  } catch {
    return false
  }
}
const access = JSON.parse(readFileSync(resolve(__dirname, '../public/data/access.json'), 'utf8')) as { reached: { adult: number; wheelchair: number } }
const clinic = JSON.parse(readFileSync(resolve(__dirname, '../public/data/clinic.json'), 'utf8')) as Clinic
const FORBIDDEN = ['tracked', 'detected', 'estimated', 'exact match', 'centred', "in the project's style", 'mediapipe', 'yolo', 'coming soon']
const every = (dt: number, from = 0, to = REEL_LENGTH) => Array.from({ length: Math.floor((to - from) / dt) + 1 }, (_, i) => from + i * dt)
const B = LAYER_IN.bodies[0]

describe('the film: one picture changing', () => {
  it('runs shorter than the 84 s cut before it, twelve shots in order', () => {
    expect(REEL_LENGTH).toBeGreaterThanOrEqual(70)
    expect(REEL_LENGTH).toBeLessThan(84)
    expect(REEL_LENGTH).toBeCloseTo(B + LINEUP_T.end, 9)
    const starts = Object.values(SHOTS)
    expect(starts).toHaveLength(12)
    expect(starts[0]).toBe(0)
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1], Object.keys(SHOTS)[i]).toBeGreaterThanOrEqual(4)
    expect(REEL_LENGTH - starts[starts.length - 1]).toBeGreaterThanOrEqual(4)
    // the library's act hands over to the loop's wipe
    expect(LAYER_IN.loop[1]).toBeLessThanOrEqual(LIBRARY_S)
  })

  it('lays its layers one after another, each by a move product films use, the montage gone', () => {
    expect(REEL_LAYERS).toEqual(['library', 'loop', 'quote', 'corner', 'bodies'])
    expect(LAYER_MOVE).toEqual({ library: 'cut', loop: 'wipe', quote: 'push', corner: 'push', bodies: 'push' })
    expect(layerFrom('library')).toBe(0)
    for (let i = 1; i < REEL_LAYERS.length; i++) {
      const id = REEL_LAYERS[i]
      const [a, b] = LAYER_IN[id]
      if (LAYER_MOVE[id] === 'cut') expect(b).toBe(a)
      else expect(b - a, id).toBeGreaterThanOrEqual(0.8 - 1e-9)
      expect(a).toBeGreaterThanOrEqual(LAYER_IN[REEL_LAYERS[i - 1]][1])
    }
    for (const f of ['library/montage.ts', 'library/FilmMontage.tsx']) expect(exists(f), f).toBe(false)
    expect(src('sections/Library.tsx')).not.toMatch(/FilmMontage|plugins/)
    expect(src('sections/library.css')).not.toMatch(/film-montage|film-card|reel__layer--plugins/)
  })

  it('shows two layers at most at once, the one coming in over the one before held whole under it', () => {
    for (const t of every(0.02)) {
      const L = layersAt(t)
      const on = REEL_LAYERS.filter((id) => L[id].o > 0 && L[id].wipe < 1)
      expect(on.length).toBeGreaterThanOrEqual(1)
      expect(on.length).toBeLessThanOrEqual(2)
      if (on.length === 2) expect(L[on[0]].o).toBe(1)
      for (const id of REEL_LAYERS) expect(L[id].scale).toBeGreaterThan(0.95)
      expect(L[topAt(t)].o).toBeGreaterThan(0)
    }
  })

  it('never jumps but at its cuts: each dissolve, push and wipe changes a little a frame', () => {
    const ts = every(1 / 60, 0, REEL_LENGTH - 0.02)
    const cutAt = (t0: number, t1: number) => REEL_LAYERS.some((id) => LAYER_MOVE[id] === 'cut' && LAYER_IN[id][0] > t0 && LAYER_IN[id][0] <= t1)
    for (let i = 1; i < ts.length; i++) {
      const a = layersAt(ts[i - 1])
      const b = layersAt(ts[i])
      if (cutAt(ts[i - 1], ts[i])) continue
      for (const id of REEL_LAYERS) {
        const [sa, sb] = [a[id].o * (1 - a[id].wipe), b[id].o * (1 - b[id].wipe)]
        if (sa > 0 && sb === 0) expect(REEL_LAYERS.some((j) => j !== id && b[j].o === 1 && b[j].wipe === 0), `${id} ${ts[i]}`).toBe(true)
        else expect(Math.abs(sb - sa), `${id} ${ts[i]}`).toBeLessThan(0.1)
        expect(Math.abs(b[id].scale - a[id].scale)).toBeLessThan(0.01)
      }
    }
    expect(layersAt(LAYER_IN.loop[0]).loop.wipe).toBe(1)
    expect(layersAt(LAYER_IN.loop[1]).loop.wipe).toBe(0)
    expect(src('sections/Library.tsx')).toMatch(/clipPath = wipe > 0 \? `inset\(0 \$\{/)
  })
})

describe('the film: the loop seam', () => {
  it('ends on the night the walk in starts on, cross-faded from the paper, not cut', () => {
    const end = logoAt(REEL_LENGTH - 0.001)
    expect(end.night).toBe(1)
    expect(end.mark).toBe(0)
    // the card's words gone before the night is whole
    for (const c of [LOGO_T.name, LOGO_T.tagline]) expect(wordAt(LOGO_T.out[1], c, 0).o).toBe(0)
    // the night comes in a little a frame, eased, from nothing
    expect(logoAt(LOGO_T.out[0]).night).toBe(0)
    for (const t of every(1 / 60, LOGO_T.out[0], REEL_LENGTH - 0.02)) expect(Math.abs(logoAt(t + 1 / 60).night - logoAt(t).night)).toBeLessThan(0.05)
    expect(LOGO_T.out[1] - LOGO_T.out[0]).toBeGreaterThanOrEqual(0.8)
    // the night stays whole to the loop's end; the walk in starts on the library's night, empty, the mark off the left
    expect(REEL_LENGTH).toBeGreaterThan(LOGO_T.out[1])
    expect(logoAt(0).shown).toBe(0)
    expect(layersAt(0).library.o).toBe(1)
    expect(libraryAt(0).paper).toBe(0)
    expect(libraryAt(0).library).toBe(0)
    const box = introBox(1027, 578, 96)
    expect(markAt(0, box).x + box.size / 2).toBeLessThan(0)
    expect(introShown(0)).toBe(1)
    expect(wrap(REEL_LENGTH + 3)).toBeCloseTo(3, 9)
    // the card is on the paper of the bodies' layer until it goes
    const css = src('sections/library.css')
    expect(css).toMatch(/\.reel__logo \{[^}]*color: var\(--ink\);/)
    expect(css).toMatch(/\.reel__logo-night \{[^}]*background: var\(--night\);/)
  })
})

describe('the film: the first shot, the mark', () => {
  const box = introBox(1027, 578, 96)

  it('walks in from the left, turned the way it goes, and eases to a stop in the middle', () => {
    expect(startX(box)).toBeLessThan(-box.size / 2)
    const stop = markAt(INTRO_T.walk[1], box)
    expect(stop.x).toBeCloseTo(box.stop[0], 6)
    expect(stop.y).toBeCloseTo(box.stop[1], 6)
    expect(stop.swing).toBeCloseTo(0, 6)
    let prev = markAt(0, box)
    for (let t = 0.05; t <= INTRO_T.walk[1]; t += 0.05) {
      const m = markAt(t, box)
      // rightward all the way, slowing to its stop
      expect(m.x).toBeGreaterThanOrEqual(prev.x - 1e-9)
      // facing right (FACING_RIGHT) but for its sway, its arms across the way it walks
      expect(Math.abs(m.a - FACING_RIGHT)).toBeLessThanOrEqual(5 + 1e-9)
      prev = m
    }
    expect(markAt(INTRO_T.walk[1] - 0.2, box).x - markAt(INTRO_T.walk[1] - 0.25, box).x).toBeLessThan(markAt(0.05, box).x - markAt(0, box).x)
  })

  it('swings its arms one forward as the other goes back, with each step', () => {
    expect(MARK_PARTS).toHaveLength(3)
    const swings = every(0.02, 0, INTRO_T.walk[1] * 0.8).map((t) => markAt(t, box).swing)
    expect(Math.max(...swings)).toBeGreaterThan(0.5)
    expect(Math.min(...swings)).toBeLessThan(-0.5)
    // the arms move against each other, the head stays: the left arm's points forward (+x, facing right) as the
    // right arm's go back
    const nums = (d: string) => d.match(/-?\d*\.?\d+/g)!.map(Number)
    const parts = (d: string) => d.split(/(?=M)/).map((p) => nums(p).filter((_, i) => i % 2 === 0))
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const still = parts(markD(100, 100, 4, FACING_RIGHT, 0))
    const swung = parts(markD(100, 100, 4, FACING_RIGHT, 1))
    expect(mean(swung[0])).toBeCloseTo(mean(still[0]), 6)
    expect(mean(swung[1]) - mean(still[1])).toBeCloseTo(4, 6)
    expect(mean(swung[2]) - mean(still[2])).toBeCloseTo(-4, 6)
  })

  it('then turns to the eye, its horizontal reading, by one eased move', () => {
    expect(INTRO_T.turn[0]).toBeGreaterThanOrEqual(INTRO_T.walk[1])
    expect(markAt(INTRO_T.turn[1], box).a).toBe(EYE)
    expect(markAt(INTRO_T.turn[1] + 1, box)).toEqual(markAt(INTRO_T.turn[1], box))
    // the eye is the mark as drawn: its path unturned
    const asDrawn = markD(12, 11.84, 1, EYE)
    expect(asDrawn.match(/-?\d*\.?\d+/g)!.slice(0, 2).map(Number)).toEqual([16.75, 11.56])
    expect(MARK_MIDDLE).toEqual([12, 11.84])
  })

  it('draws a wall across its view, then its rays from the eye, the ones that meet the wall stopping on it', () => {
    expect(wallAt(INTRO_T.rays)).toBeGreaterThan(0)
    expect(INTRO_T.wall[0]).toBeLessThanOrEqual(INTRO_T.rays)
    expect(INTRO_T.wall[0]).toBeGreaterThanOrEqual(INTRO_T.turn[0])
    expect(wallAt(INTRO_T.wall[1])).toBe(1)
    const r0 = raysAt(INTRO_T.rays)
    expect(r0.lines.every((v) => v === 0)).toBe(true)
    const done = raysAt(INTRO_T.out[0])
    expect(done.lines.every((v) => v === 1)).toBe(true)
    expect(done.dots.every((v) => v === 1)).toBe(true)
    // the middle ray first, then out to either side
    expect(RAY_ORDER[0]).toBe(2)
    expect(new Set(RAY_ORDER).size).toBe(RAYS.length)
    // up the page from the eye, the way it looks
    const hits = rayHits(box)
    for (const h of hits) expect(h.end[1]).toBeLessThan(box.stop[1])
    // the wall on the right of the view, a third of the way up the middle ray: the right two stop on it, the rest run on
    const [[x0, y0], [x1, y1]] = wallEnds(box)
    expect(y0).toBe(y1)
    expect(x0).toBeGreaterThan(box.stop[0])
    expect(hits.map((h) => h.hit)).toEqual([false, false, false, true, true])
    for (const h of hits.filter((q) => q.hit)) {
      expect(h.end[1]).toBeCloseTo(y0, 6)
      expect(h.end[0]).toBeGreaterThan(x0)
      expect(h.end[0]).toBeLessThan(x1)
    }
    expect(WALL.up).toBeLessThan(RAYS[2][1] / 2)
    // the name after the eye has turned, held a second before the shot dissolves
    expect(NAME_CUE.in).toBeGreaterThanOrEqual(INTRO_T.turn[1] - 0.2)
    expect(introShown(INTRO_T.out[0])).toBe(1)
    expect(introShown(INTRO_T.out[1])).toBe(0)
    // the cut-out comes in as it goes: a cross-dissolve
    expect(LIB_T.cutout).toEqual(INTRO_T.out)
    // a wall the rays meet: never "detected"
    expect(src('library/intro.ts').toLowerCase()).not.toContain('detect')
  })
})

describe('the film: its words', () => {
  const posed = `${FILM_COPY.posed.lead} ${FILM_COPY.posed.your} ${FILM_COPY.posed.words[0]}`
  const lines: { key: string; cue: Cue; text: string; place: 'top' | 'figure' | 'quote' | 'name' | 'second' }[] = [
    { key: 'name', cue: { ...NAME_CUE, out: INTRO_T.out[0] }, text: FILM_COPY.name, place: 'name' },
    { key: 'magritteA', cue: FILM_CUES.magritteA, text: FILM_COPY.magritte[0], place: 'figure' },
    { key: 'magritteB', cue: FILM_CUES.magritteB, text: FILM_COPY.magritte[1], place: 'figure' },
    { key: 'libraryA', cue: LIB_CUES.libraryA, text: FILM_COPY.library[0], place: 'top' },
    { key: 'libraryB', cue: LIB_CUES.libraryB, text: FILM_COPY.library[1], place: 'second' },
    { key: 'posed', cue: FILM_CUES.posed, text: posed, place: 'top' },
    { key: 'see', cue: FILM_CUES.see, text: FILM_COPY.see[0], place: 'top' },
    { key: 'eyes', cue: FILM_CUES.eyes, text: FILM_COPY.see[1], place: 'second' },
    { key: 'quote', cue: FILM_CUES.quote, text: FILM_COPY.quote, place: 'quote' },
    { key: 'corner', cue: FILM_CUES.corner, text: FILM_COPY.corner.line, place: 'top' },
    { key: 'child', cue: FILM_CUES.child, text: FILM_COPY.child, place: 'top' },
    { key: 'everybody', cue: FILM_CUES.everybody, text: `${FILM_COPY.everybody.em} ${FILM_COPY.everybody.rest}`, place: 'top' },
    { key: 'logoName', cue: LOGO_T.name, text: FILM_COPY.name, place: 'name' },
    { key: 'slogan', cue: LOGO_T.tagline, text: FILM_COPY.slogan, place: 'second' },
  ]

  it('says the storyboard word for word', () => {
    expect(FILM_COPY.name).toBe('Figurant')
    expect(FILM_COPY.magritte).toEqual(["Ceci n'est pas une personne.", 'And this is not just a figure.'])
    expect(FILM_COPY.library).toEqual(['Thousands of cut-outs in a folder.', 'Not one in the pose you need.'])
    expect(FILM_COPY.posed).toEqual({ lead: 'Figures designed for', your: 'your', words: ['stairs', 'bench', 'desk', 'balcony', 'doorway'] })
    expect(FILM_COPY.see).toEqual(['What if your entourage could see?', 'Each figure sees the drawing through its own eyes.'])
    expect(FILM_COPY.quote).toBe('A drawing that answers back is a different tool from a drawing that only shows.')
    expect(FILM_COPY.corner).toEqual({ line: "It tells you where a wheelchair can't turn.", status: 'TO CHECK', says: "1.50 m turning circle doesn't fit this corner." })
    expect(FILM_COPY.child).toBe("And what a child can't see.")
    expect(FILM_COPY.everybody).toEqual({ em: 'Every body', rest: 'over the default body.' })
    // the end card's promise, as the footer writes it
    expect(FILM_COPY.slogan).toBe('Project specific entourage.')
    expect(src('components/Footer.tsx')).toContain(FILM_COPY.slogan)
    expect(Object.keys(FILM_COPY)).not.toContain('expect')
  })

  it('ends every sentence with a full stop, but the flipping line and the name', () => {
    for (const l of lines.filter((x) => !['name', 'posed', 'logoName'].includes(x.key))) expect(l.text, l.key).toMatch(/[.?]$/)
    expect(posed).not.toMatch(/\.$/)
    for (const w of FILM_COPY.posed.words) expect(w).toMatch(/^[a-z]+$/)
  })

  it('holds every line whole long enough to read it: a beat for every four words, a second and a half at least', () => {
    for (const l of lines) {
      const n = wordsOf(l.text).length
      const whole = l.cue.out - lineIn(l.cue, n)
      expect(whole, l.key).toBeGreaterThanOrEqual(l.key === 'name' ? 1 : Math.max(1.5, n / 4))
    }
  })

  it("brings a line in a word at a time, and takes it out at once, before the next line in the frame's place comes", () => {
    const c = { in: 1, out: 5 }
    expect(wordAt(0.99, c, 0).o).toBe(0)
    expect(wordAt(1.2, c, 0).o).toBeGreaterThan(wordAt(1.2, c, 3).o)
    expect(wordAt(4, c, 6).o).toBe(1)
    expect(wordAt(5 + LINE_OUT, c, 0).o).toBe(0)
    for (const place of ['top', 'figure'] as const) {
      const at = lines.filter((l) => l.place === place).sort((a, b) => a.cue.in - b.cue.in)
      for (let i = 1; i < at.length; i++) expect(at[i].cue.in, at[i].key).toBeGreaterThanOrEqual(at[i - 1].cue.out + LINE_OUT - 0.25)
    }
    // the two captions under the figure never on the frame together: the French wholly out before the English starts
    expect(FILM_CUES.magritteB.in).toBeGreaterThanOrEqual(FILM_CUES.magritteA.out + LINE_OUT)
    for (const t of every(0.01, FILM_CUES.magritteA.out, FILM_CUES.magritteB.in + 1)) {
      const a = Math.max(...[0, 1, 2, 3, 4].map((i) => wordAt(t, FILM_CUES.magritteA, i).o))
      const b = Math.max(...[0, 1, 2, 3, 4, 5].map((i) => wordAt(t, FILM_CUES.magritteB, i).o))
      expect(Math.min(a, b), String(t)).toBe(0)
    }
    expect(LIB_CUES.libraryB.in).toBeGreaterThan(LIB_CUES.libraryA.in)
    expect(FILM_CUES.eyes.in).toBeGreaterThan(FILM_CUES.see.in)
    expect(FILM_CUES.eyes.out).toBeLessThanOrEqual(FILM_CUES.see.out)
  })

  it('flips the last word as each drawing changes, one word on the line at a time, as the hero flips it', () => {
    expect(FLIP_AT).toHaveLength(FILM_COPY.posed.words.length)
    expect(FLIP_AT[0]).toBe(FILM_CUES.posed.in)
    TURNS.forEach((turn, i) => {
      const at = FLIP_AT[i + 1]
      expect(at).toBeGreaterThanOrEqual(turn.at)
      expect(at).toBeLessThan(turn.at + TURN)
      const n = FILM_COPY.posed.words[i + 1].length
      expect((FLIP_AT[i + 2] ?? FILM_CUES.posed.out) - (at + flipSpan(n))).toBeGreaterThanOrEqual(0.5)
    })
    for (let t = FLIP_AT[0]; t < FILM_CUES.posed.out; t += 0.05) {
      const w = flipWordAt(t, FLIP_AT)
      if (t > FLIP_AT[w] + flipSpan(FILM_COPY.posed.words[w].length)) expect(flipLetter(t, FLIP_AT, w, 0)).toEqual({ o: 1, rot: 0 })
    }
    expect(FLIP_MS).toEqual({ in: 620, out: 360, step: 32, lead: 140 })
    expect(src('library/FlipLine.tsx')).not.toMatch(/gradient|sweep/)
  })

  it('says it in the site own words, never what the plan cannot support', () => {
    const text = [...lines.map((l) => l.text), FILM_COPY.corner.status, FILM_COPY.corner.says, ...FILM_COPY.posed.words].join(' ').toLowerCase()
    for (const w of FORBIDDEN) expect(text.includes(w), w).toBe(false)
    expect(text).not.toMatch(/\brain\b|\bmost\b|25,000/)
    for (const f of ['library/CornerDiagram.tsx', 'library/diagrams.ts', 'library/overhead.ts']) expect(src(f).toLowerCase(), f).not.toContain('detect')
    for (const f of ['sections/Library.tsx', 'sections/Lineup.tsx', 'library/copy.ts', 'library/CornerDiagram.tsx']) {
      expect(src(f).toLowerCase(), f).not.toMatch(/coming soon|in development|>\s*(built|tested|proposed)\s*</)
    }
  })

  it('puts every line on the frame, the quote alone in its middle, and the whole film in words for a screen reader', () => {
    const tsx = src('sections/Library.tsx')
    for (const k of ['magritteA', 'magritteB', 'see', 'eyes', 'quote', 'corner', 'child', 'everybody']) expect(tsx).toContain(`key: '${k}'`)
    expect(tsx).toContain("{ key: 'quote', role: 'quote', text: FILM_COPY.quote }")
    expect(tsx).toMatch(/FILM_COPY\.library\[0\]/)
    expect(tsx).toMatch(/<FlipLine /)
    expect(tsx).toMatch(/<Words text=\{FILM_COPY\.slogan\} \/>/)
    expect(tsx).toContain('ORDER.map(spokenOf)')
    expect(tsx).toMatch(/<ol className="visually-hidden">/)
    expect(PARTS).toHaveLength(12)
    // the quote in the main line's Gambetta, a step up its scale, centred in the frame
    const css = src('sections/library.css')
    expect(css).toMatch(/--film-quote: calc\(var\(--film-main\) \* 1\.3\);/)
    expect(css).toMatch(/\.film-slot--quote \{[^}]*top: 50%;[^}]*transform: translateY\(-50%\);[^}]*text-align: center;/)
    expect(css).toMatch(/\.film-loop \{[^}]*left: 50%;[^}]*top: 50%;/)
  })
})

describe('the film: the library act', () => {
  it('matches the outline to the mannequin and the mannequin to the library, each a dissolve in one place', () => {
    for (let t = 0; t <= LIBRARY_S; t += 0.05) {
      const s = libraryAt(t)
      if (t >= LIB_T.match[0] && t <= LIB_T.match[1]) expect(s.cutout + s.figO).toBeCloseTo(1, 6)
      if (t >= LIB_T.through[0] && t <= LIB_T.through[1]) expect(s.library + s.figO).toBeCloseTo(1, 6)
      if (t >= LIB_T.dissolve[0] && t <= LIB_T.dissolve[1]) expect(s.library + s.figO).toBeCloseTo(1, 6)
      expect(Object.keys(s)).not.toContain('flat')
    }
    expect(libraryAt(LIB_T.match[1]).focus).toBe('stand')
    expect(libraryAt(LIB_T.match[1]).near).toBe(1)
    expect(libraryAt(LIB_T.match[1]).pose.to).toBe('stand')
    expect(libraryAt(LIB_T.dissolve[1]).pose.to).toBe('stair')
    expect(libraryAt(LIB_T.dissolve[1]).near).toBe(1)
  })

  it("traces the outline from the mannequin itself, in its pose and the stage's own camera, over the body it dissolves to", () => {
    const tsx = src('sections/Library.tsx')
    expect(tsx).toMatch(/st\.standOutline\(sheetAt\(L, data\.frame, 2, data\.close, 1, STAND\)\)/)
    expect(tsx).not.toMatch(/paintAlone|FIRST_CELL/)
    // the outline over the canvas, so the line lands on the body's edge as it dissolves in
    expect(tsx.indexOf('className="library__cutout"')).toBeGreaterThan(tsx.indexOf('className="library__host"'))
    const scene = src('library/scene.ts')
    expect(scene).toMatch(/this\.aim\(cam, sheet, 0, crop\)/)
    expect(scene).toMatch(/pose: \{ from: 'stand', to: 'stand', k: 0 \}/)
  })

  it('dollies in to the head as the drawing fades to the paper, then orbits it under half a turn, no dot at the eyes', () => {
    const before = libraryAt(LIB_T.dolly[0] - 0.01)
    expect(before.near).toBe(0)
    expect(before.drawO).toBe(1)
    const close = libraryAt(LIB_T.dolly[1])
    expect(close).toMatchObject({ focus: 'eye', near: 1, drawO: 0, orbit: 0 })
    expect(libraryAt(LIB_T.orbit[1]).orbit).toBeCloseTo(ORBIT, 9)
    expect(Math.abs(ORBIT)).toBeGreaterThanOrEqual((120 * Math.PI) / 180)
    expect(Math.abs(ORBIT)).toBeLessThanOrEqual((180 * Math.PI) / 180)
    expect(Math.abs(libraryAt(LIB_T.orbit[0] + 0.05).orbit)).toBeLessThan(0.01)
    expect(Math.abs(libraryAt(LIB_T.orbit[1] - 0.05).orbit - ORBIT)).toBeLessThan(0.01)
    expect(LIB_T.sight).toBeGreaterThan(FILM_CUES.see.in)
    expect(LIB_T.sight).toBeLessThan(LIB_T.orbit[0])
    expect(libraryAt(LIB_T.sight - 0.01).sight.o).toBe(0)
    expect(libraryAt(LIB_T.orbit[0]).sight.o).toBe(1)
    // the eyes' own dot (SightSet's last point) left out: it floated beside the face
    expect(src('library/scene.ts')).toMatch(/setDrawRange\(0, SIGHT_FAN\.length\)/)
  })
})

describe('the film: the loop, its quote and the corner', () => {
  it('draws the loop on alone, its nodes up in the order it runs, then dissolves to its quote', () => {
    expect(LOOP_T.designer[0]).toBeLessThan(LOOP_T.top[0])
    expect(LOOP_T.top[0]).toBeLessThan(LOOP_T.drawing[0])
    expect(LOOP_T.drawing[0]).toBeLessThan(LOOP_T.bottom[0])
    // whole a while before the dissolve to the quote
    const len = LAYER_IN.quote[0] - LAYER_IN.loop[0]
    expect(len - LOOP_T.bottomLabel[1]).toBeGreaterThanOrEqual(1.5)
    expect(Object.values(loopAt(len)).every((v) => v === 1)).toBe(true)
    expect(Object.values(loopAt(0)).every((v) => v === 0)).toBe(true)
    // the quote only on its own card, once it is in
    expect(FILM_CUES.quote.in).toBeGreaterThanOrEqual(LAYER_IN.quote[1])
    expect(FILM_CUES.quote.out).toBeLessThanOrEqual(LAYER_IN.corner[0])
    expect(src('library/LoopDiagram.tsx')).not.toMatch(/quote/i)
  })

  it('centres the corner in the frame, its legs stopping short of it', () => {
    const [x0, y0, x1, y1] = CORNER.view
    const { width: w, wall, leg } = CORNER
    // the drawing's middle (its walls' extent) is the view's, and the view's is the frame's (library.css)
    expect((x0 + x1) / 2).toBeCloseTo((-leg + w + wall) / 2, 9)
    expect((y0 + y1) / 2).toBeCloseTo((-leg + w + wall) / 2, 9)
    for (const d of Object.values(cornerWalls())) for (const n of d.match(/-?\d*\.?\d+/g)!.map(Number)) expect(n).toBeGreaterThanOrEqual(-leg)
    const css = src('sections/library.css')
    expect(css).toMatch(/\.film-corner \{[^}]*align-items: center;[^}]*justify-content: center;[^}]*padding: calc\([^;]*\) var\(--reel-pad\);/)
  })

  it('rolls the wheelchair user in, the site own mannequin in its chair seen from above, at its true size', () => {
    const tsx = src('library/CornerDiagram.tsx')
    expect(tsx).toMatch(/overheadOf\('wheelchair'/)
    expect(tsx).toMatch(/<image href=\{body\.url\} x=\{-body\.w \/ 2\} y=\{-body\.h \/ 2\} width=\{body\.w\} height=\{body\.h\}/)
    expect(tsx).not.toMatch(/markD/)
    const ov = src('library/overhead.ts')
    expect(ov).toMatch(/cam\.up\.set\(0, 0, -1\)/)
    expect(ov).toMatch(/w: w \/ OVERHEAD_PX, h: h \/ OVERHEAD_PX/)
    // a slide and fade: from behind it, along its way, to its place in the turn's middle
    const [sx, sy] = chairAt(0)
    const [ex, ey] = chairAt(1)
    expect([ex, ey]).toEqual([CORNER.chair.x, CORNER.chair.y])
    expect(Math.hypot(ex - sx, ey - sy)).toBeCloseTo(CORNER.chair.from, 9)
    expect(sx).toBeLessThan(ex)
    expect(sy).toBeGreaterThan(ey)
    expect(cornerAt(CORNER_T.chair[0]).chair).toBe(0)
    expect(cornerAt(CORNER_T.chair[1]).chair).toBe(1)
  })

  it('shows the turning circle not fitting the corner, hatches where it runs into the walls, then the popup pops on', () => {
    expect(CORNER.circle.d).toBe(1.5)
    expect(CORNER.circle.d).toBeGreaterThan(CORNER.width)
    expect(clashArcs()).toHaveLength(2)
    expect(clashAreas().every((a) => a.endsWith('Z'))).toBe(true)
    expect(circlePath().match(/A/g)).toHaveLength(4)
    expect(CORNER_T.walls[1]).toBeLessThanOrEqual(CORNER_T.circle[0])
    expect(CORNER_T.chair[1]).toBeLessThanOrEqual(CORNER_T.circle[0])
    expect(CORNER_T.circle[1]).toBeLessThanOrEqual(CORNER_T.clash[1])
    expect(CORNER_T.clash[0]).toBeLessThan(CORNER_T.lead[0])
    expect(CORNER_T.lead[0]).toBeLessThan(CORNER_T.tag[0])
    expect(CORNER_T.circle[1]).toBeLessThan(CORNER_T.tag[0])
    expect(cornerAt(CORNER_T.tag[0]).tag).toEqual({ o: 0, s: TAG_FROM })
    expect(cornerAt(CORNER_T.tag[1]).tag).toEqual({ o: 1, s: 1 })
    expect(TAG_FROM).toBe(0.96)
    // whole a while before the next shot comes in
    expect(LAYER_IN.bodies[0] - LAYER_IN.corner[0] - CORNER_T.tag[1]).toBeGreaterThanOrEqual(1.5)
    // the leader from where the circle runs into the right wall, out to the card
    const [ax, ay] = CORNER.callout.at
    expect(ax).toBeGreaterThan(CORNER.width)
    expect(ax).toBeLessThan(CORNER.circle.cx + CORNER.circle.d / 2)
    expect(ay).toBe(CORNER.circle.cy)
    expect(CORNER.callout.card).toBeGreaterThan(CORNER.callout.to)
    const tsx = src('library/CornerDiagram.tsx')
    expect(tsx).toMatch(/\{FILM_COPY\.corner\.status\}/)
    expect(tsx).toMatch(/\{FILM_COPY\.corner\.says\}/)
    expect(tsx).toMatch(/patternTransform="rotate\(45\)"/)
  })
})

describe('the film: the bodies', () => {
  it("draws three level sightlines in section: the adult's clears the counter, the child's and the wheelchair user's stop at it", () => {
    expect(SECTION_BODIES.map((i) => ORDER[i])).toEqual(['child', 'adult', 'wheelchair'])
    expect(eyeOf('adult')).toBeGreaterThan(COUNTER.h)
    expect(eyeOf('child')).toBeLessThan(COUNTER.h)
    expect(eyeOf('wheelchair')).toBeLessThan(COUNTER.h)
    expect(ORDER[SIGHT_ORDER[0]]).toBe('adult')
    const s = lineupAt(LINEUP_T.section[0])
    expect(s.section).toBe(1)
    expect(s.others).toBe(0)
    expect(s.sight.t.every((t) => t > 0.55)).toBe(true)
    expect(FILM_CUES.child.in - B).toBeLessThan(LINEUP_T.sight + 0.6)
  })

  it('match-cuts to the whole row: the three keep their places as the section goes and the others come in', () => {
    let prev = lineupAt(0)
    for (let t = 0.02; t <= LINEUP_T.end; t += 0.02) {
      const s = lineupAt(t)
      expect(s.section).toBeLessThanOrEqual(prev.section + 1e-9)
      expect(s.others).toBeGreaterThanOrEqual(prev.others - 1e-9)
      expect(s.turn).toBeGreaterThanOrEqual(prev.turn - 1e-9)
      expect(s.rise).toBeGreaterThanOrEqual(prev.rise - 1e-9)
      expect(s.close).toBeGreaterThanOrEqual(prev.close - 1e-9)
      prev = s
    }
    expect(lineupAt(LINEUP_T.others[1])).toMatchObject({ section: 0, others: 1, turn: 1 })
    expect(FILM_CUES.everybody.in - B).toBeGreaterThanOrEqual(LINEUP_T.others[1] - 0.6)
  })

  it('runs the eye line head to head, the adult first', () => {
    expect(FILM_LOOKS.map((l) => ORDER[l.at])).toEqual(['adult', 'child', 'teen', 'elderly', 'wheelchair'])
    for (let i = 1; i < FILM_LOOKS.length; i++) expect(FILM_LOOKS[i].from - FILM_LOOKS[i - 1].from).toBeGreaterThanOrEqual(0.75)
    expect(LINEUP_T.looks + FILM_LOOKS[FILM_LOOKS.length - 1].from + 0.75).toBeLessThanOrEqual(LINEUP_T.words[0])
    for (let t = 0; t <= 5; t += 0.02) expect(bodiesAt(t, 5, FILM_LOOKS).look.filter((v) => v > 0.001).length).toBeLessThanOrEqual(2)
  })
})

describe('the film: the ending, every body one mannequin', () => {
  it('takes every word off the frame first: the title, the names and eye levels, the eye line', () => {
    expect(B + LINEUP_T.words[0]).toBe(FILM_CUES.everybody.out)
    const after = lineupAt(LINEUP_T.words[1])
    expect(after.names).toBe(0)
    expect(after.eye).toBe(0)
    expect(wordAt(B + LINEUP_T.merge, FILM_CUES.everybody, 0).o).toBe(0)
    expect(LINEUP_T.merge).toBeGreaterThanOrEqual(LINEUP_T.words[1])
    expect(src('sections/Lineup.tsx')).toMatch(/s\.others \* s\.names/)
  })

  it('slides the others into the middle body one after another, sides alternating, each fading as it reaches it', () => {
    expect(ORDER[MIDDLE]).toBe('adult')
    expect([...MERGE_ORDER].sort()).toEqual([0, 1, 3, 4])
    const side = (i: number) => Math.sign(i - MIDDLE)
    for (let k = 1; k < MERGE_ORDER.length; k++) expect(side(MERGE_ORDER[k])).toBe(-side(MERGE_ORDER[k - 1]))
    // not simply outward or inward: the order looks drawn by chance, and is fixed
    const dist = MERGE_ORDER.map((i) => Math.abs(i - MIDDLE))
    expect(new Set(dist).size).toBeGreaterThan(1)
    expect(dist).not.toEqual([...dist].sort())
    // a brisk stagger, each eased in and out
    expect(LINEUP_T.mergeStagger).toBeGreaterThanOrEqual(0.25)
    expect(LINEUP_T.mergeStagger).toBeLessThanOrEqual(0.4)
    MERGE_ORDER.forEach((i, k) => expect(mergeFrom(i)).toBeCloseTo(LINEUP_T.merge + k * LINEUP_T.mergeStagger, 9))
    expect(mergeFrom(MIDDLE)).toBe(Infinity)
    for (const i of MERGE_ORDER) {
      const a = mergeFrom(i)
      expect(lineupAt(a).merge[i]).toBe(0)
      expect(lineupAt(a).shown[i]).toBe(1)
      // whole until it is near the middle one, then fading as it reaches it
      expect(lineupAt(a + LINEUP_T.mergeS * 0.4).shown[i]).toBe(1)
      expect(lineupAt(a + LINEUP_T.mergeS * 0.8).shown[i]).toBeLessThan(1)
      expect(lineupAt(a + LINEUP_T.mergeS)).toMatchObject({})
      expect(lineupAt(a + LINEUP_T.mergeS).merge[i]).toBe(1)
      expect(lineupAt(a + LINEUP_T.mergeS).shown[i]).toBe(0)
      // eased: still at both ends
      expect(lineupAt(a + 0.02).merge[i]).toBeLessThan(0.01)
    }
    const end = lineupAt(LINEUP_T.end)
    expect(end.shown).toEqual([0, 0, 1, 0, 0])
    expect(end.merge[MIDDLE]).toBe(0)
    // turned square to the camera as they come in, before the camera rises
    expect(LINEUP_T.square[1]).toBeLessThanOrEqual(LINEUP_T.rise[0] + 0.2)
  })

  it('rises to straight overhead and comes in close on its head and shoulders, after the last body is in', () => {
    const last = mergeFrom(MERGE_ORDER[MERGE_ORDER.length - 1]) + LINEUP_T.mergeS
    expect(LINEUP_T.rise[0]).toBeGreaterThanOrEqual(last - 0.3)
    expect(LINEUP_T.close[0]).toBeGreaterThan(LINEUP_T.rise[0])
    expect(lineupAt(LINEUP_T.close[1])).toMatchObject({ rise: 1, close: 1, gone: 0 })
    expect(lineupAt(LINEUP_T.rise[0]).rise).toBe(0)
    const css = src('sections/Lineup.tsx')
    expect(css).toMatch(/w = hw \* Math\.pow\(f\.hw \/ hw, close\)/)
  })

  it("registers the end card's mark over the head and shoulders seen from above: its middle on the head, its arms across the shoulders", () => {
    for (const [w, h] of [
      [1027, 578],
      [1440, 810],
      [390, 488],
    ]) {
      const mark = { x: w * 0.46, y: h * 0.3, size: Math.min(w, h) * 0.16 }
      const head = { x: 0.004, z: 0.031 }
      const f = topFraming(w, h, mark, head)
      // the camera looks straight down, the screen's right +x and its foot +z: a world point on the screen
      const screen = (x: number, z: number) => [(x - f.cx) * f.k + w / 2, (z - f.cz) * f.k + h / 2]
      const [sx, sy] = screen(head.x, head.z)
      expect(sx).toBeCloseTo(mark.x + (MARK_MIDDLE[0] / 24) * mark.size, 6)
      expect(sy).toBeCloseTo(mark.y + (MARK_MIDDLE[1] / 24) * mark.size, 6)
      // the body's width across, under the mark's arms
      expect(MARK_ACROSS * f.k).toBeCloseTo((MARK_ARMS / 24) * mark.size, 6)
      expect(f.hw / f.hh).toBeCloseTo(w / h, 6)
    }
    // across the adult's shoulders and the arms hanging at them, as the mannequin is built
    expect(MARK_ACROSS).toBeGreaterThan(0.48)
    expect(MARK_ACROSS).toBeLessThan(0.62)
  })

  it('fades the mark in over the body as the body fades away under it: a match dissolve, then the name and the promise', () => {
    expect(LOGO_T.mark).toEqual([B + LINEUP_T.mark[0], B + LINEUP_T.mark[1]])
    expect(LINEUP_T.mark[0]).toBeGreaterThanOrEqual(LINEUP_T.close[1])
    expect(LINEUP_T.gone[0]).toBeGreaterThan(LINEUP_T.mark[0])
    expect(LINEUP_T.gone[0]).toBeLessThan(LINEUP_T.mark[1])
    expect(logoAt(LOGO_T.mark[1]).mark).toBe(1)
    expect(lineupAt(LINEUP_T.gone[1]).gone).toBe(1)
    expect(LOGO_T.name.in).toBeGreaterThanOrEqual(LOGO_T.mark[1])
    expect(LOGO_T.tagline.in).toBeGreaterThan(LOGO_T.name.in)
    expect(LOGO_T.out[0]).toBeGreaterThanOrEqual(LOGO_T.name.out)
    const tsx = src('sections/Library.tsx')
    expect(tsx).toMatch(/<Lineup reel=\{reel\} markBox=\{markBox\} \/>/)
    expect(tsx).not.toMatch(/walkOff|<Words text=\{PROMISE\} \/>/)
  })
})

describe('the film: asking for less motion', () => {
  it('is a few stills in turn, one a shot at least, each where the picture rests', () => {
    expect(STILLS.length).toBeGreaterThanOrEqual(12)
    for (const t of STILLS) expect(t >= 0 && t < REEL_LENGTH).toBe(true)
    for (let i = 1; i < STILLS.length; i++) expect(STILLS[i]).toBeGreaterThan(STILLS[i - 1])
    expect(stillAt(0).t).toBe(STILLS[0])
    expect(stillAt(STILL_S + 0.01).t).toBe(STILLS[1])
    expect(stillAt(STILL_S * STILLS.length + 0.01).t).toBe(STILLS[0])
    for (const t of STILLS)
      for (const id of REEL_LAYERS) {
        expect([0, 1]).toContain(Math.round(layersAt(t)[id].o * 1000) / 1000)
        expect([0, 1]).toContain(Math.round(layersAt(t)[id].wipe * 1000) / 1000)
      }
    for (const t of STILLS.filter((x) => x < LIBRARY_S)) expect([0, 1]).toContain(libraryAt(t).pose.k)
    // the ending's stills at rest: no body half way in, the camera still
    for (const t of STILLS.filter((x) => x > B)) {
      const s = lineupAt(t - B)
      for (const v of [...s.merge, s.rise, s.close]) expect([0, 1]).toContain(v)
    }
    const shots = Object.values(SHOTS)
    shots.forEach((s, i) => expect(STILLS.some((t) => t >= s && t < (shots[i + 1] ?? REEL_LENGTH)), String(i)).toBe(true))
  })
})

describe('the film: its controls', () => {
  it('seeks along the bar under the pointer, held to its ends', () => {
    expect(timeAtX(0, 400)).toBe(0)
    expect(timeAtX(200, 400)).toBe(REEL_LENGTH / 2)
    expect(timeAtX(-30, 400)).toBe(0)
    expect(timeAtX(900, 400)).toBe(REEL_LENGTH)
    expect(timeAtX(10, 0)).toBe(0)
  })

  it('steps with the keys a slider takes', () => {
    expect(seekKey('ArrowRight', 10)).toBe(15)
    expect(seekKey('ArrowLeft', 2)).toBe(0)
    expect(seekKey('ArrowRight', REEL_LENGTH - 1)).toBeLessThan(REEL_LENGTH)
    expect(seekKey('Home', 30)).toBe(0)
    expect(seekKey('End', 3)).toBeLessThan(REEL_LENGTH)
    expect(seekKey('PageUp', 3)).toBe(18)
    for (const k of ['Enter', ' ', 'a', 'Tab']) expect(seekKey(k, 3)).toBeNull()
  })

  it('fills one bar, tells the time as a video does, and names the shot playing for a screen reader', () => {
    expect(fillAt(0)).toBe(0)
    expect(fillAt(REEL_LENGTH / 2)).toBeCloseTo(0.5, 9)
    expect(clock(0)).toBe('0:00')
    expect(clock(REEL_LENGTH)).toBe(`${Math.floor(REEL_LENGTH / 60)}:${String(Math.floor(REEL_LENGTH) % 60).padStart(2, '0')}`)
    expect(partAt(1)).toMatch(/^Figurant/)
    expect(partAt(SHOTS.library + 1)).toBe('The library')
    expect(partAt(SHOTS.quote + 1)).toBe('A drawing that answers back')
    expect(partAt(SHOTS.corner + 1)).toMatch(/wheelchair/)
    expect(partAt(SHOTS.merge + 1)).toMatch(/one mannequin/)
    expect(partAt(SHOTS.end + 1)).toBe('Figurant')
    PARTS.forEach((p, i) => expect(p.from).toBe(Object.values(SHOTS)[i]))
    for (let i = 1; i < PARTS.length; i++) expect(PARTS[i].from).toBeGreaterThan(PARTS[i - 1].from)
  })

  it('plays by time, not by the scroll, in a frame that keeps its shape, with no chapter names on its bar', () => {
    const tsx = src('sections/Library.tsx')
    const css = src('sections/library.css')
    expect(tsx).not.toMatch(/getBoundingClientRect\(\)\.top|scrollY|reel__mark/)
    expect(css).not.toMatch(/position:\s*sticky|100vh|100svh/)
    expect(css).toMatch(/\.reel__frame \{[^}]*aspect-ratio: var\(--library-aspect\);/)
    expect(tsx).toMatch(/IntersectionObserver/)
    expect(tsx).toMatch(/loopWhileVisible/)
    expect(tsx).toMatch(/role="slider"/)
    expect(tsx).toMatch(/aria-label=\{playing \? 'Pause' : 'Play'\}/)
    expect(tsx).toMatch(/scale\(\$\{scale/)
    expect(tsx).not.toMatch(/translate3d\(0, \$\{-lift/)
    expect(tsx).toMatch(/if \(!import\.meta\.env\.DEV\) return/)
  })
})

describe('out of the film since 2026-12-09: the access plan and the clinic, kept as modules', () => {
  const ts = every(0.05, 0, CLINIC_S)

  it("keeps the access plan's 46%, the apartment's real share", () => {
    expect(accessShare(1, access.reached.adult, access.reached.wheelchair)).toBe(46)
    expect(accessShare(0, access.reached.adult, access.reached.wheelchair)).toBe(100)
    expect(REEL_COPY.access).toBeTruthy()
  })

  it('moves the clinic camera without a jump, eased into and out of every shot', () => {
    for (let i = 1; i < ts.length; i++) {
      const a = clinicCam(ts[i - 1])
      const b = clinicCam(ts[i])
      expect(Math.abs(Math.log(b.dist / a.dist))).toBeLessThan(0.08)
      expect(Math.abs(b.az - a.az)).toBeLessThan(1.5)
      expect(Math.abs(b.el - a.el)).toBeLessThan(2.5)
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.6)
    }
    expect(clinicCam(0).el).toBe(90)
    expect(clinicCam(CLINIC_T.desk).el).toBeLessThan(70)
  })

  it("asks what the clinic's nurse sees: none of the routes from the desk, 45% from the counter", () => {
    const revised = clinicFilmAt(CLINIC_CUES.revise.out - 0.5, 0, 45)
    expect(revised.s.revise).toBe(1)
    expect(revised.pct).toBe(45)
    expect([REEL_COPY.sight.pct, REEL_COPY.revise.pct]).toEqual([
      Math.round(clinic.example.routes_seen.desk * 100),
      Math.round(clinic.example.routes_seen.counter * 100),
    ])
    const desk = sightsOf(clinic, 'desk')
    const counter = sightsOf(clinic, 'counter')
    for (const set of [desk, counter]) {
      expect(set.length).toBeGreaterThanOrEqual(3)
      expect(set.length).toBeLessThanOrEqual(SIGHTS)
    }
    const gaze = clinic.example.views.counter.gaze
    for (const s of counter.filter((q) => q.to[0] !== gaze[0] || q.to[1] !== gaze[1])) expect(inView([s.to[0], s.to[1]], clinic.example.views.counter)).toBe(true)
  })
})
