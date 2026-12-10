import { LOOPS, NODES, loopsOf, type Loop } from '../flow/graph'

/** Where it works (sections/Hosts.tsx): the tools Figurant runs inside, and its own app in the browser. In one place
 *  so tests/hosts.test.ts can hold them to the System diagram (flow/graph.ts) and to what the page may say.
 *
 *  Nothing here is new: every host is a box of the author's System diagram. The tools are its white boxes (category
 *  `tool`) but one, TouchDesigner, which the author left off this row on 2026-12-07 (`LEFT_OFF`); the app in the
 *  browser is its STATIC loop's Web-based environment (_website_). Each host names the boxes it stands for (`nodes`),
 *  and the loops it runs come from those boxes' lines (`hostLoops`), so the row cannot drift from the diagram.
 *
 *  Each tool shows its real product logo (the author's decision, 2026-12-07; until then an original line drawing of
 *  its role, never the logo), a file the author supplies in site/public/logos/. Until a tool's file is there and its
 *  `logoReady` is set, its card sets the tool's name in the page's type at the logo's size instead, so nothing is
 *  requested and nothing shows broken (site/README.md, Where it works). The app in the browser has no third-party
 *  logo: it shows the product's own mark (components/Mark.tsx). */

export interface Host {
  /** the card's id */
  id: string
  /** the System diagram's boxes it stands for: a tool's own box first (its name is that box's words) */
  nodes: string[]
  name: string
  /** a tool's logo file, served from site/public/logos/ */
  logo?: string
  /** true once the logo file is in site/public/logos/ (tests/hosts.test.ts holds the two together) */
  logoReady?: boolean
  /** the logo file is a wordmark that already reads the name: the name under it is left off */
  wordmark?: true
  /** the logo file is light (white on clear) and would vanish on the paper: drawn as a dark silhouette */
  light?: true
  /** the product's own home: set apart, not shouted */
  home?: true
}

export const HOSTS_COPY = {
  // the author's words, 2026-12-08 (until then "Inside the tools you use." and, grey, "And on its own."): the one place
  // the page says "coming soon" (tests/hosts.test.ts)
  // since 2026-12-09, saved with the text editor: no display title, the one line as the lead (until then the title "Coming soon to the tools you
  // use." over "In the model while you draw, on the finished set, in a room with people in it: the figures meet you
  // where the work is.")
  lead: 'Coming soon to the tools you know.',
  hosts: [
    // LIVE: Rhinoceros, its working plan or section, back by Dynamic viewport feedback
    // logo: McNeel's own, rhino3d.com/images/rhino-logo.png (a white rhino, so drawn as a silhouette)
    { id: 'rhino', nodes: ['rhino'], name: 'Rhinoceros', logo: '/logos/rhinoceros.png', logoReady: true, light: true },
    // LIVE: the Grasshopper environment (plugin); INTERACTIVE: OSC / UDP streaming into Grasshopper, to the solver
    // logo: the author's file (grasshopper1-1200x1200.jpg), cropped to the insect, its white made clear
    { id: 'grasshopper', nodes: ['gh', 'ghEnv'], name: 'Grasshopper', logo: '/logos/grasshopper.png', logoReady: true },
    // STATIC: Revit, its completed plan and section drawings, into the Web-based environment (website)
    // logo: Wikimedia Commons, "Autodesk Revit Logo.svg" (the R mark and the words Autodesk Revit)
    { id: 'revit', nodes: ['revit'], name: 'Revit', logo: '/logos/revit.svg', logoReady: true, wordmark: true },
    // STATIC: the Web-based environment (website), the product's own
    { id: 'browser', nodes: ['webEnv'], name: 'In the browser', home: true },
  ] satisfies Host[] as Host[],
}

/** The diagram's tools deliberately not on this row, and why: every other tool of the diagram is a host. */
export const LEFT_OFF: Record<string, string> = {
  touch: 'TouchDesigner: the room, left off Where it works by the author (2026-12-07); still in the System diagram',
}

/** The loops a host runs, in the diagram's order: those of every line touching the boxes it stands for. */
export function hostLoops(h: Host): Loop[] {
  const set = new Set(h.nodes.flatMap((id) => loopsOf(id)))
  return LOOPS.filter((l) => set.has(l))
}

/** The tools of the System diagram (its white boxes), in its order: every one is a host but those `LEFT_OFF`. */
export const TOOL_NODES: string[] = NODES.filter((n) => n.category === 'tool').map((n) => n.id)
