# Figurant: the v2 site

The v2 launch page for *Cybernetic Figures* (working name Figurant): a scroll-driven story of project-specific
entourage, then the sections that make the case, and a manifesto. The plan is `docs/v2/review-and-brief.md`.

Static Vite + React + TypeScript + three.js. No API: every plan, field, population, view and route it draws was
computed by v1 and exported once into `public/data/` (`scripts/export_clinic.py` for the story's clinic,
`scripts/export_v1_data.py` for the rest); the renders in `public/renders/` come from v1's Render stage.

## Run

```
npm install
npm run dev        # http://127.0.0.1:5190 (SITE_PORT to change it)
npm test           # Vitest: the story script and cast, keypoints, gait (tests/)
npm run build      # type-check, then build into dist/
```

Ports 5180 and 5181 are the workbenches, 5173 and 5174 another project.

## Pages

- `/`: the story (`src/story/`), then Every body, Plugins, Where it stands, Values and the closing question
  (`src/sections/`). The story opens by itself: a brief is typed over the clinic as a plain drawing, the figures pop
  up in a wave from the front desk (a marigold mark under each, so they read from far above) while the camera pulls
  up to the whole floor, and the title arrives. Scrolled, the drawing tilts to show the bodies, porcelain and then
  their skeletons (Pose); a question is set in big type; then Perceive, Revise, Animate, Render, the problem, Read and
  Populate. (The order before 2026-12-02, opening on the problem, is in commit `9c46d07`.)
- `/manifesto`: the essay and its plates (`src/pages/Manifesto.tsx`).
- `/lab`: every body and pose side by side, for tuning the mannequins; not linked.
- `/looks/` (dev only, not in the build): the mannequin studies, five ways to draw the figures on the same rig and
  poses (`src/looks/`). As one self-contained page: `npx vite build -c vite.looks.config.ts`, then
  `node looks/inline.mjs <out.html>`.

## How it is built

- **The story.** `script.ts` maps the scroll position P (chapter index + progress through it) and the opening's
  progress (0..1, played by time and hurried on by the scroll, `OPEN`) to one state, purely: camera shot and every
  value the stage shows, as keyed tracks. `stage.ts` draws that state; `Story.tsx` reads the scroll, plays the
  opening, eases toward the scroll and fades the chapter copy. To change what happens when, edit the tracks in
  `script.ts`.
- **The plan as read, and its circulation.** `syntax3d.ts` draws the plan as read (Read, seen straight down: each
  space of the access graph a dot in its kind's ink, sized by its area, arriving a door at a time out from the main
  entrance) and Path Activity's trips (Populate), each over its layer's own heatmap; v1's Parse results are named on
  the plan as its workbench lists them.
- **What a figure sees.** The nurse's views are drawn as v1 draws a field of view (`web/src/components/PeopleLayer.tsx`):
  a flat fill, the part both eyes see over it, a thin edge and a dashed line of sight, with the walls over it; the
  patient's routes are v1's dotted routes, solid where the view takes them in.
- **The cast.** `cast.ts` gives each body v1's Populate placed a type and the pose its surroundings suggest (bench,
  exam table, counter, corridor, room), walkers on v1's routes between the clinic's rooms (`WalkerSim`: each keeps
  right, waits behind anyone ahead, turns back if kept waiting), patients on the exam tables, people on the benches,
  and the generic cut-outs. The export stages every position clear of walls, furniture and one another; the tests
  check it (`tests/story.test.ts`).
- **The mannequins.** `src/three/`: porcelain parts (`sculpt.ts`, built at detail 1 for close-ups and
  `CROWD_DETAIL` for the story's crowd) on a rig (`rig.ts`), measured bodies (`body.ts`), poses in degrees
  (`poses.ts`) and one instanced mesh per part for a whole crowd (`crowd.ts`). Walkers step by `gait.ts`: planted
  feet (heel, flat, toe) reached by two-bone IK, the cycle advanced by distance walked; wheelchair users push their
  rims (`pushPose`), a walking cane plants with the left foot.
- **The skeleton.** `keypoints.ts` reads 18 keypoints off the rig (the head as one point at eye height, a neck midway
  between the shoulders, COCO's twelve body joints, a heel and a toe each side) and
  holds the keypoint palette (`--kp-*` in `tokens.css`); `skeleton.ts` draws them for a crowd. `Crowd.setXray`
  glazes the bodies over their skeletons: the story's Pose chapter (the `xray` track) and the lineup's looking
  figure use it. The skeleton is drawn from the joints the figure is posed by; nothing is estimated.
- **Design tokens** live in `src/styles/tokens.css`; names and lines in `src/brand.ts`.

## Data and credit

The story's clinic is BSI (2020) "Medical-Dental Test Files," buildingSMART International (CC BY 4.0), downloaded to
`data/external/clinic/` (not committed). Its loose furniture (waiting benches, exam tables, the front desk) is added for
this page by `scripts/clinic_plan.py`, which also draws the nurse example's revision (the wall between Reception and
Central Waiting out, a counter in the opening); the export leaves wall-hung items off the drawing and draws the stair,
its rails and the elevator at their plan heights. The apartment in Every body is from Swiss Dwellings v3.0.0
(Archilyse AG, CC BY 4.0).

To refresh the data, from the repo root (v1 runs in-process for the clinic; the rest needs a v1 API on port 8000):

```
python -m uv run python site/scripts/clinic_plan.py         # the clinic's plans, from data/external/clinic/
python -m uv run python site/scripts/export_clinic.py       # clinic.json and the layers' PNGs (a few minutes)
python -m uv run python site/scripts/export_v1_data.py      # access.json and household.json
```
