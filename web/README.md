# Heatmap workbench

React + TypeScript + Vite UI for the pipeline's steps on furniture-free plans: Parse, the field's layers (Syntax),
seeds and posable participants (Populate), and what each participant sees (Sense).
It talks to the backend API (`uv run ke serve`, port 8000), which Vite proxies under `/api`.

```sh
npm install
npm run dev           # http://localhost:5173
npx tsc -b            # type-check
npm run lint          # oxlint
npm run format        # Prettier (npm run format:check to verify)
```

| file              | role                                                                          |
| ----------------- | ----------------------------------------------------------------------------- |
| `src/App.tsx`     | state: plan, layer parameters, influence, the drawn arrangement and its edits |
| `src/api.ts`      | typed client for `backend/src/kinematic_entourage/server.py`                  |
| `src/colormap.ts` | layer combination (mirrors `field/compose.py` `combine`) and raster rendering |
| `src/components/` | viewport, plan overlay, panels, toolbars, icons                               |
| `src/mannequin/`  | participant mannequins, their viewer and plan figures (see its README)        |
| `src/sense/`      | the Sense step's fields of view and reports, fetched from the API             |
| `src/vendor/`     | mannequin.js, vendored (GPL-3.0, see its README)                              |

See `CLAUDE.md` for the project rules.
