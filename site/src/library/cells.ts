/** The library section's absurd library (sections/Library.tsx): every way people are drawn into drawings, packed in
 *  panels like a CAD block library, thousands of them. Every figure in it is made by this project: the elevation and
 *  plan styles are drawn at run time (paint.ts) from the site's own mannequin rig in its own poses (three/poses.ts),
 *  and the photographic ones are v1's renders (public/renders/) and the drawn styles made from them
 *  (scripts/export_render_styles.py). Nothing is downloaded or copied from an entourage pack, and no image model runs.
 *
 *  This module is pure: which drawings the atlas holds (`CELLS`), where each sits in it (`cellRect`), and how the
 *  poster lays them out in panels (`poster`). paint.ts draws the atlas; scene.ts draws the poster from it, instanced. */

import type { BodyType } from '../three/body'

/** the ground a style's figures are drawn for in the atlas (the poster stands them all on the night: cells.ts `poster`) */
export type Ground = 'night' | 'grey' | 'paper'

export type StyleId =
  | 'stick'
  | 'scribble'
  | 'hatch'
  | 'outline'
  | 'dots'
  | 'blocky'
  | 'poche'
  | 'clip'
  | 'gloss'
  | 'pixel'
  | 'ghost'
  | 'dashed'
  | 'glass'
  | 'wire'
  | 'bighead'
  | 'marker'
  | 'cad'
  | 'cadFill'
  | 'photo'
  | 'photoDrawn'

export interface Style {
  id: StyleId
  /** what a block library would call it (the panels carry no names: the section shows rather than tells) */
  name: string
  /** elevation (seen from the side) or plan (from above) */
  view: 'elevation' | 'plan'
  ground: Ground
  /** how many different drawings of it the atlas holds */
  variants: number
  /** LU: a figure's slot in a panel, its height (2:3) */
  slot: number
}

export const STYLES: Style[] = [
  { id: 'stick', name: 'Stick', view: 'elevation', ground: 'night', variants: 20, slot: 66 },
  { id: 'scribble', name: 'Sketch', view: 'elevation', ground: 'paper', variants: 20, slot: 78 },
  { id: 'hatch', name: 'Hatched', view: 'elevation', ground: 'paper', variants: 20, slot: 84 },
  { id: 'outline', name: 'Line', view: 'elevation', ground: 'night', variants: 20, slot: 72 },
  { id: 'dots', name: 'Stipple', view: 'elevation', ground: 'night', variants: 20, slot: 84 },
  { id: 'blocky', name: 'Low poly', view: 'elevation', ground: 'grey', variants: 20, slot: 84 },
  { id: 'poche', name: 'Poché', view: 'elevation', ground: 'paper', variants: 20, slot: 60 },
  { id: 'clip', name: 'Clip art', view: 'elevation', ground: 'grey', variants: 20, slot: 90 },
  { id: 'gloss', name: 'Glossy', view: 'elevation', ground: 'night', variants: 20, slot: 96 },
  { id: 'pixel', name: 'Pixel', view: 'elevation', ground: 'grey', variants: 20, slot: 84 },
  { id: 'ghost', name: 'Ghost', view: 'elevation', ground: 'grey', variants: 20, slot: 78 },
  { id: 'dashed', name: 'Hidden', view: 'elevation', ground: 'night', variants: 20, slot: 72 },
  { id: 'glass', name: 'Glass', view: 'elevation', ground: 'night', variants: 20, slot: 84 },
  { id: 'wire', name: 'Wire', view: 'elevation', ground: 'night', variants: 20, slot: 84 },
  { id: 'bighead', name: 'Cartoon', view: 'elevation', ground: 'paper', variants: 20, slot: 90 },
  { id: 'marker', name: 'Marker', view: 'elevation', ground: 'paper', variants: 20, slot: 84 },
  { id: 'cad', name: 'Plan blocks', view: 'plan', ground: 'night', variants: 24, slot: 54 },
  { id: 'cadFill', name: 'Plan, filled', view: 'plan', ground: 'paper', variants: 24, slot: 60 },
  { id: 'photo', name: 'Photo, plan', view: 'plan', ground: 'grey', variants: 7, slot: 120 },
  { id: 'photoDrawn', name: 'Photo, traced', view: 'plan', ground: 'paper', variants: 15, slot: 108 },
]

export const STYLE = Object.fromEntries(STYLES.map((s) => [s.id, s])) as Record<StyleId, Style>

/** the grounds' greys (the page is black and white) */
export const GROUND: Record<Ground, string> = { night: '#121316', grey: '#45464b', paper: '#eceae4' }

/** a pose the atlas draws: one of the shared poses, a walk at a phase, a wheelchair push */
export type PoseRef =
  | { kind: 'pose'; name: 'stand' | 'chart' | 'talk' | 'phone' | 'behind' | 'desk' | 'sit' | 'sitRead' | 'wheel' | 'cane' | 'play' | 'reach' }
  | { kind: 'walk'; phase: number }
  | { kind: 'push'; phase: number }

/** degrees the figure is turned from facing the viewer (elevation) or from facing up the sheet (plan) */
export type View = 0 | 35 | 90 | 145 | 180 | 215 | 270 | 325

export interface Cell {
  index: number
  style: StyleId
  /** its number among the style's drawings */
  variant: number
  body: BodyType
  pose: PoseRef
  view: View
  /** a fixed seed for the drawing's hand (a sketch's wobble, a stipple's dots) */
  seed: number
  /** the photographic styles: v1's render (its key) and which of its looks */
  render?: { key: string; look: 'render' | 'sketch' | 'outline' | 'poche' }
}

/** v1's seven renders (public/renders/), and the five the Render section restyled (public/renders/styles/) */
export const RENDER_KEYS = [
  '9ed233111508a742e5fc4057',
  '248d60ed0d3a28af8c8cd1ef',
  '7fc6bfc7decff707989fd3ac',
  '0e5eeee01bb481a2996b3956',
  '2848aa8099db37c5c6381a06',
  '1a897a070c04ccb7c86a2452',
  'd28f6b02d94733147c10948a',
] as const
export const STYLED_KEYS = RENDER_KEYS.slice(0, 5)

/** the image a photographic cell is drawn from */
export function renderSrc(r: NonNullable<Cell['render']>): string {
  return r.look === 'render' ? `/renders/${r.key}.png` : `/renders/styles/${r.key}.${r.look}.png`
}

/** A small seeded random (mulberry32), so every drawing and the poster are the same on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const STANDING = ['stand', 'chart', 'talk', 'phone', 'behind', 'desk', 'reach'] as const
const VIEWS_ELEVATION: View[] = [0, 35, 90, 145, 180, 325, 270]

/** The first drawings of every elevation style are the same six, so the hunt (timeline.ts) can name them: a standing
 *  adult face on, a walker, a child at play, a wheelchair user, an older person with a cane, an adult seated, side on. */
const FIRST: { body: BodyType; pose: PoseRef; view: View }[] = [
  { body: 'adult', pose: { kind: 'pose', name: 'stand' }, view: 0 },
  { body: 'adult', pose: { kind: 'walk', phase: 0.15 }, view: 35 },
  { body: 'child', pose: { kind: 'pose', name: 'play' }, view: 90 },
  { body: 'wheelchair', pose: { kind: 'pose', name: 'wheel' }, view: 35 },
  { body: 'elderly', pose: { kind: 'pose', name: 'cane' }, view: 90 },
  { body: 'adult', pose: { kind: 'pose', name: 'sit' }, view: 90 },
]

function elevationCell(style: StyleId, variant: number, r: () => number): Omit<Cell, 'index'> {
  const seed = Math.floor(r() * 1e9)
  if (variant < FIRST.length) return { style, variant, ...FIRST[variant], seed }
  const roll = r()
  let body: BodyType
  let pose: PoseRef
  if (roll < 0.08) {
    body = 'wheelchair'
    pose = r() < 0.5 ? { kind: 'pose', name: 'wheel' } : { kind: 'push', phase: r() }
  } else if (roll < 0.17) {
    body = 'child'
    pose = r() < 0.4 ? { kind: 'pose', name: 'play' } : r() < 0.5 ? { kind: 'walk', phase: r() } : { kind: 'pose', name: 'stand' }
  } else if (roll < 0.27) {
    body = 'elderly'
    pose = r() < 0.6 ? { kind: 'pose', name: 'cane' } : { kind: 'walk', phase: r() }
  } else {
    body = r() < 0.2 ? 'teen' : 'adult'
    const k = r()
    pose =
      k < 0.3
        ? { kind: 'walk', phase: r() }
        : k < 0.45
          ? { kind: 'pose', name: r() < 0.5 ? 'sit' : 'sitRead' }
          : { kind: 'pose', name: STANDING[Math.floor(r() * STANDING.length)] }
  }
  const view = VIEWS_ELEVATION[Math.floor(r() * VIEWS_ELEVATION.length)]
  return { style, variant, body, pose, view, seed }
}

function planCell(style: StyleId, variant: number, r: () => number): Omit<Cell, 'index'> {
  const seed = Math.floor(r() * 1e9)
  const k = r()
  const body: BodyType = k < 0.12 ? 'child' : k < 0.2 ? 'wheelchair' : k < 0.28 ? 'elderly' : 'adult'
  const p = r()
  const pose: PoseRef =
    body === 'wheelchair'
      ? { kind: 'pose', name: 'wheel' }
      : body === 'elderly'
        ? { kind: 'pose', name: 'cane' }
        : p < 0.4
          ? { kind: 'walk', phase: r() }
          : p < 0.55
            ? { kind: 'pose', name: 'sit' }
            : { kind: 'pose', name: STANDING[Math.floor(r() * STANDING.length)] }
  return { style, variant, body, pose, view: 0, seed }
}

/** Every drawing the atlas holds, style by style, in a fixed order. */
export const CELLS: Cell[] = (() => {
  const out: Cell[] = []
  for (const s of STYLES) {
    const r = rng(0x5eed + s.id.length * 7919 + s.id.charCodeAt(0) * 104729 + s.id.charCodeAt(s.id.length - 1))
    for (let v = 0; v < s.variants; v++) {
      let c: Omit<Cell, 'index'>
      if (s.id === 'photo') c = { style: s.id, variant: v, body: 'adult', pose: { kind: 'pose', name: 'stand' }, view: 0, seed: v, render: { key: RENDER_KEYS[v], look: 'render' } }
      else if (s.id === 'photoDrawn') {
        const looks = ['sketch', 'outline', 'poche'] as const
        c = {
          style: s.id,
          variant: v,
          body: 'adult',
          pose: { kind: 'pose', name: 'stand' },
          view: 0,
          seed: v,
          render: { key: STYLED_KEYS[Math.floor(v / 3)], look: looks[v % 3] },
        }
      } else c = s.view === 'plan' ? planCell(s.id, v, r) : elevationCell(s.id, v, r)
      out.push({ ...c, index: out.length })
    }
  }
  return out
})()

/** the first cell of each style */
export const FIRST_CELL = Object.fromEntries(STYLES.map((s) => [s.id, CELLS.findIndex((c) => c.style === s.id)])) as Record<StyleId, number>

// ---- the atlas ----------------------------------------------------------------------------------------------------

/** px: the atlas, and a figure's cell in it (2:3); and its levels, the atlas and each next half as large (its
 *  mipmaps), every one drawn from the figures at its own size (paint.ts AtlasPainter) */
export const ATLAS = { size: 2048, cellW: 80, cellH: 120, cols: 25, rows: 16, levels: 4 }

/** px in the atlas: a cell's rect (x, y from the top-left, w, h) */
export function cellRect(index: number): [number, number, number, number] {
  const { cellW, cellH, cols } = ATLAS
  return [(index % cols) * cellW, Math.floor(index / cols) * cellH, cellW, cellH]
}

// ---- the poster ---------------------------------------------------------------------------------------------------

/** LU (library units: px at zoom 1): the poster, packed as a block library's sheet is, and the gap between panels
 *  (narrow: the panels run into one another, one mass of people, 2026-12-03) */
export const POSTER = { w: 6568, h: 3480, gap: 8 }

/** LU: the poster's whole size */
export const POSTER_W = POSTER.w
export const POSTER_H = POSTER.h

/** how tightly a panel packs its figures: a strip of small ones, a sheet of middling ones, a few drawn large */
export type Density = 'dense' | 'medium' | 'sparse'

export interface Panel {
  style: StyleId
  /** LU: its top-left corner and size, on the middle poster */
  x: number
  y: number
  w: number
  h: number
  /** figures in it */
  count: number
  density: Density
  /** LU: its figures' height */
  slot: number
}

/** one quad of the poster: a figure (a panel has no ground or rule of its own: only its figures show it) */
export interface Quad {
  kind: 'figure'
  /** LU: the quad's middle, and its size */
  x: number
  y: number
  w: number
  h: number
  /** atlas px: x, y, w, h */
  uv: [number, number, number, number]
  /** multiplies its colour (a figure's grey varies a little) */
  tint: [number, number, number]
  /** radians (plan figures lie every way) */
  angle: number
  flip: boolean
  /** the cell, for figures */
  cell: number
  /** drawn the other way round: a style drawn for the paper, in light ink on the night (scene.ts inverts it) */
  invert: boolean
  /** the grey a figure is drawn in when too small to read its drawing: its silhouette, light on the night */
  sil: number
}

/** each density's figures: their height (LU, a range), and their pitch across (a share of a cell's width; a plan
 *  figure's is wider) and down (a share of their height: under 1, a row stands a little in front of the one behind).
 *  Packed close, as a block library's sheet is crammed (2026-12-03). */
const DENSITY: Record<Density, { slot: [number, number]; across: number; plan: number; down: number }> = {
  dense: { slot: [58, 90], across: 0.4, plan: 0.8, down: 0.8 },
  medium: { slot: [104, 156], across: 0.46, plan: 0.84, down: 0.84 },
  sparse: { slot: [190, 300], across: 0.54, plan: 0.9, down: 0.88 },
}
/** a panel's margin inside its box: a share of its figures' height, at least this many LU */
const PANEL_PAD = { share: 0.04, least: 4 }

/** the styles each density draws from: a block library's strips are its line blocks, its big panels its showpieces */
const PREFER: Record<Density, StyleId[]> = {
  dense: ['cad', 'stick', 'dots', 'outline', 'dashed', 'wire', 'scribble', 'pixel', 'cadFill', 'ghost', 'poche', 'marker'],
  medium: STYLES.map((s) => s.id),
  sparse: ['clip', 'gloss', 'poche', 'bighead', 'photo', 'photoDrawn', 'hatch', 'blocky', 'glass', 'marker', 'ghost', 'scribble'],
}

/** the hero panel the section opens on, the first people to come into the library: a clip art panel at the poster's
 *  middle */
const HERO_STYLE: StyleId = 'clip'
/** LU: the hero's figures' height */
const HERO_SLOT = 150

/** the grounds a style is drawn light on: on the night it is turned round to light ink */
const LIGHT: Record<Ground, boolean> = { night: false, grey: false, paper: true }

export interface Poster {
  panels: Panel[]
  /** the middle poster's quads: its figures, panel by panel */
  quads: Quad[]
  /** figures on one poster */
  figures: number
  /** the panel the section opens on */
  hero: number
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** the poster's seed: picked by eye for a layout with a middle panel fit to open on */
export const POSTER_SEED = 26

/** The poster's panels, as boxes: cut and cut again, across the longer side or a strip off one edge, so the panels
 *  come in every size, from wide strips to big sheets. Pure (seeded). */
export function panelBoxes(seed = POSTER_SEED): Box[] {
  const r = rng(seed)
  const g = POSTER.gap
  const out: Box[] = []
  const split = (b: Box, depth: number): void => {
    const area = b.w * b.h
    const short = Math.min(b.w, b.h)
    // a strip stays a strip
    if (short < 560) {
      out.push(b)
      return
    }
    if (depth >= 3 && (area < 0.45e6 || r() < (area < 1.4e6 ? 0.28 : area < 3e6 ? 0.12 : 0.03))) {
      out.push(b)
      return
    }
    if (depth >= 1 && r() < 0.36) {
      // a strip off one edge of the longer side
      const t = Math.round(220 + r() * 220)
      const first = r() < 0.5
      if (b.w >= b.h) {
        out.push({ x: b.x, y: first ? b.y : b.y + b.h - t, w: b.w, h: t })
        split({ x: b.x, y: first ? b.y + t + g : b.y, w: b.w, h: b.h - t - g }, depth + 1)
        return
      }
      out.push({ x: first ? b.x : b.x + b.w - t, y: b.y, w: t, h: b.h })
      split({ x: first ? b.x + t + g : b.x, y: b.y, w: b.w - t - g, h: b.h }, depth + 1)
      return
    }
    const across = b.w >= b.h * 1.15 ? true : b.h >= b.w * 1.15 ? false : r() < 0.5
    const t = 0.3 + r() * 0.4
    if (across) {
      const w1 = Math.round((b.w - g) * t)
      split({ x: b.x, y: b.y, w: w1, h: b.h }, depth + 1)
      split({ x: b.x + w1 + g, y: b.y, w: b.w - w1 - g, h: b.h }, depth + 1)
    } else {
      const h1 = Math.round((b.h - g) * t)
      split({ x: b.x, y: b.y, w: b.w, h: h1 }, depth + 1)
      split({ x: b.x, y: b.y + h1 + g, w: b.w, h: b.h - h1 - g }, depth + 1)
    }
  }
  split({ x: -POSTER.w / 2, y: -POSTER.h / 2, w: POSTER.w, h: POSTER.h }, 0)
  return out
}

/** The middle poster: its panels and every quad in them, in draw order. Every panel stands on the night as the stage
 *  does, with no ground or rule of its own: only its figures show it (decided 2026-12-03). Pure. */
export function poster(seed = POSTER_SEED): Poster {
  const r = rng(48)
  const boxes = panelBoxes(seed)
  // the hero: the box under the poster's middle, where the view opens
  let hero = boxes.findIndex((b) => b.x <= 0 && b.x + b.w >= 0 && b.y <= 0 && b.y + b.h >= 0)
  if (hero < 0) hero = 0
  // each box's density: a strip is dense; a big box often sparse
  const density: Density[] = boxes.map((b, i) => {
    if (i === hero) return 'medium'
    const short = Math.min(b.w, b.h)
    if (short < 560) return short >= 400 && r() < 0.4 ? 'medium' : 'dense'
    if (short >= 750 && b.w * b.h >= 0.9e6 && r() < 0.65) return 'sparse'
    return r() < 0.12 ? 'dense' : 'medium'
  })
  // each style a panel at least, where its density takes it; then the rest, never the style of the panel before
  const style: (StyleId | null)[] = boxes.map((_, i) => (i === hero ? HERO_STYLE : null))
  const ids = STYLES.map((s) => s.id).filter((id) => id !== HERO_STYLE)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  for (const id of ids) {
    const open = boxes.map((_, i) => i).filter((i) => style[i] === null && PREFER[density[i]].includes(id))
    const any = open.length ? open : boxes.map((_, i) => i).filter((i) => style[i] === null)
    if (any.length) style[any[Math.floor(r() * any.length)]] = id
  }
  boxes.forEach((_, i) => {
    if (style[i]) return
    const list = PREFER[density[i]].filter((id) => id !== style[i - 1])
    style[i] = list[Math.floor(r() * list.length)]
  })

  const panels: Panel[] = []
  const figures: Quad[] = []
  boxes.forEach((b, i) => {
    const st = STYLE[style[i]!]
    const dn = DENSITY[density[i]]
    // the figures, row by row; the slot fit to the panel, so a strip holds whole rows
    let sh = i === hero ? HERO_SLOT : Math.round(dn.slot[0] + r() * (dn.slot[1] - dn.slot[0]))
    const pad = Math.max(PANEL_PAD.least, Math.round(sh * PANEL_PAD.share))
    const innerW = b.w - 2 * pad
    const innerH = b.h - 2 * pad
    const plan = st.view === 'plan'
    if (innerH < sh) sh = Math.max(40, innerH)
    const sw = (sh * ATLAS.cellW) / ATLAS.cellH
    const across = (plan ? dn.plan : dn.across) * sw
    const down = (plan ? Math.max(1, dn.down) : dn.down) * sh
    const nc = Math.max(1, Math.floor(innerW / across))
    const nr = Math.max(1, Math.floor((innerH - sh) / down) + 1)
    const ox = b.x + pad + (innerW - nc * across) / 2
    const oy = b.y + pad + (innerH - ((nr - 1) * down + sh)) / 2
    const first = FIRST_CELL[st.id]
    const invert = LIGHT[st.ground]
    const sil = 0.86
    const fr = rng(1000 + i * 31)
    for (let a = 0; a < nr; a++) {
      for (let c = 0; c < nc; c++) {
        const v = Math.floor(fr() * st.variants)
        const cell = first + v
        const k = 0.84 + 0.16 * fr()
        const s = plan ? 0.9 + 0.2 * fr() : 0.82 + 0.22 * fr()
        const grey = 0.8 + 0.2 * fr()
        const jitter = plan ? 0 : (fr() - 0.5) * across * 0.3
        figures.push({
          kind: 'figure',
          x: ox + (c + 0.5) * across + jitter,
          y: oy + a * down + sh / 2 + (plan ? 0 : (sh * (1 - s * k)) / 2),
          w: sw * s * k,
          h: sh * s * k,
          uv: cellRect(cell),
          tint: [grey, grey, grey],
          angle: plan && !st.id.startsWith('photo') ? fr() * Math.PI * 2 : st.id.startsWith('photo') ? (Math.floor(fr() * 4) * Math.PI) / 2 : 0,
          flip: !plan && fr() < 0.5,
          cell,
          invert,
          sil,
        })
      }
    }
    panels.push({ style: st.id, x: b.x, y: b.y, w: b.w, h: b.h, count: nc * nr, density: density[i], slot: sh })
  })
  return { panels, quads: figures, figures: figures.length, hero }
}

/** the seeds of the library's nine posters: the middle one (POSTER_SEED, the one the section opens on) and its eight
 *  neighbours, each its own so the library never repeats; picked by eye */
export const LIBRARY_SEEDS = [POSTER_SEED, 10, 37, 65, 104, 133, 173, 187, 52]

/** The nine posters the library is cut from (`nearest`), the middle one first. Pure. */
export function libraryPosters(): Poster[] {
  return LIBRARY_SEEDS.map((seed) => poster(seed))
}

/** LU: the middle of a tile of the poster (`tx`, `ty` from -1 to 1 for the 3 x 3 tiles), a panel's gap apart, so the
 *  posters run on into one another with no seam */
export const tileOffset = (tx: number, ty: number): [number, number] => [tx * (POSTER_W + POSTER.gap), ty * (POSTER_H + POSTER.gap)]

/** the tile each of the nine posters (LIBRARY_SEEDS, in order) is laid on: the middle one first, then its neighbours */
export const TILES: [number, number][] = [[0, 0]]
for (let ty = -1; ty <= 1; ty++) for (let tx = -1; tx <= 1; tx++) if (tx || ty) TILES.push([tx, ty])

/** LU: half the nine posters' whole width and height, side by side */
export const MASS = { hw: tileOffset(1, 0)[0] + POSTER_W / 2, hh: tileOffset(0, 1)[1] + POSTER_H / 2 }

/** The figures the library holds: as many as a large firm keeps in its own library (Amelyn Ng, "7D Vision", e-flux
 *  Architecture, 2020: Arup's in-house inventory of "over 25,000" BIM objects), so the line's number is the library's
 *  own. Decided 2026-12-03: until then the library was the nine posters whole, 93,483 figures, and its line said
 *  ninety thousand. (Until 2026-12-04 a count under the line rolled up to it, with this source; both are off the page
 *  now, the source kept here, in copy.ts and in the README.) */
export const LIBRARY_FIGURES = 25000

/** The library: of the nine posters' figures (`xy`, their middles, x y x y ...), the `n` nearest the view's middle
 *  (`cx`, `cy`), as a square of them (a figure's distance the larger of how far across and how far down it is), packed
 *  as close as the posters are; their indices, in the posters' own order (a row drawn over the one behind it), and the
 *  square's half-size (LU), every figure inside it kept but a few of its last row. Pure. */
export function nearest(xy: Float32Array, cx: number, cy: number, n = LIBRARY_FIGURES): { keep: Uint32Array; half: number } {
  const m = xy.length / 2
  const d = new Float64Array(m)
  for (let i = 0; i < m; i++) d[i] = Math.max(Math.abs(xy[2 * i] - cx), Math.abs(xy[2 * i + 1] - cy))
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => d[a] - d[b] || a - b)
  const k = Math.min(n, m)
  return { keep: Uint32Array.from(order.slice(0, k)).sort(), half: k ? d[order[k - 1]] : 0 }
}

/** how much of the library's half-size the widest view may take, from its middle: its edge never comes on the stage */
const EDGE_KEEP = 0.86

/** LU: the widest the library's view may be, across the stage's shorter side, on a `w` x `h` stage looking at the
 *  middle of the library's square of half-size `half` (`nearest`): its longer side 86% of the way to the square's
 *  edge, so the edge never shows. With 25,000 figures the pull stops sooner than the nine posters whole let it (about
 *  13 times the opening view on a 1440 x 900 stage, 10 on a phone; 30 and 14 until 2026-12-03), and the figures at its
 *  end are larger (on a 1440 x 900 stage the smallest 13 px tall, about 11,500 of them on it). Pure. */
export function maxSpan(w: number, h: number, half: number): number {
  return (2 * half * EDGE_KEEP * Math.min(w, h)) / Math.max(w, h)
}

/** LU: the view's span at the pull `zoom` (0..1), from START_SPAN to `max`, even in its log. Pure. */
export function spanAt(zoom: number, max: number, start: number): number {
  return Math.exp(Math.log(start) + (Math.log(Math.max(start, max)) - Math.log(start)) * zoom)
}

/** log-span the view pulls out before the first comes in: it opens on the empty middle */
export const FIRST_AFTER = 0.04
/** log-span the first, the figure at the view's middle (`middleFigure`), has the stage to itself before the rest begin
 *  to come in (2026-12-03) */
export const ALONE = 0.12
/** share of the view's pull (in its log) by which every figure is in: the rest of the pull is the whole crowd */
export const FULL_AT = 0.92
/** the share of the library shown rises as the pull's share since FIRST_AFTER to this power. 1: evenly, so a few are
 *  in soon after the view opens; those on the stage still rise faster and faster, as the view takes in more of the library
 *  (1.3 left the opening view empty for its first tenth) */
export const CURVE = 1

/** 0..1: each figure's own luck, a fixed and well-mixed scramble of its index (murmur3's finaliser), so figures side by
 *  side in a panel's rows share nothing and no stripe or ring shows where they come in. Pure. */
export function luck(i: number): number {
  let x = Math.imul(i + 1, 0x9e3779b9)
  x ^= x >>> 16
  x = Math.imul(x, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/** each figure's moments, as logs of the view's span (LU, across the stage's shorter side) */
export interface Moments {
  /** when it comes in, wherever it is */
  appear: Float32Array
  /** when it is both in and in the view (the later of the two): on the stage (the last of them, every figure in) */
  seen: Float32Array
}

/** The figure the view opens on: the one nearest the middle poster's middle (in the hero panel); the view looks at
 *  its middle, so the first to come in is in the middle of the stage. `xy` is the figures' middles, x y x y ... Pure. */
export function middleFigure(xy: Float32Array): number {
  let best = -1
  let d = Infinity
  for (let i = 0; i < xy.length / 2; i++) {
    const e = Math.hypot(xy[2 * i], xy[2 * i + 1])
    if (e < d) {
      d = e
      best = i
    }
  }
  return best
}

/** When each figure comes in, on a `w` x `h` stage looking at (`cx`, `cy`), as the view pulls out from `start` to
 *  `widest` (LU). First the figure nearest the view's middle, once the view has pulled FIRST_AFTER out of `start`,
 *  alone on the stage for ALONE (decided 2026-12-03). The rest not by where they are: the share of the library shown
 *  rises as the view pulls out, and a figure is in once that share passes its `luck` (0..1), so at every moment the
 *  people on the stage are an even, random share of all it takes in, anywhere on it, and those the view takes in at
 *  its edges are already there (decided 2026-12-03: until then each came in a little after the view took it in, which
 *  read as a ring growing out from the middle). The share: none until ALONE after the first, then rising with the
 *  pull (to the power CURVE), all of them by FULL_AT of it. Those in the view so far rise faster still, as the view
 *  takes in more and more of the library. `xy` is the figures' middles, x y x y ... Pure. */
export function appearAt(
  xy: Float32Array,
  lucks: Float32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  start: number,
  widest: number,
): Moments {
  const short = Math.min(w, h)
  const ax = w / short / 2
  const ay = h / short / 2
  const n = lucks.length
  const first = Math.log(start) + FIRST_AFTER
  const t0 = first + ALONE
  const full = Math.max(t0 + 0.1, Math.log(start) + (Math.log(Math.max(start, widest)) - Math.log(start)) * FULL_AT)
  // the first: the figure nearest where the view looks
  let lead = -1
  let near = Infinity
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(xy[2 * i] - cx, xy[2 * i + 1] - cy)
    if (d < near) {
      near = d
      lead = i
    }
  }
  const appear = new Float32Array(n)
  const seen = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    // in once the share shown, ((t - t0) / (full - t0)) ^ CURVE, passes its luck
    const a = i === lead ? first : t0 + (full - t0) * Math.pow(lucks[i], 1 / CURVE)
    const enter = Math.max(Math.abs(xy[2 * i] - cx) / ax, Math.abs(xy[2 * i + 1] - cy) / ay)
    appear[i] = a
    seen[i] = Math.max(a, Math.log(Math.max(1, enter)))
  }
  return { appear, seen }
}

/** log-span a figure takes to come in (scene.ts): it grows from POP_FROM of its size to the whole and fades in */
export const POP = 0.06
export const POP_FROM = 0.55

// ---- the near cells -----------------------------------------------------------------------------------------------

/** The near texture: the cells of the figures the view opens close on, painted again as large as the screen shows each
 *  at its largest (paint.ts NearPainter), and drawn from it while they are large (scene.ts). Decided 2026-12-04: until
 *  then every figure was drawn from its 80 x 120 px cell in the atlas, which the opening's close view draws up to three
 *  times its size on a desktop screen (four at twice the pixels, about two on a phone), soft and blurred. Past the close
 *  stretch the atlas holds every figure as it is drawn, and the far ones are drawn from it as before. */
export const NEAR = {
  /** device px a figure is drawn at, per px of its atlas cell, at its largest: above this it is drawn from the near
   *  texture (the atlas drawn up a quarter larger still holds sharply) */
  from: 1.25,
  /** px: the near texture's width, and its height at most. Two bytes a texel (its grey and its alpha: the page is black
   *  and white) and a third more for its mipmaps: at most 11 MB; its cells cut to the boxes their figures fill, 2.5 on
   *  a 1440 x 900 screen, 5.2 at twice the pixels, 0.6 on a phone (measured 2026-12-04) */
  size: 2048,
  /** px: the room round each cell, and the grid each is laid on: its mipmaps, to the eighth size, never take in a
   *  neighbour */
  gutter: 8,
  /** a cell's scale is a whole number of these */
  step: 0.125,
} as const

/** the figures drawn from the near texture, and how large */
export interface NearPlan {
  /** the figures, by index, rising */
  figures: number[]
  /** their cells, each once, and the scale it is painted at (device px a cell px): the most any of its figures needs */
  cells: { cell: number; scale: number }[]
  /** log-span (as appearAt's): past it none of them is drawn larger than its atlas cell, the close stretch's end */
  end: number
}

/** The figures a `w` x `h` CSS px stage, drawn at `pr` device px a CSS px, shows larger than their atlas cell holds
 *  sharply: those drawn over NEAR.from device px a cell px at their largest, once both in (`appear`, appearAt) and on
 *  the stage, as the view pulls out from `start` to `widest` (LU) looking at (`cx`, `cy`). `fig` holds each figure's
 *  middle (LU, x y x y ...), half-size on the sheet (LU, x y x y ..., turned figures' the larger both ways), height
 *  (LU) and cell. Each cell is painted at the most any of its figures needs, so each is at least one texel a device px
 *  at its largest. Pure. */
export function nearPlan(
  fig: { xy: Float32Array; half: Float32Array; height: Float32Array; cell: ArrayLike<number>; appear: Float32Array },
  w: number,
  h: number,
  pr: number,
  cx: number,
  cy: number,
  start: number,
  widest: number,
): NearPlan {
  const short = Math.min(w, h)
  const ax = w / short / 2
  const ay = h / short / 2
  const t0 = Math.log(start)
  const t1 = Math.log(Math.max(start, widest))
  // device px a cell px, for a figure 1 LU tall, at a span of 1 LU
  const k = (short * pr) / ATLAS.cellH
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const figures: number[] = []
  const scale = new Map<number, number>()
  let end = -Infinity
  for (let i = 0; i < fig.appear.length; i++) {
    const a = fig.appear[i]
    const ex = Math.max(0, Math.abs(fig.xy[2 * i] - cx) - fig.half[2 * i])
    const ey = Math.max(0, Math.abs(fig.xy[2 * i + 1] - cy) - fig.half[2 * i + 1])
    // on the stage once any of it is in the view
    const vis = Math.max(a, t0, Math.log(Math.max(ex / ax, ey / ay, 1e-9)))
    if (vis > t1) continue
    const size = fig.height[i] * k
    // the most it can be: its whole size at the moment it is on the stage
    if (size * Math.exp(-vis) <= NEAR.from) continue
    // the most it is: as it grows in (POP) the view pulls out
    let need = 0
    const last = Math.max(vis, a + POP)
    for (let s = 0; s <= 24; s++) {
      const t = vis + ((last - vis) * s) / 24
      need = Math.max(need, size * Math.exp(-t) * (POP_FROM + (1 - POP_FROM) * smooth(a, a + POP, t)))
    }
    if (need <= NEAR.from) continue
    figures.push(i)
    const c = fig.cell[i]
    scale.set(c, Math.max(scale.get(c) ?? 0, Math.ceil(need / NEAR.step) * NEAR.step))
    // drawn one device px a cell px at log-span log(size)
    end = Math.max(end, Math.log(size))
  }
  const cells = [...scale].map(([cell, s]) => ({ cell, scale: s })).sort((p, q) => p.cell - q.cell)
  return { figures, cells, end }
}

/** A near cell as painted: its scale (device px a cell px), the box its figure fills in it (device px at its scale, x
 *  y from its top-left, w h: what it painted, with a little room), and where that box is in the near texture (px from
 *  its top-left). */
export interface NearCell {
  cell: number
  scale: number
  box: [number, number, number, number]
  x: number
  y: number
}

/** The near texture: its size (px), its cells, and its texels (two a texel, its grey and its alpha, premultiplied, its
 *  bottom row first, as the GPU takes a canvas); and the scales it was asked for (nearPlan's cells: its own are those, or
 *  all cut alike, nearFit) */
export interface NearTexture {
  w: number
  h: number
  cells: NearCell[]
  data: Uint8Array
  asked: { cell: number; scale: number }[]
}

/** Boxes (px) packed in rows, tallest first, each on the gutter's grid with a gutter between, in rows no wider than
 *  NEAR.size: the texture's size and where each box goes (its top-left, px from the texture's, in the boxes' order).
 *  Pure. */
export function nearPack(boxes: { w: number; h: number }[]): { w: number; h: number; at: [number, number][] } {
  const g = NEAR.gutter
  const up = (v: number) => Math.ceil(v / g) * g
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].h - boxes[a].h || a - b)
  const at: [number, number][] = boxes.map(() => [0, 0])
  let x = 0
  let y = 0
  let row = 0
  let w = 0
  for (const i of order) {
    const bw = up(boxes[i].w)
    const bh = up(boxes[i].h)
    if (x > 0 && x + bw > NEAR.size) {
      y += row + g
      x = 0
      row = 0
    }
    at[i] = [x, y]
    w = Math.max(w, x + bw)
    row = Math.max(row, bh)
    x += bw + g
  }
  return { w: Math.max(g, w), h: Math.max(g, y + row), at }
}

/** The scales near cells, painted at theirs and cut to the boxes `w` x `h` px their figures fill (about two fifths of
 *  a cell), are to be painted at for the texture to be at most NEAR.size square: theirs, if they pack into it (nearPack);
 *  else every one cut alike, to a whole number of NEAR.step and to one at least, until they would (each box shrinks with
 *  its scale). Pure. */
export function nearFit(cells: { cell: number; scale: number; w: number; h: number }[]): { cell: number; scale: number }[] {
  const at = (f: number) =>
    cells.map((c) => {
      const scale = f >= 1 ? c.scale : Math.max(1, Math.floor((c.scale * f) / NEAR.step) * NEAR.step)
      const k = scale / c.scale
      return { cell: c.cell, scale, w: Math.ceil(c.w * k) + 2, h: Math.ceil(c.h * k) + 2 }
    })
  let f = 1
  let out = at(f)
  while (nearPack(out).h > NEAR.size && f > 0.05) {
    f *= 0.95
    out = at(f)
  }
  return out.map(({ cell, scale }) => ({ cell, scale }))
}

/** bytes a near texture `w` x `h` px takes on the GPU: two a texel, a third more for its mipmaps */
export const nearBytes = (t: { w: number; h: number }) => Math.ceil((t.w * t.h * 2 * 4) / 3)

/** Whether near cells painted at `have`'s scales hold every one of `want` at least as large. Pure. */
export function nearCovers(have: { cell: number; scale: number }[] | null, want: { cell: number; scale: number }[]): boolean {
  if (!have) return false
  const at = new Map(have.map((c) => [c.cell, c.scale]))
  return want.every((c) => (at.get(c.cell) ?? 0) >= c.scale)
}

/** A near cell's figure on its figure's quad: the box it fills in the quad's uv (0..1 across, 0..1 up, the quad's
 *  corners on the middles of its cell's corner texels, as scene.ts samples the atlas), and that box in the near
 *  texture's uv (`tw` x `th` px, its rows bottom up), so the two draw the figure in the same place. The box is kept
 *  inside the part of the cell the quad shows. Pure. */
export function nearUV(c: NearCell, tw: number, th: number): { box: [number, number, number, number]; rect: [number, number, number, number] } {
  const { cellW: W, cellH: H } = ATLAS
  const [bx, by, bw, bh] = c.box
  const s = c.scale
  return {
    box: [(bx / s - 0.5) / (W - 1), (H - 0.5 - (by + bh) / s) / (H - 1), ((bx + bw) / s - 0.5) / (W - 1), (H - 0.5 - by / s) / (H - 1)],
    rect: [c.x / tw, 1 - (c.y + bh) / th, (c.x + bw) / tw, 1 - c.y / th],
  }
}

/** device px: the part of a cell at `scale` the quad shows (its corner texels' middles in), whole px: x0, y0, x1, y1 */
export function nearShown(scale: number): [number, number, number, number] {
  return [Math.ceil(0.5 * scale), Math.ceil(0.5 * scale), Math.floor((ATLAS.cellW - 0.5) * scale), Math.floor((ATLAS.cellH - 0.5) * scale)]
}
