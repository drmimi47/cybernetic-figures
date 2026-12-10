import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { wheelZoomOf } from '../src/demo/wheelZoom'
import { isZoomChord, onPixelRatioChange, syncPixelRatio, withCommand } from '../src/zoom'

/** The browser's page zoom (Ctrl/Cmd with -, + or =, 0, and Ctrl + wheel) is never taken by the site (src/zoom.ts),
 *  with one scoped exception since 2026-12-09: Ctrl + wheel (and a trackpad pinch) over the demo window's stage zooms
 *  its plan (demo/wheelZoom.ts, WHEEL_OK below); the keys stay the browser's there too. */

const mods = (ctrl: boolean, meta = false) => ({ ctrlKey: ctrl, metaKey: meta })

describe('zoom chords', () => {
  it('Ctrl or Cmd with -, +, = or 0 is a zoom chord, by key or by its place on the keyboard', () => {
    for (const key of ['-', '_', '=', '+', '0']) {
      expect(isZoomChord({ ...mods(true), key })).toBe(true)
      expect(isZoomChord({ ...mods(false, true), key })).toBe(true)
    }
    for (const code of ['Minus', 'Equal', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0']) {
      expect(isZoomChord({ ...mods(true), key: 'x', code })).toBe(true)
    }
  })
  it('the same keys alone, or other chords, are not', () => {
    for (const key of ['-', '=', '+', '0']) expect(isZoomChord({ ...mods(false), key })).toBe(false)
    expect(isZoomChord({ ...mods(true), key: 'z' })).toBe(false)
    expect(isZoomChord({ ...mods(true), key: 'ArrowLeft', code: 'ArrowLeft' })).toBe(false)
  })
  it('withCommand: Ctrl or Cmd held', () => {
    expect(withCommand(mods(true))).toBe(true)
    expect(withCommand(mods(false, true))).toBe(true)
    expect(withCommand(mods(false))).toBe(false)
  })
})

describe('the pixel ratio follows the zoom', () => {
  const g = globalThis as unknown as { window?: unknown }
  const had = 'window' in g
  const before = g.window
  afterEach(() => {
    if (had) g.window = before
    else delete g.window
  })

  it('syncPixelRatio sets the page ratio, held to the cap, only when it changed', () => {
    let set = 0
    let ratio = 1
    const r = { getPixelRatio: () => ratio, setPixelRatio: (v: number) => ((ratio = v), set++) }
    g.window = { devicePixelRatio: 1 }
    expect(syncPixelRatio(r, 2)).toBe(false)
    g.window = { devicePixelRatio: 1.5 } // zoomed to 150%
    expect(syncPixelRatio(r, 2)).toBe(true)
    expect(ratio).toBe(1.5)
    g.window = { devicePixelRatio: 3 } // zoomed to 300%: held to the cap
    syncPixelRatio(r, 2)
    expect(ratio).toBe(2)
    g.window = { devicePixelRatio: 0.5 } // zoomed out to 50%
    syncPixelRatio(r, 2)
    expect(ratio).toBe(0.5)
    expect(set).toBe(3)
  })

  it('onPixelRatioChange calls back on each change, watching the new ratio after it, until stopped', () => {
    const queries: { q: string; on: (() => void) | null }[] = []
    const win = {
      devicePixelRatio: 1,
      matchMedia: (q: string) => {
        const m = { q, on: null as (() => void) | null }
        queries.push(m)
        return {
          addEventListener: (_: string, f: () => void) => (m.on = f),
          removeEventListener: (_: string, f: () => void) => m.on === f && (m.on = null),
        }
      },
    }
    g.window = win
    let calls = 0
    const stop = onPixelRatioChange(() => calls++)
    expect(queries.at(-1)!.q).toBe('(resolution: 1dppx)')
    win.devicePixelRatio = 1.25
    queries.at(-1)!.on!()
    expect(calls).toBe(1)
    expect(queries.at(-1)!.q).toBe('(resolution: 1.25dppx)')
    expect(queries.filter((m) => m.on).length).toBe(1)
    stop()
    expect(queries.filter((m) => m.on).length).toBe(0)
  })
})

/* ---- every handler on the site leaves the zoom to the browser ---------------------------------------------------- */

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(n) ? [p] : []
  })
}
const files = sources(SRC).map((p) => ({ path: relative(SRC, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }))

/** wheel handlers that take Ctrl + wheel for themselves, and why: only one, scoped to its element */
const WHEEL_OK: Record<string, string> = {
  // the demo window's stage: Ctrl + wheel (and a pinch) over the plan zooms it (demo/wheelZoom.ts); elsewhere the browser's
  'demo/DemoApp.tsx': 'Ctrl + wheel over the demo stage zooms its plan',
}

/** key handlers that act on plain keys only and may keep a Ctrl/Cmd chord of their own, and why */
const KEYS_OK: Record<string, string> = {
  // Enter sends the brief, Shift+Enter breaks the line; Ctrl/Cmd+Enter sending too is wanted, and is no browser chord
  'story/Opening.tsx': 'Enter only',
}

describe('the site never takes the page zoom', () => {
  it('every key handler steps aside for Ctrl/Cmd chords (src/zoom.ts withCommand)', () => {
    const handlers = files.filter((f) => /addEventListener\(\s*'key(down|up|press)'|onKey(Down|Up)=/.test(f.text))
    expect(handlers.length).toBeGreaterThan(8)
    const missing = handlers.filter((f) => !KEYS_OK[f.path] && !/\b(withCommand|isZoomChord)\(/.test(f.text)).map((f) => f.path)
    expect(missing).toEqual([])
  })

  it('every wheel handler lets Ctrl + wheel (and a trackpad pinch) through, but the demo stage’s', () => {
    const wheels = files.filter((f) => /addEventListener\(\s*'wheel'/.test(f.text))
    expect(wheels.length).toBeGreaterThan(0)
    expect(wheels.filter((f) => !WHEEL_OK[f.path] && !/\bwithCommand\(/.test(f.text)).map((f) => f.path)).toEqual([])
    // no wheel handler on the window or the document: a page-wide one would take the browser's zoom everywhere
    expect(files.filter((f) => /(window|document)\.addEventListener\(\s*'wheel'/.test(f.text)).map((f) => f.path)).toEqual([])
  })

  it('the one exception: Ctrl + wheel over the demo window’s stage zooms its plan, nowhere else', () => {
    // the 2026-12-09 ask: Ctrl + wheel and a pinch zoom the plan about the pointer, there only (demo/wheelZoom.ts)
    expect(Object.keys(WHEEL_OK)).toEqual(['demo/DemoApp.tsx'])
    const app = files.find((f) => f.path === 'demo/DemoApp.tsx')!.text
    // one wheel handler, on the stage's element (`box`, PlanArea's host: .ws-stage), not passive so it can keep the
    // page zoom from the plan; the panel, the rail and the pill beside it are not in it
    expect(app.match(/addEventListener\(\s*'wheel'/g)).toHaveLength(1)
    expect(app).toMatch(/const box = host\.current[\s\S]*?box\.addEventListener\('wheel', wheel, \{ passive: false \}\)/)
    expect(app).toMatch(/<div className="ws-stage" ref=\{host\}>/)
    // it steps aside for everything but Ctrl + wheel before it prevents anything: a plain wheel scrolls the page
    expect(app).toMatch(/const wheel = \(e: WheelEvent\) => \{\s*const k = wheelZoomOf\(e\)\s*if \(k === null\) return\s*e\.preventDefault\(\)/)
    const w = (ctrlKey: boolean, deltaY: number, deltaMode = 0, metaKey = false) => wheelZoomOf({ ctrlKey, metaKey, deltaY, deltaMode } as WheelEvent)
    expect(w(false, 100)).toBeNull()
    expect(w(false, -3)).toBeNull()
    // Cmd + wheel is no browser zoom on a Mac: left alone too
    expect(w(false, 100, 0, true)).toBeNull()
    // in toward the pointer for a wheel up or a pinch out, out for a wheel down; a mouse's notch by a quarter
    expect(w(true, -100)!).toBeCloseTo(Math.exp(0.22), 6)
    expect(w(true, 100)!).toBeCloseTo(1 / Math.exp(0.22), 6)
    expect(w(true, -4)!).toBeGreaterThan(1)
    expect(w(true, -4)!).toBeLessThan(1.01)
    // lines and pages as px; a huge step held to one notch's twice
    expect(w(true, 3, 1)).toBeCloseTo(w(true, 48)!, 9)
    expect(w(true, 10000)).toBeCloseTo(w(true, 200)!, 9)
    expect(w(true, 0)).toBe(1)
    // the keys stay the browser's: the window's key handler steps aside for every Ctrl/Cmd chord but undo and redo
    expect(app).toMatch(/if \(withCommand\(e\)\) return\s*\/\/ 0 fits the plan/)
  })

  it('no gesture handler, and the viewport lets a phone pinch-zoom', () => {
    expect(files.filter((f) => /gesture(start|change|end)/.test(f.text)).map((f) => f.path)).toEqual([])
    const html = readFileSync(join(SRC, '..', 'index.html'), 'utf8')
    const viewport = html.match(/<meta[^>]+name="viewport"[^>]*>/)?.[0] ?? ''
    expect(viewport).toContain('width=device-width')
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale/)
  })

  it('every WebGL renderer sized to its box takes the page pixel ratio again as it resizes', () => {
    // looks/engine.ts draws at a fixed ratio of 1 and sizes its 2D canvases from devicePixelRatio every frame
    const sized = files.filter((f) => /renderer\.setSize\(/.test(f.text) && f.path !== 'looks/engine.ts')
    expect(sized.length).toBeGreaterThan(5)
    expect(sized.filter((f) => !/\b(syncPixelRatio|ratioNow)\(/.test(f.text)).map((f) => f.path)).toEqual([])
  })
})
