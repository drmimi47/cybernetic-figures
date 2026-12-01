# 0140 Render: each perceptant as a person seen from above, by an image model

Status: proposed (2026-11-10). Amends 0076 (the pipeline's steps) and 0015 (see the note on appearance).

## Context
The mannequins read as figures, not people. With an API key for an image model, each posed mannequin can be
painted as a realistic person in the same pose, seen from above, so the drawing gets custom entourage that fits
its plan instead of stock cutouts. The author chose Google's Gemini image generation, the cutout made here, a
key that never reaches the browser, and a cache so the demo replays offline.

## Decision
- **A fifth step, Render**, between Populate and Umwelt (`stages.ts`; the top bar, the Intro's pipeline and the
  "Choose a drawing" card list five).
- **What is sent** (`web/src/render/refs.ts`): the posed mannequin on flat chroma green, (1) from directly
  overhead by the plan figure's own camera (`planView.ts`: the same square, head toward the top), and (2) from
  the front and a little to its right, to tell its limbs apart; plus the pose measured in its own frame (hands,
  feet and pelvis as shares of its height, elbow and knee bends, the gaze's turn and pitch, the torso's lean).
- **The prompt** (`render/prompt.py`, `PROMPT_VERSION`): each image's role stated ("Image 1 is the overhead
  pose reference … match its pose, orientation, position and scale exactly"), the posture worded from the
  measurements by fixed thresholds, a true plan view (not three-quarter), whole body centred at the
  reference's scale, a flat `#00FF00` background with no shadow, no props except a wheelchair for an aid.
- **Appearance comes from the type and one style line only.** The type gives an age (adult, teenager, child,
  elderly), the aid a wheelchair, and the Render panel's one style line ("casual Sunday clothes") dresses every
  figure; everything else is asked neutral. The brief's activity words never reach appearance. *Note on 0015:*
  0015 keeps figures unclassified by body type or gesture; a render is drawn from the pose already set and the
  type already chosen, and adds no classification of its own.
- **The cutout** (`render/chroma.py`): Gemini gives no transparency, so the background colour is read from the
  image's border (pure green if that is not green enough), alpha ramps from each pixel's greenness
  (g − max(r, b)) relative to it, green spill is clamped out (g ≤ max(r, b)), islands under 0.2% of the
  image are dropped and the alpha is feathered 0.6 px. The figure is then registered onto the reference's
  square: scaled evenly and moved so its box lands on the mannequin's box (a wheelchair's 0.7 × 1.08 m
  instead, for an aid). Pillow reads and writes the images; it was already installed with matplotlib and is
  now declared (`pillow>=10`), since the stdlib cannot read the JPEG or WebP a model may return.
- **On the plan**: full colour, no outline or shadow, at the seed, turned to its heading, filling the square
  the mannequin fills (`PeopleLayer`). In Render and Umwelt the renders replace the mannequins wherever one
  exists; Mannequins / Renders in the panel switches back. Populate always shows the mannequins (posing them
  changes the render's key, so a stale render is never shown).
- **Provider adapters** (`render/providers.py`): Gemini over REST, `models/gemini-3.1-flash-image:generateContent`
  (Nano Banana 2, stable; one constant), the key in the `x-goog-api-key` header, `responseModalities: ["IMAGE"]`,
  1:1 at 1K, the last non-thought image part taken. `mock` (KE_RENDER_PROVIDER=mock, not in the UI) tints the
  overhead reference for offline work and tests. Errors come back short: no key, key not accepted, quota,
  declined, no connection, too long.
- **The key** (`render/keys.py`): held by the local backend only. First found wins: a key pasted in the panel
  (POSTed once, kept in memory, never written), `GEMINI_API_KEY` in the environment, then `GEMINI_API_KEY` in
  `<repo>/.env` (gitignored; `.env.example` committed; read by a small stdlib parser, never overriding the
  real environment). It is never logged or returned; the panel shows "Key set ✓" and where from.
- **The cache** (`render/cache.py`): `data/renders/<key>.png` and `.json` (gitignored). The key hashes the
  posture (mannequin.js's record, rounded), type, aid, height, style line, model id and prompt version; a
  figure costs a call once. The panel looks the cache up whenever the step shows, so cached renders appear at
  once.
- **The panel**: key field (or "Key set ✓ · change"), style line, Render (every figure without a render,
  three at a time), each perceptant's state (queued, rendering, done, failed with retry; ↻ renders a done one
  again, keeping it if the new one fails or takes over 25 s), Mannequins / Renders.

## Consequences
- With a key, a plan's perceptants become people dressed for it in a few seconds each; without one, the
  step shows the mannequins and says renders need a key.
- A render shows only the pose and framing the model managed; registration fixes scale and place, not a
  limb drawn wrong. ↻ asks again.
- Another provider is one class in `providers.py`; the cache keys by model, so its renders never mix.
