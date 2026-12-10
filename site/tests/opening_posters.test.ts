/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { OPENING_POSTERS } from '../src/story/openingPosters'
import { BOX_IN_S, INTRO_S, OPEN, OPENING_LOAD, OPENING_STILL, openingAt } from '../src/story/script'
import { panelFloor, standBack } from '../src/story/stage'

/** The opening's posters (Opening.tsx `posterFor`, scripts/export_opening_posters.mjs): its first frame as a still,
 *  under the title from the page's first paint until the stage's canvas has faded in over it (2026-12-09, the author:
 *  "shows the drawing behind the opening text instead of just showing white background for a split second"). */

const site = (f: string) => new URL(`../${f}`, import.meta.url)
const read = (f: string) => readFileSync(site(f), 'utf8')

describe('the opening’s posters', () => {
  const posters = Object.entries(OPENING_POSTERS)

  it.each(posters)('%s is a small WebP in public/', (_, p) => {
    const file = site(`public${p.src}`)
    expect(existsSync(file)).toBe(true)
    const bytes = readFileSync(file)
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF')
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP')
    expect(statSync(file).size).toBeLessThan(80 * 1024)
  })

  it.each(posters)('%s is preloaded by index.html, by the media query Opening.tsx picks it by', (id, p) => {
    const html = read('index.html')
    const link = html.match(new RegExp(`<link rel="preload" as="image"[^>]*href="${p.src}"[^>]*>`))?.[0]
    expect(link).toBeTruthy()
    expect(link).toMatch(/fetchpriority="high"/)
    const media = link!.match(/media="([^"]*)"/)![1]
    const MEDIA: Record<string, string> = {
      still: '(prefers-reduced-motion: reduce)',
      'load-tall': '(prefers-reduced-motion: no-preference) and (max-aspect-ratio: 3/5)',
      'load-wide': '(prefers-reduced-motion: no-preference) and (min-aspect-ratio: 3/5)',
      'load-square': '(prefers-reduced-motion: no-preference) and (max-aspect-ratio: 5/4)',
    }
    expect(media).toBe(MEDIA[id])
  })

  it('Opening.tsx lays them under its canvas and takes them away', () => {
    const src = read('src/story/Opening.tsx')
    expect(src).toMatch(/const POSTER_TALL = '\(max-aspect-ratio: 3\/5\)'/)
    expect(src).toMatch(/const POSTER_SQUARE = '\(max-aspect-ratio: 5\/4\)'/)
    expect(src).toMatch(/\[P\.still\]/)
    expect(src).toMatch(/\[P\['load-square'\], P\['load-tall'\]\]/)
    expect(src).toMatch(/\[P\['load-wide'\], P\['load-square'\]\] : \[P\['load-wide'\]\]/)
    expect(src).toMatch(/className="opening__poster"/)
    // before the canvas's host, so the canvas lies over them
    expect(src.indexOf('className="opening__posters"')).toBeLessThan(src.indexOf('className="opening__host"'))
    expect(src).toMatch(/panelFloor\(shot,/)
    expect(src).toMatch(/setPosters\(\[\]\)/)
  })

  it('each holds the stretch of the plan its shot looks at: the hall as the page loads, the whole floor with less motion', () => {
    const load = openingAt(OPENING_LOAD.intro).cam
    for (const id of ['load-wide', 'load-square', 'load-tall'] as const) {
      const p = OPENING_POSTERS[id]
      expect(p.x0).toBeLessThan(load.x - 4.6)
      expect(p.x1).toBeGreaterThan(load.x + 4.6)
      expect(p.y0).toBeLessThan(load.y - 7.9)
      expect(p.y1).toBeGreaterThan(load.y + 5.9)
    }
    // a wide picture up to 3.2 times as wide as it is high above the box (6 m of the floor either side of the point for
    // every 1 of that), and a near-square one, stood back (1.39 times at 1:1, stage.ts standBack), as high
    expect(OPENING_POSTERS['load-wide'].x1 - load.x).toBeGreaterThan(18.9)
    expect(OPENING_POSTERS['load-wide'].x0 - load.x).toBeLessThan(-18.9)
    expect(OPENING_POSTERS['load-square'].y1 - load.y).toBeGreaterThan(8.29)
    // the floor as drawn (data.ts OUTSIDE: x -52.3..0.4, y -0.4..56.5)
    const s = OPENING_POSTERS.still
    expect(s.x0).toBeLessThan(-52.3)
    expect(s.x1).toBeGreaterThan(0.4)
    expect(s.y0).toBeLessThan(-0.4)
    expect(s.y1).toBeGreaterThan(56.5)
  })

  it('the first shots are straight down, and the clinic holds still while its canvas fades in over the poster', () => {
    // straight down on the flat drawing, the picture is the plan scaled and moved: one poster fits every screen
    expect(openingAt(OPENING_LOAD.intro).cam.el).toBe(90)
    expect(openingAt(OPENING_STILL.intro).cam.el).toBe(90)
    // the canvas fades in over 0.5 s (story.css; the box with it, BOX_IN_S): no pull, no figure before it has
    expect((OPEN.pull[0] - OPENING_LOAD.intro) * INTRO_S).toBeGreaterThan(BOX_IN_S)
    expect((OPEN.wave[0] - OPENING_LOAD.intro) * INTRO_S).toBeGreaterThan(BOX_IN_S)
  })

  it('panelFloor puts a point of the floor where the stage’s camera draws it', () => {
    const c = openingAt(OPENING_LOAD.intro).cam
    for (const [w, h, dock] of [
      [1440, 837, 138],
      [1280, 670, 129],
      [390, 785, 120],
      [768, 952, 135],
      [3000, 900, 300],
    ]) {
      // the stage's camera for a panel's straight-down shot (stage.ts placeCamera)
      const usable = h - Math.min(dock, h * 0.5)
      const dist = c.dist * standBack(c, w / usable, usable) * (h / usable)
      const cam = new THREE.PerspectiveCamera(20, w / h, 0.5, 900)
      cam.position.set(c.x, dist, -c.y)
      cam.up.set(0, 0, -1)
      cam.lookAt(c.x, 0, -c.y)
      cam.setViewOffset(w, h, 0, Math.min(dock, h * 0.5) / 2, w, h)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      const f = panelFloor(c, w, h, dock)
      for (const [x, y] of [
        [c.x, c.y],
        [c.x + 7, c.y - 3],
        [c.x - 12, c.y + 5],
      ]) {
        const v = new THREE.Vector3(x, 0, -y).project(cam)
        expect((v.x + 1) * 0.5 * w).toBeCloseTo(f.x + (x - c.x) * f.scale, 2)
        expect((1 - v.y) * 0.5 * h).toBeCloseTo(f.y - (y - c.y) * f.scale, 2)
      }
    }
  })
})
