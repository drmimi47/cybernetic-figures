# Research notes (2026-10-17)

Verified from primary pages unless marked *unverified*. Licences matter: use is academic.

## Precedents
- **Gendo cutouts** (https://gendo.ai/blog/free-cutout-people-png-architectural-renders):
  3D mannequin + prompt -> PNG with alpha; the library is free for commercial architectural use.
  The model and method are undisclosed (pose-conditioned diffusion is *unverified inference*).
  No spatial placement, no plan-view figures, no editable vectors: the gap this thesis targets.
- **Floorplan AI, iiterate** (https://www.iiterate.de/projects/floorplan-ai/): raster/PDF ->
  room polygons via ViT segmentation + line/corner extraction; claims 100k+ samples, < 4 s
  (*unverified*, closed source). With Revit we get room polygons directly from IFC.
- Deck links: Walk Your Plans LA (full-scale projected plans), Sam Lavigne *Training Poses*
  (COCO pose-dataset critique), Chaos Anima (3D people catalogue; page gave no details).
- **GenZI** (CVPR 2024, arXiv 2311.17737): zero-shot 3D human-scene interaction via VLM +
  SMPL-X fitting. **POSA** (CVPR 2021): learned body-scene contact affordances. Both use
  SMPL-X (non-commercial licence) -> Phase D only.
- Space syntax / VGA (Turner et al. 2001; depthmapX): visibility measures relate to movement
  and co-presence; indoor occupancy correlation is debated and resolution-sensitive
  (EPB 2019, doi:10.1177/2399808319897624). An isovist-area layer was tried and removed (ADR 0003).
- ADA 2010 §304 turning space 5'-0" diameter; §305 clear floor space 2'-6" x 4'-0"
  (https://www.access-board.gov/ada/guides/chapter-3-clear-floor-or-ground-space-and-turning-space).

## Tools and data
| Resource | Licence | Use |
|---|---|---|
| Autodesk/revit-ifc exporter | LGPLv2 | Revit -> IFC |
| IfcOpenShell 0.9 | LGPL-3.0 | IFC parse + synthetic authoring |
| web-ifc (That Open) | MPL-2.0 | browser IFC (later) |
| Swiss Dwellings v3.0.0 (zenodo 7788422) | CC BY 4.0 | 50-plan real subset |
| MSD (4TU) | see record | fixtures stripped; not used |
| CubiCasa5K | CC BY-NC (*unverified here*) | raster path, Phase E |
| Shapely, NumPy, SciPy, scikit-fmm | BSD | geometry + fields |
| recast-navigation-js | MIT | browser navmesh (optional) |
| three-edge-projection | MIT | plan/section linework from rigs (spike in B) |
| mannequin.js 5.2.3 | GPL-3.0 | participant figures, vendored in web/src/vendor/mannequin (ADR 0054) |
| MPFB2 / MakeHuman assets | CC0 (code GPL/AGPL) | parametric bodies |
| Quaternius Universal Animation Library | CC0 | animation clips |
| Mixamo | royalty-free, no raw redistribution, no ML training | academic use only, keep out of git |
| SMPL-X | non-commercial research | Phase D only |
| BiRefNet | MIT (code) | matting for stylised cutouts |
| RMBG-2.0 | CC BY-NC 4.0 | avoid |
| xinsir OpenPose ControlNet (SDXL) | Apache-2.0 per mirror (*unverified on HF card*) | Phase D |
| FLUX.1-dev | non-commercial | academic experiments only |
| Ready Player Me | public API shut down 2026-01-31 (secondary sources) | do not use |

## Autodesk Viewer patterns to borrow (functionally)
Bottom tool strip (orbit/pan/fit/measure/section), filterable model browser, properties
panel for the selection, layer manager, settings.
