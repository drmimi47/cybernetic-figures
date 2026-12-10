import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { loadClinic } from '../data'
import { PROMISE, PROMISE_FIRST, PROMISE_LEAD, PROMISE_YOUR } from '../brand'
import FlipWord from './FlipWord'
import { bodiesReady } from '../three/crowd'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import type { HouseScene, HouseState } from '../opening/house'
import type { ParkScene, ParkState } from '../opening/park'
import {
  DRAWINGS,
  OPENING_LOAD,
  OPENING_STILL,
  backInView,
  boxShown,
  nextOpening,
  nextStill,
  openingAt,
  openingShown,
  stayOn,
  TIMING,
  timingOf,
  toBrief,
  typedShare,
  type DrawingId,
  type Opening as OpeningState,
} from './script'
import { OPENING_POSTERS, type OpeningPoster } from './openingPosters'
import { panelFloor, RENDERS, Stage } from './stage'
import { settleOpening } from './progress'
import { WARM_MARGIN } from '../components/useNear'
import { watchSize } from '../zoom'
import './story.css'

/** The head of the home page, as Cascadeur's and Snaptrude's are: one picture across the whole screen that plays like
 *  a video on a loop, a little short of the screen so what follows it shows at its foot (no arrow down since
 *  2026-12-03: that is the cue). Three
 *  drawings in turn, from large and crowded to close: the clinic's plan, a riverfront's master plan, a loft's
 *  section (opening/). Each types its own brief over the empty drawing, presses, fills with figures, holds, and fades
 *  out as it stands into the next (never rewound; decided 2026-12-02). It scrolls away like any block of the page. The
 *  title, both its lines, stands on it (the second on a band of its own under it until 2026-12-07). The
 *  picture has its own stage, so the story's can be somewhere else meanwhile; the park and the loft are drawn with
 *  its renderer, each built only when the opening first comes to it.
 *
 *  The brief's box is a real one, as Snaptrude's is: the reader can click in and write a brief of their own, and the
 *  opening waits; sent (Enter or the button), the drawing on screen plays it as it plays its own brief, with its own
 *  figures. The box sits at the foot of the picture, in the middle, and never moves, so it can always be written in.
 *  Left alone, it types each drawing's brief, but for the first: as the page loads, the clinic's stands written in the
 *  box already, so no one waits on it (script.ts `OPENING_LOAD`). */

interface Drawn {
  /** the brief the opening types for it */
  brief: string
  /** what the box asks for, and its name */
  placeholder: string
  label: string
  /** the section's name while it is on screen */
  name: string
  /** the title's last word while it is on screen: "Figures designed for your plans" (brand.ts PROMISE_LEAD) */
  word: string
  /** the word for the drawing's last beat, from `at` (a share of its intro) through its hold: the loft's "renders",
   *  for Compose, from when its figures' silhouettes (made by v1's Render model) start to fill, opening/house.ts
   *  `LOOKS.poche[0]` (written here, not imported, so the loft's module stays out of the page's first load;
   *  tests/order.test.ts holds them equal). The author's option a, 2026-12-08. Asking for less motion, the drawing's
   *  own word only. */
  last?: { word: string; at: number }
}

/** s the title says "projects" as the page loads, before it flips to the first drawing's own word */
const FIRST_WORD_S = 2.6
// (no credit line in the picture's corner: the riverfront's and the loft's were taken out 2026-12-03, at the author's
// ask; the presenter says where each drawing comes from)

const DRAWN: Record<DrawingId, Drawn> = {
  /** One plain line for a whole building of people: it names no one, so it never undersells the ~150 Populate placed
   *  (and claims no headcount the brief reader would have to produce) */
  clinic: {
    brief: 'Populate this clinic for a busy weekday morning.',
    placeholder: 'Describe the people in this clinic…',
    label: 'A brief for populating the clinic',
    name: "Figurant populating a clinic's plan",
    word: 'plans',
  },
  park: {
    brief: 'Populate this riverfront for a warm evening after work.',
    placeholder: 'Describe the people on this riverfront…',
    label: 'A brief for populating the riverfront',
    name: "Figurant populating a riverfront's master plan",
    word: 'drawings',
  },
  house: {
    brief: 'Populate this flat with a teenager reading on the sofa and two adults chatting between floors.',
    placeholder: 'Describe the people in this flat…',
    label: 'A brief for populating the flat',
    name: "Figurant populating a loft's section",
    word: 'sections',
    last: { word: 'renders', at: 0.735 },
  },
}

/** s a brief written and left unsent stays in the box before the opening takes the box back */
const UNSENT_S = 6
/** s into a drawing's hold before the next drawing is built (the clinic's first hold is when the story's own stage
 *  is built: progress.ts) */
const BUILD_AFTER_S = 2
/** px kept between the title's foot and the loft's frame on a screen taller than it is wide (`titleFoot`): a little,
 *  since the title stands in the middle of the picture (2026-12-07; 96 px under a title at the top until then) */
const TITLE_GAP = 28
/** the most of the picture's height the loft's frame may start below its top (`titleFoot`): under the centred title,
 *  which ends a little past the middle (0.5 while the title stood at the top) */
const TITLE_FOOT_MAX = 0.7

/** The opening's first frame as a still (scripts/export_opening_posters.mjs), on the paper from the page's first paint,
 *  so the drawing is behind the title at once rather than the paper alone while the stage is built (about 1.4 s after the
 *  title on the production build, measured 2026-12-09); the canvas fades in over it where it lies (`.opening__canvas`,
 *  0.5 s) and it is taken away (`POSTER_OFF_MS`). The clinic as the page loads (`OPENING_LOAD`): a wide screen's; on a
 *  screen near square (5:4 or narrower), the stretch above the hall that only a picture less wide than 3:2 shows
 *  (stage.ts `standBack`) laid over it; on a phone (3:5 or narrower), the phone's laid over that one, which holds the
 *  width a small phone's picture reaches past the phone's (stood back to clear its header). With less motion, the whole
 *  floor (`OPENING_STILL`) as its first frame draws it, its figures still to grow in (stage.ts `people`). index.html
 *  preloads each by the same media queries. */
const POSTER_TALL = '(max-aspect-ratio: 3/5)'
const POSTER_SQUARE = '(max-aspect-ratio: 5/4)'
function postersFor(still: boolean): OpeningPoster[] {
  const P = OPENING_POSTERS
  if (still) return [P.still]
  if (window.matchMedia(POSTER_TALL).matches) return [P['load-square'], P['load-tall']]
  return window.matchMedia(POSTER_SQUARE).matches ? [P['load-wide'], P['load-square']] : [P['load-wide']]
}
const reducedNow = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** ms after the canvas starts to fade in over the poster (story.css, 0.5 s) that the poster is taken away */
const POSTER_OFF_MS = 700

/** px at the picture's foot kept clear for the brief's box: from the box's top to the picture's foot, and a little more
 *  (measured, so it follows story.css wherever the box docks) */
function dockOf(box: HTMLElement | null, pr: HTMLElement | null): number {
  const h = box?.clientHeight ?? window.innerHeight
  if (!box || !pr) return Math.min(0.4 * h, 140)
  const foot = box.getBoundingClientRect().bottom - pr.getBoundingClientRect().top
  return Math.min(0.4 * h, Math.max(0, foot) + 10)
}

/** Who has the box. The opening types its own brief until the reader clicks in; the reader's, once sent, plays as the
 *  opening's would, and when it has played and rewound, the box is the opening's again. */
interface Box {
  /** the brief in the box */
  brief: string
  /** it is the reader's */
  mine: boolean
  /** the reader is writing: the opening waits where it was */
  writing: boolean
  /** the reader left a brief unsent: the opening waits a while more (`UNSENT_S`), then takes the box back */
  unsent: boolean
  /** the reader's brief sent: the opening goes back to the drawing to play it (`toBrief`) */
  sending: boolean
  /** the box taken back: the opening rewinds, unwriting the reader's brief */
  takeBack: boolean
}

/** a brief as one line */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

export default function Opening() {
  const head = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLDivElement>(null)
  const veil = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const prompt = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const typed = useRef<HTMLSpanElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const owner = useRef<Box>({ brief: DRAWN.clinic.brief, mine: false, writing: false, unsent: false, sending: false, takeBack: false })
  const unsentTimer = useRef(0)
  // the title's last word, flipped with the drawing on screen (set from the loop only when it changes)
  const [word, setWord] = useState(PROMISE_FIRST)
  const wordNow = useRef(PROMISE_FIRST)
  // the posters under the canvas until it has faded in (`POSTER_OFF_MS`)
  const postersEl = useRef<HTMLDivElement>(null)
  const [posters, setPosters] = useState<OpeningPoster[]>(() => postersFor(reducedNow()))

  // each poster laid where the stage will draw the stretch of the plan it holds (stage.ts `panelFloor`), before the page
  // first paints, and again as the picture or the box changes size until they are taken away; a screen turned across
  // 3:5 or 5:4 takes its own
  useLayoutEffect(() => {
    const imgs = postersEl.current?.children
    const box = host.current
    if (!posters.length || !imgs || !box) return
    const still = reducedNow()
    const shot = openingAt((still ? OPENING_STILL : OPENING_LOAD).intro).cam
    const place = () => {
      const want = postersFor(still)
      if (want.length !== posters.length || want.some((p, i) => p !== posters[i])) return setPosters(want)
      const f = panelFloor(shot, box.clientWidth, box.clientHeight, dockOf(box, prompt.current))
      posters.forEach((p, i) => {
        const s = (imgs[i] as HTMLElement).style
        s.width = `${(p.x1 - p.x0) * f.scale}px`
        s.height = `${(p.y1 - p.y0) * f.scale}px`
        s.transform = `translate(${f.x + (p.x0 - shot.x) * f.scale}px, ${f.y - (p.y1 - shot.y) * f.scale}px)`
      })
    }
    const ro = new ResizeObserver(place)
    ro.observe(box)
    if (prompt.current) ro.observe(prompt.current)
    place()
    return () => ro.disconnect()
  }, [posters])

  useEffect(() => {
    let alive = true
    let stage: Stage | null = null
    let park: ParkScene | null = null
    let house: HouseScene | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let unfit: (() => void) | null = null
    let stop: (() => void) | null = null
    let posterOff = 0
    const reduced = reducedNow()
    /** each drawing: built and its shaders compiled; being built; left out, its data missing */
    const ready = [false, false, false]
    const building: (Promise<void> | null)[] = [null, null, null]
    const skip = [false, false, false]
    /** the park's and the loft's states at their progress (opening/park.ts, house.ts), once loaded */
    let parkAt: ((intro: number) => ParkState) | null = null
    let houseAt: ((intro: number) => HouseState) | null = null
    /** the loft's layers: the drawing's two SVGs, and the book in the teenager's hands */
    let layers: { back: SVGSVGElement; front: SVGSVGElement; props: SVGGElement[] } | null = null

    const dockPx = () => dockOf(host.current, prompt.current)
    const fitAll = () => {
      const box = host.current
      if (!box || !stage) return
      const w = box.clientWidth
      const h = box.clientHeight
      stage.resize(w, h)
      const dock = dockPx()
      // the clinic, as the park and the loft, framed in the area above the box (since 2026-12-03)
      stage.dock = dock
      park?.resize(w, h, dock)
      const side = Math.max(16, Math.min(64, w * 0.05))
      house?.resize(w, h, { top: Math.max(16, h * 0.05, titleFoot(h)), right: side, bottom: dock, left: side })
    }
    /** On a screen taller than it is wide, px from the picture's top to just under the title: the loft, as wide as the
     *  screen lets it be, is framed below the centred title there, between it and the brief's box, rather than behind it
     *  (its slabs ran through the title's soft line once the title had two lines, 2026-12-07); on a wide screen it keeps
     *  its whole height, the title over its middle, the figures on its floors reading round it. */
    const titleFoot = (h: number) => {
      const box = host.current
      const t = title.current
      if (!box || !t || box.clientHeight <= box.clientWidth) return 0
      // and a margin, so the close shot's slab above the mezzanine (cut just above its frame) clears the title too
      const foot = t.getBoundingClientRect().bottom - box.getBoundingClientRect().top + TITLE_GAP
      return Math.min(TITLE_FOOT_MAX * h, Math.max(0, foot))
    }

    const buildPark = async () => {
      const { loadPark } = await import('../opening/data')
      const mod = await import('../opening/park')
      const data = await loadPark()
      // its figures' bodies, built in a worker (crowd.ts bodiesReady), so making it does not hold the clinic's frames
      await bodiesReady(mod.PARK_DETAILS)
      if (!alive || !stage) return
      park = new mod.ParkScene(stage.renderer, data, stage.scene.environment)
      parkAt = mod.parkAt
      fitAll()
      await park.compile()
    }
    const buildHouse = async () => {
      const { loadHouse } = await import('../opening/data')
      const mod = await import('../opening/house')
      const loaded = await loadHouse()
      await bodiesReady([1])
      if (!alive || !stage || !back.current || !front.current) return
      back.current.innerHTML = loaded.back
      front.current.innerHTML = loaded.front
      const b = back.current.querySelector('svg')
      const f = front.current.querySelector('svg')
      if (!b || !f) throw new Error('house drawing: no svg')
      for (const s of [b, f]) s.setAttribute('preserveAspectRatio', 'none')
      layers = { back: b, front: f, props: [...f.querySelectorAll<SVGGElement>('g.prop')] }
      house = new mod.HouseScene(stage.renderer, loaded.data, stage.scene.environment, loaded.silhouettes)
      houseAt = mod.houseAt
      fitAll()
      await house.compile()
    }
    /** build a drawing, once; a drawing that fails to build is skipped */
    const ensure = (d: number) => {
      if (ready[d] || building[d] || d === 0) return
      building[d] = (DRAWINGS[d] === 'park' ? buildPark() : buildHouse())
        .then(() => {
          ready[d] = alive
        })
        .catch(() => {
          // without its data the loop leaves it out
          skip[d] = true
        })
    }

    const build = async () => {
      const clinic = await loadClinic()
      // the opening shows neither v1's layers nor its renders (`openingAt`: the story's first moment, every layer and
      // render off), so its stage is made with blank textures in their place: about 1 MB of images it no longer waits
      // for before its first frame (the story's stage loads them, 2026-12-09)
      const blank = () => new THREE.Texture()
      if (!alive || !head.current || !host.current || !overlay.current) return
      mount = mountCanvas(host.current, 'opening__canvas')
      // a canvas that can be cleared see-through: the loft's section shows under its figures; built a step at a time,
      // so the page draws between the steps; its cast balanced across the first shot (cast.ts `openingCast`)
      const built = await Stage.create(mount.canvas, overlay.current, clinic, { field: blank(), path: blank(), view: blank() }, RENDERS.map(blank), {
        alpha: true,
        opening: true,
      })
      if (!alive || !head.current || !host.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      stage = built
      ready[0] = true
      // framed by its own box, in the middle of it: no copy beside it, no narrow-screen layout
      stage.panel = true
      stage.reducedMotion = reduced
      unfit = watchSize(host.current, fitAll)

      const el = head.current
      const button = prompt.current?.querySelector<HTMLElement>('.prompt__go')
      const show = prompt.current?.querySelector<HTMLElement>('.prompt__show')
      // with reduced motion, each drawing's last frame only; else the clinic, its brief already written in the box
      let o: OpeningState = reduced ? OPENING_STILL : OPENING_LOAD
      let settled = false
      let last = -1
      let named = -1
      // s since the opening's first frame was drawn: the box fades in with it
      let age = 0
      stop = loopWhileVisible(el, (dt, now) => {
        // drawn only while some of it is on the screen (the loop wakes 200 px early); it plays on from where it was
        // when it comes back, and replays soon if it was holding
        const r = el.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= window.innerHeight) return
        // away: off the screen for a while (not a slow frame, such as the story's stage being built)
        const away = last >= 0 && now - last > 2
        const real = last < 0 || away ? dt : Math.min(0.5, now - last)
        last = now
        if (away && !reduced) o = backInView(o)
        const b = owner.current
        const id = DRAWINGS[o.drawing]
        const T = timingOf(o)
        // the box is the opening's again: the drawing's own brief, the reader's field empty
        const giveBack = () => {
          b.mine = false
          b.brief = DRAWN[id].brief
          if (field.current) field.current.value = ''
        }
        if (!b.mine) b.brief = DRAWN[id].brief
        if (b.takeBack) {
          b.takeBack = false
          if (reduced) giveBack()
          else o = { ...o, intro: Math.max(o.intro, T.open.type[1]), phase: 'rewind', held: 0, leave: false }
        }
        // the drawing to come, built while this one plays or holds; one not yet built waits on the paper
        const next = (o.drawing + 1) % DRAWINGS.length
        const holding = o.phase === 'hold' && o.held >= BUILD_AFTER_S
        if (holding || (o.drawing > 0 && o.phase === 'play' && o.intro > T.open.type[0] + 0.02)) ensure(next)
        if (!ready[o.drawing]) {
          ensure(o.drawing)
          if (skip[o.drawing]) o = { ...o, drawing: next, intro: TIMING[DRAWINGS[next]].open.type[0], phase: 'play', held: 0, since: 0, typed: false }
          if (veil.current) veil.current.style.opacity = '1'
          return
        }
        const paused = b.writing || b.unsent
        // writing while a drawing fades out to the next: it stays, and fades back in
        if (paused) o = stayOn(o)
        if (reduced) {
          b.sending = false
          if (!paused) {
            const before = o.drawing
            o = nextStill(o, real)
            if (o.drawing !== before && b.mine) giveBack()
          } else o = { ...o, since: o.since + real }
        } else if (b.sending) {
          o = toBrief(o, real)
          if (o.phase === 'play') b.sending = false
        } else if (!paused) o = nextOpening(o, real)
        else o = { ...o, since: o.since + real }
        const now_ = DRAWINGS[o.drawing]
        const Tn = timingOf(o)
        // the reader's brief has played and rewound (or, still, the next drawing has come)
        if (b.mine && !paused && !b.sending && o.phase === 'play' && o.intro <= Tn.open.type[0]) giveBack()
        if (!b.mine) b.brief = DRAWN[now_].brief
        if (!settled && o.phase !== 'play') {
          settled = true
          settleOpening()
        }
        const intro = o.intro

        // the drawing on screen, drawn with the opening's one renderer
        if (o.drawing !== named) {
          named = o.drawing
          const d = DRAWN[now_]
          head.current?.setAttribute('aria-label', d.name)
          field.current?.setAttribute('placeholder', d.placeholder)
          field.current?.setAttribute('aria-label', d.label)
          for (const l of [back.current, front.current]) l?.classList.toggle('is-on', now_ === 'house')
        }
        if (now_ === 'clinic') stage!.frame(openingAt(intro), dt, real)
        else if (now_ === 'park' && park && parkAt) park.frame(parkAt(intro), dt)
        else if (now_ === 'house' && houseAt) drawHouse(houseAt(intro))
        if (veil.current) veil.current.style.opacity = (1 - openingShown(o, reduced)).toFixed(3)

        // the brief typed and its button pressed, in the box that stays at the foot of the picture (story.css), where
        // it can always be written in
        if (prompt.current && typed.current) {
          const whole = b.writing || b.unsent || b.sending
          // (written already on the first play after the page loads: script.ts `OPENING_LOAD`)
          const n = whole ? b.brief.length : Math.round(b.brief.length * typedShare(o))
          const txt = b.brief.slice(0, n)
          if (typed.current.textContent !== txt) {
            typed.current.textContent = txt
            // a brief longer than the box's two lines keeps its last line in view as it is typed
            if (show) show.scrollTop = show.scrollHeight
          }
          // it fades in once, with the drawing as the opening first shows; it never moves
          age += real
          // the title's word: "projects" as the page loads, then the drawing's own (its `last` for its last beat)
          const d = DRAWN[now_]
          const last = !reduced && d.last && (o.phase === 'play' ? o.intro >= d.last.at : o.phase !== 'rewind')
          const want = age < FIRST_WORD_S ? PROMISE_FIRST : last ? d.last!.word : d.word
          if (want !== wordNow.current) {
            wordNow.current = want
            setWord(want)
          }
          const on = boxShown(age, reduced)
          const s = prompt.current.style
          s.opacity = on.toFixed(3)
          s.visibility = on < 0.01 ? 'hidden' : 'visible'
          prompt.current.classList.toggle('is-writing', b.writing)
          button?.classList.toggle('is-pressed', o.phase === 'play' && intro >= Tn.open.press[0] && intro < Tn.open.away[1])
        }
      })
      requestAnimationFrame(() => mount?.canvas.classList.add('is-ready'))
      // the posters under it taken away once the canvas has faded in over them
      posterOff = window.setTimeout(() => {
        if (alive) setPosters([])
      }, POSTER_OFF_MS)
    }

    /** the loft: its figures, and the drawing's two layers on the same region of the section */
    const drawHouse = (s: HouseState) => {
      if (!house || !layers) return
      const [x0, x1, y0, y1] = house.frame(s)
      const vb = `${x0.toFixed(4)} ${(-y1).toFixed(4)} ${(x1 - x0).toFixed(4)} ${(y1 - y0).toFixed(4)}`
      for (const l of [layers.back, layers.front]) if (l.getAttribute('viewBox') !== vb) l.setAttribute('viewBox', vb)
      // what a figure holds shows as it settles into the pose that holds it
      for (const g of layers.props) g.style.opacity = smooth(((s.arrive[g.dataset.fig ?? ''] ?? 1) - 0.6) / 0.4).toFixed(3)
    }

    // built once it is near the screen (WARM_SCREENS ahead, as every scene is, wherever the page's order puts it): at
    // once on arrival at the top, later if the page was reloaded further down or it stands further down
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        // without the clinic, the story need not wait for it
        build().catch(() => settleOpening())
      },
      { rootMargin: WARM_MARGIN },
    )
    if (head.current) io.observe(head.current)
    const timer = unsentTimer
    const layersBack = back.current
    const layersFront = front.current
    return () => {
      alive = false
      window.clearTimeout(timer.current)
      window.clearTimeout(posterOff)
      io.disconnect()
      stop?.()
      unfit?.()
      park?.dispose()
      house?.dispose()
      if (layersBack) layersBack.innerHTML = ''
      if (layersFront) layersFront.innerHTML = ''
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [])

  const onFocus = () => {
    window.clearTimeout(unsentTimer.current)
    owner.current.writing = true
    owner.current.unsent = false
  }
  const onBlur = () => {
    const b = owner.current
    if (!b.writing) return
    b.writing = false
    const text = clean(field.current?.value ?? '')
    // nothing new written: the opening plays on
    if (!text || text === b.brief) return
    // a brief left unsent stays in the box a while, the opening waiting, then the box is the opening's again
    b.brief = text
    b.mine = true
    b.unsent = true
    unsentTimer.current = window.setTimeout(() => {
      if (!b.unsent) return
      b.unsent = false
      b.takeBack = true
    }, UNSENT_S * 1000)
  }
  const send = () => {
    const b = owner.current
    const f = field.current
    const text = clean(f?.value ?? '')
    if (!f || !text) {
      f?.focus()
      return
    }
    window.clearTimeout(unsentTimer.current)
    f.value = text
    Object.assign(b, { brief: text, mine: true, writing: false, unsent: false, sending: true, takeBack: false })
    f.blur()
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    send()
  }
  // a click anywhere on the box but its button writes in it
  const onBoxDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.prompt__go, .prompt__input')) return
    e.preventDefault()
    field.current?.focus()
  }

  return (
    <section className="opening" ref={head} id="top" aria-label={DRAWN.clinic.name}>
      <div className="opening__posters" ref={postersEl} aria-hidden="true">
        {posters.map((p) => (
          <img key={p.src} className="opening__poster" src={p.src} alt="" fetchPriority="high" />
        ))}
      </div>
      <div className="opening__svg opening__svg--back" ref={back} aria-hidden="true" />
      <div className="opening__host" ref={host} />
      <div className="opening__svg opening__svg--front" ref={front} aria-hidden="true" />
      <div className="opening__veil" ref={veil} aria-hidden="true" />
      <div className="opening__overlay" ref={overlay} aria-hidden="true" />
      {/* the promise on the first screen, over the picture (2026-12-06, the author's ask): the page's one h1. Since
          2026-12-08 the author's "Figures designed for your projects", its last word flipping with the drawing on screen
          (FlipWord); a screen reader reads the line once, as PROMISE */}
      <h1 className="opening__title" ref={title}>
        <span className="visually-hidden">{PROMISE}</span>
        <span className="opening__lead" aria-hidden="true">
          {PROMISE_LEAD}
        </span>
        <span className="opening__line2" aria-hidden="true">
          {PROMISE_YOUR} <FlipWord className="opening__word" word={word} />
        </span>
      </h1>
      <div className="prompt" ref={prompt} onMouseDown={onBoxDown}>
        <div className="prompt__field">
          <textarea
            className="prompt__input"
            ref={field}
            rows={2}
            maxLength={160}
            spellCheck={false}
            placeholder={DRAWN.clinic.placeholder}
            aria-label={DRAWN.clinic.label}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
          <span className="prompt__show" aria-hidden="true">
            <span className="prompt__text" ref={typed} />
            <span className="prompt__caret" />
          </span>
        </div>
        <button type="button" className="prompt__go" onClick={send}>
          Populate
        </button>
      </div>
    </section>
  )
}
