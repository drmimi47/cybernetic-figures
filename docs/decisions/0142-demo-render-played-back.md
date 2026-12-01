# 0142 Demo: the Render step played back from the cache

Status: proposed (2026-11-11). Amends 0141 (the step re-rendered one figure live whenever a key was set, and
rendered every figure when nothing was cached).

## Context
Each render is a paid call to the image model. The author wants the demo to cost nothing on every run: the
household rendered once with the real key, and the demo showing a key being typed and Render being clicked,
the people appearing from the cache.

## Decision
- The Render step turns on the renders' **playback** (`useRenders.setDemo`, `DemoApp.demoRenders`) for its run:
  - the panel asks for a key as if none were set; the cursor types `demo-key-never-sent` (masked) and clicks
    Set, which only shows the key as set: **it is never sent**, not even to the local server;
  - the cached renders are hidden as playback starts (mannequins on the plan), and Render shows each again after
    a moment's "rendering…" (1.1 to 1.8 s, three at a time); a figure with nothing cached stays a mannequin;
  - **the image model is never called** during a demo, with or without a real key set.
- Leaving the step (or the step ending) turns playback off: the cached renders and the server's real key status
  come back, so Umwelt shows the renders.
- The card no longer says a render is made live: "Each render is made once and kept, so a replay costs nothing."
- The household's renders are made once by hand: the real key set (Render panel or `GEMINI_API_KEY` in `.env`),
  the demo household placed with the style line `casual Sunday clothes at home`, Render clicked.

## Consequences
- A demo run costs nothing and works offline once the five renders are cached.
- Changing the brief, the household's poses or `DEMO_STYLE` changes the cache keys: the renders are made again by
  hand before the demo shows them.
