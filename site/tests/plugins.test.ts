/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REEL_COPY } from '../src/library/copy'
import * as COPY from '../src/sections/pluginsCopy'
import { ORDER } from '../src/pages/order'
import {
  CLOSE_DROP,
  CLOSE_EASE,
  CLOSE_MS,
  OPEN_EASE,
  OPEN_FADE_MS,
  OPEN_MS,
  OPEN_RISE,
  PLUGINS,
  PLUGINS_TITLE,
  POSTERS,
  RENDER_SENT,
  REVEAL_EASE,
  REVEAL_MS,
  REVEAL_RISE,
  REVEAL_STAGGER,
  STILLS,
  TILE_SPAN,
  WASH_EASE,
  WASH_MS,
} from '../src/sections/pluginsCopy'
import { LOOKS } from '../src/sections/renderStyles'
import { STACK_COPY } from '../src/sections/stackCopy'

/** The Plugins section as tiled cards (sections/Plugins.tsx, plugins.css; decided 2026-12-07, after motif.io's "It's
 *  time for AI to do the heavy lifting."), in three sizes after stripe.com's bento, each opening into a larger view (the
 *  night of 2026-12-07), with the Render section folded into the Render card's. */

const src = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
const page = src('sections/Plugins.tsx')
const css = src('sections/plugins.css')
const card = page.slice(page.indexOf('function Card('), page.indexOf('function Sheet('))
const sheet = page.slice(page.indexOf('function Sheet('), page.indexOf('function TechList('))

describe('the plugins, as cards', () => {
  it('has six cards, Perceive first and Compose beside it, each a name, a line and a size', () => {
    expect(PLUGINS.map((p) => p.id)).toEqual(['perceive', 'compose', 'populate', 'pose', 'animate', 'render'])
    expect(PLUGINS.map((p) => p.name)).toEqual(['Perceive', 'Compose', 'Populate', 'Pose', 'Animate', 'Render'])
    for (const p of PLUGINS) expect(p.more.line.length, p.id).toBeGreaterThan(0)
  })

  // the author's ask (the evening of 2026-12-07): "when just scrolling all you should see is the videos and the
  // titles". A card is its name, its "+" and its window; the words are in its open view.
  it('shows on each card only the name and the window: no line, no how-line, no tags', () => {
    for (const p of PLUGINS) expect(Object.keys(p), p.id).not.toContain('line')
    // (the window's name, `${p.name}: ${p.more.line}`, is for a screen reader, not shown)
    expect(card).not.toMatch(/(?<!\$)\{p\.more\.line\}|\{p\.more\.how\}|TechList|plugin-card__line/)
    expect(card).toContain('{p.name}')
    expect(card).toContain('aria-label={`${p.name}: ${p.more.line}`}')
    expect(css).not.toMatch(/\.plugin-card__line/)
  })

  // the dot in the stage's ink before each name was taken off on 2026-12-07 (the author's ask); the card keeps its
  // stage's ink (--hue, by data-at) for colour to come back another way
  it('sets each name with no dot before it, on the card or in its open view', () => {
    expect(css).not.toMatch(/\.plugin-card__name::before|\.plugin-open__name::before/)
    expect(css).not.toMatch(/\.plugin-card__name\s*{[^}]*display:\s*flex/)
    expect(card).toContain('data-at={p.id}')
    expect(sheet).toContain('data-at={p.id}')
  })

  it('draws each card with its own live window, none of them a tab', () => {
    for (const w of ['PluginsStage', 'ComposeWindow', 'PerceiveWindow', 'PoseWindow', 'RenderWindow']) expect(page).toContain(`<${w}`)
    expect(page).not.toMatch(/role="tab/)
  })

  it('has a poster for every card whose window starts empty', () => {
    expect([...POSTERS].sort()).toEqual(['animate', 'perceive', 'populate', 'pose', 'render'])
    for (const id of POSTERS) expect(existsSync(new URL(`../public/posters/plugins/${id}.webp`, import.meta.url)), id).toBe(true)
  })
})

/** Three sizes after stripe.com's bento (the night of 2026-12-07, the author's ask: "perceive is the largest and the
 *  rest are more balanced. maybe there is 3 sizes like in stripe.com"). */
describe('the grid: three sizes, Perceive the largest, no holes', () => {
  const tile = Object.fromEntries(PLUGINS.map((p) => [p.id, p.tile]))

  it('has exactly three sizes, Perceive the one large card', () => {
    expect(new Set(PLUGINS.map((p) => p.tile))).toEqual(new Set(['small', 'medium', 'large']))
    expect(PLUGINS.filter((p) => p.tile === 'large').map((p) => p.id)).toEqual(['perceive'])
    expect(tile).toEqual({ perceive: 'large', compose: 'small', populate: 'medium', pose: 'medium', animate: 'medium', render: 'medium' })
    expect(TILE_SPAN).toEqual({ small: 2, medium: 3, large: 4 })
    // the stylesheet spans them as pluginsCopy says, in six columns
    expect(css).toMatch(/\.plugins__grid\s*{[^}]*grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/)
    for (const [t, n] of Object.entries(TILE_SPAN)) expect(css, t).toMatch(new RegExp(`\\.plugin-card--${t}\\s*{\\s*grid-column: span ${n};`))
  })

  it('fills every row of the wide screen’s six columns: Perceive and Compose, Populate and Pose, Animate and Render', () => {
    const rows: string[][] = [[]]
    let col = 0
    for (const p of PLUGINS) {
      const n = TILE_SPAN[p.tile]
      expect(col + n, `${p.id} would leave a hole`).toBeLessThanOrEqual(6)
      rows[rows.length - 1].push(p.id)
      col += n
      if (col === 6) {
        rows.push([])
        col = 0
      }
    }
    expect(col).toBe(0)
    expect(rows.filter((r) => r.length)).toEqual([
      ['perceive', 'compose'],
      ['populate', 'pose'],
      ['animate', 'render'],
    ])
  })

  it('makes Perceive the largest: the widest card, in the tallest row, its window filling it', () => {
    const spans = PLUGINS.map((p) => TILE_SPAN[p.tile])
    expect(TILE_SPAN.large).toBe(Math.max(...spans))
    expect(spans.filter((s) => s === TILE_SPAN.large)).toHaveLength(1)
    // its row is set by the small card's tall window (Compose's, 2:3), taller than a medium card's (16:10)
    expect(css).toMatch(/\.plugin-card--small \.plugin-card__window\s*{\s*--plugins-window-aspect: var\(--plugins-aspect-small\);/)
    expect(css).toMatch(/\.plugin-card--large \.plugin-card__window\s*{\s*flex: 1;\s*aspect-ratio: auto;/)
    const tokens = src('styles/tokens.css')
    expect(tokens).toContain('--plugins-aspect-small: 2 / 3;')
    expect(tokens).toContain('--plugins-aspect-medium: 16 / 10;')
  })

  it('keeps the rest even: the small card and the medium ones close in area on a wide screen', () => {
    // a column's width w: the small card's window 2w wide by its 2:3, a medium's 3w by its 16:10, the large one 4w by
    // the small one's height
    const small = 2 * (2 * 1.5)
    const medium = 3 * (3 / 1.6)
    const large = 4 * (2 * 1.5)
    expect(medium / small).toBeGreaterThan(0.8)
    expect(medium / small).toBeLessThan(1.3)
    expect(large / medium).toBeGreaterThan(1.6)
  })

  it('goes to two columns on a tablet (Perceive the row wide, Render a banner the row wide) and one on a phone', () => {
    expect(css).toMatch(/@media \(max-width: 1080px\)\s*{\s*\.plugins__grid\s*{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/\.plugin-card--large,\s*\.plugin-card--render\s*{\s*grid-column: 1 \/ -1;/)
    expect(css).toMatch(/\.plugin-card--render \.plugin-card__window\s*{\s*--plugins-window-aspect: var\(--plugins-aspect-banner\);/)
    expect(css).toMatch(/@media \(max-width: 720px\)\s*{\s*\.plugins__grid\s*{\s*grid-template-columns: minmax\(0, 1fr\)/)
    // Compose stays upright on a phone too
    expect(css).toMatch(/\.plugin-card--small \.plugin-card__window\s*{\s*--plugins-window-aspect: var\(--plugins-aspect-phone-small\);/)
    // two columns: Perceive a row, two rows of two, Render a row: no holes
    const wide = new Set(['perceive', 'render'])
    let col = 0
    for (const p of PLUGINS) {
      const n = wide.has(p.id) ? 2 : 1
      expect(col + n, p.id).toBeLessThanOrEqual(2)
      col = (col + n) % 2
    }
    expect(col).toBe(0)
  })
})

/** Under the pointer a card opens out from its resting clip, as stripe.com's do (measured 2026-12-08): clip-path only, so
 *  no canvas in it is resized; its name and mark keep their place against its edges; its mark fills. */
describe('a card under the pointer', () => {
  const tokens = src('styles/tokens.css')

  it('rests clipped a little in and opens out to its edges, by the clip alone, where hover and motion are welcome', () => {
    expect(css).toMatch(/\.plugin-card__in\s*{[^}]*--rest: 0px;[^}]*clip-path: inset\(var\(--rest\) round var\(--plugins-card-radius\)\);/)
    const motion = css.slice(css.indexOf('@media (hover: hover) and (prefers-reduced-motion: no-preference)'))
    expect(motion).toMatch(/\.plugin-card__in\s*{\s*--rest: var\(--plugins-rest-inset\);/)
    expect(motion).toMatch(/\.plugin-card__in:hover,\s*\.plugin-card__in:has\(:focus-visible\)\s*{\s*--rest: 0px;/)
    // the name and the mark move out with the edges by the same inset
    expect(motion).toMatch(/\.plugin-card__name\s*{\s*transform: translate\(calc\(-1 \* var\(--plugins-rest-inset\)\), calc\(-1 \* var\(--plugins-rest-inset\)\)\);/)
    expect(motion).toMatch(/\.plugin-plus__box\s*{\s*transform: translate\(var\(--plugins-rest-inset\), calc\(-1 \* var\(--plugins-rest-inset\)\)\);/)
    // Stripe's numbers, as tokens
    expect(tokens).toContain('--plugins-grow-ms: 800ms;')
    expect(tokens).toContain('--plugins-grow-ease: cubic-bezier(0.165, 0.84, 0.44, 1);')
    expect(tokens).toContain('--plugins-fill-ms: 600ms;')
    expect(tokens).toContain('--plugins-mark-spread: 2px;')
    // nothing resizes the card or its window under the pointer
    expect(css).not.toMatch(/:hover[^{]*{[^}]*\b(width|height|padding|margin)\s*:/)
  })

  it('keeps the keyboard’s ring whole, and for less motion only darkens the card a shade', () => {
    expect(css).toMatch(/\.plugin-card__in:has\(:focus-visible\)\s*{\s*clip-path: none;\s*outline: var\(--focus-ring\);/)
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toMatch(/\.plugin-card__in:hover\s*{\s*background: var\(--plugins-card-fill-hover\);/)
    expect(reduced).toMatch(/transition: none;/)
  })

  it('has a square mark of two small arrows that opens it, and a square “×” that closes its view', () => {
    expect(page).toMatch(/function ExpandIcon[\s\S]*plugin-plus__arrow--ne[\s\S]*plugin-plus__arrow--sw/)
    expect(card).toContain('<ExpandIcon />')
    expect(sheet).toContain('<CloseIcon />')
    expect(page).not.toMatch(/PlusIcon/)
    expect(tokens).toContain('--plugins-plus-radius: var(--radius-xs);')
    // (Stripe's 40 px, in rem since the scale of 2026-12-09)
    expect(tokens).toContain('--plugins-close-size: 2.5rem;')
    expect(css).toMatch(/\.plugin-plus__box\s*{[^}]*border-radius: var\(--plugins-plus-radius\);/)
    expect(css).not.toMatch(/\.plugin-plus[^{]*{[^}]*border-radius: var\(--radius-pill\)/)
  })
})

/** Each card opens, as stripe.com's do (the night of 2026-12-07; until then it turned over to a back; since 2026-12-08 as
 *  Stripe's rise, the night before grown from its place): a larger view, a modal dialog, rises over a pale wash. */
describe('each card opens into a larger view', () => {
  it('opens by one real button per card, stretched over the card, that says it opens a dialog', () => {
    expect(card).toMatch(/<button[\s\S]*?type="button"[\s\S]*?aria-haspopup="dialog"[\s\S]*?aria-expanded=\{open\}[\s\S]*?onClick=\{onOpen\}/)
    expect(card).toContain('Open {p.name}')
    expect(css).toMatch(/\.plugin-card \.plugin-plus::after\s*{[^}]*position: absolute;[^}]*inset: 0;/)
    // the window takes no input on the card: its scene's box is inert there
    expect(card).toMatch(/<Slot host=\{host\} here=\{!open\} className="plugin-card__slot" inert \/>/)
  })

  it('is a modal dialog named by the plugin, its focus on the “×” and back on the card’s mark after', () => {
    expect(sheet).toMatch(/role="dialog"/)
    expect(sheet).toMatch(/aria-modal="true"/)
    expect(sheet).toMatch(/aria-labelledby=\{nameId\}/)
    // the name a small label, the line the title
    expect(sheet).toMatch(/<p className="plugin-open__name" id=\{nameId\}>\s*\{p\.name\}/)
    expect(sheet).toMatch(/<h2 className="plugin-open__title">\{more\.line\}<\/h2>/)
    expect(sheet).toMatch(/closeBtn\.current\?\.focus\(/)
    expect(sheet).toContain('Close {p.name}')
    // the focus returns to the card's "+" once the view is gone (and the page no longer inert)
    expect(page).toMatch(/document\.getElementById\(openButtonId\(returnTo\.current\)\)\?\.focus\(/)
    // portalled to the body, over the nav and the pill, under the page's grey layer (base.css z 80)
    expect(page).toMatch(/createPortal\(\s*<Sheet[\s\S]*?document\.body/)
    expect(css).toMatch(/\.plugin-open\s*{[^}]*position: fixed;[^}]*z-index: 75;/)
  })

  it('closes by its “×”, Escape or a click on the wash, and holds the page still and inert while open', () => {
    expect(sheet).toMatch(/e\.key !== 'Escape'/)
    expect(sheet).toMatch(/className="plugin-open__scroll"[\s\S]*?if \(e\.target === e\.currentTarget\) close\(\)/)
    expect(sheet).toMatch(/className="plugin-plus plugin-plus--close" ref=\{closeBtn\} onClick=\{\(\) => close\(\)\}/)
    expect(sheet).toContain("html.style.overflow = 'hidden'")
    expect(sheet).toContain("el.setAttribute('inert', '')")
    expect(sheet).toContain("o.removeAttribute('inert')")
    // it scrolls in its own box, not the page: the wash's on a wide screen, the sheet's on a phone
    expect(css).toMatch(/\.plugin-open__scroll\s*{[^}]*position: absolute;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;/)
    // the "×" kept in the sheet's corner as it scrolls
    expect(css).toMatch(/\.plugin-open__bar\s*{\s*position: sticky;\s*top: var\(--x-inset\);/)
    // the card stays in its place behind the wash (no longer hidden while open)
    expect(css).not.toMatch(/\.plugin-card\.is-open/)
  })

  it('rises over a pale wash as stripe.com’s does, drops as it closes, and fades for less motion', () => {
    // Stripe's numbers (measured 2026-12-08)
    expect([OPEN_MS, OPEN_RISE, OPEN_EASE]).toEqual([800, 200, 'cubic-bezier(0.22, 1, 0.36, 1)'])
    expect([WASH_MS, WASH_EASE]).toEqual([250, 'ease'])
    expect([REVEAL_MS, REVEAL_RISE, REVEAL_STAGGER, REVEAL_EASE]).toEqual([750, 30, 100, 'cubic-bezier(0.2, 0, 0, 1)'])
    expect([CLOSE_MS, CLOSE_DROP, CLOSE_EASE]).toEqual([300, 100, 'ease'])
    expect(OPEN_FADE_MS).toBeLessThan(250)
    // the view and the wash fade in together, the view rising (transform and opacity only); its pictures follow
    expect(sheet).toMatch(/box\.animate\(\[\{ opacity: 0 \}, \{ opacity: 1 \}\], \{ duration: WASH_MS, easing: WASH_EASE \}\)/)
    expect(sheet).toMatch(/transform: `translateY\(\$\{OPEN_RISE\}px\)`/)
    expect(sheet).toMatch(/querySelectorAll\('\.plugin-open__reveal'\)[\s\S]*?delay: i \* REVEAL_STAGGER/)
    expect(sheet).toMatch(/`translateY\(\$\{CLOSE_DROP\}px\)`/)
    expect(sheet).not.toMatch(/clipPath|getBoundingClientRect/)
    expect(sheet).toMatch(/if \(reduced\)[\s\S]*?\{ opacity: 0 \}, \{ opacity: 1 \}/)
    // a pale wash, no blur
    expect(css).toMatch(/\.plugin-open__wash\s*{[^}]*background: var\(--plugins-wash\);/)
    expect(css).not.toMatch(/backdrop-filter: blur/)
    const tokens = src('styles/tokens.css')
    expect(tokens).toMatch(/--plugins-wash: color-mix\(in srgb, var\(--paper-2\) 90%, transparent\);/)
    expect(tokens).not.toMatch(/--plugins-scrim/)
    // the sheet a lighter paper than the page, Stripe's measures
    expect(tokens).toContain('--plugins-sheet-fill: var(--card);')
    // (1184 px at 100%, in rem since the scale of 2026-12-09)
    expect(tokens).toContain('--plugins-sheet-max: 74rem;')
    // no turning over left behind
    expect(page).not.toMatch(/rotateY|is-turned|plugin-back|TurnButton|FLIP_MS|OWN_INPUT/)
    expect(css).not.toMatch(/rotateY|is-turned|plugin-back|plugin-turn|backface-visibility/)
    expect(Object.keys(COPY)).not.toContain('FLIP_MS')
    expect(src('styles/tokens.css')).not.toMatch(/--plugins-(flip|turn|back)-/)
  })

  it('moves the card’s own scene into the view rather than drawing a second one', () => {
    // one box per plugin, portalled into, moved between the card's slot and the view's
    expect(page).toMatch(/createPortal\(<Scene[^>]*\/>, hosts\[p\.id\], p\.id\)/)
    expect(sheet).toMatch(/<Slot host=\{host\} here className="plugin-open__slot" \/>/)
    expect(page).toMatch(/el\.appendChild\(host\)/)
    // the others rest while one is open
    expect(page).toContain('active={!open || open === p.id}')
    // no new WebGL in the view: its still is a picture, never a scene
    const still = page.slice(page.indexOf('function StillPanel'), page.indexOf('function RenderPane'))
    expect(still).toMatch(/<img /)
    expect(still).not.toMatch(/canvas|Window|PluginsStage|<Scene/)
  })

  it('is a sheet from near the top on a phone, with a grab handle, scrolling inside', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 720px)'))
    expect(phone).toMatch(/\.plugin-open__scroll\s*{[^}]*padding: var\(--plugins-phone-top\) 0 0;/)
    expect(phone).toMatch(/\.plugin-open__sheet\s*{[^}]*flex: 1;[^}]*overflow-y: auto;[^}]*border-radius: var\(--plugins-sheet-radius\) var\(--plugins-sheet-radius\) 0 0;/)
    expect(phone).toMatch(/\.plugin-open__handle\s*{[^}]*display: block;/)
    expect(src('styles/tokens.css')).toContain('--plugins-phone-top: 5dvh;')
    expect(sheet).toContain('<span className="plugin-open__handle" aria-hidden="true" />')
    // its bands stacked, the buttons the sheet's width; no carousel
    expect(phone).toMatch(/\.plugin-open__visuals\s*{\s*grid-template-columns: minmax\(0, 1fr\);/)
    expect(phone).toMatch(/\.plugin-open__btn\s*{\s*width: 100%;/)
    expect(page).not.toMatch(/carousel|pagination/i)
  })
})

/** The view's two buttons (Stripe's "Explore Issuing" and "See pricing details"): the pilot, as the nav says it, and the
 *  way to the plugin's own section on the page, where it has one. */
describe('the open view’s buttons', () => {
  const keys = ORDER.map((s) => s.key) as string[]

  it('has no "Join the pilot" (taken out 2026-12-08, the author), and closes the view before its link goes', () => {
    expect(sheet).not.toMatch(/PILOT/)
    expect(sheet).toMatch(/className="btn btn--ghost plugin-open__btn" href=\{`\/#\$\{goto\.id\}`\} onClick=\{leave\(`\/#\$\{goto\.id\}`\)\}>/)
    expect(sheet).toMatch(/close\(\(\) => scrollToId\(hash\)\)/)
    // what the view was closed for runs once the page is back (not inert, its scroll free)
    expect(page).toMatch(/const next = then\.current[\s\S]*?next\?\.\(\)/)
  })

  it('goes to each plugin’s own section, by its real anchor, and has none for Compose and Render', () => {
    const goto = Object.fromEntries(PLUGINS.map((p) => [p.id, p.more.goto?.to]))
    expect(goto).toEqual({ perceive: undefined, compose: undefined, populate: undefined, pose: undefined, animate: undefined, render: undefined })
    for (const p of PLUGINS) if (p.more.goto) expect(keys, p.id).toContain(p.more.goto.to)
    expect(sheet).toMatch(/anchorOf\(more\.goto\.to\)\.id/)
    expect(sheet).toMatch(/arrowTo\('plugins', more\.goto\.to\)/)
  })
})

/** The still beside the window (Stripe's second picture): a real output, never a second scene. */
describe('the open view’s stills', () => {
  const pub = (p: string) => new URL(`../public${p}`, import.meta.url)

  it('has one for every plugin but Compose and Perceive, each a file on the page', () => {
    expect(Object.keys(STILLS).sort()).toEqual(['animate', 'populate', 'pose', 'render'])
    const files = Object.values(STILLS).flatMap((s) =>
      s!.kind === 'picture' ? [s!.src] : s!.kind === 'layers' ? s!.maps.map((m) => m.src) : s!.looks.map((l) => l.src),
    )
    for (const f of files) expect(existsSync(pub(f)), f).toBe(true)
  })

  it('shows v1’s layers by their names, and one figure in the four styles', () => {
    expect(STILLS.populate?.kind === 'layers' && STILLS.populate.maps.map((m) => m.name)).toEqual(['Path Activity', 'Exterior Visibility', 'Field'])
    expect(STILLS.render?.kind === 'styles' && STILLS.render.looks.map((l) => l.name)).toEqual(LOOKS.map((l) => l.name))
    expect(STILLS.pose).toMatchObject({ src: '/posters/plugins/pose-still.webp' })
    expect(STILLS.animate).toMatchObject({ src: '/posters/plugins/animate-still.webp' })
    // Compose's and Perceive's windows take the row alone
    expect(sheet).toMatch(/plugin-open__visuals\$\{still \? '' : ' is-single'\}/)
  })

  it('opens Perceive’s window across the whole width of the sheet, as wide as the band above it (2026-12-08)', () => {
    expect(STILLS.perceive).toBeUndefined()
    // a rule's body, as plugins.css writes it (the selector, a space, its brace)
    const rule = (sel: string) => {
      const i = css.indexOf(`${sel} {`)
      return i < 0 ? '' : css.slice(i, css.indexOf('}', i))
    }
    const row = rule('.plugin-open__sheet--perceive .plugin-open__visuals.is-single')
    expect(row).toMatch(/justify-items:\s*stretch/)
    const win = rule('.plugin-open__sheet--perceive .plugin-open__visuals.is-single .plugin-open__window')
    expect(win).toMatch(/width:\s*100%/)
    expect(win).toMatch(/aspect-ratio:\s*var\(--plugins-aspect-perceive-open\)/)
    const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
    const [w, h] = tokens.match(/--plugins-aspect-perceive-open:\s*([\d.]+)\s*\/\s*([\d.]+)/)!.slice(1).map(Number)
    // about 16:7.5, the band above it as wide
    expect(w / h).toBeGreaterThan(2)
    expect(w / h).toBeLessThan(2.3)
  })
})

describe('what a card opens to', () => {
  it('has for every plugin its line, one short line on how (not that line again), details, and two to four things it runs on', () => {
    // the Render card's how-line is its pane's headline (RENDER_SENT), which said the same
    expect(PLUGINS.filter((p) => !p.more.how).map((p) => p.id)).toEqual(['render'])
    for (const p of PLUGINS) {
      expect(p.more.line.length, p.id).toBeLessThanOrEqual(90)
      if (p.more.how) {
        expect(p.more.how, p.id).toMatch(/^[A-Z][^.?!]*\.$/)
        expect(p.more.how.length, p.id).toBeLessThanOrEqual(120)
        expect(p.more.how, p.id).not.toBe(p.more.line)
      }
      expect(p.more.details.length, p.id).toBeGreaterThanOrEqual(2)
      expect(p.more.details.length, p.id).toBeLessThanOrEqual(3)
      for (const d of p.more.details) {
        // a short label (the nurse's two are the reel's own, "Nurse at the front desk")
        expect(d.label.split(/\s+/).length, `${p.id}: ${d.label}`).toBeLessThanOrEqual(5)
        expect(d.text, `${p.id}: ${d.text}`).toMatch(/\.$/)
        expect(d.text.length, `${p.id}: ${d.text}`).toBeLessThanOrEqual(110)
      }
      expect(p.more.tech.length, p.id).toBeGreaterThanOrEqual(2)
      expect(p.more.tech.length, p.id).toBeLessThanOrEqual(4)
      for (const t of p.more.tech) {
        expect(t.tech.trim().length, p.id).toBeGreaterThan(0)
        expect(t.tech.length, `${p.id}: ${t.tech}`).toBeLessThanOrEqual(32)
        // a few words of gloss, no sentence
        expect(t.gloss.split(/\s+/).length, `${p.id}: ${t.gloss}`).toBeLessThanOrEqual(9)
        expect(t.gloss, `${p.id}: ${t.gloss}`).not.toMatch(/\.$/)
      }
    }
  })

  it('shows them in the view as Stripe lays its dialog out: the head, the pictures, the details, then (Render) the pane', () => {
    const at = (s: string) => sheet.indexOf(s)
    const order = ['{p.name}', '{more.line}', '{more.how}', '{goto.label}', 'What powers it', '<TechList', '<Slot', '<StillPanel', 'more.details.map', '<RenderPane']
    for (const s of order) expect(sheet, s).toContain(s)
    for (let i = 1; i < order.length; i++) expect(at(order[i - 1]), `${order[i - 1]} before ${order[i]}`).toBeLessThan(at(order[i]))
  })

  // the details are the page's own words, said elsewhere on it; the numbers are the clinic's
  it('takes its numbers from the page’s data: the nurse’s 0% and 45%', () => {
    const perceive = PLUGINS.find((p) => p.id === 'perceive')!
    const said = perceive.more.details.map((d) => d.text).join(' ')
    expect(said).toContain(`${REEL_COPY.sight.pct}% `)
    expect(said).toContain(`${REEL_COPY.revise.pct}% `)
    expect([REEL_COPY.sight.pct, REEL_COPY.revise.pct]).toEqual([0, 45])
    const numbers = PLUGINS.flatMap((p) => p.more.details.map((d) => d.text)).join(' ').match(/\d+(\.\d+)?/g) ?? []
    // and no other number but the clinic's rooms, the apartment plans and Animate's afternoon (faqCopy.ts, story/loops.ts)
    expect([...new Set(numbers)].sort()).toEqual(['0', '13', '150', '16', '30', '45', '50'].sort())
  })

  // the author's words, 2026-12-08: Perceive's line the manifesto's, the head's grey line gone, and the Render view's
  // one more detail (what makes a figure changeable on its own)
  it('says Perceive’s line, the Render figure drawn on its own, and nothing grey after the head', () => {
    expect(PLUGINS.find((p) => p.id === 'perceive')!.more.line).toBe('It measures what someone could see.')
    expect(PLUGINS.find((p) => p.id === 'render')!.more.details.map((d) => d.text)).toContain(
      'Each figure is drawn on its own, so changing one never touches the others.',
    )
    expect(PLUGINS_TITLE).not.toHaveProperty('soft')
    expect(page).not.toMatch(/PLUGINS_TITLE\.soft/)
  })
})

/** The Render card's open view carries what reaches the image model (since the evening of 2026-12-07, the author's
 *  decision; beside its window on the card's front until then): its card is its name and its window, as every card's. */
describe('the Render card carries what reaches the image model, in its open view', () => {
  const pane = page.slice(page.indexOf('function RenderPane'), page.indexOf('function ExpandIcon'))

  it('says that only two pictures and a few words reach it, never the drawing', () => {
    expect(RENDER_SENT.head).toBe('Two pictures and a few words.')
    expect(RENDER_SENT.soft).toBe('Nothing else reaches the image model.')
  })

  it('has no pane on the card: no RenderSent, no headline there', () => {
    expect(card).not.toMatch(/'render'|RenderSent|RenderPane|RENDER_SENT|plugin-open__sent/)
    expect(card.match(/className="plugin-card__window"/g)).toHaveLength(1)
  })

  it('shows the wipe, the styles, the three figures and the words under the Render card’s window and words', () => {
    expect(sheet).toContain("{p.id === 'render' && <RenderPane />}")
    expect(pane).toContain('RENDER_SENT.head')
    expect(pane).toContain('RENDER_SENT.soft')
    // asked for as the card opens, not before
    expect(pane).toMatch(/<RenderSent idBase="plugin-render" row shown \/>/)
    expect(pane).not.toMatch(/useNear/)
    const sent = src('sections/RenderPrompt.tsx')
    const panel = sent.slice(sent.indexOf('export function RenderSent'))
    for (const part of ['rp-wipe', '<LookSlider', 'rp-pick', 'Who', 'Pose', 'Where', 'Wearing', 'Look', 'Read the whole prompt'])
      expect(panel, part).toContain(part)
    expect(sent).toMatch(/if \(!el \|\| !shown\) return/)
  })
})

// The line under the cards on what every plugin runs on ("One plan model behind every plugin, served to the browser."
// and Python + FastAPI · React + TypeScript · three.js · Vite) was taken out on 2026-12-07, the author's ask:
// unnecessary text on the page
describe('nothing under the cards', () => {
  it('says nothing under the cards: no tech-stack line', () => {
    expect(Object.keys(COPY)).not.toContain('PLUGINS_RUN')
    expect(page).not.toMatch(/PLUGINS_RUN|plugins__run/)
    expect(page).not.toMatch(/FastAPI|served to the browser/)
    expect(css).not.toMatch(/\.plugins__run/)
  })
})

/** Under the hood (sections/Stack.tsx, stackCopy.ts) says each step and what it runs on; the cards' open views say it
 *  now, so the section can go. Delete this block with it (README, Plugins: opening). */
describe('the open views carry Under the hood', () => {
  const parts = (s: string) => s.split(' · ').map((x) => x.toLowerCase())
  const stackTech = new Set(STACK_COPY.rows.flatMap((r) => parts(r.tech)))
  /** the views' tech not in the stack's words, each with why it is true */
  const OWN: Record<string, string> = {
    // the Pose card's figure is the site's own rig on three.js (src/three/rig.ts); v1's workbench used mannequin.js
    'a jointed figure on three.js': 'site/src/three/rig.ts',
  }
  /** the stack's parts a view says otherwise, and with what */
  const REPLACED: Record<string, string> = { 'mannequin.js on three.js': 'A jointed figure on three.js' }
  const techs = PLUGINS.flatMap((p) => p.more.tech.map((t) => ({ id: p.id, tech: t.tech.toLowerCase(), gloss: t.gloss })))
  const said = techs.flatMap((b) => [b.tech, b.gloss.toLowerCase()]).join(' · ')

  it('names only what Under the hood names, or what is accounted for', () => {
    for (const b of techs) expect(stackTech.has(b.tech) || b.tech in OWN, `${b.id}: ${b.tech}`).toBe(true)
  })

  it('keeps each plugin’s tech on its own card', () => {
    for (const p of PLUGINS) {
      const row = STACK_COPY.rows.find((r) => r.name === p.name)!
      const mine = new Set(p.more.tech.map((t) => t.tech.toLowerCase()))
      for (const t of parts(row.tech)) if (!(t in REPLACED)) expect(mine.has(t), `${p.id}: ${t}`).toBe(true)
    }
  })

  // Read only: Run (Python + FastAPI, React + TypeScript, three.js, Vite) need not be on the page at all since the author
  // took its line under the grid out (2026-12-07), so it is no longer held here
  it('loses nothing of Read: every part of it is said somewhere', () => {
    const row = STACK_COPY.rows.find((r) => r.name === 'Read')!
    for (const t of parts(row.tech)) expect(said, `Read: ${t}`).toContain(t)
    // Read, folded into Populate's first
    expect(PLUGINS.find((p) => p.id === 'populate')!.more.tech[0].tech).toBe('IFC from Revit')
  })
})

describe('the plugins say what the page may say', () => {
  it('names no tracker, no detector and no status', () => {
    const words = [
      PLUGINS_TITLE.head,
      RENDER_SENT.head,
      RENDER_SENT.soft,
      'What powers it',
      ...PLUGINS.map(
        (p) =>
          `${p.name} ${p.more.line} ${p.more.how ?? ''} ${p.more.goto?.label ?? ''} ${p.more.details.map((d) => `${d.label} ${d.text}`).join(' ')} ${p.more.tech.map((t) => `${t.tech} ${t.gloss}`).join(' ')}`,
      ),
      ...Object.values(STILLS).map((s) =>
        s!.kind === 'picture' ? `${s!.alt} ${s!.caption ?? ''}` : s!.kind === 'layers' ? s!.maps.map((m) => m.name).join(' ') : s!.looks.map((l) => l.name).join(' '),
      ),
      // the stills' words written in the component
      page.slice(page.indexOf('function StillPanel'), page.indexOf('function RenderPane')),
    ].join(' ')
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimat/i,
      /exact match/i,
      /centred/i,
      /in the project's style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /motionbricks/i,
      /coming soon/i,
      /\b(built|tested|proposed|beta|prototype)\b/i,
      /\b(official|certified|partner)\b/i,
    ]) {
      expect(words).not.toMatch(w)
    }
  })
})
