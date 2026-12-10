/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** The UI's shared scales (styles/tokens.css, README "UI tokens", the pass of 2026-12-07): one focus ring, one button
 *  family, one radius scale, one mono label. base.css holds the ring and the pill as numbers (it is not to be edited in
 *  that pass); the tokens hold the same numbers, and every other stylesheet reads the tokens. */

const SRC = new URL('../src/', import.meta.url)
const read = (f: string) => readFileSync(new URL(f, SRC), 'utf8')
/** the home page's and the manifesto's stylesheets (not base.css, which holds the shared ring; not the looks study or the
 *  dev-only tools: the debug ruler, the positioning editor) */
const CSS = (readdirSync(SRC, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, '/'))
  .filter((f) => f.endsWith('.css') && !/^(looks\/|styles\/base\.css$|components\/debug-ruler\.css$|positioning\/editor\.css$)/.test(f))
  .map((f) => ({ f, src: read(f).replace(/\/\*[\s\S]*?\*\//g, '') }))
const tokens = read('styles/tokens.css')
const base = read('styles/base.css')
const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1].trim()

describe('the focus ring', () => {
  it('is base.css’s one ring, its numbers held by the tokens', () => {
    expect(base).toMatch(/:focus-visible\s*\{\s*outline: 2px solid var\(--action\);\s*outline-offset: 3px;/)
    expect(token('--focus-width')).toBe('2px')
    expect(token('--focus-color')).toBe('var(--action)')
    expect(token('--focus-offset')).toBe('3px')
    expect(token('--focus-ring')).toBe('var(--focus-width) solid var(--focus-color)')
    // on the night, base.css's light cobalt, the token's too
    expect(base).toMatch(/\[data-theme='dark'\] :focus-visible\s*\{\s*outline-color: var\(--cobalt-light\);/)
    expect(token('--focus-color-dark')).toBe('var(--cobalt-light)')
  })

  it('is written nowhere else by hand: every outline is none or the ring, every offset and colour a token', () => {
    let n = 0
    for (const { f, src } of CSS) {
      for (const m of src.matchAll(/(?<![-\w])outline(-offset|-color|-width|-style)?:\s*([^;]+);/g)) {
        n++
        const [prop, value] = [`outline${m[1] ?? ''}`, m[2].trim()]
        if (prop === 'outline') expect(value, `${f}: ${m[0]}`).toMatch(/^(none|var\(--focus-ring\))$/)
        else if (prop === 'outline-offset') expect(value, `${f}: ${m[0]}`).toMatch(/^var\(--focus-offset(-in|-flush)?\)$/)
        else if (prop === 'outline-color') expect(value, `${f}: ${m[0]}`).toMatch(/^var\(--focus-color(-dark)?\)$/)
        else throw new Error(`${f}: ${m[0]}`)
      }
      // a ring drawn as a shadow or a stroke instead (an SVG's, a dot's) takes the ring's colour and width
      for (const m of src.matchAll(/:focus-visible[^{]*\{([^}]*)\}/g)) {
        expect(m[1], `${f}: ${m[0]}`).not.toMatch(/var\(--action\)|#[0-9a-f]{3,6}\b|\b\d+px solid\b/i)
      }
    }
    expect(n).toBeGreaterThan(10)
  })
})

describe('the buttons', () => {
  it('are one pill (base.css .btn’s numbers, held by the tokens), a small one, and icon buttons of one size, glyph and stroke', () => {
    const btn = /\.btn\s*\{([^}]*)\}/.exec(base)![1]
    // base.css's px, the tokens' rem (the scale of 2026-12-09: 16 px = 1 rem at 100%)
    const px = (prop: string) => Number(new RegExp(`${prop}: (?:0 )?([\\d.]+)px;`).exec(btn)![1])
    expect(token('--btn-h')).toBe(`${px('height') / 16}rem`)
    expect(token('--btn-pad')).toBe(`${px('padding') / 16}rem`)
    expect(btn).toMatch(new RegExp(`font-size: ${token('--btn-font')!.replace('.', '\\.')};`))
    expect(btn).toMatch(new RegExp(`font-weight: ${token('--btn-weight')};`))
    expect(btn).toMatch(/border-radius: 999px;/)
    expect(token('--radius-pill')).toBe('999px')
    // and the tokens' pill set over base.css's, so it scales with the page
    expect(tokens).toMatch(/html \.btn\s*\{[^}]*height: var\(--btn-h\);[^}]*padding: 0 var\(--btn-pad\);[^}]*font-size: var\(--btn-font\);/)
    const sections = read('sections/sections.css')
    expect(sections).toMatch(/\.btn\.btn--sm\s*\{\s*height: var\(--btn-h-sm\);\s*padding: 0 var\(--btn-pad-sm\);\s*font-size: var\(--btn-font-sm\);/)
    // the nav's call to action and the Render card's "Read the whole prompt" are that small pill
    expect(read('components/Nav.tsx')).toMatch(/className="btn btn--accent btn--sm nav__cta"/)
    expect(read('sections/RenderPrompt.tsx')).toMatch(/className="btn btn--ghost btn--sm rp-rest__btn"/)
    // the brief's button is the pill's measures in Populate's marigold
    const go = /\.prompt__go\s*\{([^}]*)\}/.exec(read('story/story.css'))![1]
    for (const t of ['height: var(--btn-h)', 'padding: 0 var(--btn-pad)', 'border-radius: var(--radius-pill)', 'font-size: var(--btn-font)'])
      expect(go).toContain(t)
    // the icon buttons: the FAQ's round +, and the Plugins' square mark (after stripe.com's, since 2026-12-08: the round
    // "+" until then), one size, one glyph, one stroke; the Plugins' square on the radius scale's smallest corner, and
    // its view's "×" Stripe's 40 px square
    expect(token('--plugins-plus-size')).toBe('var(--icon-btn)')
    expect(token('--plugins-plus-radius')).toBe('var(--radius-xs)')
    expect(token('--plugins-close-size')).toBe('2.5rem')
    const faq = read('sections/faq.css')
    expect(faq).toMatch(/\.faq__icon\s*\{[^}]*width: var\(--icon-btn\);[^}]*height: var\(--icon-btn\);/)
    expect(faq).toMatch(/width: var\(--icon\);\s*height: var\(--icon-stroke\);/)
    const plugins = read('sections/plugins.css')
    expect(plugins).toMatch(/\.plugin-plus__icon\s*\{[^}]*width: var\(--icon\);[^}]*stroke-width: var\(--icon-stroke\);/)
    expect(plugins).toMatch(/\.plugin-plus__box\s*\{[^}]*border-radius: var\(--plugins-plus-radius\);/)
    // the showcase's open drawing has no close button since 2026-12-08 (the author's ask): a click or Esc takes it back
    expect(read('sections/showcase.css')).not.toMatch(/\.showcase-lb__close/)
    expect(read('sections/Showcase.tsx')).not.toMatch(/showcase-lb__close|aria-label="Close"/)
  })
})

describe('the scales', () => {
  it('has one radius scale, and the frames, cards and windows read it', () => {
    // 3, 6, 10 and 14 px at 100% (the three larger in rem since the scale of 2026-12-09)
    expect([token('--radius-xs'), token('--radius-sm'), token('--radius-md'), token('--radius-lg')]).toEqual(['3px', '0.375rem', '0.625rem', '0.875rem'])
    expect(token('--frame-radius')).toBe('var(--radius-lg)')
    expect(token('--library-radius')).toBe('var(--radius-lg)')
    expect(token('--plugins-window-radius')).toBe('var(--radius-md)')
    // no border-radius in px on the home page's sections but the scale's and the tiny marks' (2 or 3 px swatches)
    for (const { f, src } of CSS) {
      if (/manifesto|everybody|perceive/.test(f)) continue
      for (const m of src.matchAll(/border-radius:\s*([^;]+);/g)) {
        expect(m[1], `${f}: ${m[0]}`).not.toMatch(/\b(6|8|12|14|18|20|22)px\b/)
      }
    }
  })

  it('sets the small mono capitals in one size, tracking and ink', () => {
    expect(token('--label-ink')).toBe('var(--ink-2)')
    // what the pass found drifting: the reel's scene names, the Render card's rows, the tooltip's kind, the plugin
    // backs' tags, the line under the cards, the walk-through's numbers and the view's caption
    const sizeOk = /^var\(--label(-sm)?\)$/
    const files = ['sections/library.css', 'sections/render-prompt.css', 'sections/positioning.css', 'sections/plugins.css', 'sections/walk.css', 'sections/how.css']
    for (const f of files) {
      const src = CSS.find((x) => x.f === f)!.src
      for (const m of src.matchAll(/\{[^}]*font-family: var\(--mono\);[^}]*text-transform: uppercase;[^}]*\}/g)) {
        let size = /font-size:\s*([^;]+);/.exec(m[0])?.[1]
        // a section's own token for it (--plugins-back-tag) stands for the label's
        const alias = size && /^var\((--[\w-]+)\)$/.exec(size)?.[1]
        if (alias && !sizeOk.test(size!)) size = token(alias) ?? size
        if (size) expect(size, `${f}: ${m[0]}`).toMatch(sizeOk)
        const track = /letter-spacing:\s*([^;]+);/.exec(m[0])?.[1]
        if (track) expect(track, `${f}: ${m[0]}`).toBe('var(--track-label)')
      }
    }
  })

  it('gives every stat number one weight and tracking', () => {
    expect(read('story/story.css')).toMatch(/\.stat__num\s*\{[^}]*font-size: var\(--stat\);[^}]*font-weight: var\(--stat-weight\);[^}]*letter-spacing: var\(--track-stat\);/)
    expect(read('sections/everybody.css')).toMatch(/\.plan__num\s*\{[^}]*font-weight: var\(--stat-weight\);[^}]*letter-spacing: var\(--track-stat\);/)
  })
})
