# Cybernetic Figures: v1 review, the v2 launch page, and the v3 product

## Context
v1 is a thesis prototype: a 5-stage technical workbench (Parse → Syntax → Populate → Render → Umwelt) and a 13-card
scripted demo. The project now goes forward in two more versions:
- **v2 is a launch page** (this winter): a product-style site, in the manner of a product launch page such as
  unstructured.io. It **explores, explains and proposes**: what the idea is, what v1 proved, what the research says,
  and what the product will be. It is not a working product.
- **v3 is the product** (due at the end of the spring 2027 semester): the working tool that the v2 page describes.

This document is the learning step for both:
- what v1 got wrong;
- what is worth carrying forward;
- what the v2 page is, and how it is built (§0);
- the mannequin, motion, layers and field-of-view proposals, which become the v2 page's research content and v3's
  technical plan;
- the product and brand shape;
- the order of work.

Evidence comes from three audits: architecture, UI and copy, and mannequin and motion research. File refs are to
the v1 repo.

---

## 0. Versions, and where each one lives

| Version | What it is | When | Where in git |
|---|---|---|---|
| **v1** | The thesis prototype: the workbench and the live demo | Oct–Nov 2026, finished | `main`, tagged `v1-thesis` |
| **v2** | The launch page: explore, explain, propose | Dec 2026 – early 2027 | branch `v2`, in a new `site/` folder |
| **v3** | The working product | Spring 2027 | decided when v3 starts (§5) |

**Managing them (chosen):**
- **`main` stays v1.** Everything v1 built is committed there and tagged `v1-thesis`, so the exact colloquium
  version can always be checked out. v1 fixes (for a demo or a review) are committed and pushed to `main`.
- **`v2` is a branch off `main`.** The launch page lives in `site/`, so v1's code stays alongside it. The site can
  then draw on v1's real outputs: screenshots, demo recordings, renders, and numbers from the vision model. Push v2
  work to `v2`. To bring a v1 fix into v2, merge `main` into `v2`. Nothing in `site/` touches v1's code, so those
  merges stay clean.
- **When v2 is the face of the project,** merge `v2` into `main`. v1 stays reachable through its tag. If v1 still
  needs fixes after that, cut a `v1` branch from the tag.
- **v3 is not decided now.** A marketing site and its app normally live side by side. v3 will probably be a new
  `app/` folder beside `site/`, with the site linking to it, rather than a fourth branch. Decide this at v3's start.

**Why not one long-lived branch per version:** the versions are not three takes on the same code. v2 is a site and
v3 is a rebuild, so they belong in folders. Branches are only for keeping each one's work safe until it is ready.

---

## 0b. v2: the launch page

### What it is for
The thesis is due as a working tool only at the end of spring. Until then the deliverable is an argument: the idea,
what v1 proved, what the research says, and a concrete proposal. v2 makes that argument as a product launch page,
not as thesis slides. It is shown internally and presented in person, and it should look ready for any of these
audiences: thesis reviewers, a research-funding panel, a pre-seed pitch or a hackathon jury. It **shows rather than
tells**, and its polish (type, colour, motion, structure) is part of the argument.

**The reference is the launch page, not the app.** §1.1 criticises v1's *app* for copying a document-ETL
product's interface. What is worth borrowing from a product's *marketing site* is different:
- a one-line promise;
- capabilities shown as clear doors;
- a "how it works" told in pictures;
- technical depth for anyone who clicks through;
- real outputs as proof.

### The concept (author's framing, 2026-12-01)
**Project-specific entourage.**
- Typical entourage is generic: the same cut-out people, dropped into every drawing.
- This product makes figures for *this* project. They have its people (the brief's users, their bodies and aids),
  stand where its drawing lets a body stand, take poses its spaces suggest, and **perceive** it: each one reports
  what it can see from where it is.
- Everything on the page serves this one idea. The theory (cybernetics, Umwelt) supports it on the manifesto and
  research pages.

### Plugins (working name)
One umbrella, separate capabilities. A user takes only what they need: someone who just wants their drawings
populated uses Populate; someone who wants perceptant-level feedback adds Perceive. The plugins are the services of
§4.1, renamed for now.

| Plugin | What it gives the user | Starts from |
|---|---|---|
| **Populate** | Project-specific figures placed where the drawing supports a body, from a brief in plain words | A drawing |
| **Pose** | Figures posed by context (seated at a desk, leaning at a counter), or posed by hand; a pose library that grows | A figure or a placed population |
| **Compose** | Figures set into a photo, render or sketch at their real depth, behind whatever stands in front of them | A picture |
| **Perceive** | Perceptant feedback: what each figure sees, measured; questions answered with numbers ("can the nurse see the doors?"); suggested revisions | A populated drawing and a question |
| **Animate** | A day in the space: several poses per figure at different moments, played together, so the drawing shows how it is inhabited over time | Posed figures and routes |
| **Render** | The figures drawn in the project's own graphic style, as the people the brief describes, ready to drop into plans, sections and presentation boards | Any placed or posed figure |

Something every plugin reads but the user never configures: the drawing (Parse) and the project's people (the
brief).

**Compose, the sixth plugin (proposed; the author's decision, 2026-12-05).** Compose takes a picture where there is
no building model: a site photo, a render or a hand sketch. It reads the picture into near, middle and far (its
floor, its horizon, and what stands in front of what), and figures are placed, posed and drawn into it as on a plan,
each sized to the row of the floor it stands on and hidden behind whatever is nearer. Every part of the reading can be
repainted by hand. The site shows it as a clearly drawn proposal: one porcelain mannequin walking into a photo of the
Temple of Apollo at Side (Pixabay, CC0), behind its broken column and on to the rubble in front, with the masks
traced by hand and the camera matched to the photo by hand (`site/src/compose/`). Hand-traced masks stand in for the
automatic reading v3 would need; nothing on the page says the picture is read by itself. The FAQ grounds it: "What
drawings does it read?" now says the building model where there is one and a picture through Compose, and a new item
asks "Does it work on a photo, a render or a sketch?". Evidence for the talk: none yet beyond the hand-made demo; the
reading itself is a spike to plan.

### Features to show (author's list, plus what v1 adds)
The page shows each feature rather than describing it. The evidence column is for the talk, not the page.

| Feature | How the page shows it | Evidence for the talk |
|---|---|---|
| **Perceptant feedback for better design decisions.** Figures tell the designer what they can see, so a decision can be checked before it is drawn. | The nurse example: open the wall, and the share of routes she sees jumps | The clinic on the page: 0% of the patient's routes seen from the front desk, 45% from the counter in the opened wall (`site/public/data/clinic.json`, `example.routes_seen`); v1: Umwelt reports (4 measures), the walk, the revised drawing (ADR 0151; ADR 0152 records v1's ward demo, ~10% → ~51%) |
| **Context-aware auto-posing, across a day.** Poses come from what is around the figure. Several moments per figure, animated together, show how the space is inhabited over time. | A ward from morning to night: the same figures in different poses | v1: poses from the brief's activity words (ADR 0117); motion is spike 2 (§5) |
| **Personalised entourage communicates intent.** Figures that are the project's real users tell clients and stakeholders what the space is for, better than generic cut-outs. | Generic entourage beside project-specific figures, on the same plan | v1: Render stage, 7 figures in `image-archive/renders/` |
| **Inclusive by construction.** Because figures come from the project's people, they include children, older people and people using mobility aids, at their real sizes and eye heights. They reveal where an impaired user is cornered or cannot see. | One plan seen at a child's eye height, an adult's, and from a wheelchair | v1: measured statures per type, aid sized to ADA's 30" clear width, eye height per type; a wheelchair question for Perceive (§4.1) |
| **Reads the drawing, no setup.** Rooms, doors, windows and the entrance are found in the drawing itself. | A plan resolving into rooms, doors and an entrance | v1: Parse, IFC and 50 Swiss plans; PDF/DWG is spike 3 |
| **A brief in plain words becomes a population.** For example, "a nurse at the desk, three visitors waiting" yields figures placed, typed and posed. | Typing a brief, and figures arriving | v1: Automatic Populate (ADR 0117) |
| **Placement you can explain.** Each figure stands where the drawing supports it (movement, view out), from inspectable layers. Nothing is guessed about who people are from where they stand. | Layers fading in under the figures | v1: Syntax layers, ADR 0015, 0026 |
| **True to scale.** Measured body sizes; figures never stand in walls, and fit through doors only where a body fits. | A tight corridor with figures fitting | v1: Populate's fit test, ADR 0035, 0043, 0062 |
| **Seconds, not half an hour.** | A number counting up | Survey: 65% of 20 respondents spend more than 30 min per drawing |
| **Drawing-ready output.** Plan and section figures as clean vector, in the drawing's line weights. | A section with figures in it | Proposed: spike 1 (SOMA → SVG); v1 is raster |

### No status labels on the page (decided 2026-12-01)
The page presents the product as a whole vision and carries no Built / Tested / Proposed labels. It is presented in
person, and the author says what works today, what is in development and what is planned. This document keeps the
trace from each claim to its evidence (a v1 capture, a spike result or the v3 plan), so the talk can answer "does
this work yet?".

### Site map (first draft)
1. **Home.**
   - **Hero:** figures walking on to a real plan (a recording of v1, or a short animation).
   - **Promise:** one line about project-specific entourage, e.g. "Entourage made for your project. Figures that
     see the drawing they stand in."
   - **The plugins:** Populate, Pose, Compose, Perceive, Animate and Render, as six doors (Compose added 2026-12-05).
   - **The nurse example,** as the headline story.
   - **Generic vs project-specific,** side by side on the same plan.
   - **A gallery** of outputs.
   - **A link to the manifesto.**
2. **How it works.** In plain words, with one diagram per step: drawing → plan model → where people could be
   (layers) → figures placed and posed → what each one sees → the drawing changes.
3. **One page per plugin:** what it is for, what it shows the user (v1 output, or the proposed flow as polished
   mock-ups).
4. **Case study: the nurse station.** The demo's strongest story as a readable page, with the numbers the home page
   shows: on the clinic, the nurse at the front desk sees 0% of a patient's routes from the entrance, and 45% from a
   counter in the opened wall between reception and the waiting room (`site/public/data/clinic.json`,
   `example.routes_seen`). (ADR 0152 records v1's ward demo, the same story on the ward: about 10% from the desk and
   about 51% from the L's corner.)
5. **Research.** §3 to §3d below, rewritten as explainers:
   - the mannequin and pose data;
   - placements as keyframes;
   - layers and log-linear combination;
   - sight computed as light;
   - ingestion.

   Each one states what is known, what is proposed, and what will be tested.
6. **Manifesto (the author wants one, after Rayon's).** The theory lives here: second-order cybernetics, Umwelt,
   Colomina & Wigley, Hillier.

   Rayon's "Tooling the Ordinary" (rayon.design/blog/manifesto) is the model:
   - an essay of about 2,000 words, in a narrow reading column under a brand-coloured title card;
   - one framing paragraph, then 4–5 short sections, the first naming an overlooked majority ("the architecture of
     the 90%");
   - its values as "X over Y" ("Speed over Complexity", "Open over Siloed");
   - pull quotes in the accent colour;
   - a closing question.

   **A first draft of ours, for the author to rewrite:**
   - **The opening argument:** entourage is the most generic thing in a specific drawing. The same cut-out
     people stand in every project, and they are mostly the same body.
   - **Values:**
     - Specific over generic.
     - Perceiving over decorating.
     - Every body over the default body.
     - Explained over automatic.
     - Drawing over picture.
   - **Closing question:** "Who is this space for, and what can they see?"
7. **Roadmap.** v1 → v2 → v3, with the spikes and their pass conditions.
8. **About / thesis.** The colloquium context, the full citations and the credits (including Swiss Dwellings
   attribution).

### Voice (from §1.3)
- **Home and service pages** speak in verbs and results.
- **Research and manifesto pages** carry the theory and the citations.
- **Every number states where it came from.**
- **No formulas on the home page.**

### What v1 supplies to the page
- screenshots and short screen recordings of the workbench;
- a recording of the live demo, played back as video (no demo hooks are carried forward, §1.2);
- render outputs from the Render stage: the seven figures in `image-archive/renders/`, with their settings and
  prompts;
- numbers from the vision model and the walk (ADR 0151, 0152);
- the clinic (BSI's medical-dental test files) as the running example, as the page has it; v1's hospital ward
  fixtures behind ADR 0152.

### Small live pieces (optional, at most two)
The page is static first. One or two interactive pieces can make the argument better than a picture. Each one draws
precomputed JSON exported from v1's backend, so the site needs no server.
- **A field of view:** drag a figure on the clinic plan and see its field.
- **A pose toy:** turn one mannequin and see its plan figure.

### Build
- **Folder:** `site/` on the `v2` branch.
- **Framework (decided 2026-12-01): hand-built, the way Elephant is.** Vite + React + TypeScript, a static build
  with no server. Hand-built rather than Framer because the motion is the identity and the live pieces draw on v1's
  real data. The home page is one scroll-driven story; the deeper pages (research, case study) are ordinary pages.
- **Hosting:** a Vercel preview link is enough for reviewers. The repo stays private.
- **Brand first:** the name, the mannequin, the logo and the colour (§4.3) are chosen in a brand sprint before the
  site's visual design.

### Design direction (from the reference sites, 2026-12-01)
Studied:
- Elephant (elephant-pitch.vercel.app, AEC Hackathon NYC 2026);
- Rayon, Unstructured, Arcol and Motif;
- World Labs, Linear, Stripe, Runway, Snaptrude and The Pudding.

What the best of them share, as rules for this site:
- **Story (Elephant).**
  - The home page is a scroll story with one idea per screen, and the scroll drives the animation.
  - Pitch order (changed 2026-12-02: the biggest selling point first): automatic populating → its posed bodies →
    the twist, in big type ("What if your entourage could help you make better decisions?") → the nurse example
    (Perceive, Revise) → a day (Animate) → Render → the problem → how it reads the drawing and places the figures →
    where it stands among the alternatives → who made it. Before, the problem came first.
  - The opening plays by itself on arrival, across the whole head of the page, like Cascadeur's and Snaptrude's hero
    videos: a brief is typed over the plain drawing and the plan fills with figures as the camera pulls up to the
    whole floor; it holds, rewinds and plays again, and scrolls away like any block. It stops a little short of the
    screen so a white band shows at its foot, with an arrow down; the band carries the title, "Let us populate your
    drawings." (2026-12-02). The story then tilts that drawing to show the figures are bodies. The nav carries only
    "How it works" and "Manifesto".
  - A small pill with the name and one action (e.g. "Watch the demo") stays at the foot of the screen.
- **Show first.**
  - The product or its output fills the first screen: Rayon's app in a frame, Arcol's model with live data panels
    over it, Runway's full-bleed video.
  - Every section leads with an image. Copy is a headline and one line under it; the depth goes on the deeper
    pages.
- **Characters.** Elephant's personas, Pudding's "two main characters": a person makes the idea concrete. Here, the
  nurse and the participant types (child, adult, elderly, wheelchair user).
- **Type: two families.**
  - A sans-serif for headlines and text, and a monospace for small uppercase labels, figure numbers and data. Every
    reference site does this (e.g. Inter + Berkeley Mono at Linear, Söhne + Source Code Pro at Stripe, Waldenburg
    + Geist Mono at Rayon).
  - Large headlines (56–88 px) with tight tracking (about −2% to −4%) and a light-to-regular weight.
  - Optional: Linear and Stripe's two-tone headline, the first clause in ink and the rest in grey.
  - One serif at most, for the manifesto (as World Labs and Runway do).
- **Colour (changed 2026-12-02: many colours, not one accent; then, the same day, black and white).**
  - The site shows in black and white: one grey layer over every page (`site/src/styles/base.css`). The palette
    below stays in the tokens, under it.
  - A warm paper background and near-black ink.
  - No single colour stands for the product. Six inks, used together the way Unstructured uses its colours but
    not its colours: cobalt, signal (red-orange), marigold, jade, violet and rose. Each has a strong colour, a deep
    shade for text, two tints for blocks of colour and a light one for the dark sections.
  - Each stage owns one ink, the same wherever it appears (story chapter, plugin card, pill, manifesto section):
    the drawing cobalt, sight signal, people marigold, bodies rose, time jade, the picture violet.
  - One dependable colour for the primary action: cobalt buttons.
  - All text meets WCAG AA (4.5:1, 3:1 for large text) on the paper and on the night.
  - Data colours (the keypoint palette, fields, heatmaps) stay separate from the inks (§4.3).
  - Tokens: `site/src/styles/tokens.css`; the same values for three.js in `site/src/palette.ts`.
- **Motion.**
  - Every animation tells part of the story: figures walk on, a field of view opens, a number counts up. No
    decorative parallax.
  - Line drawings that build themselves (Linear's isometric wireframes, Runway's sketches) suit an architecture
    audience.
  - Honour `prefers-reduced-motion`.
- **Proof without customers.**
  - The survey: 65% of 20 respondents spend more than 30 minutes populating each drawing.
  - The nurse example: 0% vs 45% of the routes seen, front desk vs the counter in the opened wall (the clinic, as the
    page shows it; ADR 0152's ward demo had about 10% vs 51%).
  - 50 real plans tested.
  - Citations on the research pages.
  - Stripe's live counter shows a number can be a hero element.
- **Positioning.** Elephant's 2×2 "Everyone else does half". One example: static cut-out entourage, crowd
  simulation and image generators each in a corner, and figures that are placed by the drawing **and** see it in
  the fourth.
- **Process.**
  - Unstructured's named stages, each with a one-line headline.
  - Runway's tabs for "how it is used".
  - Here: Parse → Syntax → Populate → Umwelt, or the four services.
- **Avoid:**
  - Unstructured's own colours (its pink, lemon, mint and cyan): take its many-colour confidence, not its palette
    (2026-12-02);
  - AI-generated "architect's studio" photography (Motif);
  - dark sci-fi grids (Snaptrude).

  The last two read as generic software marketing, not as an architect's tool.

### What v2 does not do
- no upload, accounts or working tools;
- no demo hooks;
- no status labels on the page (see above).

---

## 1. The critique: what v1 taught

### 1.1 The UI shows the architecture, not what the user wants
- **Why it looks like Unstructured.io.** The structure is the same: profile cards, a Configuration/Results tab
  pair, a Formatted/JSON switch with copy and download, a "Get Code" button (which copies `layers.yaml`), and
  "Add step" to grow the pipeline (`TopBar.tsx:59-88`, `ResultsBar.tsx:57-72`). That is a document-ETL product's
  layout, applied to people in drawings.
- **The first screen is the least interesting output.** The app opens on Parse → Results, a list of element cards
  with a JSON export (`App.tsx:198-200`).
- **Getting one populated plan:** 2× Add step, type a brief, Generate. On the way are 6 visible decisions,
  including a Parse profile that isn't wired up (`ParseOptions.tsx:1`).
- **Posing one figure is buried.** It takes Populate → Results → select a seed → drag rings, and it needs a plan
  first.
- **Density.** A 208px sidebar, a top bar with up to 7 controls, a canvas bar, a tool dock, and a 360–640px right
  panel with 3 tabs, each holding whole forms. The base type is 12.5px and mostly 10–11px, with 178 `border`
  rules. `index.css` is 2,990 lines.
- **No identity.** There is no logo, brand colour or illustration. The brand is two strings in `brand.ts`. The
  favicon disappears on light tab bars.

### 1.2 The demo carries the product
- The most persuasive story (can the nurse see the patients? → change the drawing) **exists only inside the
  demo**: `setSight`, `revise` and the `DemoApp` remote API (`App.tsx:1067-1222`).
- **Other demo-only stand-ins:**
  - the household is placed by hand (`script.ts:51`);
  - renders are cached playback (`script.ts:644-647`);
  - card 1 says "Upload", but there is no upload; it is a `<select>` of server fixtures
    (`server.py:46-49`, `App.tsx:1270`).
- The intro promises "DWG, SVG or PNG" output, but only PNG and JSON exist (`Intro.tsx:40`).
- **Lesson:** in v2, build the product the demo describes, and let the demo be a recording of that product.

### 1.3 The text is thesis prose inside the UI
- "Seed" appears about 317 times in UI sources, "perceptant" 59 times, "influence" 59 times. There are also
  tolerance, z-buffer, Umwelt and isovist, plus tooltips like "Chance of a spot = max(layer value, 0.05) ^
  tolerance…".
- The intro is a set of thesis slides (Problem, Research Question, Why This Is Important to Me), and the cards
  carry academic citations.
- **Lesson:** split the voices.
  - The **manifesto and launch page** carry the theory: second-order cybernetics, Umwelt, Colomina & Wigley,
    Hillier. That is where it is strong.
  - The **product** speaks in verbs ("Populate", "Pose", "Ask") and in results.
  - The scoring formulas move to an "advanced" drawer, or out of the product entirely.

### 1.4 Process: ADR-per-tweak, and work left uncommitted
- **ADRs:** 137 in about six weeks (2026-10-17 to 2026-11-30), numbered up to 0152 because 15 numbers were never
  used (0127–0129, 0133–0139, 0145–0149); 11 of them are pure removals. Sun, visibility, clearance, turning space,
  profiles and wheelchair turning were each added, then removed. Tuning was driven by intuition and logged as
  decisions; there was no evaluation set.
- **Git:** 18 commits, and **93 uncommitted paths** (including the render stage, the demo and 23 ADRs). They were
  committed on 2026-12-01 and tagged `v1-thesis` (§0).
- **Lesson:**
  - Keep ADRs for architecture only.
  - Run experiments on throwaway branches.
  - Measure placement quality against a small labelled set of drawings before tuning weights.
  - Commit every working day.

### 1.5 Code-level debt (don't port these patterns)
- **A god component.** `App.tsx` (1,582 lines) holds 52 `useState`, 28 memos and about 51 props into `Viewport`.
  The 9 `preserve-manual-memoization` oxlint warnings mean the React Compiler gave up on it.
- **One global stylesheet.** `index.css` (2,953 lines) styles the whole workbench, with no tokens, modules or
  components behind it. The v2 site takes its styles from the brand sprint, not from this file.
- **Demo hooks in core:** `App.tsx`, `Viewport.tsx:150,177,543`, `useRenders.ts` (28 demo references, including a
  faked missing key), and a demo-tuned backend timeout (`providers.py:31`).
- **Duplicated geometry that already disagrees.** The Goldmann isopter and body occlusion exist in both
  `vision.py:335` and `viewCone.ts`, with different falloffs. Body sizes are defined in both `userTypes.ts` and
  `compose.py`. Python has two visibility engines (`sight.py`, `vision.py`).
- **Types mirrored by hand** in `api.ts` from the pydantic models. Server state lives in module dicts
  (`server.py:63-68`), and `_plans` never evicts.
- **Fixtures coupled across two languages.** `demo/script.ts:60-104` hardcodes coordinates that only make sense
  for `specs.py:411`.
- **Leftover machinery:** profiles, gates and room priors in `compose.py:94-105`, which the workbench never uses.

### 1.6 The mannequin is a dead end (and a licence problem)
- mannequin.js 5.2.3 is **GPL-3.0**, vendored, and `poser.ts` is a port of its editor, which makes it derivative
  work (`poser.ts:6-8`). **It blocks a closed-source product.**
- **Technical limits:**
  - rigid segments, no skinning, no glTF;
  - poses are fixed Euler tables (`poses.ts:15`);
  - IK is a ±0.001 coordinate-descent nudge loop (`poser.ts:249-253`);
  - **no animation** (the "walk" is a static pose slid along a route);
  - **raster output only**, with no SVG, DXF or DWG.
- **Worth keeping:** the technique in `planFigure.ts`, an orthographic top view with ID and depth passes and
  shader outlines.

---

## 2. What to carry into v3 (concepts, not code)

| Keep | Why |
|---|---|
| `PlanModel` (`model.py`): GeoJSON-like, metres, source IDs, `SourceInfo.notes`, content hash; "everything downstream reads PlanModel only" | The best rule in the repo. Make it a JSON Schema and generate the Python and TypeScript types from it. |
| Layer contract: `LayerDef` + `Params` + YAML with tests that the YAML matches the params; values 0–1; combined as a weighted mean, no vetoes | A clean plugin shape. The individual layers matter less than the contract. |
| `vision.py`: exact polygon visibility, eye height, Goldmann V4e isopters, self-occlusion | The most original, defensible code. Keep **one** copy, and let clients draw its output. |
| Deterministic `MeasureDef.phrase`: every sentence states its number, from fixed thresholds | Honest and testable. It becomes the agent's **tools** in the Perceive service (§4). |
| Render `Provider` protocol and content-addressed cache (`providers.py`, `cache.py`); the API key stays in the backend | Small and correct. Port as is. |
| Seeded, reproducible placement; synthetic IFC fixtures with ground truth | They become the evaluation set. |
| No activity inference into placement (ADR 0015) | It is a product promise: figures say only what the drawing supports. |

---

## 3. The mannequin and motion decision

*Sections 3 to 3d are v3's technical plan. They are also the source for the v2 page's research explainers (§0b).
Where they say "v2", read "the rebuilt product", now v3.*

**Recommendation: make the *pose data* the canonical asset, not an engine.** Store poses as joint rotations on
NVIDIA's **SOMA** skeleton. Every engine is then an adapter, and MotionBricks and Kimodo output drops in without
conversion.

**Facts about SOMA:**
- **Skeleton:** 77 joints plus a root, with 25 per hand. The motion models predict a 30-joint subset, with
  almost no finger motion.
- **Licence:** Apache 2.0, commercial use allowed.
- **Body shapes it accepts:** SMPL, SMPL-X, MHR (the default), Anny and SOMA's own. You supply the SMPL files
  under their own licence.
- **Mesh detail levels:** 612, 4,505 and 18,056 vertices. 612 suits plan figures and 4.5k suits sections.

| Layer | Choice | Why |
|---|---|---|
| Body | **SOMA skeleton with the MHR shape** (both Apache 2.0); later, **your own designed mannequin mesh** skinned in Blender to the SOMA skeleton | You own the look (a brand character), with no SMPL-X licence (academic only; Epic bought Meshcapade in Feb 2026) and no Mixamo redistribution issue. |
| Posing (web) | three.js / React Three Fiber; a real IK solver (FABRIK/CCD, including fingers); presets | Instant and free to serve. Posing has to happen in the browser to feel playful. |
| Plan and section **vectors** | `three-edge-projection` (silhouette, visible and hidden edges, planar cut for sections) → simplify → SVG/DXF | Solves the missing vector export in the browser. The repo is quiet (last active Apr 2024), so budget some upkeep. |
| Motion | GPU worker (Modal/RunPod): **Kimodo** for "walk this path / text + keyframes" (2D waypoints, about 17 GB VRAM, or <3 GB with the text encoder on CPU); **MotionBricks** for live inbetweening between the user's poses (real-time, TensorRT, RTX-class) | This makes the "live plan drawing" possible: joint frames stream back and the browser redraws plan figures every frame. |
| 2D cutouts | Hosted Gemini image model with depth, normal and line renders as labelled references (holds the pose inconsistently, 3–4 tries); or self-hosted Qwen-Image + ControlNet-Union, Apache 2.0, with OpenPose drawn from your own joints | Exact pose control in the self-hosted path; the existing adapter supports both. |
| High-end / 3D | Blender headless (Cycles, Freestyle) offline for hero axonometrics; Unreal/MetaHuman later, through glTF/USD export, for urban and 3D scenes | **Don't make Unreal the core runtime.** It costs a GPU per user, gives no vector output, and is heavy for one developer. MetaHuman's licence for a web runtime is unverified. |

**Not chosen:**
- Ready Player Me: the API shut down on 31 January 2026.
- VRM: an anime bias.
- Unity: no advantage over three.js here.
- FLUX.2-dev pose ControlNet and Meta Motivo: non-commercial licences.

**Open risks to check:**
- the NVIDIA Open Model Agreement terms;
- the effort of retargeting SOMA to MHR or a custom rig;
- whether MotionBricks' claimed speeds hold up;
- whether Blender 5 Line Art exports correctly headless.

**On "looks cool":** architectural entourage is *drawn*. The mesh should be a clean, designed mannequin, and the
"wow" comes from the drawing styles: line weight, poché, hatching, and motion trails in plan. That is also the
brand.

**Unreal compatibility (checked).** NVIDIA ships no Unreal plugin or Live Link for MotionBricks. Its only official
retargeter goes from SOMA to robots. Three third-party Fab plugins import Kimodo output: a Kimodo Importer, N2 Kimodo
for UE 5.7, and Embodied Space Studio. They retarget BVH onto Manny with UE's IK Retargeter. None of them is verified
by us. UE 5.7 has no built-in AI inbetweening of its own, but it can do a native equivalent: a navmesh path, then
Motion Matching, then Motion Warping to land exactly on a placement keyframe. So Unreal is a valid *output*, and SOMA
stays the source of truth.

---

## 3b. The core idea: placements become keyframes, AI fills the motion between them

This is the strongest original idea for v2. Spatial analysis decides *where* figures are and *what pose* they hold.
The motion model only decides *how they get there*. The pipeline:

1. **Placement solver** gives still frames: position, heading, pose and gaze target per figure (§3c).
2. **Route planner** (v1's fast-march `walk.py`, kept) gives waypoints about 1–1.5 m apart, around walls,
   furniture and other figures. *Neither MotionBricks nor Kimodo avoids anything:* the paper says object
   interactions are "not explicitly modeled", and the demo has "no collision detection".
3. **Motion fill:**
   - **MotionBricks** for the short hops. `target.update_from_poses()` takes any pose in the 30-joint layout. Each
     generation is 24–64 frames (0.6–1.9 s). Hops chain one after another: "stand at A → walk → sit at chair B".
     Its "smart primitives" (sit, pick up, vault…) attach to objects through trigger volumes and keyframes.
   - **Kimodo** for whole routes authored offline: text plus keyframes, plus 2D waypoints or a dense root path.
     It runs for at most 10 s, accepts fewer than 20 constrained frames, and needs 17 GB of VRAM, or under 3 GB
     with the text encoder on the CPU.
4. **Clean-up:** foot locking from the heel and toe contact channels, which both models output; fixed hand poses
   blended in, since fingers aren't predicted.
5. **Bake on the backend** (NVIDIA GPU, TensorRT) → glTF clips → three.js draws the plan or section figure every
   frame. This is the "live plan drawing".

**Gaps to plan around:**
- **Figure-to-figure interaction:** neither model does multi-person motion. Generate each person separately with
  matched constraints: facing roots, or both hands at one point on the same frame for a handover. Research models
  exist (InterGen, InterControl, in2IN, InterMask ICLR 2025, InterMoE AAAI 2026), but their licences are
  unverified and the InterHuman dataset is non-commercial.
- **Wheelchairs, canes and walkers:** almost certainly not in the training data, so they need procedural motion.
- **Body proportions:** the models were trained on one proportion. Vary the SOMA shape, keep the rotations, and
  scale the root path by leg-length ratio.
- **Export:** MotionBricks has no documented BVH/FBX/USD export, and SOMA → glTF is undocumented (go via USD or
  Blender). Kimodo writes NPZ and BVH.
- **Licences:** the weights are under the NVIDIA Open Model Agreement (commercial allowed, with Trustworthy-AI
  terms). Kimodo's SMPL-X model is research-only. MotionBricks' 15k FPS claim has not been reproduced. Its runtime
  says 30 joints and its paper says 27.

---

## 3c. Spatial syntax and layers: critique and redesign

### What v1 actually has
- **Only 2 layers.**
  - **Path Activity:** all-pairs room trips, fast-march routing, D-infinity flow accumulation, then blur.
  - **Exterior Visibility:** the angle of windows each cell sees, scored on EN 17037 steps.
- **Neither is space syntax.** There is no VGA integration, mean depth, connectivity or through-vision, and no
  angular choice. Path Activity is closest to *metric betweenness* and should be described as that.
- **Placeholders only:** Focal points, Approach axes, Refuge edges.
- **Nine removed layers.** Isovist, sun, wall clearance, turning space and others were each dropped on author
  preference or low contrast, never against data.
- **Poses are unrelated to place.** They come from brief words in brief order (`App.tsx:1025-1031`), so "cooking"
  does not land at the kitchen.
- **Sitting is never done.** A `seat` placement exists but nothing uses it. Wheelchair users stand. Groups don't
  exist. Spacing uses the largest radius for everyone.

### "Logarithmic layering": what is actually standard
There is no single standard; the log shows up in two different places.
1. **Per measure (space syntax).** Skewed measures get logged, e.g. NACH = log(choice+1)/log(depth+3) (Hillier,
   Yang & Turner 2012). That transforms *one layer*. Adopt it for the syntactic layers.
2. **Combining layers (log-linear / product of experts / discrete choice).** score = Σ βᵢ·log(max(vᵢ, εᵢ)), and
   P ∝ exp(score). This is a weighted geometric mean.
   - **It is standard in:** pedestrian choice models (multinomial logit), ecology's habitat-suitability and
     resource-selection models, and MaxEnt.
   - **GIS suitability** still mostly uses the arithmetic mean, i.e. what v1 does.
   - **v1 is already half log-linear:** `max(v,0.05)^1.5 = exp(1.5·log v)`, but the log sits *outside* an
     arithmetic mean.

**Recommendation: switch to log-linear combination.** Why it scales as layers are added:
- **No flattening.** An arithmetic mean dilutes each layer by about 1/n, so the field goes grey as layers are
  added. Log-linear keeps each layer's own βᵢ, so evidence adds up.
- **Readable weights.** βᵢ reads as "0.1 more of this layer makes a cell e^(0.1β)× as likely".
- **Soft vetoes only.** The per-layer floor εᵢ keeps "black never impossible" (ADR 0026's intent).
- **Tolerance disappears.** Total sharpness becomes Σβ.
- **Weights can be fitted from data,** which is the real reason. Annotate figure positions on a few plans, then fit
  β with L1-penalised conditional logit or MaxEnt (= an inhomogeneous Poisson point process). The minimum spacing
  makes the whole model a known *hard-core Gibbs point process*, which is defensible in a thesis.
- **Optional UI control:** one "AND ↔ OR" slider (OWA, Yager 1988) instead of per-layer weights.

### v2 layer taxonomy (4 families)
1. **Syntactic / global:** VGA integration and through-vision (log-normalised), angular choice as NACH, and
   metric betweenness (v1's Path Activity, renamed).
2. **Local geometric:** isovist area and openness, a prospect-refuge ratio (Dosen & Ostwald 2016; the evidence is
   mixed, so call it a hypothesis), exterior view, edge distance.
3. **Affordance / furniture,** from geometry only: seat edges, counter and desk fronts, door approaches. Here the
   placement chooses the pose (seated at a chair, standing at a counter), still without guessing activity
   (ADR 0015).
4. **Social / figure-to-figure:** *pairwise terms, not grids.* Proxemic distances (Hall: 0.45 / 1.2 / 3.6 m);
   F-formations (Kendon): pick a shared o-space, then place members on a ring facing in; hard-core spacing
   per body size. Sample one figure at a time (sequential Gibbs).

### Evaluation (v1 had none)
- **Data:** a small annotated set of plans, with positions marked by hand or taken from Gehl-style behaviour
  mapping.
- **Metrics:** held-out log-likelihood, the continuous Boyce index and AUC (made for presence-only data), and
  Ripley's K or pair-correlation for the spacing.
- **Baseline:** v1's arithmetic mean. Weight changes are justified by these numbers, not by an ADR.
- **Learned scene-population research** (POSA, GenZI, InHabit 2026…) needs 3D meshes and activity labels, and is
  mostly SMPL-X and non-commercial. Read it, but don't build on it.

---

## 3d. Field of view: what "seeing" must become

### v1 today
v1 computes an exact **2D visibility polygon with an analytic height test.** It is not 3D. The Goldmann V4e
isopter is applied per eye, and the body counts as two cylinders. **Weaknesses:**
- **Furniture never blocks sight:** the vision context is the stripped plan (`server.py:121-129`), although walk
  routes *do* avoid furniture. That is inconsistent.
- **Other figures never block sight** (`vision.py:57`).
- **Every door is open and every glass is clear;** unknown sills count as clear.
- **Wheelchair users see from standing eye height.** The body cylinder is scaled from eye height, not taken from
  the posed body.
- **No eye movement and no field of regard;** a single eye point.
- **Two drawings of the field.** The backend's linear ranking by depth is unused. The frontend draws a fixed cubic
  falloff from 0.875 to 2.5 m (`fov.ts:15-31`), and the docstring at `vision.py:549` says otherwise. The isopter is
  also re-implemented in TypeScript and GLSL.
- **Shares count plan bearings, not solid angle.**
- **Slow and serialised:** a global lock (`server.py:381`) at about 5–10 ms per figure, plus a 50 ms debounce.

### v2: sight computed from the posed 3D body, as a *light*
"Seeing" uses the same technique as shadow mapping: each eye is a point light, so whatever it "lights" is what
it sees.
1. **The eyes are on the posed mesh.** Use the head joint plus an offset, or eye joints if SOMA has them
   (unconfirmed; SMPL-X does). That gives true eye height whether seated, in a wheelchair, crouched or as a child.
2. **Gaze = body yaw + head angle from the pose + the eyes' turn within the head.** The eyes alone move up to
   about 20–25°, beyond which the head joins in; the eyes' limit is about ±40–45°. **Gaze targets come from
   placement geometry:** the desk a figure sits at, the other member of an F-formation, or about 1.5 s ahead on a
   route. Never from activity words.
3. **A depth cube map from each eye** (6 × 128²). The occluders are walls, *furniture*, *other figures* (612-vertex
   LOD) and the figure's own body, which replaces the cylinders. Doors take an open/closed state and glass a
   transparency.
4. **One pass over the floor (and walls and furniture surfaces)** per figure. Each point goes into head
   coordinates, then through a Goldmann field-mask texture (keep v1's V4e table; cite one source), then a depth
   test. The results add up into a plan-resolution texture:
   - each figure's view;
   - the union ("who sees this spot");
   - **mutual visibility** (who sees whom): this drives the nurse example.
5. **Two fields:** the *instant* field (where the eyes point now) and the *field of regard* (everything head and
   eyes can reach).
6. **Numbers come from the same buffers.** The 3D isovist volume is Σ solid angle × r³/3 (Morello & Ratti 2009).
   Shares are weighted by solid angle. Optional weighting by eccentricity, but no learned saliency, to stay
   interpretable.
7. **One implementation.** It runs in the browser (WebGL or WebGPU). The backend agent calls the *same* code
   headless, or a tested port, to answer questions. No second copy that drifts.
8. **Budget:** about 300 small render passes plus 50 floor passes for 50 figures, an estimate only. Recompute
   only the figures that moved, and spread updates across frames during animation.
9. **Validation:** check it against architectural eye-tracking studies (Tural & Tural 2024 in VR; the Luo et al.
   2026 review). Make "what the figure sees" a first-person preview, so a user can check it with their own eyes.

---

## 4. The product shape (v3; the v2 page proposes it)

### 4.1 Services, not a pipeline
Now called **plugins** (working name, §0b), with Render as a fifth. A home screen with 3 (later 4) doors. Each starts from a different object, needs at most about 2 decisions, and
ends in an export.

1. **Populate** (start: a drawing). Upload PDF/PNG/DXF/IFC → figures appear, placed and posed → drag, or type a
   brief → export SVG/DXF/PNG layers. Parse and the layers run silently; the weights sit behind "advanced".
2. **Pose** (start: a figure; no plan needed). Pose one mannequin (presets, IK, body type, aid) → pick a view (plan,
   section, elevation, axonometric) and a style (line, poché, render) → download the 2D asset. **This is the
   easiest way in and the most shareable,** and over time it builds a pose library.
3. **Perceive** (start: a question about a drawing). "Can the nurse see the doors?", "Where is a wheelchair user
   cornered?" An **agent** turns the question into calls to deterministic tools (visibility, walk, measures,
   revise), then answers with numbers and shows proposed drawing changes. The LLM only orchestrates and explains;
   every claim comes from a tool. This turns the demo's steps 11–12 into the product.
4. **Animate** (later). Poses plus a path → a live animated plan drawing (Kimodo/MotionBricks) → GIF/MP4/Lottie.

### 4.2 The biggest technical risk v1 never faced: ingestion
Real users have **PDFs, images and DWG**, not IFC or Swiss JSON. v2 needs to:
- extract walls, doors and rooms from raster and PDF plans (a plan-recognition model and/or vectorisation, then a
  vision-LLM pass);
- read DXF (`ezdxf`);
- let the user correct the result by hand, cheaply.

This needs a spike before anything else; it decides whether Populate and Perceive work on real drawings.

### 4.3 Brand
- **Name: shortlist with meaning.** Trademark and domain checks are still needed. Figurant is chosen for now
  (2026-12-02), after a round of twenty one-word names sorted the way AEC startups name products.
  - **Figurant**: French for a film extra, so entourage literally. It keeps the *-ant* lineage of
    "Perceptant", and the figures become "figurants". A web search (2026-12-01) found no software product by
    this name.
  - **Onlooker**: a figure that stands and looks, which is the product's difference (it sees the drawing).
  - **Stand-in**: in film, the person who stands on the actor's mark while the lights are set. The figures stand in
    for future occupants while the design is set.
  - **Perceptant**: v1's own word, the most ownable, but clinical.
  - **Taken:** Umwelt (Umwelt.AI, HR software) and Isovist (isovists.org, an architecture analysis app). Avoid
    InHabit too: it is a 2026 scene-population paper (§3c).
  - **Staffage**: the art-historical term for the small figures added to landscape and architectural paintings.
    Scholarly and specific.
  - **Walk-on**: a bit-part actor, and the figures walk on to the drawing. Playful, and it suits the Animate
    service.
  - **Cameo** or **Extras**: lighter, more consumer.
  - "Cybernetic Figures" survives as the **manifesto's title**, and as the thesis.
- **Identity.**
  - The designed mannequin is the mascot, and the logo is its silhouette in plan, a mark only this product can
    have.
  - Six inks against paper-white and ink, each stage owning one (§0b, Colour; changed 2026-12-02 from one warm
    signature colour).
  - Large display type and generous space.
  - Motion is part of the identity (figures walking on to the page).
  - Data colours stay separate from brand colours, keeping v1's good rule.
- **Launch page:** a hero where figures walk on to a real plan, three service doors, a gallery of outputs, then
  the manifesto link.
- **Manifesto:** 5–7 short theses: from symbol to perceiver; drawings that look back; second-order loops;
  honesty (figures say only what the drawing supports).

The launch page described here is v2 (§0b): brand work comes before the site.

### 4.4 v3 architecture, briefly
- A monorepo:
  - `schema/`: PlanModel and Pose as JSON Schema, with generated Python and TypeScript types;
  - `core/`: Python geometry, vision, layers and measures, one copy only;
  - `site/`: the launch site (v2, already there);
  - `app/`: the product's web app;
  - `workers/`: GPU motion and image.
- **Frontend state:** one store (Zustand), split into slices per service. Routes per service share the plan
  viewer and the figure viewer.
- **Agent:** Claude with tool use, the tools being the `core` measures. Keep its transcript next to the result so
  every answer can be audited.
- **Demo:** a scripted Playwright/automation run, or a recorded video, against the real app. There are **no demo
  hooks in app code**.
- **Process:** an architecture-only decision log, a small labelled evaluation set, CI running the tests, and
  commits every day.

---

## 5. Order of work

### Now: archive v1 (done 2026-12-01)
- **v1 archived:** the uncommitted work was committed on `main` and tagged `v1-thesis`.
- **`v2` branched:** the `v2` branch was created and this document lives there.
- **Backup branches deleted:** `demo-hospital`, `demo-nurse`, `demo-render`, `demo-sight` and `demo-stress` held
  nothing that is not in `main` or deliberately removed by an ADR.
- **Renders archived:** the seven Render-stage figures are in `image-archive/renders/`.

### v2: the launch page (winter)
1. **Brand sprint.** Pick the name, design the mannequin, the logo and the colour, and write the one-line promise
   and the manifesto's theses.
2. **Content plan.** Write each page of the site map (§0b) as text first, and note beside each claim what backs it (a
   v1 capture, a spike or the v3 plan), for the talk rather than the page. List the v1 screenshots, recordings and
   numbers each page needs.
3. **Capture v1.**
   - Record the live demo and short clips of each workbench stage.
   - Export the renders, and the precomputed JSON for any live piece.
4. **Wireframes.** The home page, one service page, and the research page template (Figma, before any code).
5. **Build `site/`.** Static pages first, then at most two live pieces.
6. **Explorations that become page content.** These spikes are cheap and produce visuals and numbers the research
   pages can show:
   - **2c, layer combination** (2–3 days, Python only): annotate positions on about 5 plans, then fit log-linear β
     against v1's arithmetic mean. Report the Boyce index and the held-out log-likelihood. Pass: a clear win, or
     a documented reason to keep the mean.
   - **1, mannequin** (about 1 week): load the SOMA/MHR body as GLB in R3F (the 612 and 4.5k-vertex levels), add
     IK posing, and export the plan silhouette and a section cut to SVG with three-edge-projection. Pass: a posed
     figure exported as clean SVG in plan and section. This also yields the mascot's first drawings.

### v3: the product (spring 2027)
Start with the spikes that decide whether the product works on real drawings. Their results become new content for
the v2 page.
- **3, ingestion** (about 1 week): get walls, doors and rooms from 3 real PDF/PNG plans into a PlanModel, with a
  correction UI. Pass: v1's layers run on them. This is the biggest risk (§4.2).
- **4, agent** (2–3 days): wrap `vision`, `walk` and the measures as tools on the hospital fixture. Pass: "can the
  nurse see N06's door?" answered with numbers, plus a proposed revision.
- **2b, 3D field of view** (about 1 week): a depth cube from the posed eye, the field mask in head coordinates, and
  furniture and other figures as occluders. Pass: the nurse example reproduced, with the desk and other people now
  blocking sight, and its numbers compared with v1's `vision.py` on the same scene.
- **2, keyframes → motion** (3–4 days): two v1 placements on the hospital fixture (standing at the desk, and at a
  door) as SOMA poses, plus `walk.py` waypoints, with the motion between them filled by MotionBricks (on a local or
  rented RTX GPU) or by Kimodo's Hugging Face demo. Pass: a 5–10 s clip with locked feet, drawn as an animated plan.
- **Decide where v3 lives** (most likely `app/` beside `site/`, §0), then build the services in the order Populate,
  Perceive, Pose, with Animate last.

## Verification
- **v2:**
  - Every image and number on the page comes from a real v1 capture, a spike result or a clearly drawn proposal.
  - The content plan records which is which, for the talk.
  - The page reads as one system: two type families, one accent, motion that tells the story.
- **Spikes:** each one's pass condition above is its test.
- **The v3 build:** it starts once spikes 3 and 4 pass and the name and identity are chosen. Spikes 1, 2 and 2b
  can run alongside the build.

## Still unverified (check before relying on it)
- Whether SOMA has eye joints.
- MotionBricks: 27 joints (paper) vs 30 (runtime); its 15k FPS claim; whether it can export at all.
- The SOMA → glTF route.
- The Fab Kimodo plugins (untested).
- Licences of the multi-person motion models.
- The MetaHuman licence for a web runtime.
- The NVIDIA Open Model Agreement terms.
- Whether Blender 5 Line Art exports correctly headless.
- The exact constants of NAIN.
- The normal visual-field table: one authoritative source (38 CFR 4.77) and its values.
