/** The demo's fake cursor (ADR 0115): it glides to the workbench's real controls and works them with real DOM
 *  events (pointer / mouse hovers, clicks, typing, sliders, menus), so the walkthrough runs the app itself, not
 *  a recording. Every gesture checks the step's AbortSignal: Next, Back or Close stops it where it is. */

import { ease } from '../ease'
import type { PoseName } from '../brief'
import type { SightCheck, SightStatus } from '../sense/walk'
import type { RevisionPhase } from '../revision'
import type { Stage } from '../stages'
import type { UserTypeId } from '../userTypes'

/** What the demo reads and sets on the workbench without the cursor (App builds it on every render). */
export interface DemoApp {
  state: {
    planId: string | null
    /** m²: the open plan's floor (null: not known). */
    area: number | null
    /** The plan and its layers are loaded and nothing is computing. */
    ready: boolean
    stage: Stage
    steps: Stage[]
    /** Seeds on the plan (null: none drawn) and whether Generate / Roll is still running. */
    placed: number | null
    /** Arrangements Generate (either Populate) has drawn so far: one more once a Generate has placed its seeds. */
    draws: number
    populating: boolean
    types: (UserTypeId | null)[]
    /** Every perceptant's Umwelt report is in and current. */
    reportsReady: boolean
    /** The Render step (ADR 0140): the shown perceptants' cache looked up for the style line, how many have a
     *  render of how many, whether any is rendering, and whether an API key is set (null: not known yet). */
    renders: { looked: boolean; done: number; figures: number; busy: boolean; keySet: boolean | null }
    layers: { name: string; label: string }[]
    /** The Parse element selected (on the plan or in the Results), by key; null: none, every element shown. */
    element: string | null
    /** The sight check on the plan (ADR 0151): whether one is on, and how far its answers are in. */
    sight: SightStatus & { on: boolean }
    /** A revised drawing of the plan open (ADR 0152): none, its change marked on the plan, or made (the revision
     *  drawn); and whether its drawing and change are in. */
    revision: 'marked' | 'made' | null
    revisionReady: boolean
  }
  /** The Parse element a hover or click on the plan picks at plan point (x, y) (m), doors, windows and texts
   *  within `tol` (m) of it (parsed.ts, elementAt); null: none, the click there lets the selected one go. */
  parsedAt: (x: number, y: number, tol: number) => { key: string; kind: string; title: string } | null
  /** Back to the start: Parse alone, nothing placed or selected, every layer shown at its default influence,
   *  no lines. The layer parameters (Syntax's tuning) are kept. */
  reset: () => void
  /** The view the demo was written for, whatever was zoomed, panned or picked meanwhile: the Select tool and
   *  the plan glided back to its fit (smoothly; at once if it is there). Resolves once it is. */
  restoreView: () => Promise<void>
  setLines: (layer: string, on: boolean) => void
  /** Opens a plan at once (no cursor): the demo's, behind its title sheet (ADR 0123). */
  openPlan: (id: string) => void
  showLayers: (layers: string[]) => void
  /** A layer's influence, null: its default. */
  setInfluence: (layer: string, w: number | null) => void
  /** Where Automatic Populate's next Generate puts the people it reads, in order (plan m, heading in radians
   *  counter-clockwise from +x), instead of drawing them; null: drawn as usual. */
  placeNext: (at: { x: number; y: number; heading: number }[] | null) => void
  /** Automatic Populate's brief set at once (no cursor typing it): a step bringing the workbench back to its
   *  household, where the brief is not what it shows. */
  setBrief: (text: string) => void
  /** The Render step's playback (ADR 0142), on or off: the key typed is never sent and Render plays back the
   *  cached renders, so the demo never calls the image model. */
  demoRenders: (on: boolean) => void
  /** What the workbench plays for the demo (the renders' playback) finished at once: the step playing was left
   *  before it was done (ADR 0121, 0150). */
  hurry: () => void
  /** Seed `i`'s own appearance note for its render (ADR 0143). */
  setRenderNote: (i: number, text: string) => void
  /** Seed `i` back in the pose Automatic Populate's brief gave it (a step that turns its limbs, replayed). */
  briefPose: (i: number) => Promise<void>
  /** The seeds drawn, rearranged by hand at once (ADR 0151): those standing in `clear` (plan box x0, y0, x1, y1;
   *  null: none) taken away and `add` placed, typed and posed (pose null: standing); a new arrangement, as if
   *  Generate drew it. Resolves to the added seeds' indices. */
  stagePeople: (
    clear: [number, number, number, number] | null,
    add: { x: number; y: number; heading: number; type: UserTypeId; pose: PoseName | null }[],
  ) => Promise<number[]>
  /** A revised drawing `id` of the plan open (ADR 0152), its change marked (`mark`) or made (`apply`, the
   *  default: the revision drawn and sight cast in it, once in); null: the plan as it is. */
  revise: (id: string | null, phase?: RevisionPhase) => void
  /** A sight check on the arrangement drawn (or staged) last; null: none. */
  setSight: (check: SightCheck | null) => void
  updateSight: (change: Partial<SightCheck>) => void
  /** The ghost walks the route (again); resolves to the walk's play number (state.sight.play once it starts). */
  playWalk: () => number
  /** The plan glided to frame plan box (x0, y0, x1, y1) with the Select tool; resolves once it is. */
  frame: (box: [number, number, number, number]) => Promise<void>
}

/** The demo's own nodes, rendered by Demo.tsx: the cursor, the caption beside it, the highlight ring. */
export interface DemoDom {
  cursor: HTMLElement
  caption: HTMLElement
  ring: HTMLElement
}

export type Target = Element | string
/** A point on screen (client px). */
export type Point = { x: number; y: number }
type Mods = { ctrl?: boolean; shift?: boolean }

/** A gesture stopped by Next, Back or Close (not a failure). */
export class Aborted extends Error {
  constructor() {
    super('demo step stopped')
  }
}

/** ms a hurried step waits at most for an element it looks for (engine `find`), counted from the look's start. */
export const HURRIED_FIND = 1500
/** ms the cursor waits at most for the next frame before it moves on by the clock (a hidden tab has none). */
export const FRAME_LATE = 100

// --- pure helpers (tested) ----------------------------------------------------
export { ease }
/** ms for the cursor to travel `px`: quick hops, longer sweeps, never sluggish. */
export const travelMs = (px: number) => Math.min(900, Math.max(260, 220 + px * 0.55))
/** ms before each typed character: quick, a little uneven so it reads as typing (fixed per text, so a
 *  replay looks the same), a beat longer after punctuation. */
export function typingDelays(text: string, base = 22): number[] {
  return [...text].map((c, i) => {
    const jitter = ((i * 7919) % 13) - 6 // -6..6 ms
    return base + jitter + (/[,.:;]/.test(text[i - 1] ?? '') ? 70 : 0) + (c === ' ' ? 6 : 0)
  })
}
/** x (px) of a range input's thumb at `v` over its track [left, left + width]. */
export function thumbX(left: number, width: number, min: number, max: number, v: number, thumb = 14) {
  const t = max > min ? (v - min) / (max - min) : 0
  return left + thumb / 2 + t * (width - thumb)
}

/** A run's turn (ADR 0150): once the run before it has finished; a run left (`hurry`) or closed (`signal`) before
 *  then is skipped (Aborted), as every run brings the workbench to its own start, so clicks ahead never queue. */
export async function turnAfter(before: Promise<unknown>, signal: AbortSignal, hurry: AbortSignal) {
  await before.catch(() => {})
  if (signal.aborted || hurry.aborted) throw new Aborted()
}

/** `p` waited for until `hurry` aborts (then at once): a choreographic wait a hurried step skips. */
export function untilHurried(p: Promise<unknown>, hurry: AbortSignal): Promise<void> {
  if (hurry.aborted) return Promise.resolve()
  return new Promise<void>((done) => {
    const end = () => {
      hurry.removeEventListener('abort', end)
      done()
    }
    hurry.addEventListener('abort', end, { once: true })
    p.then(end, end)
  })
}

// --- the cursor ---------------------------------------------------------------
// where the cursor is (kept between steps and runs, so it never jumps) and the element under it, for
// enter / leave events
const at = { x: -1, y: -1 }
let under: Element | null = null
// the highlight ring and the element it follows: one for the page, like the cursor, so the step played next
// takes it over (a run's ring left on, its element still shown, no longer fights the next run's every frame)
const ring: { node: HTMLElement | null; for: Element | null; following: boolean } = {
  node: null,
  for: null,
  following: false,
}
// the caption's hiding, one for the page too (a caption is not cut short by the run before's timer)
let sayTimer: ReturnType<typeof setTimeout> | undefined

/** The cursor leaves whatever it was over (its leave events sent) and the ring goes, as the demo closes. */
export function release() {
  ring.for = null
  clearTimeout(sayTimer)
  const el = under
  under = null
  if (!el?.isConnected) return
  const init = { bubbles: true, composed: true, view: window, clientX: at.x, clientY: at.y, relatedTarget: null }
  el.dispatchEvent(new PointerEvent('pointerout', { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }))
  el.dispatchEvent(new MouseEvent('mouseout', init))
}

/** The gestures a step's `run` uses (script.ts). */
export interface Ctx {
  app: () => DemoApp
  signal: AbortSignal
  pause: (ms: number) => Promise<void>
  /** Resolves once `ok()` is true (polled), rejects with `what` after `timeout` ms. */
  until: (ok: () => boolean, what: string, timeout?: number) => Promise<void>
  /** The first match of `sel` (with `text` in it, when given) that is on screen, waited for. */
  find: (sel: string, text?: string, timeout?: number) => Promise<HTMLElement>
  move: (target: Target, at?: { fx?: number; fy?: number }) => Promise<void>
  hover: (target: Target, ms?: number) => Promise<void>
  click: (target: Target, mods?: Mods) => Promise<void>
  /** Clicks the field and types `text` into it (clearing it first). */
  type: (target: Target, text: string) => Promise<void>
  /** Picks `value` in a <select>, its option's text captioned by the cursor. */
  choose: (target: Target, value: string) => Promise<void>
  /** Drags a range input's thumb to `to`. */
  slide: (target: Target, to: number, ms?: number) => Promise<void>
  /** Sweeps over `target` through points given as fractions of its box, hovering as it goes. */
  glide: (target: Target, points: [number, number][], msPerLeg?: number) => Promise<void>
  /** Clicks at a point on screen (a part in the mannequin viewer, say). */
  clickAt: (p: Point) => Promise<void>
  /** Presses at `path[0]`, moves through the rest with the button held (over `ms` in all) and lets go. */
  drag: (path: Point[], ms?: number) => Promise<void>
  /** Rings an element (null: none). */
  spot: (target: Target | null) => Promise<void>
  /** A caption beside the cursor for `ms`. */
  say: (text: string, ms?: number) => void
}

/** A step's gestures; `signal` stops them where they are (Close), `hurry` makes the rest of the step happen at
 *  once (Next, Back or Replay before it is done, ADR 0121): the cursor jumps instead of gliding, pauses and
 *  typing take no time, and only what the workbench itself is doing (a plan loading, Generate) is waited on. */
export function makeCtx(
  dom: DemoDom,
  signal: AbortSignal,
  app: () => DemoApp,
  hurry: AbortSignal = new AbortController().signal,
): Ctx {
  const check = () => {
    if (signal.aborted) throw new Aborted()
  }
  const fast = () => hurry.aborted
  // `ms` of real time (the workbench polled while it works), cut short only by Close
  const wait = (ms: number) =>
    new Promise<void>((done, fail) => {
      if (signal.aborted) return fail(new Aborted())
      const t = setTimeout(() => {
        signal.removeEventListener('abort', stop)
        done()
      }, ms)
      const stop = () => {
        clearTimeout(t)
        fail(new Aborted())
      }
      signal.addEventListener('abort', stop, { once: true })
    })
  // a pause in the choreography: none once the step hurries, and one under way ends then
  const pause = (ms: number) =>
    new Promise<void>((done, fail) => {
      if (signal.aborted) return fail(new Aborted())
      if (fast()) return done()
      const t = setTimeout(end, ms)
      function end() {
        clearTimeout(t)
        signal.removeEventListener('abort', stop)
        hurry.removeEventListener('abort', end)
        done()
      }
      function stop() {
        clearTimeout(t)
        hurry.removeEventListener('abort', end)
        fail(new Aborted())
      }
      signal.addEventListener('abort', stop, { once: true })
      hurry.addEventListener('abort', end, { once: true })
    })
  // the next frame, or FRAME_LATE ms at most: a hidden or covered tab holds its frames back, and the cursor goes on
  // by the clock instead of stopping (a step left meanwhile still finishes, its drags too)
  const frame = () =>
    new Promise<number>((done, fail) => {
      if (signal.aborted) return fail(new Aborted())
      let t: ReturnType<typeof setTimeout> | undefined = undefined
      const f = requestAnimationFrame((now) => {
        clearTimeout(t)
        done(now)
      })
      t = setTimeout(() => {
        cancelAnimationFrame(f)
        done(performance.now())
      }, FRAME_LATE)
    })

  // `ok()` polled until true; `timeout` ms at most, or `hurried` ms from the start once the step hurries
  const poll = async (ok: () => boolean, what: string, timeout: number, hurried = Infinity) => {
    const start = performance.now()
    while (!ok()) {
      if (fast()) app().hurry() // what the workbench plays for the demo, started since, finishes at once too
      const now = performance.now()
      if (now > start + timeout || (fast() && now > start + hurried)) throw new Error(`Timed out waiting for ${what}`)
      await wait(fast() ? 30 : 100)
    }
  }
  // what the workbench itself is doing (a plan loading, Generate) is waited on in full, hurried or not
  const until = (ok: () => boolean, what: string, timeout = 30000) => poll(ok, what, timeout)

  const shown = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  // an element is waited for briefly once the step hurries: one that depends on the step's card (the chart
  // beside it) is gone once the step is left, and one that the workbench's work brings is waited on (`until`)
  // before it is looked for
  const find = async (sel: string, text?: string, timeout = 15000) => {
    let found: HTMLElement | undefined
    await poll(
      () => {
        found = [...document.querySelectorAll<HTMLElement>(sel)].find(
          (el) => shown(el) && (text === undefined || (el.textContent ?? '').trim().includes(text)),
        )
        return found !== undefined
      },
      text ? `"${text}" (${sel})` : sel,
      timeout,
      HURRIED_FIND,
    )
    return found!
  }
  const resolve = async (t: Target) => (typeof t === 'string' ? find(t) : (t as HTMLElement))

  // an element scrolled into its panel's view first, if it is clipped
  const reveal = async (el: Element) => {
    const r = el.getBoundingClientRect()
    let clipped = r.top < 0 || r.bottom > innerHeight
    for (let p = el.parentElement; p && !clipped; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY
      if (o !== 'auto' && o !== 'scroll') continue
      const b = p.getBoundingClientRect()
      clipped = r.top < b.top || r.bottom > b.bottom
    }
    if (!clipped) return
    el.scrollIntoView({ block: 'nearest', behavior: fast() ? 'instant' : 'smooth' })
    if (fast()) return
    // until the scroll settles (its box still for a few frames), however long the panel takes
    const end = performance.now() + 1500
    let top = NaN,
      still = 0
    while (still < 4 && performance.now() < end && !fast()) {
      await frame()
      const now = el.getBoundingClientRect().top
      still = Math.abs(now - top) < 0.5 ? still + 1 : 0
      top = now
    }
  }

  // --- events, as a mouse sends them ----------------------------------------
  const mouseInit = (mods: Mods = {}): MouseEventInit => ({
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: at.x,
    clientY: at.y,
    ctrlKey: !!mods.ctrl,
    metaKey: false,
    shiftKey: !!mods.shift,
    button: 0,
  })
  const pointer = (type: string, target: Element, mods?: Mods, init: MouseEventInit = {}) =>
    target.dispatchEvent(
      new PointerEvent(type, { ...mouseInit(mods), pointerId: 1, pointerType: 'mouse', isPrimary: true, ...init }),
    )
  const mouse = (type: string, target: Element, mods?: Mods, init: MouseEventInit = {}) =>
    target.dispatchEvent(new MouseEvent(type, { ...mouseInit(mods), ...init }))
  // the page under the cursor, the demo's own nodes left out: wherever the card is dragged, what lies under
  // it still gets the cursor's hovers
  const hit = () => document.elementsFromPoint(at.x, at.y).find((el) => !el.closest('.demo-card, .demo-layer')) ?? null
  // the hover events a real pointer sends as it moves: out / over (React's enter / leave) and move
  const track = () => {
    const el = hit()
    if (el !== under) {
      if (under?.isConnected) {
        pointer('pointerout', under, {}, { relatedTarget: el })
        mouse('mouseout', under, {}, { relatedTarget: el })
      }
      if (el) {
        pointer('pointerover', el, {}, { relatedTarget: under })
        mouse('mouseover', el, {}, { relatedTarget: under })
      }
      under = el
    }
    if (el) {
      pointer('pointermove', el)
      mouse('mousemove', el)
    }
  }
  const place = () => {
    dom.cursor.style.transform = `translate(${at.x}px, ${at.y}px)`
    dom.caption.style.transform = `translate(${at.x + 18}px, ${at.y + 20}px)`
  }
  if (at.x < 0) {
    at.x = innerWidth / 2
    at.y = innerHeight / 2
  }
  place()

  const travel = async (x: number, y: number, ms?: number) => {
    const x0 = at.x,
      y0 = at.y
    const d = ms ?? travelMs(Math.hypot(x - x0, y - y0))
    const start = performance.now()
    for (;;) {
      const now = fast() ? Infinity : await frame()
      check()
      const t = Math.min(1, (now - start) / d)
      const e = ease(t)
      at.x = x0 + (x - x0) * e
      at.y = y0 + (y - y0) * e
      place()
      track()
      if (t >= 1) return
    }
  }

  const move = async (target: Target, o: { fx?: number; fy?: number } = {}) => {
    const el = await resolve(target)
    check()
    await reveal(el)
    const r = el.getBoundingClientRect()
    await travel(r.left + r.width * (o.fx ?? 0.5), r.top + r.height * (o.fy ?? 0.5))
  }
  const hover = async (target: Target, ms = 900) => {
    await move(target)
    await pause(ms)
  }
  const press = async () => {
    dom.cursor.classList.remove('press')
    void dom.cursor.offsetWidth // restart the ripple
    dom.cursor.classList.add('press')
    await pause(120)
  }
  const click = async (target: Target, mods?: Mods) => {
    const el = await resolve(target)
    await move(el)
    await press()
    check()
    const h = hit()
    const t = h && el.contains(h) ? h : el
    pointer('pointerdown', t, mods)
    mouse('mousedown', t, mods)
    if (el instanceof HTMLElement && el.tabIndex >= 0) el.focus({ preventScroll: true })
    pointer('pointerup', t, mods)
    mouse('mouseup', t, mods)
    mouse('click', t, mods, { detail: 1 })
    await pause(220)
  }

  const clickAt = async (p: Point) => {
    await travel(p.x, p.y)
    await press()
    check()
    const t = hit()
    if (!t) throw new Error('Nothing to click there')
    pointer('pointerdown', t, {}, { buttons: 1 })
    mouse('mousedown', t, {}, { buttons: 1 })
    pointer('pointerup', t)
    mouse('mouseup', t)
    mouse('click', t, {}, { detail: 1 })
    await pause(220)
  }
  const drag = async (path: Point[], ms = 900) => {
    const [first, ...rest] = path
    await travel(first.x, first.y)
    await press()
    check()
    const down = hit()
    if (!down) throw new Error('Nothing to drag there')
    pointer('pointerdown', down, {}, { buttons: 1 })
    mouse('mousedown', down, {}, { buttons: 1 })
    // the legs eased as one stroke: each point reached at its share of the whole length
    const legs = rest.map((p, i) => Math.hypot(p.x - (i ? rest[i - 1] : first).x, p.y - (i ? rest[i - 1] : first).y))
    const total = legs.reduce((a, b) => a + b, 0) || 1
    const start = performance.now()
    // once the step hurries, the rest of the stroke is gone through in a frame per point
    let hurried = 0,
      was = 0
    // (in a hidden tab nothing follows it frame by frame: the rest of the stroke at once)
    const unseen = () => fast() && document.visibilityState === 'hidden'
    for (;;) {
      const now = unseen() ? performance.now() : await frame()
      if (fast()) hurried++
      const e = fast() ? was + hurried / Math.max(1, rest.length) : ease(Math.min(1, (now - start) / ms))
      if (!fast()) was = e
      const t = Math.min(1, e)
      let d = t * total,
        i = 0
      while (i < legs.length - 1 && d > legs[i]) d -= legs[i++]
      const a = i ? rest[i - 1] : first,
        b = rest[i] ?? first
      const f = legs[i] ? Math.min(1, d / legs[i]) : 1
      at.x = a.x + (b.x - a.x) * f
      at.y = a.y + (b.y - a.y) * f
      place()
      const el = hit() ?? down
      pointer('pointermove', el, {}, { buttons: 1 })
      mouse('mousemove', el, {}, { buttons: 1 })
      if (t >= 1) break
    }
    // what follows the pointer a frame at a time (the mannequin viewer's poser) catching up with it
    if (fast() && !unseen()) for (let i = 0; i < 4; i++) await frame()
    const up = hit() ?? down
    pointer('pointerup', up)
    mouse('mouseup', up)
    await pause(250)
  }

  // a controlled React field takes a value set through the element's own setter, then its event
  const setValue = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) => {
    const proto = Object.getPrototypeOf(el) as object
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  }
  const type = async (target: Target, text: string) => {
    const el = (await resolve(target)) as HTMLTextAreaElement | HTMLInputElement
    await click(el)
    setValue(el, '')
    const delays = typingDelays(text)
    for (let i = 0; i < text.length; i++) {
      await pause(delays[i])
      if (fast()) {
        setValue(el, text)
        break
      }
      setValue(el, text.slice(0, i + 1))
    }
    el.blur() // the arrow keys go back to the demo
    await pause(300)
  }

  const say = (text: string, ms = 1400) => {
    dom.caption.textContent = text
    dom.caption.classList.add('on')
    clearTimeout(sayTimer)
    sayTimer = setTimeout(() => dom.caption.classList.remove('on'), ms)
  }
  // a <select>'s list cannot be opened by a script, so the cursor opens a drawn one in its place (ADR 0124):
  // its options, a window of them about the one wanted, the row under the cursor lit as it moves down
  const ROWS = 9 // options shown at once
  const openMenu = (el: HTMLSelectElement, options: HTMLOptionElement[], wanted: number) => {
    const r = el.getBoundingClientRect()
    const from = Math.max(0, Math.min(wanted - Math.floor(ROWS / 2), options.length - ROWS))
    const menu = document.createElement('div')
    menu.className = 'demo-menu'
    menu.style.left = `${r.left}px`
    menu.style.top = `${r.bottom + 4}px`
    menu.style.minWidth = `${Math.max(r.width, 220)}px`
    if (from > 0) menu.classList.add('more-above')
    if (from + ROWS < options.length) menu.classList.add('more-below')
    const rows = options.slice(from, from + ROWS).map((o) => {
      const row = document.createElement('div')
      row.className = `demo-menu-row${o.value === el.value ? ' current' : ''}`
      row.textContent = o.text
      menu.append(row)
      return row
    })
    // under the cursor (drawn after it in the demo's layer, the cursor stays on top)
    if (dom.cursor.parentElement) dom.cursor.parentElement.insertBefore(menu, dom.cursor)
    else document.body.append(menu)
    // the row under the cursor lit, every frame while the menu is open
    let open = true
    const light = () => {
      if (!open) return
      for (const row of rows) {
        const b = row.getBoundingClientRect()
        row.classList.toggle('on', at.y >= b.top && at.y < b.bottom && at.x >= b.left && at.x < b.right)
      }
      requestAnimationFrame(light)
    }
    requestAnimationFrame(light)
    return {
      row: rows[wanted - from],
      close: () => {
        open = false
        menu.remove()
      },
    }
  }
  const choose = async (target: Target, value: string) => {
    const el = (await resolve(target)) as HTMLSelectElement
    const options = [...el.options]
    const k = options.findIndex((o) => o.value === value)
    if (k < 0) throw new Error(`No option "${value}" in ${el.getAttribute('aria-label') ?? 'the menu'}`)
    await move(el)
    await press()
    check()
    if (!fast()) {
      const menu = openMenu(el, options, k)
      try {
        await pause(380)
        const b = menu.row.getBoundingClientRect()
        await travel(b.left + Math.min(60, b.width / 3), b.top + b.height / 2, fast() ? 0 : 700)
        await pause(320)
        await press()
      } finally {
        menu.close()
      }
    }
    say(options[k].text)
    if (el.value !== value) setValue(el, value)
    await pause(450)
  }

  const slide = async (target: Target, to: number, ms = 900) => {
    const el = (await resolve(target)) as HTMLInputElement
    const min = Number(el.min || 0),
      max = Number(el.max || 100),
      step = Number(el.step || 1)
    const from = Number(el.value)
    const r = el.getBoundingClientRect()
    const y = r.top + r.height / 2
    await reveal(el)
    await travel(thumbX(r.left, r.width, min, max, from), y)
    await press()
    pointer('pointerdown', el)
    const start = performance.now()
    for (;;) {
      const now = fast() ? Infinity : await frame()
      check()
      const t = Math.min(1, (now - start) / ms)
      const v = from + (to - from) * ease(t)
      const snapped = Math.round(v / step) * step
      at.x = thumbX(r.left, r.width, min, max, v)
      place()
      if (Number(el.value) !== snapped) setValue(el, String(+snapped.toFixed(4)))
      if (t >= 1) break
    }
    pointer('pointerup', el)
    await pause(250)
  }

  const glide = async (target: Target, points: [number, number][], msPerLeg = 650) => {
    const el = await resolve(target)
    for (const [fx, fy] of fast() ? points.slice(-1) : points) {
      const r = el.getBoundingClientRect()
      await travel(r.left + r.width * fx, r.top + r.height * fy, msPerLeg)
      await pause(160)
    }
  }

  // the ring follows its element (panels scroll, cards grow) until it moves on (one loop for the page)
  const follow = () => {
    const node = ring.node
    if (!ring.for || !ring.for.isConnected || !node?.isConnected) {
      ring.following = false
      node?.classList.remove('on')
      return
    }
    const r = ring.for.getBoundingClientRect()
    const s = node.style
    s.transform = `translate(${r.left - 5}px, ${r.top - 5}px)`
    s.width = `${r.width + 10}px`
    s.height = `${r.height + 10}px`
    requestAnimationFrame(follow)
  }
  const spot = async (target: Target | null) => {
    const el = target === null ? null : await resolve(target)
    check()
    ring.node = dom.ring
    ring.for = el
    if (el) {
      dom.ring.classList.add('on')
      if (!ring.following) {
        ring.following = true
        requestAnimationFrame(follow)
      }
    } else dom.ring.classList.remove('on')
  }

  return { app, signal, pause, until, find, move, hover, click, type, choose, slide, glide, clickAt, drag, spot, say }
}
