import { NAME } from '../brand'
import { LOOPS, NODES, loopsOf, type Loop } from '../flow/graph'

/** Where it works (sections/Hosts.tsx): the tools Figurant runs inside, and its own app in the browser. In one place
 *  so tests/hosts.test.ts can hold them to the System diagram (flow/graph.ts) and to what the page may say.
 *
 *  Nothing here is new: every host is a box of the author's System diagram. The four tools are its four white boxes
 *  (category `tool`: Rhinoceros, Revit, TouchDesigner, Grasshopper), and the app in the browser is its STATIC loop's
 *  Web-based environment (_website_). Each host names the boxes it stands for (`nodes`), and the loops it runs come
 *  from those boxes' lines (`hostLoops`), so the cards cannot drift from the diagram: Grasshopper is both the LIVE
 *  loop's plugin environment and the tool the INTERACTIVE loop streams into, so it carries both. Each note says, in
 *  one line, what the product does there, as its loop draws it. */

/** a host's small drawing (Hosts.tsx `Glyph`): an original line drawing of its role, never the tool's logo */
export type Glyph = 'curve' | 'graph' | 'sheet' | 'sensor' | 'browser'

export interface Host {
  /** the card's id */
  id: string
  /** the System diagram's boxes it stands for: a tool's own box first (its name is that box's words) */
  nodes: string[]
  name: string
  note: string
  glyph: Glyph
  /** the product's own home: set apart, not shouted */
  home?: true
}

export const HOSTS_COPY = {
  title: 'Inside the tools you use.',
  soft: 'And on its own.',
  lead: 'In the model while you draw, on the finished set, in a room with people in it: each loop of the system meets you in its own tool.',
  hosts: [
    {
      // LIVE: Rhinoceros, its working plan or section, back by Dynamic viewport feedback
      id: 'rhino',
      nodes: ['rhino'],
      name: 'Rhinoceros',
      note: 'Your drawing in progress, peopled in the viewport as it changes.',
      glyph: 'curve',
    },
    {
      // LIVE: the Grasshopper environment (plugin); INTERACTIVE: OSC / UDP streaming into Grasshopper, to the solver
      id: 'grasshopper',
      nodes: ['gh', 'ghEnv'],
      name: 'Grasshopper',
      note: 'A plugin on the canvas: the figures follow the geometry as you edit it.',
      glyph: 'graph',
    },
    {
      // STATIC: Revit, its completed plan and section drawings, into the Web-based environment (website)
      id: 'revit',
      nodes: ['revit'],
      name: 'Revit',
      note: 'A finished plan or section, brought out and populated in the browser.',
      glyph: 'sheet',
    },
    {
      // INTERACTIVE: the room, cameras and depth sensors, OSC / UDP streaming into TouchDesigner, and back to the
      // person by Spatial projection & Architectural feedback
      id: 'touchdesigner',
      nodes: ['touch'],
      name: 'TouchDesigner',
      note: 'People in the room, streamed in live, the space projected back.',
      glyph: 'sensor',
    },
    {
      // STATIC: the Web-based environment (website), the product's own
      id: 'browser',
      nodes: ['webEnv'],
      name: 'In the browser',
      note: `${NAME}’s own app. Open a tab, bring a drawing, nothing to install.`,
      glyph: 'browser',
      home: true,
    },
  ] satisfies Host[] as Host[],
}

/** The loops a host runs, in the diagram's order: those of every line touching the boxes it stands for. */
export function hostLoops(h: Host): Loop[] {
  const set = new Set(h.nodes.flatMap((id) => loopsOf(id)))
  return LOOPS.filter((l) => set.has(l))
}

/** A loop's name as its chevron starts: LIVE, STATIC, INTERACTIVE. */
export const loopName = (l: Loop): string => l.toUpperCase()

/** The tools of the System diagram (its white boxes), in its order: every one is a host. */
export const TOOL_NODES: string[] = NODES.filter((n) => n.category === 'tool').map((n) => n.id)
