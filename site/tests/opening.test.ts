import { describe, expect, it } from 'vitest'
import {
  BOX_IN_S,
  DRAWINGS,
  FADE_S,
  INTRO_S,
  LOAD_BEAT,
  LOOP,
  OPEN,
  OPENING_LOAD,
  OPENING_START,
  OPENING_STILL,
  STILL_S,
  TIMING,
  backInView,
  boxShown,
  nextOpening,
  nextStill,
  openingShown,
  stayOn,
  toBrief,
  typedShare,
  type Opening,
} from '../src/story/script'

const FRAME = 1 / 60

/** The opening after `s` seconds, a frame at a time. */
function run(o: Opening, s: number, step = nextOpening): Opening {
  for (let t = 0; t < s; t += FRAME) o = step(o, FRAME)
  return o
}

/** s one drawing takes from the start of its typing round to the start of the next one's: played, held, faded out */
const cycleOf = (d: (typeof DRAWINGS)[number]) => {
  const T = TIMING[d]
  return T.intro * (1 - T.open.type[0]) + T.hold + FADE_S
}

describe('the opening card, looped like a video', () => {
  it('plays to the title in its own time, then holds on it', () => {
    const half = run(OPENING_START, INTRO_S / 2)
    expect(half.phase).toBe('play')
    expect(half.intro).toBeGreaterThan(0.45)
    expect(half.intro).toBeLessThan(0.55)
    const done = run(OPENING_START, INTRO_S + 0.1)
    expect(done).toMatchObject({ drawing: 0, intro: 1, phase: 'hold' })
  })

  it('after its hold fades out as it stands, never rewound, and the next plays from the start of its typing', () => {
    const fading = run(OPENING_START, INTRO_S + LOOP.hold + 0.2)
    expect(fading).toMatchObject({ drawing: 0, phase: 'out', leave: true, intro: 1 })
    const next = run(fading, FADE_S)
    expect(next).toMatchObject({ drawing: 1, phase: 'play', leave: false })
    expect(next.intro).toBeGreaterThanOrEqual(TIMING[DRAWINGS[next.drawing]].open.type[0])
    expect(next.intro).toBeLessThan(TIMING[DRAWINGS[next.drawing]].open.type[0] + 0.05)
    // the whole floor stays as it is until it has faded: the camera never goes back in
    for (let t = 0; t < INTRO_S + LOOP.hold + FADE_S - 0.05; t += 0.25) {
      const o = run(OPENING_START, t)
      if (o.phase !== 'play') expect(o.intro).toBe(1)
    }
  })

  it('moves on soon when brought back into view on the title, and is left alone otherwise', () => {
    const onTitle = run(OPENING_START, INTRO_S + 0.5)
    expect(run(backInView(onTitle), LOOP.back + 0.1).phase).toBe('out')
    const playing = run(OPENING_START, 3)
    expect(backInView(playing)).toEqual(playing)
  })

  it('times the clinic as the others: 12.5 s of play, a short hold on the whole floor', () => {
    expect(DRAWINGS[0]).toBe('clinic')
    expect(TIMING.clinic).toEqual({ intro: INTRO_S, open: OPEN, hold: LOOP.hold, rewind: LOOP.rewind })
    expect(INTRO_S).toBe(12.5)
    expect(LOOP).toEqual({ hold: 2.5, back: 1.6, rewind: 2.4 })
    // the camera is up on the whole floor only for the end of its play and the hold
    expect((1 - OPEN.pull[1]) * INTRO_S + LOOP.hold).toBeLessThan(3)
  })
})

describe('three drawings in turn', () => {
  it('plays the clinic, then the house, then the park, and the clinic again', () => {
    expect(DRAWINGS).toEqual(['clinic', 'house', 'park'])
    let o = run(OPENING_START, INTRO_S * OPEN.type[0])
    const seen: number[] = [o.drawing]
    for (let i = 0; i < 4; i++) {
      o = run(o, cycleOf(DRAWINGS[o.drawing]) + 0.05)
      seen.push(o.drawing)
    }
    expect(seen).toEqual([0, 1, 2, 0, 1])
  })

  it('times each drawing on its own: types, presses, lets go, populates, in that order', () => {
    for (const d of DRAWINGS) {
      const { open, intro, hold, rewind } = TIMING[d]
      expect(open.type[0]).toBeLessThan(open.type[1])
      expect(open.type[1]).toBeLessThan(open.press[0])
      expect(open.press[1]).toBeLessThanOrEqual(open.away[0])
      expect(open.wave[0]).toBeGreaterThanOrEqual(open.press[1])
      expect(open.wave[1]).toBeLessThanOrEqual(1)
      expect(open.pull[1]).toBeLessThanOrEqual(1)
      // the camera moves only once the brief is written
      expect(open.pull[0]).toBeGreaterThan(open.type[1])
      for (const s of [intro, hold, rewind]) expect(s).toBeGreaterThan(0)
    }
  })

  it('spends the same time on each, 15 s, and goes round all three in 45 s', () => {
    for (const d of DRAWINGS) expect(cycleOf(d)).toBeCloseTo(15, 6)
    const total = DRAWINGS.reduce((s, d) => s + cycleOf(d), 0)
    expect(total).toBeCloseTo(45, 6)
    // and each one, played from its start, holds when it should
    let o: Opening = { ...OPENING_START, intro: OPEN.type[0] }
    for (const d of DRAWINGS) {
      const T = TIMING[d]
      const at = run(o, T.intro * (1 - T.open.type[0]) + 0.05)
      expect(at).toMatchObject({ drawing: DRAWINGS.indexOf(d), phase: 'hold', intro: 1 })
      o = run(at, T.hold + FADE_S)
    }
  })

  it('fades to the paper where it ended, and in as the next comes on', () => {
    const held = run(OPENING_START, INTRO_S + LOOP.hold - 0.05)
    expect(held.phase).toBe('hold')
    expect(openingShown(held)).toBe(1)
    const late = run(held, 0.05 + FADE_S / 2)
    expect(late).toMatchObject({ drawing: 0, phase: 'out', intro: 1 })
    expect(openingShown(late)).toBeGreaterThan(0.2)
    expect(openingShown(late)).toBeLessThan(0.8)
    // (a frame or two for the steps from the hold to the fade, and from the fade to the next)
    const next = run(held, 0.05 + FADE_S + 3 * FRAME)
    expect(next.drawing).toBe(1)
    expect(openingShown(next)).toBeLessThan(0.2)
    expect(openingShown(run(next, FADE_S + 0.05))).toBe(1)
    // a rewind that stays on the drawing (the box taken back) never fades
    const back: Opening = { ...run(OPENING_START, 3), phase: 'rewind', intro: OPEN.type[1], leave: false }
    for (let t = 0; t < 1; t += 0.1) expect(openingShown(run(back, t))).toBe(1)
  })

  it('with less motion, shows each drawing populated and still, then the next', () => {
    expect(OPENING_STILL).toMatchObject({ drawing: 0, intro: 1, phase: 'hold' })
    const o = run(OPENING_STILL, STILL_S / 2, nextStill)
    expect(o).toMatchObject({ drawing: 0, intro: 1 })
    expect(openingShown(o, true)).toBe(1)
    const fading = run(OPENING_STILL, STILL_S - FADE_S / 2, nextStill)
    expect(openingShown(fading, true)).toBeLessThan(0.8)
    const seen = [0, 1, 2, 3].map((k) => run(OPENING_STILL, STILL_S * k + 0.5, nextStill).drawing)
    expect(seen).toEqual([0, 1, 2, 0])
    for (const k of [0, 1, 2]) expect(run(OPENING_STILL, STILL_S * k + 0.5, nextStill).intro).toBe(1)
  })
})

describe("the reader's own brief", () => {
  /** toBrief a frame at a time until it is back at the brief, and how long that took */
  function back(o: Opening): [Opening, number] {
    let s = 0
    while (o.phase !== 'play' || s === 0) {
      o = toBrief(o, FRAME)
      s += FRAME
      if (s > 10) break
    }
    return [o, s]
  }

  it('sent from the full floor, rewinds to the brief written and unsent, at the rewind pace', () => {
    const full = run(OPENING_START, INTRO_S + 1)
    const [at, s] = back(full)
    expect(at).toMatchObject({ drawing: 0, intro: OPEN.type[1], phase: 'play', held: 0, leave: false })
    const pace = LOOP.rewind * ((1 - OPEN.type[1]) / (1 - OPEN.type[0]))
    expect(s).toBeGreaterThan(pace - 0.1)
    expect(s).toBeLessThan(pace + 0.1)
  })

  it('sent while the opening types its own, is at the brief at once (the camera has not moved yet)', () => {
    const typing = run(OPENING_START, 2)
    expect(typing.intro).toBeLessThan(OPEN.type[1])
    expect(toBrief(typing, FRAME)).toMatchObject({ drawing: 0, intro: OPEN.type[1], phase: 'play', held: 0 })
    expect(OPEN.type[1]).toBeLessThan(Math.min(OPEN.press[0], OPEN.pull[0], OPEN.wave[0]))
  })

  it('then plays as the opening does: pressed, populated, held', () => {
    const [at] = back(run(OPENING_START, INTRO_S + 1))
    const pressed = run(at, (OPEN.press[0] - OPEN.type[1] + 0.01) * INTRO_S)
    expect(pressed.intro).toBeGreaterThanOrEqual(OPEN.press[0])
    expect(run(at, (1 - OPEN.type[1]) * INTRO_S + 0.1)).toMatchObject({ intro: 1, phase: 'hold' })
  })

  it('is played by the drawing on screen, whichever it is, at that drawing\'s own brief', () => {
    for (const [i, d] of DRAWINGS.entries()) {
      const T = TIMING[d]
      const full: Opening = { ...OPENING_START, drawing: i, intro: 1, phase: 'hold', held: 0.5 }
      const [at, s] = back(full)
      expect(at).toMatchObject({ drawing: i, intro: T.open.type[1], phase: 'play', leave: false })
      const pace = T.rewind * ((1 - T.open.type[1]) / (1 - T.open.type[0]))
      expect(s).toBeGreaterThan(pace - 0.1)
      expect(s).toBeLessThan(pace + 0.1)
      // typing its own: at the brief at once
      const typing: Opening = { ...OPENING_START, drawing: i, intro: (T.open.type[0] + T.open.type[1]) / 2 }
      expect(toBrief(typing, FRAME)).toMatchObject({ drawing: i, intro: T.open.type[1], phase: 'play' })
    }
  })

  it('sent while a drawing fades out to leave, keeps that drawing and fades back in', () => {
    const leaving = run(OPENING_START, INTRO_S + LOOP.hold + FADE_S / 2)
    expect(leaving).toMatchObject({ drawing: 0, phase: 'out', leave: true })
    const shown = openingShown(leaving)
    expect(shown).toBeLessThan(1)
    const [at] = back(leaving)
    expect(at.drawing).toBe(0)
    expect(openingShown(toBrief(leaving, FRAME))).toBeGreaterThanOrEqual(shown - 0.01)
    expect(openingShown(run(at, FADE_S))).toBe(1)
  })

  it('written in while a drawing fades out, keeps that drawing, fades back in and holds a moment more', () => {
    const leaving = run(OPENING_START, INTRO_S + LOOP.hold + FADE_S / 2)
    const shown = openingShown(leaving)
    const stayed = stayOn(leaving)
    expect(stayed).toMatchObject({ drawing: 0, phase: 'hold', leave: false, intro: 1, held: LOOP.hold - LOOP.back })
    expect(openingShown(stayed)).toBeCloseTo(shown, 6)
    expect(openingShown(run(stayed, FADE_S))).toBe(1)
    expect(run(stayed, LOOP.back - 0.1).phase).toBe('hold')
    // anything but a fade out is left as it is
    const holding = run(OPENING_START, INTRO_S + 1)
    expect(stayOn(holding)).toBe(holding)
  })
})

describe('as the page loads', () => {
  it("opens on the clinic's brief written in the box, a beat before it is sent, the camera not yet moved", () => {
    expect(OPENING_LOAD).toMatchObject({ drawing: 0, phase: 'play', typed: true, leave: false })
    expect(typedShare(OPENING_LOAD)).toBe(1)
    expect(openingShown(OPENING_LOAD)).toBe(1)
    // the beat: long enough to see it is a brief, short enough that no one waits
    expect((OPEN.press[0] - OPENING_LOAD.intro) * INTRO_S).toBeCloseTo(LOAD_BEAT, 9)
    expect(LOAD_BEAT).toBeGreaterThanOrEqual(0.3)
    expect(LOAD_BEAT).toBeLessThanOrEqual(1)
    expect(OPENING_LOAD.intro).toBeLessThan(Math.min(OPEN.press[0], OPEN.pull[0], OPEN.wave[0]))
    // the box is in before the button is pressed, and at once with less motion
    expect(BOX_IN_S).toBeLessThanOrEqual(LOAD_BEAT)
    expect(boxShown(0)).toBe(0)
    expect(boxShown(BOX_IN_S)).toBe(1)
    expect(boxShown(LOAD_BEAT)).toBe(1)
    expect(boxShown(0, true)).toBe(1)
    let was = 0
    for (let s = 0; s <= 1; s += FRAME) {
      expect(boxShown(s)).toBeGreaterThanOrEqual(was)
      was = boxShown(s)
    }
  })

  it('then plays as always, the brief written all along: pressed, populated, held, sooner than a typed round', () => {
    const play = (1 - OPENING_LOAD.intro) * INTRO_S
    for (let s = 0; s < play; s += 0.25) {
      const o = run(OPENING_LOAD, s)
      expect(o.drawing).toBe(0)
      expect(typedShare(o), `${s}`).toBe(1)
    }
    expect(run(OPENING_LOAD, LOAD_BEAT + 0.05).intro).toBeGreaterThanOrEqual(OPEN.press[0])
    expect(run(OPENING_LOAD, play + 0.05)).toMatchObject({ drawing: 0, intro: 1, phase: 'hold' })
    expect(play + LOOP.hold + FADE_S).toBeLessThan(cycleOf('clinic'))
  })

  it('types the next drawings, and the clinic when the loop comes round to it, from the empty box', () => {
    /** a frame at a time to the next drawing come on */
    const next = (o: Opening) => {
      const from = o.drawing
      for (let s = 0; o.drawing === from && s < 20; s += FRAME) o = nextOpening(o, FRAME)
      return o
    }
    let o = next(OPENING_LOAD)
    const seen: number[] = []
    for (let i = 0; i < 3; i++) {
      const d = DRAWINGS[o.drawing]
      const { type } = TIMING[d].open
      seen.push(o.drawing)
      expect(o.typed, d).toBeFalsy()
      expect(typedShare(o), d).toBe(0)
      const mid = run(o, ((type[1] - type[0]) / 2) * TIMING[d].intro)
      expect(typedShare(mid), d).toBeGreaterThan(0.3)
      expect(typedShare(mid), d).toBeLessThan(0.7)
      expect(typedShare(run(o, (type[1] - type[0]) * TIMING[d].intro + 0.05)), d).toBe(1)
      o = next(o)
    }
    expect(seen).toEqual([1, 2, 0])
  })

  it('types it again when taken back to it: rewound, or the reader sends one of their own', () => {
    const playing = run(OPENING_LOAD, 3)
    let rewound: Opening = { ...playing, phase: 'rewind' }
    while (rewound.phase === 'rewind') rewound = nextOpening(rewound, FRAME)
    expect(rewound).toMatchObject({ drawing: 0, phase: 'play', typed: false })
    expect(typedShare(rewound)).toBeLessThan(0.05)
    expect(toBrief(playing, FRAME).typed).toBe(false)
    // with less motion it stands populated and still, the brief written
    expect(typedShare(OPENING_STILL)).toBe(1)
  })
})
