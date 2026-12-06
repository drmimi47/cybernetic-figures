import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHEVRONS, EDGES, GROUPS, LOOPS, NODES, litByLoop, type Loop } from '../src/flow/graph'
import { CYCLE, DRAW, FADE, INTRO, SEQUENCE, STAGGER, delays, litOf, nextIndex, steps } from '../src/flow/sequence'

/** The System section's cycle (flow/sequence.ts): the loops light up in turn, alone and together. */

const key = (loops: Loop[]) => [...loops].sort().join('+')
const every = [...NODES.map((n) => n.id), ...EDGES.map((e) => e.id), ...GROUPS.map((g) => g.id), ...CHEVRONS.map((c) => `chevron:${c.loop}`)]

describe('the cycle', () => {
  it('shows every loop alone, every pair and all three, each once, and never nothing', () => {
    const keys = SEQUENCE.map((s) => key(s.loops))
    expect(new Set(keys).size).toBe(keys.length)
    for (const l of LOOPS) expect(keys).toContain(key([l]))
    for (const [a, b] of [['live', 'static'], ['static', 'interactive'], ['interactive', 'live']] as Loop[][]) expect(keys).toContain(key([a, b]))
    expect(keys).toContain(key(LOOPS))
    // at least one loop always lit (the author's rule, 2026-12-05)
    for (const s of SEQUENCE) expect(s.loops.length, s.id).toBeGreaterThanOrEqual(1)
  })

  it('wraps from all three back to the first loop, which stays lit across the change', () => {
    const [last, first] = [SEQUENCE.at(-1)!, SEQUENCE[0]]
    expect(first.loops.every((l) => last.loops.includes(l))).toBe(true)
  })

  it('goes from each loop alone to the pairs to all three, each pair keeping a loop of the one before', () => {
    const sizes = SEQUENCE.map((s) => s.loops.length)
    expect(sizes).toEqual([1, 1, 1, 2, 2, 2, 3])
    for (let i = 4; i <= 5; i++) expect(SEQUENCE[i].loops.some((l) => SEQUENCE[i - 1].loops.includes(l)), SEQUENCE[i].id).toBe(true)
  })

  it('holds each state long enough to read and crossfades in about 600 ms', () => {
    for (const s of SEQUENCE.filter((x) => x.loops.length)) {
      expect(s.hold, s.id).toBeGreaterThanOrEqual(2200)
      expect(s.hold, s.id).toBeLessThanOrEqual(3500)
    }
    expect(FADE).toBeGreaterThanOrEqual(500)
    expect(FADE).toBeLessThanOrEqual(700)
    expect(INTRO).toBeLessThan(1500)
    expect(CYCLE).toBe(SEQUENCE.reduce((s, x) => s + x.hold, 0))
  })

  it('has every lit loop fully drawn well inside its hold', () => {
    const d = delays()
    const last = Math.max(...EDGES.map((e) => d.get(e.id)!)) + DRAW
    for (const s of SEQUENCE.filter((x) => x.loops.length)) expect(last, s.id).toBeLessThan(s.hold / 2)
  })

  it('wraps round', () => {
    expect(nextIndex(SEQUENCE.length - 1)).toBe(0)
    expect(nextIndex(0)).toBe(1)
  })

  it('keeps the CSS crossfade and draw the same as the module', () => {
    const css = readFileSync(new URL('../src/sections/flow.css', import.meta.url), 'utf8')
    expect(css).toContain(`--flow-fade: ${FADE}ms`)
    expect(css).toContain(`--flow-draw: ${DRAW}ms`)
  })
})

describe('what each state lights', () => {
  it('lights the union of its loops’ parts, and nothing with none', () => {
    for (const s of SEQUENCE) {
      const lit = litOf(s.loops)
      for (const l of s.loops) for (const id of litByLoop(l)) expect(lit.has(id), `${s.id}: ${id}`).toBe(true)
      for (const id of lit) {
        const ofLoop = s.loops.some((l) => litByLoop(l).has(id))
        const group = GROUPS.some((g) => g.id === id)
        expect(ofLoop || group, `${s.id}: ${id}`).toBe(true)
      }
    }
    expect(litOf([]).size).toBe(0)
  })

  it('lights a group when one of its members is lit', () => {
    for (const l of LOOPS) {
      const lit = litOf([l])
      for (const g of GROUPS) if (g.members.some((m) => lit.has(m))) expect(lit.has(g.id), `${l}: ${g.id}`).toBe(true)
    }
  })

  it('lights every part with all three, so nothing stays quiet then', () => {
    const lit = litOf(LOOPS)
    for (const id of every) expect(lit.has(id), id).toBe(true)
  })

  it('leaves each loop alone with parts of the others quiet', () => {
    for (const l of LOOPS) {
      const lit = litOf([l])
      const others = LOOPS.filter((x) => x !== l)
      expect(lit.has(`chevron:${l}`)).toBe(true)
      for (const o of others) expect(lit.has(`chevron:${o}`)).toBe(false)
    }
  })

  it('keeps the parts loops share lit from one state to the next (the seeds, rig, entourage and User refinement)', () => {
    for (let i = 0; i < SEQUENCE.length - 2; i++) {
      const a = litOf(SEQUENCE[i].loops)
      const b = litOf(SEQUENCE[i + 1].loops)
      for (const id of ['seed', 'rig', 'entourage', 'uref']) {
        expect(a.has(id), `${SEQUENCE[i].id}: ${id}`).toBe(true)
        expect(b.has(id), `${SEQUENCE[i + 1].id}: ${id}`).toBe(true)
      }
    }
  })
})

describe('the order down a loop', () => {
  it('lights each line no sooner than the line into the box it leaves', () => {
    const s = steps()
    for (const e of EDGES.filter((x) => !x.back)) {
      const into = EDGES.filter((x) => !x.back && x.to === e.from)
      for (const p of into) expect(s.get(e.id)!, `${p.id} before ${e.id}`).toBeGreaterThan(s.get(p.id)!)
    }
  })

  it('closes each loop last: its feedback lines after its forward ones', () => {
    const s = steps()
    // each feedback line starts after the forward line into the box it leaves
    for (const e of EDGES.filter((x) => x.back)) {
      const into = EDGES.filter((x) => x.to === e.from)
      for (const p of into) expect(s.get(e.id)!, `${p.id} before ${e.id}`).toBeGreaterThan(s.get(p.id)!)
    }
    expect(s.get('dvf-working')!).toBeGreaterThan(s.get('kinematic-dvf')!)
    expect(s.get('uref-seed')!).toBeGreaterThan(s.get('entourage-uref')!)
    expect(s.get('spf-human')!).toBeGreaterThan(s.get('solver-spf')!)
  })

  it('gives every node, group and line a delay, a STAGGER a step, a box lit as its first line reaches it', () => {
    const d = delays()
    for (const id of [...NODES.map((n) => n.id), ...EDGES.map((e) => e.id), ...GROUPS.map((g) => g.id)]) {
      expect(d.has(id), id).toBe(true)
      expect(d.get(id)!, id).toBeGreaterThanOrEqual(0)
    }
    // each loop's first box lights at once
    for (const id of ['rhino', 'revit', 'human']) expect(d.get(id), id).toBe(0)
    expect(d.get('rig-entourage')! - d.get('seed-rig')!).toBe(STAGGER)
    // the entourage lights after the line into it starts, before it ends
    expect(d.get('entourage')!).toBeGreaterThan(d.get('rig-entourage')!)
    expect(d.get('entourage')!).toBeLessThan(d.get('rig-entourage')! + DRAW)
  })
})
