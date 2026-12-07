/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NAME } from '../src/brand'
import { LOOPS, NODES, loopsOf, plain } from '../src/flow/graph'
import { ORDER } from '../src/pages/order'
import { HOSTS_COPY, TOOL_NODES, hostLoops } from '../src/sections/hostsCopy'

/** Where it works (sections/Hosts.tsx, hostsCopy.ts): its hosts are the System diagram's, read from flow/graph.ts so
 *  they cannot drift from it; it is on the page (its place is the page's order's); and its words say only what the page may
 *  say, each card's line kept short. */

const hosts = HOSTS_COPY.hosts
const node = (id: string) => NODES.find((n) => n.id === id)
const words = [HOSTS_COPY.title, HOSTS_COPY.soft, HOSTS_COPY.lead, ...hosts.flatMap((h) => [h.name, h.note])]

describe('Where it works: the hosts', () => {
  it('stand for boxes of the System diagram, each box once', () => {
    const all = hosts.flatMap((h) => h.nodes)
    expect(new Set(all).size).toBe(all.length)
    for (const id of all) expect(node(id), id).toBeDefined()
    expect(new Set(hosts.map((h) => h.id)).size).toBe(hosts.length)
  })

  it('are every tool of the diagram and no other, each named as its box', () => {
    const tools = hosts.filter((h) => !h.home)
    // each tool card's first box is a tool, and the four tools are all here (no SketchUp, no Archicad)
    expect(tools.map((h) => h.nodes[0]).sort()).toEqual([...TOOL_NODES].sort())
    for (const h of tools) {
      expect(node(h.nodes[0])!.category).toBe('tool')
      expect(h.name).toBe(plain(node(h.nodes[0])!.text))
    }
    expect(TOOL_NODES).toEqual(['rhino', 'revit', 'touch', 'gh'])
  })

  it('end on the product’s own home: the STATIC loop’s web-based environment', () => {
    const home = hosts.filter((h) => h.home)
    expect(home).toHaveLength(1)
    expect(hosts.at(-1)).toBe(home[0])
    const env = node(home[0].nodes[0])!
    expect(env.category).toBe('environment')
    expect(plain(env.text)).toMatch(/web-based environment.*website/i)
    expect(home[0].note).toContain(NAME)
    expect(home[0].note).toMatch(/browser|tab/i)
  })

  it('run the loops their boxes run, and between them all three', () => {
    const at = (id: string) => hostLoops(hosts.find((h) => h.id === id)!)
    expect(at('rhino')).toEqual(['live'])
    // the LIVE loop's plugin environment, and the tool the INTERACTIVE loop streams into
    expect(at('grasshopper')).toEqual(['live', 'interactive'])
    expect(at('revit')).toEqual(['static'])
    expect(at('touchdesigner')).toEqual(['interactive'])
    expect(at('browser')).toEqual(['static'])
    for (const h of hosts) expect(hostLoops(h)).toEqual(LOOPS.filter((l) => h.nodes.some((id) => loopsOf(id).includes(l))))
    expect(new Set(hosts.flatMap(hostLoops))).toEqual(new Set(LOOPS))
  })

  it('follow the diagram’s rows: LIVE, STATIC, INTERACTIVE, then the browser', () => {
    expect(hosts.map((h) => h.id)).toEqual(['rhino', 'grasshopper', 'revit', 'touchdesigner', 'browser'])
  })
})

describe('Where it works: the page', () => {
  // where it stands is ORDER's alone (pages/order.ts; tests/order.test.ts moves it about). Until 2026-12-06 this held
  // it straight after The system and before Where it stands; it reads best after The system (its lead names "each loop
  // of the system"), which is the author's call when the page is reordered (README, Re-ordering the page).
  it('is on the page, on the paper, linked from the footer', () => {
    const s = ORDER.find((x) => x.key === 'hosts')!
    expect(s.marks).toEqual([{ id: 'hosts', label: 'Where it works' }])
    expect(s.footer).toBe('Where it works')
    expect(s.theme).toBe('paper')
  })

  it('draws its glyphs itself: no image, no logo file', () => {
    const src = readFileSync(new URL('../src/sections/Hosts.tsx', import.meta.url), 'utf8')
    expect(src).not.toMatch(/<img\b|<image\b|\.(svg|png|jpe?g|webp|avif)['"]/i)
  })
})

describe('Where it works: the words', () => {
  it('say what the page may say', () => {
    const all = words.join(' ')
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
      /sketchup|archicad/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('keep each card to one short line', () => {
    for (const h of hosts) {
      expect(h.name.length, h.id).toBeLessThanOrEqual(16)
      expect(h.note.length, h.id).toBeLessThanOrEqual(90)
      expect(h.note.endsWith('.'), h.id).toBe(true)
    }
    expect(HOSTS_COPY.lead.length).toBeLessThanOrEqual(160)
  })
})
