/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bandMargin, VIEW_BAND, watchView } from '../src/three/studio'

/** The performance pass of 2026-12-08 (README, Presenting): no loop reads a box in every frame, the Compose and Pose
 *  windows make their shaders before their first frame, and the nav and the debug ruler read the scroll only when it
 *  changes. A box read inside a frame's loop makes the browser lay the page out there and then; the observers say the
 *  same a frame later at most. */

const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')

/** an IntersectionObserver stand-in: it keeps its callback, options and targets, and is fed entries by hand */
class FakeIO {
  static made: FakeIO[] = []
  targets: Element[] = []
  off = false
  constructor(
    readonly cb: (entries: IntersectionObserverEntry[]) => void,
    readonly opts: IntersectionObserverInit = {},
  ) {
    FakeIO.made.push(this)
  }
  observe(el: Element) {
    this.targets.push(el)
  }
  disconnect() {
    this.off = true
  }
  feed(...hits: boolean[]) {
    this.cb(hits.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry))
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeIO.made = []
})

describe('watchView', () => {
  it('narrows the screen to the band a window counts as well in view in: 15% to 85% down', () => {
    expect(VIEW_BAND).toEqual({ top: 0.15, bottom: 0.85 })
    expect(bandMargin()).toBe('-15% 0px -15% 0px')
    expect(bandMargin({ top: 0.25, bottom: 0.5 })).toBe('-25% 0px -50% 0px')
  })

  it('says on the screen and well in view as its two observers last saw it, and stops them both', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const el = {} as Element
    const view = watchView(el)
    expect(view.on).toBe(false)
    expect(view.inView).toBe(false)
    const [on, band] = FakeIO.made
    expect(on.targets).toEqual([el])
    expect(band.targets).toEqual([el])
    expect(on.opts.rootMargin).toBeUndefined()
    expect(band.opts.rootMargin).toBe('-15% 0px -15% 0px')
    on.feed(true)
    expect(view.on).toBe(true)
    expect(view.inView).toBe(false)
    band.feed(true)
    expect(view.inView).toBe(true)
    // a jump across the page queues its coming and its going: the last entry is the one that holds
    on.feed(true, false)
    band.feed(true, false)
    expect(view.on).toBe(false)
    expect(view.inView).toBe(false)
    view.stop()
    expect(on.off && band.off).toBe(true)
  })
})

describe('no box read in a frame’s loop', () => {
  const WINDOWS = [
    'demo/DemoApp.tsx',
    'sections/ComposeWindow.tsx',
    'sections/PerceiveWindow.tsx',
    'sections/PluginsStage.tsx',
    'sections/PoseWindow.tsx',
    'sections/RenderWindow.tsx',
    'sections/WalkThrough.tsx',
  ]
  it.each(WINDOWS)('%s asks watchView, not its box, whether it is on the screen', (f) => {
    const src = read(f)
    expect(src).toMatch(/watchView\(/)
    expect(src).not.toMatch(/getBoundingClientRect/)
    // the window's width is kept as it changes, not read in the loop
    expect(src).not.toMatch(/loopWhileVisible\([\s\S]*clientWidth[\s\S]*\}\)\s*\n\s*stop = /)
  })

  it('the story reads its box only within the reach its tick wakes in', () => {
    const src = read('story/Story.tsx')
    expect(src).toMatch(/rootMargin: '100% 0px 50% 0px'/)
    // out of reach, it sleeps before any box is read
    expect(src).toMatch(/if \(reach\.known && !reach\.near\) return sleep\(reach\.past\)\s*const rect = root\.current!\.getBoundingClientRect\(\)/)
  })

  it('the nav is told it has left the top by an observer, not by window.scrollY on each scroll', () => {
    // the component itself (scrollToId, a click's scroll, reads the page as it should)
    const src = read('components/Nav.tsx').split('export function to(')[0]
    expect(src).not.toMatch(/scrollY/)
    expect(src).not.toMatch(/addEventListener\('scroll'/)
    expect(src).toMatch(/new IntersectionObserver/)
  })

  it('the debug ruler moves its marker after a scroll, not in every frame', () => {
    const src = read('components/DebugRuler.tsx')
    expect(src).toMatch(/addEventListener\('scroll', schedule/)
    const tick = /const tick = \(\) => \{([\s\S]*?)\n {4}\}/.exec(src)?.[1] ?? ''
    expect(tick).not.toMatch(/requestAnimationFrame/)
    expect(tick).not.toMatch(/scrollHeight/)
  })
})

describe('shaders made before the first frame', () => {
  it('Compose makes its plate’s shaders as it is built, not on the plate’s first step', () => {
    const src = read('compose/scene.ts')
    expect(src).toMatch(/await scene\.compilePlate\(\)\s*return scene/)
  })

  it('Pose makes its blocks’ depth and its skeleton as it is built', () => {
    const src = read('pose/scene.ts')
    expect(src).toMatch(/compileAsync\(scene\.blockDepth, scene\.camera\)/)
    expect(src).toMatch(/compileAsync\(scene\.joints\.scene, scene\.camera\)/)
  })
})
