/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOOKS, lookSrc, nearestStop, stepLook } from '../src/sections/renderStyles'

/** The Render section's style slider (sections/RenderPrompt.tsx, renderStyles.ts): every figure, and every one of the
 *  Render window's household, has its three drawn styles (scripts/export_render_styles.py), each the render's own size,
 *  so the wipe and the dots line up; and the slider's keys and snapping. */

const data = JSON.parse(readFileSync(new URL('../public/data/render_prompts.json', import.meta.url), 'utf8')) as {
  figures: { key: string }[]
}
/** the Plugins row's Render window restyles the household too (render/looks.ts) */
const household = JSON.parse(readFileSync(new URL('../public/data/household.json', import.meta.url), 'utf8')) as {
  people: { render: string }[]
}
const keys = [...new Set([...data.figures.map((f) => f.key), ...household.people.map((m) => m.render)])]
const pub = (src: string) => new URL(`../public${src}`, import.meta.url)

/** A PNG's width, height, bit depth and colour type, from its IHDR chunk. */
function pngHead(url: URL) {
  const b = readFileSync(url)
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG')
  expect(b.subarray(12, 16).toString('latin1')).toBe('IHDR')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), depth: b[24], colour: b[25] }
}

describe('the Render styles', () => {
  it('runs top to bottom: render, sketch, outline, poché', () => {
    expect(LOOKS.map((l) => l.id)).toEqual(['render', 'sketch', 'outline', 'poche'])
    expect(LOOKS.map((l) => l.name)).toEqual(['Render', 'Sketch', 'Outline', 'Poché'])
  })

  for (const key of keys) {
    it(`has all three drawn styles of ${key}, each the render's size, with alpha`, () => {
      const render = pngHead(pub(lookSrc(key, 'render')))
      for (const l of LOOKS.filter((l) => l.id !== 'render')) {
        const url = pub(lookSrc(key, l.id))
        expect(existsSync(url), `${l.id} of ${key}`).toBe(true)
        const head = pngHead(url)
        expect([head.width, head.height]).toEqual([render.width, render.height])
        expect(head.colour).toBe(6) // RGBA: the person on transparent
      }
    })
  }
})

describe('the style slider', () => {
  const n = LOOKS.length

  it('steps up and down one stop, and holds at the ends', () => {
    expect(stepLook(1, 'ArrowDown')).toBe(2)
    expect(stepLook(1, 'ArrowUp')).toBe(0)
    expect(stepLook(0, 'ArrowUp')).toBe(0)
    expect(stepLook(n - 1, 'ArrowDown')).toBe(n - 1)
  })

  it('takes Left and Right as Up and Down (the row on a phone)', () => {
    for (let at = 0; at < n; at++) {
      expect(stepLook(at, 'ArrowLeft')).toBe(stepLook(at, 'ArrowUp'))
      expect(stepLook(at, 'ArrowRight')).toBe(stepLook(at, 'ArrowDown'))
    }
  })

  it('goes to the first stop on Home and the last on End', () => {
    for (let at = 0; at < n; at++) {
      expect(stepLook(at, 'Home')).toBe(0)
      expect(stepLook(at, 'End')).toBe(n - 1)
    }
  })

  it('leaves every other key alone', () => {
    for (const key of ['Enter', ' ', 'Tab', 'a', 'PageUp', 'PageDown']) expect(stepLook(1, key)).toBeNull()
  })

  it('snaps a pointer to the nearest stop, in a column or a row', () => {
    const column = [0, 1, 2, 3].map((i) => ({ x: 10, y: 30 + i * 52 }))
    expect(nearestStop(80, 20, column)).toBe(0)
    expect(nearestStop(80, 30 + 52 * 1.4, column)).toBe(1)
    expect(nearestStop(10, 30 + 52 * 1.6, column)).toBe(2)
    expect(nearestStop(10, 999, column)).toBe(3)
    const row = [0, 1, 2, 3].map((i) => ({ x: 40 + i * 80, y: 16 }))
    expect(nearestStop(-50, 40, row)).toBe(0)
    expect(nearestStop(205, 30, row)).toBe(2)
  })
})
