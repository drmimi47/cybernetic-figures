import type { PluginId } from '../story/loops'

/** The Plugins section's words (sections/Plugins.tsx), in one place so tests can hold the row to its count: the six
 *  capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names) in the order the row shows them, each with
 *  the one line a screen reader reads out for its window. Compose, the sixth (decided 2026-12-05), sets figures into a
 *  photo, a render or a sketch. The order is the author's (2026-12-05): Populate, Compose, Animate, Render, Perceive,
 *  Pose. */

export interface Plugin {
  id: PluginId
  name: string
  line: string
}

export const PLUGINS: Plugin[] = [
  { id: 'populate', name: 'Populate', line: 'Figures for your project, from a brief in plain words.' },
  { id: 'compose', name: 'Compose', line: 'Figures in any picture, behind what stands in front of them.' },
  { id: 'animate', name: 'Animate', line: 'A day in the space, played out.' },
  { id: 'render', name: 'Render', line: 'Each figure drawn as a real person, dressed as you describe.' },
  { id: 'perceive', name: 'Perceive', line: 'What each figure sees, measured. Ask a question, get a number, try a revision.' },
  { id: 'pose', name: 'Pose', line: 'Posed by what is around them, or by hand.' },
]

/** a count spelt out, as the headline says it */
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

/** the section's headline: its first clause in ink, the rest soft */
export const PLUGINS_TITLE = {
  head: `One figure. ${WORDS[PLUGINS.length] ?? PLUGINS.length} plugins.`,
  soft: 'Take only what you need.',
}
