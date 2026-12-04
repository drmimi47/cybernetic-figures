# The mannequin's body: research and plan (v2 site)

Asked 2026-12-03: make the site's mannequins far more like real human bodies, with human proportions, gender-neutral
but with true necks, limbs, shoulders and feet, and no "geometric blobs and blocks"; keep the porcelain; and make it
reversible. Earlier feedback (2026-12-02) on the current figure: the neck is too long, the shoulders oddly round, the
feet flat. This note is the research, the method chosen and the plan, with numbered decisions. Section 9 records what
was built and measured. Section 11 records the lay figure, which replaced that body the same day and is the site's
mannequin now.

## 1. What is wrong with the current figure (the classic body)

The classic body (`site/src/three/sculpt.ts`) is twelve separate surfaces of revolution, one per bone (pelvis, chest,
neck, head, upper arm, forearm, hand, thigh, shin, foot, plus the visor and its glow), each instanced on its joint
(`crowd.ts`). Its sizes are mostly right; its form is not:

- **The neck reads long** although the joints put the chin at 0.872 of stature, close to the 0.867 a 7.5-head figure
  has. The chest is a revolved dome closing at 0.81 H, so nothing rises from the shoulders into the neck: a real
  trapezius climbs from the acromion (0.82 H) to the side of the neck at about cervicale height (0.85 H), and it hides
  all but 4-6 cm of the neck seen from the front. The classic figure shows about 9 cm of bare cylinder.
- **The shoulders are round** because the chest's top is a lathe profile (equal in every direction) and the upper arm
  is a separate capsule whose round end meets it: no clavicle, no acromion edge, no deltoid wrapping the joint.
- **The feet are flat**: a revolved profile with its underside cut flat, no heel, arch, ball or toes.
- **The seams show at every joint** (shoulder, elbow, hip, knee, neck), because each part is rigid and its round ends
  overlap its neighbours'. Bent, the parts slide through each other. This is the "put together from blobs" look, and
  better shapes alone cannot remove it.
- The head is an egg with a dark visor; the hands are mittens 0.146 m long, short of the 0.108 H (0.18 m) a hand is.

## 2. Proportions: gender-neutral but anatomically right

### Sources

- **ANSUR II**: Gordon, C.C. et al. (2014/2015) *2012 Anthropometric Survey of U.S. Army Personnel: Methods and
  Summary Statistics*, NATICK/TR-15/007 ([DTIC ADA611869](https://apps.dtic.mil/sti/pdfs/ADA611869.pdf)); public data
  files at [ph.health.mil](https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx), see
  also [Penn State's OPEN Design Lab](https://www.openlab.psu.edu/ansur2/). 4,082 men and 1,986 women, in mm. The
  breadths below (bideltoid, biacromial, hip) are as tabled by NC State's Ergonomics Center from Gordon et al.; the
  other ANSUR figures marked ≈ are from memory of the report's tables and should be checked against the public CSVs
  before they are quoted anywhere (the files were not downloaded for this note).
- **Segment lengths as shares of stature**: Drillis, R. & Contini, R. (1966) *Body Segment Parameters*, NYU
  Technical Report 1166.03, as drawn in Winter, D.A. (2009) *Biomechanics and Motor Control of Human Movement*, 4th
  ed., Wiley, fig. 4.1. The rig (`rig.ts`) already uses these: upper arm 0.186 H, forearm 0.146 H, thigh 0.245 H,
  shoulder 0.818 H, hip 0.530 H, knee 0.285 H; the same figure gives hand 0.108 H, foot 0.152 H by 0.055 H, ankle
  0.039 H, shoulder width 0.259 H, hip width 0.191 H.
- **NASA-STD-3000** *Man-Systems Integration Standards*, vol. I §3 (Anthropometry and Biomechanics), which
  tabulates 1988 ANSUR projected to 2000 for US men and women (the MSIS site was unreachable from here; its
  definitions follow ANSUR 1988, [NASA NTRS](https://ntrs.nasa.gov/api/citations/20240002694/downloads/BEAM%20Anthro%20Measurement%20Procedures.pdf)).
- **Tilley, A.R. & Henry Dreyfuss Associates** (2002) *The Measure of Man and Woman*, rev. ed., Wiley: the
  designer's charts of the 1/2/50/98th percentile man, woman and child, and the drawn figures of standing and seated
  postures.
- **Neufert**, *Architects' Data* (5th English ed., 2019), "Man": the body as an architect draws it, the
  head-units canon and the space a body takes.
- **Children**: Snyder, R.G. et al. (1977) *Anthropometry of Infants, Children, and Youths to Age 18 for Product
  Safety Design*, UM-HSRI-77-17 (CPSC); CDC growth charts for stature (v1's types already take their statures from
  CDC/NHANES). Head units by age from drawing manuals: about 4 at birth, "6¼ heads at 8"
  ([Drafting manual, NAVEDTRA](https://draftingmanuals.tpub.com/14262/css/Measuring-The-Child-Figure-With-The-Head-149.htm)),
  about 7 at 12, 7.5 to 8 for an adult.
- **The elderly**: Zappalá, M. et al. (2021) "The relationship between thoracic kyphosis and age, and normative
  values across age groups: a systematic review of healthy adults", *J Orthop Surg Res* 16:447
  ([PMC8268398](https://pmc.ncbi.nlm.nih.gov/articles/PMC8268398/)): kyphosis rises with age (Spearman 0.52 over 34
  studies, n = 7,633), 20-40° counts as normal, and 20-40% of people over 60 and 55% over 70 exceed 40°. Koelé, M.C.
  et al. (2020) "The Clinical Relevance of Hyperkyphosis: A Narrative Review", *Front Endocrinol*
  ([PMC6993454](https://pmc.ncbi.nlm.nih.gov/articles/PMC6993454/)): mean 35-38° in adults over 65, rising from 47° to
  52° with age in a cohort of women over 65. Stature is lost at about 1 cm a decade after 40, faster after 70 (Sorkin,
  Muller & Andres 1999, *Am J Epidemiol* 150:969).

### The neutral adult

A gender-neutral figure takes the mean of the male and female means: it then lands between the two on every ratio
that differs by sex, and on none of the cues that read as one sex (no breasts, no bulge, no bust-to-waist or
shoulder-to-hip extremes).

| Measure | Neutral adult | Share of H | Source |
|---|---|---|---|
| Stature H | 1.676 m (v1's adult, 66 in) | 1 | CDC/NHANES via v1 (ADR 0035) |
| Head height (vertex to chin) | 0.224 m | 0.133 (7.5 heads) | drawing canon; rig `body.head` |
| Chin height | 1.453 m | 0.867 | from the above |
| Cervicale (C7) height | ≈1.43 m | ≈0.854 | ANSUR II ≈ (M ≈1.50, F ≈1.39 m) |
| Shoulder (acromion) height | 1.371 m | 0.818 | Drillis & Contini; ANSUR II ≈0.82 |
| Hip joint height | 0.888 m | 0.530 | Drillis & Contini |
| Knee joint height | 0.478 m | 0.285 | Drillis & Contini |
| Ankle joint height | 0.065-0.075 m | 0.039-0.045 | Drillis & Contini 0.039; rig 0.045 |
| Bideltoid breadth | 0.480 m | 0.286 | ANSUR II: M 509, F 450 mm; = v1's 19 in (0.483 m) |
| Biacromial breadth | 0.390 m | 0.233 | ANSUR II: M 415, F 365 mm |
| Hip breadth | 0.349 m | 0.208 | ANSUR II: M 344, F 353 mm |
| Shoulder (bideltoid) : hip | 1.37 | | M 1.48, F 1.27 |
| Waist breadth / depth | ≈0.30 / ≈0.22 m | | ANSUR II ≈ |
| Chest depth (ribcage, no bust) | ≈0.23 m | | ANSUR II ≈ (M ≈0.26 incl. muscle) |
| Neck breadth / depth | ≈0.115 / ≈0.105 m (circ. ≈0.355) | | ANSUR II neck circ. ≈ M 0.39, F 0.32 m |
| Head breadth / length | ≈0.151 / ≈0.194 m | | ANSUR II ≈ M 155/199, F 147/189 mm |
| Upper arm / forearm | 0.312 / 0.245 m | 0.186 / 0.146 | Drillis & Contini (the rig's) |
| Hand length / breadth | 0.181 / ≈0.084 m | 0.108 / 0.05 | Drillis & Contini; ANSUR II ≈ M 89, F 78 mm |
| Thigh / shank | 0.411 / 0.405 m | 0.245 / 0.242 | the rig's (D&C 0.245 / 0.246) |
| Foot length / breadth | 0.255 / 0.095 m | 0.152 / 0.057 | D&C; ANSUR II ≈ M 271/101, F 246/92 mm |

### The other types (v1's, `body.ts`; statures from CDC via v1)

| Type | Stature | Head units | Hip joint | Body width | Shape notes, with source |
|---|---|---|---|---|---|
| Child (about 8 years) | 1.27 m | 6.4 (head 0.198 m) | 0.49 H | 12 in (0.305 m) | Legs a smaller share of stature (Snyder 1977); hip breadth ≈0.17 H; little waist, a rounder belly, no muscle relief; limbs thinner than a scaled adult's (girth 0.86) |
| Teenager (about 14-15) | 1.63 m | 7.2 | 0.525 H | 16 in (0.406 m) | Near-adult proportions, slimmer (girth 0.9); shoulders 0.25 H |
| Adult | 1.68 m | 7.5 | 0.53 H | 19 in (0.483 m) | the table above |
| Elderly (75+) | 1.63 m | 7.4 | 0.525 H | 18 in (0.457 m) | 5 cm of stature lost (Sorkin 1999); thoracic kyphosis 45-55° against 25-30° young (Zappalá 2021, Koelé 2020), so a rounded upper back and the head carried forward; a little less muscle at the calves and glutes |
| Wheelchair user | 1.68 m (standing) | 7.5 | 0.53 H | the chair's 30 in | the adult's body, seated |

### What makes a body read as human without reading as a sex

From life-drawing and anatomy for artists (Bammes, *Die Gestalt des Menschen*; Loomis, *Figure Drawing for All It's
Worth*; Richer, *Artistic Anatomy*) and the neutral game rigs below:

1. The **trapezius slope** from the neck's side down to the acromion, and the **clavicles** as a shallow ridge from
   the sternal notch to the shoulder: these, not the neck's length, set how long a neck looks.
2. The **deltoid cap** wrapping the shoulder joint, so the arm grows out of the shoulder rather than being plugged
   into it.
3. The **ribcage tapering to the waist** and the pelvis below it, the waist at about 0.6 H, the back's S-curve:
   thoracic kyphosis, lumbar lordosis, the **shoulder blades**.
4. The **glutes**, two masses with a cleft, and the gluteal fold where the thigh begins.
5. The **thigh tapering into the knee**, the kneecap in front, the hamstring tendons behind; the **calf** high on the
   back of the shin; the **narrow ankle** with its malleoli.
6. The **foot** with a heel behind the ankle, a raised arch on the inside, the ball, and toes; the sole not flat.
7. The **forearm** wide at the elbow (its muscle masses), flat and narrow at the wrist; the **hand** a palm and a
   finger mass with a thumb, 0.108 H long.
8. A **skull** with a jaw and no face: cranium wider at the back, a brow, the jaw's angle and chin, the neck meeting the
   skull behind the jaw.

Neutral means: the chest a plate with no bust; the hips between the sexes' (shoulder:hip 1.37); the jaw neither square
nor narrow; muscle relief moderate.

## 3. Ways to build it, compared

| | (a) Better sculpted segments | (b) One continuous skinned body | (c) A CC0 base mesh (MakeHuman) |
|---|---|---|---|
| What | Today's architecture: a rigid part per bone, better profiles and overlaps | A body modelled as a smooth union of anatomical shapes (a signed distance field), polygonised once when first needed, weighted to the rig's 17 joints, deformed on the GPU | MakeHuman's "hm08" base mesh (CC0, [license](https://static.makehumancommunity.org/about/license.html); [MPFB docs](https://static.makehumancommunity.org/mpfb/docs/assets/basemesh_and_helpers.html)) set to the neutral mid-point, reduced, rigged to our joints |
| Look | Better, but the joints stay seams: the "blocks" remain | Continuous skin: shoulders, hips, neck and elbows flow; anatomical landmarks where we put them | The most realistic; reads as a specific human, needs care to stay neutral and porcelain |
| Joints bent | Parts slide through each other | Linear blend skinning: smooth; some volume loss at deep bends (knees and elbows past 120°), handled by the weights' spread | Same as (b) |
| Crowd cost | 12 instanced draw calls (+12 shadow) per crowd | 1-2 instanced draw calls per crowd; each vertex reads 4 bone matrices from a texture (GPU Gems 3 ch. 2, [Dudash 2007](https://developer.nvidia.com/gpugems/GPUGems3/gpugems3_ch02.html); the three.js forum's [instanced skinned meshes](https://discourse.threejs.org/t/animated-instanced-skinned-meshes-gltf/41958)) | As (b), plus an asset to load |
| Triangles | Today's | Set by the grid: kept at or below today's per detail level | 13k quads at full; needs a decimated set per level |
| Skeleton overlay | Unchanged | Unchanged: same rig and keypoints; the flesh is built around the rig's bones | Needs fitting to our joints |
| Effort and risk | Low | Medium: a polygoniser, weights and a skinning shader, all ours, no assets | A download and a licence check (CC0 for the mesh, but asset packs vary), a fitting step; propose only |
| Reversible | Yes | Yes: a separate module behind a switch | Yes |

**Chosen: (b)**, behind a switch. It is the only way to lose the seams, which are the core of "put together from
blobs"; it needs no assets and no downloads; it keeps the rig, the poses, the keypoints and every contact the scenes
were solved for; and it costs fewer draw calls than today. (c) stays a proposal: if the user wants a body that reads
as a person rather than as a mannequin, MakeHuman's CC0 base mesh is the route, after a yes to download it.

How (b) works:

- **Shape**: about sixty anatomical primitives (ellipsoids and round cones, Inigo Quilez's distance functions,
  [iquilezles.org/articles/distfunctions](https://iquilezles.org/articles/distfunctions/)), each placed in its joint's
  frame, combined by smooth minimum ([iquilezles.org/articles/smin](https://iquilezles.org/articles/smin/)) within
  groups (trunk, neck, head, each arm, each leg) and by a plain minimum between the legs and between the arms, so the
  legs never web together.
- **Mesh**: the field polygonised once per detail level by surface nets (Gibson 1998, "Constrained Elastic Surface
  Nets"; [0fps.net, Smooth Voxel Terrain](https://0fps.net/2012/07/12/smooth-voxel-terrain-part-2/)), evaluated only
  near the surface (a coarse pass first), each vertex then pulled onto the surface (a Newton step) and given the
  field's gradient as its normal, so the porcelain shades smooth whatever the triangles. Built in the bind pose: the
  canonical 1.70 m adult with arms out 42° and legs apart 5°, so no limb touches the trunk.
- **Weights**: each vertex belongs to its group by distance (a soft-max over the groups' fields, the arms and legs
  never mixed); within a group, its joints blend along the bone's axis over set widths (elbow and knee narrow, shoulder,
  hip and waist wide). Up to four joints a vertex.
- **Deformation**: each figure's 17 joint matrices, times its own part scales (girth, torso width, head size, as the
  classic body's `rig.scale`) and the bind pose's inverse, written into one float texture per crowd; one instanced
  mesh draws every figure, its vertex shader reading its four bones by `gl_InstanceID`. The same patch serves the
  porcelain, the shadow pass and any flat look.

## 4. Look references (reference only, nothing copied)

- **Artist and fashion mannequins**: the wooden artist's lay figure (what the classic body resembles: ball joints,
  ovoid segments), and the abstract-headed display mannequin (Bonaveri, Hindsgaul, Almax): a continuous body,
  smooth, a head with a skull and a jaw and no features, the facing told by the head's shape and the body's.
- **Neutral game rigs**: Mixamo's X Bot (a continuous skinned body, panel lines) against its Y Bot (jointed segments);
  Unreal's mannequins (UE4's, and UE5's Manny and Quinn, sculpted on one skeleton, read neutral in silhouette);
  Cascadeur's default character. All read as bodies because they are one skin over a skeleton, with clavicles,
  deltoids, a ribcage and a pelvis, and feet with heels and toes. None is used: Mixamo files are never committed here.
- **Architectural entourage that reads in plan and section**: Neufert's figures and Tilley/Dreyfuss's charts (an
  outline true to the body's measures), the white figures of model photography, and cut-out people (Skalgubbar). In
  section a body reads by its profile: the S of the back, the head forward of the shoulders, the foot's heel; in plan
  by an oval of shoulders wider than deep, the head on it, and the feet. Facing in plan comes from the feet, the head's
  shape and, where it matters, a drawn line of sight.

## 5. The plan

1. `three/bodyStyle.ts`: the one switch, `BODY`; `?body=human` or `?body=classic` overrides it for the page's
   session.
2. `three/sdf.ts` (the field and the polygoniser), `three/anatomy.ts` (the human body: primitives, weights, the
   head's facing cue and glow band), `three/skin.ts` (the bone texture and the shader patch).
3. `Crowd` builds either body (`{ body }` option, defaulting to the switch); the classic path stays as it is.
4. The Pose window (`pose/scene.ts`) builds one skinned figure for the human body, its tint carried by the weights.
5. Tests: both bodies build at every detail level; the human body's triangles stay at or under the classic's; the
   weights sum to one; the keypoints sit inside the body in the shared poses; the soles stand on the floor and the
   seated rest on their seats.
6. Compare side by side (`/lab?pair`), iterate, measure, then report.

## 6. The facing cue

The figures are perceptants: their facing must read in plan. The classic figure carries it in a dark visor band;
COCO's face points were rejected for reading as a face. Options for the human body (decision 4):

1. **The head's own shape** (recommended, built): a skull longer front to back (0.196 m) and fuller behind, a face
   plane flush with the forehead running down into the jaw's angle and the chin, forward of the neck; no eyes, nose or
   mouth. (Pass 2, §9: the face is now one smooth, slightly convex egg from brow to chin, with no plane or recess.) In profile it reads at once; in plan the head is an egg over shoulders whose front (the clavicles and chest)
   differs from their back (the shoulder blades), and the feet point the same way. The glow (when a figure perceives)
   stays, as a thin lit band across the brow. Tried and dropped: a separate brow ridge and a soft nose ridge, which at
   close range read as a mask and a beak.
2. A matte eye-line a shade darker than the porcelain, no gloss: reads as a mannequin's brow line. The band is built
   (`anatomy.ts` `browBand`, `FACING_VISOR`) and can be drawn as a visor in one line if plan views need more.
3. Keep the classic dark visor.
4. For plan views only: a short tick on the floor at the feet, in the drawing's ink, as plans mark a door's swing.
   Not built; it belongs to the drawing, not the body.

## 7. Numbered decisions (recommendation first)

1. **Method**: (b) a continuous skinned body built from an anatomical distance field, behind a switch. Alternatives:
   (a) better segments; (c) MakeHuman's CC0 base mesh (needs a yes to download).
2. **Rig**: keep every joint and bone length as it is, and change only the flesh, so no pose, contact, keypoint or
   exported view changes. (A shorter neck is made by the trapezius and the jaw, not by moving joints.)
3. **Bind pose**: arms out 42°, elbows bent 8°, legs apart 5°: no webbing, good elbows and armpits in the common poses.
4. **Facing cue**: the head's shape, the glow as a lit brow line when perceiving (option 1 above). If the clinic's
   plan views need a stronger cue, option 2 (the matte band) is one constant away; option 4 belongs to the drawing.
5. **Types**: one canonical body scaled per type by the rig (as today), plus the elderly's stoop from the poses already
   in use (the cane pose and the elderly walk bend the spine and neck); a per-type sculpt (a child's rounder belly, the
   elderly's rounder upper back) only if the scaled body reads wrong. *Pass 2: it did (the child and the elderly had
   the adult's torso), so the child and the elderly now have their own builds, as morph offsets of the one mesh (§9).*
6. **Detail levels**: three grids (close-up, crowd, far), each at or under the classic triangle count; the far level
   built from a slightly swollen field so thin parts survive, then pulled back onto the true surface.
7. **Default**: `human`, since 2026-12-03, once the loft was finished and every drawing, window and section checked with
   it; `BODY = 'classic'` in `three/bodyStyle.ts` puts the old body back everywhere, and `?body=classic` shows it on one
   page to compare.
8. **The loft's flat looks** (`opening/house.ts`): its cutouts copy each body mesh with a flat material; for the
   human body that material is skinned by the same joints (`Crowd.skin(material)`, a no-op for the classic parts), the
   edge pushed out along the normals before the skin bends it. The silhouettes stay registered: the human body's
   lowest and highest points match the classic body's within 1 cm in every pose the loft uses (tested).
9. **Seated and lying contact**: the buttock is weighted 60% to the pelvis, so seated it rests where the classic
   pelvis does (both 3 cm into the seat's top, as `poses.ts` sets the hips) instead of 5 cm through it; lying, the
   back of the head rests up to 2 cm lower than the classic head, a real head's depth. Recommendation: keep; if a
   drawing shows it, lift `lie` by 2 cm in `poses.ts` for both bodies.
10. **Proportions to revisit later** (the user's note that the proportions will be reworked): every size is one
   number in `anatomy.ts` `shapes()`, in the canonical adult's metres, so a revision is an edit and a look in
   `/lab?pair`; the rig's joints, and so every pose and contact, do not move.
11. **The perceiving glow without a visor**: the classic glow lights a dark visor; the human body's lies on white
   porcelain, where added light barely shows (white on white, and the page is grey). It reads in the lineup as a light
   band across the glazed head while the look comes on (its blending now leaves the canvas's alpha alone, `crowd.ts`
   `alphaKeepingGlow`: added as before, it turned the see-through head's band dark), and hardly on an opaque head; the
   Perceive window's "!", the field of view and the x-ray carry perceiving everywhere it matters. Recommendation: keep.
   If a lit head must read on its own, draw the band in the accent over the porcelain (a grey band on the page) only
   while perceiving.

## 8. Results

**Built** (`site/src/three/`): `bodyStyle.ts` (the switch), `sdf.ts` (shapes, smooth unions, surface nets with Newton
projection), `anatomy.ts` (the body: about 100 anatomical shapes in the joints' frames, the weights, the brow band,
the worker's packing), `anatomyWorker.ts` (builds the three detail levels off the page's frames), `skin.ts` (the
joints' texture, the shader patch for any material, the shadows, the Pose window's single figure with its per-joint
tint). Changed: `crowd.ts` (either body; `Crowd.skin`; the human glow's blending; the worker asked for as the module
loads), `pose/scene.ts` (the Pose window's figure), `opening/house.ts` (the loft's flat copies skinned),
`pages/Lab.tsx` (`/lab?pair`). Tests: `site/tests/anatomy.test.ts`.

**Triangles a figure** (the glow, drawn only while perceiving, aside):

| detail | classic | human | human build |
|---|---|---|---|
| 1 (close-ups) | 82,736 | 65,104 | 0.63 s (worker) |
| 0.42 (crowds) | 15,048 | 12,214 | 0.15 s |
| 0.14 (park, far) | 5,440 | 4,488 | 0.07 s |

**Draw calls**: one for all the bodies of a crowd (plus the glow and the props), against one per part (12) for the
classic body; with shadows, the lab's bench scene drew in 14 calls against 33.

**Frame time**, `/lab`, 2560 x 1346 canvas, shadows on, figures walking and standing, each frame waited out on the
GPU, two runs each (ms a frame):

| scene | classic | human |
|---|---|---|
| 500 figures at 0.42 | 49.1, 44.7 | 42.3, 40.1 |
| 500 figures at 0.14 | 39.3, 37.3 | 34.7, 35.0 |
| 60 figures at 1 | 24.9, 22.0 | 24.8, 19.0 |

Posing (joints to the texture vs matrices per part): 2.3 to 2.9 ms a frame for 500 figures against 2.7 to 3.4.

**The page**, frames a second over 6 s, the machine shared with other work so the spread is wide: the clinic 19.8,
20.5 (classic) and 26.5, 22.3 (human); the park 17.7, 22.8 and 17.0, 19.0. Long tasks over the opening's first 35 s:
classic 591, 548, 817, 566, 384 ms; human 848, 319, 776, 322, 297 ms (the bodies built in the worker).

**Checked in the browser with both bodies**: the opening's three drawings (the loft's porcelain, cutout with its
skeleton, and the fill rising into the silhouettes), the story, the library's stair and doorway, Every body, all five
Plugins windows and the Pose window's seven moves; no console errors or warnings.

**Not done**: a per-type sculpt (decision 5: the scaled body reads right for the child, teen and elderly so far);
the facing cue's options 2 and 4. *(Pass 2 built the per-type sculpt for the child and the elderly: §9.)*

## 9. Pass 2

**Why.** A review of pass 1's screenshots found five problems:

1. The torso read as a muscular man, not a neutral body: pectorals, abdominal segments, broad deltoid caps and a strong
   V from the shoulders to the waist.
2. The child and the elderly had the adult's torso.
3. In profile there was a crease where the jaw meets the neck and where the neck meets the chest.
4. In front view the face read as a hollow mask.
5. The hands were blobs and the feet looked like slippers.

The aim was a neutral store mannequin or figure-drawing manikin, not an écorché. These landmarks stay: subtle
clavicles, the trapezius slope, the waist, the glutes, the knee, the calf and the ankle.

**What changed** (`anatomy.ts` `shapes()`; the rig, joints and poses are untouched):

1. **A neutral torso.**
   - The pectoral plates are gone. The chest is one smooth, slightly convex plane, with only a faint edge where the
     ribcage meets the abdomen.
   - The abdomen is one smooth front with no segments. It is wider and taller, so the waist sits between the sexes and
     the shoulders taper only gently to it.
   - The deltoids are smaller and rounder.
   - The cut for the spine's furrow is gone: at close range it read as a slot. The valley between the muscles on each
     side of the spine is furrow enough.
   - The clavicles are a low ridge, set back from the chest.

2. **Two builds: child and elderly.** `BUILDS` gives each one a few settings:

   | Setting | What it does | Child | Elderly |
   |---|---|---|---|
   | `soft` | narrows every muscle's cross-section by up to 30% | 1 | 0.6 |
   | `belly` | adds a rounder belly | 0.01 | 0.008 |
   | `waist` | widens the waist | 1.04 | 1.06 |
   | `round` | adds an ellipsoid over the shoulder blades, for an older back's roundness | – | 1 |
   | `seat` | makes the glutes lower and flatter | 0.3 | 0.7 |

   - The rig already gives the child a larger head (6.4 heads), shorter legs (hip joint at 0.49 H; Snyder 1977) and
     narrow shoulders. It gives the elderly narrower shoulders (18 in), and the poses give the stoop. The builds add
     only the flesh.
   - The adult, the teen and the wheelchair user take the neutral body.
   - **Method.** The neutral mesh's vertices are carried onto each build's own field by Newton steps, the same
     projection the polygoniser uses (`sdf.ts` `prober`, `settle`). That gives each vertex an offset and a normal per
     build, kept as four extra attributes (`MORPH_ATTRIBUTES`).
   - Each figure's two build weights sit in one extra texel at the end of its row of the joints' texture (`buildOf`).
     The vertex shader adds the offsets before it skins the vertex, and mixes the normals.
   - The result: one mesh and one draw for every type, and no extra triangles. Morph offsets are capped at a few
     centimetres (tested).
   - The cost is 48 bytes a vertex: 1.6 MB at detail 1, 0.3 MB for a crowd. Building takes longer too (the table
     below).

3. **The throat.**
   - The jaw and chest meet the neck through a throat that runs down from under the chin to the notch between the
     clavicles.
   - The two neck muscles that form the neck's V in front slope from behind the ear to that notch.
   - A small curved fill (a fillet) sits under the chin, so the jaw's line still shows.
   - The muscle behind the neck (the upper trapezius) sits lower, so the nape curves in under the skull.
   - The neck's length is unchanged.

4. **The face.**
   - The head is one egg, tilted back only 5°, with the skull's breadth at the temples and behind them.
   - The jaw's angles sit within the egg's breadth, and the chin is small. There is no face plane or recess, so the
     face is convex from brow to chin.
   - The facing cue is still the head's shape: the chin and the fuller skull behind in profile, and the egg over the
     shoulders in plan (checked in the top views, and at crowd scale in the clinic and the park).
   - Under the key light the chin still casts a soft shadow on the throat, as a real head does.

5. **Hands and feet.**
   - **Hand:** a mitten, from a wrist that tapers into the palm. The fingers are one mass whose tips curl about 20°.
     The thumb is a separate cone, set forward and apart from a mass at its base.
   - **Foot:** longer (0.255 m, the table's) and flatter-soled.
     - It has a heel behind the ankle, an instep, the ball, an outer border, toes and the big toe, with the arch
       underneath.
     - The cut at the sole is softer (blend 0.012 m, was 0.005), which ends a wrinkle at the heel.
     - Contacts are unchanged: the floor, seat and crown tests hold.

6. **A closed mesh.**
   - The polygoniser's box ended at x ±0.68 m, while the bind pose's fingertips reach 0.673 m.
   - So at every detail level the fingertips were cut open, and a cell row under the soles too: 14, 58 and 62 open
     edges at details 1, 0.42 and 0.14.
   - The box is now a cell wider on every side, and the mesh is closed at every level (0 open edges).
   - This also mended the skeleton-inside test, whose rays had left through the open sole and the raised hand.

7. **Contacts kept.** The skull's breadth was lowered so the crown stays within the tests' tolerance, and the sacrum
   and the muscles beside the spine were flattened a little, so lying the body rests where the classic one does. The
   loft's silhouettes stay registered (`tests/drawings.test.ts`).

**Measures**, standing, crowd detail (adult 1.676 m):

| Measure | Target (§2) | Pass 2 |
|---|---|---|
| Bideltoid | 0.480 | 0.486 |
| Hip | 0.349 | 0.355 |
| Shoulder (bideltoid) : hip | 1.37 | 1.37 |
| Waist breadth / depth, narrowest at 0.58-0.69 H | ≈0.30 / ≈0.22 | 0.288 / 0.212 |
| Chest breadth / depth at 0.72 H | – / ≈0.23 | 0.298 / 0.220 |
| Head breadth / length | ≈0.151 / ≈0.194 | 0.157 / 0.194 |

- **Child** (1.27 m): bideltoid 0.291, waist 0.18 against a hip of 0.236, head 0.139 / 0.172.
- **Elderly** (1.626 m): bideltoid 0.453, waist 0.274 / 0.204, hip 0.340.

**Triangles a figure**, and building time (Node, both builds' offsets included):

| detail | classic | pass 1 | pass 2 | build |
|---|---|---|---|---|
| 1 | 82,736 | 65,104 | 64,848 | 0.88 s |
| 0.42 | 15,048 | 12,214 | 12,356 | 0.25 s |
| 0.14 | 5,440 | 4,488 | 4,636 | 0.11 s |

Frame time was not measured again. A vertex now costs one more texel read and two multiply-adds.

**Checked:**

- **Tests:** the site's tests (`tests/anatomy.test.ts` now also checks the builds and their offsets through the
  worker's packing), `tests/drawings.test.ts`, oxlint, the build and `pytest`.
- **`/lab?pair`:** the five types in front, side, back, top and three-quarter views; the context poses (sitting,
  reading seated, reaching, the desk); the child's crouch, and lying.
- **The opening:** the clinic and the park, whose anglers stand on the bridge; the loft as porcelain, then cutout with
  its skeleton, then the fill rising into the silhouettes.
- **The rest of the page:** Every body, and the Pose window's seven moves. No console errors.

**Decisions:**

12. **Per-type builds as morph offsets of the one mesh** (recommended, built). The alternatives:
    - one mesh per type: three times the memory, and a draw per type in a mixed crowd;
    - the rig's scaling alone: the review rejected it.
13. **The spine's furrow: no cut.** At close range a cut read as a slot.
14. **The waist at 0.288 m**, 4% under the table's ≈0.30, with the shoulder-to-hip ratio on target. If it should
    widen, widen the ribcage's lower edge rather than the abdomen, which would then read as a belly.
15. **The chin's shadow on the throat: keep.** It is a real head's shadow, not a recess. If close-ups read it as a
    mask, soften the key light, not the chin. (Revised in pass 3, decision 16: the patch was not only that shadow.)

## 10. Pass 3

**Why.** Pass 2's close-ups showed two things:

- In front view, a dark, blurred patch sat in the middle of the face, where a nose and mouth would be.
- In profile, the head ran straight into the neck with no jaw line, so it read as a hood.
- In front and side views, the adult's and the teen's abdomen bulged forward and read as a belly.

**What made the patch.** It was not a cast shadow: it stayed with the key light's shadows turned off, so it came
from the normals. Two things made it:

- The egg (0.061 m half-breadth) was much narrower than the skull (0.074 m). Their blend left a ridge, a keel, down
  the middle of the face. Under the key light, one side of the keel was lit and the other was dark.
- The separate chin, the jaw's angles and the fillet under the chin were three small shapes blended into the egg's
  lower end. Their blends ringed the chin with a shallow hollow, which turned away from the light and read as a
  mouth.

**What changed** (`anatomy.ts` `shapes()` only; the rig, joints, poses and every other part are untouched):

1. **The face.**
   - The egg is nearly as broad as the skull (0.069 m against 0.075 m), so the face is one broad, convex front with
     no keel.
   - The egg leans back 10° (was 5°). Its lower end comes forward and is the chin, so there is no separate chin or
     fillet to ring it with a hollow.
   - The jaw's angles are one shape, a little wider and lower than the egg there. In profile the jaw's line turns a
     corner before the neck.
2. **Chin to throat.**
   - The throat is set back under the jaw. The front of the head runs: face 7.7 cm forward of the neck's axis at
     1.54 m, chin 5.0 cm at 1.49 m, throat 3.7-3.9 cm at 1.45-1.47 m, then forward again to the notch between the
     clavicles (5.9 cm at 1.40 m).
   - So the profile has a clear chin, a step back to the throat, then the smooth throat of pass 2, with no crease.
   - The neck muscles' lower ends moved back with the throat.
3. **The abdomen.** The abdomen, the lower belly and the pelvis are shallower and set a little back. The waist
   breadth is unchanged, so decision 14 needed no wider ribcage.
   - The front of the trunk, bind pose, detail 1 (m forward of the axis):

     | Height | 1.20 | 1.15 | 1.10 | 1.05 | 1.00 | 0.95 |
     |---|---|---|---|---|---|---|
     | Pass 2, neutral | 0.098 | – | – | – | – | 0.107 |
     | Pass 3, neutral | 0.096 | 0.092 | 0.089 | 0.084 | 0.091 | 0.093 |
     | Pass 3, child | 0.099 | 0.102 | 0.108 | 0.109 | 0.114 | 0.116 |
     | Pass 3, elderly | 0.097 | 0.096 | 0.095 | 0.092 | 0.099 | 0.101 |

   - The neutral abdomen now sits behind the chest's line, flat to slightly convex.
   - The child's `belly` rose from 0.01 to 0.022, so the child keeps the rounder belly it had.
   - The elderly is unchanged: its belly sits half a centimetre forward of its chest. It reads soft, not a paunch.
   - Breadth at the waist (1.15 to 1.00 m) is 0.295 to 0.305 m at detail 1.

**Measures** (detail 1): head breadth / length 0.162 / 0.198 m (pass 2, crowd detail: 0.157 / 0.194). The broader
egg adds half a centimetre of breadth.

**Triangles a figure:** 64,900, 12,308 and 4,656 at details 1, 0.42 and 0.14. That is under the classic body's 82,736,
15,048 and 5,440. The mesh stays closed (0 open edges) at every level.

**Checked:**

- **Tests:** `tests/anatomy.test.ts` and `tests/drawings.test.ts` (32 passed, with the crown, seat, lying and morph
  limits), oxlint, `tsc -b` and `pytest`.
- **`/lab?pair`:** the five types in front, side, back, top and three-quarter views; the context poses, and play.
  - The facing cue still reads in plan: the egg's broad end is behind, over the shoulders.
- **The opening:** the clinic and the park at crowd scale, and the loft's three looks.

**Decisions:**

16. **No separate chin; the egg is broad and leans back.** A chin of its own, blended into the egg, ringed itself with
    a hollow. The patch was shading from that hollow and from a keel, not only the chin's shadow. The key light is
    unchanged.
17. **The abdomen flattened in depth, not narrowed.** The waist's breadth stays, and the child's belly is now its
    build's own (`belly` 0.022).

## 11. The lay figure (pass 4, 2026-12-03)

**Why.** Asked: a faceless, abstract figure, closer to an artist's jointed mannequin than to a 3D character, still
porcelain. The human body of sections 9 and 10 read as a person; the lay figure reads as a model of one. It was built
by hand in the site's code, measured against a reference lay figure in a T-pose. The reference stays outside the
repository and nothing of it is copied: its silhouettes and section profiles were read as numbers, and the parts were
written from those numbers.

**What it is** (`src/three/lay.ts`, assembled by `src/three/kit.ts`):

- **Head:** a faceless egg, tipped back 25°, on a short neck. No visor; the perceiving glow is a band at eye height.
- **Trunk:** three blocks. The chest is broad at the shoulders, the waist narrow, the pelvis cut like briefs. The
  waist turns half as far as the chest above it, in the drawing only (`placePart`); the rig is unchanged.
- **Limbs:** tapered blocks with flat, round-edged ends. A ball sits at each joint between them: shoulders, elbows,
  hips, knees and ankles.
- **Hands:** as a wooden lay figure has them since pass 7 (below): one smooth solid with no fingers and no thumb, like
  half of a puffy heart cut down its middle, the cut the palm: a flat palm, a domed back, the finger end in the palm's
  plane, on a ball at the wrist; the right hand the left's shape turned half round its length, so both palms face the
  body; the same outline at every detail level. Before: mittens with a separate thumb and grooves between the fingers
  (pass 4), four fingers apart and a longer thumb (pass 5), then an almond the same on both faces (pass 6, kept in
  `lay.ts` behind `HAND_SHAPE`).
- **Feet:** shoe-like, with flat soles.
- **One glaze.** No facing cue: the egg's tilt and the feet show the way a figure faces.

**Proportions** (`shapes.ts` `FIG`, shares of the adult's stature; every body type keeps its own head, hip and shoulder
heights in `body.ts` and is fitted to the same parts, scaled):

| | Before (the classic rig) | Lay figure |
|---|---|---|
| Head | 1/7.5 of stature | 1/7.09 (0.1411) |
| Ankle joint above the sole | 0.045 | 0.0653 |
| Thigh / shin | 0.245 / 0.24 | 0.2246 / 0.2356 |
| Upper arm / forearm | 0.186 / 0.146 | 0.135 / 0.1395 |

The hip joints stand at 0.5255 and the shoulder joints at 0.7995; the hand is 0.12 long, wrist to finger tips.

The arms are short, the upper arm about as long as the forearm, as on the reference. Ball radii (`rig.ts` `BALL_R`):
shoulder 0.036, elbow 0.0185, hip 0.033, knee 0.0245, ankle 0.0178. The hip ball was 0.038 at first; it bulged past the
pelvis in front view.

**Fit.** Posed in the reference's T-pose at the same stature, the front silhouettes match to within about half a
centimetre nearly everywhere. In profile the thighs and the head were set forward by 0.005 and 0.004 of stature (about
0.8 and 0.7 cm) to sit on the reference's.

**Triangles a figure** (detail 1, 0.42, 0.14): 51,160, 9,100 and 2,560. That is under the human body's 64,900, 12,308
and 4,656, and the classic body's 82,736, 15,048 and 5,440.

**The rig now carries the body's measures** (`rig.ts`), so nothing downstream keeps its own copy:

- `sole`: the sole's height, heel and toe, and the toe's round;
- `palm`, `tip`: the palm's middle and the finger tips below the wrist;
- `eye`, `crown`: the eyes and the head's top in the head's frame;
- `ball`: each joint ball's radius.

`gait.ts`, `keypoints.ts`, `pose/moves.ts`, `pose/joints.ts` and `scripts/pose_solve.mjs` read them.

**What else changed with the proportions:**

- **The crouch** (`poses.ts`) is a share of the leg, hip to ankle, not of the hip's height. With the taller ankle,
  a share of the hip's height left a child's feet 1.8 cm off the floor; the leg's share keeps every body within 3 mm.
- **The walk** (`gait.ts`) takes leg length as the hip's height above the floor, as gait studies do.
- **The Pose window** (`pose/moves.ts`): the seated keys are lowered onto the seat (0.390 to 0.399 m) and the arms
  re-fitted to the shorter arms. On the step the figure leans 9° further (pelvis 21°, spine 45°), so its elbow
  reaches its knee.
- **The perceptants' eyes** (`export_perceptants.py` `EYES`) are about 3 cm lower and 5 cm further ahead of the neck.
  The readings moved by at most a percent or a tenth of a metre.
- **Re-solved offline:** the house, the park, the library and the perceptants.
  - The house's B1 rests its hands on the mezzanine's rail, not its elbows. The rail is 1.05 m high, and the short
    upper arm cannot reach it from a standing shoulder: elbows on the rail, B1 stooped 12 cm lower than the
    mannequin the loft's person silhouette was made from. It now keeps that mannequin's place and eye height.
  - The loft's three silhouettes keep their registration, and no image was made again. The lay mannequins stand
    within 3 cm of the old outlines (B1's back 6 cm).
  - The park's figure hugging its knees clasps its hands in front of its shins, not round the far knee. Its foot may
    point down to -40°, so its hips reach the grass with the taller ankle.
  - The park's figures lying with their hands behind the head rest their hands beside it, about 9 cm short on each
    side; at the park's scale this was left.
- **The Place drop** (`story/rain.ts`): seated and lying figures wave a lower pair of arms while they fall (`WAVE`,
  flex 140 and 156, not 175). With the short arms, an arm flung straight back from a lying figure lay level with its
  head, not above it.
- **The household's retarget** (`render/household.ts` `poseAs`): each hand reaches for v1's wrist (a two-bone reach,
  the elbow kept near v1's) rather than copying v1's arm directions, and the body stands over v1's hips. Each person
  then takes a small correction measured on its render (`adjust`, `export_household.py` `ADJUST`; a raised hand may be
  bent at the wrist, up to 30 degrees, as the render holds it). The test holds the wrists and elbows to 7.5 cm of v1's
  (knees 10 cm); a reaching hand still falls up to 7 cm short of v1's, whose arms are longer. A second test holds each
  mannequin on its render, seen from above: overlap over union 0.75 or more, 0.8 on average (now 0.82, 0.80, 0.82,
  0.90, 0.77; with the directions copied 0.57, 0.57, 0.53, 0.71, 0.53). The home page's Render section shows three of
  them posed so, drawn from above in place of v1's own mannequin (`scripts/export_prompt_mannequins.mjs`,
  `public/renders/lay/`).

**The human body** is retired to `site/attic/human-body/` (its README says how to bring it back). It was never
committed, so the attic is its only copy. `?body=classic` still shows the earlier jointed body.

**Checks** (2026-12-03): `tsc -b`, oxlint, the site's 234 tests, the build and `pytest` (331) pass. Every scene was
looked at in the browser with the lay figure: the opening (clinic, loft, park), the story's Place drop, the library's
stair and rail, the lineup, the Pose window and Perceive. After the Render window's re-fit the same day: the site's
240 tests and `pytest` (331) pass.

**Decisions** (asked and answered 2026-12-03):

18. **Proportions from the reference.** The skeleton changes, and the poses solved offline are re-solved.
19. **The trunk in three blocks.** The waist turns half as far as the spine, in the drawing only.
20. **Ball joints shown** at the shoulders, elbows, hips, knees and ankles.
21. **One porcelain glaze.**
22. **No facing cue.**
23. **Every body type from the same parts, scaled.**
24. **Triangles at or under the human body's** at every detail level.
25. **The far detail simplified:** no grooves, then no thumb.
26. **The default straight away** (`BODY = 'lay'`).
27. **The reference's source is not named** in the repository.

### Hands (pass 5, 2026-12-03)

Only the hand changed (`lay.ts` `hand`); every other part, the joint balls, `kit.ts`, the rig and the poses are as
they were. The hand is still 0.12 of stature long, and `rig.palm` and `rig.tip` did not move.

**Measured.** The reference's left hand was moved into the hand's own frame (the wrist joint at the origin, down the
hand, across the palm, toward the thumb) and read as numbers: outlines in seven views and a section every few
millimetres. In shares of stature:

- **Wrist:** the neck under the hand is 0.0124 round.
- **Palm:** 0.025 to 0.0335 thick at the heel, and 0.0285 down its middle, thinning to 0.0149 at the knuckles
  (0.068 down the hand). It reaches 0.031 to the little finger's side; on the index side it narrows from 0.0256 to
  0.0224.
- **Fingers:** four, apart from the knuckles down, each about 0.011 wide and thick. Their tips stand 0.0975, 0.1125,
  0.12 and 0.1135 down (little to index), with 0.0006 to 0.003 between them. The slits between them open at 0.072,
  0.078 and 0.084.
- **Thumb:** it leaves the palm at 0.054, about 24° off the hand's line, about 0.006 round, its tip 0.0775 down and
  0.0435 out.

**How the old hand differed:**

- **Palm:** a paddle, 0.0167 thick each side of its middle and 0.036 wide each way, with a waist at the knuckles.
- **Fingers:** one block 0.0265 each way, with shallow lines for grooves.
- **Thumb:** a short peg, 0.05 long and 0.0074 round.

**What it is now:** a shape defined by its distance from the surface, meshed in rings, with its normals taken from
that shape, so the parts round into each other with no seam.

- **Palm:** thick at the heel and thinning to the knuckles, a little thicker toward the thumb, with shallow valleys
  over the knuckles. Its end slopes, so each slit opens where the reference's does.
- **Fingers:** four straight, round fingers, their lengths and widths the reference's. Each goes on from the palm's
  last ring in rings of its own, and two fingers meet on a wall halfway between them.
- **Thumb:** a tapering rod from inside the ball of the thumb (0.009 to 0.0056 round), rounded into the palm. It
  meets the palm on a wall through the web between the thumb and the index finger.
- **Wrist:** a ball as wide as the hand's neck, so no gap opens as the hand turns.
- **Notches** (round 4): the rings come closest where a slit or the thumb's crotch opens, and each ring's points come
  closer round the thumb's side, so the notches stay clean even at close range.
- **Lower detail:** a crowd's detail (0.42) keeps the thumb and makes the fingers one rounded slab, as thick as the
  fingers. The far detail (0.14) has neither grooves nor thumb.

**Triangles a figure** (detail 1, 0.42, 0.14):

| | Detail 1 | 0.42 | 0.14 |
|---|---|---|---|
| Before (a figure) | 51,160 | 9,100 | 2,560 |
| Now (a figure) | 64,352 | 10,456 | 2,616 |
| Before (one hand) | 3,632 | 634 | 112 |
| Now (one hand) | 10,228 | 1,312 | 140 |

Every level stays at or under the human body's 64,900, 12,308 and 4,656 (decision 24).

**Scenes checked** (before and now, in the site's own renderer):

- **The Pose window:** every key and the still.
- **The lab:** the lineup, including the elderly figure's cane, and the context poses.
- **Close-ups:** the cane grip, the adult's phone hand and the teenager's reading hand.
- **The opening:** the park's anglers holding their rods, and the loft. The loft's hold shows its silhouettes, which
  were not made again.
- **The Render section's three mannequins**, exported again: their overlap with the renders from above went from
  0.897, 0.823 and 0.805 to 0.897, 0.819 and 0.799. The test's floors are 0.88, 0.81 and 0.79.

Props hang from the unchanged `rig.palm` and `rig.tip`. At the cane's grip the palm is about 4 mm thinner each side
at an adult's size.

**Not reproduced:** one shape serves both hands, so it is the same on both faces. The reference's domed back, its flat
palm and the ball of its thumb on the palm's side are left out, and so is its fingers' slight curl.

**Checks:** `tsc -b`, oxlint, the site's 248 tests, the build and `pytest` (331) pass.

### Hands (pass 6, 2026-12-04)

Asked: hands as abstract as the feet, the way wooden artist's mannequins have them. Six photographs of such mannequins,
their hands circled, showed the same thing each time: one smooth solid with no fingers and no thumb, an almond or leaf
flattened front to back, widest a little past the wrist and tapering to a round point, hanging from a small ball or
neck under the forearm. Only the hand changed (`lay.ts` `hand`, `HAND`); every other part, the joint balls, `kit.ts`,
the rig and the poses are as they were. The hand is still 0.12 of stature long, and `rig.palm` and `rig.tip` did not
move.

**What it is now** (shares of stature): the almond lofted down the hand as the foot is lofted from heel to toe, its
sections a little fuller than an ellipse (exponent 2.2), and the ball at the wrist. The sections are rows of half
thickness and half width every few millimetres (`HAND`), drawn from the numbers below.

- **Wrist:** the ball as before, 0.0122 round about the joint, meshed as the other joints' balls. The almond's root is
  round inside it; it leaves the ball about 0.008 below the joint, about 0.019 across each way. The ball turns in place
  with the hand, so no gap opens (looked at with the hand turned 35° each way, the wrist's range).
- **Width:** 0.047 at its widest, 0.05 below the joint (two fifths of the way to the point). Pass 5's palm was 0.058
  wide, its thumb standing out beyond that.
- **Thickness:** 0.0256 at its thickest, 0.032 below the joint, a little over half its width (0.54), thinning to the
  point.
- **Point:** at 0.12, round: 0.006 seen from the palm, 0.0045 edge-on.
- **Lower detail:** the same outline in fewer rings and fewer points round each: 40 by 32 at detail 1, 17 by 13 at
  0.42, 8 by 6 at 0.14.

**Triangles a figure** (detail 1, 0.42, 0.14):

| | Detail 1 | 0.42 | 0.14 |
|---|---|---|---|
| Pass 5 (a figure) | 64,352 | 10,456 | 2,616 |
| Now (a figure) | 50,536 | 8,936 | 2,624 |
| Pass 5 (one hand) | 10,228 | 1,312 | 140 |
| Now (one hand) | 3,320 | 552 | 144 |

The far hand has 4 triangles more than pass 5's: its wrist ball is now meshed as the other joints' balls. Every level
stays under the human body's 64,900, 12,308 and 4,656 (decision 24).

**The Render section's three mannequins**, exported again: their overlap with the renders from above went from 0.897,
0.819 and 0.799 to 0.896, 0.818 and 0.792 (floors 0.88, 0.81, 0.79). A first, thinner almond (0.0216 thick) drew the
third at 0.788: seen from above, its raised hand shows only its edge. The thickness was raised to 0.0256, which also
reads better edge-on (a hanging hand seen from the front was a spike) and is nearer the photographs' hands; the width
hardly moves the overlap (0.047 to 0.05: +0.001).

**Scenes checked** (pass 5 and now, in the site's own renderer):

- **The hand alone** in seven views (back, palm, both edges, the tip end, two three-quarters) at each detail level.
- **On the figure:** standing, the phone, the cane, reading seated, talking, reaching and at the desk, whole and close
  on each hand.
- **The Pose window:** every key and the still.
- **The lab:** the lineup, including the elderly figure's cane, the context poses and the play row.
- **The opening:** the loft in porcelain, before its cutouts (B1's hand on the rail, the figure on the stair, the
  teenager's book), and the riverfront's anglers holding their rods.

Props hang from the unchanged `rig.palm` and `rig.tip`; `rig.tip` (0.1164) now lies inside the round point. What reads
worse: the cane's crook crosses the almond's back about a third of the way down, so with no fingers the cane seems to
rest against the hand more than to be held (pass 5's open fingers did not close round it either). Seen from the front
a hanging or outstretched hand shows its edge, a spindle; seen from above a raised hand does too.

**Not reproduced:** one shape serves both hands, so it cannot cup toward the palm or curl; the photographs' hands are
straight. The sections are the same on both faces.

**Checks:** `tsc -b`, oxlint, the site's 248 tests, the build and `pytest` (331) pass.

### Hands (pass 7, 2026-12-04)

Asked: keep pass 6's abstract hand but make it asymmetric, as the photographs' hands are, in the author's words like a
puffy heart split down its middle, the cut faces being the palms. Two more photographs joined the six (four mannequins
with their hands hanging, bent and on their knees; one leaning on a stand, a hand on its hip). Each photographed hand
was framed as ours (the wrist joint at one point, wrist to finger end one length) and set beside it in the same view.
What they show: the asymmetry is between the palm and the back. The palm is one flat face with a crisp edge, seen on
the palm an egg, narrower at the wrist; the back is a dome, highest about a third of the way down, falling in one
long curve to the finger end, which lies in the palm's plane, so that seen edge-on the hand is half a heart, broad
right under the wrist. Seen on the palm they are alike on the thumb's and the little finger's sides. They are also
chunkier than pass 6's: 0.42 to 0.5 of their length wide and 0.3 to 0.4 thick, where pass 6's was 0.39 and 0.21.

**What it is now** (`lay.ts` `splitHand`, `SPLIT`, `PALM_EDGE`, `SPLIT_E`; shares of stature): lofted down the hand as
before, the palm the loft's front. Each section is two superellipses, a thin one on the palm's side, reaching 0.0022
out of the palm's plane (exponent 2.6: the round of the palm's edge), and the domed back (exponent 2.4), moved so the
palm lies in one plane. The rows give, every few millimetres, half the width, how far the palm lies from the bone and
how far the back.

- **Length:** 0.112 to the finger end (pass 6: 0.12), the photographs' proportions without a larger hand; `rig.palm`
  and `rig.tip` did not move, and `rig.tip` (0.1164) is now 0.0044 beyond the end, along the bone.
- **Width:** 0.050 at its widest, 0.06 below the joint (a little past halfway); 0.0196 where it leaves the ball; the
  finger end round, seen on the palm.
- **Thickness:** 0.037 at its thickest, 0.032 below the joint; 0.026 where it leaves the ball, deeper than wide there,
  so it is broad edge-on and narrow face-on, as photographed; then the back's long curve to the finger end.
- **Palm:** flat, 0.0128 from the bone, about the wrist ball's radius, so the palm's line runs straight on from the
  ball; the finger end lies in it. The back reaches 0.024 from the bone.
- **Wrist:** the ball as before, 0.0122 round about the joint; the root round inside it. No gap opens with the hand
  turned 35° each way about either axis.
- **Left and right:** built as the left hand, its palm toward -x. The right hand is the same shape turned half round its
  length (`kit.ts` `placePart`, the lay figure's third exception), which for a hand alike on its two edges is its
  mirror, with no faces turned inside out. On the posed figure both palms face the thighs at rest, and the phone's hand
  faces its palm to the face.
- **Volume:** 103 against pass 6's 77 (10⁻⁶ of stature cubed, the wrist ball included): heavier, as the photographs'
  hands are; on the whole figure it reads in proportion with the forearm and the thigh.
- **Lower detail:** the same counts as pass 6 (40 by 32, 17 by 13, 8 by 6); at 0.14 still a flat palm and a D-shaped
  section.

**Triangles** are pass 6's: 50,536, 8,936 and 2,624 a figure (one hand 3,320, 552 and 144), under 64,900, 12,308 and
4,656.

**The Render section's three mannequins**, exported again: their overlap with the renders from above went from 0.896,
0.818 and 0.792 to 0.893, 0.821 and 0.795 (floors 0.88, 0.81, 0.79); seen from above, a raised hand's palm and dome
show more than pass 6's edge did.

**Pass 6 kept:** `HAND_SHAPE` in `lay.ts` picks `'split'` (now) or `'almond'` (pass 6, its rows kept as `ALMOND`). The
half turn of the right hand changes nothing for the almond, which is alike on both faces.

**Scenes checked** (pass 6 and now): the hand beside the photographs in each view (edge-on hanging, dropped over a
stand, face-on, palm, three-quarters, curled); the hand alone in seven views at each detail level, and turned 35° each
way; on the figure standing, with the phone, the cane, talking, reading seated and reaching, whole, waist-up and
straight on each hand; the Pose window's keys and still; the lab's lineup; the loft's figures (the hand on the rail,
the figure on the stair, the reader); the riverfront's anglers with their rods.

**What still differs from the photographs:** their wrist is a hinge or a disc as broad as the hand; ours keeps the
smaller ball, so the hand's top closes round it. A thumb-side fullness some read into them is not there: the
photographs seen on the palm are alike on both edges, and a hand fuller on one edge would need its own mirrored part
for the right hand. The palm does not curl: the photographs' palms are flat (growing the palm's column toward the
finger end would cup it). The cane still crosses the hand's back, and an outstretched hand seen from the front
(the Pose window's T) shows its edge, now a half-heart blade.

**Checks:** `tsc -b`, oxlint, the site's 260 tests, the build and `pytest` (331) pass.
