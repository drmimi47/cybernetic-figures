/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOOPS, NODES, loopsOf, plain } from '../src/flow/graph'
import { ORDER } from '../src/pages/order'
import { HOSTS_COPY, LEFT_OFF, TOOL_NODES, hostLoops } from '../src/sections/hostsCopy'

/** Where it works (sections/Hosts.tsx, hostsCopy.ts): its hosts are the System diagram's, read from flow/graph.ts so
 *  they cannot drift from it, but for the tools the author left off on purpose (LEFT_OFF); each tool's logo is a file of
 *  site/public/logos/, asked for only once it is there; it is on the page (its place is the page's order's); the row is
 *  still (nothing on a pointer); and its words say only what the page may say. */

const hosts = HOSTS_COPY.hosts
const node = (id: string) => NODES.find((n) => n.id === id)
// (the grey second line, "And on its own.", went on 2026-12-08, the author's ask)
const words = [HOSTS_COPY.lead, ...hosts.map((h) => h.name)]
/** the author's ask, 2026-12-08: the hosts title says Coming soon. Its own two words are the one exception to the
 *  page's ban on status words; the rest of the title, and every other word here, is held to it as before */
const HOSTS_SOON = 'Coming soon '
const src = (file: string) => readFileSync(new URL(`../src/sections/${file}`, import.meta.url), 'utf8')
const publicFile = (path: string) => new URL(`../public${path}`, import.meta.url)

describe('Where it works: the hosts', () => {
  it('are exactly Rhinoceros, Grasshopper, Revit and In the browser, in that order', () => {
    expect(hosts.map((h) => h.name)).toEqual(['Rhinoceros', 'Grasshopper', 'Revit', 'In the browser'])
    expect(hosts.map((h) => h.id)).toEqual(['rhino', 'grasshopper', 'revit', 'browser'])
  })

  it('stand for boxes of the System diagram, each box once', () => {
    const all = hosts.flatMap((h) => h.nodes)
    expect(new Set(all).size).toBe(all.length)
    for (const id of all) expect(node(id), id).toBeDefined()
    expect(new Set(hosts.map((h) => h.id)).size).toBe(hosts.length)
  })

  it('are every tool of the diagram but those left off on purpose, each named as its box', () => {
    const tools = hosts.filter((h) => !h.home)
    // TouchDesigner is in the diagram and left off this row by the author: a documented exclusion, not a gap
    expect(Object.keys(LEFT_OFF)).toEqual(['touch'])
    for (const [id, why] of Object.entries(LEFT_OFF)) {
      expect(node(id)!.category, id).toBe('tool')
      expect(why.length, id).toBeGreaterThan(0)
      expect(tools.some((h) => h.nodes.includes(id)), id).toBe(false)
    }
    // every other tool is here (no SketchUp, no Archicad)
    expect(tools.map((h) => h.nodes[0]).sort()).toEqual(TOOL_NODES.filter((id) => !(id in LEFT_OFF)).sort())
    for (const h of tools) {
      expect(node(h.nodes[0])!.category).toBe('tool')
      expect(h.name).toBe(plain(node(h.nodes[0])!.text))
    }
    expect(TOOL_NODES).toEqual(['rhino', 'revit', 'touch', 'gh'])
  })

  it('end on the product’s own home: the STATIC loop’s web-based environment, with no third-party logo', () => {
    const home = hosts.filter((h) => h.home)
    expect(home).toHaveLength(1)
    expect(hosts.at(-1)).toBe(home[0])
    const env = node(home[0].nodes[0])!
    expect(env.category).toBe('environment')
    expect(plain(env.text)).toMatch(/web-based environment.*website/i)
    expect(home[0].name).toMatch(/browser/i)
    expect(home[0].logo).toBeUndefined()
  })

  it('name the product on its own card: the mark and "Figurant" as a lockup, "In the browser" under it (2026-12-07)', () => {
    const tsx = src('Hosts.tsx')
    expect(tsx).toMatch(/host__lockup/)
    expect(tsx).toMatch(/host__brand">\{NAME\}/)
    expect(src('hosts.css')).toMatch(/\.host__brand\s*\{[^}]*font-size:\s*var\(--hosts-word\)/)
  })

  it('run the loops their boxes run, and between them all three', () => {
    const at = (id: string) => hostLoops(hosts.find((h) => h.id === id)!)
    expect(at('rhino')).toEqual(['live'])
    // the LIVE loop's plugin environment, and the tool the INTERACTIVE loop streams into
    expect(at('grasshopper')).toEqual(['live', 'interactive'])
    expect(at('revit')).toEqual(['static'])
    expect(at('browser')).toEqual(['static'])
    for (const h of hosts) expect(hostLoops(h)).toEqual(LOOPS.filter((l) => h.nodes.some((id) => loopsOf(id).includes(l))))
    expect(new Set(hosts.flatMap(hostLoops))).toEqual(new Set(LOOPS))
  })

  it('carry no descriptions: a card is its logo and its name', () => {
    for (const h of hosts) expect(Object.keys(h).sort(), h.id).not.toContain('note')
    expect(src('Hosts.tsx')).not.toMatch(/host__note|\.note\b/)
    expect(src('hosts.css')).not.toMatch(/host__note/)
  })
})

describe('Where it works: the logos', () => {
  const tools = hosts.filter((h) => !h.home)

  it('each tool has its logo, a file of site/public/logos/', () => {
    expect(tools.map((h) => h.logo)).toEqual(['/logos/rhinoceros.png', '/logos/grasshopper.png', '/logos/revit.svg'])
    for (const h of tools) expect(h.logo, h.id).toMatch(/^\/logos\/[a-z]+\.(svg|png)$/)
  })

  it('a logo is asked for once its file is there, and only then (otherwise its name stands in)', () => {
    // drop a file in site/public/logos/ and set its `logoReady` (hostsCopy.ts); this keeps the two together
    for (const h of tools) expect(!!h.logoReady, `${h.id}: logoReady must say whether ${h.logo} is there`).toBe(existsSync(publicFile(h.logo!)))
  })

  it('falls back to the name, never a broken image', () => {
    const tsx = src('Hosts.tsx')
    expect(tsx).toMatch(/onError=/)
    expect(tsx).toMatch(/host__word/)
    expect(tsx).toMatch(/alt=\{host\.name\}/)
  })

  it('are drawn in greys through one token, ready for colour', () => {
    const css = src('hosts.css')
    expect(css).toMatch(/filter:\s*var\(--hosts-logo-filter\)/)
    expect(css).toMatch(/object-fit:\s*contain/)
    const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
    expect(tokens).toMatch(/--hosts-logo-filter:\s*grayscale\(1\)/)
  })
})

describe('Where it works: the page', () => {
  // where it stands is ORDER's alone (pages/order.ts; tests/order.test.ts moves it about). Until 2026-12-06 this held
  // it straight after The system and before Where it stands; since 2026-12-07 The system comes after it, at the page's
  // end, so its lead no longer names "each loop of the system" and stands on its own (held below).
  it('is on the page, on the paper, linked from the footer', () => {
    const s = ORDER.find((x) => x.key === 'hosts')!
    expect(s.marks).toEqual([{ id: 'hosts', label: 'Where it works' }])
    expect(s.footer).toBe('Where it works')
    expect(s.theme).toBe('paper')
  })

  it('is still: no lift, no dimming, nothing on a pointer (the author’s ask, 2026-12-07)', () => {
    const tsx = src('Hosts.tsx')
    const css = src('hosts.css')
    expect(tsx).not.toMatch(/onPointer|onMouse|onFocus|is-quiet|quiet|setActive/)
    expect(css).not.toMatch(/:hover|:focus|is-quiet|--hosts-quiet|--hosts-lift|@keyframes/)
  })
})

describe('Where it works: the words', () => {
  it('say what the page may say', () => {
    // the author's ask, 2026-12-08: the section says Coming soon, at its head and nowhere else; since 2026-12-09 as
    // its one line (the lead), no display title
    expect(HOSTS_COPY.lead).toBe('Coming soon to the tools you know.')
    expect(HOSTS_COPY).not.toHaveProperty('soft')
    expect(HOSTS_COPY).not.toHaveProperty('title')
    expect(src('Hosts.tsx')).not.toMatch(/HOSTS_COPY\.(soft|title)/)
    expect(src('Hosts.tsx')).toMatch(/id="hosts-title"/)
    const all = words.map((w) => (w === HOSTS_COPY.lead ? w.slice(HOSTS_SOON.length) : w)).join(' ')
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimat/i,
      /exact match/i,
      /centred/i,
      /in the project['’]s style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /\b(built|tested|proposed)\b/i,
      /coming soon|in development|soon\b|beta\b/i,
      /sketchup|archicad|touchdesigner/i,
      // no partnership or endorsement
      /official|certified|partner|endorse/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('keep the names short', () => {
    for (const h of hosts) expect(h.name.length, h.id).toBeLessThanOrEqual(16)
    expect(HOSTS_COPY.lead.length).toBeLessThanOrEqual(160)
  })

  // the line under the row ("Rhinoceros, Grasshopper and Revit are trademarks of their respective owners.") was taken
  // out on 2026-12-07, the author's ask: unnecessary text on the page
  it('carry no trademark line under the row', () => {
    expect(Object.keys(HOSTS_COPY)).not.toContain('trademarks')
    expect(words.join(' ')).not.toMatch(/trademark|respective owners/i)
    expect(src('Hosts.tsx')).not.toMatch(/hosts__marks|trademark/)
    expect(src('hosts.css')).not.toMatch(/\.hosts__marks/)
    expect(readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')).not.toContain('--hosts-marks')
  })

  it('stand on their own, wherever the section is: no word leaning on The system, which may come after', () => {
    expect(words.join(' ')).not.toMatch(/\bthe system\b|\bloops?\b/i)
  })
})
