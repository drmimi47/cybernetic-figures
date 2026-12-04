# The human body (retired 2026-12-03)

One continuous porcelain body with human proportions, built from signed distance fields in a worker and skinned to
the site's rig on the GPU. It was the site's mannequin for part of 2026-12-03 (`human` in `src/three/bodyStyle.ts`),
until the lay figure (`src/three/lay.ts`) replaced it. The lay figure came with a new skeleton, so this body would need
its own rework to follow it.

Kept here as it was, not compiled, not tested and not drawn (`tsconfig.json` includes only `src` and `tests`;
`vite.config.ts` leaves `attic/` out of the tests). Its imports still point at `src/three/` as they did:

- `anatomy.ts`: the body's fields, its builds per detail level, the worker's packing;
- `anatomyWorker.ts`: the worker that built it off the page's thread;
- `sdf.ts`: the distance-field primitives and surface nets;
- `skin.ts`: the joints' texture, the skinning shader and the Pose window's skinned figure;
- `anatomy.test.ts`: its tests.

To bring it back, move these files into `src/three/` (the test into `tests/`), restore `human` in `bodyStyle.ts`,
`crowd.ts` and `pose/scene.ts`, and fit `anatomy.ts` to the skeleton in `rig.ts`.
