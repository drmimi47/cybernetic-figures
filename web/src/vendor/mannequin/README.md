# mannequin.js (vendored)

The articulated figure of [mannequin.js](https://github.com/boytchev/mannequin.js) by Pavel Boytchev,
version 5.2.3 (commit `cfeebed`, 2025-10-05), licensed under the GNU General Public License v3.0
(`LICENSE`). Used by the workbench's participant mannequin (ADR 0054).

Copied: `globals.js`, `bodies/Mannequin.js`, `bodies/Child.js`, `organs/`, `shapes/`.
Not copied: `mannequin.js` (the package entry), `scene.js` (it creates a full-page renderer, favicon and
viewport tag on import), `importmap.js`, `font.js`, `editor/` (the posture editor, ported to TypeScript in
`web/src/mannequin/poser.ts`), `bodies/Male.js`, `bodies/Female.js`.

Changes (2026-10-20), each marked at the top of the file:
- `bodies/Mannequin.js`: a new figure no longer adds itself to `scene.js`'s scene.
- `organs/Joint.js`: `label()` and the font it needs are removed.
- Added `index.js` (the entry the workbench imports) and `index.d.ts` (its types).

Not formatted or linted with the workbench (`.prettierignore`, `.oxlintrc.json`), so it stays diffable
against upstream.
