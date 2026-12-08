import type { PluginId } from '../story/loops'

/** The Plugins section's words (sections/Plugins.tsx), in one place so tests can hold the cards to their count: the
 *  six capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names) in the order the cards show them, each
 *  with the one line under its name (and read out for its window). Compose, the sixth (decided 2026-12-05), sets
 *  figures into a photo, a render or a sketch. The order is the author's (2026-12-05): Populate, Compose, Animate,
 *  Render, Perceive, Pose. Since 2026-12-07 they are tiled cards (after motif.io's "It's time for AI to do the heavy
 *  lifting."), each card's size its `tile`, and the Render card carries what was the Render section. */

/** A card's size in the grid (sections/plugins.css): `small` one column, `wide` two, `large` the whole row. Three
 *  columns on a wide screen, two on a tablet, one on a phone. */
export type Tile = 'small' | 'wide' | 'large'

/** One thing a plugin runs on, as the card's back shows it: its name, set in mono capitals by the stylesheet (so
 *  written here as it is spelt, as stackCopy.ts writes its tech), and a few words on what it does there. */
export interface Tech {
  tech: string
  gloss: string
}

/** A card's back (decided 2026-12-07: a card turns over to what powers it, so Under the hood, stackCopy.ts, can go):
 *  one plain line on how the plugin works, not the front's line again, and two to four things it runs on. */
export interface Back {
  how: string
  tech: Tech[]
}

export interface Plugin {
  id: PluginId
  name: string
  line: string
  tile: Tile
  back: Back
}

export const PLUGINS: Plugin[] = [
  {
    id: 'populate',
    name: 'Populate',
    line: 'Figures for your project, from a brief in plain words.',
    tile: 'small',
    // Under the hood's Read folded in first (backend ingest/ifc.py, IfcOpenShell; ADR 0001), then its Populate:
    // field/layers/path_activity.py (fast marching), exterior_visibility.py (EN 17037), seeds/populate.py
    back: {
      how: 'It reads the plan, scores every spot on the floor, and places bodies only where they fit.',
      tech: [
        { tech: 'IFC from Revit', gloss: 'walls, doors and rooms, by IfcOpenShell' },
        { tech: 'Fast marching', gloss: 'the routes walked between rooms' },
        { tech: 'EN 17037 view angles', gloss: 'how much outside each spot sees' },
        { tech: 'Weighted sampling', gloss: 'more figures where the floor scores higher' },
      ],
    },
  },
  {
    id: 'compose',
    name: 'Compose',
    line: 'Figures in any picture, behind what stands in front of them.',
    tile: 'small',
    // site/src/compose/picture.ts (a pinhole camera, its horizon the picture's), masks.ts (near, middle and far)
    back: {
      how: 'It reads the horizon off the picture, sizes each figure to where it stands, and sets it behind what is nearer.',
      tech: [
        { tech: 'Pinhole camera from the horizon', gloss: 'each figure sized to its spot' },
        { tech: 'Near, middle, far', gloss: 'three depths, each in front of the next' },
      ],
    },
  },
  {
    id: 'animate',
    name: 'Animate',
    line: 'A day in the space, played out.',
    tile: 'small',
    // sense/walk.py (ADR 0151, 0152); brief §3b and §5 spike 2 (placements as keyframes); site/src/three/gait.ts
    back: {
      how: 'Figures walk the shortest routes their bodies fit through, hour by hour, each foot planted where it lands.',
      tech: [
        { tech: 'Shortest routes', gloss: 'only where a body fits' },
        { tech: 'Keyframes to motion', gloss: 'where figures stand, joined into movement' },
        { tech: 'Planted feet', gloss: 'no foot slides' },
      ],
    },
  },
  {
    id: 'render',
    name: 'Render',
    line: 'Each figure drawn as a real person, dressed as you describe.',
    tile: 'large',
    // backend render/providers.py (GEMINI_MODEL, behind a provider adapter), render/chroma.py; ADR 0140, 0143, 0144
    back: {
      how: 'Each posed figure goes to the image model as two pictures and a few words, and comes back a person, cut out clean.',
      tech: [
        { tech: 'Gemini 3.1 Flash Image', gloss: 'the image model' },
        { tech: 'Chroma key', gloss: 'the green ground keyed out' },
        { tech: 'Provider adapter', gloss: 'another model, one setting away' },
      ],
    },
  },
  {
    id: 'perceive',
    name: 'Perceive',
    line: 'What each figure sees, measured. Ask a question, get a number, try a revision.',
    tile: 'wide',
    // field/vision.py (on Shapely; ADR 0089), sense/measures/ (four measures, fixed templates; ADR 0087)
    back: {
      how: 'From each figure’s eyes it draws the view across the plan, measures it four ways and puts each in a number.',
      tech: [
        { tech: 'Plan visibility on Shapely', gloss: 'the view from every figure’s eyes' },
        { tech: 'Four measures', gloss: 'view depth, view out, floor seen, enclosure' },
        { tech: 'Fixed phrases', gloss: 'every remark states its number' },
      ],
    },
  },
  {
    id: 'pose',
    name: 'Pose',
    line: 'Posed by what is around them, or by hand.',
    tile: 'small',
    // site/src/three/rig.ts (the site's own jointed figure on three.js; v1's workbench used mannequin.js, ADR 0054),
    // site/src/pose/moves.ts (two-bone IK), web/src/brief.ts (fixed word rules, no model; ADR 0117)
    back: {
      how: 'A jointed figure whose feet find the floor: a word in your brief sets its pose, and every joint turns by hand.',
      tech: [
        { tech: 'A jointed figure on three.js', gloss: 'every joint posable' },
        { tech: 'Two-bone IK', gloss: 'the legs reach where the feet stand' },
        { tech: 'Word rules', gloss: 'an activity word in the brief picks the pose' },
      ],
    },
  },
]

/** What every plugin runs on (Under the hood's Run row, which belongs to no one card): one quiet line under the grid.
 *  pyproject.toml (FastAPI), web/package.json and site/package.json (React, TypeScript, three.js, Vite). */
export const PLUGINS_RUN = {
  line: 'One plan model behind every plugin, served to the browser.',
  tech: ['Python + FastAPI', 'React + TypeScript', 'three.js', 'Vite'],
}

/** ms: a card's turn, as plugins.css times it (`--plugins-flip-time`); its live window rests once the back is up */
export const FLIP_MS = 700

/** a count spelt out, as the headline says it */
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

/** the section's headline: its first clause in ink, the rest soft */
export const PLUGINS_TITLE = {
  head: `One figure. ${WORDS[PLUGINS.length] ?? PLUGINS.length} plugins.`,
  soft: 'Take only what you need.',
}

/** The cards that show a poster under their window until the scene is built and drawn over it: the still the scene
 *  holds when the reader asks for less motion, taken from the page (scripts/export_plugin_posters.mjs,
 *  public/posters/plugins/<id>.webp). Compose has none: its window shows its photo from the start. */
export const POSTERS: readonly PluginId[] = ['populate', 'animate', 'render', 'perceive', 'pose']

/** The Render card's second headline, over what reaches the image model (sections/RenderPrompt.tsx `RenderSent`): the
 *  Render section's own headline until it was folded into the card (2026-12-07). Its point stays: only the posed
 *  figure's two pictures and a few words reach the image model, never the drawing. */
export const RENDER_SENT = {
  head: 'Two pictures and a few words.',
  soft: 'Nothing else reaches the image model.',
}
