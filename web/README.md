# Heatmap workbench

React + TypeScript + Vite UI for tuning the field's layers and placing seeds on furniture-free plans.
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

See the root `README.md` and `CLAUDE.md` for the project rules.
