import { REEL_COPY } from '../library/copy'
import type { PageKey } from '../pages/order'
import type { PluginId } from '../story/loops'
import { LOOKS, lookSrc, type Look } from './renderStyles'

/** The Plugins section's words (sections/Plugins.tsx), in one place so tests can hold the cards to their count: the
 *  six capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names) in the order the cards show them, each
 *  with what its card opens to. Compose, the sixth (decided 2026-12-05), sets figures into a photo, a render or a
 *  sketch. Since 2026-12-07 they are tiled cards (after motif.io's "It's time for AI to do the heavy lifting."); since
 *  the night of 2026-12-07 in three sizes after stripe.com's bento, Perceive the one large card (the author's ask:
 *  "perceive is the largest and the rest are more balanced"), and each card opens, as Stripe's do, into a larger view
 *  with more on it (until then it turned over to a back). The order is Perceive first, Compose beside it, an upright
 *  card (the author's ask that night: "ensure that the compose plugin is more vertical dimensions so that the video
 *  being shown is nice and large to see in detail"), then Populate, Pose, Animate and Render (the author's order of
 *  2026-12-05 was Populate, Compose, Animate, Render, Perceive, Pose; re-ordered with the sizes so the grid has no
 *  holes). */

/** A card's size in the grid (sections/plugins.css), on a wide screen's six columns: `large` four of them (Perceive
 *  only), `medium` three, `small` two and upright (Compose only), the two in a taller first row. Two columns on a tablet, one on a phone (plugins.css
 *  says which card takes which shape there). */
export type Tile = 'small' | 'medium' | 'large'

/** columns of the wide screen's six each size spans (plugins.css `.plugin-card--<tile>`) */
export const TILE_SPAN: Record<Tile, number> = { small: 2, medium: 3, large: 4 }

/** One thing a plugin runs on, as its open view shows it: its name, set in mono capitals by the stylesheet (so written
 *  here as it is spelt, as stackCopy.ts writes its tech), and a few words on what it does there. */
export interface Tech {
  tech: string
  gloss: string
}

/** One more thing the open view says about a plugin: a small mono label and one sentence, each taken from words the
 *  page already says elsewhere (its source beside it), never new claims or numbers. */
export interface Detail {
  label: string
  text: string
}

/** The open view's second button (after stripe.com's "See pricing details", 2026-12-08): to the plugin's own section on
 *  the page, the view closing first. Only a plugin with a section of its own has one (Compose and Render have none). */
export interface Goto {
  /** the section, by its key in pages/order.ts (its anchor is `anchorOf(to)`, its arrow `arrowTo('plugins', to)`) */
  to: PageKey
  /** the button's words: what the reader does there */
  label: string
}

/** What a card opens to (decided the night of 2026-12-07, after stripe.com; until then the card's back, which since
 *  that afternoon let Under the hood, stackCopy.ts, go; laid out as Stripe's dialog since 2026-12-08): the plugin's one
 *  line, its title; one plain line on how it works, under it, not that line again; the way to its own section; two or
 *  three details from the page's own words; and two to four things it runs on. */
export interface More {
  /** what the plugin does, in one line: the open view's title (and, for a screen reader, the card's window's name with
   *  the plugin's) */
  line: string
  /** how it works; none on Render, whose open view carries what reaches the image model under its own headline
   *  (`RENDER_SENT`), which says it: its how-line was "Each posed figure goes to the image model as two pictures and a
   *  few words, and comes back a person, cut out clean." until the evening of 2026-12-07 */
  how?: string
  /** its own section on the page, if it has one */
  goto?: Goto
  details: Detail[]
  tech: Tech[]
}

export interface Plugin {
  id: PluginId
  name: string
  tile: Tile
  more: More
}

const pct = (n: number) => `${n}%`
const { sight, revise } = REEL_COPY

export const PLUGINS: Plugin[] = [
  {
    id: 'perceive',
    name: 'Perceive',
    tile: 'large',
    // field/vision.py (on Shapely; ADR 0089), sense/measures/ (four measures, fixed templates; ADR 0087)
    more: {
      // the manifesto's words ("It does not guess what someone would do. It measures what someone could see."), the
      // author's line since 2026-12-08 (until then "What each figure sees, measured. Ask a question, get a number, try a
      // revision.")
      line: 'It measures what someone could see.',
      how: 'From each figure’s eyes it draws the view across the plan, measures it four ways and puts each in a number.',
      // no button since 2026-12-09 (the author's ask: its "See it in the Library" led to the library's reel of the
      // nurse's two scenes, library/copy.ts REEL_COPY.sight, .revise)
      details: [
        // library/copy.ts REEL_COPY.sight and .revise (public/data/clinic.json example.routes_seen: desk 0.0,
        // counter 0.446), as the reel's clinic scenes say them
        { label: sight.who, text: `${pct(sight.pct)} ${sight.cap}` },
        { label: revise.who, text: `${pct(revise.pct)} ${revise.cap.replace(/\.$/, '')}, the wall opened.` },
        // faqCopy.ts's "How do you know it’s right?" (in the FAQ until 2026-12-08)
        { label: 'Every number', text: 'Every reading a figure gives states its number.' },
      ],
      tech: [
        { tech: 'Plan visibility on Shapely', gloss: 'the view from every figure’s eyes' },
        { tech: 'Four measures', gloss: 'view depth, view out, floor seen, enclosure' },
        { tech: 'Fixed phrases', gloss: 'every remark states its number' },
      ],
    },
  },
  {
    id: 'compose',
    name: 'Compose',
    tile: 'small',
    // site/src/compose/picture.ts (a pinhole camera, its horizon the picture's), masks.ts (near, middle and far)
    more: {
      line: 'Figures in any picture, behind what stands in front of them.',
      how: 'It reads the horizon off the picture, sizes each figure to where it stands, and sets it behind what is nearer.',
      details: [
        // faqCopy.ts, "What drawings does it read?"
        { label: 'Just a picture', text: 'Where there is only a picture, Compose takes that instead.' },
        // faqCopy.ts's "Does it work on a photo, a render or a sketch?" (in the FAQ until 2026-12-08)
        { label: 'By hand too', text: 'It reads the picture’s floor, its horizon and its depth, and any of it can be repainted by hand.' },
        { label: 'As on a plan', text: 'Figures are placed, posed and drawn as on a plan, each sized to where it stands.' },
      ],
      tech: [
        { tech: 'Pinhole camera from the horizon', gloss: 'each figure sized to its spot' },
        { tech: 'Near, middle, far', gloss: 'three depths, each in front of the next' },
      ],
    },
  },
  {
    id: 'populate',
    name: 'Populate',
    tile: 'medium',
    // Under the hood's Read folded in first (backend ingest/ifc.py, IfcOpenShell; ADR 0001), then its Populate:
    // field/layers/path_activity.py (fast marching), exterior_visibility.py (EN 17037), seeds/populate.py
    more: {
      line: 'Figures for your project, from a brief in plain words.',
      how: 'It reads the plan, scores every spot on the floor, and places bodies only where they fit.',
      // no button since 2026-12-09 (the author's ask: remove "See how it works"; it led to How it works, howCopy.ts)
      details: [
        // faqCopy.ts, "What drawings does it read?"
        { label: 'No setup', text: 'A Revit plan exported as IFC gives up its rooms, doors, windows and way in.' },
        // faqCopy.ts, "How does it decide where people go?"
        { label: 'Explained', text: 'Every layer can be shown on its own, so you can see why a figure stands where it does.' },
        // faqCopy.ts's "How do you know it’s right?" (in the FAQ until 2026-12-08)
        { label: 'At scale', text: 'It has populated a clinic of more than 150 rooms and 50 real apartment plans.' },
      ],
      tech: [
        { tech: 'IFC from Revit', gloss: 'walls, doors and rooms, by IfcOpenShell' },
        { tech: 'Fast marching', gloss: 'the routes walked between rooms' },
        { tech: 'EN 17037 view angles', gloss: 'how much outside each spot sees' },
        { tech: 'Weighted sampling', gloss: 'more figures where the floor scores higher' },
      ],
    },
  },
  {
    id: 'pose',
    name: 'Pose',
    tile: 'medium',
    // site/src/three/rig.ts (the site's own jointed figure on three.js; v1's workbench used mannequin.js, ADR 0054),
    // site/src/pose/moves.ts (two-bone IK), web/src/brief.ts (fixed word rules, no model; ADR 0117)
    more: {
      line: 'Posed by what is around them, or by hand.',
      how: 'A jointed figure whose feet find the floor: a word in your brief sets its pose, and every joint turns by hand.',
      // no button since 2026-12-09 (the author's ask: its "Pick one up" led to Posable, posableCopy.ts)
      details: [
        // Posable's words until 2026-12-08 (posableCopy.ts; its "Every figure is its own jointed body" says the same now)
        { label: 'Not a cut-out', text: 'Every figure placed in your drawing is a jointed body, not a flat cut-out.' },
        { label: 'Stays editable', text: 'It can be posed again whenever the design moves on.' },
        // faqCopy.ts's "Can I override it?" (in the FAQ until 2026-12-08)
        { label: 'Yours to change', text: 'Any figure can be moved, retyped, posed by hand or deleted.' },
      ],
      tech: [
        { tech: 'A jointed figure on three.js', gloss: 'every joint posable' },
        { tech: 'Two-bone IK', gloss: 'the legs reach where the feet stand' },
        { tech: 'Word rules', gloss: 'an activity word in the brief picks the pose' },
      ],
    },
  },
  {
    id: 'animate',
    name: 'Animate',
    tile: 'medium',
    // sense/walk.py (ADR 0151, 0152); brief §3b and §5 spike 2 (placements as keyframes); site/src/three/gait.ts
    more: {
      line: 'A day in the space, played out.',
      how: 'Figures walk the shortest routes their bodies fit through, hour by hour, each foot planted where it lands.',
      // no button since 2026-12-09 (the author's ask: its "Send one somewhere" led to the walk-through, walkCopy.ts)
      details: [
        // story/loops.ts (Animate's loop) and PluginsStage.tsx (its clock): what the window plays
        { label: 'In the window', text: 'The clinic’s afternoon in Central Waiting, from 13:30 to 16:30, on the clock in its corner.' },
        // walkCopy.ts, the walk-through's lead
        { label: 'Where it fits', text: 'Its steps are laid out on the floor, and it walks them where its body fits.' },
      ],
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
    tile: 'medium',
    // backend render/providers.py (GEMINI_MODEL, behind a provider adapter), render/chroma.py; ADR 0140, 0143, 0144
    more: {
      line: 'Each figure drawn as a real person, dressed as you describe.',
      details: [
        // renderStyles.ts LOOKS, as How it works' fourth step, Present, says them (howCopy.ts)
        { label: 'Styles', text: `${LOOKS.map((l) => l.name).join(', ')}: the same figures, to suit the drawing.` },
        // faqCopy.ts's "What happens to my drawings?" (in the FAQ until 2026-12-08)
        { label: 'Your drawing stays', text: 'Only the posed figure and one style line are sent out, never the drawing.' },
        // the author's line, 2026-12-08, as Posable (posableCopy.ts) and the FAQ (then "Is it deterministic?") say it: each
        // render is cached per figure (backend render/, by its pose, type, style and note)
        { label: 'One at a time', text: 'Each figure is drawn on its own, so changing one never touches the others.' },
      ],
      tech: [
        { tech: 'Gemini 3.1 Flash Image', gloss: 'the image model' },
        { tech: 'Chroma key', gloss: 'the green ground keyed out' },
        { tech: 'Provider adapter', gloss: 'another model, one setting away' },
      ],
    },
  },
]

/* (What every plugin runs on, Under the hood's Run row, was one quiet line under the grid, `PLUGINS_RUN`, until the
   author took it out on 2026-12-07 as unnecessary text: "One plan model behind every plugin, served to the browser.
   Python + FastAPI · React + TypeScript · three.js · Vite".) */

/** A card opening (Plugins.tsx `Sheet`), as stripe.com's bento opens (measured 2026-12-08 at 1440 and 390 px; until
 *  then it grew out of its card, 420 ms, and shrank back, 320 ms). The card stays where it is; the view is mounted over
 *  a pale wash: the wash and the view fade in together (`WASH_MS`, `WASH_EASE`) while the view rises `OPEN_RISE` px
 *  into place (`OPEN_MS` on `OPEN_EASE`), and its pictures follow, each fading up `REVEAL_RISE` px (`REVEAL_MS` on
 *  `REVEAL_EASE`), `REVEAL_STAGGER` ms after the one before. Closing, the wash and the view fade out as the view drops
 *  `CLOSE_DROP` px (`CLOSE_MS` on `CLOSE_EASE`). Asking for less motion, a fade of `OPEN_FADE_MS` each way instead. */
export const OPEN_MS = 800
export const OPEN_RISE = 200
export const OPEN_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
export const WASH_MS = 250
export const WASH_EASE = 'ease'
export const REVEAL_MS = 750
export const REVEAL_RISE = 30
export const REVEAL_STAGGER = 100
export const REVEAL_EASE = 'cubic-bezier(0.2, 0, 0, 1)'
export const CLOSE_MS = 300
export const CLOSE_DROP = 100
export const CLOSE_EASE = 'ease'
export const OPEN_FADE_MS = 160
/** ms after a close should have ended by which the view goes regardless (should its fade be cancelled under it) */
export const CLOSE_GRACE_MS = 200

/** The still beside the live window in a card's open view (Stripe's second picture; 2026-12-08), each a real output
 *  of the page or of v1, never a second WebGL scene: a picture (cropped by `focus`, an object-position, with a small
 *  caption over it), v1's layer maps toned to the paper, each under its layer's name, or one figure in each of the
 *  four styles. Compose and Perceive have none: Compose's one upright picture takes the whole row, and Perceive's
 *  window, its feed inside it, the content's full width (plugins.css). */
export type Still =
  | { kind: 'picture'; src: string; alt: string; focus?: string; caption?: string }
  | { kind: 'layers'; maps: { src: string; name: string }[] }
  | { kind: 'styles'; looks: { look: Look; name: string; src: string }[] }

/** the figure the Render card's styles strip shows (public/renders/<key>.png and styles/<key>.<look>.png: v1's renders) */
export const STYLES_FIGURE = '7fc6bfc7decff707989fd3ac'

export const STILLS: Partial<Record<PluginId, Still>> = {
  // (Perceive has none since 2026-12-08, the author's ask: its live window takes the row, the content's full width,
  // its feed inside it; until then the library's reel at the revised clinic, /posters/reel/revise.webp, beside it)
  // v1's two layers on the clinic and the field they make (public/data/, as the story's stage draws them)
  populate: {
    kind: 'layers',
    maps: [
      { src: '/data/path_activity.png', name: 'Path Activity' },
      { src: '/data/exterior_visibility.png', name: 'Exterior Visibility' },
      { src: '/data/field.png', name: 'Field' },
    ],
  },
  // Posable's window, waving (site/README.md, Plugins: the open view's stills)
  pose: { kind: 'picture', src: '/posters/plugins/pose-still.webp', alt: 'The porcelain mannequin from Posable, waving.' },
  // the walk-through's window, a figure walking the steps laid out ahead of it
  animate: {
    kind: 'picture',
    src: '/posters/plugins/animate-still.webp',
    alt: 'A figure from the walk-through, walking the steps laid out on the floor.',
  },
  render: {
    kind: 'styles',
    looks: LOOKS.map((l) => ({ look: l.id, name: l.name, src: lookSrc(STYLES_FIGURE, l.id) })),
  },
}

/** the section's headline, in ink (its grey "Take only what you need." went on 2026-12-08, the author's ask) */
export const PLUGINS_TITLE = {
  // the author's since 2026-12-09, saved with the text editor (until then `One figure. Six plugins.`, its number counted)
  head: 'Expect more from your entourage.',
}

/** The cards that show a poster under their window until the scene is built and drawn over it: the still the scene
 *  holds when the reader asks for less motion, taken from the page (scripts/export_plugin_posters.mjs,
 *  public/posters/plugins/<id>.webp). Compose has none: its window shows its photo from the start. */
export const POSTERS: readonly PluginId[] = ['populate', 'animate', 'render', 'perceive', 'pose']

/** The Render card's second headline, over what reaches the image model (sections/RenderPrompt.tsx `RenderSent`) in
 *  its open view (on its back from the evening of 2026-12-07, on its front before): the Render section's own headline
 *  until it was folded into the card (2026-12-07), and the how-line too. Its point stays: only the posed figure's two
 *  pictures and a few words reach the image model, never the drawing. */
export const RENDER_SENT = {
  head: 'Two pictures and a few words.',
  soft: 'Nothing else reaches the image model.',
}
