/** Under the hood's words (sections/Stack.tsx), in one place so tests/stack.test.ts can hold them to what the page
 *  may say: after Elephant's stack table, one row per stage of the pipeline, its number, its name (the plugins' names
 *  where a plugin is the stage), one short line and what it runs on. Each technology named is one the project uses or
 *  documents for that stage; the source behind each row is noted beside it, for the talk. Where a stage is a spike or
 *  a proposal (Animate, Compose), its tech line names the approach the docs give, not a library. */

export interface StackRow {
  /** two digits, as the table shows it */
  n: string
  name: string
  /** one short sentence */
  line: string
  /** what it runs on, in the order it runs; set in capitals by the stylesheet, so written here as it is spelt */
  tech: string
}

export const STACK_COPY = {
  title: 'Under the hood.',
  soft: 'Each step, and what it runs on.',
  rows: [
    {
      // backend ingest/ifc.py (IfcOpenShell: walls cut at two body heights, spaces, door swings), model.py (the
      // PlanModel, Pydantic over Shapely geometry); pyproject.toml; ADR 0001
      n: '01',
      name: 'Read',
      line: 'Reads the building model into walls, doors, rooms and heights.',
      tech: 'IFC from Revit · IfcOpenShell · Shapely',
    },
    {
      // field/layers/path_activity.py (fast marching, scikit-fmm), exterior_visibility.py (EN 17037:2018 view-out
      // levels), seeds/populate.py (sampling by max(value, 0.05) ^ 1.5); ADR 0006, 0013, 0016, 0051
      n: '02',
      name: 'Populate',
      line: 'Scores every spot on the floor from the drawing, and places bodies where they fit.',
      tech: 'Fast marching · EN 17037 view angles · weighted sampling',
    },
    {
      // web/src/mannequin (mannequin.js, vendor/mannequin; ADR 0054), poser.ts and site/src/pose/moves.ts (two-bone
      // IK); web/src/brief.ts (fixed word rules, no model; ADR 0117)
      n: '03',
      name: 'Pose',
      line: 'Turns the brief’s words into 3D figures you can pose by hand.',
      tech: 'mannequin.js on three.js · two-bone IK · word rules',
    },
    {
      // field/vision.py (the view across the plan, on Shapely; ADR 0089), sense/measures/ (view depth, view out,
      // floor seen, enclosure: four measures, phrased from fixed templates; ADR 0087)
      n: '04',
      name: 'Perceive',
      line: 'Measures what each figure sees across the plan, and says it in numbers.',
      tech: 'Plan visibility on Shapely · four measures · fixed phrases',
    },
    {
      // sense/walk.py (shortest routes where the body fits; ADR 0151, 0152); brief §5 spike 2 (keyframes to motion);
      // site/src/three/gait.ts (a walk whose feet stay where they land)
      n: '05',
      name: 'Animate',
      line: 'Walks figures along the shortest routes their bodies fit.',
      tech: 'Shortest routes · keyframes to motion · planted feet',
    },
    {
      // render/providers.py GEMINI_MODEL = "gemini-3.1-flash-image" behind a provider adapter, render/chroma.py (the
      // green keyed out), render/cache.py; ADR 0140
      n: '06',
      name: 'Render',
      line: 'Draws each posed figure as a person, dressed as you describe.',
      tech: 'Gemini 3.1 Flash Image · chroma key · provider adapter',
    },
    {
      // site/src/compose/picture.ts (a pinhole camera, level, its horizon the picture's), masks.ts (near, middle and
      // far, each standing on its ground row); brief §0b, Compose
      n: '07',
      name: 'Compose',
      line: 'Sets figures into a photo, a render or a sketch, behind what stands nearer.',
      tech: 'Pinhole camera from the horizon · near, middle, far',
    },
    {
      // pyproject.toml (Python 3.12, FastAPI, Uvicorn), server.py; web/package.json and site/package.json (React,
      // TypeScript, three.js, Vite)
      n: '08',
      name: 'Run',
      line: 'One plan model behind every step, served to the browser.',
      tech: 'Python + FastAPI · React + TypeScript · three.js · Vite',
    },
  ] satisfies StackRow[],
}
