# 0141 Demo: Render, cached and one live

Status: proposed (2026-11-10). Amends 0115 (the walkthrough's steps).

## Context
The Render step (0140) needs a key, a network and a few seconds per figure; a live demo has none to spare.
The author wants the household's renders to appear at once from the cache and one figure made again live to
show it working.

## Decision
- One step, "Render · figures from a key", right before Umwelt. Its run brings the workbench to the Swiss
  plan and the household as every step does (`household`), puts the teenager back in its brief pose (the
  adjust step turned it, and a cached render fits only the pose it was made from), opens Render and types the
  style line `DEMO_STYLE` ("casual Sunday clothes at home").
- **Cached and key set**: the five renders appear from the cache, then the cursor clicks ↻ on the grandparent:
  rendered live, or its cached render stays if the call fails or takes over 25 s.
- **No cache, key set**: the cursor clicks Render; all five are rendered and cached for every replay. This is
  how the cache is made: with `GEMINI_API_KEY` in `.env` (or pasted in the panel), play the demo once to this
  step and let it finish (or, by hand, Render the household with the same style line).
- **No key**: the mannequins stay, the panel says renders need a key, and the step finishes without an error.
- Umwelt follows with the renders shown, its fields of view under them; the toggle in Render switches back.

## Consequences
- The demo stays offline once the cache exists; the live render is the only call, and it cannot break the
  step.
- The cache is keyed by the style line and the brief poses: changing `DEMO_STYLE`, `BRIEF` or the poses
  means making it again.
