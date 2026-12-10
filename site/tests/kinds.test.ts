import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Clinic } from '../src/data'
import { PALETTE } from '../src/palette'
import { FLOOR_GREY, KIND_INK, OTHER_GREY, kindFloor, kindInk, luma, rgbOf, toGrey } from '../src/story/kinds'
import { stateAt } from '../src/story/script'

/** Read's rooms, each kind its own floor (story/kinds.ts), seen through the page's grey layer (base.css body::after,
 *  grayscale(1)): the kinds must stay apart in grey. */

const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic
const kinds = [...new Set(clinic.plan.spaces.map((s) => s.type))]

describe("Read's kinds of room, under the page's grey layer", () => {
  it('gives every kind in the clinic a floor of its own grey, a clear step from every other', () => {
    // the looks the clinic's kinds take (a few kinds share an ink, so share a floor)
    const floors = [...new Set(kinds.map(kindFloor))]
    expect(floors.length).toBeGreaterThanOrEqual(6)
    const greys = floors.map(luma).sort()
    for (let i = 1; i < greys.length; i++) expect(greys[i] - greys[i - 1]).toBeGreaterThanOrEqual(0.06)
    // light enough to stay a floor under the walls' black and the figures
    for (const g of greys) expect(g).toBeGreaterThanOrEqual(0.55)
  })

  it('keeps each floor its ink: the ink lightened toward white to its step, hitting it', () => {
    for (const [ink, grey] of Object.entries(FLOOR_GREY)) {
      const hex = PALETTE[ink as keyof typeof FLOOR_GREY]
      const floor = toGrey(hex, grey)
      expect(Math.abs(luma(floor) - grey)).toBeLessThan(0.01)
      // the same hue: each channel moved the same share of the way to white (read off the channels with room to move,
      // where rounding to 8 bits says little)
      const a = rgbOf(hex)
      const b = rgbOf(floor)
      const shares = a.map((c, i) => (c < 0.85 ? (b[i] - c) / (1 - c) : null)).filter((v): v is number => v !== null)
      for (const s of shares) expect(Math.abs(s - shares[0])).toBeLessThan(0.02)
    }
    expect(Math.abs(luma(kindFloor('other')) - OTHER_GREY)).toBeLessThan(0.01)
  })

  it("draws every room's dot darker than its own floor, so it reads on it in grey", () => {
    for (const k of kinds) expect(luma(kindFloor(k)) - luma(kindInk(k)), k).toBeGreaterThanOrEqual(0.15)
  })

  it('shows the kinds at full strength while the plan is read, and faint before and after', () => {
    expect(stateAt(9.6).rooms).toBe(1)
    for (const p of [1.5, 5.5, 10.8]) {
      expect(stateAt(p).rooms).toBeGreaterThan(0)
      expect(stateAt(p).rooms).toBeLessThan(0.2)
    }
    expect(Object.keys(KIND_INK)).toContain('corridor')
  })
})
