# 0051 Default tolerance 1.5; layers renamed Path Activity and Exterior Visibility; Exterior Visibility at 75%

Status: accepted (2026-10-20). Amends 0047 (tolerance default 2) and 0045 (influence default equal).

## Context
The author asked for Generate to default to tolerance 1.5, between proportional sampling (1) and the
previous default (2). They also renamed the two layers: Circulation flow becomes Path Activity, and View
out becomes Exterior Visibility, with the codebase following the new names. And Exterior Visibility
should start at 75% influence, so walking routes lead the default arrangement a little.

## Decision
- **Tolerance 1.5** is the default in `seeds.TOLERANCE`, so `/api/populate`, `ke` and the workbench dock
  agree. A spot's chance is max(value, 0.05)^1.5:
  - Mid grey is about 1 / 2.8 as likely as white (was 1 / 4 at 2, 1 / 2 at 1).
  - Black stays possible but rare: about 1 / 89 of white (was 1 / 400). In the two-halves test it is
    drawn about 44 times in 4,000 (was 10).
- **Names everywhere.** The labels, and the ids, modules and keys behind them:
  - `circulation` -> `path_activity` (`field/layers/path_activity.py`, `test_path_activity.py`, profile
    `baseline_path_activity`);
  - `outlook` -> `exterior_visibility` (`field/layers/exterior_visibility.py`,
    `sight.exterior_visibility_sources`).
  - `layers.yaml`, `profiles.yaml`, the API and warnings use the new ids. Parameter overrides saved under
    the old ids are rejected as unknown layers.
  - Earlier ADRs and results keep the names they were written with. "View out" stays where it cites
    EN 17037, whose term it is; room-type matching ("circulation" spaces) is not the layer and is unchanged.
- **Default influence.** `LayerDef.influence` (default 1) is a layer's influence until its slider moves.
  Exterior Visibility's is 0.75. `/api/meta` ships it to the workbench's sliders, and Populate
  (`seeds.layer_influence`) uses it for any layer a request leaves out, so the API, `ke` and the
  workbench agree.
  - Populate's field at the defaults is (Path Activity + 0.75 x Exterior Visibility) / 1.75. Headings
    still come from Exterior Visibility, the only layer with a facing field.

## Consequences
- Arrangements at the defaults spread a little further onto dimmer floor than at tolerance 2, and lean
  toward routes over views, while still facing the view.
- Old run directories (`runs/`) and scripts there name the old ids.
