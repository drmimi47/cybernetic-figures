# Exterior conditions layer: state, critique and proposals

> **Status (2026-10-18, later the same day):** implemented as two layers, `outlook` (View out) and
> `arrival` (Entrance view), replacing `exterior.py`; see ADR 0013 for the design and measured
> results. Done: S1-S8, S10, S11. Open: S9 (window-place anchors), S12 (annotation evaluation). The
> text below describes the layer as it was before that change.

Date: 2026-10-18. Scope: `backend/src/kinematic_entourage/field/layers/exterior.py` as of this date,
measured on the 50 Swiss Dwellings fixtures and 7 synthetic IFC fixtures, furniture-free (as the
workbench serves them), at the workbench grid (2" = 0.0508 m), body radius 9 1/4".

This document is written to be cross-checked by another person or model. Every claim is tagged:
- **[code]**: read from the source (file:line given);
- **[measured]**: produced by the audit scripts in `runs/exterior_review/` (reproduce below);
- **[source]**: an external standard or paper; **verify** marks citations quoted from memory that
  should be checked against the primary source before they are relied on;
- **[proposal]** / **[hypothesis]**: my judgement, open to challenge.

---------------------------------------------------------------------------------------------------

## 1. Context: what the layer is for

The pipeline is Revit/IFC or Swiss Dwellings plan -> `PlanModel` -> per-layer suitability rasters
-> placement seeds -> editable 3D rigs -> plan/section entourage (CLAUDE.md, `docs/roadmap.md`).
Layer rules (CLAUDE.md, ADR 0003): each layer is a deterministic, separately inspectable
*measurement of plan geometry* returning float32 in [0, 1]; tunables live in `layers.yaml`; no
guessed furniture-use zones.

Exterior conditions replaced `entrance_view` in ADR 0003: "line of sight to the outside through
exterior doors *and* windows". Its stated rationale **[code, exterior.py LayerDef]**: waiting
figures orient toward arrivals (deck slide 14); people settle where they can see out (daylight,
outlook; prospect-refuge, Appleton 1975); "also the basis for later default facing directions".

Consumers today:
- **Workbench** single-layer view (all layers shown individually; no composite UI).
- **Populate** (ADR 0010): samples body centres with probability proportional to the displayed
  layer's raw values on `floor_mask(radius)`. Values are used as given, no exponent, so the
  layer's *contrast* directly sets how strongly seeds concentrate.
- **`waiting` profile** (`profiles.yaml`): weight 0.5 (of 0.9 total), gated by threshold. The
  only profile that uses it. Profiles feed `ke field` and the M4 evaluation, not the workbench.

## 2. What it computes today **[code]**

`compute(ctx, radius, activity, p)` (exterior.py:51-76):
1. **Apertures** (`apertures`, :31): doors and windows with `Opening.exterior == True`. If a plan
   flags none of a kind, *all* of that kind are used, with a warning.
2. **Sight mask** (:59): `see = see_through(tall_obstacle) | walkable | rasterized openings`.
   Walkable includes every door gap, so all interior doorways are transparent. Obstacles at least
   `tall_obstacle` = 1.5 m high (or of unknown height) block sight; low ones do not.
3. **Origins** (`origins`, :40): points every `sample_spacing` = 0.5 m along each opening's centre
   line (jamb to jamb); a 0.9 m door has 2 origins, a 1.5 m window 3.
4. **Visibility**: `march_rays` (base.py) casts `rays` = 720 rays from each origin at half-cell
   steps; a cell is visible from an origin if it lies within the hit distance of its angular bin.
5. **Value per origin**: `strength * visible * (1 - (1 - far_value) * ramp(r, near, far))`:
   1 up to `near` = 2 m, falling linearly to `far_value` = 0.5 at `far` = 8 m and beyond.
6. **Combination** (:72): `out = max` over all origins of all apertures (doors with
   `door_strength`, windows with `window_strength`, both 1.0).
7. **Blur** (:74): Gaussian, sigma = `blur` = 0.2 m, applied to the whole raster, *then*
   multiplied by `ctx.free`.

So, in words: **value = (strength of) the nearest exterior opening sample visible in a straight
line, discounted by at most 50% for distance, softened by 0.2 m.**

Parameters (`layers.yaml`): door_strength 1.0, window_strength 1.0, near 2.0 m, far 8.0 m,
far_value 0.5, sample_spacing 0.5 m, rays 720, tall_obstacle 1.5 m, blur 0.2 m. The layer does
not depend on body radius or activity (`uses_activity` is False), but the engine cache keys on
radius, so it is recomputed for each radius.

Inputs and what is lost before the layer sees them:
| Datum | IFC ingest | Swiss ingest | Used by the layer |
|---|---|---|---|
| Exterior flag | `Pset_*Common.IsExternal`; if missing, touches <= 1 space | ENTRANCE_DOOR and every WINDOW = exterior | yes, as the only aperture filter |
| Sill / head height | available in IFC, **not stored** in `Opening` (the synthetic specs define `sill` = 0.9, dropped at ingest) | not available | no |
| Glazing, frame, operability | not stored | not available | no |
| Compass orientation | IfcSite TrueNorth not read | not available | no |
| What lies outside (street, courtyard, neighbour 3 m away) | not modelled | not available | no |
| Door swing / state | swing optional, not used here | not encoded | no (all doorways open) |
| Outdoor spaces (balcony, loggia) | IfcSpace type if exported | BALCONY/LOGGIA -> `SpaceType.outdoor` | treated as ordinary floor |

## 3. Measured behaviour **[measured]**

Fixtures: 50 Swiss + 7 synthetic, furniture removed, 2" grid. "Floor" = `floor_mask(9 1/4")`.

| Quantity | Swiss (median, range) | Synthetic (median) |
|---|---|---|
| compute time | 0.13 s (0.02-0.50 s) | 0.03 s |
| sight origins per plan | 18.5 (4-38) | 6 |
| floor with value 0 | 0% (0-27%) | 0% |
| floor >= 0.5 | 96% (54-100%) | 99.9% |
| floor >= 0.9 | 64% (16-86%) | 62% |
| mean value on floor | 0.89 (0.50-0.96) | 0.89 |
| 10th / 90th percentile of non-zero values | 0.76 / 1.00 | 0.75 / 1.00 |
| sampling mass in the top-valued 25% of floor | **28%** (26-46%); uniform would be 25% | 28% |
| floor that gets > 0.05 *only* through the blur (no sight line) | 2.2% (0.01-10%) | 0.3% |
| largest value on a cell with no sight line | 0.68 (0.47-0.97) | 0.51 |

Per room, grouped by whether the room has its own exterior window or door (Swiss + synthetic):
| Space | own opening: mean (n) | no own opening: mean, floor > 0 (n) |
|---|---|---|
| bath | 0.90 (11) | **0.38, 90%** (64) |
| bedroom | 0.89 (109) | 0.21, 73% (14) |
| kitchen | 0.91 (26) | 0.55, 93% (24) |
| corridor | 0.86 (48) | 0.66, 94% (11) |
| living | 0.90 (28) | 0.61, 97% (5) |
| storage | n/a | 0.37, 91% (13) |
| outdoor (balcony/loggia) | **0.85** (37) | **0.22** (17) |

Robustness and correctness checks (10 Swiss plans for the costlier ones):
- **Ray count**: 720 vs 2880 rays: mean |difference| 0.001, max 0.04 (median), 0.10 (worst). Fine.
- **Grid**: 2" vs 0.1 m grid, Pearson r = 0.98-1.00. Fine.
- **Neighbour units' doors**: 5 of 50 Swiss plans flag 1-2 ENTRANCE_DOORs that touch no space
  (doors of other apartments on the stair hall; see ADR 0005). Removing them changes this layer by
  **up to 0.42-0.64**: they are used as sight origins and see into the plan through its entrance.
- **Missed entrance**: on `clinic_waiting.ifc`, 2 entrances are detected from geometry
  (`field/entrances.py`) but only 1 is flagged exterior, so the door term ignores the other.
- One Swiss plan (`swiss_f496c960f0`) has no windows: the layer is the entrance door term alone.
- No fixture spans several elevations, but `ingest/swiss.py:112` keeps WINDOW rows at *any*
  elevation, so a maisonette would get upper-storey windows on the lower plan (latent).

Figure: `runs/exterior_review/proto_00eb01f465.png`. Left panel = current layer: almost
uniformly white, dark only in a few wedges with no sight line.

## 4. Critical findings (most severe first)

**F1. The field is nearly flat, so it barely steers placement.** [measured] 96% of the floor is
>= 0.5, and the best quarter of the floor gets 28% of Populate's draws against 25% for a uniform
field. Causes [code]: `far_value` = 0.5 caps the contrast at 2:1; full value up to 2 m; `max`
over origins means one small opening anywhere in sight gives nearly full value; visibility is
binary. For proportional sampling (ADR 0010) a layer with a 2:1 range is close to uniform.
*This is the main reason the layer is not yet useful for seeds.*

**F2. Two different phenomena are merged into one number.** [code] The door term models
*arrivals / watching the entrance* (waiting, slide 14); the window term models *daylight and
outlook* (prospect, view out). They predict different places (a hall near the front door vs a
window bay) and imply different facing directions. Combined by `max`, neither can be read,
tested or weighted separately (the separate strengths only scale each term before the max). In
Swiss plans the "exterior door" is the apartment door onto the stair hall, so "exterior
conditions" really means "entrance" there.

**F3. Apertures come from source flags, not from the geometry the rest of the pipeline uses.**
[measured] Neighbour doors inject value of up to 0.64 in 5/50 plans; one synthetic entrance is
missed. Entrances are already detected robustly from geometry (`ctx.entrances`, ADR 0005: exactly
the expected entrances on all 57 fixtures). Circulation has the same known debt (ADR 0005).

**F4. Interior doorways are treated as permanently open and transparent.** [code + measured]
Rooms with no window of their own still read as "seeing out": windowless baths average 0.38 with
90% of their floor above 0, storage rooms 0.37, corridors 0.66. Whether a bath door stands open is
unknown, but a person in a windowless bath does not experience outlook or daylight through a door
across a corridor.

**F5. The blur leaks through walls.** [code + measured] The Gaussian is applied to the whole
raster before masking to the floor, so value crosses thin walls into rooms with no sight line:
median 2.2% (max 10%) of the floor, with values up to 0.68 (max 0.97). This breaks the "every
value is explainable" rule (ADR 0002) and creates false attractors at wall backs.

**F6. "Can see a point of the opening" is not "can see out".** [code] A cell that sees a window
at a grazing angle, or sees one 0.5 m sample of a 3 m glazed wall, scores the same as a cell
facing a picture window. Window width, number of windows and viewing angle do not matter (max,
not sum). The literature measures view out by the *angle* of exterior visible through glazing
(see S2), and daylight by sky visibility, which also grows with aperture size and falls off with
depth and obliquity.

**F7. Distance falloff constants are ungrounded.** [code] near = 2 m, far = 8 m and far_value =
0.5 have no recorded source. Daylight design heuristics tie usable depth to window *head height*
(see S7), which the model does not store. CLAUDE.md asks for weights and tunables to be changed
"with evidence ... and record why"; these were never evidenced.

**F8. Outdoor spaces are treated as interior floor.** [measured] A balcony without its own
"opening" reads 0.22; with one, 0.85. Standing on a balcony *is* being outside. Conversely,
windows onto a loggia count as full exterior view although the view is into a recess.

**F9. No orientation output, though the rationale promises one.** [code] The only output is a
scalar. Rigs will need a facing direction; this layer is the natural source ("look out of the
window", "watch the door"), and the information (where each visible opening is) is computed and
discarded.

**F10. Furniture and eye height are modelled inconsistently.** [code] `tall_obstacle` = 1.5 m
treats every obstacle of unknown height as tall; the workbench strips furniture, so in practice
it has no effect. Eye height (seated ~1.2 m vs standing ~1.6 m) together with sill height decides
whether a seated person sees out; neither is in the model.

**F11. Tests cover mechanics, not meaning.** [code] Three tests (`test_field.py:81-109`):
sees through a window, strength scales, fallback warning. There are no tests for no-leak-through
walls, no value in windowless rooms, entrance consistency, monotonicity with window size, or a
regression on Swiss plans.

**F12. Minor.** [code] Per-origin full-grid arrays (`YY`, `XX`, `arctan2` over the whole grid)
are fine at 4-38 origins but scale linearly. The radius-independent layer is cached per radius.

What is fine: deterministic; fast (0.13 s median); insensitive to ray count and grid; rays stop at
walls and tall obstacles; doors and windows have separate strengths; falls back with a warning
when flags are missing.

## 5. What every layer should hand to occupancy seeds **[proposal]**

Today Populate consumes one scalar raster per layer. For seeds and rigs to be "informed", each
layer should publish a small, typed bundle. The scalar stays mandatory and the rest is optional,
so the sampler does not change:

| Output | Type | Use in seeding | Exterior layer would provide |
|---|---|---|---|
| `value` | float32 raster [0, 1], documented meaning, *meaningful contrast* | sampling weight (exists) | view-out score (S2) |
| `facing` | per-cell unit vector + confidence [0, 1] | default rig heading; group facing | angle-weighted mean direction to visible glazing (S8) |
| `anchors` | points or segments with normal, capacity, kind | "stand at X" seeds, group formation | window places: in front of each window, facing out (S9) |
| `provenance` | per-cell id of the dominant feature | explanation; gaze target for rigs | id of the window / entrance that dominates |
| `classes` | small integer raster with legend | per-zone counts, reporting | EN 17037 view-out bands (none / min / medium / high) |

Contract rules: each bundle is deterministic and inspectable in the workbench; `facing` is
undefined (confidence 0) where the layer has no opinion; anchors are derived from geometry only.

## 6. Proposals

Ordered by value/effort. S1, S3, S4 and S5 are bug-level fixes; S2 and S8 are the redesign.

**S1. Split doors and windows into two measured terms (or two layers).** `outlook` (windows: view
out, daylight proxy) and `arrival` (detected entrances: who comes in). Each gets its own value,
facing and provenance. "Exterior conditions" can stay as the workbench group name. This removes
F2 and makes each term testable and weighable on its own.

**S2. Replace "nearest visible sample, distance-discounted" with the horizontal sight angle
through exterior glazing.** For each cell, sum over visible window segments the angle they
subtend: `sum(visible * ds * sin(phi) / r)`, where phi is the angle between line of sight and
the window plane. Map it to [0, 1] with the view-out bands of EN 17037:2018 [source, **verify**:
horizontal sight angle >= 14 deg minimum, >= 28 deg medium, >= 54 deg high, from a reference
position]. Default mapping `ramp(angle, 14 deg, 54 deg)`. This grows with window width and count,
falls with distance and obliquity, and has no near/far/far_value constants.
Prototype (`runs/exterior_review/ext_proto.py`, 10 Swiss plans) **[measured]**:
| | current | sight-angle prototype |
|---|---|---|
| mass in top-valued 25% of floor | 28% | **55%** (39-95%) |
| mean value in rooms with no window of their own | 0.64 | 0.14 |
| ... with interior doorways blocking sight (S3) | n/a | **0.03** |
| floor >= 14 / 28 / 54 deg | n/a | 90% / 70% / 25% |
| Pearson r with current layer | 1 | 0.56 (0.20-0.81) |
| compute time | 0.13 s | 0.75 s (0.10-2.1 s), unoptimised |
Visible artefacts: fan-shaped streaks from discrete sample points and ray bins; they need finer
segments near the window, or exact visibility polygons (S10).
Caveats: EN 17037's view-out criterion also includes outside distance and view layers (sky,
landscape, ground). Those need sill/head heights and site context we do not have, so the angle
alone is a partial proxy. Whether the angle should be summed over several windows in EN 17037
is to be **verified**.

**S3. Interior doorways block or attenuate view by default.** Door state is unknown, so add a
documented `interior_door_transmission` in [0, 1], default 0 for outlook. For arrival, sight of
the entrance through an open hall door matters, so maybe 1 there. Measured effect in S2.

**S4. No blur across walls.** Either drop the blur (S2 is smooth enough except for streaks), or
blur inside the visible region only (normalised convolution: `blur(v*m)/blur(m)` on the floor).
Add the invariant test "0 where no sight line to any aperture".

**S5. Use `ctx.entrances` for the arrival term.** Same source as circulation reachability; fixes
the neighbour-door leak and the missed clinic entrance. Keep `Opening.exterior` only for windows,
where Swiss has no better signal.

**S6. Outdoor spaces.** Decide explicitly. Option A: floor in an outdoor space is fully "outside"
(value 1, facing outward from the facade); this needs `SpaceType.outdoor`, i.e. room *type*
metadata, which the author wants to avoid elsewhere (clearance must not depend on room type).
Option B: detect geometrically (a space whose boundary is mostly not wall, or that lies outside
the envelope hull of rooms with exterior windows). Open question; record it in an ADR.

**S7. Carry window heights through ingestion.** Add `sill_height` and `head_height` (optional) to
`Opening`; read them from IFC (`IfcWindow.OverallHeight` plus placement) and from synthetic specs;
record their absence for Swiss in `SourceInfo.notes`. Then:
(a) seated vs standing view out: the window is visible above the sill from eye height at the
    cell, so a 1.2 m sill hides the view from a seated person close to it;
(b) daylit depth rule of thumb: usable daylight to about 2-2.5 x head height from the facade
    [source, **verify**: BRE/CIBSE no-sky-line and "2.5H" heuristics];
(c) update `docs/revit-export-checklist.md`.

**S8. Publish a facing field.** Angle-weighted mean of unit vectors from the cell to the visible
glazing segments (computed in the same loop as S2; prototype panel 4 in the figure). Confidence =
|mean vector| x value. For arrival: the unit vector to the nearest visible entrance, with
confidence falling with distance. Rigs take facing from the layer that placed them; an
orientation field also lets the threshold or circulation layers veto "facing a wall".

**S9. Window-place anchors.** For each exterior window, an anchor segment about 0.5-1.0 m inside
the glazing, with inward normal, capacity = width / body diameter, kind = `window`. The 0.5-1.0 m
offset is a hypothesis to calibrate against annotations. Alexander's *A Pattern Language*
pattern 180 "Window Place" is the design reference [source, **verify** number]. Seeds can then
place "at the window" figures deliberately instead of by chance.

**S10. Performance and accuracy.** Compute per opening only in its front half-plane and within a
cut-off radius; vectorise the bin lookup; or compute exact visibility polygons from segment
endpoints (vector isovists, e.g. `visilibity` or a shapely-based sweep) and rasterise them,
which removes the streaks. Make the cache key independent of radius. Target < 0.3 s at 2".

**S11. Tests to add.** No leak through walls (S4). Windowless closed room = 0 for outlook (S3).
More or wider windows never reduce the value (S2 monotonicity). Arrival origins = `ctx.entrances`
(S5). Value is invariant to a rigid rotation of the plan (within raster tolerance). Facing
vectors point to visible glazing. A Swiss regression snapshot of summary statistics.

**S12. Evaluate before tuning.** M4 annotation: ask annotators for "where would you draw someone
waiting / looking out". Test whether S2's value predicts annotated positions better than the
current layer and than clearance-only (AUC-Judd, NSS; roadmap M4). Hypotheses: H1 outlook raises
stationary placement density near windows; H2 arrival raises waiting density in sight of the
entrance; H3 facing from S8 matches annotated headings better than a random or room-centroid
heading.

## 7. Questions for cross-research

1. EN 17037:2018 view out: exact definitions of horizontal sight angle, reference positions
   and treatment of several windows; is it suitable as a per-cell field? Alternatives: LEED v4
   "Quality Views" (line of sight to vision glazing), WELL v2 view/daylight features [verify].
2. Best cheap 2D proxy for daylight availability without 3D or weather (sky component vs
   subtended angle vs depth-from-facade with head height); how well do these rank cells compared with
   climate-based daylight modelling (sDA)?
3. Empirical evidence that people choose standing or waiting positions near windows or facing
   entrances in dwellings and waiting rooms (prospect-refuge: Appleton 1975; Dosen &
   Ostwald's review of prospect-refuge evidence [verify]; Gehl's edge effect; space syntax
   visibility graph analysis, Turner et al. 2001 [verify]).
4. Should "outside" for a dwelling include the stair hall (Swiss entrance doors), or should
   arrival be a separate notion from exterior?
5. Is there a robust geometric test for outdoor spaces (balconies, loggias, terraces) from plan
   polygons alone?
6. How should interior door state be modelled for sight (always open, always closed,
   probabilistic transmission), and is there literature on door-open rates in dwellings?
7. What facing-direction conventions do crowd and entourage tools use (e.g. look-at targets),
   and how do they combine several attractors (window vs entrance vs conversation partner)?

## 8. Reproduce

```
python -m uv run python runs/exterior_review/ext_audit.py runs/exterior_review/ext_audit.json   # section 3 tables
python -m uv run python runs/exterior_review/ext_proto.py runs/exterior_review/proto > runs/exterior_review/proto.json  # S2 prototype
python -m uv run python runs/exterior_review/ext_fig.py runs/exterior_review/proto_00eb01f465.npz out.png
```
Run from the repo root. `runs/` is generated and not committed (CLAUDE.md); copy the scripts
elsewhere before sharing the repo if they should be kept.
