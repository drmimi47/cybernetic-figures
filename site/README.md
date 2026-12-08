# Figurant: the v2 site

The v2 launch page for *Cybernetic Figures* (working name Figurant): a scroll-driven story of project-specific
entourage, then the sections that make the case, and a manifesto. The plan is `docs/v2/review-and-brief.md`.

Static Vite + React + TypeScript + three.js. No API: every plan, field, population, view and route it draws was
computed by v1 and exported once into `public/data/` (`scripts/export_clinic.py` for the story's clinic,
`scripts/export_perceptants.py` for the Plugins section's Perceive window, `scripts/export_household.py` for its Render
window, `scripts/export_walk.py` for the walk-through, `scripts/export_v1_data.py` for the rest); the renders in `public/renders/` come from v1's Render stage.

## Run

```
npm install
npm run dev        # http://127.0.0.1:5190 (SITE_PORT to change it)
npm test           # Vitest: the story script and cast, keypoints, gait, the Perceive, Compose and Render windows, the walk-through (tests/)
npm run build      # type-check, then build into dist/
```

Ports 5180 and 5181 are the workbenches, 5173 and 5174 another project.

## Presenting

```
npm run present    # type-check, build, then serve the build on http://localhost:5192 and open it
```

Present from the build, not the dev server: the dev server serves every module unbundled, runs React's development
checks and reloads the page when a file changes. Vite allows one `vite preview` per project at a time, so stop any
other first. Measured 2026-12-03 on the production build, a scripted run at presenting speed (the opening for 46 s,
the story and the library scrolled at 520 px/s, each Plugins tab for 5 s), before and after this pass, on a laptop
with an Intel Arc integrated GPU shared with other tabs. Read the before/after pairs, not the absolute frame rates:

| | before | after |
|---|---|---|
| longest stall | 4.5 s (4.5 to 5.2 s in four runs) | 0.7 s (0.7 to 0.8 s in three) |
| long tasks in the whole run | 17, 9.2 s | 15, 4.4 s (the library added) |
| Every body as Plugins comes near | 3.8 fps | 15.8 fps |
| the opening's clinic / loft, once the story is built | 22 / 28 fps | 29 / 35 fps |

The stall was the Render window filling the Swiss flat's wall cavities on the page (`wallInfill`, a second or more,
as its walls are not all square): it now runs in a worker (`render/infillWorker.ts`). The story's stage drew every
frame behind the opening (its wake zone reached 1.5 screens down, and it starts 1.49 below the top); it now draws only
while on screen, once when built to compile its shaders (17.8 to 21.2 fps on the opening, measured by blocking its
draws). The Render window's looks are packed by compositing instead of reading the images back (the same texture to
the bit), and the library is built a step a frame. The page's grey layer (`body::after`, a backdrop filter) costs
nothing measurable (22.0 vs 22.3 fps on the opening, 22.5 vs 21.1 on Animate, with it on and off in turn), so it
stays. The debug ruler is not in the build. The numbers before are with the classic body; after, with the human body
(`?body=classic` gives the same within noise: the longest stall 0.72 s).

A second pass the same day (same laptop and run, the human body) split the scene builds left as the long tasks: each
section made its WebGL context, its studio light (the room, prefiltered: PMREM) and its shaders in one go as it came
near, 0.2 to 0.7 s. Each is now built a step after a frame (`three/build.ts`): the builds wait for each other
(`queued`), the room's six shaders compile off the main thread before it is prefiltered (`prepareEnvironment`: 0.1 to
0.2 s down to about 10 ms), the scene's shaders compile a few parts a step, and its shapes are drawn once each into one
pixel, a few a step, so its shadows' shaders are made and its shapes sent before its first frame (`warm`). While
scrolling, frames over 150 ms went from 12 to 3, the longest from 691 to 182 ms (long tasks over 150 ms: 12, the
longest 698 ms, before; 2, of 204 and 163 ms, after). What is left is a WebGL context made in one step (0.1 to 0.15 s
each here) and the story's and Plugins' stage constructors (about 0.13 s); the story's is built as the scroll begins
when the opening has not yet played to its title.

A third pass (2026-12-05) made every section ready by the time a fast scroll reaches it. Scrolled from the top at
6000 px/s, the library was a black screen for 0.9 to 1.9 s after it came on screen (headless Chrome, the GPU free) and
3 to 9 s in a window sharing the GPU (18 fps): it began 1.5 screens ahead, 0.25 s of that scroll; it painted its atlas
only in the page's idle moments (0.5 s of work, which a busy page stretched to 1.5 to 5.7 s); and each of its nine
posters waited a frame of its own (1.6 s for 40 ms of work at 18 fps). Now (`library/warm.ts`) the atlas is painted in
idle moments from 2.5 s after the page is set up, the stage is built eight screens ahead (`LIBRARY_WARM_SCREENS`),
small build steps share a frame up to 30 ms of work (`pacer` in `three/build.ts`), and the words, the night and the
drawing play from the start, the crowd fading in over them once built, so a scroll faster than the build shows the
problem's line on the night, never a bare one. At the same scroll the library's canvas is in 25 to 160 ms after the
section comes on screen (dev server and build alike), and before it in the shared window. The other scenes are built
three screens ahead rather than one (`WARM_SCREENS` in `components/useNear.ts`, Posable, Plugins and its three
windows, the Render section's images): Posable's window filled 0.85 s after it came on screen, now 0.16 to 0.25 s;
Plugins' 0.77 s, now 0.17 to 0.36 s (to 0.8 s once in the build, sharing the GPU). The opening, the story (0.37 s
when the scroll starts at once), Every body and the closing were ready already. The cost: the atlas (22 MB of canvas)
is painted on every visit, and the library's WebGL context is made, a one-off 0.3 to 0.6 s hold, while the story is
still on screen rather than at its end.

## Pages

- `/`: the opening, its title on it, then Where it works, the question on a thin band of its own, the library
  (`src/library/`, Every body a part of its sequence), Plugins (the Render section folded into its Render card, Under
  the hood into the cards' backs), the showcase, How it works (`src/sections/HowItWorks.tsx`), the story (`src/story/`:
  Read, Populate and Place only), Posable, the walk-through, Values, Where it stands, The system, the FAQ and the
  closing question, last before the footer (`src/sections/`), in the order `src/pages/order.ts` sets (How it is built,
  Re-ordering the page). The ruler reads, as the page stands: Opening, Where it works, The question, Library, Plugins,
  Showcase, How it works, then the story's Read, Populate and Place, Posable, Walk-through, Values, Where it stands,
  The system, FAQ, The close, Footer; the footer links Where it works, Library, Plugins, Showcase, How it works,
  Posable, The system and FAQ. This order is the author's running order of the evening of 2026-12-07 ("Claude's
  suggestion 2": the showcase up after Plugins, Values down before Where it stands, Under the hood off the page). At
  4 pm that day it was the opening, the question, the library, Plugins, the showcase, Posable, How it works, Where it
  works, Values, the story, the walk-through, The system, Where it stands, Under the hood, the FAQ and the close; that
  morning the story followed the opening whole, then Every body,
  the library, Posable, How it works, Plugins, the walk-through, Render, the showcase, Where it works, Where it stands,
  Values and the close, with the FAQ, The system and Under the hood after it as an appendix (and before that How it
  works came between the title band and the story, The system before Where it works, and the FAQ before the close,
  which was last). The opening fills the head of the page edge to edge (`Opening.tsx`, its
  own stage) and plays like a looping video, scrolled away like any block, as Cascadeur's and Snaptrude's heads are.
  Three drawings take turns (`DRAWINGS` and `TIMING` in `script.ts`), 15 s each and 45 s round: the clinic's plan, a
  loft's section and a riverfront's master plan (the loft second since 2026-12-03; until then the riverfront was).
  Each plays 12.5 s from the empty drawing
  (`INTRO_S`; its brief typed at the same pace in all three), holds 2.5 s populated (`LOOP.hold`) and fades to the
  paper as it stands, in 0.5 s, as the next comes on; it is never rewound (`'out'` in `nextOpening`). As the page
  loads, the clinic's brief stands written in the box already, 0.6 s before its button is pressed (`OPENING_LOAD`,
  `LOAD_BEAT` in `script.ts`), the box fading in with the drawing over 0.5 s (`boxShown`), so no one waits on the
  typing and that first clinic is on screen 12.25 s, not 15; every brief after it is typed, the clinic's too when the
  loop comes back round to it (decided 2026-12-04; until then the page opened on the empty box). Decided
  2026-12-02: until then each rewound to its typing first, and the clinic played 10.5 s and held 7 s on the whole
  floor, the park 11 s and the loft 13 s. The clinic opens straight down on its central hall (Waiting / Activity
  Area) in the middle of the drawing, both of the hall's walls in the shot; its figures pop up in a wave out from the
  middle of the shot (a marigold mark under each, so they read from far above), while the camera pulls up to the whole
  floor, reaching it just before the hold. The pull is a zoom about one point in the hall that holds still on the
  screen, never sliding across (`openShot`, `OPEN_FROM` in `script.ts`), to the whole floor in the middle of the area
  above the brief's box (`Stage.dock`). v1's Populate stood most of its people in Central Waiting, east of the first
  shot's middle (13 people left of it, 24 right), so the opening's own stage moves five of Populate's standing figures
  from there into the hall, each to the free spot farthest from anyone, until the shot is even (18 and 19;
  `openingCast` in `cast.ts`, `OPEN_FIRST`). The story's stage keeps every placement where v1 put it. The opening's
  clinic holds only its walls and its people: no benches, exam tables, counters, sinks, stairs or railings, and those
  who sat, lay or leaned on them stand in their places (a reader holding what they read, staff at a counter with a
  chart; `upright` in `stage.ts`). In the story the furniture rises with the walls, drawn flat on the floor while the
  drawing is flat, so its Pose chapter and the revision's counter keep theirs (decided 2026-12-04, at the user's ask:
  until then 3D furniture stood up out of the flat drawing's walls). On a phone (a
  screen taller than it is wide) every shot of it stands back alike only as far as fits the whole floor across 90% of
  the width, clear of the header (`fillFit`, `FLOOR_FILL`); a wide screen fits as the story does. Decided 2026-12-04:
  the camera starts on the hall in the middle of the drawing, the wave from there, and those figures moved, in the
  opening only. Before, on 2026-12-03, in turn: it opened on Central Waiting by the east wall and the floor slid across
  to the middle as the pull grew; then on the hall at the floor's middle across, the wave from there; then on Central
  Waiting again, the wave from the front desk, which started the zoom at the east wall; and a phone showed the whole
  floor across 56% of its width.
  The riverfront is flown as a drone would fly it (`DRONE` in `opening/park.ts`): held low and tilted (24° down,
  about 37 m up) over the road bridge's south end while its brief is typed, it sets off as the button is pressed
  (4.1 s) and flies up the deck, its people popping up a little ahead of it as it comes to them, the bridge's 18 from
  4.5 s to 8 s; it climbs over the north end and turns to straight down at 10 s (`DOWN`), and only then the plan's
  marigold marks come in under the figures, the drawing now the plan; then it rises to the whole sheet (11.9 s), the
  rest of the 535 popping up as the view widens over them (`arrivalOf`), and holds. A phone turns a quarter as it
  rises, to see the plan long side up. Decided 2026-12-04: until then the camera opened straight down on the seating
  steps, the wave out from them, pulled up to the whole sheet tilted (4-7 s), held as the last arrived and came down
  low over the road bridge to its anglers at the end. The loft opens close on where its figures will be (the close frame in
  `house_drawing.py`, cut through the blank wall above the mezzanine's adult; centred on the drawing where the screen
  shows its whole width, `closeRegion`); its brief is typed in 5.1 s, and its figures fade in one after another as
  porcelain mannequins, each settling into its pose (6.4-7.6 s). Still close, they turn into flat cutouts in the
  skeletal view (7.8-8.6 s): a fill a little lighter than the paper with a thin grey edge, unlit, and over it the
  skeleton each is posed by, drawn as the Pose window draws it (`pose/joints.ts`: the rig's bones with the trunk's
  inner ones, down the spine, the V from the waist to each hip and across the shoulders, heavier than the limbs'; a
  dot on every joint, the figure's left filled, its right a ring, its middle a ring round a dot, each in a halo of the
  cutout's white; sized to the drawing's scale). Then, still close, each figure fills up, from its soles or the
  teenager's seat, with a real person's silhouette in poché, one after another in the order they came (9.2-10.4 s,
  each 0.75 s): the cutout and its skeleton are cut off under the fill's rising line. Only once all three are filled
  does the picture pull out to the whole section (10.75-12.5 s), and it holds there. The silhouettes are people v1's
  Render model made of these mannequins seen side-on (below), solid in the second ink, a dark grey apart from the
  drawing's black cut walls and slabs; `LOOKS` and `FILL` in `opening/house.ts`. Decided 2026-12-03: the pull came
  before the fill until then (the fill seen only from afar), the skeleton was the story's x-ray one
  (`three/skeleton.ts`) and the poché the mannequins' own outline darkening, and before that they stayed porcelain
  (until 2026-12-02 it opened whole and pushed in). Asking for less motion, the
  loft's still is its last frame, the whole section with its three silhouettes. Each is
  built only when the
  opening first comes to it (`src/opening/`), drawn with the opening's one renderer. None of the three carries a
  credit line (the park's and the loft's were taken out 2026-12-03; the presenter says where each comes from).
  The brief's box is a real one, as
  Snaptrude's is: click in and the opening waits; a brief sent (Enter or Populate) is played by the drawing on screen,
  from its plain drawing (`toBrief`, the one rewind left) and with its own figures, whatever is written; once it has
  played and the next drawing has come on, the box is the opening's again, as it is when a brief is left unsent for 6 s. The box sits at the foot of the
  picture, in the middle, and never moves (decided 2026-12-02; before, it was typed in the middle of the screen and
  went down once sent), so it can always be written in. It docks where the arrow down was: the arrow was taken off on
  2026-12-03, and the drawings keep clear of the box by measuring it (`dockPx`). Asking for less motion, each drawing is shown
  populated and still for 8 s, then fades to the next (`nextStill`). It stops a little short of the
  screen, so what follows it (Where it works since the evening of 2026-12-07, under the section rule at the picture's foot; until then
  the story's stage, its close-up of the same clinic) shows at its foot and says there is more (the progress pill at the
  foot of the screen was removed 2026-12-04; the nav's Manifesto link stays). The title, "Let us populate your
  drawings. Figures that see the drawing they stand in." (`PROMISE` and its soft second line `PROMISE_2` in
  `brand.ts`, the page's one h1), stands on the picture's first screen in the middle of it (the author's ask,
  2026-12-07): centred across, its lines centred, and centred down the field the screen leaves it, between the nav's
  pill and the brief's box (`.opening__title`: `top` half way between `--nav-clear` and the box's top, `--dock` +
  `--brief-h`, the same measures the box docks by, so the title never reaches the box at any width), at `--display-sm`.
  It stays still while the drawings change under it; a blurred wash of the paper behind its words (84%, thinner than
  the 90% it had at the top left, so the linework still reads through its edge) keeps it clear of the drawing. The
  clinic and the riverfront lie whole behind it; the loft, on a screen taller than it is wide, is framed under it,
  between its foot (plus `TITLE_GAP`, 28 px) and the box (`titleFoot` in `Opening.tsx`, at most `TITLE_FOOT_MAX`, 0.7 of
  the picture's height), and on a wide screen keeps its whole height, the title over its middle and the figures on its
  floors reading round it. With less motion it is the same (it never moved). From 2026-12-06 until then it stood at
  the picture's top left, in line with the nav's name (decided 2026-12-06, the author's ask: until then the title sat
  only on the band below the fold; tried against shortening the picture so the band's title showed at its foot, which
  shrank the drawings to two thirds of the screen). Its soft line runs through the inks, as the closing question's does
  (`.opening__title .soft`). Merged 2026-12-07: until then the second line was an h2 on a white band of its own under
  the picture (`#promise`, a ruler mark "Title"), with "See it work" (to the story's Pose chapter) and "Read the
  manifesto" under it; both buttons went with it (the manifesto stays in the nav, Values and the closing).
  - **The question** (`sections/QuestionBanner.tsx`, `question.css`, `#question`, ruler "The question", no footer
    link; 2026-12-07, the author's ask: "dont have a background image here. just text in a thin banner like how
    motif.io has the 'Designing a building shouldn't feel like being crushed by one.' formatted"). After Where it
    works (under the opening until the evening of 2026-12-07), the story's question as a band of text: "What if your entourage could help you make better decisions?" (the
    story's words, unchanged: `QUESTION` in `script.ts`). Taken from motif.io's band (studied the same day): the
    page's own ground, no picture, panel or rule of its own, one headline at a section title's size (motif's 56 px,
    weight 400, line height 1; here `--h1`, the headlines' weight `--head-weight`, 450, since the UI pass of 2026-12-07;
    420 until then) set left on the page's measure, a strip of space above and below (motif's 128 px each way; here a
    section's `--section-top` and `--section-foot` scaled to about three quarters, 44 to 96 px), and nothing moving. Motif's
    line is one ink and sits beside a paragraph; this one stands alone and keeps the story's two tones, the answer
    ("you make better decisions?", from `QUESTION_INK_FROM`) on a line of its own through the inks, as the opening's
    soft line and the closing question's run. It ends on the section rule, as every section does. With less
    motion it is the same: it never moves.
  - **The story** (after How it works since the evening of 2026-12-07; after Values that afternoon): Read, Populate and Place, where Populate's figures fall onto the
    spots it placed them on, arms up, and land in their own poses. Its stage is built once it comes near (8 screens
    ahead, `STORY_WARM_SCREENS`) and the opening allows. Until 2026-12-07 it came straight after the opening: Central
    Waiting close and flat, full of people, tilting to show the bodies, porcelain and then their skeletons (Pose); the
    question in big type; then Perceive, Revise, Animate, Render, the problem, Read, Populate and Place. (The order
    before 2026-12-02, opening on the problem, is in commit `9c46d07`.)
  - **Left out for now** (2026-12-07, the author's board; they may come back): the story's chapters Figurant (open),
    Pose, The question (as a chapter: the banner has its words), Perceive, Revise, Animate, Render and The problem.
    Nothing of them is deleted: their copy stays in `Story.tsx` (a chapter the story does not play renders nothing),
    their tracks, shots and timings in `script.ts`, and the Plugins' loops still play their states. Perceive and
    Revise play inside the library's reel since that evening (below, The library's reel: Sight and Revise), their
    states drawn by its clock on a stage of the reel's own; the scroll story still plays only Read, Populate and Place
    (`tests/story.test.ts` holds it to them). The Problem chapter's survey number is a line in the reel's first scene. The chapters the
    story plays are one list, `STORY_CHAPTERS` in `script.ts`; to bring one back, add its id there in the script's
    order. Its tracks need no re-keying (below, The story); where it follows a chapter left out it starts on its own
    first shot, and the rest it inherits is worth a look on the page. The question's chapter would need an id other
    than the banner's `question` (`tests/order.test.ts` checks that no played chapter takes a section's id).
- `/manifesto`: the essay and its plates (`src/pages/Manifesto.tsx`).
- `/lab`: every body and pose side by side, for tuning the mannequins; not linked. `/lab?pair` sets the classic
  body beside the lay figure (below, The mannequins).
- `/looks/` (dev only, not in the build): the mannequin studies, five ways to draw the figures on the same rig and
  poses (`src/looks/`). As one self-contained page: `npx vite build -c vite.looks.config.ts`, then
  `node looks/inline.mjs <out.html>`.

## How it is built

- **The story.** `script.ts` maps a script position p (chapter index in `CHAPTERS` + progress through it) to one
  state, purely (`stateAt`): camera shot and every value the stage shows, as keyed tracks; and the opening's progress
  (0..1, played by time, `OPEN`) to the opening's (`openingAt`). The page's story plays only the chapters in
  `STORY_CHAPTERS` (Read, Populate, Place since 2026-12-07): its scroll P runs 0 to their count, and `scriptAt` maps
  it to the same share through the same chapter in the script, so every track, shot, `PLACE` timing and the copy's
  `data-at` / `data-reveal` keep the script's own positions (Read is p 8 to 9 whichever place it plays in). `playedAt`
  is the state at P: the script's, except that a chapter the script reaches from one left out starts on its own first
  shot (the first of `SHOTS` at or after its start) and holds it until the script's camera gets there, so Read opens
  on Populate's whole floor tilted, still from its first moment, the walls standing, no one on it and nothing over
  it, rather than swinging in from the problem's close-up. `stage.ts` draws a state; `Story.tsx` reads the scroll,
  eases toward it and fades the chapter copy; `Opening.tsx` plays the loop on a stage of its own (the story's `Stage`
  class with `opening: true`). To change what happens when, edit the tracks in `script.ts`. The debug ruler numbers
  the played chapters 0, 1, 2 and adds the script's p to its readout ("1.27 Populate P 9.27").
- **The drawing's own conventions, over v1's geometry.** The walls are drawn as poché: v1 reads a double or furred
  wall as its leaves with the cavity between them left out, and `poche.ts` fills each closed void between wall pieces
  no wider than 0.5 m that no room claims (100 in the clinic, 38.7 m² in all). The clinic's mechanical yard, outside
  the building, is left off the drawing with its walls, gates, links, the trips into it and the 10 people Populate
  placed there (`OUTSIDE` in `data.ts`; the cast leaves out anyone standing outside the rooms drawn, in `cast.ts`).
  Every chapter counts what is drawn: 100 figures placed. The opening's far view is centred on the building as drawn,
  and its close view is on the same middle across.
- **The plan as read, and its circulation.** `syntax3d.ts` draws the plan as read (Read, seen as Populate is: each
  space of the access graph a dot in its kind's ink, sized by its area, arriving a door at a time out from the main
  entrance) and Path Activity's trips (Populate), each over its layer's own heatmap; v1's Parse results are named on
  the plan as its workbench lists them. Each kind's floor is its ink lightened to a step of grey of its own
  (`story/kinds.ts`: corridors 0.58, offices 0.66, baths 0.74, storage 0.81, the public rooms 0.89, the rest 0.955, as
  Rec. 709 luma), so the kinds stay apart under the page's grey layer (`body::after`, `grayscale(1)`) and every dot is
  darker than its floor; until 2026-12-03 each floor was its ink's pale tint, all of them one grey under the layer.
  Outside Read the kinds show faintly (`ROOMS_FAINT` 0.12 in `script.ts`, as faint as the old tints were at 0.45).
  `tests/kinds.test.ts` checks the steps, the hues and the dots.
- **The drop (Place, the story's last chapter, added 2026-12-03).** On Populate's shot, the camera still, the 100
  figures v1's Populate placed fall onto their spots (`story/rain.ts`, which keeps its first name, drawn in
  `stage.ts`). Nothing in it places anyone: the spots are Populate's, and all the drop reads from the field is its
  order, each spot's value, the likeliest floor first. The scroll only starts it: once the reader reaches the chapter
  (P 10.0, `stateAt(p).rain` above 0) one clock runs in real time (`stepCascade`) and lets the figures go in one
  cascade over 1.8 s (`releaseTimes`, `CASCADE`): about 20 a second at first, rising to a steady 70 or so through the
  middle and easing to about 40 at the end, each moment a golden-ratio jitter off an even spacing (never more than
  half a spacing, so the order holds), no gap over 0.07 s; every figure has landed 2.7 s on and stands settled by 3.8 s,
  however the reader scrolls (a wheel, a flick, a stop just inside the chapter), and the rest is always the same. Each
  drop is drawn from that one clock (`dropClock`, `dropAt`), so no one hangs in mid-air. Scrolled back above the
  chapter, the figures go where they are, standing or still falling, none let go after: each swells to 1.14 times its
  size and shrinks to nothing about its feet in 0.38 s, its shadow and its mark with it, the last let go first, one
  after another over 0.28 s (`LEAVE`, `leaveSize`), all gone 0.66 s on; scrolled back in, the drop starts again from
  the top (decided 2026-12-04: until then the clock ran back 2.6 times faster, the drops playing backwards, the last
  down the first up). Decided 2026-12-04: until then the scroll let each figure go at its own share of P 10.0 to 10.45 (N r^1.8 of them by
  the chapter's progress r), so a flick dropped 95 in a quarter of a second, a wheel dropped them in a burst a notch,
  and a reader stopping at 10.25 left 77 in the sky. The crowd's shadow pass that the drop needs (below) is made with
  the stage, so `warm` compiles it and the drop's first frame does not (it held two frames, 79 and 54 ms), and the
  stage writes each drop into one object, so a frame of it makes none. Its words: "Then they fall into place." (never
  "rain" on the page: the author's ask, 2026-12-03). The field stays full under the first figures and fades to a trace
  (0.45) as the reader goes on into the chapter. A figure is let go 22 m above its spot, popping into sight at 3.2 times its size (as one falling from
  near the eye would be) and coming down to its own size by the floor in 0.9 s, so it can be seen for what it is: a
  little mannequin, arms up (`armsUp` in `three/poses.ts`), flailing between two poses as it falls (`flailSpecs`: one
  on its feet sways, kicks a knee up and flings an arm out, to one side and then the other; one seated or lying keeps
  its seat or its back and waves its arms), turning a little, drawn taller and thinner as it speeds up with a jiggle,
  its volume kept, its mark on the spot growing under it. It lands short and wide, eased in over 0.09 s, springs back
  up past its height (with a hop, on its feet) and settles, the arms coming down into its own pose with a little
  overshoot, a ripple under it. A figure casts no shadow in the air, where its shadow would lie on the floor away from
  its spot, and its shadow comes in over the 0.22 s it lands in (`shadowAt`; `Figure.shadow` in `three/crowd.ts`,
  which the crowd's shadow pass reads, a figure's fragments kept in the share it says, made with the story's stage
  (`Crowd.prepareShade`) or once a figure first asks for less than its own). No two fall alike (`dropStyle`: size, pace and
  phase of the flailing, how far, how springy, which way it turns), and nothing steps from one frame to the next.
  Until the same day each figure fell small
  with an ink streak over it, which read as rain. The counter under the copy counts the landings. Asking for less
  motion, every figure stands placed from the chapter's first moment, a still. The furniture's occupants and the nurse
  example, who came back at the end until then, no longer do. `tests/place.test.ts` checks the drops land on the staged
  placements, the field order, the cascade's evenness (some let go in every 0.1 s, never more than 9, no long gap),
  that every figure lands on the same rest for a steady, a jittery and a back-and-forth reader, the going (each to
  nothing, its swell bounded, the last let go first, one even stream, one still falling going in the air, the drop
  fresh on coming back, a jittery reader always ending the same), the chapter's tracks, that no value jumps, the squash and spring, the
  shadow (none in the air, eased in on landing), the styles, the still and the poses (in the rig's limits, hands over
  the head); `/lab` shows `armsUp` with the other poses.
- **What a figure sees.** The nurse's views are drawn as v1 draws a field of view (`web/src/components/PeopleLayer.tsx`):
  a flat fill, the part both eyes see over it, a thin edge and a dashed line of sight, with the walls over it; the
  patient's routes are v1's dotted routes, solid where the view takes them in.
- **The library's reel (2026-12-07).** `sections/Library.tsx` (`#library`, styles in `sections/library.css` and
  `sections/everybody.css`, its time in `library/reel.ts`, its words in `library/copy.ts`, measures and colours in the
  `--library-*` tokens): at the author's ask ("a video/animation sequence like an embedded video ... like motif.io's
  section where it says 'watch more videos'"), the library, Every body and the story's Perceive and Revise are one
  sequence in one rounded frame,
  played by time as an embedded video is, not by the scroll. From motif.io's frame (studied 2026-12-07): a 16:9 box
  (theirs 1154 x 650) with 24 px corners (16 on a phone), no edge or shadow, as wide as the page's column, its video
  autoplaying muted and looping with no poster shown, round see-through ink buttons at its foot (48 px, 32 on a
  phone) that darken under the pointer, and no heading of its own (the words before it are the section before's).
  Here the frame takes the page's `.wrap` width, a hairline edge (the scenes on the paper would otherwise lose the
  frame's shape against the page) and, on a phone (under 640 px), a 4:5 shape so its captions read; its aspect ratio
  is set in CSS, so nothing moves as its scenes are built. Its heading is a hidden one (the library's line), and a
  hidden list says the whole sequence for a screen reader; the picture itself is hidden from it.
  - **The sequence**, 82 s a loop (`REEL`; 56 s and three scenes until the evening of 2026-12-07): the library, 0 to
    32 s (below: the pull out over the 25,000 and its line, from 1 s; "Not one in the pose you need." from about
    10.5 s; under them, from 13.5 s, the survey's line, "65% of 20 people we surveyed spend more than 30 minutes
    populating each drawing.", the Problem chapter's stat as `Story.tsx` words it, its number in the line's full ink,
    all three held till 19 s (`REEL_COPY.survey`, the timeline's `survey`); the night up at 19.8 to 21.1 s; "Or one
    figure, posed by your drawing." by 22.1 s; the drawing turning to a bench, a desk, a rail and a doorway at 24,
    25.8, 27.6 and 29.4 s, each turn 1.3 s; its vh keys against the seconds in `LIBRARY_KEYS`); the bodies, 32 to
    45.5 s ("Every body, at its real size. Not one default adult.", the five at their real sizes, the eye line going
    from the adult to the child, the teenager, the older person and the wheelchair user, 2.4 s each, 0.5 s over;
    `LOOKS`, `bodiesAt`); the access plan, 45.5 to 57.5 s ("Where a wheelchair can't go. Each figure tries your plan
    with its own body, and shows you what it can't reach.", the walking adult's 100% for 3.5 s, then the floor out of
    reach fading in over 1.5 s as the share counts down to the wheelchair's 46%, held 7 s; `accessK`); then the
    clinic, Sight and Revise (below), 57.5 to 82 s. Each scene comes in over the one before in 0.6 s (`FADE`,
    `layersAt`), Revise going on from Sight on the same stage without a cut, and the last goes down to the night the
    library opens on, so the loop joins as a video's does.
  - **Sight and Revise** (`sections/ReelClinic.tsx`, `sections/clinic.css`; added the evening of 2026-12-07): the
    story's Perceive and Revise chapters, drawn on the story's own stage (`story/stage.ts` `Stage`, the clinic's) from
    the script's own states (`stateAt`), played by the reel's clock instead of the scroll: `CLINIC_KEYS` keys the
    clinic layer's seconds to script positions, 3.0 to 4.8, never reaching Animate's. Sight, 57.5 to 69.5 s: the
    camera coming in on the front desk, the nurse lit, her view opening, the patient's routes drawn and shown solid
    where she sees them; "Then they look back. Can the nurse at the front desk see the patient's routes?", then the
    share as the access plan sets its own, "Nurse at the front desk 0% of the patient's routes fall in the nurse's
    view: a wall stands between them.", on the frame from about 63.5 s to the cut, with the routes' two inks named
    under it. Revise, 69.5 to 82 s: "Open the wall. Ask again. Take out the wall between reception and the waiting
    room, and put a counter in the opening.", the wall coming out and the counter going in as the share counts from 0
    to the counter's 45%, held from about 75.5 s to the loop's end. The words are the chapters' own (`Story.tsx`), in
    `REEL_COPY.sight` and `.revise`; the numbers are the clinic's (`clinic.json` `example.routes_seen`, 0.0 and 0.446;
    the tests hold the copy to them), the moments they come in the story's own (`CLINIC_SEEN`, `CLINIC_COUNT`). On a
    wide frame the stage is the whole frame, the picture framed right of the words' column (`SHOT`: the story's own
    shift, 0.27 of the width) and faded out under it by a mask on the stage, its foot clear of the controls (the
    stage's `dock`); on a phone (a frame under 560 px) the line, the stage and the share one under another. The
    stage's tags (the nurse, the patient, where the routes lead) are the story's.
  - **Its stage, and what shows until it is built**: the stage is built only once the reel has played on to
    `CLINIC_WARM_T` (41.5 s, the bodies' last look) or been sought past it, never during the page's opening
    (`openingAllows`), in the page's build queue (`Stage.create`, `three/build.ts` `queued`), and kept from then on. It
    is drawn by the reel's one loop only while its layer shows on the frame on the screen; paused, only for 1.2 s
    after the time last moved (its figures settle), then not at all. Until it is drawn, each scene shows its still
    under the same words: `public/posters/reel/sight.webp`, `revise.webp` and their `-phone` versions, taken from the
    page itself by `scripts/export_reel_posters.mjs` (as the Plugins cards' are; run it again when the stage or its
    framing changes). It is one more WebGL context on the page: 13 before it (the opening, the library, the bodies,
    the story, the Plugins' two stages and four windows, Posable, the walk-through and the looking group), 14 with it,
    under Chrome's 16 (measured 2026-12-07 in a headless Chrome scrolled through the whole page). Re-using another
    stage was weighed: the story's and the Plugins' are far down the page and drawn on their own shots and loops at
    the same time, so none could be lent without fighting over it.
  - **The controls**: one pill along the frame's foot, a play and pause button, a thin progress bar in five parts (one
    a scene, each as long as its scene), each scene's name over its part (Library, Bodies, Reach, Sight, Revise; the
    playing one in white, a click on one going to its scene's start; on a phone only the playing one is named, the
    others as the pointer or the keys come to them) and the time ("0:15 / 1:22"). The bar is a slider: a click or a
    drag puts the reel at that moment (it plays on from there if it was playing), the arrow keys step 5 s, Page Up and
    Down a scene, Home and End its ends. A click on the picture plays or pauses it, as on a video; a big play button
    shows in the middle while it is paused.
  - **When it plays**: by itself once 40% of the frame is on the screen, pausing as it leaves; paused by the reader,
    it stays paused when it comes back. Asking for less motion, it waits on 0:16, the library pulled all the way out
    with both its lines and the survey's (`POSTER_T`), until played. One loop draws it (`loopWhileVisible`), only
    while the frame is on the screen, and only the scenes showing; each scene is built as it comes near (the library's
    stage eight screens ahead, `library/warm.ts`; the bodies three, `useNear`; the clinic as the reel nears it, above),
    and until the library's is built its night, lines and drawing play alone.
  - Until 2026-12-07 the library was a section pinned for 5.6 screens of scroll (its own still for less motion, the
    library beside the stair), and Every body a section of its own after it (below). The tests check the scenes'
    order, the loop's length, each line held long enough to read, the fades, the clinic's one layer, the bodies'
    order, the 46%, the survey's line, the clinic's script positions, its 0% and 45% against the clinic's data and
    held long enough to read, the words (none of the site's banned words, the real numbers, the chapters' own), the
    controls' keys, the marks and the bar, and that it plays by time in a frame of fixed shape
    (`tests/reel.test.ts`).
- **The library (the reel's first scene).** Since 2026-12-07 in the reel, above, its timeline played by the clock
  (`libraryAt` in `library/timeline.ts`, still written in vh of the scroll it was pinned for; `libraryP` in
  `library/reel.ts` maps the reel's seconds onto them). What follows tells it as it was built for the scroll; the
  drawing, the stage and the words are unchanged, the drawing kept clear of the reel's controls (`layoutAt`'s
  `foot`). The problem in one line, "Large firms keep over
  25,000 assets in house. Not one in the pose you need.", alone over an entourage library on the night. Its number's
  source is kept on record, not on the page: Amelyn Ng, '7D Vision', e-flux Architecture, 2020, which tells of Arup's
  in-house inventory of over 25,000 BIM objects (noted where the number is set, `LIBRARY_COPY` in `library/copy.ts`
  and `LIBRARY_FIGURES` in `library/cells.ts`). Decided 2026-12-04: until then a rolling count of the figures come in
  ("25,000 figures" at its end) sat small at the stage's foot with the source under it. No panel behind the
  words: the figures a word's line touches go quiet, each whole, to 15% of their ink, as far as the line is in, the
  rest of the library bright round them (`hush` in `library/scene.ts`, the lines' boxes measured from the text itself,
  `hushBoxes` in `library/copy.ts`). A figure is quietened as far as it reaches into a line's box: whole once it
  touches the line's box padded by 6 px (`HUSH_PAD`), in part over the 10 px beyond that (`HUSH_FADE`, `hushReach`).
  Decided 2026-12-04, as the flicker round the words: until then a figure was quiet or not by whether it touched the
  box at all, so as the pull carried the crowd across the boxes' edges, the figures along every edge jumped between
  full and 15% from one scroll pixel to the next. Decided 2026-12-03: until then the line sat on a flat plate of the
  night, and the problem read "Ninety thousand people in the library. Not one sits on your stair."; before that a
  radial shade lay behind the lines. The view
  opens close (`START_SPAN`
  300 LU across the stage's shorter side, 420 until 2026-12-03) on the figure nearest the library's middle, empty; that
  figure comes in first, in the middle of the stage, and has it to itself a moment (`middleFigure`, `ALONE`); then
  people come in one by one, then by the dozen, the hundred, the thousand, faster and
  faster as it pulls out, to the 25,000 the library holds: the 25,000 figures of the nine sheets
  nearest the middle one, a square of them (`nearest`, `LIBRARY_FIGURES` in `library/cells.ts`; the nine sheets held
  93,483 until 2026-12-03). They come in anywhere on the stage at
  once, not by where they are: each has its own luck (a fixed, well-mixed scramble of its index), and is in once the
  share of the library shown, rising evenly with the pull, passes it, so the stage is always an even random share of
  the people it takes in, all of them by 92% of the pull (`appearAt`, `luck`, `FULL_AT` in `library/cells.ts`; decided
  2026-12-03: until then each came in a little after the view took it in, which read as a ring growing out from the
  middle). It pulls out only as far as keeps the library's edge off the
  stage (`maxSpan`, 86% of the square's half-size from the middle, at the stage's own shape: about 13 times the close
  view on a 1440 x 900 screen and 10 on a phone, 30 and 14 before the cut), so it runs off every side. The
  library is nine sheets crammed as a block library's are, run into one another a few units apart, panels of every size
  cut and cut again (wide strips of small figures beside big sheets of a few, rows at three scales), with no ground or
  rule of their own: only the figures show them, a style drawn for the paper turned round to light ink. No panel is
  named. Far off, a figure is drawn at least 8 px tall, as a solid silhouette, and as many of a crowd are left out as
  keep its ink the same (`scene.ts`): people, not static. Then, its lines faded, the night goes up off the stage in
  one piece, all that is on it with it (the library and the lines), its foot one straight edge,
  at an even pace with the scroll (`NIGHT_OFF`,
  264 to 298 vh of the section's 560: about three times the scroll's speed; `liftAt` in whole px, so the night's foot
  and the canvas's cut of the library are one line): the night came up over the story's paper the same way as the
  section scrolled in. The nav and the pill each take the night or the paper under them. (Until 2026-12-03 the library
  faded out from the middle in a soft ring, the night through grey to paper, and a radial shade behind the lines was
  left as a dark smudge on the grey.) Under it, on the paper, is a stair's section over the whole stage, its slabs
  running off the sides, with the site's porcelain mannequin already seated on it in its stair pose: the night slides
  up off a finished drawing, its foot uncovering the stair and the figure together (both drawn only below the night's
  foot: the drawing's SVG layers clipped there, the figure's canvas scissored at the same line as the library above
  it). Then the answer, "Or one figure, posed by your drawing.", comes in over it, once the night is off. Decided
  2026-12-04: until then the stair was drawn on as the night went (`STAIR_ON`, 264 to 306; from 284 until
  2026-12-03, a blank paper between), and the figure popped in after the answer and sat down into the stair's pose;
  a figure seated whole from the start would have sat on a stair not yet drawn. (Until 2026-12-03 a hunt came
  between: the stair docked beside the library and four figures pulled out and tried on it.) The answer is in by 326
  and the drawing first changes at 377, so the figure sits a while under the answer. Then the drawing changes round it, a bench, a desk and chair at a laptop, a mezzanine's
  rail and a doorway, the figure staying where it is (each drawing moved across to meet it): first the drawing, the
  old lines going as the new poché and lines come, then the figure answers it with its pose.
  Every figure in the library is made here: twenty ways people are drawn into drawings (stick, sketch, hatched, line,
  stipple, low poly, poché, clip art, glossy, pixel, ghost, hidden, glass, wire, cartoon, marker, plan blocks filled
  or not) painted from the site's own mannequin in its own poses (the rig's keypoints thickened by fixed widths,
  `library/paint.ts`), and two from v1's renders and their drawn looks (`public/renders/`); nothing downloaded, no
  image model. 390 cells are painted once into a 2048 px atlas in the page's idle moments from 2.5 s after the page
  is set up (a step a task, not waiting for idle moments, once the stage is wanted; `library/warm.ts`), and painted again into each of its three smaller levels, its mipmaps (`ATLAS.levels`): each figure drawn afresh at the
  level's size with its lines and outlines held to at least a pixel of it (`HOLD_PX`), as a pen plotting it that small
  would, so the crowd keeps its line weights as the view pulls out (until 2026-12-03 the levels were the GPU's average
  of the atlas, every line thinned to a faint grey and a far crowd a smudge); the patterns a style fills its figures
  with go to their tone, and the pixel style's levels are the level before halved (its grid of pixels has no lines to
  hold). About 0.43 s of painting in all, a few ms at a time;
  and the library is one instanced draw of 25,000 quads from it (`library/cells.ts` lays out the sheets, `scene.ts`
  draws them, each figure's moment to come in an attribute of its quad). The figures the view opens close on are
  drawn from a second texture while they are large (decided 2026-12-04, at the author's ask: until then the opening
  drew them from their 80 x 120 px atlas cells at up to three times that size on a desktop screen, four at twice the
  pixels, soft and blurred). From the timeline, not by eye, `nearPlan` takes every figure the stage, at its shape and
  pixels (1.5 a CSS px at most, as its canvas draws), shows over 1.25 device px a cell px at its largest as it comes in
  and the view pulls out: 39 figures on a 1440 x 900 screen (25 cells, up to 3 times the atlas), 129 at twice the
  pixels (60 cells, up to 4.4), 16 on a phone (14 cells, up to 1.9), none on a phone at its own pixels; the middle
  figure always. Their cells are painted again by the same painters at the scale each needs, at least a texel a
  device px (`NearPainter` in `library/paint.ts`, on the CPU in the page's idle moments once the stage is built: 20 to
  50 ms in all, under 10 ms at a time), cut to the box each figure fills and packed into one texture of grey and alpha
  with mipmaps (the page is black and white): 2.5 MB on a 1440 x 900 screen, 5.2 at twice the pixels, 0.6 on a phone,
  11 at most (2048 px square; a large screen at twice the pixels has its scales cut alike to fit, `nearFit`). It is on
  the GPU through the close stretch only (to 129 vh of the section's 560 on a desktop screen, 157 at twice the
  pixels, 114 on a phone), let go 0.2 of a log-span past it and sent again from memory as the view comes back; its
  cells are let go as the night takes the library off, painted again if it comes back. The shader goes over from it
  to the atlas as a figure shrinks to a texel a px (from 0.8), the near cell laid on the quad in the same place as the
  atlas cell (`nearUV`), and the texture comes in over the atlas over 300 ms once sent, so nothing pops (`NEAR`,
  `nearPlan` in `library/cells.ts`; `NEAR_KEEP`, `NEAR_FADE` in `scene.ts`). The drawing was cleaned up with it
  (2026-12-04), faults real at any size, each style's line, tone and fill kept: a figure's parts are put on as clothes
  are worn (`dressOrder`), a thigh under the coat's hem unless its knee comes toward the viewer, the neck under the
  collar, each hand straight after its own forearm, a skirt over the legs and under the coat (drawn last over
  everything until then, it left the hands and the hips in light rings round its top, and the clip art figure's
  thigh lay over its shirt); the coat's hem is one straight edge below the hips (`hem`: a round-capped stroke across
  the hips bulged past them in lumps); every leg stands on its shoe with no night between them (`shinEnd`); the low
  poly figures' flat-ended blocks are carried past each bent joint to close its wedge (`jointReach`), their two tones
  meeting with no seam; the plan blocks leave off an arm that only hangs, a stub drawn hollow that read as a ring
  (`reachesOut`); the line styles outline the skirt too; and the pixel style keeps its grid of pixels when painted
  larger. The five drawings are drawn for this
  page, and the figure's pose for each is solved offline by `scripts/pose_solve.mjs` against the drawing's surfaces
  (`node site/scripts/export_library.mjs` writes `public/data/library.json`); like the loft, each drawing is two SVG
  layers either side of a see-through canvas. (Asking for less motion, it was one still until 2026-12-07: the library
  beside the stair; the reel now waits on one moment.) The tests check the atlas and the sheets, the timeline, the night
  going off (whole, even, between the lines and the answer), that no gradient, soft clearing or plate is left in the
  section, the hush behind the words (whole where a line is, fading over `HUSH_FADE` so no figure jumps as it moves),
  the 25,000 and the wall's edge kept off the stage, the stair whole and the figure seated under the night from the
  start, the words alone on the stage (no count, no source) with the source kept on record, the layout at a phone's
  width, the near cells (every figure the opening shows larger than its atlas cell holds taken and painted at least a
  texel a device px, the close stretch covered, packed apart in 2048 px, cut alike where they would not fit, laid in the
  same place as the atlas cell), the painters' dressing order, hem, shoes, joints and plan arms, and the poses'
  contacts and limits (`tests/library.test.ts`).
- **Every body (the reel's second and third scenes).** Since 2026-12-07 in the reel, above, its own section gone. The
  lineup (`sections/Lineup.tsx`) draws the five bodies as before, side by side in an orthographic camera (v1's
  statures, each eye height standing or seated), the one looked at with its visor lit, the dashed line across the
  others at its eye height and its skeleton through the porcelain; which body is looked at is the reel's time's now,
  not the reader's, and the camera widens in a wide, short frame so the tallest stands whole. Under the figures, each
  body's name and "Eye level 1.17 m" (`lineupCycle.ts`, now only the bodies and their captions), the one looked at
  lit. The access plan (`sections/AccessPlan.tsx`, its drawing helpers in `sections/accessFloor.ts`) draws the same
  floor as before, its share counting with it, beside the caption (over it, on a phone), with the apartment's credit.
  Retired with the section: the reader's controls (a row of five columns to point at, click, drag along and step
  through with the arrow keys, moving on by itself every 2.6 s; the plan's two buttons), the version before
  2026-12-04 and its switch (`EveryBody.tsx`, `LineupPrevious.tsx`, `AccessPlanPrevious.tsx`, `everyBodyVariant.ts`,
  `?everybody=previous`; their styles `.lineup*`, `.access*`, `.seg` and `.split` are left in `sections.css`). The
  tests check the captions against the body data, the name and the eye level only, and that both are drawn by the
  reel with nothing to click (`tests/everybody.test.ts`).
- **Posable (added 2026-12-04).** `sections/Posable.tsx` (`#posable`, styles in `sections/posable.css`,
  words in `sections/posableCopy.ts`), after the library and before How it works (since 2026-12-07; after Every body and before Plugins until then): a framed window on the left, "Yes, each
  figure is fully posable." and a short paragraph on the right (stacked, the window first, under 860 px), after the
  layout of a BIM product page the user shared. No button: nothing on the site yet is its target. In the window, the
  site's glazed lay figure (the Pose window's light and glaze, `ragdoll/scene.ts`) stands three-quarters on to the
  reader on a faint grid and waves with its near hand, a 5.4 s loop with a pause (`ragdoll/wave.ts`). A press on the
  body takes hold of the nearest of its points and the figure becomes a ragdoll, hand-rolled, no library
  (`ragdoll/solver.ts`, `ragdoll/body.ts`): 25 points (the rig's joints, the belly and breastbone, the skull, the
  hands, heels and toes), Verlet steps at a fixed 1/240 s with 16 rounds of links a step; the pelvis, the chest and
  each foot rigid, the bones at their lengths, every joint's range a least and a most distance between points across
  it, measured from the rig over 900 poses inside its limits (`three/poses.ts` LIMITS); knees fold one way about the
  hips' line, elbows about their own fold, carried from step to step; a floor with friction and grip, walls round a
  1.9 x 1.6 x 2.05 m room the camera always takes in whole. The held point follows the pointer on a plane facing the
  camera, spring-like; let go, it keeps its speed, so it can be thrown. The solved points are turned back into the
  rig's joint turns each frame (`RigMapper`: each bone swung onto its points, its twist from the body's left-to-right
  or the limb's fold), so the same porcelain parts are drawn. It never gets up: once it lies still it fades away and a
  fresh figure fades in, waving (the fade, below). No buttons in the window; a finger on
  the body holds the page still (`touch-action: none` from then), elsewhere the page scrolls (`pan-y`). Built once
  near, drawn only while on screen; asking for less motion it stands still mid-wave and moves only when moved. Its
  colours are the `--posable-*` tokens (`styles/tokens.css`).
  `tests/ragdoll.test.ts` checks the bone lengths through a fling, coming to rest on the floor without sinking, the
  joint limits and hinges, determinism at the fixed step, the room's bounds, a throw carried on, the mapping back to
  the rig, the wave inside the rig's limits and the copy.
  - **Alive, not limp (2026-12-05).** A press on the body is now a click or a drag (`ragdoll/press.ts`: moved 5 px
    with a mouse, 10 with a finger, or held 260 ms, is a drag). A click plays a reaction, the next in turn
    (`ragdoll/react.ts`, keyframed on the pattern of the rise: `mixKey`/`footPath` exported from `pose/moves.ts`, legs
    solved with `solveLegs`, every key inside LIMITS, baked at 60 Hz): it stumbles back a step, arms up, catches itself
    and looks at the reader; it flinches, shoulders and head drawn in, then
    looks; it waves back, bigger, with a bounce. Taken hold of, it keeps its tone (`ragdoll/puppet.ts`, a powered
    ragdoll): after each step's move the solver pulls each point toward a target shape in the body's own frames
    (pelvis and chest, `solver.ts` `setShape`/`tone`; the targets come from a spare rig posed with `evalPose`), its net
    push and turn taken out so it still falls and swings. Held, the trunk is firm and the limbs loose; let go gently, it
    stands itself up over its feet (a scripted catch: the frame is drawn upright over where a foot landed, no balance
    is simulated) and settles into the wave; thrown hard (its middle faster than 1.8 m/s over the last 0.4 s) or tipped
    past 55°, it goes down braced (elbows bent, chin tucked) and lies there (the fade, below). Its
    joints keep to their angles (`ragdoll/angles.ts`, after v1's `impossibility`/`within`): each frame the rig's turns
    are read back as PoseSpec angles (the inverse of `evalPose`, tested round trip), clamped to LIMITS (the shoulder,
    hip, wrist and ankle ranges as they were) and written back into the points (the pair distances stay as a first
    pass). While it is handled, and until a second after it stands settled, the body turns glassy and the skeleton it
    is posed by shows through (`three/skeleton.ts`, glazed as `crowd.ts` `setXray` does: the body's opacity
    1 - 0.74k, the visor's 1 - k). Standing, its head follows the pointer anywhere on the page (the look split of
    `crowd.ts`, clamped and smoothed as `LookingGroup.tsx` does, a slow look about when the pointer rests; one switch,
    `HEAD_FOLLOWS` in `ragdoll/scene.ts`), not when the reader asks for less motion, where a reaction is also shorter.
    The dev-only `window.posable` is gone. The tests add the angle read-back and clamp, the powered doll returning to
    its shape and catching itself, hard throws in four directions inside the limits and braced, the reactions' keys in
    limits and ending standing, the click/drag split and determinism.
  - **The face, and left alone (2026-12-05).** Only a click on the head or the face makes it flinch: the pick notes
    whether the ray passes inside the head's reach (the head-to-skull capsule, `HEAD_R` 0.13 m, times the pointer's
    slack: 0.15 m with a mouse, 0.195 m with a finger), whatever part is in front. Since 2026-12-06 only a click on the
    chest or a shoulder makes it stumble back, and a click anywhere else on the body (the belly, the hips, the arms
    below the shoulder, the legs, the feet) makes it wave back (`ragdoll/spot.ts`: the chest is the trunk's capsule
    from 35% of the way up from the spine to the neck, 0.14 m, the shoulders one capsule from shoulder to shoulder,
    0.085 m, both times the same slack, whatever part is in front; the face is asked first; `react.ts` `reactionFor`).
    The window's "Tap it. Grab it." hint is gone (2026-12-06). Left alone it goes sad
    (`ragdoll/idle.ts`, keys in `ragdoll/sad.ts`, the stone in `ragdoll/rock.ts`): a timer counts while the window is
    at least 35% on screen and it stands waving; the pointer over the figure, a finger on it, a click or a drag starts
    it again, as anything but standing does. At `IDLE_S` (12 s, the one number to change), once the waving hand is
    down, it eases into a sad stance (head down and toward its right foot, the chest bent so the shoulders come
    forward, arms hanging, a breath in and a sigh), its head no longer following the pointer, and keeps sighing. Then a
    loop: a small low-poly stone (an icosahedron split once, 80 faces, lumpy, matte, flat-shaded, `--posable-rock`)
    rolls in from past the window's left edge (1.2 s) and stops just ahead of the right toe; it looks at it (0.6 s),
    draws the foot back and swings it through (legs by `solveLegs`, the swing speeding up into the stone, which it
    meets at 0.6 s of a 1.65 s kick); the stone flies off in an arc with a spin, bounces once or twice and rolls out
    past the window's left edge (about 0.8 to 1.3 s), allowed beyond the room's walls; 1.3 s on, it rolls in again.
    Each cycle's kick differs a little (its way within ±10°, its strength, so its speed, height and the kick's pace,
    and its spin), from the cycle's number, so the same every time; a cycle runs about 4.6 to 5 s. The moment the
    reader is back (hover, click), the loop stops: the stone fades where it is (flying on if it was flying), and it
    lifts its head to the reader and gives a small happy wave (1.7 s), then waves as before and the timer starts
    again; a drag from the mood takes the stone away at once. Asking for less motion, it shows the sad
    stance still, the stone resting by its feet, and never kicks. The scene draws every frame while sad and nothing
    is made per frame. The tests add the face/body split, every sad, kick and perk key in limits, the stone clear of
    the standing figure, the state machine (rest, sad, the kick loop, perk; a hover and anything but standing reset
    the timer; off screen it waits), the stone leaving the window and coming back, every kick of twelve leaving, the
    still case, and determinism.
  - **A fade, not getting up (2026-12-05).** The rail and its two buttons ("Give it a push", "Stand it back up") are
    gone, with their copy, styles and tokens; the stumble is still a click on the body. The get-up through a crouch is
    gone too (no `rise` mode, no `GETUP`, `RISE` or `riseAt`); a figure caught on its feet still settles to standing
    where it is (`settle`, 0.75 s). Instead (`ragdoll/fade.ts`): once a figure that went down has lain at rest on the
    floor for `REST_S` (1 s, `puppet.ts`; or tumbled 12 s), it fades away where it lies over 0.5 s, and a fresh figure
    fades in at the room's middle over 0.6 s, waving, porcelain, the idle timer from nothing (`FADE`). On the floor the
    head keeps its brace tone and the rest goes slack (`DOWN.keep`), so it lies with the chin tucked, no head-loll
    before it goes, and comes to rest as soon as it did limp. Held up in the air longer than `HOLD_AIR_S` (4 s, unbroken;
    in the air means a drag in progress with the lowest of the body's surface more than `AIR_CLEAR`, 5 cm, above the
    floor, so dragging it along the floor never counts), it fades in the reader's grip: the scene lets go for them
    (`onLetGo`, the page's drag ends) and the figure hangs where it was held as it fades. The body, the visor, the
    skeleton and the shadow (the shadow floor's opacity) fade by one share. Fading away, presses pass through it;
    fading in, it can be taken hold of once half there; a click on a figure lying down sends it at once. Asking for
    less motion, each fade takes 0.1 s. Held, the legs are looser (`RATES.held.leg` 2.5 to 1.2, the held knees bent a
    little more), so a lifted figure's legs dangle and bend; the arms stay as they were (looser, a hard throw no longer
    went down braced). The skeleton is drawn in the keypoint palette through `SKELETON_COLORS` (`scene.ts`, a new
    optional `palette` on `three/skeleton.ts`), which it already used; the page's grey layer (`base.css`) shows it in
    greys for now. The stone is paler (`--posable-rock` 26% ink, was 42%). The tests add the fade state machine (lying
    still and braced, then out, swapped once, then in, presses refused while it goes and until half back), the
    reduced-motion swap, held up past the limit in the air against held on the floor, the unbroken air count, and that
    no way of getting up is left.
  - **Still on the floor, and the stone's loop (2026-12-05).** Black and white stays: the skeleton is still drawn in
    the keypoint palette and shown grey by the page's layer (`base.css`, untouched), and nothing in the window steps
    out of it. A figure thrown to the floor no longer twitches. Measured over ten hard throws at 60 and 144 frames/s,
    it never lay still before it faded: in the half second before, its points still moved at up to 2.5 m/s (0.66 m of
    path) and a drawn joint jumped up to 64° in a frame, with some 350 jumps over 6° a frame from a second after
    landing on. The causes, each found by instrumenting the throw: the angle clamp ran straight across ±180° (a joint
    just past one end was put at the other); the two Euler readings of a joint far outside its limits swapped from
    frame to frame; the mapper's twist reference could lie along the bone; the press back into the limits pushed
    points into the floor (a kick off it every frame) and fought the links there; the head's tone pulled the skull
    into the floor; the limbs' wobble was barely damped; and "at rest" was called on the body's middle while the limbs
    still moved. Now (`ragdoll/angles.ts`, `body.ts`, `solver.ts`, `puppet.ts`): ranges are circular and each reading
    is kept near the last frame's; the twist fades out as its reference nears the bone; on the floor the joints are no
    longer pressed back into the body (only drawn inside the limits) and never pressed into the floor; the floor
    brakes it (`DOWN.brake`, more in the last 0.5 s, `DOWN.hush`); no drawn joint turns faster than 540°/s lying; and
    it goes to sleep (a new `sleep` on the solver: every point held until a grab, a push or new positions) once still,
    at the latest 0.9 s after landing (`DOWN.latest`), then lies perfectly still for `REST_S` (1 s) and fades. After:
    no point moves and no drawn joint turns at all from sleep to the end of the fade, and no drawn jump over 6° a frame
    from a second after landing. The head keeps twice its brace tone on the floor (`DOWN.keep.head` 2), so the chin
    still ends tucked; the joint limits and the braced fall hold as before. The stone's loop: the spell's first stone
    fades in where it rests, just ahead of the right toe (`MOOD.appear`, 0.4 s, no roll-in), and it looks at it until
    the kick at 1.6 s; kicked, it flies, bounces and rolls out of the window as before; 1.3 s after it has gone, it
    rolls back in along the floor from the side it left by (`KickPlan.fromX`, `fromZ`: past that edge, from no further
    back than where it rests in the figure's frame, so never through its feet, and at most `MOOD.reach` 0.45 m further
    forward), slowing to a stop at the foot over 1.2 s, turned as far as it rolled (about the level axis across its
    way, a new `rx`, `rz` on `RockAt`); it looks 0.6 s and kicks again. The kicks still differ by the cycle's number,
    the same every time. The reader back, the stone fades where it is, from as opaque as it was (flying on if it was
    flying, stopped if it was rolling); asking for less motion, the still sad stance with the stone whole by its foot,
    no loop. The tests add a hard throw in eight directions at 60 and 144 frames/s, asleep within 1.05 s of landing
    and, over the last half second before the fade, under 1 mm of point motion in all and under 0.1° of drawn turn a
    frame; and the stone fading in at the foot, every return rolling in from the exit side to the foot, slowing,
    turned as far as it rolled and clear of the sad figure all the way, and the perk from fading in and from rolling.
- **Plugins: the cards.** Six plugins since 2026-12-05, in the author's order: Populate, Compose, Animate, Render,
  Perceive, Pose. Their names, lines, card sizes and the headline ("One figure. Six plugins.", the number written from
  the list) are in `sections/pluginsCopy.ts`, so the count cannot drift from the cards. Since 2026-12-07 (the author's
  board: "cards tiled like motif.io's 'It's time for AI to do the heavy lifting'") they are tiled cards, all playing at
  once, rather than a row of tabs over one window that showed one at a time (that row moved on by itself, one pass of
  each tab's loop, and waited 8 s after a touch: `sections/rowTimer.ts`, now deleted).
  - **After motif.** Motif's grid is two equal columns of four cards, 390 px tall: a card a shade darker than the
    page, no edge or shadow, a 20 px radius, 40 px padding, the title and a line at its top left and a square visual
    inset on its right in a 16 px radius, the card darkening a shade and its video playing under the pointer; under
    992 px one column, the cards stacking as they scroll. Taken here (`sections/plugins.css`, the `--plugins-*` tokens):
    the card a shade darker than the paper (`--paper-2`, `--paper-3` under the pointer or the focus), no edge, the
    frame's radius, the name and its line at the top, the window inset under them on the paper in a radius of its own,
    and a gap of 12 to 18 px. Not taken: the hover-to-play (every card plays while on screen), the line hidden until
    hovered (it is one line), and the stacking on a phone (a covered card would still draw).
  - **The grid, bento-style.** Three columns: Populate, Compose and Animate one each (square windows); Render the whole
    row; Perceive two (its drawing and agent log side by side, the window filling the height Pose's square gives the
    row) and Pose one. On a tablet (up to 1080 px) two columns: Populate and Compose, Animate the row (16:9), Render the
    row, Perceive and Pose (Perceive's window 4:5, its log under the drawing). On a phone (up to 720 px) one column. Each
    card's dot takes its stage's ink (`data-at`). Perceive lays itself out by its window's width, not the screen's: the
    window is a CSS container (`plugin-window`) and `perceive.css` stacks the log under 560 px of it.
  - **The windows** are the tabs' own, unchanged but always shown: `PluginsStage.tsx` gives Populate and Animate a
    stage of the story's each, playing `story/loops.ts`'s loops by time (Animate's clock in its corner), and Compose,
    Perceive, Pose and Render keep their windows (`ComposeWindow`, `PerceiveWindow`, `PoseWindow`, `RenderWindow`).
    Perceive still takes clicks, keys and pointing (its "!"s, its log, its remarks); the others play by themselves.
    Asking for less motion, each rests on its still. A screen reader hears each window by its card's line.
  - **Loading and cost.** Each scene is built once the section is three screens away (`useNear`, the build queue) and
    drawn only while its card is on screen (`loopWhileVisible` and a check of its box each frame). Until its scene is
    drawn a card shows its poster, the still it rests on when the reader asks for less motion, taken from the page
    itself (`public/posters/plugins/<id>.webp`, about 10 to 40 kB each; `node site/scripts/export_plugin_posters.mjs`
    with the dev server on 5190, headless Chrome); Compose needs none, its photo being there from the start. Six live
    scenes at once is heavy, so the two stages take turns when both are on screen, each drawing every other frame with
    its time carried over (`takesTurn`): measured on the dev server (CPU per frame, the tab throttled, so read as
    relative), a stage's frame is 4 to 8 ms, Compose's, Perceive's, Pose's and Render's 1 to 2.5 ms each; the first row
    took about 18 ms a frame with both stages drawing every frame.
  - **Turning over** (2026-12-07). Each card turns over, in 3D about its upright axis (0.7 s, `--plugins-flip-time`
    = `FLIP_MS`), to what powers it, so Under the hood can go. The rule: a click anywhere on a card's front turns it,
    except on a part that takes input of its own (Perceive's window; the Render card's whole body, its live window and
    the pane with the wipe, the style slider, the figures, the words and "Read the whole prompt", so a click that just
    misses one of its controls does not turn the card; any button, link or field: `OWN_INPUT` and `data-own-input` in
    `Plugins.tsx`). The way to it everywhere, and from the keyboard, is the small round "+" in the card's corner, a
    real button (`aria-expanded`, `aria-controls`; Enter or Space): under a pointer its words, "What powers it", slide
    out beside it as the card is pointed at; on a touch screen the "+" alone. On the back the same corner holds a "×"
    ("Back"); a click anywhere on the back, the "×" or Escape turns it back. One card is turned at a time (turning one
    turns the other back). The face turned away is `inert` and `aria-hidden`; if the focus was in the card it follows
    to the "+" or "×" of the face turned up (a click elsewhere on a card leaves it, so no ring shows where nobody used
    a key); the card's ring shows keyboard focus on either face. The two faces share one grid cell, so the card keeps
    its height (each back is written to fit inside its front, checked from 360 px to 1700 px). While the back is up
    the card's live window rests (`active` false, after the turn; `PluginsStage` took an `active` too) and it plays
    again as soon as the card turns back. Asking for less motion, the faces cross-fade (0.25 s), no turn.
    - **The back** (`pluginsCopy.ts`, each card's `back`, next to its front): the name where the front has it, one
      plain line on how it works (not the front's line again, 120 characters at most), and two to four things it runs
      on, each a mono tag over a few soft words, between hairlines at the foot of the card. The Render card sets its
      line large, the tags at its right on a wide screen. The tags are Under the hood's, each on its own plugin's card;
      Read's (IFC from Revit, IfcOpenShell, Shapely) folded into Populate's back as its first tag (Shapely in
      Perceive's "Plan visibility on Shapely"); Pose says "A jointed figure on three.js" for Under the hood's
      "mannequin.js on three.js", the site's figure being its own rig (`src/three/rig.ts`; v1's workbench used
      mannequin.js). Run, which belongs to no one card, is one quiet line under the grid (`PLUGINS_RUN`): "One plan
      model behind every plugin, served to the browser." and, in small mono capitals, Python + FastAPI · React +
      TypeScript · three.js · Vite.
    - **Under the hood is off the page** (the evening of 2026-12-07, with the author's running order "Claude's
      suggestion 2"). What it said now lives on the cards' backs and in the line under the grid (`PLUGINS_RUN`).
      Retired as Every body and the Render section were: its line is out of `ORDER` (its footer link "Under the hood"
      and its ruler mark went with it) and `'stack'` is a `RetiredKey` in `src/pages/order.ts`; `stack: Stack` and its
      import are out of `src/pages/Home.tsx`. Its files stay (`src/sections/Stack.tsx`, `stackCopy.ts`, `stack.css`,
      `tests/stack.test.ts`) and its `--stack-*` tokens; `tests/order.test.ts` checks it is off the page and its words
      still there. **To bring it back:** take `| 'stack'` out of `RetiredKey` and put it back in `SectionKey`, put
      `{ key: 'stack', marks: [mark('stack', 'Under the hood')], footer: 'Under the hood', theme: 'paper' }` in `ORDER`
      where it should stand, `import Stack from '../sections/Stack'` and `stack: Stack,` in Home.tsx, and drop the
      "takes Under the hood off the page" test in `tests/order.test.ts`.
    - **Deleting Under the hood for good.** Nothing of it is lost (`tests/plugins.test.ts`, "the backs carry Under the
      hood", checks every tag of Read and Run is said somewhere). To remove it: in `src/pages/order.ts` delete
      `| 'stack'` from `RetiredKey` (and its mention in that type's comment); delete `src/sections/Stack.tsx`,
      `stackCopy.ts` and `stack.css`; delete `tests/stack.test.ts`; in `tests/plugins.test.ts` delete the
      `describe('the backs carry Under the hood', …)` block and its `STACK_COPY` import; in `tests/order.test.ts`
      delete the "takes Under the hood off the page" test and its `STACK_COPY` import; in `src/styles/tokens.css`
      delete the "Under the hood" block (the `--stack-*` tokens); in this README delete the Under the hood entry, this
      bullet and the one above, and its name in the page's order (Pages). Then `npx tsc -b`, `npx oxlint src`,
      `npx vitest run`.
- **Plugins: Pose.** The Pose card's window (`sections/PoseWindow.tsx`, `src/pose/`) shows one porcelain mannequin
  with two plain plaster plinth blocks, after the user's reference of glazed mannequins posed on blocks: a seat block
  behind where it stands and a low step in front, to its left (`pose/scene.ts`). Its glaze, glossier than the satin
  porcelain (a clear coat, a studio of softboxes for it to reflect, so its highlights are crisp streaks), was this
  window's own and is every figure's since 2026-12-04 (see The figures' finish, below). Under it, concentric
  rings and spokes on the
  floor, fading into the paper. Through it, its skeleton (`pose/joints.ts`): the rig's own bones, the trunk's heavier
  than the limbs', and a dot on every joint, as v1 draws each joint that can be posed as a black ball on the white
  mannequin (`web/src/mannequin/figure.ts`, ADR 0081). The page is black and white, so a side is told by fill: the
  figure's left joints are filled ink dots, its right ones hollow ink rings, the waist, neck and head a ring round a
  dot; each sits in a thin paper halo, and the joint being posed has the stronger dot, larger with a ring round it. It
  is posed by v1's spherical gumball (ADR 0079, 0081), drawn again as v1 draws it (`pose/gumball.ts`, after
  `web/src/mannequin/poser.ts` and `web/src/rings.ts`): a faint grey sphere and outline, the joint's own red, green
  and blue axis rings, the sphere hiding their far halves, the amber spin ring outside, a set size on screen, drawn
  over the figure; the ring held twice as thick and the others faint, a knee's rings besides its bend faint too; the
  part it is on, and the parts it carries, in a light touch of v1's blue tint. The gumball goes from joint to joint,
  and on each the ring lights and the joint turns along it (`pose/moves.ts`): the right shoulder and then the left
  put the arms out into a T-pose; the right knee bends to sit on the block; the spine leans forward, elbows on the
  thighs and hands together; the right hip raises the leg, the foot forward; the left knee stands the figure up; the
  left hip lifts the foot onto the step, the left elbow on that knee, the right hand at the chin; then the gumball goes,
  the pose holds, and the figure steps down to standing, one pass in 18 s (seven moves where the old loop had five),
  the camera drifting slowly round it. The legs are solved to where the feet stand, so a foot stays planted on the
  floor or the step unless it steps or is raised; seated, the pelvis rests on the seat's top; no part passes through
  a block; every angle stays within the rig's joint limits (`three/poses.ts` `LIMITS`, v1's for the trunk, neck,
  head, elbows and knees). It plays by itself and takes no input, and the stage under it rests; asking for less
  motion, it holds the figure seated, the gumball on the right hip, the leg on its way up. The tests check the
  timeline, the limits, the feet, the seat, the blocks and the reference's poses against the rig, and the dots' sides
  (`tests/pose.test.ts`).
  Until 2026-12-02 the Pose tab played the close, tilted view over Central Waiting that Animate now shows.
- **Plugins: Compose.** The sixth plugin, a proposal drawn as one (the author's decision, 2026-12-05; brief §0b):
  figures set into a photo, a render or a sketch at their real depth, behind whatever stands in front of them. The
  card's window (`sections/ComposeWindow.tsx`, `src/compose/`) is a photo of the Temple of Apollo at Side, its own
  portrait shape (819 x 1024) laid in the window's middle on the paper like a mounted print, and one porcelain
  mannequin walking into it (`three/lay.ts`'s glazed parts, toned a little warmer and darker than the studio's, so it
  sits in the evening light).
  - **The picture read by hand.** Every outline is traced by hand in the picture's own pixels (`compose/masks.ts`):
    the ground to the shore, then far (the wall, the entablature, the five columns, the far drums), middle (the drum,
    the stones, the drum stack, the broken column) and near (the carved pedestal and the four stones of the rubble in
    front). Each carries the row of the picture its foot stands on, its depth: a figure whose feet stand on a higher
    row than a thing's foot is behind it. Nothing in the picture is found by a program; on the page the outlines are
    simply drawn in, one by one, and each layer named small in mono (Far, Middle, Near, and the Horizon's dashed
    line), with no word for how they were made.
  - **The camera matched to the photo by hand** (`compose/picture.ts`): a level pinhole camera, the horizon at row
    518 (the sea's line), the eye 3.4 m over the ground (a hand-set guess, consistent with the photo) and a focal
    length of 1000 px; a row of the ground is then a distance, d = 1000 x 3.4 / (row - 518), and a size, (row - 518) /
    3.4 px a metre. It was checked on the stones: the column bases' plinths come out about 0.6 m high and the shafts
    about 0.85 m across at both rows 668 and 815. The three.js camera is this camera exactly
    (`setViewOffset` puts the horizon on row 518), so a figure drawn by it stands where the photo's floor is.
  - **Hidden behind what is in front.** The figure is drawn over the photo, and then each outline nearer than its
    feet is drawn again from the photo's own pixels over it, so a column hides it as the column would. It casts no shadow on the ground (the author, 2026-12-05: the
    contact shadow and the setting sun's cast shadow were taken out); the low sun only lights it.
  - **The loop** (`compose/motion.ts`, one pass 24.7 s, its hold): the ground and each outline drawn in (from 0.25 s,
    one every 0.16 s); the still frames of the figure along its way come up faint, a chronophotograph of eight frames
    (`GHOST_TIMES`: six along the way in, one resting, one walking out), each hidden behind what is nearer just as the
    live figure is; the live figure walks in from off the picture's right in front of the colonnade (15.2 m at 1.35
    m/s), behind the drums (its legs hidden), behind the broken column (wholly hidden), forward past the pedestal,
    turns to the camera at the rubble, sits back on it (seat 0.3 m), leans forward to rest, breathes, stands and walks
    out right (5.5 m). It slows to a stop and gets going again over 0.9 m, so its speed never jumps. Once it has gone
    the frames and the outlines fade and the loop starts again on the bare photo, so its last frame and its first are
    the same picture. Asking for less motion, it holds the chronophotograph whole with the figure resting on the rubble
    (`STILL_T`).
  - **Motion by key poses, as NVIDIA's MotionBricks makes it** (SIGGRAPH 2026; named here and in code comments only,
    never on the page): a few target poses, the motion between them filled in. The walk is the site's own gait
    (`three/gait.ts`, feet planted where they land, `walkPose` arms), as every walking figure on the site walks;
    arriving, turning, sitting, leaning, resting and standing are blends between keys of the pose library (standing,
    seated, seated leaning forward: `pose/moves.ts`, the legs solved to where the feet stand).
  - **How it is drawn** (`compose/scene.ts`): the chronophotograph is laid once for each size into a plate (a render
    target), the photo and then each frame from the farthest to the nearest, each drawn alone and laid on faint
    (premultiplied, 26%), with what stands in front of it drawn back from the photo; between the page's frames
    (`pacer`), so laying it never holds a scroll. Each frame of the loop then draws the photo, the plate, the live
    figure and the masks in front of it. The photo itself is an `<img>` under the canvas from the moment the section
    comes near, so the window is never empty while the scene is built (`WARM_SCREENS`, `useNear`); the renderer keeps
    its pixel ratio (`syncPixelRatio` before `setSize`, `watchSize`) and stops off screen. It plays by itself and takes
    no input, and the stage under it rests.
  - The tests (`tests/compose.test.ts`) check the camera's round trip and the bases' sizes, every outline inside the
    picture with an area and the layers' depths in order, the ways starting and ending off the picture, the timeline in
    order, a seamless wrap (off the picture, no frames, no outlines and the same pose at both ends), smoothness at
    60 frames/s, the rig's joint limits, the seat, the figure hidden behind the broken column and never behind a far
    thing, the plugins' order and count and the headline, and the words.
- **Plugins: Perceive.** The Perceive card's window (`sections/PerceiveWindow.tsx`, `src/perceive/`) draws Central
  Waiting by the front desk as an axonometric, with five perceptants, a "!" over each head, each placed for what its
  view says that the plan alone does not (decided 2026-12-03; until then seven of the story's cast, most of them
  facing the same way): the nurse behind the front desk faces its wall 1.1 m away; an older person with a cane 2.5 m
  from her, on the room side of that wall, sees 86% of the waiting room's floor; a child crouched at the mouth of the
  corridor has walls within 2 m over 62% of its view and sees 2% of the room it is in; a wheelchair user by the
  benches faces the entrance, the room's one view out, and it is 6% of the view; a teenager at the room's east end
  faces west, a view 33.1 m long. Only the nurse is the story's (its nurse example); the other four are not its cast.
  The camera is the one the window always had. The agent log beside the drawing is one line per perceptant: a small
  mark of its field of view (the floor it sees and its line of sight, turned as the drawing is, on one log scale for
  all five, `perceive/sight.ts`), who and where it is, its eye height, and the remark it was placed for, in v1's own
  phrase. Choosing one, by its "!" or its line, draws its field of view as the story does, the others fading back,
  and opens its line to its other remarks, each with a small meter of its number (display only; the phrase states
  it). On a phone each line keeps only the remark it was placed for, so more of the log fits. Pointing at a remark
  draws what its number counts: the line of sight, the bearings that reach outside, the
  walls within 2.0 m, the room's floor and the part of it seen; pressing it keeps that drawn. Left alone it moves on
  to the next every 3.2 s (`perceive/cycle.ts`), a line under the open one and a ring round its "!" filling as it
  goes, and waits while the pointer is over it; the first click, tap or key stops it (until 2026-12-07 the row of tabs
  waited with it, and moved on once all five had been shown). `scripts/export_perceptants.py` runs v1's Sense step in-process (what the workbench's `/api/view`
  and `/api/reports` run) from each one's posed head, the nurse from the story's example eyes, into
  `public/data/perceptants.json`, with each reading's `detail` and the remark each one leads with; the tests check
  each body's clearance of the walls and the furniture, its eyes against the rig, that they face four ways, and the
  log's marks (`tests/perceive.test.ts`). The scene is its own (`perceive/scene.ts`), built with the story's plan,
  crowd and field-of-view builders.
- **Plugins: Animate.** The Animate card (`story/loops.ts`, `sections/PluginsStage.tsx`) shows the close, tilted view over Central Waiting, the
  walls up and the bodies in porcelain, the camera swaying slowly round them, with the clinic's afternoon played out
  in it: people arrive and leave by the hour as the story's Animate chapter has them, and the walkers keep to v1's
  routes at their own pace. The clock in the corner shows 13:30 to 16:30, the busiest three hours in this view (27 to
  37 people in the shot, every walker out), at 10 clock minutes a second over an 18 s pass; a paper-coloured curtain
  hides the jump from 16:30 back to 13:30. Asking for less motion, it holds 15:00. Decided 2026-12-02: this view was
  the Pose tab's until then (with the bodies x-rayed to their skeletons, dropped here), and the top-down day loop
  Animate played before it (06:40 to midnight in 14 s, wrapping under a night curtain) is retired. The tests check the
  hours, the rate, the hold and that it repeats (`tests/loops.test.ts`).
- **Plugins: Render.** The Render card's live window (`sections/RenderWindow.tsx`, `src/render/`) is v1's live demo again:
  its Swiss flat seen straight down (an orthographic camera), drawn as the site draws a plan, and the household its
  brief names, standing where the demo places them (`HOUSEHOLD_AT`) as porcelain mannequins, each in the pose v1's
  brief reader gives it, posed to lie on its render (`poseAs`, `standOf`): v1's joint directions carried over to the
  site's rig for the chest, head and legs, each hand reaching for v1's wrist (a centimetre toward the middle, as the
  renders draw it), the hips over v1's, and a small correction per person measured on its render (`adjust` in
  household.json, written by `export_household.py` with why; a raised hand may also be bent at the wrist, as the
  renders hold it). Hands and feet land within 7.5 cm of v1's; seen from above, each mannequin covers its render's
  outline by 0.77 to 0.90 (overlap over union; 0.53 to 0.71 before, decided 2026-12-03). Each turns into the render v1's Render stage made of it, laid as v1 lays it: a square 2 x half
  on a side, on the figure's spot, its top the figure's front. It plays by itself and takes no input, nothing casts a
  shadow and nothing in it is named (all decided 2026-12-02). One 15 s pass, the tab's hold (`render/wipe.ts`, decided
  2026-12-03; it replaced a loop that closed in on the household and swept one line between mannequins and renders,
  which in black and white read as grey people either side): the paper lifts off a close-up of the first mannequin;
  each figure is rendered in turn as an image model makes an image, grain spreading over the mannequin (which draws in
  a little and goes) and then resolving in 12 steps, coarse to fine, into v1's render, a thin ring round it counting
  the steps, the camera close on each (`closeOf`: the figure's square a little under half the picture) and hopping
  between them with van Wijk and Nuij's smooth zoom and pan (`hop`), each render quicker than the last (2.2 s to
  1.4 s); the camera opens out over the four it ends among (`groupOf`; the first, standing apart, is restyled off the
  picture) and a line sweeps them from the renders to the sketch, the outline and the poché (the Render section's
  looks, below), one way, back and one way again, 0.45 s each with short holds; out to the whole flat, all five in
  poché, held; the paper closes over it at the wrap. Nothing in it is made by an image model: the grain is a fixed hash
  and the steps are the render's own mipmaps, blurred less each step (`render/scene.ts`); the drawn looks are the
  three PNGs per figure, packed into one texture's channels (`render/looks.ts`), the sketch and the outline on the
  floor's white inside the poché's silhouette and their ink held at a least weight when drawn small. Asking for less
  motion, it holds still over the four, every figure rendered, the renders left of the line and the poché right of it.
  `scripts/export_household.py` runs v1 in-process for the plan and v1's own TypeScript under Node for the rest
  (`scripts/v1_household.mjs`: the demo script, the brief reader, each mannequin posed), finds each render by v1's own
  cache key, and writes `public/data/household.json`. The tests work the keys out again and check the placements,
  notes and poses against v1's source, and the timeline, the close frames and the hops (`tests/render.test.ts`). The
  story's Render chapter is unchanged.
- **The Render card** (the Render section until 2026-12-07, folded into the Plugins' Render card at the author's
  board: "remove this card and integrate what it shows into the Render plugin part"). The card is the large tile, the
  grid's whole row: under its name and line, the household's live window (`RenderWindow`) on the left and, on the
  right, the section's headline as the pane's own ("Two pictures and a few words. Nothing else reaches the image
  model.", `RENDER_SENT` in `pluginsCopy.ts`) over its panel, `RenderSent` in `sections/RenderPrompt.tsx`: the wipe and
  the style slider (a row under the picture in the card, `row`), the three figures as faces over their names, the
  words, and the whole prompt behind its button, all a size smaller than the section set them. A larger tile was
  chosen over a card that opens or a row of details under it: the point (only the posed figure's two pictures and a few
  words reach the image model, never the drawing) stays in view beside the plugin at work, with nothing to open. Under
  900 px the panel is one column, the figures first; on a phone the card runs long (about 1500 px at 390). The panel
  shows what v1's Render stage told the image model about three of the household's figures: the posed mannequin from straight above wiped across to the person
  that came back, the parts the prompt places as dots, and the words written for the figure, the whole prompt behind
  a button (`scripts/export_render_prompts.py`, `public/data/render_prompts.json`). The mannequin is the site's lay
  figure, not the picture v1 sent (v1's own mannequin on green, `<key>.ref1.png`, shown until 2026-12-03): posed as
  the Render window poses it on the same render and drawn in the render's own square on the section's paper
  (`scripts/export_prompt_mannequins.mjs`, `public/renders/lay/`: a dev-only page, `scripts/prompt_mannequins.html`,
  drawn in headless Chrome; `node site/scripts/export_prompt_mannequins.mjs` with the dev server on 5190). From
  above it overlaps the render's person by 0.90, 0.82 and 0.81 (v1's mannequin as sent: 0.85, 0.71, 0.73). Each dot
  sits where its part is on that mannequin (a head, hand or foot at the middle of what is seen of it from above, an
  elbow at its joint) and so on the person; the chips keep the positions the prompt gave
  (`tests/prompt_mannequins.test.ts`). A
  slider beside the picture (a row under it on a phone) shows the person as v1 rendered it, or as a sketch, an outline
  or a poché; the wipe and the dots stay put, and the style stays when another figure is picked. Those three are not
  made by the image model: v1's prompt asks for one photorealistic person, and `scripts/export_render_styles.py` draws
  them from each render by a fixed filter, the same images every run (the poché is the render's silhouette filled with
  ink; the outline is its edge, with thinner lines where its few colour regions meet; the sketch is the pencil filter,
  with hatching over the darker tones and edge strokes jittered from a fixed seed), each the render's own size, into
  `public/renders/styles/`, for these figures and for the household of the Plugins' Render card's live window:
  `python -m uv run python site/scripts/export_render_styles.py` from the repo root. The tests check every figure has
  all three (`tests/render_styles.test.ts`).
- **The walk-through** (added 2026-12-06; revised the same day: Rhino's Gumball, no cane, prints without outline,
  the large view from the eyes and its look round). `sections/WalkThrough.tsx` (`#walk`, ruler "Walk-through", no
  footer link, as Render has none), after Posable and before Values (since the evening of 2026-12-07; that afternoon
  after the story; before that after Plugins and before the Render section, and until then right after Render and
  before the showcase): "Send it somewhere." with
  "It walks there, and tells you what it saw." soft, a lead line, the plugins it draws on as quiet labels (Pose · the
  drag, Animate · the walk, Perceive · what it sees), one framed window and three lines under it (`walkCopy.ts`). It
  is a feature, not a seventh plugin: the Plugins row stays at six and its words are unchanged (`tests/walk.test.ts`
  holds both). A loop only, nothing to drag. In the Perceive window's axonometric of Central Waiting (its VIEW, the
  walls to the plan's cut, the furniture in place), framed round the three routes and the start, the older person
  stands, without a cane. Rhino's Gumball (Rhino 7 and 8; `walk/gumball.ts`) comes up at its feet, drawn in the scene
  over everything (no depth test, drawn last) and kept about one size an arrow on the screen as Rhino keeps it (12.5%
  of the picture's width, 72 to 150 px, 0.45 to 2.2 m; about 150 px on a desktop): from a small white ball with a dark
  edge, an arrow for each axis with a modest cone head (X red, Y green, Z blue), a quarter-circle rotation arc for each
  axis between the other two in its colour, clear of the shafts and inside the heads, a small scale box on each shaft
  just inside its head, and the floor's planar square (between X and Y, in Z's blue), the one of Rhino's three squares
  the loop takes, so nothing crowds the middle. Every line is a tube of one weight (the shafts', the arcs'), so it
  antialiases and keeps its weight, and every part lies on a thin halo of the paper (`--walk-gumball-halo`), so where
  one crosses another or a wall it is broken cleanly. Turned for the camera (Rhino's gumball aligned to the object):
  `walk/motion.ts` `gumYaw` searches the turn about Z, by the degree, at which it reads most open from the Perceive
  window's VIEW (`gumOpen`: the least angle on the screen between two arrows, plus the least by which two fall short
  of opposite, where the arc between them would be seen edge-on), which is Z straight up and X and Y one each side of
  straight down, X to the left (on the screen X at 220°, Y at 320°, Z at 90°: 99° to 130° apart). The camera does not
  move, so all three sends take the same turn. A drawn cursor works it as a Rhino user would: onto a handle, which
  lights (Rhino's yellow), is drawn over the rest and outlined in a thin dark line (`--walk-gumball-line`), so it
  reads in grey too, where the yellow is a light grey, while every other part dims to 35% (the middle stays); pressed
  and dragged. An arrow moves the gumball along its own axis only, as far as the way to the stop runs along it: the
  first send drags the x arrow 4.9 m out (down and left on the screen, past the front desk's wall), then the y arrow
  1.5 m back, the gumball and a faint preview of the figure (0.3, near Compose's ghosts) going with each drag, landing
  exactly on the stop; then the cursor takes the Z arc and turns it to the way the figure is to face there, the
  preview turning with it, and lets go. While the arc is turned it travels round with the cursor over a faint fan of
  the angle swept, and the arrows stay where they were (turned with it, two of them would come to lie over the Z arrow
  on the screen). The next two sends drag the floor's planar square (X and Y at once), then turn the arc. The preview
  stays until the figure has walked into it. Its footprints are laid on the floor one after another, left and right;
  it turns, walks them and stops, turning as the preview faced. At the first stop the view from its eyes opens over the
  drawing: it grows from where the figure stands to 90% of the window each way, in its middle, rounded, over a scrim
  of the paper (0.72) through which the plan still shows round it, with v1's phrase and "Through its eyes · eyes
  1.48 m" inside its foot. The cursor then presses in it and drags left, right, up and down, and the camera turns with
  it (35° left, 35° right, back, 20° up, 20° down, back, eased), an arrow hint at each edge lit as it turns that way
  (on a phone the hints gather in a small cross at the view's right, and the caption runs across its foot); then it
  closes back into the figure. The second and third stops show their tags only, for pace. Each stop gets a short tag
  stating its number (hidden while the view is open), and as the figure is sent on it leaves a ghost there (Compose's
  `GHOST_ALPHA`, 0.26, drawn in the scene: each body's depth first, then its colour where it is nearest, so a ghost is
  one faint surface hidden by the walls as the live figure is). At the last stop the figure fades into its ghost, the
  drawing holds (three ghosts, every print, three tags) and a paper curtain closes over the wrap. Asked for less
  motion, that last frame is shown still, the view from the eyes not opened.
  - **The loop's timing** (`walk/motion.ts`, `timeline`): about 33.6 s. Send 1 (5.17 m): gumball up at 0.3 s, the x
    arrow lit at 0.75 s and dragged 0.95 to 1.65 s, the y arrow 2.0 to 2.5 s, the Z arc turned 2.85 to 3.6 s, prints
    laid 3.75 to 4.55 s, turn out, walking 4.75 to 9.85 s, turned by 10.4 s; the view from its eyes opens at 10.5 s
    (grown by 11.0 s), is looked round 11.55 to 15.15 s and has closed by 15.8 s. Send 2 (4.50 m): gumball at 15.9 s,
    the planar square 16.5 to 17.1 s, the arc to 18.0 s, walking 18.85 to 23.45 s, there by 24.0 s. Send 3 (3.44 m):
    gumball at 24.25 s, square 24.85 to 25.35 s, arc to 26.15 s, walking 27.0 to 30.7 s, there by 31.25 s; from 31.55 s
    it fades into its ghost over 0.5 s, the drawing holds 1.1 s, the curtain closes over the last 0.45 s and opens over
    the first 0.5 s. The three routes alone are 13.1 m, about 12.5 s of walking at the pace used (1.2 m/s, not stated
    on the page; easing in and out over 0.5 m at each end); the gumball's drags, the view from the eyes (5.3 s with its
    look round) and the stops take the rest. The test holds a pass under 34 s.
  - **No cane here.** The section's figure is the Perceive window's older person, drawn without its cane (the author,
    2026-12-06): it stands in the plain pose (`walk/motion.ts` `WALK_POSE`, poses.ts `stand`) and walks the ordinary
    gait (`walkPose` with the arms swinging their full 20°, the pelvis pitched 1°). crowd.ts draws an older person's
    cane while it stands in `cane` or is marked walking, so this figure, its ghosts and its preview stand in `stand`
    and are never marked walking (`bareFigure`, `poseFigure`; its walk is posed here); the older person elsewhere on
    the site (the Perceive window, the story) keeps its cane. The tests check its crowd draws no cane standing or
    walking. The view from its eyes and v1's readings keep the eyes they were exported with, the Perceive window's for
    this body in its `cane` pose (1.477 m, the head looking about 17° down); in the plain pose the rig's eyes would be
    1.508 m up and 8 cm further back. The numbers are left as v1 gave them.
  - **Every print under its foot, by construction.** The figure walks with the site's gait (`three/gait.ts`: `walkPose`
    for the arms and trunk), its cycle advanced by the distance walked over `strideFor`'s stride. Each foot is then
    set where the gait puts it measured along v1's route rather than straight ahead of the body (`Walker.walkSpec`):
    the foot's distance along the route by a new, additive `shift` argument to `Gait.legs` (metres forward per foot;
    none by default, so every other walker is unchanged), its distance across by the hip's abduction and its turn by
    the hip's twist, each measured on the rig and corrected three times, so a planted foot stays put where the way
    bends. A print is where that foot stands flat (the middle of its flat stance), for every step walked wholly in the
    stride (it eases from standing into the walk over 0.45 m at each end, `mixSpec`); at each stop two more prints are
    its standing feet. Tested: every print within 1 cm of its foot's sole all the while that foot is flat, the standing
    feet on the stop's two prints, the prints laid before they are walked and landed on in order. The prints are one
    mesh (each print's times in its vertices, one uniform a frame), a fill only, no outline: faint as it is laid (0.16),
    strong as its foot lands (0.62), settling after (0.42); its colour is `--walk-print`, a plain hex the drawing reads
    once.
  - **Where every number comes from.** `scripts/export_walk.py` runs v1 in-process (no API, nothing downloaded, no image
    provider): `server.walk_along` for each route (v1's /api/walk, ADR 0151, 0152; the older person's body radius 0.2286
    m, the clinic's 0.1016 m grid, nobody else in the room), each from where the last one stopped, and `_look`,
    `standpoint` and `report` at each stop for the view and v1's Sense readings and phrases (ADR 0087, 0089), with the
    Perceive window's eyes for this body in its cane pose (`export_perceptants.py` EYES: 1.477 m; see No cane here). The
    designer's stops (decided 2026-12-06): start (-7.4, 31.2) facing west; 1, in front of the front desk (-12.4, 29.95)
    facing north into the room (0.55 m further from the wall than the Perceive window's spot for this body, so its feet
    and prints are not hidden behind the wall from the drawing's view; there v1 gives 82% of the room's floor, not that
    window's 86%); 2, the mouth of the corridor (-8.45, 28.45) facing south; 3, the end of the benches (-9.5, 31.72)
    facing east. The tags are fixed templates stating v1's number: "Sees 82% of the room's floor" (Floor seen's room
    share), "Walls within 2.0 m: 47% of its view" (Enclosure), "Sees outside: 3% of its view" (View out); the view's
    caption is v1's own phrase, "Sees most of the Central waiting's floor (82%, 269.0 m² of floor in all)". The designer
    chooses every stop and heading; nothing on the page says why the figure goes (ADR 0015, 0006). Information lost:
    v1's routes go round the drawing's furniture, but its sight does not see it (it reads the stripped plan,
    `server._vision_ctx`), so a bench never blocks a view in these numbers; the section draws the furniture all the
    same. The steps and the pace are the site's, not v1's.
  - Built once the section comes near (`useNear`), a build step at a time behind the page's others (`queued`,
    `prebuild`, `bodiesReady`, `warm`), drawn only while on screen (`loopWhileVisible`), at up to 1.75 device px a CSS
    px following the page's zoom (`syncPixelRatio` before every `setSize`, `watchSize`). The figure's pose is made into
    the same objects each frame; the gumball is set by its transform, its handles' colours and strengths only while the
    lit one or its strength changes, and the arc's fan by writing its points in place; the cursor (SVG, in px), the tags (projected as Perceive's pins are) and the view's frame (sized once a
    size, grown by a transform) are set by attribute. The view from the eyes is drawn into a target the size of its open
    box in device px (so it is sharp at its size, at any zoom), again only while it turns, and laid into the canvas with
    the scrim; for it the walls, furniture and floor take their own tones (`--walk-eye-wall`, `-furniture`, `-floor`,
    `-sky`), so white walls and benches no longer vanish on a white floor. Colours and measures are the `--walk-*`
    tokens in `styles/tokens.css`, greyscale but for the gumball (under the page's grey layer for now). In development
    only, `window.__walkAt = <s>` holds a moment for a look.
- **How it works** (added 2026-12-05). `sections/HowItWorks.tsx` (`#how`), after Snaptrude's "How it works": the
  heading and a subtitle, "From a brief to a populated drawing.", a button at the right, then three equal cards, each a
  picture over its numbered step (words in `howCopy.ts`, held to what the page may say by `tests/how.test.ts`). It sits
  after the showcase and just before the story, the short answer before the long one (since the evening of
  2026-12-07; that afternoon after Posable, its three steps put together once each had been seen; before that between
  the title band and the story); the debug ruler and the footer list it. 1, Describe the brief: the opening's brief box drawn still, with the clinic's brief in it. 2, Populate: a
  piece of the clinic's plan (Central Waiting and Reception) drawn as SVG from `public/data/clinic.json`, v1's
  suitability field (`field.png`) faintly under it and the figures Populate placed there (`cast.placed`, the export's
  staging of its body centres) seen from above at their size, landing likeliest first as the cards come in. 3, Choose
  a style: one of v1's renders (the parent cooking) beside its sketch and poché (`public/renders/styles/`, the fixed
  filter of `renderStyles.ts`), the sketch marked as chosen. The button, "Write a brief", scrolls back to the opening
  and puts the reader in its brief box, the one thing on the page they can try (there is no product to sign up for).
  Light, on the paper: the poché is ink and the renders are cut out for paper. Its colours are the `--how-*` tokens in
  `styles/tokens.css`; the cards take the `--frame-*` tokens; on a narrow screen the cards stack.
- **Questions, answered** (added 2026-12-05). `sections/Faq.tsx` (`#faq`, footer "FAQ"): ten questions (ten at first,
  six once the author cut four the same day: activity, bodies, sight, how good the placements are; then the picture
  question, and three more added 2026-12-06, the author's ask: "Who is it for?" first, "How do you know it's right?" after where people go, "What happens to my
  drawings?" after the AI question) a funding panel, a jury, a practitioner and a sceptic ask first, each answered in one to three sentences that say only
  what the project documents (`faqCopy.ts`, the ADR or brief section behind each noted beside it; held to what the page
  may say by `tests/faq.test.ts`). After Snaptrude's FAQ (looked at 2026-12-05): the heading in a column at the left
  ("FAQ" over "Questions, answered."), held in view while the list scrolls, and the questions at the right between
  hairlines, each a button with a + in a ring that turns to a −; as many open at once as the reader likes, as Motif's
  and Snaptrude's both do. Motif sets its ten in one centred column under "FAQs", each with a chevron in a ring;
  Snaptrude its four under a two-line heading at the left, a + at each question's start turning to a ×. An answer
  opens to its own height (a grid row from 0fr to 1fr, 0.45 s; at once when less motion is asked for) and is hidden
  from a screen reader while shut; each question is a button in a heading (`aria-expanded`, `aria-controls`), so Tab
  and Enter or Space work it. It comes after The system and before the closing question (since the evening of 2026-12-07;
  that morning after the closing question, with The system, as an appendix; until then after Values and before the
  closing question). Its colours are the `--faq-*` tokens.
- **Populated with Figurant, the showcase** (added 2026-12-05 as "Drawn with Figurant.", retitled 2026-12-06). `sections/Showcase.tsx` (`#showcase`, footer
  "Showcase"), after Rayon's "Made by interior designers with Rayon.": a centred heading and one line, no button
  (there is no gallery page yet), over one row of drawings at one height that runs off both edges of the window and
  drifts leftwards at 24 px/s, forever. Its eight drawings are all real (below): the four black placeholders it
  started with (a clinic plan, two upright details, a sheet of poses) were taken out the same day, the author content
  with the eight. The list is `SHOWCASE_ITEMS` in `showcaseCopy.ts` (an id, a kind of plan / section / detail / render
  / sheet, an alt, its `w` : `h`, and its `src`, a file in `public/`, drawn lazily, cropped to fill); an item without
  a `src` still draws as a black placeholder marked with its kind, for planning a slot. The row is one track moved by a transform each frame,
  the drawings two or more times over and wrapped every copy's width, so the loop has no seam; the copies after the
  first are hidden from a screen reader. A press holds it, a drag scrubs it either way, and a fling glides out and
  eases back into the drift (`showcaseDrift.ts`, the pure maths, held by `tests/showcase.test.ts`); a drag never
  fires a click. A touch swipes it sideways and still scrolls the page (`touch-action: pan-y`). It rests while a
  mouse is over it, while the keyboard is on it (the left and right arrows move it 280 px) and while it is off the
  screen; with less motion asked for it never drifts but still drags. Placed after Render and before Where it works (before The system until 2026-12-07):
  by then a figure has been placed, posed and drawn, and the row shows how many more there are. Its colours and
  sizes are the `--showcase-*` tokens (340 px tall on a wide screen, 210 on a phone; corners 4 px, crisp sheets
  rather than the frames' radius).
  - The enlarged drawing (2026-12-05, the author's ask). For most of that day a wheel or a trackpad over the strip
    moved it sideways instead of the page; the author then asked for the strip back as it was, so the wheel scrolls
    the page everywhere again and only a click and a drag (or a touch's swipe, or the arrow keys) move the strip
    (`tests/showcase.test.ts` holds that the strip listens for no wheel). The cursor stays the ordinary arrow over the
    strip and its drawings, the closed hand only during a drag. A click on a drawing (never a
    drag, past the 5 px slop) or Enter on it opens it large: `ShowcaseLightbox`, a dialog (`aria-modal`, named by the
    drawing's alt) in a portal at the body, at z 75, over the nav and the manifesto and under the grey layer (z 80,
    so it stays greyscale) and the debug ruler. It grows out of its exact place in the strip (a FLIP on transform:
    measured where it stands and where it will stand, 500 ms on `cubic-bezier(0.25, 0.8, 0.25, 1)`) over a light scrim
    (ink at 38%) fading in, at its own proportions within 62 x 64% of the window and never past its natural size, so
    the page stays in sight around it (the author, 2026-12-05: at 92 x 86% over ink at 90% the site felt forgotten);
    the close button is a filled ink disc; the strip's copy is hidden while it is out. A click
    anywhere, Esc or the close button shrinks it back (440 ms) into the copy in sight, measured as it closes (the
    strip is held while it is open, so it has not moved), or fades it if none is in sight. The left and right arrows
    cross to the drawing before or after (340 ms, a 36 px slide and crossfade). The page under it does not scroll
    (the root's overflow hidden, its scrollbar's room kept by `scrollbar-gutter: stable`, so nothing shifts), Tab
    stays on the close button, and the keyboard goes back to the drawing in the strip on closing. With less motion
    asked for, it only fades (160 ms). Only the first copy's drawings are buttons (Tab reaches each, and the strip
    glides to bring a focused one into view: the strip clips, `overflow: clip`, and never scrolls); the copies are
    hidden from a screen reader and only clickable. The cursor is `zoom-in` over a drawing, `grabbing` while
    dragging, `zoom-out` over the open one. No caption: the Hof des Gastes credit stays the enlarged picture's
    `title` and the end of its alt. The FLIP and fit maths are `fitLightbox` and `flipFrom`; the scrim, shadow and
    close button are the `--showcase-scrim` and `--showcase-lb-*` tokens.
  - The first real drawings (2026-12-05): four archive sheets, cropped to the drawing (titles, border text and
    frames left out), brought to one light paper and ink, with the site's own lay figure set into them, in
    `public/showcase/` (800 px tall, JPEG): `auditorium.jpg`, the Auditorium Building's lower floors in section
    (HABS IL-1007, sheet 43, Historic American Buildings Survey, Library of Congress); `garnier.jpg`, Charles
    Garnier's section through the Opéra's grand staircase (Bibliothèque nationale de France, via Wikimedia Commons);
    `rijks.jpg`, the Rijksmuseum's "Perspectivische doorsnede" cut open (Rijksmuseum, RP-F-00-2469, Public Domain
    Mark); `letarouilly.jpg`, the courtyard of the Sapienza in perspective (Paul Letarouilly, Édifices de Rome
    moderne, via the Internet Archive). The figures are no image model's: each is the lay figure (`three/crowd.ts`)
    posed from the library's poses, its feet set on treads and its hands on rails by `scripts/pose_solve.mjs`
    (inside `LIMITS`), drawn from the drawing's own eye height and side (a section at the sheet's scale; a
    perspective at its horizon, sized by the drawing's own figures) by `scripts/showcase_figures.html` /
    `showcase_figures.ts` in a headless Chrome (`scripts/export_showcase_figures.mjs`, the dev server running), then
    inked (outline, folds, a shaded fill; line for the line drawings, a wash for the tonal ones), masked behind
    balustrades, shadowed and laid in by `scripts/showcase_composite.py` from a layout of each figure's pose, floor
    point, scale and view.
  - Four more, and two tighter (2026-12-05, the same day): `garnier.jpg` and `rijks.jpg` cropped closer, to the
    staircase and to the galleries over the passage, so their figures read at the strip's height. Two plans, their
    figures drawn from straight above (el 90) in line, at the sheet's scale: `hantz.jpg`, the Hantz House's first
    floor (HABS AR-54, sheet 4, Historic American Buildings Survey, Library of Congress, via Wikimedia Commons), room
    names, section marks and dimensions taken off and the floor's boards carried through; `farnsworth.jpg`, the
    Farnsworth House (HABS IL-1150, sheet 3, Historic American Buildings Survey, Library of Congress, via Wikimedia
    Commons), its labels, dimensions, title and north arrow taken off and its faint lines strengthened. Two renders,
    greyscale: `felsenau.jpg`, the Felsenau cycle underpass (Marte.Marte Architekten, CC0, via Wikimedia Commons),
    its figures in the `shade` style, lit as the render is (`key`) and casting its cyclist's shadow; `herzog.jpg`,
    Herzogarchitektur, Hof des Gastes (2020), CC BY-SA 4.0, via Wikimedia Commons; with figures added, in the `flat`
    style, cut out as a collage's figures are. That image with its figures is shared under CC BY-SA 4.0 too; its
    item carries a `credit` (`showcaseCopy.ts`), the picture's hover title and the end of its alt, with no visible
    caption, held by `tests/showcase.test.ts`. No other item has a credit on the page.
- **The system** (added 2026-12-04). `sections/SystemFlow.tsx` (`#system`, "One system. Three loops.") draws the
  author's own hand-made workflow diagram as a flow diagram whose loops light up in turn, after Stripe's integration
  diagrams,
  in the same frame as the Plugins window and the Render panel (since 2026-12-04: the `--frame-radius / -edge / -fill
  / -pad` tokens in `styles/tokens.css`, which Render's panel and the frame here take whole and Plugins' window takes
  the edge and corners of). It comes after Where it stands and before the FAQ since the evening of 2026-12-07 (that afternoon
  after the walk-through, before Where it stands; that morning after the FAQ, an appendix after the closing question for the reader who wants the whole system drawn; until then after the plugins and the
  Render section, before Where it works and Where it stands); the pill, the debug ruler and the footer list it. The graph is data
  (`flow/graph.ts`): the 26 boxes in the author's words and categories, the two dashed groups (Data ingestion,
  Kinematic adaptation), the three loops' chevrons (LIVE, STATIC, INTERACTIVE) and the 33 lines, each with the end
  its arrowhead is at; five lines merge at a junction into the one to the heatmap, and Grasshopper's joins
  TouchDesigner's into the solver. Every line's route is drawn point by point in two layouts: wide, the hand
  diagram's three rows left to right with its gaps and boxes tightened (1506 units across) so the whole fits the
  frame, and tall, the same graph re-laid down a phone (each
  row's chain down the left, its ingestion fanned out to the right, the merged line down the right edge, the loops
  closing up the outer rails). Changed from the hand diagram, and only these (`WORDING`): "Human pose estimation
  (MediaPipe / OpenCV)" is "Human pose (OpenCV)", and the four logos are their names in the site's type
  (Rhinoceros, Revit, TouchDesigner, Grasshopper). How Stripe's are made, from its home page's
  `.developer-systems-animation` (inspected 2026-12-04): HTML chips over small inline SVGs, routes 1 px dotted
  (`stroke-dasharray 2 2`) with rounded elbows, a solid stroke drawn along a dotted one by its dash offset, chips that
  come in with a fade and a scale from 0.75 (0.5 s, `cubic-bezier(.4,0,.2,1)`) into dashed empty slots, a 2 px dot
  grid masked to fade at its top and foot (ours had one too, dropped 2026-12-04 for the frame's plain fill), a
  separate re-routed layout for narrow screens, and the component mounted only as it comes near; its lines carry no
  arrowheads. Ours is one SVG per layout, drawn by CSS. Since 2026-12-05, at the author's asking, it no longer builds
  in from left to right (until then: the groups and chevrons fading in, each box popping out of a dashed slot as its
  first line reached it, the lines drawn along their routes, about 5 s, once): as it scrolls into view the whole
  diagram fades in at once (0.5 s) with all three loops lit, and after 0.9 s the loops light up in turn
  (`flow/sequence.ts`, held by `tests/flow_cycle.test.ts`): LIVE, STATIC, INTERACTIVE, all three, then LIVE again; 4.8 s
  a loop, 6 s for all three, about 20 s a turn, each change a 0.9 s crossfade with each line drawn in 0.8 s, 80 ms a
  step down its loop (the author's order and pace, 2026-12-05: the first cut also lit the three pairs, at 2.8 s a state
  and 0.6 s fades, and ended each turn with 1.3 s of nothing lit). At least one loop is always lit, and all three to
  LIVE keeps LIVE lit across the wrap. A state lights the union of its
  loops' parts (`litOf`: `litByLoop` for each, and a group whose member is lit): their boxes and chevrons in full ink
  (a box's edge firmer, a chevron filled), each line's ink drawn over its quiet line from its start to its end (by its
  dash offset, `--len`, 0.8 s), its arrowhead turning to ink as the ink reaches it. A loop lights along its flow, a
  step down it every 80 ms (`steps`, from the forward ranks, a feedback box a step after the box its line leaves, so
  the loop closes last), each box as its first line reaches it, about 1.8 s for the longest. The parts not lit go quiet
  (opacity 0.26, a chevron 0.42, so the loops' names stay legible) in 0.9 s, eased, and a line leaving runs its ink
  off forwards, its tail following its head, as it fades; a part lit in both states keeps its class and does not
  move, so the seeds, the rig, Human entourage and User refinement, lit in every state but the rest, never blink.
  Lit and quiet read by value, so they hold in greyscale and keep the category tokens for when colour comes back. Each
  part's state is a class (`is-lit`, `is-dim`, `is-leaving`) and each change a CSS transition or a one-shot
  animation; nothing runs per frame. The cycle stops while the section is off the screen (an IntersectionObserver) or
  the tab is hidden, and goes on from the state it was at. It travels no dots along the lines (those, after the old
  build-in, were taken out 2026-12-04 at the author's asking): the ink is drawn once a state. Pointing at any piece
  of only one loop, its chevron, a box or a line (each such line has a 14-unit unseen stroke along it to point at),
  or focusing its chevron (the three chevrons are the tab stops, Enter or Space keeping it), shows that loop alone
  and holds the cycle; leaving, it waits 0.35 s (so crossing the gap between two pieces of one loop does not flicker)
  and the cycle comes back; a click or tap keeps it, again or anywhere else lets it go. The cycle is not announced to
  screen readers (a change every 3 s would talk over the page); the chevrons say which loop they show.
  The pieces of more than one loop do nothing when pointed at (`soleLoop` in `flow/graph.ts`): the heatmap (LIVE and
  STATIC), the Kinematic adaptation group and its seed and rig steps, Human entourage and User refinement (all three),
  the junction the five ingestion lines merge at, and the six lines among them (into the heatmap, from it to the seeds,
  seeds to rig to entourage, entourage to User refinement and back to the seeds); on the phone the right rail LIVE's
and STATIC's lines run down together is shared too (`hitSegments`). The arrowheads are
  shapes of their own, a notched head whose tip is the line's last point on the box's edge, the line stopping behind
  it. Asking for less motion, it does not cycle: all three loops stay lit, still (pointing at one still shows it
  alone, at once). The wide layout shows from 900 px, its viewBox scaled to the
  frame's width, never scrolling: about 1114 px across at a 1280 px screen (the boxes' text 10.7 px, the chevrons' and
  group titles' 10.3 px), 1134 px from about 1400 px up, where the page's column stops growing (10.9 and 10.5 px);
  under 1280 px it gets smaller (8.5 px at 1024). The tall one below 900 px, 11 px on a 390 px phone. Colour: each box is
  drawn by its category's tokens, `--flow-<category>-fill / -ink / -line` in `styles/tokens.css`, greys for now (the
  tools white, ingestion the palest, then the sources, the environments, the kinematic steps; feedback outlined in
  ink, the output ink); the author's colours are kept beside them to put back (sources #fff6b6 yellow, environments
  #adf0c7 green, ingestion #f8d3af orange, the kinematic steps and the solver #dedaff lilac, feedback #c6dcff blue, the
  output #ffc6c6 red; `CATEGORY_HAND` in `flow/graph.ts`), and the Kinematic adaptation group, the product itself,
  carries a marigold mark (`--flow-product-mark`). The tests transcribe the hand diagram a second time and check the
  graph against it (every box and its words, bold and italics, every line, its arrowhead's end, and the side of each
  box it leaves and enters by in the wide layout), and in both layouts that every line starts and ends on a box's, a
  group's or a junction's edge in right angles, crosses no box, has room for its head outside every box, that no two
  boxes overlap, that each group holds its members, that each loop's pieces and the shared ones are as above and a
  line can be pointed at only where no other loop's line runs along it, that inside the frame the phone's text is 11 px or more at 390 px
  and the wide one's 10 px or more from a 1280 px screen up, and that none of the site's banned words appear (`tests/flow.test.ts`).
- **Under the hood** (added 2026-12-07). `sections/Stack.tsx` (`#stack`, footer "Under the hood", "Under the hood.
  Each step, and what it runs on."), after Elephant's stack table: a plain list of rows between hairlines, full width,
  no card, one row per stage of the pipeline (Read, Populate, Pose, Perceive, Animate, Render, Compose, and Run, what
  it all runs on). Each row: a small mono number and the step's name, large and light; one soft sentence; and at the
  right, in small mono capitals, what it runs on. Narrower than 900 px the line and the tech share the right column;
  from 640 px down all three stack, left-aligned, the tech wrapping. Every technology named is one the project uses or
  documents for that stage (`stackCopy.ts` notes the file or ADR behind each row, for the talk): the image model is
  `GEMINI_MODEL` in the backend's `render/providers.py`; Animate and Compose, still spikes, name the approach the brief
  and `src/compose/` give (keyframes to motion along `walk.py`'s routes; a pinhole camera read off the horizon, near,
  middle and far), not a library. Its colours are the `--stack-*` tokens; `tests/stack.test.ts` holds its words to
  the banned list and each row to a number, name, one short sentence and its tech. **Off the page since the evening
  of 2026-12-07**: the Plugins cards' backs and the line under their grid say all of it (Plugins, Turning over), so
  its line left `ORDER` and it is a `RetiredKey`; its files and tokens are kept. How to bring it back, or delete it
  for good, is there too. (That afternoon it stood after Where it stands and before the FAQ.)
- **Where it works** (added 2026-12-06, the author's ask). `sections/Hosts.tsx` (`#hosts`, footer "Where
  it works", styles in `sections/hosts.css`), "Inside the tools you use. And on its own.": where the product runs,
  after mnml.ai's "Works inside Rhino, Grasshopper, SketchUp, Revit and Archicad" (looked at 2026-12-06: a two-column
  heading and a line, then large cards, 540 x 585 px at a 1900 px screen, each a screenshot of the plugin at work, the
  tool's logo, a version line, a sentence and a download button; no hover). Ours keeps the idea and not the size: since
  the author's rework of 2026-12-07, a still "works with" row after the logo strips of product sites (Linear, Rayon,
  Snaptrude), four small cards, about 293 x 128 px at 1900, each a tool's real product logo and its name under it, and
  nothing else (no descriptions, no loop tags). The hosts are the System diagram's (`hostsCopy.ts`, each naming the
  boxes of `flow/graph.ts` it stands for): Rhinoceros, Grasshopper and Revit, then the product's own app, the STATIC
  loop's Web-based environment (_website_), "In the browser", last, on a deeper ground and a firmer edge, with the
  product's own mark (`components/Mark.tsx`, the nav's) for it has no third-party logo. TouchDesigner, a tool of the
  diagram, is left off this row on purpose (`LEFT_OFF`, the author's ask); it stays in the System diagram. No SketchUp
  or Archicad: the diagram has none. Each host's loops are still read from its boxes' lines (`hostLoops`, held by the
  test, not shown). **The logos** are files in `site/public/logos/`, all in (2026-12-07): `rhinoceros.png` (McNeel's
  own, rhino3d.com/images/rhino-logo.png; a white rhino, so `light: true` draws it as a grey silhouette),
  `grasshopper.png` (the author's file, cropped to the insect, its white made clear) and `revit.svg` (Wikimedia
  Commons, "Autodesk Revit Logo.svg", a wordmark, so `wordmark: true`). A line under the row says they are trademarks
  of their respective owners; check each owner's brand guidelines before the page goes public. Until a tool's file is there its card sets the
  tool's name in the page's type at the logo's size (`--hosts-word`), and the logo is not asked for at all, so no 404
  and nothing shows broken. **To add one**: drop the file in `site/public/logos/` under that name and set the tool's
  `logoReady: true` in `hostsCopy.ts` (the test fails until the two agree, so neither is forgotten); for a wordmark
  that already reads the name, also set `wordmark: true` and the name under it is left off. A file that will not load
  falls back to the name too (`onError`). Each logo sits in one box (`--hosts-logo-h` 44 px tall, at most
  `--hosts-logo-w` 128 px wide, `object-fit: contain`, never stretched), its alt text the product's name (the name under
  it hidden from screen readers so it is not read twice). They are drawn in greys, `--hosts-logo-filter:
  grayscale(1) opacity(0.82)`; set it to `none` for their own colours when the page takes colour. Under the row, small
  and quiet (0.72 rem, `--hosts-marks`): "Rhinoceros, Grasshopper and Revit are trademarks of their respective
  owners." (the footer's Data column would be another home for it). Still: no lift, no dimming, nothing on a pointer,
  nothing to click (until 2026-12-07 a card pointed at lifted and played its line-drawn glyph, and the cards sharing
  none of its loops went quiet). The cards come in one after another as the row scrolls in (70 ms apart; with less
  motion asked for, a plain fade). Four across; two by two below 600 px. Placed straight under the opening, before the question's band (since the evening of 2026-12-07;
  that afternoon after How it works and before Values; earlier after the showcase and before Where it stands, and
  until then straight after The system, which draws the three loops these cards name and now comes much later). Its colours and measures are the `--hosts-*` tokens (`styles/tokens.css`, greys for now).
  `tests/hosts.test.ts` checks the hosts are exactly Rhinoceros, Grasshopper, Revit and In the browser, against the
  graph (every tool box is a card but those in `LEFT_OFF`, TouchDesigner, named as its box; the browser is the website
  environment; each host's loops are its boxes' and all three are covered), that no description is left, that each
  logo is a file of `/logos/` and `logoReady` says whether it is there, the fallback and the grey filter token, the
  place in the order, that nothing answers a pointer, and the banned words (and "coming soon", SketchUp, Archicad,
  TouchDesigner, and "official", "certified", "partner").
- **Where it stands** (a plain 2D chart on two fixed axes since 2026-12-04; earlier the same day a cube to turn, with a
  chosen depth, and before it a plane on any two of nine criteria picked from two dropdowns; before that four cards
  on two axes). `sections/Positioning.tsx` (`#compare`, "Easy to start, yours to change. No one else does both.", since 2026-12-06,
  when it matched the chart's two axes; "Everyone else does half." until then) places the product among 18 tools (30 until 2026-12-05)
  on one plane in the same frame as the Plugins window, the Render panel and the System diagram. Skill needed runs
  across, from Needs an expert to Anyone can use it, and Control up, from Fixed result to Fully editable
  (the author's pair, `AXES` in `positioning/data.ts`); there are no pickers, no swap, no dragging or turning, and
  (2026-12-04) no hint, no corner names and no footnote: the axis words, the dots and their names only. On 2026-12-05
  the author placed the dots by hand with a temporary dev-only editor (`?edit` on the dev server,
  `positioning/editor.tsx` and `edit.ts`, never in the production build): Figurant to the top-right corner, the
  cut-out sets and the AI tools out towards Anyone can use it and down towards Fixed result, Siemens Jack, RAMSIS,
  MetaHuman and hand compositing up the far left; the main session then moved the dots that sat on one another or on
  an axis a few tenths apart (the 3D libraries, the crowd tools, the generative planners), so every name reads. The
  chart's two readings go to 0.01 since; the other seven stay whole numbers. Later that day the author trimmed the chart to 18
  tools and the product, dropping the near-copies and the tools furthest from the job (Nonscandinavia, LEGION, PTV
  Viswalk, AnyLogic, RAMSIS, Isovist_App, mnml.ai, LookX, anima, Twinmotion, TestFit, Hypar), and brought Figurant down
  from the very top (control 10 to 8.8) so it does not oversell. The readings are data (`positioning/data.ts`: the author's reading, 0 to 10, of each
  tool for one job, putting people into architectural drawings, checked Dec 2026; all nine criteria with their axis
  ends are kept, though the chart shows two; the tools' kinds; the product's speed, ease and cost marked as aims).
  The layout is pure (`positioning/layout.ts`: two axes crossing in the middle with arrows at both ends, the axis
  ends, the dots nudged apart only where they would touch by `relax`, and
  named by `placeLabels` with 28 spots round a dot, tried in 60 orders by `bestLabels`): every name at a 1440 px screen and all but a
  few at 390 px (19 dots; 30 and 24 of 31 before the trim). The product's quadrant, top right, is shaded a step darker than the other three (ink at 9%; until 2026-12-05 marigold at 8%, which all but vanished under the grey layer). Hover, focus or a tap shows a tool's
  name, kind and one line; Escape or a tap elsewhere lets go. Skill needed is an aim for the product, so it is always
  drawn as a hollow marigold ring (the author says so in person; no note on the page). A
  visually hidden table gives each tool's two readings to a screen reader. Colour: each kind's dots through
  `--pos-k-<kind>`, the axes, words, names and halo through `--pos-axis`, `--pos-word`, `--pos-name`, `--pos-halo`
  (`styles/tokens.css`), greys for now, the product `--pos-k-us` (marigold). The tests check the readings against
  the prototype's, the aims, the axis words, how many dots the chart's pair names at both
  widths, on all 72 pairs at both widths that no two names overlap, no name covers a dot and the product is always
  named, and the banned words (`tests/positioning.test.ts`).
- **The opening's riverfront and loft.** Both are drawn for this page (`scripts/park.py`, `scripts/house_drawing.py`).
  The riverfront, M-A, the Bend (picked 2026-12-03 from five district-scale options; it replaced M-B, a neighbourhood
  park), is a dense city's waterfront on a river's outer bend: seating steps down to the water, a square, quays,
  meadows, a beach, a lagoon, a pool, a footbridge and a road bridge, the city's blocks beyond. It is drawn as the site
  draws a plan and carries no text: a white model cut by the river, its grounds in tints, the buildings flat poché (the
  riverfront's in ink, the city's beyond in a grey), the bridges standing over the water with their railings. v1's own
  Populate places its figures in two runs (Path Activity with Exterior Visibility at 75%, seed 11): 520 over the whole
  riverfront, on a 0.4 m grid with Exterior Visibility's sampling lightened (0.5 m spacing, 360 rays) so the run takes
  about four minutes, and 18 on the road bridge's deck alone, as a designer selects an area and populates it (0.15 m
  grid), which replace the 3 the whole run put there: 535 in all. v1 lines no one up along the rails (the water either
  side makes Exterior Visibility 1 across the deck, and Path Activity peaks mid-pavement), so the bridge's figures stand
  where it put them. Who each figure is and how it is posed is set in `scripts/park_cast.py`, and `park.json` marks
  which way (`by`): by hand, a line a figure, for everyone on the bridge (three anglers with rods over the rail, two
  taking photos, a child pointing at a float, someone wheeling a bike, two teenagers over a phone, people crossing) and
  everyone the camera's start and end frames see on any screen (66 in all; the tests check it); by their area's fixed
  rule for the rest, which the camera only sees from far off (each space's poses in fixed shares, a figure's pick read
  from its index in v1's run; two each other's nearest talk; a lying pick that does not fit sits up). No rule reads
  the brief. Headings turned from v1's are marked `turned`. The poses the shared list lacks (sitting and kneeling on
  the ground, lying on the back and on the front, fishing, taking a photo, pointing, wheeling a bike) are solved
  offline by `scripts/pose_solve.mjs` for each body that takes them and shipped in `park.json`, not added to
  `poses.ts`, with the rods, cameras and the bike drawn as lines from the solved hands. The figures only seen far off
  are built coarser and cast no shadow (`opening/park.ts`); `scripts/export_park.py` writes it all. The loft, R-B, is a section in two SVG layers, the linework beyond
  under a see-through canvas and the near things, the book and the poché over it, with the site's mannequins between
  them in an orthographic camera at the drawing's scale. It carries no dimensions, room names, level marks or title
  block (taken off 2026-12-02), and no credit line (taken out 2026-12-03). Its three figures are
  posed by hand to the brief's reading by v1's brief reader (a teenager reading, two adults talking), solved offline
  to rest on the sofa, the floor and the mezzanine rail (`scripts/export_house.py`, into `house.json`). In the
  opening they pass from porcelain to cutouts with their skeletons to poché silhouettes (`opening/house.ts`): the
  cutout is the same body drawn again flat (the classic parts on the porcelain's own instance matrices, the human skin
  skinned by the same joints, `Crowd.skin`), with an edge of its back faces pushed out a little; the skeleton is the Pose window's own overlay (`JointsOverlay`, built `over` the cutout); the
  fill's line is a clipping plane per figure, turned on for the loft's frames alone and put back after them, so the
  opening's other drawings on the same renderer are untouched. Each silhouette is a real person made by v1's Render
  model (Gemini, v1's own adapter and key store) from its mannequin as the section shows it, side-on, on chroma green
  (`scripts/export_loft_figures.py`, decided 2026-12-03): v1's `/api/render` was not used, since its prompt and its
  registration are for figures seen from directly above. The script's own fixed prompt (version `loft-1`) gives the
  model the type as v1 names it, one plain style line and a few phrases on the pose and on what holds it up that is
  not drawn (no rail, no sofa), never the brief's activity: no book, the drawing's own stays. v1's chroma key takes the
  green out; the person is scaled evenly to the mannequin's stature (its length for the teenager lying down), its
  lowest point put on the mannequin's (the soles on the floor, the seat on the sofa) and its feet on the mannequin's
  (the teenager moved along the seat to where it covers the mannequin best); the alpha is cut at one half with an
  anti-aliased edge. What each step loses is in the script's head. In `public/renders/loft/`: each figure's
  reference as sent (`<id>.ref.png`, captured once from `HouseScene` by a temporary page, since deleted), its prompt,
  the person keyed and registered (`<id>.png`), its silhouette (`<id>.silhouette.png`) and `loft.json` (the regions,
  the generation used and why, the scale and shift, and how well each outline covers its mannequin's, 0.66 to 0.77 of
  their joined area). Three calls in all, the first generation of each kept; the model's images are kept in the
  gitignored `data/renders/loft/` and never made again (at most three a figure). The book in the front layer stays
  over the teenager's hands in every look. The solver and the model never run on the site; the tests check the data,
  the contacts, the brief's reading, the looks' timing, the silhouettes' registration against their images, the
  prompts and the poché's grey against the drawing's (`tests/drawings.test.ts`).
- **The cast.** `cast.ts` gives each body v1's Populate placed a type and the pose its surroundings suggest (bench,
  exam table, counter, corridor, room), walkers on v1's routes between the clinic's rooms (`WalkerSim`: each keeps
  right, waits behind anyone ahead, turns back if kept waiting), patients on the exam tables, people on the benches,
  and the generic cut-outs. The export stages every position clear of walls, furniture and one another; the tests
  check it (`tests/story.test.ts`).
- **The mannequins.** `src/three/`: a rig (`rig.ts`), measured bodies (`body.ts`), poses in degrees (`poses.ts`) and
  a whole crowd drawn instanced (`crowd.ts`), built at detail 1 for close-ups, `CROWD_DETAIL` for the story's crowd
  and 0.14 for the park's far figures. Two bodies pose on that same rig, so every pose, contact, keypoint and
  silhouette is the same with either; one switch picks the site's (`three/bodyStyle.ts`, `BODY`), and `?body=classic`
  on any page's address overrides it for that page. **lay**, the site's body since 2026-12-03: an artist's jointed
  lay figure in porcelain (`lay.ts`), with a faceless egg for a head, the trunk in three blocks (chest, waist, pelvis),
  tapered limbs with flat ends and a ball at each joint, hands as a wooden lay figure has them (half of a puffy heart,
  a flat palm and a domed back, on a ball at the wrist, no fingers or thumb), shoe-like feet, 7.1 heads tall with short
  arms; `docs/v2/mannequin-body.md` section 11 has its numbers and decisions. Each part is one instanced mesh, placed on
  its joint by `kit.ts` (`placePart`: the waist turns half as far as the chest; a ball takes its joint's position
  only; the right hand is the left's shape turned half round its length, so both palms face the body). The rig carries the body's own measures (`sole`, `palm`, `tip`, `eye`, `crown`, `ball`), which the walk, the
  keypoints, the Pose window and the offline solver read. **classic**, the site's body before: rigid porcelain parts
  with a visor (`sculpt.ts`), on the same skeleton. The human body that came between them, one skinned porcelain skin,
  is kept in `attic/human-body/` (not built, not tested). `/lab?pair` draws classic and lay side by side
  (`?row=bodies|poses|play`, `?view=front|side|back|top|three`, `?d=` the detail, `?xray`; `?type=adult&pose=sit` one
  figure, large). Walkers
  step by `gait.ts`: planted feet (heel, flat, toe) reached by two-bone IK, the cycle advanced by distance walked;
  wheelchair users push their rims (`pushPose`), a walking cane plants with the left foot.
- **The figures' finish** (since 2026-12-04): every mannequin on the site wears the Pose window's high-gloss glaze, the
  satin porcelain fired glossier (`three/materials.ts` `GLAZE`: roughness 0.16, a full clear coat at 0.03, a little
  sheen), reflecting a grey studio with three softboxes (`three/build.ts` `glazeRoom`) instead of the room the rest of
  a scene reflects, so its highlights are crisp streaks. Each renderer makes that room once, with its room light and by
  the same generator, and every crowd it draws reflects it, as strongly against the scene's room light as the Pose
  window's does (`GLAZE_ROOM`), so the story's night dims it too. Each figure keeps its own colour, a crowd still fades
  to its skeletons, and the story's generic cut-outs stay matte porcelain, as do the Render section's mannequins drawn
  from straight above (`scripts/prompt_mannequins.ts`: glazed, they only came out darker, with specks on the crown;
  same silhouettes, same fits). One switch picks the finish
  (`three/materials.ts`, `FINISH`: `glaze`, or `porcelain` for the satin porcelain every figure but the Pose window's
  had before), and `?finish=porcelain` or `?finish=glaze` on any page's address overrides it for that page.
- **The skeleton.** `keypoints.ts` reads 18 keypoints off the rig (the head as one point at eye height, a neck midway
  between the shoulders, COCO's twelve body joints, a heel and a toe each side) and
  holds the keypoint palette (`--kp-*` in `tokens.css`); `skeleton.ts` draws them for a crowd. `Crowd.setXray`
  glazes the bodies over their skeletons: the story's Pose chapter (the `xray` track) and the lineup's looking
  figure use it. The skeleton fades with its own strength as well (`skeletonStrength`: none at a quarter of the
  x-ray or less, whole at all of it), every bone alike, so the torso's sides, which run outside the lay figure's
  narrow waist where no body covers them, go and come with the rest (until 2026-12-04 it showed whole until the
  body was solid, and they lingered). The skeleton is drawn from the joints the figure is posed by; nothing is estimated.
- **Design tokens** live in `src/styles/tokens.css`; names and lines in `src/brand.ts`.
- **UI tokens** (the UI pass of 2026-12-07: one of each kind of element, every stylesheet reading the tokens; held by
  `tests/ui.test.ts`):
  - **radii**: `--radius-xs` 4 px (crisp sheets, tags: the showcase, Compose's picture, the walk-through's tags),
    `--radius-sm` 10 (chips, tooltips, small tiles), `--radius-md` 16 (a window inset in a card, Where it works' cards,
    the reel on a phone, the view from the eyes), `--radius-lg` 24 (frames and cards: `--frame-radius`, the Plugins
    cards, the reel, the brief's box), `--radius-pill`;
  - **buttons**: one pill (`base.css` `.btn`: 46 px, padding 22, 0.95rem, 500, a 1 px edge; `--btn-*` hold the same
    numbers), its small size `.btn--sm` (`--btn-h-sm` 38 px: the nav's call to action, the Render card's "Read the
    whole prompt", a ghost pill since the pass), the brief's Populate on the pill's measures in its marigold; one round
    icon button (`--icon-btn` 32 px, a `--line-2` ring going to ink under the pointer, its glyph `--icon` 12 px at
    `--icon-stroke` 1.5: the Plugins' + and ×, the FAQ's +; the showcase's close keeps 40 px over its scrim);
  - **focus**: one ring, `base.css` `:focus-visible` (2 px, the action's cobalt, 3 px out), its numbers in
    `--focus-width`, `--focus-color`, `--focus-offset`; drawn inside (`--focus-offset-in`) where a box clips it, flush in
    Perceive's log, in `--focus-color-dark` on the reel's controls; elsewhere only `outline: var(--focus-ring)`, and a
    ring drawn as a shadow or stroke (a dot, the style slider's thumb, a System chip) takes the same colour and width;
  - **mono labels**: `--label` (0.72rem), `--label-sm` (0.62rem) inside a small frame, `--track-label`, weight 500,
    `--label-ink` (the ink-2): the plugin backs' tags, the line under the cards, the reel's scene names, the Render
    card's rows, the walk-through's numbers and view caption, the hosts' and How it works' style names; figures and
    times in the mono track `--track-data`;
  - **type**: `--head-weight` 450 for every headline and display line (the closing question and the story's statement
    were 430, the band 420); card names `--card-title` (the Plugins cards' and How it works' steps); a stat
    `--stat`, `--stat-weight`, `--track-stat` (the story's counts and the reel's shares, sized by their frame);
  - **space**: `--section-top`, `--section-foot`, `--head-gap` (a heading to what it shows), `--lead-gap` (a heading to
    its lead), `--card-pad` (inside a card); the rule `--rule`, `--rule-night`, `--rule-width`;
  - **fills**: frames `--frame-fill` with `--frame-edge`, a picture's ground in a frame `--frame-ground` (How it works,
    Posable, the walk-through, Compose); the Plugins cards stay motif's paper-2 with no edge.
- **The debug ruler** (`src/components/DebugRuler.tsx`, home page, dev server only or `?ruler`): down the right
  edge, each section's start in green with its number, a tick at every tenth lettered a (.1) to i (.9), and the exact
  position read at the middle of the screen. Its numbers and names come from the page's order (`src/pages/order.ts`,
  below) and from nowhere else, so none is written here: the story's chapters keep the script's numbers, so "3.27" is
  P 3.27 in `script.ts`; what comes before the story counts back from it (the mark just before it is -1), what comes
  after it goes on from the story's chapter count, and the footer is last. Click a number or letter to go there; the
  ` key hides and shows it.
- **Re-ordering the page** (one list since 2026-12-05; every other tie to a place cut 2026-12-06). The home page's
  order is `ORDER` in `src/pages/order.ts`, and moving a line there is the only edit: each line is a section's key,
  its ruler marks (an id on the page and the ruler's name for it), its footer link's words if it has one, and its
  ground (paper, night, or the library's night then paper). From it follow the page itself (`pages/Home.tsx` renders
  `ORDER`), the debug ruler's numbers and names, the footer's links, each section's `id` and `data-label` (spread on
  its `<section>` by `anchorOf`), and the arrows of the in-page links (`arrowTo`: How it works' "Write a brief" points
  up or down by where the opening lies; the title band's "See it work" did too until the band went, 2026-12-07).
  Nothing else is keyed to a place:
  - **the joins: one section rule** (since the UI pass of 2026-12-07, the author's ask: "a thin horizontal line after
    every section like how linear.app has it"). Every section of the home page ends on one hairline, 1 px, `--rule`
    (the page's `--line`, low on the paper), edge to edge across the window: it is the section's own bottom edge
    (`.home > :not(:last-child)` in `sections.css`, `.home` the class on Home's `<main>`), so it goes with the section
    wherever `ORDER` puts it and names no neighbour; the last section's is the footer's top (`.footer`'s
    `border-top`, on every page, the manifesto's too). The space either side of it is two tokens, `--section-top`
    (under a rule, a section's top) and `--section-foot` (over a rule, its foot), the same for every `.section` (How it
    works, Values and the close are `.section`s too since then; the question's band scales both down); the full-bleed
    pictures have none: the opening's picture ends on the rule, and the story's stage, sticky inside the story's box,
    never crosses a rule while it is pinned, the story's own lying at its true end under its last chapter. On the night
    (Values) the rule takes its own tone, `--rule-night`; where the ground changes (paper to night, night to paper) it
    lies along the change, so the change of ground is the edge you see, as before. The close has no space at its foot:
    its five bodies stand on the rule under it (the footer's top as the page stands). This replaced the joins worked
    out from each section's neighbours (`:has(+ ...)`: a foot space where the next brought none, hairlines at the
    opening's foot and either side of the story's stage, none by a night, the close's floor where more followed it, the
    footer's six-ink band where it was last) and the dead `.library` selectors (the library's root is `section reel`
    since 2026-12-07). `tests/order.test.ts` holds it: the one rule by place alone, every section in `ORDER` a
    `<section>` straight in `main.home`, no neighbour rule or section root that sets or unsets its foot edge anywhere,
    no `.library`, the same space on every section but the two pictures, and no band in the footer;
  - **loading** goes by distance from the screen, not by the page's order: each scene is built as it comes near
    (`useNear`, three screens; the story and the library eight), never before the opening's first play allows
    (`story/progress.ts` `openingAllows`, at once where the opening is not on the screen), and the builds run one at a
    time, the nearest the screen first (`three/build.ts` `queued`). The library paints its atlas in the page's idle
    moments from 2.5 s on wherever it stands;
  - **links** go by id (`#read`, `#library`, `#top`, the footer's), and How it works' "Write a brief" scrolls to the
    opening wherever it is. Since 2026-12-07 the manifesto's "See it work" goes to `#read` (the story's first chapter
    it plays; `#problem` until then) and its "Every body" to `#library` (Every body's own section is gone); the
    footer's "Every body" became "Library". `tests/order.test.ts` fails on a link to a chapter left out or a section
    merged away;
  - **sections merged away** (2026-12-07): Every body (into the library's sequence), the Render section (into the
    Plugins' Render card) and, that evening, Under the hood (into the Plugins cards' backs and the line under their
    grid) are no longer in `ORDER`; their keys stay in `SectionKey` as `RetiredKey`, so their components still
    type-check while their parts are reused, and `anchorOf` throws for them as for any key not in the order (Plugins,
    Turning over, has how to bring Under the hood back or delete it for good);
  `tests/order.test.ts` runs the numbering, the footer, the anchors and the arrows on the page as it stands, reversed,
  60 shuffles, every section first and last and every pair of neighbours swapped; holds the list to the sections (each
  id on the page once, no `data-label` written by hand, its theme); checks every in-page link has its target; and
  fails if a section's number is written into its words or beside its name anywhere in `src/`. One check there holds a
  place, the question's band right after Where it works (the author's running order); no other test holds a section
  to a place. Tried 2026-12-06 on the dev server with the walk-through just under the opening, the library and
  the showcase at the end, Every body just before the story, the opening third, the story last: every section rendered
  and every scene was ready on arrival at a 3000 to 6000 px/s scroll, but the library put just under the opening,
  reached in the page's first seconds, whose crowd fades in two or three seconds after its night and words.
  Still by hand, and worth a look before moving a section:
  - a **new** section: its component in `SECTIONS` (`Home.tsx`; the type checker asks for it), its key in `SectionKey`,
    and `{...anchorOf('key')}` on its `<section>`;
  - the **story's chapters**: the ruler numbers those it plays (`STORY_CHAPTERS` in `script.ts`, 0 to 2 as the page
    stands), and the story's height is theirs; a chapter brought back needs only that list (How it is built, The
    story);
  - the **opening** carries its title on its picture (one component, `Opening.tsx`; the title band under it was merged
    in 2026-12-07); the **story** is one block;
  - **words that lean on what came before** (listed for the author on 2026-12-06): the closing's "Watch it again" (to
    `#top`, the opening, since 2026-12-06; it went to the story's problem until then), the
    story's first chapter coming "up under the opening card" on its drawing (while it played, until 2026-12-07),
    Posable's "Yes, each figure is fully
    posable." answering the library's line (since the evening of 2026-12-07 the story, not the library, stands just
    before it; left for the author's rewrite), the walk-through's "Send it somewhere." (its "it" a figure met before);
    and the doc comments and this README's prose that place a section. Where it works' lead named "each loop of the
    system" until 2026-12-07, when The system moved after it; it now stands on its own ("the figures meet you where
    the work is"), and its cards' LIVE, STATIC and INTERACTIVE are met there before The system's diagram explains them;
  - **two nights side by side** would show the night's rule between them, as Linear's dark pages do.
- **Black and white** (decided 2026-12-02): one grey backdrop-filter layer over every page (`styles/base.css`), under
  the debug ruler. The tokens keep the palette's colours under it.

## Call to action and contact (placeholders)

Added 2026-12-06 (the author's ask): one call to action, "Join the pilot", and a contact address. Both are
**placeholders**, kept in one place, `src/brand.ts` (marked `PLACEHOLDER`):

- `CONTACT_EMAIL` (`'hello@example.com'`): the footer's Contact column, as a mail link;
- `PILOT` (`'Join the pilot'`): the button's words;
- `PILOT_HREF` (`'/#footer'`): where the button goes. While it is a placeholder it scrolls to the footer, where the
  contact address stands, so a click in a talk goes nowhere surprising. Set it to a sign-up page (`'https://...'`,
  opened as a plain link) or to `PILOT_MAIL` (a mail to `CONTACT_EMAIL` with the subject "Figurant pilot"); links that
  start with `/` stay in the page (`to()` in `components/Nav.tsx`).

The button stands in three places: the nav, at its right (a size down from the page's accent button, `.nav__cta` in
`components/chrome.css`); the closing, as its accent button, with "Watch it again ↺" and "Read the manifesto" beside it
as ghosts; and
the footer's Contact column, under the address (there, while `PILOT_HREF` is the footer itself, it asks
by mail, `PILOT_MAIL`).

## Data and credit

The story's clinic is BSI (2020) "Medical-Dental Test Files," buildingSMART International (CC BY 4.0), downloaded to
`data/external/clinic/` (not committed). Its loose furniture (waiting benches, exam tables, the front desk) is added for
this page by `scripts/clinic_plan.py`, which also draws the nurse example's revision (the wall between Reception and
Central Waiting out, a counter in the opening); the export leaves wall-hung items off the drawing and draws the stair,
its rails and the elevator at their plan heights. The apartments in Every body and in the Plugins section's Render
window are from Swiss Dwellings v3.0.0 (Archilyse AG, CC BY 4.0). The Compose window's photo
(`public/compose/side.jpg`), the Temple of Apollo at Side in the evening, is from Pixabay (2016), shared through
picryl ("The ruins of the temple of apollo in the evening") and dedicated to the public domain under CC0 1.0 (published on Pixabay
before July 2017, under its CC0 terms then): https://picryl.com/media/turkey-columns-column-architecture-buildings-ae641a . No credit is
needed and none is on the page. The picryl download was refused to an automated client, so the file is the copy the
author pasted (819 x 1024 PNG), saved as a progressive JPEG (quality 88, 203 kB). The opening's riverfront and loft are drawn for
this page, no source: the riverfront's figures placed by v1's Populate and posed by hand close up, by rule further
off, the loft's figures posed by hand, their silhouettes made by v1's Render model from those poses.

To refresh the data, from the repo root (v1 runs in-process for the clinic, the perceptants and the household;
access.json needs a v1 API on port 8000):

```
python -m uv run python site/scripts/clinic_plan.py         # the clinic's plans, from data/external/clinic/
python -m uv run python site/scripts/export_clinic.py       # clinic.json and the layers' PNGs (a few minutes)
python -m uv run python site/scripts/export_perceptants.py  # perceptants.json, the Perceive window's (half a minute)
python -m uv run python site/scripts/export_household.py    # household.json, the Render window's (needs node)
python -m uv run python site/scripts/export_walk.py         # walk.json, the walk-through's routes and remarks (a few seconds)
python -m uv run python site/scripts/export_park.py         # park.json, the opening's riverfront (v1's Populate, ~5 min; needs node)
python -m uv run python site/scripts/export_house.py        # house.json and its two SVGs, the opening's loft (needs node)
python -m uv run python site/scripts/export_loft_figures.py --offline  # renders/loft/, the loft's silhouettes, from the kept generations
python -m uv run python site/scripts/export_v1_data.py      # access.json
python -m uv run python site/scripts/export_render_prompts.py  # render_prompts.json, the Render section's prompts
python -m uv run python site/scripts/export_render_styles.py   # renders/styles/, the sketch, outline and poche looks
node site/scripts/export_prompt_mannequins.mjs                  # renders/lay/, the Render section's mannequins (dev server on 5190, Chrome)
node site/scripts/export_library.mjs                            # library.json, the library's five drawings and poses
node site/scripts/export_plugin_posters.mjs                     # posters/plugins/, the Plugins cards' stills (dev server on 5190, Chrome)
node site/scripts/export_reel_posters.mjs                       # posters/reel/, the reel's Sight and Revise stills (dev server on 5190, Chrome)
```
