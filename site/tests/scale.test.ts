/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** The scale (styles/tokens.css, README "Scale", 2026-12-09): the page on a desktop as it looks at the browser's 85%
 *  zoom, by the root's font-size, every size of the design in rem; phones and tablets at 100%. */

const SRC = new URL('../src/', import.meta.url)
const read = (f: string) => readFileSync(new URL(f, SRC), 'utf8')
const tokens = read('styles/tokens.css')
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '')

/** the root's font-size rule, worked out for a window `w` px wide at the default 16 px: the clamp of tokens.css */
function rootPx(w: number, scale: number): number {
  const mid = 16 - (w - 1100) * (1 - scale) * (16 / 300)
  return Math.min(16, Math.max(scale * 16, mid))
}

describe('the scale', () => {
  const root = /:root\s*\{\s*--ui-scale:\s*([\d.]+);\s*font-size:\s*([^;]+);/.exec(noComments(tokens))

  it('has one factor, --ui-scale, about the browser’s 85 to 90%', () => {
    expect(root).not.toBeNull()
    const s = Number(root![1])
    expect(s).toBeGreaterThanOrEqual(0.85)
    expect(s).toBeLessThanOrEqual(0.9)
  })

  it('sets the root’s font-size from it: 100% to 1100 px wide, easing to the factor by 1400 px', () => {
    expect(root![2]).toBe(
      'clamp(calc(var(--ui-scale) * 100%), calc(100% - (100vw - 1100px) * (1 - var(--ui-scale)) * 16 / 300), 100%)',
    )
    const s = Number(root![1])
    // a phone, a tablet upright and on its side, a small laptop: untouched
    for (const w of [390, 768, 1024, 1100]) expect(rootPx(w, s)).toBe(16)
    // a desktop: the factor
    for (const w of [1400, 1440, 1920, 2560]) expect(rootPx(w, s)).toBeCloseTo(16 * s, 6)
    // in between, a slope, no step
    expect(rootPx(1280, s)).toBeGreaterThan(16 * s)
    expect(rootPx(1280, s)).toBeLessThan(16)
    // body text holds 13.6 px at the least (1 rem)
    expect(16 * s).toBeGreaterThanOrEqual(13.6)
  })

  it('leaves no breakpoint above the ramp’s start, so a phone’s and a tablet’s layouts are as they were', () => {
    const css = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith('.css'))
    for (const f of css) {
      for (const m of read(f).matchAll(/@media[^{]*\((?:max|min)-width:\s*([\d.]+)px\)/g)) {
        expect(Number(m[1]), `${f}: ${m[0]}`).toBeLessThanOrEqual(1100)
      }
    }
  })

  it('writes the design’s sizes in rem: no px length of 4 or more in the page’s stylesheets but the kept kinds', () => {
    // the page's stylesheets; not base.css (not to be edited: its pill is set again from the tokens), the demo's own
    // dark UI (px, as it reads them in its code), the looks study or the dev tools
    const files = (readdirSync(SRC, { recursive: true }) as string[])
      .map((f) => f.replace(/\\/g, '/'))
      .filter((f) => f.endsWith('.css'))
      .filter((f) => !/^(looks\/|demo\/|styles\/base\.css$|sections\/demo\.css$|components\/debug-ruler\.css$|positioning\/editor\.css$)/.test(f))
    expect(files.length).toBeGreaterThan(20)
    const kept = /^\s*(-webkit-)?(border(?!-radius)[a-z-]*|outline[a-z-]*|stroke-width|text-decoration-thickness|text-underline-offset|backdrop-filter|filter|--focus-[a-z-]*|--rule-width|--btn-edge|--icon-stroke|--radius-pill)\s*:/
    for (const f of files) {
      for (const line of noComments(read(f)).split('\n')) {
        // (the scale's own rule, its ramp's start in px)
        if (/^\s*@(media|container|supports)/.test(line) || kept.test(line) || line.includes('var(--ui-scale)')) continue
        // a floor under a rem size (max(2rem, 32px): a tap target, a label kept readable) is px on purpose
        const sized = line.replace(/max\(\s*[\d.]+rem,\s*[\d.]+px\s*\)/g, '')
        for (const m of sized.matchAll(/(?<![\w.#-])(\d+(?:\.\d+)?)px\b/g)) {
          // 999 px: a pill's corner, any size
          if (Number(m[1]) >= 4 && Number(m[1]) !== 999) throw new Error(`${f}: ${line.trim()}`)
        }
      }
    }
  })

  it('sets base.css’s pill again from the tokens, so it scales with the rest', () => {
    expect(tokens).toMatch(/html \.btn\s*\{[^}]*height: var\(--btn-h\);[^}]*padding: 0 var\(--btn-pad\);[^}]*font-size: var\(--btn-font\);/)
  })
})
